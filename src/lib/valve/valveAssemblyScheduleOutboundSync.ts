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
import { valveMaterialPrimarySkipsSecondary } from '@/lib/valve/valveMaterialCategorySeedData';
import { validateAssemblyScheduleMaterialOutbound } from '@/lib/valve/valveMaterialCategoryAssemblyUi';
import { VALVE_MATERIAL_RECEIPTS_COLLECTION } from '@/lib/valve/valveMaterialCategory';

export type AssemblyScheduleOutboundSyncResult = {
  schedulesChecked: number;
  schedulesSpecPatched: number;
  outboundReceiptsAdded: number;
};

function receiptLeafCategoryId(data: Record<string, unknown>): string {
  const quaternary = String(data.quaternaryCategoryId ?? '').trim();
  if (quaternary) return quaternary;
  return String(data.tertiaryCategoryId ?? '').trim();
}

async function assemblyScheduleOutboundLeafIds(
  db: Firestore,
  scheduleId: string
): Promise<Set<string>> {
  const snap = await db
    .collection(VALVE_MATERIAL_RECEIPTS_COLLECTION)
    .where('assemblyScheduleId', '==', scheduleId.trim())
    .get();
  const leafIds = new Set<string>();
  for (const doc of snap.docs) {
    const leaf = receiptLeafCategoryId(doc.data() as Record<string, unknown>);
    if (leaf) leafIds.add(leaf);
  }
  return leafIds;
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
  createdBy: string
): Promise<{ specPatched: boolean; outboundAdded: number }> {
  const primary = categories.find((c) => c.id === schedule.primaryCategoryId);
  const primaryLabel = primary?.label.trim() ?? '';
  if (!primaryLabel || valveMaterialPrimarySkipsSecondary(primaryLabel)) {
    return { specPatched: false, outboundAdded: 0 };
  }

  const inferred = isBallValveAssemblyPrimary(primaryLabel)
    ? inferMissingBallValveAssemblyCategoryIds(schedule, categories, primaryLabel)
    : {
        moodBoltCategoryId: schedule.moodBoltCategoryId,
        handleCategoryId: schedule.handleCategoryId,
        handleColorCategoryId: schedule.handleColorCategoryId,
      };

  let working: ValveAssemblySchedule = { ...schedule };
  const specPatch: Record<string, string | null> = {};
  if (!working.moodBoltCategoryId && inferred.moodBoltCategoryId) {
    working = { ...working, moodBoltCategoryId: inferred.moodBoltCategoryId };
    specPatch.moodBoltCategoryId = inferred.moodBoltCategoryId;
  }
  if (!working.handleCategoryId && inferred.handleCategoryId) {
    working = { ...working, handleCategoryId: inferred.handleCategoryId };
    specPatch.handleCategoryId = inferred.handleCategoryId;
  }
  if (!working.handleColorCategoryId && inferred.handleColorCategoryId) {
    working = { ...working, handleColorCategoryId: inferred.handleColorCategoryId };
    specPatch.handleColorCategoryId = inferred.handleColorCategoryId;
  }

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
    categories
  );
  if (!specCheck.ok) {
    return { specPatched, outboundAdded: 0 };
  }

  const existingLeafIds = await assemblyScheduleOutboundLeafIds(db, schedule.id);
  const src = assemblyScheduleToOutboundSource(working, createdBy);
  const expectedParts = assemblyScheduleOutboundParts(src);
  const missing = expectedParts.filter((p) => !existingLeafIds.has(p.leafId));
  if (missing.length === 0) {
    return { specPatched, outboundAdded: 0 };
  }

  const batch = db.batch();
  const written = appendAssemblyScheduleMaterialOutboundsToBatch(batch, db, src, categories, {
    skipLeafIds: existingLeafIds,
  });
  if (written > 0) {
    await batch.commit();
  }
  return { specPatched, outboundAdded: written };
}

export async function syncAllActiveAssemblyScheduleMaterialOutbounds(
  db: Firestore,
  createdBy: string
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
      createdBy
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