'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ADMIN_SECTIONS } from '@/lib/sections';
import { AdminIcon } from './AdminIcons';
import styles from './admin.module.css';

export interface AdminNavProps {
  onShowTooltip?: (el: HTMLElement, label: string, tag?: string) => void;
  onHideTooltip?: () => void;
}

/** Боковое меню на компьютере: «Сегодня» и разделы из плана 4.1. */
export function AdminNav({ onShowTooltip, onHideTooltip }: AdminNavProps = {}) {
  const pathname = usePathname();
  const items = [{ slug: '', title: 'Сегодня', short: 'Сегодня', icon: 'segodnya' }].concat(
    ADMIN_SECTIONS.map((s) => ({ slug: s.slug, title: s.title, short: s.short, icon: s.slug })),
  );
  return (
    <nav className={styles.nav} aria-label="Разделы админки" onScroll={onHideTooltip}>
      {items.map((s) => {
        const href = s.slug ? '/' + s.slug : '/';
        const active = pathname === href;
        const isSoon = s.slug === 'sklad';
        const tag = isSoon ? 'скоро' : undefined;
        return (
          <Link
            key={href}
            href={href}
            className={[
              active ? styles.navItemActive : styles.navItem,
              isSoon ? styles.navItemMuted : '',
            ].join(' ')}
            aria-current={active ? 'page' : undefined}
            aria-label={isSoon ? `${s.short} (скоро)` : s.short}
            onMouseEnter={(e) => onShowTooltip?.(e.currentTarget, s.short, tag)}
            onMouseLeave={onHideTooltip}
            onFocus={(e) => onShowTooltip?.(e.currentTarget, s.short, tag)}
            onBlur={onHideTooltip}
            onClick={onHideTooltip}
          >
            <span className={styles.navIco}>
              <AdminIcon name={s.icon} />
            </span>
            <span className={styles.navLabel}>{s.short}</span>
            {isSoon && <span className={styles.navTag}>скоро</span>}
          </Link>
        );
      })}
    </nav>
  );
}
