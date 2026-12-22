import { promises as fs } from 'fs';
import path from 'path';
import { storeMode } from './store';

/**
 * Хранилище бригад и их составов для таба «Бригады» в разделе «Персонал» (/brigady).
 *
 * Dual-mode:
 * 1. Supabase REST (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY, только сервер):
 *    таблицы public.brigades и public.brigade_members.
 * 2. Локальный fallback: .admin-local/brigades.json.
 */

export interface BrigadeRecord {
  id: number;
  name: string;
  brigadier_id: number | null;
  note: string | null;
  is_active: boolean;
  created_at: string;
  member_ids: number[];
}

export interface CreateBrigadeInput {
  name: string;
  note: string | null;
  memberIds: number[];
  brigadierId: number | null;
}

export interface UpdateBrigadeInput {
  name: string;
  note: string | null;
}

interface RawBrigadeRow {
  id: number;
  name: string;
  brigadier_id: number | null;
  note: string | null;
  is_active: boolean;
  created_at: string;
}

interface RawMemberRow {
  brigade_id: number;
  employee_id: number;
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

/* ---------- Локальный fallback (.admin-local/brigades.json) ---------- */

const LOCAL_DIR = path.join(process.cwd(), '.admin-local');
const BRIGADES_FILE = path.join(LOCAL_DIR, 'brigades.json');

const g = globalThis as unknown as { __viautoLocalBrigades?: BrigadeRecord[] };

async function readLocalBrigades(): Promise<BrigadeRecord[]> {
  try {
    const raw = await fs.readFile(BRIGADES_FILE, 'utf8');
    const parsed = JSON.parse(raw) as BrigadeRecord[];
    if (Array.isArray(parsed)) return parsed;
  } catch {
    // файла ещё нет
  }
  if (g.__viautoLocalBrigades) return g.__viautoLocalBrigades;
  g.__viautoLocalBrigades = [];
  return [];
}

async function writeLocalBrigades(list: BrigadeRecord[]): Promise<void> {
  g.__viautoLocalBrigades = list;
  try {
    await fs.mkdir(LOCAL_DIR, { recursive: true });
    const tmp = BRIGADES_FILE + '.tmp';
    await fs.writeFile(tmp, JSON.stringify(list, null, 2));
    await fs.rename(tmp, BRIGADES_FILE);
  } catch {
    // read-only FS: держим в памяти процесса
  }
}

/* ---------- Публичные операции ---------- */

export async function listBrigades(): Promise<BrigadeRecord[]> {
  if (storeMode() === 'supabase') {
    const [bRes, mRes] = await Promise.all([
      sb('brigades?select=id,name,brigadier_id,note,is_active,created_at&order=id.asc'),
      sb('brigade_members?select=brigade_id,employee_id&order=added_at.asc'),
    ]);
    const bRows = (await bRes.json()) as RawBrigadeRow[];
    const mRows = (await mRes.json()) as RawMemberRow[];

    const byBrigade = new Map<number, number[]>();
    for (const m of mRows) {
      const bid = Number(m.brigade_id);
      const eid = Number(m.employee_id);
      const arr = byBrigade.get(bid) ?? [];
      if (!arr.includes(eid)) arr.push(eid);
      byBrigade.set(bid, arr);
    }

    return bRows.map((b) => ({
      id: Number(b.id),
      name: String(b.name).trim(),
      brigadier_id: b.brigadier_id === null ? null : Number(b.brigadier_id),
      note: b.note ? String(b.note).trim() : null,
      is_active: Boolean(b.is_active),
      created_at: String(b.created_at),
      member_ids: byBrigade.get(Number(b.id)) ?? [],
    }));
  }

  return readLocalBrigades();
}

export async function createBrigade(input: CreateBrigadeInput): Promise<BrigadeRecord[]> {
  const uniqueMembers = Array.from(
    new Set(
      input.memberIds.filter((id) => Number.isInteger(id) && id > 0),
    ),
  );

  if (storeMode() === 'supabase') {
    const res = await sb('brigades?select=id,name,brigadier_id,note,is_active,created_at', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        name: input.name,
        note: input.note,
        brigadier_id: null,
        is_active: true,
      }),
    });
    const rows = (await res.json()) as RawBrigadeRow[];
    const created = rows[0];
    if (!created) throw new Error('Не удалось создать бригаду.');

    if (uniqueMembers.length > 0) {
      await sb('brigade_members', {
        method: 'POST',
        headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
        body: JSON.stringify(
          uniqueMembers.map((employee_id) => ({
            brigade_id: Number(created.id),
            employee_id,
          })),
        ),
      });
    }

    return listBrigades();
  }

  const list = await readLocalBrigades();
  const nextId = list.reduce((max, b) => Math.max(max, b.id), 0) + 1;
  const created: BrigadeRecord = {
    id: nextId,
    name: input.name,
    brigadier_id: null,
    note: input.note,
    is_active: true,
    created_at: new Date().toISOString(),
    member_ids: uniqueMembers,
  };
  const next = [...list, created];
  await writeLocalBrigades(next);
  return next;
}

export async function updateBrigade(
  id: number,
  input: UpdateBrigadeInput,
): Promise<BrigadeRecord[]> {
  if (storeMode() === 'supabase') {
    await sb('brigades?id=eq.' + encodeURIComponent(String(id)), {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ name: input.name, note: input.note }),
    });
    return listBrigades();
  }

  const list = await readLocalBrigades();
  const next = list.map((b) =>
    b.id === id ? { ...b, name: input.name, note: input.note } : b,
  );
  await writeLocalBrigades(next);
  return next;
}

export async function deleteBrigade(id: number): Promise<BrigadeRecord[]> {
  if (storeMode() === 'supabase') {
    await sb('brigades?id=eq.' + encodeURIComponent(String(id)), {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    });
    return listBrigades();
  }

  const list = await readLocalBrigades();
  const next = list.filter((b) => b.id !== id);
  await writeLocalBrigades(next);
  return next;
}

export async function addMemberToBrigade(
  brigadeId: number,
  employeeId: number,
): Promise<BrigadeRecord[]> {
  if (storeMode() === 'supabase') {
    await sb('brigade_members', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify({ brigade_id: brigadeId, employee_id: employeeId }),
    });
    return listBrigades();
  }

  const list = await readLocalBrigades();
  const next = list.map((b) => {
    if (b.id !== brigadeId) return b;
    if (b.member_ids.includes(employeeId)) return b;
    return { ...b, member_ids: [...b.member_ids, employeeId] };
  });
  await writeLocalBrigades(next);
  return next;
}

export async function removeMemberFromBrigade(
  brigadeId: number,
  employeeId: number,
): Promise<BrigadeRecord[]> {
  if (storeMode() === 'supabase') {
    const bid = encodeURIComponent(String(brigadeId));
    const eid = encodeURIComponent(String(employeeId));
    await sb('brigade_members?brigade_id=eq.' + bid + '&employee_id=eq.' + eid, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    });
    // Если этот сотрудник был бригадиром данной бригады — сбрасываем brigadier_id
    await sb('brigades?id=eq.' + bid + '&brigadier_id=eq.' + eid, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ brigadier_id: null }),
    });
    return listBrigades();
  }

  const list = await readLocalBrigades();
  const next = list.map((b) => {
    if (b.id !== brigadeId) return b;
    return {
      ...b,
      member_ids: b.member_ids.filter((m) => m !== employeeId),
      brigadier_id: b.brigadier_id === employeeId ? null : b.brigadier_id,
    };
  });
  await writeLocalBrigades(next);
  return next;
}

export async function moveMemberToBrigade(
  fromBrigadeId: number,
  toBrigadeId: number,
  employeeId: number,
): Promise<BrigadeRecord[]> {
  if (fromBrigadeId === toBrigadeId) return listBrigades();

  if (storeMode() === 'supabase') {
    const fromEq = encodeURIComponent(String(fromBrigadeId));
    const eidEq = encodeURIComponent(String(employeeId));
    await Promise.all([
      sb('brigade_members?brigade_id=eq.' + fromEq + '&employee_id=eq.' + eidEq, {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' },
      }),
      sb('brigades?id=eq.' + fromEq + '&brigadier_id=eq.' + eidEq, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ brigadier_id: null }),
      }),
      sb('brigade_members', {
        method: 'POST',
        headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
        body: JSON.stringify({ brigade_id: toBrigadeId, employee_id: employeeId }),
      }),
    ]);
    return listBrigades();
  }

  const list = await readLocalBrigades();
  const next = list.map((b) => {
    if (b.id === fromBrigadeId) {
      return {
        ...b,
        member_ids: b.member_ids.filter((m) => m !== employeeId),
        brigadier_id: b.brigadier_id === employeeId ? null : b.brigadier_id,
      };
    }
    if (b.id === toBrigadeId) {
      if (b.member_ids.includes(employeeId)) return b;
      return { ...b, member_ids: [...b.member_ids, employeeId] };
    }
    return b;
  });
  await writeLocalBrigades(next);
  return next;
}

export async function setBrigadeBrigadier(
  brigadeId: number,
  employeeId: number | null,
): Promise<BrigadeRecord[]> {
  if (storeMode() === 'supabase') {
    const bid = encodeURIComponent(String(brigadeId));
    if (employeeId !== null) {
      await sb('brigade_members', {
        method: 'POST',
        headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
        body: JSON.stringify({ brigade_id: brigadeId, employee_id: employeeId }),
      });
    }
    await sb('brigades?id=eq.' + bid, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ brigadier_id: employeeId }),
    });
    return listBrigades();
  }

  const list = await readLocalBrigades();
  const next = list.map((b) => {
    if (b.id !== brigadeId) return b;
    const member_ids =
      employeeId !== null && !b.member_ids.includes(employeeId)
        ? [...b.member_ids, employeeId]
        : b.member_ids;
    return { ...b, brigadier_id: employeeId, member_ids };
  });
  await writeLocalBrigades(next);
  return next;
}
