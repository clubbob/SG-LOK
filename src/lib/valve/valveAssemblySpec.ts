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
  const partKeys: (keyof AssemblySecondaryKeys)[] = ['ball', 'insert', 'stem', 'moodBolt'];
  for (const part of partKeys) {
    if (assemblyTertiaryOptions(categories, primaryCategoryId, primaryLabel, part).length === 0) {
      return true;
    }
  }
  const L = assemblySecondaryLabels(primaryLabel);
  const handleSec = findSecondaryCategory(categories, primaryCategoryId, L.handle);
  if (!handleSec) return true;
  return sortedChildren(categories, handleSec.id).filter((c) => c.level === 3).length === 0;
}

/** 구형 조립 일정 — 스탬 사이즈로 무두볼트·핸들 말단 추정(출고·재고 보정용) */
export function inferMissingBallValveAssemblyCategoryIds(
  schedule: {
    primaryCategoryId: string;
    stemCategoryId: string | null;
    moodBoltCategoryId: string | null;
    handleCategoryId: string | null;
    handleColorCategoryId: string | null;
  },
  categories: ValveMaterialCategory[],
  primaryLabel: string
): {
  moodBoltCategoryId: string | null;
  handleCategoryId: string | null;
  handleColorCategoryId: string | null;
} {
  const stemId = schedule.stemCategoryId?.trim() ?? '';
  const stem = stemId ? categories.find((c) => c.id === stemId) : undefined;
  const size = stem?.label.trim() ?? '';
  const primaryId = schedule.primaryCategoryId.trim();

  let moodBoltCategoryId = schedule.moodBoltCategoryId?.trim() ?? '';
  if (!moodBoltCategoryId && size && primaryId) {
    const ss = findSetScrewSecondaryCategory(categories, primaryId);
    if (ss) {
      const match = sortedChildren(categories, ss.id).find((c) => c.level === 3 && c.label.trim() === size);
      if (match) moodBoltCategoryId = match.id;
    }
  }

  let handleCategoryId = schedule.handleCategoryId?.trim() ?? '';
  let handleColorCategoryId = schedule.handleColorCategoryId?.trim() ?? '';
  if (!handleCategoryId && size && primaryId) {
    const L = assemblySecondaryLabels(primaryLabel);
    const handleSec = findSecondaryCategory(categories, primaryId, L.handle);
    if (handleSec) {
      const isKey = primaryLabel.trim() === 'Key Ball Valve';
      const handleLabel = isKey ? `${size} Key` : `${size} Lever`;
      const handleTertiary = sortedChildren(categories, handleSec.id).find(
        (c) => c.level === 3 && c.label.trim() === handleLabel
      );
      if (handleTertiary) {
        handleCategoryId = handleTertiary.id;
        const colors = sortedChildren(categories, handleTertiary.id).filter((c) => c.level === 4);
        if (colors.length > 0 && !handleColorCategoryId) {
          const blue = colors.find((c) => c.label.trim() === 'Blue') ?? colors[0];
          handleColorCategoryId = blue.id;
        }
      }
    }
  }

  return {
    moodBoltCategoryId: moodBoltCategoryId || null,
    handleCategoryId: handleCategoryId || null,
    handleColorCategoryId: handleColorCategoryId || null,
  };
}