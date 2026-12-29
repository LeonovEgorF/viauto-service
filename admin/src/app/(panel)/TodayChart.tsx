'use client';

import { useEffect, useId, useRef, useState } from 'react';
import {
  buildChartGeometry,
  formatMoney,
  formatMoneyRounded,
  formatShiftHours,
  pluralWord,
  smoothLinePath,
  type ChartMode,
  type TodayChart as ChartData,
} from '@/lib/today-monitor';
import s from './today.module.css';

const TABS: Array<{ id: ChartMode; label: string }> = [
  { id: 'hours', label: 'Часы смен' },
  { id: 'revenue', label: 'Выручка' },
  { id: 'cars', label: 'Машины' },
];

function shiftsWord(n: number) {
  return n + ' ' + pluralWord(n, 'смена', 'смены', 'смен');
}

export function TodayChart({ chart }: { chart: ChartData }) {
  const [picked, setPicked] = useState<ChartMode | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const mode = picked ?? chart.defaultMode;
  const setMode = (m: ChartMode) => {
    setPicked(m);
    setHover(null);
  };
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

  const isHours = mode === 'hours';
  const isRev = mode === 'revenue';
  const values = chart.days.map((d) => (isHours ? d.hours : isRev ? d.revenue : d.cars));
  const avg = isHours ? chart.avgHours : isRev ? chart.avgRevenue : chart.avgCars;
  const forecast = isHours ? 0 : isRev ? chart.forecastRevenue : chart.forecastCars;
  const fmt = (v: number) =>
    isHours ? formatShiftHours(v) : isRev ? formatMoneyRounded(v) : String(Math.round(v));
  const lastIdx = values.length - 1;
  const hasAvg = isHours ? chart.avgHours > 0 : chart.hasHistory;
  // Пока сегодня нет закрытой смены, показываем плановую точку вместо нуля.
  const plan = isHours && values[lastIdx] === 0 && chart.plannedHours > 0 ? chart.plannedHours : 0;

  const H = 176;
  const compact = width < 520;
  const padL = compact ? 18 : 28;
  const tail = forecast > 0 ? (compact ? 14 : 24) : 0;
  const padR = (compact ? 24 : 30) + tail;
  const box = { left: padL, right: width - padR, top: 26, bottom: H - 28 };
  const plotted = plan ? [...values.slice(0, -1), plan] : values;
  const g = buildChartGeometry(plotted, avg, forecast, box);
  const solid = plan ? g.points.slice(0, -1) : g.points;
  const lineD = plan ? smoothLinePath(solid) : g.line;
  const areaD = plan
    ? lineD +
      ' L ' +
      solid[solid.length - 1].x +
      ' ' +
      box.bottom +
      ' L ' +
      solid[0].x +
      ' ' +
      box.bottom +
      ' Z'
    : g.area;
  const last = g.points[lastIdx];
  const stepX = (box.right - box.left) / Math.max(1, lastIdx);
  const empty = values.every((v) => v === 0) && forecast <= 0 && !hasAvg;

  let sub: string;
  if (isHours) {
    const base = chart.avgHours > 0 ? 'Среднее ' + formatShiftHours(chart.avgHours) : '';
    if (chart.hoursFailed) sub = 'Не удалось загрузить часы смен';
    else if (!chart.hasRevenue)
      sub = [base, 'показываем часы смен, пока нет первых закрытых карточек']
        .filter(Boolean)
        .join(' · ');
    else
      sub = [
        base || 'Закрытых смен за неделю нет',
        chart.closedShifts ? shiftsWord(chart.closedShifts) : '',
      ]
        .filter(Boolean)
        .join(' · ');
  } else if (chart.hasHistory) {
    const avgLabel = isRev
      ? 'Среднее ' + formatMoneyRounded(avg) + ' BYN'
      : 'Среднее ' + Math.round(avg) + ' ' + pluralWord(avg, 'машина', 'машины', 'машин');
    sub = avgLabel + (forecast > 0 ? ' · прогноз +' + fmt(forecast) : '');
  } else if (empty) {
    sub = isRev
      ? 'Данных по выручке за 7 дней пока нет'
      : 'Данных по закрытым машинам за 7 дней пока нет';
  } else {
    sub = 'Сравнение по дням появится после первых закрытых смен';
  }

  const hovered = hover !== null ? chart.days[hover] : null;
  const forecastLabelOnTop = last && g.forecastY - last.y < -16;
  const modeName = TABS.find((t) => t.id === mode)!.label;

  return (
    <section className={s.card + ' ' + s.chartCard} aria-labelledby="today-chart-title">
      <div className={s.pHead + ' ' + s.chartHead}>
        <div className={s.chartTitles}>
          <h2 id="today-chart-title" className={s.pTitle}>
            Последние 7 дней + Сегодня
          </h2>
          <span className={s.chartNote}>{sub}</span>
        </div>
        <div className={s.segToggle} role="group" aria-label="Показатель графика">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={mode === t.id}
              className={mode === t.id ? s.segBtn + ' ' + s.segActive : s.segBtn}
              onClick={() => setMode(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className={s.chartWrap} ref={wrapRef}>
        {empty ? (
          <div className={s.chartEmpty}>
            <div className={s.chartEmptyTitle}>
              {isHours
                ? chart.hoursFailed
                  ? 'Часы смен сейчас недоступны'
                  : 'Кривая появится после первых закрытых смен'
                : 'Кривая появится после первых закрытых карточек'}
            </div>
            {!isHours && chart.closedShifts > 0 && (
              <div className={s.emptyText}>
                Сейчас по базе доступны часы закрытых смен ({shiftsWord(chart.closedShifts)})
              </div>
            )}
          </div>
        ) : (
          <svg
            className={s.chartSvg}
            width={width}
            height={H}
            viewBox={'0 0 ' + width + ' ' + H}
            role="img"
            aria-label={
              modeName +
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
            {hasAvg && (
              <line
                x1={box.left}
                x2={box.right + tail}
                y1={g.avgY}
                y2={g.avgY}
                className={s.avgLine}
              />
            )}
            <path d={areaD} fill={'url(#' + gradId + ')'} />
            <path d={lineD} className={s.chartLine} />
            {plan > 0 && (
              <line
                x1={solid[solid.length - 1].x}
                y1={solid[solid.length - 1].y}
                x2={last.x}
                y2={last.y}
                className={s.forecastLine}
              />
            )}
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
              const isPlan = d.isToday && plan > 0;
              const showValue = !compact || d.isToday || hover === i || stepX > (isHours ? 60 : 52);
              let labelX = p.x;
              let labelY = p.y - 10;
              let anchor: 'middle' | 'end' = 'middle';
              if (isPlan) {
                labelX = Math.min(width - 2, p.x + 24);
                anchor = 'end';
              } else if (d.isToday && forecast > 0) {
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
                    r={d.isToday ? (isPlan ? 4 : 4.5) : 3.2}
                    className={d.isToday && !isPlan ? s.pointToday : s.pointDot}
                  />
                  {showValue && (
                    <text
                      x={labelX}
                      y={labelY}
                      textAnchor={anchor}
                      className={isPlan ? s.forecastText : d.isToday ? s.valToday : s.valText}
                    >
                      {isPlan ? 'план ' + fmt(plan) : fmt(p.value)}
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
        )}
        {hovered && !empty && (
          <div className={s.chartTip} role="status">
            {isHours
              ? hovered.label +
                ' · ' +
                (hovered.isToday && plan
                  ? 'план ' + fmt(plan)
                  : fmt(hovered.hours) + ' · ' + shiftsWord(hovered.shifts))
              : hovered.label +
                ' · ' +
                formatMoney(hovered.revenue) +
                ' BYN · ' +
                hovered.cars +
                ' авто (' +
                hovered.bookingCars +
                ' запись / ' +
                hovered.walkInCars +
                ' живая)'}
          </div>
        )}
      </div>
    </section>
  );
}
