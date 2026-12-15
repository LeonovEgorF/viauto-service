import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { bindStyles } from '@/lib/cx';
import { CalculatorProvider } from './_home/CalculatorContext';
import { Hero } from './_home/Hero';
import { Promos } from './_home/Promos';
import { Services } from './_home/Services';
import { PricesFaq } from './_home/PricesFaq';
import { Reviews } from './_home/Reviews';
import { Geo } from './_home/Geo';
import { DelayedPopup } from './_home/DelayedPopup';
import styles from './page.module.css';

const cls = bindStyles(styles);

function TreadTrace() {
  return (
    <div className={cls('trace')} aria-hidden="true">
      <svg>
        <defs>
          <pattern id="tread" width="22" height="56" patternUnits="userSpaceOnUse">
            <polygon points="1,3 9,3 17,25 9,25" fill="#262B31" />
            <polygon points="9,31 17,31 9,53 1,53" fill="#262B31" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#tread)" />
      </svg>
    </div>
  );
}

export default function HomePage() {
  return (
    <CalculatorProvider>
      <main className="wrap">
        <Hero />
        <p className={cls('booked')}>
          Уже записаны?
          <Link href="/cabinet">
            Перенести или отменить
            <Icon name="arr" className={cls('i')} />
          </Link>
        </p>
        <TreadTrace />
        <Promos />
        <Services />
        <PricesFaq />
        <Reviews />
        <Geo />
      </main>
      <DelayedPopup />
    </CalculatorProvider>
  );
}
