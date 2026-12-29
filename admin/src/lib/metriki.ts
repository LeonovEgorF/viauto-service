/**
 * Чистые расчёты экрана «Метрики» (v1): период, KPI, динамика по дням,
 * отмены, сверка кассы, колёса и допы, посты и часы, смены и мастера.
 * Без fs и обращений к БД, модуль безопасен на клиенте.
 */

import { daysBetween, formatShortDay, isValidIsoDate } from './absences';
import { parseWorkHours } from './hours';
import { isReleasedRow, isStoredRow } from './hranenie';
import {
  buildKassaShifts,
  buildKassaSummary,
  emptyKassaRows,
  formatAmount,
  formatByn,
  formatDayLabel,
  periodRange,
  type KassaCashRow,
  type KassaShiftRow,
} from './kassa';
import { digitsOnly } from './phone';
import { effectiveHours, round1, shiftManHours, type HistoryMemberLike } from './shift-history';
import { addCalendarDays } from './smeny-closed';
import {
  buildClosedCards,
  formatChartDay,
  formatMinutes,
  formatMoneyRounded,
  parseHm,
  pluralWord,
  renewalPaymentRows,
  round2,
  smoothLinePath,
  toMinskMoment,
  type ClosedCard,
  type StorageCardRow,
  type TireCardRow,
} from './today-monitor';

/* ---------- Сырые строки ---------- */

export interface MetrikiTireRow extends TireCardRow {
  closed_by?: number | null;
  cancel_reason?: string | null;
}

export interface MetrikiExtraRow {
  id: number;
  tire_card_id: number;
  extra_id: number | null;
  amount?: number | string | null;
}

export interface MetrikiPersonalShiftRow {
  id: number;
  employee_id: number;
  brigade_shift_id: number | null;
  work_date?: string | null;
  started_at?: string | null;
  ended_at?: string | null;
  hours?: number | string | null;
  manual_hours?: number | string | null;
}

export interface MetrikiPauseRow {
  id: number;
  personal_shift_id: number;
  started_at?: string | null;
  ended_at?: string | null;
  planned_minutes?: number | null;
}

export interface MetrikiClientRow {
  id: number;
  phone?: string | null;
}

export interface MetrikiNoShowRow {
  id: number;
  tire_card_id?: number | null;
  reason?: string | null;
}

export type MetrikiSource =
  | 'tire_cards'
  | 'storage_cards'
  | 'brigade_shifts'
  | 'shift_cash'
  | 'personal_shifts'
  | 'pauses'
  | 'tire_card_extras'
  | 'clients'
  | 'employees'
  | 'posts';

export interface MetrikiRows {
  tireCards: MetrikiTireRow[];
  /** Закрытые карточки тех же клиентов до начала периода. */
  priorCards: MetrikiTireRow[];
  storageCards: StorageCardRow[];
  shifts: KassaShiftRow[];
  cash: KassaCashRow[];
  personalShifts: MetrikiPersonalShiftRow[];
  pauses: MetrikiPauseRow[];
  cardExtras: MetrikiExtraRow[];
  extras: Array<{ id: number; name?: string | null }>;
  clients: MetrikiClientRow[];
  noShows: MetrikiNoShowRow[];
  employees: Array<{ id: number; first_name?: string | null; last_name?: string | null }>;
  posts: Array<{ id: number; number?: number | null }>;
  settings: { posts_count?: number | null; work_hours?: string | null } | null;
  failed: MetrikiSource[];
}

export function emptyMetrikiRows(failed: MetrikiSource[] = []): MetrikiRows {
  return {
    tireCards: [],
    priorCards: [],
    storageCards: [],
    shifts: [],
    cash: [],
    personalShifts: [],
    pauses: [],
    cardExtras: [],
    extras: [],
    clients: [],
    noShows: [],
    employees: [],
    posts: [],
    settings: null,
    failed,
  };
}

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
}

/* ---------- Период ---------- */

export type MetrikiPeriodId = '7d' | '30d' | 'custom';

export const METRIKI_PERIODS: Array<{ id: MetrikiPeriodId; label: string }> = [
  { id: '7d', label: '7 дней' },
  { id: '30d', label: '30 дней' },
  { id: 'custom', label: 'Свой период' },
];

export const MAX_CUSTOM_DAYS = 366;

export interface MetrikiPeriod {
  id: MetrikiPeriodId;
  from: string;
  to: string;
  days: number;
}

export type CustomRangeCheck =
  { ok: true; from: string; to: string } | { ok: false; error: string };

export function validateCustomRange(
  from: string | null | undefined,
  to: string | null | undefined,
  todayIso: string,
): CustomRangeCheck {
  if (!isValidIsoDate(from) || !isValidIsoDate(to)) {
    return { ok: false, error: 'Укажите обе даты в формате ДД.ММ.ГГГГ.' };
  }
  if (from > to) return { ok: false, error: 'Дата начала позже даты окончания.' };
  if (to > todayIso) return { ok: false, error: 'Период не может заканчиваться в будущем.' };
  if (daysBetween(from, to) + 1 > MAX_CUSTOM_DAYS) {
    return { ok: false, error: 'Период не длиннее ' + MAX_CUSTOM_DAYS + ' дней.' };
  }
  return { ok: true, from, to };
}

function makePeriod(id: MetrikiPeriodId, from: string, to: string): MetrikiPeriod {
  return { id, from, to, days: daysBetween(from, to) + 1 };
}

type Param = string | string[] | undefined;
const one = (v: Param) => (Array.isArray(v) ? v[0] : v);

/** Период из URL. Неверные параметры молча дают 7 дней. */
export function parsePeriodParams(
  params: { period?: Param; from?: Param; to?: Param },
  todayIso: string,
): MetrikiPeriod {
  const id = one(params.period);
  if (id === 'custom') {
    const check = validateCustomRange(one(params.from), one(params.to), todayIso);
    if (check.ok) return makePeriod('custom', check.from, check.to);
  }
  const preset = id === '30d' ? '30d' : '7d';
  const r = periodRange(preset, todayIso);
  return makePeriod(preset, r.from, r.to);
}

export function periodQuery(p: Pick<MetrikiPeriod, 'id' | 'from' | 'to'>): string {
  if (p.id === '7d') return '';
  if (p.id === '30d') return '?period=30d';
  return '?period=custom&from=' + p.from + '&to=' + p.to;
}

export function inPeriod(date: string | null | undefined, p: Pick<MetrikiPeriod, 'from' | 'to'>) {
  return !!date && date >= p.from && date <= p.to;
}

export function periodDates(p: Pick<MetrikiPeriod, 'from' | 'to'>): string[] {
  const out: string[] = [];
  const n = daysBetween(p.from, p.to);
  for (let i = 0; i <= n; i++) out.push(addCalendarDays(p.from, i));
  return out;
}

export function daysWord(n: number): string {
  return n + ' ' + pluralWord(n, 'день', 'дня', 'дней');
}

export function periodLabel(p: MetrikiPeriod): string {
  const sameYear = p.from.slice(0, 4) === p.to.slice(0, 4);
  const f = (d: string) => formatShortDay(d) + (sameYear ? '' : ' ' + d.slice(0, 4));
  const range = p.from === p.to ? f(p.from) : f(p.from) + ' – ' + f(p.to);
  return range + ' · ' + daysWord(p.days);
}

/* ---------- Ручной ввод даты ---------- */

export function formatDateInput(iso: string): string {
  if (!isValidIsoDate(iso)) return '';
  const [y, m, d] = iso.split('-');
  return d + '.' + m + '.' + y;
}

/** Маска ДД.ММ.ГГГГ, как в форме отсутствий. */
export function maskDateInput(raw: string, prev: string): string {
  let digits = raw.replace(/\D/g, '').slice(0, 8);
  const deleting = raw.length < prev.length;
  if (
    deleting &&
    prev.endsWith('.') &&
    !raw.endsWith('.') &&
    raw.replace(/\D/g, '') === prev.replace(/\D/g, '')
  ) {
    digits = digits.slice(0, -1);
  }
  if (!digits.length) return '';
  if (digits.length <= 2) return !deleting && raw.endsWith('.') ? digits + '.' : digits;
  if (digits.length <= 4) {
    const base = digits.slice(0, 2) + '.' + digits.slice(2);
    return !deleting && raw.endsWith('.') && digits.length === 4 ? base + '.' : base;
  }
  return digits.slice(0, 2) + '.' + digits.slice(2, 4) + '.' + digits.slice(4);
}

export function parseDateInput(
  text: string,
  fallbackYear: string,
  allowShort = false,
): string | null {
  const t = text.trim();
  const full = t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (full) {
    const iso = full[3] + '-' + full[2].padStart(2, '0') + '-' + full[1].padStart(2, '0');
    return isValidIsoDate(iso) ? iso : null;
  }
  if (!allowShort) return null;
  const short = t.match(/^(\d{1,2})\.(\d{1,2})\.?$/);
  if (!short) return null;
  const iso = fallbackYear + '-' + short[2].padStart(2, '0') + '-' + short[1].padStart(2, '0');
  return isValidIsoDate(iso) ? iso : null;
}

export interface CalendarCell {
  iso: string;
  day: number;
  outside: boolean;
}

/** Сетка месяца с понедельника. month от 0. */
export function calendarCells(year: number, month: number): CalendarCell[] {
  const first = new Date(Date.UTC(year, month, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const len = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const total = Math.ceil((lead + len) / 7) * 7;
  const start = addCalendarDays(first.toISOString().slice(0, 10), -lead);
  return Array.from({ length: total }, (_, i) => {
    const iso = addCalendarDays(start, i);
    return { iso, day: Number(iso.slice(8)), outside: Number(iso.slice(5, 7)) !== month + 1 };
  });
}

/* ---------- Карточки и клиенты ---------- */

export function isNoShowCard(row: MetrikiTireRow): boolean {
  const r = str(row.close_result).toLowerCase();
  const s = str(row.status).toLowerCase();
  return /не приехал|no_show/.test(r) || /no_show/.test(s);
}

export function isCancelledCard(row: MetrikiTireRow): boolean {
  if (row.cancelled_at) return true;
  const r = str(row.close_result).toLowerCase();
  const s = str(row.status).toLowerCase();
  return /отмен|не приехал|cancel|no_show/.test(r) || /отмен|cancel|no_show/.test(s);
}

export function isPaidCard(row: MetrikiTireRow): boolean {
  if (isCancelledCard(row)) return false;
  const s = str(row.status).toLowerCase();
  const r = str(row.close_result).toLowerCase();
  return (s === 'закрыта' || s === 'done' || s === 'closed') && (r === '' || r === 'оплата');
}

/** Нормализованный телефон: 8029… и +375 29 … дают один ключ. */
export function phoneKey(raw: string | null | undefined): string {
  let d = digitsOnly(str(raw));
  if (d.length === 11 && d.startsWith('80')) d = '375' + d.slice(2);
  if (d.length === 9) d = '375' + d;
  return d.length >= 7 ? d : '';
}

function clientResolver(clients: MetrikiClientRow[], cards: MetrikiTireRow[]) {
  const phoneOf = new Map<number, string>();
  const idByPhone = new Map<string, number>();
  const link = (id: number, raw: string | null | undefined) => {
    const k = phoneKey(raw);
    if (!k) return;
    if (!phoneOf.has(id)) phoneOf.set(id, k);
    if (!idByPhone.has(k)) idByPhone.set(k, id);
  };
  for (const c of clients) link(c.id, c.phone);
  for (const c of cards) if (c.client_id != null) link(c.client_id, c.client_phone);
  return {
    key(row: MetrikiTireRow): string | null {
      if (row.client_id != null) return 'c' + row.client_id;
      const k = phoneKey(row.client_phone);
      if (!k) return null;
      const id = idByPhone.get(k);
      return id != null ? 'c' + id : 'p' + k;
    },
    hasPhone(row: MetrikiTireRow): boolean {
      if (phoneKey(row.client_phone)) return true;
      return row.client_id != null && phoneOf.has(row.client_id);
    },
  };
}

/* ---------- Модель экрана ---------- */

export interface MetrikiDay {
  date: string;
  label: string;
  fullLabel: string;
  revenue: number;
  cars: number;
  avgCheck: number;
}

export interface CancelReason {
  name: string;
  count: number;
  tone: 'bad' | 'warn' | 'idle';
}

export interface CashFooter {
  shifts: number;
  ok: number;
  diff: number;
  mixup: number;
  pending: number;
  reconciled: number;
  diffTotal: number;
  note: string;
  value: string;
  tone: 'ok' | 'bad' | 'warn' | 'idle';
  failed: boolean;
}

export interface BarItem {
  key: string;
  name: string;
  count: number;
  share: number;
  pct: number;
  lead: boolean;
}

export interface ExtraItem {
  name: string;
  count: number;
  amount: number;
}

export interface HourRange {
  from: number;
  to: number;
  count: number;
  label: string;
}

export interface MasterRow {
  id: number;
  name: string;
  shifts: number;
  hours: number;
  pauses: number;
  pauseMinutes: number;
  closed: number;
}

export interface MetrikiData {
  todayIso: string;
  period: MetrikiPeriod;
  periodText: string;
  isEmpty: boolean;
  failed: MetrikiSource[];
  revenue: {
    total: number;
    tire: number;
    storage: number;
    cash: number;
    card: number;
    unassigned: number;
  };
  cars: { total: number; avgCheck: number; booked: number; walkIn: number; noPhone: number };
  storage: {
    revenue: number;
    accepted: number;
    released: number;
    active: number;
    renewals: number;
  };
  clients: { total: number; repeat: number; fresh: number; anonymous: number };
  cancels: {
    total: number;
    noShow: number;
    cancelled: number;
    pct: number;
    reasons: CancelReason[];
  };
  cash: CashFooter;
  days: MetrikiDay[];
  wheels: BarItem[];
  carTypes: BarItem[];
  extras: ExtraItem[];
  posts: BarItem[];
  postsCount: number;
  hourly: Array<{ hour: number; count: number }>;
  peaks: HourRange[];
  quiet: HourRange | null;
  team: {
    shifts: number;
    hours: number;
    pauses: number;
    pauseMinutes: number;
    closed: number;
    masters: MasterRow[];
  };
}

export function pctOf(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

export function formatPct(v: number): string {
  return String(round1(v)).replace('.', ',') + '%';
}

export function carsWord(n: number): string {
  return n + ' ' + pluralWord(n, 'машина', 'машины', 'машин');
}

export function formatPause(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return m + ' м';
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return h + ' ч' + (rest ? ' ' + rest + ' м' : '');
}

export function formatHours(v: number): string {
  const r = round1(Number.isFinite(v) ? v : 0);
  return (r >= 100 ? String(Math.round(r)) : String(r).replace('.', ',')) + ' ч';
}

function bars(
  entries: Array<{ key: string; name: string; count: number }>,
  total: number,
): BarItem[] {
  const max = Math.max(0, ...entries.map((e) => e.count));
  let leadTaken = false;
  return entries.map((e) => {
    const lead = !leadTaken && max > 0 && e.count === max;
    if (lead) leadTaken = true;
    return { ...e, share: pctOf(e.count, total), pct: pctOf(e.count, max), lead };
  });
}

function sumOf(cards: ClosedCard[], k: 'total' | 'cash' | 'card'): number {
  return round2(cards.reduce((a, c) => a + c[k], 0));
}

function capital(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

function radiusOf(raw: unknown): number | null {
  const m = str(raw).match(/(\d{2})/);
  if (!m) return null;
  const r = Number(m[1]);
  return r >= 10 && r <= 30 ? r : null;
}

function buildWheels(rows: MetrikiTireRow[]): BarItem[] {
  const groups = new Map<string, { name: string; count: number; types: Map<string, number> }>();
  for (const r of rows) {
    const rad = radiusOf(r.car_radius);
    const lo = rad === null ? null : rad % 2 === 1 ? rad : rad - 1;
    const key = lo === null ? 'none' : String(lo);
    const g = groups.get(key) ?? {
      name: lo === null ? 'Радиус не указан' : 'R' + lo + '–R' + (lo + 1),
      count: 0,
      types: new Map<string, number>(),
    };
    g.count += 1;
    const t = capital(str(r.car_type));
    if (t) g.types.set(t, (g.types.get(t) ?? 0) + 1);
    groups.set(key, g);
  }
  const list = [...groups.entries()]
    .map(([key, g]) => {
      const top = [...g.types.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
      return { key, name: top ? g.name + ' · ' + top[0] : g.name, count: g.count };
    })
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  return bars(list, rows.length);
}

function buildCarTypes(rows: MetrikiTireRow[]): BarItem[] {
  const m = new Map<string, number>();
  for (const r of rows) {
    const t = capital(str(r.car_type)) || 'Тип не указан';
    m.set(t, (m.get(t) ?? 0) + 1);
  }
  const list = [...m.entries()]
    .map(([name, count]) => ({ key: name, name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return bars(list, rows.length);
}

function buildExtras(rows: MetrikiRows, paidIds: Set<number>): ExtraItem[] {
  const names = new Map(rows.extras.map((e) => [e.id, str(e.name)]));
  const m = new Map<string, ExtraItem>();
  for (const e of rows.cardExtras) {
    if (!paidIds.has(e.tire_card_id)) continue;
    const name = (e.extra_id != null && names.get(e.extra_id)) || 'Доп. услуга';
    const it = m.get(name) ?? { name, count: 0, amount: 0 };
    it.count += 1;
    it.amount = round2(it.amount + Math.max(0, num(e.amount)));
    m.set(name, it);
  }
  return [...m.values()].sort((a, b) => b.amount - a.amount || b.count - a.count);
}

function buildPosts(rows: MetrikiRows, paid: MetrikiTireRow[]) {
  const numberById = new Map(rows.posts.map((p) => [p.id, numOrNull(p.number) ?? p.id]));
  const configured = Math.max(0, Math.round(num(rows.settings?.posts_count)));
  const counts = new Map<number, number>();
  for (const n of numberById.values()) counts.set(n, 0);
  for (let i = 1; i <= Math.min(configured, 30); i++) if (!counts.has(i)) counts.set(i, 0);
  let none = 0;
  for (const r of paid) {
    if (r.post_id == null) {
      none += 1;
      continue;
    }
    const n = numberById.get(r.post_id) ?? r.post_id;
    counts.set(n, (counts.get(n) ?? 0) + 1);
  }
  const list = [...counts.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([n, count]) => ({ key: 'p' + n, name: 'Пост ' + n, count }));
  const postsCount = list.length;
  if (none) list.push({ key: 'none', name: 'Без поста', count: none });
  return { posts: bars(list, paid.length), postsCount };
}

/** Час загрузки: время записи slot_at, иначе closed_at. */
export function loadHour(row: MetrikiTireRow): number | null {
  const m = toMinskMoment(row.slot_at) ?? toMinskMoment(row.closed_at);
  return m ? Math.floor(m.minutes / 60) : null;
}

function hourRange(from: number, to: number, count: number): HourRange {
  return { from, to, count, label: formatMinutes(from * 60) + '–' + formatMinutes(to * 60) };
}

function buildHours(rows: MetrikiRows, paid: MetrikiTireRow[]) {
  const counts = new Array<number>(24).fill(0);
  for (const r of paid) {
    const h = loadHour(r);
    if (h !== null) counts[h] += 1;
  }
  const wh = parseWorkHours(rows.settings?.work_hours);
  const open = Math.floor((parseHm(wh.from) ?? 540) / 60);
  const close = Math.max(open + 1, Math.ceil((parseHm(wh.to) ?? 1200) / 60));
  const hourly = counts.map((count, hour) => ({ hour, count }));
  const max = Math.max(...counts);
  if (max === 0) return { hourly, peaks: [] as HourRange[], quiet: null };

  const width = close - open >= 4 ? 2 : 1;
  const windows: HourRange[] = [];
  const first = Math.min(
    open,
    counts.findIndex((c) => c > 0),
  );
  let last = close;
  counts.forEach((c, h) => {
    if (c > 0) last = Math.max(last, h + 1);
  });
  for (let h = first; h + width <= last; h++) {
    const c = counts.slice(h, h + width).reduce((a, b) => a + b, 0);
    if (c > 0) windows.push(hourRange(h, h + width, c));
  }
  windows.sort((a, b) => b.count - a.count || a.from - b.from);
  const peaks: HourRange[] = [];
  for (const w of windows) {
    if (peaks.length === 2) break;
    if (peaks.some((p) => w.from <= p.to && p.from <= w.to)) continue;
    if (peaks.length && w.count < peaks[0].count * 0.7) break;
    peaks.push(w);
  }
  peaks.sort((a, b) => a.from - b.from);

  let quiet: HourRange | null = null;
  for (let h = open; h < close; h++) {
    if (peaks.some((p) => h >= p.from && h < p.to)) continue;
    if (!quiet || counts[h] < quiet.count) quiet = hourRange(h, h + 1, counts[h]);
  }
  return { hourly, peaks, quiet };
}

function buildCancels(rows: MetrikiRows, period: MetrikiPeriod, cars: number) {
  const late = new Set(
    rows.noShows.filter((n) => /поздн/i.test(str(n.reason))).map((n) => n.tire_card_id),
  );
  const m = new Map<string, CancelReason>();
  let noShow = 0;
  let cancelled = 0;
  for (const r of rows.tireCards) {
    if (!isCancelledCard(r)) continue;
    const when =
      toMinskMoment(r.cancelled_at) ?? toMinskMoment(r.closed_at) ?? toMinskMoment(r.slot_at);
    if (!inPeriod(when?.date, period)) continue;
    let name: string;
    let tone: CancelReason['tone'];
    if (isNoShowCard(r)) {
      noShow += 1;
      name = 'Не приехал (неявка)';
      tone = 'bad';
    } else {
      cancelled += 1;
      const raw = capital(str(r.cancel_reason).replace(/\s+/g, ' '));
      name = raw || (late.has(r.id) ? 'Поздняя отмена' : 'Причина не указана');
      tone = late.has(r.id) || /поздн/i.test(name) ? 'bad' : raw ? 'warn' : 'idle';
    }
    const key = name.toLowerCase();
    const it = m.get(key) ?? { name, count: 0, tone };
    it.count += 1;
    if (tone === 'bad') it.tone = 'bad';
    m.set(key, it);
  }
  const total = noShow + cancelled;
  const reasons = [...m.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return {
    total,
    noShow,
    cancelled,
    pct: total ? round1((total / (total + cars)) * 100) : 0,
    reasons,
  };
}

function buildCash(
  rows: MetrikiRows,
  period: MetrikiPeriod,
  storage: StorageCardRow[],
): CashFooter {
  const shifts = rows.shifts.filter((s) => s.status === 'закрыта' && inPeriod(s.work_date, period));
  const list = buildKassaShifts(
    {
      ...emptyKassaRows(),
      shifts,
      cash: rows.cash,
      tireCards: rows.tireCards,
      storageCards: storage,
    },
    period.to,
  );
  const s = buildKassaSummary(list);
  const ok = s.reconciledCount - s.diffCount - s.mixupCount;
  const failed = rows.failed.some((f) =>
    ['brigade_shifts', 'shift_cash', 'tire_cards', 'storage_cards'].includes(f),
  );
  const parts: string[] = [];
  if (ok) parts.push(ok + ' ' + pluralWord(ok, 'сошлась', 'сошлись', 'сошлись'));
  if (s.diffCount)
    parts.push(
      s.diffCount + ' ' + pluralWord(s.diffCount, 'расхождение', 'расхождения', 'расхождений'),
    );
  if (s.mixupCount)
    parts.push(
      s.mixupCount + ' ' + pluralWord(s.mixupCount, 'пересорт', 'пересорта', 'пересортов'),
    );
  if (s.pendingCount)
    parts.push(
      s.pendingCount +
        ' ' +
        pluralWord(s.pendingCount, 'ожидает факт', 'ожидают факт', 'ожидают факт'),
    );
  const tone: CashFooter['tone'] =
    failed || !s.reconciledCount ? 'idle' : s.diffCount ? 'bad' : s.mixupCount ? 'warn' : 'ok';
  return {
    shifts: list.length,
    ok,
    diff: s.diffCount,
    mixup: s.mixupCount,
    pending: s.pendingCount,
    reconciled: s.reconciledCount,
    diffTotal: s.diff.total,
    note: failed ? 'данные загружены не полностью' : parts.join(' · ') || 'закрытых смен нет',
    value: failed || !s.reconciledCount ? '–' : formatByn(s.diff.total, true),
    tone,
    failed,
  };
}

function buildTeam(
  rows: MetrikiRows,
  period: MetrikiPeriod,
  paid: MetrikiTireRow[],
  nowMs: number,
) {
  const names = new Map(
    rows.employees.map((e) => [
      e.id,
      [str(e.first_name), str(e.last_name)].filter(Boolean).join(' '),
    ]),
  );
  const masters = new Map<number, MasterRow>();
  const get = (id: number) => {
    let m = masters.get(id);
    if (!m) {
      m = {
        id,
        name: names.get(id) || 'Сотрудник #' + id,
        shifts: 0,
        hours: 0,
        pauses: 0,
        pauseMinutes: 0,
        closed: 0,
      };
      masters.set(id, m);
    }
    return m;
  };
  const pausesBy = new Map<number, MetrikiPauseRow[]>();
  for (const p of rows.pauses) {
    const l = pausesBy.get(p.personal_shift_id) ?? [];
    l.push(p);
    pausesBy.set(p.personal_shift_id, l);
  }
  const shifts = rows.shifts.filter((s) => inPeriod(s.work_date, period));
  let hours = 0;
  let pauses = 0;
  let pauseMinutes = 0;
  for (const s of shifts) {
    const members: HistoryMemberLike[] = [];
    for (const ps of rows.personalShifts) {
      if (ps.brigade_shift_id !== s.id) continue;
      const endIso = ps.ended_at || (s.status === 'закрыта' ? s.closed_at : null);
      const end = endIso ? Date.parse(endIso) : nowMs;
      const start = Date.parse(ps.started_at ?? '');
      const list = pausesBy.get(ps.id) ?? [];
      let pauseMs = 0;
      for (const p of list) {
        const a = Date.parse(p.started_at ?? '');
        const b = p.ended_at ? Date.parse(p.ended_at) : end;
        if (Number.isFinite(a) && Number.isFinite(b) && b > a) pauseMs += b - a;
      }
      const pm = Math.round(pauseMs / 60000);
      const gross = Number.isFinite(start) && end > start ? Math.round((end - start) / 60000) : 0;
      const member: HistoryMemberLike = {
        employee_id: ps.employee_id,
        hours: numOrNull(ps.hours),
        manual_hours: numOrNull(ps.manual_hours),
        workedMinutes: Math.max(0, gross - pm),
      };
      members.push(member);
      const m = get(ps.employee_id);
      m.shifts += 1;
      m.hours += effectiveHours(member);
      m.pauses += list.length;
      m.pauseMinutes += pm;
      pauses += list.length;
      pauseMinutes += pm;
    }
    hours += shiftManHours({ members });
  }
  for (const r of paid) if (r.closed_by != null) get(r.closed_by).closed += 1;
  const list = [...masters.values()]
    .map((m) => ({ ...m, hours: round1(m.hours) }))
    .sort((a, b) => b.closed - a.closed || b.hours - a.hours || a.name.localeCompare(b.name));
  return {
    shifts: shifts.length,
    hours: round1(hours),
    pauses,
    pauseMinutes,
    closed: paid.length,
    masters: list,
  };
}

export function buildMetriki(
  rows: MetrikiRows,
  period: MetrikiPeriod,
  todayIso: string,
  nowMs: number = Date.now(),
): MetrikiData {
  const shiftDates = new Map(rows.shifts.map((s) => [s.id, s.work_date]));
  const baseStorage = rows.storageCards.filter((s) => s.id > 0);
  const storageAll = [...baseStorage, ...renewalPaymentRows(baseStorage)];
  const closed = buildClosedCards(rows.tireCards, storageAll, shiftDates).filter((c) =>
    inPeriod(c.date, period),
  );
  const tires = closed.filter((c) => c.type === 'tire');
  const stores = closed.filter((c) => c.type === 'storage');
  const tireById = new Map(rows.tireCards.map((t) => ['t' + t.id, t]));
  const paid = tires.map((c) => tireById.get(c.id)).filter((r): r is MetrikiTireRow => !!r);

  const tireSum = sumOf(tires, 'total');
  const storeSum = sumOf(stores, 'total');
  const cash = sumOf(closed, 'cash');
  const card = sumOf(closed, 'card');
  const total = round2(tireSum + storeSum);
  const avgCheck = tires.length ? round2(tireSum / tires.length) : 0;

  const resolver = clientResolver(rows.clients, [...rows.priorCards, ...rows.tireCards]);
  const noPhone = paid.filter((r) => !resolver.hasPhone(r)).length;
  const walkIn = tires.filter((c) => c.source === 'walk_in').length;

  const seenBefore = new Set<string>();
  for (const r of [...rows.priorCards, ...rows.tireCards]) {
    if (!isPaidCard(r)) continue;
    const d = (
      toMinskMoment(r.closed_at) ??
      toMinskMoment(r.slot_at) ??
      toMinskMoment(r.created_at)
    )?.date;
    if (!d || d >= period.from) continue;
    const k = resolver.key(r);
    if (k) seenBefore.add(k);
  }
  const visits = new Map<string, number>();
  let anonymous = 0;
  for (const r of paid) {
    const k = resolver.key(r);
    if (!k) {
      anonymous += 1;
      continue;
    }
    visits.set(k, (visits.get(k) ?? 0) + 1);
  }
  let repeat = 0;
  for (const [k, n] of visits) if (seenBefore.has(k) || n > 1) repeat += 1;

  let accepted = 0;
  let released = 0;
  let active = 0;
  for (const s of baseStorage) {
    const stored = isStoredRow(s);
    const out = isReleasedRow(s);
    if (!stored && !out) continue;
    if (stored) active += 1;
    const inDate =
      (s.payment_brigade_shift_id != null
        ? shiftDates.get(s.payment_brigade_shift_id)
        : undefined) ?? toMinskMoment(s.created_at)?.date;
    if (inPeriod(inDate, period)) accepted += 1;
    if (out && inPeriod(toMinskMoment(s.closed_at)?.date, period)) released += 1;
  }

  const byDay = new Map<string, { revenue: number; cars: number; tire: number }>();
  for (const c of closed) {
    const d = byDay.get(c.date) ?? { revenue: 0, cars: 0, tire: 0 };
    d.revenue += c.total;
    if (c.type === 'tire') {
      d.cars += 1;
      d.tire += c.total;
    }
    byDay.set(c.date, d);
  }
  const days = periodDates(period).map((date): MetrikiDay => {
    const d = byDay.get(date);
    return {
      date,
      label: period.days > 14 ? formatShortDay(date) : formatChartDay(date),
      fullLabel: formatDayLabel(date),
      revenue: round2(d?.revenue ?? 0),
      cars: d?.cars ?? 0,
      avgCheck: d?.cars ? round2(d.tire / d.cars) : 0,
    };
  });

  const cancels = buildCancels(rows, period, tires.length);
  const team = buildTeam(rows, period, paid, nowMs);
  const isEmpty = !closed.length && !cancels.total && !accepted && !released && !team.shifts;

  return {
    todayIso,
    period,
    periodText: periodLabel(period),
    isEmpty,
    failed: rows.failed,
    revenue: {
      total,
      tire: tireSum,
      storage: storeSum,
      cash,
      card,
      unassigned: Math.max(0, round2(total - cash - card)),
    },
    cars: { total: tires.length, avgCheck, booked: tires.length - walkIn, walkIn, noPhone },
    storage: {
      revenue: storeSum,
      accepted,
      released,
      active,
      renewals: stores.filter((c) => c.id.startsWith('s-')).length,
    },
    clients: { total: visits.size, repeat, fresh: visits.size - repeat, anonymous },
    cancels,
    cash: buildCash(rows, period, storageAll),
    days,
    wheels: buildWheels(paid),
    carTypes: buildCarTypes(paid),
    extras: buildExtras(rows, new Set(paid.map((r) => r.id))),
    ...buildPosts(rows, paid),
    ...buildHours(rows, paid),
    team,
  };
}

/* ---------- График ---------- */

export type MetrikiChartMode = 'revenue' | 'cars' | 'avg';

export const CHART_MODES: Array<{ id: MetrikiChartMode; label: string }> = [
  { id: 'revenue', label: 'Выручка' },
  { id: 'cars', label: 'Машины' },
  { id: 'avg', label: 'Ср. чек' },
];

export function chartValue(d: MetrikiDay, mode: MetrikiChartMode): number {
  return mode === 'revenue' ? d.revenue : mode === 'cars' ? d.cars : d.avgCheck;
}

export function chartValueText(v: number, mode: MetrikiChartMode): string {
  return mode === 'cars' ? String(Math.round(v)) : formatMoneyRounded(v);
}

export function chartAverage(
  data: Pick<MetrikiData, 'days' | 'cars'>,
  mode: MetrikiChartMode,
): number {
  if (mode === 'avg') return data.cars.avgCheck;
  if (!data.days.length) return 0;
  return data.days.reduce((a, d) => a + chartValue(d, mode), 0) / data.days.length;
}

export function chartSubtitle(
  data: Pick<MetrikiData, 'days' | 'cars'>,
  mode: MetrikiChartMode,
): string {
  const avg = chartAverage(data, mode);
  if (mode === 'revenue')
    return 'Среднее ' + formatMoneyRounded(avg) + ' BYN в день · включая хранение';
  if (mode === 'cars') {
    const v = round1(avg);
    const word = Number.isInteger(v) ? pluralWord(v, 'машина', 'машины', 'машин') : 'машины';
    return (
      'Среднее ' + String(v).replace('.', ',') + ' ' + word + ' в день · запись + живая очередь'
    );
  }
  return 'Средний чек шиномонтажа ' + formatMoneyRounded(avg) + ' BYN';
}

/** Индексы подписей: первый и последний день плюс каждый N-й, без наложений. */
export function pickLabelIndexes(count: number, plotWidth: number, labelWidth: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [0];
  const step = plotWidth / (count - 1);
  const every = Math.max(1, Math.ceil(labelWidth / Math.max(step, 0.0001)));
  if (every >= count - 1) return plotWidth >= labelWidth ? [0, count - 1] : [count - 1];
  const out: number[] = [];
  for (let i = 0; i < count - 1; i += every) out.push(i);
  if (count - 1 - out[out.length - 1] < every) out.pop();
  out.push(count - 1);
  return out;
}

export interface MetrikiChartGeometry {
  points: Array<{ x: number; y: number; value: number }>;
  line: string;
  area: string;
  avgY: number;
  left: number;
  right: number;
  bottom: number;
  grid: number[];
}

export function buildMetrikiChart(
  values: number[],
  avg: number,
  width: number,
  height: number,
  padX = 24,
): MetrikiChartGeometry {
  const top = 24;
  const bottom = height - 26;
  const left = padX;
  const right = width - padX;
  const plotH = bottom - top;
  const hi = Math.max(0, avg, ...values);
  const lo = values.length ? Math.min(avg, ...values) : 0;
  const span = hi - lo || hi || 1;
  const min = Math.max(0, lo - span * 0.35);
  const max = hi + span * 0.1 || 1;
  const y = (v: number) => bottom - ((v - min) / (max - min)) * plotH;
  const x = (i: number) =>
    values.length <= 1 ? (left + right) / 2 : left + (i / (values.length - 1)) * (right - left);
  const points = values.map((value, i) => ({ x: x(i), y: y(value), value }));
  const line = smoothLinePath(points);
  const area =
    points.length > 1
      ? line +
        ' L ' +
        points[points.length - 1].x +
        ' ' +
        bottom +
        ' L ' +
        points[0].x +
        ' ' +
        bottom +
        ' Z'
      : '';
  return {
    points,
    line,
    area,
    avgY: y(avg),
    left,
    right,
    bottom,
    grid: [0.25, 0.5, 0.75, 1].map((f) => top + plotH * f),
  };
}

export function nearestIndex(px: number, count: number, left: number, right: number): number {
  if (count <= 1) return 0;
  const i = Math.round(((px - left) / (right - left)) * (count - 1));
  return Math.min(count - 1, Math.max(0, i));
}

export { formatAmount, formatByn, formatMoneyRounded, pluralWord };
