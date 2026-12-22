/** Часы работы сервиса. В базе по-прежнему одна строка work_hours. */

export const WEEKDAYS = [
  { id: 1, short: 'Пн' },
  { id: 2, short: 'Вт' },
  { id: 3, short: 'Ср' },
  { id: 4, short: 'Чт' },
  { id: 5, short: 'Пт' },
  { id: 6, short: 'Сб' },
  { id: 7, short: 'Вс' },
] as const;

export const MONTHS = [
  { id: 1, short: 'янв' },
  { id: 2, short: 'фев' },
  { id: 3, short: 'мар' },
  { id: 4, short: 'апр' },
  { id: 5, short: 'май' },
  { id: 6, short: 'июн' },
  { id: 7, short: 'июл' },
  { id: 8, short: 'авг' },
  { id: 9, short: 'сен' },
  { id: 10, short: 'окт' },
  { id: 11, short: 'ноя' },
  { id: 12, short: 'дек' },
] as const;

export const TIME_OPTIONS = Array.from({ length: 35 }, (_, i) => {
  const minutes = 6 * 60 + i * 30;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
});

export interface WorkHours {
  days: number[];
  from: string;
  to: string;
  season: boolean;
  seasonMonths: number[];
  seasonFrom: string;
  seasonTo: string;
}

export const DEFAULT_HOURS: WorkHours = {
  days: [1, 2, 3, 4, 5, 6, 7],
  from: '09:00',
  to: '20:00',
  season: true,
  seasonMonths: [4, 5, 10, 11],
  seasonFrom: '09:00',
  seasonTo: '21:00',
};

const MONTH_BY_SHORT = Object.fromEntries(MONTHS.map((m) => [m.short, m.id]));
const DAY_BY_SHORT = Object.fromEntries(WEEKDAYS.map((d) => [d.short, d.id]));

function uniqSorted(values: number[], min: number, max: number): number[] {
  return [...new Set(values.filter((n) => n >= min && n <= max))].sort((a, b) => a - b);
}

function padTime(raw: string): string | null {
  const m = raw.trim().match(/^(\d{1,2})(?:[:.](\d{2}))?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function timesIn(text: string): string[] {
  return [...text.matchAll(/(\d{1,2})(?:[:.](\d{2}))?/g)]
    .map((m) => padTime(m[2] ? `${m[1]}:${m[2]}` : m[1]))
    .filter((v): v is string => Boolean(v));
}

function dayId(token: string): number | undefined {
  const key = token.slice(0, 1).toUpperCase() + token.slice(1).toLowerCase();
  return DAY_BY_SHORT[key];
}

function daysLabel(days: number[]): string {
  if (days.length === 0) return '';
  if (days.length === 7) return 'Пн–Вс';
  const parts: string[] = [];
  let start = days[0];
  let prev = days[0];
  for (let i = 1; i <= days.length; i++) {
    const cur = days[i];
    if (cur === prev + 1) {
      prev = cur;
      continue;
    }
    const a = WEEKDAYS[start - 1].short;
    const b = WEEKDAYS[prev - 1].short;
    parts.push(start === prev ? a : `${a}–${b}`);
    start = cur;
    prev = cur;
  }
  return parts.join(', ');
}

function parseDays(text: string): number[] {
  if (/ежедневн|пн\s*[–-]\s*вс/i.test(text)) return [1, 2, 3, 4, 5, 6, 7];
  const range = text.match(
    /(Пн|Вт|Ср|Чт|Пт|Сб|Вс|пн|вт|ср|чт|пт|сб|вс)\s*[–-]\s*(Пн|Вт|Ср|Чт|Пт|Сб|Вс|пн|вт|ср|чт|пт|сб|вс)/,
  );
  if (range) {
    const a = dayId(range[1]);
    const b = dayId(range[2]);
    if (a && b && a <= b) return Array.from({ length: b - a + 1 }, (_, i) => a + i);
  }
  const found = WEEKDAYS.filter((d) => new RegExp(d.short, 'i').test(text)).map((d) => d.id);
  return found.length ? found : [1, 2, 3, 4, 5, 6, 7];
}

function parseMonths(text: string): number[] {
  const found = MONTHS.filter((m) => text.toLowerCase().includes(m.short)).map((m) => m.id);
  return found.length ? found : DEFAULT_HOURS.seasonMonths;
}

export function hoursError(v: WorkHours): string | null {
  if (v.days.length === 0) return 'Отметьте хотя бы один рабочий день.';
  if (!v.from || !v.to || v.from >= v.to) return 'В обычные дни время закрытия должно быть позже открытия.';
  if (v.season) {
    if (v.seasonMonths.length === 0) return 'Отметьте месяцы сезона.';
    if (!v.seasonFrom || !v.seasonTo || v.seasonFrom >= v.seasonTo)
      return 'В сезон время закрытия должно быть позже открытия.';
  }
  return null;
}

export function composeWorkHours(v: WorkHours): string {
  const days = uniqSorted(v.days, 1, 7);
  const base = `${daysLabel(days)}, ${v.from}–${v.to}`;
  if (!v.season) return base;
  const months = uniqSorted(v.seasonMonths, 1, 12)
    .map((id) => MONTHS[id - 1].short)
    .join(', ');
  return `${base}; сезон ${months}, ${v.seasonFrom}–${v.seasonTo}`;
}

export function parseWorkHours(raw: string | null | undefined): WorkHours {
  const text = (raw ?? '').trim();
  if (!text) return { ...DEFAULT_HOURS, days: [...DEFAULT_HOURS.days], seasonMonths: [...DEFAULT_HOURS.seasonMonths] };

  if (text.startsWith('{')) {
    try {
      const v = JSON.parse(text) as Partial<WorkHours>;
      if (v && typeof v === 'object') {
        return {
          days: uniqSorted(Array.isArray(v.days) ? v.days.map(Number) : DEFAULT_HOURS.days, 1, 7),
          from: padTime(String(v.from ?? '')) ?? DEFAULT_HOURS.from,
          to: padTime(String(v.to ?? '')) ?? DEFAULT_HOURS.to,
          season: Boolean(v.season),
          seasonMonths: uniqSorted(
            Array.isArray(v.seasonMonths) ? v.seasonMonths.map(Number) : DEFAULT_HOURS.seasonMonths,
            1,
            12,
          ),
          seasonFrom: padTime(String(v.seasonFrom ?? '')) ?? DEFAULT_HOURS.seasonFrom,
          seasonTo: padTime(String(v.seasonTo ?? '')) ?? DEFAULT_HOURS.seasonTo,
        };
      }
    } catch {
      // ниже читаем как текст
    }
  }

  const seasonSplit = text.split(/сезон/i);
  const regular = seasonSplit[0] ?? text;
  const seasonText = seasonSplit[1] ?? '';
  const regularTimes = timesIn(regular);
  const seasonTimes = timesIn(seasonText);
  const season = seasonSplit.length > 1;

  return {
    days: parseDays(regular),
    from: regularTimes[0] ?? DEFAULT_HOURS.from,
    to: regularTimes[1] ?? DEFAULT_HOURS.to,
    season,
    seasonMonths: season ? parseMonths(seasonText) : [...DEFAULT_HOURS.seasonMonths],
    seasonFrom: seasonTimes[0] ?? DEFAULT_HOURS.seasonFrom,
    seasonTo: seasonTimes[1] ?? DEFAULT_HOURS.seasonTo,
  };
}

export function timeChoices(current: string): string[] {
  return TIME_OPTIONS.includes(current) ? TIME_OPTIONS : [...TIME_OPTIONS, current].sort();
}
