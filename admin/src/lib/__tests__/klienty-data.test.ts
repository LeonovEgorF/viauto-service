import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyLift,
  applyViewed,
  blockTitle,
  buildKlienty,
  buildKlientyKpi,
  canLift,
  clientQuery,
  EMPTY_TITLE,
  emptyKlientyRows,
  filterClients,
  filterEvents,
  formatDay,
  formatMoment,
  initialSelection,
  isActiveStorage,
  klientyEmptyState,
  liftClientBlock,
  liftPayload,
  loadKlientyData,
  markComplaintViewed,
  nextLiftStep,
  parseClientId,
  pickClient,
  rowStatus,
  validateComplaintId,
  validateLift,
  visitsLabel,
  type ClientTireCardRow,
} from '../klienty-data';

const TODAY = '2026-12-29';
const at = (d: string, hm: string) => d + 'T' + hm + ':00+03:00';
const NOW = new Date(at(TODAY, '15:00'));

function card(id: number, client_id: number | null, p: Partial<ClientTireCardRow> = {}) {
  return {
    id,
    client_id,
    source: 'сайт',
    status: 'закрыта',
    close_result: 'оплата',
    car_type: 'Кроссовер',
    car_radius: '19',
    total_amount: 95,
    payment_method: 'карта',
    closed_by: 7,
    closed_at: at('2026-12-20', '12:00'),
    ...p,
  } satisfies ClientTireCardRow;
}

const SAMPLE = emptyKlientyRows({
  clients: [
    {
      id: 1,
      name: 'Дмитрий Ковалёв',
      phone: '+375295148821',
      default_channel: 'Telegram',
      online_booking_blocked: true,
      created_at: at('2025-03-14', '10:00'),
    },
    {
      id: 2,
      name: 'Елена Савицкая',
      phone: '+375336120490',
      created_at: at('2025-04-02', '10:00'),
    },
    {
      id: 3,
      name: 'Андрей Жук',
      phone: '+375293097115',
      online_booking_blocked: false,
      block_lifted_by: 9,
      block_lifted_at: at('2026-12-26', '11:00'),
      created_at: at('2025-10-19', '10:00'),
    },
    { id: 4, name: null, phone: '80447712203', created_at: at('2026-12-01', '10:00') },
  ],
  cars: [
    { id: 11, client_id: 1, brand_model: 'Geely Monjaro', car_type: 'Кроссовер', radius: '19' },
    { id: 12, client_id: 2, brand_model: 'Mazda CX-5', car_type: 'Кроссовер', radius: '18' },
  ],
  tireCards: [
    card(101, 1, { car_id: 11, closed_at: at('2026-12-27', '16:05') }),
    card(102, 1, {
      close_result: 'Не приехал',
      car_id: 11,
      post_id: 5,
      slot_at: at('2026-12-19', '14:30'),
    }),
    card(103, 1, { close_result: 'отмена', cancel_reason: 'Передумал' }),
    card(104, 2),
    card(105, null, { client_phone: '+375 44 771-22-03', client_name: 'Ольга Мороз' }),
    card(106, 2, {
      status: 'открыта',
      close_result: null,
      closed_at: null,
      slot_at: at(TODAY, '17:00'),
    }),
  ],
  noShows: [
    {
      id: 1,
      client_id: 1,
      tire_card_id: 102,
      reason: 'Не приехал',
      event_at: at('2026-12-19', '14:30'),
    },
    {
      id: 2,
      client_id: 1,
      tire_card_id: 103,
      reason: 'поздняя отмена',
      event_at: at('2026-11-11', '10:18'),
    },
  ],
  storage: [
    {
      id: 201,
      client_id: 1,
      status: 'шины приняты',
      tire_brand: 'Michelin',
      tire_size: 'R19',
      cell: 'B-14',
      car_plate: '1234 AB-7',
      paid_until: '2027-04-15',
      term_months: 6,
      payment_amount: 90,
      payment_method: 'безнал',
      created_at: at('2026-10-18', '16:10'),
    },
    {
      id: 202,
      client_id: 2,
      status: 'закрыта',
      tire_brand: 'Continental',
      created_at: at('2026-04-01', '10:00'),
      closed_at: at('2026-10-01', '10:00'),
    },
    { id: 203, client_id: 3, status: 'запись на сдачу', created_at: at('2026-12-10', '10:00') },
  ],
  complaints: [
    {
      id: 301,
      client_id: 1,
      source: 'оценка',
      rating_id: 1,
      text: 'Вибрация',
      created_at: at('2026-12-27', '18:14'),
      is_viewed: false,
    },
    {
      id: 302,
      client_id: 2,
      source: 'сайт',
      text: 'Долго ждала',
      created_at: at('2026-12-28', '12:40'),
      is_viewed: null,
    },
    {
      id: 303,
      client_id: 3,
      source: 'сайт',
      text: 'Шумно',
      created_at: at('2026-12-01', '12:40'),
      is_viewed: true,
    },
    {
      id: 304,
      client_id: null,
      phone: '+375291111111',
      source: 'сайт',
      text: 'Без клиента',
      created_at: at(TODAY, '09:00'),
    },
  ],
  messages: [
    {
      id: 401,
      client_id: 1,
      channel: 'Telegram',
      message_type: 'reminder',
      delivery_status: 'delivered',
      text: 'Ждём вас в 14:30',
      sent_at: at('2026-12-19', '11:30'),
    },
  ],
  history: [
    {
      id: 501,
      client_id: 1,
      event_type: 'visit',
      event_at: at('2026-12-27', '16:05'),
      tire_card_id: 101,
    },
    {
      id: 502,
      client_id: 1,
      event_type: 'note',
      summary: 'Любит кофе',
      event_at: at('2026-12-02', '10:00'),
    },
  ],
  staff: [
    { id: 7, first_name: 'Иван', last_name: 'Петров' },
    { id: 9, first_name: 'Егор', last_name: null },
  ],
  ratings: [{ id: 1, rating: 2 }],
  posts: [{ id: 5, number: 2 }],
});

const data = buildKlienty(SAMPLE, TODAY);
const get = (id: number) => data.clients.find((c) => c.id === id)!;
const ids = (list: { id: number }[]) => list.map((c) => c.id).sort();

describe('klienty: KPI и фильтры', () => {
  it('считает три KPI', () => {
    const k = buildKlientyKpi(data.clients);
    assert.equal(k.total, 4);
    assert.equal(k.blocked, 1);
    assert.equal(k.newComplaints, 2);
    assert.deepEqual(k.counts, { all: 4, blocked: 1, storage: 1, complaints: 3 });
    assert.equal(data.orphanComplaints, 1);
  });

  it('применяет все четыре фильтра', () => {
    assert.deepEqual(ids(filterClients(data.clients, 'all', '')), [1, 2, 3, 4]);
    assert.deepEqual(ids(filterClients(data.clients, 'blocked', '')), [1]);
    assert.deepEqual(ids(filterClients(data.clients, 'storage', '')), [1]);
    assert.deepEqual(ids(filterClients(data.clients, 'complaints', '')), [1, 2, 3]);
    assert.deepEqual(ids(filterClients(data.clients, 'complaints', 'елена')), [2]);
  });

  it('ищет по имени, телефону, авто и номеру', () => {
    const find = (q: string) => ids(filterClients(data.clients, 'all', q));
    assert.deepEqual(find('ковалев'), [1]);
    assert.deepEqual(find('САВИЦКАЯ'), [2]);
    assert.deepEqual(find('514-88'), [1]);
    assert.deepEqual(find('+375 33 612'), [2]);
    assert.deepEqual(find('8029309'), [3]);
    assert.deepEqual(find('monjaro'), [1]);
    assert.deepEqual(find('mazda cx-5 r18'), [2]);
    assert.deepEqual(find('1234ab7'), [1]);
    assert.deepEqual(find('zzz'), []);
  });

  it('определяет активное хранение', () => {
    assert.equal(isActiveStorage({ status: 'шины приняты' }), true);
    assert.equal(isActiveStorage({ status: 'закрыта' }), false);
    assert.equal(isActiveStorage({ status: 'запись на сдачу' }), false);
    assert.equal(get(1).storage[0].state, 'active');
    assert.equal(get(1).storage[0].paidUntil, '15 апр 2027');
    assert.equal(get(2).storage[0].state, 'released');
    assert.equal(get(3).storage[0].state, 'booked');
  });
});

describe('klienty: карточка клиента', () => {
  it('собирает шапку, визиты, неявки и жалобы', () => {
    const c = get(1);
    assert.equal(c.phone, '+375 29 514-88-21');
    assert.equal(c.tel, 'tel:+375295148821');
    assert.equal(c.created, '14 мар 2025');
    assert.equal(c.visits, 1);
    assert.equal(c.noShows.length, 2);
    assert.equal(c.noShows[0].reason, 'Не приехал (пост 2)');
    assert.equal(blockTitle(c), 'Онлайн-запись ограничена (2 неявки)');
    assert.equal(c.complaints[0].source, 'Оценка 2★');
    assert.equal(rowStatus(c).label, 'Ограничение');
    assert.equal(rowStatus(get(2)).label, 'Новая жалоба');
    assert.equal(get(2).visits, 1);
  });

  it('привязывает карточку по телефону и берёт имя из неё', () => {
    const c = get(4);
    assert.equal(c.name, 'Ольга Мороз');
    assert.equal(c.visits, 1);
    assert.equal(c.phone, '+375 44 771-22-03');
    assert.equal(c.tel, 'tel:+375447712203');
  });

  it('строит историю без дублей', () => {
    const c = get(1);
    assert.equal(c.events[0].key, 'cp301');
    assert.ok(!c.events.some((e) => e.key === 'hi501'));
    assert.ok(!c.events.some((e) => e.key === 'tc102' || e.key === 'tc103'));
    assert.equal(c.events.find((e) => e.key === 'hi502')?.sub, 'Любит кофе');
    const visit = c.events.find((e) => e.key === 'tc101')!;
    assert.equal(visit.title, 'Шиномонтаж · Geely Monjaro R19');
    assert.equal(visit.sub, '95\u00a0BYN · Безнал · закрыл Иван Петров');
    assert.equal(c.events.find((e) => e.key === 'ms401')?.title, 'Telegram · Напоминание о записи');
    assert.equal(filterEvents(c.events, 'noshows').length, 2);
    assert.equal(filterEvents(c.events, 'msgs').length, 2);
    assert.equal(filterEvents(c.events, 'visits').length, 2);
    assert.equal(filterEvents(c.events, 'all').length, c.events.length);
  });

  it('показывает, кто снял ограничение', () => {
    const c = get(3);
    assert.deepEqual(c.lifted, { by: 'Егор', at: '26 дек, 11:00' });
    assert.equal(c.events[0].title, 'Снято ограничение онлайн-записи');
  });

  it('форматирует даты и склонения', () => {
    assert.equal(formatDay('2026-05-01'), '01 мая 2026');
    assert.equal(formatMoment(at('2025-01-02', '10:00'), TODAY), '02 янв 2025');
    assert.equal(visitsLabel(1), '1 визит');
    assert.equal(visitsLabel(3), '3 визита');
    assert.equal(visitsLabel(11), '11 визитов');
  });
});

describe('klienty: диплинк и пустое состояние', () => {
  it('разбирает ?id= и выбирает клиента', () => {
    assert.equal(parseClientId('318'), 318);
    assert.equal(parseClientId(['2', '3']), 2);
    assert.equal(parseClientId('abc'), null);
    assert.equal(parseClientId('0'), null);
    assert.equal(parseClientId(undefined), null);
    assert.equal(clientQuery(2), '?id=2');
    assert.equal(clientQuery(null), '');
    assert.deepEqual(initialSelection(data.clients, 3), { id: 3, drill: true, missing: false });
    const none = initialSelection(data.clients, null);
    assert.equal(none.id, data.clients[0].id);
    assert.equal(none.drill, false);
    assert.equal(initialSelection(data.clients, 999).missing, true);
    const blocked = filterClients(data.clients, 'blocked', '');
    assert.equal(pickClient(data.clients, blocked, 2)?.id, 1);
    assert.equal(pickClient(data.clients, blocked, 2, true)?.id, 2);
    assert.equal(pickClient(data.clients, [], 2), null);
  });

  it('честно показывает пустую базу', () => {
    const d = buildKlienty(emptyKlientyRows(), TODAY);
    assert.deepEqual(d.clients, []);
    assert.equal(buildKlientyKpi(d.clients).total, 0);
    assert.equal(klientyEmptyState(d, 0), 'empty');
    assert.equal(EMPTY_TITLE, 'Клиентов пока нет');
    assert.equal(klientyEmptyState(data, 0), 'notFound');
    assert.equal(klientyEmptyState(data, 2), 'none');
    assert.equal(klientyEmptyState({ ...d, failed: ['clients'] }, 0), 'error');
    assert.equal(initialSelection([], null).id, null);
  });
});

describe('klienty: проверки мутаций', () => {
  it('требует подтверждения снятия ограничения', () => {
    assert.equal(validateLift({ clientId: 1, confirmed: false }).ok, false);
    assert.equal(validateLift({ clientId: -1, confirmed: true }).ok, false);
    assert.deepEqual(validateLift({ clientId: 1, confirmed: true }), { ok: true, value: 1 });
    assert.deepEqual(liftPayload(9, NOW), {
      online_booking_blocked: false,
      block_lifted_by: 9,
      block_lifted_at: '2026-12-29T12:00:00.000Z',
    });
    const c = get(1);
    assert.equal(canLift('idle', c), false);
    assert.equal(canLift(nextLiftStep('ask'), c), true);
    assert.equal(canLift(nextLiftStep('cancel'), c), false);
    assert.equal(canLift('confirm', get(2)), false);
    const after = applyLift(c, 'Егор', NOW.toISOString(), TODAY);
    assert.equal(after.blocked, false);
    assert.deepEqual(after.lifted, { by: 'Егор', at: '29 дек, 15:00' });
    assert.equal(after.events[0].key, 'lift');
  });

  it('проверяет отметку жалобы', () => {
    assert.equal(validateComplaintId(0).ok, false);
    assert.equal(validateComplaintId('301').ok, false);
    assert.equal(validateComplaintId(1.5).ok, false);
    assert.deepEqual(validateComplaintId(301), { ok: true, value: 301 });
    assert.equal(applyViewed(get(1), 301).complaints[0].viewed, true);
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
    handler(decodeURIComponent(String(input)).split('/rest/v1/')[1], init)) as typeof fetch;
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

describe('klienty: Supabase', () => {
  it('читает все таблицы и переживает сбой одной', async () => {
    const tables = new Set<string>();
    await withDb(
      (url, init) => {
        assert.equal(init.method, 'GET');
        const t = url.split('?')[0];
        tables.add(t);
        if (t === 'employees') assert.ok(url.includes('select=id,first_name,last_name,role'));
        if (t === 'clients') return json(SAMPLE.clients);
        if (t === 'employees') return json(SAMPLE.staff);
        if (t === 'client_messages') return json({}, 500);
        return json([]);
      },
      async () => {
        const d = await loadKlientyData(NOW);
        assert.equal(d.clients.length, 4);
        assert.deepEqual(d.failed, ['client_messages']);
        assert.equal(d.clients.find((c) => c.id === 3)?.lifted?.by, 'Егор');
      },
    );
    for (const t of [
      'clients',
      'client_cars',
      'client_no_shows',
      'client_history',
      'client_messages',
      'complaints',
      'tire_cards',
      'storage_cards',
      'employees',
    ])
      assert.ok(tables.has(t), t);
  });

  it('снимает ограничение только после подтверждения', async () => {
    const writes: Array<{ url: string; body: unknown }> = [];
    await withDb(
      (url, init) => {
        if (init.method === 'PATCH') {
          writes.push({ url, body: JSON.parse(String(init.body)) });
          return json([{ id: 1 }]);
        }
        return json([]);
      },
      async () => {
        assert.equal((await liftClientBlock({ clientId: 1, confirmed: false }, 9, NOW)).ok, false);
        assert.equal((await liftClientBlock({ clientId: 1, confirmed: true }, 0, NOW)).ok, false);
        assert.equal(writes.length, 0);
        const r = await liftClientBlock({ clientId: 1, confirmed: true }, 9, NOW);
        assert.deepEqual(r, { ok: true, id: 1, at: NOW.toISOString() });
      },
    );
    assert.equal(writes.length, 1);
    assert.ok(writes[0].url.startsWith('clients?id=eq.1&online_booking_blocked=eq.true'));
    assert.deepEqual(writes[0].body, liftPayload(9, NOW));
  });

  it('сообщает, если ограничение уже снято', async () => {
    await withDb(
      (_url, init) => (init.method === 'PATCH' ? json([]) : json([{ id: 1 }])),
      async () => {
        const r = await liftClientBlock({ clientId: 1, confirmed: true }, 9, NOW);
        assert.deepEqual(r, { ok: false, error: 'Ограничение уже снято. Обновите страницу.' });
      },
    );
  });

  it('отмечает жалобу просмотренной', async () => {
    const writes: Array<{ url: string; body: unknown }> = [];
    await withDb(
      (url, init) => {
        writes.push({ url, body: JSON.parse(String(init.body)) });
        return json(url.includes('id=eq.301') ? [{ id: 301 }] : []);
      },
      async () => {
        assert.equal((await markComplaintViewed(-5, 9, NOW)).ok, false);
        assert.equal(writes.length, 0);
        assert.equal((await markComplaintViewed(301, 9, NOW)).ok, true);
        assert.deepEqual(await markComplaintViewed(999, 9, NOW), {
          ok: false,
          error: 'Жалоба не найдена.',
        });
      },
    );
    assert.ok(writes[0].url.startsWith('complaints?id=eq.301'));
    assert.deepEqual(writes[0].body, { is_viewed: true });
  });
});
