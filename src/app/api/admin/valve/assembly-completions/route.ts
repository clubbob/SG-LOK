import { FieldValue } from 'firebase-admin/firestore';
import { NextRequest, NextResponse } from 'next/server';
import { verifyApiAdmin } from '@/lib/auth/verifyApiIdToken';
import { getAdminDb } from '@/lib/firebaseAdmin';
import {
  buildAssemblyCompletionSnapshotsForSchedule,
  deriveAssemblyScheduleStatusAfterCompletion,
  valveAssemblyCompletionFromFirestore,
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
    return NextResponse.json({ message: '완료 내역 id가 필요합니다.' }, { status: 400 });
  }

  const hasQuantity = body.quantity !== undefined;
  const hasCompletedOn = body.completedOn !== undefined;
  const hasMemo = body.memo !== undefined;
  if (!hasQuantity && !hasCompletedOn && !hasMemo) {
    return NextResponse.json({ message: '수정할 항목을 입력해 주세요.' }, { status: 400 });
  }

  let quantityPatch: number | undefined;
  if (hasQuantity) {
    const qtyRaw = body.quantity;
    const quantity =
      typeof qtyRaw === 'number' ? qtyRaw : typeof qtyRaw === 'string' ? Number.parseInt(qtyRaw, 10) : NaN;
    if (!Number.isInteger(quantity) || quantity <= 0) {
      return NextResponse.json({ message: '완료 수량은 1 이상의 정수로 입력해 주세요.' }, { status: 400 });
    }
    quantityPatch = quantity;
  }

  let completedOnPatch: string | undefined;
  if (hasCompletedOn) {
    const completedOn =
      typeof body.completedOn === 'string' ? body.completedOn.trim().slice(0, 10) : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(completedOn)) {
      return NextResponse.json({ message: '완료일을 YYYY-MM-DD 형식으로 입력해 주세요.' }, { status: 400 });
    }
    completedOnPatch = completedOn;
  }

  const memoPatch = hasMemo ? (typeof body.memo === 'string' ? body.memo.trim() : '') : undefined;

  try {
    const db = getAdminDb();
    const completionRef = db.collection(VALVE_ASSEMBLY_COMPLETIONS_COLLECTION).doc(id);

    await db.runTransaction(async (tx) => {
      const completionSnap = await tx.get(completionRef);
      if (!completionSnap.exists) {
        throw new Error('NOT_FOUND');
      }

      const completionData = completionSnap.data() ?? {};
      const assemblyScheduleId = String(completionData.assemblyScheduleId ?? '').trim();
      if (!assemblyScheduleId) {
        throw new Error('INVALID_COMPLETION');
      }

      const scheduleRef = db.collection(VALVE_ASSEMBLY_SCHEDULES_COLLECTION).doc(assemblyScheduleId);
      const scheduleSnap = await tx.get(scheduleRef);
      if (!scheduleSnap.exists) {
        throw new Error('SCHEDULE_NOT_FOUND');
      }
      const scheduleData = scheduleSnap.data() ?? {};
      if (scheduleData.active === false) {
        throw new Error('INACTIVE');
      }
      const status = parseStatus(scheduleData.status);
      if (status === VALVE_ASSEMBLY_STATUS_CANCELLED) {
        throw new Error('CANCELLED');
      }

      const planned =
        typeof scheduleData.quantity === 'number' && Number.isFinite(scheduleData.quantity)
          ? Math.max(0, Math.floor(scheduleData.quantity))
          : 0;

      const completionUpdate: Record<string, unknown> = {
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: admin.uid,
      };
      if (quantityPatch != null) completionUpdate.quantity = quantityPatch;
      if (completedOnPatch != null) completionUpdate.completedOn = completedOnPatch;
      if (memoPatch != null) completionUpdate.memo = memoPatch;

      const needsSnapshotReplay = quantityPatch != null || completedOnPatch != null;

      if (needsSnapshotReplay) {
        const siblingsSnap = await tx.get(
          db
            .collection(VALVE_ASSEMBLY_COMPLETIONS_COLLECTION)
            .where('assemblyScheduleId', '==', assemblyScheduleId)
        );
        const siblings = siblingsSnap.docs.map((d) =>
          valveAssemblyCompletionFromFirestore(d.id, d.data() as Record<string, unknown>)
        );
        const merged = siblings.map((row) =>
          row.id === id
            ? {
                ...row,
                quantity: quantityPatch ?? row.quantity,
                completedOn: completedOnPatch ?? row.completedOn,
                memo: memoPatch ?? row.memo,
              }
            : row
        );

        const { completedTotal, snapshots, nextStatus } = buildAssemblyCompletionSnapshotsForSchedule(
          planned,
          merged,
          status
        );
        if (completedTotal > planned) {
          throw new Error('OVER_PLANNED');
        }

        for (const patch of snapshots) {
          const ref = db.collection(VALVE_ASSEMBLY_COMPLETIONS_COLLECTION).doc(patch.id);
          tx.update(ref, {
            plannedQuantity: patch.plannedQuantity,
            scheduleCompletedQuantityAfter: patch.scheduleCompletedQuantityAfter,
            scheduleRemainingQuantityAfter: patch.scheduleRemainingQuantityAfter,
            ...(patch.id === id ? completionUpdate : {}),
          });
        }

        tx.update(scheduleRef, {
          completedQuantity: completedTotal,
          status: nextStatus,
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        tx.update(completionRef, completionUpdate);
      }
    });

    return NextResponse.json({ message: '조립 완료 내역을 수정했습니다.' });
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    if (msg === 'NOT_FOUND') {
      return NextResponse.json({ message: '완료 내역을 찾을 수 없습니다.' }, { status: 404 });
    }
    if (msg === 'SCHEDULE_NOT_FOUND') {
      return NextResponse.json({ message: '연결된 조립 계획을 찾을 수 없습니다.' }, { status: 404 });
    }
    if (msg === 'INACTIVE') {
      return NextResponse.json({ message: '비활성화된 조립 계획입니다.' }, { status: 400 });
    }
    if (msg === 'CANCELLED') {
      return NextResponse.json({ message: '취소된 조립 계획의 완료 내역은 수정할 수 없습니다.' }, { status: 400 });
    }
    if (msg === 'OVER_PLANNED') {
      return NextResponse.json(
        { message: '완료 수량 합계가 계획 수량을 초과합니다. 수량을 확인해 주세요.' },
        { status: 400 }
      );
    }
    console.error('조립 완료 수정 오류:', e);
    return NextResponse.json({ message: '조립 완료 내역 수정에 실패했습니다.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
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
    return NextResponse.json({ message: '완료 내역 id가 필요합니다.' }, { status: 400 });
  }

  try {
    const db = getAdminDb();
    const completionRef = db.collection(VALVE_ASSEMBLY_COMPLETIONS_COLLECTION).doc(id);

    await db.runTransaction(async (tx) => {
      const completionSnap = await tx.get(completionRef);
      if (!completionSnap.exists) {
        throw new Error('NOT_FOUND');
      }

      const completionData = completionSnap.data() ?? {};
      const assemblyScheduleId = String(completionData.assemblyScheduleId ?? '').trim();
      if (!assemblyScheduleId) {
        throw new Error('INVALID_COMPLETION');
      }

      const scheduleRef = db.collection(VALVE_ASSEMBLY_SCHEDULES_COLLECTION).doc(assemblyScheduleId);
      const scheduleSnap = await tx.get(scheduleRef);
      if (!scheduleSnap.exists) {
        throw new Error('SCHEDULE_NOT_FOUND');
      }
      const scheduleData = scheduleSnap.data() ?? {};
      if (scheduleData.active === false) {
        throw new Error('INACTIVE');
      }
      const status = parseStatus(scheduleData.status);
      if (status === VALVE_ASSEMBLY_STATUS_CANCELLED) {
        throw new Error('CANCELLED');
      }

      const planned =
        typeof scheduleData.quantity === 'number' && Number.isFinite(scheduleData.quantity)
          ? Math.max(0, Math.floor(scheduleData.quantity))
          : 0;

      const siblingsSnap = await tx.get(
        db
          .collection(VALVE_ASSEMBLY_COMPLETIONS_COLLECTION)
          .where('assemblyScheduleId', '==', assemblyScheduleId)
      );
      const siblings = siblingsSnap.docs
        .filter((d) => d.id !== id)
        .map((d) => valveAssemblyCompletionFromFirestore(d.id, d.data() as Record<string, unknown>));

      const { completedTotal, snapshots, nextStatus } = buildAssemblyCompletionSnapshotsForSchedule(
        planned,
        siblings,
        status
      );

      tx.delete(completionRef);

      for (const patch of snapshots) {
        const ref = db.collection(VALVE_ASSEMBLY_COMPLETIONS_COLLECTION).doc(patch.id);
        tx.update(ref, {
          plannedQuantity: patch.plannedQuantity,
          scheduleCompletedQuantityAfter: patch.scheduleCompletedQuantityAfter,
          scheduleRemainingQuantityAfter: patch.scheduleRemainingQuantityAfter,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      tx.update(scheduleRef, {
        completedQuantity: completedTotal,
        status: nextStatus,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    return NextResponse.json({ message: '조립 완료 내역을 삭제했습니다.' });
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    if (msg === 'NOT_FOUND') {
      return NextResponse.json({ message: '완료 내역을 찾을 수 없습니다.' }, { status: 404 });
    }
    if (msg === 'SCHEDULE_NOT_FOUND') {
      return NextResponse.json({ message: '연결된 조립 계획을 찾을 수 없습니다.' }, { status: 404 });
    }
    if (msg === 'INACTIVE') {
      return NextResponse.json({ message: '비활성화된 조립 계획입니다.' }, { status: 400 });
    }
    if (msg === 'CANCELLED') {
      return NextResponse.json({ message: '취소된 조립 계획의 완료 내역은 삭제할 수 없습니다.' }, { status: 400 });
    }
    console.error('조립 완료 삭제 오류:', e);
    return NextResponse.json({ message: '조립 완료 내역 삭제에 실패했습니다.' }, { status: 500 });
  }
}