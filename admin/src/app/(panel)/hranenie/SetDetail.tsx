'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ToastProvider';
import type { HranenieResult } from '@/lib/hranenie-data';
import {
  MAX_NOTES,
  TERMS,
  byn,
  canRelease,
  extendPaidUntil,
  formatRuDate,
  nextReleaseStep,
  payLabel,
  reminderText,
  setSpecs,
  setTitle,
  shiftLink,
  statusView,
  storagePrice,
  telHref,
  validateDetails,
  validateRenewal,
  type HranenieData,
  type ReleaseStep,
  type StorageSet,
  type Term,
} from '@/lib/hranenie';
import { releaseSetAction, renewSetAction, updateDetailsAction } from './actions';
import { Field, PaymentBlock, Pills, usePayment } from './PaymentFields';
import s from './hranenie.module.css';

export function useMutation() {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const submit = (
    call: () => Promise<HranenieResult>,
    done: (r: Extract<HranenieResult, { ok: true }>) => string,
  ) => {
    setError('');
    start(async () => {
      try {
        const r = await call();
        if (!r.ok) return setError(r.error);
        toast.success(done(r));
        router.refresh();
      } catch {
        setError('Нет связи с сервером. Попробуйте ещё раз.');
      }
    });
  };
  return { pending, error, setError, submit };
}

export function kassaTail(inKassa?: boolean) {
  return inKassa ? ' · оплата записана в «Кассу»' : ' · оплата сохранена без смены';
}

export function ErrorLine({ text }: { text: string }) {
  return text ? (
    <p className={s.error} role="alert">
      {text}
    </p>
  ) : null;
}

function WheelIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3" />
      <path d="M12 4v5M12 15v5M4 12h5M15 12h5" />
    </svg>
  );
}

const TERM_OPTS = TERMS.map((t) => ({ id: t, label: t + ' мес' }));

function RenewPanel({
  set,
  data,
  onClose,
}: {
  set: StorageSet;
  data: HranenieData;
  onClose: () => void;
}) {
  const price = (t: Term) =>
    storagePrice(set.radius, set.withRims, t, set.qty ?? 4, data.tariffBase);
  const [months, setMonths] = useState<Term>(6);
  const pay = usePayment(price(6));
  const m = useMutation();
  const until = extendPaidUntil(set.paidUntil, data.todayIso, months);
  const mixed = pay.st.method === 'mixed';

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const input = { id: set.id, months, expectedUntil: set.paidUntil, ...pay.input };
    const check = validateRenewal(input);
    if (!check.ok) return m.setError(check.error);
    m.submit(
      () => renewSetAction(input),
      (r) => {
        onClose();
        return 'Срок продлён до ' + formatRuDate(r.paidUntil ?? until) + kassaTail(r.inKassa);
      },
    );
  };

  return (
    <form className={s.panel} onSubmit={onSubmit} noValidate>
      <h3 className={s.epTitle}>Продление хранения{set.cell ? ' · ячейка ' + set.cell : ''}</h3>
      <div className={s.row2 + ' ' + s.stack}>
        <Pills
          label="Продлить на срок"
          options={TERM_OPTS}
          value={months}
          onChange={(t) => {
            setMonths(t);
            pay.setAmount(String(price(t)));
          }}
        />
        <Field
          label={mixed ? 'Итого к оплате (BYN)' : 'Сумма доплаты (BYN)'}
          mono
          inputMode="decimal"
          value={pay.st.amount}
          readOnly={mixed}
          onChange={pay.setAmount}
        />
      </div>
      <PaymentBlock pay={pay} hasShift={data.hasOpenShift} />
      <p className={s.note}>
        Новый срок «Оплачено до»: <span className={s.mono}>{formatRuDate(until)}</span>.{' '}
        {data.hasOpenShift
          ? 'Оплата уйдёт в сверку «Кассы» текущей смены.'
          : 'Открытой смены нет: оплата сохранится в истории, но не попадёт в сверку «Кассы».'}
      </p>
      <ErrorLine text={m.error} />
      <div className={s.panelBtns}>
        <button type="submit" className={s.btn + ' ' + s.warm + ' ' + s.grow} disabled={m.pending}>
          {m.pending ? 'Сохраняем…' : 'Сохранить продление'}
        </button>
        <button type="button" className={s.btn + ' ' + s.ghost} onClick={onClose}>
          Отмена
        </button>
      </div>
    </form>
  );
}

function ReleasePanel({
  set,
  step,
  onCancel,
  onDone,
}: {
  set: StorageSet;
  step: ReleaseStep;
  onCancel: () => void;
  onDone: () => void;
}) {
  const m = useMutation();
  const where = set.cell ? 'ячейки ' + set.cell : 'комплекта';
  return (
    <div className={s.panel} role="group" aria-label="Подтверждение выдачи">
      <h3 className={s.epTitle}>
        Подтвердить выдачу {where} ({setTitle(set)})?
      </h3>
      <p className={s.note}>
        Комплект перейдёт в архив «Выдано»
        {set.cell ? ', а ячейка ' + set.cell + ' освободится для новой приёмки.' : '.'}
        {set.status === 'overdue'
          ? ' Срок хранения просрочен: проверьте, не нужна ли доплата.'
          : ''}
      </p>
      <ErrorLine text={m.error} />
      <div className={s.panelBtns}>
        <button
          type="button"
          className={s.btn + ' ' + s.danger + ' ' + s.grow}
          disabled={m.pending || !canRelease(step, set)}
          onClick={() => {
            if (!canRelease(step, set)) return;
            m.submit(
              () => releaseSetAction({ id: set.id, confirmed: true }),
              () => {
                onDone();
                return set.cell
                  ? 'Комплект ' + set.cell + ' выдан · ячейка освобождена'
                  : 'Комплект выдан';
              },
            );
          }}
        >
          {m.pending ? 'Оформляем…' : 'Подтвердить выдачу'}
        </button>
        <button type="button" className={s.btn + ' ' + s.ghost} onClick={onCancel} autoFocus>
          Отмена
        </button>
      </div>
    </div>
  );
}

function EditPanel({
  set,
  data,
  onClose,
}: {
  set: StorageSet;
  data: HranenieData;
  onClose: () => void;
}) {
  const [cell, setCell] = useState(set.cell);
  const [notes, setNotes] = useState(set.notes);
  const m = useMutation();
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const input = {
      id: set.id,
      ...(data.caps.cell ? { cell } : {}),
      ...(data.caps.notes ? { notes } : {}),
    };
    const check = validateDetails(input);
    if (!check.ok) return m.setError(check.error);
    m.submit(
      () => updateDetailsAction(input),
      () => {
        onClose();
        return 'Изменения сохранены';
      },
    );
  };
  return (
    <form className={s.panel} onSubmit={onSubmit} noValidate>
      <h3 className={s.epTitle}>Ячейка и заметка</h3>
      {data.caps.cell && (
        <Field label="Ячейка / стеллаж" mono value={cell} onChange={setCell} maxLength={12} />
      )}
      {data.caps.notes && (
        <Field
          label="Заметка"
          value={notes}
          onChange={setNotes}
          maxLength={MAX_NOTES}
          placeholder="Например, скол на диске"
        />
      )}
      <ErrorLine text={m.error} />
      <div className={s.panelBtns}>
        <button type="submit" className={s.btn + ' ' + s.grow} disabled={m.pending}>
          {m.pending ? 'Сохраняем…' : 'Сохранить'}
        </button>
        <button type="button" className={s.btn + ' ' + s.ghost} onClick={onClose}>
          Отмена
        </button>
      </div>
    </form>
  );
}

type Panel = 'none' | 'renew' | 'release' | 'edit';

export function SetDetail({
  set,
  data,
  onBack,
}: {
  set: StorageSet;
  data: HranenieData;
  onBack: () => void;
}) {
  const [panel, setPanel] = useState<Panel>('none');
  const [step, setStep] = useState<ReleaseStep>('idle');
  const toast = useToast();
  const st = statusView(set);
  const released = set.status === 'released';
  const urgent = set.status === 'overdue' || set.status === 'expiring';
  const last = set.lastPayment;
  const specs = [...setSpecs(set), set.qty ? set.qty + ' шт' : ''].filter(Boolean).join(' · ');
  const canEdit = !released && (data.caps.cell || data.caps.notes);
  const close = () => {
    setPanel('none');
    setStep(nextReleaseStep(step, 'cancel'));
  };

  const remind = async () => {
    try {
      await navigator.clipboard.writeText(reminderText(set));
      toast.success('Текст напоминания скопирован · отправьте его клиенту');
    } catch {
      toast.error('Не удалось скопировать текст напоминания');
    }
  };

  return (
    <>
      <div className={s.backRow}>
        <button type="button" className={s.back} onClick={onBack}>
          ← К списку
        </button>
        <span className={s.pSub + ' ' + s.mono}>{set.cell}</span>
      </div>
      <div className={s.detHead}>
        <div className={s.grow}>
          <h2 className={s.detTitle}>
            {set.cell ? 'Ячейка ' + set.cell + ' · ' : ''}
            {setTitle(set)}
          </h2>
          <div className={s.detSub}>
            {set.plate && <span className={s.mono}>{set.plate}</span>}
            {set.plate && specs ? ' · ' : ''}
            {specs}
            {canEdit && (
              <button
                type="button"
                className={s.link}
                title="Изменить ячейку или заметку"
                onClick={() => setPanel('edit')}
              >
                изменить
              </button>
            )}
          </div>
        </div>
        <span className={s.detStatus + ' ' + s[st.tone]}>
          <span className={s.dot} aria-hidden="true" />
          {st.text}
        </span>
      </div>

      <dl className={s.kv}>
        <div className={s.kvRow}>
          <dt>Клиент</dt>
          <dd>
            {set.client || 'Не указан'}
            {set.phone && (
              <a className={s.phone} href={telHref(set.phone)}>
                {set.phone}
              </a>
            )}
          </dd>
        </div>
        <div className={s.kvRow}>
          <dt>Срок хранения</dt>
          <dd>
            {set.acceptedAt && (
              <span className={s.sub}>принят {formatRuDate(set.acceptedAt)} · </span>
            )}
            {set.paidUntil ? (
              <span className={s.mono + ' ' + (urgent ? s[st.tone] : '')}>
                до {formatRuDate(set.paidUntil)}
              </span>
            ) : (
              <span className={s.sub}>не указан</span>
            )}
          </dd>
        </div>
        <div className={s.kvRow}>
          <dt>Последняя оплата</dt>
          <dd>
            {last ? (
              <>
                <span className={s.mono + ' ' + s.nowrap}>{byn(last.amount)}</span>{' '}
                <span className={s.sub}>
                  · {payLabel(last)} · {last.inKassa ? 'проведено в «Кассе»' : 'без смены'}
                </span>
              </>
            ) : (
              <span className={s.sub}>не отмечена</span>
            )}
          </dd>
        </div>
        {set.payments.length > 1 && (
          <div className={s.kvRow}>
            <dt>История оплат</dt>
            <dd className={s.history}>
              {[...set.payments].reverse().map((p, i) => (
                <span key={i} className={s.sub}>
                  <span className={s.mono}>{formatRuDate(p.date)}</span> ·{' '}
                  {p.kind === 'renewal'
                    ? 'продление' + (p.months ? ' на ' + p.months + ' мес' : '')
                    : 'приёмка'}{' '}
                  · <span className={s.mono + ' ' + s.nowrap}>{byn(p.amount)}</span>
                </span>
              ))}
            </dd>
          </div>
        )}
        {set.notes && (
          <div className={s.kvRow}>
            <dt>Заметка</dt>
            <dd className={s.sub}>{set.notes}</dd>
          </div>
        )}
        <div className={s.kvRow + ' ' + s.kvLast}>
          <dt>Связь со сменой</dt>
          <dd className={s.sub}>{shiftLink(set)}</dd>
        </div>
      </dl>

      <div className={s.photos}>
        <div className={s.photosHead}>
          <span className={s.photosLbl}>Фото приёмки ({set.photos.length})</span>
          <span className={s.pSub + ' ' + s.mono}>{formatRuDate(set.acceptedAt)}</span>
        </div>
        {set.photos.length ? (
          <div className={s.photosRow}>
            {set.photos.map((p) => {
              const body = (
                <>
                  <span className={s.photoImg}>
                    {p.url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.url} alt="" loading="lazy" />
                    ) : (
                      <WheelIcon />
                    )}
                  </span>
                  <span className={s.photoLbl}>{p.label}</span>
                </>
              );
              return p.url ? (
                <a key={p.path} className={s.photo} href={p.url} target="_blank" rel="noreferrer">
                  {body}
                </a>
              ) : (
                <div key={p.path} className={s.photo}>
                  {body}
                </div>
              );
            })}
          </div>
        ) : (
          <p className={s.note}>Фото при приёмке не добавлены</p>
        )}
      </div>

      {released ? (
        <div className={s.issued + ' ' + s.muted}>
          <span className={s.dot} aria-hidden="true" />
          <span>Комплект выдан клиенту{set.cell ? ' · ячейка ' + set.cell + ' свободна' : ''}</span>
        </div>
      ) : panel === 'renew' ? (
        <RenewPanel set={set} data={data} onClose={close} />
      ) : panel === 'release' ? (
        <ReleasePanel set={set} step={step} onCancel={close} onDone={close} />
      ) : panel === 'edit' ? (
        <EditPanel set={set} data={data} onClose={close} />
      ) : (
        <div className={s.actions}>
          <button
            type="button"
            className={s.btn + ' ' + s.warm}
            disabled={!data.caps.renew}
            title={data.caps.renew ? undefined : 'Нужно обновить схему базы'}
            onClick={() => setPanel('renew')}
          >
            Продлить хранение
          </button>
          <button
            type="button"
            className={s.btn}
            onClick={() => {
              setStep(nextReleaseStep(step, 'ask'));
              setPanel('release');
            }}
          >
            Выдать комплект
          </button>
          {urgent && (
            <button type="button" className={s.btn + ' ' + s.ghost} onClick={remind}>
              Напомнить
            </button>
          )}
        </div>
      )}
    </>
  );
}
