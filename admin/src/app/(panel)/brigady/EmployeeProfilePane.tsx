'use client';

import absenceUiStyles from '@/components/absence-ui.module.css';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useToast } from '@/components/ToastProvider';
import type {
  EmployeeField,
  EmployeeHistory,
  EmployeeRecord,
  ShiftHistoryItem,
} from '@/lib/employees-store';
import type { BrigadeRecord } from '@/lib/brigades-store';
import {
  ensureEmployeeInviteTokenAction,
  removeEmployeeAvatarAction,
  toggleEmployeeDisabledAction,
  updateEmployeeAction,
  uploadEmployeeAvatarAction,
} from './actions';
import {
  addMemberToBrigadeAction,
  removeMemberFromBrigadeAction,
} from './brigades-actions';
import { EmployeeAvatar } from './EmployeeAvatar';
import {
  ROLE_GENITIVE,
  ROLE_LABELS,
  ROLE_OPTIONS,
  buildTelegramUrl,
  formatHours,
  formatMinskTime,
  formatShiftDate,
  makeEditState,
  pluralPauses,
  prepareAvatarFile,
  readinessScore,
  roleTone,
  telHref,
  type EditFormState,
} from './brigady-helpers';
import {
  CameraIcon,
  CheckIcon,
  ChevronsRightIcon,
  CloseIcon,
  EditIcon,
  MoreDotsIcon,
  PhoneIcon,
  TelegramIcon,
} from './brigady-icons';
import styles from './brigady.module.css';

function inputCls(hasError?: string): string {
  return hasError ? styles.inputError : styles.input;
}

export interface EmployeeProfilePaneProps {
  employee: EmployeeRecord | null;
  currentAdminId: number;
  brigades: BrigadeRecord[];
  empBrigades: BrigadeRecord[];
  isOnShift: boolean;
  isMobileSheet: boolean;
  editingInline: boolean;
  onEditingInlineChange: (v: boolean) => void;
  history: EmployeeHistory | null;
  isHistoryLoading: boolean;
  historyError: string | null;
  onRetryHistory: (empId: number) => void;
  onEmployeeUpdated: (emp: EmployeeRecord) => void;
  onBrigadesUpdated: (next: BrigadeRecord[]) => void;
  onCollapse?: () => void;
  onCloseMobileSheet?: () => void;
  onClose?: () => void;
  closeLabel?: string;
  /** Текущее отсутствие сотрудника (компактный бейдж). */
  absenceBadge?: string | null;
  /** Переход на таб «Отсутствия». */
  onOpenAbsences?: () => void;
}

export function EmployeeProfilePane({
  employee,
  currentAdminId,
  brigades,
  empBrigades,
  isOnShift,
  isMobileSheet,
  editingInline,
  onEditingInlineChange,
  history,
  isHistoryLoading,
  historyError,
  onRetryHistory,
  onEmployeeUpdated,
  onBrigadesUpdated,
  onCollapse,
  onCloseMobileSheet,
  onClose,
  closeLabel,
  absenceBadge = null,
  onOpenAbsences,
}: EmployeeProfilePaneProps) {
  const toast = useToast();
  const [editForm, setEditForm] = useState<EditFormState | null>(() =>
    employee ? makeEditState(employee) : null,
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [inlineConfirmDisable, setInlineConfirmDisable] = useState(false);
  const [invitePending, setInvitePending] = useState(false);
  const [avatarPending, setAvatarPending] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const employeeRef = useRef(employee);
  employeeRef.current = employee;
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const current = employeeRef.current;
    if (!current) {
      setEditForm(null);
      return;
    }
    setEditForm(makeEditState(current));
    setMenuOpen(false);
    setInlineConfirmDisable(false);
  }, [employee?.id]);

  useEffect(() => {
    const current = employeeRef.current;
    if (current && !editingInline) {
      setEditForm(makeEditState(current));
    }
  }, [
    employee?.first_name,
    employee?.last_name,
    employee?.phone,
    employee?.role,
    employee?.email,
    employee?.telegram_username,
    editingInline,
  ]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  function updateEditField<K extends keyof EditFormState>(key: K, value: EditFormState[K]) {
    setEditForm((prev) => {
      if (!prev) return prev;
      const nextErrors = { ...prev.fieldErrors };
      if (key in nextErrors) delete nextErrors[key as EmployeeField];
      return { ...prev, [key]: value, error: null, fieldErrors: nextErrors };
    });
  }

  function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editForm || !employee || pending) return;
    const snap = editForm;

    startTransition(async () => {
      const res = await updateEmployeeAction(employee.id, {
        first_name: snap.first_name,
        last_name: snap.last_name,
        phone: snap.phone,
        role: snap.role,
        email: snap.email,
        telegram_username: snap.telegram_username,
      });

      if (!res.ok) {
        setEditForm((prev) =>
          prev
            ? { ...prev, error: res.error, fieldErrors: res.fieldErrors ?? {} }
            : prev,
        );
        return;
      }

      onEmployeeUpdated(res.employee);
      setEditForm(makeEditState(res.employee));
      onEditingInlineChange(false);
      const fullName = [res.employee.first_name, res.employee.last_name].filter(Boolean).join(' ');
      toast.success('Данные ' + fullName + ' сохранены');
    });
  }

  function handleToggleDisabled(emp: EmployeeRecord, nextDisabled: boolean) {
    if (pending) return;
    startTransition(async () => {
      const res = await toggleEmployeeDisabledAction(emp.id, nextDisabled);
      if (!res.ok) {
        toast.error(res.error);
        setInlineConfirmDisable(false);
        return;
      }
      onEmployeeUpdated(res.employee);
      setInlineConfirmDisable(false);
      setMenuOpen(false);
      const fullName = [res.employee.first_name, res.employee.last_name].filter(Boolean).join(' ');
      toast.success(
        nextDisabled ? fullName + ' отключён' : fullName + ' возвращён в штат',
      );
    });
  }

  function handleAddEmployeeToBrigade(emp: EmployeeRecord, brigadeId: number) {
    if (pending || !brigadeId) return;
    startTransition(async () => {
      const res = await addMemberToBrigadeAction(brigadeId, emp.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      onBrigadesUpdated(res.brigades);
      const targetName = res.brigades.find((b) => b.id === brigadeId)?.name ?? 'бригаду';
      toast.success('Добавлен в «' + targetName + '»');
    });
  }

  function handleRemoveEmployeeFromBrigade(emp: EmployeeRecord, brigadeId: number) {
    if (pending) return;
    const targetName = brigades.find((b) => b.id === brigadeId)?.name ?? 'бригады';
    startTransition(async () => {
      const res = await removeMemberFromBrigadeAction(brigadeId, emp.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      onBrigadesUpdated(res.brigades);
      toast.success('Убран из «' + targetName + '»');
    });
  }

  async function handleInviteToBot(emp: EmployeeRecord) {
    if (invitePending) return;
    setInvitePending(true);
    try {
      const res = await ensureEmployeeInviteTokenAction(emp.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const message = 'Привет! Код для подключения к боту ВиАвто: ' + res.token;
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(message);
        toast.success('Приглашение скопировано, можно отправить мастеру в Telegram');
      } else {
        toast.info('Код приглашения: ' + res.token);
      }
    } catch {
      toast.error('Не удалось скопировать приглашение');
    } finally {
      setInvitePending(false);
    }
  }

  async function handleAvatarFileChange(
    emp: EmployeeRecord,
    e: React.ChangeEvent<HTMLInputElement>,
  ) {
    const rawFile = e.target.files?.[0];
    e.target.value = '';
    if (!rawFile || avatarPending) return;

    if (!rawFile.type.startsWith('image/')) {
      toast.error('Выберите изображение (JPG, PNG или WebP)');
      return;
    }

    setAvatarPending(true);
    try {
      const prepared = await prepareAvatarFile(rawFile);
      const fd = new FormData();
      fd.set('employeeId', String(emp.id));
      fd.set('file', prepared);

      const res = await uploadEmployeeAvatarAction(fd);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      onEmployeeUpdated(res.employee);
      toast.success('Фото сотрудника обновлено');
    } catch {
      toast.error('Не удалось обработать или загрузить фото');
    } finally {
      setAvatarPending(false);
    }
  }

  async function handleRemoveAvatar(emp: EmployeeRecord) {
    if (avatarPending) return;
    setMenuOpen(false);
    setAvatarPending(true);
    try {
      const res = await removeEmployeeAvatarAction(emp.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      onEmployeeUpdated(res.employee);
      toast.success('Фото удалено');
    } catch {
      toast.error('Не удалось удалить фото');
    } finally {
      setAvatarPending(false);
    }
  }

  if (!employee) {
    return (
      <div className={styles.profileEmpty}>
        Выберите сотрудника слева, чтобы посмотреть его профиль и историю смен.
      </div>
    );
  }

  const emp = employee;
  const isSelf = emp.id === currentAdminId;
  const fullName = [emp.first_name, emp.last_name].filter(Boolean).join(' ');
  const tone = roleTone(emp.role);
  const tgUrl = buildTelegramUrl(emp);
  const hist = history;
  const isHistLoading = isHistoryLoading && !hist;
  const availableBrigades = brigades.filter((b) => !b.member_ids.includes(emp.id));
  const ready = readinessScore(emp);
  const editRoleOption = editForm
    ? ROLE_OPTIONS.find((r) => r.value === editForm.role)
    : null;

  return (
    <>
      <div className={styles.profileTopBar}>
        <div className={styles.headIconGroup}>
          <button
            type="button"
            className={editingInline ? styles.headIconBtnOn : styles.headIconBtn}
            title={editingInline ? 'Закрыть редактирование' : 'Редактировать'}
            aria-label="Редактировать"
            aria-pressed={editingInline}
            onClick={() => {
              setMenuOpen(false);
              setInlineConfirmDisable(false);
              if (editingInline) {
                setEditForm(makeEditState(emp));
                onEditingInlineChange(false);
              } else {
                setEditForm(makeEditState(emp));
                onEditingInlineChange(true);
              }
            }}
          >
            <EditIcon size={15} />
          </button>

          <div className={styles.menuWrap} ref={menuRef}>
            <button
              type="button"
              className={menuOpen ? styles.headIconBtnOn : styles.headIconBtn}
              title="Действия"
              aria-label="Действия"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              onClick={() => setMenuOpen((v) => !v)}
            >
              <MoreDotsIcon size={16} />
            </button>

            {menuOpen && (
              <div className={styles.menuDropdown} role="menu">
                {emp.avatar_url && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      className={styles.menuItemNeutral}
                      onClick={() => void handleRemoveAvatar(emp)}
                      disabled={avatarPending}
                    >
                      Удалить фото
                    </button>
                    <div className={styles.menuDivider} role="separator" />
                  </>
                )}
                {isSelf ? (
                  <div className={styles.menuItemDisabled} role="menuitem" aria-disabled="true">
                    Нельзя отключить себя
                  </div>
                ) : emp.is_disabled ? (
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.menuItemRestore}
                    onClick={() => handleToggleDisabled(emp, false)}
                    disabled={pending}
                  >
                    Вернуть в штат
                  </button>
                ) : (
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.menuItemDanger}
                    onClick={() => {
                      setMenuOpen(false);
                      onEditingInlineChange(false);
                      setInlineConfirmDisable(true);
                    }}
                  >
                    Убрать в архив
                  </button>
                )}
              </div>
            )}
          </div>

          {onClose ? (
            <button
              type="button"
              className={styles.headIconBtn}
              title={closeLabel ?? 'Закрыть'}
              aria-label={closeLabel ?? 'Закрыть профиль'}
              onClick={onClose}
            >
              <CloseIcon size={16} />
            </button>
          ) : isMobileSheet ? (
            <button
              type="button"
              className={styles.headIconBtn}
              title="Закрыть"
              aria-label="Закрыть профиль"
              onClick={() => onCloseMobileSheet?.()}
            >
              <CloseIcon size={16} />
            </button>
          ) : (
            <button
              type="button"
              className={styles.headIconBtn}
              title="Свернуть панель профиля"
              aria-label="Свернуть панель профиля"
              onClick={() => onCollapse?.()}
            >
              <ChevronsRightIcon size={16} />
            </button>
          )}
        </div>
      </div>

      <div className={styles.profileHero}>
        <div className={styles.avatarUploadWrap}>
          <button
            type="button"
            className={styles.avatarUploadBtn}
            onClick={() => avatarInputRef.current?.click()}
            disabled={avatarPending}
            title={emp.avatar_url ? 'Заменить фото' : 'Загрузить фото'}
            aria-label={emp.avatar_url ? 'Заменить фото сотрудника' : 'Загрузить фото сотрудника'}
          >
            <EmployeeAvatar
              firstName={emp.first_name}
              lastName={emp.last_name}
              avatarUrl={emp.avatar_url}
              tone={tone}
              size="xl"
              alt={fullName}
            />
            {avatarPending && (
              <span className={styles.avatarUploadingOverlay} aria-hidden="true">
                …
              </span>
            )}
            <span className={styles.avatarCamBadge} aria-hidden="true">
              <CameraIcon size={13} />
            </span>
          </button>
          {isOnShift && !emp.is_disabled && (
            <span
              className={styles.onShiftDotXl}
              title="На смене"
              aria-label="На смене"
            />
          )}
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/*"
            className={styles.visuallyHidden}
            onChange={(e) => void handleAvatarFileChange(emp, e)}
          />
        </div>

        <h2 className={styles.profileTitleCentered}>{fullName}</h2>

        <div className={styles.profileBadgesRow}>
          <span className={styles.roleBadge} data-tone={tone}>
            {ROLE_LABELS[emp.role]}
          </span>
          {isSelf && <span className={styles.selfBadge}>Вы</span>}
          {isOnShift && !emp.is_disabled ? (
            <span className={styles.onShiftBadge}>
              <span className={styles.onShiftChipDot} aria-hidden="true" />
              На смене
            </span>
          ) : (
            <span className={styles.offShiftBadge}>Не на смене</span>
          )}
          {emp.is_disabled && (
            <span className={styles.disabledBadge}>Отключён</span>
          )}
        </div>

        {(absenceBadge || onOpenAbsences) && (
          <div className={styles.profileAbsenceRow}>
            {absenceBadge && <span className={absenceUiStyles.reasonBadge}>{absenceBadge}</span>}
            {onOpenAbsences && (
              <button type="button" className={styles.profileAbsenceLink} onClick={onOpenAbsences}>
                Отсутствия →
              </button>
            )}
          </div>
        )}

        <div className={styles.profileContactsCentered}>
          <span className={styles.profilePhoneCentered}>{emp.phone}</span>
          {emp.telegram_username && (
            <span className={styles.profileTgCentered}>@{emp.telegram_username}</span>
          )}
        </div>
      </div>

      {/* Компактное inline-подтверждение отключения вверху панели */}
      {inlineConfirmDisable && !isSelf && (
        <div className={styles.inlineConfirm}>
          <p className={styles.inlineConfirmText}>
Убрать в архив: {ROLE_GENITIVE[emp.role]} {fullName}? История смен сохранится, но в новые смены он не попадёт.
          </p>
          <div className={styles.inlineConfirmActions}>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => setInlineConfirmDisable(false)}
              disabled={pending}
            >
              Отмена
            </button>
            <button
              type="button"
              className={styles.dangerBtn}
              onClick={() => handleToggleDisabled(emp, true)}
              disabled={pending}
            >
              {pending ? 'Убираем…' : 'Да, убрать в архив'}
            </button>
          </div>
        </div>
      )}

      {editingInline && editForm ? (
        <form className={styles.form} onSubmit={handleEditSubmit} noValidate>
          <div className={styles.formRow2}>
            <label className={styles.field}>
              <span className={styles.label}>
                Имя <span className={styles.req}>*</span>
              </span>
              <input
                className={inputCls(editForm.fieldErrors.first_name)}
                type="text"
                value={editForm.first_name}
                onChange={(e) => updateEditField('first_name', e.target.value)}
                placeholder="Иван"
                required
                autoFocus
              />
              {editForm.fieldErrors.first_name && (
                <span className={styles.fieldErr}>{editForm.fieldErrors.first_name}</span>
              )}
            </label>

            <label className={styles.field}>
              <span className={styles.label}>Фамилия</span>
              <input
                className={inputCls(editForm.fieldErrors.last_name)}
                type="text"
                value={editForm.last_name}
                onChange={(e) => updateEditField('last_name', e.target.value)}
                placeholder="Петров"
              />
              {editForm.fieldErrors.last_name && (
                <span className={styles.fieldErr}>{editForm.fieldErrors.last_name}</span>
              )}
            </label>
          </div>

          <label className={styles.field}>
            <span className={styles.label}>
              Телефон <span className={styles.req}>*</span>
            </span>
            <input
              className={inputCls(editForm.fieldErrors.phone)}
              type="tel"
              inputMode="tel"
              value={editForm.phone}
              onChange={(e) => updateEditField('phone', e.target.value)}
              placeholder="+375 29 123-45-67"
              required
            />
            {editForm.fieldErrors.phone && (
              <span className={styles.fieldErr}>{editForm.fieldErrors.phone}</span>
            )}
          </label>

          <label className={styles.field}>
            <span className={styles.label}>Telegram (@ник)</span>
            <input
              className={inputCls(editForm.fieldErrors.telegram_username)}
              type="text"
              value={editForm.telegram_username}
              onChange={(e) => updateEditField('telegram_username', e.target.value)}
              placeholder="@ivan_master"
              autoCapitalize="none"
              autoCorrect="off"
            />
            {editForm.fieldErrors.telegram_username ? (
              <span className={styles.fieldErr}>{editForm.fieldErrors.telegram_username}</span>
            ) : (
              <span className={styles.roleHint}>
                Если пусто, кнопка «Написать» откроет чат по номеру телефона.
              </span>
            )}
          </label>

          <label className={styles.field}>
            <span className={styles.label}>Email (необязательно)</span>
            <input
              className={inputCls(editForm.fieldErrors.email)}
              type="email"
              inputMode="email"
              value={editForm.email}
              onChange={(e) => updateEditField('email', e.target.value)}
              placeholder="name@example.com"
            />
            {editForm.fieldErrors.email && (
              <span className={styles.fieldErr}>{editForm.fieldErrors.email}</span>
            )}
          </label>

          <div className={styles.field}>
            <span className={styles.label}>
              Роль <span className={styles.req}>*</span>
            </span>
            {editForm.role === 'суперадмин' && (
              <div className={styles.superadminNote}>
                Текущая роль: <strong>Суперадмин</strong>. Можно оставить или выбрать роль ниже.
              </div>
            )}
            <div className={styles.roleGrid} role="radiogroup" aria-label="Роль сотрудника">
              {ROLE_OPTIONS.map((opt) => {
                const selected = editForm.role === opt.value;
                const lockedSelf = isSelf && opt.value === 'мастер';
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={lockedSelf}
                    className={selected ? styles.roleTileOn : styles.roleTile}
                    onClick={() => updateEditField('role', opt.value)}
                  >
                    {opt.title}
                  </button>
                );
              })}
            </div>
            {editForm.fieldErrors.role ? (
              <span className={styles.fieldErr}>{editForm.fieldErrors.role}</span>
            ) : (
              <span className={styles.roleHint}>
                {isSelf
                  ? 'Свою роль нельзя понизить до мастера, чтобы не потерять доступ в админку.'
                  : editRoleOption?.hint ?? 'Полный технический доступ ко всем разделам.'}
              </span>
            )}
          </div>

          {editForm.error && Object.keys(editForm.fieldErrors).length === 0 && (
            <div className={styles.formErr} role="alert">
              {editForm.error}
            </div>
          )}

          <div className={styles.inlineEditFoot}>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => {
                setEditForm(makeEditState(emp));
                onEditingInlineChange(false);
              }}
              disabled={pending}
            >
              Отмена
            </button>
            <button type="submit" className={styles.primaryBtn} disabled={pending}>
              {pending ? 'Сохраняем…' : 'Сохранить'}
            </button>
          </div>
        </form>
      ) : (
        <div className={styles.profileBody}>
          {/* 1. Кнопки связи 50/50 */}
          <div className={styles.quickRow}>
            <a className={styles.quickBtn} href={telHref(emp.phone)}>
              <PhoneIcon size={15} />
              <span>Позвонить</span>
            </a>
            {tgUrl && (
              <a
                className={styles.quickBtnTg}
                href={tgUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <TelegramIcon size={15} />
                <span>Написать</span>
              </a>
            )}
          </div>

          {/* 2. Блок «Бригады» */}
          <section className={styles.panelSection}>
            <div className={styles.sectionLabelRow}>
              <h3 className={styles.sectionLabel}>Бригады</h3>
            </div>
            {empBrigades.length > 0 ? (
              <div className={styles.profileBrigadeChips}>
                {empBrigades.map((b) => {
                  const isBrigadierHere = b.brigadier_id === emp.id;
                  return (
                    <span
                      key={b.id}
                      className={
                        isBrigadierHere
                          ? styles.profileBrigadeChip + ' ' + styles.profileBrigadeChipLeader
                          : styles.profileBrigadeChip
                      }
                    >
                      {isBrigadierHere && (
                        <span
                          className={styles.brigadierStar}
                          title="Бригадир"
                          aria-label="Бригадир"
                        >
                          ★
                        </span>
                      )}
                      <span className={styles.profileBrigadeChipName}>{b.name}</span>
                      {!emp.is_disabled && (
                        <button
                          type="button"
                          className={styles.profileBrigadeChipRemove}
                          aria-label={'Убрать из «' + b.name + '»'}
                          title={'Убрать из «' + b.name + '»'}
                          disabled={pending}
                          onClick={() => handleRemoveEmployeeFromBrigade(emp, b.id)}
                        >
                          ×
                        </button>
                      )}
                    </span>
                  );
                })}
              </div>
            ) : (
              <span className={styles.brigadePlainMuted}>Без бригады</span>
            )}

            {!emp.is_disabled && availableBrigades.length > 0 && (
              <select
                className={styles.profileSelect}
                aria-label="Добавить в бригаду"
                value=""
                disabled={pending}
                onChange={(e) => {
                  const targetId = Number(e.target.value);
                  if (targetId > 0) handleAddEmployeeToBrigade(emp, targetId);
                }}
              >
                <option value="">+ Добавить в бригаду…</option>
                {availableBrigades.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
          </section>

          {/* 3. Блок «Готовность к сменам» */}
          <section className={styles.panelSection}>
            <div className={styles.readyHead}>
              <h3 className={styles.sectionLabel}>Готовность</h3>
              <span className={ready.done === 3 ? styles.readyScoreOk : styles.readyScore}>
                {ready.done} из 3
              </span>
            </div>
            <div className={styles.progressTrack} aria-hidden="true">
              <div
                className={ready.done === 3 ? styles.progressFillOk : styles.progressFillWarn}
                style={{ width: Math.round((ready.done / 3) * 100) + '%' }}
              />
            </div>
            <div className={styles.readyChips}>
              <span className={ready.hasPhone ? styles.readyChipOk : styles.readyChipOff}>
                {ready.hasPhone ? (
                  <CheckIcon size={11} />
                ) : (
                  <span className={styles.readyChipMark} aria-hidden="true">
                    ○
                  </span>
                )}
                <span>Телефон</span>
              </span>
              <span className={ready.hasBot ? styles.readyChipOk : styles.readyChipOff}>
                {ready.hasBot ? (
                  <CheckIcon size={11} />
                ) : (
                  <span className={styles.readyChipMark} aria-hidden="true">
                    ○
                  </span>
                )}
                <span>Бот</span>
              </span>
              <span
                className={ready.hasOnboarding ? styles.readyChipOk : styles.readyChipOff}
                title={
                  emp.test_done
                    ? emp.test_errors && emp.test_errors > 0
                      ? 'Тест сдан (' + emp.test_errors + ' ош.)'
                      : 'Тест сдан без ошибок'
                    : 'Тест ещё не сдан'
                }
              >
                {ready.hasOnboarding ? (
                  <CheckIcon size={11} />
                ) : (
                  <span className={styles.readyChipMark} aria-hidden="true">
                    ○
                  </span>
                )}
                <span>Онбординг</span>
              </span>
            </div>
            {emp.test_done && (
              <div className={styles.testNote}>
                Тест сдан
                {emp.test_errors && emp.test_errors > 0
                  ? ' · ' + emp.test_errors + ' ош.'
                  : ' без ошибок'}
              </div>
            )}
            {!ready.hasBot && !emp.is_disabled && (
              <div className={styles.inviteBlock}>
                <button
                  type="button"
                  className={styles.inviteBtn}
                  onClick={() => void handleInviteToBot(emp)}
                  disabled={invitePending}
                >
                  <TelegramIcon size={14} />
                  <span>{invitePending ? 'Готовим код…' : 'Пригласить в бота'}</span>
                </button>
                <p className={styles.inviteHint}>
                  Создаст код приглашения и скопирует его, чтобы отправить сотруднику в Telegram.
                </p>
              </div>
            )}
          </section>

          {/* 4. Блок «За этот месяц» */}
          <section className={styles.panelSection}>
            <h3 className={styles.sectionLabel}>За этот месяц</h3>
            {isHistLoading ? (
              <div className={styles.statsGrid}>
                <div className={styles.statSkeleton} />
                <div className={styles.statSkeleton} />
              </div>
            ) : (
              <div className={styles.statsGrid}>
                <div className={styles.statBox}>
                  <span className={styles.statNum}>{hist ? hist.monthShiftsCount : 0}</span>
                  <span className={styles.statLabel}>Смен</span>
                </div>
                <div className={styles.statBox}>
                  <span className={styles.statNum}>
                    {hist ? formatHours(hist.monthHours) : '0'}
                  </span>
                  <span className={styles.statLabel}>Часов</span>
                </div>
              </div>
            )}
          </section>

          {/* 5. Блок «Последние смены и логи» */}
          <section className={styles.panelSection}>
            <h3 className={styles.sectionLabel}>Последние смены и логи</h3>
            {isHistLoading ? (
              <div className={styles.shiftSkeletonList}>
                <div className={styles.shiftSkeleton} />
                <div className={styles.shiftSkeleton} />
              </div>
            ) : historyError && !hist ? (
              <div className={styles.historyError}>
                <p>{historyError}</p>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => void onRetryHistory(emp.id)}
                >
                  Повторить
                </button>
              </div>
            ) : !hist || hist.shifts.length === 0 ? (
              <div className={styles.historyEmpty}>
                Пока нет записей по сменам. История появится здесь автоматически, как только начнём открывать смены.
              </div>
            ) : (
              <ul className={styles.shiftList}>
                {hist.shifts.map((s: ShiftHistoryItem) => {
                  const effHours = s.manual_hours ?? s.hours;
                  const startStr = formatMinskTime(s.started_at);
                  const endStr = s.ended_at ? formatMinskTime(s.ended_at) : null;
                  return (
                    <li key={s.id} className={styles.shiftItem}>
                      <div className={styles.shiftTop}>
                        <div className={styles.shiftDate}>{formatShiftDate(s.work_date)}</div>
                        <div className={styles.shiftHours}>
                          {effHours !== null ? (
                            <>
                              <strong>{formatHours(effHours)} ч</strong>
                              {s.manual_hours !== null && (
                                <span className={styles.manualTag}>вручную</span>
                              )}
                            </>
                          ) : (
                            <span className={styles.liveTag}>на смене</span>
                          )}
                        </div>
                      </div>
                      <div className={styles.shiftMeta}>
                        <span>
                          {endStr ? startStr + '–' + endStr : startStr + ' — на смене'}
                        </span>
                        {s.pausesCount > 0 && (
                          <span className={styles.metaChip}>
                            {pluralPauses(s.pausesCount)}
                            {s.pausesMinutes > 0 ? ' · ' + s.pausesMinutes + ' мин' : ''}
                          </span>
                        )}
                        {s.opened_by_brigadier_no_geo && (
                          <span className={styles.warnChip}>без гео</span>
                        )}
                      </div>
                      {s.hours_note && <p className={styles.shiftNote}>{s.hours_note}</p>}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}
    </>
  );
}
