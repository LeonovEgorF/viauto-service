import { parseWorkHours } from './hours';

/**
 * Чистая логика расчёта планового окна смены (начало/конец) из общих часов работы
 * сервиса (service_settings.work_hours) и индивидуальных переопределений в графике
 * (shift_schedule.planned_start_time / planned_end_time) или открытой смене
 * (brigade_shifts.planned_start_time / planned_end_time).
 */

export interface PlannedShiftWindow {
  startTime: string;
  endTime: string;
  startMinutes: number;
  endMinutes: number;
  durationMinutes: number;
  /** true, если время отличается от дефолта по графику сервиса на эту дату */
  isCustom: boolean;
}

export interface ActiveShiftPlanStatus {
  isOvertime: boolean;
  remainingMinutes: number;
  overtimeMinutes: number;
  progressPercent: number;
  label: string;
}

const TIME_RE = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;

export function isValidShiftTime(value: string | null | undefined): value is string {
  return typeof value === 'string' && TIME_RE.test(value.trim());
}

export function normalizeShiftTime(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return TIME_RE.test(trimmed) ? trimmed : null;
}

export function parseShiftTimeMinutes(hm: string): number | null {
  const clean = normalizeShiftTime(hm);
  if (!clean) return null;
  const [h, m] = clean.split(':').map(Number);
  return h * 60 + m;
}

export function formatShiftDurationShort(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return m + ' мин';
  if (m === 0) return h + ' ч';
  return h + ' ч ' + m + ' мин';
}

export function formatShiftWindowRange(
  window: Pick<PlannedShiftWindow, 'startTime' | 'endTime'>,
): string {
  return window.startTime + '–' + window.endTime;
}

export function formatShiftWindowLabel(
  window: Pick<PlannedShiftWindow, 'startTime' | 'endTime' | 'durationMinutes'>,
): string {
  return window.startTime + '–' + window.endTime + ' · ' + formatShiftDurationShort(window.durationMinutes);
}

function isoWeekday(dateYmd: string): number {
  const d = new Date(dateYmd + 'T12:00:00Z');
  const day = d.getUTCDay();
  return day === 0 ? 7 : day;
}

function monthOfDate(dateYmd: string): number {
  return Number(dateYmd.slice(5, 7));
}

function daysBetweenYmd(fromYmd: string, toYmd: string): number {
  const a = Date.parse(fromYmd + 'T12:00:00Z');
  const b = Date.parse(toYmd + 'T12:00:00Z');
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

export function minskNowDateAndMinutes(now: Date | number): { date: string; minutes: number } | null {
  const d = typeof now === 'number' ? new Date(now) : now;
  if (!Number.isFinite(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Minsk',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const y = get('year');
  const mo = get('month');
  const da = get('day');
  const hRaw = Number(get('hour'));
  const mi = Number(get('minute'));
  if (!y || !mo || !da || !Number.isFinite(hRaw) || !Number.isFinite(mi)) return null;
  const h = hRaw === 24 ? 0 : hRaw;
  return { date: y + '-' + mo + '-' + da, minutes: h * 60 + mi };
}

/**
 * Вычисляет дефолтное плановое окно смены на дату YYYY-MM-DD
 * из service_settings.work_hours. Возвращает null, если по графику сервиса выходной.
 */
export function getDefaultShiftWindowForDate(
  dateYmd: string,
  workHoursRaw: string | null | undefined,
): PlannedShiftWindow | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateYmd)) return null;
  const wh = parseWorkHours(workHoursRaw);
  const weekday = isoWeekday(dateYmd);
  if (!wh.days.includes(weekday)) return null;

  const month = monthOfDate(dateYmd);
  const useSeason = wh.season && wh.seasonMonths.includes(month);
  const startTime = normalizeShiftTime(useSeason ? wh.seasonFrom : wh.from);
  const endTime = normalizeShiftTime(useSeason ? wh.seasonTo : wh.to);
  if (!startTime || !endTime) return null;

  const startMinutes = parseShiftTimeMinutes(startTime);
  const endMinutes = parseShiftTimeMinutes(endTime);
  if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes) return null;

  return {
    startTime,
    endTime,
    startMinutes,
    endMinutes,
    durationMinutes: endMinutes - startMinutes,
    isCustom: false,
  };
}

/**
 * Резолвит итоговое плановое окно смены: приоритет у явного planned_start_time / planned_end_time,
 * иначе дефолт из service_settings.work_hours на эту дату.
 */
export function resolvePlannedShiftWindow(input: {
  dateYmd: string;
  workHoursRaw: string | null | undefined;
  plannedStartTime?: string | null;
  plannedEndTime?: string | null;
}): PlannedShiftWindow | null {
  const def = getDefaultShiftWindowForDate(input.dateYmd, input.workHoursRaw);
  const customStart = normalizeShiftTime(input.plannedStartTime);
  const customEnd = normalizeShiftTime(input.plannedEndTime);

  const startTime = customStart ?? def?.startTime ?? null;
  const endTime = customEnd ?? def?.endTime ?? null;
  if (!startTime || !endTime) return def;

  const startMinutes = parseShiftTimeMinutes(startTime);
  const endMinutes = parseShiftTimeMinutes(endTime);
  if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes) {
    return def;
  }

  const isCustom =
    def === null || startTime !== def.startTime || endTime !== def.endTime;

  return {
    startTime,
    endTime,
    startMinutes,
    endMinutes,
    durationMinutes: endMinutes - startMinutes,
    isCustom,
  };
}

/**
 * Считает живой статус активной смены относительно планового конца
 * по текущему времени в Europe/Minsk.
 */
export function computeActiveShiftPlanStatus(
  window: PlannedShiftWindow,
  now: Date | number | { minutes: number; date?: string },
  workDate?: string,
): ActiveShiftPlanStatus {
  let effectiveNowMinutes: number;
  if (typeof now === 'object' && !(now instanceof Date)) {
    const dayOffset = workDate && now.date ? daysBetweenYmd(workDate, now.date) : 0;
    effectiveNowMinutes = now.minutes + dayOffset * 1440;
  } else {
    const parsed = minskNowDateAndMinutes(now);
    if (!parsed) {
      return {
        isOvertime: false,
        remainingMinutes: window.durationMinutes,
        overtimeMinutes: 0,
        progressPercent: 0,
        label: 'До ' + window.endTime,
      };
    }
    const dayOffset = workDate ? daysBetweenYmd(workDate, parsed.date) : 0;
    effectiveNowMinutes = parsed.minutes + dayOffset * 1440;
  }

  if (effectiveNowMinutes > window.endMinutes) {
    const overtimeMinutes = effectiveNowMinutes - window.endMinutes;
    return {
      isOvertime: true,
      remainingMinutes: 0,
      overtimeMinutes,
      progressPercent: 100,
      label: 'Сверх графика +' + formatShiftDurationShort(overtimeMinutes),
    };
  }

  const remainingMinutes = Math.max(0, window.endMinutes - effectiveNowMinutes);
  const elapsed = effectiveNowMinutes - window.startMinutes;
  const progressPercent =
    window.durationMinutes > 0
      ? Math.min(100, Math.max(0, Math.round((elapsed / window.durationMinutes) * 100)))
      : 0;

  return {
    isOvertime: false,
    remainingMinutes,
    overtimeMinutes: 0,
    progressPercent,
    label:
      remainingMinutes > 0
        ? 'До ' + window.endTime + ' · осталось ' + formatShiftDurationShort(remainingMinutes)
        : 'До ' + window.endTime + ' · пора закрывать',
  };
}
