'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import {
  changePasswordAction,
  loginAction,
  recoverAction,
  resetPasswordAction,
  type FormState,
} from '@/lib/actions';
import styles from './admin.module.css';

const initial: FormState = {};

function Feedback({ state }: { state: FormState }) {
  return (
    <>
      {state.error && (
        <p className={styles.error} role="alert">
          {state.error}
        </p>
      )}
      {state.message && (
        <p className={styles.ok} role="status">
          {state.message}
        </p>
      )}
    </>
  );
}

export function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, initial);
  return (
    <form action={action} className={styles.form}>
      <label className={styles.label}>
        Логин
        <input className={styles.input} name="login" autoComplete="username" required autoFocus />
      </label>
      <label className={styles.label}>
        Пароль
        <input
          className={styles.input}
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </label>
      <label className={styles.check}>
        <input type="checkbox" name="remember" defaultChecked />
        Запомнить меня на этом компьютере
      </label>
      <Feedback state={state} />
      <button className={styles.button} type="submit" disabled={pending}>
        {pending ? 'Проверяем…' : 'Войти'}
      </button>
      <Link className={styles.link} href="/vosstanovlenie">
        Забыли пароль?
      </Link>
    </form>
  );
}

export function RecoverForm() {
  const [state, action, pending] = useActionState(recoverAction, initial);
  return (
    <form action={action} className={styles.form}>
      <label className={styles.label}>
        Почта, привязанная к сотруднику
        <input className={styles.input} name="email" type="email" autoComplete="email" required autoFocus />
      </label>
      <Feedback state={state} />
      {state.testLink && (
        <p className={styles.testBox}>
          Локальный тестовый режим: письмо не отправляется, поэтому ссылка показана здесь.{' '}
          <Link className={styles.link} href={state.testLink}>
            Открыть ссылку для нового пароля
          </Link>
        </p>
      )}
      <button className={styles.button} type="submit" disabled={pending}>
        {pending ? 'Отправляем…' : 'Получить ссылку'}
      </button>
      <Link className={styles.link} href="/vhod">
        Вернуться ко входу
      </Link>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetPasswordAction, initial);
  if (state.message) {
    return (
      <div className={styles.form}>
        <Feedback state={state} />
        <Link className={styles.button} href="/vhod">
          Перейти ко входу
        </Link>
      </div>
    );
  }
  return (
    <form action={action} className={styles.form}>
      <input type="hidden" name="token" value={token} />
      <label className={styles.label}>
        Новый пароль
        <input className={styles.input} name="password" type="password" autoComplete="new-password" required />
      </label>
      <label className={styles.label}>
        Повторите новый пароль
        <input className={styles.input} name="password2" type="password" autoComplete="new-password" required />
      </label>
      <Feedback state={state} />
      <button className={styles.button} type="submit" disabled={pending}>
        {pending ? 'Сохраняем…' : 'Сохранить пароль'}
      </button>
    </form>
  );
}

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changePasswordAction, initial);
  return (
    <form action={action} className={styles.form}>
      <label className={styles.label}>
        Текущий пароль
        <input className={styles.input} name="current" type="password" autoComplete="current-password" required />
      </label>
      <label className={styles.label}>
        Новый пароль
        <input className={styles.input} name="password" type="password" autoComplete="new-password" required />
      </label>
      <label className={styles.label}>
        Повторите новый пароль
        <input className={styles.input} name="password2" type="password" autoComplete="new-password" required />
      </label>
      <Feedback state={state} />
      <button className={styles.button} type="submit" disabled={pending}>
        {pending ? 'Сохраняем…' : 'Сменить пароль'}
      </button>
    </form>
  );
}
