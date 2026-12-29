export const digits = (s: string) => (s || "").replace(/\D/g, "");
/** 9 цифр белорусского номера без +375. */
export function national(s: string): string {
  let d = digits(s);
  if (d.startsWith("375") && d.length > 9) d = d.slice(3);
  else if (d.startsWith("80") && d.length === 11) d = d.slice(2);
  return d.slice(-9);
}
export const samePhone = (a: string, b: string) => national(a).length === 9 && national(a) === national(b);
export function fmtPhone(n: string): string {
  const d = digits(n).slice(0, 9);
  let o = "+375";
  if (d.length) o += " " + d.slice(0, 2);
  if (d.length > 2) o += " " + d.slice(2, 5);
  if (d.length > 5) o += "-" + d.slice(5, 7);
  if (d.length > 7) o += "-" + d.slice(7, 9);
  return o;
}
export const showPhone = (s: string) => (national(s).length === 9 ? fmtPhone(national(s)) : s);
/** Формат хранения как в админке: +375 (29) 123-45-67 */
export function dbPhone(s: string): string {
  const d = national(s);
  return "+375 (" + d.slice(0, 2) + ") " + d.slice(2, 5) + "-" + d.slice(5, 7) + "-" + d.slice(7, 9);
}
export function maskPhone(s: string): string {
  const d = national(s);
  return "+375 " + d.slice(0, 2) + " " + d.slice(2, 3) + "••-••-" + d.slice(7, 9);
}
export const telHref = (s: string) => "tel:+375" + national(s);
export const validPhone = (s: string) => national(s).length === 9;
