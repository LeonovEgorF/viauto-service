'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ADMIN_SECTIONS } from '@/lib/sections';
import { AdminIcon } from './AdminIcons';
import styles from './admin.module.css';

/** Боковое меню на компьютере: «Сегодня» и разделы из плана 4.1. */
export function AdminNav() {
  const pathname = usePathname();
  const items = [{ slug: '', title: 'Сегодня', short: 'Сегодня', icon: 'segodnya' }].concat(
    ADMIN_SECTIONS.map((s) => ({ slug: s.slug, title: s.title, short: s.short, icon: s.slug })),
  );
  return (
    <nav className={styles.nav} aria-label="Разделы админки">
      {items.map((s) => {
        const href = s.slug ? '/' + s.slug : '/';
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            className={[
              active ? styles.navItemActive : styles.navItem,
              s.slug === 'sklad' ? styles.navItemMuted : '',
            ].join(' ')}
            aria-current={active ? 'page' : undefined}
          >
            <span className={styles.navIco}>
              <AdminIcon name={s.icon} />
            </span>
            <span>{s.short}</span>
            {s.slug === 'sklad' && <span className={styles.navTag}>скоро</span>}
          </Link>
        );
      })}
    </nav>
  );
}
