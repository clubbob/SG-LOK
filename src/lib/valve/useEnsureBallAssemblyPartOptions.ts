'use client';

import { useEffect, useRef } from 'react';
import type { ValveMaterialCategory } from '@/lib/valve/valveMaterialCategory';
import { ballAssemblyOptionsMissing } from '@/lib/valve/valveAssemblySpec';
import { ensureFirebaseAuthForAdmin } from '@/lib/ensureFirebaseAuthForAdmin';
import { ensureValveMaterialCategorySeedMerge } from '@/lib/valve/valveMaterialCategoryEnsureClient';

/** 볼 3차(04·06…) 없으면 시드 merge 1회 시도 — Firestore 구독이 갱신되면 목록 표시 */
export function useEnsureBallAssemblyPartOptions(
  primaryCategoryId: string,
  primaryLabel: string,
  allCategories: ValveMaterialCategory[],
  primarySkipsSecondary: boolean
): void {
  const mergingRef = useRef(false);
  const doneForPrimaryRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (primarySkipsSecondary || !primaryCategoryId) return;
    if (!ballAssemblyOptionsMissing(allCategories, primaryCategoryId, primaryLabel)) return;
    if (doneForPrimaryRef.current.has(primaryCategoryId) || mergingRef.current) return;

    mergingRef.current = true;
    void ensureFirebaseAuthForAdmin()
      .then(() => ensureValveMaterialCategorySeedMerge())
      .then((ok) => {
        if (ok) doneForPrimaryRef.current.add(primaryCategoryId);
      })
      .finally(() => {
        mergingRef.current = false;
      });
  }, [allCategories, primaryCategoryId, primaryLabel, primarySkipsSecondary]);
}