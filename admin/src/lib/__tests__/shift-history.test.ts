import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildMasterTimesheet,
  buildMasterTimesheetCsv,
  buildShiftHistoryCsv,
  effectiveHours,
  parseManualHoursInput,
  shiftHasManualEdits,
  shiftManHours,
  timerHours,
} from '../shift-history';

const members = [
  { employee_id: 1, hours: 3.2, manual_hours: 3.5, workedMinutes: 190, started_at: '2026-12-24T14:36:00Z', ended_at: '2026-12-24T17:53:00Z' },
  { employee_id: 2, hours: 3.2, manual_hours: null, workedMinutes: 190, started_at: '2026-12-24T14:36:00Z', ended_at: '2026-12-24T17:53:00Z' },
  { employee_id: 3, hours: null, manual_hours: null, workedMinutes: 180, started_at: '2026-12-24T14:36:00Z', ended_at: '2026-12-24T17:53:00Z' },
];

describe('shift-history', () => {
  it('эффективные часы: manual_hours, иначе таймер', () => {
    assert.equal(effectiveHours(members[0]), 3.5);
    assert.equal(effectiveHours(members[1]), 3.2);
    assert.equal(effectiveHours(members[2]), 3);
    assert.equal(timerHours(members[0]), 3.2);
  });

  it('сумма смены и флаг ручных правок', () => {
    assert.equal(shiftManHours({ members }), 9.7);
    assert.equal(shiftHasManualEdits({ members }), true);
    assert.equal(shiftHasManualEdits({ members: members.slice(1) }), false);
  });

  it('разбор ручных часов', () => {
    assert.equal(parseManualHoursInput('3,5'), 3.5);
    assert.equal(parseManualHoursInput('3.25'), 3.25);
    assert.equal(parseManualHoursInput('0'), 0);
    assert.equal(parseManualHoursInput('24'), 24);
    assert.equal(parseManualHoursInput('24,5'), null);
    assert.equal(parseManualHoursInput('-1'), null);
    assert.equal(parseManualHoursInput('abc'), null);
  });

  it('табель по мастерам: факт, график, разница, CSV с BOM', () => {
    const sheet = buildMasterTimesheet({
      shifts: [
        {
          id: 1,
          work_date: '2026-12-24',
          brigade_id: 1,
          brigadier_id: 1,
          started_at: '2026-12-24T06:00:00Z',
          closed_at: '2026-12-24T14:00:00Z',
          note: null,
          members,
        },
      ],
      schedule: [
        {
          workDate: '2026-12-24',
          brigadeId: 1,
          brigadierId: 1,
          memberIds: [1, 2, 3],
          isDayOff: false,
          plannedStartTime: '09:00',
          plannedEndTime: '17:00',
        },
      ],
      employees: [1, 2, 3].map((id) => ({
        id,
        first_name: 'М' + id,
        last_name: null,
        role: 'мастер',
        is_disabled: false,
        avatar_url: null,
      })),
      brigades: [{ id: 1, name: 'Бригада 1', brigadier_id: 1, member_ids: [1, 2, 3] }],
      workHoursRaw: 'Пн–Пт, 09:00–21:00',
      brigadeFilter: null,
      masterFilter: null,
    });
    const r1 = sheet.rows.find((r) => r.employeeId === 1)!;
    assert.equal(r1.factHours, 3.5);
    assert.equal(r1.planHours, 8);
    assert.equal(r1.diffHours, -4.5);
    assert.equal(r1.hasManualEdits, true);
    assert.equal(r1.isBrigadier, true);
    assert.equal(sheet.mastersCount, 3);

    const csv = buildMasterTimesheetCsv(sheet, '30');
    assert.ok(csv.startsWith('\uFEFF'));
    assert.ok(csv.includes('-4,5'));

    const shiftsCsv = buildShiftHistoryCsv(
      [
        {
          id: 1,
          work_date: '2026-12-24',
          brigade_id: 1,
          brigadier_id: 1,
          started_at: '2026-12-24T06:00:00Z',
          closed_at: '2026-12-24T14:00:00Z',
          note: 'Заметка',
          members,
        },
      ],
      [],
      [],
    );
    assert.ok(shiftsCsv.startsWith('\uFEFF'));
    assert.ok(shiftsCsv.includes('9,7'));
  });
});
