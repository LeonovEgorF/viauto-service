'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PRICE_MATRIX, RADII, discPrice, storagePrice } from '@/data/pricing';
import { HOME_FAQ } from '@/data/services';
import { Icon } from '@/components/Icon';
import { bindStyles } from '@/lib/cx';
import { useCalculator } from './CalculatorContext';
import styles from '../page.module.css';

const cls = bindStyles(styles);

type Tab = 'tires' | 'discs' | 'storage';

const TABS: { id: Tab; title: string }[] = [
  { id: 'tires', title: 'Шиномонтаж' },
  { id: 'discs', title: 'Диски' },
  { id: 'storage', title: 'Хранение' },
];

export function PricesFaq() {
  const { state, setRadius } = useCalculator();
  const [tab, setTab] = useState<Tab>('tires');
  const [openFaq, setOpenFaq] = useState(0);

  return (
    <section className={cls('section')} id="prices" aria-labelledby="prices-h">
      <div className={cls('sec-h')}>
        <span className={cls('n')}>06</span>
        <h2 id="prices-h">Цены по радиусам</h2>
        <Link className={cls('more')} href="/yurlicam">
          Для юрлиц: безнал и договор
          <Icon name="arr" className={cls('i')} />
        </Link>
      </div>
      <div className={cls('pf')}>
        <div>
          <div className={cls('tabs')} role="tablist">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                className={cls(tab === t.id && 'on')}
                onClick={() => setTab(t.id)}
              >
                {t.title}
              </button>
            ))}
          </div>
          <table className={cls('table')}>
            {tab === 'tires' && (
              <>
                <caption className="visually-hidden">Комплекс шиномонтажа за 4 колеса, BYN</caption>
                <thead>
                  <tr>
                    <th scope="col">Радиус</th>
                    <th scope="col">Легковая</th>
                    <th scope="col">Кроссовер</th>
                    <th scope="col">Внедорожник</th>
                    <th scope="col" className={cls('hide-m')}>
                      Микроавтобус
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {RADII.map((r) => (
                    <tr
                      key={r}
                      className={cls(state.radius === r && 'on')}
                      onClick={() => setRadius(r)}
                    >
                      <td>R{r}</td>
                      <td>{PRICE_MATRIX.sedan[r]}</td>
                      <td>{PRICE_MATRIX.crossover[r]}</td>
                      <td>{PRICE_MATRIX.suv[r]}</td>
                      <td className={cls('hide-m')}>{PRICE_MATRIX.minibus[r]}</td>
                    </tr>
                  ))}
                </tbody>
              </>
            )}
            {tab === 'discs' && (
              <>
                <caption className="visually-hidden">Правка и раскатка за 1 диск, BYN</caption>
                <thead>
                  <tr>
                    <th scope="col">Радиус</th>
                    <th scope="col">Правка литого</th>
                    <th scope="col">Раскатка стального</th>
                  </tr>
                </thead>
                <tbody>
                  {RADII.map((r) => (
                    <tr key={r} className={cls(state.radius === r && 'on')}>
                      <td>R{r}</td>
                      <td>от {discPrice(r).alloy}</td>
                      <td>от {discPrice(r).steel}</td>
                    </tr>
                  ))}
                </tbody>
              </>
            )}
            {tab === 'storage' && (
              <>
                <caption className="visually-hidden">Хранение комплекта за сезон, BYN</caption>
                <thead>
                  <tr>
                    <th scope="col">Радиус</th>
                    <th scope="col">Шины</th>
                    <th scope="col">На дисках</th>
                  </tr>
                </thead>
                <tbody>
                  {RADII.map((r) => (
                    <tr key={r} className={cls(state.radius === r && 'on')}>
                      <td>R{r}</td>
                      <td>{storagePrice(r).tires}</td>
                      <td>{storagePrice(r).rims}</td>
                    </tr>
                  ))}
                </tbody>
              </>
            )}
          </table>
          <div className={cls('store-row')}>
            <span>Хранение комплекта, сезон</span>
            <span>
              шины <b>80 BYN</b> · на дисках <b>100 BYN</b>
            </span>
          </div>
        </div>

        <div className={cls('faq')} id="faq">
          {HOME_FAQ.map((item, i) => {
            const open = openFaq === i;
            return (
              <div key={item.q} className={cls('qa')}>
                <button
                  type="button"
                  className={cls('q')}
                  aria-expanded={open}
                  aria-controls={`faq-${i}`}
                  onClick={() => setOpenFaq(open ? -1 : i)}
                >
                  {item.q}
                  <Icon name="chev" className={cls('i', open && 'up')} />
                </button>
                {open && (
                  <div className={cls('a')} id={`faq-${i}`}>
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
