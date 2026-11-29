import { onAuthStateChanged, signInAnonymously, type User } from 'firebase/auth';
import { auth } from '@/lib/firebase';

/**
 * 관리자·Firestore 클라이언트 호출 전 비익명 Firebase 사용자 대기.
 * signInAnonymously 는 사용하지 않음 — 관리자 레이아웃이 익명을 로그아웃으로 처리합니다.
 */
export async function waitForFirebaseNonAnonymousUser(timeoutMs = 15_000): Promise<User> {
  const existing = auth.currentUser;
  if (existing && !existing.isAnonymous) return existing;

  return new Promise((resolve, reject) => {
    let unsub = () => {};
    const t = setTimeout(() => {
      unsub();
      const user = auth.currentUser;
      if (user && !user.isAnonymous) {
        resolve(user);
      } else {
        reject(new Error('Firebase 인증 대기 시간 초과'));
      }
    }, timeoutMs);

    unsub = onAuthStateChanged(auth, (user) => {
      if (user && !user.isAnonymous) {
        clearTimeout(t);
        unsub();
        resolve(user);
      }
    });
  });
}

/** @deprecated 이름 호환 — waitForFirebaseNonAnonymousUser 과 동일 */
export async function waitForFirebaseAuthUser(timeoutMs = 15_000): Promise<User> {
  return waitForFirebaseNonAnonymousUser(timeoutMs);
}

/** 관리자 화면 Firestore 쓰기 전 호출 (이메일 등 실제 사용자만) */
export async function ensureFirebaseAuthForAdmin(): Promise<void> {
  await waitForFirebaseNonAnonymousUser();
}

/**
 * 공개/일반 화면 Firestore 읽기 — 규칙이 auth != null 일 때만.
 * 관리자 메뉴에서는 사용하지 마세요.
 */
export async function ensureFirebaseAuthForPublicFirestore(): Promise<void> {
  if (auth.currentUser) return;

  try {
    await signInAnonymously(auth);
  } catch {
    // 익명 실패 시 onAuthStateChanged 로 대기
  }

  if (auth.currentUser) return;

  await new Promise<void>((resolve, reject) => {
    let unsub = () => {};
    const t = setTimeout(() => {
      unsub();
      reject(new Error('Firebase 인증 대기 시간 초과'));
    }, 15_000);

    unsub = onAuthStateChanged(auth, (user) => {
      if (user) {
        clearTimeout(t);
        unsub();
        resolve();
      }
    });
  });
}