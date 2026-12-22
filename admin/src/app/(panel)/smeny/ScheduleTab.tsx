'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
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
  fetchScheduleMonthAction,
  saveScheduleDayAction,
} from './actions';
import { empFullName, formatHours, pluralMasters, roleTone } from './smeny-helpers';
import styles from './smeny.module.css';

function normalizeTelegramUsername(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let s = raw.trim();
  s = s.replace(/^https?:\/\/(?:www\.)?(?:t\.me|telegram\.me)\//i, '');
  s = s.replace(/^(?:t\.me|telegram\.me)\//i, '');
  s = s.replace(/^@+/, '').split(/[/?#]/)[0]?.trim() ?? '';
  return s ? s : null;
}

interface ScheduleTabProps {
  initialMonth: string; // YYYY-MM
  todayDate: string; // YYYY-MM-DD (Europe/Minsk)
  initialSelectedDay: string | null;
  initialEntries: ShiftScheduleEntry[];
  brigades: BrigadeRecord[];
  employees: EmployeeRecord[];
  history: ShiftRecord[];
  hasActiveShift: boolean;
  /** Рабочие дни СТО: 1=Пн … 7=Вс */
  workingDays?: number[];
  onMonthDayUrlChange: (month: string, day: string | null) => void;
  onTodayScheduleChange: (entry: ShiftScheduleEntry | null) => void;
  onOpenTodayFromPlan: (entry: ShiftScheduleEntry) => void;
  onOpenHistoryShift?: (shiftId: number | null) => void;
}

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

const DEFAULT_WORKING_DAYS: number[] = [1, 2, 3, 4, 5, 6, 7];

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

function shiftMonth(ym: string, delta: number): string {
  const { year, month } = parseMonth(ym);
  const dt = new Date(Date.UTC(year, month - 1 + delta, 1));
  return dt.getUTCFullYear() + '-' + String(dt.getUTCMonth() + 1).padStart(2, '0');
}

function formatMonthTitle(ym: string): string {
  const { year, month } = parseMonth(ym);
  const dt = new Date(Date.UTC(year, month - 1, 15));
  const raw = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(dt);
  return raw.charAt(0).toUpperCase() + raw.slice(1).replace(/\s*г\.?$/, '');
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


function stoWeekdayFromIso(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
  return js === 0 ? 7 : js; // 1=Пн … 7=Вс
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

function monthBounds(ym: string): { first: string; last: string } {
  const { year, month } = parseMonth(ym);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, '0');
  return {
    first: year + '-' + mm + '-01',
    last: year + '-' + mm + '-' + String(lastDay).padStart(2, '0'),
  };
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
  todayDate,
  initialSelectedDay,
  initialEntries,
  brigades,
  employees,
  history,
  hasActiveShift,
  workingDays: workingDaysProp,
  onMonthDayUrlChange,
  onTodayScheduleChange,
  onOpenTodayFromPlan,
  onOpenHistoryShift,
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

  // Редактор открытого дня
  const [dayMode, setDayMode] = useState<'none' | 'brigade' | 'manual' | 'dayoff'>('none');
  const [dayBrigadeId, setDayBrigadeId] = useState<number | null>(null);
  const [dayMemberIds, setDayMemberIds] = useState<number[]>([]);
  const [dayBrigadierId, setDayBrigadierId] = useState<number | null>(null);
  const [dayNote, setDayNote] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerKind, setComposerKind] = useState<'manual' | 'adjust'>('manual');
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
  const [patternStart, setPatternStart] = useState<string>(() =>
    defaultPatternStart(month, todayDate, bounds.first),
  );
  const [patternEnd, setPatternEnd] = useState<string>(bounds.last);
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [skipStoOffDays, setSkipStoOffDays] = useState(true);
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

  // Фактические закрытые смены по датам (для бейджа с часами и fallback-карточки)
  const factByDate = useMemo(() => {
    const map = new Map<string, { shift: ShiftRecord; totalHours: number; count: number }>();
    for (const s of history) {
      const prev = map.get(s.work_date);
      if (!prev) {
        map.set(s.work_date, { shift: s, totalHours: s.totalHours, count: 1 });
      } else {
        map.set(s.work_date, {
          shift: prev.shift,
          totalHours: Math.round((prev.totalHours + s.totalHours) * 10) / 10,
          count: prev.count + 1,
        });
      }
    }
    return map;
  }, [history]);

  const monthAssignedCount = useMemo(() => {
    let count = 0;
    const prefix = month + '-';
    for (const k of Object.keys(entriesMap)) {
      if (k.startsWith(prefix)) count += 1;
    }
    return count;
  }, [entriesMap, month]);

  function closeEditor() {
    setComposerOpen(false);
    setOpenDay(null);
    onMonthDayUrlChange(month, null);
  }

  useEffect(() => {
    if (!openDay) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (composerOpen) {
        setComposerOpen(false);
        return;
      }
      closeEditor();
    };
    const onDown = (e: MouseEvent) => {
      if (composerOpen) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-day-expanded="true"]')) return;
      if (target.closest('[data-cal-cell="true"]')) return;
      if (target.closest('[data-mobile-day-sheet="true"]')) return;
      if (target.closest('[data-day-composer="true"]')) return;
      closeEditor();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, [openDay, month, composerOpen]);

  function hydrateDayEditor(isoDate: string) {
    setComposerOpen(false);
    const entry = entriesMap[isoDate];
    if (!entry) {
      setDayMode('none');
      setDayBrigadeId(null);
      setDayMemberIds([]);
      setDayBrigadierId(null);
      setDayNote('');
      return;
    }
    if (entry.isDayOff) {
      setDayMode('dayoff');
      setDayBrigadeId(null);
      setDayMemberIds([]);
      setDayBrigadierId(null);
      setDayNote(entry.note ?? '');
      return;
    }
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

  const seededDayRef = useRef(false);
  useEffect(() => {
    if (seededDayRef.current || !initialSelectedDay) return;
    if (!initialSelectedDay.startsWith(initialMonth + '-')) return;
    seededDayRef.current = true;
    if (initialSelectedDay < todayDate) {
      const hasPlan = Boolean(entriesMap[initialSelectedDay]);
      const hasFact = factByDate.has(initialSelectedDay);
      if (!hasPlan && !hasFact) return;
      setOpenDay(initialSelectedDay);
      return;
    }
    hydrateDayEditor(initialSelectedDay);
    setOpenDay(initialSelectedDay);
  }, []);

    async function loadMonth(nextMonth: string) {
    setMonth(nextMonth);
    const nb = monthBounds(nextMonth);
    setPatternStart(defaultPatternStart(nextMonth, todayDate, nb.first));
    setPatternEnd(nb.last);
    setClearMonthConfirm(false);
    setPatternFeedback(null);
    setOpenDay(null);
    onMonthDayUrlChange(nextMonth, null);

    setLoadingMonth(true);
    try {
      const res = await fetchScheduleMonthAction(nextMonth);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setEntriesMap((prev) => {
        const next = { ...prev };
        for (const k of Object.keys(next)) {
          if (k.startsWith(nextMonth + '-')) delete next[k];
        }
        for (const e of res.entries) next[e.workDate] = e;
        return next;
      });
    } finally {
      setLoadingMonth(false);
    }
  }

  function handleCellClick(isoDate: string) {
    if (!isoDate.startsWith(month + '-')) {
      void loadMonth(isoDate.slice(0, 7));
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
      setComposerOpen(false);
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

  function openPatternBar() {
    setOpenDay(null);
    setPatternFeedback(null);
    setClearMonthConfirm(false);
    setPatternStart(defaultPatternStart(month, todayDate, bounds.first));
    setPatternEnd(bounds.last);
    setPatternBarOpen(true);
  }

  function applyBrigadeToDay(b: BrigadeRecord) {
    const validMembers = b.member_ids.filter((id) => activeEmpById.has(id));
    setDayMode('brigade');
    setDayBrigadeId(b.id);
    setDayMemberIds(validMembers);
    setDayBrigadierId(
      b.brigadier_id && validMembers.includes(b.brigadier_id) ? b.brigadier_id : null,
    );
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
    if (mode === 'manual' && dayMemberIds.length === 0) return;
    if (mode === 'brigade' && dayMemberIds.length === 0) return;
    const targetDay = openDay;
    const brigadeIdForSave =
      mode === 'brigade' ? dayBrigadeId : null;
    if (opts?.forceMode) {
      setDayMode(opts.forceMode);
      if (opts.forceMode === 'manual') setDayBrigadeId(null);
    }
    startTransition(async () => {
      const res = await saveScheduleDayAction({
        workDate: targetDay,
        isDayOff: mode === 'dayoff',
        brigadeId: brigadeIdForSave,
        brigadierId: mode === 'dayoff' ? null : dayBrigadierId,
        memberIds: mode === 'dayoff' ? [] : dayMemberIds,
        note: dayNote.trim() || null,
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
      closeEditor();
    });
  }

  function handleClearDay() {
    if (!openDay || pending) return;
    const targetDay = openDay;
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
      closeEditor();
    });
  }

  function handleClearMonth() {
    if (pending || monthAssignedCount === 0) return;
    startTransition(async () => {
      const res = await clearScheduleRangeAction(bounds.first, bounds.last);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setEntriesMap((prev) => {
        const next = { ...prev };
        for (const k of Object.keys(next)) {
          if (k.startsWith(month + '-')) delete next[k];
        }
        return next;
      });
      if (todayDate.startsWith(month + '-')) {
        onTodayScheduleChange(null);
      }
      setClearMonthConfirm(false);
      setPatternFeedback(null);
      toast.success(
        res.deletedCount > 0
          ? 'Очищено дней: ' + res.deletedCount
          : 'План на этот месяц уже пуст',
      );
    });
  }

  function handleApplyPattern() {
    if (pending) return;
    if (!primaryBrigadeId) {
      toast.error('Выберите основную бригаду');
      return;
    }
    setPatternFeedback(null);
    startTransition(async () => {
      const startClamped =
        month === todayDate.slice(0, 7) && patternStart < todayDate
          ? todayDate
          : patternStart;
      const res = await applySchedulePatternAction({
        pattern,
        startDate: startClamped,
        endDate: patternEnd,
        primaryBrigadeId: Number(primaryBrigadeId),
        secondaryBrigadeId:
          pattern === '5/2' || !secondaryBrigadeId ? null : Number(secondaryBrigadeId),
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
      setPatternFeedback(msg);
      toast.success(msg);
      setPatternBarOpen(false);
    });
  }

  const gridCells = useMemo(() => buildMonthGrid(month), [month]);
  const dayMemberSet = useMemo(() => new Set(dayMemberIds), [dayMemberIds]);


  function miniSaveButtonState(): { label: string; disabled: boolean } {
    if (pending) return { label: 'Сохраняем…', disabled: true };
    if (dayMode === 'none') {
      return { label: 'Выберите бригаду', disabled: true };
    }
    if (dayMode === 'dayoff') {
      return { label: 'Поставить «СТО не работает»', disabled: false };
    }
    if (dayMode === 'brigade') {
      const b = dayBrigadeId !== null ? brigadeById.get(dayBrigadeId) : null;
      const name = b?.name ?? 'бригаду';
      if (dayMemberIds.length === 0) {
        return { label: 'Назначить «' + name + '»', disabled: true };
      }
      return { label: 'Назначить «' + name + '»', disabled: false };
    }
    if (dayMemberIds.length === 0) {
      return { label: 'Отметьте хотя бы одного мастера', disabled: true };
    }
    return {
      label: 'Сохранить состав (' + dayMemberIds.length + ' чел.)',
      disabled: false,
    };
  }

  function composerSaveButtonState(): { label: string; disabled: boolean } {
    if (pending) return { label: 'Сохраняем…', disabled: true };
    if (dayMemberIds.length === 0) {
      return { label: 'Отметьте хотя бы одного мастера', disabled: true };
    }
    return {
      label: 'Сохранить состав (' + dayMemberIds.length + ' чел.)',
      disabled: false,
    };
  }

  function openComposer(kind: 'manual' | 'adjust') {
    if (kind === 'manual') {
      if (dayMode === 'none' || dayMode === 'dayoff') {
        setDayMemberIds([]);
        setDayBrigadierId(null);
      }
      setDayMode('manual');
      setDayBrigadeId(null);
    }
    setComposerKind(kind);
    setComposerOpen(true);
  }

  function closeComposer() {
    setComposerOpen(false);
  }

  function seedFromBrigade(b: BrigadeRecord) {
    const validMembers = b.member_ids.filter((id) => activeEmpById.has(id));
    setDayMode('manual');
    setDayBrigadeId(null);
    setDayMemberIds(validMembers);
    setDayBrigadierId(
      b.brigadier_id && validMembers.includes(b.brigadier_id) ? b.brigadier_id : null,
    );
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

  function renderEditorBody(isoDate: string, mode: 'overlay' | 'sheet') {
    const entry = entriesMap[isoDate] ?? null;
    const stoOffHint = isDefaultStoDayOff(isoDate);
    const canOpenToday =
      isoDate === todayDate &&
      !hasActiveShift &&
      dayMode !== 'dayoff' &&
      dayMode !== 'none' &&
      dayMemberIds.length > 0;
    const spacious = mode === 'overlay' || mode === 'sheet';
    const saveBtn = miniSaveButtonState();

    return (
      <div
        className={mode === 'sheet' ? styles.sheetEditorBody : styles.expandedEditorBody}
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className={styles.inlineEditorHead}>
          <div>
            <span className={styles.expandedEditorTitle}>
              {formatDayHeading(isoDate)}
            </span>
            {isoDate === todayDate && (
              <p className={styles.expandedEditorSub}>Сегодня</p>
            )}
          </div>
          <button
            type="button"
            className={styles.inlineCloseBtn}
            aria-label="Закрыть"
            onClick={closeEditor}
          >
            ×
          </button>
        </div>

        {stoOffHint && dayMode === 'none' && (
          <div className={styles.stoOffHint}>
            По настройкам СТО это выходной, но вы можете назначить смену
          </div>
        )}

        {brigades.length > 0 && (
          <div className={styles.dayEditorSection}>
            <div className={styles.dayEditorLabel}>Бригада на смену</div>
            <div
              className={
                spacious && brigades.length >= 2
                  ? styles.expandedBrigGrid
                  : styles.inlineBrigList
              }
            >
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
                  <div
                    key={b.id}
                    role="button"
                    tabIndex={0}
                    className={
                      isPicked ? styles.expandedBrigBtnOn : styles.expandedBrigBtn
                    }
                    style={
                      isPicked
                        ? { background: theme.bg, borderColor: theme.border }
                        : undefined
                    }
                    onClick={() => applyBrigadeToDay(b)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        applyBrigadeToDay(b);
                      }
                    }}
                  >
                    <div className={styles.inlineBrigTop}>
                      <span
                        className={styles.chipDot}
                        style={{ background: theme.dot }}
                        aria-hidden="true"
                      />
                      <span className={styles.expandedBrigName}>{b.name}</span>
                      {isPicked && (
                        <span className={styles.brigPickCheck} aria-hidden="true">
                          ✓
                        </span>
                      )}
                    </div>
                    <div className={styles.inlineBrigSub}>
                      <span>{pluralMasters(activeCount)}</span>
                      <span>·</span>
                      {bBrig ? (
                        <span className={styles.popBrigLeader}>
                          Бригадир: {bBrig.first_name}
                        </span>
                      ) : (
                        <span className={styles.popBrigWarn}>Нет бригадира</span>
                      )}
                    </div>
                    {isPicked && (
                      <button
                        type="button"
                        className={styles.brigCardAdjust}
                        onClick={(e) => {
                          e.stopPropagation();
                          openComposer('adjust');
                        }}
                      >
                        Подправить состав →
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {brigades.length > 0 && (
          <div className={styles.orDivider} role="separator">
            <span className={styles.orDividerLine} aria-hidden="true" />
            <span className={styles.orDividerText}>или</span>
            <span className={styles.orDividerLine} aria-hidden="true" />
          </div>
        )}

        <div className={styles.dayEditorSection}>
          <div className={styles.inlineQuickRow}>
            <button
              type="button"
              className={dayMode === 'manual' ? styles.inlineQuickOn : styles.inlineQuick}
              onClick={() => openComposer('manual')}
            >
              Собрать вручную →
            </button>
            {stoOffHint && dayMode === 'none' ? (
              <button
                type="button"
                className={styles.inlineQuick}
                onClick={closeEditor}
              >
                Оставить выходным
              </button>
            ) : (
              <button
                type="button"
                className={dayMode === 'dayoff' ? styles.inlineQuickOn : styles.inlineQuick}
                onClick={() => {
                  setDayMode('dayoff');
                  setDayBrigadeId(null);
                  setDayMemberIds([]);
                  setDayBrigadierId(null);
                }}
              >
                СТО не работает
              </button>
            )}
          </div>

          {dayMode === 'dayoff' && (
            <div className={styles.dayOffHint}>
              В этот день сервис закрыт, смена не планируется
            </div>
          )}
        </div>

        {dayMode !== 'none' && (
          <label className={styles.noteField}>
            <span className={styles.noteFieldLabel}>Заметка на день</span>
            <input
              type="text"
              className={styles.inlineNoteInput}
              maxLength={300}
              placeholder="подмена, отпуск, с 12:00..."
              value={dayNote}
              onChange={(e) => setDayNote(e.target.value)}
            />
          </label>
        )}

        <div className={styles.inlineFoot}>
          <button
            type="button"
            className={styles.inlineSaveBtn}
            disabled={saveBtn.disabled}
            onClick={() => handleSaveDay()}
          >
            {saveBtn.label}
          </button>

          {entry && (
            <button
              type="button"
              className={styles.inlineClearBtn}
              disabled={pending}
              onClick={handleClearDay}
            >
              Очистить день
            </button>
          )}
        </div>

        {canOpenToday && (
          <button
            type="button"
            className={styles.inlineOpenLink}
            onClick={() => {
              const previewEntry: ShiftScheduleEntry = {
                workDate: isoDate,
                brigadeId: dayMode === 'brigade' ? dayBrigadeId : null,
                brigadierId: dayBrigadierId,
                memberIds: dayMemberIds,
                isDayOff: false,
                note: dayNote.trim() || null,
                createdAt: entry?.createdAt ?? new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              };
              closeEditor();
              onOpenTodayFromPlan(previewEntry);
            }}
          >
            Открыть смену по плану →
          </button>
        )}
      </div>
    );
  }

  function renderComposerDrawer() {
    if (!composerOpen || !openDay) return null;
    const saveBtn = composerSaveButtonState();
    const brigadierEmp =
      dayBrigadierId !== null
        ? activeEmpById.get(dayBrigadierId) ?? allEmpById.get(dayBrigadierId) ?? null
        : null;
    const title =
      composerKind === 'adjust' ? 'Состав на смену' : 'Собрать состав вручную';

    return (
      <div className={styles.composerRoot} data-day-composer="true">
        <div
          className={styles.composerBackdrop}
          onClick={closeComposer}
          aria-hidden="true"
        />
        <aside
          className={styles.composerDrawer}
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <div className={styles.composerHead}>
            <div className={styles.composerHeadText}>
              <h3 className={styles.composerTitle}>{title}</h3>
              <p className={styles.composerDate}>{formatDayHeading(openDay)}</p>
            </div>
            <button
              type="button"
              className={styles.inlineCloseBtn}
              aria-label="Закрыть"
              onClick={closeComposer}
            >
              ×
            </button>
          </div>

          <div className={styles.composerMeta}>
            <span className={styles.composerCount}>
              Выбрано: {dayMemberIds.length} чел.
            </span>
            {brigadierEmp ? (
              <span className={styles.composerBrigOk}>
                Бригадир: {brigadierEmp.first_name}
              </span>
            ) : (
              <span className={styles.composerBrigWarn}>
                Выберите бригадира, чтобы утром можно было открыть смену в один клик
              </span>
            )}
          </div>

          {brigades.length > 0 && (
            <div className={styles.composerSeedRow}>
              <span className={styles.composerSeedLabel}>Взять за основу:</span>
              {brigades.map((b) => {
                const theme = brigadeThemeMap.get(b.id) ?? BRIGADE_THEMES[0];
                return (
                  <button
                    key={b.id}
                    type="button"
                    className={styles.composerSeedChip}
                    style={{ borderColor: theme.border, color: theme.text }}
                    onClick={() => seedFromBrigade(b)}
                  >
                    <span
                      className={styles.chipDot}
                      style={{ background: theme.dot }}
                      aria-hidden="true"
                    />
                    {b.name}
                  </button>
                );
              })}
              <button
                type="button"
                className={styles.composerSeedReset}
                onClick={clearComposerSelection}
              >
                Сбросить
              </button>
            </div>
          )}

          <div className={styles.composerList}>
            {activeEmployees.map((emp) => {
              const checked = dayMemberSet.has(emp.id);
              const isBrig = dayBrigadierId === emp.id;
              const empBrigades = brigadesByEmployeeId.get(emp.id) ?? [];
              const phoneLink = telHref(emp.phone);
              const tg = telegramHref(emp.telegram_username);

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
                  <button
                    type="button"
                    className={styles.composerCardMain}
                    onClick={() => toggleDayMember(emp.id)}
                    aria-pressed={checked}
                  >
                    <span
                      className={checked ? styles.checkBoxSmOn : styles.checkBoxSm}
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
                    <span className={styles.composerCardInfo}>
                      <span className={styles.composerCardName}>{empFullName(emp)}</span>
                      <span className={styles.composerCardRole}>{roleLabel(emp.role)}</span>
                      {empBrigades.length > 0 && (
                        <span className={styles.composerBrigChips}>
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
                      )}
                    </span>
                  </button>

                  <div className={styles.composerCardAside}>
                    {(phoneLink || tg) && (
                      <div className={styles.composerContacts}>
                        {phoneLink && (
                          <a
                            className={styles.composerContactBtn}
                            href={phoneLink}
                            onClick={(e) => e.stopPropagation()}
                            onMouseDown={(e) => e.stopPropagation()}
                          >
                            <span aria-hidden="true">📞</span>
                            <span>{emp.phone}</span>
                          </a>
                        )}
                        {tg && (
                          <a
                            className={styles.composerContactBtn}
                            href={tg.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            onMouseDown={(e) => e.stopPropagation()}
                          >
                            <span aria-hidden="true">✈</span>
                            <span>{tg.label}</span>
                          </a>
                        )}
                      </div>
                    )}

                    {checked && (
                      <button
                        type="button"
                        className={
                          isBrig ? styles.inlineBrigChipOn : styles.inlineBrigChip
                        }
                        aria-pressed={isBrig}
                        onClick={() => pickDayBrigadier(emp.id)}
                      >
                        {isBrig ? 'Бригадир' : 'Сделать бригадиром'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className={styles.composerFoot}>
            <input
              type="text"
              className={styles.inlineNoteInput}
              maxLength={300}
              placeholder="Заметка на день (подмена, отпуск, с 12:00...)"
              value={dayNote}
              onChange={(e) => setDayNote(e.target.value)}
            />
            <div className={styles.composerFootBtns}>
              <button
                type="button"
                className={styles.inlineSaveBtn}
                disabled={saveBtn.disabled}
                onClick={() => {
                  const forceMode: 'brigade' | 'manual' =
                    composerKind === 'adjust' && dayBrigadeId !== null
                      ? 'brigade'
                      : 'manual';
                  handleSaveDay({ forceMode });
                }}
              >
                {saveBtn.label}
              </button>
              <button
                type="button"
                className={styles.inlineClearBtn}
                disabled={pending}
                onClick={closeComposer}
              >
                Отмена
              </button>
            </div>
          </div>
        </aside>
      </div>
    );
  }


  function renderPastDayView(isoDate: string, mode: 'overlay' | 'sheet') {
    const entry = entriesMap[isoDate] ?? null;
    const fact = factByDate.get(isoDate) ?? null;
    const shift = fact?.shift ?? null;
    const shiftsForDay = history.filter((s) => s.work_date === isoDate);

    const planBrig =
      entry && entry.brigadeId !== null ? brigadeById.get(entry.brigadeId) ?? null : null;
    const factBrig =
      shift && shift.brigade_id !== null ? brigadeById.get(shift.brigade_id) ?? null : null;
    const brig = factBrig ?? planBrig;
    const brigTheme = brig ? brigadeThemeMap.get(brig.id) ?? BRIGADE_THEMES[0] : null;

    const memberIds = shift
      ? shift.members.map((m) => m.employee_id)
      : entry?.memberIds ?? [];
    const members = memberIds
      .map((id) => allEmpById.get(id))
      .filter((e): e is EmployeeRecord => Boolean(e));

    const brigadierId = shift
      ? shift.brigadier_id
      : entry?.brigadierId ?? null;
    const brigadierEmp =
      brigadierId !== null ? allEmpById.get(brigadierId) ?? null : null;

    const note = shift?.note || entry?.note || null;
    const badgeLabel = shift ? 'Закрытая смена' : 'Прошедший день';

    return (
      <div
        className={mode === 'sheet' ? styles.sheetEditorBody : styles.expandedEditorBody}
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className={styles.inlineEditorHead}>
          <div>
            <span className={styles.expandedEditorTitle}>
              {formatDayHeading(isoDate)}
            </span>
            <span className={styles.pastDayBadge}>{badgeLabel}</span>
          </div>
          <button
            type="button"
            className={styles.inlineCloseBtn}
            aria-label="Закрыть"
            onClick={closeEditor}
          >
            ×
          </button>
        </div>

        {shift ? (
          <div className={styles.pastDayBlock}>
            {brig && brigTheme ? (
              <span
                className={styles.calBrigBadge}
                style={{
                  background: brigTheme.bg,
                  borderColor: brigTheme.border,
                  color: brigTheme.text,
                }}
              >
                <span
                  className={styles.calBrigDot}
                  style={{ background: brigTheme.dot }}
                  aria-hidden="true"
                />
                <span className={styles.calBrigName}>{brig.name}</span>
              </span>
            ) : (
              <span className={styles.calNeutralBadge}>Смена без бригады</span>
            )}

            <div className={styles.pastDayHours}>
              {formatHours(fact?.totalHours ?? shift.totalHours)}
              {shiftsForDay.length > 1 ? ' · ' + shiftsForDay.length + ' смен' : ''}
            </div>

            {brigadierEmp && (
              <p className={styles.pastDayMeta}>
                Бригадир: {empFullName(brigadierEmp)}
              </p>
            )}

            {members.length > 0 && (
              <div className={styles.pastDayMembers}>
                {members.map((emp) => (
                  <div key={emp.id} className={styles.pastDayMemberRow}>
                    <EmployeeAvatar
                      firstName={emp.first_name}
                      lastName={emp.last_name}
                      avatarUrl={emp.avatar_url}
                      tone={roleTone(emp.role)}
                      size="xs"
                    />
                    <span className={styles.pastDayMemberName}>{empFullName(emp)}</span>
                    {brigadierId === emp.id && (
                      <span className={styles.inlineBrigChipOn}>Бригадир</span>
                    )}
                  </div>
                ))}
              </div>
            )}

            {note && <p className={styles.pastDayNote}>{note}</p>}

            {onOpenHistoryShift && (
              <button
                type="button"
                className={styles.inlineOpenLink}
                onClick={() => {
                  const id = shift.id;
                  closeEditor();
                  onOpenHistoryShift(id);
                }}
              >
                Открыть в истории →
              </button>
            )}
          </div>
        ) : entry ? (
          <div className={styles.pastDayBlock}>
            <p className={styles.pastDayPlanHint}>
              По плану (смена не открывалась)
            </p>
            {entry.isDayOff ? (
              <span className={styles.calDayOffTag}>СТО закрыто</span>
            ) : (
              <>
                {brig && brigTheme ? (
                  <span
                    className={styles.calBrigBadge}
                    style={{
                      background: brigTheme.bg,
                      borderColor: brigTheme.border,
                      color: brigTheme.text,
                    }}
                  >
                    <span
                      className={styles.calBrigDot}
                      style={{ background: brigTheme.dot }}
                      aria-hidden="true"
                    />
                    <span className={styles.calBrigName}>{brig.name}</span>
                  </span>
                ) : (
                  <span className={styles.calNeutralBadge}>Свободный состав</span>
                )}

                {brigadierEmp && (
                  <p className={styles.pastDayMeta}>
                    Бригадир: {empFullName(brigadierEmp)}
                  </p>
                )}

                {members.length > 0 && (
                  <div className={styles.pastDayMembers}>
                    {members.map((emp) => (
                      <div key={emp.id} className={styles.pastDayMemberRow}>
                        <EmployeeAvatar
                          firstName={emp.first_name}
                          lastName={emp.last_name}
                          avatarUrl={emp.avatar_url}
                          tone={roleTone(emp.role)}
                          size="xs"
                        />
                        <span className={styles.pastDayMemberName}>
                          {empFullName(emp)}
                        </span>
                        {brigadierId === emp.id && (
                          <span className={styles.inlineBrigChipOn}>Бригадир</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
            {note && <p className={styles.pastDayNote}>{note}</p>}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <section className={styles.scheduleSection} aria-label="Календарь графика смен">
      {/* Единая шапка календаря */}
      <div className={styles.calToolbar}>
        <div className={styles.calToolbarLeft}>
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

        <div className={styles.calNav}>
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

        <div className={styles.calToolbarRight}>
          {monthAssignedCount > 0 && (
            clearMonthConfirm ? (
              <div className={styles.clearMonthConfirm}>
                <span className={styles.clearMonthConfirmText}>
                  Очистить план на {formatMonthTitle(month)} ({monthAssignedCount} дн.)?
                </span>
                <button
                  type="button"
                  className={styles.dangerBtnSm}
                  disabled={pending}
                  onClick={handleClearMonth}
                >
                  {pending ? 'Очищаем…' : 'Да, очистить'}
                </button>
                <button
                  type="button"
                  className={styles.calmBtn}
                  disabled={pending}
                  onClick={() => setClearMonthConfirm(false)}
                >
                  Отмена
                </button>
              </div>
            ) : (
              <button
                type="button"
                className={styles.calClearMonthBtn}
                disabled={pending}
                onClick={() => {
                  setPatternBarOpen(false);
                  setClearMonthConfirm(true);
                }}
              >
                Очистить месяц
              </button>
            )
          )}
          {monthAssignedCount > 0 && (
            <button
              type="button"
              className={
                patternBarOpen ? styles.calFillMonthBtnActive : styles.calFillMonthBtn
              }
              onClick={() => {
                setClearMonthConfirm(false);
                if (patternBarOpen) setPatternBarOpen(false);
                else openPatternBar();
              }}
            >
              Заполнить месяц
            </button>
          )}
        </div>
      </div>

      {/* Подсказка для пустого месяца */}
      {monthAssignedCount === 0 && !patternBarOpen && (
        <div className={styles.emptyMonthBar}>
          <span className={styles.emptyMonthText}>
            График на этот месяц пока пуст: нажмите на любой день, чтобы назначить бригаду, или заполните месяц автоматически
          </span>
          <button
            type="button"
            className={styles.ghostBtnAccent}
            onClick={openPatternBar}
          >
            Заполнить месяц
          </button>
        </div>
      )}

      {/* Компактная горизонтальная панель автозаполнения (без модалок) */}
      {patternBarOpen && (
        <div className={styles.patternBar} role="region" aria-label="Автозаполнение графика">
          <div className={styles.patternBarGrid}>
            <div className={styles.patternField}>
              <span className={styles.fieldLabel}>Схема</span>
              <div className={styles.patternChips}>
                {(
                  [
                    { id: '5/2' as const, label: 'Все рабочие дни СТО' },
                    { id: '2/2' as const, label: '2/2' },
                    { id: '3/3' as const, label: '3/3' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={pattern === p.id ? styles.chipBtnOn : styles.chipBtn}
                    onClick={() => setPattern(p.id)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <label className={styles.patternField}>
              <span className={styles.fieldLabel}>Бригада 1</span>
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

            {pattern !== '5/2' && (
              <label className={styles.patternField}>
                <span className={styles.fieldLabel}>Бригада 2 / СТО не работает</span>
                <select
                  className={styles.selectInput}
                  value={secondaryBrigadeId}
                  onChange={(e) =>
                    setSecondaryBrigadeId(e.target.value ? Number(e.target.value) : '')
                  }
                >
                  <option value="">СТО не работает</option>
                  {brigades.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({pluralMasters(b.member_ids.length)})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className={styles.patternField}>
              <span className={styles.fieldLabel}>С</span>
              <input
                type="date"
                className={styles.dateInput}
                value={patternStart}
                min={month === todayDate.slice(0, 7) ? todayDate : bounds.first}
                max={bounds.last}
                onChange={(e) => {
                  const next = e.target.value;
                  const minDate = month === todayDate.slice(0, 7) ? todayDate : bounds.first;
                  setPatternStart(next < minDate ? minDate : next);
                }}
              />
            </label>

            <label className={styles.patternField}>
              <span className={styles.fieldLabel}>По</span>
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

          <div className={styles.patternBarFoot}>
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

            <div className={styles.patternBarBtns}>
              {patternFeedback && (
                <span className={styles.patternFeedbackInline}>{patternFeedback}</span>
              )}
              {monthAssignedCount > 0 && (
                <button
                  type="button"
                  className={styles.ghostBtnSm}
                  disabled={pending}
                  onClick={() => {
                    setPatternBarOpen(false);
                    setClearMonthConfirm(true);
                  }}
                >
                  Очистить месяц
                </button>
              )}
              <button
                type="button"
                className={styles.calmBtn}
                disabled={pending}
                onClick={() => setPatternBarOpen(false)}
              >
                Отмена
              </button>
              <button
                type="button"
                className={styles.primaryBtn}
                disabled={pending || !primaryBrigadeId}
                onClick={handleApplyPattern}
              >
                {pending ? 'Применяем…' : 'Применить'}
              </button>
            </div>
          </div>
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

            // Факт из history важнее плана: показываем, что реально отработали
            const useFact = fact !== null;
            const displayBrigadeId = useFact
              ? fact.shift.brigade_id
              : entry
                ? entry.brigadeId
                : null;
            const displayBrigadierId = useFact
              ? fact.shift.brigadier_id
              : entry
                ? entry.brigadierId
                : null;
            const displayMemberIds = useFact
              ? fact.shift.members.map((m) => m.employee_id)
              : entry
                ? entry.memberIds
                : [];
            const displayNote = useFact
              ? fact.shift.note
              : entry
                ? entry.note
                : null;
            const isDayOff = !useFact && Boolean(entry?.isDayOff);
            const isStoDefaultOff =
              cell.inCurrentMonth &&
              !entry &&
              !factByDate.has(cell.isoDate) &&
              !workingDaysSet.has(stoWeekdayFromIso(cell.isoDate));

            const brig =
              displayBrigadeId !== null
                ? brigadeById.get(displayBrigadeId) ?? null
                : null;
            const brigTheme = brig
              ? brigadeThemeMap.get(brig.id) ?? BRIGADE_THEMES[0]
              : null;
            const brigadierEmp =
              displayBrigadierId !== null
                ? allEmpById.get(displayBrigadierId) ?? null
                : null;
            const displayMembers = displayMemberIds
              .map((id) => allEmpById.get(id))
              .filter((e): e is EmployeeRecord => Boolean(e));

            const hasShiftData = !isDayOff && (brig !== null || displayMembers.length > 0);
            const missingBrigadier = hasShiftData && !brigadierEmp;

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

            const collapsedContent = !cell.inCurrentMonth ? (
              <div className={styles.calCellTop}>
                <span className={styles.calDayNum}>{cell.dayNum}</span>
              </div>
            ) : (
              <>
                <div className={styles.calCellTop}>
                  <span
                    className={isToday ? styles.calDayNumToday : styles.calDayNum}
                  >
                    {cell.dayNum}
                  </span>
                  {factHoursLabel ? (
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
                    <span className={styles.calStoOffCorner}>Выходной</span>
                  ) : null}
                </div>

                <div
                  className={
                    canAssignPlaceholder
                      ? styles.calCellBodyCenter
                      : styles.calCellBody
                  }
                >
                  {isDayOff ? (
                    <span className={styles.calDayOffTag}>СТО закрыто</span>
                  ) : isStoDefaultOff ? null : hasShiftData ? (
                    <>
                      <div className={styles.calCellMid}>
                        {brig ? (
                          <span className={styles.calBrigName}>{brig.name}</span>
                        ) : (
                          <span className={styles.calNeutralBadge}>
                            {useFact ? 'Смена по факту' : 'Свободный состав'}
                          </span>
                        )}
                        {brigadierEmp ? (
                          <span className={styles.calBrigadierLine}>
                            Бриг. {brigadierEmp.first_name}
                          </span>
                        ) : missingBrigadier ? (
                          <span className={styles.calNoBrigText}>Нет бригадира</span>
                        ) : null}
                      </div>

                      <div className={styles.calCellFoot}>
                        {displayMembers.length > 0 && (
                          <div className={styles.calAvatarsRow}>
                            <div className={styles.calAvatarStack}>
                              {displayMembers.slice(0, 4).map((m) => (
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
                              {displayMembers.length > 4 && (
                                <span className={styles.calAvatarMore}>
                                  +{displayMembers.length - 4}
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                        {displayNote && (
                          <span className={styles.calNoteLine} title={displayNote}>
                            {displayNote}
                          </span>
                        )}
                      </div>
                    </>
                  ) : canAssignPlaceholder ? (
                    <span className={styles.calAssignHint}>+ Назначить</span>
                  ) : null}
                </div>
              </>
            );

            const colIndex = idx % 7;
            const rowIndex = Math.floor(idx / 7);
            const totalRows = Math.ceil(gridCells.length / 7);
            const expandFromRight = colIndex === 6;
            const expandFromBottom = rowIndex >= Math.max(0, totalRows - 2);

            const expandOrigin = [
              expandFromBottom ? 'bottom' : 'top',
              expandFromRight ? 'right' : 'left',
            ].join(' ');

            const expandClass = [
              styles.calCellExpanded,
              expandFromRight ? styles.calCellExpandedRight : styles.calCellExpandedLeft,
              expandFromBottom ? styles.calCellExpandedBottom : styles.calCellExpandedTop,
            ].join(' ');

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

                {/* Десктоп: абсолютная карточка поверх соседних ячеек, сетка не растёт */}
                {isOpen && !composerOpen && (
                  <div
                    data-day-expanded="true"
                    className={expandClass}
                    style={{ transformOrigin: expandOrigin }}
                    role="dialog"
                    aria-label={formatDayHeading(cell.isoDate)}
                  >
                    {isPastDay
                      ? renderPastDayView(cell.isoDate, 'overlay')
                      : renderEditorBody(cell.isoDate, 'overlay')}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Мобильный Bottom Sheet редактора дня (<= 768px) */}
      {openDay && !composerOpen && (
        <div className={styles.mobileDaySheetWrap} data-mobile-day-sheet="true">
          <div
            className={styles.mobileDayBackdrop}
            onClick={closeEditor}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={formatDayHeading(openDay)}
            className={styles.mobileDaySheet}
          >
            <div className={styles.mobileDayHandle} aria-hidden="true" />
            {openDay < todayDate
              ? renderPastDayView(openDay, 'sheet')
              : renderEditorBody(openDay, 'sheet')}
          </div>
        </div>
      )}
      {renderComposerDrawer()}

    </section>
  );
}
