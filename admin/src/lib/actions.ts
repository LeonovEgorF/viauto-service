'use server';

import { redirect } from 'next/navigation';
import { createHash, randomBytes } from 'crypto';
import {
  ADMIN_ROLES,
  MAX_FAILED_ATTEMPTS,
  findByEmail,
  findById,
  findByLogin,
  findResetToken,
  hashPassword,
  markResetTokenUsed,
  saveResetToken,
  storeMode,
  updateEmployee,
  verifyPassword,
} from './store';
import { clearSession, createSession, currentAdmin } from './session';

export interface FormState {
  error?: string;
  message?: string;
  /** Только в локальном тестовом режиме: ссылка восстановления, потому что письмо пока не уходит. */
  testLink?: string;
  locked?: boolean;
}

const RESET_TTL_MS = 60 * 60 * 1000; // срок действия ссылки: 1 час (в плане срок не задан)
const MIN_PASSWORD = 8;

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '');
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export async function loginAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const login = str(fd, 'login').trim();
  const password = str(fd, 'password');
  const remember = fd.get('remember') === 'on';
  if (!login || !password) return { error: 'Введите логин и пароль.' };

  const e = await findByLogin(login);
  const lockedMsg =
    'Вход заблокирован после ' + MAX_FAILED_ATTEMPTS + ' неверных попыток. Задайте новый пароль по ссылке на почту.';

  if (e && e.failed_login_count >= MAX_FAILED_ATTEMPTS) return { error: lockedMsg, locked: true };

  const ok = e ? verifyPassword(password, e.password_hash) : false;
  if (!e || !ok) {
    if (e) {
      const count = e.failed_login_count + 1;
      await updateEmployee(e.id, { failed_login_count: count });
      if (count >= MAX_FAILED_ATTEMPTS) {
        // По плану на почту уходит ссылка для нового пароля. Отправка почты пока не подключена.
        if (e.email) await issueResetToken(e.id);
        return { error: lockedMsg, locked: true };
      }
      return { error: 'Неверный логин или пароль. Осталось попыток: ' + (MAX_FAILED_ATTEMPTS - count) + '.' };
    }
    return { error: 'Неверный логин или пароль.' };
  }

  if (e.is_disabled || !ADMIN_ROLES.includes(e.role)) {
    return { error: 'У этой учётной записи нет доступа в админку.' };
  }

  if (e.failed_login_count !== 0) await updateEmployee(e.id, { failed_login_count: 0 });
  await createSession(e, remember);
  redirect('/');
}

async function issueResetToken(employeeId: number): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await saveResetToken({
    token_hash: sha(token),
    employee_id: employeeId,
    expires_at: Date.now() + RESET_TTL_MS,
    used: false,
  });
  return '/novyy-parol?token=' + token;
}

export async function recoverAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const email = str(fd, 'email').trim();
  if (!email || !email.includes('@')) return { error: 'Введите почту.' };

  const e = await findByEmail(email);
  // Ссылка создаётся, только если почта есть в базе сотрудников и у записи есть доступ в админку.
  const allowed = e && !e.is_disabled && ADMIN_ROLES.includes(e.role);
  const link = allowed ? await issueResetToken(e.id) : undefined;

  return {
    message:
      'Если эта почта есть в базе сотрудников, на неё будет отправлена ссылка для нового пароля. Отправка почты пока не подключена, письмо не уходит.',
    testLink: storeMode() === 'local' ? link : undefined,
  };
}

export async function resetPasswordAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const token = str(fd, 'token');
  const p1 = str(fd, 'password');
  const p2 = str(fd, 'password2');
  if (p1.length < MIN_PASSWORD) return { error: 'Пароль должен быть не короче ' + MIN_PASSWORD + ' символов.' };
  if (p1 !== p2) return { error: 'Пароли не совпадают.' };

  const t = token ? await findResetToken(sha(token)) : null;
  if (!t || t.used || t.expires_at < Date.now()) {
    return { error: 'Ссылка недействительна или устарела. Запросите новую на странице восстановления.' };
  }
  const e = await findById(t.employee_id);
  if (!e || e.is_disabled || !ADMIN_ROLES.includes(e.role)) {
    return { error: 'Ссылка недействительна.' };
  }
  await updateEmployee(e.id, { password_hash: hashPassword(p1), failed_login_count: 0 });
  await markResetTokenUsed(t.token_hash);
  return { message: 'Новый пароль сохранён, блокировка входа снята. Теперь можно войти.' };
}

export async function changePasswordAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await currentAdmin();
  if (!me) redirect( '/vhod');
  const cur = str(fd, 'current');
  const p1 = str(fd, 'password');
  const p2 = str(fd, 'password2');
  if (!verifyPassword(cur, me.password_hash)) return { error: 'Текущий пароль неверный.' };
  if (p1.length < MIN_PASSWORD) return { error: 'Новый пароль должен быть не короче ' + MIN_PASSWORD + ' символов.' };
  if (p1 !== p2) return { error: 'Пароли не совпадают.' };
  await updateEmployee(me.id, { password_hash: hashPassword(p1) });
  const updated = await findById(me.id);
  if (updated) await createSession(updated, true);
  return { message: 'Пароль изменён.' };
}

export async function logoutAction() {
  await clearSession();
  redirect( '/vhod');
}
