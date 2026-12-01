import { collection, onSnapshot, query, where, type Unsubscribe } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import {
  VALVE_MATERIAL_CATEGORIES_COLLECTION,
  type ValveMaterialCategory,
  type ValveMaterialCategoryLevel,
} from '@/lib/valve/valveMaterialCategory';

function sortActiveCategories(items: ValveMaterialCategory[]): ValveMaterialCategory[] {
  return [...items]
    .filter((c) => c.active && c.label)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label));
}

function docToCategory(id: string, data: Record<string, unknown>): ValveMaterialCategory {
  const levelRaw = data.level;
  const level: ValveMaterialCategoryLevel =
    levelRaw === 2 || levelRaw === 3 || levelRaw === 4 ? levelRaw : 1;
  return {
    id,
    level,
    label: String(data.label ?? '').trim(),
    parentId: typeof data.parentId === 'string' && data.parentId.trim() ? data.parentId.trim() : null,
    sortOrder: typeof data.sortOrder === 'number' && Number.isFinite(data.sortOrder) ? data.sortOrder : 0,
    active: data.active !== false,
    noComposition: data.noComposition === true,
  };
}

/** 1차 목록(parentId 없음) */
export function subscribeValveMaterialPrimaryCategories(
  onData: (items: ValveMaterialCategory[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  // 단일 필드 쿼리만 사용(복합 인덱스 불필요). 정렬·active 는 클라이언트 처리
  const q = query(collection(db, VALVE_MATERIAL_CATEGORIES_COLLECTION), where('level', '==', 1));
  return onSnapshot(
    q,
    (snap) => {
      const items = sortActiveCategories(
        snap.docs.map((d) => docToCategory(d.id, d.data() as Record<string, unknown>))
      );
      onData(items);
    },
    (err) => {
      console.error('1차 카테고리 조회 오류:', err);
      onData([]);
      onError?.(err);
    }
  );
}

/** 특정 부모(1차 또는 2차)의 자식 카테고리 */
export function subscribeValveMaterialChildCategories(
  parentId: string,
  onData: (items: ValveMaterialCategory[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, VALVE_MATERIAL_CATEGORIES_COLLECTION),
    where('parentId', '==', parentId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = sortActiveCategories(
        snap.docs.map((d) => docToCategory(d.id, d.data() as Record<string, unknown>))
      );
      onData(items);
    },
    (err) => {
      console.error('하위 카테고리 조회 오류:', err);
      onData([]);
      onError?.(err);
    }
  );
}

export function subscribeAllValveMaterialCategories(
  onData: (items: ValveMaterialCategory[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const q = query(collection(db, VALVE_MATERIAL_CATEGORIES_COLLECTION));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => docToCategory(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => a.level - b.level || a.sortOrder - b.sortOrder || a.label.localeCompare(b.label));
      onData(items);
    },
    (err) => {
      console.error('카테고리 전체 조회 오류:', err);
      onError?.(err);
    }
  );
}