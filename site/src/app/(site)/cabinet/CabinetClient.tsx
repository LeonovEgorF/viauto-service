'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { Booking, CarType, Radius, SavedCar } from '@/types/viauto';
import { CAR_TYPES, RADII, PRICE_MATRIX, calculateEstimate, carTypeTitle } from '@/data/pricing';
import { CONTACTS } from '@/data/contacts';
import { MOCK_CARS, MOCK_HISTORY, MOCK_STORAGE, MOCK_USER, type PastVisit } from '@/data/mockUser';
import { slotLongDate, slotShortLabel, slotTime } from '@/data/slots';
import {
  cancelBooking,
  getActiveBookings,
  loadCars,
  loadSession,
  saveCars,
  saveSession,
  subscribeStorage,
} from '@/lib/storage';
import { formatPhone, isValidPhone, maskPhone, phoneDigits } from '@/lib/phone';
import { Icon } from '@/components/Icon';
import { bindMany } from '@/lib/cx';
import ui from '@/styles/ui.module.css';
import page from './cabinet.module.css';

const cls = bindMany(ui, page);

type Tab = 'all' | 'bookings' | 'cars' | 'storage' | 'discount';

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ','));
const ruDate = (iso: string) => iso.split('-').reverse().join('.');

function zapisHref(p: { car: CarType; radius: Radius; carTitle?: string; storageCell?: string }) {
  const q = new URLSearchParams({ car: p.car, radius: String(p.radius) });
  if (p.carTitle) q.set('carTitle', p.carTitle);
  if (p.storageCell) q.set('storageCell', p.storageCell);
  return `/zapis?${q.toString()}`;
}

export function CabinetClient() {
  const [ready, setReady] = useState(false);
  const [phone, setPhone] = useState<string | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [cars, setCars] = useState<SavedCar[]>([]);
  const [now, setNow] = useState<Date>(() => new Date(0));
  const [tab, setTab] = useState<Tab>('all');

  useEffect(() => {
    const sync = () => {
      const session = loadSession();
      const active = getActiveBookings();
      // Браузер «узнан»: была сессия, есть запись или демо-вход. После «Выйти» ждём код.
      const known = session.loggedOut
        ? null
        : (session.phone ?? active[0]?.phone ?? MOCK_USER.phone);
      setPhone(known);
      setBookings(known ? active.filter((b) => b.phone === known || !session.phone) : []);
      const saved = loadCars();
      setCars(saved.length ? saved : MOCK_CARS);
      setNow(new Date());
      setReady(true);
    };
    sync();
    return subscribeStorage(sync);
  }, []);

  if (!ready) return <main className="wrap" style={{ minHeight: '60vh' }} />;
  if (!phone) return <Login onDone={(p) => saveSession({ phone: p })} />;

  const show = (t: Tab) => tab === 'all' || tab === t;
  const storage = MOCK_STORAGE[0];

  return (
    <main className="wrap">
      <div className={cls('who')}>
        <span className={cls('num')}>
          <i className={cls('dot')} />
          Вы вошли по номеру <b>{maskPhone(phone)}</b>
        </span>
        <span className={cls('sep', 'only-d')} />
        <span className={cls('auto-t')}>Автоматический вход с этого устройства</span>
        <button
          type="button"
          className={cls('out')}
          onClick={() => saveSession({ phone: null, loggedOut: true })}
        >
          <Icon name="out" className={cls('i')} />
          Выйти
        </button>
      </div>

      <div className={cls('titlebar')}>
        <div>
          <div className={cls('eyebrow')}>
            <b>М</b>Личный кабинет · без пароля
          </div>
          <h1 className={cls('h1')}>Мои записи</h1>
        </div>
        <span className={cls('hint', 'only-d')}>вход по номеру и коду из Telegram или SMS</span>
      </div>

      <div className={cls('tabs')} role="tablist" aria-label="Разделы кабинета">
        {(
          [
            ['all', 'list', 'Все разделы', ''],
            ['bookings', 'cal', 'Мои записи', String(bookings.length)],
            ['cars', 'car', 'Мои машины', String(cars.length)],
            ['storage', 'box3', 'Хранение шин', '1'],
            ['discount', 'tag', 'Моя скидка', `−${MOCK_USER.discountPercent}%`],
          ] as const
        ).map(([id, icon, title, count]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={cls(tab === id && 'on', id === 'all' && 'all')}
            onClick={() => setTab(id)}
          >
            <Icon name={icon} className={cls('i')} />
            {title}
            {count && <em>{count}</em>}
          </button>
        ))}
      </div>

      {show('bookings') && <BookingsSection bookings={bookings} now={now} />}
      {show('cars') && (
        <CarsSection
          cars={cars}
          onSave={(next) => {
            saveCars(next);
            setCars(next);
          }}
        />
      )}

      {(show('storage') || show('discount')) && (
        <div className={cls('sec')}>
          <div className={cls('g2', 'g34', tab !== 'all' && 'single')}>
            {show('storage') && (
              <div>
                <div className={cls('sec-h')}>
                  <span className={cls('n')}>03</span>
                  <h2>Хранение шин</h2>
                </div>
                <div className={cls('stor')}>
                  <div className={cls('stor-top')}>
                    <div>
                      <h3>{storage.title}</h3>
                      <div className={cls('cfg')}>
                        <span className={cls('hl', 'hl17')}>{storage.tireSize}</span>
                        <span>{storage.season === 'summer' ? 'Лето' : 'Зима'}</span>
                        <span>{storage.onRims ? 'На дисках' : 'Без дисков'}</span>
                        <span>{storage.qty} шт</span>
                      </div>
                    </div>
                    <div className={cls('cell')}>
                      <small>ячейка / бирка</small>
                      <b>{storage.cell}</b>
                    </div>
                  </div>
                  <div className={cls('photos')}>
                    {storage.photos.map((p, i) => (
                      <div key={p} className={cls('ph')}>
                        <svg className={cls('t')} aria-hidden="true">
                          <defs>
                            <pattern
                              id={`tread-ph-${i}`}
                              width="22"
                              height="56"
                              patternUnits="userSpaceOnUse"
                            >
                              <polygon points="1,3 9,3 17,25 9,25" fill="#22272D" />
                              <polygon points="9,31 17,31 9,53 1,53" fill="#22272D" />
                            </pattern>
                          </defs>
                          <rect
                            width="100%"
                            height="100%"
                            fill={`url(#tread-ph-${i})`}
                            opacity=".9"
                          />
                        </svg>
                        <span className={cls('no')}>
                          фото {i + 1} · {p}
                        </span>
                        <span className={cls('cap')}>
                          <Icon name="cam" className={cls('i')} />
                          приёмка {ruDate(storage.acceptedAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className={cls('paid')}>
                    <div className={cls('paid-r')}>
                      <span>Оплачено до</span>
                      <b>{ruDate(storage.paidUntil)}</b>
                    </div>
                    <div className={cls('bar')}>
                      <i
                        style={{
                          width: `${storageProgress(storage.acceptedAt, storage.paidUntil, now)}%`,
                        }}
                      />
                    </div>
                    <div className={cls('bar-l')}>
                      <span>приёмка {ruDate(storage.acceptedAt)}</span>
                      <span>сезон 6 мес</span>
                    </div>
                  </div>
                  <div>
                    <Link
                      className={cls('cta')}
                      href={zapisHref({
                        car: 'sedan',
                        radius: 17,
                        carTitle: 'Geely Coolray',
                        storageCell: storage.cell,
                      })}
                    >
                      Записаться на переобувку
                      <Icon name="arr" className={cls('i')} />
                    </Link>
                    <p className={cls('fine', 'fine-gap')}>
                      <Icon name="info" className={cls('i')} />
                      <span>
                        Радиус R17 и ячейка {storage.cell} подставятся мастеру автоматически
                      </span>
                    </p>
                  </div>
                </div>
              </div>
            )}
            {show('discount') && <DiscountSection phone={phone} />}
          </div>
        </div>
      )}
    </main>
  );
}

function storageProgress(from: string, to: string, now: Date): number {
  const a = new Date(from).getTime();
  const b = new Date(to).getTime();
  return Math.min(100, Math.max(4, Math.round(((now.getTime() - a) / (b - a)) * 100)));
}

function BookingsSection({ bookings, now }: { bookings: Booking[]; now: Date }) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);

  return (
    <div className={cls('sec')}>
      <div className={cls('sec-h')}>
        <span className={cls('n')}>01</span>
        <h2>Мои записи</h2>
      </div>
      <div className={cls('g2')}>
        <div className={cls('acts')}>
          {bookings.length === 0 && (
            <div className={cls('act', 'empty')}>
              <div className={cls('act-top')}>
                <span className={cls('pill')}>Активных записей нет</span>
              </div>
              <p className={cls('empty-t')}>
                Выберите радиус и время, запись займёт минуту. Без живой очереди.
              </p>
              <Link className={cls('cta', 'empty-cta')} href="/#calc">
                Записаться
                <Icon name="arr" className={cls('i')} />
              </Link>
            </div>
          )}
          {bookings.map((b) => {
            const [hh, mm] = slotTime(b.startsAt);
            const day = slotShortLabel(b.startsAt, now).split(',')[0];
            const date = slotLongDate(b.startsAt);
            return (
              <div key={b.id} className={cls('act')} data-booking={b.id}>
                <div className={cls('act-top')}>
                  <span className={cls('pill', b.status === 'confirmed' && 'ok')}>
                    <i className={cls('dot')} />
                    {b.status === 'confirmed' ? 'Подтверждена' : 'Ждёт подтверждения'}
                  </span>
                  <span className={cls('id')}>#{b.id}</span>
                </div>
                <div className={cls('act-main')}>
                  <div>
                    <div className={cls('act-time')}>
                      {day}, {hh}
                      <span>:</span>
                      {mm}
                    </div>
                    <div className={cls('act-date')}>
                      {date.charAt(0).toUpperCase() + date.slice(1)} · ~{b.minutes} мин
                    </div>
                  </div>
                  <div className={cls('price')}>
                    <span className={cls('pwrap')}>
                      <b>{b.total}</b>
                      <span className={cls('byn')}>BYN</span>
                    </span>
                  </div>
                </div>
                <div className={cls('act-car')}>
                  {b.carTitle && <span className={cls('nm')}>{b.carTitle}</span>}
                  <div className={cls('cfg')}>
                    <span>{carTypeTitle(b.calc.carType)}</span>
                    <span className={cls('hl')}>R{b.calc.radius}</span>
                    <span>4 колеса</span>
                    {b.storageCell && <span className={cls('mute')}>ячейка {b.storageCell}</span>}
                  </div>
                </div>
                <div className={cls('act-addr')}>
                  <Icon name="pin" className={cls('i')} />
                  {CONTACTS.address} · въезд со стороны парковки ТЦ
                </div>
                {confirmId === b.id ? (
                  <div className={cls('confirm')} role="alert">
                    <span>
                      Отменить запись на {slotShortLabel(b.startsAt, now)}? Слот сразу освободится.
                    </span>
                    <div className={cls('confirm-btns')}>
                      <button
                        type="button"
                        className={cls('btn-sm', 'danger')}
                        onClick={() => {
                          cancelBooking(b.id);
                          setConfirmId(null);
                        }}
                      >
                        Да, отменить
                      </button>
                      <button
                        type="button"
                        className={cls('btn-sm')}
                        onClick={() => setConfirmId(null)}
                      >
                        Оставить
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className={cls('act-btns')}>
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
                    <div className={cls('pair')}>
                      <Link className={cls('btn-sm')} href={`/zapis?reschedule=${b.id}`}>
                        <Icon name="rep" className={cls('i')} />
                        Перенести
                      </Link>
                      <button
                        type="button"
                        className={cls('btn-sm', 'warn')}
                        onClick={() => setConfirmId(b.id)}
                      >
                        <Icon name="close" className={cls('i')} />
                        Отменить
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className={cls('hist')}>
          <div className={cls('hist-h')}>
            История визитов
            <span>
              {MOCK_HISTORY.length} из {MOCK_HISTORY.length}
            </span>
          </div>
          {MOCK_HISTORY.map((h) => (
            <HistoryRow
              key={h.id}
              visit={h}
              open={receipt === h.id}
              onToggle={() => setReceipt(receipt === h.id ? null : h.id)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function HistoryRow({
  visit,
  open,
  onToggle,
}: {
  visit: PastVisit;
  open: boolean;
  onToggle: () => void;
}) {
  const est = calculateEstimate(visit.calc);
  return (
    <div className={cls('hrow')}>
      <div className={cls('k')}>
        <span>{visit.season}</span>
        <span>{visit.date}</span>
      </div>
      <div className={cls('t')}>
        <span>
          {visit.service} · {visit.carTitle}
        </span>
        <b>{visit.total} BYN</b>
      </div>
      <div className={cls('s')}>
        {carTypeTitle(visit.calc.carType)} · R{visit.calc.radius} · 4 колеса
      </div>
      {open && (
        <div className={cls('receipt')}>
          {est.base.map((l) => (
            <div key={l.id} className={cls('est-row')}>
              <span>{l.title}</span>
              <span className={cls('q')}>{l.note}</span>
              <span className={cls('dots')} />
              <b>{l.amount}</b>
            </div>
          ))}
        </div>
      )}
      <div className={cls('a')}>
        <button type="button" className={cls('btn-sm')} aria-expanded={open} onClick={onToggle}>
          <Icon name="rcp" className={cls('i')} />
          {open ? 'Скрыть чек' : 'Чек'}
        </button>
        <Link
          className={cls('btn-sm')}
          href={zapisHref({
            car: visit.calc.carType,
            radius: visit.calc.radius,
            carTitle: visit.carTitle,
          })}
        >
          <Icon name="rep" className={cls('i')} />
          Повторить
        </Link>
      </div>
    </div>
  );
}

function CarsSection({ cars, onSave }: { cars: SavedCar[]; onSave: (cars: SavedCar[]) => void }) {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [carType, setCarType] = useState<CarType>('sedan');
  const [radius, setRadius] = useState<Radius>(16);
  const [error, setError] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2) {
      setError('Укажите марку и модель');
      return;
    }
    onSave([...cars, { id: `car-${Date.now()}`, title: title.trim(), carType, radius }]);
    setAdding(false);
    setTitle('');
    setError('');
  };

  return (
    <div className={cls('sec')}>
      <div className={cls('sec-h')}>
        <span className={cls('n')}>02</span>
        <h2>Мои машины</h2>
      </div>
      <div className={cls('cars')}>
        {cars.map((c) => (
          <div key={c.id} className={cls('car')}>
            <div className={cls('car-top')}>
              <span className={cls('car-ic')}>
                <Icon name="car" className={cls('i')} />
              </span>
              <div>
                <h3>{c.title}</h3>
                <div className={cls('sub')}>{c.color ?? 'добавлено вами'}</div>
              </div>
            </div>
            <div className={cls('cfg')}>
              <span>{carTypeTitle(c.carType)}</span>
              <span className={cls('hl')}>R{c.radius}</span>
              {c.tireSize && <span className={cls('mute')}>{c.tireSize}</span>}
            </div>
            <div className={cls('meta')}>
              <span>
                {c.lastVisit ? (
                  <>
                    последний визит <b>{c.lastVisit}</b>
                  </>
                ) : (
                  'визитов пока нет'
                )}
              </span>
              <span>
                <b>{c.lastTotal ?? PRICE_MATRIX[c.carType][c.radius]} BYN</b>
              </span>
            </div>
            <Link
              className={cls('tap')}
              href={zapisHref({ car: c.carType, radius: c.radius, carTitle: c.title })}
            >
              <Icon name="clock" className={cls('i')} />
              Записаться в 1 тап
            </Link>
          </div>
        ))}
        {adding ? (
          <form className={cls('car', 'add-form')} onSubmit={submit}>
            <div className={cls('fld')}>
              <label htmlFor="car-title">Марка и модель</label>
              <input
                id="car-title"
                className={cls('inp')}
                value={title}
                placeholder="Например, Kia Rio"
                onChange={(e) => setTitle(e.target.value)}
                autoFocus
              />
              {error && <p className={cls('err')}>{error}</p>}
            </div>
            <div className={cls('form-row')}>
              <div className={cls('fld')}>
                <label htmlFor="car-type">Тип</label>
                <select
                  id="car-type"
                  className={cls('inp')}
                  value={carType}
                  onChange={(e) => setCarType(e.target.value as CarType)}
                >
                  {CAR_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className={cls('fld')}>
                <label htmlFor="car-radius">Радиус</label>
                <select
                  id="car-radius"
                  className={cls('inp')}
                  value={radius}
                  onChange={(e) => setRadius(Number(e.target.value) as Radius)}
                >
                  {RADII.map((r) => (
                    <option key={r} value={r}>
                      R{r}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className={cls('form-btns')}>
              <button type="submit" className={cls('btn-acc')}>
                Сохранить
              </button>
              <button type="button" className={cls('btn-sm')} onClick={() => setAdding(false)}>
                Отмена
              </button>
            </div>
          </form>
        ) : (
          <button type="button" className={cls('car', 'add')} onClick={() => setAdding(true)}>
            <span className={cls('pl')}>
              <Icon name="plus" className={cls('i')} />
            </span>
            <div>
              <b>Добавить авто</b>
              <span>марка, тип и радиус — один раз</span>
            </div>
          </button>
        )}
      </div>
    </div>
  );
}

function DiscountSection({ phone }: { phone: string }) {
  const pct = MOCK_USER.discountPercent;
  const base = PRICE_MATRIX.sedan[17];
  const off = useMemo(() => Math.round(base * pct) / 100, [base, pct]);
  return (
    <div>
      <div className={cls('sec-h')}>
        <span className={cls('n')}>04</span>
        <h2>Моя скидка</h2>
      </div>
      <div className={cls('disc')}>
        <div>
          <div className={cls('big')}>−{pct}%</div>
          <h3>Постоянному клиенту</h3>
        </div>
        <div className={cls('kvs')}>
          <div className={cls('kv')}>
            <span>Привязана к номеру</span>
            <b className={cls('mono')}>{maskPhone(phone)}</b>
          </div>
          <div className={cls('kv')}>
            <span>Действует на</span>
            <b>
              сезонную переобувку
              <br />и хранение шин
            </b>
          </div>
          <div className={cls('kv')}>
            <span>Как применяется</span>
            <b>строкой в смете</b>
          </div>
        </div>
        <div className={cls('ex')}>
          <div className={cls('est-h')}>
            <span>Пример: переобувка R17</span>
            <span>BYN</span>
          </div>
          <div className={cls('est-row')}>
            <span>Комплекс шиномонтажа</span>
            <span className={cls('dots')} />
            <b>{base}</b>
          </div>
          <div className={cls('est-row', 'neg')}>
            <span>Скидка постоянного клиента</span>
            <span className={cls('q')}>−{pct}%</span>
            <span className={cls('dots')} />
            <b>−{fmt(off)}</b>
          </div>
          <div className={cls('est-row', 'tot')}>
            <span>Итого</span>
            <span className={cls('dots')} />
            <b>{fmt(base - off)}</b>
          </div>
        </div>
        <div className={cls('auto')}>
          <Icon name="chk" className={cls('i')} />
          Применена автоматически, промокод не нужен
        </div>
      </div>
    </div>
  );
}

function Login({ onDone }: { onDone: (phone: string) => void }) {
  const [phone, setPhone] = useState('');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  const sendCode = (e: FormEvent) => {
    e.preventDefault();
    if (!isValidPhone(phone)) {
      setError('Номер в формате +375 (29) 123-45-67');
      return;
    }
    setError('');
    setStep('code');
  };
  const checkCode = (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(code)) {
      setError('Код из 4 цифр');
      return;
    }
    onDone('+' + phoneDigits(phone));
  };

  return (
    <main className="wrap">
      <div className={cls('login')}>
        <div className={cls('eyebrow')}>
          <b>М</b>Личный кабинет · без пароля
        </div>
        <h1 className={cls('h1')}>Вход по номеру</h1>
        <p className={cls('login-t')}>
          Пароль не нужен: пришлём 4-значный код в Telegram или SMS. С этого устройства дальше будем
          узнавать вас автоматически.
        </p>
        {step === 'phone' ? (
          <form className={cls('login-f')} onSubmit={sendCode}>
            <div className={cls('fld')}>
              <label htmlFor="l-phone">Телефон</label>
              <input
                id="l-phone"
                className={cls('inp', 'mono-inp')}
                inputMode="tel"
                autoComplete="tel"
                value={phone}
                placeholder="+375 (__) ___-__-__"
                onFocus={() => !phone && setPhone('+375 (')}
                onChange={(e) =>
                  setPhone(e.target.value.length < 5 ? '' : formatPhone(e.target.value))
                }
              />
            </div>
            {error && <p className={cls('err')}>{error}</p>}
            <button type="submit" className={cls('cta')}>
              Получить код
              <Icon name="arr" className={cls('i')} />
            </button>
          </form>
        ) : (
          <form className={cls('login-f')} onSubmit={checkCode}>
            <div className={cls('fld')}>
              <label htmlFor="l-code">Код для {maskPhone(phone)}</label>
              <input
                id="l-code"
                className={cls('inp', 'code-inp')}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={4}
                value={code}
                placeholder="••••"
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                autoFocus
              />
            </div>
            <p className={cls('demo')}>Для демо введите 1234</p>
            {error && <p className={cls('err')}>{error}</p>}
            <button type="submit" className={cls('cta')}>
              Войти
              <Icon name="arr" className={cls('i')} />
            </button>
            <button
              type="button"
              className={cls('link')}
              onClick={() => {
                setStep('phone');
                setCode('');
              }}
            >
              Изменить номер
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
