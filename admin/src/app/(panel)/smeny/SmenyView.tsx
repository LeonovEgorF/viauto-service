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
import { ShiftHistoryTab } from './ShiftHistoryTab';
import { AdminIcon } from '@/components/AdminIcons';
import {
  empFullName,
  formatHours,
  pluralMasters,
  shiftDurationHours,
} from './smeny-helpers';
import adminStyles from '@/components/admin.module.css';
import styles from './smeny.module.css';

export type SmenyTab = 'current' | 'history';

interface SmenyViewProps {
  initialActiveShift: ShiftRecord | null;
  initialHistory: ShiftRecord[];
  initialBrigades: BrigadeRecord[];
  initialEmployees: EmployeeRecord[];
  initialMonth: string;
  todayDate: string;
  initialTodaySchedule: ShiftScheduleEntry | null;
  initialTab?: SmenyTab;
  initialShiftId?: number | null;
  workingDays?: number[];
}

function parseTabParam(raw: string | null | undefined): SmenyTab {
  if (raw === 'history') return 'history';
  return 'current';
}

export function SmenyView({
  initialActiveShift,
  initialHistory,
  initialBrigades,
  initialEmployees,
  initialMonth,
  todayDate,
  initialTodaySchedule,
  initialTab = 'current',
  initialShiftId = null,
}: SmenyViewProps) {
  const toast = useToast();
  const [quickOpenPending, startQuickOpen] = useTransition();

  const [activeShift, setActiveShift] = useState<ShiftRecord | null>(initialActiveShift);
  const [history, setHistory] = useState<ShiftRecord[]>(initialHistory);
  const [todaySchedule, setTodaySchedule] = useState<ShiftScheduleEntry | null>(
    initialTodaySchedule,
  );
  const [tab, setTab] = useState<SmenyTab>(initialTab);
  const [selectedShiftId, setSelectedShiftId] = useState<number | null>(
    initialShiftId ?? initialHistory[0]?.id ?? null,
  );
  const [mobileDrillId, setMobileDrillId] = useState<number | null>(initialShiftId);
  // 0 на SSR и первом клиентском кадре — одинаково, без hydration mismatch по длительности
  const [nowMs, setNowMs] = useState(0);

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
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, [activeShift]);

  function buildUrl(
    nextTab: SmenyTab,
    opts?: { shiftId?: number | null },
  ) {
    const params = new URLSearchParams();
    if (nextTab === 'history') {
      params.set('tab', 'history');
      if (opts?.shiftId) params.set('shift', String(opts.shiftId));
    }
    const qs = params.toString();
    return qs ? '/smeny?' + qs : '/smeny';
  }

  function syncUrl(
    nextTab: SmenyTab,
    opts?: { shiftId?: number | null },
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
    if (next === 'current') {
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
      hours += shiftDurationHours(s);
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
    return { paused };
  }, [activeShift]);

  const metrics = useMemo(() => {
    const onShift = activeShift
      ? activeShift.members.filter((m) => m.ended_at === null).length
      : 0;
    const onPause = activeShift
      ? activeShift.members.filter((m) => m.ended_at === null && m.activePause !== null)
          .length
      : 0;
    const ym = initialMonth;
    const allShifts = activeShift ? [activeShift, ...history] : history;
    let monthShifts = 0;
    let monthHours = 0;
    const liveNow = nowMs > 0 ? nowMs : undefined;
    for (const s of allShifts) {
      if (s.work_date.startsWith(ym)) {
        monthShifts += 1;
        monthHours += shiftDurationHours(s, liveNow);
      }
    }
    return { onShift, onPause, monthShifts, monthHours };
  }, [activeShift, history, initialMonth, nowMs]);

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
        <div className={adminStyles.pageHeadRow}>
          <div className={adminStyles.setHeadLeft}>
            <span className={adminStyles.setTitleBadge} aria-hidden="true">
              <AdminIcon name="smeny" size={20} />
            </span>
            <div>
              <span className={adminStyles.pageKicker}>Операции</span>
              <h1 className={adminStyles.pageTitle}>Смены</h1>
              <p className={adminStyles.pageDesc}>Текущая смена и история выходов</p>
            </div>
          </div>
        </div>

        <div className={styles.topStack}>
          <div
            className={[adminStyles.setTabs, adminStyles.setTabsInline, adminStyles.setTabsInStack].join(' ')}
            role="tablist"
            aria-label="Разделы смен"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'current'}
              className={tab === 'current' ? adminStyles.setTabOn : adminStyles.setTab}
              onClick={() => selectTab('current')}
            >
              {activeShift ? (
                <span
                  className={
                    activeLive?.paused ? adminStyles.setTabLivePause : adminStyles.setTabLive
                  }
                  aria-hidden="true"
                />
              ) : (
                <span className={adminStyles.setTabIcon} aria-hidden="true">
                  <AdminIcon name="smeny" size={15} />
                </span>
              )}
              <span className={adminStyles.onlyDesktop}>Текущая смена</span>
              <span className={adminStyles.onlyMobile}>Текущая</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'history'}
              className={tab === 'history' ? adminStyles.setTabOn : adminStyles.setTab}
              onClick={() => selectTab('history')}
            >
              <span className={adminStyles.setTabIcon} aria-hidden="true">
                <AdminIcon name="metriki" size={15} />
              </span>
              <span>История</span>
              <span className={adminStyles.setTabCount}>{history.length}</span>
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
              <div className={styles.summaryText}>
                <span className={styles.summaryLabel}>На смене</span>
                <span className={styles.summaryValue}>{metrics.onShift}</span>
              </div>
            </div>
            <div className={styles.summaryCell}>
              <span
                className={styles.summaryDotAccent}
                data-tone="pause"
                data-zero={metrics.onPause === 0 ? 'true' : undefined}
                aria-hidden="true"
              />
              <div className={styles.summaryText}>
                <span className={styles.summaryLabel}>На паузе</span>
                <span className={styles.summaryValue}>{metrics.onPause}</span>
              </div>
            </div>
            <div className={styles.summaryCell}>
              <span
                className={styles.summaryDotAccent}
                data-tone="month"
                data-zero={metrics.monthShifts === 0 ? 'true' : undefined}
                aria-hidden="true"
              />
              <div className={styles.summaryText}>
                <span className={styles.summaryLabel}>Смен / мес</span>
                <span className={styles.summaryValue}>{metrics.monthShifts}</span>
              </div>
            </div>
            <div className={styles.summaryCell}>
              <span
                className={styles.summaryDotAccent}
                data-tone="hours"
                data-zero={metrics.monthHours === 0 ? 'true' : undefined}
                aria-hidden="true"
              />
              <div className={styles.summaryText}>
                <span className={styles.summaryLabel}>Часов / мес</span>
                <span className={styles.summaryValue}>{formatHours(metrics.monthHours)}</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      <div className={styles.body}>
        {tab === 'history' ? (
          <ShiftHistoryTab
            history={history}
            schedule={[]}
            brigades={initialBrigades}
            employees={initialEmployees}
            initialMonth={initialMonth}
            selectedShiftId={selectedShiftId}
            mobileDrillId={mobileDrillId}
            onSelectShift={handleSelectHistoryShift}
            onCloseMobileDrill={handleCloseMobileDrill}
          />
        ) : (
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
        )}
      </div>
    </div>
  );
}
