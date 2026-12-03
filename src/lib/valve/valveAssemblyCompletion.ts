import {
  VALVE_ASSEMBLY_REASON_ORDER,
  VALVE_ASSEMBLY_REASON_STOCK,
  VALVE_ASSEMBLY_STATUS_CANCELLED,
  VALVE_ASSEMBLY_STATUS_COMPLETED,
  VALVE_ASSEMBLY_STATUS_IN_PROGRESS,
  VALVE_ASSEMBLY_STATUS_WAITING,
  type ValveAssemblySchedule,
  type ValveAssemblyScheduleReason,
  type ValveAssemblyScheduleStatus,
} from '@/lib/valve/valveAssemblySchedule';

export const VALVE_ASSEMBLY_COMPLETIONS_COLLECTION = 'valveAssemblyCompletions';

export type ValveAssemblyCompletion = {
  id: string;
  assemblyScheduleId: string;
  /** 이번 등록 완료 수량 */
  quantity: number;
  /** 등록 시점 계획 수량 */
  plannedQuantity?: number;
  /** 등록 후 누적 완료 수량 */
  scheduleCompletedQuantityAfter?: number;
  /** 등록 후 잔여 수량 */
  scheduleRemainingQuantityAfter?: number;
  /** 완료일 YYYY-MM-DD */
  completedOn: string;
  valveModel: string;
  primaryCategoryId: string;
  reason: ValveAssemblyScheduleReason;
  customerOrderRef: string;
  memo: string;
  createdAtMs: number;
  createdBy: string;
};

function parseCompletionReason(raw: unknown): ValveAssemblyScheduleReason {
  if (raw === VALVE_ASSEMBLY_REASON_STOCK) return VALVE_ASSEMBLY_REASON_STOCK;
  return VALVE_ASSEMBLY_REASON_ORDER;
}

export function valveAssemblyCompletionFromFirestore(
  id: string,
  data: Record<string, unknown>
): ValveAssemblyCompletion {
  const createdAt = data.createdAt as { toMillis?: () => number; seconds?: number } | undefined;
  let createdAtMs = 0;
  if (createdAt && typeof createdAt.toMillis === 'function') {
    createdAtMs = createdAt.toMillis();
  } else if (createdAt && typeof createdAt.seconds === 'number') {
    createdAtMs = createdAt.seconds * 1000;
  }
  const qtyRaw = data.quantity;
  const quantity =
    typeof qtyRaw === 'number' && Number.isFinite(qtyRaw) ? Math.max(0, Math.floor(qtyRaw)) : 0;
  return {
    id,
    assemblyScheduleId: String(data.assemblyScheduleId ?? '').trim(),
    quantity,
    plannedQuantity:
      typeof data.plannedQuantity === 'number' && Number.isFinite(data.plannedQuantity)
        ? Math.max(0, Math.floor(data.plannedQuantity))
        : undefined,
    scheduleCompletedQuantityAfter:
      typeof data.scheduleCompletedQuantityAfter === 'number' &&
      Number.isFinite(data.scheduleCompletedQuantityAfter)
        ? Math.max(0, Math.floor(data.scheduleCompletedQuantityAfter))
        : undefined,
    scheduleRemainingQuantityAfter:
      typeof data.scheduleRemainingQuantityAfter === 'number' &&
      Number.isFinite(data.scheduleRemainingQuantityAfter)
        ? Math.max(0, Math.floor(data.scheduleRemainingQuantityAfter))
        : undefined,
    completedOn: String(data.completedOn ?? '').trim().slice(0, 10),
    valveModel: String(data.valveModel ?? '').trim(),
    primaryCategoryId: String(data.primaryCategoryId ?? '').trim(),
    reason: parseCompletionReason(data.reason),
    customerOrderRef: String(data.customerOrderRef ?? '').trim(),
    memo: String(data.memo ?? '').trim(),
    createdAtMs,
    createdBy: String(data.createdBy ?? '').trim(),
  };
}

/** 화면·엑셀 — 완료일·등록 시각 오름차순(먼저 등록된 것이 위) */
export function sortValveAssemblyCompletions(items: ValveAssemblyCompletion[]): ValveAssemblyCompletion[] {
  return sortAssemblyCompletionsChronological(items);
}

export function assemblyScheduleCompletedQuantity(
  row: Pick<ValveAssemblySchedule, 'completedQuantity'>
): number {
  const v = row.completedQuantity;
  if (typeof v === 'number' && Number.isFinite(v)) return Math.max(0, Math.floor(v));
  return 0;
}

export function assemblyScheduleRemainingQuantity(row: Pick<ValveAssemblySchedule, 'quantity' | 'completedQuantity'>): number {
  const plan = typeof row.quantity === 'number' && Number.isFinite(row.quantity) ? Math.max(0, Math.floor(row.quantity)) : 0;
  return Math.max(0, plan - assemblyScheduleCompletedQuantity(row));
}

export function deriveAssemblyScheduleStatusAfterCompletion(
  plannedQty: number,
  completedQty: number,
  current: ValveAssemblyScheduleStatus
): ValveAssemblyScheduleStatus {
  if (current === VALVE_ASSEMBLY_STATUS_CANCELLED) return current;
  if (completedQty >= plannedQty && plannedQty > 0) return VALVE_ASSEMBLY_STATUS_COMPLETED;
  if (completedQty > 0) return VALVE_ASSEMBLY_STATUS_IN_PROGRESS;
  return VALVE_ASSEMBLY_STATUS_WAITING;
}

export function completionRowPlannedQuantity(
  row: ValveAssemblyCompletion,
  schedule: Pick<ValveAssemblySchedule, 'quantity'> | undefined
): number {
  if (row.plannedQuantity != null) return row.plannedQuantity;
  if (schedule && Number.isFinite(schedule.quantity)) return Math.max(0, Math.floor(schedule.quantity));
  return 0;
}

export function completionRowCompletedQuantity(
  row: ValveAssemblyCompletion,
  schedule: Pick<ValveAssemblySchedule, 'completedQuantity'> | undefined
): number {
  if (row.scheduleCompletedQuantityAfter != null) return row.scheduleCompletedQuantityAfter;
  if (schedule) return assemblyScheduleCompletedQuantity(schedule);
  return row.quantity;
}

export function completionRowRemainingQuantity(
  row: ValveAssemblyCompletion,
  schedule: Pick<ValveAssemblySchedule, 'quantity' | 'completedQuantity'> | undefined
): number {
  if (row.scheduleRemainingQuantityAfter != null) return row.scheduleRemainingQuantityAfter;
  if (schedule) return assemblyScheduleRemainingQuantity(schedule);
  const plan = completionRowPlannedQuantity(row, schedule);
  return Math.max(0, plan - row.quantity);
}

/** 조립 완료 목록 — 해당 등록 직전 미완료(계획 − 이전 누적 완료) */
export function completionRowUncompletedBeforeEntry(
  row: ValveAssemblyCompletion,
  schedule: Pick<ValveAssemblySchedule, 'quantity' | 'completedQuantity'> | undefined
): number {
  const plan = completionRowPlannedQuantity(row, schedule);
  if (row.scheduleCompletedQuantityAfter != null) {
    const completedBefore = Math.max(0, row.scheduleCompletedQuantityAfter - row.quantity);
    return Math.max(0, plan - completedBefore);
  }
  return plan;
}

/** 동일 조립 계획 내 완료 등록 — 누적 스냅샷 재계산용 시간순 */
export function sortAssemblyCompletionsChronological(
  items: ValveAssemblyCompletion[]
): ValveAssemblyCompletion[] {
  return [...items].sort((a, b) => {
    const byDate = a.completedOn.localeCompare(b.completedOn);
    if (byDate !== 0) return byDate;
    return a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id);
  });
}

export type AssemblyCompletionSnapshotPatch = {
  id: string;
  plannedQuantity: number;
  scheduleCompletedQuantityAfter: number;
  scheduleRemainingQuantityAfter: number;
};

/** 완료 등록 수량 합계·행별 스냅샷·계획 상태 */
export function buildAssemblyCompletionSnapshotsForSchedule(
  plannedQty: number,
  completions: ValveAssemblyCompletion[],
  currentStatus: ValveAssemblyScheduleStatus
): {
  completedTotal: number;
  snapshots: AssemblyCompletionSnapshotPatch[];
  nextStatus: ValveAssemblyScheduleStatus;
} {
  const planned = Math.max(0, Math.floor(plannedQty));
  const sorted = sortAssemblyCompletionsChronological(completions);
  let running = 0;
  const snapshots: AssemblyCompletionSnapshotPatch[] = [];
  for (const row of sorted) {
    const qty = Math.max(0, Math.floor(row.quantity));
    running += qty;
    snapshots.push({
      id: row.id,
      plannedQuantity: planned,
      scheduleCompletedQuantityAfter: running,
      scheduleRemainingQuantityAfter: Math.max(0, planned - running),
    });
  }
  return {
    completedTotal: running,
    snapshots,
    nextStatus: deriveAssemblyScheduleStatusAfterCompletion(planned, running, currentStatus),
  };
}

export function filterCompletionsByCompletedOnRange(
  items: ValveAssemblyCompletion[],
  from: string,
  to: string
): ValveAssemblyCompletion[] {
  const fromKey = from.trim();
  const toKey = to.trim();
  if (!fromKey && !toKey) return items;
  return items.filter((row) => {
    const d = row.completedOn.trim();
    if (!d) return false;
    if (fromKey && d < fromKey) return false;
    if (toKey && d > toKey) return false;
    return true;
  });
}