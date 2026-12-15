import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { CONTACTS } from '@/data/contacts';
import { Icon, type IconName } from '@/components/Icon';
import { bindMany } from '@/lib/cx';
import ui from '@/styles/ui.module.css';
import svc from './service.module.css';

const cls = bindMany(ui, svc);

export interface Fact {
  icon: IconName;
  title: string;
  text: string;
}

interface HeroProps {
  crumb: string;
  titleLines: string[];
  lead: string;
  ctaLabel: string;
  ctaHref: string;
  facts: Fact[];
  visual: { badgeLabel: string; badge: string; title: string; sub: string };
}

/** Общая шапка SEO-страницы услуги: крошки, H1, кнопки, 4 факта и колесо с карточкой справа. */
export function ServiceHero({
  crumb,
  titleLines,
  lead,
  ctaLabel,
  ctaHref,
  facts,
  visual,
}: HeroProps) {
  return (
    <div className={cls('hero')}>
      <div>
        <nav className={cls('crumbs')} aria-label="Хлебные крошки">
          <Link href="/">Главная</Link>
          <span>/</span>
          <Link href="/#services">Услуги</Link>
          <span>/</span>
          <span className={cls('crumb-now')}>{crumb}</span>
        </nav>
        <div className={cls('eyebrow')}>
          <b>М</b>Минск · ст. м. {CONTACTS.metro}
        </div>
        <h1 className={cls('h1')}>
          {titleLines.map((line, i) => (
            <span key={line}>
              {line}
              {i < titleLines.length - 1 && <br />}
            </span>
          ))}
        </h1>
        <p className={cls('lead')}>{lead}</p>
        <div className={cls('hero-cta')}>
          <a className={cls('btn-acc')} href={ctaHref}>
            {ctaLabel}
            <Icon name="arr" className={cls('i')} />
          </a>
          <a
            className={cls('route-btn', 'lg')}
            href={CONTACTS.routeHref}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon name="nav" className={cls('i')} />
            Построить маршрут
            <span className={cls('go')}>
              <Icon name="arr" className={cls('i')} />
            </span>
          </a>
        </div>
        <div className={cls('facts')}>
          {facts.map((f) => (
            <div key={f.title} className={cls('fact')}>
              <Icon name={f.icon} className={cls('i')} />
              <span>
                <b>{f.title}</b>
                {f.text}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className={cls('vis')}>
        <div className={cls('ph-w')}>
          <Image
            src="/img/a-wheel-lift.jpg"
            alt="Колесо с низкопрофильной шиной на кованом диске"
            width={1280}
            height={720}
            sizes="640px"
            priority
          />
        </div>
        <div className={cls('tagc')}>
          <div className={cls('cellb')}>
            <small>{visual.badgeLabel}</small>
            <b>{visual.badge}</b>
          </div>
          <div className={cls('tt')}>{visual.title}</div>
          <div className={cls('ts')}>{visual.sub}</div>
        </div>
      </div>
    </div>
  );
}

export function TreadTrace() {
  return (
    <div className={cls('trace')} aria-hidden="true">
      <svg>
        <defs>
          <pattern id="tread-svc" width="22" height="56" patternUnits="userSpaceOnUse">
            <polygon points="1,3 9,3 17,25 9,25" fill="#262B31" />
            <polygon points="9,31 17,31 9,53 1,53" fill="#262B31" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#tread-svc)" />
      </svg>
    </div>
  );
}

export function Section({
  n,
  title,
  id,
  more,
  children,
  first,
}: {
  n: string;
  title: string;
  id?: string;
  more?: ReactNode;
  children: ReactNode;
  first?: boolean;
}) {
  return (
    <section
      className={cls('section', first && 'first')}
      id={id}
      aria-labelledby={`${id ?? 's' + n}-h`}
    >
      <div className={cls('sec-h')}>
        <span className={cls('n')}>{n}</span>
        <h2 id={`${id ?? 's' + n}-h`}>{title}</h2>
        {more && <span className={cls('more')}>{more}</span>}
      </div>
      {children}
    </section>
  );
}

export interface Step {
  icon: ReactNode;
  title: string;
  text: string;
  tm: string;
}

export function Steps({ steps }: { steps: Step[] }) {
  return (
    <div className={cls('steps')}>
      {steps.map((s, i) => (
        <div key={s.title} className={cls('stp')}>
          <div className={cls('top')}>
            <svg viewBox="0 0 32 32" aria-hidden="true">
              {s.icon}
            </svg>
            <span className={cls('num')}>{i + 1}</span>
          </div>
          <h3>{s.title}</h3>
          <p>{s.text}</p>
          <div className={cls('tm')}>{s.tm}</div>
        </div>
      ))}
    </div>
  );
}

export function Footnote({ children }: { children: ReactNode }) {
  return (
    <p className={cls('foot-n')}>
      <i>*</i>
      {children}
    </p>
  );
}

export function JsonLd({ data }: { data: object }) {
  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }} />
  );
}

/** Schema.org Service от ВиАвто-Сервис (AutoRepair) для SEO-страницы услуги. */
export function serviceSchema(p: {
  name: string;
  description: string;
  path: string;
  priceFrom?: number;
  offers?: { name: string; price: number }[];
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: p.name,
    description: p.description,
    url: `https://viauto.by${p.path}`,
    serviceType: p.name,
    areaServed: { '@type': 'City', name: 'Минск' },
    provider: {
      '@type': 'AutoRepair',
      name: 'ВиАвто-Сервис',
      telephone: '+375291067411',
      address: {
        '@type': 'PostalAddress',
        addressLocality: 'Минск',
        addressCountry: 'BY',
        streetAddress: 'у ТЦ МОМО',
      },
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: '5.0',
        reviewCount: CONTACTS.reviewCount,
        bestRating: '5',
      },
    },
    ...(p.offers
      ? {
          hasOfferCatalog: {
            '@type': 'OfferCatalog',
            name: p.name,
            itemListElement: p.offers.map((o) => ({
              '@type': 'Offer',
              priceCurrency: 'BYN',
              price: o.price,
              itemOffered: { '@type': 'Service', name: o.name },
            })),
          },
        }
      : {}),
  };
}

/** Для страниц SEO: openGraph и canonical в одном месте. */
export function seoMeta(path: string, title: string, description: string) {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: 'website' as const,
      locale: 'ru_BY',
      url: path,
      siteName: 'ВиАвто-Сервис',
      title,
      description,
      images: [{ url: '/img/a-wheel-lift.jpg', width: 1200, height: 800, alt: title }],
    },
  };
}
