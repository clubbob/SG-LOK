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
  3, 7, 10.5, 6.5, 6, 6, 6, 6, 6.5, 5.5, 14, 10, 13,
];

/** 조정 탭 (14열: 조정 전·조정·조정 후·관리, 등록 없음) — 합 100% */
export const VALVE_RECEIPT_COLGROUP_ADJUST: readonly number[] = [
  3, 7, 11, 6, 5.5, 5.5, 5.5, 5.5, 5, 5, 5, 5, 19, 17,
];

/** 재고 패널 조정 내역 (13열, 등록·관리 없음) — 합 100% */
export const VALVE_RECEIPT_COLGROUP_ADJUST_PANEL: readonly number[] = [
  3, 7.5, 12.5, 6.5, 5.5, 5.5, 5.5, 5.5, 6, 6, 6, 30.5,
];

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