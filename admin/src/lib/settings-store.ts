import { promises as fs } from 'fs';
import path from 'path';
import { storeMode } from './store';

/**
 * Настройки сервиса, цены и допы для раздела «Настройки» админки (план 4.1, 5.1, 5.3).
 *
 * Два режима, как у входа:
 * 1. Supabase, если заданы SUPABASE_URL и SUPABASE_SERVICE_ROLE_KEY. Таблицы service_settings, prices, extras.
 * 2. Локальный тестовый режим без ключей: данные в .admin-local/settings.json.
 *    Если диск только для чтения, данные держатся в памяти процесса, приложение не падает.
 *
 * Цены: при изменении суммы добавляется новая строка в prices с новым valid_from.
 * Старые строки остаются историей. Текущая цена: строка с самым поздним valid_from для типа машины и радиуса.
 */

export const CAR_TYPES = ['Легковая', 'Кроссовер', 'Внедорожник', 'Микроавтобус'] as const;
export const RADII = ['13', '14', '15', '16', '17', '18', '19', '20', '21', '22'] as const;

export interface ServiceSettings {
  id: number | null;
  service_name: string;
  h1: string;
  contacts: string;
  address: string;
  route: string;
  legal_info: string;
  work_hours: string;
  latitude: number | null;
  longitude: number | null;
  posts_count: number | null;
  slot_minutes: number;
  late_cancel_minutes: number | null;
}

export interface PriceCell {
  car_type: string;
  radius: string;
  amount: number;
  valid_from: string;
}

export type PriceUnit = 'set' | 'wheel';

export interface Extra {
  id: number;
  name: string;
  price: number;
  price_from: boolean;
  price_unit: PriceUnit;
  duration_slots: number | null;
  sort_order: number;
  is_active: boolean;
}

export function parsePriceUnit(v: unknown): PriceUnit {
  return v === 'wheel' ? 'wheel' : 'set';
}

export interface BookingRef {
  id: number;
  slot_at: string;
  client_name: string | null;
  car_brand: string | null;
}

/* ---------- showcase: H1 и отложенная длительность слота ---------- */

interface Showcase {
  h1?: string;
  pending_slot?: { minutes: number; from: string };
  [key: string]: unknown;
}

function parseShowcase(raw: string | null | undefined): Showcase {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as unknown;
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Showcase;
  } catch {
    // не JSON: храним исходный текст, чтобы не потерять
  }
  return { _raw: raw };
}

function dumpShowcase(s: Showcase): string | null {
  const keys = Object.keys(s);
  if (keys.length === 0) return null;
  if (keys.length === 1 && typeof s._raw === 'string') return s._raw;
  return JSON.stringify(s);
}

/* ---------- Supabase REST ---------- */

async function sb(pathname: string, init: RequestInit = {}): Promise<Response> {
  const url = process.env.SUPABASE_URL!.replace(/\/$/, '') + '/rest/v1/' + pathname;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const res = await fetch(url, {
    ...init,
    cache: 'no-store',
    headers: {
      apikey: key,
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  if (!res.ok) throw new Error('Supabase: ошибка запроса ' + res.status);
  return res;
}

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/* ---------- локальное хранилище ---------- */

interface LocalData {
  settings: (Omit<ServiceSettings, 'h1'> & { showcase: string | null }) | null;
  prices: Array<PriceCell & { id: number }>;
  extras: Extra[];
  nextPriceId: number;
  nextExtraId: number;
}

const LOCAL_FILE = path.join(process.cwd(), '.admin-local', 'settings.json');

const g = globalThis as unknown as { __viautoSettings?: LocalData };

function emptyLocal(): LocalData {
  return { settings: null, prices: [], extras: [], nextPriceId: 1, nextExtraId: 1 };
}

async function readLocal(): Promise<LocalData> {
  if (g.__viautoSettings) return g.__viautoSettings;
  try {
    g.__viautoSettings = JSON.parse(await fs.readFile(LOCAL_FILE, 'utf8')) as LocalData;
  } catch {
    g.__viautoSettings = emptyLocal();
  }
  return g.__viautoSettings;
}

async function writeLocal(data: LocalData) {
  g.__viautoSettings = data;
  try {
    await fs.mkdir(path.dirname(LOCAL_FILE), { recursive: true });
    await fs.writeFile(LOCAL_FILE, JSON.stringify(data, null, 2));
  } catch {
    // диск только для чтения: остаётся в памяти процесса
  }
}

/* ---------- настройки сервиса ---------- */

interface SettingsRow {
  id: number;
  service_name: string;
  contacts: string;
  address: string;
  route: string | null;
  legal_info: string | null;
  work_hours: string;
  latitude: number | string;
  longitude: number | string;
  posts_count: number;
  slot_minutes: number;
  showcase: string | null;
  late_cancel_minutes: number;
}

function rowToSettings(r: SettingsRow): ServiceSettings {
  const sc = parseShowcase(r.showcase);
  return {
    id: r.id,
    service_name: r.service_name ?? '',
    h1: typeof sc.h1 === 'string' ? sc.h1 : '',
    contacts: r.contacts ?? '',
    address: r.address ?? '',
    route: r.route ?? '',
    legal_info: r.legal_info ?? '',
    work_hours: r.work_hours ?? '',
    latitude: num(r.latitude),
    longitude: num(r.longitude),
    posts_count: num(r.posts_count),
    slot_minutes: num(r.slot_minutes) ?? 30,
    late_cancel_minutes: num(r.late_cancel_minutes),
  };
}

async function readSettingsRow(): Promise<SettingsRow | null> {
  if (storeMode() === 'supabase') {
    const res = await sb('service_settings?select=*&order=id.asc&limit=1');
    const rows = (await res.json()) as SettingsRow[];
    return rows[0] ?? null;
  }
  const d = await readLocal();
  return d.settings ? ({ ...d.settings, id: d.settings.id ?? 1 } as SettingsRow) : null;
}

export async function getSettings(): Promise<ServiceSettings | null> {
  const row = await readSettingsRow();
  return row ? rowToSettings(row) : null;
}

/** Отложенная длительность слота, если она записана и ещё не наступила или уже наступила. */
export async function getPendingSlot(): Promise<{ minutes: number; from: string } | null> {
  const row = await readSettingsRow();
  if (!row) return null;
  const p = parseShowcase(row.showcase).pending_slot;
  if (!p || typeof p.minutes !== 'number' || typeof p.from !== 'string') return null;
  return p;
}

export interface SettingsWrite extends Omit<ServiceSettings, 'id' | 'slot_minutes'> {
  /** Новая действующая длительность слота. */
  slot_minutes: number;
  /** Если задано, длительность slot_minutes начнёт действовать с этого момента, а до этого действует текущая. */
  pending_slot: { minutes: number; from: string } | null;
}

export async function saveSettings(w: SettingsWrite): Promise<void> {
  const prev = await readSettingsRow();
  const sc = parseShowcase(prev?.showcase);
  if (w.h1) sc.h1 = w.h1;
  else delete sc.h1;
  if (w.pending_slot) sc.pending_slot = w.pending_slot;
  else delete sc.pending_slot;

  const body = {
    service_name: w.service_name,
    contacts: w.contacts,
    address: w.address,
    route: w.route || null,
    legal_info: w.legal_info || null,
    work_hours: w.work_hours,
    latitude: w.latitude,
    longitude: w.longitude,
    posts_count: w.posts_count,
    slot_minutes: w.slot_minutes,
    showcase: dumpShowcase(sc),
    late_cancel_minutes: w.late_cancel_minutes,
  };

  if (storeMode() === 'supabase') {
    if (prev) {
      await sb('service_settings?id=eq.' + prev.id, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(body),
      });
    } else {
      await sb('service_settings', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(body),
      });
    }
    return;
  }
  const d = await readLocal();
  d.settings = { id: prev?.id ?? 1, h1: '', ...body } as LocalData['settings'];
  await writeLocal(d);
}

/** Применить отложенную длительность слота, если её срок наступил. */
export async function applyPendingSlotIfDue(now = new Date()): Promise<void> {
  const row = await readSettingsRow();
  if (!row) return;
  const sc = parseShowcase(row.showcase);
  const p = sc.pending_slot;
  if (!p || Date.parse(p.from) > now.getTime()) return;
  delete sc.pending_slot;
  const body = { slot_minutes: p.minutes, showcase: dumpShowcase(sc) };
  if (storeMode() === 'supabase') {
    await sb('service_settings?id=eq.' + row.id, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(body),
    });
    return;
  }
  const d = await readLocal();
  if (d.settings) {
    d.settings.slot_minutes = p.minutes;
    d.settings.showcase = body.showcase;
    await writeLocal(d);
  }
}

/* ---------- цены ---------- */

async function allPrices(): Promise<PriceCell[]> {
  if (storeMode() === 'supabase') {
    const res = await sb('prices?select=car_type,radius,amount,valid_from&order=valid_from.asc,id.asc');
    return ((await res.json()) as Array<Record<string, unknown>>).map((r) => ({
      car_type: String(r.car_type),
      radius: String(r.radius),
      amount: Number(r.amount),
      valid_from: String(r.valid_from),
    }));
  }
  const d = await readLocal();
  return d.prices;
}

/** Текущие цены: для каждой пары тип машины + радиус строка с самым поздним valid_from. */
export async function getCurrentPrices(): Promise<PriceCell[]> {
  const rows = await allPrices();
  const map = new Map<string, PriceCell>();
  for (const r of rows) {
    const k = r.car_type + '|' + r.radius;
    const prev = map.get(k);
    if (!prev || Date.parse(r.valid_from) >= Date.parse(prev.valid_from)) map.set(k, r);
  }
  return [...map.values()];
}

export async function addPrices(cells: Array<{ car_type: string; radius: string; amount: number }>) {
  if (cells.length === 0) return;
  const now = new Date().toISOString();
  if (storeMode() === 'supabase') {
    await sb('prices', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(cells.map((c) => ({ ...c, valid_from: now }))),
    });
    return;
  }
  const d = await readLocal();
  for (const c of cells) d.prices.push({ ...c, id: d.nextPriceId++, valid_from: now });
  await writeLocal(d);
}

/* ---------- допы ---------- */

export async function getExtras(): Promise<Extra[]> {
  if (storeMode() === 'supabase') {
    const res = await sb(
      'extras?select=id,name,price,price_from,price_unit,duration_slots,sort_order,is_active&order=is_active.desc,sort_order.asc,id.asc',
    );
    return ((await res.json()) as Array<Record<string, unknown>>).map((r) => ({
      id: Number(r.id),
      name: String(r.name),
      price: Number(r.price),
      price_from: Boolean(r.price_from),
      price_unit: parsePriceUnit(r.price_unit),
      duration_slots: num(r.duration_slots),
      sort_order: Number(r.sort_order ?? 0),
      is_active: r.is_active !== false,
    }));
  }
  const d = await readLocal();
  return [...d.extras]
    .map((e) => ({
      ...e,
      is_active: e.is_active !== false,
      price_unit: parsePriceUnit(e.price_unit),
    }))
    .sort(
      (a, b) =>
        Number(b.is_active) - Number(a.is_active) || a.sort_order - b.sort_order || a.id - b.id,
    );
}

export async function updateExtra(id: number, patch: Omit<Extra, 'id'>): Promise<void> {
  if (storeMode() === 'supabase') {
    await sb('extras?id=eq.' + id, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(patch),
    });
    return;
  }
  const d = await readLocal();
  d.extras = d.extras.map((e) => (e.id === id ? { ...e, ...patch } : e));
  await writeLocal(d);
}

export async function setExtraActive(id: number, isActive: boolean): Promise<void> {
  if (storeMode() === 'supabase') {
    await sb('extras?id=eq.' + id, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ is_active: isActive }),
    });
    return;
  }
  const d = await readLocal();
  d.extras = d.extras.map((e) => (e.id === id ? { ...e, is_active: isActive } : e));
  await writeLocal(d);
}

export async function insertExtra(e: Omit<Extra, 'id'>): Promise<void> {
  if (storeMode() === 'supabase') {
    await sb('extras', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(e) });
    return;
  }
  const d = await readLocal();
  d.extras.push({ ...e, id: d.nextExtraId++ });
  await writeLocal(d);
}

export async function deleteExtra(
  id: number,
): Promise<{ ok: true } | { ok: false; code?: string }> {
  if (storeMode() === 'supabase') {
    const url = process.env.SUPABASE_URL!.replace(/\/$/, '') + '/rest/v1/extras?id=eq.' + id;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const res = await fetch(url, {
      method: 'DELETE',
      cache: 'no-store',
      headers: {
        apikey: key,
        Authorization: 'Bearer ' + key,
        Prefer: 'return=minimal',
      },
    });
    if (res.ok) return { ok: true };
    const text = await res.text();
    let code: string | undefined;
    try {
      const parsed = JSON.parse(text) as { code?: string };
      code = parsed.code;
    } catch {
      // не JSON
    }
    if (code === '23503' || text.includes('23503') || /foreign key/i.test(text)) {
      return { ok: false, code: '23503' };
    }
    return { ok: false, code };
  }
  const d = await readLocal();
  d.extras = d.extras.filter((e) => e.id !== id);
  await writeLocal(d);
  return { ok: true };
}

/* ---------- записи для предупреждений из 4.1 ---------- */

/** Открытые записи со временем слота в промежутке [from, to). В локальном режиме записей нет. */
export async function openBookingsBetween(from: Date, to: Date | null): Promise<BookingRef[]> {
  if (storeMode() !== 'supabase') return [];
  let q =
    'tire_cards?select=id,slot_at,client_name,car_brand&status=eq.' +
    encodeURIComponent('открыта') +
    '&slot_at=gte.' +
    encodeURIComponent(from.toISOString());
  if (to) q += '&slot_at=lt.' + encodeURIComponent(to.toISOString());
  q += '&order=slot_at.asc&limit=200';
  const res = await sb(q);
  return (await res.json()) as BookingRef[];
}
