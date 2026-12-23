'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { EmployeeRecord } from '@/lib/employees-store';
import type { BrigadeRecord } from '@/lib/brigades-store';
import type { ShiftRecord } from '@/lib/shifts-store';
import type { ShiftScheduleEntry } from '@/lib/shift-schedule-store';
import { ScheduleTab, type ScheduleCalendarChrome } from '../smeny/ScheduleTab';
import { EmployeeAvatar } from '../brigady/EmployeeAvatar';
import { AdminIcon } from '@/components/AdminIcons';
import {
  formatDurationMinutes,
  formatMinskTime,
  pluralMasters,
  roleTone,
} from '../smeny/smeny-helpers';
import adminStyles from '@/components/admin.module.css';
import styles from '../smeny/smeny.module.css';

interface GrafikViewProps {
  initialActiveShift: ShiftRecord | null;
  initialHistory: ShiftRecord[];
  initialBrigades: BrigadeRecord[];
  initialEmployees: EmployeeRecord[];
  initialScheduleEntries: ShiftScheduleEntry[];
  initialMonth: string;
  todayDate: string;
  initialSelectedDay?: string | null;
  workingDays?: number[];
  workHoursRaw?: string | null;
}

export function GrafikView({
  initialActiveShift,
  initialHistory,
  initialBrigades,
  initialEmployees,
  initialScheduleEntries,
  initialMonth,
  todayDate,
  initialSelectedDay = null,
  workingDays,
  workHoursRaw = null,
}: GrafikViewProps) {
  const router = useRouter();

  const [activeShift, setActiveShift] = useState<ShiftRecord | null>(initialActiveShift);
  const [history, setHistory] = useState<ShiftRecord[]>(initialHistory);
  const [viewMonth, setViewMonth] = useState(initialMonth);
  const [selectedDay, setSelectedDay] = useState<string | null>(initialSelectedDay);
  const [nowMs, setNowMs] = useState(0);
  const [calendarChrome, setCalendarChrome] = useState<ScheduleCalendarChrome | null>(null);
  const [mobileMonthMenuOpen, setMobileMonthMenuOpen] = useState(false);
  const mobileMonthMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setActiveShift(initialActiveShift);
  }, [initialActiveShift]);

  useEffect(() => {
    setHistory(initialHistory);
  }, [initialHistory]);

  useEffect(() => {
    if (!mobileMonthMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMonthMenuOpen(false);
        calendarChrome?.cancelClear();
      }
    };
    const onPtr = (e: MouseEvent) => {
      const root = mobileMonthMenuRef.current;
      if (!root) return;
      if (e.target instanceof Node && !root.contains(e.target)) {
        setMobileMonthMenuOpen(false);
        calendarChrome?.cancelClear();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onPtr);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onPtr);
    };
  }, [mobileMonthMenuOpen, calendarChrome]);

  useEffect(() => {
    if (!calendarChrome || calendarChrome.isPastMonth) {
      setMobileMonthMenuOpen(false);
    }
  }, [calendarChrome]);

  useEffect(() => {
    if (!activeShift) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, [activeShift]);

  function syncUrl(
    opts: { month?: string | null; day?: string | null },
    mode: 'replace' | 'push' = 'replace',
  ) {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams();
    const month = opts.month ?? viewMonth;
    if (month && month !== todayDate.slice(0, 7)) {
      params.set('month', month);
    }
    if (opts.day) params.set('day', opts.day);
    const qs = params.toString();
    const next = qs ? '/grafik?' + qs : '/grafik';
    const cur = window.location.pathname + window.location.search;
    if (cur === next) return;
    if (mode === 'push') window.history.pushState({}, '', next);
    else window.history.replaceState({}, '', next);
  }

  useEffect(() => {
    const onPop = () => {
      const params = new URLSearchParams(window.location.search);
      const rawMonth = params.get('month');
      const rawDay = params.get('day');
      if (rawMonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(rawMonth)) {
        setViewMonth(rawMonth);
      } else {
        setViewMonth(todayDate.slice(0, 7));
      }
      setSelectedDay(rawDay && /^\d{4}-\d{2}-\d{2}$/.test(rawDay) ? rawDay : null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [todayDate]);

  const brigadeById = useMemo(
    () => new Map(initialBrigades.map((b) => [b.id, b])),
    [initialBrigades],
  );
  const allEmpById = useMemo(
    () => new Map(initialEmployees.map((e) => [e.id, e])),
    [initialEmployees],
  );

  const activeLive = useMemo(() => {
    if (!activeShift) return null;
    const activeMembers = activeShift.members.filter((m) => m.ended_at === null);
    const onPause = activeMembers.filter((m) => m.activePause !== null);
    const paused = activeMembers.length > 0 && onPause.length === activeMembers.length;
    const startMs = Date.parse(activeShift.started_at);
    const elapsedMin =
      nowMs > 0 && Number.isFinite(startMs)
        ? Math.max(0, Math.round((nowMs - startMs) / 60000))
        : 0;
    const brigadeName =
      activeShift.brigade_id !== null
        ? brigadeById.get(activeShift.brigade_id)?.name ?? null
        : null;
    const brigadier = allEmpById.get(activeShift.brigadier_id) ?? null;
    const memberEmps = activeMembers
      .map((m) => allEmpById.get(m.employee_id))
      .filter((e): e is EmployeeRecord => Boolean(e));
    return {
      paused,
      elapsedMin,
      brigadeName,
      brigadier,
      memberEmps,
      activeCount: activeMembers.length,
      startedLabel: formatMinskTime(activeShift.started_at),
    };
  }, [activeShift, nowMs, brigadeById, allEmpById]);

  function goToSmeny() {
    router.push('/smeny');
  }

  function goToHistory(shiftId: number | null) {
    if (shiftId) {
      router.push('/smeny?tab=history&shift=' + String(shiftId));
    } else {
      router.push('/smeny?tab=history');
    }
  }

  function renderLiveStatusStrip() {
    if (!activeLive) return null;
    return (
      <section
        className={
          activeLive.paused ? styles.liveStatusStripPause : styles.liveStatusStrip
        }
        aria-label="Статус текущей смены"
      >
        <div className={styles.liveStatusStripMain}>
          <div className={styles.liveStatusStripTop}>
            <span
              className={
                activeLive.paused ? styles.liveStatusPillPause : styles.liveStatusPill
              }
            >
              <span
                className={
                  activeLive.paused ? styles.liveStatusDotPause : styles.liveStatusDot
                }
                aria-hidden="true"
              />
              {activeLive.paused ? 'Смена на паузе' : 'Смена идёт'}
            </span>
            {activeLive.brigadeName && (
              <span className={styles.brigadeBadge}>{activeLive.brigadeName}</span>
            )}
            <span className={styles.liveStatusTime}>
              с {activeLive.startedLabel} · {formatDurationMinutes(activeLive.elapsedMin)}
            </span>
          </div>

          <div className={styles.liveStatusStripMeta}>
            {activeLive.memberEmps.length > 0 && (
              <div className={styles.liveStatusAvatars}>
                <div className={styles.liveStatusAvatarStack}>
                  {activeLive.memberEmps.slice(0, 4).map((m) => (
                    <span key={m.id} className={styles.liveStatusAvatarItem}>
                      <EmployeeAvatar
                        firstName={m.first_name}
                        lastName={m.last_name}
                        avatarUrl={m.avatar_url}
                        tone={roleTone(m.role)}
                        size="xs"
                      />
                    </span>
                  ))}
                  {activeLive.memberEmps.length > 4 && (
                    <span className={styles.liveStatusAvatarMore}>
                      +{activeLive.memberEmps.length - 4}
                    </span>
                  )}
                </div>
                <span className={styles.liveStatusPeople}>
                  {pluralMasters(activeLive.activeCount)}
                </span>
              </div>
            )}
            {activeLive.brigadier && (
              <span className={styles.liveStatusBrigadier}>
                Бриг. <strong>{activeLive.brigadier.first_name}</strong>
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          className={styles.liveStatusManageBtn}
          onClick={goToSmeny}
        >
          Управлять сменой →
        </button>
      </section>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div className={adminStyles.pageHeadRow}>
          <div className={adminStyles.setHeadLeft}>
            <span className={adminStyles.setTitleBadge} aria-hidden="true">
              <AdminIcon name="grafik" size={20} />
            </span>
            <div>
              <span className={adminStyles.pageKicker}>Планирование</span>
              <h1 className={adminStyles.pageTitle}>График</h1>
              <p className={adminStyles.pageDesc}>План смен, выходы мастеров и отпуска</p>
            </div>
          </div>

          {calendarChrome && !calendarChrome.isPastMonth && (
            <>
              <div
                className={[
                  styles.pageHeaderActions,
                  calendarChrome.clearableCount > 0 || calendarChrome.clearConfirm
                    ? styles.pageHeaderActionsMulti
                    : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                {calendarChrome.clearableCount > 0 &&
                  (calendarChrome.clearConfirm ? (
                    <div className={styles.clearMonthConfirm}>
                      <span className={styles.clearMonthConfirmText}>
                        {calendarChrome.isCurrentMonth
                          ? 'Очистить с сегодня (' +
                            calendarChrome.clearableCount +
                            ' дн.)?'
                          : 'Очистить месяц (' +
                            calendarChrome.clearableCount +
                            ' дн.)?'}
                      </span>
                      <div className={styles.clearMonthConfirmBtns}>
                        <button
                          type="button"
                          className={styles.dangerBtnSm}
                          disabled={calendarChrome.pending}
                          onClick={calendarChrome.confirmClear}
                        >
                          {calendarChrome.pending ? 'Очищаем…' : 'Да, очистить'}
                        </button>
                        <button
                          type="button"
                          className={styles.calmBtn}
                          disabled={calendarChrome.pending}
                          onClick={calendarChrome.cancelClear}
                        >
                          Отмена
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className={styles.calClearMonthBtn}
                      disabled={calendarChrome.pending}
                      onClick={calendarChrome.requestClear}
                    >
                      Очистить месяц
                    </button>
                  ))}
                {!calendarChrome.clearConfirm && (
                  <button
                    type="button"
                    className={
                      calendarChrome.patternOpen
                        ? styles.calFillMonthBtnActive
                        : styles.calFillMonthBtn
                    }
                    disabled={calendarChrome.pending}
                    onClick={() => {
                      if (calendarChrome.patternOpen) calendarChrome.closeFill();
                      else calendarChrome.openFill();
                    }}
                  >
                    Заполнить месяц
                  </button>
                )}
              </div>

              <div className={styles.pageHeaderMobileMenuWrap} ref={mobileMonthMenuRef}>
                <button
                  type="button"
                  className={
                    mobileMonthMenuOpen || calendarChrome.patternOpen
                      ? styles.pageHeaderMenuBtnOn
                      : styles.pageHeaderMenuBtn
                  }
                  aria-haspopup="menu"
                  aria-expanded={mobileMonthMenuOpen}
                  aria-label="Действия с месяцем"
                  disabled={calendarChrome.pending}
                  onClick={() => {
                    if (mobileMonthMenuOpen) {
                      setMobileMonthMenuOpen(false);
                      calendarChrome.cancelClear();
                    } else {
                      setMobileMonthMenuOpen(true);
                    }
                  }}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <circle cx="5" cy="12" r="2" />
                    <circle cx="12" cy="12" r="2" />
                    <circle cx="19" cy="12" r="2" />
                  </svg>
                </button>

                {mobileMonthMenuOpen && (
                  <div
                    className={styles.pageHeaderMenuPopover}
                    role="menu"
                    aria-label="Действия с месяцем"
                  >
                    {calendarChrome.clearConfirm ? (
                      <div className={styles.pageHeaderMenuConfirm}>
                        <span className={styles.pageHeaderMenuConfirmText}>
                          {calendarChrome.isCurrentMonth
                            ? 'Очистить с сегодня (' +
                              calendarChrome.clearableCount +
                              ' дн.)?'
                            : 'Очистить месяц (' +
                              calendarChrome.clearableCount +
                              ' дн.)?'}
                        </span>
                        <div className={styles.pageHeaderMenuConfirmBtns}>
                          <button
                            type="button"
                            className={styles.pageHeaderMenuCancelBtn}
                            disabled={calendarChrome.pending}
                            onClick={calendarChrome.cancelClear}
                          >
                            Отмена
                          </button>
                          <button
                            type="button"
                            className={styles.pageHeaderMenuDangerConfirmBtn}
                            disabled={calendarChrome.pending}
                            onClick={() => {
                              calendarChrome.confirmClear();
                              setMobileMonthMenuOpen(false);
                            }}
                          >
                            {calendarChrome.pending ? 'Очищаем…' : 'Да, очистить'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          className={styles.pageHeaderMenuItem}
                          disabled={calendarChrome.pending}
                          onClick={() => {
                            setMobileMonthMenuOpen(false);
                            if (calendarChrome.patternOpen) calendarChrome.closeFill();
                            else calendarChrome.openFill();
                          }}
                        >
                          <svg
                            width="15"
                            height="15"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <rect x="3" y="4" width="18" height="18" rx="2" />
                            <line x1="16" y1="2" x2="16" y2="6" />
                            <line x1="8" y1="2" x2="8" y2="6" />
                            <line x1="3" y1="10" x2="21" y2="10" />
                            <line x1="12" y1="14" x2="12" y2="18" />
                            <line x1="10" y1="16" x2="14" y2="16" />
                          </svg>
                          <span>Заполнить месяц</span>
                        </button>
                        {calendarChrome.clearableCount > 0 && (
                          <button
                            type="button"
                            role="menuitem"
                            className={styles.pageHeaderMenuItemDanger}
                            disabled={calendarChrome.pending}
                            onClick={calendarChrome.requestClear}
                          >
                            <svg
                              width="15"
                              height="15"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <polyline points="3 6 5 6 21 6" />
                              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                              <path d="M10 11v6" />
                              <path d="M14 11v6" />
                            </svg>
                            <span>Очистить месяц</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </header>

      <div className={styles.body}>
        <div className={styles.calendarTabStack}>
          {activeShift && renderLiveStatusStrip()}
          <ScheduleTab
            initialMonth={viewMonth}
            ssrMonth={initialMonth}
            todayDate={todayDate}
            initialSelectedDay={selectedDay}
            initialEntries={initialScheduleEntries}
            brigades={initialBrigades}
            employees={initialEmployees}
            history={history}
            hasActiveShift={activeShift !== null}
            activeShift={activeShift}
            nowMs={nowMs}
            workingDays={workingDays}
            workHoursRaw={workHoursRaw}
            onMonthDayUrlChange={(m, d) => {
              setViewMonth(m);
              setSelectedDay(d);
              syncUrl({ month: m, day: d }, 'replace');
            }}
            onTodayScheduleChange={() => {
              /* план на сегодня живёт в «Сменах»; здесь достаточно локального календаря */
            }}
            onOpenTodayFromPlan={() => {
              goToSmeny();
            }}
            onManageActiveShift={goToSmeny}
            onOpenHistoryShift={goToHistory}
            onCalendarChromeChange={setCalendarChrome}
          />
        </div>
      </div>
    </div>
  );
}
