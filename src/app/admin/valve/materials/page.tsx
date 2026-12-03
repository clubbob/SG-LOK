'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteField,
  doc,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  getDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { ensureFirebaseAuthForAdmin } from '@/lib/ensureFirebaseAuthForAdmin';
import { getAdminApiAuthHeader } from '@/lib/production/fetchProductionMachines';
import { getPaginationPageNumbers } from '@/lib/pagination';
import {
  formatReceiptDateTableLabel,
  formatReceiptDateTimeLabel,
  toDateTimeLocalInputValue,
  toLocalDateTimeInputValue,
} from '@/lib/dateInput';
import { formatDateTime24, formatKoDateTimeTableLabel, readResponseJsonSafe } from '@/lib/utils';
import { Button, DateInput, DateTimeInput, Input } from '@/components/ui';
import { ValveAdjustReasonCell, ValveAdjustReasonDialog } from '@/components/valve/ValveAdjustReasonDialog';
import { ValveCenteredFeedbackStack } from '@/components/valve/ValveCenteredFeedbackBanner';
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
  categoryAssemblyReceiptLeafIds,
  categoryReceiptPathFromLeaf,
  handleReceiptRequiresColorPair,
  handleColorBelongsToHandleCategory,
  receiptDocAssemblyPartSlot,
  type AssemblyReceiptPartSlot,
  validateCategoryAssemblyMultiReceiptSubmit,
  validateCategoryAssemblyReceiptForm,
  EMPTY_CATEGORY_ASSEMBLY_FORM,
  type CategoryAssemblyColumns,
  type CategoryAssemblyForm,
} from '@/lib/valve/valveMaterialCategoryAssemblyUi';
import {
  assemblySecondaryLabels,
  assemblyTertiaryOptions,
  findSecondaryCategory,
  sortedChildren,
} from '@/lib/valve/valveAssemblySpec';
import { useEnsureBallAssemblyPartOptions } from '@/lib/valve/useEnsureBallAssemblyPartOptions';
import { useAdminValveMaterialCategories } from '@/lib/valve/useAdminValveMaterialCategories';
import {
  VALVE_ADMIN_FORM_ACTIONS_COL,
  VALVE_ADMIN_FORM_FOOTER_GRID,
  VALVE_ADMIN_FORM_MEMO_COL,
} from '@/lib/valve/valveAdminFormLayout';
import { VALVE_ASSEMBLY_FORM_LABELS, VALVE_ASSEMBLY_LIST_HEADERS } from '@/lib/valve/valveProductComposition';
import {
  buildPathKeyFromReceipt,
  receiptForStockFromSubmit,
  valveMaterialStockBalanceDocId,
  valveMaterialStockBalanceMetaFields,
} from '@/lib/valve/valveMaterialStockBalance';
import {
} from '@/lib/valve/valveMaterialCategoryClient';
import { valveMaterialPrimarySkipsSecondary } from '@/lib/valve/valveMaterialCategorySeedData';
import {
  enrichAssemblyScheduleOutboundSourceRows,
  groupValveMaterialReceiptListRows,
  linkOrphanAssemblyScheduleOutboundRows,
  sortValveMaterialReceiptSourceRowsForDisplay,
  parseValveMaterialReceiptSourceRow,
  parseReceiptOptionalStockCount,
  receiptDeleteIdsForDisplayRow,
  receiptOnInDateRange,
  receiptProductCodeLabel,
  type ValveMaterialReceiptDisplayRow,
  type ValveMaterialReceiptSourceRow,
} from '@/lib/valve/valveMaterialReceiptList';
import {
  subscribeValveAssemblySchedulesForMaterialDisplay,
} from '@/lib/valve/valveAssemblyScheduleClient';
import type { ValveAssemblySchedule } from '@/lib/valve/valveAssemblySchedule';
import {
  applyStockBalancesForReceiptDocChange,
  balancePathFromReceiptDoc,
  receiptDocFieldsFromCategoryPath,
  deltasForAdjust,
  deltasForInOutQty,
  stockDeltasFromReceiptDoc,
} from '@/lib/valve/valveMaterialReceiptMaintenance';
import { commitValveMaterialReceiptDeletes } from '@/lib/valve/valveMaterialReceiptStockSync';
import { categoryAssemblyColumnsToPartSpec } from '@/lib/valve/valveMaterialStock';
import { formatValveQuantity, formatValveSignedDelta } from '@/lib/valve/valveQuantityDisplay';
import {
  VALVE_RECEIPT_COLGROUP_ADJUST_COMPACT,
  VALVE_RECEIPT_COLGROUP_INOUT_COMPACT,
  VALVE_RECEIPT_TABLE_TH,
  VALVE_TABLE_CELL_ONE_LINE,
  VALVE_TABLE_CLASS,
  VALVE_TABLE_SHELL,
  VALVE_TABLE_THEAD,
  valveReceiptTd,
  valveReceiptTh,
  valveReceiptThQty,
} from '@/lib/valve/valveMaterialReceiptHistoryTableClasses';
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
  ballCategoryId: '',
  insertCategoryId: '',
  stemCategoryId: '',
  moodBoltCategoryId: '',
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
    receivedOn: toLocalDateTimeInputValue(),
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
  const { allCategories, primaryCategories, categoriesReady } = useAdminValveMaterialCategories();
  const [assemblySchedules, setAssemblySchedules] = useState<ValveAssemblySchedule[]>([]);
  const [rows, setRows] = useState<ReceiptRow[]>([]);
  const [loading, setLoading] = useState(true);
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
  const [editRow, setEditRow] = useState<ValveMaterialReceiptDisplayRow | null>(null);
  const [editForm, setEditForm] = useState({
    receivedOn: '',
    quantity: '',
    balanceAfter: '',
    memo: '',
  });
  const [editPartSlot, setEditPartSlot] = useState<AssemblyReceiptPartSlot | null>(null);
  const [editPrimaryCategoryId, setEditPrimaryCategoryId] = useState('');
  const [editLeafCategoryId, setEditLeafCategoryId] = useState('');
  const [editHandleCategoryId, setEditHandleCategoryId] = useState('');
  const [editHandleColorCategoryId, setEditHandleColorCategoryId] = useState('');
  const [editReceiptLoading, setEditReceiptLoading] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');
  const [deletingRowId, setDeletingRowId] = useState<string | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [selectedReceiptRowIds, setSelectedReceiptRowIds] = useState<Set<string>>(() => new Set());
  const [receiptActionError, setReceiptActionError] = useState('');
  const [viewReceiptMemo, setViewReceiptMemo] = useState<{ title: string; text: string } | null>(null);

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

  const editPrimaryLabel = useMemo(
    () => categoryLabel(primaryCategories, editPrimaryCategoryId),
    [editPrimaryCategoryId, primaryCategories]
  );
  const editAssemblySecLabels = useMemo(
    () => assemblySecondaryLabels(editPrimaryLabel),
    [editPrimaryLabel]
  );
  const editBodyOptions = useMemo(() => {
    if (!editPrimaryCategoryId) return [];
    const sec = findSecondaryCategory(allCategories, editPrimaryCategoryId, editAssemblySecLabels.body);
    return sec ? sortedChildren(allCategories, sec.id) : [];
  }, [allCategories, editAssemblySecLabels.body, editPrimaryCategoryId]);
  const editBallOptions = useMemo(() => {
    if (!editPrimaryCategoryId) return [];
    return assemblyTertiaryOptions(allCategories, editPrimaryCategoryId, editPrimaryLabel, 'ball');
  }, [allCategories, editPrimaryCategoryId, editPrimaryLabel]);
  const editInsertOptions = useMemo(() => {
    if (!editPrimaryCategoryId) return [];
    const sec = findSecondaryCategory(allCategories, editPrimaryCategoryId, editAssemblySecLabels.insert);
    return sec ? sortedChildren(allCategories, sec.id) : [];
  }, [allCategories, editAssemblySecLabels.insert, editPrimaryCategoryId]);
  const editStemOptions = useMemo(() => {
    if (!editPrimaryCategoryId) return [];
    const sec = findSecondaryCategory(allCategories, editPrimaryCategoryId, editAssemblySecLabels.stem);
    return sec ? sortedChildren(allCategories, sec.id) : [];
  }, [allCategories, editAssemblySecLabels.stem, editPrimaryCategoryId]);
  const editMoodBoltOptions = useMemo(() => {
    if (!editPrimaryCategoryId) return [];
    return assemblyTertiaryOptions(allCategories, editPrimaryCategoryId, editPrimaryLabel, 'moodBolt');
  }, [allCategories, editPrimaryCategoryId, editPrimaryLabel]);
  const editHandleOptions = useMemo(() => {
    if (!editPrimaryCategoryId) return [];
    const sec = findSecondaryCategory(allCategories, editPrimaryCategoryId, editAssemblySecLabels.handle);
    return sec ? sortedChildren(allCategories, sec.id) : [];
  }, [allCategories, editAssemblySecLabels.handle, editPrimaryCategoryId]);
  const editHandleColorOptions = useMemo(() => {
    if (!editHandleCategoryId) return [];
    return sortedChildren(allCategories, editHandleCategoryId);
  }, [allCategories, editHandleCategoryId]);
  const editRequiresHandleColor = useMemo(() => {
    const handle = allCategories.find((c) => c.id === editHandleCategoryId);
    if (!handle) return false;
    return handleReceiptRequiresColorPair(
      { ...EMPTY_CATEGORY_ASSEMBLY_FORM, handleCategoryId: editHandleCategoryId },
      allCategories
    );
  }, [allCategories, editHandleCategoryId]);

  useEffect(() => {
    let unsubSchedules = () => {};
    let cancelled = false;

    const run = async () => {
      try {
        await ensureFirebaseAuthForAdmin();
      } catch (e) {
        console.error('Firebase 인증 준비 오류:', e);
        return;
      }
      if (cancelled) return;
      unsubSchedules = subscribeValveAssemblySchedulesForMaterialDisplay(setAssemblySchedules);
    };

    void run();
    return () => {
      cancelled = true;
      unsubSchedules();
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
  const assemblyOutboundBatchSize = useMemo(() => {
    const sizes = new Map<string, number>();
    for (const row of linkOrphanAssemblyScheduleOutboundRows(outRows)) {
      const asmId = row.assemblyScheduleId.trim();
      if (!asmId) continue;
      sizes.set(asmId, (sizes.get(asmId) ?? 0) + 1);
    }
    return sizes;
  }, [outRows]);
  const assemblyScheduleById = useMemo(
    () => new Map(assemblySchedules.map((s) => [s.id, s])),
    [assemblySchedules]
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
    () => groupValveMaterialReceiptListRows(sortValveMaterialReceiptSourceRowsForDisplay(filteredInRows)),
    [filteredInRows]
  );
  const groupedOutRows = useMemo(() => {
    const sorted = sortValveMaterialReceiptSourceRowsForDisplay(filteredOutRows);
    const perPartRows = enrichAssemblyScheduleOutboundSourceRows(
      sorted,
      assemblyScheduleById,
      allCategories
    );
    return groupValveMaterialReceiptListRows(perPartRows);
  }, [filteredOutRows, assemblyScheduleById, allCategories]);
  const groupedAdjustRows = useMemo(
    () => groupValveMaterialReceiptListRows(sortValveMaterialReceiptSourceRowsForDisplay(filteredAdjustRows)),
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

  const pagedAllSelected =
    pagedListRows.length > 0 && pagedListRows.every((r) => selectedReceiptRowIds.has(r.id));
  const pagedSomeSelected =
    pagedListRows.some((r) => selectedReceiptRowIds.has(r.id)) && !pagedAllSelected;

  useEffect(() => {
    setSelectedReceiptRowIds(new Set());
  }, [historyTab, historyFrom, historyTo, listEffectivePage]);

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

  const handleBallChange = (value: string) => {
    setForm((prev) => ({ ...prev, ballCategoryId: value }));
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

  const handleMoodBoltChange = (value: string) => {
    setForm((prev) => ({ ...prev, moodBoltCategoryId: value }));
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
    let submitLeafIds: string[] = [];
    if (!primarySkipsSecondary) {
      const complete = validateCategoryAssemblyReceiptForm(
        form,
        primarySkipsSecondary,
        isInboundTab ? '입고' : '출고'
      );
      if (!complete.ok) {
        setError(complete.message);
        return;
      }
      const resolved = validateCategoryAssemblyMultiReceiptSubmit(form, allCategories);
      if (!resolved.ok) {
        setError(resolved.message);
        return;
      }
      submitLeafIds = categoryAssemblyReceiptLeafIds(form);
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
      const registrationGroupId =
        submitLeafIds.length > 1
          ? `reg:${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
          : '';

      const writeReceiptForPath = (path: NonNullable<ReturnType<typeof categoryReceiptPathFromLeaf>>) => {
        const stockMeta = {
          primaryCategoryId: path.primaryCategoryId,
          secondaryCategoryId: path.secondaryCategoryId || null,
          tertiaryCategoryId: path.tertiaryCategoryId || null,
          quaternaryCategoryId: path.quaternaryCategoryId || null,
          primaryCategory: path.primaryCategory,
          secondaryCategory: path.secondaryCategory,
          tertiaryCategory: path.tertiaryCategory,
          quaternaryCategory: path.quaternaryCategory,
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
          ...(registrationGroupId ? { registrationGroupId } : {}),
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
      };

      if (primarySkipsSecondary) {
        const path = {
          primaryCategoryId: form.primaryCategoryId,
          secondaryCategoryId: '',
          tertiaryCategoryId: '',
          quaternaryCategoryId: '',
          primaryCategory: categoryLabel(primaryCategories, form.primaryCategoryId),
          secondaryCategory: '',
          tertiaryCategory: '',
          quaternaryCategory: '',
        };
        writeReceiptForPath(path);
      } else {
        for (const leafId of submitLeafIds) {
          const path = categoryReceiptPathFromLeaf(allCategories, leafId);
          if (!path) {
            setError('선택한 품목 경로를 확인하지 못했습니다.');
            setSaving(false);
            return;
          }
          writeReceiptForPath(path);
        }
      }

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

  const openReceiptEdit = (row: ValveMaterialReceiptDisplayRow) => {
    setReceiptActionError('');
    if (row.sourceIds.length > 1) {
      setReceiptActionError(
        '묶음으로 표시된 내역은 수정할 수 없습니다. 삭제 후 필요한 내용을 다시 등록해 주세요.'
      );
      return;
    }
    setEditError('');
    setEditRow(row);
    setEditForm({
      receivedOn: toDateTimeLocalInputValue(row.receivedOn),
      quantity: String(row.quantity),
      balanceAfter: row.balanceAfter != null ? String(row.balanceAfter) : '',
      memo: row.memo,
    });
    setEditPartSlot(null);
    setEditPrimaryCategoryId('');
    setEditLeafCategoryId('');
    setEditHandleCategoryId('');
    setEditHandleColorCategoryId('');
    setEditReceiptLoading(true);
    void (async () => {
      try {
        await ensureFirebaseAuthForAdmin();
        const snap = await getDoc(doc(db, VALVE_MATERIAL_RECEIPTS_COLLECTION, row.sourceIds[0]));
        if (!snap.exists()) {
          setEditError('전표를 찾지 못했습니다.');
          setEditRow(null);
          return;
        }
        const data = snap.data() as Record<string, unknown>;
        if (String(data.assemblyScheduleId ?? '').trim()) {
          setReceiptActionError('조립 일정 출고 내역은 수정할 수 없습니다. 출고 내역에서 삭제해 주세요.');
          setEditRow(null);
          return;
        }
        const slot = receiptDocAssemblyPartSlot(
          String(data.primaryCategory ?? ''),
          String(data.secondaryCategory ?? '')
        );
        setEditPartSlot(slot);
        setEditPrimaryCategoryId(String(data.primaryCategoryId ?? '').trim());
        const tertiaryId = String(data.tertiaryCategoryId ?? '').trim();
        const quaternaryId = String(data.quaternaryCategoryId ?? '').trim();
        setEditHandleCategoryId(tertiaryId);
        setEditHandleColorCategoryId(quaternaryId);
        setEditLeafCategoryId(slot === 'handle' && quaternaryId ? quaternaryId : tertiaryId);
      } catch (e) {
        console.error('입출고 전표 조회 오류:', e);
        setEditError('전표를 불러오지 못했습니다.');
        setEditRow(null);
      } finally {
        setEditReceiptLoading(false);
      }
    })();
  };

  const closeReceiptEdit = () => {
    if (editSaving) return;
    setEditRow(null);
    setEditError('');
    setEditPartSlot(null);
    setEditPrimaryCategoryId('');
    setEditLeafCategoryId('');
    setEditHandleCategoryId('');
    setEditHandleColorCategoryId('');
  };

  const handleSaveReceiptEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editRow || editRow.sourceIds.length !== 1) return;

    const receivedOn = editForm.receivedOn.trim();
    if (!receivedOn) {
      setEditError(
        isAdjustHistory
          ? '조정일을 입력해 주세요.'
          : isInboundHistory
            ? '입고일을 입력해 주세요.'
            : '출고일을 입력해 주세요.'
      );
      return;
    }

    const memo = editForm.memo.trim();
    const movementType = editRow.movementType;

    if (movementType === VALVE_MATERIAL_MOVEMENT_ADJUST) {
      const after = Number(editForm.balanceAfter);
      if (!Number.isInteger(after) || after < 0) {
        setEditError('조정 후 현재고는 0 이상의 정수로 입력해 주세요.');
        return;
      }
    } else {
      const qty = Number(editForm.quantity);
      if (!Number.isInteger(qty) || qty <= 0) {
        setEditError('수량은 1 이상의 정수로 입력해 주세요.');
        return;
      }
    }

    setEditSaving(true);
    setEditError('');
    setReceiptActionError('');
    try {
      await ensureFirebaseAuthForAdmin();
      const receiptId = editRow.sourceIds[0];
      const receiptRef = doc(db, VALVE_MATERIAL_RECEIPTS_COLLECTION, receiptId);
      const snap = await getDoc(receiptRef);
      if (!snap.exists()) {
        setEditError('전표를 찾지 못했습니다.');
        return;
      }
      const data = snap.data() as Record<string, unknown>;

      let newDeltas: { inbound: number; outbound: number; balance: number };
      let newQuantity: number;
      let adjustPatch: { balanceDelta: number; balanceAfter: number; balanceBefore: number } | null = null;

      if (movementType === VALVE_MATERIAL_MOVEMENT_ADJUST) {
        const after = Number(editForm.balanceAfter);
        const before =
          parseReceiptOptionalStockCount(data, 'balanceBefore') ??
          editRow.balanceBefore ??
          (editRow.balanceAfter != null ? editRow.balanceAfter - editRow.balanceDelta : null);
        if (before == null || !Number.isFinite(before)) {
          setEditError('조정 전 재고 정보를 확인하지 못했습니다.');
          return;
        }
        const { deltas, balanceDelta, quantity } = deltasForAdjust(after, before);
        newDeltas = deltas;
        newQuantity = quantity;
        adjustPatch = { balanceDelta, balanceAfter: after, balanceBefore: before };
      } else {
        const qty = Number(editForm.quantity);
        newQuantity = qty;
        newDeltas =
          movementType === VALVE_MATERIAL_MOVEMENT_IN
            ? deltasForInOutQty(VALVE_MATERIAL_MOVEMENT_IN, qty)
            : deltasForInOutQty(VALVE_MATERIAL_MOVEMENT_OUT, qty);
      }

      const batch = writeBatch(db);
      let receiptPatch: Record<string, unknown> = {
        receivedOn,
        quantity: newQuantity,
        memo,
        ...(adjustPatch ?? {}),
      };

      if (movementType !== VALVE_MATERIAL_MOVEMENT_ADJUST && editPartSlot) {
        let leafId = editLeafCategoryId.trim();
        if (editPartSlot === 'handle') {
          if (!editHandleCategoryId.trim()) {
            setEditError(`${VALVE_ASSEMBLY_FORM_LABELS.handle} 사양을 선택해 주세요.`);
            setEditSaving(false);
            return;
          }
          const handleSpec = {
            ...EMPTY_CATEGORY_ASSEMBLY_FORM,
            primaryCategoryId: editPrimaryCategoryId,
            handleCategoryId: editHandleCategoryId,
            handleColorCategoryId: editHandleColorCategoryId,
          };
          if (handleReceiptRequiresColorPair(handleSpec, allCategories) && !editHandleColorCategoryId.trim()) {
            setEditError(
              `Lever·Plastic ${VALVE_ASSEMBLY_FORM_LABELS.handle}은 ${VALVE_ASSEMBLY_FORM_LABELS.color}을 함께 선택해 주세요.`
            );
            setEditSaving(false);
            return;
          }
          if (
            editHandleColorCategoryId.trim() &&
            !handleColorBelongsToHandleCategory(
              editHandleCategoryId,
              editHandleColorCategoryId,
              allCategories
            )
          ) {
            setEditError('선택한 색상이 핸들과 맞지 않습니다.');
            setEditSaving(false);
            return;
          }
          leafId = editHandleColorCategoryId.trim() || editHandleCategoryId.trim();
        } else if (!leafId) {
          setEditError('사양을 선택해 주세요.');
          setEditSaving(false);
          return;
        }

        const path = categoryReceiptPathFromLeaf(allCategories, leafId);
        if (!path) {
          setEditError('선택한 사양 경로를 확인하지 못했습니다.');
          setEditSaving(false);
          return;
        }
        const pathFields = receiptDocFieldsFromCategoryPath(path);
        receiptPatch = {
          ...receiptPatch,
          ...pathFields,
          displayAssembly: deleteField(),
        };
        const newData = {
          ...data,
          ...receiptPatch,
          displayAssembly: undefined,
          movementType: data.movementType,
        };
        await applyStockBalancesForReceiptDocChange(db, batch, data, newData);
      } else if (movementType === VALVE_MATERIAL_MOVEMENT_ADJUST) {
        const oldDeltas = stockDeltasFromReceiptDoc(data);
        const diff = {
          inbound: newDeltas.inbound - oldDeltas.inbound,
          outbound: newDeltas.outbound - oldDeltas.outbound,
          balance: newDeltas.balance - oldDeltas.balance,
        };
        const { balanceDocId } = balancePathFromReceiptDoc(data);
        const balanceRef = doc(db, VALVE_MATERIAL_STOCK_BALANCES_COLLECTION, balanceDocId);
        batch.set(
          balanceRef,
          {
            inboundTotal: increment(diff.inbound),
            outboundTotal: increment(diff.outbound),
            balance: increment(diff.balance),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } else {
        const oldDeltas = stockDeltasFromReceiptDoc(data);
        const newData = { ...data, ...receiptPatch };
        await applyStockBalancesForReceiptDocChange(db, batch, data, newData);
      }

      batch.update(receiptRef, receiptPatch);
      await batch.commit();
      closeReceiptEdit();
      setSuccess('내역을 수정했습니다.');
    } catch (err) {
      console.error('자재 내역 수정 오류:', err);
      setEditError(
        '수정 중 오류가 발생했습니다. Firestore 규칙(valveMaterialReceipts, valveMaterialStockBalances)을 확인해 주세요.'
      );
    } finally {
      setEditSaving(false);
    }
  };

  const toggleReceiptRowSelected = (rowId: string, checked: boolean) => {
    setSelectedReceiptRowIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(rowId);
      else next.delete(rowId);
      return next;
    });
  };

  const toggleSelectAllOnPage = (checked: boolean) => {
    setSelectedReceiptRowIds((prev) => {
      const next = new Set(prev);
      for (const row of pagedListRows) {
        if (checked) next.add(row.id);
        else next.delete(row.id);
      }
      return next;
    });
  };

  const selectAllFilteredReceiptRows = () => {
    setSelectedReceiptRowIds(new Set(listRows.map((r) => r.id)));
  };

  const handleBulkDeleteReceiptRows = async () => {
    if (selectedReceiptRowIds.size === 0) return;
    const selectedRows = listRows.filter((r) => selectedReceiptRowIds.has(r.id));
    const deleteIds = [
      ...new Set(
        selectedRows.flatMap((row) =>
          receiptDeleteIdsForDisplayRow(row, outRows, assemblyOutboundBatchSize)
        )
      ),
    ];
    const hasAssemblyBatch = selectedRows.some((row) => {
      const asmId = row.assemblyScheduleId.trim();
      return asmId && (assemblyOutboundBatchSize.get(asmId) ?? 0) > 1;
    });
    const hasBundled = selectedRows.some((r) => r.sourceIds.length > 1);
    const confirmMessage =
      hasBundled || hasAssemblyBatch
        ? `선택한 내역(표시 ${selectedRows.length}건, 삭제 전표 ${deleteIds.length}건)을 삭제하면 재고가 원복됩니다. 조립 출고·묶음 전표는 함께 삭제될 수 있습니다. 계속하시겠습니까?`
        : `선택한 ${selectedRows.length}건의 내역을 삭제하면 재고가 원복됩니다. 계속하시겠습니까?`;
    if (!window.confirm(confirmMessage)) {
      return;
    }
    setReceiptActionError('');
    setBulkDeleting(true);
    try {
      await ensureFirebaseAuthForAdmin();
      await commitValveMaterialReceiptDeletes(db, deleteIds);
      setSelectedReceiptRowIds(new Set());
      setSuccess(`${selectedRows.length}건의 내역을 삭제했습니다. 재고 현황에도 반영됩니다.`);
    } catch (err) {
      console.error('자재 내역 일괄 삭제 오류:', err);
      setReceiptActionError(
        '삭제 중 오류가 발생했습니다. Firestore 규칙(valveMaterialReceipts, valveMaterialStockBalances)을 확인해 주세요.'
      );
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleDeleteReceiptRow = async (row: ValveMaterialReceiptDisplayRow) => {
    const deleteIds = receiptDeleteIdsForDisplayRow(row, outRows, assemblyOutboundBatchSize);
    const asmId = row.assemblyScheduleId.trim();
    const asmBatchCount = asmId ? assemblyOutboundBatchSize.get(asmId) ?? 0 : 0;
    const confirmMessage =
      row.sourceIds.length > 1
        ? '묶음 내역 전체가 삭제되며 재고가 원복됩니다. 계속하시겠습니까?'
        : asmId && asmBatchCount > 1
          ? `같은 조립 일정 출고 ${asmBatchCount}건(바디·인써트·볼·스템·핸들 등)이 모두 삭제되고 재고가 원복됩니다. 계속하시겠습니까?`
          : '이 내역을 삭제하면 재고가 원복됩니다. 계속하시겠습니까?';
    if (!window.confirm(confirmMessage)) {
      return;
    }
    setReceiptActionError('');
    setDeletingRowId(row.id);
    try {
      await ensureFirebaseAuthForAdmin();
      await commitValveMaterialReceiptDeletes(db, deleteIds);
      setSuccess('내역을 삭제했습니다. 재고 현황에도 반영됩니다.');
    } catch (err) {
      console.error('자재 내역 삭제 오류:', err);
      setReceiptActionError(
        '삭제 중 오류가 발생했습니다. Firestore 규칙(valveMaterialReceipts, valveMaterialStockBalances)을 확인해 주세요.'
      );
    } finally {
      setDeletingRowId(null);
    }
  };

  return (
    <div className="p-4 sm:p-8 min-w-0 max-w-full overflow-x-auto">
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
            필요한 구성만 선택해 입·출고합니다(제품만 선택 불가, 선택 항목만 재고 반영). Lever·Plastic 핸들은
            색상도 선택해 주세요.
          </p>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-8">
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
                    <label htmlFor="valve-ball" className="mb-1 block text-sm font-medium text-gray-700">
                      {VALVE_ASSEMBLY_FORM_LABELS.ball}
                    </label>
                    <select
                      id="valve-ball"
                      value={form.ballCategoryId}
                      onChange={(e) => handleBallChange(e.target.value)}
                      className={valveMaterialSelectClassName}
                      disabled={!form.primaryCategoryId}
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
                    <label htmlFor="valve-mood-bolt" className="mb-1 block text-sm font-medium text-gray-700">
                      {VALVE_ASSEMBLY_FORM_LABELS.moodBolt}
                    </label>
                    <select
                      id="valve-mood-bolt"
                      value={form.moodBoltCategoryId}
                      onChange={(e) => handleMoodBoltChange(e.target.value)}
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
                      {handleReceiptRequiresColorPair(form, allCategories) && (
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

            <div className={VALVE_ADMIN_FORM_FOOTER_GRID}>
              <DateTimeInput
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
              <div className={VALVE_ADMIN_FORM_MEMO_COL}>
                <Input
                  label="제품 코드"
                  value={form.memo}
                  onChange={(e) => setForm((prev) => ({ ...prev, memo: e.target.value }))}
                  placeholder="선택 입력"
                />
              </div>
              <div className={VALVE_ADMIN_FORM_ACTIONS_COL}>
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
            </div>
        </form>
        </div>
        <ValveCenteredFeedbackStack error={error} success={success} className="mt-4" />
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
            {selectedReceiptRowIds.size > 0 && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mb-0.5 text-red-600 border-red-200 hover:bg-red-50"
                  disabled={bulkDeleting || editSaving || Boolean(deletingRowId)}
                  onClick={() => void handleBulkDeleteReceiptRows()}
                >
                  {bulkDeleting
                    ? '삭제 중…'
                    : `선택 삭제 (${selectedReceiptRowIds.size}건)`}
                </Button>
                {listRows.length > pagedListRows.length &&
                  selectedReceiptRowIds.size < listRows.length && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mb-0.5"
                      disabled={bulkDeleting || editSaving || Boolean(deletingRowId)}
                      onClick={selectAllFilteredReceiptRows}
                    >
                      조회 결과 전체 선택 ({listRows.length}건)
                    </Button>
                  )}
              </>
            )}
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
          <ValveCenteredFeedbackStack error={receiptActionError} className="mb-2" />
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
          <div className={VALVE_TABLE_SHELL}>
            <table className={VALVE_TABLE_CLASS}>
              <colgroup>
                {(isAdjustHistory
                  ? VALVE_RECEIPT_COLGROUP_ADJUST_COMPACT
                  : VALVE_RECEIPT_COLGROUP_INOUT_COMPACT
                ).map((pct, i) => (
                  <col key={i} style={{ width: `${pct}%` }} />
                ))}
              </colgroup>
              <thead className={VALVE_TABLE_THEAD}>
                <tr>
                  <th className={valveReceiptTh('select')}>
                    <span className="sr-only">선택</span>
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 rounded border-gray-300"
                      checked={pagedAllSelected}
                      disabled={bulkDeleting || pagedListRows.length === 0}
                      ref={(el) => {
                        if (el) el.indeterminate = pagedSomeSelected;
                      }}
                      onChange={(e) => toggleSelectAllOnPage(e.target.checked)}
                      aria-label="현재 페이지 전체 선택"
                    />
                  </th>
                  <th className={valveReceiptTh('no')}>No.</th>
                  <th className={valveReceiptTh('date')}>
                    {isAdjustHistory ? '조정일' : isInboundHistory ? '입고일' : '출고일'}
                  </th>
                  <th className={valveReceiptTh('product')}>
                    {VALVE_ASSEMBLY_LIST_HEADERS.valveType}
                  </th>
                  {!isAdjustHistory && <th className={valveReceiptTh('code')}>제품 코드</th>}
                  <th className={`${VALVE_RECEIPT_TABLE_TH} text-left`}>부품</th>
                  <th className={`${VALVE_RECEIPT_TABLE_TH} text-left`}>사양</th>
                  {isAdjustHistory ? (
                    <>
                      <th className={valveReceiptThQty()}>조정 전</th>
                      <th className={valveReceiptThQty()}>조정</th>
                      <th className={valveReceiptThQty()}>조정 후</th>
                    </>
                  ) : (
                    <th className={valveReceiptThQty()}>수량</th>
                  )}
                  {isAdjustHistory && <th className={valveReceiptTh('reason')}>사유</th>}
                  {!isAdjustHistory && <th className={valveReceiptTh('registered')}>등록</th>}
                  <th className={valveReceiptTh('actions')}>관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {pagedListRows.map((row, index) => {
                  const rowNo =
                    listRows.length - ((listEffectivePage - 1) * RECEIPT_ITEMS_PER_PAGE + index);
                  const display = categoryAssemblyColumnsToPartSpec(row.assembly);
                  const dateTitle = formatReceiptDateTimeLabel(row.receivedOn);
                  return (
                  <tr key={row.id} className="hover:bg-gray-50/80">
                    <td className={valveReceiptTd('no', 'whitespace-nowrap')}>
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 rounded border-gray-300"
                        checked={selectedReceiptRowIds.has(row.id)}
                        disabled={bulkDeleting || deletingRowId === row.id}
                        onChange={(e) => toggleReceiptRowSelected(row.id, e.target.checked)}
                        aria-label={`${rowNo}번 내역 선택`}
                      />
                    </td>
                    <td className={valveReceiptTd('no', 'text-gray-900 whitespace-nowrap')}>{rowNo}</td>
                    <td
                      className={valveReceiptTd('date', 'text-gray-900 whitespace-nowrap')}
                      title={dateTitle}
                    >
                      {formatReceiptDateTableLabel(row.receivedOn)}
                    </td>
                    <td
                      className={valveReceiptTd('product', 'text-gray-900')}
                      title={display.product}
                    >
                      {display.product}
                    </td>
                    {!isAdjustHistory && (
                      <td
                        className={valveReceiptTd('code', 'font-medium text-gray-900')}
                        title={row.memo.trim() || undefined}
                      >
                        {receiptProductCodeLabel(row.memo)}
                      </td>
                    )}
                    <td
                      className={`${valveReceiptTd('product', 'text-gray-700 font-medium')} ${VALVE_TABLE_CELL_ONE_LINE}`}
                      title={display.part}
                    >
                      {display.part}
                    </td>
                    <td
                      className={`${valveReceiptTd('product', 'text-gray-600')} ${VALVE_TABLE_CELL_ONE_LINE}`}
                      title={display.spec}
                    >
                      {display.spec}
                    </td>
                    {isAdjustHistory ? (
                      <>
                        <td className={valveReceiptTd('qty', 'text-gray-900 whitespace-nowrap')}>
                          {row.balanceBefore != null ? formatValveQuantity(row.balanceBefore) : ''}
                        </td>
                        <td
                          className={valveReceiptTd(
                            'qty',
                            `font-medium whitespace-nowrap ${
                              row.balanceDelta > 0
                                ? 'text-blue-700'
                                : row.balanceDelta < 0
                                  ? 'text-red-600'
                                  : 'text-gray-700'
                            }`
                          )}
                        >
                          {formatValveSignedDelta(row.balanceDelta)}
                        </td>
                        <td className={valveReceiptTd('qty', 'font-medium text-blue-700 whitespace-nowrap')}>
                          {row.balanceAfter != null ? formatValveQuantity(row.balanceAfter) : ''}
                        </td>
                      </>
                    ) : (
                      <td className={valveReceiptTd('qty', 'text-gray-900 whitespace-nowrap')}>
                        {row.quantity.toLocaleString()}
                      </td>
                    )}
                    {isAdjustHistory && (
                      <td className={valveReceiptTd('reason', 'text-gray-600')}>
                        <ValveAdjustReasonCell
                          memo={row.memo}
                          onOpen={(text) =>
                            setViewReceiptMemo({
                              title: '조정 사유',
                              text,
                            })
                          }
                        />
                      </td>
                    )}
                    {!isAdjustHistory && (
                      <td
                        className={valveReceiptTd('registered', 'text-gray-600 whitespace-nowrap')}
                        title={row.createdAtText}
                      >
                        {formatKoDateTimeTableLabel(row.createdAtText)}
                      </td>
                    )}
                    <td className={valveReceiptTd('actions', 'whitespace-nowrap')}>
                      <div className="inline-flex items-center justify-center gap-0.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-1.5 text-[11px] min-w-0"
                          disabled={
                            bulkDeleting ||
                            deletingRowId === row.id ||
                            editSaving ||
                            row.sourceIds.length > 1
                          }
                          title={
                            row.sourceIds.length > 1
                              ? '묶음 내역은 삭제만 가능합니다'
                              : undefined
                          }
                          onClick={() => openReceiptEdit(row)}
                        >
                          수정
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-1.5 text-[11px] min-w-0 text-red-600 border-red-200 hover:bg-red-50"
                          disabled={bulkDeleting || deletingRowId === row.id || editSaving}
                          onClick={() => void handleDeleteReceiptRow(row)}
                        >
                          {deletingRowId === row.id ? '…' : '삭제'}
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

      {editRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="receipt-edit-title"
        >
          <div className="w-full max-w-lg rounded-lg border border-gray-200 bg-white p-5 shadow-xl">
            <h2 id="receipt-edit-title" className="text-lg font-semibold text-gray-900 mb-4">
              {isAdjustHistory ? '조정 내역 수정' : isInboundHistory ? '입고 내역 수정' : '출고 내역 수정'}
            </h2>
            <form onSubmit={(e) => void handleSaveReceiptEdit(e)} className="space-y-4">
              {editRow.movementType !== VALVE_MATERIAL_MOVEMENT_ADJUST && (
                <div className="space-y-3 rounded-md border border-gray-200 bg-gray-50 px-3 py-3 text-sm">
                  <div>
                    <span className="text-xs text-gray-500">{VALVE_ASSEMBLY_LIST_HEADERS.valveType}</span>
                    <p className="font-medium text-gray-900">
                      {editPrimaryLabel || editRow.assembly.valveType}
                    </p>
                  </div>
                  {editReceiptLoading ? (
                    <p className="text-xs text-gray-500">품목 정보 불러오는 중…</p>
                  ) : (
                    <>
                      {editPartSlot === 'body' && (
                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-gray-700">
                            {VALVE_ASSEMBLY_FORM_LABELS.body}
                          </span>
                          <select
                            value={editLeafCategoryId}
                            onChange={(e) => setEditLeafCategoryId(e.target.value)}
                            className={valveMaterialSelectClassName}
                          >
                            <option value="">선택</option>
                            {editBodyOptions.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {editPartSlot === 'ball' && (
                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-gray-700">
                            {VALVE_ASSEMBLY_FORM_LABELS.ball}
                          </span>
                          <select
                            value={editLeafCategoryId}
                            onChange={(e) => setEditLeafCategoryId(e.target.value)}
                            className={valveMaterialSelectClassName}
                          >
                            <option value="">선택</option>
                            {editBallOptions.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {editPartSlot === 'insert' && (
                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-gray-700">
                            {VALVE_ASSEMBLY_FORM_LABELS.insert}
                          </span>
                          <select
                            value={editLeafCategoryId}
                            onChange={(e) => setEditLeafCategoryId(e.target.value)}
                            className={valveMaterialSelectClassName}
                          >
                            <option value="">선택</option>
                            {editInsertOptions.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {editPartSlot === 'stem' && (
                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-gray-700">
                            {VALVE_ASSEMBLY_FORM_LABELS.stem}
                          </span>
                          <select
                            value={editLeafCategoryId}
                            onChange={(e) => setEditLeafCategoryId(e.target.value)}
                            className={valveMaterialSelectClassName}
                          >
                            <option value="">선택</option>
                            {editStemOptions.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {editPartSlot === 'moodBolt' && (
                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-gray-700">
                            {VALVE_ASSEMBLY_FORM_LABELS.moodBolt}
                          </span>
                          <select
                            value={editLeafCategoryId}
                            onChange={(e) => setEditLeafCategoryId(e.target.value)}
                            className={valveMaterialSelectClassName}
                          >
                            <option value="">선택</option>
                            {editMoodBoltOptions.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {editPartSlot === 'handle' && (
                        <>
                          <label className="block">
                            <span className="mb-1 block text-xs font-medium text-gray-700">
                              {VALVE_ASSEMBLY_FORM_LABELS.handle}
                            </span>
                            <select
                              value={editHandleCategoryId}
                              onChange={(e) => {
                                const id = e.target.value;
                                setEditHandleCategoryId(id);
                                setEditHandleColorCategoryId('');
                                setEditLeafCategoryId(id);
                              }}
                              className={valveMaterialSelectClassName}
                            >
                              <option value="">선택</option>
                              {editHandleOptions.map((cat) => (
                                <option key={cat.id} value={cat.id}>
                                  {cat.label}
                                </option>
                              ))}
                            </select>
                          </label>
                          {(editRequiresHandleColor || editHandleColorCategoryId) && (
                            <label className="block">
                              <span className="mb-1 block text-xs font-medium text-gray-700">
                                {VALVE_ASSEMBLY_FORM_LABELS.color}
                                {editRequiresHandleColor && <span className="text-red-600"> *</span>}
                              </span>
                              <select
                                value={editHandleColorCategoryId}
                                onChange={(e) => {
                                  const id = e.target.value;
                                  setEditHandleColorCategoryId(id);
                                  setEditLeafCategoryId(id || editHandleCategoryId);
                                }}
                                className={valveMaterialSelectClassName}
                                disabled={!editHandleCategoryId}
                              >
                                <option value="">
                                  {!editHandleCategoryId
                                    ? `${VALVE_ASSEMBLY_FORM_LABELS.handle}을 먼저 선택`
                                    : '선택'}
                                </option>
                                {editHandleColorOptions.map((cat) => (
                                  <option key={cat.id} value={cat.id}>
                                    {cat.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                        </>
                      )}
                      {!editPartSlot && (
                        <p className="text-xs text-amber-800">품목 구분을 확인하지 못했습니다.</p>
                      )}
                    </>
                  )}
                </div>
              )}
              <DateTimeInput
                label={
                  isAdjustHistory ? '조정일' : isInboundHistory ? '입고일' : '출고일'
                }
                value={editForm.receivedOn}
                onChange={(e) => setEditForm((f) => ({ ...f, receivedOn: e.target.value }))}
              />
              {editRow.movementType === VALVE_MATERIAL_MOVEMENT_ADJUST ? (
                <Input
                  label="조정 후 현재고"
                  type="number"
                  min={0}
                  step={1}
                  value={editForm.balanceAfter}
                  onChange={(e) => setEditForm((f) => ({ ...f, balanceAfter: e.target.value }))}
                />
              ) : (
                <Input
                  label="수량"
                  type="number"
                  min={1}
                  step={1}
                  value={editForm.quantity}
                  onChange={(e) => setEditForm((f) => ({ ...f, quantity: e.target.value }))}
                />
              )}
              <Input
                label={isAdjustHistory ? '조정 사유' : '제품 코드'}
                value={editForm.memo}
                onChange={(e) => setEditForm((f) => ({ ...f, memo: e.target.value }))}
              />
              {editRow.sourceIds.length > 1 && (
                <p className="text-xs text-amber-800 bg-amber-50 rounded px-2 py-1.5">
                  묶음 내역은 수정할 수 없습니다.
                </p>
              )}
              {editError && (
                <p className="text-sm text-red-600" role="alert">
                  {editError}
                </p>
              )}
              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <Button type="button" variant="outline" disabled={editSaving} onClick={closeReceiptEdit}>
                  취소
                </Button>
                <Button
                  type="submit"
                  disabled={editSaving || editReceiptLoading || editRow.sourceIds.length > 1}
                >
                  {editSaving ? '저장 중…' : '저장'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ValveAdjustReasonDialog
        open={viewReceiptMemo != null}
        title={viewReceiptMemo?.title ?? '제품 코드'}
        text={viewReceiptMemo?.text ?? ''}
        onClose={() => setViewReceiptMemo(null)}
      />
    </div>
  );
}