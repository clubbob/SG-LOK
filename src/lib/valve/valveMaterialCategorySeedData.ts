/** DB 시드용 — 코드 배포 없이 런타임에서는 Firestore만 사용 */
export const VALVE_CATEGORY_SEED_PRIMARIES = [
  'Hex Ball Valve',
  'Key Ball Valve',
  'Check Valve',
  'Needle Valve',
] as const;

/** 1차만 선택 · 2차 이하 없음 */
export const VALVE_CATEGORY_PRIMARY_NO_SECONDARY = ['Check Valve', 'Needle Valve'] as const;

export function valveMaterialPrimarySkipsSecondary(
  primaryLabel: string,
  options?: { noComposition?: boolean }
): boolean {
  if (options?.noComposition) return true;
  return (VALVE_CATEGORY_PRIMARY_NO_SECONDARY as readonly string[]).includes(primaryLabel.trim());
}

/** 신규 1차 제품 등록 시 자동 생성할 2차(구성) 라벨 — Hex Ball Valve와 동일 */
export const VALVE_CATEGORY_DEFAULT_SECONDARIES_FOR_NEW_PRIMARY = [
  'Body',
  'Insert',
  'Ball',
  'Stem',
  'Set Screw',
  'Handle',
] as const;

export const VALVE_CATEGORY_SEED_SECONDARY_HEX_BALL = [
  'Body',
  'Insert',
  'Ball',
  'Stem',
  'Set Screw',
  'Handle',
] as const;

export const VALVE_CATEGORY_SEED_SECONDARY_KEY_BALL = [
  'Key Body',
  'Insert',
  'Ball',
  'Stem',
  'Set Screw',
  'Key Handle',
] as const;

export const VALVE_CATEGORY_SEED_SECONDARY_DEFAULT = [
  'Body',
  'Key Body',
  'Insert',
  'Ball',
  'Key Handle',
  'Stem',
  'Set Screw',
  'Handle',
] as const;

export const VALVE_CATEGORY_SEED_SECONDARIES_BY_PRIMARY: Record<string, readonly string[]> = {
  'Hex Ball Valve': VALVE_CATEGORY_SEED_SECONDARY_HEX_BALL,
  'Key Ball Valve': VALVE_CATEGORY_SEED_SECONDARY_KEY_BALL,
  'Check Valve': [],
  'Needle Valve': [],
};

export const VALVE_CATEGORY_SEED_TERTIARY_LOK_ONLY = [
  '04 Lok',
  '06 Lok',
  '08 Lok',
  '12 Lok',
  '16 Lok',
] as const;

/** Key Body 3차 — Lok Key 만 (plain «NN Lok» 는 인써트 등 다른 구성용) */
export const VALVE_CATEGORY_SEED_TERTIARY_KEY_BODY = [
  '04 Lok Key',
  '06 Lok Key',
  '08 Lok Key',
  '12 Lok Key',
  '16 Lok Key',
] as const;

export const VALVE_CATEGORY_SEED_TERTIARY_KEY_INSERT_LOK = [
  '04 Lok',
  '06 Lok',
  '06 Lok (Long)',
  '08 Lok',
  '12 Lok',
  '16 Lok',
] as const;

export const VALVE_CATEGORY_SEED_TERTIARY_LOK_PT_NPT = [
  '04 Lok',
  '06 Lok',
  '08 Lok',
  '12 Lok',
  '16 Lok',
  '04 F PT',
  '06 F PT',
  '08 F PT',
  '12 F PT',
  '16 F PT',
  '04 F NPT',
  '06 F NPT',
  '08 F NPT',
  '12 F NPT',
  '16 F NPT',
] as const;

export const VALVE_CATEGORY_SEED_TERTIARY_STEM = ['04', '06', '08', '12', '16'] as const;

/** 볼 3차 — 스템과 동일 사양 목록 */
export const VALVE_CATEGORY_SEED_TERTIARY_BALL = VALVE_CATEGORY_SEED_TERTIARY_STEM;

/** 무두볼트(Set Screw) — Hex·Key 볼밸브 공용 사양 */
export const VALVE_CATEGORY_SEED_TERTIARY_SET_SCREW = VALVE_CATEGORY_SEED_TERTIARY_STEM;

export const VALVE_BALL_VALVE_SHARED_PRIMARY_LABELS = ['Hex Ball Valve', 'Key Ball Valve'] as const;
/** @deprecated VALVE_BALL_VALVE_SHARED_PRIMARY_LABELS 사용 */
export const VALVE_SET_SCREW_SHARED_PRIMARY_LABELS = VALVE_BALL_VALVE_SHARED_PRIMARY_LABELS;

export const VALVE_CATEGORY_SEED_TERTIARY_KEY_HANDLE = [
  '04 Key',
  '06 Key',
  '08 Key',
  '12 Key',
  '16 Key',
] as const;

export const VALVE_CATEGORY_SEED_TERTIARY_HANDLE = [
  '04 Navi',
  '06 Navi',
  '08 Navi',
  '12 Navi',
  '16 Navi',
  '04 Lever',
  '06 Lever',
  '08 Lever',
  '12 Lever',
  '16 Lever',
  '04 Plastic',
  '06 Plastic',
  '08 Plastic',
  '12 Plastic',
  '16 Plastic',
] as const;

export function valveCategoryPathKey(primary: string, secondary: string): string {
  return `${primary}|${secondary.trim()}`;
}

export function valveCategoryTertiaryPathKey(primary: string, secondary: string, tertiary: string): string {
  return `${valveCategoryPathKey(primary, secondary)}|${tertiary.trim()}`;
}

const VALVE_QUATERNARY_COLORS_LEVER = ['Blue', 'Red'] as const;
const VALVE_QUATERNARY_COLORS_PLASTIC = ['Blue', 'Red', 'Black'] as const;
const VALVE_QUATERNARY_COLORS_KEY_HANDLE = ['Blue', 'Red', 'Black'] as const;

/** 4차 시드: 키 = `1차|2차|3차` 라벨 경로 */
export const VALVE_CATEGORY_SEED_QUATERNARIES_BY_PATH: Record<string, readonly string[]> =
  Object.fromEntries([
    ...VALVE_CATEGORY_SEED_TERTIARY_HANDLE.filter((label) => label.endsWith('Lever')).map((label) => [
      valveCategoryTertiaryPathKey('Hex Ball Valve', 'Handle', label),
      VALVE_QUATERNARY_COLORS_LEVER,
    ]),
    ...VALVE_CATEGORY_SEED_TERTIARY_HANDLE.filter((label) => label.endsWith('Plastic')).map((label) => [
      valveCategoryTertiaryPathKey('Hex Ball Valve', 'Handle', label),
      VALVE_QUATERNARY_COLORS_PLASTIC,
    ]),
    ...VALVE_CATEGORY_SEED_TERTIARY_KEY_HANDLE.map((label) => [
      valveCategoryTertiaryPathKey('Key Ball Valve', 'Key Handle', label),
      VALVE_QUATERNARY_COLORS_KEY_HANDLE,
    ]),
  ]);

export const VALVE_CATEGORY_SEED_TERTIARIES_BY_PATH: Record<string, readonly string[]> = {
  [valveCategoryPathKey('Hex Ball Valve', 'Body')]: VALVE_CATEGORY_SEED_TERTIARY_LOK_PT_NPT,
  [valveCategoryPathKey('Hex Ball Valve', 'Ball')]: VALVE_CATEGORY_SEED_TERTIARY_BALL,
  [valveCategoryPathKey('Hex Ball Valve', 'Insert')]: VALVE_CATEGORY_SEED_TERTIARY_LOK_PT_NPT,
  [valveCategoryPathKey('Hex Ball Valve', 'Stem')]: VALVE_CATEGORY_SEED_TERTIARY_STEM,
  [valveCategoryPathKey('Hex Ball Valve', 'Set Screw')]: VALVE_CATEGORY_SEED_TERTIARY_SET_SCREW,
  [valveCategoryPathKey('Hex Ball Valve', 'Handle')]: VALVE_CATEGORY_SEED_TERTIARY_HANDLE,
  [valveCategoryPathKey('Key Ball Valve', 'Key Body')]: VALVE_CATEGORY_SEED_TERTIARY_KEY_BODY,
  [valveCategoryPathKey('Key Ball Valve', 'Ball')]: VALVE_CATEGORY_SEED_TERTIARY_BALL,
  [valveCategoryPathKey('Key Ball Valve', 'Insert')]: VALVE_CATEGORY_SEED_TERTIARY_KEY_INSERT_LOK,
  [valveCategoryPathKey('Key Ball Valve', 'Stem')]: VALVE_CATEGORY_SEED_TERTIARY_STEM,
  [valveCategoryPathKey('Key Ball Valve', 'Set Screw')]: VALVE_CATEGORY_SEED_TERTIARY_SET_SCREW,
  [valveCategoryPathKey('Key Ball Valve', 'Key Handle')]: VALVE_CATEGORY_SEED_TERTIARY_KEY_HANDLE,
};