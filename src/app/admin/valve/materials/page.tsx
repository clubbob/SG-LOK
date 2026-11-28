'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { ensureFirebaseAuthForAdmin } from '@/lib/ensureFirebaseAuthForAdmin';
import { getAdminApiAuthHeader } from '@/lib/production/fetchProductionMachines';
import { getPaginationPageNumbers } from '@/lib/pagination';
import { formatYmdDateLabel, toLocalDateInputValue } from '@/lib/dateInput';
import { formatDateTime24, readResponseJsonSafe } from '@/lib/utils';
import { Button, DateInput, Input } from '@/components/ui';
import {
  VALVE_MATERIAL_MOVEMENT_ADJUST,
  VALVE_MATERIAL_MOVEMENT_IN,
  VALVE_MATERIAL_MOVEMENT_OUT,
  VALVE_MATERIAL_RECEIPTS_COLLECTION,
  VALVE_MATERIAL_STOCK_BALANCES_COLLECTION,
  valveMaterialSelectClassName,
  type ValveMaterialCategory,
  type ValveMaterialMovementType,
} from '@/lib/valve/valveMaterialCategory';
import {
  categoryAssemblyFormDisplayColumns,
  categoryAssemblyReceiptSubmitLeaf,
  categoryReceiptPathFromLeaf,
  EMPTY_CATEGORY_ASSEMBLY_FORM,
  type CategoryAssemblyColumns,
  type CategoryAssemblyForm,
} from '@/lib/valve/valveMaterialCategoryAssemblyUi';
import {
  assemblySecondaryLabels,
  findSecondaryCategory,
  sortedChildren,
} from '@/lib/valve/valveAssemblySpec';
import { VALVE_ASSEMBLY_FORM_LABELS, VALVE_ASSEMBLY_LIST_HEADERS } from '@/lib/valve/valveProductComposition';
import {
  buildPathKeyFromReceipt,
  receiptForStockFromSubmit,
  valveMaterialStockBalanceDocId,
  valveMaterialStockBalanceMetaFields,
} from '@/lib/valve/valveMaterialStockBalance';
import {
  subscribeAllValveMaterialCategories,
  subscribeValveMaterialPrimaryCategories,
} from '@/lib/valve/valveMaterialCategoryClient';
import { valveMaterialPrimarySkipsSecondary } from '@/lib/valve/valveMaterialCategorySeedData';
import {
  groupValveMaterialReceiptListRows,
  parseValveMaterialReceiptSourceRow,
  receiptOnInDateRange,
  type ValveMaterialReceiptSourceRow,
} from '@/lib/valve/valveMaterialReceiptList';
type RegistrationTab = typeof VALVE_MATERIAL_MOVEMENT_IN | typeof VALVE_MATERIAL_MOVEMENT_OUT;
type HistoryTab =
  | typeof VALVE_MATERIAL_MOVEMENT_IN
  | typeof VALVE_MATERIAL_MOVEMENT_OUT
  | typeof VALVE_MATERIAL_MOVEMENT_ADJUST;

const HISTORY_TABS: { id: HistoryTab; label: string }[] = [
  { id: VALVE_MATERIAL_MOVEMENT_IN, label: '입고 내역' },
  { id: VALVE_MATERIAL_MOVEMENT_OUT, label: '출고 내역' },
  { id: VALVE_MATERIAL_MOVEMENT_ADJUST, label: '조정 내역' },
];

type ReceiptRow = ValveMaterialReceiptSourceRow;

const REGISTRATION_TABS: { id: RegistrationTab; label: string }[] = [
  { id: VALVE_MATERIAL_MOVEMENT_IN, label: '입고 등록' },
  { id: VALVE_MATERIAL_MOVEMENT_OUT, label: '출고 등록' },
];

const EMPTY_SPEC_FIELDS = {
  bodyCategoryId: '',
  insertCategoryId: '',
  stemCategoryId: '',
  handleCategoryId: '',
  handleColorCategoryId: '',
} as const;

type MaterialReceiptForm = CategoryAssemblyForm & {
  receivedOn: string;
  quantity: string;
  memo: string;
};

function createEmptyMaterialReceiptForm(): MaterialReceiptForm {
  return {
    ...EMPTY_CATEGORY_ASSEMBLY_FORM,
    receivedOn: toLocalDateInputValue(),
    quantity: '',
    memo: '',
  };
}

function categoryLabel(items: ValveMaterialCategory[], id: string): string {
  return items.find((c) => c.id === id)?.label ?? '';
}

const RECEIPT_ITEMS_PER_PAGE = 10;

export default function AdminValveMaterialsPage() {
  const searchParams = useSearchParams();
  const [form, setForm] = useState<MaterialReceiptForm>(createEmptyMaterialReceiptForm);
  const [primaryCategories, setPrimaryCategories] = useState<ValveMaterialCategory[]>([]);
  const [allCategories, setAllCategories] = useState<ValveMaterialCategory[]>([]);
  const [rows, setRows] = useState<ReceiptRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoriesReady, setCategoriesReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [categoryNotice, setCategoryNotice] = useState('');
  const [registrationTab, setRegistrationTab] = useState<RegistrationTab>(VALVE_MATERIAL_MOVEMENT_IN);
  const [historyTab, setHistoryTab] = useState<HistoryTab>(VALVE_MATERIAL_MOVEMENT_IN);
  const [inListPage, setInListPage] = useState(1);
  const [outListPage, setOutListPage] = useState(1);
  const [adjustListPage, setAdjustListPage] = useState(1);
  const [inHistoryFrom, setInHistoryFrom] = useState('');
  const [inHistoryTo, setInHistoryTo] = useState('');
  const [outHistoryFrom, setOutHistoryFrom] = useState('');
  const [outHistoryTo, setOutHistoryTo] = useState('');
  const [adjustHistoryFrom, setAdjustHistoryFrom] = useState('');
  const [adjustHistoryTo, setAdjustHistoryTo] = useState('');

  const isInboundTab = registrationTab === VALVE_MATERIAL_MOVEMENT_IN;
  const isAdjustHistory = historyTab === VALVE_MATERIAL_MOVEMENT_ADJUST;
  const isInboundHistory = historyTab === VALVE_MATERIAL_MOVEMENT_IN;

  useEffect(() => {
    if (searchParams.get('history') === 'adjust') {
      setHistoryTab(VALVE_MATERIAL_MOVEMENT_ADJUST);
    }
  }, [searchParams]);

  const primarySkipsSecondary = useMemo(() => {
    if (!form.primaryCategoryId) return false;
    const label = categoryLabel(primaryCategories, form.primaryCategoryId);
    return valveMaterialPrimarySkipsSecondary(label);
  }, [form.primaryCategoryId, primaryCategories]);

  const primaryLabel = useMemo(
    () => categoryLabel(primaryCategories, form.primaryCategoryId),
    [form.primaryCategoryId, primaryCategories]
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

  useEffect(() => {
    let unsubPrimary = () => {};
    let unsubAll = () => {};
    let cancelled = false;

    const run = async () => {
      try {
        await ensureFirebaseAuthForAdmin();
      } catch (e) {
        console.error('Firebase 인증 준비 오류:', e);
        if (!cancelled) setCategoriesReady(true);
        return;
      }
      if (cancelled) return;

      unsubPrimary = subscribeValveMaterialPrimaryCategories(
        (items) => {
          setPrimaryCategories(items);
          setCategoriesReady(true);
        },
        () => setCategoriesReady(true)
      );
      unsubAll = subscribeAllValveMaterialCategories(setAllCategories);
    };

    void run();
    return () => {
      cancelled = true;
      unsubPrimary();
      unsubAll();
    };
  }, []);

  useEffect(() => {
    let unsubscribe = () => {};

    const subscribe = async () => {
      try {
        await ensureFirebaseAuthForAdmin();
      } catch (e) {
        console.error('Firebase 인증 준비 오류:', e);
        setLoading(false);
        return;
      }

      const q = query(
        collection(db, VALVE_MATERIAL_RECEIPTS_COLLECTION),
        orderBy('createdAt', 'desc')
      );

      unsubscribe = onSnapshot(
        q,
        (snapshot) => {
          const next: ReceiptRow[] = snapshot.docs.map((docSnap) => {
            const data = docSnap.data() as Record<string, unknown>;
            const createdAt = data.createdAt as Timestamp | undefined;
            const createdAtDate = createdAt?.toDate?.() ?? null;
            return parseValveMaterialReceiptSourceRow(
              docSnap.id,
              data,
              createdAtDate ? formatDateTime24(createdAtDate) : '-'
            );
          });
          setRows(next);
          setLoading(false);
        },
        (err) => {
          console.error('자재입고 목록 조회 오류:', err);
          setRows([]);
          setLoading(false);
        }
      );
    };

    void subscribe();
    return () => unsubscribe();
  }, []);

  const inRows = useMemo(
    () => rows.filter((r) => r.movementType === VALVE_MATERIAL_MOVEMENT_IN),
    [rows]
  );
  const outRows = useMemo(
    () => rows.filter((r) => r.movementType === VALVE_MATERIAL_MOVEMENT_OUT),
    [rows]
  );
  const adjustRows = useMemo(
    () => rows.filter((r) => r.movementType === VALVE_MATERIAL_MOVEMENT_ADJUST),
    [rows]
  );
  const filteredInRows = useMemo(
    () => inRows.filter((r) => receiptOnInDateRange(r.receivedOn, inHistoryFrom, inHistoryTo)),
    [inRows, inHistoryFrom, inHistoryTo]
  );
  const filteredOutRows = useMemo(
    () => outRows.filter((r) => receiptOnInDateRange(r.receivedOn, outHistoryFrom, outHistoryTo)),
    [outRows, outHistoryFrom, outHistoryTo]
  );
  const filteredAdjustRows = useMemo(
    () => adjustRows.filter((r) => receiptOnInDateRange(r.receivedOn, adjustHistoryFrom, adjustHistoryTo)),
    [adjustRows, adjustHistoryFrom, adjustHistoryTo]
  );
  const tabRows = isInboundHistory
    ? inRows
    : isAdjustHistory
      ? adjustRows
      : outRows;
  const filteredSourceRows = isInboundHistory
    ? filteredInRows
    : isAdjustHistory
      ? filteredAdjustRows
      : filteredOutRows;
  const groupedInRows = useMemo(
    () => groupValveMaterialReceiptListRows(filteredInRows),
    [filteredInRows]
  );
  const groupedOutRows = useMemo(
    () => groupValveMaterialReceiptListRows(filteredOutRows),
    [filteredOutRows]
  );
  const groupedAdjustRows = useMemo(
    () => groupValveMaterialReceiptListRows(filteredAdjustRows),
    [filteredAdjustRows]
  );
  const listRows = isInboundHistory
    ? groupedInRows
    : isAdjustHistory
      ? groupedAdjustRows
      : groupedOutRows;
  const groupedTabRows = useMemo(
    () => groupValveMaterialReceiptListRows(tabRows),
    [tabRows]
  );
  const historyFrom = isInboundHistory
    ? inHistoryFrom
    : isAdjustHistory
      ? adjustHistoryFrom
      : outHistoryFrom;
  const historyTo = isInboundHistory
    ? inHistoryTo
    : isAdjustHistory
      ? adjustHistoryTo
      : outHistoryTo;
  const setHistoryFrom = isInboundHistory
    ? setInHistoryFrom
    : isAdjustHistory
      ? setAdjustHistoryFrom
      : setOutHistoryFrom;
  const setHistoryTo = isInboundHistory
    ? setInHistoryTo
    : isAdjustHistory
      ? setAdjustHistoryTo
      : setOutHistoryTo;
  const historyPeriodActive = Boolean(historyFrom.trim() || historyTo.trim());
  const listPage = isInboundHistory ? inListPage : isAdjustHistory ? adjustListPage : outListPage;
  const setListPage = isInboundHistory
    ? setInListPage
    : isAdjustHistory
      ? setAdjustListPage
      : setOutListPage;

  const listTotalPages = Math.max(1, Math.ceil(listRows.length / RECEIPT_ITEMS_PER_PAGE));
  const listEffectivePage = Math.min(listPage, listTotalPages);

  const pagedListRows = useMemo(() => {
    const start = (listEffectivePage - 1) * RECEIPT_ITEMS_PER_PAGE;
    return listRows.slice(start, start + RECEIPT_ITEMS_PER_PAGE);
  }, [listRows, listEffectivePage]);

  useEffect(() => {
    if (inListPage > Math.max(1, Math.ceil(groupedInRows.length / RECEIPT_ITEMS_PER_PAGE))) {
      setInListPage(Math.max(1, Math.ceil(groupedInRows.length / RECEIPT_ITEMS_PER_PAGE)));
    }
  }, [inListPage, groupedInRows.length]);

  useEffect(() => {
    if (outListPage > Math.max(1, Math.ceil(groupedOutRows.length / RECEIPT_ITEMS_PER_PAGE))) {
      setOutListPage(Math.max(1, Math.ceil(groupedOutRows.length / RECEIPT_ITEMS_PER_PAGE)));
    }
  }, [outListPage, groupedOutRows.length]);

  useEffect(() => {
    if (adjustListPage > Math.max(1, Math.ceil(groupedAdjustRows.length / RECEIPT_ITEMS_PER_PAGE))) {
      setAdjustListPage(Math.max(1, Math.ceil(groupedAdjustRows.length / RECEIPT_ITEMS_PER_PAGE)));
    }
  }, [adjustListPage, groupedAdjustRows.length]);

  useEffect(() => {
    setInListPage(1);
  }, [inHistoryFrom, inHistoryTo]);

  useEffect(() => {
    setOutListPage(1);
  }, [outHistoryFrom, outHistoryTo]);

  useEffect(() => {
    setAdjustListPage(1);
  }, [adjustHistoryFrom, adjustHistoryTo]);

  const handleSeedCategories = async (force: boolean) => {
    setSeeding(true);
    setCategoryNotice('');
    setError('');
    try {
      await ensureFirebaseAuthForAdmin();
      const headers = {
        'Content-Type': 'application/json',
        ...(await getAdminApiAuthHeader()),
      };
      const url = force
        ? '/api/admin/valve/material-categories/seed?force=1'
        : '/api/admin/valve/material-categories/seed';
      const res = await fetch(url, { method: 'POST', headers });
      const data = await readResponseJsonSafe<{ message?: string; skipped?: boolean }>(res);
      if (!res.ok) {
        setError(data?.message || '초기 카테고리 등록에 실패했습니다.');
        return;
      }
      setCategoryNotice(data?.message || '카테고리를 등록했습니다.');
      if (data?.skipped) {
        setError('');
      }
    } catch (e) {
      console.error(e);
      setError('초기 카테고리 등록에 실패했습니다.');
    } finally {
      setSeeding(false);
    }
  };

  const handlePrimaryChange = (value: string) => {
    setForm((prev) => ({
      ...prev,
      primaryCategoryId: value,
      ...EMPTY_SPEC_FIELDS,
    }));
    setError('');
    setSuccess('');
  };

  const handleBodyChange = (value: string) => {
    setForm((prev) => ({ ...prev, bodyCategoryId: value }));
    setError('');
    setSuccess('');
  };

  const handleInsertChange = (value: string) => {
    setForm((prev) => ({ ...prev, insertCategoryId: value }));
    setError('');
    setSuccess('');
  };

  const handleStemChange = (value: string) => {
    setForm((prev) => ({ ...prev, stemCategoryId: value }));
    setError('');
    setSuccess('');
  };

  const handleHandleChange = (value: string) => {
    setForm((prev) => ({
      ...prev,
      handleCategoryId: value,
      handleColorCategoryId: value && value === prev.handleCategoryId ? prev.handleColorCategoryId : '',
    }));
    setError('');
    setSuccess('');
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!form.primaryCategoryId) {
      setError(`${VALVE_ASSEMBLY_FORM_LABELS.valveType}을 선택해 주세요.`);
      return;
    }
    let submitLeafId: string | null = null;
    if (!primarySkipsSecondary) {
      const resolved = categoryAssemblyReceiptSubmitLeaf(
        form,
        handleColorOptions.length > 0
      );
      if (!resolved.ok) {
        setError(resolved.message);
        return;
      }
      submitLeafId = resolved.leafId;
    }
    if (!form.receivedOn.trim()) {
      setError(isInboundTab ? '입고일을 입력해 주세요.' : '출고일을 입력해 주세요.');
      return;
    }
    const qty = Number(form.quantity);
    if (!Number.isInteger(qty) || qty <= 0) {
      setError(
        isInboundTab
          ? '입고 수량은 1 이상의 정수로 입력해 주세요.'
          : '출고 수량은 1 이상의 정수로 입력해 주세요.'
      );
      return;
    }

    const path = primarySkipsSecondary
      ? {
          primaryCategoryId: form.primaryCategoryId,
          secondaryCategoryId: '',
          tertiaryCategoryId: '',
          quaternaryCategoryId: '',
          primaryCategory: categoryLabel(primaryCategories, form.primaryCategoryId),
          secondaryCategory: '',
          tertiaryCategory: '',
          quaternaryCategory: '',
        }
      : categoryReceiptPathFromLeaf(allCategories, submitLeafId!);

    if (!path) {
      setError('선택한 품목 경로를 확인하지 못했습니다.');
      return;
    }

    const displayAssembly = primarySkipsSecondary
      ? null
      : categoryAssemblyFormDisplayColumns(
          form,
          allCategories,
          categoryLabel(primaryCategories, form.primaryCategoryId)
        );

    setSaving(true);
    try {
      await ensureFirebaseAuthForAdmin();

      const batch = writeBatch(db);
      const inboundDelta = registrationTab === VALVE_MATERIAL_MOVEMENT_IN ? qty : 0;
      const outboundDelta = registrationTab === VALVE_MATERIAL_MOVEMENT_OUT ? qty : 0;
      const balanceDelta = inboundDelta - outboundDelta;
      const receivedOn = form.receivedOn.trim();
      const memo = form.memo.trim();

      const stockMeta = {
        primaryCategoryId: path.primaryCategoryId,
        secondaryCategoryId: primarySkipsSecondary ? null : path.secondaryCategoryId || null,
        tertiaryCategoryId: primarySkipsSecondary ? null : path.tertiaryCategoryId || null,
        quaternaryCategoryId: primarySkipsSecondary ? null : path.quaternaryCategoryId || null,
        primaryCategory: path.primaryCategory,
        secondaryCategory: primarySkipsSecondary ? '' : path.secondaryCategory,
        tertiaryCategory: primarySkipsSecondary ? '' : path.tertiaryCategory,
        quaternaryCategory: primarySkipsSecondary ? '' : path.quaternaryCategory,
      };

      const stockReceipt = receiptForStockFromSubmit(registrationTab, stockMeta, qty);
      const pathKey = buildPathKeyFromReceipt(stockReceipt);
      const balanceDocId = valveMaterialStockBalanceDocId(pathKey);

      const receiptRef = doc(collection(db, VALVE_MATERIAL_RECEIPTS_COLLECTION));
      const balanceRef = doc(db, VALVE_MATERIAL_STOCK_BALANCES_COLLECTION, balanceDocId);

      batch.set(receiptRef, {
        movementType: registrationTab,
        ...stockMeta,
        receivedOn,
        quantity: qty,
        memo,
        ...(displayAssembly ? { displayAssembly } : {}),
        createdAt: serverTimestamp(),
        createdBy: auth.currentUser?.uid ?? 'admin',
      });

      batch.set(
        balanceRef,
        {
          ...valveMaterialStockBalanceMetaFields(stockReceipt, pathKey),
          inboundTotal: increment(inboundDelta),
          outboundTotal: increment(outboundDelta),
          balance: increment(balanceDelta),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      await batch.commit();
      setForm(createEmptyMaterialReceiptForm());
      setSuccess(isInboundTab ? '자재 입고를 등록했습니다.' : '자재 출고를 등록했습니다.');
      if (isInboundTab) {
        setInListPage(1);
      } else {
        setOutListPage(1);
      }
    } catch (err) {
      console.error('자재입출고 등록 오류:', err);
      setError(
        '등록 중 오류가 발생했습니다. Firestore 규칙(valveMaterialCategories, valveMaterialReceipts, valveMaterialStockBalances)을 확인해 주세요.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 sm:p-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-xl sm:text-2xl font-bold text-gray-900">자재 입출고 등록</h1>
        <Link
          href="/admin/valve/categories"
          className="text-sm font-medium text-blue-600 hover:text-blue-800 hover:underline"
        >
          자재 카테고리 관리
        </Link>
      </div>

      {categoriesReady && primaryCategories.length === 0 && (
        <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-medium">DB에 카테고리가 없습니다.</p>
          <p className="mt-1 text-amber-800/90">
            카테고리 연결 목록은 Firestore「valveMaterialCategories」에 저장됩니다. 아래 버튼으로 지금까지 설정한
            기본 목록을 넣을 수 있습니다.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={seeding} onClick={() => void handleSeedCategories(false)}>
              {seeding ? '등록 중…' : '기본 카테고리 DB 등록'}
            </Button>
          </div>
        </div>
      )}

      {categoryNotice && (
        <p className="mb-4 text-sm text-green-700" role="status">
          {categoryNotice}
        </p>
      )}

      <div className="mb-8">
        <nav
          className="flex flex-wrap gap-1 border-b border-gray-200 mb-4"
          aria-label="자재 입·출고 등록"
          role="tablist"
        >
          {REGISTRATION_TABS.map((tab) => {
            const selected = registrationTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  setRegistrationTab(tab.id);
                  setHistoryTab(tab.id);
                  setError('');
                  setSuccess('');
                }}
                className={[
                  '-mb-px px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap border-b-2',
                  selected
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-gray-600 hover:text-gray-900 hover:border-gray-300',
                ].join(' ')}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div
          className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6"
          role="tabpanel"
        >
          <h2 className="text-lg font-semibold text-gray-900 mb-1">
            {isInboundTab ? '신규 입고' : '신규 출고'}
          </h2>
          <p className="mb-4 text-sm text-gray-600">
            조립 일정과 같이 사양을 고릅니다. 입·출고·재고 반영은{' '}
            <span className="font-medium">최종 구성(색상→핸들→스탬→인써트→바디)</span> 한 품목만 해당됩니다.
            내역에는 선택한 전체 사양이 표시됩니다. 필요 없는 칸은 비워 두세요.
          </p>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              <div>
                <label htmlFor="valve-primary" className="mb-1 block text-sm font-medium text-gray-700">
                  {VALVE_ASSEMBLY_FORM_LABELS.valveType} <span className="text-red-600">*</span>
                </label>
                <select
                  id="valve-primary"
                  value={form.primaryCategoryId}
                  onChange={(e) => handlePrimaryChange(e.target.value)}
                  className={valveMaterialSelectClassName}
                  required
                  disabled={primaryCategories.length === 0}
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
                    <label htmlFor="valve-body" className="mb-1 block text-sm font-medium text-gray-700">
                      {VALVE_ASSEMBLY_FORM_LABELS.body}
                    </label>
                    <select
                      id="valve-body"
                      value={form.bodyCategoryId}
                      onChange={(e) => handleBodyChange(e.target.value)}
                      className={valveMaterialSelectClassName}
                      disabled={!form.primaryCategoryId}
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
                    <label htmlFor="valve-insert" className="mb-1 block text-sm font-medium text-gray-700">
                      {VALVE_ASSEMBLY_FORM_LABELS.insert}
                    </label>
                    <select
                      id="valve-insert"
                      value={form.insertCategoryId}
                      onChange={(e) => handleInsertChange(e.target.value)}
                      className={valveMaterialSelectClassName}
                      disabled={!form.primaryCategoryId}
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
                    <label htmlFor="valve-stem" className="mb-1 block text-sm font-medium text-gray-700">
                      {VALVE_ASSEMBLY_FORM_LABELS.stem}
                    </label>
                    <select
                      id="valve-stem"
                      value={form.stemCategoryId}
                      onChange={(e) => handleStemChange(e.target.value)}
                      className={valveMaterialSelectClassName}
                      disabled={!form.primaryCategoryId}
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
                    <label htmlFor="valve-handle" className="mb-1 block text-sm font-medium text-gray-700">
                      {VALVE_ASSEMBLY_FORM_LABELS.handle}
                    </label>
                    <select
                      id="valve-handle"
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
                    <label htmlFor="valve-handle-color" className="mb-1 block text-sm font-medium text-gray-700">
                      {VALVE_ASSEMBLY_FORM_LABELS.color}
                      {form.handleCategoryId && handleColorOptions.length > 0 && (
                        <span className="text-red-600"> *</span>
                      )}
                    </label>
                    <select
                      id="valve-handle-color"
                      value={form.handleColorCategoryId}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, handleColorCategoryId: e.target.value }))
                      }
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

            <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <DateInput
                label={isInboundTab ? '입고일' : '출고일'}
                value={form.receivedOn}
                onChange={(e) => setForm((prev) => ({ ...prev, receivedOn: e.target.value }))}
                required
              />
              <Input
                label={isInboundTab ? '입고 수량' : '출고 수량'}
                type="number"
                min={1}
                step={1}
                value={form.quantity}
                onChange={(e) => setForm((prev) => ({ ...prev, quantity: e.target.value }))}
                required
              />
            </div>

          <Input
            label="비고"
            value={form.memo}
            onChange={(e) => setForm((prev) => ({ ...prev, memo: e.target.value }))}
            placeholder="선택 입력"
          />

          {error && (
            <p className="text-sm text-red-600" role="alert">
              {error}
            </p>
          )}
          {success && (
            <p className="text-sm text-green-700" role="status">
              {success}
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button type="submit" disabled={saving || primaryCategories.length === 0}>
              {saving ? '등록 중…' : isInboundTab ? '입고 등록' : '출고 등록'}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={saving}
              onClick={() => {
                setForm(createEmptyMaterialReceiptForm());
                setError('');
                setSuccess('');
              }}
            >
              초기화
            </Button>
          </div>
        </form>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-gray-200 space-y-4">
          <nav className="flex flex-wrap gap-1 border-b border-gray-200 -mx-1 px-1" aria-label="입출고·조정 내역">
            {HISTORY_TABS.map((tab) => {
              const selected = historyTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setHistoryTab(tab.id);
                  }}
                  className={[
                    '-mb-px px-3 py-2 text-sm font-semibold transition-colors whitespace-nowrap border-b-2',
                    selected
                      ? 'border-blue-600 text-blue-700'
                      : 'border-transparent text-gray-600 hover:text-gray-900 hover:border-gray-300',
                  ].join(' ')}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-full sm:w-auto sm:min-w-[10rem]">
              <DateInput
                label={
                  isAdjustHistory ? '조정일(부터)' : isInboundHistory ? '입고일(부터)' : '출고일(부터)'
                }
                value={historyFrom}
                onChange={(e) => setHistoryFrom(e.target.value)}
              />
            </div>
            <div className="w-full sm:w-auto sm:min-w-[10rem]">
              <DateInput
                label={
                  isAdjustHistory ? '조정일(까지)' : isInboundHistory ? '입고일(까지)' : '출고일(까지)'
                }
                value={historyTo}
                onChange={(e) => setHistoryTo(e.target.value)}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mb-0.5"
              disabled={!historyPeriodActive}
              onClick={() => {
                setHistoryFrom('');
                setHistoryTo('');
              }}
            >
              기간 초기화
            </Button>
          </div>
          {historyPeriodActive && !loading && (
            <p className="text-xs text-gray-600">
              선택 기간 기준{' '}
              <span className="font-medium tabular-nums">{listRows.length}</span>건
              {filteredSourceRows.length !== listRows.length && (
                <>
                  {' '}
                  (재고 전표{' '}
                  <span className="font-medium tabular-nums">{filteredSourceRows.length}</span>건)
                </>
              )}
              {tabRows.length !== filteredSourceRows.length && (
                <>
                  {' '}
                  (전체 <span className="font-medium tabular-nums">{groupedTabRows.length}</span>건)
                </>
              )}
            </p>
          )}
        </div>
        {loading ? (
          <div className="p-8 text-center text-gray-600">목록을 불러오는 중…</div>
        ) : tabRows.length === 0 ? (
          <div className="p-8 text-center text-gray-500">
            {isAdjustHistory
              ? '등록된 조정 내역이 없습니다.'
              : isInboundHistory
                ? '등록된 입고 내역이 없습니다.'
                : '등록된 출고 내역이 없습니다.'}
          </div>
        ) : listRows.length === 0 ? (
          <div className="p-8 text-center text-gray-500">
            선택한 기간에 해당하는{' '}
            {isAdjustHistory ? '조정' : isInboundHistory ? '입고' : '출고'} 내역이 없습니다.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">No.</th>
                  <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">
                    {isAdjustHistory ? '조정일' : isInboundHistory ? '입고일' : '출고일'}
                  </th>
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
                    {VALVE_ASSEMBLY_LIST_HEADERS.stem}
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">
                    {VALVE_ASSEMBLY_LIST_HEADERS.handle}
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">
                    {VALVE_ASSEMBLY_LIST_HEADERS.color}
                  </th>
                  {isAdjustHistory ? (
                    <>
                      <th className="px-4 py-3 text-right font-medium text-gray-700 whitespace-nowrap">
                        조정 전
                      </th>
                      <th className="px-4 py-3 text-right font-medium text-gray-700 whitespace-nowrap">
                        조정량
                      </th>
                      <th className="px-4 py-3 text-right font-medium text-gray-700 whitespace-nowrap">
                        현재고
                      </th>
                    </>
                  ) : (
                    <th className="px-4 py-3 text-right font-medium text-gray-700 whitespace-nowrap">수량</th>
                  )}
                  <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">
                    {isAdjustHistory ? '조정 사유' : '비고'}
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">등록일시</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {pagedListRows.map((row, index) => {
                  const rowNo =
                    listRows.length - ((listEffectivePage - 1) * RECEIPT_ITEMS_PER_PAGE + index);
                  const cols = row.assembly;
                  return (
                  <tr key={row.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-gray-900">{rowNo}</td>
                    <td className="px-4 py-3 text-gray-900 whitespace-nowrap">
                      {formatYmdDateLabel(row.receivedOn)}
                    </td>
                    <td className="px-4 py-3 text-gray-900 whitespace-nowrap">{cols.valveType}</td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{cols.body || '—'}</td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{cols.insert || '—'}</td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{cols.stem || '—'}</td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{cols.handle || '—'}</td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{cols.color || '—'}</td>
                    {isAdjustHistory ? (
                      <>
                        <td className="px-4 py-3 text-gray-900 text-right tabular-nums">
                          {row.balanceBefore != null ? row.balanceBefore.toLocaleString() : '—'}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-medium tabular-nums ${
                            row.balanceDelta > 0
                              ? 'text-blue-700'
                              : row.balanceDelta < 0
                                ? 'text-red-600'
                                : 'text-gray-700'
                          }`}
                        >
                          {row.balanceDelta > 0 ? `+${row.balanceDelta.toLocaleString()}` : row.balanceDelta.toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-blue-700 tabular-nums">
                          {row.balanceAfter != null ? row.balanceAfter.toLocaleString() : '—'}
                        </td>
                      </>
                    ) : (
                      <td className="px-4 py-3 text-gray-900 text-right tabular-nums">
                        {row.quantity.toLocaleString()}
                      </td>
                    )}
                    <td className="px-4 py-3 text-gray-600 max-w-[200px] truncate" title={row.memo}>
                      {row.memo || '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{row.createdAtText}</td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!loading && listTotalPages > 1 && (
          <div className="px-4 py-4 border-t border-gray-200 flex flex-col gap-3">
            <p className="text-xs sm:text-sm text-gray-700 text-center min-w-0">
              전체 <span className="font-medium">{listRows.length}</span>건 중{' '}
              <span className="font-medium tabular-nums">
                {(listEffectivePage - 1) * RECEIPT_ITEMS_PER_PAGE + 1}
              </span>
              -
              <span className="font-medium tabular-nums">
                {Math.min(listEffectivePage * RECEIPT_ITEMS_PER_PAGE, listRows.length)}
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
                disabled={listEffectivePage === 1}
              >
                이전
              </Button>
              <div className="flex flex-wrap items-center justify-center gap-1 max-w-full">
                {getPaginationPageNumbers(listEffectivePage, listTotalPages).map((page) => (
                  <button
                    key={page}
                    type="button"
                    onClick={() => setListPage(page)}
                    className={`min-w-[2.25rem] shrink-0 px-2.5 py-1 text-sm rounded whitespace-nowrap tabular-nums ${
                      listEffectivePage === page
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
                onClick={() => setListPage((p) => Math.min(listTotalPages, p + 1))}
                disabled={listEffectivePage === listTotalPages}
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