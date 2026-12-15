'use client';

import { useState } from 'react';
import styles from './admin.module.css';

/** Раздел «Касса» по одобренному макету 15.12. Данные примерные (моки), база не подключена. */

type Day = {
  date: string;
  dateShort: string;
  weekday: string;
  brigadier: string;
  cards: string;
  cash: string;
  noncash: string;
  diff: string;
  kind: 'warn' | 'ok' | 'bad';
};

const WEEK: Day[] = [
  { date: '15 декабря', dateShort: '15 дек', weekday: 'сегодня', brigadier: 'Артём К.', cards: '1 180', cash: '420', noncash: '820', diff: '+60', kind: 'warn' },
  { date: '14 декабря', dateShort: '14 дек', weekday: 'вс', brigadier: 'Артём К.', cards: '980', cash: 'нет', noncash: 'нет', diff: 'не закрыта', kind: 'bad' },
  { date: '13 декабря', dateShort: '13 дек', weekday: 'сб', brigadier: 'Игорь С.', cards: '1 540', cash: '610', noncash: '930', diff: '0', kind: 'ok' },
  { date: '12 декабря', dateShort: '12 дек', weekday: 'пт', brigadier: 'Артём К.', cards: '1 120', cash: '400', noncash: '750', diff: '+30', kind: 'warn' },
  { date: '11 декабря', dateShort: '11 дек', weekday: 'чт', brigadier: 'Павел М.', cards: '860', cash: '310', noncash: '550', diff: '0', kind: 'ok' },
  { date: '10 декабря', dateShort: '10 дек', weekday: 'ср', brigadier: 'Артём К.', cards: '740', cash: '280', noncash: '460', diff: '0', kind: 'ok' },
];

const FILTERS = [
  { id: 'week', label: 'Эта неделя', mobile: 'Эта неделя' },
  { id: 'month', label: 'Месяц', mobile: 'Месяц' },
  { id: 'diff', label: 'С расхождением', mobile: 'С разницей' },
] as const;

function pill(kind: Day['kind']) {
  if (kind === 'ok') return styles.pillOk;
  if (kind === 'warn') return styles.pillWarn;
  return styles.pillBad;
}

export function KassaView() {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('week');
  const rows = filter === 'diff' ? WEEK.filter((d) => d.kind !== 'ok') : WEEK;

  return (
    <>
      <header className={styles.pageHead}>
        <div className={styles.mBrandRow}>
          <span className={styles.mBrand}>ВиАвто · админка</span>
        </div>
        <div className={`${styles.pageHeadRow} ${styles.pageHeadRowEnd}`}>
          <div>
            <h1 className={styles.pageTitle}>Касса</h1>
            <p className={styles.pageMeta}>
              Сверка по дням<span className={styles.onlyDesktop}> · нал и безнал</span> · пример
            </p>
          </div>
          <div className={`${styles.chips} ${styles.onlyDesktopFlex}`} role="group" aria-label="Период">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={filter === f.id ? styles.chipOn : styles.chip}
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className={`${styles.chips} ${styles.chipsMobile}`} role="group" aria-label="Период">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            className={filter === f.id ? styles.chipOn : styles.chip}
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
          >
            {f.mobile}
          </button>
        ))}
      </div>

      <div className={styles.kassaBody}>
        <div className={styles.kassaSummary}>
          <div className={styles.stat + " " + styles.deskStat}>
            <div className={styles.statLbl}>По карточкам · пример</div>
            <div className={styles.statValMid}>6 420</div>
          </div>
          <div className={styles.stat + " " + styles.deskStat}>
            <div className={styles.statLbl}>По кассе · пример</div>
            <div className={styles.statValMid}>6 510</div>
          </div>
          <section className={styles.statAccent}>
            <div className={styles.statLbl}>
              <span className={styles.onlyDesktop}>Расхождение · пример</span>
              <span className={styles.onlyMobile}>Расхождение за неделю · пример</span>
            </div>
            <div className={styles.statValMid}>
              +90<span className={styles.onlyMobile}> BYN</span>
            </div>
            <div className={`${styles.statSub} ${styles.onlyMobile}`}>по карточкам 6 420 · по кассе 6 510</div>
          </section>
          <div className={styles.stat}>
            <div className={styles.statLbl}>Дней с разницей</div>
            <div className={styles.statValMid}>2</div>
          </div>
          <div className={`${styles.stat} ${styles.onlyMobile}`}>
            <div className={styles.statLbl}>Не закрыта</div>
            <div className={styles.statValMid}>1</div>
          </div>
        </div>

        <div className={`${styles.kassaList} ${styles.onlyDesktop}`}>
          <div className={`${styles.kassaRow} ${styles.kassaHead}`}>
            <span>День</span>
            <span>Бригадир</span>
            <span>По карточкам</span>
            <span>Нал</span>
            <span>Безнал</span>
            <span>Разница</span>
          </div>
          {rows.map((d) => (
            <div key={d.date} className={styles.kassaRow}>
              <div className={styles.kassaDate}>
                {d.dateShort}
                <span>{d.weekday}</span>
              </div>
              <div>{d.brigadier}</div>
              <div className={styles.num}>{d.cards}</div>
              <div className={styles.num}>{d.cash}</div>
              <div className={styles.num}>{d.noncash}</div>
              <div>
                <span className={pill(d.kind)}>{d.diff}</span>
              </div>
            </div>
          ))}
        </div>

        <div className={`${styles.dayCards} ${styles.onlyMobileFlex}`}>
          {rows.map((d) => (
            <article key={d.date} className={styles.dayCard}>
              <div className={styles.dayTop}>
                <div className={styles.dayDate}>
                  {d.date}
                  <span>
                    {d.weekday} · {d.brigadier}
                  </span>
                </div>
                <span className={pill(d.kind)}>{d.diff}</span>
              </div>
              <div className={styles.dayGrid}>
                <div>
                  <div className={styles.dayK}>По карточкам</div>
                  <div className={styles.dayV}>{d.cards}</div>
                </div>
                <div>
                  <div className={styles.dayK}>Нал / безнал</div>
                  <div className={styles.dayV}>
                    {d.cash} / {d.noncash}
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
        {filter === 'month' && <p className={styles.quietNote}>За месяц пока показаны те же примерные дни.</p>}
      </div>
    </>
  );
}
