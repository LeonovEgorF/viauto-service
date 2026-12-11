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
const FLEET = [
  ['1–5', '1–5 авто'],
  ['6–20', '6–20 авто'],
  ['20+', 'больше 20'],
] as const;

interface Errors {
  company?: string;
  phone?: string;
}

export function B2bRequest() {
  const [company, setCompany] = useState('');
  const [fleet, setFleet] = useState<string>('6–20');
  const [phone, setPhone] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [sent, setSent] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Errors = {};
    if (company.trim().length < 2) next.company = 'Укажите название компании или ИП';
    if (!isValidPhone(phone)) next.phone = 'Номер в формате +375 (29) 123-45-67';
    setErrors(next);
    if (Object.keys(next).length) return;
    const id = `KP-${1000 + Math.floor(Math.random() * 9000)}`;
    saveLead({
      id,
      kind: 'b2b',
      phone: '+' + phoneDigits(phone),
      payload: { company: company.trim(), fleet },
      createdAt: new Date().toISOString(),
    });
    setSent(id);
  };

  return (
    <div className={cls('req')}>
      <div className={cls('card')}>
        {sent ? (
          <div className={cls('ok-lead')} aria-live="polite">
            <span className={cls('pill', 'ok')}>
              <i className={cls('dot')} />
              Запрос #{sent} принят
            </span>
            <h3>Пришлём коммерческое предложение для «{company.trim()}»</h3>
            <p>
              Перезвоним на {phone} в рабочее время, уточним парк и пришлём условия: договор,
              безнал, график заездов. Если удобнее, позвоните сами: {CONTACTS.phone}.
            </p>
            <div className={cls('cfg')}>
              <span>{FLEET.find(([v]) => v === fleet)?.[1]}</span>
              <span>безнал</span>
              <span>договор</span>
            </div>
            <div className={cls('ok-btns')}>
              <a className={cls('btn-acc')} href={CONTACTS.phoneHref}>
                <Icon name="ph" className={cls('i')} />
                Позвонить
              </a>
              <button
                type="button"
                className={cls('btn-sm')}
                onClick={() => {
                  setSent(null);
                  setCompany('');
                  setPhone('');
                }}
              >
                Отправить ещё один запрос
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} noValidate>
            <div className={cls('blk')}>
              <div className={cls('step-h')}>
                <span className={cls('n')}>01</span>
                <span className={cls('l')}>Компания</span>
              </div>
              <div className={cls('fld')}>
                <label htmlFor="b2b-company">Название организации или ИП</label>
                <input
                  id="b2b-company"
                  className={cls('inp', errors.company && 'bad')}
                  value={company}
                  autoComplete="organization"
                  placeholder="ООО «Название»"
                  onChange={(e) => setCompany(e.target.value)}
                />
                {errors.company && <p className={cls('err')}>{errors.company}</p>}
              </div>
            </div>
            <div className={cls('blk')}>
              <div className={cls('step-h')}>
                <span className={cls('n')}>02</span>
                <span className={cls('l')}>Сколько автомобилей в парке</span>
              </div>
              <div className={cls('seg', 'seg3')} role="radiogroup" aria-label="Размер парка">
                {FLEET.map(([v, label]) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={fleet === v}
                    className={cls(fleet === v && 'on')}
                    onClick={() => setFleet(v)}
                  >
                    <span>
                      <b>{label}</b>
                    </span>
                    <span className={cls('radio')} />
                  </button>
                ))}
              </div>
            </div>
            <div className={cls('blk')}>
              <div className={cls('step-h')}>
                <span className={cls('n')}>03</span>
                <span className={cls('l')}>Куда перезвонить</span>
              </div>
              <div className={cls('f2')}>
                <PhoneField id="b2b-phone" value={phone} onChange={setPhone} error={errors.phone} />
                <button type="submit" className={cls('btn-acc')}>
                  Запросить КП
                  <Icon name="arr" className={cls('i')} />
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
      <div className={cls('card', 'b2b-aside')}>
        <div className={cls('step-h')}>
          <span className={cls('l')}>Что будет в КП</span>
        </div>
        <ul className={cls('cond')}>
          <li>
            <Icon name="chk" className={cls('i')} />
            <span>Тарифы на шиномонтаж и балансировку для вашего парка</span>
          </li>
          <li>
            <Icon name="chk" className={cls('i')} />
            <span>Условия оплаты по счёту и перечень закрывающих документов</span>
          </li>
          <li>
            <Icon name="chk" className={cls('i')} />
            <span>Окна для заездов и порядок хранения комплектов</span>
          </li>
        </ul>
        <p className={cls('call')}>
          Быстрее по телефону: <a href={CONTACTS.phoneHref}>{CONTACTS.phone}</a>
        </p>
      </div>
    </div>
  );
}
