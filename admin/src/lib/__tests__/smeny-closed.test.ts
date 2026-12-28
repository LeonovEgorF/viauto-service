import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  closedAbsenceLabel,
  formatClosedShiftDateTitle,
  formatPrevShiftDay,
  formatUpcomingDayLabel,
  masterMonthStats,
  monthInPrepositional,
  nextThreeDates,
  shortPersonName,
} from '../smeny-closed';

describe('smeny closed v5 helpers', () => {
  it('returns the next three calendar days across month boundary', () => {
    assert.deepEqual(nextThreeDates('2026-12-28'), ['2026-12-29', '2026-12-30', '2026-12-31']);
    assert.deepEqual(nextThreeDates('2026-12-30'), ['2026-12-31', '2027-01-01', '2027-01-02']);
  });

  it('formats dates and month label', () => {
    assert.equal(formatClosedShiftDateTitle('2026-12-28'), 'Понедельник, 28 декабря');
    assert.equal(formatUpcomingDayLabel('2026-12-29'), 'Вт, 29 дек');
    assert.equal(formatPrevShiftDay('2026-12-24'), '24 дек');
    assert.equal(monthInPrepositional('2026-12'), 'в декабре');
    assert.equal(monthInPrepositional('2026-01-15'), 'в январе');
  });

  it('shortens names', () => {
    assert.equal(shortPersonName('Алексей', 'Козлов'), 'А. Козлов');
    assert.equal(shortPersonName('Иван', null), 'Иван');
  });

  it('counts month shifts and uses manual hours', () => {
    const stats = masterMonthStats(
      [
        {
          id: 1,
          work_date: '2026-12-02',
          status: 'закрыта',
          members: [
            { employee_id: 1, hours: 10, manual_hours: 12, workedMinutes: 600 },
            { employee_id: 2, hours: 8, manual_hours: null, workedMinutes: 480 },
          ],
        },
        {
          id: 2,
          work_date: '2026-12-10',
          status: 'закрыта',
          members: [{ employee_id: 1, hours: 6, manual_hours: null, workedMinutes: 360 }],
        },
        {
          id: 3,
          work_date: '2026-11-30',
          status: 'закрыта',
          members: [{ employee_id: 1, hours: 9, manual_hours: null, workedMinutes: 540 }],
        },
      ],
      '2026-12',
    );
    assert.deepEqual(stats.get(1), { shifts: 2, hours: 18 });
    assert.deepEqual(stats.get(2), { shifts: 1, hours: 8 });
  });

  it('labels absences for the closed shift widgets', () => {
    assert.equal(
      closedAbsenceLabel({ type: 'sick_leave', start_date: '2026-12-20', end_date: null }),
      'Больничный',
    );
    assert.equal(
      closedAbsenceLabel({ type: 'vacation', start_date: '2026-12-28', end_date: '2027-01-05' }),
      'Отпуск до 5 янв.',
    );
    assert.equal(
      closedAbsenceLabel({ type: 'day_off', start_date: '2026-12-28', end_date: '2026-12-28' }),
      'Отгул',
    );
  });
});
