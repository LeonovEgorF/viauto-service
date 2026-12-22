import { NextResponse } from 'next/server';
import { currentAdmin } from '@/lib/session';
import { formatCoord, geocodeBelarusAddress } from '@/lib/geocode';

export const dynamic = 'force-dynamic';

/** Автоопределение координат по адресу. Только для вошедшего сотрудника админки. */
export async function GET(req: Request) {
  if (!(await currentAdmin())) {
    return NextResponse.json({ error: 'Нужен вход' }, { status: 401 });
  }

  const url = new URL(req.url);
  const city = (url.searchParams.get('city') ?? '').trim();
  const street = (url.searchParams.get('street') ?? '').trim();
  const house = (url.searchParams.get('house') ?? '').trim();
  const building = (url.searchParams.get('building') ?? '').trim();

  if (!city || !street || !house) {
    return NextResponse.json(
      { error: 'Сначала укажите город, улицу и номер дома.' },
      { status: 400 },
    );
  }

  const hit = await geocodeBelarusAddress({ city, street, house, building });
  if (!hit) {
    return NextResponse.json(
      {
        error:
          'Не удалось найти этот адрес на карте. Проверьте написание или укажите координаты вручную.',
      },
      { status: 404 },
    );
  }

  return NextResponse.json({
    lat: formatCoord(hit.lat),
    lng: formatCoord(hit.lng),
  });
}
