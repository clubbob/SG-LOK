'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { ValveMaterialStockPanel } from '@/components/valve/ValveMaterialStockPanel';

export default function AdminValveStockPage() {
  const refreshRef = useRef<(() => Promise<void>) | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshReady, setRefreshReady] = useState(false);

  return (
    <div className="p-4 sm:p-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900">자재 재고 현황</h1>
          <p className="mt-1 text-sm text-gray-600">
            누적 입·출고 및 조립 계획 등록을 반영한{' '}
            <span className="font-medium text-gray-800">현재 시점</span> 재고입니다.
          </p>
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
      <ValveMaterialStockPanel
        forAdmin
        onBindRefresh={(fn) => {
          refreshRef.current = fn;
          setRefreshReady(true);
        }}
        onRefreshingChange={setRefreshing}
      />
    </div>
  );
}