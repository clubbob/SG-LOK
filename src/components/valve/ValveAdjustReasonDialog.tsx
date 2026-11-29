'use client';

import { Button } from '@/components/ui';

type ValveAdjustReasonDialogProps = {
  open: boolean;
  title?: string;
  text: string;
  onClose: () => void;
};

export function ValveAdjustReasonDialog({
  open,
  title = '조정 사유',
  text,
  onClose,
}: ValveAdjustReasonDialogProps) {
  if (!open) return null;

  const titleId = 'receipt-memo-dialog-title';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-lg border border-gray-200 bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={titleId} className="text-lg font-semibold text-gray-900 mb-3">
          {title}
        </h2>
        <p className="text-sm text-gray-800 whitespace-pre-wrap break-words max-h-[min(60vh,24rem)] overflow-y-auto">
          {text}
        </p>
        <div className="mt-4 flex justify-end">
          <Button type="button" onClick={onClose}>
            닫기
          </Button>
        </div>
      </div>
    </div>
  );
}

type ValveAdjustReasonCellProps = {
  memo: string;
  onOpen: (reason: string) => void;
  className?: string;
};

/** 목록 셀 — 「보기」만 표시, 클릭 시 팝업 */
export function ValveAdjustReasonCell({ memo, onOpen, className = '' }: ValveAdjustReasonCellProps) {
  const text = memo.trim();
  if (!text) {
    return <span className={`block w-full text-center ${className}`}>—</span>;
  }

  return (
    <button
      type="button"
      className={`mx-auto block text-blue-700 hover:text-blue-900 hover:underline text-xs whitespace-nowrap ${className}`}
      title="클릭하면 전체 내용을 볼 수 있습니다"
      onClick={() => onOpen(text)}
    >
      보기
    </button>
  );
}