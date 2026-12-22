'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useToast } from '@/components/ToastProvider';
import type { EmployeeRecord } from '@/lib/employees-store';
import type { BrigadeRecord } from '@/lib/brigades-store';
import type { ShiftRecord } from '@/lib/shifts-store';
import type { ShiftScheduleEntry } from '@/lib/shift-schedule-store';
import { openShiftAction } from './actions';
import { OpenShiftPane } from './OpenShiftPane';
import { ActiveShiftBoard } from './ActiveShiftBoard';
import { ScheduleTab } from './ScheduleTab';
import { ShiftHistoryTab } from './ShiftHistoryTab';
import { EmployeeAvatar } from '../brigady/EmployeeAvatar';
import {
  empFullName,
  formatDurationMinutes,
  formatHours,
  formatMinskTime,
  pluralMasters,
  roleTone,
} from './smeny-helpers';
import styles from './smeny.module.css';

export type SmenyTab = 'calendar' | 'current' | 'history';

interface SmenyViewProps {
  initialActiveShift: ShiftRecord | null;
  initialHistory: ShiftRecord[];
  initialBrigades: BrigadeRecord[];
  initialEmployees: EmployeeRecord[];
  initialScheduleEntries: ShiftScheduleEntry[];
  initialMonth: string;
  todayDate: string;
  initialTodaySchedule: ShiftScheduleEntry | null;
  initialTab?: SmenyTab;
  initialShiftId?: number | null;
  initialSelectedDay?: string | null;
  workingDays?: number[];
}

function parseTabParam(raw: string | null | undefined): SmenyTab {
  if (raw === 'history') return 'history';
  if (raw === 'current') return 'current';
  return 'calendar';
}

export function SmenyView({
  initialActiveShift,
  initialHistory,
  initialBrigades,
  initialEmployees,
  initialScheduleEntries,
  initialMonth,
  todayDate,
  initialTodaySchedule,
  initialTab = 'calendar',
  initialShiftId = null,
  initialSelectedDay = null,
  workingDays,
}: SmenyViewProps) {
  const toast = useToast();
  const [quickOpenPending, startQuickOpen] = useTransition();

  const [activeShift, setActiveShift] = useState<ShiftRecord | null>(initialActiveShift);
  const [history, setHistory] = useState<ShiftRecord[]>(initialHistory);
  const [todaySchedule, setTodaySchedule] = useState<ShiftScheduleEntry | null>(
    initialTodaySchedule,
  );
  const [viewMonth, setViewMonth] = useState(initialMonth);
  const [tab, setTab] = useState<SmenyTab>(initialTab);
  const [selectedShiftId, setSelectedShiftId] = useState<number | null>(
    initialShiftId ?? initialHistory[0]?.id ?? null,
  );
  const [mobileDrillId, setMobileDrillId] = useState<number | null>(initialShiftId);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setActiveShift(initialActiveShift);
  }, [initialActiveShift]);

  useEffect(() => {
    setHistory(initialHistory);
  }, [initialHistory]);

  useEffect(() => {
    setTodaySchedule(initialTodaySchedule);
  }, [initialTodaySchedule]);

  useEffect(() => {
    if (!activeShift) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, [activeShift]);

  function buildUrl(
    nextTab: SmenyTab,
    opts?: { shiftId?: number | null; month?: string | null; day?: string | null },
  ) {
    const params = new URLSearchParams();
    if (nextTab === 'history') {
      params.set('tab', 'history');
      if (opts?.shiftId) params.set('shift', String(opts.shiftId));
    } else if (nextTab === 'current') {
      params.set('tab', 'current');
    } else {
      if (opts?.month && opts.month !== todayDate.slice(0, 7)) {
        params.set('month', opts.month);
      }
      if (opts?.day) params.set('day', opts.day);
    }
    const qs = params.toString();
    return qs ? '/smeny?' + qs : '/smeny';
  }

  function syncUrl(
    nextTab: SmenyTab,
    opts?: { shiftId?: number | null; month?: string | null; day?: string | null },
    mode: 'replace' | 'push' = 'replace',
  ) {
    if (typeof window === 'undefined') return;
    const next = buildUrl(nextTab, opts);
    const cur = window.location.pathname + window.location.search;
    if (cur === next) return;
    if (mode === 'push') window.history.pushState({ tab: nextTab, ...opts }, '', next);
    else window.history.replaceState({ tab: nextTab, ...opts }, '', next);
  }

  function selectTab(next: SmenyTab) {
    setTab(next);
    if (next === 'calendar') {
      setMobileDrillId(null);
      syncUrl('calendar', {}, 'replace');
    } else if (next === 'current') {
      setMobileDrillId(null);
      syncUrl('current', {}, 'replace');
    } else {
      syncUrl('history', { shiftId: mobileDrillId }, 'replace');
    }
  }

  function handleSelectHistoryShift(id: number) {
    setSelectedShiftId(id);
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 768px)').matches) {
      setMobileDrillId(id);
      syncUrl('history', { shiftId: id }, 'push');
    } else {
      syncUrl('history', { shiftId: id }, 'replace');
    }
  }

  function handleCloseMobileDrill() {
    setMobileDrillId(null);
    syncUrl('history', { shiftId: null }, 'replace');
  }

  useEffect(() => {
    const onPop = () => {
      const params = new URLSearchParams(window.location.search);
      const nextTab = parseTabParam(params.get('tab'));
      const rawId = params.get('shift');
      const parsed = rawId ? Number(rawId) : null;
      const validId =
        nextTab === 'history' &&
        parsed &&
        Number.isInteger(parsed) &&
        history.some((s) => s.id === parsed)
          ? parsed
          : null;
      setTab(nextTab);
      setMobileDrillId(validId);
      if (validId !== null) setSelectedShiftId(validId);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [history]);

  const activeEmpById = useMemo(
    () => new Map(initialEmployees.filter((e) => !e.is_disabled).map((e) => [e.id, e])),
    [initialEmployees],
  );
  const brigadeById = useMemo(
    () => new Map(initialBrigades.map((b) => [b.id, b])),
    [initialBrigades],
  );
  const allEmpById = useMemo(
    () => new Map(initialEmployees.map((e) => [e.id, e])),
    [initialEmployees],
  );

  const todayPlanInfo = useMemo(() => {
    if (!todaySchedule || todaySchedule.isDayOff || todaySchedule.memberIds.length === 0) {
      return null;
    }
    const validMembers = todaySchedule.memberIds.filter((id) => activeEmpById.has(id));
    const brigadier =
      todaySchedule.brigadierId !== null && validMembers.includes(todaySchedule.brigadierId)
        ? activeEmpById.get(todaySchedule.brigadierId) ?? null
        : null;
    const brigade =
      todaySchedule.brigadeId !== null
        ? brigadeById.get(todaySchedule.brigadeId) ?? null
        : null;
    return {
      brigadeName: brigade?.name ?? 'Свободный состав',
      validMembers,
      brigadier,
      canQuickLaunch: validMembers.length > 0 && brigadier !== null,
      note: todaySchedule.note,
    };
  }, [todaySchedule, activeEmpById, brigadeById]);

  function handleQuickOpenByPlan() {
    if (!todaySchedule || !todayPlanInfo?.canQuickLaunch || quickOpenPending) return;
    startQuickOpen(async () => {
      const res = await openShiftAction({
        brigadeId: todaySchedule.brigadeId,
        brigadierId: todayPlanInfo.brigadier!.id,
        memberIds: todayPlanInfo.validMembers,
        note: todaySchedule.note,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('Смена открыта по графику');
      setActiveShift(res.shift);
      selectTab('current');
    });
  }

  const todayClosedShifts = useMemo(
    () => history.filter((s) => s.work_date === todayDate),
    [history, todayDate],
  );

  const todayClosedSummary = useMemo(() => {
    if (todayClosedShifts.length === 0) return null;
    let hours = 0;
    const brigadeNames: string[] = [];
    for (const s of todayClosedShifts) {
      hours += s.totalHours;
      if (s.brigade_id !== null) {
        const name = brigadeById.get(s.brigade_id)?.name;
        if (name && !brigadeNames.includes(name)) brigadeNames.push(name);
      }
    }
    const n = todayClosedShifts.length;
    const title =
      n === 1
        ? 'Сегодня проведена смена'
        : 'Сегодня проведено ' +
          n +
          ' ' +
          (n % 10 === 1 && n % 100 !== 11
            ? 'смена'
            : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)
              ? 'смены'
              : 'смен');
    return {
      title,
      hoursLabel: formatHours(hours),
      brigadeNames,
      count: n,
    };
  }, [todayClosedShifts, brigadeById]);

  const activeLive = useMemo(() => {
    if (!activeShift) return null;
    const activeMembers = activeShift.members.filter((m) => m.ended_at === null);
    const onPause = activeMembers.filter((m) => m.activePause !== null);
    const paused = activeMembers.length > 0 && onPause.length === activeMembers.length;
    const startMs = Date.parse(activeShift.started_at);
    const elapsedMin = Number.isFinite(startMs)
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

  const metrics = useMemo(() => {
    const onShift = activeShift
      ? activeShift.members.filter((m) => m.ended_at === null).length
      : 0;
    const onPause = activeShift
      ? activeShift.members.filter((m) => m.ended_at === null && m.activePause !== null)
          .length
      : 0;
    const ym = viewMonth;
    const allShifts = activeShift ? [activeShift, ...history] : history;
    let monthShifts = 0;
    let monthHours = 0;
    for (const s of allShifts) {
      if (s.work_date.startsWith(ym)) {
        monthShifts += 1;
        monthHours += s.totalHours;
      }
    }
    return { onShift, onPause, monthShifts, monthHours };
  }, [activeShift, history, viewMonth]);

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
          onClick={() => selectTab('current')}
        >
          Управлять сменой →
        </button>
      </section>
    );
  }

  function renderCurrentIdle() {
    return (
      <div className={styles.currentIdleStack}>
        {todayClosedSummary && (
          <section className={styles.todaySummaryCard}>
            <div className={styles.todaySummaryMain}>
              <span className={styles.donePill}>
                <span className={styles.doneDot} aria-hidden="true" />
                {todayClosedSummary.title}
              </span>
              <p className={styles.todaySummaryText}>
                Отработано {todayClosedSummary.hoursLabel}
                {todayClosedSummary.brigadeNames.length > 0
                  ? ' · ' + todayClosedSummary.brigadeNames.join(', ')
                  : ''}
              </p>
            </div>
            <button
              type="button"
              className={styles.ghostLinkBtn}
              onClick={() => {
                const first = todayClosedShifts[0];
                if (first) {
                  setTab('history');
                  handleSelectHistoryShift(first.id);
                } else {
                  selectTab('history');
                }
              }}
            >
              Смотреть в истории →
            </button>
          </section>
        )}

        {todayPlanInfo && (
          <section className={styles.todayPlanCard}>
            <div className={styles.todayPlanMain}>
              <span className={styles.idlePill}>
                <span className={styles.idleDot} aria-hidden="true" />
                План на сегодня
              </span>
              <div className={styles.todayPlanMeta}>
                <strong>{todayPlanInfo.brigadeName}</strong>
                <span>· {pluralMasters(todayPlanInfo.validMembers.length)}</span>
                {todayPlanInfo.brigadier ? (
                  <span>
                    · Бриг. {empFullName(todayPlanInfo.brigadier)}
                  </span>
                ) : (
                  <span className={styles.warnInline}>· нет бригадира</span>
                )}
              </div>
              {todayPlanInfo.note && (
                <p className={styles.shiftNoteText}>{todayPlanInfo.note}</p>
              )}
            </div>
            {todayPlanInfo.canQuickLaunch && (
              <button
                type="button"
                className={styles.primaryBtn}
                disabled={quickOpenPending}
                onClick={handleQuickOpenByPlan}
              >
                {quickOpenPending ? 'Открываем…' : 'Открыть смену по графику'}
              </button>
            )}
          </section>
        )}

        {!todayClosedSummary && !todayPlanInfo && (
          <section className={styles.todayEmptyHint}>
            <span className={styles.idlePill}>
              <span className={styles.idleDot} aria-hidden="true" />
              Сегодня смена не открыта
            </span>
            <p className={styles.shiftNoteText}>
              {todaySchedule?.isDayOff
                ? 'По графику сегодня выходной, но смену можно открыть вручную.'
                : 'На сегодня график не задан: выберите бригаду или состав вручную ниже.'}
            </p>
          </section>
        )}

        <OpenShiftPane
          key={todaySchedule?.updatedAt ?? 'no-plan'}
          brigades={initialBrigades}
          employees={initialEmployees}
          todaySchedule={todaySchedule}
          onShiftOpened={(opened) => {
            setActiveShift(opened);
            selectTab('current');
          }}
        />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div className={styles.mBrandRow}>
          <span className={styles.mBrand}>ВиАвто · админка</span>
        </div>

        <div className={styles.pageHeadRow}>
          <div className={styles.pageTitleGroup}>
            <div className={styles.pageTitleIcon} aria-hidden="true">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="9" />
                <polyline points="12 7 12 12 15.5 14" />
              </svg>
            </div>
            <div>
              <h1 className={styles.pageTitle}>Смены</h1>
              <p className={styles.pageMeta}>Календарь, текущая смена и история выходов</p>
            </div>
          </div>
        </div>

        <div className={styles.topTabsRow}>
          <div className={styles.topTabs} role="tablist" aria-label="Разделы смен">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'calendar'}
              className={tab === 'calendar' ? styles.topTabOn : styles.topTab}
              onClick={() => selectTab('calendar')}
            >
              <span>Календарь</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'current'}
              className={tab === 'current' ? styles.topTabOn : styles.topTab}
              onClick={() => selectTab('current')}
            >
              {activeShift && (
                <span
                  className={
                    activeLive?.paused ? styles.tabLiveDotPause : styles.tabLiveDot
                  }
                  aria-hidden="true"
                />
              )}
              <span>Текущая смена</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'history'}
              className={tab === 'history' ? styles.topTabOn : styles.topTab}
              onClick={() => selectTab('history')}
            >
              <span>История</span>
              <span className={styles.topTabCount}>{history.length}</span>
            </button>
          </div>

          <div className={styles.teamSummary} aria-label="Сводка по сменам">
            <div className={styles.summaryCell}>
              <span
                className={styles.summaryDotAccent}
                data-tone="shift"
                data-zero={metrics.onShift === 0 ? 'true' : undefined}
                aria-hidden="true"
              />
              <span className={styles.summaryLabel}>На смене</span>
              <span className={styles.summaryValue}>{metrics.onShift}</span>
            </div>
            <div className={styles.summaryCell}>
              <span
                className={styles.summaryDotAccent}
                data-tone="pause"
                data-zero={metrics.onPause === 0 ? 'true' : undefined}
                aria-hidden="true"
              />
              <span className={styles.summaryLabel}>На паузе</span>
              <span className={styles.summaryValue}>{metrics.onPause}</span>
            </div>
            <div className={styles.summaryCell}>
              <span
                className={styles.summaryDotAccent}
                data-tone="month"
                data-zero={metrics.monthShifts === 0 ? 'true' : undefined}
                aria-hidden="true"
              />
              <span className={styles.summaryLabel}>Смен / мес</span>
              <span className={styles.summaryValue}>{metrics.monthShifts}</span>
            </div>
            <div className={styles.summaryCell}>
              <span
                className={styles.summaryDotAccent}
                data-tone="hours"
                data-zero={metrics.monthHours === 0 ? 'true' : undefined}
                aria-hidden="true"
              />
              <span className={styles.summaryLabel}>Часов / мес</span>
              <span className={styles.summaryValue}>{formatHours(metrics.monthHours)}</span>
            </div>
          </div>
        </div>
      </header>

      <div className={styles.body}>
        {tab === 'history' ? (
          <ShiftHistoryTab
            history={history}
            brigades={initialBrigades}
            employees={initialEmployees}
            selectedShiftId={selectedShiftId}
            mobileDrillId={mobileDrillId}
            onSelectShift={handleSelectHistoryShift}
            onCloseMobileDrill={handleCloseMobileDrill}
          />
        ) : tab === 'current' ? (
          <div className={styles.currentTabStack}>
            {activeShift ? (
              <ActiveShiftBoard
                shift={activeShift}
                brigades={initialBrigades}
                employees={initialEmployees}
                onShiftUpdated={setActiveShift}
                onShiftClosed={(closedShift, nextHistory) => {
                  setActiveShift(null);
                  setHistory(nextHistory ?? [closedShift, ...history]);
                  setSelectedShiftId(closedShift.id);
                  selectTab('current');
                }}
              />
            ) : (
              renderCurrentIdle()
            )}
          </div>
        ) : (
          <div className={styles.calendarTabStack}>
            {activeShift && renderLiveStatusStrip()}
            <ScheduleTab
              initialMonth={initialMonth}
              todayDate={todayDate}
              initialSelectedDay={initialSelectedDay}
              initialEntries={initialScheduleEntries}
              brigades={initialBrigades}
              employees={initialEmployees}
              history={history}
              hasActiveShift={activeShift !== null}
              workingDays={workingDays}
              onMonthDayUrlChange={(m, d) => {
                setViewMonth(m);
                syncUrl('calendar', { month: m, day: d }, 'replace');
              }}
              onTodayScheduleChange={setTodaySchedule}
              onOpenTodayFromPlan={(entry) => {
                setTodaySchedule(entry);
                selectTab('current');
              }}
              onOpenHistoryShift={(shiftId) => {
                setTab('history');
                if (shiftId) {
                  handleSelectHistoryShift(shiftId);
                } else {
                  selectTab('history');
                }
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
