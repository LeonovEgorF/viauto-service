import type { Booking } from '@/types/viauto';
import { CONTACTS } from '@/data/contacts';

const toUtc = (d: Date) =>
  d
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
const esc = (s: string) => s.replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n');

/** Файл .ics для «Добавить в календарь» (Google, Apple, Outlook понимают одинаково). */
export function buildIcs(b: Booking): string {
  const start = new Date(b.startsAt);
  const end = new Date(start.getTime() + b.minutes * 60_000);
  const reminder = [
    'BEGIN:VALARM',
    'TRIGGER:-PT2H',
    'ACTION:DISPLAY',
    'DESCRIPTION:Шиномонтаж через 2 часа',
    'END:VALARM',
  ];
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ViAvto//Booking//RU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${b.id}@viauto.by`,
    `DTSTAMP:${toUtc(new Date())}`,
    `DTSTART:${toUtc(start)}`,
    `DTEND:${toUtc(end)}`,
    `SUMMARY:${esc(`Шиномонтаж ВиАвто #${b.id}`)}`,
    `LOCATION:${esc(`${CONTACTS.address}. ${CONTACTS.addressNote}`)}`,
    `DESCRIPTION:${esc(`R${b.calc.radius}, ${b.total} BYN. Перенести или отменить: https://viauto.by/cabinet. Телефон ${CONTACTS.phone}`)}`,
    `GEO:${CONTACTS.geo.lat};${CONTACTS.geo.lng}`,
    ...reminder,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

export function downloadIcs(b: Booking): void {
  const blob = new Blob([buildIcs(b)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `viauto-${b.id}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
