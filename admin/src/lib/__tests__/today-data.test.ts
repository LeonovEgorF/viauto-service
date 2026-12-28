import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { ShiftRecord, PersonalShiftRecord, ShiftPauseRecord } from '../shifts-store';
import type { ShiftScheduleEntry } from '../shift-schedule-store';
import type { StaffAbsence } from '../absences';
import {
  buildTodayAbsences,
  buildTodayData,
  buildTodayOpenShift,
  buildTodayPlannedShift,
  buildTodayWorkingHours,
  buildUpcomingDays,
  findBrigadesWithoutBrigadier,
  findUnclosedShift,
  findUnassignedDays,
  type TodayBuildContext,
} from '../today-data';

const TODAY = '2026-12-28'; // понедельник

const employees: TodayBuildContext['employees'] = [
  { id: 1, first_name: 'Артём', last_name: 'Козлов', phone: '+375291111111', role: 'мастер', is_disabled: false },
  { id: 2, first_name: 'Иван', last_name: 'Петров', phone: '+375292222222', role: 'мастер', is_disabled: false },
  { id: 3, first_name: 'Олег', last_name: 'Сидоров', phone: '+375293333333', role: 'мастер', is_disabled: false },
  { id: 4, first_name: 'Мария', last_name: 'Админ', phone: '+375294444444', role: 'администратор', is_disabled: false },
  { id: 5, first_name: 'Бывший', last_name: 'Мастер', phone: '+375295555555', role: 'мастер', is_disabled: true },
];

const brigades: TodayBuildContext['brigades'] = [
  { id: 10, name: 'Бригада 1', brigadier_id: 1, is_active: true, member_ids: [1, 2] },
  { id: 11, name: 'Бригада 2', brigadier_id: 3, is_active: true, member_ids: [3] },
];

function absence(p: Partial<StaffAbsence> & Pick<StaffAbsence, 'id' | 'staff_id' | 'type' | 'start_date'>): StaffAbsence {
  return {
    end_date: null,
    note: null,
    status: 'approved',
    source: 'admin',
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...p,
  };
}

function schedule(p: Partial<ShiftScheduleEntry> & Pick<ShiftScheduleEntry, 'workDate'>): ShiftScheduleEntry {
  return {
    brigadeId: null,
    brigadierId: null,
    memberIds: [],
    isDayOff: false,
    note: null,
    plannedStartTime: null,
    plannedEndTime: null,
    createdAt: '',
    updatedAt: '',
    ...p,
  };
}

function pause(p: Partial<ShiftPauseRecord> & Pick<ShiftPauseRecord, 'id' | 'personal_shift_id' | 'started_at'>): ShiftPauseRecord {
  return { ended_at: null, planned_minutes: null, reason: null, ...p };
}

function member(p: Partial<PersonalShiftRecord> & Pick<PersonalShiftRecord, 'id' | 'employee_id'>): PersonalShiftRecord {
  return {
    brigade_shift_id: 100,
    work_date: TODAY,
    started_at: '2026-12-28T06:00:00Z',
    ended_at: null,
    hours: null,
    manual_hours: null,
    hours_note: null,
    opened_by_brigadier_no_geo: false,
    pauses: [],
    pausesMinutes: 0,
    activePause: null,
    workedMinutes: 0,
    ...p,
  };
}

function shift(p: Partial<ShiftRecord> = {}): ShiftRecord {
  return {
    id: 100,
    work_date: TODAY,
    brigade_id: 10,
    brigadier_id: 1,
    status: 'открыта',
    started_at: '2026-12-28T06:00:00Z',
    closed_at: null,
    closed_by: null,
    opened_by: 1,
    note: 'Заметка',
    planned_start_time: null,
    planned_end_time: null,
    members: [],
    totalHours: 0,
    totalPausesMinutes: 0,
    ...p,
  };
}

const ctx = (absences: StaffAbsence[] = [], workHoursRaw: string | null = null): TodayBuildContext => ({
  employees,
  brigades,
  absences,
  workHoursRaw,
});

describe('today working hours', () => {
  it('resolves a working day from settings', () => {
    const raw = JSON.stringify({ days: [1, 2, 3, 4, 5], from: '09:00', to: '20:00', season: false });
    const wh = buildTodayWorkingHours(TODAY, raw);
    assert.equal(wh.isOpen, true);
    assert.equal(wh.isDayOff, false);
    assert.equal(wh.openTime, '09:00');
    assert.equal(wh.closeTime, '20:00');
    assert.equal(wh.label, '09:00–20:00');
    assert.equal(wh.weekday, 1);
    assert.equal(wh.weekdayShort, 'Пн');
    assert.equal(wh.fromSettings, true);
  });

  it('uses seasonal hours in season months', () => {
    const raw = JSON.stringify({
      days: [1, 2, 3, 4, 5, 6, 7],
      from: '09:00',
      to: '20:00',
      season: true,
      seasonMonths: [12],
      seasonFrom: '10:00',
      seasonTo: '19:00',
    });
    const wh = buildTodayWorkingHours(TODAY, raw);
    assert.equal(wh.isSeason, true);
    assert.equal(wh.label, '10:00–19:00');
  });

  it('marks a day off', () => {
    const raw = JSON.stringify({ days: [2, 3, 4, 5], from: '09:00', to: '20:00', season: false });
    const wh = buildTodayWorkingHours(TODAY, raw);
    assert.equal(wh.isOpen, false);
    assert.equal(wh.isDayOff, true);
    assert.equal(wh.openTime, null);
    assert.equal(wh.label, 'Выходной');
  });

  it('falls back to defaults when settings are missing', () => {
    const wh = buildTodayWorkingHours(TODAY, null);
    assert.equal(wh.fromSettings, false);
    assert.equal(wh.isOpen, true);
    // декабрь не сезонный по умолчанию
    assert.equal(wh.label, '09:00–20:00');
    const empty = buildTodayWorkingHours(TODAY, '   ');
    assert.equal(empty.fromSettings, false);
  });
});

describe('today shift', () => {
  it('builds an active open shift with brigadier, roles and pauses', () => {
    const done = pause({ id: 1, personal_shift_id: 2, started_at: '2026-12-28T08:00:00Z', ended_at: '2026-12-28T08:20:00Z' });
    const active = pause({ id: 2, personal_shift_id: 3, started_at: '2026-12-28T09:10:00Z' });
    const s = shift({
      totalPausesMinutes: 35,
      members: [
        member({ id: 2, employee_id: 2, pauses: [done], pausesMinutes: 20 }),
        member({ id: 1, employee_id: 1 }),
        member({ id: 3, employee_id: 3, pauses: [active], pausesMinutes: 15, activePause: active }),
      ],
    });
    const open = buildTodayOpenShift(s, TODAY, ctx());
    assert.equal(open.state, 'open');
    assert.equal(open.brigadeName, 'Бригада 1');
    assert.equal(open.isFromPreviousDay, false);
    assert.equal(open.openedDateIso, TODAY);
    assert.equal(open.brigadier?.staffId, 1);
    assert.equal(open.brigadier?.name, 'Артём Козлов');
    assert.equal(open.members[0].staffId, 1);
    assert.equal(open.members[0].isBrigadier, true);
    const paused = open.members.find((m) => m.staffId === 3)!;
    assert.equal(paused.isPaused, true);
    assert.equal(paused.activePauseStartedAt, '2026-12-28T09:10:00Z');
    assert.equal(paused.totalPauseMinutes, 15);
    const finishedPause = open.members.find((m) => m.staffId === 2)!;
    assert.equal(finishedPause.isPaused, false);
    assert.equal(finishedPause.totalPauseMinutes, 20);
    assert.equal(open.pauses.activeCount, 1);
    assert.equal(open.pauses.totalMinutes, 35);
    assert.equal(open.note, 'Заметка');
  });

  it('flags an open shift from a previous day', () => {
    const open = buildTodayOpenShift(shift({ work_date: '2026-12-27' }), TODAY, ctx());
    assert.equal(open.isFromPreviousDay, true);
  });

  it('builds the planned roster for today with absence conflicts', () => {
    const abs = [absence({ id: 'a1', staff_id: 2, type: 'vacation', start_date: '2026-12-28', end_date: '2027-01-05' })];
    const planned = buildTodayPlannedShift(
      TODAY,
      schedule({ workDate: TODAY, brigadeId: 10, brigadierId: 1, memberIds: [2, 1, 5], note: 'День' }),
      ctx(abs),
    );
    assert.equal(planned.state, 'planned');
    assert.equal(planned.isAssigned, true);
    assert.equal(planned.brigadeName, 'Бригада 1');
    assert.equal(planned.isCustom, false);
    assert.deepEqual(planned.members.map((m) => m.staffId), [1, 2]);
    assert.equal(planned.members[0].isBrigadier, true);
    assert.equal(planned.members[1].phone, '+375292222222');
    assert.equal(planned.conflicts.length, 1);
    assert.equal(planned.conflicts[0].staffId, 2);
    assert.equal(planned.conflicts[0].label, 'Отпуск до 5 янв.');
    assert.equal(planned.startTime, '09:00');
    assert.equal(planned.endTime, '20:00');
    assert.equal(planned.hours, 11);
    assert.equal(planned.note, 'День');
  });

  it('handles custom time, free roster, day off and missing schedule', () => {
    const custom = buildTodayPlannedShift(
      TODAY,
      schedule({ workDate: TODAY, memberIds: [3], brigadierId: 3, plannedStartTime: '10:00', plannedEndTime: '18:00' }),
      ctx(),
    );
    assert.equal(custom.isCustom, true);
    assert.equal(custom.brigadeName, 'Свободный состав');
    assert.equal(custom.isCustomTime, true);
    assert.equal(custom.hours, 8);

    const off = buildTodayPlannedShift(TODAY, schedule({ workDate: TODAY, isDayOff: true, memberIds: [1] }), ctx());
    assert.equal(off.isDayOff, true);
    assert.equal(off.isAssigned, false);
    assert.equal(off.members.length, 0);

    const none = buildTodayPlannedShift(TODAY, null, ctx());
    assert.equal(none.isAssigned, false);
    assert.equal(none.isDayOff, false);
  });

  it('prefers the open shift over the plan in buildTodayData', () => {
    const data = buildTodayData({
      todayIso: TODAY,
      workHoursRaw: null,
      activeShift: shift({ members: [member({ id: 1, employee_id: 1 })] }),
      todaySchedule: schedule({ workDate: TODAY, brigadeId: 11, memberIds: [3] }),
      upcomingSchedule: [],
      employees,
      brigades,
      absences: [],
    });
    assert.equal(data.shift.state, 'open');

    const closed = buildTodayData({
      todayIso: TODAY,
      workHoursRaw: null,
      activeShift: null,
      todaySchedule: schedule({ workDate: TODAY, brigadeId: 11, memberIds: [3] }),
      upcomingSchedule: [],
      employees,
      brigades,
      absences: [],
    });
    assert.equal(closed.shift.state, 'planned');
  });
});

describe('today live signals', () => {
  it('detects an unclosed shift from yesterday or earlier, not today', () => {
    assert.equal(findUnclosedShift(shift(), TODAY, ctx()), null);
    assert.equal(findUnclosedShift(null, TODAY, ctx()), null);
    assert.equal(findUnclosedShift(shift({ status: 'закрыта', work_date: '2026-12-26' }), TODAY, ctx()), null);

    const y = findUnclosedShift(shift({ work_date: '2026-12-27' }), TODAY, ctx());
    assert.equal(y?.daysAgo, 1);
    assert.equal(y?.brigadierName, 'Артём Козлов');

    const earlier = findUnclosedShift(shift({ work_date: '2026-12-25' }), TODAY, ctx());
    assert.equal(earlier?.daysAgo, 3);

    const data = buildTodayData({
      todayIso: TODAY,
      workHoursRaw: null,
      activeShift: shift({ work_date: '2026-12-27' }),
      todaySchedule: null,
      upcomingSchedule: [],
      employees,
      brigades,
      absences: [],
    });
    const sig = data.signals.find((s) => s.kind === 'unclosed_shift');
    assert.equal(sig?.severity, 'critical');
    assert.equal(sig?.href, '/smeny');
    assert.equal(sig?.title, 'Вчерашняя смена не закрыта');
  });

  it('finds active brigades without a valid brigadier', () => {
    const list: TodayBuildContext['brigades'] = [
      { id: 1, name: 'Ок', brigadier_id: 1, is_active: true, member_ids: [1, 2] },
      { id: 2, name: 'Нет бригадира', brigadier_id: null, is_active: true, member_ids: [2] },
      { id: 3, name: 'Бригадир отключён', brigadier_id: 5, is_active: true, member_ids: [5] },
      { id: 4, name: 'Бригадир не в составе', brigadier_id: 3, is_active: true, member_ids: [2] },
      { id: 5, name: 'Архив', brigadier_id: null, is_active: false, member_ids: [] },
    ];
    assert.deepEqual(
      findBrigadesWithoutBrigadier(list, employees).map((b) => b.brigadeId),
      [2, 3, 4],
    );

    const data = buildTodayData({
      todayIso: TODAY,
      workHoursRaw: null,
      activeShift: null,
      todaySchedule: null,
      upcomingSchedule: [],
      employees,
      brigades: list,
      absences: [],
    });
    const sig = data.signals.find((s) => s.kind === 'brigades_without_brigadier');
    assert.equal(sig?.severity, 'warning');
    assert.equal(sig?.href, '/brigady');
    assert.equal(sig?.title, '3 бригады без бригадира');
  });

  it('lists absences today and counts masters in service', () => {
    const abs = [
      absence({ id: 'a1', staff_id: 2, type: 'sick_leave', start_date: '2026-12-26' }),
      absence({ id: 'a2', staff_id: 3, type: 'day_off', start_date: '2026-12-30', end_date: '2026-12-30' }),
      absence({ id: 'a3', staff_id: 5, type: 'vacation', start_date: '2026-12-20', end_date: '2026-12-31' }),
      absence({ id: 'a4', staff_id: 4, type: 'vacation', start_date: '2026-12-28', end_date: '2026-12-28', status: 'pending' }),
    ];
    const summary = buildTodayAbsences(TODAY, { employees, absences: abs }, [1]);
    assert.equal(summary.absentCount, 1);
    assert.equal(summary.items[0].staffId, 2);
    assert.equal(summary.items[0].label, 'Больничный');
    assert.equal(summary.items[0].isScheduledToday, false);
    assert.equal(summary.totalActiveMasters, 3);
    assert.equal(summary.inServiceCount, 2);

    // Отсутствующий запланирован на сегодня: warning
    const warn = buildTodayData({
      todayIso: TODAY,
      workHoursRaw: null,
      activeShift: null,
      todaySchedule: schedule({ workDate: TODAY, brigadeId: 10, brigadierId: 1, memberIds: [1, 2] }),
      upcomingSchedule: [],
      employees,
      brigades,
      absences: abs,
    });
    const warnSig = warn.signals.find((s) => s.kind === 'absences_today');
    assert.equal(warnSig?.severity, 'warning');
    assert.equal(warnSig?.href, '/brigady?tab=absences');
    assert.equal(warn.signalsData.absencesToday.items[0].isScheduledToday, true);

    // Отсутствующий не в смене: info
    const info = buildTodayData({
      todayIso: TODAY,
      workHoursRaw: null,
      activeShift: null,
      todaySchedule: schedule({ workDate: TODAY, brigadeId: 10, brigadierId: 1, memberIds: [1] }),
      upcomingSchedule: [],
      employees,
      brigades,
      absences: abs,
    });
    assert.equal(info.signals.find((s) => s.kind === 'absences_today')?.severity, 'info');
  });

  it('counts unassigned days among the next 3 days', () => {
    const upcoming = buildUpcomingDays(
      TODAY,
      [
        schedule({ workDate: '2026-12-29', brigadeId: 10, brigadierId: 1, memberIds: [2, 1] }),
        schedule({ workDate: '2026-12-30', isDayOff: true }),
      ],
      ctx(),
    );
    assert.deepEqual(upcoming.map((d) => d.date), ['2026-12-29', '2026-12-30', '2026-12-31']);
    assert.equal(upcoming[0].assigned, true);
    assert.equal(upcoming[0].label, 'Вт, 29 дек');
    assert.equal(upcoming[0].namesLabel, 'А. Козлов, И. Петров');
    assert.equal(upcoming[0].brigadeName, 'Бригада 1');
    assert.equal(upcoming[1].assigned, false);
    assert.equal(upcoming[1].isDayOff, true);
    assert.deepEqual(findUnassignedDays(upcoming), { count: 2, dates: ['2026-12-30', '2026-12-31'] });

    const data = buildTodayData({
      todayIso: TODAY,
      workHoursRaw: null,
      activeShift: null,
      todaySchedule: null,
      upcomingSchedule: [schedule({ workDate: '2026-12-29', brigadeId: 10, memberIds: [1] })],
      employees,
      brigades,
      absences: [],
    });
    const sig = data.signals.find((s) => s.kind === 'unassigned_days');
    assert.equal(sig?.severity, 'warning');
    assert.equal(sig?.href, '/grafik');
    assert.equal(data.signalsData.unassignedDays.count, 2);
  });

  it('returns no signals when everything is fine', () => {
    const data = buildTodayData({
      todayIso: TODAY,
      workHoursRaw: null,
      activeShift: shift(),
      todaySchedule: null,
      upcomingSchedule: [
        schedule({ workDate: '2026-12-29', memberIds: [1] }),
        schedule({ workDate: '2026-12-30', memberIds: [2] }),
        schedule({ workDate: '2026-12-31', memberIds: [3] }),
      ],
      employees,
      brigades,
      absences: [],
    });
    assert.deepEqual(data.signals, []);
  });

  it('crosses the month boundary for upcoming days', () => {
    const days = buildUpcomingDays('2026-12-30', [], ctx());
    assert.deepEqual(days.map((d) => d.date), ['2026-12-31', '2027-01-01', '2027-01-02']);
  });
});
