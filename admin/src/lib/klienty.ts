/**
 * Чистые расчёты экрана «Клиенты» (v1): сборка карточки клиента, KPI, поиск,
 * фильтры, выбор по диплинку и проверки мутаций. Без fs и обращений к БД.
 */

import { isReleasedRow, isStoredRow } from './hranenie';
import { phoneKey } from './metriki';
import { formatIssuePhone, telHref } from './nepoladki';
import { digitsOnly } from './phone';
import {
  formatMinutes,
  formatMoney,
  pluralWord,
  readRenewals,
  toMinskMoment,
} from './today-monitor';

type Str = string | null | undefined;
type Num = number | string | null | undefined;
type Id = number | null | undefined;

/* ---------- Сырые строки Supabase ---------- */

export interface ClientRow {
  id: number;
  phone?: Str;
  name?: Str;
  telegram_id?: Str;
  default_channel?: Str;
  online_booking_blocked?: boolean | null;
  block_lifted_by?: Num;
  block_lifted_at?: Str;
  created_at?: Str;
}

export interface ClientCarRow {
  id: number;
  client_id?: Id;
  brand_model?: Str;
  car_type?: Str;
  radius?: Str;
  plate?: Str;
  car_plate?: Str;
}

export interface ClientNoShowRow {
  id: number;
  client_id?: Id;
  tire_card_id?: Id;
  reason?: Str;
  event_at?: Str;
}

export interface ClientHistoryRow {
  id: number;
  client_id?: Id;
  event_type?: Str;
  event_at?: Str;
  summary?: Str;
  tire_card_id?: Id;
  storage_card_id?: Id;
  complaint_id?: Id;
  message_id?: Id;
}

export interface ClientMessageRow {
  id: number;
  client_id?: Id;
  channel?: Str;
  message_type?: Str;
  sent_at?: Str;
  delivery_status?: Str;
  text?: Str;
  tire_card_id?: Id;
  storage_card_id?: Id;
}

export interface ComplaintRow {
  id: number;
  source?: Str;
  text?: Str;
  created_at?: Str;
  phone?: Str;
  client_id?: Id;
  rating_id?: Id;
  tire_card_id?: Id;
  is_viewed?: boolean | null;
}

export interface ClientTireCardRow {
  id: number;
  source?: Str;
  created_at?: Str;
  slot_at?: Str;
  status?: Str;
  close_result?: Str;
  client_id?: Id;
  client_name?: Str;
  client_phone?: Str;
  car_id?: Id;
  car_type?: Str;
  car_radius?: Str;
  car_brand?: Str;
  base_amount?: Num;
  total_amount?: Num;
  post_id?: Id;
  payment_method?: Str;
  paid_terminal?: Num;
  paid_cash?: Num;
  closed_by?: Id;
  closed_at?: Str;
  cancel_reason?: Str;
  cancelled_at?: Str;
}

export interface ClientStorageRow {
  id: number;
  contact_name?: Str;
  contact_phone?: Str;
  client_id?: Id;
  tire_brand?: Str;
  tire_size?: Str;
  status?: Str;
  payment_method?: Str;
  payment_amount?: Num;
  paid_terminal?: Num;
  paid_cash?: Num;
  created_at?: Str;
  closed_by?: Id;
  closed_at?: Str;
  cell?: Str;
  car_model?: Str;
  car_plate?: Str;
  term_months?: Num;
  paid_until?: Str;
  renewals?: unknown;
}

export interface StaffRow {
  id: number;
  first_name?: Str;
  last_name?: Str;
  role?: Str;
}

export interface RatingRow {
  id: number;
  rating?: Num;
}

export interface PostRow {
  id: number;
  number?: Num;
}

export interface KlientyRows {
  clients: ClientRow[];
  cars: ClientCarRow[];
  noShows: ClientNoShowRow[];
  history: ClientHistoryRow[];
  messages: ClientMessageRow[];
  complaints: ComplaintRow[];
  tireCards: ClientTireCardRow[];
  storage: ClientStorageRow[];
  staff: StaffRow[];
  ratings: RatingRow[];
  posts: PostRow[];
  /** Таблицы, которые не удалось прочитать. */
  failed: string[];
  dbConnected: boolean;
}

export function emptyKlientyRows(p: Partial<KlientyRows> = {}): KlientyRows {
  return {
    clients: [],
    cars: [],
    noShows: [],
    history: [],
    messages: [],
    complaints: [],
    tireCards: [],
    storage: [],
    staff: [],
    ratings: [],
    posts: [],
    failed: [],
    dbConnected: true,
    ...p,
  };
}

/* ---------- Модель экрана ---------- */

export type Tone = 'ok' | 'warn' | 'bad' | 'acc' | 'mute';
export type EventCat = 'visit' | 'noshow' | 'msg' | 'complaint' | 'other';

export interface ClientEvent {
  key: string;
  cat: EventCat;
  ts: number;
  date: string;
  tone: Tone;
  title: string;
  sub: string;
}

export interface ClientCar {
  id: number;
  model: string;
  type: string;
  radius: string;
  plate: string;
}

export interface ClientNoShow {
  id: number;
  date: string;
  reason: string;
}

export interface ClientStorage {
  id: number;
  tires: string;
  cell: string;
  paidUntil: string;
  state: 'active' | 'released' | 'booked';
  overdue: boolean;
  releasedAt: string;
}

export interface ClientComplaint {
  id: number;
  source: string;
  date: string;
  text: string;
  viewed: boolean;
}

export interface LiftedInfo {
  by: string;
  at: string;
}

export interface Client {
  id: number;
  name: string;
  phone: string;
  tel: string | null;
  channel: string;
  created: string;
  visits: number;
  blocked: boolean;
  lifted: LiftedInfo | null;
  cars: ClientCar[];
  noShows: ClientNoShow[];
  storage: ClientStorage[];
  complaints: ClientComplaint[];
  events: ClientEvent[];
  lastTs: number;
  searchText: string;
  searchDigits: string;
  searchPlates: string[];
}

export interface KlientyData {
  clients: Client[];
  todayIso: string;
  failed: string[];
  dbConnected: boolean;
  /** Непросмотренные жалобы, не привязанные ни к одному клиенту. */
  orphanComplaints: number;
}

/* ---------- Форматирование ---------- */

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
}

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function tsOf(v: Str): number {
  const t = v ? new Date(v).getTime() : NaN;
  return Number.isFinite(t) ? t : 0;
}

const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

function isoOf(v: Str): string | null {
  const s = str(v);
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return toMinskMoment(s)?.date ?? null;
}

/** «14 мар 2025». */
export function formatDay(v: Str): string {
  const iso = isoOf(v);
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return d + ' ' + MONTHS[Number(m) - 1] + ' ' + y;
}

/** «27 дек, 18:14», для другого года «27 дек 2025». */
export function formatMoment(v: Str, todayIso: string): string {
  const mo = toMinskMoment(str(v));
  if (!mo) return '';
  const [y, m, d] = mo.date.split('-');
  const day = d + ' ' + MONTHS[Number(m) - 1];
  return y === todayIso.slice(0, 4) ? day + ', ' + formatMinutes(mo.minutes) : day + ' ' + y;
}

function timeOf(v: Str): string {
  const mo = toMinskMoment(str(v));
  return mo ? formatMinutes(mo.minutes) : '';
}

export function formatRadius(v: unknown): string {
  const r = str(v);
  if (!r) return '';
  return /^\d+$/.test(r) ? 'R' + r : r;
}

export function formatClientPhone(v: Str): string {
  const key = phoneKey(v);
  if (key.length === 12 && key.startsWith('375')) return formatIssuePhone('+' + key);
  return formatIssuePhone(v);
}

export function visitsLabel(n: number): string {
  return n + ' ' + pluralWord(n, 'визит', 'визита', 'визитов');
}

export function noShowsLabel(n: number): string {
  return n + ' ' + pluralWord(n, 'неявка', 'неявки', 'неявок');
}

const join = (...parts: Array<string | false | null | undefined>) =>
  parts.filter((p): p is string => Boolean(p)).join(' · ');

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

function payText(method: Str, cash: Num, card: Num): string {
  const m = str(method).toLowerCase();
  if (m === 'нал' || m === 'cash' || m === 'наличные') return 'Наличные';
  if (m === 'карта' || m === 'безнал' || m === 'card' || m === 'terminal') return 'Безнал';
  if (m === 'смешанная' || m === 'mixed') {
    const c = num(cash);
    const t = num(card);
    return c > 0 && t > 0
      ? 'Смешанная ' + formatMoney(c) + '+' + formatMoney(t)
      : 'Смешанная оплата';
  }
  return '';
}

const money = (v: Num) => (num(v) > 0 ? formatMoney(num(v)) + '\u00a0BYN' : '');

/** Человекочитаемая подпись для свободных кодов из БД. */
function codeLabel(raw: Str, dict: Record<string, string>, fallback: string): string {
  const s = str(raw);
  if (!s) return fallback;
  const key = s.toLowerCase();
  if (dict[key]) return dict[key];
  if (/[а-яё]/i.test(s)) return cap(s.replace(/_/g, ' '));
  return fallback;
}

const MESSAGE_TYPES: Record<string, string> = {
  reminder: 'Напоминание о записи',
  booking_reminder: 'Напоминание о записи',
  confirmation: 'Подтверждение записи',
  booking_confirmed: 'Подтверждение записи',
  booking_created: 'Запись создана',
  rating: 'Запрос оценки визита',
  rating_request: 'Запрос оценки визита',
  review: 'Запрос оценки визита',
  cancel: 'Отмена записи',
  cancellation: 'Отмена записи',
  booking_cancelled: 'Отмена записи',
  reschedule: 'Перенос записи',
  storage_reminder: 'Напоминание о хранении',
  storage_expiring: 'Напоминание о хранении',
  storage_accepted: 'Шины приняты на хранение',
  otp: 'Код подтверждения',
  code: 'Код подтверждения',
  promo: 'Промо-сообщение',
};

const DELIVERY: Record<string, string> = {
  delivered: 'Доставлено',
  sent: 'Отправлено',
  read: 'Прочитано',
  failed: 'Не доставлено',
  error: 'Не доставлено',
  pending: 'В очереди',
  queued: 'В очереди',
};

const HISTORY_TYPES: Record<string, string> = {
  block_lifted: 'Снято ограничение онлайн-записи',
  unblock: 'Снято ограничение онлайн-записи',
  unblocked: 'Снято ограничение онлайн-записи',
  blocked: 'Онлайн-запись ограничена',
  block: 'Онлайн-запись ограничена',
  created: 'Клиент добавлен в базу',
  client_created: 'Клиент добавлен в базу',
  visit: 'Визит',
  booking: 'Запись',
  no_show: 'Неявка',
  complaint: 'Жалоба',
  message: 'Сообщение',
  storage: 'Хранение шин',
  note: 'Заметка',
};

function historyCat(type: string): EventCat {
  const t = type.toLowerCase();
  if (/no_?show|неявк|block|огранич/.test(t)) return 'noshow';
  if (/complaint|жалоб/.test(t)) return 'complaint';
  if (/message|msg|sms|telegram|сообщ|напомин/.test(t)) return 'msg';
  if (/visit|визит|booking|запис|storage|хранен/.test(t)) return 'visit';
  return 'other';
}

function isLiftType(type: string): boolean {
  return /block_lifted|lift|unblock|снят/i.test(type);
}

function staffName(s: StaffRow | undefined): string {
  return s ? [str(s.first_name), str(s.last_name)].filter(Boolean).join(' ') : '';
}

export function isPaidVisit(row: ClientTireCardRow): boolean {
  const s = str(row.status).toLowerCase();
  const r = str(row.close_result).toLowerCase();
  return (s === 'закрыта' || s === 'done' || s === 'closed') && (r === '' || r === 'оплата');
}

export function isActiveStorage(row: Pick<ClientStorageRow, 'status'>): boolean {
  return isStoredRow({ status: str(row.status) });
}

function noShowReason(raw: Str): string {
  const r = str(raw);
  if (!r) return 'Неявка';
  return cap(r);
}

/* ---------- Сборка ---------- */

function groupBy<T>(rows: T[], key: (r: T) => number | null): Map<number, T[]> {
  const map = new Map<number, T[]>();
  for (const r of rows) {
    const k = key(r);
    if (k == null) continue;
    const list = map.get(k);
    if (list) list.push(r);
    else map.set(k, [r]);
  }
  return map;
}

const byId = <T extends { id: number }>(rows: T[]) => new Map(rows.map((r) => [r.id, r]));

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
const plateKey = (s: string) => norm(s).replace(/[\s-]/g, '');

export function buildKlienty(rows: KlientyRows, todayIso: string): KlientyData {
  const clientIds = new Set(rows.clients.map((c) => c.id));
  const byPhone = new Map<string, number>();
  for (const c of rows.clients) {
    const k = phoneKey(c.phone);
    if (k && !byPhone.has(k)) byPhone.set(k, c.id);
  }
  const owner = (id: Id, phone?: Str): number | null => {
    if (id != null) return clientIds.has(id) ? id : null;
    const k = phoneKey(phone);
    return k ? (byPhone.get(k) ?? null) : null;
  };

  const staff = byId(rows.staff);
  const ratings = byId(rows.ratings);
  const posts = byId(rows.posts);
  const carsById = byId(rows.cars);
  const cardsById = byId(rows.tireCards);

  const cars = groupBy(rows.cars, (r) => owner(r.client_id));
  const noShows = groupBy(rows.noShows, (r) => owner(r.client_id));
  const history = groupBy(rows.history, (r) => owner(r.client_id));
  const messages = groupBy(rows.messages, (r) => owner(r.client_id));
  const complaints = groupBy(rows.complaints, (r) => owner(r.client_id, r.phone));
  const cards = groupBy(rows.tireCards, (r) => owner(r.client_id, r.client_phone));
  const storage = groupBy(rows.storage, (r) => owner(r.client_id, r.contact_phone));

  const orphanComplaints = rows.complaints.filter(
    (r) => owner(r.client_id, r.phone) == null && r.is_viewed !== true,
  ).length;

  const postOf = (card: ClientTireCardRow | undefined) => {
    const n = card?.post_id != null ? str(posts.get(card.post_id)?.number) : '';
    return n ? 'пост ' + n : '';
  };
  const carOf = (card: ClientTireCardRow | undefined) => {
    if (!card) return '';
    const car = card.car_id != null ? carsById.get(card.car_id) : undefined;
    const model = str(car?.brand_model) || str(card.car_brand) || str(card.car_type);
    const r = formatRadius(card.car_radius || car?.radius);
    return [model, r].filter(Boolean).join(' ');
  };
  const moment = (v: Str) => formatMoment(v, todayIso);

  const clients = rows.clients.map((c): Client => {
    const id = c.id;
    const myCards = [...(cards.get(id) ?? [])].sort(
      (a, b) =>
        tsOf(b.closed_at || b.slot_at || b.created_at) -
        tsOf(a.closed_at || a.slot_at || a.created_at),
    );
    const myStorage = [...(storage.get(id) ?? [])].sort(
      (a, b) => tsOf(b.created_at) - tsOf(a.created_at),
    );
    const myNoShows = [...(noShows.get(id) ?? [])].sort(
      (a, b) => tsOf(b.event_at) - tsOf(a.event_at),
    );
    const myComplaints = [...(complaints.get(id) ?? [])].sort(
      (a, b) => tsOf(b.created_at) - tsOf(a.created_at),
    );
    const myMessages = messages.get(id) ?? [];
    const myHistory = history.get(id) ?? [];
    const events: ClientEvent[] = [];
    const push = (key: string, cat: EventCat, at: Str, tone: Tone, title: string, sub: string) =>
      events.push({ key, cat, ts: tsOf(at), date: moment(at), tone, title, sub });

    const carList: ClientCar[] = (cars.get(id) ?? []).map((r) => ({
      id: r.id,
      model: str(r.brand_model) || str(r.car_type) || 'Автомобиль',
      type: str(r.car_type),
      radius: formatRadius(r.radius),
      plate: str(r.plate || r.car_plate).toUpperCase(),
    }));

    const noShowCards = new Set(myNoShows.map((n) => n.tire_card_id).filter((x) => x != null));
    const noShowList: ClientNoShow[] = myNoShows.map((n) => {
      const card = n.tire_card_id != null ? cardsById.get(n.tire_card_id) : undefined;
      const post = postOf(card);
      const reason = noShowReason(n.reason) + (post ? ' (' + post + ')' : '');
      const slot = timeOf(card?.slot_at);
      push(
        'ns' + n.id,
        'noshow',
        n.event_at,
        'bad',
        'Неявка · ' + reason,
        join(carOf(card), slot && 'слот ' + slot),
      );
      return { id: n.id, date: formatDay(n.event_at), reason };
    });

    let visits = 0;
    for (const card of myCards) {
      const result = str(card.close_result).toLowerCase();
      const car = carOf(card);
      const key = 'tc' + card.id;
      if (isPaidVisit(card)) {
        visits++;
        const closer = card.closed_by != null ? staffName(staff.get(card.closed_by)) : '';
        push(
          key,
          'visit',
          card.closed_at || card.slot_at || card.created_at,
          'ok',
          join('Шиномонтаж', car),
          join(
            money(card.total_amount ?? card.base_amount),
            payText(card.payment_method, card.paid_cash, card.paid_terminal),
            closer && 'закрыл ' + closer,
          ),
        );
      } else if (result === 'не приехал') {
        if (noShowCards.has(card.id)) continue;
        const at = card.slot_at || card.closed_at || card.created_at;
        const post = postOf(card);
        const reason = 'Не приехал' + (post ? ' (' + post + ')' : '');
        push(key, 'noshow', at, 'bad', 'Неявка · ' + reason, car);
        noShowList.push({ id: -card.id, date: formatDay(at), reason });
      } else if (result === 'отмена') {
        if (noShowCards.has(card.id)) continue;
        push(
          key,
          'visit',
          card.cancelled_at || card.closed_at || card.slot_at || card.created_at,
          'mute',
          join('Запись отменена', car),
          join(str(card.cancel_reason), card.slot_at && 'слот ' + moment(card.slot_at)),
        );
      } else {
        push(
          key,
          'visit',
          card.slot_at || card.created_at,
          'mute',
          join('Запись', car),
          join(cap(str(card.source)), postOf(card), 'карточка открыта'),
        );
      }
    }

    const storageList: ClientStorage[] = myStorage.map((r) => {
      const tires =
        [str(r.tire_brand), str(r.tire_size)].filter(Boolean).join(' ') || 'Комплект шин';
      const cell = str(r.cell);
      const untilIso = isoOf(r.paid_until);
      const active = isActiveStorage(r);
      const released = isReleasedRow({ status: str(r.status) });
      const state: ClientStorage['state'] = active ? 'active' : released ? 'released' : 'booked';
      const term = num(r.term_months);
      push(
        'sc' + r.id,
        'visit',
        r.created_at,
        state === 'booked' ? 'mute' : 'acc',
        'Хранение шин · ' + (state === 'booked' ? 'запись на сдачу' : 'принят комплект'),
        join(
          tires,
          cell && 'ячейка ' + cell,
          term > 0 && term + ' мес',
          money(r.payment_amount),
          payText(r.payment_method, r.paid_cash, r.paid_terminal),
        ),
      );
      readRenewals(r.renewals).forEach((rn, i) =>
        push(
          'sr' + r.id + '-' + i,
          'visit',
          rn.at,
          'acc',
          'Хранение шин · продление',
          join(
            tires,
            rn.months > 0 && rn.months + ' мес',
            money(rn.amount),
            payText(rn.method, rn.cash, rn.card),
          ),
        ),
      );
      if (released && r.closed_at) {
        const closer = r.closed_by != null ? staffName(staff.get(r.closed_by)) : '';
        push(
          'sx' + r.id,
          'visit',
          r.closed_at,
          'mute',
          'Хранение шин · комплект выдан',
          join(tires, closer && 'выдал ' + closer),
        );
      }
      return {
        id: r.id,
        tires,
        cell,
        paidUntil: formatDay(untilIso),
        state,
        overdue: active && untilIso != null && untilIso < todayIso,
        releasedAt: released ? formatDay(r.closed_at) : '',
      };
    });
    const order = { active: 0, booked: 1, released: 2 };
    storageList.sort((a, b) => order[a.state] - order[b.state]);

    const complaintList: ClientComplaint[] = myComplaints.map((r) => {
      const src = str(r.source).toLowerCase();
      const rating = r.rating_id != null ? num(ratings.get(r.rating_id)?.rating) : 0;
      const source =
        src === 'оценка' || r.rating_id != null
          ? rating > 0
            ? 'Оценка ' + rating + '★'
            : 'Низкая оценка визита'
          : src === 'сайт'
            ? 'Жалоба с сайта'
            : 'Жалоба';
      const text = str(r.text);
      push(
        'cp' + r.id,
        'complaint',
        r.created_at,
        'warn',
        source.startsWith('Жалоба') ? source : 'Жалоба · ' + source.toLowerCase(),
        text && '«' + text + '»',
      );
      return {
        id: r.id,
        source,
        date: moment(r.created_at),
        text,
        viewed: r.is_viewed === true,
      };
    });

    for (const m of myMessages) {
      const status = str(m.delivery_status).toLowerCase();
      const failed = /fail|error|ошиб|не достав/.test(status);
      push(
        'ms' + m.id,
        'msg',
        m.sent_at,
        failed ? 'bad' : 'mute',
        join(str(m.channel) || 'Сообщение', codeLabel(m.message_type, MESSAGE_TYPES, 'Сообщение')),
        join(status && codeLabel(m.delivery_status, DELIVERY, ''), str(m.text)),
      );
    }

    const blocked = c.online_booking_blocked === true;
    let lifted: LiftedInfo | null = null;
    if (!blocked && (c.block_lifted_at || c.block_lifted_by != null)) {
      const raw = c.block_lifted_by;
      const who =
        raw == null
          ? ''
          : typeof raw === 'number' || /^\d+$/.test(String(raw))
            ? staffName(staff.get(Number(raw)))
            : str(raw);
      lifted = { by: who, at: moment(c.block_lifted_at) };
    }

    const seen = {
      tire: new Set(myCards.map((r) => r.id)),
      storage: new Set(myStorage.map((r) => r.id)),
      complaint: new Set(myComplaints.map((r) => r.id)),
      message: new Set(myMessages.map((r) => r.id)),
    };
    let liftLogged = false;
    for (const h of myHistory) {
      const type = str(h.event_type);
      const dup =
        (h.message_id != null && seen.message.has(h.message_id)) ||
        (h.complaint_id != null && seen.complaint.has(h.complaint_id)) ||
        (h.storage_card_id != null && seen.storage.has(h.storage_card_id)) ||
        (h.tire_card_id != null && seen.tire.has(h.tire_card_id));
      if (dup) continue;
      const lift = isLiftType(type);
      if (lift && Math.abs(tsOf(h.event_at) - tsOf(c.block_lifted_at)) < 5 * 60000) {
        liftLogged = true;
      }
      const cat = historyCat(type);
      const tone: Tone = lift
        ? 'ok'
        : cat === 'noshow'
          ? 'bad'
          : cat === 'complaint'
            ? 'warn'
            : 'mute';
      push(
        'hi' + h.id,
        cat,
        h.event_at,
        tone,
        codeLabel(type, HISTORY_TYPES, 'Событие'),
        str(h.summary),
      );
    }
    if (lifted && c.block_lifted_at && !liftLogged) {
      events.push(liftEvent(lifted, tsOf(c.block_lifted_at)));
    }

    events.sort((a, b) => b.ts - a.ts);

    const phone = formatClientPhone(c.phone);
    const name =
      str(c.name) ||
      str(myCards.find((r) => str(r.client_name))?.client_name) ||
      str(myStorage.find((r) => str(r.contact_name))?.contact_name) ||
      'Клиент без имени';
    const channel = str(c.default_channel) || (str(c.telegram_id) ? 'Telegram' : '');
    const telRaw = phoneKey(c.phone);
    const plates = [...carList.map((x) => x.plate), ...myStorage.map((r) => str(r.car_plate))]
      .filter(Boolean)
      .map(plateKey);
    const searchText = norm(
      [
        name,
        phone,
        ...carList.map((x) => [x.model, x.type, x.radius, x.plate].join(' ')),
        ...myCards.map((r) => str(r.car_brand)),
        ...myStorage.map((r) => str(r.car_model)),
      ].join(' '),
    );

    return {
      id,
      name,
      phone,
      tel: telRaw.startsWith('375') && telRaw.length === 12 ? 'tel:+' + telRaw : telHref(c.phone),
      channel,
      created: formatDay(c.created_at),
      visits,
      blocked,
      lifted,
      cars: carList,
      noShows: noShowList,
      storage: storageList,
      complaints: complaintList,
      events,
      lastTs: Math.max(events[0]?.ts ?? 0, tsOf(c.created_at)),
      searchText,
      searchDigits: telRaw || digitsOnly(str(c.phone)),
      searchPlates: plates,
    };
  });

  clients.sort((a, b) => b.lastTs - a.lastTs || b.id - a.id);
  return {
    clients,
    todayIso,
    failed: rows.failed,
    dbConnected: rows.dbConnected,
    orphanComplaints,
  };
}

function liftEvent(l: LiftedInfo, ts: number): ClientEvent {
  return {
    key: 'lift',
    cat: 'noshow',
    ts,
    date: l.at,
    tone: 'ok',
    title: 'Снято ограничение онлайн-записи',
    sub: l.by ? 'Снял(а): ' + l.by : 'Онлайн-запись снова доступна',
  };
}

/* ---------- KPI, поиск, фильтры ---------- */

export type ClientFilter = 'all' | 'blocked' | 'storage' | 'complaints';

export const CLIENT_FILTERS: ReadonlyArray<{ id: ClientFilter; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'blocked', label: 'С ограничением' },
  { id: 'storage', label: 'С хранением' },
  { id: 'complaints', label: 'С жалобами' },
];

export const EMPTY_TITLE = 'Клиентов пока нет';

export const hasActiveStorage = (c: Client) => c.storage.some((s) => s.state === 'active');
export const unviewedCount = (c: Client) => c.complaints.filter((x) => !x.viewed).length;

export function matchesFilter(c: Client, f: ClientFilter): boolean {
  if (f === 'blocked') return c.blocked;
  if (f === 'storage') return hasActiveStorage(c);
  if (f === 'complaints') return c.complaints.length > 0;
  return true;
}

export function matchesSearch(c: Client, query: string): boolean {
  const q = norm(query);
  if (!q) return true;
  if (c.searchText.includes(q)) return true;
  const words = q.split(' ');
  if (words.length > 1 && words.every((w) => c.searchText.includes(w))) return true;
  const digits = digitsOnly(q);
  if (digits.length >= 3 && /^[\d\s()+\-.]+$/.test(q)) {
    const local = digits.startsWith('80') ? '375' + digits.slice(2) : digits;
    if (c.searchDigits.includes(digits) || c.searchDigits.includes(local)) return true;
  }
  const p = plateKey(q);
  return p.length >= 2 && c.searchPlates.some((x) => x.includes(p));
}

export function filterClients(list: Client[], f: ClientFilter, query: string): Client[] {
  return list.filter((c) => matchesFilter(c, f) && matchesSearch(c, query));
}

export interface KlientyKpi {
  total: number;
  blocked: number;
  newComplaints: number;
  counts: Record<ClientFilter, number>;
}

export function buildKlientyKpi(list: Client[]): KlientyKpi {
  const count = (f: ClientFilter) => list.filter((c) => matchesFilter(c, f)).length;
  const blocked = count('blocked');
  return {
    total: list.length,
    blocked,
    newComplaints: list.reduce((acc, c) => acc + unviewedCount(c), 0),
    counts: {
      all: list.length,
      blocked,
      storage: count('storage'),
      complaints: count('complaints'),
    },
  };
}

export function rowStatus(c: Client): { tone: Tone; label: string; labelTone: Tone } {
  if (c.blocked) return { tone: 'bad', label: 'Ограничение', labelTone: 'bad' };
  if (unviewedCount(c) > 0) return { tone: 'warn', label: 'Новая жалоба', labelTone: 'warn' };
  if (hasActiveStorage(c)) return { tone: 'ok', label: 'Хранение', labelTone: 'mute' };
  return { tone: 'mute', label: '', labelTone: 'mute' };
}

export function mainCar(c: Client): string {
  const car = c.cars[0];
  return car ? [car.model, car.radius].filter(Boolean).join(' ') : '';
}

export function blockTitle(c: Client): string {
  return (
    'Онлайн-запись ограничена' +
    (c.noShows.length ? ' (' + noShowsLabel(c.noShows.length) + ')' : '')
  );
}

export type EmptyState = 'none' | 'empty' | 'error' | 'notFound';

export function klientyEmptyState(data: KlientyData, shown: number): EmptyState {
  if (data.failed.includes('clients')) return 'error';
  if (data.clients.length === 0) return 'empty';
  return shown === 0 ? 'notFound' : 'none';
}

/* ---------- История ---------- */

export type TimelineTab = 'all' | 'visits' | 'noshows' | 'msgs';

export const TIMELINE_TABS: ReadonlyArray<{ id: TimelineTab; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'visits', label: 'Визиты' },
  { id: 'noshows', label: 'Неявки' },
  { id: 'msgs', label: 'Сообщения' },
];

export function filterEvents(events: ClientEvent[], tab: TimelineTab): ClientEvent[] {
  if (tab === 'visits') return events.filter((e) => e.cat === 'visit');
  if (tab === 'noshows') return events.filter((e) => e.cat === 'noshow');
  if (tab === 'msgs') return events.filter((e) => e.cat === 'msg' || e.cat === 'complaint');
  return events;
}

/* ---------- Диплинк ---------- */

export function parseClientId(raw: string | string[] | null | undefined): number | null {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (!v || !/^\d+$/.test(v.trim())) return null;
  const n = Number(v.trim());
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function clientQuery(id: number | null): string {
  return id == null ? '' : '?id=' + id;
}

export function initialSelection(
  list: Client[],
  deepId: number | null,
): { id: number | null; drill: boolean; missing: boolean } {
  const found = deepId != null && list.some((c) => c.id === deepId);
  return {
    id: found ? deepId : (list[0]?.id ?? null),
    drill: found,
    missing: deepId != null && !found,
  };
}

/** Выбранный клиент; если он выпал из фильтра, на десктопе берём первого. */
export function pickClient(
  all: Client[],
  shown: Client[],
  id: number | null,
  keep = false,
): Client | null {
  const hit = shown.find((c) => c.id === id);
  if (hit) return hit;
  if (keep) {
    const kept = all.find((c) => c.id === id);
    if (kept) return kept;
  }
  return shown[0] ?? null;
}

/* ---------- Мутации ---------- */

export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

export interface LiftInput {
  clientId: number;
  confirmed: boolean;
}

export interface LiftPayload {
  online_booking_blocked: false;
  block_lifted_by: number;
  block_lifted_at: string;
}

const validId = (v: unknown): number | null =>
  typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : null;

export function validateLift(input: LiftInput): Checked<number> {
  const id = validId(input?.clientId);
  if (id == null) return { ok: false, error: 'Клиент не найден.' };
  if (input.confirmed !== true) return { ok: false, error: 'Подтвердите снятие ограничения.' };
  return { ok: true, value: id };
}

export function liftPayload(adminId: number, now: Date = new Date()): LiftPayload {
  return {
    online_booking_blocked: false,
    block_lifted_by: adminId,
    block_lifted_at: now.toISOString(),
  };
}

export function validateComplaintId(complaintId: unknown): Checked<number> {
  const id = validId(complaintId);
  return id == null ? { ok: false, error: 'Жалоба не найдена.' } : { ok: true, value: id };
}

export const COMPLAINT_VIEWED_PAYLOAD = { is_viewed: true } as const;

export type LiftStep = 'idle' | 'confirm';

export function nextLiftStep(action: 'ask' | 'cancel'): LiftStep {
  return action === 'ask' ? 'confirm' : 'idle';
}

export function canLift(step: LiftStep, c: Pick<Client, 'blocked'>): boolean {
  return step === 'confirm' && c.blocked;
}

export function applyLift(c: Client, by: string, atIso: string, todayIso: string): Client {
  const lifted = { by, at: formatMoment(atIso, todayIso) };
  return {
    ...c,
    blocked: false,
    lifted,
    events: [liftEvent(lifted, tsOf(atIso)), ...c.events.filter((e) => e.key !== 'lift')],
  };
}

export function applyViewed(c: Client, complaintId: number): Client {
  return {
    ...c,
    complaints: c.complaints.map((x) => (x.id === complaintId ? { ...x, viewed: true } : x)),
  };
}
