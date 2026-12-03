import { FieldValue } from 'firebase-admin/firestore';
import { NextRequest, NextResponse } from 'next/server';
import { verifyApiAdmin } from '@/lib/auth/verifyApiIdToken';
import { getAdminDb } from '@/lib/firebaseAdmin';
import {
  VALVE_MATERIAL_CATEGORIES_COLLECTION,
  type ValveMaterialCategoryLevel,
} from '@/lib/valve/valveMaterialCategory';
import { VALVE_CATEGORY_DEFAULT_SECONDARIES_FOR_NEW_PRIMARY } from '@/lib/valve/valveMaterialCategorySeedData';
import { mirrorSharedBallValveTertiaryAfterCreate } from '@/lib/valve/valveMaterialCategorySeed';

export const dynamic = 'force-dynamic';

function categoryFromDoc(id: string, data: Record<string, unknown>) {
  const levelRaw = data.level;
  const level: ValveMaterialCategoryLevel =
    levelRaw === 2 || levelRaw === 3 || levelRaw === 4 ? levelRaw : 1;
  return {
    id,
    level,
    label: String(data.label ?? '').trim(),
    parentId: typeof data.parentId === 'string' && data.parentId.trim() ? data.parentId.trim() : null,
    sortOrder: typeof data.sortOrder === 'number' && Number.isFinite(data.sortOrder) ? data.sortOrder : 0,
    active: data.active !== false,
    noComposition: data.noComposition === true,
  };
}

function parseSortOrder(body: Record<string, unknown>): number {
  const sortOrderRaw = body.sortOrder;
  const sortOrder =
    typeof sortOrderRaw === 'number' && Number.isFinite(sortOrderRaw)
      ? sortOrderRaw
      : typeof sortOrderRaw === 'string'
        ? Number.parseInt(sortOrderRaw, 10)
        : 0;
  return Number.isFinite(sortOrder) ? sortOrder : 0;
}

export async function GET(request: NextRequest) {
  const admin = await verifyApiAdmin(request);
  if (!admin) {
    return NextResponse.json({ message: '관리자 권한이 필요합니다.' }, { status: 403 });
  }

  try {
    const snap = await getAdminDb().collection(VALVE_MATERIAL_CATEGORIES_COLLECTION).get();
    const items = snap.docs.map((docSnap) =>
      categoryFromDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
    );
    return NextResponse.json({ items });
  } catch (e) {
    console.error('카테고리 목록 조회 오류:', e);
    return NextResponse.json({ message: '카테고리 목록을 불러오지 못했습니다.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const admin = await verifyApiAdmin(request);
  if (!admin) {
    return NextResponse.json({ message: '관리자 권한이 필요합니다.' }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ message: '요청 본문이 올바르지 않습니다.' }, { status: 400 });
  }

  const label = typeof body.label === 'string' ? body.label.trim() : '';
  if (!label) {
    return NextResponse.json({ message: '카테고리 이름을 입력해 주세요.' }, { status: 400 });
  }

  const parentIdRaw = body.parentId;
  const parentId =
    parentIdRaw === null || parentIdRaw === undefined || parentIdRaw === ''
      ? null
      : typeof parentIdRaw === 'string' && parentIdRaw.trim()
        ? parentIdRaw.trim()
        : null;

  const db = getAdminDb();
  const col = db.collection(VALVE_MATERIAL_CATEGORIES_COLLECTION);

  if (parentId === null) {
    const noComposition = body.noComposition === true;
    const sortOrder = parseSortOrder(body);
    try {
      const docRef = await col.add({
        level: 1,
        label,
        parentId: null,
        sortOrder,
        active: true,
        noComposition,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      if (!noComposition) {
        let secondarySort = 0;
        for (const secLabel of VALVE_CATEGORY_DEFAULT_SECONDARIES_FOR_NEW_PRIMARY) {
          await col.add({
            level: 2,
            label: secLabel,
            parentId: docRef.id,
            sortOrder: secondarySort,
            active: true,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
          secondarySort += 10;
        }
      }
      return NextResponse.json({
        id: docRef.id,
        level: 1,
        label,
        parentId: null,
        message: noComposition
          ? '1차 제품을 등록했습니다.'
          : '1차 제품과 기본 구성(바디·인써트·볼·스탬·핸들)을 등록했습니다.',
      });
    } catch (e) {
      console.error('1차 제품 등록 오류:', e);
      return NextResponse.json({ message: '1차 제품 등록에 실패했습니다.' }, { status: 500 });
    }
  }

  const parentSnap = await col.doc(parentId).get();
  if (!parentSnap.exists) {
    return NextResponse.json({ message: '상위 카테고리를 찾을 수 없습니다.' }, { status: 400 });
  }
  const parentLevel = parentSnap.data()?.level;
  let level: ValveMaterialCategoryLevel = 1;
  if (parentLevel === 1) level = 2;
  else if (parentLevel === 2) level = 3;
  else if (parentLevel === 3) level = 4;
  else {
    return NextResponse.json({ message: '상위 카테고리가 올바르지 않습니다.' }, { status: 400 });
  }

  const sortOrder = parseSortOrder(body);

  try {
    const docRef = await col.add({
      level,
      label,
      parentId,
      sortOrder,
      active: true,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    if (level === 3 && parentId) {
      await mirrorSharedBallValveTertiaryAfterCreate(col, parentId, label, sortOrder);
    }
    return NextResponse.json({ id: docRef.id, level, label, parentId });
  } catch (e) {
    console.error('카테고리 등록 오류:', e);
    return NextResponse.json({ message: '카테고리 등록에 실패했습니다.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const admin = await verifyApiAdmin(request);
  if (!admin) {
    return NextResponse.json({ message: '관리자 권한이 필요합니다.' }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ message: '요청 본문이 올바르지 않습니다.' }, { status: 400 });
  }

  const id = typeof body.id === 'string' ? body.id.trim() : '';
  if (!id) {
    return NextResponse.json({ message: 'id가 필요합니다.' }, { status: 400 });
  }

  const updates: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
  if (typeof body.label === 'string' && body.label.trim()) {
    updates.label = body.label.trim();
  }
  if (typeof body.sortOrder === 'number' && Number.isFinite(body.sortOrder)) {
    updates.sortOrder = body.sortOrder;
  }
  if (body.active === false) {
    updates.active = false;
  } else if (body.active === true) {
    updates.active = true;
  }
  if (body.noComposition === false) {
    updates.noComposition = false;
  } else if (body.noComposition === true) {
    updates.noComposition = true;
  }

  const bootstrapComposition = body.bootstrapComposition === true;

  if (Object.keys(updates).length <= 1 && !bootstrapComposition) {
    return NextResponse.json({ message: '변경할 항목이 없습니다.' }, { status: 400 });
  }

  try {
    const ref = getAdminDb().collection(VALVE_MATERIAL_CATEGORIES_COLLECTION).doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ message: '카테고리를 찾을 수 없습니다.' }, { status: 404 });
    }

    const data = snap.data() as Record<string, unknown> | undefined;
    const level = data?.level === 2 || data?.level === 3 || data?.level === 4 ? data.level : 1;

    if (bootstrapComposition) {
      if (level !== 1) {
        return NextResponse.json({ message: '1차 제품에만 기본 구성을 추가할 수 있습니다.' }, { status: 400 });
      }
      const col = getAdminDb().collection(VALVE_MATERIAL_CATEGORIES_COLLECTION);
      const childSnap = await col.where('parentId', '==', id).get();
      const hasLevel2 = childSnap.docs.some((d) => {
        const x = d.data();
        return x.level === 2 && x.active !== false;
      });
      if (hasLevel2) {
        return NextResponse.json({ message: '이미 구성이 있습니다.' }, { status: 400 });
      }
      let secondarySort = 0;
      for (const secLabel of VALVE_CATEGORY_DEFAULT_SECONDARIES_FOR_NEW_PRIMARY) {
        await col.add({
          level: 2,
          label: secLabel,
          parentId: id,
          sortOrder: secondarySort,
          active: true,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        secondarySort += 10;
      }
      await ref.update({
        noComposition: false,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return NextResponse.json({
        message:
          '바디·인써트·볼·스탬·무두볼트(Set Screw)·핸들 구성을 추가했습니다. 표에서 사양을 입력하세요.',
      });
    }

    await ref.update(updates);
    return NextResponse.json({ message: '수정했습니다.' });
  } catch (e) {
    console.error('카테고리 수정 오류:', e);
    return NextResponse.json({ message: '카테고리 수정에 실패했습니다.' }, { status: 500 });
  }
}