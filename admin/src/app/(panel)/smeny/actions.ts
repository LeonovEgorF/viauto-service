'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { currentAdmin } from '@/lib/session';
import { ADMIN_ROLES } from '@/lib/store';
import {
  addMemberToActiveShift,
  changeActiveShiftBrigadier,
  closePersonalShift,
  closeShift,
  endPause,
  listShiftHistory,
  openShift,
  startPause,
  type ShiftRecord,
} from '@/lib/shifts-store';
import {
  applySchedulePattern,
  clearScheduleRange,
  deleteScheduleDay,
  listScheduleRange,
  monthDateRange,
  upsertScheduleDay,
  type ApplySchedulePatternInput,
  type ApplySchedulePatternResult,
  type ShiftScheduleEntry,
  type UpsertScheduleDayInput,
} from '@/lib/shift-schedule-store';

export type ShiftActionResult =
  | { ok: true; shift: ShiftRecord; history?: ShiftRecord[] }
  | { ok: false; error: string };

async function requireAdmin() {
  const me = await currentAdmin();
  if (!me || !ADMIN_ROLES.includes(me.role)) redirect('/vhod');
  return me;
}

function revalidateShiftRoutes() {
  revalidatePath('/smeny');
  revalidatePath('/brigady');
}

export async function openShiftAction(payload: {
  brigadeId?: number | null;
  brigadierId: number | null;
  memberIds: number[];
  note?: string | null;
}): Promise<ShiftActionResult> {
  const me = await requireAdmin();
  try {
    const res = await openShift({
      brigadeId: payload.brigadeId ?? null,
      brigadierId: payload.brigadierId,
      memberIds: payload.memberIds,
      note: payload.note ?? null,
      openedBy: me.id,
    });
    if (!res.ok) return res;
    revalidateShiftRoutes();
    return { ok: true, shift: res.shift };
  } catch {
    return { ok: false, error: 'Не удалось открыть смену.' };
  }
}

export async function addMemberToActiveShiftAction(
  shiftId: number,
  employeeId: number,
): Promise<ShiftActionResult> {
  await requireAdmin();
  try {
    const res = await addMemberToActiveShift(shiftId, employeeId);
    if (!res.ok) return res;
    revalidateShiftRoutes();
    return { ok: true, shift: res.shift };
  } catch {
    return { ok: false, error: 'Не удалось добавить мастера в смену.' };
  }
}

export async function changeActiveShiftBrigadierAction(
  shiftId: number,
  brigadierId: number,
): Promise<ShiftActionResult> {
  await requireAdmin();
  try {
    const res = await changeActiveShiftBrigadier(shiftId, brigadierId);
    if (!res.ok) return res;
    revalidateShiftRoutes();
    return { ok: true, shift: res.shift };
  } catch {
    return { ok: false, error: 'Не удалось сменить бригадира.' };
  }
}

export async function startPauseAction(
  personalShiftId: number,
  reason?: string | null,
): Promise<ShiftActionResult> {
  await requireAdmin();
  try {
    const res = await startPause(personalShiftId, reason);
    if (!res.ok) return res;
    revalidateShiftRoutes();
    return { ok: true, shift: res.shift };
  } catch {
    return { ok: false, error: 'Не удалось поставить мастера на паузу.' };
  }
}

export async function endPauseAction(personalShiftId: number): Promise<ShiftActionResult> {
  await requireAdmin();
  try {
    const res = await endPause(personalShiftId);
    if (!res.ok) return res;
    revalidateShiftRoutes();
    return { ok: true, shift: res.shift };
  } catch {
    return { ok: false, error: 'Не удалось вернуть мастера с паузы.' };
  }
}

export async function closePersonalShiftAction(
  personalShiftId: number,
): Promise<ShiftActionResult> {
  await requireAdmin();
  try {
    const res = await closePersonalShift(personalShiftId);
    if (!res.ok) return res;
    revalidateShiftRoutes();
    return { ok: true, shift: res.shift };
  } catch {
    return { ok: false, error: 'Не удалось завершить выход мастера.' };
  }
}

export async function closeShiftAction(
  shiftId: number,
  note?: string | null,
): Promise<ShiftActionResult> {
  const me = await requireAdmin();
  try {
    const res = await closeShift(shiftId, note, me.id);
    if (!res.ok) return res;
    const history = await listShiftHistory();
    revalidateShiftRoutes();
    return { ok: true, shift: res.shift, history };
  } catch {
    return { ok: false, error: 'Не удалось закрыть смену.' };
  }
}


export type ScheduleMonthResult =
  | { ok: true; entries: ShiftScheduleEntry[] }
  | { ok: false; error: string };

export type ScheduleDayResult =
  | { ok: true; entry: ShiftScheduleEntry }
  | { ok: false; error: string };

export type ScheduleClearResult =
  | { ok: true }
  | { ok: false; error: string };

export type SchedulePatternActionResult =
  | ({ ok: true } & ApplySchedulePatternResult)
  | { ok: false; error: string };

export async function fetchScheduleMonthAction(month: string): Promise<ScheduleMonthResult> {
  await requireAdmin();
  try {
    const { fromDate, toDate } = monthDateRange(month);
    const entries = await listScheduleRange(fromDate, toDate);
    return { ok: true, entries };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Не удалось загрузить график.',
    };
  }
}

export async function saveScheduleDayAction(
  input: UpsertScheduleDayInput,
): Promise<ScheduleDayResult> {
  await requireAdmin();
  try {
    const entry = await upsertScheduleDay(input);
    revalidatePath('/smeny');
    return { ok: true, entry };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Не удалось сохранить день графика.',
    };
  }
}

export async function clearScheduleDayAction(workDate: string): Promise<ScheduleClearResult> {
  await requireAdmin();
  try {
    await deleteScheduleDay(workDate);
    revalidatePath('/smeny');
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Не удалось очистить день.',
    };
  }
}

export type ScheduleRangeClearResult =
  | { ok: true; deletedCount: number }
  | { ok: false; error: string };

export async function clearScheduleRangeAction(
  fromDate: string,
  toDate: string,
): Promise<ScheduleRangeClearResult> {
  await requireAdmin();
  try {
    const res = await clearScheduleRange(fromDate, toDate);
    revalidatePath('/smeny');
    return { ok: true, deletedCount: res.deletedCount };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Не удалось очистить график.',
    };
  }
}

export async function applySchedulePatternAction(
  input: ApplySchedulePatternInput,
): Promise<SchedulePatternActionResult> {
  await requireAdmin();
  try {
    const res = await applySchedulePattern(input);
    revalidatePath('/smeny');
    return { ok: true, ...res };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Не удалось применить график.',
    };
  }
}
