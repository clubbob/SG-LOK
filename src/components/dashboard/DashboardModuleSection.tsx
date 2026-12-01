'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';

export type DashboardKpiMetric = {
  label: string;
  value: number | string;
  href?: string;
  /** 경고·대기 등 눈에 띄게 표시 */
  highlight?: 'warn' | 'default';
};

type DashboardModuleSectionProps = {
  title: string;
  mainHref: string;
  mainLinkLabel?: string;
  metrics: DashboardKpiMetric[];
  footnote?: ReactNode;
  className?: string;
  variant?: 'light' | 'dark';
};

function formatMetricValue(value: number | string): string {
  return typeof value === 'number' ? value.toLocaleString() : value;
}

function MetricCell({ metric, isDark }: { metric: DashboardKpiMetric; isDark: boolean }) {
  const numeric = typeof metric.value === 'number' ? metric.value : undefined;
  const isWarn = metric.highlight === 'warn' && typeof numeric === 'number' && numeric > 0;
  const valueCls = isWarn
    ? 'font-semibold text-rose-400'
    : isDark
      ? 'font-semibold text-white'
      : 'font-semibold text-gray-900';
  const labelCls = isDark ? 'text-xs text-slate-500 block mb-0.5' : 'text-xs text-gray-500 block mb-0.5';

  const inner = (
    <>
      <span className={labelCls}>{metric.label}</span>
      <span className={`text-lg sm:text-xl tabular-nums ${valueCls}`}>{formatMetricValue(metric.value)}</span>
    </>
  );

  if (metric.href) {
    return (
      <Link
        href={metric.href}
        className={
          isDark
            ? 'min-w-[4.5rem] sm:min-w-[5.5rem] px-2 py-1 rounded-lg hover:bg-white/10 transition-colors'
            : 'min-w-[4.5rem] sm:min-w-[5.5rem] px-2 py-1 rounded-md hover:bg-gray-50 transition-colors'
        }
      >
        {inner}
      </Link>
    );
  }

  return <div className="min-w-[4.5rem] sm:min-w-[5.5rem] px-2 py-1">{inner}</div>;
}

export function DashboardModuleSection({
  title,
  mainHref,
  mainLinkLabel = '현황 보기',
  metrics,
  footnote,
  className = '',
  variant = 'light',
}: DashboardModuleSectionProps) {
  const isDark = variant === 'dark';

  return (
    <div
      className={
        isDark
          ? `mb-3 rounded-xl border border-white/10 bg-white/[0.04] backdrop-blur-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ${className}`
          : `mb-3 bg-white rounded-lg border border-gray-200 shadow-sm ${className}`
      }
    >
      <div
        className={
          isDark
            ? 'flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10'
            : 'flex items-center justify-between gap-3 px-4 py-3 border-b border-gray-100'
        }
      >
        <h2 className={`text-sm font-semibold ${isDark ? 'text-slate-100' : 'text-gray-900'}`}>{title}</h2>
        <Link
          href={mainHref}
          className={
            isDark
              ? 'text-xs sm:text-sm text-sky-400 hover:text-sky-300 hover:underline shrink-0'
              : 'text-xs sm:text-sm text-blue-600 hover:text-blue-800 hover:underline shrink-0'
          }
        >
          {mainLinkLabel} →
        </Link>
      </div>
      <div className="px-2 sm:px-4 py-3 flex flex-wrap items-end gap-y-2">
        {metrics.map((metric, index) => (
          <div key={`${metric.label}-${index}`} className="flex items-end">
            {index > 0 && (
              <span
                className={`hidden sm:block w-px h-10 mx-1 sm:mx-2 mb-1 ${isDark ? 'bg-white/10' : 'bg-gray-200'}`}
                aria-hidden
              />
            )}
            <MetricCell metric={metric} isDark={isDark} />
          </div>
        ))}
      </div>
      {footnote ? (
        <div
          className={
            isDark
              ? 'px-4 pb-3 text-xs text-slate-500 border-t border-white/10 pt-2'
              : 'px-4 pb-3 text-xs text-gray-500 border-t border-gray-50 pt-2'
          }
        >
          {footnote}
        </div>
      ) : null}
    </div>
  );
}