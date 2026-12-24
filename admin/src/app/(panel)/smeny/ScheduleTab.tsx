'use client';

import Link from 'next/link';
import { AdminIcon } from '@/components/AdminIcons';
import { useEffect, useId, useMemo, useRef, useState, useTransition } from 'react';
import type { CSSProperties } from 'react';
import { useToast } from '@/components/ToastProvider';
import type { EmployeeRecord } from '@/lib/employees-store';
import type { BrigadeRecord } from '@/lib/brigades-store';
import type { ShiftRecord } from '@/lib/shifts-store';
import type {
  SchedulePattern,
  ShiftScheduleEntry,
} from '@/lib/shift-schedule-store';
import { EmployeeAvatar } from '../brigady/EmployeeAvatar';
import { digitsOnly } from '@/lib/phone';
import {
  applySchedulePatternAction,
  clearScheduleDayAction,
  clearScheduleRangeAction,
  copyPreviousMonthScheduleAction,
  fetchScheduleMonthAction,
  saveScheduleDayAction,
  type ScheduleMonthResult,
} from './actions';
import { empFullName, formatDurationMinutes, formatHours, formatMinskTime, pluralMasters, roleTone, formatMonthTitle, shiftMonth, shiftDurationHours } from './smeny-helpers';
import {
  formatShiftDurationShort,
  formatShiftWindowRange,
  getDefaultShiftWindowForDate,
  parseShiftTimeMinutes,
  resolvePlannedShiftWindow,
} from '@/lib/shift-hours';
import { timeChoices } from '@/lib/hours';
import { TimeSelect } from '@/components/TimeSelect';
import timeStyles from '../grafik/grafik-time.module.css';
import {
  buildMonthPickerGrid,
  monthBounds,
  formatWeekDayLabel,
  formatWeekRangeTitle,
  formatWeekRangeTitleCompact,
  mondayOfIso,
  MONTHS_NOM_SHORT,
  primaryMonthOfWeek,
  shiftIsoDate,
  shiftMonthYm,
  shiftWeekStart,
  stoWeekdayFromIso,
  weekDaysFrom,
} from '@/lib/smeny-week';
import styles from './smeny.module.css';

function normalizeTelegramUsername(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let s = raw.trim();
  s = s.replace(/^https?:\/\/(?:www\.)?(?:t\.me|telegram\.me)\//i, '');
  s = s.replace(/^(?:t\.me|telegram\.me)\//i, '');
  s = s.replace(/^@+/, '').split(/[/?#]/)[0]?.trim() ?? '';
  return s ? s : null;
}

export type ScheduleCalendarChrome = {
  monthLabel: string;
  monthAssignedCount: number;
  clearableCount: number;
  isPastMonth: boolean;
  isCurrentMonth: boolean;
  patternOpen: boolean;
  clearConfirm: boolean;
  pending: boolean;
  openFill: () => void;
  closeFill: () => void;
  requestClear: () => void;
  cancelClear: () => void;
  confirmClear: () => void;
};

interface ScheduleTabProps {
  initialMonth: string; // YYYY-MM
  ssrMonth?: string; // YYYY-MM, для которого переданы initialEntries
  todayDate: string; // YYYY-MM-DD (Europe/Minsk)
  initialSelectedDay: string | null;
  initialEntries: ShiftScheduleEntry[];
  brigades: BrigadeRecord[];
  employees: EmployeeRecord[];
  history: ShiftRecord[];
  hasActiveShift: boolean;
  activeShift?: ShiftRecord | null;
  nowMs?: number;
  /** Рабочие дни СТО: 1=Пн … 7=Вс */
  workingDays?: number[];
  /** Общие часы работы сервиса из service_settings.work_hours */
  workHoursRaw?: string | null;
  onMonthDayUrlChange: (month: string, day: string | null) => void;
  onTodayScheduleChange: (entry: ShiftScheduleEntry | null) => void;
  onOpenTodayFromPlan: (entry: ShiftScheduleEntry) => void;
  onManageActiveShift?: () => void;
  onOpenHistoryShift?: (shiftId: number | null) => void;
  onCalendarChromeChange?: (chrome: ScheduleCalendarChrome | null) => void;
}

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

const DEFAULT_WORKING_DAYS: number[] = [1, 2, 3, 4, 5, 6, 7];

/** Запасное окно смены, если у дня нет графика (например, выходной СТО). */
const FALLBACK_SHIFT_START = '09:00';
const FALLBACK_SHIFT_END = '20:00';

interface BrigadeTheme {
  dot: string;
  bg: string;
  border: string;
  text: string;
}

const BRIGADE_THEMES: BrigadeTheme[] = [
  {
    dot: '#f5c542',
    bg: 'rgba(245, 197, 66, 0.13)',
    border: 'rgba(245, 197, 66, 0.36)',
    text: '#fde68a',
  },
  {
    dot: '#60a5fa',
    bg: 'rgba(96, 165, 250, 0.13)',
    border: 'rgba(96, 165, 250, 0.36)',
    text: '#bfdbfe',
  },
  {
    dot: '#34d399',
    bg: 'rgba(52, 211, 153, 0.13)',
    border: 'rgba(52, 211, 153, 0.36)',
    text: '#a7f3d0',
  },
  {
    dot: '#c084fc',
    bg: 'rgba(192, 132, 252, 0.13)',
    border: 'rgba(192, 132, 252, 0.36)',
    text: '#e9d5ff',
  },
  {
    dot: '#38bdf8',
    bg: 'rgba(56, 189, 248, 0.13)',
    border: 'rgba(56, 189, 248, 0.36)',
    text: '#bae6fd',
  },
  {
    dot: '#fb923c',
    bg: 'rgba(251, 146, 60, 0.13)',
    border: 'rgba(251, 146, 60, 0.36)',
    text: '#fed7aa',
  },
];


function parseMonth(ym: string): { year: number; month: number } {
  const [y, m] = ym.split('-').map(Number);
  return { year: y, month: m };
}

function formatDayHeading(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12));
  const raw = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(dt);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function normalizeWorkingDays(raw: number[] | undefined): number[] {
  const cleaned = [...new Set((raw ?? []).map(Number).filter((n) => n >= 1 && n <= 7))].sort(
    (a, b) => a - b,
  );
  return cleaned.length > 0 ? cleaned : DEFAULT_WORKING_DAYS;
}


function defaultPatternStart(monthYm: string, today: string, monthFirst: string): string {
  if (monthYm === today.slice(0, 7) && today >= monthFirst) return today;
  return monthFirst;
}

interface CalendarCell {
  isoDate: string;
  dayNum: number;
  inCurrentMonth: boolean;
}

function buildMonthGrid(ym: string): CalendarCell[] {
  const { year, month } = parseMonth(ym);
  const firstDt = new Date(Date.UTC(year, month - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const startOffset = (firstDt.getUTCDay() + 6) % 7; // Mon=0..Sun=6

  const cells: CalendarCell[] = [];
  const prevDays = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();
  const prevYm = shiftMonth(ym, -1);
  for (let i = startOffset - 1; i >= 0; i--) {
    const d = prevDays - i;
    cells.push({
      isoDate: prevYm + '-' + String(d).padStart(2, '0'),
      dayNum: d,
      inCurrentMonth: false,
    });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      isoDate: ym + '-' + String(d).padStart(2, '0'),
      dayNum: d,
      inCurrentMonth: true,
    });
  }
  const nextYm = shiftMonth(ym, 1);
  let nextDay = 1;
  while (cells.length % 7 !== 0) {
    cells.push({
      isoDate: nextYm + '-' + String(nextDay).padStart(2, '0'),
      dayNum: nextDay,
      inCurrentMonth: false,
    });
    nextDay += 1;
  }
  return cells;
}

export function ScheduleTab({
  initialMonth,
  ssrMonth,
  todayDate,
  initialSelectedDay,
  initialEntries,
  brigades,
  employees,
  history,
  hasActiveShift,
  activeShift = null,
  nowMs = 0,
  workingDays: workingDaysProp,
  workHoursRaw = null,
  onMonthDayUrlChange,
  onTodayScheduleChange,
  onOpenTodayFromPlan,
  onManageActiveShift,
  onOpenHistoryShift,
  onCalendarChromeChange,
}: ScheduleTabProps) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [loadingMonth, setLoadingMonth] = useState(false);

  const [month, setMonth] = useState(initialMonth);
  const [entriesMap, setEntriesMap] = useState<Record<string, ShiftScheduleEntry>>(() => {
    const map: Record<string, ShiftScheduleEntry> = {};
    for (const e of initialEntries) map[e.workDate] = e;
    return map;
  });

  // По умолчанию ни один день не открыт — спокойный полноширинный календарь
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [weekStart, setWeekStart] = useState<string>(() => {
    const seed =
      initialSelectedDay && initialSelectedDay.startsWith(initialMonth + '-')
        ? initialSelectedDay
        : initialMonth === todayDate.slice(0, 7)
          ? todayDate
          : monthBounds(initialMonth).first;
    return mondayOfIso(seed);
  });
  const [weekPickerOpen, setWeekPickerOpen] = useState(false);
  const [pickerMonth, setPickerMonth] = useState<string>(() =>
    primaryMonthOfWeek(
      initialSelectedDay && initialSelectedDay.startsWith(initialMonth + '-')
        ? mondayOfIso(initialSelectedDay)
        : mondayOfIso(
            initialMonth === todayDate.slice(0, 7)
              ? todayDate
              : monthBounds(initialMonth).first,
          ),
    ),
  );
  const weekPickerRef = useRef<HTMLDivElement | null>(null);
  const dayDrawerPanelRef = useRef<HTMLElement | null>(null);
  const patternDrawerPanelRef = useRef<HTMLElement | null>(null);
  const leaveConfirmCardRef = useRef<HTMLDivElement | null>(null);
  const lastFocusedBeforeDialogRef = useRef<HTMLElement | null>(null);
  const wasAnyDialogOpenRef = useRef(false);

  // Редактор открытого дня
  const [dayMode, setDayMode] = useState<'none' | 'brigade' | 'manual' | 'dayoff'>('none');
  const [dayBrigadeId, setDayBrigadeId] = useState<number | null>(null);
  const [dayMemberIds, setDayMemberIds] = useState<number[]>([]);
  const [dayBrigadierId, setDayBrigadierId] = useState<number | null>(null);
  const [dayNote, setDayNote] = useState('');
  const [dayPlannedStart, setDayPlannedStart] = useState<string | null>(null);
  const [dayPlannedEnd, setDayPlannedEnd] = useState<string | null>(null);
  const [manualNotice, setManualNotice] = useState<string | null>(null);
  /** overview = просмотр плана; edit = настройки дня; manual = состав вручную; note = заметка */
  const [drawerPanel, setDrawerPanel] = useState<'overview' | 'edit' | 'manual' | 'note'>('edit');
  const [manualReturnTo, setManualReturnTo] = useState<'overview' | 'edit'>('edit');
  const [manualFromAdjust, setManualFromAdjust] = useState(false);
  const [inspectEmployeeId, setInspectEmployeeId] = useState<number | null>(null);
  const [clearDayConfirm, setClearDayConfirm] = useState(false);
  const workingDays = useMemo(
    () => normalizeWorkingDays(workingDaysProp),
    [workingDaysProp],
  );
  const workingDaysSet = useMemo(() => new Set(workingDays), [workingDays]);

  // Инлайн-панель автозаполнения по схеме
  const bounds = useMemo(() => monthBounds(month), [month]);
  const [patternBarOpen, setPatternBarOpen] = useState(false);
  const [pattern, setPattern] = useState<SchedulePattern>('5/2');
  const [primaryBrigadeId, setPrimaryBrigadeId] = useState<number | ''>(
    brigades[0]?.id ?? '',
  );
  const [secondaryBrigadeId, setSecondaryBrigadeId] = useState<number | ''>(
    brigades[1]?.id ?? '',
  );
  /** Цикл слотов для 2/2 и 3/3: number = бригада, null = СТО не работает. */
  const [cycleSlots, setCycleSlots] = useState<Array<number | null>>(() => [
    brigades[0]?.id ?? null,
    brigades[1]?.id ?? null,
  ]);
  const [patternStart, setPatternStart] = useState<string>(() =>
    defaultPatternStart(month, todayDate, bounds.first),
  );
  const [patternEnd, setPatternEnd] = useState<string>(bounds.last);
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [skipStoOffDays, setSkipStoOffDays] = useState(true);
  const [fillMode, setFillMode] = useState<'scheme' | 'copy'>('scheme');
  const [patternFeedback, setPatternFeedback] = useState<string | null>(null);
  const [clearMonthConfirm, setClearMonthConfirm] = useState(false);

  const activeEmployees = useMemo(
    () =>
      employees
        .filter((e) => !e.is_disabled)
        .sort((a, b) => {
          const am = a.role === 'мастер' ? 0 : 1;
          const bm = b.role === 'мастер' ? 0 : 1;
          if (am !== bm) return am - bm;
          return empFullName(a).localeCompare(empFullName(b), 'ru');
        }),
    [employees],
  );
  const allEmpById = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees],
  );
  const activeEmpById = useMemo(
    () => new Map(activeEmployees.map((e) => [e.id, e])),
    [activeEmployees],
  );
  const brigadeById = useMemo(
    () => new Map(brigades.map((b) => [b.id, b])),
    [brigades],
  );
  const brigadeThemeMap = useMemo(() => {
    const map = new Map<number, BrigadeTheme>();
    brigades.forEach((b, i) => map.set(b.id, BRIGADE_THEMES[i % BRIGADE_THEMES.length]));
    return map;
  }, [brigades]);
  const brigadesByEmployeeId = useMemo(() => {
    const map = new Map<number, BrigadeRecord[]>();
    for (const b of brigades) {
      for (const empId of b.member_ids) {
        const list = map.get(empId);
        if (list) list.push(b);
        else map.set(empId, [b]);
      }
    }
    return map;
  }, [brigades]);

  // Фактические закрытые смены по датам (для бейджа с часами и fallback-карточки).
  // За день может быть несколько смен: храним их все, чтобы ничего не потерять.
  const factByDate = useMemo(() => {
    const map = new Map<
      string,
      { shifts: ShiftRecord[]; totalHours: number; count: number }
    >();
    for (const s of history) {
      const duration = shiftDurationHours(s);
      const prev = map.get(s.work_date);
      if (!prev) {
        map.set(s.work_date, { shifts: [s], totalHours: duration, count: 1 });
      } else {
        map.set(s.work_date, {
          shifts: [...prev.shifts, s],
          totalHours: Math.round((prev.totalHours + duration) * 10) / 10,
          count: prev.count + 1,
        });
      }
    }
    return map;
  }, [history]);

  // Сводит данные нескольких смен одного дня: бригады, бригадиры, состав, заметки.
  function factGroupsOf(fact: { shifts: ShiftRecord[] }) {
    const brigadeIds: number[] = [];
    const brigadierIds: number[] = [];
    const memberIds: number[] = [];
    const notes: string[] = [];
    for (const s of fact.shifts) {
      if (s.brigade_id !== null && !brigadeIds.includes(s.brigade_id)) {
        brigadeIds.push(s.brigade_id);
      }
      if (s.brigadier_id > 0 && !brigadierIds.includes(s.brigadier_id)) {
        brigadierIds.push(s.brigadier_id);
      }
      for (const m of s.members) {
        if (!memberIds.includes(m.employee_id)) memberIds.push(m.employee_id);
      }
      const note = s.note?.trim();
      if (note && !notes.includes(note)) notes.push(note);
    }
    return { brigadeIds, brigadierIds, memberIds, notes };
  }

  const monthAssignedCount = useMemo(() => {
    let count = 0;
    const prefix = month + '-';
    for (const k of Object.keys(entriesMap)) {
      if (k.startsWith(prefix)) count += 1;
    }
    return count;
  }, [entriesMap, month]);

  const isPastMonth = bounds.last < todayDate;
  const isCurrentMonth = month === todayDate.slice(0, 7);

  const futureAssignedCount = useMemo(() => {
    let count = 0;
    const prefix = month + '-';
    for (const k of Object.keys(entriesMap)) {
      if (k.startsWith(prefix) && k >= todayDate) count += 1;
    }
    return count;
  }, [entriesMap, month, todayDate]);

  const disabledSelectedIds = useMemo(
    () => dayMemberIds.filter((id) => !activeEmpById.has(id)),
    [dayMemberIds, activeEmpById],
  );

  const hasValidActiveBrigadier =
    dayBrigadierId !== null &&
    activeEmpById.has(dayBrigadierId) &&
    dayMemberIds.includes(dayBrigadierId);

  const hasManualChanges = useMemo(() => {
    if (!openDay || openDay < todayDate) return false;
    const saved = entriesMap[openDay] ?? null;
    if (!saved) {
      return (
        dayMode !== 'none' ||
        dayMemberIds.length > 0 ||
        dayBrigadierId !== null ||
        dayNote.trim().length > 0 ||
        dayPlannedStart !== null ||
        dayPlannedEnd !== null
      );
    }
    if (saved.isDayOff) {
      return dayMode !== 'dayoff' || (saved.note ?? '') !== dayNote.trim();
    }
    const savedMode = saved.brigadeId !== null ? 'brigade' : 'manual';
    if (dayMode !== savedMode) return true;
    if ((saved.brigadeId ?? null) !== (dayMode === 'brigade' ? dayBrigadeId : null)) return true;
    if ((saved.brigadierId ?? null) !== (dayBrigadierId ?? null)) return true;
    if ((saved.note ?? '') !== dayNote.trim()) return true;
    if ((saved.plannedStartTime ?? null) !== (dayPlannedStart ?? null)) return true;
    if ((saved.plannedEndTime ?? null) !== (dayPlannedEnd ?? null)) return true;
    if (saved.memberIds.length !== dayMemberIds.length) return true;
    const savedSet = new Set(saved.memberIds);
    for (const id of dayMemberIds) {
      if (!savedSet.has(id)) return true;
    }
    return false;
  }, [
    openDay,
    todayDate,
    entriesMap,
    dayMode,
    dayBrigadeId,
    dayMemberIds,
    dayBrigadierId,
    dayNote,
    dayPlannedStart,
    dayPlannedEnd,
  ]);

  const hasUnsavedNote = useMemo(() => {
    if (!openDay || openDay < todayDate || drawerPanel !== 'note') return false;
    const saved = entriesMap[openDay] ?? null;
    return (saved?.note ?? '') !== dayNote.trim();
  }, [openDay, todayDate, drawerPanel, entriesMap, dayNote]);


  // Единая защита от потери несохранённых правок: любой выход из дня с
  // изменениями сначала спрашивает подтверждение.
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const leaveConfirmTitleId = useId();
  const leaveConfirmTextId = useId();
  const leaveActionRef = useRef<(() => void) | null>(null);
  const bypassLeaveGuardRef = useRef(false);
  const hasUnsavedChanges = hasManualChanges || hasUnsavedNote;

  function requestLeave(action: () => void) {
    leaveActionRef.current = action;
    setLeaveConfirmOpen(true);
  }

  function cancelLeave() {
    leaveActionRef.current = null;
    setLeaveConfirmOpen(false);
  }

  function confirmLeave() {
    const action = leaveActionRef.current;
    leaveActionRef.current = null;
    setLeaveConfirmOpen(false);
    if (!action) return;
    bypassLeaveGuardRef.current = true;
    try {
      action();
    } finally {
      bypassLeaveGuardRef.current = false;
    }
  }

  function withLeaveGuard(action: () => void) {
    if (!hasUnsavedChanges || bypassLeaveGuardRef.current) {
      action();
      return;
    }
    requestLeave(action);
  }

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedChanges]);

  function closeEditorNow() {
    setDrawerPanel('edit');
    setManualFromAdjust(false);
    setManualNotice(null);
    setInspectEmployeeId(null);
    setClearDayConfirm(false);
    setOpenDay(null);
    onMonthDayUrlChange(month, null);
  }

  function closeEditor() {
    withLeaveGuard(closeEditorNow);
  }

  const dialogLayer: 'confirm' | 'day' | 'pattern' | null = leaveConfirmOpen
    ? 'confirm'
    : openDay
      ? 'day'
      : patternBarOpen
        ? 'pattern'
        : null;

  // Фокус в модальных слоях: переводим внутрь, держим Tab внутри и возвращаем обратно.
  useEffect(() => {
    if (!dialogLayer) {
      if (!wasAnyDialogOpenRef.current) return;
      wasAnyDialogOpenRef.current = false;
      const previous = lastFocusedBeforeDialogRef.current;
      lastFocusedBeforeDialogRef.current = null;
      if (previous && previous.isConnected) previous.focus();
      return;
    }

    if (!wasAnyDialogOpenRef.current) {
      wasAnyDialogOpenRef.current = true;
      lastFocusedBeforeDialogRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }

    const panel =
      dialogLayer === 'confirm'
        ? leaveConfirmCardRef.current
        : dialogLayer === 'day'
          ? dayDrawerPanelRef.current
          : patternDrawerPanelRef.current;
    if (!panel) return;

    const focusSelector =
      'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

    const rafId = window.requestAnimationFrame(() => {
      if (panel.contains(document.activeElement)) return;
      const firstVisible = Array.from(
        panel.querySelectorAll<HTMLElement>(focusSelector),
      ).find((el) => el.offsetParent !== null);
      if (firstVisible) firstVisible.focus();
      else panel.focus();
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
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
    };

    window.addEventListener('keydown', onKey);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKey);
    };
  }, [dialogLayer]);

  useEffect(() => {
    if (!openDay) return;
    const onKey = (e: KeyboardEvent) => {
      if (leaveConfirmOpen) {
        if (e.key === 'Escape') cancelLeave();
        return;
      }
      if (e.key === 'Escape') {
        if (inspectEmployeeId !== null) {
          setInspectEmployeeId(null);
          return;
        }
        if (drawerPanel === 'manual') {
          backFromManualPanel();
          return;
        }
        if ((drawerPanel === 'edit' || drawerPanel === 'note') && openDay && hasOverviewContent(openDay)) {
          backToOverview();
          return;
        }
        closeEditor();
        return;
      }
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (inspectEmployeeId !== null) return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable
        ) {
          return;
        }
      }
      e.preventDefault();
      navigateDrawerDay(e.key === 'ArrowLeft' ? -1 : 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openDay, inspectEmployeeId, drawerPanel, hasManualChanges, hasUnsavedNote, pending, loadingMonth, month, leaveConfirmOpen]);

  useEffect(() => {
    if (!patternBarOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPatternBarOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [patternBarOpen]);

  useEffect(() => {
    if (!weekPickerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setWeekPickerOpen(false);
    };
    const onPtr = (e: MouseEvent) => {
      const root = weekPickerRef.current;
      if (!root) return;
      if (e.target instanceof Node && !root.contains(e.target)) {
        setWeekPickerOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onPtr);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onPtr);
    };
  }, [weekPickerOpen]);

  useEffect(() => {
    if (!openDay) return;
    const ws = mondayOfIso(openDay);
    setWeekStart((prev) => (prev === ws ? prev : ws));
  }, [openDay]);


  function hasOverviewContent(
    isoDate: string,
    entryOverride?: ShiftScheduleEntry | null,
  ): boolean {
    const entry =
      entryOverride !== undefined ? entryOverride : entriesMap[isoDate] ?? null;
    if (entry !== null) return true;
    if (isoDate === todayDate) {
      if (activeShift && activeShift.work_date === isoDate) return true;
    }
    return false;
  }

  function hydrateDayEditor(
    isoDate: string,
    entryOverride?: ShiftScheduleEntry | null,
    panelOverride?: 'overview' | 'edit',
  ) {
    const entry =
      entryOverride !== undefined ? entryOverride : entriesMap[isoDate] ?? null;
    setManualFromAdjust(false);
    setManualNotice(null);
    setInspectEmployeeId(null);
    setClearDayConfirm(false);
    if (!entry) {
      setDrawerPanel(
        panelOverride ?? (hasOverviewContent(isoDate, null) ? 'overview' : 'edit'),
      );
      setDayMode('none');
      setDayBrigadeId(null);
      setDayMemberIds([]);
      setDayBrigadierId(null);
      setDayNote('');
      setDayPlannedStart(null);
      setDayPlannedEnd(null);
      return;
    }
    setDrawerPanel(panelOverride ?? 'overview');
    if (entry.isDayOff) {
      setDayMode('dayoff');
      setDayBrigadeId(null);
      setDayMemberIds([]);
      setDayBrigadierId(null);
      setDayNote(entry.note ?? '');
      setDayPlannedStart(null);
      setDayPlannedEnd(null);
      return;
    }
    setDayPlannedStart(entry.plannedStartTime ?? null);
    setDayPlannedEnd(entry.plannedEndTime ?? null);
    if (entry.brigadeId !== null) {
      setDayMode('brigade');
      setDayBrigadeId(entry.brigadeId);
      setDayMemberIds(entry.memberIds);
      setDayBrigadierId(entry.brigadierId);
      setDayNote(entry.note ?? '');
    } else {
      setDayMode('manual');
      setDayBrigadeId(null);
      setDayMemberIds(entry.memberIds);
      setDayBrigadierId(entry.brigadierId);
      setDayNote(entry.note ?? '');
    }
  }

  function enterEditMode() {
    if (!openDay) return;
    hydrateDayEditor(openDay, undefined, 'edit');
  }

  function backToOverviewNow() {
    if (openDay && hasOverviewContent(openDay)) {
      hydrateDayEditor(openDay, entriesMap[openDay] ?? null, 'overview');
      return;
    }
    closeEditor();
  }

  function backToOverview() {
    withLeaveGuard(backToOverviewNow);
  }

  const seededDayRef = useRef(false);
  useEffect(() => {
    if (seededDayRef.current || !initialSelectedDay) return;
    if (!initialSelectedDay.startsWith(initialMonth + '-')) return;
    seededDayRef.current = true;
    if (initialSelectedDay < todayDate) {
      const hasPlan = Boolean(entriesMap[initialSelectedDay]);
      const hasFact = factByDate.has(initialSelectedDay);
      onMonthDayUrlChange(initialMonth, null);
      if (!hasPlan && !hasFact) return;
      setOpenDay(initialSelectedDay);
      return;
    }
    hydrateDayEditor(initialSelectedDay);
    setOpenDay(initialSelectedDay);
    onMonthDayUrlChange(initialMonth, null);
  }, []);

  const monthLoadReqRef = useRef(0);
  const loadedMonthsRef = useRef<Set<string>>(
    new Set(ssrMonth ? [ssrMonth] : [initialMonth]),
  );
  // Один запрос на месяц: параллельные вызовы делят один Promise.
  const inFlightMonthsRef = useRef<Map<string, Promise<ScheduleMonthResult>>>(new Map());
  const monthFetchSeqRef = useRef<Map<string, number>>(new Map());

  function mergeMonthEntries(targetMonth: string, entries: ShiftScheduleEntry[]) {
    setEntriesMap((prev) => {
      const next = { ...prev };
      for (const k of Object.keys(next)) {
        if (k.startsWith(targetMonth + '-')) delete next[k];
      }
      for (const e of entries) next[e.workDate] = e;
      return next;
    });
  }

  function requestScheduleMonth(targetMonth: string): Promise<ScheduleMonthResult> {
    const pending = inFlightMonthsRef.current.get(targetMonth);
    if (pending) return pending;
    const seq = (monthFetchSeqRef.current.get(targetMonth) ?? 0) + 1;
    monthFetchSeqRef.current.set(targetMonth, seq);
    const request = fetchScheduleMonthAction(targetMonth).then((res) => {
      // Ответ устарел: за это время месяц уже перезапросили.
      if (monthFetchSeqRef.current.get(targetMonth) !== seq) {
        return { ok: false, error: 'Устаревший ответ' } as ScheduleMonthResult;
      }
      return res;
    });
    const tracked = request.finally(() => {
      if (inFlightMonthsRef.current.get(targetMonth) === tracked) {
        inFlightMonthsRef.current.delete(targetMonth);
      }
    });
    inFlightMonthsRef.current.set(targetMonth, tracked);
    return tracked;
  }

  async function fetchAndMergeMonth(targetMonth: string, opts?: { force?: boolean }) {
    if (!opts?.force && loadedMonthsRef.current.has(targetMonth)) return;
    const res = await requestScheduleMonth(targetMonth);
    if (!res.ok) return;
    loadedMonthsRef.current.add(targetMonth);
    mergeMonthEntries(targetMonth, res.entries);
  }

  async function ensureWeekMonthsLoaded(dates: string[], opts?: { force?: boolean }) {
    const months = Array.from(new Set(dates.map((d) => d.slice(0, 7))));
    await Promise.all(months.map((ym) => fetchAndMergeMonth(ym, opts)));
  }

  async function loadMonthNow(
    nextMonth: string,
    opts?: { keepDay?: string | null; preserveWeekStart?: boolean },
  ) {
    const keepDay = opts?.keepDay ?? null;
    const preserveWeekStart = Boolean(opts?.preserveWeekStart);
    setMonth(nextMonth);
    const nb = monthBounds(nextMonth);
    setPatternStart(defaultPatternStart(nextMonth, todayDate, nb.first));
    setPatternEnd(nb.last);
    setClearMonthConfirm(false);
    setPatternFeedback(null);
    if (keepDay) {
      setOpenDay(keepDay);
      if (!preserveWeekStart) {
        setWeekStart(mondayOfIso(keepDay));
      }
      onMonthDayUrlChange(nextMonth, keepDay);
    } else {
      setOpenDay(null);
      if (!preserveWeekStart) {
        const seed =
          nextMonth === todayDate.slice(0, 7) ? todayDate : nb.first;
        setWeekStart(mondayOfIso(seed));
      }
      onMonthDayUrlChange(nextMonth, null);
    }

    const reqId = ++monthLoadReqRef.current;
    setLoadingMonth(true);
    try {
      const res = await requestScheduleMonth(nextMonth);
      if (reqId !== monthLoadReqRef.current) return;
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      loadedMonthsRef.current.add(nextMonth);
      mergeMonthEntries(nextMonth, res.entries);
      if (keepDay) {
        const entry = res.entries.find((e) => e.workDate === keepDay) ?? null;
        if (keepDay >= todayDate) {
          hydrateDayEditor(keepDay, entry);
        }
      }
    } finally {
      if (reqId === monthLoadReqRef.current) {
        setLoadingMonth(false);
      }
    }
  }

  function loadMonth(
    nextMonth: string,
    opts?: { keepDay?: string | null; preserveWeekStart?: boolean },
  ) {
    withLeaveGuard(() => void loadMonthNow(nextMonth, opts));
  }

  function handleCellClickNow(isoDate: string) {
    setPatternBarOpen(false);
    setClearMonthConfirm(false);
    if (!isoDate.startsWith(month + '-')) {
      setWeekStart(mondayOfIso(isoDate));
      void loadMonth(isoDate.slice(0, 7), { keepDay: isoDate });
      return;
    }
    if (isoDate < todayDate) {
      const hasPlan = Boolean(entriesMap[isoDate]);
      const hasFact = factByDate.has(isoDate);
      if (!hasPlan && !hasFact) {
        if (openDay) closeEditor();
        return;
      }
      if (openDay === isoDate) {
        closeEditor();
        return;
      }
      setDrawerPanel('overview');
      setManualFromAdjust(false);
      setInspectEmployeeId(null);
      setOpenDay(isoDate);
      onMonthDayUrlChange(month, isoDate);
      return;
    }
    if (openDay === isoDate) {
      closeEditor();
      return;
    }
    hydrateDayEditor(isoDate);
    setOpenDay(isoDate);
    onMonthDayUrlChange(month, isoDate);
  }

  function handleCellClick(isoDate: string) {
    withLeaveGuard(() => handleCellClickNow(isoDate));
  }

  function openDayFromDrawer(isoDate: string) {
    setPatternBarOpen(false);
    setClearMonthConfirm(false);
    setManualFromAdjust(false);
    setManualNotice(null);
    setInspectEmployeeId(null);
    if (isoDate >= todayDate) {
      hydrateDayEditor(isoDate);
    } else {
      setDrawerPanel('overview');
    }
    setOpenDay(isoDate);
    onMonthDayUrlChange(month, isoDate);
  }

  function navigateDrawerDayNow(delta: number) {
    if (!openDay || pending) return;
    const nextIso = shiftIsoDate(openDay, delta);
    const nextMonth = nextIso.slice(0, 7);
    setManualFromAdjust(false);
    setManualNotice(null);
    setInspectEmployeeId(null);
    if (nextMonth !== month) {
      void loadMonth(nextMonth, { keepDay: nextIso });
      return;
    }
    if (nextIso >= todayDate) {
      hydrateDayEditor(nextIso);
    } else {
      setDrawerPanel('overview');
    }
    setOpenDay(nextIso);
    onMonthDayUrlChange(month, nextIso);
  }

  function navigateDrawerDay(delta: number) {
    withLeaveGuard(() => navigateDrawerDayNow(delta));
  }

  function navigateWeekNow(deltaWeeks: number) {
    const nextStart = shiftWeekStart(weekStart, deltaWeeks);
    setWeekStart(nextStart);
    setWeekPickerOpen(false);
    const days = weekDaysFrom(nextStart);
    const dayStillVisible = openDay !== null && days.includes(openDay);
    if (openDay && !dayStillVisible) {
      setOpenDay(null);
    }
    const primary = primaryMonthOfWeek(nextStart);
    if (primary !== month) {
      void loadMonth(primary, {
        keepDay: dayStillVisible ? openDay : null,
        preserveWeekStart: true,
      });
    } else if (openDay && !dayStillVisible) {
      onMonthDayUrlChange(month, null);
    }
    void ensureWeekMonthsLoaded(days);
  }

  function navigateWeek(deltaWeeks: number) {
    withLeaveGuard(() => navigateWeekNow(deltaWeeks));
  }

  function goToTodayWeekNow() {
    const ws = mondayOfIso(todayDate);
    setWeekStart(ws);
    setWeekPickerOpen(false);
    const days = weekDaysFrom(ws);
    const dayStillVisible = openDay !== null && days.includes(openDay);
    if (openDay && !dayStillVisible) {
      setOpenDay(null);
    }
    const primary = primaryMonthOfWeek(ws);
    if (primary !== month) {
      void loadMonth(primary, {
        keepDay: dayStillVisible ? openDay : null,
        preserveWeekStart: true,
      });
    } else if (openDay && !dayStillVisible) {
      onMonthDayUrlChange(month, null);
    }
    void ensureWeekMonthsLoaded(days);
  }

  function goToTodayWeek() {
    withLeaveGuard(goToTodayWeekNow);
  }

  function jumpToIsoDateNow(isoDate: string) {
    const ws = mondayOfIso(isoDate);
    setWeekStart(ws);
    setWeekPickerOpen(false);
    setPickerMonth(primaryMonthOfWeek(ws));
    const days = weekDaysFrom(ws);
    const dayStillVisible = openDay !== null && days.includes(openDay);
    if (openDay && !dayStillVisible) {
      setOpenDay(null);
      onMonthDayUrlChange(month, null);
    }
    const primary = primaryMonthOfWeek(ws);
    if (primary !== month) {
      void loadMonth(primary, {
        keepDay: dayStillVisible ? openDay : null,
        preserveWeekStart: true,
      });
    }
    void ensureWeekMonthsLoaded(days);
  }

  function jumpToIsoDate(isoDate: string) {
    withLeaveGuard(() => jumpToIsoDateNow(isoDate));
  }

  function openWeekPicker() {
    setPickerMonth(primaryMonthOfWeek(weekStart));
    setWeekPickerOpen(true);
  }

  function ensureCycleSlots(seed?: Array<number | null>): Array<number | null> {
    const base =
      seed && seed.length >= 2
        ? seed.slice(0, 10)
        : [
            typeof primaryBrigadeId === 'number' ? primaryBrigadeId : brigades[0]?.id ?? null,
            typeof secondaryBrigadeId === 'number'
              ? secondaryBrigadeId
              : brigades[1]?.id ?? null,
          ];
    if (base[0] === null && brigades[0]) base[0] = brigades[0].id;
    while (base.length < 2) base.push(null);
    return base;
  }

  function addCycleSlot() {
    setCycleSlots((prev) => {
      if (prev.length >= 10) return prev;
      const used = new Set(prev.filter((id): id is number => id !== null));
      const nextUnused = brigades.find((b) => !used.has(b.id));
      const nextId = nextUnused?.id ?? brigades[0]?.id ?? null;
      return [...prev, nextId];
    });
  }

  function removeCycleSlot(index: number) {
    setCycleSlots((prev) => {
      if (index < 2 || prev.length <= 2) return prev;
      return prev.filter((_, i) => i !== index);
    });
  }

  function updateCycleSlot(index: number, value: number | null) {
    setCycleSlots((prev) => {
      const next = [...prev];
      next[index] = value;
      if (index === 0 && value !== null) {
        setPrimaryBrigadeId(value);
      }
      if (index === 1) {
        setSecondaryBrigadeId(value === null ? '' : value);
      }
      return next;
    });
  }

  function openPatternBarNow() {
    setOpenDay(null);
    setPatternFeedback(null);
    setClearMonthConfirm(false);
    setFillMode('scheme');
    setPatternStart(defaultPatternStart(month, todayDate, bounds.first));
    setPatternEnd(bounds.last);
    setCycleSlots((prev) => ensureCycleSlots(prev));
    setPatternBarOpen(true);
  }

  function openPatternBar() {
    withLeaveGuard(openPatternBarNow);
  }

  function handleCopyPreviousMonth() {
    if (pending) return;
    setPatternFeedback(null);
    startTransition(async () => {
      const minStart =
        month === todayDate.slice(0, 7) ? todayDate : bounds.first;
      const res = await copyPreviousMonthScheduleAction({
        targetMonth: month,
        minStartDate: minStart,
        overwriteExisting,
        workingDays,
        skipNonWorkingDays: skipStoOffDays && workingDays.length < 7,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setEntriesMap((prev) => {
        const next = { ...prev };
        for (const e of res.entries) next[e.workDate] = e;
        return next;
      });
      const todayUpdated = res.entries.find((e) => e.workDate === todayDate);
      if (todayUpdated) onTodayScheduleChange(todayUpdated);
      const msg =
        res.message ??
        ('Скопировано ' + res.copied + ' дн., пропущено ' + res.skipped);
      setPatternFeedback(msg);
      void ensureWeekMonthsLoaded(weekDaysFrom(weekStart), { force: true });
      toast.success(msg);
      if (res.copied > 0) setPatternBarOpen(false);
    });
  }

  function applyBrigadeToDay(b: BrigadeRecord) {
    const validMembers = b.member_ids.filter((id) => activeEmpById.has(id));
    const validBrigadier =
      b.brigadier_id !== null &&
      activeEmpById.has(b.brigadier_id) &&
      validMembers.includes(b.brigadier_id)
        ? b.brigadier_id
        : null;

    if (!validBrigadier) {
      setDayMode('manual');
      setDayBrigadeId(null);
      setDayMemberIds(validMembers);
      setDayBrigadierId(null);
      setManualFromAdjust(false);
      setManualReturnTo('edit');
      setManualNotice('У бригады нет бригадира. Выберите его ниже.');
      setDrawerPanel('manual');
      return;
    }

    setManualNotice(null);
    setDayMode('brigade');
    setDayBrigadeId(b.id);
    setDayMemberIds(validMembers);
    setDayBrigadierId(validBrigadier);
  }

  function toggleDayMember(empId: number) {
    if (dayMode === 'dayoff' || dayMode === 'none') setDayMode('manual');
    setDayMemberIds((prev) => {
      if (prev.includes(empId)) {
        if (dayBrigadierId === empId) setDayBrigadierId(null);
        return prev.filter((id) => id !== empId);
      }
      return [...prev, empId];
    });
  }

  function pickDayBrigadier(empId: number) {
    if (dayMode === 'dayoff' || dayMode === 'none') setDayMode('manual');
    if (!dayMemberIds.includes(empId)) {
      setDayMemberIds((prev) => [...prev, empId]);
    }
    setDayBrigadierId((prev) => (prev === empId ? null : empId));
  }

  function handleSaveDay(opts?: { forceMode?: 'none' | 'brigade' | 'manual' | 'dayoff' }) {
    if (!openDay || pending) return;
    const mode = opts?.forceMode ?? dayMode;
    if (mode === 'none') return;
    if (mode === 'manual' || mode === 'brigade') {
      if (dayMemberIds.length === 0) return;
      if (disabledSelectedIds.length > 0) return;
      if (!hasValidActiveBrigadier) return;
    }
    const targetDay = openDay;
    const brigadeIdForSave =
      mode === 'brigade' ? dayBrigadeId : null;
    if (opts?.forceMode) {
      setDayMode(opts.forceMode);
      if (opts.forceMode === 'manual') setDayBrigadeId(null);
    }
    let plannedStartForSave: string | null = null;
    let plannedEndForSave: string | null = null;
    if (mode !== 'dayoff' && (dayPlannedStart || dayPlannedEnd)) {
      const defWin = getDefaultShiftWindowForDate(targetDay, workHoursRaw);
      const startVal = dayPlannedStart ?? defWin?.startTime ?? FALLBACK_SHIFT_START;
      const endVal = dayPlannedEnd ?? defWin?.endTime ?? FALLBACK_SHIFT_END;
      if (startVal && endVal) {
        const sm = parseShiftTimeMinutes(startVal);
        const em = parseShiftTimeMinutes(endVal);
        if (sm !== null && em !== null && em <= sm) {
          toast.error('Время окончания смены должно быть позже начала.');
          return;
        }
        const matchesDefault =
          defWin !== null && startVal === defWin.startTime && endVal === defWin.endTime;
        if (!matchesDefault) {
          plannedStartForSave = startVal;
          plannedEndForSave = endVal;
        }
      }
    }
    startTransition(async () => {
      const res = await saveScheduleDayAction({
        workDate: targetDay,
        isDayOff: mode === 'dayoff',
        brigadeId: brigadeIdForSave,
        brigadierId: mode === 'dayoff' ? null : dayBrigadierId,
        memberIds: mode === 'dayoff' ? [] : dayMemberIds,
        note: dayNote.trim() || null,
        plannedStartTime: plannedStartForSave,
        plannedEndTime: plannedEndForSave,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setEntriesMap((prev) => ({ ...prev, [res.entry.workDate]: res.entry }));
      if (res.entry.workDate === todayDate) {
        onTodayScheduleChange(res.entry);
      }
      toast.success('День графика сохранён');
      hydrateDayEditor(res.entry.workDate, res.entry, 'overview');
    });
  }

  function openNotePanel(entry: ShiftScheduleEntry | null) {
    setClearDayConfirm(false);
    setDayNote(entry?.note ?? '');
    setDrawerPanel('note');
  }

  function handleSaveNote(
    isoDate: string,
    entry: ShiftScheduleEntry | null,
    nextNote: string | null,
  ) {
    if (pending) return;
    const cleaned = nextNote ? nextNote.trim() || null : null;
    let payload: {
      workDate: string;
      isDayOff: boolean;
      brigadeId: number | null;
      brigadierId: number | null;
      memberIds: number[];
      note: string | null;
      plannedStartTime?: string | null;
      plannedEndTime?: string | null;
    };
    if (entry) {
      payload = {
        workDate: entry.workDate,
        isDayOff: entry.isDayOff,
        brigadeId: entry.brigadeId,
        brigadierId: entry.brigadierId,
        memberIds: entry.memberIds,
        note: cleaned,
        plannedStartTime: entry.plannedStartTime ?? null,
        plannedEndTime: entry.plannedEndTime ?? null,
      };
    } else {
      const live =
        activeShift && activeShift.work_date === isoDate ? activeShift : null;
      const closedToday = history.filter((s) => s.work_date === isoDate);
      const seedShift = live ?? closedToday[0] ?? null;
      if (seedShift) {
        const mems = live
          ? live.members.filter((m) => m.ended_at === null)
          : seedShift.members;
        payload = {
          workDate: isoDate,
          isDayOff: false,
          brigadeId: seedShift.brigade_id,
          brigadierId: seedShift.brigadier_id,
          memberIds: Array.from(new Set(mems.map((m) => m.employee_id))),
          note: cleaned,
        };
      } else {
        payload = {
          workDate: isoDate,
          isDayOff: false,
          brigadeId: null,
          brigadierId: null,
          memberIds: [],
          note: cleaned,
        };
      }
    }
    startTransition(async () => {
      const res = await saveScheduleDayAction(payload);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setEntriesMap((prev) => ({ ...prev, [res.entry.workDate]: res.entry }));
      if (res.entry.workDate === todayDate) {
        onTodayScheduleChange(res.entry);
      }
      toast.success(cleaned ? 'Заметка сохранена' : 'Заметка удалена');
      hydrateDayEditor(res.entry.workDate, res.entry, 'overview');
    });
  }

  function handleClearDay() {
    if (!openDay || pending) return;
    const targetDay = openDay;
    setClearDayConfirm(false);
    startTransition(async () => {
      const res = await clearScheduleDayAction(targetDay);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setEntriesMap((prev) => {
        const next = { ...prev };
        delete next[targetDay];
        return next;
      });
      if (targetDay === todayDate) {
        onTodayScheduleChange(null);
      }
      toast.success('День очищен');
      hydrateDayEditor(targetDay, null, 'edit');
    });
  }

  function handleClearMonth() {
    if (pending || futureAssignedCount === 0 || isPastMonth) return;
    const clearFrom = isCurrentMonth ? todayDate : bounds.first;
    startTransition(async () => {
      const res = await clearScheduleRangeAction(clearFrom, bounds.last);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setEntriesMap((prev) => {
        const next = { ...prev };
        for (const k of Object.keys(next)) {
          if (k.startsWith(month + '-') && k >= clearFrom) delete next[k];
        }
        return next;
      });
      if (todayDate.startsWith(month + '-')) {
        onTodayScheduleChange(null);
      }
      void ensureWeekMonthsLoaded(weekDaysFrom(weekStart), { force: true });
      setClearMonthConfirm(false);
      setPatternFeedback(null);
      toast.success(
        res.deletedCount > 0
          ? 'Очищено дней: ' + res.deletedCount
          : 'План на этот период уже пуст',
      );
    });
  }

  function handleApplyPattern() {
    if (pending) return;
    const isCycle = pattern === '2/2' || pattern === '3/3';
    const slots = isCycle ? ensureCycleSlots(cycleSlots) : null;
    if (isCycle) {
      if (!slots || slots[0] === null) {
        toast.error('Первая бригада в цикле обязательна');
        return;
      }
    } else if (!primaryBrigadeId) {
      toast.error('Выберите основную бригаду');
      return;
    }
    setPatternFeedback(null);
    startTransition(async () => {
      const startClamped =
        month === todayDate.slice(0, 7) && patternStart < todayDate
          ? todayDate
          : patternStart;
      const primaryId = isCycle ? Number(slots![0]) : Number(primaryBrigadeId);
      const res = await applySchedulePatternAction({
        pattern,
        startDate: startClamped,
        endDate: patternEnd,
        primaryBrigadeId: primaryId,
        secondaryBrigadeId: isCycle
          ? (slots![1] ?? null)
          : secondaryBrigadeId
            ? Number(secondaryBrigadeId)
            : null,
        cycleBrigadeIds: isCycle ? slots! : undefined,
        overwriteExisting,
        workingDays,
        skipNonWorkingDays: skipStoOffDays && workingDays.length < 7,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setEntriesMap((prev) => {
        const next = { ...prev };
        for (const e of res.entries) next[e.workDate] = e;
        return next;
      });
      const todayUpdated = res.entries.find((e) => e.workDate === todayDate);
      if (todayUpdated) {
        onTodayScheduleChange(todayUpdated);
      }
      const msg =
        'Заполнено ' + res.updatedCount + ' дн., пропущено ' + res.skippedCount;
      void ensureWeekMonthsLoaded(weekDaysFrom(weekStart), { force: true });
      setPatternFeedback(msg);
      toast.success(msg);
      setPatternBarOpen(false);
    });
  }

  useEffect(() => {
    if (!onCalendarChromeChange) return;
    onCalendarChromeChange({
      monthLabel: formatMonthTitle(month),
      monthAssignedCount,
      clearableCount: futureAssignedCount,
      isPastMonth,
      isCurrentMonth,
      patternOpen: patternBarOpen,
      clearConfirm: clearMonthConfirm,
      pending,
      openFill: openPatternBar,
      closeFill: () => {
        setPatternBarOpen(false);
      },
      requestClear: () => {
        setPatternBarOpen(false);
        setClearMonthConfirm(true);
      },
      cancelClear: () => {
        setClearMonthConfirm(false);
      },
      confirmClear: handleClearMonth,
    });
  }, [
    onCalendarChromeChange,
    month,
    monthAssignedCount,
    futureAssignedCount,
    isPastMonth,
    isCurrentMonth,
    patternBarOpen,
    clearMonthConfirm,
    pending,
    hasUnsavedChanges,
  ]);

  useEffect(() => {
    return () => {
      onCalendarChromeChange?.(null);
    };
  }, [onCalendarChromeChange]);

  const gridCells = useMemo(() => buildMonthGrid(month), [month]);
  const weekDays = useMemo(() => weekDaysFrom(weekStart), [weekStart]);

  useEffect(() => {
    void ensureWeekMonthsLoaded(weekDays);
  }, [weekDays]);
  const pickerGrid = useMemo(() => buildMonthPickerGrid(pickerMonth), [pickerMonth]);
  const pickerYearOptions = useMemo(() => {
    const y = Number(todayDate.slice(0, 4));
    const years: number[] = [];
    for (let i = y - 5; i <= y + 5; i++) years.push(i);
    return years;
  }, [todayDate]);
  const weekContainsToday = useMemo(
    () => weekDays.includes(todayDate),
    [weekDays, todayDate],
  );
  const dayMemberSet = useMemo(() => new Set(dayMemberIds), [dayMemberIds]);


  function miniSaveButtonState(): { label: string; disabled: boolean } {
    if (pending) return { label: 'Сохраняем…', disabled: true };
    if (dayMode === 'none') {
      return { label: 'Выберите бригаду', disabled: true };
    }
    if (dayMode === 'dayoff') {
      return { label: 'Отметить выходным', disabled: false };
    }
    if (openDay && (dayPlannedStart || dayPlannedEnd)) {
      const defWin = getDefaultShiftWindowForDate(openDay, workHoursRaw);
      const startVal = dayPlannedStart ?? defWin?.startTime ?? FALLBACK_SHIFT_START;
      const endVal = dayPlannedEnd ?? defWin?.endTime ?? FALLBACK_SHIFT_END;
      const sm = parseShiftTimeMinutes(startVal);
      const em = parseShiftTimeMinutes(endVal);
      if (sm !== null && em !== null && em <= sm) {
        return { label: 'Проверьте время смены', disabled: true };
      }
    }
    if (dayMode === 'brigade') {
      const b = dayBrigadeId !== null ? brigadeById.get(dayBrigadeId) : null;
      const name = b?.name ?? 'бригаду';
      if (dayMemberIds.length === 0) {
        return { label: 'Назначить «' + name + '»', disabled: true };
      }
      if (disabledSelectedIds.length > 0) {
        return { label: 'Уберите отключённых', disabled: true };
      }
      if (!hasValidActiveBrigadier) {
        return { label: 'Выберите бригадира (☆)', disabled: true };
      }
      if (drawerPanel === 'manual' && openDay && entriesMap[openDay]) {
        return { label: 'Сохранить изменения', disabled: false };
      }
      return { label: 'Назначить «' + name + '»', disabled: false };
    }
    if (dayMemberIds.length === 0) {
      return { label: 'Выберите сотрудников', disabled: true };
    }
    if (disabledSelectedIds.length > 0) {
      return { label: 'Уберите отключённых', disabled: true };
    }
    if (!hasValidActiveBrigadier) {
      return { label: 'Выберите бригадира (☆)', disabled: true };
    }
    return {
      label: drawerPanel === 'manual' && openDay && entriesMap[openDay]
        ? 'Сохранить изменения'
        : 'Сохранить состав',
      disabled: false,
    };
  }

  function openManualPanel(
    kind: 'manual' | 'adjust',
    returnTo: 'overview' | 'edit' = 'edit',
  ) {
    if (kind === 'manual') {
      if (dayMode === 'none' || dayMode === 'dayoff') {
        setDayMemberIds([]);
        setDayBrigadierId(null);
      }
      setDayMode('manual');
      setDayBrigadeId(null);
      setManualFromAdjust(false);
    } else {
      setManualFromAdjust(true);
    }
    setClearDayConfirm(false);
    setManualReturnTo(returnTo);
    setDrawerPanel('manual');
  }

  function openManualFromOverview(isoDate: string, entry: ShiftScheduleEntry) {
    hydrateDayEditor(isoDate, entry, 'overview');
    setManualReturnTo('overview');
    setManualFromAdjust(entry.brigadeId !== null);
    setDrawerPanel('manual');
  }

  function backFromManualPanelNow() {
    if (manualReturnTo === 'overview' && openDay && hasOverviewContent(openDay)) {
      hydrateDayEditor(openDay, entriesMap[openDay] ?? null, 'overview');
      return;
    }
    setClearDayConfirm(false);
    setDrawerPanel('edit');
    setManualFromAdjust(false);
    setManualNotice(null);
  }

  function backFromManualPanel() {
    withLeaveGuard(backFromManualPanelNow);
  }

  function pluralShifts(n: number): string {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return n + ' смена';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) {
      return n + ' смены';
    }
    return n + ' смен';
  }

  function clearComposerSelection() {
    setDayMemberIds([]);
    setDayBrigadierId(null);
    setDayBrigadeId(null);
    setDayMode('manual');
  }


  function roleLabel(role: EmployeeRecord['role']): string {
    if (role === 'мастер') return 'Мастер';
    if (role === 'администратор') return 'Администратор';
    if (role === 'владелец') return 'Владелец';
    if (role === 'суперадмин') return 'Суперадмин';
    return role;
  }

  function telHref(phone: string): string | null {
    const digits = digitsOnly(phone);
    if (digits.length < 7) return null;
    return 'tel:+' + digits;
  }

  function telegramHref(raw: string | null): { href: string; label: string } | null {
    if (!raw) return null;
    const username = normalizeTelegramUsername(raw);
    if (!username) return null;
    return {
      href: 'https://t.me/' + username,
      label: '@' + username,
    };
  }

  function isDefaultStoDayOff(isoDate: string): boolean {
    const entry = entriesMap[isoDate];
    if (entry) return false;
    if (factByDate.has(isoDate)) return false;
    return !workingDaysSet.has(stoWeekdayFromIso(isoDate));
  }

  function renderPastDayBody(isoDate: string) {
    const entry = entriesMap[isoDate] ?? null;
    const shiftsForDay = history
      .filter((s) => s.work_date === isoDate)
      .slice()
      .sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at));
    const totalHours = shiftsForDay.reduce(
      (sum, s) => sum + shiftDurationHours(s),
      0,
    );
    const roundedHours = Math.round(totalHours * 10) / 10;

    if (shiftsForDay.length > 0) {
      return (
        <>
          <p className={styles.dayDrawerSummary}>
            {pluralShifts(shiftsForDay.length)} · {formatHours(roundedHours)}
          </p>
          <div className={styles.dayDrawerShiftList}>
            {shiftsForDay.map((shift) => {
              const brig =
                shift.brigade_id !== null
                  ? brigadeById.get(shift.brigade_id) ?? null
                  : null;
              const theme = brig
                ? brigadeThemeMap.get(brig.id) ?? BRIGADE_THEMES[0]
                : null;
              const members = shift.members
                .map((m) => allEmpById.get(m.employee_id))
                .filter((e): e is EmployeeRecord => Boolean(e));
              const timeFrom = formatMinskTime(shift.started_at);
              const timeTo = formatMinskTime(shift.closed_at);

              return (
                <article key={shift.id} className={styles.dayDrawerShiftCard}>
                  <div className={styles.dayDrawerShiftTop}>
                    {brig && theme ? (
                      <span className={styles.dayDrawerBrigLine}>
                        <span
                          className={styles.chipDot}
                          style={{ background: theme.dot }}
                          aria-hidden="true"
                        />
                        <span className={styles.dayDrawerBrigName}>{brig.name}</span>
                      </span>
                    ) : (
                      <span className={styles.calNeutralBadge}>Смена без бригады</span>
                    )}
                    <div className={styles.dayDrawerShiftTimeRow}>
                      <span className={styles.dayDrawerShiftTime}>
                        <svg
                          className={styles.dayDrawerShiftTimeIcon}
                          viewBox="0 0 16 16"
                          fill="none"
                          aria-hidden="true"
                        >
                          <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeWidth="1.4" />
                          <path d="M8 4.75V8l2.1 1.35" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        {timeFrom} – {timeTo}
                      </span>
                      <span className={styles.dayDrawerHoursBadge}>
                        {formatHours(shiftDurationHours(shift))}
                      </span>
                    </div>
                  </div>
                  {shift.note ? (
                    <p className={styles.dayDrawerNote}>{shift.note}</p>
                  ) : null}
                  {members.length > 0 && (
                    <div className={styles.dayDrawerMembers}>
                      {members.map((emp) =>
                        renderMemberButton(emp, {
                          isBrigadier: shift.brigadier_id === emp.id,
                        }),
                      )}
                    </div>
                  )}
                  {onOpenHistoryShift && shiftsForDay.length > 1 && (
                    <div className={styles.dayDrawerShiftCardFoot}>
                      <button
                        type="button"
                        className={styles.dayDrawerTextLink}
                        onClick={() => {
                          closeEditor();
                          onOpenHistoryShift(shift.id);
                        }}
                      >
                        В историю →
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </>
      );
    }

    if (entry?.isDayOff) {
      return (
        <div className={styles.dayDrawerPlanCard}>
          <p className={styles.dayDrawerPlanTitle}>Выходной СТО</p>
          {entry.note ? <p className={styles.dayDrawerNote}>{entry.note}</p> : null}
        </div>
      );
    }

    if (entry) {
      const brig =
        entry.brigadeId !== null ? brigadeById.get(entry.brigadeId) ?? null : null;
      const theme = brig ? brigadeThemeMap.get(brig.id) ?? BRIGADE_THEMES[0] : null;
      const members = entry.memberIds
        .map((id) => allEmpById.get(id))
        .filter((e): e is EmployeeRecord => Boolean(e));
      return (
        <div className={styles.dayDrawerPlanCard}>
          <p className={styles.dayDrawerPlanHint}>По плану (смена не открывалась)</p>
          {brig && theme ? (
            <span className={styles.dayDrawerBrigLine}>
              <span
                className={styles.chipDot}
                style={{ background: theme.dot }}
                aria-hidden="true"
              />
              <span className={styles.dayDrawerBrigName}>{brig.name}</span>
            </span>
          ) : (
            <span className={styles.calNeutralBadge}>Свободный состав</span>
          )}
          {members.length > 0 && (
            <div className={styles.dayDrawerMembers}>
              {members.map((emp) =>
                renderMemberButton(emp, {
                  isBrigadier: entry.brigadierId === emp.id,
                }),
              )}
            </div>
          )}
          {entry.note ? <p className={styles.dayDrawerNote}>{entry.note}</p> : null}
        </div>
      );
    }

    return (
      <p className={styles.dayDrawerEmpty}>В этот день ничего не записано</p>
    );
  }
  function renderOverviewPanel(
    isoDate: string,
    entry: ShiftScheduleEntry | null,
  ) {
    const dayHistory = history.filter((s) => s.work_date === isoDate);
    const dayHistoryHours =
      Math.round(
        dayHistory.reduce((sum, s) => sum + shiftDurationHours(s), 0) * 10,
      ) / 10;

    const liveForDay =
      activeShift && activeShift.work_date === isoDate ? activeShift : null;
    const liveMembers = liveForDay
      ? liveForDay.members.filter((m) => m.ended_at === null)
      : [];
    const livePaused =
      liveMembers.length > 0 &&
      liveMembers.every((m) => m.activePause !== null);
    const liveBrig =
      liveForDay && liveForDay.brigade_id !== null
        ? brigadeById.get(liveForDay.brigade_id) ?? null
        : null;
    const liveBrigTheme = liveBrig
      ? brigadeThemeMap.get(liveBrig.id) ?? BRIGADE_THEMES[0]
      : null;
    const liveMemberRows = liveMembers
      .map((ps) => {
        const emp = allEmpById.get(ps.employee_id);
        return emp ? { ps, emp } : null;
      })
      .filter((row): row is { ps: (typeof liveMembers)[number]; emp: EmployeeRecord } =>
        Boolean(row),
      );
    const liveMemberIdSet = new Set(liveMemberRows.map((r) => r.emp.id));
    const liveStartMs = liveForDay ? Date.parse(liveForDay.started_at) : NaN;
    const liveElapsedMin = Number.isFinite(liveStartMs)
      ? Math.max(0, Math.round(((nowMs > 0 ? nowMs : Date.now()) - liveStartMs) / 60000))
      : 0;

    const brig =
      entry && !entry.isDayOff && entry.brigadeId !== null
        ? brigadeById.get(entry.brigadeId) ?? null
        : null;
    const theme = brig ? brigadeThemeMap.get(brig.id) ?? BRIGADE_THEMES[0] : null;
    const members = entry
      ? entry.memberIds
          .map((id) => allEmpById.get(id))
          .filter((e): e is EmployeeRecord => Boolean(e))
      : [];
    const hasDisabledMember = members.some((e) => e.is_disabled);
    const brigadierEmp =
      entry && entry.brigadierId !== null && activeEmpById.has(entry.brigadierId)
        ? activeEmpById.get(entry.brigadierId) ?? null
        : null;

    const liveMatchesEntry = Boolean(
      liveForDay &&
        entry &&
        !entry.isDayOff &&
        entry.brigadeId === liveForDay.brigade_id &&
        entry.brigadierId === liveForDay.brigadier_id &&
        entry.memberIds.length === liveMemberRows.length &&
        entry.memberIds.every((id) => liveMemberIdSet.has(id)),
    );
    const showPlanCard = entry !== null && !liveMatchesEntry;

    return (
      <div className={styles.dayDrawerScroll}>
        {entry?.note ? (
            <button
              type="button"
              className={styles.overviewNotePreviewBtn}
              onClick={() => openNotePanel(entry)}
            >
              <span className={styles.overviewNotePreviewIcon} aria-hidden="true">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="8" y1="13" x2="16" y2="13" />
                  <line x1="8" y1="17" x2="13" y2="17" />
                </svg>
              </span>
              <span className={styles.overviewNotePreviewBody}>
                <span className={styles.overviewNotePreviewLabel}>Заметка на день</span>
                <span className={styles.overviewNotePreviewText}>{entry.note}</span>
              </span>
              <svg
                className={styles.overviewNotePreviewChevron}
                width="15"
                height="15"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M6 3.5 10.5 8 6 12.5"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          ) : (
            <button
              type="button"
              className={styles.overviewAddNoteBtn}
              onClick={() => openNotePanel(entry)}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="12" y1="12" x2="12" y2="18" />
                <line x1="9" y1="15" x2="15" y2="15" />
              </svg>
              <span>Добавить заметку</span>
            </button>
          )}

        {liveForDay && (
          <div
            className={
              livePaused ? styles.overviewLiveCardPause : styles.overviewLiveCard
            }
          >
            <div className={styles.overviewLiveHead}>
              <div className={styles.overviewLiveHeadTop}>
                <span
                  className={
                    livePaused ? styles.dayDrawerLivePillPause : styles.dayDrawerLivePill
                  }
                >
                  <span
                    className={
                      livePaused ? styles.dayDrawerLiveDotPause : styles.dayDrawerLiveDot
                    }
                    aria-hidden="true"
                  />
                  {livePaused ? 'Смена на паузе' : 'Смена идёт'}
                </span>
                <span className={styles.overviewLiveTitleRow}>
                  {liveBrig && liveBrigTheme ? (
                    <span
                      className={styles.chipDot}
                      style={{ background: liveBrigTheme.dot }}
                      aria-hidden="true"
                    />
                  ) : null}
                  <span className={styles.overviewLiveTitle}>
                    {liveBrig ? liveBrig.name : 'Свободный состав'}
                  </span>
                </span>
              </div>
              <div className={styles.overviewLiveMeta}>
                <span>с {formatMinskTime(liveForDay.started_at)}</span>
                <span>·</span>
                <span>{formatDurationMinutes(liveElapsedMin)}</span>
                <span>·</span>
                <span>{pluralMasters(liveMembers.length)}</span>
              </div>
              {onManageActiveShift && (
                <button
                  type="button"
                  className={styles.overviewLiveManageBtn}
                  onClick={() => {
                    closeEditor();
                    onManageActiveShift();
                  }}
                >
                  Управлять сменой →
                </button>
              )}
            </div>

            {liveMemberRows.length > 0 && (
              <div className={styles.overviewMembers}>
                {liveMemberRows.map(({ ps, emp }) => {
                  const isBrig = liveForDay.brigadier_id === emp.id;
                  const empBrigades = !liveBrig
                    ? brigadesByEmployeeId.get(emp.id) ?? []
                    : [];
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      className={styles.overviewMemberRow}
                      onClick={() => setInspectEmployeeId(emp.id)}
                    >
                      <EmployeeAvatar
                        firstName={emp.first_name}
                        lastName={emp.last_name}
                        avatarUrl={emp.avatar_url}
                        tone={roleTone(emp.role)}
                        size="sm"
                      />
                      <span className={styles.overviewMemberBody}>
                        <span className={styles.overviewMemberNameRow}>
                          <span className={styles.overviewMemberName}>
                            {empFullName(emp)}
                          </span>
                          {isBrig ? (
                            <span className={styles.dayDrawerBrigadierBadge}>
                              Бригадир
                            </span>
                          ) : null}
                          {ps.activePause !== null ? (
                            <span className={styles.overviewLivePauseTag}>
                              На паузе
                            </span>
                          ) : null}
                        </span>
                        <span className={styles.overviewMemberSub}>
                          <span>{roleLabel(emp.role)}</span>
                          {emp.phone ? (
                            <>
                              <span>·</span>
                              <span>{emp.phone}</span>
                            </>
                          ) : null}
                          {empBrigades.map((b) => {
                            const bTheme =
                              brigadeThemeMap.get(b.id) ?? BRIGADE_THEMES[0];
                            return (
                              <span
                                key={b.id}
                                className={styles.composerBrigChip}
                                style={{
                                  background: bTheme.bg,
                                  borderColor: bTheme.border,
                                  color: bTheme.text,
                                }}
                              >
                                {b.name}
                              </span>
                            );
                          })}
                        </span>
                      </span>
                      <span
                        className={styles.dayDrawerMemberChevron}
                        aria-hidden="true"
                      >
                        ›
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {showPlanCard && liveForDay && (
          <div className={styles.overviewSectionLabel}>План в расписании</div>
        )}

        {showPlanCard && entry && (entry.isDayOff ? (
          <div className={styles.overviewCardOff}>
            <div className={styles.overviewOffIcon} aria-hidden="true">
              <AdminIcon name="stoOff" size={20} />
            </div>
            <div className={styles.overviewOffBody}>
              <h3 className={styles.overviewTitle}>СТО не работает</h3>
              <p className={styles.overviewSub}>
                Выходной день, смена не планируется
              </p>
            </div>
          </div>
        ) : (
          <div className={styles.overviewCard}>
            <button
              type="button"
              className={styles.overviewHeadBtn}
              title="Изменить состав"
              onClick={() => openManualFromOverview(isoDate, entry)}
            >
              <span className={styles.overviewHeadMain}>
                <span className={styles.overviewTitleRow}>
                  {brig && theme ? (
                    <span
                      className={styles.chipDot}
                      style={{ background: theme.dot }}
                      aria-hidden="true"
                    />
                  ) : null}
                  <span className={styles.overviewTitle}>
                    {brig ? brig.name : 'Свободный состав'}
                  </span>
                  <span className={styles.overviewAssignedBadge}>Назначено</span>
                </span>
                <span className={styles.overviewMeta}>
                  <span>{pluralMasters(members.length)}</span>
                  <span>·</span>
                  {hasDisabledMember ? (
                    <span className={styles.overviewWarnRed}>
                      Есть отключённые
                    </span>
                  ) : brigadierEmp ? (
                    <span>Бригадир: {brigadierEmp.first_name}</span>
                  ) : (
                    <span className={styles.popBrigWarn}>Нужен бригадир</span>
                  )}
                  {(() => {
                    const planWin = resolvePlannedShiftWindow({
                      dateYmd: isoDate,
                      workHoursRaw,
                      plannedStartTime: entry.plannedStartTime,
                      plannedEndTime: entry.plannedEndTime,
                    });
                    if (!planWin) return null;
                    return (
                      <>
                        <span>·</span>
                        <span
                          className={
                            planWin.isCustom
                              ? styles.overviewHoursCustom
                              : styles.overviewHoursDefault
                          }
                        >
                          {formatShiftWindowRange(planWin)}
                          {planWin.isCustom ? ' (изм.)' : ''}
                        </span>
                      </>
                    );
                  })()}
                </span>
              </span>
              <span className={styles.overviewHeadEditPill}>
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
                <span>Изменить</span>
              </span>
            </button>

            {members.length > 0 && (
              <div className={styles.overviewMembers}>
                {members.map((emp) => {
                  const isBrig = entry.brigadierId === emp.id && !emp.is_disabled;
                  const empBrigades = !brig
                    ? brigadesByEmployeeId.get(emp.id) ?? []
                    : [];
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      className={styles.overviewMemberRow}
                      onClick={() => setInspectEmployeeId(emp.id)}
                    >
                      <EmployeeAvatar
                        firstName={emp.first_name}
                        lastName={emp.last_name}
                        avatarUrl={emp.avatar_url}
                        tone={roleTone(emp.role)}
                        size="sm"
                      />
                      <span className={styles.overviewMemberBody}>
                        <span className={styles.overviewMemberNameRow}>
                          <span className={styles.overviewMemberName}>
                            {empFullName(emp)}
                          </span>
                          {emp.is_disabled ? (
                            <span className={styles.composerDisabledBadge}>
                              Отключён
                            </span>
                          ) : isBrig ? (
                            <span className={styles.dayDrawerBrigadierBadge}>
                              Бригадир
                            </span>
                          ) : null}
                        </span>
                        <span className={styles.overviewMemberSub}>
                          <span>{roleLabel(emp.role)}</span>
                          {emp.phone ? (
                            <>
                              <span>·</span>
                              <span>{emp.phone}</span>
                            </>
                          ) : null}
                          {empBrigades.slice(0, 1).map((b) => {
                            const bTheme =
                              brigadeThemeMap.get(b.id) ?? BRIGADE_THEMES[0];
                            return (
                              <span
                                key={b.id}
                                className={styles.composerBrigChip}
                                style={{
                                  background: bTheme.bg,
                                  borderColor: bTheme.border,
                                  color: bTheme.text,
                                }}
                              >
                                {b.name}
                              </span>
                            );
                          })}
                        </span>
                      </span>
                      <span
                        className={styles.dayDrawerMemberChevron}
                        aria-hidden="true"
                      >
                        ›
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ))}

        {isoDate === todayDate && dayHistory.length > 0 && (
          <div className={styles.dayDrawerTodayFact}>
            <span>
              Сегодня проведено: {dayHistory.length} см. · {formatHours(dayHistoryHours)}
            </span>
            {onOpenHistoryShift && (
              <button
                type="button"
                className={styles.dayDrawerTextLink}
                onClick={() => {
                  closeEditor();
                  onOpenHistoryShift(dayHistory[0]?.id ?? null);
                }}
              >
                В историю →
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  function renderNotePanel() {
    return (
      <div className={styles.dayDrawerScroll}>
        <label className={styles.noteScreenField}>
          <span className={styles.noteScreenHint}>
            Видна администратору и бригадиру на этот день
          </span>
          <textarea
            className={styles.noteScreenTextarea}
            rows={6}
            maxLength={300}
            autoFocus
            placeholder="Например: после смены сделать генеральную уборку..."
            value={dayNote}
            onChange={(e) => setDayNote(e.target.value)}
          />
          <span className={styles.noteScreenCounter}>
            {dayNote.length} / 300
          </span>
        </label>
      </div>
    );
  }

  function renderQuickPanel(isoDate: string) {
    const entry = entriesMap[isoDate] ?? null;
    const stoOffHint = isDefaultStoDayOff(isoDate);
    const dayHistory = history.filter((s) => s.work_date === isoDate);
    const dayHistoryHours =
      Math.round(
        dayHistory.reduce((sum, s) => sum + shiftDurationHours(s), 0) * 10,
      ) / 10;
    const pickedBrig =
      dayMode === 'brigade' && dayBrigadeId !== null
        ? brigadeById.get(dayBrigadeId) ?? null
        : null;
    const pickedMembers = dayMemberIds
      .map((id) => activeEmpById.get(id) ?? allEmpById.get(id))
      .filter((e): e is EmployeeRecord => Boolean(e));

    const liveForDay =
      activeShift && activeShift.work_date === isoDate ? activeShift : null;
    const liveMembers = liveForDay
      ? liveForDay.members.filter((m) => m.ended_at === null)
      : [];
    const livePaused =
      liveMembers.length > 0 &&
      liveMembers.every((m) => m.activePause !== null);
    const liveBrig =
      liveForDay && liveForDay.brigade_id !== null
        ? brigadeById.get(liveForDay.brigade_id) ?? null
        : null;
    const liveStartMs = liveForDay ? Date.parse(liveForDay.started_at) : NaN;
    const liveElapsedMin = Number.isFinite(liveStartMs)
      ? Math.max(0, Math.round((Date.now() - liveStartMs) / 60000))
      : 0;

    return (
      <div className={styles.dayDrawerScroll}>
        {liveForDay && (
          <div
            className={
              livePaused ? styles.dayDrawerLiveCardPause : styles.dayDrawerLiveCard
            }
          >
            <div className={styles.dayDrawerLiveTop}>
              <span
                className={
                  livePaused ? styles.dayDrawerLivePillPause : styles.dayDrawerLivePill
                }
              >
                <span
                  className={
                    livePaused ? styles.dayDrawerLiveDotPause : styles.dayDrawerLiveDot
                  }
                  aria-hidden="true"
                />
                {livePaused ? 'Смена на паузе' : 'Смена идёт'}
              </span>
              {liveBrig ? (
                <span className={styles.dayDrawerLiveBrig}>{liveBrig.name}</span>
              ) : null}
              <span className={styles.dayDrawerLiveMeta}>
                с {formatMinskTime(liveForDay.started_at)} ·{' '}
                {formatDurationMinutes(liveElapsedMin)} ·{' '}
                {pluralMasters(liveMembers.length)}
              </span>
            </div>
            {onManageActiveShift && (
              <button
                type="button"
                className={styles.dayDrawerLiveManage}
                onClick={() => {
                  closeEditor();
                  onManageActiveShift();
                }}
              >
                Управлять сменой →
              </button>
            )}
          </div>
        )}
        {isoDate === todayDate && dayHistory.length > 0 && (
          <div className={styles.dayDrawerTodayFact}>
            <span>
              Сегодня проведено: {dayHistory.length} см. · {formatHours(dayHistoryHours)}
            </span>
            {onOpenHistoryShift && (
              <button
                type="button"
                className={styles.dayDrawerTextLink}
                onClick={() => {
                  closeEditor();
                  onOpenHistoryShift(dayHistory[0]?.id ?? null);
                }}
              >
                В историю →
              </button>
            )}
          </div>
        )}
        {stoOffHint && dayMode === 'none' && (
          <div className={styles.stoOffHint}>
            По настройкам СТО это выходной, но можно назначить смену
          </div>
        )}

        <div className={styles.dayDrawerQuickRow}>
          <button
            type="button"
            className={
              dayMode === 'manual'
                ? styles.dayDrawerAltBtnManualOn
                : styles.dayDrawerAltBtnManual
            }
            onClick={() => openManualPanel('manual')}
          >
            <AdminIcon name="composeManual" size={16} />
            <span>Собрать вручную</span>
          </button>
          <button
            type="button"
            className={
              dayMode === 'dayoff'
                ? styles.dayDrawerAltBtnOffOn
                : styles.dayDrawerAltBtnOff
            }
            onClick={() => {
              setDayMode('dayoff');
              setDayBrigadeId(null);
              setDayMemberIds([]);
              setDayBrigadierId(null);
            }}
          >
            <AdminIcon name="stoOff" size={16} />
            <span>{dayMode === 'dayoff' ? 'Выходной СТО' : 'СТО не работает'}</span>
          </button>
        </div>

        {dayMode === 'dayoff' && (
          <div className={styles.dayOffHint}>
            В этот день СТО отмечено выходным
          </div>
        )}

        {brigades.length === 0 ? (
          <div className={styles.emptyBrigadesHint}>
            Бригад пока нет. Создайте их в разделе Персонал или соберите состав вручную.
          </div>
        ) : (
          <section className={styles.dayDrawerSection}>
            <h3 className={styles.dayDrawerLabel}>Бригада на смену</h3>
            <div className={styles.dayDrawerBrigGrid}>
              {brigades.map((b) => {
                const isPicked = dayMode === 'brigade' && dayBrigadeId === b.id;
                const activeCount = b.member_ids.filter((id) =>
                  activeEmpById.has(id),
                ).length;
                const bBrig =
                  b.brigadier_id !== null
                    ? activeEmpById.get(b.brigadier_id) ?? null
                    : null;
                const theme = brigadeThemeMap.get(b.id) ?? BRIGADE_THEMES[0];

                return (
                  <button
                    key={b.id}
                    type="button"
                    className={
                      isPicked ? styles.dayDrawerBrigCardOn : styles.dayDrawerBrigCard
                    }
                    style={
                      isPicked
                        ? { background: theme.bg, borderColor: theme.border }
                        : undefined
                    }
                    onClick={() => applyBrigadeToDay(b)}
                  >
                    <span className={styles.dayDrawerBrigCardTop}>
                      <span
                        className={styles.chipDot}
                        style={{ background: theme.dot }}
                        aria-hidden="true"
                      />
                      <span className={styles.dayDrawerBrigName}>{b.name}</span>
                      {isPicked && (
                        <span className={styles.brigPickCheck} aria-hidden="true">
                          ✓
                        </span>
                      )}
                    </span>
                    <span className={styles.dayDrawerBrigCardSub}>
                      <span>{pluralMasters(activeCount)}</span>
                      <span>·</span>
                      {bBrig ? (
                        <span>Бригадир: {bBrig.first_name}</span>
                      ) : (
                        <span className={styles.popBrigWarn}>Нет бригадира</span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            {pickedBrig && pickedMembers.length > 0 && (
              <div className={styles.dayDrawerPickedBox}>
                <div className={styles.dayDrawerMembers}>
                  {pickedMembers.map((emp) =>
                    renderMemberButton(emp, {
                      isBrigadier: dayBrigadierId === emp.id,
                    }),
                  )}
                </div>
                <button
                  type="button"
                  className={styles.dayDrawerTextLink}
                  onClick={() => openManualPanel('adjust')}
                >
                  Изменить состав и время →
                </button>
              </div>
            )}
          </section>
        )}

      </div>
    );
  }
  function renderManualPanel(isoDate: string) {
    const dayMemberSet = new Set(dayMemberIds);
    const disabledSelectedEmps = dayMemberIds
      .filter((id) => !activeEmpById.has(id))
      .map((id) => allEmpById.get(id))
      .filter((e): e is EmployeeRecord => Boolean(e));
    const visibleSelectedCount =
      activeEmployees.filter((e) => dayMemberSet.has(e.id)).length +
      disabledSelectedEmps.length;
    const brigadierEmp =
      dayBrigadierId !== null && activeEmpById.has(dayBrigadierId)
        ? activeEmpById.get(dayBrigadierId) ?? null
        : null;

    const defWin = getDefaultShiftWindowForDate(isoDate, workHoursRaw);
    const startVal = dayPlannedStart ?? defWin?.startTime ?? FALLBACK_SHIFT_START;
    const endVal = dayPlannedEnd ?? defWin?.endTime ?? FALLBACK_SHIFT_END;
    const startMin = parseShiftTimeMinutes(startVal);
    const endMin = parseShiftTimeMinutes(endVal);
    const isTimeInvalid =
      startMin !== null && endMin !== null && endMin <= startMin;
    const durationMin =
      startMin !== null && endMin !== null && endMin > startMin
        ? endMin - startMin
        : null;
    const isCustomTime =
      defWin !== null
        ? startVal !== defWin.startTime || endVal !== defWin.endTime
        : Boolean(dayPlannedStart || dayPlannedEnd);

    const handleStartChange = (next: string) => {
      const effectiveEnd = dayPlannedEnd ?? defWin?.endTime ?? FALLBACK_SHIFT_END;
      if (defWin && next === defWin.startTime && effectiveEnd === defWin.endTime) {
        setDayPlannedStart(null);
        setDayPlannedEnd(null);
      } else {
        setDayPlannedStart(next);
        setDayPlannedEnd(effectiveEnd);
      }
    };

    const handleEndChange = (next: string) => {
      const effectiveStart = dayPlannedStart ?? defWin?.startTime ?? FALLBACK_SHIFT_START;
      if (defWin && effectiveStart === defWin.startTime && next === defWin.endTime) {
        setDayPlannedStart(null);
        setDayPlannedEnd(null);
      } else {
        setDayPlannedStart(effectiveStart);
        setDayPlannedEnd(next);
      }
    };

    return (
      <div className={styles.dayDrawerScroll}>
        {manualNotice && (
          <div className={styles.manualNoticeBanner}>{manualNotice}</div>
        )}

        <section className={timeStyles.timeCard} aria-label="Время смены">
          <div className={timeStyles.timeHead}>
            <div className={timeStyles.timeTitleGroup}>
              <h3 className={timeStyles.timeTitle}>Время смены</h3>
              {durationMin !== null && (
                <span
                  className={
                    isCustomTime
                      ? timeStyles.durationBadgeCustom
                      : timeStyles.durationBadge
                  }
                >
                  {formatShiftDurationShort(durationMin)}
                </span>
              )}
            </div>
            {isCustomTime && (
              <button
                type="button"
                className={timeStyles.resetBtn}
                onClick={() => {
                  setDayPlannedStart(null);
                  setDayPlannedEnd(null);
                }}
              >
                По умолчанию
              </button>
            )}
          </div>

          <div className={timeStyles.timeGrid}>
            <div className={timeStyles.timeField}>
              <span className={timeStyles.timeFieldLabel}>Начало</span>
              <TimeSelect
                value={startVal}
                options={timeChoices(startVal)}
                onChange={handleStartChange}
                ariaLabel="Начало смены"
              />
            </div>
            <span className={timeStyles.timeDash} aria-hidden="true">
              –
            </span>
            <div className={timeStyles.timeField}>
              <span className={timeStyles.timeFieldLabel}>Окончание</span>
              <TimeSelect
                value={endVal}
                options={timeChoices(endVal)}
                onChange={handleEndChange}
                ariaLabel="Окончание смены"
              />
            </div>
          </div>

          {isTimeInvalid ? (
            <p className={timeStyles.timeError} role="alert">
              Время окончания должно быть позже начала.
            </p>
          ) : isCustomTime && defWin ? (
            <p className={timeStyles.timeHint}>
              Изменено · по графику сервиса {formatShiftWindowRange(defWin)}
            </p>
          ) : defWin ? (
            <p className={timeStyles.timeHint}>
              По графику сервиса · {formatShiftWindowRange(defWin)}
            </p>
          ) : (
            <p className={timeStyles.timeHint}>
              Часы сервиса на этот день не заданы
            </p>
          )}
        </section>

        <div className={styles.composerToolbar}>
          <div className={styles.composerToolbarTop}>
            <div className={styles.composerCountBlock}>
              <span className={styles.composerCount}>
                Выбрано: {visibleSelectedCount} чел.
              </span>
              {disabledSelectedEmps.length > 0 ? (
                <span className={styles.composerBrigWarn}>
                  Уберите отключённых сотрудников
                </span>
              ) : brigadierEmp ? (
                <span className={styles.composerBrigOk}>
                  Бригадир: {brigadierEmp.first_name}
                </span>
              ) : visibleSelectedCount > 0 ? (
                <span className={styles.composerBrigWarn}>
                  Выберите бригадира (☆)
                </span>
              ) : null}
            </div>
            <button
              type="button"
              className={styles.composerSeedReset}
              disabled={visibleSelectedCount === 0}
              onClick={clearComposerSelection}
            >
              Сбросить
            </button>
          </div>

        </div>

        <div className={styles.composerList}>
          {disabledSelectedEmps.map((emp) => (
            <div key={'disabled-' + emp.id} className={styles.composerCardDisabled}>
              <div className={styles.composerCardTop}>
                <button
                  type="button"
                  className={styles.composerCardProfile}
                  aria-pressed={true}
                  onClick={() => toggleDayMember(emp.id)}
                >
                  <EmployeeAvatar
                    firstName={emp.first_name}
                    lastName={emp.last_name}
                    avatarUrl={emp.avatar_url}
                    tone={roleTone(emp.role)}
                    size="sm"
                  />
                  <span className={styles.composerCardInfo}>
                    <span className={styles.composerCardName}>
                      {empFullName(emp)}
                    </span>
                    <span className={styles.composerCardMeta}>
                      <span className={styles.composerDisabledBadge}>Отключён</span>
                    </span>
                  </span>
                </button>
                <div className={styles.composerCardRightActions}>
                  <button
                    type="button"
                    className={styles.composerProfileIconBtn}
                    aria-label={'Профиль: ' + empFullName(emp)}
                    title="Профиль сотрудника"
                    onClick={() => setInspectEmployeeId(emp.id)}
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
                      <circle cx="12" cy="12" r="9" />
                      <line x1="12" y1="16" x2="12" y2="12" />
                      <line x1="12" y1="8" x2="12.01" y2="8" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={true}
                    aria-label={'Убрать ' + empFullName(emp) + ' из состава'}
                    className={styles.composerSwitchOn}
                    onClick={() => toggleDayMember(emp.id)}
                  >
                    <span className={styles.composerSwitchThumb} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          ))}
          {activeEmployees.map((emp) => {
            const checked = dayMemberSet.has(emp.id);
            const isBrig = dayBrigadierId === emp.id;
            const empBrigades = brigadesByEmployeeId.get(emp.id) ?? [];

            return (
              <div
                key={emp.id}
                className={
                  isBrig
                    ? styles.composerCardGold
                    : checked
                      ? styles.composerCardOn
                      : styles.composerCard
                }
              >
                <div className={styles.composerCardTop}>
                  <button
                    type="button"
                    className={styles.composerCardProfile}
                    aria-pressed={checked}
                    onClick={() => toggleDayMember(emp.id)}
                  >
                    <EmployeeAvatar
                      firstName={emp.first_name}
                      lastName={emp.last_name}
                      avatarUrl={emp.avatar_url}
                      tone={roleTone(emp.role)}
                      size="sm"
                    />
                    <span className={styles.composerCardInfo}>
                      <span className={styles.composerCardName}>
                        {empFullName(emp)}
                      </span>
                      <span className={styles.composerCardMeta}>
                        <span className={styles.composerCardRole}>
                          {roleLabel(emp.role)}
                        </span>
                        {empBrigades.map((b) => {
                          const theme = brigadeThemeMap.get(b.id) ?? BRIGADE_THEMES[0];
                          return (
                            <span
                              key={b.id}
                              className={styles.composerBrigChip}
                              style={{
                                background: theme.bg,
                                borderColor: theme.border,
                                color: theme.text,
                              }}
                            >
                              {b.name}
                            </span>
                          );
                        })}
                      </span>
                    </span>
                  </button>

                  <div className={styles.composerCardRightActions}>
                    <button
                      type="button"
                      className={styles.composerProfileIconBtn}
                      aria-label={'Профиль: ' + empFullName(emp)}
                      title="Профиль сотрудника"
                      onClick={() => setInspectEmployeeId(emp.id)}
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
                        <circle cx="12" cy="12" r="9" />
                        <line x1="12" y1="16" x2="12" y2="12" />
                        <line x1="12" y1="8" x2="12.01" y2="8" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={checked}
                      aria-label={
                        checked
                          ? 'Убрать ' + empFullName(emp) + ' из состава'
                          : 'Добавить ' + empFullName(emp) + ' в состав'
                      }
                      className={
                        checked ? styles.composerSwitchOn : styles.composerSwitch
                      }
                      onClick={() => toggleDayMember(emp.id)}
                    >
                      <span className={styles.composerSwitchThumb} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {checked && (
                  <div className={styles.composerCardBrigRow}>
                    <button
                      type="button"
                      className={
                        isBrig ? styles.composerBrigBtnOn : styles.composerBrigBtn
                      }
                      aria-pressed={isBrig}
                      title={
                        isBrig ? 'Убрать роль бригадира' : 'Сделать бригадиром'
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        pickDayBrigadier(emp.id);
                      }}
                    >
                      {isBrig ? '★ Бригадир' : '☆ Сделать бригадиром'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

      </div>
    );
  }

  function employeeMonthStats(empId: number) {
    const prefix = month + '-';
    let planned = 0;
    for (const [date, entry] of Object.entries(entriesMap)) {
      if (!date.startsWith(prefix) || entry.isDayOff) continue;
      const inPlan =
        entry.memberIds.includes(empId) || entry.brigadierId === empId;
      if (!inPlan) continue;
      planned += 1;
    }

    let fact = 0;
    let asBrigadierFact = 0;
    let hours = 0;
    for (const shift of history) {
      if (!shift.work_date.startsWith(prefix)) continue;
      const member = shift.members.find((m) => m.employee_id === empId);
      const isBrig = shift.brigadier_id === empId;
      if (!member && !isBrig) continue;
      fact += 1;
      if (isBrig) asBrigadierFact += 1;
      if (member) {
        const h =
          member.manual_hours != null
            ? member.manual_hours
            : member.hours != null
              ? member.hours
              : member.workedMinutes / 60;
        hours += h;
      } else if (isBrig) {
        // бригадир без personal_shift — не добавляем часы из totalHours всей смены
      }
    }

    return {
      planned,
      fact,
      asBrigadier: asBrigadierFact,
      hours: Math.round(hours * 10) / 10,
    };
  }

  function renderMemberButton(
    emp: EmployeeRecord,
    opts?: { isBrigadier?: boolean; isDisabled?: boolean },
  ) {
    return (
      <button
        key={emp.id}
        type="button"
        className={styles.dayDrawerMemberRow}
        onClick={() => setInspectEmployeeId(emp.id)}
      >
        <EmployeeAvatar
          firstName={emp.first_name}
          lastName={emp.last_name}
          avatarUrl={emp.avatar_url}
          tone={roleTone(emp.role)}
          size="xs"
        />
        <span className={styles.dayDrawerMemberName}>{empFullName(emp)}</span>
        {opts?.isDisabled ? (
          <span className={styles.composerDisabledBadge}>Отключён</span>
        ) : opts?.isBrigadier ? (
          <span className={styles.dayDrawerBrigadierBadge}>Бригадир</span>
        ) : null}
        <span className={styles.dayDrawerMemberChevron} aria-hidden="true">
          ›
        </span>
      </button>
    );
  }

  function renderEmployeeInspect(empId: number) {
    const emp = allEmpById.get(empId) ?? null;
    if (!emp) {
      return (
        <div className={styles.dayDrawerScroll}>
          <p className={styles.dayDrawerEmpty}>Сотрудник не найден</p>
        </div>
      );
    }

    const empBrigades = brigadesByEmployeeId.get(emp.id) ?? [];
    const phoneLink = telHref(emp.phone);
    const tg = telegramHref(emp.telegram_username);
    const stats = employeeMonthStats(emp.id);
    const monthTitle = formatMonthTitle(month);

    return (
      <>
        <div className={styles.dayDrawerScroll}>
          <div className={styles.empInspectProfile}>
            <EmployeeAvatar
              firstName={emp.first_name}
              lastName={emp.last_name}
              avatarUrl={emp.avatar_url}
              tone={roleTone(emp.role)}
              size="md"
            />
            <h3 className={styles.empInspectName}>{empFullName(emp)}</h3>
            <p className={styles.empInspectRole}>{roleLabel(emp.role)}</p>
            <span
              className={
                emp.is_disabled
                  ? styles.empInspectStatusOff
                  : styles.empInspectStatusOn
              }
            >
              {emp.is_disabled ? 'Неактивен' : 'Активен'}
            </span>
          </div>

          <section className={styles.empInspectSection}>
            <h4 className={styles.empInspectSectionLabel}>Бригады</h4>
            {empBrigades.length > 0 ? (
              <div className={styles.empInspectBrigRow}>
                {empBrigades.map((b) => {
                  const theme = brigadeThemeMap.get(b.id) ?? BRIGADE_THEMES[0];
                  return (
                    <span
                      key={b.id}
                      className={styles.empInspectBrigChip}
                      style={{
                        background: theme.bg,
                        borderColor: theme.border,
                        color: theme.text,
                      }}
                    >
                      <span
                        className={styles.chipDot}
                        style={{ background: theme.dot }}
                        aria-hidden="true"
                      />
                      {b.name}
                    </span>
                  );
                })}
              </div>
            ) : (
              <p className={styles.empInspectMuted}>Без бригады</p>
            )}
          </section>

          <section className={styles.empInspectSection}>
            <h4 className={styles.empInspectSectionLabel}>Контакты</h4>
            <div className={styles.empInspectContacts}>
              {phoneLink ? (
                <a className={styles.empInspectContactBtn} href={phoneLink}>
                  <span className={styles.empInspectContactIcon} aria-hidden="true">
                    📞
                  </span>
                  <span>{emp.phone}</span>
                </a>
              ) : (
                <p className={styles.empInspectMuted}>Телефон не указан</p>
              )}
              {tg ? (
                <a
                  className={styles.empInspectContactBtn}
                  href={tg.href}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span className={styles.empInspectContactIcon} aria-hidden="true">
                    ✈
                  </span>
                  <span>{tg.label}</span>
                </a>
              ) : null}
              {emp.email ? (
                <a
                  className={styles.empInspectContactBtn}
                  href={'mailto:' + emp.email}
                >
                  <span className={styles.empInspectContactIcon} aria-hidden="true">
                    ✉
                  </span>
                  <span>{emp.email}</span>
                </a>
              ) : null}
            </div>
          </section>

          <section className={styles.empInspectSection}>
            <h4 className={styles.empInspectSectionLabel}>
              Статистика · {monthTitle}
            </h4>
            <div className={styles.empInspectStats}>
              <div className={styles.empInspectStatTile}>
                <span className={styles.empInspectStatValue}>{stats.planned}</span>
                <span className={styles.empInspectStatLabel}>План смен</span>
              </div>
              <div className={styles.empInspectStatTile}>
                <span className={styles.empInspectStatValue}>{stats.fact}</span>
                <span className={styles.empInspectStatLabel}>Факт смен</span>
              </div>
              <div className={styles.empInspectStatTile}>
                <span className={styles.empInspectStatValue}>
                  {stats.asBrigadier}
                </span>
                <span className={styles.empInspectStatLabel}>Бригадиром</span>
              </div>
              <div className={styles.empInspectStatTile}>
                <span className={styles.empInspectStatValue}>
                  {formatHours(stats.hours)}
                </span>
                <span className={styles.empInspectStatLabel}>Часов за мес.</span>
              </div>
            </div>
          </section>
        </div>

        <footer className={styles.dayDrawerFoot}>
          <button
            type="button"
            className={styles.dayDrawerGhostBtn}
            onClick={() => setInspectEmployeeId(null)}
          >
            ← Назад ко дню
          </button>
          <Link href="/brigady" className={styles.empInspectPersonnelLink}>
            Открыть в «Персонале» →
          </Link>
        </footer>
      </>
    );
  }

  function renderDayDrawer() {
    if (!openDay) return null;
    const isoDate = openDay;
    const isPast = isoDate < todayDate;
    const entry = entriesMap[isoDate] ?? null;
    const shiftsForDay = history.filter((s) => s.work_date === isoDate);
    const stoOffHint = isDefaultStoDayOff(isoDate);
    const saveBtn = miniSaveButtonState();
    const canOpenToday =
      isoDate === todayDate &&
      !hasActiveShift &&
      dayMode !== 'dayoff' &&
      dayMode !== 'none' &&
      dayMemberIds.length > 0 &&
      disabledSelectedIds.length === 0 &&
      hasValidActiveBrigadier;

    let badge: string | null = null;
    if (isPast) badge = 'Прошедший день';
    else if (isoDate === todayDate) badge = 'Сегодня';
    else if (dayMode === 'dayoff' || (stoOffHint && dayMode === 'none')) {
      badge = 'Выходной СТО';
    }

    const isToday = isoDate === todayDate;
    const hasLiveToday =
      isToday && Boolean(activeShift && activeShift.work_date === isoDate);
    const hasOverview = entry !== null || hasLiveToday;
    const showOverview = !isPast && drawerPanel === 'overview' && hasOverview;
    const showManual = !isPast && drawerPanel === 'manual';
    const showNote = !isPast && drawerPanel === 'note' && hasOverview;
    const showEditFromOverview = !isPast && drawerPanel === 'edit' && hasOverview;
    const overviewClearDisabled = pending || hasLiveToday || entry === null;
    const overviewClearTitle = hasLiveToday
      ? 'Нельзя очистить, пока идёт смена'
      : entry === null
        ? 'На этот день план не задан'
        : undefined;

    return (
      <div className={styles.dayDrawerRoot} data-day-drawer="true">
        <button
          type="button"
          className={styles.dayDrawerBackdrop}
          aria-label="Закрыть"
          onClick={closeEditor}
        >
        </button>
        <aside
          ref={dayDrawerPanelRef}
          className={styles.dayDrawerPanel}
          role="dialog"
          aria-modal="true"
          aria-label={formatDayHeading(isoDate)}
          tabIndex={-1}
        >
          <header className={styles.dayDrawerHead}>
            {inspectEmployeeId !== null ? (
              <>
                <div className={[styles.dayDrawerHeadTop, styles.dayDrawerHeadTopNested].join(' ')}>
                  <div className={styles.dayDrawerAppTitleRow}>
                    <span className={styles.dayDrawerAppTitle}>Сотрудник</span>
                  </div>
                  <button
                    type="button"
                    className={styles.dayDrawerBackBtn}
                    onClick={() => setInspectEmployeeId(null)}
                  >
                    ‹ Назад
                  </button>
                  <button
                    type="button"
                    className={styles.dayDrawerMobileBack}
                    aria-label="Назад"
                    onClick={() => setInspectEmployeeId(null)}
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 14 14"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path
                        d="M8.75 3.5 4.75 7l4 3.5"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span>Назад</span>
                  </button>
                  <button
                    type="button"
                    className={styles.dayDrawerCloseBtn}
                    aria-label="Закрыть"
                    onClick={closeEditor}
                  >
                    ×
                  </button>
                </div>
                <div className={styles.dayDrawerHeadDesktopCenter}>
                  <div className={styles.dayDrawerHeadCenter}>
                    <h2 className={styles.dayDrawerTitle}>Карточка сотрудника</h2>
                    <p className={styles.dayDrawerSub}>{formatDayHeading(isoDate)}</p>
                  </div>
                </div>
              </>
            ) : showManual ? (
              <>
                <div className={[styles.dayDrawerHeadTop, styles.dayDrawerHeadTopNested].join(' ')}>
                  <div className={styles.dayDrawerAppTitleRow}>
                    <span className={styles.dayDrawerAppTitle}>Состав вручную</span>
                  </div>
                  <button
                    type="button"
                    className={styles.dayDrawerBackBtn}
                    onClick={backFromManualPanel}
                  >
                    ‹ Назад
                  </button>
                  <button
                    type="button"
                    className={styles.dayDrawerMobileBack}
                    aria-label="Назад"
                    onClick={backFromManualPanel}
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 14 14"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path
                        d="M8.75 3.5 4.75 7l4 3.5"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span>Назад</span>
                  </button>
                  <button
                    type="button"
                    className={styles.dayDrawerCloseBtn}
                    aria-label="Закрыть"
                    onClick={closeEditor}
                  >
                    ×
                  </button>
                </div>
                <div className={styles.dayDrawerDayNav}>
                  <button
                    type="button"
                    className={styles.dayDrawerDayNavBtn}
                    aria-label="Предыдущий день"
                    title="Предыдущий день (←)"
                    disabled={pending || loadingMonth}
                    onClick={() => navigateDrawerDay(-1)}
                  >
                    ‹
                  </button>
                  <div className={styles.dayDrawerHeadCenter}>
                    <h2 className={styles.dayDrawerTitle}>
                      {formatDayHeading(isoDate)}
                    </h2>
                    {hasManualChanges && (
                      <span className={styles.dayDrawerUnsavedHint}>
                        Сохраните или отмените изменения
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className={styles.dayDrawerDayNavBtn}
                    aria-label="Следующий день"
                    title="Следующий день (→)"
                    disabled={pending || loadingMonth}
                    onClick={() => navigateDrawerDay(1)}
                  >
                    ›
                  </button>
                </div>
              </>
            ) : (
              <>
                <div
                  className={[
                    styles.dayDrawerHeadTop,
                    showEditFromOverview || showNote
                      ? styles.dayDrawerHeadTopNested
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <div className={styles.dayDrawerAppTitleRow}>
                    <span className={styles.dayDrawerAppTitle}>
                      {isPast
                        ? 'Итоги дня'
                        : showNote
                          ? 'Заметка на день'
                          : showEditFromOverview
                            ? 'Настройки дня'
                            : 'План на день'}
                    </span>
                    {badge === 'Сегодня' ? (
                      <span
                        className={[
                          styles.dayDrawerBadgeToday,
                          styles.dayDrawerHeadTopStatus,
                        ].join(' ')}
                      >
                        Сегодня
                      </span>
                    ) : badge === 'Выходной СТО' ? (
                      <span
                        className={[
                          styles.dayDrawerBadgeOff,
                          styles.dayDrawerHeadTopStatus,
                        ].join(' ')}
                      >
                        Выходной СТО
                      </span>
                    ) : null}
                  </div>
                  {showEditFromOverview || showNote ? (
                    <button
                      type="button"
                      className={styles.dayDrawerBackBtn}
                      onClick={backToOverview}
                    >
                      ‹ Назад
                    </button>
                  ) : null}
                  {showEditFromOverview || showNote ? (
                    <button
                      type="button"
                      className={styles.dayDrawerMobileBack}
                      aria-label="Назад"
                      onClick={backToOverview}
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 14 14"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M8.75 3.5 4.75 7l4 3.5"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span>Назад</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={styles.dayDrawerMobileBack}
                      aria-label="Закрыть"
                      onClick={closeEditor}
                    >
                      <svg
                        width="13"
                        height="13"
                        viewBox="0 0 14 14"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M3.5 3.5 10.5 10.5M10.5 3.5 3.5 10.5"
                          stroke="currentColor"
                          strokeWidth="1.7"
                          strokeLinecap="round"
                        />
                      </svg>
                      <span>Закрыть</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className={styles.dayDrawerCloseBtn}
                    aria-label="Закрыть"
                    onClick={closeEditor}
                  >
                    ×
                  </button>
                </div>
                <div className={styles.dayDrawerDayNav}>
                  <button
                    type="button"
                    className={styles.dayDrawerDayNavBtn}
                    aria-label="Предыдущий день"
                    title="Предыдущий день (←)"
                    disabled={pending || loadingMonth}
                    onClick={() => navigateDrawerDay(-1)}
                  >
                    ‹
                  </button>
                  <div className={styles.dayDrawerHeadCenter}>
                    <h2 className={styles.dayDrawerTitle}>
                      {formatDayHeading(isoDate)}
                    </h2>
                    {showNote && hasUnsavedNote ? (
                      <span className={styles.dayDrawerUnsavedHint}>
                        Сохраните или отмените изменения
                      </span>
                    ) : badge ? (
                      <span
                        className={[
                          badge === 'Сегодня'
                            ? styles.dayDrawerBadgeToday
                            : badge === 'Выходной СТО'
                              ? styles.dayDrawerBadgeOff
                              : styles.dayDrawerBadgePast,
                          styles.dayDrawerBadgeInNav,
                        ].join(' ')}
                      >
                        {badge}
                      </span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className={styles.dayDrawerDayNavBtn}
                    aria-label="Следующий день"
                    title="Следующий день (→)"
                    disabled={pending || loadingMonth}
                    onClick={() => navigateDrawerDay(1)}
                  >
                    ›
                  </button>
                </div>
              </>
            )}
          </header>

          {inspectEmployeeId !== null ? (
            renderEmployeeInspect(inspectEmployeeId)
          ) : (
            <>
          {isPast ? (
            <div className={styles.dayDrawerScroll}>{renderPastDayBody(isoDate)}</div>
          ) : showNote ? (
            renderNotePanel()
          ) : showOverview ? (
            renderOverviewPanel(isoDate, entry)
          ) : showManual ? (
            renderManualPanel(isoDate)
          ) : (
            renderQuickPanel(isoDate)
          )}

          <footer className={styles.dayDrawerFoot}>
            {isPast ? (
              <>
                {shiftsForDay.length > 0 && onOpenHistoryShift && (
                  <button
                    type="button"
                    className={styles.dayDrawerPrimaryBtn}
                    onClick={() => {
                      closeEditor();
                      onOpenHistoryShift(shiftsForDay[0]?.id ?? null);
                    }}
                  >
                    Открыть в истории →
                  </button>
                )}
                <button
                  type="button"
                  className={styles.dayDrawerGhostBtn}
                  onClick={closeEditor}
                >
                  Закрыть
                </button>
              </>
            ) : showNote ? (
              <>
                <button
                  type="button"
                  className={styles.dayDrawerPrimaryBtn}
                  disabled={pending}
                  onClick={() => handleSaveNote(isoDate, entry, dayNote)}
                >
                  {pending ? 'Сохраняем…' : 'Сохранить заметку'}
                </button>
                {entry?.note ? (
                  <button
                    type="button"
                    className={styles.dayDrawerDangerBtn}
                    disabled={pending}
                    onClick={() => handleSaveNote(isoDate, entry, null)}
                  >
                    Удалить заметку
                  </button>
                ) : null}
              </>
            ) : showOverview ? (
              <>
                {canOpenToday && entry && (
                  <button
                    type="button"
                    className={styles.dayDrawerPrimaryBtn}
                    onClick={() => {
                      closeEditor();
                      onOpenTodayFromPlan(entry);
                    }}
                  >
                    Открыть смену по плану →
                  </button>
                )}
                {clearDayConfirm && entry ? (
                  <div className={styles.dayClearConfirmBox}>
                    <span className={styles.dayClearConfirmText}>
                      {entry.note
                        ? 'Очистить план и заметку?'
                        : 'Очистить план на этот день?'}
                    </span>
                    <div className={styles.dayClearConfirmBtns}>
                      <button
                        type="button"
                        className={styles.dayClearConfirmCancel}
                        disabled={pending}
                        onClick={() => setClearDayConfirm(false)}
                      >
                        Отмена
                      </button>
                      <button
                        type="button"
                        className={styles.dayClearConfirmDanger}
                        disabled={pending}
                        onClick={handleClearDay}
                      >
                        {pending ? 'Очищаем…' : 'Да, очистить'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className={styles.overviewFootActions}>
                    <button
                      type="button"
                      className={styles.overviewSettingsBtn}
                      disabled={pending}
                      onClick={enterEditMode}
                    >
                      <svg
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="12" r="3" />
                        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                      </svg>
                      <span>Настройки</span>
                    </button>
                    <button
                      type="button"
                      className={styles.overviewClearBtn}
                      disabled={overviewClearDisabled}
                      title={overviewClearTitle}
                      onClick={() => setClearDayConfirm(true)}
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                      <span>Очистить день</span>
                    </button>
                  </div>
                )}
              </>
            ) : clearDayConfirm && !showManual && entry ? (
              <div className={styles.dayClearConfirmBox}>
                <span className={styles.dayClearConfirmText}>
                  {entry.note
                    ? 'Очистить план и заметку?'
                    : 'Очистить план на этот день?'}
                </span>
                <div className={styles.dayClearConfirmBtns}>
                  <button
                    type="button"
                    className={styles.dayClearConfirmCancel}
                    disabled={pending}
                    onClick={() => setClearDayConfirm(false)}
                  >
                    Отмена
                  </button>
                  <button
                    type="button"
                    className={styles.dayClearConfirmDanger}
                    disabled={pending}
                    onClick={handleClearDay}
                  >
                    {pending ? 'Очищаем…' : 'Да, очистить'}
                  </button>
                </div>
              </div>
            ) : (
              <div
                className={
                  !showManual && entry
                    ? styles.editFootActions
                    : styles.editFootActionsSingle
                }
              >
                <button
                  type="button"
                  className={styles.dayDrawerPrimaryBtn}
                  disabled={saveBtn.disabled}
                  onClick={() => {
                    if (showManual) {
                      const forceMode: 'brigade' | 'manual' =
                        manualFromAdjust && dayBrigadeId !== null
                          ? 'brigade'
                          : 'manual';
                      handleSaveDay({ forceMode });
                    } else {
                      handleSaveDay();
                    }
                  }}
                >
                  {saveBtn.label}
                </button>
                {!showManual && entry ? (
                  <button
                    type="button"
                    className={styles.dayDrawerDangerBtn}
                    disabled={pending || hasLiveToday}
                    title={
                      hasLiveToday
                        ? 'Нельзя очистить день, пока идёт смена'
                        : undefined
                    }
                    onClick={() => setClearDayConfirm(true)}
                  >
                    Очистить день
                  </button>
                ) : null}
              </div>
            )}
          </footer>
            </>
          )}
        </aside>
        {leaveConfirmOpen && (
          <div className={styles.leaveConfirmRoot}>
            <div
              ref={leaveConfirmCardRef}
              className={styles.leaveConfirmCard}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby={leaveConfirmTitleId}
              aria-describedby={leaveConfirmTextId}
              tabIndex={-1}
            >
              <h2 className={styles.leaveConfirmTitle} id={leaveConfirmTitleId}>
                Есть несохранённые изменения
              </h2>
              <p className={styles.leaveConfirmText} id={leaveConfirmTextId}>
                {openDay ? formatDayHeading(openDay) + ': ' : ''}
                правки в плане не сохранены. Если выйти сейчас, они пропадут.
              </p>
              <div className={styles.leaveConfirmActions}>
                <button
                  type="button"
                  className={styles.leaveConfirmStay}
                  onClick={cancelLeave}
                  autoFocus
                >
                  Остаться
                </button>
                <button
                  type="button"
                  className={styles.leaveConfirmLeave}
                  onClick={confirmLeave}
                >
                  Выйти без сохранения
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <section className={styles.scheduleSection} aria-label="Календарь графика смен">
      {/* Единая шапка календаря */}
      <div className={styles.calToolbar}>
        <div className={styles.calToolbarSide} aria-hidden="true" />
        <div className={styles.calMonthNav}>
          <button
            type="button"
            className={styles.calNavBtn}
            aria-label="Предыдущий месяц"
            disabled={loadingMonth}
            onClick={() => void loadMonth(shiftMonth(month, -1))}
          >
            ←
          </button>
          <h2 className={styles.calMonthTitle}>
            {formatMonthTitle(month)}
            {loadingMonth && <span className={styles.calLoading}> …</span>}
          </h2>
          <button
            type="button"
            className={styles.calNavBtn}
            aria-label="Следующий месяц"
            disabled={loadingMonth}
            onClick={() => void loadMonth(shiftMonth(month, 1))}
          >
            →
          </button>
        </div>
        <div className={styles.calToolbarSideEnd}>
          {month !== todayDate.slice(0, 7) && (
            <button
              type="button"
              className={styles.ghostBtnSm}
              disabled={loadingMonth}
              onClick={() => void loadMonth(todayDate.slice(0, 7))}
            >
              Сегодня
            </button>
          )}
        </div>
      </div>

      <div className={styles.calWeekNavWrap} ref={weekPickerRef}>
        <div className={styles.calWeekNav}>
          <button
            type="button"
            className={styles.calWeekNavBtn}
            aria-label="Предыдущая неделя"
            onClick={() => navigateWeek(-1)}
          >
            ‹
          </button>
          <div className={styles.calWeekNavCenter}>
            <button
              type="button"
              className={styles.calWeekTitleBtn}
              aria-expanded={weekPickerOpen}
              aria-haspopup="dialog"
              onClick={() => {
                if (weekPickerOpen) setWeekPickerOpen(false);
                else openWeekPicker();
              }}
            >
              <span className={styles.calWeekTitleIcon} aria-hidden="true">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <path d="M16 2v4M8 2v4M3 10h18" />
                </svg>
              </span>
              <span className={styles.calWeekTitleText}>
                <span className={styles.calWeekTitleFull}>
                  {formatWeekRangeTitle(weekStart)}
                </span>
                <span className={styles.calWeekTitleShort}>
                  {formatWeekRangeTitleCompact(weekStart)}
                </span>
              </span>
            </button>
          </div>
          <button
            type="button"
            className={styles.calWeekNavBtn}
            aria-label="Следующая неделя"
            onClick={() => navigateWeek(1)}
          >
            ›
          </button>
        </div>

        {weekPickerOpen && (
          <div
            className={styles.weekPicker}
            role="dialog"
            aria-label="Выбор недели"
          >
            <div className={styles.weekPickerHead}>
              <button
                type="button"
                className={styles.weekPickerNavBtn}
                aria-label="Предыдущий месяц"
                onClick={() => setPickerMonth((m) => shiftMonthYm(m, -1))}
              >
                ‹
              </button>
              <div className={styles.weekPickerHeadCenter}>
                <select
                  className={styles.weekPickerSelect}
                  aria-label="Месяц"
                  value={Number(pickerMonth.slice(5, 7))}
                  onChange={(e) => {
                    const mm = String(Number(e.target.value)).padStart(2, '0');
                    setPickerMonth(pickerMonth.slice(0, 5) + mm);
                  }}
                >
                  {MONTHS_NOM_SHORT.map((label, idx) => (
                    <option key={label} value={idx + 1}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  className={styles.weekPickerSelect}
                  aria-label="Год"
                  value={Number(pickerMonth.slice(0, 4))}
                  onChange={(e) => {
                    setPickerMonth(e.target.value + pickerMonth.slice(4));
                  }}
                >
                  {pickerYearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className={styles.weekPickerNavBtn}
                aria-label="Следующий месяц"
                onClick={() => setPickerMonth((m) => shiftMonthYm(m, 1))}
              >
                ›
              </button>
            </div>

            <div className={styles.weekPickerWeekdays} aria-hidden="true">
              {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>

            <div className={styles.weekPickerGrid}>
              {pickerGrid.map((cell) => {
                const inWeek = weekDays.includes(cell.isoDate);
                const isToday = cell.isoDate === todayDate;
                return (
                  <button
                    key={cell.isoDate}
                    type="button"
                    className={[
                      styles.weekPickerDay,
                      cell.inMonth ? '' : styles.weekPickerDayMuted,
                      inWeek ? styles.weekPickerDayInWeek : '',
                      isToday ? styles.weekPickerDayToday : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => jumpToIsoDate(cell.isoDate)}
                  >
                    {cell.dayNum}
                  </button>
                );
              })}
            </div>

            <div className={styles.weekPickerFoot}>
              <button
                type="button"
                className={styles.weekPickerTodayBtn}
                onClick={goToTodayWeek}
              >
                Сегодня
              </button>
            </div>
          </div>
        )}
      </div>

      {!weekContainsToday && (
        <button
          type="button"
          className={styles.calWeekTodayBarBtn}
          onClick={goToTodayWeek}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polyline points="9 14 4 9 9 4" />
            <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
          </svg>
          <span>Вернуться на сегодня</span>
        </button>
      )}

      {/* Компактная горизонтальная панель автозаполнения (без модалок) */}
      {patternBarOpen && (
        <div className={styles.dayDrawerRoot} data-fill-drawer="true">
          <button
            type="button"
            className={styles.dayDrawerBackdrop}
            aria-label="Закрыть"
            onClick={() => setPatternBarOpen(false)}
          >
          </button>
          <aside
            ref={patternDrawerPanelRef}
            className={styles.dayDrawerPanel}
            role="dialog"
            aria-modal="true"
            aria-label="Заполнить месяц"
            tabIndex={-1}
          >
            <header className={styles.dayDrawerHead}>
              <div className={styles.dayDrawerHeadTop}>
                <div className={[styles.dayDrawerAppTitleRow, styles.dayDrawerAppTitleStack].join(' ')}>
                  <span className={styles.dayDrawerAppTitle}>Заполнить месяц</span>
                  <span className={styles.dayDrawerAppSub}>{formatMonthTitle(month)}</span>
                </div>
                <button
                  type="button"
                  className={styles.dayDrawerMobileBack}
                  aria-label="Закрыть"
                  onClick={() => setPatternBarOpen(false)}
                >
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 14 14"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M3.5 3.5 10.5 10.5M10.5 3.5 3.5 10.5"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span>Закрыть</span>
                </button>
                <button
                  type="button"
                  className={styles.dayDrawerCloseBtn}
                  aria-label="Закрыть"
                  onClick={() => setPatternBarOpen(false)}
                >
                  ×
                </button>
              </div>
              <div
                className={[
                  styles.dayDrawerHeadCenter,
                  styles.dayDrawerFillTitle,
                ].join(' ')}
              >
                <h2 className={styles.dayDrawerTitle}>Заполнить месяц</h2>
                <p className={styles.dayDrawerSub}>{formatMonthTitle(month)}</p>
              </div>
            </header>

            <div className={styles.dayDrawerScroll}>
              <section className={styles.dayDrawerSection}>
                <h3 className={styles.dayDrawerLabel}>Схема</h3>
                <div className={styles.fillSchemeGrid}>
                  <button
                    type="button"
                    className={
                      fillMode === 'copy' ? styles.fillSchemeCardOn : styles.fillSchemeCard
                    }
                    onClick={() => setFillMode('copy')}
                  >
                    <span className={styles.fillSchemeCardTitle}>Скопировать прошлый месяц</span>
                    <span className={styles.fillSchemeCardHint}>
                      По числам
                      {month === todayDate.slice(0, 7) ? ', с сегодня' : ', с 1-го числа'}
                    </span>
                  </button>
                  {(
                    [
                      {
                        id: '5/2' as const,
                        label: 'Все рабочие дни СТО',
                        hint: 'Одна бригада на все рабочие дни',
                      },
                      { id: '2/2' as const, label: '2/2', hint: 'Две бригады по очереди' },
                      { id: '3/3' as const, label: '3/3', hint: 'Две бригады по очереди' },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={
                        fillMode === 'scheme' && pattern === p.id
                          ? styles.fillSchemeCardOn
                          : styles.fillSchemeCard
                      }
                      onClick={() => {
                        setFillMode('scheme');
                        setPattern(p.id);
                        if (p.id === '2/2' || p.id === '3/3') {
                          setCycleSlots((prev) => ensureCycleSlots(prev));
                        }
                      }}
                    >
                      <span className={styles.fillSchemeCardTitle}>{p.label}</span>
                      <span className={styles.fillSchemeCardHint}>{p.hint}</span>
                    </button>
                  ))}
                </div>
              </section>

              {fillMode === 'scheme' && (
                <section className={styles.dayDrawerSection}>
                  {pattern === '5/2' ? (
                    <label className={styles.fillField}>
                      <span className={styles.dayDrawerLabel}>Бригада</span>
                      <select
                        className={styles.selectInput}
                        value={primaryBrigadeId}
                        onChange={(e) =>
                          setPrimaryBrigadeId(e.target.value ? Number(e.target.value) : '')
                        }
                      >
                        <option value="">Выберите…</option>
                        {brigades.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name} ({pluralMasters(b.member_ids.length)})
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <>
                      <h3 className={styles.dayDrawerLabel}>Цикл бригад</h3>
                      <div className={styles.fillCycleList}>
                        {cycleSlots.map((slotId, index) => (
                          <div key={'cycle-' + index} className={styles.fillCycleRow}>
                            <label className={styles.fillField}>
                              <span className={styles.dayDrawerLabel}>
                                {index === 0
                                  ? 'Бригада 1'
                                  : index === 1
                                    ? 'Бригада 2 / СТО не работает'
                                    : 'Бригада ' + (index + 1) + ' / СТО не работает'}
                              </span>
                              <span className={styles.fillCycleSelectWrap}>
                                <select
                                  className={styles.selectInput}
                                  value={slotId === null ? '' : String(slotId)}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    if (index === 0) {
                                      if (!raw) return;
                                      updateCycleSlot(index, Number(raw));
                                    } else {
                                      updateCycleSlot(index, raw ? Number(raw) : null);
                                    }
                                  }}
                                >
                                  {index === 0 ? (
                                    <option value="">Выберите…</option>
                                  ) : (
                                    <option value="">СТО не работает</option>
                                  )}
                                  {brigades.map((b) => (
                                    <option key={b.id} value={b.id}>
                                      {b.name} ({pluralMasters(b.member_ids.length)})
                                    </option>
                                  ))}
                                </select>
                                {index >= 2 ? (
                                  <button
                                    type="button"
                                    className={styles.fillCycleRemoveBtn}
                                    aria-label={'Удалить слот ' + (index + 1)}
                                    onClick={() => removeCycleSlot(index)}
                                  >
                                    ×
                                  </button>
                                ) : null}
                              </span>
                            </label>
                          </div>
                        ))}
                      </div>
                      {cycleSlots.length < 10 ? (
                        <button
                          type="button"
                          className={styles.fillCycleAddBtn}
                          onClick={addCycleSlot}
                        >
                          + Добавить бригаду в цикл
                        </button>
                      ) : null}
                    </>
                  )}

                  <div className={styles.fillDateRow}>
                    <label className={styles.fillField}>
                      <span className={styles.dayDrawerLabel}>С</span>
                      <input
                        type="date"
                        className={styles.dateInput}
                        value={patternStart}
                        min={month === todayDate.slice(0, 7) ? todayDate : bounds.first}
                        max={bounds.last}
                        onChange={(e) => {
                          const next = e.target.value;
                          const minDate =
                            month === todayDate.slice(0, 7) ? todayDate : bounds.first;
                          const clamped = next < minDate ? minDate : next;
                          setPatternStart(clamped);
                          if (clamped > patternEnd) {
                            setPatternEnd(clamped);
                          }
                        }}
                      />
                    </label>
                    <label className={styles.fillField}>
                      <span className={styles.dayDrawerLabel}>По</span>
                      <input
                        type="date"
                        className={styles.dateInput}
                        value={patternEnd}
                        min={patternStart}
                        max={bounds.last}
                        onChange={(e) => setPatternEnd(e.target.value)}
                      />
                    </label>
                  </div>
                </section>
              )}

              {fillMode === 'copy' && (
                <p className={styles.copyMonthHint}>
                  Скопирует план прошлого месяца по числам
                  {month === todayDate.slice(0, 7)
                    ? ' начиная с сегодня'
                    : ' с 1-го числа'}
                  .
                </p>
              )}

              <section className={styles.dayDrawerSection}>
                <h3 className={styles.dayDrawerLabel}>Параметры</h3>
                <div className={styles.fillChecks}>
                  {workingDays.length < 7 && (
                    <label className={styles.checkRowLabel}>
                      <input
                        type="checkbox"
                        checked={skipStoOffDays}
                        onChange={(e) => setSkipStoOffDays(e.target.checked)}
                      />
                      <span>Пропускать выходные СТО</span>
                    </label>
                  )}
                  <label className={styles.checkRowLabel}>
                    <input
                      type="checkbox"
                      checked={overwriteExisting}
                      onChange={(e) => setOverwriteExisting(e.target.checked)}
                    />
                    <span>Перезаписать заполненные дни</span>
                  </label>
                </div>
              </section>

              {patternFeedback ? (
                <p className={styles.patternFeedbackInline}>{patternFeedback}</p>
              ) : null}
            </div>

            <footer className={styles.dayDrawerFoot}>
              <button
                type="button"
                className={styles.calmBtn}
                disabled={pending}
                onClick={() => setPatternBarOpen(false)}
              >
                Отмена
              </button>
              {fillMode === 'copy' ? (
                <button
                  type="button"
                  className={styles.dayDrawerPrimaryBtn}
                  disabled={pending}
                  onClick={handleCopyPreviousMonth}
                >
                  {pending ? 'Копируем…' : 'Применить'}
                </button>
              ) : (
                <button
                  type="button"
                  className={styles.dayDrawerPrimaryBtn}
                  disabled={pending || !primaryBrigadeId}
                  onClick={handleApplyPattern}
                >
                  {pending ? 'Применяем…' : 'Применить'}
                </button>
              )}
            </footer>
          </aside>
        </div>
      )}

      {/* Полноширинная сетка календаря (align-items: start — раскрытая ячейка не тянет соседей) */}
      <div className={styles.calCard}>
        <div className={styles.calWeekHead} aria-hidden="true">
          {WEEKDAYS.map((w, idx) => {
            const dow = idx + 1; // 1=Пн .. 7=Вс
            const isOffDay = !workingDaysSet.has(dow);
            return (
              <div
                key={w}
                className={isOffDay ? styles.calWeekDayOff : styles.calWeekDay}
              >
                {w}
              </div>
            );
          })}
        </div>

        <div className={styles.calGrid}>
          {gridCells.map((cell, idx) => {
            const entry = entriesMap[cell.isoDate] ?? null;
            const fact = factByDate.get(cell.isoDate) ?? null;
            const isToday = cell.isoDate === todayDate;
            const isOpen = cell.isoDate === openDay;

            // Факт из history важнее плана: показываем, что реально отработали.
            // За день может быть несколько закрытых смен — собираем все.
            const useFact = fact !== null;
            const factGroups = useFact ? factGroupsOf(fact) : null;
            const displayBrigadeIds = useFact
              ? factGroups!.brigadeIds
              : entry && entry.brigadeId !== null
                ? [entry.brigadeId]
                : [];
            const displayBrigadierIds = useFact
              ? factGroups!.brigadierIds
              : entry && entry.brigadierId !== null
                ? [entry.brigadierId]
                : [];
            const displayMemberIds = useFact
              ? factGroups!.memberIds
              : entry
                ? entry.memberIds
                : [];
            const displayNote = useFact
              ? factGroups!.notes.join(' · ') || null
              : entry
                ? entry.note
                : null;
            const isDayOff = !useFact && Boolean(entry?.isDayOff);
            const isStoDefaultOff =
              cell.inCurrentMonth &&
              !entry &&
              !factByDate.has(cell.isoDate) &&
              !workingDaysSet.has(stoWeekdayFromIso(cell.isoDate));

            const displayBrigs = displayBrigadeIds
              .map((id) => brigadeById.get(id))
              .filter((b): b is BrigadeRecord => Boolean(b));
            const brig = displayBrigs[0] ?? null;
            const brigTheme = brig
              ? brigadeThemeMap.get(brig.id) ?? BRIGADE_THEMES[0]
              : null;
            const brigadeLabel =
              displayBrigs.length > 0 ? displayBrigs.map((b) => b.name).join(' + ') : null;
            const displayBrigadiers = displayBrigadierIds
              .map((id) => allEmpById.get(id))
              .filter((e): e is EmployeeRecord => Boolean(e));
            const brigadierLabel = displayBrigadiers.map((e) => e.first_name).join(', ');
            const displayMembers = displayMemberIds
              .map((id) => allEmpById.get(id))
              .filter((e): e is EmployeeRecord => Boolean(e));

            const hasShiftData = !isDayOff && (brig !== null || displayMembers.length > 0);
            const missingBrigadier = hasShiftData && displayBrigadiers.length === 0;

            // На десктопе раскрываем саму ячейку inline; на мобилке рендерим компактную ячейку + bottom sheet ниже
            const isPastDay = cell.isoDate < todayDate;
            const pastHasContent = isPastDay && (Boolean(entry) || Boolean(fact));
            const pastLocked = isPastDay && !pastHasContent;
            const canAssignPlaceholder =
              !isPastDay &&
              cell.inCurrentMonth &&
              cell.isoDate >= todayDate &&
              !isDayOff &&
              !isStoDefaultOff &&
              !hasShiftData;

            const cellAccent = isDayOff
              ? '#94a3b8'
              : brigTheme
                ? brigTheme.dot
                : hasShiftData
                  ? '#f59e0b'
                  : isToday
                    ? '#facc15'
                    : undefined;

            const factHoursLabel = fact
              ? fact.count > 1
                ? fact.count + ' см. · ' + formatHours(fact.totalHours)
                : formatHours(fact.totalHours)
              : null;

            const liveShiftToday =
              isToday && activeShift && activeShift.work_date === cell.isoDate
                ? activeShift
                : null;
            const liveActiveMembers = liveShiftToday
              ? liveShiftToday.members.filter((m) => m.ended_at === null)
              : [];
            const livePausedToday =
              liveActiveMembers.length > 0 &&
              liveActiveMembers.every((m) => m.activePause !== null);
            const liveHoursToday = liveShiftToday
              ? shiftDurationHours(liveShiftToday, nowMs > 0 ? nowMs : undefined)
              : 0;

            const collapsedContent = !cell.inCurrentMonth ? (
              <span className={styles.calCellTop}>
                <span className={styles.calDayNum}>{cell.dayNum}</span>
              </span>
            ) : (
              <>
                <span className={styles.calCellTop}>
                  <span
                    className={isToday ? styles.calDayNumToday : styles.calDayNum}
                  >
                    {cell.dayNum}
                  </span>
                  {liveShiftToday ? (
                    <span
                      className={
                        livePausedToday ? styles.calLivePillPause : styles.calLivePill
                      }
                      title={
                        (livePausedToday ? 'Смена на паузе: ' : 'Смена идёт: ') +
                        formatHours(liveHoursToday)
                      }
                    >
                      <span
                        className={
                          livePausedToday ? styles.calLiveDotPause : styles.calLiveDot
                        }
                        aria-hidden="true"
                      />
                      {livePausedToday ? 'Пауза' : 'Идёт'} · {formatHours(liveHoursToday)}
                    </span>
                  ) : factHoursLabel ? (
                    <span
                      className={styles.calFactHours}
                      title={
                        fact!.count > 1
                          ? 'Смен за день: ' +
                            fact!.count +
                            ' · ' +
                            formatHours(fact!.totalHours)
                          : 'Закрытая смена: ' + formatHours(fact!.totalHours)
                      }
                    >
                      {factHoursLabel}
                    </span>
                  ) : isStoDefaultOff ? (
                    <span className={styles.calStoOffCorner}>
                      <span className={styles.calStoOffFull}>Выходной</span>
                      <span className={styles.calStoOffShort}>Вых.</span>
                    </span>
                  ) : canAssignPlaceholder ? (
                    <span className={styles.calPlusBtn} aria-hidden="true">
                      +
                    </span>
                  ) : null}
                </span>

                <span className={styles.calCellBody}>
                  {isDayOff ? (
                    <span className={styles.calDayOffTag}>СТО закрыто</span>
                  ) : isStoDefaultOff ? null : hasShiftData ? (
                    <>
                      <span className={styles.calCellMid}>
                        {brigadeLabel ? (
                          <span className={styles.calBrigName} title={brigadeLabel}>
                            {brigadeLabel}
                          </span>
                        ) : (
                          <span className={styles.calNeutralBadge}>
                            {useFact ? 'Смена по факту' : 'Свободный состав'}
                          </span>
                        )}
                        {displayBrigadiers.length > 0 ? (
                          <span className={styles.calBrigadierLine}>
                            Бриг. {brigadierLabel}
                          </span>
                        ) : missingBrigadier ? (
                          <span className={styles.calNoBrigText}>Нет бригадира</span>
                        ) : null}
                        {!useFact &&
                          entry &&
                          (() => {
                            const cellWin = resolvePlannedShiftWindow({
                              dateYmd: cell.isoDate,
                              workHoursRaw,
                              plannedStartTime: entry.plannedStartTime,
                              plannedEndTime: entry.plannedEndTime,
                            });
                            if (!cellWin || !cellWin.isCustom) return null;
                            return (
                              <span
                                className={styles.calCustomHoursTag}
                                title="Изменённое время смены"
                              >
                                {formatShiftWindowRange(cellWin)}
                              </span>
                            );
                          })()}
                      </span>

                      <span className={styles.calCellFoot}>
                        {displayMembers.length > 0 && (
                          <span className={styles.calAvatarsRow}>
                            <span className={styles.calAvatarStack}>
                              {displayMembers.slice(0, 3).map((m) => (
                                <span key={m.id} className={styles.calAvatarItem}>
                                  <EmployeeAvatar
                                    firstName={m.first_name}
                                    lastName={m.last_name}
                                    avatarUrl={m.avatar_url}
                                    tone={roleTone(m.role)}
                                    size="xs"
                                  />
                                </span>
                              ))}
                              {displayMembers.length > 3 && (
                                <span className={styles.calAvatarMore}>
                                  +{displayMembers.length - 3}
                                </span>
                              )}
                            </span>
                            <span className={styles.calMastersText}>
                              {displayMembers.length} маст.
                            </span>
                          </span>
                        )}
                        {displayNote && (
                          <span className={styles.calNoteLine} title={displayNote}>
                            {displayNote}
                          </span>
                        )}
                      </span>
                    </>
                  ) : null}
                </span>
              </>
            );

            const isFilledVisual =
              cell.inCurrentMonth && (hasShiftData || isDayOff || Boolean(fact));

            const baseCellClass = [
              styles.calCell,
              !cell.inCurrentMonth ? styles.calCellOutside : '',
              isStoDefaultOff && cell.inCurrentMonth ? styles.calCellStoOff : '',
              pastLocked && cell.inCurrentMonth ? styles.calCellPast : '',
              pastHasContent && cell.inCurrentMonth ? styles.calCellPastHasData : '',
              canAssignPlaceholder ? styles.calCellAssignable : '',
              isDayOff ? styles.calCellDayOff : '',
              hasShiftData || Boolean(fact) ? styles.calCellFilled : '',
              fact ? styles.calCellFact : '',
              isToday ? styles.calCellToday : '',
              isOpen ? styles.calCellSelected : '',
              isFilledVisual && !isOpen && !pastLocked ? styles.calCellLift : '',
            ]
              .filter(Boolean)
              .join(' ');

            const cellStyle = cellAccent && isFilledVisual
              ? ({ ['--cell-accent']: cellAccent } as CSSProperties)
              : undefined;

            return (
              <div key={cell.isoDate} className={styles.calCellWrap}>
                <button
                  type="button"
                  data-cal-cell="true"
                  className={baseCellClass}
                  style={cellStyle}
                  disabled={pastLocked}
                  aria-disabled={pastLocked || undefined}
                  onClick={() => handleCellClick(cell.isoDate)}
                >
                  {collapsedContent}
                </button>

              </div>
            );
          })}
        </div>


        <div className={styles.calWeek} aria-label="Неделя графика">
          {weekDays.map((isoDate) => {
            const entry = entriesMap[isoDate] ?? null;
            const fact = factByDate.get(isoDate) ?? null;
            const isToday = isoDate === todayDate;
            const isOpen = isoDate === openDay;
            const useFact = fact !== null;
            const factGroups = useFact ? factGroupsOf(fact) : null;
            const displayBrigadeIds = useFact
              ? factGroups!.brigadeIds
              : entry && entry.brigadeId !== null
                ? [entry.brigadeId]
                : [];
            const displayBrigadierIds = useFact
              ? factGroups!.brigadierIds
              : entry && entry.brigadierId !== null
                ? [entry.brigadierId]
                : [];
            const displayMemberIds = useFact
              ? factGroups!.memberIds
              : entry
                ? entry.memberIds
                : [];
            const displayNote = useFact
              ? factGroups!.notes.join(' · ') || null
              : entry
                ? entry.note
                : null;
            const isDayOff = !useFact && Boolean(entry?.isDayOff);
            const isStoDefaultOff =
              !entry &&
              !fact &&
              !workingDaysSet.has(stoWeekdayFromIso(isoDate));
            const displayBrigs = displayBrigadeIds
              .map((id) => brigadeById.get(id))
              .filter((b): b is BrigadeRecord => Boolean(b));
            const brig = displayBrigs[0] ?? null;
            const brigTheme = brig
              ? brigadeThemeMap.get(brig.id) ?? BRIGADE_THEMES[0]
              : null;
            const brigadeLabel =
              displayBrigs.length > 0 ? displayBrigs.map((b) => b.name).join(' + ') : null;
            const displayBrigadiers = displayBrigadierIds
              .map((id) => allEmpById.get(id))
              .filter((e): e is EmployeeRecord => Boolean(e));
            const brigadierLabel = displayBrigadiers.map((e) => e.first_name).join(', ');
            const displayMembers = displayMemberIds
              .map((id) => allEmpById.get(id))
              .filter((e): e is EmployeeRecord => Boolean(e));
            const hasShiftData =
              !isDayOff && (brig !== null || displayMembers.length > 0);
            const missingBrigadier = hasShiftData && displayBrigadiers.length === 0;
            const liveShiftToday =
              isToday && activeShift && activeShift.work_date === isoDate
                ? activeShift
                : null;
            const liveActiveMembers = liveShiftToday
              ? liveShiftToday.members.filter((m) => m.ended_at === null)
              : [];
            const livePausedToday =
              liveActiveMembers.length > 0 &&
              liveActiveMembers.every((m) => m.activePause !== null);
            const liveHoursToday = liveShiftToday
              ? shiftDurationHours(liveShiftToday, nowMs > 0 ? nowMs : undefined)
              : 0;
            const isPastDay = isoDate < todayDate;
            const pastHasContent =
              isPastDay && (Boolean(entry) || Boolean(fact));
            const pastLocked = isPastDay && !pastHasContent;
            const canAssignPlaceholder =
              !isPastDay &&
              isoDate >= todayDate &&
              !isDayOff &&
              !isStoDefaultOff &&
              !hasShiftData;
            const factHoursLabel = fact
              ? fact.count > 1
                ? fact.count + ' см. · ' + formatHours(fact.totalHours)
                : formatHours(fact.totalHours)
              : null;
            const cellAccent = isDayOff
              ? '#94a3b8'
              : brigTheme
                ? brigTheme.dot
                : hasShiftData
                  ? '#f59e0b'
                  : isToday
                    ? '#facc15'
                    : undefined;

            let midLabel = 'Не назначено';
            if (isDayOff || isStoDefaultOff) midLabel = 'Выходной СТО';
            else if (brigadeLabel) midLabel = brigadeLabel;
            else if (hasShiftData)
              midLabel = useFact ? 'Смена по факту' : 'Свободный состав';

            const rowClass = [
              styles.calWeekRow,
              isToday ? styles.calWeekRowToday : '',
              isOpen ? styles.calWeekRowSelected : '',
              pastLocked ? styles.calWeekRowMuted : '',
              hasShiftData || Boolean(fact) || isDayOff
                ? styles.calWeekRowFilled
                : '',
              isStoDefaultOff ? styles.calWeekRowStoOff : '',
              canAssignPlaceholder && !isToday ? styles.calWeekRowAssignable : '',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <button
                key={'week-' + isoDate}
                type="button"
                className={rowClass}
                style={
                  cellAccent && (hasShiftData || isDayOff || Boolean(fact))
                    ? ({ ['--cell-accent']: cellAccent } as CSSProperties)
                    : undefined
                }
                disabled={pastLocked}
                aria-disabled={pastLocked || undefined}
                onClick={() => handleCellClick(isoDate)}
              >
                <span className={styles.calWeekDayCol}>
                  <span
                    className={
                      isToday
                        ? styles.calWeekDayLabelToday
                        : styles.calWeekDayLabel
                    }
                  >
                    {formatWeekDayLabel(isoDate)}
                  </span>
                  {isToday ? (
                    <span className={styles.calWeekTodayBadge}>Сегодня</span>
                  ) : null}
                </span>

                <span className={styles.calWeekMid}>
                  {brig && brigTheme ? (
                    <span className={styles.calWeekBrigLine}>
                      <span
                        className={styles.chipDot}
                        style={{ background: brigTheme.dot }}
                        aria-hidden="true"
                      />
                      <span className={styles.calWeekBrigName}>{midLabel}</span>
                    </span>
                  ) : midLabel === 'Не назначено' ? (
                    <span className={styles.calWeekEmpty}>{midLabel}</span>
                  ) : (
                    <span className={styles.calWeekBrigName}>{midLabel}</span>
                  )}
                  {displayBrigadiers.length > 0 && !isDayOff && !isStoDefaultOff ? (
                    <span className={styles.calWeekSub}>
                      Бриг. {brigadierLabel}
                    </span>
                  ) : missingBrigadier && !isDayOff && !isStoDefaultOff ? (
                    <span className={styles.calNoBrigText}>Нет бригадира</span>
                  ) : null}
                  {displayNote ? (
                    <span className={styles.calWeekNote} title={displayNote}>
                      {displayNote}
                    </span>
                  ) : null}
                </span>

                <span className={styles.calWeekSide}>
                  <span className={styles.calWeekRightTop}>
                    {liveShiftToday ? (
                      <span
                        className={
                          livePausedToday ? styles.calLivePillPause : styles.calLivePill
                        }
                      >
                        <span
                          className={
                            livePausedToday ? styles.calLiveDotPause : styles.calLiveDot
                          }
                          aria-hidden="true"
                        />
                        {livePausedToday ? 'На паузе' : 'Смена идёт'} ·{' '}
                        {formatHours(liveHoursToday)}
                      </span>
                    ) : factHoursLabel ? (
                      <span className={styles.calFactHours}>{factHoursLabel}</span>
                    ) : null}
                    {canAssignPlaceholder ? (
                      <span className={styles.calWeekAssign}>
                        <span className={styles.calWeekAssignFull}>+ Назначить</span>
                        <span className={styles.calWeekAssignShort}>+</span>
                      </span>
                    ) : null}
                  </span>
                  <span className={styles.calWeekRight}>
                    {displayMembers.length > 0 && !isDayOff ? (
                      <>
                        <span className={styles.calWeekAvatarStack}>
                          {displayMembers.slice(0, 3).map((m) => (
                            <span key={m.id} className={styles.calWeekAvatarItem}>
                              <EmployeeAvatar
                                firstName={m.first_name}
                                lastName={m.last_name}
                                avatarUrl={m.avatar_url}
                                tone={roleTone(m.role)}
                                size="xs"
                              />
                            </span>
                          ))}
                          {displayMembers.length > 3 ? (
                            <span className={styles.calWeekAvatarMore}>
                              +{displayMembers.length - 3}
                            </span>
                          ) : null}
                        </span>
                        <span className={styles.calWeekMastersText}>
                          {displayMembers.length} маст.
                        </span>
                      </>
                    ) : null}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {renderDayDrawer()}

    </section>
  );
}
