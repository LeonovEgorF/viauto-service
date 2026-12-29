import { r2 } from "./pricing";
import type { Card, Payment, PayMethod, StorageCard } from "./types";

export function makePayment(method: PayMethod, total: number, card = 0, cash = 0): Payment {
  const t = r2(total);
  if (method === "cash") return { method, cash: t, card: 0 };
  if (method === "card") return { method, cash: 0, card: t };
  return { method, cash: r2(cash), card: r2(card) };
}

export function paymentError(p: Payment, total: number): string | null {
  if (!p || !["cash", "card", "mixed"].includes(p.method)) return "Выбери способ оплаты";
  if (![p.cash, p.card].every((v) => Number.isFinite(v) && v >= 0)) return "Сумма не может быть меньше нуля";
  if (p.method === "cash" && p.card !== 0) return "Наличные не делятся с картой";
  if (p.method === "card" && p.cash !== 0) return "Карта не делится с наличными";
  if (p.method === "mixed" && (p.cash <= 0 || p.card <= 0)) return "Укажи обе суммы";
  if (Math.round((p.cash + p.card) * 100) !== Math.round(total * 100)) return "Сумма не совпадает с итогом";
  return null;
}

export function splitMixed(total: number, field: "card" | "cash", value: number) {
  const v = r2(Math.max(0, Math.min(total, value || 0)));
  const rest = r2(total - v);
  return field === "card" ? { card: v, cash: rest } : { cash: v, card: rest };
}

export const CARD_PAY: Record<PayMethod, string> = { cash: "нал", card: "карта", mixed: "смешанная" };
export const STORAGE_PAY: Record<PayMethod, string> = { cash: "нал", card: "безнал", mixed: "смешанная" };

export function readPayment(method: string | null, cash: unknown, card: unknown, total: number): Payment | null {
  if (!method) return null;
  const m: PayMethod = method === "нал" ? "cash" : method === "смешанная" ? "mixed" : "card";
  const c = Number(cash ?? 0), k = Number(card ?? 0);
  if (m !== "mixed" && !c && !k) return makePayment(m, total);
  return { method: m, cash: c, card: k };
}

/** Сумма кассы, введённая вручную. Пустое поле не считается нулём. */
export function parseCash(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? r2(v) : null;
  if (typeof v !== "string") return null;
  const t = v.trim().replace(",", ".");
  if (!/^\d+(\.\d{0,2})?$/.test(t)) return null;
  return r2(Number(t));
}
export const cashReady = (cash: unknown, card: unknown) => parseCash(cash) != null && parseCash(card) != null;

/** Хранение, которое оплачивается вместе с машиной. */
export function linkedStorage(c: Pick<Card, "storageId">, storage: StorageCard[]): StorageCard | null {
  if (!c.storageId) return null;
  return storage.find((s) => s.id === c.storageId && s.status === "запись на сдачу") ?? null;
}
export function storagePayFor(pay: Payment, amount: number, mixedMethod: "cash" | "card" = "cash"): Payment {
  return makePayment(pay.method === "mixed" ? mixedMethod : pay.method, amount);
}
export type BatchMark = { pay: Payment; storagePay?: Payment } | { noshow: true };
export function batchTotals(cards: Card[], storage: StorageCard[], marks: Record<number, BatchMark>) {
  let cars = 0, st = 0, count = 0;
  for (const c of cards) {
    const m = marks[c.id];
    if (!m) continue;
    count++;
    if (!("pay" in m)) continue;
    cars += c.total;
    st += linkedStorage(c, storage)?.amount ?? 0;
  }
  return { count, cars: r2(cars), storage: r2(st), total: r2(cars + st) };
}

export function cashSummary(cards: Card[], storage: StorageCard[], shiftId: number | null) {
  const paid = cards.filter((c) => c.status === "закрыта" && c.result === "оплата" && c.pay);
  const st = storage.filter((s) => s.pay && shiftId != null && s.paidShiftId === shiftId);
  const all = [...paid.map((c) => c.pay!), ...st.map((s) => s.pay!)];
  const sum = (a: Payment[], k: "cash" | "card") => r2(a.reduce((s, p) => s + p[k], 0));
  const carsTotal = r2(paid.reduce((s, c) => s + c.pay!.cash + c.pay!.card, 0));
  const storageTotal = r2(st.reduce((s, c) => s + c.pay!.cash + c.pay!.card, 0));
  return { cars: paid.length, carsTotal, storage: st.length, storageTotal, cash: sum(all, "cash"), card: sum(all, "card"), total: r2(carsTotal + storageTotal) };
}
