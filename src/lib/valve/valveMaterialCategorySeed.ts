import {
  FieldValue,
  type CollectionReference,
  type DocumentReference,
  type QuerySnapshot,
} from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import {
  VALVE_SET_SCREW_SECONDARY_DB_LABEL,
  VALVE_SET_SCREW_SECONDARY_LEGACY_DB_LABEL,
} from '@/lib/valve/valveAssemblySpec';
import { VALVE_MATERIAL_CATEGORIES_COLLECTION, type ValveMaterialCategory } from '@/lib/valve/valveMaterialCategory';
import {
  findSharedMirrorSecondaryCategory,
  isBallValveSharedPrimaryProduct,
  isSharedBallValveTertiaryMirrorSecondary,
  peerBallValvePrimaryLabel,
  sharedBallValveSecondaryPairsForMirror,
} from '@/lib/valve/valveMaterialBallValveShared';
import {
  VALVE_CATEGORY_SEED_PRIMARIES,
  VALVE_CATEGORY_SEED_QUATERNARIES_BY_PATH,
  VALVE_CATEGORY_SEED_SECONDARIES_BY_PRIMARY,
  VALVE_CATEGORY_SEED_TERTIARIES_BY_PATH,
  valveCategoryPathKey,
} from '@/lib/valve/valveMaterialCategorySeedData';

/** «04 Lok»처럼 Key 없는 3차 (키 바디 전용) */
function isPlainLokWithoutKeyLabel(label: string): boolean {
  return /^\d{2} Lok$/.test(label.trim());
}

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
  const secondaryRefByPathKey = new Map<string, DocumentReference>();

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
    if (primaryLabel && label) {
      const pathKey = valveCategoryPathKey(primaryLabel, label);
      existingKeys.add(pathKey);
      secondaryRefByPathKey.set(pathKey, doc.ref);
    }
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
      if (secLabel === VALVE_SET_SCREW_SECONDARY_DB_LABEL) {
        const legacyKey = valveCategoryPathKey(primaryLabel, VALVE_SET_SCREW_SECONDARY_LEGACY_DB_LABEL);
        const legacyRef = secondaryRefByPathKey.get(legacyKey);
        if (legacyRef) {
          await legacyRef.update({
            label: VALVE_SET_SCREW_SECONDARY_DB_LABEL,
            sortOrder: sort,
            updatedAt: FieldValue.serverTimestamp(),
          });
          existingKeys.delete(legacyKey);
          existingKeys.add(pathKey);
          secondaryRefByPathKey.delete(legacyKey);
          secondaryRefByPathKey.set(pathKey, legacyRef);
          sort += 1;
          continue;
        }
      }
      await col.add({
        level: 2,
        label: secLabel,
        parentId: primaryId,
        sortOrder: sort,
        active: true,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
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

/**
 * Key Body 3차 — 시드는 Lok Key 만. 기존 «NN Lok» 항목은 비활성(목록·선택에서 제외).
 */
export async function syncValveMaterialKeyBodyTertiariesToSeed(): Promise<{ deactivated: number }> {
  const db = getAdminDb();
  const col = db.collection(VALVE_MATERIAL_CATEGORIES_COLLECTION);
  const snap = await col.get();

  const primaryById = new Map<string, string>();
  let keyBodyParentId: string | null = null;

  for (const doc of snap.docs) {
    const data = doc.data();
    const label = String(data.label ?? '').trim();
    if (!label || parseCategoryLevel(data.level) !== 1) continue;
    primaryById.set(doc.id, label);
  }

  for (const doc of snap.docs) {
    const data = doc.data();
    if (parseCategoryLevel(data.level) !== 2 || data.active === false) continue;
    const parentId = typeof data.parentId === 'string' ? data.parentId : null;
    const label = String(data.label ?? '').trim();
    if (!parentId || label !== 'Key Body') continue;
    const primaryLabel = primaryById.get(parentId);
    if (primaryLabel === 'Key Ball Valve') {
      keyBodyParentId = doc.id;
    }
  }

  if (!keyBodyParentId) return { deactivated: 0 };

  let deactivated = 0;
  for (const doc of snap.docs) {
    const data = doc.data();
    if (parseCategoryLevel(data.level) !== 3 || data.active === false) continue;
    const parentId = typeof data.parentId === 'string' ? data.parentId : null;
    if (parentId !== keyBodyParentId) continue;
    const label = String(data.label ?? '').trim();
    if (!isPlainLokWithoutKeyLabel(label)) continue;
    await doc.ref.update({ active: false, updatedAt: FieldValue.serverTimestamp() });
    deactivated += 1;
  }

  return { deactivated };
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
    let index = (allowed as readonly string[]).indexOf(label);
    if (index < 0 && label === VALVE_SET_SCREW_SECONDARY_LEGACY_DB_LABEL) {
      index = (allowed as readonly string[]).indexOf(VALVE_SET_SCREW_SECONDARY_DB_LABEL);
    }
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

function valveCategoriesFromSnapshot(snap: QuerySnapshot): ValveMaterialCategory[] {
  return snap.docs.map((doc) => {
    const data = doc.data();
    const levelRaw = data.level;
    const level =
      levelRaw === 2 || levelRaw === 3 || levelRaw === 4 ? (levelRaw as 2 | 3 | 4) : (1 as const);
    return {
      id: doc.id,
      level,
      label: String(data.label ?? '').trim(),
      parentId: typeof data.parentId === 'string' && data.parentId.trim() ? data.parentId.trim() : null,
      sortOrder:
        typeof data.sortOrder === 'number' && Number.isFinite(data.sortOrder) ? data.sortOrder : 0,
      active: data.active !== false,
    };
  });
}

/** Hex·Key 볼밸브 — 인써트·볼·스탬·무두볼트 3차 사양을 양쪽에 맞춤 */
export async function syncMirroredSharedBallValveTertiaries(): Promise<{ added: number }> {
  const db = getAdminDb();
  const col = db.collection(VALVE_MATERIAL_CATEGORIES_COLLECTION);
  const snap = await col.get();
  const items = valveCategoriesFromSnapshot(snap);

  const hexId = items.find((c) => c.level === 1 && c.label === 'Hex Ball Valve' && c.active)?.id;
  const keyId = items.find((c) => c.level === 1 && c.label === 'Key Ball Valve' && c.active)?.id;
  if (!hexId || !keyId) return { added: 0 };

  const activeTertiaries = (parentId: string) =>
    items.filter((c) => c.level === 3 && c.parentId === parentId && c.active);

  let added = 0;

  const mirror = async (fromParentId: string, toParentId: string) => {
    const existing = new Set(activeTertiaries(toParentId).map((t) => t.label.trim()));
    for (const t of activeTertiaries(fromParentId)) {
      const label = t.label.trim();
      if (!label || existing.has(label)) continue;
      await col.add({
        level: 3,
        label,
        parentId: toParentId,
        sortOrder: t.sortOrder,
        active: true,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      existing.add(label);
      added += 1;
    }
  };

  for (const { hexParentId, keyParentId } of sharedBallValveSecondaryPairsForMirror(
    items,
    hexId,
    keyId
  )) {
    await mirror(hexParentId, keyParentId);
    await mirror(keyParentId, hexParentId);
  }

  return { added };
}

/** @deprecated syncMirroredSharedBallValveTertiaries 사용 */
export async function syncMirroredSetScrewTertiariesBetweenBallValves(): Promise<{ added: number }> {
  return syncMirroredSharedBallValveTertiaries();
}

/** 인써트·볼·스탬·Set Screw 아래 3차 등록 시 상대 제품에도 동일 라벨 생성 */
export async function mirrorSharedBallValveTertiaryAfterCreate(
  col: CollectionReference,
  parentSecondaryId: string,
  tertiaryLabel: string,
  sortOrder: number
): Promise<void> {
  const label = tertiaryLabel.trim();
  if (!label) return;

  const parentSnap = await col.doc(parentSecondaryId).get();
  if (!parentSnap.exists) return;
  const parentData = parentSnap.data() as Record<string, unknown>;
  if (parseCategoryLevel(parentData.level) !== 2) return;
  const secondaryLabel = String(parentData.label ?? '').trim();
  if (!isSharedBallValveTertiaryMirrorSecondary(secondaryLabel)) return;

  const primaryId = typeof parentData.parentId === 'string' ? parentData.parentId : '';
  if (!primaryId) return;
  const primarySnap = await col.doc(primaryId).get();
  if (!primarySnap.exists) return;
  const primaryLabel = String(primarySnap.data()?.label ?? '').trim();
  if (!isBallValveSharedPrimaryProduct(primaryLabel)) return;

  const peerLabel = peerBallValvePrimaryLabel(primaryLabel);
  if (!peerLabel) return;

  const allSnap = await col.get();
  const items = valveCategoriesFromSnapshot(allSnap);
  const peerPrimaryId = items.find((c) => c.level === 1 && c.label === peerLabel && c.active)?.id;
  if (!peerPrimaryId) return;
  const peerSecondary = findSharedMirrorSecondaryCategory(items, peerPrimaryId, secondaryLabel);
  if (!peerSecondary?.id) return;

  const already = items.some(
    (c) => c.level === 3 && c.parentId === peerSecondary.id && c.active && c.label.trim() === label
  );
  if (already) return;

  await col.add({
    level: 3,
    label,
    parentId: peerSecondary.id,
    sortOrder,
    active: true,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
}

/** @deprecated mirrorSharedBallValveTertiaryAfterCreate 사용 */
export async function mirrorSetScrewTertiaryAfterCreate(
  col: CollectionReference,
  parentSecondaryId: string,
  tertiaryLabel: string,
  sortOrder: number
): Promise<void> {
  return mirrorSharedBallValveTertiaryAfterCreate(col, parentSecondaryId, tertiaryLabel, sortOrder);
}