'use client';

type Segment = {
  label: string;
  value: number;
  color: string;
};

type DashboardStatusStackBarProps = {
  title: string;
  segments: Segment[];
};

export function DashboardStatusStackBar({ title, segments }: DashboardStatusStackBarProps) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  const safeTotal = total > 0 ? total : 1;

  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-sm">
      <div className="flex items-center justify-between gap-2 mb-2">
        <p className="text-xs font-medium text-slate-300">{title}</p>
        <p className="text-xs text-slate-500 tabular-nums">총 {total.toLocaleString()}</p>
      </div>
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-800/80">
        {segments.map((seg) =>
          seg.value > 0 ? (
            <div
              key={seg.label}
              className="h-full transition-all"
              style={{
                width: `${(seg.value / safeTotal) * 100}%`,
                backgroundColor: seg.color,
                boxShadow: `0 0 8px ${seg.color}66`,
              }}
              title={`${seg.label}: ${seg.value}`}
            />
          ) : null
        )}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-400">
        {segments.map((seg) => (
          <li key={seg.label} className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: seg.color }} aria-hidden />
            <span>
              {seg.label}{' '}
              <span className="text-slate-200 tabular-nums">{seg.value.toLocaleString()}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}