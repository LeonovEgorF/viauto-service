/**
 * Чистые расчёты экрана «Хранение шин» (v2): статусы, KPI, поиск и фильтры,
 * тариф, продление и оплата. Без fs и обращений к БД, модуль безопасен на клиенте.
 */

import { parseAmount } from './kassa';
import { composePhone, digitsOnly, parseStoredPhone, phoneError } from './phone';
import {
  formatMinutes,
  formatMoney,
  pluralWord,
  round2,
  splitPayment,
  toMinskMoment,
  type PaymentKind,
  readRenewals,
  type StorageCardRow,
} from './today-monitor';

export { readRenewals, renewalPaymentRows, type RenewalRecord } from './today-monitor';

/* ---------- Сырые строки ---------- */

/** Необязательные колонки storage_cards: читаются и пишутся, когда есть в схеме. */
export const OPTIONAL_COLUMNS = [
  'cell',
  'car_model',
  'car_plate',
  'season',
  'with_rims',
  'qty',
  'term_months',
  'paid_until',
  'photos',
  'renewals',
  'renewed_at',
  'notes',
] as const;
export type OptionalColumn = (typeof OPTIONAL_COLUMNS)[number];

/** Без этих колонок приёмка потеряла бы данные формы. */
export const INTAKE_COLUMNS: OptionalColumn[] = [
  'cell',
  'car_model',
  'car_plate',
  'season',
  'with_rims',
  'qty',
  'paid_until',
];
export const RENEWAL_COLUMNS: OptionalColumn[] = ['paid_until', 'renewals', 'renewed_at'];

export interface HranenieRow extends StorageCardRow {
  car_model?: string | null;
  car_plate?: string | null;
  season?: string | null;
  with_rims?: boolean | null;
  qty?: number | null;
  term_months?: number | null;
  photos?: unknown;
  renewals?: unknown;
  renewed_at?: string | null;
  notes?: string | null;
}

export interface HranenieBookingRow {
  id: number;
  slot_at?: string | null;
  status?: string | null;
  cancelled_at?: string | null;
  client_id?: number | null;
  client_phone?: string | null;
  storage_card_id?: number | null;
}

export interface HranenieRows {
  cards: HranenieRow[];
  bookings: HranenieBookingRow[];
  columns: OptionalColumn[];
  tariffBase: number | null;
  openShiftId: number | null;
  failed: boolean;
  dbConnected: boolean;
}

export function emptyHranenieRows(p: Partial<HranenieRows> = {}): HranenieRows {
  return {
    cards: [],
    bookings: [],
    columns: [],
    tariffBase: null,
    openShiftId: null,
    failed: false,
    dbConnected: true,
    ...p,
  };
}

export const DB_STORED = 'шины приняты';
export const DB_RELEASED = 'закрыта';

export function isStoredRow(row: Pick<StorageCardRow, 'status'>): boolean {
  return ['шины приняты', 'stored', 'booked_out', 'overdue'].includes(row.status);
}

export function isReleasedRow(row: Pick<StorageCardRow, 'status'>): boolean {
  return ['закрыта', 'issued', 'released'].includes(row.status);
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
}

/* ---------- Даты ---------- */

export function isIsoDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + 'T12:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function toDateIso(raw: unknown): string | null {
  const v = str(raw);
  if (!v) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return isIsoDate(v) ? v : null;
  return toMinskMoment(v)?.date ?? null;
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to + 'T12:00:00Z') - Date.parse(from + 'T12:00:00Z')) / 86400000);
}

/** Прибавляет месяцы, прижимая конец месяца: 31.08 + 6 = 28.02. */
export function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1, 12));
  const last = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
}

export function formatRuDate(iso: string | null): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return d + '.' + m + '.' + y;
}

export function parseRuDate(raw: string): string | null {
  const m = String(raw ?? '')
    .trim()
    .match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (!m) return null;
  const iso = m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
  return isIsoDate(iso) ? iso : null;
}

const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

export function formatShortDate(iso: string | null): string {
  if (!iso) return '';
  const [, m, d] = iso.split('-').map(Number);
  return d + ' ' + MONTHS[m - 1];
}

/* ---------- Справочники ---------- */

export const RADII = [13, 14, 15, 16, 17, 18, 19, 20, 21, 22] as const;
export const TERMS = [3, 6, 12] as const;
export type Term = (typeof TERMS)[number];

export type Season = 'winter' | 'summer' | 'all';
export const SEASONS: Array<{ id: Season; label: string }> = [
  { id: 'winter', label: 'Зима' },
  { id: 'summer', label: 'Лето' },
  { id: 'all', label: 'Всесезон' },
];

export function parseSeason(raw: unknown): Season | null {
  const v = str(raw).toLowerCase();
  if (v === 'winter' || v === 'зима') return 'winter';
  if (v === 'summer' || v === 'лето') return 'summer';
  if (v === 'all' || v === 'all_season' || v === 'всесезон') return 'all';
  return null;
}

export function seasonLabel(s: Season | null): string {
  return SEASONS.find((x) => x.id === s)?.label ?? '';
}

export function rimsLabel(v: boolean | null): string {
  return v === null ? '' : v ? 'На дисках' : 'Без дисков';
}

/** «R18», «18», «225/45 R18» -> 18. */
export function parseRadius(raw: unknown): number | null {
  const v = str(raw);
  const m = v.match(/r\s*(\d{2})/i) ?? v.match(/^(\d{2})$/);
  const n = m ? Number(m[1]) : NaN;
  return n >= 13 && n <= 22 ? n : null;
}

export function setsWord(n: number): string {
  return pluralWord(n, 'комплект', 'комплекта', 'комплектов');
}

export function setsCount(n: number): string {
  return n + ' ' + setsWord(n);
}

export function byn(n: number): string {
  return formatMoney(n) + '\u00a0BYN';
}

export function normalizeCell(raw: unknown): string {
  return str(raw).toUpperCase().replace(/\s+/g, '');
}

export function normalizePlate(raw: unknown): string {
  return str(raw).toUpperCase().replace(/\s+/g, ' ');
}

export function phoneKey(raw: unknown): string {
  const d = digitsOnly(str(raw));
  return d.length >= 7 ? d.slice(-9) : '';
}

export function telHref(raw: string): string {
  const d = digitsOnly(raw);
  return d ? 'tel:+' + d : '';
}

/* ---------- Тариф ---------- */

/** [шины 6 мес, на дисках 6 мес, шины 12 мес, на дисках 12 мес] за комплект из 4. */
const TARIFF: Record<number, [number, number, number, number]> = {
  13: [60, 70, 105, 120],
  14: [60, 70, 105, 120],
  15: [60, 70, 105, 120],
  16: [65, 75, 115, 130],
  17: [65, 75, 115, 130],
  18: [70, 80, 125, 140],
  19: [80, 90, 140, 160],
  20: [80, 90, 140, 160],
  21: [90, 105, 160, 185],
  22: [90, 105, 160, 185],
};

export function storagePrice(
  radius: number | null,
  withRims: boolean | null,
  months: Term,
  qty = 4,
  tariffBase: number | null = null,
): number {
  const t = TARIFF[radius ?? 18] ?? TARIFF[18];
  const six = withRims ? t[1] : t[0];
  const twelve = withRims ? t[3] : t[2];
  let price = months === 12 ? twelve : months === 6 ? six : Math.round((six * 5) / 9 / 5) * 5;
  if (tariffBase && tariffBase > 0) price = Math.round((price * tariffBase) / TARIFF[18][0]);
  const n = Number.isFinite(qty) && qty > 0 ? qty : 4;
  return round2(Math.round((price * n) / 4));
}

/** Ближайший тарифный срок по датам. */
export function inferTerm(fromIso: string, untilIso: string): Term {
  const days = daysBetween(fromIso, untilIso);
  if (days <= 120) return 3;
  if (days <= 240) return 6;
  return 12;
}

/** Продление считается от конца оплаченного срока, а при просрочке от сегодня. */
export function extendPaidUntil(paidUntil: string | null, todayIso: string, months: Term): string {
  const base = paidUntil && paidUntil >= todayIso ? paidUntil : todayIso;
  return addMonths(base, months);
}

/* ---------- Оплата ---------- */

export type PayMethod = PaymentKind;
export const PAY_METHODS: Array<{ id: PayMethod; label: string }> = [
  { id: 'card', label: 'Карта' },
  { id: 'cash', label: 'Наличные' },
  { id: 'mixed', label: 'Смешанная' },
];
export const DB_PAY: Record<PayMethod, string> = {
  cash: 'нал',
  card: 'безнал',
  mixed: 'смешанная',
};

export function payLabel(p: { method: PayMethod | null; cash: number; card: number }): string {
  if (p.method === 'cash') return 'Наличные';
  if (p.method === 'card') return 'Карта';
  if (p.method === 'mixed') return 'Смешанная ' + formatMoney(p.cash) + '+' + formatMoney(p.card);
  return 'Оплата не указана';
}

export function halfSplit(total: number): { cash: number; card: number } {
  const t = round2(Math.max(0, total));
  const cash = Math.floor(t / 2);
  return { cash, card: round2(t - cash) };
}

/** Автодополнение второй части смешанной оплаты. */
export function complementMixed(
  total: number,
  edited: 'cash' | 'card',
  value: number,
): { cash: number; card: number } {
  const t = round2(Math.max(0, total));
  const v = round2(Math.min(t, Math.max(0, Number.isFinite(value) ? value : 0)));
  const rest = round2(t - v);
  return edited === 'cash' ? { cash: v, card: rest } : { cash: rest, card: v };
}

export interface PaymentInput {
  amount: string | number;
  method: PayMethod;
  cash?: string | number;
  card?: string | number;
}

export interface Payment {
  amount: number;
  method: PayMethod;
  cash: number;
  card: number;
}

export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

export const MAX_STORAGE_AMOUNT = 100000;

export function validatePayment(input: PaymentInput): Checked<Payment> {
  const amount = parseAmount(input?.amount ?? '');
  if (amount === null || amount <= 0 || amount > MAX_STORAGE_AMOUNT)
    return { ok: false, error: 'Укажите сумму оплаты больше нуля.' };
  const method = input.method;
  if (method === 'cash') return { ok: true, value: { amount, method, cash: amount, card: 0 } };
  if (method === 'card') return { ok: true, value: { amount, method, cash: 0, card: amount } };
  if (method !== 'mixed') return { ok: false, error: 'Выберите способ оплаты.' };
  const cash = parseAmount(input.cash ?? '');
  const card = parseAmount(input.card ?? '');
  if (cash === null || card === null)
    return { ok: false, error: 'Укажите суммы наличных и карты.' };
  if (cash <= 0 || card <= 0)
    return { ok: false, error: 'Для смешанной оплаты нужны и наличные, и карта.' };
  if (round2(cash + card) !== amount)
    return { ok: false, error: 'Наличные и карта вместе должны дать ' + byn(amount) + '.' };
  return { ok: true, value: { amount, method, cash, card } };
}

/* ---------- Модель комплекта ---------- */

export type SetStatus = 'stored' | 'expiring' | 'overdue' | 'released';
export const EXPIRING_DAYS = 14;

export const STATUS_LABELS: Record<SetStatus, string> = {
  stored: 'На складе',
  expiring: 'Скоро истекает',
  overdue: 'Просрочено',
  released: 'Выдано',
};

export function computeStatus(
  released: boolean,
  paidUntil: string | null,
  todayIso: string,
): SetStatus {
  if (released) return 'released';
  if (!paidUntil) return 'stored';
  const left = daysBetween(todayIso, paidUntil);
  if (left < 0) return 'overdue';
  if (left <= EXPIRING_DAYS) return 'expiring';
  return 'stored';
}

export interface SetPayment {
  kind: 'intake' | 'renewal';
  date: string | null;
  amount: number;
  method: PayMethod | null;
  cash: number;
  card: number;
  inKassa: boolean;
  months: number | null;
}

export interface SetPhoto {
  path: string;
  url: string | null;
  label: string;
}

export interface StorageSet {
  id: number;
  cell: string;
  car: string;
  plate: string;
  client: string;
  phone: string;
  radius: number | null;
  season: Season | null;
  withRims: boolean | null;
  qty: number | null;
  termMonths: number | null;
  acceptedAt: string | null;
  paidUntil: string | null;
  releasedAt: string | null;
  renewedAt: string | null;
  status: SetStatus;
  daysLeft: number | null;
  bookedAt: string | null;
  payments: SetPayment[];
  lastPayment: SetPayment | null;
  photos: SetPhoto[];
  notes: string;
}

export function readPhotos(raw: unknown): SetPhoto[] {
  if (!Array.isArray(raw)) return [];
  const out: SetPhoto[] = [];
  raw.forEach((p, i) => {
    const o = (typeof p === 'string' ? { path: p } : p) as Record<string, unknown> | null;
    if (!o || typeof o !== 'object') return;
    const path = str(o.path) || str(o.url);
    if (!path) return;
    out.push({
      path,
      url: /^https:\/\//.test(path) ? path : null,
      label: str(o.label) || 'Фото состояния ' + (i + 1),
    });
  });
  return out;
}

function bookingFor(row: HranenieRow, bookings: HranenieBookingRow[], todayIso: string) {
  const phone = phoneKey(row.contact_phone);
  let best: number | null = null;
  for (const b of bookings) {
    if (b.cancelled_at || (b.status && b.status !== 'открыта')) continue;
    const when = toMinskMoment(b.slot_at);
    if (!when || when.date !== todayIso) continue;
    const hit =
      (b.storage_card_id != null && b.storage_card_id === row.id) ||
      (row.client_id != null && b.client_id === row.client_id) ||
      (phone !== '' && phoneKey(b.client_phone) === phone);
    if (hit && (best === null || when.minutes < best)) best = when.minutes;
  }
  return best === null ? null : formatMinutes(best);
}

export function toStorageSet(
  row: HranenieRow,
  todayIso: string,
  bookings: HranenieBookingRow[] = [],
): StorageSet | null {
  const released = isReleasedRow(row);
  if (!released && !isStoredRow(row)) return null;
  const paidUntil = toDateIso(row.paid_until ?? row.storage_until ?? row.expires_at);
  const acceptedAt = toDateIso(row.created_at);
  const payments: SetPayment[] = [];
  if (row.payment_marked) {
    const p = splitPayment(
      row.payment_method,
      row.payment_amount,
      row.paid_cash,
      row.paid_terminal,
    );
    if (p.total > 0)
      payments.push({
        kind: 'intake',
        date: acceptedAt,
        amount: p.total,
        method: p.kind,
        cash: p.cash,
        card: p.card,
        inKassa: row.payment_brigade_shift_id != null,
        months: row.term_months ?? null,
      });
  }
  for (const r of readRenewals(row.renewals)) {
    const p = splitPayment(r.method, r.amount, r.cash, r.card);
    payments.push({
      kind: 'renewal',
      date: toDateIso(r.at),
      amount: p.total,
      method: p.kind,
      cash: p.cash,
      card: p.card,
      inKassa: r.shift_id !== null,
      months: r.months || null,
    });
  }
  const status = computeStatus(released, paidUntil, todayIso);
  return {
    id: row.id,
    cell: normalizeCell(row.cell),
    car: str(row.car_model) || str(row.tire_brand),
    plate: normalizePlate(row.car_plate),
    client: str(row.contact_name),
    phone: str(row.contact_phone),
    radius: parseRadius(row.tire_size),
    season: parseSeason(row.season),
    withRims: typeof row.with_rims === 'boolean' ? row.with_rims : null,
    qty: typeof row.qty === 'number' && row.qty > 0 ? row.qty : null,
    termMonths: row.term_months ?? null,
    acceptedAt,
    paidUntil,
    releasedAt: released ? toDateIso(row.closed_at) : null,
    renewedAt: toDateIso(row.renewed_at),
    status,
    daysLeft: paidUntil ? daysBetween(todayIso, paidUntil) : null,
    bookedAt: released ? null : bookingFor(row, bookings, todayIso),
    payments,
    lastPayment: payments[payments.length - 1] ?? null,
    photos: readPhotos(row.photos),
    notes: str(row.notes),
  };
}

export type Tone = 'ok' | 'warn' | 'bad' | 'acc' | 'muted';

export function statusView(s: StorageSet): { text: string; tone: Tone } {
  if (s.status === 'released')
    return {
      text: s.releasedAt ? 'Выдано ' + formatShortDate(s.releasedAt) : 'Выдано',
      tone: 'muted',
    };
  if (s.status === 'overdue')
    return { text: 'Просрочено ' + -(s.daysLeft ?? 0) + ' дн.', tone: 'bad' };
  if (s.status === 'expiring')
    return {
      text: s.daysLeft === 0 ? 'Истекает сегодня' : 'Истекает через ' + s.daysLeft + ' дн.',
      tone: 'warn',
    };
  if (s.bookedAt) return { text: 'Записан сегодня ' + s.bookedAt, tone: 'acc' };
  if (!s.paidUntil) return { text: 'Срок не указан', tone: 'muted' };
  return { text: 'На хранении', tone: 'ok' };
}

export function untilShort(s: StorageSet): string {
  if (s.status === 'released')
    return s.releasedAt ? 'выдан ' + formatShortDate(s.releasedAt) : 'выдан';
  return s.paidUntil ? 'до ' + formatShortDate(s.paidUntil) : 'без срока';
}

export function setTitle(s: Pick<StorageSet, 'car' | 'client'>): string {
  return s.car || s.client || 'Комплект';
}

export function setSpecs(s: StorageSet): string[] {
  return [s.radius ? 'R' + s.radius : '', seasonLabel(s.season), rimsLabel(s.withRims)].filter(
    Boolean,
  );
}

export function shiftLink(s: StorageSet): string {
  if (s.status === 'released')
    return s.cell ? 'Ячейка ' + s.cell + ' освобождена' : 'Комплект в архиве';
  if (s.bookedAt)
    return (
      'Мастер увидит метку «' +
      (s.cell ? 'Склад ' + s.cell : 'Шины на складе') +
      '» в записи на ' +
      s.bookedAt
    );
  if (s.status === 'overdue') return 'В «Сегодня»: просрочка на контроле · напомнить клиенту';
  if (s.status === 'expiring') return 'До конца срока меньше 2 недель · стоит напомнить клиенту';
  if (!s.paidUntil) return 'Укажите срок через продление, чтобы «Сегодня» следило за ним';
  return 'Срок хранения в норме';
}

export function reminderText(s: StorageSet): string {
  const what = 'комплект шин' + (s.car ? ' (' + s.car + ')' : '');
  const when =
    s.status === 'overdue'
      ? 'срок хранения истёк ' + formatRuDate(s.paidUntil)
      : 'срок хранения заканчивается ' + formatRuDate(s.paidUntil);
  return (
    'Здравствуйте' +
    (s.client ? ', ' + s.client : '') +
    '! Это ВиАвто. Ваш ' +
    what +
    ': ' +
    when +
    '. Можно продлить хранение или записаться на замену.'
  );
}

const ORDER: Record<SetStatus, number> = { overdue: 0, expiring: 1, stored: 2, released: 3 };

export function sortSets(sets: StorageSet[]): StorageSet[] {
  return [...sets].sort((a, b) => {
    if (a.status !== b.status) return ORDER[a.status] - ORDER[b.status];
    if (a.status === 'released')
      return (b.releasedAt ?? '').localeCompare(a.releasedAt ?? '') || b.id - a.id;
    if (!!a.bookedAt !== !!b.bookedAt && a.status === 'stored') return a.bookedAt ? -1 : 1;
    return (a.paidUntil ?? '9999').localeCompare(b.paidUntil ?? '9999') || a.id - b.id;
  });
}

/* ---------- Фильтры и поиск ---------- */

export type SetFilter = 'active' | 'overdue' | 'expiring' | 'released';
export const SET_FILTERS: Array<{ id: SetFilter; label: string }> = [
  { id: 'active', label: 'На хранении' },
  { id: 'overdue', label: 'Просрочено' },
  { id: 'expiring', label: 'Истекает' },
  { id: 'released', label: 'Выдано' },
];

export function matchesFilter(s: StorageSet, f: SetFilter): boolean {
  return f === 'active' ? s.status !== 'released' : s.status === f;
}

const fold = (v: string) => v.toLowerCase().replace(/ё/g, 'е');
const compact = (v: string) => fold(v).replace(/[\s\-()+]/g, '');

export function matchesQuery(s: StorageSet, query: string): boolean {
  const q = fold(query.trim());
  if (!q) return true;
  const fields = [s.cell, s.car, s.plate, s.client, s.phone];
  if (fields.some((f) => fold(f).includes(q))) return true;
  const c = compact(q);
  if (c.length >= 2 && [s.cell, s.plate, s.phone].some((f) => f && compact(f).includes(c)))
    return true;
  return false;
}

export function filterSets(sets: StorageSet[], f: SetFilter, query: string): StorageSet[] {
  return sets.filter((s) => matchesFilter(s, f) && matchesQuery(s, query));
}

export function filterCounts(sets: StorageSet[]): Record<SetFilter, number> {
  const out = { active: 0, overdue: 0, expiring: 0, released: 0 };
  for (const f of SET_FILTERS) out[f.id] = sets.filter((s) => matchesFilter(s, f.id)).length;
  return out;
}

/* ---------- KPI ---------- */

export interface HranenieKpi {
  active: number;
  released: number;
  overdue: number;
  expiring: number;
  attention: number;
  racks: string[];
  total: number;
  cash: number;
  card: number;
  outsideKassa: number;
}

export function buildKpi(sets: StorageSet[]): HranenieKpi {
  const c = filterCounts(sets);
  const active = sets.filter((s) => s.status !== 'released');
  const racks = new Set<string>();
  let total = 0;
  let cash = 0;
  let card = 0;
  let outsideKassa = 0;
  for (const s of active) {
    const rack = s.cell.match(/^([A-ZА-ЯЁ]+)/)?.[1];
    if (rack) racks.add(rack);
    for (const p of s.payments) {
      total += p.amount;
      cash += p.cash;
      card += p.card;
      if (!p.inKassa) outsideKassa += p.amount;
    }
  }
  return {
    active: c.active,
    released: c.released,
    overdue: c.overdue,
    expiring: c.expiring,
    attention: c.overdue + c.expiring,
    racks: [...racks].sort(),
    total: round2(total),
    cash: round2(cash),
    card: round2(card),
    outsideKassa: round2(outsideKassa),
  };
}

export function suggestCell(sets: StorageSet[]): string {
  const taken = new Set(sets.filter((s) => s.status !== 'released').map((s) => s.cell));
  for (const rack of ['A', 'B', 'C', 'D']) {
    for (let i = 1; i <= 20; i++) {
      const cell = rack + '-' + String(i).padStart(2, '0');
      if (!taken.has(cell)) return cell;
    }
  }
  return '';
}

/* ---------- Данные экрана ---------- */

export interface HranenieCaps {
  intake: boolean;
  renew: boolean;
  photos: boolean;
  cell: boolean;
  notes: boolean;
}

export interface HranenieData {
  todayIso: string;
  sets: StorageSet[];
  caps: HranenieCaps;
  tariffBase: number | null;
  hasOpenShift: boolean;
  failed: boolean;
  dbConnected: boolean;
}

export function buildCaps(columns: readonly OptionalColumn[]): HranenieCaps {
  const has = (c: OptionalColumn) => columns.includes(c);
  return {
    intake: INTAKE_COLUMNS.every(has),
    renew: RENEWAL_COLUMNS.every(has),
    photos: has('photos'),
    cell: has('cell'),
    notes: has('notes'),
  };
}

export function buildHranenieData(rows: HranenieRows, todayIso: string): HranenieData {
  const sets = rows.cards
    .map((r) => toStorageSet(r, todayIso, rows.bookings))
    .filter((s): s is StorageSet => s !== null);
  return {
    todayIso,
    sets: sortSets(sets),
    caps: buildCaps(rows.columns),
    tariffBase: rows.tariffBase,
    hasOpenShift: rows.openShiftId !== null,
    failed: rows.failed,
    dbConnected: rows.dbConnected,
  };
}

/** Оставляет в payload только существующие необязательные колонки. */
export function fitPayload(
  payload: Record<string, unknown>,
  columns: readonly OptionalColumn[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    const opt = (OPTIONAL_COLUMNS as readonly string[]).includes(k);
    if (opt && !columns.includes(k as OptionalColumn)) continue;
    out[k] = v;
  }
  return out;
}

/* ---------- Проверка форм ---------- */

export const MAX_PHOTOS = 2;
export const MAX_PHOTO_BYTES = 300 * 1024;
export const MAX_NOTES = 300;

export interface IntakeInput extends PaymentInput {
  cell: string;
  plate: string;
  client: string;
  phone: string;
  car: string;
  radius: number;
  qty: string | number;
  season: Season;
  withRims: boolean;
  paidUntil: string;
  photos?: string[];
}

export interface Intake {
  cell: string;
  plate: string;
  client: string;
  phone: string;
  car: string;
  radius: number;
  qty: number;
  season: Season;
  withRims: boolean;
  paidUntil: string;
  term: Term;
  payment: Payment;
  photos: string[];
}

function checkCell(raw: unknown): Checked<string> {
  const cell = normalizeCell(raw);
  if (!cell) return { ok: false, error: 'Укажите ячейку или стеллаж.' };
  if (!/^[A-ZА-ЯЁ0-9][A-ZА-ЯЁ0-9-]{0,11}$/.test(cell))
    return { ok: false, error: 'Ячейка: до 12 букв и цифр, например C-11.' };
  return { ok: true, value: cell };
}

export function validateIntake(input: IntakeInput, todayIso: string): Checked<Intake> {
  if (!input || typeof input !== 'object') return { ok: false, error: 'Заполните форму приёмки.' };
  const cell = checkCell(input.cell);
  if (!cell.ok) return cell;
  const client = str(input.client);
  if (!client || client.length > 80) return { ok: false, error: 'Укажите имя клиента.' };
  const rawPhone = str(input.phone);
  const parsed = parseStoredPhone(rawPhone);
  const pErr = phoneError(parsed.dial, parsed.national);
  if (pErr) return { ok: false, error: 'Телефон: ' + pErr.charAt(0).toLowerCase() + pErr.slice(1) };
  if (digitsOnly(rawPhone).length > parsed.dial.length + parsed.national.length)
    return { ok: false, error: 'Телефон: слишком много цифр.' };
  const car = str(input.car);
  if (!car || car.length > 60) return { ok: false, error: 'Укажите автомобиль.' };
  const plate = normalizePlate(input.plate);
  if (plate.length > 16) return { ok: false, error: 'Госномер слишком длинный.' };
  const radius = Number(input.radius);
  if (!(RADII as readonly number[]).includes(radius))
    return { ok: false, error: 'Выберите радиус от R13 до R22.' };
  const qty = Number(input.qty);
  if (!Number.isInteger(qty) || qty < 1 || qty > 8)
    return { ok: false, error: 'Количество колёс: от 1 до 8.' };
  if (!SEASONS.some((s) => s.id === input.season)) return { ok: false, error: 'Выберите сезон.' };
  if (typeof input.withRims !== 'boolean') return { ok: false, error: 'Выберите комплектацию.' };
  const until = isIsoDate(str(input.paidUntil))
    ? str(input.paidUntil)
    : parseRuDate(input.paidUntil);
  if (!until) return { ok: false, error: 'Дата «Оплачено до» в формате ДД.ММ.ГГГГ.' };
  if (until <= todayIso)
    return { ok: false, error: 'Дата «Оплачено до» должна быть позже сегодня.' };
  if (until > addMonths(todayIso, 24))
    return { ok: false, error: 'Срок хранения не может быть больше 2 лет.' };
  const payment = validatePayment(input);
  if (!payment.ok) return payment;
  const photos = Array.isArray(input.photos) ? input.photos : [];
  if (photos.length > MAX_PHOTOS) return { ok: false, error: 'Можно прикрепить не больше 2 фото.' };
  return {
    ok: true,
    value: {
      cell: cell.value,
      plate,
      client,
      phone: composePhone(parsed.dial, parsed.national),
      car,
      radius,
      qty,
      season: input.season,
      withRims: input.withRims,
      paidUntil: until,
      term: inferTerm(todayIso, until),
      payment: payment.value,
      photos,
    },
  };
}

export interface RenewalInput extends PaymentInput {
  id: number;
  months: Term;
  /** Срок, который видел пользователь: защита от двойного продления. */
  expectedUntil: string | null;
}

export function validateRenewal(
  input: RenewalInput,
): Checked<{ id: number; months: Term; payment: Payment }> {
  const id = Number(input?.id);
  if (!Number.isInteger(id) || id <= 0) return { ok: false, error: 'Комплект не найден.' };
  const months = Number(input.months) as Term;
  if (!TERMS.includes(months)) return { ok: false, error: 'Выберите срок продления.' };
  const payment = validatePayment(input);
  if (!payment.ok) return payment;
  return { ok: true, value: { id, months, payment: payment.value } };
}

/* ---------- Двухшаговая выдача ---------- */

export type ReleaseStep = 'idle' | 'confirm';

export function nextReleaseStep(step: ReleaseStep, action: 'ask' | 'cancel'): ReleaseStep {
  return action === 'ask' ? 'confirm' : 'idle';
}

export function canRelease(step: ReleaseStep, s: Pick<StorageSet, 'status'>): boolean {
  return step === 'confirm' && s.status !== 'released';
}

export interface ReleaseInput {
  id: number;
  confirmed: boolean;
}

export function validateRelease(input: ReleaseInput): Checked<number> {
  const id = Number(input?.id);
  if (!Number.isInteger(id) || id <= 0) return { ok: false, error: 'Комплект не найден.' };
  if (input.confirmed !== true) return { ok: false, error: 'Подтвердите выдачу комплекта.' };
  return { ok: true, value: id };
}

export interface DetailsInput {
  id: number;
  cell?: string;
  notes?: string;
}

export function validateDetails(
  input: DetailsInput,
): Checked<{ id: number; cell?: string; notes?: string | null }> {
  const id = Number(input?.id);
  if (!Number.isInteger(id) || id <= 0) return { ok: false, error: 'Комплект не найден.' };
  const value: { id: number; cell?: string; notes?: string | null } = { id };
  if (input.cell !== undefined) {
    const c = checkCell(input.cell);
    if (!c.ok) return c;
    value.cell = c.value;
  }
  if (input.notes !== undefined) {
    const n = str(input.notes);
    if (n.length > MAX_NOTES)
      return { ok: false, error: 'Заметка длиннее ' + MAX_NOTES + ' символов.' };
    value.notes = n || null;
  }
  if (value.cell === undefined && value.notes === undefined)
    return { ok: false, error: 'Нечего сохранять.' };
  return { ok: true, value };
}
