import { NextRequest, NextResponse } from 'next/server';
import { verifyApiAdmin } from '@/lib/auth/verifyApiIdToken';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { VALVE_MATERIAL_STOCK_BALANCES_COLLECTION } from '@/lib/valve/valveMaterialCategory';
import { parseValveMaterialStockBalanceDoc } from '@/lib/valve/valveMaterialStockBalance';
import type { ValveMaterialStockRow } from '@/lib/valve/valveMaterialStock';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const admin = await verifyApiAdmin(request);
  if (!admin) {
    return NextResponse.json({ message: '관리자 권한이 필요합니다.' }, { status: 403 });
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
    console.error('valveMaterialStockBalances API 오류:', e);
    return NextResponse.json(
      { message: '재고 집계를 불러오지 못했습니다.' },
      { status: 500 }
    );
  }
}