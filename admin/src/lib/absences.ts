/**
 * Чистая логика отсутствий сотрудников (P1.2): отпуска, больничные, отгулы.
 * Без обращений к БД, чтобы покрыть юнит-тестами.
 */

export type AbsenceType = 'vacation' | 'sick_leave' | 'day_off';

export const ABSENCE_TYPES: AbsenceType[] = ['vacation', 'sick_leave', 'day_off'];

export const ABSENCE_TYPE_LABELS: Record<AbsenceType, string> = {
  vacation: 'Отпуск',
  sick_leave: 'Больничный',
  day_off: 'Отгул',
};

export const ABSENCE_NOTE_MAX = 500;
export const LONG_OPEN_SICK_LEAVE_DAYS = 14;

export interface StaffAbsence {
  id: string;
  staff_id: number;
  type: AbsenceType;
  start_date: string;
  end_date: string | null;
  note: string | null;
  status: 'approved' | 'pending' | 'rejected';
  source: 'admin' | 'master_pwa';
  created_at: string;
  updated_at: string;
}

export interface AbsenceInput {
  staffId: number;
  type: string;
  startDate: string;
  endDate: string | null;
  /** Только для больничного: «Пока без даты окончания». */
  openEnded?: boolean;
  note?: string | null;
}

export interface NormalizedAbsenceInput {
  staffId: number;
  type: AbsenceType;
  startDate: string;
  endDate: string | null;
  note: string | null;
}

export type AbsenceValidation =
  | { ok: true; value: NormalizedAbsenceInput }
  | { ok: false; error: string };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const MONTHS_SHORT = [
  'янв',
  'фев',
  'мар',
  'апр',
  'мая',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
];

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function utcMs(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Разница в календарных днях: to - from. */
export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((utcMs(toIso) - utcMs(fromIso)) / 86400000);
}

/** Число дней отсутствия включительно. Открытый больничный считаем до todayIso. */
export function absenceLengthDays(
  absence: Pick<StaffAbsence, 'start_date' | 'end_date'>,
  todayIso?: string,
): number {
  const end = absence.end_date ?? todayIso ?? absence.start_date;
  return Math.max(1, daysBetween(absence.start_date, end) + 1);
}

/** «5 янв» */
export function formatShortDay(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return d + ' ' + MONTHS_SHORT[m - 1];
}

/** «5 янв.» */
export function formatShortDayDot(iso: string): string {
  return formatShortDay(iso) + '.';
}

export function isAbsenceType(value: unknown): value is AbsenceType {
  return typeof value === 'string' && (ABSENCE_TYPES as string[]).includes(value);
}

export function isAbsenceActiveOnDate(
  absence: Pick<StaffAbsence, 'start_date' | 'end_date' | 'status'>,
  isoDate: string,
): boolean {
  if (absence.status && absence.status !== 'approved') return false;
  return (
    absence.start_date <= isoDate &&
    (absence.end_date === null || absence.end_date >= isoDate)
  );
}

export function getActiveAbsenceForDate<T extends Pick<StaffAbsence, 'staff_id' | 'start_date' | 'end_date' | 'status'>>(
  absences: T[],
  staffId: number,
  isoDate: string,
): T | null {
  const hits = absences.filter(
    (a) => a.staff_id === staffId && isAbsenceActiveOnDate(a, isoDate),
  );
  if (hits.length === 0) return null;
  // Если вдруг пересеклись, берём начавшееся позже.
  hits.sort((a, b) => (a.start_date < b.start_date ? 1 : a.start_date > b.start_date ? -1 : 0));
  return hits[0];
}

/** Карта staff_id -> активное отсутствие на дату. */
export function activeAbsenceMapForDate<T extends Pick<StaffAbsence, 'staff_id' | 'start_date' | 'end_date' | 'status'>>(
  absences: T[],
  isoDate: string,
): Map<number, T> {
  const map = new Map<number, T>();
  for (const a of absences) {
    if (!isAbsenceActiveOnDate(a, isoDate)) continue;
    const prev = map.get(a.staff_id);
    if (!prev || prev.start_date < a.start_date) map.set(a.staff_id, a);
  }
  return map;
}

export type AbsenceBadgePlace = 'staff' | 'picker';

/**
 * Короткий бейдж причины отсутствия.
 * staff:  «На больничном» | «Больничный до 5 янв» | «В отпуске до 5 янв» | «Отгул» | «Отгул до 30 дек»
 * picker: «На больничном» | «Больничный до 5 янв» | «Отпуск до 5 янв» | «Отгул 29 дек» | «Отгул до 30 дек»
 */
export function formatAbsenceBadge(
  absence: Pick<StaffAbsence, 'type' | 'start_date' | 'end_date'>,
  place: AbsenceBadgePlace = 'staff',
): string {
  const end = absence.end_date;
  if (absence.type === 'sick_leave') {
    return end ? 'Больничный до ' + formatShortDay(end) : 'На больничном';
  }
  if (absence.type === 'vacation') {
    const prefix = place === 'picker' ? 'Отпуск' : 'В отпуске';
    return end ? prefix + ' до ' + formatShortDay(end) : prefix;
  }
  if (!end || end === absence.start_date) {
    return place === 'picker' ? 'Отгул ' + formatShortDay(absence.start_date) : 'Отгул';
  }
  return 'Отгул до ' + formatShortDay(end);
}

/** Причина в родительном падеже для текста накладки: «на больничном», «в отпуске», «в отгуле». */
export function absenceReasonPhrase(
  absence: Pick<StaffAbsence, 'type' | 'start_date' | 'end_date'>,
): string {
  if (absence.type === 'sick_leave') {
    return absence.end_date ? 'на больничном до ' + formatShortDay(absence.end_date) : 'на больничном';
  }
  if (absence.type === 'vacation') {
    return absence.end_date ? 'в отпуске до ' + formatShortDay(absence.end_date) : 'в отпуске';
  }
  if (!absence.end_date || absence.end_date === absence.start_date) return 'в отгуле';
  return 'в отгуле до ' + formatShortDay(absence.end_date);
}

export function isLongOpenSickLeave(
  absence: Pick<StaffAbsence, 'type' | 'start_date' | 'end_date'>,
  todayIso: string,
): boolean {
  return (
    absence.type === 'sick_leave' &&
    absence.end_date === null &&
    daysBetween(absence.start_date, todayIso) >= LONG_OPEN_SICK_LEAVE_DAYS
  );
}

/** Строка дат в карточке отсутствия: «с 26 дек. · без даты окончания», «12 янв. – 20 янв. (9 дн.)». */
export function formatAbsencePeriod(
  absence: Pick<StaffAbsence, 'start_date' | 'end_date'>,
  opts?: { active?: boolean },
): string {
  if (absence.end_date === null) {
    return 'с ' + formatShortDayDot(absence.start_date) + ' · без даты окончания';
  }
  if (opts?.active) {
    return 'с ' + formatShortDayDot(absence.start_date) + ' до ' + formatShortDayDot(absence.end_date);
  }
  if (absence.end_date === absence.start_date) {
    return formatShortDayDot(absence.start_date);
  }
  const days = absenceLengthDays(absence);
  return (
    formatShortDayDot(absence.start_date) +
    ' – ' +
    formatShortDayDot(absence.end_date) +
    ' (' +
    days +
    ' дн.)'
  );
}

export function splitAbsencesByTime<T extends Pick<StaffAbsence, 'start_date' | 'end_date'>>(
  absences: T[],
  todayIso: string,
): { current: T[]; upcoming: T[]; past: T[] } {
  const current: T[] = [];
  const upcoming: T[] = [];
  const past: T[] = [];
  for (const a of absences) {
    if (a.end_date !== null && a.end_date < todayIso) past.push(a);
    else if (a.start_date > todayIso) upcoming.push(a);
    else current.push(a);
  }
  const byStart = (x: T, y: T) => (x.start_date < y.start_date ? -1 : x.start_date > y.start_date ? 1 : 0);
  current.sort(byStart);
  upcoming.sort(byStart);
  past.sort((x, y) => -byStart(x, y));
  return { current, upcoming, past };
}

function rangesOverlap(
  aStart: string,
  aEnd: string | null,
  bStart: string,
  bEnd: string | null,
): boolean {
  const aEndsBeforeB = aEnd !== null && aEnd < bStart;
  const bEndsBeforeA = bEnd !== null && bEnd < aStart;
  return !aEndsBeforeB && !bEndsBeforeA;
}

export function findOverlappingAbsence<T extends Pick<StaffAbsence, 'id' | 'staff_id' | 'start_date' | 'end_date' | 'status'>>(
  existing: T[],
  candidate: { staffId: number; startDate: string; endDate: string | null },
  ignoreId?: string | null,
): T | null {
  return (
    existing.find(
      (a) =>
        a.staff_id === candidate.staffId &&
        a.id !== ignoreId &&
        (!a.status || a.status !== 'rejected') &&
        rangesOverlap(candidate.startDate, candidate.endDate, a.start_date, a.end_date),
    ) ?? null
  );
}

export function validateAbsenceInput(
  input: AbsenceInput,
  existing: Array<Pick<StaffAbsence, 'id' | 'staff_id' | 'start_date' | 'end_date' | 'status' | 'type'>> = [],
  ignoreId?: string | null,
): AbsenceValidation {
  if (!Number.isInteger(input.staffId) || input.staffId <= 0) {
    return { ok: false, error: 'Сотрудник не найден.' };
  }
  if (!isAbsenceType(input.type)) {
    return { ok: false, error: 'Выберите тип отсутствия.' };
  }
  const type = input.type;
  if (!isValidIsoDate(input.startDate)) {
    return { ok: false, error: 'Укажите дату начала.' };
  }
  let endDate: string | null = input.endDate && input.endDate.trim() ? input.endDate.trim() : null;

  if (type === 'sick_leave') {
    if (input.openEnded) endDate = null;
  } else if (type === 'day_off') {
    if (!endDate) endDate = input.startDate;
  } else if (!endDate) {
    return { ok: false, error: 'Для отпуска укажите дату окончания.' };
  }

  if (endDate !== null) {
    if (!isValidIsoDate(endDate)) {
      return { ok: false, error: 'Проверьте дату окончания.' };
    }
    if (endDate < input.startDate) {
      return { ok: false, error: 'Дата окончания не может быть раньше даты начала.' };
    }
  }

  const noteRaw = typeof input.note === 'string' ? input.note.trim() : '';
  if (noteRaw.length > ABSENCE_NOTE_MAX) {
    return { ok: false, error: 'Комментарий слишком длинный (до ' + ABSENCE_NOTE_MAX + ' символов).' };
  }

  const overlap = findOverlappingAbsence(
    existing,
    { staffId: input.staffId, startDate: input.startDate, endDate },
    ignoreId,
  );
  if (overlap) {
    return {
      ok: false,
      error:
        'Даты пересекаются с другим отсутствием (' +
        ABSENCE_TYPE_LABELS[overlap.type].toLowerCase() +
        ', ' +
        formatAbsencePeriod(overlap) +
        '). Измените даты или отредактируйте ту запись.',
    };
  }

  return {
    ok: true,
    value: {
      staffId: input.staffId,
      type,
      startDate: input.startDate,
      endDate,
      note: noteRaw ? noteRaw : null,
    },
  };
}

/** Прибавить календарные дни к ISO-дате. */
export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return dt.getUTCFullYear() + '-' + mm + '-' + dd;
}

export type AbsenceListFilter = 'current' | 'upcoming' | 'archive';

export interface AbsenceTabBuckets<T> {
  current: T[];
  upcoming: T[];
  archive: T[];
}

/**
 * Разбиение для таба «Отсутствия»: «Сейчас», «В планах», «Архив».
 * Отклонённые заявки не показываем. Сортировка как в splitAbsencesByTime:
 * текущие и будущие по дате начала, архив от самых свежих.
 */
export function bucketAbsencesForTab<
  T extends Pick<StaffAbsence, 'start_date' | 'end_date' | 'status'>,
>(absences: T[], todayIso: string): AbsenceTabBuckets<T> {
  const visible = absences.filter((a) => !a.status || a.status !== 'rejected');
  const { current, upcoming, past } = splitAbsencesByTime(visible, todayIso);
  return { current, upcoming, archive: past };
}

/** Даты в строке списка таба «Отсутствия»: «с 12 дек · открыт (16 дн.)», «24 дек – 5 янв · 13 дн.». */
export function formatAbsenceRowPeriod(
  absence: Pick<StaffAbsence, 'start_date' | 'end_date'>,
  todayIso: string,
): string {
  if (absence.end_date === null) {
    const elapsed = daysBetween(absence.start_date, todayIso);
    // Первый день открытого больничного (начался сегодня): «1-й день», а не «открыт (0 дн.)».
    if (elapsed === 0) {
      return 'с ' + formatShortDay(absence.start_date) + ' · 1-й день';
    }
    const days = Math.max(0, elapsed);
    return 'с ' + formatShortDay(absence.start_date) + ' · открыт (' + days + ' дн.)';
  }
  const days = absenceLengthDays(absence);
  if (absence.end_date === absence.start_date) {
    return formatShortDay(absence.start_date) + ' · ' + days + ' дн.';
  }
  return (
    formatShortDay(absence.start_date) +
    ' – ' +
    formatShortDay(absence.end_date) +
    ' · ' +
    days +
    ' дн.'
  );
}

/** Мягкое напоминание для открытого больничного от 14 дней, иначе null. */
export function longOpenSickLeaveReminder(
  absence: Pick<StaffAbsence, 'type' | 'start_date' | 'end_date'>,
  todayIso: string,
): string | null {
  if (!isLongOpenSickLeave(absence, todayIso)) return null;
  const days = Math.max(0, daysBetween(absence.start_date, todayIso));
  return 'открыт ' + days + ' дн., не забудьте закрыть';
}

/** Подпись кнопки выбора дат в верхней панели. */
export function formatAbsenceDateTrigger(
  type: AbsenceType,
  startDate: string,
  endDate: string | null,
  openEnded: boolean,
): string {
  if (!isValidIsoDate(startDate)) return 'Выберите даты';
  if (type === 'sick_leave' && (openEnded || !endDate)) {
    return 'С ' + formatShortDay(startDate) + ' · Открытый больничный';
  }
  const end = endDate && isValidIsoDate(endDate) && endDate >= startDate ? endDate : startDate;
  const days = absenceLengthDays({ start_date: startDate, end_date: end });
  if (end === startDate) return formatShortDay(startDate) + ' (' + days + ' дн.)';
  return formatShortDay(startDate) + ' – ' + formatShortDay(end) + ' (' + days + ' дн.)';
}

/** Дата «По» по умолчанию при смене типа в форме. */
export function defaultEndDateForType(
  type: AbsenceType,
  startDate: string,
  currentEnd: string | null,
): string | null {
  if (!isValidIsoDate(startDate)) return currentEnd;
  if (type === 'day_off') return startDate;
  if (type === 'sick_leave') return null;
  if (currentEnd && isValidIsoDate(currentEnd) && currentEnd >= startDate) return currentEnd;
  return addDaysIso(startDate, 6);
}
