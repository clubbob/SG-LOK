import {
  VALVE_ASSEMBLY_FORM_LABELS,
  isHandlePartDbLabel,
  valvePartCategoryDisplayName,
} from '@/lib/valve/valveProductComposition';

export type ValveMaterialUiLevel = 1 | 2 | 3 | 4;

/** 조립 일정 등록과 동일한 단계명 (DB는 1~4차 트리 그대로) */
export const VALVE_MATERIAL_CATEGORY_FIELD_LABELS: Record<ValveMaterialUiLevel, string> = {
  1: VALVE_ASSEMBLY_FORM_LABELS.valveType,
  2: '구성',
  3: '사양',
  4: '색상·세부',
};

export const VALVE_MATERIAL_CATEGORY_TABLE_HEADERS: Record<ValveMaterialUiLevel, string> = {
  1: VALVE_ASSEMBLY_FORM_LABELS.valveType,
  2: '구성',
  3: '사양',
  4: '색상·세부',
};

export const VALVE_MATERIAL_CATEGORY_ADMIN_HELP =
  '왼쪽에서 제품을 고르고, 오른쪽 트리에서 하위를 추가·수정·삭제하세요. 순서는 ▲▼로 바꿉니다.';

/** 2차(DB: Body, Insert…) 선택에 따라 3·4단계 폼 라벨 */
export function valveMaterialSpecFieldLabel(secondaryDbLabel: string): string {
  const part = valvePartCategoryDisplayName(secondaryDbLabel);
  return part || '사양';
}

export function valveMaterialQuaternaryFieldLabel(secondaryDbLabel: string): string {
  if (isHandlePartDbLabel(secondaryDbLabel)) return VALVE_ASSEMBLY_FORM_LABELS.color;
  return '세부';
}

export function valveMaterialSelectRequiredMessage(
  level: ValveMaterialUiLevel,
  secondaryDbLabel?: string
): string {
  if (level === 1) return `${VALVE_ASSEMBLY_FORM_LABELS.valveType}을 선택해 주세요.`;
  if (level === 2) return '구성을 선택해 주세요.';
  if (level === 3) {
    const part = secondaryDbLabel ? valveMaterialSpecFieldLabel(secondaryDbLabel) : '사양';
    return `${part} 사양을 선택해 주세요.`;
  }
  const q = secondaryDbLabel ? valveMaterialQuaternaryFieldLabel(secondaryDbLabel) : '색상·세부';
  return `${q}을(를) 선택해 주세요.`;
}

export function valveMaterialSelectParentFirstMessage(
  level: ValveMaterialUiLevel,
  secondaryDbLabel?: string
): string {
  if (level <= 2) return '제품 선택';
  if (level === 3) return '구성 선택';
  if (secondaryDbLabel && isHandlePartDbLabel(secondaryDbLabel)) {
    return '핸들 선택';
  }
  return '사양 선택';
}

export function valveMaterialPrimarySelectPlaceholder(_admin?: boolean): string {
  return '선택';
}

export function valveMaterialPartSelectPlaceholder(hasPrimary: boolean, hasOptions: boolean): string {
  if (!hasPrimary) return valveMaterialSelectParentFirstMessage(2);
  if (!hasOptions) return '없음';
  return '선택';
}

export function valveMaterialPartSelectPlaceholderAdmin(hasPrimary: boolean, hasOptions: boolean): string {
  if (!hasPrimary) return valveMaterialSelectParentFirstMessage(2);
  if (!hasOptions) return '없음';
  return '선택';
}

export function valveMaterialSpecSelectPlaceholder(
  hasSecondary: boolean,
  _secondaryDbLabel: string,
  hasOptions: boolean
): string {
  if (!hasSecondary) return valveMaterialSelectParentFirstMessage(3);
  if (!hasOptions) return '없음';
  return '선택';
}

export function valveMaterialSpecSelectPlaceholderAdmin(
  hasSecondary: boolean,
  _secondaryDbLabel: string,
  hasOptions: boolean
): string {
  if (!hasSecondary) return valveMaterialSelectParentFirstMessage(3);
  if (!hasOptions) return '없음';
  return '선택';
}

export function valveMaterialQuaternarySelectPlaceholder(
  hasTertiary: boolean,
  secondaryDbLabel: string,
  hasOptions: boolean
): string {
  if (!hasTertiary) return valveMaterialSelectParentFirstMessage(4, secondaryDbLabel);
  if (!hasOptions) return '없음';
  return '선택';
}

export function valveMaterialQuaternarySelectPlaceholderAdmin(
  hasTertiary: boolean,
  secondaryDbLabel: string,
  hasOptions: boolean
): string {
  if (!hasTertiary) return valveMaterialSelectParentFirstMessage(4, secondaryDbLabel);
  if (!hasOptions) return '없음';
  return '선택';
}