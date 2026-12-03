export const VALVE_ASSEMBLY_SCHEDULES_COLLECTION = 'valveAssemblySchedules';

export const VALVE_ASSEMBLY_REASON_ORDER = 'order' as const;
export const VALVE_ASSEMBLY_REASON_STOCK = 'stock' as const;

export const VALVE_ASSEMBLY_LINE_1 = 'line_1' as const;
export const VALVE_ASSEMBLY_LINE_2 = 'line_2' as const;
export const VALVE_ASSEMBLY_LINE_3 = 'line_3' as const;

export type ValveAssemblyLine =
  | typeof VALVE_ASSEMBLY_LINE_1
  | typeof VALVE_ASSEMBLY_LINE_2
  | typeof VALVE_ASSEMBLY_LINE_3;

export const VALVE_ASSEMBLY_LINE_LABELS: Record<ValveAssemblyLine, string> = {
  [VALVE_ASSEMBLY_LINE_1]: '라인 1',
  [VALVE_ASSEMBLY_LINE_2]: '라인 2',
  [VALVE_ASSEMBLY_LINE_3]: '라인 3',
};

export const VALVE_ASSEMBLY_LINE_OPTIONS: readonly ValveAssemblyLine[] = [
  VALVE_ASSEMBLY_LINE_1,
  VALVE_ASSEMBLY_LINE_2,
  VALVE_ASSEMBLY_LINE_3,
];

export function parseValveAssemblyLine(raw: unknown): ValveAssemblyLine | null {
  if (
    raw === VALVE_ASSEMBLY_LINE_1 ||
    raw === VALVE_ASSEMBLY_LINE_2 ||
    raw === VALVE_ASSEMBLY_LINE_3
  ) {
    return raw;
  }
  return null;
}

export function valveAssemblyLineLabel(line: ValveAssemblyLine | null | undefined): string {
  if (!line) return '';
  return VALVE_ASSEMBLY_LINE_LABELS[line] ?? '';
}

/** 조립 계획 목록 — 종합(라인 1~3·미지정) 또는 라인별 탭 */
export type AssemblyScheduleLineListTab = 'all' | ValveAssemblyLine;

export function filterAssemblySchedulesByLineTab(
  schedules: ValveAssemblySchedule[],
  tab: AssemblyScheduleLineListTab
): ValveAssemblySchedule[] {
  if (tab === 'all') {
    return schedules.filter(
      (s) =>
        s.assemblyLine === null ||
        s.assemblyLine === VALVE_ASSEMBLY_LINE_1 ||
        s.assemblyLine === VALVE_ASSEMBLY_LINE_2 ||
        s.assemblyLine === VALVE_ASSEMBLY_LINE_3
    );
  }
  return schedules.filter((s) => s.assemblyLine === tab);
}

export function assemblyScheduleLineListTabLabel(tab: AssemblyScheduleLineListTab): string {
  if (tab === 'all') return '종합';
  return VALVE_ASSEMBLY_LINE_LABELS[tab];
}

export type ValveAssemblyScheduleReason =
  | typeof VALVE_ASSEMBLY_REASON_ORDER
  | typeof VALVE_ASSEMBLY_REASON_STOCK;

export const VALVE_ASSEMBLY_STATUS_WAITING = 'waiting' as const;
export const VALVE_ASSEMBLY_STATUS_IN_PROGRESS = 'in_progress' as const;
export const VALVE_ASSEMBLY_STATUS_COMPLETED = 'completed' as const;
export const VALVE_ASSEMBLY_STATUS_CANCELLED = 'cancelled' as const;

export type ValveAssemblyScheduleStatus =
  | typeof VALVE_ASSEMBLY_STATUS_WAITING
  | typeof VALVE_ASSEMBLY_STATUS_IN_PROGRESS
  | typeof VALVE_ASSEMBLY_STATUS_COMPLETED
  | typeof VALVE_ASSEMBLY_STATUS_CANCELLED;

export type ValveAssemblySchedule = {
  id: string;
  primaryCategoryId: string;
  /** 조립 사양 — Body·Ball·Insert·Stem·Set Screw·Handle·Handle 색 (카테고리 id) */
  bodyCategoryId: string | null;
  ballCategoryId: string | null;
  insertCategoryId: string | null;
  stemCategoryId: string | null;
  moodBoltCategoryId: string | null;
  handleCategoryId: string | null;
  handleColorCategoryId: string | null;
  /** 이전 단일 경로 저장분(호환) */
  secondaryCategoryId: string | null;
  tertiaryCategoryId: string | null;
  quaternaryCategoryId: string | null;
  quantity: number;
  /** 조립 라인 (line_1 · line_2 · line_3) */
  assemblyLine: ValveAssemblyLine | null;
  /** 누적 완료 수량 */
  completedQuantity: number;
  plannedDateStart: string;
  plannedDateEnd: string;
  /** 이전 단일 예정일(호환) */
  plannedDate: string;
  reason: ValveAssemblyScheduleReason;
  customerOrderRef: string;
  valveModel: string;
  status: ValveAssemblyScheduleStatus;
  memo: string;
  sortOrder: number;
  active: boolean;
  createdAtMs: number;
};

export const VALVE_ASSEMBLY_REASON_LABELS: Record<ValveAssemblyScheduleReason, string> = {
  [VALVE_ASSEMBLY_REASON_ORDER]: '주문',
  [VALVE_ASSEMBLY_REASON_STOCK]: '재고',
};

export const VALVE_ASSEMBLY_STATUS_LABELS: Record<ValveAssemblyScheduleStatus, string> = {
  [VALVE_ASSEMBLY_STATUS_WAITING]: '대기',
  [VALVE_ASSEMBLY_STATUS_IN_PROGRESS]: '조립 중',
  [VALVE_ASSEMBLY_STATUS_COMPLETED]: '완료',
  [VALVE_ASSEMBLY_STATUS_CANCELLED]: '취소',
};

/** 조립 계획 기간(YYYY-MM-DD). 종료 없으면 시작일과 동일 */
export function assemblySchedulePlannedRange(
  row: Pick<ValveAssemblySchedule, 'plannedDateStart' | 'plannedDateEnd' | 'plannedDate'>
): { start: string; end: string } | null {
  const start = row.plannedDateStart.trim() || row.plannedDate.trim();
  const endRaw = row.plannedDateEnd.trim();
  const end = endRaw || start;
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateRe.test(start) || !dateRe.test(end)) return null;
  return { start, end: end < start ? start : end };
}

export function assemblySchedulePlannedRangesOverlap(
  a: { start: string; end: string },
  b: { start: string; end: string }
): boolean {
  return a.start <= b.end && b.start <= a.end;
}

/** 다른 계획과 조립 기간이 겹치는 일정 id (취소 제외) */
export function assemblyScheduleIdsWithOverlappingPlannedDates(
  schedules: ValveAssemblySchedule[]
): Set<string> {
  const items = schedules
    .filter((s) => s.status !== VALVE_ASSEMBLY_STATUS_CANCELLED)
    .map((s) => ({ id: s.id, range: assemblySchedulePlannedRange(s) }))
    .filter((x): x is { id: string; range: { start: string; end: string } } => x.range !== null);

  const overlapped = new Set<string>();
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (assemblySchedulePlannedRangesOverlap(items[i].range, items[j].range)) {
        overlapped.add(items[i].id);
        overlapped.add(items[j].id);
      }
    }
  }
  return overlapped;
}