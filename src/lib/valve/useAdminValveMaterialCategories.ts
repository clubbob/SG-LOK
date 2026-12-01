'use client';

import { useEffect, useState } from 'react';
import { ensureFirebaseAuthForAdmin } from '@/lib/ensureFirebaseAuthForAdmin';
import { getAdminApiAuthHeader } from '@/lib/production/fetchProductionMachines';
import { readResponseJsonSafe } from '@/lib/utils';
import {
  subscribeAllValveMaterialCategories,
  subscribeValveMaterialPrimaryCategories,
} from '@/lib/valve/valveMaterialCategoryClient';
import type { ValveMaterialCategory } from '@/lib/valve/valveMaterialCategory';

/** 관리자 화면 — API 1회 + Firestore 구독(입출고·조립·재고 콤보와 카테고리 관리 동기화) */
export function useAdminValveMaterialCategories(
  subscriptionEpoch = 0,
  enabled = true
): {
  allCategories: ValveMaterialCategory[];
  primaryCategories: ValveMaterialCategory[];
  categoriesReady: boolean;
} {
  const [allCategories, setAllCategories] = useState<ValveMaterialCategory[]>([]);
  const [primaryCategories, setPrimaryCategories] = useState<ValveMaterialCategory[]>([]);
  const [categoriesReady, setCategoriesReady] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setCategoriesReady(false);
      return;
    }
    let unsubPrimary = () => {};
    let unsubAll = () => {};
    let cancelled = false;

    void (async () => {
      try {
        await ensureFirebaseAuthForAdmin();
      } catch (e) {
        console.error('Firebase 인증 준비 오류:', e);
        if (!cancelled) setCategoriesReady(true);
        return;
      }
      if (cancelled) return;

      try {
        const headers = await getAdminApiAuthHeader();
        const res = await fetch('/api/admin/valve/material-categories', {
          headers,
          cache: 'no-store',
        });
        const data = await readResponseJsonSafe<{ items?: ValveMaterialCategory[] }>(res);
        if (!cancelled && res.ok && Array.isArray(data?.items)) {
          setAllCategories(data.items);
        }
      } catch (e) {
        console.error('카테고리 API 조회 오류:', e);
      }

      unsubPrimary = subscribeValveMaterialPrimaryCategories(
        (items) => {
          setPrimaryCategories(items);
          setCategoriesReady(true);
        },
        () => setCategoriesReady(true)
      );
      unsubAll = subscribeAllValveMaterialCategories(
        (items) => {
          setAllCategories(items);
          setCategoriesReady(true);
        },
        () => setCategoriesReady(true)
      );
    })();

    return () => {
      cancelled = true;
      unsubPrimary();
      unsubAll();
    };
  }, [subscriptionEpoch, enabled]);

  return { allCategories, primaryCategories, categoriesReady };
}

/** 관리자 API로 카테고리 전체 목록 1회 조회 */
export async function fetchAdminValveMaterialCategories(): Promise<ValveMaterialCategory[]> {
  await ensureFirebaseAuthForAdmin();
  const headers = await getAdminApiAuthHeader();
  const res = await fetch('/api/admin/valve/material-categories', { headers, cache: 'no-store' });
  const data = await readResponseJsonSafe<{ items?: ValveMaterialCategory[] }>(res);
  if (!res.ok || !Array.isArray(data?.items)) return [];
  return data.items;
}