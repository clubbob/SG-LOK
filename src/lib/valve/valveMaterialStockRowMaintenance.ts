import {
  parseValveMaterialReceiptDocForStock,
  valveMaterialStockPathKey,
  type ValveMaterialStockRow,
} from '@/lib/valve/valveMaterialStock';
import { VALVE_MATERIAL_MOVEMENT_IN } from '@/lib/valve/valveMaterialCategory';
import {
  receiptForStockFromSubmit,
  valveMaterialStockBalanceDocId,
  valveMaterialStockBalanceMetaFields,
  valveMaterialStockRowToBalanceMeta,
} from '@/lib/valve/valveMaterialStockBalance';

export function balanceDocIdForStockRow(row: ValveMaterialStockRow): string {
  return valveMaterialStockBalanceDocId(row.key);
}

export function receiptDocMatchesStockRow(
  data: Record<string, unknown>,
  row: ValveMaterialStockRow
): boolean {
  const parsed = parseValveMaterialReceiptDocForStock(data);
  if (!parsed) return false;
  return valveMaterialStockPathKey(parsed) === row.key;
}

export function stockBalanceWritePayloadFromRow(row: ValveMaterialStockRow): Record<string, unknown> {
  const meta = valveMaterialStockRowToBalanceMeta(row);
  const receipt = receiptForStockFromSubmit(VALVE_MATERIAL_MOVEMENT_IN, meta, 0);
  return {
    ...valveMaterialStockBalanceMetaFields(receipt, row.key),
    pathKey: row.key,
  };
}