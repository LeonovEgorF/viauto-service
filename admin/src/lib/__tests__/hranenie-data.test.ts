import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  OPTIONAL_COLUMNS,
  addMonths,
  buildHranenieData,
  buildKpi,
  byn,
  canRelease,
  complementMixed,
  computeStatus,
  createStorageSet,
  decodePhoto,
  detectColumns,
  emptyHranenieRows,
  extendPaidUntil,
  filterCounts,
  filterSets,
  fitPayload,
  formatRuDate,
  halfSplit,
  inferTerm,
  loadHranenieData,
  nextReleaseStep,
  parseRadius,
  parseRuDate,
  readRenewals,
  releaseStorageSet,
  renewalPaymentRows,
  renewStorageSet,
  setsCount,
  statusView,
  storagePrice,
  suggestCell,
  toStorageSet,
  untilShort,
  updateStorageDetails,
  validateDetails,
  validateIntake,
  validatePayment,
  validateRelease,
  validateRenewal,
  type HranenieRow,
  type IntakeInput,
  type StorageSet,
} from '../hranenie-data';
import { buildClosedCards, buildStorageSummary } from '../today-monitor';
import { loadKassaRows } from '../kassa-data';

const TODAY = '2026-12-29';
const NOW = new Date(TODAY + 'T12:00:00+03:00');

function row(id: number, p: Partial<HranenieRow> = {}): HranenieRow {
  return {
    id,
    contact_name: 'Сергей Ковалёв',
    contact_phone: '+375 (29) 614-22-18',
    tire_size: 'R20',
    status: 'шины приняты',
    payment_marked: true,
    payment_method: 'безнал',
    payment_amount: 110,
    paid_cash: 0,
    paid_terminal: 110,
    payment_brigade_shift_id: 5,
    created_at: '2026-06-17T10:00:00+03:00',
    closed_at: null,
    cell: 'A-07',
    car_model: 'Audi Q7',
    car_plate: '4821 HM-7',
    season: 'winter',
    with_rims: true,
    qty: 4,
    term_months: 6,
    paid_until: '2027-04-14',
    photos: [],
    renewals: [],
    renewed_at: null,
    notes: null,
    ...p,
  };
}
const set = (id: number, p: Partial<HranenieRow> = {}) =>
  toStorageSet(row(id, p), TODAY) as StorageSet;

const intake = (p: Partial<IntakeInput> = {}): IntakeInput => ({
  cell: 'c-11',
  plate: '7742 kp-7',
  client: 'Дмитрий Орлов',
  phone: '+375 29 111-22-33',
  car: 'Kia Sportage',
  radius: 18,
  qty: '4',
  season: 'winter',
  withRims: true,
  paidUntil: '29.06.2027',
  amount: '90',
  method: 'card',
  ...p,
});

describe('hranenie: даты и статусы', () => {
  it('computes statuses on thresholds', () => {
    assert.equal(computeStatus(false, '2026-12-28', TODAY), 'overdue');
    assert.equal(computeStatus(false, TODAY, TODAY), 'expiring');
    assert.equal(computeStatus(false, '2027-01-12', TODAY), 'expiring');
    assert.equal(computeStatus(false, '2027-01-13', TODAY), 'stored');
    assert.equal(computeStatus(false, null, TODAY), 'stored');
    assert.equal(computeStatus(true, '2026-01-01', TODAY), 'released');
  });

  it('describes statuses', () => {
    assert.equal(statusView(set(1, { paid_until: '2026-12-17' })).text, 'Просрочено 12 дн.');
    assert.equal(statusView(set(1, { paid_until: '2027-01-05' })).text, 'Истекает через 7 дн.');
    assert.equal(statusView(set(1, { paid_until: TODAY })).text, 'Истекает сегодня');
    assert.equal(statusView(set(1)).text, 'На хранении');
    assert.equal(statusView(set(1, { paid_until: null })).text, 'Срок не указан');
    const rel = set(2, { status: 'закрыта', closed_at: '2026-12-26T10:00:00+03:00' });
    assert.equal(statusView(rel).text, 'Выдано 26 дек');
    assert.equal(untilShort(rel), 'выдан 26 дек');
    assert.equal(untilShort(set(1)), 'до 14 апр');
  });

  it('marks a booking for today', () => {
    const b = {
      id: 9,
      status: 'открыта',
      slot_at: TODAY + 'T15:00:00+03:00',
      client_phone: '375296142218',
    };
    const s = toStorageSet(row(1), TODAY, [b])!;
    assert.equal(s.bookedAt, '15:00');
    assert.equal(statusView(s).text, 'Записан сегодня 15:00');
    assert.equal(toStorageSet(row(1), TODAY, [{ ...b, cancelled_at: TODAY }])!.bookedAt, null);
  });

  it('skips pending drop-offs', () => {
    assert.equal(toStorageSet(row(1, { status: 'запись на сдачу' }), TODAY), null);
  });

  it('parses and formats dates', () => {
    assert.equal(parseRuDate('29.06.2027'), '2027-06-29');
    assert.equal(parseRuDate('31.02.2027'), null);
    assert.equal(formatRuDate('2027-06-29'), '29.06.2027');
    assert.equal(addMonths('2026-08-31', 6), '2027-02-28');
    assert.equal(parseRadius('225/45 R18'), 18);
    assert.equal(parseRadius('17'), 17);
    assert.equal(parseRadius('R30'), null);
  });

  it('pluralizes and formats money', () => {
    assert.equal(setsCount(1), '1 комплект');
    assert.equal(setsCount(3), '3 комплекта');
    assert.equal(setsCount(6), '6 комплектов');
    assert.equal(byn(90), '90\u00a0BYN');
  });
});

describe('hranenie: KPI, поиск, фильтры', () => {
  const sets = [
    set(1, { paid_until: '2026-12-17' }),
    set(2, {
      cell: 'B-09',
      car_model: 'BMW X5',
      car_plate: '3310 IK-7',
      contact_name: 'Андрей Мельник',
      contact_phone: '+375 (33) 112-84-55',
      paid_until: '2027-01-05',
      payment_method: 'смешанная',
      payment_amount: 100,
      paid_cash: 40,
      paid_terminal: 60,
    }),
    set(3, {
      cell: 'C-03',
      payment_method: 'нал',
      payment_amount: 80,
      payment_brigade_shift_id: null,
    }),
    set(4, { cell: 'D-01', status: 'закрыта', closed_at: '2026-12-20T10:00:00+03:00' }),
  ];

  it('counts only active payments', () => {
    const k = buildKpi(sets);
    assert.deepEqual([k.active, k.released, k.overdue, k.expiring, k.attention], [3, 1, 1, 1, 2]);
    assert.deepEqual(k.racks, ['A', 'B', 'C']);
    assert.equal(k.total, 290);
    assert.equal(k.cash, 120);
    assert.equal(k.card, 170);
    assert.equal(k.outsideKassa, 80);
    assert.equal(buildKpi([]).total, 0);
  });

  it('filters by status', () => {
    assert.deepEqual(filterCounts(sets), { active: 3, overdue: 1, expiring: 1, released: 1 });
    assert.deepEqual(
      filterSets(sets, 'overdue', '').map((s) => s.id),
      [1],
    );
    assert.deepEqual(
      filterSets(sets, 'expiring', '').map((s) => s.id),
      [2],
    );
    assert.deepEqual(
      filterSets(sets, 'released', '').map((s) => s.id),
      [4],
    );
  });

  it('searches by client, phone, plate and cell', () => {
    const ids = (q: string) => filterSets(sets, 'active', q).map((s) => s.id);
    assert.deepEqual(ids('мельник'), [2]);
    assert.deepEqual(ids('ковалев'), [1, 3]);
    assert.deepEqual(ids('3310ik7'), [2]);
    assert.deepEqual(ids('b09'), [2]);
    assert.deepEqual(ids('1128455'), [2]);
    assert.deepEqual(ids('нет такого'), []);
  });

  it('sorts urgent first and suggests a free cell', () => {
    const d = buildHranenieData(
      emptyHranenieRows({
        cards: [row(3), row(1, { paid_until: '2026-12-01' }), row(2, { paid_until: '2027-01-02' })],
      }),
      TODAY,
    );
    assert.deepEqual(
      d.sets.map((s) => s.id),
      [1, 2, 3],
    );
    assert.equal(suggestCell([set(1, { cell: 'A-01' })]), 'A-02');
  });
});

describe('hranenie: оплата и продление', () => {
  it('prices by radius, rims, term and qty', () => {
    assert.equal(storagePrice(18, false, 6), 70);
    assert.equal(storagePrice(20, true, 6), 90);
    assert.equal(storagePrice(20, true, 12), 160);
    assert.equal(storagePrice(20, true, 3), 50);
    assert.equal(storagePrice(18, false, 6, 2), 35);
    assert.equal(storagePrice(18, false, 6, 4, 140), 140);
    assert.equal(inferTerm(TODAY, '2027-06-29'), 6);
    assert.equal(inferTerm(TODAY, '2027-12-29'), 12);
  });

  it('complements mixed payment', () => {
    assert.deepEqual(halfSplit(91), { cash: 45, card: 46 });
    assert.deepEqual(complementMixed(90, 'cash', 30), { cash: 30, card: 60 });
    assert.deepEqual(complementMixed(90, 'card', 25.5), { cash: 64.5, card: 25.5 });
    assert.deepEqual(complementMixed(90, 'cash', 500), { cash: 90, card: 0 });
  });

  it('validates payments', () => {
    assert.deepEqual(validatePayment({ amount: '90', method: 'cash' }), {
      ok: true,
      value: { amount: 90, method: 'cash', cash: 90, card: 0 },
    });
    assert.equal(validatePayment({ amount: 90, method: 'mixed', cash: 40, card: 50 }).ok, true);
    assert.equal(validatePayment({ amount: 90, method: 'mixed', cash: 40, card: 40 }).ok, false);
    assert.equal(validatePayment({ amount: 90, method: 'mixed', cash: 90, card: 0 }).ok, false);
    assert.equal(validatePayment({ amount: 0, method: 'card' }).ok, false);
    assert.equal(validatePayment({ amount: 'abc', method: 'card' }).ok, false);
  });

  it('extends from paid until or from today', () => {
    assert.equal(extendPaidUntil('2027-01-05', TODAY, 6), '2027-07-05');
    assert.equal(extendPaidUntil('2026-12-17', TODAY, 3), '2027-03-29');
    assert.equal(extendPaidUntil(null, TODAY, 12), '2027-12-29');
    assert.equal(
      validateRenewal({ id: 1, months: 5 as 6, expectedUntil: null, amount: 10, method: 'cash' })
        .ok,
      false,
    );
  });

  it('feeds renewals to kassa without double counting sets', () => {
    const r = row(1, {
      renewals: [
        {
          at: TODAY + 'T11:00:00+03:00',
          months: 6,
          from: null,
          until: '2027-10-14',
          amount: 90,
          method: 'смешанная',
          cash: 40,
          card: 50,
          shift_id: 8,
          by: 1,
        },
        { bad: true },
      ],
    });
    assert.equal(readRenewals(r.renewals).length, 1);
    const s = toStorageSet(r, TODAY)!;
    assert.equal(s.payments.length, 2);
    assert.equal(s.lastPayment?.amount, 90);
    const extra = renewalPaymentRows([r]);
    const closed = buildClosedCards([], [r, ...extra]);
    assert.equal(closed.length, 2);
    const ren = closed.find((c) => c.shiftId === 8)!;
    assert.deepEqual([ren.cash, ren.card, ren.date], [40, 50, TODAY]);
    assert.equal(buildStorageSummary(TODAY, [r, ...extra]).storedCount, 1);
  });
});

describe('hranenie: формы и выдача', () => {
  it('validates intake', () => {
    const ok = validateIntake(intake(), TODAY);
    assert.ok(ok.ok);
    assert.equal(ok.value.cell, 'C-11');
    assert.equal(ok.value.plate, '7742 KP-7');
    assert.equal(ok.value.phone, '+375 (29) 111-22-33');
    assert.equal(ok.value.term, 6);
    for (const bad of [
      { cell: '' },
      { client: ' ' },
      { phone: '123' },
      { car: '' },
      { radius: 12 },
      { qty: 0 },
      { paidUntil: '01.12.2026' },
      { paidUntil: 'вчера' },
      { amount: '' },
      { photos: ['a', 'b', 'c'] },
    ])
      assert.equal(validateIntake(intake(bad), TODAY).ok, false, JSON.stringify(bad));
  });

  it('guards two-step release', () => {
    const s = set(1);
    assert.equal(canRelease('idle', s), false);
    const step = nextReleaseStep('idle', 'ask');
    assert.equal(canRelease(step, s), true);
    assert.equal(canRelease(nextReleaseStep(step, 'cancel'), s), false);
    assert.equal(canRelease('confirm', set(2, { status: 'закрыта' })), false);
    assert.equal(validateRelease({ id: 1, confirmed: false }).ok, false);
    assert.equal(validateRelease({ id: 1, confirmed: true }).ok, true);
  });

  it('validates details and photos', () => {
    assert.equal(validateDetails({ id: 1 }).ok, false);
    assert.deepEqual(validateDetails({ id: 1, notes: ' ' }), {
      ok: true,
      value: { id: 1, notes: null },
    });
    assert.equal(decodePhoto('data:image/jpeg;base64,AAAA'), null);
    assert.equal(decodePhoto(JPEG)?.ext, 'jpg');
  });
});

const JPEG =
  'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]).toString('base64');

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

type Write = { method: string; url: string; body: Record<string, unknown> };

function legacy(r: HranenieRow): HranenieRow {
  const out = { ...r } as Record<string, unknown>;
  for (const c of OPTIONAL_COLUMNS) delete out[c];
  return out as unknown as HranenieRow;
}

function db(
  cards: HranenieRow[],
  writes: Write[],
  opts: { cols?: readonly string[]; shift?: number | null } = {},
) {
  const cols = opts.cols ?? OPTIONAL_COLUMNS;
  const shift = opts.shift === undefined ? 7 : opts.shift;
  return (url: string, init: RequestInit): Response => {
    const method = init.method ?? 'GET';
    if (url.includes('/storage/v1/')) {
      writes.push({ method, url, body: {} });
      return Response.json(
        url.includes('/sign/')
          ? [
              {
                path: 'intake/a.jpg',
                signedURL: '/object/sign/storage-photos/intake/a.jpg?token=t',
              },
            ]
          : {},
      );
    }
    if (method !== 'GET') {
      writes.push({ method, url, body: JSON.parse(String(init.body)) });
      return Response.json([{ id: 42 }]);
    }
    if (url.includes('/storage_cards?')) {
      const select = url.match(/select=([^&]+)/)?.[1] ?? '';
      const missing = select
        .split(',')
        .find((c) => (OPTIONAL_COLUMNS as readonly string[]).includes(c) && !cols.includes(c));
      if (missing || (url.includes('renewed_at=') && !cols.includes('renewed_at')))
        return new Response(
          '{"message":"column storage_cards.' + (missing ?? 'renewed_at') + ' does not exist"}',
          { status: 400 },
        );
      const id = url.match(/[?&]id=eq\.(\d+)/)?.[1];
      return Response.json(id ? cards.filter((c) => c.id === Number(id)) : cards);
    }
    if (url.includes('/brigade_shifts?')) return Response.json(shift ? [{ id: shift }] : []);
    return Response.json([]);
  };
}

describe('hranenie: Supabase', () => {
  it('handles empty and failing database', async () => {
    await withDb(db([], []), async () => {
      const d = await loadHranenieData(NOW);
      assert.deepEqual(d.sets, []);
      assert.equal(d.failed, false);
      assert.equal(d.caps.intake, true);
      assert.equal(d.hasOpenShift, true);
    });
    await withDb(
      () => new Response('no', { status: 404 }),
      async () => {
        const d = await loadHranenieData(NOW);
        assert.deepEqual(d.sets, []);
        assert.equal(d.failed, true);
      },
    );
    const d = await loadHranenieData(NOW);
    assert.equal(d.dbConnected, false);
  });

  it('reads a legacy schema and refuses lossy writes', async () => {
    const writes: Write[] = [];
    await withDb(db([legacy(row(1))], writes, { cols: [] }), async () => {
      const d = await loadHranenieData(NOW);
      assert.equal(d.sets.length, 1);
      assert.equal(d.sets[0].paidUntil, null);
      assert.equal(d.caps.intake, false);
      assert.equal(d.caps.renew, false);
      assert.equal((await createStorageSet(intake(), 1, NOW)).ok, false);
      assert.equal(
        (
          await renewStorageSet(
            { id: 1, months: 6, expectedUntil: null, amount: 90, method: 'cash' },
            1,
            NOW,
          )
        ).ok,
        false,
      );
      assert.equal((await updateStorageDetails({ id: 1, notes: 'x' }, 1)).ok, false);
      assert.equal(writes.length, 0);
      assert.equal((await releaseStorageSet({ id: 1, confirmed: true }, 1, NOW)).ok, true);
    });
    assert.equal(writes[0].body.status, 'закрыта');
    assert.equal(writes[0].body.closed_by, 1);
  });

  it('detects a partial schema', async () => {
    await withDb(db([], [], { cols: ['cell', 'paid_until'] }), async () => {
      assert.deepEqual(await detectColumns(), ['cell', 'paid_until']);
    });
    assert.deepEqual(fitPayload({ status: 'x', cell: 'A', notes: 'n' }, ['cell']), {
      status: 'x',
      cell: 'A',
    });
  });

  it('creates a set with photo and shift payment', async () => {
    const writes: Write[] = [];
    await withDb(db([row(1)], writes), async () => {
      const r = await createStorageSet(
        intake({ method: 'mixed', cash: 40, card: 50, photos: [JPEG] }),
        3,
        NOW,
      );
      assert.deepEqual(r, { ok: true, id: 42, inKassa: true, paidUntil: '2027-06-29' });
      assert.equal((await createStorageSet(intake({ cell: 'a-07' }), 3, NOW)).ok, false);
    });
    const ins = writes.find((w) => w.url.includes('/storage_cards'))!.body;
    assert.equal(ins.status, 'шины приняты');
    assert.equal(ins.payment_method, 'смешанная');
    assert.equal(ins.paid_cash, 40);
    assert.equal(ins.paid_terminal, 50);
    assert.equal(ins.payment_brigade_shift_id, 7);
    assert.equal(ins.tire_size, 'R18');
    assert.equal((ins.photos as unknown[]).length, 1);
  });

  it('renews atomically and keeps the first payment', async () => {
    const writes: Write[] = [];
    await withDb(db([row(1)], writes), async () => {
      const base = { id: 1, months: 6 as const, amount: 90, method: 'cash' as const };
      assert.equal(
        (await renewStorageSet({ ...base, expectedUntil: '2027-01-01' }, 3, NOW)).ok,
        false,
      );
      const r = await renewStorageSet({ ...base, expectedUntil: '2027-04-14' }, 3, NOW);
      assert.equal(r.ok && r.paidUntil, '2027-10-14');
    });
    assert.equal(writes.length, 1);
    assert.match(writes[0].url, /paid_until=eq\.2027-04-14/);
    assert.equal(writes[0].body.payment_amount, undefined);
    assert.equal((writes[0].body.renewals as Array<{ shift_id: number }>)[0].shift_id, 7);
  });

  it('refuses unconfirmed or repeated release and updates details', async () => {
    const writes: Write[] = [];
    await withDb(db([row(1), row(2, { status: 'закрыта' })], writes, { shift: null }), async () => {
      assert.equal((await releaseStorageSet({ id: 1, confirmed: false }, 1, NOW)).ok, false);
      assert.equal((await releaseStorageSet({ id: 2, confirmed: true }, 1, NOW)).ok, false);
      assert.equal((await releaseStorageSet({ id: 1, confirmed: true }, 0, NOW)).ok, false);
      assert.equal(writes.length, 0);
      assert.equal(
        (await updateStorageDetails({ id: 1, cell: 'b-02', notes: 'скол' }, 1)).ok,
        true,
      );
    });
    assert.deepEqual(writes[0].body, { cell: 'B-02', notes: 'скол' });
  });

  it('signs stored photos', async () => {
    await withDb(
      db([row(1, { photos: [{ path: 'intake/a.jpg', label: 'Протектор' }] })], []),
      async () => {
        const d = await loadHranenieData(NOW);
        assert.match(d.sets[0].photos[0].url ?? '', /storage\/v1\/object\/sign/);
      },
    );
  });

  it('adds renewals to kassa and tolerates missing column', async () => {
    const r = row(1, {
      renewals: [
        {
          at: TODAY + 'T10:00:00+03:00',
          months: 6,
          amount: 50,
          method: 'нал',
          cash: 50,
          card: 0,
          shift_id: 5,
        },
      ],
    });
    const kassa = (cols: readonly string[]) => (url: string) => {
      if (url.includes('/brigade_shifts?'))
        return Response.json([{ id: 5, work_date: '2026-12-28', status: 'закрыта' }]);
      if (url.includes('renewed_at='))
        return cols.includes('renewed_at')
          ? Response.json([r])
          : new Response('column storage_cards.renewed_at does not exist', { status: 400 });
      if (url.includes('/storage_cards?')) return Response.json([r]);
      return Response.json([]);
    };
    await withDb(kassa(OPTIONAL_COLUMNS), async () => {
      assert.equal((await loadKassaRows(TODAY)).storageCards.length, 2);
    });
    await withDb(kassa([]), async () => {
      const rows = await loadKassaRows(TODAY);
      assert.equal(rows.storageCards.length, 1);
      assert.deepEqual(rows.failed, []);
    });
  });
});
