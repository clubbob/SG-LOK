import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

// Tailwind CSS 클래스 병합 유틸리티
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** 고객사명 등: 영문 소문자 입력 시 대문자로 (한글·숫자·기호는 유지) */
export function normalizeCustomerNameInput(value: string): string {
  return value.replace(/[a-z]/g, (ch) => ch.toUpperCase());
}

// 날짜 포맷팅 유틸리티
export function formatDate(date: Date | string): string {
  const d = new Date(date);
  return d.toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

// 간단한 날짜 포맷팅 (YY/MM/DD)
export function formatDateShort(date: Date | string): string {
  const d = new Date(date);
  const year = String(d.getFullYear()).slice(-2); // 연도 마지막 2자리만 사용
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}/${month}/${day}`;
}

export function formatDateTime(date: Date | string): string {
  const d = new Date(date);
  return d.toLocaleString('ko-KR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// 24시간 기준 날짜/시간 포맷
export function formatDateTime24(date: Date | string): string {
  const d = new Date(date);
  return d.toLocaleString('ko-KR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/** formatDateTime24 등 한국어 목록 문자열 → 테이블용 짧은 표기 */
export function formatKoDateTimeTableLabel(text: string): string {
  const trimmed = text.trim();
  const m = trimmed.match(/^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*(\d{1,2}):(\d{2})/);
  if (m) {
    const yy = m[1].slice(2);
    const mm = m[2].padStart(2, '0');
    const dd = m[3].padStart(2, '0');
    return `${yy}.${mm}.${dd} ${m[4]}:${m[5]}`;
  }
  return trimmed || '—';
}

// 날짜 유효성 검사
export function isValidDate(date: string): boolean {
  const d = new Date(date);
  return d instanceof Date && !isNaN(d.getTime());
}

// 문자열 길이 제한
export function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength) + '...';
}

// 금액 포맷팅
export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('ko-KR', {
    style: 'currency',
    currency: 'KRW',
  }).format(amount);
}

// UUID 생성 (간단한 버전)
export function generateId(): string {
  return Math.random().toString(36).substr(2, 9) + Date.now().toString(36);
}

// 디바운스 함수
export function debounce<T extends (...args: unknown[]) => unknown>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: NodeJS.Timeout;
  return (...args: Parameters<T>) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
}

/** 빈 문자열·잘못된 JSON 파싱 시 fallback (Unexpected end of JSON input 방지) */
export function parseJsonSafe<T>(text: string | null | undefined, fallback: T | null = null): T | null {
  if (text == null || !String(text).trim()) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

export async function readResponseJsonSafe<T>(res: Response): Promise<T | null> {
  try {
    const text = await res.text();
    return parseJsonSafe<T>(text, null);
  } catch {
    return null;
  }
}

// 로컬 스토리지 유틸리티
export const storage = {
  get: <T>(key: string, defaultValue?: T): T | null => {
    try {
      const item = localStorage.getItem(key);
      return parseJsonSafe<T>(item, defaultValue ?? null);
    } catch {
      return defaultValue ?? null;
    }
  },
  set: <T>(key: string, value: T): void => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // 에러 무시
    }
  },
  remove: (key: string): void => {
    try {
      localStorage.removeItem(key);
    } catch {
      // 에러 무시
    }
  },
};

