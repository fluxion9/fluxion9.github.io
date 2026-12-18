// Small, dependency-free SVG charts.
import { useId, useMemo, useRef, useState } from 'react';
import { num } from '../lib/format';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function bucketLabel(bucket, unit) {
  if (unit === 'hour') return `${String(bucket).padStart(2, '0')}:00`;
  const [y, m, d] = String(bucket).split('-');
  if (unit === 'month') return `${MONTHS[Number(m) - 1]} ${y.slice(2)}`;
  return `${Number(d)} ${MONTHS[Number(m) - 1]}`;
}

// Visitors (area) and page views (line) over time, with a hover/tap readout.
export function TrendChart({ series = [], unit = 'day', height = 240 }) {
  const id = useId().replace(/:/g, '');
  const ref = useRef(null);
  const [hover, setHover] = useState(null);
  const W = 800; const H = height; const pad = { l: 36, r: 12, t: 14, b: 28 };
  const max = Math.max(4, ...series.map(s => Math.max(s.pageviews, s.visitors)));
  const nice = Math.ceil(max / 4) * 4;
  const x = i => pad.l + (series.length > 1 ? (i / (series.length - 1)) * (W - pad.l - pad.r) : (W - pad.l - pad.r) / 2);
  const y = v => pad.t + (1 - v / nice) * (H - pad.t - pad.b);
  const path = key => series.map((s, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(s[key]).toFixed(1)}`).join('');
  const area = series.length ? `${path('visitors')}L${x(series.length - 1)},${H - pad.b}L${x(0)},${H - pad.b}Z` : '';
  const every = Math.max(1, Math.ceil(series.length / 8));
  const onMove = event => {
    const box = ref.current.getBoundingClientRect();
    const px = ((event.clientX - box.left) / box.width) * W;
    const i = Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (series.length - 1));
    setHover(Math.max(0, Math.min(series.length - 1, i)));
  };
  const h = hover !== null ? series[hover] : null;
  return (
    <div className="relative">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="h-auto w-full touch-none select-none" onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label="Visitors and page views over time">
        <defs>
          <linearGradient id={`g${id}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="var(--accent)" stopOpacity=".28" /><stop offset="100%" stopColor="var(--accent)" stopOpacity="0" /></linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map(i => {
          const v = (nice / 4) * i;
          return <g key={i}><line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeDasharray={i ? '3 4' : ''} /><text x={pad.l - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--ink-3)">{num(v)}</text></g>;
        })}
        {series.map((s, i) => (i % every === 0 || (i === series.length - 1 && i % every >= every / 2)) && <text key={s.bucket} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--ink-3)">{bucketLabel(s.bucket, unit)}</text>)}
        <path d={area} fill={`url(#g${id})`} />
        <path d={path('pageviews')} fill="none" stroke="var(--ink-3)" strokeWidth="1.6" strokeDasharray="4 4" />
        <path d={path('visitors')} fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinejoin="round" />
        {h && <g><line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="var(--line-2)" /><circle cx={x(hover)} cy={y(h.visitors)} r="5" fill="var(--surface)" stroke="var(--accent)" strokeWidth="2.5" /><circle cx={x(hover)} cy={y(h.pageviews)} r="3.5" fill="var(--ink-3)" /></g>}
      </svg>
      {h && (
        <div className="pointer-events-none absolute top-0 rounded-xl border border-line bg-surface px-3 py-2 text-[0.78rem] shadow-[var(--shadow-pop)]" style={{ left: `clamp(0px, calc(${(x(hover) / W) * 100}% - 70px), calc(100% - 150px))` }}>
          <p className="font-semibold">{bucketLabel(h.bucket, unit)}</p>
          <p className="flex items-center gap-2"><span className="size-2 rounded-full bg-accent" />{num(h.visitors)} visitors</p>
          <p className="flex items-center gap-2 text-ink-3"><span className="size-2 rounded-full bg-ink-3" />{num(h.pageviews)} page views</p>
          {h.leads > 0 && <p className="text-ok">{num(h.leads)} contact actions</p>}
        </div>
      )}
      <div className="mt-2 flex gap-4 text-[0.75rem] text-ink-3">
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-accent" />Visitors</span>
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 border-t-2 border-dashed border-ink-3" />Page views</span>
      </div>
    </div>
  );
}

// Horizontal bars: [{ label, value, sub, prefix, href }]
export function Bars({ rows = [], empty = 'No data yet.', limit = 8, format = num }) {
  const [all, setAll] = useState(false);
  const max = Math.max(1, ...rows.map(r => r.value));
  const shown = all ? rows : rows.slice(0, limit);
  if (!rows.length) return <p className="py-3 text-[0.84rem] text-ink-3">{empty}</p>;
  return (
    <div>
      <ul className="space-y-1.5">
        {shown.map(row => (
          <li key={row.label} className="relative overflow-hidden rounded-lg">
            <span className="absolute inset-y-0 left-0 rounded-lg bg-accent-soft" style={{ width: `${(row.value / max) * 100}%` }} />
            <div className="relative flex items-center gap-3 px-3 py-1.5 text-[0.84rem]">
              <span className="min-w-0 flex-1 truncate">
                {row.prefix}{row.href ? <a href={row.href} className="hover:text-accent hover:underline">{row.label}</a> : row.label}
                {row.sub && <span className="ml-2 text-[0.74rem] text-ink-3">{row.sub}</span>}
              </span>
              <span className="font-semibold tnum">{format(row.value)}</span>
            </div>
          </li>
        ))}
      </ul>
      {rows.length > limit && <button className="mt-2 text-[0.78rem] font-semibold text-accent hover:underline" onClick={() => setAll(a => !a)}>{all ? 'Show less' : `Show all ${rows.length}`}</button>}
    </div>
  );
}

// Columns (hours of the day, days of the week).
export function Columns({ values = [], labels = [], every = 1, height = 110 }) {
  const max = Math.max(1, ...values);
  const peak = values.indexOf(Math.max(...values));
  return (
    <div>
      <div className="flex items-end gap-[3px]" style={{ height }}>
        {values.map((v, i) => (
          <div key={i} className="group relative flex h-full flex-1 items-end" title={`${labels[i]}: ${num(v)}`}>
            <div className={`w-full rounded-t-md transition-colors ${i === peak && v ? 'bg-accent' : 'bg-accent/30 group-hover:bg-accent/60'}`} style={{ height: `${Math.max(v ? 4 : 2, (v / max) * 100)}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-[3px] text-[0.66rem] text-ink-3">
        {labels.map((label, i) => <span key={i} className="flex-1 text-center">{i % every === 0 ? label : ''}</span>)}
      </div>
    </div>
  );
}

export function Sparkline({ values = [], className = '' }) {
  const d = useMemo(() => {
    if (values.length < 2) return '';
    const max = Math.max(1, ...values);
    return values.map((v, i) => `${i ? 'L' : 'M'}${((i / (values.length - 1)) * 100).toFixed(1)},${(28 - (v / max) * 26).toFixed(1)}`).join('');
  }, [values]);
  if (!d) return null;
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className={`h-8 w-full ${className}`} aria-hidden="true">
      <path d={`${d}L100,30L0,30Z`} fill="var(--accent)" opacity=".12" />
      <path d={d} fill="none" stroke="var(--accent)" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// "+12%" / "−3 pts" compared with the previous period.
export function Delta({ current, previous, lowerIsBetter = false, points = false }) {
  if (!previous && !current) return <span className="text-[0.74rem] text-ink-3">—</span>;
  if (!previous) return <span className="badge bg-accent-soft text-accent">new</span>;
  const change = points ? (current - previous) * 100 : ((current - previous) / previous) * 100;
  if (Math.abs(change) < 0.5) return <span className="text-[0.74rem] text-ink-3">no change</span>;
  const good = lowerIsBetter ? change < 0 : change > 0;
  return <span className={`badge ${good ? 'bg-ok/12 text-ok' : 'bg-bad/10 text-bad'}`}>{change > 0 ? '↑' : '↓'} {Math.abs(Math.round(change))}{points ? ' pts' : '%'}</span>;
}
