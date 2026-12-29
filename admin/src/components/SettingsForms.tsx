'use client';

import { useActionState, useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  saveProcessSettingsAction,
  saveSiteSettingsAction,
  type SettingsState,
} from '@/lib/settings-actions';
import { parseLegalInfo } from '@/lib/legal';
import { LATE_CANCEL_MAX_MINUTES } from '@/lib/settings-limits';
import { useRouter } from 'next/navigation';
import { AddressFields } from './AddressFields';
import { FieldHint, FieldTitle } from './FieldHint';
import { HoursFields } from './HoursFields';
import { LegalFields } from './LegalFields';
import { PhoneField } from './PhoneField';
import { ProcessPreview, SitePreview } from './SettingsPreview';
import { reportSettingsDirty, reportSettingsSaved, useManagedFormDirty } from './settings-dirty';
import { useToast } from './ToastProvider';
import styles from './admin.module.css';

const initial: SettingsState = {};

export interface SiteFormValues {
  service_name: string;
  h1: string;
  contacts: string;
  address: string;
  legal_info: string;
  work_hours: string;
  latitude: string;
  longitude: string;
}

export interface ProcessFormValues {
  posts_count: string;
  slot_minutes: string;
  late_cancel_minutes: string;
}

export { ExtrasForm, type ExtraView } from './ExtrasManager';
export { PricesForm, type PriceRowView } from './PricesMatrix';

function pluralPosts(raw: string): string {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) return 'постов';
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'пост';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'поста';
  return 'постов';
}

function Feedback({ state }: { state: SettingsState }) {
  const toast = useToast();

  useEffect(() => {
    if (state.n == null) return;
    if (state.error) toast.error(state.error);
    if (state.message) toast.success(state.message);
  }, [state, toast]);

  if (!state.warnings?.length) return null;

  return (
    <>
      {state.warnings.map((w) => (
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
  desc,
  hint,
  area,
  inputMode,
  required,
}: {
  label: string;
  name: string;
  value: string;
  desc?: string;
  hint?: string;
  area?: boolean;
  inputMode?: 'decimal' | 'numeric' | 'text';
  required?: boolean;
}) {
  const id = useId();
  return (
    <div className={styles.setField}>
      <FieldTitle htmlFor={id} hint={desc} required={required}>
        {label}
      </FieldTitle>
      {area ? (
        <textarea
          id={id}
          className={styles.setArea}
          name={name}
          defaultValue={value}
          rows={2}
        />
      ) : (
        <input
          id={id}
          className={styles.input}
          name={name}
          defaultValue={value}
          inputMode={inputMode}
          autoComplete="off"
        />
      )}
      {hint && <span className={styles.setHint}>{hint}</span>}
    </div>
  );
}

/**
 * Подблок настроек.
 * На десктопе всегда раскрыт; на мобилке (<= 720px) работает как аккордеон со сводкой.
 * Поля внутри остаются в DOM (скрываются через CSS), чтобы FormData всегда отправлял всю форму.
 */
function SettingsGroup({
  title,
  summary,
  emptyHint,
  hint,
  required,
  defaultOpen,
  hasError,
  children,
}: {
  title: string;
  summary: string;
  emptyHint?: string;
  hint?: string;
  required?: boolean;
  defaultOpen?: boolean;
  hasError?: boolean;
  children: ReactNode;
}) {
  const bodyId = useId();
  const [open, setOpen] = useState(Boolean(defaultOpen || hasError));
  const isEmpty = !summary.trim();
  const shown = isEmpty ? emptyHint || 'Пока пусто' : summary;

  return (
    <div
      className={styles.setGroup}
      data-open={open ? 'true' : 'false'}
      data-error={hasError ? 'true' : 'false'}
    >
      <div
        className={styles.setGroupHead}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('button, a')) return;
          setOpen((v) => !v);
        }}
      >
        <div className={styles.setAccMain}>
          <div className={styles.setAccTitleRow}>
            <button
              type="button"
              className={styles.setAccTrigger}
              aria-expanded={open}
              aria-controls={bodyId}
              onClick={() => setOpen((v) => !v)}
            >
              <span className={styles.setGroupTitle}>
                {title}
                {required && <span className={styles.setReq}> *</span>}
              </span>
            </button>
            {hint && (
              <span className={styles.setAccHint}>
                <FieldHint text={hint} title={title} />
              </span>
            )}
          </div>
          <div className={styles.setAccSummaryWrap} aria-hidden={open}>
            <div className={styles.setAccSummaryInner}>
              <button
                type="button"
                className={styles.setAccSummary}
                data-empty={isEmpty ? 'true' : 'false'}
                tabIndex={open ? -1 : 0}
                onClick={() => setOpen(true)}
              >
                {shown}
              </button>
            </div>
          </div>
        </div>
        <button
          type="button"
          className={styles.setAccChevron}
          aria-label={(open ? 'Свернуть блок ' : 'Раскрыть блок ') + title}
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((v) => !v)}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      </div>
      <div className={styles.setGroupBody} id={bodyId}>
        <div className={styles.setGroupBodyInner}>
          <div className={styles.setGroupBodyPad}>{children}</div>
        </div>
      </div>
    </div>
  );
}

function readFormRecord(form: HTMLFormElement): Record<string, string> {
  const out: Record<string, string> = {};
  const fd = new FormData(form);
  for (const [k, v] of fd.entries()) {
    if (typeof v === 'string' && !k.startsWith('$ACTION')) out[k] = v;
  }
  return out;
}

function useLiveForm(
  formRef: React.RefObject<HTMLFormElement | null>,
  resetKey: number,
) {
  const [live, setLive] = useState<Record<string, string>>({});

  const sync = useCallback(() => {
    if (!formRef.current) return;
    setLive(readFormRecord(formRef.current));
  }, [formRef]);

  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    sync();
    const mo = new MutationObserver(() => sync());
    mo.observe(form, { attributes: true, attributeFilter: ['value'], subtree: true });
    return () => mo.disconnect();
  }, [formRef, resetKey, sync]);

  return { live, sync };
}

export function SiteSettingsForm({ v, isNew }: { v: SiteFormValues; isNew: boolean }) {
  const [state, action, busy] = useActionState(saveSiteSettingsAction, initial);
  const router = useRouter();
  const lastN = useRef<number | undefined>(undefined);
  const formRef = useRef<HTMLFormElement>(null);
  const { live, sync } = useLiveForm(formRef, state.n ?? 0);
  useManagedFormDirty(formRef, state);
  useEffect(() => {
    if (state.n == null || state.n === lastN.current) return;
    lastN.current = state.n;
    if (state.message && !state.error) router.refresh();
  }, [state, router]);
  const g: Getter = (name, fallback) => state.values?.[name] ?? fallback;
  const w = (k: keyof SiteFormValues) => g(k, v[k]);
  const legal = parseLegalInfo(w('legal_info'));
  const legalName = g('legal_name', legal.legalName);
  const unp = g('unp', legal.unp);
  const errs = state.errorGroups ?? [];
  const lv = (name: string, fallback: string) => (name in live ? live[name] : fallback);

  const nameSummary = [w('service_name').trim(), w('h1').trim()].filter(Boolean).join(' · ');
  const phoneSummary = w('contacts').trim();
  const addrSummary = w('address').trim();
  const hoursSummary = lv('work_hours', w('work_hours')).trim();
  const legalSummary = [legalName.trim(), unp.trim() ? 'УНП ' + unp.trim() : '']
    .filter(Boolean)
    .join(' · ');

  return (
    <div className={styles.setTwoCol}>
      <form
        ref={formRef}
        key={state.n ?? 0}
        action={action}
        className={styles.setStack}
        data-dirty-managed="true"
        onInput={sync}
        onChange={sync}
      >
      {isNew && (
        <p className={styles.setNote}>
          Настройки ещё не заполнены. Заполните поля и сохраните. Поля со звёздочкой обязательны.
        </p>
      )}
      <section className={styles.setCard}>
        <div className={styles.setCardHead}>
          <h2>Данные на сайте</h2>
          <p>Название, контакты, адрес, часы работы и реквизиты, которые видит клиент.</p>
        </div>
        <div className={styles.setGroups}>
          <SettingsGroup
            title="Режим работы"
            summary={hoursSummary}
            emptyHint="Рабочие дни и время открытия"
            defaultOpen
            required
            hint="Отметьте рабочие дни и выберите время. Сезон можно задать отдельно."
            hasError={errs.includes('hours')}
          >
            <HoursFields value={w('work_hours')} />
          </SettingsGroup>

          <SettingsGroup
            title="Название и заголовок"
            summary={nameSummary}
            emptyHint="Название сервиса и заголовок на главной"
            hasError={errs.includes('name')}
          >
            <div className={styles.setGrid}>
              <Field
                label="Название сервиса"
                name="service_name"
                value={w('service_name')}
                desc="Как сервис называется на сайте, в шапке и в документах."
                required
              />
              <Field
                label="Заголовок главной страницы"
                name="h1"
                value={w('h1')}
                desc="Крупный заголовок на первом экране. Если пусто, берётся название сервиса."
              />
            </div>
          </SettingsGroup>

          <SettingsGroup
            title="Контакты"
            summary={phoneSummary}
            emptyHint="Телефон для записи и звонков клиентов"
            hasError={errs.includes('contacts')}
          >
            <PhoneField value={w('contacts')} required />
          </SettingsGroup>

          <SettingsGroup
            title="Адрес"
            summary={addrSummary}
            emptyHint="Город, улица, дом и точка на карте"
            required
            hint="Куда едет клиент. Город выберите из списка, улицу начните вводить и возьмите из подсказок."
            hasError={errs.includes('address')}
          >
            <AddressFields
              value={w('address')}
              latitude={w('latitude')}
              longitude={w('longitude')}
              initialManual={state.openCoords}
              required
              hideTitle
            />
          </SettingsGroup>

          <SettingsGroup
            title="Реквизиты"
            summary={legalSummary}
            emptyHint="ИП или юрлицо и УНП для подвала сайта"
            hasError={errs.includes('legal')}
          >
            <LegalFields legalName={legalName} unp={unp} />
          </SettingsGroup>
        </div>
      </section>

      <Feedback state={state} />
      <div className={styles.setActions}>
        <button className={styles.button} type="submit" disabled={busy}>
          {busy ? 'Сохраняем…' : 'Сохранить данные сайта'}
        </button>
      </div>
      </form>
      <SitePreview
        data={{
          service_name: lv('service_name', w('service_name')),
          h1: lv('h1', w('h1')),
          contacts: lv('contacts', w('contacts')),
          address: lv('address', w('address')),
          work_hours: lv('work_hours', w('work_hours')),
          latitude: lv('latitude', w('latitude')),
          longitude: lv('longitude', w('longitude')),
          legal_name: lv('legal_name', legalName),
          unp: lv('unp', unp),
        }}
      />
    </div>
  );
}

const POST_CHOICES = [1, 2, 3, 4, 5, 6];
const SLOT_CHOICES = [15, 20, 30, 45, 60];
const LATE_PRESETS = [10, 15, 30, 60];

const HINT_PROCESS =
  'Эти параметры управляют сеткой свободного времени на сайте и правилом отмены записи. Уже созданные записи не меняются.';

function ProcIcon({ kind }: { kind: 'posts' | 'slot' | 'late' }) {
  const common = {
    width: 20,
    height: 20,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
  };

  if (kind === 'posts') {
    return (
      <svg {...common}>
        <rect x="3" y="10" width="5" height="10" rx="1.2" />
        <rect x="9.5" y="6" width="5" height="14" rx="1.2" />
        <rect x="16" y="3" width="5" height="17" rx="1.2" />
      </svg>
    );
  }

  if (kind === 'slot') {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="8.2" />
        <path d="M12 7.8v4.4l3 1.8" />
      </svg>
    );
  }

  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="8.2" />
      <path d="M12 8v5" />
      <circle cx="12" cy="16.2" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

function parsePostsVal(raw: string): number {
  const n = Number(raw.trim());
  return Number.isInteger(n) && n >= 1 && n <= 20 ? n : 1;
}

function parseSlotVal(raw: string): number {
  const n = Number(raw.trim());
  return Number.isInteger(n) && n >= 5 && n <= 240 ? n : 30;
}

function formatCutoff10(minutes: number): string {
  const clamped = Math.max(0, Math.min(LATE_CANCEL_MAX_MINUTES, minutes));
  const total = 10 * 60 - clamped;
  const hh = String(Math.floor(total / 60)).padStart(2, '0');
  const mm = String(total % 60).padStart(2, '0');
  return hh + ':' + mm;
}

export function ProcessSettingsForm({
  v,
  pendingNote,
  isNew,
}: {
  v: ProcessFormValues;
  pendingNote: string | null;
  isNew: boolean;
}) {
  const [state, action, busy] = useActionState(saveProcessSettingsAction, initial);
  const [base, setBase] = useState(() => ({
    posts: parsePostsVal(v.posts_count),
    slot: parseSlotVal(v.slot_minutes),
    late: v.late_cancel_minutes.trim() || '10',
  }));
  const [posts, setPosts] = useState<number>(() => parsePostsVal(v.posts_count));
  const [slot, setSlot] = useState<number>(() => parseSlotVal(v.slot_minutes));
  const [late, setLate] = useState<string>(() => v.late_cancel_minutes.trim() || '10');
  const currentRef = useRef({ posts, slot, late });
  currentRef.current = { posts, slot, late };
  const lastN = useRef<number | undefined>(undefined);

  useEffect(() => {
    const next = {
      posts: parsePostsVal(v.posts_count),
      slot: parseSlotVal(v.slot_minutes),
      late: v.late_cancel_minutes.trim() || '10',
    };
    setBase(next);
    setPosts(next.posts);
    setSlot(next.slot);
    setLate(next.late);
  }, [v.posts_count, v.slot_minutes, v.late_cancel_minutes]);

  useEffect(() => {
    if (state.n == null || state.n === lastN.current) return;
    lastN.current = state.n;
    if (state.message && !state.error) {
      setBase({
        posts: currentRef.current.posts,
        slot: currentRef.current.slot,
        late: currentRef.current.late.trim(),
      });
      reportSettingsSaved();
    }
  }, [state.n, state.message, state.error]);

  const isDirty =
    posts !== base.posts ||
    slot !== base.slot ||
    late.trim() !== base.late.trim();

  useEffect(() => {
    reportSettingsDirty(isDirty);
  }, [isDirty]);

  useEffect(() => {
    return () => reportSettingsDirty(false);
  }, []);

  function resetChanges() {
    setPosts(base.posts);
    setSlot(base.slot);
    setLate(base.late);
  }

  function handleLateInput(raw: string) {
    const digits = raw.replace(/\D/g, '');
    if (digits === '') {
      setLate('');
      return;
    }
    const num = Math.min(LATE_CANCEL_MAX_MINUTES, Number(digits));
    setLate(String(num));
  }

  const postChoices = POST_CHOICES.includes(posts)
    ? POST_CHOICES
    : [...POST_CHOICES, posts].sort((a, b) => a - b);
  const slotChoices = SLOT_CHOICES.includes(slot)
    ? SLOT_CHOICES
    : [...SLOT_CHOICES, slot].sort((a, b) => a - b);

  const lateTrim = late.trim();
  const lateNum = lateTrim !== '' ? Number(lateTrim) : NaN;
  const lateValid =
    Number.isInteger(lateNum) && lateNum >= 0 && lateNum <= LATE_CANCEL_MAX_MINUTES;
  const isCustomLate = lateTrim === '' || !LATE_PRESETS.includes(lateNum);
  const cutoff = lateValid ? formatCutoff10(lateNum) : '09:50';

  return (
    <div className={styles.setTwoCol}>
      <form
        action={action}
        className={styles.setStack}
        data-dirty-managed="true"
      >
        <input type="hidden" name="posts_count" value={String(posts)} />
        <input type="hidden" name="slot_minutes" value={String(slot)} />
        <input type="hidden" name="late_cancel_minutes" value={lateTrim} />

        {isNew && (
          <p className={styles.setNote}>
            Параметры записи ещё не сохранены. Проверьте значения и нажмите «Сохранить».
          </p>
        )}

        <section className={styles.procHeadCard}>
          <div className={styles.setCardHead + ' ' + styles.pmCardHead}>
            <div>
              <div className={styles.pmHeadTitle}>
                <h2>Настройки записи</h2>
                <FieldHint title="Настройки записи" text={HINT_PROCESS} />
              </div>
              <p>Сколько машин принимаем одновременно и как работает отмена</p>
            </div>

            <div className={styles.pmHeadActions}>
              {isDirty ? (
                <>
                  <button
                    type="button"
                    className={styles.pmHeadCancel}
                    onClick={resetChanges}
                    disabled={busy}
                  >
                    Отменить
                  </button>
                  <button type="submit" className={styles.pmHeadSaveActive} disabled={busy}>
                    {busy ? 'Сохраняем…' : 'Сохранить'}
                  </button>
                </>
              ) : (
                <button type="submit" className={styles.pmHeadSaveIdle} disabled>
                  {busy ? 'Сохраняем…' : 'Сохранить'}
                </button>
              )}
            </div>
          </div>
        </section>

        <div className={styles.procCards}>
          <section className={styles.procCard}>
            <div className={styles.procCardHead}>
              <span className={styles.procCardBadge} aria-hidden="true">
                <ProcIcon kind="posts" />
              </span>
              <div className={styles.procCardTitles}>
                <h3 className={styles.procCardTitle}>Сколько постов работает</h3>
                <p className={styles.procCardDesc}>
                  Сколько машин мастера могут обслуживать одновременно.
                </p>
              </div>
            </div>
            <div className={styles.procPostsGrid} role="group" aria-label="Сколько постов работает">
              {postChoices.map((n) => {
                const active = n === posts;
                return (
                  <button
                    key={n}
                    type="button"
                    className={active ? styles.procTileOn : styles.procTile}
                    aria-pressed={active}
                    onClick={() => setPosts(n)}
                  >
                    <b>{n}</b>
                    <span>{pluralPosts(String(n))}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className={styles.procCard}>
            <div className={styles.procCardHead}>
              <span className={styles.procCardBadge} aria-hidden="true">
                <ProcIcon kind="slot" />
              </span>
              <div className={styles.procCardTitles}>
                <h3 className={styles.procCardTitle}>Время на одну машину</h3>
                <p className={styles.procCardDesc}>
                  Среднее время работы с одним авто. От него зависит шаг свободного времени на
                  сайте.
                </p>
              </div>
            </div>
            <div className={styles.procSlotsGrid} role="group" aria-label="Время на одну машину">
              {slotChoices.map((m) => {
                const active = m === slot;
                return (
                  <button
                    key={m}
                    type="button"
                    className={active ? styles.procTileOn : styles.procTile}
                    aria-pressed={active}
                    onClick={() => setSlot(m)}
                  >
                    <b>{m}</b>
                    <span>мин</span>
                  </button>
                );
              })}
            </div>
            {pendingNote && <p className={styles.procPending}>{pendingNote}</p>}
          </section>

          <section className={styles.procCard}>
            <div className={styles.procCardHead}>
              <span className={styles.procCardBadge} aria-hidden="true">
                <ProcIcon kind="late" />
              </span>
              <div className={styles.procCardTitles}>
                <h3 className={styles.procCardTitle}>Поздняя отмена</h3>
                <p className={styles.procCardDesc}>
                  Если клиент отменяет запись в последний момент, нового уже не успеть позвать.
                  Выберите, за сколько минут до визита отмена считается поздней и засчитывается
                  как неявка.
                </p>
              </div>
            </div>

            <div className={styles.procLateRow}>
              <div className={styles.procLatePresets} role="group" aria-label="Пресеты поздней отмены">
                {LATE_PRESETS.map((m) => {
                  const active = lateValid && lateNum === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      className={active ? styles.procChipOn : styles.procChip}
                      aria-pressed={active}
                      onClick={() => setLate(String(m))}
                    >
                      {m} мин
                    </button>
                  );
                })}
              </div>

              <label
                className={
                  isCustomLate ? styles.procCustomWrapOn : styles.procCustomWrap
                }
              >
                <span className={styles.procCustomLabel}>Своё</span>
                <input
                  className={styles.procCustomInput}
                  type="text"
                  inputMode="numeric"
                  value={late}
                  onChange={(e) => handleLateInput(e.target.value)}
                  placeholder="0"
                  aria-label={
                    'Своё время поздней отмены в минутах (от 0 до ' + LATE_CANCEL_MAX_MINUTES + ')'
                  }
                />
                <span className={styles.procCustomUnit}>мин</span>
              </label>
            </div>

            <div className={styles.procExample}>
              {!lateValid ? (
                <span>
                  Введите число минут от 0 до {LATE_CANCEL_MAX_MINUTES} (0 — без поздней отмены).
                </span>
              ) : lateNum === 0 ? (
                <span>
                  Отмена в любой момент считается обычной и возвращает время на сайт без неявки.
                </span>
              ) : (
                <span>
                  Запись на <b>10:00</b>: отмена до <b>{cutoff}</b> освободит время на сайте,
                  позже <b>{cutoff}</b> отметится как неявка.
                </span>
              )}
            </div>
          </section>
        </div>

        <Feedback state={state} />

        {isDirty && (
          <div className={styles.pmStickyBar}>
            <div className={styles.pmStickyLeft}>
              <span className={styles.pmStickyDot} aria-hidden="true" />
              <span>Есть несохранённые правки</span>
            </div>
            <div className={styles.pmStickyRight}>
              <button
                type="button"
                className={styles.pmStickyCancel}
                onClick={resetChanges}
                disabled={busy}
              >
                Отменить
              </button>
              <button className={styles.button} type="submit" disabled={busy}>
                {busy ? 'Сохраняем…' : 'Сохранить'}
              </button>
            </div>
          </div>
        )}
      </form>

      <ProcessPreview
        data={{
          posts_count: String(posts),
          slot_minutes: String(slot),
          late_cancel_minutes: lateTrim,
          pendingNote,
        }}
      />
    </div>
  );
}
