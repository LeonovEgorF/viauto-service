import assert from 'node:assert/strict';
import test from 'node:test';
import { buildShiftTimeline } from '../shift-timeline';
import type { ShiftRecord } from '../shifts-store';

function makeSampleShift(): ShiftRecord {
  return {
    id: 42,
    work_date: '2026-12-23',
    brigade_id: 1,
    brigadier_id: 10,
    status: 'открыта',
    started_at: '2026-12-23T06:00:00.000Z',
    closed_at: null,
    closed_by: null,
    opened_by: 1,
    note: null,
    totalHours: 4.5,
    totalPausesMinutes: 15,
    members: [
      {
        id: 100,
        employee_id: 10,
        brigade_shift_id: 42,
        work_date: '2026-12-23',
        started_at: '2026-12-23T06:00:10.000Z',
        ended_at: null,
        hours: null,
        manual_hours: null,
        hours_note: null,
        opened_by_brigadier_no_geo: false,
        pauses: [
          {
            id: 1,
            personal_shift_id: 100,
            started_at: '2026-12-23T07:00:00.000Z',
            ended_at: '2026-12-23T07:15:00.000Z',
            planned_minutes: null,
            reason: null,
          },
        ],
        pausesMinutes: 15,
        activePause: null,
        workedMinutes: 120,
      },
      {
        id: 101,
        employee_id: 20,
        brigade_shift_id: 42,
        work_date: '2026-12-23',
        started_at: '2026-12-23T06:30:00.000Z',
        ended_at: '2026-12-23T08:00:00.000Z',
        hours: 1.5,
        manual_hours: null,
        hours_note: null,
        opened_by_brigadier_no_geo: false,
        pauses: [],
        pausesMinutes: 0,
        activePause: null,
        workedMinutes: 90,
      },
    ],
  };
}

test('buildShiftTimeline orders events newest-first and detects late join, pauses, and finish', () => {
  const names: Record<number, string> = {
    10: 'Алексей Смирнов',
    20: 'Дмитрий Волков',
  };
  const events = buildShiftTimeline(makeSampleShift(), {
    resolveEmployeeName: (id) => names[id] ?? 'Сотрудник',
    brigadeName: 'Бригада №1',
  });

  assert.equal(events.length, 5);
  assert.equal(events[0].id, 'member-end-101');
  assert.equal(events[0].title, 'Дмитрий Волков завершил выход');
  assert.equal(events[0].detail, 'Чистыми 1 ч 30 мин');

  assert.equal(events[1].id, 'pause-end-100-1');
  assert.equal(events[1].title, 'Алексей Смирнов вернулся с паузы');
  assert.equal(events[1].detail, 'Пауза 15 мин');

  assert.equal(events[2].id, 'pause-start-100-1');
  assert.equal(events[2].tone, 'acc');

  assert.equal(events[3].id, 'member-join-101');
  assert.equal(events[3].title, 'Дмитрий Волков добавлен в смену');

  assert.equal(events[4].id, 'shift-open-42');
  assert.equal(events[4].detail, 'Бригада №1 · старт: 1 мастер');
});

