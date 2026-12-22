/** Адрес сервиса: город, улица, дом. В базе по-прежнему одна строка. */

export const BY_CITIES = [
  'Минск',
  'Брест',
  'Витебск',
  'Гомель',
  'Гродно',
  'Могилёв',
  'Барановичи',
  'Бобруйск',
  'Борисов',
  'Пинск',
  'Орша',
  'Мозырь',
  'Солигорск',
  'Новополоцк',
  'Лида',
  'Молодечно',
  'Полоцк',
  'Жлобин',
  'Светлогорск',
  'Речица',
  'Жодино',
  'Слуцк',
  'Кобрин',
  'Волковыск',
  'Слоним',
  'Калинковичи',
  'Сморгонь',
  'Рогачёв',
  'Осиповичи',
  'Новогрудок',
  'Вилейка',
  'Дзержинск',
  'Заславль',
  'Фаниполь',
  'Смолевичи',
  'Марьина Горка',
  'Столбцы',
  'Несвиж',
  'Логойск',
] as const;

export interface AddressParts {
  city: string;
  street: string;
  house: string;
  building: string;
  landmark: string;
}

const CITY_PREFIX = /^(г\.|город)\s*/i;

export function composeAddress(p: AddressParts): string {
  const city = p.city.trim();
  const street = p.street.trim();
  const house = p.house.trim();
  const building = p.building.trim();
  const landmark = p.landmark.trim();
  const line = [city, street, [house, building].filter(Boolean).join(' ')]
    .filter(Boolean)
    .join(', ');
  return landmark ? line + (line ? ' · ' : '') + landmark : line;
}

function takeCity(text: string): { city: string; rest: string } {
  const cleaned = text.replace(CITY_PREFIX, '').trim();
  const cities = [...BY_CITIES].sort((a, b) => b.length - a.length);
  for (const c of cities) {
    if (cleaned.toLowerCase() === c.toLowerCase()) return { city: c, rest: '' };
    if (
      cleaned.toLowerCase().startsWith(c.toLowerCase() + ' ') ||
      cleaned.toLowerCase().startsWith(c.toLowerCase() + ',')
    ) {
      return { city: c, rest: cleaned.slice(c.length).replace(/^[\s,]+/, '') };
    }
  }
  return { city: '', rest: cleaned };
}

export function parseAddress(raw: string): AddressParts {
  const empty: AddressParts = { city: 'Минск', street: '', house: '', building: '', landmark: '' };
  const text = raw.trim();
  if (!text) return empty;

  const [main, landmarkPart = ''] = text.split('·').map((s) => s.trim());
  const chunks = main
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  let city = '';
  let rest = main;

  if (chunks.length >= 2) {
    const first = takeCity(chunks[0]);
    if (first.city && !first.rest) {
      city = first.city;
      rest = chunks.slice(1).join(', ');
    }
  }
  if (!city) {
    const hit = takeCity(main);
    city = hit.city || 'Минск';
    rest = hit.city ? hit.rest : main;
  }

  const houseMatch = rest.match(
    /(?:д\.?\s*|дом\s+)?(\d+[а-яa-z]?)\s*((?:к\.?|корп\.?|корпус)\s*\S+)?\s*$/i,
  );
  let street = rest;
  let house = '';
  let building = '';
  if (houseMatch && houseMatch.index !== undefined) {
    house = houseMatch[1];
    building = (houseMatch[2] ?? '').replace(/^(к\.?|корп\.?|корпус)\s*/i, 'к');
    street = rest.slice(0, houseMatch.index).replace(/[,\s]+$/, '');
  }

  street = street
    .replace(/^(ул\.?|улица)\s*/i, 'ул. ')
    .replace(/^(пр-т|пр\.|проспект)\s*/i, 'пр-т ')
    .trim();
  if (street && !/^(ул\.|пр-т|пер\.|б-р|пл\.)/i.test(street) && !/\s/.test(street)) {
    street = 'ул. ' + street.replace(/^ул\.?\s*/i, '');
  }

  let landmark = landmarkPart;
  if (!house && /^у\s+/i.test(street)) {
    landmark = landmark || street;
    street = '';
  }

  return {
    city: city || 'Минск',
    street,
    house,
    building,
    landmark,
  };
}

export function addressError(p: AddressParts): string | null {
  if (!p.city.trim()) return 'Выберите город.';
  if (!p.street.trim()) return 'Укажите улицу.';
  if (!p.house.trim()) return 'Укажите номер дома.';
  if (!/^\d+[а-яa-z]?$/i.test(p.house.trim()))
    return 'Номер дома: цифры и при необходимости буква, например 26 или 26А.';
  return null;
}
