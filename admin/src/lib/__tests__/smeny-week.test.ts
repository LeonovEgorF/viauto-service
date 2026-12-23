import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildMonthPickerGrid,
  formatWeekRangeTitle,
  formatWeekRangeTitleCompact,
  mondayOfIso,
  primaryMonthOfWeek,
  shiftIsoDate,
  shiftMonthYm,
  shiftWeekStart,
  stoWeekdayFromIso,
  weekDaysFrom,
} from '../smeny-week';

describe('smeny-week', () => {
  it('mondayOfIso: Пн остаётся, Вс → предыдущий Пн', () => {
    assert.equal(mondayOfIso('2026-12-21'), '2026-12-21'); // Пн
    assert.equal(mondayOfIso('2026-12-23'), '2026-12-21'); // Ср
    assert.equal(mondayOfIso('2026-12-27'), '2026-12-21'); // Вс
  });

  it('weekDaysFrom: ровно 7 дней Пн–Вс', () => {
    assert.deepEqual(weekDaysFrom('2026-12-21'), [
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
    ]);
  });

  it('shiftWeekStart: вперёд/назад внутри месяца', () => {
    assert.equal(shiftWeekStart('2026-12-14', 1), '2026-12-21');
    assert.equal(shiftWeekStart('2026-12-21', -1), '2026-12-14');
  });

  it('граница месяца вперёд: 28 дек 2026 → 4 янв 2027', () => {
    const next = shiftWeekStart('2026-12-28', 1);
    assert.equal(next, '2027-01-04');
    assert.equal(primaryMonthOfWeek(next), '2027-01');
    assert.deepEqual(weekDaysFrom('2026-12-28'), [
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
  });

  it('граница месяца назад: 4 янв 2027 → 28 дек 2026 (не прыжок на 1 янв)', () => {
    const prev = shiftWeekStart('2027-01-04', -1);
    assert.equal(prev, '2026-12-28');
    assert.equal(primaryMonthOfWeek(prev), '2026-12');
    assert.equal(mondayOfIso('2027-01-01'), '2026-12-28');
  });

  it('граница года 2025 ↔ 2026', () => {
    assert.equal(shiftWeekStart('2025-12-29', 1), '2026-01-05');
    assert.equal(shiftWeekStart('2026-01-05', -1), '2025-12-29');
  });

  it('февраль високосного 2024 и невисокосного 2026', () => {
    assert.equal(shiftIsoDate('2024-02-28', 1), '2024-02-29');
    assert.equal(shiftIsoDate('2024-02-29', 1), '2024-03-01');
    assert.equal(shiftIsoDate('2026-02-28', 1), '2026-03-01');
    assert.equal(mondayOfIso('2026-02-01'), '2026-01-26');
  });

  it('formatWeekRangeTitleCompact: короткий месяц', () => {
    assert.equal(formatWeekRangeTitleCompact('2026-12-21'), '21 – 27 дек 2026');
    assert.equal(formatWeekRangeTitleCompact('2026-12-28'), '28 дек – 3 янв 2027');
  });

  it('formatWeekRangeTitle: один месяц и стык месяцев/лет', () => {
    assert.equal(formatWeekRangeTitle('2026-12-21'), '21 – 27 декабря 2026');
    assert.match(formatWeekRangeTitle('2026-12-28'), /28 дек.*3 янв 2027/);
  });

  it('stoWeekdayFromIso и primaryMonthOfWeek', () => {
    assert.equal(stoWeekdayFromIso('2026-12-21'), 1);
    assert.equal(stoWeekdayFromIso('2026-12-27'), 7);
    assert.equal(primaryMonthOfWeek('2026-12-28'), '2026-12');
  });

  it('buildMonthPickerGrid: 42 ячейки, содержит 1-е и последнее число', () => {
    const grid = buildMonthPickerGrid('2026-12');
    assert.equal(grid.length, 42);
    assert.ok(grid.some((c) => c.isoDate === '2026-12-01' && c.inMonth));
    assert.ok(grid.some((c) => c.isoDate === '2026-12-31' && c.inMonth));
    assert.equal(grid[0].isoDate, mondayOfIso('2026-12-01'));
  });

  it('shiftMonthYm', () => {
    assert.equal(shiftMonthYm('2026-12', 1), '2027-01');
    assert.equal(shiftMonthYm('2027-01', -1), '2026-12');
  });
});
