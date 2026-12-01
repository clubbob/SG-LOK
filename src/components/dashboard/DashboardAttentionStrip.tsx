'use client';

import Link from 'next/link';

export type DashboardAttentionItem = {
  label: string;
  value: number;
  href: string;
};

type DashboardAttentionStripProps = {
  items: DashboardAttentionItem[];
  loading?: boolean;
  variant?: 'light' | 'dark';
};

export function DashboardAttentionStrip({ items, loading, variant = 'light' }: DashboardAttentionStripProps) {
  const visible = items.filter((item) => item.value > 0);
  const isDark = variant === 'dark';

  if (loading) {
    return (
      <div
        className={
          isDark
            ? 'mb-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-slate-400'
            : 'mb-4 rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-500'
        }
      >
        통계 불러오는 중…
      </div>
    );
  }

  if (visible.length === 0) {
    return (
      <div
        className={
          isDark
            ? 'mb-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200 shadow-[0_0_20px_rgba(52,211,153,0.15)]'
            : 'mb-4 rounded-lg border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-sm text-emerald-900'
        }
      >
        지금 확인이 필요한 항목이 없습니다.
      </div>
    );
  }

  return (
    <div
      className={
        isDark
          ? 'mb-4 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 shadow-[0_0_24px_rgba(251,191,36,0.12)]'
          : 'mb-4 rounded-lg border border-amber-200 bg-amber-50/90 px-4 py-3'
      }
    >
      <p
        className={
          isDark
            ? 'text-xs font-semibold text-amber-200 uppercase tracking-wide mb-2'
            : 'text-xs font-semibold text-amber-900 uppercase tracking-wide mb-2'
        }
      >
        확인 필요
      </p>
      <ul className="flex flex-col sm:flex-row sm:flex-wrap gap-2 sm:gap-4">
        {visible.map((item) => (
          <li key={item.href + item.label}>
            <Link
              href={item.href}
              className={
                isDark
                  ? 'inline-flex items-baseline gap-2 text-sm text-slate-200 hover:text-sky-300 rounded-lg px-2 py-1 -mx-2 hover:bg-white/10 transition-colors'
                  : 'inline-flex items-baseline gap-2 text-sm text-gray-900 hover:text-blue-700 rounded-md px-2 py-1 -mx-2 hover:bg-white/60 transition-colors'
              }
            >
              <span className={`font-semibold tabular-nums ${isDark ? 'text-rose-300' : 'text-rose-700'}`}>
                {item.value.toLocaleString()}
              </span>
              <span>{item.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}