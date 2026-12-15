'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ADMIN_SECTIONS, MORE_HINTS } from '@/lib/sections';
import { logoutAction } from '@/lib/actions';
import { AdminIcon } from './AdminIcons';
import styles from './admin.module.css';

const MORE_ORDER = ['grafik', 'brigady', 'metriki', 'klienty', 'promo', 'nepoladki', 'sklad', 'nastroyki'];

/** Нижнее меню на телефоне: Сегодня, Смены, Касса, Ещё. «Ещё» открывает лист с остальными разделами. */
export function AdminMobileNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const inMore =
    pathname === '/parol' ||
    MORE_ORDER.some((slug) => pathname === '/' + slug);

  const tabs = [
    { href: '/', label: 'Сегодня', icon: 'segodnya', on: pathname === '/' && !open },
    { href: '/smeny', label: 'Смены', icon: 'smeny', on: pathname === '/smeny' && !open },
    { href: '/kassa', label: 'Касса', icon: 'kassa', on: pathname === '/kassa' && !open },
  ];

  const moreItems = MORE_ORDER.map((slug) => ADMIN_SECTIONS.find((s) => s.slug === slug)!).filter(Boolean);

  return (
    <>
      {open && (
        <div className={styles.sheetLayer} role="dialog" aria-modal="true" aria-label="Ещё разделы">
          <button className={styles.sheetDim} type="button" aria-label="Закрыть меню" onClick={() => setOpen(false)} />
          <div className={styles.sheet}>
            <div className={styles.sheetHandle} />
            <h2 className={styles.sheetTitle}>Ещё разделы</h2>
            <div className={styles.sheetGrid}>
              {moreItems.map((s) => {
                const href = '/' + s.slug;
                const active = pathname === href;
                return (
                  <Link
                    key={s.slug}
                    href={href}
                    className={[
                      styles.sheetTile,
                      active ? styles.sheetTileActive : '',
                      s.slug === 'sklad' ? styles.sheetTileMuted : '',
                    ].join(' ')}
                    aria-current={active ? 'page' : undefined}
                  >
                    <span className={styles.sheetIco}>
                      <AdminIcon name={s.slug} size={20} />
                    </span>
                    <span className={styles.sheetName}>{s.short}</span>
                    <span className={styles.sheetHint}>{MORE_HINTS[s.slug]}</span>
                  </Link>
                );
              })}
            </div>
            <div className={styles.sheetActions}>
              <Link className={styles.sheetAct} href="/parol">
                Сменить пароль
              </Link>
              <form action={logoutAction}>
                <button className={styles.sheetAct} type="submit">
                  Выйти
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
      <nav className={styles.bnav} aria-label="Основное меню">
        {tabs.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className={t.on ? styles.bnavItemOn : styles.bnavItem}
            aria-current={t.on ? 'page' : undefined}
            onClick={() => setOpen(false)}
          >
            <AdminIcon name={t.icon} size={22} />
            <span>{t.label}</span>
          </Link>
        ))}
        <button
          type="button"
          className={open || inMore ? styles.bnavItemOn : styles.bnavItem}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <AdminIcon name="eshche" size={22} />
          <span>Ещё</span>
        </button>
      </nav>
    </>
  );
}
