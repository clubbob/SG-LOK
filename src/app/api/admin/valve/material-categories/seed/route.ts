import { NextRequest, NextResponse } from 'next/server';
import { verifyApiAdmin } from '@/lib/auth/verifyApiIdToken';
import {
  mergeValveMaterialQuaternariesFromSeed,
  mergeValveMaterialSecondariesFromSeed,
  mergeValveMaterialTertiariesFromSeed,
  seedValveMaterialCategories,
  syncValveMaterialSecondarySortOrderFromSeed,
  syncMirroredSharedBallValveTertiaries,
} from '@/lib/valve/valveMaterialCategorySeed';

export async function POST(request: NextRequest) {
  const admin = await verifyApiAdmin(request);
  if (!admin) {
    return NextResponse.json({ message: '관리자 권한이 필요합니다.' }, { status: 403 });
  }

  const force = request.nextUrl.searchParams.get('force') === '1';
  const merge = request.nextUrl.searchParams.get('merge') === '1';

  try {
    if (merge) {
      const secondary = await mergeValveMaterialSecondariesFromSeed();
      const sortSync = await syncValveMaterialSecondarySortOrderFromSeed();
      const tertiary = await mergeValveMaterialTertiariesFromSeed();
      const sharedMirror = await syncMirroredSharedBallValveTertiaries();
      const quaternary = await mergeValveMaterialQuaternariesFromSeed();
      const added =
        secondary.added + tertiary.added + quaternary.added + sharedMirror.added;
      const sortMsg =
        sortSync.updated > 0 ? ` 2차 표시 순서 ${sortSync.updated}건 정렬.` : '';
      return NextResponse.json({
        message:
          added > 0
            ? `시드 기준 카테고리 ${added}건을 추가했습니다.(2차 ${secondary.added}, 3차 ${tertiary.added}, 4차 ${quaternary.added}, 인써트·볼·스탬·무두볼트 공용 ${sharedMirror.added})${sortMsg}`
            : sortSync.updated > 0
              ? `추가할 2·3·4차 카테고리가 없습니다.${sortMsg}`
              : '추가할 2·3·4차 카테고리가 없습니다.',
        added,
      });
    }

    const result = await seedValveMaterialCategories(force);
    if (result.skipped) {
      return NextResponse.json({
        message: '이미 카테고리 데이터가 있습니다. 덮어쓰려면 force=1 로 호출하세요.',
        skipped: true,
        created: 0,
      });
    }
    return NextResponse.json({
      message: `카테고리 ${result.created}건을 등록했습니다.`,
      skipped: false,
      created: result.created,
    });
  } catch (e) {
    console.error('카테고리 시드 오류:', e);
    return NextResponse.json({ message: '카테고리 초기 데이터 등록에 실패했습니다.' }, { status: 500 });
  }
}