import { NextResponse } from 'next/server';
import { currentAdmin } from '@/lib/session';

export const dynamic = 'force-dynamic';

interface YandexSuggest {
  results?: Array<{
    tags?: string[];
    title?: { text?: string };
    subtitle?: { text?: string };
    text?: string;
  }>;
}

const CITY_LL: Record<string, string> = {
  Минск: '27.5615,53.9023',
  Брест: '23.6877,52.0976',
  Витебск: '30.2049,55.1904',
  Гомель: '30.9754,52.4345',
  Гродно: '23.8258,53.6884',
  Могилёв: '30.3314,53.9007',
};

function prettyStreet(title: string): string {
  const t = title.trim();
  if (/улица$/i.test(t)) return 'ул. ' + t.replace(/\s*улица$/i, '');
  if (/^улица\s+/i.test(t)) return 'ул. ' + t.replace(/^улица\s+/i, '');
  if (/проспект$/i.test(t)) return 'пр-т ' + t.replace(/\s*проспект$/i, '');
  if (/^проспект\s+/i.test(t)) return 'пр-т ' + t.replace(/^проспект\s+/i, '');
  if (/переулок$/i.test(t)) return 'пер. ' + t.replace(/\s*переулок$/i, '');
  return t;
}

function fold(s: string): string {
  return s.toLowerCase().replaceAll('і', 'и').replaceAll('ё', 'е').replaceAll('ў', 'у');
}

function parseYandex(raw: string): YandexSuggest {
  const m = raw.match(/suggest\.apply\((.*)\)\s*$/s);
  return JSON.parse(m ? m[1] : raw) as YandexSuggest;
}

function inCity(row: NonNullable<YandexSuggest['results']>[number], city: string): boolean {
  const needle = fold(city);
  const where = fold((row.subtitle?.text ?? '') + ' ' + (row.text ?? ''));
  return where.includes(needle);
}

/** Подсказки улиц для поля адреса. Только для вошедшего сотрудника админки. */
export async function GET(req: Request) {
  if (!(await currentAdmin())) return NextResponse.json({ error: 'Нужен вход' }, { status: 401 });

  const url = new URL(req.url);
  const city = (url.searchParams.get('city') ?? '').trim();
  const q = (url.searchParams.get('q') ?? '').trim();
  if (!city || q.length < 2) return NextResponse.json({ items: [] });

  const search = new URL('https://suggest-maps.yandex.ru/suggest-geo');
  search.searchParams.set('part', q);
  search.searchParams.set('v', '9');
  search.searchParams.set('search_type', 'tp');
  search.searchParams.set('lang', 'ru_RU');
  if (CITY_LL[city]) search.searchParams.set('ll', CITY_LL[city]);

  try {
    const res = await fetch(search, {
      headers: { Accept: 'application/json', 'User-Agent': 'ViAutoAdmin/0.1' },
      cache: 'no-store',
    });
    if (!res.ok) return NextResponse.json({ items: [] });
    const data = parseYandex(await res.text());
    const seen = new Set<string>();
    const items: string[] = [];
    for (const row of data.results ?? []) {
      if (!row.tags?.includes('street')) continue;
      if (!inCity(row, city)) continue;
      const title = row.title?.text?.trim();
      if (!title) continue;
      const label = prettyStreet(title);
      const key = label.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(label);
    }
    return NextResponse.json({ items });
  } catch {
    return NextResponse.json({ items: [] });
  }
}
