'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { currentAdmin } from '@/lib/session';
import { ADMIN_ROLES, type AdminRole } from '@/lib/store';
import {
  createEmployee,
  ensureEmployeeInviteToken,
  getEmployeeHistory,
  listEmployees,
  normalizePhoneDigits,
  normalizeTelegramUsername,
  removeEmployeeAvatar,
  toggleEmployeeDisabled,
  updateEmployeeRecord,
  uploadEmployeeAvatar,
  type AssignableRole,
  type EmployeeField,
  type EmployeeHistory,
  type EmployeeMutationResult,
} from '@/lib/employees-store';
import { parseStoredPhone, phoneError } from '@/lib/phone';

const ASSIGNABLE_ROLES: AssignableRole[] = ['мастер', 'администратор', 'владелец'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TG_USERNAME_RE = /^[a-zA-Z0-9_]{3,32}$/;

export interface EmployeeFormPayload {
  first_name: string;
  last_name?: string;
  phone: string;
  role: string;
  email?: string;
  telegram_username?: string;
}

export type EmployeeHistoryResult =
  | { ok: true; history: EmployeeHistory }
  | { ok: false; error: string };

async function requireAdmin() {
  const me = await currentAdmin();
  if (!me || !ADMIN_ROLES.includes(me.role)) redirect('/vhod');
  return me;
}

function validatePhoneInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return 'Введите номер телефона.';
  const digits = normalizePhoneDigits(trimmed);
  if (digits.length < 10 || digits.length > 15) {
    return 'Проверьте номер телефона (например, +375 29 123-45-67).';
  }
  const parsed = parseStoredPhone(digits);
  if (digits.startsWith(parsed.dial)) {
    const err = phoneError(parsed.dial, parsed.national);
    if (err) return err;
  }
  return null;
}

function validatePayload(
  payload: EmployeeFormPayload,
  allowSuperadmin = false,
): {
  ok: true;
  data: {
    first_name: string;
    last_name: string | null;
    phone: string;
    role: AdminRole;
    email: string | null;
    telegram_username: string | null;
  };
} | {
  ok: false;
  error: string;
  fieldErrors: Partial<Record<EmployeeField, string>>;
} {
  const fieldErrors: Partial<Record<EmployeeField, string>> = {};

  const first_name = String(payload.first_name ?? '').trim();
  const last_name_raw = String(payload.last_name ?? '').trim();
  const last_name = last_name_raw ? last_name_raw : null;
  const phone = String(payload.phone ?? '').trim();
  const roleRaw = String(payload.role ?? '').trim();
  const emailRaw = String(payload.email ?? '').trim();
  const email = emailRaw ? emailRaw.toLowerCase() : null;
  const tgRaw = String(payload.telegram_username ?? '').trim();
  const telegram_username = tgRaw ? normalizeTelegramUsername(tgRaw) : null;

  if (first_name.length < 2) {
    fieldErrors.first_name = 'Имя должно содержать минимум 2 символа.';
  } else if (first_name.length > 60) {
    fieldErrors.first_name = 'Имя слишком длинное (максимум 60 символов).';
  }

  if (last_name && last_name.length > 60) {
    fieldErrors.last_name = 'Фамилия слишком длинная (максимум 60 символов).';
  }

  const pErr = validatePhoneInput(phone);
  if (pErr) {
    fieldErrors.phone = pErr;
  }

  const isAssignable = ASSIGNABLE_ROLES.includes(roleRaw as AssignableRole);
  const isKeptSuperadmin = allowSuperadmin && roleRaw === 'суперадмин';
  if (!isAssignable && !isKeptSuperadmin) {
    fieldErrors.role = 'Выберите допустимую роль: мастер, администратор или владелец.';
  }

  if (email && !EMAIL_RE.test(email)) {
    fieldErrors.email = 'Введите корректный email (например, name@example.com).';
  }

  if (tgRaw && (!telegram_username || !TG_USERNAME_RE.test(telegram_username))) {
    fieldErrors.telegram_username =
      'Ник в Telegram: от 3 до 32 символов (латиница, цифры и _).';
  }

  const firstError = Object.values(fieldErrors)[0];
  if (firstError) {
    return { ok: false, error: firstError, fieldErrors };
  }

  return {
    ok: true,
    data: {
      first_name,
      last_name,
      phone,
      role: roleRaw as AdminRole,
      email,
      telegram_username,
    },
  };
}

export async function createEmployeeAction(
  payload: EmployeeFormPayload,
): Promise<EmployeeMutationResult> {
  await requireAdmin();
  const checked = validatePayload(payload, false);
  if (!checked.ok) return checked;

  try {
    const res = await createEmployee(checked.data);
    if (res.ok) revalidatePath('/brigady');
    return res;
  } catch {
    return { ok: false, error: 'Не удалось добавить сотрудника. Попробуйте ещё раз.' };
  }
}

export async function updateEmployeeAction(
  id: number,
  payload: EmployeeFormPayload,
): Promise<EmployeeMutationResult> {
  const me = await requireAdmin();
  if (!Number.isInteger(id) || id <= 0) {
    return { ok: false, error: 'Некорректный идентификатор сотрудника.' };
  }

  const currentList = await listEmployees();
  const existing = currentList.find((e) => e.id === id);
  const allowSuperadmin = existing?.role === 'суперадмин';

  const checked = validatePayload(payload, allowSuperadmin);
  if (!checked.ok) return checked;

  try {
    const res = await updateEmployeeRecord(id, checked.data, me.id);
    if (res.ok) revalidatePath('/brigady');
    return res;
  } catch {
    return { ok: false, error: 'Не удалось сохранить изменения. Попробуйте ещё раз.' };
  }
}

export async function toggleEmployeeDisabledAction(
  id: number,
  is_disabled: boolean,
): Promise<EmployeeMutationResult> {
  const me = await requireAdmin();
  if (!Number.isInteger(id) || id <= 0) {
    return { ok: false, error: 'Некорректный идентификатор сотрудника.' };
  }

  try {
    const res = await toggleEmployeeDisabled(id, Boolean(is_disabled), me.id);
    if (res.ok) revalidatePath('/brigady');
    return res;
  } catch {
    return { ok: false, error: 'Не удалось обновить статус сотрудника. Попробуйте ещё раз.' };
  }
}

export async function getEmployeeHistoryAction(
  employeeId: number,
): Promise<EmployeeHistoryResult> {
  await requireAdmin();
  if (!Number.isInteger(employeeId) || employeeId <= 0) {
    return { ok: false, error: 'Некорректный идентификатор сотрудника.' };
  }

  try {
    const history = await getEmployeeHistory(employeeId);
    return { ok: true, history };
  } catch {
    return { ok: false, error: 'Не удалось загрузить историю смен.' };
  }
}

export type InviteTokenResult =
  | { ok: true; token: string }
  | { ok: false; error: string };

export async function ensureEmployeeInviteTokenAction(
  employeeId: number,
): Promise<InviteTokenResult> {
  await requireAdmin();
  if (!Number.isInteger(employeeId) || employeeId <= 0) {
    return { ok: false, error: 'Некорректный идентификатор сотрудника.' };
  }
  try {
    const token = await ensureEmployeeInviteToken(employeeId);
    return { ok: true, token };
  } catch {
    return { ok: false, error: 'Не удалось получить код приглашения.' };
  }
}

const ALLOWED_AVATAR_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_AVATAR_SIZE = 2 * 1024 * 1024;

export async function uploadEmployeeAvatarAction(
  formData: FormData,
): Promise<EmployeeMutationResult> {
  await requireAdmin();

  const rawId = formData.get('employeeId');
  const employeeId = Number(rawId);
  if (!Number.isInteger(employeeId) || employeeId <= 0) {
    return { ok: false, error: 'Некорректный идентификатор сотрудника.' };
  }

  const file = formData.get('file');
  if (!file || !(file instanceof File)) {
    return { ok: false, error: 'Выберите файл изображения.' };
  }
  if (!ALLOWED_AVATAR_MIMES.has(file.type)) {
    return { ok: false, error: 'Поддерживаются только JPG, PNG и WebP.' };
  }
  if (file.size <= 0 || file.size > MAX_AVATAR_SIZE) {
    return { ok: false, error: 'Размер фото не должен превышать 2 МБ.' };
  }

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const res = await uploadEmployeeAvatar(employeeId, bytes, file.type);
    if (res.ok) revalidatePath('/brigady');
    return res;
  } catch {
    return { ok: false, error: 'Не удалось загрузить фото. Попробуйте ещё раз.' };
  }
}

export async function removeEmployeeAvatarAction(
  employeeId: number,
): Promise<EmployeeMutationResult> {
  await requireAdmin();
  if (!Number.isInteger(employeeId) || employeeId <= 0) {
    return { ok: false, error: 'Некорректный идентификатор сотрудника.' };
  }

  try {
    const res = await removeEmployeeAvatar(employeeId);
    if (res.ok) revalidatePath('/brigady');
    return res;
  } catch {
    return { ok: false, error: 'Не удалось удалить фото. Попробуйте ещё раз.' };
  }
}
