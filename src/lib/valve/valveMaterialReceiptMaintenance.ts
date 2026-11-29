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

export function deltasForAdjust(balanceAfter: number, balanceBefore: number) {
  const balanceDelta = balanceAfter - balanceBefore;
  const qty = Math.abs(balanceDelta);
  return {
    deltas: movementDeltaQuantity(VALVE_MATERIAL_MOVEMENT_ADJUST, qty, balanceDelta),
    balanceDelta,
    quantity: qty,
  };
}