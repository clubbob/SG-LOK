export const VALVE_MATERIAL_RECEIPTS_COLLECTION = 'valveMaterialReceipts';
export const VALVE_MATERIAL_STOCK_BALANCES_COLLECTION = 'valveMaterialStockBalances';
export const VALVE_MATERIAL_CATEGORIES_COLLECTION = 'valveMaterialCategories';

export const VALVE_MATERIAL_MOVEMENT_IN = 'in' as const;
export const VALVE_MATERIAL_MOVEMENT_OUT = 'out' as const;

export type ValveMaterialMovementType =
  | typeof VALVE_MATERIAL_MOVEMENT_IN
  | typeof VALVE_MATERIAL_MOVEMENT_OUT;

export type ValveMaterialCategoryLevel = 1 | 2 | 3 | 4;

export const VALVE_MATERIAL_CATEGORY_MAX_LEVEL = 4 as const;

export type ValveMaterialCategory = {
  id: string;
  level: ValveMaterialCategoryLevel;
  label: string;
  parentId: string | null;
  sortOrder: number;
  active: boolean;
};

export const valveMaterialSelectClassName =
  'flex h-10 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 ring-offset-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-500';