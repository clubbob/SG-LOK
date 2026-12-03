import { doc, getDoc, serverTimestamp, writeBatch, type Firestore, type WriteBatch } from 'firebase/firestore';
import { VALVE_MATERIAL_RECEIPTS_COLLECTION, VALVE_MATERIAL_STOCK_BALANCES_COLLECTION } from '@/lib/valve/valveMaterialCategory';
import {
  balancePathFromReceiptDoc,
  buildReceiptStockWritePayload,
  reversedStockDeltas,
  stockDeltasFromReceiptDoc,
} from '@/lib/valve/valveMaterialReceiptMaintenance';

export type StockTotals = { inbound: number; outbound: number; balance: number };

export function stockTotalsFromBalanceData(data: Record<string, unknown> | undefined): StockTotals {
  if (!data) return { inbound: 0, outbound: 0, balance: 0 };
  const inbound =
    typeof data.inboundTotal === 'number' && Number.isFinite(data.inboundTotal)
      ? Math.floor(data.inboundTotal)
      : 0;
  const outbound =
    typeof data.outboundTotal === 'number' && Number.isFinite(data.outboundTotal)
      ? Math.floor(data.outboundTotal)
      : 0;
  const balance =
    typeof data.balance === 'number' && Number.isFinite(data.balance)
      ? Math.floor(data.balance)
      : inbound - outbound;
  return { inbound, outbound, balance };
}

export function isZeroStockTotals(totals: StockTotals): boolean {
  return totals.inbound === 0 && totals.outbound === 0 && totals.balance === 0;
}

export function applyStockDeltaToTotals(totals: StockTotals, delta: StockTotals): StockTotals {
  return {
    inbound: totals.inbound + delta.inbound,
    outbound: totals.outbound + delta.outbound,
    balance: totals.balance + delta.balance,
  };
}

type BalanceDeletePlanEntry = {
  balanceRef: ReturnType<typeof doc>;
  metaPayload: Record<string, unknown>;
  totals: StockTotals;
};

async function buildBalancePlanForReceiptData(
  db: Firestore,
  receiptDataList: Record<string, unknown>[]
): Promise<Map<string, BalanceDeletePlanEntry>> {
  const plan = new Map<string, BalanceDeletePlanEntry>();

  for (const data of receiptDataList) {
    const rev = reversedStockDeltas(stockDeltasFromReceiptDoc(data));
    const { balanceDocId } = balancePathFromReceiptDoc(data);
    const balanceRef = doc(db, VALVE_MATERIAL_STOCK_BALANCES_COLLECTION, balanceDocId);

    let entry = plan.get(balanceDocId);
    if (!entry) {
      const snap = await getDoc(balanceRef);
      entry = {
        balanceRef,
        metaPayload: buildReceiptStockWritePayload(data),
        totals: stockTotalsFromBalanceData(
          snap.exists() ? (snap.data() as Record<string, unknown>) : undefined
        ),
      };
      plan.set(balanceDocId, entry);
    }

    entry.totals = applyStockDeltaToTotals(entry.totals, rev);
  }

  return plan;
}

export function writeBalancePlanToBatch(batch: WriteBatch, plan: Map<string, BalanceDeletePlanEntry>): void {
  for (const entry of plan.values()) {
    if (isZeroStockTotals(entry.totals)) {
      batch.delete(entry.balanceRef);
    } else {
      batch.set(
        entry.balanceRef,
        {
          ...entry.metaPayload,
          inboundTotal: entry.totals.inbound,
          outboundTotal: entry.totals.outbound,
          balance: entry.totals.balance,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  }
}

/** 입·출·조정 전표 삭제 + 재고 잔고 문서 동기화 (0이면 잔고 문서 삭제) */
export async function commitValveMaterialReceiptDeletes(
  db: Firestore,
  receiptIds: string[],
  options?: { preloadedById?: ReadonlyMap<string, Record<string, unknown>> }
): Promise<{ deletedReceiptCount: number; skippedMissing: number }> {
  const loaded: { id: string; data: Record<string, unknown> }[] = [];
  let skippedMissing = 0;

  for (const receiptId of receiptIds) {
    const cached = options?.preloadedById?.get(receiptId);
    if (cached) {
      loaded.push({ id: receiptId, data: cached });
      continue;
    }
    const receiptRef = doc(db, VALVE_MATERIAL_RECEIPTS_COLLECTION, receiptId);
    const snap = await getDoc(receiptRef);
    if (!snap.exists()) {
      skippedMissing += 1;
      continue;
    }
    loaded.push({ id: receiptId, data: snap.data() as Record<string, unknown> });
  }

  if (loaded.length === 0) {
    return { deletedReceiptCount: 0, skippedMissing };
  }

  const balancePlan = await buildBalancePlanForReceiptData(
    db,
    loaded.map((r) => r.data)
  );

  const batch = writeBatch(db);
  for (const { id } of loaded) {
    batch.delete(doc(db, VALVE_MATERIAL_RECEIPTS_COLLECTION, id));
  }
  writeBalancePlanToBatch(batch, balancePlan);
  await batch.commit();

  return { deletedReceiptCount: loaded.length, skippedMissing };
}