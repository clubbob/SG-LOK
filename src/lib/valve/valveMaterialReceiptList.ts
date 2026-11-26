/** 입·출고일(YYYY-MM-DD) 기준 기간 포함 여부. from/to 비우면 해당쪽 무제한 */
export function receiptOnInDateRange(
  receivedOn: string,
  from: string,
  to: string
): boolean {
  const day = receivedOn.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return false;
  }
  let start = from.trim();
  let end = to.trim();
  if (start && end && start > end) {
    [start, end] = [end, start];
  }
  if (start && day < start) return false;
  if (end && day > end) return false;
  return true;
}