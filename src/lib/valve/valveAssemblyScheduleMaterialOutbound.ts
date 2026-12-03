import type { Firestore, WriteBatch } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import {
  assemblySchedulePartDisplayBySlot,
  assemblySchedulePartDisplayColumns,
  assemblySpecReceiptParts,
  categoryAssemblyFormDisplayColumns,
  categoryReceiptPathFromLeaf,
  receiptDocAssemblyPartSlot,
  type AssemblySpecIdsInput,
} from '@/lib/valve/valveMaterialCategoryAssemblyUi';
import {
  VALVE_MATERIAL_MOVEMENT_OUT,
  VALVE_MATERIAL_CATEGORIES_COLLECTION,
  VALVE_MATERIAL_RECEIPTS_COLLECTION,
  VALVE_MATERIAL_STOCK_BALANCES_COLLECTION,
  type ValveMaterialCategory,
} from '@/lib/valve/valveMaterialCategory';
import { resolveAssemblyPartLeafForSchedulePrimary } from '@/lib/valve/valveMaterialBallValveShared';
import {
  buildPathKeyFromReceipt,
  receiptForStockFromSubmit,
  valveMaterialStockBalanceDocId,
  valveMaterialStockBalanceMetaFields,
  type ValveMaterialBalanceWriteMeta,
} from '@/lib/valve/valveMaterialStockBalance';

export type AssemblyScheduleOutboundSource = {
  scheduleId: string;
  primaryCategoryId: string;
  bodyCategoryId: string | null;
  ballCategoryId: string | null;
  insertCategoryId: string | null;
  stemCategoryId: string | null;
  moodBoltCategoryId: string | null;
  handleCategoryId: string | null;
  handleColorCategoryId: string | null;
  quantity: number;
  plannedDateStart: string;
  valveModel: string;
  createdBy: string;
};

/** 조립 출고 말단 — 입·출고 등록과 동일 (`assemblySpecReceiptParts`) */
export function assemblyScheduleOutboundParts(
  src: AssemblyScheduleOutboundSource
): { leafId: string; assemblyPartOrder: number }[] {
  const spec: AssemblySpecIdsInput = {
    bodyCategoryId: src.bodyCategoryId,
    ballCategoryId: src.ballCategoryId,
    insertCategoryId: src.insertCategoryId,
    stemCategoryId: src.stemCategoryId,
    moodBoltCategoryId: src.moodBoltCategoryId,
    handleCategoryId: src.handleCategoryId,
    handleColorCategoryId: src.handleColorCategoryId,
  };
  return assemblySpecReceiptParts(spec);
}

export function assemblySchedulePartLeafIds(src: AssemblyScheduleOutboundSource): string[] {
  return assemblyScheduleOutboundParts(src).map((p) => p.leafId);
}

export function parseValveMaterialCategoryDoc(id: string, data: Record<string, unknown>): ValveMaterialCategory {
  return {
    id,
    level: (typeof data.level === 'number' ? data.level : 1) as ValveMaterialCategory['level'],
    label: String(data.label ?? '').trim(),
    parentId: typeof data.parentId === 'string' && data.parentId.trim() ? data.parentId.trim() : null,
    sortOrder: typeof data.sortOrder === 'number' && Number.isFinite(data.sortOrder) ? data.sortOrder : 0,
    active: data.active !== false,
  };
}

export async function loadAllValveMaterialCategories(db: Firestore): Promise<ValveMaterialCategory[]> {
  const snap = await db.collection(VALVE_MATERIAL_CATEGORIES_COLLECTION).get();
  return snap.docs.map((d) => parseValveMaterialCategoryDoc(d.id, d.data() as Record<string, unknown>));
}

function stockMetaFromPath(
  path: NonNullable<ReturnType<typeof categoryReceiptPathFromLeaf>>
): ValveMaterialBalanceWriteMeta {
  return {
    primaryCategoryId: path.primaryCategoryId,
    secondaryCategoryId: path.secondaryCategoryId || null,
    tertiaryCategoryId: path.tertiaryCategoryId || null,
    quaternaryCategoryId: path.quaternaryCategoryId || null,
    primaryCategory: path.primaryCategory,
    secondaryCategory: path.secondaryCategory,
    tertiaryCategory: path.tertiaryCategory,
    quaternaryCategory: path.quaternaryCategory,
  };
}

/** 조립 일정 등록과 같은 Firestore batch에 구성품 출고 전표·재고 반영 */
export function appendAssemblyScheduleMaterialOutboundsToBatch(
  batch: WriteBatch,
  db: Firestore,
  src: AssemblyScheduleOutboundSource,
  categories: ValveMaterialCategory[],
  options?: { skipLeafIds?: ReadonlySet<string>; skipPartOrders?: ReadonlySet<number> }
): number {
  const parts = assemblyScheduleOutboundParts(src);
  if (parts.length === 0) {
    return 0;
  }

  const receivedOn = src.plannedDateStart.trim().slice(0, 10);
  const receivedOnValue = receivedOn ? `${receivedOn}T00:00` : `${new Date().toISOString().slice(0, 10)}T00:00`;
  const memo = `조립 일정 출고 (${src.valveModel.trim() || '—'})`;
  const qty = Math.max(0, Math.floor(src.quantity));
  const primaryRow = categories.find((c) => c.id === src.primaryCategoryId);
  const primaryLabel = primaryRow?.label?.trim() || src.valveModel.trim() || '—';
  const scheduleDisplayColumns = categoryAssemblyFormDisplayColumns(
    {
      primaryCategoryId: src.primaryCategoryId,
      bodyCategoryId: src.bodyCategoryId ?? '',
      ballCategoryId: src.ballCategoryId ?? '',
      insertCategoryId: src.insertCategoryId ?? '',
      stemCategoryId: src.stemCategoryId ?? '',
      moodBoltCategoryId: src.moodBoltCategoryId ?? '',
      handleCategoryId: src.handleCategoryId ?? '',
      handleColorCategoryId: src.handleColorCategoryId ?? '',
      label: primaryLabel,
    },
    categories,
    primaryLabel
  );

  let written = 0;
  for (const { leafId, assemblyPartOrder } of parts) {
    const resolvedLeafId = resolveAssemblyPartLeafForSchedulePrimary(
      categories,
      src.primaryCategoryId,
      primaryLabel,
      leafId
    );
    if (options?.skipPartOrders?.has(assemblyPartOrder)) continue;
    if (
      options?.skipLeafIds?.has(leafId) ||
      (options?.skipLeafIds && options.skipLeafIds.has(resolvedLeafId))
    ) {
      continue;
    }
    const path = categoryReceiptPathFromLeaf(categories, resolvedLeafId);
    if (!path) continue;

    const meta = stockMetaFromPath(path);
    const stockReceipt = receiptForStockFromSubmit(VALVE_MATERIAL_MOVEMENT_OUT, meta, qty);
    const pathKey = buildPathKeyFromReceipt(stockReceipt);
    const balanceDocId = valveMaterialStockBalanceDocId(pathKey);

    const receiptRef = db.collection(VALVE_MATERIAL_RECEIPTS_COLLECTION).doc();
    const balanceRef = db.collection(VALVE_MATERIAL_STOCK_BALANCES_COLLECTION).doc(balanceDocId);

    batch.set(receiptRef, {
      movementType: VALVE_MATERIAL_MOVEMENT_OUT,
      primaryCategoryId: meta.primaryCategoryId,
      secondaryCategoryId: meta.secondaryCategoryId,
      tertiaryCategoryId: meta.tertiaryCategoryId,
      quaternaryCategoryId: meta.quaternaryCategoryId,
      primaryCategory: meta.primaryCategory,
      secondaryCategory: meta.secondaryCategory,
      tertiaryCategory: meta.tertiaryCategory,
      quaternaryCategory: meta.quaternaryCategory,
      receivedOn: receivedOnValue,
      quantity: qty,
      memo,
      assemblyScheduleId: src.scheduleId,
      assemblyPartOrder,
      displayAssembly: (() => {
        const slot = receiptDocAssemblyPartSlot(primaryLabel, meta.secondaryCategory);
        if (slot) {
          return assemblySchedulePartDisplayBySlot(scheduleDisplayColumns, slot);
        }
        return assemblySchedulePartDisplayColumns(
          scheduleDisplayColumns,
          assemblyPartOrder,
          Boolean(src.ballCategoryId)
        );
      })(),
      createdAt: FieldValue.serverTimestamp(),
      createdBy: src.createdBy,
    });

    batch.set(
      balanceRef,
      {
        ...valveMaterialStockBalanceMetaFields(stockReceipt, pathKey),
        inboundTotal: FieldValue.increment(0),
        outboundTotal: FieldValue.increment(qty),
        balance: FieldValue.increment(-qty),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    written += 1;
  }

  return written;
}

const ASSEMBLY_STOCK_PART_LABELS = ['바디', '인써트', '볼', '스템', '핸들'] as const;

/** @deprecated 조립 등록 시 입고 없이도 출고·마이너스 재고 허용 — 더 이상 API에서 호출하지 않음 */
export async function validateAssemblyScheduleStockPathsHaveInbound(
  db: Firestore,
  parts: { leafId: string; assemblyPartOrder: number }[],
  categories: ValveMaterialCategory[]
): Promise<{ ok: true } | { ok: false; message: string }> {
  for (const { leafId, assemblyPartOrder } of parts) {
    const path = categoryReceiptPathFromLeaf(categories, leafId);
    if (!path) {
      return { ok: false, message: '선택한 구성의 재고 경로를 확인하지 못했습니다.' };
    }
    const meta = stockMetaFromPath(path);
    const stockReceipt = receiptForStockFromSubmit(VALVE_MATERIAL_MOVEMENT_OUT, meta, 0);
    const pathKey = buildPathKeyFromReceipt(stockReceipt);
    const balanceDocId = valveMaterialStockBalanceDocId(pathKey);
    const snap = await db.collection(VALVE_MATERIAL_STOCK_BALANCES_COLLECTION).doc(balanceDocId).get();
    const inboundRaw = snap.data()?.inboundTotal;
    const inbound =
      typeof inboundRaw === 'number' && Number.isFinite(inboundRaw) ? Math.floor(inboundRaw) : 0;
    if (inbound <= 0) {
      const partLabel = ASSEMBLY_STOCK_PART_LABELS[assemblyPartOrder] ?? '구성';
      const spec = [path.tertiaryCategory, path.quaternaryCategory].filter(Boolean).join(' ') || '—';
      return {
        ok: false,
        message: `${partLabel}(${spec})은(는) 입고 재고가 없습니다. 조립 사양을 자재 입고와 동일하게 선택해 주세요.`,
      };
    }
  }
  return { ok: true };
}