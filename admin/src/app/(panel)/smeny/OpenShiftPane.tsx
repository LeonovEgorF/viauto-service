'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useToast } from '@/components/ToastProvider';
import type { EmployeeRecord } from '@/lib/employees-store';
import type { BrigadeRecord } from '@/lib/brigades-store';
import type { ShiftRecord } from '@/lib/shifts-store';
import type { ShiftScheduleEntry } from '@/lib/shift-schedule-store';
import { EmployeeAvatar } from '../brigady/EmployeeAvatar';
import {
  formatShiftDurationShort,
  formatShiftWindowLabel,
  formatShiftWindowRange,
  resolvePlannedShiftWindow,
} from '@/lib/shift-hours';
import { openShiftAction } from './actions';
import type { StaffAbsence } from '@/lib/absences';
import { activeAbsenceMapForDate } from '@/lib/absences';
import { AbsenceConflictBanner, AbsenceReasonBadge } from '@/components/AbsenceUi';
import absenceStyles from '@/components/absence-ui.module.css';
import {
  empFullName,
  formatHours,
  formatMinskTime,
  roleTone,
  shiftDurationHours,
} from './smeny-helpers';
import styles from './smeny.module.css';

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
}

type SourceKey = 'plan' | 'manual' | `brigade:${number}`;

function formatTodayDateLabel(workDate: string): string {
  const parts = workDate.split('-');
  if (parts.length !== 3) return workDate;
  const d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12));
  if (Number.isNaN(d.getTime())) return workDate;
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Minsk',
    day: 'numeric',
    month: 'long',
  }).format(d);
}

function formatTodayDateShort(workDate: string): string {
  const parts = workDate.split('-');
  if (parts.length !== 3) return workDate;
  const d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12));
  if (Number.isNaN(d.getTime())) return workDate;
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Minsk',
    day: 'numeric',
    month: 'short',
  })
    .format(d)
    .replace(/\.$/, '');
}

function pluralShifts(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return n + ' смена';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return n + ' смены';
  return n + ' смен';
}

function empInitials(emp: Pick<EmployeeRecord, 'first_name' | 'last_name'>): string {
  const f = emp.first_name.trim().charAt(0).toUpperCase();
  const l = (emp.last_name ?? '').trim().charAt(0).toUpperCase();
  return f + l || '?';
}

function CalendarIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="2"
        y="3"
        width="12"
        height="11"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M5.25 1.75V4M10.75 1.75V4M2.25 6.5H13.75"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ClockIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M8 4.75V8.25L10.5 9.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MiniAvatarStack({
  members,
  max = 4,
  size = 'sm',
}: {
  members: EmployeeRecord[];
  max?: number;
  size?: 'sm' | 'md';
}) {
  if (members.length === 0) return null;
  const shown = members.slice(0, max);
  const extra = members.length - shown.length;
  return (
    <span
      className={[
        styles.ospAvatarStack,
        size === 'md' ? styles.ospAvatarStackMd : '',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-hidden="true"
    >
      {shown.map((emp) => (
        <span
          key={emp.id}
          className={styles.ospMiniAvatar}
          title={empFullName(emp)}
        >
          {emp.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={emp.avatar_url}
              alt=""
              className={styles.ospMiniAvatarImg}
            />
          ) : (
            empInitials(emp)
          )}
        </span>
      ))}
      {extra > 0 && (
        <span className={styles.ospMiniAvatarExtra}>+{extra}</span>
      )}
    </span>
  );
}

export function OpenShiftPane({
  brigades,
  employees,
  todayDate,
  todaySchedule = null,
  todayClosedShifts = [],
  workHoursRaw = null,
  onShiftOpened,
  onOpenHistory,
  absences = [],
}: OpenShiftPaneProps) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const absenceToday = useMemo(() => activeAbsenceMapForDate(absences, todayDate), [absences, todayDate]);
  const [launchSource, setLaunchSource] = useState<'plan' | 'custom' | null>(null);
  const [overrideMode, setOverrideMode] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const submitLockRef = useRef(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const sheetPanelRef = useRef<HTMLDivElement | null>(null);
  const lastFocusedBeforeSheetRef = useRef<HTMLElement | null>(null);

  const openMobileSheet = useCallback(() => {
    setError(null);
    setMobileSheetOpen(true);
  }, []);

  const closeMobileSheet = useCallback(() => {
    setQuery('');
    setMobileSheetOpen(false);
  }, []);

  useEffect(() => {
    if (!mobileSheetOpen) return;

    lastFocusedBeforeSheetRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusSelector =
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

    const rafId = window.requestAnimationFrame(() => {
      const panel = sheetPanelRef.current;
      if (!panel) return;
      const focusables = Array.from(
        panel.querySelectorAll<HTMLElement>(focusSelector),
      ).filter((el) => el.offsetParent !== null);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        panel.focus();
      }
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMobileSheet();
        return;
      }
      if (e.key === 'Tab') {
        const panel = sheetPanelRef.current;
        if (!panel) return;
        const focusables = Array.from(
          panel.querySelectorAll<HTMLElement>(focusSelector),
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) {
          e.preventDefault();
          panel.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (!active || active === first || !panel.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !panel.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKey);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      const prevEl = lastFocusedBeforeSheetRef.current;
      if (prevEl && prevEl.isConnected) {
        prevEl.focus();
      }
    };
  }, [mobileSheetOpen, closeMobileSheet]);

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

  const allEmpById = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees],
  );

  const brigadeById = useMemo(
    () => new Map(brigades.map((b) => [b.id, b])),
    [brigades],
  );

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
      todaySchedule.brigadeId !== null
        ? brigadeById.get(todaySchedule.brigadeId) ?? null
        : null;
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
  const showPlanHero = hasValidPlan && !overrideMode;
  const hasDisabledPlanMembersOnly = Boolean(
    todaySchedule &&
      !todaySchedule.isDayOff &&
      todaySchedule.memberIds.length > 0 &&
      !todayPlanInfo,
  );

  const brigadeCards = useMemo(() => {
    return brigades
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
          todayPlanInfo?.canQuickLaunch &&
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
        editing: false,
      };
    }
    const firstReady = brigadeCards.find((c) => c.isReady);
    if (firstReady) {
      return {
        source: (`brigade:${firstReady.brigade.id}`) as SourceKey,
        brigadeId: firstReady.brigade.id,
        memberIds: firstReady.validMembers,
        brigadierId: firstReady.brigadier!.id,
        editing: false,
      };
    }
    return {
      source: 'manual' as SourceKey,
      brigadeId: null,
      memberIds: [] as number[],
      brigadierId: null as number | null,
      editing: true,
    };
  }, [todayPlanInfo, brigadeCards]);

  const [sourceKey, setSourceKey] = useState<SourceKey>(() => initialSelection.source);
  const [selectedBrigadeId, setSelectedBrigadeId] = useState<number | null>(
    () => initialSelection.brigadeId,
  );
  const [memberIds, setMemberIds] = useState<number[]>(() => initialSelection.memberIds);
  const [brigadierId, setBrigadierId] = useState<number | null>(
    () => initialSelection.brigadierId,
  );
  const [isEditingRoster, setIsEditingRoster] = useState<boolean>(
    () => initialSelection.editing,
  );
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  const selectedSet = useMemo(() => new Set(memberIds), [memberIds]);

  const conflictItemsFor = (ids: number[]) =>
    ids
      .map((id) => {
        const emp = empById.get(id);
        const absence = absenceToday.get(id);
        return emp && absence ? { id, name: empFullName(emp), absence } : null;
      })
      .filter((x): x is { id: number; name: string; absence: StaffAbsence } => x !== null);
  const selectedBrigade =
    selectedBrigadeId !== null ? brigadeById.get(selectedBrigadeId) ?? null : null;
  const brigadierEmp = brigadierId !== null ? empById.get(brigadierId) ?? null : null;

  const todayStats = useMemo(() => {
    let hours = 0;
    for (const s of todayClosedShifts) {
      hours += shiftDurationHours(s);
    }
    return {
      count: todayClosedShifts.length,
      hoursLabel: formatHours(hours),
    };
  }, [todayClosedShifts]);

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

  const visibleEmployees = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return activeEmployees;
    return activeEmployees.filter((emp) => {
      const name = empFullName(emp).toLowerCase();
      const phone = (emp.phone ?? '').toLowerCase();
      return name.includes(q) || phone.includes(q);
    });
  }, [activeEmployees, query]);

  function scrollTopSmooth() {
    if (typeof window === 'undefined') return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    rootRef.current?.scrollIntoView({
      behavior: prefersReduced ? 'auto' : 'smooth',
      block: 'nearest',
    });
  }

  function enterOverrideMode() {
    setError(null);
    setOverrideMode(true);
    scrollTopSmooth();
  }

  function returnToPlanMode() {
    setError(null);
    setOverrideMode(false);
    scrollTopSmooth();
  }

  function selectPlanCard() {
    if (!todayPlanInfo) return;
    setError(null);
    setQuery('');
    setSourceKey('plan');
    setSelectedBrigadeId(todayPlanInfo.brigadeId);
    setMemberIds(todayPlanInfo.validMembers);
    setBrigadierId(todayPlanInfo.brigadier?.id ?? null);
    setIsEditingRoster(!todayPlanInfo.canQuickLaunch);
  }

  function selectBrigadeCard(item: {
    brigade: BrigadeRecord;
    validMembers: number[];
    brigadier: EmployeeRecord | null;
    isReady: boolean;
  }) {
    setError(null);
    setQuery('');
    setSourceKey(`brigade:${item.brigade.id}`);
    setSelectedBrigadeId(item.brigade.id);
    setMemberIds(item.validMembers);
    setBrigadierId(item.brigadier?.id ?? null);
    setIsEditingRoster(!item.isReady);
  }

  function selectManualCard() {
    setError(null);
    setQuery('');
    if (sourceKey !== 'manual') {
      setSourceKey('manual');
      setSelectedBrigadeId(null);
      setMemberIds([]);
      setBrigadierId(null);
    }
    setIsEditingRoster(true);
  }

  function clearSelection() {
    setError(null);
    setMemberIds([]);
    setBrigadierId(null);
  }

  function removeAbsentFromOpen(empId: number) {
    setError(null);
    const base =
      memberIds.length > 0
        ? memberIds
        : todayPlanInfo?.validMembers ?? [];
    const next = base.filter((id) => id !== empId);
    setMemberIds(next);
    if (brigadierId === empId || (brigadierId === null && todayPlanInfo?.brigadier?.id === empId)) {
      setBrigadierId(null);
    }
    setSourceKey('manual');
    setIsEditingRoster(true);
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
  }

  function pickBrigadier(empId: number) {
    setError(null);
    if (!selectedSet.has(empId) && absenceToday.has(empId)) return;
    if (!selectedSet.has(empId)) {
      setMemberIds((prev) => [...prev, empId]);
    }
    setBrigadierId((prev) => (prev === empId ? null : empId));
  }

  const canOpen =
    memberIds.length > 0 && brigadierId !== null && selectedSet.has(brigadierId);

  const showEditMode =
    sourceKey === 'manual' || isEditingRoster || !canOpen;

  const teamLabel =
    sourceKey === 'plan' && todayPlanInfo
      ? todayPlanInfo.brigadeName
      : selectedBrigade
        ? selectedBrigade.name
        : 'Свободный состав';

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
          note: sourceKey === 'plan' ? todayPlanInfo?.note ?? null : null,
        });
        if (!res.ok) {
          setError(res.error);
          toast.error(res.error);
          return;
        }
        toast.success(
          sourceKey === 'plan' ? 'Смена открыта по графику' : 'Смена открыта',
        );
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

  const todayLabel = formatTodayDateLabel(todayDate);
  const todayShortLabel = formatTodayDateShort(todayDate);
  const todayPlanWindow = useMemo(() => {
    if (todaySchedule?.isDayOff) return null;
    return resolvePlannedShiftWindow({
      dateYmd: todayDate,
      workHoursRaw,
      plannedStartTime: todaySchedule?.plannedStartTime,
      plannedEndTime: todaySchedule?.plannedEndTime,
    });
  }, [todayDate, workHoursRaw, todaySchedule]);

  const mobileMetaRow = (
    <div className={styles.ospMobileMetaRow}>
      <span className={styles.ospMobileMetaInfo}>
        <span>{todayShortLabel}</span>
        {todayPlanWindow ? (
          <>
            <span className={styles.ospMobileMetaSep} aria-hidden="true">
              ·
            </span>
            <span className={styles.ospMobileMetaTime}>
              {formatShiftWindowRange(todayPlanWindow)}
            </span>
            <span className={styles.ospMobileMetaDur}>
              ({formatShiftDurationShort(todayPlanWindow.durationMinutes)})
            </span>
          </>
        ) : (
          <>
            <span className={styles.ospMobileMetaSep} aria-hidden="true">
              ·
            </span>
            <span>Смена закрыта</span>
          </>
        )}
      </span>
      <Link
        href={'/grafik?day=' + todayDate}
        className={styles.ospMobileScheduleLink}
      >
        График →
      </Link>
    </div>
  );

  const modeSegment = hasValidPlan ? (
    <div
      className={styles.ospModeSegment}
      role="tablist"
      aria-label="Режим открытия смены"
    >
      <button
        type="button"
        role="tab"
        aria-selected={!overrideMode}
        className={
          !overrideMode ? styles.ospModeSegmentOn : styles.ospModeSegmentBtn
        }
        onClick={returnToPlanMode}
      >
        По графику
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={overrideMode}
        className={
          overrideMode ? styles.ospModeSegmentOn : styles.ospModeSegmentBtn
        }
        onClick={enterOverrideMode}
      >
        <span className={styles.ospModeSegFull}>Собрать вручную</span>
        <span className={styles.ospModeSegShort}>Вручную</span>
      </button>
    </div>
  ) : null;

  return (
    <div ref={rootRef} className={styles.asbWrap}>
      {showPlanHero && todayPlanInfo ? (
        /* Режим 1: На сегодня есть валидный план — главный Hero-блок запуска по графику */
        <section
          key="hero-plan"
          className={[
            styles.ospHeroMain,
            styles.ospHeroMainPlan,
            styles.ospSwapIn,
          ].join(' ')}
          aria-label="Смена по графику"
        >
          <div className={styles.asbHeroTop}>
            <div className={styles.asbHeroLead}>
              <div className={styles.asbHeroEyebrow}>
                <span className={styles.ospHeroPlanPill}>По графику</span>
                <span
                  className={[
                    styles.ospStatusPillIdle,
                    styles.ospPlanStatusDesktop,
                  ].join(' ')}
                >
                  <span className={styles.ospStatusDot} aria-hidden="true" />
                  Смена закрыта
                </span>
                <span className={styles.ospHeroDatePill}>
                  <CalendarIcon className={styles.ospHeroPillIcon} />
                  <span>{todayLabel}</span>
                </span>
                {todayPlanWindow && (
                  <span
                    className={
                      todayPlanWindow.isCustom
                        ? styles.ospPlanHoursPillCustom
                        : styles.ospPlanHoursPill
                    }
                  >
                    <ClockIcon className={styles.ospHeroPillIconAcc} />
                    <span>{formatShiftWindowLabel(todayPlanWindow)}</span>
                    {todayPlanWindow.isCustom && (
                      <span className={styles.ospPlanHoursTag}>Изменено</span>
                    )}
                  </span>
                )}
              </div>

              {mobileMetaRow}

              <div className={styles.ospHeroTitleBlock}>
                <div className={styles.ospHeroTitleMainRow}>
                  <h2 className={styles.ospHeroTitle}>
                    {todayPlanInfo.brigadeId !== null
                      ? todayPlanInfo.brigadeName
                      : 'Смена по графику'}
                  </h2>
                  <span className={styles.ospMobileMemberCount}>
                    {todayPlanInfo.validMembers.length} чел.
                  </span>
                </div>
                <p className={styles.ospPlanHeroSub}>
                  <span className={styles.asbBrigadierStar} aria-hidden="true">
                    ★
                  </span>{' '}
                  Бригадир:{' '}
                  <strong>{empFullName(todayPlanInfo.brigadier!)}</strong> ·{' '}
                  {todayPlanInfo.validMembers.length} чел.
                </p>
              </div>
            </div>

            <div className={styles.ospHeroRightStack}>
              {modeSegment}
              <div className={styles.ospHeroPillsRow}>
                {todayStats.count > 0 ? (
                  <div className={styles.ospDaySummaryPill}>
                    <span className={styles.ospDaySummaryText}>
                      Сегодня: {pluralShifts(todayStats.count)} ·{' '}
                      {todayStats.hoursLabel}
                    </span>
                    <button
                      type="button"
                      className={styles.ospTextLink}
                      onClick={() => onOpenHistory()}
                    >
                      История →
                    </button>
                  </div>
                ) : (
                  <span className={styles.ospDaySummaryMuted}>
                    Сегодня смен ещё не было
                  </span>
                )}
                <Link
                  href={'/grafik?day=' + todayDate}
                  className={styles.ospSchedulePill}
                >
                  <span className={styles.ospTitleLinkFull}>
                    Изменить в графике →
                  </span>
                  <span className={styles.ospTitleLinkShort}>В графике →</span>
                </Link>
              </div>
            </div>
          </div>

          <div className={styles.ospPlanHeroBody}>
            <AbsenceConflictBanner
              items={conflictItemsFor(todayPlanInfo.validMembers)}
              place="smeny"
            />
            <div className={styles.ospPreviewGrid}>
              {todayPlanInfo.memberEmps.map((emp) => {
                const isBrig = emp.id === todayPlanInfo.brigadier?.id;
                const absence = absenceToday.get(emp.id) ?? null;
                return (
                  <div
                    key={emp.id}
                    className={[
                      isBrig ? styles.ospPreviewCardBrig : styles.ospPreviewCard,
                      absence ? absenceStyles.conflictRow : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <EmployeeAvatar
                      firstName={emp.first_name}
                      lastName={emp.last_name}
                      avatarUrl={emp.avatar_url}
                      tone={roleTone(emp.role)}
                      size="sm"
                    />
                    <div className={styles.ospPreviewText}>
                      <span className={styles.ospPreviewName}>
                        {empFullName(emp)}
                      </span>
                      <span className={styles.ospPreviewRole}>
                        {emp.role === 'мастер' ? 'Мастер' : emp.role}
                      </span>
                      {absence ? <AbsenceReasonBadge absence={absence} /> : null}
                    </div>
                    {absence ? (
                      <button
                        type="button"
                        className={absenceStyles.removeBtn}
                        onClick={() => removeAbsentFromOpen(emp.id)}
                      >
                        Убрать из смены
                      </button>
                    ) : null}
                    {isBrig && !absence && (
                      <span className={styles.ospPreviewBrigBadge}>
                        <span
                          className={styles.ospPreviewBrigStar}
                          aria-hidden="true"
                        >
                          ★
                        </span>
                        <span className={styles.ospPreviewBrigLabel}>
                          Бригадир
                        </span>
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {todayPlanInfo.note && (
              <p className={styles.ospPlanNote}>{todayPlanInfo.note}</p>
            )}
          </div>

          {error && (
            <div className={styles.ospErrorBar} role="alert">
              {error}
            </div>
          )}

          <div
            className={[styles.ospLaunchBar, styles.ospLaunchBarPlan].join(' ')}
          >
            <div className={styles.ospLaunchLeft}>
              <MiniAvatarStack members={todayPlanInfo.memberEmps} size="md" />
              <div className={styles.ospLaunchSummary}>
                <div className={styles.ospLaunchTitleRow}>
                  <span className={styles.ospReadyDot} aria-hidden="true" />
                  <span className={styles.ospLaunchHeading}>
                    Готово к запуску:{' '}
                    <strong>{todayPlanInfo.brigadeName}</strong>
                  </span>
                </div>
                <div className={styles.ospLaunchMetaRow}>
                  {todayPlanInfo.brigadier ? (
                    <>
                      <span className={styles.ospLaunchMetaBrig}>
                        <span
                          className={styles.ospLaunchMetaStar}
                          aria-hidden="true"
                        >
                          ★
                        </span>
                        {empFullName(todayPlanInfo.brigadier)}
                      </span>
                      <span
                        className={styles.ospLaunchMetaSep}
                        aria-hidden="true"
                      >
                        ·
                      </span>
                    </>
                  ) : null}
                  <span className={styles.ospLaunchMetaCount}>
                    {todayPlanInfo.validMembers.length} чел.
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              className={styles.ospLaunchPrimaryBtn}
              disabled={pending || conflictItemsFor(todayPlanInfo.validMembers).length > 0}
              onClick={handleLaunchPlan}
            >
              {pending && launchSource === 'plan'
                ? 'Открываем…'
                : '▶ Открыть смену по графику'}
            </button>
          </div>
        </section>
      ) : (
        /* Режим 2 (overrideMode при наличии плана) или Режим 3 (плана нет): полный пульт «Открыть смену» */
        <section
          key={hasValidPlan ? 'hero-override' : 'hero-default'}
          className={[
            styles.ospHeroMain,
            styles.ospHeroMainBuilder,
            hasValidPlan ? styles.ospSwapIn : '',
          ]
            .filter(Boolean)
            .join(' ')}
          aria-label="Открыть смену"
        >
          {/* Шапка */}
          <div className={styles.asbHeroTop}>
            <div className={styles.asbHeroLead}>
              <div className={styles.asbHeroEyebrow}>
                <span className={styles.ospStatusPillIdle}>
                  <span className={styles.ospStatusDot} aria-hidden="true" />
                  Смена закрыта
                </span>
                <span className={styles.ospHeroDatePill}>
                  <CalendarIcon className={styles.ospHeroPillIcon} />
                  <span>{todayLabel}</span>
                </span>
                {todayPlanWindow && (
                  <span
                    className={
                      todayPlanWindow.isCustom
                        ? styles.ospPlanHoursPillCustom
                        : styles.ospPlanHoursPill
                    }
                  >
                    <ClockIcon className={styles.ospHeroPillIconAcc} />
                    <span>{formatShiftWindowLabel(todayPlanWindow)}</span>
                    {todayPlanWindow.isCustom && (
                      <span className={styles.ospPlanHoursTag}>Изменено</span>
                    )}
                  </span>
                )}
              </div>

              {mobileMetaRow}

              <div className={styles.ospHeroTitleBlock}>
                <h2 className={styles.ospHeroTitle}>Открыть смену</h2>
              </div>
            </div>

            <div className={styles.ospHeroRightStack}>
              {modeSegment}
              <div className={styles.ospHeroPillsRow}>
                {todayStats.count > 0 ? (
                  <div className={styles.ospDaySummaryPill}>
                    <span className={styles.ospDaySummaryText}>
                      Сегодня: {pluralShifts(todayStats.count)} ·{' '}
                      {todayStats.hoursLabel}
                    </span>
                    <button
                      type="button"
                      className={styles.ospTextLink}
                      onClick={() => onOpenHistory()}
                    >
                      История →
                    </button>
                  </div>
                ) : (
                  <span className={styles.ospDaySummaryMuted}>
                    Сегодня смен ещё не было
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Мобильная лента выбора команды (<= 640px) */}
          <div
            className={styles.ospMobileTeamStrip}
            role="group"
            aria-label="Выбор команды для запуска смены"
          >
            {todayPlanInfo?.canQuickLaunch && (
              <button
                type="button"
                className={
                  sourceKey === 'plan'
                    ? styles.ospMobileChipOn
                    : styles.ospMobileChip
                }
                aria-pressed={sourceKey === 'plan'}
                onClick={selectPlanCard}
              >
                <span
                  className={styles.ospMobileChipDotPlan}
                  aria-hidden="true"
                />
                <span>{todayPlanInfo.brigadeName}</span>
              </button>
            )}

            {brigadeCards.map((item) => {
              const key: SourceKey = ('brigade:' + item.brigade.id) as SourceKey;
              const active = sourceKey === key;
              return (
                <button
                  key={item.brigade.id}
                  type="button"
                  className={
                    active ? styles.ospMobileChipOn : styles.ospMobileChip
                  }
                  aria-pressed={active}
                  onClick={() => selectBrigadeCard(item)}
                >
                  {!item.isReady && (
                    <span
                      className={styles.ospMobileChipDotWarn}
                      aria-hidden="true"
                    />
                  )}
                  <span>{item.brigade.name}</span>
                </button>
              );
            })}

            <button
              type="button"
              className={
                sourceKey === 'manual'
                  ? styles.ospMobileChipManualOn
                  : styles.ospMobileChipManual
              }
              aria-pressed={sourceKey === 'manual'}
              onClick={() => {
                selectManualCard();
                openMobileSheet();
              }}
            >
              + Вручную
            </button>
          </div>

          {/* Мобильный компактный блок состава (<= 640px) */}
          <div className={styles.ospMobileRosterBlock}>
            <div className={styles.ospMobileRosterHead}>
              <span className={styles.ospMobileRosterTitle}>
                {memberIds.length > 0
                  ? 'Состав · ' + memberIds.length + ' чел.'
                  : 'Состав не выбран'}
              </span>
              <button
                type="button"
                className={styles.ospMobileEditBtn}
                onClick={openMobileSheet}
              >
                Изменить
              </button>
            </div>

            {memberIds.length > 0 && !canOpen && (
              <button
                type="button"
                className={styles.ospMobileNeedBrigBtn}
                onClick={openMobileSheet}
              >
                ★ Назначьте бригадира
              </button>
            )}

            <AbsenceConflictBanner items={conflictItemsFor(memberIds)} place="smeny" />
            {selectedEmployees.length > 0 ? (
              <div className={styles.ospPreviewGrid}>
                {selectedEmployees.map((emp) => {
                  const isBrig = emp.id === brigadierId;
                  const absence = absenceToday.get(emp.id) ?? null;
                  return (
                    <div
                      key={emp.id}
                      className={[
                        isBrig ? styles.ospPreviewCardBrig : styles.ospPreviewCard,
                        absence ? absenceStyles.conflictRow : '',
                      ].filter(Boolean).join(' ')}
                    >
                      <EmployeeAvatar
                        firstName={emp.first_name}
                        lastName={emp.last_name}
                        avatarUrl={emp.avatar_url}
                        tone={roleTone(emp.role)}
                        size="sm"
                      />
                      <div className={styles.ospPreviewText}>
                        <span className={styles.ospPreviewName}>
                          {empFullName(emp)}
                        </span>
                        <span className={styles.ospPreviewRole}>
                          {emp.role === 'мастер' ? 'Мастер' : emp.role}
                        </span>
                        {absence ? <AbsenceReasonBadge absence={absence} /> : null}
                      </div>
                      {absence ? (
                        <button type="button" className={absenceStyles.removeBtn} onClick={() => removeAbsentFromOpen(emp.id)}>
                          Убрать из смены
                        </button>
                      ) : null}
                      {isBrig && !absence && (
                        <span className={styles.ospPreviewBrigBadge}>
                          <span
                            className={styles.ospPreviewBrigStar}
                            aria-hidden="true"
                          >
                            ★
                          </span>
                          <span className={styles.ospPreviewBrigLabel}>
                            Бригадир
                          </span>
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <button
                type="button"
                className={styles.ospMobileEmptyRosterBtn}
                onClick={openMobileSheet}
              >
                + Выбрать мастеров и бригадира
              </button>
            )}
          </div>

          {/* Шаг 01 — Карточки выбора команды */}
          <div className={styles.ospStepBlock}>
            <div className={styles.ospStepLabel}>
              <span className={styles.ospStepNum}>01</span>
              <span>Выберите команду</span>
            </div>

            <div
              className={styles.ospChoiceGrid}
              role="group"
              aria-label="Выбор команды для запуска смены"
            >
              {todayPlanInfo?.canQuickLaunch && (
                <button
                  type="button"
                  className={
                    sourceKey === 'plan'
                      ? styles.ospChoiceCardOn
                      : styles.ospChoiceCard
                  }
                  aria-pressed={sourceKey === 'plan'}
                  onClick={selectPlanCard}
                >
                  <div className={styles.ospChoiceTop}>
                    <div className={styles.ospChoiceTitleCluster}>
                      <strong className={styles.ospChoiceName}>
                        {todayPlanInfo.brigadeName}
                      </strong>
                      <span className={styles.ospChoicePlanTag}>По графику</span>
                    </div>
                    <span
                      className={
                        sourceKey === 'plan' ? styles.ospRadioOn : styles.ospRadio
                      }
                      aria-hidden="true"
                    >
                      {sourceKey === 'plan' ? '✓' : ''}
                    </span>
                  </div>

                  <div className={styles.ospChoiceMid}>
                    <span className={styles.ospChoiceMeta}>
                      <span
                        className={styles.asbBrigadierStar}
                        aria-hidden="true"
                      >
                        ★
                      </span>{' '}
                      {empFullName(todayPlanInfo.brigadier!)}
                    </span>
                    <span className={styles.ospChoiceCount}>
                      {todayPlanInfo.validMembers.length} чел.
                    </span>
                  </div>

                  <div className={styles.ospChoiceFoot}>
                    <MiniAvatarStack members={todayPlanInfo.memberEmps} />
                  </div>
                </button>
              )}

              {brigadeCards.map((item) => {
                const key: SourceKey = `brigade:${item.brigade.id}`;
                const active = sourceKey === key;
                return (
                  <button
                    key={item.brigade.id}
                    type="button"
                    className={
                      active ? styles.ospChoiceCardOn : styles.ospChoiceCard
                    }
                    aria-pressed={active}
                    onClick={() => selectBrigadeCard(item)}
                  >
                    <div className={styles.ospChoiceTop}>
                      <strong className={styles.ospChoiceName}>
                        {item.brigade.name}
                      </strong>
                      <span
                        className={active ? styles.ospRadioOn : styles.ospRadio}
                        aria-hidden="true"
                      >
                        {active ? '✓' : ''}
                      </span>
                    </div>

                    <div className={styles.ospChoiceMid}>
                      {item.brigadier ? (
                        <span className={styles.ospChoiceMeta}>
                          <span
                            className={styles.asbBrigadierStar}
                            aria-hidden="true"
                          >
                            ★
                          </span>{' '}
                          {empFullName(item.brigadier)}
                        </span>
                      ) : (
                        <span className={styles.ospChoiceWarnBadge}>
                          Нужен бригадир
                        </span>
                      )}
                      <span className={styles.ospChoiceCount}>
                        {item.validMembers.length} чел.
                      </span>
                    </div>

                    <div className={styles.ospChoiceFoot}>
                      <MiniAvatarStack members={item.memberEmps} />
                    </div>
                  </button>
                );
              })}

              <button
                type="button"
                className={
                  sourceKey === 'manual'
                    ? styles.ospChoiceCardManualOn
                    : styles.ospChoiceCardManual
                }
                aria-pressed={sourceKey === 'manual'}
                onClick={selectManualCard}
              >
                <div className={styles.ospChoiceTop}>
                  <div className={styles.ospChoiceManualLead}>
                    <span
                      className={
                        sourceKey === 'manual'
                          ? styles.ospManualIconOn
                          : styles.ospManualIcon
                      }
                      aria-hidden="true"
                    >
                      +
                    </span>
                    <div className={styles.ospChoiceMid}>
                      <strong className={styles.ospChoiceName}>
                        Собрать вручную
                      </strong>
                      <span className={styles.ospChoiceMeta}>
                        Выбрать мастеров и бригадира
                      </span>
                    </div>
                  </div>
                  <span
                    className={
                      sourceKey === 'manual'
                        ? styles.ospRadioOn
                        : styles.ospRadio
                    }
                    aria-hidden="true"
                  >
                    {sourceKey === 'manual' ? '✓' : ''}
                  </span>
                </div>
              </button>
            </div>
          </div>

          {/* Шаг 02 — Состав выбранной команды */}
          <div className={styles.ospRosterSection}>
            {!showEditMode ? (
              <>
                <div className={styles.ospRosterHead}>
                  <div className={styles.ospRosterHeadLeft}>
                    <div className={styles.ospStepLabel}>
                      <span className={styles.ospStepNum}>02</span>
                      <span>Проверьте состав</span>
                    </div>
                    <span className={styles.ospRosterCountPill}>
                      {selectedEmployees.length} чел.
                    </span>
                  </div>
                  <button
                    type="button"
                    className={styles.ospEditToggleBtn}
                    onClick={() => setIsEditingRoster(true)}
                  >
                    <span className={styles.ospEditToggleFull}>Изменить состав</span>
                    <span className={styles.ospEditToggleShort}>Изменить</span>
                  </button>
                </div>

                <AbsenceConflictBanner items={conflictItemsFor(memberIds)} place="smeny" />
                <div className={styles.ospPreviewGrid}>
                  {selectedEmployees.map((emp) => {
                    const isBrig = emp.id === brigadierId;
                    const absence = absenceToday.get(emp.id) ?? null;
                    return (
                      <div
                        key={emp.id}
                        className={[
                          isBrig ? styles.ospPreviewCardBrig : styles.ospPreviewCard,
                          absence ? absenceStyles.conflictRow : '',
                        ].filter(Boolean).join(' ')}
                      >
                        <EmployeeAvatar
                          firstName={emp.first_name}
                          lastName={emp.last_name}
                          avatarUrl={emp.avatar_url}
                          tone={roleTone(emp.role)}
                          size="sm"
                        />
                        <div className={styles.ospPreviewText}>
                          <span className={styles.ospPreviewName}>
                            {empFullName(emp)}
                          </span>
                          <span className={styles.ospPreviewRole}>
                            {emp.role === 'мастер' ? 'Мастер' : emp.role}
                          </span>
                          {absence ? <AbsenceReasonBadge absence={absence} /> : null}
                        </div>
                        {absence ? (
                          <button type="button" className={absenceStyles.removeBtn} onClick={() => removeAbsentFromOpen(emp.id)}>
                            Убрать из смены
                          </button>
                        ) : null}
                        {isBrig && !absence && (
                          <span className={styles.ospPreviewBrigBadge}>
                            <span
                              className={styles.ospPreviewBrigStar}
                              aria-hidden="true"
                            >
                              ★
                            </span>
                            <span className={styles.ospPreviewBrigLabel}>
                              Бригадир
                            </span>
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <div className={styles.ospRosterHead}>
                  <div className={styles.ospRosterHeadLeft}>
                    <div className={styles.ospStepLabel}>
                      <span className={styles.ospStepNum}>02</span>
                      <span>
                        {sourceKey === 'manual'
                          ? 'Соберите состав'
                          : 'Изменить состав: ' + teamLabel}
                      </span>
                    </div>
                    {!canOpen && memberIds.length > 0 && (
                      <span className={styles.ospRosterHintWarn}>
                        ★ Назначьте бригадира
                      </span>
                    )}
                  </div>

                  <div className={styles.ospRosterTools}>
                    <div className={styles.ospSearchWrap}>
                      <input
                        type="search"
                        className={styles.ospSearchInput}
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Поиск по имени или телефону…"
                        aria-label="Поиск мастера по имени или телефону"
                      />
                      {query && (
                        <button
                          type="button"
                          className={styles.ospSearchClear}
                          onClick={() => setQuery('')}
                          aria-label="Очистить поиск"
                        >
                          ×
                        </button>
                      )}
                    </div>

                    {sourceKey !== 'manual' && canOpen && (
                      <button
                        type="button"
                        className={styles.ospEditToggleBtn}
                        onClick={() => {
                          setQuery('');
                          setIsEditingRoster(false);
                        }}
                      >
                        <span className={styles.ospEditToggleFull}>Свернуть</span>
                        <span className={styles.ospEditToggleShort}>Готово</span>
                      </button>
                    )}
                  </div>
                </div>

                <AbsenceConflictBanner items={conflictItemsFor(memberIds)} place="smeny" />
                {visibleEmployees.length > 0 ? (
                  <div className={styles.ospMemberGrid}>
                    {visibleEmployees.map((emp) => {
                      const checked = selectedSet.has(emp.id);
                      const isBrigadier = brigadierId === emp.id;
                      const absence = absenceToday.get(emp.id) ?? null;
                      const unavailable = Boolean(absence) && !checked;
                      const conflict = Boolean(absence) && checked;
                      return (
                        <div
                          key={emp.id}
                          className={[
                            styles.ospEmpCard,
                            checked ? styles.ospEmpCardOn : '',
                            isBrigadier ? styles.ospEmpCardBrig : '',
                            unavailable ? absenceStyles.unavailableRow : '',
                            conflict ? absenceStyles.conflictRow : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                        >
                          <button
                            type="button"
                            className={styles.ospEmpPickBtn}
                            onClick={() => toggleMember(emp.id)}
                            aria-pressed={checked}
                            disabled={unavailable}
                          >
                            <EmployeeAvatar
                              firstName={emp.first_name}
                              lastName={emp.last_name}
                              avatarUrl={emp.avatar_url}
                              tone={roleTone(emp.role)}
                              size="sm"
                            />
                            <span className={styles.ospEmpInfo}>
                              <span className={styles.ospEmpName}>
                                {empFullName(emp)}
                              </span>
                              <span className={styles.ospEmpRole}>
                                {emp.role === 'мастер' ? 'Мастер' : emp.role}
                              </span>
                              {absence ? <AbsenceReasonBadge absence={absence} /> : null}
                            </span>
                          </button>

                          <div className={unavailable ? styles.ospEmpRight + ' ' + absenceStyles.unavailableDim : styles.ospEmpRight}>
                            {unavailable ? (
                              <span className={absenceStyles.unavailableLabel}>Недоступен</span>
                            ) : conflict ? (
                              <button
                                type="button"
                                className={absenceStyles.removeBtn}
                                onClick={() => removeAbsentFromOpen(emp.id)}
                              >
                                Убрать из смены
                              </button>
                            ) : null}
                            {!unavailable && !conflict && (
                            <>
                            <button
                              type="button"
                              className={
                                isBrigadier
                                  ? styles.ospStarBtnOn
                                  : styles.ospStarBtn
                              }
                              onClick={() => pickBrigadier(emp.id)}
                              aria-pressed={isBrigadier}
                              aria-label={
                                isBrigadier
                                  ? 'Снять роль бригадира: ' + empFullName(emp)
                                  : 'Назначить бригадиром: ' + empFullName(emp)
                              }
                              title={
                                isBrigadier
                                  ? 'Бригадир смены'
                                  : 'Назначить бригадиром'
                              }
                            >
                              <span aria-hidden="true">★</span>
                              {isBrigadier && (
                                <span className={styles.ospStarLabel}>
                                  Бригадир
                                </span>
                              )}
                            </button>

                            <span
                              className={
                                checked ? styles.ospCheckOn : styles.ospCheck
                              }
                              aria-hidden="true"
                            >
                              {checked ? '✓' : ''}
                            </span>
                            </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className={styles.ospEmptySearch}>
                    <span>
                      {query
                        ? 'Никого не найдено по запросу «' + query.trim() + '»'
                        : 'Нет активных сотрудников'}
                    </span>
                    {query && (
                      <button
                        type="button"
                        className={styles.ospTextLink}
                        onClick={() => setQuery('')}
                      >
                        Сбросить поиск
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          {error && (
            <div className={styles.ospErrorBar} role="alert">
              {error}
            </div>
          )}

          {/* Выразительная панель запуска */}
          <div
            className={[styles.ospLaunchBar, styles.ospLaunchBarBuilder].join(' ')}
            data-mobile-info={
              !canOpen
                ? 'blocked'
                : showEditMode && memberIds.length > 0
                  ? 'editing'
                  : 'hidden'
            }
          >
            <div className={styles.ospLaunchLeft}>
              {selectedEmployees.length > 0 && (
                <MiniAvatarStack members={selectedEmployees} size="md" />
              )}

              <div className={styles.ospLaunchStatus}>
                {canOpen ? (
                  <div className={styles.ospLaunchSummary}>
                    <div className={styles.ospLaunchTitleRow}>
                      <span className={styles.ospReadyDot} aria-hidden="true" />
                      <span className={styles.ospLaunchHeading}>
                        Готово к запуску: <strong>{teamLabel}</strong>
                      </span>
                    </div>
                    <div className={styles.ospLaunchMetaRow}>
                      <span className={styles.ospLaunchMetaBrig}>
                        <span
                          className={styles.ospLaunchMetaStar}
                          aria-hidden="true"
                        >
                          ★
                        </span>
                        {empFullName(brigadierEmp!)}
                      </span>
                      <span
                        className={styles.ospLaunchMetaSep}
                        aria-hidden="true"
                      >
                        ·
                      </span>
                      <span className={styles.ospLaunchMetaCount}>
                        {memberIds.length} чел.
                      </span>
                    </div>
                  </div>
                ) : memberIds.length > 0 ? (
                  <span className={styles.ospStatusNeedBrig}>
                    <span className={styles.ospNeedBrigPill}>
                      ★ Назначьте бригадира
                    </span>
                    <span className={styles.ospNeedBrigCount}>
                      Выбрано {memberIds.length} чел.
                    </span>
                  </span>
                ) : (
                  <span className={styles.ospFootSummary}>
                    Выберите хотя бы одного мастера и назначьте бригадира
                  </span>
                )}

                {showEditMode && memberIds.length > 0 && (
                  <button
                    type="button"
                    className={styles.ospClearLink}
                    onClick={clearSelection}
                    disabled={pending}
                  >
                    Очистить
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              className={styles.ospLaunchPrimaryBtn}
              disabled={!canOpen || pending || conflictItemsFor(memberIds).length > 0}
              onClick={handleOpenShift}
            >
              {pending && launchSource === 'custom'
                ? 'Открываем…'
                : '▶ Открыть смену'}
            </button>
          </div>
        </section>
      )}

      {/* Второстепенные спокойные блоки дня */}
      {(!showPlanHero || todayClosedShifts.length > 0) && (
        <div
          className={[
            styles.ospBottomGrid,
            showPlanHero ? styles.ospBottomGridSingle : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          {!showPlanHero && (
            <section
              key={hasValidPlan ? 'left-plan-folded' : 'left-plan-default'}
              className={[
                styles.ospSecondaryPanel,
                hasValidPlan ? styles.ospSwapIn : '',
              ]
                .filter(Boolean)
                .join(' ')}
              aria-label="План на сегодня"
            >
              <div className={styles.asbPanelHead}>
                <h2 className={styles.asbPanelTitle}>План на сегодня</h2>
                {todayPlanInfo && (
                  <Link
                    href={'/grafik?day=' + todayDate}
                    className={styles.ospTextLink}
                  >
                    Изменить в графике →
                  </Link>
                )}
              </div>

              {todayPlanInfo ? (
                <div className={styles.ospPlanBody}>
                  <div className={styles.ospPlanHeadRow}>
                    <strong className={styles.ospPlanBrigade}>
                      {todayPlanInfo.brigadeName}
                    </strong>
                    <span className={styles.asbCountPill}>
                      {todayPlanInfo.validMembers.length} чел.
                    </span>
                  </div>

                  <div className={styles.ospPlanBrigadier}>
                    {todayPlanInfo.brigadier ? (
                      <>
                        <span
                          className={styles.asbBrigadierStar}
                          aria-hidden="true"
                        >
                          ★
                        </span>
                        <span className={styles.asbBrigadierLabel}>
                          Бригадир:
                        </span>
                        <span className={styles.asbBrigadierName}>
                          {empFullName(todayPlanInfo.brigadier)}
                        </span>
                      </>
                    ) : (
                      <span className={styles.ospPlanWarn}>
                        Бригадир не назначен
                      </span>
                    )}
                  </div>

                  <AbsenceConflictBanner
                    items={conflictItemsFor(todayPlanInfo.validMembers)}
                    place="smeny"
                  />
                  <div className={styles.ospPlanChips}>
                    {todayPlanInfo.validMembers.map((id) => {
                      const emp = empById.get(id);
                      if (!emp) return null;
                      const isPlanBrig = todayPlanInfo.brigadier?.id === id;
                      return (
                        <span
                          key={id}
                          className={
                            isPlanBrig
                              ? styles.ospPlanChipBrig
                              : styles.ospPlanChip
                          }
                        >
                          {isPlanBrig && (
                            <span
                              className={styles.ospPlanChipStar}
                              aria-hidden="true"
                            >
                              ★
                            </span>
                          )}
                          {empFullName(emp)}
                        </span>
                      );
                    })}
                  </div>

                  {todayPlanInfo.note && (
                    <p className={styles.ospPlanNote}>{todayPlanInfo.note}</p>
                  )}

                  {hasValidPlan && (
                    <div className={styles.ospPlanFoldActions}>
                      <button
                        type="button"
                        className={styles.ospPlanFoldLaunchBtn}
                        disabled={pending || conflictItemsFor(todayPlanInfo.validMembers).length > 0}
                        onClick={handleLaunchPlan}
                      >
                        {pending && launchSource === 'plan'
                          ? 'Открываем…'
                          : '▶ Запустить по графику'}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className={styles.ospPlanStub}>
                  <p className={styles.ospPlanStubTitle}>
                    {todaySchedule?.isDayOff
                      ? 'По графику сегодня выходной'
                      : hasDisabledPlanMembersOnly
                        ? 'В плане на сегодня нет активных мастеров'
                        : 'На сегодня план не задан'}
                  </p>
                  <p className={styles.ospPlanStubDesc}>
                    {todaySchedule?.isDayOff
                      ? 'При необходимости можно изменить день в графике или открыть смену вручную.'
                      : hasDisabledPlanMembersOnly
                        ? 'Все сотрудники из запланированной смены сейчас отключены. Обновите план в графике или откройте смену вручную.'
                        : 'Назначьте бригаду в графике, чтобы запускать смену в один клик.'}
                  </p>
                  <Link
                    href={'/grafik?day=' + todayDate}
                    className={styles.ospPlanStubBtn}
                  >
                    {todaySchedule?.isDayOff || hasDisabledPlanMembersOnly
                      ? 'Изменить в графике'
                      : 'Настроить план на сегодня'}
                  </Link>
                </div>
              )}
            </section>
          )}

          <section
            className={styles.ospSecondaryPanel}
            aria-label="Смены сегодня"
          >
            <div className={styles.asbPanelHead}>
              <h2 className={styles.asbPanelTitle}>Смены сегодня</h2>
              <button
                type="button"
                className={styles.ospTextLink}
                onClick={() => onOpenHistory()}
              >
                Вся история →
              </button>
            </div>

            {todayClosedShifts.length > 0 ? (
              <div className={styles.ospClosedList}>
                {todayClosedShifts.map((s) => {
                  const bName =
                    s.brigade_id !== null
                      ? brigadeById.get(s.brigade_id)?.name ??
                        'Свободный состав'
                      : 'Свободный состав';
                  const brigEmp = allEmpById.get(s.brigadier_id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      className={styles.ospClosedItem}
                      onClick={() => onOpenHistory(s.id)}
                    >
                      <div className={styles.ospClosedTop}>
                        <span className={styles.ospClosedBrigade}>{bName}</span>
                        <span className={styles.ospClosedHours}>
                          {formatHours(shiftDurationHours(s))}
                        </span>
                      </div>
                      <div className={styles.ospClosedMeta}>
                        <span>
                          {formatMinskTime(s.started_at)} –{' '}
                          {formatMinskTime(s.closed_at)}
                        </span>
                        <span>·</span>
                        <span>★ {empFullName(brigEmp)}</span>
                        <span>·</span>
                        <span>{s.members.length} чел.</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className={styles.ospCalmStub}>
                <p className={styles.ospCalmStubTitle}>
                  Сегодня смен ещё не было
                </p>
                <p className={styles.ospCalmStubDesc}>
                  Завершённые за сегодня смены появятся здесь со временем и
                  часами.
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {mobileSheetOpen && (
        <div
          className={styles.ospSheetOverlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="osp-sheet-title"
        >
          <button
            type="button"
            className={styles.ospSheetBackdrop}
            aria-label="Закрыть выбор состава"
            onClick={closeMobileSheet}
          />
          <div
            ref={sheetPanelRef}
            className={styles.ospSheetPanel}
            tabIndex={-1}
          >
            <div className={styles.ospSheetHandle} aria-hidden="true" />

            <div className={styles.ospSheetHead}>
              <div className={styles.ospSheetHeadText}>
                <h3 id="osp-sheet-title" className={styles.ospSheetTitle}>
                  {sourceKey === 'manual' ? 'Состав смены' : teamLabel}
                </h3>
                <p className={styles.ospSheetSub}>
                  Выберите мастеров и назначьте бригадира ★
                </p>
              </div>
              <button
                type="button"
                className={styles.ospSheetCloseBtn}
                aria-label="Закрыть"
                onClick={closeMobileSheet}
              >
                ×
              </button>
            </div>

            <div className={styles.ospSheetSearchWrap}>
              <div className={styles.ospSearchWrap}>
                <input
                  type="search"
                  className={styles.ospSearchInput}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Поиск по имени или телефону…"
                  aria-label="Поиск сотрудника по имени или телефону"
                />
                {query && (
                  <button
                    type="button"
                    className={styles.ospSearchClear}
                    onClick={() => setQuery('')}
                    aria-label="Очистить поиск"
                  >
                    ×
                  </button>
                )}
              </div>
              {memberIds.length > 0 && !canOpen && (
                <div className={styles.ospSheetHintWarn}>
                  ★ Назначьте бригадира — нажмите на звезду справа
                </div>
              )}
            </div>

            <div className={styles.ospSheetBody}>
              <AbsenceConflictBanner items={conflictItemsFor(memberIds)} place="smeny" />
              {visibleEmployees.length > 0 ? (
                <div className={styles.ospSheetList}>
                  {visibleEmployees.map((emp) => {
                    const checked = selectedSet.has(emp.id);
                    const isBrigadier = brigadierId === emp.id;
                    const absence = absenceToday.get(emp.id) ?? null;
                    const unavailable = Boolean(absence) && !checked;
                    const conflict = Boolean(absence) && checked;
                    return (
                      <div
                        key={emp.id}
                        className={[
                          styles.ospSheetRow,
                          checked ? styles.ospSheetRowOn : '',
                          isBrigadier ? styles.ospSheetRowBrig : '',
                          unavailable ? absenceStyles.unavailableRow : '',
                          conflict ? absenceStyles.conflictRow : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        <button
                          type="button"
                          className={styles.ospSheetPickBtn}
                          onClick={() => toggleMember(emp.id)}
                          aria-pressed={checked}
                          disabled={unavailable}
                        >
                          <span
                            className={
                              checked ? styles.ospCheckOn : styles.ospCheck
                            }
                            aria-hidden="true"
                          >
                            {checked ? '✓' : ''}
                          </span>
                          <EmployeeAvatar
                            firstName={emp.first_name}
                            lastName={emp.last_name}
                            avatarUrl={emp.avatar_url}
                            tone={roleTone(emp.role)}
                            size="sm"
                          />
                          <span className={styles.ospSheetEmpInfo}>
                            <span className={styles.ospSheetEmpName}>
                              {empFullName(emp)}
                            </span>
                            <span className={styles.ospSheetEmpRole}>
                              {emp.role === 'мастер' ? 'Мастер' : emp.role}
                              {isBrigadier ? ' · Бригадир' : ''}
                            </span>
                            {absence ? <AbsenceReasonBadge absence={absence} /> : null}
                          </span>
                        </button>

                        {unavailable ? (
                          <span className={absenceStyles.unavailableLabel}>Недоступен</span>
                        ) : conflict ? (
                          <button
                            type="button"
                            className={absenceStyles.removeBtn}
                            onClick={() => removeAbsentFromOpen(emp.id)}
                          >
                            Убрать из смены
                          </button>
                        ) : checked && (
                          <button
                            type="button"
                            className={
                              isBrigadier
                                ? styles.ospSheetStarBtnOn
                                : styles.ospSheetStarBtn
                            }
                            onClick={() => pickBrigadier(emp.id)}
                            aria-pressed={isBrigadier}
                            aria-label={
                              isBrigadier
                                ? 'Снять роль бригадира: ' + empFullName(emp)
                                : 'Назначить бригадиром: ' + empFullName(emp)
                            }
                            title={
                              isBrigadier
                                ? 'Бригадир смены'
                                : 'Назначить бригадиром'
                            }
                          >
                            <span aria-hidden="true">★</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className={styles.ospEmptySearch}>
                  <span>
                    {query
                      ? 'Никого не найдено по запросу «' + query.trim() + '»'
                      : 'Нет активных сотрудников'}
                  </span>
                  {query && (
                    <button
                      type="button"
                      className={styles.ospTextLink}
                      onClick={() => setQuery('')}
                    >
                      Сбросить поиск
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className={styles.ospSheetFoot}>
              <div className={styles.ospSheetFootLeft}>
                <span className={styles.ospSheetFootCount}>
                  {memberIds.length > 0
                    ? 'Выбрано ' + memberIds.length + ' чел.'
                    : 'Никто не выбран'}
                </span>
                {memberIds.length > 0 && (
                  <button
                    type="button"
                    className={styles.ospSheetClearBtn}
                    onClick={clearSelection}
                  >
                    Очистить
                  </button>
                )}
              </div>
              <button
                type="button"
                className={styles.ospSheetDoneBtn}
                onClick={closeMobileSheet}
              >
                Готово
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
