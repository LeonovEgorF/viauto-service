'use client';

import { useRouter } from 'next/navigation';
import { Fragment, useMemo, useState, useTransition, type FormEvent } from 'react';
import { useToast } from '@/components/ToastProvider';
import {
  KASSA_PERIODS,
  MAX_COMMENT,
  buildKassaCsv,
  buildKassaSummary,
  cardsCaption,
  filterMismatched,
  formatAmount,
  formatAmountFull,
  formatByn,
  kassaCsvName,
  parseAmount,
  reconcile,
  reconciledWord,
  shiftsForPeriod,
  shiftsWord,
  statusText,
  summaryParts,
  validateFact,
  type KassaData,
  type KassaPeriod,
  type KassaShift,
  type KassaStatus,
} from '@/lib/kassa';
import { saveFactAction } from './actions';
import s from './kassa.module.css';

const CARDS_PREVIEW = 4;

const TONE: Record<KassaStatus, string> = {
  ok: s.ok,
  diff: s.bad,
  mixup: s.warn,
  pending: s.idle,
};

function downloadCsv(csv: string, filename: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function Status({ shift, className }: { shift: KassaShift; className: string }) {
  return (
    <span className={className + ' ' + TONE[shift.status]}>
      <span className={s.dot} aria-hidden="true" />
      {statusText(shift)}
    </span>
  );
}

function Amount({ value, signed = false }: { value: number | null; signed?: boolean }) {
  if (value === null) return <span className={s.muted}>–</span>;
  return (
    <>
      <span className={s.desk}>{formatAmountFull(value, signed)}</span>
      <span className={s.mob}>{formatAmount(value, signed)}</span>
    </>
  );
}

function diffTone(value: number | null, status: KassaStatus): string | undefined {
  if (value === null) return undefined;
  if (value === 0) return s.numOk;
  return status === 'mixup' || value > 0 ? s.numWarn : s.numBad;
}

export function KassaScreen({ data }: { data: KassaData }) {
  const [period, setPeriod] = useState<KassaPeriod>('7d');
  const [onlyMismatch, setOnlyMismatch] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const inPeriod = useMemo(
    () => shiftsForPeriod(data.shifts, period, data.todayIso),
    [data, period],
  );
  const visible = filterMismatched(inPeriod, onlyMismatch);
  const summary = buildKassaSummary(inPeriod);
  const index = Math.max(
    0,
    visible.findIndex((x) => x.id === selectedId),
  );
  const current = visible[index] ?? null;
  const incomplete = data.failed.length > 0;
  const perDay = new Map<string, number>();
  for (const x of visible) perDay.set(x.date, (perDay.get(x.date) ?? 0) + 1);

  const diffColor =
    summary.diff.total !== 0
      ? s.bad
      : summary.mixupCount
        ? s.warn
        : summary.reconciledCount
          ? s.ok
          : '';

  const parts = summaryParts(summary);

  return (
    <div className={s.page}>
      <header className={s.topbar}>
        <div className={s.head}>
          <h1 className={s.pageTitle}>Касса</h1>
          <p className={s.pageSub}>Сверка закрытых смен · по карточкам и по факту кассы</p>
        </div>
        <div className={s.toolbar}>
          <div className={s.seg} role="group" aria-label="Период">
            {KASSA_PERIODS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={s.segBtn + (period === p.id ? ' ' + s.segOn : '')}
                aria-pressed={period === p.id}
                onClick={() => setPeriod(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={s.filter + (onlyMismatch ? ' ' + s.filterOn : '')}
            aria-pressed={onlyMismatch}
            onClick={() => setOnlyMismatch((v) => !v)}
          >
            <span className={s.dot + ' ' + s.bad} aria-hidden="true" />С расхождением
          </button>
          <button
            type="button"
            className={s.btn}
            disabled={!inPeriod.length}
            onClick={() =>
              downloadCsv(buildKassaCsv(inPeriod), kassaCsvName(period, data.todayIso))
            }
          >
            Скачать CSV
          </button>
        </div>
      </header>

      {incomplete && (
        <p className={s.notice} role="status">
          Часть данных не загрузилась. Обновите страницу, сохранение сверки пока недоступно.
        </p>
      )}

      <section className={s.kpi} aria-label="Итоги за период">
        <div className={s.card}>
          <div className={s.kLbl}>По карточкам</div>
          <div className={s.kVal}>{formatByn(summary.cards.total)}</div>
          <div className={s.kSub}>
            <strong>{reconciledWord(summary.reconciledCount)}</strong> · без ожидания
          </div>
        </div>
        <div className={s.card}>
          <div className={s.kLbl}>По кассе</div>
          <div className={s.kVal}>{formatByn(summary.fact.total)}</div>
          <div className={s.kSub}>
            <span className={s.nowrap}>
              Наличные&nbsp;<strong>{formatAmount(summary.fact.cash)}</strong>
            </span>
            {' · '}
            <span className={s.nowrap}>
              Карта&nbsp;<strong>{formatAmount(summary.fact.card)}</strong>
            </span>
          </div>
        </div>
        <div className={s.card}>
          <div className={s.kLbl}>Расхождение</div>
          <div className={s.kVal + ' ' + diffColor}>{formatByn(summary.diff.total, true)}</div>
          <div className={s.kSub}>
            {parts.map((p, i) => (
              <Fragment key={p}>
                {i > 0 && ' · '}
                <span className={s.nowrap}>{p}</span>
              </Fragment>
            ))}
          </div>
        </div>
      </section>

      {current ? (
        <section className={s.workspace}>
          <div className={s.card + ' ' + s.journal}>
            <div className={s.pHead}>
              <h2 className={s.pTitle}>Журнал сверок</h2>
              <span className={s.pSub}>{shiftsWord(visible.length)}</span>
            </div>
            <div className={s.jList}>
              {visible.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  className={s.jRow + (x.id === current.id ? ' ' + s.jOn : '')}
                  aria-current={x.id === current.id ? 'true' : undefined}
                  onClick={() => setSelectedId(x.id)}
                >
                  <span className={s.jLeft}>
                    <span className={s.jDate}>{x.dayLabel}</span>
                    <span className={s.jBrig}>
                      {x.brigade}
                      {(perDay.get(x.date) ?? 0) > 1 && x.startedAt ? ' · с ' + x.startedAt : ''}
                    </span>
                  </span>
                  <span className={s.jRight}>
                    <span className={s.jSum}>{formatByn(x.cards.total)}</span>
                    <Status shift={x} className={s.jSt} />
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className={s.card}>
            <nav className={s.dayNav} aria-label="Выбор смены">
              <button
                type="button"
                className={s.dayBtn}
                aria-label="Предыдущая смена"
                disabled={index >= visible.length - 1}
                onClick={() => setSelectedId(visible[index + 1].id)}
              >
                ‹
              </button>
              <span className={s.dayTitle}>
                {current.dayLabel}
                {(perDay.get(current.date) ?? 0) > 1 && current.startedAt
                  ? ' · ' + current.startedAt
                  : ''}
              </span>
              <button
                type="button"
                className={s.dayBtn}
                aria-label="Следующая смена"
                disabled={index === 0}
                onClick={() => setSelectedId(visible[index - 1].id)}
              >
                ›
              </button>
            </nav>
            <ShiftDetail
              key={
                current.id +
                ':' +
                current.status +
                ':' +
                current.factAt +
                ':' +
                current.comment +
                ':' +
                current.fact?.total
              }
              shift={current}
              locked={incomplete}
            />
          </div>
        </section>
      ) : (
        <div className={s.card + ' ' + s.empty}>
          <h2 className={s.pTitle}>
            {onlyMismatch && inPeriod.length
              ? 'Расхождений нет'
              : data.failed.includes('brigade_shifts')
                ? 'Не удалось загрузить смены'
                : 'Закрытых смен за период нет'}
          </h2>
          <p className={s.emptyText}>
            {onlyMismatch && inPeriod.length
              ? 'За выбранный период ни одна сверка не разошлась с карточками.'
              : 'Когда бригадир закроет смену, она появится здесь для сверки кассы.'}
          </p>
          {onlyMismatch && inPeriod.length > 0 && (
            <button type="button" className={s.btn} onClick={() => setOnlyMismatch(false)}>
              Показать все смены
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function ShiftDetail({ shift, locked }: { shift: KassaShift; locked: boolean }) {
  const [editing, setEditing] = useState(shift.status === 'pending');
  const [all, setAll] = useState(false);
  const total = shift.cardList.length;
  const shown = all ? shift.cardList : shift.cardList.slice(0, CARDS_PREVIEW);
  const rows: Array<{ key: 'cash' | 'card' | 'total'; label: string }> = [
    { key: 'cash', label: 'Наличные' },
    { key: 'card', label: 'Безнал (карта)' },
    { key: 'total', label: 'Итого' },
  ];

  return (
    <>
      <div className={s.dHead}>
        <div className={s.dHeadLeft}>
          <h2 className={s.dTitle}>
            {shift.dayLabel} · {shift.brigade}
          </h2>
          <p className={s.dSub}>{shift.subtitle}</p>
        </div>
        <Status shift={shift} className={s.status} />
      </div>

      <table className={s.table}>
        <thead>
          <tr>
            <th scope="col">Способ оплаты</th>
            <th scope="col">По карточкам</th>
            <th scope="col">По кассе</th>
            <th scope="col">Разница</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, label }) => {
            const d = shift.diff ? shift.diff[key] : null;
            return (
              <tr key={key} className={key === 'total' ? s.totalRow : undefined}>
                <td>{label}</td>
                <td>
                  <Amount value={shift.cards[key]} />
                </td>
                <td>
                  <Amount value={shift.fact ? shift.fact[key] : null} />
                </td>
                <td className={diffTone(d, shift.status)}>
                  <Amount value={d} signed />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className={s.factSec}>
        {editing ? (
          <FactForm shift={shift} locked={locked} onCancel={() => setEditing(false)} />
        ) : (
          <div className={s.factView}>
            <div className={s.factInfo}>
              <h3 className={s.fTitle}>Факт по кассе</h3>
              <p className={s.fMeta}>
                {[shift.factAuthor ? 'Внёс ' + shift.factAuthor : 'Внесено', shift.factAt]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <p className={s.fNote}>
                {shift.comment ? '«' + shift.comment + '»' : 'Без комментария'}
              </p>
            </div>
            <button
              type="button"
              className={s.btn}
              disabled={locked}
              onClick={() => setEditing(true)}
            >
              Изменить факт
            </button>
          </div>
        )}
      </div>

      <div className={s.cardsSec}>
        <div className={s.cHead}>
          <h3 className={s.fTitle}>Закрытые карточки смены</h3>
          {total > 0 && <span className={s.pSub}>{cardsCaption(shown.length, total)}</span>}
        </div>
        {total === 0 ? (
          <p className={s.emptyText}>
            Закрытых карточек за смену нет. Автосумма заработает после запуска приложения мастера,
            факт по кассе можно фиксировать уже сейчас.
          </p>
        ) : (
          <div>
            {shown.map((c) => (
              <div key={c.id} className={s.cRow}>
                <span className={s.cLeft}>
                  <span className={s.cTime}>{c.time}</span>
                  <span className={s.cName} title={c.title}>
                    {c.title}
                  </span>
                </span>
                <span className={s.cRight}>
                  <span className={s.cPay}>{c.paymentLabel}</span>
                  <span className={s.cSum}>{formatByn(c.amount)}</span>
                </span>
              </div>
            ))}
          </div>
        )}
        {total > CARDS_PREVIEW && (
          <button
            type="button"
            className={s.more}
            aria-expanded={all}
            onClick={() => setAll((v) => !v)}
          >
            {all ? 'Свернуть' : 'Показать все ' + total}
          </button>
        )}
      </div>
    </>
  );
}

function inputValue(n: number | undefined): string {
  return n === undefined ? '' : String(n).replace('.', ',');
}

function FactForm({
  shift,
  locked,
  onCancel,
}: {
  shift: KassaShift;
  locked: boolean;
  onCancel: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [cash, setCash] = useState(inputValue(shift.fact?.cash));
  const [card, setCard] = useState(inputValue(shift.fact?.card));
  const [comment, setComment] = useState(shift.comment);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const isNew = shift.fact === null;

  const c1 = parseAmount(cash);
  const c2 = parseAmount(card);
  const preview =
    c1 !== null && c2 !== null ? reconcile(shift.cards, { cash: c1, card: c2 }) : null;
  const needComment = preview?.status === 'diff';

  function submit(e: FormEvent) {
    e.preventDefault();
    if (pending || locked) return;
    const check = validateFact({ cash, card, comment }, shift.cards);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(null);
    start(async () => {
      try {
        const res = await saveFactAction({
          shiftId: shift.id,
          cash: check.cash,
          card: check.card,
          comment: check.comment,
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        toast.success('Сверка сохранена');
        router.refresh();
        if (!isNew) onCancel();
      } catch {
        setError('Не удалось сохранить сверку. Проверьте соединение и попробуйте ещё раз.');
      }
    });
  }

  const id = 'fact-' + shift.id;
  return (
    <form className={s.form} onSubmit={submit} noValidate>
      <h3 className={s.fTitle}>{isNew ? 'Ввод факта по кассе' : 'Изменение факта по кассе'}</h3>
      <div className={s.grid}>
        <div>
          <label className={s.lbl} htmlFor={id + '-cash'}>
            Наличные в кассе, BYN
          </label>
          <input
            id={id + '-cash'}
            className={s.input}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            value={cash}
            onChange={(e) => setCash(e.target.value)}
          />
        </div>
        <div>
          <label className={s.lbl} htmlFor={id + '-card'}>
            Безнал (Z-отчёт), BYN
          </label>
          <input
            id={id + '-card'}
            className={s.input}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            value={card}
            onChange={(e) => setCard(e.target.value)}
          />
        </div>
      </div>
      {preview && (
        <p className={s.preview + ' ' + TONE[preview.status]} aria-live="polite">
          <span className={s.dot} aria-hidden="true" />
          {preview.status === 'diff' ? 'Расхождение ' + statusText(preview) : statusText(preview)}
        </p>
      )}
      <div>
        <label className={s.lbl} htmlFor={id + '-note'}>
          {needComment ? 'Комментарий (обязателен при расхождении)' : 'Комментарий (необязательно)'}
        </label>
        <input
          id={id + '-note'}
          className={s.input + ' ' + s.inputText}
          placeholder="Причина расхождения или заметка..."
          maxLength={MAX_COMMENT}
          aria-required={needComment}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
      </div>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      <div className={s.actions}>
        <button type="submit" className={s.primary} disabled={pending || locked}>
          {pending ? 'Сохраняем...' : 'Сохранить сверку'}
        </button>
        {!isNew && (
          <button type="button" className={s.btn} disabled={pending} onClick={onCancel}>
            Отмена
          </button>
        )}
      </div>
    </form>
  );
}
