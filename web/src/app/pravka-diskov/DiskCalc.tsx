'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { Radius } from '@/types/viauto';
import { RADII, discPrice } from '@/data/pricing';
import { CONTACTS } from '@/data/contacts';
import { Icon } from '@/components/Icon';
import { bindMany } from '@/lib/cx';
import ui from '@/styles/ui.module.css';
import svc from '@/components/service/service.module.css';

const cls = bindMany(ui, svc);
type Kind = 'alloy' | 'steel';

export function DiskCalc() {
  const [kind, setKind] = useState<Kind>('alloy');
  const [radius, setRadius] = useState<Radius>(17);
  const [count, setCount] = useState(1);

  const calc = useMemo(() => {
    const one = discPrice(radius)[kind];
    return { one, total: one * count };
  }, [kind, radius, count]);

  const href = `/zapis?${new URLSearchParams({
    car: 'sedan',
    radius: String(radius),
    addons: kind === 'alloy' ? 'alloyRepair' : 'steelRolling',
  }).toString()}`;
  const name = kind === 'alloy' ? 'Правка литого диска' : 'Раскатка стального диска';

  return (
    <div className={cls('req')}>
      <div className={cls('card')}>
        <div className={cls('blk')}>
          <div className={cls('step-h')}>
            <span className={cls('n')}>01</span>
            <span className={cls('l')}>Какой диск</span>
          </div>
          <div className={cls('seg')} role="radiogroup" aria-label="Тип диска">
            <button
              type="button"
              role="radio"
              aria-checked={kind === 'alloy'}
              className={cls(kind === 'alloy' && 'on')}
              onClick={() => setKind('alloy')}
            >
              <span>
                <b>Литой</b>
                <small>правка геометрии, от {discPrice(radius).alloy} BYN*</small>
              </span>
              <span className={cls('radio')} />
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={kind === 'steel'}
              className={cls(kind === 'steel' && 'on')}
              onClick={() => setKind('steel')}
            >
              <span>
                <b>Стальной</b>
                <small>раскатка, от {discPrice(radius).steel} BYN*</small>
              </span>
              <span className={cls('radio')} />
            </button>
          </div>
        </div>
        <div className={cls('blk')}>
          <div className={cls('step-h')}>
            <span className={cls('n')}>02</span>
            <span className={cls('l')}>Радиус дисков</span>
          </div>
          <div className={cls('rad-grid')} role="group" aria-label="Радиус дисков">
            {RADII.map((r) => (
              <button
                key={r}
                type="button"
                className={cls('rad', r === radius && 'on')}
                aria-pressed={r === radius}
                aria-label={`Радиус R${r}`}
                onClick={() => setRadius(r)}
              >
                <i>R</i>
                {r}
              </button>
            ))}
          </div>
        </div>
        <div className={cls('blk')}>
          <div className={cls('step-h')}>
            <span className={cls('n')}>03</span>
            <span className={cls('l')}>Сколько дисков</span>
            <span className={cls('r', 'only-d')}>от 1 до 4</span>
          </div>
          <div className={cls('stepper')}>
            <button
              type="button"
              aria-label="Меньше"
              disabled={count <= 1}
              onClick={() => setCount((c) => Math.max(1, c - 1))}
            >
              <Icon name="minus" className={cls('i')} />
            </button>
            <output aria-live="polite">{count}</output>
            <button
              type="button"
              aria-label="Больше"
              disabled={count >= 4}
              onClick={() => setCount((c) => Math.min(4, c + 1))}
            >
              <Icon name="plus" className={cls('i')} />
            </button>
          </div>
        </div>
      </div>

      <div className={cls('sum', 'req-s')}>
        <div className={cls('sum-top')}>
          <div className={cls('sum-k')}>
            <span>{name}</span>
            <span className={cls('code')}>СЕТ10</span>
          </div>
          <div className={cls('cfg')}>
            <span>{kind === 'alloy' ? 'Литой' : 'Стальной'}</span>
            <span className={cls('hl')}>R{radius}</span>
            <span>{count} шт</span>
          </div>
          <div className={cls('price')} aria-live="polite">
            <span className={cls('pwrap')}>
              <span className={cls('from')}>от</span>
              <b>{calc.total}</b>
              <span className={cls('byn')}>BYN</span>
            </span>
          </div>
        </div>
        <div className={cls('est')}>
          <div className={cls('est-h')}>
            <span>Смета</span>
            <span>BYN</span>
          </div>
          <div className={cls('est-row')}>
            <span>{name}</span>
            <span className={cls('q')}>
              {count} × от {calc.one}
            </span>
            <span className={cls('dots')} />
            <b>{calc.total}</b>
          </div>
          <div className={cls('est-row', 'neg')}>
            <span>С шиномонтажом по коду СЕТ10</span>
            <span className={cls('q')}>−10%</span>
            <span className={cls('dots')} />
            <b>−{Math.round(calc.total / 10)}</b>
          </div>
        </div>
        <Link className={cls('cta')} href={href}>
          Записаться на правку
          <Icon name="arr" className={cls('i')} />
        </Link>
        <p className={cls('fine')}>
          <Icon name="info" className={cls('i')} />
          <span>
            Точную цену скажем после диагностики на стенде, до начала работы и только с вашего
            согласия
          </span>
        </p>
        <p className={cls('call')}>
          Вопрос по диску? <a href={CONTACTS.phoneHref}>{CONTACTS.phone}</a>
        </p>
      </div>
    </div>
  );
}
