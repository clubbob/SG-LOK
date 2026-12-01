/** 화면·엑셀 수량 — 음수는 마이너스 뒤 공백 (예: - 600) */
export function formatValveQuantity(n: number): string {
  if (!Number.isFinite(n)) return '';
  const v = Math.trunc(n);
  if (v === 0) return '0';
  const abs = Math.abs(v).toLocaleString();
  return v < 0 ? `- ${abs}` : abs;
}

/** 조정·증감 — 양수는 +600, 음수는 - 600 */
export function formatValveSignedDelta(n: number): string {
  if (!Number.isFinite(n)) return '';
  const v = Math.trunc(n);
  if (v === 0) return '0';
  const abs = Math.abs(v).toLocaleString();
  if (v < 0) return `- ${abs}`;
  return `+${abs}`;
}