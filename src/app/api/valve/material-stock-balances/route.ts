import { NextRequest, NextResponse } from 'next/server';
import { verifyApiIdToken } from '@/lib/auth/verifyApiIdToken';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { VALVE_MATERIAL_STOCK_BALANCES_COLLECTION } from '@/lib/valve/valveMaterialCategory';
import { parseValveMaterialStockBalanceDoc } from '@/lib/valve/valveMaterialStockBalance';
import type { ValveMaterialStockRow } from '@/lib/valve/valveMaterialStock';

export const dynamic = 'force-dynamic';

/** 로그인 사용자 자재 재고 집계 조회 (관리자 화면과 동일 DB 원본) */
export async function GET(request: NextRequest) {
  const decoded = await verifyApiIdToken(request);
  if (!decoded) {
    return NextResponse.json({ message: '로그인이 필요합니다.' }, { status: 401 });
  }

  try {
    const db = getAdminDb();
    const snap = await db.collection(VALVE_MATERIAL_STOCK_BALANCES_COLLECTION).get();
    const rows: ValveMaterialStockRow[] = [];
    for (const docSnap of snap.docs) {
      const parsed = parseValveMaterialStockBalanceDoc(
        docSnap.id,
        docSnap.data() as Record<string, unknown>
      );
      if (parsed) rows.push(parsed);
    }
    return NextResponse.json({ rows });
  } catch (e) {
    console.error('valve material-stock-balances (user) API 오류:', e);
    return NextResponse.json(
      { message: '재고 집계를 불러오지 못했습니다.' },
      { status: 500 }
    );
  }
}