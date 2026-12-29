/**
 * Чистые расчёты монитора «Сегодня» (v7): выручка, закрытые карточки,
 * ряд за 7 дней + сегодня, шкала дня со свободными окнами и сигналы.
 * Без обращений к БД и fs, поэтому модуль безопасен и на клиенте.
 */

import { round1, shiftManHours, type HistoryMemberLike } from './shift-history';
import { addCalendarDays, formatUpcomingDayLabel, formatPrevShiftDay } from './smeny-closed';

/* ---------- Форматирование ---------- */

export function pluralWord(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(Math.round(n)) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** 1240 -> «1 240», 80.5 -> «80,5». */
export function formatMoney(n: number): string {
  const v = round2(Number.isFinite(n) ? n : 0);
  const sign = v < 0 ? '-' : '';
  const [int, frac] = Math.abs(v).toString().split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  return sign + grouped + (frac ? ',' + frac : '');
}

export function formatMoneyRounded(n: number): string {
  return formatMoney(Math.round(Number.isFinite(n) ? n : 0));
}

export function formatSigned(n: number): string {
  const v = round2(n);
  return (v > 0 ? '+' : '') + formatMoney(v);
}

export function formatMinutes(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}

export function parseHm(hm: string | null | undefined): number | null {
  const m = (hm ?? '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 24 || mi > 59) return null;
  return h * 60 + mi;
}

const MINSK_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Minsk',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function toMinskMoment(
  input: Date | string | null | undefined,
): { date: string; minutes: number } | null {
  if (!input) return null;
  const d = typeof input === 'string' ? new Date(input) : input;
  if (!Number.isFinite(d.getTime())) return null;
  const parts = MINSK_FMT.formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return {
    date: get('year') + '-' + get('month') + '-' + get('day'),
    minutes: (Number(get('hour')) % 24) * 60 + Number(get('minute')),
  };
}

const WEEKDAYS_SHORT = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

/** «Вт 22». */
export function formatChartDay(iso: string): string {
  const d = new Date(iso + 'T12:00:00Z');
  return WEEKDAYS_SHORT[d.getUTCDay()] + ' ' + d.getUTCDate();
}

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
}

function formatRadius(raw: unknown): string {
  const r = str(raw);
  if (!r) return '';
  return /^\d+$/.test(r) ? 'R' + r : r;
}

/* ---------- Сырые строки Supabase ---------- */

/** Строка public.tire_cards. */
export interface TireCardRow {
  id: number;
  source: string;
  is_confirmed?: boolean | null;
  created_at?: string | null;
  slot_at?: string | null;
  status: string;
  close_result?: string | null;
  client_id?: number | null;
  client_name?: string | null;
  client_phone?: string | null;
  car_type?: string | null;
  car_radius?: string | null;
  car_brand?: string | null;
  base_amount?: number | string | null;
  total_amount?: number | string | null;
  post_id?: number | null;
  payment_method?: string | null;
  paid_terminal?: number | string | null;
  paid_cash?: number | string | null;
  closed_at?: string | null;
  cancelled_at?: string | null;
  brigade_shift_id?: number | null;
  storage_card_id?: number | null;
  tire_card_extras?: Array<{ extras?: { name?: string | null } | null }> | null;
}

/** Строка public.storage_cards. Необязательные поля читаются, когда появятся в схеме. */
export interface StorageCardRow {
  id: number;
  contact_name?: string | null;
  contact_phone?: string | null;
  client_id?: number | null;
  tire_brand?: string | null;
  tire_size?: string | null;
  source?: string | null;
  status: string;
  payment_marked?: boolean | null;
  payment_method?: string | null;
  payment_amount?: number | string | null;
  paid_terminal?: number | string | null;
  paid_cash?: number | string | null;
  payment_brigade_shift_id?: number | null;
  created_at?: string | null;
  closed_at?: string | null;
  tire_card_id?: number | null;
  paid_until?: string | null;
  storage_until?: string | null;
  expires_at?: string | null;
  cell?: string | number | null;
  renewals?: unknown;
}

/** Строка public.shift_cash. */
export interface ShiftCashRow {
  id: number;
  brigade_shift_id: number;
  cash_amount: number | string;
  card_amount: number | string;
  entered_at?: string | null;
}

export interface ClosedShiftRow {
  id: number;
  work_date: string;
  status: string;
  brigade_id?: number | null;
}

/** Строка public.technical_issues. */
export interface TechnicalIssueRow {
  id: number;
  device?: string | null;
  event_at?: string | null;
  issue_type?: string | null;
  context?: string | null;
  status?: string | null;
  resolved_at?: string | null;
}

/* ---------- Оплата ---------- */

export type PaymentKind = 'cash' | 'card' | 'mixed';
export type DrawerFilter = 'all' | PaymentKind;

export interface PaymentSplit {
  kind: PaymentKind | null;
  total: number;
  cash: number;
  card: number;
}

export function splitPayment(
  method: string | null | undefined,
  totalRaw: unknown,
  cashRaw: unknown,
  cardRaw: unknown,
): PaymentSplit {
  const cashIn = Math.max(0, num(cashRaw));
  const cardIn = Math.max(0, num(cardRaw));
  const total = round2(Math.max(0, num(totalRaw)) || cashIn + cardIn);
  const m = (method ?? '').trim().toLowerCase();

  if (m === 'нал' || m === 'cash' || m === 'наличные')
    return { kind: 'cash', total, cash: total, card: 0 };
  if (m === 'карта' || m === 'безнал' || m === 'card' || m === 'terminal') {
    return { kind: 'card', total, cash: 0, card: total };
  }
  if (m === 'смешанная' || m === 'mixed') {
    return { kind: 'mixed', total, cash: round2(cashIn), card: round2(cardIn) };
  }
  if (cashIn > 0 && cardIn > 0)
    return { kind: 'mixed', total, cash: round2(cashIn), card: round2(cardIn) };
  if (cashIn > 0) return { kind: 'cash', total, cash: total, card: 0 };
  if (cardIn > 0) return { kind: 'card', total, cash: 0, card: total };
  return { kind: null, total, cash: 0, card: 0 };
}

export function paymentLabel(p: Pick<PaymentSplit, 'kind' | 'cash' | 'card'>): string {
  if (p.kind === 'cash') return 'Наличные';
  if (p.kind === 'card') return 'Карта';
  if (p.kind === 'mixed') return 'Смеш. ' + formatMoney(p.cash) + '+' + formatMoney(p.card);
  return 'Оплата не указана';
}

/* ---------- Карточки ---------- */

function isWalkIn(row: Pick<TireCardRow, 'source'>): boolean {
  const s = (row.source ?? '').toLowerCase();
  return s === 'живая очередь' || s === 'master' || s === 'walk_in' || s === 'мастер';
}

function isCancelledCard(row: TireCardRow): boolean {
  if (row.cancelled_at) return true;
  const r = (row.close_result ?? '').toLowerCase();
  const s = (row.status ?? '').toLowerCase();
  return /отмен|не приехал|cancel|no_show/.test(r) || /отмен|cancel|no_show/.test(s);
}

function isClosedPaid(row: TireCardRow): boolean {
  if (isCancelledCard(row)) return false;
  const s = (row.status ?? '').toLowerCase();
  const r = (row.close_result ?? '').toLowerCase();
  return (s === 'закрыта' || s === 'done' || s === 'closed') && (r === '' || r === 'оплата');
}

function isOpenCard(row: TireCardRow): boolean {
  if (isCancelledCard(row)) return false;
  const s = (row.status ?? '').toLowerCase();
  return s === 'открыта' || s === 'pending' || s === 'confirmed';
}

export interface ClosedCard {
  id: string;
  type: 'tire' | 'storage';
  date: string;
  minutes: number;
  time: string;
  title: string;
  radius: string;
  clientName: string;
  source: 'booking' | 'walk_in' | 'storage';
  sourceLabel: string;
  payment: PaymentKind | null;
  paymentLabel: string;
  total: number;
  cash: number;
  card: number;
  shiftId: number | null;
}

function carTitle(row: TireCardRow): string {
  const car = str(row.car_brand) || str(row.car_type) || 'Авто';
  const r = formatRadius(row.car_radius);
  return r ? car + ' · ' + r : car;
}

/** Закрытые оплаченные карточки шиномонтажа и оплаченные приёмки хранения. */
export function buildClosedCards(
  tireRows: TireCardRow[],
  storageRows: StorageCardRow[] = [],
  shiftDates: Map<number, string> = new Map(),
): ClosedCard[] {
  const out: ClosedCard[] = [];
  for (const row of tireRows) {
    if (!isClosedPaid(row)) continue;
    const slot = toMinskMoment(row.slot_at);
    const closed = toMinskMoment(row.closed_at) ?? slot ?? toMinskMoment(row.created_at);
    if (!closed) continue;
    const walk = isWalkIn(row);
    const when = walk ? (toMinskMoment(row.closed_at) ?? closed) : (slot ?? closed);
    const pay = splitPayment(
      row.payment_method,
      num(row.total_amount) || num(row.base_amount),
      row.paid_cash,
      row.paid_terminal,
    );
    const extras = (row.tire_card_extras ?? []).map((e) => str(e?.extras?.name)).filter(Boolean);
    const date = closed.date;
    const minutes = when.date === date ? when.minutes : closed.minutes;
    out.push({
      id: 't' + row.id,
      type: 'tire',
      date,
      minutes,
      time: formatMinutes(minutes),
      title: carTitle(row),
      radius: formatRadius(row.car_radius),
      clientName: str(row.client_name),
      source: walk ? 'walk_in' : 'booking',
      sourceLabel: [walk ? 'Без записи' : 'По записи', ...extras].join(' · '),
      payment: pay.kind,
      paymentLabel: paymentLabel(pay),
      total: pay.total,
      cash: pay.cash,
      card: pay.card,
      shiftId: row.brigade_shift_id ?? null,
    });
  }
  for (const row of storageRows) {
    if (!row.payment_marked) continue;
    const amount = num(row.payment_amount) || num(row.paid_cash) + num(row.paid_terminal);
    if (amount <= 0) continue;
    const created = toMinskMoment(row.created_at);
    const shiftId = row.payment_brigade_shift_id ?? null;
    const date = (shiftId !== null ? shiftDates.get(shiftId) : undefined) ?? created?.date;
    if (!date) continue;
    const pay = splitPayment(row.payment_method, amount, row.paid_cash, row.paid_terminal);
    const minutes = created?.minutes ?? 0;
    out.push({
      id: 's' + row.id,
      type: 'storage',
      date,
      minutes,
      time: formatMinutes(minutes),
      title: 'Хранение · ' + (str(row.contact_name) || str(row.tire_brand) || 'комплект'),
      radius: formatRadius(row.tire_size),
      clientName: str(row.contact_name),
      source: 'storage',
      sourceLabel: ['Хранение', formatRadius(row.tire_size)].filter(Boolean).join(' · '),
      payment: pay.kind,
      paymentLabel: paymentLabel(pay),
      total: pay.total,
      cash: pay.cash,
      card: pay.card,
      shiftId,
    });
  }
  return out.sort((a, b) => (a.date === b.date ? b.minutes - a.minutes : a.date < b.date ? 1 : -1));
}

export interface RenewalRecord {
  at: string;
  months: number;
  from: string | null;
  until: string;
  amount: number;
  method: string;
  cash: number;
  card: number;
  shift_id: number | null;
  by: number | null;
}

function renewalDate(raw: unknown): string | null {
  const v = str(raw);
  if (!v) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : (toMinskMoment(v)?.date ?? null);
}

export function readRenewals(raw: unknown): RenewalRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: RenewalRecord[] = [];
  for (const r of raw as Array<Record<string, unknown>>) {
    if (!r || typeof r !== 'object') continue;
    const amount = Number(r.amount);
    const at = str(r.at);
    if (!at || !Number.isFinite(amount) || amount <= 0) continue;
    const pay = splitPayment(str(r.method), amount, r.cash, r.card);
    const shift = Number(r.shift_id);
    const by = Number(r.by);
    out.push({
      at,
      months: Number(r.months) || 0,
      from: renewalDate(r.from),
      until: renewalDate(r.until) ?? '',
      amount: pay.total,
      method: str(r.method),
      cash: pay.cash,
      card: pay.card,
      shift_id: Number.isInteger(shift) && shift > 0 ? shift : null,
      by: Number.isInteger(by) && by > 0 ? by : null,
    });
  }
  return out;
}

/** Оплаты продлений в виде строк storage_cards для «Кассы» и «Сегодня». */
export function renewalPaymentRows(rows: StorageCardRow[]): StorageCardRow[] {
  const out: StorageCardRow[] = [];
  for (const row of rows) {
    readRenewals(row.renewals).forEach((r, i) => {
      out.push({
        id: -(row.id * 1000 + i + 1),
        contact_name: row.contact_name,
        tire_brand: row.tire_brand,
        tire_size: row.tire_size,
        tire_card_id: row.tire_card_id ?? null,
        status: 'продление',
        payment_marked: true,
        payment_method: r.method,
        payment_amount: r.amount,
        paid_cash: r.cash,
        paid_terminal: r.card,
        payment_brigade_shift_id: r.shift_id,
        created_at: r.at,
      });
    });
  }
  return out;
}

export function filterClosedCards(cards: ClosedCard[], filter: DrawerFilter): ClosedCard[] {
  return filter === 'all' ? cards : cards.filter((c) => c.payment === filter);
}

export interface TodayRevenue {
  cards: ClosedCard[];
  total: number;
  cash: number;
  card: number;
  unassigned: number;
  cars: number;
  bookingCars: number;
  walkInCars: number;
  averageCheck: number;
  /** Среднее за 7 прошлых дней. */
  averageCheckWeek: number;
  averageCheckDeltaPct: number | null;
  storageCount: number;
  storageTotal: number;
  counts: Record<DrawerFilter, number>;
}

function sum(cards: ClosedCard[], key: 'total' | 'cash' | 'card'): number {
  return round2(cards.reduce((acc, c) => acc + c[key], 0));
}

export function buildTodayRevenue(todayIso: string, all: ClosedCard[]): TodayRevenue {
  const cards = all.filter((c) => c.date === todayIso);
  const tires = cards.filter((c) => c.type === 'tire');
  const storage = cards.filter((c) => c.type === 'storage');
  const weekStart = addCalendarDays(todayIso, -7);
  const weekTires = all.filter(
    (c) => c.type === 'tire' && c.date >= weekStart && c.date < todayIso,
  );
  const averageCheck = tires.length ? sum(tires, 'total') / tires.length : 0;
  const averageCheckWeek = weekTires.length ? sum(weekTires, 'total') / weekTires.length : 0;
  const total = sum(cards, 'total');
  const cash = sum(cards, 'cash');
  const card = sum(cards, 'card');
  return {
    cards,
    total,
    cash,
    card,
    unassigned: sum(
      cards.filter((c) => c.payment === null),
      'total',
    ),
    cars: tires.length,
    bookingCars: tires.filter((c) => c.source === 'booking').length,
    walkInCars: tires.filter((c) => c.source === 'walk_in').length,
    averageCheck: round2(averageCheck),
    averageCheckWeek: round2(averageCheckWeek),
    averageCheckDeltaPct:
      averageCheck > 0 && averageCheckWeek > 0
        ? Math.round(((averageCheck - averageCheckWeek) / averageCheckWeek) * 100)
        : null,
    storageCount: storage.length,
    storageTotal: sum(storage, 'total'),
    counts: {
      all: cards.length,
      cash: filterClosedCards(cards, 'cash').length,
      card: filterClosedCards(cards, 'card').length,
      mixed: filterClosedCards(cards, 'mixed').length,
    },
  };
}

/* ---------- 7 дней + сегодня ---------- */

export interface ChartDay {
  date: string;
  label: string;
  revenue: number;
  cars: number;
  bookingCars: number;
  walkInCars: number;
  /** Сумма человеко-часов закрытых смен, как во вкладке «История» на /smeny. */
  hours: number;
  shifts: number;
  isToday: boolean;
}

export type ChartMode = 'hours' | 'revenue' | 'cars';

export interface TodayChart {
  days: ChartDay[];
  avgRevenue: number;
  avgCars: number;
  forecastRevenue: number;
  forecastCars: number;
  hasHistory: boolean;
  avgHours: number;
  closedShifts: number;
  plannedHours: number;
  hoursFailed: boolean;
  defaultMode: ChartMode;
  hasRevenue: boolean;
}

export interface ShiftHoursLike {
  work_date: string;
  status: string;
  members: HistoryMemberLike[];
}

export function formatShiftHours(v: number): string {
  return String(round1(Number.isFinite(v) ? v : 0)).replace('.', ',') + ' ч';
}

/** Человеко-часы закрытых смен по дням, та же формула, что в «Истории» /smeny. */
export function buildShiftHoursSeries(
  todayIso: string,
  shifts: ShiftHoursLike[],
): Array<{ date: string; hours: number; shifts: number }> {
  const out: Array<{ date: string; hours: number; shifts: number }> = [];
  for (let i = -7; i <= 0; i++) {
    const date = addCalendarDays(todayIso, i);
    const list = shifts.filter((s) => s.status === 'закрыта' && s.work_date === date);
    out.push({
      date,
      hours: round1(list.reduce((a, s) => a + shiftManHours(s), 0)),
      shifts: list.length,
    });
  }
  return out;
}

/** Пока выручки за 8 дней нет, по умолчанию показываем часы смен. */
export function defaultChartMode(days: Array<Pick<ChartDay, 'revenue'>>): ChartMode {
  return days.some((d) => d.revenue > 0) ? 'revenue' : 'hours';
}

export function buildChartSeries(
  todayIso: string,
  all: ClosedCard[],
  forecast: { revenue: number; cars: number } = { revenue: 0, cars: 0 },
  hours: { shifts: ShiftHoursLike[] | null; planned?: number } = { shifts: [] },
): TodayChart {
  const hoursSeries = buildShiftHoursSeries(todayIso, hours.shifts ?? []);
  const days: ChartDay[] = [];
  for (let i = -7; i <= 0; i++) {
    const date = addCalendarDays(todayIso, i);
    const list = all.filter((c) => c.date === date);
    const tires = list.filter((c) => c.type === 'tire');
    const hs = hoursSeries[i + 7];
    days.push({
      date,
      label: i === 0 ? 'Сегодня' : formatChartDay(date),
      revenue: sum(list, 'total'),
      cars: tires.length,
      bookingCars: tires.filter((c) => c.source === 'booking').length,
      walkInCars: tires.filter((c) => c.source === 'walk_in').length,
      hours: hs.hours,
      shifts: hs.shifts,
      isToday: i === 0,
    });
  }
  const active = days.filter((d) => !d.isToday && (d.revenue > 0 || d.cars > 0));
  const n = active.length || 1;
  const worked = days.filter((d) => !d.isToday && d.hours > 0);
  const defaultMode = defaultChartMode(days);
  return {
    days,
    avgRevenue: round2(active.reduce((a, d) => a + d.revenue, 0) / n),
    avgCars: round2(active.reduce((a, d) => a + d.cars, 0) / n),
    forecastRevenue: round2(forecast.revenue),
    forecastCars: forecast.cars,
    hasHistory: active.length > 0,
    avgHours: worked.length ? round1(worked.reduce((a, d) => a + d.hours, 0) / worked.length) : 0,
    closedShifts: days.reduce((a, d) => a + d.shifts, 0),
    plannedHours: round1(Math.max(0, hours.planned ?? 0)),
    hoursFailed: hours.shifts === null,
    defaultMode,
    hasRevenue: defaultMode === 'revenue',
  };
}

/** Плановые человеко-часы на сегодня: длительность окна × число мастеров. */
export function plannedManHours(hours: number | null | undefined, masters: number): number {
  return hours && hours > 0 && masters > 0 ? round1(hours * masters) : 0;
}

export interface ChartGeometry {
  min: number;
  max: number;
  points: Array<{ x: number; y: number; value: number }>;
  line: string;
  area: string;
  avgY: number;
  forecastY: number;
}

export function smoothLinePath(points: Array<{ x: number; y: number }>): string {
  if (!points.length) return '';
  const f = (n: number) => Math.round(n * 10) / 10;
  let d = 'M ' + f(points[0].x) + ' ' + f(points[0].y);
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const cx = f((a.x + b.x) / 2);
    d += ' C ' + cx + ' ' + f(a.y) + ', ' + cx + ' ' + f(b.y) + ', ' + f(b.x) + ' ' + f(b.y);
  }
  return d;
}

export function buildChartGeometry(
  values: number[],
  avg: number,
  forecast: number,
  box: { left: number; right: number; top: number; bottom: number },
): ChartGeometry {
  const last = values[values.length - 1] ?? 0;
  const hi = Math.max(0, ...values, avg, last + forecast);
  const lo = Math.min(...values, hi);
  const span = hi - lo;
  const min = lo > 0 && span > 0 ? Math.max(0, lo - span * 0.5) : 0;
  const max = hi > 0 ? hi + Math.max(1, (hi - min) * 0.08) : 1;
  const yOf = (v: number) => box.bottom - ((v - min) / (max - min)) * (box.bottom - box.top);
  const xOf = (i: number) =>
    values.length <= 1 ? box.left : box.left + (i / (values.length - 1)) * (box.right - box.left);
  const points = values.map((value, i) => ({ x: xOf(i), y: yOf(value), value }));
  const line = smoothLinePath(points);
  const area = points.length
    ? line +
      ' L ' +
      points[points.length - 1].x +
      ' ' +
      box.bottom +
      ' L ' +
      points[0].x +
      ' ' +
      box.bottom +
      ' Z'
    : '';
  return { min, max, points, line, area, avgY: yOf(avg), forecastY: yOf(last + forecast) };
}

/* ---------- Записи и шкала дня ---------- */

export type BookingState = 'done' | 'upcoming' | 'waiting';

export interface TodayBooking {
  id: number;
  date: string;
  minutes: number;
  time: string;
  title: string;
  typeLabel: string;
  clientName: string;
  clientPhone: string;
  radius: string;
  sourceLabel: string;
  state: BookingState;
  isConfirmed: boolean;
  statusLabel: string;
  amount: number;
  extras: string[];
  storageLabel: string | null;
  postId: number | null;
}

function phoneKey(p: unknown): string {
  const digits = str(p).replace(/\D/g, '');
  return digits.length >= 7 ? digits.slice(-9) : '';
}

function isStored(row: StorageCardRow): boolean {
  return (
    row.status === 'шины приняты' ||
    row.status === 'stored' ||
    row.status === 'booked_out' ||
    row.status === 'overdue'
  );
}

function storageFor(row: TireCardRow, stored: StorageCardRow[]): StorageCardRow | null {
  const phone = phoneKey(row.client_phone);
  return (
    stored.find(
      (s) =>
        (row.storage_card_id != null && s.id === row.storage_card_id) ||
        (row.client_id != null && s.client_id === row.client_id) ||
        (phone !== '' && phoneKey(s.contact_phone) === phone),
    ) ?? null
  );
}

export function buildBookingsForDate(
  dateIso: string,
  rows: TireCardRow[],
  now: { date: string; minutes: number },
  storageRows: StorageCardRow[] = [],
): TodayBooking[] {
  const stored = storageRows.filter(isStored);
  const out: TodayBooking[] = [];
  for (const row of rows) {
    if (isWalkIn(row) || isCancelledCard(row)) continue;
    const done = isClosedPaid(row);
    if (!done && !isOpenCard(row)) continue;
    const slot = toMinskMoment(row.slot_at);
    if (!slot || slot.date !== dateIso) continue;
    const past = slot.date < now.date || (slot.date === now.date && slot.minutes < now.minutes);
    const state: BookingState = done ? 'done' : past ? 'waiting' : 'upcoming';
    const confirmed = Boolean(row.is_confirmed);
    const radius = formatRadius(row.car_radius);
    const storage = done ? null : storageFor(row, stored);
    const cell = storage ? str(storage.cell) : '';
    out.push({
      id: row.id,
      date: slot.date,
      minutes: slot.minutes,
      time: formatMinutes(slot.minutes),
      title: carTitle(row),
      typeLabel: [str(row.car_type) || str(row.car_brand) || 'Авто', radius]
        .filter(Boolean)
        .join(' · '),
      clientName: str(row.client_name),
      clientPhone: str(row.client_phone),
      radius,
      sourceLabel: row.source === 'звонок' || row.source === 'phone' ? 'по звонку' : 'с сайта',
      state,
      isConfirmed: confirmed,
      statusLabel:
        state === 'done'
          ? 'Закрыта'
          : state === 'waiting'
            ? 'Ждёт отметки'
            : confirmed
              ? 'Подтверждена'
              : 'Ожидает',
      amount: round2(num(row.total_amount) || num(row.base_amount)),
      extras: (row.tire_card_extras ?? []).map((e) => str(e?.extras?.name)).filter(Boolean),
      storageLabel: storage ? (cell ? 'Склад ' + cell : 'Шины на складе') : null,
      postId: row.post_id ?? null,
    });
  }
  return out.sort((a, b) => a.minutes - b.minutes || a.id - b.id);
}

export interface FreeSlot {
  minutes: number;
  time: string;
  free: number;
}

export const DEFAULT_POSTS = 2;
export const DEFAULT_SLOT = 30;

export function normalizeSlotConfig(posts?: number | null, slotMinutes?: number | null) {
  const p = num(posts);
  const s = num(slotMinutes);
  return {
    posts: p > 0 ? Math.round(p) : DEFAULT_POSTS,
    slotMinutes: s >= 10 && s <= 180 ? Math.round(s) : DEFAULT_SLOT,
  };
}

/** Будущие окна рабочего дня, где свободен хотя бы один пост. */
export function buildFreeSlots(input: {
  openTime: string | null;
  closeTime: string | null;
  nowMinutes: number;
  bookings: Array<Pick<TodayBooking, 'minutes'>>;
  posts?: number | null;
  slotMinutes?: number | null;
}): FreeSlot[] {
  const open = parseHm(input.openTime);
  const close = parseHm(input.closeTime);
  if (open === null || close === null || close <= open) return [];
  const { posts, slotMinutes } = normalizeSlotConfig(input.posts, input.slotMinutes);
  const out: FreeSlot[] = [];
  for (let m = open; m + slotMinutes <= close; m += slotMinutes) {
    if (m < input.nowMinutes) continue;
    const busy = input.bookings.filter((b) => b.minutes >= m && b.minutes < m + slotMinutes).length;
    if (busy < posts) out.push({ minutes: m, time: formatMinutes(m), free: posts - busy });
  }
  return out;
}

/** Несколько окон, равномерно разнесённых по остатку дня. */
export function pickSpreadSlots(slots: FreeSlot[], count = 3): FreeSlot[] {
  if (slots.length <= count) return slots;
  if (count <= 1) return slots.slice(0, count);
  return Array.from(
    { length: count },
    (_, i) => slots[Math.round((i * (slots.length - 1)) / (count - 1))],
  );
}

export interface EmptyTimeline {
  /** Подпись прошедшей части дня «09:00-сейчас», null до открытия. */
  pastRange: string | null;
  /** Не больше 10 свободных окон для сетки 2×5. */
  slots: FreeSlot[];
  caption: string;
  isEnded: boolean;
}

export function postsFreeLabel(posts: number): string {
  if (posts === 1) return 'Пост свободен';
  return (
    'Все ' +
    posts +
    ' ' +
    pluralWord(posts, 'пост', 'поста', 'постов') +
    ' ' +
    pluralWord(posts, 'свободен', 'свободны', 'свободны')
  );
}

export function buildEmptyTimeline(
  tl: Pick<
    TodayTimeline,
    | 'isOpen'
    | 'openTime'
    | 'closeTime'
    | 'nowMinutes'
    | 'nowTime'
    | 'freeSlots'
    | 'posts'
    | 'bookings'
  >,
): EmptyTimeline | null {
  if (!tl.isOpen || tl.bookings.length > 0) return null;
  const open = parseHm(tl.openTime) ?? 0;
  const close = parseHm(tl.closeTime) ?? 0;
  const isEnded = tl.nowMinutes >= close || (tl.freeSlots.length === 0 && tl.nowMinutes > open);
  return {
    pastRange:
      tl.nowMinutes > open
        ? tl.openTime + '–' + (tl.nowMinutes >= close ? tl.closeTime : tl.nowTime)
        : null,
    slots: pickSpreadSlots(tl.freeSlots, 10),
    caption:
      tl.freeSlots.length > 0
        ? postsFreeLabel(tl.posts) + ' · нажмите на время для записи'
        : 'Рабочий день закончился, записей не было',
    isEnded,
  };
}

export type TimelineCell =
  { kind: 'booking'; booking: TodayBooking } | { kind: 'free'; slot: FreeSlot };

export interface TimelineColumn {
  startMinutes: number;
  cells: TimelineCell[];
}

export interface TodayTimeline {
  isOpen: boolean;
  openTime: string | null;
  closeTime: string | null;
  nowMinutes: number;
  nowTime: string;
  /** Позиция линии «Сейчас» в процентах шкалы, null вне рабочих часов. */
  nowPct: number | null;
  axis: string[];
  columns: TimelineColumn[];
  lanes: number;
  bookings: TodayBooking[];
  walkIns: ClosedCard[];
  freeSlots: FreeSlot[];
  quickSlots: FreeSlot[];
  remainingCount: number;
  remainingAmount: number;
  posts: number;
  slotMinutes: number;
}

export function buildTodayTimeline(input: {
  todayIso: string;
  nowMinutes: number;
  openTime: string | null;
  closeTime: string | null;
  rows: TireCardRow[];
  storageRows?: StorageCardRow[];
  closedToday: ClosedCard[];
  posts?: number | null;
  slotMinutes?: number | null;
}): TodayTimeline {
  const cfg = normalizeSlotConfig(input.posts, input.slotMinutes);
  const bookings = buildBookingsForDate(
    input.todayIso,
    input.rows,
    { date: input.todayIso, minutes: input.nowMinutes },
    input.storageRows,
  );
  const open = parseHm(input.openTime);
  const close = parseHm(input.closeTime);
  const isOpen = open !== null && close !== null && close > open;
  const freeSlots = isOpen
    ? buildFreeSlots({
        openTime: input.openTime,
        closeTime: input.closeTime,
        nowMinutes: input.nowMinutes,
        bookings,
        posts: cfg.posts,
        slotMinutes: cfg.slotMinutes,
      })
    : [];
  const quickSlots = pickSpreadSlots(freeSlots, 3);
  const remaining = bookings.filter((b) => b.state !== 'done');

  const axis: string[] = [];
  const columns: TimelineColumn[] = [];
  let nowPct: number | null = null;
  if (isOpen) {
    const len = close - open;
    if (input.nowMinutes >= open && input.nowMinutes <= close) {
      nowPct = Math.round(((input.nowMinutes - open) / len) * 1000) / 10;
    }
    const step = len > 14 * 60 ? 120 : 60;
    for (let m = open; m < close; m += step) axis.push(formatMinutes(m));
    const count = len >= 6 * 60 ? 6 : Math.max(2, Math.ceil(len / 60));
    const width = len / count;
    for (let i = 0; i < count; i++)
      columns.push({ startMinutes: Math.round(open + i * width), cells: [] });
    const colOf = (m: number) =>
      columns[Math.min(count - 1, Math.max(0, Math.floor((m - open) / width)))];
    for (const b of bookings) colOf(b.minutes).cells.push({ kind: 'booking', booking: b });
    for (const s of quickSlots) {
      const col = colOf(s.minutes);
      if (col.cells.length < 2) col.cells.push({ kind: 'free', slot: s });
    }
    for (const col of columns) {
      col.cells.sort((a, b) => cellMinutes(a) - cellMinutes(b));
    }
  }

  return {
    isOpen,
    openTime: isOpen ? formatMinutes(open) : null,
    closeTime: isOpen ? formatMinutes(close) : null,
    nowMinutes: input.nowMinutes,
    nowTime: formatMinutes(input.nowMinutes),
    nowPct,
    axis,
    columns,
    lanes: Math.max(2, ...columns.map((c) => c.cells.length)),
    bookings,
    walkIns: input.closedToday
      .filter((c) => c.source === 'walk_in')
      .sort((a, b) => a.minutes - b.minutes),
    freeSlots,
    quickSlots,
    remainingCount: remaining.length,
    remainingAmount: round2(remaining.reduce((a, b) => a + b.amount, 0)),
    posts: cfg.posts,
    slotMinutes: cfg.slotMinutes,
  };
}

export function cellMinutes(c: TimelineCell): number {
  return c.kind === 'booking' ? c.booking.minutes : c.slot.minutes;
}

export interface UpcomingBookings {
  mode: 'today' | 'tomorrow' | 'empty';
  items: TodayBooking[];
  total: number;
}

export function buildUpcomingBookings(
  todayBookings: TodayBooking[],
  tomorrowBookings: TodayBooking[],
  nowMinutes: number,
  limit = 4,
): UpcomingBookings {
  const soon = todayBookings.filter((b) => b.state !== 'done' && b.minutes >= nowMinutes - 60);
  if (soon.length) return { mode: 'today', items: soon.slice(0, limit), total: soon.length };
  const tomorrow = tomorrowBookings.filter((b) => b.state !== 'done');
  if (tomorrow.length) {
    return {
      mode: 'tomorrow',
      items: tomorrow.slice(0, Math.min(3, limit)),
      total: tomorrow.length,
    };
  }
  return { mode: 'empty', items: [], total: 0 };
}

/* ---------- Факты для сигналов ---------- */

export type CashCheckStatus = 'ok' | 'mismatch' | 'mixed_up' | 'pending';

export interface CashCheck {
  shiftId: number;
  date: string;
  status: CashCheckStatus;
  cardsTotal: number;
  factTotal: number;
  diffCash: number;
  diffCard: number;
  diffTotal: number;
}

export function buildCashChecks(
  todayIso: string,
  shifts: ClosedShiftRow[],
  cashRows: ShiftCashRow[],
  cards: ClosedCard[],
): CashCheck[] {
  const latest = new Map<number, ShiftCashRow>();
  for (const r of cashRows) {
    const prev = latest.get(r.brigade_shift_id);
    if (!prev || str(r.entered_at) >= str(prev.entered_at)) latest.set(r.brigade_shift_id, r);
  }
  const out: CashCheck[] = [];
  for (const s of shifts) {
    if (s.status !== 'закрыта' || s.work_date > todayIso) continue;
    const list = cards.filter((c) => c.shiftId === s.id);
    const fact = latest.get(s.id);
    const cardsCash = sum(list, 'cash');
    const cardsCard = sum(list, 'card');
    const cardsTotal = round2(cardsCash + cardsCard);
    if (!fact) {
      if (cardsTotal > 0) {
        out.push({
          shiftId: s.id,
          date: s.work_date,
          status: 'pending',
          cardsTotal,
          factTotal: 0,
          diffCash: 0,
          diffCard: 0,
          diffTotal: 0,
        });
      }
      continue;
    }
    const diffCash = round2(num(fact.cash_amount) - cardsCash);
    const diffCard = round2(num(fact.card_amount) - cardsCard);
    const diffTotal = round2(diffCash + diffCard);
    out.push({
      shiftId: s.id,
      date: s.work_date,
      status: diffTotal !== 0 ? 'mismatch' : diffCash !== 0 || diffCard !== 0 ? 'mixed_up' : 'ok',
      cardsTotal,
      factTotal: round2(num(fact.cash_amount) + num(fact.card_amount)),
      diffCash,
      diffCard,
      diffTotal,
    });
  }
  return out.sort((a, b) => (a.date === b.date ? b.shiftId - a.shiftId : a.date < b.date ? 1 : -1));
}

export interface ActiveIssue {
  id: number;
  title: string;
  date: string | null;
}

export function buildActiveIssues(todayIso: string, rows: TechnicalIssueRow[]): ActiveIssue[] {
  const from = addCalendarDays(todayIso, -7);
  const out: ActiveIssue[] = [];
  for (const r of rows) {
    if (r.resolved_at) continue;
    const status = str(r.status).toLowerCase();
    if (/resolved|closed|fixed|закрыт|решен|устран/.test(status)) continue;
    const date = toMinskMoment(r.event_at)?.date ?? null;
    if (!status && (!date || date < from)) continue;
    const parts = [str(r.device), str(r.issue_type)].filter(Boolean);
    const ctx = str(r.context);
    const title =
      ctx && ctx.length <= 60
        ? [str(r.device) || str(r.issue_type), ctx].filter(Boolean).join(' · ')
        : parts.join(' · ');
    out.push({ id: r.id, title: title || 'Техническая неполадка', date });
  }
  return out;
}

export interface StorageSummary {
  storedCount: number;
  overdue: Array<{ id: number; name: string; daysOverdue: number | null }>;
}

export function buildStorageSummary(todayIso: string, rows: StorageCardRow[]): StorageSummary {
  const stored = rows.filter(isStored);
  const overdue: StorageSummary['overdue'] = [];
  for (const s of stored) {
    const raw = str(s.paid_until) || str(s.storage_until) || str(s.expires_at);
    const until = raw
      ? /^\d{4}-\d{2}-\d{2}$/.test(raw)
        ? raw
        : (toMinskMoment(raw)?.date ?? '')
      : '';
    if (until && until < todayIso) {
      const days = Math.round(
        (Date.parse(todayIso + 'T12:00:00Z') - Date.parse(until + 'T12:00:00Z')) / 86400000,
      );
      overdue.push({ id: s.id, name: str(s.contact_name) || 'Комплект', daysOverdue: days });
    } else if (s.status === 'overdue') {
      overdue.push({ id: s.id, name: str(s.contact_name) || 'Комплект', daysOverdue: null });
    }
  }
  return { storedCount: stored.length, overdue };
}

export type AttentionKind =
  | 'unclosed_shift'
  | 'cash_mismatch'
  | 'issue'
  | 'storage_overdue'
  | 'unassigned_days'
  | 'brigades_without_brigadier'
  | 'absences_today';

export interface AttentionItem {
  id: string;
  kind: AttentionKind;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  text: string;
  href: string;
  linkLabel: string;
}

export interface AttentionInput {
  unclosedShift: {
    shiftId: number;
    workDate: string;
    daysAgo: number;
    brigadierName: string;
    brigadeName: string;
  } | null;
  cashChecks: CashCheck[];
  issues: ActiveIssue[];
  storage: StorageSummary;
  upcomingDays: Array<{ date: string; label: string; assigned: boolean; isDayOff: boolean }>;
  brigadesWithoutBrigadier: Array<{ brigadeId: number; name: string }>;
  absences: {
    items: Array<{ name: string; label: string; isScheduledToday: boolean }>;
    absentCount: number;
    inServiceCount: number;
    totalActiveMasters: number;
  };
}

export function describeCashCheck(c: CashCheck): string {
  const day = formatUpcomingDayLabel(c.date).replace(',', '');
  if (c.status === 'mismatch') return day + ' · касса ' + formatSigned(c.diffTotal) + ' BYN';
  if (c.status === 'mixed_up') return day + ' · пересорт оплаты';
  if (c.status === 'pending') return day + ' · касса ожидает факт';
  return day + ' · Сошлось (' + formatMoney(c.factTotal) + ' BYN)';
}

function cashDetail(c: CashCheck): string {
  if (c.status === 'pending')
    return 'По карточкам ' + formatMoney(c.cardsTotal) + ' BYN · факт не внесён';
  if (c.status === 'mixed_up') {
    return 'Нал ' + formatSigned(c.diffCash) + ' · карта ' + formatSigned(c.diffCard);
  }
  const bits: string[] = [];
  if (c.diffCash) bits.push(c.diffCash < 0 ? 'наличные меньше' : 'наличные больше');
  if (c.diffCard) bits.push(c.diffCard < 0 ? 'по карте меньше' : 'по карте больше');
  return 'Закрытая смена · ' + bits.join(', ');
}

export function buildAttentionItems(input: AttentionInput): AttentionItem[] {
  const items: AttentionItem[] = [];
  const u = input.unclosedShift;
  if (u) {
    items.push({
      id: 'shift-' + u.shiftId,
      kind: 'unclosed_shift',
      severity: 'critical',
      title:
        u.daysAgo === 1
          ? 'Вчерашняя смена не закрыта'
          : 'Смена с ' + formatPrevShiftDay(u.workDate) + ' не закрыта',
      text: u.brigadeName + ' · бригадир ' + u.brigadierName,
      href: '/smeny',
      linkLabel: 'Смены',
    });
  }
  for (const c of input.cashChecks.filter((x) => x.status !== 'ok')) {
    items.push({
      id: 'cash-' + c.shiftId,
      kind: 'cash_mismatch',
      severity: c.status === 'mismatch' ? 'critical' : c.status === 'mixed_up' ? 'warning' : 'info',
      title: describeCashCheck(c),
      text: cashDetail(c),
      href: '/kassa',
      linkLabel: 'Касса',
    });
  }
  for (const i of input.issues) {
    items.push({
      id: 'issue-' + i.id,
      kind: 'issue',
      severity: 'critical',
      title: i.title,
      text: i.date ? 'Активная неполадка с ' + formatPrevShiftDay(i.date) : 'Активная неполадка',
      href: '/nepoladki',
      linkLabel: 'Неполадки',
    });
  }
  const od = input.storage.overdue;
  if (od.length) {
    items.push({
      id: 'storage-overdue',
      kind: 'storage_overdue',
      severity: 'warning',
      title:
        'Склад · ' +
        od.length +
        ' ' +
        pluralWord(
          od.length,
          'комплект просрочен',
          'комплекта просрочены',
          'комплектов просрочены',
        ),
      text:
        od
          .slice(0, 3)
          .map((o) => o.name + (o.daysOverdue ? ' (' + o.daysOverdue + ' дн.)' : ''))
          .join(', ') + (od.length > 3 ? ' и ещё ' + (od.length - 3) : ''),
      href: '/hranenie',
      linkLabel: 'Склад',
    });
  }
  const gaps = input.upcomingDays.filter((d) => !d.assigned && !d.isDayOff);
  if (gaps.length) {
    items.push({
      id: 'gaps',
      kind: 'unassigned_days',
      severity: 'warning',
      title:
        gaps.length === 1
          ? gaps[0].label + ' · смена без бригады'
          : 'График · ' +
            gaps.length +
            ' ' +
            pluralWord(gaps.length, 'день', 'дня', 'дней') +
            ' без бригады',
      text:
        gaps.length === 1
          ? 'Пробел в графике на ближайшие 3 дня'
          : gaps.map((g) => g.label).join(' · '),
      href: '/grafik?day=' + gaps[0].date,
      linkLabel: 'График',
    });
  }
  const nb = input.brigadesWithoutBrigadier;
  if (nb.length) {
    items.push({
      id: 'brigadiers',
      kind: 'brigades_without_brigadier',
      severity: 'warning',
      title:
        nb.length === 1
          ? nb[0].name + ' без бригадира'
          : nb.length +
            ' ' +
            pluralWord(nb.length, 'бригада', 'бригады', 'бригад') +
            ' без бригадира',
      text: nb.length === 1 ? 'Назначьте бригадира в Персонале' : nb.map((b) => b.name).join(', '),
      href: '/brigady?tab=brigades',
      linkLabel: 'Персонал',
    });
  }
  const ab = input.absences;
  if (ab.absentCount > 0) {
    const scheduled = ab.items.filter((i) => i.isScheduledToday);
    items.push({
      id: 'absences',
      kind: 'absences_today',
      severity: scheduled.length ? 'warning' : 'info',
      title: scheduled.length
        ? scheduled.length === 1
          ? scheduled[0].name + ' отсутствует, но стоит в смене'
          : scheduled.length +
            ' ' +
            pluralWord(scheduled.length, 'отсутствующий', 'отсутствующих', 'отсутствующих') +
            ' стоят в смене'
        : 'Сегодня отсутствуют: ' +
          ab.absentCount +
          ' · в строю ' +
          ab.inServiceCount +
          ' из ' +
          ab.totalActiveMasters,
      text: (scheduled.length ? scheduled : ab.items)
        .map((i) => i.name + ' (' + i.label + ')')
        .join(', '),
      href: '/brigady?tab=absences',
      linkLabel: 'Отсутствия',
    });
  }
  const rank = { critical: 0, warning: 1, info: 2 };
  return items.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

/* ---------- Состав смены ---------- */

export interface StaffBoard {
  active: Array<{ staffId: number; name: string; isBrigadier: boolean }>;
  paused: Array<{ staffId: number; name: string; isBrigadier: boolean }>;
  all: Array<{
    staffId: number;
    name: string;
    shortName: string;
    isBrigadier: boolean;
    isPaused: boolean;
    isAbsent: boolean;
  }>;
  inServiceCount: number;
  absentCount: number;
}

export function buildStaffBoard(
  shift:
    | {
        state: 'open';
        members: Array<{
          staffId: number;
          name: string;
          isBrigadier: boolean;
          isPaused: boolean;
          isFinished: boolean;
        }>;
      }
    | {
        state: 'planned';
        members: Array<{
          staffId: number;
          name: string;
          isBrigadier: boolean;
          absence: unknown | null;
        }>;
      },
  absences: { inServiceCount: number; absentCount: number },
): StaffBoard {
  const all =
    shift.state === 'open'
      ? shift.members
          .filter((m) => !m.isFinished)
          .map((m) => ({
            staffId: m.staffId,
            name: m.name,
            shortName: m.name.split(' ')[0],
            isBrigadier: m.isBrigadier,
            isPaused: m.isPaused,
            isAbsent: false,
          }))
      : shift.members.map((m) => ({
          staffId: m.staffId,
          name: m.name,
          shortName: m.name.split(' ')[0],
          isBrigadier: m.isBrigadier,
          isPaused: false,
          isAbsent: m.absence !== null,
        }));
  // Одинаковые имена в одной смене различаем инициалом фамилии.
  const seen = new Map<string, number>();
  for (const p of all) seen.set(p.shortName, (seen.get(p.shortName) ?? 0) + 1);
  for (const p of all) {
    const last = p.name.split(' ')[1];
    if ((seen.get(p.shortName) ?? 0) > 1 && last)
      p.shortName = p.shortName + ' ' + last.charAt(0) + '.';
  }
  const pick = (p: (typeof all)[number]) => ({
    staffId: p.staffId,
    name: p.name,
    isBrigadier: p.isBrigadier,
  });
  return {
    active: shift.state === 'open' ? all.filter((p) => !p.isPaused).map(pick) : [],
    paused: all.filter((p) => p.isPaused).map(pick),
    all,
    inServiceCount: absences.inServiceCount,
    absentCount: absences.absentCount,
  };
}

/* ---------- Пустые состояния ---------- */

export const DEFAULT_SITE_URL = 'https://viauto-service.vercel.app';

/** Публичная страница записи на сайте (/zapis), тот же адрес сайта, что в настройках. */
export function buildBookingUrl(siteUrl?: string | null): string {
  const raw = (siteUrl ?? '').trim();
  let base = DEFAULT_SITE_URL;
  if (/^https?:\/\//i.test(raw)) {
    try {
      const u = new URL(raw);
      base = u.origin + u.pathname.replace(/\/+$/, '');
    } catch {
      base = DEFAULT_SITE_URL;
    }
  }
  return base.replace(/\/(zapis|booking)$/, '') + '/zapis';
}

export interface DayReadiness {
  hoursLabel: string;
  postsLabel: string;
  masters: number;
  absences: number;
  staffLabel: string;
  brigadeKey: string;
  brigadeLabel: string;
  brigadeHref: string;
  hasBrigade: boolean;
  canOpenShift: boolean;
  bookingsLabel: string;
}

export function buildDayReadiness(input: {
  todayIso: string;
  timeline: Pick<
    TodayTimeline,
    'isOpen' | 'openTime' | 'closeTime' | 'posts' | 'bookings' | 'remainingCount'
  >;
  shift:
    | { state: 'open'; brigadeName: string; members: Array<unknown> }
    | {
        state: 'planned';
        isDayOff: boolean;
        isAssigned: boolean;
        brigadeName: string;
        members: Array<unknown>;
      };
  absences: { inServiceCount: number; absentCount: number };
}): DayReadiness {
  const { timeline: tl, shift } = input;
  const masters = input.absences.inServiceCount;
  const absences = input.absences.absentCount;
  const isOpenShift = shift.state === 'open';
  const assigned = shift.state === 'open' || shift.isAssigned;
  const dayOff = shift.state === 'planned' && (shift.isDayOff || (!tl.isOpen && !shift.isAssigned));
  const n = tl.bookings.length;
  return {
    hoursLabel: tl.isOpen ? tl.openTime + '–' + tl.closeTime : 'Выходной',
    postsLabel: tl.posts + ' ' + pluralWord(tl.posts, 'пост', 'поста', 'постов'),
    masters,
    absences,
    staffLabel:
      masters +
      ' ' +
      pluralWord(masters, 'мастер', 'мастера', 'мастеров') +
      ' · ' +
      absences +
      ' ' +
      pluralWord(absences, 'отсутствие', 'отсутствия', 'отсутствий'),
    brigadeKey: isOpenShift ? 'Смена идёт' : 'Бригада по графику',
    brigadeLabel: dayOff ? 'Выходной' : assigned ? shift.brigadeName : 'Не назначена',
    brigadeHref: isOpenShift ? '/smeny' : '/grafik?day=' + input.todayIso,
    hasBrigade: assigned,
    canOpenShift: !isOpenShift && !dayOff,
    bookingsLabel: n === 0 ? '0 записей' : n + ' ' + pluralWord(n, 'запись', 'записи', 'записей'),
  };
}

export interface HealthCheck {
  id: 'yesterday_shift' | 'issues' | 'storage';
  label: string;
  meta: string;
  href: string;
}

/** Только честно подтверждённые «В норме»: проваленная проверка или сбой загрузки скрывают строку. */
export function buildHealthChecks(input: {
  todayIso: string;
  attentionCount: number;
  unclosedShift: unknown | null;
  shiftHistory: ShiftHoursLike[] | null;
  issues: ActiveIssue[];
  storageRows: StorageCardRow[];
  posts: number;
  failed: MonitorSource[];
  dbConnected?: boolean;
}): HealthCheck[] {
  if (input.attentionCount > 1) return [];
  const out: HealthCheck[] = [];
  const yesterday = addCalendarDays(input.todayIso, -1);
  if (input.shiftHistory && !input.unclosedShift) {
    const y = input.shiftHistory.filter((s) => s.status === 'закрыта' && s.work_date === yesterday);
    if (y.length > 0) {
      out.push({
        id: 'yesterday_shift',
        label: y.length === 1 ? 'Вчерашняя смена закрыта' : 'Вчерашние смены закрыты',
        meta: formatShiftHours(y.reduce((a, s) => a + shiftManHours(s), 0)),
        href: '/smeny?tab=history',
      });
    }
  }
  const db = input.dbConnected !== false;
  if (db && !input.failed.includes('technical_issues') && input.issues.length === 0) {
    out.push({
      id: 'issues',
      label: 'Открытых неполадок нет',
      meta: input.posts + ' ' + pluralWord(input.posts, 'пост', 'поста', 'постов'),
      href: '/nepoladki',
    });
  }
  if (db && !input.failed.includes('storage_cards')) {
    const stored = input.storageRows.filter(isStored);
    const summary = buildStorageSummary(input.todayIso, input.storageRows);
    const allKnown = stored.every((s) =>
      Boolean(str(s.paid_until) || str(s.storage_until) || str(s.expires_at)),
    );
    if (summary.overdue.length === 0 && allKnown) {
      out.push({
        id: 'storage',
        label: 'Склад без просрочек',
        meta: stored.length === 0 ? 'склад пуст' : '0 просрочек',
        href: '/hranenie',
      });
    }
  }
  return out;
}

/** Короткая сводка «Ср нет · Чт Бриг. 2». */
export function compactUpcomingDay(d: {
  label: string;
  assigned: boolean;
  isDayOff: boolean;
  brigadeName: string;
}): {
  weekday: string;
  value: string;
} {
  const weekday = d.label.split(',')[0].trim();
  const value = d.isDayOff
    ? 'выходной'
    : d.assigned
      ? d.brigadeName.replace(/^Бригада\s+/i, 'Бриг. ')
      : 'нет';
  return { weekday, value };
}

/* ---------- Итог монитора ---------- */

export type MonitorSource =
  'tire_cards' | 'storage_cards' | 'shift_cash' | 'brigade_shifts' | 'technical_issues';

export interface MonitorRows {
  tireCards: TireCardRow[];
  storageCards: StorageCardRow[];
  shiftCash: ShiftCashRow[];
  closedShifts: ClosedShiftRow[];
  issues: TechnicalIssueRow[];
  failed: MonitorSource[];
  /** false, если база не подключена: тогда проверки «В норме» по ней не показываем. */
  dbConnected?: boolean;
}

export function emptyMonitorRows(failed: MonitorSource[] = [], dbConnected = true): MonitorRows {
  return {
    tireCards: [],
    storageCards: [],
    shiftCash: [],
    closedShifts: [],
    issues: [],
    failed,
    dbConnected,
  };
}

export interface TodayMonitor {
  nowMinutes: number;
  nowTime: string;
  staff: StaffBoard;
  revenue: TodayRevenue;
  chart: TodayChart;
  timeline: TodayTimeline;
  upcoming: UpcomingBookings;
  cashChecks: CashCheck[];
  lastCashCheck: string | null;
  issues: ActiveIssue[];
  storage: StorageSummary;
  attention: AttentionItem[];
  failedSources: MonitorSource[];
  emptyTimeline: EmptyTimeline | null;
  health: HealthCheck[];
}

export function buildTodayMonitor(input: {
  todayIso: string;
  nowMinutes: number;
  openTime: string | null;
  closeTime: string | null;
  rows: MonitorRows;
  posts?: number | null;
  slotMinutes?: number | null;
  staff: StaffBoard;
  base: Omit<AttentionInput, 'cashChecks' | 'issues' | 'storage'>;
  shiftHistory?: ShiftHoursLike[] | null;
  plannedHours?: number;
}): TodayMonitor {
  const { rows, todayIso } = input;
  const shiftDates = new Map(rows.closedShifts.map((s) => [s.id, s.work_date]));
  const closed = buildClosedCards(rows.tireCards, rows.storageCards, shiftDates);
  const revenue = buildTodayRevenue(todayIso, closed);
  const timeline = buildTodayTimeline({
    todayIso,
    nowMinutes: input.nowMinutes,
    openTime: input.openTime,
    closeTime: input.closeTime,
    rows: rows.tireCards,
    storageRows: rows.storageCards,
    closedToday: revenue.cards,
    posts: input.posts,
    slotMinutes: input.slotMinutes,
  });
  if (rows.failed.includes('tire_cards')) {
    timeline.freeSlots = [];
    timeline.quickSlots = [];
    for (const col of timeline.columns) col.cells = col.cells.filter((c) => c.kind !== 'free');
  }
  const shiftHistory = input.shiftHistory === undefined ? [] : input.shiftHistory;
  const chart = buildChartSeries(
    todayIso,
    closed,
    { revenue: timeline.remainingAmount, cars: timeline.remainingCount },
    { shifts: shiftHistory, planned: input.plannedHours },
  );
  const tomorrow = buildBookingsForDate(
    addCalendarDays(todayIso, 1),
    rows.tireCards,
    { date: todayIso, minutes: input.nowMinutes },
    rows.storageCards,
  );
  const cashBroken =
    rows.failed.includes('shift_cash') ||
    rows.failed.includes('tire_cards') ||
    rows.failed.includes('storage_cards');
  const cashChecks = cashBroken
    ? []
    : buildCashChecks(todayIso, rows.closedShifts, rows.shiftCash, closed);
  const issues = buildActiveIssues(todayIso, rows.issues);
  const storage = buildStorageSummary(todayIso, rows.storageCards);
  const attention = buildAttentionItems({ ...input.base, cashChecks, issues, storage });
  const last = cashChecks.find((c) => c.status !== 'pending');
  return {
    nowMinutes: input.nowMinutes,
    nowTime: formatMinutes(input.nowMinutes),
    staff: input.staff,
    revenue,
    chart,
    timeline,
    upcoming: buildUpcomingBookings(timeline.bookings, tomorrow, input.nowMinutes),
    cashChecks,
    lastCashCheck: last ? describeCashCheck(last) : null,
    issues,
    storage,
    attention,
    failedSources: rows.failed,
    emptyTimeline: rows.failed.includes('tire_cards') ? null : buildEmptyTimeline(timeline),
    health: buildHealthChecks({
      todayIso,
      attentionCount: attention.length,
      unclosedShift: input.base.unclosedShift,
      shiftHistory,
      issues,
      storageRows: rows.storageCards,
      posts: timeline.posts,
      failed: rows.failed,
      dbConnected: rows.dbConnected,
    }),
  };
}
