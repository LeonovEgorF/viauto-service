'use client';

import type { CSSProperties } from 'react';
import type { EmployeeRecord } from '@/lib/employees-store';
import type { BrigadeRecord } from '@/lib/brigades-store';
import type { ShiftRecord } from '@/lib/shifts-store';
import type { ShiftScheduleEntry } from '@/lib/shift-schedule-store';
import { formatShiftWindowRange, resolvePlannedShiftWindow } from '@/lib/shift-hours';
import { EmployeeAvatar } from '../brigady/EmployeeAvatar';
import { formatHours, roleTone } from './smeny-helpers';
import {
  buildScheduleDayDisplay,
  type BrigadeTheme,
  type CalendarCell,
  type DayFact,
} from './schedule-day-view';
import styles from './smeny.module.css';

export interface ScheduleMonthGridProps {
  gridCells: CalendarCell[];
  entriesMap: Record<string, ShiftScheduleEntry>;
  factByDate: Map<string, DayFact>;
  todayDate: string;
  openDay: string | null;
  activeShift: ShiftRecord | null;
  nowMs: number;
  workHoursRaw: string | null;
  workingDaysSet: Set<number>;
  brigadeById: Map<number, BrigadeRecord>;
  allEmpById: Map<number, EmployeeRecord>;
  brigadeThemeMap: Map<number, BrigadeTheme>;
  onSelectDay: (isoDate: string) => void;
}

/** Месячная сетка Графика: 7 колонок, карточка дня в каждой ячейке. */
export function ScheduleMonthGrid({
  gridCells,
  entriesMap,
  factByDate,
  todayDate,
  openDay,
  activeShift,
  nowMs,
  workHoursRaw,
  workingDaysSet,
  brigadeById,
  allEmpById,
  brigadeThemeMap,
  onSelectDay,
}: ScheduleMonthGridProps) {
  return (
    <div className={styles.calGrid}>
      {gridCells.map((cell) => {
        const entry = entriesMap[cell.isoDate] ?? null;
        const fact = factByDate.get(cell.isoDate) ?? null;
        const {
          isToday,
          isOpen,
          useFact,
          displayNote,
          isDayOff,
          isStoDefaultOff,
          brigadeLabel,
          displayBrigadiers,
          brigadierLabel,
          displayMembers,
          hasShiftData,
          missingBrigadier,
          pastHasContent,
          pastLocked,
          canAssignPlaceholder,
          cellAccent,
          factHoursLabel,
          liveShiftToday,
          livePausedToday,
          liveHoursToday,
        } = buildScheduleDayDisplay({
          isoDate: cell.isoDate,
          entry,
          fact,
          todayDate,
          openDay,
          activeShift,
          nowMs,
          workingDaysSet,
          brigadeById,
          allEmpById,
          brigadeThemeMap,
          inCurrentMonth: cell.inCurrentMonth,
        });

        const collapsedContent = !cell.inCurrentMonth ? (
          <span className={styles.calCellTop}>
            <span className={styles.calDayNum}>{cell.dayNum}</span>
          </span>
        ) : (
          <>
            <span className={styles.calCellTop}>
              <span className={isToday ? styles.calDayNumToday : styles.calDayNum}>
                {cell.dayNum}
              </span>
              {liveShiftToday ? (
                <span
                  className={livePausedToday ? styles.calLivePillPause : styles.calLivePill}
                  title={
                    (livePausedToday ? 'Смена на паузе: ' : 'Смена идёт: ') +
                    formatHours(liveHoursToday)
                  }
                >
                  <span
                    className={livePausedToday ? styles.calLiveDotPause : styles.calLiveDot}
                    aria-hidden="true"
                  />
                  {livePausedToday ? 'Пауза' : 'Идёт'} · {formatHours(liveHoursToday)}
                </span>
              ) : factHoursLabel ? (
                <span
                  className={styles.calFactHours}
                  title={
                    fact!.count > 1
                      ? 'Смен за день: ' + fact!.count + ' · ' + formatHours(fact!.totalHours)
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

        const cellStyle =
          cellAccent && isFilledVisual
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
              onClick={() => onSelectDay(cell.isoDate)}
            >
              {collapsedContent}
            </button>
          </div>
        );
      })}
    </div>
  );
}
