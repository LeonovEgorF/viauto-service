import { promises as fs } from 'fs';
import path from 'path';
import { randomBytes, scryptSync, timingSafeEqual } from 'crypto';

/**
 * Хранилище сотрудников для входа в админку.
 *
 * Два режима:
 * 1. Supabase: если заданы SUPABASE_URL и SUPABASE_SERVICE_ROLE_KEY (ключ только на сервере).
 *    Читает и обновляет таблицу employees через REST. Новые зависимости не нужны.
 * 2. Локальные тестовые данные: если ключа нет. Данные лежат в .admin-local/employees.json
 *    (папка в .gitignore). Это тестовый режим, он помечен на экранах админки.
 */

export type AdminRole = 'владелец' | 'администратор' | 'мастер' | 'суперадмин';

export interface Employee {
  id: number;
  first_name: string;
  last_name: string | null;
  role: AdminRole;
  is_disabled: boolean;
  email: string | null;
  login: string | null;
  password_hash: string | null;
  failed_login_count: number;
}

export interface ResetToken {
  token_hash: string;
  employee_id: number;
  expires_at: number;
  used: boolean;
}

export const ADMIN_ROLES: AdminRole[] = ['владелец', 'администратор', 'суперадмин'];
export const MAX_FAILED_ATTEMPTS = 5;

export type StoreMode = 'supabase' | 'local';

export function storeMode(): StoreMode {
  return process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY ? 'supabase' : 'local';
}

/* ---------- пароли ---------- */

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return 'scrypt$' + salt.toString('hex') + '$' + hash.toString('hex');
}

export function verifyPassword(password: string, stored: string | null): boolean {
  if (!stored) return false;
  const [alg, saltHex, hashHex] = stored.split('$');
  if (alg !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/* ---------- локальные тестовые данные ---------- */

const LOCAL_DIR = path.join(process.cwd(), '.admin-local');
const EMPLOYEES_FILE = path.join(LOCAL_DIR, 'employees.json');
const TOKENS_FILE = path.join(LOCAL_DIR, 'reset-tokens.json');

// Тестовые сотрудники. Пароли тестовые, в базе хранятся только их хеши.
const SEED: Array<Omit<Employee, 'password_hash'> & { test_password: string }> = [
  { id: 1, first_name: 'Тестовый', last_name: 'Владелец', role: 'владелец', is_disabled: false, email: 'vladelec.test@example.invalid', login: 'vladelec', failed_login_count: 0, test_password: 'Vladelec-test-1' },
  { id: 2, first_name: 'Тестовый', last_name: 'Администратор', role: 'администратор', is_disabled: false, email: 'admin.test@example.invalid', login: 'admin', failed_login_count: 0, test_password: 'Admin-test-1' },
  { id: 3, first_name: 'Тестовый', last_name: 'Суперадмин', role: 'суперадмин', is_disabled: false, email: 'super.test@example.invalid', login: 'superadmin', failed_login_count: 0, test_password: 'Super-test-1' },
  { id: 4, first_name: 'Тестовый', last_name: 'Мастер', role: 'мастер', is_disabled: false, email: null, login: 'master', failed_login_count: 0, test_password: 'Master-test-1' },
  { id: 5, first_name: 'Тестовый', last_name: 'Отключённый', role: 'администратор', is_disabled: true, email: 'otkl.test@example.invalid', login: 'otkluchen', failed_login_count: 0, test_password: 'Otkl-test-1' },
];

async function readJson<T>(file: string, fallback: () => T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as T;
  } catch {
    const value = fallback();
    await fs.mkdir(LOCAL_DIR, { recursive: true });
    await fs.writeFile(file, JSON.stringify(value, null, 2));
    return value;
  }
}

async function writeJson(file: string, value: unknown) {
  await fs.mkdir(LOCAL_DIR, { recursive: true });
  const tmp = file + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(value, null, 2));
  await fs.rename(tmp, file);
}

function seedEmployees(): Employee[] {
  return SEED.map(({ test_password, ...e }) => ({ ...e, password_hash: hashPassword(test_password) }));
}

const localEmployees = () => readJson<Employee[]>(EMPLOYEES_FILE, seedEmployees);
const localTokens = () => readJson<ResetToken[]>(TOKENS_FILE, () => []);

/* ---------- Supabase REST (service_role, только сервер) ---------- */

const SELECT = 'id,first_name,last_name,role,is_disabled,email,login,password_hash,failed_login_count';

async function sb(pathname: string, init: RequestInit = {}): Promise<Response> {
  const url = process.env.SUPABASE_URL!.replace(/\/$/, '') + '/rest/v1/' + pathname;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const res = await fetch(url, {
    ...init,
    cache: 'no-store',
    headers: {
      apikey: key,
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  if (!res.ok) throw new Error('Supabase: ошибка запроса ' + res.status);
  return res;
}

const eq = (v: string) => 'eq.' + encodeURIComponent(v);

/* ---------- общий интерфейс ---------- */

export async function findByLogin(login: string): Promise<Employee | null> {
  const needle = login.trim().toLowerCase();
  if (!needle) return null;
  if (storeMode() === 'supabase') {
    const res = await sb('employees?select=' + SELECT + '&login=ilike.' + encodeURIComponent(needle.replace(/[%_*]/g, '')));
    const rows = (await res.json()) as Employee[];
    return rows.find((r) => (r.login || '').toLowerCase() === needle) ?? null;
  }
  const rows = await localEmployees();
  return rows.find((r) => (r.login || '').toLowerCase() === needle) ?? null;
}

export async function findByEmail(email: string): Promise<Employee | null> {
  const needle = email.trim().toLowerCase();
  if (!needle) return null;
  if (storeMode() === 'supabase') {
    const res = await sb('employees?select=' + SELECT + '&email=ilike.' + encodeURIComponent(needle.replace(/[%_*]/g, '')));
    const rows = (await res.json()) as Employee[];
    return rows.find((r) => (r.email || '').toLowerCase() === needle) ?? null;
  }
  const rows = await localEmployees();
  return rows.find((r) => (r.email || '').toLowerCase() === needle) ?? null;
}

export async function findById(id: number): Promise<Employee | null> {
  if (storeMode() === 'supabase') {
    const res = await sb('employees?select=' + SELECT + '&id=' + eq(String(id)));
    const rows = (await res.json()) as Employee[];
    return rows[0] ?? null;
  }
  const rows = await localEmployees();
  return rows.find((r) => r.id === id) ?? null;
}

export async function updateEmployee(
  id: number,
  patch: Partial<Pick<Employee, 'failed_login_count' | 'password_hash'>>,
): Promise<void> {
  if (storeMode() === 'supabase') {
    await sb('employees?id=' + eq(String(id)), {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(patch),
    });
    return;
  }
  const rows = await localEmployees();
  const next = rows.map((r) => (r.id === id ? { ...r, ...patch } : r));
  await writeJson(EMPLOYEES_FILE, next);
}

/**
 * Ссылки восстановления пароля.
 * В Supabase для них пока нет полей (нужны токен и срок действия), поэтому и в режиме
 * Supabase токены хранятся в локальном файле. Это временно, до добавления полей в базу.
 */
export async function saveResetToken(t: ResetToken): Promise<void> {
  const list = (await localTokens()).filter((x) => x.expires_at > Date.now() && !x.used);
  list.push(t);
  await writeJson(TOKENS_FILE, list);
}

export async function findResetToken(tokenHash: string): Promise<ResetToken | null> {
  const list = await localTokens();
  return list.find((x) => x.token_hash === tokenHash) ?? null;
}

export async function markResetTokenUsed(tokenHash: string): Promise<void> {
  const list = await localTokens();
  await writeJson(
    TOKENS_FILE,
    list.map((x) => (x.token_hash === tokenHash || x.employee_id === list.find((y) => y.token_hash === tokenHash)?.employee_id ? { ...x, used: true } : x)),
  );
}
