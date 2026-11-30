/** 자재 입·출고·조정 내역 테이블 — 한 행·열 정렬·너비 균형 */
export const VALVE_RECEIPT_TABLE_TH =
  'px-2 py-2 font-medium text-gray-700 text-xs sm:text-sm whitespace-nowrap align-middle';

export const VALVE_RECEIPT_TABLE_TD = 'px-2 py-1.5 text-xs sm:text-sm align-middle';

/** table-fixed + colgroup — 제품 열이 남는 너비를 삼키지 않도록 % 고정 */
export const VALVE_RECEIPT_COL_WIDTH = {
  no: '',
  date: '',
  product: '',
  body: '',
  assemblyPart: '',
  qty: '',
  reason: '',
  registered: '',
  actions: '',
} as const;

/** 입·출고 내역 (13열) — 합 100% */
export const VALVE_RECEIPT_COLGROUP_INOUT: readonly number[] = [
  3, 7, 11, 5, 5, 5, 4.5, 5, 4.5, 6, 13, 10, 21,
];

/** 조정 탭 (14열) — 합 100% */
export const VALVE_RECEIPT_COLGROUP_ADJUST: readonly number[] = [
  3, 6.5, 10, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 17, 23,
];

/** 재고 패널 조정 내역 (13열) — 합 100% */
export const VALVE_RECEIPT_COLGROUP_ADJUST_PANEL: readonly number[] = [
  3, 7, 11.5, 5, 5, 5, 4.5, 5, 4.5, 5.5, 5.5, 5.5, 33,
];

/** 조립 계획 목록 (17열) — 합 100% */
export const VALVE_ASSEMBLY_SCHEDULE_LIST_COLGROUP: readonly number[] = [
  3, 7.5, 4, 5.5, 10.5, 4, 7.5, 5, 5, 4.5, 5, 6, 5.5, 5.5, 5.5, 5.5, 10.5,
];

/** 조립 계획 현황 (19열: 계획·완료·잔여·관리 포함) — 합 100% */
export const VALVE_ASSEMBLY_SCHEDULE_STATUS_COLGROUP: readonly number[] = [
  2, 5.5, 3, 4.5, 9.5, 3, 3, 3, 9, 5, 5, 3.5, 3.5, 6, 4, 5.5, 5.5, 2, 4,
];

/** 조립 완료 목록 (9열: No·등록일시·목적·고객사·제품코드·계획·완료·잔여·비고) — 합 100% */
export const VALVE_ASSEMBLY_COMPLETION_LIST_COLGROUP: readonly number[] = [
  4, 12, 4.5, 10, 17, 4.5, 4.5, 4.5, 3.5,
];

type AsmScheduleListCol =
  | 'no'
  | 'registered'
  | 'reason'
  | 'customer'
  | 'code'
  | 'qty'
  | 'product'
  | 'part'
  | 'date'
  | 'dateEnd'
  | 'memo'
  | 'handlePart'
  | 'actions';

const ASM_SCHEDULE_CELL_ALIGN: Record<AsmScheduleListCol, string> = {
  no: 'text-center tabular-nums',
  registered: 'text-center tabular-nums whitespace-nowrap',
  reason: 'text-center whitespace-nowrap',
  customer: 'text-left max-w-0 truncate',
  code: 'text-left max-w-0 truncate',
  qty: 'text-right tabular-nums whitespace-nowrap',
  product: 'text-left max-w-0 truncate',
  part: 'text-center max-w-0 truncate',
  handlePart: 'text-left max-w-0 truncate',
  date: 'text-center tabular-nums whitespace-nowrap',
  dateEnd: 'text-center tabular-nums whitespace-nowrap pr-3 sm:pr-4',
  memo: 'text-center whitespace-nowrap pl-3 sm:pl-4',
  actions: 'text-center whitespace-nowrap',
};

export function asmScheduleListTh(col: AsmScheduleListCol, extra = ''): string {
  return [VALVE_RECEIPT_TABLE_TH, ASM_SCHEDULE_CELL_ALIGN[col], extra].filter(Boolean).join(' ');
}

export function asmScheduleListTd(col: AsmScheduleListCol, extra = ''): string {
  return [VALVE_RECEIPT_TABLE_TD, ASM_SCHEDULE_CELL_ALIGN[col], extra].filter(Boolean).join(' ');
}

const ASM_SCHEDULE_STATUS_TABLE_TH =
  'px-1 py-1.5 font-medium text-gray-700 text-[11px] leading-tight sm:text-xs align-middle';
const ASM_SCHEDULE_STATUS_TABLE_TD =
  'px-1 py-1.5 text-[11px] leading-snug sm:text-xs align-middle';

/** 조립 계획 현황 전용 — 좁은 패딩·줄바꿈(내용 전체 표시) */
const ASM_SCHEDULE_STATUS_CELL_ALIGN: Record<AsmScheduleListCol, string> = {
  no: 'text-center tabular-nums whitespace-nowrap',
  registered: 'text-center tabular-nums whitespace-nowrap',
  reason: 'text-center whitespace-nowrap',
  customer: 'text-left break-words',
  code: 'text-left break-all font-medium',
  qty: 'text-right tabular-nums whitespace-nowrap',
  product: 'text-left break-words',
  part: 'text-center break-words',
  handlePart: 'text-left break-words',
  date: 'text-center tabular-nums whitespace-nowrap',
  dateEnd: 'text-center tabular-nums whitespace-nowrap',
  memo: 'text-center whitespace-nowrap px-0.5',
  actions: 'text-center whitespace-nowrap px-0.5',
};

export function asmScheduleStatusListTh(col: AsmScheduleListCol, extra = ''): string {
  return [ASM_SCHEDULE_STATUS_TABLE_TH, ASM_SCHEDULE_STATUS_CELL_ALIGN[col], extra]
    .filter(Boolean)
    .join(' ');
}

export function asmScheduleStatusListTd(col: AsmScheduleListCol, extra = ''): string {
  return [ASM_SCHEDULE_STATUS_TABLE_TD, ASM_SCHEDULE_STATUS_CELL_ALIGN[col], extra]
    .filter(Boolean)
    .join(' ');
}

type ReceiptAlignCol =
  | 'no'
  | 'date'
  | 'product'
  | 'body'
  | 'part'
  | 'qty'
  | 'reason'
  | 'registered'
  | 'actions';

const RECEIPT_CELL_ALIGN: Record<ReceiptAlignCol, string> = {
  no: 'text-center tabular-nums',
  date: 'text-center tabular-nums',
  product: 'text-left',
  body: 'text-center',
  part: 'text-center',
  qty: 'text-right tabular-nums',
  reason: 'text-center',
  registered: 'text-center tabular-nums',
  actions: 'text-center',
};

function thAlignForCol(col: keyof typeof VALVE_RECEIPT_COL_WIDTH): ReceiptAlignCol {
  switch (col) {
    case 'no':
      return 'no';
    case 'date':
      return 'date';
    case 'product':
      return 'product';
    case 'body':
      return 'body';
    case 'reason':
      return 'reason';
    case 'registered':
      return 'registered';
    case 'actions':
      return 'actions';
    case 'qty':
      return 'qty';
    default:
      return 'product';
  }
}

export function valveReceiptTh(col: keyof typeof VALVE_RECEIPT_COL_WIDTH): string {
  return `${VALVE_RECEIPT_TABLE_TH} ${VALVE_RECEIPT_COL_WIDTH[col]} ${RECEIPT_CELL_ALIGN[thAlignForCol(col)]}`;
}

export function valveReceiptThQty(): string {
  return `${VALVE_RECEIPT_TABLE_TH} ${VALVE_RECEIPT_COL_WIDTH.qty} ${RECEIPT_CELL_ALIGN.qty}`;
}

export function valveReceiptThAssemblyPart(): string {
  return `${VALVE_RECEIPT_TABLE_TH} ${VALVE_RECEIPT_COL_WIDTH.assemblyPart} ${RECEIPT_CELL_ALIGN.part}`;
}

export function valveReceiptTd(align: ReceiptAlignCol, extra = ''): string {
  return [VALVE_RECEIPT_TABLE_TD, RECEIPT_CELL_ALIGN[align], extra].filter(Boolean).join(' ');
}

export function valveReceiptTdAssemblyPart(extra = ''): string {
  return valveReceiptTd('part', `${VALVE_RECEIPT_COL_WIDTH.assemblyPart} ${extra}`.trim());
}