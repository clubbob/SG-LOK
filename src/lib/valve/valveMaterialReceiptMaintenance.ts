import {
  parseValveMaterialMovementType,
  VALVE_MATERIAL_MOVEMENT_ADJUST,
  VALVE_MATERIAL_MOVEMENT_IN,
  VALVE_MATERIAL_MOVEMENT_OUT,
  type ValveMaterialMovementType,
} from '@/lib/valve/valveMaterialCategory';
import {
  buildPathKeyFromReceipt,
  movementDeltaQuantity,
  receiptForStockFromSubmit,
  type ValveMaterialBalanceWriteMeta,
  valveMaterialStockBalanceDocId,
  valveMaterialStockBalanceMetaFields,
} from '@/lib/valve/valveMaterialStockBalance';
import { parseReceiptBalanceDelta } from '@/lib/valve/valveMaterialReceiptList';
import type { CategoryReceiptPath } from '@/lib/valve/valveMaterialCategoryAssemblyUi';
import {
  applyStockDeltaToTotals,
  isZeroStockTotals,
  stockTotalsFromBalanceData,
} from '@/lib/valve/valveMaterialReceiptStockSync';
import { VALVE_MATERIAL_STOCK_BALANCES_COLLECTION } from '@/lib/valve/valveMaterialCategory';
import { doc, getDoc, increment, serverTimestamp, type Firestore, type WriteBatch } from 'firebase/firestore';

export function stockMetaFromReceiptDoc(data: Record<string, unknown>): ValveMaterialBalanceWriteMeta {
  return {
    primaryCategoryId: String(data.primaryCategoryId ?? '').trim(),
    secondaryCategoryId: (data.secondaryCategoryId as string | null) ?? null,
    tertiaryCategoryId: (data.tertiaryCategoryId as string | null) ?? null,
    quaternaryCategoryId: (data.quaternaryCategoryId as string | null) ?? null,
    primaryCategory: String(data.primaryCategory ?? '').trim() || '—',
    secondaryCategory: String(data.secondaryCategory ?? '').trim(),
    tertiaryCategory: String(data.tertiaryCategory ?? '').trim(),
    quaternaryCategory: String(data.quaternaryCategory ?? '').trim(),
  };
}

export function movementTypeFromReceiptDoc(data: Record<string, unknown>): ValveMaterialMovementType {
  return parseValveMaterialMovementType(String(data.movementType ?? VALVE_MATERIAL_MOVEMENT_IN));
}

export function quantityFromReceiptDoc(data: Record<string, unknown>): number {
  return typeof data.quantity === 'number' && Number.isFinite(data.quantity)
    ? Math.max(0, Math.floor(data.quantity))
    : 0;
}

export function stockDeltasFromReceiptDoc(data: Record<string, unknown>): {
  inbound: number;
  outbound: number;
  balance: number;
} {
  const movementType = movementTypeFromReceiptDoc(data);
  const qty = quantityFromReceiptDoc(data);
  const balanceDelta = parseReceiptBalanceDelta(data);
  return movementDeltaQuantity(movementType, qty, balanceDelta);
}

export function reversedStockDeltas(deltas: { inbound: number; outbound: number; balance: number }) {
  return {
    inbound: -deltas.inbound,
    outbound: -deltas.outbound,
    balance: -deltas.balance,
  };
}

export function balancePathFromReceiptDoc(data: Record<string, unknown>) {
  const meta = stockMetaFromReceiptDoc(data);
  const movementType = movementTypeFromReceiptDoc(data);
  const qty = quantityFromReceiptDoc(data);
  const stockReceipt = receiptForStockFromSubmit(movementType, meta, qty);
  const pathKey = buildPathKeyFromReceipt(stockReceipt);
  const balanceDocId = valveMaterialStockBalanceDocId(pathKey);
  return {
    meta,
    pathKey,
    balanceDocId,
    stockReceipt,
  };
}

export function buildReceiptStockWritePayload(data: Record<string, unknown>) {
  const { meta, pathKey, stockReceipt } = balancePathFromReceiptDoc(data);
  return {
    ...valveMaterialStockBalanceMetaFields(stockReceipt, pathKey),
    ...meta,
    pathKey,
  };
}

export function deltasForInOutQty(
  movementType: typeof VALVE_MATERIAL_MOVEMENT_IN | typeof VALVE_MATERIAL_MOVEMENT_OUT,
  quantity: number
) {
  return movementDeltaQuantity(movementType, quantity);
}

export function receiptDocFieldsFromCategoryPath(path: CategoryReceiptPath): Record<string, string | null> {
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

/** 입·출고 전표 수정 — 수량·사양 경로 변경 시 잔고 이동 */
export async function applyStockBalancesForReceiptDocChange(
  db: Firestore,
  batch: WriteBatch,
  oldData: Record<string, unknown>,
  newData: Record<string, unknown>
): Promise<void> {
  const oldDeltas = stockDeltasFromReceiptDoc(oldData);
  const newDeltas = stockDeltasFromReceiptDoc(newData);
  const { balanceDocId: oldBalanceDocId } = balancePathFromReceiptDoc(oldData);
  const { balanceDocId: newBalanceDocId } = balancePathFromReceiptDoc(newData);

  if (oldBalanceDocId === newBalanceDocId) {
    const diff = {
      inbound: newDeltas.inbound - oldDeltas.inbound,
      outbound: newDeltas.outbound - oldDeltas.outbound,
      balance: newDeltas.balance - oldDeltas.balance,
    };
    const balanceRef = doc(db, VALVE_MATERIAL_STOCK_BALANCES_COLLECTION, oldBalanceDocId);
    batch.set(
      balanceRef,
      {
        ...buildReceiptStockWritePayload(newData),
        inboundTotal: increment(diff.inbound),
        outboundTotal: increment(diff.outbound),
        balance: increment(diff.balance),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    return;
  }

  const oldBalanceRef = doc(db, VALVE_MATERIAL_STOCK_BALANCES_COLLECTION, oldBalanceDocId);
  const newBalanceRef = doc(db, VALVE_MATERIAL_STOCK_BALANCES_COLLECTION, newBalanceDocId);
  const [oldSnap, newSnap] = await Promise.all([getDoc(oldBalanceRef), getDoc(newBalanceRef)]);

  let oldTotals = stockTotalsFromBalanceData(
    oldSnap.exists() ? (oldSnap.data() as Record<string, unknown>) : undefined
  );
  oldTotals = applyStockDeltaToTotals(oldTotals, reversedStockDeltas(oldDeltas));

  let newTotals = stockTotalsFromBalanceData(
    newSnap.exists() ? (newSnap.data() as Record<string, unknown>) : undefined
  );
  newTotals = applyStockDeltaToTotals(newTotals, newDeltas);

  if (isZeroStockTotals(oldTotals)) {
    batch.delete(oldBalanceRef);
  } else {
    batch.set(
      oldBalanceRef,
      {
        ...buildReceiptStockWritePayload(oldData),
        inboundTotal: oldTotals.inbound,
        outboundTotal: oldTotals.outbound,
        balance: oldTotals.balance,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }

  batch.set(
    newBalanceRef,
    {
      ...buildReceiptStockWritePayload(newData),
      inboundTotal: newTotals.inbound,
      outboundTotal: newTotals.outbound,
      balance: newTotals.balance,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export function deltasForAdjust(balanceAfter: number, balanceBefore: number) {
  const balanceDelta = balanceAfter - balanceBefore;
  const qty = Math.abs(balanceDelta);
  return {
    deltas: movementDeltaQuantity(VALVE_MATERIAL_MOVEMENT_ADJUST, qty, balanceDelta),
    balanceDelta,
    quantity: qty,
  };
}