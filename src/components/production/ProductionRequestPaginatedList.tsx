'use client';

import React from 'react';
import type { ProductionRequestListRow } from '@/lib/production/productionRequestDisplay';
import {
  countProductionListRowGroups,
  getProductionListRowGroupKey,
  getProductionListRowGroupLabel,
  listRowNumberForPageDisplay,
  type ProductionRequestListViewTab,
} from '@/lib/production/productionRequestListView';
import {
  getListSummaryColumnCount,
  LIST_SUMMARY_COLGROUP,
  LIST_SUMMARY_COLGROUP_WITH_SELECTION,
  listSummaryActionsThClass,
  listSummaryThClass,
} from '@/components/production/productionRequestStatusTableStyles';
import { Button } from '@/components/ui';

export type ProductionRequestGroupSummaryPdfProps = {
  exportingGroupKey: string | null;
  disabled?: boolean;
  onExport: (params: {
    groupKey: string;
    groupLabel: string;
    groupBy: Extract<ProductionRequestListViewTab, 'by_product_group' | 'by_machine'>;
  }) => void;
};

export type ProductionRequestListSelectionProps = {
  selectedRowKeys: Set<string>;
  onToggleRowKey: (rowKey: string, checked: boolean) => void;
  allSelected: boolean;
  someSelected: boolean;
  onToggleAll: (checked: boolean) => void;
  disabled?: boolean;
};

const SUMMARY_HEADERS = [
  'No',
  '요청일',
  '고객사명',
  '제품코드',
  '생산요청',
  '완료요청일',
  '생산계획',
  '최근완료 (수량)',
  '상세',
  '상태',
  '작업',
] as const;

export function ProductionRequestPaginatedList({
  viewTab,
  displayedListRows,
  allRowsForView,
  currentPage,
  itemsPerPage,
  renderTableRow,
  selection,
  groupSummaryPdf,
}: {
  viewTab: ProductionRequestListViewTab;
  displayedListRows: ProductionRequestListRow[];
  allRowsForView: ProductionRequestListRow[];
  currentPage: number;
  itemsPerPage: number;
  renderTableRow: (
    listRow: ProductionRequestListRow,
    rowNumber: number,
    selectionProps?: { checked: boolean; disabled: boolean; onCheckedChange: (checked: boolean) => void }
  ) => React.ReactNode;
  selection?: ProductionRequestListSelectionProps;
  groupSummaryPdf?: ProductionRequestGroupSummaryPdfProps;
}) {
  const withSelection = Boolean(selection);
  const columnCount = getListSummaryColumnCount(withSelection);
  const groupCounts = React.useMemo(
    () => countProductionListRowGroups(allRowsForView, viewTab),
    [allRowsForView, viewTab]
  );

  let groupHeaderIndex = 0;

  return (
    <div className="w-full overflow-x-auto overflow-y-visible rounded-lg border-2 border-slate-400 bg-white shadow-sm [scrollbar-gutter:stable]">
      <table className="w-full min-w-[72rem] table-fixed border-collapse border-slate-400 text-left">
        {withSelection ? LIST_SUMMARY_COLGROUP_WITH_SELECTION : LIST_SUMMARY_COLGROUP}
        <caption className="sr-only">생산요청 현황 목록</caption>
        <thead>
          <tr>
            {withSelection && selection ? (
              <th scope="col" className={listSummaryThClass}>
                <span className="sr-only">선택</span>
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 rounded border-gray-300"
                  checked={selection.allSelected}
                  disabled={selection.disabled || allRowsForView.length === 0}
                  ref={(el) => {
                    if (el) el.indeterminate = selection.someSelected;
                  }}
                  onChange={(e) => selection.onToggleAll(e.target.checked)}
                  aria-label="조회 결과 전체 선택"
                />
              </th>
            ) : null}
            {SUMMARY_HEADERS.map((label, index) => (
              <th
                key={label}
                scope="col"
                className={
                  label === '작업'
                    ? listSummaryActionsThClass
                    : `${listSummaryThClass} ${index === 0 ? 'w-12' : ''}`
                }
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {displayedListRows.map((listRow, idx) => {
            const rowNumber = listRowNumberForPageDisplay(
              idx,
              currentPage,
              itemsPerPage,
              displayedListRows.length,
              viewTab
            );

            const groupKey =
              viewTab !== 'by_request' ? getProductionListRowGroupKey(listRow, viewTab) : '';
            const prevKey =
              idx > 0 && viewTab !== 'by_request'
                ? getProductionListRowGroupKey(displayedListRows[idx - 1], viewTab)
                : null;
            const showGroupHeader = Boolean(groupKey && groupKey !== prevKey);
            const groupCount = groupKey ? groupCounts.get(groupKey) ?? 0 : 0;

            const groupLabel = getProductionListRowGroupLabel(listRow, viewTab);
            return (
              <React.Fragment key={`${listRow.rowKey}-${viewTab}`}>
                {showGroupHeader ? (
                  <tr
                    key={`group-${groupKey}-${groupHeaderIndex++}`}
                    className="bg-slate-50"
                  >
                    <td
                      colSpan={columnCount}
                      className="border border-slate-400 px-3 py-2 text-sm font-bold uppercase tracking-wide text-gray-900"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span>{groupLabel}</span>
                          <span className="ml-2 text-xs font-medium text-gray-500 tabular-nums normal-case">
                            {groupCount}건
                          </span>
                        </div>
                        {(viewTab === 'by_product_group' || viewTab === 'by_machine') &&
                        groupSummaryPdf &&
                        groupKey ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 shrink-0 bg-white px-2.5 text-xs font-semibold normal-case"
                            disabled={
                              groupSummaryPdf.disabled ||
                              Boolean(groupSummaryPdf.exportingGroupKey)
                            }
                            onClick={() =>
                              groupSummaryPdf.onExport({
                                groupKey,
                                groupLabel,
                                groupBy: viewTab,
                              })
                            }
                          >
                            {groupSummaryPdf.exportingGroupKey === groupKey
                              ? 'PDF 생성 중…'
                              : 'PDF 생성'}
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ) : null}
                {renderTableRow(
                  listRow,
                  rowNumber,
                  withSelection && selection
                    ? {
                        checked: selection.selectedRowKeys.has(listRow.rowKey),
                        disabled: Boolean(selection.disabled),
                        onCheckedChange: (checked) =>
                          selection.onToggleRowKey(listRow.rowKey, checked),
                      }
                    : undefined
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
