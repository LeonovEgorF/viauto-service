import type { AddressParts } from './address';

export interface GeoPoint {
  lat: number;
  lng: number;
}

function expandStreet(street: string): string {
  return street
    .trim()
    .replace(/^ул\.?\s+/i, 'улица ')
    .replace(/^пр-т\s+/i, 'проспект ')
    .replace(/^пр\.\s+/i, 'проспект ')
    .replace(/^пер\.?\s+/i, 'переулок ')
    .replace(/^б-р\s+/i, 'бульвар ')
    .replace(/^пл\.?\s+/i, 'площадь ')
    .trim();
}

export function formatCoord(n: number): string {
  return String(Math.round(n * 1e6) / 1e6);
}

export function shortCoord(raw: string): string {
  const n = Number(raw.replace(',', '.'));
  if (!Number.isFinite(n)) return raw;
  return n.toFixed(4);
}

export function yandexMapUrl(lat: string | number, lng: string | number): string {
  const la = encodeURIComponent(String(lat).replace(',', '.'));
  const lo = encodeURIComponent(String(lng).replace(',', '.'));
  return `https://yandex.by/maps/?pt=${lo},${la}&z=16&l=map`;
}

async function queryNominatim(params: Record<string, string>): Promise<GeoPoint | null> {
  const u = new URL('https://nominatim.openstreetmap.org/search');
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  u.searchParams.set('countrycodes', 'by');
  u.searchParams.set('format', 'jsonv2');
  u.searchParams.set('limit', '1');

  const res = await fetch(u, {
    headers: {
      Accept: 'application/json',
      'Accept-Language': 'ru',
      'User-Agent': 'ViAutoAdmin/0.1 (https://viauto-service.vercel.app)',
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) return null;
  const rows = (await res.json()) as Array<{ lat?: string; lon?: string }>;
  const first = rows?.[0];
  if (!first?.lat || !first?.lon) return null;
  const lat = Number(first.lat);
  const lng = Number(first.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return {
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
  };
}

/** Определение координат по адресу в Беларуси через OpenStreetMap Nominatim. */
export async function geocodeBelarusAddress(
  parts: Pick<AddressParts, 'city' | 'street' | 'house' | 'building'>,
): Promise<GeoPoint | null> {
  const city = parts.city.trim();
  const street = expandStreet(parts.street);
  const house = parts.house.trim();
  const building = parts.building.trim();
  if (!city || !street || !house) return null;

  const attempts: Array<Record<string, string>> = [];
  if (building) {
    attempts.push({
      street: `${street} ${house} ${building}`,
      city,
      country: 'Беларусь',
    });
  }
  attempts.push({
    street: `${street} ${house}`,
    city,
    country: 'Беларусь',
  });
  attempts.push({
    q: `${street} ${house}, ${city}, Беларусь`,
  });

  for (const params of attempts) {
    try {
      const hit = await queryNominatim(params);
      if (hit) return hit;
    } catch {
      // попробуем следующий вариант или вернём null
    }
  }
  return null;
}
