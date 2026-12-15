import Link from 'next/link';
import type { ServiceCard } from '@/types/viauto';
import { SERVICES } from '@/data/services';
import { Icon } from '@/components/Icon';
import { bindStyles } from '@/lib/cx';
import styles from '../page.module.css';

const cls = bindStyles(styles);

const ICONS: Record<ServiceCard['icon'], React.ReactNode> = {
  tire: (
    <>
      <circle cx="16" cy="16" r="13" />
      <circle cx="16" cy="16" r="6.5" />
      <circle cx="16" cy="16" r="1.5" />
      <path d="M16 3v3.5M16 25.5V29M3 16h3.5M25.5 16H29M6.8 6.8l2.5 2.5M22.7 22.7l2.5 2.5M6.8 25.2l2.5-2.5M22.7 9.3l2.5-2.5" />
    </>
  ),
  storage: (
    <>
      <ellipse cx="16" cy="8" rx="11" ry="3.5" />
      <path d="M5 8v4.5c0 1.9 4.9 3.5 11 3.5s11-1.6 11-3.5V8M5 15v4.5c0 1.9 4.9 3.5 11 3.5s11-1.6 11-3.5V15M5 22v2.5C5 26.4 9.9 28 16 28s11-1.6 11-3.5V22" />
    </>
  ),
  alloy: (
    <>
      <circle cx="16" cy="16" r="13" />
      <circle cx="16" cy="16" r="3" />
      <path d="M16 13V5M18.9 15.1l7.6-2.5M17.8 18.4l4.7 6.5M14.2 18.4l-4.7 6.5M13.1 15.1L5.5 12.6" />
    </>
  ),
  steel: (
    <>
      <circle cx="16" cy="16" r="9" />
      <circle cx="16" cy="16" r="3" />
      <path d="M27.5 12A12 12 0 0 0 8 6.6M4.5 20A12 12 0 0 0 24 25.4" />
      <path d="M8 2.6v4h4M24 29.4v-4h-4" />
    </>
  ),
  puncture: (
    <>
      <path d="M4 22a12 12 0 0 1 24 0" />
      <path d="M8.5 22a7.5 7.5 0 0 1 15 0" />
      <path d="M4 22h4.5M23.5 22H28" />
      <path d="M19 6l-3 10" />
      <path d="M17.5 4.5l3 1" />
    </>
  ),
};

export function Services() {
  return (
    <section className={cls('section')} id="services" aria-labelledby="services-h">
      <div className={cls('sec-h')}>
        <span className={cls('n')}>05</span>
        <h2 id="services-h">Услуги</h2>
        <a className={cls('more')} href="#prices">
          Все услуги
          <Icon name="arr" className={cls('i')} />
        </a>
      </div>
      <div className={cls('svc')}>
        {SERVICES.map((s) => (
          <Link key={s.slug} className={cls('sv')} href={s.href}>
            <svg viewBox="0 0 32 32" aria-hidden="true">
              {ICONS[s.icon]}
            </svg>
            <h3>{s.title}</h3>
            <p>{s.text}</p>
            <div className={cls('pr')}>
              <span>
                от <b>{s.priceFrom} BYN</b>
              </span>
              <Icon name="arr" className={cls('i')} />
            </div>
          </Link>
        ))}
        <a className={cls('sv', 'all', 'only-m')} href="#prices">
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <path d="M6 8h20M6 16h20M6 24h12" />
          </svg>
          <h3>Все цены и услуги</h3>
          <div className={cls('pr')}>
            <span>прайс R13–R22</span>
            <Icon name="arr" className={cls('i')} />
          </div>
        </a>
      </div>
    </section>
  );
}
