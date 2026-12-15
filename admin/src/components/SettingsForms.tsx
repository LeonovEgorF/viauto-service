'use client';

import { useActionState } from 'react';
import {
  saveExtrasAction,
  savePricesAction,
  saveServiceSettingsAction,
  type SettingsState,
} from '@/lib/settings-actions';
import styles from './admin.module.css';

const initial: SettingsState = {};

export interface SettingsFormValues {
  service_name: string;
  h1: string;
  contacts: string;
  address: string;
  route: string;
  legal_info: string;
  work_hours: string;
  latitude: string;
  longitude: string;
  posts_count: string;
  slot_minutes: string;
  late_cancel_minutes: string;
}

export interface PriceRowView {
  car_type: string;
  values: Array<{ radius: string; amount: string }>;
}

export interface ExtraView {
  id: number;
  name: string;
  price: string;
  price_from: boolean;
  duration_slots: string;
  sort_order: string;
}

function Feedback({ state }: { state: SettingsState }) {
  return (
    <>
      {state.error && (
        <p className={styles.error} role="alert">
          {state.error}
        </p>
      )}
      {state.message && (
        <p className={styles.ok} role="status">
          {state.message}
        </p>
      )}
      {state.warnings?.map((w) => (
        <div className={styles.setWarn} key={w} role="status">
          <p>{w}</p>
          {state.bookings && state.bookings.length > 0 && w.includes('запис') && (
            <ul className={styles.setBookings}>
              {state.bookings.map((b, i) => (
                <li key={i}>
                  <b>{b.when}</b> · {b.who}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </>
  );
}

type Getter = (name: string, fallback: string) => string;

function Field({
  label,
  name,
  value,
  hint,
  area,
  inputMode,
  required,
}: {
  label: string;
  name: string;
  value: string;
  hint?: string;
  area?: boolean;
  inputMode?: 'decimal' | 'numeric' | 'text';
  required?: boolean;
}) {
  return (
    <label className={styles.label}>
      <span>
        {label}
        {required && <span className={styles.setReq}> *</span>}
      </span>
      {area ? (
        <textarea className={styles.setArea} name={name} defaultValue={value} rows={2} />
      ) : (
        <input className={styles.input} name={name} defaultValue={value} inputMode={inputMode} autoComplete="off" />
      )}
      {hint && <span className={styles.setHint}>{hint}</span>}
    </label>
  );
}

export function ServiceSettingsForm({
  v,
  pendingNote,
  isNew,
}: {
  v: SettingsFormValues;
  pendingNote: string | null;
  isNew: boolean;
}) {
  const [state, action, busy] = useActionState(saveServiceSettingsAction, initial);
  const g: Getter = (name, fallback) => state.values?.[name] ?? fallback;
  const w = (k: keyof SettingsFormValues) => g(k, v[k]);
  return (
    <form key={state.n ?? 0} action={action} className={styles.setStack}>
      {isNew && (
        <p className={styles.setNote}>
          Настройки ещё не заполнены. Заполните поля и сохраните. Поля со звёздочкой обязательны.
        </p>
      )}
      <section className={styles.setCard}>
        <div className={styles.setCardHead}>
          <h2>Сервис на сайте</h2>
          <p>Название, заголовок, контакты и адрес, которые видит клиент.</p>
        </div>
        <div className={styles.setGrid}>
          <Field label="Название сервиса" name="service_name" value={w('service_name')} required />
          <Field label="H1, заголовок главной" name="h1" value={w('h1')} />
          <Field label="Контакты и телефон" name="contacts" value={w('contacts')} area required />
          <Field label="Адрес" name="address" value={w('address')} area required />
          <Field label="Маршрут" name="route" value={w('route')} area hint="Как доехать или ссылка на маршрут" />
          <Field label="Юридическая информация" name="legal_info" value={w('legal_info')} area />
        </div>
      </section>

      <section className={styles.setCard}>
        <div className={styles.setCardHead}>
          <h2>Работа сервиса</h2>
          <p>Часы, посты, координаты и длительность слота.</p>
        </div>
        <div className={styles.setGrid}>
          <Field
            label="Часы работы"
            name="work_hours"
            value={w('work_hours')}
            area
            required
            hint="Например: обычное время 9:00–20:00, сезон 9:00–21:00"
          />
          <div className={styles.setPair}>
            <Field label="Число постов" name="posts_count" value={w('posts_count')} inputMode="numeric" required />
            <Field
              label="Длительность слота, мин"
              name="slot_minutes"
              value={w('slot_minutes')}
              inputMode="numeric"
              hint={pendingNote ?? 'По умолчанию 30'}
            />
          </div>
          <div className={styles.setPair}>
            <Field label="Широта" name="latitude" value={w('latitude')} inputMode="decimal" required />
            <Field label="Долгота" name="longitude" value={w('longitude')} inputMode="decimal" required />
          </div>
          <p className={styles.setHint}>Координаты нужны для отметки мастера на смене: радиус 1 км от шинки.</p>
        </div>
      </section>

      <section className={styles.setCard}>
        <div className={styles.setCardHead}>
          <h2>Поздняя отмена</h2>
          <p>За сколько минут до слота отмена считается поздней. Одна цифра и для слота, и для неявки.</p>
        </div>
        <div className={styles.setLate}>
          <Field
            label="Минут до слота"
            name="late_cancel_minutes"
            value={w('late_cancel_minutes')}
            inputMode="numeric"
            required
            hint="Например 30, 15 или 10"
          />
          <ul className={styles.setRules}>
            <li>Позже этого срока: слот не показывается на сайте, бригадир видит его красным, клиенту засчитывается неявка.</li>
            <li>Раньше этого срока: слот снова на сайте, неявки нет.</li>
          </ul>
        </div>
      </section>

      <Feedback state={state} />
      <div className={styles.setActions}>
        <button className={styles.button} type="submit" disabled={busy}>
          {busy ? 'Сохраняем…' : 'Сохранить настройки'}
        </button>
      </div>
    </form>
  );
}

export function PricesForm({ rows, radii, empty }: { rows: PriceRowView[]; radii: string[]; empty: boolean }) {
  const [state, action, busy] = useActionState(savePricesAction, initial);
  const g: Getter = (name, fallback) => state.values?.[name] ?? fallback;
  return (
    <form key={state.n ?? 0} action={action} className={styles.setStack}>
      <section className={styles.setCard}>
        <div className={styles.setCardHead}>
          <h2>Цены шиномонтажа</h2>
          <p>Комплекс за 4 колеса, BYN. Строки: тип машины, столбцы: радиус.</p>
        </div>
        {empty && <p className={styles.setNote}>Цены ещё не заданы. Впишите суммы и сохраните.</p>}
        <div className={styles.setTableWrap}>
          <table className={styles.setTable}>
            <thead>
              <tr>
                <th scope="col">Машина</th>
                {radii.map((r) => (
                  <th scope="col" key={r}>
                    R{r}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.car_type}>
                  <th scope="row">{row.car_type}</th>
                  {row.values.map((c) => (
                    <td key={c.radius}>
                      <input
                        className={styles.setCell}
                        name={'price__' + row.car_type + '__' + c.radius}
                        defaultValue={g('price__' + row.car_type + '__' + c.radius, c.amount)}
                        inputMode="decimal"
                        autoComplete="off"
                        aria-label={row.car_type + ', R' + c.radius}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={styles.setHint}>
          Новые цены действуют только для карточек, созданных после изменения. Уже созданные карточки сохраняют свои цены.
        </p>
      </section>
      <Feedback state={state} />
      <div className={styles.setActions}>
        <button className={styles.button} type="submit" disabled={busy}>
          {busy ? 'Сохраняем…' : 'Сохранить цены'}
        </button>
      </div>
    </form>
  );
}

export function ExtrasForm({ extras }: { extras: ExtraView[] }) {
  const [state, action, busy] = useActionState(saveExtrasAction, initial);
  const g: Getter = (name, fallback) => state.values?.[name] ?? fallback;
  const checked = (name: string, fallback: boolean) => (state.values ? state.values[name] === 'on' : fallback);
  return (
    <form key={state.n ?? 0} action={action} className={styles.setStack}>
      <section className={styles.setCard}>
        <div className={styles.setCardHead}>
          <h2>Допуслуги</h2>
          <p>Клиент отмечает допы галочками. Если цена «от», окончательную цену ставит мастер после осмотра.</p>
        </div>
        {extras.length === 0 && <p className={styles.setNote}>Допов пока нет. Добавьте первый ниже.</p>}
        <div className={styles.setExtras}>
          {extras.map((e) => (
            <div className={styles.setExtra} key={e.id}>
              <label className={`${styles.label} ${styles.setExtraName}`}>
                <span>Название</span>
                <input className={styles.input} name={'name__' + e.id} defaultValue={g('name__' + e.id, e.name)} autoComplete="off" />
              </label>
              <label className={styles.label}>
                <span>Цена, BYN</span>
                <input
                  className={styles.input}
                  name={'price__' + e.id}
                  defaultValue={g('price__' + e.id, e.price)}
                  inputMode="decimal"
                  autoComplete="off"
                />
              </label>
              <label className={styles.label}>
                <span>Слотов подряд</span>
                <input
                  className={styles.input}
                  name={'dur__' + e.id}
                  defaultValue={g('dur__' + e.id, e.duration_slots)}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="нет"
                />
              </label>
              <label className={styles.label}>
                <span>Порядок</span>
                <input
                  className={styles.input}
                  name={'order__' + e.id}
                  defaultValue={g('order__' + e.id, e.sort_order)}
                  inputMode="numeric"
                  autoComplete="off"
                />
              </label>
              <label className={styles.setCheck}>
                <input type="checkbox" name={'from__' + e.id} defaultChecked={checked('from__' + e.id, e.price_from)} />
                <span>Цена «от»</span>
              </label>
            </div>
          ))}
        </div>
      </section>

      <section className={styles.setCard}>
        <div className={styles.setCardHead}>
          <h2>Новый доп</h2>
          <p>Заполните, если нужно добавить услугу. Пустое название: ничего не добавляется.</p>
        </div>
        <div className={styles.setExtra}>
          <label className={`${styles.label} ${styles.setExtraName}`}>
            <span>Название</span>
            <input className={styles.input} name="new_name" defaultValue={g('new_name', '')} autoComplete="off" />
          </label>
          <label className={styles.label}>
            <span>Цена, BYN</span>
            <input className={styles.input} name="new_price" defaultValue={g('new_price', '')} inputMode="decimal" autoComplete="off" />
          </label>
          <label className={styles.label}>
            <span>Слотов подряд</span>
            <input className={styles.input} name="new_dur" defaultValue={g('new_dur', '')} inputMode="numeric" autoComplete="off" placeholder="нет" />
          </label>
          <label className={styles.setCheck}>
            <input type="checkbox" name="new_from" defaultChecked={checked('new_from', false)} />
            <span>Цена «от»</span>
          </label>
        </div>
      </section>

      <Feedback state={state} />
      <div className={styles.setActions}>
        <button className={styles.button} type="submit" disabled={busy}>
          {busy ? 'Сохраняем…' : 'Сохранить допы'}
        </button>
      </div>
    </form>
  );
}
