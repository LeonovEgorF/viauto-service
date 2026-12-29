'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import {
  CHART_MODES,
  buildMetrikiChart,
  carsWord,
  chartAverage,
  chartSubtitle,
  chartValue,
  chartValueText,
  formatByn,
  nearestIndex,
  pickLabelIndexes,
  type MetrikiChartMode,
  type MetrikiData,
} from '@/lib/metriki';
import s from './metriki.module.css';

const H = 176;

export function MetrikiChart({ data }: { data: MetrikiData }) {
  const [mode, setMode] = useState<MetrikiChartMode>('revenue');
  const [hover, setHover] = useState<number | null>(null);
  const [width, setWidth] = useState(640);
  const wrapRef = useRef<HTMLDivElement>(null);
  const gradId = 'metGold' + useId().replace(/:/g, '');

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setWidth(Math.max(200, Math.round(el.clientWidth)));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const days = data.days;
  const values = days.map((d) => chartValue(d, mode));
  const texts = values.map((v) => chartValueText(v, mode));
  const avg = chartAverage(data, mode);
  const labelW = Math.max(
    40,
    ...texts.map((t) => t.length * 6.6 + 10),
    ...days.map((d) => d.label.length * 6.2 + 10),
  );
  const g = buildMetrikiChart(values, avg, width, H, Math.ceil(labelW / 2));
  const n = days.length;
  const dense = n > 14;
  const shown = new Set(pickLabelIndexes(n, g.right - g.left, dense ? labelW * 1.5 : labelW));
  const peak = values.indexOf(Math.max(...values));
  const showValue = (i: number) =>
    !dense ||
    i === n - 1 ||
    (i === peak && values[i] > 0 && g.points[n - 1].x - g.points[i].x >= labelW);
  const active = hover !== null && hover < n ? hover : null;

  const onPoint = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * width;
    setHover(nearestIndex(px, n, g.left, g.right));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') setHover(null);
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const base = active ?? n - 1;
    setHover(Math.min(n - 1, Math.max(0, base + (e.key === 'ArrowLeft' ? -1 : 1))));
  };

  const tip = active !== null ? days[active] : null;
  const tipX = active !== null ? g.points[active].x : 0;
  const tipLeft = Math.min(Math.max(tipX, 70), Math.max(70, width - 70));

  return (
    <section className={s.card + ' ' + s.chartCard} aria-label="Динамика за период">
      <div className={s.pHead + ' ' + s.chartHead}>
        <div>
          <h2 className={s.pTitle}>Динамика за период</h2>
          <div className={s.pSub}>{chartSubtitle(data, mode)}</div>
        </div>
        <div className={s.toggle} role="group" aria-label="Показатель графика">
          {CHART_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className={s.tBtn + (mode === m.id ? ' ' + s.tOn : '')}
              aria-pressed={mode === m.id}
              onClick={() => {
                setMode(m.id);
                setHover(null);
              }}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
      <div
        ref={wrapRef}
        className={s.chartWrap}
        tabIndex={0}
        role="group"
        aria-label="График по дням, стрелки влево и вправо переключают день"
        onKeyDown={onKey}
        onBlur={() => setHover(null)}
      >
        <svg
          className={s.chartSvg}
          viewBox={'0 0 ' + width + ' ' + H}
          preserveAspectRatio="none"
          onPointerMove={onPoint}
          onPointerDown={onPoint}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse') setHover(null);
          }}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--acc)" stopOpacity="0.2" />
              <stop offset="75%" stopColor="var(--acc)" stopOpacity="0.03" />
              <stop offset="100%" stopColor="var(--acc)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {g.grid.map((y) => (
            <line key={y} x1={g.left} x2={g.right} y1={y} y2={y} className={s.gridLine} />
          ))}
          {avg > 0 && (
            <line x1={g.left} x2={g.right} y1={g.avgY} y2={g.avgY} className={s.avgLine} />
          )}
          {g.area && <path d={g.area} fill={'url(#' + gradId + ')'} />}
          <path d={g.line} className={s.line} />
          {active !== null && (
            <line x1={tipX} x2={tipX} y1={14} y2={g.bottom} className={s.cursor} />
          )}
          {g.points.map((p, i) => {
            const last = i === n - 1;
            const on = i === active;
            const label = shown.has(i);
            return (
              <g key={days[i].date}>
                {(!dense || showValue(i) || on) && (
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={last || on ? 4.2 : dense ? 2.6 : 3.2}
                    className={last || on ? s.ptLast : s.pt}
                  />
                )}
                {showValue(i) && (dense || label) && (
                  <text
                    x={p.x}
                    y={p.y - 10}
                    textAnchor="middle"
                    className={s.valText + (last ? ' ' + s.textOn : '')}
                    data-label="value"
                  >
                    {texts[i]}
                  </text>
                )}
                {label && (
                  <text
                    x={p.x}
                    y={H - 5}
                    textAnchor="middle"
                    className={s.dayText + (last ? ' ' + s.textOn : '')}
                    data-label="day"
                  >
                    {days[i].label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        {tip && (
          <div className={s.tip} style={{ left: tipLeft }} role="status">
            <span className={s.tipDay}>{tip.fullLabel}</span>
            <strong className={s.tipVal}>
              {mode === 'cars'
                ? carsWord(tip.cars)
                : mode === 'avg' && !tip.cars
                  ? 'Нет машин'
                  : formatByn(chartValue(tip, mode))}
            </strong>
          </div>
        )}
      </div>
    </section>
  );
}
