'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  METRIKI_PERIODS,
  calendarCells,
  formatDateInput,
  maskDateInput,
  parseDateInput,
  periodQuery,
  validateCustomRange,
  type MetrikiPeriod,
  type MetrikiPeriodId,
} from '@/lib/metriki';
import s from './metriki.module.css';

const MONTHS = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];
const WEEK = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

type Field = 'from' | 'to';

export function PeriodPicker({ period, todayIso }: { period: MetrikiPeriod; todayIso: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<MetrikiPeriodId>(period.id);
  const [text, setText] = useState({
    from: formatDateInput(period.from),
    to: formatDateInput(period.to),
  });
  const [error, setError] = useState('');
  const [cal, setCal] = useState<Field | null>(null);
  const [month, setMonth] = useState({
    y: Number(period.from.slice(0, 4)),
    m: Number(period.from.slice(5, 7)) - 1,
  });
  const boxRef = useRef<HTMLFormElement>(null);
  const year = todayIso.slice(0, 4);

  useEffect(() => {
    setMode(period.id);
    setText({ from: formatDateInput(period.from), to: formatDateInput(period.to) });
    setError('');
    setCal(null);
  }, [period.id, period.from, period.to]);

  useEffect(() => {
    if (!cal) return;
    const onDown = (e: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setCal(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCal(null);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [cal]);

  const go = (p: Pick<MetrikiPeriod, 'id' | 'from' | 'to'>) => {
    startTransition(() => router.push(pathname + periodQuery(p), { scroll: false }));
  };

  const pick = (id: MetrikiPeriodId) => {
    setMode(id);
    setError('');
    setCal(null);
    if (id === 'custom') {
      setText({ from: formatDateInput(period.from), to: formatDateInput(period.to) });
      return;
    }
    if (id !== period.id) go({ id, from: period.from, to: period.to });
  };

  const fromIso = parseDateInput(text.from, year, true);
  const toIso = parseDateInput(text.to, year, true);

  const apply = () => {
    const check = validateCustomRange(fromIso, toIso, todayIso);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError('');
    setCal(null);
    setText({ from: formatDateInput(check.from), to: formatDateInput(check.to) });
    go({ id: 'custom', from: check.from, to: check.to });
  };

  const openCal = (f: Field) => {
    if (cal === f) {
      setCal(null);
      return;
    }
    const iso = (f === 'from' ? fromIso : toIso) ?? period[f];
    setMonth({ y: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)) - 1 });
    setCal(f);
  };

  const shiftMonth = (d: number) =>
    setMonth((c) => {
      const dt = new Date(Date.UTC(c.y, c.m + d, 1));
      return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() };
    });

  const chooseDay = (iso: string) => {
    if (!cal) return;
    setText((t) => ({ ...t, [cal]: formatDateInput(iso) }));
    setError('');
    setCal(null);
  };

  const field = (f: Field, tag: string, label: string) => (
    <div className={s.dateCell + (cal === f ? ' ' + s.dateOn : '')}>
      <label className={s.dateLabel}>
        <span className={s.dateTag}>{tag}</span>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          spellCheck={false}
          maxLength={10}
          placeholder="ДД.ММ.ГГГГ"
          aria-label={label + ', ДД.ММ.ГГГГ'}
          className={s.dateInput}
          value={text[f]}
          onChange={(e) => {
            const raw = e.target.value;
            setText((t) => ({ ...t, [f]: maskDateInput(raw, t[f]) }));
            setError('');
          }}
          onBlur={() => {
            const iso = parseDateInput(text[f], year, true);
            if (iso) setText((t) => ({ ...t, [f]: formatDateInput(iso) }));
          }}
        />
      </label>
      <button
        type="button"
        className={s.calBtn}
        aria-label={'Календарь: ' + label.toLowerCase()}
        aria-expanded={cal === f}
        onClick={() => openCal(f)}
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="4" width="18" height="18" rx="3" />
          <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      </button>
    </div>
  );

  const monthStart = month.y + '-' + String(month.m + 1).padStart(2, '0');

  return (
    <div className={s.toolbar} aria-busy={pending}>
      <div className={s.seg} role="group" aria-label="Период">
        {METRIKI_PERIODS.map((p) => (
          <button
            key={p.id}
            type="button"
            className={s.segBtn + (mode === p.id ? ' ' + s.segOn : '')}
            aria-pressed={mode === p.id}
            onClick={() => pick(p.id)}
          >
            {p.label}
          </button>
        ))}
      </div>
      {mode === 'custom' && (
        <form
          ref={boxRef}
          className={s.range}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            apply();
          }}
        >
          {field('from', 'С', 'Дата начала')}
          {field('to', 'По', 'Дата окончания')}
          <button type="submit" className={s.btn} disabled={pending}>
            {pending ? 'Загрузка…' : 'Показать'}
          </button>
          {error && (
            <p className={s.rangeError} role="alert">
              {error}
            </p>
          )}
          {cal && (
            <div className={s.cal} role="dialog" aria-label="Выбор даты">
              <div className={s.calHead}>
                <button
                  type="button"
                  className={s.calNav}
                  onClick={() => shiftMonth(-1)}
                  aria-label="Предыдущий месяц"
                >
                  ‹
                </button>
                <span className={s.calTitle}>
                  {MONTHS[month.m]} {month.y}
                </span>
                <button
                  type="button"
                  className={s.calNav}
                  onClick={() => shiftMonth(1)}
                  disabled={monthStart >= todayIso.slice(0, 7)}
                  aria-label="Следующий месяц"
                >
                  ›
                </button>
              </div>
              <div className={s.calGrid}>
                {WEEK.map((w) => (
                  <span key={w} className={s.calWeek} aria-hidden="true">
                    {w}
                  </span>
                ))}
                {calendarCells(month.y, month.m).map((c) => {
                  const edge = c.iso === fromIso || c.iso === toIso;
                  const mid = !!fromIso && !!toIso && c.iso > fromIso && c.iso < toIso;
                  const cls = [
                    s.calDay,
                    c.outside ? s.calOut : '',
                    mid ? s.calMid : '',
                    edge ? s.calEdge : '',
                    c.iso === todayIso ? s.calToday : '',
                  ]
                    .filter(Boolean)
                    .join(' ');
                  return (
                    <button
                      key={c.iso}
                      type="button"
                      className={cls}
                      disabled={c.iso > todayIso}
                      aria-pressed={edge}
                      aria-label={formatDateInput(c.iso)}
                      onClick={() => chooseDay(c.iso)}
                    >
                      {c.day}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
