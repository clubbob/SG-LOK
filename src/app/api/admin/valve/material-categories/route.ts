import { FieldValue } from 'firebase-admin/firestore';
import { NextRequest, NextResponse } from 'next/server';
import { verifyApiAdmin } from '@/lib/auth/verifyApiIdToken';
import { getAdminDb } from '@/lib/firebaseAdmin';
import {
  VALVE_MATERIAL_CATEGORIES_COLLECTION,
  type ValveMaterialCategoryLevel,
} from '@/lib/valve/valveMaterialCategory';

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
  };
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

  const parentId =
    typeof body.parentId === 'string' && body.parentId.trim() ? body.parentId.trim() : null;

  const db = getAdminDb();
  const col = db.collection(VALVE_MATERIAL_CATEGORIES_COLLECTION);

  if (!parentId) {
    return NextResponse.json(
      { message: '상위 카테고리가 필요합니다. 제품·구성을 선택한 뒤 등록해 주세요.' },
      { status: 400 }
    );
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

  const sortOrderRaw = body.sortOrder;
  const sortOrder =
    typeof sortOrderRaw === 'number' && Number.isFinite(sortOrderRaw)
      ? sortOrderRaw
      : typeof sortOrderRaw === 'string'
        ? Number.parseInt(sortOrderRaw, 10)
        : 0;

  try {
    const docRef = await col.add({
      level,
      label,
      parentId,
      sortOrder: Number.isFinite(sortOrder) ? sortOrder : 0,
      active: true,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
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

  if (Object.keys(updates).length <= 1) {
    return NextResponse.json({ message: '변경할 항목이 없습니다.' }, { status: 400 });
  }

  try {
    const ref = getAdminDb().collection(VALVE_MATERIAL_CATEGORIES_COLLECTION).doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ message: '카테고리를 찾을 수 없습니다.' }, { status: 404 });
    }
    await ref.update(updates);
    return NextResponse.json({ message: '수정했습니다.' });
  } catch (e) {
    console.error('카테고리 수정 오류:', e);
    return NextResponse.json({ message: '카테고리 수정에 실패했습니다.' }, { status: 500 });
  }
}