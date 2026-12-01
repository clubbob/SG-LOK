import type { WorkSheet } from 'xlsx';
import * as XLSX from 'xlsx';

/** 엑셀 상단 출력일 — 자재·조립 등 공통 */
export function formatValveExcelPrintedAt(date: Date): string {
  return date.toLocaleString('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function valveExcelSheetWithMetaRows(
  data: object[],
  metaRows: (string | number)[][]
): WorkSheet {
  const dataStartRow = metaRows.length + 2;
  const ws = XLSX.utils.aoa_to_sheet(metaRows);
  XLSX.utils.sheet_add_json(ws, data, { origin: `A${dataStartRow}`, skipHeader: false });
  return ws;
}

export function valveExcelFilenamePrefix(exportedAt: Date, prefix: string): string {
  const y = exportedAt.getFullYear();
  const m = String(exportedAt.getMonth() + 1).padStart(2, '0');
  const day = String(exportedAt.getDate()).padStart(2, '0');
  const h = String(exportedAt.getHours()).padStart(2, '0');
  const min = String(exportedAt.getMinutes()).padStart(2, '0');
  return `${prefix}_${y}${m}${day}_${h}${min}.xlsx`;
}