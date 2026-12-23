/** Чистая математика недель/дат для календаря смен (UTC по YYYY-MM-DD). */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/** Сдвиг ISO-даты на deltaDays (UTC, без сюрпризов TZ). */
export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return (
    dt.getUTCFullYear() +
    '-' +
    String(dt.getUTCMonth() + 1).padStart(2, '0') +
    '-' +
    String(dt.getUTCDate()).padStart(2, '0')
  );
}

/** 1=Пн … 7=Вс */
export function stoWeekdayFromIso(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
  return js === 0 ? 7 : js;
}

/** Понедельник недели, содержащей isoDate. */
export function mondayOfIso(isoDate: string): string {
  const dow = stoWeekdayFromIso(isoDate);
  return shiftIsoDate(isoDate, -(dow - 1));
}

/** Сдвиг начала недели на ±N недель. */
export function shiftWeekStart(weekStart: string, deltaWeeks: number): string {
  return shiftIsoDate(weekStart, deltaWeeks * 7);
}

/** 7 ISO-дат Пн…Вс. */
export function weekDaysFrom(weekStart: string): string[] {
  return [0, 1, 2, 3, 4, 5, 6].map((i) => shiftIsoDate(weekStart, i));
}

/** Активный месяц недели = месяц понедельника (YYYY-MM). */
export function primaryMonthOfWeek(weekStart: string): string {
  return weekStart.slice(0, 7);
}

export function monthBounds(ym: string): { first: string; last: string } {
  const [year, month] = ym.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    first: ym + '-01',
    last: ym + '-' + String(lastDay).padStart(2, '0'),
  };
}

const MONTHS_GEN = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];
const MONTHS_SHORT = [
  'янв', 'фев', 'мар', 'апр', 'мая', 'июн',
  'июл', 'авг', 'сен', 'окт', 'ноя', 'дек',
];
export const MONTHS_NOM_SHORT = [
  'Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн',
  'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек',
] as const;

export function formatWeekRangeTitleCompact(weekStart: string): string {
  const end = shiftIsoDate(weekStart, 6);
  const [y1, m1, d1] = weekStart.split('-').map(Number);
  const [y2, m2, d2] = end.split('-').map(Number);
  if (y1 === y2 && m1 === m2) {
    return d1 + ' – ' + d2 + ' ' + MONTHS_SHORT[m1 - 1] + ' ' + y1;
  }
  return (
    d1 + ' ' + MONTHS_SHORT[m1 - 1] + ' – ' + d2 + ' ' + MONTHS_SHORT[m2 - 1] + ' ' + y2
  );
}

export function formatWeekRangeTitle(weekStart: string): string {
  const end = shiftIsoDate(weekStart, 6);
  const [y1, m1, d1] = weekStart.split('-').map(Number);
  const [y2, m2, d2] = end.split('-').map(Number);
  if (y1 === y2 && m1 === m2) {
    return d1 + ' – ' + d2 + ' ' + MONTHS_GEN[m1 - 1] + ' ' + y1;
  }
  if (y1 === y2) {
    return (
      d1 + ' ' + MONTHS_SHORT[m1 - 1] + ' – ' + d2 + ' ' + MONTHS_SHORT[m2 - 1] + ' ' + y1
    );
  }
  return (
    d1 +
    ' ' +
    MONTHS_SHORT[m1 - 1] +
    ' ' +
    y1 +
    ' – ' +
    d2 +
    ' ' +
    MONTHS_SHORT[m2 - 1] +
    ' ' +
    y2
  );
}

const WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

export function formatWeekDayLabel(isoDate: string): string {
  const [, m, d] = isoDate.split('-').map(Number);
  const dow = stoWeekdayFromIso(isoDate);
  const wd = WEEKDAYS_SHORT[dow - 1] ?? '';
  return wd + ', ' + d + ' ' + MONTHS_SHORT[m - 1];
}

export type PickerCell = {
  isoDate: string;
  dayNum: number;
  inMonth: boolean;
};

/** Сетка месяца Пн–Вс для мини-календаря (6 недель). */
export function buildMonthPickerGrid(ym: string): PickerCell[] {
  const { first, last } = monthBounds(ym);
  const start = mondayOfIso(first);
  const cells: PickerCell[] = [];
  for (let i = 0; i < 42; i++) {
    const iso = shiftIsoDate(start, i);
    cells.push({
      isoDate: iso,
      dayNum: Number(iso.slice(8, 10)),
      inMonth: iso >= first && iso <= last,
    });
  }
  return cells;
}

export function shiftMonthYm(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
}
