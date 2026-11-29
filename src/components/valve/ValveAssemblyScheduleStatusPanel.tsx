'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ensureFirebaseAuthForAdmin,
  ensureFirebaseAuthForPublicFirestore,
} from '@/lib/ensureFirebaseAuthForAdmin';
import { Button } from '@/components/ui';
import { subscribeAllValveAssemblySchedules } from '@/lib/valve/valveAssemblyScheduleClient';
import {
  VALVE_ASSEMBLY_REASON_LABELS,
  type ValveAssemblySchedule,
} from '@/lib/valve/valveAssemblySchedule';
import {
  subscribeAllValveMaterialCategories,
  subscribeValveMaterialPrimaryCategories,
} from '@/lib/valve/valveMaterialCategoryClient';
import type { ValveMaterialCategory } from '@/lib/valve/valveMaterialCategory';
import { VALVE_ASSEMBLY_LIST_HEADERS } from '@/lib/valve/valveProductComposition';

type ValveAssemblyScheduleStatusPanelProps = {
  forAdmin?: boolean;
  onBindRefresh?: (refresh: () => Promise<void>) => void;
  onRefreshingChange?: (refreshing: boolean) => void;
};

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

function legacySpecLabel(items: ValveMaterialCategory[], row: ValveAssemblySchedule): string {
  const parts = [
    categoryLabel(items, row.secondaryCategoryId),
    categoryLabel(items, row.tertiaryCategoryId),
    categoryLabel(items, row.quaternaryCategoryId),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' / ') : '—';
}

export function ValveAssemblyScheduleStatusPanel({
  forAdmin = false,
  onBindRefresh,
  onRefreshingChange,
}: ValveAssemblyScheduleStatusPanelProps) {
  const [primaryCategories, setPrimaryCategories] = useState<ValveMaterialCategory[]>([]);
  const [allCategories, setAllCategories] = useState<ValveMaterialCategory[]>([]);
  const [schedules, setSchedules] = useState<ValveAssemblySchedule[]>([]);
  const [categoriesReady, setCategoriesReady] = useState(false);
  const [listReady, setListReady] = useState(false);
  const [listError, setListError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [subscriptionEpoch, setSubscriptionEpoch] = useState(0);
  const [firebaseAuthReady, setFirebaseAuthReady] = useState(false);
  const [memoPreview, setMemoPreview] = useState<string | null>(null);

  const primarySortKey = useMemo(() => {
    const order = new Map(primaryCategories.map((c, i) => [c.id, c.sortOrder ?? i]));
    return (id: string) => order.get(id) ?? 9999;
  }, [primaryCategories]);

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
    if (categoriesReady && listReady) {
      setRefreshing(false);
    }
  }, [refreshing, categoriesReady, listReady]);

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
  }, [forAdmin, subscriptionEpoch, firebaseAuthReady]);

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
        forAdmin
          ? '일정 목록을 불러오지 못했습니다. Firestore 규칙 valveAssemblySchedules를 확인해 주세요.'
          : '일정 목록을 불러오지 못했습니다.'
      );
    };

    return subscribeAllValveAssemblySchedules(primarySortKey, onData, onError);
  }, [subscriptionEpoch, forAdmin, primarySortKey, firebaseAuthReady]);

  useEffect(() => {
    onBindRefresh?.(handleRefresh);
  }, [onBindRefresh, handleRefresh]);

  useEffect(() => {
    onRefreshingChange?.(refreshing);
  }, [refreshing, onRefreshingChange]);

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">조립 일정 목록</h2>
              {listReady && !listError && (
                <p className="mt-1 text-xs text-gray-600">
                  <span className="font-medium tabular-nums">{schedules.length}</span>건
                </p>
              )}
            </div>
          </div>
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
            <table className="w-full min-w-[60rem] table-fixed divide-y divide-gray-200">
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
                    <td className={ASM_LIST_TD} title={categoryLabel(allCategories, row.bodyCategoryId)}>
                      {row.bodyCategoryId
                        ? categoryLabel(allCategories, row.bodyCategoryId)
                        : legacySpecLabel(allCategories, row)}
                    </td>
                    <td className={ASM_LIST_TD} title={categoryLabel(allCategories, row.insertCategoryId)}>
                      {row.insertCategoryId ? categoryLabel(allCategories, row.insertCategoryId) : ''}
                    </td>
                    <td className={ASM_LIST_TD} title={categoryLabel(allCategories, row.stemCategoryId)}>
                      {row.stemCategoryId ? categoryLabel(allCategories, row.stemCategoryId) : ''}
                    </td>
                    <td className={ASM_LIST_TD} title={categoryLabel(allCategories, row.handleCategoryId)}>
                      {row.handleCategoryId ? categoryLabel(allCategories, row.handleCategoryId) : ''}
                    </td>
                    <td className={ASM_LIST_TD} title={categoryLabel(allCategories, row.handleColorCategoryId)}>
                      {row.handleColorCategoryId ? categoryLabel(allCategories, row.handleColorCategoryId) : ''}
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