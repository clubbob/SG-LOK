import type { ValveMaterialCategory } from '@/lib/valve/valveMaterialCategory';

export type AssemblySecondaryKeys = {
  body: string;
  ball: string;
  insert: string;
  stem: string;
  handle: string;
};

export function assemblySecondaryLabels(primaryLabel: string): AssemblySecondaryKeys {
  const isKey = primaryLabel.trim() === 'Key Ball Valve';
  return {
    body: isKey ? 'Key Body' : 'Body',
    ball: 'Ball',
    insert: 'Insert',
    stem: 'Stem',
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
  const sec = findSecondaryCategory(categories, primaryCategoryId, L[part]);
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