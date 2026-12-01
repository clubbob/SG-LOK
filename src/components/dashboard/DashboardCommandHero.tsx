'use client';

import Link from 'next/link';
import { DashboardRingGauge } from './DashboardRingGauge';
import { DashboardStatusStackBar } from './DashboardStatusStackBar';
import type { DashboardAttentionItem } from './DashboardAttentionStrip';

type ProductionStats = { totalRequests: number; pendingReview: number; inProgress: number; completed: number };
type ValveStats = {
  stockItems: number;
  stockShortage: number;
  assemblyPlans: number;
  assemblyWithRemaining: number;
};

type DashboardCommandHeroProps = {
  userName?: string;
  subtitle?: string;
  attentionItems: DashboardAttentionItem[];
  productionStats: ProductionStats;
  valveStats: ValveStats;
  quickLinks: Array<{ label: string; href: string }>;
};

export function DashboardCommandHero({
  userName,
  subtitle,
  attentionItems,
  productionStats,
  valveStats,
  quickLinks,
}: DashboardCommandHeroProps) {
  const visibleAttention = attentionItems.filter((i) => i.value > 0);
  const attentionCount = visibleAttention.length;
  const firstAttentionHref = visibleAttention[0]?.href;
  const stockOk = Math.max(0, valveStats.stockItems - valveStats.stockShortage);
  const assemblyDone = Math.max(0, valveStats.assemblyPlans - valveStats.assemblyWithRemaining);

  return (
    <header className="mb-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 mb-6">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-sky-400/90 mb-1">Operations</p>
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            {userName ? `${userName}님의 ` : ''}현황 보드
          </h2>
          {subtitle ? <p className="text-sm text-slate-400 mt-1 max-w-xl">{subtitle}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {quickLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-xs px-3 py-1.5 rounded-full border border-sky-500/40 bg-sky-500/10 text-sky-200 hover:bg-sky-500/25 hover:border-sky-400/60 transition-colors"
            >
              {link.label}
            </Link>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <DashboardRingGauge
          label="생산 완료율"
          value={productionStats.completed}
          max={productionStats.totalRequests || productionStats.completed || 1}
          href="/production/list?status=completed"
          tone="sky"
        />
        <DashboardRingGauge
          label="재고 양호"
          value={stockOk}
          max={valveStats.stockItems || stockOk || 1}
          href="/valve/stock"
          tone="emerald"
        />
        <DashboardRingGauge
          label="조립 마감"
          value={assemblyDone}
          max={valveStats.assemblyPlans || assemblyDone || 1}
          href="/valve/assembly-schedule-status"
          tone="violet"
        />
        <DashboardRingGauge
          label="확인 필요"
          value={attentionCount}
          max={Math.max(attentionCount, 6)}
          suffix="건"
          tone="amber"
          href={firstAttentionHref}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <DashboardStatusStackBar
          title="생산 요청 상태"
          segments={[
            { label: '승인 대기', value: productionStats.pendingReview, color: '#fbbf24' },
            { label: '진행중', value: productionStats.inProgress, color: '#38bdf8' },
            { label: '완료', value: productionStats.completed, color: '#34d399' },
          ]}
        />
        <DashboardStatusStackBar
          title="밸브 재고·조립"
          segments={[
            { label: '재고 부족', value: valveStats.stockShortage, color: '#f87171' },
            { label: '잔여 계획', value: valveStats.assemblyWithRemaining, color: '#a78bfa' },
            {
              label: '재고 품목',
              value: Math.max(0, valveStats.stockItems - valveStats.stockShortage),
              color: '#22d3ee',
            },
          ]}
        />
      </div>
    </header>
  );
}