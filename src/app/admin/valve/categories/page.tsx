'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  DndContext,
  type DragEndEvent,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { ensureFirebaseAuthForAdmin } from '@/lib/ensureFirebaseAuthForAdmin';
import { getAdminApiAuthHeader } from '@/lib/production/fetchProductionMachines';
import { readResponseJsonSafe } from '@/lib/utils';
import { Button, Input } from '@/components/ui';
import { ValveMaterialCategorySortableRow } from '@/components/valve/ValveMaterialCategorySortableRow';
import {
  subscribeAllValveMaterialCategories,
  subscribeValveMaterialChildCategories,
  subscribeValveMaterialPrimaryCategories,
} from '@/lib/valve/valveMaterialCategoryClient';
import { valveMaterialPrimarySkipsSecondary } from '@/lib/valve/valveMaterialCategorySeedData';
import {
  valveMaterialSelectClassName,
  type ValveMaterialCategory,
} from '@/lib/valve/valveMaterialCategory';

const EMPTY_FORM = {
  primaryCategoryId: '',
  secondaryCategoryId: '',
  tertiaryCategoryId: '',
  quaternaryCategoryId: '',
  label: '',
};

function siblingsOf(
  activeItems: ValveMaterialCategory[],
  row: ValveMaterialCategory
): ValveMaterialCategory[] {
  return [...activeItems]
    .filter(
      (c) => (c.parentId ?? null) === (row.parentId ?? null) && c.level === row.level
    )
    .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, 'ko'));
}

function nextSortOrder(activeItems: ValveMaterialCategory[], parentId: string | null): number {
  const parent = parentId ? activeItems.find((c) => c.id === parentId) : undefined;
  const level = parent ? parent.level + 1 : 1;
  const siblings = activeItems.filter(
    (c) => (c.parentId ?? null) === parentId && c.level === level
  );
  if (siblings.length === 0) return 0;
  return Math.max(...siblings.map((s) => s.sortOrder)) + 10;
}

function pathColumnLabels(
  items: ValveMaterialCategory[],
  row: ValveMaterialCategory
): [string, string, string, string] {
  const cols: [string, string, string, string] = ['', '', '', ''];
  const chain: ValveMaterialCategory[] = [];
  let current: ValveMaterialCategory | undefined = row;
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.unshift(current);
    current = current.parentId ? items.find((c) => c.id === current!.parentId) : undefined;
  }
  for (const node of chain) {
    if (node.level >= 1 && node.level <= 4) {
      cols[node.level - 1] = node.label;
    }
  }
  return cols;
}

function hasActiveChildren(activeItems: ValveMaterialCategory[], id: string): boolean {
  return activeItems.some((c) => c.parentId === id);
}

function collectActiveDescendants(list: ValveMaterialCategory[], id: string): string[] {
  const children = list.filter((c) => c.active && c.parentId === id);
  return children.flatMap((c) => [c.id, ...collectActiveDescendants(list, c.id)]);
}

function ancestorChain(items: ValveMaterialCategory[], row: ValveMaterialCategory): ValveMaterialCategory[] {
  const chain: ValveMaterialCategory[] = [];
  let current: ValveMaterialCategory | undefined = row;
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.unshift(current);
    current = current.parentId ? items.find((c) => c.id === current!.parentId) : undefined;
  }
  return chain;
}

function compareForDisplay(items: ValveMaterialCategory[], a: ValveMaterialCategory, b: ValveMaterialCategory): number {
  const chainA = ancestorChain(items, a);
  const chainB = ancestorChain(items, b);
  const depth = Math.max(chainA.length, chainB.length);
  for (let i = 0; i < depth; i += 1) {
    const nodeA = chainA[i];
    const nodeB = chainB[i];
    if (!nodeA && nodeB) return -1;
    if (nodeA && !nodeB) return 1;
    if (!nodeA || !nodeB) break;
    if (nodeA.id !== nodeB.id) {
      return (
        nodeA.sortOrder - nodeB.sortOrder || nodeA.label.localeCompare(nodeB.label, 'ko') || nodeA.level - nodeB.level
      );
    }
  }
  return a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, 'ko') || a.level - b.level;
}

function idsFromRow(items: ValveMaterialCategory[], row: ValveMaterialCategory) {
  const chain: ValveMaterialCategory[] = [];
  let current: ValveMaterialCategory | undefined = row;
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.unshift(current);
    current = current.parentId ? items.find((c) => c.id === current!.parentId) : undefined;
  }
  const idAt = (level: number) => chain.find((c) => c.level === level)?.id ?? '';
  return {
    primaryCategoryId: idAt(1),
    secondaryCategoryId: idAt(2),
    tertiaryCategoryId: idAt(3),
    quaternaryCategoryId: idAt(4),
  };
}

export default function AdminValveCategoriesPage() {
  const [items, setItems] = useState<ValveMaterialCategory[]>([]);
  const [ready, setReady] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [primaryCategories, setPrimaryCategories] = useState<ValveMaterialCategory[]>([]);
  const [secondaryCategories, setSecondaryCategories] = useState<ValveMaterialCategory[]>([]);
  const [tertiaryCategories, setTertiaryCategories] = useState<ValveMaterialCategory[]>([]);
  const [quaternaryCategories, setQuaternaryCategories] = useState<ValveMaterialCategory[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [listError, setListError] = useState('');
  const [listActionError, setListActionError] = useState('');
  const [listActionSuccess, setListActionSuccess] = useState('');

  const clearListActionFeedback = () => {
    setListActionError('');
    setListActionSuccess('');
  };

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
        const data = await readResponseJsonSafe<{ items?: ValveMaterialCategory[]; message?: string }>(res);
        if (cancelled) return;
        if (res.ok && Array.isArray(data?.items)) {
          setItems(data.items);
          setListError('');
        } else if (!res.ok) {
          setListError(data?.message || '목록을 불러오지 못했습니다.');
        }
      } catch (e) {
        console.error(e);
        if (!cancelled) setListError('목록을 불러오지 못했습니다.');
      } finally {
        if (!cancelled) setReady(true);
      }

      if (cancelled) return;
      unsubAll = subscribeAllValveMaterialCategories(
        (list) => {
          setItems(list);
          setReady(true);
          setListError('');
        },
        () => setReady(true)
      );
    })();

    return () => {
      cancelled = true;
      unsubPrimary();
      unsubAll();
    };
  }, []);

  useEffect(() => {
    if (!form.primaryCategoryId) {
      setSecondaryCategories([]);
      return () => {};
    }
    return subscribeValveMaterialChildCategories(form.primaryCategoryId, setSecondaryCategories);
  }, [form.primaryCategoryId]);

  useEffect(() => {
    if (!form.secondaryCategoryId) {
      setTertiaryCategories([]);
      return () => {};
    }
    return subscribeValveMaterialChildCategories(form.secondaryCategoryId, setTertiaryCategories);
  }, [form.secondaryCategoryId]);

  useEffect(() => {
    if (!form.tertiaryCategoryId) {
      setQuaternaryCategories([]);
      return () => {};
    }
    return subscribeValveMaterialChildCategories(form.tertiaryCategoryId, setQuaternaryCategories);
  }, [form.tertiaryCategoryId]);

  const primarySkipsSecondary = useMemo(() => {
    if (!form.primaryCategoryId) return false;
    const label = primaryCategories.find((c) => c.id === form.primaryCategoryId)?.label ?? '';
    return valveMaterialPrimarySkipsSecondary(label);
  }, [form.primaryCategoryId, primaryCategories]);

  const activeItems = useMemo(() => items.filter((c) => c.active), [items]);

  const sortedList = useMemo(() => {
    const leaves = activeItems.filter((row) => !hasActiveChildren(activeItems, row.id));
    return leaves.sort((a, b) => compareForDisplay(items, a, b));
  }, [activeItems, items]);

  const listAnchorId =
    form.quaternaryCategoryId ||
    form.tertiaryCategoryId ||
    form.secondaryCategoryId ||
    form.primaryCategoryId ||
    '';

  const displayedList = useMemo(() => {
    if (!listAnchorId) return sortedList;
    const anchor = items.find((c) => c.id === listAnchorId);
    if (!anchor) return sortedList;
    let filtered: ValveMaterialCategory[];
    if (anchor.level === 4) {
      filtered = activeItems.filter((r) => r.id === listAnchorId);
    } else {
      const childLevel = anchor.level + 1;
      filtered = activeItems.filter(
        (r) => r.level === childLevel && r.parentId === listAnchorId
      );
    }
    return filtered.sort((a, b) => compareForDisplay(items, a, b));
  }, [sortedList, listAnchorId, items, activeItems]);

  const listFilterActive = Boolean(listAnchorId);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const sortableIds = useMemo(() => displayedList.map((r) => r.id), [displayedList]);

  const authHeaders = async () => ({
    'Content-Type': 'application/json',
    ...(await getAdminApiAuthHeader()),
  });

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setError('');
  };

  const startEdit = (row: ValveMaterialCategory) => {
    setEditingId(row.id);
    setForm({
      ...idsFromRow(items, row),
      label: row.label,
    });
    setError('');
    setSuccess('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePrimaryChange = (id: string) => {
    setEditingId(null);
    setForm((prev) => ({
      ...prev,
      primaryCategoryId: id,
      secondaryCategoryId: '',
      tertiaryCategoryId: '',
      quaternaryCategoryId: '',
      label: '',
    }));
  };

  const handleSecondaryChange = (id: string) => {
    setEditingId(null);
    setForm((prev) => ({
      ...prev,
      secondaryCategoryId: id,
      tertiaryCategoryId: '',
      quaternaryCategoryId: '',
      label: '',
    }));
  };

  const handleTertiaryChange = (id: string) => {
    setEditingId(null);
    setForm((prev) => ({
      ...prev,
      tertiaryCategoryId: id,
      quaternaryCategoryId: '',
      label: '',
    }));
  };

  const runSeed = async () => {
    setSeeding(true);
    setError('');
    setSuccess('');
    try {
      await ensureFirebaseAuthForAdmin();
      const res = await fetch('/api/admin/valve/material-categories/seed', {
        method: 'POST',
        headers: await authHeaders(),
      });
      const data = await readResponseJsonSafe<{ message?: string }>(res);
      if (!res.ok) {
        setError(data?.message || '처리에 실패했습니다.');
        return;
      }
      setSuccess(data?.message || '기본 카테고리를 등록했습니다.');
    } catch (e) {
      console.error(e);
      setError('처리에 실패했습니다.');
    } finally {
      setSeeding(false);
    }
  };

  const parentIdForCreate = () =>
    form.tertiaryCategoryId || form.secondaryCategoryId || form.primaryCategoryId || null;

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    const name = form.label.trim();
    if (!name) {
      setError('이름을 입력해 주세요.');
      return;
    }

    setSaving(true);
    try {
      await ensureFirebaseAuthForAdmin();
      if (editingId) {
        const res = await fetch('/api/admin/valve/material-categories', {
          method: 'PATCH',
          headers: await authHeaders(),
          body: JSON.stringify({ id: editingId, label: name }),
        });
        const data = await readResponseJsonSafe<{ message?: string }>(res);
        if (!res.ok) {
          setError(data?.message || '수정에 실패했습니다.');
          return;
        }
        setSuccess('수정했습니다.');
        resetForm();
      } else {
        if (form.quaternaryCategoryId) {
          setError('4차까지 선택된 상태에서는 하위를 추가할 수 없습니다. 목록에서 수정해 주세요.');
          return;
        }
        const parentId = parentIdForCreate();
        const res = await fetch('/api/admin/valve/material-categories', {
          method: 'POST',
          headers: await authHeaders(),
          body: JSON.stringify({
            label: name,
            parentId,
            sortOrder: nextSortOrder(activeItems, parentId),
          }),
        });
        const data = await readResponseJsonSafe<{ message?: string }>(res);
        if (!res.ok) {
          setError(data?.message || '등록에 실패했습니다.');
          return;
        }
        setSuccess('등록했습니다.');
        setForm((prev) => ({ ...prev, label: '' }));
      }
    } catch (err) {
      console.error(err);
      setError('처리에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const persistSiblingOrder = useCallback(
    async (siblings: ValveMaterialCategory[]) => {
      setSaving(true);
      clearListActionFeedback();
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
          const data = await readResponseJsonSafe<{ message?: string }>(res);
          if (!res.ok) {
            setListActionError(data?.message || '순서 저장에 실패했습니다.');
            return;
          }
        }
        setListActionSuccess('표시 순서를 저장했습니다. 입출고 등록 목록에 반영됩니다.');
      } catch (e) {
        console.error(e);
        setListActionError('순서 저장에 실패했습니다.');
      } finally {
        setSaving(false);
      }
    },
    []
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const activeRow = items.find((c) => c.id === String(active.id));
      const overRow = items.find((c) => c.id === String(over.id));
      if (!activeRow || !overRow) return;
      if (
        (activeRow.parentId ?? null) !== (overRow.parentId ?? null) ||
        activeRow.level !== overRow.level
      ) {
        setListActionSuccess('');
        setListActionError('같은 상위·같은 단계 항목끼리만 순서를 바꿀 수 있습니다.');
        return;
      }
      const siblings = siblingsOf(activeItems, activeRow);
      const oldIndex = siblings.findIndex((s) => s.id === activeRow.id);
      const newIndex = siblings.findIndex((s) => s.id === overRow.id);
      if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return;
      const reordered = arrayMove(siblings, oldIndex, newIndex);
      requestAnimationFrame(() => {
        void persistSiblingOrder(reordered);
      });
    },
    [activeItems, items, persistSiblingOrder]
  );

  const handleDelete = async (row: ValveMaterialCategory) => {
    const descendantCount = collectActiveDescendants(activeItems, row.id).length;
    if (descendantCount > 0) {
      setListActionSuccess('');
      setListActionError(
        `「${row.label}」 아래에 카테고리가 ${descendantCount}건 있습니다. 이 항목만 지우면 하위가 남아 구조가 깨지므로, 하위(맨 아래 단계부터)를 먼저 삭제해 주세요.`
      );
      return;
    }
    if (!window.confirm(`「${row.label}」을(를) 목록에서 삭제할까요?`)) return;

    clearListActionFeedback();
    try {
      await ensureFirebaseAuthForAdmin();
      const headers = await authHeaders();
      const res = await fetch('/api/admin/valve/material-categories', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ id: row.id, active: false }),
      });
      const data = await readResponseJsonSafe<{ message?: string }>(res);
      if (!res.ok) {
        setListActionError(data?.message || '삭제에 실패했습니다.');
        return;
      }
      if (editingId === row.id) resetForm();
      setListActionSuccess('삭제했습니다.');
    } catch (e) {
      console.error(e);
      setListActionError('삭제에 실패했습니다.');
    }
  };

  return (
    <div className="p-4 sm:p-8">
      <div className="mb-6">
        <h1 className="text-xl sm:text-2xl font-bold text-gray-900">자재 카테고리 관리</h1>
        <p className="mt-1 text-sm text-gray-600">
          자재 입출고 등록 화면에서 사용하는 카테고리를 설정하는 페이지입니다.
        </p>
      </div>

      {ready && primaryCategories.length === 0 && (
        <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-medium">DB에 카테고리가 없습니다.</p>
          <div className="mt-3">
            <Button type="button" size="sm" disabled={seeding} onClick={() => void runSeed()}>
              {seeding ? '등록 중…' : '기본 카테고리 DB 등록'}
            </Button>
          </div>
        </div>
      )}

      <div className="mb-8 bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-1">{editingId ? '카테고리 수정' : '카테고리 등록'}</h2>
        <p className="text-sm text-gray-600 mb-4">
          {editingId
            ? '이름을 바꿉니다. 상위 단계는 목록의 경로와 동일합니다.'
            : '1차를 비우고 이름을 넣으면 1차가 추가됩니다. 상위만 고르면 그 아래 단계가 추가됩니다.'}
        </p>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 items-end">
            <div>
              <label htmlFor="cat-primary" className="block text-sm font-medium text-gray-700 mb-1">
                1차 카테고리
              </label>
              <select
                id="cat-primary"
                value={form.primaryCategoryId}
                onChange={(e) => handlePrimaryChange(e.target.value)}
                className={valveMaterialSelectClassName}
                disabled={Boolean(editingId) || !ready || primaryCategories.length === 0}
              >
                <option value="">{primaryCategories.length === 0 ? '카테고리 DB 등록 필요' : '선택'}</option>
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
                  <label htmlFor="cat-secondary" className="block text-sm font-medium text-gray-700 mb-1">
                    2차 카테고리
                  </label>
                  <select
                    id="cat-secondary"
                    value={form.secondaryCategoryId}
                    onChange={(e) => handleSecondaryChange(e.target.value)}
                    className={valveMaterialSelectClassName}
                    disabled={Boolean(editingId) || !form.primaryCategoryId}
                  >
                    <option value="">
                      {!form.primaryCategoryId
                        ? '1차 카테고리를 먼저 선택하세요'
                        : secondaryCategories.length === 0
                          ? '2차 없음 — 이름 입력 시 추가'
                          : '선택'}
                    </option>
                    {secondaryCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="cat-tertiary" className="block text-sm font-medium text-gray-700 mb-1">
                    3차 카테고리
                  </label>
                  <select
                    id="cat-tertiary"
                    value={form.tertiaryCategoryId}
                    onChange={(e) => handleTertiaryChange(e.target.value)}
                    className={valveMaterialSelectClassName}
                    disabled={Boolean(editingId) || !form.secondaryCategoryId}
                  >
                    <option value="">
                      {!form.secondaryCategoryId
                        ? '2차 카테고리를 먼저 선택하세요'
                        : tertiaryCategories.length === 0
                          ? '3차 없음 — 이름 입력 시 추가'
                          : '선택'}
                    </option>
                    {tertiaryCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="cat-quaternary" className="block text-sm font-medium text-gray-700 mb-1">
                    4차 카테고리
                  </label>
                  <select
                    id="cat-quaternary"
                    value={form.quaternaryCategoryId}
                    onChange={(e) => {
                      setEditingId(null);
                      setForm((prev) => ({
                        ...prev,
                        quaternaryCategoryId: e.target.value,
                        label: '',
                      }));
                    }}
                    className={valveMaterialSelectClassName}
                    disabled={Boolean(editingId) || !form.tertiaryCategoryId}
                  >
                    <option value="">
                      {!form.tertiaryCategoryId
                        ? '3차 카테고리를 먼저 선택하세요'
                        : quaternaryCategories.length === 0
                          ? '4차 없음 — 이름 입력 시 추가'
                          : '선택'}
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

            <Input
              label={editingId ? '이름' : '추가할 이름'}
              value={form.label}
              onChange={(e) => setForm((prev) => ({ ...prev, label: e.target.value }))}
              required
            />

            <div className="flex flex-wrap justify-end gap-2 pb-0.5">
              <Button type="submit" disabled={saving}>
                {saving ? '저장 중…' : editingId ? '저장' : '등록'}
              </Button>
              <Button type="button" variant="secondary" disabled={saving} onClick={resetForm}>
                초기화
              </Button>
            </div>
          </div>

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
        </form>
      </div>

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-gray-200">
          <h2 className="text-lg font-semibold text-gray-900">카테고리 목록 (1~4차)</h2>
          {ready && !listError && (
            <p className="mt-1 text-xs text-gray-600">
              {listFilterActive ? (
                <>
                  {(() => {
                    const anchor = items.find((c) => c.id === listAnchorId);
                    const lvl = anchor ? anchor.level + 1 : 0;
                    const lvlLabel = lvl >= 1 && lvl <= 4 ? `${lvl}차` : '하위';
                    return (
                      <>
                        선택 경로의 <span className="font-medium">{lvlLabel}</span>{' '}
                        <span className="font-medium tabular-nums">{displayedList.length}</span>건
                      </>
                    );
                  })()}
                </>
              ) : (
                <>
                  말단 <span className="font-medium tabular-nums">{sortedList.length}</span>건 (하위 있는 상위는
                  표시 안 함) · 등록 전체{' '}
                  <span className="font-medium tabular-nums">{activeItems.length}</span>건
                </>
              )}
              {' · '}⠿ 드래그로 같은 상위·같은 단계끼리 순서 변경
            </p>
          )}
          {listError && (
            <p className="mt-2 text-sm text-red-600" role="alert">
              {listError}
            </p>
          )}
        </div>

        {!ready ? (
          <div className="p-8 text-center text-gray-600">목록을 불러오는 중…</div>
        ) : displayedList.length === 0 ? (
          <div className="p-8 text-center text-gray-500">
            {listFilterActive
              ? '선택한 경로의 해당 단계 카테고리가 없습니다.'
              : '말단 카테고리가 없습니다. 상단에서 경로를 선택하면 그 단계 항목이 표시됩니다.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <table className="min-w-full divide-y divide-gray-200 text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-2 py-3 w-10" aria-label="순서" />
                    <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">No.</th>
                    <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">1차</th>
                    <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">2차</th>
                    <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">3차</th>
                    <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">4차</th>
                    <th className="px-4 py-3 text-right font-medium text-gray-700 whitespace-nowrap">관리</th>
                  </tr>
                </thead>
                <SortableContext items={sortableIds} strategy={verticalListSortingStrategy}>
                  <tbody className="divide-y divide-gray-100">
                    {displayedList.map((row, index) => {
                      const [c1, c2, c3, c4] = pathColumnLabels(items, row);
                      const rowHasChildren = hasActiveChildren(activeItems, row.id);
                      return (
                        <ValveMaterialCategorySortableRow key={row.id} id={row.id}>
                          {(dragHandle) => (
                            <>
                              <td className="px-2 py-3 text-center align-middle">{dragHandle}</td>
                              <td className="px-4 py-3 text-gray-900 tabular-nums">{index + 1}</td>
                              <td className="px-4 py-3 text-gray-900 whitespace-nowrap">{c1}</td>
                              <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{c2}</td>
                              <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{c3}</td>
                              <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{c4}</td>
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <div className="inline-flex gap-2">
                                  <Button type="button" variant="outline" size="sm" onClick={() => startEdit(row)}>
                                    수정
                                  </Button>
                                  {!rowHasChildren && (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => void handleDelete(row)}
                                    >
                                      삭제
                                    </Button>
                                  )}
                                </div>
                              </td>
                            </>
                          )}
                        </ValveMaterialCategorySortableRow>
                      );
                    })}
                  </tbody>
                </SortableContext>
              </table>
            </DndContext>
          </div>
        )}
      </div>

      {(listActionError || listActionSuccess) && (
        <div
          className="fixed inset-x-0 bottom-4 z-50 flex justify-center px-4 pointer-events-none"
          role={listActionError ? 'alert' : 'status'}
        >
          <div
            className={`pointer-events-auto flex w-full max-w-2xl items-start gap-3 rounded-lg border px-4 py-3 text-sm shadow-lg ${
              listActionError
                ? 'border-red-200 bg-red-50 text-red-900'
                : 'border-green-200 bg-green-50 text-green-900'
            }`}
          >
            <p className="flex-1 leading-relaxed">{listActionError || listActionSuccess}</p>
            <button
              type="button"
              className="shrink-0 rounded p-1 text-gray-500 hover:bg-black/5 hover:text-gray-800"
              aria-label="알림 닫기"
              onClick={clearListActionFeedback}
            >
              <span aria-hidden className="text-lg leading-none">
                ×
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}