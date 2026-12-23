import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildMonthlyTimesheet,
  buildTimesheetCsv,
} from '../smeny-timesheet';

describe('smeny-timesheet', () => {
  it('buildMonthlyTimesheet считает план, факт, бригадирство и часы', () => {
    const sheet = buildMonthlyTimesheet({
      month: '2026-12',
      employees: [
        {
          id: 1,
          first_name: 'Иван',
          last_name: 'Петров',
          role: 'мастер',
          is_disabled: false,
          avatar_url: null,
        },
        {
          id: 2,
          first_name: 'Оля',
          last_name: 'Сидорова',
          role: 'мастер',
          is_disabled: false,
          avatar_url: null,
        },
        {
          id: 3,
          first_name: 'Выкл',
          last_name: 'Юзер',
          role: 'мастер',
          is_disabled: true,
          avatar_url: null,
        },
      ],
      schedule: [
        {
          workDate: '2026-12-01',
          brigadeId: 10,
          brigadierId: 1,
          memberIds: [1, 2],
          isDayOff: false,
        },
        {
          workDate: '2026-12-02',
          brigadeId: 10,
          brigadierId: 2,
          memberIds: [2],
          isDayOff: false,
        },
        {
          workDate: '2026-12-03',
          brigadeId: null,
          brigadierId: null,
          memberIds: [],
          isDayOff: true,
        },
        {
          workDate: '2026-11-01',
          brigadeId: 10,
          brigadierId: 1,
          memberIds: [1],
          isDayOff: false,
        },
      ],
      history: [
        {
          work_date: '2026-12-01',
          brigadier_id: 1,
          members: [
            {
              employee_id: 1,
              hours: 8,
              manual_hours: null,
              workedMinutes: 480,
            },
            {
              employee_id: 2,
              hours: null,
              manual_hours: 7.5,
              workedMinutes: 400,
            },
          ],
        },
        {
          work_date: '2026-12-05',
          brigadier_id: 2,
          members: [
            {
              employee_id: 2,
              hours: 4,
              manual_hours: null,
              workedMinutes: 240,
            },
            {
              employee_id: 3,
              hours: 4,
              manual_hours: null,
              workedMinutes: 240,
            },
          ],
        },
      ],
    });

    const ivan = sheet.rows.find((r) => r.employeeId === 1)!;
    const olya = sheet.rows.find((r) => r.employeeId === 2)!;
    const off = sheet.rows.find((r) => r.employeeId === 3)!;

    assert.equal(ivan.planShifts, 1);
    assert.equal(ivan.factShifts, 1);
    assert.equal(ivan.asBrigadier, 1);
    assert.equal(ivan.hours, 8);

    assert.equal(olya.planShifts, 2);
    assert.equal(olya.factShifts, 2);
    assert.equal(olya.asBrigadier, 1);
    assert.equal(olya.hours, 11.5);

    assert.ok(off);
    assert.equal(off.planShifts, 0);
    assert.equal(off.factShifts, 1);
    assert.equal(off.hours, 4);

    assert.equal(sheet.totals.planShifts, 3);
    assert.equal(sheet.totals.factShifts, 4);
    assert.equal(sheet.totals.asBrigadier, 2);
    assert.equal(sheet.totals.hours, 23.5);
  });

  it('buildTimesheetCsv: BOM, ; и экранирование кавычек', () => {
    const sheet = buildMonthlyTimesheet({
      month: '2026-12',
      employees: [
        {
          id: 1,
          first_name: 'Анна',
          last_name: 'O"Neil',
          role: 'мастер',
          is_disabled: false,
          avatar_url: null,
        },
      ],
      schedule: [
        {
          workDate: '2026-12-01',
          brigadeId: null,
          brigadierId: 1,
          memberIds: [1],
          isDayOff: false,
        },
      ],
      history: [],
    });
    const csv = buildTimesheetCsv(sheet);
    assert.equal(csv.charCodeAt(0), 0xfeff);
    assert.ok(csv.includes('Сотрудник;План смен;Факт смен;Бригадиром;Отработано, ч'));
    assert.ok(csv.includes('"Анна O""Neil"'));
    assert.ok(csv.includes('Итого;1;0;0;0'));
  });

  it('buildTimesheetCsv защищает Excel от CSV Formula Injection', () => {
    const sheet = buildMonthlyTimesheet({
      month: '2026-12',
      employees: [
        {
          id: 1,
          first_name: '=CMD',
          last_name: 'X',
          role: 'мастер',
          is_disabled: false,
          avatar_url: null,
        },
        {
          id: 2,
          first_name: '@Risk',
          last_name: 'Y',
          role: 'мастер',
          is_disabled: false,
          avatar_url: null,
        },
        {
          id: 3,
          first_name: 'Иван',
          last_name: 'Петров',
          role: 'мастер',
          is_disabled: false,
          avatar_url: null,
        },
      ],
      schedule: [],
      history: [
        {
          work_date: '2026-12-01',
          brigadier_id: 3,
          members: [
            {
              employee_id: 3,
              hours: null,
              manual_hours: -1.5,
              workedMinutes: 0,
            },
          ],
        },
      ],
    });
    const csv = buildTimesheetCsv(sheet);
    assert.ok(csv.includes("'=CMD X"), 'имя с = должно получить префикс апострофа');
    assert.ok(csv.includes("'@Risk Y"), 'имя с @ должно получить префикс апострофа');
    // отрицательные часы остаются числом без префикса формулы
    assert.ok(csv.includes('-1,5'), 'отрицательные часы не должны ломаться');
  });
});
