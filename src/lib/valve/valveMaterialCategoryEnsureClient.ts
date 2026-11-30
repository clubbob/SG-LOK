import { getAdminApiAuthHeader } from '@/lib/production/fetchProductionMachines';

/** DB에 볼·2차 등 시드 누락분 보충 (관리자 API) */
export async function ensureValveMaterialCategorySeedMerge(): Promise<boolean> {
  const headers = await getAdminApiAuthHeader();
  const res = await fetch('/api/admin/valve/material-categories/seed?merge=1', {
    method: 'POST',
    headers: { ...headers },
    cache: 'no-store',
  });
  return res.ok;
}