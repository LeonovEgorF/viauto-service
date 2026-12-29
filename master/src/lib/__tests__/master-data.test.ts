import { beforeEach, describe, expect, it } from "vitest";
import { act, loadSnapshot, mockDb, resetMock } from "../master-data";
import { DEMO_IDS } from "../mock";
import { makePayment } from "../payment";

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
});
