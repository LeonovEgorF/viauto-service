'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import type { BrigadeRecord } from '@/lib/brigades-store';
import type { EmployeeRecord } from '@/lib/employees-store';
import type { ShiftRecord } from '@/lib/shifts-store';
import type { ShiftScheduleEntry } from '@/lib/shift-schedule-store';
import type { StaffAbsence } from '@/lib/absences';
import { activeAbsenceMapForDate, formatShortDayDot } from '@/lib/absences';
import { empFullName, formatMinskTime } from './smeny-helpers';
import { parseYmd, shiftIsoDate } from './smeny-date';
import styles from './smeny.module.css';

interface ClosedShiftContextProps {
  todayDate: string;
  history: ShiftRecord[];
  tomorrowDate: string;
  tomorrowSchedule: ShiftScheduleEntry | null;
  brigades: BrigadeRecord[];
  employees: EmployeeRecord[];
  absences: StaffAbsence[];
}

function capFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** «Вт, 29 дек» */
function formatWeekdayShort(iso: string): string {
  const d = parseYmd(iso);
  if (!d) return iso;
  const wd = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', weekday: 'short' })
    .format(d)
    .replace(/\.$/, '');
  const dm = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'short' })
    .format(d)
    .replace(/\.$/, '');
  return capFirst(wd) + ', ' + dm;
}

/** «27 дек» */
function formatDayShort(iso: string): string {
  const d = parseYmd(iso);
  if (!d) return iso;
  return new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'short' })
    .format(d)
    .replace(/\.$/, '');
}

function shortName(emp: EmployeeRecord): string {
  const last = (emp.last_name ?? '').trim();
  const first = emp.first_name.trim();
  if (!last) return first;
  return (first ? first.charAt(0).toUpperCase() + '. ' : '') + last;
}

function absenceStatusText(absence: StaffAbsence): string {
  if (absence.type === 'sick_leave') {
    return absence.end_date ? 'Больничный до ' + formatShortDayDot(absence.end_date) : 'Больничный';
  }
  if (absence.type === 'vacation') {
    return absence.end_date ? 'Отпуск до ' + formatShortDayDot(absence.end_date) : 'Отпуск';
  }
  if (absence.end_date && absence.end_date !== absence.start_date) {
    return 'Отгул до ' + formatShortDayDot(absence.end_date);
  }
  return 'Отгул';
}

export function ClosedShiftContext({
  todayDate,
  history,
  tomorrowDate,
  tomorrowSchedule,
  brigades,
  employees,
  absences,
}: ClosedShiftContextProps) {
  const empById = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);
  const brigadeById = useMemo(() => new Map(brigades.map((b) => [b.id, b])), [brigades]);

  const lastClosed = useMemo(() => {
    const closed = history.filter((s) => s.closed_at);
    if (closed.length === 0) return null;
    return [...closed].sort((a, b) => {
      if (a.work_date !== b.work_date) return a.work_date < b.work_date ? 1 : -1;
      return Date.parse(b.started_at) - Date.parse(a.started_at);
    })[0];
  }, [history]);

  const previous = useMemo(() => {
    if (!lastClosed) return null;
    const yesterday = shiftIsoDate(todayDate, -1);
    const dayLabel =
      lastClosed.work_date === todayDate
        ? 'Сегодня'
        : lastClosed.work_date === yesterday
          ? 'Вчера'
          : formatDayShort(lastClosed.work_date);
    const brigadeName =
      lastClosed.brigade_id !== null
        ? brigadeById.get(lastClosed.brigade_id)?.name ?? 'Свободный состав'
        : 'Свободный состав';
    const timeRange =
      formatMinskTime(lastClosed.started_at) +
      (lastClosed.closed_at ? '–' + formatMinskTime(lastClosed.closed_at) : '');
    const brigadier = empById.get(lastClosed.brigadier_id) ?? null;
    return {
      meta: [dayLabel, brigadeName, timeRange].join(' · '),
      note: (lastClosed.note ?? '').trim(),
      brigadierName: brigadier ? empFullName(brigadier) : null,
    };
  }, [lastClosed, todayDate, brigadeById, empById]);

  const absentToday = useMemo(() => {
    const map = activeAbsenceMapForDate(absences, todayDate);
    return [...map.entries()]
      .map(([id, absence]) => {
        const emp = empById.get(id);
        if (!emp || emp.is_disabled) return null;
        return { id, name: empFullName(emp), status: absenceStatusText(absence) };
      })
      .filter((x): x is { id: number; name: string; status: string } => x !== null)
      .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }, [absences, todayDate, empById]);

  const tomorrow = useMemo(() => {
    if (
      !tomorrowSchedule ||
      tomorrowSchedule.isDayOff ||
      tomorrowSchedule.memberIds.length === 0
    ) {
      return null;
    }
    const brigadeName =
      tomorrowSchedule.brigadeId !== null
        ? brigadeById.get(tomorrowSchedule.brigadeId)?.name ?? 'Свободный состав'
        : 'Свободный состав';
    const members = tomorrowSchedule.memberIds
      .map((id) => empById.get(id))
      .filter((e): e is EmployeeRecord => Boolean(e))
      .sort((a, b) => {
        if (a.id === tomorrowSchedule.brigadierId) return -1;
        if (b.id === tomorrowSchedule.brigadierId) return 1;
        return empFullName(a).localeCompare(empFullName(b), 'ru');
      });
    return {
      title: formatWeekdayShort(tomorrowDate) + ' · ' + brigadeName,
      names: members.map(shortName).join(', '),
    };
  }, [tomorrowSchedule, tomorrowDate, brigadeById, empById]);

  return (
    <aside className={styles.cscPanel} aria-label="Контекст смены">
      <section className={styles.cscBlock} aria-label="Прошлая смена">
        <h3 className={styles.cscLabel}>Прошлая смена</h3>
        {previous ? (
          <>
            <p className={styles.cscMeta}>{previous.meta}</p>
            {previous.note ? (
              <>
                <p className={styles.cscQuote}>«{previous.note}»</p>
                {previous.brigadierName && (
                  <p className={styles.cscQuiet}>Передал {previous.brigadierName}</p>
                )}
              </>
            ) : (
              <p className={styles.cscQuiet}>Заметок от прошлой смены нет</p>
            )}
          </>
        ) : (
          <p className={styles.cscQuiet}>Заметок от прошлой смены нет</p>
        )}
      </section>

      <section className={styles.cscBlock} aria-label="Сегодня отсутствуют">
        <h3 className={styles.cscLabel}>Сегодня отсутствуют</h3>
        {absentToday.length > 0 ? (
          <ul className={styles.cscAbsentList}>
            {absentToday.map((row) => (
              <li key={row.id} className={styles.cscAbsentRow}>
                <span className={styles.cscAbsentName}>{row.name}</span>
                <span className={styles.cscAbsentStatus}>{row.status}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.cscQuiet}>Сегодня все в строю</p>
        )}
      </section>

      <section className={styles.cscBlock} aria-label="Завтра по графику">
        <h3 className={styles.cscLabel}>Завтра по графику</h3>
        {tomorrow ? (
          <>
            <p className={styles.cscTomorrowTitle}>{tomorrow.title}</p>
            {tomorrow.names && <p className={styles.cscQuiet}>{tomorrow.names}</p>}
          </>
        ) : (
          <p className={styles.cscTomorrowEmpty}>
            <span className={styles.cscAmber}>Смена не назначена</span>
            <Link href={'/grafik?day=' + tomorrowDate} className={styles.cscLink}>
              В График →
            </Link>
          </p>
        )}
      </section>
    </aside>
  );
}
