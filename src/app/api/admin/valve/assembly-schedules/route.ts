import { FieldValue } from 'firebase-admin/firestore';
import { NextRequest, NextResponse } from 'next/server';
import { verifyApiAdmin } from '@/lib/auth/verifyApiIdToken';
import { getAdminDb } from '@/lib/firebaseAdmin';
import {
  VALVE_ASSEMBLY_SCHEDULES_COLLECTION,
  VALVE_ASSEMBLY_REASON_ORDER,
  parseValveAssemblyLine,
  type ValveAssemblyScheduleReason,
  type ValveAssemblyScheduleStatus,
} from '@/lib/valve/valveAssemblySchedule';
import {
  appendAssemblyScheduleMaterialOutboundsToBatch,
  assemblyScheduleOutboundParts,
  loadAllValveMaterialCategories,
} from '@/lib/valve/valveAssemblyScheduleMaterialOutbound';
import { deleteAssemblyScheduleFully } from '@/lib/valve/valveAssemblyScheduleDelete';
import {
  resolveBallValveAssemblySpecForOutbound,
  syncAssemblyScheduleMaterialOutbounds,
} from '@/lib/valve/valveAssemblyScheduleOutboundSync';
import { validateAssemblyScheduleMaterialOutbound } from '@/lib/valve/valveMaterialCategoryAssemblyUi';
import { isBallValveAssemblyPrimary } from '@/lib/valve/valveAssemblySpec';
import { valveMaterialPrimarySkipsSecondary } from '@/lib/valve/valveMaterialCategorySeedData';
import { parseValveAssemblyScheduleDoc } from '@/lib/valve/valveAssemblyScheduleClient';

export const dynamic = 'force-dynamic';

/** 관리자 — 활성 조립 일정 목록 (Admin SDK, Firestore 보안 규칙 우회) */
export async function GET(request: NextRequest) {
  const admin = await verifyApiAdmin(request);
  if (!admin) {
    return NextResponse.json({ message: '관리자 권한이 필요합니다.' }, { status: 403 });
  }

  try {
    const snap = await getAdminDb()
      .collection(VALVE_ASSEMBLY_SCHEDULES_COLLECTION)
      .where('active', '==', true)
      .get();
    const items = snap.docs.map((d) =>
      parseValveAssemblyScheduleDoc(d.id, d.data() as Record<string, unknown>)
    );
    return NextResponse.json({ items });
  } catch (e) {
    console.error('조립 일정 목록 API 오류:', e);
    return NextResponse.json({ message: '조립 일정 목록을 불러오지 못했습니다.' }, { status: 500 });
  }
}

function parseReason(raw: unknown): ValveAssemblyScheduleReason | null {
  if (raw === 'order' || raw === 'stock') return raw;
  return null;
}

function parseStatus(raw: unknown): ValveAssemblyScheduleStatus | null {
  if (raw === 'waiting' || raw === 'in_progress' || raw === 'completed' || raw === 'cancelled') return raw;
  return null;
}

function optionalId(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'string' && raw.trim()) return raw.trim();
  return null;
}

async function nextSortOrderForPrimary(primaryCategoryId: string): Promise<number> {
  const snap = await getAdminDb()
    .collection(VALVE_ASSEMBLY_SCHEDULES_COLLECTION)
    .where('primaryCategoryId', '==', primaryCategoryId)
    .where('active', '==', true)
    .get();
  if (snap.empty) return 0;
  const max = Math.max(
    ...snap.docs.map((d) => {
      const v = d.data().sortOrder;
      return typeof v === 'number' && Number.isFinite(v) ? v : 0;
    })
  );
  return max + 10;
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

  const primaryCategoryId =
    typeof body.primaryCategoryId === 'string' ? body.primaryCategoryId.trim() : '';
  if (!primaryCategoryId) {
    return NextResponse.json({ message: '1차 카테고리를 선택해 주세요.' }, { status: 400 });
  }

  const plannedDateStart =
    typeof body.plannedDateStart === 'string'
      ? body.plannedDateStart.trim()
      : typeof body.plannedDate === 'string'
        ? body.plannedDate.trim()
        : '';
  const plannedDateEnd =
    typeof body.plannedDateEnd === 'string' ? body.plannedDateEnd.trim() : '';
  if (!plannedDateStart) {
    return NextResponse.json({ message: '조립 일정(시작)을 입력해 주세요.' }, { status: 400 });
  }
  if (!plannedDateEnd) {
    return NextResponse.json({ message: '조립 일정(종료)을 입력해 주세요.' }, { status: 400 });
  }
  if (plannedDateEnd < plannedDateStart) {
    return NextResponse.json({ message: '조립 일정(종료)은 시작일 이후여야 합니다.' }, { status: 400 });
  }

  const valveModel = typeof body.valveModel === 'string' ? body.valveModel.trim().toUpperCase() : '';
  if (!valveModel) {
    return NextResponse.json({ message: '제품 코드를 입력해 주세요.' }, { status: 400 });
  }

  const qtyRaw = body.quantity;
  const quantity =
    typeof qtyRaw === 'number' ? qtyRaw : typeof qtyRaw === 'string' ? Number.parseInt(qtyRaw, 10) : NaN;
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return NextResponse.json({ message: '수량은 1 이상의 정수로 입력해 주세요.' }, { status: 400 });
  }

  const assemblyLine = parseValveAssemblyLine(body.assemblyLine);
  if (!assemblyLine) {
    return NextResponse.json({ message: '조립 라인을 선택해 주세요.' }, { status: 400 });
  }

  const reason = parseReason(body.reason);
  if (!reason) {
    return NextResponse.json({ message: '목적을 선택해 주세요.' }, { status: 400 });
  }
  const status = parseStatus(body.status) ?? 'waiting';
  const customerOrderRef =
    typeof body.customerOrderRef === 'string' ? body.customerOrderRef.trim() : '';
  if (reason === VALVE_ASSEMBLY_REASON_ORDER && !customerOrderRef) {
    return NextResponse.json({ message: '목적이 주문인 경우 고객사를 입력해 주세요.' }, { status: 400 });
  }

  try {
    const db = getAdminDb();
    const categories = await loadAllValveMaterialCategories(db);
    const primaryRow = categories.find((c) => c.id === primaryCategoryId);
    const primaryLabel = primaryRow?.label.trim() ?? '';
    const primarySkipsSecondary = primaryRow
      ? valveMaterialPrimarySkipsSecondary(primaryRow.label)
      : false;

    const specBefore = {
      bodyCategoryId: optionalId(body.bodyCategoryId),
      ballCategoryId: optionalId(body.ballCategoryId),
      insertCategoryId: optionalId(body.insertCategoryId),
      stemCategoryId: optionalId(body.stemCategoryId),
      moodBoltCategoryId: optionalId(body.moodBoltCategoryId),
      handleCategoryId: optionalId(body.handleCategoryId),
      handleColorCategoryId: optionalId(body.handleColorCategoryId),
    };
    const specResolved =
      primarySkipsSecondary || !isBallValveAssemblyPrimary(primaryLabel)
        ? specBefore
        : resolveBallValveAssemblySpecForOutbound(
            categories,
            primaryCategoryId,
            primaryLabel,
            specBefore
          );
    const bodyCategoryId = specResolved.bodyCategoryId;
    const ballCategoryId = specResolved.ballCategoryId;
    const insertCategoryId = specResolved.insertCategoryId;
    const stemCategoryId = specResolved.stemCategoryId;
    const moodBoltCategoryId = specResolved.moodBoltCategoryId;
    const handleCategoryId = specResolved.handleCategoryId;
    const handleColorCategoryId = specResolved.handleColorCategoryId;

    if (!primarySkipsSecondary) {
      const outboundCheck = validateAssemblyScheduleMaterialOutbound(
        {
          bodyCategoryId,
          ballCategoryId,
          insertCategoryId,
          stemCategoryId,
          moodBoltCategoryId,
          handleCategoryId,
          handleColorCategoryId,
        },
        categories,
        { primaryCategoryId }
      );
      if (!outboundCheck.ok) {
        return NextResponse.json({ message: outboundCheck.message }, { status: 400 });
      }
    }

    const sortOrder = await nextSortOrderForPrimary(primaryCategoryId);
    const scheduleRef = db.collection(VALVE_ASSEMBLY_SCHEDULES_COLLECTION).doc();
    const scheduleMemo = typeof body.memo === 'string' ? body.memo.trim() : '';

    const batch = db.batch();
    batch.set(scheduleRef, {
      primaryCategoryId,
      bodyCategoryId,
      ballCategoryId,
      insertCategoryId,
      stemCategoryId,
      moodBoltCategoryId,
      handleCategoryId,
      handleColorCategoryId,
      secondaryCategoryId: null,
      tertiaryCategoryId: null,
      quaternaryCategoryId: null,
      quantity,
      assemblyLine,
      completedQuantity: 0,
      plannedDateStart,
      plannedDateEnd,
      plannedDate: plannedDateStart,
      reason,
      customerOrderRef,
      valveModel,
      status,
      memo: scheduleMemo,
      sortOrder,
      active: true,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    let outboundWritten = 0;
    if (!primarySkipsSecondary) {
      outboundWritten = appendAssemblyScheduleMaterialOutboundsToBatch(
        batch,
        db,
        {
          scheduleId: scheduleRef.id,
          primaryCategoryId,
          bodyCategoryId,
          ballCategoryId,
          insertCategoryId,
          stemCategoryId,
          moodBoltCategoryId,
          handleCategoryId,
          handleColorCategoryId,
          quantity,
          plannedDateStart,
          valveModel,
          createdBy: admin.uid,
        },
        categories
      );
      const expectedParts = assemblyScheduleOutboundParts({
        scheduleId: scheduleRef.id,
        primaryCategoryId,
        bodyCategoryId,
        ballCategoryId,
        insertCategoryId,
        stemCategoryId,
        moodBoltCategoryId,
        handleCategoryId,
        handleColorCategoryId,
        quantity,
        plannedDateStart,
        valveModel,
        createdBy: admin.uid,
      }).length;
      if (outboundWritten !== expectedParts) {
        return NextResponse.json(
          { message: '조립 구성품 출고 반영에 실패했습니다. 사양·재고 경로를 확인해 주세요.' },
          { status: 500 }
        );
      }
    }
    await batch.commit();

    if (!primarySkipsSecondary) {
      const createdSnap = await scheduleRef.get();
      const createdSchedule = parseValveAssemblyScheduleDoc(
        scheduleRef.id,
        (createdSnap.data() ?? {}) as Record<string, unknown>
      );
      await syncAssemblyScheduleMaterialOutbounds(db, createdSchedule, categories, admin.uid);
    }

    return NextResponse.json({ id: scheduleRef.id, message: '조립 일정을 등록했습니다.' });
  } catch (e) {
    console.error('조립 일정 등록 오류:', e);
    return NextResponse.json({ message: '조립 일정 등록에 실패했습니다.' }, { status: 500 });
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

  if (body.active === false) {
    try {
      const db = getAdminDb();
      const ref = db.collection(VALVE_ASSEMBLY_SCHEDULES_COLLECTION).doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        return NextResponse.json({ message: '조립 일정을 찾을 수 없습니다.' }, { status: 404 });
      }
      const outboundCount = await deleteAssemblyScheduleFully(db, id);
      return NextResponse.json({
        message:
          outboundCount > 0
            ? `삭제했습니다. 조립 출고 내역 ${outboundCount}건도 함께 제거했습니다.`
            : '삭제했습니다.',
      });
    } catch (e) {
      console.error('조립 일정 삭제 오류:', e);
      return NextResponse.json({ message: '조립 일정 삭제에 실패했습니다.' }, { status: 500 });
    }
  }

  const updates: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };

  if (body.plannedDateStart !== undefined || body.plannedDate !== undefined) {
    const plannedDateStart =
      typeof body.plannedDateStart === 'string'
        ? body.plannedDateStart.trim()
        : typeof body.plannedDate === 'string'
          ? body.plannedDate.trim()
          : '';
    if (!plannedDateStart) {
      return NextResponse.json({ message: '조립 일정(시작)을 입력해 주세요.' }, { status: 400 });
    }
    updates.plannedDateStart = plannedDateStart;
    updates.plannedDate = plannedDateStart;
  }
  if (body.plannedDateEnd !== undefined) {
    const plannedDateEnd = typeof body.plannedDateEnd === 'string' ? body.plannedDateEnd.trim() : '';
    if (!plannedDateEnd) {
      return NextResponse.json({ message: '조립 일정(종료)을 입력해 주세요.' }, { status: 400 });
    }
    updates.plannedDateEnd = plannedDateEnd;
  }
  if (body.reason !== undefined) {
    const reason = parseReason(body.reason);
    if (reason) updates.reason = reason;
  }
  if (body.status !== undefined) {
    const status = parseStatus(body.status);
    if (status) updates.status = status;
  }
  if (typeof body.customerOrderRef === 'string') {
    updates.customerOrderRef = body.customerOrderRef.trim();
  }
  if (body.valveModel !== undefined) {
    const valveModel = typeof body.valveModel === 'string' ? body.valveModel.trim().toUpperCase() : '';
    if (!valveModel) {
      return NextResponse.json({ message: '제품 코드를 입력해 주세요.' }, { status: 400 });
    }
    updates.valveModel = valveModel;
  }
  if (typeof body.memo === 'string') {
    updates.memo = body.memo.trim();
  }
  if (body.quantity !== undefined) {
    const qtyRaw = body.quantity;
    const quantity =
      typeof qtyRaw === 'number' ? qtyRaw : typeof qtyRaw === 'string' ? Number.parseInt(qtyRaw, 10) : NaN;
    if (!Number.isInteger(quantity) || quantity <= 0) {
      return NextResponse.json({ message: '수량은 1 이상의 정수입니다.' }, { status: 400 });
    }
    updates.quantity = quantity;
  }
  if (body.assemblyLine !== undefined) {
    const assemblyLine = parseValveAssemblyLine(body.assemblyLine);
    if (!assemblyLine) {
      return NextResponse.json({ message: '조립 라인을 선택해 주세요.' }, { status: 400 });
    }
    updates.assemblyLine = assemblyLine;
  }
  if (body.bodyCategoryId !== undefined) updates.bodyCategoryId = optionalId(body.bodyCategoryId);
  if (body.ballCategoryId !== undefined) updates.ballCategoryId = optionalId(body.ballCategoryId);
  if (body.insertCategoryId !== undefined) updates.insertCategoryId = optionalId(body.insertCategoryId);
  if (body.stemCategoryId !== undefined) updates.stemCategoryId = optionalId(body.stemCategoryId);
  if (body.moodBoltCategoryId !== undefined) updates.moodBoltCategoryId = optionalId(body.moodBoltCategoryId);
  if (body.handleCategoryId !== undefined) updates.handleCategoryId = optionalId(body.handleCategoryId);
  if (body.handleColorCategoryId !== undefined) {
    updates.handleColorCategoryId = optionalId(body.handleColorCategoryId);
  }
  if (body.secondaryCategoryId !== undefined) updates.secondaryCategoryId = optionalId(body.secondaryCategoryId);
  if (body.tertiaryCategoryId !== undefined) updates.tertiaryCategoryId = optionalId(body.tertiaryCategoryId);
  if (body.quaternaryCategoryId !== undefined) updates.quaternaryCategoryId = optionalId(body.quaternaryCategoryId);
  if (typeof body.sortOrder === 'number' && Number.isFinite(body.sortOrder)) {
    updates.sortOrder = body.sortOrder;
  }
  if (body.active === false) updates.active = false;
  else if (body.active === true) updates.active = true;

  if (Object.keys(updates).length <= 1) {
    return NextResponse.json({ message: '변경할 항목이 없습니다.' }, { status: 400 });
  }

  try {
    const db = getAdminDb();
    const ref = db.collection(VALVE_ASSEMBLY_SCHEDULES_COLLECTION).doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ message: '조립 일정을 찾을 수 없습니다.' }, { status: 404 });
    }
    const existing = snap.data() ?? {};
    const mergedReason = parseReason(updates.reason) ?? parseReason(existing.reason) ?? VALVE_ASSEMBLY_REASON_ORDER;
    const mergedCustomer =
      typeof updates.customerOrderRef === 'string'
        ? updates.customerOrderRef
        : typeof existing.customerOrderRef === 'string'
          ? existing.customerOrderRef.trim()
          : '';
    if (mergedReason === VALVE_ASSEMBLY_REASON_ORDER && !mergedCustomer) {
      return NextResponse.json({ message: '목적이 주문인 경우 고객사를 입력해 주세요.' }, { status: 400 });
    }
    const mergedValveModel =
      typeof updates.valveModel === 'string'
        ? updates.valveModel
        : typeof existing.valveModel === 'string'
          ? existing.valveModel.trim()
          : '';
    if (updates.active !== false && !mergedValveModel) {
      return NextResponse.json({ message: '제품 코드를 입력해 주세요.' }, { status: 400 });
    }
    const mergedPlannedDateStart =
      typeof updates.plannedDateStart === 'string'
        ? updates.plannedDateStart
        : typeof existing.plannedDateStart === 'string' && existing.plannedDateStart.trim()
          ? existing.plannedDateStart.trim()
          : typeof existing.plannedDate === 'string'
            ? existing.plannedDate.trim()
            : '';
    const mergedPlannedDateEnd =
      typeof updates.plannedDateEnd === 'string'
        ? updates.plannedDateEnd
        : typeof existing.plannedDateEnd === 'string'
          ? existing.plannedDateEnd.trim()
          : '';
    const primaryCategoryId =
      typeof existing.primaryCategoryId === 'string' ? existing.primaryCategoryId.trim() : '';
    const categories = await loadAllValveMaterialCategories(db);
    const primaryRow = categories.find((c) => c.id === primaryCategoryId);
    const primarySkipsSecondary = primaryRow
      ? valveMaterialPrimarySkipsSecondary(primaryRow.label)
      : false;

    if (updates.active !== false && !primarySkipsSecondary) {
      const mergedSpecRaw = {
        bodyCategoryId:
          updates.bodyCategoryId !== undefined
            ? optionalId(updates.bodyCategoryId)
            : optionalId(existing.bodyCategoryId),
        ballCategoryId:
          updates.ballCategoryId !== undefined
            ? optionalId(updates.ballCategoryId)
            : optionalId(existing.ballCategoryId),
        insertCategoryId:
          updates.insertCategoryId !== undefined
            ? optionalId(updates.insertCategoryId)
            : optionalId(existing.insertCategoryId),
        stemCategoryId:
          updates.stemCategoryId !== undefined
            ? optionalId(updates.stemCategoryId)
            : optionalId(existing.stemCategoryId),
        moodBoltCategoryId:
          updates.moodBoltCategoryId !== undefined
            ? optionalId(updates.moodBoltCategoryId)
            : optionalId(existing.moodBoltCategoryId),
        handleCategoryId:
          updates.handleCategoryId !== undefined
            ? optionalId(updates.handleCategoryId)
            : optionalId(existing.handleCategoryId),
        handleColorCategoryId:
          updates.handleColorCategoryId !== undefined
            ? optionalId(updates.handleColorCategoryId)
            : optionalId(existing.handleColorCategoryId),
      };
      const primaryLabelForPatch = primaryRow?.label.trim() ?? '';
      const mergedSpec =
        isBallValveAssemblyPrimary(primaryLabelForPatch) && primaryCategoryId
          ? resolveBallValveAssemblySpecForOutbound(
              categories,
              primaryCategoryId,
              primaryLabelForPatch,
              mergedSpecRaw
            )
          : mergedSpecRaw;
      if (isBallValveAssemblyPrimary(primaryLabelForPatch)) {
        if (mergedSpec.moodBoltCategoryId && mergedSpec.moodBoltCategoryId !== mergedSpecRaw.moodBoltCategoryId) {
          updates.moodBoltCategoryId = mergedSpec.moodBoltCategoryId;
        }
        if (mergedSpec.handleCategoryId && mergedSpec.handleCategoryId !== mergedSpecRaw.handleCategoryId) {
          updates.handleCategoryId = mergedSpec.handleCategoryId;
        }
        if (
          mergedSpec.handleColorCategoryId &&
          mergedSpec.handleColorCategoryId !== mergedSpecRaw.handleColorCategoryId
        ) {
          updates.handleColorCategoryId = mergedSpec.handleColorCategoryId;
        }
      }
      const specCheck = validateAssemblyScheduleMaterialOutbound(mergedSpec, categories, {
        primaryCategoryId,
      });
      if (!specCheck.ok) {
        return NextResponse.json({ message: specCheck.message }, { status: 400 });
      }
    }

    if (updates.active !== false) {
      const mergedQuantity =
        typeof updates.quantity === 'number' && Number.isFinite(updates.quantity)
          ? updates.quantity
          : typeof existing.quantity === 'number' && Number.isFinite(existing.quantity)
            ? existing.quantity
            : NaN;
      if (!Number.isInteger(mergedQuantity) || mergedQuantity <= 0) {
        return NextResponse.json({ message: '수량은 1 이상의 정수로 입력해 주세요.' }, { status: 400 });
      }
      if (!mergedPlannedDateStart) {
        return NextResponse.json({ message: '조립 일정(시작)을 입력해 주세요.' }, { status: 400 });
      }
      if (!mergedPlannedDateEnd) {
        return NextResponse.json({ message: '조립 일정(종료)을 입력해 주세요.' }, { status: 400 });
      }
      if (mergedPlannedDateEnd < mergedPlannedDateStart) {
        return NextResponse.json({ message: '조립 일정(종료)은 시작일 이후여야 합니다.' }, { status: 400 });
      }
    }
    await ref.update(updates);
    const afterSnap = await ref.get();
    const mergedSchedule = parseValveAssemblyScheduleDoc(
      ref.id,
      (afterSnap.data() ?? {}) as Record<string, unknown>
    );
    const resyncOutboundSpecFields = [
      'bodyCategoryId',
      'ballCategoryId',
      'insertCategoryId',
      'stemCategoryId',
      'moodBoltCategoryId',
      'handleCategoryId',
      'handleColorCategoryId',
      'quantity',
    ] as const;
    const shouldResyncOutbound = resyncOutboundSpecFields.some((f) => f in updates);
    if (updates.active !== false && !primarySkipsSecondary && shouldResyncOutbound) {
      await syncAssemblyScheduleMaterialOutbounds(db, mergedSchedule, categories, admin.uid);
    }
    return NextResponse.json({ message: '수정했습니다.' });
  } catch (e) {
    console.error('조립 일정 수정 오류:', e);
    return NextResponse.json({ message: '조립 일정 수정에 실패했습니다.' }, { status: 500 });
  }
}