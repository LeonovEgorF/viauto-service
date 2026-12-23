/**
 * Чистый расчёт табеля по сотрудникам (без fs / server stores).
 * Можно импортировать и на клиенте, и в unit-тестах.
 */

export interface TimesheetEmployee {
  id: number;
  first_name: string;
  last_name: string | null;
  role: string;
  is_disabled: boolean;
  avatar_url: string | null;
}

export interface TimesheetScheduleEntry {
  workDate: string;
  brigadeId: number | null;
  brigadierId: number | null;
  memberIds: number[];
  isDayOff: boolean;
}

export interface TimesheetShiftMember {
  employee_id: number;
  hours: number | null;
  manual_hours: number | null;
  workedMinutes: number;
}

export interface TimesheetShift {
  work_date: string;
  brigadier_id: number;
  members: TimesheetShiftMember[];
}

export interface TimesheetRow {
  employeeId: number;
  firstName: string;
  lastName: string | null;
  role: string;
  avatarUrl: string | null;
  isDisabled: boolean;
  planShifts: number;
  factShifts: number;
  asBrigadier: number;
  hours: number;
}

export interface MonthlyTimesheet {
  month: string;
  rows: TimesheetRow[];
  totals: {
    planShifts: number;
    factShifts: number;
    asBrigadier: number;
    hours: number;
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function memberHours(m: TimesheetShiftMember): number {
  if (m.manual_hours !== null && Number.isFinite(m.manual_hours)) {
    return round1(m.manual_hours);
  }
  if (m.hours !== null && Number.isFinite(m.hours)) {
    return round1(m.hours);
  }
  return round1(Math.max(0, m.workedMinutes) / 60);
}

function fullName(first: string, last: string | null): string {
  return [first, last].filter(Boolean).join(' ');
}

export function buildMonthlyTimesheet(input: {
  month: string;
  employees: TimesheetEmployee[];
  schedule: TimesheetScheduleEntry[];
  history: TimesheetShift[];
}): MonthlyTimesheet {
  const { month, employees, schedule, history } = input;
  const prefix = month + '-';

  const monthSchedule = schedule.filter(
    (e) => e.workDate.startsWith(prefix) && !e.isDayOff,
  );
  const monthHistory = history.filter((s) => s.work_date.startsWith(prefix));

  const involvedIds = new Set<number>();
  for (const e of monthSchedule) {
    for (const id of e.memberIds) involvedIds.add(id);
    if (e.brigadierId !== null) involvedIds.add(e.brigadierId);
  }
  for (const s of monthHistory) {
    involvedIds.add(s.brigadier_id);
    for (const m of s.members) involvedIds.add(m.employee_id);
  }

  const empList = employees.filter(
    (e) => !e.is_disabled || involvedIds.has(e.id),
  );

  const rows: TimesheetRow[] = empList
    .map((emp) => {
      let planShifts = 0;
      for (const e of monthSchedule) {
        if (e.memberIds.includes(emp.id) || e.brigadierId === emp.id) {
          planShifts += 1;
        }
      }

      let factShifts = 0;
      let asBrigadier = 0;
      let hours = 0;
      for (const s of monthHistory) {
        const member = s.members.find((m) => m.employee_id === emp.id);
        if (!member) continue;
        factShifts += 1;
        hours = round1(hours + memberHours(member));
        if (s.brigadier_id === emp.id) asBrigadier += 1;
      }

      return {
        employeeId: emp.id,
        firstName: emp.first_name,
        lastName: emp.last_name,
        role: emp.role,
        avatarUrl: emp.avatar_url,
        isDisabled: emp.is_disabled,
        planShifts,
        factShifts,
        asBrigadier,
        hours,
      };
    })
    .sort((a, b) =>
      fullName(a.firstName, a.lastName).localeCompare(
        fullName(b.firstName, b.lastName),
        'ru',
      ),
    );

  const totals = rows.reduce(
    (acc, r) => {
      acc.planShifts += r.planShifts;
      acc.factShifts += r.factShifts;
      acc.asBrigadier += r.asBrigadier;
      acc.hours = round1(acc.hours + r.hours);
      return acc;
    },
    { planShifts: 0, factShifts: 0, asBrigadier: 0, hours: 0 },
  );

  return { month, rows, totals };
}

function csvEscape(value: string): string {
  // Excel / LibreOffice CSV Formula Injection: префикс ' для опасных формул.
  // Простые отрицательные числа (-5 / -7,5) не трогаем.
  let safe = value;
  if (/^[=+\-@]/.test(safe) && !/^-?\d+([.,]\d+)?$/.test(safe)) {
    safe = "'" + safe;
  }
  if (/[";\n\r]/.test(safe)) {
    return '"' + safe.replace(/"/g, '""') + '"';
  }
  return safe;
}

function formatHoursCsv(n: number): string {
  return String(round1(n)).replace('.', ',');
}

/** CSV с BOM и разделителем `;` для Excel (ru). */
export function buildTimesheetCsv(sheet: MonthlyTimesheet): string {
  const lines: string[] = [];
  lines.push(
    ['Сотрудник', 'План смен', 'Факт смен', 'Бригадиром', 'Отработано, ч'].join(';'),
  );
  for (const r of sheet.rows) {
    lines.push(
      [
        csvEscape(fullName(r.firstName, r.lastName)),
        String(r.planShifts),
        String(r.factShifts),
        String(r.asBrigadier),
        formatHoursCsv(r.hours),
      ].join(';'),
    );
  }
  lines.push(
    [
      'Итого',
      String(sheet.totals.planShifts),
      String(sheet.totals.factShifts),
      String(sheet.totals.asBrigadier),
      formatHoursCsv(sheet.totals.hours),
    ].join(';'),
  );
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
