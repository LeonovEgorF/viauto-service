'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { EmployeeRecord } from '@/lib/employees-store';
import {
  ABSENCE_NOTE_MAX,
  ABSENCE_TYPES,
  ABSENCE_TYPE_LABELS,
  absenceLengthDays,
  addDaysIso,
  bucketAbsencesForTab,
  defaultEndDateForType,
  formatAbsenceRowPeriod,
  formatShortDay,
  isAbsenceActiveOnDate,
  isValidIsoDate,
  longOpenSickLeaveReminder,
  validateAbsenceInput,
  type AbsenceListFilter,
  type AbsenceType,
  type StaffAbsence,
} from '@/lib/absences';
import {
  closeSickLeaveAction,
  createAbsenceAction,
  deleteAbsenceAction,
  updateAbsenceAction,
} from './absence-actions';
import { useToast } from '@/components/ToastProvider';
import { EmployeeAvatar } from './EmployeeAvatar';
import { ROLE_LABELS, roleTone } from './brigady-helpers';
import { EditIcon } from './brigady-icons';
import styles from './absences-tab.module.css';

interface AbsencesTabProps {
  absences: StaffAbsence[];
  onAbsencesChange: (next: StaffAbsence[]) => void;
  employees: EmployeeRecord[];
  todayDate: string;
}

const FILTERS: Array<{ id: AbsenceListFilter; label: string }> = [
  { id: 'current', label: 'Сейчас' },
  { id: 'upcoming', label: 'В планах' },
  { id: 'archive', label: 'Архив' },
];

const EMPTY_STATE: Record<AbsenceListFilter, { title: string; hint: string }> = {
  current: {
    title: 'Сейчас все мастера в строю',
    hint: 'Выберите мастера в форме справа или нажмите на карточку ниже, чтобы оформить отсутствие.',
  },
  upcoming: {
    title: 'Запланированных отсутствий пока нет',
    hint: 'Можно заранее внести отпуск или отгул, чтобы они учлись в графике смен.',
  },
  archive: {
    title: 'Архив отсутствий пуст',
    hint: 'Завершённые отпуска, отгулы и закрытые больничные появятся здесь.',
  },
};

const MONTHS_NOMINATIVE = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

function fullName(emp: EmployeeRecord | undefined): string {
  if (!emp) return 'Сотрудник удалён';
  return [emp.first_name, emp.last_name].filter(Boolean).join(' ');
}

function parseYearMonth(iso: string): { year: number; month: number } {
  if (isValidIsoDate(iso)) {
    const [y, m] = iso.split('-').map(Number);
    return { year: y, month: m - 1 };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

function toIso(year: number, month: number, day: number): string {
  const dt = new Date(Date.UTC(year, month, day));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return y + '-' + m + '-' + d;
}

interface CalendarCell {
  iso: string;
  day: number;
  outside: boolean;
}

function buildCalendarCells(year: number, month: number): CalendarCell[] {
  const firstDow = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7; // 0 = Пн
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const totalSlots = Math.ceil((firstDow + daysInMonth) / 7) * 7;
  const cells: CalendarCell[] = [];
  for (let i = 0; i < totalSlots; i++) {
    const offsetDay = i - firstDow + 1;
    const dt = new Date(Date.UTC(year, month, offsetDay));
    cells.push({
      iso: toIso(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate()),
      day: dt.getUTCDate(),
      outside: dt.getUTCMonth() !== month,
    });
  }
  return cells;
}


function formatDisplayDate(iso: string): string {
  if (!isValidIsoDate(iso)) return '';
  const [y, m, d] = iso.split('-');
  return d + '.' + m + '.' + y;
}

/** Мягкая маска: цифры сами складываются в ДД.ММ.ГГГГ. */
function maskDateInput(raw: string, prev: string): string {
  let digits = raw.replace(/\D/g, '').slice(0, 8);
  const deleting = raw.length < prev.length;
  if (
    deleting &&
    prev.endsWith('.') &&
    !raw.endsWith('.') &&
    raw.replace(/\D/g, '') === prev.replace(/\D/g, '')
  ) {
    digits = digits.slice(0, -1);
  }
  if (digits.length === 0) return '';
  if (digits.length <= 2) {
    if (!deleting && raw.endsWith('.') && digits.length >= 1) return digits + '.';
    return digits;
  }
  if (digits.length <= 4) {
    const base = digits.slice(0, 2) + '.' + digits.slice(2);
    if (!deleting && raw.endsWith('.') && digits.length === 4) return base + '.';
    return base;
  }
  return digits.slice(0, 2) + '.' + digits.slice(2, 4) + '.' + digits.slice(4);
}

/**
 * Разбор ручного ввода. Полная дата (8 цифр или Д.М.ГГГГ) принимается сразу.
 * Короткая «28.12» / «2812» -> текущий год, только если allowShort (на blur),
 * иначе набор «28122026» успел бы примениться на промежуточных 4 цифрах.
 */
function parseManualDate(text: string, fallbackYear: string, allowShort: boolean): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const full = trimmed.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (full) {
    const iso = full[3] + '-' + full[2].padStart(2, '0') + '-' + full[1].padStart(2, '0');
    return isValidIsoDate(iso) ? iso : null;
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 8 && /^\d+$/.test(trimmed)) {
    const iso = digits.slice(4, 8) + '-' + digits.slice(2, 4) + '-' + digits.slice(0, 2);
    return isValidIsoDate(iso) ? iso : null;
  }
  if (!allowShort) return null;
  const short = trimmed.match(/^(\d{1,2})\.(\d{1,2})\.?$/);
  if (short) {
    const iso = fallbackYear + '-' + short[2].padStart(2, '0') + '-' + short[1].padStart(2, '0');
    return isValidIsoDate(iso) ? iso : null;
  }
  if (digits.length === 4 && /^\d{4}$/.test(trimmed)) {
    const iso = fallbackYear + '-' + digits.slice(2, 4) + '-' + digits.slice(0, 2);
    return isValidIsoDate(iso) ? iso : null;
  }
  return null;
}

function shiftMonth(ym: { year: number; month: number }, delta: number): { year: number; month: number } {
  const dt = new Date(Date.UTC(ym.year, ym.month + delta, 1));
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() };
}

function formatSummary(
  type: AbsenceType,
  startDate: string,
  endDate: string | null,
  openEnded: boolean,
): string {
  if (!isValidIsoDate(startDate)) return 'Выберите дату начала';
  if (type === 'sick_leave' && (openEnded || !endDate)) {
    return 'С ' + formatShortDay(startDate) + ' · открытый больничный';
  }
  const end = endDate && isValidIsoDate(endDate) && endDate >= startDate ? endDate : startDate;
  const days = absenceLengthDays({ start_date: startDate, end_date: end });
  if (end === startDate) {
    return formatShortDay(startDate) + ' · ' + days + ' дн.';
  }
  return formatShortDay(startDate) + ' – ' + formatShortDay(end) + ' · ' + days + ' дн.';
}

function TrashIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="18" rx="3" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  );
}

function ChevronLeftIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

function ChevronRightIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 18l6-6-6-6" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

function TypeIcon({ type }: { type: AbsenceType }) {
  if (type === 'sick_leave') {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="4" />
        <path d="M12 8v8M8 12h8" />
      </svg>
    );
  }
  if (type === 'vacation') {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
      </svg>
    );
  }
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function EmptyIcon({ filter }: { filter: AbsenceListFilter }) {
  if (filter === 'current') {
    return (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
    );
  }
  if (filter === 'upcoming') {
    return (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="18" height="18" rx="3" />
        <path d="M16 2v4M8 2v4M3 10h18" />
        <path d="M9 16h6" />
      </svg>
    );
  }
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="4" width="20" height="5" rx="1.5" />
      <path d="M4 9v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9" />
      <path d="M10 13h4" />
    </svg>
  );
}

export function AbsencesTab({ absences, onAbsencesChange, employees, todayDate }: AbsencesTabProps) {
  const [staffId, setStaffId] = useState<number | ''>('');
  const [type, setType] = useState<AbsenceType>('sick_leave');
  const [startDate, setStartDate] = useState(todayDate);
  const [endDate, setEndDate] = useState<string | null>(null);
  const [openEnded, setOpenEnded] = useState(true);
  const [calMonth, setCalMonth] = useState(() => parseYearMonth(todayDate));
  const [pickingEnd, setPickingEnd] = useState(false);
  const [note, setNote] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<AbsenceListFilter>('current');
  const [closingId, setClosingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [startText, setStartText] = useState(() => formatDisplayDate(todayDate));
  const [endText, setEndText] = useState('');
  const [startBad, setStartBad] = useState(false);
  const [endBad, setEndBad] = useState(false);

  const formRef = useRef<HTMLElement | null>(null);
  const toast = useToast();

  const employeesById = useMemo(() => {
    const map = new Map<number, EmployeeRecord>();
    for (const e of employees) map.set(e.id, e);
    return map;
  }, [employees]);

  const activeEmployees = useMemo(
    () => employees.filter((e) => !e.is_disabled),
    [employees],
  );

  const selectableStaff = useMemo(() => {
    const list = [...activeEmployees];
    if (staffId !== '' && !list.some((e) => e.id === staffId)) {
      const current = employeesById.get(staffId);
      if (current) list.push(current);
    }
    return list;
  }, [activeEmployees, employeesById, staffId]);

  const currentlyAbsentIds = useMemo(() => {
    const set = new Set<number>();
    for (const a of absences) {
      if (isAbsenceActiveOnDate(a, todayDate)) set.add(a.staff_id);
    }
    return set;
  }, [absences, todayDate]);

  const inDutyStaff = useMemo(
    () => activeEmployees.filter((e) => !currentlyAbsentIds.has(e.id)),
    [activeEmployees, currentlyAbsentIds],
  );

  const buckets = useMemo(() => bucketAbsencesForTab(absences, todayDate), [absences, todayDate]);
  const rows = buckets[filter];

  const calendarCells = useMemo(
    () => buildCalendarCells(calMonth.year, calMonth.month),
    [calMonth.year, calMonth.month],
  );

  const isOpenMode = type === 'sick_leave' && openEnded;
  const effectiveEnd = isOpenMode ? null : endDate && endDate >= startDate ? endDate : startDate;

  function resetForm() {
    setStaffId('');
    setType('sick_leave');
    setStartDate(todayDate);
    setEndDate(null);
    setOpenEnded(true);
    setCalMonth(parseYearMonth(todayDate));
    setPickingEnd(false);
    setNote('');
    setEditingId(null);
    setError(null);
  }

  function changeType(next: AbsenceType) {
    if (next === type) return;
    setType(next);
    setError(null);
    setPickingEnd(false);
    if (next === 'sick_leave') {
      setOpenEnded(true);
      setEndDate(null);
    } else {
      setOpenEnded(false);
      setEndDate(defaultEndDateForType(next, startDate, endDate));
    }
  }

  function toggleOpenEnded() {
    const next = !openEnded;
    setOpenEnded(next);
    setPickingEnd(false);
    setError(null);
    if (next) {
      setEndDate(null);
    } else {
      setEndDate(endDate && endDate >= startDate ? endDate : addDaysIso(startDate, 2));
    }
  }

  function handleDayClick(iso: string, outside: boolean) {
    setError(null);
    if (outside) {
      setCalMonth(parseYearMonth(iso));
    }
    if (isOpenMode) {
      setStartDate(iso);
      setEndDate(null);
      setPickingEnd(false);
      return;
    }
    if (!pickingEnd) {
      setStartDate(iso);
      setEndDate(iso);
      setPickingEnd(true);
    } else if (iso < startDate) {
      setStartDate(iso);
      setEndDate(iso);
      setPickingEnd(true);
    } else {
      setEndDate(iso);
      setPickingEnd(false);
    }
  }

  function applyPreset(nextStart: string, nextEnd: string | null, nextOpen: boolean) {
    setStartDate(nextStart);
    setEndDate(nextEnd);
    setOpenEnded(nextOpen);
    setPickingEnd(false);
    setCalMonth(parseYearMonth(nextStart));
    setError(null);
  }

  function selectFromDuty(id: number) {
    setStaffId(id);
    setError(null);
    if (typeof window !== 'undefined' && window.innerWidth <= 1024) {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function startEdit(a: StaffAbsence) {
    setEditingId(a.id);
    setStaffId(a.staff_id);
    setType(a.type);
    setStartDate(a.start_date);
    setEndDate(a.end_date);
    setOpenEnded(a.type === 'sick_leave' && a.end_date === null);
    setCalMonth(parseYearMonth(a.start_date));
    setPickingEnd(false);
    setNote(a.note ?? '');
    setError(null);
    setRowError(null);
    setConfirmDeleteId(null);
    if (typeof window !== 'undefined' && window.innerWidth <= 1024) {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  async function submit() {
    if (saving) return;
    setError(null);
    if (staffId === '') {
      setError('Выберите мастера.');
      return;
    }
    if (!isValidIsoDate(startDate)) {
      setError('Укажите дату начала.');
      return;
    }
    const isOpen = type === 'sick_leave' && openEnded;
    if (type === 'vacation' && !endDate) {
      setError('Для отпуска укажите дату окончания.');
      return;
    }
    if (type === 'sick_leave' && !openEnded && !endDate) {
      setError('Укажите дату окончания больничного или включите «Открытый больничный».');
      return;
    }
    const input = {
      staffId,
      type,
      startDate,
      endDate: isOpen ? null : endDate,
      openEnded: isOpen,
      note,
    };
    const local = validateAbsenceInput(input, absences, editingId);
    if (!local.ok) {
      setError(local.error);
      return;
    }
    setSaving(true);
    try {
      const wasEditing = Boolean(editingId);
      const res = editingId
        ? await updateAbsenceAction(editingId, input)
        : await createAbsenceAction(input);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onAbsencesChange(res.absences);
      const saved = local.value;
      const nextBuckets = bucketAbsencesForTab(res.absences, todayDate);
      const target: AbsenceListFilter = nextBuckets.current.some(
        (a) => a.staff_id === saved.staffId && a.start_date === saved.startDate,
      )
        ? 'current'
        : nextBuckets.upcoming.some(
              (a) => a.staff_id === saved.staffId && a.start_date === saved.startDate,
            )
          ? 'upcoming'
          : 'archive';
      setFilter(target);
      toast.success(wasEditing ? 'Изменения сохранены' : 'Отсутствие добавлено');
      resetForm();
    } catch {
      setError('Не удалось сохранить отсутствие. Попробуйте ещё раз.');
    } finally {
      setSaving(false);
    }
  }

  async function closeSick(id: string) {
    if (closingId) return;
    setClosingId(id);
    setRowError(null);
    try {
      const res = await closeSickLeaveAction(id);
      if (!res.ok) {
        setRowError(res.error);
        return;
      }
      onAbsencesChange(res.absences);
      toast.success('Больничный закрыт');
      if (editingId === id) resetForm();
    } catch {
      setRowError('Не удалось закрыть больничный. Попробуйте ещё раз.');
    } finally {
      setClosingId(null);
    }
  }

  async function remove(id: string) {
    if (deletingId) return;
    setDeletingId(id);
    setRowError(null);
    try {
      const res = await deleteAbsenceAction(id);
      if (!res.ok) {
        setRowError(res.error);
        return;
      }
      onAbsencesChange(res.absences);
      setConfirmDeleteId(null);
      toast.success('Запись удалена');
      if (editingId === id) resetForm();
    } catch {
      setRowError('Не удалось удалить отсутствие. Попробуйте ещё раз.');
    } finally {
      setDeletingId(null);
    }
  }


  useEffect(() => {
    setStartText(formatDisplayDate(startDate));
    setStartBad(false);
  }, [startDate]);

  useEffect(() => {
    if (isOpenMode) {
      setEndText('');
      setEndBad(false);
      return;
    }
    const shown = endDate && isValidIsoDate(endDate) ? endDate : startDate;
    setEndText(formatDisplayDate(shown));
    setEndBad(false);
  }, [endDate, isOpenMode, startDate]);

  function applyManualStart(iso: string) {
    setStartDate(iso);
    setCalMonth(parseYearMonth(iso));
    setPickingEnd(false);
    setError(null);
    if (!isOpenMode && (!endDate || endDate < iso)) {
      setEndDate(iso);
    }
  }

  function applyManualEnd(iso: string) {
    setEndDate(iso);
    setCalMonth(parseYearMonth(iso));
    setPickingEnd(false);
    setError(null);
  }

  function onStartTextChange(raw: string) {
    const masked = maskDateInput(raw, startText);
    setStartText(masked);
    setStartBad(false);
    const iso = parseManualDate(masked, todayDate.slice(0, 4), false);
    if (iso) applyManualStart(iso);
  }

  function onEndTextChange(raw: string) {
    if (isOpenMode) return;
    const masked = maskDateInput(raw, endText);
    setEndText(masked);
    const iso = parseManualDate(masked, todayDate.slice(0, 4), false);
    if (!iso) {
      setEndBad(false);
      return;
    }
    if (iso < startDate) {
      setEndBad(true);
      return;
    }
    setEndBad(false);
    applyManualEnd(iso);
  }

  function onStartBlur() {
    const iso = parseManualDate(startText, todayDate.slice(0, 4), true);
    if (iso) {
      applyManualStart(iso);
      setStartText(formatDisplayDate(iso));
      setStartBad(false);
      return;
    }
    setStartText(formatDisplayDate(startDate));
    setStartBad(false);
  }

  function onEndBlur() {
    if (isOpenMode) return;
    const iso = parseManualDate(endText, todayDate.slice(0, 4), true);
    const fallback = endDate && isValidIsoDate(endDate) ? endDate : startDate;
    if (iso && iso >= startDate) {
      applyManualEnd(iso);
      setEndText(formatDisplayDate(iso));
      setEndBad(false);
      return;
    }
    setEndText(formatDisplayDate(fallback));
    setEndBad(false);
  }

  const baseStart = isValidIsoDate(startDate) ? startDate : todayDate;
  const tomorrowDate = addDaysIso(todayDate, 1);

  const presets: Array<{
    key: string;
    label: string;
    active: boolean;
    onClick: () => void;
  }> =
    type === 'day_off'
      ? [
          {
            key: 'today',
            label: 'Сегодня',
            active: !openEnded && startDate === todayDate && endDate === todayDate,
            onClick: () => applyPreset(todayDate, todayDate, false),
          },
          {
            key: 'tomorrow',
            label: 'Завтра',
            active: !openEnded && startDate === tomorrowDate && endDate === tomorrowDate,
            onClick: () => applyPreset(tomorrowDate, tomorrowDate, false),
          },
        ]
      : type === 'vacation'
        ? [
            {
              key: '7d',
              label: '7 дней',
              active: !openEnded && endDate === addDaysIso(baseStart, 6),
              onClick: () => applyPreset(baseStart, addDaysIso(baseStart, 6), false),
            },
            {
              key: '14d',
              label: '14 дней',
              active: !openEnded && endDate === addDaysIso(baseStart, 13),
              onClick: () => applyPreset(baseStart, addDaysIso(baseStart, 13), false),
            },
          ]
        : [
            {
              key: 'open-today',
              label: 'Сегодня (открытый)',
              active: openEnded && startDate === todayDate,
              onClick: () => applyPreset(todayDate, null, true),
            },
            {
              key: '3d',
              label: '3 дня',
              active: !openEnded && endDate === addDaysIso(baseStart, 2),
              onClick: () => applyPreset(baseStart, addDaysIso(baseStart, 2), false),
            },
            {
              key: '5d',
              label: '5 дней',
              active: !openEnded && endDate === addDaysIso(baseStart, 4),
              onClick: () => applyPreset(baseStart, addDaysIso(baseStart, 4), false),
            },
          ];

  const summaryText = formatSummary(type, startDate, endDate, openEnded);

  return (
    <div className={styles.layout}>
      {/* Левая колонка: фильтр, карточки отсутствий и блок «Сейчас в строю» */}
      <div className={styles.listCol}>
        <div className={styles.listHeader}>
          <div className={styles.filterSeg} role="tablist" aria-label="Фильтр отсутствий">
            {FILTERS.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={active ? styles.filterOn : styles.filterBtn}
                  onClick={() => {
                    setFilter(f.id);
                    setConfirmDeleteId(null);
                    setRowError(null);
                  }}
                >
                  <span>{f.label}</span>
                  <span className={active ? styles.filterCountOn : styles.filterCount}>
                    {buckets[f.id].length}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {rowError && (
          <div className={styles.errorBanner} role="alert">
            {rowError}
          </div>
        )}

        {rows.length === 0 ? (
          <div className={styles.emptyCard}>
            <div className={styles.emptyIconWrap}>
              <EmptyIcon filter={filter} />
            </div>
            <p className={styles.emptyTitle}>{EMPTY_STATE[filter].title}</p>
            <p className={styles.emptyHint}>{EMPTY_STATE[filter].hint}</p>
          </div>
        ) : (
          <ul className={styles.cardList}>
            {rows.map((a) => {
              const emp = employeesById.get(a.staff_id);
              const isOpenSick = a.type === 'sick_leave' && a.end_date === null;
              const reminder = longOpenSickLeaveReminder(a, todayDate);
              const confirming = confirmDeleteId === a.id;
              const isEditing = editingId === a.id;

              return (
                <li
                  key={a.id}
                  className={isEditing ? styles.absenceCardEditing : styles.absenceCard}
                  data-type={a.type}
                >
                  <div className={styles.cardTop}>
                    <div className={styles.cardPerson}>
                      <EmployeeAvatar
                        firstName={emp?.first_name ?? '?'}
                        lastName={emp?.last_name ?? null}
                        avatarUrl={emp?.avatar_url ?? null}
                        tone={emp ? roleTone(emp.role) : 'master'}
                        size="md"
                      />
                      <div className={styles.cardIdentity}>
                        <div className={styles.cardNameRow}>
                          <span className={styles.cardName}>{fullName(emp)}</span>
                          {isEditing && <span className={styles.editingPill}>Редактируется</span>}
                        </div>
                        <span className={styles.cardRole}>
                          {emp ? ROLE_LABELS[emp.role] : 'Сотрудник'}
                        </span>
                      </div>
                    </div>

                    <span className={styles.typeBadge} data-type={a.type}>
                      <span className={styles.typeDot} aria-hidden="true" />
                      {ABSENCE_TYPE_LABELS[a.type]}
                    </span>
                  </div>

                  <div className={styles.cardPeriodBlock}>
                    <div className={styles.cardPeriod}>
                      <span className={styles.cardPeriodIcon}>
                        <CalendarIcon />
                      </span>
                      <span>{formatAbsenceRowPeriod(a, todayDate)}</span>
                    </div>
                    {reminder && <span className={styles.reminderPill}>{reminder}</span>}
                  </div>

                  {a.note && <p className={styles.cardNote}>{a.note}</p>}

                  <div className={styles.cardActions}>
                    {confirming ? (
                      <div className={styles.confirmBar}>
                        <span className={styles.confirmText}>Удалить эту запись?</span>
                        <div className={styles.confirmBtns}>
                          <button
                            type="button"
                            className={styles.confirmYes}
                            onClick={() => void remove(a.id)}
                            disabled={deletingId === a.id}
                          >
                            {deletingId === a.id ? 'Удаляем...' : 'Да, удалить'}
                          </button>
                          <button
                            type="button"
                            className={styles.confirmNo}
                            onClick={() => setConfirmDeleteId(null)}
                            disabled={deletingId === a.id}
                          >
                            Отмена
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className={styles.cardActionsLeft}>
                          {isOpenSick && (
                            <button
                              type="button"
                              className={styles.closeSickBtn}
                              onClick={() => void closeSick(a.id)}
                              disabled={closingId === a.id}
                            >
                              <CheckIcon />
                              <span>{closingId === a.id ? 'Закрываем...' : 'Закрыть больничный'}</span>
                            </button>
                          )}
                        </div>
                        <div className={styles.cardActionsRight}>
                          <button
                            type="button"
                            className={styles.actionBtn}
                            onClick={() => startEdit(a)}
                            aria-label={'Редактировать отсутствие: ' + fullName(emp)}
                          >
                            <EditIcon size={15} />
                            <span>Изменить</span>
                          </button>
                          <button
                            type="button"
                            className={styles.actionBtnDanger}
                            onClick={() => setConfirmDeleteId(a.id)}
                            title="Удалить"
                            aria-label={'Удалить отсутствие: ' + fullName(emp)}
                          >
                            <TrashIcon />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* Блок «Сейчас в строю» */}
        <section className={styles.dutyCard} aria-label="Сейчас в строю">
          <div className={styles.dutyHead}>
            <div className={styles.dutyTitleRow}>
              <span className={styles.dutyDot} aria-hidden="true" />
              <h3 className={styles.dutyTitle}>Сейчас в строю</h3>
              <span className={styles.dutyCount}>
                {inDutyStaff.length} из {activeEmployees.length}
              </span>
            </div>
            <span className={styles.dutyHint}>Нажмите, чтобы выбрать в форме</span>
          </div>

          {inDutyStaff.length === 0 ? (
            <p className={styles.dutyEmpty}>Сегодня никого нет на смене, у всех оформлено отсутствие.</p>
          ) : (
            <div className={styles.dutyChips}>
              {inDutyStaff.map((emp) => {
                const selected = staffId === emp.id;
                return (
                  <button
                    key={emp.id}
                    type="button"
                    className={selected ? styles.dutyChipOn : styles.dutyChip}
                    onClick={() => selectFromDuty(emp.id)}
                  >
                    <EmployeeAvatar
                      firstName={emp.first_name}
                      lastName={emp.last_name}
                      avatarUrl={emp.avatar_url}
                      tone={roleTone(emp.role)}
                      size="xs"
                    />
                    <span className={styles.dutyChipName}>{fullName(emp)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Правая колонка: интерактивная форма добавления / редактирования */}
      <aside
        ref={formRef}
        className={styles.formCol}
        aria-label={editingId ? 'Редактирование отсутствия' : 'Новое отсутствие'}
      >
        <div className={editingId ? styles.formCardEditing : styles.formCard}>
          <div className={styles.formHead}>
            <h2 className={styles.formTitle}>
              {editingId ? 'Редактирование записи' : 'Новое отсутствие'}
            </h2>
            {editingId && (
              <button
                type="button"
                className={styles.headCancelBtn}
                onClick={resetForm}
                disabled={saving}
              >
                Отмена
              </button>
            )}
          </div>

          {/* 1. Выбор мастера чипами */}
          <div className={styles.fieldBlock}>
            <div className={styles.fieldLabelRow}>
              <span className={styles.fieldLabel}>Мастер</span>
              {staffId !== '' && (
                <span className={styles.fieldSelectedName}>
                  {fullName(employeesById.get(staffId))}
                </span>
              )}
            </div>
            <div className={styles.masterGrid} role="radiogroup" aria-label="Выбор мастера">
              {selectableStaff.map((emp) => {
                const active = staffId === emp.id;
                const absentNow = currentlyAbsentIds.has(emp.id);
                return (
                  <button
                    key={emp.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={active ? styles.masterChipOn : styles.masterChip}
                    onClick={() => {
                      setStaffId(emp.id);
                      setError(null);
                    }}
                  >
                    <EmployeeAvatar
                      firstName={emp.first_name}
                      lastName={emp.last_name}
                      avatarUrl={emp.avatar_url}
                      tone={roleTone(emp.role)}
                      size="xs"
                    />
                    <span className={styles.masterChipName}>{fullName(emp)}</span>
                    {absentNow && (
                      <span
                        className={styles.masterAbsentDot}
                        title="Сейчас на отсутствии"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Тип отсутствия */}
          <div className={styles.fieldBlock}>
            <span className={styles.fieldLabel}>Тип отсутствия</span>
            <div className={styles.typeGrid} role="radiogroup" aria-label="Тип отсутствия">
              {ABSENCE_TYPES.map((t) => {
                const active = type === t;
                return (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-type={t}
                    className={active ? styles.typeBtnOn : styles.typeBtn}
                    onClick={() => changeType(t)}
                  >
                    <TypeIcon type={t} />
                    <span>{ABSENCE_TYPE_LABELS[t]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Даты: пресеты, свитч открытого больничного и кастомный календарь */}
          <div className={styles.fieldBlock}>
            <span className={styles.fieldLabel}>Даты</span>

            <div className={styles.presetRow}>
              {presets.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  className={p.active ? styles.presetChipOn : styles.presetChip}
                  onClick={p.onClick}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {type === 'sick_leave' && (
              <div className={styles.switchRow}>
                <div className={styles.switchTexts}>
                  <span className={styles.switchLabel}>Открытый больничный</span>
                  <span className={styles.switchSub}>Без даты окончания</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={openEnded}
                  aria-label="Открытый больничный без даты окончания"
                  className={openEnded ? styles.composerSwitchOn : styles.composerSwitch}
                  onClick={toggleOpenEnded}
                >
                  <span className={styles.composerSwitchThumb} aria-hidden="true" />
                </button>
              </div>
            )}

            <div className={styles.manualDates}>
              <label className={startBad ? styles.manualDateCellBad : styles.manualDateCell}>
                <span className={styles.manualDateTag}>С</span>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  spellCheck={false}
                  className={styles.manualDateInput}
                  placeholder="ДД.ММ.ГГГГ"
                  maxLength={10}
                  value={startText}
                  aria-label="Дата начала, ДД.ММ.ГГГГ"
                  aria-invalid={startBad}
                  onChange={(e) => onStartTextChange(e.target.value)}
                  onBlur={onStartBlur}
                />
              </label>
              <span className={styles.manualDateSep} aria-hidden="true" />
              <label
                className={
                  isOpenMode
                    ? styles.manualDateCellOff
                    : endBad
                      ? styles.manualDateCellBad
                      : styles.manualDateCell
                }
              >
                <span className={styles.manualDateTag}>По</span>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  spellCheck={false}
                  className={styles.manualDateInput}
                  placeholder={isOpenMode ? 'Открыт' : 'ДД.ММ.ГГГГ'}
                  maxLength={10}
                  value={isOpenMode ? 'Открыт' : endText}
                  disabled={isOpenMode}
                  aria-label="Дата окончания, ДД.ММ.ГГГГ"
                  aria-invalid={endBad}
                  onChange={(e) => onEndTextChange(e.target.value)}
                  onBlur={onEndBlur}
                />
              </label>
            </div>

            <div className={styles.calBox}>
              <div className={styles.calHeader}>
                <button
                  type="button"
                  className={styles.calNavBtn}
                  onClick={() => setCalMonth((m) => shiftMonth(m, -1))}
                  aria-label="Предыдущий месяц"
                >
                  <ChevronLeftIcon />
                </button>
                <span className={styles.calMonthLabel}>
                  {MONTHS_NOMINATIVE[calMonth.month]} {calMonth.year}
                </span>
                <button
                  type="button"
                  className={styles.calNavBtn}
                  onClick={() => setCalMonth((m) => shiftMonth(m, 1))}
                  aria-label="Следующий месяц"
                >
                  <ChevronRightIcon />
                </button>
              </div>

              <div className={styles.calWeekdays} aria-hidden="true">
                {WEEKDAYS.map((wd, idx) => (
                  <span
                    key={wd}
                    className={idx >= 5 ? styles.calWeekdayWeekend : styles.calWeekday}
                  >
                    {wd}
                  </span>
                ))}
              </div>

              <div className={styles.calGrid} role="grid" aria-label="Выбор дат отсутствия">
                {calendarCells.map((cell) => {
                  const isToday = cell.iso === todayDate;
                  const isStart = cell.iso === startDate;
                  const isEnd = !isOpenMode && effectiveEnd !== null && cell.iso === effectiveEnd;
                  const inRange =
                    !isOpenMode &&
                    effectiveEnd !== null &&
                    cell.iso > startDate &&
                    cell.iso < effectiveEnd;
                  const isSingle = isStart && (isOpenMode || isEnd);

                  const cls = [
                    styles.calDay,
                    cell.outside ? styles.calDayOutside : '',
                    isToday ? styles.calDayToday : '',
                    inRange ? styles.calDayInRange : '',
                    isStart && !isSingle ? styles.calDayStart : '',
                    isEnd && !isSingle ? styles.calDayEnd : '',
                    isSingle ? styles.calDaySelected : '',
                  ]
                    .filter(Boolean)
                    .join(' ');

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      className={cls}
                      aria-pressed={isStart || isEnd || inRange}
                      aria-label={cell.iso}
                      onClick={() => handleDayClick(cell.iso, cell.outside)}
                    >
                      <span>{cell.day}</span>
                      {isToday && <span className={styles.calTodayDot} aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={styles.dateSummary}>
              <div className={styles.dateSummaryMain}>
                <CalendarIcon />
                <span>{summaryText}</span>
              </div>
              {pickingEnd && !isOpenMode && (
                <span className={styles.dateSummaryHint}>Выберите дату окончания</span>
              )}
            </div>
          </div>

          {/* 4. Комментарий */}
          <div className={styles.fieldBlock}>
            <label className={styles.fieldLabel} htmlFor="absence-note-input">
              Комментарий
            </label>
            <input
              id="absence-note-input"
              type="text"
              className={styles.noteInput}
              placeholder="Необязательно, например: семейные обстоятельства"
              maxLength={ABSENCE_NOTE_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          {error && (
            <div className={styles.errorBanner} role="alert">
              {error}
            </div>
          )}

          {/* 5. CTA */}
          <div className={styles.submitRow}>
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={() => void submit()}
              disabled={saving}
            >
              {saving
                ? 'Сохраняем...'
                : editingId
                  ? 'Сохранить изменения'
                  : 'Добавить отсутствие'}
            </button>
            {editingId && (
              <button
                type="button"
                className={styles.cancelBtn}
                onClick={resetForm}
                disabled={saving}
              >
                Отмена
              </button>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
