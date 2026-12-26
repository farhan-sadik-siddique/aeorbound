import { useState, type ReactNode } from 'react';
import { niceTicks } from './niceTicks';

interface ChartFrameProps {
  title: string;
  subtitle?: string;
  headers: ReadonlyArray<string>;
  rows: ReadonlyArray<ReadonlyArray<string | number>>;
  children: ReactNode;
}

function ChartFrame({ title, subtitle, headers, rows, children }: ChartFrameProps) {
  const [showTable, setShowTable] = useState(false);

  return (
    <div className="surface-card rounded-2xl p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="font-display text-lg text-fg">{title}</h4>
          {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
        </div>
        <button
          type="button"
          aria-pressed={showTable}
          onClick={() => setShowTable((prev) => !prev)}
          className="min-h-[44px] px-3 py-1.5 rounded-xl bg-raised border border-line text-xs text-fg hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent shrink-0 cursor-pointer"
        >
          {showTable ? 'Show chart' : 'Show as table'}
        </button>
      </div>

      {showTable ? (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-line text-muted">
                {headers.map((h) => (
                  <th key={h} scope="col" className="py-1.5 pr-3 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => (
                <tr key={idx} className="border-b border-line/60">
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="py-1.5 pr-3 text-fg tabular-nums">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
    </div>
  );
}

export interface LineSeries {
  label: string;
  strokeVar: string;
  dashed?: boolean;
  points: ReadonlyArray<{ xLabel: string; y: number }>;
}

export interface LineChartProps {
  title: string;
  subtitle?: string;
  yMin?: number;
  yMax?: number;
  series: ReadonlyArray<LineSeries>;
}

export function LineChart({ title, subtitle, yMin, yMax, series }: LineChartProps) {
  const allPoints = series.flatMap((s) => s.points);
  const allY = allPoints.map((p) => p.y);
  const minVal = yMin ?? (allY.length ? Math.min(...allY) : 0);
  const maxVal = yMax ?? (allY.length ? Math.max(...allY) : 10);
  const ticks = niceTicks(minVal, maxVal, 4);
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];

  const xLabels = Array.from(new Set(allPoints.map((p) => p.xLabel)));
  const w = 320;
  const h = 160;
  const padL = 28;
  const padR = 10;
  const padT = 12;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const mapX = (xLabel: string) => {
    const idx = xLabels.indexOf(xLabel);
    if (xLabels.length <= 1) return padL + plotW / 2;
    return padL + (idx / (xLabels.length - 1)) * plotW;
  };
  const mapY = (y: number) => padT + plotH - ((y - lo) / Math.max(1e-9, hi - lo)) * plotH;

  const headers = ['Date', ...series.map((s) => s.label)];
  const rows = xLabels.map((label) => [
    label,
    ...series.map((s) => {
      const hit = s.points.find((p) => p.xLabel === label);
      return hit ? hit.y : '-';
    }),
  ]);

  return (
    <ChartFrame title={title} subtitle={subtitle} headers={headers} rows={rows}>
      <div className="space-y-2">
        <div className="flex flex-wrap gap-3 text-xs text-muted">
          {series.map((s) => (
            <span key={s.label} className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block w-4 h-0.5"
                style={{
                  backgroundColor: s.strokeVar,
                  borderTop: s.dashed ? `2px dashed ${s.strokeVar}` : undefined,
                }}
              />
              {s.label}
            </span>
          ))}
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto" role="img" aria-label={title}>
          {ticks.map((t) => {
            const y = mapY(t);
            return (
              <g key={t}>
                <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="var(--line)" strokeWidth="1" />
                <text
                  x={padL - 4}
                  y={y}
                  fill="var(--muted)"
                  fontSize="9"
                  textAnchor="end"
                  dominantBaseline="middle"
                >
                  {t}
                </text>
              </g>
            );
          })}
          {series.map((s) => {
            const d = s.points
              .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${mapX(p.xLabel)} ${mapY(p.y)}`)
              .join(' ');
            return (
              <g key={s.label}>
                {s.points.length > 1 && (
                  <path
                    d={d}
                    fill="none"
                    stroke={s.strokeVar}
                    strokeWidth="2"
                    strokeDasharray={s.dashed ? '4 3' : undefined}
                  />
                )}
                {s.points.map((p) => (
                  <circle
                    key={`${s.label}-${p.xLabel}`}
                    cx={mapX(p.xLabel)}
                    cy={mapY(p.y)}
                    r="2.5"
                    fill={s.strokeVar}
                  />
                ))}
              </g>
            );
          })}
          {xLabels.length > 0 && (
            <>
              <text x={padL} y={h - 6} fill="var(--muted)" fontSize="9" textAnchor="start">
                {xLabels[0]}
              </text>
              {xLabels.length > 1 && (
                <text x={w - padR} y={h - 6} fill="var(--muted)" fontSize="9" textAnchor="end">
                  {xLabels[xLabels.length - 1]}
                </text>
              )}
            </>
          )}
        </svg>
      </div>
    </ChartFrame>
  );
}

export interface BarDatum {
  label: string;
  value: number;
}

export interface BarChartProps {
  title: string;
  subtitle?: string;
  data: ReadonlyArray<BarDatum>;
}

export function BarChart({ title, subtitle, data }: BarChartProps) {
  const maxVal = data.length ? Math.max(...data.map((d) => d.value), 1) : 1;
  const ticks = niceTicks(0, maxVal, 4);
  const hi = ticks[ticks.length - 1];
  const w = 320;
  const h = 160;
  const padL = 28;
  const padR = 10;
  const padT = 12;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const barGap = 6;
  const barW = data.length > 0 ? Math.max(8, (plotW - barGap * (data.length - 1)) / data.length) : 16;

  return (
    <ChartFrame
      title={title}
      subtitle={subtitle}
      headers={['Category', 'Count']}
      rows={data.map((d) => [d.label, d.value])}
    >
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto" role="img" aria-label={title}>
        {ticks.map((t) => {
          const y = padT + plotH - (t / Math.max(1e-9, hi)) * plotH;
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="var(--line)" strokeWidth="1" />
              <text
                x={padL - 4}
                y={y}
                fill="var(--muted)"
                fontSize="9"
                textAnchor="end"
                dominantBaseline="middle"
              >
                {t}
              </text>
            </g>
          );
        })}
        {data.map((d, idx) => {
          const x = padL + idx * (barW + barGap);
          const barH = (d.value / Math.max(1e-9, hi)) * plotH;
          const y = padT + plotH - barH;
          const shortLabel = d.label.length > 9 ? `${d.label.slice(0, 8)}.` : d.label;
          return (
            <g key={d.label}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={Math.max(0, barH)}
                rx="3"
                fill="var(--accent)"
              />
              <text
                x={x + barW / 2}
                y={h - 16}
                fill="var(--muted)"
                fontSize="8"
                textAnchor="middle"
              >
                {shortLabel}
              </text>
              <text
                x={x + barW / 2}
                y={Math.max(padT + 8, y - 3)}
                fill="var(--fg)"
                fontSize="8"
                textAnchor="middle"
              >
                {d.value}
              </text>
            </g>
          );
        })}
      </svg>
    </ChartFrame>
  );
}

export interface ScatterRangePoint {
  x: number;
  median: number;
  low: number;
  high: number;
  n: number;
}

export interface ScatterRangeChartProps {
  title: string;
  subtitle?: string;
  xLabel: string;
  yMin?: number;
  yMax?: number;
  points: ReadonlyArray<ScatterRangePoint>;
}

export function ScatterRangeChart({
  title,
  subtitle,
  xLabel,
  yMin = 1,
  yMax = 10,
  points,
}: ScatterRangeChartProps) {
  const ticks = niceTicks(yMin, yMax, 4);
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const maxX = points.length ? Math.max(...points.map((p) => p.x), 1) : 28;
  const w = 320;
  const h = 160;
  const padL = 28;
  const padR = 12;
  const padT = 12;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const mapX = (x: number) => padL + ((x - 1) / Math.max(1, maxX - 1)) * plotW;
  const mapY = (y: number) => padT + plotH - ((y - lo) / Math.max(1e-9, hi - lo)) * plotH;

  return (
    <ChartFrame
      title={title}
      subtitle={subtitle}
      headers={[xLabel, 'Median', 'Spread (min-max)', 'Count']}
      rows={points.map((p) => [p.x, p.median, `${p.low}-${p.high}`, p.n])}
    >
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto" role="img" aria-label={title}>
        {ticks.map((t) => {
          const y = mapY(t);
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="var(--line)" strokeWidth="1" />
              <text
                x={padL - 4}
                y={y}
                fill="var(--muted)"
                fontSize="9"
                textAnchor="end"
                dominantBaseline="middle"
              >
                {t}
              </text>
            </g>
          );
        })}
        {points.map((p) => {
          const cx = mapX(p.x);
          return (
            <g key={p.x}>
              <line
                x1={cx}
                y1={mapY(p.low)}
                x2={cx}
                y2={mapY(p.high)}
                stroke="var(--muted)"
                strokeWidth="1.5"
              />
              <circle cx={cx} cy={mapY(p.median)} r="3.5" fill="var(--accent)" />
            </g>
          );
        })}
        <text x={padL} y={h - 6} fill="var(--muted)" fontSize="9" textAnchor="start">
          Day 1
        </text>
        <text x={w - padR} y={h - 6} fill="var(--muted)" fontSize="9" textAnchor="end">
          Day {maxX}
        </text>
      </svg>
    </ChartFrame>
  );
}

export interface SmallMultiplePanel {
  label: string;
  latest: number | null;
  points: ReadonlyArray<{ xLabel: string; y: number }>;
}

export function SmallMultiples({
  title,
  subtitle,
  panels,
}: {
  title: string;
  subtitle?: string;
  panels: ReadonlyArray<SmallMultiplePanel>;
}) {
  const headers = ['Metric', 'Latest', 'Points'];
  const rows = panels.map((p) => [p.label, p.latest ?? '-', p.points.length]);

  return (
    <ChartFrame title={title} subtitle={subtitle} headers={headers} rows={rows}>
      <div className="grid grid-cols-1 gap-3">
        {panels.map((panel) => {
          const w = 280;
          const h = 56;
          const mapX = (i: number) =>
            panel.points.length <= 1 ? w / 2 : 6 + (i / (panel.points.length - 1)) * (w - 12);
          const mapY = (y: number) => 48 - ((y - 1) / 9) * 40;
          const d = panel.points
            .map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapX(i)} ${mapY(p.y)}`)
            .join(' ');
          return (
            <div key={panel.label} className="rounded-xl bg-raised border border-line p-3 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-fg font-medium">{panel.label}</span>
                <span className="text-muted tabular-nums">
                  {panel.latest === null ? 'No data' : `${panel.latest}/10`}
                </span>
              </div>
              <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-12" role="img" aria-label={panel.label}>
                <line x1="6" y1={mapY(5)} x2={w - 6} y2={mapY(5)} stroke="var(--line)" strokeDasharray="3 3" />
                {panel.points.length > 1 && (
                  <path d={d} fill="none" stroke="var(--accent)" strokeWidth="2" />
                )}
                {panel.points.map((p, i) => (
                  <circle key={`${panel.label}-${i}`} cx={mapX(i)} cy={mapY(p.y)} r="2" fill="var(--fg)" />
                ))}
              </svg>
            </div>
          );
        })}
      </div>
    </ChartFrame>
  );
}
