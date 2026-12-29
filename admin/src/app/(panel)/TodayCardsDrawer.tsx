'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  filterClosedCards,
  formatMoney,
  type DrawerFilter,
  type TodayRevenue,
} from '@/lib/today-monitor';
import { TodayOverlay } from './TodayOverlay';
import s from './today.module.css';

const FILTERS: Array<{ id: DrawerFilter; label: string; empty: string }> = [
  { id: 'all', label: 'Все', empty: 'Сегодня пока нет закрытых карточек' },
  { id: 'cash', label: 'Нал', empty: 'Сегодня нет оплат наличными' },
  { id: 'card', label: 'Карта', empty: 'Сегодня нет оплат картой' },
  { id: 'mixed', label: 'Смеш.', empty: 'Сегодня нет смешанных оплат' },
];

export function TodayCardsDrawer({
  revenue,
  subtitle,
  failed,
  onClose,
}: {
  revenue: TodayRevenue;
  subtitle: string;
  failed: boolean;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState<DrawerFilter>('all');
  const items = filterClosedCards(revenue.cards, filter);
  const shownTotal = filter === 'all' ? revenue.total : items.reduce((a, c) => a + c.total, 0);
  const current = FILTERS.find((f) => f.id === filter)!;

  return (
    <TodayOverlay label="Закрытые карточки сегодня" variant="drawer" onClose={onClose}>
      <div className={s.drHead}>
        <div>
          <h2 className={s.drTitle}>Закрытые карточки сегодня</h2>
          <div className={s.drSub}>{subtitle}</div>
        </div>
        <button type="button" className={s.drClose} onClick={onClose} aria-label="Закрыть">
          ✕
        </button>
      </div>
      <div className={s.drSum}>
        <div className={s.drSumTop}>
          <span className={s.drTotal}>{formatMoney(shownTotal)} BYN</span>
          <span className={s.drSplit}>
            Нал <strong className={s.mono}>{formatMoney(revenue.cash)}</strong> · Карта{' '}
            <strong className={s.mono}>{formatMoney(revenue.card)}</strong>
          </span>
        </div>
        <div className={s.drFilters} role="group" aria-label="Фильтр по оплате">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              className={filter === f.id ? s.drF + ' ' + s.drFActive : s.drF}
              onClick={() => setFilter(f.id)}
            >
              {f.id === 'all' ? f.label + ' (' + revenue.counts.all + ')' : f.label}
            </button>
          ))}
        </div>
      </div>
      <div className={s.drList}>
        {items.length === 0 ? (
          <div className={s.empty}>
            <div className={s.emptyTitle}>
              {failed ? 'Не удалось загрузить карточки' : current.empty}
            </div>
            <div className={s.emptyText}>
              {failed
                ? 'Обновите страницу чуть позже.'
                : 'Карточки появятся здесь, когда мастер их закроет.'}
            </div>
          </div>
        ) : (
          items.map((c) => (
            <div key={c.id} className={s.drItem}>
              <div className={s.driTop}>
                <span className={s.ellipsis}>{c.title}</span>
                <span className={s.mono + ' ' + s.nowrap}>{formatMoney(c.total)} BYN</span>
              </div>
              <div className={s.driBot}>
                <span className={s.ellipsis}>
                  <strong className={s.mono}>{c.time}</strong> · {c.sourceLabel}
                </span>
                <span className={s.nowrap}>{c.paymentLabel}</span>
              </div>
            </div>
          ))
        )}
      </div>
      <div className={s.drFoot}>
        <Link href="/kassa" className={s.quietLink}>
          Открыть кассу →
        </Link>
      </div>
    </TodayOverlay>
  );
}
