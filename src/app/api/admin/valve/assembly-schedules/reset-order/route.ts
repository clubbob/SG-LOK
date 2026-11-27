import { FieldValue } from 'firebase-admin/firestore';
import { NextRequest, NextResponse } from 'next/server';
import { verifyApiAdmin } from '@/lib/auth/verifyApiIdToken';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { VALVE_ASSEMBLY_SCHEDULES_COLLECTION } from '@/lib/valve/valveAssemblySchedule';

export const dynamic = 'force-dynamic';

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

  const primaryCategoryId =
    typeof body.primaryCategoryId === 'string' ? body.primaryCategoryId.trim() : '';
  if (!primaryCategoryId) {
    return NextResponse.json({ message: '1차 카테고리가 필요합니다.' }, { status: 400 });
  }

  try {
    const db = getAdminDb();
    const snap = await db
      .collection(VALVE_ASSEMBLY_SCHEDULES_COLLECTION)
      .where('primaryCategoryId', '==', primaryCategoryId)
      .where('active', '==', true)
      .get();

    type Row = { id: string; createdAtMs: number };
    const rows: Row[] = snap.docs.map((docSnap) => {
      const data = docSnap.data();
      const createdAt = data.createdAt as { toMillis?: () => number } | undefined;
      const createdAtMs =
        createdAt && typeof createdAt.toMillis === 'function' ? createdAt.toMillis() : 0;
      return { id: docSnap.id, createdAtMs };
    });
    rows.sort((a, b) => a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id));

    const batch = db.batch();
    rows.forEach((row, index) => {
      batch.update(db.collection(VALVE_ASSEMBLY_SCHEDULES_COLLECTION).doc(row.id), {
        sortOrder: index * 10,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });
    await batch.commit();

    return NextResponse.json({ message: '등록일시 순서로 재정렬했습니다.', count: rows.length });
  } catch (e) {
    console.error('조립 일정 재정렬 오류:', e);
    return NextResponse.json({ message: '순서 재정렬에 실패했습니다.' }, { status: 500 });
  }
}