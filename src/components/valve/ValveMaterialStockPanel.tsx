'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  increment,
  onSnapshot,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import {
  ensureFirebaseAuthForAdmin,
  ensureFirebaseAuthForPublicFirestore,
  waitForFirebaseNonAnonymousUser,
} from '@/lib/ensureFirebaseAuthForAdmin';
import { getAdminApiAuthHeader } from '@/lib/production/fetchProductionMachines';
import { getPaginationPageNumbers } from '@/lib/pagination';
import { readResponseJsonSafe } from '@/lib/utils';
import {
  VALVE_MATERIAL_MOVEMENT_ADJUST,
  VALVE_MATERIAL_RECEIPTS_COLLECTION,
  VALVE_MATERIAL_STOCK_BALANCES_COLLECTION,
  valveMaterialSelectClassName,
  type ValveMaterialCategory,
} from '@/lib/valve/valveMaterialCategory';
import {
  categoryAssemblyFilterToStockOptions,
  receiptLabelsToAssemblyColumns,
  shouldHideOrphanLeverHandleStockRow,
  type CategoryAssemblyForm,
} from '@/lib/valve/valveMaterialCategoryAssemblyUi';
import {
  assemblySecondaryLabels,
  assemblyTertiaryOptions,
  findSecondaryCategory,
  sortedChildren,
} from '@/lib/valve/valveAssemblySpec';
import { useEnsureBallAssemblyPartOptions } from '@/lib/valve/useEnsureBallAssemblyPartOptions';
import { VALVE_ASSEMBLY_FORM_LABELS, VALVE_ASSEMBLY_LIST_HEADERS } from '@/lib/valve/valveProductComposition';
import {
  subscribeValveMaterialPrimaryCategories,
  subscribeAllValveMaterialCategories,
} from '@/lib/valve/valveMaterialCategoryClient';
import { valveMaterialPrimarySkipsSecondary } from '@/lib/valve/valveMaterialCategorySeedData';
import {
  aggregateValveMaterialStock,
  filterValveMaterialStockRows,
  parseValveMaterialReceiptDocForStock,
  sortValveMaterialStockRows,
  shouldHideOutboundOnlyStockRow,
  valveMaterialStockAdjustmentNet,
  type ValveMaterialStockRow,
} from '@/lib/valve/valveMaterialStock';
import {
  buildPathKeyFromReceipt,
  movementDeltaQuantity,
  parseValveMaterialStockBalanceDoc,
  receiptForStockFromSubmit,
  valveMaterialStockBalanceDocId,
  valveMaterialStockBalanceMetaFields,
  valveMaterialStockRowToBalanceMeta,
} from '@/lib/valve/valveMaterialStockBalance';
import {
  balanceDocIdForStockRow,
  receiptDocMatchesStockRow,
  stockBalanceWritePayloadFromRow,
} from '@/lib/valve/valveMaterialStockRowMaintenance';
import { commitValveMaterialReceiptDeletes } from '@/lib/valve/valveMaterialReceiptStockSync';
import { toLocalDateTimeInputValue } from '@/lib/dateInput';
import { ValveMaterialAdjustHistorySection } from '@/components/valve/ValveMaterialAdjustHistorySection';
import { ValveCenteredFeedbackStack } from '@/components/valve/ValveCenteredFeedbackBanner';
import { Button, DateTimeInput, Input } from '@/components/ui';

const STOCK_ITEMS_PER_PAGE = 10;

const EMPTY_SPEC_FILTER = {
  bodyCategoryId: '',
  ballCategoryId: '',
  insertCategoryId: '',
  stemCategoryId: '',
  handleCategoryId: '',
  handleColorCategoryId: '',
} as const;

type StockAssemblyFilter = Pick<
  CategoryAssemblyForm,
  | 'primaryCategoryId'
  | 'bodyCategoryId'
  | 'ballCategoryId'
  | 'insertCategoryId'
  | 'stemCategoryId'
  | 'handleCategoryId'
  | 'handleColorCategoryId'
>;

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
  const [assemblyFilter, setAssemblyFilter] = useState<StockAssemblyFilter>({
    primaryCategoryId: '',
    ...EMPTY_SPEC_FILTER,
  });
  const [listPage, setListPage] = useState(1);
  const [refreshing, setRefreshing] = useState(false);
  const [adjustTarget, setAdjustTarget] = useState<ValveMaterialStockRow | null>(null);
  const [adjustActualStock, setAdjustActualStock] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustReceivedOn, setAdjustReceivedOn] = useState(() => toLocalDateTimeInputValue());
  const [adjustSaving, setAdjustSaving] = useState(false);
  const [adjustError, setAdjustError] = useState('');
  const [editStockRow, setEditStockRow] = useState<ValveMaterialStockRow | null>(null);
  const [editStockForm, setEditStockForm] = useState({ inbound: '', outbound: '', balance: '' });
  const [editStockSaving, setEditStockSaving] = useState(false);
  const [editStockError, setEditStockError] = useState('');
  const [deletingStockKey, setDeletingStockKey] = useState<string | null>(null);
  const [stockFeedback, setStockFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const refreshStockRef = useRef<(() => Promise<void>) | null>(null);

  const openAdjustModal = (row: ValveMaterialStockRow) => {
    setAdjustTarget(row);
    setAdjustActualStock(String(row.balance));
    setAdjustReason('');
    setAdjustReceivedOn(toLocalDateTimeInputValue());
    setAdjustError('');
  };

  const closeAdjustModal = () => {
    setAdjustTarget(null);
    setAdjustError('');
  };

  const handleSaveAdjust = async () => {
    if (!adjustTarget) return;
    const reason = adjustReason.trim();
    if (!reason) {
      setAdjustError('조정 사유를 입력해 주세요.');
      return;
    }
    if (!adjustReceivedOn.trim()) {
      setAdjustError('조정일시를 입력해 주세요.');
      return;
    }
    const actual = Number.parseInt(adjustActualStock, 10);
    if (!Number.isInteger(actual) || actual < 0) {
      setAdjustError('실물 재고는 0 이상의 정수로 입력해 주세요.');
      return;
    }
    const balanceDelta = actual - adjustTarget.balance;
    if (balanceDelta === 0) {
      setAdjustError('시스템 재고와 실물 재고가 같습니다. 변경할 수 없습니다.');
      return;
    }

    setAdjustSaving(true);
    setAdjustError('');
    try {
      await ensureFirebaseAuthForAdmin();
      const stockMeta = valveMaterialStockRowToBalanceMeta(adjustTarget);
      const qty = Math.abs(balanceDelta);
      const stockReceipt = receiptForStockFromSubmit(VALVE_MATERIAL_MOVEMENT_ADJUST, stockMeta, qty);
      const pathKey = buildPathKeyFromReceipt(stockReceipt);
      const balanceDocId = valveMaterialStockBalanceDocId(pathKey);
      const deltas = movementDeltaQuantity(VALVE_MATERIAL_MOVEMENT_ADJUST, qty, balanceDelta);

      const batch = writeBatch(db);
      const receiptRef = doc(collection(db, VALVE_MATERIAL_RECEIPTS_COLLECTION));
      const balanceRef = doc(db, VALVE_MATERIAL_STOCK_BALANCES_COLLECTION, balanceDocId);

      batch.set(receiptRef, {
        movementType: VALVE_MATERIAL_MOVEMENT_ADJUST,
        ...stockMeta,
        receivedOn: adjustReceivedOn.trim(),
        quantity: qty,
        balanceDelta,
        balanceBefore: adjustTarget.balance,
        balanceAfter: actual,
        memo: reason,
        createdAt: serverTimestamp(),
        createdBy: auth.currentUser?.uid ?? 'admin',
      });

      batch.set(
        balanceRef,
        {
          ...valveMaterialStockBalanceMetaFields(stockReceipt, pathKey),
          inboundTotal: increment(deltas.inbound),
          outboundTotal: increment(deltas.outbound),
          balance: increment(deltas.balance),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      await batch.commit();
      closeAdjustModal();
      await refreshStockRef.current?.();
    } catch (e) {
      console.error('재고 조정 오류:', e);
      setAdjustError('조정 저장에 실패했습니다. Firestore 규칙을 확인해 주세요.');
    } finally {
      setAdjustSaving(false);
    }
  };

  const openEditStockModal = (row: ValveMaterialStockRow) => {
    setEditStockRow(row);
    setEditStockForm({
      inbound: String(row.inboundTotal),
      outbound: String(row.outboundTotal),
      balance: String(row.balance),
    });
    setEditStockError('');
    setStockFeedback(null);
  };

  const closeEditStockModal = () => {
    if (editStockSaving) return;
    setEditStockRow(null);
    setEditStockError('');
  };

  const handleSaveStockEdit = async () => {
    if (!editStockRow) return;
    const inbound = Number.parseInt(editStockForm.inbound, 10);
    const outbound = Number.parseInt(editStockForm.outbound, 10);
    const balance = Number.parseInt(editStockForm.balance, 10);
    if (![inbound, outbound, balance].every((n) => Number.isInteger(n) && n >= 0)) {
      setEditStockError('입고·출고·현재고는 0 이상의 정수로 입력해 주세요.');
      return;
    }

    setEditStockSaving(true);
    setEditStockError('');
    try {
      await ensureFirebaseAuthForAdmin();
      const balanceRef = doc(
        db,
        VALVE_MATERIAL_STOCK_BALANCES_COLLECTION,
        balanceDocIdForStockRow(editStockRow)
      );
      const batch = writeBatch(db);
      batch.set(
        balanceRef,
        {
          ...stockBalanceWritePayloadFromRow(editStockRow),
          inboundTotal: inbound,
          outboundTotal: outbound,
          balance,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      await batch.commit();
      setEditStockRow(null);
      setStockFeedback({
        type: 'success',
        text: '재고 집계를 수정했습니다. 입·출고 내역과 숫자가 다를 수 있습니다.',
      });
      await refreshStockRef.current?.();
    } catch (e) {
      console.error('재고 집계 수정 오류:', e);
      setEditStockError('수정에 실패했습니다. Firestore 규칙을 확인해 주세요.');
    } finally {
      setEditStockSaving(false);
    }
  };

  const handleDeleteStockRow = async (row: ValveMaterialStockRow) => {
    if (
      !window.confirm(
        '이 품목의 재고 집계와 연결된 입·출고·조정 내역이 모두 삭제됩니다. 계속하시겠습니까?'
      )
    ) {
      return;
    }
    setStockFeedback(null);
    setDeletingStockKey(row.key);
    try {
      await ensureFirebaseAuthForAdmin();
      const balanceRef = doc(db, VALVE_MATERIAL_STOCK_BALANCES_COLLECTION, balanceDocIdForStockRow(row));
      const receiptSnap = await getDocs(collection(db, VALVE_MATERIAL_RECEIPTS_COLLECTION));
      const matching = receiptSnap.docs.filter((d) =>
        receiptDocMatchesStockRow(d.data() as Record<string, unknown>, row)
      );

      if (matching.length === 0) {
        const batch = writeBatch(db);
        batch.delete(balanceRef);
        await batch.commit();
      } else {
        const receiptIds = matching.map((d) => d.id);
        const CHUNK = 400;
        for (let i = 0; i < receiptIds.length; i += CHUNK) {
          await commitValveMaterialReceiptDeletes(db, receiptIds.slice(i, i + CHUNK));
        }
        const batch = writeBatch(db);
        batch.delete(balanceRef);
        await batch.commit();
      }

      setStockFeedback({
        type: 'success',
        text: `품목 재고를 삭제했습니다. 자재 입출고 내역에도 반영됩니다.${
          matching.length > 0 ? ` (내역 ${matching.length}건)` : ''
        }`,
      });
      await refreshStockRef.current?.();
    } catch (e) {
      console.error('재고 삭제 오류:', e);
      setStockFeedback({
        type: 'error',
        text: '삭제에 실패했습니다. Firestore 규칙을 확인해 주세요.',
      });
    } finally {
      setDeletingStockKey(null);
    }
  };

  const primarySkipsSecondary = useMemo(() => {
    if (!assemblyFilter.primaryCategoryId) return false;
    const label =
      primaryCategories.find((c) => c.id === assemblyFilter.primaryCategoryId)?.label ?? '';
    return valveMaterialPrimarySkipsSecondary(label);
  }, [assemblyFilter.primaryCategoryId, primaryCategories]);

  const filterPrimaryLabel = useMemo(
    () => primaryCategories.find((c) => c.id === assemblyFilter.primaryCategoryId)?.label ?? '',
    [assemblyFilter.primaryCategoryId, primaryCategories]
  );

  const assemblySecLabels = useMemo(() => assemblySecondaryLabels(filterPrimaryLabel), [filterPrimaryLabel]);

  const bodyOptions = useMemo(() => {
    if (!assemblyFilter.primaryCategoryId || primarySkipsSecondary) return [];
    const sec = findSecondaryCategory(categories, assemblyFilter.primaryCategoryId, assemblySecLabels.body);
    return sec ? sortedChildren(categories, sec.id) : [];
  }, [assemblyFilter.primaryCategoryId, assemblySecLabels.body, categories, primarySkipsSecondary]);

  const ballOptions = useMemo(() => {
    if (!assemblyFilter.primaryCategoryId || primarySkipsSecondary) return [];
    return assemblyTertiaryOptions(
      categories,
      assemblyFilter.primaryCategoryId,
      filterPrimaryLabel,
      'ball'
    );
  }, [assemblyFilter.primaryCategoryId, categories, filterPrimaryLabel, primarySkipsSecondary]);

  useEnsureBallAssemblyPartOptions(
    assemblyFilter.primaryCategoryId,
    filterPrimaryLabel,
    categories,
    primarySkipsSecondary
  );

  const insertOptions = useMemo(() => {
    if (!assemblyFilter.primaryCategoryId || primarySkipsSecondary) return [];
    const sec = findSecondaryCategory(categories, assemblyFilter.primaryCategoryId, assemblySecLabels.insert);
    return sec ? sortedChildren(categories, sec.id) : [];
  }, [assemblyFilter.primaryCategoryId, assemblySecLabels.insert, categories, primarySkipsSecondary]);

  const stemOptions = useMemo(() => {
    if (!assemblyFilter.primaryCategoryId || primarySkipsSecondary) return [];
    const sec = findSecondaryCategory(categories, assemblyFilter.primaryCategoryId, assemblySecLabels.stem);
    return sec ? sortedChildren(categories, sec.id) : [];
  }, [assemblyFilter.primaryCategoryId, assemblySecLabels.stem, categories, primarySkipsSecondary]);

  const handleOptions = useMemo(() => {
    if (!assemblyFilter.primaryCategoryId || primarySkipsSecondary) return [];
    const sec = findSecondaryCategory(categories, assemblyFilter.primaryCategoryId, assemblySecLabels.handle);
    return sec ? sortedChildren(categories, sec.id) : [];
  }, [assemblyFilter.primaryCategoryId, assemblySecLabels.handle, categories, primarySkipsSecondary]);

  const handleColorOptions = useMemo(() => {
    if (!assemblyFilter.handleCategoryId) return [];
    return sortedChildren(categories, assemblyFilter.handleCategoryId);
  }, [assemblyFilter.handleCategoryId, categories]);

  useEffect(() => {
    let unsubBalances = () => {};
    let unsubReceiptsFallback = () => {};
    let unsubAllCats = () => {};
    let unsubPrimary = () => {};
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
          await waitForFirebaseNonAnonymousUser();
        } else if (!auth.currentUser) {
          await ensureFirebaseAuthForPublicFirestore();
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

      subscribeClientBalances();

      refreshStockRef.current = async () => {
        setRefreshing(true);
        try {
          const snap = await getDocs(query(collection(db, VALVE_MATERIAL_STOCK_BALANCES_COLLECTION)));
          const parsed = snap.docs
            .map((d) => parseValveMaterialStockBalanceDoc(d.id, d.data() as Record<string, unknown>))
            .filter((r): r is ValveMaterialStockRow => r != null);
          setStockRows(parsed);
          setLoadError('');
          setLoadWarning('');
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
      unsubBalances();
      unsubReceiptsFallback();
      unsubAllCats();
      unsubPrimary();
    };
  }, [forAdmin, onBindRefresh]);

  useEffect(() => {
    onRefreshingChange?.(refreshing);
  }, [refreshing, onRefreshingChange]);

  const sortedStockRows = useMemo(
    () => sortValveMaterialStockRows(stockRows, categories),
    [stockRows, categories]
  );

  const stockFilterOptions = useMemo(
    () => categoryAssemblyFilterToStockOptions(assemblyFilter, categories, primarySkipsSecondary),
    [assemblyFilter, categories, primarySkipsSecondary]
  );

  const visibleRows = useMemo(() => {
    const filtered = filterValveMaterialStockRows(sortedStockRows, stockFilterOptions);
    return filtered.filter(
      (row) =>
        !shouldHideOrphanLeverHandleStockRow(row, filtered) && !shouldHideOutboundOnlyStockRow(row)
    );
  }, [sortedStockRows, stockFilterOptions]);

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
  }, [assemblyFilter]);

  return (
    <div className="space-y-6">
      <section
        className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6"
        aria-labelledby="stock-search-heading"
      >
        <h2 id="stock-search-heading" className="text-base font-semibold text-gray-900">
          검색
        </h2>
        <p className="mt-1 mb-4 text-sm text-gray-600">
          조립 일정과 동일한 품목 기준으로 재고를 조회합니다. 선택하지 않은 항목은 전체입니다.
        </p>
        <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-7">
            <div>
              <label htmlFor="stock-primary-filter" className="mb-1 block text-sm font-medium text-gray-700">
                {VALVE_ASSEMBLY_FORM_LABELS.valveType}
              </label>
              <select
                id="stock-primary-filter"
                value={assemblyFilter.primaryCategoryId}
                onChange={(e) => {
                  setAssemblyFilter({
                    primaryCategoryId: e.target.value,
                    ...EMPTY_SPEC_FILTER,
                  });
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
                  <label htmlFor="stock-body-filter" className="mb-1 block text-sm font-medium text-gray-700">
                    {VALVE_ASSEMBLY_FORM_LABELS.body}
                  </label>
                  <select
                    id="stock-body-filter"
                    value={assemblyFilter.bodyCategoryId}
                    onChange={(e) =>
                      setAssemblyFilter((prev) => ({
                        ...prev,
                        bodyCategoryId: e.target.value,
                      }))
                    }
                    className={valveMaterialSelectClassName}
                    disabled={!assemblyFilter.primaryCategoryId}
                  >
                    <option value="">
                      {!assemblyFilter.primaryCategoryId
                        ? `${VALVE_ASSEMBLY_FORM_LABELS.valveType} 선택 후`
                        : '전체'}
                    </option>
                    {bodyOptions.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="stock-insert-filter" className="mb-1 block text-sm font-medium text-gray-700">
                    {VALVE_ASSEMBLY_FORM_LABELS.insert}
                  </label>
                  <select
                    id="stock-insert-filter"
                    value={assemblyFilter.insertCategoryId}
                    onChange={(e) =>
                      setAssemblyFilter((prev) => ({
                        ...prev,
                        insertCategoryId: e.target.value,
                      }))
                    }
                    className={valveMaterialSelectClassName}
                    disabled={!assemblyFilter.primaryCategoryId}
                  >
                    <option value="">
                      {!assemblyFilter.primaryCategoryId
                        ? `${VALVE_ASSEMBLY_FORM_LABELS.valveType} 선택 후`
                        : '전체'}
                    </option>
                    {insertOptions.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="stock-ball-filter" className="mb-1 block text-sm font-medium text-gray-700">
                    {VALVE_ASSEMBLY_FORM_LABELS.ball}
                  </label>
                  <select
                    id="stock-ball-filter"
                    value={assemblyFilter.ballCategoryId}
                    onChange={(e) =>
                      setAssemblyFilter((prev) => ({
                        ...prev,
                        ballCategoryId: e.target.value,
                      }))
                    }
                    className={valveMaterialSelectClassName}
                    disabled={!assemblyFilter.primaryCategoryId}
                  >
                    <option value="">
                      {!assemblyFilter.primaryCategoryId
                        ? `${VALVE_ASSEMBLY_FORM_LABELS.valveType} 선택 후`
                        : '전체'}
                    </option>
                    {ballOptions.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="stock-stem-filter" className="mb-1 block text-sm font-medium text-gray-700">
                    {VALVE_ASSEMBLY_FORM_LABELS.stem}
                  </label>
                  <select
                    id="stock-stem-filter"
                    value={assemblyFilter.stemCategoryId}
                    onChange={(e) =>
                      setAssemblyFilter((prev) => ({
                        ...prev,
                        stemCategoryId: e.target.value,
                      }))
                    }
                    className={valveMaterialSelectClassName}
                    disabled={!assemblyFilter.primaryCategoryId}
                  >
                    <option value="">
                      {!assemblyFilter.primaryCategoryId
                        ? `${VALVE_ASSEMBLY_FORM_LABELS.valveType} 선택 후`
                        : '전체'}
                    </option>
                    {stemOptions.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="stock-handle-filter" className="mb-1 block text-sm font-medium text-gray-700">
                    {VALVE_ASSEMBLY_FORM_LABELS.handle}
                  </label>
                  <select
                    id="stock-handle-filter"
                    value={assemblyFilter.handleCategoryId}
                    onChange={(e) =>
                      setAssemblyFilter((prev) => ({
                        ...prev,
                        handleCategoryId: e.target.value,
                        handleColorCategoryId:
                          e.target.value && e.target.value === prev.handleCategoryId
                            ? prev.handleColorCategoryId
                            : '',
                      }))
                    }
                    className={valveMaterialSelectClassName}
                    disabled={!assemblyFilter.primaryCategoryId}
                  >
                    <option value="">
                      {!assemblyFilter.primaryCategoryId
                        ? `${VALVE_ASSEMBLY_FORM_LABELS.valveType} 선택 후`
                        : '전체'}
                    </option>
                    {handleOptions.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="stock-color-filter" className="mb-1 block text-sm font-medium text-gray-700">
                    {VALVE_ASSEMBLY_FORM_LABELS.color}
                  </label>
                  <select
                    id="stock-color-filter"
                    value={assemblyFilter.handleColorCategoryId}
                    onChange={(e) =>
                      setAssemblyFilter((prev) => ({
                        ...prev,
                        handleColorCategoryId: e.target.value,
                      }))
                    }
                    className={valveMaterialSelectClassName}
                    disabled={!assemblyFilter.primaryCategoryId || !assemblyFilter.handleCategoryId}
                  >
                    <option value="">
                      {!assemblyFilter.primaryCategoryId
                        ? `${VALVE_ASSEMBLY_FORM_LABELS.valveType} 선택 후`
                        : !assemblyFilter.handleCategoryId
                          ? `${VALVE_ASSEMBLY_FORM_LABELS.handle}을 먼저 선택`
                          : '전체'}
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
      </section>

      <section
        className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden"
        aria-label="재고 목록"
      >
        <div className="p-4 sm:p-6">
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
                  <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">
                    {VALVE_ASSEMBLY_LIST_HEADERS.valveType}
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">
                    {VALVE_ASSEMBLY_LIST_HEADERS.body}
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">
                    {VALVE_ASSEMBLY_LIST_HEADERS.insert}
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">
                    {VALVE_ASSEMBLY_LIST_HEADERS.ball}
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">
                    {VALVE_ASSEMBLY_LIST_HEADERS.stem}
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">
                    {VALVE_ASSEMBLY_LIST_HEADERS.handle}
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">
                    {VALVE_ASSEMBLY_LIST_HEADERS.color}
                  </th>
                  <th className="px-4 py-3 text-right font-medium text-gray-700 whitespace-nowrap">입고</th>
                  <th className="px-4 py-3 text-right font-medium text-gray-700 whitespace-nowrap">출고</th>
                  <th className="px-4 py-3 text-right font-medium text-gray-700 whitespace-nowrap">조정합계</th>
                  <th className="px-4 py-3 text-right font-medium text-gray-700 whitespace-nowrap">현재고</th>
                  {forAdmin && (
                    <th className="px-4 py-3 text-center font-medium text-gray-700 whitespace-nowrap">
                      관리
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {pagedRows.map((row, index) => {
                  const no = visibleRows.length - ((effectivePage - 1) * STOCK_ITEMS_PER_PAGE + index);
                  const adjustmentNet = valveMaterialStockAdjustmentNet(row);
                  const cols = receiptLabelsToAssemblyColumns(
                    row.primaryCategory,
                    row.secondaryCategory,
                    row.tertiaryCategory,
                    row.quaternaryCategory
                  );
                  return (
                    <tr key={row.key} className="hover:bg-gray-50">
                      <td className="px-4 py-3 text-gray-900 tabular-nums">{no}</td>
                      <td className="px-4 py-3 text-gray-900 whitespace-nowrap">{cols.valveType}</td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{cols.body || '—'}</td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{cols.insert || '—'}</td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{cols.ball || '—'}</td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{cols.stem || '—'}</td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{cols.handle || '—'}</td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{cols.color || '—'}</td>
                      <td className="px-4 py-3 text-right text-gray-900 tabular-nums">
                        {row.inboundTotal.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right text-gray-900 tabular-nums">
                        {row.outboundTotal.toLocaleString()}
                      </td>
                      <td
                        className={`px-4 py-3 text-right tabular-nums ${
                          adjustmentNet > 0
                            ? 'text-blue-700'
                            : adjustmentNet < 0
                              ? 'text-red-600'
                              : 'text-gray-500'
                        }`}
                      >
                        {adjustmentNet === 0
                          ? '0'
                          : adjustmentNet > 0
                            ? `+${adjustmentNet.toLocaleString()}`
                            : adjustmentNet.toLocaleString()}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-medium tabular-nums ${
                          row.balance < 0 ? 'text-red-600' : row.balance === 0 ? 'text-gray-500' : 'text-blue-700'
                        }`}
                      >
                        {row.balance.toLocaleString()}
                      </td>
                      {forAdmin && (
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          <div className="inline-flex flex-wrap items-center justify-center gap-0.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 px-1.5 text-[11px] min-w-0"
                              disabled={deletingStockKey === row.key || editStockSaving}
                              onClick={() => openAdjustModal(row)}
                            >
                              조정
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 px-1.5 text-[11px] min-w-0"
                              disabled={deletingStockKey === row.key || editStockSaving || adjustSaving}
                              onClick={() => openEditStockModal(row)}
                            >
                              수정
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 px-1.5 text-[11px] min-w-0 text-red-600 border-red-200 hover:bg-red-50"
                              disabled={deletingStockKey === row.key || editStockSaving || adjustSaving}
                              onClick={() => void handleDeleteStockRow(row)}
                            >
                              {deletingStockKey === row.key ? '…' : '삭제'}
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

        {forAdmin && editStockRow && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
            <div className="w-full max-w-md rounded-lg bg-white shadow-xl">
              <div className="border-b border-gray-200 px-5 py-4">
                <h3 className="text-lg font-semibold text-gray-900">재고 집계 수정</h3>
                <p className="mt-1 text-sm text-gray-600">
                  입·출고·조정 내역은 그대로 두고, 표시용 집계 숫자만 바꿉니다.
                </p>
              </div>
              <div className="space-y-4 px-5 py-4">
                <Input
                  label="입고 합계"
                  type="number"
                  min={0}
                  step={1}
                  value={editStockForm.inbound}
                  onChange={(e) => setEditStockForm((f) => ({ ...f, inbound: e.target.value }))}
                />
                <Input
                  label="출고 합계"
                  type="number"
                  min={0}
                  step={1}
                  value={editStockForm.outbound}
                  onChange={(e) => setEditStockForm((f) => ({ ...f, outbound: e.target.value }))}
                />
                <Input
                  label="현재고"
                  type="number"
                  min={0}
                  step={1}
                  value={editStockForm.balance}
                  onChange={(e) => setEditStockForm((f) => ({ ...f, balance: e.target.value }))}
                />
                {editStockError && (
                  <p className="text-sm text-red-600" role="alert">
                    {editStockError}
                  </p>
                )}
              </div>
              <div className="flex justify-end gap-2 border-t border-gray-200 px-5 py-4">
                <Button type="button" variant="secondary" disabled={editStockSaving} onClick={closeEditStockModal}>
                  취소
                </Button>
                <Button type="button" disabled={editStockSaving} onClick={() => void handleSaveStockEdit()}>
                  {editStockSaving ? '저장 중…' : '저장'}
                </Button>
              </div>
            </div>
          </div>
        )}

        {forAdmin && adjustTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
            <div className="w-full max-w-md rounded-lg bg-white shadow-xl">
              <div className="border-b border-gray-200 px-5 py-4">
                <h3 className="text-lg font-semibold text-gray-900">재고 조정</h3>
                <p className="mt-1 text-sm text-gray-600">
                  {receiptLabelsToAssemblyColumns(
                    adjustTarget.primaryCategory,
                    adjustTarget.secondaryCategory,
                    adjustTarget.tertiaryCategory,
                    adjustTarget.quaternaryCategory
                  ).valveType}{' '}
                  · 시스템 현재고 {adjustTarget.balance.toLocaleString()}
                </p>
              </div>
              <div className="space-y-4 px-5 py-4">
                <DateTimeInput
                  label="조정일시"
                  value={adjustReceivedOn}
                  onChange={(e) => setAdjustReceivedOn(e.target.value)}
                  required
                />
                <Input
                  label="실물 재고"
                  type="number"
                  min={0}
                  step={1}
                  value={adjustActualStock}
                  onChange={(e) => setAdjustActualStock(e.target.value)}
                  required
                />
                <Input
                  label="조정 사유"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="예: 실사 차이 보정"
                  required
                />
                {adjustError && (
                  <p className="text-sm text-red-600" role="alert">
                    {adjustError}
                  </p>
                )}
              </div>
              <div className="flex justify-end gap-2 border-t border-gray-200 px-5 py-4">
                <Button type="button" variant="secondary" disabled={adjustSaving} onClick={closeAdjustModal}>
                  취소
                </Button>
                <Button type="button" disabled={adjustSaving} onClick={() => void handleSaveAdjust()}>
                  {adjustSaving ? '저장 중…' : '저장'}
                </Button>
              </div>
            </div>
          </div>
        )}

        <ValveCenteredFeedbackStack
          className="mt-4"
          error={stockFeedback?.type === 'error' ? stockFeedback.text : undefined}
          success={stockFeedback?.type === 'success' ? stockFeedback.text : undefined}
        />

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
      </section>

      <ValveMaterialAdjustHistorySection forAdmin={forAdmin} stockFilter={stockFilterOptions} />
    </div>
  );
}