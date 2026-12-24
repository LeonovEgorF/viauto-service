'use client';

import type { CSSProperties } from 'react';
import type { EmployeeRecord } from '@/lib/employees-store';
import type { BrigadeRecord } from '@/lib/brigades-store';
import type { ShiftRecord } from '@/lib/shifts-store';
import type { ShiftScheduleEntry } from '@/lib/shift-schedule-store';
import { formatWeekDayLabel } from '@/lib/smeny-week';
import { EmployeeAvatar } from '../brigady/EmployeeAvatar';
import { formatHours, roleTone } from './smeny-helpers';
import {
  buildScheduleDayDisplay,
  type BrigadeTheme,
  type DayFact,
} from './schedule-day-view';
import styles from './smeny.module.css';

export interface ScheduleWeekListProps {
  weekDays: string[];
  entriesMap: Record<string, ShiftScheduleEntry>;
  factByDate: Map<string, DayFact>;
  todayDate: string;
  openDay: string | null;
  activeShift: ShiftRecord | null;
  nowMs: number;
  workingDaysSet: Set<number>;
  brigadeById: Map<number, BrigadeRecord>;
  allEmpById: Map<number, EmployeeRecord>;
  brigadeThemeMap: Map<number, BrigadeTheme>;
  onSelectDay: (isoDate: string) => void;
}

/** Недельный список Графика для узких экранов: по карточке на день. */
export function ScheduleWeekList({
  weekDays,
  entriesMap,
  factByDate,
  todayDate,
  openDay,
  activeShift,
  nowMs,
  workingDaysSet,
  brigadeById,
  allEmpById,
  brigadeThemeMap,
  onSelectDay,
}: ScheduleWeekListProps) {
  return (
    <div className={styles.calWeek} aria-label="Неделя графика">
      {weekDays.map((isoDate) => {
        const entry = entriesMap[isoDate] ?? null;
        const fact = factByDate.get(isoDate) ?? null;
        const {
          isToday,
          isOpen,
          useFact,
          displayNote,
          isDayOff,
          isStoDefaultOff,
          brig,
          brigTheme,
          brigadeLabel,
          displayBrigadiers,
          brigadierLabel,
          displayMembers,
          hasShiftData,
          missingBrigadier,
          pastLocked,
          canAssignPlaceholder,
          cellAccent,
          factHoursLabel,
          liveShiftToday,
          livePausedToday,
          liveHoursToday,
        } = buildScheduleDayDisplay({
          isoDate,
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
          inCurrentMonth: true,
        });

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
          hasShiftData || Boolean(fact) || isDayOff ? styles.calWeekRowFilled : '',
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
            onClick={() => onSelectDay(isoDate)}
          >
            <span className={styles.calWeekDayCol}>
              <span className={isToday ? styles.calWeekDayLabelToday : styles.calWeekDayLabel}>
                {formatWeekDayLabel(isoDate)}
              </span>
              {isToday ? <span className={styles.calWeekTodayBadge}>Сегодня</span> : null}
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
                <span className={styles.calWeekSub}>Бриг. {brigadierLabel}</span>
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
                    className={livePausedToday ? styles.calLivePillPause : styles.calLivePill}
                  >
                    <span
                      className={livePausedToday ? styles.calLiveDotPause : styles.calLiveDot}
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
  );
}
