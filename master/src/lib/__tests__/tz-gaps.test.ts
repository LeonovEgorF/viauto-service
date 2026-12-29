import { beforeEach, describe, expect, it } from "vitest";
import { errorResponse } from "../api";
import { approveLoginRequest, consumeLoginRequest, createLoginRequest, getLoginRequest, hashToken, LOGIN_TTL, loginStore } from "../login-requests";
import { act, freeSlots, loadSnapshot, mockDb, resetMock } from "../master-data";
import { DEMO_IDS } from "../mock";
import { buildReview, loadReview, QUESTIONS, reviewKey, saveReview } from "../onboarding";
import { batchTotals, cashReady, cashSummary, linkedStorage, makePayment, parseCash, storagePayFor } from "../payment";
import { fits, lostMoveRace, lostRace, occupancy, pickPost } from "../slots";
import { DbError, type Db } from "../supabase";
import { addDays, at, dayOf } from "../time";

const ctx = (meId: number, db: Db = mockDb()) => ({ db, meId, testMode: true });
const today = () => dayOf(Date.now());
const card = async (id: number) => (await loadSnapshot(mockDb(), DEMO_IDS.brigadier)).cards.find((c) => c.id === id)!;
const links = async (id: number) => {
  const db = mockDb();
  const l = await db.select("tire_card_slots", { tire_card_id: id });
  return (await db.select("slots", { id: { in: l.map((x) => x.slot_id) } })).sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)));
};

beforeEach(() => resetMock());

describe("незакрытый прошлый день", () => {
  async function yesterday() {
    const db = mockDb();
    const y = addDays(today(), -1);
    const sh = await db.insert("brigade_shifts", { work_date: y, brigadier_id: 1, status: "открыта", started_at: at(y, "09:00"), closed_at: null, closed_by: null, planned_start_time: "09:00", planned_end_time: "21:00" });
    const ps = await db.insert("personal_shifts", { employee_id: 1, brigade_shift_id: sh.id, work_date: y, started_at: at(y, "09:00"), ended_at: null });
    const [src] = await db.select("tire_cards", { id: 1 });
    const { id: _id, ...rest } = src;
    const c = await db.insert("tire_cards", { ...rest, slot_at: at(y, "12:00"), brigade_shift_id: sh.id });
    return { db, y, sh, ps, c };
  }

  it("бригадир закрывает вчерашние машины и кассу, не трогая сегодняшний день", async () => {
    const { db, sh, ps, c } = await yesterday();
    const b = ctx(DEMO_IDS.brigadier);
    const snap = await loadSnapshot(db, b.meId);
    expect(snap.previous?.shift.id).toBe(sh.id);
    expect((await loadSnapshot(db, DEMO_IDS.master)).previous).toBeNull();
    await expect(act(b, "close_previous_day", { shiftId: sh.id, cash: 0, card: 0 })).rejects.toThrow(/открытые машины/);
    await expect(act(ctx(DEMO_IDS.master), "close_previous_day", { shiftId: sh.id, cash: 0, card: 0 })).rejects.toMatchObject({ code: "forbidden" });
    const pc = snap.previous!.cards.find((x) => x.id === c.id)!;
    await act(b, "card.batch", { prevShiftId: sh.id, items: [{ id: pc.id, version: pc.version, pay: makePayment("cash", pc.total) }] });
    const after = await loadSnapshot(db, b.meId);
    expect(cashSummary(after.previous!.cards, after.previous!.storage, sh.id).cash).toBe(pc.total);
    await act(b, "close_previous_day", { shiftId: sh.id, cash: pc.total, card: 0 });
    const [row] = await db.select("brigade_shifts", { id: sh.id });
    expect(row.status).toBe("закрыта");
    expect(row.closed_by).toBe(1);
    const [p] = await db.select("personal_shifts", { id: ps.id });
    expect(p.hours).toBe(12);
    const end = await loadSnapshot(db, b.meId);
    expect(end.previous).toBeNull();
    expect(end.shift?.id).toBe(1);
  });

  it("новый день открывается при индексе на одну открытую смену, а прошлый остаётся доступен", async () => {
    const { db, sh, c } = await yesterday();
    await db.update("brigade_shifts", { id: 1 }, { status: "закрыта", closed_at: new Date().toISOString(), closed_by: 1 });
    await db.update("tire_cards", { id: c.id }, { status: "закрыта", close_result: "отмена" });
    const strict: Db = { ...db, async insert(table, row) {
      if (table === "brigade_shifts" && (await db.select(table, { status: "открыта" })).length) throw new DbError(409, "23505");
      return db.insert(table, row);
    } };
    await act(ctx(DEMO_IDS.brigadier, strict), "shift.start", { testGeo: true });
    const snap = await loadSnapshot(strict, DEMO_IDS.brigadier);
    expect(snap.shift?.date).toBe(today());
    expect(snap.previous?.shift.id).toBe(sh.id);
    await act(ctx(DEMO_IDS.brigadier, strict), "close_previous_day", { shiftId: sh.id, cash: 0, card: 0 });
    expect((await loadSnapshot(strict, DEMO_IDS.brigadier)).stale).toBeNull();
  });
});

describe("конфликт версий", () => {
  it("устаревшая версия даёт 409 и не затирает чужую правку", async () => {
    const b = ctx(DEMO_IDS.brigadier);
    const c = await card(1);
    await act(b, "card.post", { id: 1, version: c.version, post: 3 });
    const err = await act(b, "card.post", { id: 1, version: c.version, post: 1 }).catch((e) => e);
    expect(err).toMatchObject({ code: "conflict", message: "Карточку уже изменили" });
    expect(errorResponse(err).status).toBe(409);
    expect((await card(1)).post).toBe(3);
    await expect(act(b, "card.post", { id: 1, post: 1 })).rejects.toMatchObject({ code: "conflict" });
  });

  it("из двух одновременных правок проходит одна, а неудачная не оставляет следа", async () => {
    const b = ctx(DEMO_IDS.brigadier);
    const c = await card(1);
    const res = await Promise.allSettled([
      act(b, "card.post", { id: 1, version: c.version, post: 3 }),
      act(b, "card.post", { id: 1, version: c.version, post: 1 }),
    ]);
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const v = (await card(1)).version;
    await expect(act(b, "card.cancel", { id: 1, version: v, reason: "" })).rejects.toThrow(/причину/);
    expect((await card(1)).version).toBe(v);
  });
});

describe("слоты", () => {
  const long = [{ extraId: 2, amount: 30 }];
  const book = (day: string, time: string, extras: unknown[] = long) =>
    act(ctx(DEMO_IDS.brigadier), "card.create", { source: "звонок", phone: "291112233", name: "Тест", carType: "Легковая", radius: 16, extras, day, time });

  it("длинная запись занимает несколько слотов на свободном посту", async () => {
    const day = addDays(today(), 2);
    const a = await book(day, "10:00");
    const b = await book(day, "10:00");
    const sa = await links(a.id);
    expect(sa.map((x) => x.starts_at)).toEqual([at(day, "10:00"), at(day, "10:30")]);
    const rows = await mockDb().select("tire_cards", { id: { in: [a.id, b.id] } });
    expect(new Set(rows.map((r) => r.post_id)).size).toBe(2);
    expect(await freeSlots(mockDb(), day)).not.toContain("10:30");
    await expect(book(day, "10:30", [])).rejects.toMatchObject({ code: "slot" });
  });

  it("допы, перенос, отмена и повторное открытие обновляют занятые слоты", async () => {
    const b = ctx(DEMO_IDS.brigadier);
    const db = mockDb();
    // Освобождаем день, чтобы проверять только одну машину.
    await db.update("tire_cards", { status: "открыта" }, { status: "закрыта", close_result: "оплата" });
    const { id } = await act(b, "card.create", { carType: "Легковая", radius: 16, extras: [] });
    expect(await links(id)).toHaveLength(0);
    const when = at(today(), "15:00");
    await act(b, "card.red", { id, version: (await card(id)).version, slotAt: when });
    expect(await links(id)).toHaveLength(1);
    await act(b, "card.extras", { id, version: (await card(id)).version, extras: long });
    expect((await links(id)).map((x) => x.starts_at)).toEqual([when, at(today(), "15:30")]);
    await act(b, "card.cancel", { id, version: (await card(id)).version, reason: "Передумал" });
    expect(await links(id)).toHaveLength(0);
    const freed = await db.select("slots", { starts_at: { in: [when, at(today(), "15:30")] } });
    expect(freed.every((x) => !x.is_busy)).toBe(true);
    await act(b, "card.reopen", { id, version: (await card(id)).version });
    expect(await links(id)).toHaveLength(2);
    const day = addDays(today(), 3);
    await act(b, "card.move", { id, version: (await card(id)).version, day, time: "11:00" });
    expect((await links(id)).map((x) => x.starts_at)).toEqual([at(day, "11:00"), at(day, "11:30")]);
    const old = await db.select("slots", { starts_at: when });
    expect(old[0].is_busy).toBe(false);
  });

  it("машина из очереди на красный слот занимает его", async () => {
    const when = at(today(), "08:00");
    const { id } = await act(ctx(DEMO_IDS.brigadier), "card.create", { carType: "Легковая", radius: 16, extras: long, slotAt: when });
    expect(await links(id)).toHaveLength(2);
  });

  it("слот остаётся занятым, пока на нём стоит вторая машина", async () => {
    const db = mockDb();
    const b = ctx(DEMO_IDS.brigadier);
    await db.update("tire_cards", { status: "открыта" }, { status: "закрыта", close_result: "оплата" });
    const when = at(today(), "16:00");
    const x = await act(b, "card.create", { carType: "Легковая", radius: 16, slotAt: when });
    const y = await act(b, "card.create", { carType: "Легковая", radius: 16, slotAt: when });
    await act(b, "card.cancel", { id: x.id, version: (await card(x.id)).version, reason: "Нет" });
    expect((await db.select("slots", { starts_at: when }))[0].is_busy).toBe(true);
    await act(b, "card.cancel", { id: y.id, version: (await card(y.id)).version, reason: "Нет" });
    expect((await db.select("slots", { starts_at: when }))[0].is_busy).toBe(false);
  });

  it("гонка и выбор поста", () => {
    const list = [{ id: 1, start: 600, count: 2 }, { id: 2, start: 630, count: 1 }, { id: 3, start: 630, count: 1 }];
    expect(fits(occupancy(list, 30), 630, 1, 30, 2)).toBe(false);
    expect(lostRace(list, list[1], 30, 2)).toBe(false);
    expect(lostRace(list, list[2], 30, 2)).toBe(true);
    expect(lostMoveRace(list, list[1], 30, 2)).toBe(true);
    expect(pickPost(list.slice(0, 1), new Map([[1, 1]]), 630, 1, 30, 1)).toBe(2);
  });

  it("одновременные записи не превышают лимит", async () => {
    const day = addDays(today(), 4);
    const res = await Promise.allSettled([book(day, "12:00", []), book(day, "12:00", []), book(day, "12:00", [])]);
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    const rows = await mockDb().select("tire_cards", { slot_at: at(day, "12:00") });
    expect(rows).toHaveLength(2);
  });
});

describe("касса", () => {
  it("пустые поля не считаются нулём, а 0 разрешён", async () => {
    expect(parseCash("")).toBeNull();
    expect(parseCash("  ")).toBeNull();
    expect(parseCash("0")).toBe(0);
    expect(parseCash("12,5")).toBe(12.5);
    expect(cashReady("", "0")).toBe(false);
    expect(cashReady("0", "0")).toBe(true);
    const db = mockDb();
    await db.update("tire_cards", { status: "открыта" }, { status: "закрыта", close_result: "отмена" });
    const b = ctx(DEMO_IDS.brigadier);
    await expect(act(b, "day.close", { cash: "", card: 0 })).rejects.toThrow(/наличные и безнал/);
    await expect(act(b, "day.close", { card: 0 })).rejects.toThrow(/наличные и безнал/);
    await act(b, "day.close", { cash: 0, card: 0 });
    expect((await db.select("shift_cash", { brigade_shift_id: 1 }))[0].cash_amount).toBe(0);
  });
});

describe("связанное хранение в пачке", () => {
  it("учитывается в итоге и оплачивается выбранным способом", async () => {
    const b = ctx(DEMO_IDS.brigadier);
    const snap = await loadSnapshot(b.db, b.meId);
    const c = snap.cards.find((x) => x.id === 5)!;
    const st = linkedStorage(c, snap.storage)!;
    expect(st.withCard).toBe(5);
    const pay = makePayment("mixed", c.total, 50, c.total - 50);
    const mark = { pay, storagePay: storagePayFor(pay, st.amount, "card") };
    expect(batchTotals([c], snap.storage, { 5: mark })).toEqual({ count: 1, cars: c.total, storage: st.amount, total: c.total + st.amount });
    expect(batchTotals([c], snap.storage, { 5: { noshow: true } }).total).toBe(0);
    await expect(act(b, "storage.accept", { id: st.id, pay: makePayment("cash", st.amount) })).rejects.toMatchObject({ code: "linked" });
    await act(b, "card.batch", { items: [{ id: 5, version: c.version, ...mark }] });
    const after = (await loadSnapshot(b.db, b.meId)).storage.find((x) => x.id === st.id)!;
    expect(after.status).toBe("шины приняты");
    expect(after.pay).toEqual({ method: "card", cash: 0, card: st.amount });
    expect(after.paidShiftId).toBe(1);
  });
});

describe("вход через Telegram и разбор теста", () => {
  it("запрос входа хранится по хэшу и гасится один раз", async () => {
    const db = mockDb();
    const token = await createLoginRequest(db, 2);
    expect(Buffer.byteLength("login:" + token)).toBeLessThanOrEqual(64);
    const [row] = await loginStore(db).select("master_login_requests", { token_hash: hashToken(token) });
    expect(row.status).toBe("pending");
    expect(await consumeLoginRequest(db, token)).toBe(false);
    expect(await approveLoginRequest(db, token, 3)).toBe(false);
    expect(await approveLoginRequest(db, token, 2)).toBe(true);
    expect(await consumeLoginRequest(db, token)).toBe(true);
    expect(await consumeLoginRequest(db, token)).toBe(false);
    expect((await getLoginRequest(db, token))?.status).toBe("used");
    const old = await createLoginRequest(db, 2, Date.now() - LOGIN_TTL - 1);
    expect(await getLoginRequest(db, old)).toBeNull();
  });

  it("разбор ошибок теста сохраняется", () => {
    const m = new Map<string, string>();
    const kv = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    const answers = QUESTIONS.map((q) => q.right);
    answers[0] = 0;
    saveReview(kv, reviewKey("mock", 4), buildReview(answers));
    const r = loadReview(kv, reviewKey("mock", 4))!;
    expect(r.mistakes).toHaveLength(1);
    expect(r.mistakes[0].right).toBe(QUESTIONS[0].options[QUESTIONS[0].right]);
  });
});
