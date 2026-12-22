/** Телефоны для настроек сервиса: код страны и проверка номера. */

export interface PhoneCountry {
  iso: string;
  name: string;
  dial: string;
  /** Сколько цифр в национальном номере без кода страны. */
  nationalLength: number;
}

export const PHONE_COUNTRIES: PhoneCountry[] = [
  { iso: 'BY', name: 'Беларусь', dial: '375', nationalLength: 9 },
  { iso: 'RU', name: 'Россия', dial: '7', nationalLength: 10 },
  { iso: 'PL', name: 'Польша', dial: '48', nationalLength: 9 },
  { iso: 'LT', name: 'Литва', dial: '370', nationalLength: 8 },
  { iso: 'LV', name: 'Латвия', dial: '371', nationalLength: 8 },
  { iso: 'UA', name: 'Украина', dial: '380', nationalLength: 9 },
];

const BY_CODES = ['25', '29', '33', '44', '17'];

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

export function countryByDial(dial: string): PhoneCountry {
  return PHONE_COUNTRIES.find((c) => c.dial === dial) ?? PHONE_COUNTRIES[0];
}

export function parseStoredPhone(raw: string): { dial: string; national: string } {
  let d = digitsOnly(raw);
  if (d.startsWith('80') && d.length >= 11) d = '375' + d.slice(2);
  const match = [...PHONE_COUNTRIES]
    .sort((a, b) => b.dial.length - a.dial.length)
    .find((c) => d.startsWith(c.dial));
  if (match)
    return {
      dial: match.dial,
      national: d.slice(match.dial.length, match.dial.length + match.nationalLength),
    };
  if (d.length === 9) return { dial: '375', national: d };
  return { dial: '375', national: d.replace(/^375/, '').slice(0, 9) };
}

export function formatNational(dial: string, national: string): string {
  const d = digitsOnly(national).slice(0, countryByDial(dial).nationalLength);
  if (dial === '375') {
    let out = '';
    if (d.length) out += '(' + d.slice(0, 2);
    if (d.length >= 2) out += ')';
    if (d.length > 2) out += ' ' + d.slice(2, 5);
    if (d.length > 5) out += '-' + d.slice(5, 7);
    if (d.length > 7) out += '-' + d.slice(7, 9);
    return out;
  }
  if (dial === '7') {
    let out = '';
    if (d.length) out += '(' + d.slice(0, 3);
    if (d.length >= 3) out += ')';
    if (d.length > 3) out += ' ' + d.slice(3, 6);
    if (d.length > 6) out += '-' + d.slice(6, 8);
    if (d.length > 8) out += '-' + d.slice(8, 10);
    return out;
  }
  return d;
}

export function composePhone(dial: string, national: string): string {
  const country = countryByDial(dial);
  const n = digitsOnly(national).slice(0, country.nationalLength);
  if (!n) return '';
  if (dial === '375' && n.length === 9) {
    return `+375 (${n.slice(0, 2)}) ${n.slice(2, 5)}-${n.slice(5, 7)}-${n.slice(7, 9)}`;
  }
  if (dial === '7' && n.length === 10) {
    return `+7 (${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6, 8)}-${n.slice(8, 10)}`;
  }
  return '+' + dial + ' ' + n;
}

export function phoneError(dial: string, national: string): string | null {
  const country = countryByDial(dial);
  const n = digitsOnly(national);
  if (!n) return 'Введите номер телефона.';
  if (n.length !== country.nationalLength) {
    return `Нужно ${country.nationalLength} цифр после кода +${dial}.`;
  }
  if (dial === '375' && !BY_CODES.includes(n.slice(0, 2))) {
    return 'Код оператора: 25, 29, 33, 44 или городской 17.';
  }
  return null;
}

export function isValidStoredPhone(raw: string): boolean {
  const parsed = parseStoredPhone(raw);
  return phoneError(parsed.dial, parsed.national) === null;
}
