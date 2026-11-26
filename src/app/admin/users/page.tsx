"use client";

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { collection, getDocs, onSnapshot, Timestamp, doc, updateDoc } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { User } from '@/types';
import { formatDateTime24, readResponseJsonSafe } from '@/lib/utils';
import { Button } from '@/components/ui';
import { MENU_ACCESS_LABELS, type MenuAccessKey, normalizeAllowedMenus, getMenuAccessKeysForUi } from '@/lib/auth/menuAccess';
import { isBootstrapAdminEmail } from '@/lib/auth/adminBootstrap';
import {
  createdAtMillisFromFirestore,
} from '@/lib/auth/userMembership';

const ADMIN_SESSION_KEY = 'admin_session';

type AdminListedUser = User & { hasFirestoreCreatedAt: boolean };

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

export default function AdminUsersPage() {
  const router = useRouter();
  const [users, setUsers] = useState<AdminListedUser[]>([]);
  const [showDeletedUsers, setShowDeletedUsers] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [displayedUsers, setDisplayedUsers] = useState<User[]>([]);
  const [itemsPerPage] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [menuDraft, setMenuDraft] = useState<MenuAccessKey[]>(getMenuAccessKeysForUi());
  const [isSavingMenu, setIsSavingMenu] = useState(false);
  const [isIssuingTempPassword, setIsIssuingTempPassword] = useState(false);

  useEffect(() => {
    // 관리자 세션 확인
    if (!checkAdminAuth()) {
      router.push('/admin/login');
      return;
    }

    // 실시간 사용자 목록 구독
    const usersRef = collection(db, 'users');

    const unsubscribeSnapshot = onSnapshot(
      usersRef,
      (querySnapshot) => {
        const usersData: AdminListedUser[] = [];
        const docEntries: { user: AdminListedUser; sortMs: number }[] = [];
        querySnapshot.forEach((snapshotDoc) => {
          const data = snapshotDoc.data();
          const hasFirestoreCreatedAt = data.createdAt != null;
          const user: AdminListedUser = {
            id: snapshotDoc.id,
            name: data.name || '',
            email: data.email || '',
            company: data.company,
            position: data.position,
            phone: data.phone,
            address: data.address,
            businessNumber: data.businessNumber,
            website: data.website,
            userTypes: data.userTypes || [],
            currentRole: data.currentRole,
            createdAt: data.createdAt?.toDate() || new Date(),
            updatedAt: data.updatedAt?.toDate() || new Date(),
            lastLoginAt: data.lastLoginAt?.toDate(),
            approved: data.approved,
            deleted: data.deleted || false,
            deletedAt: data.deletedAt?.toDate(),
            deletedBy: data.deletedBy,
            allowedMenus: normalizeAllowedMenus(data.allowedMenus),
            isAdmin: data.isAdmin === true,
            hasFirestoreCreatedAt,
          };
          docEntries.push({
            user,
            sortMs: createdAtMillisFromFirestore(data),
          });
        });
        docEntries.sort((a, b) => b.sortMs - a.sortMs);
        for (const entry of docEntries) {
          usersData.push(entry.user);
        }
        setUsers(usersData);
        setCurrentPage(1);
        setLoadingUsers(false);
      },
      (error) => {
        console.error('실시간 사용자 목록 업데이트 오류:', error);
        setError('사용자 목록을 불러오는데 실패했습니다.');
        setLoadingUsers(false);
      }
    );

    return () => {
      unsubscribeSnapshot();
    };
  }, [router]);

  const visibleUsers = useMemo(() => {
    if (showDeletedUsers) {
      return users;
    }
    return users.filter((u) => u.hasFirestoreCreatedAt && !u.deleted);
  }, [users, showDeletedUsers]);

  // 페이지네이션: 표시할 사용자 목록 계산
  useEffect(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    setDisplayedUsers(visibleUsers.slice(startIndex, endIndex));
  }, [visibleUsers, currentPage, itemsPerPage]);

  const totalPages = Math.max(1, Math.ceil(visibleUsers.length / itemsPerPage));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  useEffect(() => {
    if (!showDeletedUsers && selectedUser?.deleted) {
      setSelectedUser(null);
    }
  }, [showDeletedUsers, selectedUser]);

  const loadUsers = async () => {
    try {
      setLoadingUsers(true);
      const usersRef = collection(db, 'users');
      const querySnapshot = await getDocs(usersRef);

      const docEntries: { user: AdminListedUser; sortMs: number }[] = [];
      querySnapshot.forEach((snapshotDoc) => {
        const data = snapshotDoc.data();
        const user: AdminListedUser = {
          id: snapshotDoc.id,
          name: data.name || '',
          email: data.email || '',
          company: data.company,
          position: data.position,
          phone: data.phone,
          address: data.address,
          businessNumber: data.businessNumber,
          website: data.website,
          userTypes: data.userTypes || [],
          currentRole: data.currentRole,
          createdAt: data.createdAt?.toDate() || new Date(),
          updatedAt: data.updatedAt?.toDate() || new Date(),
          lastLoginAt: data.lastLoginAt?.toDate(),
          approved: data.approved,
          deleted: data.deleted || false,
          deletedAt: data.deletedAt?.toDate(),
          deletedBy: data.deletedBy,
          allowedMenus: normalizeAllowedMenus(data.allowedMenus),
          isAdmin: data.isAdmin === true,
          hasFirestoreCreatedAt: data.createdAt != null,
        };
        docEntries.push({ user, sortMs: createdAtMillisFromFirestore(data) });
      });
      docEntries.sort((a, b) => b.sortMs - a.sortMs);
      setUsers(docEntries.map((e) => e.user));
      setCurrentPage(1);
    } catch (error) {
      console.error('사용자 목록 로드 오류:', error);
      setError('사용자 목록을 불러오는데 실패했습니다.');
    } finally {
      setLoadingUsers(false);
    }
  };

  const handleUserClick = (user: User) => {
    setSelectedUser(user);
    const parsed = normalizeAllowedMenus(user.allowedMenus);
    const defaults = getMenuAccessKeysForUi();
    const parsedFiltered = parsed.filter((k) => defaults.includes(k));
    const isMainAdmin = user.isAdmin === true && isBootstrapAdminEmail(user.email);
    setMenuDraft(isMainAdmin || parsedFiltered.length === 0 ? defaults : parsedFiltered);
    setError('');
    setSuccessMessage('');
  };

  const handleToggleMenu = (key: MenuAccessKey) => {
    setMenuDraft((prev) => (prev.includes(key) ? prev.filter((v) => v !== key) : [...prev, key]));
  };

  const handleSaveMenuAccess = async () => {
    if (!selectedUser) return;
    if (menuDraft.length === 0) {
      setSuccessMessage('');
      setError('최소 1개 메뉴는 허용해야 합니다.');
      return;
    }
    try {
      setIsSavingMenu(true);
      await updateDoc(doc(db, 'users', selectedUser.id), {
        allowedMenus: menuDraft,
        updatedAt: Timestamp.now(),
      });
      setUsers((prev) =>
        prev.map((u) =>
          u.id === selectedUser.id ? { ...u, allowedMenus: [...menuDraft], updatedAt: new Date() } : u
        )
      );
      setSelectedUser((prev) => (prev ? { ...prev, allowedMenus: [...menuDraft], updatedAt: new Date() } : prev));
      setError('');
      setSuccessMessage('메뉴 권한이 저장되었습니다.');
    } catch (err) {
      console.error('메뉴 권한 저장 오류:', err);
      setSuccessMessage('');
      setError('메뉴 권한 저장 중 오류가 발생했습니다.');
    } finally {
      setIsSavingMenu(false);
    }
  };

  const handleToggleAdminAccess = async () => {
    if (!selectedUser) return;
    const nextIsAdmin = !(selectedUser.isAdmin === true);
    const isProtectedMainAdmin =
      selectedUser.isAdmin === true && isBootstrapAdminEmail(selectedUser.email);
    if (isProtectedMainAdmin && !nextIsAdmin) {
      setSuccessMessage('');
      setError('메인 관리자 계정은 관리자 기능을 해제할 수 없습니다.');
      return;
    }
    const actionLabel = nextIsAdmin ? '부여' : '해제';
    if (!window.confirm(`"${selectedUser.name}" 회원의 관리자 기능을 ${actionLabel}하시겠습니까?`)) {
      return;
    }
    try {
      await updateDoc(doc(db, 'users', selectedUser.id), {
        isAdmin: nextIsAdmin,
        updatedAt: Timestamp.now(),
      });
      setUsers((prev) =>
        prev.map((u) =>
          u.id === selectedUser.id ? { ...u, isAdmin: nextIsAdmin, updatedAt: new Date() } : u
        )
      );
      setSelectedUser((prev) => (prev ? { ...prev, isAdmin: nextIsAdmin, updatedAt: new Date() } : prev));
      setError('');
      setSuccessMessage(`관리자 기능이 ${nextIsAdmin ? '부여' : '해제'}되었습니다.`);
    } catch (err) {
      console.error('관리자 기능 권한 변경 오류:', err);
      setSuccessMessage('');
      setError('관리자 기능 권한 변경 중 오류가 발생했습니다.');
    }
  };

  const handleIssueTempPassword = async () => {
    if (!selectedUser) return;
    const confirmed = window.confirm(
      `"${selectedUser.name}" 회원의 비밀번호를 임시 비밀번호로 초기화하시겠습니까?`
    );
    if (!confirmed) return;

    try {
      setIsIssuingTempPassword(true);
      const currentUser = auth.currentUser;
      if (!currentUser || currentUser.isAnonymous) {
        throw new Error('AUTH_REQUIRED');
      }

      const idToken = await currentUser.getIdToken();
      const response = await fetch('/api/admin/users/temp-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          targetUserId: selectedUser.id,
        }),
      });

      const payload = await readResponseJsonSafe<{ message?: string; tempPassword?: string }>(response);
      if (!response.ok || !payload?.tempPassword) {
        throw new Error(payload?.message || 'FAILED');
      }

      setError('');
      setSuccessMessage('임시 비밀번호를 발급했습니다. 사용자에게 안전한 채널로 전달해주세요.');
      window.prompt(
        '아래 임시 비밀번호를 복사해 사용자에게 전달하세요. (확인 버튼을 눌러 닫기)',
        payload.tempPassword
      );
    } catch (err) {
      console.error('임시 비밀번호 발급 오류:', err);
      setSuccessMessage('');
      setError('임시 비밀번호 발급 중 오류가 발생했습니다.');
    } finally {
      setIsIssuingTempPassword(false);
    }
  };
  const selectedAllowedMenus = normalizeAllowedMenus(selectedUser?.allowedMenus);
  const hasMenuChanges =
    menuDraft.length !== selectedAllowedMenus.length ||
    menuDraft.some((key) => !selectedAllowedMenus.includes(key));
  const isProtectedMainAdminSelected =
    !!selectedUser && selectedUser.isAdmin === true && isBootstrapAdminEmail(selectedUser.email);


  const handleApproveUser = async () => {
    if (!selectedUser) return;
    try {
      await updateDoc(doc(db, 'users', selectedUser.id), {
        approved: true,
        updatedAt: Timestamp.now(),
      });
      setSelectedUser({
        ...selectedUser,
        approved: true,
        updatedAt: new Date(),
      });
      setUsers((prev) =>
        prev.map((u) => (u.id === selectedUser.id ? { ...u, approved: true, updatedAt: new Date() } : u))
      );
      setError('');
      setSuccessMessage('회원 승인이 완료되었습니다.');
    } catch (err) {
      console.error('회원 승인 오류:', err);
      setSuccessMessage('');
      setError('회원 승인 중 오류가 발생했습니다.');
    }
  };

  const handleDeleteUser = async () => {
    if (!selectedUser) return;
    if (!window.confirm(`정말로 "${selectedUser.name}" 회원을 삭제하시겠습니까?\n삭제 후에도 복구할 수 있습니다.`)) {
      return;
    }
    if (!window.confirm(`최종 확인: "${selectedUser.name}" 회원 계정을 삭제 처리합니다.\n필요 시 관리자 화면에서 복구할 수 있습니다. 계속하시겠습니까?`)) {
      return;
    }

    try {
      await updateDoc(doc(db, 'users', selectedUser.id), {
        deleted: true,
        deletedAt: Timestamp.now(),
        deletedBy: 'admin',
        updatedAt: Timestamp.now(),
      });
      setUsers((prev) =>
        prev.map((u) =>
          u.id === selectedUser.id
            ? { ...u, deleted: true, deletedAt: new Date(), deletedBy: 'admin', updatedAt: new Date() }
            : u
        )
      );
      setSelectedUser(null);
      setError('');
      setSuccessMessage('회원이 삭제 처리되었습니다. (복구 가능)');
    } catch (err) {
      console.error('회원 삭제 오류:', err);
      setError('회원 삭제 중 오류가 발생했습니다.');
    }
  };

  const handleRestoreUser = async () => {
    if (!selectedUser) return;
    if (!window.confirm(`"${selectedUser.name}" 회원을 복구하시겠습니까?`)) {
      return;
    }
    try {
      await updateDoc(doc(db, 'users', selectedUser.id), {
        deleted: false,
        deletedAt: null,
        deletedBy: null,
        updatedAt: Timestamp.now(),
      });
      setUsers((prev) =>
        prev.map((u) =>
          u.id === selectedUser.id
            ? { ...u, deleted: false, deletedAt: undefined, deletedBy: undefined, updatedAt: new Date() }
            : u
        )
      );
      setSelectedUser((prev) =>
        prev ? { ...prev, deleted: false, deletedAt: undefined, deletedBy: undefined, updatedAt: new Date() } : prev
      );
      setError('');
      setSuccessMessage('회원이 복구되었습니다.');
    } catch (err) {
      console.error('회원 복구 오류:', err);
      setSuccessMessage('');
      setError('회원 복구 중 오류가 발생했습니다.');
    }
  };

  if (loadingUsers) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-gray-600">로딩 중...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-gray-50 min-h-full">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
          <h1 className="text-2xl font-bold text-gray-900">회원 / 권한 관리</h1>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-700 select-none">
              <input
                type="checkbox"
                checked={showDeletedUsers}
                onChange={(e) => {
                  setShowDeletedUsers(e.target.checked);
                  setCurrentPage(1);
                }}
                className="h-4 w-4 shrink-0 rounded border border-gray-300 text-blue-600 accent-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
              />
              삭제된 회원 표시
            </label>
            <Button variant="outline" size="sm" onClick={loadUsers} disabled={loadingUsers}>
              새로고침
            </Button>
          </div>
        </div>

        {successMessage && (
          <div className="bg-green-50 border border-green-200 text-green-800 px-4 py-3 rounded-lg mb-4">
            <div className="flex items-center gap-2">
              <svg className="w-5 h-5 text-green-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              <p className="text-sm font-medium">{successMessage}</p>
            </div>
          </div>
        )}
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-lg mb-4">
            <div className="flex items-center gap-2">
              <svg className="w-5 h-5 text-red-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <p className="text-sm font-medium">{error}</p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-1">
            <div className="bg-white rounded-lg shadow-sm border border-gray-200">
              <div className="p-4 border-b border-gray-200">
                <h2 className="text-base font-semibold text-gray-900">회원 목록 ({visibleUsers.length})</h2>
              </div>
              <div className="divide-y divide-gray-200">
                {visibleUsers.length === 0 ? (
                  <div className="p-4 text-center text-gray-500">등록된 회원이 없습니다.</div>
                ) : (
                  displayedUsers.map((user) => (
                    <div
                      key={user.id}
                      className={`w-full text-left p-4 transition-colors ${
                        selectedUser?.id === user.id ? 'bg-blue-50 border-l-4 border-blue-500' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between mb-2">
                        <h3 className="font-semibold text-gray-900 text-sm truncate flex-1">{user.name}</h3>
                        <div className="flex items-center gap-1.5">
                          {user.isAdmin === true && (
                            <span className="text-xs text-purple-700 bg-purple-100 px-2 py-0.5 rounded">
                              관리자
                            </span>
                          )}
                          {user.deleted ? (
                            <span className="text-xs text-red-600 bg-red-100 px-2 py-0.5 rounded">삭제됨</span>
                          ) : user.approved === false ? (
                            <span className="text-xs text-orange-600 bg-orange-100 px-2 py-0.5 rounded">
                              승인 대기
                            </span>
                          ) : (
                            <span className="text-xs text-green-600 bg-green-100 px-2 py-0.5 rounded">
                              승인 완료
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-gray-600 mb-1 truncate">{user.email}</p>
                      {user.company && <p className="text-xs text-gray-500 mb-1 truncate">{user.company}</p>}
                      <p className="text-xs text-gray-500">가입일: {formatDateTime24(user.createdAt)}</p>
                      <p className="text-xs text-gray-500">
                        최근 로그인: {user.lastLoginAt ? formatDateTime24(user.lastLoginAt) : '-'}
                      </p>
                      <div className="mt-3">
                        <Button variant="outline" size="sm" onClick={() => handleUserClick(user)}>
                          회원 관리 설정
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
              {totalPages > 1 && (
                <div className="p-4 border-t border-gray-200 flex items-center justify-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                    disabled={currentPage === 1}
                  >
                    이전
                  </Button>
                  <span className="text-xs text-gray-600">
                    {currentPage} / {totalPages} (전체 {visibleUsers.length}개)
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                    disabled={currentPage === totalPages}
                  >
                    다음
                  </Button>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-2">
            {selectedUser ? (
              <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
                <div className="mb-6">
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-3">
                        <h2 className="text-xl font-semibold text-gray-900">
                          {selectedUser.name}
                        </h2>
                        {selectedUser.approved === false && !selectedUser.deleted && (
                          <span className="text-xs text-orange-700 bg-orange-100 px-2 py-0.5 rounded">
                            승인 대기
                          </span>
                        )}
                        {selectedUser.approved !== false && !selectedUser.deleted && (
                          <span className="text-xs text-green-700 bg-green-100 px-2 py-0.5 rounded">
                            승인 완료
                          </span>
                        )}
                        {selectedUser.deleted && (
                          <span className="text-xs text-red-600 bg-red-100 px-2 py-0.5 rounded">
                            삭제된 회원
                          </span>
                        )}
                        {selectedUser.isAdmin === true && (
                          <span className="text-xs text-purple-700 bg-purple-100 px-2 py-0.5 rounded">
                            관리자 기능 부여됨
                          </span>
                        )}
                      </div>
                    </div>
                    
                    <div className="bg-gray-50 rounded-lg p-4 mb-4">
                      <div className="space-y-3 text-sm">
                        <div className="flex">
                          <span className="font-medium text-gray-700 w-32 flex-shrink-0">이름:</span>
                          <span className="text-gray-900">{selectedUser.name}</span>
                        </div>
                        <div className="flex">
                          <span className="font-medium text-gray-700 w-32 flex-shrink-0">이메일:</span>
                          <span className="text-gray-900">{selectedUser.email}</span>
                        </div>
                        {selectedUser.company && (
                          <div className="flex">
                            <span className="font-medium text-gray-700 w-32 flex-shrink-0">회사:</span>
                            <span className="text-gray-900">{selectedUser.company}</span>
                          </div>
                        )}
                        {selectedUser.position && (
                          <div className="flex">
                            <span className="font-medium text-gray-700 w-32 flex-shrink-0">직책:</span>
                            <span className="text-gray-900">{selectedUser.position}</span>
                          </div>
                        )}
                        {selectedUser.address && (
                          <div className="flex">
                            <span className="font-medium text-gray-700 w-32 flex-shrink-0">주소:</span>
                            <span className="text-gray-900">{selectedUser.address}</span>
                          </div>
                        )}
                        {selectedUser.website && (
                          <div className="flex">
                            <span className="font-medium text-gray-700 w-32 flex-shrink-0">웹사이트:</span>
                            <span className="text-gray-900">
                              <a href={selectedUser.website} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
                                {selectedUser.website}
                              </a>
                            </span>
                          </div>
                        )}
                        <div className="flex">
                          <span className="font-medium text-gray-700 w-32 flex-shrink-0">가입일:</span>
                          <span className="text-gray-900">{formatDateTime24(selectedUser.createdAt)}</span>
                        </div>
                        <div className="flex">
                          <span className="font-medium text-gray-700 w-32 flex-shrink-0">수정일:</span>
                          <span className="text-gray-900">{formatDateTime24(selectedUser.updatedAt)}</span>
                        </div>
                        <div className="flex">
                          <span className="font-medium text-gray-700 w-32 flex-shrink-0">최근 로그인:</span>
                          <span className="text-gray-900">
                            {selectedUser.lastLoginAt ? formatDateTime24(selectedUser.lastLoginAt) : '-'}
                          </span>
                        </div>
                        {selectedUser.deletedAt && (
                          <div className="flex">
                            <span className="font-medium text-gray-700 w-32 flex-shrink-0">삭제일:</span>
                            <span className="text-gray-900">{formatDateTime24(selectedUser.deletedAt)}</span>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="rounded-lg border border-gray-200 bg-white p-4 mb-4">
                      <div className="flex items-center justify-between gap-3 mb-3">
                        <h3 className="text-sm font-semibold text-gray-900">이용 권한 설정</h3>
                        <p className="text-xs text-gray-500">
                          {isProtectedMainAdminSelected
                            ? '메인 관리자 계정은 메뉴 권한을 수정할 수 없습니다.'
                            : '메뉴는 보여도 권한 없으면 진입 차단됩니다.'}
                        </p>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {getMenuAccessKeysForUi().map((key) => {
                          const checked = menuDraft.includes(key);
                          return (
                            <label
                              key={key}
                              className={`flex items-center gap-2 rounded-md border px-2.5 py-2 text-sm ${
                                checked
                                  ? 'border-blue-300 bg-blue-50 text-blue-800'
                                  : 'border-gray-200 bg-gray-50 text-gray-700'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => handleToggleMenu(key)}
                                disabled={isProtectedMainAdminSelected}
                                className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                              />
                              <span>{MENU_ACCESS_LABELS[key]}</span>
                            </label>
                          );
                        })}
                      </div>
                      <div className="mt-3">
                        <Button
                          variant={hasMenuChanges ? 'primary' : 'outline'}
                          size="sm"
                          onClick={handleSaveMenuAccess}
                          disabled={isProtectedMainAdminSelected || isSavingMenu || !hasMenuChanges}
                        >
                          {isProtectedMainAdminSelected
                            ? '수정 불가'
                            : isSavingMenu
                              ? '저장 중...'
                              : hasMenuChanges
                                ? '이용 권한 저장'
                                : '저장됨'}
                        </Button>
                      </div>
                    </div>
                  </div>

                <div className="flex justify-end gap-3">
                  <Button
                    variant="outline"
                    size="md"
                    onClick={handleIssueTempPassword}
                    disabled={selectedUser.deleted || isIssuingTempPassword}
                  >
                    {isIssuingTempPassword ? '발급 중...' : '임시 비밀번호 발급'}
                  </Button>
                  {!isProtectedMainAdminSelected && (
                    <Button
                      variant={selectedUser.isAdmin === true ? 'outline' : 'primary'}
                      size="md"
                      onClick={handleToggleAdminAccess}
                    >
                      {selectedUser.isAdmin === true ? '관리자 기능 해제' : '관리자 기능 부여'}
                    </Button>
                  )}
                  {selectedUser.approved === false && !selectedUser.deleted && (
                    <Button variant="primary" size="md" onClick={handleApproveUser}>
                      승인
                    </Button>
                  )}
                  {selectedUser.deleted ? (
                    <Button variant="primary" size="md" onClick={handleRestoreUser}>
                      회원 복구
                    </Button>
                  ) : !isProtectedMainAdminSelected ? (
                    <Button variant="danger" size="md" onClick={handleDeleteUser}>
                      회원 삭제
                    </Button>
                  ) : null}
                  <Button variant="outline" size="md" onClick={() => setSelectedUser(null)}>
                    닫기
                  </Button>
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-12 text-center min-h-[420px] flex items-center justify-center">
                <div>
                  <svg className="w-16 h-16 text-gray-400 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
                  </svg>
                  <p className="text-gray-500">회원을 선택하면 상세 정보와 메뉴 사용 권한을 설정할 수 있습니다.</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

