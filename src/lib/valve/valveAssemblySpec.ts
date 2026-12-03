import type { ValveMaterialCategory } from '@/lib/valve/valveMaterialCategory';

/** 2차 구성 DB 라벨 — 화면: 무두볼트 (Set Screw) */
export const VALVE_SET_SCREW_SECONDARY_DB_LABEL = 'Set Screw' as const;
/** 이전 시드·데이터 호환 */
export const VALVE_SET_SCREW_SECONDARY_LEGACY_DB_LABEL = 'Mood Bolt' as const;

export function isSetScrewSecondaryDbLabel(dbLabel: string): boolean {
  const s = dbLabel.trim();
  return s === VALVE_SET_SCREW_SECONDARY_DB_LABEL || s === VALVE_SET_SCREW_SECONDARY_LEGACY_DB_LABEL;
}

export function findSetScrewSecondaryCategory(
  categories: ValveMaterialCategory[],
  primaryId: string
): ValveMaterialCategory | undefined {
  return (
    findSecondaryCategory(categories, primaryId, VALVE_SET_SCREW_SECONDARY_DB_LABEL) ??
    findSecondaryCategory(categories, primaryId, VALVE_SET_SCREW_SECONDARY_LEGACY_DB_LABEL)
  );
}

export type AssemblySecondaryKeys = {
  body: string;
  ball: string;
  insert: string;
  stem: string;
  moodBolt: string;
  handle: string;
};

export function assemblySecondaryLabels(primaryLabel: string): AssemblySecondaryKeys {
  const isKey = primaryLabel.trim() === 'Key Ball Valve';
  return {
    body: isKey ? 'Key Body' : 'Body',
    ball: 'Ball',
    insert: 'Insert',
    stem: 'Stem',
    moodBolt: VALVE_SET_SCREW_SECONDARY_DB_LABEL,
    handle: isKey ? 'Key Handle' : 'Handle',
  };
}

export function findSecondaryCategory(
  categories: ValveMaterialCategory[],
  primaryId: string,
  secondaryLabel: string
): ValveMaterialCategory | undefined {
  return categories.find(
    (c) => c.active && c.level === 2 && c.parentId === primaryId && c.label === secondaryLabel
  );
}

export function sortedChildren(
  categories: ValveMaterialCategory[],
  parentId: string
): ValveMaterialCategory[] {
  return categories
    .filter((c) => c.active && c.parentId === parentId)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, 'ko'));
}

/** 2차 구성(Body·Ball·Stem…) 아래 3차 사양 목록 — 드롭다운 공통 */
export function assemblyTertiaryOptions(
  categories: ValveMaterialCategory[],
  primaryCategoryId: string,
  primaryLabel: string,
  part: keyof AssemblySecondaryKeys
): ValveMaterialCategory[] {
  if (!primaryCategoryId || !primaryLabel.trim()) return [];
  const L = assemblySecondaryLabels(primaryLabel);
  const sec =
    part === 'moodBolt'
      ? findSetScrewSecondaryCategory(categories, primaryCategoryId)
      : findSecondaryCategory(categories, primaryCategoryId, L[part]);
  if (!sec) return [];
  return sortedChildren(categories, sec.id).filter((c) => c.level === 3);
}

export function isBallValveAssemblyPrimary(primaryLabel: string): boolean {
  const s = primaryLabel.trim();
  return s === 'Hex Ball Valve' || s === 'Key Ball Valve';
}

export function ballAssemblyOptionsMissing(
  categories: ValveMaterialCategory[],
  primaryCategoryId: string,
  primaryLabel: string
): boolean {
  if (!primaryCategoryId || !isBallValveAssemblyPrimary(primaryLabel)) return false;
  return assemblyTertiaryOptions(categories, primaryCategoryId, primaryLabel, 'ball').length === 0;
}