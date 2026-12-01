'use client';

import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, orderBy, query, Timestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { ensureFirebaseAuthForAdmin } from '@/lib/ensureFirebaseAuthForAdmin';
import { formatReceiptDateTableLabel, formatReceiptDateTimeLabel } from '@/lib/dateInput';
import { formatDateTime24 } from '@/lib/utils';
import { VALVE_MATERIAL_MOVEMENT_ADJUST, VALVE_MATERIAL_RECEIPTS_COLLECTION } from '@/lib/valve/valveMaterialCategory';
import { VALVE_PRODUCT_COMPOSITION } from '@/lib/valve/valveProductComposition';
import type { ValveMaterialStockFilterOptions } from '@/lib/valve/valveMaterialStock';
import { categoryAssemblyColumnsToPartSpec } from '@/lib/valve/valveMaterialStock';
import { formatValveQuantity, formatValveSignedDelta } from '@/lib/valve/valveQuantityDisplay';
import {
  filterReceiptRowsByStockOptions,
  groupValveMaterialReceiptListRows,
  parseValveMaterialReceiptSourceRow,
} from '@/lib/valve/valveMaterialReceiptList';
import { ValveAdjustReasonCell, ValveAdjustReasonDialog } from '@/components/valve/ValveAdjustReasonDialog';
import {
  VALVE_RECEIPT_COLGROUP_ADJUST_PANEL_COMPACT,
  VALVE_RECEIPT_TABLE_TH,
  VALVE_TABLE_CLASS,
  VALVE_TABLE_SHELL,
  VALVE_TABLE_THEAD,
  VALVE_TABLE_CELL_ONE_LINE,
  valveReceiptTd,
  valveReceiptTh,
  valveReceiptThQty,
} from '@/lib/valve/valveMaterialReceiptHistoryTableClasses';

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
  const [viewAdjustReason, setViewAdjustReason] = useState<string | null>(null);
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
      <h2 className="mb-4 text-lg font-semibold text-gray-900">조정 내역</h2>
      <p className="mb-4 text-sm text-gray-600">
        재고 현황에서 저장한 조정이 최근 순으로 표시됩니다.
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
        <div className={VALVE_TABLE_SHELL}>
          <table className={VALVE_TABLE_CLASS}>
            <colgroup>
              {VALVE_RECEIPT_COLGROUP_ADJUST_PANEL_COMPACT.map((pct, i) => (
                <col key={i} style={{ width: `${pct}%` }} />
              ))}
            </colgroup>
            <thead className={VALVE_TABLE_THEAD}>
              <tr>
                <th className={`${VALVE_RECEIPT_TABLE_TH} text-left`}>No.</th>
                <th className={valveReceiptTh('date')}>조정일</th>
                <th className={valveReceiptTh('product')}>{VALVE_PRODUCT_COMPOSITION.valveType}</th>
                <th className={`${VALVE_RECEIPT_TABLE_TH} text-left`}>부품</th>
                <th className={`${VALVE_RECEIPT_TABLE_TH} text-left`}>사양</th>
                <th className={valveReceiptThQty()}>조정 전</th>
                <th className={valveReceiptThQty()}>조정</th>
                <th className={valveReceiptThQty()}>조정 후</th>
                <th className={valveReceiptTh('reason')}>사유</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {visibleRows.map((row, index) => {
                const no = visibleRows.length - index;
                const display = categoryAssemblyColumnsToPartSpec(row.assembly);
                return (
                  <tr key={row.id} className="hover:bg-gray-50/80">
                    <td className={valveReceiptTd('no', 'text-gray-900 whitespace-nowrap')}>{no}</td>
                    <td
                      className={valveReceiptTd('date', 'text-gray-900 whitespace-nowrap')}
                      title={formatReceiptDateTimeLabel(row.receivedOn)}
                    >
                      {formatReceiptDateTableLabel(row.receivedOn)}
                    </td>
                    <td
                      className={valveReceiptTd('product', 'text-gray-900')}
                      title={display.product}
                    >
                      {display.product}
                    </td>
                    <td
                      className={`${valveReceiptTd('product', 'text-gray-700 font-medium')} ${VALVE_TABLE_CELL_ONE_LINE}`}
                      title={display.part}
                    >
                      {display.part}
                    </td>
                    <td
                      className={`${valveReceiptTd('product', 'text-gray-600')} ${VALVE_TABLE_CELL_ONE_LINE}`}
                      title={display.spec}
                    >
                      {display.spec}
                    </td>
                    <td className={valveReceiptTd('qty', 'text-gray-900 whitespace-nowrap')}>
                      {row.balanceBefore != null ? formatValveQuantity(row.balanceBefore) : ''}
                    </td>
                    <td
                      className={valveReceiptTd(
                        'qty',
                        `font-medium whitespace-nowrap ${
                          row.balanceDelta > 0
                            ? 'text-blue-700'
                            : row.balanceDelta < 0
                              ? 'text-red-600'
                              : 'text-gray-700'
                        }`
                      )}
                    >
                      {formatValveSignedDelta(row.balanceDelta)}
                    </td>
                    <td className={valveReceiptTd('qty', 'font-medium text-blue-700 whitespace-nowrap')}>
                      {row.balanceAfter != null ? formatValveQuantity(row.balanceAfter) : ''}
                    </td>
                    <td className={valveReceiptTd('reason', 'text-gray-600')}>
                      <ValveAdjustReasonCell memo={row.memo} onOpen={setViewAdjustReason} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ValveAdjustReasonDialog
        open={viewAdjustReason != null}
        text={viewAdjustReason ?? ''}
        onClose={() => setViewAdjustReason(null)}
      />
    </div>
  );
}