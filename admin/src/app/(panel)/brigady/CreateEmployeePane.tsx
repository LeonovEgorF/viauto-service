'use client';

import { useEffect, useState, useTransition } from 'react';
import { useToast } from '@/components/ToastProvider';
import type { AssignableRole, EmployeeField, EmployeeRecord } from '@/lib/employees-store';
import type { BrigadeRecord } from '@/lib/brigades-store';
import { createEmployeeAction } from './actions';
import { addMemberToBrigadeAction } from './brigades-actions';
import { ROLE_OPTIONS, type CreateModalState } from './brigady-helpers';
import { CloseIcon, UserPlusIcon } from './brigady-icons';
import styles from './brigady.module.css';

function inputCls(hasError?: string): string {
  return hasError ? styles.inputError : styles.input;
}

function makeInitialCreateState(defaultRole: AssignableRole): CreateModalState {
  return {
    first_name: '',
    last_name: '',
    phone: '',
    role: defaultRole,
    email: '',
    telegram_username: '',
    brigade_id: '',
    error: null,
    fieldErrors: {},
  };
}

export interface CreateEmployeePaneProps {
  defaultRole: AssignableRole;
  brigades: BrigadeRecord[];
  isMobileSheet: boolean;
  onClose: () => void;
  onCreated: (emp: EmployeeRecord, nextBrigades?: BrigadeRecord[]) => void;
}

export function CreateEmployeePane({
  defaultRole,
  brigades,
  isMobileSheet,
  onClose,
  onCreated,
}: CreateEmployeePaneProps) {
  const toast = useToast();
  const [form, setForm] = useState<CreateModalState>(() => makeInitialCreateState(defaultRole));
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    setForm(makeInitialCreateState(defaultRole));
  }, [defaultRole]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pending) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, pending]);

  function handleClose() {
    if (pending) return;
    onClose();
  }

  function updateField<K extends keyof CreateModalState>(key: K, value: CreateModalState[K]) {
    setForm((prev) => {
      const nextErrors = { ...prev.fieldErrors };
      if (key in nextErrors) delete nextErrors[key as EmployeeField];
      return { ...prev, [key]: value, error: null, fieldErrors: nextErrors };
    });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    const snap = form;
    const brigadeId = snap.brigade_id ? Number(snap.brigade_id) : null;

    startTransition(async () => {
      const res = await createEmployeeAction({
        first_name: snap.first_name,
        last_name: snap.last_name,
        phone: snap.phone,
        role: snap.role,
        email: snap.email,
        telegram_username: snap.telegram_username,
      });

      if (!res.ok) {
        setForm((prev) => ({
          ...prev,
          error: res.error,
          fieldErrors: res.fieldErrors ?? {},
        }));
        return;
      }

      let nextBrigades: BrigadeRecord[] | undefined;
      if (brigadeId && Number.isInteger(brigadeId) && brigadeId > 0) {
        const addRes = await addMemberToBrigadeAction(brigadeId, res.employee.id);
        if (addRes.ok) {
          nextBrigades = addRes.brigades;
        } else {
          toast.error('Сотрудник создан, но не удалось добавить в бригаду: ' + addRes.error);
        }
      }

      const fullName = [res.employee.first_name, res.employee.last_name].filter(Boolean).join(' ');
      toast.success('Сотрудник ' + fullName + ' добавлен');
      onCreated(res.employee, nextBrigades);
    });
  }

  const roleOption = ROLE_OPTIONS.find((r) => r.value === form.role);

  return (
    <div className={styles.createPanel}>
      <div className={styles.createHead}>
        <div className={styles.createHeadMain}>
          <span className={styles.createHeadIcon} aria-hidden="true">
            <UserPlusIcon size={20} />
          </span>
          <div className={styles.createHeadText}>
            <h2 id="create-employee-title" className={styles.createTitle}>
              Новый сотрудник
            </h2>
            <p className={styles.createSub}>Заполните контакты и роль</p>
          </div>
        </div>
        <button
          type="button"
          className={styles.createCloseBtn}
          aria-label="Закрыть"
          title="Закрыть"
          onClick={handleClose}
          disabled={pending}
        >
          <CloseIcon size={18} />
        </button>
      </div>

      <form className={styles.createForm} onSubmit={handleSubmit} noValidate>
        <div className={styles.createBody}>
        <div className={styles.formRow2}>
          <label className={styles.field}>
            <span className={styles.label}>
              Имя <span className={styles.req}>*</span>
            </span>
            <input
              className={inputCls(form.fieldErrors.first_name)}
              type="text"
              value={form.first_name}
              onChange={(e) => updateField('first_name', e.target.value)}
              placeholder="Иван"
              autoComplete="given-name"
              required
              autoFocus={!isMobileSheet}
            />
            {form.fieldErrors.first_name && (
              <span className={styles.fieldErr}>{form.fieldErrors.first_name}</span>
            )}
          </label>

          <label className={styles.field}>
            <span className={styles.label}>Фамилия</span>
            <input
              className={inputCls(form.fieldErrors.last_name)}
              type="text"
              value={form.last_name}
              onChange={(e) => updateField('last_name', e.target.value)}
              placeholder="Петров"
              autoComplete="family-name"
            />
            {form.fieldErrors.last_name && (
              <span className={styles.fieldErr}>{form.fieldErrors.last_name}</span>
            )}
          </label>
        </div>

        <div className={styles.formRow2}>
          <label className={styles.field}>
            <span className={styles.label}>
              Телефон <span className={styles.req}>*</span>
            </span>
            <input
              className={inputCls(form.fieldErrors.phone)}
              type="tel"
              inputMode="tel"
              value={form.phone}
              onChange={(e) => updateField('phone', e.target.value)}
              placeholder="+375 29 123-45-67"
              autoComplete="tel"
              required
            />
            {form.fieldErrors.phone && (
              <span className={styles.fieldErr}>{form.fieldErrors.phone}</span>
            )}
          </label>

          <label className={styles.field}>
            <span className={styles.label}>Telegram</span>
            <input
              className={inputCls(form.fieldErrors.telegram_username)}
              type="text"
              value={form.telegram_username}
              onChange={(e) => updateField('telegram_username', e.target.value)}
              placeholder="@ник"
              autoCapitalize="none"
              autoCorrect="off"
            />
            {form.fieldErrors.telegram_username ? (
              <span className={styles.fieldErr}>
                {form.fieldErrors.telegram_username}
              </span>
            ) : (
              <span className={styles.roleHint}>Необязательно</span>
            )}
          </label>
        </div>

        <div className={styles.field}>
          <span className={styles.label}>
            Роль <span className={styles.req}>*</span>
          </span>
          <div className={styles.roleGrid} role="radiogroup" aria-label="Роль сотрудника">
            {ROLE_OPTIONS.map((opt) => {
              const selected = form.role === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={selected ? styles.roleTileOn : styles.roleTile}
                  onClick={() => updateField('role', opt.value)}
                >
                  {opt.title}
                </button>
              );
            })}
          </div>
          {form.fieldErrors.role ? (
            <span className={styles.fieldErr}>{form.fieldErrors.role}</span>
          ) : (
            <span className={styles.roleHint}>{roleOption?.hint}</span>
          )}
        </div>

        {brigades.length > 0 && (
          <label className={styles.field}>
            <span className={styles.label}>Бригада</span>
            <select
              className={styles.profileSelect}
              value={form.brigade_id}
              onChange={(e) => updateField('brigade_id', e.target.value)}
              disabled={pending}
            >
              <option value="">Без бригады</option>
              {brigades.map((b) => (
                <option key={b.id} value={String(b.id)}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className={styles.field}>
          <span className={styles.label}>Email (необязательно)</span>
          <input
            className={inputCls(form.fieldErrors.email)}
            type="email"
            inputMode="email"
            value={form.email}
            onChange={(e) => updateField('email', e.target.value)}
            placeholder="name@example.com"
            autoComplete="email"
          />
          {form.fieldErrors.email && (
            <span className={styles.fieldErr}>{form.fieldErrors.email}</span>
          )}
        </label>

        {form.error && Object.keys(form.fieldErrors).length === 0 && (
          <div className={styles.formErr} role="alert">
            {form.error}
          </div>
        )}

        </div>

        <div className={styles.createFoot}>
          <button type="submit" className={styles.primaryBtn} disabled={pending}>
            {pending ? 'Добавляем…' : 'Добавить сотрудника'}
          </button>
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={handleClose}
            disabled={pending}
          >
            Отмена
          </button>
        </div>
      </form>
    </div>
  );
}
