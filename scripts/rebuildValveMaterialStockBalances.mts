/**
 * 입출고 전체 내역으로 valveMaterialStockBalances 재생성 (초기·복구용)
 *
 *   npx tsx scripts/rebuildValveMaterialStockBalances.mts
 */

import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { FieldValue } from 'firebase-admin/firestore';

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

type MovementType = 'in' | 'out';

type ReceiptForStock = {
  movementType: MovementType;
  primaryCategoryId: string;
  secondaryCategoryId: string;
  tertiaryCategoryId: string;
  quaternaryCategoryId: string;
  primaryCategory: string;
  secondaryCategory: string;
  tertiaryCategory: string;
  quaternaryCategory: string;
  quantity: number;
};

type StockRow = ReceiptForStock & {
  pathKey: string;
  inboundTotal: number;
  outboundTotal: number;
  balance: number;
};

function pathKey(receipt: ReceiptForStock): string {
  const ids = [
    receipt.primaryCategoryId,
    receipt.secondaryCategoryId,
    receipt.tertiaryCategoryId,
    receipt.quaternaryCategoryId,
  ];
  if (ids.some((id) => id)) {
    return ids.join('|');
  }
  return `label:${[receipt.primaryCategory, receipt.secondaryCategory, receipt.tertiaryCategory, receipt.quaternaryCategory].join('|')}`;
}

function balanceDocId(pathKeyStr: string): string {
  const sanitized = pathKeyStr.replace(/\//g, '_');
  if (sanitized.length <= 1500) return sanitized;
  let hash = 0;
  for (let i = 0; i < pathKeyStr.length; i++) {
    hash = (hash * 31 + pathKeyStr.charCodeAt(i)) | 0;
  }
  return `k${Math.abs(hash).toString(36)}_${sanitized.slice(0, 400)}`;
}

function parseReceipt(data: Record<string, unknown>): ReceiptForStock | null {
  const primaryCategoryId = String(data.primaryCategoryId ?? '').trim();
  const primaryCategory = String(data.primaryCategory ?? '').trim() || '—';
  if (!primaryCategoryId && primaryCategory === '—') return null;

  const movementRaw = String(data.movementType ?? 'in');
  const movementType: MovementType = movementRaw === 'out' ? 'out' : 'in';
  const quantity =
    typeof data.quantity === 'number' && Number.isFinite(data.quantity)
      ? Math.max(0, Math.floor(data.quantity))
      : 0;
  if (quantity === 0) return null;

  return {
    movementType,
    primaryCategoryId,
    secondaryCategoryId: String(data.secondaryCategoryId ?? '').trim(),
    tertiaryCategoryId: String(data.tertiaryCategoryId ?? '').trim(),
    quaternaryCategoryId: String(data.quaternaryCategoryId ?? '').trim(),
    primaryCategory,
    secondaryCategory: String(data.secondaryCategory ?? '').trim(),
    tertiaryCategory: String(data.tertiaryCategory ?? '').trim(),
    quaternaryCategory: String(data.quaternaryCategory ?? '').trim(),
    quantity,
  };
}

function aggregate(receipts: ReceiptForStock[]): Map<string, StockRow> {
  const map = new Map<string, StockRow>();
  for (const receipt of receipts) {
    const key = pathKey(receipt);
    let row = map.get(key);
    if (!row) {
      row = {
        ...receipt,
        pathKey: key,
        inboundTotal: 0,
        outboundTotal: 0,
        balance: 0,
      };
      map.set(key, row);
    }
    if (receipt.movementType === 'out') {
      row.outboundTotal += receipt.quantity;
    } else {
      row.inboundTotal += receipt.quantity;
    }
    row.balance = row.inboundTotal - row.outboundTotal;
  }
  return map;
}

async function main() {
  const { getAdminDb } = await import('../src/lib/firebaseAdmin.ts');
  const { VALVE_MATERIAL_RECEIPTS_COLLECTION, VALVE_MATERIAL_STOCK_BALANCES_COLLECTION } =
    await import('../src/lib/valve/valveMaterialCategory.ts');

  const db = getAdminDb();
  const receiptSnap = await db.collection(VALVE_MATERIAL_RECEIPTS_COLLECTION).get();
  const receipts = receiptSnap.docs
    .map((d) => parseReceipt(d.data() as Record<string, unknown>))
    .filter((r): r is ReceiptForStock => r != null);

  const rows = aggregate(receipts);
  const col = db.collection(VALVE_MATERIAL_STOCK_BALANCES_COLLECTION);

  const existing = await col.get();
  const BATCH = 400;
  let deleted = 0;
  for (let i = 0; i < existing.docs.length; i += BATCH) {
    const batch = db.batch();
    for (const d of existing.docs.slice(i, i + BATCH)) {
      batch.delete(d.ref);
      deleted += 1;
    }
    await batch.commit();
  }

  let written = 0;
  const entries = [...rows.values()];
  for (let i = 0; i < entries.length; i += BATCH) {
    const batch = db.batch();
    for (const row of entries.slice(i, i + BATCH)) {
      const id = balanceDocId(row.pathKey);
      batch.set(col.doc(id), {
        pathKey: row.pathKey,
        primaryCategoryId: row.primaryCategoryId,
        secondaryCategoryId: row.secondaryCategoryId || null,
        tertiaryCategoryId: row.tertiaryCategoryId || null,
        quaternaryCategoryId: row.quaternaryCategoryId || null,
        primaryCategory: row.primaryCategory,
        secondaryCategory: row.secondaryCategory,
        tertiaryCategory: row.tertiaryCategory,
        quaternaryCategory: row.quaternaryCategory,
        inboundTotal: row.inboundTotal,
        outboundTotal: row.outboundTotal,
        balance: row.balance,
        updatedAt: FieldValue.serverTimestamp(),
      });
      written += 1;
    }
    await batch.commit();
  }

  console.log(
    `완료: 입출고 ${receiptSnap.size}건 → 재고 품목 ${written}건 집계 (기존 잔고 문서 ${deleted}건 삭제 후 재생성)`
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});