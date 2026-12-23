'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { currentAdmin } from './session';
import { ADMIN_ROLES } from './store';
import {
  CAR_TYPES,
  RADII,
  addPrices,
  applyPendingSlotIfDue,
  getCurrentPrices,
  getExtras,
  getPendingSlot,
  deleteExtra,
  getSettings,
  insertExtra,
  openBookingsBetween,
  saveSettings,
  updateExtra,
  setExtraActive,
  parsePriceUnit,
  type BookingRef,
  type PriceUnit,
} from './settings-store';
import { addressError, parseAddress } from './address';
import { geocodeBelarusAddress } from './geocode';
import { composeWorkHours, hoursError, parseWorkHours } from './hours';
import { composeLegalInfo, unpDigits, unpError } from './legal';
import { isValidStoredPhone } from './phone';

/**
 * Действия раздела «Настройки». Менять настройки могут владелец, администратор и суперадмин:
 * права администратора пока такие же, как у владельца (план 1.3), мастер в админку не входит.
 */

export interface SettingsState {
  error?: string;
  message?: string;
  warnings?: string[];
  bookings?: Array<{ when: string; who: string }>;
  /** Введённые значения: возвращаются при ошибке, чтобы форма не очищалась. */
  values?: Record<string, string>;
  /** Номер ответа: по нему форма пересоздаётся с возвращёнными значениями. */
  n?: number;
  /** Раскрыть ручной ввод координат, если автоопределение не сработало. */
  openCoords?: boolean;
  /** Подблоки с ошибкой валидации: на мобилке раскрываются автоматически. */
  errorGroups?: string[];
}

const TZ = 'Europe/Minsk';

async function requireAdmin() {
  const me = await currentAdmin();
  if (!me || !ADMIN_ROLES.includes(me.role)) redirect('/vhod');
  return me;
}

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();

let counter = 0;

/** Все поля формы как строки. Неотмеченной галочки в FormData нет. */
function formValues(fd: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of fd.entries())
    if (typeof v === 'string' && !k.startsWith('$ACTION')) out[k] = v;
  return out;
}

/** При ошибке вернуть введённое. При успехе форма показывает сохранённые данные из базы. */
function done(fd: FormData, state: SettingsState): SettingsState {
  counter += 1;
  return state.error ? { ...state, values: formValues(fd), n: counter } : { ...state, n: counter };
}

function parseMoney(raw: string): number | null {
  const s = raw.replace(/\s/g, '').replace(',', '.');
  if (!s) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  return Number(s);
}

function parseIntStrict(raw: string): number | null {
  if (!raw) return null;
  if (!/^\d+$/.test(raw)) return NaN;
  return Number(raw);
}

function parseCoord(raw: string): number | null {
  const s = raw.replace(',', '.');
  if (!s) return null;
  if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
  return Number(s);
}

/* ---------- время по Минску ---------- */

function minskParts(d: Date) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  });
  const p: Record<string, string> = {};
  for (const x of f.formatToParts(d)) p[x.type] = x.value;
  return p;
}

/** Смещение Минска от UTC в минутах на момент d. */
function minskOffset(d: Date) {
  const p = minskParts(d);
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return Math.round((asUtc - Math.floor(d.getTime() / 60000) * 60000) / 60000);
}

/** Момент по минскому календарю. */
function minskDate(y: number, m: number, day: number, h = 0, min = 0) {
  const guess = new Date(Date.UTC(y, m - 1, day, h, min));
  return new Date(guess.getTime() - minskOffset(guess) * 60000);
}

const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/** Начало следующей недели (понедельник 00:00 по Минску). */
function nextMonday(now: Date) {
  const p = minskParts(now);
  const wd = WEEKDAYS[p.weekday] ?? 1;
  const base = new Date(Date.UTC(+p.year, +p.month - 1, +p.day + (8 - wd)));
  return minskDate(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate());
}

function fmtWhen(iso: string) {
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: TZ,
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

function fmtDate(d: Date) {
  return new Intl.DateTimeFormat('ru-RU', { timeZone: TZ, day: 'numeric', month: 'long' }).format(
    d,
  );
}

function bookingList(rows: BookingRef[]) {
  return rows.map((b) => ({
    when: fmtWhen(b.slot_at),
    who: [b.client_name, b.car_brand].filter(Boolean).join(', ') || 'запись №' + b.id,
  }));
}

/* ---------- настройки на сайте ---------- */

export async function saveSiteSettingsAction(
  _prev: SettingsState,
  fd: FormData,
): Promise<SettingsState> {
  await requireAdmin();
  await applyPendingSlotIfDue();
  const prev = await getSettings();
  const pending = await getPendingSlot();

  const service_name = str(fd, 'service_name');
  const h1 = str(fd, 'h1');
  const contacts = str(fd, 'contacts');
  const address = str(fd, 'address');
  const legal_name = str(fd, 'legal_name');
  const unp = unpDigits(str(fd, 'unp'));
  const work_hours = str(fd, 'work_hours');
  let lat = parseCoord(str(fd, 'latitude'));
  let lng = parseCoord(str(fd, 'longitude'));
  const coordsManual = str(fd, 'coords_manual') === '1';

  const missing: string[] = [];
  const missingGroups: string[] = [];
  if (!service_name) {
    missing.push('название');
    missingGroups.push('name');
  }
  if (!contacts) {
    missing.push('контакты');
    missingGroups.push('contacts');
  }
  if (!address) {
    missing.push('адрес');
    missingGroups.push('address');
  }
  if (!work_hours) {
    missing.push('часы работы');
    missingGroups.push('hours');
  }
  if (missing.length) {
    return done(fd, {
      error: 'Заполните обязательные поля: ' + missing.join(', ') + '.',
      errorGroups: missingGroups,
    });
  }
  if (!isValidStoredPhone(contacts)) {
    return done(fd, {
      error: 'Проверьте телефон: нужен код страны и полный номер, для Беларуси +375 и 9 цифр.',
      errorGroups: ['contacts'],
    });
  }
  const parsedAddr = parseAddress(address);
  const addrProblem = addressError(parsedAddr);
  if (addrProblem) {
    return done(fd, { error: addrProblem, errorGroups: ['address'] });
  }
  const unpProblem = unpError(unp);
  if (unpProblem) {
    return done(fd, { error: unpProblem, errorGroups: ['legal'] });
  }
  const parsedHours = parseWorkHours(work_hours);
  const hoursProblem = hoursError(parsedHours);
  if (hoursProblem) {
    return done(fd, { error: hoursProblem, errorGroups: ['hours'] });
  }
  const hoursStored = composeWorkHours(parsedHours);

  const addressChanged = Boolean(prev && prev.address !== address);
  const sameAsPrevCoords = Boolean(prev && lat === prev.latitude && lng === prev.longitude);
  const needGeocode =
    !coordsManual && (lat === null || lng === null || (addressChanged && sameAsPrevCoords));

  if (needGeocode) {
    const geo = await geocodeBelarusAddress(parsedAddr);
    if (geo) {
      lat = geo.lat;
      lng = geo.lng;
    } else if (lat === null || lng === null) {
      return done(fd, {
        error:
          'Не удалось автоматически определить координаты по адресу. Проверьте адрес или укажите широту и долготу вручную.',
        openCoords: true,
        errorGroups: ['address'],
      });
    } else {
      return done(fd, {
        error:
          'Адрес изменился, но новые координаты не нашлись автоматически. Проверьте адрес или уточните координаты вручную.',
        openCoords: true,
        errorGroups: ['address'],
      });
    }
  }

  if (lat === null || lng === null) {
    return done(fd, {
      error: 'Укажите координаты точки на карте или нажмите «Определить по адресу».',
      openCoords: true,
      errorGroups: ['address'],
    });
  }
  if (Number.isNaN(lat) || lat < -90 || lat > 90) {
    return done(fd, {
      error: 'Широта должна быть числом от -90 до 90.',
      openCoords: true,
      errorGroups: ['address'],
    });
  }
  if (Number.isNaN(lng) || lng < -180 || lng > 180) {
    return done(fd, {
      error: 'Долгота должна быть числом от -180 до 180.',
      openCoords: true,
      errorGroups: ['address'],
    });
  }

  const now = new Date();
  const warnings: string[] = [];
  let bookings: SettingsState['bookings'];

  await saveSettings({
    service_name,
    h1,
    contacts,
    address,
    route: prev?.route ?? '',
    legal_info: composeLegalInfo(legal_name, unp),
    work_hours: hoursStored,
    latitude: lat,
    longitude: lng,
    posts_count: prev?.posts_count ?? null,
    late_cancel_minutes: prev?.late_cancel_minutes ?? null,
    slot_minutes: prev?.slot_minutes ?? 30,
    pending_slot: pending,
  });

  if (prev && prev.work_hours !== hoursStored) {
    const future = await openBookingsBetween(now, null);
    if (future.length > 0) {
      warnings.push(
        'Часы работы изменены. Уже созданные записи сами не отменяются. Ниже будущие открытые записи: проверьте, какие из них попали вне новых часов, и решите, что с ними делать.',
      );
      bookings = bookingList(future);
    }
  }
  if (prev && (prev.latitude !== lat || prev.longitude !== lng)) {
    warnings.push(
      'Координаты изменены. Радиус 1 км для отметки мастера теперь считается от новых координат.',
    );
  }

  revalidatePath('/nastroyki');
  revalidatePath('/smeny');
  revalidatePath('/grafik');
  revalidatePath('/');
  return done(fd, { message: 'Данные сайта сохранены.', warnings, bookings });
}

/* ---------- процессы: посты, слоты и поздняя отмена ---------- */

export async function saveProcessSettingsAction(
  _prev: SettingsState,
  fd: FormData,
): Promise<SettingsState> {
  await requireAdmin();
  await applyPendingSlotIfDue();
  const prev = await getSettings();
  const pending = await getPendingSlot();

  const posts = parseIntStrict(str(fd, 'posts_count'));
  const slot = parseIntStrict(str(fd, 'slot_minutes'));
  const late = parseIntStrict(str(fd, 'late_cancel_minutes'));

  const missing: string[] = [];
  const missingGroups: string[] = [];
  if (posts === null) {
    missing.push('число постов');
    missingGroups.push('slots');
  }
  if (late === null) {
    missing.push('поздняя отмена');
    missingGroups.push('cancel');
  }
  if (missing.length) {
    return done(fd, {
      error: 'Заполните обязательные поля: ' + missing.join(', ') + '.',
      errorGroups: missingGroups,
    });
  }

  if (Number.isNaN(posts) || posts! < 1 || posts! > 20) {
    return done(fd, {
      error: 'Число постов должно быть целым от 1 до 20.',
      errorGroups: ['slots'],
    });
  }
  const slotMinutes = slot === null ? (prev?.slot_minutes ?? 30) : slot;
  if (Number.isNaN(slotMinutes) || slotMinutes < 5 || slotMinutes > 240) {
    return done(fd, {
      error: 'Длительность слота должна быть целым числом минут от 5 до 240.',
      errorGroups: ['slots'],
    });
  }
  if (Number.isNaN(late) || late! < 0 || late! > 1440) {
    return done(fd, {
      error: 'Поздняя отмена задаётся целым числом минут от 0 до 1440.',
      errorGroups: ['cancel'],
    });
  }

  const now = new Date();
  const warnings: string[] = [];
  let bookings: SettingsState['bookings'];

  // Длительность слота (план 4.1): если на текущей неделе есть записи, новая длительность со следующей недели.
  let slotToStore = slotMinutes;
  let newPending: { minutes: number; from: string } | null = pending;
  const currentSlot = prev?.slot_minutes ?? 30;
  const shownSlot = pending ? pending.minutes : currentSlot;
  if (slotMinutes !== shownSlot) {
    const monday = nextMonday(now);
    const week = prev ? await openBookingsBetween(now, monday) : [];
    if (week.length > 0) {
      slotToStore = currentSlot;
      newPending = { minutes: slotMinutes, from: monday.toISOString() };
      warnings.push(
        'На текущую неделю записи ещё есть (' +
          week.length +
          '). Рекомендуем доработать эту неделю в текущем режиме: слот ' +
          currentSlot +
          ' мин. Новая длительность ' +
          slotMinutes +
          ' мин начнёт действовать с ' +
          fmtDate(monday) +
          ', со следующей недели. Уже созданные записи не меняются.',
      );
      bookings = bookingList(week);
    } else {
      newPending = null;
    }
  } else if (pending && slotMinutes === pending.minutes) {
    // оставили отложенное значение без изменений
  } else if (pending) {
    // вернули текущую длительность: отложенное изменение отменяется
    newPending = null;
  }

  await saveSettings({
    service_name: prev?.service_name ?? '',
    h1: prev?.h1 ?? '',
    contacts: prev?.contacts ?? '',
    address: prev?.address ?? '',
    route: prev?.route ?? '',
    legal_info: prev?.legal_info ?? '',
    work_hours: prev?.work_hours ?? '',
    latitude: prev?.latitude ?? null,
    longitude: prev?.longitude ?? null,
    posts_count: posts,
    late_cancel_minutes: late,
    slot_minutes: slotToStore,
    pending_slot: newPending,
  });

  if (prev && prev.posts_count !== posts) {
    warnings.push(
      'Число постов изменено. Уже созданные записи не меняются, новая настройка действует для новых записей.',
    );
  }

  revalidatePath('/nastroyki');
  return done(fd, { message: 'Настройки процессов сохранены.', warnings, bookings });
}

/* ---------- цены ---------- */

export async function savePricesAction(_prev: SettingsState, fd: FormData): Promise<SettingsState> {
  await requireAdmin();
  const current = await getCurrentPrices();
  const types: string[] = [...CAR_TYPES];
  for (const c of current) if (!types.includes(c.car_type)) types.push(c.car_type);
  const radii: string[] = [...RADII];
  for (const c of current) if (!radii.includes(c.radius)) radii.push(c.radius);

  const changed: Array<{ car_type: string; radius: string; amount: number }> = [];
  for (const t of types) {
    for (const r of radii) {
      const raw = str(fd, 'price__' + t + '__' + r);
      const v = parseMoney(raw);
      if (Number.isNaN(v))
        return done(fd, {
          error: 'Цена «' + t + ', R' + r + '» должна быть числом, например 80 или 80,50.',
        });
      const old = current.find((c) => c.car_type === t && c.radius === r);
      if (v === null) {
        if (old) return done(fd, { error: 'Цена «' + t + ', R' + r + '» не может быть пустой.' });
        continue;
      }
      if (!old || old.amount !== v) changed.push({ car_type: t, radius: r, amount: v });
    }
  }
  if (changed.length === 0) return done(fd, { message: 'Цены не изменились.' });
  await addPrices(changed);
  revalidatePath('/nastroyki');
  return done(fd, {
    message:
      'Сохранено цен: ' +
      changed.length +
      '. Новые цены действуют только для карточек, созданных после изменения. Уже созданные карточки сохраняют свои цены.',
  });
}

/* ---------- допы ---------- */

export async function saveExtrasAction(_prev: SettingsState, fd: FormData): Promise<SettingsState> {
  await requireAdmin();
  const extras = await getExtras();
  const updates: Array<{
    id: number;
    name: string;
    price: number;
    price_from: boolean;
    price_unit: PriceUnit;
    duration_slots: number | null;
    sort_order: number;
    is_active: boolean;
  }> = [];

  for (const e of extras) {
    if (fd.get('name__' + e.id) === null) continue;
    const name = str(fd, 'name__' + e.id);
    const price = parseMoney(str(fd, 'price__' + e.id));
    const dur = parseIntStrict(str(fd, 'dur__' + e.id));
    const order = parseIntStrict(str(fd, 'order__' + e.id));
    const from = fd.get('from__' + e.id) === 'on';
    const active = fd.get('active__' + e.id) !== '0';
    if (!name) return done(fd, { error: 'У услуги «' + e.name + '» не заполнено название.' });
    if (price === null || Number.isNaN(price))
      return done(fd, { error: 'Цена услуги «' + name + '» должна быть числом.' });
    if (Number.isNaN(dur) || (dur !== null && dur < 1))
      return done(fd, { error: 'Слоты услуги «' + name + '»: целое число от 1 или пусто.' });
    const nextOrder = order === null || Number.isNaN(order) ? e.sort_order : order;
    if (
      name !== e.name ||
      price !== e.price ||
      from !== e.price_from ||
      dur !== e.duration_slots ||
      nextOrder !== e.sort_order ||
      active !== e.is_active
    ) {
      updates.push({
        id: e.id,
        name,
        price,
        price_from: from,
        price_unit: e.price_unit,
        duration_slots: dur,
        sort_order: nextOrder,
        is_active: active,
      });
    }
  }

  for (const u of updates) {
    const { id, ...patch } = u;
    await updateExtra(id, patch);
  }
  if (updates.length === 0) return done(fd, { message: 'Изменений в доп. услугах нет.' });
  revalidatePath('/nastroyki');
  return done(fd, {
    message:
      'Сохранено услуг: ' +
      updates.length +
      '. Новые цены действуют для карточек, созданных после изменения.',
  });
}

export async function toggleAddonActiveAction(
  id: number,
  isActive: boolean,
): Promise<{ ok?: string; error?: string }> {
  await requireAdmin();
  if (!Number.isFinite(id) || id < 1) return { error: 'Некорректный идентификатор услуги.' };
  const extras = await getExtras();
  if (!extras.some((e) => e.id === id)) return { error: 'Услуга не найдена.' };
  try {
    await setExtraActive(id, isActive);
  } catch {
    return { error: 'Не удалось обновить статус услуги. Попробуйте позже.' };
  }
  revalidatePath('/nastroyki');
  return { ok: isActive ? 'Услуга включена.' : 'Услуга скрыта.' };
}

export async function updateAddonAction(
  fd: FormData,
): Promise<{ ok?: string; error?: string }> {
  await requireAdmin();
  const idRaw = str(fd, 'id');
  const id = Number(idRaw);
  if (!idRaw || !Number.isFinite(id) || id < 1) return { error: 'Некорректный идентификатор услуги.' };

  const name = str(fd, 'name');
  const price = parseMoney(str(fd, 'price_byn'));
  const dur = parseIntStrict(str(fd, 'extra_slots'));
  const from = fd.get('price_from') === 'on';
  const unit = parsePriceUnit(str(fd, 'price_unit'));

  if (!name) return { error: 'Укажите название услуги.' };
  if (price === null || Number.isNaN(price)) return { error: 'Цена должна быть числом.' };
  if (Number.isNaN(dur) || (dur !== null && dur < 1))
    return { error: 'Слотов подряд: целое число от 1 или оставьте пустым.' };

  const extras = await getExtras();
  const current = extras.find((e) => e.id === id);
  if (!current) return { error: 'Услуга не найдена.' };

  try {
    await updateExtra(id, {
      name,
      price,
      price_from: from,
      price_unit: unit,
      duration_slots: dur,
      sort_order: current.sort_order,
      is_active: current.is_active,
    });
  } catch {
    return { error: 'Не удалось сохранить услугу. Попробуйте позже.' };
  }

  revalidatePath('/nastroyki');
  return { ok: 'Услуга сохранена.' };
}

export async function createAddonAction(_prev: SettingsState, fd: FormData): Promise<SettingsState> {
  await requireAdmin();
  const name = str(fd, 'new_name');
  const price = parseMoney(str(fd, 'new_price'));
  const dur = parseIntStrict(str(fd, 'new_dur'));
  const from = fd.get('new_from') === 'on';
  const unit = parsePriceUnit(str(fd, 'new_unit'));

  if (!name) return done(fd, { error: 'Укажите название новой услуги.' });
  if (price === null || Number.isNaN(price))
    return done(fd, { error: 'Цена новой услуги должна быть числом.' });
  if (Number.isNaN(dur) || (dur !== null && dur < 1))
    return done(fd, { error: 'Слотов подряд: целое число от 1 или оставьте пустым.' });

  const extras = await getExtras();
  const maxOrder = extras.reduce((m, e) => Math.max(m, e.sort_order), 0);
  await insertExtra({
    name,
    price,
    price_from: from,
    price_unit: unit,
    duration_slots: dur,
    sort_order: maxOrder + 1,
    is_active: true,
  });

  revalidatePath('/nastroyki');
  return done(fd, { message: 'Доп. услуга добавлена.' });
}

export async function deleteAddonAction(
  id: number,
): Promise<{ ok: boolean; message?: string; error?: string }> {
  await requireAdmin();
  const res = await deleteExtra(id);
  if (!res.ok) {
    if (res.code === '23503') {
      return {
        ok: false,
        error:
          'Услуга уже используется в заказах, её нельзя удалить — просто отключите тумблером.',
      };
    }
    return { ok: false, error: 'Не удалось удалить услугу. Попробуйте позже.' };
  }
  revalidatePath('/nastroyki');
  return { ok: true, message: 'Услуга удалена.' };
}
