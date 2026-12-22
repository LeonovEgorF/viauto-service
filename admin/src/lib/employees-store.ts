import { promises as fs } from 'fs';
import path from 'path';
import { randomBytes } from 'crypto';
import { ADMIN_ROLES, storeMode, type AdminRole } from './store';
import { composePhone, digitsOnly, parseStoredPhone } from './phone';

/**
 * Хранилище списка сотрудников и истории смен для раздела «Бригады» (/brigady).
 *
 * Dual-mode, как в store.ts и settings-store.ts:
 * 1. Supabase REST (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY, только на сервере).
 * 2. Локальный тестовый режим: .admin-local/employees.json (совместимо с store.ts).
 *
 * В клиентский код отдаётся только EmployeeRecord — без password_hash,
 * password_reset_token_hash, invite_token и других чувствительных полей.
 */

export type AssignableRole = 'мастер' | 'администратор' | 'владелец';

export interface EmployeeRecord {
  id: number;
  first_name: string;
  last_name: string | null;
  phone: string;
  role: AdminRole;
  is_disabled: boolean;
  email: string | null;
  login: string | null;
  telegram_id: string | null;
  telegram_username: string | null;
  onboarding_done: boolean;
  test_done: boolean;
  test_errors: number | null;
  avatar_url: string | null;
}

export interface EmployeeWriteInput {
  first_name: string;
  last_name: string | null;
  phone: string;
  role: AdminRole;
  email: string | null;
  telegram_username: string | null;
}

export type EmployeeField =
  | 'first_name'
  | 'last_name'
  | 'phone'
  | 'role'
  | 'email'
  | 'telegram_username';

export type EmployeeMutationResult =
  | { ok: true; employee: EmployeeRecord }
  | { ok: false; error: string; fieldErrors?: Partial<Record<EmployeeField, string>> };

export interface ShiftHistoryItem {
  id: number;
  work_date: string;
  started_at: string;
  ended_at: string | null;
  hours: number | null;
  manual_hours: number | null;
  hours_note: string | null;
  opened_by_brigadier_no_geo: boolean;
  pausesCount: number;
  pausesMinutes: number;
}

export interface EmployeeHistory {
  monthShiftsCount: number;
  monthHours: number;
  shifts: ShiftHistoryItem[];
}

const SAFE_SELECT =
  'id,first_name,last_name,phone,role,is_disabled,email,login,telegram_id,telegram_username,onboarding_done,test_done,test_errors,avatar_url';

const ROLE_ORDER: Record<AdminRole, number> = {
  владелец: 0,
  суперадмин: 1,
  администратор: 2,
  мастер: 3,
};

export function normalizePhoneDigits(raw: string): string {
  let d = digitsOnly(raw);
  if (d.startsWith('80') && d.length === 11) {
    d = '375' + d.slice(2);
  } else if (d.length === 9 && /^(25|29|33|44|17)/.test(d)) {
    d = '375' + d;
  }
  return d;
}

export function formatEmployeePhone(raw: string): string {
  const norm = normalizePhoneDigits(raw);
  if (!norm) return '';
  const parsed = parseStoredPhone(norm);
  const composed = composePhone(parsed.dial, parsed.national);
  if (composed && digitsOnly(composed) === norm) {
    return composed;
  }
  return '+' + norm;
}

export function normalizeTelegramUsername(raw: string): string | null {
  let s = raw.trim();
  if (!s) return null;
  s = s.replace(/^https?:\/\/(?:www\.)?(?:t\.me|telegram\.me)\//i, '');
  s = s.replace(/^(?:t\.me|telegram\.me)\//i, '');
  s = s.split(/[/?#]/)[0] ?? '';
  s = s.replace(/^@+/, '').trim();
  return s ? s : null;
}

function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function toSafeRecord(row: Record<string, unknown>): EmployeeRecord {
  const rawRole = String(row.role ?? 'мастер');
  const role: AdminRole =
    rawRole === 'владелец' ||
    rawRole === 'администратор' ||
    rawRole === 'мастер' ||
    rawRole === 'суперадмин'
      ? rawRole
      : 'мастер';
  return {
    id: Number(row.id),
    first_name: String(row.first_name ?? '').trim(),
    last_name: row.last_name ? String(row.last_name).trim() : null,
    phone: String(row.phone ?? '').trim(),
    role,
    is_disabled: Boolean(row.is_disabled),
    email: row.email ? String(row.email).trim() : null,
    login: row.login ? String(row.login).trim() : null,
    telegram_id: row.telegram_id ? String(row.telegram_id).trim() : null,
    telegram_username: row.telegram_username ? String(row.telegram_username).trim() : null,
    onboarding_done: Boolean(row.onboarding_done),
    test_done: Boolean(row.test_done),
    test_errors: toNum(row.test_errors),
    avatar_url: row.avatar_url ? String(row.avatar_url).trim() : null,
  };
}

function sortEmployees(list: EmployeeRecord[]): EmployeeRecord[] {
  return [...list].sort((a, b) => {
    if (a.is_disabled !== b.is_disabled) return a.is_disabled ? 1 : -1;
    const roleDiff = (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9);
    if (roleDiff !== 0) return roleDiff;
    const nameA = [a.first_name, a.last_name].filter(Boolean).join(' ');
    const nameB = [b.first_name, b.last_name].filter(Boolean).join(' ');
    return nameA.localeCompare(nameB, 'ru');
  });
}

/* ---------- Supabase REST (service_role, только сервер) ---------- */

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
  if (!res.ok) {
    throw new Error('Supabase: ошибка запроса ' + res.status);
  }
  return res;
}

/* ---------- Локальный fallback (.admin-local/employees.json) ---------- */

interface LocalEmployeeRow extends Record<string, unknown> {
  id: number;
  first_name: string;
  last_name: string | null;
  phone?: string;
  role: AdminRole;
  is_disabled: boolean;
  email: string | null;
  login: string | null;
  password_hash?: string | null;
  failed_login_count?: number;
  telegram_id?: string | null;
  telegram_username?: string | null;
  invite_token?: string | null;
  onboarding_done?: boolean;
  test_done?: boolean;
  test_errors?: number | null;
  avatar_url?: string | null;
}

const LOCAL_DIR = path.join(process.cwd(), '.admin-local');
const EMPLOYEES_FILE = path.join(LOCAL_DIR, 'employees.json');

const LOCAL_DEFAULT_PHONES: Record<number, string> = {
  1: '+375 (29) 100-00-01',
  2: '+375 (29) 100-00-02',
  3: '+375 (29) 100-00-03',
  4: '+375 (29) 100-00-04',
  5: '+375 (29) 100-00-05',
};

const g = globalThis as unknown as { __viautoLocalEmployees?: LocalEmployeeRow[] };

async function readLocalRows(): Promise<LocalEmployeeRow[]> {
  try {
    const raw = await fs.readFile(EMPLOYEES_FILE, 'utf8');
    const parsed = JSON.parse(raw) as LocalEmployeeRow[];
    if (Array.isArray(parsed)) {
      return parsed.map((r) => ({
        ...r,
        phone: r.phone ?? LOCAL_DEFAULT_PHONES[r.id] ?? '+375 (29) 000-00-00',
        telegram_id: r.telegram_id ?? null,
        telegram_username: r.telegram_username ?? null,
        onboarding_done: Boolean(r.onboarding_done),
        test_done: Boolean(r.test_done),
        test_errors: toNum(r.test_errors),
        avatar_url: r.avatar_url ? String(r.avatar_url).trim() : null,
      }));
    }
  } catch {
    // файла нет — используем память или стартовый набор
  }
  if (g.__viautoLocalEmployees) return g.__viautoLocalEmployees;
  const fallback: LocalEmployeeRow[] = [
    {
      id: 1,
      first_name: 'Тестовый',
      last_name: 'Владелец',
      phone: LOCAL_DEFAULT_PHONES[1],
      role: 'владелец',
      is_disabled: false,
      email: 'vladelec.test@example.invalid',
      login: 'vladelec',
      telegram_id: null,
      telegram_username: null,
      onboarding_done: true,
      test_done: true,
      test_errors: 0,
    },
    {
      id: 2,
      first_name: 'Тестовый',
      last_name: 'Администратор',
      phone: LOCAL_DEFAULT_PHONES[2],
      role: 'администратор',
      is_disabled: false,
      email: 'admin.test@example.invalid',
      login: 'admin',
      telegram_id: null,
      telegram_username: null,
      onboarding_done: false,
      test_done: false,
      test_errors: null,
    },
    {
      id: 4,
      first_name: 'Тестовый',
      last_name: 'Мастер',
      phone: LOCAL_DEFAULT_PHONES[4],
      role: 'мастер',
      is_disabled: false,
      email: null,
      login: 'master',
      telegram_id: '123456789',
      telegram_username: 'ivan_master',
      onboarding_done: true,
      test_done: true,
      test_errors: 0,
    },
  ];
  g.__viautoLocalEmployees = fallback;
  return fallback;
}

async function writeLocalRows(rows: LocalEmployeeRow[]): Promise<void> {
  g.__viautoLocalEmployees = rows;
  try {
    await fs.mkdir(LOCAL_DIR, { recursive: true });
    const tmp = EMPLOYEES_FILE + '.tmp';
    await fs.writeFile(tmp, JSON.stringify(rows, null, 2));
    await fs.rename(tmp, EMPLOYEES_FILE);
  } catch {
    // read-only FS: держим в памяти процесса
  }
}

/* ---------- Публичные операции ---------- */

export async function listEmployees(): Promise<EmployeeRecord[]> {
  if (storeMode() === 'supabase') {
    const res = await sb('employees?select=' + SAFE_SELECT + '&order=id.asc');
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    return sortEmployees(rows.map(toSafeRecord));
  }
  const rows = await readLocalRows();
  return sortEmployees(rows.map(toSafeRecord));
}

export async function createEmployee(input: EmployeeWriteInput): Promise<EmployeeMutationResult> {
  const formattedPhone = formatEmployeePhone(input.phone);
  const targetDigits = normalizePhoneDigits(formattedPhone);

  const existing = await listEmployees();
  const duplicate = existing.find((e) => normalizePhoneDigits(e.phone) === targetDigits);
  if (duplicate) {
    const dupName = [duplicate.first_name, duplicate.last_name].filter(Boolean).join(' ');
    return {
      ok: false,
      error: 'Сотрудник с таким телефоном уже есть (' + dupName + ').',
      fieldErrors: { phone: 'Этот номер уже привязан к другому сотруднику.' },
    };
  }

  const payload = {
    first_name: input.first_name,
    last_name: input.last_name,
    phone: formattedPhone,
    role: input.role,
    email: input.email,
    telegram_username: input.telegram_username,
    is_disabled: false,
  };

  if (storeMode() === 'supabase') {
    const res = await sb('employees?select=' + SAFE_SELECT, {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(payload),
    });
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    if (!rows[0]) return { ok: false, error: 'Не удалось сохранить сотрудника.' };
    return { ok: true, employee: toSafeRecord(rows[0]) };
  }

  const rows = await readLocalRows();
  const nextId = rows.reduce((max, r) => Math.max(max, Number(r.id) || 0), 0) + 1;
  const created: LocalEmployeeRow = {
    id: nextId,
    ...payload,
    login: null,
    password_hash: null,
    failed_login_count: 0,
    telegram_id: null,
    onboarding_done: false,
    test_done: false,
    test_errors: null,
  };
  await writeLocalRows([...rows, created]);
  return { ok: true, employee: toSafeRecord(created) };
}

export async function updateEmployeeRecord(
  id: number,
  input: EmployeeWriteInput,
  actorId: number,
): Promise<EmployeeMutationResult> {
  const existing = await listEmployees();
  const current = existing.find((e) => e.id === id);
  if (!current) {
    return { ok: false, error: 'Сотрудник не найден.' };
  }

  if (id === actorId && ADMIN_ROLES.includes(current.role) && !ADMIN_ROLES.includes(input.role)) {
    return {
      ok: false,
      error: 'Нельзя понизить собственную роль до мастера, иначе вы потеряете доступ в админку.',
      fieldErrors: { role: 'Нельзя снять с себя права администратора.' },
    };
  }

  const formattedPhone = formatEmployeePhone(input.phone);
  const targetDigits = normalizePhoneDigits(formattedPhone);
  const duplicate = existing.find(
    (e) => e.id !== id && normalizePhoneDigits(e.phone) === targetDigits,
  );
  if (duplicate) {
    const dupName = [duplicate.first_name, duplicate.last_name].filter(Boolean).join(' ');
    return {
      ok: false,
      error: 'Этот номер уже используется у сотрудника ' + dupName + '.',
      fieldErrors: { phone: 'Этот номер уже привязан к другому сотруднику.' },
    };
  }

  const patch = {
    first_name: input.first_name,
    last_name: input.last_name,
    phone: formattedPhone,
    role: input.role,
    email: input.email,
    telegram_username: input.telegram_username,
  };

  if (storeMode() === 'supabase') {
    const res = await sb('employees?id=eq.' + encodeURIComponent(String(id)) + '&select=' + SAFE_SELECT, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(patch),
    });
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    if (!rows[0]) return { ok: false, error: 'Не удалось обновить сотрудника.' };
    return { ok: true, employee: toSafeRecord(rows[0]) };
  }

  const rows = await readLocalRows();
  let updated: LocalEmployeeRow | null = null;
  const next = rows.map((r) => {
    if (r.id !== id) return r;
    updated = { ...r, ...patch };
    return updated;
  });
  if (!updated) return { ok: false, error: 'Сотрудник не найден.' };
  await writeLocalRows(next);
  return { ok: true, employee: toSafeRecord(updated) };
}

export async function toggleEmployeeDisabled(
  id: number,
  is_disabled: boolean,
  actorId: number,
): Promise<EmployeeMutationResult> {
  if (id === actorId && is_disabled) {
    return { ok: false, error: 'Нельзя отключить собственную учётную запись.' };
  }

  if (storeMode() === 'supabase') {
    const res = await sb('employees?id=eq.' + encodeURIComponent(String(id)) + '&select=' + SAFE_SELECT, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ is_disabled }),
    });
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    if (!rows[0]) return { ok: false, error: 'Сотрудник не найден.' };
    return { ok: true, employee: toSafeRecord(rows[0]) };
  }

  const rows = await readLocalRows();
  let updated: LocalEmployeeRow | null = null;
  const next = rows.map((r) => {
    if (r.id !== id) return r;
    updated = { ...r, is_disabled };
    return updated;
  });
  if (!updated) return { ok: false, error: 'Сотрудник не найден.' };
  await writeLocalRows(next);
  return { ok: true, employee: toSafeRecord(updated) };
}

/* ---------- История смен сотрудника ---------- */

function minskYearMonth(now = new Date()): { monthStart: string; nextMonthStart: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Minsk',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const year = Number(parts.find((p) => p.type === 'year')?.value ?? now.getUTCFullYear());
  const month = Number(parts.find((p) => p.type === 'month')?.value ?? now.getUTCMonth() + 1);
  const mm = String(month).padStart(2, '0');
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nmm = String(nextMonth).padStart(2, '0');
  return {
    monthStart: year + '-' + mm + '-01',
    nextMonthStart: nextYear + '-' + nmm + '-01',
  };
}

interface RawPersonalShift {
  id: number;
  work_date: string;
  started_at: string;
  ended_at: string | null;
  hours: number | string | null;
  manual_hours: number | string | null;
  hours_note: string | null;
  opened_by_brigadier_no_geo: boolean;
}

interface RawPause {
  id: number;
  personal_shift_id: number;
  started_at: string;
  planned_minutes: number | null;
  ended_at: string | null;
}

export async function getEmployeeHistory(employeeId: number): Promise<EmployeeHistory> {
  if (storeMode() !== 'supabase') {
    return { monthShiftsCount: 0, monthHours: 0, shifts: [] };
  }

  const empEq = encodeURIComponent(String(employeeId));
  const { monthStart, nextMonthStart } = minskYearMonth();

  const [recentRes, monthRes] = await Promise.all([
    sb(
      'personal_shifts?select=id,work_date,started_at,ended_at,hours,manual_hours,hours_note,opened_by_brigadier_no_geo' +
        '&employee_id=eq.' +
        empEq +
        '&order=work_date.desc,started_at.desc&limit=20',
    ),
    sb(
      'personal_shifts?select=id,hours,manual_hours' +
        '&employee_id=eq.' +
        empEq +
        '&work_date=gte.' +
        monthStart +
        '&work_date=lt.' +
        nextMonthStart,
    ),
  ]);

  const rawShifts = (await recentRes.json()) as RawPersonalShift[];
  const monthRows = (await monthRes.json()) as Array<{
    id: number;
    hours: number | string | null;
    manual_hours: number | string | null;
  }>;

  const pauseMap = new Map<number, { count: number; minutes: number }>();
  if (rawShifts.length > 0) {
    const ids = rawShifts.map((s) => Number(s.id)).filter(Number.isFinite);
    if (ids.length > 0) {
      const pRes = await sb(
        'pauses?select=id,personal_shift_id,started_at,planned_minutes,ended_at' +
          '&personal_shift_id=in.(' +
          ids.join(',') +
          ')',
      );
      const pauses = (await pRes.json()) as RawPause[];
      for (const p of pauses) {
        const sid = Number(p.personal_shift_id);
        let mins = 0;
        if (p.ended_at && p.started_at) {
          const diff = Date.parse(p.ended_at) - Date.parse(p.started_at);
          if (Number.isFinite(diff) && diff > 0) {
            mins = Math.round(diff / 60000);
          }
        } else if (typeof p.planned_minutes === 'number' && p.planned_minutes > 0) {
          mins = p.planned_minutes;
        }
        const cur = pauseMap.get(sid) ?? { count: 0, minutes: 0 };
        cur.count += 1;
        cur.minutes += mins;
        pauseMap.set(sid, cur);
      }
    }
  }

  let totalHours = 0;
  for (const m of monthRows) {
    const mh = toNum(m.manual_hours);
    const h = toNum(m.hours);
    totalHours += mh ?? h ?? 0;
  }

  const shifts: ShiftHistoryItem[] = rawShifts.map((s) => {
    const sid = Number(s.id);
    const p = pauseMap.get(sid);
    return {
      id: sid,
      work_date: String(s.work_date),
      started_at: String(s.started_at),
      ended_at: s.ended_at ? String(s.ended_at) : null,
      hours: toNum(s.hours),
      manual_hours: toNum(s.manual_hours),
      hours_note: s.hours_note ? String(s.hours_note).trim() : null,
      opened_by_brigadier_no_geo: Boolean(s.opened_by_brigadier_no_geo),
      pausesCount: p?.count ?? 0,
      pausesMinutes: p?.minutes ?? 0,
    };
  });

  return {
    monthShiftsCount: monthRows.length,
    monthHours: Math.round(totalHours * 10) / 10,
    shifts,
  };
}

export async function ensureEmployeeInviteToken(employeeId: number): Promise<string> {
  if (storeMode() === 'supabase') {
    const eqId = encodeURIComponent(String(employeeId));
    const res = await sb('employees?select=id,invite_token&id=eq.' + eqId);
    const rows = (await res.json()) as Array<{ id: number; invite_token: string | null }>;
    const row = rows[0];
    if (!row) throw new Error('Сотрудник не найден.');
    if (row.invite_token && row.invite_token.trim()) {
      return row.invite_token.trim();
    }
    const token = randomBytes(12).toString('hex');
    await sb('employees?id=eq.' + eqId, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ invite_token: token }),
    });
    return token;
  }

  const rows = await readLocalRows();
  const existing = rows.find((r) => r.id === employeeId);
  if (!existing) throw new Error('Сотрудник не найден.');
  if (existing.invite_token && existing.invite_token.trim()) {
    return existing.invite_token.trim();
  }
  const token = randomBytes(12).toString('hex');
  const next = rows.map((r) => (r.id === employeeId ? { ...r, invite_token: token } : r));
  await writeLocalRows(next);
  return token;
}

export async function listOnShiftEmployeeIds(): Promise<number[]> {
  if (storeMode() !== 'supabase') return [];

  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Minsk',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  try {
    const res = await sb(
      'personal_shifts?select=employee_id&work_date=eq.' +
        today +
        '&ended_at=is.null',
    );
    const rows = (await res.json()) as Array<{ employee_id: number }>;
    const ids = new Set<number>();
    for (const row of rows) {
      const id = Number(row.employee_id);
      if (Number.isInteger(id) && id > 0) ids.add(id);
    }
    return Array.from(ids);
  } catch {
    return [];
  }
}

const AVATAR_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const AVATAR_PUBLIC_PREFIX = '/storage/v1/object/public/avatars/';

function extractAvatarObjectPath(url: string | null): string | null {
  if (!url) return null;
  const idx = url.indexOf(AVATAR_PUBLIC_PREFIX);
  if (idx < 0) return null;
  const rest = url.slice(idx + AVATAR_PUBLIC_PREFIX.length).split(/[?#]/)[0]?.trim();
  return rest ? rest : null;
}

async function deleteAvatarObjectBestEffort(objectPath: string | null): Promise<void> {
  if (!objectPath || storeMode() !== 'supabase') return;
  try {
    const base = process.env.SUPABASE_URL!.replace(/\/$/, '');
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    await fetch(base + '/storage/v1/object/avatars/' + encodeURI(objectPath), {
      method: 'DELETE',
      cache: 'no-store',
      headers: {
        apikey: key,
        Authorization: 'Bearer ' + key,
      },
    });
  } catch {
    // best-effort cleanup
  }
}

export async function uploadEmployeeAvatar(
  employeeId: number,
  bytes: Uint8Array,
  contentType: string,
): Promise<EmployeeMutationResult> {
  const ext = AVATAR_MIME_TO_EXT[contentType];
  if (!ext) {
    return { ok: false, error: 'Поддерживаются только JPG, PNG и WebP.' };
  }
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_AVATAR_BYTES) {
    return { ok: false, error: 'Размер фото не должен превышать 2 МБ.' };
  }

  if (storeMode() === 'supabase') {
    const base = process.env.SUPABASE_URL!.replace(/\/$/, '');
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const empEq = encodeURIComponent(String(employeeId));

    let oldPath: string | null = null;
    try {
      const curRes = await sb('employees?select=avatar_url&id=eq.' + empEq + '&limit=1');
      const curRows = (await curRes.json()) as Array<{ avatar_url?: string | null }>;
      oldPath = extractAvatarObjectPath(curRows[0]?.avatar_url ?? null);
    } catch {
      oldPath = null;
    }

    const objectPath = 'employee-' + employeeId + '-' + Date.now() + '.' + ext;
    const uploadRes = await fetch(base + '/storage/v1/object/avatars/' + objectPath, {
      method: 'POST',
      cache: 'no-store',
      headers: {
        apikey: key,
        Authorization: 'Bearer ' + key,
        'Content-Type': contentType,
        'x-upsert': 'true',
      },
      body: Buffer.from(bytes),
    });

    if (!uploadRes.ok) {
      return { ok: false, error: 'Не удалось загрузить фото в хранилище.' };
    }

    const publicUrl = base + AVATAR_PUBLIC_PREFIX + objectPath;
    const patchRes = await sb('employees?id=eq.' + empEq + '&select=' + SAFE_SELECT, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ avatar_url: publicUrl }),
    });
    const updatedRows = (await patchRes.json()) as Array<Record<string, unknown>>;
    if (!updatedRows[0]) {
      await deleteAvatarObjectBestEffort(objectPath);
      return { ok: false, error: 'Сотрудник не найден.' };
    }

    if (oldPath && oldPath !== objectPath) {
      await deleteAvatarObjectBestEffort(oldPath);
    }

    return { ok: true, employee: toSafeRecord(updatedRows[0]) };
  }

  const rows = await readLocalRows();
  const idx = rows.findIndex((r) => r.id === employeeId);
  if (idx < 0) {
    return { ok: false, error: 'Сотрудник не найден.' };
  }
  const dataUrl = 'data:' + contentType + ';base64,' + Buffer.from(bytes).toString('base64');
  const updated: LocalEmployeeRow = { ...rows[idx], avatar_url: dataUrl };
  const next = rows.map((r, i) => (i === idx ? updated : r));
  await writeLocalRows(next);
  return { ok: true, employee: toSafeRecord(updated) };
}

export async function removeEmployeeAvatar(employeeId: number): Promise<EmployeeMutationResult> {
  if (storeMode() === 'supabase') {
    const empEq = encodeURIComponent(String(employeeId));
    let oldPath: string | null = null;
    try {
      const curRes = await sb('employees?select=avatar_url&id=eq.' + empEq + '&limit=1');
      const curRows = (await curRes.json()) as Array<{ avatar_url?: string | null }>;
      oldPath = extractAvatarObjectPath(curRows[0]?.avatar_url ?? null);
    } catch {
      oldPath = null;
    }

    const patchRes = await sb('employees?id=eq.' + empEq + '&select=' + SAFE_SELECT, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ avatar_url: null }),
    });
    const updatedRows = (await patchRes.json()) as Array<Record<string, unknown>>;
    if (!updatedRows[0]) {
      return { ok: false, error: 'Сотрудник не найден.' };
    }

    if (oldPath) {
      await deleteAvatarObjectBestEffort(oldPath);
    }

    return { ok: true, employee: toSafeRecord(updatedRows[0]) };
  }

  const rows = await readLocalRows();
  const idx = rows.findIndex((r) => r.id === employeeId);
  if (idx < 0) {
    return { ok: false, error: 'Сотрудник не найден.' };
  }
  const updated: LocalEmployeeRow = { ...rows[idx], avatar_url: null };
  const next = rows.map((r, i) => (i === idx ? updated : r));
  await writeLocalRows(next);
  return { ok: true, employee: toSafeRecord(updated) };
}
