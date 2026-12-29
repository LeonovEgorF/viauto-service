export type Platform = "ios" | "android";
export function detectPlatform(ua: string, touch = 0): Platform {
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  if (/Macintosh/i.test(ua) && touch > 1) return "ios";
  if (/Android/i.test(ua)) return "android";
  return /Mac/i.test(ua) ? "ios" : "android";
}
/** Версия iOS из user agent. */
export function iosVersion(ua: string): number | null {
  const v = ua.match(/Version\/(\d+)/);
  const os = ua.match(/OS (\d+)_/);
  const n = v ? Number(v[1]) : os ? Number(os[1]) : NaN;
  return Number.isFinite(n) ? n : null;
}
export function isInAppBrowser(ua: string): boolean {
  return /Telegram|FBAN|FBAV|Instagram|Line\/|; wv\)/i.test(ua) || (/iPhone|iPad/.test(ua) && !/Safari\//.test(ua));
}
export function isIosOtherBrowser(ua: string): boolean {
  return /CriOS|FxiOS|EdgiOS|OPiOS|YaBrowser/i.test(ua);
}
