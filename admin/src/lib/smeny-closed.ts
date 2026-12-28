import { effectiveHours } from './shift-history';
import { formatShortDayDot } from './absences';
import type { AbsenceType } from './absences';

/** Сдвиг календарной даты YYYY-MM-DD на целое число дней (без часового пояса). */
export function addCalendarDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return dt.getUTCFullYear() + '-' + mm + '-' + dd;
}

/** Следующие 3 календарных дня после today (Минск уже учтён в today). */
export function nextThreeDates(today: string): [string, string, string] {
  return [addCalendarDays(today, 1), addCalendarDays(today, 2), addCalendarDays(today, 3)];
}

const MONTHS_PREP = [
  'январе',
  'феврале',
  'марте',
  'апреле',
  'мае',
  'июне',
  'июле',
  'августе',
  'сентябре',
  'октябре',
  'ноябре',
  'декабре',
];

/** «в декабре» для подписи статистики мастера. */
export function monthInPrepositional(ymOrDate: string): string {
  const month = Number(ymOrDate.slice(5, 7));
  const name = MONTHS_PREP[month - 1];
  return name ? 'в ' + name : '';
}

function utcNoon(iso: string): Date | null {
  const parts = iso.split('-');
  if (parts.length !== 3) return null;
  const d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12));
  return Number.isNaN(d.getTime()) ? null : d;
}

function cap(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

/** «Понедельник, 28 декабря». */
export function formatClosedShiftDateTitle(workDate: string): string {
  const d = utcNoon(workDate);
  if (!d) return workDate;
  const weekday = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', weekday: 'long' }).format(d);
  const dayMonth = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
  }).format(d);
  return cap(weekday) + ', ' + dayMonth;
}

/** «Вт, 29 дек». */
export function formatUpcomingDayLabel(workDate: string): string {
  const d = utcNoon(workDate);
  if (!d) return workDate;
  const weekday = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', weekday: 'short' })
    .format(d)
    .replace(/\.$/, '');
  const dayMonth = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  })
    .format(d)
    .replace(/\.$/, '');
  return cap(weekday) + ', ' + dayMonth;
}

/** «24 дек». */
export function formatPrevShiftDay(workDate: string): string {
  const d = utcNoon(workDate);
  if (!d) return workDate;
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  })
    .format(d)
    .replace(/\.$/, '');
}

/** «А. Козлов». */
export function shortPersonName(firstName: string, lastName: string | null | undefined): string {
  const first = firstName.trim();
  const last = (lastName ?? '').trim();
  if (!last) return first || 'Сотрудник';
  const initial = first.charAt(0).toUpperCase();
  return (initial ? initial + '. ' : '') + last;
}

export interface MonthStatMember {
  employee_id: number;
  hours: number | null;
  manual_hours: number | null;
  workedMinutes: number;
}

export interface MonthStatShift {
  id: number;
  work_date: string;
  status?: string;
  members: MonthStatMember[];
}

export interface MasterMonthStat {
  shifts: number;
  hours: number;
}

/**
 * Смены и часы каждого мастера за месяц ym (YYYY-MM).
 * Часы: manual_hours, если заданы, иначе таймер.
 */
export function masterMonthStats(
  shifts: MonthStatShift[],
  ym: string,
): Map<number, MasterMonthStat> {
  const map = new Map<number, MasterMonthStat>();
  const seen = new Map<number, Set<number>>();
  for (const shift of shifts) {
    if (!shift.work_date.startsWith(ym)) continue;
    if (shift.status && shift.status !== 'закрыта') continue;
    for (const member of shift.members) {
      const prev = map.get(member.employee_id) ?? { shifts: 0, hours: 0 };
      const ids = seen.get(member.employee_id) ?? new Set<number>();
      if (!ids.has(shift.id)) {
        ids.add(shift.id);
        prev.shifts += 1;
      }
      seen.set(member.employee_id, ids);
      prev.hours += effectiveHours(member);
      map.set(member.employee_id, prev);
    }
  }
  for (const stat of map.values()) {
    stat.hours = Math.round(stat.hours * 10) / 10;
  }
  return map;
}

/** Короткий янтарный статус отсутствия: «Больничный», «Отпуск до 5 янв.». */
export function closedAbsenceLabel(
  absence: Pick<{ type: AbsenceType; start_date: string; end_date: string | null }, 'type' | 'start_date' | 'end_date'>,
): string {
  const end = absence.end_date;
  if (absence.type === 'sick_leave') {
    return end ? 'Больничный до ' + formatShortDayDot(end) : 'Больничный';
  }
  if (absence.type === 'vacation') {
    return end ? 'Отпуск до ' + formatShortDayDot(end) : 'Отпуск';
  }
  if (!end || end === absence.start_date) return 'Отгул';
  return 'Отгул до ' + formatShortDayDot(end);
}
