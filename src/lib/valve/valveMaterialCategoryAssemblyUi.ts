import { assemblySecondaryLabels, findSecondaryCategory } from '@/lib/valve/valveAssemblySpec';
import type { ValveMaterialCategory } from '@/lib/valve/valveMaterialCategory';
import type { ValveMaterialStockFilterOptions } from '@/lib/valve/valveMaterialStock';
import { VALVE_ASSEMBLY_FORM_LABELS, VALVE_PRODUCT_COMPOSITION } from '@/lib/valve/valveProductComposition';

export type CategoryAssemblyForm = {
  primaryCategoryId: string;
  bodyCategoryId: string;
  insertCategoryId: string;
  stemCategoryId: string;
  handleCategoryId: string;
  handleColorCategoryId: string;
  label: string;
};

export const EMPTY_CATEGORY_ASSEMBLY_FORM: CategoryAssemblyForm = {
  primaryCategoryId: '',
  bodyCategoryId: '',
  insertCategoryId: '',
  stemCategoryId: '',
  handleCategoryId: '',
  handleColorCategoryId: '',
  label: '',
};

export type AssemblyPartBranch = 'body' | 'insert' | 'stem' | 'handle';

export function categoryAncestorChain(
  items: ValveMaterialCategory[],
  row: ValveMaterialCategory
): ValveMaterialCategory[] {
  const chain: ValveMaterialCategory[] = [];
  let current: ValveMaterialCategory | undefined = row;
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.unshift(current);
    current = current.parentId ? items.find((c) => c.id === current!.parentId) : undefined;
  }
  return chain;
}

export function categoryListAnchorId(form: CategoryAssemblyForm): string {
  return (
    form.handleColorCategoryId ||
    form.handleCategoryId ||
    form.stemCategoryId ||
    form.insertCategoryId ||
    form.bodyCategoryId ||
    form.primaryCategoryId ||
    ''
  );
}

export function categoryRowToAssemblyForm(
  items: ValveMaterialCategory[],
  row: ValveMaterialCategory
): CategoryAssemblyForm {
  const chain = categoryAncestorChain(items, row);
  const primary = chain.find((c) => c.level === 1);
  const form: CategoryAssemblyForm = {
    ...EMPTY_CATEGORY_ASSEMBLY_FORM,
    primaryCategoryId: primary?.id ?? '',
    label: row.label,
  };
  if (!primary || row.level === 1) return form;

  const L = assemblySecondaryLabels(primary.label);
  const l2 = chain.find((c) => c.level === 2);
  const l3 = chain.find((c) => c.level === 3);
  const l4 = chain.find((c) => c.level === 4);
  if (!l2) return form;

  const putTertiary = (
    field: 'bodyCategoryId' | 'insertCategoryId' | 'stemCategoryId' | 'handleCategoryId'
  ) => {
    if (row.level === 3) form[field] = row.id;
    else if (l3) form[field] = l3.id;
  };

  if (l2.label === L.body) putTertiary('bodyCategoryId');
  else if (l2.label === L.insert) putTertiary('insertCategoryId');
  else if (l2.label === L.stem) putTertiary('stemCategoryId');
  else if (l2.label === L.handle) {
    putTertiary('handleCategoryId');
    if (row.level === 4) form.handleColorCategoryId = row.id;
    else if (l4) form.handleColorCategoryId = l4.id;
  }

  return form;
}

export function categoryCreateParentId(
  form: CategoryAssemblyForm,
  activeItems: ValveMaterialCategory[],
  primaryLabel: string,
  primarySkipsSecondary: boolean,
  activeBranch: AssemblyPartBranch | null
): string | null {
  if (!form.primaryCategoryId) return null;
  if (primarySkipsSecondary) return form.primaryCategoryId;

  if (form.handleColorCategoryId) return null;
  if (form.handleCategoryId) return form.handleCategoryId;
  if (form.bodyCategoryId) return form.bodyCategoryId;
  if (form.insertCategoryId) return form.insertCategoryId;
  if (form.stemCategoryId) return form.stemCategoryId;

  const L = assemblySecondaryLabels(primaryLabel);
  const branchToKey: Record<AssemblyPartBranch, keyof typeof L> = {
    body: 'body',
    insert: 'insert',
    stem: 'stem',
    handle: 'handle',
  };
  if (activeBranch) {
    const sec = findSecondaryCategory(activeItems, form.primaryCategoryId, L[branchToKey[activeBranch]]);
    return sec?.id ?? null;
  }

  return form.primaryCategoryId;
}

export type CategoryAssemblyColumns = {
  valveType: string;
  body: string;
  insert: string;
  stem: string;
  handle: string;
  color: string;
};

export function categoryPathAssemblyColumns(
  items: ValveMaterialCategory[],
  row: ValveMaterialCategory
): CategoryAssemblyColumns {
  const chain = categoryAncestorChain(items, row);
  const primary = chain.find((c) => c.level === 1);
  const cols: CategoryAssemblyColumns = {
    valveType: primary?.label ?? '',
    body: '',
    insert: '',
    stem: '',
    handle: '',
    color: '',
  };
  if (!primary) return cols;

  const L = assemblySecondaryLabels(primary.label);
  const l2 = chain.find((c) => c.level === 2);
  const l3 = chain.find((c) => c.level === 3);
  const l4 = chain.find((c) => c.level === 4);
  if (!l2) {
    if (row.level === 1) cols.valveType = row.label;
    return cols;
  }

  const specLabel =
    row.level === 3 ? row.label : row.level === 4 && l3 ? l3.label : l3?.label ?? '';
  const detailLabel = row.level === 4 ? row.label : l4?.label ?? '';

  if (l2.label === L.body) cols.body = specLabel;
  else if (l2.label === L.insert) cols.insert = specLabel;
  else if (l2.label === L.stem) cols.stem = specLabel;
  else if (l2.label === L.handle) {
    cols.handle = specLabel;
    cols.color = detailLabel;
  }

  return cols;
}

export function categoryFilterLevelLabel(anchor: ValveMaterialCategory | undefined): string {
  if (!anchor) return '하위';
  if (anchor.level === 1) return VALVE_PRODUCT_COMPOSITION.valveType;
  if (anchor.level === 2) return '구성';
  if (anchor.level === 3) return '사양';
  return '색상';
}

type AssemblySpecForm = Pick<
  CategoryAssemblyForm,
  | 'primaryCategoryId'
  | 'bodyCategoryId'
  | 'insertCategoryId'
  | 'stemCategoryId'
  | 'handleCategoryId'
  | 'handleColorCategoryId'
>;

export function countAssemblyReceiptBranches(form: AssemblySpecForm): number {
  let n = 0;
  if (form.bodyCategoryId) n += 1;
  if (form.insertCategoryId) n += 1;
  if (form.stemCategoryId) n += 1;
  if (form.handleCategoryId || form.handleColorCategoryId) n += 1;
  return n;
}

/** 입·출고 등록 — 단일 구성만 선택된 경우 말단 카테고리 ID */
export function categoryAssemblyReceiptLeafId(form: AssemblySpecForm): string | null {
  if (countAssemblyReceiptBranches(form) !== 1) return null;
  if (form.handleColorCategoryId) return form.handleColorCategoryId;
  if (form.handleCategoryId) return form.handleCategoryId;
  if (form.bodyCategoryId) return form.bodyCategoryId;
  if (form.insertCategoryId) return form.insertCategoryId;
  if (form.stemCategoryId) return form.stemCategoryId;
  return null;
}

/**
 * 입·출고 등록 — 제품만 선택 불가. 바디만·인써트만 등 구성 한 가지 이상이면 허용.
 */
export function validateCategoryAssemblyReceiptForm(
  form: CategoryAssemblyForm,
  primarySkipsSecondary: boolean,
  movementLabel: '입고' | '출고' = '입고'
): { ok: true } | { ok: false; message: string } {
  if (primarySkipsSecondary) return { ok: true };
  if (!categoryAssemblyFilterLeafId(form)) {
    return {
      ok: false,
      message: `${movementLabel} 등록 시 바디·인써트·스탬·핸들 중 최소 한 가지 사양을 선택해 주세요.`,
    };
  }
  return { ok: true };
}

/** 입·출고 등록 — 선택된 각 구성(바디·인써트·…)의 카테고리 ID (재고 말단별 1전표) */
export function categoryAssemblyReceiptLeafIds(form: AssemblySpecForm): string[] {
  const ids = [
    form.bodyCategoryId,
    form.insertCategoryId,
    form.stemCategoryId,
    form.handleCategoryId,
    form.handleColorCategoryId,
  ]
    .map((id) => (typeof id === 'string' ? id.trim() : ''))
    .filter(Boolean);
  return [...new Set(ids)];
}

/** Lever·Plastic 핸들은 색상까지 한 쌍으로 등록 */
export function handleCategoryLabelRequiresColorTogether(label: string): boolean {
  const s = label.trim().toLowerCase();
  return s.includes('lever') || s.includes('plastic');
}

export function handleReceiptRequiresColorPair(
  form: AssemblySpecForm,
  categories: ValveMaterialCategory[]
): boolean {
  if (!form.handleCategoryId) return false;
  const handle = categories.find((c) => c.id === form.handleCategoryId);
  if (!handle) return false;
  return handleCategoryLabelRequiresColorTogether(handle.label);
}

/** 선택 구성별 입·출고 등록 검증 */
export function validateCategoryAssemblyMultiReceiptSubmit(
  form: AssemblySpecForm,
  categories: ValveMaterialCategory[]
): { ok: true } | { ok: false; message: string } {
  const leafIds = categoryAssemblyReceiptLeafIds(form);
  if (leafIds.length === 0) {
    return { ok: false, message: '바디·인써트·스탬·핸들 중 입·출고할 품목을 선택하세요.' };
  }
  if (handleReceiptRequiresColorPair(form, categories)) {
    const handleInReceipt = Boolean(
      form.handleCategoryId && leafIds.includes(form.handleCategoryId)
    );
    const colorInReceipt = Boolean(
      form.handleColorCategoryId && leafIds.includes(form.handleColorCategoryId)
    );
    if (handleInReceipt && !colorInReceipt) {
      return {
        ok: false,
        message: 'Lever·Plastic 핸들은 색상을 함께 선택해 등록해 주세요.',
      };
    }
  }
  return { ok: true };
}

/** 내역 목록 표시용 — 폼에 고른 6열 라벨 (재고 경로와 별개) */
export function categoryAssemblyFormDisplayColumns(
  form: CategoryAssemblyForm,
  items: ValveMaterialCategory[],
  primaryLabel: string
): CategoryAssemblyColumns {
  const labelOf = (id: string) => items.find((c) => c.id === id)?.label ?? '';
  return {
    valveType: primaryLabel,
    body: form.bodyCategoryId ? labelOf(form.bodyCategoryId) : '',
    insert: form.insertCategoryId ? labelOf(form.insertCategoryId) : '',
    stem: form.stemCategoryId ? labelOf(form.stemCategoryId) : '',
    handle: form.handleCategoryId ? labelOf(form.handleCategoryId) : '',
    color: form.handleColorCategoryId ? labelOf(form.handleColorCategoryId) : '',
  };
}

/** 재고 필터 등 — 선택된 구성이 여러 개면 말단(색상→핸들→스탬→인써트→바디) 우선 */
export function categoryAssemblyFilterLeafId(form: AssemblySpecForm): string | null {
  if (form.handleColorCategoryId) return form.handleColorCategoryId;
  if (form.handleCategoryId) return form.handleCategoryId;
  if (form.stemCategoryId) return form.stemCategoryId;
  if (form.insertCategoryId) return form.insertCategoryId;
  if (form.bodyCategoryId) return form.bodyCategoryId;
  return null;
}

export type CategoryReceiptPath = {
  primaryCategoryId: string;
  secondaryCategoryId: string;
  tertiaryCategoryId: string;
  quaternaryCategoryId: string;
  primaryCategory: string;
  secondaryCategory: string;
  tertiaryCategory: string;
  quaternaryCategory: string;
};

export function categoryReceiptPathFromLeaf(
  items: ValveMaterialCategory[],
  leafId: string
): CategoryReceiptPath | null {
  const leaf = items.find((c) => c.id === leafId);
  if (!leaf) return null;
  const chain = categoryAncestorChain(items, leaf);
  const labelAt = (level: number) => chain.find((c) => c.level === level)?.label ?? '';
  const idAt = (level: number) => chain.find((c) => c.level === level)?.id ?? '';
  return {
    primaryCategoryId: idAt(1),
    secondaryCategoryId: idAt(2),
    tertiaryCategoryId: leaf.level === 3 ? leaf.id : idAt(3),
    quaternaryCategoryId: leaf.level === 4 ? leaf.id : '',
    primaryCategory: labelAt(1),
    secondaryCategory: labelAt(2),
    tertiaryCategory: leaf.level === 3 ? leaf.label : labelAt(3),
    quaternaryCategory: leaf.level === 4 ? leaf.label : '',
  };
}

export function categoryAssemblyFilterToStockOptions(
  form: AssemblySpecForm,
  items: ValveMaterialCategory[],
  primarySkipsSecondary: boolean
): ValveMaterialStockFilterOptions {
  const result: ValveMaterialStockFilterOptions = {};
  if (form.primaryCategoryId) result.primaryCategoryId = form.primaryCategoryId;
  if (primarySkipsSecondary || !form.primaryCategoryId) return result;

  const leafId = categoryAssemblyFilterLeafId(form);
  if (!leafId) return result;

  const path = categoryReceiptPathFromLeaf(items, leafId);
  if (!path) return result;

  if (path.secondaryCategoryId) result.secondaryCategoryId = path.secondaryCategoryId;
  if (path.tertiaryCategoryId) result.tertiaryCategoryId = path.tertiaryCategoryId;
  if (path.quaternaryCategoryId) result.quaternaryCategoryId = path.quaternaryCategoryId;
  return result;
}

export function mergeCategoryAssemblyColumns(
  ...items: CategoryAssemblyColumns[]
): CategoryAssemblyColumns {
  const merged: CategoryAssemblyColumns = {
    valveType: '',
    body: '',
    insert: '',
    stem: '',
    handle: '',
    color: '',
  };
  for (const cols of items) {
    if (cols.valveType) merged.valveType = cols.valveType;
    if (cols.body) merged.body = cols.body;
    if (cols.insert) merged.insert = cols.insert;
    if (cols.stem) merged.stem = cols.stem;
    if (cols.handle) merged.handle = cols.handle;
    if (cols.color) merged.color = cols.color;
  }
  return merged;
}

export function receiptLabelsToAssemblyColumns(
  primaryProductLabel: string,
  secondaryCategory: string,
  tertiaryCategory: string,
  quaternaryCategory: string
): CategoryAssemblyColumns {
  const cols: CategoryAssemblyColumns = {
    valveType: primaryProductLabel,
    body: '',
    insert: '',
    stem: '',
    handle: '',
    color: '',
  };
  if (!secondaryCategory) return cols;

  const L = assemblySecondaryLabels(primaryProductLabel);
  if (secondaryCategory === L.body) cols.body = tertiaryCategory;
  else if (secondaryCategory === L.insert) cols.insert = tertiaryCategory;
  else if (secondaryCategory === L.stem) cols.stem = tertiaryCategory;
  else if (secondaryCategory === L.handle) {
    cols.handle = tertiaryCategory;
    cols.color = quaternaryCategory;
  }
  return cols;
}