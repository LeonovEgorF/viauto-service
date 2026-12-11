'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Booking } from '@/types/viauto';
import { cancelBooking, getActiveBooking, subscribeStorage } from '@/lib/storage';
import { carTypeTitle } from '@/data/pricing';
import { slotShortLabel } from '@/data/slots';
import { bindStyles } from '@/lib/cx';
import styles from './ReturningClientBar.module.css';

const cls = bindStyles(styles);

/** Полоска для вернувшегося клиента: видна, только если в браузере есть активная запись. */
export function ReturningClientBar() {
  const [booking, setBooking] = useState<Booking | null>(null);

  useEffect(() => {
    const sync = () => setBooking(getActiveBooking());
    sync();
    return subscribeStorage(sync);
  }, []);

  if (!booking) return null;

  const onCancel = () => {
    if (window.confirm(`Отменить запись на ${slotShortLabel(booking.startsAt, new Date())}?`))
      cancelBooking(booking.id);
  };

  return (
    <div className={cls('bar')} role="status">
      <div className={`wrap ${cls('row')}`}>
        <span className={cls('mark')} aria-hidden="true" />
        <span className={cls('text')}>
          Ваша запись: <b>{slotShortLabel(booking.startsAt, new Date())}</b> ·{' '}
          {carTypeTitle(booking.calc.carType)} R{booking.calc.radius}
          <span className={cls('status')}>
            {booking.status === 'confirmed' ? 'подтверждена' : 'ждёт подтверждения'}
          </span>
        </span>
        <span className={cls('actions')}>
          <Link className={cls('btn')} href={`/zapis?reschedule=${booking.id}`}>
            Перенести
          </Link>
          <button type="button" className={cls('btn', 'quiet')} onClick={onCancel}>
            Отменить
          </button>
        </span>
      </div>
    </div>
  );
}
