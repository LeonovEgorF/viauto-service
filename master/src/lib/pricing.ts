import type { CardExtra, CarType, Extra, Price } from "./types";

export const r2 = (n: number) => Math.round(n * 100) / 100;
export function money(n: number): string {
  const v = r2(n);
  const [i, f] = v.toFixed(2).split(".");
  const int = i.replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  return f === "00" ? int : int + "," + f;
}

/** Цена шиномонтажа, действовавшая в момент when. */
export function basePrice(prices: Price[], carType: CarType, radius: number, when?: string): number {
  const list = prices.filter((p) => p.carType === carType && p.radius === radius)
    .sort((a, b) => Date.parse(b.validFrom) - Date.parse(a.validFrom));
  if (!list.length) return 0;
  const t = when ? Date.parse(when) : Infinity;
  return (list.find((p) => Date.parse(p.validFrom) <= t) ?? list[list.length - 1]).amount;
}

export function extraAmount(extra: Extra, wheels = 1, finalPrice?: number): number {
  const qty = extra.unit === "wheel" ? Math.max(1, Math.min(4, Math.round(wheels))) : 1;
  const min = r2(extra.price * qty);
  if (extra.from && finalPrice != null && Number.isFinite(finalPrice)) return r2(Math.max(min, finalPrice));
  return min;
}

export function parseDiscount(raw: string): number {
  const m = String(raw ?? "").replace(",", ".").match(/\d+(?:\.\d+)?/);
  const n = m ? Number(m[0]) : 0;
  return n > 0 && n <= 100 ? n : 0;
}

export function cardTotal(base: number, extras: CardExtra[], percent = 0): number {
  const sum = base + extras.reduce((s, e) => s + e.amount, 0);
  return r2(sum * (1 - Math.max(0, Math.min(100, percent)) / 100));
}

export function slotsNeeded(extras: CardExtra[], catalog: Extra[]): number {
  let n = 1;
  for (const e of extras) {
    const x = catalog.find((c) => c.id === e.extraId);
    if (x && x.slots > 1) n = Math.max(n, x.slots);
  }
  return n;
}

export const isStorageExtra = (e: Extra) => /хранени/i.test(e.name);

const STORAGE: Record<number, number> = { 13: 60, 14: 60, 15: 60, 16: 65, 17: 65, 18: 70, 19: 80, 20: 80, 21: 90, 22: 90 };
export function storageRadius(size: string): number {
  const m = String(size).match(/R\s?(\d{2})/i);
  return m ? Number(m[1]) : 18;
}
/** Тариф хранения на 6 месяцев, как в админке. */
export function storagePrice(size: string, extras: Extra[] = []): number {
  const base = STORAGE[storageRadius(size)] ?? STORAGE[18];
  const hit = extras.find(isStorageExtra);
  if (!hit || hit.price <= 0) return base;
  const t = hit.unit === "wheel" ? hit.price * 4 : hit.price;
  return Math.round((base * t) / STORAGE[18]);
}
