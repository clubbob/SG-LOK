/**
 * 밸브 자재 카테고리 시드(1·2·3차) — Admin SDK
 *
 *   npx tsx scripts/seedValveMaterialCategories.mts
 *
 * .env.local 의 FIREBASE_ADMIN_* 사용
 */

import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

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

const {
  mergeValveMaterialQuaternariesFromSeed,
  mergeValveMaterialTertiariesFromSeed,
  syncValveMaterialSecondariesToSeed,
  syncValveMaterialSecondarySortOrderFromSeed,
  upsertValveMaterialCategoriesFromSeed,
} = await import('../src/lib/valve/valveMaterialCategorySeed.ts');

async function main() {
  const result = await upsertValveMaterialCategoriesFromSeed();
  const secondarySync = await syncValveMaterialSecondariesToSeed();
  const sortSync = await syncValveMaterialSecondarySortOrderFromSeed();
  const tertiary = await mergeValveMaterialTertiariesFromSeed();
  const quaternary = await mergeValveMaterialQuaternariesFromSeed();
  const total = result.added + tertiary.added + quaternary.added;
  console.log(
    total > 0 || secondarySync.deactivated > 0 || sortSync.updated > 0
      ? `완료: 추가 ${total}건 (upsert ${result.added}, 3차 ${tertiary.added}, 4차 ${quaternary.added}), 2차 비활성화 ${secondarySync.deactivated}건, 2차 정렬 ${sortSync.updated}건`
      : '완료: 변경 없음(이미 시드와 동일).'
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});