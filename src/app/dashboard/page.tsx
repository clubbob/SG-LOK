"use client";

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Header, Footer } from '@/components/layout';
import { useAuth } from '@/hooks/useAuth';
import { collection, query, where, getDocs, doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { MANUFACTURER } from '@/lib/substitute/constants';
import { fetchAllMappings } from '@/lib/substitute/firestoreMapping';
import {
  productionRequestForListStatsFromFirestore,
  summarizeProductionRequestStats,
} from '@/lib/production/productionRequestDisplay';
import { SHOW_DEALER_MENU } from '@/lib/featureFlags';
import {
  VALVE_DASHBOARD_EMPTY,
  VALVE_ASSEMBLY_COMPLETIONS_COLLECTION,
  VALVE_ASSEMBLY_SCHEDULES_COLLECTION,
  VALVE_MATERIAL_STOCK_BALANCES_COLLECTION,
  parseValveDashboardSchedulesFromSnapshot,
  summarizeValveDashboardStats,
  type ValveDashboardStats,
} from '@/lib/valve/valveDashboardStats';
import { UserDashboardOverview, type DashboardAttentionItem } from '@/components/dashboard';

function isPermissionDeniedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const maybe = error as { code?: string };
  return maybe.code === 'permission-denied';
}

export default function DashboardPage() {
  const { isAuthenticated, loading, userProfile } = useAuth();
  const router = useRouter();
  const [productionStats, setProductionStats] = useState({
    totalRequests: 0,
    pendingReview: 0,
    inProgress: 0,
    completed: 0,
  });
  const [inquiryStats, setInquiryStats] = useState({
    totalInquiries: 0,
    pending: 0,
    read: 0,
    replied: 0,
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
  const [loadingStats, setLoadingStats] = useState(true);
  const [showLoginPopup, setShowLoginPopup] = useState(false);

  // 인증 확인 및 리다이렉트
  useEffect(() => {
    if (!loading && !isAuthenticated) {
      router.push('/login');
    }
  }, [loading, isAuthenticated, router]);

  // 로그인 팝업 표시 확인
  useEffect(() => {
    if (typeof window !== 'undefined' && !loading && isAuthenticated) {
      const showPopup = localStorage.getItem('show_login_popup');
      if (showPopup === 'true') {
        setShowLoginPopup(true);
        localStorage.removeItem('show_login_popup');
      }
    }
  }, [loading, isAuthenticated]);

  // 통계 및 최근 요청 불러오기
  useEffect(() => {
    if (isAuthenticated && userProfile) {
      loadDashboardData();
    }
  }, [isAuthenticated, userProfile]);

  const loadDashboardData = async () => {
    if (!userProfile) return;

    try {
      setLoadingStats(true);
      
      // 생산요청 통계 (본인 등록 건만)
      const requestsRef = collection(db, 'productionRequests');
      const requestsQuery = query(requestsRef, where('userId', '==', userProfile.id));
      const requestsSnapshot = await getDocs(requestsQuery);
      
      const requests = requestsSnapshot.docs.map((doc) =>
        productionRequestForListStatsFromFirestore(doc.id, doc.data())
      );
      const stats = summarizeProductionRequestStats(requests);

      setProductionStats({
        totalRequests: stats.total,
        pendingReview: stats.pendingReview,
        inProgress: stats.inProgress,
        completed: stats.completed,
      });

      // 문의하기 통계
      const inquiriesRef = collection(db, 'inquiries');
      const myInquiriesQuery = query(
        inquiriesRef,
        where('userId', '==', userProfile.id)
      );
      const inquiriesSnapshot = await getDocs(myInquiriesQuery);
      
      let pendingInquiryCount = 0;
      let readInquiryCount = 0;
      let repliedInquiryCount = 0;

      inquiriesSnapshot.forEach((doc) => {
        const data = doc.data();
        const status = data.status || 'pending';
        
        if (status === 'pending') {
          pendingInquiryCount++;
        } else if (status === 'read') {
          readInquiryCount++;
        } else if (status === 'replied') {
          repliedInquiryCount++;
        }
      });

      setInquiryStats({
        totalInquiries: inquiriesSnapshot.size,
        pending: pendingInquiryCount,
        read: readInquiryCount,
        replied: repliedInquiryCount,
      });

      // 성적서 통계 (본인 요청 건만)
      const certificatesRef = collection(db, 'certificates');
      const certificatesSnapshot = await getDocs(
        query(certificatesRef, where('userId', '==', userProfile.id))
      );
      
      let pendingCertCount = 0;
      let inProgressCertCount = 0;
      let completedCertCount = 0;
      let totalCertCount = 0;

      certificatesSnapshot.forEach((doc) => {
        const data = doc.data();
        
        // productionRequests 데이터가 certificates 컬렉션에 섞여 들어간 경우가 있어 방어
        if (data.productionReason) return;
        
        totalCertCount++;
        const status = data.status || 'pending';
        if (status === 'pending') {
          pendingCertCount++;
        } else if (status === 'in_progress') {
          inProgressCertCount++;
        } else if (status === 'completed') {
          completedCertCount++;
        }
      });

      setCertificateStats({
        total: totalCertCount,
        pending: pendingCertCount,
        inProgress: inProgressCertCount,
        completed: completedCertCount,
      });

      // 재고 통계 (관리자 대시보드와 동일: UHP 품목 기준)
      const inventorySnap = await getDoc(doc(db, 'inventory', 'microWeldProducts'));
      if (!inventorySnap.exists()) {
        setInventoryStats({
          totalItems: 0,
          inStock: 0,
          outOfStock: 0,
          planExists: 0,
        });
      } else {
        const invData = inventorySnap.data() as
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
            return item.variants.reduce(
              (sum, v) => sum + (typeof v.currentStock === 'number' ? v.currentStock : 0),
              0
            );
          }
          return typeof item.currentStock === 'number' ? item.currentStock : 0;
        };

        let totalItemsCount = 0;
        let inStockCount = 0;
        let outOfStockCount = 0;
        let planExistsCount = 0;

        const slices = [
          ...(Array.isArray(invData?.products) ? invData!.products! : []),
          ...(Array.isArray(invData?.tubeButtWeldProducts) ? invData!.tubeButtWeldProducts! : []),
          ...(Array.isArray(invData?.metalFaceSealProducts) ? invData!.metalFaceSealProducts! : []),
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
      }

      // 밸브관리 통계
      try {
        const [balancesSnap, schedulesSnap, completionsSnap] = await Promise.all([
          getDocs(collection(db, VALVE_MATERIAL_STOCK_BALANCES_COLLECTION)),
          getDocs(query(collection(db, VALVE_ASSEMBLY_SCHEDULES_COLLECTION), where('active', '==', true))),
          getDocs(collection(db, VALVE_ASSEMBLY_COMPLETIONS_COLLECTION)),
        ]);
        const balanceData = balancesSnap.docs.map((d) => d.data() as Record<string, unknown>);
        const schedules = parseValveDashboardSchedulesFromSnapshot(schedulesSnap.docs);
        setValveStats(
          summarizeValveDashboardStats(balanceData, schedules, completionsSnap.size)
        );
      } catch (e) {
        if (!isPermissionDeniedError(e)) {
          console.error('밸브관리 통계 로드 오류:', e);
        }
        setValveStats(VALVE_DASHBOARD_EMPTY);
      }

      // 대체품코드 통계 (권한이 없으면 0으로 안전 처리)
      try {
        const mappings = await fetchAllMappings(db);
        const totalMappings = mappings.filter(
          (m) =>
            m.manufacturer_from === MANUFACTURER.SWAGELOK &&
            m.manufacturer_to === MANUFACTURER.SLOK
        ).length;
        setSubstituteStats({
          total: totalMappings,
        });
      } catch (e) {
        if (!isPermissionDeniedError(e)) {
          console.error('대체품코드 통계 로드 오류:', e);
        }
        setSubstituteStats({
          total: 0,
        });
      }

      // 대리점관리 통계 (권한이 없으면 0으로 안전 처리)
      if (SHOW_DEALER_MENU) {
      try {
        const dealerSnapshot = await getDocs(collection(db, 'dealer_customers'));
        let onboardingCount = 0;
        let sellingCount = 0;
        let pausedCount = 0;

        dealerSnapshot.forEach((d) => {
          const data = d.data() as { status?: unknown };
          const status = String(data.status ?? '');
          if (status === '업체등록중') onboardingCount += 1;
          else if (status === '판매중') sellingCount += 1;
          else if (status === '거래중단중') pausedCount += 1;
        });

        setDealerStats({
          total: dealerSnapshot.size,
          onboarding: onboardingCount,
          selling: sellingCount,
          paused: pausedCount,
        });
      } catch (e) {
        if (!isPermissionDeniedError(e)) {
          console.error('대리점관리 통계 로드 오류:', e);
        }
        setDealerStats({
          total: 0,
          onboarding: 0,
          selling: 0,
          paused: 0,
        });
      }
      }
    } catch (error) {
      console.error('대시보드 데이터 로드 오류:', error);
    } finally {
      setLoadingStats(false);
    }
  };

  const attentionItems = useMemo((): DashboardAttentionItem[] => {
    const items: DashboardAttentionItem[] = [
      { label: '문의 답변 대기', value: inquiryStats.pending, href: '/mypage/inquiries?status=pending' },
      {
        label: '생산 승인 대기',
        value: productionStats.pendingReview,
        href: '/production/list?status=pending_review',
      },
      { label: '성적서 대기', value: certificateStats.pending, href: '/certificate/list?status=pending' },
      { label: '밸브 재고 부족 품목', value: valveStats.stockShortage, href: '/valve/stock' },
      {
        label: '조립 잔여 계획',
        value: valveStats.assemblyWithRemaining,
        href: '/valve/assembly-schedule-status',
      },
    ];
    return items;
  }, [inquiryStats, productionStats, certificateStats, valveStats]);

  if (loading || loadingStats) {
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
      {/* 로그인 팝업 */}
      {showLoginPopup && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6">
            <div className="text-center">
              <div className="mb-4">
                <svg className="w-16 h-16 text-blue-600 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h2 className="text-2xl font-bold text-gray-900 mb-4">로그인 완료</h2>
              <p className="text-gray-700 mb-2 text-lg">
                사용 중 불편한 점, 개선할 점 알려주세요.
              </p>
              <p className="text-gray-600 mb-6 text-base">
                작지만 강한 회사가 되도록 노력합시다
              </p>
              <button
                onClick={() => setShowLoginPopup(false)}
                className="w-full px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors font-semibold"
              >
                확인
              </button>
            </div>
          </div>
        </div>
      )}
      <main className="flex-1 bg-slate-950">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          <div className="mb-5">
            <h1 className="text-2xl font-bold text-white mb-1 tracking-tight">대시보드</h1>
            <p className="text-slate-400 text-sm">운영 현황을 시각적으로 요약합니다. 아래 상세 지표도 같은 데이터입니다.</p>
          </div>

          <UserDashboardOverview
            userName={userProfile?.name}
            attentionItems={attentionItems}
            inquiryStats={inquiryStats}
            productionStats={productionStats}
            certificateStats={certificateStats}
            inventoryStats={inventoryStats}
            valveStats={valveStats}
            dealerStats={dealerStats}
            substituteStats={substituteStats}
          />

        </div>
      </main>
      <Footer />
    </div>
  );
}

