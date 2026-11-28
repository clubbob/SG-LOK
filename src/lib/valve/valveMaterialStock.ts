import {
  parseValveMaterialMovementType,
  VALVE_MATERIAL_MOVEMENT_ADJUST,
  VALVE_MATERIAL_MOVEMENT_IN,
  VALVE_MATERIAL_MOVEMENT_OUT,
  type ValveMaterialCategory,
  type ValveMaterialMovementType,
} from '@/lib/valve/valveMaterialCategory';

export function parseValveMaterialReceiptDocForStock(
  data: Record<string, unknown>
): ValveMaterialReceiptForStock | null {
  const movementType = parseValveMaterialMovementType(String(data.movementType ?? VALVE_MATERIAL_MOVEMENT_IN));
  const balanceDelta =
    typeof data.balanceDelta === 'number' && Number.isFinite(data.balanceDelta)
      ? Math.trunc(data.balanceDelta)
      : 0;
  let quantity =
    typeof data.quantity === 'number' && Number.isFinite(data.quantity) ? data.quantity : 0;
  if (movementType === VALVE_MATERIAL_MOVEMENT_ADJUST) {
    if (balanceDelta === 0) return null;
    quantity = Math.abs(balanceDelta);
  } else if (quantity <= 0) {
    return null;
  }

  const primaryCategory = String(data.primaryCategory ?? '').trim() || '—';
  const primaryCategoryId = String(data.primaryCategoryId ?? '').trim();
  if (!primaryCategoryId && primaryCategory === '—') return null;

  return {
    movementType,
    primaryCategoryId,
    secondaryCategoryId: String(data.secondaryCategoryId ?? '').trim(),
    tertiaryCategoryId: String(data.tertiaryCategoryId ?? '').trim(),
    quaternaryCategoryId: String(data.quaternaryCategoryId ?? '').trim(),
    primaryCategory,
    secondaryCategory: String(data.secondaryCategory ?? '').trim(),
    tertiaryCategory: String(data.tertiaryCategory ?? '').trim(),
    quaternaryCategory: String(data.quaternaryCategory ?? '').trim(),
    quantity: Math.max(0, Math.floor(quantity)),
    balanceDelta: movementType === VALVE_MATERIAL_MOVEMENT_ADJUST ? balanceDelta : undefined,
  };
}

export type ValveMaterialReceiptForStock = {
  movementType: ValveMaterialMovementType;
  primaryCategoryId: string;
  secondaryCategoryId: string;
  tertiaryCategoryId: string;
  quaternaryCategoryId: string;
  primaryCategory: string;
  secondaryCategory: string;
  tertiaryCategory: string;
  quaternaryCategory: string;
  quantity: number;
  balanceDelta?: number;
};

export type ValveMaterialStockRow = {
  key: string;
  primaryCategoryId: string;
  secondaryCategoryId: string;
  tertiaryCategoryId: string;
  quaternaryCategoryId: string;
  primaryCategory: string;
  secondaryCategory: string;
  tertiaryCategory: string;
  quaternaryCategory: string;
  inboundTotal: number;
  outboundTotal: number;
  balance: number;
  /** 입출고 반영 시각(ms). 최근 등록·갱신 품목을 위에 표시 */
  lastUpdatedAtMs: number;
};

/** 1~4차 카테고리 조합 키 (집계·잔고 문서 공통) */
export function valveMaterialStockPathKey(receipt: ValveMaterialReceiptForStock): string {
  const ids = [
    receipt.primaryCategoryId,
    receipt.secondaryCategoryId,
    receipt.tertiaryCategoryId,
    receipt.quaternaryCategoryId,
  ];
  if (ids.some((id) => id)) {
    return ids.join('|');
  }
  const labels = [
    receipt.primaryCategory,
    receipt.secondaryCategory,
    receipt.tertiaryCategory,
    receipt.quaternaryCategory,
  ];
  return `label:${labels.join('|')}`;
}

export function aggregateValveMaterialStock(
  receipts: ValveMaterialReceiptForStock[]
): ValveMaterialStockRow[] {
  const map = new Map<string, ValveMaterialStockRow>();

  for (const receipt of receipts) {
    const qty =
      typeof receipt.quantity === 'number' && Number.isFinite(receipt.quantity)
        ? Math.max(0, Math.floor(receipt.quantity))
        : 0;

    const key = valveMaterialStockPathKey(receipt);
    let row = map.get(key);
    if (!row) {
      row = {
        key,
        primaryCategoryId: receipt.primaryCategoryId,
        secondaryCategoryId: receipt.secondaryCategoryId,
        tertiaryCategoryId: receipt.tertiaryCategoryId,
        quaternaryCategoryId: receipt.quaternaryCategoryId,
        primaryCategory: receipt.primaryCategory || '—',
        secondaryCategory: receipt.secondaryCategory,
        tertiaryCategory: receipt.tertiaryCategory,
        quaternaryCategory: receipt.quaternaryCategory,
        inboundTotal: 0,
        outboundTotal: 0,
        balance: 0,
        lastUpdatedAtMs: 0,
      };
      map.set(key, row);
    }

    if (receipt.movementType === VALVE_MATERIAL_MOVEMENT_ADJUST) {
      const delta = receipt.balanceDelta ?? 0;
      if (delta === 0) continue;
      row.balance += delta;
      continue;
    }

    if (qty === 0) continue;

    if (receipt.movementType === VALVE_MATERIAL_MOVEMENT_OUT) {
      row.outboundTotal += qty;
    } else {
      row.inboundTotal += qty;
    }
    row.balance = row.inboundTotal - row.outboundTotal;
  }

  return [...map.values()];
}

function categorySortTuple(
  row: ValveMaterialStockRow,
  byId: Map<string, ValveMaterialCategory>
): number[] {
  const ids = [
    row.primaryCategoryId,
    row.secondaryCategoryId,
    row.tertiaryCategoryId,
    row.quaternaryCategoryId,
  ].filter(Boolean);

  if (ids.length === 0) {
    return [9999, 9999, 9999, 9999];
  }

  return ids.map((id) => {
    const cat = byId.get(id);
    if (!cat) return 9999;
    return cat.sortOrder * 10_000 + cat.level;
  });
}

export function sortValveMaterialStockRows(
  rows: ValveMaterialStockRow[],
  categories: ValveMaterialCategory[]
): ValveMaterialStockRow[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  return [...rows].sort((a, b) => {
    const recent = (b.lastUpdatedAtMs ?? 0) - (a.lastUpdatedAtMs ?? 0);
    if (recent !== 0) return recent;
    const ta = categorySortTuple(a, byId);
    const tb = categorySortTuple(b, byId);
    for (let i = 0; i < Math.max(ta.length, tb.length); i++) {
      const diff = (ta[i] ?? 9999) - (tb[i] ?? 9999);
      if (diff !== 0) return diff;
    }
    const labelA = [a.primaryCategory, a.secondaryCategory, a.tertiaryCategory, a.quaternaryCategory].join(
      '\0'
    );
    const labelB = [b.primaryCategory, b.secondaryCategory, b.tertiaryCategory, b.quaternaryCategory].join(
      '\0'
    );
    return labelA.localeCompare(labelB, 'ko');
  });
}

export type ValveMaterialStockFilterOptions = {
  primaryCategoryId?: string;
  secondaryCategoryId?: string;
  tertiaryCategoryId?: string;
  quaternaryCategoryId?: string;
  hideZeroBalance?: boolean;
};

function matchesCategoryFilter(rowId: string, filterId?: string): boolean {
  if (!filterId) return true;
  return rowId === filterId;
}

/** 입고−출고와 현재고 차이(조정 누적). 현재고 = 입고 − 출고 + 조정합계 */
export function valveMaterialStockAdjustmentNet(row: ValveMaterialStockRow): number {
  return row.balance - (row.inboundTotal - row.outboundTotal);
}

export function filterValveMaterialStockRows(
  rows: ValveMaterialStockRow[],
  options: ValveMaterialStockFilterOptions
): ValveMaterialStockRow[] {
  return rows.filter((row) => {
    if (!matchesCategoryFilter(row.primaryCategoryId, options.primaryCategoryId)) {
      return false;
    }
    if (!matchesCategoryFilter(row.secondaryCategoryId, options.secondaryCategoryId)) {
      return false;
    }
    if (!matchesCategoryFilter(row.tertiaryCategoryId, options.tertiaryCategoryId)) {
      return false;
    }
    if (!matchesCategoryFilter(row.quaternaryCategoryId, options.quaternaryCategoryId)) {
      return false;
    }
    if (options.hideZeroBalance && row.balance === 0) {
      return false;
    }
    return true;
  });
}

export function summarizeValveMaterialStock(rows: ValveMaterialStockRow[]) {
  let inboundTotal = 0;
  let outboundTotal = 0;
  let balanceTotal = 0;
  let negativeSkuCount = 0;

  for (const row of rows) {
    inboundTotal += row.inboundTotal;
    outboundTotal += row.outboundTotal;
    balanceTotal += row.balance;
    if (row.balance < 0) negativeSkuCount += 1;
  }

  return {
    skuCount: rows.length,
    inboundTotal,
    outboundTotal,
    balanceTotal,
    negativeSkuCount,
  };
}