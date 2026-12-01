'use client';

import * as XLSX from 'xlsx';
import { VALVE_PRODUCT_COMPOSITION } from '@/lib/valve/valveProductComposition';
import {
  valveMaterialStockAdjustmentNet,
  valveMaterialStockRowTableDisplay,
  type ValveMaterialStockRow,
} from '@/lib/valve/valveMaterialStock';
import {
  formatValveExcelPrintedAt,
  valveExcelFilenamePrefix,
  valveExcelSheetWithMetaRows,
} from '@/lib/valve/valveExcelExportMeta';


/** 화면 재고 목록과 동일한 열 — 현재 검색·필터 결과 전체(페이지 구분 없음) */
export function downloadValveMaterialStockXlsx(rows: ValveMaterialStockRow[], filename?: string) {
  const data = rows.map((row, index) => {
    const display = valveMaterialStockRowTableDisplay(row);
    const adjustmentNet = valveMaterialStockAdjustmentNet(row);
    return {
      No: rows.length - index,
      [VALVE_PRODUCT_COMPOSITION.valveType]: display.product,
      부품: display.part,
      사양: display.spec,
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