import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateLoadPercent,
  classifyPostsLoad,
  computeTodayPostsLoad,
  isBookingCancelled,
  type TodayBookingItem,
} from '../shift-bookings-summary';

function makeBooking(
  id: number,
  timeHm: string,
  overrides: Partial<TodayBookingItem> = {},
): TodayBookingItem {
  return {
    id,
    slot_at: `2026-12-23T${timeHm}:00+03:00`,
    status: 'открыта',
    cancelled_at: null,
    car_brand: 'BMW',
    car_type: 'Кроссовер',
    car_radius: '18',
    client_name: 'Иван',
    ...overrides,
  };
}

test('classifyPostsLoad: пороги 0–49 (low), 50–79 (medium), 80–100 (critical)', () => {
  assert.deepEqual(classifyPostsLoad(0), { level: 'low', label: 'Спокойно' });
  assert.deepEqual(classifyPostsLoad(25), { level: 'low', label: 'Спокойно' });
  assert.deepEqual(classifyPostsLoad(49), { level: 'low', label: 'Спокойно' });

  assert.deepEqual(classifyPostsLoad(50), { level: 'medium', label: 'Средняя' });
  assert.deepEqual(classifyPostsLoad(65), { level: 'medium', label: 'Средняя' });
  assert.deepEqual(classifyPostsLoad(79), { level: 'medium', label: 'Средняя' });

  assert.deepEqual(classifyPostsLoad(80), { level: 'critical', label: 'Критическая' });
  assert.deepEqual(classifyPostsLoad(100), { level: 'critical', label: 'Критическая' });
});

test('calculateLoadPercent: корректное округление и границы 0..100', () => {
  assert.equal(calculateLoadPercent(0, 0), 0);
  assert.equal(calculateLoadPercent(0, 20), 0);
  assert.equal(calculateLoadPercent(5, 20), 25);
  assert.equal(calculateLoadPercent(10, 20), 50);
  assert.equal(calculateLoadPercent(16, 20), 80);
  assert.equal(calculateLoadPercent(25, 20), 100);
});

test('isBookingCancelled: отсеивает отменённые записи и неявки', () => {
  assert.equal(isBookingCancelled({ status: 'открыта', cancelled_at: null }), false);
  assert.equal(isBookingCancelled({ status: 'закрыта', cancelled_at: null }), false);
  assert.equal(isBookingCancelled({ status: 'отменена', cancelled_at: null }), true);
  assert.equal(isBookingCancelled({ status: 'неявка', cancelled_at: null }), true);
  assert.equal(
    isBookingCancelled({ status: 'открыта', cancelled_at: '2026-12-23T10:00:00Z' }),
    true,
  );
});

test('computeTodayPostsLoad: считает слоты, игнорирует отмены и собирает ближайшие окна', () => {
  // 09:00–12:00 с шагом 30 мин = 6 слотов × 2 поста = 12 слот-мест
  const bookings: TodayBookingItem[] = [
    makeBooking(1, '09:00', { car_brand: 'Audi', car_radius: '17' }),
    makeBooking(2, '09:00', { car_brand: 'VW', car_radius: '16' }),
    makeBooking(3, '09:30', { car_brand: 'BMW', car_radius: '19' }),
    makeBooking(4, '10:00', { status: 'отменена' }), // не должна учитываться
    makeBooking(5, '10:30', { car_brand: 'Geely', car_radius: '18' }),
    makeBooking(6, '11:00', { car_brand: 'Volvo', car_radius: '18' }),
    makeBooking(7, '11:00', { car_brand: 'Mazda', car_radius: '17' }),
  ];

  const summary = computeTodayPostsLoad({
    date: '2026-12-23',
    postsCount: 2,
    slotMinutes: 30,
    workHoursRaw: 'Пн–Вс, 09:00–12:00',
    bookings,
    nowMinutes: 9 * 60 + 15, // 09:15
  });

  assert.equal(summary.totalSlots, 12);
  assert.equal(summary.bookedSlots, 6);
  assert.equal(summary.freeSlots, 6);
  assert.equal(summary.loadPercent, 50);
  assert.equal(summary.loadLevel, 'medium');
  assert.equal(summary.upcomingBookingsCount, 4); // 09:30, 10:30, 11:00 x2
  assert.equal(summary.isWorkdayEnded, false);
  assert.equal(summary.upcomingSlots.length, 6);

  assert.equal(summary.upcomingSlots[0].time, '09:00');
  assert.equal(summary.upcomingSlots[0].booked, 2);
  assert.equal(summary.upcomingSlots[0].status, 'full');
  assert.equal(summary.upcomingSlots[0].hint, '2 записи');

  assert.equal(summary.upcomingSlots[1].time, '09:30');
  assert.equal(summary.upcomingSlots[1].booked, 1);
  assert.equal(summary.upcomingSlots[1].status, 'partial');
  assert.equal(summary.upcomingSlots[1].hint, 'BMW · R19');

  assert.equal(summary.upcomingSlots[2].time, '10:00');
  assert.equal(summary.upcomingSlots[2].booked, 0);
  assert.equal(summary.upcomingSlots[2].status, 'free');
  assert.equal(summary.upcomingSlots[2].hint, null);
});

test('computeTodayPostsLoad: после окончания рабочего дня показывает последние слоты с флагом', () => {
  const summary = computeTodayPostsLoad({
    date: '2026-12-23',
    postsCount: 2,
    slotMinutes: 60,
    workHoursRaw: 'Пн–Вс, 09:00–13:00',
    bookings: [makeBooking(1, '12:00'), makeBooking(2, '12:00')],
    nowMinutes: 21 * 60, // 21:00
  });

  assert.equal(summary.totalSlots, 8);
  assert.equal(summary.bookedSlots, 2);
  assert.equal(summary.loadPercent, 25);
  assert.equal(summary.loadLevel, 'low');
  assert.equal(summary.isWorkdayEnded, true);
  assert.equal(summary.showingEndedSlots, true);
  assert.equal(summary.upcomingBookingsCount, 0);
  assert.equal(summary.upcomingSlots.length, 4);
  assert.equal(summary.upcomingSlots[3].time, '12:00');
  assert.equal(summary.upcomingSlots[3].status, 'full');
});
