'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Header, Footer } from '@/components/layout';
import { Button } from '@/components/ui';
import { ValveAssemblyScheduleStatusPanel } from '@/components/valve/ValveAssemblyScheduleStatusPanel';
import { useAuth } from '@/hooks/useAuth';

export default function ValveAssemblyScheduleStatusPage() {
  const { isAuthenticated, loading } = useAuth();
  const router = useRouter();
  const refreshRef = useRef<(() => Promise<void>) | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshReady, setRefreshReady] = useState(false);

  useEffect(() => {
    if (!loading && !isAuthenticated) {
      router.push('/login');
    }
  }, [loading, isAuthenticated, router]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="mx-auto h-12 w-12 animate-spin rounded-full border-b-2 border-blue-600" />
          <p className="mt-4 text-gray-600">로딩 중...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="flex-1 bg-gray-50">
        <div className="mx-auto w-full max-w-[min(1840px,calc(100vw-2rem))] px-4 py-6 sm:px-6 sm:py-12 lg:px-8">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">조립 계획 현황</h1>
              <p className="mt-1 text-sm text-gray-600">제품별 등록된 조립 계획 일정을 조회합니다.</p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0"
              disabled={refreshing || !refreshReady}
              onClick={() => void refreshRef.current?.()}
            >
              {refreshing ? '새로고침 중…' : '새로고침'}
            </Button>
          </div>
          <ValveAssemblyScheduleStatusPanel
            onBindRefresh={(fn) => {
              refreshRef.current = fn;
              setRefreshReady(true);
            }}
            onRefreshingChange={setRefreshing}
          />
        </div>
      </main>
      <Footer />
    </div>
  );
}