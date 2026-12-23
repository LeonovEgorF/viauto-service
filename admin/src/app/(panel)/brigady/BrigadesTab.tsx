'use client';

import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from 'react';
import { useToast } from '@/components/ToastProvider';
import type { AdminRole } from '@/lib/store';
import type { EmployeeRecord } from '@/lib/employees-store';
import type { BrigadeRecord } from '@/lib/brigades-store';
import {
  addMemberToBrigadeAction,
  createBrigadeAction,
  deleteBrigadeAction,
  moveMemberToBrigadeAction,
  removeMemberFromBrigadeAction,
  setBrigadeBrigadierAction,
  updateBrigadeAction,
} from './brigades-actions';
import { EmployeeAvatar } from './EmployeeAvatar';
import styles from './brigady.module.css';

interface BrigadesTabProps {
  brigades: BrigadeRecord[];
  employees: EmployeeRecord[];
  onShiftEmployeeIds: number[];
  onBrigadesChange: (next: BrigadeRecord[]) => void;
  createOpen: boolean;
  onCloseCreate: () => void;
  onOpenCreate: () => void;
  selectedProfileId: number | null;
  onSelectProfile: (id: number | null) => void;
  renderEmployeeProfile: (isMobile: boolean) => ReactNode;
  mobileBrigadeId: number | null;
  onOpenMobileBrigade: (id: number) => void;
  onCloseMobileBrigade: () => void;
  onMobileBrigadeDeleted: () => void;
}

const ROLE_LABELS: Record<AdminRole, string> = {
  мастер: 'Мастер',
  администратор: 'Админ',
  владелец: 'Владелец',
  суперадмин: 'Суперадмин',
};


function UsersTeamIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function CloseIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

function PencilIcon({ size = 13 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function TrashIcon({ size = 13 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  );
}




function ChevronRightIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

function ArrowLeftIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M19 12H5" />
      <path d="m12 19-7-7 7-7" />
    </svg>
  );
}

function ChevronIcon({ size = 16, expanded = false }: { size?: number; expanded?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ transform: expanded ? "rotate(90deg)" : "rotate(0deg)", transition: "transform 0.18s ease" }}
    >
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

function MoreDotsIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="19" cy="12" r="1.8" />
    </svg>
  );
}

function StarIcon({ size = 11 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12 3.4l2.5 5.3 5.8.6-4.4 3.9 1.3 5.7L12 15.9 6.8 18.9l1.3-5.7L3.7 9.3l5.8-.6L12 3.4z" />
    </svg>
  );
}

function roleTone(role: AdminRole): 'master' | 'admin' | 'owner' | 'super' {
  if (role === 'владелец') return 'owner';
  if (role === 'суперадмин') return 'super';
  if (role === 'администратор') return 'admin';
  return 'master';
}

function pluralMembers(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return n + ' участник';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return n + ' участника';
  return n + ' участников';
}

type OpenPopover =
  | { kind: 'memberMenu'; brigadeId: number; employeeId: number }
  | { kind: 'assign'; employeeId: number }
  | null;

export function BrigadesTab({
  brigades,
  employees,
  onShiftEmployeeIds,
  onBrigadesChange,
  createOpen,
  onCloseCreate,
  onOpenCreate,
  selectedProfileId,
  onSelectProfile,
  renderEmployeeProfile,
  mobileBrigadeId,
  onOpenMobileBrigade,
  onCloseMobileBrigade,
  onMobileBrigadeDeleted,
}: BrigadesTabProps) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  // Inline rename state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editNote, setEditNote] = useState('');

  // Inline delete confirm state
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // Quick "Add member to brigade" block inside card
  const [addingToBrigadeId, setAddingToBrigadeId] = useState<number | null>(null);


  // Custom popover menus (move between brigades / assign from free list)
  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  // Create brigade form state (in right side panel / mobile bottom sheet)
  const [newName, setNewName] = useState('');
  const [newNote, setNewNote] = useState('');
  const [newMemberIds, setNewMemberIds] = useState<number[]>([]);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    if (createOpen) {
      setNewName('');
      setNewNote('');
      setNewMemberIds([]);
      setCreateError(null);
      setOpenPopover(null);
    }
  }, [createOpen]);

  // Close create, popover or profile on Escape
  useEffect(() => {
    if (!createOpen && !openPopover && selectedProfileId === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (openPopover) {
        setOpenPopover(null);
      } else if (createOpen && !pending) {
        onCloseCreate();
      } else if (selectedProfileId !== null) {
        onSelectProfile(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [createOpen, openPopover, selectedProfileId, pending, onCloseCreate, onSelectProfile]);

  // Close popover on click outside
  useEffect(() => {
    if (!openPopover) return;
    const onDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setOpenPopover(null);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [openPopover]);

  const employeeMap = useMemo(() => {
    const map = new Map<number, EmployeeRecord>();
    for (const e of employees) map.set(e.id, e);
    return map;
  }, [employees]);

  const onShiftSet = useMemo(() => new Set(onShiftEmployeeIds), [onShiftEmployeeIds]);

  const brigadesByEmployee = useMemo(() => {
    const map = new Map<number, BrigadeRecord[]>();
    for (const b of brigades) {
      for (const empId of b.member_ids) {
        const list = map.get(empId) ?? [];
        list.push(b);
        map.set(empId, list);
      }
    }
    return map;
  }, [brigades]);

  const activeEmployees = useMemo(
    () =>
      employees
        .filter((e) => !e.is_disabled)
        .sort((a, b) => {
          const aMaster = a.role === 'мастер' ? 0 : 1;
          const bMaster = b.role === 'мастер' ? 0 : 1;
          if (aMaster !== bMaster) return aMaster - bMaster;
          const na = [a.first_name, a.last_name].filter(Boolean).join(' ');
          const nb = [b.first_name, b.last_name].filter(Boolean).join(' ');
          return na.localeCompare(nb, 'ru');
        }),
    [employees],
  );

  // Свободные активные сотрудники (не состоят ни в одной бригаде)
  const freeEmployees = useMemo(() => {
    const assigned = new Set<number>();
    for (const b of brigades) {
      for (const id of b.member_ids) assigned.add(id);
    }
    return activeEmployees.filter((e) => !assigned.has(e.id));
  }, [activeEmployees, brigades]);

  function toggleNewMember(id: number) {
    setNewMemberIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    const trimmed = newName.trim();
    if (trimmed.length < 2) {
      setCreateError('Введите название бригады (минимум 2 символа).');
      return;
    }

    startTransition(async () => {
      const res = await createBrigadeAction({
        name: trimmed,
        note: newNote.trim(),
        memberIds: newMemberIds,
        brigadierId: null,
      });
      if (!res.ok) {
        setCreateError(res.error);
        return;
      }
      const prevIds = new Set(brigades.map((x) => x.id));
      onBrigadesChange(res.brigades);
      const created = res.brigades.find((x) => !prevIds.has(x.id));
      onCloseCreate();
      if (created) {
        onOpenMobileBrigade(created.id);
      }
      toast.success('Бригада «' + trimmed + '» создана');
    });
  }

  function startRename(b: BrigadeRecord) {
    setEditingId(b.id);
    setEditName(b.name);
    setEditNote(b.note ?? '');
    setConfirmDeleteId(null);
    setOpenPopover(null);
  }

  function handleRenameSave(id: number) {
    if (pending) return;
    const trimmed = editName.trim();
    if (trimmed.length < 2) {
      toast.error('Название бригады: минимум 2 символа.');
      return;
    }
    startTransition(async () => {
      const res = await updateBrigadeAction(id, { name: trimmed, note: editNote.trim() });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      onBrigadesChange(res.brigades);
      setEditingId(null);
      toast.success('Бригада обновлена');
    });
  }

  function handleDelete(b: BrigadeRecord) {
    if (pending) return;
    startTransition(async () => {
      const res = await deleteBrigadeAction(b.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      onBrigadesChange(res.brigades);
      setConfirmDeleteId(null);
      if (mobileBrigadeId === b.id) {
        onMobileBrigadeDeleted();
      }
      toast.success('Бригада «' + b.name + '» удалена');
    });
  }

  function handleSetBrigadier(b: BrigadeRecord, employeeId: number | null) {
    if (pending) return;
    startTransition(async () => {
      const res = await setBrigadeBrigadierAction(b.id, employeeId);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      onBrigadesChange(res.brigades);
      if (employeeId === null) {
        toast.success('Роль бригадира снята');
      } else {
        const emp = employeeMap.get(employeeId);
        const name = emp ? [emp.first_name, emp.last_name].filter(Boolean).join(' ') : 'Сотрудник';
        toast.success(name + ' назначен бригадиром');
      }
    });
  }

  function handleAddMember(brigadeId: number, employeeId: number) {
    if (pending) return;
    setOpenPopover(null);
    startTransition(async () => {
      const res = await addMemberToBrigadeAction(brigadeId, employeeId);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      onBrigadesChange(res.brigades);
      const brigade = brigades.find((x) => x.id === brigadeId);
      toast.success(
        brigade ? 'Добавлен в «' + brigade.name + '»' : 'Сотрудник добавлен в бригаду',
      );
    });
  }

  function handleRemoveMember(b: BrigadeRecord, employeeId: number) {
    if (pending) return;
    setOpenPopover(null);
    startTransition(async () => {
      const res = await removeMemberFromBrigadeAction(b.id, employeeId);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      onBrigadesChange(res.brigades);
      toast.success('Убран из «' + b.name + '»');
    });
  }

  function handleMoveMember(fromBrigade: BrigadeRecord, toBrigadeId: number, employeeId: number) {
    if (pending || toBrigadeId === fromBrigade.id) return;
    setOpenPopover(null);
    startTransition(async () => {
      const res = await moveMemberToBrigadeAction(fromBrigade.id, toBrigadeId, employeeId);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      onBrigadesChange(res.brigades);
      const target = brigades.find((x) => x.id === toBrigadeId);
      toast.success(target ? 'Переведён в «' + target.name + '»' : 'Сотрудник переведён');
    });
  }

  function renderCreateBrigadeForm(isMobile: boolean) {
    return (
      <div className={styles.createPanel}>
        <div className={styles.createHead}>
          <div className={styles.createHeadMain}>
            <span className={styles.createHeadIcon} aria-hidden="true">
              <UsersTeamIcon size={20} />
            </span>
            <div className={styles.createHeadText}>
              <h2 id="create-brigade-title" className={styles.createTitle}>
                Новая бригада
              </h2>
              <p className={styles.createSub}>Название и состав участников</p>
            </div>
          </div>
          <button
            type="button"
            className={styles.createCloseBtn}
            aria-label="Закрыть"
            title="Закрыть"
            onClick={onCloseCreate}
            disabled={pending}
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <form className={styles.createForm} onSubmit={handleCreateSubmit} noValidate>
          <div className={styles.createBody}>
          <label className={styles.field}>
            <span className={styles.label}>
              Название <span className={styles.req}>*</span>
            </span>
            <input
              className={styles.input}
              type="text"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                setCreateError(null);
              }}
              placeholder="Например: Бригада 1"
              required
              autoFocus={!isMobile}
            />
          </label>

          <label className={styles.field}>
            <span className={styles.label}>Заметка (необязательно)</span>
            <input
              className={styles.input}
              type="text"
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder="Например: Утренняя смена или смена 2/2"
            />
          </label>

          <div className={styles.field + ' ' + styles.createCompose}>
            <div className={styles.sectionLabelRow}>
              <span className={styles.label}>Состав бригады</span>
              {newMemberIds.length > 0 && (
                <span className={styles.pickerCounter}>Выбрано: {newMemberIds.length}</span>
              )}
            </div>
            {activeEmployees.length === 0 ? (
              <span className={styles.roleHint}>
                Активных сотрудников пока нет. Вы сможете добавить их позже.
              </span>
            ) : (
              <div className={styles.memberPickerList}>
                {activeEmployees.map((emp) => {
                  const picked = newMemberIds.includes(emp.id);
                  const fullName = [emp.first_name, emp.last_name].filter(Boolean).join(' ');
                  const tone = roleTone(emp.role);
                  const empBrigades = brigadesByEmployee.get(emp.id) ?? [];
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      className={picked ? styles.pickerRowOn : styles.pickerRow}
                      onClick={() => toggleNewMember(emp.id)}
                      aria-pressed={picked}
                    >
                      <span className={styles.avatarWrap}>
                        <EmployeeAvatar
                          firstName={emp.first_name}
                          lastName={emp.last_name}
                          avatarUrl={emp.avatar_url}
                          tone={tone}
                          size="xs"
                          alt={fullName}
                        />
                        {onShiftSet.has(emp.id) && !emp.is_disabled && (
                          <span className={styles.onShiftDot} title="На смене" aria-label="На смене" />
                        )}
                      </span>
                      <span className={styles.pickerRowText}>
                        <span className={styles.pickerName}>{fullName}</span>
                        <span className={styles.pickerRole}>
                          {ROLE_LABELS[emp.role]}
                          {empBrigades.length > 0 && (
                            <span className={styles.pickerBrigadeNote}>
                              {' · уже в ' + empBrigades.map((x) => x.name).join(', ')}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className={picked ? styles.pickerCheckOn : styles.pickerCheck} aria-hidden="true">
                        {picked ? '✓' : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            <span className={styles.roleHint}>
              Бригадира можно назначить после создания с помощью переключателя в карточке.
            </span>
          </div>

          {createError && (
            <div className={styles.formErr} role="alert">
              {createError}
            </div>
          )}

          </div>

          <div className={styles.createFoot}>
            <button type="submit" className={styles.primaryBtn} disabled={pending}>
              {pending ? 'Создаём…' : 'Создать бригаду'}
            </button>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={onCloseCreate}
              disabled={pending}
            >
              Отмена
            </button>
          </div>
        </form>
      </div>
    );
  }

  function renderFullBrigadeCard(b: BrigadeRecord) {
                const members = b.member_ids
                  .map((id) => employeeMap.get(id))
                  .filter((e): e is EmployeeRecord => Boolean(e))
                  .sort((a, c) => {
                    const na = [a.first_name, a.last_name].filter(Boolean).join(' ');
                    const nc = [c.first_name, c.last_name].filter(Boolean).join(' ');
                    return na.localeCompare(nc, 'ru');
                  });

                const candidates = activeEmployees
                  .filter((e) => !b.member_ids.includes(e.id))
                  .sort((a, c) => {
                    const aFree = (brigadesByEmployee.get(a.id)?.length ?? 0) === 0 ? 0 : 1;
                    const cFree = (brigadesByEmployee.get(c.id)?.length ?? 0) === 0 ? 0 : 1;
                    if (aFree !== cFree) return aFree - cFree;
                    const na = [a.first_name, a.last_name].filter(Boolean).join(' ');
                    const nc = [c.first_name, c.last_name].filter(Boolean).join(' ');
                    return na.localeCompare(nc, 'ru');
                  });
                const otherBrigades = brigades.filter((x) => x.id !== b.id);
                const isEditing = editingId === b.id;
                const isConfirmDelete = confirmDeleteId === b.id;
                const isAdding = addingToBrigadeId === b.id;
                const hasPopoverInCard =
                  openPopover?.kind === 'memberMenu' && openPopover.brigadeId === b.id;
                const brigadier = b.brigadier_id
                  ? employeeMap.get(b.brigadier_id) ?? null
                  : null;

                const cardCls = [
                  styles.brigadeCard,
                  hasPopoverInCard ? styles.brigadeCardRaised : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                return (
                  <article key={b.id} className={cardCls}>
                    {isEditing ? (
                      <div className={styles.brigadeEditBox}>
                        <input
                          className={styles.input}
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          placeholder="Название бригады"
                          autoFocus
                        />
                        <input
                          className={styles.input}
                          type="text"
                          value={editNote}
                          onChange={(e) => setEditNote(e.target.value)}
                          placeholder="Короткая заметка (необязательно)"
                        />
                        <div className={styles.brigadeEditBtns}>
                          <button
                            type="button"
                            className={styles.secondaryBtn}
                            onClick={() => setEditingId(null)}
                            disabled={pending}
                          >
                            Отмена
                          </button>
                          <button
                            type="button"
                            className={styles.primaryBtn}
                            onClick={() => handleRenameSave(b.id)}
                            disabled={pending}
                          >
                            {pending ? 'Сохраняем…' : 'Сохранить'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className={styles.brigadeHead}>
                        <div className={styles.brigadeTitleBlock}>
                          <div className={styles.brigadeTitleRow}>
                            <h2 className={styles.brigadeName}>{b.name}</h2>
                            <span className={styles.brigadeCount}>
                              {pluralMembers(members.length)}
                            </span>
                            <span className={styles.brigadeHeadStatus}>
                              {b.brigadier_id !== null && members.length > 0 ? (
                                <span className={styles.readyBrigadeBadge}>
                                  <span className={styles.readyBrigadeDot} aria-hidden="true" />
                                  Готова к смене
                                </span>
                              ) : b.brigadier_id === null ? (
                                <span className={styles.needBrigadierBadge}>
                                  Нужен бригадир
                                </span>
                              ) : null}
                            </span>
                          </div>
                          {b.note && <p className={styles.brigadeNote}>{b.note}</p>}
                        </div>

                        <div className={styles.brigadeHeadActions + ' ' + styles.brigadeHeadActionsDesktop}>
                          <button
                            type="button"
                            className={styles.brigadeActionBtn}
                            aria-label="Изменить"
                            title="Изменить"
                            onClick={() => startRename(b)}
                            disabled={pending}
                          >
                            <PencilIcon size={13} />
                            <span className={styles.brigadeActionLabel}>Изменить</span>
                          </button>
                          <button
                            type="button"
                            className={styles.brigadeActionBtnDanger}
                            aria-label="Удалить"
                            title="Удалить"
                            onClick={() => {
                              setConfirmDeleteId(isConfirmDelete ? null : b.id);
                              setEditingId(null);
                              setOpenPopover(null);
                            }}
                            disabled={pending}
                          >
                            <TrashIcon size={13} />
                            <span className={styles.brigadeActionLabel}>Удалить</span>
                          </button>
                        </div>
                      </div>
                    )}

                    <div className={styles.brigadeBody}>
                    {isConfirmDelete && (
                      <div className={styles.deleteConfirmBox} role="alert">
                        <p className={styles.deleteConfirmText}>
                          Удалить бригаду «{b.name}»? Участники останутся в «Без бригады».
                        </p>
                        <div className={styles.deleteConfirmBtns}>
                          <button
                            type="button"
                            className={styles.deleteCancelBtn}
                            onClick={() => setConfirmDeleteId(null)}
                            disabled={pending}
                          >
                            Отмена
                          </button>
                          <button
                            type="button"
                            className={styles.deleteSubmitBtn}
                            onClick={() => handleDelete(b)}
                            disabled={pending}
                          >
                            {pending ? 'Удаляем…' : 'Удалить'}
                          </button>
                        </div>
                      </div>
                    )}

                    {members.length === 0 ? (
                      <div className={styles.brigadeEmptyMembers}>
                        В этой бригаде пока никого нет. Добавьте мастеров ниже или переведите из панели справа.
                      </div>
                    ) : (
                      <div className={styles.memberList}>
                        {members.map((emp) => {
                          const isBrigadier = b.brigadier_id === emp.id;
                          const isSelected = selectedProfileId === emp.id;
                          const fullName = [emp.first_name, emp.last_name].filter(Boolean).join(' ');
                          const tone = roleTone(emp.role);
                          const isMenuOpen =
                            openPopover?.kind === 'memberMenu' &&
                            openPopover.brigadeId === b.id &&
                            openPopover.employeeId === emp.id;

                          const rowCls = [
                            styles.memberRow,
                            isBrigadier ? styles.brigadeMemberRowBrigadier : '',
                            isSelected ? styles.memberRowSelected : '',
                          ]
                            .filter(Boolean)
                            .join(' ');

                          return (
                            <div key={emp.id} className={rowCls}>
                              <div
                                className={styles.memberLeftClickable}
                                role="button"
                                tabIndex={0}
                                aria-pressed={isSelected}
                                onClick={() => onSelectProfile(emp.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    onSelectProfile(emp.id);
                                  }
                                }}
                              >
                                <span className={styles.avatarWrap}>
                                  <EmployeeAvatar
                                    firstName={emp.first_name}
                                    lastName={emp.last_name}
                                    avatarUrl={emp.avatar_url}
                                    tone={tone}
                                    size="row"
                                    alt={fullName}
                                  />
                                  {onShiftSet.has(emp.id) && !emp.is_disabled && (
                                    <span
                                      className={styles.onShiftDot}
                                      title="На смене"
                                      aria-label="На смене"
                                    />
                                  )}
                                </span>
                                <div className={styles.memberInfo}>
                                  <div className={styles.nameRow}>
                                    <span className={styles.memberName}>{fullName}</span>
                                    {isBrigadier && (
                                      <span className={styles.brigadierBadge}>
                                        <StarIcon size={11} />
                                        Бригадир
                                      </span>
                                    )}
                                  </div>
                                  <span className={styles.memberSubRole}>
                                    {ROLE_LABELS[emp.role]} · {emp.phone}
                                  </span>
                                </div>
                              </div>

                              <div
                                className={styles.memberControls}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={isBrigadier}
                                  aria-label={
                                    isBrigadier
                                      ? 'Снять роль бригадира с ' + fullName
                                      : 'Назначить ' + fullName + ' бригадиром'
                                  }
                                  className={styles.switchBtn}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleSetBrigadier(b, isBrigadier ? null : emp.id);
                                  }}
                                  disabled={pending}
                                >
                                  <span
                                    className={
                                      isBrigadier ? styles.switchTrackOn : styles.switchTrack
                                    }
                                    aria-hidden="true"
                                  >
                                    <span className={styles.switchThumb} />
                                  </span>
                                  <span
                                    className={
                                      isBrigadier ? styles.switchLabelOn : styles.switchLabel
                                    }
                                  >
                                    Бригадир
                                  </span>
                                </button>

                                <div
                                  className={styles.popoverWrap}
                                  ref={isMenuOpen ? popoverRef : null}
                                >
                                  <button
                                    type="button"
                                    className={
                                      isMenuOpen
                                        ? styles.memberMoreBtnOn
                                        : styles.memberMoreBtn
                                    }
                                    title="Действия"
                                    aria-label={'Действия с ' + fullName}
                                    aria-haspopup="menu"
                                    aria-expanded={isMenuOpen}
                                    disabled={pending}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setOpenPopover(
                                        isMenuOpen
                                          ? null
                                          : {
                                              kind: 'memberMenu',
                                              brigadeId: b.id,
                                              employeeId: emp.id,
                                            },
                                      );
                                    }}
                                  >
                                    <MoreDotsIcon size={16} />
                                  </button>

                                  {isMenuOpen && (
                                    <div className={styles.popoverMenu} role="menu">
                                      {otherBrigades.length > 0 && (
                                        <>
                                          <div className={styles.popoverSectionLabel}>
                                            Перевести в…
                                          </div>
                                          {otherBrigades.map((target) => (
                                            <button
                                              key={target.id}
                                              type="button"
                                              role="menuitem"
                                              className={styles.popoverItem}
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                handleMoveMember(b, target.id, emp.id);
                                              }}
                                              disabled={pending}
                                            >
                                              <span>{target.name}</span>
                                              <span className={styles.popoverItemCount}>
                                                {target.member_ids.length}
                                              </span>
                                            </button>
                                          ))}
                                          <div className={styles.popoverDivider} role="separator" />
                                        </>
                                      )}
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className={styles.popoverItemDanger}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setOpenPopover(null);
                                          handleRemoveMember(b, emp.id);
                                        }}
                                        disabled={pending}
                                      >
                                        Убрать из бригады
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Блок «+ Добавить в бригаду» */}
                    <div className={styles.brigadeFoot}>
                      {isAdding ? (
                        <div className={styles.addMemberPanel}>
                          <div className={styles.addMemberHead}>
                            <span className={styles.addMemberTitle}>Добавить сотрудника</span>
                            <button
                              type="button"
                              className={styles.addMemberDoneBtn}
                              onClick={() => setAddingToBrigadeId(null)}
                            >
                              Готово
                            </button>
                          </div>

                          {candidates.length === 0 ? (
                            <div className={styles.addMemberEmpty}>
                              Все активные сотрудники уже в бригадах.
                            </div>
                          ) : (
                            <div className={styles.addCandidatesList}>
                              {candidates.map((emp) => {
                                const fullName = [emp.first_name, emp.last_name]
                                  .filter(Boolean)
                                  .join(' ');
                                const tone = roleTone(emp.role);
                                return (
                                  <div key={emp.id} className={styles.addCandidateRow}>
                                    <div className={styles.addCandidateInfo}>
                                      <span className={styles.avatarWrap}>
                                        <EmployeeAvatar
                                          firstName={emp.first_name}
                                          lastName={emp.last_name}
                                          avatarUrl={emp.avatar_url}
                                          tone={tone}
                                          size="xs"
                                          alt={fullName}
                                        />
                                        {onShiftSet.has(emp.id) && !emp.is_disabled && (
                                          <span
                                            className={styles.onShiftDot}
                                            title="На смене"
                                            aria-label="На смене"
                                          />
                                        )}
                                      </span>
                                      <div className={styles.addCandidateText}>
                                        <span className={styles.addCandidateName}>{fullName}</span>
                                        <span className={styles.addCandidateRole}>
                                          {ROLE_LABELS[emp.role]}
                                          {(brigadesByEmployee.get(emp.id)?.length ?? 0) > 0 && (
                                            <span className={styles.addCandidateBrigadeNote}>
                                              {' · в ' +
                                                (brigadesByEmployee.get(emp.id) ?? [])
                                                  .map((x) => x.name)
                                                  .join(', ')}
                                            </span>
                                          )}
                                        </span>
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      className={styles.addCandidateBtn}
                                      onClick={() => handleAddMember(b.id, emp.id)}
                                      disabled={pending}
                                    >
                                      + Добавить
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          className={styles.addMemberTrigger}
                          onClick={() => {
                            setAddingToBrigadeId(b.id);
                            setOpenPopover(null);
                          }}
                          disabled={pending || candidates.length === 0}
                        >
                          {candidates.length === 0
                            ? 'Все активные сотрудники уже в этой бригаде'
                            : '+ Добавить в бригаду'}
                        </button>
                      )}
                    </div>
                    </div>
                  </article>
                );
  }

  return (
    <>
      <div className={styles.layout}>
        {/* Слева (70%): карточки бригад */}
        <div className={styles.listPane}>
          {brigades.length === 0 ? (
            <div className={styles.emptyCard}>
              <div className={styles.emptyTitle}>Бригад пока нет</div>
              <p className={styles.emptyText}>
                Соберите постоянные составы мастеров и назначьте бригадира, чтобы быстрее планировать смены.
              </p>
              <button type="button" className={styles.addBtn} onClick={onOpenCreate}>
                Создать первую бригаду
              </button>
            </div>
          ) : (
            <>
              <div className={styles.brigadesDesktopOnly}>
                <div className={styles.brigadesGrid}>
                  {brigades.map((b) => renderFullBrigadeCard(b))}
                </div>
              </div>

              <div className={styles.brigadesMobileOnly}>
                {mobileBrigadeId === null ? (
                  <div className={styles.brigadesMobileList}>
                    {brigades.map((b) => {
                      const members = b.member_ids
                        .map((id) => employeeMap.get(id))
                        .filter((e): e is EmployeeRecord => Boolean(e));
                      const brigadier = b.brigadier_id
                        ? employeeMap.get(b.brigadier_id) ?? null
                        : null;
                      const stackMembers = members.slice(0, 4);
                      const stackExtra = Math.max(0, members.length - 4);
                      return (
                        <button
                          key={b.id}
                          type="button"
                          className={styles.brigadeMobileCard}
                          onClick={() => onOpenMobileBrigade(b.id)}
                        >
                          <div className={styles.brigadeMobileCardTop}>
                            <div className={styles.brigadeMobileCardTitle}>
                              <span className={styles.brigadeName}>{b.name}</span>
                              <span className={styles.brigadeCount}>
                                {pluralMembers(members.length)}
                              </span>
                            </div>
                            <ChevronRightIcon size={16} />
                          </div>
                          <div className={styles.brigadeMobileCardMeta}>
                            <div className={styles.brigadeCollapsedStatus}>
                              {b.brigadier_id !== null && members.length > 0 ? (
                                <span className={styles.readyBrigadeBadge}>
                                  <span className={styles.readyBrigadeDot} aria-hidden="true" />
                                  Готова к смене
                                </span>
                              ) : b.brigadier_id === null ? (
                                <span className={styles.needBrigadierBadge}>Нужен бригадир</span>
                              ) : null}
                              {brigadier && (
                                <span className={styles.brigadeCollapsedLeader}>
                                  {[brigadier.first_name, brigadier.last_name]
                                    .filter(Boolean)
                                    .join(' ')}
                                </span>
                              )}
                            </div>
                            {members.length > 0 && (
                              <div className={styles.avatarStack} aria-hidden="true">
                                {stackMembers.map((emp) => (
                                  <span key={emp.id} className={styles.avatarStackItem}>
                                    <EmployeeAvatar
                                      firstName={emp.first_name}
                                      lastName={emp.last_name}
                                      avatarUrl={emp.avatar_url}
                                      tone={roleTone(emp.role)}
                                      size="xs"
                                      alt=""
                                    />
                                  </span>
                                ))}
                                {stackExtra > 0 && (
                                  <span className={styles.avatarStackMore}>+{stackExtra}</span>
                                )}
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className={styles.brigadeMobileDetail}>
                    <div className={styles.brigadeMobileDetailBar}>
                      <button
                        type="button"
                        className={styles.brigadeBackBtn}
                        onClick={onCloseMobileBrigade}
                      >
                        <ArrowLeftIcon size={16} />
                        <span>Все бригады</span>
                      </button>
                      {(() => {
                        const active = brigades.find((x) => x.id === mobileBrigadeId) ?? null;
                        if (!active) return null;
                        const isConfirmDelete = confirmDeleteId === active.id;
                        return (
                          <div className={styles.brigadeHeadActions}>
                            <button
                              type="button"
                              className={styles.brigadeActionBtn}
                              aria-label="Изменить"
                              title="Изменить"
                              onClick={() => startRename(active)}
                              disabled={pending}
                            >
                              <PencilIcon size={13} />
                              <span className={styles.brigadeActionLabel}>Изменить</span>
                            </button>
                            <button
                              type="button"
                              className={styles.brigadeActionBtnDanger}
                              aria-label="Удалить"
                              title="Удалить"
                              onClick={() => {
                                setConfirmDeleteId(isConfirmDelete ? null : active.id);
                                setEditingId(null);
                                setOpenPopover(null);
                              }}
                              disabled={pending}
                            >
                              <TrashIcon size={13} />
                              <span className={styles.brigadeActionLabel}>Удалить</span>
                            </button>
                          </div>
                        );
                      })()}
                    </div>
                    {(() => {
                      const active = brigades.find((x) => x.id === mobileBrigadeId) ?? null;
                      if (!active) {
                        return (
                          <div className={styles.emptyCard}>
                            <div className={styles.emptyTitle}>Бригада не найдена</div>
                            <button
                              type="button"
                              className={styles.addBtn}
                              onClick={onCloseMobileBrigade}
                            >
                              К списку бригад
                            </button>
                          </div>
                        );
                      }
                      return renderFullBrigadeCard(active);
                    })()}
                  </div>
                )}
              </div>
            </>

          )}
        </div>

        {/* Справа (30% на десктопе): «Новая бригада», профиль сотрудника или «Без бригады» */}
        <aside
          className={
            [
              styles.freePane,
              createOpen ? styles.profilePaneCreate : '',
              selectedProfileId !== null ? styles.freePaneProfile : '',
              mobileBrigadeId !== null ? styles.freePaneHiddenMobileDetail : '',
            ]
              .filter(Boolean)
              .join(' ')
          }
          aria-label={
            createOpen
              ? 'Новая бригада'
              : selectedProfileId !== null
                ? 'Профиль сотрудника'
                : 'Сотрудники без бригады'
          }
        >
          {createOpen ? (
            renderCreateBrigadeForm(false)
          ) : selectedProfileId !== null ? (
            renderEmployeeProfile(false)
          ) : (
            <>
              <div className={styles.freePaneHead}>
                <div>
                  <h2 className={styles.freePaneTitle}>Без бригады</h2>
                  <p className={styles.freePaneSub}>
                    {freeEmployees.length === 0
                      ? 'Все активные сотрудники распределены'
                      : 'Можно назначить в любую бригаду'}
                  </p>
                </div>
                <span className={styles.freePaneCount}>{freeEmployees.length}</span>
              </div>

              {freeEmployees.length === 0 ? (
                <div className={styles.freeEmpty}>
                  Свободных сотрудников сейчас нет.
                </div>
              ) : (
                <div className={styles.freeList}>
                  {freeEmployees.map((emp) => {
                    const fullName = [emp.first_name, emp.last_name].filter(Boolean).join(' ');
                    const tone = roleTone(emp.role);
                    const isSelected = selectedProfileId === emp.id;
                    const isAssignOpen =
                      openPopover?.kind === 'assign' && openPopover.employeeId === emp.id;

                    const freeRowCls = [
                      styles.freeRowClean,
                      isAssignOpen ? styles.freeRowRaised : '',
                      isSelected ? styles.freeRowSelected : '',
                    ]
                      .filter(Boolean)
                      .join(' ');

                    return (
                      <div key={emp.id} className={freeRowCls}>
                        <div
                          className={styles.freeRowInfoClickable}
                          role="button"
                          tabIndex={0}
                          aria-pressed={isSelected}
                          onClick={() => onSelectProfile(emp.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onSelectProfile(emp.id);
                            }
                          }}
                        >
                          <span className={styles.avatarWrap}>
                            <EmployeeAvatar
                              firstName={emp.first_name}
                              lastName={emp.last_name}
                              avatarUrl={emp.avatar_url}
                              tone={tone}
                              size="row"
                              alt={fullName}
                            />
                            {onShiftSet.has(emp.id) && !emp.is_disabled && (
                              <span
                                className={styles.onShiftDot}
                                title="На смене"
                                aria-label="На смене"
                              />
                            )}
                          </span>
                          <div className={styles.freeRowText}>
                            <span className={styles.freeRowName}>{fullName}</span>
                            <span className={styles.freeRowRole}>{ROLE_LABELS[emp.role]}</span>
                          </div>
                        </div>

                        {brigades.length === 0 ? (
                          <span className={styles.freeNoBrigadeHint}>Сначала создайте бригаду</span>
                        ) : brigades.length === 1 ? (
                          <button
                            type="button"
                            className={styles.assignBtn}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAddMember(brigades[0].id, emp.id);
                            }}
                            disabled={pending}
                          >
                            + В бригаду
                          </button>
                        ) : (
                          <div
                            className={styles.popoverWrap}
                            ref={isAssignOpen ? popoverRef : null}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              className={isAssignOpen ? styles.assignBtnOn : styles.assignBtn}
                              aria-haspopup="menu"
                              aria-expanded={isAssignOpen}
                              disabled={pending}
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenPopover(
                                  isAssignOpen ? null : { kind: 'assign', employeeId: emp.id },
                                );
                              }}
                            >
                              <span>+ В бригаду</span>
                              <span className={styles.caret} aria-hidden="true">▾</span>
                            </button>

                            {isAssignOpen && (
                              <div className={styles.popoverMenu} role="menu">
                                {brigades.map((b) => (
                                  <button
                                    key={b.id}
                                    type="button"
                                    role="menuitem"
                                    className={styles.popoverItem}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleAddMember(b.id, emp.id);
                                    }}
                                    disabled={pending}
                                  >
                                    <span>{b.name}</span>
                                    <span className={styles.popoverItemCount}>
                                      {b.member_ids.length}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </aside>
      </div>

      {/* Мобильный Bottom Sheet создания бригады (<= 980px) */}
      {createOpen && (
        <div
          className={styles.mobileSheetOverlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-brigade-title"
        >
          <button
            type="button"
            className={styles.backdrop}
            aria-label="Закрыть создание бригады"
            onClick={() => !pending && onCloseCreate()}
          />
          <div className={styles.mobileSheet + ' ' + styles.mobileSheetCreate}>
            <div className={styles.handle} aria-hidden="true" />
            {renderCreateBrigadeForm(true)}
          </div>
        </div>
      )}

      {/* Мобильный Bottom Sheet профиля сотрудника (<= 980px) */}
      {!createOpen && selectedProfileId !== null && (
        <div
          className={styles.mobileSheetOverlay}
          role="dialog"
          aria-modal="true"
          aria-label="Профиль сотрудника"
        >
          <button
            type="button"
            className={styles.backdrop}
            aria-label="Закрыть профиль"
            onClick={() => onSelectProfile(null)}
          />
          <div className={styles.mobileSheet}>
            <div className={styles.handle} aria-hidden="true" />
            {renderEmployeeProfile(true)}
          </div>
        </div>
      )}
    </>
  );
}
