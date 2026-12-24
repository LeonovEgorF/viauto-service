import type { EmployeeRecord } from '@/lib/employees-store';
import type { BrigadeRecord } from '@/lib/brigades-store';
import type { ShiftRecord } from '@/lib/shifts-store';
import type { ShiftScheduleEntry } from '@/lib/shift-schedule-store';
import { stoWeekdayFromIso } from '@/lib/smeny-week';
import { formatHours, pluralShifts, shiftDurationHours } from './smeny-helpers';

/**
 * Чистая логика отображения дня календаря Графика: что показать вместо плана
 * (факт закрытых смен), какие бригады/бригадиры/сотрудники, бейдж часов и т.п.
 * Общая для месячной сетки и недельного списка.
 */

export interface BrigadeTheme {
  dot: string;
  bg: string;
  border: string;
  text: string;
}

export const BRIGADE_THEMES: BrigadeTheme[] = [
  {
    dot: `var(--brig-1-dot)`,
    bg: `var(--brig-1-bg)`,
    border: `var(--brig-1-border)`,
    text: `var(--brig-1-text)`,
  },
  {
    dot: `var(--brig-2-dot)`,
    bg: `var(--brig-2-bg)`,
    border: `var(--brig-2-border)`,
    text: `var(--brig-2-text)`,
  },
  {
    dot: `var(--brig-3-dot)`,
    bg: `var(--brig-3-bg)`,
    border: `var(--brig-3-border)`,
    text: `var(--brig-3-text)`,
  },
  {
    dot: `var(--brig-4-dot)`,
    bg: `var(--brig-4-bg)`,
    border: `var(--brig-4-border)`,
    text: `var(--brig-4-text)`,
  },
  {
    dot: `var(--brig-5-dot)`,
    bg: `var(--brig-5-bg)`,
    border: `var(--brig-5-border)`,
    text: `var(--brig-5-text)`,
  },
  {
    dot: `var(--brig-6-dot)`,
    bg: `var(--brig-6-bg)`,
    border: `var(--brig-6-border)`,
    text: `var(--brig-6-text)`,
  },
];

export interface CalendarCell {
  isoDate: string;
  dayNum: number;
  inCurrentMonth: boolean;
}

/** Все закрытые смены одного дня. */
export interface DayFact {
  shifts: ShiftRecord[];
  totalHours: number;
  count: number;
}

export function buildFactByDate(history: ShiftRecord[]): Map<string, DayFact> {
  const map = new Map<string, DayFact>();
  for (const s of history) {
    const duration = shiftDurationHours(s);
    const prev = map.get(s.work_date);
    if (!prev) {
      map.set(s.work_date, { shifts: [s], totalHours: duration, count: 1 });
    } else {
      map.set(s.work_date, {
        shifts: [...prev.shifts, s],
        totalHours: Math.round((prev.totalHours + duration) * 10) / 10,
        count: prev.count + 1,
      });
    }
  }
  return map;
}

/** Сводит данные нескольких смен одного дня: бригады, бригадиры, состав, заметки. */
export function factGroupsOf(fact: { shifts: ShiftRecord[] }) {
  const brigadeIds: number[] = [];
  const brigadierIds: number[] = [];
  const memberIds: number[] = [];
  const notes: string[] = [];
  for (const s of fact.shifts) {
    if (s.brigade_id !== null && !brigadeIds.includes(s.brigade_id)) {
      brigadeIds.push(s.brigade_id);
    }
    if (s.brigadier_id > 0 && !brigadierIds.includes(s.brigadier_id)) {
      brigadierIds.push(s.brigadier_id);
    }
    for (const m of s.members) {
      if (!memberIds.includes(m.employee_id)) memberIds.push(m.employee_id);
    }
    const note = s.note?.trim();
    if (note && !notes.includes(note)) notes.push(note);
  }
  return { brigadeIds, brigadierIds, memberIds, notes };
}

export interface ScheduleDayDisplayInput {
  isoDate: string;
  entry: ShiftScheduleEntry | null;
  fact: DayFact | null;
  todayDate: string;
  openDay: string | null;
  activeShift: ShiftRecord | null;
  nowMs: number;
  workingDaysSet: Set<number>;
  brigadeById: Map<number, BrigadeRecord>;
  allEmpById: Map<number, EmployeeRecord>;
  brigadeThemeMap: Map<number, BrigadeTheme>;
  /** Месячная сетка: вне текущего месяца день не рисуем как рабочий. */
  inCurrentMonth: boolean;
}

export interface ScheduleDayDisplay {
  isToday: boolean;
  isOpen: boolean;
  useFact: boolean;
  displayNote: string | null;
  isDayOff: boolean;
  isStoDefaultOff: boolean;
  brig: BrigadeRecord | null;
  brigTheme: BrigadeTheme | null;
  brigadeLabel: string | null;
  displayBrigadiers: EmployeeRecord[];
  brigadierLabel: string;
  displayMembers: EmployeeRecord[];
  hasShiftData: boolean;
  missingBrigadier: boolean;
  isPastDay: boolean;
  pastHasContent: boolean;
  pastLocked: boolean;
  canAssignPlaceholder: boolean;
  cellAccent: string | undefined;
  factHoursLabel: string | null;
  liveShiftToday: ShiftRecord | null;
  livePausedToday: boolean;
  liveHoursToday: number;
}

export function buildScheduleDayDisplay(
  input: ScheduleDayDisplayInput,
): ScheduleDayDisplay {
  const {
    isoDate,
    entry,
    fact,
    todayDate,
    openDay,
    activeShift,
    nowMs,
    workingDaysSet,
    brigadeById,
    allEmpById,
    brigadeThemeMap,
    inCurrentMonth,
  } = input;

  const isToday = isoDate === todayDate;
  const isOpen = isoDate === openDay;

  // Факт из history важнее плана: показываем, что реально отработали.
  // За день может быть несколько закрытых смен — собираем все.
  const useFact = fact !== null;
  const factGroups = useFact ? factGroupsOf(fact) : null;
  const displayBrigadeIds = useFact
    ? factGroups!.brigadeIds
    : entry && entry.brigadeId !== null
      ? [entry.brigadeId]
      : [];
  const displayBrigadierIds = useFact
    ? factGroups!.brigadierIds
    : entry && entry.brigadierId !== null
      ? [entry.brigadierId]
      : [];
  const displayMemberIds = useFact
    ? factGroups!.memberIds
    : entry
      ? entry.memberIds
      : [];
  const displayNote = useFact
    ? factGroups!.notes.join(' · ') || null
    : entry
      ? entry.note
      : null;

  const isDayOff = !useFact && Boolean(entry?.isDayOff);
  const isStoDefaultOff =
    inCurrentMonth &&
    !entry &&
    !fact &&
    !workingDaysSet.has(stoWeekdayFromIso(isoDate));

  const displayBrigs = displayBrigadeIds
    .map((id) => brigadeById.get(id))
    .filter((b): b is BrigadeRecord => Boolean(b));
  const brig = displayBrigs[0] ?? null;
  const brigTheme = brig
    ? brigadeThemeMap.get(brig.id) ?? BRIGADE_THEMES[0]
    : null;
  const brigadeLabel =
    displayBrigs.length > 0 ? displayBrigs.map((b) => b.name).join(' + ') : null;
  const displayBrigadiers = displayBrigadierIds
    .map((id) => allEmpById.get(id))
    .filter((e): e is EmployeeRecord => Boolean(e));
  const brigadierLabel = displayBrigadiers.map((e) => e.first_name).join(', ');
  const displayMembers = displayMemberIds
    .map((id) => allEmpById.get(id))
    .filter((e): e is EmployeeRecord => Boolean(e));

  const hasShiftData = !isDayOff && (brig !== null || displayMembers.length > 0);
  const missingBrigadier = hasShiftData && displayBrigadiers.length === 0;

  const isPastDay = isoDate < todayDate;
  const pastHasContent = isPastDay && (Boolean(entry) || Boolean(fact));
  const pastLocked = isPastDay && !pastHasContent;
  const canAssignPlaceholder =
    !isPastDay &&
    inCurrentMonth &&
    isoDate >= todayDate &&
    !isDayOff &&
    !isStoDefaultOff &&
    !hasShiftData;

  const cellAccent = isDayOff
    ? 'var(--cal-accent-dayoff)'
    : brigTheme
      ? brigTheme.dot
      : hasShiftData
        ? 'var(--cal-accent-warn)'
        : isToday
          ? 'var(--cal-accent-today)'
          : undefined;

  const factHoursLabel = fact
    ? fact.count > 1
      ? pluralShifts(fact.count) + ' · ' + formatHours(fact.totalHours)
      : formatHours(fact.totalHours)
    : null;

  const liveShiftToday =
    isToday && activeShift && activeShift.work_date === isoDate ? activeShift : null;
  const liveActiveMembers = liveShiftToday
    ? liveShiftToday.members.filter((m) => m.ended_at === null)
    : [];
  const livePausedToday =
    liveActiveMembers.length > 0 &&
    liveActiveMembers.every((m) => m.activePause !== null);
  const liveHoursToday = liveShiftToday
    ? shiftDurationHours(liveShiftToday, nowMs > 0 ? nowMs : undefined)
    : 0;

  return {
    isToday,
    isOpen,
    useFact,
    displayNote,
    isDayOff,
    isStoDefaultOff,
    brig,
    brigTheme,
    brigadeLabel,
    displayBrigadiers,
    brigadierLabel,
    displayMembers,
    hasShiftData,
    missingBrigadier,
    isPastDay,
    pastHasContent,
    pastLocked,
    canAssignPlaceholder,
    cellAccent,
    factHoursLabel,
    liveShiftToday,
    livePausedToday,
    liveHoursToday,
  };
}
