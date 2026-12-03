import {
  assemblySchedulePartDisplayBySlot,
  assemblySchedulePartDisplayColumns,
  assemblySpecUsesBallPart,
  categoryAssemblyFormDisplayColumns,
  mergeCategoryAssemblyColumns,
  receiptDocAssemblyPartSlot,
  receiptLabelsToAssemblyColumns,
  type CategoryAssemblyColumns,
} from '@/lib/valve/valveMaterialCategoryAssemblyUi';
import type { ValveMaterialCategory } from '@/lib/valve/valveMaterialCategory';
import {
  parseValveMaterialMovementType,
  VALVE_MATERIAL_MOVEMENT_IN,
  VALVE_MATERIAL_MOVEMENT_OUT,
  type ValveMaterialMovementType,
} from '@/lib/valve/valveMaterialCategory';
import type { ValveAssemblySchedule } from '@/lib/valve/valveAssemblySchedule';
import type { ValveMaterialStockFilterOptions } from '@/lib/valve/valveMaterialStock';
import { assemblySecondaryLabels } from '@/lib/valve/valveAssemblySpec';

/** 입·출고일(YYYY-MM-DD) 기준 기간 포함 여부. from/to 비우면 해당쪽 무제한 */
export function receiptOnInDateRange(
  receivedOn: string,
  from: string,
  to: string
): boolean {
  const day = receivedOn.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return false;
  }
  let start = from.trim();
  let end = to.trim();
  if (start && end && start > end) {
    [start, end] = [end, start];
  }
  if (start && day < start) return false;
  if (end && day > end) return false;
  return true;
}

function parseDisplayAssembly(raw: unknown): CategoryAssemblyColumns | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const cols: CategoryAssemblyColumns = {
    valveType: String(o.valveType ?? '').trim(),
    body: String(o.body ?? '').trim(),
    ball: String(o.ball ?? '').trim(),
    insert: String(o.insert ?? '').trim(),
    stem: String(o.stem ?? '').trim(),
    moodBolt: String(o.moodBolt ?? '').trim(),
    handle: String(o.handle ?? '').trim(),
    color: String(o.color ?? '').trim(),
  };
  if (
    !cols.valveType &&
    !cols.body &&
    !cols.ball &&
    !cols.insert &&
    !cols.stem &&
    !cols.moodBolt &&
    !cols.handle &&
    !cols.color
  ) {
    return null;
  }
  return cols;
}

export function parseValveMaterialReceiptSourceRow(
  id: string,
  data: Record<string, unknown>,
  createdAtText: string
): ValveMaterialReceiptSourceRow {
  return {
    id,
    movementType: parseValveMaterialMovementType(String(data.movementType ?? VALVE_MATERIAL_MOVEMENT_IN)),
    primaryCategoryId: String(data.primaryCategoryId ?? '').trim(),
    secondaryCategoryId: String(data.secondaryCategoryId ?? '').trim(),
    tertiaryCategoryId: String(data.tertiaryCategoryId ?? '').trim(),
    quaternaryCategoryId: String(data.quaternaryCategoryId ?? '').trim(),
    primaryCategory: String(data.primaryCategory ?? '').trim(),
    secondaryCategory: String(data.secondaryCategory ?? '').trim(),
    tertiaryCategory: String(data.tertiaryCategory ?? '').trim(),
    quaternaryCategory: String(data.quaternaryCategory ?? '').trim(),
    receivedOn: String(data.receivedOn ?? '-'),
    quantity:
      typeof data.quantity === 'number' && Number.isFinite(data.quantity) ? data.quantity : 0,
    memo: String(data.memo ?? '').trim(),
    createdAtText,
    registrationGroupId: String(data.registrationGroupId ?? '').trim(),
    assemblyScheduleId: String(data.assemblyScheduleId ?? '').trim(),
    assemblyPartOrder:
      typeof data.assemblyPartOrder === 'number' && Number.isFinite(data.assemblyPartOrder)
        ? Math.trunc(data.assemblyPartOrder)
        : null,
    displayAssembly: parseDisplayAssembly(data.displayAssembly),
    balanceDelta: parseReceiptBalanceDelta(data),
    balanceBefore: parseReceiptOptionalStockCount(data, 'balanceBefore'),
    balanceAfter: parseReceiptOptionalStockCount(data, 'balanceAfter'),
  };
}

export type ValveMaterialReceiptSourceRow = {
  id: string;
  movementType: ValveMaterialMovementType;
  primaryCategoryId: string;
  secondaryCategoryId: string;
  tertiaryCategoryId: string;
  quaternaryCategoryId: string;
  primaryCategory: string;
  secondaryCategory: string;
  tertiaryCategory: string;
  quaternaryCategory: string;
  receivedOn: string;
  quantity: number;
  memo: string;
  createdAtText: string;
  registrationGroupId: string;
  assemblyScheduleId: string;
  assemblyPartOrder: number | null;
  displayAssembly: CategoryAssemblyColumns | null;
  balanceDelta: number;
  balanceBefore: number | null;
  balanceAfter: number | null;
};

function receiptRowAssemblyColumns(row: ValveMaterialReceiptSourceRow): CategoryAssemblyColumns {
  if (row.displayAssembly) {
    return row.displayAssembly;
  }
  return receiptLabelsToAssemblyColumns(
    row.primaryCategory,
    row.secondaryCategory,
    row.tertiaryCategory,
    row.quaternaryCategory
  );
}

/** 입·출고 내역 memo — 수기 등록 시 제품 코드, 조립 출고는 괄호 안 코드 */
export function receiptProductCodeLabel(memo: string): string {
  const m = memo.trim();
  const match = /^조립 일정 출고 \((.+)\)\s*$/.exec(m);
  if (match) return match[1].trim();
  return m;
}

/** 내역 삭제 시 실제 전표 id (조립 출고 묶음은 배치 전체) */
export function receiptDeleteIdsForDisplayRow(
  row: ValveMaterialReceiptDisplayRow,
  outboundSourceRows: ValveMaterialReceiptSourceRow[],
  assemblyOutboundBatchSize: Map<string, number>
): string[] {
  const asmId = row.assemblyScheduleId.trim();
  const asmBatchCount = asmId ? assemblyOutboundBatchSize.get(asmId) ?? 0 : 0;
  if (asmId && asmBatchCount > 1) {
    return [
      ...new Set(
        outboundSourceRows
          .filter((r) => r.assemblyScheduleId.trim() === asmId)
          .map((r) => r.id)
      ),
    ];
  }
  return row.sourceIds;
}

export type ValveMaterialReceiptDisplayRow = {
  id: string;
  movementType: ValveMaterialMovementType;
  receivedOn: string;
  quantity: number;
  memo: string;
  createdAtText: string;
  assembly: CategoryAssemblyColumns;
  balanceDelta: number;
  balanceBefore: number | null;
  balanceAfter: number | null;
  sourceIds: string[];
  assemblyScheduleId: string;
};

function isAssemblyScheduleOutboundReceipt(row: ValveMaterialReceiptSourceRow): boolean {
  if (row.movementType !== VALVE_MATERIAL_MOVEMENT_OUT) return false;
  if (row.assemblyPartOrder != null) return true;
  return row.memo.includes('조립 일정 출고');
}

/** 같은 조립 배치에서 scheduleId 가 빠진 전표를 묶을 때 쓰는 지문 */
function assemblyScheduleOutboundBurstKey(row: ValveMaterialReceiptSourceRow): string | null {
  if (!isAssemblyScheduleOutboundReceipt(row)) return null;
  return [row.receivedOn.trim(), String(row.quantity), row.memo.trim(), row.createdAtText.trim()].join(
    '\u0001'
  );
}

/** 조립 출고 — 일부 전표에만 assemblyScheduleId 가 있는 경우 같은 배치로 묶음(표시·삭제 누락 방지) */
export function linkOrphanAssemblyScheduleOutboundRows(
  rows: ValveMaterialReceiptSourceRow[]
): ValveMaterialReceiptSourceRow[] {
  const burstToScheduleId = new Map<string, string>();
  const ambiguousBursts = new Set<string>();

  for (const row of rows) {
    const burst = assemblyScheduleOutboundBurstKey(row);
    if (!burst) continue;
    const scheduleId = row.assemblyScheduleId.trim();
    if (!scheduleId) continue;
    const existing = burstToScheduleId.get(burst);
    if (existing && existing !== scheduleId) {
      ambiguousBursts.add(burst);
    } else {
      burstToScheduleId.set(burst, scheduleId);
    }
  }

  return rows.map((row) => {
    if (row.assemblyScheduleId.trim()) return row;
    const burst = assemblyScheduleOutboundBurstKey(row);
    if (!burst || ambiguousBursts.has(burst)) return row;
    const scheduleId = burstToScheduleId.get(burst);
    if (!scheduleId) return row;
    return { ...row, assemblyScheduleId: scheduleId };
  });
}

function displayGroupKey(row: ValveMaterialReceiptSourceRow): string {
  const explicit = row.registrationGroupId.trim();
  if (explicit) return `reg:${explicit}`;
  return `single:${row.id}`;
}

/** 전표 경로(2차 카테고리) 기준 구성 열 순서 — 바디 0 … 핸들 4 (구형 4경로는 order·2차 라벨 병행) */
export function receiptDisplayPartOrder(row: ValveMaterialReceiptSourceRow): number {
  const L = assemblySecondaryLabels(row.primaryCategory);
  const sec = row.secondaryCategory.trim();
  if (sec === L.body) return 0;
  if (sec === L.insert) return 1;
  if (sec === L.ball) return 2;
  if (sec === L.stem) return 3;
  if (sec === L.handle) return 4;
  if (row.assemblyPartOrder != null) return row.assemblyPartOrder;
  return 99;
}

/** 입·출고 내역 — 일시·등록 최신이 위; 조립 출고 묶음은 차감 순 역순 표시(바디가 아래·먼저) */
export function sortValveMaterialReceiptSourceRowsForDisplay(
  rows: ValveMaterialReceiptSourceRow[]
): ValveMaterialReceiptSourceRow[] {
  return [...rows].sort((a, b) => {
    const byReceivedOn = b.receivedOn.localeCompare(a.receivedOn);
    if (byReceivedOn !== 0) return byReceivedOn;
    const byCreated = b.createdAtText.localeCompare(a.createdAtText);
    if (byCreated !== 0) return byCreated;
    const asmA = a.assemblyScheduleId.trim();
    const asmB = b.assemblyScheduleId.trim();
    if (asmA !== asmB) {
      if (asmA && asmB) return asmB.localeCompare(asmA);
      if (asmA) return -1;
      if (asmB) return 1;
    }
    const partA = receiptDisplayPartOrder(a);
    const partB = receiptDisplayPartOrder(b);
    if (partA !== partB) {
      if (asmA && asmA === asmB) return partB - partA;
      return partB - partA;
    }
    return b.id.localeCompare(a.id);
  });
}

export function scheduleToAssemblyDisplayColumns(
  schedule: ValveAssemblySchedule,
  categories: ValveMaterialCategory[]
): CategoryAssemblyColumns {
  const primaryLabel =
    categories.find((c) => c.id === schedule.primaryCategoryId)?.label ?? schedule.valveModel.trim() ?? '';
  return categoryAssemblyFormDisplayColumns(
    {
      primaryCategoryId: schedule.primaryCategoryId,
      bodyCategoryId: schedule.bodyCategoryId ?? '',
      ballCategoryId: schedule.ballCategoryId ?? '',
      insertCategoryId: schedule.insertCategoryId ?? '',
      stemCategoryId: schedule.stemCategoryId ?? '',
      moodBoltCategoryId: '',
      handleCategoryId: schedule.handleCategoryId ?? '',
      handleColorCategoryId: schedule.handleColorCategoryId ?? '',
      label: primaryLabel,
    },
    categories,
    primaryLabel
  );
}

/** 출고 내역 — 조립 일정 연동 전표에 부품별 표시 열 보강(기존 데이터·displayAssembly 없음 대비) */
export function enrichAssemblyScheduleOutboundSourceRows(
  rows: ValveMaterialReceiptSourceRow[],
  schedulesById: Map<string, ValveAssemblySchedule>,
  categories: ValveMaterialCategory[]
): ValveMaterialReceiptSourceRow[] {
  const linked = linkOrphanAssemblyScheduleOutboundRows(rows);
  return linked.map((row) => {
    const scheduleId = row.assemblyScheduleId.trim();
    if (!scheduleId || row.assemblyPartOrder == null) {
      if (row.displayAssembly) return row;
      return row;
    }
    const schedule = schedulesById.get(scheduleId);
    if (!schedule) return row;
    const full = scheduleToAssemblyDisplayColumns(schedule, categories);
    const usesBall = assemblySpecUsesBallPart({
      bodyCategoryId: schedule.bodyCategoryId,
      ballCategoryId: schedule.ballCategoryId,
    });
    const slot = receiptDocAssemblyPartSlot(row.primaryCategory, row.secondaryCategory);
    const displayAssembly = slot
      ? assemblySchedulePartDisplayBySlot(full, slot)
      : assemblySchedulePartDisplayColumns(full, row.assemblyPartOrder ?? 99, usesBall);
    return {
      ...row,
      displayAssembly,
    };
  });
}

/** registrationGroupId 가 같은 전표만 한 줄로 묶음. 조립 출고는 부품별로 각각 한 행 */
export function groupValveMaterialReceiptListRows(
  rows: ValveMaterialReceiptSourceRow[]
): ValveMaterialReceiptDisplayRow[] {
  const buckets = new Map<string, ValveMaterialReceiptSourceRow[]>();
  const bucketOrder: string[] = [];
  for (const row of rows) {
    const key = displayGroupKey(row);
    if (!buckets.has(key)) {
      buckets.set(key, []);
      bucketOrder.push(key);
    }
    buckets.get(key)!.push(row);
  }

  return bucketOrder.map((key) => {
    const members = [...buckets.get(key)!].sort(
      (a, b) => receiptDisplayPartOrder(a) - receiptDisplayPartOrder(b)
    );
    const first = members[0];
    const assembly = mergeCategoryAssemblyColumns(...members.map(receiptRowAssemblyColumns));
    return {
      id: first.id,
      movementType: first.movementType,
      receivedOn: first.receivedOn,
      quantity: first.quantity,
      memo: first.memo,
      createdAtText: first.createdAtText,
      assembly,
      balanceDelta: first.balanceDelta,
      balanceBefore: first.balanceBefore,
      balanceAfter: first.balanceAfter,
      sourceIds: members.map((m) => m.id),
      assemblyScheduleId: members.map((m) => m.assemblyScheduleId.trim()).find(Boolean) ?? '',
    };
  });
}

export function parseReceiptBalanceDelta(data: Record<string, unknown>): number {
  return typeof data.balanceDelta === 'number' && Number.isFinite(data.balanceDelta)
    ? Math.trunc(data.balanceDelta)
    : 0;
}

export function parseReceiptOptionalStockCount(data: Record<string, unknown>, key: string): number | null {
  const v = data[key];
  return typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : null;
}

function matchesId(rowId: string, filterId?: string): boolean {
  if (!filterId) return true;
  return rowId === filterId;
}

/** 재고 화면 필터와 동일 기준으로 조정 내역 거르기 */
export function filterReceiptRowsByStockOptions(
  rows: ValveMaterialReceiptSourceRow[],
  options: ValveMaterialStockFilterOptions
): ValveMaterialReceiptSourceRow[] {
  return rows.filter((row) => {
    if (!matchesId(row.primaryCategoryId, options.primaryCategoryId)) return false;
    if (!matchesId(row.secondaryCategoryId, options.secondaryCategoryId)) return false;
    if (!matchesId(row.tertiaryCategoryId, options.tertiaryCategoryId)) return false;
    if (!matchesId(row.quaternaryCategoryId, options.quaternaryCategoryId)) return false;
    return true;
  });
}