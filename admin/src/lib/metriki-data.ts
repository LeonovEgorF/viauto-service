/**
 * Серверный слой экрана «Метрики» (v1). Только чтение Supabase REST.
 * Каждый источник читается отдельно, ошибка даёт пустой список.
 */

import { storeMode } from './store';
import type { KassaCashRow, KassaShiftRow } from './kassa';
import { addCalendarDays } from './smeny-closed';
import { toMinskMoment, type StorageCardRow } from './today-monitor';
import {
  buildMetriki,
  emptyMetrikiRows,
  inPeriod,
  isPaidCard,
  type MetrikiClientRow,
  type MetrikiData,
  type MetrikiExtraRow,
  type MetrikiNoShowRow,
  type MetrikiPauseRow,
  type MetrikiPeriod,
  type MetrikiPersonalShiftRow,
  type MetrikiRows,
  type MetrikiSource,
  type MetrikiTireRow,
} from './metriki';

export * from './metriki';

const PAGE = 1000;
const MAX_PAGES = 30;

const TIRE_COLUMNS =
  'id,source,created_at,slot_at,status,close_result,client_id,client_phone,car_type,car_radius,' +
  'base_amount,total_amount,post_id,payment_method,paid_terminal,paid_cash,closed_by,closed_at,' +
  'cancel_reason,cancelled_at,brigade_shift_id,storage_card_id';
const STORAGE_COLUMNS =
  'id,contact_name,contact_phone,client_id,tire_brand,tire_size,source,status,payment_marked,' +
  'payment_method,payment_amount,paid_terminal,paid_cash,payment_brigade_shift_id,created_at,closed_at,tire_card_id';
const SHIFT_COLUMNS = 'id,work_date,status,brigade_id,brigadier_id,started_at,closed_at';
const CASH_COLUMNS = 'id,brigade_shift_id,cash_amount,card_amount,entered_by,entered_at';
const PS_COLUMNS =
  'id,employee_id,brigade_shift_id,work_date,started_at,ended_at,hours,manual_hours';
const PAUSE_COLUMNS = 'id,personal_shift_id,started_at,ended_at,planned_minutes';

class SbError extends Error {
  constructor(readonly status: number) {
    super('Supabase: ошибка запроса ' + status);
  }
}

async function get<T>(pathname: string): Promise<T[]> {
  const url = process.env.SUPABASE_URL!.replace(/\/$/, '') + '/rest/v1/' + pathname;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const res = await fetch(url, {
    method: 'GET',
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
    headers: { apikey: key, Authorization: 'Bearer ' + key },
  });
  if (!res.ok) throw new SbError(res.status);
  const rows: unknown = await res.json();
  if (!Array.isArray(rows)) throw new Error('Supabase: неожиданный ответ');
  return rows as T[];
}

async function fetchAll<T>(query: string): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const batch = await get<T>(query + '&limit=' + PAGE + '&offset=' + page * PAGE);
    out.push(...batch);
    if (batch.length < PAGE) return out;
  }
  throw new Error('Supabase: слишком много строк');
}

/** Если какой-то колонки нет в схеме, перечитываем строку целиком. */
async function table<T>(name: string, columns: string, filter = ''): Promise<T[]> {
  const tail = filter + '&order=id.asc';
  try {
    return await fetchAll<T>(name + '?select=' + columns + tail);
  } catch (e) {
    if (e instanceof SbError && e.status === 400 && columns !== '*') {
      return fetchAll<T>(name + '?select=*' + tail);
    }
    throw e;
  }
}

async function byIds<T>(
  name: string,
  columns: string,
  column: string,
  ids: Array<number | string>,
  filter = '',
  strict = false,
): Promise<T[]> {
  const chunks: Array<Array<number | string>> = [];
  for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
  const out: T[] = [];
  for (let i = 0; i < chunks.length; i += 4) {
    const parts = await Promise.all(
      chunks.slice(i, i + 4).map((c) => {
        const list = c.map((v) =>
          typeof v === 'number' ? String(v) : '"' + v.replace(/"/g, '') + '"',
        );
        const f = filter + '&' + column + '=in.' + encodeURIComponent('(' + list.join(',') + ')');
        return strict
          ? fetchAll<T>(name + '?select=' + columns + f + '&order=id.asc')
          : table<T>(name, columns, f);
      }),
    );
    for (const p of parts) out.push(...p);
  }
  return out;
}

function uniq<T extends { id: number }>(rows: T[]): T[] {
  return [...new Map(rows.map((r) => [r.id, r])).values()];
}

const start = (iso: string) => iso + 'T00:00:00+03:00';
const q = (v: string) => encodeURIComponent(v);

export function metrikiToday(now: Date = new Date()): string {
  return toMinskMoment(now)?.date ?? now.toISOString().slice(0, 10);
}

export async function loadMetrikiRows(period: MetrikiPeriod): Promise<MetrikiRows> {
  if (storeMode() !== 'supabase') return emptyMetrikiRows();
  const failed: MetrikiSource[] = [];
  const safe = async <T>(source: MetrikiSource, load: () => Promise<T[]>): Promise<T[]> => {
    try {
      return await load();
    } catch {
      if (!failed.includes(source)) failed.push(source);
      return [];
    }
  };
  const quiet = async <T>(load: () => Promise<T[]>): Promise<T[]> => {
    try {
      return await load();
    } catch {
      return [];
    }
  };

  const from = start(period.from);
  const until = start(addCalendarDays(period.to, 1));
  const range = (col: string) =>
    'and(' + col + '.gte."' + from + '",' + col + '.lt."' + until + '")';

  const [shifts, rangeCards, storageCards, posts, settings, extras] = await Promise.all([
    safe<KassaShiftRow>('brigade_shifts', () =>
      table<KassaShiftRow>(
        'brigade_shifts',
        SHIFT_COLUMNS,
        '&work_date=gte.' + period.from + '&work_date=lte.' + period.to,
      ),
    ),
    safe<MetrikiTireRow>('tire_cards', () =>
      table<MetrikiTireRow>(
        'tire_cards',
        TIRE_COLUMNS,
        '&or=' + q('(' + ['closed_at', 'cancelled_at', 'slot_at'].map(range).join(',') + ')'),
      ),
    ),
    safe<StorageCardRow>('storage_cards', () =>
      table<StorageCardRow>('storage_cards', STORAGE_COLUMNS + ',renewals'),
    ),
    safe<MetrikiRows['posts'][number]>('posts', () => table('posts', 'id,number')),
    quiet(() =>
      table<NonNullable<MetrikiRows['settings']>>('service_settings', 'id,posts_count,work_hours'),
    ),
    quiet(() => table<MetrikiRows['extras'][number]>('extras', 'id,name')),
  ]);

  const shiftIds = shifts.map((s) => s.id);
  const closedIds = shifts.filter((s) => s.status === 'закрыта').map((s) => s.id);
  const [shiftCards, cash, personalShifts] = await Promise.all([
    safe<MetrikiTireRow>('tire_cards', () =>
      byIds<MetrikiTireRow>('tire_cards', TIRE_COLUMNS, 'brigade_shift_id', closedIds),
    ),
    safe<KassaCashRow>('shift_cash', () =>
      byIds<KassaCashRow>('shift_cash', CASH_COLUMNS, 'brigade_shift_id', closedIds),
    ),
    safe<MetrikiPersonalShiftRow>('personal_shifts', () =>
      byIds<MetrikiPersonalShiftRow>('personal_shifts', PS_COLUMNS, 'brigade_shift_id', shiftIds),
    ),
  ]);
  const tireCards = uniq([...rangeCards, ...shiftCards]);
  const paid = tireCards.filter(
    (r) =>
      isPaidCard(r) &&
      inPeriod(
        (toMinskMoment(r.closed_at) ?? toMinskMoment(r.slot_at) ?? toMinskMoment(r.created_at))
          ?.date,
        period,
      ),
  );
  const paidSet = new Set(paid.map((r) => r.id));
  const otherIds = tireCards.filter((r) => !paidSet.has(r.id)).map((r) => r.id);
  const clientIds = [
    ...new Set(paid.map((r) => r.client_id).filter((x): x is number => x != null)),
  ];
  const phones = [
    ...new Set(
      paid
        .filter((r) => r.client_id == null && r.client_phone)
        .map((r) => r.client_phone as string),
    ),
  ];
  const employeeIds = [
    ...new Set([
      ...personalShifts.map((p) => p.employee_id),
      ...paid.map((r) => r.closed_by).filter((x): x is number => x != null),
    ]),
  ];
  const before = '&status=eq.' + q('закрыта') + '&closed_at=lt.' + q(from);
  const priorCols =
    'id,source,status,close_result,client_id,client_phone,slot_at,closed_at,cancelled_at,created_at';

  const [pauses, cardExtras, clients, priorById, priorByPhone, employees, noShows] =
    await Promise.all([
      safe<MetrikiPauseRow>('pauses', () =>
        byIds<MetrikiPauseRow>(
          'pauses',
          PAUSE_COLUMNS,
          'personal_shift_id',
          personalShifts.map((p) => p.id),
        ),
      ),
      safe<MetrikiExtraRow>('tire_card_extras', () =>
        byIds<MetrikiExtraRow>(
          'tire_card_extras',
          'id,tire_card_id,extra_id,amount',
          'tire_card_id',
          [...paidSet],
        ),
      ),
      safe<MetrikiClientRow>('clients', () =>
        byIds<MetrikiClientRow>('clients', 'id,phone', 'id', clientIds),
      ),
      safe<MetrikiTireRow>('clients', () =>
        byIds<MetrikiTireRow>('tire_cards', priorCols, 'client_id', clientIds, before),
      ),
      safe<MetrikiTireRow>('clients', () =>
        byIds<MetrikiTireRow>('tire_cards', priorCols, 'client_phone', phones, before),
      ),
      safe<MetrikiRows['employees'][number]>('employees', () =>
        byIds('employees', 'id,first_name,last_name', 'id', employeeIds, '', true),
      ),
      quiet(() =>
        byIds<MetrikiNoShowRow>(
          'client_no_shows',
          'id,tire_card_id,reason',
          'tire_card_id',
          otherIds,
        ),
      ),
    ]);

  const known = new Set(shiftIds);
  const outside = [
    ...new Set(
      storageCards
        .filter((s) => s.payment_brigade_shift_id != null && !known.has(s.payment_brigade_shift_id))
        .filter((s) => inPeriod(toMinskMoment(s.created_at)?.date, period))
        .map((s) => s.payment_brigade_shift_id as number),
    ),
  ];
  const otherShifts = await quiet(() =>
    byIds<KassaShiftRow>('brigade_shifts', SHIFT_COLUMNS, 'id', outside),
  );

  return {
    tireCards,
    priorCards: uniq([...priorById, ...priorByPhone]),
    storageCards,
    shifts: uniq([...shifts, ...otherShifts]),
    cash,
    personalShifts,
    pauses,
    cardExtras,
    extras,
    clients,
    noShows,
    employees,
    posts,
    settings: settings[0] ?? null,
    failed,
  };
}

export async function loadMetrikiData(
  period: MetrikiPeriod,
  now: Date = new Date(),
): Promise<MetrikiData> {
  const rows = await loadMetrikiRows(period).catch(() => emptyMetrikiRows(['tire_cards']));
  return buildMetriki(rows, period, metrikiToday(now), now.getTime());
}
