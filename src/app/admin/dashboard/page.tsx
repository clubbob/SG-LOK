"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { collection, doc, query, where, onSnapshot, getDocs, orderBy, limit } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import {
  productionRequestForListStatsFromFirestore,
  summarizeProductionRequestStats,
} from '@/lib/production/productionRequestDisplay';
import { SHOW_DEALER_MENU } from '@/lib/featureFlags';
import { computeRegisteredUserStats } from '@/lib/auth/userMembership';
import {
  VALVE_DASHBOARD_EMPTY,
  VALVE_ASSEMBLY_COMPLETIONS_COLLECTION,
  VALVE_ASSEMBLY_SCHEDULES_COLLECTION,
  VALVE_MATERIAL_STOCK_BALANCES_COLLECTION,
  parseValveDashboardSchedulesFromSnapshot,
  summarizeValveDashboardStats,
  type ValveDashboardStats,
} from '@/lib/valve/valveDashboardStats';
import type { ValveAssemblySchedule } from '@/lib/valve/valveAssemblySchedule';
import { AdminDashboardOverview, type DashboardAttentionItem } from '@/components/dashboard';

const ADMIN_SESSION_KEY = 'admin_session';

// 관리자 인증 확인 함수
const checkAdminAuth = (): boolean => {
  if (typeof window === 'undefined') return false;
  
  const sessionData = localStorage.getItem(ADMIN_SESSION_KEY);
  if (!sessionData) return false;
  
  try {
    const session = JSON.parse(sessionData);
    const now = new Date().getTime();
    
    if (now > session.expiresAt) {
      localStorage.removeItem(ADMIN_SESSION_KEY);
      return false;
    }
    
    return session.authenticated === true;
  } catch {
    return false;
  }
};

export default function AdminPage() {
  const router = useRouter();
  const [userStats, setUserStats] = useState({
    total: 0,
    pending: 0,
    approved: 0,
  });
  const [inquiryStats, setInquiryStats] = useState({
    total: 0,
    pending: 0,
    read: 0,
    replied: 0,
  });
  const [productionStats, setProductionStats] = useState({
    total: 0,
    pendingReview: 0,
    inProgress: 0,
    completed: 0,
  });
  const [certificateStats, setCertificateStats] = useState({
    total: 0,
    pending: 0,
    inProgress: 0,
    completed: 0,
  });
  const [inventoryStats, setInventoryStats] = useState({
    totalItems: 0,
    inStock: 0,
    outOfStock: 0,
    planExists: 0,
  });
  const [substituteStats, setSubstituteStats] = useState({
    total: 0,
  });
  const [dealerStats, setDealerStats] = useState({
    total: 0,
    onboarding: 0,
    selling: 0,
    paused: 0,
  });
  const [valveStats, setValveStats] = useState<ValveDashboardStats>(VALVE_DASHBOARD_EMPTY);
  const valveBalanceDocsRef = useRef<Record<string, unknown>[]>([]);
  const valveSchedulesRef = useRef<ValveAssemblySchedule[]>([]);
  const valveCompletionsCountRef = useRef(0);
  const [loading, setLoading] = useState(true);

  const refreshValveDashboardStats = () => {
    setValveStats(
      summarizeValveDashboardStats(
        valveBalanceDocsRef.current,
        valveSchedulesRef.current,
        valveCompletionsCountRef.current
      )
    );
  };

  useEffect(() => {
    // 인증 체크 먼저 수행
    const isAdmin = checkAdminAuth();
    
    if (!isAdmin) {
      // 인증되지 않으면 로그인 페이지로 즉시 리다이렉트
      window.location.href = '/admin/login';
      return;
    }

    // 초기 로딩 상태 해제
    setLoading(false);

    // 회원 통계 구독
    const usersRef = collection(db, 'users');
    const unsubscribeUsers = onSnapshot(
      usersRef,
      (snapshot) => {
        setUserStats(computeRegisteredUserStats(snapshot.docs));
      },
      (error) => {
        console.error('회원 통계 조회 오류:', error);
      }
    );

    // 문의 통계 구독
    const inquiriesRef = collection(db, 'inquiries');
    const unsubscribeInquiries = onSnapshot(
      inquiriesRef,
      (snapshot) => {
        let pendingCount = 0;
        let readCount = 0;
        let repliedCount = 0;

        snapshot.forEach((doc) => {
          const data = doc.data();
          const status = data.status || 'pending';
          if (status === 'pending') {
            pendingCount++;
          } else if (status === 'read') {
            readCount++;
          } else if (status === 'replied') {
            repliedCount++;
          }
        });

        setInquiryStats({
          total: snapshot.size,
          pending: pendingCount,
          read: readCount,
          replied: repliedCount,
        });
      },
      (error) => {
        console.error('문의 통계 조회 오류:', error);
      }
    );

    // 생산 요청 통계 구독
    const productionRequestsRef = collection(db, 'productionRequests');
    const unsubscribeProduction = onSnapshot(
      productionRequestsRef,
      (snapshot) => {
        const requests = snapshot.docs.map((doc) =>
          productionRequestForListStatsFromFirestore(doc.id, doc.data())
        );
        const stats = summarizeProductionRequestStats(requests);
        setProductionStats({
          total: stats.total,
          pendingReview: stats.pendingReview,
          inProgress: stats.inProgress,
          completed: stats.completed,
        });
      },
      (error) => {
        console.error('생산 요청 통계 조회 오류:', error);
      }
    );

    // 성적서 통계 구독
    const certificatesRef = collection(db, 'certificates');
    const unsubscribeCertificates = onSnapshot(
      certificatesRef,
      (snapshot) => {
        let pendingCount = 0;
        let inProgressCount = 0;
        let completedCount = 0;
        let totalCount = 0;

        snapshot.forEach((doc) => {
          const data = doc.data();
          
          // 생산요청 데이터 필터링
          if (data.productionReason) {
            return;
          }
          
          // 성적서 데이터인지 확인
          if (!data.certificateType && !data.requestDate) {
            return;
          }
          
          totalCount++;
          const status = data.status || 'pending';
          if (status === 'pending') {
            pendingCount++;
          } else if (status === 'in_progress') {
            inProgressCount++;
          } else if (status === 'completed') {
            completedCount++;
          }
        });

        setCertificateStats({
          total: totalCount,
          pending: pendingCount,
          inProgress: inProgressCount,
          completed: completedCount,
        });
      },
      (error) => {
        console.error('성적서 통계 조회 오류:', error);
      }
    );

    // 재고 통계 구독 (품목 기준: 재고 보유 / 미보유)
    const inventoryRef = doc(db, 'inventory', 'microWeldProducts');
    const unsubscribeInventory = onSnapshot(
      inventoryRef,
      (snapshot) => {
        const data = snapshot.data() as
          | {
              products?: Array<{
                items?: Array<{
                  currentStock?: number;
                  variants?: Array<{ currentStock?: number }>;
                  productionPlanHistory?: Array<{ plannedQuantity?: number }>;
                }>;
              }>;
              tubeButtWeldProducts?: Array<{
                items?: Array<{
                  currentStock?: number;
                  variants?: Array<{ currentStock?: number }>;
                  productionPlanHistory?: Array<{ plannedQuantity?: number }>;
                }>;
              }>;
              metalFaceSealProducts?: Array<{
                items?: Array<{
                  currentStock?: number;
                  variants?: Array<{ currentStock?: number }>;
                  productionPlanHistory?: Array<{ plannedQuantity?: number }>;
                }>;
              }>;
            }
          | undefined;

        const getItemStock = (item: {
          currentStock?: number;
          variants?: Array<{ currentStock?: number }>;
        }): number => {
          if (Array.isArray(item.variants) && item.variants.length > 0) {
            return item.variants.reduce((sum, v) => sum + (typeof v.currentStock === 'number' ? v.currentStock : 0), 0);
          }
          return typeof item.currentStock === 'number' ? item.currentStock : 0;
        };

        let totalItemsCount = 0;
        let inStockCount = 0;
        let outOfStockCount = 0;
        let planExistsCount = 0;

        const slices = [
          ...(Array.isArray(data?.products) ? data.products : []),
          ...(Array.isArray(data?.tubeButtWeldProducts) ? data.tubeButtWeldProducts : []),
          ...(Array.isArray(data?.metalFaceSealProducts) ? data.metalFaceSealProducts : []),
        ];

        slices.forEach((product) => {
          const items = Array.isArray(product.items) ? product.items : [];
          items.forEach((item) => {
            totalItemsCount += 1;
            const stock = getItemStock(item);
            if (stock > 0) {
              inStockCount += 1;
            } else {
              outOfStockCount += 1;
            }
            const plans = Array.isArray(item.productionPlanHistory) ? item.productionPlanHistory : [];
            const totalPlanned = plans.reduce(
              (sum, plan) => sum + (typeof plan.plannedQuantity === 'number' ? plan.plannedQuantity : 0),
              0
            );
            if (totalPlanned > 0) {
              planExistsCount += 1;
            }
          });
        });

        setInventoryStats({
          totalItems: totalItemsCount,
          inStock: inStockCount,
          outOfStock: outOfStockCount,
          planExists: planExistsCount,
        });
      },
      (error) => {
        console.error('재고 통계 조회 오류:', error);
      }
    );

    // 대체품코드 통계 구독
    const mappingsRef = collection(db, 'mappings');
    const unsubscribeMappings = onSnapshot(
      mappingsRef,
      (snapshot) => {
        let totalCount = 0;
        snapshot.forEach((d) => {
          const data = d.data() as { manufacturer_from?: string; manufacturer_to?: string };
          if (data.manufacturer_from === 'SWAGELOK' && data.manufacturer_to === 'SLOK') {
            totalCount += 1;
          }
        });
        setSubstituteStats({ total: totalCount });
      },
      (error) => {
        console.error('대체품코드 통계 조회 오류:', error);
      }
    );

    const unsubscribeValveBalances = onSnapshot(
      collection(db, VALVE_MATERIAL_STOCK_BALANCES_COLLECTION),
      (snapshot) => {
        valveBalanceDocsRef.current = snapshot.docs.map((d) => d.data() as Record<string, unknown>);
        refreshValveDashboardStats();
      },
      (error) => console.error('밸브 재고 통계 조회 오류:', error)
    );

    const unsubscribeValveSchedules = onSnapshot(
      query(collection(db, VALVE_ASSEMBLY_SCHEDULES_COLLECTION), where('active', '==', true)),
      (snapshot) => {
        valveSchedulesRef.current = parseValveDashboardSchedulesFromSnapshot(snapshot.docs);
        refreshValveDashboardStats();
      },
      (error) => console.error('조립 계획 통계 조회 오류:', error)
    );

    const unsubscribeValveCompletions = onSnapshot(
      collection(db, VALVE_ASSEMBLY_COMPLETIONS_COLLECTION),
      (snapshot) => {
        valveCompletionsCountRef.current = snapshot.size;
        refreshValveDashboardStats();
      },
      (error) => console.error('조립 완료 통계 조회 오류:', error)
    );

    // 대리점관리 통계 구독
    const unsubscribeDealerCustomers = SHOW_DEALER_MENU
      ? onSnapshot(
          collection(db, 'dealer_customers'),
      (snapshot) => {
        let onboardingCount = 0;
        let sellingCount = 0;
        let pausedCount = 0;

        snapshot.forEach((d) => {
          const data = d.data() as { status?: unknown };
          const status = String(data.status ?? '');
          if (status === '업체등록중') onboardingCount += 1;
          else if (status === '판매중') sellingCount += 1;
          else if (status === '거래중단중') pausedCount += 1;
        });

        setDealerStats({
          total: snapshot.size,
          onboarding: onboardingCount,
          selling: sellingCount,
          paused: pausedCount,
        });
      },
      (error) => {
        console.error('대리점관리 통계 조회 오류:', error);
      }
        )
      : () => {};

    return () => {
      unsubscribeUsers();
      unsubscribeInquiries();
      unsubscribeProduction();
      unsubscribeCertificates();
      unsubscribeInventory();
      unsubscribeMappings();
      unsubscribeDealerCustomers();
      unsubscribeValveBalances();
      unsubscribeValveSchedules();
      unsubscribeValveCompletions();
    };
  }, [router]);

  const attentionItems = useMemo((): DashboardAttentionItem[] => {
    return [
      { label: '회원 승인 대기', value: userStats.pending, href: '/admin/users' },
      { label: '문의 답변 대기', value: inquiryStats.pending, href: '/admin/inquiries' },
      {
        label: '생산 승인 대기',
        value: productionStats.pendingReview,
        href: '/admin/production?status=pending_review',
      },
      {
        label: '성적서 대기',
        value: certificateStats.pending,
        href: '/admin/certificate/list2?status=pending',
      },
      { label: '밸브 재고 부족', value: valveStats.stockShortage, href: '/admin/valve/stock' },
      {
        label: '조립 잔여 계획',
        value: valveStats.assemblyWithRemaining,
        href: '/admin/valve/assembly-schedule-status',
      },
    ];
  }, [userStats, inquiryStats, productionStats, certificateStats, valveStats]);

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

  return (
    <div className="p-4 sm:p-6 bg-slate-950 min-h-screen">
      <div className="max-w-7xl mx-auto">
        <div className="mb-5">
          <h1 className="text-2xl font-bold text-white mb-1 tracking-tight">관리자 대시보드</h1>
          <p className="text-slate-400 text-sm">시스템 전체 운영 지표 · 다크 보드는 대시보드 화면에만 적용됩니다.</p>
        </div>

        <AdminDashboardOverview
          attentionItems={attentionItems}
          userStats={userStats}
          inquiryStats={inquiryStats}
          productionStats={productionStats}
          certificateStats={certificateStats}
          inventoryStats={inventoryStats}
          valveStats={valveStats}
          dealerStats={dealerStats}
          substituteStats={substituteStats}
        />

      </div>
    </div>
  );
}

