'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  MAX_PHOTOS,
  MAX_PHOTO_BYTES,
  RADII,
  SEASONS,
  TERMS,
  addMonths,
  formatRuDate,
  inferTerm,
  parseRuDate,
  storagePrice,
  suggestCell,
  validateIntake,
  type HranenieData,
  type IntakeInput,
  type Season,
  type Term,
} from '@/lib/hranenie';
import { createSetAction } from './actions';
import { Field, PaymentBlock, Pills, usePayment } from './PaymentFields';
import { ErrorLine, kassaTail, useMutation } from './SetDetail';
import s from './hranenie.module.css';

/** Сжимает фото до JPEG, чтобы оно прошло в серверный экшен. */
async function compress(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    for (const [side, q] of [
      [1280, 0.8],
      [1024, 0.7],
      [800, 0.6],
    ] as const) {
      const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      const out = c.toDataURL('image/jpeg', q);
      if ((out.length - 23) * 0.75 <= MAX_PHOTO_BYTES) return out;
    }
    throw new Error('too big');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function maskDate(v: string) {
  const d = v.replace(/\D/g, '').slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('.');
}

export function IntakeDrawer({
  data,
  onClose,
  onCreated,
}: {
  data: HranenieData;
  onClose: () => void;
  onCreated: (id: number) => void;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const radiusId = useId();
  const today = data.todayIso;
  const [cell, setCell] = useState(() => suggestCell(data.sets));
  const [plate, setPlate] = useState('');
  const [client, setClient] = useState('');
  const [phone, setPhone] = useState('');
  const [car, setCar] = useState('');
  const [radius, setRadius] = useState(18);
  const [qty, setQty] = useState('4');
  const [season, setSeason] = useState<Season>('winter');
  const [withRims, setWithRims] = useState(true);
  const [term, setTerm] = useState<Term>(6);
  const [until, setUntil] = useState(() => formatRuDate(addMonths(today, 6)));
  const [photos, setPhotos] = useState<string[]>([]);
  const [busyPhoto, setBusyPhoto] = useState(false);
  const [manual, setManual] = useState(false);
  const pay = usePayment(storagePrice(18, true, 6, 4, data.tariffBase));
  const m = useMutation();

  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const root = ref.current;
    root?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return closeRef.current();
      if (e.key !== 'Tab' || !root) return;
      const nodes = Array.from(
        root.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([type=file]), select',
        ),
      );
      if (!nodes.length) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const cur = document.activeElement;
      if (e.shiftKey && (cur === first || cur === root)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && cur === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prev?.focus?.({ preventScroll: true });
    };
  }, []);

  const reprice = (p: { radius?: number; withRims?: boolean; term?: Term; qty?: string }) => {
    if (manual) return;
    const n = Number(p.qty ?? qty);
    const price = storagePrice(
      p.radius ?? radius,
      p.withRims ?? withRims,
      p.term ?? term,
      n >= 1 && n <= 8 ? n : 4,
      data.tariffBase,
    );
    pay.setAmount(String(price));
  };

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusyPhoto(true);
    try {
      const next = [...photos];
      for (const f of Array.from(files).slice(0, MAX_PHOTOS - photos.length))
        next.push(await compress(f));
      setPhotos(next);
      m.setError('');
    } catch {
      m.setError('Не удалось прочитать фото. Выберите JPG, PNG или WebP.');
    } finally {
      setBusyPhoto(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const input: IntakeInput = {
      cell,
      plate,
      client,
      phone,
      car,
      radius,
      qty,
      season,
      withRims,
      paidUntil: until,
      photos,
      ...pay.input,
    };
    const check = validateIntake(input, today);
    if (!check.ok) return m.setError(check.error);
    if (data.sets.some((x) => x.status !== 'released' && x.cell === check.value.cell))
      return m.setError('Ячейка ' + check.value.cell + ' уже занята. Выберите другую.');
    m.submit(
      () => createSetAction(input),
      (r) => {
        onCreated(r.id);
        return 'Комплект принят' + kassaTail(r.inKassa);
      },
    );
  };

  return createPortal(
    <div className={s.layer + ' ' + s.tokens}>
      <div className={s.backdrop} onClick={onClose} aria-hidden="true" />
      <form
        ref={ref}
        className={s.drawer}
        role="dialog"
        aria-modal="true"
        aria-label="Приёмка комплекта"
        tabIndex={-1}
        onSubmit={onSubmit}
        noValidate
      >
        <div className={s.drHead}>
          <h2 className={s.drTitle}>Приёмка комплекта</h2>
          <button type="button" className={s.drClose} onClick={onClose} aria-label="Закрыть">
            ✕
          </button>
        </div>
        <div className={s.drBody}>
          <div className={s.row2}>
            <Field label="Ячейка / стеллаж" mono value={cell} onChange={setCell} maxLength={12} />
            <Field
              label="Госномер авто"
              mono
              value={plate}
              onChange={setPlate}
              placeholder="7742 KP-7"
              maxLength={16}
            />
          </div>
          <div className={s.row2}>
            <Field
              label="Имя клиента"
              value={client}
              onChange={setClient}
              placeholder="Дмитрий Орлов"
              maxLength={80}
            />
            <Field
              label="Телефон"
              mono
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={setPhone}
              placeholder="+375 29 …"
              maxLength={20}
            />
          </div>
          <div className={s.row3}>
            <Field
              label="Автомобиль"
              value={car}
              onChange={setCar}
              placeholder="Kia Sportage"
              maxLength={60}
            />
            <div className={s.field}>
              <label className={s.lbl} htmlFor={radiusId}>
                Радиус
              </label>
              <select
                id={radiusId}
                className={s.input + ' ' + s.mono}
                value={radius}
                onChange={(e) => {
                  const r = Number(e.target.value);
                  setRadius(r);
                  reprice({ radius: r });
                }}
              >
                {RADII.map((r) => (
                  <option key={r} value={r}>
                    R{r}
                  </option>
                ))}
              </select>
            </div>
            <Field
              label="Кол-во"
              mono
              inputMode="numeric"
              value={qty}
              maxLength={1}
              onChange={(v) => {
                const n = v.replace(/\D/g, '');
                setQty(n);
                reprice({ qty: n });
              }}
            />
          </div>
          <Pills label="Сезон" options={SEASONS} value={season} onChange={setSeason} />
          <Pills
            label="Комплектация"
            options={[
              { id: true, label: 'На дисках' },
              { id: false, label: 'Без дисков' },
            ]}
            value={withRims}
            onChange={(v) => {
              setWithRims(v);
              reprice({ withRims: v });
            }}
          />
          <Pills
            label="Срок хранения"
            options={TERMS.map((t) => ({ id: t, label: t + ' мес' }))}
            value={term}
            onChange={(t) => {
              setTerm(t);
              setUntil(formatRuDate(addMonths(today, t)));
              reprice({ term: t });
            }}
          />
          <div className={s.row2}>
            <Field
              label="Оплачено до"
              mono
              inputMode="numeric"
              placeholder="ДД.ММ.ГГГГ"
              value={until}
              maxLength={10}
              onChange={(v) => {
                const masked = maskDate(v);
                setUntil(masked);
                const iso = parseRuDate(masked);
                if (iso && iso > today) {
                  const t = inferTerm(today, iso);
                  setTerm(t);
                  reprice({ term: t });
                }
              }}
            />
            <Field
              label={manual ? 'Сумма (BYN)' : 'Сумма (BYN) · по тарифу'}
              mono
              inputMode="decimal"
              value={pay.st.amount}
              onChange={(v) => {
                setManual(true);
                pay.setAmount(v);
              }}
            />
          </div>
          <PaymentBlock pay={pay} hasShift={data.hasOpenShift} />
          {!data.hasOpenShift && (
            <p className={s.note}>
              Открытой смены нет: оплата сохранится в истории, но не попадёт в сверку «Кассы».
            </p>
          )}
          {data.caps.photos && (
            <div className={s.field}>
              <span className={s.lbl}>Фото приёмки (1–2 фото состояния)</span>
              {photos.length > 0 && (
                <div className={s.previews}>
                  {photos.map((p, i) => (
                    <div key={i} className={s.preview}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p} alt={'Фото ' + (i + 1)} />
                      <button
                        type="button"
                        className={s.previewDel}
                        aria-label={'Убрать фото ' + (i + 1)}
                        onClick={() => setPhotos(photos.filter((_, j) => j !== i))}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                hidden
                onChange={(e) => void addFiles(e.target.files)}
              />
              {photos.length < MAX_PHOTOS && (
                <button
                  type="button"
                  className={s.upload}
                  disabled={busyPhoto}
                  onClick={() => fileRef.current?.click()}
                >
                  {busyPhoto ? 'Готовим фото…' : '+ Добавить фото состояния'}
                </button>
              )}
            </div>
          )}
        </div>
        <div className={s.drFoot}>
          <ErrorLine text={m.error} />
          <div className={s.panelBtns}>
            <button
              type="button"
              className={s.btn + ' ' + s.ghost + ' ' + s.grow}
              onClick={onClose}
            >
              Отмена
            </button>
            <button
              type="submit"
              className={s.primary + ' ' + s.growMore}
              disabled={m.pending || busyPhoto}
            >
              {m.pending ? 'Сохраняем…' : 'Принять на склад'}
            </button>
          </div>
        </div>
      </form>
    </div>,
    document.body,
  );
}
