'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ToastProvider';
import type { KlientyResult } from '@/lib/klienty-data';
import {
  applyLift,
  applyViewed,
  blockTitle,
  buildKlientyKpi,
  canLift,
  CLIENT_FILTERS,
  clientQuery,
  EMPTY_TITLE,
  filterClients,
  filterEvents,
  initialSelection,
  klientyEmptyState,
  mainCar,
  nextLiftStep,
  parseClientId,
  pickClient,
  rowStatus,
  TIMELINE_TABS,
  visitsLabel,
  type Client,
  type ClientFilter,
  type ClientStorage,
  type KlientyData,
  type LiftStep,
  type TimelineTab,
  type Tone,
} from '@/lib/klienty';
import { liftClientBlockAction, markComplaintViewedAction } from './actions';
import s from './klienty.module.css';

const TONE: Record<Tone, string> = {
  ok: s.ok,
  warn: s.warn,
  bad: s.bad,
  acc: s.acc,
  mute: s.mute,
};

const LIST_STEP = 50;
const EVENTS_STEP = 20;

const TABLE_LABELS: Record<string, string> = {
  client_cars: 'автомобили',
  client_no_shows: 'неявки',
  client_history: 'история',
  client_messages: 'сообщения',
  complaints: 'жалобы',
  tire_cards: 'визиты',
  storage_cards: 'хранение',
  employees: 'имена сотрудников',
};

function Dot({ tone }: { tone: Tone }) {
  return <span className={s.dot + ' ' + TONE[tone]} aria-hidden="true" />;
}

function Kpi({
  label,
  value,
  sub,
  tone,
  dim,
}: {
  label: string;
  value: number;
  sub: string;
  tone?: Tone;
  dim?: boolean;
}) {
  return (
    <div className={s.card + ' ' + s.kpiCard}>
      <div className={s.kLbl}>
        {tone && <Dot tone={tone} />}
        <span>{label}</span>
      </div>
      <div className={s.kVal + (dim ? ' ' + s.kDim : '')}>{value}</div>
      <div className={s.kSub}>{sub}</div>
    </div>
  );
}

function setUrl(id: number | null) {
  window.history.replaceState(null, '', window.location.pathname + clientQuery(id));
}

function StorageItem({ st }: { st: ClientStorage }) {
  return (
    <div className={s.stItem}>
      <div className={s.itemLine}>
        <span>{st.tires}</span>
        {st.cell && st.state !== 'released' && (
          <span className={s.muted + ' ' + s.mono + ' ' + s.nowrap}>ячейка {st.cell}</span>
        )}
      </div>
      <div className={s.itemLine}>
        <span className={s.muted}>
          {st.state === 'released'
            ? st.releasedAt
              ? 'Выдан ' + st.releasedAt
              : 'Комплект выдан'
            : st.paidUntil
              ? 'Оплачено до ' + st.paidUntil
              : 'Срок оплаты не указан'}
        </span>
        {st.state === 'active' ? (
          <span className={s.stState + ' ' + (st.overdue ? s.bad : s.ok)}>
            {st.overdue ? 'Просрочено' : 'На складе'}
          </span>
        ) : (
          <span className={s.stState + ' ' + s.mute}>
            {st.state === 'released' ? 'Выдано' : 'Запись на сдачу'}
          </span>
        )}
      </div>
    </div>
  );
}

interface DetailProps {
  c: Client;
  onLift: (c: Client) => Promise<string>;
  onViewed: (complaintId: number) => Promise<string>;
}

function Detail({ c, onLift, onViewed }: DetailProps) {
  const [step, setStep] = useState<LiftStep>('idle');
  const [tab, setTab] = useState<TimelineTab>('all');
  const [limit, setLimit] = useState(EVENTS_STEP);
  const [error, setError] = useState('');
  const [pending, start] = useTransition();
  const events = useMemo(() => filterEvents(c.events, tab), [c.events, tab]);
  const shown = events.slice(0, limit);
  const complaints = [...c.complaints].sort((a, b) => Number(a.viewed) - Number(b.viewed));
  const visibleComplaints = complaints.filter((x, i) => !x.viewed || i < 3);

  const act = (fn: () => Promise<string>) => {
    setError('');
    start(async () => {
      try {
        setError(await fn());
      } catch {
        setError('Нет связи с сервером. Попробуйте ещё раз.');
      }
    });
  };

  return (
    <article className={s.card + ' ' + s.detailCard} aria-label={'Клиент ' + c.name}>
      <div className={s.dHead}>
        <div className={s.dHeadMain}>
          <h2 className={s.dName}>{c.name}</h2>
          <div className={s.dMeta}>
            {c.tel ? (
              <a className={s.telLink} href={c.tel}>
                {c.phone}
              </a>
            ) : (
              c.phone && <span className={s.mono}>{c.phone}</span>
            )}
            {c.channel && <span>Канал: {c.channel}</span>}
            {c.created && <span>В базе с {c.created}</span>}
          </div>
        </div>
        <div className={s.dVisits + ' ' + s.mono}>{visitsLabel(c.visits)}</div>
      </div>

      {c.blocked ? (
        <div className={s.noticeRow}>
          <div className={s.noticeLeft}>
            <div className={s.noticeTitle + ' ' + s.bad}>
              <Dot tone="bad" />
              {blockTitle(c)}
            </div>
            {c.noShows.length > 0 && (
              <div className={s.noticeSub}>
                {c.noShows
                  .slice(0, 4)
                  .map((n) => [n.date, n.reason].filter(Boolean).join(' · '))
                  .join(' · ')}
              </div>
            )}
            {step === 'confirm' && (
              <div className={s.confirmText} role="status">
                Снять ограничение на онлайн-запись? Клиент снова сможет записываться на сайте.
              </div>
            )}
          </div>
          <div className={s.noticeActions}>
            {step === 'confirm' ? (
              <>
                <button
                  type="button"
                  className={s.btnPrimary}
                  disabled={pending || !canLift(step, c)}
                  onClick={() => {
                    if (canLift(step, c)) act(() => onLift(c));
                  }}
                >
                  {pending ? 'Снимаем…' : 'Подтвердить снятие'}
                </button>
                <button
                  type="button"
                  className={s.btnGhost}
                  disabled={pending}
                  autoFocus
                  onClick={() => {
                    setError('');
                    setStep(nextLiftStep('cancel'));
                  }}
                >
                  Отмена
                </button>
              </>
            ) : (
              <button
                type="button"
                className={s.btnPrimary}
                aria-label="Снять ограничение на онлайн-запись"
                onClick={() => setStep(nextLiftStep('ask'))}
              >
                Снять ограничение
              </button>
            )}
          </div>
        </div>
      ) : (
        c.lifted && (
          <div className={s.noticeRow}>
            <div className={s.noticeLeft}>
              <div className={s.noticeTitle + ' ' + s.ok}>
                <Dot tone="ok" />
                Онлайн-запись разрешена
              </div>
              <div className={s.noticeSub}>
                {['Ограничение снято', c.lifted.by, c.lifted.at].filter(Boolean).join(' · ')}
              </div>
            </div>
          </div>
        )
      )}

      {visibleComplaints.map((x) => (
        <div key={x.id} className={s.noticeRow}>
          <div className={s.noticeLeft}>
            <div className={s.noticeTitle + ' ' + (x.viewed ? s.viewed : s.warn)}>
              <Dot tone={x.viewed ? 'mute' : 'warn'} />
              {[x.source, x.date, x.viewed && 'просмотрена'].filter(Boolean).join(' · ')}
            </div>
            {x.text && (
              <div className={s.noticeSub + ' ' + (x.viewed ? s.mute : s.strong)}>«{x.text}»</div>
            )}
          </div>
          {!x.viewed && (
            <div className={s.noticeActions}>
              <button
                type="button"
                className={s.btnSoft}
                disabled={pending}
                onClick={() => act(() => onViewed(x.id))}
              >
                Отметить просмотренной
              </button>
            </div>
          )}
        </div>
      ))}

      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}

      <div className={s.meta2}>
        <section className={s.metaCol}>
          <h3 className={s.secLbl}>Автомобили</h3>
          {c.cars.length === 0 ? (
            <div className={s.itemLine}>
              <span className={s.muted}>Автомобили не указаны</span>
            </div>
          ) : (
            c.cars.map((car) => (
              <div key={car.id} className={s.itemLine}>
                <span>{car.model}</span>
                <span className={s.muted + ' ' + s.right}>
                  {[car.type, car.radius, car.plate].filter(Boolean).join(' · ')}
                </span>
              </div>
            ))
          )}
        </section>
        <section className={s.metaCol}>
          <h3 className={s.secLbl}>Хранение шин</h3>
          {c.storage.length === 0 ? (
            <div className={s.itemLine}>
              <span className={s.muted}>Активного хранения нет</span>
            </div>
          ) : (
            c.storage.slice(0, 3).map((st) => <StorageItem key={st.id} st={st} />)
          )}
          {c.storage.length > 3 && (
            <div className={s.itemLine}>
              <span className={s.muted}>Ещё {c.storage.length - 3} в истории событий</span>
            </div>
          )}
        </section>
      </div>

      <div className={s.tlHead}>
        <h3 className={s.tlTitle}>История событий</h3>
        <div className={s.tlTabs} role="group" aria-label="Тип событий">
          {TIMELINE_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={s.tlTab + (tab === t.id ? ' ' + s.tlOn : '')}
              aria-pressed={tab === t.id}
              onClick={() => {
                setTab(t.id);
                setLimit(EVENTS_STEP);
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {events.length === 0 ? (
        <div className={s.tlEmpty}>
          {tab === 'all' ? 'Событий пока нет.' : 'Событий этого типа пока нет.'}
        </div>
      ) : (
        <ol className={s.tlList}>
          {shown.map((e) => (
            <li key={e.key} className={s.tlRow}>
              <div className={s.tlDate + ' ' + s.mono}>{e.date}</div>
              <div className={s.tlDot}>
                <Dot tone={e.tone} />
              </div>
              <div className={s.tlBody}>
                <div className={s.tlText}>{e.title}</div>
                {e.sub && <div className={s.tlSub}>{e.sub}</div>}
              </div>
            </li>
          ))}
        </ol>
      )}
      {events.length > limit && (
        <button
          type="button"
          className={s.btnSoft + ' ' + s.more}
          onClick={() => setLimit((n) => n + EVENTS_STEP)}
        >
          Показать ещё ({events.length - limit})
        </button>
      )}
    </article>
  );
}

export function KlientyScreen({
  data,
  deepId,
  adminName,
}: {
  data: KlientyData;
  deepId: number | null;
  adminName: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [init] = useState(() => initialSelection(data.clients, deepId));
  const [filter, setFilter] = useState<ClientFilter>('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(init.id);
  const [drill, setDrill] = useState(init.drill);
  const [keep, setKeep] = useState(false);
  const [listLimit, setListLimit] = useState(() => {
    const idx = data.clients.findIndex((c) => c.id === init.id);
    return Math.max(LIST_STEP, idx + 1);
  });
  const [lifts, setLifts] = useState<Record<number, string>>({});
  const [viewed, setViewed] = useState<number[]>([]);
  const gridRef = useRef<HTMLDivElement>(null);
  const listScroll = useRef(0);

  const clients = useMemo(
    () =>
      data.clients.map((c) => {
        let next =
          c.blocked && lifts[c.id] ? applyLift(c, adminName, lifts[c.id], data.todayIso) : c;
        for (const id of viewed) {
          if (next.complaints.some((x) => x.id === id && !x.viewed)) next = applyViewed(next, id);
        }
        return next;
      }),
    [data.clients, data.todayIso, lifts, viewed, adminName],
  );
  const kpi = useMemo(() => buildKlientyKpi(clients), [clients]);
  const items = useMemo(() => filterClients(clients, filter, query), [clients, filter, query]);
  const current = pickClient(clients, items, selectedId, keep);
  const empty = klientyEmptyState(data, items.length);
  const partial = data.failed.filter((t) => t !== 'clients').map((t) => TABLE_LABELS[t] ?? t);

  useEffect(() => {
    const sync = () => {
      const id = parseClientId(new URLSearchParams(window.location.search).get('id'));
      const next = initialSelection(data.clients, id);
      setSelectedId(next.id);
      setDrill(next.drill);
    };
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [data.clients]);

  useEffect(() => {
    if (init.drill && window.matchMedia('(max-width: 900px)').matches) {
      gridRef.current?.scrollIntoView({ block: 'start' });
    }
  }, [init.drill]);

  const scroller = () => gridRef.current?.closest('main')?.parentElement ?? null;

  const resetView = () => {
    setKeep(false);
    setDrill(false);
    setListLimit(LIST_STEP);
    if (window.location.search) setUrl(null);
  };
  const pickFilter = (f: ClientFilter) => {
    setFilter(f);
    resetView();
  };
  const onSearch = (v: string) => {
    setQuery(v);
    resetView();
  };
  const reset = () => {
    setQuery('');
    pickFilter('all');
  };
  const open = (id: number) => {
    setSelectedId(id);
    setKeep(false);
    setDrill(true);
    setUrl(id);
    if (window.matchMedia('(max-width: 900px)').matches) {
      listScroll.current = scroller()?.scrollTop ?? 0;
      requestAnimationFrame(() => gridRef.current?.scrollIntoView({ block: 'start' }));
    }
  };
  const back = () => {
    setDrill(false);
    setKeep(false);
    setUrl(null);
    const el = scroller();
    requestAnimationFrame(() => el?.scrollTo({ top: listScroll.current }));
  };

  const finish = (r: KlientyResult, ok: (at: string) => string) => {
    if (!r.ok) return r.error;
    toast.success(ok(r.at));
    router.refresh();
    return '';
  };
  const onLift = async (c: Client) =>
    finish(await liftClientBlockAction({ clientId: c.id, confirmed: true }), (at) => {
      setSelectedId(c.id);
      setKeep(true);
      setLifts((m) => ({ ...m, [c.id]: at }));
      return 'Ограничение на онлайн-запись снято';
    });
  const onViewed = async (complaintId: number) =>
    finish(await markComplaintViewedAction(complaintId), () => {
      setViewed((v) => [...v, complaintId]);
      return 'Жалоба отмечена просмотренной';
    });

  return (
    <div className={s.page}>
      <header className={s.topbar}>
        <h1 className={s.pageTitle}>Клиенты</h1>
        <p className={s.pageSub}>
          База по номеру телефона · машины, визиты, хранение, неявки и жалобы
        </p>
      </header>

      {empty === 'error' ? (
        <section className={s.card + ' ' + s.emptyCard} role="alert">
          <h2 className={s.emptyTitle}>Не удалось загрузить клиентов</h2>
          <p className={s.emptySub}>Проверьте связь с базой и обновите страницу.</p>
          <button type="button" className={s.btnSoft} onClick={() => router.refresh()}>
            Обновить
          </button>
        </section>
      ) : (
        <>
          {partial.length > 0 && (
            <p className={s.notice} role="status">
              Не загрузились: {partial.join(', ')}. Обновите страницу.
            </p>
          )}
          {init.missing && empty !== 'empty' && (
            <p className={s.notice} role="status">
              Клиент по этой ссылке не найден.
            </p>
          )}
          {data.orphanComplaints > 0 && (
            <p className={s.notice} role="status">
              Новых жалоб без привязки к клиенту: {data.orphanComplaints}.
            </p>
          )}

          <section className={s.kpi} aria-label="Сводка по клиентам">
            <Kpi
              label="Клиентов в базе"
              value={kpi.total}
              sub={
                kpi.total === 0 ? 'Появятся после первых записей' : 'Привязка по номеру телефона'
              }
            />
            <Kpi
              label="С ограничением"
              value={kpi.blocked}
              tone={kpi.blocked > 0 ? 'bad' : undefined}
              dim={kpi.blocked === 0}
              sub={kpi.blocked > 0 ? 'Можно снять вручную' : 'Ограничений нет'}
            />
            <Kpi
              label="Новых жалоб"
              value={kpi.newComplaints}
              tone={kpi.newComplaints > 0 ? 'warn' : undefined}
              dim={kpi.newComplaints === 0}
              sub={
                kpi.newComplaints > 0
                  ? 'Из низких оценок визита и с сайта'
                  : 'Непросмотренных жалоб нет'
              }
            />
          </section>

          {empty === 'empty' ? (
            <section className={s.card + ' ' + s.emptyCard}>
              <div className={s.emptyRing} aria-hidden="true">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                </svg>
              </div>
              <h2 className={s.emptyTitle}>{EMPTY_TITLE}</h2>
              <p className={s.emptySub}>
                Карточки клиентов появляются автоматически после первой онлайн-записи, визита с
                телефоном или сдачи шин на хранение.
              </p>
            </section>
          ) : (
            <>
              <div className={s.filterBar}>
                <div className={s.search}>
                  <svg
                    className={s.searchIcon}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <path d="M21 21l-4.35-4.35" />
                  </svg>
                  <input
                    className={s.searchIn}
                    type="search"
                    placeholder="Имя, телефон или авто..."
                    aria-label="Поиск клиента"
                    value={query}
                    onChange={(e) => onSearch(e.target.value)}
                  />
                </div>
                <div className={s.seg} role="group" aria-label="Фильтр клиентов">
                  {CLIENT_FILTERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={s.segBtn + (filter === f.id ? ' ' + s.segOn : '')}
                      aria-pressed={filter === f.id}
                      onClick={() => pickFilter(f.id)}
                    >
                      {f.label}
                      <span className={s.segCnt + ' ' + s.mono}>{kpi.counts[f.id]}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div ref={gridRef} className={s.grid + (drill && current ? ' ' + s.drill : '')}>
                <div className={s.listCol}>
                  <div className={s.card + ' ' + s.listCard}>
                    {empty === 'notFound' ? (
                      <div className={s.notFound}>
                        <div className={s.nfTitle}>Никого не найдено</div>
                        <div className={s.nfSub}>
                          Попробуйте другой номер, имя или сбросьте фильтр.
                        </div>
                        <button type="button" className={s.btnSoft} onClick={reset}>
                          Сбросить фильтр
                        </button>
                      </div>
                    ) : (
                      <>
                        <ul className={s.list} aria-label="Список клиентов">
                          {items.slice(0, listLimit).map((c) => {
                            const st = rowStatus(c);
                            const on = current?.id === c.id;
                            const meta = [c.phone, mainCar(c)].filter(Boolean).join(' · ');
                            return (
                              <li key={c.id}>
                                <button
                                  type="button"
                                  className={s.row + (on ? ' ' + s.rowOn : '')}
                                  aria-current={on ? 'true' : undefined}
                                  onClick={() => open(c.id)}
                                >
                                  <span className={s.lrTop}>
                                    <span className={s.lrName}>
                                      <Dot tone={st.tone} />
                                      <span className={s.ellipsis}>{c.name}</span>
                                    </span>
                                    <span className={s.lrVisits + ' ' + s.mono}>
                                      {visitsLabel(c.visits)}
                                    </span>
                                  </span>
                                  <span className={s.lrBot}>
                                    <span className={s.lrMeta + ' ' + s.mono + ' ' + s.ellipsis}>
                                      {meta}
                                    </span>
                                    {st.label && (
                                      <span className={s.lrStatus + ' ' + TONE[st.labelTone]}>
                                        {st.label}
                                      </span>
                                    )}
                                  </span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                        {items.length > listLimit && (
                          <div className={s.listMore}>
                            <button
                              type="button"
                              className={s.btnSoft}
                              onClick={() => setListLimit((n) => n + LIST_STEP)}
                            >
                              Показать ещё ({items.length - listLimit})
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <div className={s.detailCol}>
                  <button type="button" className={s.back} onClick={back}>
                    ← К списку клиентов
                  </button>
                  {current ? (
                    <Detail key={current.id} c={current} onLift={onLift} onViewed={onViewed} />
                  ) : (
                    <div className={s.card + ' ' + s.emptyCard}>
                      <h2 className={s.emptyTitle}>Клиент не выбран</h2>
                      <p className={s.emptySub}>
                        Измените фильтр или выберите клиента в списке слева.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
