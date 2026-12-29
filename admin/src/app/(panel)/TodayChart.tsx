'use client';

import { useEffect, useId, useRef, useState } from 'react';
import {
  buildChartGeometry,
  formatMoney,
  formatMoneyRounded,
  pluralWord,
  type TodayChart as ChartData,
} from '@/lib/today-monitor';
import s from './today.module.css';

type Mode = 'rev' | 'cars';

export function TodayChart({ chart }: { chart: ChartData }) {
  const [mode, setMode] = useState<Mode>('rev');
  const [hover, setHover] = useState<number | null>(null);
  const [width, setWidth] = useState(680);
  const wrapRef = useRef<HTMLDivElement>(null);
  const gradId = 'todayGold' + useId().replace(/:/g, '');

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setWidth(Math.max(240, Math.round(el.clientWidth)));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const isRev = mode === 'rev';
  const values = chart.days.map((d) => (isRev ? d.revenue : d.cars));
  const avg = isRev ? chart.avgRevenue : chart.avgCars;
  const forecast = isRev ? chart.forecastRevenue : chart.forecastCars;
  const fmt = (v: number) => (isRev ? formatMoneyRounded(v) : String(Math.round(v)));

  const H = 176;
  const compact = width < 520;
  const padL = compact ? 18 : 24;
  const tail = forecast > 0 ? (compact ? 14 : 24) : 0;
  const padR = (compact ? 24 : 30) + tail;
  const box = { left: padL, right: width - padR, top: 26, bottom: H - 28 };
  const g = buildChartGeometry(values, avg, forecast, box);
  const lastIdx = g.points.length - 1;
  const last = g.points[lastIdx];
  const stepX = (box.right - box.left) / Math.max(1, lastIdx);
  const empty = values.every((v) => v === 0) && forecast <= 0;

  const avgLabel = isRev
    ? 'Среднее ' + formatMoneyRounded(avg) + ' BYN'
    : 'Среднее ' + Math.round(avg) + ' ' + pluralWord(avg, 'машина', 'машины', 'машин');
  const sub = chart.hasHistory
    ? avgLabel + (forecast > 0 ? ' · прогноз +' + fmt(forecast) : '')
    : 'Сравнение по дням появится после первых закрытых смен';

  const hovered = hover !== null ? chart.days[hover] : null;
  const forecastLabelOnTop = last && g.forecastY - last.y < -16;

  return (
    <section className={s.card + ' ' + s.chartCard} aria-labelledby="today-chart-title">
      <div className={s.pHead + ' ' + s.chartHead}>
        <div className={s.chartTitles}>
          <h2 id="today-chart-title" className={s.pTitle}>
            Последние 7 дней + Сегодня
          </h2>
          <span className={s.pSub}>{sub}</span>
        </div>
        <div className={s.segToggle} role="group" aria-label="Показатель графика">
          {(['rev', 'cars'] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              className={mode === m ? s.segBtn + ' ' + s.segActive : s.segBtn}
              onClick={() => setMode(m)}
            >
              {m === 'rev' ? 'Выручка' : 'Машины'}
            </button>
          ))}
        </div>
      </div>
      <div className={s.chartWrap} ref={wrapRef}>
        <svg
          className={s.chartSvg}
          width={width}
          height={H}
          viewBox={'0 0 ' + width + ' ' + H}
          role="img"
          aria-label={
            (isRev ? 'Выручка' : 'Машины') +
            ' по дням: ' +
            chart.days.map((d, i) => d.label + ' ' + fmt(values[i])).join(', ')
          }
          onMouseLeave={() => setHover(null)}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--acc)" stopOpacity="0.2" />
              <stop offset="75%" stopColor="var(--acc)" stopOpacity="0.03" />
              <stop offset="100%" stopColor="var(--acc)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75, 1].map((f) => {
            const y = box.top + (box.bottom - box.top) * f;
            return (
              <line
                key={f}
                x1={box.left}
                x2={box.right + tail}
                y1={y}
                y2={y}
                className={s.gridLine}
              />
            );
          })}
          {chart.hasHistory && (
            <line
              x1={box.left}
              x2={box.right + tail}
              y1={g.avgY}
              y2={g.avgY}
              className={s.avgLine}
            />
          )}
          {!empty && <path d={g.area} fill={'url(#' + gradId + ')'} />}
          <path d={g.line} className={empty ? s.flatLine : s.chartLine} />
          {last && forecast > 0 && (
            <g>
              <line
                x1={last.x}
                y1={last.y}
                x2={last.x + tail}
                y2={g.forecastY}
                className={s.forecastLine}
              />
              <circle cx={last.x + tail} cy={g.forecastY} r={4} className={s.pointDot} />
              {!compact && (
                <text
                  x={last.x + tail}
                  y={g.forecastY - 9}
                  textAnchor="middle"
                  className={s.forecastText}
                >
                  {fmt(last.value + forecast)}
                </text>
              )}
            </g>
          )}
          {g.points.map((p, i) => {
            const d = chart.days[i];
            const showValue = !empty && (!compact || d.isToday || hover === i || stepX > 52);
            let labelX = p.x;
            let labelY = p.y - 10;
            let anchor: 'middle' | 'end' = 'middle';
            if (d.isToday && forecast > 0) {
              // Уводим подпись «Сегодня» от пунктира прогноза и соседнего отрезка линии.
              const below = p.y + 18 <= box.bottom + 6;
              if (!forecastLabelOnTop) labelY = p.y + 18;
              else if (compact && below) labelY = p.y + 18;
              else {
                const prev = g.points[i - 1];
                labelX = p.x - 6;
                labelY = Math.min(p.y - 10, prev && compact ? prev.y - 8 : p.y - 10);
                anchor = 'end';
              }
            }
            return (
              <g
                key={d.date}
                onMouseEnter={() => setHover(i)}
                onClick={() => setHover(hover === i ? null : i)}
                className={s.chartPoint}
              >
                <rect x={p.x - stepX / 2} y={0} width={stepX} height={H} fill="transparent" />
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={d.isToday ? 4.5 : 3.2}
                  className={d.isToday ? s.pointToday : s.pointDot}
                />
                {(showValue || hover === i) && (
                  <text
                    x={labelX}
                    y={labelY}
                    textAnchor={anchor}
                    className={d.isToday ? s.valToday : s.valText}
                  >
                    {fmt(p.value)}
                  </text>
                )}
                <text
                  x={compact && d.isToday ? width - 1 : p.x}
                  y={H - 6}
                  textAnchor={compact && d.isToday ? 'end' : 'middle'}
                  className={d.isToday ? s.dayToday : s.dayText}
                >
                  {compact && !d.isToday ? String(Number(d.date.slice(8))) : d.label}
                </text>
              </g>
            );
          })}
        </svg>
        {hovered && (
          <div className={s.chartTip} role="status">
            {hovered.label} · {formatMoney(hovered.revenue)} BYN · {hovered.cars} авто (
            {hovered.bookingCars} запись / {hovered.walkInCars} живая)
          </div>
        )}
      </div>
    </section>
  );
}
