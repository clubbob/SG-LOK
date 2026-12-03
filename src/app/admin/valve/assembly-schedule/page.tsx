'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { ensureFirebaseAuthForAdmin } from '@/lib/ensureFirebaseAuthForAdmin';
import { getAdminApiAuthHeader } from '@/lib/production/fetchProductionMachines';
import { readResponseJsonSafe } from '@/lib/utils';
import { Button, DateInput, Input } from '@/components/ui';
import { ValveCenteredFeedbackStack } from '@/components/valve/ValveCenteredFeedbackBanner';
import {
  assemblySecondaryLabels,
  assemblyTertiaryOptions,
  findSecondaryCategory,
  inferMissingBallValveAssemblyCategoryIds,
  isBallValveAssemblyPrimary,
  sortedChildren,
} from '@/lib/valve/valveAssemblySpec';
import { useEnsureBallAssemblyPartOptions } from '@/lib/valve/useEnsureBallAssemblyPartOptions';
import { useAdminValveMaterialCategories } from '@/lib/valve/useAdminValveMaterialCategories';
import { valveMaterialPrimarySkipsSecondary } from '@/lib/valve/valveMaterialCategorySeedData';
import { valveMaterialSelectClassName, type ValveMaterialCategory } from '@/lib/valve/valveMaterialCategory';
import {
  handleReceiptRequiresColorPair,
  validateAssemblyScheduleMaterialOutbound,
} from '@/lib/valve/valveMaterialCategoryAssemblyUi';
import {
  VALVE_ADMIN_FORM_ACTIONS_COL,
  VALVE_ADMIN_FORM_FOOTER_GRID,
  VALVE_ADMIN_FORM_MEMO_COL,
} from '@/lib/valve/valveAdminFormLayout';
import { assemblyScheduleSpecPartCells } from '@/lib/valve/valveMaterialStock';
import {
  VALVE_ASSEMBLY_SCHEDULE_REGISTER_LIST_COLGROUP_SPEC_SPLIT,
  VALVE_ASSEMBLY_SCHEDULE_REGISTER_TABLE_CLASS,
  VALVE_TABLE_SHELL_ASM_SCHEDULE_REGISTER,
  VALVE_ASM_REGISTER_CELL_INNER,
  VALVE_TABLE_THEAD,
  asmScheduleRegisterListTd,
  asmScheduleRegisterListTh,
} from '@/lib/valve/valveMaterialReceiptHistoryTableClasses';
import { VALVE_ASSEMBLY_FORM_LABELS, VALVE_ASSEMBLY_LIST_HEADERS } from '@/lib/valve/valveProductComposition';
import { subscribeAllValveAssemblySchedules } from '@/lib/valve/valveAssemblyScheduleClient';
import {
  assemblyScheduleIdsWithOverlappingPlannedDates,
  VALVE_ASSEMBLY_LINE_OPTIONS,
  VALVE_ASSEMBLY_LINE_LABELS,
  VALVE_ASSEMBLY_LINE_1,
  VALVE_ASSEMBLY_LINE_2,
  VALVE_ASSEMBLY_LINE_3,
  assemblyScheduleLineListTabLabel,
  filterAssemblySchedulesByLineTab,
  VALVE_ASSEMBLY_REASON_LABELS,
  type AssemblyScheduleLineListTab,
  VALVE_ASSEMBLY_REASON_ORDER,
  VALVE_ASSEMBLY_REASON_STOCK,
  type ValveAssemblyLine,
  type ValveAssemblySchedule,
  type ValveAssemblyScheduleReason,
} from '@/lib/valve/valveAssemblySchedule';

type AssemblyScheduleFormReason = ValveAssemblyScheduleReason | '';
type AssemblyScheduleFormLine = ValveAssemblyLine | '';

const ASSEMBLY_SCHEDULE_LINE_LIST_TABS: AssemblyScheduleLineListTab[] = [
  'all',
  VALVE_ASSEMBLY_LINE_1,
  VALVE_ASSEMBLY_LINE_2,
  VALVE_ASSEMBLY_LINE_3,
];

const EMPTY_FORM = {
  primaryCategoryId: '',
  bodyCategoryId: '',
  ballCategoryId: '',
  insertCategoryId: '',
  stemCategoryId: '',
  moodBoltCategoryId: '',
  handleCategoryId: '',
  handleColorCategoryId: '',
  quantity: '',
  assemblyLine: '' as AssemblyScheduleFormLine,
  plannedDateStart: '',
  plannedDateEnd: '',
  reason: '' as AssemblyScheduleFormReason,
  customerOrderRef: '',
  valveModel: '',
  memo: '',
};

/** 1차 Valve 변경 시에만 비우는 2~6차 사양 */
const EMPTY_SPEC_FIELDS = {
  bodyCategoryId: '',
  ballCategoryId: '',
  insertCategoryId: '',
  stemCategoryId: '',
  moodBoltCategoryId: '',
  handleCategoryId: '',
  handleColorCategoryId: '',
} as const;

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

function formatCreatedDateCompact(ms: number): string {
  if (!ms) return '';
  const d = new Date(ms);
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yy}.${mm}.${dd}`;
}

/** 조립 일정 YYYY-MM-DD → yy.mm.dd (목록 열 너비·겹침 방지) */
function formatPlannedDateCompact(iso: string): string {
  const s = iso.trim();
  if (!s) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return `${m[1].slice(-2)}.${m[2]}.${m[3]}`;
  return s.length > 8 ? s.slice(2).replace(/-/g, '.') : s;
}

function legacySpecLabel(
  items: ValveMaterialCategory[],
  row: ValveAssemblySchedule
): string {
  const parts = [
    categoryLabel(items, row.secondaryCategoryId),
    categoryLabel(items, row.tertiaryCategoryId),
    categoryLabel(items, row.quaternaryCategoryId),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' / ') : '';
}

export default function AdminValveAssemblySchedulePage() {
  const [form, setForm] = useState(EMPTY_FORM);
  const [schedules, setSchedules] = useState<ValveAssemblySchedule[]>([]);
  const [listReady, setListReady] = useState(false);
  const [listError, setListError] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [listActionError, setListActionError] = useState('');
  const [listActionSuccess, setListActionSuccess] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [subscriptionEpoch, setSubscriptionEpoch] = useState(0);
  const [firebaseAuthReady, setFirebaseAuthReady] = useState(false);
  const [memoPreview, setMemoPreview] = useState<string | null>(null);
  const [selectedScheduleIds, setSelectedScheduleIds] = useState<Set<string>>(() => new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [deletingScheduleId, setDeletingScheduleId] = useState<string | null>(null);
  const [listLineTab, setListLineTab] = useState<AssemblyScheduleLineListTab>('all');

  const { allCategories, primaryCategories, categoriesReady } = useAdminValveMaterialCategories(
    subscriptionEpoch,
    firebaseAuthReady
  );

  const clearListActionFeedback = () => {
    setListActionError('');
    setListActionSuccess('');
  };

  const primaryLabel = useMemo(
    () => categoryLabel(primaryCategories, form.primaryCategoryId),
    [form.primaryCategoryId, primaryCategories]
  );

  const primarySortKey = useMemo(() => {
    const order = new Map(primaryCategories.map((c, i) => [c.id, c.sortOrder ?? i]));
    return (primaryCategoryId: string) => order.get(primaryCategoryId) ?? 9999;
  }, [primaryCategories]);

  const overlappingPlannedDateIds = useMemo(
    () => assemblyScheduleIdsWithOverlappingPlannedDates(schedules),
    [schedules]
  );

  const filteredSchedules = useMemo(
    () => filterAssemblySchedulesByLineTab(schedules, listLineTab),
    [schedules, listLineTab]
  );

  const lineTabCounts = useMemo(() => {
    const counts = {} as Record<AssemblyScheduleLineListTab, number>;
    for (const tab of ASSEMBLY_SCHEDULE_LINE_LIST_TABS) {
      counts[tab] = filterAssemblySchedulesByLineTab(schedules, tab).length;
    }
    return counts;
  }, [schedules]);

  const allSchedulesSelected =
    filteredSchedules.length > 0 &&
    filteredSchedules.every((s) => selectedScheduleIds.has(s.id));
  const someSchedulesSelected =
    filteredSchedules.some((s) => selectedScheduleIds.has(s.id)) && !allSchedulesSelected;

  useEffect(() => {
    const valid = new Set(filteredSchedules.map((s) => s.id));
    setSelectedScheduleIds((prev) => {
      const next = new Set([...prev].filter((id) => valid.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [filteredSchedules]);

  useEffect(() => {
    setSelectedScheduleIds(new Set());
  }, [listLineTab]);

  const primarySkipsSecondary = useMemo(
    () => valveMaterialPrimarySkipsSecondary(primaryLabel),
    [primaryLabel]
  );

  const assemblySecLabels = useMemo(() => assemblySecondaryLabels(primaryLabel), [primaryLabel]);

  const bodyOptions = useMemo(() => {
    if (!form.primaryCategoryId || primarySkipsSecondary) return [];
    const sec = findSecondaryCategory(allCategories, form.primaryCategoryId, assemblySecLabels.body);
    return sec ? sortedChildren(allCategories, sec.id) : [];
  }, [allCategories, assemblySecLabels.body, form.primaryCategoryId, primarySkipsSecondary]);

  const ballOptions = useMemo(() => {
    if (!form.primaryCategoryId || primarySkipsSecondary) return [];
    return assemblyTertiaryOptions(allCategories, form.primaryCategoryId, primaryLabel, 'ball');
  }, [allCategories, form.primaryCategoryId, primaryLabel, primarySkipsSecondary]);

  useEnsureBallAssemblyPartOptions(
    form.primaryCategoryId,
    primaryLabel,
    allCategories,
    primarySkipsSecondary
  );

  const insertOptions = useMemo(() => {
    if (!form.primaryCategoryId || primarySkipsSecondary) return [];
    const sec = findSecondaryCategory(allCategories, form.primaryCategoryId, assemblySecLabels.insert);
    return sec ? sortedChildren(allCategories, sec.id) : [];
  }, [allCategories, assemblySecLabels.insert, form.primaryCategoryId, primarySkipsSecondary]);

  const stemOptions = useMemo(() => {
    if (!form.primaryCategoryId || primarySkipsSecondary) return [];
    const sec = findSecondaryCategory(allCategories, form.primaryCategoryId, assemblySecLabels.stem);
    return sec ? sortedChildren(allCategories, sec.id) : [];
  }, [allCategories, assemblySecLabels.stem, form.primaryCategoryId, primarySkipsSecondary]);

  const moodBoltOptions = useMemo(() => {
    if (!form.primaryCategoryId || primarySkipsSecondary) return [];
    return assemblyTertiaryOptions(allCategories, form.primaryCategoryId, primaryLabel, 'moodBolt');
  }, [allCategories, form.primaryCategoryId, primaryLabel, primarySkipsSecondary]);

  const handleOptions = useMemo(() => {
    if (!form.primaryCategoryId || primarySkipsSecondary) return [];
    const sec = findSecondaryCategory(allCategories, form.primaryCategoryId, assemblySecLabels.handle);
    return sec ? sortedChildren(allCategories, sec.id) : [];
  }, [allCategories, assemblySecLabels.handle, form.primaryCategoryId, primarySkipsSecondary]);

  const handleColorOptions = useMemo(() => {
    if (!form.handleCategoryId) return [];
    return sortedChildren(allCategories, form.handleCategoryId);
  }, [allCategories, form.handleCategoryId]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    clearListActionFeedback();
    setListReady(false);
    try {
      await ensureFirebaseAuthForAdmin();
      setSubscriptionEpoch((n) => n + 1);
    } catch (e) {
      console.error(e);
      setRefreshing(false);
      setListReady(true);
    }
  }, []);

  useEffect(() => {
    if (!refreshing) return;
    if (categoriesReady && listReady) {
      setRefreshing(false);
    }
  }, [refreshing, categoriesReady, listReady]);

  useEffect(() => {
    let cancelled = false;
    setFirebaseAuthReady(false);
    void (async () => {
      try {
        await ensureFirebaseAuthForAdmin();
        if (!cancelled) setFirebaseAuthReady(true);
      } catch (e) {
        console.error('조립 일정 Firebase 인증 준비 오류:', e);
        if (!cancelled) {
          setFirebaseAuthReady(false);
          setListReady(true);
          setListError(
            'Firebase 로그인을 확인할 수 없습니다. 사용자·관리자 로그인 후 다시 시도해 주세요.'
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [subscriptionEpoch]);

  useEffect(() => {
    if (!firebaseAuthReady) return;
    setListReady(false);
    const onData = (items: ValveAssemblySchedule[]) => {
      setSchedules(items);
      setListReady(true);
      setListError('');
    };
    const onError = () => {
      setSchedules([]);
      setListReady(true);
      setListError(
        '일정 목록을 불러오지 못했습니다. Firestore 규칙 valveAssemblySchedules를 확인해 주세요.'
      );
    };

    return subscribeAllValveAssemblySchedules(primarySortKey, onData, onError);
  }, [subscriptionEpoch, primarySortKey, firebaseAuthReady]);

  const authHeaders = async () => ({
    'Content-Type': 'application/json',
    ...(await getAdminApiAuthHeader()),
  });

  const resetRegistrationForm = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setError('');
    setSuccess('');
  };

  /** 수정 저장 후 — 등록 폼의 1차 Valve만 유지 */
  const resetFormExceptPrimary = () => {
    setForm((prev) => ({
      ...EMPTY_FORM,
      primaryCategoryId: prev.primaryCategoryId,
    }));
    setEditingId(null);
    setError('');
    setSuccess('');
  };

  const handlePrimaryChange = (id: string) => {
    setEditingId(null);
    setForm((prev) => ({
      ...prev,
      primaryCategoryId: id,
      ...EMPTY_SPEC_FIELDS,
    }));
    setError('');
    setSuccess('');
    clearListActionFeedback();
  };

  const handleHandleChange = (id: string) => {
    setEditingId(null);
    setForm((prev) => ({
      ...prev,
      handleCategoryId: id,
      handleColorCategoryId: '',
    }));
  };

  const validateForm = (): boolean => {
    if (!form.reason) {
      setError('목적을 선택해 주세요.');
      return false;
    }
    if (form.reason === VALVE_ASSEMBLY_REASON_ORDER && !form.customerOrderRef.trim()) {
      setError('목적이 주문인 경우 고객사를 입력해 주세요.');
      return false;
    }
    if (!form.valveModel.trim()) {
      setError('제품 코드를 입력해 주세요.');
      return false;
    }
    if (!form.quantity.trim()) {
      setError('수량을 입력해 주세요.');
      return false;
    }
    const qty = Number.parseInt(form.quantity, 10);
    if (!Number.isInteger(qty) || qty <= 0) {
      setError('수량은 1 이상의 정수로 입력해 주세요.');
      return false;
    }
    if (!form.assemblyLine) {
      setError('조립 라인을 선택해 주세요.');
      return false;
    }
    if (!form.primaryCategoryId) {
      setError(`${VALVE_ASSEMBLY_FORM_LABELS.valveType}을 선택해 주세요.`);
      return false;
    }
    if (!primarySkipsSecondary) {
      if (!form.bodyCategoryId) {
        setError(`${VALVE_ASSEMBLY_FORM_LABELS.body} 사양을 선택해 주세요.`);
        return false;
      }
      if (!form.ballCategoryId) {
        setError(`${VALVE_ASSEMBLY_FORM_LABELS.ball} 사양을 선택해 주세요.`);
        return false;
      }
      if (!form.insertCategoryId) {
        setError(`${VALVE_ASSEMBLY_FORM_LABELS.insert} 사양을 선택해 주세요.`);
        return false;
      }
      if (!form.stemCategoryId) {
        setError(`${VALVE_ASSEMBLY_FORM_LABELS.stem} 사양을 선택해 주세요.`);
        return false;
      }
      if (!form.moodBoltCategoryId) {
        setError(`${VALVE_ASSEMBLY_FORM_LABELS.moodBolt} 사양을 선택해 주세요.`);
        return false;
      }
      if (!form.handleCategoryId) {
        setError(`${VALVE_ASSEMBLY_FORM_LABELS.handle} 사양을 선택해 주세요.`);
        return false;
      }
    }
    if (!primarySkipsSecondary) {
      const specCheck = validateAssemblyScheduleMaterialOutbound(
        {
          bodyCategoryId: form.bodyCategoryId,
          ballCategoryId: form.ballCategoryId,
          insertCategoryId: form.insertCategoryId,
          stemCategoryId: form.stemCategoryId,
          moodBoltCategoryId: form.moodBoltCategoryId,
          handleCategoryId: form.handleCategoryId,
          handleColorCategoryId: form.handleColorCategoryId,
        },
        allCategories,
        { primaryCategoryId: form.primaryCategoryId }
      );
      if (!specCheck.ok) {
        setError(specCheck.message);
        return false;
      }
    }
    if (!form.plannedDateStart.trim()) {
      setError('조립 일정(시작)을 입력해 주세요.');
      return false;
    }
    if (!form.plannedDateEnd.trim()) {
      setError('조립 일정(종료)을 입력해 주세요.');
      return false;
    }
    if (form.plannedDateEnd < form.plannedDateStart) {
      setError('조립 일정(종료)은 시작일 이후여야 합니다.');
      return false;
    }
    return true;
  };

  const buildPayload = () => ({
    primaryCategoryId: form.primaryCategoryId,
    bodyCategoryId: primarySkipsSecondary ? null : form.bodyCategoryId || null,
    ballCategoryId: primarySkipsSecondary ? null : form.ballCategoryId || null,
    insertCategoryId: primarySkipsSecondary ? null : form.insertCategoryId || null,
    stemCategoryId: primarySkipsSecondary ? null : form.stemCategoryId || null,
    moodBoltCategoryId: primarySkipsSecondary ? null : form.moodBoltCategoryId || null,
    handleCategoryId: primarySkipsSecondary ? null : form.handleCategoryId || null,
    handleColorCategoryId: primarySkipsSecondary ? null : form.handleColorCategoryId || null,
    quantity: Number.parseInt(form.quantity, 10),
    assemblyLine: form.assemblyLine,
    plannedDateStart: form.plannedDateStart.trim(),
    plannedDateEnd: form.plannedDateEnd.trim(),
    reason: form.reason as ValveAssemblyScheduleReason,
    customerOrderRef: form.customerOrderRef.trim(),
    valveModel: form.valveModel.trim().toUpperCase(),
    memo: form.memo.trim(),
  });

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!validateForm()) return;

    setSaving(true);
    try {
      await ensureFirebaseAuthForAdmin();
      const headers = await authHeaders();
      const payload = buildPayload();

      if (editingId) {
        const res = await fetch('/api/admin/valve/assembly-schedules', {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ id: editingId, ...payload }),
        });
        const data = await readResponseJsonSafe<{ message?: string }>(res);
        if (!res.ok) {
          setError(data?.message || '수정에 실패했습니다.');
          return;
        }
        setSuccess('수정했습니다.');
        resetFormExceptPrimary();
      } else {
        const res = await fetch('/api/admin/valve/assembly-schedules', {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        });
        const data = await readResponseJsonSafe<{ message?: string }>(res);
        if (!res.ok) {
          setError(data?.message || '등록에 실패했습니다.');
          return;
        }
        setSuccess(data?.message?.trim() || '조립 일정을 등록했습니다.');
        resetRegistrationForm();
      }
    } catch (err) {
      console.error(err);
      setError('처리에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (row: ValveAssemblySchedule) => {
    setEditingId(row.id);
    setForm({
      primaryCategoryId: row.primaryCategoryId,
      bodyCategoryId: row.bodyCategoryId ?? '',
      ballCategoryId: row.ballCategoryId ?? '',
      insertCategoryId: row.insertCategoryId ?? '',
      stemCategoryId: row.stemCategoryId ?? '',
      moodBoltCategoryId: row.moodBoltCategoryId ?? '',
      handleCategoryId: row.handleCategoryId ?? '',
      handleColorCategoryId: row.handleColorCategoryId ?? '',
      quantity: String(row.quantity),
      assemblyLine: row.assemblyLine ?? '',
      plannedDateStart: row.plannedDateStart || row.plannedDate,
      plannedDateEnd: row.plannedDateEnd,
      reason: row.reason,
      customerOrderRef: row.customerOrderRef,
      valveModel: row.valveModel,
      memo: row.memo,
    });
    setError('');
    setSuccess('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const deleteScheduleOnServer = async (id: string): Promise<{ ok: boolean; message: string }> => {
    const headers = await authHeaders();
    const res = await fetch('/api/admin/valve/assembly-schedules', {
      method: 'PATCH',
      headers,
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

  const handleDelete = async (row: ValveAssemblySchedule) => {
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
      if (editingId === row.id) resetFormExceptPrimary();
      setSelectedScheduleIds((prev) => {
        if (!prev.has(row.id)) return prev;
        const next = new Set(prev);
        next.delete(row.id);
        return next;
      });
      setListActionSuccess(result.message);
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
            deleted > 0
              ? `${deleted}건 삭제 후 오류: ${result.message}`
              : result.message
          );
          return;
        }
        deleted += 1;
        lastMessage = result.message;
        if (editingId === id) resetFormExceptPrimary();
      }
      setSelectedScheduleIds(new Set());
      setListActionSuccess(
        deleted === 1
          ? lastMessage
          : `선택한 조립 계획 ${deleted}건을 삭제했습니다.`
      );
    } catch (e) {
      console.error(e);
      setListActionError('삭제에 실패했습니다.');
    } finally {
      setBulkDeleting(false);
    }
  };

  return (
    <div className="p-4 sm:p-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900">조립 계획 등록</h1>
          <p className="mt-1 text-sm text-gray-600">밸브 주문·재고 마련을 위한 조립 일정입니다.</p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0"
          disabled={refreshing}
          onClick={() => void handleRefresh()}
        >
          {refreshing ? '새로고침 중…' : '새로고침'}
        </Button>
      </div>

      <div className="mb-8 rounded-lg border border-gray-200 bg-white p-4 shadow-sm sm:p-6">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">
          {editingId ? '조립 계획 수정' : '조립 계획 등록'}
        </h2>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <div>
              <label htmlFor="asm-reason" className="mb-1 block text-sm font-medium text-gray-700">
                목적 <span className="text-red-600">*</span>
              </label>
              <select
                id="asm-reason"
                value={form.reason}
                onChange={(e) => {
                  const v = e.target.value;
                  setForm((p) => ({
                    ...p,
                    reason: v === '' ? '' : (v as ValveAssemblyScheduleReason),
                  }));
                }}
                className={valveMaterialSelectClassName}
                required
              >
                <option value="">선택</option>
                <option value={VALVE_ASSEMBLY_REASON_ORDER}>{VALVE_ASSEMBLY_REASON_LABELS.order}</option>
                <option value={VALVE_ASSEMBLY_REASON_STOCK}>{VALVE_ASSEMBLY_REASON_LABELS.stock}</option>
              </select>
            </div>
            <Input
              label={
                form.reason === VALVE_ASSEMBLY_REASON_ORDER ? '고객사' : '고객사 (선택)'
              }
              value={form.customerOrderRef}
              onChange={(e) => setForm((p) => ({ ...p, customerOrderRef: e.target.value }))}
              required={form.reason === VALVE_ASSEMBLY_REASON_ORDER}
            />
            <Input
              label="제품 코드"
              value={form.valveModel}
              onChange={(e) => setForm((p) => ({ ...p, valveModel: e.target.value.toUpperCase() }))}
              className="uppercase"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              required
            />
            <Input
              label="수량"
              type="number"
              min={1}
              step={1}
              value={form.quantity}
              onChange={(e) => setForm((p) => ({ ...p, quantity: e.target.value }))}
              required
            />
            <div>
              <label htmlFor="asm-line" className="mb-1 block text-sm font-medium text-gray-700">
                조립 라인 <span className="text-red-600">*</span>
              </label>
              <select
                id="asm-line"
                value={form.assemblyLine}
                onChange={(e) => {
                  const v = e.target.value;
                  setForm((p) => ({
                    ...p,
                    assemblyLine: v === '' ? '' : (v as ValveAssemblyLine),
                  }));
                }}
                className={valveMaterialSelectClassName}
                required
              >
                <option value="">선택</option>
                {VALVE_ASSEMBLY_LINE_OPTIONS.map((line) => (
                  <option key={line} value={line}>
                    {VALVE_ASSEMBLY_LINE_LABELS[line]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-8">
            <div>
              <label htmlFor="asm-primary" className="mb-1 block text-sm font-medium text-gray-700">
                {VALVE_ASSEMBLY_FORM_LABELS.valveType} <span className="text-red-600">*</span>
              </label>
              <select
                id="asm-primary"
                value={form.primaryCategoryId}
                onChange={(e) => handlePrimaryChange(e.target.value)}
                className={valveMaterialSelectClassName}
                disabled={Boolean(editingId) || !categoriesReady || primaryCategories.length === 0}
                required
              >
                <option value="">{primaryCategories.length === 0 ? '카테고리 없음' : '선택'}</option>
                {primaryCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            {!primarySkipsSecondary && (
              <>
                <div>
                  <label htmlFor="asm-body" className="mb-1 block text-sm font-medium text-gray-700">
                    {VALVE_ASSEMBLY_FORM_LABELS.body} <span className="text-red-600">*</span>
                  </label>
                    <select
                      id="asm-body"
                      value={form.bodyCategoryId}
                      onChange={(e) => setForm((p) => ({ ...p, bodyCategoryId: e.target.value }))}
                      className={valveMaterialSelectClassName}
                      disabled={Boolean(editingId) || !form.primaryCategoryId}
                    >
                      <option value="">
                        {!form.primaryCategoryId
                          ? `${VALVE_ASSEMBLY_FORM_LABELS.valveType} 선택 후`
                          : bodyOptions.length === 0
                            ? `${VALVE_ASSEMBLY_FORM_LABELS.body} 사양 없음`
                            : '선택'}
                      </option>
                      {bodyOptions.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="asm-insert" className="mb-1 block text-sm font-medium text-gray-700">
                      {VALVE_ASSEMBLY_FORM_LABELS.insert} <span className="text-red-600">*</span>
                    </label>
                    <select
                      id="asm-insert"
                      value={form.insertCategoryId}
                      onChange={(e) => setForm((p) => ({ ...p, insertCategoryId: e.target.value }))}
                      className={valveMaterialSelectClassName}
                      disabled={Boolean(editingId) || !form.primaryCategoryId}
                    >
                      <option value="">
                        {!form.primaryCategoryId
                          ? `${VALVE_ASSEMBLY_FORM_LABELS.valveType} 선택 후`
                          : insertOptions.length === 0
                            ? `${VALVE_ASSEMBLY_FORM_LABELS.insert} 사양 없음`
                            : '선택'}
                      </option>
                      {insertOptions.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="asm-ball" className="mb-1 block text-sm font-medium text-gray-700">
                      {VALVE_ASSEMBLY_FORM_LABELS.ball} <span className="text-red-600">*</span>
                    </label>
                    <select
                      id="asm-ball"
                      value={form.ballCategoryId}
                      onChange={(e) => setForm((p) => ({ ...p, ballCategoryId: e.target.value }))}
                      className={valveMaterialSelectClassName}
                      disabled={Boolean(editingId) || !form.primaryCategoryId}
                    >
                      <option value="">
                        {!form.primaryCategoryId
                          ? `${VALVE_ASSEMBLY_FORM_LABELS.valveType} 선택 후`
                          : ballOptions.length === 0
                            ? `${VALVE_ASSEMBLY_FORM_LABELS.ball} 사양 없음`
                            : '선택'}
                      </option>
                      {ballOptions.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="asm-stem" className="mb-1 block text-sm font-medium text-gray-700">
                      {VALVE_ASSEMBLY_FORM_LABELS.stem} <span className="text-red-600">*</span>
                    </label>
                    <select
                      id="asm-stem"
                      value={form.stemCategoryId}
                      onChange={(e) => {
                        const stemCategoryId = e.target.value;
                        setForm((p) => {
                          const next = { ...p, stemCategoryId };
                          if (
                            !stemCategoryId ||
                            !p.primaryCategoryId ||
                            !isBallValveAssemblyPrimary(primaryLabel)
                          ) {
                            return next;
                          }
                          const inferred = inferMissingBallValveAssemblyCategoryIds(
                            {
                              primaryCategoryId: p.primaryCategoryId,
                              stemCategoryId,
                              moodBoltCategoryId: p.moodBoltCategoryId || null,
                              handleCategoryId: p.handleCategoryId || null,
                              handleColorCategoryId: p.handleColorCategoryId || null,
                            },
                            allCategories,
                            primaryLabel
                          );
                          return {
                            ...next,
                            moodBoltCategoryId: p.moodBoltCategoryId || inferred.moodBoltCategoryId || '',
                            handleCategoryId: p.handleCategoryId || inferred.handleCategoryId || '',
                            handleColorCategoryId:
                              p.handleColorCategoryId || inferred.handleColorCategoryId || '',
                          };
                        });
                      }}
                      className={valveMaterialSelectClassName}
                      disabled={Boolean(editingId) || !form.primaryCategoryId}
                    >
                      <option value="">
                        {!form.primaryCategoryId
                          ? `${VALVE_ASSEMBLY_FORM_LABELS.valveType} 선택 후`
                          : stemOptions.length === 0
                            ? `${VALVE_ASSEMBLY_FORM_LABELS.stem} 사양 없음`
                            : '선택'}
                      </option>
                      {stemOptions.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="asm-mood-bolt" className="mb-1 block text-sm font-medium text-gray-700">
                      {VALVE_ASSEMBLY_FORM_LABELS.moodBolt} <span className="text-red-600">*</span>
                    </label>
                    <select
                      id="asm-mood-bolt"
                      value={form.moodBoltCategoryId}
                      onChange={(e) => setForm((p) => ({ ...p, moodBoltCategoryId: e.target.value }))}
                      className={valveMaterialSelectClassName}
                      disabled={!form.primaryCategoryId}
                    >
                      <option value="">
                        {!form.primaryCategoryId
                          ? `${VALVE_ASSEMBLY_FORM_LABELS.valveType} 선택 후`
                          : moodBoltOptions.length === 0
                            ? `${VALVE_ASSEMBLY_FORM_LABELS.moodBolt} 사양 없음`
                            : '선택'}
                      </option>
                      {moodBoltOptions.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="asm-handle" className="mb-1 block text-sm font-medium text-gray-700">
                      {VALVE_ASSEMBLY_FORM_LABELS.handle} <span className="text-red-600">*</span>
                    </label>
                    <select
                      id="asm-handle"
                      value={form.handleCategoryId}
                      onChange={(e) => handleHandleChange(e.target.value)}
                      className={valveMaterialSelectClassName}
                      disabled={!form.primaryCategoryId}
                    >
                      <option value="">
                        {!form.primaryCategoryId
                          ? `${VALVE_ASSEMBLY_FORM_LABELS.valveType} 선택 후`
                          : handleOptions.length === 0
                            ? `${VALVE_ASSEMBLY_FORM_LABELS.handle} 사양 없음`
                            : '선택'}
                      </option>
                      {handleOptions.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="asm-handle-color" className="mb-1 block text-sm font-medium text-gray-700">
                      {VALVE_ASSEMBLY_FORM_LABELS.color}
                      {handleReceiptRequiresColorPair(form, allCategories) && (
                        <span className="text-red-600">*</span>
                      )}
                    </label>
                    <select
                      id="asm-handle-color"
                      value={form.handleColorCategoryId}
                      onChange={(e) => setForm((p) => ({ ...p, handleColorCategoryId: e.target.value }))}
                      className={valveMaterialSelectClassName}
                      disabled={!form.primaryCategoryId || !form.handleCategoryId}
                    >
                      <option value="">
                        {!form.primaryCategoryId
                          ? `${VALVE_ASSEMBLY_FORM_LABELS.valveType} 선택 후`
                          : !form.handleCategoryId
                            ? `${VALVE_ASSEMBLY_FORM_LABELS.handle}을 먼저 선택`
                            : handleColorOptions.length === 0
                              ? `${VALVE_ASSEMBLY_FORM_LABELS.color} 없음(Navi 등)`
                              : '선택'}
                      </option>
                      {handleColorOptions.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </div>
              </>
            )}
          </div>

          <div className={VALVE_ADMIN_FORM_FOOTER_GRID}>
              <DateInput
                label="조립 일정 (시작)"
                value={form.plannedDateStart}
                onChange={(e) => setForm((p) => ({ ...p, plannedDateStart: e.target.value }))}
                required
              />
              <DateInput
                label="조립 일정 (종료)"
                value={form.plannedDateEnd}
                onChange={(e) => setForm((p) => ({ ...p, plannedDateEnd: e.target.value }))}
                required
              />
              <div className={VALVE_ADMIN_FORM_MEMO_COL}>
                <Input
                  label="비고 (선택)"
                  value={form.memo}
                  onChange={(e) => setForm((p) => ({ ...p, memo: e.target.value }))}
                />
              </div>

              <div className={VALVE_ADMIN_FORM_ACTIONS_COL}>
                <Button type="submit" disabled={saving}>
                  {saving ? '저장 중…' : editingId ? '저장' : '등록'}
                </Button>
                <Button type="button" variant="secondary" disabled={saving} onClick={resetRegistrationForm}>
                  초기화
                </Button>
              </div>
            </div>

          <ValveCenteredFeedbackStack error={error} success={success} className="mt-2" />
        </form>
      </div>

      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 px-4 py-4 sm:px-6 space-y-3">
          <h2 className="text-lg font-semibold text-gray-900">조립 계획 목록</h2>
          {listReady && !listError && schedules.length > 0 && (
            <nav
              className="flex flex-wrap gap-1 border-b border-gray-200 -mx-1 px-1"
              aria-label="조립 라인별 목록"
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
                    <span className="ml-1 font-medium tabular-nums text-xs sm:text-sm">
                      ({count})
                    </span>
                  </button>
                );
              })}
            </nav>
          )}
          {listReady && !listError && (
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs text-gray-600">
                {listLineTab === 'all' ? (
                  <>
                    종합{' '}
                    <span className="font-medium tabular-nums">{filteredSchedules.length}</span>건
                    {schedules.length !== filteredSchedules.length && (
                      <>
                        {' '}
                        (전체 등록{' '}
                        <span className="font-medium tabular-nums">{schedules.length}</span>건)
                      </>
                    )}
                  </>
                ) : (
                  <>
                    {assemblyScheduleLineListTabLabel(listLineTab)}{' '}
                    <span className="font-medium tabular-nums">{filteredSchedules.length}</span>건
                  </>
                )}
              </p>
              {selectedScheduleIds.size > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-red-600 border-red-200 hover:bg-red-50"
                  disabled={bulkDeleting || Boolean(deletingScheduleId) || saving}
                  onClick={() => void handleBulkDeleteSchedules()}
                >
                  {bulkDeleting
                    ? '삭제 중…'
                    : `선택 삭제 (${selectedScheduleIds.size}건)`}
                </Button>
              )}
            </div>
          )}
          {listError && (
            <p className="mt-2 text-sm text-red-600" role="alert">
              {listError}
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
          <div className={VALVE_TABLE_SHELL_ASM_SCHEDULE_REGISTER}>
              <table className={VALVE_ASSEMBLY_SCHEDULE_REGISTER_TABLE_CLASS}>
                <colgroup>
                  {VALVE_ASSEMBLY_SCHEDULE_REGISTER_LIST_COLGROUP_SPEC_SPLIT.map((pct, i) => (
                    <col key={i} style={{ width: `${pct}%` }} />
                  ))}
                </colgroup>
                <thead className={VALVE_TABLE_THEAD}>
                  <tr>
                    <th className={asmScheduleRegisterListTh('select')}>
                      <span className="sr-only">선택</span>
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 rounded border-gray-300"
                        checked={allSchedulesSelected}
                        disabled={bulkDeleting || filteredSchedules.length === 0}
                        ref={(el) => {
                          if (el) el.indeterminate = someSchedulesSelected;
                        }}
                        onChange={(e) => toggleSelectAllSchedules(e.target.checked)}
                        aria-label="목록 전체 선택"
                      />
                    </th>
                    <th className={asmScheduleRegisterListTh('no')}>No.</th>
                    <th className={asmScheduleRegisterListTh('registered')}>등록일</th>
                    <th className={asmScheduleRegisterListTh('reason')}>목적</th>
                    <th className={asmScheduleRegisterListTh('customer')}>고객사</th>
                    <th className={asmScheduleRegisterListTh('product')}>
                      {VALVE_ASSEMBLY_LIST_HEADERS.valveType}
                    </th>
                    <th className={asmScheduleRegisterListTh('code')}>제품 코드</th>
                    <th className={asmScheduleRegisterListTh('qty')}>수량</th>
                    <th className={asmScheduleRegisterListTh('part')}>
                      {VALVE_ASSEMBLY_LIST_HEADERS.body}
                    </th>
                    <th className={asmScheduleRegisterListTh('part')}>
                      {VALVE_ASSEMBLY_LIST_HEADERS.insert}
                    </th>
                    <th className={asmScheduleRegisterListTh('part')}>
                      {VALVE_ASSEMBLY_LIST_HEADERS.ball}
                    </th>
                    <th className={asmScheduleRegisterListTh('part')}>
                      {VALVE_ASSEMBLY_LIST_HEADERS.stem}
                    </th>
                    <th className={asmScheduleRegisterListTh('part')}>
                      {VALVE_ASSEMBLY_LIST_HEADERS.moodBolt}
                    </th>
                    <th className={asmScheduleRegisterListTh('part')}>
                      {VALVE_ASSEMBLY_LIST_HEADERS.handle}
                    </th>
                    <th className={asmScheduleRegisterListTh('part')}>
                      {VALVE_ASSEMBLY_LIST_HEADERS.color}
                    </th>
                    <th className={asmScheduleRegisterListTh('date')}>시작</th>
                    <th className={asmScheduleRegisterListTh('dateEnd')}>종료</th>
                    <th className={asmScheduleRegisterListTh('memo')}>비고</th>
                    <th className={asmScheduleRegisterListTh('actions')}>관리</th>
                  </tr>
                </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredSchedules.map((row, index) => {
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
                        handle: row.handleCategoryId
                          ? categoryLabel(allCategories, row.handleCategoryId)
                          : '',
                        color: row.handleColorCategoryId
                          ? categoryLabel(allCategories, row.handleColorCategoryId)
                          : '',
                      });
                      return (
                      <tr key={row.id} className="hover:bg-gray-50/80">
                        <td className={asmScheduleRegisterListTd('select')}>
                          <input
                            type="checkbox"
                            className="h-3.5 w-3.5 rounded border-gray-300"
                            checked={selectedScheduleIds.has(row.id)}
                            disabled={bulkDeleting || deletingScheduleId === row.id}
                            onChange={(e) => toggleScheduleSelected(row.id, e.target.checked)}
                            aria-label={`${index + 1}번 조립 계획 선택`}
                          />
                        </td>
                        <td className={asmScheduleRegisterListTd('no', 'text-gray-900')}>{index + 1}</td>
                        <td
                          className={asmScheduleRegisterListTd('registered', 'text-gray-700 tabular-nums')}
                          title={row.createdAtMs ? formatCreatedAt(row.createdAtMs) : undefined}
                        >
                          {formatCreatedDateCompact(row.createdAtMs)}
                        </td>
                        <td className={asmScheduleRegisterListTd('reason')}>
                          {VALVE_ASSEMBLY_REASON_LABELS[row.reason]}
                        </td>
                        <td className={asmScheduleRegisterListTd('customer', 'text-gray-700')}>
                          <span className={VALVE_ASM_REGISTER_CELL_INNER}>{row.customerOrderRef}</span>
                        </td>
                        <td className={asmScheduleRegisterListTd('product', 'text-gray-900')}>
                          <span className={VALVE_ASM_REGISTER_CELL_INNER}>
                            {categoryLabel(primaryCategories, row.primaryCategoryId)}
                          </span>
                        </td>
                        <td className={asmScheduleRegisterListTd('code', 'text-gray-900')}>
                          <span className={VALVE_ASM_REGISTER_CELL_INNER}>{row.valveModel}</span>
                        </td>
                        <td className={asmScheduleRegisterListTd('qty', 'text-gray-900')}>
                          <span className={`${VALVE_ASM_REGISTER_CELL_INNER} text-right`}>{row.quantity}</span>
                        </td>
                        <td className={asmScheduleRegisterListTd('part', 'text-gray-700')}>
                          <span className={VALVE_ASM_REGISTER_CELL_INNER}>{specParts.body}</span>
                        </td>
                        <td className={asmScheduleRegisterListTd('part', 'text-gray-700')}>
                          <span className={VALVE_ASM_REGISTER_CELL_INNER}>{specParts.insert}</span>
                        </td>
                        <td className={asmScheduleRegisterListTd('part', 'text-gray-700')}>
                          <span className={VALVE_ASM_REGISTER_CELL_INNER}>{specParts.ball}</span>
                        </td>
                        <td className={asmScheduleRegisterListTd('part', 'text-gray-700')}>
                          <span className={VALVE_ASM_REGISTER_CELL_INNER}>{specParts.stem}</span>
                        </td>
                        <td className={asmScheduleRegisterListTd('part', 'text-gray-700')}>
                          <span className={VALVE_ASM_REGISTER_CELL_INNER}>{specParts.moodBolt}</span>
                        </td>
                        <td className={asmScheduleRegisterListTd('part', 'text-gray-700')}>
                          <span className={VALVE_ASM_REGISTER_CELL_INNER}>{specParts.handle}</span>
                        </td>
                        <td className={asmScheduleRegisterListTd('part', 'text-gray-700')}>
                          <span className={VALVE_ASM_REGISTER_CELL_INNER}>{specParts.color}</span>
                        </td>
                        <td
                          className={asmScheduleRegisterListTd(
                            'date',
                            overlappingPlannedDateIds.has(row.id) ? 'font-medium text-red-600' : 'text-gray-900'
                          )}
                          title={row.plannedDateStart || row.plannedDate}
                        >
                          <span className={VALVE_ASM_REGISTER_CELL_INNER}>
                            {formatPlannedDateCompact(row.plannedDateStart || row.plannedDate)}
                          </span>
                        </td>
                        <td
                          className={asmScheduleRegisterListTd(
                            'dateEnd',
                            overlappingPlannedDateIds.has(row.id) ? 'font-medium text-red-600' : 'text-gray-900'
                          )}
                          title={row.plannedDateEnd}
                        >
                          <span className={VALVE_ASM_REGISTER_CELL_INNER}>
                            {formatPlannedDateCompact(row.plannedDateEnd)}
                          </span>
                        </td>
                        <td className={asmScheduleRegisterListTd('memo')}>
                          <span className={VALVE_ASM_REGISTER_CELL_INNER}>
                            <button
                              type="button"
                              className="text-[11px] sm:text-xs font-medium text-blue-600 hover:underline disabled:cursor-default disabled:text-gray-300 disabled:no-underline"
                              disabled={!row.memo.trim()}
                              onClick={() => setMemoPreview(row.memo)}
                            >
                              보기
                            </button>
                          </span>
                        </td>
                        <td className={asmScheduleRegisterListTd('actions')}>
                              <div
                                className={`${VALVE_ASM_REGISTER_CELL_INNER} flex flex-row flex-nowrap items-center justify-center gap-0.5`}
                              >
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-7 shrink-0 whitespace-nowrap px-1.5 text-[10px] sm:text-[11px]"
                                  disabled={bulkDeleting || deletingScheduleId === row.id}
                                  onClick={() => startEdit(row)}
                                >
                                  수정
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-7 shrink-0 whitespace-nowrap px-1.5 text-[10px] sm:text-[11px]"
                                  disabled={bulkDeleting || (deletingScheduleId != null && deletingScheduleId !== row.id)}
                                  onClick={() => void handleDelete(row)}
                                >
                                  {deletingScheduleId === row.id ? '…' : '삭제'}
                                </Button>
                              </div>
                            </td>
                      </tr>
                    );
                    })}
                  </tbody>
              </table>
          </div>
        )}
      </div>

      {memoPreview !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="asm-memo-title"
          onClick={() => setMemoPreview(null)}
        >
          <div
            className="relative flex max-h-[80vh] w-full max-w-lg flex-col rounded-lg bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
              <h3 id="asm-memo-title" className="text-base font-semibold text-gray-900">
                비고
              </h3>
              <button
                type="button"
                className="rounded p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-800"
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

      <ValveCenteredFeedbackStack
        className="mt-4"
        error={listActionError}
        success={listActionSuccess}
      />
    </div>
  );
}