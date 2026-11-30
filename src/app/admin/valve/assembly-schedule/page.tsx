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
  sortedChildren,
} from '@/lib/valve/valveAssemblySpec';
import { useEnsureBallAssemblyPartOptions } from '@/lib/valve/useEnsureBallAssemblyPartOptions';
import {
  subscribeAllValveMaterialCategories,
  subscribeValveMaterialPrimaryCategories,
} from '@/lib/valve/valveMaterialCategoryClient';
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
import {
  VALVE_ASSEMBLY_SCHEDULE_LIST_COLGROUP,
  asmScheduleListTd,
  asmScheduleListTh,
} from '@/lib/valve/valveMaterialReceiptHistoryTableClasses';
import { VALVE_ASSEMBLY_FORM_LABELS, VALVE_ASSEMBLY_LIST_HEADERS } from '@/lib/valve/valveProductComposition';
import { subscribeAllValveAssemblySchedules } from '@/lib/valve/valveAssemblyScheduleClient';
import {
  assemblyScheduleIdsWithOverlappingPlannedDates,
  VALVE_ASSEMBLY_REASON_LABELS,
  VALVE_ASSEMBLY_REASON_ORDER,
  VALVE_ASSEMBLY_REASON_STOCK,
  type ValveAssemblySchedule,
  type ValveAssemblyScheduleReason,
} from '@/lib/valve/valveAssemblySchedule';

type AssemblyScheduleFormReason = ValveAssemblyScheduleReason | '';

const EMPTY_FORM = {
  primaryCategoryId: '',
  bodyCategoryId: '',
  ballCategoryId: '',
  insertCategoryId: '',
  stemCategoryId: '',
  handleCategoryId: '',
  handleColorCategoryId: '',
  quantity: '',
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

function formatCreatedAtCompact(ms: number): string {
  if (!ms) return '';
  const d = new Date(ms);
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${yy}.${mm}.${dd} ${h}:${m}`;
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
  return parts.length > 0 ? parts.join(' / ') : '—';
}

export default function AdminValveAssemblySchedulePage() {
  const [form, setForm] = useState(EMPTY_FORM);
  const [primaryCategories, setPrimaryCategories] = useState<ValveMaterialCategory[]>([]);
  const [allCategories, setAllCategories] = useState<ValveMaterialCategory[]>([]);
  const [schedules, setSchedules] = useState<ValveAssemblySchedule[]>([]);
  const [categoriesReady, setCategoriesReady] = useState(false);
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
    setCategoriesReady(false);
    setListReady(false);
    try {
      await ensureFirebaseAuthForAdmin();
      setSubscriptionEpoch((n) => n + 1);
    } catch (e) {
      console.error(e);
      setRefreshing(false);
      setCategoriesReady(true);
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
    let unsubPrimary = () => {};
    let unsubAll = () => {};
    setCategoriesReady(false);

    unsubPrimary = subscribeValveMaterialPrimaryCategories(
      (items) => {
        setPrimaryCategories(items);
        setCategoriesReady(true);
      },
      () => setCategoriesReady(true)
    );
    unsubAll = subscribeAllValveMaterialCategories(setAllCategories);

    return () => {
      unsubPrimary();
      unsubAll();
    };
  }, [subscriptionEpoch, firebaseAuthReady]);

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
          handleCategoryId: form.handleCategoryId,
          handleColorCategoryId: form.handleColorCategoryId,
        },
        allCategories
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
    handleCategoryId: primarySkipsSecondary ? null : form.handleCategoryId || null,
    handleColorCategoryId: primarySkipsSecondary ? null : form.handleColorCategoryId || null,
    quantity: Number.parseInt(form.quantity, 10),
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
      handleCategoryId: row.handleCategoryId ?? '',
      handleColorCategoryId: row.handleColorCategoryId ?? '',
      quantity: String(row.quantity),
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

  const handleDelete = async (row: ValveAssemblySchedule) => {
    if (!window.confirm(`제품 코드 「${row.valveModel}」 조립 일정을 삭제할까요?`)) return;
    clearListActionFeedback();
    try {
      await ensureFirebaseAuthForAdmin();
      const headers = await authHeaders();
      const res = await fetch('/api/admin/valve/assembly-schedules', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ id: row.id, active: false }),
      });
      const data = await readResponseJsonSafe<{ message?: string }>(res);
      if (!res.ok) {
        setListActionError(data?.message || '삭제에 실패했습니다.');
        return;
      }
      if (editingId === row.id) resetFormExceptPrimary();
      setListActionSuccess('삭제했습니다.');
    } catch (e) {
      console.error(e);
      setListActionError('삭제에 실패했습니다.');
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
          <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
          </div>

          <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-7">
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
                      onChange={(e) => setForm((p) => ({ ...p, stemCategoryId: e.target.value }))}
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
                    <label htmlFor="asm-handle" className="mb-1 block text-sm font-medium text-gray-700">
                      {VALVE_ASSEMBLY_FORM_LABELS.handle} <span className="text-red-600">*</span>
                    </label>
                    <select
                      id="asm-handle"
                      value={form.handleCategoryId}
                      onChange={(e) => handleHandleChange(e.target.value)}
                      className={valveMaterialSelectClassName}
                      disabled={Boolean(editingId) || !form.primaryCategoryId}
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
                      disabled={Boolean(editingId) || !form.primaryCategoryId || !form.handleCategoryId}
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
        <div className="border-b border-gray-200 px-4 py-4 sm:px-6">
          <h2 className="text-lg font-semibold text-gray-900">조립 계획 목록</h2>
          {listReady && !listError && (
            <p className="mt-1 text-xs text-gray-600">
              <span className="font-medium tabular-nums">{schedules.length}</span>건
            </p>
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
        ) : (
          <div className="min-w-0 overflow-x-auto">
              <table className="w-full table-fixed divide-y divide-gray-200 border-collapse">
                <colgroup>
                  {VALVE_ASSEMBLY_SCHEDULE_LIST_COLGROUP.map((pct, i) => (
                    <col key={i} style={{ width: `${pct}%` }} />
                  ))}
                </colgroup>
                <thead className="bg-gray-50">
                  <tr>
                    <th className={asmScheduleListTh('no')}>No.</th>
                    <th className={asmScheduleListTh('registered')}>등록일시</th>
                    <th className={asmScheduleListTh('reason')}>목적</th>
                    <th className={asmScheduleListTh('customer')}>고객사</th>
                    <th className={asmScheduleListTh('code')}>제품 코드</th>
                    <th className={asmScheduleListTh('qty')}>수량</th>
                    <th className={asmScheduleListTh('product')}>
                      {VALVE_ASSEMBLY_LIST_HEADERS.valveType}
                    </th>
                    <th className={asmScheduleListTh('part')}>{VALVE_ASSEMBLY_LIST_HEADERS.body}</th>
                    <th className={asmScheduleListTh('part')}>{VALVE_ASSEMBLY_LIST_HEADERS.insert}</th>
                    <th className={asmScheduleListTh('part')}>{VALVE_ASSEMBLY_LIST_HEADERS.ball}</th>
                    <th className={asmScheduleListTh('part')}>{VALVE_ASSEMBLY_LIST_HEADERS.stem}</th>
                    <th className={asmScheduleListTh('handlePart')}>{VALVE_ASSEMBLY_LIST_HEADERS.handle}</th>
                    <th className={asmScheduleListTh('part')}>{VALVE_ASSEMBLY_LIST_HEADERS.color}</th>
                    <th className={asmScheduleListTh('date')}>조립 시작</th>
                    <th className={asmScheduleListTh('dateEnd')}>조립 종료</th>
                    <th className={asmScheduleListTh('memo')}>비고</th>
                    <th className={asmScheduleListTh('actions')}>관리</th>
                  </tr>
                </thead>
                  <tbody className="divide-y divide-gray-100">
                    {schedules.map((row, index) => (
                      <tr key={row.id} className="hover:bg-gray-50/80">
                        <td className={asmScheduleListTd('no', 'text-gray-900')}>{index + 1}</td>
                        <td
                          className={asmScheduleListTd('registered', 'text-gray-700')}
                          title={formatCreatedAt(row.createdAtMs)}
                        >
                          {formatCreatedAtCompact(row.createdAtMs)}
                        </td>
                        <td className={asmScheduleListTd('reason')}>
                          {VALVE_ASSEMBLY_REASON_LABELS[row.reason]}
                        </td>
                        <td className={asmScheduleListTd('customer')} title={row.customerOrderRef}>
                          {row.customerOrderRef}
                        </td>
                        <td className={asmScheduleListTd('code', 'font-medium text-gray-900')} title={row.valveModel}>
                          {row.valveModel}
                        </td>
                        <td className={asmScheduleListTd('qty', 'text-gray-900')}>{row.quantity}</td>
                        <td
                          className={asmScheduleListTd('product', 'text-gray-900')}
                          title={categoryLabel(primaryCategories, row.primaryCategoryId)}
                        >
                          {categoryLabel(primaryCategories, row.primaryCategoryId)}
                        </td>
                        <td
                          className={asmScheduleListTd('part')}
                          title={
                            row.bodyCategoryId
                              ? categoryLabel(allCategories, row.bodyCategoryId)
                              : legacySpecLabel(allCategories, row)
                          }
                        >
                          {row.bodyCategoryId
                            ? categoryLabel(allCategories, row.bodyCategoryId)
                            : legacySpecLabel(allCategories, row)}
                        </td>
                        <td
                          className={asmScheduleListTd('part')}
                          title={categoryLabel(allCategories, row.insertCategoryId)}
                        >
                          {row.insertCategoryId ? categoryLabel(allCategories, row.insertCategoryId) : ''}
                        </td>
                        <td
                          className={asmScheduleListTd('part')}
                          title={categoryLabel(allCategories, row.ballCategoryId)}
                        >
                          {row.ballCategoryId ? categoryLabel(allCategories, row.ballCategoryId) : ''}
                        </td>
                        <td
                          className={asmScheduleListTd('part')}
                          title={categoryLabel(allCategories, row.stemCategoryId)}
                        >
                          {row.stemCategoryId ? categoryLabel(allCategories, row.stemCategoryId) : ''}
                        </td>
                        <td
                          className={asmScheduleListTd('handlePart', 'text-gray-900')}
                          title={categoryLabel(allCategories, row.handleCategoryId)}
                        >
                          {row.handleCategoryId ? categoryLabel(allCategories, row.handleCategoryId) : ''}
                        </td>
                        <td
                          className={asmScheduleListTd('part')}
                          title={categoryLabel(allCategories, row.handleColorCategoryId)}
                        >
                          {row.handleColorCategoryId
                            ? categoryLabel(allCategories, row.handleColorCategoryId)
                            : ''}
                        </td>
                        <td
                          className={asmScheduleListTd(
                            'date',
                            overlappingPlannedDateIds.has(row.id) ? 'font-medium text-red-600' : 'text-gray-900'
                          )}
                        >
                          {row.plannedDateStart || row.plannedDate}
                        </td>
                        <td
                          className={asmScheduleListTd(
                            'dateEnd',
                            overlappingPlannedDateIds.has(row.id) ? 'font-medium text-red-600' : 'text-gray-900'
                          )}
                        >
                          {row.plannedDateEnd}
                        </td>
                        <td className={asmScheduleListTd('memo')}>
                          <button
                            type="button"
                            className="text-xs sm:text-sm font-medium text-blue-600 hover:underline disabled:cursor-default disabled:text-gray-300 disabled:no-underline"
                            disabled={!row.memo.trim()}
                            onClick={() => setMemoPreview(row.memo)}
                          >
                            보기
                          </button>
                        </td>
                        <td className={asmScheduleListTd('actions')}>
                              <div className="inline-flex flex-row flex-nowrap items-center gap-1.5">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-7 shrink-0 whitespace-nowrap px-2 text-xs"
                                  onClick={() => startEdit(row)}
                                >
                                  수정
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-7 shrink-0 whitespace-nowrap px-2 text-xs"
                                  onClick={() => void handleDelete(row)}
                                >
                                  삭제
                                </Button>
                              </div>
                            </td>
                      </tr>
                    ))}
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