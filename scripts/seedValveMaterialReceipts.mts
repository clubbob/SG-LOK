/**
 * 자재입출고 일괄 등록 — 카테고리 경로(리프)마다 수량 100, 입고일 오늘
 *
 *   npx tsx scripts/seedValveMaterialReceipts.mts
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

import { valveMaterialPrimarySkipsSecondary } from '../src/lib/valve/valveMaterialCategorySeedData.ts';

type Cat = {
  id: string;
  level: number;
  label: string;
  parentId: string | null;
  sortOrder: number;
  active: boolean;
};

function todayDateInputValue(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function childrenOf(parentId: string, level: number, all: Cat[]): Cat[] {
  return all
    .filter((c) => c.level === level && c.parentId === parentId && c.active)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label));
}

function collectLeafPaths(l1: Cat, all: Cat[]): Cat[][] {
  if (valveMaterialPrimarySkipsSecondary(l1.label)) {
    return [[l1]];
  }

  const paths: Cat[][] = [];
  const l2List = childrenOf(l1.id, 2, all);

  const walk = (node: Cat, ancestors: Cat[]) => {
    const path = [...ancestors, node];
    const nextLevel = node.level + 1;
    const kids = childrenOf(node.id, nextLevel, all);
    if (kids.length === 0) {
      paths.push(path);
      return;
    }
    for (const kid of kids) walk(kid, path);
  };

  if (l2List.length === 0) {
    paths.push([l1]);
    return paths;
  }

  for (const l2 of l2List) {
    walk(l2, [l1]);
  }
  return paths;
}

function pathToReceipt(path: Cat[], receivedOn: string) {
  const pick = (level: number) => path.find((c) => c.level === level);
  const l1 = pick(1)!;
  const l2 = pick(2);
  const l3 = pick(3);
  const l4 = pick(4);
  return {
    movementType: 'in',
    primaryCategoryId: l1.id,
    secondaryCategoryId: l2?.id ?? null,
    tertiaryCategoryId: l3?.id ?? null,
    quaternaryCategoryId: l4?.id ?? null,
    primaryCategory: l1.label,
    secondaryCategory: l2?.label ?? '',
    tertiaryCategory: l3?.label ?? '',
    quaternaryCategory: l4?.label ?? '',
    receivedOn,
    quantity: 100,
    memo: '',
    createdAt: FieldValue.serverTimestamp(),
    createdBy: 'seed-script',
  };
}

async function main() {
  const { getAdminDb } = await import('../src/lib/firebaseAdmin.ts');
  const { VALVE_MATERIAL_RECEIPTS_COLLECTION } = await import(
    '../src/lib/valve/valveMaterialCategory.ts'
  );

  const db = getAdminDb();
  const catSnap = await db.collection('valveMaterialCategories').get();
  const all: Cat[] = catSnap.docs
    .map((d) => {
      const data = d.data();
      const level = data.level === 2 || data.level === 3 || data.level === 4 ? data.level : 1;
      return {
        id: d.id,
        level,
        label: String(data.label ?? '').trim(),
        parentId: typeof data.parentId === 'string' ? data.parentId : null,
        sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
        active: data.active !== false,
      };
    })
    .filter((c) => c.label);

  const l1List = all.filter((c) => c.level === 1 && c.active).sort((a, b) => a.sortOrder - b.sortOrder);

  const receivedOn = todayDateInputValue();
  const payloads: ReturnType<typeof pathToReceipt>[] = [];

  for (const l1 of l1List) {
    for (const path of collectLeafPaths(l1, all)) {
      payloads.push(pathToReceipt(path, receivedOn));
    }
  }

  const col = db.collection(VALVE_MATERIAL_RECEIPTS_COLLECTION);
  const BATCH = 400;
  let written = 0;

  for (let i = 0; i < payloads.length; i += BATCH) {
    const batch = db.batch();
    for (const p of payloads.slice(i, i + BATCH)) {
      batch.set(col.doc(), p);
    }
    await batch.commit();
    written += Math.min(BATCH, payloads.length - i);
  }

  console.log(`완료: 자재 ${payloads.length}종 × 수량 100 → 입고 ${written}건 등록 (입고일 ${receivedOn})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});