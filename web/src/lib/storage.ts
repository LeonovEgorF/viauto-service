import type { Booking, CalculatorState, SavedCar, StorageSet } from '@/types/viauto';
import { DEFAULT_STATE, RADII, CAR_TYPES, ADDONS } from '@/data/pricing';

/**
 * Безопасная обёртка над localStorage для прототипа.
 * На сервере и в приватном режиме молча возвращает значения по умолчанию.
 * После подключения Supabase эти данные переедут в БД, интерфейс модуля останется тем же.
 */
const KEYS = {
  calc: 'viauto:calc',
  bookings: 'viauto:bookings',
  cars: 'viauto:cars',
  storage: 'viauto:storage',
  session: 'viauto:session',
} as const;

export const STORAGE_EVENT = 'viauto:storage';

function read<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new Event(STORAGE_EVENT));
  } catch {
    /* хранилище недоступно: прототип продолжает работать без сохранения */
  }
}

function isValidCalc(value: unknown): value is CalculatorState {
  if (!value || typeof value !== 'object') return false;
  const v = value as CalculatorState;
  return (
    CAR_TYPES.some((t) => t.id === v.carType) &&
    RADII.includes(v.radius) &&
    Array.isArray(v.addons) &&
    v.addons.every((id) => ADDONS.some((a) => a.id === id))
  );
}

export function loadCalc(): CalculatorState {
  const value = read<unknown>(KEYS.calc, null);
  return isValidCalc(value) ? value : DEFAULT_STATE;
}

export function saveCalc(state: CalculatorState): void {
  write(KEYS.calc, state);
}

export function loadBookings(): Booking[] {
  return read<Booking[]>(KEYS.bookings, []);
}

const isActive = (b: Booking) => b.status === 'pending' || b.status === 'confirmed';

/** Лимит активных записей на один номер (решение 11.12): до 3. */
export const MAX_ACTIVE_PER_PHONE = 3;

export function getActiveBookings(): Booking[] {
  return loadBookings()
    .filter(isActive)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

/** Ближайшая активная запись: для плашки «Ваша запись». */
export function getActiveBooking(): Booking | null {
  return getActiveBookings()[0] ?? null;
}

/** Сохраняет запись; false, если у номера уже 3 активные записи. */
export function saveBooking(booking: Booking): boolean {
  const all = loadBookings();
  const sameId = all.some((b) => b.id === booking.id);
  const activeForPhone = all.filter(
    (b) => b.phone === booking.phone && isActive(b) && b.id !== booking.id,
  ).length;
  if (!sameId && activeForPhone >= MAX_ACTIVE_PER_PHONE) return false;
  write(KEYS.bookings, [booking, ...all.filter((b) => b.id !== booking.id)]);
  return true;
}

export function cancelBooking(id: string): void {
  write(
    KEYS.bookings,
    loadBookings().map((b) => (b.id === id ? { ...b, status: 'cancelled' as const } : b)),
  );
}

export function loadCars(): SavedCar[] {
  return read<SavedCar[]>(KEYS.cars, []);
}

export function saveCars(cars: SavedCar[]): void {
  write(KEYS.cars, cars);
}

export function loadStorageSets(): StorageSet[] {
  return read<StorageSet[]>(KEYS.storage, []);
}

export function saveStorageSets(sets: StorageSet[]): void {
  write(KEYS.storage, sets);
}

/** Подписка на изменения из этой и соседних вкладок. */
export function subscribeStorage(cb: () => void): () => void {
  window.addEventListener(STORAGE_EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(STORAGE_EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}

export interface Session {
  phone: string | null;
  /** Клиент сам нажал «Выйти»: автоматически больше не входим */
  loggedOut?: boolean;
}

export function loadSession(): Session {
  return read<Session>(KEYS.session, { phone: null });
}

export function saveSession(session: Session): void {
  write(KEYS.session, session);
}

export function findBooking(id: string): Booking | null {
  return loadBookings().find((b) => b.id === id) ?? null;
}

export function newBookingId(): string {
  const taken = new Set(loadBookings().map((b) => b.id));
  let id = '';
  do id = `VA-${1000 + Math.floor(Math.random() * 9000)}`;
  while (taken.has(id));
  return id;
}

export function countActiveForPhone(phone: string, exceptId?: string): number {
  return loadBookings().filter((b) => b.phone === phone && isActive(b) && b.id !== exceptId).length;
}

/** Заявки с SEO-страниц услуг (хранение, юрлица). До появления БД лежат в браузере. */
export interface Lead {
  id: string;
  kind: 'storage' | 'b2b';
  phone: string;
  payload: Record<string, string | number | boolean>;
  createdAt: string;
}

export function saveLead(lead: Lead): void {
  write('viauto:leads', [lead, ...read<Lead[]>('viauto:leads', [])]);
}
