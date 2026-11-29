import type { DocumentReference, Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { VALVE_ASSEMBLY_SCHEDULES_COLLECTION } from '@/lib/valve/valveAssemblySchedule';
import {
  VALVE_MATERIAL_RECEIPTS_COLLECTION,
  VALVE_MATERIAL_STOCK_BALANCES_COLLECTION,
} from '@/lib/valve/valveMaterialCategory';
import {
  applyStockDeltaToTotals,
  isZeroStockTotals,
  stockTotalsFromBalanceData,
  type StockTotals,
} from '@/lib/valve/valveMaterialReceiptStockSync';
import {
  buildReceiptStockWritePayload,
  balancePathFromReceiptDoc,
  reversedStockDeltas,
  stockDeltasFromReceiptDoc,
} from '@/lib/valve/valveMaterialReceiptMaintenance';

type BalancePlanEntry = {
  balanceRef: DocumentReference;
  metaPayload: Record<string, unknown>;
  totals: StockTotals;
};

/** 조립 일정에 연결된 자동 출고 전표 삭제 + 재고 잔고 원복 */
export async function deleteAssemblyScheduleOutboundReceipts(
  db: Firestore,
  scheduleId: string
): Promise<number> {
  const scheduleKey = scheduleId.trim();
  if (!scheduleKey) return 0;

  const snap = await db
    .collection(VALVE_MATERIAL_RECEIPTS_COLLECTION)
    .where('assemblyScheduleId', '==', scheduleKey)
    .get();
  if (snap.empty) return 0;

  const plan = new Map<string, BalancePlanEntry>();

  for (const doc of snap.docs) {
    const data = doc.data() as Record<string, unknown>;
    const rev = reversedStockDeltas(stockDeltasFromReceiptDoc(data));
    const { balanceDocId } = balancePathFromReceiptDoc(data);

    let entry = plan.get(balanceDocId);
    if (!entry) {
      const balSnap = await db.collection(VALVE_MATERIAL_STOCK_BALANCES_COLLECTION).doc(balanceDocId).get();
      entry = {
        balanceRef: db.collection(VALVE_MATERIAL_STOCK_BALANCES_COLLECTION).doc(balanceDocId),
        metaPayload: buildReceiptStockWritePayload(data),
        totals: stockTotalsFromBalanceData(
          balSnap.exists ? (balSnap.data() as Record<string, unknown>) : undefined
        ),
      };
      plan.set(balanceDocId, entry);
    }
    entry.totals = applyStockDeltaToTotals(entry.totals, rev);
  }

  const batch = db.batch();
  for (const doc of snap.docs) {
    batch.delete(doc.ref);
  }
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
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }
  }
  await batch.commit();
  return snap.size;
}

/** 조립 출고 전표 + 일정 문서 삭제 (화면 삭제 = DB에서 제거) */
export async function deleteAssemblyScheduleFully(db: Firestore, scheduleId: string): Promise<number> {
  const id = scheduleId.trim();
  if (!id) return 0;
  const deletedReceipts = await deleteAssemblyScheduleOutboundReceipts(db, id);
  await db.collection(VALVE_ASSEMBLY_SCHEDULES_COLLECTION).doc(id).delete();
  return deletedReceipts;
}