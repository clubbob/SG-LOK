'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ensureFirebaseAuthForAdmin,
  ensureFirebaseAuthForPublicFirestore,
} from '@/lib/ensureFirebaseAuthForAdmin';
import { getAdminApiAuthHeader } from '@/lib/production/fetchProductionMachines';
import { DATE_INPUT_PICKER_CLASS, mergeDatePickerOpenHandlers } from '@/lib/dateInput';
import { cn, readResponseJsonSafe } from '@/lib/utils';
import { Button, DateInput, Input } from '@/components/ui';
import { ValveCenteredFeedbackStack } from '@/components/valve/ValveCenteredFeedbackBanner';
import { fetchAllValveAssemblyCompletions } from '@/lib/valve/valveAssemblyCompletionClient';
import {
  assemblyScheduleCompletedQuantity,
  assemblyScheduleRemainingQuantity,
  completionRowPlannedQuantity,
  completionRowRemainingQuantity,
  completionRowUncompletedBeforeEntry,
  filterCompletionsByCompletedOnRange,
  sortAssemblyCompletionsChronological,
  type ValveAssemblyCompletion,
} from '@/lib/valve/valveAssemblyCompletion';
import {
  fetchAdminValveAssemblySchedules,
  sortValveAssemblySchedules,
  subscribeAllValveAssemblySchedules,
} from '@/lib/valve/valveAssemblyScheduleClient';
import { useAdminValveMaterialCategories } from '@/lib/valve/useAdminValveMaterialCategories';
import {
  assemblyScheduleIdsWithOverlappingPlannedDates,
  assemblyScheduleLineListTabLabel,
  filterAssemblySchedulesByLineTab,
  VALVE_ASSEMBLY_LINE_1,
  VALVE_ASSEMBLY_LINE_2,
  VALVE_ASSEMBLY_LINE_3,
  VALVE_ASSEMBLY_REASON_LABELS,
  VALVE_ASSEMBLY_STATUS_CANCELLED,
  type AssemblyScheduleLineListTab,
  type ValveAssemblySchedule,
} from '@/lib/valve/valveAssemblySchedule';
import {
  subscribeAllValveMaterialCategories,
  subscribeValveMaterialPrimaryCategories,
} from '@/lib/valve/valveMaterialCategoryClient';
import type { ValveMaterialCategory } from '@/lib/valve/valveMaterialCategory';
import { assemblyScheduleSpecPartCells } from '@/lib/valve/valveMaterialStock';
import {
  asmScheduleStatusListTd,
  asmScheduleStatusListTh,
  VALVE_ASSEMBLY_SCHEDULE_STATUS_TABLE_CLASS,
  VALVE_TABLE_CLASS,
  VALVE_TABLE_SHELL,
  VALVE_TABLE_SHELL_ASM_SCHEDULE_STATUS,
  VALVE_TABLE_THEAD,
} from '@/lib/valve/valveMaterialReceiptHistoryTableClasses';
import { VALVE_ASSEMBLY_LIST_HEADERS } from '@/lib/valve/valveProductComposition';
import {
  downloadValveAssemblyCompletionListXlsx,
  downloadValveAssemblyPlanListXlsx,
} from '@/lib/valve/valveAssemblyScheduleStatusExport';

type ValveAssemblyScheduleStatusPanelProps = {
  forAdmin?: boolean;
  onBindRefresh?: (refresh: () => Promise<void>) => void;
  onRefreshingChange?: (refreshing: boolean) => void;
};

function SectionExcelDownloadButton({
  disabled,
  onClick,
}: {
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="h-9 shrink-0 gap-2 whitespace-nowrap"
      disabled={disabled}
      onClick={onClick}
    >
      <svg className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M4 4h16v4H4m4 4h8m-8 4h5m-1 4l-3-3h6l-3 3z"
        />
      </svg>
      엑셀 다운로드
    </Button>
  );
}

function categoryLabel(items: ValveMaterialCategory[], id: string | null | undefined): string {
  if (!id) return '';
  return items.find((c) => c.id === id)?.label ?? '';
}

function formatCreatedAt(ms: number): string {
  if (!ms) return '';
  return new Date(ms).toLocaleString('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/** 등록일(날짜만) — 조립 계획 목록 */
function formatCreatedDateCompact(ms: number): string {
  if (!ms) return '';
  const d = new Date(ms);
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yy}.${mm}.${dd}`;
}

function todayYmd(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatPlanDateCompact(ymd: string): string {
  const s = ymd.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s || '';
  return `${s.slice(2, 4)}.${s.slice(5, 7)}.${s.slice(8, 10)}`;
}

const INLINE_DATE_INPUT_CLASS = cn(
  'h-9 shrink-0 rounded-md border border-gray-300 bg-white px-2 text-sm text-gray-900',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1',
  DATE_INPUT_PICKER_CLASS
);

function ValveInlineDateFilter({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
}) {
  const openPicker = (el: HTMLInputElement, defaultPrevented: boolean) => {
    mergeDatePickerOpenHandlers(el, defaultPrevented);
  };

  return (
    <label className="flex items-center gap-2 text-sm text-gray-700">
      <span className="whitespace-nowrap font-medium">{label}</span>
      <input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(INLINE_DATE_INPUT_CLASS, 'w-[9.25rem]')}
        onPointerDown={(e) => {
          if (e.button === 0) openPicker(e.currentTarget, e.defaultPrevented);
        }}
        onMouseDown={(e) => openPicker(e.currentTarget, e.defaultPrevented)}
        onClick={(e) => openPicker(e.currentTarget, e.defaultPrevented)}
      />
    </label>
  );
}

function ListSectionTitle({ title, count, countSuffix }: { title: string; count?: number; countSuffix?: string }) {
  return (
    <h2 className="text-lg font-semibold text-gray-900">
      {title}
      {count != null && (
        <span className="ml-2 text-sm font-normal text-gray-600">
          <span className="font-medium tabular-nums">{count}</span>건
          {countSuffix ? ` ${countSuffix}` : ''}
        </span>
      )}
    </h2>
  );
}

const ASSEMBLY_SCHEDULE_LINE_LIST_TABS: AssemblyScheduleLineListTab[] = [
  'all',
  VALVE_ASSEMBLY_LINE_1,
  VALVE_ASSEMBLY_LINE_2,
  VALVE_ASSEMBLY_LINE_3,
];

function legacySpecLabel(items: ValveMaterialCategory[], row: ValveAssemblySchedule): string {
  const parts = [
    categoryLabel(items, row.secondaryCategoryId),
    categoryLabel(items, row.tertiaryCategoryId),
    categoryLabel(items, row.quaternaryCategoryId),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' / ') : '';
}

function AssemblyPlanTableHeadRow({ forAdmin }: { forAdmin: boolean }) {
  return (
    <tr>
      {forAdmin && (
        <th className={asmScheduleStatusListTh('select')}>
          <span className="sr-only">선택</span>
        </th>
      )}
      <th className={asmScheduleStatusListTh('no')}>No.</th>
      <th className={asmScheduleStatusListTh('registered')}>등록일</th>
      <th className={asmScheduleStatusListTh('reason')}>목적</th>
      <th className={asmScheduleStatusListTh('customer')}>고객사</th>
      <th className={asmScheduleStatusListTh('product')}>{VALVE_ASSEMBLY_LIST_HEADERS.valveType}</th>
      <th className={asmScheduleStatusListTh('code')}>제품 코드</th>
      <th className={asmScheduleStatusListTh('qty')}>계획</th>
      <th className={asmScheduleStatusListTh('qty')}>완료</th>
      <th className={asmScheduleStatusListTh('qty')}>잔여</th>
      <th className={asmScheduleStatusListTh('part')}>{VALVE_ASSEMBLY_LIST_HEADERS.body}</th>
      <th className={asmScheduleStatusListTh('part')}>{VALVE_ASSEMBLY_LIST_HEADERS.insert}</th>
      <th className={asmScheduleStatusListTh('part')}>{VALVE_ASSEMBLY_LIST_HEADERS.ball}</th>
      <th className={asmScheduleStatusListTh('part')}>{VALVE_ASSEMBLY_LIST_HEADERS.stem}</th>
      <th className={asmScheduleStatusListTh('part')}>{VALVE_ASSEMBLY_LIST_HEADERS.moodBolt}</th>
      <th className={asmScheduleStatusListTh('part')}>{VALVE_ASSEMBLY_LIST_HEADERS.handle}</th>
      <th className={asmScheduleStatusListTh('part')}>{VALVE_ASSEMBLY_LIST_HEADERS.color}</th>
      <th className={asmScheduleStatusListTh('date')}>시작</th>
      <th className={asmScheduleStatusListTh('dateEnd')}>종료</th>
      <th className={asmScheduleStatusListTh('memo', 'font-normal')}>비고</th>
      {forAdmin && <th className={asmScheduleStatusListTh('actions', 'font-normal')}>관리</th>}
    </tr>
  );
}

export function ValveAssemblyScheduleStatusPanel({
  forAdmin = false,
  onBindRefresh,
  onRefreshingChange,
}: ValveAssemblyScheduleStatusPanelProps) {
  const [subscriptionEpoch, setSubscriptionEpoch] = useState(0);
  const [publicPrimaryCategories, setPublicPrimaryCategories] = useState<ValveMaterialCategory[]>([]);
  const [publicAllCategories, setPublicAllCategories] = useState<ValveMaterialCategory[]>([]);
  const [publicCategoriesReady, setPublicCategoriesReady] = useState(false);
  const adminMaterialCategories = useAdminValveMaterialCategories(subscriptionEpoch, forAdmin);
  const primaryCategories = forAdmin
    ? adminMaterialCategories.primaryCategories
    : publicPrimaryCategories;
  const allCategories = forAdmin ? adminMaterialCategories.allCategories : publicAllCategories;
  const categoriesReady = forAdmin ? adminMaterialCategories.categoriesReady : publicCategoriesReady;
  const [schedules, setSchedules] = useState<ValveAssemblySchedule[]>([]);
  const [completions, setCompletions] = useState<ValveAssemblyCompletion[]>([]);
  const [listReady, setListReady] = useState(false);
  const [completionsReady, setCompletionsReady] = useState(false);
  const [listError, setListError] = useState('');
  const [completionsError, setCompletionsError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [firebaseAuthReady, setFirebaseAuthReady] = useState(false);
  const [memoPreview, setMemoPreview] = useState<string | null>(null);
  const [completionFilterFrom, setCompletionFilterFrom] = useState('');
  const [completionFilterTo, setCompletionFilterTo] = useState('');
  const [completeTargetId, setCompleteTargetId] = useState<string | null>(null);
  const completeTargetSnapshotRef = useRef<ValveAssemblySchedule | null>(null);
  const [completeForm, setCompleteForm] = useState({ quantity: '', completedOn: todayYmd(), memo: '' });
  const [completeSaving, setCompleteSaving] = useState(false);
  const [completeError, setCompleteError] = useState('');
  const [listLineTab, setListLineTab] = useState<AssemblyScheduleLineListTab>('all');
  const [selectedScheduleIds, setSelectedScheduleIds] = useState<Set<string>>(() => new Set());
  const [deletingScheduleId, setDeletingScheduleId] = useState<string | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [listActionError, setListActionError] = useState('');
  const [listActionSuccess, setListActionSuccess] = useState('');
  const [completionEditTarget, setCompletionEditTarget] = useState<ValveAssemblyCompletion | null>(null);
  const [completionEditForm, setCompletionEditForm] = useState({
    quantity: '',
    completedOn: '',
    memo: '',
  });
  const [completionEditSaving, setCompletionEditSaving] = useState(false);
  const [completionEditError, setCompletionEditError] = useState('');
  const [deletingCompletionId, setDeletingCompletionId] = useState<string | null>(null);

  const primarySortKey = useMemo(() => {
    const order = new Map(primaryCategories.map((c, i) => [c.id, c.sortOrder ?? i]));
    return (id: string) => order.get(id) ?? 9999;
  }, [primaryCategories]);

  const primarySortKeyRef = useRef(primarySortKey);
  primarySortKeyRef.current = primarySortKey;

  const overlappingPlannedDateIds = useMemo(
    () => assemblyScheduleIdsWithOverlappingPlannedDates(schedules),
    [schedules]
  );

  const filteredCompletions = useMemo(
    () => filterCompletionsByCompletedOnRange(completions, completionFilterFrom, completionFilterTo),
    [completions, completionFilterFrom, completionFilterTo]
  );

  const scheduleById = useMemo(() => new Map(schedules.map((s) => [s.id, s])), [schedules]);

  const completeTarget = useMemo(() => {
    if (!completeTargetId) return null;
    const live = scheduleById.get(completeTargetId);
    if (live) {
      completeTargetSnapshotRef.current = live;
      return live;
    }
    return completeTargetSnapshotRef.current?.id === completeTargetId
      ? completeTargetSnapshotRef.current
      : null;
  }, [completeTargetId, scheduleById]);

  const closeCompleteModal = useCallback(() => {
    if (completeSaving) return;
    setCompleteTargetId(null);
    completeTargetSnapshotRef.current = null;
    setCompleteError('');
  }, [completeSaving]);

  const filteredSchedules = useMemo(
    () => filterAssemblySchedulesByLineTab(schedules, listLineTab),
    [schedules, listLineTab]
  );

  const allSchedulesSelected =
    forAdmin &&
    filteredSchedules.length > 0 &&
    filteredSchedules.every((s) => selectedScheduleIds.has(s.id));
  const someSchedulesSelected =
    forAdmin &&
    filteredSchedules.some((s) => selectedScheduleIds.has(s.id)) &&
    !allSchedulesSelected;

  const lineTabCounts = useMemo(() => {
    const counts = {} as Record<AssemblyScheduleLineListTab, number>;
    for (const tab of ASSEMBLY_SCHEDULE_LINE_LIST_TABS) {
      counts[tab] = filterAssemblySchedulesByLineTab(schedules, tab).length;
    }
    return counts;
  }, [schedules]);

  const filteredScheduleIds = useMemo(
    () => new Set(filteredSchedules.map((s) => s.id)),
    [filteredSchedules]
  );

  const lineFilteredCompletions = useMemo(
    () => filteredCompletions.filter((c) => filteredScheduleIds.has(c.assemblyScheduleId)),
    [filteredCompletions, filteredScheduleIds]
  );

  const completionsByScheduleId = useMemo(() => {
    const map = new Map<string, ValveAssemblyCompletion[]>();
    for (const c of lineFilteredCompletions) {
      const list = map.get(c.assemblyScheduleId);
      if (list) list.push(c);
      else map.set(c.assemblyScheduleId, [c]);
    }
    return map;
  }, [lineFilteredCompletions]);

  const exportContextRef = useRef({
    filteredSchedules,
    lineFilteredCompletions,
    scheduleById,
    listLineTab,
    completionFilterFrom,
    completionFilterTo,
    primaryCategories,
    allCategories,
  });
  exportContextRef.current = {
    filteredSchedules,
    lineFilteredCompletions,
    scheduleById,
    listLineTab,
    completionFilterFrom,
    completionFilterTo,
    primaryCategories,
    allCategories,
  };

  const exportPlanListToExcel = useCallback(() => {
    const ctx = exportContextRef.current;
    downloadValveAssemblyPlanListXlsx(ctx.filteredSchedules, {
      lineTabLabel: assemblyScheduleLineListTabLabel(ctx.listLineTab),
      primaryCategories: ctx.primaryCategories,
      allCategories: ctx.allCategories,
    });
  }, []);

  const exportCompletionListToExcel = useCallback(() => {
    const ctx = exportContextRef.current;
    downloadValveAssemblyCompletionListXlsx(
      ctx.lineFilteredCompletions,
      ctx.scheduleById,
      {
        lineTabLabel: assemblyScheduleLineListTabLabel(ctx.listLineTab),
        completionFilterFrom: ctx.completionFilterFrom,
        completionFilterTo: ctx.completionFilterTo,
        primaryCategories: ctx.primaryCategories,
        allCategories: ctx.allCategories,
      }
    );
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (forAdmin) {
        await ensureFirebaseAuthForAdmin();
      }
      setSubscriptionEpoch((n) => n + 1);
    } catch (e) {
      console.error(e);
      setRefreshing(false);
    }
  }, [forAdmin]);

  useEffect(() => {
    if (!refreshing) return;
    if (categoriesReady && listReady && completionsReady) {
      setRefreshing(false);
    }
  }, [refreshing, categoriesReady, listReady, completionsReady]);

  useEffect(() => {
    let cancelled = false;
    setFirebaseAuthReady(false);
    void (async () => {
      try {
        if (forAdmin) {
          await ensureFirebaseAuthForAdmin();
        } else {
          await ensureFirebaseAuthForPublicFirestore();
        }
        if (!cancelled) setFirebaseAuthReady(true);
      } catch (e) {
        console.error('조립 일정 Firebase 인증 준비 오류:', e);
        if (!cancelled) {
          setFirebaseAuthReady(false);
          setListReady(true);
          setListError(
            forAdmin
              ? 'Firebase 로그인을 확인할 수 없습니다. 사용자·관리자 로그인 후 다시 시도해 주세요.'
              : '데이터를 불러오려면 로그인이 필요합니다.'
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [forAdmin, subscriptionEpoch]);

  useEffect(() => {
    if (!firebaseAuthReady || forAdmin) return;
    let unsubPrimary = () => {};
    let unsubAll = () => {};
    setPublicCategoriesReady(false);

    unsubPrimary = subscribeValveMaterialPrimaryCategories(
      (items) => {
        setPublicPrimaryCategories(items);
        setPublicCategoriesReady(true);
      },
      () => setPublicCategoriesReady(true)
    );
    unsubAll = subscribeAllValveMaterialCategories(setPublicAllCategories);

    return () => {
      unsubPrimary();
      unsubAll();
    };
  }, [forAdmin, subscriptionEpoch, firebaseAuthReady]);

  const loadAdminSchedules = useCallback(async () => {
    setListReady(false);
    try {
      const items = await fetchAdminValveAssemblySchedules();
      setSchedules(
        sortValveAssemblySchedules(items, (id) => primarySortKeyRef.current(id))
      );
      setListError('');
    } catch (e) {
      console.warn('조립 일정 API 조회 오류:', e);
      setSchedules([]);
      setListError(
        e instanceof Error && e.message.trim()
          ? e.message.trim()
          : '일정 목록을 불러오지 못했습니다.'
      );
    } finally {
      setListReady(true);
    }
  }, []);

  useEffect(() => {
    if (!firebaseAuthReady) return;

    if (forAdmin) {
      void loadAdminSchedules();
      return;
    }

    setListReady(false);
    const onData = (items: ValveAssemblySchedule[]) => {
      setSchedules(items);
      setListReady(true);
      setListError('');
    };
    const onError = () => {
      setSchedules([]);
      setListReady(true);
      setListError('일정 목록을 불러오지 못했습니다.');
    };

    return subscribeAllValveAssemblySchedules(
      (id) => primarySortKeyRef.current(id),
      onData,
      onError
    );
  }, [subscriptionEpoch, forAdmin, firebaseAuthReady, loadAdminSchedules]);

  const loadCompletions = useCallback(async () => {
    setCompletionsReady(false);
    try {
      const items = await fetchAllValveAssemblyCompletions();
      setCompletions(items);
      setCompletionsError('');
    } catch (e) {
      console.error(e);
      setCompletions([]);
      setCompletionsError('조립 완료 목록을 불러오지 못했습니다.');
    } finally {
      setCompletionsReady(true);
    }
  }, []);

  useEffect(() => {
    if (!firebaseAuthReady) return;
    void loadCompletions();
  }, [subscriptionEpoch, firebaseAuthReady, loadCompletions]);

  useEffect(() => {
    setSelectedScheduleIds(new Set());
    setListActionError('');
    setListActionSuccess('');
  }, [listLineTab]);

  const clearListActionFeedback = () => {
    setListActionError('');
    setListActionSuccess('');
  };

  const deleteScheduleOnServer = async (id: string): Promise<{ ok: boolean; message: string }> => {
    const res = await fetch('/api/admin/valve/assembly-schedules', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(await getAdminApiAuthHeader()),
      },
      body: JSON.stringify({ id, active: false }),
    });
    const data = await readResponseJsonSafe<{ message?: string }>(res);
    if (!res.ok) {
      return { ok: false, message: data?.message || '삭제에 실패했습니다.' };
    }
    return { ok: true, message: data?.message?.trim() || '삭제했습니다.' };
  };

  const toggleScheduleSelected = (id: string, checked: boolean) => {
    setSelectedScheduleIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const toggleSelectAllSchedules = (checked: boolean) => {
    setSelectedScheduleIds(checked ? new Set(filteredSchedules.map((s) => s.id)) : new Set());
  };

  const handleDeleteSchedule = async (row: ValveAssemblySchedule) => {
    if (!window.confirm(`제품 코드 「${row.valveModel}」 조립 일정을 삭제할까요?`)) return;
    clearListActionFeedback();
    setDeletingScheduleId(row.id);
    try {
      await ensureFirebaseAuthForAdmin();
      const result = await deleteScheduleOnServer(row.id);
      if (!result.ok) {
        setListActionError(result.message);
        return;
      }
      if (completeTargetId === row.id) closeCompleteModal();
      setSelectedScheduleIds((prev) => {
        if (!prev.has(row.id)) return prev;
        const next = new Set(prev);
        next.delete(row.id);
        return next;
      });
      setListActionSuccess(result.message);
      if (forAdmin) void loadAdminSchedules();
    } catch (e) {
      console.error(e);
      setListActionError('삭제에 실패했습니다.');
    } finally {
      setDeletingScheduleId(null);
    }
  };

  const handleBulkDeleteSchedules = async () => {
    if (selectedScheduleIds.size === 0) return;
    const ids = [...selectedScheduleIds];
    if (
      !window.confirm(
        `선택한 조립 계획 ${ids.length}건을 삭제할까요? 연결된 조립 출고 내역이 있으면 함께 제거되며 재고가 원복됩니다.`
      )
    ) {
      return;
    }
    clearListActionFeedback();
    setBulkDeleting(true);
    try {
      await ensureFirebaseAuthForAdmin();
      let deleted = 0;
      let lastMessage = '';
      for (const id of ids) {
        const result = await deleteScheduleOnServer(id);
        if (!result.ok) {
          setListActionError(
            deleted > 0 ? `${deleted}건 삭제 후 오류: ${result.message}` : result.message
          );
          return;
        }
        deleted += 1;
        lastMessage = result.message;
        if (completeTargetId === id) closeCompleteModal();
      }
      setSelectedScheduleIds(new Set());
      setListActionSuccess(
        deleted === 1 ? lastMessage : `선택한 조립 계획 ${deleted}건을 삭제했습니다.`
      );
      if (forAdmin) void loadAdminSchedules();
    } catch (e) {
      console.error(e);
      setListActionError('삭제에 실패했습니다.');
    } finally {
      setBulkDeleting(false);
    }
  };

  const openCompleteModal = (row: ValveAssemblySchedule) => {
    setCompleteError('');
    completeTargetSnapshotRef.current = row;
    setCompleteTargetId(row.id);
    const remaining = assemblyScheduleRemainingQuantity(row);
    setCompleteForm({
      quantity: remaining > 0 ? String(remaining) : '',
      completedOn: todayYmd(),
      memo: '',
    });
  };

  const submitCompletion = async () => {
    if (!completeTarget) return;
    setCompleteError('');
    const quantity = Number.parseInt(completeForm.quantity, 10);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setCompleteError('완료 수량은 1 이상의 정수로 입력해 주세요.');
      return;
    }
    const remaining = assemblyScheduleRemainingQuantity(completeTarget);
    if (quantity > remaining) {
      setCompleteError(`잔여 수량(${remaining})을 초과할 수 없습니다.`);
      return;
    }
    setCompleteSaving(true);
    try {
      const res = await fetch('/api/admin/valve/assembly-completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(await getAdminApiAuthHeader()),
        },
        body: JSON.stringify({
          assemblyScheduleId: completeTarget.id,
          quantity,
          completedOn: completeForm.completedOn.trim(),
          memo: completeForm.memo.trim(),
        }),
      });
      const data = await readResponseJsonSafe<{ message?: string }>(res);
      if (!res.ok) {
        setCompleteError(data?.message?.trim() || '조립 완료 등록에 실패했습니다.');
        return;
      }
      closeCompleteModal();
      void loadCompletions();
      if (forAdmin) void loadAdminSchedules();
    } catch (e) {
      console.error(e);
      setCompleteError('조립 완료 등록에 실패했습니다.');
    } finally {
      setCompleteSaving(false);
    }
  };

  const closeCompletionEditModal = useCallback(() => {
    if (completionEditSaving) return;
    setCompletionEditTarget(null);
    setCompletionEditError('');
  }, [completionEditSaving]);

  const openCompletionEditModal = (row: ValveAssemblyCompletion) => {
    setCompletionEditError('');
    setCompletionEditTarget(row);
    setCompletionEditForm({
      quantity: String(row.quantity),
      completedOn: row.completedOn || todayYmd(),
      memo: row.memo,
    });
  };

  const submitCompletionEdit = async () => {
    if (!completionEditTarget || !forAdmin) return;
    setCompletionEditError('');
    const quantity = Number.parseInt(completionEditForm.quantity, 10);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setCompletionEditError('완료 수량은 1 이상의 정수로 입력해 주세요.');
      return;
    }
    const completedOn = completionEditForm.completedOn.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(completedOn)) {
      setCompletionEditError('완료일을 선택해 주세요.');
      return;
    }
    setCompletionEditSaving(true);
    try {
      const res = await fetch('/api/admin/valve/assembly-completions', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(await getAdminApiAuthHeader()),
        },
        body: JSON.stringify({
          id: completionEditTarget.id,
          quantity,
          completedOn,
          memo: completionEditForm.memo.trim(),
        }),
      });
      const data = await readResponseJsonSafe<{ message?: string }>(res);
      if (!res.ok) {
        setCompletionEditError(data?.message?.trim() || '조립 완료 내역 수정에 실패했습니다.');
        return;
      }
      closeCompletionEditModal();
      void loadCompletions();
      if (forAdmin) void loadAdminSchedules();
    } catch (e) {
      console.error(e);
      setCompletionEditError('조립 완료 내역 수정에 실패했습니다.');
    } finally {
      setCompletionEditSaving(false);
    }
  };

  const handleDeleteCompletion = async (row: ValveAssemblyCompletion) => {
    if (
      !window.confirm(
        `완료 수량 ${row.quantity.toLocaleString()}건 · ${row.completedOn || '—'} 내역을 삭제할까요? 조립 계획의 완료·잔여 수량이 다시 계산됩니다.`
      )
    ) {
      return;
    }
    clearListActionFeedback();
    setDeletingCompletionId(row.id);
    try {
      await ensureFirebaseAuthForAdmin();
      const res = await fetch('/api/admin/valve/assembly-completions', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          ...(await getAdminApiAuthHeader()),
        },
        body: JSON.stringify({ id: row.id }),
      });
      const data = await readResponseJsonSafe<{ message?: string }>(res);
      if (!res.ok) {
        setListActionError(data?.message?.trim() || '조립 완료 내역 삭제에 실패했습니다.');
        return;
      }
      if (completionEditTarget?.id === row.id) closeCompletionEditModal();
      setListActionSuccess(data?.message?.trim() || '조립 완료 내역을 삭제했습니다.');
      void loadCompletions();
      if (forAdmin) void loadAdminSchedules();
    } catch (e) {
      console.error(e);
      setListActionError('조립 완료 내역 삭제에 실패했습니다.');
    } finally {
      setDeletingCompletionId(null);
    }
  };

  useEffect(() => {
    onBindRefresh?.(handleRefresh);
  }, [onBindRefresh, handleRefresh]);

  useEffect(() => {
    onRefreshingChange?.(refreshing);
  }, [refreshing, onRefreshingChange]);

  return (
    <div className="space-y-6">
      {!forAdmin && (
        <p className="text-sm text-gray-600">완료 수량 등록은 관리자만 할 수 있습니다. 목록은 동일하게 조회됩니다.</p>
      )}
      {listReady && !listError && schedules.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm px-4 py-3 sm:px-6">
          <nav
            className="flex flex-wrap gap-1 border-b border-gray-200 -mx-1 px-1"
            aria-label="조립 라인별 현황"
          >
            {ASSEMBLY_SCHEDULE_LINE_LIST_TABS.map((tab) => {
              const selected = listLineTab === tab;
              const count = lineTabCounts[tab];
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setListLineTab(tab)}
                  className={[
                    '-mb-px px-3 py-2 text-sm font-semibold transition-colors whitespace-nowrap border-b-2',
                    selected
                      ? 'border-blue-600 text-blue-700'
                      : 'border-transparent text-gray-600 hover:text-gray-900 hover:border-gray-300',
                  ].join(' ')}
                >
                  {assemblyScheduleLineListTabLabel(tab)}
                  <span className="ml-1 font-medium tabular-nums text-xs sm:text-sm">({count})</span>
                </button>
              );
            })}
          </nav>
          {listLineTab !== 'all' && (
            <p className="mt-2 text-xs text-gray-600">
              {assemblyScheduleLineListTabLabel(listLineTab)} 기준으로 조립 계획·완료 목록을 표시합니다.
            </p>
          )}
        </div>
      )}
      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 px-4 py-3 sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <ListSectionTitle
              title="조립 계획·완료 현황"
              count={listReady && !listError ? filteredSchedules.length : undefined}
              countSuffix={
                completionsReady && !completionsError
                  ? `· 완료 등록 ${lineFilteredCompletions.length}건`
                  : undefined
              }
            />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <ValveInlineDateFilter
                label="완료일(부터)"
                value={completionFilterFrom}
                onChange={setCompletionFilterFrom}
              />
              <ValveInlineDateFilter
                label="완료일(까지)"
                value={completionFilterTo}
                onChange={setCompletionFilterTo}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 shrink-0"
                disabled={!completionFilterFrom && !completionFilterTo}
                onClick={() => {
                  setCompletionFilterFrom('');
                  setCompletionFilterTo('');
                }}
              >
                기간 초기화
              </Button>
              {forAdmin && filteredSchedules.length > 0 && (
                <label className="inline-flex items-center gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    className="h-3.5 w-3.5 rounded border-gray-300"
                    checked={allSchedulesSelected}
                    disabled={bulkDeleting || filteredSchedules.length === 0}
                    ref={(el) => {
                      if (el) el.indeterminate = someSchedulesSelected;
                    }}
                    onChange={(e) => toggleSelectAllSchedules(e.target.checked)}
                    aria-label="조립 계획 목록 전체 선택"
                  />
                  전체 선택
                </label>
              )}
              {forAdmin && selectedScheduleIds.size > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 text-red-600 border-red-200 hover:bg-red-50"
                  disabled={bulkDeleting || Boolean(deletingScheduleId) || completeSaving}
                  onClick={() => void handleBulkDeleteSchedules()}
                >
                  {bulkDeleting ? '삭제 중…' : `선택 삭제 (${selectedScheduleIds.size}건)`}
                </Button>
              )}
              <SectionExcelDownloadButton
                disabled={!listReady || Boolean(listError) || filteredSchedules.length === 0}
                onClick={exportPlanListToExcel}
              />
              <SectionExcelDownloadButton
                disabled={
                  !completionsReady || Boolean(completionsError) || lineFilteredCompletions.length === 0
                }
                onClick={exportCompletionListToExcel}
              />
            </div>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            조립 계획별로 해당 완료 내역을 함께 표시합니다. 완료일 필터는 아래 완료 내역에만 적용됩니다.
          </p>
          {forAdmin && (
            <ValveCenteredFeedbackStack
              error={listActionError}
              success={listActionSuccess}
              className="mt-2"
            />
          )}
          {listError && (
            <p className="mt-2 text-sm text-red-600" role="alert">
              {listError}
            </p>
          )}
          {completionsError && (
            <p className="mt-2 text-sm text-red-600" role="alert">
              {completionsError}
            </p>
          )}
        </div>

        {!listReady ? (
          <p className="p-8 text-center text-gray-600">목록을 불러오는 중…</p>
        ) : schedules.length === 0 ? (
          <p className="p-8 text-center text-gray-500">등록된 조립 일정이 없습니다.</p>
        ) : filteredSchedules.length === 0 ? (
          <p className="p-8 text-center text-gray-500">
            {listLineTab === 'all'
              ? '표시할 조립 계획이 없습니다.'
              : `${assemblyScheduleLineListTabLabel(listLineTab)}에 등록된 조립 계획이 없습니다.`}
          </p>
        ) : (
          <div className="space-y-6 p-4 sm:p-6">
            {filteredSchedules.map((row, index) => {
              const scheduleCompletions = sortAssemblyCompletionsChronological(
                completionsByScheduleId.get(row.id) ?? []
              );
                  const completed = assemblyScheduleCompletedQuantity(row);
                  const remaining = assemblyScheduleRemainingQuantity(row);
                  const showCompleteAction =
                    forAdmin && row.status !== VALVE_ASSEMBLY_STATUS_CANCELLED;
                  const canComplete = showCompleteAction && remaining > 0;
                  const specParts = assemblyScheduleSpecPartCells({
                    body: row.bodyCategoryId
                      ? categoryLabel(allCategories, row.bodyCategoryId)
                      : legacySpecLabel(allCategories, row),
                    insert: row.insertCategoryId
                      ? categoryLabel(allCategories, row.insertCategoryId)
                      : '',
                    ball: row.ballCategoryId ? categoryLabel(allCategories, row.ballCategoryId) : '',
                    stem: row.stemCategoryId ? categoryLabel(allCategories, row.stemCategoryId) : '',
                    moodBolt: row.moodBoltCategoryId
                      ? categoryLabel(allCategories, row.moodBoltCategoryId)
                      : '',
                    handle: row.handleCategoryId ? categoryLabel(allCategories, row.handleCategoryId) : '',
                    color: row.handleColorCategoryId
                      ? categoryLabel(allCategories, row.handleColorCategoryId)
                      : '',
                  });
                  return (
                    <section
                      key={row.id}
                      className="overflow-hidden rounded-lg border border-gray-200 shadow-sm"
                      aria-label={`조립 계획 ${index + 1} · ${row.valveModel}`}
                    >
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-gray-200 bg-gray-50 px-3 py-2 text-sm font-semibold text-gray-900">
                        <span className="tabular-nums">No. {index + 1}</span>
                        <span>{row.valveModel}</span>
                        {row.customerOrderRef ? <span>{row.customerOrderRef}</span> : null}
                        <span className="tabular-nums">
                          계획 {row.quantity} · 완료 {completed} · 잔여{' '}
                          <span className={remaining > 0 ? 'text-blue-700' : 'text-gray-900'}>
                            {remaining}
                          </span>
                        </span>
                      </div>
                      <div className={VALVE_TABLE_SHELL_ASM_SCHEDULE_STATUS}>
                        <table className={VALVE_ASSEMBLY_SCHEDULE_STATUS_TABLE_CLASS}>
                          <thead className={VALVE_TABLE_THEAD}>
                            <AssemblyPlanTableHeadRow forAdmin={forAdmin} />
                          </thead>
                          <tbody>
                  <tr className="hover:bg-gray-50/80">
                    {forAdmin && (
                      <td className={asmScheduleStatusListTd('select')}>
                        <input
                          type="checkbox"
                          className="h-3.5 w-3.5 rounded border-gray-300"
                          checked={selectedScheduleIds.has(row.id)}
                          disabled={bulkDeleting || deletingScheduleId === row.id}
                          onChange={(e) => toggleScheduleSelected(row.id, e.target.checked)}
                          aria-label={`${index + 1}번 조립 계획 선택`}
                        />
                      </td>
                    )}
                    <td className={asmScheduleStatusListTd('no', 'text-gray-900')}>{index + 1}</td>
                    <td
                      className={asmScheduleStatusListTd('registered', 'text-gray-700 tabular-nums')}
                      title={row.createdAtMs ? formatCreatedAt(row.createdAtMs) : undefined}
                    >
                      {formatCreatedDateCompact(row.createdAtMs)}
                    </td>
                    <td className={asmScheduleStatusListTd('reason')}>
                      {VALVE_ASSEMBLY_REASON_LABELS[row.reason]}
                    </td>
                    <td className={asmScheduleStatusListTd('customer')} title={row.customerOrderRef}>
                      {row.customerOrderRef}
                    </td>
                    <td
                      className={asmScheduleStatusListTd('product', 'text-gray-900')}
                      title={categoryLabel(primaryCategories, row.primaryCategoryId)}
                    >
                      {categoryLabel(primaryCategories, row.primaryCategoryId)}
                    </td>
                    <td
                      className={asmScheduleStatusListTd('code', 'font-medium text-gray-900')}
                      title={row.valveModel}
                    >
                      {row.valveModel}
                    </td>
                    <td className={asmScheduleStatusListTd('qty', 'text-gray-900')}>{row.quantity}</td>
                    <td className={asmScheduleStatusListTd('qty', 'text-gray-900')}>{completed}</td>
                    <td
                      className={asmScheduleStatusListTd(
                        'qty',
                        remaining > 0 ? 'font-medium text-blue-700' : 'text-gray-500'
                      )}
                    >
                      {remaining}
                    </td>
                    <td className={asmScheduleStatusListTd('part', 'text-gray-700')} title={specParts.body}>
                      {specParts.body}
                    </td>
                    <td className={asmScheduleStatusListTd('part', 'text-gray-700')} title={specParts.insert}>
                      {specParts.insert}
                    </td>
                    <td className={asmScheduleStatusListTd('part', 'text-gray-700')} title={specParts.ball}>
                      {specParts.ball}
                    </td>
                    <td className={asmScheduleStatusListTd('part', 'text-gray-700')} title={specParts.stem}>
                      {specParts.stem}
                    </td>
                    <td className={asmScheduleStatusListTd('part', 'text-gray-700')} title={specParts.moodBolt}>
                      {specParts.moodBolt}
                    </td>
                    <td className={asmScheduleStatusListTd('part', 'text-gray-700')} title={specParts.handle}>
                      {specParts.handle}
                    </td>
                    <td className={asmScheduleStatusListTd('part', 'text-gray-700')} title={specParts.color}>
                      {specParts.color}
                    </td>
                    <td
                      className={asmScheduleStatusListTd(
                        'date',
                        overlappingPlannedDateIds.has(row.id) ? 'font-medium text-red-600' : 'text-gray-900'
                      )}
                      title={row.plannedDateStart || row.plannedDate}
                    >
                      {formatPlanDateCompact(row.plannedDateStart || row.plannedDate)}
                    </td>
                    <td
                      className={asmScheduleStatusListTd(
                        'dateEnd',
                        overlappingPlannedDateIds.has(row.id) ? 'font-medium text-red-600' : 'text-gray-900'
                      )}
                      title={row.plannedDateEnd}
                    >
                      {formatPlanDateCompact(row.plannedDateEnd)}
                    </td>
                    <td className={asmScheduleStatusListTd('memo')}>
                      <button
                        type="button"
                        className="text-xs font-medium text-blue-600 hover:underline disabled:cursor-default disabled:text-gray-300 disabled:no-underline sm:text-sm"
                        disabled={!row.memo.trim()}
                        onClick={() => setMemoPreview(row.memo)}
                      >
                        보기
                      </button>
                    </td>
                    {forAdmin && (
                      <td className={asmScheduleStatusListTd('actions')}>
                        <div className="inline-flex flex-row flex-nowrap items-center justify-center gap-1.5">
                          {showCompleteAction ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 shrink-0 whitespace-nowrap px-2 text-xs sm:text-sm"
                              disabled={
                                !canComplete || bulkDeleting || deletingScheduleId === row.id
                              }
                              title={
                                !canComplete
                                  ? remaining <= 0
                                    ? '잔여 수량이 없어 추가 완료 등록을 할 수 없습니다. 아래 완료 내역에서 수정하세요.'
                                    : undefined
                                  : undefined
                              }
                              onClick={(e) => {
                                e.stopPropagation();
                                if (!canComplete) return;
                                openCompleteModal(row);
                              }}
                            >
                              완료
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 shrink-0 whitespace-nowrap px-2 text-xs text-red-600 border-red-200 hover:bg-red-50"
                            disabled={
                              bulkDeleting || (deletingScheduleId != null && deletingScheduleId !== row.id)
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeleteSchedule(row);
                            }}
                          >
                            {deletingScheduleId === row.id ? '…' : '삭제'}
                          </Button>
                        </div>
                      </td>
                    )}
                  </tr>
                          </tbody>
                        </table>
                      </div>
                      <div className="border-t border-gray-200 bg-gray-50/40 px-3 py-3 sm:px-4">
                        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-600">
                          조립 완료 내역
                          <span className="ml-1 font-normal normal-case text-gray-500">
                            ({scheduleCompletions.length}건)
                          </span>
                        </h3>
                        {!completionsReady ? (
                          <p className="py-2 text-center text-sm text-gray-500">완료 내역을 불러오는 중…</p>
                        ) : scheduleCompletions.length === 0 ? (
                          <p className="py-2 text-center text-sm text-gray-500">
                            {completionFilterFrom || completionFilterTo
                              ? '선택한 기간에 해당하는 완료 내역이 없습니다.'
                              : '등록된 조립 완료 내역이 없습니다.'}
                          </p>
                        ) : (
                          <div className={`${VALVE_TABLE_SHELL} -mx-1 sm:mx-0`}>
                            <table className={`${VALVE_TABLE_CLASS} min-w-[28rem]`}>
                              <thead className={VALVE_TABLE_THEAD}>
                                <tr>
                                  <th className={asmScheduleStatusListTh('no')}>No.</th>
                                  <th className={asmScheduleStatusListTh('registered')}>완료 등록일</th>
                                  <th className={asmScheduleStatusListTh('qty')}>미완료</th>
                                  <th className={asmScheduleStatusListTh('qty')}>완료</th>
                                  <th className={asmScheduleStatusListTh('qty')}>잔여</th>
                                  <th className={asmScheduleStatusListTh('memo', 'font-normal')}>비고</th>
                                  {forAdmin && (
                                    <th className={asmScheduleStatusListTh('actions', 'font-normal')}>관리</th>
                                  )}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-gray-100">
                                {scheduleCompletions.map((compRow, compIndex) => {
                                  const remainingQty = completionRowRemainingQuantity(compRow, row);
                                  const uncompletedBefore = completionRowUncompletedBeforeEntry(compRow, row);
                                  return (
                                    <tr key={compRow.id} className="bg-white hover:bg-gray-50/80">
                                      <td className={asmScheduleStatusListTd('no', 'text-gray-900')}>
                                        {compIndex + 1}
                                      </td>
                                      <td
                                        className={asmScheduleStatusListTd(
                                          'registered',
                                          'text-gray-700 tabular-nums'
                                        )}
                                        title={
                                          compRow.createdAtMs
                                            ? `시스템 등록: ${formatCreatedAt(compRow.createdAtMs)}`
                                            : undefined
                                        }
                                      >
                                        {compRow.completedOn ? formatPlanDateCompact(compRow.completedOn) : ''}
                                      </td>
                                      <td className={asmScheduleStatusListTd('qty', 'text-gray-900')}>
                                        {uncompletedBefore}
                                      </td>
                                      <td
                                        className={asmScheduleStatusListTd('qty', 'text-gray-900')}
                                        title={
                                          compRow.scheduleCompletedQuantityAfter != null &&
                                          compRow.scheduleCompletedQuantityAfter !== compRow.quantity
                                            ? `등록 후 누적 ${compRow.scheduleCompletedQuantityAfter.toLocaleString()}`
                                            : undefined
                                        }
                                      >
                                        {compRow.quantity}
                                      </td>
                                      <td
                                        className={asmScheduleStatusListTd(
                                          'qty',
                                          remainingQty > 0 ? 'font-medium text-blue-700' : 'text-gray-500'
                                        )}
                                      >
                                        {remainingQty}
                                      </td>
                                      <td className={asmScheduleStatusListTd('memo')}>
                                        {compRow.memo.trim() ? (
                                          <button
                                            type="button"
                                            className="text-xs font-medium text-blue-600 hover:underline sm:text-sm"
                                            onClick={() => setMemoPreview(compRow.memo)}
                                          >
                                            보기
                                          </button>
                                        ) : null}
                                      </td>
                                      {forAdmin && (
                                        <td className={asmScheduleStatusListTd('actions')}>
                                          <div className="inline-flex flex-row flex-nowrap items-center gap-1.5">
                                            <Button
                                              type="button"
                                              variant="outline"
                                              size="sm"
                                              className="h-7 shrink-0 whitespace-nowrap px-2 text-xs sm:text-sm"
                                              disabled={
                                                deletingCompletionId != null ||
                                                completionEditSaving
                                              }
                                              onClick={() => openCompletionEditModal(compRow)}
                                            >
                                              수정
                                            </Button>
                                            <Button
                                              type="button"
                                              variant="outline"
                                              size="sm"
                                              className="h-7 shrink-0 whitespace-nowrap px-2 text-xs sm:text-sm text-red-600 border-red-200 hover:bg-red-50"
                                              disabled={
                                                deletingCompletionId != null ||
                                                completionEditSaving
                                              }
                                              onClick={() => void handleDeleteCompletion(compRow)}
                                            >
                                              {deletingCompletionId === compRow.id ? '…' : '삭제'}
                                            </Button>
                                          </div>
                                        </td>
                                      )}
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </section>
                  );
                })}
          </div>
        )}
      </div>

      {forAdmin && completionEditTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4"
          role="dialog"
          aria-modal="true"
          onMouseDown={(e) => {
            if (e.target !== e.currentTarget) return;
            closeCompletionEditModal();
          }}
        >
          <div
            className="relative w-full max-w-md rounded-lg bg-white shadow-xl"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-gray-200 px-4 py-3">
              <h3 className="text-base font-semibold text-gray-900">조립 완료 내역 수정</h3>
              <p className="mt-1 text-sm text-gray-600">
                {completionEditTarget.valveModel} · 계획{' '}
                <span className="font-medium tabular-nums">
                  {completionRowPlannedQuantity(completionEditTarget, scheduleById.get(completionEditTarget.assemblyScheduleId))}
                </span>
              </p>
            </div>
            <form
              className="space-y-4 px-4 py-4"
              onSubmit={(e) => {
                e.preventDefault();
                void submitCompletionEdit();
              }}
            >
              <Input
                label="이번 완료 수량"
                type="number"
                min={1}
                required
                value={completionEditForm.quantity}
                onChange={(e) => setCompletionEditForm((p) => ({ ...p, quantity: e.target.value }))}
              />
              <DateInput
                label="완료일"
                required
                value={completionEditForm.completedOn}
                onChange={(e) => setCompletionEditForm((p) => ({ ...p, completedOn: e.target.value }))}
              />
              <Input
                label="비고 (선택)"
                value={completionEditForm.memo}
                onChange={(e) => setCompletionEditForm((p) => ({ ...p, memo: e.target.value }))}
              />
              <p className="text-xs text-gray-500">
                수량·완료일을 바꾸면 같은 조립 계획의 누적 완료·잔여와 계획 목록 수량이 함께 갱신됩니다.
              </p>
              {completionEditError && (
                <p className="text-sm text-red-600" role="alert">
                  {completionEditError}
                </p>
              )}
              <div className="flex justify-end gap-2 border-t border-gray-100 pt-3">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={completionEditSaving}
                  onClick={closeCompletionEditModal}
                >
                  취소
                </Button>
                <Button type="submit" size="sm" disabled={completionEditSaving}>
                  {completionEditSaving ? '저장 중…' : '저장'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {completeTargetId && completeTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4"
          role="dialog"
          aria-modal="true"
          onMouseDown={(e) => {
            if (e.target !== e.currentTarget) return;
            closeCompleteModal();
          }}
        >
          <div
            className="relative w-full max-w-md rounded-lg bg-white shadow-xl"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-gray-200 px-4 py-3">
              <h3 className="text-base font-semibold text-gray-900">조립 완료 등록</h3>
              <p className="mt-1 text-sm text-gray-600">
                {completeTarget.valveModel} · 잔여{' '}
                <span className="font-medium tabular-nums">
                  {assemblyScheduleRemainingQuantity(completeTarget)}
                </span>
              </p>
            </div>
            <form
              className="space-y-4 px-4 py-4"
              onSubmit={(e) => {
                e.preventDefault();
                void submitCompletion();
              }}
            >
              <Input
                label="완료 수량"
                type="number"
                min={1}
                required
                value={completeForm.quantity}
                onChange={(e) => setCompleteForm((p) => ({ ...p, quantity: e.target.value }))}
              />
              <DateInput
                label="완료일"
                required
                value={completeForm.completedOn}
                onChange={(e) => setCompleteForm((p) => ({ ...p, completedOn: e.target.value }))}
              />
              <Input
                label="비고 (선택)"
                value={completeForm.memo}
                onChange={(e) => setCompleteForm((p) => ({ ...p, memo: e.target.value }))}
              />
              {completeError && (
                <p className="text-sm text-red-600" role="alert">
                  {completeError}
                </p>
              )}
              <div className="flex justify-end gap-2 border-t border-gray-100 pt-3">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={completeSaving}
                  onClick={closeCompleteModal}
                >
                  취소
                </Button>
                <Button type="submit" size="sm" disabled={completeSaving}>
                  {completeSaving ? '등록 중…' : '등록'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {memoPreview !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setMemoPreview(null)}
        >
          <div
            className="relative flex max-h-[80vh] w-full max-w-lg flex-col rounded-lg bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
              <h3 className="text-base font-semibold text-gray-900">비고</h3>
              <button
                type="button"
                className="rounded p-1 text-gray-500 hover:bg-gray-100"
                aria-label="닫기"
                onClick={() => setMemoPreview(null)}
              >
                <span className="text-xl leading-none">×</span>
              </button>
            </div>
            <div className="overflow-y-auto px-4 py-4">
              {memoPreview.trim() ? (
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-900">{memoPreview}</p>
              ) : (
                <p className="text-sm text-gray-400">비고가 없습니다.</p>
              )}
            </div>
            <div className="border-t border-gray-200 px-4 py-3 text-right">
              <Button type="button" variant="secondary" size="sm" onClick={() => setMemoPreview(null)}>
                닫기
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}