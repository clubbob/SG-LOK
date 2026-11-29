import type { Firestore, WriteBatch } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { categoryReceiptPathFromLeaf } from '@/lib/valve/valveMaterialCategoryAssemblyUi';
import {
  VALVE_MATERIAL_MOVEMENT_OUT,
  VALVE_MATERIAL_CATEGORIES_COLLECTION,
  VALVE_MATERIAL_RECEIPTS_COLLECTION,
  VALVE_MATERIAL_STOCK_BALANCES_COLLECTION,
  type ValveMaterialCategory,
} from '@/lib/valve/valveMaterialCategory';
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
  insertCategoryId: string | null;
  stemCategoryId: string | null;
  handleCategoryId: string | null;
  handleColorCategoryId: string | null;
  quantity: number;
  plannedDateStart: string;
  valveModel: string;
  createdBy: string;
};

/** 조립 출고 1건당 말단 ID — 바디→인써트→스템→핸들(색상 있으면 색상 말단 1전표만) */
export function assemblyScheduleOutboundParts(
  src: AssemblyScheduleOutboundSource
): { leafId: string; assemblyPartOrder: number }[] {
  const parts: { leafId: string; assemblyPartOrder: number }[] = [];
  const push = (id: string | null | undefined, assemblyPartOrder: number) => {
    const leafId = typeof id === 'string' ? id.trim() : '';
    if (leafId) parts.push({ leafId, assemblyPartOrder });
  };
  push(src.bodyCategoryId, 0);
  push(src.insertCategoryId, 1);
  push(src.stemCategoryId, 2);
  const colorId = typeof src.handleColorCategoryId === 'string' ? src.handleColorCategoryId.trim() : '';
  const handleId = typeof src.handleCategoryId === 'string' ? src.handleCategoryId.trim() : '';
  if (colorId) {
    push(colorId, 3);
  } else if (handleId) {
    push(handleId, 3);
  }
  return parts;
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
  categories: ValveMaterialCategory[]
): number {
  const parts = assemblyScheduleOutboundParts(src);
  if (parts.length === 0) {
    return 0;
  }

  const receivedOn = src.plannedDateStart.trim().slice(0, 10);
  const receivedOnValue = receivedOn ? `${receivedOn}T00:00` : `${new Date().toISOString().slice(0, 10)}T00:00`;
  const memo = `조립 일정 출고 (${src.valveModel.trim() || '—'})`;
  const qty = Math.max(0, Math.floor(src.quantity));

  let written = 0;
  for (const { leafId, assemblyPartOrder } of parts) {
    const path = categoryReceiptPathFromLeaf(categories, leafId);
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