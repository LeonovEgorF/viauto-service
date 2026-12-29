import { findAbsentStaffOnDate } from './absences-store';
import { promises as fs } from 'fs';
import path from 'path';
import { storeMode } from './store';
import { listEmployees } from './employees-store';
import { getSettings } from './settings-store';
import { normalizeShiftTime, parseShiftTimeMinutes, resolvePlannedShiftWindow } from './shift-hours';

/**
 * Хранилище общих смен (brigade_shifts), личных смен (personal_shifts) и пауз (pauses)
 * для раздела «Смены» (/smeny).
 *
 * Dual-mode:
 * 1. Supabase REST (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY).
 * 2. Локальный режим: .admin-local/shifts.json (для тестов и офлайн-разработки).
 */

export type ShiftStatus = 'открыта' | 'закрыта';

export interface ShiftPauseRecord {
  id: number;
  personal_shift_id: number;
  started_at: string;
  ended_at: string | null;
  planned_minutes: number | null;
  reason: string | null;
}

export interface PersonalShiftRecord {
  id: number;
  employee_id: number;
  brigade_shift_id: number;
  work_date: string;
  started_at: string;
  ended_at: string | null;
  hours: number | null;
  manual_hours: number | null;
  hours_note: string | null;
  opened_by_brigadier_no_geo: boolean;
  pauses: ShiftPauseRecord[];
  pausesMinutes: number;
  activePause: ShiftPauseRecord | null;
  workedMinutes: number;
}

export interface ShiftRecord {
  id: number;
  work_date: string;
  brigade_id: number | null;
  brigadier_id: number;
  status: ShiftStatus;
  started_at: string;
  closed_at: string | null;
  closed_by: number | null;
  opened_by: number | null;
  note: string | null;
  planned_start_time?: string | null;
  planned_end_time?: string | null;
  members: PersonalShiftRecord[];
  totalHours: number;
  totalPausesMinutes: number;
}

export interface OpenShiftInput {
  brigadeId?: number | null;
  brigadierId: number | null;
  memberIds: number[];
  note?: string | null;
  openedBy?: number | null;
  plannedStartTime?: string | null;
  plannedEndTime?: string | null;
}

export type ShiftMutationResult =
  | { ok: true; shift: ShiftRecord }
  | { ok: false; error: string };

/* ---------- Время и подсчёты (Europe/Minsk) ---------- */

export function minskWorkDate(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Minsk',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function minskCutoffDate(days: number, now = new Date()): string {
  const d = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  return minskWorkDate(d);
}

function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function computePausesMinutes(pauses: ShiftPauseRecord[], refEndMs: number): number {
  let totalMs = 0;
  for (const p of pauses) {
    const startMs = Date.parse(p.started_at);
    const endMs = p.ended_at ? Date.parse(p.ended_at) : refEndMs;
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
      totalMs += endMs - startMs;
    }
  }
  return Math.round(totalMs / 60000);
}

function computeWorkedMinutes(
  startedAt: string,
  endedAt: string | null,
  pausesMinutes: number,
  nowMs: number,
): number {
  const startMs = Date.parse(startedAt);
  const endMs = endedAt ? Date.parse(endedAt) : nowMs;
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return 0;
  }
  const grossMinutes = Math.round((endMs - startMs) / 60000);
  return Math.max(0, grossMinutes - pausesMinutes);
}

function minutesToHours(minutes: number): number {
  return Math.round((minutes / 60) * 100) / 100;
}

interface RawShiftRow {
  id: number;
  work_date: string;
  brigade_id: number | null;
  brigadier_id: number | null;
  status: string;
  started_at: string | null;
  closed_at: string | null;
  closed_by: number | null;
  opened_by: number | null;
  note: string | null;
  planned_start_time?: string | null;
  planned_end_time?: string | null;
}

interface RawPersonalShiftRow {
  id: number;
  employee_id: number;
  brigade_shift_id: number;
  work_date: string;
  started_at: string;
  ended_at: string | null;
  hours: number | string | null;
  manual_hours: number | string | null;
  hours_note: string | null;
  opened_by_brigadier_no_geo: boolean;
}

interface RawPauseRow {
  id: number;
  personal_shift_id: number;
  started_at: string;
  ended_at: string | null;
  planned_minutes: number | null;
  reason: string | null;
}

function hydrateShift(
  rawShift: RawShiftRow,
  rawMembers: RawPersonalShiftRow[],
  rawPauses: RawPauseRow[],
  nowMs = Date.now(),
): ShiftRecord {
  const pausesByPs = new Map<number, ShiftPauseRecord[]>();
  for (const p of rawPauses) {
    const rec: ShiftPauseRecord = {
      id: Number(p.id),
      personal_shift_id: Number(p.personal_shift_id),
      started_at: String(p.started_at),
      ended_at: p.ended_at ? String(p.ended_at) : null,
      planned_minutes: toNum(p.planned_minutes),
      reason: p.reason ? String(p.reason).trim() : null,
    };
    const arr = pausesByPs.get(rec.personal_shift_id) ?? [];
    arr.push(rec);
    pausesByPs.set(rec.personal_shift_id, arr);
  }

  let totalMinutes = 0;
  let totalPausesMinutes = 0;

  const members: PersonalShiftRecord[] = rawMembers.map((m) => {
    const psId = Number(m.id);
    const pauses = (pausesByPs.get(psId) ?? []).sort(
      (a, b) => Date.parse(a.started_at) - Date.parse(b.started_at),
    );
    const activePause = pauses.find((p) => p.ended_at === null) ?? null;
    const refEndMs = m.ended_at ? Date.parse(m.ended_at) : nowMs;
    const pausesMinutes = computePausesMinutes(pauses, refEndMs);
    const workedMinutes = computeWorkedMinutes(
      String(m.started_at),
      m.ended_at ? String(m.ended_at) : null,
      pausesMinutes,
      nowMs,
    );
    totalPausesMinutes += pausesMinutes;
    const manualH = toNum(m.manual_hours);
    const savedH = toNum(m.hours);
    if (manualH !== null) {
      totalMinutes += Math.round(manualH * 60);
    } else if (m.ended_at && savedH !== null) {
      totalMinutes += Math.round(savedH * 60);
    } else {
      totalMinutes += workedMinutes;
    }

    return {
      id: psId,
      employee_id: Number(m.employee_id),
      brigade_shift_id: Number(m.brigade_shift_id),
      work_date: String(m.work_date),
      started_at: String(m.started_at),
      ended_at: m.ended_at ? String(m.ended_at) : null,
      hours: savedH,
      manual_hours: manualH,
      hours_note: m.hours_note ? String(m.hours_note).trim() : null,
      opened_by_brigadier_no_geo: Boolean(m.opened_by_brigadier_no_geo),
      pauses,
      pausesMinutes,
      activePause,
      workedMinutes,
    };
  });

  const startedAt =
    rawShift.started_at ??
    members[0]?.started_at ??
    new Date(nowMs).toISOString();

  return {
    id: Number(rawShift.id),
    work_date: String(rawShift.work_date),
    brigade_id: toNum(rawShift.brigade_id),
    brigadier_id: Number(rawShift.brigadier_id ?? 0),
    status: rawShift.status === 'закрыта' ? 'закрыта' : 'открыта',
    started_at: String(startedAt),
    closed_at: rawShift.closed_at ? String(rawShift.closed_at) : null,
    closed_by: toNum(rawShift.closed_by),
    opened_by: toNum(rawShift.opened_by),
    note: rawShift.note ? String(rawShift.note).trim() : null,
    planned_start_time: normalizeShiftTime(rawShift.planned_start_time),
    planned_end_time: normalizeShiftTime(rawShift.planned_end_time),
    members,
    totalHours: Math.round((totalMinutes / 60) * 10) / 10,
    totalPausesMinutes,
  };
}

/* ---------- Supabase REST ---------- */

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

const SHIFT_SELECT =
  'id,work_date,brigade_id,brigadier_id,status,started_at,closed_at,closed_by,opened_by,note,planned_start_time,planned_end_time';
const PS_SELECT =
  'id,employee_id,brigade_shift_id,work_date,started_at,ended_at,hours,manual_hours,hours_note,opened_by_brigadier_no_geo';
const PAUSE_SELECT = 'id,personal_shift_id,started_at,ended_at,planned_minutes,reason';

async function hydrateSupabaseShifts(rawShifts: RawShiftRow[]): Promise<ShiftRecord[]> {
  if (rawShifts.length === 0) return [];
  const shiftIds = rawShifts.map((s) => Number(s.id)).filter(Number.isFinite);
  const psRes = await sb(
    'personal_shifts?select=' +
      PS_SELECT +
      '&brigade_shift_id=in.(' +
      shiftIds.join(',') +
      ')&order=started_at.asc,id.asc',
  );
  const rawMembers = (await psRes.json()) as RawPersonalShiftRow[];

  let rawPauses: RawPauseRow[] = [];
  if (rawMembers.length > 0) {
    const psIds = rawMembers.map((m) => Number(m.id)).filter(Number.isFinite);
    const pRes = await sb(
      'pauses?select=' +
        PAUSE_SELECT +
        '&personal_shift_id=in.(' +
        psIds.join(',') +
        ')&order=started_at.asc,id.asc',
    );
    rawPauses = (await pRes.json()) as RawPauseRow[];
  }

  const membersByShift = new Map<number, RawPersonalShiftRow[]>();
  for (const m of rawMembers) {
    const sid = Number(m.brigade_shift_id);
    const arr = membersByShift.get(sid) ?? [];
    arr.push(m);
    membersByShift.set(sid, arr);
  }

  const pausesByShift = new Map<number, RawPauseRow[]>();
  const psToShift = new Map<number, number>();
  for (const m of rawMembers) {
    psToShift.set(Number(m.id), Number(m.brigade_shift_id));
  }
  for (const p of rawPauses) {
    const sid = psToShift.get(Number(p.personal_shift_id));
    if (sid === undefined) continue;
    const arr = pausesByShift.get(sid) ?? [];
    arr.push(p);
    pausesByShift.set(sid, arr);
  }

  const nowMs = Date.now();
  return rawShifts.map((s) =>
    hydrateShift(
      s,
      membersByShift.get(Number(s.id)) ?? [],
      pausesByShift.get(Number(s.id)) ?? [],
      nowMs,
    ),
  );
}

/* ---------- Локальный fallback (.admin-local/shifts.json) ---------- */

interface LocalShiftState {
  shifts: RawShiftRow[];
  personalShifts: RawPersonalShiftRow[];
  pauses: RawPauseRow[];
}

const LOCAL_DIR = path.join(process.cwd(), '.admin-local');
const SHIFTS_FILE = path.join(LOCAL_DIR, 'shifts.json');

const g = globalThis as unknown as { __viautoLocalShifts?: LocalShiftState };

function emptyLocalState(): LocalShiftState {
  return { shifts: [], personalShifts: [], pauses: [] };
}

async function readLocalState(): Promise<LocalShiftState> {
  try {
    const raw = await fs.readFile(SHIFTS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalShiftState>;
    if (parsed && Array.isArray(parsed.shifts)) {
      return {
        shifts: parsed.shifts,
        personalShifts: Array.isArray(parsed.personalShifts) ? parsed.personalShifts : [],
        pauses: Array.isArray(parsed.pauses) ? parsed.pauses : [],
      };
    }
  } catch {
    // файла ещё нет
  }
  if (g.__viautoLocalShifts) return g.__viautoLocalShifts;
  const fresh = emptyLocalState();
  g.__viautoLocalShifts = fresh;
  return fresh;
}

async function writeLocalState(state: LocalShiftState): Promise<void> {
  g.__viautoLocalShifts = state;
  try {
    await fs.mkdir(LOCAL_DIR, { recursive: true });
    const tmp = SHIFTS_FILE + '.tmp';
    await fs.writeFile(tmp, JSON.stringify(state, null, 2));
    await fs.rename(tmp, SHIFTS_FILE);
  } catch {
    // read-only FS: держим в памяти процесса
  }
}

function hydrateLocalShift(state: LocalShiftState, shiftId: number): ShiftRecord | null {
  const s = state.shifts.find((r) => r.id === shiftId);
  if (!s) return null;
  const members = state.personalShifts
    .filter((m) => m.brigade_shift_id === shiftId)
    .sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at));
  const psSet = new Set(members.map((m) => m.id));
  const pauses = state.pauses.filter((p) => psSet.has(p.personal_shift_id));
  return hydrateShift(s, members, pauses);
}

/* ---------- Публичные операции ---------- */

export async function getActiveShift(): Promise<ShiftRecord | null> {
  if (storeMode() === 'supabase') {
    const res = await sb(
      'brigade_shifts?select=' +
        SHIFT_SELECT +
        '&status=eq.' +
        encodeURIComponent('открыта') +
        '&order=started_at.desc,id.desc&limit=1',
    );
    const rows = (await res.json()) as RawShiftRow[];
    if (!rows[0]) return null;
    const hydrated = await hydrateSupabaseShifts([rows[0]]);
    return hydrated[0] ?? null;
  }

  const state = await readLocalState();
  const open = state.shifts.find((s) => s.status === 'открыта');
  if (!open) return null;
  return hydrateLocalShift(state, open.id);
}

export async function listShiftHistory(days?: number): Promise<ShiftRecord[]> {
  if (storeMode() === 'supabase') {
    let query =
      'brigade_shifts?select=' +
      SHIFT_SELECT +
      '&status=eq.' +
      encodeURIComponent('закрыта') +
      '&order=work_date.desc,started_at.desc&limit=120';
    if (typeof days === 'number' && days > 0) {
      query += '&work_date=gte.' + encodeURIComponent(minskCutoffDate(days));
    }
    const res = await sb(query);
    const rows = (await res.json()) as RawShiftRow[];
    return hydrateSupabaseShifts(rows);
  }

  const state = await readLocalState();
  const cutoff = typeof days === 'number' && days > 0 ? minskCutoffDate(days) : null;
  const closed = state.shifts
    .filter((s) => s.status === 'закрыта' && (!cutoff || s.work_date >= cutoff))
    .sort((a, b) => {
      if (a.work_date !== b.work_date) return a.work_date < b.work_date ? 1 : -1;
      return Date.parse(b.started_at ?? '') - Date.parse(a.started_at ?? '');
    });

  return closed
    .map((s) => hydrateLocalShift(state, s.id))
    .filter((s): s is ShiftRecord => s !== null);
}

export async function getShiftById(shiftId: number): Promise<ShiftRecord | null> {
  if (storeMode() === 'supabase') {
    const res = await sb(
      'brigade_shifts?select=' +
        SHIFT_SELECT +
        '&id=eq.' +
        encodeURIComponent(String(shiftId)) +
        '&limit=1',
    );
    const rows = (await res.json()) as RawShiftRow[];
    if (!rows[0]) return null;
    const hydrated = await hydrateSupabaseShifts([rows[0]]);
    return hydrated[0] ?? null;
  }

  const state = await readLocalState();
  return hydrateLocalShift(state, shiftId);
}

export async function openShift(input: OpenShiftInput): Promise<ShiftMutationResult> {
  const uniqueMembers = Array.from(
    new Set(input.memberIds.filter((id) => Number.isInteger(id) && id > 0)),
  );
  if (uniqueMembers.length === 0) {
    return { ok: false, error: 'Выберите хотя бы одного участника смены.' };
  }

  const brigadierId = input.brigadierId;
  if (!brigadierId || !Number.isInteger(brigadierId) || brigadierId <= 0) {
    return { ok: false, error: 'Нельзя открыть смену без назначенного бригадира.' };
  }

  if (!uniqueMembers.includes(brigadierId)) {
    return { ok: false, error: 'Бригадир должен входить в состав этой смены.' };
  }

  // Проверяем, что бригадир и все участники — активные сотрудники
  const employees = await listEmployees();
  const empById = new Map(employees.map((e) => [e.id, e]));
  const brigadier = empById.get(brigadierId);
  if (!brigadier || brigadier.is_disabled) {
    return { ok: false, error: 'Выбранный бригадир не найден или отключён.' };
  }
  for (const mid of uniqueMembers) {
    const emp = empById.get(mid);
    if (!emp || emp.is_disabled) {
      return { ok: false, error: 'В составе смены есть неактивный или несуществующий сотрудник.' };
    }
  }


  const absentOnOpen = await findAbsentStaffOnDate(uniqueMembers, minskWorkDate());
  if (absentOnOpen.length > 0) {
    return {
      ok: false,
      error: 'В составе есть сотрудник, который сегодня отсутствует. Уберите его из смены.',
    };
  }

  const existingActive = await getActiveShift();
  if (existingActive) {
    return { ok: false, error: 'Уже идёт активная смена. Сначала закройте текущую.' };
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const workDate = minskWorkDate(now);
  const note = input.note ? input.note.trim().slice(0, 300) : null;
  const brigadeId =
    input.brigadeId && Number.isInteger(input.brigadeId) && input.brigadeId > 0
      ? input.brigadeId
      : null;

  // Плановое окно смены: приоритет у явного/графика на сегодня, иначе из общих часов сервиса
  let plannedStartTime: string | null = normalizeShiftTime(input.plannedStartTime);
  let plannedEndTime: string | null = normalizeShiftTime(input.plannedEndTime);
  if (!plannedStartTime || !plannedEndTime) {
    try {
      const [{ getScheduleForDate }, settings] = await Promise.all([
        import('./shift-schedule-store'),
        getSettings().catch(() => null),
      ]);
      const sched = await getScheduleForDate(workDate).catch(() => null);
      const resolved = resolvePlannedShiftWindow({
        dateYmd: workDate,
        workHoursRaw: settings?.work_hours,
        plannedStartTime: plannedStartTime ?? (sched && !sched.isDayOff ? sched.plannedStartTime : null),
        plannedEndTime: plannedEndTime ?? (sched && !sched.isDayOff ? sched.plannedEndTime : null),
      });
      if (resolved) {
        plannedStartTime = resolved.startTime;
        plannedEndTime = resolved.endTime;
      }
    } catch {
      // не блокируем открытие смены при ошибке чтения настроек
    }
  }

  if (storeMode() === 'supabase') {
    const res = await sb('brigade_shifts?select=' + SHIFT_SELECT, {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        work_date: workDate,
        brigade_id: brigadeId,
        brigadier_id: brigadierId,
        status: 'открыта',
        started_at: nowIso,
        note,
        opened_by: input.openedBy ?? null,
        planned_start_time: plannedStartTime,
        planned_end_time: plannedEndTime,
      }),
    });
    const createdRows = (await res.json()) as RawShiftRow[];
    const created = createdRows[0];
    if (!created) return { ok: false, error: 'Не удалось открыть смену.' };

    await sb('personal_shifts', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(
        uniqueMembers.map((employee_id) => ({
          employee_id,
          brigade_shift_id: Number(created.id),
          work_date: workDate,
          started_at: nowIso,
          opened_by_brigadier_no_geo: false,
        })),
      ),
    });

    const shift = await getShiftById(Number(created.id));
    if (!shift) return { ok: false, error: 'Смена создана, но не удалось её прочитать.' };
    return { ok: true, shift };
  }

  const state = await readLocalState();
  const nextShiftId = state.shifts.reduce((m, s) => Math.max(m, s.id), 0) + 1;
  let nextPsId = state.personalShifts.reduce((m, p) => Math.max(m, p.id), 0) + 1;

  const newShift: RawShiftRow = {
    id: nextShiftId,
    work_date: workDate,
    brigade_id: brigadeId,
    brigadier_id: brigadierId,
    status: 'открыта',
    started_at: nowIso,
    closed_at: null,
    closed_by: null,
    opened_by: input.openedBy ?? null,
    note,
    planned_start_time: plannedStartTime,
    planned_end_time: plannedEndTime,
  };

  const newMembers: RawPersonalShiftRow[] = uniqueMembers.map((employee_id) => ({
    id: nextPsId++,
    employee_id,
    brigade_shift_id: nextShiftId,
    work_date: workDate,
    started_at: nowIso,
    ended_at: null,
    hours: null,
    manual_hours: null,
    hours_note: null,
    opened_by_brigadier_no_geo: false,
  }));

  const nextState: LocalShiftState = {
    shifts: [...state.shifts, newShift],
    personalShifts: [...state.personalShifts, ...newMembers],
    pauses: state.pauses,
  };
  await writeLocalState(nextState);
  const shift = hydrateLocalShift(nextState, nextShiftId)!;
  return { ok: true, shift };
}

export async function addMemberToActiveShift(
  shiftId: number,
  employeeId: number,
): Promise<ShiftMutationResult> {
  const shift = await getShiftById(shiftId);
  if (!shift || shift.status !== 'открыта') {
    return { ok: false, error: 'Активная смена не найдена.' };
  }

  const employees = await listEmployees();
  const emp = employees.find((e) => e.id === employeeId);
  if (!emp || emp.is_disabled) {
    return { ok: false, error: 'Сотрудник не найден или отключён.' };
  }

  const absentOnAdd = await findAbsentStaffOnDate([employeeId], shift.work_date || minskWorkDate());
  if (absentOnAdd.length > 0) {
    return { ok: false, error: 'Этот сотрудник сейчас отсутствует, добавить его в смену нельзя.' };
  }

  const alreadyOnShift = shift.members.some(
    (m) => m.employee_id === employeeId && m.ended_at === null,
  );
  if (alreadyOnShift) {
    return { ok: false, error: 'Этот сотрудник уже на смене.' };
  }

  const nowIso = new Date().toISOString();

  if (storeMode() === 'supabase') {
    await sb('personal_shifts', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        employee_id: employeeId,
        brigade_shift_id: shiftId,
        work_date: shift.work_date,
        started_at: nowIso,
        opened_by_brigadier_no_geo: false,
      }),
    });
    const updated = await getShiftById(shiftId);
    if (!updated) return { ok: false, error: 'Не удалось обновить смену.' };
    return { ok: true, shift: updated };
  }

  const state = await readLocalState();
  const nextPsId = state.personalShifts.reduce((m, p) => Math.max(m, p.id), 0) + 1;
  const createdPs: RawPersonalShiftRow = {
    id: nextPsId,
    employee_id: employeeId,
    brigade_shift_id: shiftId,
    work_date: shift.work_date,
    started_at: nowIso,
    ended_at: null,
    hours: null,
    manual_hours: null,
    hours_note: null,
    opened_by_brigadier_no_geo: false,
  };
  const nextState: LocalShiftState = {
    ...state,
    personalShifts: [...state.personalShifts, createdPs],
  };
  await writeLocalState(nextState);
  return { ok: true, shift: hydrateLocalShift(nextState, shiftId)! };
}

export async function changeActiveShiftBrigadier(
  shiftId: number,
  brigadierId: number,
): Promise<ShiftMutationResult> {
  const shift = await getShiftById(shiftId);
  if (!shift || shift.status !== 'открыта') {
    return { ok: false, error: 'Активная смена не найдена.' };
  }

  const isActiveMember = shift.members.some(
    (m) => m.employee_id === brigadierId && m.ended_at === null,
  );
  if (!isActiveMember) {
    return {
      ok: false,
      error: 'Бригадиром можно назначить только активного участника этой смены.',
    };
  }

  if (storeMode() === 'supabase') {
    await sb('brigade_shifts?id=eq.' + encodeURIComponent(String(shiftId)), {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ brigadier_id: brigadierId }),
    });
    const updated = await getShiftById(shiftId);
    if (!updated) return { ok: false, error: 'Не удалось обновить смену.' };
    return { ok: true, shift: updated };
  }

  const state = await readLocalState();
  const nextState: LocalShiftState = {
    ...state,
    shifts: state.shifts.map((s) =>
      s.id === shiftId ? { ...s, brigadier_id: brigadierId } : s,
    ),
  };
  await writeLocalState(nextState);
  return { ok: true, shift: hydrateLocalShift(nextState, shiftId)! };
}

export async function updateShiftPlanTimes(
  shiftId: number,
  plannedStartTime: string | null,
  plannedEndTime: string | null,
): Promise<ShiftMutationResult> {
  const shift = await getShiftById(shiftId);
  if (!shift || shift.status !== 'открыта') {
    return { ok: false, error: 'Активная смена не найдена.' };
  }

  let nextStart: string | null = null;
  let nextEnd: string | null = null;

  const hasStart = plannedStartTime !== null && plannedStartTime.trim() !== '';
  const hasEnd = plannedEndTime !== null && plannedEndTime.trim() !== '';

  if (hasStart !== hasEnd) {
    return { ok: false, error: 'Укажите и начало, и окончание смены.' };
  }

  if (hasStart && hasEnd) {
    const cleanStart = normalizeShiftTime(plannedStartTime);
    const cleanEnd = normalizeShiftTime(plannedEndTime);
    if (!cleanStart || !cleanEnd) {
      return { ok: false, error: 'Некорректный формат времени (нужно ЧЧ:ММ).' };
    }
    const startMin = parseShiftTimeMinutes(cleanStart);
    const endMin = parseShiftTimeMinutes(cleanEnd);
    if (startMin === null || endMin === null || endMin <= startMin) {
      return { ok: false, error: 'Время окончания должно быть позже времени начала.' };
    }
    nextStart = cleanStart;
    nextEnd = cleanEnd;
  }

  if (storeMode() === 'supabase') {
    await sb('brigade_shifts?id=eq.' + encodeURIComponent(String(shiftId)), {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        planned_start_time: nextStart,
        planned_end_time: nextEnd,
      }),
    });
    const updated = await getShiftById(shiftId);
    if (!updated) return { ok: false, error: 'Не удалось обновить время смены.' };
    return { ok: true, shift: updated };
  }

  const state = await readLocalState();
  const nextState: LocalShiftState = {
    ...state,
    shifts: state.shifts.map((s) =>
      s.id === shiftId
        ? { ...s, planned_start_time: nextStart, planned_end_time: nextEnd }
        : s,
    ),
  };
  await writeLocalState(nextState);
  return { ok: true, shift: hydrateLocalShift(nextState, shiftId)! };
}

export async function startPause(
  personalShiftId: number,
  reason?: string | null,
): Promise<ShiftMutationResult> {
  const cleanReason = reason ? reason.trim().slice(0, 140) : null;
  const nowIso = new Date().toISOString();

  if (storeMode() === 'supabase') {
    const encodedId = encodeURIComponent(String(personalShiftId));
    const [psRes, openRes] = await Promise.all([
      sb('personal_shifts?select=id,brigade_shift_id,ended_at&id=eq.' + encodedId + '&limit=1'),
      sb('pauses?select=id&personal_shift_id=eq.' + encodedId + '&ended_at=is.null&limit=1'),
    ]);
    const [psRows, openRows] = (await Promise.all([psRes.json(), openRes.json()])) as [
      Array<{ id: number; brigade_shift_id: number; ended_at: string | null }>,
      Array<{ id: number }>,
    ];
    const ps = psRows[0];
    if (!ps || ps.ended_at !== null) {
      return { ok: false, error: 'Активный выход сотрудника не найден.' };
    }
    const shiftRes = await sb(
      'brigade_shifts?select=id,status&id=eq.' +
        encodeURIComponent(String(ps.brigade_shift_id)) +
        '&limit=1',
    );
    const shiftRows = (await shiftRes.json()) as Array<{ id: number; status: ShiftStatus }>;
    const parentShift = shiftRows[0];
    if (!parentShift || parentShift.status !== 'открыта') {
      return { ok: false, error: 'Смена уже закрыта.' };
    }
    if (openRows[0]) {
      return { ok: false, error: 'Сотрудник уже на паузе.' };
    }

    await sb('pauses', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        personal_shift_id: personalShiftId,
        started_at: nowIso,
        reason: cleanReason,
      }),
    });

    const updated = await getShiftById(Number(ps.brigade_shift_id));
    if (!updated) return { ok: false, error: 'Не удалось обновить смену.' };
    return { ok: true, shift: updated };
  }

  const state = await readLocalState();
  const ps = state.personalShifts.find((m) => m.id === personalShiftId);
  if (!ps || ps.ended_at !== null) {
    return { ok: false, error: 'Активный выход сотрудника не найден.' };
  }
  const parent = state.shifts.find((s) => s.id === ps.brigade_shift_id);
  if (!parent || parent.status !== 'открыта') {
    return { ok: false, error: 'Смена уже закрыта.' };
  }
  const openPause = state.pauses.find(
    (p) => p.personal_shift_id === personalShiftId && p.ended_at === null,
  );
  if (openPause) {
    return { ok: false, error: 'Сотрудник уже на паузе.' };
  }

  const nextPauseId = state.pauses.reduce((m, p) => Math.max(m, p.id), 0) + 1;
  const createdPause: RawPauseRow = {
    id: nextPauseId,
    personal_shift_id: personalShiftId,
    started_at: nowIso,
    ended_at: null,
    planned_minutes: null,
    reason: cleanReason,
  };
  const nextState: LocalShiftState = {
    ...state,
    pauses: [...state.pauses, createdPause],
  };
  await writeLocalState(nextState);
  return { ok: true, shift: hydrateLocalShift(nextState, parent.id)! };
}

export async function endPause(personalShiftId: number): Promise<ShiftMutationResult> {
  const nowIso = new Date().toISOString();

  if (storeMode() === 'supabase') {
    const encodedId = encodeURIComponent(String(personalShiftId));
    const [psRes, openRes] = await Promise.all([
      sb('personal_shifts?select=id,brigade_shift_id&id=eq.' + encodedId + '&limit=1'),
      sb('pauses?select=id&personal_shift_id=eq.' + encodedId + '&ended_at=is.null&limit=1'),
    ]);
    const [psRows, openRows] = (await Promise.all([psRes.json(), openRes.json()])) as [
      Array<{ id: number; brigade_shift_id: number }>,
      Array<{ id: number }>,
    ];
    const ps = psRows[0];
    if (!ps) return { ok: false, error: 'Выход сотрудника не найден.' };
    if (!openRows[0]) {
      return { ok: false, error: 'Активная пауза не найдена.' };
    }

    await sb(
      'pauses?personal_shift_id=eq.' + encodedId + '&ended_at=is.null',
      {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ ended_at: nowIso }),
      },
    );

    const updated = await getShiftById(Number(ps.brigade_shift_id));
    if (!updated) return { ok: false, error: 'Не удалось обновить смену.' };
    return { ok: true, shift: updated };
  }

  const state = await readLocalState();
  const ps = state.personalShifts.find((m) => m.id === personalShiftId);
  if (!ps) return { ok: false, error: 'Выход сотрудника не найден.' };

  const hasOpen = state.pauses.some(
    (p) => p.personal_shift_id === personalShiftId && p.ended_at === null,
  );
  if (!hasOpen) return { ok: false, error: 'Активная пауза не найдена.' };

  const nextState: LocalShiftState = {
    ...state,
    pauses: state.pauses.map((p) =>
      p.personal_shift_id === personalShiftId && p.ended_at === null
        ? { ...p, ended_at: nowIso }
        : p,
    ),
  };
  await writeLocalState(nextState);
  return { ok: true, shift: hydrateLocalShift(nextState, ps.brigade_shift_id)! };
}

export async function closePersonalShift(
  personalShiftId: number,
): Promise<ShiftMutationResult> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  if (storeMode() === 'supabase') {
    const psRes = await sb(
      'personal_shifts?select=id,brigade_shift_id,employee_id,ended_at&id=eq.' +
        encodeURIComponent(String(personalShiftId)) +
        '&limit=1',
    );
    const psRows = (await psRes.json()) as Array<{
      id: number;
      brigade_shift_id: number;
      employee_id: number;
      ended_at: string | null;
    }>;
    const ps = psRows[0];
    if (!ps || ps.ended_at !== null) {
      return { ok: false, error: 'Активный выход сотрудника не найден.' };
    }

    const shift = await getShiftById(Number(ps.brigade_shift_id));
    if (!shift || shift.status !== 'открыта') {
      return { ok: false, error: 'Смена уже закрыта.' };
    }

    if (Number(ps.employee_id) === shift.brigadier_id) {
      return {
        ok: false,
        error:
          'Нельзя завершить выход текущего бригадира. Сначала передайте роль бригадира другому участнику или закройте всю смену.',
      };
    }

    const member = shift.members.find((m) => m.id === personalShiftId);
    if (!member) return { ok: false, error: 'Участник смены не найден.' };

    // Закрываем открытую паузу, если есть
    if (member.activePause) {
      await sb(
        'pauses?personal_shift_id=eq.' +
          encodeURIComponent(String(personalShiftId)) +
          '&ended_at=is.null',
        {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ ended_at: nowIso }),
        },
      );
    }

    const updatedPauses = member.pauses.map((p) =>
      p.ended_at === null ? { ...p, ended_at: nowIso } : p,
    );
    const pauseMin = computePausesMinutes(updatedPauses, nowMs);
    const workedMin = computeWorkedMinutes(member.started_at, nowIso, pauseMin, nowMs);
    const hours = minutesToHours(workedMin);

    await sb('personal_shifts?id=eq.' + encodeURIComponent(String(personalShiftId)), {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ ended_at: nowIso, hours }),
    });

    const updated = await getShiftById(shift.id);
    if (!updated) return { ok: false, error: 'Не удалось обновить смену.' };
    return { ok: true, shift: updated };
  }

  const state = await readLocalState();
  const ps = state.personalShifts.find((m) => m.id === personalShiftId);
  if (!ps || ps.ended_at !== null) {
    return { ok: false, error: 'Активный выход сотрудника не найден.' };
  }
  const shift = state.shifts.find((s) => s.id === ps.brigade_shift_id);
  if (!shift || shift.status !== 'открыта') {
    return { ok: false, error: 'Смена уже закрыта.' };
  }
  if (ps.employee_id === shift.brigadier_id) {
    return {
      ok: false,
      error:
        'Нельзя завершить выход текущего бригадира. Сначала передайте роль бригадира другому участнику или закройте всю смену.',
    };
  }

  const nextPauses = state.pauses.map((p) =>
    p.personal_shift_id === personalShiftId && p.ended_at === null
      ? { ...p, ended_at: nowIso }
      : p,
  );
  const psPauses: ShiftPauseRecord[] = nextPauses
    .filter((p) => p.personal_shift_id === personalShiftId)
    .map((p) => ({
      id: p.id,
      personal_shift_id: p.personal_shift_id,
      started_at: p.started_at,
      ended_at: p.ended_at,
      planned_minutes: p.planned_minutes,
      reason: p.reason,
    }));
  const pauseMin = computePausesMinutes(psPauses, nowMs);
  const workedMin = computeWorkedMinutes(ps.started_at, nowIso, pauseMin, nowMs);
  const hours = minutesToHours(workedMin);

  const nextState: LocalShiftState = {
    ...state,
    pauses: nextPauses,
    personalShifts: state.personalShifts.map((m) =>
      m.id === personalShiftId ? { ...m, ended_at: nowIso, hours } : m,
    ),
  };
  await writeLocalState(nextState);
  return { ok: true, shift: hydrateLocalShift(nextState, shift.id)! };
}

export async function closeShift(
  shiftId: number,
  note?: string | null,
  closedBy?: number | null,
): Promise<ShiftMutationResult> {
  const shift = await getShiftById(shiftId);
  if (!shift || shift.status !== 'открыта') {
    return { ok: false, error: 'Активная смена не найдена.' };
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const nextNote =
    note !== undefined ? (note ? note.trim().slice(0, 300) : null) : shift.note;

  if (storeMode() === 'supabase') {
    const openMembers = shift.members.filter((m) => m.ended_at === null);
    const openPsIdsWithPause = openMembers
      .filter((m) => m.activePause !== null)
      .map((m) => m.id);

    if (openPsIdsWithPause.length > 0) {
      await sb(
        'pauses?personal_shift_id=in.(' + openPsIdsWithPause.join(',') + ')&ended_at=is.null',
        {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ ended_at: nowIso }),
        },
      );
    }

    await Promise.all(
      openMembers.map((member) => {
        const closedPauses = member.pauses.map((p) =>
          p.ended_at === null ? { ...p, ended_at: nowIso } : p,
        );
        const pauseMin = computePausesMinutes(closedPauses, nowMs);
        const workedMin = computeWorkedMinutes(member.started_at, nowIso, pauseMin, nowMs);
        const hours = minutesToHours(workedMin);
        return sb('personal_shifts?id=eq.' + encodeURIComponent(String(member.id)), {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ ended_at: nowIso, hours }),
        });
      }),
    );

    await sb('brigade_shifts?id=eq.' + encodeURIComponent(String(shiftId)), {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        status: 'закрыта',
        closed_at: nowIso,
        closed_by: closedBy ?? null,
        note: nextNote,
      }),
    });

    const updated = await getShiftById(shiftId);
    if (!updated) return { ok: false, error: 'Не удалось закрыть смену.' };
    return { ok: true, shift: updated };
  }

  const state = await readLocalState();
  const shiftPsIds = new Set(
    state.personalShifts
      .filter((m) => m.brigade_shift_id === shiftId)
      .map((m) => m.id),
  );

  const nextPauses = state.pauses.map((p) =>
    shiftPsIds.has(p.personal_shift_id) && p.ended_at === null
      ? { ...p, ended_at: nowIso }
      : p,
  );

  const nextPersonalShifts = state.personalShifts.map((m) => {
    if (m.brigade_shift_id !== shiftId || m.ended_at !== null) return m;
    const psPauses: ShiftPauseRecord[] = nextPauses
      .filter((p) => p.personal_shift_id === m.id)
      .map((p) => ({
        id: p.id,
        personal_shift_id: p.personal_shift_id,
        started_at: p.started_at,
        ended_at: p.ended_at,
        planned_minutes: p.planned_minutes,
        reason: p.reason,
      }));
    const pauseMin = computePausesMinutes(psPauses, nowMs);
    const workedMin = computeWorkedMinutes(m.started_at, nowIso, pauseMin, nowMs);
    return { ...m, ended_at: nowIso, hours: minutesToHours(workedMin) };
  });

  const nextShifts = state.shifts.map((s) =>
    s.id === shiftId
      ? {
          ...s,
          status: 'закрыта',
          closed_at: nowIso,
          closed_by: closedBy ?? null,
          note: nextNote,
        }
      : s,
  );

  const nextState: LocalShiftState = {
    shifts: nextShifts,
    personalShifts: nextPersonalShifts,
    pauses: nextPauses,
  };
  await writeLocalState(nextState);
  return { ok: true, shift: hydrateLocalShift(nextState, shiftId)! };
}

export const CANCEL_SHIFT_MAX_MINUTES = 5;

export type CancelShiftResult =
  | { ok: true }
  | { ok: false; error: string };

/**
 * Отмена пробной / случайно открытой смены (только короче 5 минут и без связанных записей).
 * Полностью удаляет смену, не оставляя нулевую запись в истории.
 */
export async function cancelActiveShift(shiftId: number): Promise<CancelShiftResult> {
  const shift = await getShiftById(shiftId);
  if (!shift || shift.status !== 'открыта') {
    return { ok: false, error: 'Активная смена не найдена.' };
  }

  const startedMs = Date.parse(shift.started_at);
  const elapsedMs = Number.isFinite(startedMs) ? Date.now() - startedMs : Infinity;
  if (elapsedMs >= CANCEL_SHIFT_MAX_MINUTES * 60 * 1000) {
    return {
      ok: false,
      error: 'Отменить без сохранения можно только смену короче 5 минут.',
    };
  }

  if (storeMode() === 'supabase') {
    const relatedChecks = [
      ['tire_cards', 'brigade_shift_id'],
      ['shift_cash', 'brigade_shift_id'],
      ['storage_cards', 'payment_brigade_shift_id'],
      ['brigade_requests', 'brigade_shift_id'],
      ['schedule', 'brigade_shift_id'],
    ] as const;
    for (const [table, column] of relatedChecks) {
      try {
        const res = await sb(
          table + '?select=id&' + column + '=eq.' + encodeURIComponent(String(shiftId)) + '&limit=1',
        );
        const rows: unknown = await res.json();
        if (!Array.isArray(rows)) {
          return {
            ok: false,
            error: 'Не удалось проверить связанные записи. Смена не отменена.',
          };
        }
        if (rows.length > 0) {
          return {
            ok: false,
            error: 'Нельзя отменить смену: по ней уже есть связанные записи.',
          };
        }
      } catch {
        return {
          ok: false,
          error: 'Не удалось проверить связанные записи. Смена не отменена.',
        };
      }
    }

    try {
      const res = await sb(
        'storage_cards?select=id&renewals=cs.' +
          encodeURIComponent(JSON.stringify([{ shift_id: Number(shiftId) }])) +
          '&limit=1',
      );
      const rows: unknown = await res.json();
      if (Array.isArray(rows) && rows.length > 0) {
        return { ok: false, error: 'Нельзя отменить смену: по ней уже есть связанные записи.' };
      }
    } catch (e) {
      if (!(e instanceof Error && /renewals/.test(e.message))) {
        return { ok: false, error: 'Не удалось проверить связанные записи. Смена не отменена.' };
      }
    }

    const psIds = shift.members.map((m) => m.id);
    if (psIds.length > 0) {
      await sb('pauses?personal_shift_id=in.(' + psIds.join(',') + ')', {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' },
      });
    }

    await sb('personal_shifts?brigade_shift_id=eq.' + encodeURIComponent(String(shiftId)), {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    });

    await sb('brigade_shifts?id=eq.' + encodeURIComponent(String(shiftId)), {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    });

    return { ok: true };
  }

  const state = await readLocalState();
  const shiftPsIds = new Set(
    state.personalShifts
      .filter((m) => m.brigade_shift_id === shiftId)
      .map((m) => m.id),
  );
  const nextState: LocalShiftState = {
    shifts: state.shifts.filter((s) => s.id !== shiftId),
    personalShifts: state.personalShifts.filter((m) => m.brigade_shift_id !== shiftId),
    pauses: state.pauses.filter((p) => !shiftPsIds.has(p.personal_shift_id)),
  };
  await writeLocalState(nextState);
  return { ok: true };
}

/* ---------- История: ручная правка часов и заметки закрытой смены ---------- */

export const MANUAL_HOURS_MAX = 24;
export const SHIFT_NOTE_MAX = 500;

/**
 * Ручная правка часов участника закрытой смены.
 * hours === null сбрасывает правку: снова действуют часы по таймеру (personal_shifts.hours).
 * Колонка hours (таймер) не изменяется.
 */
export async function setClosedShiftMemberManualHours(
  shiftId: number,
  personalShiftId: number,
  hours: number | null,
): Promise<ShiftMutationResult> {
  if (!Number.isInteger(shiftId) || shiftId <= 0 || !Number.isInteger(personalShiftId) || personalShiftId <= 0) {
    return { ok: false, error: 'Некорректный идентификатор.' };
  }
  let next: number | null = null;
  if (hours !== null) {
    if (typeof hours !== 'number' || !Number.isFinite(hours) || hours < 0 || hours > MANUAL_HOURS_MAX) {
      return { ok: false, error: 'Часы должны быть числом от 0 до 24.' };
    }
    next = Math.round(hours * 100) / 100;
  }

  const shift = await getShiftById(shiftId);
  if (!shift || shift.status !== 'закрыта') {
    return { ok: false, error: 'Закрытая смена не найдена.' };
  }
  if (!shift.members.some((m) => m.id === personalShiftId)) {
    return { ok: false, error: 'Участник этой смены не найден.' };
  }

  if (storeMode() === 'supabase') {
    await sb(
      'personal_shifts?id=eq.' +
        encodeURIComponent(String(personalShiftId)) +
        '&brigade_shift_id=eq.' +
        encodeURIComponent(String(shiftId)),
      {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ manual_hours: next }),
      },
    );
  } else {
    const state = await readLocalState();
    await writeLocalState({
      ...state,
      personalShifts: state.personalShifts.map((m) =>
        m.id === personalShiftId && m.brigade_shift_id === shiftId ? { ...m, manual_hours: next } : m,
      ),
    });
  }

  const updated = await getShiftById(shiftId);
  if (!updated) return { ok: false, error: 'Не удалось сохранить часы.' };
  return { ok: true, shift: updated };
}

/** Заметка закрытой смены. Пустая строка очищает заметку. */
export async function updateClosedShiftNote(
  shiftId: number,
  note: string | null,
): Promise<ShiftMutationResult> {
  if (!Number.isInteger(shiftId) || shiftId <= 0) {
    return { ok: false, error: 'Некорректный идентификатор смены.' };
  }
  const clean = typeof note === 'string' ? note.trim() : '';
  if (clean.length > SHIFT_NOTE_MAX) {
    return { ok: false, error: 'Заметка не длиннее ' + SHIFT_NOTE_MAX + ' символов.' };
  }
  const shift = await getShiftById(shiftId);
  if (!shift || shift.status !== 'закрыта') {
    return { ok: false, error: 'Закрытая смена не найдена.' };
  }
  const nextNote = clean === '' ? null : clean;

  if (storeMode() === 'supabase') {
    await sb(
      'brigade_shifts?id=eq.' +
        encodeURIComponent(String(shiftId)) +
        '&status=eq.' +
        encodeURIComponent('закрыта'),
      {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ note: nextNote }),
      },
    );
  } else {
    const state = await readLocalState();
    await writeLocalState({
      ...state,
      shifts: state.shifts.map((s) => (s.id === shiftId ? { ...s, note: nextNote } : s)),
    });
  }

  const updated = await getShiftById(shiftId);
  if (!updated) return { ok: false, error: 'Не удалось сохранить заметку.' };
  return { ok: true, shift: updated };
}
