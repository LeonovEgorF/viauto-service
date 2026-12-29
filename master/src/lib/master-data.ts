import { mockSeed } from "./mock";
import { CARD_PAY, STORAGE_PAY, parseCash, paymentError, readPayment, storagePayFor } from "./payment";
import { can, canClosePrevious, isBrigadier, type Action } from "./permissions";
import { fits, lostMoveRace, lostRace, occupancy, pickPost, slotStarts, type Occupant } from "./slots";
import { dbPhone, samePhone, validPhone } from "./phone";
import { basePrice, cardTotal, extraAmount, isStorageExtra, parseDiscount, r2, slotsNeeded, storagePrice } from "./pricing";
import { checkGeo, pauseMinutes, plannedMinutes, workedMinutes, type PauseChoice } from "./shift";
import { scoreTest } from "./onboarding";
import { DbError, memoryDb, supabaseDb, supabaseEnv, type Db, type Row } from "./supabase";
import { addDays, at, dayOf, fromMin, hm, toMin } from "./time";
import {
  CAR_TYPES, RADII, type BrigadeShift, type Card, type CardExtra, type CarType, type ClientInfo, type Employee,
  type Extra, type Payment, type PersonalShift, type Price, type Promo, type RedSlot, type ScheduleDay,
  type PreviousDay, type Settings, type Snapshot, type StorageCard,
} from "./types";

export class UserError extends Error {
  constructor(message: string, readonly code = "error", readonly extra: Row = {}) { super(message); }
}
const fail = (m: string, code = "error", extra: Row = {}): never => { throw new UserError(m, code, extra); };

/* ---------- Подключение ---------- */
type G = { live?: Db; mock?: Db; mockDay?: string };
const g = globalThis as unknown as { __viauto?: G };
const store = () => (g.__viauto ??= {});

export function liveDb(): Db | null {
  const cfg = supabaseEnv();
  if (!cfg) return null;
  return (store().live ??= supabaseDb(cfg));
}
export function mockDb(): Db {
  const s = store();
  const d = dayOf(Date.now());
  if (!s.mock || s.mockDay !== d) { s.mock = memoryDb(mockSeed()); s.mockDay = d; }
  return s.mock;
}
export function resetMock() { store().mock = undefined; }
export const mainDb = () => liveDb() ?? mockDb();

/* ---------- Чтение ---------- */
const n = (v: unknown) => Number(v ?? 0) || 0;
const nn = (v: unknown) => (v == null ? null : Number(v));
const s = (v: unknown) => (v == null ? "" : String(v));
const iso = (v: unknown) => (v ? new Date(String(v)).toISOString() : "");
const isoN = (v: unknown) => (v ? iso(v) : null);
const carType = (v: unknown): CarType => (CAR_TYPES as readonly string[]).includes(s(v)) ? (s(v) as CarType) : "Легковая";
const radius = (v: unknown) => Number(s(v).replace(/\D/g, "")) || 16;

export const EMP_COLS = "id,first_name,last_name,phone,role,is_disabled,telegram_id,avatar_url,onboarding_done,test_done,test_errors";
export function toEmployee(r: Row): Employee {
  const firstName = s(r.first_name), lastName = s(r.last_name);
  return {
    id: n(r.id), firstName, lastName, name: (firstName + " " + lastName).trim(), phone: s(r.phone), role: s(r.role),
    disabled: !!r.is_disabled, telegram: !!r.telegram_id, avatar: r.avatar_url || null,
    onboardingDone: !!r.onboarding_done, testDone: !!r.test_done, testErrors: n(r.test_errors),
  };
}

export async function loadSettings(db: Db): Promise<Settings> {
  const [r] = await db.select("service_settings", {}, { limit: 1, order: "id.asc" });
  const hours = s(r?.work_hours).match(/(\d{1,2}):(\d{2})\D+(\d{1,2}):(\d{2})/);
  const from = r?.site_only_from ? Date.parse(r.site_only_from) : 0;
  return {
    name: s(r?.service_name) || "ВиАвто-Сервис", address: s(r?.address), phone: s(r?.contacts),
    lat: n(r?.latitude), lng: n(r?.longitude), posts: n(r?.posts_count) || 3, slotMinutes: n(r?.slot_minutes) || 30,
    open: hours ? hours[1].padStart(2, "0") + ":" + hours[2] : "09:00",
    close: hours ? hours[3].padStart(2, "0") + ":" + hours[4] : "21:00",
    lateCancel: n(r?.late_cancel_minutes) || 60, siteOnly: !!r?.site_only_enabled && from <= Date.now(),
  };
}

export async function findEmployeeByPhone(db: Db, phone: string): Promise<Row | null> {
  const rows = await db.select("employees", {}, { cols: EMP_COLS });
  return rows.find((r) => samePhone(s(r.phone), phone)) ?? null;
}
export async function findEmployeeByInvite(db: Db, token: string): Promise<Row | null> {
  if (!token || token.length < 8 || token.length > 128) return null;
  const [r] = await db.select("employees", { invite_token: token }, { cols: EMP_COLS, limit: 1 });
  return r ?? null;
}

function toShift(r: Row, st: Settings): BrigadeShift {
  return {
    id: n(r.id), date: s(r.work_date), brigadierId: nn(r.brigadier_id), status: r.status, start: iso(r.started_at),
    end: isoN(r.closed_at), plannedStart: r.planned_start_time || st.open, plannedEnd: r.planned_end_time || st.close,
  };
}
function toPersonal(r: Row, pauses: Row[]): PersonalShift {
  return {
    id: n(r.id), employeeId: n(r.employee_id), shiftId: n(r.brigade_shift_id), date: s(r.work_date),
    start: iso(r.started_at), end: isoN(r.ended_at), hours: nn(r.hours), manualHours: nn(r.manual_hours),
    note: s(r.hours_note), noGeo: !!r.opened_by_brigadier_no_geo,
    pauses: pauses.filter((p) => n(p.personal_shift_id) === n(r.id)).map((p) => ({
      id: n(p.id), start: iso(p.started_at), end: isoN(p.ended_at), planned: nn(p.planned_minutes), reason: s(p.reason),
    })).sort((a, b) => a.start.localeCompare(b.start)),
  };
}
const toExtra = (r: Row): Extra => ({ id: n(r.id), name: s(r.name), price: n(r.price), from: !!r.price_from, unit: r.price_unit === "wheel" ? "wheel" : "set", slots: n(r.duration_slots) });
const toPromo = (r: Row): Promo => ({ id: n(r.id), code: s(r.code), percent: parseDiscount(s(r.discount)), validUntil: r.valid_until || null, active: !!r.is_active });
const toPrice = (r: Row): Price => ({ carType: carType(r.car_type), radius: radius(r.radius), amount: n(r.amount), validFrom: iso(r.valid_from) });

async function loadPersonal(db: Db, shiftId: number) {
  const rows = await db.select("personal_shifts", { brigade_shift_id: shiftId }, { order: "started_at.asc" });
  const pauses = await db.select("pauses", { personal_shift_id: { in: rows.map((r) => r.id) } });
  return rows.map((r) => toPersonal(r, pauses));
}

async function loadSchedule(db: Db, from: string, to: string, st: Settings): Promise<ScheduleDay[]> {
  const rows = await db.select("shift_schedule", { work_date: { gte: from, lte: to } }, { order: "work_date.asc" });
  const out: ScheduleDay[] = rows.map((r) => ({
    date: s(r.work_date), brigadierId: nn(r.brigadier_id), members: (r.member_ids ?? []).map(Number),
    dayOff: !!r.is_day_off, start: r.planned_start_time || st.open, end: r.planned_end_time || st.close,
  }));
  const legacy = await db.select("schedule", { work_date: { gte: from, lte: to } });
  for (const r of legacy) {
    if (r.planned === false) continue;
    let d = out.find((x) => x.date === r.work_date);
    if (!d) { d = { date: s(r.work_date), brigadierId: null, members: [], dayOff: false, start: st.open, end: st.close }; out.push(d); }
    else if (rows.some((x) => x.work_date === r.work_date)) continue;
    d.members.push(n(r.employee_id));
    if (r.is_brigadier) d.brigadierId = n(r.employee_id);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

const dayRange = (day: string) => ({ gte: at(day, "00:00"), lt: at(addDays(day, 1), "00:00") });

async function hydrateCards(db: Db, rows: Row[], emps: Employee[], posts: Row[]): Promise<Card[]> {
  const ids = rows.map((r) => r.id);
  const clientIds = [...new Set(rows.map((r) => r.client_id).filter(Boolean))];
  const promoIds = [...new Set(rows.map((r) => r.promo_code_id).filter(Boolean))];
  const [ex, hist, cars, ns, promos] = await Promise.all([
    db.select("tire_card_extras", { tire_card_id: { in: ids } }),
    db.select("tire_card_history", { tire_card_id: { in: ids } }, { order: "id.desc", limit: 2000 }),
    db.select("client_cars", { client_id: { in: clientIds } }),
    db.select("client_no_shows", { client_id: { in: clientIds } }),
    db.select("promo_codes", { id: { in: promoIds } }),
  ]);
  const who = (id: unknown) => emps.find((e) => e.id === n(id))?.name ?? "";
  return rows.map((r) => {
    const h = hist.filter((x) => n(x.tire_card_id) === n(r.id));
    const total = n(r.total_amount);
    const promo = promos.find((p) => n(p.id) === n(r.promo_code_id));
    return {
      id: n(r.id), source: r.source, confirmed: !!r.is_confirmed, createdAt: iso(r.created_at), at: iso(r.slot_at || r.created_at),
      status: r.status, result: r.close_result || null, clientId: nn(r.client_id), clientName: s(r.client_name), clientPhone: s(r.client_phone),
      carId: nn(r.car_id), carType: carType(r.car_type), radius: radius(r.car_radius), brand: s(r.car_brand),
      base: n(r.base_amount), total, post: n(posts.find((p) => n(p.id) === n(r.post_id))?.number) || (r.source === "живая очередь" ? 3 : 1),
      pay: r.close_result === "оплата" ? readPayment(r.payment_method, r.paid_cash, r.paid_terminal, total) : null,
      closedAt: isoN(r.closed_at), closedBy: who(r.closed_by), cancelReason: s(r.cancel_reason),
      promo: promo ? toPromo(promo) : null,
      extras: ex.filter((x) => n(x.tire_card_id) === n(r.id)).map((x) => ({ extraId: n(x.extra_id), amount: n(x.amount) })),
      shiftId: nn(r.brigade_shift_id), storageId: nn(r.storage_card_id),
      version: h.reduce((m, x) => Math.max(m, n(x.id)), 0),
      history: h.slice(0, 12).map((x) => ({ at: iso(x.changed_at), who: x.changed_by_kind === "сотрудник" ? who(x.employee_id) : s(x.changed_by_kind), text: s(x.summary) || s(x.change_type) })),
      garage: cars.filter((c) => r.client_id && n(c.client_id) === n(r.client_id)).map((c) => ({ id: n(c.id), brand: s(c.brand_model), carType: carType(c.car_type), radius: radius(c.radius) })),
      noShows: r.client_id ? ns.filter((x) => n(x.client_id) === n(r.client_id)).length : 0,
    };
  }).sort((a, b) => a.at.localeCompare(b.at) || a.id - b.id);
}

export function redSlotsOf(cards: Card[], st: Settings, now: number): RedSlot[] {
  const out: RedSlot[] = [];
  for (const c of cards) {
    if (c.status !== "закрыта" || c.source === "живая очередь" || !c.closedAt) continue;
    const start = Date.parse(c.at), end = start + st.slotMinutes * 60_000;
    if (now >= end) continue;
    const late = c.result === "отмена" && Date.parse(c.closedAt) >= start - st.lateCancel * 60_000;
    if (c.result !== "Не приехал" && !late) continue;
    if (cards.some((o) => o.status === "открыта" && o.at === c.at)) continue;
    if (out.some((o) => o.at === c.at)) continue;
    out.push({ at: c.at, until: new Date(end).toISOString(), who: c.clientName || "Клиент", reason: c.result === "Не приехал" ? "не приехал" : "отменил запись" });
  }
  return out;
}

const RED_QUEUE = "Поставил машину из очереди на освободившееся время";

/** Открытая машина, связанная с хранением. */
async function openLink(db: Db, sc: Row): Promise<number | null> {
  const [a] = await db.select("tire_cards", { storage_card_id: sc.id, status: "открыта" }, { cols: "id", limit: 1 });
  return a ? n(a.id) : null;
}

async function loadStorage(db: Db, extras: Extra[], emps: Employee[], photos: boolean, shiftId: number | null): Promise<StorageCard[]> {
  const active = await db.select("storage_cards", { status: { in: ["запись на сдачу", "шины приняты"] } }, { order: "id.desc", limit: 500 });
  // Выданные в эту смену комплекты уже «закрыта», но их оплата остаётся в кассе этой смены.
  const issued = shiftId != null
    ? await db.select("storage_cards", { status: "закрыта", payment_brigade_shift_id: shiftId, payment_marked: true }, { order: "id.desc", limit: 500 })
    : [];
  const seen = new Set(active.map((r) => n(r.id)));
  const rows = [...active, ...issued.filter((r) => !seen.has(n(r.id)))];
  const week = rows.filter((r) => r.status === "запись на сдачу" && r.source === "сайт" && Date.now() - Date.parse(r.created_at) > 7 * 86400_000);
  const waiting = rows.filter((r) => r.status === "запись на сдачу").map((r) => r.id);
  const links = waiting.length ? await db.select("tire_cards", { storage_card_id: { in: waiting }, status: "открыта" }, { cols: "id,storage_card_id" }) : [];
  const then = week.length ? await db.select("brigade_shifts", { work_date: { in: week.map((r) => dayOf(r.created_at)) } }) : [];
  return Promise.all(rows.map(async (r) => {
    const size = s(r.tire_size);
    const amount = r.payment_amount != null ? n(r.payment_amount) : storagePrice(size, extras);
    const list: string[] = [];
    if (photos && Array.isArray(r.photos)) {
      for (const p of r.photos.slice(0, 2)) {
        const path = typeof p === "string" ? p : p?.path;
        const url = path ? await db.sign("storage-photos", path) : null;
        if (url) list.push(url);
      }
    }
    const bs = then.find((b) => b.work_date === dayOf(r.created_at));
    return {
      id: n(r.id), name: s(r.contact_name), phone: s(r.contact_phone), brand: s(r.tire_brand), size, source: r.source, status: r.status,
      amount, pay: r.payment_marked ? readPayment(r.payment_method, r.paid_cash, r.paid_terminal, amount) : null,
      paidShiftId: nn(r.payment_brigade_shift_id), createdAt: iso(r.created_at), cardId: nn(r.tire_card_id), withCard: nn(links.find((l) => n(l.storage_card_id) === n(r.id))?.id), photos: list,
      thenBrigadier: emps.find((e) => e.id === n(bs?.brigadier_id))?.name ?? "",
    };
  }));
}

const isUnique = (e: unknown) => e instanceof DbError && (e.status === 409 || e.body.includes("23505"));

/**
 * Прошлые незакрытые смены. В базе может стоять индекс на одну открытую смену вообще,
 * тогда при открытии нового дня прошлая смена откладывается: status «закрыта», но closed_at и closed_by пустые.
 */
async function previousShifts(db: Db, open: BrigadeShift[], today: string, st: Settings): Promise<BrigadeShift[]> {
  const parkedRows = await db.select("brigade_shifts", { status: "закрыта", closed_at: null, closed_by: null, work_date: { lt: today } }, { order: "id.desc", limit: 20 });
  const paid = parkedRows.length ? await db.select("shift_cash", { brigade_shift_id: { in: parkedRows.map((r) => r.id) } }, { cols: "brigade_shift_id" }) : [];
  const settled = new Set(paid.map((r) => n(r.brigade_shift_id)));
  const parked = parkedRows.filter((r) => !settled.has(n(r.id))).map((r) => ({ ...toShift(r, st), status: "открыта" as const }));
  return [...open.filter((x) => x.date < today), ...parked].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
}

export async function loadSnapshot(db: Db, meId: number, opts: { demo?: boolean; testMode?: boolean } = {}): Promise<Snapshot> {
  const nowMs = Date.now();
  const today = dayOf(nowMs);
  const [st, empRows] = await Promise.all([loadSettings(db), db.select("employees", {}, { cols: EMP_COLS, order: "id.asc" })]);
  if (st.siteOnly) fail("Приложение сейчас выключено", "siteonly");
  const emps = empRows.map(toEmployee);
  const me = emps.find((e) => e.id === meId);
  if (!me || me.disabled) return fail("Доступ закрыт", "noaccess");

  const open = (await db.select("brigade_shifts", { status: "открыта" }, { order: "id.desc", limit: 5 })).map((r) => toShift(r, st));
  const shift = open.find((x) => x.date === today) ?? null;
  const prevs = await previousShifts(db, open, today, st);
  const mineStale = prevs.find((x) => canClosePrevious(me, x, shift)) ?? null;
  const stale = mineStale ?? prevs[0] ?? null;
  const monthStart = today.slice(0, 8) + "01";
  const [personal, schedule, month, requests, absences] = await Promise.all([
    shift ? loadPersonal(db, shift.id) : Promise.resolve([] as PersonalShift[]),
    loadSchedule(db, today, addDays(today, 21), st),
    db.select("personal_shifts", { employee_id: meId, work_date: { gte: monthStart, lte: today } }),
    shift ? db.select("brigade_requests", { brigade_shift_id: shift.id }, { order: "id.desc" }) : Promise.resolve([] as Row[]),
    db.select("staff_absences", { status: { in: ["approved", "pending"] } }),
  ]);
  const monthDays = new Set(month.map((m) => m.work_date));
  const monthHours = month.reduce((a, m) => {
    const live = personal.find((p) => p.id === n(m.id));
    return a + (live ? workedMinutes(live, nowMs) / 60 : n(m.manual_hours ?? m.hours));
  }, 0);

  const trained = me.onboardingDone;
  const onShift = personal.some((p) => p.employeeId === meId && !p.end);
  const brig = isBrigadier(me, shift);
  const seeCards = trained && (onShift || brig);

  const [priceRows, extraRows, postRows] = trained ? await Promise.all([
    db.select("prices"), db.select("extras", { is_active: true }, { order: "sort_order.asc" }), db.select("posts", {}, { order: "number.asc" }),
  ]) : [[], [], []];
  const extras = extraRows.map(toExtra);
  const storagePhotos = trained ? await db.hasColumn("storage_cards", "photos") : false;
  const [cards, storage] = seeCards ? await Promise.all([
    db.select("tire_cards", { slot_at: dayRange(today) }).then((r) => hydrateCards(db, r, emps, postRows)),
    loadStorage(db, extras, emps, storagePhotos, shift?.id ?? null),
  ]) : [[] as Card[], [] as StorageCard[]];

  let previous: PreviousDay | null = null;
  if (mineStale) {
    const [pc, ps, pp] = await Promise.all([
      db.select("tire_cards", { slot_at: dayRange(mineStale.date) }).then((r) => hydrateCards(db, r, emps, postRows)),
      loadStorage(db, extras, emps, false, mineStale.id),
      db.select("personal_shifts", { brigade_shift_id: mineStale.id }, { cols: "employee_id" }),
    ]);
    previous = {
      shift: mineStale, cards: pc, people: new Set(pp.map((x) => n(x.employee_id))).size,
      storage: ps.filter((x) => x.paidShiftId === mineStale.id || pc.some((c) => c.storageId === x.id)),
    };
  }

  const posts = postRows.length
    ? postRows.map((p) => ({ id: n(p.id), number: n(p.number) }))
    : Array.from({ length: Math.max(3, st.posts) }, (_, i) => ({ id: null, number: i + 1 }));

  const visible = emps.filter((e) => e.id === meId || (e.role === "мастер" && !e.disabled) || e.id === shift?.brigadierId || e.id === stale?.brigadierId || personal.some((p) => p.employeeId === e.id));
  return {
    mode: db.mode, demo: !!opts.demo, testMode: !!opts.testMode, now: new Date(nowMs).toISOString(), today, me, settings: st,
    employees: visible.map((e) => (e.id === meId ? e : { ...e, phone: "" })),
    shift, stale, previous, personal, myMonth: { shifts: monthDays.size, hours: Math.round(monthHours) }, schedule,
    requests: requests.map((r) => ({ id: n(r.id), requesterId: n(r.requester_id), addresseeId: nn(r.addressee_id), shiftId: n(r.brigade_shift_id), status: s(r.status), at: iso(r.requested_at) })),
    absences: absences.filter((a) => !a.end_date || a.end_date >= today).map((a) => ({ staffId: n(a.staff_id), type: a.type, start: s(a.start_date), end: a.end_date || null, status: s(a.status) })),
    cards, redSlots: brig ? redSlotsOf(cards, st, nowMs) : [], storage, storagePhotos,
    prices: priceRows.map(toPrice), extras, posts,
  };
}

export async function loadDay(db: Db, meId: number, day: string): Promise<Card[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) fail("Неверная дата");
  const emps = (await db.select("employees", {}, { cols: EMP_COLS })).map(toEmployee);
  const me = emps.find((e) => e.id === meId);
  if (!me || me.disabled || !me.onboardingDone) fail("Нет доступа");
  const [rows, posts] = await Promise.all([db.select("tire_cards", { slot_at: dayRange(day) }), db.select("posts")]);
  return hydrateCards(db, rows, emps, posts);
}

export async function lookupClient(db: Db, phone: string): Promise<ClientInfo | null> {
  if (!validPhone(phone)) return null;
  const rows = await db.select("clients", {}, { cols: "id,name,phone,online_booking_blocked", limit: 5000 });
  const c = rows.find((r) => samePhone(s(r.phone), phone));
  if (!c) return null;
  const [cars, ns] = await Promise.all([db.select("client_cars", { client_id: c.id }), db.select("client_no_shows", { client_id: c.id })]);
  return {
    id: n(c.id), name: s(c.name), phone: s(c.phone), noShows: Math.max(ns.length, c.online_booking_blocked ? 2 : 0),
    cars: cars.map((x) => ({ id: n(x.id), brand: s(x.brand_model), carType: carType(x.car_type), radius: radius(x.radius) })),
  };
}

export async function checkPromo(db: Db, code: string): Promise<Promo> {
  const c = s(code).trim().toUpperCase();
  if (!c) fail("Введи промокод");
  const rows = await db.select("promo_codes", { is_active: true });
  const r = rows.find((x) => s(x.code).trim().toUpperCase() === c);
  if (!r) return fail("Такого промокода нет");
  const p = toPromo(r);
  if (p.validUntil && p.validUntil < dayOf(Date.now())) fail("Срок промокода закончился");
  if (!p.percent) fail("У промокода не задана скидка");
  return p;
}

interface DaySlots { cap: number; list: Occupant[]; reds: Set<number>; posts: Map<number, number> }

/** Все машины, которые занимают слоты дня, с полной длительностью каждой. */
async function daySlots(db: Db, day: string): Promise<DaySlots> {
  const [cards, red, posts] = await Promise.all([
    db.select("tire_cards", { slot_at: dayRange(day), status: "открыта" }, { cols: "id,slot_at,source,post_id" }),
    db.select("slots", { starts_at: dayRange(day), is_red: true }),
    db.select("posts"),
  ]);
  const ids = cards.map((c) => c.id);
  const [links, ex, catalog] = ids.length ? await Promise.all([
    db.select("tire_card_slots", { tire_card_id: { in: ids } }, { limit: 5000 }),
    db.select("tire_card_extras", { tire_card_id: { in: ids } }, { limit: 5000 }),
    db.select("extras", {}, { cols: "id,duration_slots" }),
  ]) : [[], [], []];
  const cat = catalog.map(toExtra);
  const online = posts.filter((p) => p.online_available);
  const cap = Math.max(1, Math.min(online.length || 2, 2));
  const list: Occupant[] = [];
  const byPost = new Map<number, number>();
  for (const c of cards) {
    const id = n(c.id);
    const linked = links.filter((l) => n(l.tire_card_id) === id).length;
    if (c.source === "живая очередь" && !linked) continue;
    const extras = ex.filter((e) => n(e.tire_card_id) === id).map((e) => ({ extraId: n(e.extra_id), amount: 0 }));
    list.push({ id, start: toMin(hm(c.slot_at)), count: Math.max(linked, slotsNeeded(extras, cat)) });
    byPost.set(id, n(posts.find((p) => n(p.id) === n(c.post_id))?.number));
  }
  return { cap, list, reds: new Set(red.map((r) => toMin(hm(r.starts_at)))), posts: byPost };
}

export async function freeSlots(db: Db, day: string, need = 1, ignoreId?: number): Promise<string[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) fail("Неверная дата");
  const st = await loadSettings(db);
  const { cap, list, reds } = await daySlots(db, day);
  const step = st.slotMinutes;
  const busy = occupancy(list, step, ignoreId);
  const now = Date.now();
  const out: string[] = [];
  for (let m = toMin(st.open); m + step * need <= toMin(st.close); m += step) {
    if (Date.parse(at(day, fromMin(m))) < now) continue;
    if (!fits(busy, m, need, step, cap)) continue;
    let red = false;
    for (let k = 0; k < need; k++) if (reds.has(m + k * step)) red = true;
    if (!red) out.push(fromMin(m));
  }
  return out;
}

/* ---------- Запись ---------- */
export interface Ctx { db: Db; meId: number; testMode: boolean; now?: number }

function decodeImage(data: string) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(s(data));
  if (!m) return fail("Нужна фотография JPG, PNG или WebP");
  const bytes = new Uint8Array(Buffer.from(m[2], "base64"));
  if (!bytes.length || bytes.length > 2 * 1024 * 1024) fail("Фото больше 2 МБ");
  return { bytes, type: m[1], ext: m[1] === "image/jpeg" ? "jpg" : m[1].slice(6) };
}

export async function act(ctx: Ctx, type: string, p: Row = {}): Promise<Row> {
  const { db, meId } = ctx;
  const nowMs = ctx.now ?? Date.now();
  const now = new Date(nowMs).toISOString();
  const today = dayOf(nowMs);
  const [st, empRows] = await Promise.all([loadSettings(db), db.select("employees", {}, { cols: EMP_COLS })]);
  if (st.siteOnly) fail("Приложение сейчас выключено", "siteonly");
  const emps = empRows.map(toEmployee);
  const me = emps.find((e) => e.id === meId);
  if (!me || me.disabled) return fail("Доступ закрыт", "noaccess");
  const open = (await db.select("brigade_shifts", { status: "открыта" }, { order: "id.desc", limit: 5 })).map((r) => toShift(r, st));
  let shift = open.find((x) => x.date === today) ?? null;
  let workDay = today;
  const prevAction = type === "close_previous_day" || (p.prevShiftId != null && ["card.batch", "card.pay", "card.noshow"].includes(type));
  if (prevAction) {
    const want = n(type === "close_previous_day" ? p.shiftId : p.prevShiftId);
    const prev = (await previousShifts(db, open, today, st)).find((x) => x.id === want) ?? fail("Эта смена уже закрыта", "conflict");
    if (!canClosePrevious(me, prev, shift)) fail("Прошлую смену закрывает её бригадир", "forbidden");
    shift = { ...prev, brigadierId: meId };
    workDay = prev.date;
  }
  const need = (a: Action) => { if (!can(me, shift, a)) fail("Это действие недоступно", "forbidden"); };
  const emp = (id: unknown) => emps.find((e) => e.id === n(id)) ?? fail("Сотрудник не найден");
  const mine = async () => (shift ? (await loadPersonal(db, shift.id)).find((x) => x.employeeId === meId && !x.end) : undefined);
  const requireOnShift = async () => {
    if (!shift) fail("Сначала начни смену");
    if (!(await mine()) && !isBrigadier(me, shift)) fail("Сначала начни смену");
  };
  const geo = () => {
    if (p.testGeo && ctx.testMode) return;
    const c = checkGeo(p.geo, st);
    if (!c.ok) fail(c.reason === "far" ? "Ты ещё не на месте" : "Нужна геолокация", c.reason === "far" ? "far" : "geo", { distance: c.distance });
  };
  const endPersonal = async (ps: PersonalShift, note?: string, endMs = nowMs) => {
    const endIso = new Date(endMs).toISOString();
    const active = ps.pauses.find((x) => !x.end);
    if (active) await db.update("pauses", { id: active.id }, { ended_at: new Date(Math.max(endMs, Date.parse(active.start))).toISOString() });
    const mins = Math.max(0, (endMs - Date.parse(ps.start)) / 60_000 - pauseMinutes(ps.pauses, endMs));
    const patch: Row = { ended_at: endIso, hours: r2(mins / 60) };
    if (note) patch.hours_note = [ps.note, note].filter(Boolean).join(". ");
    await db.update("personal_shifts", { id: ps.id }, patch);
  };
  const claims = new Map<number, number>();
  const log = async (cardId: number, change_type: string, summary: string) => {
    const claim = claims.get(cardId);
    if (claim) { claims.delete(cardId); await db.update("tire_card_history", { id: claim }, { change_type, summary }); return; }
    await db.insert("tire_card_history", { tire_card_id: cardId, change_type, changed_at: now, changed_by_kind: "сотрудник", employee_id: meId, summary });
  };

  const postId = async (num: number) => {
    const k = Math.round(n(num));
    if (k < 1 || k > 30) fail("Неверный пост");
    const [r] = await db.select("posts", { number: k }, { limit: 1 });
    return r ? n(r.id) : n((await db.insert("posts", { number: k, online_available: k <= 2 })).id);
  };
  const catalog = async () => {
    const [pr, ex] = await Promise.all([db.select("prices"), db.select("extras", { is_active: true })]);
    return { prices: pr.map(toPrice), extras: ex.map(toExtra) };
  };
  const cleanCar = (t: unknown, r: unknown) => {
    if (!(CAR_TYPES as readonly string[]).includes(s(t))) fail("Выбери тип машины");
    if (!(RADII as readonly number[]).includes(n(r))) fail("Выбери радиус");
    return { t: s(t) as CarType, r: n(r) };
  };
  const cleanExtras = (list: unknown, cat: Extra[], prev: CardExtra[] = []): CardExtra[] => {
    const out: CardExtra[] = [];
    for (const e of (Array.isArray(list) ? list : []) as Row[]) {
      const id = n(e.extraId);
      if (out.some((x) => x.extraId === id)) continue;
      const old = prev.find((x) => x.extraId === id);
      if (old && r2(n(e.amount)) === old.amount) { out.push(old); continue; }
      const x = cat.find((c) => c.id === id);
      if (!x) return fail("Такой услуги нет");
      const amount = r2(n(e.amount));
      if (x.from) { if (amount < x.price) fail("Цена «" + x.name + "» от " + x.price + " BYN"); }
      else if (x.unit === "wheel") { if (![1, 2, 3, 4].some((w) => extraAmount(x, w) === amount)) fail("Неверная сумма услуги"); }
      else if (amount !== x.price) fail("Неверная сумма услуги");
      out.push({ extraId: id, amount });
    }
    return out;
  };
  const getCard = async (id: unknown, version?: unknown) => {
    const [r] = await db.select("tire_cards", { id: n(id) }, { limit: 1 });
    if (!r) return fail("Карточка не найдена");
    const [c] = await hydrateCards(db, [r], emps, await db.select("posts"));
    if (dayOf(c.at) !== workDay) fail("Карточки других дней только для просмотра");
    const h = c.history[0];
    const info = { who: h?.who ?? "", text: h?.text ?? "" };
    if (version == null || version === "" || !Number.isFinite(Number(version))) fail("Обнови карточку и попробуй снова", "conflict", info);
    if (Number(version) !== c.version) fail("Карточку уже изменили", "conflict", info);
    // Занимаем следующую версию заранее: из двух одновременных правок проходит только первая.
    const claim = await db.insert("tire_card_history", { tire_card_id: c.id, change_type: "правка", changed_at: now, changed_by_kind: "сотрудник", employee_id: meId, summary: "Изменил карточку" });
    const cid = n(claim.id);
    const recent = await db.select("tire_card_history", { tire_card_id: c.id }, { cols: "id", order: "id.desc", limit: 20 });
    if (recent.some((x) => n(x.id) > c.version && n(x.id) < cid)) {
      await db.remove("tire_card_history", { id: cid });
      fail("Карточку уже изменили", "conflict", info);
    }
    claims.set(c.id, cid);
    return c;
  };
  const openCard = async () => {
    const c = await getCard(p.id, p.version);
    if (c.status !== "открыта") fail("Карточка уже закрыта", "conflict");
    return c;
  };
  const ensureClient = async (phone: string, name = "") => {
    const c = await lookupClient(db, phone);
    if (c) {
      if (!c.name && name) await db.update("clients", { id: c.id }, { name });
      return { id: c.id, name: c.name || name };
    }
    const r = await db.insert("clients", { phone: dbPhone(phone), name: name || null, created_at: now, online_booking_blocked: false });
    return { id: n(r.id), name };
  };
  /** Освобождает слоты карточки. Слот остаётся занятым, если на нём стоит другая открытая машина. */
  const freeLinked = async (cardId: number, red: boolean) => {
    const old = await db.select("tire_card_slots", { tire_card_id: cardId });
    if (!old.length) return 0;
    await db.remove("tire_card_slots", { tire_card_id: cardId });
    const rows = await db.select("slots", { id: { in: old.map((o) => o.slot_id) } });
    const days = new Map<string, DaySlots>();
    for (const sl of rows) {
      const d = dayOf(sl.starts_at);
      if (!days.has(d)) days.set(d, await daySlots(db, d));
      const busy = occupancy(days.get(d)!.list, st.slotMinutes, cardId);
      const still = (busy.get(toMin(hm(sl.starts_at))) ?? 0) > 0;
      await db.update("slots", { id: sl.id }, { is_busy: still, is_red: still ? false : red });
    }
    return old.length;
  };
  const occupy = async (cardId: number, start: string, count: number) => {
    await freeLinked(cardId, false);
    for (const a of slotStarts(start, count, st.slotMinutes)) {
      const [ex] = await db.select("slots", { starts_at: a }, { limit: 1 });
      const slot = ex ?? await db.insert("slots", { starts_at: a, ends_at: new Date(Date.parse(a) + st.slotMinutes * 60_000).toISOString(), is_busy: true, is_red: false });
      if (ex) await db.update("slots", { id: ex.id }, { is_busy: true, is_red: false });
      await db.insert("tire_card_slots", { tire_card_id: cardId, slot_id: slot.id });
    }
  };
  const release = async (c: Card, red: boolean) => {
    const had = await freeLinked(c.id, red);
    // Запись с сайта могла прийти без связей со слотами: красный слот всё равно должен быть виден.
    if (!had && red && c.source !== "живая очередь") {
      const { extras } = await catalog();
      await occupy(c.id, c.at, slotsNeeded(c.extras, extras));
      await freeLinked(c.id, true);
    }
  };
  const holdsSlot = async (c: Card) => c.source !== "живая очередь" || (await db.select("tire_card_slots", { tire_card_id: c.id }, { limit: 1 })).length > 0;
  const durationOf = async (c: Card, extras: CardExtra[] = c.extras) => slotsNeeded(extras, (await catalog()).extras);
  const deleteStorage = async (id: number) => {
    await db.update("tire_cards", { storage_card_id: id }, { storage_card_id: null });
    if (db.mode === "supabase") {
      await db.update("client_messages", { storage_card_id: id }, { storage_card_id: null });
      await db.update("client_history", { storage_card_id: id }, { storage_card_id: null });
    }
    await db.remove("storage_cards", { id });
  };
  const dropLinkedStorage = async (c: Card) => {
    if (!c.storageId) return;
    const [sc] = await db.select("storage_cards", { id: c.storageId }, { limit: 1 });
    if (sc && sc.status === "запись на сдачу") {
      await deleteStorage(n(sc.id));
    }
  };
  const noShow = async (c: Card, reason: "Не приехал" | "поздняя отмена") => {
    if (!c.clientId) return;
    await db.insert("client_no_shows", { client_id: c.clientId, tire_card_id: c.id, reason, event_at: now });
    if (c.noShows + 1 >= 2) await db.update("clients", { id: c.clientId }, { online_booking_blocked: true });
  };
  const payCard = async (c: Card, pay: Payment, stPay?: Payment) => {
    const err = paymentError(pay, c.total);
    if (err) fail(err);
    if (c.storageId) {
      const [sc] = await db.select("storage_cards", { id: c.storageId }, { limit: 1 });
      if (sc && sc.status === "запись на сдачу") {
        const { extras } = await catalog();
        const amount = sc.payment_amount != null ? n(sc.payment_amount) : storagePrice(s(sc.tire_size), extras);
        const sp: Payment = stPay ?? storagePayFor(pay, amount);
        const e2 = paymentError(sp, amount);
        if (e2) fail("Хранение: " + e2);
        await db.update("storage_cards", { id: sc.id }, {
          status: "шины приняты", handover_marked: true, tires_marked: true, payment_marked: true, payment_method: STORAGE_PAY[sp.method],
          payment_amount: amount, paid_cash: sp.cash, paid_terminal: sp.card, payment_brigade_shift_id: shift!.id, accepted_by: meId,
        });
      }
    }
    await db.update("tire_cards", { id: c.id }, {
      status: "закрыта", close_result: "оплата", payment_method: CARD_PAY[pay.method], paid_cash: pay.cash, paid_terminal: pay.card,
      closed_by: meId, closed_at: now, brigade_shift_id: shift!.id, is_confirmed: true,
    });
    await release(c, false);
    await log(c.id, "закрытие", "Закрыл с оплатой: " + CARD_PAY[pay.method]);
  };
  const markNoShow = async (c: Card) => {
    await db.update("tire_cards", { id: c.id }, { status: "закрыта", close_result: "Не приехал", closed_by: meId, closed_at: now, brigade_shift_id: shift!.id });
    await noShow(c, "Не приехал");
    await release(c, true);
    await dropLinkedStorage(c);
    await log(c.id, "неявка", "Отметил: не приехал");
  };
  const checkSlot = async (day: string, time: string, need: number, ignore?: number) => {
    if (day < today || day > addDays(today, 14)) fail("Можно выбрать только эту и следующую неделю");
    const free = await freeSlots(db, day, need, ignore);
    if (!free.includes(time)) fail("Это время уже заняли. Выбери другое", "slot");
    return at(day, time);
  };
  const checkRed = async (when: string, count: number, ignore?: number) => {
    if (!when || dayOf(when) !== today) fail("Неверное время");
    const { cap, list } = await daySlots(db, today);
    if (!fits(occupancy(list, st.slotMinutes, ignore), toMin(hm(when)), count, st.slotMinutes, cap)) fail("Это время уже заняли. Выбери другое", "slot");
  };
  const freePost = async (when: string, count: number, fallback: number, ignore?: number) => {
    const { list, posts } = await daySlots(db, dayOf(when));
    return pickPost(list, posts, toMin(hm(when)), count, st.slotMinutes, fallback, ignore);
  };
  const slotPost = (when: string) => 1 + (Math.floor(toMin(hm(when)) / st.slotMinutes) % 2);
  const raced = async (id: number, when: string, count: number, move = false) => {
    const { cap, list } = await daySlots(db, dayOf(when));
    const me = { id, start: toMin(hm(when)), count };
    return (move ? lostMoveRace : lostRace)(list, me, st.slotMinutes, cap);
  };
  const slotTaken = () => fail("Это время уже заняли. Выбери другое", "slot");
  /** Переставляет карточку на время и откатывает, если его одновременно занял кто-то другой. */
  const relocate = async (c: Card, when: string, count: number, patch: Row) => {
    const held = await holdsSlot(c);
    const post = await freePost(when, count, c.post <= 2 ? c.post : slotPost(when), c.id);
    await db.update("tire_cards", { id: c.id }, { slot_at: when, post_id: await postId(post), ...patch });
    await occupy(c.id, when, count);
    if (await raced(c.id, when, count, true)) {
      await freeLinked(c.id, false);
      await db.update("tire_cards", { id: c.id }, { slot_at: c.at, post_id: await postId(c.post), brigade_shift_id: c.shiftId });
      if (held) await occupy(c.id, c.at, await durationOf(c));
      slotTaken();
    }
  };
  const savePhotos = async (list: unknown) => {
    const arr = (Array.isArray(list) ? list : []).slice(0, 2) as string[];
    if (!arr.length) return null;
    if (!(await db.hasColumn("storage_cards", "photos"))) return null;
    const out: Row[] = [];
    for (let i = 0; i < arr.length; i++) {
      const im = decodeImage(arr[i]);
      const path = "master/" + nowMs + "-" + meId + "-" + i + "." + im.ext;
      await db.upload("storage-photos", path, im.bytes, im.type);
      out.push({ path, label: "Фото состояния " + (i + 1) });
    }
    return out;
  };
  const text = (v: unknown, max = 80) => s(v).trim().slice(0, max);

  try {
  switch (type) {
    /* Онбординг */
    case "onb.photo": {
      const im = decodeImage(p.image);
      const url = await db.upload("avatars", "employee-" + meId + "-" + nowMs + "." + im.ext, im.bytes, im.type);
      await db.update("employees", { id: meId }, { avatar_url: url });
      return {};
    }
    case "onb.telegram.test": {
      if (!ctx.testMode) fail("Подключи Telegram через бота");
      await db.update("employees", { id: meId }, { telegram_id: "test-" + meId });
      return {};
    }
    case "onb.finish": {
      if (!me.avatar) fail("Сначала загрузи фото");
      if (!me.telegram) fail("Сначала подключи Telegram");
      if (!p.video) fail("Сначала досмотри видео");
      const r = scoreTest(Array.isArray(p.answers) ? p.answers : []);
      if (!r.complete) fail("Ответь на все вопросы");
      await db.update("employees", { id: meId }, { onboarding_done: true, test_done: true, test_errors: r.errors, training_done_at: now });
      return { errors: r.errors };
    }

    /* Смена */
    case "shift.start": {
      need("shift.start");
      geo();
      if (!shift) {
        const [plan] = await loadSchedule(db, today, today, st);
        const brig = plan?.brigadierId != null ? emps.find((e) => e.id === plan.brigadierId) : undefined;
        const row = {
          work_date: today, brigadier_id: brig && brig.onboardingDone && !brig.disabled ? brig.id : null, status: "открыта",
          started_at: now, opened_by: meId, planned_start_time: plan?.start ?? st.open, planned_end_time: plan?.end ?? st.close,
        };
        const todayOpen = async () => (await db.select("brigade_shifts", { status: "открыта", work_date: today }, { order: "id.desc", limit: 1 })).map((r) => toShift(r, st))[0];
        try {
          shift = toShift(await db.insert("brigade_shifts", row), st);
        } catch (e) {
          if (!isUnique(e)) throw e;
          shift = (await todayOpen()) ?? null;
          if (!shift) {
            const old = (await db.select("brigade_shifts", { status: "открыта", work_date: { lt: today } })).map((r) => n(r.id));
            if (!old.length) throw e;
            for (const id of old) await db.update("brigade_shifts", { id, status: "открыта" }, { status: "закрыта", closed_at: null, closed_by: null });
            try {
              shift = toShift(await db.insert("brigade_shifts", row), st);
            } catch (e2) {
              shift = isUnique(e2) ? (await todayOpen()) ?? null : null;
              if (!shift) {
                for (const id of old) await db.update("brigade_shifts", { id, closed_at: null }, { status: "открыта" }).catch(() => {});
                throw e2;
              }
            }
          }
        }
      }
      if (await mine()) return {};
      await db.insert("personal_shifts", { employee_id: meId, brigade_shift_id: shift.id, work_date: today, started_at: now, opened_by_brigadier_no_geo: false });
      return {};
    }
    case "shift.pause": {
      need("shift.pause");
      const ps = (await mine()) ?? fail("Смена не начата");
      if (ps.pauses.some((x) => !x.end)) fail("Ты уже на паузе");
      let planned: number | null;
      try { planned = plannedMinutes(p.choice as PauseChoice); } catch (e) { return fail((e as Error).message); }
      await db.insert("pauses", { personal_shift_id: ps.id, started_at: now, planned_minutes: planned, reason: text(p.reason, 40) || null });
      return {};
    }
    case "shift.resume": {
      need("shift.pause");
      const ps = (await mine()) ?? fail("Смена не начата");
      const a = ps.pauses.find((x) => !x.end);
      if (!a) return {};
      geo();
      await db.update("pauses", { id: a.id }, { ended_at: now });
      return {};
    }
    case "shift.end": {
      need("shift.end");
      const ps = (await mine()) ?? fail("Смена не начата");
      const c = p.geo ? checkGeo(p.geo, st) : null;
      await endPersonal(ps, c && !c.ok && c.reason === "far" ? "Смена закончена вне радиуса сервиса" : undefined);
      return {};
    }
    case "brigade.open": {
      need("brigade.manage");
      const e = emp(p.employeeId);
      if (e.disabled) fail("Сотрудник отключён");
      const abs = await db.select("staff_absences", { staff_id: e.id, status: "approved" });
      if (abs.some((a) => a.start_date <= today && (!a.end_date || a.end_date >= today))) fail("Сотрудник отсутствует");
      const list = await loadPersonal(db, shift!.id);
      if (list.some((x) => x.employeeId === e.id && !x.end)) fail("Смена уже открыта");
      await db.insert("personal_shifts", { employee_id: e.id, brigade_shift_id: shift!.id, work_date: today, started_at: now, opened_by_brigadier_no_geo: true, hours_note: "Открыл бригадир " + me.name });
      return {};
    }
    case "brigade.close": {
      need("brigade.manage");
      const ps = (await loadPersonal(db, shift!.id)).find((x) => x.employeeId === n(p.employeeId) && !x.end) ?? fail("Смена не открыта");
      await endPersonal(ps, "Закрыл бригадир " + me.name);
      return {};
    }
    case "brigade.hours": {
      need("brigade.manage");
      const list = (await loadPersonal(db, shift!.id)).filter((x) => x.employeeId === n(p.employeeId));
      const last = list[list.length - 1] ?? fail("Сотрудник ещё не начинал смену");
      const h = r2(n(p.hours));
      if (h < 0 || h > 24) fail("Часы от 0 до 24");
      const others = list.slice(0, -1).reduce((a, x) => a + workedMinutes(x, nowMs) / 60, 0);
      await db.update("personal_shifts", { id: last.id }, { manual_hours: r2(Math.max(0, h - others)), hours_note: text(p.note, 200) || "Часы поправил бригадир " + me.name });
      return {};
    }
    case "brigade.request": {
      need("brigade.request");
      await requireOnShift();
      const [ex] = await db.select("brigade_requests", { brigade_shift_id: shift!.id, requester_id: meId, status: "ожидает" });
      if (ex) return { id: ex.id };
      const r = await db.insert("brigade_requests", { requester_id: meId, addressee_id: shift!.brigadierId, brigade_shift_id: shift!.id, status: "ожидает", requested_at: now });
      return { id: r.id, addressee: shift!.brigadierId };
    }
    case "brigade.answer": {
      const [rq] = await db.select("brigade_requests", { id: n(p.id) }, { limit: 1 });
      if (!rq || rq.status !== "ожидает") fail("Запрос уже обработан");
      const testApprove = ctx.testMode && n(rq.requester_id) === meId;
      if (!testApprove) need("brigade.manage");
      if (!shift || n(rq.brigade_shift_id) !== shift.id) fail("Смена уже закрыта");
      if (p.approve) {
        const e = emp(rq.requester_id);
        if (!e.onboardingDone || e.disabled) fail("Сотрудник не прошёл обучение");
        await db.update("brigade_shifts", { id: shift!.id }, { brigadier_id: e.id });
        await db.update("brigade_requests", { brigade_shift_id: shift!.id, status: "ожидает" }, { status: "отклонён" });
        await db.update("brigade_requests", { id: rq.id }, { status: "подтверждён" });
      } else await db.update("brigade_requests", { id: rq.id }, { status: "отклонён" });
      return {};
    }
    case "day.close":
    case "close_previous_day": {
      need("day.close");
      const left = await db.select("tire_cards", { slot_at: dayRange(workDay), status: "открыта" }, { cols: "id" });
      if (left.length) fail("Остались открытые машины: " + left.length);
      const cash = parseCash(p.cash), card = parseCash(p.card);
      if (cash == null || card == null) return fail("Введи наличные и безнал");
      const row = { cash_amount: cash, card_amount: card, entered_by: meId, entered_at: now, comment: text(p.comment, 500) || null };
      const [ex] = await db.select("shift_cash", { brigade_shift_id: shift!.id }, { limit: 1 });
      if (ex) await db.update("shift_cash", { id: ex.id }, row);
      else await db.insert("shift_cash", { brigade_shift_id: shift!.id, ...row });
      const prev = type === "close_previous_day";
      for (const ps of await loadPersonal(db, shift!.id)) {
        if (ps.end) continue;
        if (!prev) { await endPersonal(ps); continue; }
        // Прошлый день закрывают позже: часы считаем до планового конца той смены.
        const planned = Date.parse(at(workDay, shift!.plannedEnd));
        const endMs = Math.min(nowMs, Math.max(planned, Date.parse(ps.start)));
        await endPersonal(ps, "Смена закрыта вместе с прошлым днём", endMs);
      }
      await db.update("brigade_shifts", { id: shift!.id }, { status: "закрыта", closed_at: now, closed_by: meId });
      return { shiftId: shift!.id };
    }

    /* Карточки */
    case "card.create": {
      need("cards.edit");
      await requireOnShift();
      const { t, r } = cleanCar(p.carType, p.radius);
      const { prices, extras } = await catalog();
      const ex = cleanExtras(p.extras, extras);
      const base = basePrice(prices, t, r, now);
      const call = p.source === "звонок";
      let when = now;
      const count = slotsNeeded(ex, extras);
      const red = !call && !!p.slotAt;
      if (call) {
        if (!validPhone(s(p.phone))) fail("Введи телефон клиента");
        when = await checkSlot(s(p.day), s(p.time), count);
      } else if (red) {
        need("cards.pay");
        when = iso(p.slotAt);
        await checkRed(when, count);
      }
      let client: { id: number; name: string } | null = null;
      if (p.phone) {
        if (!validPhone(s(p.phone))) fail("Телефон введён не полностью");
        client = await ensureClient(s(p.phone), text(p.name));
      }
      let carId: number | null = null;
      if (client && p.carId) {
        const [car] = await db.select("client_cars", { id: n(p.carId), client_id: client.id }, { limit: 1 });
        carId = car ? n(car.id) : null;
      }
      const post = call || red ? await freePost(when, count, slotPost(when)) : 3;
      const row = await db.insert("tire_cards", {
        source: call ? "звонок" : "живая очередь", is_confirmed: true, created_at: now, slot_at: when, status: "открыта",
        client_id: client?.id ?? null, client_name: client?.name || null, client_phone: client ? dbPhone(s(p.phone)) : null,
        car_id: carId, car_type: t, car_radius: String(r), car_brand: text(p.brand) || null,
        base_amount: base, total_amount: cardTotal(base, ex), post_id: await postId(Math.round(post) || 1),
        created_by: meId, brigade_shift_id: dayOf(when) === today ? shift!.id : null,
      });
      for (const e of ex) await db.insert("tire_card_extras", { tire_card_id: row.id, extra_id: e.extraId, amount: e.amount });
      if (call || red) {
        await occupy(n(row.id), when, count);
        if (await raced(n(row.id), when, count)) {
          await freeLinked(n(row.id), red);
          await db.remove("tire_card_extras", { tire_card_id: row.id });
          await db.remove("tire_cards", { id: row.id });
          slotTaken();
        }
      }
      await log(n(row.id), "создание", call ? "Записал по звонку" : red ? RED_QUEUE : "Создал карточку из очереди");
      return { id: n(row.id) };
    }
    case "card.car": {
      need("cards.edit"); await requireOnShift();
      const c = await openCard();
      const { t, r } = cleanCar(p.carType, p.radius);
      const { prices } = await catalog();
      const base = t === c.carType && r === c.radius ? c.base : basePrice(prices, t, r, c.createdAt);
      const carId = p.carId && c.garage.some((g) => g.id === n(p.carId)) ? n(p.carId) : null;
      await db.update("tire_cards", { id: c.id }, { car_type: t, car_radius: String(r), car_brand: text(p.brand) || null, car_id: carId, base_amount: base, total_amount: cardTotal(base, c.extras, c.promo?.percent) });
      await log(c.id, "машина", "Изменил машину: " + t + " R" + r);
      return {};
    }
    case "card.extras": {
      need("cards.edit"); await requireOnShift();
      const c = await openCard();
      const { extras } = await catalog();
      const ex = cleanExtras(p.extras, extras, c.extras);
      await db.remove("tire_card_extras", { tire_card_id: c.id });
      for (const e of ex) await db.insert("tire_card_extras", { tire_card_id: c.id, extra_id: e.extraId, amount: e.amount });
      await db.update("tire_cards", { id: c.id }, { total_amount: cardTotal(c.base, ex, c.promo?.percent) });
      if (await holdsSlot(c)) await occupy(c.id, c.at, slotsNeeded(ex, extras));
      await log(c.id, "допы", "Изменил доп. услуги");
      return {};
    }
    case "card.post": {
      need("cards.edit"); await requireOnShift();
      const c = await openCard();
      await db.update("tire_cards", { id: c.id }, { post_id: await postId(n(p.post)) });
      await log(c.id, "пост", "Переставил на пост " + n(p.post));
      return {};
    }
    case "card.promo": {
      need("cards.edit"); await requireOnShift();
      const c = await openCard();
      if (c.promo) fail("Промокод уже применён");
      const pr = await checkPromo(db, p.code);
      await db.update("tire_cards", { id: c.id }, { promo_code_id: pr.id, total_amount: cardTotal(c.base, c.extras, pr.percent) });
      await log(c.id, "промокод", "Применил промокод " + pr.code);
      return {};
    }
    case "card.confirm": {
      need("cards.confirm"); await requireOnShift();
      const c = await openCard();
      await db.update("tire_cards", { id: c.id }, { is_confirmed: true });
      await log(c.id, "подтверждение", "Подтвердил запись");
      return {};
    }
    case "card.move": {
      need("cards.edit"); await requireOnShift();
      const c = await openCard();
      const { extras } = await catalog();
      const count = slotsNeeded(c.extras, extras);
      const when = await checkSlot(s(p.day), s(p.time), count, c.id);
      await relocate(c, when, count, { brigade_shift_id: dayOf(when) === today ? shift!.id : null });
      await log(c.id, "перенос", "Перенёс с " + hm(c.at) + " на " + s(p.day).slice(8) + "." + s(p.day).slice(5, 7) + " " + s(p.time));
      return {};
    }
    case "card.red": {
      need("cards.pay");
      const c = await openCard();
      const when = iso(p.slotAt);
      const count = await durationOf(c);
      await checkRed(when, count, c.id);
      await relocate(c, when, count, {});
      await log(c.id, "перенос", "Поставил на освободившееся время " + hm(when));
      return {};
    }
    case "card.cancel": {
      need("cards.cancel"); await requireOnShift();
      const c = await openCard();
      const reason = text(p.reason, 300);
      if (!reason) fail("Укажи причину отмены");
      await db.update("tire_cards", { id: c.id }, {
        status: "закрыта", close_result: "отмена", cancel_reason: reason, cancelled_by: meId, cancelled_at: now,
        closed_by: meId, closed_at: now, client_called: !!p.called, brigade_shift_id: shift!.id,
      });
      const late = !!p.called && c.source !== "живая очередь" && nowMs >= Date.parse(c.at) - st.lateCancel * 60_000;
      if (late) await noShow(c, "поздняя отмена");
      await release(c, late);
      await dropLinkedStorage(c);
      await log(c.id, "отмена", "Отменил: " + reason);
      return {};
    }
    case "card.noshow": {
      need("cards.noshow");
      await markNoShow(await openCard());
      return {};
    }
    case "card.pay": {
      need("cards.pay");
      await payCard(await openCard(), p.pay as Payment, p.storagePay as Payment | undefined);
      return {};
    }
    case "card.batch": {
      need("cards.pay");
      const items = (Array.isArray(p.items) ? p.items : []) as Row[];
      if (!items.length) fail("Отметь оплату");
      const list: [Card, Row][] = [];
      for (const it of items) {
        const c = await getCard(it.id, it.version);
        if (c.status !== "открыта") fail("Одна из машин уже закрыта", "conflict");
        if (list.some(([x]) => x.id === c.id)) fail("Машина отмечена дважды");
        if (!it.noshow) {
          const e = paymentError(it.pay, c.total); if (e) fail(e);
          if (it.storagePay && c.storageId) {
            const [sc] = await db.select("storage_cards", { id: c.storageId }, { limit: 1 });
            if (sc && sc.status === "запись на сдачу") {
              const amount = sc.payment_amount != null ? n(sc.payment_amount) : storagePrice(s(sc.tire_size), (await catalog()).extras);
              const e2 = paymentError(it.storagePay, amount); if (e2) fail("Хранение: " + e2);
            }
          }
        }
        list.push([c, it]);
      }
      for (const [c, it] of list) it.noshow ? await markNoShow(c) : await payCard(c, it.pay, it.storagePay ?? undefined);
      return {};
    }
    case "card.reopen": {
      need("cards.reopen");
      const c = await getCard(p.id, p.version);
      if (c.status !== "закрыта") fail("Карточка уже открыта");
      if (c.shiftId && c.shiftId !== shift!.id) fail("Карточка из закрытой смены");
      await db.update("tire_cards", { id: c.id }, { status: "открыта", close_result: null, payment_method: null, paid_cash: null, paid_terminal: null, closed_by: null, closed_at: null, cancel_reason: null, cancelled_by: null, cancelled_at: null });
      await db.remove("client_no_shows", { tire_card_id: c.id });
      let held = c.source !== "живая очередь";
      if (!held) {
        const h = await db.select("tire_card_history", { tire_card_id: c.id }, { cols: "summary" });
        held = h.some((x) => s(x.summary) === RED_QUEUE || /^(Поставил на освободившееся время|Перенёс с )/.test(s(x.summary)));
      }
      if (held) await occupy(c.id, c.at, await durationOf(c));
      await log(c.id, "открытие", "Открыл карточку снова");
      return {};
    }

    /* Хранение */
    case "storage.accept": {
      need("storage.accept"); await requireOnShift();
      const { extras } = await catalog();
      const pay = p.pay as Payment;
      let amount: number;
      if (p.id) {
        const [sc] = await db.select("storage_cards", { id: n(p.id) }, { limit: 1 });
        if (!sc || sc.status !== "запись на сдачу") fail("Карточка хранения уже изменена");
        const linked = await openLink(db, sc);
        if (linked) fail("Это хранение оплачивается вместе с машиной", "linked", { cardId: linked });
        amount = sc.payment_amount != null ? n(sc.payment_amount) : storagePrice(s(sc.tire_size), extras);
        const e = paymentError(pay, amount); if (e) fail(e);
        const photos = await savePhotos(p.photos);
        await db.update("storage_cards", { id: sc.id }, {
          status: "шины приняты", handover_marked: true, tires_marked: true, payment_marked: true, payment_method: STORAGE_PAY[pay.method],
          payment_amount: amount, paid_cash: pay.cash, paid_terminal: pay.card, payment_brigade_shift_id: shift!.id, accepted_by: meId,
          ...(photos ? { photos } : {}),
        });
        return { id: sc.id, photosSaved: !!photos };
      }
      const name = text(p.name), size = text(p.size, 30);
      if (!name) fail("Введи имя");
      if (!validPhone(s(p.phone))) fail("Введи телефон");
      if (!/R\d{2}/.test(size)) fail("Выбери размер");
      amount = storagePrice(size, extras);
      const e = paymentError(pay, amount); if (e) fail(e);
      const client = await ensureClient(s(p.phone), name);
      const photos = await savePhotos(p.photos);
      const row = await db.insert("storage_cards", {
        contact_name: name, contact_phone: dbPhone(s(p.phone)), client_id: client.id, tire_brand: text(p.brand) || null, tire_size: size,
        source: "мастер", status: "шины приняты", handover_marked: true, tires_marked: true, payment_marked: true,
        payment_method: STORAGE_PAY[pay.method], payment_amount: amount, paid_cash: pay.cash, paid_terminal: pay.card,
        payment_brigade_shift_id: shift!.id, created_at: now, created_by: meId, accepted_by: meId, ...(photos ? { photos } : {}),
      });
      return { id: row.id, photosSaved: !!photos };
    }
    case "storage.link": {
      need("storage.accept"); await requireOnShift();
      const c = await openCard();
      if (c.storageId) fail("Хранение уже добавлено");
      const name = text(p.name) || c.clientName, phone = s(p.phone) || c.clientPhone;
      if (!name || !validPhone(phone)) fail("Для хранения нужны имя и телефон");
      const { extras } = await catalog();
      const size = text(p.size, 30) || "R" + c.radius;
      const sc = await db.insert("storage_cards", {
        contact_name: name, contact_phone: dbPhone(phone), client_id: c.clientId, tire_brand: text(p.brand) || null, tire_size: size,
        source: "мультикарточка", status: "запись на сдачу", handover_marked: false, tires_marked: false, payment_marked: false,
        payment_amount: storagePrice(size, extras), created_at: now, created_by: meId, tire_card_id: c.id,
      });
      const rest = c.extras.filter((e) => !extras.some((x) => x.id === e.extraId && isStorageExtra(x)));
      if (rest.length !== c.extras.length) {
        await db.remove("tire_card_extras", { tire_card_id: c.id });
        for (const e of rest) await db.insert("tire_card_extras", { tire_card_id: c.id, extra_id: e.extraId, amount: e.amount });
      }
      await db.update("tire_cards", { id: c.id }, { storage_card_id: sc.id, total_amount: cardTotal(c.base, rest, c.promo?.percent) });
      if (rest.length !== c.extras.length && await holdsSlot(c)) await occupy(c.id, c.at, slotsNeeded(rest, extras));
      await log(c.id, "хранение", "Добавил хранение шин");
      return { id: sc.id };
    }
    case "storage.issue": {
      need("storage.issue");
      const [sc] = await db.select("storage_cards", { id: n(p.id) }, { limit: 1 });
      if (!sc || sc.status !== "шины приняты") fail("Эти шины уже выданы");
      await db.update("storage_cards", { id: sc.id }, { status: "закрыта", closed_by: meId, closed_at: now });
      return {};
    }
    case "storage.week": {
      need("storage.issue");
      const [sc] = await db.select("storage_cards", { id: n(p.id) }, { limit: 1 });
      if (!sc || sc.status !== "запись на сдачу") fail("Карточка уже изменена");
      if (p.found) await db.update("storage_cards", { id: sc.id }, { status: "шины приняты", handover_marked: true, tires_marked: true, accepted_by: meId });
      else {
        await deleteStorage(n(sc.id));
      }
      return {};
    }

    /* Профиль */
    case "absence.create": {
      need("profile");
      const t = s(p.type);
      if (!["vacation", "sick_leave", "day_off"].includes(t)) fail("Выбери причину");
      const a = s(p.start), b = s(p.end);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(a) || !/^\d{4}-\d{2}-\d{2}$/.test(b) || b < a) fail("Проверь даты");
      await db.insert("staff_absences", { staff_id: meId, type: t, start_date: a, end_date: b, note: text(p.note, 500) || null, status: "pending", source: "master_pwa", created_at: now, updated_at: now });
      return {};
    }
    case "post.broken": {
      need("cards.edit"); await requireOnShift();
      const from = n(p.from), to = n(p.to);
      if (!from || !to || from === to) fail("Выбери другой пост");
      const [fp] = await db.select("posts", { number: from }, { limit: 1 });
      const cards = fp ? await db.select("tire_cards", { slot_at: dayRange(today), status: "открыта", post_id: fp.id }, { cols: "id" }) : [];
      const target = await postId(to);
      for (const c of cards) {
        await db.update("tire_cards", { id: c.id }, { post_id: target });
        await log(n(c.id), "пост", "Пост " + from + " не работает, переставил на пост " + to);
      }
      await db.insert("technical_issues", { phone: me.phone, device: "master_pwa", event_at: now, issue_type: "Пост не работает", context: "Пост " + from + " не работает. Машины переставлены на пост " + to + " (" + cards.length + "). " + me.name });
      return { moved: cards.length };
    }
    case "support.send": {
      need("profile");
      const msg = text(p.text, 1000);
      if (!msg) fail("Напиши сообщение");
      await db.insert("technical_issues", { phone: me.phone, device: "master_pwa", event_at: now, issue_type: "Обращение мастера", context: me.name + ": " + msg });
      return {};
    }
  }
  return fail("Неизвестное действие");
  } finally {
    for (const id of claims.values()) await db.remove("tire_card_history", { id }).catch(() => {});
  }
}
