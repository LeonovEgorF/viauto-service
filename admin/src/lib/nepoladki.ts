/**
 * Чистая логика экрана «Технические неполадки» (v2).
 * Журнал public.technical_issues: периоды, группы сбоев, поиск, формат контекста.
 */

import { formatShortDay } from './absences';
import { digitsOnly } from './phone';
import { addCalendarDays } from './smeny-closed';
import { pluralWord, toMinskMoment } from './today-monitor';

export { pluralWord };

/** Строка public.technical_issues. */
export interface IssueRow {
  id: number;
  phone?: string | null;
  device?: string | null;
  event_at: string;
  issue_type?: string | null;
  context?: unknown;
  client_id?: number | null;
}

export interface IssueClientRow {
  id: number;
  name?: string | null;
}

export interface IssueRows {
  issues: IssueRow[];
  clients: IssueClientRow[];
  failed: boolean;
  clientsFailed: boolean;
  dbConnected: boolean;
}

/* ---------- Период ---------- */

export type IssuePeriod = 'today' | '7d' | '30d';

export const ISSUE_PERIODS: Array<{ id: IssuePeriod; label: string; text: string; days: number }> =
  [
    { id: 'today', label: 'Сегодня', text: 'сегодня', days: 1 },
    { id: '7d', label: '7 дней', text: 'за 7 дней', days: 7 },
    { id: '30d', label: '30 дней', text: 'за 30 дней', days: 30 },
  ];

export const DEFAULT_PERIOD: IssuePeriod = '7d';

export function parseIssuePeriod(raw: string | string[] | null | undefined): IssuePeriod {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return ISSUE_PERIODS.find((p) => p.id === v)?.id ?? DEFAULT_PERIOD;
}

export function issuePeriodQuery(period: IssuePeriod): string {
  return period === DEFAULT_PERIOD ? '' : '?period=' + period;
}

export function issuePeriodText(period: IssuePeriod): string {
  return ISSUE_PERIODS.find((p) => p.id === period)?.text ?? '';
}

/** Границы периода включительно по календарным дням Минска. */
export function issuePeriodRange(
  period: IssuePeriod,
  todayIso: string,
): { from: string; to: string } {
  const days = ISSUE_PERIODS.find((p) => p.id === period)?.days ?? 7;
  return { from: addCalendarDays(todayIso, 1 - days), to: todayIso };
}

export function minskToday(now: Date = new Date()): string {
  return toMinskMoment(now)?.date ?? now.toISOString().slice(0, 10);
}

/* ---------- Группы сбоев ---------- */

export type IssueGroup = 'sms' | 'antifraud' | 'system';
export type IssueFilter = 'all' | IssueGroup;

export interface IssueGroupMeta {
  id: IssueGroup;
  /** Подпись фильтра. */
  filter: string;
  /** Короткая метка в строке журнала. */
  tag: string;
  title: string;
  hint: string;
}

export const ISSUE_GROUPS: Record<IssueGroup, IssueGroupMeta> = {
  sms: {
    id: 'sms',
    filter: 'SMS',
    tag: 'SMS',
    title: 'Сбой доставки SMS',
    hint: 'Событие зафиксировано автоматически при отправке SMS.',
  },
  antifraud: {
    id: 'antifraud',
    filter: 'Антифрод-лимиты',
    tag: 'Антифрод',
    title: 'Защита от фейковых записей',
    hint: 'Срабатывание защиты от спама и фейковых заявок.',
  },
  system: {
    id: 'system',
    filter: 'Системные',
    tag: 'Система',
    title: 'Системный сбой',
    hint: 'Системное событие зафиксировано автоматически.',
  },
};

export const ISSUE_FILTERS: IssueFilter[] = ['all', 'sms', 'antifraud', 'system'];

const ANTIFRAUD_RE =
  /fraud|фрод|limit|лимит|spam|спам|fake|фейк|captcha|капч|abuse|throttl|too[_\s-]?many|rate[_\s-]?(limit|exceed)|блокир|block|огранич|подозр|suspicious|honeypot/i;
const SMS_RE = /sms|смс|otp|verification[_\s-]?code|код[_\s-]?подтвержд/i;

/** Неизвестные и пустые значения попадают в системные. */
export function classifyIssue(raw: string | null | undefined): IssueGroup {
  const v = (raw ?? '').trim();
  if (!v) return 'system';
  if (ANTIFRAUD_RE.test(v)) return 'antifraud';
  if (SMS_RE.test(v)) return 'sms';
  return 'system';
}

/* ---------- Контекст ---------- */

export interface ContextField {
  key: string;
  label: string;
  value: string;
}

export interface IssueContext {
  /** Основной текст события. */
  text: string;
  /** Остальные поля JSON-контекста. */
  fields: ContextField[];
  /** Одна строка для списка и поиска. */
  summary: string;
}

const MESSAGE_KEYS = [
  'message',
  'msg',
  'description',
  'details',
  'detail',
  'text',
  'reason',
  'error',
];

const FIELD_LABELS: Record<string, string> = {
  error: 'Ошибка',
  error_code: 'Код ошибки',
  code: 'Код',
  status: 'Статус',
  status_code: 'Код ответа',
  reason: 'Причина',
  provider: 'Провайдер',
  channel: 'Канал',
  source: 'Источник',
  ip: 'IP',
  attempts: 'Попыток',
  attempt: 'Попытка',
  count: 'Количество',
  limit: 'Лимит',
  slot_at: 'Время записи',
  slot: 'Слот',
  timeout: 'Таймаут',
  timeout_ms: 'Таймаут, мс',
  duration_ms: 'Длительность, мс',
  blocked_until: 'Ограничение до',
  retry_after: 'Повтор через',
  user_agent: 'Браузер',
  url: 'Адрес',
  path: 'Путь',
  method: 'Метод',
  message: 'Сообщение',
  description: 'Описание',
  details: 'Подробности',
  tire_card_id: 'Карточка',
  card_id: 'Карточка',
  storage_card_id: 'Хранение',
};

function fieldLabel(key: string): string {
  const parts = key.split('.');
  const last = parts[parts.length - 1];
  const known = FIELD_LABELS[last.toLowerCase()];
  if (parts.length === 1) return known ?? last.replace(/_/g, ' ');
  return parts.map((p) => FIELD_LABELS[p.toLowerCase()] ?? p.replace(/_/g, ' ')).join(' · ');
}

function scalar(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'да' : 'нет';
  if (typeof v === 'string') {
    const s = v.trim();
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) {
      const t = formatEventTime(s);
      if (t) return t.full;
    }
    return s;
  }
  if (typeof v === 'number' || typeof v === 'bigint') return String(v);
  return '';
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function flatten(obj: Record<string, unknown>, prefix: string, out: ContextField[], depth: number) {
  for (const [k, v] of Object.entries(obj)) {
    if (out.length >= 40) return;
    const key = prefix ? prefix + '.' + k : k;
    if (isObject(v) && depth < 2) {
      flatten(v, key, out, depth + 1);
      continue;
    }
    let value: string;
    if (Array.isArray(v)) {
      value = v
        .map((x) => (typeof x === 'object' && x !== null ? safeJson(x) : scalar(x)))
        .filter(Boolean)
        .join(', ');
    } else if (isObject(v)) value = safeJson(v);
    else value = scalar(v);
    if (value) out.push({ key, label: fieldLabel(key), value });
  }
}

function safeJson(v: unknown): string {
  try {
    return JSON.stringify(v) ?? '';
  } catch {
    return '';
  }
}

/** context в базе текст, но внутри может лежать JSON. */
export function formatContext(raw: unknown): IssueContext {
  let v = raw;
  if (typeof v === 'string') {
    const s = v.trim();
    if (!s) return { text: '', fields: [], summary: '' };
    if ((s.startsWith('{') && s.endsWith('}')) || (s.startsWith('[') && s.endsWith(']'))) {
      try {
        v = JSON.parse(s);
      } catch {
        return { text: s, fields: [], summary: s.replace(/\s+/g, ' ') };
      }
    } else {
      return { text: s, fields: [], summary: s.replace(/\s+/g, ' ') };
    }
  }
  if (Array.isArray(v)) {
    const text = v
      .map((x) => (isObject(x) ? formatContext(x).summary : scalar(x)))
      .filter(Boolean)
      .join('; ');
    return { text, fields: [], summary: text };
  }
  if (isObject(v)) {
    const obj = { ...v };
    let text = '';
    for (const k of MESSAGE_KEYS) {
      const m = obj[k];
      if (typeof m === 'string' && m.trim()) {
        text = m.trim();
        delete obj[k];
        break;
      }
    }
    const fields: ContextField[] = [];
    flatten(obj, '', fields, 0);
    const summary = [text, ...fields.map((f) => f.label + ': ' + f.value)]
      .filter(Boolean)
      .join(' · ')
      .replace(/\s+/g, ' ');
    return { text, fields, summary };
  }
  const text = scalar(v);
  return { text, fields: [], summary: text };
}

/* ---------- Время и телефон ---------- */

const pad = (n: number) => String(n).padStart(2, '0');

export function formatEventTime(
  iso: string | null | undefined,
): { date: string; short: string; full: string } | null {
  const m = toMinskMoment(iso);
  if (!m || !iso) return null;
  const hm = pad(Math.floor(m.minutes / 60)) + ':' + pad(m.minutes % 60);
  const sec = pad(new Date(iso).getUTCSeconds());
  const [y, mo, d] = m.date.split('-');
  return {
    date: m.date,
    short: formatShortDay(m.date) + ', ' + hm,
    full: d + '.' + mo + '.' + y + ' · ' + hm + ':' + sec,
  };
}

export function formatIssuePhone(raw: string | null | undefined): string {
  const s = (raw ?? '').trim();
  if (!s) return '';
  const d = digitsOnly(s);
  if (d.length === 12 && d.startsWith('375')) {
    return '+375 ' + d.slice(3, 5) + ' ' + d.slice(5, 8) + '-' + d.slice(8, 10) + '-' + d.slice(10);
  }
  if (d.length === 11 && d.startsWith('7')) {
    return '+7 ' + d.slice(1, 4) + ' ' + d.slice(4, 7) + '-' + d.slice(7, 9) + '-' + d.slice(9);
  }
  return s;
}

export function telHref(raw: string | null | undefined): string | null {
  const s = (raw ?? '').trim();
  const d = digitsOnly(s);
  if (d.length < 5 || /[*xх]/i.test(s)) return null;
  return 'tel:' + (s.startsWith('+') || d.startsWith('375') ? '+' : '') + d;
}

/** Ссылка на клиента в разделе «Клиенты». */
export function clientHref(clientId: number | null | undefined): string | null {
  if (clientId == null || !Number.isInteger(clientId) || clientId <= 0) return null;
  return '/klienty?id=' + clientId;
}

/* ---------- События ---------- */

export interface IssueEvent {
  id: number;
  group: IssueGroup;
  issueType: string;
  title: string;
  date: string;
  ts: number;
  timeShort: string;
  timeFull: string;
  phone: string;
  phoneRaw: string;
  tel: string | null;
  device: string;
  clientId: number | null;
  clientName: string;
  clientHref: string | null;
  context: IssueContext;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
}

function titleOf(group: IssueGroup, issueType: string): string {
  const base = ISSUE_GROUPS[group].title;
  if (group !== 'system' || !issueType) return base;
  if (/telegram|телеграм/i.test(issueType)) return 'Сбой уведомления Telegram';
  // Понятное русское название из базы показываем как есть.
  if (/[а-яё]/i.test(issueType) && issueType.length <= 60) {
    return issueType.charAt(0).toUpperCase() + issueType.slice(1);
  }
  return base;
}

export function buildIssueEvent(row: IssueRow, names: Map<number, string>): IssueEvent | null {
  const t = formatEventTime(row.event_at);
  if (!t) return null;
  const issueType = str(row.issue_type);
  const group = classifyIssue(issueType);
  const phoneRaw = str(row.phone);
  const href = clientHref(row.client_id);
  const clientId = href ? (row.client_id as number) : null;
  return {
    id: row.id,
    group,
    issueType,
    title: titleOf(group, issueType),
    date: t.date,
    ts: Date.parse(row.event_at),
    timeShort: t.short,
    timeFull: t.full,
    phone: formatIssuePhone(phoneRaw),
    phoneRaw,
    tel: telHref(phoneRaw),
    device: str(row.device),
    clientId,
    clientName: clientId ? (names.get(clientId) ?? '') : '',
    clientHref: href,
    context: formatContext(row.context),
  };
}

export function clientLabel(e: Pick<IssueEvent, 'clientId' | 'clientName'>): string {
  if (!e.clientId) return '';
  return e.clientName || 'Клиент №' + e.clientId;
}

/** Правая подпись строки журнала. */
export function rowMeta(e: IssueEvent): string {
  if (e.clientId) return clientLabel(e);
  if (!e.phone) return 'без номера';
  return e.device.split('·')[0].trim();
}

export interface NepoladkiData {
  todayIso: string;
  period: IssuePeriod;
  events: IssueEvent[];
  failed: boolean;
  clientsFailed: boolean;
  dbConnected: boolean;
}

export function buildNepoladki(
  rows: IssueRows,
  period: IssuePeriod,
  todayIso: string,
): NepoladkiData {
  const names = new Map<number, string>();
  for (const c of rows.clients) {
    const n = str(c.name);
    if (n) names.set(c.id, n);
  }
  const { from, to } = issuePeriodRange('30d', todayIso);
  const events = rows.issues
    .map((r) => buildIssueEvent(r, names))
    .filter((e): e is IssueEvent => e !== null && e.date >= from && e.date <= to)
    .sort((a, b) => b.ts - a.ts || b.id - a.id);
  return {
    todayIso,
    period,
    events,
    failed: rows.failed,
    clientsFailed: rows.clientsFailed,
    dbConnected: rows.dbConnected,
  };
}

export function eventsForPeriod(
  events: IssueEvent[],
  period: IssuePeriod,
  todayIso: string,
): IssueEvent[] {
  const { from, to } = issuePeriodRange(period, todayIso);
  return events.filter((e) => e.date >= from && e.date <= to);
}

export interface IssueSummary {
  total: number;
  today: number;
  byGroup: Record<IssueGroup, number>;
  todayByGroup: Record<IssueGroup, number>;
}

export function summarizeIssues(events: IssueEvent[], todayIso: string): IssueSummary {
  const byGroup: Record<IssueGroup, number> = { sms: 0, antifraud: 0, system: 0 };
  const todayByGroup: Record<IssueGroup, number> = { sms: 0, antifraud: 0, system: 0 };
  let today = 0;
  for (const e of events) {
    byGroup[e.group]++;
    if (e.date === todayIso) {
      today++;
      todayByGroup[e.group]++;
    }
  }
  return { total: events.length, today, byGroup, todayByGroup };
}

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е');

export function matchesIssue(e: IssueEvent, query: string): boolean {
  const q = norm(query.trim());
  if (!q) return true;
  const meta = ISSUE_GROUPS[e.group];
  const hay = norm(
    [
      e.phone,
      e.phoneRaw,
      e.device,
      e.issueType,
      e.title,
      meta.tag,
      meta.filter,
      e.context.summary,
      ...e.context.fields.map((f) => f.key),
      e.clientName,
      e.clientId ? String(e.clientId) : '',
      e.clientId ? clientLabel(e) : '',
    ].join(' '),
  );
  if (hay.includes(q)) return true;
  // Телефон в любом написании: 33 512, 3351240, +375(33)
  const d = digitsOnly(q);
  if (d.length >= 3 && /^[+\d\s()-]+$/.test(q) && digitsOnly(e.phoneRaw).includes(d)) return true;
  const words = q.split(/\s+/);
  return words.length > 1 && words.every((w) => hay.includes(w));
}

export function filterIssues(
  events: IssueEvent[],
  filter: IssueFilter,
  query: string,
): IssueEvent[] {
  return events.filter((e) => (filter === 'all' || e.group === filter) && matchesIssue(e, query));
}

export type IssueEmptyState = 'none' | 'clear' | 'notFound' | 'error';

export function emptyStateOf(
  periodCount: number,
  visibleCount: number,
  failed: boolean,
): IssueEmptyState {
  if (failed) return 'error';
  if (periodCount === 0) return 'clear';
  if (visibleCount === 0) return 'notFound';
  return 'none';
}

export const EMPTY_TITLE = 'Технических сбоев нет';

export function eventsWord(n: number): string {
  return pluralWord(n, 'событие', 'события', 'событий');
}
