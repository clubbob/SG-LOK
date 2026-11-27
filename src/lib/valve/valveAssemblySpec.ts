import type { ValveMaterialCategory } from '@/lib/valve/valveMaterialCategory';

export type AssemblySecondaryKeys = {
  body: string;
  insert: string;
  stem: string;
  handle: string;
};

export function assemblySecondaryLabels(primaryLabel: string): AssemblySecondaryKeys {
  const isKey = primaryLabel.trim() === 'Key Ball Valve';
  return {
    body: isKey ? 'Key Body' : 'Body',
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