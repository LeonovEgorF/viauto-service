/**
 * Серверный слой экрана «Хранение шин» (v2).
 * Читает и меняет storage_cards через Supabase REST. Необязательные колонки
 * определяются на лету: до миграции экран работает, после неё подхватывает их сам.
 */

import { randomUUID } from 'node:crypto';
import { storeMode } from './store';
import { toMinskMoment } from './today-monitor';
import {
  DB_PAY,
  DB_RELEASED,
  DB_STORED,
  INTAKE_COLUMNS,
  MAX_PHOTO_BYTES,
  OPTIONAL_COLUMNS,
  RENEWAL_COLUMNS,
  buildHranenieData,
  emptyHranenieRows,
  extendPaidUntil,
  fitPayload,
  isReleasedRow,
  isStoredRow,
  normalizeCell,
  phoneKey,
  readRenewals,
  toDateIso,
  validateDetails,
  validateIntake,
  validateRelease,
  validateRenewal,
  type DetailsInput,
  type HranenieBookingRow,
  type HranenieData,
  type HranenieRow,
  type HranenieRows,
  type IntakeInput,
  type OptionalColumn,
  type Payment,
  type ReleaseInput,
  type RenewalInput,
  type RenewalRecord,
} from './hranenie';

export * from './hranenie';

const PAGE = 1000;
const MAX_PAGES = 20;
export const PHOTO_BUCKET = 'storage-photos';

class SbError extends Error {
  constructor(
    readonly status: number,
    readonly body: string,
  ) {
    super('Supabase: ошибка запроса ' + status);
  }
}

const base = () => process.env.SUPABASE_URL!.replace(/\/$/, '');
const auth = () => {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  return { apikey: key, Authorization: 'Bearer ' + key };
};

async function sb(pathname: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(base() + '/rest/v1/' + pathname, {
    ...init,
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
    headers: { ...auth(), 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  if (!res.ok) throw new SbError(res.status, await res.text().catch(() => ''));
  return res;
}

async function rowsOf<T>(res: Response): Promise<T[]> {
  const rows: unknown = await res.json();
  if (!Array.isArray(rows)) throw new Error('Supabase: неожиданный ответ');
  return rows as T[];
}

async function fetchAll<T>(query: string): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const batch = await rowsOf<T>(await sb(query + '&limit=' + PAGE + '&offset=' + page * PAGE));
    out.push(...batch);
    if (batch.length < PAGE) return out;
  }
  throw new Error('Supabase: слишком много строк');
}

async function quiet<T>(load: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await load();
  } catch {
    return fallback;
  }
}

const eq = (v: string) => 'eq.' + encodeURIComponent(v);

/* ---------- Схема ---------- */

async function probe(cols: readonly string[]): Promise<boolean> {
  try {
    await sb('storage_cards?select=' + cols.join(',') + '&limit=0');
    return true;
  } catch (e) {
    if (e instanceof SbError && e.status === 400) return false;
    throw e;
  }
}

/** Какие необязательные колонки уже есть в storage_cards. */
export async function detectColumns(sample?: HranenieRow): Promise<OptionalColumn[]> {
  if (sample)
    return OPTIONAL_COLUMNS.filter((c) => Object.prototype.hasOwnProperty.call(sample, c));
  if (await probe(OPTIONAL_COLUMNS)) return [...OPTIONAL_COLUMNS];
  const flags = await Promise.all(OPTIONAL_COLUMNS.map((c) => probe([c])));
  return OPTIONAL_COLUMNS.filter((_, i) => flags[i]);
}

const hasAll = (cols: readonly OptionalColumn[], need: readonly OptionalColumn[]) =>
  need.every((c) => cols.includes(c));

/* ---------- Чтение ---------- */

async function openShiftId(): Promise<number | null> {
  const rows = await rowsOf<{ id: number }>(
    await sb('brigade_shifts?select=id&status=' + eq('открыта') + '&order=id.desc&limit=1'),
  );
  return rows[0]?.id ?? null;
}

async function todayBookings(todayIso: string): Promise<HranenieBookingRow[]> {
  return rowsOf<HranenieBookingRow>(
    await sb(
      'tire_cards?select=id,slot_at,status,cancelled_at,client_id,client_phone,storage_card_id' +
        '&status=' +
        eq('открыта') +
        '&slot_at=gte.' +
        encodeURIComponent(todayIso + 'T00:00:00+03:00') +
        '&slot_at=lte.' +
        encodeURIComponent(todayIso + 'T23:59:59+03:00') +
        '&limit=500',
    ),
  );
}

async function tariffBase(): Promise<number | null> {
  const rows = await rowsOf<{ name: string; price: number | string; price_unit?: string }>(
    await sb(
      'extras?select=name,price,price_unit&is_active=is.true&order=sort_order.asc&limit=200',
    ),
  );
  const hit = rows.find((r) => /хранени/i.test(r.name ?? ''));
  const price = Number(hit?.price);
  if (!hit || !Number.isFinite(price) || price <= 0) return null;
  return hit.price_unit === 'wheel' ? price * 4 : price;
}

export async function loadHranenieRows(todayIso: string): Promise<HranenieRows> {
  if (storeMode() !== 'supabase') return emptyHranenieRows({ dbConnected: false });
  let cards: HranenieRow[];
  try {
    cards = await fetchAll<HranenieRow>('storage_cards?select=*&order=id.desc');
  } catch {
    return emptyHranenieRows({ failed: true });
  }
  const [columns, bookings, tariff, shift] = await Promise.all([
    quiet(() => detectColumns(cards[0]), [] as OptionalColumn[]),
    cards.some(isStoredRow) ? quiet(() => todayBookings(todayIso), []) : [],
    quiet(tariffBase, null),
    quiet(openShiftId, null),
  ]);
  return emptyHranenieRows({ cards, columns, bookings, tariffBase: tariff, openShiftId: shift });
}

export function hranenieToday(now: Date = new Date()): string {
  return toMinskMoment(now)?.date ?? now.toISOString().slice(0, 10);
}

async function signPhotos(paths: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!paths.length) return out;
  const res = await fetch(base() + '/storage/v1/object/sign/' + PHOTO_BUCKET, {
    method: 'POST',
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
    headers: { ...auth(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn: 3600, paths }),
  });
  if (!res.ok) return out;
  const list = (await res.json()) as Array<{ path?: string; signedURL?: string | null }>;
  for (const x of Array.isArray(list) ? list : []) {
    if (x.path && x.signedURL) out.set(x.path, base() + '/storage/v1' + x.signedURL);
  }
  return out;
}

export async function loadHranenieData(now: Date = new Date()): Promise<HranenieData> {
  const todayIso = hranenieToday(now);
  const rows = await loadHranenieRows(todayIso).catch(() => emptyHranenieRows({ failed: true }));
  const data = buildHranenieData(rows, todayIso);
  const paths = data.sets.flatMap((s) => s.photos.filter((p) => !p.url).map((p) => p.path));
  if (paths.length) {
    const signed = await quiet(() => signPhotos(paths.slice(0, 1000)), new Map<string, string>());
    for (const s of data.sets) for (const p of s.photos) p.url ??= signed.get(p.path) ?? null;
  }
  return data;
}

/* ---------- Запись ---------- */

export type HranenieResult =
  { ok: true; id: number; inKassa?: boolean; paidUntil?: string } | { ok: false; error: string };

const fail = (error: string): HranenieResult => ({ ok: false, error });
const NOT_MIGRATED =
  'В базе пока не хватает полей для хранения. Нужно обновить схему базы, данные не записаны.';
const STALE = 'Комплект уже изменили. Обновите страницу.';

function guard(adminId: number): HranenieResult | null {
  if (!Number.isInteger(adminId) || adminId <= 0)
    return fail('Сессия истекла. Войдите в админку заново.');
  if (storeMode() !== 'supabase') return fail('База данных не подключена, сохранить нельзя.');
  return null;
}

async function getCard(id: number): Promise<HranenieRow | undefined> {
  const [row] = await rowsOf<HranenieRow>(await sb('storage_cards?select=*&id=eq.' + id));
  return row;
}

async function cellTaken(cell: string, exceptId?: number): Promise<boolean> {
  const rows = await rowsOf<{ id: number; cell?: string | null }>(
    await sb(
      'storage_cards?select=id,cell&status=' + eq(DB_STORED) + '&cell=not.is.null&limit=5000',
    ),
  );
  return rows.some((r) => r.id !== exceptId && normalizeCell(r.cell) === cell);
}

async function patchCard(filter: string, payload: Record<string, unknown>): Promise<boolean> {
  const rows = await rowsOf<{ id: number }>(
    await sb('storage_cards?' + filter + '&select=id', {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(payload),
    }),
  );
  return rows.length > 0;
}

function payFields(p: Payment) {
  return {
    payment_marked: true,
    payment_method: DB_PAY[p.method],
    payment_amount: p.amount,
    paid_cash: p.cash,
    paid_terminal: p.card,
  };
}

const isConflict = (e: unknown) => e instanceof SbError && e.status === 409;

/* ---------- Фото ---------- */

export function decodePhoto(
  dataUrl: unknown,
): { bytes: Uint8Array; type: string; ext: string } | null {
  if (typeof dataUrl !== 'string' || dataUrl.length > MAX_PHOTO_BYTES * 1.4 + 64) return null;
  const m = dataUrl.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  const bytes = new Uint8Array(Buffer.from(m[2], 'base64'));
  if (!bytes.length || bytes.length > MAX_PHOTO_BYTES) return null;
  const b = bytes;
  const jpeg = b[0] === 0xff && b[1] === 0xd8;
  const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const webp =
    String.fromCharCode(...b.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...b.slice(8, 12)) === 'WEBP';
  if (m[1] === 'jpeg' && jpeg) return { bytes, type: 'image/jpeg', ext: 'jpg' };
  if (m[1] === 'png' && png) return { bytes, type: 'image/png', ext: 'png' };
  if (m[1] === 'webp' && webp) return { bytes, type: 'image/webp', ext: 'webp' };
  return null;
}

async function uploadPhoto(p: { bytes: Uint8Array; type: string; ext: string }): Promise<string> {
  const path = 'intake/' + randomUUID() + '.' + p.ext;
  const res = await fetch(base() + '/storage/v1/object/' + PHOTO_BUCKET + '/' + path, {
    method: 'POST',
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
    headers: { ...auth(), 'Content-Type': p.type },
    body: Buffer.from(p.bytes),
  });
  if (!res.ok) throw new Error('photo upload');
  return path;
}

async function dropPhotos(paths: string[]) {
  if (!paths.length) return;
  await fetch(base() + '/storage/v1/object/' + PHOTO_BUCKET, {
    method: 'DELETE',
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
    headers: { ...auth(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ prefixes: paths }),
  }).catch(() => null);
}

async function findClientId(phone: string): Promise<number | null> {
  const key = phoneKey(phone);
  if (!key) return null;
  const rows = await rowsOf<{ id: number; phone: string }>(
    await sb('clients?select=id,phone&phone=like.*' + key.slice(-2) + '&limit=1000'),
  );
  return rows.find((r) => phoneKey(r.phone) === key)?.id ?? null;
}

/* ---------- Приёмка ---------- */

export async function createStorageSet(
  input: IntakeInput,
  adminId: number,
  now: Date = new Date(),
): Promise<HranenieResult> {
  const g = guard(adminId);
  if (g) return g;
  const check = validateIntake(input, hranenieToday(now));
  if (!check.ok) return check;
  const v = check.value;
  const photos = v.photos.map(decodePhoto);
  if (photos.some((p) => !p)) return fail('Фото не удалось прочитать. Выберите JPG, PNG или WebP.');

  const uploaded: string[] = [];
  try {
    const cols = await detectColumns();
    if (!hasAll(cols, INTAKE_COLUMNS)) return fail(NOT_MIGRATED);
    if (photos.length && !cols.includes('photos')) return fail(NOT_MIGRATED);
    if (await cellTaken(v.cell)) return fail('Ячейка ' + v.cell + ' уже занята. Выберите другую.');
    const [shift, clientId] = await Promise.all([
      openShiftId(),
      quiet(() => findClientId(v.phone), null),
    ]);
    try {
      for (const p of photos) uploaded.push(await uploadPhoto(p!));
    } catch {
      await dropPhotos(uploaded);
      return fail('Не удалось загрузить фото. Попробуйте ещё раз или примите комплект без фото.');
    }
    const payload = fitPayload(
      {
        contact_name: v.client,
        contact_phone: v.phone,
        client_id: clientId,
        tire_size: 'R' + v.radius,
        source: 'мастер',
        status: DB_STORED,
        tires_marked: true,
        ...payFields(v.payment),
        payment_brigade_shift_id: shift,
        created_at: now.toISOString(),
        created_by: adminId,
        accepted_by: adminId,
        cell: v.cell,
        car_model: v.car,
        car_plate: v.plate || null,
        season: v.season,
        with_rims: v.withRims,
        qty: v.qty,
        term_months: v.term,
        paid_until: v.paidUntil,
        photos: uploaded.map((path, i) => ({ path, label: 'Фото состояния ' + (i + 1) })),
      },
      cols,
    );
    const [row] = await rowsOf<{ id: number }>(
      await sb('storage_cards?select=id', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(payload),
      }),
    );
    if (!row) throw new Error('no row');
    return { ok: true, id: row.id, inKassa: shift !== null, paidUntil: v.paidUntil };
  } catch (e) {
    await dropPhotos(uploaded);
    if (isConflict(e)) return fail('Ячейка ' + v.cell + ' уже занята. Выберите другую.');
    return fail('Не удалось принять комплект. Попробуйте ещё раз.');
  }
}

/* ---------- Продление ---------- */

export async function renewStorageSet(
  input: RenewalInput,
  adminId: number,
  now: Date = new Date(),
): Promise<HranenieResult> {
  const g = guard(adminId);
  if (g) return g;
  const check = validateRenewal(input);
  if (!check.ok) return check;
  const { id, months, payment } = check.value;
  try {
    const row = await getCard(id);
    if (!row) return fail('Комплект не найден.');
    if (!isStoredRow(row)) return fail('Продлить можно только комплект на складе.');
    const cols = await detectColumns(row);
    if (!hasAll(cols, RENEWAL_COLUMNS)) return fail(NOT_MIGRATED);
    const current = toDateIso(row.paid_until);
    if ((input.expectedUntil ?? null) !== current) return fail(STALE);
    const shift = await openShiftId();
    const until = extendPaidUntil(current, hranenieToday(now), months);
    const at = now.toISOString();
    const record: RenewalRecord = {
      at,
      months,
      from: current,
      until,
      amount: payment.amount,
      method: DB_PAY[payment.method],
      cash: payment.cash,
      card: payment.card,
      shift_id: shift,
      by: adminId,
    };
    const lock = row.paid_until ? 'paid_until=' + eq(String(row.paid_until)) : 'paid_until=is.null';
    const done = await patchCard(
      'id=eq.' + id + '&status=' + eq(row.status) + '&' + lock,
      fitPayload(
        { paid_until: until, renewed_at: at, renewals: [...readRenewals(row.renewals), record] },
        cols,
      ),
    );
    if (!done) return fail(STALE);
    return { ok: true, id, inKassa: shift !== null, paidUntil: until };
  } catch {
    return fail('Не удалось сохранить продление. Попробуйте ещё раз.');
  }
}

/* ---------- Выдача ---------- */

export async function releaseStorageSet(
  input: ReleaseInput,
  adminId: number,
  now: Date = new Date(),
): Promise<HranenieResult> {
  const g = guard(adminId);
  if (g) return g;
  const check = validateRelease(input);
  if (!check.ok) return check;
  const id = check.value;
  try {
    const row = await getCard(id);
    if (!row) return fail('Комплект не найден.');
    if (isReleasedRow(row)) return fail('Этот комплект уже выдан.');
    if (!isStoredRow(row)) return fail('Выдать можно только комплект на складе.');
    const done = await patchCard('id=eq.' + id + '&status=' + eq(row.status), {
      status: DB_RELEASED,
      handover_marked: true,
      closed_at: now.toISOString(),
      closed_by: adminId,
    });
    return done ? { ok: true, id } : fail(STALE);
  } catch {
    return fail('Не удалось оформить выдачу. Попробуйте ещё раз.');
  }
}

/* ---------- Ячейка и заметка ---------- */

export async function updateStorageDetails(
  input: DetailsInput,
  adminId: number,
): Promise<HranenieResult> {
  const g = guard(adminId);
  if (g) return g;
  const check = validateDetails(input);
  if (!check.ok) return check;
  const { id, ...fields } = check.value;
  try {
    const row = await getCard(id);
    if (!row) return fail('Комплект не найден.');
    if (!isStoredRow(row)) return fail('Изменить можно только комплект на складе.');
    const cols = await detectColumns(row);
    if (!hasAll(cols, Object.keys(fields) as OptionalColumn[])) return fail(NOT_MIGRATED);
    if (fields.cell && (await cellTaken(fields.cell, id)))
      return fail('Ячейка ' + fields.cell + ' уже занята. Выберите другую.');
    const done = await patchCard('id=eq.' + id + '&status=' + eq(row.status), fields);
    return done ? { ok: true, id } : fail(STALE);
  } catch (e) {
    if (isConflict(e)) return fail('Ячейка уже занята. Выберите другую.');
    return fail('Не удалось сохранить изменения. Попробуйте ещё раз.');
  }
}
