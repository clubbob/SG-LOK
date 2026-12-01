'use client';

import { SHOW_DEALER_MENU } from '@/lib/featureFlags';
import type { ValveDashboardStats } from '@/lib/valve/valveDashboardStats';
import { DashboardAttentionStrip, type DashboardAttentionItem } from './DashboardAttentionStrip';
import { DashboardCommandHero } from './DashboardCommandHero';
import { DashboardModuleSection } from './DashboardModuleSection';
import { DashboardShell } from './DashboardShell';

const UI = 'dark' as const;

type InquiryStats = { totalInquiries: number; pending: number; read: number; replied: number };
type ProductionStats = { totalRequests: number; pendingReview: number; inProgress: number; completed: number };
type CertificateStats = { total: number; pending: number; inProgress: number; completed: number };
type InventoryStats = { totalItems: number; inStock: number; outOfStock: number; planExists: number };
type DealerStats = { total: number; onboarding: number; selling: number; paused: number };
type SubstituteStats = { total: number };

type UserDashboardOverviewProps = {
  userName?: string;
  attentionItems: DashboardAttentionItem[];
  inquiryStats: InquiryStats;
  productionStats: ProductionStats;
  certificateStats: CertificateStats;
  inventoryStats: InventoryStats;
  valveStats: ValveDashboardStats;
  dealerStats: DealerStats;
  substituteStats: SubstituteStats;
};

export function UserDashboardOverview({
  userName,
  attentionItems,
  inquiryStats,
  productionStats,
  certificateStats,
  inventoryStats,
  valveStats,
  dealerStats,
  substituteStats,
}: UserDashboardOverviewProps) {
  return (
    <DashboardShell
      hero={
        <DashboardCommandHero
          userName={userName}
          subtitle="생산·성적서·재고·밸브 지표를 한 화면에서 요약합니다. 숫자·막대·링은 실제 데이터입니다."
          attentionItems={attentionItems}
          productionStats={productionStats}
          valveStats={valveStats}
          quickLinks={[
            { label: '생산 현황', href: '/production/list' },
            { label: '밸브 재고', href: '/valve/stock' },
            { label: '조립 계획', href: '/valve/assembly-schedule-status' },
            { label: 'UHP 재고', href: '/inventory/status' },
          ]}
        />
      }
    >
      <DashboardAttentionStrip items={attentionItems} variant={UI} />

      <DashboardModuleSection
        variant={UI}
        title="문의하기"
        mainHref="/mypage/inquiries"
        metrics={[
          { label: '전체', value: inquiryStats.totalInquiries },
          { label: '대기', value: inquiryStats.pending, href: '/mypage/inquiries?status=pending', highlight: 'warn' },
          { label: '읽음', value: inquiryStats.read, href: '/mypage/inquiries?status=read' },
          { label: '답변 완료', value: inquiryStats.replied, href: '/mypage/inquiries?status=replied' },
        ]}
      />

      <DashboardModuleSection
        variant={UI}
        title="생산관리"
        mainHref="/production/list"
        metrics={[
          { label: '요청 제품', value: productionStats.totalRequests },
          {
            label: '승인 대기',
            value: productionStats.pendingReview,
            href: '/production/list?status=pending_review',
            highlight: 'warn',
          },
          { label: '진행중', value: productionStats.inProgress, href: '/production/list?status=in_progress' },
          { label: '생산 완료', value: productionStats.completed, href: '/production/list?status=completed' },
        ]}
      />

      <DashboardModuleSection
        variant={UI}
        title="성적서관리"
        mainHref="/certificate/list"
        metrics={[
          { label: '전체', value: certificateStats.total },
          { label: '대기', value: certificateStats.pending, href: '/certificate/list?status=pending', highlight: 'warn' },
          { label: '진행중', value: certificateStats.inProgress, href: '/certificate/list?status=in_progress' },
          { label: '완료', value: certificateStats.completed, href: '/certificate/list?status=completed' },
        ]}
      />

      <DashboardModuleSection
        variant={UI}
        title="재고관리"
        mainHref="/inventory/status"
        metrics={[
          { label: '전체 품목', value: inventoryStats.totalItems },
          { label: '재고 보유', value: inventoryStats.inStock, href: '/inventory/status?stock=in' },
          {
            label: '재고 미보유',
            value: inventoryStats.outOfStock,
            href: '/inventory/status?stock=out',
            highlight: 'warn',
          },
          { label: '생산계획 있음', value: inventoryStats.planExists, href: '/inventory/status?plan=exists' },
        ]}
      />

      <DashboardModuleSection
        variant={UI}
        title="밸브관리"
        mainHref="/valve"
        mainLinkLabel="밸브 메인"
        metrics={[
          { label: '재고 품목', value: valveStats.stockItems, href: '/valve/stock' },
          { label: '재고 부족', value: valveStats.stockShortage, href: '/valve/stock', highlight: 'warn' },
          { label: '조립 계획', value: valveStats.assemblyPlans, href: '/valve/assembly-schedule-status' },
          {
            label: '잔여 계획',
            value: valveStats.assemblyWithRemaining,
            href: '/valve/assembly-schedule-status',
            highlight: 'warn',
          },
        ]}
        footnote={
          <>
            조립 완료 등록 {valveStats.completionRecords.toLocaleString()}건 · 조회·엑셀만 이용 가능(등록은 관리자)
          </>
        }
      />

      {SHOW_DEALER_MENU ? (
        <DashboardModuleSection
          variant={UI}
          title="대리점관리"
          mainHref="/dealer-customers"
          metrics={[
            { label: '전체', value: dealerStats.total },
            { label: '업체등록중', value: dealerStats.onboarding, href: '/dealer-customers?status=업체등록중' },
            { label: '판매중', value: dealerStats.selling, href: '/dealer-customers?status=판매중' },
            { label: '거래중단', value: dealerStats.paused, href: '/dealer-customers?status=거래중단중' },
          ]}
        />
      ) : null}

      <DashboardModuleSection
        variant={UI}
        title="대체품코드"
        mainHref="/substitute/list"
        metrics={[{ label: '전체 매핑', value: substituteStats.total }]}
      />
    </DashboardShell>
  );
}