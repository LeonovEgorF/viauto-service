import { cookies } from 'next/headers';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { findById, ADMIN_ROLES, type Employee } from './store';

/**
 * Сессия админки: подписанная cookie (HMAC-SHA256), без новых зависимостей.
 * «Запомнить на этом компьютере»: cookie на 30 дней. Без галочки: до закрытия браузера.
 * В подпись входит отпечаток хеша пароля: после смены пароля старые входы перестают действовать.
 */

export const SESSION_COOKIE = 'viauto_admin';
const REMEMBER_DAYS = 30;
const SECRET_FILE = path.join(process.cwd(), '.admin-local', 'session-secret');

let cachedSecret: string | null = null;

async function secret(): Promise<string> {
  if (process.env.ADMIN_SESSION_SECRET) return process.env.ADMIN_SESSION_SECRET;
  if (cachedSecret) return cachedSecret;
  try {
    cachedSecret = (await fs.readFile(SECRET_FILE, 'utf8')).trim();
    return cachedSecret;
  } catch {
    // нет файла
  }
  cachedSecret = randomBytes(32).toString('hex');
  try {
    await fs.mkdir(path.dirname(SECRET_FILE), { recursive: true });
    await fs.writeFile(SECRET_FILE, cachedSecret, { mode: 0o600 });
  } catch {
    // На Vercel без ADMIN_SESSION_SECRET диск только для чтения.
    // Секрет остаётся в памяти процесса; после холодного старта cookie станут недействительны.
  }
  return cachedSecret;
}

interface Payload {
  id: number;
  exp: number | null; // null: до закрытия браузера
  pv: string; // отпечаток пароля
}

function b64url(s: string | Buffer) {
  return Buffer.from(s).toString('base64url');
}

async function sign(data: string) {
  return createHmac('sha256', await secret()).update(data).digest('base64url');
}

function passwordMark(e: Employee) {
  return createHmac('sha256', 'pw').update(e.password_hash || '').digest('base64url').slice(0, 16);
}

export async function createSession(e: Employee, remember: boolean) {
  const payload: Payload = {
    id: e.id,
    exp: remember ? Date.now() + REMEMBER_DAYS * 24 * 60 * 60 * 1000 : null,
    pv: passwordMark(e),
  };
  const data = b64url(JSON.stringify(payload));
  const value = data + '.' + (await sign(data));
  const jar = await cookies();
  jar.set(SESSION_COOKIE, value, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    ...(payload.exp ? { expires: new Date(payload.exp) } : {}),
  });
}

export async function clearSession() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

/** Текущий вошедший сотрудник админки или null. */
export async function currentAdmin(): Promise<Employee | null> {
  const jar = await cookies();
  const raw = jar.get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  const [data, sig] = raw.split('.');
  if (!data || !sig) return null;
  const expected = Buffer.from(await sign(data));
  const actual = Buffer.from(sig);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  let p: Payload;
  try {
    p = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as Payload;
  } catch {
    return null;
  }
  if (p.exp !== null && p.exp < Date.now()) return null;
  const e = await findById(p.id);
  if (!e || e.is_disabled || !ADMIN_ROLES.includes(e.role)) return null;
  if (p.pv !== passwordMark(e)) return null;
  return e;
}
