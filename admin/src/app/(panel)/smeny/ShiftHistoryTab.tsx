'use client';

import { useMemo, useState } from 'react';
import type { EmployeeRecord } from '@/lib/employees-store';
import type { BrigadeRecord } from '@/lib/brigades-store';
import type { ShiftRecord } from '@/lib/shifts-store';
import { EmployeeAvatar } from '../brigady/EmployeeAvatar';
import {
  empFullName,
  formatDurationMinutes,
  formatHours,
  formatMinskTime,
  formatShiftDate,
  pluralMasters,
  roleTone,
} from './smeny-helpers';
import styles from './smeny.module.css';

type PeriodFilter = '7' | '30' | 'all';

interface ShiftHistoryTabProps {
  history: ShiftRecord[];
  brigades: BrigadeRecord[];
  employees: EmployeeRecord[];
  selectedShiftId: number | null;
  mobileDrillId: number | null;
  onSelectShift: (id: number) => void;
  onCloseMobileDrill: () => void;
}

export function ShiftHistoryTab({
  history,
  brigades,
  employees,
  selectedShiftId,
  mobileDrillId,
  onSelectShift,
  onCloseMobileDrill,
}: ShiftHistoryTabProps) {
  const [period, setPeriod] = useState<PeriodFilter>('30');

  const empById = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees],
  );
  const brigadeById = useMemo(
    () => new Map(brigades.map((b) => [b.id, b])),
    [brigades],
  );

  const counts = useMemo(() => {
    const now = Date.now();
    const cut7 = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Minsk' }).format(
      new Date(now - 7 * 86400000),
    );
    const cut30 = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Minsk' }).format(
      new Date(now - 30 * 86400000),
    );
    let d7 = 0;
    let d30 = 0;
    for (const s of history) {
      if (s.work_date >= cut7) d7 += 1;
      if (s.work_date >= cut30) d30 += 1;
    }
    return { d7, d30, all: history.length, cut7, cut30 };
  }, [history]);

  const visible = useMemo(() => {
    if (period === '7') return history.filter((s) => s.work_date >= counts.cut7);
    if (period === '30') return history.filter((s) => s.work_date >= counts.cut30);
    return history;
  }, [history, period, counts]);

  const historyById = useMemo(
    () => new Map(history.map((s) => [s.id, s])),
    [history],
  );

  const activeDetail = useMemo(() => {
    const targetId = mobileDrillId ?? selectedShiftId;
    if (targetId !== null) {
      const fromHistory = historyById.get(targetId);
      if (fromHistory) return fromHistory;
    }
    return visible[0] ?? null;
  }, [visible, historyById, selectedShiftId, mobileDrillId]);

  const mobileDetailShift = useMemo(
    () => (mobileDrillId !== null ? historyById.get(mobileDrillId) ?? null : null),
    [historyById, mobileDrillId],
  );

  function renderDetail(shift: ShiftRecord) {
    const brig = shift.brigade_id !== null ? brigadeById.get(shift.brigade_id) : null;
    const brigadier = empById.get(shift.brigadier_id);

    return (
      <div className={styles.sideCard}>
        <div className={styles.detailHead}>
          <div>
            <h2 className={styles.sideTitle}>{formatShiftDate(shift.work_date)}</h2>
            <p className={styles.sideSub}>
              {formatMinskTime(shift.started_at)} — {formatMinskTime(shift.closed_at)}
              {brig ? ' · ' + brig.name : ' · Свободный состав'}
            </p>
          </div>
          <span className={styles.hoursPill}>{formatHours(shift.totalHours)}</span>
        </div>

        <div className={styles.summaryBlock}>
          <div className={styles.summaryRow}>
            <span className={styles.summaryKey}>Бригадир</span>
            <span className={styles.summaryValGold}>★ {empFullName(brigadier)}</span>
          </div>
          <div className={styles.summaryRow}>
            <span className={styles.summaryKey}>Состав</span>
            <span className={styles.summaryVal}>{pluralMasters(shift.members.length)}</span>
          </div>
          <div className={styles.summaryRow}>
            <span className={styles.summaryKey}>Паузы всего</span>
            <span className={styles.summaryVal}>
              {shift.totalPausesMinutes > 0
                ? formatDurationMinutes(shift.totalPausesMinutes)
                : 'Без пауз'}
            </span>
          </div>
        </div>

        {shift.note && (
          <div className={styles.noteBox}>
            <span className={styles.noteLabel}>Заметка</span>
            <p className={styles.noteBody}>{shift.note}</p>
          </div>
        )}

        <div className={styles.detailMembers}>
          <div className={styles.detailMembersTitle}>Участники и время</div>
          {shift.members.map((m) => {
            const emp = empById.get(m.employee_id);
            const isBrig = m.employee_id === shift.brigadier_id;
            const hrs = m.manual_hours ?? m.hours ?? Math.round((m.workedMinutes / 60) * 10) / 10;

            return (
              <div key={m.id} className={isBrig ? styles.detailMemberGold : styles.detailMember}>
                <div className={styles.detailMemberTop}>
                  <div className={styles.candInfo}>
                    <EmployeeAvatar
                      firstName={emp?.first_name ?? '?'}
                      lastName={emp?.last_name ?? null}
                      avatarUrl={emp?.avatar_url ?? null}
                      tone={emp ? roleTone(emp.role) : 'master'}
                      size="sm"
                    />
                    <div className={styles.candText}>
                      <span className={styles.candName}>
                        {empFullName(emp)}
                        {isBrig ? ' ★' : ''}
                      </span>
                      <span className={styles.candMeta}>
                        {formatMinskTime(m.started_at)} — {formatMinskTime(m.ended_at)}
                      </span>
                    </div>
                  </div>
                  <span className={styles.detailHours}>{formatHours(hrs)}</span>
                </div>

                {m.pauses.length > 0 && (
                  <div className={styles.pauseLine}>
                    Пауз: {m.pauses.length} ({formatDurationMinutes(m.pausesMinutes)})
                    {m.pauses.some((p) => p.reason)
                      ? ' · ' +
                        m.pauses
                          .map((p) => p.reason)
                          .filter(Boolean)
                          .join(', ')
                      : ''}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.historyWrap}>
      {/* Мобильный drill-down */}
      {mobileDetailShift && (
        <div className={styles.mobileDrill}>
          <button
            type="button"
            className={styles.backBtn}
            onClick={onCloseMobileDrill}
          >
            ← Все смены
          </button>
          {renderDetail(mobileDetailShift)}
        </div>
      )}

      <div className={mobileDetailShift ? styles.desktopOnly : undefined}>
        <div className={styles.controls}>
          <div className={styles.segmented} role="tablist" aria-label="Период истории смен">
            {(
              [
                { id: '7', label: '7 дней', count: counts.d7 },
                { id: '30', label: '30 дней', count: counts.d30 },
                { id: 'all', label: 'Все', count: counts.all },
              ] as const
            ).map((f) => {
              const active = period === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={active ? styles.segBtnOn : styles.segBtn}
                  onClick={() => setPeriod(f.id)}
                >
                  <span>{f.label}</span>
                  <span className={active ? styles.segCountOn : styles.segCount}>
                    {f.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {visible.length === 0 ? (
          <div className={styles.emptyCard}>
            <div className={styles.emptyTitle}>Закрытых смен пока нет</div>
            <p className={styles.emptyText}>
              После закрытия смены она появится здесь с полной разбивкой по мастерам, часам и паузам.
            </p>
          </div>
        ) : (
          <div className={styles.layout}>
            <div className={styles.mainCol}>
              <div className={styles.historyList}>
                {visible.map((s) => {
                  const brig = s.brigade_id !== null ? brigadeById.get(s.brigade_id) : null;
                  const brigadier = empById.get(s.brigadier_id);
                  const isSelected = activeDetail?.id === s.id;

                  return (
                    <button
                      key={s.id}
                      type="button"
                      className={isSelected ? styles.historyRowOn : styles.historyRow}
                      onClick={() => onSelectShift(s.id)}
                    >
                      <div className={styles.historyRowMain}>
                        <div className={styles.historyDateRow}>
                          <span className={styles.historyDate}>
                            {formatShiftDate(s.work_date)}
                          </span>
                          <span className={styles.historyTime}>
                            {formatMinskTime(s.started_at)} — {formatMinskTime(s.closed_at)}
                          </span>
                          {brig && (
                            <span className={styles.brigadeBadgeSm}>{brig.name}</span>
                          )}
                        </div>
                        <div className={styles.historySubRow}>
                          <span className={styles.goldTagSm}>
                            ★ {empFullName(brigadier)}
                          </span>
                          <span className={styles.metaSep}>·</span>
                          <span>{pluralMasters(s.members.length)}</span>
                          {s.totalPausesMinutes > 0 && (
                            <>
                              <span className={styles.metaSep}>·</span>
                              <span>паузы {formatDurationMinutes(s.totalPausesMinutes)}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className={styles.historyRowRight}>
                        <span className={styles.historyHours}>
                          {formatHours(s.totalHours)}
                        </span>
                        <span className={styles.rowChevron} aria-hidden="true">
                          ›
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <aside className={styles.sideColDesktop}>
              {activeDetail ? renderDetail(activeDetail) : null}
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
