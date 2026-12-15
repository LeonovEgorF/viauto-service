import { CONTACTS } from '@/data/contacts';
import { Icon } from '@/components/Icon';
import { bindStyles } from '@/lib/cx';
import styles from '../page.module.css';

const cls = bindStyles(styles);

/** Лёгкая схема проезда вместо тяжёлой интерактивной карты (карта подгрузится по клику на этапе 2). */
function MapScheme() {
  return (
    <svg
      viewBox="0 0 640 400"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label="Схема проезда: въезд со стороны парковки ТЦ МОМО, рядом ст. м. Могилёвская"
    >
      <rect width="640" height="400" fill="#121417" />
      <g fill="#171A1E">
        <rect x="24" y="24" width="150" height="110" rx="4" />
        <rect x="24" y="170" width="150" height="90" rx="4" />
        <rect x="24" y="296" width="150" height="90" rx="4" />
        <rect x="470" y="24" width="150" height="80" rx="4" />
        <rect x="470" y="300" width="70" height="86" rx="4" />
        <rect x="550" y="300" width="70" height="86" rx="4" />
        <rect x="230" y="300" width="96" height="86" rx="4" />
        <rect x="336" y="300" width="94" height="86" rx="4" />
        <rect x="470" y="170" width="60" height="60" rx="4" />
      </g>
      <rect
        x="230"
        y="40"
        width="200"
        height="150"
        rx="6"
        fill="#1D2126"
        stroke="rgba(236,237,238,.14)"
      />
      <text x="330" y="112" textAnchor="middle" fontFamily="Oswald" fontSize="22" fill="#A4A9AF">
        ТЦ МОМО
      </text>
      <text
        x="330"
        y="134"
        textAnchor="middle"
        fontFamily="JetBrains Mono"
        fontSize="11"
        fill="#6F757C"
      >
        парковка ТЦ
      </text>
      <g stroke="#23282E" strokeWidth="18" fill="none">
        <path d="M0 152H640" />
        <path d="M200 0V400" />
        <path d="M450 0V400" />
      </g>
      <g stroke="#2A3036" strokeWidth="30" fill="none">
        <path d="M0 278H640" />
      </g>
      <path d="M0 278H640" stroke="#121417" strokeWidth="1" strokeDasharray="10 10" />
      <text x="40" y="270" fontFamily="Onest" fontSize="11" fill="#6F757C">
        проспект
      </text>
      <circle cx="560" cy="248" r="13" fill="none" stroke="#A4A9AF" strokeWidth="1.5" />
      <text x="560" y="253" textAnchor="middle" fontFamily="Onest" fontSize="13" fill="#ECEDEE">
        М
      </text>
      <text x="560" y="230" textAnchor="middle" fontFamily="Onest" fontSize="11" fill="#6F757C">
        Могилёвская
      </text>
      <rect x="232" y="212" width="120" height="40" rx="4" fill="#1D2126" stroke="#F5B400" />
      <text x="292" y="237" textAnchor="middle" fontFamily="Oswald" fontSize="15" fill="#ECEDEE">
        ВиАвто
      </text>
      <path
        d="M640 278H366c-10 0-14-6-14-14v-10"
        stroke="#F5B400"
        strokeWidth="9"
        fill="none"
        strokeDasharray="3 4"
        opacity=".9"
      />
      <path
        d="M346 254l6-8 6 8"
        stroke="#F5B400"
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <text x="372" y="254" fontFamily="JetBrains Mono" fontSize="11" fill="#F5B400">
        въезд со стороны ТЦ
      </text>
    </svg>
  );
}

export function Geo() {
  return (
    <section className={cls('section')} id="contacts" aria-labelledby="geo-h">
      <div className={cls('sec-h')}>
        <span className={cls('n')}>08</span>
        <h2 id="geo-h">Как добраться</h2>
      </div>
      <div className={cls('geo')}>
        <a
          className={cls('map')}
          href={CONTACTS.routeHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Открыть маршрут в Яндекс Картах"
        >
          <MapScheme />
        </a>
        <div className={cls('info')}>
          <div className={cls('addr')}>
            {CONTACTS.address}
            <span>{CONTACTS.addressNote}</span>
          </div>
          <div className={cls('hours')}>
            <div>
              <span>{CONTACTS.hours.season.label}</span>
              <b>{CONTACTS.hours.season.value}</b>
            </div>
            <div>
              <span>{CONTACTS.hours.regular.label}</span>
              <b>{CONTACTS.hours.regular.value}</b>
            </div>
            <div>
              <span>Телефон</span>
              <b>
                <a href={CONTACTS.phoneHref}>{CONTACTS.phone}</a>
              </b>
            </div>
          </div>
          <div className={cls('contacts')}>
            <a
              className={cls('btn-acc')}
              href={CONTACTS.routeHref}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Icon name="pin" className={cls('i')} />
              Построить маршрут
            </a>
            <a
              className={cls('btn-sec')}
              href={CONTACTS.telegram}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Icon name="tg" className={cls('i')} />
              Telegram-бот
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
