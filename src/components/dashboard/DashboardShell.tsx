'use client';

import type { ReactNode } from 'react';

type DashboardShellProps = {
  children: ReactNode;
  hero?: ReactNode;
};

export function DashboardShell({ children, hero }: DashboardShellProps) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-700/60 bg-gradient-to-br from-slate-950 via-[#0f172a] to-blue-950 shadow-[0_0_40px_rgba(56,189,248,0.08)]">
      <div
        className="pointer-events-none absolute inset-0 opacity-40"
        aria-hidden
        style={{
          backgroundImage:
            'linear-gradient(rgba(148,163,184,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.07) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />
      <div
        className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-sky-500/20 blur-3xl"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -bottom-16 -left-16 h-48 w-48 rounded-full bg-violet-600/20 blur-3xl"
        aria-hidden
      />
      <div className="relative z-[1] p-4 sm:p-6">
        {hero}
        {children}
      </div>
    </div>
  );
}