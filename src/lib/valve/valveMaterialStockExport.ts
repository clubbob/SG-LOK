'use client';

import * as XLSX from 'xlsx';
import { receiptLabelsToAssemblyColumns } from '@/lib/valve/valveMaterialCategoryAssemblyUi';
import { VALVE_ASSEMBLY_LIST_HEADERS } from '@/lib/valve/valveProductComposition';
import { valveMaterialStockAdjustmentNet, type ValveMaterialStockRow } from '@/lib/valve/valveMaterialStock';
import {
  formatValveExcelPrintedAt,
  valveExcelFilenamePrefix,
  valveExcelSheetWithMetaRows,
} from '@/lib/valve/valveExcelExportMeta';


/** 화면 재고 목록과 동일한 열 — 현재 검색·필터 결과 전체(페이지 구분 없음) */
export function downloadValveMaterialStockXlsx(rows: ValveMaterialStockRow[], filename?: string) {
  const data = rows.map((row, index) => {
    const cols = receiptLabelsToAssemblyColumns(
      row.primaryCategory,
      row.secondaryCategory,
      row.tertiaryCategory,
      row.quaternaryCategory
    );
    const adjustmentNet = valveMaterialStockAdjustmentNet(row);
    return {
      No: rows.length - index,
      [VALVE_ASSEMBLY_LIST_HEADERS.valveType]: cols.valveType || '',
      [VALVE_ASSEMBLY_LIST_HEADERS.body]: cols.body || '',
      [VALVE_ASSEMBLY_LIST_HEADERS.insert]: cols.insert || '',
      [VALVE_ASSEMBLY_LIST_HEADERS.ball]: cols.ball || '',
      [VALVE_ASSEMBLY_LIST_HEADERS.stem]: cols.stem || '',
      [VALVE_ASSEMBLY_LIST_HEADERS.handle]: cols.handle || '',
      [VALVE_ASSEMBLY_LIST_HEADERS.color]: cols.color || '',
      입고: row.inboundTotal,
      출고: row.outboundTotal,
      조정합계: adjustmentNet,
      현재고: row.balance,
    };
  });

  const exportedAt = new Date();
  const ws = valveExcelSheetWithMetaRows(data, [
    ['자재 재고 현황'],
    ['출력일', formatValveExcelPrintedAt(exportedAt)],
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '자재재고');
  const out = filename?.trim() || valveExcelFilenamePrefix(exportedAt, 'valve_material_stock');
  XLSX.writeFile(wb, out.endsWith('.xlsx') ? out : `${out}.xlsx`);
}