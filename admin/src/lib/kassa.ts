/**
 * Чистые расчёты экрана «Касса» (v2): сверка смены, KPI периода,
 * фильтры, проверка ввода факта и CSV. Без fs и обращений к БД,
 * поэтому модуль безопасен на клиенте.
 */

import { addCalendarDays } from './smeny-closed';
import {
  buildClosedCards,
  formatMinutes,
  pluralWord,
  round2,
  toMinskMoment,
  type ClosedCard,
  type ShiftCashRow,
  type StorageCardRow,
  type TireCardRow,
} from './today-monitor';

/* ---------- Сырые строки ---------- */

export interface KassaShiftRow {
  id: number;
  work_date: string;
  status: string;
  brigade_id?: number | null;
  brigadier_id?: number | null;
  started_at?: string | null;
  closed_at?: string | null;
  planned_start_time?: string | null;
  planned_end_time?: string | null;
}

export interface KassaCashRow extends ShiftCashRow {
  entered_by?: number | null;
  comment?: string | null;
}

export type KassaSource = 'brigade_shifts' | 'shift_cash' | 'tire_cards' | 'storage_cards';

export interface KassaRows {
  shifts: KassaShiftRow[];
  cash: KassaCashRow[];
  tireCards: TireCardRow[];
  storageCards: StorageCardRow[];
  brigades: Array<{ id: number; name: string }>;
  employees: Array<{ id: number; first_name: string; last_name?: string | null }>;
  failed: KassaSource[];
}

export function emptyKassaRows(failed: KassaSource[] = []): KassaRows {
  return {
    shifts: [],
    cash: [],
    tireCards: [],
    storageCards: [],
    brigades: [],
    employees: [],
    failed,
  };
}

/* ---------- Период ---------- */

export type KassaPeriod = '7d' | '30d' | 'month';

export const KASSA_PERIODS: Array<{ id: KassaPeriod; label: string }> = [
  { id: '7d', label: '7 дней' },
  { id: '30d', label: '30 дней' },
  { id: 'month', label: 'Месяц' },
];

/** Границы периода включительно. «Месяц» это текущий календарный месяц. */
export function periodRange(period: KassaPeriod, todayIso: string): { from: string; to: string } {
  if (period === 'month') return { from: todayIso.slice(0, 8) + '01', to: todayIso };
  return { from: addCalendarDays(todayIso, period === '7d' ? -6 : -29), to: todayIso };
}

/** Самая ранняя дата среди всех периодов: её достаточно загрузить один раз. */
export function loadWindowStart(todayIso: string): string {
  const a = periodRange('30d', todayIso).from;
  const b = periodRange('month', todayIso).from;
  return a < b ? a : b;
}

export function inKassaPeriod(date: string, period: KassaPeriod, todayIso: string): boolean {
  const { from, to } = periodRange(period, todayIso);
  return date >= from && date <= to;
}

/* ---------- Сверка ---------- */

export type KassaStatus = 'ok' | 'diff' | 'mixup' | 'pending';

export const KASSA_STATUS_LABELS: Record<KassaStatus, string> = {
  ok: 'Сошлось',
  diff: 'Расхождение',
  mixup: 'Пересорт',
  pending: 'Ожидает факт',
};

export interface KassaMoney {
  cash: number;
  card: number;
  total: number;
}

export function money(cash: number, card: number): KassaMoney {
  const c = round2(cash) + 0;
  const k = round2(card) + 0;
  return { cash: c, card: k, total: round2(c + k) + 0 };
}

export interface Reconciliation {
  status: KassaStatus;
  cards: KassaMoney;
  fact: KassaMoney | null;
  diff: KassaMoney | null;
}

export function reconcile(
  cards: { cash: number; card: number },
  fact: { cash: number; card: number } | null,
): Reconciliation {
  const c = money(cards.cash, cards.card);
  if (!fact) return { status: 'pending', cards: c, fact: null, diff: null };
  const f = money(fact.cash, fact.card);
  const diffCash = round2(f.cash - c.cash) + 0;
  const diffCard = round2(f.card - c.card) + 0;
  const diffTotal = round2(diffCash + diffCard) + 0;
  const status: KassaStatus =
    diffTotal !== 0 ? 'diff' : diffCash !== 0 || diffCard !== 0 ? 'mixup' : 'ok';
  return { status, cards: c, fact: f, diff: { cash: diffCash, card: diffCard, total: diffTotal } };
}

export function statusText(r: Pick<Reconciliation, 'status' | 'diff'>): string {
  if (r.status === 'diff' && r.diff) return formatByn(r.diff.total, true);
  return KASSA_STATUS_LABELS[r.status];
}

/* ---------- Форматирование ---------- */

const NBSP = '\u00a0';

/** Целые суммы без «,00», дробные с двумя знаками: 1440 -> «1 440», 80.5 -> «80,50». */
export function formatAmount(n: number, signed = false): string {
  const v = round2(Number.isFinite(n) ? n : 0);
  const sign = v < 0 ? '-' : signed && v > 0 ? '+' : '';
  const [int, frac] = Math.abs(v).toFixed(2).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return sign + grouped + (frac === '00' ? '' : ',' + frac);
}

/** Всегда с копейками для широкой таблицы: «1 440,00». */
export function formatAmountFull(n: number, signed = false): string {
  const v = round2(Number.isFinite(n) ? n : 0);
  const sign = v < 0 ? '-' : signed && v > 0 ? '+' : '';
  const [int, frac] = Math.abs(v).toFixed(2).split('.');
  return sign + int.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP) + ',' + frac;
}

export function formatByn(n: number, signed = false): string {
  return formatAmount(n, signed) + NBSP + 'BYN';
}

const WD = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const MON = [
  'янв.',
  'февр.',
  'мар.',
  'апр.',
  'мая',
  'июн.',
  'июл.',
  'авг.',
  'сент.',
  'окт.',
  'нояб.',
  'дек.',
];

/** «Вс, 27 дек.». */
export function formatDayLabel(iso: string): string {
  const d = new Date(iso + 'T12:00:00Z');
  if (!Number.isFinite(d.getTime())) return iso;
  return WD[d.getUTCDay()] + ', ' + d.getUTCDate() + ' ' + MON[d.getUTCMonth()];
}

function timeOf(iso: string | null | undefined): string | null {
  const m = toMinskMoment(iso);
  return m ? formatMinutes(m.minutes) : null;
}

function stampOf(iso: string | null | undefined, shiftDate: string): string | null {
  const m = toMinskMoment(iso);
  if (!m) return null;
  const t = formatMinutes(m.minutes);
  return m.date === shiftDate ? t : formatDayLabel(m.date).split(', ')[1] + ' ' + t;
}

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
}

/* ---------- Сборка экрана ---------- */

export interface KassaCard {
  id: string;
  type: 'tire' | 'storage';
  time: string;
  title: string;
  payment: ClosedCard['payment'];
  paymentLabel: string;
  amount: number;
  cash: number;
  card: number;
}

export interface KassaShift extends Reconciliation {
  id: number;
  date: string;
  dayLabel: string;
  brigade: string;
  window: string;
  startedAt: string | null;
  closedAt: string | null;
  subtitle: string;
  carsCount: number;
  storageCount: number;
  cardList: KassaCard[];
  factId: number | null;
  factAuthor: string | null;
  factAt: string | null;
  comment: string;
}

export interface KassaData {
  todayIso: string;
  shifts: KassaShift[];
  failed: KassaSource[];
}

function carTitle(row: TireCardRow | undefined, fallback: string): string {
  if (!row) return fallback;
  const brand = str(row.car_brand);
  const typeRaw = str(row.car_type);
  const type = typeRaw ? typeRaw[0].toUpperCase() + typeRaw.slice(1) : '';
  const rRaw = str(row.car_radius);
  const radius = /^\d+$/.test(rRaw) ? 'R' + rRaw : rRaw;
  const tail = [type, radius].filter(Boolean).join(' ');
  if (brand) return tail ? brand + ' · ' + tail : brand;
  return tail || 'Авто';
}

export function cardsWord(n: number): string {
  return n + ' ' + pluralWord(n, 'карточка', 'карточки', 'карточек');
}

export function shiftsWord(n: number): string {
  return n + ' ' + pluralWord(n, 'смена', 'смены', 'смен');
}

export function describeCards(cars: number, storage: number): string {
  const parts: string[] = [];
  if (cars > 0) parts.push(cars + ' ' + pluralWord(cars, 'машина', 'машины', 'машин'));
  if (storage > 0)
    parts.push(storage + ' ' + pluralWord(storage, 'хранение', 'хранения', 'хранений'));
  return parts.length ? parts.join(' + ') : 'без карточек';
}

export function buildKassaShifts(rows: KassaRows, todayIso: string): KassaShift[] {
  const shifts = rows.shifts.filter((s) => s.status === 'закрыта' && s.work_date <= todayIso);
  const shiftDates = new Map(shifts.map((s) => [s.id, s.work_date]));
  const closed = buildClosedCards(rows.tireCards, rows.storageCards, shiftDates);
  const tireById = new Map(rows.tireCards.map((t) => ['t' + t.id, t]));
  const storageById = new Map(rows.storageCards.map((s) => ['s' + s.id, s]));
  const byShift = new Map<number, KassaCard[]>();
  for (const c of closed) {
    if (c.shiftId === null) continue;
    let title = c.title;
    let time = c.time;
    if (c.type === 'tire') {
      const row = tireById.get(c.id);
      title = carTitle(row, c.title);
      time = timeOf(row?.closed_at) ?? c.time;
    } else {
      const row = storageById.get(c.id);
      const linked = row?.tire_card_id != null ? tireById.get('t' + row.tire_card_id) : undefined;
      const car = str(linked?.car_brand);
      if (car) title = 'Хранение · ' + car;
    }
    const list = byShift.get(c.shiftId) ?? [];
    list.push({
      id: c.id,
      type: c.type,
      time,
      title,
      payment: c.payment,
      paymentLabel: c.paymentLabel,
      amount: round2(c.cash + c.card),
      cash: c.cash,
      card: c.card,
    });
    byShift.set(c.shiftId, list);
  }

  const latest = new Map<number, KassaCashRow>();
  for (const r of rows.cash) {
    const prev = latest.get(r.brigade_shift_id);
    const a = Date.parse(r.entered_at ?? '') || 0;
    const b = prev ? Date.parse(prev.entered_at ?? '') || 0 : 0;
    if (!prev || a > b || (a === b && r.id > prev.id)) latest.set(r.brigade_shift_id, r);
  }

  const brigadeById = new Map(rows.brigades.map((b) => [b.id, b.name]));
  const empById = new Map(
    rows.employees.map((e) => [e.id, [e.first_name, e.last_name].filter(Boolean).join(' ')]),
  );

  const out = shifts.map((s): KassaShift => {
    const list = (byShift.get(s.id) ?? []).sort((a, b) =>
      a.time < b.time ? 1 : a.time > b.time ? -1 : 0,
    );
    const cash = list.reduce((acc, c) => acc + c.cash, 0);
    const card = list.reduce((acc, c) => acc + c.card, 0);
    const fact = latest.get(s.id) ?? null;
    const rec = reconcile(
      { cash, card },
      fact ? { cash: num(fact.cash_amount), card: num(fact.card_amount) } : null,
    );
    const carsCount = list.filter((c) => c.type === 'tire').length;
    const storageCount = list.length - carsCount;
    const start = str(s.planned_start_time).slice(0, 5) || timeOf(s.started_at) || '';
    const end = str(s.planned_end_time).slice(0, 5) || timeOf(s.closed_at) || '';
    const window = start && end ? start + '–' + end : start || end;
    const closedAt = stampOf(s.closed_at, s.work_date);
    const subtitle = [
      window,
      describeCards(carsCount, storageCount),
      rec.status === 'pending' ? 'факт ещё не внесён' : closedAt ? 'закрыта в ' + closedAt : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const brigade =
      s.brigade_id != null ? (brigadeById.get(s.brigade_id) ?? 'Бригада') : 'Свободный состав';
    return {
      ...rec,
      id: s.id,
      date: s.work_date,
      dayLabel: formatDayLabel(s.work_date),
      brigade,
      window,
      startedAt: timeOf(s.started_at),
      closedAt,
      subtitle,
      carsCount,
      storageCount,
      cardList: list,
      factId: fact?.id ?? null,
      factAuthor: fact?.entered_by != null ? (empById.get(fact.entered_by) ?? null) : null,
      factAt: fact ? stampOf(fact.entered_at, s.work_date) : null,
      comment: str(fact?.comment),
    };
  });
  return out.sort((a, b) => (a.date === b.date ? b.id - a.id : a.date < b.date ? 1 : -1));
}

export function buildKassaData(rows: KassaRows, todayIso: string): KassaData {
  return { todayIso, shifts: buildKassaShifts(rows, todayIso), failed: rows.failed };
}

/* ---------- Фильтры и KPI ---------- */

export function shiftsForPeriod(
  shifts: KassaShift[],
  period: KassaPeriod,
  todayIso: string,
): KassaShift[] {
  return shifts.filter((s) => inKassaPeriod(s.date, period, todayIso));
}

/** «С расхождением»: смены, где факт не совпал с карточками (расхождение или пересорт). */
export function filterMismatched(shifts: KassaShift[], onlyMismatch: boolean): KassaShift[] {
  return onlyMismatch ? shifts.filter((s) => s.status === 'diff' || s.status === 'mixup') : shifts;
}

export interface KassaSummary {
  reconciledCount: number;
  cards: KassaMoney;
  fact: KassaMoney;
  diff: KassaMoney;
  diffCount: number;
  mixupCount: number;
  pendingCount: number;
  pendingTotal: number;
}

/** Суммы KPI считаются только по сверенным сменам. */
export function buildKassaSummary(shifts: KassaShift[]): KassaSummary {
  let cc = 0,
    ck = 0,
    fc = 0,
    fk = 0;
  let reconciledCount = 0,
    diffCount = 0,
    mixupCount = 0,
    pendingCount = 0,
    pendingTotal = 0;
  for (const s of shifts) {
    if (s.status === 'pending' || !s.fact) {
      pendingCount += 1;
      pendingTotal += s.cards.total;
      continue;
    }
    reconciledCount += 1;
    cc += s.cards.cash;
    ck += s.cards.card;
    fc += s.fact.cash;
    fk += s.fact.card;
    if (s.status === 'diff') diffCount += 1;
    if (s.status === 'mixup') mixupCount += 1;
  }
  const cards = money(cc, ck);
  const fact = money(fc, fk);
  const diff = {
    cash: round2(fact.cash - cards.cash) + 0,
    card: round2(fact.card - cards.card) + 0,
    total: round2(fact.total - cards.total) + 0,
  };
  return {
    reconciledCount,
    cards,
    fact,
    diff,
    diffCount,
    mixupCount,
    pendingCount,
    pendingTotal: round2(pendingTotal),
  };
}

export function reconciledWord(n: number): string {
  return n + NBSP + pluralWord(n, 'сверенная смена', 'сверенные смены', 'сверенных смен');
}

export function summaryParts(s: KassaSummary): string[] {
  const parts: string[] = [];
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
        pluralWord(s.pendingCount, 'ожидает факт', 'ожидают факт', 'ожидают факт') +
        ' (' +
        formatByn(s.pendingTotal) +
        ')',
    );
  if (!parts.length) parts.push(s.reconciledCount ? 'Всё сошлось' : 'Сверок за период нет');
  return parts;
}

export function cardsCaption(shown: number, total: number): string {
  if (total === 0) return '';
  if (shown >= total) return cardsWord(total);
  return 'Показаны последние ' + shown + ' из ' + total;
}

/* ---------- Ввод факта ---------- */

export const MAX_FACT = 9_999_999.99;
export const MAX_COMMENT = 500;

/** «1 440,50» -> 1440.5. null при ошибке. */
export function parseAmount(raw: string | number): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 && raw <= MAX_FACT ? round2(raw) : null;
  }
  const t = String(raw ?? '')
    .replace(/[\s\u00a0]/g, '')
    .replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) && n <= MAX_FACT ? n : null;
}

export interface FactInput {
  shiftId: number;
  cash: string | number;
  card: string | number;
  comment: string;
}

export type FactValidation =
  | { ok: true; cash: number; card: number; comment: string; status: KassaStatus }
  | { ok: false; error: string };

export function validateFact(
  input: Pick<FactInput, 'cash' | 'card' | 'comment'>,
  cards: { cash: number; card: number },
): FactValidation {
  const cash = parseAmount(input.cash);
  if (cash === null) return { ok: false, error: 'Укажите сумму наличных: число от 0.' };
  const card = parseAmount(input.card);
  if (card === null) return { ok: false, error: 'Укажите сумму безнала: число от 0.' };
  const comment = String(input.comment ?? '').trim();
  if (comment.length > MAX_COMMENT) {
    return { ok: false, error: 'Комментарий длиннее ' + MAX_COMMENT + ' символов.' };
  }
  const rec = reconcile(cards, { cash, card });
  if (rec.diff && rec.diff.total !== 0 && !comment) {
    return {
      ok: false,
      error: 'Добавьте комментарий: есть расхождение ' + formatByn(rec.diff.total, true) + '.',
    };
  }
  return { ok: true, cash, card, comment, status: rec.status };
}

/* ---------- CSV ---------- */

export const KASSA_CSV_HEADER = [
  'Дата',
  'Смена',
  'Бригада',
  'Карточек',
  'По карточкам нал',
  'По карточкам безнал',
  'По карточкам итого',
  'По кассе нал',
  'По кассе безнал',
  'По кассе итого',
  'Разница',
  'Статус',
  'Комментарий',
];

function csvEscape(value: string): string {
  let safe = value;
  if (/^[=+\-@]/.test(safe) && !/^-?\d+([.,]\d+)?$/.test(safe)) {
    safe = "'" + safe;
  }
  if (/[";\n\r]/.test(safe)) {
    return '"' + safe.replace(/"/g, '""') + '"';
  }
  return safe;
}

function csvMoney(n: number | null | undefined): string {
  if (n === null || n === undefined) return '';
  return String(round2(n) + 0).replace('.', ',');
}

function ruDate(ymd: string): string {
  const [y, m, d] = ymd.split('-');
  return d + '.' + m + '.' + y;
}

export function buildKassaCsv(shifts: KassaShift[]): string {
  const lines = [KASSA_CSV_HEADER.join(';')];
  for (const s of shifts) {
    lines.push(
      [
        ruDate(s.date),
        csvEscape(s.window),
        csvEscape(s.brigade),
        String(s.cardList.length),
        csvMoney(s.cards.cash),
        csvMoney(s.cards.card),
        csvMoney(s.cards.total),
        csvMoney(s.fact?.cash),
        csvMoney(s.fact?.card),
        csvMoney(s.fact?.total),
        csvMoney(s.diff?.total),
        KASSA_STATUS_LABELS[s.status],
        csvEscape(s.comment),
      ].join(';'),
    );
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export function kassaCsvName(period: KassaPeriod, todayIso: string): string {
  const { from, to } = periodRange(period, todayIso);
  return 'kassa-' + from + '_' + to + '.csv';
}
