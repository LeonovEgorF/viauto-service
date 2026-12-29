const TZ = 3 * 3600_000;
const pad = (n: number) => String(n).padStart(2, "0");

/** Дата в Минске (UTC+3). */
export function dayOf(iso: string | number | Date): string {
  const d = new Date(new Date(iso).getTime() + TZ);
  return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
}
export function hm(iso: string | number | Date): string {
  const d = new Date(new Date(iso).getTime() + TZ);
  return pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes());
}
export function at(day: string, time: string): string {
  return new Date(day + "T" + time + ":00+03:00").toISOString();
}
export function addDays(day: string, n: number): string {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function toMin(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}
export function fromMin(m: number): string {
  return pad(Math.floor(m / 60)) + ":" + pad(m % 60);
}
const WD = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
const MON = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const MONIN = ["январе", "феврале", "марте", "апреле", "мае", "июне", "июле", "августе", "сентябре", "октябре", "ноябре", "декабре"];
export const weekday = (day: string) => WD[new Date(day + "T12:00:00Z").getUTCDay()];
export const dayNum = (day: string) => Number(day.slice(8, 10));
export const dayMonth = (day: string) => dayNum(day) + " " + MON[Number(day.slice(5, 7)) - 1];
export const dayLabel = (day: string) => weekday(day) + ", " + dayMonth(day);
export const monthIn = (day: string) => MONIN[Number(day.slice(5, 7)) - 1];
export const ddmm = (day: string) => day.slice(8, 10) + "." + day.slice(5, 7);

export function dur(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return r + " м";
  return r ? h + " ч " + pad(r) : h + " ч";
}
export function durLong(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return r + " мин";
  return r ? h + " ч " + r + " мин" : h + " ч";
}
export function stopwatch(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return (h ? h + ":" + pad(m) : pad(m)) + ":" + pad(s % 60);
}
export function plural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}
