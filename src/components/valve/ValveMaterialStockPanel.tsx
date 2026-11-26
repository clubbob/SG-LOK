'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, getDocs, onSnapshot, query } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import {
  ensureFirebaseAuthForAdmin,
  waitForFirebaseAuthUser,
} from '@/lib/ensureFirebaseAuthForAdmin';
import { getAdminApiAuthHeader } from '@/lib/production/fetchProductionMachines';
import { getPaginationPageNumbers } from '@/lib/pagination';
import { readResponseJsonSafe } from '@/lib/utils';
import {
  VALVE_MATERIAL_RECEIPTS_COLLECTION,
  VALVE_MATERIAL_STOCK_BALANCES_COLLECTION,
  valveMaterialSelectClassName,
  type ValveMaterialCategory,
} from '@/lib/valve/valveMaterialCategory';
import {
  subscribeValveMaterialChildCategories,
  subscribeValveMaterialPrimaryCategories,
  subscribeAllValveMaterialCategories,
} from '@/lib/valve/valveMaterialCategoryClient';
import { valveMaterialPrimarySkipsSecondary } from '@/lib/valve/valveMaterialCategorySeedData';
import {
  aggregateValveMaterialStock,
  filterValveMaterialStockRows,
  parseValveMaterialReceiptDocForStock,
  sortValveMaterialStockRows,
  summarizeValveMaterialStock,
  type ValveMaterialStockRow,
} from '@/lib/valve/valveMaterialStock';
import { parseValveMaterialStockBalanceDoc } from '@/lib/valve/valveMaterialStockBalance';
import { Button } from '@/components/ui';

const STOCK_ITEMS_PER_PAGE = 10;

type ValveMaterialStockPanelProps = {
  /** 관리자 레이아웃 — Firebase Admin 세션 준비 */
  forAdmin?: boolean;
  /** 페이지 헤더의 새로고침 버튼과 연결 */
  onBindRefresh?: (refresh: () => Promise<void>) => void;
  onRefreshingChange?: (refreshing: boolean) => void;
};

export function ValveMaterialStockPanel({
  forAdmin = false,
  onBindRefresh,
  onRefreshingChange,
}: ValveMaterialStockPanelProps) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [loadWarning, setLoadWarning] = useState('');
  const [stockRows, setStockRows] = useState<ValveMaterialStockRow[]>([]);
  const [categories, setCategories] = useState<ValveMaterialCategory[]>([]);
  const [primaryCategories, setPrimaryCategories] = useState<ValveMaterialCategory[]>([]);
  const [filterPrimaryId, setFilterPrimaryId] = useState('');
  const [filterSecondaryId, setFilterSecondaryId] = useState('');
  const [filterTertiaryId, setFilterTertiaryId] = useState('');
  const [filterQuaternaryId, setFilterQuaternaryId] = useState('');
  const [secondaryCategories, setSecondaryCategories] = useState<ValveMaterialCategory[]>([]);
  const [tertiaryCategories, setTertiaryCategories] = useState<ValveMaterialCategory[]>([]);
  const [quaternaryCategories, setQuaternaryCategories] = useState<ValveMaterialCategory[]>([]);
  const [listPage, setListPage] = useState(1);
  const [refreshing, setRefreshing] = useState(false);
  const refreshStockRef = useRef<(() => Promise<void>) | null>(null);

  const primarySkipsSecondary = useMemo(() => {
    if (!filterPrimaryId) return false;
    const label = primaryCategories.find((c) => c.id === filterPrimaryId)?.label ?? '';
    return valveMaterialPrimarySkipsSecondary(label);
  }, [filterPrimaryId, primaryCategories]);

  useEffect(() => {
    let unsubBalances = () => {};
    let unsubReceiptsFallback = () => {};
    let unsubAllCats = () => {};
    let unsubPrimary = () => {};
    let refreshTimer: ReturnType<typeof setInterval> | null = null;
    let cancelled = false;

    const subscribeReceiptsFallback = () => {
      if (cancelled) return;
      const receiptsQuery = query(collection(db, VALVE_MATERIAL_RECEIPTS_COLLECTION));
      unsubReceiptsFallback = onSnapshot(
        receiptsQuery,
        (snap) => {
          const receipts = snap.docs
            .map((d) => parseValveMaterialReceiptDocForStock(d.data() as Record<string, unknown>))
            .filter((r) => r != null);
          setStockRows(aggregateValveMaterialStock(receipts));
          setLoading(false);
          setLoadError('');
          if (!forAdmin) {
            setLoadWarning(
              '재고 집계 DB를 읽지 못해 입출고 내역으로 계산 중입니다. 관리자에게 Firestore 규칙(valveMaterialStockBalances) 설정을 요청해 주세요.'
            );
          } else {
            setLoadWarning('');
          }
        },
        (fallbackErr) => {
          console.error('입출고 폴백 조회 오류:', fallbackErr);
          setStockRows([]);
          setLoadWarning('');
          setLoadError(
            '재고 현황을 불러오지 못했습니다. Firestore 규칙 valveMaterialStockBalances(또는 valveMaterialReceipts 읽기)를 확인해 주세요.'
          );
          setLoading(false);
        }
      );
    };

    const loadBalancesFromAdminApi = async () => {
      try {
        const headers = await getAdminApiAuthHeader();
        const res = await fetch('/api/admin/valve/material-stock-balances', {
          headers,
          cache: 'no-store',
        });
        const data = await readResponseJsonSafe<{ rows?: ValveMaterialStockRow[]; message?: string }>(res);
        if (!res.ok) {
          throw new Error(data?.message || '재고 API 조회 실패');
        }
        if (cancelled) return;
        unsubReceiptsFallback();
        unsubReceiptsFallback = () => {};
        const rows = Array.isArray(data?.rows) ? data.rows : [];
        setStockRows(rows);
        setLoading(false);
        setLoadError('');
        setLoadWarning('');
      } catch (apiErr) {
        console.warn('재고 API 조회 실패, Firestore 폴백 시도:', apiErr);
        if (!cancelled) subscribeReceiptsFallback();
      }
    };

    const subscribeClientBalances = () => {
      const q = query(collection(db, VALVE_MATERIAL_STOCK_BALANCES_COLLECTION));
      unsubBalances = onSnapshot(
        q,
        (snap) => {
          unsubReceiptsFallback();
          unsubReceiptsFallback = () => {};
          const parsed = snap.docs
            .map((d) => parseValveMaterialStockBalanceDoc(d.id, d.data() as Record<string, unknown>))
            .filter((r): r is ValveMaterialStockRow => r != null);
          setStockRows(parsed);
          setLoading(false);
          setLoadError('');
          setLoadWarning('');
        },
        (err) => {
          console.error('자재 재고 잔고 조회 오류:', err);
          const code = (err as { code?: string }).code;
          if (code === 'permission-denied') {
            unsubBalances();
            subscribeReceiptsFallback();
            return;
          }
          setStockRows([]);
          setLoadWarning('');
          setLoadError(
            '재고 현황을 불러오지 못했습니다. Firestore 규칙(valveMaterialStockBalances) 및 집계 동기화를 확인해 주세요.'
          );
          setLoading(false);
        }
      );
    };

    const run = async () => {
      try {
        if (forAdmin) {
          const user = await waitForFirebaseAuthUser();
          if (user.isAnonymous) {
            if (!cancelled) {
              setLoadError('관리자 Firebase 세션이 없습니다. 관리자 로그인 후 다시 시도해 주세요.');
              setLoading(false);
            }
            return;
          }
        } else if (!auth.currentUser) {
          await ensureFirebaseAuthForAdmin();
        }
      } catch (e) {
        console.error('Firebase 인증 준비 오류:', e);
        if (!cancelled) {
          setLoadError(
            forAdmin
              ? '관리자 로그인(Firebase)을 확인할 수 없습니다. 다시 로그인해 주세요.'
              : '데이터를 불러오려면 로그인(Firebase 인증)이 필요합니다.'
          );
          setLoading(false);
        }
        return;
      }

      if (cancelled) return;

      unsubAllCats = subscribeAllValveMaterialCategories(setCategories);
      unsubPrimary = subscribeValveMaterialPrimaryCategories(setPrimaryCategories);

      if (forAdmin) {
        await loadBalancesFromAdminApi();
        refreshTimer = setInterval(() => {
          void loadBalancesFromAdminApi();
        }, 30_000);
      } else {
        subscribeClientBalances();
      }

      refreshStockRef.current = async () => {
        setRefreshing(true);
        try {
          if (forAdmin) {
            await loadBalancesFromAdminApi();
          } else {
            const snap = await getDocs(query(collection(db, VALVE_MATERIAL_STOCK_BALANCES_COLLECTION)));
            const parsed = snap.docs
              .map((d) => parseValveMaterialStockBalanceDoc(d.id, d.data() as Record<string, unknown>))
              .filter((r): r is ValveMaterialStockRow => r != null);
            setStockRows(parsed);
            setLoadError('');
            setLoadWarning('');
          }
        } catch (e) {
          console.error('재고 새로고침 오류:', e);
          if (forAdmin) {
            await loadBalancesFromAdminApi();
          }
        } finally {
          setRefreshing(false);
          setLoading(false);
        }
      };

      onBindRefresh?.(() => refreshStockRef.current?.() ?? Promise.resolve());
    };

    void run();
    return () => {
      cancelled = true;
      refreshStockRef.current = null;
      if (refreshTimer) clearInterval(refreshTimer);
      unsubBalances();
      unsubReceiptsFallback();
      unsubAllCats();
      unsubPrimary();
    };
  }, [forAdmin, onBindRefresh]);

  useEffect(() => {
    onRefreshingChange?.(refreshing);
  }, [refreshing, onRefreshingChange]);

  useEffect(() => {
    if (!filterPrimaryId || primarySkipsSecondary) {
      setSecondaryCategories([]);
      return () => {};
    }
    return subscribeValveMaterialChildCategories(filterPrimaryId, setSecondaryCategories);
  }, [filterPrimaryId, primarySkipsSecondary]);

  useEffect(() => {
    if (!filterSecondaryId) {
      setTertiaryCategories([]);
      return () => {};
    }
    return subscribeValveMaterialChildCategories(filterSecondaryId, setTertiaryCategories);
  }, [filterSecondaryId]);

  useEffect(() => {
    if (!filterTertiaryId) {
      setQuaternaryCategories([]);
      return () => {};
    }
    return subscribeValveMaterialChildCategories(filterTertiaryId, setQuaternaryCategories);
  }, [filterTertiaryId]);

  const sortedStockRows = useMemo(
    () => sortValveMaterialStockRows(stockRows, categories),
    [stockRows, categories]
  );

  const visibleRows = useMemo(
    () =>
      filterValveMaterialStockRows(sortedStockRows, {
        primaryCategoryId: filterPrimaryId || undefined,
        secondaryCategoryId: filterSecondaryId || undefined,
        tertiaryCategoryId: filterTertiaryId || undefined,
        quaternaryCategoryId: filterQuaternaryId || undefined,
      }),
    [sortedStockRows, filterPrimaryId, filterSecondaryId, filterTertiaryId, filterQuaternaryId]
  );

  const summary = useMemo(() => summarizeValveMaterialStock(visibleRows), [visibleRows]);

  const totalPages = Math.max(1, Math.ceil(visibleRows.length / STOCK_ITEMS_PER_PAGE));
  const effectivePage = Math.min(listPage, totalPages);

  const pagedRows = useMemo(() => {
    const start = (effectivePage - 1) * STOCK_ITEMS_PER_PAGE;
    return visibleRows.slice(start, start + STOCK_ITEMS_PER_PAGE);
  }, [visibleRows, effectivePage]);

  useEffect(() => {
    if (listPage > totalPages) {
      setListPage(totalPages);
    }
  }, [listPage, totalPages]);

  useEffect(() => {
    setListPage(1);
  }, [filterPrimaryId, filterSecondaryId, filterTertiaryId, filterQuaternaryId]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs text-gray-500">품목 수</p>
          <p className="mt-1 text-2xl font-bold text-gray-900 tabular-nums">{summary.skuCount}</p>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs text-gray-500">입고 합계</p>
          <p className="mt-1 text-2xl font-bold text-gray-900 tabular-nums">
            {summary.inboundTotal.toLocaleString()}
          </p>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs text-gray-500">출고 합계</p>
          <p className="mt-1 text-2xl font-bold text-gray-900 tabular-nums">
            {summary.outboundTotal.toLocaleString()}
          </p>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs text-gray-500">현재고 합계 (현재 시점)</p>
          <p
            className={`mt-1 text-2xl font-bold tabular-nums ${
              summary.balanceTotal < 0 ? 'text-red-600' : 'text-blue-700'
            }`}
          >
            {summary.balanceTotal.toLocaleString()}
          </p>
          {summary.negativeSkuCount > 0 && (
            <p className="mt-1 text-xs text-red-600">마이너스 품목 {summary.negativeSkuCount}건</p>
          )}
        </div>
      </div>

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <div className="mb-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-4 gap-4 items-end">
            <div>
              <label htmlFor="stock-primary-filter" className="block text-sm font-medium text-gray-700 mb-1">
                1차 카테고리
              </label>
              <select
                id="stock-primary-filter"
                value={filterPrimaryId}
                onChange={(e) => {
                  setFilterPrimaryId(e.target.value);
                  setFilterSecondaryId('');
                  setFilterTertiaryId('');
                  setFilterQuaternaryId('');
                }}
                className={valveMaterialSelectClassName}
              >
                <option value="">전체</option>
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
                  <label htmlFor="stock-secondary-filter" className="block text-sm font-medium text-gray-700 mb-1">
                    2차 카테고리
                  </label>
                  <select
                    id="stock-secondary-filter"
                    value={filterSecondaryId}
                    onChange={(e) => {
                      setFilterSecondaryId(e.target.value);
                      setFilterTertiaryId('');
                      setFilterQuaternaryId('');
                    }}
                    className={valveMaterialSelectClassName}
                    disabled={!filterPrimaryId}
                  >
                    <option value="">
                      {!filterPrimaryId ? '1차를 먼저 선택' : '전체'}
                    </option>
                    {secondaryCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="stock-tertiary-filter" className="block text-sm font-medium text-gray-700 mb-1">
                    3차 카테고리
                  </label>
                  <select
                    id="stock-tertiary-filter"
                    value={filterTertiaryId}
                    onChange={(e) => {
                      setFilterTertiaryId(e.target.value);
                      setFilterQuaternaryId('');
                    }}
                    className={valveMaterialSelectClassName}
                    disabled={!filterSecondaryId}
                  >
                    <option value="">
                      {!filterSecondaryId ? '2차를 먼저 선택' : '전체'}
                    </option>
                    {tertiaryCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="stock-quaternary-filter" className="block text-sm font-medium text-gray-700 mb-1">
                    4차 카테고리
                  </label>
                  <select
                    id="stock-quaternary-filter"
                    value={filterQuaternaryId}
                    onChange={(e) => setFilterQuaternaryId(e.target.value)}
                    className={valveMaterialSelectClassName}
                    disabled={!filterTertiaryId}
                  >
                    <option value="">
                      {!filterTertiaryId ? '3차를 먼저 선택' : '전체'}
                    </option>
                    {quaternaryCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </div>
        </div>

        {loadWarning && (
          <p className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status">
            {loadWarning}
          </p>
        )}
        {loadError && (
          <p className="mb-4 text-sm text-red-600" role="alert">
            {loadError}
          </p>
        )}

        {loading ? (
          <div className="py-12 text-center text-gray-600">재고를 계산하는 중…</div>
        ) : visibleRows.length === 0 ? (
          <div className="py-12 text-center text-gray-500">
            {sortedStockRows.length === 0
              ? '표시할 재고가 없습니다. 입출고 등록 후에도 비어 있으면 집계 동기화 스크립트가 필요할 수 있습니다.'
              : '조건에 맞는 재고 품목이 없습니다.'}
          </div>
        ) : (
          <div className="overflow-x-auto -mx-4 sm:mx-0">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">No.</th>
                  <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">1차</th>
                  <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">2차</th>
                  <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">3차</th>
                  <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">4차</th>
                  <th className="px-4 py-3 text-right font-medium text-gray-700 whitespace-nowrap">입고</th>
                  <th className="px-4 py-3 text-right font-medium text-gray-700 whitespace-nowrap">출고</th>
                  <th className="px-4 py-3 text-right font-medium text-gray-700 whitespace-nowrap">현재고</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {pagedRows.map((row, index) => {
                  const no = visibleRows.length - ((effectivePage - 1) * STOCK_ITEMS_PER_PAGE + index);
                  return (
                    <tr key={row.key} className="hover:bg-gray-50">
                      <td className="px-4 py-3 text-gray-900 tabular-nums">{no}</td>
                      <td className="px-4 py-3 text-gray-900 whitespace-nowrap">{row.primaryCategory}</td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                        {row.secondaryCategory || '—'}
                      </td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                        {row.tertiaryCategory || '—'}
                      </td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                        {row.quaternaryCategory || '—'}
                      </td>
                      <td className="px-4 py-3 text-right text-gray-900 tabular-nums">
                        {row.inboundTotal.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right text-gray-900 tabular-nums">
                        {row.outboundTotal.toLocaleString()}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-medium tabular-nums ${
                          row.balance < 0 ? 'text-red-600' : row.balance === 0 ? 'text-gray-500' : 'text-blue-700'
                        }`}
                      >
                        {row.balance.toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {!loading && totalPages > 1 && (
          <div className="mt-4 pt-4 border-t border-gray-200 flex flex-col gap-3">
            <p className="text-xs sm:text-sm text-gray-700 text-center min-w-0">
              전체 <span className="font-medium">{visibleRows.length}</span>건 중{' '}
              <span className="font-medium tabular-nums">
                {(effectivePage - 1) * STOCK_ITEMS_PER_PAGE + 1}
              </span>
              -
              <span className="font-medium tabular-nums">
                {Math.min(effectivePage * STOCK_ITEMS_PER_PAGE, visibleRows.length)}
              </span>
              건 표시
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 w-full">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0 min-w-[4.5rem] justify-center whitespace-nowrap"
                onClick={() => setListPage((p) => Math.max(1, p - 1))}
                disabled={effectivePage === 1}
              >
                이전
              </Button>
              <div className="flex flex-wrap items-center justify-center gap-1 max-w-full">
                {getPaginationPageNumbers(effectivePage, totalPages).map((page) => (
                  <button
                    key={page}
                    type="button"
                    onClick={() => setListPage(page)}
                    className={`min-w-[2.25rem] shrink-0 px-2.5 py-1 text-sm rounded whitespace-nowrap tabular-nums ${
                      effectivePage === page
                        ? 'bg-blue-600 text-white'
                        : 'bg-white text-gray-700 hover:bg-gray-100 border border-gray-200'
                    }`}
                  >
                    {page}
                  </button>
                ))}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0 min-w-[4.5rem] justify-center whitespace-nowrap"
                onClick={() => setListPage((p) => Math.min(totalPages, p + 1))}
                disabled={effectivePage === totalPages}
              >
                다음
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}