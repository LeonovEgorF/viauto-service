'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useState } from 'react';
import type { TodayData } from '@/lib/today-data';
import { useToast } from '@/components/ToastProvider';
import {
  compactUpcomingDay,
  formatMoney,
  formatMoneyRounded,
  pluralWord,
  type TodayBooking,
} from '@/lib/today-monitor';
import { TodayCardsDrawer } from './TodayCardsDrawer';
import { TodayChart } from './TodayChart';
import { TodayOverlay } from './TodayOverlay';
import { TodayTimeline } from './TodayTimeline';
import s from './today.module.css';

const REFRESH_MS = 60_000;

function pct(a: number, total: number) {
  return total > 0 ? (a / total) * 100 + '%' : '0%';
}

function absenceShort(items: TodayData['signalsData']['absencesToday']['items']): string {
  const n = items.length;
  const t = new Set(items.map((i) => i.type));
  if (t.size === 1) {
    const only = items[0].type;
    if (only === 'vacation') return n + ' в отпуске';
    if (only === 'sick_leave') return n + ' на больничном';
    if (only === 'day_off') return n + ' в отгуле';
  }
  return n + ' отсутствуют';
}

type Dialog = { kind: 'new'; time: string | null } | { kind: 'booking'; booking: TodayBooking };

export function TodayView({
  data,
  dateTitle,
  dateShort,
}: {
  data: TodayData;
  dateTitle: string;
  dateShort: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [drawer, setDrawer] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const [allAlerts, setAllAlerts] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, REFRESH_MS);
    return () => window.clearInterval(id);
  }, [router]);

  const { shift, workingHours, monitor: m } = data;
  const { revenue: rev, timeline: tl, upcoming, staff, attention } = m;
  const absences = data.signalsData.absencesToday.items;
  const cardsFailed = m.failedSources.includes('tire_cards');
  const until = tl.closeTime ? 'до ' + tl.closeTime : '';
  const newBooking = (time: string | null) => setDialog({ kind: 'new', time });
  const openBooking = (booking: TodayBooking) => setDialog({ kind: 'booking', booking });
  const free = tl.freeSlots.length;

  const dayOff =
    shift.state === 'planned' && (shift.isDayOff || (workingHours.isDayOff && !shift.isAssigned));
  const shiftStatus =
    shift.state === 'open'
      ? (shift.isFromPreviousDay ? 'Смена не закрыта' : 'Смена идёт') + ' · ' + shift.brigadeName
      : dayOff
        ? 'Сегодня выходной'
        : 'Смена не открыта';

  const revFoot =
    rev.cards.length === 0 && tl.remainingCount === 0 && m.chart.hasHistory
      ? { label: 'Средний день за 7 дн.', value: formatMoneyRounded(m.chart.avgRevenue) + ' BYN' }
      : { label: 'В записях ' + until, value: '+' + formatMoney(tl.remainingAmount) + ' BYN' };

  const noBookings = !cardsFailed && tl.bookings.length === 0;
  const quietDay = noBookings && rev.cards.length === 0 && !m.chart.hasHistory;
  const rd = data.readiness;
  const copyLink = async () => {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(data.bookingUrl);
      else {
        const ta = document.createElement('textarea');
        ta.value = data.bookingUrl;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        if (!ok) throw new Error('copy');
      }
      toast.success('Ссылка скопирована');
    } catch {
      toast.error('Не удалось скопировать ссылку: ' + data.bookingUrl);
    }
  };
  const alerts = allAlerts ? attention : attention.slice(0, 4);
  const brigadeForDrawer = shift.state === 'open' || shift.isAssigned ? shift.brigadeName : null;

  return (
    <div className={s.page + ' ' + s.tokens}>
      <header className={s.topbar}>
        <div className={s.tbLeft}>
          <div className={s.tbTitleRow}>
            <h1 className={s.pageTitle}>Сегодня</h1>
            <span className={s.pageDate}>
              {dateTitle} · {m.nowTime}
            </span>
          </div>
          <div className={s.shiftLine}>
            <span className={s.statusGroup}>
              <span
                className={
                  s.dotLive +
                  ' ' +
                  (shift.state === 'open' ? (shift.isFromPreviousDay ? s.dotStale : '') : s.dotIdle)
                }
              />
              <span className={s.shiftStatus}>{shiftStatus}</span>
            </span>
            {shift.state === 'planned' && !dayOff && (
              <>
                <span className={s.sep}>·</span>
                <span className={s.planNote}>
                  {shift.isAssigned ? 'по графику ' + shift.brigadeName : 'в графике нет состава'}
                </span>
              </>
            )}
            {staff.all.length > 0 && (
              <>
                <span className={s.sep}>·</span>
                <span className={s.crew}>
                  {staff.all.map((p) => (
                    <Link
                      key={p.staffId}
                      href="/smeny"
                      className={
                        p.isPaused || p.isAbsent ? s.crewLink + ' ' + s.crewPaused : s.crewLink
                      }
                      title={
                        p.name + (p.isPaused ? ' · на паузе' : p.isAbsent ? ' · отсутствует' : '')
                      }
                    >
                      {p.shortName}
                      {p.isBrigadier ? ' (бриг.)' : ''}
                      {p.isPaused ? ' · пауза' : ''}
                    </Link>
                  ))}
                </span>
              </>
            )}
            {absences.length > 0 && (
              <>
                <span className={s.sep}>·</span>
                <Link
                  href="/brigady?tab=absences"
                  className={s.absentLink}
                  title={'В строю ' + staff.inServiceCount}
                >
                  {absenceShort(absences)}
                </Link>
              </>
            )}
            <span className={s.sep}>·</span>
            <Link
              href="/smeny"
              className={
                shift.state === 'planned' && !dayOff
                  ? s.quietLink + ' ' + s.actionLink
                  : s.quietLink
              }
            >
              {shift.state === 'open' || dayOff ? 'К смене →' : 'Открыть смену →'}
            </Link>
          </div>
        </div>
        <button type="button" className={s.btnPrimary} onClick={() => newBooking(null)}>
          + Новая запись
        </button>
      </header>

      <section className={s.kpi3} aria-label="Итоги дня">
        <button
          type="button"
          className={s.card + ' ' + s.kpi + ' ' + s.clickable}
          onClick={() => setDrawer(true)}
          aria-haspopup="dialog"
        >
          <span className={s.kHead}>
            <span className={s.kLbl}>Выручка по карточкам</span>
            <span className={s.kLink}>Карточки →</span>
          </span>
          <span className={s.kValRow}>
            <span className={rev.cards.length === 0 ? s.kVal + ' ' + s.kValMuted : s.kVal}>
              {formatMoney(rev.total)}
              <span className={s.kUnit}>BYN</span>
            </span>
            {rev.cards.length === 0 && <span className={s.kZero}>0 закрытых чеков</span>}
            {rev.averageCheck > 0 && (
              <span className={s.kDelta}>
                Ср. чек{' '}
                <strong
                  className={
                    rev.averageCheckDeltaPct !== null && rev.averageCheckDeltaPct < 0
                      ? s.down
                      : s.up
                  }
                >
                  {formatMoneyRounded(rev.averageCheck)}
                  {rev.averageCheckDeltaPct !== null
                    ? ' · ' +
                      (rev.averageCheckDeltaPct > 0 ? '+' : '') +
                      rev.averageCheckDeltaPct +
                      '%'
                    : ''}
                </strong>
              </span>
            )}
          </span>
          <span className={s.bar}>
            {rev.cash > 0 && (
              <span className={s.barA} style={{ width: pct(rev.cash, rev.total) }} />
            )}
            {rev.card > 0 && (
              <span className={s.barB} style={{ width: pct(rev.card, rev.total) }} />
            )}
          </span>
          <span className={s.kMeta}>
            <span>
              Наличные <strong>{formatMoney(rev.cash)}</strong>
            </span>
            <span>
              Карта <strong>{formatMoney(rev.card)}</strong>
            </span>
          </span>
          {quietDay ? (
            <span className={s.kFoot}>
              <span>Сумма обновится после первой карточки</span>
            </span>
          ) : (
            <span className={s.kFoot}>
              <span>{revFoot.label.trim()}</span>
              <strong className={s.mono + ' ' + s.bright}>{revFoot.value}</strong>
            </span>
          )}
        </button>

        <a href="#today-timeline" className={s.card + ' ' + s.kpi + ' ' + s.clickable}>
          <span className={s.kHead}>
            <span className={s.kLbl}>Машины сегодня</span>
            <span className={s.pSub + ' ' + s.nowrap}>{workingHours.label}</span>
          </span>
          <span className={rev.cars === 0 ? s.kVal + ' ' + s.kValMuted : s.kVal}>
            {rev.cars}
            <span className={s.kUnit}>закрыто</span>
          </span>
          <span className={s.bar}>
            {rev.bookingCars > 0 && (
              <span className={s.barA} style={{ width: pct(rev.bookingCars, rev.cars) }} />
            )}
            {rev.walkInCars > 0 && (
              <span className={s.barC} style={{ width: pct(rev.walkInCars, rev.cars) }} />
            )}
          </span>
          <span className={s.kMeta}>
            <span>
              По записи <strong>{rev.bookingCars}</strong>
            </span>
            <span>
              Без записи <strong>{rev.walkInCars}</strong>
            </span>
          </span>
          <span className={s.kFoot}>
            <span>{noBookings ? 'Записей на сегодня' : 'Осталось на сегодня'}</span>
            <strong>
              {noBookings
                ? '0' +
                  (tl.isOpen && free > 0
                    ? ' · ' +
                      rd.postsLabel +
                      ' ' +
                      pluralWord(tl.posts, 'свободен', 'свободны', 'свободны')
                    : '')
                : tl.remainingCount +
                  ' ' +
                  pluralWord(tl.remainingCount, 'запись', 'записи', 'записей')}
            </strong>
          </span>
        </a>

        <div className={s.card + ' ' + s.kpi}>
          <div className={s.kHead}>
            <span className={s.kLbl}>Свободные окна</span>
            <span className={s.pSub}>{until || 'Выходной'}</span>
          </div>
          <div className={s.kVal}>
            {free}
            <span className={s.kUnit}>{pluralWord(free, 'окно', 'окна', 'окон')}</span>
          </div>
          {tl.quickSlots.length > 0 ? (
            <div className={s.winRow}>
              {tl.quickSlots.map((w) => (
                <button
                  key={w.minutes}
                  type="button"
                  className={s.winBtn}
                  onClick={() => newBooking(w.time)}
                >
                  {w.time}
                </button>
              ))}
            </div>
          ) : (
            <div className={s.winEmpty}>
              {cardsFailed
                ? 'Записи не загрузились'
                : tl.isOpen
                  ? 'Свободных окон на сегодня нет'
                  : 'Сегодня сервис не работает'}
            </div>
          )}
          <div className={s.kFoot}>
            <span>{free ? 'Нажмите на время' : 'Запись клиента'}</span>
            <button
              type="button"
              className={s.textBtn + ' ' + s.footBtn}
              onClick={() => newBooking(null)}
            >
              Быстрая запись →
            </button>
          </div>
        </div>
      </section>

      <div className={s.midRow}>
        <TodayTimeline
          timeline={tl}
          failed={cardsFailed}
          emptyFree={m.emptyTimeline}
          onBooking={openBooking}
          onSlot={newBooking}
        />

        {upcoming.mode === 'empty' && !cardsFailed ? (
          <section className={s.card + ' ' + s.readyCard} aria-labelledby="today-up-title">
            <div>
              <div className={s.pHead}>
                <h2 id="today-up-title" className={s.pTitle}>
                  Готовность к дню
                </h2>
                <span className={s.pSub + ' ' + s.nowrap}>{rd.bookingsLabel}</span>
              </div>
              <div className={s.readyList}>
                <div className={s.readyRow}>
                  <span className={s.rrK}>Режим работы</span>
                  <span className={s.rrV}>
                    <span className={tl.isOpen ? s.mono : undefined}>{rd.hoursLabel}</span>
                    <span className={s.rrSub}> · {rd.postsLabel}</span>
                  </span>
                </div>
                <Link
                  href={rd.absences > 0 ? '/brigady?tab=absences' : '/brigady'}
                  className={s.readyRow + ' ' + s.readyLink}
                >
                  <span className={s.rrK}>Персонал</span>
                  <span className={s.rrV}>
                    <span
                      className={
                        s.dot6 +
                        ' ' +
                        (rd.absences > 0 || rd.masters === 0 ? s.dotWarn : s.dotOk) +
                        ' ' +
                        s.rrDot
                      }
                    />
                    {rd.staffLabel}
                  </span>
                </Link>
                <Link href={rd.brigadeHref} className={s.readyRow + ' ' + s.readyLink}>
                  <span className={s.rrK}>{rd.brigadeKey}</span>
                  <span
                    className={!rd.hasBrigade && rd.canOpenShift ? s.rrV + ' ' + s.upWait : s.rrV}
                  >
                    {rd.brigadeLabel}
                  </span>
                </Link>
              </div>
            </div>
            <div className={s.readyActions}>
              {rd.canOpenShift && (
                <Link href="/smeny" className={s.btnSoft + ' ' + s.btnWarm}>
                  Открыть смену →
                </Link>
              )}
              <button
                type="button"
                className={s.btnSoft}
                onClick={copyLink}
                title={data.bookingUrl}
              >
                Скопировать ссылку на запись
              </button>
            </div>
          </section>
        ) : (
          <section className={s.card + ' ' + s.upCard} aria-labelledby="today-up-title">
            <div className={s.pHead}>
              <h2 id="today-up-title" className={s.pTitle}>
                {upcoming.mode === 'tomorrow' ? 'На сегодня всё · завтра' : 'Ближайшие записи'}
              </h2>
              <button type="button" className={s.textBtn} onClick={() => newBooking(null)}>
                + Записать
              </button>
            </div>
            {upcoming.mode === 'empty' ? (
              <div className={s.empty}>
                <div className={s.emptyTitle}>
                  {cardsFailed ? 'Записи не загрузились' : 'Онлайн-записей пока нет'}
                </div>
                <div className={s.emptyText}>
                  {cardsFailed
                    ? 'Попробуем снова через минуту.'
                    : 'На сегодня и завтра клиентов по записи не ждём.'}
                </div>
              </div>
            ) : (
              <div className={s.upList}>
                {upcoming.items.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className={s.upRow}
                    onClick={() => openBooking(b)}
                  >
                    <span className={s.upLeft}>
                      <span className={s.upTime}>{b.time}</span>
                      <span className={s.upInfo}>
                        <span className={s.upCar}>{b.typeLabel}</span>
                        <span className={s.upSub}>
                          <span className={s.ellipsis}>{b.clientName || 'Клиент'}</span>
                          <span className={s.sep}>·</span>
                          {b.storageLabel ? (
                            <span className={s.storeNote}>{b.storageLabel}</span>
                          ) : (
                            <span className={s.nowrap}>{b.sourceLabel}</span>
                          )}
                        </span>
                      </span>
                    </span>
                    <span className={s.upRight}>
                      <span className={s.upSum}>{formatMoney(b.amount)} BYN</span>
                      <span
                        className={
                          b.state === 'waiting'
                            ? s.upSt + ' ' + s.upWait
                            : b.isConfirmed
                              ? s.upSt + ' ' + s.upOk
                              : s.upSt
                        }
                      >
                        {b.statusLabel}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}
            {upcoming.mode === 'today' && upcoming.total > upcoming.items.length && (
              <a href="#today-timeline" className={s.quietLink + ' ' + s.moreLink}>
                Ещё {upcoming.total - upcoming.items.length} на шкале дня
              </a>
            )}
          </section>
        )}
      </div>

      <div className={s.botRow}>
        <TodayChart chart={m.chart} />

        <section
          className={
            s.card +
            ' ' +
            s.alertCard +
            (attention.length ? ' ' + s.alertUp : '') +
            (m.health.length && attention.length ? ' ' + s.alertLean : '')
          }
          aria-labelledby="today-al-title"
        >
          <div className={s.pHead + ' ' + s.alHead}>
            <h2 id="today-al-title" className={s.pTitle}>
              Требует внимания
            </h2>
            {attention.length > 0 && <span className={s.cnt}>{attention.length}</span>}
          </div>
          {attention.length === 0 ? (
            m.health.length > 0 ? null : (
              <div className={s.calm}>
                <div className={s.calmTitle}>Тревожных сигналов нет</div>
                <div className={s.emptyText}>
                  {m.failedSources.length
                    ? 'Часть данных не загрузилась, обновите страницу.'
                    : 'Пробелов в графике и проблем со сменой нет.'}
                </div>
              </div>
            )
          ) : (
            <div className={s.alList}>
              {alerts.map((a) => (
                <div key={a.id} className={seen.has(a.id) ? s.alRow + ' ' + s.alDone : s.alRow}>
                  <div className={s.alLeft}>
                    <span
                      className={
                        s.dot6 +
                        ' ' +
                        (a.severity === 'critical'
                          ? s.dotBad
                          : a.severity === 'warning'
                            ? s.dotWarn
                            : s.dotInfo)
                      }
                    />
                    <div className={s.alText}>
                      <div className={s.alT}>{a.title}</div>
                      <div className={s.alS}>{a.text}</div>
                    </div>
                  </div>
                  <div className={s.alActions}>
                    <Link href={a.href} className={s.alLink}>
                      {a.linkLabel} →
                    </Link>
                    <button
                      type="button"
                      className={s.alCheck}
                      aria-pressed={seen.has(a.id)}
                      aria-label={
                        (seen.has(a.id) ? 'Снять отметку: ' : 'Отметить просмотренным: ') + a.title
                      }
                      title="Отметить просмотренным"
                      onClick={() =>
                        setSeen((prev) => {
                          const n = new Set(prev);
                          if (n.has(a.id)) n.delete(a.id);
                          else n.add(a.id);
                          return n;
                        })
                      }
                    >
                      ✓
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {attention.length > 4 && (
            <button
              type="button"
              className={s.textBtn + ' ' + s.moreLink}
              onClick={() => setAllAlerts((v) => !v)}
            >
              {allAlerts ? 'Свернуть' : 'Ещё ' + (attention.length - 4)}
            </button>
          )}
          {m.health.length > 0 && (
            <div className={s.health}>
              <div className={s.okLbl}>В норме</div>
              <div className={s.okList}>
                {m.health.map((c) => (
                  <div key={c.id} className={s.okRow}>
                    <span className={s.okLeft}>
                      <span className={s.dot6 + ' ' + s.dotOk} />
                      <span className={s.ellipsis}>{c.label}</span>
                    </span>
                    <span
                      className={c.id === 'yesterday_shift' ? s.okMeta + ' ' + s.mono : s.okMeta}
                    >
                      {c.meta}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className={s.nextDays}>
            <span className={s.nextText}>
              Ближайшие 3 дня:{' '}
              {data.upcomingDays.map((d, i) => {
                const c = compactUpcomingDay(d);
                return (
                  <Fragment key={d.date}>
                    {i > 0 && ' · '}
                    <span
                      className={s.nextItem}
                      title={d.label + (d.namesLabel ? ' · ' + d.namesLabel : '')}
                    >
                      <strong>{c.weekday}</strong> {c.value}
                    </span>
                  </Fragment>
                );
              })}
            </span>
            <Link href="/grafik" className={s.alLink}>
              График →
            </Link>
          </div>
        </section>
      </div>

      {drawer && (
        <TodayCardsDrawer
          revenue={rev}
          failed={cardsFailed}
          subtitle={[dateShort, brigadeForDrawer, rev.counts.all + ' закрыто']
            .filter(Boolean)
            .join(' · ')}
          onClose={() => setDrawer(false)}
        />
      )}

      {dialog?.kind === 'new' && (
        <TodayOverlay label="Новая запись" variant="dialog" onClose={() => setDialog(null)}>
          <div className={s.dlgHead}>
            <h2 className={s.drTitle}>
              {dialog.time ? 'Запись на ' + dialog.time : 'Новая запись'}
            </h2>
            <button
              type="button"
              className={s.drClose}
              onClick={() => setDialog(null)}
              aria-label="Закрыть"
            >
              ✕
            </button>
          </div>
          {tl.freeSlots.length > 0 && (
            <div className={s.dlgSlots} role="group" aria-label="Свободные окна">
              {tl.freeSlots.map((w) => (
                <button
                  key={w.minutes}
                  type="button"
                  aria-pressed={dialog.time === w.time}
                  className={dialog.time === w.time ? s.winBtn + ' ' + s.winOn : s.winBtn}
                  onClick={() => newBooking(w.time)}
                >
                  {w.time}
                </button>
              ))}
            </div>
          )}
          <p className={s.dlgText}>
            Создание записи из админки появится вместе с разделом записей. Сейчас клиентов
            записывают сайт и мастера.
          </p>
          <button type="button" className={s.btnGhost} onClick={() => setDialog(null)}>
            Понятно
          </button>
        </TodayOverlay>
      )}

      {dialog?.kind === 'booking' && (
        <TodayOverlay label="Запись" variant="dialog" onClose={() => setDialog(null)}>
          <div className={s.dlgHead}>
            <h2 className={s.drTitle}>
              {dialog.booking.date !== data.todayIso ? 'Завтра, ' : ''}
              {dialog.booking.time}
            </h2>
            <button
              type="button"
              className={s.drClose}
              onClick={() => setDialog(null)}
              aria-label="Закрыть"
            >
              ✕
            </button>
          </div>
          <dl className={s.dlgList}>
            <dt>Клиент</dt>
            <dd>{dialog.booking.clientName || 'Не указан'}</dd>
            {dialog.booking.clientPhone && (
              <>
                <dt>Телефон</dt>
                <dd>
                  <a href={'tel:' + dialog.booking.clientPhone.replace(/[^\d+]/g, '')}>
                    {dialog.booking.clientPhone}
                  </a>
                </dd>
              </>
            )}
            <dt>Авто</dt>
            <dd>
              {dialog.booking.title}
              {dialog.booking.title !== dialog.booking.typeLabel
                ? ' (' + dialog.booking.typeLabel.split(' · ')[0] + ')'
                : ''}
            </dd>
            {dialog.booking.extras.length > 0 && (
              <>
                <dt>Допы</dt>
                <dd>{dialog.booking.extras.join(', ')}</dd>
              </>
            )}
            <dt>Статус</dt>
            <dd>
              {dialog.booking.statusLabel} · {dialog.booking.sourceLabel}
            </dd>
            <dt>Сумма</dt>
            <dd className={s.mono}>{formatMoney(dialog.booking.amount)} BYN</dd>
            {dialog.booking.storageLabel && (
              <>
                <dt>Склад</dt>
                <dd>
                  <Link href="/hranenie" className={s.storeNote}>
                    {dialog.booking.storageLabel} →
                  </Link>
                </dd>
              </>
            )}
          </dl>
        </TodayOverlay>
      )}
    </div>
  );
}
