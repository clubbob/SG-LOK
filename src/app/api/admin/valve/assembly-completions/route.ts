import { FieldValue } from 'firebase-admin/firestore';
import { NextRequest, NextResponse } from 'next/server';
import { verifyApiAdmin } from '@/lib/auth/verifyApiIdToken';
import { getAdminDb } from '@/lib/firebaseAdmin';
import {
  deriveAssemblyScheduleStatusAfterCompletion,
} from '@/lib/valve/valveAssemblyCompletion';
import { VALVE_ASSEMBLY_COMPLETIONS_COLLECTION } from '@/lib/valve/valveAssemblyCompletion';
import {
  VALVE_ASSEMBLY_SCHEDULES_COLLECTION,
  VALVE_ASSEMBLY_STATUS_CANCELLED,
  type ValveAssemblyScheduleStatus,
} from '@/lib/valve/valveAssemblySchedule';

export const dynamic = 'force-dynamic';

function parseStatus(raw: unknown): ValveAssemblyScheduleStatus {
  if (raw === 'in_progress') return 'in_progress';
  if (raw === 'completed') return 'completed';
  if (raw === 'cancelled') return 'cancelled';
  return 'waiting';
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

  const assemblyScheduleId =
    typeof body.assemblyScheduleId === 'string' ? body.assemblyScheduleId.trim() : '';
  if (!assemblyScheduleId) {
    return NextResponse.json({ message: '조립 계획을 지정해 주세요.' }, { status: 400 });
  }

  const qtyRaw = body.quantity;
  const quantity =
    typeof qtyRaw === 'number' ? qtyRaw : typeof qtyRaw === 'string' ? Number.parseInt(qtyRaw, 10) : NaN;
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return NextResponse.json({ message: '완료 수량은 1 이상의 정수로 입력해 주세요.' }, { status: 400 });
  }

  const completedOn =
    typeof body.completedOn === 'string' ? body.completedOn.trim().slice(0, 10) : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(completedOn)) {
    return NextResponse.json({ message: '완료일을 YYYY-MM-DD 형식으로 입력해 주세요.' }, { status: 400 });
  }

  const entryMemo = typeof body.memo === 'string' ? body.memo.trim() : '';

  try {
    const db = getAdminDb();
    const scheduleRef = db.collection(VALVE_ASSEMBLY_SCHEDULES_COLLECTION).doc(assemblyScheduleId);
    const completionRef = db.collection(VALVE_ASSEMBLY_COMPLETIONS_COLLECTION).doc();

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(scheduleRef);
      if (!snap.exists) {
        throw new Error('NOT_FOUND');
      }
      const data = snap.data() ?? {};
      if (data.active === false) {
        throw new Error('INACTIVE');
      }
      const status = parseStatus(data.status);
      if (status === VALVE_ASSEMBLY_STATUS_CANCELLED) {
        throw new Error('CANCELLED');
      }

      const planned =
        typeof data.quantity === 'number' && Number.isFinite(data.quantity)
          ? Math.max(0, Math.floor(data.quantity))
          : 0;
      const completedPrev =
        typeof data.completedQuantity === 'number' && Number.isFinite(data.completedQuantity)
          ? Math.max(0, Math.floor(data.completedQuantity))
          : 0;
      const remaining = Math.max(0, planned - completedPrev);
      if (remaining <= 0) {
        throw new Error('NO_REMAINING');
      }
      if (quantity > remaining) {
        throw new Error('OVER_REMAINING');
      }

      const completedNext = completedPrev + quantity;
      const nextStatus = deriveAssemblyScheduleStatusAfterCompletion(planned, completedNext, status);

      tx.set(completionRef, {
        assemblyScheduleId,
        quantity,
        plannedQuantity: planned,
        scheduleCompletedQuantityAfter: completedNext,
        scheduleRemainingQuantityAfter: Math.max(0, planned - completedNext),
        completedOn,
        valveModel: String(data.valveModel ?? '').trim(),
        primaryCategoryId: String(data.primaryCategoryId ?? '').trim(),
        reason: data.reason === 'stock' ? 'stock' : 'order',
        customerOrderRef: String(data.customerOrderRef ?? '').trim(),
        memo: entryMemo,
        createdAt: FieldValue.serverTimestamp(),
        createdBy: admin.uid,
      });

      tx.update(scheduleRef, {
        completedQuantity: completedNext,
        status: nextStatus,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    return NextResponse.json({ id: completionRef.id, message: '조립 완료 수량을 등록했습니다.' });
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    if (msg === 'NOT_FOUND') {
      return NextResponse.json({ message: '조립 계획을 찾을 수 없습니다.' }, { status: 404 });
    }
    if (msg === 'INACTIVE') {
      return NextResponse.json({ message: '비활성화된 조립 계획입니다.' }, { status: 400 });
    }
    if (msg === 'CANCELLED') {
      return NextResponse.json({ message: '취소된 조립 계획에는 완료를 등록할 수 없습니다.' }, { status: 400 });
    }
    if (msg === 'NO_REMAINING') {
      return NextResponse.json({ message: '잔여 수량이 없습니다.' }, { status: 400 });
    }
    if (msg === 'OVER_REMAINING') {
      return NextResponse.json({ message: '완료 수량이 잔여 수량을 초과합니다.' }, { status: 400 });
    }
    console.error('조립 완료 등록 오류:', e);
    return NextResponse.json({ message: '조립 완료 등록에 실패했습니다.' }, { status: 500 });
  }
}