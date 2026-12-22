import { promises as fs } from 'fs';
import path from 'path';
import { storeMode } from './store';
import { listBrigades, type BrigadeRecord } from './brigades-store';

/**
 * Хранилище планового графика смен (таблица public.shift_schedule).
 *
 * Dual-mode:
 * 1. Supabase REST (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY).
 * 2. Локальный режим: .admin-local/shift-schedule.json.
 */

export type SchedulePattern = '2/2' | '3/3' | '5/2';

export interface ShiftScheduleEntry {
  workDate: string;
  brigadeId: number | null;
  brigadierId: number | null;
  memberIds: number[];
  isDayOff: boolean;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertScheduleDayInput {
  workDate: string;
  brigadeId?: number | null;
  brigadierId?: number | null;
  memberIds?: number[];
  isDayOff?: boolean;
  note?: string | null;
}

export interface ApplySchedulePatternInput {
  pattern: SchedulePattern;
  startDate: string;
  endDate: string;
  primaryBrigadeId: number;
  secondaryBrigadeId?: number | null;
  overwriteExisting?: boolean;
  /** Рабочие дни СТО: 1=Пн … 7=Вс. По умолчанию Пн–Пт. */
  workingDays?: number[];
  /** Не записывать нерабочие дни СТО (цикл 2/2 и 3/3 идёт только по рабочим). */
  skipNonWorkingDays?: boolean;
}

export interface ApplySchedulePatternResult {
  updatedCount: number;
  skippedCount: number;
  entries: ShiftScheduleEntry[];
}

/* ---------- Утилиты дат (чистый UTC для YYYY-MM-DD, без сдвигов TZ) ---------- */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;
const MAX_PATTERN_DAYS = 93;

export function isValidIsoDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function monthDateRange(month: string): { fromDate: string; toDate: string } {
  if (!MONTH_RE.test(month)) {
    throw new Error('Некорректный формат месяца (ожидается YYYY-MM).');
  }
  const [y, m] = month.split('-').map(Number);
  if (m < 1 || m > 12) {
    throw new Error('Некорректный номер месяца.');
  }
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  const dd = String(lastDay).padStart(2, '0');
  return {
    fromDate: y + '-' + mm + '-01',
    toDate: y + '-' + mm + '-' + dd,
  };
}

function listDatesInclusive(startDate: string, endDate: string): string[] {
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  if (endMs < startMs) {
    throw new Error('Дата окончания не может быть раньше даты начала.');
  }
  const totalDays = Math.floor((endMs - startMs) / 86400000) + 1;
  if (totalDays > MAX_PATTERN_DAYS) {
    throw new Error('За один раз можно заполнить не более ' + MAX_PATTERN_DAYS + ' дней.');
  }
  const out: string[] = [];
  for (let i = 0; i < totalDays; i++) {
    const dt = new Date(startMs + i * 86400000);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    out.push(y + '-' + m + '-' + d);
  }
  return out;
}

function utcDayOfWeek(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
}

/** 1=Пн … 7=Вс */
function stoWeekdayFromIso(isoDate: string): number {
  const js = utcDayOfWeek(isoDate);
  return js === 0 ? 7 : js;
}

function normalizeWorkingDays(raw: number[] | undefined): number[] {
  const cleaned = [...new Set((raw ?? []).map(Number).filter((n) => n >= 1 && n <= 7))].sort(
    (a, b) => a - b,
  );
  return cleaned.length > 0 ? cleaned : [1, 2, 3, 4, 5];
}

/* ---------- Нормализация строк ---------- */

interface RawScheduleRow {
  work_date: string;
  brigade_id: number | null;
  brigadier_id: number | null;
  member_ids: number[] | null;
  is_day_off: boolean;
  note: string | null;
  created_at: string;
  updated_at: string;
}

function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function toEntry(row: RawScheduleRow): ShiftScheduleEntry {
  const memberIds = Array.isArray(row.member_ids)
    ? Array.from(new Set(row.member_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0)))
    : [];
  return {
    workDate: String(row.work_date),
    brigadeId: toNum(row.brigade_id),
    brigadierId: toNum(row.brigadier_id),
    memberIds,
    isDayOff: Boolean(row.is_day_off),
    note: row.note ? String(row.note).trim() : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function normalizeUpsertPayload(input: UpsertScheduleDayInput, nowIso: string) {
  if (!isValidIsoDate(input.workDate)) {
    throw new Error('Некорректный формат даты (ожидается YYYY-MM-DD).');
  }
  const note = input.note ? input.note.trim().slice(0, 300) : null;
  const isDayOff = Boolean(input.isDayOff);

  if (isDayOff) {
    return {
      work_date: input.workDate,
      brigade_id: null,
      brigadier_id: null,
      member_ids: [] as number[],
      is_day_off: true,
      note,
      updated_at: nowIso,
    };
  }

  const brigadeId = toNum(input.brigadeId);
  const brigadierId = toNum(input.brigadierId);
  const memberIds = Array.from(
    new Set(
      (input.memberIds ?? [])
        .map(Number)
        .filter((n) => Number.isInteger(n) && n > 0),
    ),
  );
  if (brigadierId !== null && !memberIds.includes(brigadierId)) {
    memberIds.push(brigadierId);
  }

  return {
    work_date: input.workDate,
    brigade_id: brigadeId,
    brigadier_id: brigadierId,
    member_ids: memberIds,
    is_day_off: false,
    note,
    updated_at: nowIso,
  };
}

/* ---------- Supabase REST ---------- */

const SCHEDULE_SELECT =
  'work_date,brigade_id,brigadier_id,member_ids,is_day_off,note,created_at,updated_at';

async function sb(pathAndQuery: string, init: RequestInit = {}): Promise<Response> {
  const base = process.env.SUPABASE_URL!.replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const res = await fetch(base + '/rest/v1/' + pathAndQuery, {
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
    const body = await res.text().catch(() => '');
    throw new Error('Supabase: ошибка запроса ' + res.status + (body ? ' ' + body.slice(0, 120) : ''));
  }
  return res;
}

/* ---------- Локальный fallback (.admin-local/shift-schedule.json) ---------- */

const LOCAL_DIR = path.join(process.cwd(), '.admin-local');
const SCHEDULE_FILE = path.join(LOCAL_DIR, 'shift-schedule.json');

const g = globalThis as unknown as { __viautoLocalShiftSchedule?: RawScheduleRow[] };

async function readLocalRows(): Promise<RawScheduleRow[]> {
  try {
    const raw = await fs.readFile(SCHEDULE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as RawScheduleRow[];
    if (Array.isArray(parsed)) return parsed;
  } catch {
    // файла ещё нет
  }
  if (g.__viautoLocalShiftSchedule) return g.__viautoLocalShiftSchedule;
  g.__viautoLocalShiftSchedule = [];
  return [];
}

async function writeLocalRows(rows: RawScheduleRow[]): Promise<void> {
  const sorted = [...rows].sort((a, b) => a.work_date.localeCompare(b.work_date));
  g.__viautoLocalShiftSchedule = sorted;
  try {
    await fs.mkdir(LOCAL_DIR, { recursive: true });
    const tmp = SCHEDULE_FILE + '.tmp';
    await fs.writeFile(tmp, JSON.stringify(sorted, null, 2));
    await fs.rename(tmp, SCHEDULE_FILE);
  } catch {
    // read-only FS: держим в памяти процесса
  }
}

/* ---------- Публичные операции ---------- */

export async function listScheduleRange(
  fromDate: string,
  toDate: string,
): Promise<ShiftScheduleEntry[]> {
  if (!isValidIsoDate(fromDate) || !isValidIsoDate(toDate)) {
    throw new Error('Некорректный диапазон дат.');
  }

  if (storeMode() === 'supabase') {
    const res = await sb(
      'shift_schedule?select=' +
        SCHEDULE_SELECT +
        '&work_date=gte.' +
        encodeURIComponent(fromDate) +
        '&work_date=lte.' +
        encodeURIComponent(toDate) +
        '&order=work_date.asc',
    );
    const rows = (await res.json()) as RawScheduleRow[];
    return rows.map(toEntry);
  }

  const rows = await readLocalRows();
  return rows
    .filter((r) => r.work_date >= fromDate && r.work_date <= toDate)
    .sort((a, b) => a.work_date.localeCompare(b.work_date))
    .map(toEntry);
}

export async function getScheduleForDate(
  workDate: string,
): Promise<ShiftScheduleEntry | null> {
  if (!isValidIsoDate(workDate)) return null;

  if (storeMode() === 'supabase') {
    const res = await sb(
      'shift_schedule?select=' +
        SCHEDULE_SELECT +
        '&work_date=eq.' +
        encodeURIComponent(workDate) +
        '&limit=1',
    );
    const rows = (await res.json()) as RawScheduleRow[];
    return rows[0] ? toEntry(rows[0]) : null;
  }

  const rows = await readLocalRows();
  const found = rows.find((r) => r.work_date === workDate);
  return found ? toEntry(found) : null;
}

export async function upsertScheduleDay(
  input: UpsertScheduleDayInput,
): Promise<ShiftScheduleEntry> {
  const nowIso = new Date().toISOString();
  const payload = normalizeUpsertPayload(input, nowIso);

  if (storeMode() === 'supabase') {
    const res = await sb('shift_schedule?on_conflict=work_date&select=' + SCHEDULE_SELECT, {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify(payload),
    });
    const rows = (await res.json()) as RawScheduleRow[];
    if (!rows[0]) throw new Error('Не удалось сохранить день графика.');
    return toEntry(rows[0]);
  }

  const rows = await readLocalRows();
  const existing = rows.find((r) => r.work_date === payload.work_date);
  const nextRow: RawScheduleRow = {
    ...payload,
    created_at: existing?.created_at ?? nowIso,
  };
  const next = existing
    ? rows.map((r) => (r.work_date === payload.work_date ? nextRow : r))
    : [...rows, nextRow];
  await writeLocalRows(next);
  return toEntry(nextRow);
}

export async function deleteScheduleDay(workDate: string): Promise<void> {
  if (!isValidIsoDate(workDate)) {
    throw new Error('Некорректный формат даты.');
  }

  if (storeMode() === 'supabase') {
    await sb('shift_schedule?work_date=eq.' + encodeURIComponent(workDate), {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    });
    return;
  }

  const rows = await readLocalRows();
  const next = rows.filter((r) => r.work_date !== workDate);
  await writeLocalRows(next);
}

export async function clearScheduleRange(
  fromDate: string,
  toDate: string,
): Promise<{ deletedCount: number }> {
  if (!isValidIsoDate(fromDate) || !isValidIsoDate(toDate)) {
    throw new Error('Некорректный диапазон дат.');
  }
  if (fromDate > toDate) {
    throw new Error('Дата начала позже даты окончания.');
  }

  const existing = await listScheduleRange(fromDate, toDate);
  const deletedCount = existing.length;
  if (deletedCount === 0) {
    return { deletedCount: 0 };
  }

  if (storeMode() === 'supabase') {
    await sb(
      'shift_schedule?work_date=gte.' +
        encodeURIComponent(fromDate) +
        '&work_date=lte.' +
        encodeURIComponent(toDate),
      {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' },
      },
    );
    return { deletedCount };
  }

  const rows = await readLocalRows();
  const next = rows.filter((r) => r.work_date < fromDate || r.work_date > toDate);
  await writeLocalRows(next);
  return { deletedCount };
}

function buildPatternRow(
  workDate: string,
  brigade: BrigadeRecord | null,
  nowIso: string,
) {
  if (!brigade) {
    return normalizeUpsertPayload({ workDate, isDayOff: true, note: null }, nowIso);
  }
  return normalizeUpsertPayload(
    {
      workDate,
      brigadeId: brigade.id,
      brigadierId: brigade.brigadier_id,
      memberIds: brigade.member_ids,
      isDayOff: false,
      note: null,
    },
    nowIso,
  );
}

export async function applySchedulePattern(
  input: ApplySchedulePatternInput,
): Promise<ApplySchedulePatternResult> {
  if (!isValidIsoDate(input.startDate) || !isValidIsoDate(input.endDate)) {
    throw new Error('Некорректные даты начала или окончания.');
  }
  const dates = listDatesInclusive(input.startDate, input.endDate);

  const brigades = await listBrigades();
  const primary = brigades.find((b) => b.id === input.primaryBrigadeId);
  if (!primary) {
    throw new Error('Основная бригада не найдена.');
  }

  let secondary: BrigadeRecord | null = null;
  if (input.secondaryBrigadeId !== undefined && input.secondaryBrigadeId !== null) {
    const foundSec = brigades.find((b) => b.id === input.secondaryBrigadeId);
    if (!foundSec) {
      throw new Error('Вторая бригада не найдена.');
    }
    secondary = foundSec;
  }

  const overwrite = Boolean(input.overwriteExisting);
  const existingEntries = await listScheduleRange(input.startDate, input.endDate);
  const existingDates = new Set(existingEntries.map((e) => e.workDate));

  const nowIso = new Date().toISOString();
  const payloads: Array<ReturnType<typeof normalizeUpsertPayload>> = [];
  let skippedCount = 0;

  const working = new Set(normalizeWorkingDays(input.workingDays));
  const skipNonWorking = Boolean(input.skipNonWorkingDays) && working.size < 7;
  let cycleIndex = 0;

  for (const workDate of dates) {
    const dow = stoWeekdayFromIso(workDate);
    const isWorkingDay = working.has(dow);

    if (skipNonWorking && !isWorkingDay) {
      continue;
    }

    if (!overwrite && existingDates.has(workDate)) {
      skippedCount += 1;
      if (input.pattern === '2/2' || input.pattern === '3/3') {
        cycleIndex += 1;
      }
      continue;
    }

    let chosenBrigade: BrigadeRecord | null = null;
    if (input.pattern === '2/2') {
      chosenBrigade = cycleIndex % 4 < 2 ? primary : secondary;
      cycleIndex += 1;
    } else if (input.pattern === '3/3') {
      chosenBrigade = cycleIndex % 6 < 3 ? primary : secondary;
      cycleIndex += 1;
    } else {
      chosenBrigade = isWorkingDay ? primary : null;
    }

    payloads.push(buildPatternRow(workDate, chosenBrigade, nowIso));
  }

  if (payloads.length > 0) {
    if (storeMode() === 'supabase') {
      await sb('shift_schedule?on_conflict=work_date&select=' + SCHEDULE_SELECT, {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(payloads),
      });
    } else {
      const rows = await readLocalRows();
      const byDate = new Map(rows.map((r) => [r.work_date, r]));
      for (const p of payloads) {
        const prev = byDate.get(p.work_date);
        byDate.set(p.work_date, {
          ...p,
          created_at: prev?.created_at ?? nowIso,
        });
      }
      await writeLocalRows(Array.from(byDate.values()));
    }
  }

  const entries = await listScheduleRange(input.startDate, input.endDate);
  return {
    updatedCount: payloads.length,
    skippedCount,
    entries,
  };
}
