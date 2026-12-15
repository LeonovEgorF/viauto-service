import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BookingClient } from './BookingClient';

export const metadata: Metadata = {
  title: 'Онлайн-запись на шиномонтаж',
  description:
    'Выберите день и время, оставьте имя и телефон. По записи без живой очереди, у ТЦ МОМО, ст. м. Могилёвская.',
  alternates: { canonical: '/zapis' },
};

export default function ZapisPage() {
  return (
    <Suspense fallback={<main className="wrap" style={{ minHeight: '60vh' }} />}>
      <BookingClient />
    </Suspense>
  );
}
