/**
 * `<input type="date">` 공통 스타일.
 * - 연·월·일 텍스트는 그대로 보이고, 투명 picker 영역으로 필드 전체 클릭 시 네이티브 달력.
 * - showPicker는 보조(Edge·Firefox 등); WebKit은 indicator 클릭으로 열림.
 */
export const DATE_INPUT_PICKER_CLASS =
  'relative cursor-pointer text-gray-900 [&::-webkit-datetime-edit-fields-wrapper]:text-gray-900 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:z-[1] [&::-webkit-calendar-picker-indicator]:m-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0';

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

/** YYYY-MM-DD → 테이블용 짧은 날짜 (title에 formatYmdDateLabel 권장) */
export function formatYmdDateTableLabel(value: string): string {
  const m = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return value.trim() || '—';
  return `${m[1].slice(2)}.${m[2]}.${m[3]}`;
}

/** `<input type="datetime-local">` 값 — 로컬 기준 YYYY-MM-DDTHH:mm */
export function toLocalDateTimeInputValue(date: Date = new Date()): string {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const day = toLocalDateInputValue(d);
  const hour = String(d.getHours()).padStart(2, '0');
  const minute = String(d.getMinutes()).padStart(2, '0');
  return `${day}T${hour}:${minute}`;
}

/** 저장값(날짜만·일시) → datetime-local 입력값 */
export function toDateTimeLocalInputValue(value: string): string {
  const t = value.trim();
  if (!t || t === '-') return '';
  const withTime = t.match(/^(\d{4}-\d{2}-\d{2})[T\s](\d{2}):(\d{2})/);
  if (withTime) return `${withTime[1]}T${withTime[2]}:${withTime[3]}`;
  const dateOnly = t.match(/^(\d{4}-\d{2}-\d{2})/);
  if (dateOnly) return `${dateOnly[1]}T00:00`;
  return t;
}

/** 입·출·조정 일 — 테이블용 (YY.MM.DD, 시간 제외) */
export function formatReceiptDateTableLabel(value: string): string {
  const local = toDateTimeLocalInputValue(value);
  const m = local.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1].slice(2)}.${m[2]}.${m[3]}`;
  return formatYmdDateTableLabel(value);
}

/** 입·출·조정 일시 — 테이블용 (YY.MM.DD HH:mm) */
export function formatReceiptDateTimeTableLabel(value: string): string {
  const local = toDateTimeLocalInputValue(value);
  const m = local.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (m) return `${m[1].slice(2)}.${m[2]}.${m[3]} ${m[4]}:${m[5]}`;
  return formatYmdDateTableLabel(value);
}

/** 입·출·조정 일시 — 툴팁용 */
export function formatReceiptDateTimeLabel(value: string): string {
  const local = toDateTimeLocalInputValue(value);
  const m = local.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return formatYmdDateLabel(value);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  return `${year}년 ${month}월 ${day}일 ${m[4]}:${m[5]}`;
}

/** YYYY-MM-DD 문자열이 오늘(로컬)보다 이후인지 */
export function isDateInputAfterToday(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  return trimmed > todayLocalDateInputMax();
}
