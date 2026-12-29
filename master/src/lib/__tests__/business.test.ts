import { afterEach, describe, expect, it, vi } from "vitest";
import { HEALTH_TIMEOUT, pingHealth } from "../health";
import { canOpenStep, chapterAt, nextStep, onboardingComplete, QUESTIONS, scoreTest, VIDEO_TOTAL } from "../onboarding";
import { cashSummary, makePayment, paymentError, readPayment, splitMixed } from "../payment";
import { can, canEditCard, isBrigadier } from "../permissions";
import { basePrice, cardTotal, extraAmount, money, parseDiscount, slotsNeeded, storagePrice } from "../pricing";
import { checkGeo, pauseMinutes, pauseState, plannedMinutes, workedMinutes } from "../shift";
import type { BrigadeShift, Card, Extra, PersonalShift, Price, StorageCard } from "../types";

const prices: Price[] = [
  { carType: "Легковая", radius: 16, amount: 70, validFrom: "2026-01-01T00:00:00Z" },
  { carType: "Легковая", radius: 16, amount: 78, validFrom: "2026-06-01T00:00:00Z" },
  { carType: "Кроссовер", radius: 18, amount: 105, validFrom: "2026-01-01T00:00:00Z" },
];
const wheel: Extra = { id: 1, name: "Ремонт прокола", price: 15, from: false, unit: "wheel", slots: 0 };
const fromX: Extra = { id: 2, name: "Правка дисков", price: 30, from: true, unit: "wheel", slots: 2 };
const setX: Extra = { id: 3, name: "Пакеты", price: 5, from: false, unit: "set", slots: 0 };

describe("цены, допы и промокод", () => {
  it("берёт цену, действовавшую на момент создания", () => {
    expect(basePrice(prices, "Легковая", 16)).toBe(78);
    expect(basePrice(prices, "Легковая", 16, "2026-03-01T00:00:00Z")).toBe(70);
    expect(basePrice(prices, "Микроавтобус", 22)).toBe(0);
  });
  it("считает допы по колёсам и цену «от»", () => {
    expect(extraAmount(wheel, 3)).toBe(45);
    expect(extraAmount(wheel, 9)).toBe(60);
    expect(extraAmount(setX, 4)).toBe(5);
    expect(extraAmount(fromX, 2, 80)).toBe(80);
    expect(extraAmount(fromX, 2, 10)).toBe(60);
  });
  it("складывает итог и применяет промокод ко всей карточке", () => {
    const ex = [{ extraId: 1, amount: 15 }, { extraId: 3, amount: 5 }];
    expect(cardTotal(80, ex)).toBe(100);
    expect(cardTotal(80, ex, parseDiscount("10%"))).toBe(90);
    expect(parseDiscount("150%")).toBe(0);
    expect(parseDiscount("12,5")).toBe(12.5);
  });
  it("считает слоты, хранение и формат денег", () => {
    expect(slotsNeeded([{ extraId: 2, amount: 30 }], [wheel, fromX])).toBe(2);
    expect(storagePrice("205/55 R16")).toBe(65);
    expect(money(1250)).toBe("1\u00a0250");
    expect(money(10.5)).toBe("10,50");
  });
});

describe("оплата и касса", () => {
  it("делит смешанную оплату и проверяет сумму", () => {
    expect(splitMixed(120, "card", 80)).toEqual({ card: 80, cash: 40 });
    expect(paymentError(makePayment("mixed", 120, 80, 40), 120)).toBeNull();
    expect(paymentError(makePayment("mixed", 120, 80, 30), 120)).toBe("Сумма не совпадает с итогом");
    expect(paymentError(makePayment("mixed", 120, 120, 0), 120)).toBe("Укажи обе суммы");
    expect(paymentError(makePayment("cash", 95), 95)).toBeNull();
    expect(readPayment("карта", null, null, 50)).toEqual({ method: "card", cash: 0, card: 50 });
  });
  it("собирает кассу из машин и хранения этой смены", () => {
    const cards = [
      { status: "закрыта", result: "оплата", pay: makePayment("cash", 100) },
      { status: "закрыта", result: "оплата", pay: makePayment("mixed", 100, 60, 40) },
      { status: "закрыта", result: "отмена", pay: null },
      { status: "открыта", result: null, pay: null },
    ] as unknown as Card[];
    const st = [
      { pay: makePayment("card", 80), paidShiftId: 7 },
      { pay: makePayment("cash", 60), paidShiftId: 6 },
    ] as unknown as StorageCard[];
    expect(cashSummary(cards, st, 7)).toEqual({ cars: 2, carsTotal: 200, storage: 1, storageTotal: 80, cash: 140, card: 140, total: 280 });
  });
});

describe("права ролей", () => {
  const shift = { id: 1, status: "открыта", brigadierId: 1 } as BrigadeShift;
  const brig = { id: 1, onboardingDone: true, disabled: false };
  const master = { id: 2, onboardingDone: true, disabled: false };
  const newbie = { id: 3, onboardingDone: false, disabled: false };
  it("новичок может только вести свою смену", () => {
    expect(can(newbie, shift, "shift.start")).toBe(true);
    expect(can(newbie, shift, "shift.pause")).toBe(true);
    expect(can(newbie, shift, "cards.view")).toBe(false);
    expect(can(newbie, shift, "storage.accept")).toBe(false);
    expect(can(newbie, shift, "brigade.request")).toBe(false);
  });
  it("мастер правит карточки, но не принимает оплату", () => {
    expect(can(master, shift, "cards.edit")).toBe(true);
    expect(can(master, shift, "cards.cancel")).toBe(true);
    expect(can(master, shift, "storage.accept")).toBe(true);
    expect(can(master, shift, "brigade.request")).toBe(true);
    for (const a of ["cards.pay", "cards.noshow", "cards.reopen", "storage.issue", "day.close"] as const) expect(can(master, shift, a)).toBe(false);
  });
  it("бригадир принимает оплату и закрывает день", () => {
    expect(isBrigadier(brig, shift)).toBe(true);
    expect(can(brig, shift, "cards.pay")).toBe(true);
    expect(can(brig, shift, "storage.issue")).toBe(true);
    expect(can(brig, shift, "day.close")).toBe(true);
    expect(can(brig, shift, "brigade.request")).toBe(false);
    expect(can({ ...brig, disabled: true }, shift, "shift.start")).toBe(false);
    expect(can(brig, { ...shift, status: "закрыта" }, "cards.pay")).toBe(false);
  });
  it("чужие дни только для просмотра", () => {
    expect(canEditCard({ status: "открыта" }, "2026-12-29", "2026-12-29")).toBe(true);
    expect(canEditCard({ status: "открыта" }, "2026-12-30", "2026-12-29")).toBe(false);
  });
});

describe("смена и пауза", () => {
  const start = "2026-12-29T09:00:00Z";
  const t0 = Date.parse(start);
  it("пауза по факту идёт без таймера", () => {
    expect(plannedMinutes({ kind: "fact" })).toBeNull();
    const st = pauseState({ start, planned: null }, t0 + 90_000);
    expect(st).toEqual({ fact: true, elapsed: 90_000, left: 0, over: false });
  });
  it("своё время проверяется по границам", () => {
    expect(plannedMinutes({ kind: "custom", minutes: 25 })).toBe(25);
    expect(() => plannedMinutes({ kind: "custom", minutes: 3 })).toThrow();
    expect(() => plannedMinutes({ kind: "custom", minutes: 300 })).toThrow();
    expect(pauseState({ start, planned: 25 }, t0 + 10 * 60_000).left).toBe(15 * 60_000);
    expect(pauseState({ start, planned: 25 }, t0 + 26 * 60_000).over).toBe(true);
  });
  it("пауза не входит в рабочие часы", () => {
    const pauses = [{ id: 1, start: "2026-12-29T10:00:00Z", end: "2026-12-29T10:30:00Z", planned: null, reason: "" }];
    const ps = { start, end: null, hours: null, manualHours: null, pauses } as unknown as PersonalShift;
    expect(pauseMinutes(pauses, t0)).toBe(30);
    expect(workedMinutes(ps, t0 + 120 * 60_000)).toBe(90);
  });
  it("геолокация в радиусе 1 км", () => {
    const svc = { lat: 53.6878, lng: 27.1513 };
    expect(checkGeo({ lat: 53.69, lng: 27.152 }, svc).ok).toBe(true);
    expect(checkGeo({ lat: 53.72, lng: 27.15 }, svc)).toMatchObject({ ok: false, reason: "far" });
    expect(checkGeo(null, svc)).toMatchObject({ ok: false, reason: "missing" });
  });
});

describe("онбординг", () => {
  it("шаги идут строго по порядку", () => {
    const p = { photo: true, telegram: false, video: false, test: false };
    expect(nextStep(p)).toBe("telegram");
    expect(canOpenStep(p, "telegram")).toBe(true);
    expect(canOpenStep(p, "test")).toBe(false);
    expect(onboardingComplete(p)).toBe(false);
    expect(onboardingComplete({ photo: true, telegram: true, video: true, test: true })).toBe(true);
  });
  it("считает ошибки теста", () => {
    const right = QUESTIONS.map((q) => q.right);
    expect(scoreTest(right)).toEqual({ errors: 0, wrong: [], complete: true });
    const bad = [...right];
    bad[0] = (bad[0] + 1) % QUESTIONS[0].options.length;
    expect(scoreTest(bad).wrong).toEqual([0]);
    expect(scoreTest([1]).complete).toBe(false);
  });
  it("определяет главу видео", () => {
    expect(chapterAt(0)).toBe(0);
    expect(chapterAt(VIDEO_TOTAL)).toBe(4);
  });
});

describe("проверка связи", () => {
  afterEach(() => vi.useRealTimers());
  const res = (body: unknown, ok = true) => (async () => ({ ok, json: async () => body })) as unknown as typeof fetch;
  it("успешный ответ /api/health", async () => {
    const f = vi.fn(res({ ok: true }));
    expect(await pingHealth(f)).toBe(true);
    expect(f.mock.calls[0][0]).toBe("/api/health");
  });
  it("ошибка сервера или сети означает нет связи", async () => {
    expect(await pingHealth(res({}, false))).toBe(false);
    expect(await pingHealth((async () => { throw new Error("x"); }) as unknown as typeof fetch)).toBe(false);
  });
  it("обрывает запрос через 3 секунды", async () => {
    vi.useFakeTimers();
    expect(HEALTH_TIMEOUT).toBe(3000);
    let signal: AbortSignal | undefined;
    const hang = ((_u: string, init: RequestInit) => { signal = init.signal!; return new Promise(() => {}); }) as unknown as typeof fetch;
    let out: boolean | undefined;
    pingHealth(hang).then((v) => { out = v; });
    await vi.advanceTimersByTimeAsync(2999);
    expect(out).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(out).toBe(false);
    expect(signal?.aborted).toBe(true);
  });
});
