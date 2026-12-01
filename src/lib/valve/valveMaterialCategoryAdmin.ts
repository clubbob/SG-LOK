import type { ValveMaterialCategory } from '@/lib/valve/valveMaterialCategory';

export function categorySiblings(
  activeItems: ValveMaterialCategory[],
  row: ValveMaterialCategory
): ValveMaterialCategory[] {
  return [...activeItems]
    .filter(
      (c) => (c.parentId ?? null) === (row.parentId ?? null) && c.level === row.level
    )
    .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, 'ko'));
}

export function categoryChildren(
  activeItems: ValveMaterialCategory[],
  parentId: string
): ValveMaterialCategory[] {
  return activeItems
    .filter((c) => c.parentId === parentId)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, 'ko'));
}

export function categoryNextSortOrder(
  activeItems: ValveMaterialCategory[],
  parentId: string | null
): number {
  const parent = parentId ? activeItems.find((c) => c.id === parentId) : undefined;
  const level = parent ? parent.level + 1 : 1;
  const siblings = activeItems.filter(
    (c) => (c.parentId ?? null) === parentId && c.level === level
  );
  if (siblings.length === 0) return 0;
  return Math.max(...siblings.map((s) => s.sortOrder)) + 10;
}

export function categoryHasActiveChildren(activeItems: ValveMaterialCategory[], id: string): boolean {
  return activeItems.some((c) => c.parentId === id);
}

export function categoryActiveDescendantCount(
  list: ValveMaterialCategory[],
  id: string
): number {
  const children = list.filter((c) => c.active && c.parentId === id);
  return children.reduce(
    (n, c) => n + 1 + categoryActiveDescendantCount(list, c.id),
    0
  );
}

export function categoryLevelLabel(level: number): string {
  if (level === 1) return '제품';
  if (level === 2) return '구성';
  if (level === 3) return '사양';
  return '색상';
}

export function categoryCanHaveChild(row: ValveMaterialCategory): boolean {
  return row.level >= 1 && row.level < 4;
}