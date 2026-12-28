/**
 * Расчёты вкладки «История» в «Сменах»: эффективные часы участников
 * (manual_hours ?? часы по таймеру), сумма человеко-часов смены,
 * табель «По мастерам» с плановыми часами по графику и CSV-выгрузки.
 * Чистый модуль без fs: можно импортировать на клиенте и в тестах.
 */

import { resolvePlannedShiftWindow } from './shift-hours';

export type HistoryPeriod = '7' | '30' | 'all';

export interface HistoryMemberLike {
  employee_id: number;
  hours: number | null;
  manual_hours: number | null;
  workedMinutes: number;
}

export interface HistoryShiftLike {
  id: number;
  work_date: string;
  brigade_id: number | null;
  brigadier_id: number;
  started_at: string;
  closed_at: string | null;
  note: string | null;
  members: HistoryMemberLike[];
}

export interface HistoryScheduleLike {
  workDate: string;
  brigadeId: number | null;
  brigadierId: number | null;
  memberIds: number[];
  isDayOff: boolean;
  plannedStartTime?: string | null;
  plannedEndTime?: string | null;
}

export interface HistoryEmployeeLike {
  id: number;
  first_name: string;
  last_name: string | null;
  role: string;
  is_disabled: boolean;
  avatar_url: string | null;
}

export interface HistoryBrigadeLike {
  id: number;
  name: string;
  brigadier_id: number | null;
  member_ids: number[];
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Часы участника по таймеру (без ручной правки). */
export function timerHours(m: HistoryMemberLike): number {
  if (m.hours !== null && Number.isFinite(m.hours)) return round2(m.hours);
  return round2(Math.max(0, m.workedMinutes) / 60);
}

/** Эффективные часы: ручная правка, иначе таймер. */
export function effectiveHours(m: HistoryMemberLike): number {
  if (m.manual_hours !== null && Number.isFinite(m.manual_hours)) {
    return round2(m.manual_hours);
  }
  return timerHours(m);
}

export function isManual(m: HistoryMemberLike): boolean {
  return m.manual_hours !== null && Number.isFinite(m.manual_hours);
}

/** Сумма человеко-часов смены. */
export function shiftManHours(shift: { members: HistoryMemberLike[] }): number {
  let sum = 0;
  for (const m of shift.members) sum += effectiveHours(m);
  return round1(sum);
}

export function shiftHasManualEdits(shift: { members: HistoryMemberLike[] }): boolean {
  return shift.members.some(isManual);
}

/** Сумма эффективных человеко-часов за месяц YYYY-MM (для шапки «Часов / мес»). */
export function monthManHours(
  shifts: Array<{ work_date: string; members: HistoryMemberLike[] }>,
  ym: string,
): number {
  let sum = 0;
  for (const s of shifts) {
    if (!s.work_date.startsWith(ym)) continue;
    for (const m of s.members) sum += effectiveHours(m);
  }
  return round1(sum);
}

/** Дата-отсечка периода в Europe/Minsk (включительно). */
export function periodCutoff(period: HistoryPeriod, now = new Date()): string | null {
  if (period === 'all') return null;
  const days = period === '7' ? 7 : 30;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Minsk',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(now.getTime() - days * 86400000));
}

export function minskToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Minsk',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function inPeriod(workDate: string, cutoff: string | null, today: string): boolean {
  if (workDate > today) return false;
  if (cutoff !== null && workDate < cutoff) return false;
  return true;
}

export function periodLabel(period: HistoryPeriod): string {
  if (period === '7') return '7 дней';
  if (period === '30') return '30 дней';
  return 'всё время';
}

/** Разбор введённых вручную часов: «3,5» или «3.5». null при ошибке. */
export function parseManualHoursInput(raw: string): number | null {
  const s = raw.trim().replace(',', '.');
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0 || n > 24) return null;
  return round2(n);
}

export interface MasterTimesheetRow {
  employeeId: number;
  firstName: string;
  lastName: string | null;
  avatarUrl: string | null;
  role: string;
  brigadeId: number | null;
  brigadeName: string | null;
  isBrigadier: boolean;
  shifts: number;
  factHours: number;
  hasManualEdits: boolean;
  planHours: number | null;
  diffHours: number | null;
}

export interface MasterTimesheet {
  rows: MasterTimesheetRow[];
  totalFactHours: number;
  mastersCount: number;
}

export function buildMasterTimesheet(input: {
  shifts: HistoryShiftLike[];
  schedule: HistoryScheduleLike[];
  employees: HistoryEmployeeLike[];
  brigades: HistoryBrigadeLike[];
  workHoursRaw: string | null;
  brigadeFilter: number | null;
  masterFilter: number | null;
}): MasterTimesheet {
  const { shifts, schedule, employees, brigades, workHoursRaw } = input;

  const brigadeOf = new Map<number, HistoryBrigadeLike>();
  for (const b of brigades) {
    for (const id of b.member_ids) if (!brigadeOf.has(id)) brigadeOf.set(id, b);
    if (b.brigadier_id !== null && !brigadeOf.has(b.brigadier_id)) brigadeOf.set(b.brigadier_id, b);
  }
  const brigadierIds = new Set<number>();
  for (const b of brigades) if (b.brigadier_id !== null) brigadierIds.add(b.brigadier_id);

  interface Acc {
    shifts: number;
    fact: number;
    manual: boolean;
    plan: number;
    planDays: number;
    brigadesSeen: Map<number, number>;
    wasBrigadier: boolean;
  }
  const acc = new Map<number, Acc>();
  const get = (id: number): Acc => {
    let a = acc.get(id);
    if (!a) {
      a = { shifts: 0, fact: 0, manual: false, plan: 0, planDays: 0, brigadesSeen: new Map(), wasBrigadier: false };
      acc.set(id, a);
    }
    return a;
  };

  for (const s of shifts) {
    for (const m of s.members) {
      const a = get(m.employee_id);
      a.shifts += 1;
      a.fact += effectiveHours(m);
      if (isManual(m)) a.manual = true;
      if (s.brigadier_id === m.employee_id) a.wasBrigadier = true;
      if (s.brigade_id !== null) {
        a.brigadesSeen.set(s.brigade_id, (a.brigadesSeen.get(s.brigade_id) ?? 0) + 1);
      }
    }
  }

  for (const e of schedule) {
    if (e.isDayOff) continue;
    if (input.brigadeFilter !== null && e.brigadeId !== input.brigadeFilter) continue;
    const win = resolvePlannedShiftWindow({
      dateYmd: e.workDate,
      workHoursRaw,
      plannedStartTime: e.plannedStartTime ?? null,
      plannedEndTime: e.plannedEndTime ?? null,
    });
    if (!win) continue;
    const ids = new Set<number>(e.memberIds);
    if (e.brigadierId !== null) ids.add(e.brigadierId);
    const hours = win.durationMinutes / 60;
    for (const id of ids) {
      const a = get(id);
      a.plan += hours;
      a.planDays += 1;
    }
  }

  const empById = new Map(employees.map((e) => [e.id, e]));
  const brigadeById = new Map(brigades.map((b) => [b.id, b]));

  let rows: MasterTimesheetRow[] = [];
  for (const [id, a] of acc) {
    if (a.shifts === 0 && a.planDays === 0) continue;
    const emp = empById.get(id);
    if (!emp) continue;
    if (input.masterFilter !== null && id !== input.masterFilter) continue;

    let brigade: HistoryBrigadeLike | undefined = brigadeOf.get(id);
    if (input.brigadeFilter !== null) {
      brigade = brigadeById.get(input.brigadeFilter) ?? brigade;
    } else if (a.brigadesSeen.size > 0) {
      let best: number | null = null;
      let bestN = -1;
      for (const [bid, n] of a.brigadesSeen) {
        if (n > bestN) {
          best = bid;
          bestN = n;
        }
      }
      if (best !== null) brigade = brigadeById.get(best) ?? brigade;
    }
    if (
      input.brigadeFilter !== null &&
      a.shifts === 0 &&
      brigadeOf.get(id)?.id !== input.brigadeFilter &&
      brigade?.id !== input.brigadeFilter
    ) {
      continue;
    }

    const fact = round1(a.fact);
    const plan = a.planDays > 0 ? round1(a.plan) : null;
    rows.push({
      employeeId: id,
      firstName: emp.first_name,
      lastName: emp.last_name,
      avatarUrl: emp.avatar_url,
      role: emp.role,
      brigadeId: brigade?.id ?? null,
      brigadeName: brigade?.name ?? null,
      isBrigadier: brigadierIds.has(id) || a.wasBrigadier,
      shifts: a.shifts,
      factHours: fact,
      hasManualEdits: a.manual,
      planHours: plan,
      diffHours: plan === null ? null : round1(fact - plan),
    });
  }

  rows = rows.sort(
    (x, y) => y.factHours - x.factHours || y.shifts - x.shifts ||
      fullName(x.firstName, x.lastName).localeCompare(fullName(y.firstName, y.lastName), 'ru'),
  );

  const totalFactHours = round1(rows.reduce((s, r) => s + r.factHours, 0));
  return { rows, totalFactHours, mastersCount: rows.length };
}

export function fullName(first: string, last: string | null): string {
  return [first, last].filter(Boolean).join(' ');
}

function csvEscape(value: string): string {
  let safe = value;
  if (/^[=+\-@]/.test(safe) && !/^-?\d+([.,]\d+)?$/.test(safe)) {
    safe = "'" + safe;
  }
  if (/[";\n\r]/.test(safe)) {
    return '"' + safe.replace(/"/g, '""') + '"';
  }
  return safe;
}

export function formatHoursCsv(n: number | null): string {
  if (n === null) return '';
  return String(round1(n)).replace('.', ',');
}

function minskTime(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Minsk',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function ruDate(ymd: string): string {
  const [y, m, d] = ymd.split('-');
  return d + '.' + m + '.' + y;
}

/** CSV «По сменам»: строка на каждого участника закрытой смены. */
export function buildShiftHistoryCsv(
  shifts: HistoryShiftLike[],
  employees: HistoryEmployeeLike[],
  brigades: HistoryBrigadeLike[],
): string {
  const empById = new Map(employees.map((e) => [e.id, e]));
  const brigById = new Map(brigades.map((b) => [b.id, b]));
  const name = (id: number) => {
    const e = empById.get(id);
    return e ? fullName(e.first_name, e.last_name) : 'Сотрудник';
  };
  const lines: string[] = [];
  lines.push(
    [
      'Дата',
      'Начало смены',
      'Конец смены',
      'Бригада',
      'Бригадир',
      'Мастер',
      'Начало',
      'Конец',
      'Часы по таймеру',
      'Часы вручную',
      'Часы факт',
      'Сумма по смене, ч',
      'Заметка',
    ].join(';'),
  );
  for (const s of shifts) {
    const brig = s.brigade_id !== null ? brigById.get(s.brigade_id)?.name ?? '' : 'Свободный состав';
    const total = formatHoursCsv(shiftManHours(s));
    for (const m of s.members) {
      const mm = m as HistoryMemberLike & { started_at?: string; ended_at?: string | null };
      lines.push(
        [
          ruDate(s.work_date),
          minskTime(s.started_at),
          minskTime(s.closed_at),
          csvEscape(brig),
          csvEscape(name(s.brigadier_id)),
          csvEscape(name(m.employee_id) + (m.employee_id === s.brigadier_id ? ' (бригадир)' : '')),
          minskTime(mm.started_at ?? null),
          minskTime(mm.ended_at ?? null),
          formatHoursCsv(timerHours(m)),
          isManual(m) ? formatHoursCsv(m.manual_hours) : '',
          formatHoursCsv(effectiveHours(m)),
          total,
          csvEscape(s.note ?? ''),
        ].join(';'),
      );
    }
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

/** CSV «По мастерам». */
export function buildMasterTimesheetCsv(sheet: MasterTimesheet, period: HistoryPeriod): string {
  const lines: string[] = [];
  lines.push(['Мастер', 'Бригада', 'Смен', 'Часы факт', 'Правки', 'По графику', 'Разница'].join(';'));
  for (const r of sheet.rows) {
    lines.push(
      [
        csvEscape(fullName(r.firstName, r.lastName) + (r.isBrigadier ? ' (бригадир)' : '')),
        csvEscape(r.brigadeName ?? ''),
        String(r.shifts),
        formatHoursCsv(r.factHours),
        r.hasManualEdits ? 'вручную' : '',
        formatHoursCsv(r.planHours),
        r.diffHours === null ? '' : (r.diffHours > 0 ? '+' : '') + formatHoursCsv(r.diffHours),
      ].join(';'),
    );
  }
  lines.push(
    ['Итого за ' + periodLabel(period), '', '', formatHoursCsv(sheet.totalFactHours), '', '', ''].join(';'),
  );
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
