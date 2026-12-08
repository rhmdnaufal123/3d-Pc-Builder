import { useState } from 'react';

export interface Series {
  name: string;
  color: string;
  values: number[];
}

/**
 * Minimal SVG line chart: one y-axis, 2px lines, recessive grid, legend for
 * ≥2 series with end labels, and a crosshair + tooltip on hover/touch.
 */
export function LineChart({ title, unit, series, x, height = 120, min, max }: { title: string; unit: string; series: Series[]; x: number[]; height?: number; min?: number; max?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 320;
  const H = height;
  const pad = { l: 34, r: 40, t: 8, b: 16 };
  const all = series.flatMap((s) => s.values);
  const lo = min ?? Math.min(0, ...all);
  const hiRaw = max ?? Math.max(1, ...all);
  const hi = hiRaw <= lo ? lo + 1 : hiRaw * (max ? 1 : 1.1);
  const n = x.length;
  const px = (i: number) => pad.l + (n <= 1 ? 0 : (i / (n - 1)) * (W - pad.l - pad.r));
  const py = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const ticks = [lo, lo + (hi - lo) / 2, hi];
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const fx = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((fx - pad.l) / (W - pad.l - pad.r)) * (n - 1));
    setHover(n ? Math.max(0, Math.min(n - 1, i)) : null);
  };
  return (
    <figure className="chart">
      <figcaption>
        <span>{title}</span>
        {series.length > 1 && (
          <span className="legend">
            {series.map((s) => (
              <span key={s.name}>
                <i style={{ background: s.color }} />
                {s.name}
              </span>
            ))}
          </span>
        )}
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={`${title} chart`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={py(t)} y2={py(t)} className="grid" />
            <text x={pad.l - 4} y={py(t) + 3} className="axis" textAnchor="end">
              {t.toFixed(0)}
            </text>
          </g>
        ))}
        {series.map((s) => (
          <polyline key={s.name} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" points={s.values.map((v, i) => `${px(i)},${py(v)}`).join(' ')} />
        ))}
        {n > 0 &&
          endLabels(series.map((s) => ({ name: s.name, v: s.values[n - 1] ?? 0, y: py(s.values[n - 1] ?? 0) }))).map((l) => (
            <text key={l.name} x={px(n - 1) + 4} y={l.y + 3} className="end-label">
              {l.v.toFixed(0)}
            </text>
          ))}
        {hover !== null && n > 0 && (
          <g>
            <line x1={px(hover)} x2={px(hover)} y1={pad.t} y2={H - pad.b} className="cross" />
            {series.map((s) => (
              <circle key={s.name} cx={px(hover)} cy={py(s.values[hover] ?? 0)} r={4} fill={s.color} stroke="var(--panel)" strokeWidth={2} />
            ))}
          </g>
        )}
      </svg>
      {hover !== null && n > 0 && (
        <div className="chart-tip">
          t = {x[hover].toFixed(1)} s ·{' '}
          {series.map((s) => (
            <span key={s.name}>
              {s.name}: <b>{(s.values[hover] ?? 0).toFixed(0)}</b> {unit}{' '}
            </span>
          ))}
        </div>
      )}
    </figure>
  );
}

/** Dark-surface categorical slots 1 & 2 (validated palette). */
export const SERIES_1 = '#338ced';
export const SERIES_2 = '#e76624';

/** Spread end labels so they never overlap (min 10px apart). */
function endLabels(ls: { name: string; v: number; y: number }[]) {
  const sorted = [...ls].sort((a, b) => a.y - b.y);
  for (let i = 1; i < sorted.length; i++) if (sorted[i].y - sorted[i - 1].y < 10) sorted[i] = { ...sorted[i], y: sorted[i - 1].y + 10 };
  return sorted;
}
