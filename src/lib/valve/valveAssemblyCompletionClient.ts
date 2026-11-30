import { auth } from '@/lib/firebase';
import type { ValveAssemblyCompletion } from '@/lib/valve/valveAssemblyCompletion';

export async function fetchAllValveAssemblyCompletions(): Promise<ValveAssemblyCompletion[]> {
  const user = auth.currentUser;
  if (!user) return [];

  const idToken = await user.getIdToken();
  const res = await fetch('/api/valve/assembly-completions', {
    headers: { Authorization: `Bearer ${idToken}` },
    cache: 'no-store',
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(data.message || '조립 완료 목록을 불러오지 못했습니다.');
  }

  const data = (await res.json()) as { items?: ValveAssemblyCompletion[] };
  return Array.isArray(data.items) ? data.items : [];
}