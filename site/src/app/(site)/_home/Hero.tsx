'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { ADDONS, CAR_TYPES, RADII, carTypeTitle } from '@/data/pricing';
import { CONTACTS } from '@/data/contacts';
import { NEAREST_SLOT_LABEL } from '@/data/slots';
import { Icon } from '@/components/Icon';
import { bindStyles } from '@/lib/cx';
import { CarIcon } from './CarIcons';
import { useCalculator } from './CalculatorContext';
import styles from '../page.module.css';

const cls = bindStyles(styles);

function RouteButton() {
  return (
    <a
      className={cls('route-btn')}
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
  );
}

export function Hero() {
  const { state, estimate, setCarType, setRadius, toggleAddon, setPromoCode, persist } =
    useCalculator();
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [promoInput, setPromoInput] = useState('');
  const carTitle = carTypeTitle(state.carType);
  const promo = estimate.promo;

  const onPromoSubmit = (e: FormEvent) => {
    e.preventDefault();
    setPromoCode(promoInput || null);
  };

  const promoValue = state.promoCode ?? promoInput;

  return (
    <div className={cls('hero')} id="calc">
      <div className={cls('titlebar')}>
        <div className={cls('eyebrow')}>
          <b>М</b>Минск · ст. м. {CONTACTS.metro}
        </div>
        <h1 className={cls('h1')}>
          Шиномонтаж в Минске
          <br className={cls('only-m')} /> у ТЦ МОМО
        </h1>
        <div className={cls('mrow')}>
          <div className={cls('status')}>
            <span>
              <i className={cls('dot')} />
              Открыто до <b>{CONTACTS.openUntil}</b>
            </span>
            <span>
              <span className={cls('only-d')}>Ближайшее окно:</span>
              <span className={cls('only-m')}>Окно:</span> <b>{NEAREST_SLOT_LABEL}</b>
            </span>
            <span className={cls('route-d')}>
              <RouteButton />
            </span>
            <span className={cls('route-m', 'only-m')}>
              <RouteButton />
            </span>
          </div>
          <div className={cls('m-wheel', 'only-m')}>
            <Image src="/img/a-wheel-lift.jpg" alt="" width={1280} height={720} sizes="290px" />
          </div>
        </div>
      </div>

      <div className={cls('calc')}>
        <div>
          <div className={cls('step-h')}>
            <span className={cls('n')}>01</span>
            <span className={cls('l')}>Тип авто</span>
          </div>
          <div className={cls('types')} role="group" aria-label="Тип авто">
            {CAR_TYPES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={cls('type', state.carType === t.id && 'on')}
                aria-pressed={state.carType === t.id}
                onClick={() => setCarType(t.id)}
              >
                <CarIcon type={t.id} />
                <span>{t.title}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className={cls('step-h')}>
            <span className={cls('n')}>02</span>
            <span className={cls('l')}>Радиус колёс</span>
            <span className={cls('r', 'only-d')}>маркировка на боковине: 225/45 R17</span>
          </div>
          <div className={cls('radii')} role="group" aria-label="Радиус колёс">
            {RADII.map((r) => (
              <button
                key={r}
                type="button"
                className={cls('rad', state.radius === r && 'on')}
                aria-pressed={state.radius === r}
                aria-label={`Радиус R${r}`}
                onClick={() => setRadius(r)}
              >
                <i>R</i>
                {r}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className={cls('step-h', 'step-x')}>
            <span className={cls('n')}>03</span>
            <span className={cls('l')}>Дополнительно</span>
            <span className={cls('r', 'only-d')}>добавляют время и цену</span>
          </div>
          <div className={cls('extras', extrasOpen && 'open')} id="extras">
            {ADDONS.map((a) => {
              const on = state.addons.includes(a.id);
              return (
                <button
                  key={a.id}
                  type="button"
                  className={cls('ex', a.wide && 'ex-d', on && 'on')}
                  aria-pressed={on}
                  onClick={() => toggleAddon(a.id)}
                >
                  <span className={cls('box')}>
                    {on && <Icon name="chk" className={cls('chk')} />}
                  </span>
                  <span>
                    {a.title}
                    <small>{a.note}</small>
                  </span>
                  <span className={cls('p')}>{a.isFrom ? `от ${a.price}` : `+${a.price}`} BYN</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className={cls('extras-m', 'only-m')}
            aria-expanded={extrasOpen}
            aria-controls="extras"
            onClick={() => setExtrasOpen((v) => !v)}
          >
            <Icon name={extrasOpen ? 'minus' : 'plus'} className={cls('i')} />
            {extrasOpen ? 'Скрыть доп. услуги' : 'Добавить доп. услуги'}
            <span className={cls('p')}>
              {state.addons.length
                ? `выбрано ${state.addons.length} из ${ADDONS.length}`
                : `${ADDONS.length} опций`}
            </span>
          </button>
        </div>

        <div className={cls('calc-foot')}>
          <span>В комплекс входит</span>
          <span className={cls('spec')}>снятие и установка · монтаж · балансировка · 4 колеса</span>
        </div>
      </div>

      <aside className={cls('side')} aria-label="Итог и запись">
        <Image
          className={cls('photo')}
          src="/img/a-wheel-lift.jpg"
          alt="Колесо с низкопрофильной шиной на кованом диске"
          width={1280}
          height={720}
          sizes="760px"
          priority
        />
        <div className={cls('stamp')} aria-live="polite">
          <span>Ваш размер</span>
          <b>R{state.radius}</b>
          <span>{carTitle.toLowerCase()}</span>
          <span>4 колеса</span>
        </div>

        <div className={cls('sum')}>
          <div className={cls('sum-top')}>
            <div className={cls('sum-k')}>
              <span>Комплекс: шиномонтаж</span>
              <span className={cls('time')}>~{estimate.minutes} мин</span>
            </div>
            <div className={cls('cfg')}>
              <span>{carTitle}</span>
              <span className={cls('hl')}>R{state.radius}</span>
              <span>4 колеса</span>
            </div>
            <div className={cls('price')} aria-live="polite">
              <span className={cls('pwrap')}>
                {estimate.isFrom && <span className={cls('from')}>от</span>}
                <b>{estimate.total}</b>
                <span className={cls('byn')}>BYN</span>
              </span>
            </div>
          </div>

          <div className={cls('est')}>
            <div className={cls('est-h')}>
              <span>Смета</span>
              <span>BYN</span>
            </div>
            {[...estimate.base, ...estimate.addons].map((line) => (
              <div
                key={line.id}
                className={cls('est-row', estimate.addons.includes(line) && 'add')}
              >
                <span>{line.title}</span>
                {line.note && <span className={cls('q')}>{line.note}</span>}
                <span className={cls('dots')} />
                <b>{line.amount}</b>
              </div>
            ))}
            {promo.kind === 'applied' && (
              <div className={cls('est-row', 'disc')}>
                <span>Скидка {promo.code}</span>
                <span className={cls('q')}>−{promo.percent}%</span>
                <span className={cls('dots')} />
                <b>−{promo.amount}</b>
              </div>
            )}
          </div>

          <form className={cls('promo')} onSubmit={onPromoSubmit}>
            <div>
              <Icon name="tag" className={cls('i', 'tag')} />
              <label htmlFor="promo" className="visually-hidden">
                Промокод
              </label>
              <input
                id="promo"
                value={promoValue}
                placeholder="Промокод"
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => {
                  setPromoInput(e.target.value);
                  if (state.promoCode) setPromoCode(null);
                }}
              />
            </div>
            {state.promoCode ? (
              <button
                type="button"
                onClick={() => {
                  setPromoCode(null);
                  setPromoInput('');
                }}
              >
                Убрать
              </button>
            ) : (
              <button type="submit">Применить</button>
            )}
          </form>
          {promo.kind === 'needsAddon' && <p className={cls('promo-msg')}>{promo.hint}</p>}
          {promo.kind === 'unknown' && (
            <p className={cls('promo-msg')}>Такого кода нет. Проверьте написание</p>
          )}

          <Link className={cls('cta')} href="/zapis" onClick={persist}>
            Записаться на время
            <Icon name="arr" className={cls('i')} />
          </Link>
          <div className={cls('near')}>
            <div className={cls('slot')}>
              <Icon name="clock" className={cls('i')} />
              <span>
                Ближайшее время: <b>{NEAREST_SLOT_LABEL}</b>
              </span>
            </div>
            <div className={cls('nlinks', 'only-d')}>
              <a href={CONTACTS.telegram} target="_blank" rel="noopener noreferrer">
                <Icon name="tg" className={cls('i')} />
                Telegram
              </a>
              <a href={CONTACTS.phoneHref}>
                <Icon name="ph" className={cls('i')} />
                Позвонить
              </a>
            </div>
          </div>
          <p className={cls('fine')}>
            <Icon name="info" className={cls('i')} />
            <span>Итоговая цена считается по фактическому радиусу и типу авто</span>
          </p>
        </div>
      </aside>
    </div>
  );
}
