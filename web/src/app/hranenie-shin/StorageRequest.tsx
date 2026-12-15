'use client';

import { useState, type FormEvent } from 'react';
import { CONTACTS } from '@/data/contacts';
import { isValidPhone, phoneDigits } from '@/lib/phone';
import { saveLead } from '@/lib/storage';
import { Icon } from '@/components/Icon';
import { PhoneField } from '@/components/PhoneField';
import { bindMany } from '@/lib/cx';
import ui from '@/styles/ui.module.css';
import svc from '@/components/service/service.module.css';

const cls = bindMany(ui, svc);

interface Dropoff {
  name: string;
  phone: string;
  brand: string;
  size: string;
}

export function StorageRequest() {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [brand, setBrand] = useState('');
  const [size, setSize] = useState('');
  const [errors, setErrors] = useState<Partial<Record<keyof Dropoff, string>>>({});
  const [sent, setSent] = useState<Dropoff | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Partial<Record<keyof Dropoff, string>> = {};
    if (name.trim().length < 2) next.name = 'Как к вам обращаться?';
    if (!isValidPhone(phone)) next.phone = 'Номер в формате +375 (29) 123-45-67';
    if (brand.trim().length < 2) next.brand = 'Укажите марку шин';
    if (size.trim().length < 2) next.size = 'Укажите размер, например 215/60 R17';
    setErrors(next);
    if (Object.keys(next).length) return;

    const dropoff = {
      name: name.trim(),
      phone,
      brand: brand.trim(),
      size: size.trim(),
    };
    saveLead({
      id: `L-${Date.now()}`,
      kind: 'storage',
      phone: '+' + phoneDigits(phone),
      payload: { name: dropoff.name, brand: dropoff.brand, size: dropoff.size },
      createdAt: new Date().toISOString(),
    });
    setSent(dropoff);
  };

  return (
    <div className={cls('req')}>
      <div className={cls('card')}>
        {sent ? (
          <div className={cls('ok-lead')} aria-live="polite">
            <span className={cls('pill', 'ok')}>
              <i className={cls('dot')} />
              Запись принята
            </span>
            <h3>Запись на сдачу принята</h3>
            <p>
              {sent.name}, подтверждение не нужно. Привезите {sent.brand}, размер {sent.size}, в
              часы работы. Отдельное время выбирать не нужно.
            </p>
            <div className={cls('cfg')}>
              <span>{sent.brand}</span>
              <span className={cls('hl')}>{sent.size}</span>
              <span>{sent.phone}</span>
            </div>
            <div className={cls('ok-btns')}>
              <button type="button" className={cls('btn-sm')} onClick={() => setSent(null)}>
                Изменить запись
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} noValidate>
            <div className={cls('blk')}>
              <div className={cls('step-h')}>
                <span className={cls('n')}>01</span>
                <span className={cls('l')}>Контакты</span>
              </div>
              <div className={cls('f3')}>
                <div className={cls('fld')}>
                  <label htmlFor="st-name">Имя</label>
                  <input
                    id="st-name"
                    className={cls('inp', errors.name && 'bad')}
                    value={name}
                    autoComplete="given-name"
                    placeholder="Как к вам обращаться"
                    onChange={(e) => setName(e.target.value)}
                  />
                  {errors.name && <p className={cls('err')}>{errors.name}</p>}
                </div>
                <PhoneField id="st-phone" value={phone} onChange={setPhone} error={errors.phone} />
              </div>
            </div>
            <div className={cls('blk')}>
              <div className={cls('step-h')}>
                <span className={cls('n')}>02</span>
                <span className={cls('l')}>Шины</span>
              </div>
              <div className={cls('f3')}>
                <div className={cls('fld')}>
                  <label htmlFor="st-brand">Марка шин</label>
                  <input
                    id="st-brand"
                    className={cls('inp', errors.brand && 'bad')}
                    value={brand}
                    placeholder="Например, Michelin"
                    onChange={(e) => setBrand(e.target.value)}
                  />
                  {errors.brand && <p className={cls('err')}>{errors.brand}</p>}
                </div>
                <div className={cls('fld')}>
                  <label htmlFor="st-size">Размер</label>
                  <input
                    id="st-size"
                    className={cls('inp', errors.size && 'bad')}
                    value={size}
                    placeholder="215/60 R17"
                    onChange={(e) => setSize(e.target.value)}
                  />
                  {errors.size && <p className={cls('err')}>{errors.size}</p>}
                </div>
              </div>
              <button type="submit" className={cls('btn-acc', 'drop-submit')}>
                Записаться на сдачу
                <Icon name="arr" className={cls('i')} />
              </button>
            </div>
          </form>
        )}
      </div>

      <div className={cls('sum', 'req-s')}>
        <div className={cls('sum-top')}>
          <div className={cls('sum-k')}>
            <span>Сдача в часы работы</span>
          </div>
          <div className={cls('cfg')}>
            <span>Без слота</span>
            <span>Без подтверждения</span>
          </div>
        </div>
        <div className={cls('est')}>
          <div className={cls('est-h')}>
            <span>Когда приехать</span>
            <span />
          </div>
          <div className={cls('est-row')}>
            <span>{CONTACTS.hours.season.label}</span>
            <span className={cls('dots')} />
            <b>{CONTACTS.hours.season.value}</b>
          </div>
          <div className={cls('est-row')}>
            <span>{CONTACTS.hours.regular.label}</span>
            <span className={cls('dots')} />
            <b>{CONTACTS.hours.regular.value}</b>
          </div>
        </div>
        <p className={cls('fine')}>
          <Icon name="info" className={cls('i')} />
          <span>
            Привезите шины в эти часы. Отдельное время выбирать не нужно, ссылку подтверждения не
            пришлём.
          </span>
        </p>
        <p className={cls('call')}>
          Только позвонить: <a href={CONTACTS.phoneHref}>{CONTACTS.phone}</a>
        </p>
      </div>
    </div>
  );
}
