'use client';

import { type ReactNode, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ADMIN_SECTIONS, MORE_HINTS } from '@/lib/sections';
import { logoutAction } from '@/lib/actions';
import { AdminIcon } from './AdminIcons';
import styles from './admin.module.css';

type NavTab = { href: string; label: string; icon: string };

export type MobileNavLiveShift = {
  brigadeName: string;
  mastersCount: number;
  onPauseCount: number;
  startedAt: string;
  brigadierName: string | null;
};

/** Компактное нижнее меню на телефоне (<=760). */
const MOBILE_TABS: NavTab[] = [
  { href: '/', label: 'Сегодня', icon: 'segodnya' },
  { href: '/smeny', label: 'Смены', icon: 'smeny' },
  { href: '/grafik', label: 'График', icon: 'grafik' },
  { href: '/kassa', label: 'Касса', icon: 'kassa' },
];

/** Расширенное нижнее меню на планшете (761..1240). */
const TABLET_TABS: NavTab[] = [
  { href: '/', label: 'Сегодня', icon: 'segodnya' },
  { href: '/smeny', label: 'Смены', icon: 'smeny' },
  { href: '/grafik', label: 'График', icon: 'grafik' },
  { href: '/brigady', label: 'Персонал', icon: 'brigady' },
  { href: '/kassa', label: 'Касса', icon: 'kassa' },
  { href: '/metriki', label: 'Метрики', icon: 'metriki' },
  { href: '/klienty', label: 'Клиенты', icon: 'klienty' },
];

const MOBILE_MORE = [
  'brigady',
  'metriki',
  'klienty',
  'promo',
  'nepoladki',
  'sklad',
  'nastroyki',
];
const TABLET_MORE = ['promo', 'nepoladki', 'sklad', 'nastroyki'];

const TABLET_MQ = '(min-width: 761px) and (max-width: 1240px)';

function formatMinskHm(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Minsk',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function pluralMasters(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return n + ' мастер';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return n + ' мастера';
  return n + ' мастеров';
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'А';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function AdminMobileNav({
  adminName,
  adminRole,
  liveShift,
  topSlot,
  children,
}: {
  adminName: string;
  adminRole: string;
  liveShift: MobileNavLiveShift | null;
  topSlot?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [isTablet, setIsTablet] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia(TABLET_MQ);
    const sync = () => setIsTablet(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const tabs = isTablet ? TABLET_TABS : MOBILE_TABS;
  const moreOrder = isTablet ? TABLET_MORE : MOBILE_MORE;

  const inMore =
    pathname === '/parol' || moreOrder.some((slug) => pathname === '/' + slug);

  const moreItems = useMemo(
    () => moreOrder.map((slug) => ADMIN_SECTIONS.find((s) => s.slug === slug)!).filter(Boolean),
    [moreOrder],
  );

  const close = () => setOpen(false);
  const profileLabel = adminName ? adminName + ' · ' + adminRole : adminRole;
  const initials = getInitials(adminName || adminRole);

  const sheetLabel = isTablet ? 'Ещё разделы' : 'Меню';

  return (
    <>
      <div className={styles.scroll}>
        {topSlot}
        <button
          type="button"
          className={[
            styles.mBurgerBtn,
            open || inMore ? styles.mBurgerBtnOn : '',
          ]
            .filter(Boolean)
            .join(' ')}
          aria-expanded={open}
          aria-controls="admin-mobile-menu-sheet"
          aria-label={open ? 'Закрыть меню' : 'Открыть меню'}
          onClick={() => setOpen((v) => !v)}
        >
          <AdminIcon name="eshche" size={20} />
          <span>Меню</span>
        </button>
        <main className={styles.content}>{children}</main>
      </div>
      {open && (
        <div
          id="admin-mobile-menu-sheet"
          className={styles.sheetLayer}
          role="dialog"
          aria-modal="true"
          aria-label={sheetLabel}
        >
          <button
            className={styles.sheetDim}
            type="button"
            aria-label="Закрыть меню"
            onClick={close}
          />
          <div className={styles.sheet}>
            <div className={styles.sheetInner}>
              <div className={styles.sheetHandle} />
              <div className={styles.sheetHead}>
                <h2 className={styles.sheetTitle}>{sheetLabel}</h2>
                <button
                  type="button"
                  className={styles.sheetClose}
                  aria-label="Закрыть меню"
                  onClick={close}
                >
                  ×
                </button>
              </div>

              <div className={styles.sheetLive}>
                {liveShift ? (
                  <>
                    <div className={styles.sheetLiveMain}>
                      <span className={styles.sheetLiveDot} aria-hidden="true" />
                      <div className={styles.sheetLiveText}>
                        <span className={styles.sheetLiveStatus}>Смена идёт</span>
                        <span className={styles.sheetLiveMeta}>
                          <strong>{liveShift.brigadeName}</strong>
                          {' · '}
                          {pluralMasters(liveShift.mastersCount)}
                          {liveShift.onPauseCount > 0
                            ? ' · на паузе ' + liveShift.onPauseCount
                            : ''}
                          {' · с '}
                          {formatMinskHm(liveShift.startedAt)}
                        </span>
                        {liveShift.brigadierName && (
                          <span className={styles.sheetLiveBrigadier}>
                            Бригадир: {liveShift.brigadierName}
                          </span>
                        )}
                      </div>
                    </div>
                    <Link
                      href="/smeny?tab=current"
                      className={styles.sheetLiveBtn}
                      onClick={close}
                    >
                      К смене →
                    </Link>
                  </>
                ) : (
                  <>
                    <div className={styles.sheetLiveMain}>
                      <span className={styles.sheetLiveDotOff} aria-hidden="true" />
                      <div className={styles.sheetLiveText}>
                        <span className={styles.sheetLiveStatusMute}>Смена не открыта</span>
                        <span className={styles.sheetLiveMeta}>
                          Откройте смену в разделе «Смены»
                        </span>
                      </div>
                    </div>
                    <Link href="/smeny" className={styles.sheetLiveBtn} onClick={close}>
                      Открыть смену →
                    </Link>
                  </>
                )}
              </div>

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
                      onClick={close}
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

              <div className={styles.sheetFoot}>
                <div className={styles.sheetProfile} title={profileLabel}>
                  <span className={styles.sheetAvatar} aria-hidden="true">
                    {initials}
                  </span>
                  <span className={styles.sheetProfileText}>
                    <span className={styles.sheetProfileName}>
                      {adminName || 'Админ'}
                    </span>
                    <span className={styles.sheetProfileRole}>{adminRole}</span>
                  </span>
                </div>
                <div className={styles.sheetFootActs}>
                  <Link className={styles.sheetAct} href="/parol" onClick={close}>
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
          </div>
        </div>
      )}
      <nav
        className={[styles.bnav, isTablet ? styles.bnavTablet : ''].filter(Boolean).join(' ')}
        aria-label="Основное меню"
      >
        <div className={styles.bnavInner}>
          {tabs.map((t) => {
            const on = pathname === t.href && !open;
            return (
              <Link
                key={t.href}
                href={t.href}
                className={on ? styles.bnavItemOn : styles.bnavItem}
                aria-current={on ? 'page' : undefined}
                onClick={close}
              >
                <AdminIcon name={t.icon} size={isTablet ? 20 : 22} />
                <span>{t.label}</span>
              </Link>
            );
          })}
          {isTablet && (
            <button
              type="button"
              className={open || inMore ? styles.bnavItemOn : styles.bnavItem}
              aria-expanded={open}
              aria-controls="admin-mobile-menu-sheet"
              aria-label={open ? 'Закрыть меню' : 'Ещё разделы'}
              onClick={() => setOpen((v) => !v)}
            >
              {open ? (
                <span className={styles.bnavCloseGlyph} aria-hidden="true">
                  ×
                </span>
              ) : (
                <AdminIcon name="eshche" size={20} />
              )}
              <span>{open ? 'Закрыть' : 'Ещё'}</span>
            </button>
          )}
        </div>
      </nav>
    </>
  );
}
