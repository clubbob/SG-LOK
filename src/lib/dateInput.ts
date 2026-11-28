/**
 * `<input type="date">` 공통 스타일.
 * - 연·월·일 텍스트는 왼쪽에 두고, 달력 아이콘은 오른쪽 기본 크기.
 * - 필드 전체 클릭은 DateInput 등에서 showPicker로 처리 (아이콘 전체 덮기 금지).
 */
export const DATE_INPUT_PICKER_CLASS =
  'relative cursor-pointer text-gray-900 pr-9 [&::-webkit-datetime-edit-fields-wrapper]:text-gray-900 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:right-2 [&::-webkit-calendar-picker-indicator]:top-1/2 [&::-webkit-calendar-picker-indicator]:-translate-y-1/2 [&::-webkit-calendar-picker-indicator]:m-0 [&::-webkit-calendar-picker-indicator]:cursor-pointer';

export function tryOpenDatePicker(el: HTMLInputElement): void {
  if (el.disabled || el.readOnly) return;
  if (typeof el.showPicker === 'function') {
    try {
      el.showPicker();
    } catch {
      // 사용자 제스처 없음·브라우저 거부 등
    }
  }
}

export function mergeDatePickerOpenHandlers(
  el: HTMLInputElement,
  prevented: boolean
): void {
  if (!prevented) {
    tryOpenDatePicker(el);
  }
}

/** `<input type="date">` 값 — 로컬 날짜 기준 YYYY-MM-DD */
export function toLocalDateInputValue(date: Date = new Date()): string {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** 완료일 등 — 오늘 이후 선택 불가용 max */
export function todayLocalDateInputMax(): string {
  return toLocalDateInputValue(new Date());
}

/** YYYY-MM-DD → 목록용 한국어 날짜 (타임존 변경 없이) */
export function formatYmdDateLabel(value: string): string {
  const m = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return value.trim() || '—';
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (!Number.isFinite(year) || month < 1 || month > 12 || day < 1 || day > 31) {
    return value.trim() || '—';
  }
  return `${year}년 ${month}월 ${day}일`;
}

/** YYYY-MM-DD 문자열이 오늘(로컬)보다 이후인지 */
export function isDateInputAfterToday(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  return trimmed > todayLocalDateInputMax();
}
