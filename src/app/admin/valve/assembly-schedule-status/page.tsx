'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { ValveAssemblyScheduleStatusPanel } from '@/components/valve/ValveAssemblyScheduleStatusPanel';

export default function AdminValveAssemblyScheduleStatusPage() {
  const refreshRef = useRef<(() => Promise<void>) | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshReady, setRefreshReady] = useState(false);

  return (
    <div className="p-4 sm:p-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900">조립 일정 현황</h1>
          <p className="mt-1 text-sm text-gray-600">1차 Valve별 등록된 조립 일정을 조회합니다.</p>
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