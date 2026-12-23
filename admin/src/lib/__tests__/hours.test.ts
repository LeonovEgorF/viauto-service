import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TIME_OPTIONS,
  composeWorkHours,
  hoursError,
  parseWorkHours,
  timeChoices,
} from '../hours';

test('TIME_OPTIONS покрывает полные сутки 00:00–23:30 с шагом 30 минут', () => {
  assert.equal(TIME_OPTIONS.length, 48);
  assert.equal(TIME_OPTIONS[0], '00:00');
  assert.equal(TIME_OPTIONS[TIME_OPTIONS.length - 1], '23:30');
  assert.ok(TIME_OPTIONS.includes('09:00'));
  assert.ok(TIME_OPTIONS.includes('21:00'));
  assert.ok(TIME_OPTIONS.includes('22:00'));
});

test('composeWorkHours / parseWorkHours: корректно сохраняет и читает 09:00–21:00, 08:00–22:00, 00:00–23:30', () => {
  const cases = [
    { days: [1, 2, 3, 4, 5], from: '09:00', to: '21:00', expected: 'Пн–Пт, 09:00–21:00' },
    { days: [1, 2, 3, 4, 5, 6, 7], from: '08:00', to: '22:00', expected: 'Пн–Вс, 08:00–22:00' },
    { days: [1, 2, 3, 4, 5, 6, 7], from: '00:00', to: '23:30', expected: 'Пн–Вс, 00:00–23:30' },
  ];

  for (const c of cases) {
    const wh = {
      days: c.days,
      from: c.from,
      to: c.to,
      season: false,
      seasonMonths: [4, 5, 10, 11],
      seasonFrom: '09:00',
      seasonTo: '21:00',
    };
    assert.equal(hoursError(wh), null);
    const composed = composeWorkHours(wh);
    assert.equal(composed, c.expected);
    const parsed = parseWorkHours(composed);
    assert.deepEqual(parsed.days, c.days);
    assert.equal(parsed.from, c.from);
    assert.equal(parsed.to, c.to);
    assert.equal(parsed.season, false);
  }
});

test('timeChoices сохраняет нестандартное время в отсортированном списке', () => {
  const list = timeChoices('21:15');
  assert.ok(list.includes('21:15'));
  assert.ok(list.indexOf('21:00') < list.indexOf('21:15'));
  assert.ok(list.indexOf('21:15') < list.indexOf('21:30'));
});
