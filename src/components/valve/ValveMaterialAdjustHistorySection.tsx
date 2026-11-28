'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, orderBy, query, Timestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { ensureFirebaseAuthForAdmin } from '@/lib/ensureFirebaseAuthForAdmin';
import { formatYmdDateLabel } from '@/lib/dateInput';
import { formatDateTime24 } from '@/lib/utils';
import { VALVE_MATERIAL_MOVEMENT_ADJUST, VALVE_MATERIAL_RECEIPTS_COLLECTION } from '@/lib/valve/valveMaterialCategory';
import { VALVE_ASSEMBLY_LIST_HEADERS } from '@/lib/valve/valveProductComposition';
import type { ValveMaterialStockFilterOptions } from '@/lib/valve/valveMaterialStock';
import {
  filterReceiptRowsByStockOptions,
  groupValveMaterialReceiptListRows,
  parseValveMaterialReceiptSourceRow,
} from '@/lib/valve/valveMaterialReceiptList';

const ADJUST_HISTORY_LIMIT = 20;

type ValveMaterialAdjustHistorySectionProps = {
  stockFilter?: ValveMaterialStockFilterOptions;
  forAdmin?: boolean;
};

export function ValveMaterialAdjustHistorySection({
  stockFilter,
  forAdmin = false,
}: ValveMaterialAdjustHistorySectionProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rows, setRows] = useState<ReturnType<typeof parseValveMaterialReceiptSourceRow>[]>([]);

  useEffect(() => {
    if (!forAdmin) {
      setLoading(false);
      return;
    }

    let unsubscribe = () => {};

    const run = async () => {
      try {
        await ensureFirebaseAuthForAdmin();
      } catch (e) {
        console.error(e);
        setError('조정 내역을 불러오려면 관리자 로그인이 필요합니다.');
        setLoading(false);
        return;
      }

      const q = query(
        collection(db, VALVE_MATERIAL_RECEIPTS_COLLECTION),
        orderBy('createdAt', 'desc')
      );

      unsubscribe = onSnapshot(
        q,
        (snap) => {
          const adjustOnly = snap.docs
            .map((docSnap) => {
              const data = docSnap.data() as Record<string, unknown>;
              const createdAt = data.createdAt as Timestamp | undefined;
              const createdAtText = createdAt?.toDate()
                ? formatDateTime24(createdAt.toDate())
                : '-';
              const row = parseValveMaterialReceiptSourceRow(docSnap.id, data, createdAtText);
              return row.movementType === VALVE_MATERIAL_MOVEMENT_ADJUST ? row : null;
            })
            .filter((r): r is NonNullable<typeof r> => Boolean(r));
          setRows(adjustOnly);
          setLoading(false);
          setError('');
        },
        (err) => {
          console.error('조정 내역 조회 오류:', err);
          setRows([]);
          setError('조정 내역을 불러오지 못했습니다.');
          setLoading(false);
        }
      );
    };

    void run();
    return () => unsubscribe();
  }, [forAdmin]);

  const visibleRows = useMemo(() => {
    const filtered = stockFilter ? filterReceiptRowsByStockOptions(rows, stockFilter) : rows;
    return groupValveMaterialReceiptListRows(filtered).slice(0, ADJUST_HISTORY_LIMIT);
  }, [rows, stockFilter]);

  if (!forAdmin) return null;

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold text-gray-900">조정 내역</h2>
        <Link
          href="/admin/valve/materials?history=adjust"
          className="text-sm font-medium text-blue-600 hover:underline"
        >
          전체 조정 내역
        </Link>
      </div>
      <p className="mb-4 text-sm text-gray-600">
        재고 현황에서 저장한 조정이 최근 순으로 표시됩니다. 입·출고는 자재 입출고 내역에서 확인합니다.
      </p>

      {error && (
        <p className="mb-4 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <div className="py-8 text-center text-gray-600">조정 내역을 불러오는 중…</div>
      ) : visibleRows.length === 0 ? (
        <div className="py-8 text-center text-gray-500">등록된 조정 내역이 없습니다.</div>
      ) : (
        <div className="overflow-x-auto -mx-4 sm:mx-0">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">No.</th>
                <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">조정일</th>
                <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">
                  {VALVE_ASSEMBLY_LIST_HEADERS.valveType}
                </th>
                <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">
                  {VALVE_ASSEMBLY_LIST_HEADERS.body}
                </th>
                <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">
                  {VALVE_ASSEMBLY_LIST_HEADERS.insert}
                </th>
                <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">
                  {VALVE_ASSEMBLY_LIST_HEADERS.stem}
                </th>
                <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">
                  {VALVE_ASSEMBLY_LIST_HEADERS.handle}
                </th>
                <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">
                  {VALVE_ASSEMBLY_LIST_HEADERS.color}
                </th>
                <th className="px-4 py-3 text-right font-medium text-gray-700 whitespace-nowrap">조정 전</th>
                <th className="px-4 py-3 text-right font-medium text-gray-700 whitespace-nowrap">조정량</th>
                <th className="px-4 py-3 text-right font-medium text-gray-700 whitespace-nowrap">현재고</th>
                <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">사유</th>
                <th className="px-4 py-3 text-left font-medium text-gray-700 whitespace-nowrap">등록일시</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {visibleRows.map((row, index) => {
                const no = visibleRows.length - index;
                const cols = row.assembly;
                return (
                  <tr key={row.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-gray-900 tabular-nums">{no}</td>
                    <td className="px-4 py-3 text-gray-900 whitespace-nowrap">
                      {formatYmdDateLabel(row.receivedOn)}
                    </td>
                    <td className="px-4 py-3 text-gray-900 whitespace-nowrap">{cols.valveType}</td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{cols.body || '—'}</td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{cols.insert || '—'}</td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{cols.stem || '—'}</td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{cols.handle || '—'}</td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{cols.color || '—'}</td>
                    <td className="px-4 py-3 text-right text-gray-900 tabular-nums">
                      {row.balanceBefore != null ? row.balanceBefore.toLocaleString() : '—'}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-medium tabular-nums ${
                        row.balanceDelta > 0
                          ? 'text-blue-700'
                          : row.balanceDelta < 0
                            ? 'text-red-600'
                            : 'text-gray-700'
                      }`}
                    >
                      {row.balanceDelta > 0
                        ? `+${row.balanceDelta.toLocaleString()}`
                        : row.balanceDelta.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-blue-700 tabular-nums">
                      {row.balanceAfter != null ? row.balanceAfter.toLocaleString() : '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-600 max-w-[160px] truncate" title={row.memo}>
                      {row.memo || '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{row.createdAtText}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}