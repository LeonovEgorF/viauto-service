import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  KASSA_CSV_HEADER,
  buildKassaCsv,
  buildKassaData,
  buildKassaShifts,
  buildKassaSummary,
  cardsCaption,
  describeCards,
  emptyKassaRows,
  filterMismatched,
  formatAmount,
  formatAmountFull,
  formatByn,
  formatDayLabel,
  inKassaPeriod,
  kassaCsvName,
  loadKassaData,
  loadKassaRows,
  loadWindowStart,
  parseAmount,
  periodRange,
  reconcile,
  saveShiftFact,
  shiftsForPeriod,
  statusText,
  summaryParts,
  validateFact,
  type KassaCashRow,
  type KassaRows,
  type KassaShiftRow,
} from '../kassa-data';
import type { StorageCardRow, TireCardRow } from '../today-monitor';

const TODAY = '2026-12-29';
const at = (d: string, hm: string) => d + 'T' + hm + ':00+03:00';
const plain = (s: string) => s.replace(/\u00a0/g, ' ');

function shift(id: number, date: string, p: Partial<KassaShiftRow> = {}): KassaShiftRow {
  return {
    id,
    work_date: date,
    status: 'закрыта',
    brigade_id: 1,
    started_at: at(date, '09:00'),
    closed_at: at(date, '21:12'),
    planned_start_time: '09:00',
    planned_end_time: '21:00',
    ...p,
  };
}

function tire(
  id: number,
  shiftId: number,
  date: string,
  p: Partial<TireCardRow> = {},
): TireCardRow {
  return {
    id,
    source: 'сайт',
    status: 'закрыта',
    close_result: 'оплата',
    car_type: 'кроссовер',
    car_radius: '18',
    car_brand: 'Skoda Kodiaq',
    total_amount: 100,
    payment_method: 'нал',
    closed_at: at(date, '18:00'),
    brigade_shift_id: shiftId,
    ...p,
  };
}

function cash(
  id: number,
  shiftId: number,
  c: number,
  k: number,
  p: Partial<KassaCashRow> = {},
): KassaCashRow {
  return { id, brigade_shift_id: shiftId, cash_amount: c, card_amount: k, entered_by: 7, ...p };
}

function fixture(): KassaRows {
  const rows = emptyKassaRows();
  rows.brigades = [{ id: 1, name: 'Бригада 1' }];
  rows.employees = [{ id: 7, first_name: 'Иван', last_name: 'Петров' }];
  const days: Array<[number, string]> = [
    [4, '2026-12-27'],
    [3, '2026-12-26'],
    [2, '2026-12-25'],
    [1, '2026-12-24'],
    [0, '2026-12-05'],
  ];
  for (const [raw, d] of days) {
    const id = raw + 10;
    rows.shifts.push(shift(id, d));
    rows.tireCards.push(
      tire(id * 10, id, d, { total_amount: 400, payment_method: 'нал' }),
      tire(id * 10 + 1, id, d, {
        total_amount: 600,
        payment_method: 'карта',
        closed_at: at(d, '20:15'),
      }),
    );
  }
  rows.cash = [
    cash(1, 14, 385, 600, {
      comment: 'Перепроверим; утром',
      entered_at: at('2026-12-27', '21:12'),
    }),
    cash(2, 13, 400, 600),
    cash(3, 12, 350, 650),
    cash(4, 10, 400, 600),
  ];
  return rows;
}

describe('kassa: статусы сверки', () => {
  it('ok when cash, card and total match', () => {
    const r = reconcile({ cash: 100, card: 200 }, { cash: 100, card: 200 });
    assert.equal(r.status, 'ok');
    assert.deepEqual(r.diff, { cash: 0, card: 0, total: 0 });
    assert.equal(statusText(r), 'Сошлось');
  });

  it('diff when total differs, with signed text', () => {
    const minus = reconcile({ cash: 480, card: 960 }, { cash: 465, card: 960 });
    assert.equal(minus.status, 'diff');
    assert.equal(minus.diff?.total, -15);
    assert.equal(plain(statusText(minus)), '-15 BYN');
    const plus = reconcile({ cash: 100, card: 0 }, { cash: 110, card: 0 });
    assert.equal(plain(statusText(plus)), '+10 BYN');
  });

  it('mixup when channels shifted but total matches', () => {
    const r = reconcile({ cash: 640, card: 1100 }, { cash: 590, card: 1150 });
    assert.equal(r.status, 'mixup');
    assert.deepEqual(r.diff, { cash: -50, card: 50, total: 0 });
    assert.equal(statusText(r), 'Пересорт');
  });

  it('pending without fact', () => {
    const r = reconcile({ cash: 10, card: 20 }, null);
    assert.equal(r.status, 'pending');
    assert.equal(r.fact, null);
    assert.equal(r.diff, null);
    assert.equal(statusText(r), 'Ожидает факт');
  });

  it('is not fooled by floating point', () => {
    assert.equal(reconcile({ cash: 0.1 + 0.2, card: 0 }, { cash: 0.3, card: 0 }).status, 'ok');
  });
});

describe('kassa: сборка смен', () => {
  it('builds shifts newest first with states and details', () => {
    const list = buildKassaShifts(fixture(), TODAY);
    assert.deepEqual(
      list.map((s) => s.status),
      ['diff', 'ok', 'mixup', 'pending', 'ok'],
    );
    const s0 = list[0];
    assert.equal(s0.dayLabel, 'Вс, 27 дек.');
    assert.equal(s0.brigade, 'Бригада 1');
    assert.equal(s0.subtitle, '09:00–21:00 · 2 машины · закрыта в 21:12');
    assert.equal(s0.factAuthor, 'Иван Петров');
    assert.equal(s0.factAt, '21:12');
    assert.equal(s0.cardList[0].time, '20:15');
    assert.equal(s0.cardList[0].title, 'Skoda Kodiaq · Кроссовер R18');
    assert.match(list[3].subtitle, /факт ещё не внесён/);
  });

  it('counts mixed and storage payments, skips cancelled and unpaid', () => {
    const d = '2026-12-28';
    const rows = emptyKassaRows();
    rows.shifts = [shift(1, d, { brigade_id: null }), shift(2, d, { status: 'открыта' })];
    rows.tireCards = [
      tire(1, 1, d, {
        total_amount: 115,
        payment_method: 'смешанная',
        paid_cash: 50,
        paid_terminal: 65,
      }),
      tire(2, 1, d, { close_result: 'Не приехал' }),
      tire(3, 1, d, { close_result: 'отмена' }),
      tire(4, 1, d, { status: 'открыта', close_result: null }),
    ];
    const st = (id: number, p: Partial<StorageCardRow>): StorageCardRow => ({
      id,
      status: 'шины приняты',
      contact_name: 'Пётр',
      payment_marked: true,
      payment_method: 'безнал',
      payment_amount: '80.00',
      payment_brigade_shift_id: 1,
      created_at: at(d, '19:40'),
      ...p,
    });
    rows.storageCards = [st(1, {}), st(2, { payment_marked: false })];
    const list = buildKassaShifts(rows, TODAY);
    assert.equal(list.length, 1);
    assert.equal(list[0].brigade, 'Свободный состав');
    assert.deepEqual(list[0].cards, { cash: 50, card: 145, total: 195 });
    assert.equal(list[0].carsCount, 1);
    assert.equal(list[0].storageCount, 1);
  });

  it('uses the latest fact row for a shift', () => {
    const rows = emptyKassaRows();
    rows.shifts = [shift(1, TODAY)];
    rows.cash = [
      cash(2, 1, 0, 0, { entered_at: at(TODAY, '21:00') }),
      cash(1, 1, 50, 0, { entered_at: at(TODAY, '20:00') }),
    ];
    const [s] = buildKassaShifts(rows, TODAY);
    assert.equal(s.factId, 2);
    assert.equal(s.status, 'ok');
  });

  it('handles empty rows', () => {
    const data = buildKassaData(emptyKassaRows(['tire_cards']), TODAY);
    assert.deepEqual(data.shifts, []);
    assert.deepEqual(data.failed, ['tire_cards']);
  });
});

describe('kassa: KPI', () => {
  it('excludes pending shifts from sums and reports them separately', () => {
    const list = shiftsForPeriod(buildKassaShifts(fixture(), TODAY), '7d', TODAY);
    const sum = buildKassaSummary(list);
    assert.equal(sum.reconciledCount, 3);
    assert.deepEqual(sum.cards, { cash: 1200, card: 1800, total: 3000 });
    assert.deepEqual(sum.fact, { cash: 1135, card: 1850, total: 2985 });
    assert.equal(sum.diff.total, -15);
    assert.equal(sum.diffCount, 1);
    assert.equal(sum.mixupCount, 1);
    assert.equal(sum.pendingCount, 1);
    assert.equal(sum.pendingTotal, 1000);
    assert.deepEqual(summaryParts(sum).map(plain), [
      '1 расхождение',
      '1 пересорт',
      '1 ожидает факт (1 000 BYN)',
    ]);
  });

  it('returns honest zeros for an empty period', () => {
    const sum = buildKassaSummary([]);
    assert.equal(sum.cards.total, 0);
    assert.equal(sum.fact.total, 0);
    assert.equal(sum.diff.total, 0);
    assert.deepEqual(summaryParts(sum), ['Сверок за период нет']);
  });
});

describe('kassa: период и фильтр', () => {
  it('computes 7d, 30d and month ranges', () => {
    assert.deepEqual(periodRange('7d', TODAY), { from: '2026-12-23', to: TODAY });
    assert.deepEqual(periodRange('30d', TODAY), { from: '2026-11-30', to: TODAY });
    assert.deepEqual(periodRange('month', TODAY), { from: '2026-12-01', to: TODAY });
    assert.equal(inKassaPeriod('2026-12-22', '7d', TODAY), false);
    assert.equal(inKassaPeriod('2026-12-23', '7d', TODAY), true);
    assert.equal(inKassaPeriod('2026-12-30', '30d', TODAY), false);
    assert.equal(loadWindowStart('2026-12-31'), '2026-12-01');
    assert.equal(loadWindowStart('2026-12-03'), '2026-11-04');
  });

  it('filters shifts by period', () => {
    const rows = emptyKassaRows();
    rows.shifts = [shift(1, '2026-11-30'), shift(2, '2026-12-01'), shift(3, '2026-12-28')];
    const list = buildKassaShifts(rows, TODAY);
    assert.equal(shiftsForPeriod(list, '7d', TODAY).length, 1);
    assert.equal(shiftsForPeriod(list, 'month', TODAY).length, 2);
    assert.equal(shiftsForPeriod(list, '30d', TODAY).length, 3);
  });

  it('keeps only diff and mixup with the mismatch filter', () => {
    const list = buildKassaShifts(fixture(), TODAY);
    assert.equal(filterMismatched(list, false).length, 5);
    assert.deepEqual(
      filterMismatched(list, true).map((s) => s.status),
      ['diff', 'mixup'],
    );
  });
});

describe('kassa: ввод факта', () => {
  const cards = { cash: 100, card: 200 };

  it('parses amounts and rejects invalid ones', () => {
    assert.equal(parseAmount('1 440,50'), 1440.5);
    assert.equal(parseAmount('0'), 0);
    assert.equal(parseAmount(''), null);
    assert.equal(parseAmount('-5'), null);
    assert.equal(parseAmount('abc'), null);
    assert.equal(parseAmount('1.234'), null);
    assert.equal(parseAmount(-1), null);
    assert.equal(parseAmount(Number.NaN), null);
  });

  it('requires a comment on total discrepancy', () => {
    const bad = validateFact({ cash: '90', card: '200', comment: '  ' }, cards);
    assert.equal(bad.ok, false);
    const good = validateFact({ cash: '90', card: '200', comment: ' сдача ' }, cards);
    assert.ok(good.ok);
    assert.equal(good.comment, 'сдача');
    assert.equal(good.status, 'diff');
  });

  it('allows no comment for ok and mixup', () => {
    assert.equal(validateFact({ cash: 100, card: 200, comment: '' }, cards).ok, true);
    assert.equal(validateFact({ cash: 150, card: 150, comment: '' }, cards).ok, true);
  });

  it('rejects negative and missing numbers', () => {
    assert.equal(validateFact({ cash: '-1', card: 0, comment: 'x' }, cards).ok, false);
    assert.equal(validateFact({ cash: 0, card: '', comment: 'x' }, cards).ok, false);
    assert.equal(validateFact({ cash: 100, card: 200, comment: 'я'.repeat(501) }, cards).ok, false);
  });
});

describe('kassa: форматирование', () => {
  it('omits ,00 for integer amounts', () => {
    assert.equal(plain(formatAmount(1440)), '1 440');
    assert.equal(plain(formatAmount(0)), '0');
    assert.equal(plain(formatAmount(-15, true)), '-15');
    assert.equal(plain(formatAmount(15, true)), '+15');
    assert.equal(plain(formatAmount(80.5)), '80,50');
    assert.equal(plain(formatAmountFull(1440)), '1 440,00');
    assert.equal(formatAmount(5120), '5\u00a0120');
    assert.equal(formatByn(480), '480\u00a0BYN');
  });

  it('builds labels', () => {
    assert.equal(formatDayLabel('2026-12-27'), 'Вс, 27 дек.');
    assert.equal(cardsCaption(4, 18), 'Показаны последние 4 из 18');
    assert.equal(cardsCaption(18, 18), '18 карточек');
    assert.equal(cardsCaption(0, 0), '');
    assert.equal(describeCards(16, 2), '16 машин + 2 хранения');
    assert.equal(describeCards(0, 0), 'без карточек');
  });
});

describe('kassa: CSV', () => {
  it('writes BOM, semicolons, CRLF and escaping', () => {
    const list = shiftsForPeriod(buildKassaShifts(fixture(), TODAY), '7d', TODAY);
    const csv = buildKassaCsv(list);
    assert.ok(csv.startsWith('\uFEFF'));
    const lines = csv.slice(1).split('\r\n');
    assert.equal(lines[0], KASSA_CSV_HEADER.join(';'));
    assert.equal(lines.length, 6);
    assert.equal(
      lines[1],
      '27.12.2026;09:00–21:00;Бригада 1;2;400;600;1000;385;600;985;-15;Расхождение;"Перепроверим; утром"',
    );
    assert.equal(lines[4], '24.12.2026;09:00–21:00;Бригада 1;2;400;600;1000;;;;;Ожидает факт;');
    assert.equal(kassaCsvName('7d', TODAY), 'kassa-2026-12-23_2026-12-29.csv');
  });

  it('neutralizes formulas', () => {
    const [s0] = buildKassaShifts(fixture(), TODAY);
    const csv = buildKassaCsv([{ ...s0, comment: '=HYPERLINK()' }]);
    assert.ok(csv.includes(";'=HYPERLINK()"));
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

describe('kassa: Supabase', () => {
  const NOW = new Date(at(TODAY, '12:00'));

  function db(
    state: { cash: KassaCashRow[]; hasComment?: boolean; failWrite?: boolean },
    writes: string[],
  ) {
    return (url: string, init: RequestInit): Response => {
      const method = init.method ?? 'GET';
      if (method !== 'GET') {
        writes.push(method + ' ' + url.split('/rest/v1/')[1] + ' ' + String(init.body));
        if (state.failWrite) return new Response('no', { status: 500 });
        return method === 'PATCH'
          ? Response.json([{ id: 1 }])
          : new Response(null, { status: 201 });
      }
      if (url.includes('/brigade_shifts?')) return Response.json([shift(5, '2026-12-28')]);
      if (url.includes('/shift_cash?')) {
        if (state.hasComment === false && url.includes(',comment'))
          return new Response('{"message":"column shift_cash.comment does not exist"}', {
            status: 400,
          });
        return Response.json(state.cash);
      }
      if (url.includes('/tire_cards?')) return Response.json([tire(1, 5, '2026-12-28')]);
      if (url.includes('/brigades?')) return Response.json([{ id: 1, name: 'Бригада 1' }]);
      if (url.includes('/employees?'))
        return Response.json([{ id: 7, first_name: 'Иван', last_name: 'Петров' }]);
      return Response.json([]);
    };
  }

  it('loads shifts and authors', async () => {
    await withDb(db({ cash: [cash(1, 5, 100, 0)] }, []), async () => {
      const data = await loadKassaData(NOW);
      assert.equal(data.todayIso, TODAY);
      assert.equal(data.shifts[0].status, 'ok');
      assert.equal(data.shifts[0].factAuthor, 'Иван Петров');
      assert.deepEqual(data.failed, []);
    });
  });

  it('falls back per query', async () => {
    await withDb(
      (url) => {
        if (url.includes('/brigade_shifts?')) return Response.json([shift(5, '2026-12-28')]);
        return new Response('missing', { status: 404 });
      },
      async () => {
        const rows = await loadKassaRows(TODAY);
        assert.equal(rows.shifts.length, 1);
        assert.deepEqual([...rows.failed].sort(), ['shift_cash', 'storage_cards', 'tire_cards']);
      },
    );
    await withDb(
      () => new Response('missing', { status: 404 }),
      async () => {
        const data = await loadKassaData(NOW);
        assert.deepEqual(data.shifts, []);
        assert.deepEqual(data.failed, ['brigade_shifts']);
      },
    );
  });

  it('reads cash when comment column is absent', async () => {
    const writes: string[] = [];
    await withDb(db({ cash: [cash(1, 5, 100, 0)], hasComment: false }, writes), async () => {
      assert.equal((await loadKassaRows(TODAY)).cash.length, 1);
      const res = await saveShiftFact({ shiftId: 5, cash: 90, card: 0, comment: 'x' }, 7, NOW);
      assert.equal(res.ok, false);
      assert.equal(writes.length, 0);
      const ok = await saveShiftFact({ shiftId: 5, cash: 100, card: 0, comment: '' }, 7, NOW);
      assert.equal(ok.ok, true);
      assert.ok(!writes[0].includes('comment'));
    });
  });

  it('inserts a new fact and logs changes on update', async () => {
    const writes: string[] = [];
    await withDb(db({ cash: [] }, writes), async () => {
      const res = await saveShiftFact({ shiftId: 5, cash: '100', card: '0', comment: '' }, 7, NOW);
      assert.deepEqual(res, { ok: true });
    });
    assert.match(writes[0], /^POST shift_cash .*"brigade_shift_id":5.*"entered_by":7/);

    const upd: string[] = [];
    await withDb(db({ cash: [cash(1, 5, 100, 0)] }, upd), async () => {
      const res = await saveShiftFact({ shiftId: 5, cash: 90, card: 0, comment: 'сдача' }, 7, NOW);
      assert.deepEqual(res, { ok: true });
    });
    assert.match(upd[0], /^PATCH shift_cash\?id=eq\.1/);
    assert.match(upd[1], /^POST shift_cash_changes .*"old_cash":100,"new_cash":90/);
  });

  it('validates on the server and reports write errors', async () => {
    const writes: string[] = [];
    await withDb(db({ cash: [], failWrite: true }, writes), async () => {
      assert.equal(
        (await saveShiftFact({ shiftId: 5, cash: 10, card: 0, comment: '' }, 7, NOW)).ok,
        false,
      );
      assert.equal(writes.length, 0);
      const res = await saveShiftFact({ shiftId: 5, cash: 100, card: 0, comment: '' }, 7, NOW);
      assert.equal(res.ok, false);
      assert.equal(
        (await saveShiftFact({ shiftId: 5, cash: 100, card: 0, comment: '' }, 0, NOW)).ok,
        false,
      );
    });
  });
});
