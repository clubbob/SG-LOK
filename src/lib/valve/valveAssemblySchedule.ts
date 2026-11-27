export const VALVE_ASSEMBLY_SCHEDULES_COLLECTION = 'valveAssemblySchedules';

export const VALVE_ASSEMBLY_REASON_ORDER = 'order' as const;
export const VALVE_ASSEMBLY_REASON_STOCK = 'stock' as const;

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
  /** 조립 사양 — Body·Insert·Stem·Handle·Handle 색 (카테고리 id) */
  bodyCategoryId: string | null;
  insertCategoryId: string | null;
  stemCategoryId: string | null;
  handleCategoryId: string | null;
  handleColorCategoryId: string | null;
  /** 이전 단일 경로 저장분(호환) */
  secondaryCategoryId: string | null;
  tertiaryCategoryId: string | null;
  quaternaryCategoryId: string | null;
  quantity: number;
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