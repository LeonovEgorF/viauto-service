'use client';

import { useEffect, useState } from 'react';
import { NEAREST_SLOT_LABEL } from '@/data/slots';
import { getActiveBooking } from '@/lib/storage';
import { Icon } from '@/components/Icon';
import { bindStyles } from '@/lib/cx';
import styles from './DelayedPopup.module.css';

const cls = bindStyles(styles);
const SEEN_KEY = 'viauto:popup-seen';
const DELAY_MS = 18_000;

/** Отложенная подсказка: один раз за сессию, не показывается клиенту с активной записью. */
export function DelayedPopup() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(SEEN_KEY) || getActiveBooking()) return;
    } catch {
      return;
    }
    const timer = window.setTimeout(() => {
      setOpen(true);
      try {
        sessionStorage.setItem(SEEN_KEY, '1');
      } catch {
        /* без сессии просто покажем один раз */
      }
    }, DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  const goToCalc = () => {
    setOpen(false);
    document.getElementById('calc')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className={cls('pop')} role="dialog" aria-labelledby="pop-h" aria-modal="false">
      <button
        type="button"
        className={cls('x')}
        aria-label="Закрыть"
        onClick={() => setOpen(false)}
      >
        <Icon name="close" className={cls('i')} />
      </button>
      <span className={cls('k')}>Сезон переобувки</span>
      <p id="pop-h" className={cls('h')}>
        Вечерние окна и выходные разбирают первыми
      </p>
      <p className={cls('t')}>
        Ближайшее свободное: <b>{NEAREST_SLOT_LABEL}</b>. Запись за минуту, подтверждение в Telegram
      </p>
      <button type="button" className={cls('cta')} onClick={goToCalc}>
        Выбрать время
        <Icon name="arr" className={cls('i')} />
      </button>
    </div>
  );
}
