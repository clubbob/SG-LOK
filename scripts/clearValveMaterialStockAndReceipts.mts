/**
 * valveMaterialReceipts 전체 + valveMaterialStockBalances 전체 삭제 (재고 목록 초기화)
 *
 *   npx tsx scripts/clearValveMaterialStockAndReceipts.mts
 *   npx tsx scripts/clearValveMaterialStockAndReceipts.mts --dry-run
 */

import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Firestore } from 'firebase-admin/firestore';

function loadEnvLocal() {
  const path = resolve(process.cwd(), '.env.local');
  if (!existsSync(path)) return;
  const text = readFileSync(path, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

loadEnvLocal();

async function deleteCollection(
  db: Firestore,
  collectionPath: string,
  dryRun: boolean
): Promise<number> {
  const snap = await db.collection(collectionPath).get();
  if (dryRun || snap.empty) return snap.size;

  const BATCH = 400;
  for (let i = 0; i < snap.docs.length; i += BATCH) {
    const batch = db.batch();
    for (const d of snap.docs.slice(i, i + BATCH)) {
      batch.delete(d.ref);
    }
    await batch.commit();
  }
  return snap.size;
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const { getAdminDb } = await import('../src/lib/firebaseAdmin.ts');
  const { VALVE_MATERIAL_RECEIPTS_COLLECTION, VALVE_MATERIAL_STOCK_BALANCES_COLLECTION } =
    await import('../src/lib/valve/valveMaterialCategory.ts');

  const db = getAdminDb();

  const receiptCount = await deleteCollection(db, VALVE_MATERIAL_RECEIPTS_COLLECTION, dryRun);
  const balanceCount = await deleteCollection(db, VALVE_MATERIAL_STOCK_BALANCES_COLLECTION, dryRun);

  console.log(
    `입출고 전표 ${receiptCount}건 · 재고 집계 ${balanceCount}건` +
      (dryRun ? ' (dry-run, 삭제 안 함)' : ' 삭제 완료.')
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});