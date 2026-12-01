"use client";

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Header, Footer } from '@/components/layout';
import { Button } from '@/components/ui';
import { ValveMaterialStockPanel } from '@/components/valve/ValveMaterialStockPanel';
import { useAuth } from '@/hooks/useAuth';

export default function ValveStockPage() {
  const { isAuthenticated, loading } = useAuth();
  const router = useRouter();
  const refreshRef = useRef<(() => Promise<void>) | null>(null);
  const exportRef = useRef<(() => void) | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshReady, setRefreshReady] = useState(false);
  const [canExportStock, setCanExportStock] = useState(false);

  useEffect(() => {
    if (!loading && !isAuthenticated) {
      router.push('/login');
    }
  }, [loading, isAuthenticated, router]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-gray-600">로딩 중...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-1 bg-gray-50">
        <div className="mx-auto w-full max-w-[min(1840px,calc(100vw-2rem))] px-4 py-6 sm:px-6 sm:py-12 lg:px-8">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">자재 재고 현황</h1>
              <p className="mt-1 text-sm text-gray-600">
                누적 입·출고 및 조립 계획 등록을 반영한{' '}
                <span className="font-medium text-gray-800">현재 시점</span> 재고입니다.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-2 whitespace-nowrap"
                disabled={refreshing || !refreshReady || !canExportStock}
                onClick={() => exportRef.current?.()}
              >
                <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 4h16v4H4m4 4h8m-8 4h5m-1 4l-3-3h6l-3 3z"
                  />
                </svg>
                엑셀 다운로드
              </Button>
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
          </div>
          <ValveMaterialStockPanel
            onBindRefresh={(fn) => {
              refreshRef.current = fn;
              setRefreshReady(true);
            }}
            onRefreshingChange={setRefreshing}
            onBindExport={(fn) => {
              exportRef.current = fn;
            }}
            onCanExportChange={setCanExportStock}
          />
        </div>
      </main>
      <Footer />
    </div>
  );
}
