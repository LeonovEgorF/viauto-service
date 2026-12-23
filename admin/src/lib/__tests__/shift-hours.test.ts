import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeActiveShiftPlanStatus,
  formatShiftDurationShort,
  formatShiftWindowLabel,
  getDefaultShiftWindowForDate,
  resolvePlannedShiftWindow,
} from '../shift-hours';

test('getDefaultShiftWindowForDate: обычные и сезонные часы из work_hours', () => {
  const workHours = 'Пн–Вс, 09:00–20:00; сезон апр, май, окт, ноя, 09:00–21:00';

  const dec = getDefaultShiftWindowForDate('2026-12-23', workHours);
  assert.ok(dec);
  assert.equal(dec.startTime, '09:00');
  assert.equal(dec.endTime, '20:00');
  assert.equal(dec.durationMinutes, 660);
  assert.equal(dec.isCustom, false);
  assert.equal(formatShiftWindowLabel(dec), '09:00–20:00 · 11 ч');

  const oct = getDefaultShiftWindowForDate('2026-10-15', workHours);
  assert.ok(oct);
  assert.equal(oct.startTime, '09:00');
  assert.equal(oct.endTime, '21:00');
  assert.equal(oct.durationMinutes, 720);
  assert.equal(oct.isCustom, false);
});

test('getDefaultShiftWindowForDate: возвращает null для выходного дня по графику сервиса', () => {
  const workHours = 'Пн–Пт, 09:00–19:00';
  // 2026-12-27 — воскресенье
  assert.equal(getDefaultShiftWindowForDate('2026-12-27', workHours), null);
  // 2026-12-23 — среда
  assert.ok(getDefaultShiftWindowForDate('2026-12-23', workHours));
});

test('resolvePlannedShiftWindow: кастомное переопределение (сокращённый день) и совпадение с дефолтом', () => {
  const workHours = 'Пн–Вс, 09:00–21:00';

  const shortened = resolvePlannedShiftWindow({
    dateYmd: '2026-12-23',
    workHoursRaw: workHours,
    plannedStartTime: '09:00',
    plannedEndTime: '19:00',
  });
  assert.ok(shortened);
  assert.equal(shortened.startTime, '09:00');
  assert.equal(shortened.endTime, '19:00');
  assert.equal(shortened.durationMinutes, 600);
  assert.equal(shortened.isCustom, true);

  const sameAsDefault = resolvePlannedShiftWindow({
    dateYmd: '2026-12-23',
    workHoursRaw: workHours,
    plannedStartTime: '09:00',
    plannedEndTime: '21:00',
  });
  assert.ok(sameAsDefault);
  assert.equal(sameAsDefault.isCustom, false);

  const fallbackToDefault = resolvePlannedShiftWindow({
    dateYmd: '2026-12-23',
    workHoursRaw: workHours,
    plannedStartTime: null,
    plannedEndTime: null,
  });
  assert.ok(fallbackToDefault);
  assert.equal(fallbackToDefault.endTime, '21:00');
  assert.equal(fallbackToDefault.isCustom, false);
});

test('computeActiveShiftPlanStatus: остаток времени, прогресс и сверхурочные', () => {
  const window = getDefaultShiftWindowForDate('2026-12-23', 'Пн–Вс, 09:00–21:00')!;

  // 17:20 -> осталось 3 ч 40 мин (220 мин)
  const mid = computeActiveShiftPlanStatus(window, { date: '2026-12-23', minutes: 17 * 60 + 20 }, '2026-12-23');
  assert.equal(mid.isOvertime, false);
  assert.equal(mid.remainingMinutes, 220);
  assert.equal(mid.overtimeMinutes, 0);
  assert.equal(mid.progressPercent, 69);
  assert.equal(mid.label, 'До 21:00 · осталось 3 ч 40 мин');

  // 21:15 -> сверхурочно +15 мин
  const over = computeActiveShiftPlanStatus(window, { date: '2026-12-23', minutes: 21 * 60 + 15 }, '2026-12-23');
  assert.equal(over.isOvertime, true);
  assert.equal(over.remainingMinutes, 0);
  assert.equal(over.overtimeMinutes, 15);
  assert.equal(over.progressPercent, 100);
  assert.equal(over.label, 'Сверх графика +15 мин');

  // Проверка с реальным Date в UTC (18:30 UTC = 21:30 Europe/Minsk -> +30 мин)
  const overDate = computeActiveShiftPlanStatus(
    window,
    new Date('2026-12-23T18:30:00.000Z'),
    '2026-12-23',
  );
  assert.equal(overDate.isOvertime, true);
  assert.equal(overDate.overtimeMinutes, 30);
  assert.equal(formatShiftDurationShort(overDate.overtimeMinutes), '30 мин');
});
