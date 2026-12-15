'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { AddonId, Booking, CalculatorState, CarType, Radius, SavedCar } from '@/types/viauto';
import {
  CAR_TYPES,
  DEFAULT_STATE,
  RADII,
  calculateEstimate,
  carTypeTitle,
  normalizePromo,
} from '@/data/pricing';
import { CONTACTS } from '@/data/contacts';
import { MOCK_CARS } from '@/data/mockUser';
import {
  getDays,
  getSlots,
  isToday,
  slotLongDate,
  slotShortLabel,
  slotTime,
  type Day,
} from '@/data/slots';
import {
  MAX_ACTIVE_PER_PHONE,
  countActiveForPhone,
  findBooking,
  getActiveBookings,
  loadCalc,
  loadCars,
  newBookingId,
  saveBooking,
  saveCalc,
} from '@/lib/storage';
import { formatPhone, isValidPhone, phoneDigits } from '@/lib/phone';
import { downloadIcs } from '@/lib/ics';
import { Icon } from '@/components/Icon';
import { bindMany } from '@/lib/cx';
import ui from '@/styles/ui.module.css';
import page from './zapis.module.css';

const cls = bindMany(ui, page);
const DAYS_PER_PAGE = 4;
const TOTAL_DAYS = 8;

type Channel = 'telegram' | 'sms';
interface Errors {
  name?: string;
  phone?: string;
  slot?: string;
  limit?: string;
}

function readCalcFromQuery(params: URLSearchParams): CalculatorState | null {
  const car = params.get('car') as CarType | null;
  const radius = Number(params.get('radius')) as Radius;
  if (!car || !CAR_TYPES.some((t) => t.id === car) || !RADII.includes(radius)) return null;
  const known: AddonId[] = ['puncture', 'alloyRepair', 'steelRolling', 'storage', 'bags'];
  const addons = (params.get('addons') ?? '')
    .split(',')
    .filter((a): a is AddonId => known.includes(a as AddonId));
  const promo = params.get('promo');
  return { carType: car, radius, addons, promoCode: promo ? normalizePromo(promo) : null };
}

export function BookingClient() {
  const params = useSearchParams();
  return <BookingFlow key={params.toString()} params={new URLSearchParams(params.toString())} />;
}

function BookingFlow({ params }: { params: URLSearchParams }) {
  const router = useRouter();
  const rescheduleId = params.get('reschedule');
  const presetTitle = params.get('carTitle');

  const [now, setNow] = useState<Date | null>(null);
  const [calc, setCalc] = useState<CalculatorState>(DEFAULT_STATE);
  const [original, setOriginal] = useState<Booking | null>(null);
  const [dayPage, setDayPage] = useState(0);
  const [dayKey, setDayKey] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [garage, setGarage] = useState<SavedCar[]>(MOCK_CARS);
  const [carId, setCarId] = useState(
    () => MOCK_CARS.find((c) => c.title === presetTitle)?.id ?? MOCK_CARS[0]?.id ?? '',
  );
  const [channel, setChannel] = useState<Channel>('telegram');
  const [promoInput, setPromoInput] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [done, setDone] = useState<Booking | null>(null);
  const [taken, setTaken] = useState<Set<string>>(new Set());

  // Всё, что зависит от браузера (время, localStorage), читаем после монтирования
  useEffect(() => {
    const current = new Date();
    setNow(current);
    const fromQuery = readCalcFromQuery(params);
    const existing = rescheduleId ? findBooking(rescheduleId) : null;
    const saved = loadCars();
    let list = saved.length ? saved : MOCK_CARS;
    if (existing) {
      setOriginal(existing);
      setCalc(existing.calc);
      setName(existing.clientName);
      setPhone(formatPhone(existing.phone));
      setChannel(existing.channel);
      if (
        existing.carTitle &&
        !list.some((c) => c.id === existing.carId || c.title === existing.carTitle)
      ) {
        list = [
          {
            id: existing.carId ?? `car-${existing.id}`,
            title: existing.carTitle,
            carType: existing.calc.carType,
            radius: existing.calc.radius,
          },
          ...list,
        ];
      }
      const match =
        list.find((c) => c.id === existing.carId) ??
        list.find((c) => c.title === existing.carTitle) ??
        list[0];
      setCarId(match?.id ?? '');
    } else {
      setCalc(fromQuery ?? loadCalc());
      const match = list.find((c) => c.title === presetTitle) ?? list[0];
      setCarId(match?.id ?? '');
    }
    setGarage(list);
    setTaken(
      new Set(
        getActiveBookings()
          .filter((b) => b.id !== rescheduleId)
          .map((b) => b.startsAt),
      ),
    );
  }, [params, presetTitle, rescheduleId]);

  const days = useMemo(() => (now ? getDays(now, TOTAL_DAYS) : []), [now]);
  const slotsByDay = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getSlots>>();
    if (now) days.forEach((d) => map.set(d.key, getSlots(d, now, taken)));
    return map;
  }, [days, now, taken]);

  // День по умолчанию: первый, где есть свободные окна; слот: первый свободный
  useEffect(() => {
    if (!days.length || dayKey) return;
    const first = days.find((d) => slotsByDay.get(d.key)?.some((s) => s.free)) ?? days[0];
    setDayKey(first.key);
    setDayPage(Math.floor(first.offset / DAYS_PER_PAGE));
    setSlot(slotsByDay.get(first.key)?.find((s) => s.free)?.startsAt ?? null);
  }, [days, slotsByDay, dayKey]);

  const estimate = useMemo(() => calculateEstimate(calc), [calc]);
  const daySlots = dayKey ? (slotsByDay.get(dayKey) ?? []) : [];
  const freeCount = daySlots.filter((s) => s.free).length;
  const visibleDays = days.slice(dayPage * DAYS_PER_PAGE, dayPage * DAYS_PER_PAGE + DAYS_PER_PAGE);
  const slotLabel = slot && now ? slotShortLabel(slot, now) : 'выберите время';
  const selectedCar = garage.find((c) => c.id === carId) ?? null;
  const slotNeedsLink = Boolean(slot && now && needsConfirmation(slot, now));
  const needsConfirm = original ? original.status !== 'confirmed' : slot ? slotNeedsLink : true;

  const pickDay = (d: Day) => {
    setDayKey(d.key);
    setSlot(slotsByDay.get(d.key)?.find((s) => s.free)?.startsAt ?? null);
  };

  const applyPromo = (e: FormEvent) => {
    e.preventDefault();
    setCalc((c) => ({ ...c, promoCode: promoInput ? normalizePromo(promoInput) : null }));
  };

  const submit = () => {
    const next: Errors = {};
    if (name.trim().length < 2) next.name = 'Как к вам обращаться?';
    if (!isValidPhone(phone)) next.phone = 'Номер в формате +375 (29) 123-45-67';
    if (!slot) next.slot = 'Выберите свободное время';
    const digits = '+' + phoneDigits(phone);
    if (!next.phone && countActiveForPhone(digits, original?.id) >= MAX_ACTIVE_PER_PHONE) {
      next.limit = `На этот номер уже ${MAX_ACTIVE_PER_PHONE} активные записи. Перенесите или отмените одну в «Моих записях»`;
    }
    setErrors(next);
    if (Object.keys(next).length || !slot || !now) return;

    const kept =
      original && (original.status === 'pending' || original.status === 'confirmed')
        ? original.status
        : null;
    const booking: Booking = {
      id: original?.id ?? newBookingId(),
      startsAt: slot,
      slotLabel: slotShortLabel(slot, now),
      calc,
      total: estimate.total,
      status: kept ?? (needsConfirmation(slot, now) ? 'pending' : 'confirmed'),
      clientName: name.trim(),
      phone: digits,
      carId: selectedCar?.id,
      carTitle: selectedCar?.title,
      channel,
      minutes: estimate.minutes,
      storageCell: original?.storageCell,
      createdAt: original?.createdAt ?? new Date().toISOString(),
    };
    if (!saveBooking(booking)) {
      setErrors({ limit: 'Не удалось сохранить запись. Попробуйте ещё раз' });
      return;
    }
    saveCalc(calc);
    setDone(booking);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const carTitle = carTypeTitle(calc.carType);

  return (
    <main className="wrap">
      <div className={cls('top')}>
        <Link className={cls('crumb')} href={done ? '/' : '/#calc'}>
          <Icon name="arr" className={cls('i')} />
          {done ? 'На главную' : 'Вернуться к калькулятору'}
        </Link>
      </div>
      <div className={cls('titlebar')}>
        <div className={cls('eyebrow')}>
          <b>М</b>Минск · ст. м. {CONTACTS.metro} · онлайн-запись
        </div>
        <h1 className={cls('h1')}>
          {done
            ? original
              ? 'Запись перенесена'
              : done.status === 'confirmed'
                ? 'Запись подтверждена'
                : 'Запись ждёт подтверждения'
            : original
              ? `Перенос записи #${original.id}`
              : 'Запись на шиномонтаж'}
        </h1>
      </div>

      {done && now ? (
        <Confirmed
          booking={done}
          now={now}
          moved={Boolean(original)}
          onReschedule={() => router.push(`/zapis?reschedule=${done.id}`)}
        />
      ) : (
        <div className={cls('book')}>
          <div className={cls('card', 'st1')}>
            <div className={cls('step-h')}>
              <span className={cls('n')}>01</span>
              <span className={cls('l')}>Дата и время</span>
              <span className={cls('r', 'only-d')}>Минск, UTC+3</span>
            </div>
            <div className={cls('days')} role="group" aria-label="День">
              {visibleDays.map((d) => (
                <button
                  key={d.key}
                  type="button"
                  className={cls('day', d.key === dayKey && 'on')}
                  aria-pressed={d.key === dayKey}
                  onClick={() => pickDay(d)}
                >
                  <small>{d.top}</small>
                  <b>
                    {d.dayMonth}
                    {d.offset < 2 && <span>{d.weekday}</span>}
                  </b>
                </button>
              ))}
              {!visibleDays.length &&
                Array.from({ length: DAYS_PER_PAGE }, (_, i) => (
                  <span key={i} className={cls('day')} />
                ))}
              <button
                type="button"
                className={cls('day', 'cal')}
                onClick={() => setDayPage((p) => (p + 1) % (TOTAL_DAYS / DAYS_PER_PAGE))}
              >
                <Icon name="cal" className={cls('i')} />
                {dayPage === 0 ? 'Другие дни' : 'Ближайшие'}
              </button>
            </div>
            <div className={cls('slots')} role="group" aria-label="Время">
              {daySlots.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  disabled={!s.free}
                  className={cls('sl', !s.free && 'busy', s.startsAt === slot && 'on')}
                  aria-pressed={s.startsAt === slot}
                  aria-label={s.free ? `Время ${s.label}` : `${s.label} занято`}
                  onClick={() => {
                    setSlot(s.startsAt);
                    setErrors((e) => ({ ...e, slot: undefined }));
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>
            {now && !daySlots.length && (
              <p className={cls('empty')}>На этот день окон больше нет, выберите другой</p>
            )}
            {errors.slot && <p className={cls('err')}>{errors.slot}</p>}
            <div className={cls('legend')}>
              <span>
                <i />
                свободно
              </span>
              <span>
                <i className={cls('a')} />
                выбрано
              </span>
              <span>
                <i className={cls('b')} />
                занято
              </span>
              <span className={cls('cnt')}>
                свободно {freeCount} из {daySlots.length} окон
              </span>
            </div>
            <div className={cls('noq')}>
              <Icon name="clock" className={cls('i')} />
              <div>
                <b>По записи — без живой очереди.</b>{' '}
                <span>Заезжаете ровно ко времени, мастер уже ждёт</span>
              </div>
            </div>
          </div>

          <div className={cls('card', 'st2')}>
            <div className={cls('step-h')}>
              <span className={cls('n')}>02</span>
              <span className={cls('l')}>Контакты</span>
              <span className={cls('r', 'only-d')}>2 поля обязательны</span>
            </div>
            <div className={cls('fgrid')}>
              <div className={cls('fld')}>
                <label htmlFor="b-name">Имя</label>
                <input
                  id="b-name"
                  className={cls('inp', errors.name && 'bad')}
                  value={name}
                  autoComplete="given-name"
                  placeholder="Как к вам обращаться"
                  onChange={(e) => setName(e.target.value)}
                />
                {errors.name && <p className={cls('err')}>{errors.name}</p>}
              </div>
              <div className={cls('fld')}>
                <label htmlFor="b-phone">Телефон</label>
                <input
                  id="b-phone"
                  className={cls('inp', 'mono-inp', errors.phone && 'bad')}
                  value={phone}
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="+375 (__) ___-__-__"
                  onFocus={() => !phone && setPhone('+375 (')}
                  onChange={(e) =>
                    setPhone(e.target.value.length < 5 ? '' : formatPhone(e.target.value))
                  }
                />
                {errors.phone && <p className={cls('err')}>{errors.phone}</p>}
              </div>
              <div className={cls('fld', 'full')}>
                <label htmlFor="b-car">Авто</label>
                <select
                  id="b-car"
                  className={cls('inp')}
                  value={selectedCar?.id ?? ''}
                  onChange={(e) => setCarId(e.target.value)}
                >
                  {garage.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                      {c.color ? `, ${c.color}` : ''} · R{c.radius}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className={cls('ch')}>
              <div className={cls('fld')}>
                <label>Куда прислать напоминание</label>
              </div>
              <div className={cls('seg')} role="radiogroup" aria-label="Канал напоминания">
                <button
                  type="button"
                  role="radio"
                  aria-checked={channel === 'telegram'}
                  className={cls(channel === 'telegram' && 'on')}
                  onClick={() => setChannel('telegram')}
                >
                  <Icon name="tg" className={cls('i')} />
                  <span>
                    <b>Telegram</b>
                    <small>рекомендуем · бесплатно</small>
                  </span>
                  <span className={cls('radio')} />
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={channel === 'sms'}
                  className={cls(channel === 'sms' && 'on')}
                  onClick={() => setChannel('sms')}
                >
                  <Icon name="ph" className={cls('i')} />
                  <span>
                    <b>SMS</b>
                    <small>на номер телефона</small>
                  </span>
                  <span className={cls('radio')} />
                </button>
              </div>
            </div>
          </div>

          <div className={cls('rule')}>
            <div className={cls('ic')}>
              <Icon name="info" className={cls('i')} />
            </div>
            <div>
              <h3>Как подтверждается запись</h3>
              <p>
                Если до слота час или больше, пришлём ссылку в Telegram или SMS. Подтвердите её в
                течение часа после записи. Если до слота меньше часа, запись сразу подтверждена.
              </p>
              <div className={cls('today', needsConfirm && 'later')}>
                <Icon name={needsConfirm ? 'clock' : 'chk'} className={cls('i')} />
                {original
                  ? needsConfirm
                    ? 'После переноса запись по-прежнему ждёт подтверждения'
                    : 'После переноса запись остаётся подтверждённой'
                  : needsConfirm
                    ? 'На выбранное время пришлём ссылку: подтвердите её в течение часа'
                    : 'До слота меньше часа: запись сразу подтверждена'}
              </div>
            </div>
          </div>

          <div className={cls('submit')}>
            {errors.limit && <p className={cls('err', 'center')}>{errors.limit}</p>}
            <button type="button" className={cls('cta')} onClick={submit}>
              {original ? 'Перенести запись' : 'Подтвердить запись'}
              <Icon name="arr" className={cls('i')} />
            </button>
            <small>Нажимая кнопку, вы соглашаетесь с обработкой персональных данных</small>
          </div>

          <aside>
            <div className={cls('sum')}>
              <div className={cls('sum-top')}>
                <div className={cls('sum-k')}>
                  <span>Комплекс: шиномонтаж</span>
                  <span className={cls('time')}>~{estimate.minutes} мин</span>
                </div>
                <div className={cls('cfg')}>
                  <span>{carTitle}</span>
                  <span className={cls('hl')}>R{calc.radius}</span>
                  <span>4 колеса</span>
                </div>
                <div className={cls('price')}>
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
                {[...estimate.base, ...estimate.addons].map((l) => (
                  <div key={l.id} className={cls('est-row')}>
                    <span>{l.title}</span>
                    {l.note && <span className={cls('q')}>{l.note}</span>}
                    <span className={cls('dots')} />
                    <b>{l.amount}</b>
                  </div>
                ))}
                {estimate.promo.kind === 'applied' && (
                  <div className={cls('est-row', 'neg')}>
                    <span>Скидка {estimate.promo.code}</span>
                    <span className={cls('q')}>−{estimate.promo.percent}%</span>
                    <span className={cls('dots')} />
                    <b>−{estimate.promo.amount}</b>
                  </div>
                )}
              </div>
              <form className={cls('promo')} onSubmit={applyPromo}>
                <div>
                  <Icon name="tag" className={cls('i', 'tag')} />
                  <label htmlFor="b-promo" className="visually-hidden">
                    Промокод
                  </label>
                  <input
                    id="b-promo"
                    placeholder="Промокод"
                    autoComplete="off"
                    spellCheck={false}
                    value={calc.promoCode ?? promoInput}
                    onChange={(e) => {
                      setPromoInput(e.target.value);
                      if (calc.promoCode) setCalc((c) => ({ ...c, promoCode: null }));
                    }}
                  />
                </div>
                <button type="submit">Применить</button>
              </form>
              {estimate.promo.kind === 'needsAddon' && (
                <p className={cls('promo-msg')}>{estimate.promo.hint}</p>
              )}
              {estimate.promo.kind === 'unknown' && (
                <p className={cls('promo-msg')}>Такого кода нет</p>
              )}
              <div className={cls('slot', 'sel')}>
                <span className={cls('sel-row')}>
                  <Icon name="clock" className={cls('i')} />
                  <span>Выбранное время</span>
                </span>
                <b className={cls('big')}>{slotLabel}</b>
              </div>
              <div className={cls('kv')}>
                <span>Напоминание</span>
                <b>{channel === 'telegram' ? 'Telegram' : 'SMS'}</b>
              </div>
              {selectedCar && (
                <div className={cls('kv', 'tight')}>
                  <span>Авто</span>
                  <b>{selectedCar.title}</b>
                </div>
              )}
              <div className={cls('kv', 'tight')}>
                <span>Адрес</span>
                <b>у ТЦ МОМО, Минск</b>
              </div>
              <p className={cls('fine')}>
                <Icon name="info" className={cls('i')} />
                <span>Итоговая цена считается по фактическому радиусу и типу авто</span>
              </p>
              <div className={cls('back')}>
                <span>Другой радиус или допы?</span>
                <Link href="/#calc">
                  Изменить расчёт
                  <Icon name="arr" className={cls('i', 'i14')} />
                </Link>
              </div>
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}

/** Ссылка нужна, если до начала слота час или больше. Меньше часа — запись сразу подтверждена. */
function needsConfirmation(startsAt: string, now: Date): boolean {
  return new Date(startsAt).getTime() - now.getTime() >= 60 * 60 * 1000;
}

function Confirmed({
  booking,
  now,
  moved,
  onReschedule,
}: {
  booking: Booking;
  now: Date;
  moved: boolean;
  onReschedule: () => void;
}) {
  const [hh, mm] = slotTime(booking.startsAt);
  const today = isToday(booking.startsAt, now);
  const waiting = booking.status !== 'confirmed';
  const dayWord = slotShortLabel(booking.startsAt, now).split(',')[0];
  const channel = booking.channel === 'telegram' ? 'Telegram' : 'SMS';
  const nextStep = waiting
    ? moved
      ? `Запись перенесена и по-прежнему ждёт подтверждения. Откройте ${channel} и нажмите ссылку.`
      : `Запись ждёт подтверждения. Откройте ${channel} и нажмите ссылку. На это есть один час.`
    : moved
      ? 'Запись перенесена и остаётся подтверждённой.'
      : 'Запись подтверждена: до слота меньше часа, ссылка не нужна.';

  return (
    <div className={cls('ok-card')} aria-live="polite">
      <div className={cls('ok-l')}>
        <div className={cls('ok-top')}>
          <span className={cls('pill', !waiting && 'ok')}>
            <i className={cls('dot')} />
            {waiting ? 'Ждёт подтверждения' : 'Запись подтверждена'}
          </span>
          <span className={cls('id')}>#{booking.id}</span>
        </div>
        <div className={cls('ok-time')}>
          {hh}
          <span>:</span>
          {mm}
        </div>
        <div className={cls('ok-date')}>
          {today ? 'Сегодня' : dayWord}, {slotLongDate(booking.startsAt)} · ~{booking.minutes} мин
        </div>
        <div className={cls('ok-addr')}>
          <Icon name="pin" className={cls('i')} />
          <div>
            <b>{CONTACTS.address}</b>
            <span>{CONTACTS.addressNote}</span>
          </div>
        </div>
      </div>
      <div className={cls('ok-r')}>
        <div className={cls('ok-sum')}>
          <div className={cls('cfg')}>
            <span>{carTypeTitle(booking.calc.carType)}</span>
            <span className={cls('hl')}>R{booking.calc.radius}</span>
            <span>4 колеса</span>
          </div>
          <div className={cls('price')}>
            <span className={cls('pwrap')}>
              <b>{booking.total}</b>
              <span className={cls('byn')}>BYN</span>
            </span>
          </div>
        </div>
        <div className={cls('ok-note')}>
          <b>Без очереди:</b> заезжайте ровно к {hh}:{mm}. {nextStep}
        </div>
        <div className={cls('ok-actions')}>
          {waiting && booking.channel === 'telegram' && (
            <a
              className={cls('route-btn')}
              href={CONTACTS.telegram}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span className={cls('rb-in')}>
                <Icon name="tg" className={cls('i')} />
                Открыть Telegram
              </span>
              <span className={cls('go')}>
                <Icon name="arr" className={cls('i')} />
              </span>
            </a>
          )}
          <a
            className={cls('route-btn')}
            href={CONTACTS.routeHref}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span className={cls('rb-in')}>
              <Icon name="nav" className={cls('i')} />
              Построить маршрут
            </span>
            <span className={cls('go')}>
              <Icon name="arr" className={cls('i')} />
            </span>
          </a>
          <button type="button" className={cls('btn-sm')} onClick={() => downloadIcs(booking)}>
            <Icon name="cal" className={cls('i')} />В календарь (.ics)
          </button>
          <button type="button" className={cls('btn-sm', 'warn')} onClick={onReschedule}>
            <Icon name="rep" className={cls('i')} />
            Перенести
          </button>
          <Link className={cls('btn-sm', 'wide')} href="/cabinet">
            <Icon name="usr" className={cls('i')} />
            Открыть в «Моих записях»
          </Link>
        </div>
      </div>
    </div>
  );
}
