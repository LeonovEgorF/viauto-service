'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  clientLabel,
  EMPTY_TITLE,
  emptyStateOf,
  eventsForPeriod,
  eventsWord,
  filterIssues,
  ISSUE_FILTERS,
  ISSUE_GROUPS,
  ISSUE_PERIODS,
  issuePeriodQuery,
  issuePeriodText,
  parseIssuePeriod,
  pluralWord,
  rowMeta,
  summarizeIssues,
  type IssueEvent,
  type IssueFilter,
  type IssueGroup,
  type IssuePeriod,
  type NepoladkiData,
} from '@/lib/nepoladki';
import s from './nepoladki.module.css';

const TONE: Record<IssueGroup, string> = { sms: s.bad, antifraud: s.warn, system: s.sys };

function Dot({ group }: { group: IssueGroup }) {
  return <span className={s.dot + ' ' + TONE[group]} aria-hidden="true" />;
}

function Kpi({
  label,
  value,
  unit,
  tone,
  children,
}: {
  label: string;
  value: number;
  unit: string;
  tone?: string;
  children: ReactNode;
}) {
  return (
    <div className={s.card}>
      <div className={s.kLbl}>{label}</div>
      <div className={s.kVal + (tone ? ' ' + tone : '')}>
        {value}
        <span>{unit}</span>
      </div>
      <div className={s.kSub}>{children}</div>
    </div>
  );
}

function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className={s.kvRow}>
      <dt className={s.kvK}>{k}</dt>
      <dd className={s.kvV}>{children}</dd>
    </div>
  );
}

function Detail({ e, onBack }: { e: IssueEvent; onBack: () => void }) {
  const meta = ISSUE_GROUPS[e.group];
  const { text, fields } = e.context;
  return (
    <article className={s.card + ' ' + s.detailCard} aria-label={'Событие ' + e.id}>
      <div className={s.backRow}>
        <button type="button" className={s.back} onClick={onBack}>
          ← К списку
        </button>
        <span className={s.pSub + ' ' + s.mono}>#{e.id}</span>
      </div>

      <div className={s.detHead}>
        <div className={s.detHeadMain}>
          <h2 className={s.detTitle}>{e.title}</h2>
          <div className={s.detSub + ' ' + s.mono}>
            {e.timeFull} · запись #{e.id}
          </div>
        </div>
        <div className={s.detType + ' ' + TONE[e.group]}>
          <Dot group={e.group} />
          {meta.tag}
        </div>
      </div>

      <dl className={s.kvList}>
        <Row k="Телефон">
          {e.tel ? (
            <a className={s.phoneLink} href={e.tel}>
              {e.phone}
            </a>
          ) : e.phone ? (
            <span className={s.mono}>{e.phone}</span>
          ) : (
            <span className={s.sub}>Не указан</span>
          )}
        </Row>
        <Row k="Устройство">
          <span className={s.sub}>{e.device || 'Не указано'}</span>
        </Row>
        <Row k="Тип сбоя">
          <span className={s.sub + ' ' + s.code}>{e.issueType || 'Не указан'}</span>
        </Row>
        <Row k="Клиент в базе">
          {e.clientHref ? (
            <>
              {clientLabel(e)} ·{' '}
              <Link className={s.clientLink} href={e.clientHref}>
                Профиль →
              </Link>
            </>
          ) : (
            <span className={s.sub}>Нет в базе клиентов</span>
          )}
        </Row>
      </dl>

      <div className={s.ctxBlock}>
        <div className={s.ctxLbl}>Детали события</div>
        {text && <p className={s.ctxText}>{text}</p>}
        {fields.length > 0 && (
          <dl className={s.ctxFields}>
            {fields.map((f) => (
              <div key={f.key} className={s.ctxField}>
                <dt>{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {!text && fields.length === 0 && (
          <p className={s.ctxText + ' ' + s.sub}>Подробностей нет</p>
        )}
        <p className={s.ctxHint}>{meta.hint}</p>
      </div>

      {(e.tel || e.clientHref) && (
        <div className={s.actions}>
          {e.tel && (
            <a className={s.btn} href={e.tel}>
              Позвонить клиенту
            </a>
          )}
          {e.clientHref && (
            <Link className={s.btn + ' ' + s.ghost} href={e.clientHref}>
              Открыть профиль клиента →
            </Link>
          )}
        </div>
      )}
    </article>
  );
}

export function NepoladkiScreen({ data }: { data: NepoladkiData }) {
  const [period, setPeriod] = useState<IssuePeriod>(data.period);
  const [filter, setFilter] = useState<IssueFilter>('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [drill, setDrill] = useState(false);
  const splitRef = useRef<HTMLElement>(null);
  const listScroll = useRef(0);

  useEffect(() => {
    const sync = () =>
      setPeriod(parseIssuePeriod(new URLSearchParams(window.location.search).get('period')));
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  const inPeriod = useMemo(
    () => eventsForPeriod(data.events, period, data.todayIso),
    [data.events, data.todayIso, period],
  );
  const sum = useMemo(() => summarizeIssues(inPeriod, data.todayIso), [inPeriod, data.todayIso]);
  const items = useMemo(() => filterIssues(inPeriod, filter, query), [inPeriod, filter, query]);
  const current = items.find((e) => e.id === selectedId) ?? items[0] ?? null;
  const empty = emptyStateOf(inPeriod.length, items.length, data.failed);

  const scroller = () => splitRef.current?.closest('main')?.parentElement ?? null;

  const pickPeriod = (p: IssuePeriod) => {
    setPeriod(p);
    setDrill(false);
    window.history.replaceState(null, '', window.location.pathname + issuePeriodQuery(p));
  };
  const pickFilter = (f: IssueFilter) => {
    setFilter(f);
    setDrill(false);
  };
  const reset = () => {
    setQuery('');
    pickFilter('all');
  };
  const open = (id: number) => {
    setSelectedId(id);
    setDrill(true);
    if (window.matchMedia('(max-width: 900px)').matches) {
      listScroll.current = scroller()?.scrollTop ?? 0;
      requestAnimationFrame(() => splitRef.current?.scrollIntoView({ block: 'start' }));
    }
  };
  const back = () => {
    setDrill(false);
    const el = scroller();
    requestAnimationFrame(() => el?.scrollTo({ top: listScroll.current }));
  };

  const sms = sum.byGroup.sms;
  const af = sum.byGroup.antifraud;
  const today = (n: number, tail: string) => (
    <>
      <strong>{n}</strong> сегодня · {tail}
    </>
  );

  return (
    <div className={s.page}>
      <header className={s.topbar}>
        <div className={s.head}>
          <h1 className={s.pageTitle}>Технические неполадки</h1>
          <p className={s.pageSub}>
            Автоматический журнал сбоев SMS, защиты от фейков и уведомлений системы
          </p>
        </div>
        <div className={s.seg + ' ' + s.segPeriod} role="group" aria-label="Период">
          {ISSUE_PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={s.segBtn + (period === p.id ? ' ' + s.segOn : '')}
              aria-pressed={period === p.id}
              onClick={() => pickPeriod(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </header>

      {data.clientsFailed && (
        <p className={s.notice} role="status">
          Имена клиентов не загрузились. Обновите страницу.
        </p>
      )}

      {!data.failed && (
        <>
          <section className={s.kpi} aria-label="Сводка за период">
            <Kpi
              label={'Всего ' + issuePeriodText(period)}
              value={sum.total}
              unit={eventsWord(sum.total)}
              tone={sum.total === 0 ? s.ok : undefined}
            >
              {sum.total === 0
                ? 'Сбоев не зафиксировано'
                : today(sum.today, 'автоматический журнал')}
            </Kpi>
            <Kpi
              label="Сбои SMS"
              value={sms}
              unit={pluralWord(sms, 'сбой', 'сбоя', 'сбоев')}
              tone={sms > 0 ? s.bad : s.ok}
            >
              {sms === 0 ? 'Ошибок SMS нет' : today(sum.todayByGroup.sms, 'доставка SMS')}
            </Kpi>
            <Kpi
              label="Защита от фейков"
              value={af}
              unit={pluralWord(af, 'срабатывание', 'срабатывания', 'срабатываний')}
              tone={af > 0 ? s.warn : s.ok}
            >
              {af === 0
                ? 'Подозрительных попыток нет'
                : today(sum.todayByGroup.antifraud, 'антифрод-лимиты')}
            </Kpi>
          </section>

          <section className={s.filterBar} aria-label="Поиск и фильтры">
            <div className={s.search}>
              <svg
                className={s.searchIcon}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" />
              </svg>
              <input
                className={s.searchInput}
                type="text"
                value={query}
                aria-label="Поиск по событиям"
                placeholder="Телефон, устройство или текст события…"
                onChange={(ev) => {
                  setQuery(ev.target.value);
                  setDrill(false);
                }}
              />
            </div>
            <div className={s.seg + ' ' + s.segType} role="group" aria-label="Тип сбоя">
              {ISSUE_FILTERS.map((f) => (
                <button
                  key={f}
                  type="button"
                  className={s.segBtn + (filter === f ? ' ' + s.segOn : '')}
                  aria-pressed={filter === f}
                  onClick={() => pickFilter(f)}
                >
                  {f !== 'all' && <Dot group={f} />}
                  <span>
                    {(f === 'all' ? 'Все' : ISSUE_GROUPS[f].filter) +
                      ' (' +
                      (f === 'all' ? sum.total : sum.byGroup[f]) +
                      ')'}
                  </span>
                </button>
              ))}
            </div>
          </section>
        </>
      )}

      {empty === 'error' && (
        <section className={s.card + ' ' + s.empty} role="status">
          <h2 className={s.emptyTitle}>Не удалось загрузить журнал</h2>
          <p className={s.emptySub}>Проверьте соединение и обновите страницу.</p>
        </section>
      )}

      {empty === 'clear' && (
        <section className={s.card + ' ' + s.empty}>
          <div className={s.ring} aria-hidden="true">
            <span className={s.dot + ' ' + s.ok} />
          </div>
          <h2 className={s.emptyTitle}>{EMPTY_TITLE}</h2>
          <p className={s.emptySub}>
            {data.dbConnected
              ? 'За выбранный период в журнале нет сбоев SMS, срабатываний защиты от фейков и системных ошибок.'
              : 'База данных не подключена.'}
          </p>
        </section>
      )}

      {empty === 'notFound' && (
        <section className={s.card + ' ' + s.empty}>
          <h2 className={s.emptyTitle}>Ничего не найдено</h2>
          <p className={s.emptySub}>
            Попробуйте другой номер телефона, устройство или сбросьте фильтры
          </p>
          <button type="button" className={s.btn + ' ' + s.ghost + ' ' + s.reset} onClick={reset}>
            Сбросить фильтры
          </button>
        </section>
      )}

      {empty === 'none' && current && (
        <section ref={splitRef} className={s.split + (drill ? ' ' + s.drill : '')}>
          <div className={s.card + ' ' + s.listCard}>
            <div className={s.pHead}>
              <h2 className={s.pTitle}>Журнал событий</h2>
              <span className={s.pSub}>{items.length + ' ' + eventsWord(items.length)}</span>
            </div>
            <ul className={s.list}>
              {items.map((e) => {
                const on = e.id === current.id;
                return (
                  <li key={e.id} className={s.li}>
                    <button
                      type="button"
                      className={s.row + (on ? ' ' + s.rowOn : '')}
                      aria-current={on ? 'true' : undefined}
                      onClick={() => open(e.id)}
                    >
                      <span className={s.rLeft}>
                        <span className={s.tag}>
                          <Dot group={e.group} />
                          {ISSUE_GROUPS[e.group].tag}
                        </span>
                        <span className={s.rMain}>
                          <span className={s.actor + (e.phone ? ' ' + s.mono : '')}>
                            {e.phone || e.device || 'Без номера'}
                          </span>
                          <span className={s.rCtx}>{e.context.summary || e.title}</span>
                        </span>
                      </span>
                      <span className={s.rRight}>
                        <span className={s.time}>{e.timeShort}</span>
                        <span className={s.meta}>{rowMeta(e)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          <Detail e={current} onBack={back} />
        </section>
      )}
    </div>
  );
}
