import { parseWorkHours, type WorkHours } from './hours';
import { getSettings } from './settings-store';
import { storeMode } from './store';

/**
 * Сводка загрузки постов и ближайших слотов на сегодня (Europe/Minsk)
 * для виджета «Загрузка постов» на экране активной смены (/smeny).
 *
 * Реальные источники данных:
 * - таблица service_settings (posts_count, slot_minutes, work_hours)
 * - таблица tire_cards (записи на шиномонтаж на текущую дату в Europe/Minsk)
 */

export type PostsLoadLevel = 'low' | 'medium' | 'critical';
export type SlotOccupancyStatus = 'free' | 'partial' | 'full';

export interface TodayBookingItem {
  id: number;
  slot_at: string;
  status: string;
  cancelled_at: string | null;
  car_brand: string | null;
  car_type: string | null;
  car_radius: string | null;
  client_name: string | null;
}

export interface UpcomingSlotWindow {
  /** Время начала окна в формате HH:MM (Europe/Minsk) */
  time: string;
  /** Минута дня (0..1439) */
  minuteOfDay: number;
  /** Сколько постов занято в этом окне */
  booked: number;
  /** Всего постов */
  capacity: number;
  status: SlotOccupancyStatus;
  /** Короткая подсказка по записям в окне (марка/радиус или «2 записи») */
  hint: string | null;
}

export interface TodayPostsLoadSummary {
  date: string;
  postsCount: number;
  slotMinutes: number;
  workHoursLabel: string | null;
  isDayOff: boolean;
  isWorkdayEnded: boolean;
  totalSlots: number;
  bookedSlots: number;
  freeSlots: number;
  loadPercent: number;
  loadLevel: PostsLoadLevel;
  loadLevelLabel: string;
  upcomingBookingsCount: number;
  upcomingSlots: UpcomingSlotWindow[];
  showingEndedSlots: boolean;
  fallback: boolean;
}

const DEFAULT_POSTS_COUNT = 2;
const DEFAULT_SLOT_MINUTES = 30;
const MAX_UPCOMING_SLOTS = 6;
const CANCELLED_STATUS_RE = /отмен|cancel|неявк|no_show/i;

/* ---------- Чистые утилиты времени и расчёта ---------- */

export function calculateLoadPercent(bookedSlots: number, totalSlots: number): number {
  if (!Number.isFinite(totalSlots) || totalSlots <= 0) return 0;
  if (!Number.isFinite(bookedSlots) || bookedSlots <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((bookedSlots / totalSlots) * 100)));
}

export function classifyPostsLoad(loadPercent: number): {
  level: PostsLoadLevel;
  label: string;
} {
  const pct = Number.isFinite(loadPercent) ? loadPercent : 0;
  if (pct >= 80) return { level: 'critical', label: 'Критическая' };
  if (pct >= 50) return { level: 'medium', label: 'Средняя' };
  return { level: 'low', label: 'Спокойно' };
}

export function isBookingCancelled(booking: Pick<TodayBookingItem, 'status' | 'cancelled_at'>): boolean {
  if (booking.cancelled_at && booking.cancelled_at.trim() !== '') return true;
  if (CANCELLED_STATUS_RE.test(booking.status ?? '')) return true;
  return false;
}

function parseHmToMinutes(hm: string): number | null {
  const m = hm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function formatMinutesToHm(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function isoWeekday(dateYmd: string): number {
  const d = new Date(`${dateYmd}T12:00:00Z`);
  const day = d.getUTCDay();
  return day === 0 ? 7 : day;
}

function monthOfDate(dateYmd: string): number {
  return Number(dateYmd.slice(5, 7));
}

function nextYmd(dateYmd: string): string {
  const d = new Date(`${dateYmd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export function minskDateAndMinutes(input: Date | string): { date: string; minutes: number } | null {
  const d = typeof input === 'string' ? new Date(input) : input;
  if (!Number.isFinite(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Minsk',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const y = get('year');
  const mo = get('month');
  const da = get('day');
  const hRaw = Number(get('hour'));
  const mi = Number(get('minute'));
  if (!y || !mo || !da || !Number.isFinite(hRaw) || !Number.isFinite(mi)) return null;
  const h = hRaw === 24 ? 0 : hRaw;
  return { date: `${y}-${mo}-${da}`, minutes: h * 60 + mi };
}

function pluralBookings(n: number): string {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs >= 11 && abs <= 19) return `${n} записей`;
  if (last === 1) return `${n} запись`;
  if (last >= 2 && last <= 4) return `${n} записи`;
  return `${n} записей`;
}

function formatSlotHint(items: TodayBookingItem[]): string | null {
  if (items.length === 0) return null;
  if (items.length === 1) {
    const b = items[0];
    const brand = (b.car_brand ?? '').trim();
    const radius = (b.car_radius ?? '').trim();
    if (brand && radius) {
      const r = radius.toUpperCase().startsWith('R') ? radius.toUpperCase() : `R${radius}`;
      return `${brand} · ${r}`;
    }
    if (brand) return brand;
    const carType = (b.car_type ?? '').trim();
    if (carType) return radius ? `${carType} · R${radius.replace(/^R/i, '')}` : carType;
    const client = (b.client_name ?? '').trim();
    if (client) return client;
    return '1 запись';
  }
  return pluralBookings(items.length);
}

export function resolveDayWorkRange(
  workHours: WorkHours,
  dateYmd: string,
): { isDayOff: boolean; openMinutes: number; closeMinutes: number; label: string | null } {
  const weekday = isoWeekday(dateYmd);
  if (!workHours.days.includes(weekday)) {
    return { isDayOff: true, openMinutes: 0, closeMinutes: 0, label: null };
  }
  const month = monthOfDate(dateYmd);
  const useSeason = workHours.season && workHours.seasonMonths.includes(month);
  const fromStr = useSeason ? workHours.seasonFrom : workHours.from;
  const toStr = useSeason ? workHours.seasonTo : workHours.to;
  const openMinutes = parseHmToMinutes(fromStr);
  const closeMinutes = parseHmToMinutes(toStr);
  if (openMinutes === null || closeMinutes === null || closeMinutes <= openMinutes) {
    return { isDayOff: true, openMinutes: 0, closeMinutes: 0, label: null };
  }
  return {
    isDayOff: false,
    openMinutes,
    closeMinutes,
    label: `${formatMinutesToHm(openMinutes)}–${formatMinutesToHm(closeMinutes)}`,
  };
}

export interface ComputePostsLoadInput {
  date: string;
  postsCount: number | null | undefined;
  slotMinutes: number | null | undefined;
  workHoursRaw: string | null | undefined;
  bookings: TodayBookingItem[];
  /** Текущая минута дня в Europe/Minsk (0..1439) */
  nowMinutes: number;
  fallback?: boolean;
}

export function computeTodayPostsLoad(input: ComputePostsLoadInput): TodayPostsLoadSummary {
  const postsCount =
    input.postsCount && Number.isFinite(input.postsCount) && input.postsCount > 0
      ? Math.round(input.postsCount)
      : DEFAULT_POSTS_COUNT;
  const slotMinutes =
    input.slotMinutes &&
    Number.isFinite(input.slotMinutes) &&
    input.slotMinutes >= 10 &&
    input.slotMinutes <= 180
      ? Math.round(input.slotMinutes)
      : DEFAULT_SLOT_MINUTES;

  const workHours = parseWorkHours(input.workHoursRaw);
  const range = resolveDayWorkRange(workHours, input.date);

  const activeBookings: Array<{ item: TodayBookingItem; minutes: number }> = [];
  for (const b of input.bookings) {
    if (isBookingCancelled(b)) continue;
    const parsed = minskDateAndMinutes(b.slot_at);
    if (!parsed || parsed.date !== input.date) continue;
    activeBookings.push({ item: b, minutes: parsed.minutes });
  }

  const slotStarts: number[] = [];
  if (!range.isDayOff) {
    for (let m = range.openMinutes; m + slotMinutes <= range.closeMinutes; m += slotMinutes) {
      slotStarts.push(m);
    }
  }

  const totalSlots = slotStarts.length * postsCount;
  const bookedSlots = activeBookings.length;
  const freeSlots = Math.max(0, totalSlots - bookedSlots);
  const loadPercent = calculateLoadPercent(bookedSlots, totalSlots);
  const { level: loadLevel, label: loadLevelLabel } = classifyPostsLoad(loadPercent);

  const upcomingBookingsCount = activeBookings.filter((b) => b.minutes >= input.nowMinutes).length;

  const allSlotWindows: UpcomingSlotWindow[] = slotStarts.map((startMin) => {
    const matched = activeBookings
      .filter((b) => b.minutes >= startMin && b.minutes < startMin + slotMinutes)
      .map((b) => b.item);
    const booked = matched.length;
    const status: SlotOccupancyStatus =
      booked <= 0 ? 'free' : booked >= postsCount ? 'full' : 'partial';
    return {
      time: formatMinutesToHm(startMin),
      minuteOfDay: startMin,
      booked,
      capacity: postsCount,
      status,
      hint: formatSlotHint(matched),
    };
  });

  const futureWindows = allSlotWindows.filter((w) => w.minuteOfDay + slotMinutes > input.nowMinutes);
  const isWorkdayEnded = !range.isDayOff && allSlotWindows.length > 0 && futureWindows.length === 0;
  const showingEndedSlots = isWorkdayEnded;
  const upcomingSlots = isWorkdayEnded
    ? allSlotWindows.slice(-MAX_UPCOMING_SLOTS)
    : futureWindows.slice(0, MAX_UPCOMING_SLOTS);

  return {
    date: input.date,
    postsCount,
    slotMinutes,
    workHoursLabel: range.label,
    isDayOff: range.isDayOff,
    isWorkdayEnded,
    totalSlots,
    bookedSlots,
    freeSlots,
    loadPercent,
    loadLevel,
    loadLevelLabel,
    upcomingBookingsCount,
    upcomingSlots,
    showingEndedSlots,
    fallback: Boolean(input.fallback),
  };
}

/* ---------- Загрузка реальных данных из базы ---------- */

async function fetchTodayBookingsFromSupabase(dateYmd: string): Promise<TodayBookingItem[]> {
  if (storeMode() !== 'supabase') return [];
  const fromIso = `${dateYmd}T00:00:00+03:00`;
  const toIso = `${nextYmd(dateYmd)}T00:00:00+03:00`;
  const url =
    process.env.SUPABASE_URL!.replace(/\/$/, '') +
    '/rest/v1/tire_cards?select=id,slot_at,status,cancelled_at,car_brand,car_type,car_radius,client_name' +
    '&slot_at=gte.' +
    encodeURIComponent(fromIso) +
    '&slot_at=lt.' +
    encodeURIComponent(toIso) +
    '&order=slot_at.asc&limit=500';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const res = await fetch(url, {
    cache: 'no-store',
    headers: {
      apikey: key,
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json',
    },
  });
  if (!res.ok) throw new Error('Supabase tire_cards: ошибка запроса ' + res.status);
  const rows = (await res.json()) as Array<Record<string, unknown>>;
  return rows
    .filter((r) => typeof r.slot_at === 'string' && r.slot_at.length > 0)
    .map((r) => ({
      id: Number(r.id),
      slot_at: String(r.slot_at),
      status: String(r.status ?? ''),
      cancelled_at: r.cancelled_at ? String(r.cancelled_at) : null,
      car_brand: r.car_brand ? String(r.car_brand) : null,
      car_type: r.car_type ? String(r.car_type) : null,
      car_radius: r.car_radius ? String(r.car_radius) : null,
      client_name: r.client_name ? String(r.client_name) : null,
    }));
}

export async function getTodayPostsLoadSummary(
  todayDate: string,
  now = new Date(),
): Promise<TodayPostsLoadSummary> {
  const nowInfo = minskDateAndMinutes(now);
  const nowMinutes = nowInfo && nowInfo.date === todayDate ? nowInfo.minutes : 0;

  let postsCount: number | null = DEFAULT_POSTS_COUNT;
  let slotMinutes: number = DEFAULT_SLOT_MINUTES;
  let workHoursRaw: string | null = null;
  let bookings: TodayBookingItem[] = [];
  let fallback = false;

  try {
    const settings = await getSettings();
    if (settings) {
      postsCount = settings.posts_count;
      slotMinutes = settings.slot_minutes;
      workHoursRaw = settings.work_hours;
    }
  } catch {
    fallback = true;
  }

  try {
    bookings = await fetchTodayBookingsFromSupabase(todayDate);
  } catch {
    fallback = true;
    bookings = [];
  }

  return computeTodayPostsLoad({
    date: todayDate,
    postsCount,
    slotMinutes,
    workHoursRaw,
    bookings,
    nowMinutes,
    fallback,
  });
}
