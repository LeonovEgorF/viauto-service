/**
 * Серверный слой данных для экрана «Сегодня» (/, этап 1, P2).
 *
 * Чистые функции-сборщики (build*) принимают уже загруженные записи и не ходят в БД,
 * поэтому покрыты юнит-тестами. loadTodayData() читает реальные данные через
 * существующие хранилища (Supabase или локальный режим) и собирает TodayData.
 * Все даты считаются по Europe/Minsk через minskWorkDate().
 */

import { storeMode } from './store';
import {
  buildStaffBoard,
  buildBookingUrl,
  buildDayReadiness,
  plannedManHours,
  type DayReadiness,
  buildTodayMonitor,
  emptyMonitorRows,
  toMinskMoment,
  renewalPaymentRows,
  type MonitorRows,
  type MonitorSource,
  type TodayMonitor,
  type TireCardRow,
  type StorageCardRow,
  type ShiftCashRow,
  type ClosedShiftRow,
  type TechnicalIssueRow,
} from './today-monitor';
import { listEmployees, type EmployeeRecord } from './employees-store';
import { listBrigades, type BrigadeRecord } from './brigades-store';
import { getActiveShift, listShiftHistory, minskWorkDate, type ShiftRecord } from './shifts-store';
import {
  getScheduleForDate,
  listScheduleRange,
  type ShiftScheduleEntry,
} from './shift-schedule-store';
import { listAbsences } from './absences-store';
import { getSettings } from './settings-store';
import {
  ABSENCE_TYPE_LABELS,
  activeAbsenceMapForDate,
  formatAbsencePeriod,
  type AbsenceType,
  type StaffAbsence,
} from './absences';
import { parseWorkHours, WEEKDAYS } from './hours';
import { getDefaultShiftWindowForDate, resolvePlannedShiftWindow } from './shift-hours';
import {
  addCalendarDays,
  closedAbsenceLabel,
  formatUpcomingDayLabel,
  nextThreeDates,
  shortPersonName,
} from './smeny-closed';

export * from './today-monitor';

/* ---------- Общие типы ---------- */

export type TodaySignalSeverity = 'critical' | 'warning' | 'info';

export type TodaySignalKind =
  | 'unclosed_shift'
  | 'brigades_without_brigadier'
  | 'absences_today'
  | 'unassigned_days';

export interface TodaySignal {
  kind: TodaySignalKind;
  severity: TodaySignalSeverity;
  title: string;
  text: string;
  href: string;
}

export interface TodayPerson {
  staffId: number;
  name: string;
  role: string;
}

type EmployeeLike = Pick<
  EmployeeRecord,
  'id' | 'first_name' | 'last_name' | 'phone' | 'role' | 'is_disabled'
>;

function fullName(emp: Pick<EmployeeRecord, 'first_name' | 'last_name'> | undefined): string {
  if (!emp) return 'Сотрудник';
  return [emp.first_name, emp.last_name].filter(Boolean).join(' ') || 'Сотрудник';
}

function isoWeekday(dateYmd: string): number {
  const day = new Date(dateYmd + 'T12:00:00Z').getUTCDay();
  return day === 0 ? 7 : day;
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  const a = Date.parse(fromIso + 'T12:00:00Z');
  const b = Date.parse(toIso + 'T12:00:00Z');
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

function pluralRu(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
}

/* ---------- 1. Режим работы на сегодня ---------- */

export interface TodayWorkingHours {
  date: string;
  /** 1 = Пн … 7 = Вс */
  weekday: number;
  weekdayShort: string;
  isOpen: boolean;
  isDayOff: boolean;
  openTime: string | null;
  closeTime: string | null;
  /** Сегодня действуют сезонные часы. */
  isSeason: boolean;
  /** «09:00–21:00» или «Выходной». */
  label: string;
  /** false, если в настройках нет строки work_hours и взяты значения по умолчанию. */
  fromSettings: boolean;
}

export function buildTodayWorkingHours(
  todayIso: string,
  workHoursRaw: string | null | undefined,
): TodayWorkingHours {
  const wh = parseWorkHours(workHoursRaw);
  const weekday = isoWeekday(todayIso);
  const weekdayShort = WEEKDAYS.find((d) => d.id === weekday)?.short ?? '';
  const fromSettings = Boolean((workHoursRaw ?? '').trim());
  const window = getDefaultShiftWindowForDate(todayIso, workHoursRaw);
  const isOpen = window !== null;
  const month = Number(todayIso.slice(5, 7));
  const isSeason = isOpen && wh.season && wh.seasonMonths.includes(month);
  return {
    date: todayIso,
    weekday,
    weekdayShort,
    isOpen,
    isDayOff: !isOpen,
    openTime: window?.startTime ?? null,
    closeTime: window?.endTime ?? null,
    isSeason,
    label: window ? window.startTime + '–' + window.endTime : 'Выходной',
    fromSettings,
  };
}

/* ---------- 2. Активная смена или плановый состав ---------- */

export interface TodayOpenShiftMember extends TodayPerson {
  isBrigadier: boolean;
  /** Личная смена мастера уже закрыта, а общая ещё открыта. */
  isFinished: boolean;
  isPaused: boolean;
  activePauseStartedAt: string | null;
  totalPauseMinutes: number;
}

export interface TodayOpenShift {
  state: 'open';
  id: number;
  openedAt: string;
  openedDateIso: string;
  isFromPreviousDay: boolean;
  brigadeId: number | null;
  brigadeName: string;
  members: TodayOpenShiftMember[];
  brigadier: TodayPerson | null;
  pauses: {
    activeCount: number;
    totalMinutes: number;
  };
  plannedStartTime: string | null;
  plannedEndTime: string | null;
  note: string | null;
}

export interface TodayPlannedMember extends TodayPerson {
  phone: string;
  isBrigadier: boolean;
  absence: TodayAbsenceConflict | null;
}

export interface TodayAbsenceConflict {
  absenceId: string;
  type: AbsenceType;
  label: string;
}

export interface TodayPlannedShift {
  state: 'planned';
  date: string;
  /** В графике на сегодня стоит «СТО не работает». */
  isDayOff: boolean;
  /** Есть состав, который можно открыть. */
  isAssigned: boolean;
  brigadeId: number | null;
  brigadeName: string;
  /** Состав собран без бригады («Свободный состав»). */
  isCustom: boolean;
  brigadierId: number | null;
  startTime: string | null;
  endTime: string | null;
  /** Длительность планового окна в часах. */
  hours: number | null;
  isCustomTime: boolean;
  note: string | null;
  members: TodayPlannedMember[];
  conflicts: Array<TodayAbsenceConflict & { staffId: number; name: string }>;
}

export type TodayShift = TodayOpenShift | TodayPlannedShift;

export interface TodayBuildContext {
  employees: EmployeeLike[];
  brigades: Array<Pick<BrigadeRecord, 'id' | 'name' | 'brigadier_id' | 'is_active' | 'member_ids'>>;
  absences: StaffAbsence[];
  workHoursRaw: string | null | undefined;
}

export function buildTodayOpenShift(
  shift: ShiftRecord,
  todayIso: string,
  ctx: Pick<TodayBuildContext, 'employees' | 'brigades'>,
): TodayOpenShift {
  const empById = new Map(ctx.employees.map((e) => [e.id, e]));
  const brigade =
    shift.brigade_id !== null ? ctx.brigades.find((b) => b.id === shift.brigade_id) ?? null : null;

  const members: TodayOpenShiftMember[] = shift.members.map((m) => {
    const emp = empById.get(m.employee_id);
    return {
      staffId: m.employee_id,
      name: fullName(emp),
      role: emp?.role ?? 'мастер',
      isBrigadier: m.employee_id === shift.brigadier_id,
      isFinished: m.ended_at !== null,
      isPaused: m.activePause !== null && m.ended_at === null,
      activePauseStartedAt:
        m.activePause !== null && m.ended_at === null ? m.activePause.started_at : null,
      totalPauseMinutes: m.pausesMinutes,
    };
  });
  members.sort((a, b) => {
    if (a.isBrigadier !== b.isBrigadier) return a.isBrigadier ? -1 : 1;
    return a.name.localeCompare(b.name, 'ru');
  });

  const brigEmp = empById.get(shift.brigadier_id);
  const brigadier: TodayPerson | null = shift.brigadier_id
    ? { staffId: shift.brigadier_id, name: fullName(brigEmp), role: brigEmp?.role ?? 'мастер' }
    : null;

  return {
    state: 'open',
    id: shift.id,
    openedAt: shift.started_at,
    openedDateIso: shift.work_date,
    isFromPreviousDay: shift.work_date < todayIso,
    brigadeId: shift.brigade_id,
    brigadeName: brigade?.name ?? 'Свободный состав',
    members,
    brigadier,
    pauses: {
      activeCount: members.filter((m) => m.isPaused).length,
      totalMinutes: shift.totalPausesMinutes,
    },
    plannedStartTime: shift.planned_start_time ?? null,
    plannedEndTime: shift.planned_end_time ?? null,
    note: shift.note,
  };
}

export function buildTodayPlannedShift(
  todayIso: string,
  schedule: ShiftScheduleEntry | null,
  ctx: TodayBuildContext,
): TodayPlannedShift {
  const activeById = new Map(ctx.employees.filter((e) => !e.is_disabled).map((e) => [e.id, e]));
  const absenceMap = activeAbsenceMapForDate(ctx.absences, todayIso);
  const isDayOff = Boolean(schedule?.isDayOff);
  const ids =
    schedule && !isDayOff ? schedule.memberIds.filter((id) => activeById.has(id)) : [];
  const brigadierId =
    schedule && schedule.brigadierId !== null && ids.includes(schedule.brigadierId)
      ? schedule.brigadierId
      : null;
  const brigadeId = schedule?.brigadeId ?? null;
  const brigade = brigadeId !== null ? ctx.brigades.find((b) => b.id === brigadeId) ?? null : null;

  const members: TodayPlannedMember[] = ids
    .map((id) => {
      const emp = activeById.get(id)!;
      const absence = absenceMap.get(id) ?? null;
      return {
        staffId: id,
        name: fullName(emp),
        role: emp.role,
        phone: emp.phone,
        isBrigadier: id === brigadierId,
        absence: absence
          ? { absenceId: absence.id, type: absence.type, label: closedAbsenceLabel(absence) }
          : null,
      };
    })
    .sort((a, b) => {
      if (a.isBrigadier !== b.isBrigadier) return a.isBrigadier ? -1 : 1;
      return a.name.localeCompare(b.name, 'ru');
    });

  const window = resolvePlannedShiftWindow({
    dateYmd: todayIso,
    workHoursRaw: ctx.workHoursRaw,
    plannedStartTime: schedule?.plannedStartTime,
    plannedEndTime: schedule?.plannedEndTime,
  });

  return {
    state: 'planned',
    date: todayIso,
    isDayOff,
    isAssigned: members.length > 0,
    brigadeId,
    brigadeName: brigade?.name ?? 'Свободный состав',
    isCustom: brigadeId === null,
    brigadierId,
    startTime: window?.startTime ?? null,
    endTime: window?.endTime ?? null,
    hours: window ? Math.round((window.durationMinutes / 60) * 10) / 10 : null,
    isCustomTime: window?.isCustom ?? false,
    note: schedule?.note ?? null,
    members,
    conflicts: members
      .filter((m) => m.absence !== null)
      .map((m) => ({ staffId: m.staffId, name: m.name, ...m.absence! })),
  };
}

export function buildTodayShift(
  todayIso: string,
  activeShift: ShiftRecord | null,
  schedule: ShiftScheduleEntry | null,
  ctx: TodayBuildContext,
): TodayShift {
  if (activeShift && activeShift.status === 'открыта') {
    return buildTodayOpenShift(activeShift, todayIso, ctx);
  }
  return buildTodayPlannedShift(todayIso, schedule, ctx);
}

/* ---------- 3. Живые сигналы ---------- */

export interface UnclosedShiftSignal {
  shiftId: number;
  workDate: string;
  daysAgo: number;
  brigadierName: string;
  brigadeName: string;
}

export interface BrigadeWithoutBrigadier {
  brigadeId: number;
  name: string;
}

export interface TodayAbsenceItem {
  absenceId: string;
  staffId: number;
  name: string;
  role: string;
  type: AbsenceType;
  typeLabel: string;
  /** Короткий статус: «Больничный», «Отпуск до 5 янв.». */
  label: string;
  dateRange: string;
  startDate: string;
  endDate: string | null;
  /** Запланирован или уже стоит в смене на сегодня. */
  isScheduledToday: boolean;
}

export interface TodayAbsencesSummary {
  items: TodayAbsenceItem[];
  absentCount: number;
  totalActiveMasters: number;
  inServiceCount: number;
}

export interface UnassignedDaysSummary {
  count: number;
  dates: string[];
}

export interface TodaySignalsData {
  unclosedShift: UnclosedShiftSignal | null;
  brigadesWithoutBrigadier: BrigadeWithoutBrigadier[];
  absencesToday: TodayAbsencesSummary;
  unassignedDays: UnassignedDaysSummary;
  /** Только сработавшие сигналы, по убыванию важности. */
  signals: TodaySignal[];
}

/** Открытая смена, начатая вчера или раньше (по дате смены в Минске). */
export function findUnclosedShift(
  activeShift: ShiftRecord | null,
  todayIso: string,
  ctx: Pick<TodayBuildContext, 'employees' | 'brigades'>,
): UnclosedShiftSignal | null {
  if (!activeShift || activeShift.status !== 'открыта') return null;
  if (!(activeShift.work_date < todayIso)) return null;
  const brig = ctx.employees.find((e) => e.id === activeShift.brigadier_id);
  const brigade =
    activeShift.brigade_id !== null
      ? ctx.brigades.find((b) => b.id === activeShift.brigade_id) ?? null
      : null;
  return {
    shiftId: activeShift.id,
    workDate: activeShift.work_date,
    daysAgo: Math.max(1, daysBetweenIso(activeShift.work_date, todayIso)),
    brigadierName: fullName(brig),
    brigadeName: brigade?.name ?? 'Свободный состав',
  };
}

/** Активные бригады без действующего бригадира (как в карточках бригад на /smeny). */
export function findBrigadesWithoutBrigadier(
  brigades: TodayBuildContext['brigades'],
  employees: EmployeeLike[],
): BrigadeWithoutBrigadier[] {
  const activeIds = new Set(employees.filter((e) => !e.is_disabled).map((e) => e.id));
  return brigades
    .filter((b) => b.is_active)
    .filter((b) => {
      if (b.brigadier_id === null) return true;
      if (!activeIds.has(b.brigadier_id)) return true;
      return !b.member_ids.includes(b.brigadier_id);
    })
    .map((b) => ({ brigadeId: b.id, name: b.name }));
}

/** Кто отсутствует сегодня и сколько активных мастеров в строю. */
export function buildTodayAbsences(
  todayIso: string,
  ctx: Pick<TodayBuildContext, 'employees' | 'absences'>,
  scheduledTodayIds: number[],
): TodayAbsencesSummary {
  const absenceMap = activeAbsenceMapForDate(ctx.absences, todayIso);
  const scheduled = new Set(scheduledTodayIds);
  const items: TodayAbsenceItem[] = [];
  for (const emp of ctx.employees) {
    if (emp.is_disabled) continue;
    const absence = absenceMap.get(emp.id);
    if (!absence) continue;
    items.push({
      absenceId: absence.id,
      staffId: emp.id,
      name: fullName(emp),
      role: emp.role,
      type: absence.type,
      typeLabel: ABSENCE_TYPE_LABELS[absence.type],
      label: closedAbsenceLabel(absence),
      dateRange: formatAbsencePeriod(absence, { active: true }),
      startDate: absence.start_date,
      endDate: absence.end_date,
      isScheduledToday: scheduled.has(emp.id),
    });
  }
  items.sort((a, b) => a.name.localeCompare(b.name, 'ru'));

  const masters = ctx.employees.filter((e) => !e.is_disabled && e.role === 'мастер');
  const absentMasters = masters.filter((e) => absenceMap.has(e.id)).length;
  return {
    items,
    absentCount: items.length,
    totalActiveMasters: masters.length,
    inServiceCount: Math.max(0, masters.length - absentMasters),
  };
}

/* ---------- 4. Ближайшие 3 дня ---------- */

export interface TodayUpcomingDay {
  date: string;
  label: string;
  assigned: boolean;
  isDayOff: boolean;
  brigadeId: number | null;
  brigadeName: string;
  memberIds: number[];
  names: string[];
  /** «А. Козлов, И. Петров» */
  namesLabel: string;
}

/** Следующие 3 календарных дня, та же логика, что в виджете «Ближайшие 3 дня» на /smeny. */
export function buildUpcomingDays(
  todayIso: string,
  upcomingSchedule: ShiftScheduleEntry[],
  ctx: Pick<TodayBuildContext, 'employees' | 'brigades'>,
): TodayUpcomingDay[] {
  const empById = new Map(ctx.employees.map((e) => [e.id, e]));
  const byDate = new Map(upcomingSchedule.map((entry) => [entry.workDate, entry]));
  return nextThreeDates(todayIso).map((date) => {
    const entry = byDate.get(date) ?? null;
    const memberIds =
      entry && !entry.isDayOff ? entry.memberIds.filter((id) => empById.has(id)) : [];
    const brigade =
      entry && entry.brigadeId !== null
        ? ctx.brigades.find((b) => b.id === entry.brigadeId) ?? null
        : null;
    const names = memberIds
      .map((id) => empById.get(id)!)
      .sort((a, b) => {
        if (entry?.brigadierId === a.id) return -1;
        if (entry?.brigadierId === b.id) return 1;
        return fullName(a).localeCompare(fullName(b), 'ru');
      })
      .map((emp) => shortPersonName(emp.first_name, emp.last_name));
    return {
      date,
      label: formatUpcomingDayLabel(date),
      assigned: memberIds.length > 0,
      isDayOff: Boolean(entry?.isDayOff),
      brigadeId: entry?.brigadeId ?? null,
      brigadeName: brigade?.name ?? 'Свободный состав',
      memberIds,
      names,
      namesLabel: names.join(', '),
    };
  });
}

export function findUnassignedDays(upcoming: TodayUpcomingDay[]): UnassignedDaysSummary {
  const dates = upcoming.filter((d) => !d.assigned).map((d) => d.date);
  return { count: dates.length, dates };
}

export function buildTodaySignals(input: {
  unclosedShift: UnclosedShiftSignal | null;
  brigadesWithoutBrigadier: BrigadeWithoutBrigadier[];
  absencesToday: TodayAbsencesSummary;
  unassignedDays: UnassignedDaysSummary;
  upcomingDays: TodayUpcomingDay[];
}): TodaySignal[] {
  const signals: TodaySignal[] = [];
  const u = input.unclosedShift;
  if (u) {
    signals.push({
      kind: 'unclosed_shift',
      severity: 'critical',
      title:
        u.daysAgo === 1 ? 'Вчерашняя смена не закрыта' : 'Смена не закрыта ' + u.daysAgo + ' дн. назад',
      text: u.brigadeName + ' · бригадир ' + u.brigadierName,
      href: '/smeny',
    });
  }

  const noBrig = input.brigadesWithoutBrigadier;
  if (noBrig.length > 0) {
    signals.push({
      kind: 'brigades_without_brigadier',
      severity: 'warning',
      title:
        noBrig.length +
        ' ' +
        pluralRu(noBrig.length, 'бригада', 'бригады', 'бригад') +
        ' без бригадира',
      text: noBrig.map((b) => b.name).join(', '),
      href: '/brigady',
    });
  }

  const abs = input.absencesToday;
  if (abs.absentCount > 0) {
    const scheduled = abs.items.some((i) => i.isScheduledToday);
    signals.push({
      kind: 'absences_today',
      severity: scheduled ? 'warning' : 'info',
      title:
        'Сегодня отсутствуют: ' +
        abs.absentCount +
        ' · в строю ' +
        abs.inServiceCount +
        ' из ' +
        abs.totalActiveMasters,
      text: abs.items.map((i) => i.name + ' (' + i.label + ')').join(', '),
      href: '/brigady?tab=absences',
    });
  }

  const un = input.unassignedDays;
  if (un.count > 0) {
    const labels = new Map(input.upcomingDays.map((d) => [d.date, d.label]));
    signals.push({
      kind: 'unassigned_days',
      severity: 'warning',
      title:
        'Не назначено ' + un.count + ' ' + pluralRu(un.count, 'день', 'дня', 'дней') + ' из ближайших 3',
      text: un.dates.map((d) => labels.get(d) ?? d).join(', '),
      href: '/grafik',
    });
  }
  return signals;
}

/* ---------- Сборка ---------- */

export interface TodayDataInput {
  todayIso: string;
  workHoursRaw: string | null | undefined;
  activeShift: ShiftRecord | null;
  todaySchedule: ShiftScheduleEntry | null;
  upcomingSchedule: ShiftScheduleEntry[];
  employees: EmployeeLike[];
  brigades: TodayBuildContext['brigades'];
  absences: StaffAbsence[];
  /** Строки для монитора v7; без них показываются честные нули. */
  monitorRows?: MonitorRows;
  nowMinutes?: number;
  postsCount?: number | null;
  slotMinutes?: number | null;
  /** Закрытые смены за неделю для графика часов; null, если загрузка упала. */
  shiftHistory?: ShiftRecord[] | null;
  siteUrl?: string | null;
}

export interface TodayData {
  todayIso: string;
  workingHours: TodayWorkingHours;
  shift: TodayShift;
  signalsData: TodaySignalsData;
  signals: TodaySignal[];
  upcomingDays: TodayUpcomingDay[];
  /** Данные блоков v7: выручка, график, шкала дня, записи и внимание. */
  monitor: TodayMonitor;
  readiness: DayReadiness;
  bookingUrl: string;
}

export function buildTodayData(input: TodayDataInput): TodayData {
  const ctx: TodayBuildContext = {
    employees: input.employees,
    brigades: input.brigades,
    absences: input.absences,
    workHoursRaw: input.workHoursRaw,
  };
  const workingHours = buildTodayWorkingHours(input.todayIso, input.workHoursRaw);
  const shift = buildTodayShift(input.todayIso, input.activeShift, input.todaySchedule, ctx);

  const scheduledTodayIds =
    shift.state === 'open'
      ? shift.members.filter((m) => !m.isFinished).map((m) => m.staffId)
      : shift.members.map((m) => m.staffId);

  const upcomingDays = buildUpcomingDays(input.todayIso, input.upcomingSchedule, ctx);
  const signalsData: TodaySignalsData = {
    unclosedShift: findUnclosedShift(input.activeShift, input.todayIso, ctx),
    brigadesWithoutBrigadier: findBrigadesWithoutBrigadier(input.brigades, input.employees),
    absencesToday: buildTodayAbsences(input.todayIso, ctx, scheduledTodayIds),
    unassignedDays: { count: 0, dates: [] },
    signals: [],
  };
  signalsData.unassignedDays = findUnassignedDays(upcomingDays);
  signalsData.signals = buildTodaySignals({ ...signalsData, upcomingDays });

  const planWin = resolvePlannedShiftWindow({
    dateYmd: input.todayIso,
    workHoursRaw: input.workHoursRaw,
    plannedStartTime:
      shift.state === 'open' ? shift.plannedStartTime : (input.todaySchedule?.plannedStartTime ?? null),
    plannedEndTime:
      shift.state === 'open' ? shift.plannedEndTime : (input.todaySchedule?.plannedEndTime ?? null),
  });
  const planIds =
    shift.state === 'open' && shift.isFromPreviousDay
      ? input.todaySchedule && !input.todaySchedule.isDayOff
        ? input.todaySchedule.memberIds
        : []
      : scheduledTodayIds;
  const plannedHours = plannedManHours(planWin ? planWin.durationMinutes / 60 : 0, new Set(planIds).size);
  const monitor = buildTodayMonitor({
      todayIso: input.todayIso,
      nowMinutes: input.nowMinutes ?? 0,
      openTime: shift.state === 'planned' && shift.isDayOff ? null : (workingHours.openTime ?? (shift.state === 'planned' && shift.isAssigned ? shift.startTime : shift.state === 'open' ? shift.plannedStartTime : null)),
      closeTime: workingHours.closeTime ?? (shift.state === 'planned' ? shift.endTime : shift.plannedEndTime),
      rows: input.monitorRows ?? emptyMonitorRows(),
      posts: input.postsCount,
      slotMinutes: input.slotMinutes,
      staff: buildStaffBoard(shift, signalsData.absencesToday),
      shiftHistory: input.shiftHistory,
      plannedHours,
      base: {
        unclosedShift: signalsData.unclosedShift,
        upcomingDays: upcomingDays.map((d) =>
          d.isDayOff || d.assigned || getDefaultShiftWindowForDate(d.date, input.workHoursRaw)
            ? d
            : { ...d, isDayOff: true },
        ),
        brigadesWithoutBrigadier: signalsData.brigadesWithoutBrigadier,
        absences: signalsData.absencesToday,
      },
  });
  return {
    todayIso: input.todayIso,
    workingHours,
    shift,
    signalsData,
    signals: signalsData.signals,
    upcomingDays,
    monitor,
    readiness: buildDayReadiness({
      todayIso: input.todayIso,
      timeline: monitor.timeline,
      shift,
      absences: signalsData.absencesToday,
    }),
    bookingUrl: buildBookingUrl(input.siteUrl),
  };
}

/* ---------- Загрузка строк монитора из Supabase ---------- */

const CARD_COLUMNS =
  'id,source,is_confirmed,created_at,slot_at,status,close_result,client_id,client_name,client_phone,' +
  'car_type,car_radius,car_brand,base_amount,total_amount,post_id,payment_method,paid_terminal,paid_cash,' +
  'closed_at,cancelled_at,brigade_shift_id,storage_card_id';

async function fetchRows<T>(tableAndQuery: string): Promise<T[]> {
  const url = process.env.SUPABASE_URL!.replace(/\/$/, '') + '/rest/v1/' + tableAndQuery;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const res = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
    headers: { apikey: key, Authorization: 'Bearer ' + key },
  });
  if (!res.ok) throw new Error('Supabase: ошибка запроса ' + res.status);
  const rows: unknown = await res.json();
  if (!Array.isArray(rows)) throw new Error('Supabase: неожиданный ответ');
  return rows as T[];
}

function minskStart(iso: string): string {
  return '"' + iso + 'T00:00:00+03:00"';
}

/** Каждый источник читается отдельно: отсутствие таблицы или ошибка дают пустой список. */
export async function loadMonitorRows(todayIso: string): Promise<MonitorRows> {
  if (storeMode() !== 'supabase') return emptyMonitorRows([], false);
  const fromIso = addCalendarDays(todayIso, -7);
  const untilIso = addCalendarDays(todayIso, 2);
  const failed: MonitorSource[] = [];
  const safe = async <T>(source: MonitorSource, load: () => Promise<T[]>): Promise<T[]> => {
    try {
      return await load();
    } catch {
      failed.push(source);
      return [];
    }
  };
  const range = (col: string) =>
    'and(' + col + '.gte.' + minskStart(fromIso) + ',' + col + '.lt.' + minskStart(untilIso) + ')';
  const cardFilter =
    '&or=' +
    encodeURIComponent('(' + range('slot_at') + ',' + range('closed_at') + ')') +
    '&order=id.desc&limit=1000';

  const [tireCards, storageCards, shiftCash, closedShifts, issues] = await Promise.all([
    safe<TireCardRow>('tire_cards', () =>
      fetchRows<TireCardRow>('tire_cards?select=' + CARD_COLUMNS + ',tire_card_extras(extras(name))' + cardFilter).catch(
        () => fetchRows<TireCardRow>('tire_cards?select=' + CARD_COLUMNS + cardFilter),
      ),
    ),
    safe<StorageCardRow>('storage_cards', async () => {
      const cards = await fetchRows<StorageCardRow>(
        'storage_cards?select=*&or=' +
          encodeURIComponent('(status.eq."шины приняты",created_at.gte.' + minskStart(fromIso) + ')') +
          '&order=id.desc&limit=1000',
      );
      const renewed = await fetchRows<StorageCardRow>(
        'storage_cards?select=*&renewed_at=gte.' +
          encodeURIComponent(fromIso + 'T00:00:00+03:00') +
          '&order=id.desc&limit=1000',
      ).catch(() => [] as StorageCardRow[]);
      const payments = renewalPaymentRows(renewed).filter(
        (r) => (toMinskMoment(r.created_at)?.date ?? '') >= fromIso,
      );
      return payments.length ? [...cards, ...payments] : cards;
    }),
    safe<ShiftCashRow>('shift_cash', () =>
      fetchRows<ShiftCashRow>(
        'shift_cash?select=id,brigade_shift_id,cash_amount,card_amount,entered_at&entered_at=gte.' +
          encodeURIComponent(addCalendarDays(fromIso, -1) + 'T00:00:00+03:00') +
          '&order=entered_at.desc&limit=500',
      ),
    ),
    safe<ClosedShiftRow>('brigade_shifts', () =>
      fetchRows<ClosedShiftRow>(
        'brigade_shifts?select=id,work_date,status,brigade_id&status=eq.' +
          encodeURIComponent('закрыта') +
          '&work_date=gte.' + fromIso + '&work_date=lte.' + todayIso + '&limit=200',
      ),
    ),
    safe<TechnicalIssueRow>('technical_issues', () =>
      fetchRows<TechnicalIssueRow>(
        'technical_issues?select=*&event_at=gte.' +
          encodeURIComponent(fromIso + 'T00:00:00+03:00') +
          '&order=event_at.desc&limit=50',
      ),
    ),
  ]);
  return { tireCards, storageCards, shiftCash, closedShifts, issues, failed };
}

/** Загружает реальные данные экрана «Сегодня». Ошибки источников не роняют экран. */
export async function loadTodayData(now: Date = new Date()): Promise<TodayData> {
  const todayIso = minskWorkDate(now);
  const upcomingDates = nextThreeDates(todayIso);
  const [settings, activeShift, todaySchedule, upcomingSchedule, employees, brigades, absences, monitorRows, shiftHistory] =
    await Promise.all([
      getSettings().catch(() => null),
      getActiveShift().catch(() => null),
      getScheduleForDate(todayIso).catch(() => null),
      listScheduleRange(upcomingDates[0], upcomingDates[2]).catch((): ShiftScheduleEntry[] => []),
      listEmployees().catch((): EmployeeRecord[] => []),
      listBrigades().catch((): BrigadeRecord[] => []),
      listAbsences().catch((): StaffAbsence[] => []),
      loadMonitorRows(todayIso).catch(() =>
        emptyMonitorRows(['tire_cards', 'storage_cards', 'shift_cash', 'brigade_shifts', 'technical_issues']),
      ),
      listShiftHistory(8).catch(() => null),
    ]);

  return buildTodayData({
    todayIso,
    workHoursRaw: settings?.work_hours ?? null,
    activeShift,
    todaySchedule,
    upcomingSchedule,
    employees,
    brigades,
    absences,
    monitorRows,
    nowMinutes: toMinskMoment(now)?.minutes ?? 0,
    postsCount: settings?.posts_count ?? null,
    slotMinutes: settings?.slot_minutes ?? null,
    shiftHistory,
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? null,
  });
}
