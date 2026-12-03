'use client';

import { type FormEvent, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { arrayMove } from '@dnd-kit/sortable';
import { ensureFirebaseAuthForAdmin } from '@/lib/ensureFirebaseAuthForAdmin';
import { getAdminApiAuthHeader } from '@/lib/production/fetchProductionMachines';
import { readResponseJsonSafe } from '@/lib/utils';
import { Button, Input } from '@/components/ui';
import {
  subscribeAllValveMaterialCategories,
  subscribeValveMaterialPrimaryCategories,
} from '@/lib/valve/valveMaterialCategoryClient';
import {
  categoryActiveDescendantCount,
  categoryCanHaveChild,
  categoryChildren,
  categoryHasActiveChildren,
  categoryLevelLabel,
  categoryNextSortOrder,
  categorySiblings,
} from '@/lib/valve/valveMaterialCategoryAdmin';
import { valveMaterialPrimarySkipsSecondary } from '@/lib/valve/valveMaterialCategorySeedData';
import { ensureValveMaterialCategorySeedMerge } from '@/lib/valve/valveMaterialCategoryEnsureClient';
import {
  isBallValveSharedPrimaryProduct,
  isSharedBallValveTertiaryMirrorSecondary,
} from '@/lib/valve/valveMaterialBallValveShared';
import { sortValveMaterialPartCategories } from '@/lib/valve/valveMaterialCategory';
import type { ValveMaterialCategory } from '@/lib/valve/valveMaterialCategory';
import { valvePartCategoryDisplayName } from '@/lib/valve/valveProductComposition';
import {
  VALVE_RECEIPT_TABLE_TD,
  VALVE_RECEIPT_TABLE_TH,
  VALVE_TABLE_CLASS,
  VALVE_TABLE_SHELL,
  VALVE_TABLE_THEAD,
} from '@/lib/valve/valveMaterialReceiptHistoryTableClasses';

const CATEGORY_TABLE_COLGROUP: readonly number[] = [22, 26, 9, 7, 36];
const CATEGORY_COMPOSITION_ROW_CLASS = 'bg-slate-200/90 border-y border-slate-300/60';
const CATEGORY_TABLE_CLASS = `${VALVE_TABLE_CLASS} min-w-0 w-full`;
const CATEGORY_TABLE_TEXT_CELL = 'text-left align-middle whitespace-normal break-words';

type Props = {
  helpText: string;
};

export function ValveMaterialCategoryAdminPanel({ helpText }: Props) {
  const [items, setItems] = useState<ValveMaterialCategory[]>([]);
  const [primaryCategories, setPrimaryCategories] = useState<ValveMaterialCategory[]>([]);
  const [selectedPrimaryId, setSelectedPrimaryId] = useState<string>('');
  const [ready, setReady] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [subscriptionEpoch, setSubscriptionEpoch] = useState(0);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [newProductName, setNewProductName] = useState('');
  const [newProductNoComposition, setNewProductNoComposition] = useState(false);
  const [showNewProductForm, setShowNewProductForm] = useState(false);

  const activeItems = useMemo(() => items.filter((c) => c.active), [items]);

  const sortedPrimaries = useMemo(
    () =>
      [...primaryCategories].sort(
        (a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, 'ko')
      ),
    [primaryCategories]
  );

  const selectedPrimary = useMemo(
    () => sortedPrimaries.find((p) => p.id === selectedPrimaryId) ?? null,
    [sortedPrimaries, selectedPrimaryId]
  );

  const selectedSkipsComposition = useMemo(() => {
    if (!selectedPrimary) return false;
    return valveMaterialPrimarySkipsSecondary(selectedPrimary.label, {
      noComposition: selectedPrimary.noComposition,
    });
  }, [selectedPrimary]);

  const selectedPrimaryHasCompositionChildren = useMemo(() => {
    if (!selectedPrimary) return false;
    return categoryChildren(activeItems, selectedPrimary.id).length > 0;
  }, [selectedPrimary, activeItems]);

  const showCompositionBootstrap =
    Boolean(selectedPrimary?.noComposition) && !selectedPrimaryHasCompositionChildren;

  const compositionRoots = useMemo(() => {
    if (!selectedPrimary) return [];
    const children = categoryChildren(activeItems, selectedPrimary.id);
    return sortValveMaterialPartCategories(selectedPrimary.label, children);
  }, [activeItems, selectedPrimary]);

  useEffect(() => {
    if (!ready) return;
    void ensureValveMaterialCategorySeedMerge();
  }, [ready]);

  useEffect(() => {
    if (!selectedPrimaryId && sortedPrimaries[0]) {
      setSelectedPrimaryId(sortedPrimaries[0].id);
    }
  }, [sortedPrimaries, selectedPrimaryId]);

  useEffect(() => {
    let unsubPrimary = () => {};
    let unsubAll = () => {};
    let cancelled = false;

    void (async () => {
      try {
        await ensureFirebaseAuthForAdmin();
      } catch (e) {
        console.error(e);
      }
      if (!cancelled) {
        unsubPrimary = subscribeValveMaterialPrimaryCategories(
          (list) => setPrimaryCategories(list),
          () => {}
        );
      }
      try {
        const headers = await getAdminApiAuthHeader();
        const res = await fetch('/api/admin/valve/material-categories', { headers, cache: 'no-store' });
        const data = await readResponseJsonSafe<{ items?: ValveMaterialCategory[] }>(res);
        if (!cancelled && res.ok && Array.isArray(data?.items)) setItems(data.items);
      } catch (e) {
        console.error(e);
      } finally {
        if (!cancelled) setReady(true);
      }
      if (cancelled) return;
      unsubAll = subscribeAllValveMaterialCategories(
        (list) => {
          setItems(list);
          setReady(true);
        },
        () => setReady(true)
      );
    })();

    return () => {
      cancelled = true;
      unsubPrimary();
      unsubAll();
    };
  }, [subscriptionEpoch]);

  const authHeaders = async () => ({
    'Content-Type': 'application/json',
    ...(await getAdminApiAuthHeader()),
  });

  const showBanner = (kind: 'ok' | 'err', text: string) => {
    setBanner({ kind, text });
    window.setTimeout(() => setBanner(null), 5000);
  };

  const applySiblingSortOrders = useCallback((siblings: ValveMaterialCategory[]) => {
    const orderById = new Map(siblings.map((s, i) => [s.id, i * 10]));
    setItems((prev) =>
      prev.map((c) => (orderById.has(c.id) ? { ...c, sortOrder: orderById.get(c.id)! } : c))
    );
  }, []);

  const persistSiblingOrder = useCallback(
    async (siblings: ValveMaterialCategory[]) => {
      setSaving(true);
      applySiblingSortOrders(siblings);
      try {
        await ensureFirebaseAuthForAdmin();
        const headers = await authHeaders();
        for (let i = 0; i < siblings.length; i += 1) {
          const nextOrder = i * 10;
          if (siblings[i].sortOrder === nextOrder) continue;
          const res = await fetch('/api/admin/valve/material-categories', {
            method: 'PATCH',
            headers,
            body: JSON.stringify({ id: siblings[i].id, sortOrder: nextOrder }),
          });
          if (!res.ok) {
            const data = await readResponseJsonSafe<{ message?: string }>(res);
            showBanner('err', data?.message || '순서 저장에 실패했습니다.');
            return;
          }
        }
        showBanner('ok', '표시 순서를 저장했습니다.');
      } catch (e) {
        console.error(e);
        showBanner('err', '순서 저장에 실패했습니다.');
      } finally {
        setSaving(false);
      }
    },
    [applySiblingSortOrders]
  );

  const moveSibling = useCallback(
    (row: ValveMaterialCategory, delta: -1 | 1) => {
      const siblings = categorySiblings(activeItems, row);
      const idx = siblings.findIndex((s) => s.id === row.id);
      const newIdx = idx + delta;
      if (idx < 0 || newIdx < 0 || newIdx >= siblings.length) return;
      void persistSiblingOrder(arrayMove(siblings, idx, newIdx));
    },
    [activeItems, persistSiblingOrder]
  );

  const createCategory = async (label: string, parentId: string | null, noComposition = false) => {
    const name = label.trim();
    if (!name) return;
    setSaving(true);
    try {
      await ensureFirebaseAuthForAdmin();
      const res = await fetch('/api/admin/valve/material-categories', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({
          label: name,
          parentId,
          noComposition: parentId === null ? noComposition : undefined,
          sortOrder: categoryNextSortOrder(activeItems, parentId),
        }),
      });
      const data = await readResponseJsonSafe<{ message?: string }>(res);
      if (!res.ok) {
        showBanner('err', data?.message || '등록에 실패했습니다.');
        return;
      }
      showBanner(
        'ok',
        parentId
          ? '등록했습니다. 입출고·조립·재고 화면에서 같은 제품을 선택하면 콤보에 표시됩니다.'
          : data?.message || '등록했습니다.'
      );
      if (parentId === null) {
        setNewProductName('');
        setShowNewProductForm(false);
      }
    } catch (e) {
      console.error(e);
      showBanner('err', '등록에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const renameCategory = async (id: string, label: string): Promise<boolean> => {
    const name = label.trim();
    if (!name) return false;
    setSaving(true);
    try {
      await ensureFirebaseAuthForAdmin();
      const res = await fetch('/api/admin/valve/material-categories', {
        method: 'PATCH',
        headers: await authHeaders(),
        body: JSON.stringify({ id, label: name }),
      });
      const data = await readResponseJsonSafe<{ message?: string }>(res);
      if (!res.ok) {
        showBanner('err', data?.message || '수정에 실패했습니다.');
        return false;
      }
      showBanner('ok', '이름을 수정했습니다.');
      return true;
    } catch (e) {
      console.error(e);
      showBanner('err', '수정에 실패했습니다.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const deleteCategory = async (row: ValveMaterialCategory) => {
    const n = categoryActiveDescendantCount(activeItems, row.id);
    if (n > 0) {
      showBanner('err', `하위 ${n}건이 있습니다. 맨 아래 항목부터 삭제해 주세요.`);
      return;
    }
    if (!window.confirm(`「${row.label}」을(를) 삭제할까요?`)) return;
    setSaving(true);
    try {
      await ensureFirebaseAuthForAdmin();
      const res = await fetch('/api/admin/valve/material-categories', {
        method: 'PATCH',
        headers: await authHeaders(),
        body: JSON.stringify({ id: row.id, active: false }),
      });
      const data = await readResponseJsonSafe<{ message?: string }>(res);
      if (!res.ok) {
        showBanner('err', data?.message || '삭제에 실패했습니다.');
        return;
      }
      if (row.id === selectedPrimaryId) {
        setSelectedPrimaryId('');
      }
      showBanner('ok', '삭제했습니다.');
    } catch (e) {
      console.error(e);
      showBanner('err', '삭제에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const runSeed = async (merge = false) => {
    setSeeding(true);
    try {
      await ensureFirebaseAuthForAdmin();
      const url = merge
        ? '/api/admin/valve/material-categories/seed?merge=1'
        : '/api/admin/valve/material-categories/seed';
      const res = await fetch(url, { method: 'POST', headers: await authHeaders() });
      const data = await readResponseJsonSafe<{ message?: string }>(res);
      if (!res.ok) {
        showBanner('err', data?.message || '시드 반영에 실패했습니다.');
        return;
      }
      showBanner('ok', data?.message || '기본 카테고리를 반영했습니다.');
    } catch (e) {
      console.error(e);
      showBanner('err', '시드 반영에 실패했습니다.');
    } finally {
      setSeeding(false);
    }
  };

  const bootstrapPrimaryComposition = async (primaryId: string) => {
    setSaving(true);
    try {
      await ensureFirebaseAuthForAdmin();
      const res = await fetch('/api/admin/valve/material-categories', {
        method: 'PATCH',
        headers: await authHeaders(),
        body: JSON.stringify({ id: primaryId, bootstrapComposition: true }),
      });
      const data = await readResponseJsonSafe<{ message?: string }>(res);
      if (!res.ok) {
        showBanner('err', data?.message || '구성 추가에 실패했습니다.');
        return;
      }
      showBanner('ok', data?.message || '기본 구성을 추가했습니다.');
    } catch (e) {
      console.error(e);
      showBanner('err', '구성 추가에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await ensureFirebaseAuthForAdmin();
      setSubscriptionEpoch((n) => n + 1);
    } finally {
      setRefreshing(false);
    }
  };

  const onCreateProduct = (e: FormEvent) => {
    e.preventDefault();
    void createCategory(newProductName, null, newProductNoComposition);
  };

  return (
    <div className="p-4 sm:p-8 w-full min-w-0 max-w-full">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900">자재 카테고리 관리</h1>
          <p className="mt-1 text-sm text-gray-600">{helpText}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={refreshing} onClick={() => void handleRefresh()}>
            {refreshing ? '새로고침…' : '새로고침'}
          </Button>
        </div>
      </header>

      {banner && (
        <p
          className={`mb-4 rounded-lg border px-3 py-2 text-sm ${
            banner.kind === 'err'
              ? 'border-red-200 bg-red-50 text-red-900'
              : 'border-green-200 bg-green-50 text-green-900'
          }`}
          role={banner.kind === 'err' ? 'alert' : 'status'}
        >
          {banner.text}
        </p>
      )}

      {!ready ? (
        <p className="text-gray-600">불러오는 중…</p>
      ) : primaryCategories.length === 0 ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-sm text-amber-950">
          <p className="font-medium">등록된 제품이 없습니다.</p>
          <p className="mt-1">처음이면 기본 카테고리를 넣거나, 아래에서 제품 이름을 직접 등록하세요.</p>
          <Button type="button" size="sm" className="mt-3" disabled={seeding} onClick={() => void runSeed()}>
            {seeding ? '등록 중…' : '기본 카테고리 넣기'}
          </Button>
        </div>
      ) : null}

      {ready && primaryCategories.length > 0 && (
        <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(240px,18rem)_minmax(0,1fr)]">
          <aside className="rounded-lg border border-gray-200 bg-white shadow-sm">
            <div className="border-b border-gray-100 px-4 py-3">
              <h2 className="text-sm font-semibold text-gray-900">제품</h2>
              <p className="text-xs text-gray-500">입출고·조립에서 쓰는 1차 목록</p>
            </div>
            <ul className="max-h-[28rem] overflow-y-auto divide-y divide-gray-50">
              {sortedPrimaries.map((p) => {
                const siblings = categorySiblings(activeItems, p);
                const idx = siblings.findIndex((s) => s.id === p.id);
                return (
                  <li key={p.id}>
                    <div className="flex items-stretch">
                      <button
                        type="button"
                        onClick={() => setSelectedPrimaryId(p.id)}
                        className={`min-w-0 flex-1 px-4 py-3 text-left text-sm transition-colors ${
                          selectedPrimaryId === p.id
                            ? 'bg-blue-50 font-medium text-blue-900'
                            : 'text-gray-900 hover:bg-gray-50'
                        }`}
                      >
                        {p.label}
                      </button>
                      <div className="flex flex-col justify-center gap-px pr-1">
                        <button
                          type="button"
                          className="rounded px-1 text-[10px] text-gray-600 hover:bg-gray-100 disabled:opacity-30"
                          disabled={saving || idx <= 0}
                          aria-label="위로"
                          onClick={() => moveSibling(p, -1)}
                        >
                          ▲
                        </button>
                        <button
                          type="button"
                          className="rounded px-1 text-[10px] text-gray-600 hover:bg-gray-100 disabled:opacity-30"
                          disabled={saving || idx < 0 || idx >= siblings.length - 1}
                          aria-label="아래로"
                          onClick={() => moveSibling(p, 1)}
                        >
                          ▼
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            {selectedPrimary && (
              <div className="space-y-2 border-t border-gray-100 bg-gray-50/80 px-3 py-3">
                <p className="text-xs font-medium text-gray-500">선택한 제품</p>
                <p className="text-sm font-medium text-gray-900 truncate" title={selectedPrimary.label}>
                  {selectedPrimary.label}
                </p>
                <ProductNameEdit row={selectedPrimary} disabled={saving} onSave={renameCategory} />
                {!categoryHasActiveChildren(activeItems, selectedPrimary.id) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="w-full text-red-700 border-red-200 hover:bg-red-50"
                    disabled={saving}
                    onClick={() => void deleteCategory(selectedPrimary)}
                  >
                    제품 삭제
                  </Button>
                )}
              </div>
            )}
            <div className="border-t border-gray-100 p-3">
              {showNewProductForm ? (
                <form onSubmit={onCreateProduct} className="space-y-2">
                  <Input
                    label="제품 이름"
                    value={newProductName}
                    onChange={(e) => setNewProductName(e.target.value)}
                    required
                    placeholder="예: Hex Ball Valve"
                  />
                  <label className="flex items-start gap-2 text-xs text-gray-600">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={newProductNoComposition}
                      onChange={(e) => setNewProductNoComposition(e.target.checked)}
                    />
                    구성 없이 등록 (추후 세부 자재 구성 가능)
                  </label>
                  <div className="flex gap-2">
                    <Button type="submit" size="sm" disabled={saving}>
                      등록
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setShowNewProductForm(false)}
                    >
                      취소
                    </Button>
                  </div>
                </form>
              ) : (
                <Button type="button" variant="outline" size="sm" className="w-full" onClick={() => setShowNewProductForm(true)}>
                  + 제품 추가
                </Button>
              )}
            </div>
          </aside>

          <main className="min-w-0 rounded-lg border border-gray-200 bg-white shadow-sm">
            {selectedPrimary ? (
              <>
                <div className="border-b border-gray-100 px-4 py-3">
                  <h2 className="text-base font-semibold text-gray-900">세부 자재 구성</h2>
                  <p className="mt-0.5 text-xs text-gray-500">
                    <span className="font-medium text-gray-700">{selectedPrimary.label}</span>
                    {showCompositionBootstrap
                      ? ' · 등록 시 구성 없음 — 아래에서 기본 구성을 넣을 수 있습니다.'
                      : selectedSkipsComposition
                        ? ' · 구성 트리 없이 사용하는 제품입니다.'
                        : isBallValveSharedPrimaryProduct(selectedPrimary.label)
                          ? ' · 인써트·볼·스탬·무두볼트는 Hex·Key 볼밸브 공용 — 한쪽에 사양을 추가하면 다른 제품에도 동일하게 반영됩니다.'
                          : ' · 표에서 구성을 펼치고 사양·세부를 추가·수정·삭제하세요.'}
                  </p>
                </div>
                <div className="max-h-[min(70vh,44rem)] overflow-y-auto overflow-x-auto p-3 sm:p-4">
                  {showCompositionBootstrap ? (
                    <div className="space-y-3 py-2">
                      <p className="text-sm text-gray-600">
                        볼밸브형처럼 바디·인써트·볼·스탬·무두볼트·핸들이 필요해지면 기본 구성을 한 번에 만들 수 있습니다.
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        disabled={saving}
                        onClick={() => void bootstrapPrimaryComposition(selectedPrimary.id)}
                      >
                        기본 구성 추가
                      </Button>
                    </div>
                  ) : selectedSkipsComposition && !selectedPrimaryHasCompositionChildren ? (
                    <p className="text-sm text-gray-500 py-4">이 제품은 2차 구성(바디·인써트 등) 없이 사용합니다.</p>
                  ) : (
                    <CategoryTree
                      roots={compositionRoots}
                      activeItems={activeItems}
                      disabled={saving}
                      onMove={moveSibling}
                      onAdd={createCategory}
                      onRename={renameCategory}
                      onDelete={deleteCategory}
                    />
                  )}
                </div>
              </>
            ) : (
              <p className="p-8 text-center text-gray-500">왼쪽에서 제품을 선택하세요.</p>
            )}
          </main>
        </div>
      )}

      {ready && primaryCategories.length === 0 && (
        <div className="mt-6 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
          {!showNewProductForm ? (
            <Button type="button" variant="outline" onClick={() => setShowNewProductForm(true)}>
              + 제품 직접 등록
            </Button>
          ) : (
            <form onSubmit={onCreateProduct} className="max-w-md space-y-3">
              <Input
                label="제품 이름"
                value={newProductName}
                onChange={(e) => setNewProductName(e.target.value)}
                required
              />
              <label className="flex items-center gap-2 text-sm text-gray-600">
                <input
                  type="checkbox"
                  checked={newProductNoComposition}
                  onChange={(e) => setNewProductNoComposition(e.target.checked)}
                />
                구성 없이 등록 (추후 세부 자재 구성 가능)
              </label>
              <Button type="submit" disabled={saving}>
                등록
              </Button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

function displayNodeLabel(row: ValveMaterialCategory): string {
  if (row.level === 2) {
    const ko = valvePartCategoryDisplayName(row.label);
    return ko && ko !== row.label ? `${ko} (${row.label})` : row.label;
  }
  return row.label;
}

function ProductNameEdit({
  row,
  disabled,
  onSave,
}: {
  row: ValveMaterialCategory;
  disabled: boolean;
  onSave: (id: string, label: string) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(row.label);

  useEffect(() => {
    setName(row.label);
    setOpen(false);
  }, [row.id, row.label]);

  if (!open) {
    return (
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="w-full"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        제품명 수정
      </Button>
    );
  }
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        void (async () => {
          const ok = await onSave(row.id, name);
          if (ok) setOpen(false);
        })();
      }}
    >
      <Input label="제품 이름" value={name} onChange={(e) => setName(e.target.value)} required />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={disabled}>
          저장
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(false)}>
          취소
        </Button>
      </div>
    </form>
  );
}

function CategoryTree({
  roots,
  activeItems,
  disabled,
  onMove,
  onAdd,
  onRename,
  onDelete,
}: {
  roots: ValveMaterialCategory[];
  activeItems: ValveMaterialCategory[];
  disabled: boolean;
  onMove: (row: ValveMaterialCategory, d: -1 | 1) => void;
  onAdd: (label: string, parentId: string) => Promise<void>;
  onRename: (id: string, label: string) => Promise<boolean>;
  onDelete: (row: ValveMaterialCategory) => Promise<void>;
}) {
  if (roots.length === 0) {
    return <p className="text-sm text-gray-500">하위 항목이 없습니다. 구성 줄에서「+ 하위」로 추가하세요.</p>;
  }
  return (
    <div className={VALVE_TABLE_SHELL}>
      <table className={CATEGORY_TABLE_CLASS}>
        <colgroup>
          {CATEGORY_TABLE_COLGROUP.map((pct, i) => (
            <col key={i} style={{ width: `${pct}%` }} />
          ))}
        </colgroup>
        <thead className={VALVE_TABLE_THEAD}>
          <tr>
            <th className={`${VALVE_RECEIPT_TABLE_TH} text-left`}>구성</th>
            <th className={`${VALVE_RECEIPT_TABLE_TH} text-left`}>사양</th>
            <th className={`${VALVE_RECEIPT_TABLE_TH} text-center`}>구분</th>
            <th className={`${VALVE_RECEIPT_TABLE_TH} text-center`}>순서</th>
            <th className={`${VALVE_RECEIPT_TABLE_TH} text-center`}>관리</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {roots.map((node) => (
            <CategoryTableRows
              key={node.id}
              node={node}
              activeItems={activeItems}
              depth={0}
              disabled={disabled}
              onMove={onMove}
              onAdd={onAdd}
              onRename={onRename}
              onDelete={onDelete}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 2차(바디·인써트 등) 아래 사양을 목록 맨 아래에서 바로 추가 */
function CompositionSpecQuickAdd({
  parent,
  disabled,
  inputRef,
  onAdd,
  variant = 'card',
}: {
  parent: ValveMaterialCategory;
  disabled: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
  onAdd: (label: string, parentId: string) => Promise<void>;
  variant?: 'card' | 'table';
}) {
  const [name, setName] = useState('');
  const title = displayNodeLabel(parent);

  const body = (
    <form
      className={
        variant === 'table'
          ? 'flex flex-wrap items-center gap-2 py-0.5'
          : 'mt-1 rounded-md border border-dashed border-blue-300 bg-blue-50/60 px-3 py-2.5'
      }
      onSubmit={(e) => {
        e.preventDefault();
        void (async () => {
          await onAdd(name, parent.id);
          setName('');
          inputRef?.current?.focus();
        })();
      }}
    >
      {variant === 'card' ? (
        <>
          <p className="mb-2 text-xs text-gray-700">
            <span className="font-semibold text-gray-900">{title}</span> 아래 자재 추가
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder=""
              required
              disabled={disabled}
              className="h-9 min-w-[8rem] flex-1 rounded-md border border-gray-300 px-2 text-sm"
            />
            <Button type="submit" size="sm" disabled={disabled || !name.trim()}>
              추가
            </Button>
          </div>
        </>
      ) : (
        <>
          <span className="shrink-0 text-xs text-gray-600">
            <span className="font-medium text-gray-800">{title}</span> 아래 자재 추가
          </span>
          <input
            ref={inputRef}
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder=""
            required
            disabled={disabled}
            className="h-8 min-w-[8rem] flex-1 rounded-md border border-blue-200 bg-white px-2 text-sm"
          />
          <Button type="submit" size="sm" disabled={disabled || !name.trim()}>
            추가
          </Button>
        </>
      )}
    </form>
  );

  if (variant === 'table') {
    return (
      <tr className="bg-blue-50/50">
        <td colSpan={5} className={`${VALVE_RECEIPT_TABLE_TD} !py-2`}>
          {body}
        </td>
      </tr>
    );
  }
  return body;
}

function CategoryTableRows({
  node,
  activeItems,
  depth,
  disabled,
  onMove,
  onAdd,
  onRename,
  onDelete,
}: {
  node: ValveMaterialCategory;
  activeItems: ValveMaterialCategory[];
  depth: number;
  disabled: boolean;
  onMove: (row: ValveMaterialCategory, d: -1 | 1) => void;
  onAdd: (label: string, parentId: string) => Promise<void>;
  onRename: (id: string, label: string) => Promise<boolean>;
  onDelete: (row: ValveMaterialCategory) => Promise<void>;
}) {
  const [open, setOpen] = useState(depth < 2);
  const [adding, setAdding] = useState(false);
  const [childName, setChildName] = useState('');
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(node.label);
  const quickAddRef = useRef<HTMLInputElement>(null);

  const children = categoryChildren(activeItems, node.id);
  const siblings = categorySiblings(activeItems, node);
  const idx = siblings.findIndex((s) => s.id === node.id);
  const hasChildren = children.length > 0;
  const canAdd = categoryCanHaveChild(node);

  const childLevelHint =
    node.level === 2
      ? node.label.trim() === 'Key Body'
        ? '사양 이름 (예: 04 Lok Key)'
        : '사양 이름 (예: 04 Lok)'
      : node.level === 3
        ? '색상·세부 이름 (예: Blue)'
        : '';

  const isCompositionRow = node.level === 2;
  const namePad = isCompositionRow ? 0 : 8 + Math.max(0, depth - 1) * 14;
  const showToggle = hasChildren || isCompositionRow;

  return (
    <>
      {editing ? (
        <tr className={isCompositionRow ? CATEGORY_COMPOSITION_ROW_CLASS : undefined}>
          <td colSpan={5} className={VALVE_RECEIPT_TABLE_TD}>
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void (async () => {
                  const ok = await onRename(node.id, editName);
                  if (ok) setEditing(false);
                })();
              }}
            >
              <span className="text-xs text-gray-500">{isCompositionRow ? '구성' : '이름'}</span>
              <input
                className="h-8 min-w-[8rem] flex-1 rounded border border-gray-300 px-2 text-sm"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                autoFocus
              />
              <Button type="submit" size="sm" disabled={disabled}>
                저장
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
                취소
              </Button>
            </form>
          </td>
        </tr>
      ) : (
        <tr
          className={`group ${isCompositionRow ? `${CATEGORY_COMPOSITION_ROW_CLASS} font-semibold text-gray-900` : 'hover:bg-gray-50/80'}`}
        >
          <td className={`${VALVE_RECEIPT_TABLE_TD} ${CATEGORY_TABLE_TEXT_CELL}`}>
            <div className="flex min-w-[8rem] items-start gap-1">
              {showToggle ? (
                <button
                  type="button"
                  className="w-5 shrink-0 text-center text-[10px] text-gray-500 hover:text-gray-800"
                  aria-expanded={open}
                  onClick={() => setOpen((v) => !v)}
                >
                  {open ? '▼' : '▶'}
                </button>
              ) : (
                <span className="w-5 shrink-0" />
              )}
              {isCompositionRow ? (
                <button
                  type="button"
                  className="text-left text-sm text-gray-900 hover:text-blue-800 hover:underline disabled:opacity-60"
                  disabled={disabled}
                  title="구성(부품) 이름 수정 — 예: Body"
                  onClick={() => setEditing(true)}
                >
                  {displayNodeLabel(node)}
                  {isSharedBallValveTertiaryMirrorSecondary(node.label) ? (
                    <span className="ml-1.5 rounded bg-indigo-100 px-1 py-0.5 text-[10px] font-medium text-indigo-800">
                      공용
                    </span>
                  ) : null}
                </button>
              ) : null}
            </div>
          </td>
          <td className={`${VALVE_RECEIPT_TABLE_TD} ${CATEGORY_TABLE_TEXT_CELL}`}>
            <span
              className="block text-sm text-gray-900"
              style={{ paddingLeft: namePad ? `${namePad}px` : undefined }}
            >
              {isCompositionRow ? null : displayNodeLabel(node)}
            </span>
          </td>
          <td className={`${VALVE_RECEIPT_TABLE_TD} text-center`}>
            <span className="inline-block rounded bg-gray-100 px-1.5 py-0.5 text-[10px] text-gray-600">
              {categoryLevelLabel(node.level)}
            </span>
          </td>
          <td className={`${VALVE_RECEIPT_TABLE_TD} text-center`}>
            <div className="inline-flex flex-col items-center gap-0">
              <button
                type="button"
                className="rounded px-1 text-[10px] leading-none text-gray-600 hover:bg-gray-200 disabled:opacity-30"
                disabled={disabled || idx <= 0}
                onClick={() => onMove(node, -1)}
                aria-label="위로"
              >
                ▲
              </button>
              <button
                type="button"
                className="rounded px-1 text-[10px] leading-none text-gray-600 hover:bg-gray-200 disabled:opacity-30"
                disabled={disabled || idx < 0 || idx >= siblings.length - 1}
                onClick={() => onMove(node, 1)}
                aria-label="아래로"
              >
                ▼
              </button>
            </div>
          </td>
          <td className={`${VALVE_RECEIPT_TABLE_TD} text-center`}>
            <div className="flex flex-wrap items-center justify-center gap-0.5">
              {canAdd && node.level !== 2 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-1.5 text-xs"
                  disabled={disabled}
                  onClick={() => setAdding(true)}
                >
                  {node.level === 3 ? '+ 세부' : '+ 하위'}
                </Button>
              )}
              {!isCompositionRow && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-1.5 text-xs"
                  disabled={disabled}
                  onClick={() => setEditing(true)}
                >
                  수정
                </Button>
              )}
              {!categoryHasActiveChildren(activeItems, node.id) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-1.5 text-xs text-red-700"
                  disabled={disabled}
                  onClick={() => void onDelete(node)}
                >
                  삭제
                </Button>
              )}
            </div>
          </td>
        </tr>
      )}

      {adding && node.level !== 2 && (
        <tr className="bg-slate-50/80">
          <td colSpan={5} className={VALVE_RECEIPT_TABLE_TD}>
            <form
              className="flex flex-wrap items-end gap-2"
              style={{ paddingLeft: `${namePad + 8}px` }}
              onSubmit={(e) => {
                e.preventDefault();
                void (async () => {
                  await onAdd(childName, node.id);
                  setChildName('');
                  setAdding(false);
                  setOpen(true);
                })();
              }}
            >
              <Input
                label={childLevelHint || '이름'}
                value={childName}
                onChange={(e) => setChildName(e.target.value)}
                required
                className="min-w-[10rem] max-w-xs"
              />
              <Button type="submit" size="sm" disabled={disabled}>
                추가
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => setAdding(false)}>
                취소
              </Button>
            </form>
          </td>
        </tr>
      )}

      {open &&
        children.map((child) => (
          <CategoryTableRows
            key={child.id}
            node={child}
            activeItems={activeItems}
            depth={depth + 1}
            disabled={disabled}
            onMove={onMove}
            onAdd={onAdd}
            onRename={onRename}
            onDelete={onDelete}
          />
        ))}

      {open && node.level === 2 && (
        <CompositionSpecQuickAdd
          parent={node}
          disabled={disabled}
          inputRef={quickAddRef}
          onAdd={onAdd}
          variant="table"
        />
      )}
    </>
  );
}