'use client';

import { useEffect, useMemo, useState } from 'react';
import type { EmployeeRecord } from '@/lib/employees-store';
import type { BrigadeRecord } from '@/lib/brigades-store';
import type { ShiftRecord } from '@/lib/shifts-store';
import type { ShiftScheduleEntry } from '@/lib/shift-schedule-store';
import {
  buildMasterTimesheet,
  buildMasterTimesheetCsv,
  buildShiftHistoryCsv,
  effectiveHours,
  inPeriod,
  isManual,
  minskToday,
  parseManualHoursInput,
  periodCutoff,
  periodLabel,
  shiftHasManualEdits,
  shiftManHours,
  timerHours,
  type HistoryPeriod,
} from '@/lib/shift-history';
import { useToast } from '@/components/ToastProvider';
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
import { setHistoryMemberHoursAction, updateHistoryShiftNoteAction } from './actions';
import base from './smeny.module.css';
import styles from './shift-history.module.css';

type HistoryViewMode = 'shifts' | 'masters';

interface ShiftHistoryTabProps {
  history: ShiftRecord[];
  schedule: ShiftScheduleEntry[];
  brigades: BrigadeRecord[];
  employees: EmployeeRecord[];
  workHoursRaw: string | null;
  selectedShiftId: number | null;
  mobileDrillId: number | null;
  onSelectShift: (id: number) => void;
  onCloseMobileDrill: () => void;
  onHistoryChange: (history: ShiftRecord[]) => void;
}

function fmtSigned(n: number): string {
  const v = Math.round(n * 10) / 10;
  const s = String(Math.abs(v)).replace('.', ',');
  if (v > 0) return '+' + s + ' ч';
  if (v < 0) return '-' + s + ' ч';
  return '0 ч';
}

function pluralMastersWord(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return 'мастер';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'мастера';
  return 'мастеров';
}

function downloadCsv(csv: string, filename: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function PencilIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 21h14" />
    </svg>
  );
}

export function ShiftHistoryTab({
  history,
  schedule,
  brigades,
  employees,
  workHoursRaw,
  selectedShiftId,
  mobileDrillId,
  onSelectShift,
  onCloseMobileDrill,
  onHistoryChange,
}: ShiftHistoryTabProps) {
  const toast = useToast();
  const [period, setPeriod] = useState<HistoryPeriod>('30');
  const [viewMode, setViewMode] = useState<HistoryViewMode>('shifts');
  const [brigadeFilter, setBrigadeFilter] = useState<string>('all');
  const [masterFilter, setMasterFilter] = useState<string>('all');
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [editingMemberId, setEditingMemberId] = useState<number | null>(null);
  const [hoursDraft, setHoursDraft] = useState('');
  const [hoursError, setHoursError] = useState<string | null>(null);
  const [savingHours, setSavingHours] = useState(false);
  const [hoursPendingKind, setHoursPendingKind] = useState<'save' | 'revert' | null>(null);

  const [noteEditing, setNoteEditing] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const empById = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);
  const brigadeById = useMemo(() => new Map(brigades.map((b) => [b.id, b])), [brigades]);

  const cutoff = useMemo(() => periodCutoff(period), [period]);
  const today = useMemo(() => minskToday(), []);

  const filtersActive = brigadeFilter !== 'all' || masterFilter !== 'all';
  const brigadeId = brigadeFilter === 'all' ? null : Number(brigadeFilter);
  const masterId = masterFilter === 'all' ? null : Number(masterFilter);

  const visible = useMemo(() => {
    return history.filter((s) => {
      if (!inPeriod(s.work_date, cutoff, today)) return false;
      if (brigadeId !== null && s.brigade_id !== brigadeId) return false;
      if (masterId !== null && !s.members.some((m) => m.employee_id === masterId)) return false;
      return true;
    });
  }, [history, cutoff, today, brigadeId, masterId]);

  const visibleSchedule = useMemo(() => {
    return schedule.filter((e) => inPeriod(e.workDate, cutoff, today));
  }, [schedule, cutoff, today]);

  const masters = useMemo(
    () =>
      buildMasterTimesheet({
        shifts: visible,
        schedule: visibleSchedule,
        employees,
        brigades,
        workHoursRaw,
        brigadeFilter: brigadeId,
        masterFilter: masterId,
      }),
    [visible, visibleSchedule, employees, brigades, workHoursRaw, brigadeId, masterId],
  );

  const masterOptions = useMemo(() => {
    const ids = new Set<number>();
    for (const s of history) for (const m of s.members) ids.add(m.employee_id);
    for (const e of employees) if (!e.is_disabled && e.role === 'мастер') ids.add(e.id);
    return employees
      .filter((e) => ids.has(e.id))
      .sort((a, b) => empFullName(a).localeCompare(empFullName(b), 'ru'));
  }, [employees, history]);

  const historyById = useMemo(() => new Map(history.map((s) => [s.id, s])), [history]);

  const activeDetail = useMemo(() => {
    if (selectedShiftId !== null) {
      const found = visible.find((s) => s.id === selectedShiftId);
      if (found) return found;
    }
    if (mobileDrillId !== null) {
      const found = visible.find((s) => s.id === mobileDrillId);
      if (found) return found;
    }
    return visible[0] ?? null;
  }, [visible, selectedShiftId, mobileDrillId]);

  // Ссылка ?shift=ID на узком экране открывает шторку.
  useEffect(() => {
    if (mobileDrillId !== null && historyById.has(mobileDrillId)) {
      if (window.matchMedia('(max-width: 1024px)').matches) setDrawerOpen(true);
    }
  }, [mobileDrillId, historyById]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDrawer();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawerOpen]);

  function closeDrawer() {
    setDrawerOpen(false);
    setEditingMemberId(null);
    setNoteEditing(false);
    if (mobileDrillId !== null) onCloseMobileDrill();
  }

  function handleRowClick(id: number) {
    onSelectShift(id);
    setEditingMemberId(null);
    setNoteEditing(false);
    if (window.matchMedia('(max-width: 1024px)').matches) setDrawerOpen(true);
  }

  function resetFilters() {
    setPeriod('30');
    setBrigadeFilter('all');
    setMasterFilter('all');
  }

  function startEditHours(memberId: number, current: number) {
    setEditingMemberId(memberId);
    setHoursDraft(String(Math.round(current * 10) / 10).replace('.', ','));
    setHoursError(null);
  }

  async function saveHours(shiftId: number, memberId: number, value: number | null) {
    setSavingHours(true);
    setHoursPendingKind(value === null ? 'revert' : 'save');
    try {
      const res = await setHistoryMemberHoursAction(shiftId, memberId, value);
      if (!res.ok) {
        setHoursError(res.error);
        toast.error(res.error);
        return;
      }
      onHistoryChange(res.history);
      setEditingMemberId(null);
      setHoursError(null);
      toast.success(value === null ? 'Часы возвращены по таймеру' : 'Часы сохранены');
    } finally {
      setSavingHours(false);
      setHoursPendingKind(null);
    }
  }

  function submitHours(shiftId: number, memberId: number) {
    const parsed = parseManualHoursInput(hoursDraft);
    if (parsed === null) {
      setHoursError('Введите число от 0 до 24, например 3,5');
      return;
    }
    void saveHours(shiftId, memberId, parsed);
  }

  function startEditNote(shift: ShiftRecord) {
    setNoteEditing(true);
    setNoteDraft(shift.note ?? '');
  }

  async function saveNote(shiftId: number) {
    setSavingNote(true);
    try {
      const res = await updateHistoryShiftNoteAction(shiftId, noteDraft);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      onHistoryChange(res.history);
      setNoteEditing(false);
      toast.success('Заметка сохранена');
    } finally {
      setSavingNote(false);
    }
  }

  function handleDownload() {
    const suffix = period === 'all' ? 'vse' : period + 'd';
    if (viewMode === 'masters') {
      downloadCsv(buildMasterTimesheetCsv(masters, period), 'smeny-po-masteram-' + suffix + '.csv');
    } else {
      downloadCsv(buildShiftHistoryCsv(visible, employees, brigades), 'istoriya-smen-' + suffix + '.csv');
    }
  }

  function renderDetail(shift: ShiftRecord, inDrawer: boolean) {
    const brig = shift.brigade_id !== null ? brigadeById.get(shift.brigade_id) : null;
    const brigadier = empById.get(shift.brigadier_id);

    return (
      <div className={inDrawer ? styles.detailCardDrawer : styles.detailCard}>
        <div className={base.detailHead}>
          <div>
            <h2 className={styles.detailTitle}>{formatShiftDate(shift.work_date)}</h2>
            <p className={styles.detailSub}>
              {formatMinskTime(shift.started_at)} – {formatMinskTime(shift.closed_at)}
              {brig ? ' · ' + brig.name : ' · Свободный состав'}
            </p>
          </div>
          <div className={styles.detailHeadRight}>
            <span className={styles.sumPill}>{formatHours(shiftManHours(shift))} · сумма</span>
            {inDrawer && (
              <button type="button" className={styles.drawerClose} onClick={closeDrawer} aria-label="Закрыть">
                ✕
              </button>
            )}
          </div>
        </div>

        <div className={styles.summaryBlock}>
          <div className={base.summaryRow}>
            <span className={base.summaryKey}>Бригадир</span>
            <span className={base.summaryValGold}>★ {empFullName(brigadier)}</span>
          </div>
          <div className={base.summaryRow}>
            <span className={base.summaryKey}>Состав</span>
            <span className={base.summaryVal}>{pluralMasters(shift.members.length)}</span>
          </div>
          <div className={base.summaryRow}>
            <span className={base.summaryKey}>Паузы всего</span>
            <span className={base.summaryVal}>
              {shift.totalPausesMinutes > 0 ? formatDurationMinutes(shift.totalPausesMinutes) : 'Без пауз'}
            </span>
          </div>
        </div>

        <div className={styles.noteBox}>
          <div className={styles.noteHead}>
            <span className={styles.noteLabel}>Заметка</span>
            {!noteEditing && (
              <button type="button" className={styles.noteEditBtn} onClick={() => startEditNote(shift)}>
                {shift.note ? 'Изменить' : 'Добавить'}
              </button>
            )}
          </div>
          {noteEditing ? (
            <div className={styles.noteEditor}>
              <textarea
                className={styles.noteTextarea}
                value={noteDraft}
                maxLength={500}
                rows={3}
                autoFocus
                onChange={(e) => setNoteDraft(e.target.value)}
                aria-label="Заметка смены"
              />
              <div className={styles.noteActions}>
                <button
                  type="button"
                  className={styles.saveBtn}
                  disabled={savingNote}
                  onClick={() => void saveNote(shift.id)}
                >
                  Сохранить
                </button>
                <button
                  type="button"
                  className={styles.cancelBtn}
                  disabled={savingNote}
                  onClick={() => setNoteEditing(false)}
                >
                  Отмена
                </button>
              </div>
            </div>
          ) : (
            <p className={shift.note ? styles.noteBody : styles.noteEmpty}>{shift.note ?? 'Без заметки'}</p>
          )}
        </div>

        <div className={styles.members}>
          <div className={styles.membersTitle}>Участники и время</div>
          {shift.members.map((mem) => {
            const emp = empById.get(mem.employee_id);
            const isBrig = mem.employee_id === shift.brigadier_id;
            const manual = isManual(mem);
            const hrs = effectiveHours(mem);
            const timer = timerHours(mem);
            const editing = editingMemberId === mem.id;

            return (
              <div
                key={mem.id}
                className={[
                  isBrig ? styles.memberGold : styles.member,
                  editing ? styles.memberEditing : '',
                ].join(' ')}
              >
                <div className={styles.memberTop}>
                  <div className={styles.memberInfo}>
                    <EmployeeAvatar
                      firstName={emp?.first_name ?? '?'}
                      lastName={emp?.last_name ?? null}
                      avatarUrl={emp?.avatar_url ?? null}
                      tone={emp ? roleTone(emp.role) : 'master'}
                      size="sm"
                    />
                    <div className={styles.memberText}>
                      <span className={styles.memberName}>
                        {empFullName(emp)}
                        {isBrig ? <span className={styles.star}> ★</span> : null}
                      </span>
                      <span className={styles.memberMeta}>
                        {formatMinskTime(mem.started_at)} – {formatMinskTime(mem.ended_at)}
                      </span>
                    </div>
                  </div>

                  {editing ? (
                    <div className={styles.hoursEditor}>
                      <input
                        className={styles.hoursInput}
                        inputMode="decimal"
                        value={hoursDraft}
                        autoFocus
                        aria-label="Часы вручную"
                        disabled={savingHours}
                        onChange={(e) => {
                          setHoursDraft(e.target.value);
                          setHoursError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') submitHours(shift.id, mem.id);
                          if (e.key === 'Escape') setEditingMemberId(null);
                        }}
                      />
                      <span className={styles.hoursUnit}>ч</span>
                      <button
                        type="button"
                        className={styles.saveBtn}
                        disabled={savingHours}
                        onClick={() => submitHours(shift.id, mem.id)}
                      >
                        {savingHours && hoursPendingKind === 'save' ? 'Сохраняем...' : 'Сохранить'}
                      </button>
                      <button
                        type="button"
                        className={styles.cancelBtn}
                        disabled={savingHours}
                        onClick={() => setEditingMemberId(null)}
                      >
                        Отмена
                      </button>
                    </div>
                  ) : (
                    <div className={styles.memberRight}>
                      <span className={styles.memberHours}>{formatHours(hrs)}</span>
                      {manual && <span className={styles.manualBadge}>вручную</span>}
                      <button
                        type="button"
                        className={styles.pencilBtn}
                        aria-label={'Изменить часы: ' + empFullName(emp)}
                        onClick={() => startEditHours(mem.id, hrs)}
                      >
                        <PencilIcon />
                      </button>
                    </div>
                  )}
                </div>

                {editing && (
                  <div className={styles.timerLine}>
                    {hoursError ? (
                      <span className={styles.hoursError} role="alert">{hoursError}</span>
                    ) : (
                      <>
                        <span>По таймеру: {formatHours(timer)}</span>
                        <span className={styles.dotSep}>·</span>
                        <button
                          type="button"
                          className={styles.revertBtn}
                          disabled={savingHours}
                          onClick={() => {
                            if (manual) void saveHours(shift.id, mem.id, null);
                            else setEditingMemberId(null);
                          }}
                        >
                          {savingHours && hoursPendingKind === 'revert'
                            ? 'Возвращаем...'
                            : 'Вернуть по таймеру (' + formatHours(timer) + ')'}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  function renderEmpty(kind: 'shifts' | 'masters') {
    const title =
      filtersActive || period !== 'all'
        ? kind === 'shifts' && filtersActive
          ? 'Смен по выбранным фильтрам нет'
          : kind === 'masters' && filtersActive
            ? 'Мастеров по выбранным фильтрам нет'
            : 'За выбранный период закрытых смен нет'
        : 'Закрытых смен пока нет';
    return (
      <div className={styles.empty}>
        <div className={styles.emptyTitle}>{title}</div>
        <button type="button" className={styles.resetBtn} onClick={resetFilters}>
          Сбросить фильтры
        </button>
      </div>
    );
  }

  function renderMasters() {
    if (masters.rows.length === 0) return renderEmpty('masters');
    return (
      <div className={styles.mastersWrap}>
        <div className={styles.mastersTable} role="table" aria-label="Табель по мастерам">
          <div className={styles.mastersHead} role="row">
            <span role="columnheader">Мастер</span>
            <span role="columnheader" className={styles.num}>Смен</span>
            <span role="columnheader" className={styles.num}>Часы факт</span>
            <span role="columnheader" className={styles.num}>По графику</span>
            <span role="columnheader" className={styles.numRight}>Разница</span>
          </div>
          {masters.rows.map((r) => {
            const emp = empById.get(r.employeeId);
            const diffCls =
              r.diffHours === null
                ? styles.diffNone
                : r.diffHours >= 0
                  ? styles.diffPlus
                  : styles.diffMinus;
            return (
              <div key={r.employeeId} className={styles.mastersRow} role="row">
                <div className={styles.masterCell} role="cell">
                  <EmployeeAvatar
                    firstName={r.firstName}
                    lastName={r.lastName}
                    avatarUrl={r.avatarUrl}
                    tone={emp ? roleTone(emp.role) : 'master'}
                    size="sm"
                  />
                  <span className={styles.masterName}>
                    {empFullName({ first_name: r.firstName, last_name: r.lastName })}
                    {r.isBrigadier ? <span className={styles.star}> ★</span> : null}
                  </span>
                  {r.brigadeName && <span className={styles.brigadePill}>{r.brigadeName}</span>}
                </div>
                <div className={styles.metric} role="cell">
                  <span className={styles.metricLabel}>Смен</span>
                  <span className={styles.num}>{r.shifts}</span>
                </div>
                <div className={styles.metric} role="cell">
                  <span className={styles.metricLabel}>Часы факт</span>
                  <span className={styles.factCell}>
                    <span className={styles.num}>{formatHours(r.factHours)}</span>
                    {r.hasManualEdits && <span className={styles.manualBadge}>вручную</span>}
                  </span>
                </div>
                <div className={styles.metric} role="cell">
                  <span className={styles.metricLabel}>По графику</span>
                  <span className={styles.num}>{r.planHours === null ? '—' : formatHours(r.planHours)}</span>
                </div>
                <div className={[styles.metric, styles.metricRight].join(' ')} role="cell">
                  <span className={styles.metricLabel}>Разница</span>
                  <span className={diffCls}>{r.diffHours === null ? '—' : fmtSigned(r.diffHours)}</span>
                </div>
              </div>
            );
          })}
        </div>
        <div className={styles.mastersFoot}>
          Итого за {periodLabel(period)} · {masters.mastersCount} {pluralMastersWord(masters.mastersCount)} ·{' '}
          {formatHours(masters.totalFactHours)} факт
        </div>
      </div>
    );
  }

  const drawerShift =
    drawerOpen && activeDetail && visible.some((s) => s.id === activeDetail.id) ? activeDetail : null;

  return (
    <div className={styles.wrap}>
      <div className={styles.modeTabs} role="tablist" aria-label="Режим истории">
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === 'shifts'}
          className={viewMode === 'shifts' ? styles.modeOn : styles.mode}
          onClick={() => setViewMode('shifts')}
        >
          По сменам
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === 'masters'}
          className={viewMode === 'masters' ? styles.modeOn : styles.mode}
          onClick={() => setViewMode('masters')}
        >
          По мастерам
        </button>
      </div>

      <div className={styles.filters}>
        <div className={styles.periodGroup} role="tablist" aria-label="Период истории смен">
          {(
            [
              { id: '7', label: '7 дней' },
              { id: '30', label: '30 дней' },
              { id: 'all', label: 'Все' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={period === f.id}
              className={period === f.id ? styles.periodOn : styles.period}
              onClick={() => setPeriod(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className={styles.selects}>
          <select
            className={styles.select}
            value={brigadeFilter}
            aria-label="Бригада"
            onChange={(e) => setBrigadeFilter(e.target.value)}
          >
            <option value="all">Все бригады</option>
            {brigades.map((b) => (
              <option key={b.id} value={String(b.id)}>
                {b.name}
              </option>
            ))}
          </select>
          <select
            className={styles.select}
            value={masterFilter}
            aria-label="Мастер"
            onChange={(e) => setMasterFilter(e.target.value)}
          >
            <option value="all">Все мастера</option>
            {masterOptions.map((e) => (
              <option key={e.id} value={String(e.id)}>
                {empFullName(e)}
              </option>
            ))}
          </select>
        </div>

        <button type="button" className={styles.downloadBtn} onClick={handleDownload}>
          <DownloadIcon />
          <span>Скачать таблицу</span>
        </button>
      </div>

      {viewMode === 'masters' ? (
        renderMasters()
      ) : visible.length === 0 ? (
        renderEmpty('shifts')
      ) : (
        <div className={styles.layout}>
          <div className={styles.list}>
            {visible.map((s) => {
              const brig = s.brigade_id !== null ? brigadeById.get(s.brigade_id) : null;
              const brigadier = empById.get(s.brigadier_id);
              const isSelected = activeDetail?.id === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  className={isSelected ? styles.rowOn : styles.row}
                  onClick={() => handleRowClick(s.id)}
                >
                  <div className={styles.rowMain}>
                    <div className={styles.rowTop}>
                      <span className={styles.rowDate}>{formatShiftDate(s.work_date)}</span>
                      <span className={styles.rowTime}>
                        {formatMinskTime(s.started_at)} – {formatMinskTime(s.closed_at)}
                      </span>
                      {brig && <span className={styles.brigadePill}>{brig.name}</span>}
                    </div>
                    <div className={styles.rowSub}>
                      <span className={styles.rowBrig}>★ {empFullName(brigadier)}</span>
                      <span className={styles.dotSep}>·</span>
                      <span>{pluralMasters(s.members.length)}</span>
                      {shiftHasManualEdits(s) && (
                        <>
                          <span className={styles.dotSep}>·</span>
                          <span className={styles.manualHint}>правлено вручную</span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className={styles.rowRight}>
                    <span className={styles.rowHours}>
                      {formatHours(shiftManHours(s))} <span className={styles.rowSum}>· сумма</span>
                    </span>
                    <span className={styles.chevron} aria-hidden="true">›</span>
                  </div>
                </button>
              );
            })}
          </div>

          <aside className={styles.side}>{activeDetail ? renderDetail(activeDetail, false) : null}</aside>
        </div>
      )}

      {drawerShift && viewMode === 'shifts' && (
        <div className={styles.drawerOverlay} role="dialog" aria-modal="true" aria-label="Карточка смены">
          <button type="button" className={styles.drawerBackdrop} aria-label="Закрыть" onClick={closeDrawer} />
          <div className={styles.drawerPanel}>{renderDetail(drawerShift, true)}</div>
        </div>
      )}
    </div>
  );
}
