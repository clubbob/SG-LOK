'use client';

import Link from 'next/link';

type DashboardRingGaugeProps = {
  label: string;
  value: number;
  max: number;
  href?: string;
  suffix?: string;
  tone?: 'sky' | 'violet' | 'emerald' | 'amber';
};

const toneStroke: Record<NonNullable<DashboardRingGaugeProps['tone']>, string> = {
  sky: '#38bdf8',
  violet: '#a78bfa',
  emerald: '#34d399',
  amber: '#fbbf24',
};

export function DashboardRingGauge({
  label,
  value,
  max,
  href,
  suffix = '%',
  tone = 'sky',
}: DashboardRingGaugeProps) {
  const safeMax = max > 0 ? max : 1;
  const pct = Math.min(100, Math.round((value / safeMax) * 100));
  const r = 40;
  const c = 2 * Math.PI * r;
  const dash = c * (pct / 100);
  const stroke = toneStroke[tone];

  const body = (
    <div className="flex flex-col items-center text-center p-3 rounded-xl border border-white/10 bg-white/[0.04] backdrop-blur-sm hover:bg-white/[0.07] transition-colors min-w-[7.5rem]">
      <RingGaugeVisual pct={pct} c={c} dash={dash} r={r} stroke={stroke} value={value} suffix={suffix} />
      <p className="mt-2 text-[11px] uppercase tracking-wider text-slate-400">{label}</p>
      <p className="text-xs text-slate-500 tabular-nums mt-0.5">
        {value.toLocaleString()} / {max.toLocaleString()}
      </p>
    </div>
  );

  if (href) {
    return <Link href={href}>{body}</Link>;
  }
  return body;
}

function RingGaugeVisual({
  pct,
  c,
  dash,
  r,
  stroke,
  value,
  suffix,
}: {
  pct: number;
  c: number;
  dash: number;
  r: number;
  stroke: string;
  value: number;
  suffix: string;
}) {
  return (
    <div className="relative w-[5.5rem] h-[5.5rem]">
      <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" stroke="rgba(148,163,184,0.2)" strokeWidth="8" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${c}`}
          style={{ filter: `drop-shadow(0 0 6px ${stroke}88)` }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-lg font-bold text-white tabular-nums leading-none">
          {suffix === '%' ? pct : value.toLocaleString()}
        </span>
        {suffix === '%' ? (
          <span className="text-[10px] text-slate-400">%</span>
        ) : (
          <span className="text-[10px] text-slate-400">{suffix}</span>
        )}
      </div>
    </div>
  );
}