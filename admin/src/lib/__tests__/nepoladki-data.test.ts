import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNepoladki,
  classifyIssue,
  clientHref,
  clientLabel,
  EMPTY_TITLE,
  emptyStateOf,
  eventsForPeriod,
  eventsWord,
  filterIssues,
  formatContext,
  formatEventTime,
  formatIssuePhone,
  issuePeriodQuery,
  issuePeriodRange,
  issuesQuery,
  loadIssueRows,
  loadNepoladkiData,
  matchesIssue,
  minskToday,
  parseIssuePeriod,
  rowMeta,
  summarizeIssues,
  telHref,
  type IssueRow,
  type IssueRows,
} from '../nepoladki-data';

const TODAY = '2026-12-29';
const at = (d: string, hm: string) => d + 'T' + hm + ':00+03:00';
const NOW = new Date(at(TODAY, '15:00'));

function issue(id: number, p: Partial<IssueRow> = {}): IssueRow {
  return {
    id,
    phone: '+375335124019',
    device: 'iPhone 15 · Safari 18',
    event_at: at(TODAY, '11:42'),
    issue_type: 'sms_failed',
    context: 'SMS-шлюз вернул ошибку доставки',
    client_id: null,
    ...p,
  };
}

function rows(issues: IssueRow[], p: Partial<IssueRows> = {}): IssueRows {
  return { issues, clients: [], failed: false, clientsFailed: false, dbConnected: true, ...p };
}

const SAMPLE = rows(
  [
    issue(1, { client_id: 318 }),
    issue(2, {
      phone: null,
      device: 'Android 14 · Chrome',
      event_at: at(TODAY, '09:58'),
      issue_type: 'antifraud_limit',
      context: '{"message":"5 попыток записи","attempts":5}',
    }),
    issue(3, {
      phone: '+375447301109',
      device: 'Сервер уведомлений',
      event_at: at('2026-12-27', '15:09'),
      issue_type: 'telegram_error',
      context: 'Бот заблокирован',
      client_id: 215,
    }),
    issue(4, { event_at: at('2026-12-23', '00:00') }),
    issue(5, { event_at: at('2026-12-22', '23:59') }),
    issue(6, { event_at: at('2026-11-30', '08:00'), issue_type: 'rate_limit' }),
    issue(7, { event_at: at('2026-11-29', '23:00') }),
  ],
  { clients: [{ id: 318, name: 'Дмитрий Соколов' }] },
);
const DATA = buildNepoladki(SAMPLE, '7d', TODAY);
const ids = (list: Array<{ id: number }>) => list.map((e) => e.id);

describe('nepoladki: периоды', () => {
  it('читает период из URL и по умолчанию берёт 7 дней', () => {
    assert.equal(parseIssuePeriod(undefined), '7d');
    assert.equal(parseIssuePeriod('today'), 'today');
    assert.equal(parseIssuePeriod(['30d']), '30d');
    assert.equal(parseIssuePeriod('year'), '7d');
    assert.equal(issuePeriodQuery('7d'), '');
    assert.equal(issuePeriodQuery('30d'), '?period=30d');
  });

  it('считает границы по календарным дням Минска', () => {
    assert.equal(minskToday(new Date('2026-12-28T21:30:00Z')), TODAY);
    assert.deepEqual(issuePeriodRange('today', TODAY), { from: TODAY, to: TODAY });
    assert.deepEqual(issuePeriodRange('7d', TODAY), { from: '2026-12-23', to: TODAY });
    assert.deepEqual(issuePeriodRange('30d', TODAY), { from: '2026-11-30', to: TODAY });
  });

  it('фильтрует события today / 7d / 30d и сортирует от новых к старым', () => {
    assert.deepEqual(ids(eventsForPeriod(DATA.events, 'today', TODAY)), [1, 2]);
    assert.deepEqual(ids(eventsForPeriod(DATA.events, '7d', TODAY)), [1, 2, 3, 4]);
    assert.deepEqual(ids(eventsForPeriod(DATA.events, '30d', TODAY)), [1, 2, 3, 4, 5, 6]);
  });

  it('форматирует время по Минску', () => {
    assert.deepEqual(formatEventTime('2026-12-29T08:42:18Z'), {
      date: TODAY,
      short: '29 дек, 11:42',
      full: '29.12.2026 · 11:42:18',
    });
    assert.equal(formatEventTime('мусор'), null);
  });
});

describe('nepoladki: типы сбоев', () => {
  it('раскладывает реальные значения по группам', () => {
    for (const v of ['sms', 'sms_failed', 'SMS_DELIVERY_ERROR', 'Сбой СМС', 'otp_send_error'])
      assert.equal(classifyIssue(v), 'sms', v);
    for (const v of [
      'antifraud',
      'fraud_detected',
      'rate_limit',
      'sms_rate_limit',
      'too_many_attempts',
      'spam',
      'Антифрод',
      'Превышен лимит записей',
    ])
      assert.equal(classifyIssue(v), 'antifraud', v);
    for (const v of ['system', 'telegram_error', 'db_timeout', 'непонятно', '', null, undefined])
      assert.equal(classifyIssue(v), 'system', String(v));
  });

  it('считает сводку и фильтрует по группе', () => {
    const week = eventsForPeriod(DATA.events, '7d', TODAY);
    const sum = summarizeIssues(week, TODAY);
    assert.equal(sum.total, 4);
    assert.equal(sum.today, 2);
    assert.deepEqual(sum.byGroup, { sms: 2, antifraud: 1, system: 1 });
    assert.deepEqual(sum.todayByGroup, { sms: 1, antifraud: 1, system: 0 });
    assert.deepEqual(ids(filterIssues(week, 'sms', '')), [1, 4]);
    assert.deepEqual(ids(filterIssues(week, 'antifraud', '')), [2]);
    assert.deepEqual(ids(filterIssues(week, 'system', '')), [3]);
    assert.equal(filterIssues(week, 'all', '').length, 4);
    assert.equal(week[2].title, 'Сбой уведомления Telegram');
  });
});

describe('nepoladki: поиск', () => {
  const find = (q: string) => ids(filterIssues(DATA.events, 'all', q));

  it('ищет по телефону, устройству, типу, контексту и клиенту', () => {
    assert.deepEqual(find('44 730'), [3]);
    assert.deepEqual(find('447301109'), [3]);
    assert.deepEqual(find('android'), [2]);
    assert.deepEqual(find('telegram_error'), [3]);
    assert.deepEqual(find('заблокирован'), [3]);
    assert.deepEqual(find('Попыток: 5'), [2]);
    assert.deepEqual(find('соколов'), [1]);
    assert.deepEqual(find('215'), [3]);
    assert.deepEqual(find('нет такого'), []);
    assert.ok(matchesIssue(DATA.events[0], '   '));
  });
});

describe('nepoladki: контекст', () => {
  it('показывает текст как есть', () => {
    assert.deepEqual(formatContext('  Ошибка\nшлюза '), {
      text: 'Ошибка\nшлюза',
      fields: [],
      summary: 'Ошибка шлюза',
    });
    assert.equal(formatContext(null).summary, '');
    assert.equal(formatContext('').summary, '');
    assert.equal(formatContext('{битый json}').text, '{битый json}');
  });

  it('раскладывает JSON на поля', () => {
    const c = formatContext(
      '{"message":"Таймаут","status":503,"retry":false,"gateway":{"provider":"A1"},"empty":null}',
    );
    assert.equal(c.text, 'Таймаут');
    assert.deepEqual(
      c.fields.map((f) => [f.label, f.value]),
      [
        ['Статус', '503'],
        ['retry', 'нет'],
        ['gateway · Провайдер', 'A1'],
      ],
    );
    assert.equal(formatContext({ limit: 3 }).summary, 'Лимит: 3');
    assert.equal(formatContext(['a', 'b']).text, 'a; b');
    assert.equal(formatContext({}).summary, '');
  });
});

describe('nepoladki: телефон и клиент', () => {
  it('форматирует телефон', () => {
    assert.equal(formatIssuePhone('+375335124019'), '+375 33 512-40-19');
    assert.equal(formatIssuePhone('123'), '123');
    assert.equal(telHref('+375 (33) 512-40-19'), 'tel:+375335124019');
    assert.equal(telHref(null), null);
    assert.equal(telHref('+37533*****19'), null);
  });

  it('даёт ссылку на клиента только при наличии client_id', () => {
    assert.equal(clientHref(318), '/klienty?id=318');
    assert.equal(clientHref(null), null);
    assert.equal(clientHref(0), null);
    const [a, b, c] = DATA.events;
    assert.equal(a.clientHref, '/klienty?id=318');
    assert.equal(clientLabel(a), 'Дмитрий Соколов');
    assert.equal(b.clientHref, null);
    assert.equal(clientLabel(b), '');
    assert.equal(rowMeta(b), 'без номера');
    assert.equal(c.clientHref, '/klienty?id=215');
    assert.equal(clientLabel(c), 'Клиент №215');
    assert.equal(rowMeta(DATA.events[3]), 'iPhone 15');
  });
});

describe('nepoladki: пустое состояние', () => {
  it('различает отсутствие сбоев, пустой поиск и ошибку', () => {
    const d = buildNepoladki(rows([]), 'today', TODAY);
    assert.deepEqual(d.events, []);
    assert.equal(summarizeIssues(d.events, TODAY).total, 0);
    assert.equal(emptyStateOf(0, 0, false), 'clear');
    assert.equal(emptyStateOf(3, 0, false), 'notFound');
    assert.equal(emptyStateOf(3, 1, false), 'none');
    assert.equal(emptyStateOf(0, 0, true), 'error');
    assert.equal(EMPTY_TITLE, 'Технических сбоев нет');
    assert.equal(eventsWord(1), 'событие');
    assert.equal(eventsWord(3), 'события');
    assert.equal(eventsWord(11), 'событий');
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

describe('nepoladki: Supabase', () => {
  it('только читает technical_issues за 30 дней и имена клиентов', async () => {
    const calls: string[] = [];
    await withDb(
      (url, init) => {
        assert.equal(init.method, 'GET');
        calls.push(url.split('/rest/v1/')[1]);
        if (url.includes('/clients?')) return json([{ id: 318, name: 'Дмитрий Соколов' }]);
        return json([issue(1, { client_id: 318 }), issue(2, { client_id: 318 }), issue(3)]);
      },
      async () => {
        const d = await loadNepoladkiData('30d', NOW);
        assert.equal(d.failed, false);
        assert.equal(d.period, '30d');
        assert.equal(d.events.length, 3);
        assert.equal(d.events.find((e) => e.id === 1)?.clientName, 'Дмитрий Соколов');
      },
    );
    assert.equal(calls.length, 2);
    assert.ok(
      calls[0].startsWith(
        'technical_issues?select=id,phone,device,event_at,issue_type,context,client_id',
      ),
    );
    assert.ok(calls[0].includes('event_at=gte.2026-11-30T00:00:00+03:00'));
    assert.ok(calls[0].includes('event_at=lt.2026-12-30T00:00:00+03:00'));
    assert.equal(calls[1], 'clients?select=id,name&id=in.(318)');
    assert.ok(issuesQuery(TODAY).includes('%2B03'));
  });

  it('не запрашивает клиентов без client_id', async () => {
    let n = 0;
    await withDb(
      () => {
        n++;
        return json([issue(1)]);
      },
      async () => {
        assert.equal((await loadIssueRows(TODAY)).issues.length, 1);
      },
    );
    assert.equal(n, 1);
  });

  it('переживает ошибки базы', async () => {
    await withDb(
      () => json({}, 500),
      async () => {
        const d = await loadNepoladkiData('7d', NOW);
        assert.equal(d.failed, true);
        assert.deepEqual(d.events, []);
      },
    );
    await withDb(
      (url) => (url.includes('/clients?') ? json({}, 500) : json([issue(1, { client_id: 9 })])),
      async () => {
        const d = await loadNepoladkiData('7d', NOW);
        assert.equal(d.failed, false);
        assert.equal(d.clientsFailed, true);
        assert.equal(d.events[0].clientHref, '/klienty?id=9');
      },
    );
  });
});
