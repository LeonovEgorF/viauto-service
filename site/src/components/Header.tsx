'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { CONTACTS } from '@/data/contacts';
import { bindStyles } from '@/lib/cx';
import { Icon, LogoMark } from './Icon';
import styles from './Header.module.css';

const cls = bindStyles(styles);

export const NAV = [
  { href: '/#prices', title: 'Цены' },
  { href: '/#services', title: 'Услуги' },
  { href: '/hranenie-shin', title: 'Хранение' },
  { href: '/yurlicam', title: 'Юрлицам' },
  { href: '/#reviews', title: 'Отзывы' },
  { href: '/#contacts', title: 'Контакты' },
];

export function Header() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className={cls('header')}>
      <div className={`wrap ${cls('hdr')}`}>
        <Link className={cls('logo')} href="/" aria-label="ВиАвто, на главную">
          <LogoMark className={cls('logo-mark')} />
          ВиАвто <small>сервис</small>
        </Link>
        <nav className={cls('nav')} aria-label="Основное меню">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className={cls(pathname === item.href && 'on')}>
              {item.title}
            </Link>
          ))}
        </nav>
        <div className={cls('hdr-r')}>
          <a className={cls('phone')} href={CONTACTS.phoneHref}>
            {CONTACTS.phone}
          </a>
          <a className={cls('icon-btn')} href={CONTACTS.phoneHref} aria-label="Позвонить">
            <Icon name="ph" className={cls('i')} />
          </a>
          <Link className={cls('btn-ghost')} href="/cabinet">
            <Icon name="usr" className={cls('i')} />
            Мои записи
          </Link>
          <button
            type="button"
            className={cls('icon-btn')}
            aria-label={menuOpen ? 'Закрыть меню' : 'Открыть меню'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <Icon name={menuOpen ? 'close' : 'menu'} className={cls('i')} />
          </button>
        </div>
      </div>
      {menuOpen && (
        <nav className={cls('menu')} aria-label="Мобильное меню">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} onClick={() => setMenuOpen(false)}>
              {item.title}
            </Link>
          ))}
          <a href={CONTACTS.phoneHref}>{CONTACTS.phone}</a>
        </nav>
      )}
    </header>
  );
}
