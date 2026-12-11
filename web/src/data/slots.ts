import type { Slot } from '@/types/viauto';

/**
 * Моки слотов для прототипа. В проде слоты считает сервер из bays_config
 * (квота постов под онлайн-запись, закрытия) и занятых bookings.
 */
export const NEAREST_SLOT_LABEL = 'сегодня 14:30';

const OPEN_MIN = 9 * 60;
const CLOSE_MIN = 21 * 60;
const STEP = 30;
const WEEKDAYS = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const WEEKDAYS_FULL = [
  'воскресенье',
  'понедельник',
  'вторник',
  'среда',
  'четверг',
  'пятница',
  'суббота',
];
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const MONTHS_FULL = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

export interface Day {
  key: string;
  offset: number;
  date: Date;
  top: string;
  dayMonth: string;
  weekday: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function getDays(from: Date, count: number): Day[] {
  return Array.from({ length: count }, (_, offset) => {
    const date = new Date(from.getFullYear(), from.getMonth(), from.getDate() + offset);
    const weekday = WEEKDAYS[date.getDay()];
    const top = offset === 0 ? 'Сегодня' : offset === 1 ? 'Завтра' : weekday;
    return {
      key: dayKey(date),
      offset,
      date,
      top,
      dayMonth: `${date.getDate()} ${MONTHS[date.getMonth()]}`,
      weekday,
    };
  });
}

/** Детерминированная «занятость», чтобы сетка не прыгала между рендерами */
function isBusyMock(key: string, minutes: number): boolean {
  let h = minutes;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return h % 4 === 0;
}

export function getSlots(day: Day, now: Date, taken: Set<string>): Slot[] {
  const slots: Slot[] = [];
  const nowMin = day.offset === 0 ? now.getHours() * 60 + now.getMinutes() + 30 : -1;
  for (let m = OPEN_MIN; m < CLOSE_MIN; m += STEP) {
    if (m < nowMin) continue;
    const time = `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
    const startsAt = `${day.key}T${time}:00+03:00`;
    slots.push({
      id: startsAt,
      startsAt,
      label: time,
      free: !isBusyMock(day.key, m) && !taken.has(startsAt),
    });
  }
  return slots;
}

/** «Сегодня, 14:30» / «Сб 12 дек, 10:00» */
export function slotShortLabel(startsAt: string, now: Date): string {
  const d = new Date(startsAt);
  const diff = Math.round(
    (new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() -
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) /
      86_400_000,
  );
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (diff === 0) return `Сегодня, ${time}`;
  if (diff === 1) return `Завтра, ${time}`;
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}, ${time}`;
}

/** «пятница, 11 декабря» */
export function slotLongDate(startsAt: string): string {
  const d = new Date(startsAt);
  return `${WEEKDAYS_FULL[d.getDay()]}, ${d.getDate()} ${MONTHS_FULL[d.getMonth()]}`;
}

export function slotTime(startsAt: string): [string, string] {
  const d = new Date(startsAt);
  return [pad(d.getHours()), pad(d.getMinutes())];
}

export function isToday(startsAt: string, now: Date): boolean {
  return dayKey(new Date(startsAt)) === dayKey(now);
}
