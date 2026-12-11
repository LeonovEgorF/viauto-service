'use client';

import { Icon } from '@/components/Icon';
import { bindStyles } from '@/lib/cx';
import { useCalculator } from './CalculatorContext';
import styles from '../page.module.css';

const cls = bindStyles(styles);

export function Promos() {
  const { state, applyPromoFromCard } = useCalculator();
  const isActive = (code: string) => state.promoCode === code;

  return (
    <section className={cls('section')} aria-labelledby="promos-h">
      <div className={cls('sec-h')}>
        <span className={cls('n')}>04</span>
        <h2 id="promos-h">Акции и связки</h2>
        <a className={cls('more')} href="#faq">
          Все условия
          <Icon name="arr" className={cls('i')} />
        </a>
      </div>
      <div className={cls('promos')}>
        <button
          type="button"
          className={cls('pc', 'feat', isActive('ХРАНЕНИЕ5') && 'picked')}
          onClick={() => applyPromoFromCard('ХРАНЕНИЕ5')}
        >
          <span className={cls('row')}>
            <span className={cls('big')}>
              <em>−5%</em>
            </span>
            <span className={cls('code')}>ХРАНЕНИЕ5</span>
          </span>
          <span className={cls('pc-h')}>Переобувка + хранение</span>
          <span className={cls('pc-t')}>
            Переобуваем и сразу забираем снятый комплект на склад. Фото колёс при приёмке, ячейка за
            вами до следующего сезона
          </span>
          <span className={cls('meta')}>
            <span>на весь комплекс</span>
            <span>до 30.04.2027</span>
          </span>
        </button>
        <button
          type="button"
          className={cls('pc', isActive('СЕТ10') && 'picked')}
          onClick={() => applyPromoFromCard('СЕТ10')}
        >
          <span className={cls('big')}>−10%</span>
          <span className={cls('pc-h')}>Правка и раскатка дисков</span>
          <span className={cls('pc-t')}>При заказе вместе с комплексным шиномонтажом</span>
          <span className={cls('meta')}>
            <span>литые и стальные</span>
            <span>код СЕТ10</span>
          </span>
        </button>
        <button
          type="button"
          className={cls('pc', isActive('ПОСТОЯННЫЙ7') && 'picked')}
          onClick={() => applyPromoFromCard('ПОСТОЯННЫЙ7')}
        >
          <span className={cls('big')}>−7%</span>
          <span className={cls('pc-h')}>Сезонная скидка постоянным</span>
          <span className={cls('pc-t')}>Узнаём по номеру телефона, скидка видна в кабинете</span>
          <span className={cls('meta')}>
            <span>со второго визита</span>
            <span>код ПОСТОЯННЫЙ7</span>
          </span>
        </button>
      </div>
    </section>
  );
}
