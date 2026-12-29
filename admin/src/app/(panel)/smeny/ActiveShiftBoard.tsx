'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useToast } from '@/components/ToastProvider';
import { TimeSelect } from '@/components/TimeSelect';
import { timeChoices } from '@/lib/hours';
import type { EmployeeRecord } from '@/lib/employees-store';
import type { BrigadeRecord } from '@/lib/brigades-store';
import type {
  PersonalShiftRecord,
  ShiftPauseRecord,
  ShiftRecord,
} from '@/lib/shifts-store';
import type { TodayPostsLoadSummary } from '@/lib/shift-bookings-summary';
import {
  computeActiveShiftPlanStatus,
  formatShiftDurationShort,
  formatShiftWindowRange,
  getDefaultShiftWindowForDate,
  parseShiftTimeMinutes,
  resolvePlannedShiftWindow,
} from '@/lib/shift-hours';
import { buildShiftTimeline } from '@/lib/shift-timeline';
import { EmployeeAvatar } from '../brigady/EmployeeAvatar';
import {
  addMemberToActiveShiftAction,
  cancelActiveShiftAction,
  changeActiveShiftBrigadierAction,
  closePersonalShiftAction,
  closeShiftAction,
  endPauseAction,
  startPauseAction,
  updateActiveShiftTimesAction,
} from './actions';
import {
  empFullName,
  formatDurationMinutes,
  formatHours,
  formatMinskTime,
  pluralMasters,
  roleTone,
} from './smeny-helpers';
import styles from './smeny.module.css';
import type { StaffAbsence } from '@/lib/absences';
import { activeAbsenceMapForDate } from '@/lib/absences';
import { AbsenceConflictBanner, AbsenceReasonBadge } from '@/components/AbsenceUi';
import absenceStyles from '@/components/absence-ui.module.css';

interface ActiveShiftBoardProps {
  shift: ShiftRecord;
  brigades: BrigadeRecord[];
  employees: EmployeeRecord[];
  postsLoad: TodayPostsLoadSummary;
  workHoursRaw?: string | null;
  onShiftUpdated: (next: ShiftRecord) => void;
  onShiftClosed: (closedShift: ShiftRecord, nextHistory?: ShiftRecord[]) => void;
  onShiftCancelled?: (shiftId: number) => void;
  absences?: StaffAbsence[];
}

type OptimisticPauseOverride =
  | { type: 'start'; startedAt: string }
  | { type: 'end'; endedAt: string };

function formatFreePostsNote(count: number): string {
  const abs = Math.abs(count) % 100;
  const last = abs % 10;
  if (count === 1) return 'На сегодня активных записей пока нет — пост свободен.';
  if (abs >= 11 && abs <= 19) {
    return 'На сегодня активных записей пока нет — все ' + count + ' постов свободны.';
  }
  if (last === 1) {
    return 'На сегодня активных записей пока нет — все ' + count + ' пост свободны.';
  }
  if (last >= 2 && last <= 4) {
    return 'На сегодня активных записей пока нет — все ' + count + ' поста свободны.';
  }
  return 'На сегодня активных записей пока нет — все ' + count + ' постов свободны.';
}

function shiftMinutesToHm(totalMin: number): string {
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

function pluralSlots(n: number): string {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs >= 11 && abs <= 19) return 'слотов';
  if (last === 1) return 'слот';
  if (last >= 2 && last <= 4) return 'слота';
  return 'слотов';
}

function applyOptimisticPauses(
  shift: ShiftRecord,
  overrides: Record<number, OptimisticPauseOverride>,
): ShiftRecord {
  const keys = Object.keys(overrides);
  if (keys.length === 0) return shift;

  let changed = false;
  const members = shift.members.map((m) => {
    const ov = overrides[m.id];
    if (!ov || m.ended_at !== null) return m;
    changed = true;

    if (ov.type === 'start') {
      if (m.activePause) return m;
      const tempPause: ShiftPauseRecord = {
        id: -Math.abs(m.id * 1000 + m.pauses.length + 1),
        personal_shift_id: m.id,
        started_at: ov.startedAt,
        ended_at: null,
        planned_minutes: null,
        reason: null,
      };
      return {
        ...m,
        pauses: [...m.pauses, tempPause],
        activePause: tempPause,
      };
    }

    if (!m.activePause) return m;
    const updatedPauses = m.pauses.map((p) =>
      p.ended_at === null ? { ...p, ended_at: ov.endedAt } : p,
    );
    return {
      ...m,
      pauses: updatedPauses,
      activePause: null,
    };
  });

  return changed ? { ...shift, members } : shift;
}

export function ActiveShiftBoard({
  shift,
  brigades,
  employees,
  postsLoad,
  workHoursRaw = null,
  onShiftUpdated,
  onShiftClosed,
  onShiftCancelled,
  absences = [],
}: ActiveShiftBoardProps) {
  const toast = useToast();
  const [boardPending, startBoardTransition] = useTransition();
  const absenceOnShiftDate = useMemo(
    () => activeAbsenceMapForDate(absences, shift.work_date),
    [absences, shift.work_date],
  );
  // 0 на SSR и первом клиентском кадре — без hydration mismatch
  const [nowMs, setNowMs] = useState(0);
  const [optimisticPauses, setOptimisticPauses] = useState<
    Record<number, OptimisticPauseOverride>
  >({});
  const [busyMemberIds, setBusyMemberIds] = useState<Record<number, boolean>>({});
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addQuery, setAddQuery] = useState('');
  const [addingEmpId, setAddingEmpId] = useState<number | null>(null);
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [closeNote, setCloseNote] = useState(shift.note ?? '');
  const [timeModalOpen, setTimeModalOpen] = useState(false);
  const [draftStartTime, setDraftStartTime] = useState('09:00');
  const [draftEndTime, setDraftEndTime] = useState('21:00');
  const [openMenuPsId, setOpenMenuPsId] = useState<number | null>(null);
  // На мобилке (<=640px) блок мастеров свёрнут по умолчанию, чтобы «Загрузка постов» была на виду
  const [mobileMastersOpen, setMobileMastersOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);
  const boardActionLockRef = useRef(false);
  const addDrawerPanelRef = useRef<HTMLElement | null>(null);
  const closeDrawerPanelRef = useRef<HTMLElement | null>(null);
  const timeDrawerPanelRef = useRef<HTMLElement | null>(null);
  const lastFocusedBeforeDrawerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 640px)');
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    setCloseNote(shift.note ?? '');
  }, [shift.id, shift.note]);

  useEffect(() => {
    if (openMenuPsId === null) return;
    const onDown = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setOpenMenuPsId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuPsId(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenuPsId]);

  useEffect(() => {
    const isAnyDrawerOpen = addModalOpen || closeModalOpen || timeModalOpen;
    if (!isAnyDrawerOpen) return;

    lastFocusedBeforeDrawerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const getActivePanel = () => {
      if (closeModalOpen) return closeDrawerPanelRef.current;
      if (timeModalOpen) return timeDrawerPanelRef.current;
      return addDrawerPanelRef.current;
    };

    const focusSelector =
      'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

    const rafId = window.requestAnimationFrame(() => {
      const panel = getActivePanel();
      if (!panel) return;
      if (panel.contains(document.activeElement)) return;
      const firstFocusable = panel.querySelector<HTMLElement>(focusSelector);
      if (firstFocusable) firstFocusable.focus();
      else panel.focus();
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        // Во время сохранения или закрытия смены не даём случайно закрыть Drawer
        if ((closeModalOpen || timeModalOpen) && boardPending) return;
        setAddModalOpen(false);
        setCloseModalOpen(false);
        setTimeModalOpen(false);
        return;
      }
      if (e.key === 'Tab') {
        const panel = getActivePanel();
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
        } else {
          if (!active || active === last || !panel.contains(active)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', onKey);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      const prevEl = lastFocusedBeforeDrawerRef.current;
      if (prevEl && prevEl.isConnected) {
        prevEl.focus();
      }
    };
  }, [addModalOpen, closeModalOpen, timeModalOpen, boardPending]);

  const displayShift = useMemo(
    () => applyOptimisticPauses(shift, optimisticPauses),
    [shift, optimisticPauses],
  );

  const empById = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees],
  );
  const brigadeById = useMemo(
    () => new Map(brigades.map((b) => [b.id, b])),
    [brigades],
  );
  const brigadeName =
    displayShift.brigade_id !== null
      ? brigadeById.get(displayShift.brigade_id)?.name ?? null
      : null;
  const brigadierEmp = empById.get(displayShift.brigadier_id);

  const effectiveNowMs = nowMs > 0 ? nowMs : Date.parse(displayShift.started_at);

  const shiftElapsedMin = useMemo(() => {
    const startMs = Date.parse(displayShift.started_at);
    if (!Number.isFinite(startMs) || !Number.isFinite(effectiveNowMs)) return 0;
    return Math.max(0, Math.round((effectiveNowMs - startMs) / 60000));
  }, [displayShift.started_at, effectiveNowMs]);

  const onShiftEmployeeIds = useMemo(
    () =>
      new Set(
        displayShift.members
          .filter((m) => m.ended_at === null)
          .map((m) => m.employee_id),
      ),
    [displayShift.members],
  );

  const allAvailableCount = useMemo(
    () =>
      employees.filter((e) => !e.is_disabled && !onShiftEmployeeIds.has(e.id))
        .length,
    [employees, onShiftEmployeeIds],
  );

  const candidates = useMemo(() => {
    const q = addQuery.trim().toLowerCase();
    return employees
      .filter((e) => !e.is_disabled && !onShiftEmployeeIds.has(e.id))
      .filter((e) => {
        if (!q) return true;
        return (
          empFullName(e).toLowerCase().includes(q) ||
          (e.phone ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => empFullName(a).localeCompare(empFullName(b), 'ru'));
  }, [employees, onShiftEmployeeIds, addQuery]);

  // В сетке «Мастера на смене» показываем только активных (в работе или на паузе); бригадир первый
  const sortedMembers = useMemo(() => {
    return displayShift.members
      .filter((m) => m.ended_at === null)
      .sort((a, b) => {
        const aBrig = a.employee_id === displayShift.brigadier_id ? 0 : 1;
        const bBrig = b.employee_id === displayShift.brigadier_id ? 0 : 1;
        if (aBrig !== bBrig) return aBrig - bBrig;
        return Date.parse(a.started_at) - Date.parse(b.started_at);
      });
  }, [displayShift.members, displayShift.brigadier_id]);

  const activeCount = sortedMembers.length;
  const pausedCount = sortedMembers.filter((m) => m.activePause !== null).length;
  const workingCount = Math.max(0, activeCount - pausedCount);
  const allPaused = activeCount > 0 && pausedCount === activeCount;

  function liveMemberMinutes(m: PersonalShiftRecord): { worked: number; pauses: number } {
    if (m.ended_at !== null || nowMs === 0) {
      return { worked: m.workedMinutes, pauses: m.pausesMinutes };
    }
    let pauseMs = 0;
    for (const p of m.pauses) {
      const s = Date.parse(p.started_at);
      const e = p.ended_at ? Date.parse(p.ended_at) : nowMs;
      if (Number.isFinite(s) && Number.isFinite(e) && e > s) pauseMs += e - s;
    }
    const pauseMin = Math.round(pauseMs / 60000);
    const startMs = Date.parse(m.started_at);
    const grossMin = Number.isFinite(startMs)
      ? Math.max(0, Math.round((nowMs - startMs) / 60000))
      : 0;
    return { worked: Math.max(0, grossMin - pauseMin), pauses: pauseMin };
  }

  function activePauseMinutes(m: PersonalShiftRecord): number {
    if (!m.activePause || nowMs === 0) return 0;
    const s = Date.parse(m.activePause.started_at);
    if (!Number.isFinite(s)) return 0;
    return Math.max(0, Math.round((nowMs - s) / 60000));
  }

  const totalLiveHours = useMemo(() => {
    let totalMin = 0;
    for (const m of displayShift.members) {
      totalMin += liveMemberMinutes(m).worked;
    }
    return Math.round((totalMin / 60) * 10) / 10;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayShift.members, nowMs]);

  const totalPauseMinutes = useMemo(() => {
    let totalMin = 0;
    for (const m of displayShift.members) {
      totalMin += liveMemberMinutes(m).pauses;
    }
    return totalMin;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayShift.members, nowMs]);

  const pauseEventsCount = useMemo(() => {
    let count = 0;
    for (const m of displayShift.members) {
      count += m.pauses.length;
    }
    return count;
  }, [displayShift.members]);

  const timeline = useMemo(
    () =>
      buildShiftTimeline(displayShift, {
        resolveEmployeeName: (id) => empFullName(empById.get(id)),
        brigadeName,
      }),
    [displayShift, empById, brigadeName],
  );

  async function handlePauseToggle(m: PersonalShiftRecord) {
    if (m.ended_at !== null || busyMemberIds[m.id]) return;

    const wasPaused = m.activePause !== null;
    const nowIso = new Date().toISOString();

    // Мгновенный оптимистичный отклик без блокировки остальной доски
    setOptimisticPauses((prev) => ({
      ...prev,
      [m.id]: wasPaused
        ? { type: 'end', endedAt: nowIso }
        : { type: 'start', startedAt: nowIso },
    }));
    setBusyMemberIds((prev) => ({ ...prev, [m.id]: true }));

    try {
      const res = wasPaused
        ? await endPauseAction(m.id)
        : await startPauseAction(m.id);

      setOptimisticPauses((prev) => {
        const next = { ...prev };
        delete next[m.id];
        return next;
      });

      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      onShiftUpdated(res.shift);
    } catch {
      setOptimisticPauses((prev) => {
        const next = { ...prev };
        delete next[m.id];
        return next;
      });
      toast.error(
        wasPaused
          ? 'Не удалось вернуть мастера с паузы.'
          : 'Не удалось поставить мастера на паузу.',
      );
    } finally {
      setBusyMemberIds((prev) => {
        const next = { ...prev };
        delete next[m.id];
        return next;
      });
    }
  }

  function handleMakeBrigadier(employeeId: number) {
    if (boardPending || boardActionLockRef.current) return;
    boardActionLockRef.current = true;
    setOpenMenuPsId(null);
    startBoardTransition(async () => {
      try {
        const res = await changeActiveShiftBrigadierAction(shift.id, employeeId);
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        onShiftUpdated(res.shift);
        toast.success('Бригадир смены обновлён');
      } catch {
        toast.error('Не удалось сменить бригадира. Проверьте соединение.');
      } finally {
        boardActionLockRef.current = false;
      }
    });
  }

  function handleCloseMember(m: PersonalShiftRecord) {
    if (boardPending || boardActionLockRef.current) return;
    boardActionLockRef.current = true;
    setOpenMenuPsId(null);
    startBoardTransition(async () => {
      try {
        const res = await closePersonalShiftAction(m.id);
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        onShiftUpdated(res.shift);
        toast.success('Выход сотрудника завершён');
      } catch {
        toast.error('Не удалось завершить выход сотрудника. Проверьте соединение.');
      } finally {
        boardActionLockRef.current = false;
      }
    });
  }

  function handleAddMember(employeeId: number) {
    if (boardPending || addingEmpId !== null || boardActionLockRef.current) return;
    boardActionLockRef.current = true;
    setAddingEmpId(employeeId);
    startBoardTransition(async () => {
      try {
        const res = await addMemberToActiveShiftAction(shift.id, employeeId);
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        onShiftUpdated(res.shift);
        setAddModalOpen(false);
        setAddQuery('');
        const emp = empById.get(employeeId);
        toast.success((emp ? empFullName(emp) : 'Мастер') + ' добавлен в смену');
      } catch {
        toast.error('Не удалось добавить мастера в смену. Проверьте соединение.');
      } finally {
        boardActionLockRef.current = false;
        setAddingEmpId(null);
      }
    });
  }

  function handleConfirmCloseShift() {
    if (boardPending || boardActionLockRef.current) return;
    boardActionLockRef.current = true;
    startBoardTransition(async () => {
      try {
        const res = await closeShiftAction(shift.id, closeNote.trim() || null);
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        setCloseModalOpen(false);
        toast.success('Смена закрыта');
        onShiftClosed(res.shift, res.history);
      } catch {
        toast.error('Не удалось закрыть смену. Проверьте соединение.');
      } finally {
        boardActionLockRef.current = false;
      }
    });
  }

  function handleCancelShift() {
    if (boardPending || boardActionLockRef.current) return;
    boardActionLockRef.current = true;
    startBoardTransition(async () => {
      try {
        const res = await cancelActiveShiftAction(shift.id);
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        setCloseModalOpen(false);
        toast.success('Смена отменена и не сохранена в историю');
        onShiftCancelled?.(shift.id);
      } catch {
        toast.error('Не удалось отменить смену. Проверьте соединение.');
      } finally {
        boardActionLockRef.current = false;
      }
    });
  }

  const mastersSubLabel =
    activeCount === 0
      ? 'нет активных мастеров'
      : pausedCount > 0
        ? workingCount + ' в работе · ' + pausedCount + ' на паузе'
        : 'все в работе · без пауз';

  const pausesSubLabel = (() => {
    if (pausedCount > 0) return 'сейчас на паузе: ' + pausedCount;
    if (pauseEventsCount <= 0) return 'сейчас без пауз';
    const abs = Math.abs(pauseEventsCount) % 100;
    const last = abs % 10;
    let word = 'пауз';
    if (abs < 11 || abs > 19) {
      if (last === 1) word = 'пауза';
      else if (last >= 2 && last <= 4) word = 'паузы';
    }
    return 'прошло ' + pauseEventsCount + ' ' + word;
  })();

  const workSharePct =
    activeCount > 0 ? Math.round((workingCount / activeCount) * 100) : 0;
  const pauseSharePct =
    activeCount > 0 ? Math.max(0, 100 - workSharePct) : 0;

  const defaultPlanWindow = useMemo(
    () => getDefaultShiftWindowForDate(displayShift.work_date, workHoursRaw),
    [displayShift.work_date, workHoursRaw],
  );

  const activePlanWindow = useMemo(
    () =>
      resolvePlannedShiftWindow({
        dateYmd: displayShift.work_date,
        workHoursRaw,
        plannedStartTime: displayShift.planned_start_time,
        plannedEndTime: displayShift.planned_end_time,
      }),
    [
      displayShift.work_date,
      displayShift.planned_start_time,
      displayShift.planned_end_time,
      workHoursRaw,
    ],
  );

  const draftStartMin = parseShiftTimeMinutes(draftStartTime);
  const draftEndMin = parseShiftTimeMinutes(draftEndTime);
  const isDraftTimeValid =
    draftStartMin !== null && draftEndMin !== null && draftEndMin > draftStartMin;
  const draftDurationMin = isDraftTimeValid ? draftEndMin - draftStartMin : 0;
  const isDraftTimeChanged =
    !activePlanWindow ||
    draftStartTime !== activePlanWindow.startTime ||
    draftEndTime !== activePlanWindow.endTime;

  const draftPlanStatus = useMemo(() => {
    if (!isDraftTimeValid || draftStartMin === null || draftEndMin === null || nowMs <= 0) {
      return null;
    }
    return computeActiveShiftPlanStatus(
      {
        startTime: draftStartTime,
        endTime: draftEndTime,
        startMinutes: draftStartMin,
        endMinutes: draftEndMin,
        durationMinutes: draftEndMin - draftStartMin,
        isCustom: true,
      },
      nowMs,
      displayShift.work_date,
    );
  }, [
    isDraftTimeValid,
    draftStartTime,
    draftEndTime,
    draftStartMin,
    draftEndMin,
    nowMs,
    displayShift.work_date,
  ]);

  function openTimeModal() {
    const start = activePlanWindow?.startTime ?? defaultPlanWindow?.startTime ?? '09:00';
    const end = activePlanWindow?.endTime ?? defaultPlanWindow?.endTime ?? '21:00';
    setDraftStartTime(start);
    setDraftEndTime(end);
    setAddModalOpen(false);
    setCloseModalOpen(false);
    setTimeModalOpen(true);
  }

  function canAdjustDraftEnd(deltaMin: number): boolean {
    if (draftEndMin === null) return false;
    const nextMin = draftEndMin + deltaMin;
    if (nextMin < 30 || nextMin > 23 * 60 + 30) return false;
    if (draftStartMin !== null && nextMin <= draftStartMin) return false;
    return true;
  }

  function adjustDraftEnd(deltaMin: number) {
    if (!canAdjustDraftEnd(deltaMin) || draftEndMin === null) return;
    setDraftEndTime(shiftMinutesToHm(draftEndMin + deltaMin));
  }

  function handleSaveShiftTimes() {
    if (!isDraftTimeValid || boardPending || boardActionLockRef.current) return;
    boardActionLockRef.current = true;
    const matchesDefault =
      defaultPlanWindow !== null &&
      draftStartTime === defaultPlanWindow.startTime &&
      draftEndTime === defaultPlanWindow.endTime;
    const payloadStart = matchesDefault ? null : draftStartTime;
    const payloadEnd = matchesDefault ? null : draftEndTime;
    startBoardTransition(async () => {
      try {
        const res = await updateActiveShiftTimesAction(
          shift.id,
          payloadStart,
          payloadEnd,
        );
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        setTimeModalOpen(false);
        toast.success(
          'Время смены обновлено: ' + draftStartTime + '–' + draftEndTime,
        );
        onShiftUpdated(res.shift);
      } catch {
        toast.error('Не удалось обновить время смены. Проверьте соединение.');
      } finally {
        boardActionLockRef.current = false;
      }
    });
  }

  const activePlanStatus = useMemo(
    () =>
      activePlanWindow && nowMs > 0
        ? computeActiveShiftPlanStatus(
            activePlanWindow,
            nowMs,
            displayShift.work_date,
          )
        : null,
    [activePlanWindow, nowMs, displayShift.work_date],
  );

  const isRealOvertime = Boolean(
    activePlanStatus?.isOvertime &&
      activePlanWindow &&
      shiftElapsedMin > activePlanWindow.durationMinutes,
  );
  const showPlanMetric = Boolean(
    activePlanWindow && (!activePlanStatus?.isOvertime || isRealOvertime),
  );
  const canCancelTestShift = nowMs > 0 && shiftElapsedMin < 5;

  const closeTallyMembers = useMemo(() => {
    return displayShift.members
      .slice()
      .sort((a, b) => {
        const aOpen = a.ended_at === null ? 0 : 1;
        const bOpen = b.ended_at === null ? 0 : 1;
        if (aOpen !== bOpen) return aOpen - bOpen;
        const aBrig = a.employee_id === displayShift.brigadier_id ? 0 : 1;
        const bBrig = b.employee_id === displayShift.brigadier_id ? 0 : 1;
        if (aBrig !== bBrig) return aBrig - bBrig;
        return Date.parse(a.started_at) - Date.parse(b.started_at);
      });
  }, [displayShift.members, displayShift.brigadier_id]);

  const closeDrawerSub = [
    brigadeName ? 'Бригада: ' + brigadeName : null,
    'Бригадир: ' + empFullName(brigadierEmp),
  ]
    .filter(Boolean)
    .join(' · ');

  const earlyCloseHint =
    activePlanStatus &&
    activePlanWindow &&
    !activePlanStatus.isOvertime &&
    activePlanStatus.remainingMinutes > 15
      ? 'Раньше плана (до ' + activePlanWindow.endTime + ')'
      : null;

  return (
    <div className={styles.asbWrap}>
      {/* Верхний живой Hero-пульт смены */}
      <section
        className={[
          styles.asbHero,
          allPaused ? styles.asbHeroAllPaused : '',
        ]
          .filter(Boolean)
          .join(' ')}
        aria-label="Сводка текущей смены"
      >
        <div className={styles.asbHeroTop}>
          <div className={styles.asbHeroLead}>
            <div className={styles.asbHeroEyebrow}>
              <span
                className={
                  allPaused ? styles.asbStatusPillPause : styles.asbStatusPillLive
                }
              >
                <span
                  className={
                    allPaused ? styles.asbStatusDot : styles.asbStatusDotLive
                  }
                  aria-hidden="true"
                />
                {allPaused ? 'Все на паузе' : 'Смена идёт'}
              </span>
              {brigadeName && (
                <span className={styles.asbBrigadeTag}>
                  <span className={styles.asbBrigadeLabel}>Бригада:</span>
                  <strong className={styles.asbBrigadeName}>{brigadeName}</strong>
                </span>
              )}
              <div className={styles.asbBrigadierPill}>
                <span className={styles.asbBrigadierStar} aria-hidden="true">
                  ★
                </span>
                <span className={styles.asbBrigadierLabel}>Бригадир:</span>
                <strong className={styles.asbBrigadierName}>
                  {empFullName(brigadierEmp)}
                </strong>
              </div>
              <button
                type="button"
                className={
                  activePlanWindow?.isCustom
                    ? styles.asbPlanTimeBtnCustom
                    : styles.asbPlanTimeBtn
                }
                disabled={boardPending}
                onClick={openTimeModal}
                aria-label={
                  activePlanWindow
                    ? 'Изменить плановое время смены (' +
                      formatShiftWindowRange(activePlanWindow) +
                      ')'
                    : 'Задать плановое время смены'
                }
                title="Изменить плановое время смены"
              >
                <svg
                  className={styles.asbPlanTimeIcon}
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </svg>
                <span>
                  {activePlanWindow
                    ? formatShiftWindowRange(activePlanWindow)
                    : 'Задать время'}
                </span>
                <svg
                  className={styles.asbPlanTimeEditIcon}
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                </svg>
              </button>
            </div>

            <div
              className={styles.asbTimeMetrics}
              data-cols={activePlanWindow ? '3' : '2'}
              aria-label="Временные показатели смены"
            >
              <div className={styles.asbTimeMetric}>
                <span className={styles.asbTimeMetricLabel}>Идёт смена</span>
                <span className={styles.asbTimeMetricVal} aria-live="off">
                  {nowMs > 0 ? formatDurationMinutes(shiftElapsedMin) : '—'}
                </span>
              </div>

              {showPlanMetric && activePlanWindow && (
                <div
                  className={[
                    styles.asbTimeMetric,
                    styles.asbTimeMetricPlan,
                    isRealOvertime ? styles.asbTimeMetricOvertime : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  title={'Плановая смена: ' + formatShiftWindowRange(activePlanWindow)}
                >
                  <span className={styles.asbTimeMetricLabel}>
                    <span className={styles.asbTimeLabelDesktop}>
                      {isRealOvertime
                        ? 'Сверх плана (до ' + activePlanWindow.endTime + ')'
                        : 'Осталось до ' + activePlanWindow.endTime}
                    </span>
                    <span className={styles.asbTimeLabelMobile}>
                      {isRealOvertime
                        ? 'Сверх ' + activePlanWindow.endTime
                        : 'До ' + activePlanWindow.endTime}
                    </span>
                  </span>
                  <span
                    className={
                      isRealOvertime
                        ? styles.asbTimeMetricValOvertime
                        : styles.asbTimeMetricValAcc
                    }
                    aria-live="off"
                  >
                    {activePlanStatus
                      ? isRealOvertime
                        ? '+' + formatShiftDurationShort(activePlanStatus.overtimeMinutes)
                        : activePlanStatus.remainingMinutes > 0
                          ? formatShiftDurationShort(activePlanStatus.remainingMinutes)
                          : 'пора закрывать'
                      : '—'}
                  </span>
                </div>
              )}

              <div className={styles.asbTimeMetric}>
                <span className={styles.asbTimeMetricLabel}>Открыта</span>
                <span className={styles.asbTimeMetricValMono}>
                  {formatMinskTime(displayShift.started_at)}
                </span>
              </div>
            </div>
          </div>

          <div className={styles.asbHeroActionsSingle}>
            <button
              type="button"
              className={styles.asbCloseShiftBtn}
              disabled={boardPending}
              onClick={() => {
                setAddModalOpen(false);
                setTimeModalOpen(false);
                setCloseModalOpen(true);
              }}
            >
              Закрыть смену
            </button>
          </div>
        </div>

        {/* 3 живые KPI-карточки: мастера, часы, паузы */}
        <div className={styles.asbKpiGrid}>
          <div className={styles.asbKpiCellLive}>
            <span className={styles.asbKpiLabel}>Мастера сейчас</span>
            <span className={styles.asbKpiVal}>
              {workingCount} из {activeCount}
            </span>
            {activeCount > 0 && (
              <div className={styles.asbKpiBar} aria-hidden="true">
                {workSharePct > 0 && (
                  <span
                    className={styles.asbKpiBarWork}
                    style={{ width: workSharePct + '%' }}
                  />
                )}
                {pauseSharePct > 0 && (
                  <span
                    className={styles.asbKpiBarPause}
                    style={{ width: pauseSharePct + '%' }}
                  />
                )}
              </div>
            )}
            <span
              className={
                pausedCount > 0 ? styles.asbKpiSubWarn : styles.asbKpiSub
              }
            >
              {mastersSubLabel}
            </span>
          </div>

          <div className={styles.asbKpiCellLive}>
            <span className={styles.asbKpiLabel}>Часы смены</span>
            <span className={styles.asbKpiVal}>
              {formatHours(totalLiveHours)}
            </span>
            <span className={styles.asbKpiSub}>чистыми без пауз</span>
          </div>

          <div className={styles.asbKpiCellLive}>
            <span className={styles.asbKpiLabel}>Паузы за смену</span>
            <span
              className={
                pausedCount > 0 ? styles.asbKpiValAcc : styles.asbKpiVal
              }
            >
              {totalPauseMinutes === 0
                ? '0 мин'
                : formatDurationMinutes(totalPauseMinutes)}
            </span>
            <span
              className={
                pausedCount > 0 ? styles.asbKpiSubWarn : styles.asbKpiSub
              }
            >
              {pausesSubLabel}
            </span>
          </div>
        </div>
      </section>

      {/* Основная 2-колоночная сетка */}
      <div className={styles.asbGrid}>
        {/* Левая колонка: мастера на смене */}
        <section
          className={styles.asbPanel}
          aria-label="Мастера на смене"
          data-mobile-open={mobileMastersOpen ? 'true' : 'false'}
        >
          <div className={[styles.asbPanelHead, styles.asbMastersHead].join(' ')}>
            <button
              type="button"
              className={styles.asbMastersToggle}
              aria-expanded={isMobileViewport ? mobileMastersOpen : true}
              tabIndex={isMobileViewport ? 0 : -1}
              aria-controls="asb-masters-body"
              onClick={() => {
                if (isMobileViewport) setMobileMastersOpen((v) => !v);
              }}
            >
              <div className={styles.asbMastersTitleCol}>
                <div className={styles.asbMastersTitleRow}>
                  <h2 className={styles.asbPanelTitle}>Мастера на смене</h2>
                  <span className={styles.asbCountBadgeMobile}>
                    {activeCount}
                  </span>
                  <span className={styles.asbMastersChevron} aria-hidden="true">
                    ▾
                  </span>
                  <span className={styles.asbMastersExpandLabel} aria-hidden="true">
                    {mobileMastersOpen ? 'Свернуть' : 'Развернуть'}
                  </span>
                </div>
                <p className={styles.asbPanelSub}>
                  Пауза и возврат в 1 клик · время Минска
                </p>
                {sortedMembers.length > 0 && (
                  <p className={styles.asbMastersNamesMobile}>
                    {sortedMembers
                      .map((mem) => empById.get(mem.employee_id)?.first_name || 'Сотрудник')
                      .join(', ')}
                  </p>
                )}
              </div>
            </button>
            <div className={styles.asbPanelHeadRight}>
              <span className={styles.asbCountPill}>
                {pluralMasters(activeCount)}
              </span>
              <button
                type="button"
                className={styles.asbAddMasterBtn}
                disabled={allAvailableCount === 0}
                title={
                  allAvailableCount === 0
                    ? 'Все активные сотрудники уже на смене'
                    : 'Добавить мастера в текущую смену'
                }
                onClick={() => {
                  setCloseModalOpen(false);
                  setAddModalOpen(true);
                }}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                <span className={styles.asbAddBtnDesktop}>Добавить мастера</span>
                <span className={styles.asbAddBtnMobile}>Добавить</span>
              </button>
            </div>
          </div>

          {sortedMembers.length === 0 ? (
            <p
              id="asb-masters-body"
              className={[styles.asbEmptyTimeline, styles.asbMastersBody].join(' ')}
            >
              Сейчас нет активных мастеров на смене.
            </p>
          ) : (
            <>
            <div className={styles.asbMastersBody}>
              <AbsenceConflictBanner
                items={sortedMembers
                  .map((m) => {
                    const emp = empById.get(m.employee_id);
                    const absence = absenceOnShiftDate.get(m.employee_id);
                    return emp && absence
                      ? { id: emp.id, name: empFullName(emp), absence }
                      : null;
                  })
                  .filter(
                    (x): x is { id: number; name: string; absence: StaffAbsence } =>
                      x !== null,
                  )}
                place="smeny"
              />
            </div>
            <div
              id="asb-masters-body"
              className={[styles.asbMemberGrid, styles.asbMastersBody].join(' ')}
            >
              {sortedMembers.map((m) => {
                const emp = empById.get(m.employee_id);
                const isBrig = m.employee_id === displayShift.brigadier_id;
                const absence = absenceOnShiftDate.get(m.employee_id) ?? null;
                const isPaused = m.activePause !== null;
                const isBusy = Boolean(busyMemberIds[m.id]);
                const { worked, pauses } = liveMemberMinutes(m);
                const curPauseMin = isPaused ? activePauseMinutes(m) : 0;
                const totalMin = worked + pauses;
                const memberWorkPct =
                  totalMin > 0
                    ? Math.round((worked / totalMin) * 100)
                    : isPaused
                      ? 0
                      : 100;
                const memberPausePct =
                  totalMin > 0
                    ? Math.max(0, 100 - memberWorkPct)
                    : isPaused
                      ? 100
                      : 0;
                const menuOpen = openMenuPsId === m.id;

                const cardClasses = [
                  styles.asbMemberCard,
                  isPaused ? styles.asbMemberCardPaused : styles.asbMemberCardWork,
                  absence ? absenceStyles.conflictRow : '',
                ].filter(Boolean).join(' ');

                return (
                  <article key={m.id} className={cardClasses}>
                    <div className={styles.asbMemberTop}>
                      <div className={styles.asbMemberIdentity}>
                        <span
                          className={
                            isBrig
                              ? styles.asbAvatarBrigRing
                              : styles.asbAvatarWrap
                          }
                        >
                          <EmployeeAvatar
                            firstName={emp?.first_name ?? '?'}
                            lastName={emp?.last_name ?? ''}
                            avatarUrl={emp?.avatar_url ?? null}
                            tone={emp ? roleTone(emp.role) : 'master'}
                            size="sm"
                          />
                        </span>
                        <div className={styles.asbMemberText}>
                          <div className={styles.asbMemberName}>
                            {empFullName(emp)}
                          </div>
                          <div className={styles.asbMemberMeta}>
                            {absence ? <AbsenceReasonBadge absence={absence} /> : null}
                            {isBrig && (
                              <span className={styles.asbBrigBadge}>
                                ★ Бригадир
                              </span>
                            )}
                            <span className={styles.asbMemberSince}>
                              {'с ' + formatMinskTime(m.started_at)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <span
                        className={
                          isPaused ? styles.asbStatePause : styles.asbStateWork
                        }
                      >
                        <span
                          className={styles.asbStateDot}
                          aria-hidden="true"
                        />
                        {isPaused
                          ? curPauseMin > 0
                            ? 'Пауза ' + curPauseMin + 'м'
                            : 'На паузе'
                          : 'В работе'}
                      </span>
                    </div>

                    <div className={styles.asbMemberFoot}>
                    {/* Воздушная строка времени + тонкий прогресс-бар работа/пауза */}
                    <div className={styles.asbMetricsBlock}>
                      <div className={styles.asbTimeRow}>
                        <div className={styles.asbMetricItem}>
                          <span className={styles.asbTimeLabel}>Чистыми</span>
                          <span className={styles.asbTimeVal}>
                            {formatDurationMinutes(worked)}
                          </span>
                        </div>
                        <div className={styles.asbMetricItemRight}>
                          <span className={styles.asbTimeLabel}>Паузы</span>
                          <span
                            className={
                              pauses > 0 || isPaused
                                ? styles.asbTimeValAcc
                                : styles.asbTimeValMuted
                            }
                          >
                            {pauses > 0
                              ? formatDurationMinutes(pauses)
                              : isPaused
                                ? 'сейчас'
                                : '0 мин'}
                          </span>
                        </div>
                      </div>
                      <div className={styles.asbRatioBar} aria-hidden="true">
                        {memberWorkPct > 0 && (
                          <span
                            className={styles.asbRatioWork}
                            style={{ width: memberWorkPct + '%' }}
                          />
                        )}
                        {memberPausePct > 0 && (
                          <span
                            className={styles.asbRatioPause}
                            style={{ width: memberPausePct + '%' }}
                          />
                        )}
                      </div>
                    </div>

                    <div className={styles.asbMemberActions}>
                      <button
                        type="button"
                        className={
                          isPaused ? styles.asbResumeBtn : styles.asbPauseBtn
                        }
                        aria-busy={isBusy || undefined}
                        disabled={isBusy}
                        onClick={() => handlePauseToggle(m)}
                      >
                        {isBusy && (
                          <span
                            className={styles.asbSpinner}
                            aria-hidden="true"
                          />
                        )}
                        <span className={styles.asbBtnLabelDesktop}>
                          {isPaused ? '▶ Вернуть в работу' : 'На паузу'}
                        </span>
                        <span className={styles.asbBtnLabelMobile}>
                          {isPaused ? '▶ Вернуть' : 'На паузу'}
                        </span>
                      </button>

                      <div
                        className={styles.asbMoreWrap}
                        ref={menuOpen ? menuWrapRef : null}
                      >
                        <button
                          type="button"
                          className={styles.asbMoreBtn}
                          aria-label={'Действия для ' + empFullName(emp)}
                          aria-haspopup="menu"
                          aria-expanded={menuOpen}
                          disabled={boardPending}
                          onClick={() =>
                            setOpenMenuPsId((cur) =>
                              cur === m.id ? null : m.id,
                            )
                          }
                        >
                          ⋯
                        </button>
                        {menuOpen && (
                          <div className={styles.asbDropdown} role="menu">
                            {!isBrig && (
                              <button
                                type="button"
                                role="menuitem"
                                className={styles.asbDropdownItem}
                                onClick={() =>
                                  handleMakeBrigadier(m.employee_id)
                                }
                              >
                                ★ Сделать бригадиром
                              </button>
                            )}
                            <button
                              type="button"
                              role="menuitem"
                              className={styles.asbDropdownItem}
                              disabled={isBrig}
                              title={
                                isBrig
                                  ? 'Сначала передайте роль бригадира другому мастеру'
                                  : undefined
                              }
                              onClick={() => handleCloseMember(m)}
                            >
                              Завершить выход
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                    {absence ? (
                      <div className={styles.asbMemberActions}>
                        {isBrig ? (
                          <span className={absenceStyles.unavailableLabel}>
                            Сначала передайте роль бригадира
                          </span>
                        ) : (
                          <button
                            type="button"
                            className={absenceStyles.removeBtn}
                            disabled={boardPending}
                            onClick={() => handleCloseMember(m)}
                          >
                            Убрать из смены
                          </button>
                        )}
                      </div>
                    ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
            </>
          )}
        </section>

        {/* Правая колонка: спокойные блоки контекста — Сводка + Таймлайн */}
        <aside className={styles.asbSideCol}>
          <section
            className={[styles.asbSidePanel, styles.asbLoadPanel].join(' ')}
            aria-label="Загрузка постов сегодня"
          >
            <div className={styles.asbLoadHead}>
              <div className={styles.asbLoadHeadTitleWrap}>
                <h2 className={styles.asbPanelTitle}>Загрузка постов</h2>
                <span
                  className={styles.asbLoadBadge}
                  data-level={postsLoad.loadLevel}
                >
                  <span className={styles.asbLoadBadgeDot} aria-hidden="true" />
                  <span className={styles.asbLoadBadgeText}>
                    {postsLoad.loadLevelLabel}
                  </span>
                  <span className={styles.asbLoadBadgeSep} aria-hidden="true">
                    ·
                  </span>
                  <strong className={styles.asbLoadBadgePct}>
                    {postsLoad.loadPercent}%
                  </strong>
                </span>
              </div>
              <Link href="/" className={styles.asbLoadLink}>
                Сегодня →
              </Link>
            </div>

            {postsLoad.isDayOff ? (
              <div className={styles.asbLoadNote}>
                По графику сегодня выходной — слоты записи не открыты.
              </div>
            ) : (
              <>
                <div className={styles.asbLoadMeterBlock}>
                  <div
                    className={styles.asbLoadBarTrack}
                    role="progressbar"
                    aria-label="Загрузка постов за сегодня"
                    aria-valuenow={postsLoad.loadPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <span
                      className={styles.asbLoadBarFill}
                      data-level={postsLoad.loadLevel}
                      style={{ width: postsLoad.loadPercent + '%' }}
                    />
                  </div>

                  <div className={styles.asbLoadStats}>
                    <span className={styles.asbLoadStat}>
                      Занято{' '}
                      <strong className={styles.asbLoadStatVal}>
                        {postsLoad.bookedSlots} из {postsLoad.totalSlots}{' '}
                        {pluralSlots(postsLoad.totalSlots)}
                      </strong>
                    </span>
                    <span className={styles.asbLoadStat}>
                      Свободно{' '}
                      <strong
                        className={
                          postsLoad.freeSlots > 0
                            ? styles.asbLoadStatValOk
                            : styles.asbLoadStatVal
                        }
                      >
                        {postsLoad.freeSlots} {pluralSlots(postsLoad.freeSlots)}
                      </strong>
                    </span>
                    <span className={styles.asbLoadStat}>
                      Впереди{' '}
                      <strong
                        className={
                          postsLoad.upcomingBookingsCount > 0
                            ? styles.asbLoadStatValAcc
                            : styles.asbLoadStatVal
                        }
                      >
                        {postsLoad.upcomingBookingsCount} зап.
                      </strong>
                    </span>
                  </div>
                </div>

                <div className={styles.asbSlotsSection}>
                  <div className={styles.asbSlotsHead}>
                    <span className={styles.asbSlotsCaption}>
                      {postsLoad.showingEndedSlots
                        ? 'День завершён · последние окна'
                        : 'Ближайшие окна'}
                    </span>
                    {postsLoad.workHoursLabel && (
                      <span className={styles.asbSlotsMeta}>
                        {postsLoad.postsCount} пост. · {postsLoad.workHoursLabel}
                      </span>
                    )}
                  </div>

                  {postsLoad.upcomingSlots.length === 0 ? (
                    <div className={styles.asbLoadNote}>
                      На сегодня слоты не настроены.
                    </div>
                  ) : (
                    <div className={styles.asbSlotsGrid}>
                      {postsLoad.upcomingSlots.map((slot) => {
                        const freeInSlot = Math.max(0, slot.capacity - slot.booked);
                        const statusText =
                          slot.status === 'free'
                            ? 'Свободно'
                            : slot.status === 'full'
                              ? 'Мест нет'
                              : 'Свободно ' + freeInSlot;
                        const capBadge = slot.booked + '/' + slot.capacity;
                        const segTotal = Math.min(Math.max(slot.capacity, 1), 8);
                        const segFilled =
                          slot.status === 'full'
                            ? segTotal
                            : slot.capacity > 0
                              ? Math.min(
                                  segTotal,
                                  Math.round((slot.booked / slot.capacity) * segTotal),
                                )
                              : 0;
                        return (
                          <div
                            key={slot.time}
                            className={styles.asbSlotChip}
                            data-status={slot.status}
                            title={
                              slot.hint
                                ? slot.time + ' — ' + statusText + ' (' + slot.hint + ')'
                                : slot.time + ' — ' + statusText
                            }
                          >
                            <div className={styles.asbSlotTop}>
                              <span className={styles.asbSlotTime}>
                                {slot.time}
                              </span>
                              <span className={styles.asbSlotCap}>
                                {capBadge}
                              </span>
                            </div>
                            <span className={styles.asbSlotStatus}>
                              {statusText}
                            </span>
                            {slot.hint && (
                              <span className={styles.asbSlotHint}>
                                {slot.hint}
                              </span>
                            )}
                            <span
                              className={styles.asbSlotSegments}
                              aria-hidden="true"
                            >
                              {Array.from({ length: segTotal }, (_, i) => (
                                <span
                                  key={i}
                                  className={styles.asbSlotSeg}
                                  data-filled={i < segFilled ? 'true' : 'false'}
                                />
                              ))}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {postsLoad.bookedSlots === 0 && !postsLoad.fallback && (
                  <div className={styles.asbLoadSubtleNote}>
                    {formatFreePostsNote(postsLoad.postsCount)}
                  </div>
                )}

                {postsLoad.fallback && (
                  <div className={styles.asbLoadSubtleNote}>
                    Не удалось загрузить записи из базы — показана сетка по настройкам.
                  </div>
                )}
              </>
            )}
          </section>

          <section className={styles.asbSidePanel} aria-label="Лента смены">
            <div className={styles.asbPanelHead}>
              <div>
                <h2 className={styles.asbPanelTitle}>Лента смены</h2>
                <p className={styles.asbPanelSub}>
                  Реальные события из базы за смену
                </p>
              </div>
              <span className={styles.asbCountPill}>{timeline.length}</span>
            </div>

            {timeline.length === 0 ? (
              <p className={styles.asbEmptyTimeline}>Событий пока нет.</p>
            ) : (
              <ol className={styles.asbTimeline}>
                {timeline.map((ev) => (
                  <li key={ev.id} className={styles.asbTimelineItem}>
                    <span
                      className={styles.asbTimelineDot}
                      data-tone={ev.tone}
                      aria-hidden="true"
                    />
                    <div className={styles.asbTimelineBody}>
                      <div className={styles.asbTimelineTitle}>{ev.title}</div>
                      {ev.detail && (
                        <div className={styles.asbTimelineDetail}>{ev.detail}</div>
                      )}
                    </div>
                    <time className={styles.asbTimelineTime} dateTime={ev.at}>
                      {formatMinskTime(ev.at)}
                    </time>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </aside>
      </div>

      {/* Правая выезжающая шторка добавления мастера */}
      {addModalOpen && (
        <div
          className={styles.asbDrawerOverlay}
          role="dialog"
          aria-modal="true"
          aria-label="Добавить мастера в смену"
        >
          <button
            type="button"
            className={styles.asbDrawerBackdrop}
            aria-label="Закрыть"
            onClick={() => setAddModalOpen(false)}
          />
          <aside
            ref={addDrawerPanelRef}
            tabIndex={-1}
            className={styles.asbDrawerPanel}
          >
            <div className={styles.asbDrawerHead}>
              <div>
                <h2 className={styles.asbDrawerTitle}>Добавить мастера в смену</h2>
                <p className={styles.asbDrawerSub}>
                  Свободны сейчас: {allAvailableCount}
                </p>
              </div>
              <button
                type="button"
                className={styles.asbModalClose}
                aria-label="Закрыть"
                onClick={() => setAddModalOpen(false)}
              >
                ×
              </button>
            </div>

            <div className={styles.asbDrawerSearchWrap}>
              <input
                type="search"
                aria-label="Поиск сотрудника по имени или телефону"
                className={styles.asbSearchInput}
                placeholder="Поиск по имени или телефону…"
                value={addQuery}
                onChange={(e) => setAddQuery(e.target.value)}
                autoFocus
              />
            </div>

            <div className={styles.asbDrawerBody}>
              {candidates.length === 0 ? (
                <div className={styles.asbModalEmpty}>
                  {addQuery.trim()
                    ? 'Никого не нашли по запросу.'
                    : 'Все активные сотрудники уже на смене.'}
                </div>
              ) : (
                <div className={styles.asbDrawerList}>
                  {candidates.map((emp) => {
                    const isAddingThis = addingEmpId === emp.id;
                    const absence = absenceOnShiftDate.get(emp.id) ?? null;
                    return (
                      <div
                        key={emp.id}
                        className={
                          absence
                            ? styles.asbCandRow + ' ' + absenceStyles.unavailableRow
                            : styles.asbCandRow
                        }
                      >
                        <div
                          className={
                            absence
                              ? styles.asbCandInfo + ' ' + absenceStyles.unavailableDim
                              : styles.asbCandInfo
                          }
                        >
                          <EmployeeAvatar
                            firstName={emp.first_name}
                            lastName={emp.last_name}
                            avatarUrl={emp.avatar_url}
                            tone={roleTone(emp.role)}
                            size="sm"
                          />
                          <div className={styles.asbCandText}>
                            <span className={styles.asbCandName}>
                              {empFullName(emp)}
                            </span>
                            <span className={styles.asbCandMeta}>
                              {emp.role === 'мастер' ? 'Мастер' : emp.role}
                            </span>
                            {absence ? <AbsenceReasonBadge absence={absence} /> : null}
                          </div>
                        </div>
                        {absence ? (
                          <span className={absenceStyles.unavailableLabel}>Недоступен</span>
                        ) : (
                        <button
                          type="button"
                          className={styles.asbCandAddBtn}
                          disabled={boardPending || addingEmpId !== null}
                          onClick={() => handleAddMember(emp.id)}
                        >
                          {isAddingThis && (
                            <span
                              className={styles.asbSpinner}
                              aria-hidden="true"
                            />
                          )}
                          <span>{isAddingThis ? 'Добавляем…' : '+ Добавить'}</span>
                        </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className={styles.asbDrawerFoot}>
              <button
                type="button"
                className={styles.asbDrawerDoneBtn}
                onClick={() => setAddModalOpen(false)}
              >
                Готово
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Шторка редактирования планового времени смены */}
      {timeModalOpen && (
        <div
          className={styles.asbTimeDrawerOverlay}
          role="dialog"
          aria-modal="true"
          aria-label="Время смены"
        >
          <button
            type="button"
            className={styles.asbDrawerBackdrop}
            aria-label="Закрыть"
            disabled={boardPending}
            onClick={() => {
              if (!boardPending) setTimeModalOpen(false);
            }}
          />
          <aside
            ref={timeDrawerPanelRef}
            tabIndex={-1}
            className={styles.asbTimeDrawerPanel}
          >
            <div className={styles.asbDrawerHead}>
              <div>
                <h2 className={styles.asbDrawerTitle}>Время смены</h2>
                <p className={styles.asbDrawerSub}>
                  {defaultPlanWindow
                    ? 'По умолчанию: ' + formatShiftWindowRange(defaultPlanWindow)
                    : 'Плановое окно на сегодня'}
                </p>
              </div>
              <button
                type="button"
                className={styles.asbModalClose}
                aria-label="Закрыть"
                disabled={boardPending}
                onClick={() => {
                  if (!boardPending) setTimeModalOpen(false);
                }}
              >
                ×
              </button>
            </div>

            <div className={styles.asbTimeDrawerBody}>
              <div className={styles.asbTimeFieldsGrid}>
                <div className={styles.asbTimeField}>
                  <label
                    className={styles.asbTimeFieldLabel}
                    htmlFor="asb-plan-start-time"
                  >
                    Начало смены
                  </label>
                  <TimeSelect
                    id="asb-plan-start-time"
                    value={draftStartTime}
                    options={timeChoices(draftStartTime)}
                    onChange={setDraftStartTime}
                    ariaLabel="Начало смены"
                  />
                </div>
                <div className={styles.asbTimeField}>
                  <label
                    className={styles.asbTimeFieldLabel}
                    htmlFor="asb-plan-end-time"
                  >
                    Окончание смены
                  </label>
                  <TimeSelect
                    id="asb-plan-end-time"
                    value={draftEndTime}
                    options={timeChoices(draftEndTime)}
                    onChange={setDraftEndTime}
                    ariaLabel="Окончание смены"
                  />
                </div>
              </div>

              <div className={styles.asbTimeQuickSection}>
                <span className={styles.asbTimeFieldLabel}>
                  Быстро изменить окончание
                </span>
                <div className={styles.asbTimeQuickRow}>
                  <button
                    type="button"
                    className={styles.asbTimeQuickChip}
                    disabled={boardPending || !canAdjustDraftEnd(-60)}
                    onClick={() => adjustDraftEnd(-60)}
                  >
                    −1 ч
                  </button>
                  <button
                    type="button"
                    className={styles.asbTimeQuickChip}
                    disabled={boardPending || !canAdjustDraftEnd(-30)}
                    onClick={() => adjustDraftEnd(-30)}
                  >
                    −30 мин
                  </button>
                  <button
                    type="button"
                    className={styles.asbTimeQuickChip}
                    disabled={boardPending || !canAdjustDraftEnd(30)}
                    onClick={() => adjustDraftEnd(30)}
                  >
                    +30 мин
                  </button>
                  <button
                    type="button"
                    className={styles.asbTimeQuickChip}
                    disabled={boardPending || !canAdjustDraftEnd(60)}
                    onClick={() => adjustDraftEnd(60)}
                  >
                    +1 ч
                  </button>
                  {defaultPlanWindow &&
                    (draftStartTime !== defaultPlanWindow.startTime ||
                      draftEndTime !== defaultPlanWindow.endTime) && (
                      <button
                        type="button"
                        className={styles.asbTimeQuickReset}
                        disabled={boardPending}
                        onClick={() => {
                          setDraftStartTime(defaultPlanWindow.startTime);
                          setDraftEndTime(defaultPlanWindow.endTime);
                        }}
                      >
                        По умолчанию ({formatShiftWindowRange(defaultPlanWindow)})
                      </button>
                    )}
                </div>
              </div>

              {isDraftTimeValid ? (
                <div className={styles.asbTimePreviewCard}>
                  <div className={styles.asbTimePreviewTop}>
                    <span className={styles.asbTimePreviewRange}>
                      {draftStartTime}–{draftEndTime}
                    </span>
                    <span className={styles.asbTimePreviewDur}>
                      {formatShiftDurationShort(draftDurationMin)}
                    </span>
                  </div>
                  {draftPlanStatus && (
                    <span
                      className={
                        draftPlanStatus.isOvertime
                          ? styles.asbTimePreviewHintWarn
                          : styles.asbTimePreviewHint
                      }
                    >
                      {draftPlanStatus.label}
                    </span>
                  )}
                </div>
              ) : (
                <div className={styles.asbTimeErrorBox} role="alert">
                  Время окончания должно быть позже времени начала.
                </div>
              )}
            </div>

            <div className={styles.asbCloseDrawerFoot}>
              <button
                type="button"
                className={styles.asbCloseCancelBtn}
                disabled={boardPending}
                onClick={() => setTimeModalOpen(false)}
              >
                Отмена
              </button>
              <button
                type="button"
                className={styles.asbTimeSaveBtn}
                disabled={boardPending || !isDraftTimeValid || !isDraftTimeChanged}
                onClick={handleSaveShiftTimes}
              >
                {boardPending && (
                  <span className={styles.asbSpinner} aria-hidden="true" />
                )}
                <span>{boardPending ? 'Сохраняю…' : 'Сохранить'}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Правая шторка итогов и закрытия смены */}
      {closeModalOpen && (
        <div
          className={styles.asbCloseDrawerOverlay}
          role="dialog"
          aria-modal="true"
          aria-label="Закрыть смену"
        >
          <button
            type="button"
            className={styles.asbDrawerBackdrop}
            aria-label="Закрыть"
            disabled={boardPending}
            onClick={() => {
              if (!boardPending) setCloseModalOpen(false);
            }}
          />
          <aside
            ref={closeDrawerPanelRef}
            tabIndex={-1}
            className={styles.asbCloseDrawerPanel}
          >
            <div className={styles.asbDrawerHead}>
              <div>
                <h2 className={styles.asbDrawerTitle}>Закрыть смену</h2>
                <p className={styles.asbDrawerSub}>{closeDrawerSub}</p>
              </div>
              <button
                type="button"
                className={styles.asbModalClose}
                aria-label="Закрыть"
                disabled={boardPending}
                onClick={() => {
                  if (!boardPending) setCloseModalOpen(false);
                }}
              >
                ×
              </button>
            </div>

            <div className={styles.asbCloseDrawerBody}>
              <div className={styles.asbCloseSummaryGrid} aria-label="Итоги смены">
                <div className={styles.asbCloseSummaryCard}>
                  <span className={styles.asbCloseSummaryLabel}>Интервал</span>
                  <span className={styles.asbCloseSummaryValue}>
                    {formatMinskTime(displayShift.started_at)}
                    {' – '}
                    {nowMs > 0
                      ? formatMinskTime(new Date(nowMs).toISOString())
                      : '…'}
                  </span>
                  <span className={styles.asbCloseSummaryHint}>
                    {nowMs > 0 ? formatDurationMinutes(shiftElapsedMin) : '—'}
                  </span>
                  {earlyCloseHint && (
                    <span className={styles.asbCloseEarlyHint}>{earlyCloseHint}</span>
                  )}
                </div>

                <div className={styles.asbCloseSummaryCard}>
                  <span className={styles.asbCloseSummaryLabel}>Чистыми в табель</span>
                  <span className={styles.asbCloseSummaryValueAcc}>
                    {formatHours(totalLiveHours)}
                  </span>
                </div>

                <div className={styles.asbCloseSummaryCard}>
                  <span className={styles.asbCloseSummaryLabel}>Паузы</span>
                  <span className={styles.asbCloseSummaryValue}>
                    {totalPauseMinutes > 0
                      ? formatDurationMinutes(totalPauseMinutes)
                      : 'Без пауз'}
                  </span>
                </div>

                <div className={styles.asbCloseSummaryCard}>
                  <span className={styles.asbCloseSummaryLabel}>Мастера</span>
                  <span className={styles.asbCloseSummaryValue}>
                    {activeCount}/{displayShift.members.length}
                  </span>
                  <span className={styles.asbCloseSummaryHint}>
                    активных / всего
                  </span>
                </div>
              </div>

              {activeCount > 0 && (
                <div
                  className={[
                    styles.asbCloseAutoNote,
                    pausedCount > 0 ? styles.asbCloseAutoNoteWarn : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  При закрытии автоматически завершатся активные выходы (
                  {activeCount})
                  {pausedCount > 0
                    ? ' и открытые паузы (' + pausedCount + ')'
                    : ''}
                  .
                </div>
              )}

              <div className={styles.asbCloseSection}>
                <h3 className={styles.asbCloseSectionTitle}>В табель по мастерам</h3>
                <div className={styles.asbCloseMemberList}>
                  {closeTallyMembers.map((m) => {
                    const emp = empById.get(m.employee_id);
                    const mins = liveMemberMinutes(m);
                    const isBrigadier =
                      m.employee_id === displayShift.brigadier_id;
                    const isDone = m.ended_at !== null;
                    const isPaused = !isDone && m.activePause !== null;
                    return (
                      <div key={m.id} className={styles.asbCloseMemberRow}>
                        <div className={styles.asbCloseMemberLeft}>
                          <EmployeeAvatar
                            firstName={emp?.first_name ?? '?'}
                            lastName={emp?.last_name ?? null}
                            avatarUrl={emp?.avatar_url ?? null}
                            tone={roleTone(emp?.role ?? 'мастер')}
                            size="xs"
                          />
                          <div className={styles.asbCloseMemberText}>
                            <span className={styles.asbCloseMemberName}>
                              {empFullName(emp)}
                              {isBrigadier && (
                                <span
                                  className={styles.asbCloseMemberStar}
                                  aria-label="Бригадир"
                                >
                                  ★
                                </span>
                              )}
                            </span>
                            {(isDone || isPaused) && (
                              <span
                                className={
                                  isPaused
                                    ? styles.asbCloseMemberBadgePause
                                    : styles.asbCloseMemberBadgeDone
                                }
                              >
                                {isPaused ? 'На паузе' : 'Завершён'}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className={styles.asbCloseMemberStats}>
                          <span className={styles.asbCloseMemberHours}>
                            {formatDurationMinutes(mins.worked)}
                          </span>
                          {mins.pauses > 0 && (
                            <span className={styles.asbCloseMemberPauses}>
                              пауза {formatDurationMinutes(mins.pauses)}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className={styles.asbCloseSection}>
                <label
                  className={styles.asbCloseNoteLabel}
                  htmlFor="asb-close-note"
                >
                  Итоговая заметка (необязательно)
                </label>
                <textarea
                  id="asb-close-note"
                  className={styles.asbCloseNoteInput}
                  rows={3}
                  maxLength={300}
                  placeholder="Например: задержались на выдаче авто"
                  value={closeNote}
                  onChange={(e) => setCloseNote(e.target.value)}
                  disabled={boardPending}
                />
              </div>
            </div>

            <div className={styles.asbCloseDrawerFoot}>
              <button
                type="button"
                className={styles.asbCloseCancelBtn}
                disabled={boardPending}
                onClick={() => setCloseModalOpen(false)}
              >
                Отмена
              </button>
              <button
                type="button"
                className={styles.asbCloseConfirmBtn}
                disabled={boardPending}
                onClick={handleConfirmCloseShift}
              >
                {boardPending && (
                  <span className={styles.asbSpinner} aria-hidden="true" />
                )}
                <span>{boardPending ? 'Закрываю…' : 'Закрыть смену'}</span>
              </button>
            </div>
            {canCancelTestShift && (
              <div className={styles.asbCloseDiscardWrap}>
                <button
                  type="button"
                  className={styles.asbCloseDiscardBtn}
                  disabled={boardPending}
                  onClick={handleCancelShift}
                >
                  Отменить смену (не сохранять в историю)
                </button>
              </div>
            )}
          </aside>
        </div>
      )}

    </div>
  );
}

