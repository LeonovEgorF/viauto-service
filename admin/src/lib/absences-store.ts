import { promises as fs } from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { storeMode } from './store';
import {
  getActiveAbsenceForDate,
  isAbsenceType,
  validateAbsenceInput,
  type AbsenceInput,
  type AbsenceType,
  type StaffAbsence,
} from './absences';

/**
 * Хранилище отсутствий сотрудников (public.staff_absences).
 * 1. Supabase REST (service_role, только сервер).
 * 2. Локальный fallback: .admin-local/staff-absences.json.
 */

export type AbsenceMutationResult =
  | { ok: true; absences: StaffAbsence[] }
  | { ok: false; error: string };

const SELECT =
  'select=id,staff_id,type,start_date,end_date,note,status,source,created_at,updated_at';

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

function normalizeRow(raw: Record<string, unknown>): StaffAbsence | null {
  const id = typeof raw.id === 'string' ? raw.id : null;
  const staffId = Number(raw.staff_id);
  const type = raw.type;
  if (!id || !Number.isInteger(staffId) || !isAbsenceType(type)) return null;
  const status = raw.status === 'pending' || raw.status === 'rejected' ? raw.status : 'approved';
  const source = raw.source === 'master_pwa' ? 'master_pwa' : 'admin';
  return {
    id,
    staff_id: staffId,
    type: type as AbsenceType,
    start_date: String(raw.start_date).slice(0, 10),
    end_date: raw.end_date ? String(raw.end_date).slice(0, 10) : null,
    note: typeof raw.note === 'string' && raw.note ? raw.note : null,
    status,
    source,
    created_at: typeof raw.created_at === 'string' ? raw.created_at : '',
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : '',
  };
}

const LOCAL_DIR = path.join(process.cwd(), '.admin-local');
const LOCAL_FILE = path.join(LOCAL_DIR, 'staff-absences.json');
const g = globalThis as unknown as { __viautoLocalAbsences?: StaffAbsence[] };

async function readLocal(): Promise<StaffAbsence[]> {
  try {
    const raw = await fs.readFile(LOCAL_FILE, 'utf8');
    const parsed = JSON.parse(raw) as StaffAbsence[];
    if (Array.isArray(parsed)) return parsed;
  } catch {
    // файла ещё нет
  }
  return g.__viautoLocalAbsences ?? [];
}

async function writeLocal(list: StaffAbsence[]): Promise<void> {
  g.__viautoLocalAbsences = list;
  try {
    await fs.mkdir(LOCAL_DIR, { recursive: true });
    const tmp = LOCAL_FILE + '.tmp';
    await fs.writeFile(tmp, JSON.stringify(list, null, 2));
    await fs.rename(tmp, LOCAL_FILE);
  } catch {
    // read-only FS: держим в памяти процесса
  }
}

function sortAbsences(list: StaffAbsence[]): StaffAbsence[] {
  return [...list].sort((a, b) =>
    a.start_date < b.start_date ? -1 : a.start_date > b.start_date ? 1 : a.created_at < b.created_at ? -1 : 1,
  );
}

export async function listAbsences(): Promise<StaffAbsence[]> {
  if (storeMode() === 'supabase') {
    const res = await sb('staff_absences?' + SELECT + '&order=start_date.asc');
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    return rows.map(normalizeRow).filter((r): r is StaffAbsence => r !== null);
  }
  return sortAbsences(await readLocal());
}

async function listForStaff(staffId: number): Promise<StaffAbsence[]> {
  const all = await listAbsences();
  return all.filter((a) => a.staff_id === staffId);
}

export async function createAbsence(input: AbsenceInput): Promise<AbsenceMutationResult> {
  try {
    const existing = await listForStaff(input.staffId);
    const v = validateAbsenceInput(input, existing);
    if (!v.ok) return v;
    const now = new Date().toISOString();
    if (storeMode() === 'supabase') {
      await sb('staff_absences', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          staff_id: v.value.staffId,
          type: v.value.type,
          start_date: v.value.startDate,
          end_date: v.value.endDate,
          note: v.value.note,
          status: 'approved',
          source: 'admin',
        }),
      });
    } else {
      const list = await readLocal();
      list.push({
        id: randomUUID(),
        staff_id: v.value.staffId,
        type: v.value.type,
        start_date: v.value.startDate,
        end_date: v.value.endDate,
        note: v.value.note,
        status: 'approved',
        source: 'admin',
        created_at: now,
        updated_at: now,
      });
      await writeLocal(list);
    }
    return { ok: true, absences: await listAbsences() };
  } catch {
    return { ok: false, error: 'Не удалось сохранить отсутствие. Попробуйте ещё раз.' };
  }
}

export async function updateAbsence(
  id: string,
  input: AbsenceInput,
): Promise<AbsenceMutationResult> {
  try {
    const all = await listAbsences();
    const current = all.find((a) => a.id === id);
    if (!current) return { ok: false, error: 'Запись отсутствия не найдена.' };
    const v = validateAbsenceInput(
      { ...input, staffId: current.staff_id },
      all.filter((a) => a.staff_id === current.staff_id),
      id,
    );
    if (!v.ok) return v;
    const patch = {
      type: v.value.type,
      start_date: v.value.startDate,
      end_date: v.value.endDate,
      note: v.value.note,
      updated_at: new Date().toISOString(),
    };
    if (storeMode() === 'supabase') {
      await sb('staff_absences?id=eq.' + encodeURIComponent(id), {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(patch),
      });
    } else {
      await writeLocal(all.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    }
    return { ok: true, absences: await listAbsences() };
  } catch {
    return { ok: false, error: 'Не удалось сохранить изменения. Попробуйте ещё раз.' };
  }
}

export async function deleteAbsence(id: string): Promise<AbsenceMutationResult> {
  try {
    if (storeMode() === 'supabase') {
      await sb('staff_absences?id=eq.' + encodeURIComponent(id), {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' },
      });
    } else {
      const all = await readLocal();
      await writeLocal(all.filter((a) => a.id !== id));
    }
    return { ok: true, absences: await listAbsences() };
  } catch {
    return { ok: false, error: 'Не удалось удалить отсутствие. Попробуйте ещё раз.' };
  }
}

/** Закрыть открытый больничный одним кликом: дата окончания = сегодня (или дата начала, если она позже). */
export async function closeSickLeave(
  id: string,
  todayIso: string,
): Promise<AbsenceMutationResult> {
  try {
    const all = await listAbsences();
    const current = all.find((a) => a.id === id);
    if (!current) return { ok: false, error: 'Запись отсутствия не найдена.' };
    if (current.type !== 'sick_leave') {
      return { ok: false, error: 'Закрыть можно только больничный.' };
    }
    if (current.end_date !== null) {
      return { ok: false, error: 'У этого больничного уже есть дата окончания.' };
    }
    const endDate = todayIso < current.start_date ? current.start_date : todayIso;
    const overlap = all.find(
      (a) =>
        a.staff_id === current.staff_id &&
        a.id !== id &&
        a.status !== 'rejected' &&
        a.start_date > current.start_date &&
        a.start_date <= endDate,
    );
    if (overlap) {
      return {
        ok: false,
        error: 'Закрытие пересечётся со следующим отсутствием. Укажите дату окончания вручную.',
      };
    }
    const patch = { end_date: endDate, updated_at: new Date().toISOString() };
    if (storeMode() === 'supabase') {
      await sb('staff_absences?id=eq.' + encodeURIComponent(id), {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(patch),
      });
    } else {
      await writeLocal(all.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    }
    return { ok: true, absences: await listAbsences() };
  } catch {
    return { ok: false, error: 'Не удалось закрыть больничный. Попробуйте ещё раз.' };
  }
}

/** Кто из переданных сотрудников отсутствует в указанный день. */
export async function findAbsentStaffOnDate(
  staffIds: number[],
  isoDate: string,
): Promise<number[]> {
  if (staffIds.length === 0) return [];
  let all: StaffAbsence[] = [];
  try {
    all = await listAbsences();
  } catch {
    return [];
  }
  return staffIds.filter((id) => getActiveAbsenceForDate(all, id, isoDate) !== null);
}
