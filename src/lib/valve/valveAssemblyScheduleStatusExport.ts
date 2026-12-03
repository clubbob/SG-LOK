'use client';

import * as XLSX from 'xlsx';
import {
  assemblyScheduleCompletedQuantity,
  assemblyScheduleRemainingQuantity,
  completionRowRemainingQuantity,
  completionRowUncompletedBeforeEntry,
  type ValveAssemblyCompletion,
} from '@/lib/valve/valveAssemblyCompletion';
import {
  VALVE_ASSEMBLY_REASON_LABELS,
  type ValveAssemblySchedule,
} from '@/lib/valve/valveAssemblySchedule';
import type { ValveMaterialCategory } from '@/lib/valve/valveMaterialCategory';
import {
  formatValveExcelPrintedAt,
  valveExcelFilenamePrefix,
  valveExcelSheetWithMetaRows,
} from '@/lib/valve/valveExcelExportMeta';
import {
  VALVE_ASSEMBLY_LIST_HEADERS,
} from '@/lib/valve/valveProductComposition';
import { assemblyScheduleSpecPartCells } from '@/lib/valve/valveMaterialStock';

const PLAN_LIST_TITLE = '조립 계획 목록';
const COMPLETION_LIST_TITLE = '조립 완료 목록';

function categoryLabel(items: ValveMaterialCategory[], id: string | null | undefined): string {
  if (!id) return '';
  return items.find((c) => c.id === id)?.label ?? '';
}

function formatCreatedDateCompact(ms: number): string {
  if (!ms) return '';
  const d = new Date(ms);
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yy}.${mm}.${dd}`;
}

function formatPlanDateCompact(ymd: string): string {
  const s = ymd.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s || '';
  return `${s.slice(2, 4)}.${s.slice(5, 7)}.${s.slice(8, 10)}`;
}

function legacySpecLabel(items: ValveMaterialCategory[], row: ValveAssemblySchedule): string {
  const parts = [
    categoryLabel(items, row.secondaryCategoryId),
    categoryLabel(items, row.tertiaryCategoryId),
    categoryLabel(items, row.quaternaryCategoryId),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' / ') : '';
}

function completionFilterLabel(from: string, to: string): string {
  const f = from.trim();
  const t = to.trim();
  if (!f && !t) return '전체';
  if (f && t) return `${f} ~ ${t}`;
  if (f) return `${f} 이후`;
  return `${t} 이전`;
}

export type ValveAssemblyScheduleStatusExportOptions = {
  lineTabLabel: string;
  completionFilterFrom: string;
  completionFilterTo: string;
  primaryCategories: ValveMaterialCategory[];
  allCategories: ValveMaterialCategory[];
};

function buildPlanExportRows(
  schedules: ValveAssemblySchedule[],
  primaryCategories: ValveMaterialCategory[],
  allCategories: ValveMaterialCategory[]
): object[] {
  const H = VALVE_ASSEMBLY_LIST_HEADERS;
  return schedules.map((row, index) => {
    const completed = assemblyScheduleCompletedQuantity(row);
    const remaining = assemblyScheduleRemainingQuantity(row);
    const specParts = assemblyScheduleSpecPartCells({
      body: row.bodyCategoryId
        ? categoryLabel(allCategories, row.bodyCategoryId)
        : legacySpecLabel(allCategories, row),
      insert: row.insertCategoryId ? categoryLabel(allCategories, row.insertCategoryId) : '',
      ball: row.ballCategoryId ? categoryLabel(allCategories, row.ballCategoryId) : '',
      stem: row.stemCategoryId ? categoryLabel(allCategories, row.stemCategoryId) : '',
      moodBolt: row.moodBoltCategoryId ? categoryLabel(allCategories, row.moodBoltCategoryId) : '',
      handle: row.handleCategoryId ? categoryLabel(allCategories, row.handleCategoryId) : '',
      color: row.handleColorCategoryId ? categoryLabel(allCategories, row.handleColorCategoryId) : '',
    });
    return {
      No: index + 1,
      등록일: formatCreatedDateCompact(row.createdAtMs),
      목적: VALVE_ASSEMBLY_REASON_LABELS[row.reason],
      고객사: row.customerOrderRef,
      [H.valveType]: categoryLabel(primaryCategories, row.primaryCategoryId),
      '제품 코드': row.valveModel,
      계획: row.quantity,
      완료: completed,
      잔여: remaining,
      [H.body]: specParts.body,
      [H.insert]: specParts.insert,
      [H.ball]: specParts.ball,
      [H.stem]: specParts.stem,
      [H.moodBolt]: specParts.moodBolt,
      [H.handle]: specParts.handle,
      [H.color]: specParts.color,
      시작: formatPlanDateCompact(row.plannedDateStart || row.plannedDate),
      종료: formatPlanDateCompact(row.plannedDateEnd),
      비고: row.memo.trim(),
    };
  });
}

function buildCompletionExportRows(
  completions: ValveAssemblyCompletion[],
  scheduleById: Map<string, ValveAssemblySchedule>
): object[] {
  return completions.map((row, index) => {
    const schedule = scheduleById.get(row.assemblyScheduleId);
    return {
      No: index + 1,
      '완료 등록일': row.completedOn ? formatPlanDateCompact(row.completedOn) : '',
      목적: VALVE_ASSEMBLY_REASON_LABELS[row.reason],
      고객사: row.customerOrderRef,
      '제품 코드': row.valveModel,
      미완료: completionRowUncompletedBeforeEntry(row, schedule),
      완료: row.quantity,
      잔여: completionRowRemainingQuantity(row, schedule),
      비고: row.memo.trim(),
    };
  });
}

function writeValveStatusSectionXlsx(
  title: string,
  sheetName: string,
  data: object[],
  extraMeta: (string | number)[][],
  filePrefix: string,
  filename?: string
) {
  const exportedAt = new Date();
  const meta: (string | number)[][] = [
    [title],
    ['출력일', formatValveExcelPrintedAt(exportedAt)],
    ...extraMeta,
  ];
  const ws = valveExcelSheetWithMetaRows(data, meta);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  const out = filename?.trim() || valveExcelFilenamePrefix(exportedAt, filePrefix);
  XLSX.writeFile(wb, out.endsWith('.xlsx') ? out : `${out}.xlsx`);
}

/** 조립 계획 목록만 — 화면 탭·필터 반영 */
export function downloadValveAssemblyPlanListXlsx(
  schedules: ValveAssemblySchedule[],
  options: Pick<ValveAssemblyScheduleStatusExportOptions, 'lineTabLabel' | 'primaryCategories' | 'allCategories'>,
  filename?: string
) {
  const data = buildPlanExportRows(schedules, options.primaryCategories, options.allCategories);
  writeValveStatusSectionXlsx(
    PLAN_LIST_TITLE,
    '조립계획',
    data,
    [['조회 탭', options.lineTabLabel]],
    'valve_assembly_plan_list',
    filename
  );
}

/** 조립 완료 목록만 — 화면 탭·완료일 필터 반영 */
export function downloadValveAssemblyCompletionListXlsx(
  completions: ValveAssemblyCompletion[],
  scheduleById: Map<string, ValveAssemblySchedule>,
  options: ValveAssemblyScheduleStatusExportOptions,
  filename?: string
) {
  const data = buildCompletionExportRows(completions, scheduleById);
  writeValveStatusSectionXlsx(
    COMPLETION_LIST_TITLE,
    '조립완료',
    data,
    [
      ['조회 탭', options.lineTabLabel],
      ['완료일 필터', completionFilterLabel(options.completionFilterFrom, options.completionFilterTo)],
    ],
    'valve_assembly_completion_list',
    filename
  );
}