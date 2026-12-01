'use client';

import Link from 'next/link';
import { SHOW_DEALER_MENU } from '@/lib/featureFlags';
import type { ValveDashboardStats } from '@/lib/valve/valveDashboardStats';
import { DashboardAttentionStrip, type DashboardAttentionItem } from './DashboardAttentionStrip';
import { DashboardCommandHero } from './DashboardCommandHero';
import { DashboardModuleSection } from './DashboardModuleSection';
import { DashboardShell } from './DashboardShell';

const UI = 'dark' as const;

type UserStats = { total: number; pending: number; approved: number };
type InquiryStats = { total: number; pending: number; read: number; replied: number };
type ProductionStats = { total: number; pendingReview: number; inProgress: number; completed: number };
type CertificateStats = { total: number; pending: number; inProgress: number; completed: number };
type InventoryStats = { totalItems: number; inStock: number; outOfStock: number; planExists: number };
type DealerStats = { total: number; onboarding: number; selling: number; paused: number };
type SubstituteStats = { total: number };

type AdminDashboardOverviewProps = {
  attentionItems: DashboardAttentionItem[];
  userStats: UserStats;
  inquiryStats: InquiryStats;
  productionStats: ProductionStats;
  certificateStats: CertificateStats;
  inventoryStats: InventoryStats;
  valveStats: ValveDashboardStats;
  dealerStats: DealerStats;
  substituteStats: SubstituteStats;
};

export function AdminDashboardOverview({
  attentionItems,
  userStats,
  inquiryStats,
  productionStats,
  certificateStats,
  inventoryStats,
  valveStats,
  dealerStats,
  substituteStats,
}: AdminDashboardOverviewProps) {
  const heroProduction = {
    totalRequests: productionStats.total,
    pendingReview: productionStats.pendingReview,
    inProgress: productionStats.inProgress,
    completed: productionStats.completed,
  };

  return (
    <DashboardShell
      hero={
        <DashboardCommandHero
          subtitle="회원·생산·재고·밸브 운영 지표 요약. 관리자 할 일은 상단 링·확인 필요에서 바로 이동할 수 있습니다."
          attentionItems={attentionItems}
          productionStats={heroProduction}
          valveStats={valveStats}
          quickLinks={[
            { label: '승인·생산', href: '/admin/production' },
            { label: '문의', href: '/admin/inquiries' },
            { label: '밸브', href: '/admin/valve' },
            { label: '회원', href: '/admin/users' },
          ]}
        />
      }
    >
      <DashboardAttentionStrip items={attentionItems} variant={UI} />

      <DashboardModuleSection
        variant={UI}
        title="회원관리"
        mainHref="/admin/users"
        metrics={[
          { label: '전체', value: userStats.total },
          { label: '승인 대기', value: userStats.pending, href: '/admin/users', highlight: 'warn' },
          { label: '승인 완료', value: userStats.approved, href: '/admin/users' },
        ]}
      />

      <DashboardModuleSection
        variant={UI}
        title="문의관리"
        mainHref="/admin/inquiries"
        metrics={[
          { label: '전체', value: inquiryStats.total },
          { label: '대기', value: inquiryStats.pending, href: '/admin/inquiries', highlight: 'warn' },
          { label: '읽음', value: inquiryStats.read, href: '/admin/inquiries' },
          { label: '답변 완료', value: inquiryStats.replied, href: '/admin/inquiries' },
        ]}
      />

      <DashboardModuleSection
        variant={UI}
        title="생산관리"
        mainHref="/admin/production"
        metrics={[
          { label: '요청 제품', value: productionStats.total },
          {
            label: '승인 대기',
            value: productionStats.pendingReview,
            href: '/admin/production?status=pending_review',
            highlight: 'warn',
          },
          { label: '진행중', value: productionStats.inProgress, href: '/admin/production?status=in_progress' },
          { label: '생산 완료', value: productionStats.completed, href: '/admin/production?status=completed' },
        ]}
      />

      <DashboardModuleSection
        variant={UI}
        title="성적서관리"
        mainHref="/admin/certificate/list2"
        metrics={[
          { label: '전체', value: certificateStats.total },
          {
            label: '대기',
            value: certificateStats.pending,
            href: '/admin/certificate/list2?status=pending',
            highlight: 'warn',
          },
          { label: '진행중', value: certificateStats.inProgress, href: '/admin/certificate/list2?status=in_progress' },
          { label: '완료', value: certificateStats.completed, href: '/admin/certificate/list2?status=completed' },
        ]}
      />

      <DashboardModuleSection
        variant={UI}
        title="재고관리"
        mainHref="/admin/inventory/status"
        metrics={[
          { label: '전체 품목', value: inventoryStats.totalItems },
          { label: '재고 보유', value: inventoryStats.inStock, href: '/admin/inventory/status?stock=in' },
          {
            label: '재고 미보유',
            value: inventoryStats.outOfStock,
            href: '/admin/inventory/status?stock=out',
            highlight: 'warn',
          },
          { label: '생산계획 있음', value: inventoryStats.planExists, href: '/admin/inventory/status?plan=exists' },
        ]}
      />

      <DashboardModuleSection
        variant={UI}
        title="밸브관리"
        mainHref="/admin/valve"
        mainLinkLabel="밸브 메인"
        metrics={[
          { label: '재고 품목', value: valveStats.stockItems, href: '/admin/valve/stock' },
          { label: '재고 부족', value: valveStats.stockShortage, href: '/admin/valve/stock', highlight: 'warn' },
          { label: '조립 계획', value: valveStats.assemblyPlans, href: '/admin/valve/assembly-schedule-status' },
          {
            label: '잔여 계획',
            value: valveStats.assemblyWithRemaining,
            href: '/admin/valve/assembly-schedule-status',
            highlight: 'warn',
          },
        ]}
        footnote={
          <>
            조립 완료 {valveStats.completionRecords.toLocaleString()}건 ·{' '}
            <Link href="/admin/valve/materials" className="text-sky-400 hover:underline">
              입출고 등록
            </Link>
            {' · '}
            <Link href="/admin/valve/assembly-schedule" className="text-sky-400 hover:underline">
              조립 계획 등록
            </Link>
          </>
        }
      />

      {SHOW_DEALER_MENU ? (
        <DashboardModuleSection
          variant={UI}
          title="대리점관리"
          mainHref="/admin/dealer-customers"
          metrics={[
            { label: '전체', value: dealerStats.total },
            { label: '업체등록중', value: dealerStats.onboarding, href: '/admin/dealer-customers?status=업체등록중' },
            { label: '판매중', value: dealerStats.selling, href: '/admin/dealer-customers?status=판매중' },
            { label: '거래중단', value: dealerStats.paused, href: '/admin/dealer-customers?status=거래중단중' },
          ]}
        />
      ) : null}

      <DashboardModuleSection
        variant={UI}
        title="대체품코드"
        mainHref="/admin/substitute/list"
        metrics={[{ label: '전체 매핑', value: substituteStats.total }]}
      />
    </DashboardShell>
  );
}