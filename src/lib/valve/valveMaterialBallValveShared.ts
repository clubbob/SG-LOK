import {
  assemblySecondaryLabels,
  findSecondaryCategory,
  findSetScrewSecondaryCategory,
  isBallValveAssemblyPrimary,
  isSetScrewSecondaryDbLabel,
  sortedChildren,
} from '@/lib/valve/valveAssemblySpec';
import type { ValveMaterialCategory } from '@/lib/valve/valveMaterialCategory';
import {
  categoryReceiptPathFromLeaf,
  type AssemblySpecIdsInput,
} from '@/lib/valve/valveMaterialCategoryAssemblyUi';
import { VALVE_BALL_VALVE_SHARED_PRIMARY_LABELS } from '@/lib/valve/valveMaterialCategorySeedData';

export { VALVE_BALL_VALVE_SHARED_PRIMARY_LABELS };

export function peerBallValvePrimaryLabel(primaryLabel: string): string | null {
  const s = primaryLabel.trim();
  if (s === 'Hex Ball Valve') return 'Key Ball Valve';
  if (s === 'Key Ball Valve') return 'Hex Ball Valve';
  return null;
}

export function isBallValveSharedPrimaryProduct(primaryLabel: string): boolean {
  return isBallValveAssemblyPrimary(primaryLabel);
}

/** Hex·Key 볼밸브에서 3차 사양을 맞추는 2차 구성: 인써트·볼·스탬·무두볼트 */
export function isSharedBallValveTertiaryMirrorSecondary(secondaryLabel: string): boolean {
  const s = secondaryLabel.trim();
  if (s === 'Insert' || s === 'Ball' || s === 'Stem') return true;
  return isSetScrewSecondaryDbLabel(s);
}

export function findSharedMirrorSecondaryCategory(
  categories: ValveMaterialCategory[],
  primaryId: string,
  secondaryLabel: string
): ValveMaterialCategory | undefined {
  const s = secondaryLabel.trim();
  if (s === 'Insert' || s === 'Ball' || s === 'Stem') {
    return findSecondaryCategory(categories, primaryId, s);
  }
  if (isSetScrewSecondaryDbLabel(s)) {
    return findSetScrewSecondaryCategory(categories, primaryId);
  }
  return undefined;
}

/** mirror 대상 2차 구성 쌍 (Hex id, Key id) */
export function sharedBallValveSecondaryPairsForMirror(
  categories: ValveMaterialCategory[],
  hexPrimaryId: string,
  keyPrimaryId: string
): Array<{ hexParentId: string; keyParentId: string }> {
  const pairs: Array<{ hexParentId: string; keyParentId: string }> = [];
  const hexL = assemblySecondaryLabels('Hex Ball Valve');
  const keyL = assemblySecondaryLabels('Key Ball Valve');

  const pushIfBoth = (hexSecLabel: string, keySecLabel: string) => {
    const hexSec = findSecondaryCategory(categories, hexPrimaryId, hexSecLabel);
    const keySec = findSecondaryCategory(categories, keyPrimaryId, keySecLabel);
    if (hexSec?.id && keySec?.id) {
      pairs.push({ hexParentId: hexSec.id, keyParentId: keySec.id });
    }
  };

  pushIfBoth(hexL.insert, keyL.insert);
  pushIfBoth(hexL.ball, keyL.ball);
  pushIfBoth(hexL.stem, keyL.stem);

  const hexSs = findSetScrewSecondaryCategory(categories, hexPrimaryId);
  const keySs = findSetScrewSecondaryCategory(categories, keyPrimaryId);
  if (hexSs?.id && keySs?.id) {
    pairs.push({ hexParentId: hexSs.id, keyParentId: keySs.id });
  }

  return pairs;
}

/**
 * Hex·Key 공용 구성(인써트·볼·스탬·무두볼트) — 선택 ID가 상대 제품 트리이면
 * 동일 사양 라벨의 말단을 조립 제품(primary) 트리에서 찾음.
 */
export function resolveAssemblyPartLeafForSchedulePrimary(
  categories: ValveMaterialCategory[],
  schedulePrimaryId: string,
  schedulePrimaryLabel: string,
  leafId: string
): string {
  const id = leafId.trim();
  if (!id || !schedulePrimaryId.trim() || !isBallValveAssemblyPrimary(schedulePrimaryLabel)) {
    return id;
  }
  const path = categoryReceiptPathFromLeaf(categories, id);
  if (!path || path.primaryCategoryId === schedulePrimaryId) {
    return id;
  }

  const secLabel = path.secondaryCategory.trim();
  if (!isSharedBallValveTertiaryMirrorSecondary(secLabel)) {
    return id;
  }

  const targetSec = findSharedMirrorSecondaryCategory(categories, schedulePrimaryId, secLabel);
  if (!targetSec) return id;

  const tertiaryLabel = path.tertiaryCategory.trim();
  const tertiary = sortedChildren(categories, targetSec.id)
    .filter((c) => c.level === 3)
    .find((c) => c.label.trim() === tertiaryLabel);
  if (!tertiary) return id;

  const quatLabel = path.quaternaryCategory.trim();
  if (quatLabel) {
    const quaternary = sortedChildren(categories, tertiary.id)
      .filter((c) => c.level === 4)
      .find((c) => c.label.trim() === quatLabel);
    return quaternary?.id ?? id;
  }
  return tertiary.id;
}

export function remapAssemblySpecIdsForSchedulePrimary(
  categories: ValveMaterialCategory[],
  schedulePrimaryId: string,
  schedulePrimaryLabel: string,
  spec: AssemblySpecIdsInput
): AssemblySpecIdsInput {
  const remap = (raw: string | null | undefined): string | null | undefined => {
    if (raw == null) return raw;
    const id = typeof raw === 'string' ? raw.trim() : '';
    if (!id) return raw;
    return resolveAssemblyPartLeafForSchedulePrimary(
      categories,
      schedulePrimaryId,
      schedulePrimaryLabel,
      id
    );
  };
  return {
    bodyCategoryId: remap(spec.bodyCategoryId) ?? spec.bodyCategoryId,
    ballCategoryId: remap(spec.ballCategoryId) ?? spec.ballCategoryId,
    insertCategoryId: remap(spec.insertCategoryId) ?? spec.insertCategoryId,
    stemCategoryId: remap(spec.stemCategoryId) ?? spec.stemCategoryId,
    moodBoltCategoryId: remap(spec.moodBoltCategoryId) ?? spec.moodBoltCategoryId,
    handleCategoryId: spec.handleCategoryId,
    handleColorCategoryId: spec.handleColorCategoryId,
  };
}