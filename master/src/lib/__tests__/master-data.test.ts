import { beforeEach, describe, expect, it } from "vitest";
import { act, loadSnapshot, mockDb, resetMock } from "../master-data";
import { DEMO_IDS } from "../mock";
import { cashSummary, makePayment } from "../payment";
import { storagePrice } from "../pricing";

const ctx = (meId: number) => ({ db: mockDb(), meId, testMode: true });

describe("действия на тестовой базе", () => {
  beforeEach(() => resetMock());
  it("мастер начинает смену, создаёт машину и не может принять оплату", async () => {
    const m = ctx(DEMO_IDS.master);
    await expect(act(m, "shift.start", {})).rejects.toMatchObject({ code: "geo" });
    await act(m, "shift.start", { testGeo: true });
    const { id } = await act(m, "card.create", { carType: "Легковая", radius: 16, extras: [{ extraId: 1, amount: 30 }] });
    const snap = await loadSnapshot(m.db, m.meId);
    const c = snap.cards.find((x) => x.id === id)!;
    expect(c.total).toBe(108);
    await expect(act(m, "card.pay", { id, pay: makePayment("cash", 108) })).rejects.toMatchObject({ code: "forbidden" });
    await act(ctx(DEMO_IDS.brigadier), "card.pay", { id, version: c.version, pay: makePayment("mixed", 108, 50, 58) });
    const after = (await loadSnapshot(m.db, m.meId)).cards.find((x) => x.id === id)!;
    expect(after.pay).toEqual({ method: "mixed", cash: 58, card: 50 });
  });
  it("пауза по факту сохраняется без плана", async () => {
    const m = ctx(DEMO_IDS.master);
    await act(m, "shift.start", { testGeo: true });
    await act(m, "shift.pause", { choice: { kind: "fact" }, reason: "Обед" });
    const ps = (await loadSnapshot(m.db, m.meId)).personal.find((p) => p.employeeId === m.meId)!;
    expect(ps.pauses[0].planned).toBeNull();
    await act(m, "shift.resume", { testGeo: true });
    await act(m, "shift.pause", { choice: { kind: "custom", minutes: 25 } });
    const ps2 = (await loadSnapshot(m.db, m.meId)).personal.find((p) => p.employeeId === m.meId)!;
    expect(ps2.pauses.find((p) => !p.end)?.planned).toBe(25);
  });
  it("день нельзя закрыть с открытыми машинами", async () => {
    await expect(act(ctx(DEMO_IDS.brigadier), "day.close", { cash: 0, card: 0 })).rejects.toThrow(/открытые машины/);
  });
  it("хранение принимает мастер, выдаёт бригадир", async () => {
    const m = ctx(DEMO_IDS.master);
    await act(m, "shift.start", { testGeo: true });
    const snap = await loadSnapshot(m.db, m.meId);
    const x = snap.storage.find((s) => s.id === 1)!;
    await act(m, "storage.accept", { id: 1, pay: makePayment("cash", x.amount) });
    await expect(act(m, "storage.issue", { id: 1 })).rejects.toMatchObject({ code: "forbidden" });
    await act(ctx(DEMO_IDS.brigadier), "storage.issue", { id: 1 });
  });
  it("оплата хранения остаётся в кассе смены, если комплект приняли и выдали в ту же смену", async () => {
    const b = ctx(DEMO_IDS.brigadier);
    await act(b, "shift.start", { testGeo: true });
    const before = await loadSnapshot(b.db, b.meId);
    const shiftId = before.shift!.id;
    const base = cashSummary(before.cards, before.storage, shiftId);
    const price = storagePrice("205/55 R16", before.extras);
    const { id } = await act(b, "storage.accept", { phone: "291112233", name: "Тест Касса", brand: "Nokian", size: "205/55 R16", photos: [], pay: makePayment("cash", price) });
    const accepted = await loadSnapshot(b.db, b.meId);
    expect(cashSummary(accepted.cards, accepted.storage, shiftId).storageTotal).toBe(base.storageTotal + price);
    await act(b, "storage.issue", { id });
    const issued = await loadSnapshot(b.db, b.meId);
    const x = issued.storage.find((s) => s.id === id)!;
    expect(x.status).toBe("закрыта");
    expect(x.paidShiftId).toBe(shiftId);
    const sum = cashSummary(issued.cards, issued.storage, shiftId);
    expect(sum.storage).toBe(base.storage + 1);
    expect(sum.storageTotal).toBe(base.storageTotal + price);
    expect(sum.cash).toBe(base.cash + price);
    // В списке хранения выданный комплект не показывается.
    expect(issued.storage.filter((s) => s.status === "шины приняты").some((s) => s.id === id)).toBe(false);
  });
});
