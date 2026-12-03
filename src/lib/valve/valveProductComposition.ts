/**
 * 밸브 제품 구성 요소 (조립 일정·자재 카테고리·입출고·재고 공통)
 * DB 카테고리 라벨(Body, Insert…)은 시드/기존 데이터 그대로 두고, 화면에는 한글명을 씁니다.
 */
export const VALVE_PRODUCT_COMPOSITION = {
  valveType: '제품',
  body: '바디',
  ball: '볼',
  insert: '인써트',
  stem: '스탬',
  moodBolt: '무두볼트',
  handle: '핸들',
  color: '색상',
} as const;

export const VALVE_PRODUCT_COMPOSITION_SUMMARY = `${VALVE_PRODUCT_COMPOSITION.valveType} · ${VALVE_PRODUCT_COMPOSITION.body} · ${VALVE_PRODUCT_COMPOSITION.insert} · ${VALVE_PRODUCT_COMPOSITION.ball} · ${VALVE_PRODUCT_COMPOSITION.stem} · ${VALVE_PRODUCT_COMPOSITION.moodBolt} · ${VALVE_PRODUCT_COMPOSITION.handle} · ${VALVE_PRODUCT_COMPOSITION.color}`;

/** 카테고리 2차 라벨(Body, Key Body, Insert…) → 구성 요소 한글명 */
export function valvePartCategoryDisplayName(dbLabel: string): string {
  const s = dbLabel.trim();
  if (!s) return '';
  const map: Record<string, string> = {
    Body: VALVE_PRODUCT_COMPOSITION.body,
    'Key Body': `키 ${VALVE_PRODUCT_COMPOSITION.body}`,
    Ball: VALVE_PRODUCT_COMPOSITION.ball,
    Insert: VALVE_PRODUCT_COMPOSITION.insert,
    Stem: VALVE_PRODUCT_COMPOSITION.stem,
    'Set Screw': VALVE_PRODUCT_COMPOSITION.moodBolt,
    'Mood Bolt': VALVE_PRODUCT_COMPOSITION.moodBolt,
    Handle: VALVE_PRODUCT_COMPOSITION.handle,
    'Key Handle': `키 ${VALVE_PRODUCT_COMPOSITION.handle}`,
  };
  return map[s] ?? s;
}

export function isHandlePartDbLabel(dbLabel: string): boolean {
  const s = dbLabel.trim();
  return s === 'Handle' || s === 'Key Handle';
}

/** 조립 일정 등록 폼 필드 라벨 (번호 없이 한글명) */
export const VALVE_ASSEMBLY_FORM_LABELS = {
  valveType: VALVE_PRODUCT_COMPOSITION.valveType,
  body: VALVE_PRODUCT_COMPOSITION.body,
  ball: VALVE_PRODUCT_COMPOSITION.ball,
  insert: VALVE_PRODUCT_COMPOSITION.insert,
  stem: VALVE_PRODUCT_COMPOSITION.stem,
  moodBolt: VALVE_PRODUCT_COMPOSITION.moodBolt,
  handle: VALVE_PRODUCT_COMPOSITION.handle,
  color: VALVE_PRODUCT_COMPOSITION.color,
} as const;

/** 조립 계획 목록 테이블 헤더 */
export const VALVE_ASSEMBLY_LIST_HEADERS = VALVE_ASSEMBLY_FORM_LABELS;