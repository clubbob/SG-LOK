'use client';

import { cn } from '@/lib/utils';

type ValveCenteredFeedbackBannerProps = {
  variant: 'success' | 'error';
  message: string;
  className?: string;
};

/** 자재·조립 등 관리 화면 공통 — 가운데 정렬 안내 박스 */
export function ValveCenteredFeedbackBanner({
  variant,
  message,
  className,
}: ValveCenteredFeedbackBannerProps) {
  const tone =
    variant === 'success'
      ? 'border-green-200 bg-green-50 text-green-800'
      : 'border-red-200 bg-red-50 text-red-800';

  return (
    <p
      className={cn(
        'w-full max-w-xl rounded-lg border px-4 py-3 text-center text-sm font-medium shadow-sm',
        tone,
        className
      )}
      role={variant === 'error' ? 'alert' : 'status'}
    >
      {message}
    </p>
  );
}

type ValveCenteredFeedbackStackProps = {
  error?: string;
  success?: string;
  className?: string;
};

export function ValveCenteredFeedbackStack({
  error,
  success,
  className,
}: ValveCenteredFeedbackStackProps) {
  if (!error?.trim() && !success?.trim()) return null;

  return (
    <div className={cn('flex flex-col items-center gap-2 px-2', className)}>
      {error?.trim() ? <ValveCenteredFeedbackBanner variant="error" message={error.trim()} /> : null}
      {success?.trim() ? (
        <ValveCenteredFeedbackBanner variant="success" message={success.trim()} />
      ) : null}
    </div>
  );
}