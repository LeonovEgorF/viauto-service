'use client';

import { useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import type { Radius } from '@/types/viauto';
import { BUNDLE_PROMO, PRICE_MATRIX, RADII, storagePrice } from '@/data/pricing';
import { CONTACTS } from '@/data/contacts';
import { isValidPhone, phoneDigits } from '@/lib/phone';
import { saveLead } from '@/lib/storage';
import { Icon } from '@/components/Icon';
import { PhoneField } from '@/components/PhoneField';
import { bindMany } from '@/lib/cx';
import ui from '@/styles/ui.module.css';
import svc from '@/components/service/service.module.css';

const cls = bindMany(ui, svc);
const BUNDLE_PERCENT = 5;

export function StorageRequest() {
  const [onRims, setOnRims] = useState(false);
  const [radius, setRadius] = useState<Radius>(17);
  const [monthly, setMonthly] = useState(false);
  const [bundle, setBundle] = useState(true);
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const calc = useMemo(() => {
    const p = storagePrice(radius);
    const storage = monthly ? (onRims ? p.monthRims : p.monthTires) : onRims ? p.rims : p.tires;
    const mount = bundle ? PRICE_MATRIX.sedan[radius] : 0;
    const discount = bundle ? Math.round(((storage + mount) * BUNDLE_PERCENT) / 100) : 0;
    return { storage, mount, discount, total: storage + mount - discount };
  }, [onRims, radius, monthly, bundle]);

  const zapisHref = `/zapis?${new URLSearchParams({
    car: 'sedan',
    radius: String(radius),
    addons: 'storage',
    ...(bundle ? { promo: BUNDLE_PROMO } : {}),
  }).toString()}`;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!isValidPhone(phone)) {
      setError('Номер в формате +375 (29) 123-45-67');
      return;
    }
    setError('');
    saveLead({
      id: `L-${Date.now()}`,
      kind: 'storage',
      phone: '+' + phoneDigits(phone),
      payload: { radius, onRims, monthly, bundle, total: calc.total },
      createdAt: new Date().toISOString(),
    });
    setSent(true);
  };

  const termTitle = monthly ? 'Помесячно' : 'Сезон';

  return (
    <div className={cls('req')}>
      <div className={cls('card')}>
        {sent ? (
          <div className={cls('ok-lead')} aria-live="polite">
            <span className={cls('pill', 'ok')}>
              <i className={cls('dot')} />
              Заявка принята
            </span>
            <h3>Перезвоним на {phone} в рабочее время</h3>
            <p>
              Подтвердим состав комплекта и цену, а время приёмки выберем вместе. Можно сразу занять
              окно: для связки с переобувкой это быстрее.
            </p>
            <div className={cls('cfg')}>
              <span>{onRims ? 'В сборе' : 'Без дисков'}</span>
              <span className={cls('hl')}>R{radius}</span>
              <span>{termTitle}</span>
              {bundle && <span>{BUNDLE_PROMO}</span>}
            </div>
            <div className={cls('ok-btns')}>
              <Link className={cls('btn-acc')} href={zapisHref}>
                Перейти к выбору времени
                <Icon name="arr" className={cls('i')} />
              </Link>
              <button type="button" className={cls('btn-sm')} onClick={() => setSent(false)}>
                Изменить заявку
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} noValidate>
            <div className={cls('blk')}>
              <div className={cls('step-h')}>
                <span className={cls('n')}>01</span>
                <span className={cls('l')}>Что хранить</span>
              </div>
              <div className={cls('seg')} role="radiogroup" aria-label="Что хранить">
                <button
                  type="button"
                  role="radio"
                  aria-checked={!onRims}
                  className={cls(!onRims && 'on')}
                  onClick={() => setOnRims(false)}
                >
                  <span>
                    <b>Шины без дисков</b>
                    <small>
                      {monthly
                        ? `${storagePrice(radius).monthTires} BYN в месяц*`
                        : `${storagePrice(radius).tires} BYN за сезон*`}
                    </small>
                  </span>
                  <span className={cls('radio')} />
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={onRims}
                  className={cls(onRims && 'on')}
                  onClick={() => setOnRims(true)}
                >
                  <span>
                    <b>Колёса в сборе</b>
                    <small>
                      {monthly
                        ? `${storagePrice(radius).monthRims} BYN в месяц*`
                        : `${storagePrice(radius).rims} BYN за сезон*`}
                    </small>
                  </span>
                  <span className={cls('radio')} />
                </button>
              </div>
            </div>
            <div className={cls('blk')}>
              <div className={cls('step-h')}>
                <span className={cls('n')}>02</span>
                <span className={cls('l')}>Радиус колёс</span>
                <span className={cls('r', 'only-d')}>маркировка на боковине: 215/60 R17</span>
              </div>
              <div className={cls('rad-grid')} role="group" aria-label="Радиус колёс">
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
                <span className={cls('l')}>Срок</span>
              </div>
              <div className={cls('seg')} role="radiogroup" aria-label="Срок">
                <button
                  type="button"
                  role="radio"
                  aria-checked={!monthly}
                  className={cls(!monthly && 'on')}
                  onClick={() => setMonthly(false)}
                >
                  <span>
                    <b>Сезон, 6 месяцев</b>
                    <small>до 15.05.2027</small>
                  </span>
                  <span className={cls('radio')} />
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={monthly}
                  className={cls(monthly && 'on')}
                  onClick={() => setMonthly(true)}
                >
                  <span>
                    <b>Помесячно</b>
                    <small>продлевается каждый месяц</small>
                  </span>
                  <span className={cls('radio')} />
                </button>
              </div>
              <button
                type="button"
                role="checkbox"
                aria-checked={bundle}
                className={cls('addon', bundle && 'on')}
                onClick={() => setBundle((v) => !v)}
              >
                <span className={cls('box', bundle && 'on')}>
                  {bundle && <Icon name="chk" className={cls('i')} />}
                </span>
                <span>
                  Добавить сезонную переобувку
                  <small>снимем комплект и сразу уберём на склад · код {BUNDLE_PROMO}</small>
                </span>
                <span className={cls('p')}>связка −{BUNDLE_PERCENT}%</span>
              </button>
            </div>
            <div className={cls('blk')}>
              <div className={cls('step-h')}>
                <span className={cls('n')}>04</span>
                <span className={cls('l')}>Куда перезвонить</span>
              </div>
              <div className={cls('f2')}>
                <PhoneField id="st-phone" value={phone} onChange={setPhone} error={error} />
                <button type="submit" className={cls('btn-acc')}>
                  Оставить заявку
                  <Icon name="arr" className={cls('i')} />
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      <div className={cls('sum', 'req-s')}>
        <div className={cls('sum-top')}>
          <div className={cls('sum-k')}>
            <span>{bundle ? 'Связка: переобувка + хранение' : 'Хранение комплекта'}</span>
            {bundle && <span className={cls('code')}>{BUNDLE_PROMO}</span>}
          </div>
          <div className={cls('cfg')}>
            <span>{onRims ? 'В сборе' : 'Без дисков'}</span>
            <span className={cls('hl')}>R{radius}</span>
            <span>{termTitle}</span>
          </div>
          <div className={cls('price')} aria-live="polite">
            <span className={cls('pwrap')}>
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
            <span>Хранение, {monthly ? '1-й месяц' : 'сезон'}</span>
            <span className={cls('q')}>4 шт</span>
            <span className={cls('dots')} />
            <b>{calc.storage}</b>
          </div>
          {bundle && (
            <div className={cls('est-row')}>
              <span>Шиномонтаж, легковая R{radius}</span>
              <span className={cls('q')}>4 колеса</span>
              <span className={cls('dots')} />
              <b>{calc.mount}</b>
            </div>
          )}
          {bundle && (
            <div className={cls('est-row', 'neg')}>
              <span>Скидка на связку</span>
              <span className={cls('q')}>−{BUNDLE_PERCENT}%</span>
              <span className={cls('dots')} />
              <b>−{calc.discount}</b>
            </div>
          )}
          <div className={cls('est-row', 'tot')}>
            <span>Итого</span>
            <span className={cls('dots')} />
            <b>{calc.total}</b>
          </div>
        </div>
        {sent ? (
          <Link className={cls('cta')} href={zapisHref}>
            Перейти к выбору времени
            <Icon name="arr" className={cls('i')} />
          </Link>
        ) : (
          <button
            type="button"
            className={cls('cta')}
            onClick={() => document.getElementById('st-phone')?.focus()}
          >
            Оставить заявку на хранение
            <Icon name="arr" className={cls('i')} />
          </button>
        )}
        <p className={cls('fine')}>
          <Icon name="info" className={cls('i')} />
          <span>Итоговая цена считается по фактическому радиусу и типу авто</span>
        </p>
        <p className={cls('call')}>
          Только позвонить: <a href={CONTACTS.phoneHref}>{CONTACTS.phone}</a>
        </p>
      </div>
    </div>
  );
}
