import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMetriki,
  buildMetrikiChart,
  calendarCells,
  chartAverage,
  chartSubtitle,
  chartValue,
  emptyMetrikiRows,
  formatDateInput,
  formatPause,
  loadHour,
  loadMetrikiData,
  loadMetrikiRows,
  maskDateInput,
  nearestIndex,
  parseDateInput,
  parsePeriodParams,
  periodDates,
  periodLabel,
  periodQuery,
  phoneKey,
  pickLabelIndexes,
  validateCustomRange,
  type MetrikiRows,
  type MetrikiTireRow,
} from '../metriki-data';
import { shiftManHours } from '../shift-history';
import type { StorageCardRow } from '../today-monitor';

const TODAY = '2026-12-29';
const at = (d: string, hm: string) => d + 'T' + hm + ':00+03:00';
const plain = (s: string) => s.replace(/\u00a0/g, ' ');
const P7 = parsePeriodParams({}, TODAY);
const NOW = Date.parse(at(TODAY, '20:00'));

function card(id: number, p: Partial<MetrikiTireRow> = {}): MetrikiTireRow {
  return {
    id,
    source: 'сайт',
    status: 'закрыта',
    close_result: 'оплата',
    slot_at: at('2026-12-28', '11:00'),
    closed_at: at('2026-12-28', '12:00'),
    client_id: id,
    client_phone: '+37529' + String(1000000 + id),
    car_type: 'Кроссовер',
    car_radius: '17',
    total_amount: 100,
    payment_method: 'нал',
    post_id: 3,
    closed_by: 1,
    brigade_shift_id: 10,
    ...p,
  };
}

function store(id: number, p: Partial<StorageCardRow> = {}): StorageCardRow {
  return {
    id,
    status: 'шины приняты',
    created_at: at('2026-12-28', '10:00'),
    payment_marked: true,
    payment_method: 'безнал',
    payment_amount: 80,
    payment_brigade_shift_id: 10,
    ...p,
  };
}

function rows(p: Partial<MetrikiRows> = {}): MetrikiRows {
  return { ...emptyMetrikiRows(), ...p };
}

const build = (p: Partial<MetrikiRows>, period = P7) => buildMetriki(rows(p), period, TODAY, NOW);

describe('metriki: период', () => {
  it('7 и 30 дней включают сегодня', () => {
    assert.deepEqual(P7, { id: '7d', from: '2026-12-23', to: TODAY, days: 7 });
    const p30 = parsePeriodParams({ period: '30d' }, TODAY);
    assert.deepEqual(p30, { id: '30d', from: '2026-11-30', to: TODAY, days: 30 });
    assert.equal(periodDates(p30).length, 30);
    assert.equal(periodLabel(P7), '23 дек – 29 дек · 7 дней');
  });

  it('свой период и откат на 7 дней при ошибке', () => {
    const c = parsePeriodParams({ period: 'custom', from: '2026-12-01', to: '2026-12-10' }, TODAY);
    assert.deepEqual(c, { id: 'custom', from: '2026-12-01', to: '2026-12-10', days: 10 });
    assert.equal(periodQuery(c), '?period=custom&from=2026-12-01&to=2026-12-10');
    assert.equal(periodQuery(P7), '');
    assert.equal(parsePeriodParams({ period: 'custom', from: 'x', to: 'y' }, TODAY).id, '7d');
    assert.equal(parsePeriodParams({ period: ['30d'] }, TODAY).id, '30d');
  });

  it('проверяет границы своего периода', () => {
    assert.equal(validateCustomRange('2026-12-10', '2026-12-01', TODAY).ok, false);
    assert.equal(validateCustomRange('2026-12-01', '2026-12-30', TODAY).ok, false);
    assert.equal(validateCustomRange('2025-01-01', TODAY, TODAY).ok, false);
    assert.equal(validateCustomRange('2026-02-30', '2026-03-01', TODAY).ok, false);
    assert.equal(validateCustomRange(TODAY, TODAY, TODAY).ok, true);
  });

  it('маска и разбор ДД.ММ.ГГГГ', () => {
    assert.equal(maskDateInput('01122026', ''), '01.12.2026');
    assert.equal(maskDateInput('011', '01'), '01.1');
    assert.equal(parseDateInput('01.12.2026', '2026'), '2026-12-01');
    assert.equal(parseDateInput('31.11.2026', '2026'), null);
    assert.equal(parseDateInput('01.12', '2026'), null);
    assert.equal(parseDateInput('01.12', '2026', true), '2026-12-01');
    assert.equal(formatDateInput('2026-12-01'), '01.12.2026');
    const cells = calendarCells(2026, 11);
    assert.equal(cells[0].iso, '2026-11-30');
    assert.equal(cells.length % 7, 0);
  });
});

describe('metriki: KPI', () => {
  it('выручка из шиномонтажа, хранения и продлений', () => {
    const d = build({
      tireCards: [
        card(1),
        card(2, { payment_method: 'карта', total_amount: 60 }),
        card(3, {
          payment_method: 'смешанная',
          total_amount: 50,
          paid_cash: 20,
          paid_terminal: 30,
        }),
        card(4, { closed_at: at('2026-12-01', '12:00') }),
      ],
      storageCards: [
        store(1, {
          renewals: [
            { at: at(TODAY, '10:00'), months: 6, amount: 40, method: 'нал', cash: 40, card: 0 },
          ],
        }),
      ],
    });
    assert.deepEqual(d.revenue, {
      total: 330,
      tire: 210,
      storage: 120,
      cash: 160,
      card: 170,
      unassigned: 0,
    });
    assert.equal(d.storage.renewals, 1);
    assert.equal(d.cars.total, 3);
    assert.equal(d.cars.avgCheck, 70);
  });

  it('живая очередь без телефона учитывается в машинах и выручке', () => {
    const d = build({
      tireCards: [
        card(1),
        card(2, { source: 'звонок' }),
        card(3, { source: 'живая очередь', client_id: null, client_phone: null }),
        card(4, { source: 'живая очередь', client_id: null, client_phone: '' }),
        card(5, { source: 'живая очередь' }),
      ],
    });
    assert.deepEqual(d.cars, { total: 5, avgCheck: 100, booked: 2, walkIn: 3, noPhone: 2 });
    assert.equal(d.revenue.total, 500);
    assert.deepEqual(d.clients, { total: 3, repeat: 0, fresh: 3, anonymous: 2 });
  });

  it('повторные и новые клиенты без двойного счёта', () => {
    const d = build({
      tireCards: [
        card(1, { client_id: 7 }),
        card(2, { client_id: 8 }),
        card(3, { client_id: 8 }),
        card(4, { client_id: 9, client_phone: null }),
        card(5, { client_id: null, client_phone: '80291234567' }),
        card(6, { client_id: null, client_phone: '+375 29 7654321' }),
      ],
      clients: [{ id: 9, phone: '+375291234567' }],
      priorCards: [
        card(100, { client_id: 7, closed_at: at('2026-10-01', '10:00') }),
        card(101, {
          client_id: null,
          client_phone: '+375297654321',
          closed_at: at('2026-10-01', '10:00'),
          close_result: 'отмена',
        }),
      ],
    });
    assert.equal(phoneKey('80291234567'), '375291234567');
    assert.deepEqual(d.clients, { total: 4, repeat: 3, fresh: 1, anonymous: 0 });
    assert.equal(d.cars.noPhone, 0);
  });

  it('хранение: принято, выдано и на складе сейчас', () => {
    const d = build({
      storageCards: [
        store(1),
        store(2, { created_at: at('2026-06-01', '10:00'), payment_brigade_shift_id: null }),
        store(3, {
          status: 'закрыта',
          created_at: at('2026-06-01', '10:00'),
          closed_at: at('2026-12-27', '10:00'),
          payment_brigade_shift_id: null,
        }),
        store(4, { status: 'запись на сдачу', payment_marked: false }),
      ],
    });
    assert.deepEqual(d.storage, { revenue: 80, accepted: 1, released: 1, active: 2, renewals: 0 });
  });
});

describe('metriki: динамика', () => {
  it('ряд по дням с выручкой, машинами и средним чеком', () => {
    const d = build({
      tireCards: [card(1), card(2, { total_amount: 50 })],
      storageCards: [store(1)],
    });
    assert.equal(d.days.length, 7);
    const day = d.days.find((x) => x.date === '2026-12-28')!;
    assert.equal(day.revenue, 230);
    assert.equal(day.cars, 2);
    assert.equal(day.avgCheck, 75);
    assert.equal(day.label, 'Пн 28');
    assert.deepEqual([d.days[0].revenue, d.days[0].cars, d.days[0].avgCheck], [0, 0, 0]);
    assert.equal(chartValue(day, 'avg'), 75);
    assert.equal(chartAverage(d, 'avg'), 75);
    assert.equal(plain(chartSubtitle(d, 'revenue')), 'Среднее 33 BYN в день · включая хранение');
  });

  it('подписи графика не наезжают', () => {
    assert.deepEqual(pickLabelIndexes(7, 600, 50), [0, 1, 2, 3, 4, 5, 6]);
    for (const [n, w] of [
      [30, 600],
      [30, 280],
      [366, 600],
      [7, 280],
    ]) {
      const idx = pickLabelIndexes(n, w, 50);
      assert.equal(idx[0], 0);
      assert.equal(idx[idx.length - 1], n - 1);
      for (let i = 1; i < idx.length; i++) assert.ok(((idx[i] - idx[i - 1]) * w) / (n - 1) >= 50);
    }
    assert.deepEqual(pickLabelIndexes(1, 300, 50), [0]);
    assert.equal(nearestIndex(1000, 7, 0, 600), 6);
    assert.equal(nearestIndex(-5, 7, 0, 600), 0);
  });

  it('геометрия графика конечна даже на нулях и одном дне', () => {
    for (const v of [[0, 0, 0], [100], [5, 5]]) {
      const g = buildMetrikiChart(v, 0, 400, 176);
      for (const p of g.points) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
    }
  });
});

describe('metriki: отмены и касса', () => {
  it('группирует причины и неявки', () => {
    const c = (id: number, p: Partial<MetrikiTireRow>) =>
      card(id, { close_result: 'отмена', cancelled_at: at('2026-12-28', '09:00'), ...p });
    const d = build({
      tireCards: [
        card(1),
        card(2),
        card(3),
        card(4),
        card(5, { close_result: 'Не приехал' }),
        c(6, { cancel_reason: 'передумал' }),
        c(7, { cancel_reason: 'Передумал ' }),
        c(8, { cancel_reason: null }),
        c(9, { cancel_reason: 'старое', cancelled_at: at('2026-11-01', '09:00') }),
      ],
      noShows: [{ id: 1, tire_card_id: 8, reason: 'поздняя отмена' }],
    });
    assert.equal(d.cancels.total, 4);
    assert.equal(d.cancels.noShow, 1);
    assert.equal(d.cancels.cancelled, 3);
    assert.equal(d.cancels.pct, 50);
    assert.deepEqual(d.cancels.reasons[0], { name: 'Передумал', count: 2, tone: 'warn' });
    assert.ok(d.cancels.reasons.some((r) => r.name === 'Не приехал (неявка)' && r.tone === 'bad'));
    assert.ok(d.cancels.reasons.some((r) => r.name === 'Поздняя отмена'));
    assert.equal(d.cars.total, 4);
  });

  it('подвал сверки кассы по правилам «Кассы»', () => {
    const sh = (id: number, work_date: string, status = 'закрыта') => ({ id, work_date, status });
    const d = build({
      shifts: [
        sh(10, '2026-12-28'),
        sh(11, '2026-12-27'),
        sh(12, '2026-12-26'),
        sh(13, TODAY, 'открыта'),
      ],
      tireCards: [card(1), card(2, { brigade_shift_id: 11, closed_at: at('2026-12-27', '12:00') })],
      cash: [
        { id: 1, brigade_shift_id: 10, cash_amount: 100, card_amount: 0 },
        { id: 2, brigade_shift_id: 11, cash_amount: 85, card_amount: 0 },
      ],
    });
    assert.equal(d.cash.shifts, 3);
    assert.equal(d.cash.ok, 1);
    assert.equal(d.cash.diff, 1);
    assert.equal(d.cash.pending, 1);
    assert.equal(d.cash.diffTotal, -15);
    assert.equal(d.cash.note, '1 сошлась · 1 расхождение · 1 ожидает факт');
    assert.equal(plain(d.cash.value), '-15 BYN');
    assert.equal(d.cash.tone, 'bad');
  });

  it('без факта и при ошибке источника сумма не выдумывается', () => {
    const shifts = [{ id: 10, work_date: '2026-12-28', status: 'закрыта' }];
    const d = build({ shifts });
    assert.equal(d.cash.value, '–');
    assert.equal(d.cash.tone, 'idle');
    assert.equal(build({ shifts, failed: ['shift_cash'] }).cash.failed, true);
  });
});

describe('metriki: нижние колонки', () => {
  it('радиусы, типы авто и допы', () => {
    const d = build({
      tireCards: [
        card(1),
        card(2, { car_radius: 'R18' }),
        card(3, { car_radius: '15', car_type: 'легковая' }),
        card(4, { close_result: 'отмена' }),
      ],
      extras: [
        { id: 1, name: 'Правка' },
        { id: 2, name: 'Пакеты' },
      ],
      cardExtras: [
        { id: 1, tire_card_id: 1, extra_id: 1, amount: 40 },
        { id: 2, tire_card_id: 2, extra_id: 1, amount: '30' },
        { id: 3, tire_card_id: 3, extra_id: 2, amount: 5 },
        { id: 4, tire_card_id: 4, extra_id: 2, amount: 500 },
      ],
    });
    assert.equal(d.wheels[0].name, 'R17–R18 · Кроссовер');
    assert.equal(d.wheels[0].count, 2);
    assert.equal(d.wheels[0].share, 67);
    assert.equal(d.wheels[0].lead, true);
    assert.equal(d.wheels[1].name, 'R15–R16 · Легковая');
    assert.equal(d.wheels[1].pct, 50);
    assert.deepEqual(
      d.carTypes.map((t) => [t.name, t.count]),
      [
        ['Кроссовер', 2],
        ['Легковая', 1],
      ],
    );
    assert.deepEqual(d.extras, [
      { name: 'Правка', count: 2, amount: 70 },
      { name: 'Пакеты', count: 1, amount: 5 },
    ]);
  });

  it('посты и часы по slot_at', () => {
    const d = build({
      posts: [
        { id: 3, number: 1 },
        { id: 4, number: 2 },
      ],
      settings: { posts_count: 3, work_hours: 'Пн–Вс, 09:00–20:00' },
      tireCards: [
        card(1, { slot_at: at('2026-12-28', '11:00'), closed_at: at('2026-12-28', '19:00') }),
        card(2, { slot_at: at('2026-12-28', '12:00'), closed_at: at('2026-12-28', '19:00') }),
        card(3, { post_id: 4, slot_at: null, closed_at: at('2026-12-28', '15:30') }),
        card(4, { post_id: null, slot_at: at('2026-12-28', '11:30') }),
      ],
    });
    assert.equal(d.postsCount, 3);
    assert.deepEqual(
      d.posts.map((p) => [p.name, p.count]),
      [
        ['Пост 1', 2],
        ['Пост 2', 1],
        ['Пост 3', 0],
        ['Без поста', 1],
      ],
    );
    assert.equal(loadHour(card(1)), 11);
    assert.equal(d.hourly[11].count, 2);
    assert.equal(d.hourly[15].count, 1);
    assert.equal(d.hourly[19].count, 0);
    assert.equal(d.peaks[0].label, '11:00–13:00');
    assert.equal(d.quiet?.label, '09:00–10:00');
  });

  it('часы смен, паузы и кто закрывал', () => {
    const d = build({
      shifts: [
        {
          id: 10,
          work_date: '2026-12-28',
          status: 'закрыта',
          closed_at: at('2026-12-28', '19:00'),
        },
      ],
      employees: [
        { id: 1, first_name: 'Иван', last_name: 'Петров' },
        { id: 2, first_name: 'Алексей', last_name: null },
      ],
      personalShifts: [
        {
          id: 1,
          employee_id: 1,
          brigade_shift_id: 10,
          started_at: at('2026-12-28', '09:00'),
          ended_at: at('2026-12-28', '19:00'),
          hours: null,
        },
        {
          id: 2,
          employee_id: 2,
          brigade_shift_id: 10,
          started_at: at('2026-12-28', '09:00'),
          ended_at: at('2026-12-28', '19:00'),
          hours: 10,
          manual_hours: '8',
        },
      ],
      pauses: [
        {
          id: 1,
          personal_shift_id: 1,
          started_at: at('2026-12-28', '13:00'),
          ended_at: at('2026-12-28', '13:30'),
        },
        {
          id: 2,
          personal_shift_id: 2,
          started_at: at('2026-12-28', '14:00'),
          ended_at: at('2026-12-28', '14:15'),
        },
      ],
      tireCards: [card(1), card(2), card(3, { closed_by: 2 }), card(4, { closed_by: 99 })],
    });
    const expected = shiftManHours({
      members: [
        { employee_id: 1, hours: null, manual_hours: null, workedMinutes: 570 },
        { employee_id: 2, hours: 10, manual_hours: 8, workedMinutes: 585 },
      ],
    });
    assert.equal(d.team.hours, expected);
    assert.equal(d.team.shifts, 1);
    assert.equal(d.team.pauses, 2);
    assert.equal(d.team.pauseMinutes, 45);
    assert.equal(d.team.closed, 4);
    assert.deepEqual(d.team.masters[0], {
      id: 1,
      name: 'Иван Петров',
      shifts: 1,
      hours: 9.5,
      pauses: 1,
      pauseMinutes: 30,
      closed: 2,
    });
    assert.equal(d.team.masters[1].name, 'Алексей');
    assert.equal(d.team.masters[2].name, 'Сотрудник #99');
    assert.equal(formatPause(130), '2 ч 10 м');
  });
});

describe('metriki: пустое состояние', () => {
  it('пусто, если за период ничего нет', () => {
    const d = build({
      tireCards: [card(1, { status: 'открыта', close_result: null, closed_at: null })],
      storageCards: [
        store(1, { created_at: at('2026-06-01', '10:00'), payment_brigade_shift_id: null }),
      ],
    });
    assert.equal(d.isEmpty, true);
    assert.equal(d.revenue.total, 0);
    assert.equal(d.storage.active, 1);
    assert.deepEqual(d.peaks, []);
    assert.equal(d.quiet, null);
  });

  it('смены без карточек не считаются пустым периодом', () => {
    assert.equal(
      build({ shifts: [{ id: 1, work_date: TODAY, status: 'открыта' }] }).isEmpty,
      false,
    );
  });
});

async function withDb(
  handler: (url: string, init: RequestInit) => Response,
  run: () => Promise<void>,
) {
  const prev = {
    url: process.env.SUPABASE_URL,
    key: process.env.SUPABASE_SERVICE_ROLE_KEY,
    fetch: globalThis.fetch,
  };
  process.env.SUPABASE_URL = 'https://example.invalid';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test';
  globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) =>
    handler(decodeURIComponent(String(input)), init)) as typeof fetch;
  try {
    await run();
  } finally {
    globalThis.fetch = prev.fetch;
    if (prev.url === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = prev.url;
    if (prev.key === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prev.key;
  }
}

const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });

describe('metriki: Supabase', () => {
  it('только читает и переживает отсутствие колонок и таблиц', async () => {
    const methods = new Set<string>();
    await withDb(
      (url, init) => {
        methods.add(init.method ?? 'GET');
        const t = url.split('/rest/v1/')[1].split('?')[0];
        if (t === 'brigade_shifts')
          return json([{ id: 10, work_date: '2026-12-28', status: 'закрыта' }]);
        if (t === 'tire_cards') return url.includes('closed_at=lt.') ? json([]) : json([card(1)]);
        if (t === 'storage_cards')
          return url.includes('renewals') ? json({}, 400) : json([store(1)]);
        if (t === 'personal_shifts')
          return json([{ id: 1, employee_id: 1, brigade_shift_id: 10, hours: 8 }]);
        if (t === 'pauses') return json({}, 404);
        if (t === 'employees') {
          assert.ok(!url.includes('select=*'));
          return json([{ id: 1, first_name: 'Иван' }]);
        }
        return json([]);
      },
      async () => {
        const r = await loadMetrikiRows(P7);
        assert.equal(r.tireCards.length, 1);
        assert.equal(r.storageCards.length, 1);
        assert.deepEqual(r.failed, ['pauses']);
        const d = await loadMetrikiData(P7, new Date(NOW));
        assert.equal(d.revenue.total, 180);
        assert.equal(d.team.masters[0].name, 'Иван');
      },
    );
    assert.deepEqual([...methods], ['GET']);
  });

  it('полная недоступность базы не роняет экран', async () => {
    await withDb(
      () => json({}, 500),
      async () => {
        const d = await loadMetrikiData(P7, new Date(NOW));
        assert.equal(d.isEmpty, true);
        assert.ok(d.failed.includes('tire_cards'));
      },
    );
  });
});
