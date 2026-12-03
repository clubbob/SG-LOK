import {
  assemblySecondaryLabels,
  findSecondaryCategory,
  isSetScrewSecondaryDbLabel,
} from '@/lib/valve/valveAssemblySpec';
import type { ValveMaterialCategory } from '@/lib/valve/valveMaterialCategory';
import type { ValveMaterialStockRow } from '@/lib/valve/valveMaterialStock';
import type { ValveMaterialStockFilterOptions } from '@/lib/valve/valveMaterialStock';
import { VALVE_ASSEMBLY_FORM_LABELS, VALVE_PRODUCT_COMPOSITION } from '@/lib/valve/valveProductComposition';

export type CategoryAssemblyForm = {
  primaryCategoryId: string;
  bodyCategoryId: string;
  ballCategoryId: string;
  insertCategoryId: string;
  stemCategoryId: string;
  moodBoltCategoryId: string;
  handleCategoryId: string;
  handleColorCategoryId: string;
  label: string;
};

export const EMPTY_CATEGORY_ASSEMBLY_FORM: CategoryAssemblyForm = {
  primaryCategoryId: '',
  bodyCategoryId: '',
  ballCategoryId: '',
  insertCategoryId: '',
  stemCategoryId: '',
  moodBoltCategoryId: '',
  handleCategoryId: '',
  handleColorCategoryId: '',
  label: '',
};

export type AssemblyPartBranch = 'body' | 'ball' | 'insert' | 'stem' | 'moodBolt' | 'handle';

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
    form.moodBoltCategoryId ||
    form.stemCategoryId ||
    form.insertCategoryId ||
    form.ballCategoryId ||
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
    field:
      | 'bodyCategoryId'
      | 'ballCategoryId'
      | 'insertCategoryId'
      | 'stemCategoryId'
      | 'moodBoltCategoryId'
      | 'handleCategoryId'
  ) => {
    if (row.level === 3) form[field] = row.id;
    else if (l3) form[field] = l3.id;
  };

  if (l2.label === L.body) putTertiary('bodyCategoryId');
  else if (l2.label === L.ball) putTertiary('ballCategoryId');
  else if (l2.label === L.insert) putTertiary('insertCategoryId');
  else if (l2.label === L.stem) putTertiary('stemCategoryId');
  else if (isSetScrewSecondaryDbLabel(l2.label)) putTertiary('moodBoltCategoryId');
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
  if (form.moodBoltCategoryId) return form.moodBoltCategoryId;
  if (form.stemCategoryId) return form.stemCategoryId;
  if (form.insertCategoryId) return form.insertCategoryId;
  if (form.ballCategoryId) return form.ballCategoryId;
  if (form.bodyCategoryId) return form.bodyCategoryId;

  const L = assemblySecondaryLabels(primaryLabel);
  const branchToKey: Record<AssemblyPartBranch, keyof typeof L> = {
    body: 'body',
    ball: 'ball',
    insert: 'insert',
    stem: 'stem',
    moodBolt: 'moodBolt',
    handle: 'handle',
  };
  if (activeBranch) {
    const sec = findSecondaryCategory(activeItems, form.primaryCategoryId, L[branchToKey[activeBranch]]);
    return sec?.id ?? null;
  }

  return form.primaryCategoryId;
}

const BRANCH_FORM_LABEL: Record<AssemblyPartBranch, string> = {
  body: VALVE_ASSEMBLY_FORM_LABELS.body,
  insert: VALVE_ASSEMBLY_FORM_LABELS.insert,
  ball: VALVE_ASSEMBLY_FORM_LABELS.ball,
  stem: VALVE_ASSEMBLY_FORM_LABELS.stem,
  moodBolt: VALVE_ASSEMBLY_FORM_LABELS.moodBolt,
  handle: VALVE_ASSEMBLY_FORM_LABELS.handle,
};

/** 등록 가능한 상위 id — 없으면 사유(한글) */
export function resolveCategoryCreateParent(
  form: CategoryAssemblyForm,
  activeItems: ValveMaterialCategory[],
  primaryLabel: string,
  primarySkipsSecondary: boolean,
  activeBranch: AssemblyPartBranch | null
): { parentId: string | null; blockReason?: string } {
  if (!form.primaryCategoryId) {
    return { parentId: null, blockReason: `${VALVE_ASSEMBLY_FORM_LABELS.valveType}을(를) 선택해 주세요.` };
  }
  if (primarySkipsSecondary) {
    return { parentId: form.primaryCategoryId };
  }
  const parentId = categoryCreateParentId(
    form,
    activeItems,
    primaryLabel,
    primarySkipsSecondary,
    activeBranch
  );
  if (!parentId) {
    const branchLabel = activeBranch ? BRANCH_FORM_LABEL[activeBranch] : '';
    const hint = branchLabel
      ? `「${branchLabel}」 상위(2차) 카테고리가 없습니다. 상단의「기본 카테고리 DB 등록」을 실행해 주세요.`
      : '상위 카테고리를 찾을 수 없습니다. 구성 칸을 선택한 뒤 다시 시도하거나 기본 카테고리 DB 등록을 실행해 주세요.';
    return { parentId: null, blockReason: hint };
  }
  if (parentId === form.primaryCategoryId && !activeBranch) {
    return {
      parentId: null,
      blockReason:
        '「무엇을 추가할까요?」에서 바디·인써트·볼·스탬·무두볼트·핸들·색상 중 하나를 먼저 선택해 주세요.',
    };
  }
  return { parentId };
}

export type CategoryAssemblyColumns = {
  valveType: string;
  body: string;
  ball: string;
  insert: string;
  stem: string;
  moodBolt: string;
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
    ball: '',
    insert: '',
    stem: '',
    moodBolt: '',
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
  else if (l2.label === L.ball) cols.ball = specLabel;
  else if (l2.label === L.insert) cols.insert = specLabel;
  else if (l2.label === L.stem) cols.stem = specLabel;
  else if (isSetScrewSecondaryDbLabel(l2.label)) cols.moodBolt = specLabel;
  else if (l2.label === L.handle) {
    cols.handle = specLabel;
    cols.color = detailLabel;
  }

  return cols;
}

/** 2차(구성) DB 라벨 → 등록 분기 */
export function assemblyBranchFromSecondaryLabel(
  primaryLabel: string,
  secondaryLabel: string
): AssemblyPartBranch | null {
  const L = assemblySecondaryLabels(primaryLabel);
  const sec = secondaryLabel.trim();
  if (sec === L.body) return 'body';
  if (sec === L.ball) return 'ball';
  if (sec === L.insert) return 'insert';
  if (sec === L.stem) return 'stem';
  if (isSetScrewSecondaryDbLabel(sec)) return 'moodBolt';
  if (sec === L.handle) return 'handle';
  return null;
}

export type CategoryAddKind = AssemblyPartBranch | 'color';

const ADD_KIND_LABEL: Record<CategoryAddKind, string> = {
  body: VALVE_ASSEMBLY_FORM_LABELS.body,
  insert: VALVE_ASSEMBLY_FORM_LABELS.insert,
  ball: VALVE_ASSEMBLY_FORM_LABELS.ball,
  stem: VALVE_ASSEMBLY_FORM_LABELS.stem,
  moodBolt: VALVE_ASSEMBLY_FORM_LABELS.moodBolt,
  handle: VALVE_ASSEMBLY_FORM_LABELS.handle,
  color: VALVE_ASSEMBLY_FORM_LABELS.color,
};

/** 등록 시 사용자에게 보여줄 위치 설명 */
export function describeCategoryAddTarget(
  form: CategoryAssemblyForm,
  items: ValveMaterialCategory[],
  primaryLabel: string,
  addKind: CategoryAddKind | null,
  primarySkipsSecondary: boolean
): string {
  if (!form.primaryCategoryId) {
    return `${VALVE_ASSEMBLY_FORM_LABELS.valveType}을(를) 먼저 선택하세요.`;
  }
  if (primarySkipsSecondary) {
    return `「${primaryLabel}」 제품 아래에 새 항목을 추가합니다.`;
  }
  if (!addKind) {
    return '추가할 구성(바디·인써트 등)을 선택하세요.';
  }
  const labelOf = (id: string) => (id ? items.find((c) => c.id === id)?.label ?? '' : '');
  const parts: string[] = [primaryLabel, ADD_KIND_LABEL[addKind]];
  if (addKind === 'color') {
    const handle = labelOf(form.handleCategoryId);
    if (handle) parts.push(handle);
    return `「${parts.join(' › ')}」 아래에 색상을 추가합니다.`;
  }
  const fieldByKind: Record<AssemblyPartBranch, keyof CategoryAssemblyForm> = {
    body: 'bodyCategoryId',
    insert: 'insertCategoryId',
    ball: 'ballCategoryId',
    stem: 'stemCategoryId',
    moodBolt: 'moodBoltCategoryId',
    handle: 'handleCategoryId',
  };
  const parentSpec = labelOf(form[fieldByKind[addKind] as keyof CategoryAssemblyForm] as string);
  if (parentSpec) {
    parts.push(parentSpec);
    return `「${parts.join(' › ')}」 아래에 사양을 추가합니다.`;
  }
  return `「${parts.join(' › ')}」에 새 사양 이름을 추가합니다. (상위 사양을 고르면 그 아래에 추가됩니다)`;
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
  | 'ballCategoryId'
  | 'insertCategoryId'
  | 'stemCategoryId'
  | 'moodBoltCategoryId'
  | 'handleCategoryId'
  | 'handleColorCategoryId'
>;

export function countAssemblyReceiptBranches(form: AssemblySpecForm): number {
  let n = 0;
  if (form.bodyCategoryId) n += 1;
  if (form.ballCategoryId) n += 1;
  if (form.insertCategoryId) n += 1;
  if (form.stemCategoryId) n += 1;
  if (form.moodBoltCategoryId) n += 1;
  if (form.handleCategoryId || form.handleColorCategoryId) n += 1;
  return n;
}

/** 입·출고 등록 — 단일 구성만 선택된 경우 말단 카테고리 ID */
export function categoryAssemblyReceiptLeafId(form: AssemblySpecForm): string | null {
  if (countAssemblyReceiptBranches(form) !== 1) return null;
  if (form.handleColorCategoryId) return form.handleColorCategoryId;
  if (form.handleCategoryId) return form.handleCategoryId;
  if (form.moodBoltCategoryId) return form.moodBoltCategoryId;
  if (form.ballCategoryId) return form.ballCategoryId;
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
      message: `${movementLabel} 등록 시 바디·인써트·볼·스탬·무두볼트·핸들 중 최소 한 가지 사양을 선택해 주세요.`,
    };
  }
  return { ok: true };
}

export type AssemblySpecIdsInput = {
  bodyCategoryId?: string | null;
  ballCategoryId?: string | null;
  insertCategoryId?: string | null;
  stemCategoryId?: string | null;
  moodBoltCategoryId?: string | null;
  handleCategoryId?: string | null;
  handleColorCategoryId?: string | null;
};

/**
 * 바디(0)→인써트(1)→볼(2)→스템(3)→핸들(4) 순 재고 말단 (볼 없음 시 구형 4경로 호환).
 * 색상이 있으면 핸들 단독 경로는 쓰지 않고 색상 말단 1경로만.
 */
export function assemblySpecReceiptParts(
  spec: AssemblySpecIdsInput
): { leafId: string; assemblyPartOrder: number }[] {
  const parts: { leafId: string; assemblyPartOrder: number }[] = [];
  const push = (raw: string | null | undefined, assemblyPartOrder: number) => {
    const leafId = typeof raw === 'string' ? raw.trim() : '';
    if (leafId) parts.push({ leafId, assemblyPartOrder });
  };
  const ballId = typeof spec.ballCategoryId === 'string' ? spec.ballCategoryId.trim() : '';
  const legacyFourPart = !ballId;
  push(spec.bodyCategoryId, 0);
  push(spec.insertCategoryId, 1);
  if (ballId) {
    push(ballId, 2);
  }
  push(spec.stemCategoryId, legacyFourPart ? 2 : 3);
  const moodBoltId =
    typeof spec.moodBoltCategoryId === 'string' ? spec.moodBoltCategoryId.trim() : '';
  let handleOrder = legacyFourPart ? 3 : 4;
  if (moodBoltId) {
    push(moodBoltId, handleOrder);
    handleOrder += 1;
  }
  const colorId =
    typeof spec.handleColorCategoryId === 'string' ? spec.handleColorCategoryId.trim() : '';
  const handleId = typeof spec.handleCategoryId === 'string' ? spec.handleCategoryId.trim() : '';
  if (colorId) {
    push(colorId, handleOrder);
  } else if (handleId) {
    push(handleId, handleOrder);
  }
  return parts;
}

export function assemblySpecUsesBallPart(spec: AssemblySpecIdsInput): boolean {
  return Boolean(typeof spec.ballCategoryId === 'string' && spec.ballCategoryId.trim());
}

/** 입·출고 등록 — 구성별 말단 ID (재고와 동일 순서·경로) */
export function categoryAssemblyReceiptLeafIds(form: AssemblySpecForm): string[] {
  return assemblySpecReceiptParts(form).map((p) => p.leafId);
}

/**
 * Lever·Plastic 재고 — 색상 없는 핸들 단독 경로는 같은 핸들+색상 행이 있으면 목록에서 숨김
 * (예전에 핸들·색상 이중 전표로 쌓인 잔고 정리용)
 */
export function shouldHideOrphanLeverHandleStockRow(
  row: ValveMaterialStockRow,
  allRows: ValveMaterialStockRow[]
): boolean {
  const L = assemblySecondaryLabels(row.primaryCategory);
  if (row.secondaryCategory.trim() !== L.handle) return false;
  if (row.quaternaryCategoryId.trim() || row.quaternaryCategory.trim()) return false;
  if (!handleCategoryLabelRequiresColorTogether(row.tertiaryCategory)) return false;
  const tertiaryId = row.tertiaryCategoryId.trim();
  if (!tertiaryId) return false;
  return allRows.some(
    (other) =>
      other.key !== row.key &&
      other.primaryCategoryId === row.primaryCategoryId &&
      other.secondaryCategoryId === row.secondaryCategoryId &&
      other.tertiaryCategoryId === tertiaryId &&
      Boolean(other.quaternaryCategoryId.trim() || other.quaternaryCategory.trim())
  );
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

export type AssemblyReceiptPartSlot = 'body' | 'ball' | 'insert' | 'stem' | 'moodBolt' | 'handle';

/** 전표 재고 경로가 바디·인써트·볼·스템·무두볼트·핸들 중 어디인지 */
export function receiptDocAssemblyPartSlot(
  primaryCategoryLabel: string,
  secondaryCategoryLabel: string
): AssemblyReceiptPartSlot | null {
  const L = assemblySecondaryLabels(primaryCategoryLabel);
  const sec = secondaryCategoryLabel.trim();
  if (sec === L.body) return 'body';
  if (sec === L.ball) return 'ball';
  if (sec === L.insert) return 'insert';
  if (sec === L.stem) return 'stem';
  if (isSetScrewSecondaryDbLabel(sec)) return 'moodBolt';
  if (sec === L.handle) return 'handle';
  return null;
}

/** 색상 카테고리가 선택한 핸들 하위인지 */
export function handleColorBelongsToHandleCategory(
  handleCategoryId: string,
  handleColorCategoryId: string,
  categories: ValveMaterialCategory[]
): boolean {
  const handleId = handleCategoryId.trim();
  const colorId = handleColorCategoryId.trim();
  if (!handleId || !colorId) return false;
  const color = categories.find((c) => c.id === colorId);
  if (!color) return false;
  return color.parentId === handleId;
}

/** 선택 구성별 입·출고 등록 검증 */
export function validateCategoryAssemblyMultiReceiptSubmit(
  form: AssemblySpecForm,
  categories: ValveMaterialCategory[]
): { ok: true } | { ok: false; message: string } {
  const leafIds = categoryAssemblyReceiptLeafIds(form);
  if (leafIds.length === 0) {
    return { ok: false, message: '바디·인써트·볼·스탬·무두볼트·핸들 중 입·출고할 품목을 선택하세요.' };
  }
  if (handleReceiptRequiresColorPair(form, categories) && !form.handleColorCategoryId.trim()) {
    return {
      ok: false,
      message: 'Lever·Plastic 핸들은 색상을 함께 선택해 등록해 주세요.',
    };
  }
  if (
    form.handleCategoryId &&
    form.handleColorCategoryId &&
    !handleColorBelongsToHandleCategory(
      form.handleCategoryId,
      form.handleColorCategoryId,
      categories
    )
  ) {
    return {
      ok: false,
      message: '선택한 색상이 핸들(사양)과 맞지 않습니다. 핸들과 색상을 한 쌍으로 선택해 주세요.',
    };
  }
  return { ok: true };
}

/** 조립 일정 등록 시 구성품 출고 — 입고·재고와 동일 4경로(핸들+색상 1경로) */
export function validateAssemblyScheduleMaterialOutbound(
  spec: AssemblySpecIdsInput,
  categories: ValveMaterialCategory[],
  options?: { primaryCategoryId?: string }
): { ok: true; parts: ReturnType<typeof assemblySpecReceiptParts> } | { ok: false; message: string } {
  const body = typeof spec.bodyCategoryId === 'string' ? spec.bodyCategoryId.trim() : '';
  const ball = typeof spec.ballCategoryId === 'string' ? spec.ballCategoryId.trim() : '';
  const insert = typeof spec.insertCategoryId === 'string' ? spec.insertCategoryId.trim() : '';
  const stem = typeof spec.stemCategoryId === 'string' ? spec.stemCategoryId.trim() : '';
  const moodBolt = typeof spec.moodBoltCategoryId === 'string' ? spec.moodBoltCategoryId.trim() : '';
  const handle = typeof spec.handleCategoryId === 'string' ? spec.handleCategoryId.trim() : '';
  if (!body || !ball || !insert || !stem || !moodBolt || !handle) {
    return {
      ok: false,
      message: '조립 사양(바디·인써트·볼·스탬·무두볼트·핸들)을 모두 선택해 주세요.',
    };
  }
  const color = typeof spec.handleColorCategoryId === 'string' ? spec.handleColorCategoryId.trim() : '';
  const requiresColor = handleReceiptRequiresColorPair(
    {
      ...EMPTY_CATEGORY_ASSEMBLY_FORM,
      bodyCategoryId: body,
      ballCategoryId: ball,
      insertCategoryId: insert,
      stemCategoryId: stem,
      moodBoltCategoryId: moodBolt,
      handleCategoryId: handle,
      handleColorCategoryId: color,
    },
    categories
  );
  if (requiresColor && !color) {
    return {
      ok: false,
      message: 'Lever·Plastic 핸들은 색상을 함께 선택해 주세요.',
    };
  }
  if (requiresColor && color && !handleColorBelongsToHandleCategory(handle, color, categories)) {
    return {
      ok: false,
      message: '선택한 색상이 핸들(사양)과 맞지 않습니다. 핸들과 색상을 한 쌍으로 다시 선택해 주세요.',
    };
  }
  if (!requiresColor && color && handle && !handleColorBelongsToHandleCategory(handle, color, categories)) {
    return {
      ok: false,
      message: '색상은 선택한 핸들에 연결된 항목만 선택할 수 있습니다.',
    };
  }
  const parts = assemblySpecReceiptParts(spec);
  const expectedPartCount = moodBolt ? 6 : 5;
  if (parts.length !== expectedPartCount) {
    return {
      ok: false,
      message: `조립 출고에 필요한 구성 경로(${expectedPartCount}종)를 확인하지 못했습니다.`,
    };
  }
  const primaryCategoryId = options?.primaryCategoryId?.trim() ?? '';
  const primaryLabel =
    primaryCategoryId ? categories.find((c) => c.id === primaryCategoryId)?.label.trim() ?? '' : '';

  for (const { leafId } of parts) {
    const path = categoryReceiptPathFromLeaf(categories, leafId);
    if (!path) {
      return { ok: false, message: '선택한 구성의 재고 경로를 확인하지 못했습니다.' };
    }
    if (primaryCategoryId && path.primaryCategoryId !== primaryCategoryId) {
      return {
        ok: false,
        message: primaryLabel
          ? `선택한 구성이 「${primaryLabel}」 제품 트리와 맞지 않습니다. 같은 제품(Valve) 아래 바디·볼·무두볼트·핸들을 다시 선택해 주세요.`
          : '선택한 구성이 조립 제품과 다른 제품 트리에 있습니다. 사양을 다시 선택해 주세요.',
      };
    }
  }
  return { ok: true, parts };
}

const emptyPartDisplayColumns = (valveType: string): CategoryAssemblyColumns => ({
  valveType,
  body: '',
  ball: '',
  insert: '',
  stem: '',
  moodBolt: '',
  handle: '',
  color: '',
});

/** 조립 출고 전표 1건 — 해당 슬롯 열만 채움 */
export function assemblySchedulePartDisplayBySlot(
  full: CategoryAssemblyColumns,
  slot: AssemblyReceiptPartSlot
): CategoryAssemblyColumns {
  const base = emptyPartDisplayColumns(full.valveType);
  if (slot === 'body') return { ...base, body: full.body };
  if (slot === 'insert') return { ...base, insert: full.insert };
  if (slot === 'ball') return { ...base, ball: full.ball };
  if (slot === 'stem') return { ...base, stem: full.stem };
  if (slot === 'moodBolt') return { ...base, moodBolt: full.moodBolt };
  return { ...base, handle: full.handle, color: full.color };
}

/** 조립 출고 전표 1건 — 목록에 해당 부품 열만 채움(부품별 행 표시) */
export function assemblySchedulePartDisplayColumns(
  full: CategoryAssemblyColumns,
  assemblyPartOrder: number,
  usesBallPart = true
): CategoryAssemblyColumns {
  const base = emptyPartDisplayColumns(full.valveType);
  const hasMood = Boolean(full.moodBolt?.trim());
  if (!usesBallPart) {
    if (assemblyPartOrder === 0) return { ...base, body: full.body };
    if (assemblyPartOrder === 1) return { ...base, insert: full.insert };
    if (assemblyPartOrder === 2) return { ...base, stem: full.stem };
    if (assemblyPartOrder === 3) {
      if (hasMood) return { ...base, moodBolt: full.moodBolt };
      return { ...base, handle: full.handle, color: full.color };
    }
    if (assemblyPartOrder === 4) return { ...base, handle: full.handle, color: full.color };
    return base;
  }
  if (assemblyPartOrder === 0) return { ...base, body: full.body };
  if (assemblyPartOrder === 1) return { ...base, insert: full.insert };
  if (assemblyPartOrder === 2) return { ...base, ball: full.ball };
  if (assemblyPartOrder === 3) return { ...base, stem: full.stem };
  if (assemblyPartOrder === 4) {
    if (hasMood) return { ...base, moodBolt: full.moodBolt };
    return { ...base, handle: full.handle, color: full.color };
  }
  if (assemblyPartOrder === 5) return { ...base, handle: full.handle, color: full.color };
  return base;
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
    ball: form.ballCategoryId ? labelOf(form.ballCategoryId) : '',
    insert: form.insertCategoryId ? labelOf(form.insertCategoryId) : '',
    stem: form.stemCategoryId ? labelOf(form.stemCategoryId) : '',
    moodBolt: form.moodBoltCategoryId ? labelOf(form.moodBoltCategoryId) : '',
    handle: form.handleCategoryId ? labelOf(form.handleCategoryId) : '',
    color: form.handleColorCategoryId ? labelOf(form.handleColorCategoryId) : '',
  };
}

/** 재고 필터 등 — 선택된 구성이 여러 개면 말단(색상→핸들→스탬→인써트→바디) 우선 */
export function categoryAssemblyFilterLeafId(form: AssemblySpecForm): string | null {
  if (form.handleColorCategoryId) return form.handleColorCategoryId;
  if (form.handleCategoryId) return form.handleCategoryId;
  if (form.moodBoltCategoryId) return form.moodBoltCategoryId;
  if (form.stemCategoryId) return form.stemCategoryId;
  if (form.insertCategoryId) return form.insertCategoryId;
  if (form.ballCategoryId) return form.ballCategoryId;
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
    ball: '',
    insert: '',
    stem: '',
    moodBolt: '',
    handle: '',
    color: '',
  };
  for (const cols of items) {
    if (cols.valveType) merged.valveType = cols.valveType;
    if (cols.body) merged.body = cols.body;
    if (cols.ball) merged.ball = cols.ball;
    if (cols.insert) merged.insert = cols.insert;
    if (cols.stem) merged.stem = cols.stem;
    if (cols.moodBolt) merged.moodBolt = cols.moodBolt;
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
    ball: '',
    insert: '',
    stem: '',
    moodBolt: '',
    handle: '',
    color: '',
  };
  if (!secondaryCategory) return cols;

  const L = assemblySecondaryLabels(primaryProductLabel);
  if (secondaryCategory === L.body) cols.body = tertiaryCategory;
  else if (secondaryCategory === L.ball) cols.ball = tertiaryCategory;
  else if (secondaryCategory === L.insert) cols.insert = tertiaryCategory;
  else if (secondaryCategory === L.stem) cols.stem = tertiaryCategory;
  else if (isSetScrewSecondaryDbLabel(secondaryCategory)) cols.moodBolt = tertiaryCategory;
  else if (secondaryCategory === L.handle) {
    cols.handle = tertiaryCategory;
    cols.color = quaternaryCategory;
  }
  return cols;
}