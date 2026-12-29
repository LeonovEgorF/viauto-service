import type { Row } from "./supabase";
import { addDays, at, dayOf, fromMin, hm, toMin } from "./time";
import { CAR_TYPES, RADII } from "./types";

const PRICE: Record<string, number[]> = {
  "Легковая": [60, 65, 70, 78, 80, 95, 105, 120, 135, 150],
  "Кроссовер": [70, 75, 80, 88, 95, 105, 115, 130, 145, 160],
  "Внедорожник": [80, 85, 90, 98, 105, 115, 125, 140, 155, 170],
  "Микроавтобус": [85, 90, 95, 105, 115, 125, 135, 150, 165, 180],
};

export const DEMO_IDS = { newbie: 4, master: 2, brigadier: 1 } as const;

export function mockSeed(now = Date.now()): Record<string, Row[]> {
  const today = dayOf(now);
  const iso = (ms: number) => new Date(ms).toISOString();
  const min = (n: number) => iso(now + n * 60_000);
  // Опорное время внутри сегодняшнего дня
  const nowM = toMin(hm(now));
  const base = Math.min(Math.max(Math.floor(nowM / 30) * 30, 11 * 60), 19 * 60);
  const slot = (off: number) => at(today, fromMin(Math.max(0, Math.min(23 * 60 + 30, base + off))));

  const people = [["Иван", "Петров"], ["Клим", "Федосов"], ["Михаил", "Журавлёв"], ["Артём", "Козлов"], ["Юрий", "Стоянов"], ["Лев", "Соколов"]];
  const employees = people.map(([f, l], i) => ({
    id: i + 1, first_name: f, last_name: l, phone: "+375 (29) 314-52-7" + i, role: "мастер", is_disabled: false,
    telegram_id: i === 3 ? null : "demo" + i, avatar_url: null, invite_token: "demo-invite-" + (i + 1),
    onboarding_done: i !== 3, test_done: i !== 3, test_errors: i === 3 ? null : 0, training_done_at: i === 3 ? null : min(-50000),
  }));

  const prices: Row[] = [];
  for (const c of CAR_TYPES) RADII.forEach((r, i) => prices.push({ id: prices.length + 1, car_type: c, radius: String(r), amount: PRICE[c][i], valid_from: "2026-01-01T00:00:00.000Z" }));
  const extras = [
    ["Ремонт прокола", 15, false, "wheel", null], ["Правка литых дисков", 30, true, "wheel", 2],
    ["Раскатка стальных", 20, true, "wheel", 2], ["Пакеты для шин", 5, false, "set", null], ["Хранение шин", 80, true, "set", null],
  ].map(([name, price, price_from, price_unit, duration_slots], i) => ({ id: i + 1, name, price, price_from, price_unit, duration_slots, sort_order: i + 1, is_active: true }));

  const shiftStart = iso(Math.max(Date.parse(at(today, "00:01")), now - 180 * 60_000));
  const brigade_shifts = [{ id: 1, work_date: today, brigadier_id: 1, status: "открыта", started_at: shiftStart, closed_at: null, closed_by: null, opened_by: 3, planned_start_time: "09:00", planned_end_time: "21:00" }];
  const personal_shifts: Row[] = [
    { id: 1, employee_id: 3, brigade_shift_id: 1, work_date: today, started_at: shiftStart, ended_at: null, hours: null, manual_hours: null, hours_note: null, opened_by_brigadier_no_geo: false },
  ];
  for (let d = 1; d <= 6; d++) {
    const day = addDays(today, -d);
    if (day.slice(0, 7) !== today.slice(0, 7)) break;
    for (const e of [1, 2]) personal_shifts.push({ id: personal_shifts.length + 1, employee_id: e, brigade_shift_id: 100 + d, work_date: day, started_at: at(day, "09:00"), ended_at: at(day, "20:00"), hours: 10, manual_hours: null, hours_note: null, opened_by_brigadier_no_geo: false });
  }
  const pauses = [{ id: 1, personal_shift_id: 1, started_at: iso(Date.parse(shiftStart) + 30 * 60_000), ended_at: iso(Date.parse(shiftStart) + 50 * 60_000), planned_minutes: 30, reason: "Обед" }];

  const shift_schedule: Row[] = [{ work_date: today, brigadier_id: 1, member_ids: [1, 2, 3, 4, 5], is_day_off: false, planned_start_time: "09:00", planned_end_time: "21:00" }];
  for (let d = 1; d <= 10; d++) {
    if (d % 3 === 0) continue;
    shift_schedule.push({ work_date: addDays(today, d), brigadier_id: d === 4 ? 2 : 1, member_ids: [1, 2, 3, 4], is_day_off: false, planned_start_time: d === 4 ? "10:00" : "09:00", planned_end_time: d === 4 ? "16:00" : "21:00" });
  }

  const names = ["Дмитрий", "Ольга", "Виктор", "Андрей", "Глеб", "Марина", "Сергей", "Павел", "Ирина", "Олег", "Елена", "Алексей"];
  const clients = names.map((name, i) => ({ id: i + 1, name, phone: "+375 (29) 514-22-" + String(10 + i), created_at: min(-90000), online_booking_blocked: i === 6 }));
  const cars: [number, string, string, number][] = [
    [1, "Geely Monjaro", "Кроссовер", 18], [2, "Toyota Camry", "Легковая", 17], [3, "Opel Astra", "Легковая", 15],
    [4, "Škoda Octavia", "Легковая", 16], [5, "Toyota RAV4", "Кроссовер", 18], [6, "Kia Rio", "Легковая", 15],
    [7, "Hyundai Creta", "Кроссовер", 17], [8, "Ford Focus", "Легковая", 16], [9, "BMW X3", "Внедорожник", 19],
    [10, "Nissan Qashqai", "Кроссовер", 17], [11, "Mazda CX-5", "Кроссовер", 19], [12, "Lada Vesta", "Легковая", 15],
    [1, "VW Polo", "Легковая", 15],
  ];
  const client_cars = cars.map(([client_id, brand_model, car_type, r], i) => ({ id: i + 1, client_id, brand_model, car_type, radius: String(r) }));

  const tire_cards: Row[] = [];
  const tire_card_extras: Row[] = [];
  const tire_card_history: Row[] = [];
  const mk = (ci: number, when: string, o: Row = {}, ex: [number, number][] = []) => {
    const [cid, brand, type, r] = cars[ci];
    const b = PRICE[type][r - 13];
    const total = b + ex.reduce((s, e) => s + e[1], 0);
    const id = tire_cards.length + 1;
    tire_cards.push({
      id, source: "сайт", is_confirmed: true, created_at: min(-1440), slot_at: when, status: "открыта", close_result: null,
      client_id: cid, client_name: names[cid - 1], client_phone: clients[cid - 1].phone, car_id: ci + 1, car_type: type,
      car_radius: String(r), car_brand: brand, base_amount: b, total_amount: total, post_id: 1 + (id % 2),
      payment_method: null, paid_terminal: null, paid_cash: null, created_by: null, closed_by: null, closed_at: null,
      cancel_reason: null, cancelled_by: null, cancelled_at: null, client_called: false, promo_code_id: null,
      brigade_shift_id: 1, storage_card_id: null, ...o,
    });
    for (const [extra_id, amount] of ex) tire_card_extras.push({ id: tire_card_extras.length + 1, tire_card_id: id, extra_id, amount });
    tire_card_history.push({ id: tire_card_history.length + 1, tire_card_id: id, change_type: "создание", changed_at: min(-1440), changed_by_kind: "клиент", employee_id: null, summary: "Клиент записался на сайте" });
    return tire_cards[id - 1];
  };
  mk(0, slot(0), {}, [[1, 15]]);
  mk(1, slot(30), { post_id: 2 });
  mk(2, slot(30), { post_id: 2 });
  mk(3, slot(90), { is_confirmed: false, created_at: min(-26) });
  mk(4, slot(120), { storage_card_id: 4 });
  const closed = (ci: number, off: number, method: string, cash: number, card: number) =>
    mk(ci, slot(off), { status: "закрыта", close_result: "оплата", payment_method: method, paid_cash: cash, paid_terminal: card, closed_by: 1, closed_at: slot(off + 20) });
  closed(7, -120, "нал", 78, 0);
  closed(8, -90, "карта", 0, 125);
  closed(11, -60, "смешанная", 40, 30);
  const redAt = iso(Math.max(Date.parse(at(today, "00:00")), now - 5 * 60_000));
  mk(9, redAt, { status: "закрыта", close_result: "отмена", cancel_reason: "Клиент отменил", cancelled_at: iso(Date.parse(redAt) - 20 * 60_000), closed_at: iso(Date.parse(redAt) - 20 * 60_000) });
  mk(5, at(addDays(today, 1), "09:00"), { brigade_shift_id: null });
  mk(6, at(addDays(today, 1), "10:30"), { source: "звонок", brigade_shift_id: null });

  const slots = [{ id: 1, starts_at: redAt, ends_at: iso(Date.parse(redAt) + 30 * 60_000), is_busy: false, is_red: true }];
  const tire_card_slots = [{ id: 1, tire_card_id: 9, slot_id: 1 }];

  const st = (id: number, cid: number, tire_brand: string, tire_size: string, o: Row) => ({
    id, contact_name: names[cid - 1], contact_phone: clients[cid - 1].phone, client_id: cid, tire_brand, tire_size,
    source: "сайт", status: "запись на сдачу", handover_marked: false, tires_marked: false, payment_marked: false,
    payment_method: null, payment_amount: null, paid_terminal: null, paid_cash: null, payment_brigade_shift_id: null,
    created_at: min(-1440), created_by: null, accepted_by: null, closed_by: null, closed_at: null, tire_card_id: null, photos: [], ...o,
  });
  const storage_cards = [
    st(1, 8, "Michelin", "205/55 R16", { created_at: min(-2880) }),
    st(2, 9, "Nokian", "225/65 R17", {}),
    st(3, 1, "Nokian Hakkapeliitta", "235/55 R18", { source: "мастер", status: "шины приняты", handover_marked: true, tires_marked: true, payment_marked: true, payment_method: "нал", payment_amount: 80, paid_cash: 80, paid_terminal: 0, payment_brigade_shift_id: 1, created_at: shiftStart }),
    st(4, 5, "Bridgestone", "225/60 R18", { source: "мультикарточка", tire_card_id: 5, payment_amount: 80, created_at: min(-600) }),
    st(5, 3, "Hankook", "195/65 R15", { created_at: min(-8 * 1440) }),
  ];

  return {
    employees, prices, extras, brigade_shifts, personal_shifts, pauses, shift_schedule, clients, client_cars,
    tire_cards, tire_card_extras, tire_card_history, tire_card_slots, slots, storage_cards,
    posts: [1, 2, 3].map((n) => ({ id: n, number: n, online_available: n < 3 })),
    promo_codes: [{ id: 1, code: "ЗИМА10", discount: "10%", valid_until: addDays(today, 60), is_active: true }],
    client_no_shows: [
      { id: 1, client_id: 7, tire_card_id: 11, reason: "Не приехал", event_at: min(-20000) },
      { id: 2, client_id: 7, tire_card_id: 11, reason: "поздняя отмена", event_at: min(-10000) },
      { id: 3, client_id: 10, tire_card_id: 9, reason: "поздняя отмена", event_at: redAt },
    ],
    staff_absences: [{ id: "a1", staff_id: 5, type: "sick_leave", start_date: addDays(today, -1), end_date: addDays(today, 2), status: "approved", source: "admin" }],
    service_settings: [{ id: 1, service_name: "ВиАвто-Сервис", contacts: "+375 (25) 900-06-62", address: "Минск, ул. Заводская, 24", work_hours: "Пн–Вс, 09:00–21:00", latitude: 53.687803, longitude: 27.151345, posts_count: 3, slot_minutes: 30, late_cancel_minutes: 60, site_only_enabled: false }],
    brigade_requests: [], shift_cash: [], technical_issues: [], schedule: [],
  };
}
