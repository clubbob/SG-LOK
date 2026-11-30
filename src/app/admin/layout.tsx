"use client";

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { collection, doc, getDoc, onSnapshot, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { waitForFirebaseNonAnonymousUser } from '@/lib/ensureFirebaseAuthForAdmin';
import { hasEffectiveAdminAccess, isBootstrapAdminEmail } from '@/lib/auth/adminBootstrap';
import {
  ADMIN_NOTIF_CHECK_KEY,
  type AdminNotification,
} from '@/lib/adminNotifications';
import { Button } from '@/components/ui';
import { readResponseJsonSafe } from '@/lib/utils';
import { SHOW_DEALER_MENU } from '@/lib/featureFlags';

const ADMIN_SESSION_KEY = 'admin_session';

// 관리자 인증 확인 함수
const checkAdminAuth = (): { ok: boolean; uid?: string } => {
  if (typeof window === 'undefined') return { ok: false };
  
  const sessionData = localStorage.getItem(ADMIN_SESSION_KEY);
  if (!sessionData?.trim()) return { ok: false };
  
  try {
    const session = JSON.parse(sessionData) as {
      expiresAt?: number;
      authenticated?: boolean;
      uid?: string;
    };
    const now = new Date().getTime();
    const expiresAt = session.expiresAt;
    if (typeof expiresAt !== 'number' || now > expiresAt) {
      localStorage.removeItem(ADMIN_SESSION_KEY);
      return { ok: false };
    }
    return {
      ok: session.authenticated === true && typeof session.uid === 'string' && session.uid.length > 0,
      uid: typeof session.uid === 'string' ? session.uid : undefined,
    };
  } catch {
    localStorage.removeItem(ADMIN_SESSION_KEY);
    return { ok: false };
  }
};

type MenuItem = {
  id: string;
  label: string;
  path?: string;
  icon: React.ReactNode;
  subItems?: { id: string; label: string; path: string }[];
};

const adminMenuItems: MenuItem[] = [
  {
    id: 'users',
    label: '회원 / 권한 관리',
    path: '/admin/users',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
      </svg>
    ),
  },
  {
    id: 'inquiries',
    label: '문의 관리',
    path: '/admin/inquiries',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
      </svg>
    ),
  },
  {
    id: 'notices',
    label: '공지사항',
    path: '/admin/notices',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118.5 14.158V11a6.002 6.002 0 00-4-5.659V4a1 1 0 10-2 0v1.341C9.67 5.165 8 7.388 8 10v4.159c0 .538-.214 1.055-.595 1.436L6 17h5m4 0v1a2 2 0 11-4 0v-1m4 0H6" />
      </svg>
    ),
  },
  {
    id: 'home',
    label: '대시보드',
    path: '/admin/dashboard',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
      </svg>
    ),
  },
  {
    id: 'production',
    label: '생산관리',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 3v2m6-2v2M9 19v2m6-2v2M5 9H3m2 6H3m18-6h-2m2 6h-2M7 19h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v10a2 2 0 002 2zM9 9h6v6H9V9z" />
      </svg>
    ),
    subItems: [
      { id: 'production-request', label: '생산요청 등록', path: '/admin/production/request' },
      { id: 'production-list', label: '생산요청 현황', path: '/admin/production' },
      { id: 'production-machines', label: '기계 관리', path: '/admin/production/machines' },
    ],
  },
  {
    id: 'valve',
    label: '밸브관리',
    path: '/admin/valve',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
      </svg>
    ),
    subItems: [
      { id: 'valve-materials', label: '자재 입출고 등록', path: '/admin/valve/materials' },
      { id: 'valve-stock', label: '자재 재고 현황', path: '/admin/valve/stock' },
      { id: 'valve-categories', label: '자재 카테고리 관리', path: '/admin/valve/categories' },
      { id: 'valve-assembly-schedule', label: '조립 계획 등록', path: '/admin/valve/assembly-schedule' },
      {
        id: 'valve-assembly-schedule-status',
        label: '조립 계획 현황',
        path: '/admin/valve/assembly-schedule-status',
      },
    ],
  },
  {
    id: 'certificate',
    label: '성적서관리',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
    ),
    subItems: [
      { id: 'certificate-request', label: '성적서요청 등록', path: '/admin/certificate/request' },
      { id: 'certificate-manage-2', label: '성적서 목록', path: '/admin/certificate/list2' },
      { id: 'inspection-certi', label: '소재 사이즈 관리', path: '/admin/certificate/inspection' },
    ],
  },
  {
    id: 'inventory',
    label: '재고관리',
    path: '/admin/inventory',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0v10l-8 4m8-14l-8 4m0 10L4 17V7m8 4L4 7m8 4l8-4" />
      </svg>
    ),
    subItems: [
      { id: 'inventory-main', label: '제품 등록', path: '/admin/inventory' },
      { id: 'inventory-scan', label: '입출고 처리', path: '/admin/inventory/scan' },
      { id: 'inventory-erp-status', label: '재고 현황', path: '/admin/inventory/erp-status' },
      { id: 'inventory-status', label: 'UHP 재고 관리', path: '/admin/inventory/status' },
      { id: 'inventory-products', label: '제품 이미지 등록', path: '/admin/inventory/products' },
    ],
  },
  {
    id: 'dealer-customers',
    label: '대리점관리',
    path: '/admin/dealer-customers',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5V4H2v16h5m10 0v-2a4 4 0 00-8 0v2m8 0H9m0 0H7m2 0v-2a4 4 0 018 0v2M7 8h.01M7 12h.01M11 8h6M11 12h6" />
      </svg>
    ),
    subItems: [
      { id: 'dealer-customer-manage', label: '대리점 담당고객 관리', path: '/admin/dealer-customers' },
    ],
  },
  {
    id: 'substitute',
    label: '대체품코드',
    path: '/admin/substitute',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M4 7h16M4 12h16M4 17h10"
        />
      </svg>
    ),
    subItems: [
      { id: 'substitute-manage', label: '코드 등록', path: '/admin/substitute/manage' },
      { id: 'substitute-list', label: '코드 목록', path: '/admin/substitute/list' },
    ],
  },
];

function normalizeMenuPath(path: string | undefined) {
  return path ? path.replace(/\/$/, '') : '';
}

const GROUP_DEFAULT_PATH: Record<string, string> = {
  production: '/admin/production',
  valve: '/admin/valve',
  certificate: '/admin/certificate/list2',
  inventory: '/admin/inventory',
  'dealer-customers': '/admin/dealer-customers',
  substitute: '/admin/substitute/manage',
};

function menuItemHref(item: MenuItem): string {
  if (item.subItems?.length) {
    return GROUP_DEFAULT_PATH[item.id] || item.path || item.subItems[0].path;
  }
  return item.path || '#';
}

function isSubItemActive(
  subItem: { path: string },
  item: MenuItem,
  pathname: string | null
): boolean {
  if (!subItem.path || !pathname) return false;
  const normalizedSubPath = normalizeMenuPath(subItem.path);
  const normalizedPathname = normalizeMenuPath(pathname);
  const isCertificateV2WritePath =
    normalizedPathname.startsWith('/admin/certificate/create2') ||
    normalizedPathname.startsWith('/admin/certificate/edit2');

  if (normalizedPathname === normalizedSubPath) return true;
  if (subItem.path === '/admin/inventory') return false;
  if (subItem.path === '/admin/certificate/list2' && isCertificateV2WritePath) return true;
  if (subItem.path === '/admin/production' || subItem.path === '/admin/certificate/list2') {
    const otherSubPaths =
      item.subItems?.filter((s) => s.path !== subItem.path).map((s) => normalizeMenuPath(s.path)) || [];
    const isOtherSubPath = otherSubPaths.some(
      (otherPath) => normalizedPathname === otherPath || normalizedPathname.startsWith(`${otherPath}/`)
    );
    return normalizedPathname.startsWith(`${normalizedSubPath}/`) && !isOtherSubPath;
  }
  return normalizedPathname.startsWith(`${normalizedSubPath}/`);
}

function isMainItemActive(item: MenuItem, pathname: string | null): boolean {
  if (!pathname) return false;
  if (item.subItems?.length) {
    return item.subItems.some((subItem) => isSubItemActive(subItem, item, pathname));
  }
  const itemPath = normalizeMenuPath(item.path);
  const current = normalizeMenuPath(pathname);
  return current === itemPath || (!!itemPath && current.startsWith(`${itemPath}/`));
}

/** 사용자 홈(일반 사이트). 운영 도메인은 NEXT_PUBLIC_PUBLIC_SITE_URL 로 지정 가능 */
function resolvePublicHomeUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_PUBLIC_SITE_URL?.trim();
  if (fromEnv) {
    return fromEnv.endsWith('/') ? fromEnv : `${fromEnv}/`;
  }
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/`;
  }
  return '/';
}

function toAbsolutePublicHomeUrl(url: string): string {
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  if (typeof window === 'undefined') {
    return url;
  }
  return new URL(url.startsWith('/') ? url : `/${url}`, window.location.origin).href;
}

function openPublicHomeInNewTab(): void {
  if (typeof window === 'undefined') return;
  const url = toAbsolutePublicHomeUrl(resolvePublicHomeUrl());
  window.open(url, '_blank', 'noopener,noreferrer');
}

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pendingUserCount, setPendingUserCount] = useState<number>(0);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [loginNotifications, setLoginNotifications] = useState<AdminNotification[]>([]);
  const [showLoginNotifModal, setShowLoginNotifModal] = useState(false);
  const adminHeaderRef = useRef<HTMLElement | null>(null);

  const navigateAdminSubMenu = useCallback(
    (path: string) => {
      setOpenMenuId(null);
      setMobileNavOpen(false);
      router.push(path);
    },
    [router]
  );

  useEffect(() => {
    if (!openMenuId) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (adminHeaderRef.current?.contains(target)) return;
      setOpenMenuId(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [openMenuId]);

  useEffect(() => {
    setOpenMenuId(null);
    setMobileNavOpen(false);
  }, [pathname]);

  // 로그인 페이지는 레이아웃 적용 안 함
  const isLoginPage = pathname === '/admin/login' || pathname?.startsWith('/admin/login');

  useEffect(() => {
    // pathname이 아직 로드되지 않았으면 대기
    if (!pathname) {
      return;
    }

    // 로그인 페이지나 /admin 루트 경로에서는 인증 체크 안 함 (page.tsx에서 처리)
    if (pathname === '/admin/login' || pathname.startsWith('/admin/login') || pathname === '/admin') {
      setLoading(false);
      return;
    }

    const verifyAdmin = async () => {
      const session = checkAdminAuth();
      if (!session.ok || !session.uid) {
        setIsAdminAuthenticated(false);
        setLoading(false);
        router.push('/admin/login');
        return;
      }

      try {
        let currentUser = auth.currentUser;
        if (!currentUser || currentUser.isAnonymous) {
          try {
            currentUser = await waitForFirebaseNonAnonymousUser(8_000);
          } catch {
            currentUser = auth.currentUser;
          }
        }
        if (!currentUser || currentUser.isAnonymous || currentUser.uid !== session.uid) {
          setIsAdminAuthenticated(false);
          setLoading(false);
          router.push('/admin/login');
          return;
        }
        const userSnap = await getDoc(doc(db, 'users', session.uid));
        const profile = userSnap.exists() ? userSnap.data() : null;
        const profileEmail =
          typeof profile?.email === 'string' ? profile.email : '';
        const emailForCheck = (currentUser.email || profileEmail).trim();
        const firestoreIsAdmin =
          profile && typeof profile.isAdmin === 'boolean' ? profile.isAdmin : undefined;
        const hasAdminRole = hasEffectiveAdminAccess({
          firestoreIsAdmin,
          email: emailForCheck,
        });

        // 문서에 isAdmin 필드가 아직 없을 때만 부트스트랩 계정에 true 동기화 (명시 false 는 덮어쓰지 않음)
        if (
          isBootstrapAdminEmail(emailForCheck) &&
          userSnap.exists() &&
          profile &&
          profile.isAdmin !== true &&
          profile.isAdmin !== false
        ) {
          try {
            await setDoc(
              doc(db, 'users', session.uid),
              { isAdmin: true, updatedAt: serverTimestamp() },
              { merge: true }
            );
          } catch (syncErr) {
            console.warn('부트스트랩 관리자 isAdmin 동기화 실패:', syncErr);
          }
        }

        setIsAdminAuthenticated(hasAdminRole);
        setLoading(false);
        if (!hasAdminRole) {
          localStorage.removeItem(ADMIN_SESSION_KEY);
          router.push('/admin/login');
          return;
        }
      } catch (e) {
        console.error('관리자 권한 검증 오류:', e);
        setIsAdminAuthenticated(false);
        setLoading(false);
        router.push('/admin/login');
        return;
      }
    };
    void verifyAdmin();
  }, [router, pathname]);

  // 승인 대기 회원 수 실시간 구독
  useEffect(() => {
    if (!isAdminAuthenticated) return;

    const usersRef = collection(db, 'users');
    const q = query(usersRef, where('approved', '==', false));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const pending = snapshot.docs.filter((d) => {
          const data = d.data() as { approved?: boolean; deleted?: boolean };
          return data.approved === false && data.deleted !== true;
        }).length;
        setPendingUserCount(pending);
      },
      (error) => {
        console.error('승인 대기 회원 수 조회 오류:', error);
        setPendingUserCount(0);
      }
    );

    return () => unsubscribe();
  }, [isAdminAuthenticated]);

  useEffect(() => {
    if (!isAdminAuthenticated || isLoginPage || loading) return;
    if (typeof window === 'undefined') return;
    if (sessionStorage.getItem(ADMIN_NOTIF_CHECK_KEY) !== '1') return;

    const session = checkAdminAuth();
    const adminUid = session.uid;
    if (!adminUid) {
      sessionStorage.removeItem(ADMIN_NOTIF_CHECK_KEY);
      return;
    }

    let cancelled = false;
    const loadNotifications = async () => {
      try {
        const res = await fetch(`/api/admin/notifications?uid=${encodeURIComponent(adminUid)}`);
        type LoginNotifApiItem = {
          id: string;
          type: AdminNotification['type'];
          title: string;
          message: string;
          refId?: string;
          createdAt: string;
        };
        const data = await readResponseJsonSafe<{ items?: LoginNotifApiItem[] }>(res);
        const items = Array.isArray(data?.items) ? data.items : [];
        if (cancelled) return;
        sessionStorage.removeItem(ADMIN_NOTIF_CHECK_KEY);
        if (items.length === 0) return;
        setLoginNotifications(
          items.map((item) => ({
            id: item.id,
            type: item.type,
            title: item.title,
            message: item.message,
            refId: item.refId,
            createdAt: new Date(item.createdAt),
            read: false,
          }))
        );
        setShowLoginNotifModal(true);
      } catch (error) {
        console.warn('관리자 로그인 알림 조회 실패:', error);
        sessionStorage.removeItem(ADMIN_NOTIF_CHECK_KEY);
      }
    };
    void loadNotifications();
    return () => {
      cancelled = true;
    };
  }, [isAdminAuthenticated, isLoginPage, loading]);

  const closeLoginNotifications = () => {
    setShowLoginNotifModal(false);
    setLoginNotifications([]);
  };

  const hideLoginNotificationsForever = async () => {
    const ids = loginNotifications.map((n) => n.id);
    const session = checkAdminAuth();
    const adminUid = session.uid;
    closeLoginNotifications();
    if (!adminUid || ids.length === 0) return;
    try {
      await fetch('/api/admin/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids, adminUid }),
      });
    } catch (error) {
      console.warn('알림 숨김 처리 실패:', error);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem(ADMIN_SESSION_KEY);
    sessionStorage.removeItem(ADMIN_NOTIF_CHECK_KEY);
    router.push('/admin/login');
  };

  // 로그인 페이지는 레이아웃 없이 그대로 표시 (pathname이 null이거나 로그인 페이지인 경우)
  if (!pathname || isLoginPage) {
    return <>{children}</>;
  }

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

  if (!isAdminAuthenticated) {
    return null;
  }

  const navItems = [
    'home',
    'production',
    'valve',
    'certificate',
    'inventory',
    'dealer-customers',
    'substitute',
    'notices',
    'inquiries',
    'users',
  ]
    .filter((id) => SHOW_DEALER_MENU || id !== 'dealer-customers')
    .map((id) => adminMenuItems.find((item) => item.id === id))
    .filter((item): item is MenuItem => Boolean(item));

  const navButtonClass = (active: boolean) =>
    `px-3 py-1.5 rounded-md text-sm font-semibold transition-colors whitespace-nowrap ${
      active ? 'bg-blue-700 text-white' : 'text-white hover:bg-blue-600 hover:text-white'
    }`;

  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      <header
        ref={adminHeaderRef}
        className="sticky top-0 z-50 overflow-visible bg-blue-500 shadow-lg"
      >
        <div className="w-full max-w-[1600px] mx-auto overflow-visible px-1 sm:px-2 lg:px-3">
          <div className="flex justify-between items-center h-14 sm:h-16 min-w-0 gap-3 overflow-visible">
            <Link href="/admin/dashboard" className="hover:opacity-80 transition-opacity shrink-0">
              <h1 className="text-lg sm:text-xl font-bold text-white truncate">관리자</h1>
            </Link>

            <nav className="hidden lg:flex items-center justify-center gap-3 min-w-0 flex-1 overflow-visible">
              {navItems.map((item) => {
                const active = isMainItemActive(item, pathname);
                if (item.subItems?.length) {
                  const open = openMenuId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`relative overflow-visible ${open ? 'z-[100]' : ''}`}
                    >
                      <button
                        type="button"
                        onClick={() => setOpenMenuId(open ? null : item.id)}
                        className={`${navButtonClass(active)} flex items-center gap-1`}
                      >
                        {item.label}
                        <svg
                          className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                      </button>
                      {open && (
                        <div className="absolute left-0 top-full z-[100] mt-1 w-52 rounded-lg bg-white shadow-lg border border-gray-200">
                          <div className="py-2">
                            {item.subItems.map((subItem) => (
                              <button
                                key={subItem.id}
                                type="button"
                                onClick={() => navigateAdminSubMenu(subItem.path)}
                                className={`block w-full text-left px-4 py-2 text-sm hover:bg-gray-50 hover:text-blue-600 hover:font-semibold ${
                                  isSubItemActive(subItem, item, pathname)
                                    ? 'text-blue-600 font-semibold'
                                    : 'text-gray-800'
                                }`}
                              >
                                {subItem.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                }
                return (
                  <Link key={item.id} href={menuItemHref(item)} className={navButtonClass(active)}>
                    <span className="inline-flex items-center gap-1">
                      {item.label}
                      {item.id === 'users' && pendingUserCount > 0 && (
                        <span className="inline-flex items-center justify-center min-w-[18px] h-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-semibold">
                          {pendingUserCount}
                        </span>
                      )}
                    </span>
                  </Link>
                );
              })}
            </nav>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen((open) => !open)}
                className="lg:hidden p-2 rounded-md text-white hover:bg-blue-600"
                aria-label="관리자 메뉴"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
              <button
                type="button"
                onClick={openPublicHomeInNewTab}
                className="hidden sm:inline-flex items-center rounded-md border border-white/50 bg-white/10 px-3 py-1.5 text-sm font-semibold text-white hover:bg-white/20"
              >
                홈페이지
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center rounded-md px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-600"
              >
                로그아웃
              </button>
            </div>
          </div>
        </div>

        {mobileNavOpen && (
          <div className="lg:hidden border-t border-blue-400 bg-blue-500 max-h-[70vh] overflow-y-auto">
            {navItems.map((item) => {
              const active = isMainItemActive(item, pathname);
              return (
                <div key={item.id} className="border-b border-blue-400/60">
                  {item.subItems?.length ? (
                    <>
                      <p className="px-4 pt-3 pb-1 text-[11px] font-semibold tracking-wide text-blue-100/90">
                        {item.label}
                      </p>
                      {item.subItems.map((subItem) => (
                        <button
                          key={subItem.id}
                          type="button"
                          onClick={() => navigateAdminSubMenu(subItem.path)}
                          className={`block w-full text-left px-4 py-2 text-sm ${
                            isSubItemActive(subItem, item, pathname)
                              ? 'bg-blue-700 text-white font-semibold'
                              : 'text-white hover:bg-blue-600'
                          }`}
                        >
                          {subItem.label}
                        </button>
                      ))}
                    </>
                  ) : (
                    <Link
                      href={menuItemHref(item)}
                      className={`block px-4 py-2.5 text-sm font-semibold ${
                        active ? 'bg-blue-700 text-white' : 'text-white hover:bg-blue-600'
                      }`}
                    >
                      {item.label}
                      {item.id === 'users' && pendingUserCount > 0 ? ` (${pendingUserCount})` : ''}
                    </Link>
                  )}
                </div>
              );
            })}
            <div className="px-4 py-3 flex gap-2">
              <button
                type="button"
                onClick={openPublicHomeInNewTab}
                className="rounded-md border border-white/50 bg-white/10 px-3 py-1.5 text-sm font-semibold text-white"
              >
                홈페이지
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-md px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-600"
              >
                로그아웃
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1 min-w-0">{children}</main>

      {showLoginNotifModal && loginNotifications.length > 0 && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-md rounded-lg bg-white shadow-xl">
            <div className="border-b border-gray-200 px-5 py-4">
              <h3 className="text-lg font-semibold text-gray-900">신규 요청 알림</h3>
              <p className="mt-1 text-sm text-gray-600">
                로그인 이후 확인할 새 요청이 {loginNotifications.length}건 있습니다.
              </p>
            </div>
            <div className="max-h-80 space-y-3 overflow-y-auto px-5 py-4">
              {loginNotifications.map((notification) => (
                <div key={notification.id} className="rounded-md border border-gray-200 bg-gray-50 px-3 py-2.5">
                  <p className="text-sm font-semibold text-gray-900">{notification.title}</p>
                  <p className="mt-1 text-sm text-gray-700">{notification.message}</p>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-gray-200 px-5 py-3">
              <Button type="button" variant="outline" onClick={() => void hideLoginNotificationsForever()}>
                더 이상 보지 않기
              </Button>
              <Button type="button" variant="primary" onClick={closeLoginNotifications}>
                확인
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

