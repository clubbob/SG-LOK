import {
  parseValveMaterialMovementType,
  VALVE_MATERIAL_MOVEMENT_ADJUST,
  VALVE_MATERIAL_MOVEMENT_IN,
  VALVE_MATERIAL_MOVEMENT_OUT,
  type ValveMaterialCategory,
  type ValveMaterialMovementType,
} from '@/lib/valve/valveMaterialCategory';
import { assemblySecondaryLabels } from '@/lib/valve/valveAssemblySpec';
import type { CategoryAssemblyColumns } from '@/lib/valve/valveMaterialCategoryAssemblyUi';
import { isSetScrewSecondaryDbLabel } from '@/lib/valve/valveAssemblySpec';
import { isHandlePartDbLabel, valvePartCategoryDisplayName } from '@/lib/valve/valveProductComposition';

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

  const primaryCategory = String(data.primaryCategory ?? '').trim();
  const primaryCategoryId = String(data.primaryCategoryId ?? '').trim();
  if (!primaryCategoryId && (!primaryCategory || primaryCategory === '—')) return null;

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
        primaryCategory: receipt.primaryCategory,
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

/** 재고 행 — 바디 0 … 스탬 3 · 무두볼트 4 · 핸들 5 */
export function valveMaterialStockDisplayPartOrder(row: ValveMaterialStockRow): number {
  const L = assemblySecondaryLabels(row.primaryCategory);
  const sec = row.secondaryCategory.trim();
  if (sec === L.body) return 0;
  if (sec === L.insert) return 1;
  if (sec === L.ball) return 2;
  if (sec === L.stem) return 3;
  if (isSetScrewSecondaryDbLabel(sec)) return 4;
  if (sec === L.handle) return 5;
  return 99;
}

/** 재고 현황에 표시 (입고 없이 조립 출고만 된 경우 현재고 마이너스로 보여 줌) */
export function shouldHideOutboundOnlyStockRow(_row: ValveMaterialStockRow): boolean {
  return false;
}

/** 제품별 구성 순(바디→인써트→볼→스탬→무두볼트→핸들), 같은 부품은 사양 라벨 순 */
export function sortValveMaterialStockRows(
  rows: ValveMaterialStockRow[],
  _categories: ValveMaterialCategory[]
): ValveMaterialStockRow[] {
  return [...rows].sort((a, b) => {
    const byProduct = a.primaryCategory.localeCompare(b.primaryCategory, 'ko');
    if (byProduct !== 0) return byProduct;
    const partA = valveMaterialStockDisplayPartOrder(a);
    const partB = valveMaterialStockDisplayPartOrder(b);
    if (partA !== partB) return partA - partB;
    const specA = [a.tertiaryCategory, a.quaternaryCategory].join('\0');
    const specB = [b.tertiaryCategory, b.quaternaryCategory].join('\0');
    const bySpec = specA.localeCompare(specB, 'ko');
    if (bySpec !== 0) return bySpec;
    return a.key.localeCompare(b.key);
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

/** 재고 현황 — 현재고 부족(0 이하, 화면 빨간/회색 표시와 동일) */
export function isValveMaterialStockShortage(row: Pick<ValveMaterialStockRow, 'balance'>): boolean {
  return row.balance <= 0;
}

/** 구성 열 → 제품·부품·사양 (입출고·조정·묶음 전표) */
export function categoryAssemblyColumnsToPartSpec(cols: CategoryAssemblyColumns): {
  product: string;
  part: string;
  spec: string;
} {
  const product = cols.valveType.trim() || '—';
  const L = assemblySecondaryLabels(product);
  const slots: Array<{ part: string; spec: string }> = [];

  const push = (dbLabel: string, spec: string) => {
    const s = spec.trim();
    if (!s) return;
    slots.push({
      part: valvePartCategoryDisplayName(dbLabel) || dbLabel,
      spec: s,
    });
  };

  push(L.body, cols.body);
  push(L.insert, cols.insert);
  push(L.ball, cols.ball);
  push(L.stem, cols.stem);
  push(L.moodBolt, cols.moodBolt);
  if (cols.handle || cols.color) {
    const handleSpec = [cols.handle, cols.color].filter((x) => x.trim()).join(' · ');
    push(L.handle, handleSpec);
  }

  if (slots.length === 0) {
    return { product, part: '—', spec: '—' };
  }
  if (slots.length === 1) {
    return { product, part: slots[0].part, spec: slots[0].spec };
  }
  return {
    product,
    part: `${slots.length}개 부품`,
    spec: slots.map((s) => `${s.part} ${s.spec}`).join(' · '),
  };
}

export type AssemblyScheduleSpecPartLabels = {
  body?: string;
  insert?: string;
  ball?: string;
  stem?: string;
  moodBolt?: string;
  handle?: string;
  color?: string;
};

function trimSpecPart(value: string | undefined): string {
  return value?.trim() ?? '';
}

/** 조립 계획 현황 — 구성별 사양 셀(스탬 다음 무두볼트) */
export function assemblyScheduleSpecPartCells(parts: AssemblyScheduleSpecPartLabels): {
  body: string;
  insert: string;
  ball: string;
  stem: string;
  moodBolt: string;
  handle: string;
  color: string;
  summary: string;
} {
  const body = trimSpecPart(parts.body);
  const insert = trimSpecPart(parts.insert);
  const ball = trimSpecPart(parts.ball);
  const stem = trimSpecPart(parts.stem);
  const moodBolt = trimSpecPart(parts.moodBolt);
  const handle = trimSpecPart(parts.handle);
  const color = trimSpecPart(parts.color);
  const display = (s: string) => (s ? s : '—');
  return {
    body: display(body),
    insert: display(insert),
    ball: display(ball),
    stem: display(stem),
    moodBolt: display(moodBolt),
    handle: display(handle),
    color: display(color),
    summary: assemblyScheduleSpecSummaryLine(parts),
  };
}

/** 조립 계획·완료 — 카테고리 라벨을 한 줄 사양으로 */
export function assemblyScheduleSpecSummaryLine(parts: AssemblyScheduleSpecPartLabels): string {
  const segments = [
    parts.body,
    parts.insert,
    parts.ball,
    parts.stem,
    parts.moodBolt,
    parts.handle,
    parts.color,
  ]
    .map((s) => s?.trim())
    .filter((s): s is string => Boolean(s));
  return segments.length > 0 ? segments.join(' · ') : '—';
}

/** 재고 목록 테이블 — 품목별 1행(부품·사양 열), 조립 8열 분산 방지 */
export function valveMaterialStockRowTableDisplay(
  row: Pick<
    ValveMaterialStockRow,
    'primaryCategory' | 'secondaryCategory' | 'tertiaryCategory' | 'quaternaryCategory'
  >
): { product: string; part: string; spec: string } {
  const product = row.primaryCategory.trim() || '—';
  const part =
    valvePartCategoryDisplayName(row.secondaryCategory) || row.secondaryCategory.trim() || '—';
  const specParts: string[] = [];
  const tertiary = row.tertiaryCategory.trim();
  if (tertiary) specParts.push(tertiary);
  if (isHandlePartDbLabel(row.secondaryCategory)) {
    const color = row.quaternaryCategory.trim();
    if (color) specParts.push(color);
  }
  const spec = specParts.join(' · ') || '—';
  return { product, part, spec };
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