'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { ensureFirebaseAuthForAdmin } from '@/lib/ensureFirebaseAuthForAdmin';
import { getAdminApiAuthHeader } from '@/lib/production/fetchProductionMachines';
import { readResponseJsonSafe } from '@/lib/utils';
import { Button, DateInput, Input } from '@/components/ui';
import {
  assemblySecondaryLabels,
  findSecondaryCategory,
  sortedChildren,
} from '@/lib/valve/valveAssemblySpec';
import {
  subscribeAllValveMaterialCategories,
  subscribeValveMaterialPrimaryCategories,
} from '@/lib/valve/valveMaterialCategoryClient';
import { valveMaterialPrimarySkipsSecondary } from '@/lib/valve/valveMaterialCategorySeedData';
import { valveMaterialSelectClassName, type ValveMaterialCategory } from '@/lib/valve/valveMaterialCategory';
import { VALVE_ASSEMBLY_FORM_LABELS, VALVE_ASSEMBLY_LIST_HEADERS } from '@/lib/valve/valveProductComposition';
import { subscribeAllValveAssemblySchedules } from '@/lib/valve/valveAssemblyScheduleClient';
import {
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

const ASM_LIST_TH =
  'px-2.5 py-1.5 text-left text-xs font-medium text-gray-700 whitespace-nowrap align-middle first:pl-4 last:pr-4';
const ASM_LIST_TD =
  'max-w-0 truncate px-2.5 py-1.5 text-xs text-gray-600 whitespace-nowrap align-middle first:pl-4 last:pr-4';
const ASM_LIST_TD_FIT =
  'px-2.5 py-1.5 text-xs text-gray-600 whitespace-nowrap align-middle first:pl-4 last:pr-4';

function FeedbackBanner({
  variant,
  title,
  message,
  onDismiss,
  compact = false,
}: {
  variant: 'error' | 'success';
  title: string;
  message: string;
  onDismiss: () => void;
  compact?: boolean;
}) {
  const isError = variant === 'error';
  const tone = isError
    ? 'border-red-200 bg-red-50 text-red-900'
    : 'border-green-200 bg-green-50 text-green-900';

  if (compact) {
    return (
      <div
        className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs sm:text-sm ${tone}`}
        role={isError ? 'alert' : 'status'}
      >
        <p className="min-w-0 flex-1 leading-snug">
          {isError ? (
            <>
              <span className="font-medium">{title}</span>
              <span className="text-red-800"> · {message}</span>
            </>
          ) : (
            message
          )}
        </p>
        <button
          type="button"
          className="shrink-0 rounded p-0.5 text-gray-500 hover:bg-black/5 hover:text-gray-800"
          aria-label="알림 닫기"
          onClick={onDismiss}
        >
          <span aria-hidden className="text-base leading-none">
            ×
          </span>
        </button>
      </div>
    );
  }

  return (
    <div
      className={`flex items-center gap-2 rounded-lg border px-3 py-2 shadow-sm ${tone}`}
      role={isError ? 'alert' : 'status'}
    >
      <p className="min-w-0 flex-1 text-sm leading-snug">
        <span className="font-medium">{title}</span>
        <span className={isError ? ' text-red-800' : ' text-green-800'}> · {message}</span>
      </p>
      <button
        type="button"
        className="shrink-0 rounded p-0.5 text-gray-500 hover:bg-black/5 hover:text-gray-800"
        aria-label="알림 닫기"
        onClick={onDismiss}
      >
        <span aria-hidden className="text-base leading-none">
          ×
        </span>
      </button>
    </div>
  );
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
      if (handleColorOptions.length > 0 && !form.handleColorCategoryId) {
        setError(`${VALVE_ASSEMBLY_FORM_LABELS.color}을 선택해 주세요.`);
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
        resetRegistrationForm();
        setSuccess('조립 일정을 등록했습니다.');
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
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900">조립 일정 등록</h1>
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
          {editingId ? '조립 일정 수정' : '조립 일정 등록'}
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

          <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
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
                      {handleColorOptions.length > 0 && <span className="text-red-600">*</span>}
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

          <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
              <div className="sm:col-span-2 lg:col-span-3">
                <Input
                  label="비고 (선택)"
                  value={form.memo}
                  onChange={(e) => setForm((p) => ({ ...p, memo: e.target.value }))}
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2 pb-0.5 sm:col-span-2 lg:col-span-3">
                <Button type="submit" disabled={saving}>
                  {saving ? '저장 중…' : editingId ? '저장' : '등록'}
                </Button>
                <Button type="button" variant="secondary" disabled={saving} onClick={resetRegistrationForm}>
                  초기화
                </Button>
              </div>
            </div>

          {error && (
            <FeedbackBanner
              compact
              variant="error"
              title="입력 오류"
              message={error}
              onDismiss={() => setError('')}
            />
          )}
          {success && !error && (
            <FeedbackBanner
              compact
              variant="success"
              title="완료"
              message={success}
              onDismiss={() => setSuccess('')}
            />
          )}
        </form>
      </div>

      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 px-4 py-4 sm:px-6">
          <h2 className="text-lg font-semibold text-gray-900">조립 일정 목록</h2>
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
          <div className="overflow-x-auto">
              <table className="w-full min-w-[68rem] table-fixed divide-y divide-gray-200">
                <colgroup>
                  <col className="w-9" />
                  <col className="w-[5.75rem]" />
                  <col className="w-11" />
                  <col className="w-14" />
                  <col className="w-[14%]" />
                  <col className="w-12" />
                  <col className="w-[10%]" />
                  <col className="w-[5.5%]" />
                  <col className="w-[5.5%]" />
                  <col className="w-[4.5%]" />
                  <col className="w-[6%]" />
                  <col className="w-[5%]" />
                  <col className="w-[5.5rem]" />
                  <col className="w-[5.5rem]" />
                  <col className="w-12" />
                  <col className="w-[8.5rem]" />
                </colgroup>
                <thead className="bg-gray-50">
                  <tr>
                    <th className={ASM_LIST_TH}>No.</th>
                    <th className={ASM_LIST_TH}>등록일시</th>
                    <th className={ASM_LIST_TH}>목적</th>
                    <th className={ASM_LIST_TH}>고객사</th>
                    <th className={ASM_LIST_TH}>제품 코드</th>
                    <th className={`${ASM_LIST_TH} text-right`}>수량</th>
                    <th className={ASM_LIST_TH}>{VALVE_ASSEMBLY_LIST_HEADERS.valveType}</th>
                    <th className={ASM_LIST_TH}>{VALVE_ASSEMBLY_LIST_HEADERS.body}</th>
                    <th className={ASM_LIST_TH}>{VALVE_ASSEMBLY_LIST_HEADERS.insert}</th>
                    <th className={ASM_LIST_TH}>{VALVE_ASSEMBLY_LIST_HEADERS.stem}</th>
                    <th className={ASM_LIST_TH}>{VALVE_ASSEMBLY_LIST_HEADERS.handle}</th>
                    <th className={ASM_LIST_TH}>{VALVE_ASSEMBLY_LIST_HEADERS.color}</th>
                    <th className={ASM_LIST_TH}>조립 시작</th>
                    <th className={ASM_LIST_TH}>조립 종료</th>
                    <th className={`${ASM_LIST_TH} text-center`}>비고</th>
                    <th className={ASM_LIST_TH}>관리</th>
                  </tr>
                </thead>
                  <tbody className="divide-y divide-gray-100">
                    {schedules.map((row, index) => (
                      <tr key={row.id} className="hover:bg-gray-50/80">
                        <td className={`${ASM_LIST_TD_FIT} tabular-nums text-gray-900`}>{index + 1}</td>
                        <td className={ASM_LIST_TD} title={formatCreatedAt(row.createdAtMs)}>
                          {formatCreatedAtCompact(row.createdAtMs)}
                        </td>
                        <td className={ASM_LIST_TD}>{VALVE_ASSEMBLY_REASON_LABELS[row.reason]}</td>
                        <td className={ASM_LIST_TD} title={row.customerOrderRef}>
                          {row.customerOrderRef}
                        </td>
                        <td className={`${ASM_LIST_TD} font-medium text-gray-900`} title={row.valveModel}>
                          {row.valveModel}
                        </td>
                        <td className={`${ASM_LIST_TD_FIT} tabular-nums text-right text-gray-900`}>
                          {row.quantity}
                        </td>
                        <td
                          className={ASM_LIST_TD}
                          title={categoryLabel(primaryCategories, row.primaryCategoryId)}
                        >
                          {categoryLabel(primaryCategories, row.primaryCategoryId)}
                        </td>
                        <td
                              className={ASM_LIST_TD}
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
                              className={ASM_LIST_TD}
                              title={categoryLabel(allCategories, row.insertCategoryId)}
                            >
                              {row.insertCategoryId
                                ? categoryLabel(allCategories, row.insertCategoryId)
                                : ''}
                            </td>
                            <td className={ASM_LIST_TD} title={categoryLabel(allCategories, row.stemCategoryId)}>
                              {row.stemCategoryId ? categoryLabel(allCategories, row.stemCategoryId) : ''}
                            </td>
                            <td className={ASM_LIST_TD} title={categoryLabel(allCategories, row.handleCategoryId)}>
                              {row.handleCategoryId ? categoryLabel(allCategories, row.handleCategoryId) : ''}
                            </td>
                            <td
                              className={ASM_LIST_TD}
                              title={categoryLabel(allCategories, row.handleColorCategoryId)}
                            >
                              {row.handleColorCategoryId
                                ? categoryLabel(allCategories, row.handleColorCategoryId)
                                : ''}
                            </td>
                            <td className={ASM_LIST_TD}>{row.plannedDateStart || row.plannedDate}</td>
                            <td className={ASM_LIST_TD}>{row.plannedDateEnd}</td>
                            <td className={`${ASM_LIST_TD_FIT} text-center`}>
                              <button
                                type="button"
                                className="text-xs font-medium text-blue-600 hover:underline disabled:cursor-default disabled:text-gray-300 disabled:no-underline"
                                disabled={!row.memo.trim()}
                                onClick={() => setMemoPreview(row.memo)}
                              >
                                보기
                              </button>
                            </td>
                            <td className={ASM_LIST_TD_FIT}>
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

      {(listActionError || listActionSuccess) && (
        <div
          className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4"
          role={listActionError ? 'alert' : 'status'}
        >
          <div className="pointer-events-auto w-full max-w-md">
            <FeedbackBanner
              variant={listActionError ? 'error' : 'success'}
              title={listActionError ? '오류' : '완료'}
              message={listActionError || listActionSuccess}
              onDismiss={clearListActionFeedback}
            />
          </div>
        </div>
      )}
    </div>
  );
}