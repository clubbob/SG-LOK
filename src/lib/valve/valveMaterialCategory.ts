import {
  assemblySecondaryLabels,
  VALVE_SET_SCREW_SECONDARY_LEGACY_DB_LABEL,
} from '@/lib/valve/valveAssemblySpec';

export const VALVE_MATERIAL_RECEIPTS_COLLECTION = 'valveMaterialReceipts';
export const VALVE_MATERIAL_STOCK_BALANCES_COLLECTION = 'valveMaterialStockBalances';
export const VALVE_MATERIAL_CATEGORIES_COLLECTION = 'valveMaterialCategories';

export const VALVE_MATERIAL_MOVEMENT_IN = 'in' as const;
export const VALVE_MATERIAL_MOVEMENT_OUT = 'out' as const;
export const VALVE_MATERIAL_MOVEMENT_ADJUST = 'adjust' as const;

export type ValveMaterialMovementType =
  | typeof VALVE_MATERIAL_MOVEMENT_IN
  | typeof VALVE_MATERIAL_MOVEMENT_OUT
  | typeof VALVE_MATERIAL_MOVEMENT_ADJUST;

export function parseValveMaterialMovementType(raw: string): ValveMaterialMovementType {
  const v = raw.trim();
  if (v === VALVE_MATERIAL_MOVEMENT_OUT) return VALVE_MATERIAL_MOVEMENT_OUT;
  if (v === VALVE_MATERIAL_MOVEMENT_ADJUST) return VALVE_MATERIAL_MOVEMENT_ADJUST;
  return VALVE_MATERIAL_MOVEMENT_IN;
}

export function valveMaterialMovementTypeLabel(
  movementType: ValveMaterialMovementType
): string {
  if (movementType === VALVE_MATERIAL_MOVEMENT_OUT) return '출고';
  if (movementType === VALVE_MATERIAL_MOVEMENT_ADJUST) return '조정';
  return '입고';
}

export type ValveMaterialCategoryLevel = 1 | 2 | 3 | 4;

export const VALVE_MATERIAL_CATEGORY_MAX_LEVEL = 4 as const;

export type ValveMaterialCategory = {
  id: string;
  level: ValveMaterialCategoryLevel;
  label: string;
  parentId: string | null;
  sortOrder: number;
  active: boolean;
  /** 1차 전용 — Check/Needle처럼 2차(바디·인써트…) 없음 */
  noComposition?: boolean;
};

export const valveMaterialSelectClassName =
  'flex h-10 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 ring-offset-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-500';

export {
  VALVE_MATERIAL_CATEGORY_FIELD_LABELS,
  VALVE_MATERIAL_CATEGORY_TABLE_HEADERS,
  valveMaterialSelectParentFirstMessage,
  valveMaterialSelectRequiredMessage,
} from '@/lib/valve/valveMaterialUi';

/** 2차 목록 정렬 (DB 라벨 Body, Insert… 순 — 표시만) */
export function valveMaterialPartTypeOrder(primaryLabel: string): string[] {
  const L = assemblySecondaryLabels(primaryLabel);
  return [L.body, L.insert, L.ball, L.stem, L.moodBolt, VALVE_SET_SCREW_SECONDARY_LEGACY_DB_LABEL, L.handle];
}

export function sortValveMaterialPartCategories(
  primaryLabel: string,
  items: ValveMaterialCategory[]
): ValveMaterialCategory[] {
  const order = valveMaterialPartTypeOrder(primaryLabel);
  return [...items].sort((a, b) => {
    const ia = order.indexOf(a.label);
    const ib = order.indexOf(b.label);
    if (ia === -1 && ib === -1) {
      return a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, 'ko');
    }
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib || a.sortOrder - b.sortOrder;
  });
}