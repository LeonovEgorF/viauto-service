/** Телефоны РБ: +375 (XX) XXX-XX-XX, коды 25, 29, 33, 44 и городской 17. */
const CODES = ['25', '29', '33', '44', '17'];

export function phoneDigits(value: string): string {
  let d = value.replace(/\D/g, '');
  if (d.startsWith('80')) d = '375' + d.slice(2);
  if (!d.startsWith('375')) d = '375' + d.replace(/^3?7?5?/, '');
  return d.slice(0, 12);
}

export function formatPhone(value: string): string {
  const d = phoneDigits(value).slice(3);
  let out = '+375';
  if (d.length) out += ` (${d.slice(0, 2)}`;
  if (d.length >= 2) out += ')';
  if (d.length > 2) out += ` ${d.slice(2, 5)}`;
  if (d.length > 5) out += `-${d.slice(5, 7)}`;
  if (d.length > 7) out += `-${d.slice(7, 9)}`;
  return out;
}

export function isValidPhone(value: string): boolean {
  const d = phoneDigits(value);
  return d.length === 12 && CODES.includes(d.slice(3, 5));
}

/** «+375 29 614-••-82» для плашки входа */
export function maskPhone(value: string): string {
  const d = phoneDigits(value);
  if (d.length !== 12) return value;
  return `+375 ${d.slice(3, 5)} ${d.slice(5, 8)}-••-${d.slice(10, 12)}`;
}
