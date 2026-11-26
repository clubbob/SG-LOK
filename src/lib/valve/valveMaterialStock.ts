import {
  VALVE_MATERIAL_MOVEMENT_IN,
  VALVE_MATERIAL_MOVEMENT_OUT,
  type ValveMaterialCategory,
  type ValveMaterialMovementType,
} from '@/lib/valve/valveMaterialCategory';

export function parseValveMaterialReceiptDocForStock(
  data: Record<string, unknown>
): ValveMaterialReceiptForStock | null {
  const movementRaw = String(data.movementType ?? VALVE_MATERIAL_MOVEMENT_IN);
  const movementType: ValveMaterialMovementType =
    movementRaw === VALVE_MATERIAL_MOVEMENT_OUT ? VALVE_MATERIAL_MOVEMENT_OUT : VALVE_MATERIAL_MOVEMENT_IN;
  const quantity =
    typeof data.quantity === 'number' && Number.isFinite(data.quantity) ? data.quantity : 0;
  if (quantity <= 0) return null;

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
    quantity,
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
    if (qty === 0) continue;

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
      };
      map.set(key, row);
    }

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