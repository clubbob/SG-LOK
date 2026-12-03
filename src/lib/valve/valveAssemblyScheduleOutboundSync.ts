import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import {
  VALVE_ASSEMBLY_SCHEDULES_COLLECTION,
  type ValveAssemblySchedule,
} from '@/lib/valve/valveAssemblySchedule';
import { parseValveAssemblyScheduleDoc } from '@/lib/valve/valveAssemblyScheduleClient';
import {
  appendAssemblyScheduleMaterialOutboundsToBatch,
  assemblyScheduleOutboundParts,
  loadAllValveMaterialCategories,
  type AssemblyScheduleOutboundSource,
} from '@/lib/valve/valveAssemblyScheduleMaterialOutbound';
import { inferMissingBallValveAssemblyCategoryIds, isBallValveAssemblyPrimary } from '@/lib/valve/valveAssemblySpec';
import { remapAssemblySpecIdsForSchedulePrimary } from '@/lib/valve/valveMaterialBallValveShared';
import { valveMaterialPrimarySkipsSecondary } from '@/lib/valve/valveMaterialCategorySeedData';
import { validateAssemblyScheduleMaterialOutbound } from '@/lib/valve/valveMaterialCategoryAssemblyUi';
import { VALVE_MATERIAL_RECEIPTS_COLLECTION } from '@/lib/valve/valveMaterialCategory';

export type AssemblyScheduleOutboundSyncResult = {
  schedulesChecked: number;
  schedulesSpecPatched: number;
  outboundReceiptsAdded: number;
};

export type SyncAssemblyScheduleMaterialOutboundsOptions = {
  /** 연결 출고가 1건 이상이나 구성품 수가 부족할 때만 보정 (재고 전량 삭제 후 전부 재생성 방지) */
  onlyWhenPartial?: boolean;
};

async function assemblyScheduleOutboundPartOrders(
  db: Firestore,
  scheduleId: string
): Promise<Set<number>> {
  const snap = await db
    .collection(VALVE_MATERIAL_RECEIPTS_COLLECTION)
    .where('assemblyScheduleId', '==', scheduleId.trim())
    .get();
  const orders = new Set<number>();
  for (const doc of snap.docs) {
    const order = (doc.data() as Record<string, unknown>).assemblyPartOrder;
    if (typeof order === 'number' && Number.isFinite(order)) {
      orders.add(Math.trunc(order));
    }
  }
  return orders;
}

export type ResolvedAssemblySpecIds = {
  bodyCategoryId: string | null;
  ballCategoryId: string | null;
  insertCategoryId: string | null;
  stemCategoryId: string | null;
  moodBoltCategoryId: string | null;
  handleCategoryId: string | null;
  handleColorCategoryId: string | null;
};

const trimId = (raw: string | null | undefined): string | null => {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return s || null;
};

/** Hex·Key — 스템 사이즈로 무두볼트·핸들 보충 후 제품 트리 ID 맞춤 (등록 API·보정 공통) */
export function resolveBallValveAssemblySpecForOutbound(
  categories: Awaited<ReturnType<typeof loadAllValveMaterialCategories>>,
  primaryCategoryId: string,
  primaryLabel: string,
  spec: ResolvedAssemblySpecIds
): ResolvedAssemblySpecIds {
  if (!isBallValveAssemblyPrimary(primaryLabel)) {
    return spec;
  }
  const inferred = inferMissingBallValveAssemblyCategoryIds(
    {
      primaryCategoryId,
      stemCategoryId: spec.stemCategoryId,
      moodBoltCategoryId: spec.moodBoltCategoryId,
      handleCategoryId: spec.handleCategoryId,
      handleColorCategoryId: spec.handleColorCategoryId,
    },
    categories,
    primaryLabel
  );
  const merged = {
    bodyCategoryId: spec.bodyCategoryId,
    ballCategoryId: spec.ballCategoryId,
    insertCategoryId: spec.insertCategoryId,
    stemCategoryId: spec.stemCategoryId,
    moodBoltCategoryId: spec.moodBoltCategoryId ?? inferred.moodBoltCategoryId,
    handleCategoryId: spec.handleCategoryId ?? inferred.handleCategoryId,
    handleColorCategoryId: spec.handleColorCategoryId ?? inferred.handleColorCategoryId,
  };
  const remapped = remapAssemblySpecIdsForSchedulePrimary(
    categories,
    primaryCategoryId,
    primaryLabel,
    {
      bodyCategoryId: merged.bodyCategoryId ?? '',
      ballCategoryId: merged.ballCategoryId ?? '',
      insertCategoryId: merged.insertCategoryId ?? '',
      stemCategoryId: merged.stemCategoryId ?? '',
      moodBoltCategoryId: merged.moodBoltCategoryId ?? '',
      handleCategoryId: merged.handleCategoryId ?? '',
      handleColorCategoryId: merged.handleColorCategoryId ?? '',
    }
  );
  return {
    bodyCategoryId: trimId(remapped.bodyCategoryId ?? merged.bodyCategoryId),
    ballCategoryId: trimId(remapped.ballCategoryId ?? merged.ballCategoryId),
    insertCategoryId: trimId(remapped.insertCategoryId ?? merged.insertCategoryId),
    stemCategoryId: trimId(remapped.stemCategoryId ?? merged.stemCategoryId),
    moodBoltCategoryId: trimId(remapped.moodBoltCategoryId ?? merged.moodBoltCategoryId),
    handleCategoryId: trimId(remapped.handleCategoryId ?? merged.handleCategoryId),
    handleColorCategoryId: trimId(remapped.handleColorCategoryId ?? merged.handleColorCategoryId),
  };
}

export function assemblyScheduleToOutboundSource(
  schedule: ValveAssemblySchedule,
  createdBy: string
): AssemblyScheduleOutboundSource {
  return {
    scheduleId: schedule.id,
    primaryCategoryId: schedule.primaryCategoryId,
    bodyCategoryId: schedule.bodyCategoryId,
    ballCategoryId: schedule.ballCategoryId,
    insertCategoryId: schedule.insertCategoryId,
    stemCategoryId: schedule.stemCategoryId,
    moodBoltCategoryId: schedule.moodBoltCategoryId,
    handleCategoryId: schedule.handleCategoryId,
    handleColorCategoryId: schedule.handleColorCategoryId,
    quantity: schedule.quantity,
    plannedDateStart: schedule.plannedDateStart,
    valveModel: schedule.valveModel,
    createdBy,
  };
}

/** 조립 일정에 빠진 자재 출고 전표·재고 반영 (등록 누락·구형 4종 출고 보정) */
export async function syncAssemblyScheduleMaterialOutbounds(
  db: Firestore,
  schedule: ValveAssemblySchedule,
  categories: Awaited<ReturnType<typeof loadAllValveMaterialCategories>>,
  createdBy: string,
  options?: SyncAssemblyScheduleMaterialOutboundsOptions
): Promise<{ specPatched: boolean; outboundAdded: number }> {
  const primary = categories.find((c) => c.id === schedule.primaryCategoryId);
  const primaryLabel = primary?.label.trim() ?? '';
  if (!primaryLabel || valveMaterialPrimarySkipsSecondary(primaryLabel)) {
    return { specPatched: false, outboundAdded: 0 };
  }

  const resolved = resolveBallValveAssemblySpecForOutbound(
    categories,
    schedule.primaryCategoryId,
    primaryLabel,
    {
      bodyCategoryId: schedule.bodyCategoryId,
      ballCategoryId: schedule.ballCategoryId,
      insertCategoryId: schedule.insertCategoryId,
      stemCategoryId: schedule.stemCategoryId,
      moodBoltCategoryId: schedule.moodBoltCategoryId,
      handleCategoryId: schedule.handleCategoryId,
      handleColorCategoryId: schedule.handleColorCategoryId,
    }
  );

  const working: ValveAssemblySchedule = { ...schedule, ...resolved };
  const specPatch: Record<string, string | null> = {};
  const patchIfChanged = (key: keyof ResolvedAssemblySpecIds) => {
    const prev = trimId(schedule[key]);
    const next = trimId(resolved[key]);
    if (next && next !== prev) {
      specPatch[key] = next;
    }
  };
  patchIfChanged('bodyCategoryId');
  patchIfChanged('ballCategoryId');
  patchIfChanged('insertCategoryId');
  patchIfChanged('stemCategoryId');
  patchIfChanged('moodBoltCategoryId');
  patchIfChanged('handleCategoryId');
  patchIfChanged('handleColorCategoryId');

  const specPatched = Object.keys(specPatch).length > 0;
  if (specPatched) {
    await db.collection(VALVE_ASSEMBLY_SCHEDULES_COLLECTION).doc(schedule.id).update({
      ...specPatch,
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  const specCheck = validateAssemblyScheduleMaterialOutbound(
    {
      bodyCategoryId: working.bodyCategoryId,
      ballCategoryId: working.ballCategoryId,
      insertCategoryId: working.insertCategoryId,
      stemCategoryId: working.stemCategoryId,
      moodBoltCategoryId: working.moodBoltCategoryId,
      handleCategoryId: working.handleCategoryId,
      handleColorCategoryId: working.handleColorCategoryId,
    },
    categories,
    { primaryCategoryId: working.primaryCategoryId }
  );
  if (!specCheck.ok) {
    return { specPatched, outboundAdded: 0 };
  }

  const existingPartOrders = await assemblyScheduleOutboundPartOrders(db, schedule.id);
  const src = assemblyScheduleToOutboundSource(working, createdBy);
  const expectedParts = assemblyScheduleOutboundParts(src);
  if (options?.onlyWhenPartial) {
    if (existingPartOrders.size === 0) {
      return { specPatched, outboundAdded: 0 };
    }
    const allCovered = expectedParts.every((p) => existingPartOrders.has(p.assemblyPartOrder));
    if (allCovered) {
      return { specPatched, outboundAdded: 0 };
    }
  }
  const missing = expectedParts.filter((p) => !existingPartOrders.has(p.assemblyPartOrder));
  if (missing.length === 0) {
    return { specPatched, outboundAdded: 0 };
  }

  const batch = db.batch();
  const written = appendAssemblyScheduleMaterialOutboundsToBatch(batch, db, src, categories, {
    skipPartOrders: existingPartOrders,
  });
  if (written > 0) {
    await batch.commit();
  }
  return { specPatched, outboundAdded: written };
}

export async function syncAllActiveAssemblyScheduleMaterialOutbounds(
  db: Firestore,
  createdBy: string,
  options?: SyncAssemblyScheduleMaterialOutboundsOptions
): Promise<AssemblyScheduleOutboundSyncResult> {
  const [categories, scheduleSnap] = await Promise.all([
    loadAllValveMaterialCategories(db),
    db.collection(VALVE_ASSEMBLY_SCHEDULES_COLLECTION).where('active', '==', true).get(),
  ]);

  let schedulesSpecPatched = 0;
  let outboundReceiptsAdded = 0;

  for (const doc of scheduleSnap.docs) {
    const schedule = parseValveAssemblyScheduleDoc(doc.id, doc.data() as Record<string, unknown>);
    if (schedule.status === 'cancelled') continue;
    const { specPatched, outboundAdded } = await syncAssemblyScheduleMaterialOutbounds(
      db,
      schedule,
      categories,
      createdBy,
      options
    );
    if (specPatched) schedulesSpecPatched += 1;
    outboundReceiptsAdded += outboundAdded;
  }

  return {
    schedulesChecked: scheduleSnap.size,
    schedulesSpecPatched,
    outboundReceiptsAdded,
  };
}