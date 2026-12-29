/**
 * Серверный слой экрана «Касса» (v2).
 * Читает brigade_shifts, shift_cash, tire_cards и storage_cards через Supabase REST
 * и сохраняет факт по кассе в shift_cash. Расчёты лежат в ./kassa.
 */

import { storeMode } from './store';
import {
  renewalPaymentRows,
  toMinskMoment,
  type StorageCardRow,
  type TireCardRow,
} from './today-monitor';
import {
  buildKassaData,
  buildKassaShifts,
  emptyKassaRows,
  loadWindowStart,
  validateFact,
  type FactInput,
  type KassaCashRow,
  type KassaData,
  type KassaRows,
  type KassaShiftRow,
  type KassaSource,
} from './kassa';

export * from './kassa';

const PAGE = 1000;
const MAX_PAGES = 20;

const SHIFT_COLUMNS =
  'id,work_date,status,brigade_id,brigadier_id,started_at,closed_at,planned_start_time,planned_end_time';
const CASH_COLUMNS = 'id,brigade_shift_id,cash_amount,card_amount,entered_by,entered_at';
const TIRE_COLUMNS =
  'id,source,created_at,slot_at,status,close_result,client_name,car_type,car_radius,car_brand,' +
  'base_amount,total_amount,payment_method,paid_terminal,paid_cash,closed_at,cancelled_at,brigade_shift_id';
const STORAGE_COLUMNS =
  'id,contact_name,tire_brand,tire_size,source,status,payment_marked,payment_method,payment_amount,' +
  'paid_terminal,paid_cash,payment_brigade_shift_id,created_at,closed_at,tire_card_id';

class SbError extends Error {
  constructor(
    readonly status: number,
    readonly body: string,
  ) {
    super('Supabase: ошибка запроса ' + status);
  }
}

async function sb(pathname: string, init: RequestInit = {}): Promise<Response> {
  const url = process.env.SUPABASE_URL!.replace(/\/$/, '') + '/rest/v1/' + pathname;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const res = await fetch(url, {
    ...init,
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
    headers: {
      apikey: key,
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  if (!res.ok) throw new SbError(res.status, await res.text().catch(() => ''));
  return res;
}

async function rowsOf<T>(res: Response): Promise<T[]> {
  const rows: unknown = await res.json();
  if (!Array.isArray(rows)) throw new Error('Supabase: неожиданный ответ');
  return rows as T[];
}

/** Постраничное чтение, чтобы не упереться в лимит REST. */
async function fetchAll<T>(query: string): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const batch = await rowsOf<T>(await sb(query + '&limit=' + PAGE + '&offset=' + page * PAGE));
    out.push(...batch);
    if (batch.length < PAGE) return out;
  }
  throw new Error('Supabase: слишком много строк');
}

function inList(ids: number[]): string {
  return 'in.(' + ids.join(',') + ')';
}

async function fetchByIds<T>(query: string, column: string, ids: number[]): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    out.push(
      ...(await fetchAll<T>(
        query + '&' + column + '=' + inList(ids.slice(i, i + 100)) + '&order=id.asc',
      )),
    );
  }
  return out;
}

function missingComment(e: unknown): boolean {
  return e instanceof SbError && e.status === 400 && /comment/i.test(e.body);
}

async function fetchCash(ids: number[]): Promise<{ rows: KassaCashRow[]; hasComment: boolean }> {
  try {
    const rows = await fetchByIds<KassaCashRow>(
      'shift_cash?select=' + CASH_COLUMNS + ',comment',
      'brigade_shift_id',
      ids,
    );
    return { rows, hasComment: true };
  } catch (e) {
    if (!missingComment(e)) throw e;
    const rows = await fetchByIds<KassaCashRow>(
      'shift_cash?select=' + CASH_COLUMNS,
      'brigade_shift_id',
      ids,
    );
    return { rows, hasComment: false };
  }
}

const fetchTire = (ids: number[]) =>
  fetchByIds<TireCardRow>(
    'tire_cards?select=' + TIRE_COLUMNS + '&status=eq.' + encodeURIComponent('закрыта'),
    'brigade_shift_id',
    ids,
  );

/** Оплаты продлений хранения. До миграции колонок renewals и renewed_at их нет. */
async function fetchRenewals(ids: number[]): Promise<StorageCardRow[]> {
  if (!ids.length) return [];
  const want = new Set(ids);
  try {
    const rows = await fetchAll<StorageCardRow>(
      'storage_cards?select=' + STORAGE_COLUMNS + ',renewals&renewed_at=not.is.null&order=id.asc',
    );
    return renewalPaymentRows(rows).filter(
      (r) => r.payment_brigade_shift_id != null && want.has(r.payment_brigade_shift_id),
    );
  } catch (e) {
    if (e instanceof SbError && e.status === 400 && /renew/i.test(e.body)) return [];
    throw e;
  }
}

async function fetchStorage(ids: number[]): Promise<StorageCardRow[]> {
  const [cards, renewals] = await Promise.all([
    fetchByIds<StorageCardRow>(
      'storage_cards?select=' + STORAGE_COLUMNS + '&payment_marked=is.true',
      'payment_brigade_shift_id',
      ids,
    ),
    fetchRenewals(ids),
  ]);
  return renewals.length ? [...cards, ...renewals] : cards;
}

async function quiet<T>(load: () => Promise<T[]>): Promise<T[]> {
  try {
    return await load();
  } catch {
    return [];
  }
}

/** Каждый источник читается отдельно: отсутствие таблицы или ошибка дают пустой список. */
export async function loadKassaRows(todayIso: string): Promise<KassaRows> {
  if (storeMode() !== 'supabase') return emptyKassaRows();
  const failed: KassaSource[] = [];
  const safe = async <T>(source: KassaSource, load: () => Promise<T[]>): Promise<T[]> => {
    try {
      return await load();
    } catch {
      failed.push(source);
      return [];
    }
  };
  const shifts = await safe<KassaShiftRow>('brigade_shifts', () =>
    fetchAll<KassaShiftRow>(
      'brigade_shifts?select=' +
        SHIFT_COLUMNS +
        '&status=eq.' +
        encodeURIComponent('закрыта') +
        '&work_date=gte.' +
        loadWindowStart(todayIso) +
        '&work_date=lte.' +
        todayIso +
        '&order=id.asc',
    ),
  );
  const ids = shifts.map((s) => s.id);
  if (!ids.length) return { ...emptyKassaRows(failed), shifts };

  const [cash, tireCards, storageCards, brigades] = await Promise.all([
    safe<KassaCashRow>('shift_cash', async () => (await fetchCash(ids)).rows),
    safe<TireCardRow>('tire_cards', () => fetchTire(ids)),
    safe<StorageCardRow>('storage_cards', () => fetchStorage(ids)),
    quiet(() => fetchAll<{ id: number; name: string }>('brigades?select=id,name&order=id.asc')),
  ]);
  const authorIds = [
    ...new Set(cash.map((c) => c.entered_by).filter((x): x is number => typeof x === 'number')),
  ];
  const employees = authorIds.length
    ? await quiet(() =>
        fetchByIds<KassaRows['employees'][number]>(
          'employees?select=id,first_name,last_name',
          'id',
          authorIds,
        ),
      )
    : [];
  return { shifts, cash, tireCards, storageCards, brigades, employees, failed };
}

export function kassaToday(now: Date = new Date()): string {
  return toMinskMoment(now)?.date ?? now.toISOString().slice(0, 10);
}

export async function loadKassaData(now: Date = new Date()): Promise<KassaData> {
  const todayIso = kassaToday(now);
  const rows = await loadKassaRows(todayIso).catch(() => emptyKassaRows(['brigade_shifts']));
  return buildKassaData(rows, todayIso);
}

/* ---------- Сохранение факта ---------- */

export type SaveFactResult = { ok: true } | { ok: false; error: string };

export async function saveShiftFact(
  input: FactInput,
  adminId: number,
  now: Date = new Date(),
): Promise<SaveFactResult> {
  if (!Number.isInteger(adminId) || adminId <= 0) {
    return { ok: false, error: 'Сессия истекла. Войдите в админку заново.' };
  }
  const shiftId = Number(input?.shiftId);
  if (!Number.isInteger(shiftId) || shiftId <= 0) return { ok: false, error: 'Смена не найдена.' };
  if (storeMode() !== 'supabase') {
    return { ok: false, error: 'База данных не подключена, сверку сохранить нельзя.' };
  }

  let shift: KassaShiftRow | undefined;
  let cash: Awaited<ReturnType<typeof fetchCash>>;
  let tireCards: TireCardRow[];
  let storageCards: StorageCardRow[];
  try {
    [shift] = await rowsOf<KassaShiftRow>(
      await sb('brigade_shifts?select=' + SHIFT_COLUMNS + '&id=eq.' + shiftId),
    );
    if (!shift) return { ok: false, error: 'Смена не найдена.' };
    if (shift.status !== 'закрыта')
      return { ok: false, error: 'Сверку можно внести только по закрытой смене.' };
    [cash, tireCards, storageCards] = await Promise.all([
      fetchCash([shiftId]),
      fetchTire([shiftId]),
      fetchStorage([shiftId]),
    ]);
  } catch {
    return { ok: false, error: 'Не удалось загрузить данные смены. Попробуйте ещё раз.' };
  }

  const today = kassaToday(now);
  const [current] = buildKassaShifts(
    { ...emptyKassaRows(), shifts: [shift], cash: cash.rows, tireCards, storageCards },
    today < shift.work_date ? shift.work_date : today,
  );
  if (!current) return { ok: false, error: 'Смена не найдена.' };

  const check = validateFact(
    { cash: input.cash ?? '', card: input.card ?? '', comment: input.comment ?? '' },
    current.cards,
  );
  if (!check.ok) return check;
  if (check.comment && !cash.hasComment) {
    return {
      ok: false,
      error:
        'Комментарий пока нельзя сохранить: в базе не хватает поля для него. Сверка не записана.',
    };
  }

  const at = now.toISOString();
  const payload: Record<string, unknown> = {
    cash_amount: check.cash,
    card_amount: check.card,
    entered_by: adminId,
    entered_at: at,
  };
  if (cash.hasComment) payload.comment = check.comment || null;

  try {
    if (current.factId !== null && current.fact) {
      const prev = current.fact;
      const changed = prev.cash !== check.cash || prev.card !== check.card;
      const updated = await rowsOf<{ id: number }>(
        await sb('shift_cash?id=eq.' + current.factId + '&select=id', {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify(payload),
        }),
      );
      if (!updated.length)
        return { ok: false, error: 'Запись сверки не найдена. Обновите страницу.' };
      if (changed) {
        await sb('shift_cash_changes', {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({
            shift_cash_id: current.factId,
            changed_by: adminId,
            changed_at: at,
            old_cash: prev.cash,
            new_cash: check.cash,
            old_card: prev.card,
            new_card: check.card,
          }),
        }).catch(() => null);
      }
    } else {
      await sb('shift_cash', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ brigade_shift_id: shiftId, ...payload }),
      });
    }
  } catch {
    return { ok: false, error: 'Не удалось сохранить сверку. Попробуйте ещё раз.' };
  }
  return { ok: true };
}
