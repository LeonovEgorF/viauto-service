'use client';

import Link from 'next/link';
import { useMemo, useRef, useState, useTransition } from 'react';
import { useToast } from '@/components/ToastProvider';
import type { EmployeeRecord } from '@/lib/employees-store';
import type { BrigadeRecord } from '@/lib/brigades-store';
import type { ShiftRecord } from '@/lib/shifts-store';
import type { ShiftScheduleEntry } from '@/lib/shift-schedule-store';
import {
  formatShiftDurationShort,
  formatShiftWindowRange,
  resolvePlannedShiftWindow,
} from '@/lib/shift-hours';
import { openShiftAction } from './actions';
import type { StaffAbsence } from '@/lib/absences';
import { activeAbsenceMapForDate } from '@/lib/absences';
import { AbsenceConflictBanner } from '@/components/AbsenceUi';
import absenceStyles from '@/components/absence-ui.module.css';
import {
  closedAbsenceLabel,
  formatClosedShiftDateTitle,
  formatPrevShiftDay,
  formatUpcomingDayLabel,
  masterMonthStats,
  monthInPrepositional,
  nextThreeDates,
  shortPersonName,
} from '@/lib/smeny-closed';
import {
  empFullName,
  formatHours,
  formatMinskTime,
  pluralMasters,
  pluralShifts,
} from './smeny-helpers';
import { shiftManHours } from '@/lib/shift-history';
import styles from './closed-shift-v5.module.css';

interface OpenShiftPaneProps {
  brigades: BrigadeRecord[];
  employees: EmployeeRecord[];
  todayDate: string;
  todaySchedule?: ShiftScheduleEntry | null;
  todayClosedShifts?: ShiftRecord[];
  workHoursRaw?: string | null;
  onShiftOpened: (shift: ShiftRecord) => void;
  onOpenHistory: (shiftId?: number) => void;
  absences?: StaffAbsence[];
  history?: ShiftRecord[];
  upcomingSchedule?: ShiftScheduleEntry[];
}

type SourceKey = 'plan' | 'manual' | `brigade:${number}`;
type ViewMode = 'schedule' | 'manual';

function empInitials(emp: Pick<EmployeeRecord, 'first_name' | 'last_name'>): string {
  const f = emp.first_name.trim().charAt(0).toUpperCase();
  const l = (emp.last_name ?? '').trim().charAt(0).toUpperCase();
  return f + l || '?';
}

function roleLabel(role: string): string {
  if (!role) return 'Мастер';
  return role.charAt(0).toUpperCase() + role.slice(1);
}

function CalendarIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="4" width="18" height="18" rx="2" stroke="currentColor" strokeWidth="2" />
      <path d="M16 2v4M8 2v4M3 10h18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}


function shiftYmdMinus(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - days, 12));
  return dt.toISOString().slice(0, 10);
}

export function OpenShiftPane({
  brigades,
  employees,
  todayDate,
  todaySchedule = null,
  workHoursRaw = null,
  onShiftOpened,
  onOpenHistory,
  absences = [],
  history = [],
  upcomingSchedule = [],
}: OpenShiftPaneProps) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const absenceToday = useMemo(
    () => activeAbsenceMapForDate(absences, todayDate),
    [absences, todayDate],
  );
  const [launchSource, setLaunchSource] = useState<'plan' | 'custom' | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const submitLockRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const activeEmployees = useMemo(
    () =>
      employees
        .filter((e) => !e.is_disabled)
        .sort((a, b) => empFullName(a).localeCompare(empFullName(b), 'ru')),
    [employees],
  );

  const empById = useMemo(
    () => new Map(activeEmployees.map((e) => [e.id, e])),
    [activeEmployees],
  );

  const allEmpById = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);

  const brigadeById = useMemo(() => new Map(brigades.map((b) => [b.id, b])), [brigades]);

  const todayPlanInfo = useMemo(() => {
    if (!todaySchedule || todaySchedule.isDayOff || todaySchedule.memberIds.length === 0) {
      return null;
    }
    const validMembers = todaySchedule.memberIds.filter((id) => empById.has(id));
    if (validMembers.length === 0) return null;
    const brigadier =
      todaySchedule.brigadierId !== null && validMembers.includes(todaySchedule.brigadierId)
        ? empById.get(todaySchedule.brigadierId) ?? null
        : null;
    const brigade =
      todaySchedule.brigadeId !== null ? brigadeById.get(todaySchedule.brigadeId) ?? null : null;
    const memberEmps = validMembers
      .map((id) => empById.get(id))
      .filter((e): e is EmployeeRecord => Boolean(e))
      .sort((a, b) => {
        if (a.id === brigadier?.id) return -1;
        if (b.id === brigadier?.id) return 1;
        return empFullName(a).localeCompare(empFullName(b), 'ru');
      });
    return {
      brigadeId: todaySchedule.brigadeId,
      brigadeName: brigade?.name ?? 'Свободный состав',
      validMembers,
      memberEmps,
      brigadier,
      canQuickLaunch: validMembers.length > 0 && brigadier !== null,
      note: todaySchedule.note,
    };
  }, [todaySchedule, empById, brigadeById]);

  const hasValidPlan = Boolean(todayPlanInfo?.canQuickLaunch);

  const brigadeCards = useMemo(() => {
    return brigades
      .filter((b) => b.is_active)
      .map((b) => {
        const validMembers = b.member_ids.filter((id) => empById.has(id));
        const brigadier =
          b.brigadier_id !== null && validMembers.includes(b.brigadier_id)
            ? empById.get(b.brigadier_id) ?? null
            : null;
        const memberEmps = validMembers
          .map((id) => empById.get(id))
          .filter((e): e is EmployeeRecord => Boolean(e))
          .sort((a, bEmp) => {
            if (a.id === brigadier?.id) return -1;
            if (bEmp.id === brigadier?.id) return 1;
            return empFullName(a).localeCompare(empFullName(bEmp), 'ru');
          });
        return {
          brigade: b,
          validMembers,
          memberEmps,
          brigadier,
          isReady: validMembers.length > 0 && brigadier !== null,
        };
      })
      .filter((item) => {
        if (
          todayPlanInfo &&
          todayPlanInfo.brigadeId === item.brigade.id &&
          todayPlanInfo.brigadier?.id === item.brigadier?.id &&
          todayPlanInfo.validMembers.length === item.validMembers.length &&
          todayPlanInfo.validMembers.every((id) => item.validMembers.includes(id))
        ) {
          return false;
        }
        return true;
      });
  }, [brigades, empById, todayPlanInfo]);

  const initialSelection = useMemo(() => {
    if (todayPlanInfo?.canQuickLaunch) {
      return {
        source: 'plan' as SourceKey,
        brigadeId: todayPlanInfo.brigadeId,
        memberIds: todayPlanInfo.validMembers,
        brigadierId: todayPlanInfo.brigadier!.id,
      };
    }
    return {
      source: 'manual' as SourceKey,
      brigadeId: null as number | null,
      memberIds: [] as number[],
      brigadierId: null as number | null,
    };
  }, [todayPlanInfo]);

  const [viewMode, setViewMode] = useState<ViewMode>('schedule');
  const [sourceKey, setSourceKey] = useState<SourceKey>(() => initialSelection.source);
  const [selectedBrigadeId, setSelectedBrigadeId] = useState<number | null>(
    () => initialSelection.brigadeId,
  );
  const [memberIds, setMemberIds] = useState<number[]>(() => initialSelection.memberIds);
  const [brigadierId, setBrigadierId] = useState<number | null>(
    () => initialSelection.brigadierId,
  );
  const [planAdjusted, setPlanAdjusted] = useState(false);

  const selectedSet = useMemo(() => new Set(memberIds), [memberIds]);

  const conflictItemsFor = (ids: number[]) =>
    ids
      .map((id) => {
        const emp = empById.get(id) ?? allEmpById.get(id);
        const absence = absenceToday.get(id);
        return emp && absence ? { id, name: empFullName(emp), absence } : null;
      })
      .filter((x): x is { id: number; name: string; absence: StaffAbsence } => x !== null);

  const brigadierEmp = brigadierId !== null ? empById.get(brigadierId) ?? null : null;

  const monthStats = useMemo(
    () => masterMonthStats(history, todayDate.slice(0, 7)),
    [history, todayDate],
  );
  const monthLabel = monthInPrepositional(todayDate);

  const scheduleMembers = useMemo(() => {
    const ids = planAdjusted ? memberIds : todayPlanInfo?.validMembers ?? [];
    const brigId = planAdjusted ? brigadierId : todayPlanInfo?.brigadier?.id ?? brigadierId;
    return ids
      .map((id) => empById.get(id) ?? allEmpById.get(id))
      .filter((e): e is EmployeeRecord => Boolean(e))
      .sort((a, b) => {
        if (a.id === brigId) return -1;
        if (b.id === brigId) return 1;
        return empFullName(a).localeCompare(empFullName(b), 'ru');
      });
  }, [planAdjusted, memberIds, todayPlanInfo, brigadierId, empById, allEmpById]);

  const scheduleBrigadierId = planAdjusted
    ? brigadierId
    : todayPlanInfo?.brigadier?.id ?? brigadierId;

  const selectedEmployees = useMemo(() => {
    const list = memberIds
      .map((id) => empById.get(id))
      .filter((e): e is EmployeeRecord => Boolean(e));
    return list.sort((a, b) => {
      if (a.id === brigadierId) return -1;
      if (b.id === brigadierId) return 1;
      return empFullName(a).localeCompare(empFullName(b), 'ru');
    });
  }, [memberIds, empById, brigadierId]);

  const rosterEmployees = useMemo(() => {
    const selected: EmployeeRecord[] = [];
    const rest: EmployeeRecord[] = [];
    const absent: EmployeeRecord[] = [];
    for (const emp of activeEmployees) {
      const isAbsent = absenceToday.has(emp.id);
      const isSelected = selectedSet.has(emp.id);
      if (isAbsent && !isSelected) absent.push(emp);
      else if (isSelected) selected.push(emp);
      else rest.push(emp);
    }
    selected.sort((a, b) => {
      if (a.id === brigadierId) return -1;
      if (b.id === brigadierId) return 1;
      return empFullName(a).localeCompare(empFullName(b), 'ru');
    });
    return [...selected, ...rest, ...absent];
  }, [activeEmployees, absenceToday, selectedSet, brigadierId]);

  function enterManualMode() {
    setError(null);
    setViewMode('manual');
    if (hasValidPlan && sourceKey === 'plan' && !planAdjusted && todayPlanInfo) {
      setMemberIds(todayPlanInfo.validMembers);
      setBrigadierId(todayPlanInfo.brigadier?.id ?? null);
      setSelectedBrigadeId(todayPlanInfo.brigadeId);
    }
  }

  function returnToPlanMode() {
    setError(null);
    setViewMode('schedule');
  }

  function selectPlanCard() {
    if (!todayPlanInfo) return;
    setError(null);
    setSourceKey('plan');
    setSelectedBrigadeId(todayPlanInfo.brigadeId);
    setMemberIds(todayPlanInfo.validMembers);
    setBrigadierId(todayPlanInfo.brigadier?.id ?? null);
    setPlanAdjusted(false);
  }

  function selectBrigadeCard(item: {
    brigade: BrigadeRecord;
    validMembers: number[];
    brigadier: EmployeeRecord | null;
  }) {
    setError(null);
    setSourceKey(`brigade:${item.brigade.id}`);
    setSelectedBrigadeId(item.brigade.id);
    setMemberIds(item.validMembers);
    setBrigadierId(item.brigadier?.id ?? null);
  }

  function clearSelection() {
    setError(null);
    setSourceKey('manual');
    setSelectedBrigadeId(null);
    setMemberIds([]);
    setBrigadierId(null);
  }

  function removeAbsentFromOpen(empId: number) {
    setError(null);
    const base =
      memberIds.length > 0 ? memberIds : todayPlanInfo?.validMembers ?? [];
    const next = base.filter((id) => id !== empId);
    const currentBrig =
      brigadierId ?? (planAdjusted ? null : todayPlanInfo?.brigadier?.id ?? null);
    setMemberIds(next);
    if (currentBrig === empId) {
      const replacement = next.find((id) => !absenceToday.has(id)) ?? null;
      setBrigadierId(replacement);
    } else if (brigadierId === null && currentBrig !== null) {
      setBrigadierId(currentBrig);
    }
    setSourceKey('manual');
    setPlanAdjusted(true);
  }

  function toggleMember(empId: number) {
    setError(null);
    if (!selectedSet.has(empId) && absenceToday.has(empId)) return;
    if (selectedSet.has(empId)) {
      setMemberIds((prev) => prev.filter((id) => id !== empId));
      if (brigadierId === empId) setBrigadierId(null);
    } else {
      setMemberIds((prev) => (prev.includes(empId) ? prev : [...prev, empId]));
    }
    if (sourceKey === 'plan') setSourceKey('manual');
  }

  function pickBrigadier(empId: number) {
    setError(null);
    if (!selectedSet.has(empId)) return;
    if (absenceToday.has(empId)) return;
    setBrigadierId((prev) => (prev === empId ? null : empId));
  }

  const canOpen =
    memberIds.length > 0 && brigadierId !== null && selectedSet.has(brigadierId);

  const manualConflicts = conflictItemsFor(memberIds);
  const scheduleIds = planAdjusted ? memberIds : todayPlanInfo?.validMembers ?? [];
  const scheduleConflicts = conflictItemsFor(scheduleIds);

  const scheduleTeamLabel = todayPlanInfo?.brigadeName ?? 'Сегодня по графику смены нет';

  function handleLaunchPlan() {
    if (!todayPlanInfo?.canQuickLaunch || pending || submitLockRef.current) return;
    if (todayPlanInfo.validMembers.some((id) => absenceToday.has(id))) {
      const msg = 'В составе по графику есть отсутствующий сотрудник. Уберите его перед запуском.';
      setError(msg);
      toast.error(msg);
      return;
    }
    submitLockRef.current = true;
    setError(null);
    setLaunchSource('plan');
    startTransition(async () => {
      try {
        const res = await openShiftAction({
          brigadeId: todayPlanInfo.brigadeId,
          brigadierId: todayPlanInfo.brigadier!.id,
          memberIds: todayPlanInfo.validMembers,
          note: todayPlanInfo.note ?? null,
        });
        if (!res.ok) {
          setError(res.error);
          toast.error(res.error);
          return;
        }
        toast.success('Смена открыта по графику');
        onShiftOpened(res.shift);
      } catch {
        const msg = 'Не удалось открыть смену. Проверьте соединение и попробуйте ещё раз.';
        setError(msg);
        toast.error(msg);
      } finally {
        submitLockRef.current = false;
        setLaunchSource(null);
      }
    });
  }

  function handleOpenShift() {
    if (!canOpen || pending || submitLockRef.current) return;
    if (memberIds.some((id) => absenceToday.has(id))) {
      const msg = 'В составе есть отсутствующий сотрудник. Уберите его перед запуском.';
      setError(msg);
      toast.error(msg);
      return;
    }
    submitLockRef.current = true;
    setError(null);
    setLaunchSource('custom');
    startTransition(async () => {
      try {
        const res = await openShiftAction({
          brigadeId: selectedBrigadeId,
          brigadierId,
          memberIds,
          note: sourceKey === 'plan' || planAdjusted ? todayPlanInfo?.note ?? null : null,
        });
        if (!res.ok) {
          setError(res.error);
          toast.error(res.error);
          return;
        }
        toast.success(sourceKey === 'plan' ? 'Смена открыта по графику' : 'Смена открыта');
        onShiftOpened(res.shift);
      } catch {
        const msg = 'Не удалось открыть смену. Проверьте соединение и попробуйте ещё раз.';
        setError(msg);
        toast.error(msg);
      } finally {
        submitLockRef.current = false;
        setLaunchSource(null);
      }
    });
  }

  const todayPlanWindow = useMemo(() => {
    if (todaySchedule?.isDayOff) return null;
    return resolvePlannedShiftWindow({
      dateYmd: todayDate,
      workHoursRaw,
      plannedStartTime: todaySchedule?.plannedStartTime,
      plannedEndTime: todaySchedule?.plannedEndTime,
    });
  }, [todayDate, workHoursRaw, todaySchedule]);

  const windowRange = todayPlanWindow ? formatShiftWindowRange(todayPlanWindow) : null;
  const windowDuration = todayPlanWindow
    ? formatShiftDurationShort(todayPlanWindow.durationMinutes)
    : null;

  const recentShifts = history.slice(0, 3);
  const activityDays = (() => {
    const byDate = new Map<string, { hours: number; count: number }>();
    for (const shift of history) {
      const cur = byDate.get(shift.work_date) ?? { hours: 0, count: 0 };
      cur.hours += shiftManHours(shift);
      cur.count += 1;
      byDate.set(shift.work_date, cur);
    }
    const days: { date: string; hours: number; count: number; isToday: boolean }[] = [];
    for (let i = 13; i >= 0; i -= 1) {
      const date = shiftYmdMinus(todayDate, i);
      const cur = byDate.get(date);
      days.push({
        date,
        hours: Math.round((cur?.hours ?? 0) * 10) / 10,
        count: cur?.count ?? 0,
        isToday: date === todayDate,
      });
    }
    return days;
  })();
  const activityShiftCount = activityDays.reduce((sum, day) => sum + day.count, 0);
  const activityHours =
    Math.round(activityDays.reduce((sum, day) => sum + day.hours, 0) * 10) / 10;
  const activityMax = Math.max(1, ...activityDays.map((day) => day.hours));

  const previousShift = history[0] ?? null;

  const absentTodayRows = useMemo(() => {
    const rows: { id: number; name: string; label: string }[] = [];
    for (const emp of activeEmployees) {
      const absence = absenceToday.get(emp.id);
      if (!absence) continue;
      rows.push({
        id: emp.id,
        name: empFullName(emp),
        label: closedAbsenceLabel(absence),
      });
    }
    return rows;
  }, [activeEmployees, absenceToday]);

  const upcomingDays = useMemo(() => {
    const dates = nextThreeDates(todayDate);
    const byDate = new Map(upcomingSchedule.map((entry) => [entry.workDate, entry]));
    return dates.map((date) => {
      const entry = byDate.get(date) ?? null;
      const memberIdsForDay =
        entry && !entry.isDayOff ? entry.memberIds.filter((id) => allEmpById.has(id)) : [];
      const assigned = memberIdsForDay.length > 0;
      const brigade =
        entry?.brigadeId !== null && entry?.brigadeId !== undefined
          ? brigadeById.get(entry.brigadeId) ?? null
          : null;
      const names = memberIdsForDay
        .map((id) => allEmpById.get(id))
        .filter((e): e is EmployeeRecord => Boolean(e))
        .sort((a, b) => {
          if (entry?.brigadierId === a.id) return -1;
          if (entry?.brigadierId === b.id) return 1;
          return empFullName(a).localeCompare(empFullName(b), 'ru');
        })
        .map((emp) => shortPersonName(emp.first_name, emp.last_name));
      return {
        date,
        label: formatUpcomingDayLabel(date),
        assigned,
        names: names.join(', '),
        brigadeName: brigade?.name ?? 'Свободный состав',
      };
    });
  }, [todayDate, upcomingSchedule, allEmpById, brigadeById]);

  const scheduleLaunchDisabled =
    pending ||
    scheduleMembers.length === 0 ||
    scheduleBrigadierId === null ||
    !scheduleMembers.some((emp) => emp.id === scheduleBrigadierId) ||
    scheduleConflicts.length > 0;

  const manualLaunchDisabled =
    pending || !canOpen || manualConflicts.length > 0 || memberIds.length === 0;

  function manualHint(): string | null {
    if (memberIds.length === 0) return 'Выберите хотя бы одного мастера';
    if (manualConflicts.length > 0) return 'Уберите отсутствующего сотрудника из состава';
    if (brigadierId === null || !selectedSet.has(brigadierId)) return 'Назначьте бригадира';
    return null;
  }

  function scheduleHint(): string | null {
    if (scheduleConflicts.length > 0) return 'Уберите отсутствующего сотрудника из состава';
    if (scheduleMembers.length === 0) return 'Выберите хотя бы одного мастера';
    if (
      scheduleBrigadierId === null ||
      !scheduleMembers.some((emp) => emp.id === scheduleBrigadierId)
    ) {
      return 'Назначьте бригадира';
    }
    return null;
  }

  function launchSchedule() {
    if (scheduleLaunchDisabled) return;
    if (!planAdjusted && todayPlanInfo?.canQuickLaunch) {
      handleLaunchPlan();
      return;
    }
    handleOpenShift();
  }

  const scheduleBrigadier =
    scheduleBrigadierId !== null
      ? empById.get(scheduleBrigadierId) ?? allEmpById.get(scheduleBrigadierId) ?? null
      : null;

  const planPresetActive =
    Boolean(todayPlanInfo) &&
    sourceKey === 'plan' &&
    todayPlanInfo!.validMembers.length === memberIds.length &&
    todayPlanInfo!.validMembers.every((id) => selectedSet.has(id));

  function renderMasterStats(empId: number) {
    const stat = monthStats.get(empId) ?? { shifts: 0, hours: 0 };
    return (
      <div className={styles.masterStats}>
        <div className={styles.masterStatVal}>
          {pluralShifts(stat.shifts)} · {formatHours(stat.hours)}
        </div>
        <div className={styles.masterStatSub}>{monthLabel}</div>
      </div>
    );
  }

  function renderConflictRows(ids: number[]) {
    const conflicts = conflictItemsFor(ids);
    if (conflicts.length === 0) return null;
    return (
      <div className={styles.conflictBlock}>
        <AbsenceConflictBanner items={conflicts} place="smeny" />
      </div>
    );
  }

  const scheduleBlockReason = scheduleHint();
  const manualBlockReason = manualHint();
  const manualTeamLabel =
    selectedBrigadeId !== null
      ? brigadeById.get(selectedBrigadeId)?.name ?? 'Свободный состав'
      : sourceKey === 'plan'
        ? todayPlanInfo?.brigadeName ?? 'Свободный состав'
        : 'Свободный состав';

  const manualLaunchStatus = (
    <div className={styles.launchStatus}>
      <div className={styles.launchLeft}>
        <span className={styles.avatarStack} aria-hidden="true">
          {selectedEmployees.slice(0, 4).map((emp) => (
            <span key={emp.id}>{empInitials(emp)}</span>
          ))}
        </span>
        <div className={styles.launchTitle}>
          <span
            className={manualBlockReason ? styles.warnDot : styles.okDot}
            aria-hidden="true"
          />
          <span>
            {manualBlockReason ? '' : 'Готово к запуску: '}
            {manualTeamLabel}
            {brigadierEmp ? ' · Бригадир ' + empFullName(brigadierEmp) : ''}
          </span>
        </div>
      </div>
      {manualBlockReason ? (
        <div className={styles.launchBlockReason}>{manualBlockReason}</div>
      ) : (
        <div className={styles.launchMeta}>
          {windowRange ? windowRange + ' · ' : ''}
          {pluralMasters(memberIds.length)}
        </div>
      )}
    </div>
  );

  const launchCaption = (
    <p className={styles.launchHint}>
      Отсчёт времени начнётся сразу. Состав можно изменить в любой момент после открытия.
    </p>
  );

  return (
    <div ref={rootRef} className={styles.layout}>
      <section className={styles.hero} aria-label="Закрытая текущая смена">
        <div className={styles.heroTop}>
          <div className={styles.dateBlock}>
            <span className={styles.datePill}>
              <CalendarIcon />
              {formatClosedShiftDateTitle(todayDate)}
            </span>
            <span className={styles.statusChip}>
              <span className={styles.statusDot} aria-hidden="true" />
              Смена закрыта
            </span>
          </div>
          <div className={styles.modeSegment} role="tablist" aria-label="Режим открытия смены">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'schedule'}
              className={viewMode === 'schedule' ? styles.modeBtnOn : styles.modeBtn}
              onClick={returnToPlanMode}
            >
              По графику
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'manual'}
              className={viewMode === 'manual' ? styles.modeBtnOn : styles.modeBtn}
              onClick={enterManualMode}
            >
              Собрать вручную
            </button>
          </div>
        </div>

        {viewMode === 'schedule' ? (
          <div className={styles.modeBody}>
            {todayPlanInfo ? (
              <>
                <div className={styles.schedHeader}>
                  <div>
                    <h2 className={styles.schedTitle}>{scheduleTeamLabel}</h2>
                    <div className={styles.schedMeta}>
                      {windowRange ? <span className={styles.schedTime}>{windowRange}</span> : null}
                      {windowDuration ? (
                        <>
                          <span>·</span>
                          <span>{windowDuration}</span>
                        </>
                      ) : null}
                      <span>·</span>
                      <span>{pluralMasters(scheduleMembers.length)}</span>
                    </div>
                  </div>
                  <Link href={'/grafik?day=' + todayDate} className={styles.calmBtn}>
                    Изменить в графике →
                  </Link>
                </div>

                {renderConflictRows(scheduleIds)}

                <div className={styles.rosterLabel}>Состав на сегодня</div>
                <div className={styles.schedMasters}>
                  {scheduleMembers.map((emp) => {
                    const isBrig = emp.id === scheduleBrigadierId;
                    const absence = absenceToday.get(emp.id) ?? null;
                    const phone = emp.phone?.trim();
                    return (
                      <div
                        key={emp.id}
                        className={[
                          isBrig ? styles.schedRowBrig : styles.schedRow,
                          absence ? styles.conflictRow : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        <span className={isBrig ? styles.avatarBrig : styles.avatar}>
                          {empInitials(emp)}
                        </span>
                        <div className={styles.masterInfo}>
                          <div className={styles.nameRow}>
                            <span className={styles.masterName}>{empFullName(emp)}</span>
                            {isBrig ? <span className={styles.brigBadge}>★ Бригадир</span> : null}
                          </div>
                          <div className={styles.masterRole}>
                            {roleLabel(emp.role)}
                            {phone ? <span className={styles.masterPhone}> · {phone}</span> : null}
                          </div>
                        </div>
                        {absence ? (
                          <button
                            type="button"
                            className={absenceStyles.removeBtn}
                            onClick={() => removeAbsentFromOpen(emp.id)}
                          >
                            Убрать из смены
                          </button>
                        ) : (
                          renderMasterStats(emp.id)
                        )}
                      </div>
                    );
                  })}
                </div>

                {todayPlanInfo.note ? (
                  <div className={styles.dayNote}>
                    <span className={styles.dayNoteDot} aria-hidden="true" />
                    <div>
                      <b>Заметка на день:</b> {todayPlanInfo.note}
                    </div>
                  </div>
                ) : null}

                {error ? (
                  <div className={styles.errorBar} role="alert">
                    {error}
                  </div>
                ) : null}

                <div className={styles.launchZone}>
                  <div className={styles.launchStatus}>
                    <div className={styles.launchLeft}>
                      <span className={styles.avatarStack} aria-hidden="true">
                        {scheduleMembers.slice(0, 4).map((emp) => (
                          <span key={emp.id}>{empInitials(emp)}</span>
                        ))}
                      </span>
                      <div className={styles.launchTitle}>
                        <span
                          className={scheduleBlockReason ? styles.warnDot : styles.okDot}
                          aria-hidden="true"
                        />
                        <span>
                          {scheduleBlockReason ? '' : 'Готово к запуску: '}
                          {scheduleTeamLabel}
                          {scheduleBrigadier
                            ? ' · Бригадир ' + empFullName(scheduleBrigadier)
                            : ''}
                        </span>
                      </div>
                    </div>
                    {scheduleBlockReason ? (
                      <div className={styles.launchBlockReason}>{scheduleBlockReason}</div>
                    ) : (
                      <div className={styles.launchMeta}>
                        {windowRange ? windowRange + ' · ' : ''}
                        {pluralMasters(scheduleMembers.length)}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className={[styles.primaryBtn, styles.launchBtn].join(' ')}
                    disabled={scheduleLaunchDisabled}
                    onClick={launchSchedule}
                  >
                    {pending && (launchSource === 'plan' || launchSource === 'custom')
                      ? 'Открываем…'
                      : '▶ Открыть смену'}
                  </button>
                  {launchCaption}
                </div>
              </>
            ) : (
              <div className={styles.emptyPlan}>
                <h2 className={styles.schedTitle}>
                  {todaySchedule?.isDayOff
                    ? 'Сегодня по графику выходной'
                    : 'Сегодня по графику смены нет'}
                </h2>
                <p className={styles.emptyText}>
                  Можно собрать состав вручную или назначить смену в графике.
                </p>
                <div className={styles.emptyActions}>
                  <button type="button" className={styles.primaryBtn} onClick={enterManualMode}>
                    Собрать вручную
                  </button>
                  <Link href={'/grafik?day=' + todayDate} className={styles.calmBtn}>
                    Назначить в графике →
                  </Link>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className={styles.modeBody}>
            <div className={styles.sectionBar}>
              <span className={styles.sectionLabel}>1. Быстрый выбор бригады</span>
              <button type="button" className={styles.resetBtn} onClick={clearSelection}>
                ↺ Сбросить состав
              </button>
            </div>

            <div className={styles.brigadeGrid}>
              {todayPlanInfo ? (
                <button
                  type="button"
                  className={planPresetActive ? styles.brigadeCardOn : styles.brigadeCard}
                  aria-pressed={planPresetActive}
                  onClick={selectPlanCard}
                >
                  <span className={styles.bcTop}>
                    <span className={styles.bcName}>{todayPlanInfo.brigadeName}</span>
                    <span className={styles.bcCount}>{todayPlanInfo.validMembers.length} чел.</span>
                  </span>
                  <span className={styles.bcSub}>
                    <span>
                      {todayPlanInfo.brigadier
                        ? '★ ' + empFullName(todayPlanInfo.brigadier)
                        : 'Бригадир не назначен'}
                    </span>
                    <span className={styles.bcTag}>по графику</span>
                  </span>
                </button>
              ) : null}
              {brigadeCards.map((item) => {
                const key: SourceKey = `brigade:${item.brigade.id}`;
                const active = sourceKey === key;
                return (
                  <button
                    key={item.brigade.id}
                    type="button"
                    className={active ? styles.brigadeCardOn : styles.brigadeCard}
                    aria-pressed={active}
                    onClick={() => selectBrigadeCard(item)}
                  >
                    <span className={styles.bcTop}>
                      <span className={styles.bcName}>{item.brigade.name}</span>
                      <span className={styles.bcCount}>{item.validMembers.length} чел.</span>
                    </span>
                    <span className={styles.bcSub}>
                      <span>
                        {item.brigadier ? '★ ' + empFullName(item.brigadier) : 'Бригадир не назначен'}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className={styles.sectionBar}>
              <span className={styles.sectionLabel}>
                2. Состав смены · выбрано {memberIds.length}
              </span>
              <span className={styles.manualHint}>Включайте мастеров переключателем</span>
            </div>

            {renderConflictRows(memberIds)}

            <div className={styles.rosterGrid}>
              {rosterEmployees.map((emp) => {
                const selected = selectedSet.has(emp.id);
                const absence = absenceToday.get(emp.id) ?? null;
                const absentOnly = Boolean(absence) && !selected;
                const conflict = Boolean(absence) && selected;
                const isBrig = selected && emp.id === brigadierId;
                const stat = monthStats.get(emp.id) ?? { shifts: 0, hours: 0 };
                return (
                  <div
                    key={emp.id}
                    className={[
                      styles.pickerRow,
                      selected ? styles.pickerSelected : '',
                      isBrig ? styles.pickerBrig : '',
                      absentOnly ? styles.pickerAbsent : '',
                      conflict ? styles.conflictRow : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <span className={isBrig ? styles.pickerAvatarBrig : styles.pickerAvatar}>
                      {empInitials(emp)}
                    </span>
                    <div className={styles.pickerInfo}>
                      <div className={styles.pickerName}>{empFullName(emp)}</div>
                      <div className={styles.pickerSub}>
                        {absentOnly
                          ? 'Недоступен'
                          : roleLabel(emp.role) + ' · ' + formatHours(stat.hours)}
                      </div>
                    </div>
                    <div className={styles.pickerActions}>
                      {absentOnly && absence ? (
                        <span className={styles.absentPill}>{closedAbsenceLabel(absence)}</span>
                      ) : (
                        <>
                          {conflict && absence ? (
                            <span className={styles.absentPill}>{closedAbsenceLabel(absence)}</span>
                          ) : null}
                          {selected ? (
                            <button
                              type="button"
                              className={isBrig ? styles.brigToggleOn : styles.brigToggle}
                              aria-pressed={isBrig}
                              onClick={() => pickBrigadier(emp.id)}
                            >
                              {isBrig ? '★ Бригадир' : 'Бригадир'}
                            </button>
                          ) : null}
                          {conflict ? (
                            <button
                              type="button"
                              className={absenceStyles.removeBtn}
                              onClick={() => removeAbsentFromOpen(emp.id)}
                            >
                              Убрать из смены
                            </button>
                          ) : (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={selected}
                              aria-label={
                                (selected ? 'Убрать из смены: ' : 'Добавить в смену: ') +
                                empFullName(emp)
                              }
                              className={selected ? styles.switchOn : styles.switch}
                              onClick={() => toggleMember(emp.id)}
                            >
                              <span className={styles.switchThumb} aria-hidden="true" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {error ? (
              <div className={styles.errorBar} role="alert">
                {error}
              </div>
            ) : null}

            <div className={[styles.launchZone, styles.manualLaunchBar].join(' ')}>
              {manualLaunchStatus}
              <button
                type="button"
                className={[styles.primaryBtn, styles.launchBtn].join(' ')}
                disabled={manualLaunchDisabled}
                onClick={handleOpenShift}
              >
                {pending && launchSource === 'custom' ? 'Открываем…' : '▶ Открыть смену'}
              </button>
              {launchCaption}
            </div>

            <div className={styles.stickyFoot}>
              <div className={styles.stickyFootStatus}>
                <span className={styles.stickyFootStatusText}>
                  <span
                    className={manualBlockReason ? styles.warnDot : styles.okDot}
                    aria-hidden="true"
                  />
                  <span>
                    {manualBlockReason ? manualBlockReason : manualTeamLabel}
                  </span>
                </span>
                {!manualBlockReason ? (
                  <span className={styles.stickyFootStatusMeta}>
                    {pluralMasters(memberIds.length)}
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                className={[styles.primaryBtn, styles.launchBtn].join(' ')}
                disabled={manualLaunchDisabled}
                onClick={handleOpenShift}
              >
                {pending && launchSource === 'custom' ? 'Открываем…' : '▶ Открыть смену'}
              </button>
            </div>
          </div>
        )}
      </section>

      <aside className={styles.side} aria-label="Контекст смены">
        <section className={styles.widget}>
          <div className={styles.widgetHead}>
            <h2 className={styles.widgetTitle}>Прошлая смена</h2>
            <button
              type="button"
              className={styles.widgetBtn}
              onClick={() => onOpenHistory(previousShift?.id)}
            >
              Открыть →
            </button>
          </div>
          {previousShift ? (
            <>
              <div className={styles.prevMeta}>
                {formatPrevShiftDay(previousShift.work_date)}
                {' · '}
                {previousShift.brigade_id !== null
                  ? brigadeById.get(previousShift.brigade_id)?.name ?? 'Свободный состав'
                  : 'Свободный состав'}
                {' · '}
                {formatMinskTime(previousShift.started_at)}–{formatMinskTime(previousShift.closed_at)}
              </div>
              {previousShift.note ? (
                <div className={styles.prevQuote}>«{previousShift.note}»</div>
              ) : (
                <p className={styles.quiet}>Заметок от прошлой смены нет</p>
              )}
              <div className={styles.prevBy}>
                Передал {empFullName(allEmpById.get(previousShift.brigadier_id))}
              </div>
            </>
          ) : (
            <p className={styles.quiet}>Закрытых смен пока нет</p>
          )}
        </section>

        <section className={styles.widget}>
          <div className={styles.widgetHead}>
            <h2 className={styles.widgetTitle}>Отсутствуют сегодня</h2>
            <Link href="/brigady?tab=absences" className={styles.widgetBtn}>
              + Отсутствие
            </Link>
          </div>
          {absentTodayRows.length > 0 ? (
            <div className={styles.absList}>
              {absentTodayRows.map((row) => (
                <div key={row.id} className={styles.absRow}>
                  <span className={styles.absName}>{row.name}</span>
                  <span className={styles.absPill}>{row.label}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className={styles.quiet}>Все мастера в строю</p>
          )}
        </section>

        <section className={styles.widget}>
          <div className={styles.widgetHead}>
            <h2 className={styles.widgetTitle}>Ближайшие 3 дня</h2>
            <Link href="/grafik" className={styles.widgetBtn}>
              Весь график →
            </Link>
          </div>
          <div className={styles.planList}>
            {upcomingDays.map((day) =>
              day.assigned ? (
                <div key={day.date} className={styles.planRow}>
                  <div>
                    <div className={styles.planDay}>{day.label}</div>
                    <div className={styles.planSub}>{day.names}</div>
                  </div>
                  <span className={styles.planVal}>{day.brigadeName}</span>
                </div>
              ) : (
                <div key={day.date} className={styles.planRowEmpty}>
                  <div>
                    <div className={styles.planDay}>{day.label}</div>
                    <div className={styles.planSub}>Смена не назначена</div>
                  </div>
                  <Link href={'/grafik?day=' + day.date} className={styles.widgetBtnWarn}>
                    Назначить
                  </Link>
                </div>
              ),
            )}
          </div>
        </section>
      </aside>

      <section className={styles.bottomWide} aria-label="Активность и последние смены">
        <div className={styles.activityPane}>
          <div className={styles.bottomHead}>
            <h2 className={styles.widgetTitle}>Активность за 14 дней</h2>
            <span className={styles.bottomSummary}>
              {pluralShifts(activityShiftCount)} · {formatHours(activityHours)}
            </span>
          </div>
          <div className={styles.bars}>
            {activityDays.map((day) => (
              <div
                key={day.date}
                className={styles.barCol}
                title={
                  formatPrevShiftDay(day.date) +
                  ' · ' +
                  formatHours(day.hours) +
                  ' · ' +
                  pluralShifts(day.count)
                }
              >
                <div className={styles.barTrack}>
                  {day.count > 0 ? (
                    <span
                      className={styles.barFill}
                      style={{ height: Math.max(10, Math.round((day.hours / activityMax) * 100)) + '%' }}
                    />
                  ) : (
                    <span className={styles.barEmpty} />
                  )}
                </div>
                <span className={day.isToday ? [styles.barDay, styles.barDayToday].join(' ') : styles.barDay}>
                  {Number(day.date.slice(8, 10))}
                </span>
                <span
                  className={day.isToday ? [styles.barDot, styles.barDotToday].join(' ') : styles.barDot}
                  aria-hidden="true"
                />
              </div>
            ))}
          </div>
        </div>

        <div className={styles.recentPane}>
          <div className={styles.bottomHead}>
            <h2 className={styles.widgetTitle}>Последние смены</h2>
            <button type="button" className={styles.widgetBtn} onClick={() => onOpenHistory()}>
              Вся история →
            </button>
          </div>
          {recentShifts.length > 0 ? (
            <div className={styles.recentList}>
              {recentShifts.map((shift) => {
                const brigadeName =
                  shift.brigade_id !== null
                    ? brigadeById.get(shift.brigade_id)?.name ?? 'Свободный состав'
                    : 'Свободный состав';
                const brigadier = allEmpById.get(shift.brigadier_id);
                const sub = [
                  brigadier ? 'Бригадир ' + empFullName(brigadier) : null,
                  shift.members.length + ' чел.',
                  shift.note ? shift.note : null,
                ]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <button
                    key={shift.id}
                    type="button"
                    className={styles.recentRow}
                    onClick={() => onOpenHistory(shift.id)}
                  >
                    <span className={styles.recentDate}>{formatPrevShiftDay(shift.work_date)}</span>
                    <span className={styles.recentMain}>
                      <span className={styles.recentTeam}>{brigadeName}</span>
                      <span className={styles.recentSub}>{sub}</span>
                    </span>
                    <span className={styles.recentHours}>{formatHours(shiftManHours(shift))}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className={styles.quiet}>Закрытых смен пока нет</p>
          )}
        </div>
      </section>
    </div>
  );
}
