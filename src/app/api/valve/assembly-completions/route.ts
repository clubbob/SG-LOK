import { NextRequest, NextResponse } from 'next/server';
import { verifyApiIdToken } from '@/lib/auth/verifyApiIdToken';
import { getAdminDb } from '@/lib/firebaseAdmin';
import {
  VALVE_ASSEMBLY_COMPLETIONS_COLLECTION,
  sortValveAssemblyCompletions,
  valveAssemblyCompletionFromFirestore,
} from '@/lib/valve/valveAssemblyCompletion';

export const dynamic = 'force-dynamic';

/** 로그인 사용자 조립 완료 목록 조회 (Firestore 규칙 없이 Admin SDK) */
export async function GET(request: NextRequest) {
  const decoded = await verifyApiIdToken(request);
  if (!decoded) {
    return NextResponse.json({ message: '로그인이 필요합니다.' }, { status: 401 });
  }

  try {
    const snap = await getAdminDb().collection(VALVE_ASSEMBLY_COMPLETIONS_COLLECTION).get();
    const items = snap.docs.map((d) =>
      valveAssemblyCompletionFromFirestore(d.id, d.data() as Record<string, unknown>)
    );
    return NextResponse.json({ items: sortValveAssemblyCompletions(items) });
  } catch (e) {
    console.error('조립 완료 목록 API 오류:', e);
    return NextResponse.json({ message: '조립 완료 목록을 불러오지 못했습니다.' }, { status: 500 });
  }
}