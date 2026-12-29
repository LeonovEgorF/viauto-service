import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { ShiftRecord, PersonalShiftRecord, ShiftPauseRecord } from '../shifts-store';
import type { ShiftScheduleEntry } from '../shift-schedule-store';
import type { StaffAbsence } from '../absences';
import { shiftManHours } from '../shift-history';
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
  buildActiveIssues,
  buildAttentionItems,
  buildBookingsForDate,
  buildCashChecks,
  buildChartGeometry,
  buildChartSeries,
  buildClosedCards,
  buildFreeSlots,
  buildStaffBoard,
  buildStorageSummary,
  buildTodayRevenue,
  buildTodayTimeline,
  buildUpcomingBookings,
  emptyMonitorRows,
  filterClosedCards,
  formatMoney,
  loadMonitorRows,
  pickSpreadSlots,
  pluralWord,
  splitPayment,
  toMinskMoment,
  type TireCardRow,
  type StorageCardRow,
  buildBookingUrl,
  buildDayReadiness,
  buildEmptyTimeline,
  buildHealthChecks,
  buildShiftHoursSeries,
  compactUpcomingDay,
  defaultChartMode,
  formatShiftHours,
  plannedManHours,
  postsFreeLabel,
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

/* ---------- Монитор v7 ---------- */

const at = (date: string, hm: string) => date + 'T' + hm + ':00+03:00';
const WORK = JSON.stringify({ days: [1, 2, 3, 4, 5, 6, 7], from: '09:00', to: '21:00', season: false });

function card(p: Partial<TireCardRow> & Pick<TireCardRow, 'id'>): TireCardRow {
  return {
    source: 'сайт',
    is_confirmed: true,
    slot_at: at(TODAY, '10:00'),
    created_at: at('2026-12-20', '12:00'),
    status: 'открыта',
    car_type: 'Кроссовер',
    car_radius: '18',
    car_brand: null,
    client_name: 'Дмитрий',
    total_amount: 100,
    ...p,
  };
}

function paid(p: Partial<TireCardRow> & Pick<TireCardRow, 'id'>): TireCardRow {
  const base = card({ status: 'закрыта', close_result: 'оплата', payment_method: 'нал', ...p });
  return { closed_at: base.slot_at ?? at(TODAY, '12:00'), ...base, ...p, status: p.status ?? 'закрыта' };
}

function storage(p: Partial<StorageCardRow> & Pick<StorageCardRow, 'id'>): StorageCardRow {
  return {
    contact_name: 'Сергей',
    contact_phone: '+375 29 111-22-33',
    status: 'шины приняты',
    created_at: at(TODAY, '11:00'),
    tire_size: '18',
    ...p,
  };
}

const baseInput = {
  todayIso: TODAY,
  workHoursRaw: WORK,
  activeShift: null,
  todaySchedule: null,
  upcomingSchedule: [
    schedule({ workDate: '2026-12-29', memberIds: [1] }),
    schedule({ workDate: '2026-12-30', memberIds: [2] }),
    schedule({ workDate: '2026-12-31', memberIds: [3] }),
  ],
  employees,
  brigades,
  absences: [],
};

describe('v7 formatting and payments', () => {
  it('formats money, plurals and Minsk time', () => {
    assert.equal(formatMoney(1240), '1\u00a0240');
    assert.equal(formatMoney(-80.5), '-80,5');
    assert.equal(pluralWord(3, 'машина', 'машины', 'машин'), 'машины');
    assert.equal(pluralWord(12, 'машина', 'машины', 'машин'), 'машин');
    assert.deepEqual(toMinskMoment('2026-12-27T22:30:00Z'), { date: '2026-12-28', minutes: 90 });
    assert.equal(toMinskMoment(null), null);
    assert.equal(toMinskMoment('bad'), null);
  });

  it('splits cash, card and mixed payments', () => {
    assert.deepEqual(splitPayment('нал', 60, null, null), { kind: 'cash', total: 60, cash: 60, card: 0 });
    assert.deepEqual(splitPayment('карта', '80.00', null, null), { kind: 'card', total: 80, cash: 0, card: 80 });
    assert.equal(splitPayment('безнал', 50, 0, 0).card, 50);
    assert.deepEqual(splitPayment('смешанная', 115, 50, 65), { kind: 'mixed', total: 115, cash: 50, card: 65 });
    assert.equal(splitPayment(null, 30, 0, 30).kind, 'card');
    assert.equal(splitPayment(null, 30, null, null).kind, null);
  });
});

describe('v7 revenue and drawer', () => {
  const rows = [
    paid({ id: 1, total_amount: 60 }),
    paid({ id: 2, source: 'живая очередь', slot_at: null, closed_at: at(TODAY, '12:30'), payment_method: 'карта', total_amount: 80 }),
    paid({ id: 3, payment_method: 'смешанная', total_amount: 115, paid_cash: 50, paid_terminal: 65, tire_card_extras: [{ extras: { name: 'Правка' } }] }),
    paid({ id: 4, close_result: 'Не приехал' }),
    paid({ id: 5, close_result: 'отмена' }),
    card({ id: 6 }),
    paid({ id: 7, slot_at: at('2026-12-27', '10:00'), total_amount: 100 }),
  ];
  const st = [
    storage({ id: 9, payment_marked: true, payment_method: 'безнал', payment_amount: 80 }),
    storage({ id: 10, payment_marked: false, payment_amount: 80 }),
  ];
  const all = buildClosedCards(rows, st);

  it('sums only paid closed cards for today', () => {
    const r = buildTodayRevenue(TODAY, all);
    assert.equal(r.total, 335);
    assert.equal(r.cash, 110);
    assert.equal(r.card, 225);
    assert.equal(r.cars, 3);
    assert.equal(r.bookingCars, 2);
    assert.equal(r.walkInCars, 1);
    assert.equal(r.averageCheck, 85);
    assert.equal(r.averageCheckWeek, 100);
    assert.equal(r.averageCheckDeltaPct, -15);
    assert.equal(r.storageCount, 1);
    assert.equal(r.storageTotal, 80);
    assert.equal(r.cards[0].time, '12:30');
    assert.deepEqual(r.counts, { all: 4, cash: 1, card: 2, mixed: 1 });
  });

  it('builds drawer items and filters by payment', () => {
    const r = buildTodayRevenue(TODAY, all);
    const mixed = filterClosedCards(r.cards, 'mixed');
    assert.equal(mixed.length, 1);
    assert.equal(mixed[0].paymentLabel, 'Смеш. 50+65');
    assert.equal(mixed[0].sourceLabel, 'По записи · Правка');
    assert.equal(mixed[0].title, 'Кроссовер · R18');
    assert.equal(filterClosedCards(r.cards, 'all').length, 4);
    assert.equal(filterClosedCards(r.cards, 'cash')[0].total, 60);
    assert.equal(filterClosedCards(r.cards, 'card').length, 2);
    assert.deepEqual(filterClosedCards([], 'cash'), []);
  });

  it('returns honest zeros for an empty day', () => {
    const r = buildTodayRevenue(TODAY, []);
    assert.equal(r.total, 0);
    assert.equal(r.averageCheck, 0);
    assert.equal(r.averageCheckDeltaPct, null);
    assert.deepEqual(r.cards, []);
  });
});

describe('v7 chart series', () => {
  it('builds 7 past days plus today', () => {
    const all = buildClosedCards([
      paid({ id: 1, slot_at: at('2026-12-21', '10:00'), total_amount: 200 }),
      paid({ id: 2, slot_at: at('2026-12-27', '10:00'), total_amount: 100 }),
      paid({ id: 3, slot_at: at('2026-12-27', '11:00'), source: 'живая очередь', total_amount: 300 }),
      paid({ id: 4, total_amount: 50 }),
      paid({ id: 5, slot_at: at('2026-12-20', '10:00'), total_amount: 999 }),
    ]);
    const c = buildChartSeries(TODAY, all, { revenue: 380, cars: 4 });
    assert.equal(c.days.length, 8);
    assert.equal(c.days[0].date, '2026-12-21');
    assert.equal(c.days[0].label, 'Пн 21');
    assert.equal(c.days[0].revenue, 200);
    assert.equal(c.days[1].revenue, 0);
    assert.equal(c.days[6].cars, 2);
    assert.equal(c.days[6].walkInCars, 1);
    assert.equal(c.days[7].isToday, true);
    assert.equal(c.days[7].label, 'Сегодня');
    assert.equal(c.days[7].revenue, 50);
    assert.equal(c.days.filter((d) => d.isToday).length, 1);
    assert.equal(c.avgRevenue, 300);
    assert.equal(c.avgCars, 1.5);
    assert.equal(c.forecastRevenue, 380);
    assert.equal(c.hasHistory, true);
  });

  it('handles empty history and builds finite geometry', () => {
    const c = buildChartSeries(TODAY, []);
    assert.equal(c.hasHistory, false);
    assert.equal(c.avgRevenue, 0);
    const box = { left: 0, right: 700, top: 20, bottom: 150 };
    const flat = buildChartGeometry(c.days.map((d) => d.revenue), 0, 0, box);
    assert.ok(flat.points.every((p) => p.y === 150));
    const g = buildChartGeometry([100, 300, 200], 200, 150, box);
    assert.ok(g.forecastY >= box.top && g.forecastY < g.points[2].y);
    assert.ok(g.line.startsWith('M 0 '));
    assert.ok(g.area.endsWith('Z'));
  });
});

describe('v7 bookings, timeline and free slots', () => {
  it('finds future free slots within working hours', () => {
    const slots = buildFreeSlots({
      openTime: '09:00',
      closeTime: '11:00',
      nowMinutes: 9 * 60 + 10,
      bookings: [{ minutes: 570 }, { minutes: 575 }, { minutes: 600 }],
      posts: 2,
      slotMinutes: 30,
    });
    assert.deepEqual(slots.map((s) => [s.time, s.free]), [['10:00', 1], ['10:30', 2]]);
    assert.deepEqual(buildFreeSlots({ openTime: null, closeTime: null, nowMinutes: 0, bookings: [] }), []);
    assert.deepEqual(buildFreeSlots({ openTime: '09:00', closeTime: '10:00', nowMinutes: 11 * 60, bookings: [] }), []);
    const many = buildFreeSlots({ openTime: '09:00', closeTime: '21:00', nowMinutes: 0, bookings: [] });
    assert.equal(many.length, 24);
    assert.deepEqual(pickSpreadSlots(many).map((s) => s.time), ['09:00', '15:00', '20:30']);
  });

  it('classifies bookings and places the Now line', () => {
    const tl = buildTodayTimeline({
      todayIso: TODAY,
      nowMinutes: 15 * 60,
      openTime: '09:00',
      closeTime: '21:00',
      rows: [
        paid({ id: 1, slot_at: at(TODAY, '09:00') }),
        card({ id: 2, slot_at: at(TODAY, '13:30'), is_confirmed: false }),
        card({ id: 3, slot_at: at(TODAY, '16:00'), client_phone: '375291112233', source: 'звонок' }),
        card({ id: 4, status: 'закрыта', close_result: 'отмена' }),
        card({ id: 5, source: 'живая очередь' }),
        card({ id: 6, slot_at: at('2026-12-29', '10:00') }),
      ],
      storageRows: [storage({ id: 1, cell: 'B-14' })],
      closedToday: [],
    });
    assert.equal(tl.nowPct, 50);
    assert.equal(tl.nowTime, '15:00');
    assert.equal(tl.axis.length, 12);
    assert.equal(tl.columns.length, 6);
    assert.deepEqual(tl.bookings.map((b) => b.state), ['done', 'waiting', 'upcoming']);
    assert.equal(tl.bookings[1].statusLabel, 'Ждёт отметки');
    assert.equal(tl.bookings[2].storageLabel, 'Склад B-14');
    assert.equal(tl.bookings[2].sourceLabel, 'по звонку');
    assert.equal(tl.remainingCount, 2);
    assert.equal(tl.remainingAmount, 200);
    assert.equal(tl.freeSlots[0].time, '15:00');
  });

  it('renders an empty timeline on a day off', () => {
    const tl = buildTodayTimeline({ todayIso: TODAY, nowMinutes: 600, openTime: null, closeTime: null, rows: [], closedToday: [] });
    assert.equal(tl.isOpen, false);
    assert.equal(tl.nowPct, null);
    assert.deepEqual(tl.freeSlots, []);
  });

  it('falls back to tomorrow for upcoming bookings', () => {
    const now = { date: TODAY, minutes: 20 * 60 };
    const tomorrow = buildBookingsForDate(
      '2026-12-29',
      [1, 2, 3, 4].map((i) => card({ id: i, slot_at: at('2026-12-29', '1' + i + ':00') })),
      now,
    );
    const up = buildUpcomingBookings([], tomorrow, now.minutes);
    assert.equal(up.mode, 'tomorrow');
    assert.equal(up.items.length, 3);
    assert.equal(buildUpcomingBookings([], [], 0).mode, 'empty');
    const today = buildBookingsForDate(TODAY, [card({ id: 1, slot_at: at(TODAY, '20:30') })], now);
    assert.equal(buildUpcomingBookings(today, tomorrow, now.minutes).mode, 'today');
  });
});

describe('v7 attention signals', () => {
  const shifts = [1, 2, 3, 4, 5].map((id) => ({ id, work_date: '2026-12-2' + (2 + id), status: 'закрыта' }));
  const cardsFor = (id: number) =>
    paid({ id, slot_at: at('2026-12-2' + (2 + id), '10:00'), brigade_shift_id: id, total_amount: 100 });

  it('reconciles cash only for closed shifts', () => {
    const cards = buildClosedCards([1, 2, 3, 4, 6].map(cardsFor));
    const checks = buildCashChecks(
      TODAY,
      [...shifts, { id: 6, work_date: TODAY, status: 'открыта' }],
      [
        { id: 1, brigade_shift_id: 1, cash_amount: 100, card_amount: 0 },
        { id: 2, brigade_shift_id: 2, cash_amount: 85, card_amount: 0 },
        { id: 3, brigade_shift_id: 3, cash_amount: 80, card_amount: 20 },
      ],
      cards,
    );
    const by = Object.fromEntries(checks.map((c) => [c.shiftId, c.status]));
    assert.deepEqual(by, { 1: 'ok', 2: 'mismatch', 3: 'mixed_up', 4: 'pending' });
    assert.equal(checks.find((c) => c.shiftId === 2)?.diffTotal, -15);
  });

  it('keeps only active recent issues', () => {
    const list = buildActiveIssues(TODAY, [
      { id: 1, device: 'Пост 2', issue_type: 'Компрессор', event_at: at('2026-12-27', '10:00') },
      { id: 2, device: 'Пост 1', issue_type: 'Старое', event_at: at('2026-12-01', '10:00') },
      { id: 3, device: 'Пост 1', issue_type: 'Решено', event_at: at(TODAY, '10:00'), status: 'resolved' },
    ]);
    assert.deepEqual(list.map((i) => i.title), ['Пост 2 · Компрессор']);
  });

  it('detects overdue storage only with a real deadline', () => {
    const s = buildStorageSummary(TODAY, [
      storage({ id: 1 }),
      storage({ id: 2, paid_until: '2026-12-18' }),
      storage({ id: 3, paid_until: '2027-01-10' }),
      storage({ id: 4, status: 'закрыта', paid_until: '2026-12-01' }),
    ]);
    assert.equal(s.storedCount, 3);
    assert.deepEqual(s.overdue, [{ id: 2, name: 'Сергей', daysOverdue: 10 }]);
  });

  it('collects every signal type with links', () => {
    const rows = emptyMonitorRows();
    rows.tireCards = [paid({ id: 1, slot_at: at('2026-12-27', '10:00'), brigade_shift_id: 7 })];
    rows.closedShifts = [{ id: 7, work_date: '2026-12-27', status: 'закрыта' }];
    rows.shiftCash = [{ id: 1, brigade_shift_id: 7, cash_amount: 85, card_amount: 0 }];
    rows.issues = [{ id: 1, device: 'Пост 2', issue_type: 'Сбой', event_at: at(TODAY, '08:00') }];
    rows.storageCards = [storage({ id: 1, paid_until: '2026-12-20' })];
    const data = buildTodayData({
      ...baseInput,
      activeShift: shift({ work_date: '2026-12-27', members: [member({ id: 1, employee_id: 1 })] }),
      upcomingSchedule: [],
      brigades: [{ id: 10, name: 'Бригада 1', brigadier_id: null, is_active: true, member_ids: [1, 2] }],
      absences: [absence({ id: 'a1', staff_id: 1, type: 'vacation', start_date: TODAY })],
      monitorRows: rows,
      nowMinutes: 12 * 60,
    });
    const kinds = new Map(data.monitor.attention.map((a) => [a.kind, a]));
    assert.equal(kinds.size, 7);
    assert.equal(kinds.get('unclosed_shift')?.href, '/smeny');
    assert.match(kinds.get('cash_mismatch')!.title, /касса -15 BYN/);
    assert.equal(kinds.get('cash_mismatch')?.href, '/kassa');
    assert.equal(kinds.get('issue')?.href, '/nepoladki');
    assert.equal(kinds.get('storage_overdue')?.href, '/hranenie');
    assert.equal(kinds.get('unassigned_days')?.href, '/grafik?day=2026-12-29');
    assert.equal(kinds.get('brigades_without_brigadier')?.title, 'Бригада 1 без бригадира');
    assert.equal(kinds.get('absences_today')?.severity, 'warning');
    assert.equal(kinds.get('absences_today')?.href, '/brigady?tab=absences');
    assert.equal(data.monitor.attention[0].severity, 'critical');
  });

  it('ignores scheduled days off as gaps', () => {
    const items = buildAttentionItems({
      unclosedShift: null,
      cashChecks: [],
      issues: [],
      storage: { storedCount: 0, overdue: [] },
      upcomingDays: [{ date: '2026-12-29', label: 'Вт, 29 дек', assigned: false, isDayOff: true }],
      brigadesWithoutBrigadier: [],
      absences: { items: [], absentCount: 0, inServiceCount: 3, totalActiveMasters: 3 },
    });
    assert.deepEqual(items, []);
  });
});

describe('v7 monitor assembly and fallback', () => {
  it('reports active and paused staff', () => {
    const open = buildTodayOpenShift(
      shift({
        members: [
          member({ id: 1, employee_id: 1 }),
          member({ id: 2, employee_id: 2, activePause: pause({ id: 1, personal_shift_id: 2, started_at: at(TODAY, '11:00') }) }),
          member({ id: 3, employee_id: 3, ended_at: at(TODAY, '12:00') }),
        ],
      }),
      TODAY,
      ctx(),
    );
    const s = buildStaffBoard(open, { inServiceCount: 3, absentCount: 0 });
    assert.deepEqual(s.active.map((p) => p.staffId), [1]);
    assert.deepEqual(s.paused.map((p) => p.staffId), [2]);
    assert.equal(s.all[0].shortName, 'Артём');
  });

  it('builds a calm empty monitor without rows', () => {
    const data = buildTodayData({ ...baseInput, nowMinutes: 9 * 60 });
    assert.equal(data.monitor.revenue.total, 0);
    assert.equal(data.monitor.chart.days.length, 8);
    assert.equal(data.monitor.upcoming.mode, 'empty');
    assert.deepEqual(data.monitor.attention, []);
    assert.equal(data.monitor.timeline.freeSlots.length, 24);
    assert.equal(data.upcomingDays.length, 3);
  });

  it('does not invent free slots or cash issues when sources fail', () => {
    const rows = emptyMonitorRows(['tire_cards']);
    rows.closedShifts = [{ id: 1, work_date: '2026-12-27', status: 'закрыта' }];
    rows.shiftCash = [{ id: 1, brigade_shift_id: 1, cash_amount: 100, card_amount: 0 }];
    const data = buildTodayData({ ...baseInput, monitorRows: rows, nowMinutes: 600 });
    assert.deepEqual(data.monitor.timeline.freeSlots, []);
    assert.deepEqual(data.monitor.cashChecks, []);
    assert.deepEqual(data.monitor.failedSources, ['tire_cards']);
  });

  it('catches failing Supabase queries per table', async () => {
    const prev = { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY, fetch: globalThis.fetch };
    process.env.SUPABASE_URL = 'https://example.invalid';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test';
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/tire_cards?')) {
        if (url.includes('tire_card_extras')) return new Response('no', { status: 400 });
        return Response.json([card({ id: 1 })]);
      }
      if (url.includes('/storage_cards?')) throw new Error('network');
      return new Response('missing', { status: 404 });
    }) as typeof fetch;
    try {
      const rows = await loadMonitorRows(TODAY);
      assert.equal(rows.tireCards.length, 1);
      assert.deepEqual([...rows.failed].sort(), ['brigade_shifts', 'shift_cash', 'storage_cards', 'technical_issues']);
    } finally {
      globalThis.fetch = prev.fetch;
      if (prev.url === undefined) delete process.env.SUPABASE_URL;
      else process.env.SUPABASE_URL = prev.url;
      if (prev.key === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = prev.key;
    }
  });
});

describe('v7 smart empty states', () => {
  const closed = (id: number, date: string, members: PersonalShiftRecord[]) =>
    shift({ id, work_date: date, status: 'закрыта', closed_at: at(date, '20:00'), members });
  const history = [
    closed(1, '2026-12-21', [
      member({ id: 1, employee_id: 1, hours: 8 }),
      member({ id: 2, employee_id: 2, hours: 8, manual_hours: 6.5 }),
    ]),
    closed(2, '2026-12-27', [member({ id: 3, employee_id: 1, hours: null, workedMinutes: 300 })]),
    closed(3, '2026-12-27', [member({ id: 4, employee_id: 2, hours: 4.25 })]),
    shift({ id: 4, members: [member({ id: 5, employee_id: 1, hours: 10 })] }),
    closed(5, '2026-12-20', [member({ id: 6, employee_id: 1, hours: 12 })]),
  ];

  it('builds an 8-day hours series with the History formula', () => {
    const series = buildShiftHoursSeries(TODAY, history);
    assert.equal(series.length, 8);
    assert.equal(series[0].date, '2026-12-21');
    assert.equal(series[0].hours, shiftManHours(history[0]));
    assert.equal(series[0].hours, 14.5);
    assert.equal(series[1].hours, 0);
    assert.equal(series[6].shifts, 2);
    assert.equal(series[6].hours, 9.3);
    assert.deepEqual(series[7], { date: TODAY, hours: 0, shifts: 0 });

    const chart = buildChartSeries(TODAY, [], undefined, { shifts: history, planned: 24 });
    assert.equal(chart.closedShifts, 3);
    assert.equal(chart.avgHours, 11.9);
    assert.equal(chart.plannedHours, 24);
    assert.equal(formatShiftHours(chart.avgHours), '11,9 ч');
    assert.equal(plannedManHours(12, 2), 24);
    assert.equal(plannedManHours(null, 2), 0);
  });

  it('defaults to hours without revenue and to revenue otherwise', () => {
    assert.equal(defaultChartMode([{ revenue: 0 }, { revenue: 0 }]), 'hours');
    assert.equal(defaultChartMode([{ revenue: 0 }, { revenue: 50 }]), 'revenue');
    assert.equal(buildChartSeries(TODAY, []).defaultMode, 'hours');
    const today = buildChartSeries(TODAY, buildClosedCards([paid({ id: 1 })]));
    assert.equal(today.defaultMode, 'revenue');
    assert.equal(today.hasRevenue, true);
    const old = buildChartSeries(TODAY, buildClosedCards([paid({ id: 2, slot_at: at('2026-12-10', '10:00') })]));
    assert.equal(old.defaultMode, 'hours');

    const data = buildTodayData({ ...baseInput, shiftHistory: null });
    assert.equal(data.monitor.chart.hoursFailed, true);
    assert.equal(data.monitor.chart.defaultMode, 'hours');
    const planned = buildTodayData({
      ...baseInput,
      todaySchedule: schedule({ workDate: TODAY, brigadeId: 10, brigadierId: 1, memberIds: [1, 2] }),
      shiftHistory: history,
    });
    assert.equal(planned.monitor.chart.plannedHours, 24);
    assert.equal(planned.monitor.chart.days[0].hours, 14.5);
  });

  it('lists only genuinely clean health checks', () => {
    const base = {
      todayIso: TODAY,
      attentionCount: 1,
      unclosedShift: null,
      shiftHistory: history,
      issues: [],
      storageRows: [],
      posts: 6,
      failed: [],
    };
    const all = buildHealthChecks(base);
    assert.deepEqual(all.map((c) => c.id), ['yesterday_shift', 'issues', 'storage']);
    assert.equal(all[0].label, 'Вчерашние смены закрыты');
    assert.equal(all[0].meta, '9,3 ч');
    assert.equal(all[1].meta, '6 постов');
    assert.deepEqual(buildHealthChecks({ ...base, attentionCount: 2 }), []);
    assert.deepEqual(
      buildHealthChecks({
        ...base,
        unclosedShift: { shiftId: 9 },
        issues: [{ id: 1, title: 'Сбой', date: TODAY }],
        storageRows: [storage({ id: 1, paid_until: '2026-12-01' })],
      }),
      [],
    );
    assert.deepEqual(
      buildHealthChecks({ ...base, shiftHistory: null, failed: ['technical_issues', 'storage_cards'] }),
      [],
    );
    // Без срока хранения нельзя утверждать, что просрочек нет.
    assert.equal(buildHealthChecks({ ...base, storageRows: [storage({ id: 2 })] }).some((c) => c.id === 'storage'), false);
    assert.deepEqual(buildHealthChecks({ ...base, dbConnected: false }).map((c) => c.id), ['yesterday_shift']);
    assert.equal(buildHealthChecks({ ...base, shiftHistory: [] }).some((c) => c.id === 'yesterday_shift'), false);
  });

  it('builds the free-slot timeline only when there are no bookings', () => {
    const input = { todayIso: TODAY, nowMinutes: 10 * 60 + 38, openTime: '09:00', closeTime: '21:00', rows: [], closedToday: [], posts: 6, slotMinutes: 60 };
    const e = buildEmptyTimeline(buildTodayTimeline(input))!;
    assert.equal(e.pastRange, '09:00–10:38');
    assert.equal(e.slots.length, 10);
    assert.equal(e.slots[0].time, '11:00');
    assert.equal(e.slots[9].time, '20:00');
    assert.equal(e.caption, 'Все 6 постов свободны · нажмите на время для записи');
    assert.equal(postsFreeLabel(2), 'Все 2 поста свободны');

    const early = buildEmptyTimeline(buildTodayTimeline({ ...input, nowMinutes: 7 * 60, slotMinutes: 30 }))!;
    assert.equal(early.pastRange, null);
    assert.equal(early.slots.length, 10);
    const late = buildEmptyTimeline(buildTodayTimeline({ ...input, nowMinutes: 22 * 60 }))!;
    assert.equal(late.pastRange, '09:00–21:00');
    assert.equal(late.slots.length, 0);
    assert.equal(late.isEnded, true);
    assert.equal(buildEmptyTimeline(buildTodayTimeline({ ...input, rows: [card({ id: 1 })] })), null);
    assert.equal(buildTodayData({ ...baseInput, monitorRows: emptyMonitorRows(['tire_cards']) }).monitor.emptyTimeline, null);
  });

  it('summarises day readiness', () => {
    const data = buildTodayData({
      ...baseInput,
      postsCount: 6,
      todaySchedule: schedule({ workDate: TODAY, brigadeId: 10, brigadierId: 1, memberIds: [1, 2] }),
      absences: [absence({ id: 'a1', staff_id: 3, type: 'vacation', start_date: TODAY })],
    });
    const r = data.readiness;
    assert.equal(r.hoursLabel, '09:00–21:00');
    assert.equal(r.postsLabel, '6 постов');
    assert.equal(r.staffLabel, '2 мастера · 1 отсутствие');
    assert.equal(r.brigadeLabel, 'Бригада 1');
    assert.equal(r.canOpenShift, true);
    assert.equal(r.bookingsLabel, '0 записей');

    const open = buildTodayData({ ...baseInput, activeShift: shift({ members: [member({ id: 1, employee_id: 1 })] }) }).readiness;
    assert.equal(open.canOpenShift, false);
    assert.equal(open.brigadeHref, '/smeny');
    const off = buildTodayData({ ...baseInput, todaySchedule: schedule({ workDate: TODAY, isDayOff: true }) }).readiness;
    assert.equal(off.brigadeLabel, 'Выходной');
    assert.equal(off.canOpenShift, false);
    assert.equal(buildDayReadiness({
      todayIso: TODAY,
      timeline: data.monitor.timeline,
      shift: { state: 'planned', isDayOff: false, isAssigned: false, brigadeName: 'Свободный состав', members: [] },
      absences: { inServiceCount: 7, absentCount: 0 },
    }).brigadeLabel, 'Не назначена');
  });

  it('resolves the public booking link and compact next days', () => {
    assert.equal(buildBookingUrl(), 'https://viauto-service.vercel.app/zapis');
    assert.equal(buildBookingUrl('https://example.by/'), 'https://example.by/zapis');
    assert.equal(buildBookingUrl('https://example.by/zapis'), 'https://example.by/zapis');
    assert.equal(buildBookingUrl('javascript:alert(1)'), 'https://viauto-service.vercel.app/zapis');
    assert.deepEqual(compactUpcomingDay({ label: 'Чт, 31 дек', assigned: true, isDayOff: false, brigadeName: 'Бригада 2' }), { weekday: 'Чт', value: 'Бриг. 2' });
    assert.equal(compactUpcomingDay({ label: 'Ср, 30 дек', assigned: false, isDayOff: false, brigadeName: '' }).value, 'нет');
  });
});
