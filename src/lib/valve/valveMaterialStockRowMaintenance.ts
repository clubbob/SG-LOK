import { collection, doc, getDocs, writeBatch, type Firestore } from 'firebase/firestore';
import {
  VALVE_MATERIAL_RECEIPTS_COLLECTION,
  VALVE_MATERIAL_STOCK_BALANCES_COLLECTION,
} from '@/lib/valve/valveMaterialCategory';
import { commitValveMaterialReceiptDeletes } from '@/lib/valve/valveMaterialReceiptStockSync';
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

/** 입출고 전표 — 재고 경로 키별 ID 목록 (일괄 삭제 시 한 번만 조회) */
export function buildReceiptIdsByStockPathKey(
  docs: Array<{ id: string; data: () => Record<string, unknown> }>
): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const d of docs) {
    const parsed = parseValveMaterialReceiptDocForStock(d.data() as Record<string, unknown>);
    if (!parsed) continue;
    const key = valveMaterialStockPathKey(parsed);
    const list = map.get(key) ?? [];
    list.push(d.id);
    map.set(key, list);
  }
  return map;
}

/** 재고 품목 삭제 — 전표 1회 조회·일괄 반영 */
export async function deleteValveMaterialStockRowsClient(
  db: Firestore,
  rows: ValveMaterialStockRow[]
): Promise<{ deletedRows: number; receiptCount: number }> {
  const uniqueRows = rows.filter(
    (row, i, arr) => arr.findIndex((r) => r.key === row.key) === i
  );
  if (uniqueRows.length === 0) {
    return { deletedRows: 0, receiptCount: 0 };
  }

  const receiptSnap = await getDocs(collection(db, VALVE_MATERIAL_RECEIPTS_COLLECTION));
  const index = buildReceiptIdsByStockPathKey(receiptSnap.docs);
  const preloaded = new Map(
    receiptSnap.docs.map((d) => [d.id, d.data() as Record<string, unknown>])
  );

  const receiptIdSet = new Set<string>();
  for (const row of uniqueRows) {
    for (const id of index.get(row.key) ?? []) {
      receiptIdSet.add(id);
    }
  }
  const receiptIds = [...receiptIdSet];

  if (receiptIds.length > 0) {
    const CHUNK = 400;
    for (let i = 0; i < receiptIds.length; i += CHUNK) {
      await commitValveMaterialReceiptDeletes(db, receiptIds.slice(i, i + CHUNK), {
        preloadedById: preloaded,
      });
    }
  }

  const batch = writeBatch(db);
  let ops = 0;
  for (const row of uniqueRows) {
    batch.delete(
      doc(db, VALVE_MATERIAL_STOCK_BALANCES_COLLECTION, balanceDocIdForStockRow(row))
    );
    ops += 1;
  }
  if (ops > 0) {
    await batch.commit();
  }

  return { deletedRows: uniqueRows.length, receiptCount: receiptIds.length };
}

export function stockBalanceWritePayloadFromRow(row: ValveMaterialStockRow): Record<string, unknown> {
  const meta = valveMaterialStockRowToBalanceMeta(row);
  const receipt = receiptForStockFromSubmit(VALVE_MATERIAL_MOVEMENT_IN, meta, 0);
  return {
    ...valveMaterialStockBalanceMetaFields(receipt, row.key),
    pathKey: row.key,
  };
}