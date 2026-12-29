/**
 * Серверный слой экрана «Клиенты» (v1). Читает и меняет данные через Supabase REST.
 * Каждая таблица читается отдельно: сбой одной не роняет экран.
 */

import { storeMode } from './store';
import { toMinskMoment } from './today-monitor';
import {
  buildKlienty,
  COMPLAINT_VIEWED_PAYLOAD,
  emptyKlientyRows,
  liftPayload,
  validateComplaintId,
  validateLift,
  type ClientCarRow,
  type ClientHistoryRow,
  type ClientMessageRow,
  type ClientNoShowRow,
  type ClientRow,
  type ClientStorageRow,
  type ClientTireCardRow,
  type ComplaintRow,
  type KlientyData,
  type KlientyRows,
  type LiftInput,
  type PostRow,
  type RatingRow,
  type StaffRow,
} from './klienty';

export * from './klienty';

const PAGE = 1000;
const MAX_PAGES = 20;

const STORAGE_COLUMNS =
  'id,contact_name,contact_phone,client_id,tire_brand,tire_size,status,payment_method,payment_amount,paid_terminal,paid_cash,created_at,closed_by,closed_at,cell,car_model,car_plate,term_months,paid_until,renewals';

class SbError extends Error {
  constructor(readonly status: number) {
    super('Supabase: ошибка запроса ' + status);
  }
}

async function sb<T>(pathname: string, init: RequestInit = {}): Promise<T[]> {
  const url = process.env.SUPABASE_URL!.replace(/\/$/, '') + '/rest/v1/' + pathname;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const res = await fetch(url, {
    method: 'GET',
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
  if (!res.ok) throw new SbError(res.status);
  const rows: unknown = await res.json();
  if (!Array.isArray(rows)) throw new Error('Supabase: неожиданный ответ');
  return rows as T[];
}

async function fetchAll<T>(table: string, select = '*'): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const batch = await sb<T>(
      table + '?select=' + select + '&order=id.asc&limit=' + PAGE + '&offset=' + page * PAGE,
    );
    out.push(...batch);
    if (batch.length < PAGE) return out;
  }
  throw new Error('Supabase: слишком много строк');
}

/** Если какой-то колонки нет, читаем строку целиком. */
async function fetchSafe<T>(table: string, select: string): Promise<T[]> {
  try {
    return await fetchAll<T>(table, select);
  } catch (e) {
    if (e instanceof SbError && e.status === 400) return fetchAll<T>(table, '*');
    throw e;
  }
}

export async function loadKlientyRows(): Promise<KlientyRows> {
  if (storeMode() !== 'supabase') return emptyKlientyRows({ dbConnected: false });
  const failed: string[] = [];
  const read = async <T>(table: string, load: () => Promise<T[]> = () => fetchAll<T>(table)) => {
    try {
      return await load();
    } catch {
      failed.push(table);
      return [] as T[];
    }
  };
  const optional = <T>(table: string, select: string) =>
    fetchAll<T>(table, select).catch(() => [] as T[]);

  const [
    clients,
    cars,
    noShows,
    history,
    messages,
    complaints,
    tireCards,
    storage,
    staff,
    ratings,
    posts,
  ] = await Promise.all([
    read<ClientRow>('clients'),
    read<ClientCarRow>('client_cars'),
    read<ClientNoShowRow>('client_no_shows'),
    read<ClientHistoryRow>('client_history'),
    read<ClientMessageRow>('client_messages'),
    read<ComplaintRow>('complaints'),
    read<ClientTireCardRow>('tire_cards'),
    read<ClientStorageRow>('storage_cards', () =>
      fetchSafe<ClientStorageRow>('storage_cards', STORAGE_COLUMNS),
    ),
    read<StaffRow>('employees', () =>
      fetchAll<StaffRow>('employees', 'id,first_name,last_name,role'),
    ),
    optional<RatingRow>('visit_ratings', 'id,rating'),
    optional<PostRow>('posts', 'id,number'),
  ]);
  return {
    clients,
    cars,
    noShows,
    history,
    messages,
    complaints,
    tireCards,
    storage,
    staff,
    ratings,
    posts,
    failed: failed.sort(),
    dbConnected: true,
  };
}

export async function loadKlientyData(now: Date = new Date()): Promise<KlientyData> {
  const todayIso = toMinskMoment(now)?.date ?? now.toISOString().slice(0, 10);
  const rows = await loadKlientyRows().catch(() => emptyKlientyRows({ failed: ['clients'] }));
  return buildKlienty(rows, todayIso);
}

/* ---------- Мутации ---------- */

export type KlientyResult = { ok: true; id: number; at: string } | { ok: false; error: string };

const fail = (error: string): KlientyResult => ({ ok: false, error });

function guard(adminId: number): KlientyResult | null {
  if (!Number.isInteger(adminId) || adminId <= 0)
    return fail('Сессия истекла. Войдите в админку заново.');
  if (storeMode() !== 'supabase') return fail('База данных не подключена, сохранить нельзя.');
  return null;
}

async function patch(path: string, payload: object): Promise<boolean> {
  const rows = await sb<{ id: number }>(path + '&select=id', {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(payload),
  });
  return rows.length > 0;
}

export async function liftClientBlock(
  input: LiftInput,
  adminId: number,
  now: Date = new Date(),
): Promise<KlientyResult> {
  const g = guard(adminId);
  if (g) return g;
  const check = validateLift(input);
  if (!check.ok) return check;
  const id = check.value;
  const payload = liftPayload(adminId, now);
  try {
    const done = await patch('clients?id=eq.' + id + '&online_booking_blocked=eq.true', payload);
    if (done) return { ok: true, id, at: payload.block_lifted_at };
    const [row] = await sb<ClientRow>('clients?select=id,online_booking_blocked&id=eq.' + id);
    return fail(row ? 'Ограничение уже снято. Обновите страницу.' : 'Клиент не найден.');
  } catch {
    return fail('Не удалось снять ограничение. Попробуйте ещё раз.');
  }
}

export async function markComplaintViewed(
  complaintId: number,
  adminId: number,
  now: Date = new Date(),
): Promise<KlientyResult> {
  const g = guard(adminId);
  if (g) return g;
  const check = validateComplaintId(complaintId);
  if (!check.ok) return check;
  const id = check.value;
  try {
    const done = await patch('complaints?id=eq.' + id, COMPLAINT_VIEWED_PAYLOAD);
    return done ? { ok: true, id, at: now.toISOString() } : fail('Жалоба не найдена.');
  } catch {
    return fail('Не удалось отметить жалобу. Попробуйте ещё раз.');
  }
}
