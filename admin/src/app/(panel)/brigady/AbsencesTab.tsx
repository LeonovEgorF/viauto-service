'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { EmployeeRecord } from '@/lib/employees-store';
import {
  ABSENCE_NOTE_MAX,
  ABSENCE_TYPES,
  ABSENCE_TYPE_LABELS,
  addDaysIso,
  bucketAbsencesForTab,
  defaultEndDateForType,
  formatAbsenceDateTrigger,
  formatAbsenceRowPeriod,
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

const EMPTY_TEXT: Record<AbsenceListFilter, string> = {
  current: 'Сейчас все сотрудники в строю',
  upcoming: 'Запланированных отсутствий нет',
  archive: 'Архив отсутствий пуст',
};

function fullName(emp: EmployeeRecord | undefined): string {
  if (!emp) return 'Сотрудник удалён';
  return [emp.first_name, emp.last_name].filter(Boolean).join(' ');
}

function TrashIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

export function AbsencesTab({ absences, onAbsencesChange, employees, todayDate }: AbsencesTabProps) {
  const [staffId, setStaffId] = useState<number | ''>('');
  const [type, setType] = useState<AbsenceType>('sick_leave');
  const [startDate, setStartDate] = useState(todayDate);
  const [endDate, setEndDate] = useState<string | null>(null);
  const [openEnded, setOpenEnded] = useState(true);
  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<AbsenceListFilter>('current');
  const [closingId, setClosingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const toast = useToast();

  const popoverRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const noteRef = useRef<HTMLInputElement | null>(null);

  const employeesById = useMemo(() => {
    const map = new Map<number, EmployeeRecord>();
    for (const e of employees) map.set(e.id, e);
    return map;
  }, [employees]);

  const selectableStaff = useMemo(() => {
    const list = employees.filter((e) => !e.is_disabled);
    // При редактировании записи отключённого сотрудника показываем его в списке.
    if (staffId !== '' && !list.some((e) => e.id === staffId)) {
      const current = employeesById.get(staffId);
      if (current) list.push(current);
    }
    return list;
  }, [employees, employeesById, staffId]);

  const buckets = useMemo(() => bucketAbsencesForTab(absences, todayDate), [absences, todayDate]);
  const rows = buckets[filter];

  useEffect(() => {
    if (!popoverOpen) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setPopoverOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPopoverOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [popoverOpen]);

  function resetForm() {
    setStaffId('');
    setType('sick_leave');
    setStartDate(todayDate);
    setEndDate(null);
    setOpenEnded(true);
    setNote('');
    setNoteOpen(false);
    setEditingId(null);
    setError(null);
    setPopoverOpen(false);
  }

  function changeType(next: AbsenceType) {
    if (next === type) return;
    setType(next);
    setError(null);
    if (next === 'sick_leave') {
      setOpenEnded(true);
      setEndDate(null);
    } else {
      setOpenEnded(false);
      setEndDate(defaultEndDateForType(next, startDate, endDate));
    }
  }

  function changeStart(next: string) {
    setStartDate(next);
    setError(null);
    if (!isValidIsoDate(next)) return;
    if (type === 'day_off' && (!endDate || endDate < next || endDate === startDate)) {
      setEndDate(next);
    } else if (endDate && endDate < next) {
      setEndDate(type === 'vacation' ? addDaysIso(next, 6) : next);
    }
  }

  function startEdit(a: StaffAbsence) {
    setEditingId(a.id);
    setStaffId(a.staff_id);
    setType(a.type);
    setStartDate(a.start_date);
    setEndDate(a.end_date);
    setOpenEnded(a.type === 'sick_leave' && a.end_date === null);
    setNote(a.note ?? '');
    setNoteOpen(Boolean(a.note));
    setError(null);
    setRowError(null);
    setConfirmDeleteId(null);
    setPopoverOpen(false);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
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
      setPopoverOpen(true);
      return;
    }
    if (type === 'sick_leave' && !openEnded && !endDate) {
      setError('Укажите дату окончания больничного или отметьте «Открытый больничный».');
      setPopoverOpen(true);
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
        : nextBuckets.upcoming.some((a) => a.staff_id === saved.staffId && a.start_date === saved.startDate)
          ? 'upcoming'
          : 'archive';
      setFilter(target);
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
      if (editingId === id) resetForm();
    } catch {
      setRowError('Не удалось удалить отсутствие. Попробуйте ещё раз.');
    } finally {
      setDeletingId(null);
    }
  }

  const triggerLabel = formatAbsenceDateTrigger(type, startDate, endDate, openEnded);
  const showEnd = !(type === 'sick_leave' && openEnded);

  return (
    <div className={styles.tab}>
      <section className={styles.formCard} aria-label={editingId ? 'Редактирование отсутствия' : 'Добавить отсутствие'}>
        {editingId && <div className={styles.editHint}>Редактирование записи</div>}
        <div className={styles.formRow}>
          <label className={styles.masterField}>
            <span className={styles.masterPrefix}>Мастер:</span>
            <select
              className={styles.masterSelect}
              value={staffId === '' ? '' : String(staffId)}
              onChange={(e) => {
                setStaffId(e.target.value ? Number(e.target.value) : '');
                setError(null);
              }}
              aria-label="Мастер"
            >
              <option value="">Выберите мастера</option>
              {selectableStaff.map((e) => (
                <option key={e.id} value={e.id}>
                  {fullName(e)}
                </option>
              ))}
            </select>
          </label>

          <div className={styles.typeSeg} role="radiogroup" aria-label="Тип отсутствия">
            {ABSENCE_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={type === t}
                className={type === t ? styles.typeBtnOn : styles.typeBtn}
                onClick={() => changeType(t)}
              >
                {ABSENCE_TYPE_LABELS[t]}
              </button>
            ))}
          </div>

          <div className={styles.dateWrap}>
            <button
              ref={triggerRef}
              type="button"
              className={popoverOpen ? styles.dateTriggerOn : styles.dateTrigger}
              aria-haspopup="dialog"
              aria-expanded={popoverOpen}
              onClick={() => setPopoverOpen((v) => !v)}
            >
              <span className={styles.dateTriggerText}>{triggerLabel}</span>
              <ChevronIcon />
            </button>
            {popoverOpen && (
              <div ref={popoverRef} className={styles.popover} role="dialog" aria-label="Даты отсутствия">
                <label className={styles.popField}>
                  <span className={styles.popLabel}>С</span>
                  <input
                    type="date"
                    className={styles.dateInput}
                    value={startDate}
                    onChange={(e) => changeStart(e.target.value)}
                  />
                </label>
                <label className={styles.popField}>
                  <span className={styles.popLabel}>По</span>
                  <input
                    type="date"
                    className={styles.dateInput}
                    value={showEnd ? endDate ?? '' : ''}
                    min={startDate || undefined}
                    disabled={!showEnd}
                    onChange={(e) => {
                      setEndDate(e.target.value || null);
                      setError(null);
                    }}
                  />
                </label>
                {type === 'sick_leave' && (
                  <label className={styles.checkRow}>
                    <input
                      type="checkbox"
                      checked={openEnded}
                      onChange={(e) => {
                        setOpenEnded(e.target.checked);
                        if (!e.target.checked && !endDate) setEndDate(startDate);
                        setError(null);
                      }}
                    />
                    <span>Открытый больничный (без даты окончания)</span>
                  </label>
                )}
                {type === 'day_off' && <p className={styles.popHint}>Если «По» не указано, отгул займёт один день.</p>}
                <button type="button" className={styles.popDone} onClick={() => setPopoverOpen(false)}>
                  Готово
                </button>
              </div>
            )}
          </div>

          <div className={styles.submitGroup}>
            <button type="button" className={styles.primaryBtn} onClick={() => void submit()} disabled={saving}>
              {saving ? 'Сохраняем...' : editingId ? 'Сохранить' : 'Добавить'}
            </button>
            {editingId && (
              <button type="button" className={styles.cancelBtn} onClick={resetForm} disabled={saving}>
                Отмена
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          className={styles.noteToggle}
          aria-expanded={noteOpen}
          onClick={() => {
            setNoteOpen((v) => !v);
            if (!noteOpen) setTimeout(() => noteRef.current?.focus(), 0);
          }}
        >
          {noteOpen ? 'Скрыть комментарий' : '+ Добавить комментарий'}
        </button>
        {noteOpen && (
          <input
            ref={noteRef}
            type="text"
            className={styles.noteInput}
            value={note}
            maxLength={ABSENCE_NOTE_MAX}
            placeholder="Комментарий, например: позвонил утром, открыл лист"
            onChange={(e) => setNote(e.target.value)}
            aria-label="Комментарий"
          />
        )}
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </section>

      <div className={styles.filters} role="tablist" aria-label="Фильтр отсутствий">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={filter === f.id}
            className={filter === f.id ? styles.filterOn : styles.filterBtn}
            onClick={() => {
              setFilter(f.id);
              setConfirmDeleteId(null);
            }}
          >
            <span>{f.label}</span>
            <span className={styles.filterCount}>{buckets[f.id].length}</span>
          </button>
        ))}
      </div>

      {rowError && (
        <p className={styles.error} role="alert">
          {rowError}
        </p>
      )}

      {rows.length === 0 ? (
        <p className={styles.empty}>{EMPTY_TEXT[filter]}</p>
      ) : (
        <ul className={styles.list}>
          {rows.map((a) => {
            const emp = employeesById.get(a.staff_id);
            const isOpenSick = a.type === 'sick_leave' && a.end_date === null;
            const reminder = longOpenSickLeaveReminder(a, todayDate);
            const confirming = confirmDeleteId === a.id;
            return (
              <li key={a.id} className={editingId === a.id ? styles.rowEditing : styles.row}>
                <div className={styles.rowMain}>
                  <EmployeeAvatar
                    firstName={emp?.first_name ?? '?'}
                    lastName={emp?.last_name ?? null}
                    avatarUrl={emp?.avatar_url ?? null}
                    tone={roleTone(emp?.role ?? 'мастер')}
                    size="row"
                  />
                  <div className={styles.rowText}>
                    <div className={styles.rowTop}>
                      <span className={styles.rowName}>{fullName(emp)}</span>
                      {emp && <span className={styles.rowRole}>{ROLE_LABELS[emp.role]}</span>}
                      <span className={styles.typeBadge}>{ABSENCE_TYPE_LABELS[a.type]}</span>
                    </div>
                    <div className={styles.rowMeta}>
                      <span>{formatAbsenceRowPeriod(a, todayDate)}</span>
                      {a.note && (
                        <>
                          <span className={styles.metaDot} aria-hidden="true">·</span>
                          <span className={styles.rowNote}>{a.note}</span>
                        </>
                      )}
                      {reminder && (
                        <>
                          <span className={styles.metaDot} aria-hidden="true">·</span>
                          <span className={styles.reminder}>{reminder}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className={styles.rowActions}>
                  {confirming ? (
                    <div className={styles.confirmBox}>
                      <span className={styles.confirmText}>Удалить запись?</span>
                      <button
                        type="button"
                        className={styles.confirmYes}
                        onClick={() => void remove(a.id)}
                        disabled={deletingId === a.id}
                      >
                        {deletingId === a.id ? 'Удаляем...' : 'Удалить'}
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
                  ) : (
                    <>
                      {isOpenSick && (
                        <button
                          type="button"
                          className={styles.closeSickBtn}
                          onClick={() => void closeSick(a.id)}
                          disabled={closingId === a.id}
                        >
                          {closingId === a.id ? 'Закрываем...' : 'Закрыть больничный'}
                        </button>
                      )}
                      <button
                        type="button"
                        className={styles.iconBtn}
                        title="Редактировать"
                        aria-label={'Редактировать отсутствие: ' + fullName(emp)}
                        onClick={() => startEdit(a)}
                      >
                        <EditIcon size={16} />
                      </button>
                      <button
                        type="button"
                        className={styles.iconBtnDanger}
                        title="Удалить"
                        aria-label={'Удалить отсутствие: ' + fullName(emp)}
                        onClick={() => setConfirmDeleteId(a.id)}
                      >
                        <TrashIcon />
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
