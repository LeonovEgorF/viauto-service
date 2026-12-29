'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  carsWord,
  formatAmount,
  formatByn,
  formatHours,
  formatMoneyRounded,
  formatPause,
  formatPct,
  pctOf,
  pluralWord,
  type BarItem,
  type MetrikiData,
} from '@/lib/metriki';
import { MetrikiChart } from './MetrikiChart';
import { PeriodPicker } from './PeriodPicker';
import s from './metriki.module.css';

const LIMIT = 4;

function QuietBar({ parts }: { parts: Array<{ v: number; tone: 'a' | 'b' | 'c' }> }) {
  const total = parts.reduce((a, p) => a + p.v, 0);
  return (
    <div className={s.qBar} aria-hidden="true">
      {total > 0 &&
        parts
          .filter((p) => p.v > 0)
          .map((p, i) => (
            <div key={i} className={s['q' + p.tone]} style={{ width: (p.v / total) * 100 + '%' }} />
          ))}
    </div>
  );
}

function Kpi({
  label,
  value,
  unit,
  muted,
  children,
}: {
  label: string;
  value: string;
  unit: string;
  muted?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={s.card + ' ' + s.kpiCard}>
      <div className={s.kLbl}>{label}</div>
      <div className={s.kVal + (muted ? ' ' + s.kMuted : '')}>
        {value}
        <span>{unit}</span>
      </div>
      {children}
    </div>
  );
}

function Meta({
  a,
  av,
  b,
  bv,
}: {
  a: string;
  av: string | number;
  b: string;
  bv: string | number;
}) {
  return (
    <div className={s.kMeta}>
      <span>
        {a} <strong>{av}</strong>
      </span>
      <span>
        {b} <strong>{bv}</strong>
      </span>
    </div>
  );
}

function Foot({ a, b, tone }: { a: ReactNode; b: ReactNode; tone?: string }) {
  return (
    <div className={s.kFoot}>
      <span>{a}</span>
      <strong className={tone}>{b}</strong>
    </div>
  );
}

function Bars({ items, fmt }: { items: BarItem[]; fmt: (b: BarItem) => string }) {
  return (
    <div className={s.barList}>
      {items.map((b) => (
        <div key={b.key}>
          <div className={s.barTop}>
            <span className={s.barName}>{b.name}</span>
            <span className={s.barVal}>{fmt(b)}</span>
          </div>
          <div className={s.track}>
            <div className={s.fill + (b.lead ? ' ' + s.lead : '')} style={{ width: b.pct + '%' }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function More({ open, total, onClick }: { open: boolean; total: number; onClick: () => void }) {
  if (total <= LIMIT) return null;
  return (
    <button type="button" className={s.more} aria-expanded={open} onClick={onClick}>
      {open ? 'Свернуть' : 'Показать все (' + total + ')'}
    </button>
  );
}

function None({ children }: { children: ReactNode }) {
  return <p className={s.none}>{children}</p>;
}

export function MetrikiScreen({ data }: { data: MetrikiData }) {
  const [allCancels, setAllCancels] = useState(false);
  const [allExtras, setAllExtras] = useState(false);
  const { revenue, cars, storage, clients, cancels, cash, team } = data;
  const cut = <T,>(list: T[], open: boolean) => (open ? list : list.slice(0, LIMIT));
  const clientWord = (n: number) => pluralWord(n, 'клиент', 'клиента', 'клиентов');
  const failed = data.failed.length > 0;
  const cashTone = { ok: s.ok, bad: s.bad, warn: s.warn, idle: s.idle }[cash.tone];
  const moveTotal = storage.accepted + storage.released;

  return (
    <div className={s.page}>
      <header className={s.topbar}>
        <div className={s.head}>
          <h1 className={s.pageTitle}>Метрики</h1>
          <p className={s.pageSub}>
            {'Только чтение · ' +
              data.periodText +
              (data.isEmpty ? '' : ' · выручка, машины, посты, хранение и смены')}
          </p>
        </div>
        <PeriodPicker period={data.period} todayIso={data.todayIso} />
      </header>

      {failed && (
        <p className={s.notice} role="status">
          Часть данных не загрузилась, цифры могут быть неполными. Обновите страницу.
        </p>
      )}

      {data.isEmpty ? (
        <>
          <section className={s.kpi} aria-label="Итоги за период">
            <Kpi label="Общая выручка" value="0" unit="BYN" muted>
              <Foot a="Наличные 0" b="Безнал 0" />
            </Kpi>
            <Kpi label="Закрыто машин" value="0" unit="машин" muted>
              <Foot a="Средний чек" b="0 BYN" />
            </Kpi>
            <Kpi label="Хранение шин" value="0" unit="BYN" muted>
              <Foot a="Принято 0" b="Выдано 0" />
            </Kpi>
            <Kpi label="Клиенты и отмены" value="0" unit="клиентов" muted>
              <Foot a="Отмены и неявки" b="0" />
            </Kpi>
          </section>
          <section className={s.card + ' ' + s.empty}>
            <div className={s.ring} aria-hidden="true">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path d="M3 17l6-6 4 4 8-8" />
                <path d="M14 7h7v7" />
              </svg>
            </div>
            <h2 className={s.emptyTitle}>
              {failed ? 'Не удалось загрузить данные' : 'За выбранный период данных пока нет'}
            </h2>
            <p className={s.emptySub}>
              {failed
                ? 'Проверьте соединение и обновите страницу.'
                : 'Графики выручки, загрузка постов, статистика хранения и часы смен появятся автоматически, как только мастера закроют первые карточки.'}
            </p>
          </section>
        </>
      ) : (
        <>
          <section className={s.kpi} aria-label="Итоги за период">
            <Kpi label="Общая выручка" value={formatAmount(revenue.total)} unit="BYN">
              <QuietBar
                parts={[
                  { v: revenue.cash, tone: 'a' },
                  { v: revenue.card, tone: 'b' },
                  { v: revenue.unassigned, tone: 'c' },
                ]}
              />
              <Meta
                a="Нал"
                av={formatAmount(revenue.cash)}
                b="Безнал"
                bv={formatAmount(revenue.card)}
              />
              <Foot
                a={'Шиномонтаж ' + formatAmount(revenue.tire)}
                b={'Хранение ' + formatAmount(revenue.storage)}
              />
            </Kpi>
            <Kpi
              label="Закрыто машин"
              value={String(cars.total)}
              unit={'ср. чек ' + formatMoneyRounded(cars.avgCheck) + '\u00a0BYN'}
            >
              <QuietBar
                parts={[
                  { v: cars.booked, tone: 'a' },
                  { v: cars.walkIn, tone: 'c' },
                ]}
              />
              <Meta a="Запись" av={cars.booked} b="Живая" bv={cars.walkIn} />
              <Foot a="Без телефона учтено" b={cars.noPhone + ' карт.'} />
            </Kpi>
            <Kpi label="Хранение шин" value={formatAmount(storage.revenue)} unit="BYN">
              <div className={s.qBar} aria-hidden="true">
                {storage.accepted > 0 && (
                  <div
                    className={s.qc}
                    style={{ width: pctOf(storage.accepted, moveTotal) + '%' }}
                  />
                )}
              </div>
              <Meta a="Принято" av={storage.accepted} b="Выдано" bv={storage.released} />
              <Foot
                a="На складе сейчас"
                b={
                  storage.active +
                  ' ' +
                  pluralWord(storage.active, 'комплект', 'комплекта', 'комплектов')
                }
              />
            </Kpi>
            <Kpi
              label="Клиенты и отмены"
              value={String(clients.total)}
              unit={clientWord(clients.total)}
            >
              <QuietBar
                parts={[
                  { v: clients.repeat, tone: 'b' },
                  { v: clients.fresh, tone: 'a' },
                ]}
              />
              <Meta a="Повторных" av={clients.repeat} b="Новых" bv={clients.fresh} />
              <Foot
                a="Отмены и неявки"
                b={cancels.total ? cancels.total + ' (' + formatPct(cancels.pct) + ')' : '0'}
                tone={cancels.total ? s.warn : undefined}
              />
            </Kpi>
          </section>

          <div className={s.mid}>
            <MetrikiChart data={data} />
            <section className={s.card + ' ' + s.split} aria-label="Отмены и неявки">
              <div>
                <div className={s.pHead}>
                  <h2 className={s.pTitle}>Отмены и неявки</h2>
                  <span className={s.pSub}>
                    {cancels.total +
                      ' за период' +
                      (cancels.total ? ' · ' + formatPct(cancels.pct) : '')}
                  </span>
                </div>
                {cancels.reasons.length ? (
                  <div className={s.kvList}>
                    {cut(cancels.reasons, allCancels).map((c) => (
                      <div key={c.name} className={s.kv}>
                        <span className={s.k}>
                          <span className={s.dot + ' ' + s[c.tone]} aria-hidden="true" />
                          <span className={s.kText}>{c.name}</span>
                        </span>
                        <span className={s.v}>{c.count}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <None>Отмен и неявок за период не было.</None>
                )}
                <More
                  open={allCancels}
                  total={cancels.reasons.length}
                  onClick={() => setAllCancels((v) => !v)}
                />
              </div>
              <Link href="/kassa" className={s.cashFoot}>
                <span>Сверка кассы: {cash.note}</span>
                <strong className={cashTone}>{cash.value}</strong>
              </Link>
            </section>
          </div>

          <div className={s.bot}>
            <section className={s.card} aria-label="Популярные колёса и допы">
              <div className={s.pHead}>
                <h2 className={s.pTitle}>Популярные колёса и допы</h2>
                <span className={s.pSub}>{carsWord(cars.total)}</span>
              </div>
              {data.wheels.length ? (
                <>
                  <Bars items={data.wheels} fmt={(b) => b.count + ' (' + b.share + '%)'} />
                  <p className={s.types}>
                    {data.carTypes.map((t) => t.name + ' ' + t.share + '%').join(' · ')}
                  </p>
                </>
              ) : (
                <None>Закрытых машин за период нет.</None>
              )}
              <div className={s.sub}>
                <div className={s.subLbl}>Дополнительные услуги</div>
                {data.extras.length ? (
                  <div className={s.kvList}>
                    {cut(data.extras, allExtras).map((e) => (
                      <div key={e.name} className={s.kv + ' ' + s.kvTight}>
                        <span className={s.k}>
                          <span className={s.kText}>{e.name}</span>
                        </span>
                        <span className={s.v + ' ' + s.vSm}>
                          {e.count + ' · ' + formatByn(e.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <None>Допов за период нет.</None>
                )}
                <More
                  open={allExtras}
                  total={data.extras.length}
                  onClick={() => setAllExtras((v) => !v)}
                />
              </div>
            </section>

            <section className={s.card + ' ' + s.split} aria-label="Загрузка по постам">
              <div>
                <div className={s.pHead}>
                  <h2 className={s.pTitle}>Загрузка по постам</h2>
                  <span className={s.pSub}>
                    {data.postsCount + ' ' + pluralWord(data.postsCount, 'пост', 'поста', 'постов')}
                  </span>
                </div>
                {data.posts.length ? (
                  <Bars items={data.posts} fmt={(b) => carsWord(b.count)} />
                ) : (
                  <None>Посты не настроены.</None>
                )}
              </div>
              <div className={s.sub}>
                {data.peaks.length ? (
                  <>
                    <div className={s.kv + ' ' + s.kvFlat}>
                      <span className={s.k}>Пиковые часы</span>
                      <span className={s.v + ' ' + s.vSm}>
                        {data.peaks.map((p) => p.label).join(' · ')}
                      </span>
                    </div>
                    {data.quiet && (
                      <div className={s.kv + ' ' + s.kvFlat}>
                        <span className={s.k}>Свободнее всего</span>
                        <span className={s.v + ' ' + s.vSm + ' ' + s.idle}>{data.quiet.label}</span>
                      </div>
                    )}
                  </>
                ) : (
                  <None>Пиковые часы появятся после первых закрытых машин.</None>
                )}
              </div>
            </section>

            <section className={s.card + ' ' + s.teamCard} aria-label="Смены, часы и мастера">
              <div className={s.pHead}>
                <h2 className={s.pTitle}>Смены, часы и мастера</h2>
                <span className={s.pSub}>кто закрывал</span>
              </div>
              {team.masters.length ? (
                <table className={s.table}>
                  <thead>
                    <tr>
                      <th scope="col">Мастер</th>
                      <th scope="col" className={s.r}>
                        Часы
                      </th>
                      <th scope="col" className={s.r}>
                        Паузы
                      </th>
                      <th scope="col" className={s.r}>
                        Закрыл
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {team.masters.map((m) => (
                      <tr key={m.id}>
                        <td>{m.name}</td>
                        <td className={s.r + ' ' + s.tm}>{formatHours(m.hours)}</td>
                        <td
                          className={s.r + ' ' + s.tm}
                          title={m.pauses + ' ' + pluralWord(m.pauses, 'пауза', 'паузы', 'пауз')}
                        >
                          {formatPause(m.pauseMinutes)}
                        </td>
                        <td className={s.r + ' ' + s.tc}>{m.closed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <None>Смен за период нет.</None>
              )}
              <div className={s.sub}>
                <div className={s.kv + ' ' + s.kvFlat}>
                  <span className={s.k}>
                    {team.shifts + ' ' + pluralWord(team.shifts, 'смена', 'смены', 'смен')}
                  </span>
                  <span className={s.v + ' ' + s.vSm}>{formatHours(team.hours)}</span>
                </div>
                <div className={s.kv + ' ' + s.kvFlat}>
                  <span className={s.k}>
                    {team.pauses + ' ' + pluralWord(team.pauses, 'пауза', 'паузы', 'пауз')}
                  </span>
                  <span className={s.v + ' ' + s.vSm}>{formatPause(team.pauseMinutes)}</span>
                </div>
                <div className={s.kv + ' ' + s.kvFlat}>
                  <span className={s.k}>Всего закрыто бригадами</span>
                  <span className={s.v}>
                    {team.closed +
                      ' ' +
                      pluralWord(team.closed, 'карточка', 'карточки', 'карточек')}
                  </span>
                </div>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
