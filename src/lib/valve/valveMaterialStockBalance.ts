import {
  VALVE_MATERIAL_MOVEMENT_ADJUST,
  VALVE_MATERIAL_MOVEMENT_IN,
  VALVE_MATERIAL_MOVEMENT_OUT,
  type ValveMaterialMovementType,
} from '@/lib/valve/valveMaterialCategory';
import {
  type ValveMaterialReceiptForStock,
  type ValveMaterialStockRow,
  valveMaterialStockPathKey,
} from '@/lib/valve/valveMaterialStock';

const FIRESTORE_DOC_ID_MAX_LEN = 1500;

export function parseFirestoreUpdatedAtMs(value: unknown): number {
  if (value && typeof value === 'object') {
    const o = value as { toMillis?: () => number; toDate?: () => Date; seconds?: number };
    if (typeof o.toMillis === 'function') {
      const ms = o.toMillis();
      return Number.isFinite(ms) ? ms : 0;
    }
    if (typeof o.toDate === 'function') {
      const ms = o.toDate().getTime();
      return Number.isFinite(ms) ? ms : 0;
    }
    if (typeof o.seconds === 'number' && Number.isFinite(o.seconds)) {
      return Math.floor(o.seconds * 1000);
    }
  }
  return 0;
}

/** Firestore 문서 ID 로 사용 ( `/` 제거, 과도한 길이는 축약) */
export function valveMaterialStockBalanceDocId(pathKey: string): string {
  const sanitized = pathKey.replace(/\//g, '_');
  if (sanitized.length <= FIRESTORE_DOC_ID_MAX_LEN) {
    return sanitized;
  }
  let hash = 0;
  for (let i = 0; i < pathKey.length; i++) {
    hash = (hash * 31 + pathKey.charCodeAt(i)) | 0;
  }
  const tail = sanitized.slice(0, 400);
  return `k${Math.abs(hash).toString(36)}_${tail}`;
}

export type ValveMaterialBalanceWriteMeta = {
  primaryCategoryId: string;
  secondaryCategoryId: string | null;
  tertiaryCategoryId: string | null;
  quaternaryCategoryId: string | null;
  primaryCategory: string;
  secondaryCategory: string;
  tertiaryCategory: string;
  quaternaryCategory: string;
};

export function receiptForStockFromSubmit(
  movementType: ValveMaterialMovementType,
  meta: ValveMaterialBalanceWriteMeta,
  quantity: number
): ValveMaterialReceiptForStock {
  return {
    movementType,
    primaryCategoryId: meta.primaryCategoryId,
    secondaryCategoryId: String(meta.secondaryCategoryId ?? '').trim(),
    tertiaryCategoryId: String(meta.tertiaryCategoryId ?? '').trim(),
    quaternaryCategoryId: String(meta.quaternaryCategoryId ?? '').trim(),
    primaryCategory: meta.primaryCategory,
    secondaryCategory: meta.secondaryCategory,
    tertiaryCategory: meta.tertiaryCategory,
    quaternaryCategory: meta.quaternaryCategory,
    quantity,
  };
}

/** 입출고 등록 시 잔고 문서에 merge할 필드(라벨·ID 스냅샷) */
export function valveMaterialStockBalanceMetaFields(
  receipt: ValveMaterialReceiptForStock,
  pathKey: string
): Record<string, unknown> {
  return {
    pathKey,
    primaryCategoryId: receipt.primaryCategoryId,
    secondaryCategoryId: receipt.secondaryCategoryId || null,
    tertiaryCategoryId: receipt.tertiaryCategoryId || null,
    quaternaryCategoryId: receipt.quaternaryCategoryId || null,
    primaryCategory: receipt.primaryCategory,
    secondaryCategory: receipt.secondaryCategory,
    tertiaryCategory: receipt.tertiaryCategory,
    quaternaryCategory: receipt.quaternaryCategory,
  };
}

export function parseValveMaterialStockBalanceDoc(
  docId: string,
  data: Record<string, unknown>
): ValveMaterialStockRow | null {
  const pathKey = String(data.pathKey ?? docId);
  const primaryCategory = String(data.primaryCategory ?? '').trim();
  if (!primaryCategory && !pathKey) return null;

  const inboundTotal =
    typeof data.inboundTotal === 'number' && Number.isFinite(data.inboundTotal)
      ? Math.floor(data.inboundTotal)
      : 0;
  const outboundTotal =
    typeof data.outboundTotal === 'number' && Number.isFinite(data.outboundTotal)
      ? Math.floor(data.outboundTotal)
      : 0;
  const balance =
    typeof data.balance === 'number' && Number.isFinite(data.balance)
      ? Math.floor(data.balance)
      : inboundTotal - outboundTotal;

  return {
    key: pathKey,
    primaryCategoryId: String(data.primaryCategoryId ?? '').trim(),
    secondaryCategoryId: String(data.secondaryCategoryId ?? '').trim(),
    tertiaryCategoryId: String(data.tertiaryCategoryId ?? '').trim(),
    quaternaryCategoryId: String(data.quaternaryCategoryId ?? '').trim(),
    primaryCategory: primaryCategory || '—',
    secondaryCategory: String(data.secondaryCategory ?? '').trim(),
    tertiaryCategory: String(data.tertiaryCategory ?? '').trim(),
    quaternaryCategory: String(data.quaternaryCategory ?? '').trim(),
    inboundTotal,
    outboundTotal,
    balance,
    lastUpdatedAtMs: parseFirestoreUpdatedAtMs(data.updatedAt),
  };
}

export function isInboundMovement(movementType: ValveMaterialMovementType): boolean {
  return movementType === VALVE_MATERIAL_MOVEMENT_IN;
}

export function buildPathKeyFromReceipt(receipt: ValveMaterialReceiptForStock): string {
  return valveMaterialStockPathKey(receipt);
}

export function movementDeltaQuantity(
  movementType: ValveMaterialMovementType,
  quantity: number,
  balanceDelta?: number
): { inbound: number; outbound: number; balance: number } {
  if (movementType === VALVE_MATERIAL_MOVEMENT_ADJUST) {
    const delta =
      typeof balanceDelta === 'number' && Number.isFinite(balanceDelta) ? Math.trunc(balanceDelta) : 0;
    return { inbound: 0, outbound: 0, balance: delta };
  }
  const qty = Math.max(0, Math.floor(quantity));
  if (movementType === VALVE_MATERIAL_MOVEMENT_OUT) {
    return { inbound: 0, outbound: qty, balance: -qty };
  }
  return { inbound: qty, outbound: 0, balance: qty };
}

export function valveMaterialStockRowToBalanceMeta(row: ValveMaterialStockRow): ValveMaterialBalanceWriteMeta {
  return {
    primaryCategoryId: row.primaryCategoryId,
    secondaryCategoryId: row.secondaryCategoryId || null,
    tertiaryCategoryId: row.tertiaryCategoryId || null,
    quaternaryCategoryId: row.quaternaryCategoryId || null,
    primaryCategory: row.primaryCategory,
    secondaryCategory: row.secondaryCategory,
    tertiaryCategory: row.tertiaryCategory,
    quaternaryCategory: row.quaternaryCategory,
  };
}