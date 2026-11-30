import { FieldValue, type CollectionReference } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { VALVE_MATERIAL_CATEGORIES_COLLECTION } from '@/lib/valve/valveMaterialCategory';
import {
  VALVE_CATEGORY_SEED_PRIMARIES,
  VALVE_CATEGORY_SEED_QUATERNARIES_BY_PATH,
  VALVE_CATEGORY_SEED_SECONDARIES_BY_PRIMARY,
  VALVE_CATEGORY_SEED_TERTIARIES_BY_PATH,
  valveCategoryPathKey,
} from '@/lib/valve/valveMaterialCategorySeedData';

function parseCategoryLevel(raw: unknown): 1 | 2 | 3 | 4 {
  if (raw === 2 || raw === 3 || raw === 4) return raw;
  return 1;
}

export async function buildTertiaryPathToId(col: CollectionReference): Promise<Map<string, string>> {
  const snap = await col.get();
  const primaryById = new Map<string, string>();
  const secondaryById = new Map<string, { primaryLabel: string; label: string }>();

  for (const doc of snap.docs) {
    const data = doc.data();
    const label = String(data.label ?? '').trim();
    if (!label || parseCategoryLevel(data.level) !== 1) continue;
    primaryById.set(doc.id, label);
  }

  for (const doc of snap.docs) {
    const data = doc.data();
    if (parseCategoryLevel(data.level) !== 2) continue;
    const label = String(data.label ?? '').trim();
    const parentId = typeof data.parentId === 'string' ? data.parentId : null;
    if (!label || !parentId) continue;
    const primaryLabel = primaryById.get(parentId);
    if (primaryLabel) secondaryById.set(doc.id, { primaryLabel, label });
  }

  const tertiaryPathToId = new Map<string, string>();
  for (const doc of snap.docs) {
    const data = doc.data();
    if (parseCategoryLevel(data.level) !== 3) continue;
    const label = String(data.label ?? '').trim();
    const parentId = typeof data.parentId === 'string' ? data.parentId : null;
    if (!label || !parentId) continue;
    const sec = secondaryById.get(parentId);
    if (sec) {
      tertiaryPathToId.set(`${valveCategoryPathKey(sec.primaryLabel, sec.label)}|${label}`, doc.id);
    }
  }
  return tertiaryPathToId;
}

export async function seedValveMaterialCategories(force: boolean): Promise<{ created: number; skipped: boolean }> {
  const db = getAdminDb();
  const col = db.collection(VALVE_MATERIAL_CATEGORIES_COLLECTION);

  const existing = await col.limit(1).get();
  if (!force && !existing.empty) {
    return { created: 0, skipped: true };
  }

  if (force) {
    const all = await col.get();
    const BATCH = 400;
    for (let i = 0; i < all.docs.length; i += BATCH) {
      const batch = db.batch();
      all.docs.slice(i, i + BATCH).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }

  let created = 0;
  const primaryIds = new Map<string, string>();
  const secondaryPathToId = new Map<string, string>();

  let primarySort = 0;
  for (const label of VALVE_CATEGORY_SEED_PRIMARIES) {
    const ref = await col.add({
      level: 1,
      label,
      parentId: null,
      sortOrder: primarySort++,
      active: true,
      createdAt: FieldValue.serverTimestamp(),
    });
    primaryIds.set(label, ref.id);
    created += 1;
  }

  for (const [primaryLabel, secondaries] of Object.entries(VALVE_CATEGORY_SEED_SECONDARIES_BY_PRIMARY)) {
    const parentId = primaryIds.get(primaryLabel);
    if (!parentId) continue;
    let secondarySort = 0;
    for (const secLabel of secondaries) {
      const ref = await col.add({
        level: 2,
        label: secLabel,
        parentId,
        sortOrder: secondarySort++,
        active: true,
        createdAt: FieldValue.serverTimestamp(),
      });
      secondaryPathToId.set(valveCategoryPathKey(primaryLabel, secLabel), ref.id);
      created += 1;
    }
  }

  for (const [pathKey, tertiaries] of Object.entries(VALVE_CATEGORY_SEED_TERTIARIES_BY_PATH)) {
    const parentId = secondaryPathToId.get(pathKey);
    if (!parentId) continue;
    let tertiarySort = 0;
    for (const tLabel of tertiaries) {
      await col.add({
        level: 3,
        label: tLabel,
        parentId,
        sortOrder: tertiarySort++,
        active: true,
        createdAt: FieldValue.serverTimestamp(),
      });
      created += 1;
    }
  }

  return { created, skipped: false };
}

/** 기존 DB 유지 — 시드에 정의된 2차만 부족분 추가 (Ball 등) */
export async function mergeValveMaterialSecondariesFromSeed(): Promise<{ added: number }> {
  const db = getAdminDb();
  const col = db.collection(VALVE_MATERIAL_CATEGORIES_COLLECTION);
  const snap = await col.get();

  const primaryById = new Map<string, string>();
  const existingKeys = new Set<string>();

  for (const doc of snap.docs) {
    const data = doc.data();
    if (parseCategoryLevel(data.level) !== 1 || data.active === false) continue;
    const label = String(data.label ?? '').trim();
    if (label) primaryById.set(doc.id, label);
  }

  for (const doc of snap.docs) {
    const data = doc.data();
    if (parseCategoryLevel(data.level) !== 2 || data.active === false) continue;
    const parentId = typeof data.parentId === 'string' ? data.parentId : null;
    const label = String(data.label ?? '').trim();
    const primaryLabel = parentId ? primaryById.get(parentId) : '';
    if (primaryLabel && label) existingKeys.add(valveCategoryPathKey(primaryLabel, label));
  }

  let added = 0;
  for (const [primaryLabel, secondaries] of Object.entries(VALVE_CATEGORY_SEED_SECONDARIES_BY_PRIMARY)) {
    const primaryId = [...primaryById.entries()].find(([, lbl]) => lbl === primaryLabel)?.[0];
    if (!primaryId) continue;
    let sort = 0;
    for (const secLabel of secondaries) {
      const pathKey = valveCategoryPathKey(primaryLabel, secLabel);
      if (existingKeys.has(pathKey)) {
        sort += 1;
        continue;
      }
      await col.add({
        level: 2,
        label: secLabel,
        parentId: primaryId,
        sortOrder: sort,
        active: true,
        createdAt: FieldValue.serverTimestamp(),
      });
      existingKeys.add(pathKey);
      added += 1;
      sort += 1;
    }
  }

  return { added };
}

/** 기존 DB 유지 — 시드에 정의된 3차만 부족분 추가 */
export async function mergeValveMaterialTertiariesFromSeed(): Promise<{ added: number }> {
  const db = getAdminDb();
  const col = db.collection(VALVE_MATERIAL_CATEGORIES_COLLECTION);
  const snap = await col.get();

  const primaryById = new Map<string, string>();
  const secondaryPathToId = new Map<string, string>();
  const tertiaryKeys = new Set<string>();

  for (const doc of snap.docs) {
    const data = doc.data();
    const label = String(data.label ?? '').trim();
    if (!label || parseCategoryLevel(data.level) !== 1) continue;
    primaryById.set(doc.id, label);
  }

  for (const doc of snap.docs) {
    const data = doc.data();
    if (parseCategoryLevel(data.level) !== 2) continue;
    const label = String(data.label ?? '').trim();
    const parentId = typeof data.parentId === 'string' ? data.parentId : null;
    if (!label || !parentId) continue;
    const primaryLabel = primaryById.get(parentId);
    if (primaryLabel) {
      secondaryPathToId.set(valveCategoryPathKey(primaryLabel, label), doc.id);
    }
  }

  for (const doc of snap.docs) {
    const data = doc.data();
    if (parseCategoryLevel(data.level) !== 3) continue;
    const label = String(data.label ?? '').trim();
    const parentId = typeof data.parentId === 'string' ? data.parentId : null;
    if (label && parentId) tertiaryKeys.add(`${parentId}|${label}`);
  }

  let added = 0;
  for (const [pathKey, tertiaries] of Object.entries(VALVE_CATEGORY_SEED_TERTIARIES_BY_PATH)) {
    const parentId = secondaryPathToId.get(pathKey);
    if (!parentId) continue;
    let sortBase = 0;
    for (const tLabel of tertiaries) {
      const key = `${parentId}|${tLabel}`;
      if (tertiaryKeys.has(key)) continue;
      await col.add({
        level: 3,
        label: tLabel,
        parentId,
        sortOrder: sortBase++,
        active: true,
        createdAt: FieldValue.serverTimestamp(),
      });
      tertiaryKeys.add(key);
      added += 1;
    }
  }

  return { added };
}

/** 2차: 시드에 없는 항목은 비활성화(목록에서 숨김) */
export async function syncValveMaterialSecondariesToSeed(): Promise<{ deactivated: number }> {
  const db = getAdminDb();
  const col = db.collection(VALVE_MATERIAL_CATEGORIES_COLLECTION);
  const snap = await col.get();

  const primaryById = new Map<string, string>();
  for (const doc of snap.docs) {
    const data = doc.data();
    if (parseCategoryLevel(data.level) !== 1) continue;
    const label = String(data.label ?? '').trim();
    if (label) primaryById.set(doc.id, label);
  }

  let deactivated = 0;
  for (const doc of snap.docs) {
    const data = doc.data();
    if (parseCategoryLevel(data.level) !== 2) continue;
    if (data.active === false) continue;
    const parentId = typeof data.parentId === 'string' ? data.parentId : null;
    if (!parentId) continue;
    const primaryLabel = primaryById.get(parentId);
    if (!primaryLabel) continue;
    const allowed = VALVE_CATEGORY_SEED_SECONDARIES_BY_PRIMARY[primaryLabel];
    if (!allowed) continue;
    const label = String(data.label ?? '').trim();
    if (!label || (allowed as readonly string[]).includes(label)) continue;
    await doc.ref.update({ active: false, updatedAt: FieldValue.serverTimestamp() });
    deactivated += 1;
  }

  return { deactivated };
}

/** 2차 sortOrder 를 시드 배열 순서와 맞춤 */
export async function syncValveMaterialSecondarySortOrderFromSeed(): Promise<{ updated: number }> {
  const db = getAdminDb();
  const col = db.collection(VALVE_MATERIAL_CATEGORIES_COLLECTION);
  const snap = await col.get();

  const primaryById = new Map<string, string>();
  for (const doc of snap.docs) {
    const data = doc.data();
    if (parseCategoryLevel(data.level) !== 1) continue;
    const label = String(data.label ?? '').trim();
    if (label) primaryById.set(doc.id, label);
  }

  let updated = 0;
  for (const doc of snap.docs) {
    const data = doc.data();
    if (parseCategoryLevel(data.level) !== 2) continue;
    if (data.active === false) continue;
    const parentId = typeof data.parentId === 'string' ? data.parentId : null;
    const label = String(data.label ?? '').trim();
    if (!parentId || !label) continue;
    const primaryLabel = primaryById.get(parentId);
    if (!primaryLabel) continue;
    const allowed = VALVE_CATEGORY_SEED_SECONDARIES_BY_PRIMARY[primaryLabel];
    if (!allowed) continue;
    const index = (allowed as readonly string[]).indexOf(label);
    if (index < 0) continue;
    if (data.sortOrder === index) continue;
    await doc.ref.update({
      sortOrder: index,
      updatedAt: FieldValue.serverTimestamp(),
    });
    updated += 1;
  }

  return { updated };
}

/** 기존 DB 유지 — 시드에 정의된 4차만 부족분 추가 */
export async function mergeValveMaterialQuaternariesFromSeed(): Promise<{ added: number }> {
  const db = getAdminDb();
  const col = db.collection(VALVE_MATERIAL_CATEGORIES_COLLECTION);
  const tertiaryPathToId = await buildTertiaryPathToId(col);

  const existing = new Set<string>();
  const snap = await col.get();
  for (const doc of snap.docs) {
    const data = doc.data();
    if (parseCategoryLevel(data.level) !== 4) continue;
    const label = String(data.label ?? '').trim();
    const parentId = typeof data.parentId === 'string' ? data.parentId : null;
    if (label && parentId) existing.add(`${parentId}|${label}`);
  }

  let added = 0;
  for (const [pathKey, labels] of Object.entries(VALVE_CATEGORY_SEED_QUATERNARIES_BY_PATH)) {
    const parentId = tertiaryPathToId.get(pathKey);
    if (!parentId) continue;
    let sort = 0;
    for (const qLabel of labels) {
      const key = `${parentId}|${qLabel}`;
      if (existing.has(key)) {
        sort += 1;
        continue;
      }
      await col.add({
        level: 4,
        label: qLabel,
        parentId,
        sortOrder: sort,
        active: true,
        createdAt: FieldValue.serverTimestamp(),
      });
      existing.add(key);
      added += 1;
      sort += 1;
    }
  }

  return { added };
}

function categoryDocKey(level: number, parentId: string | null, label: string): string {
  return `${level}|${parentId ?? ''}|${label}`;
}

/** 기존 데이터 유지 · 시드에 있는 1·2·3차 중 없는 것만 추가 */
export async function upsertValveMaterialCategoriesFromSeed(): Promise<{ added: number }> {
  const db = getAdminDb();
  const col = db.collection(VALVE_MATERIAL_CATEGORIES_COLLECTION);
  const snap = await col.get();

  const existingKeys = new Set<string>();
  const primaryByLabel = new Map<string, string>();
  const secondaryPathToId = new Map<string, string>();

  for (const doc of snap.docs) {
    const data = doc.data();
    const label = String(data.label ?? '').trim();
    if (!label) continue;
    const level = parseCategoryLevel(data.level);
    const parentId = typeof data.parentId === 'string' ? data.parentId : null;
    existingKeys.add(categoryDocKey(level, parentId, label));

    if (level === 1) {
      primaryByLabel.set(label, doc.id);
    } else if (level === 2 && parentId) {
      const primaryEntry = [...primaryByLabel.entries()].find(([, id]) => id === parentId);
      if (primaryEntry) {
        secondaryPathToId.set(valveCategoryPathKey(primaryEntry[0], label), doc.id);
      }
    }
  }

  // level 2 매핑 재구성 (1차 라벨 → id 확정 후)
  for (const doc of snap.docs) {
    const data = doc.data();
    if (data.level !== 2) continue;
    const label = String(data.label ?? '').trim();
    const parentId = typeof data.parentId === 'string' ? data.parentId : null;
    if (!label || !parentId) continue;
    const primaryLabel = [...primaryByLabel.entries()].find(([, id]) => id === parentId)?.[0];
    if (primaryLabel) {
      secondaryPathToId.set(valveCategoryPathKey(primaryLabel, label), doc.id);
    }
  }

  let added = 0;

  for (const label of VALVE_CATEGORY_SEED_PRIMARIES) {
    let primaryId = primaryByLabel.get(label);
    if (!primaryId) {
      const key = categoryDocKey(1, null, label);
      if (!existingKeys.has(key)) {
        const ref = await col.add({
          level: 1,
          label,
          parentId: null,
          sortOrder: added,
          active: true,
          createdAt: FieldValue.serverTimestamp(),
        });
        primaryId = ref.id;
        primaryByLabel.set(label, primaryId);
        existingKeys.add(key);
        added += 1;
      }
    }
  }

  for (const [primaryLabel, secondaries] of Object.entries(VALVE_CATEGORY_SEED_SECONDARIES_BY_PRIMARY)) {
    const parentId = primaryByLabel.get(primaryLabel);
    if (!parentId) continue;
    let secondarySort = 0;
    for (const secLabel of secondaries) {
      const pathKey = valveCategoryPathKey(primaryLabel, secLabel);
      let secId = secondaryPathToId.get(pathKey);
      if (!secId) {
        const key = categoryDocKey(2, parentId, secLabel);
        if (!existingKeys.has(key)) {
          const ref = await col.add({
            level: 2,
            label: secLabel,
            parentId,
            sortOrder: secondarySort,
            active: true,
            createdAt: FieldValue.serverTimestamp(),
          });
          secId = ref.id;
          secondaryPathToId.set(pathKey, secId);
          existingKeys.add(key);
          added += 1;
        }
      }
      secondarySort += 1;
    }
  }

  for (const [pathKey, tertiaries] of Object.entries(VALVE_CATEGORY_SEED_TERTIARIES_BY_PATH)) {
    const parentId = secondaryPathToId.get(pathKey);
    if (!parentId) continue;
    let tertiarySort = 0;
    for (const tLabel of tertiaries) {
      const key = categoryDocKey(3, parentId, tLabel);
      if (!existingKeys.has(key)) {
        await col.add({
          level: 3,
          label: tLabel,
          parentId,
          sortOrder: tertiarySort,
          active: true,
          createdAt: FieldValue.serverTimestamp(),
        });
        existingKeys.add(key);
        added += 1;
      }
      tertiarySort += 1;
    }
  }

  const tertiaryPathToId = await buildTertiaryPathToId(col);
  for (const [pathKey, labels] of Object.entries(VALVE_CATEGORY_SEED_QUATERNARIES_BY_PATH)) {
    const parentId = tertiaryPathToId.get(pathKey);
    if (!parentId) continue;
    let sort = 0;
    for (const qLabel of labels) {
      const key = categoryDocKey(4, parentId, qLabel);
      if (!existingKeys.has(key)) {
        await col.add({
          level: 4,
          label: qLabel,
          parentId,
          sortOrder: sort,
          active: true,
          createdAt: FieldValue.serverTimestamp(),
        });
        existingKeys.add(key);
        added += 1;
      }
      sort += 1;
    }
  }

  return { added };
}