import { collection, onSnapshot, query, where, type Unsubscribe } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { ensureFirebaseAuthForAdmin } from '@/lib/ensureFirebaseAuthForAdmin';
import { getAdminApiAuthHeader } from '@/lib/production/fetchProductionMachines';
import { readResponseJsonSafe } from '@/lib/utils';
import {
  VALVE_ASSEMBLY_SCHEDULES_COLLECTION,
  VALVE_ASSEMBLY_REASON_ORDER,
  VALVE_ASSEMBLY_REASON_STOCK,
  VALVE_ASSEMBLY_STATUS_WAITING,
  parseValveAssemblyLine,
  type ValveAssemblySchedule,
  type ValveAssemblyScheduleReason,
  type ValveAssemblyScheduleStatus,
} from '@/lib/valve/valveAssemblySchedule';

function parseReason(raw: unknown): ValveAssemblyScheduleReason {
  if (raw === VALVE_ASSEMBLY_REASON_STOCK) return VALVE_ASSEMBLY_REASON_STOCK;
  return VALVE_ASSEMBLY_REASON_ORDER;
}

function parseStatus(raw: unknown): ValveAssemblyScheduleStatus {
  if (raw === 'in_progress') return 'in_progress';
  if (raw === 'completed') return 'completed';
  if (raw === 'cancelled') return 'cancelled';
  return VALVE_ASSEMBLY_STATUS_WAITING;
}

function optionalId(raw: unknown): string | null {
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}

/** Firestore 문서 → 조립 일정 (대시보드·목록 공통) */
export function parseValveAssemblyScheduleDoc(
  id: string,
  data: Record<string, unknown>
): ValveAssemblySchedule {
  const createdAt = data.createdAt as { toMillis?: () => number; seconds?: number } | undefined;
  let createdAtMs = 0;
  if (createdAt && typeof createdAt.toMillis === 'function') {
    createdAtMs = createdAt.toMillis();
  } else if (createdAt && typeof createdAt.seconds === 'number') {
    createdAtMs = createdAt.seconds * 1000;
  }
  return {
    id,
    primaryCategoryId: String(data.primaryCategoryId ?? '').trim(),
    bodyCategoryId: optionalId(data.bodyCategoryId),
    ballCategoryId: optionalId(data.ballCategoryId),
    insertCategoryId: optionalId(data.insertCategoryId),
    stemCategoryId: optionalId(data.stemCategoryId),
    moodBoltCategoryId: optionalId(data.moodBoltCategoryId),
    handleCategoryId: optionalId(data.handleCategoryId),
    handleColorCategoryId: optionalId(data.handleColorCategoryId),
    secondaryCategoryId: optionalId(data.secondaryCategoryId),
    tertiaryCategoryId: optionalId(data.tertiaryCategoryId),
    quaternaryCategoryId: optionalId(data.quaternaryCategoryId),
    quantity: typeof data.quantity === 'number' && Number.isFinite(data.quantity) ? data.quantity : 0,
    assemblyLine: parseValveAssemblyLine(data.assemblyLine),
    completedQuantity:
      typeof data.completedQuantity === 'number' && Number.isFinite(data.completedQuantity)
        ? Math.max(0, Math.floor(data.completedQuantity))
        : 0,
    plannedDateStart: String(data.plannedDateStart ?? data.plannedDate ?? '').trim(),
    plannedDateEnd: String(data.plannedDateEnd ?? '').trim(),
    plannedDate: String(data.plannedDate ?? '').trim(),
    reason: parseReason(data.reason),
    customerOrderRef: String(data.customerOrderRef ?? '').trim(),
    valveModel: String(data.valveModel ?? '').trim(),
    status: parseStatus(data.status),
    memo: String(data.memo ?? '').trim(),
    sortOrder: typeof data.sortOrder === 'number' && Number.isFinite(data.sortOrder) ? data.sortOrder : 0,
    active: data.active !== false,
    createdAtMs,
  };
}

export function sortValveAssemblySchedules(
  items: ValveAssemblySchedule[],
  primarySortKey: (primaryCategoryId: string) => number
): ValveAssemblySchedule[] {
  return [...items].sort((a, b) => {
    const primaryCmp = primarySortKey(a.primaryCategoryId) - primarySortKey(b.primaryCategoryId);
    if (primaryCmp !== 0) return primaryCmp;
    return (
      a.sortOrder - b.sortOrder ||
      a.createdAtMs - b.createdAtMs ||
      a.id.localeCompare(b.id)
    );
  });
}

/** 전체 활성 조립 일정 (1차 Valve 선택 없이) */
export function subscribeAllValveAssemblySchedules(
  primarySortKey: (primaryCategoryId: string) => number,
  onData: (items: ValveAssemblySchedule[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, VALVE_ASSEMBLY_SCHEDULES_COLLECTION),
    where('active', '==', true)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => parseValveAssemblyScheduleDoc(d.id, d.data() as Record<string, unknown>))
        .filter((row) => row.active);
      onData(sortValveAssemblySchedules(items, primarySortKey));
    },
    (err) => {
      console.error('조립 일정 전체 조회 오류:', err);
      onData([]);
      onError?.(err);
    }
  );
}

/** 자재 출고 내역 — 조립 일정 사양 표시 보강용(비활성 포함) */
export function subscribeValveAssemblySchedulesForMaterialDisplay(
  onData: (items: ValveAssemblySchedule[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, VALVE_ASSEMBLY_SCHEDULES_COLLECTION),
    (snap) => {
      onData(snap.docs.map((d) => parseValveAssemblyScheduleDoc(d.id, d.data() as Record<string, unknown>)));
    },
    (err) => {
      console.error('조립 일정(자재 표시) 조회 오류:', err);
      onData([]);
      onError?.(err);
    }
  );
}

export function subscribeValveAssemblySchedulesByPrimary(
  primaryCategoryId: string,
  onData: (items: ValveAssemblySchedule[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  if (!primaryCategoryId) {
    onData([]);
    return () => {};
  }
  const q = query(
    collection(db, VALVE_ASSEMBLY_SCHEDULES_COLLECTION),
    where('primaryCategoryId', '==', primaryCategoryId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => parseValveAssemblyScheduleDoc(d.id, d.data() as Record<string, unknown>))
        .filter((row) => row.active);
      onData(
        sortValveAssemblySchedules(items, () => 0)
      );
    },
    (err) => {
      console.error('조립 일정 조회 오류:', err);
      onData([]);
      onError?.(err);
    }
  );
}

/** 관리자 API — 활성 조립 일정 목록 (Firestore 클라이언트 규칙 불필요) */
export async function fetchAdminValveAssemblySchedules(): Promise<ValveAssemblySchedule[]> {
  await ensureFirebaseAuthForAdmin();
  const headers = await getAdminApiAuthHeader();
  const res = await fetch('/api/admin/valve/assembly-schedules', {
    headers,
    cache: 'no-store',
  });
  const data = await readResponseJsonSafe<{ items?: ValveAssemblySchedule[]; message?: string }>(res);
  if (!res.ok) {
    throw new Error(data?.message?.trim() || '조립 일정 목록을 불러오지 못했습니다.');
  }
  return Array.isArray(data?.items) ? data.items : [];
}