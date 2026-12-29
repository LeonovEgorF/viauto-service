'use client';

import { useState } from 'react';
import {
  cellMinutes,
  formatMoneyRounded,
  type TimelineCell,
  type TodayBooking,
  type TodayTimeline as Timeline,
} from '@/lib/today-monitor';
import s from './today.module.css';

const CELL = 48;
const GAP = 8;
const MAX_ROWS = 4;

function Cell({
  cell,
  onBooking,
  onSlot,
}: {
  cell: TimelineCell;
  onBooking: (b: TodayBooking) => void;
  onSlot: (t: string) => void;
}) {
  if (cell.kind === 'free') {
    return (
      <button
        type="button"
        className={s.ev + ' ' + s.evFree}
        onClick={() => onSlot(cell.slot.time)}
        aria-label={'Свободное окно ' + cell.slot.time}
      >
        <span className={s.evCar}>+ {cell.slot.time}</span>
      </button>
    );
  }
  const b = cell.booking;
  const tone = b.state === 'done' ? s.evPast : b.state === 'upcoming' ? s.evUpcoming : '';
  return (
    <button
      type="button"
      className={s.ev + ' ' + tone}
      onClick={() => onBooking(b)}
      title={b.time + ' · ' + b.title + ' · ' + b.statusLabel}
    >
      <span className={s.evTop}>
        <span className={s.evT}>{b.time}</span>
        {b.state === 'waiting' ? (
          <span className={s.evWait}>
            <span className={s.dot6 + ' ' + s.dotWarn} />
            Ждёт
          </span>
        ) : (
          <span className={s.evP}>{formatMoneyRounded(b.amount)}</span>
        )}
      </span>
      <span className={s.evCar}>
        {b.storageLabel ? b.title.split(' · ')[0] + ' · ' + b.storageLabel : b.title}
      </span>
    </button>
  );
}

export function TodayTimeline({
  timeline: tl,
  failed,
  onBooking,
  onSlot,
}: {
  timeline: Timeline;
  failed: boolean;
  onBooking: (b: TodayBooking) => void;
  onSlot: (t: string | null) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const hidden = tl.lanes > MAX_ROWS && !expanded;
  const flat = tl.columns.flatMap((c) => c.cells).sort((a, b) => cellMinutes(a) - cellMinutes(b));
  const pct = tl.nowPct;
  const pillShift = pct === null ? '-50%' : pct < 6 ? '0' : pct > 94 ? '-100%' : '-50%';
  const hours = tl.isOpen ? ' · ' + tl.openTime + '–' + tl.closeTime : '';

  const nowMarker = (
    <div className={s.mobileNow}>
      <span>Сейчас {tl.nowTime}</span>
    </div>
  );
  const splitAt = flat.findIndex((c) => cellMinutes(c) >= tl.nowMinutes);
  const before = splitAt === -1 ? flat : flat.slice(0, splitAt);
  const after = splitAt === -1 ? [] : flat.slice(splitAt);
  const shownBefore = expanded ? before : before.slice(-4);
  const shownAfter = expanded ? after : after.slice(0, 6);
  const mobileHidden = !expanded && shownBefore.length + shownAfter.length < flat.length;

  return (
    <section
      className={s.card + ' ' + s.timelineCard}
      id="today-timeline"
      aria-labelledby="today-tl-title"
    >
      <div className={s.pHead}>
        <h2 id="today-tl-title" className={s.pTitle}>
          Шкала дня{hours}
        </h2>
        <span className={s.pSub + ' ' + s.nowrap}>Сейчас {tl.nowTime}</span>
      </div>

      {failed ? (
        <div className={s.empty}>
          <div className={s.emptyTitle}>Не удалось загрузить записи</div>
          <div className={s.emptyText}>Шкала дня обновится автоматически.</div>
        </div>
      ) : !tl.isOpen ? (
        <div className={s.empty}>
          <div className={s.emptyTitle}>Сегодня выходной</div>
          <div className={s.emptyText}>
            {tl.bookings.length
              ? 'Есть записи вне графика: ' + tl.bookings.length + '.'
              : 'По режиму работы сервис сегодня закрыт.'}
          </div>
        </div>
      ) : (
        <div className={s.tlWrap}>
          <div className={s.tlDesktop}>
            <div
              className={s.tlAxis}
              style={{ gridTemplateColumns: 'repeat(' + tl.axis.length + ', minmax(0, 1fr))' }}
            >
              {tl.axis.map((a) => (
                <span key={a}>{a}</span>
              ))}
            </div>
            <div className={s.tlTracks}>
              {pct !== null && (
                <>
                  <div
                    className={s.nowPill}
                    style={{ left: pct + '%', transform: 'translateX(' + pillShift + ')' }}
                  >
                    {tl.nowTime}
                  </div>
                  <div className={s.nowLine} style={{ left: pct + '%' }} />
                </>
              )}
              <div
                className={s.tlCols}
                style={{
                  gridTemplateColumns: 'repeat(' + tl.columns.length + ', minmax(0, 1fr))',
                  minHeight: 2 * CELL + GAP,
                  maxHeight: hidden ? MAX_ROWS * CELL + (MAX_ROWS - 1) * GAP : undefined,
                }}
              >
                {tl.columns.map((col) => (
                  <div key={col.startMinutes} className={s.tlCol}>
                    {col.cells.map((c) => (
                      <Cell
                        key={c.kind === 'booking' ? 'b' + c.booking.id : 'f' + c.slot.minutes}
                        cell={c}
                        onBooking={onBooking}
                        onSlot={onSlot}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className={s.tlMobile}>
            {shownBefore.length > 0 && (
              <div className={s.tlMobileGrid}>
                {shownBefore.map((c) => (
                  <Cell
                    key={c.kind === 'booking' ? 'b' + c.booking.id : 'f' + c.slot.minutes}
                    cell={c}
                    onBooking={onBooking}
                    onSlot={onSlot}
                  />
                ))}
              </div>
            )}
            {pct !== null && nowMarker}
            {shownAfter.length > 0 && (
              <div className={s.tlMobileGrid}>
                {shownAfter.map((c) => (
                  <Cell
                    key={c.kind === 'booking' ? 'b' + c.booking.id : 'f' + c.slot.minutes}
                    cell={c}
                    onBooking={onBooking}
                    onSlot={onSlot}
                  />
                ))}
              </div>
            )}
          </div>

          {[
            tl.lanes > MAX_ROWS && s.onlyDesk,
            (mobileHidden || (expanded && flat.length > 10)) && s.onlyMob,
          ]
            .filter(Boolean)
            .map((cls) => (
              <button
                key={String(cls)}
                type="button"
                className={s.textBtn + ' ' + s.expandBtn + ' ' + cls}
                onClick={() => setExpanded((v) => !v)}
              >
                {expanded ? 'Свернуть' : 'Показать все записи'}
              </button>
            ))}
          {tl.bookings.length === 0 && (
            <div className={s.tlNote}>
              Записей на сегодня нет · нажмите на свободное окно, чтобы выбрать время
            </div>
          )}
        </div>
      )}

      {!failed && (
        <div className={s.walkin}>
          <span className={s.nowrap}>Закрыто без записи ({tl.walkIns.length})</span>
          {tl.walkIns.length > 0 ? (
            <div className={s.wsList}>
              {tl.walkIns.slice(-5).map((c) => (
                <span key={c.id}>
                  <strong>{c.time}</strong>
                  {[c.radius, formatMoneyRounded(c.total)].filter(Boolean).join(' · ')}
                </span>
              ))}
            </div>
          ) : (
            <span>Пока никого</span>
          )}
        </div>
      )}
    </section>
  );
}
