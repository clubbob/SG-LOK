/** 자재 입·출고·조정 내역 테이블 — 한 행·열 정렬·너비 균형 */
export const VALVE_RECEIPT_TABLE_TH =
  'px-2 py-2 font-medium text-gray-700 text-xs sm:text-sm whitespace-nowrap align-middle';

export const VALVE_RECEIPT_TABLE_TD = 'px-2 py-1.5 text-xs sm:text-sm align-middle';

/** 목록 셀 — 한 줄(잘림 시 title 툴팁) */
export const VALVE_TABLE_CELL_ONE_LINE = 'min-w-0 max-w-0 truncate whitespace-nowrap';

/** 제품 코드 — 전체 표시(하이픈 단위 줄바꿈, 행 높이는 코드 열만 늘어날 수 있음) */
export const VALVE_TABLE_CELL_PRODUCT_CODE =
  'text-left min-w-0 break-all whitespace-normal leading-snug';

/** table-fixed + colgroup — 제품 열이 남는 너비를 삼키지 않도록 % 고정 */
export const VALVE_RECEIPT_COL_WIDTH = {
  select: '',
  no: '',
  date: '',
  product: '',
  code: '',
  body: '',
  assemblyPart: '',
  qty: '',
  reason: '',
  registered: '',
  actions: '',
} as const;

/** 입·출고 내역 (선택 + 제품·제품코드 … 14열) — 바디·부품 열 여유 */
export const VALVE_RECEIPT_COLGROUP_INOUT: readonly number[] = [
  2, 3, 7, 10, 10, 6.5, 5.5, 5, 5, 4.5, 5, 4.5, 6, 10, 16,
];

/** 조정 탭 (선택 + 14열) */
export const VALVE_RECEIPT_COLGROUP_ADJUST: readonly number[] = [
  2, 3, 6.5, 9.5, 6, 5, 5, 5, 4.5, 5, 4.5, 4.5, 17, 20,
];

/** 재고 패널 조정 내역 (13열) — 합 100% */
export const VALVE_RECEIPT_COLGROUP_ADJUST_PANEL: readonly number[] = [
  3, 7, 11, 6, 5, 5, 5, 4.5, 5, 4.5, 5.5, 5.5, 33.5,
];

/** 목록 테이블 공통 껍데기 (재고·입출고·조립 현황) */
export const VALVE_TABLE_SHELL = 'min-w-0 overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm';
export const VALVE_TABLE_CLASS = 'w-full table-fixed border-collapse text-sm min-w-[44rem]';
export const VALVE_TABLE_THEAD = 'bg-gray-50 border-b border-gray-200';

/** 자재 재고 현황 (이용자 — 관리자 목록과 동일 열·비율, 선택·관리 제외) */
export const VALVE_MATERIAL_STOCK_COLGROUP: readonly number[] = [5, 18, 12, 22, 10, 10, 11, 12];

/** 자재 재고 현황 관리자 (+선택·관리) */
export const VALVE_MATERIAL_STOCK_COLGROUP_ADMIN: readonly number[] = [3, 4, 15, 10, 18, 8, 8, 9, 9, 16];

export function valveMaterialStockTableColgroup(forAdmin: boolean): readonly number[] {
  return forAdmin ? VALVE_MATERIAL_STOCK_COLGROUP_ADMIN : VALVE_MATERIAL_STOCK_COLGROUP;
}

/** 입·출고 내역 (선택·제품코드·부품·사양) */
export const VALVE_RECEIPT_COLGROUP_INOUT_COMPACT: readonly number[] = [2, 3, 7, 11, 12, 9, 22, 6, 7, 14];

/** 조정 내역 (+조정 전·후) */
export const VALVE_RECEIPT_COLGROUP_ADJUST_COMPACT: readonly number[] = [2, 3, 7, 11, 9, 20, 6, 6, 6, 14, 12];

/** 재고 패널 조정 내역 (부품·사양) */
export const VALVE_RECEIPT_COLGROUP_ADJUST_PANEL_COMPACT: readonly number[] = [4, 9, 13, 10, 26, 8, 8, 8, 14];

/** 조립 계획 등록 목록 — 사양 1열(구형) */
export const VALVE_ASSEMBLY_SCHEDULE_LIST_COLGROUP_COMPACT: readonly number[] = [
  2, 3, 6.5, 3.5, 4, 10, 12, 4.5, 22, 5, 5, 5.5, 5.5, 7.5,
];

/**
 * 조립 계획 등록 목록 — 1행·자재별 사양 (table-fixed 100%, 가로 스크롤 없음)
 * 선택·No·목적·수량·볼·스탬·색·비고·관리 ↓ / 제품코드·바디·인써트·핸들 ↑
 */
export const VALVE_ASSEMBLY_SCHEDULE_REGISTER_LIST_COLGROUP_SPEC_SPLIT: readonly number[] = [
  2, 2, 5, 3, 4.5, 6.5, 11, 4, 7, 7, 3, 3.5, 4.5, 7, 3.5, 5.5, 5.5, 3, 12,
];

export const VALVE_TABLE_SHELL_ASM_SCHEDULE_REGISTER =
  'min-w-0 overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm';

export const VALVE_ASSEMBLY_SCHEDULE_REGISTER_TABLE_CLASS =
  'w-full table-fixed border-collapse text-sm';

/** 조립 계획 현황 (관리자: 선택 + 제품·제품코드·사양 1열) */
export const VALVE_ASSEMBLY_SCHEDULE_STATUS_COLGROUP_COMPACT: readonly number[] = [
  2.1, 2.1, 5.4, 3.2, 4.3, 9.6, 11.8, 3, 3, 3, 27.8, 5.4, 5.4, 2.1, 11.8,
];

/** 조립 계획 현황 (조회 전용 — 선택 열 없음) */
export const VALVE_ASSEMBLY_SCHEDULE_STATUS_COLGROUP_COMPACT_NO_SELECT: readonly number[] = [
  2.1, 5.4, 3.2, 4.3, 9.6, 11.8, 3, 3, 3, 27.8, 5.4, 5.4, 2.1, 13.9,
];

/** 조립 계획 현황 — 구성 자재별 열(제품→제품코드 순, 줄바꿈·가로 스크롤 없음) */
export const VALVE_ASSEMBLY_SCHEDULE_STATUS_COLGROUP_SPEC_SPLIT_NO_SELECT: readonly number[] = [
  2, 5, 3, 4, 9, 11, 2.8, 2.8, 2.8, 4.5, 4.5, 4, 4, 4.8, 4.5, 5, 4.8, 4.8, 2, 13.5,
];

export const VALVE_ASSEMBLY_SCHEDULE_STATUS_COLGROUP_SPEC_SPLIT: readonly number[] = [
  2, 2, 5, 3, 4, 9, 11, 2.8, 2.8, 2.8, 4.5, 4.5, 4, 4, 4.8, 4.5, 5, 4.8, 4.8, 2, 11.5,
];

/** 조립 계획 현황 목록 — 내용 길이에 맞춰 열 너비(auto) */
export const VALVE_ASSEMBLY_SCHEDULE_STATUS_TABLE_CLASS =
  'w-max min-w-full table-auto border-collapse text-sm';

/** 조립 계획 현황 — 필요 시 가로 스크롤(스크롤바 숨김) */
export const VALVE_TABLE_SHELL_ASM_SCHEDULE_STATUS =
  'min-w-0 overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden';

/** 조립 계획 목록 (선택 + 17열) — 합 100%. 제품·제품코드 열 넓게 */
export const VALVE_ASSEMBLY_SCHEDULE_LIST_COLGROUP: readonly number[] = [
  2, 3, 6.5, 3.5, 4, 11, 12, 5, 5, 5, 4.5, 5, 5, 5, 5.5, 5.5, 5, 7.5,
];

/** 조립 계획 현황 (19열: 계획·완료·잔여 … 시작·종료) */
export const VALVE_ASSEMBLY_SCHEDULE_STATUS_COLGROUP: readonly number[] = [
  2, 5.5, 3, 4.5, 12, 3, 3, 3, 8.5, 6.5, 5.5, 4, 4, 5.5, 4.5, 5, 5.5, 2, 13,
];

/** 조립 완료 목록 (9열: No·완료 등록일·목적·고객사·제품코드·미완료·완료·잔여·비고) — 합 100% */
export const VALVE_ASSEMBLY_COMPLETION_LIST_COLGROUP: readonly number[] = [
  4, 12, 4.5, 10, 17, 4.5, 4.5, 4.5, 3.5,
];

/** 조립 완료 목록 (관리자 + 관리) — 합 100% */
export const VALVE_ASSEMBLY_COMPLETION_LIST_COLGROUP_ADMIN: readonly number[] = [
  4, 12, 4.5, 10, 20, 4.5, 4.5, 4.5, 3, 12.5,
];

type AsmScheduleListCol =
  | 'select'
  | 'no'
  | 'registered'
  | 'reason'
  | 'customer'
  | 'code'
  | 'qty'
  | 'product'
  | 'part'
  | 'spec'
  | 'date'
  | 'dateEnd'
  | 'memo'
  | 'handlePart'
  | 'actions';

const ASM_SCHEDULE_CELL_ALIGN: Record<AsmScheduleListCol, string> = {
  select: 'text-center',
  no: 'text-center tabular-nums',
  registered: 'text-center tabular-nums whitespace-nowrap',
  reason: 'text-center whitespace-nowrap',
  customer: `text-left ${VALVE_TABLE_CELL_ONE_LINE}`,
  code: VALVE_TABLE_CELL_PRODUCT_CODE,
  qty: 'text-right tabular-nums whitespace-nowrap overflow-hidden',
  product: `text-left ${VALVE_TABLE_CELL_ONE_LINE}`,
  part: `text-left ${VALVE_TABLE_CELL_ONE_LINE}`,
  spec: `text-left ${VALVE_TABLE_CELL_ONE_LINE}`,
  handlePart: `text-left ${VALVE_TABLE_CELL_ONE_LINE}`,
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

const VALVE_TABLE_CELL_ASM_REGISTER_PART =
  'min-w-0 text-left break-words whitespace-normal leading-snug';

/** 조립 계획 등록 목록 — 1행 전체 열, 부품 사양 줄바꿈 (table-fixed 셀 겹침 방지) */
export const ASM_SCHEDULE_REGISTER_TABLE_TH =
  'px-1 py-2 font-medium text-gray-700 text-[11px] sm:text-xs align-top max-w-0 overflow-hidden';
export const ASM_SCHEDULE_REGISTER_TABLE_TD =
  'px-1 py-1.5 text-[11px] sm:text-xs align-top max-w-0 overflow-hidden';

export const VALVE_ASM_REGISTER_CELL_INNER = 'block min-w-0 max-w-full overflow-hidden';

const ASM_SCHEDULE_REGISTER_TH_ALIGN: Record<AsmScheduleListCol, string> = {
  select: 'text-center',
  no: 'text-center tabular-nums',
  registered: 'text-center tabular-nums whitespace-nowrap',
  reason: 'text-center whitespace-nowrap',
  customer: 'text-left whitespace-normal leading-snug',
  code: 'text-left whitespace-normal leading-snug font-medium',
  qty: 'text-right tabular-nums whitespace-nowrap overflow-hidden',
  product: 'text-left whitespace-normal leading-snug',
  part: 'text-center whitespace-normal leading-snug',
  spec: 'text-center whitespace-normal leading-snug',
  handlePart: 'text-center whitespace-normal leading-snug',
  date: 'text-center tabular-nums whitespace-nowrap px-0.5',
  dateEnd: 'text-center tabular-nums whitespace-nowrap px-0.5',
  memo: 'text-center whitespace-nowrap px-0.5',
  actions: 'text-center whitespace-nowrap px-0.5',
};

const ASM_SCHEDULE_REGISTER_TD_ALIGN: Record<AsmScheduleListCol, string> = {
  select: 'text-center',
  no: 'text-center tabular-nums',
  registered: 'text-center tabular-nums whitespace-nowrap',
  reason: 'text-center whitespace-nowrap',
  customer: 'text-left break-words whitespace-normal leading-snug',
  code: VALVE_TABLE_CELL_PRODUCT_CODE,
  qty: 'text-right tabular-nums whitespace-nowrap overflow-hidden',
  product: 'text-left break-words whitespace-normal leading-snug',
  part: VALVE_TABLE_CELL_ASM_REGISTER_PART,
  spec: VALVE_TABLE_CELL_ASM_REGISTER_PART,
  handlePart: VALVE_TABLE_CELL_ASM_REGISTER_PART,
  date: 'text-center tabular-nums whitespace-nowrap text-[10px] sm:text-xs px-0.5',
  dateEnd: 'text-center tabular-nums whitespace-nowrap text-[10px] sm:text-xs px-0.5',
  memo: 'text-center whitespace-nowrap px-0.5',
  actions: 'text-center whitespace-nowrap px-0.5',
};

export function asmScheduleRegisterListTh(col: AsmScheduleListCol, extra = ''): string {
  return [ASM_SCHEDULE_REGISTER_TABLE_TH, ASM_SCHEDULE_REGISTER_TH_ALIGN[col], extra]
    .filter(Boolean)
    .join(' ');
}

export function asmScheduleRegisterListTd(col: AsmScheduleListCol, extra = ''): string {
  return [ASM_SCHEDULE_REGISTER_TABLE_TD, ASM_SCHEDULE_REGISTER_TD_ALIGN[col], extra]
    .filter(Boolean)
    .join(' ');
}

/** 조립 계획 현황 전용 — 헤더·셀 글자 크기·간격 통일 */
export const ASM_SCHEDULE_STATUS_TABLE_TH =
  'px-2.5 py-2.5 font-medium text-gray-700 text-xs sm:text-sm align-middle whitespace-nowrap';
export const ASM_SCHEDULE_STATUS_TABLE_TD = 'px-2.5 py-2 text-xs sm:text-sm align-middle';

const ASM_SCHEDULE_STATUS_CELL_NOWRAP = 'whitespace-nowrap';

const ASM_SCHEDULE_STATUS_CELL_ALIGN: Record<AsmScheduleListCol, string> = {
  select: 'text-center px-2',
  no: 'text-center tabular-nums whitespace-nowrap px-2',
  registered: 'text-center tabular-nums whitespace-nowrap px-2',
  reason: 'text-center whitespace-nowrap px-2',
  customer: `text-left ${ASM_SCHEDULE_STATUS_CELL_NOWRAP}`,
  code: `text-left font-medium ${ASM_SCHEDULE_STATUS_CELL_NOWRAP}`,
  qty: 'text-right tabular-nums whitespace-nowrap px-2',
  product: `text-left ${ASM_SCHEDULE_STATUS_CELL_NOWRAP}`,
  part: `text-left ${ASM_SCHEDULE_STATUS_CELL_NOWRAP}`,
  spec: `text-left ${ASM_SCHEDULE_STATUS_CELL_NOWRAP}`,
  handlePart: `text-left ${ASM_SCHEDULE_STATUS_CELL_NOWRAP}`,
  date: 'text-center tabular-nums whitespace-nowrap px-2',
  dateEnd: 'text-center tabular-nums whitespace-nowrap px-2',
  memo: 'text-center whitespace-nowrap px-2',
  actions: 'text-center whitespace-nowrap px-2',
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
  | 'code'
  | 'body'
  | 'part'
  | 'qty'
  | 'reason'
  | 'registered'
  | 'actions';

const RECEIPT_CELL_ALIGN: Record<ReceiptAlignCol, string> = {
  no: 'text-center tabular-nums',
  date: 'text-center tabular-nums',
  product: `text-left ${VALVE_TABLE_CELL_ONE_LINE}`,
  code: VALVE_TABLE_CELL_PRODUCT_CODE,
  body: `text-center ${VALVE_TABLE_CELL_ONE_LINE}`,
  part: `text-center ${VALVE_TABLE_CELL_ONE_LINE}`,
  qty: 'text-right tabular-nums',
  reason: 'text-center',
  registered: 'text-center tabular-nums',
  actions: 'text-center',
};

function thAlignForCol(col: keyof typeof VALVE_RECEIPT_COL_WIDTH): ReceiptAlignCol {
  switch (col) {
    case 'select':
      return 'no';
    case 'no':
      return 'no';
    case 'date':
      return 'date';
    case 'product':
      return 'product';
    case 'code':
      return 'code';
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