'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { currentAdmin } from '@/lib/session';
import { ADMIN_ROLES } from '@/lib/store';
import {
  addMemberToActiveShift,
  cancelActiveShift,
  changeActiveShiftBrigadier,
  closePersonalShift,
  closeShift,
  endPause,
  listShiftHistory,
  openShift,
  startPause,
  setClosedShiftMemberManualHours,
  updateClosedShiftNote,
  updateShiftPlanTimes,
  type ShiftMutationResult,
  type ShiftRecord,
} from '@/lib/shifts-store';
import {
  applySchedulePattern,
  clearScheduleRange,
  copyPreviousMonthSchedule,
  deleteScheduleDay,
  listScheduleRange,
  monthDateRange,
  upsertScheduleDay,
  type ApplySchedulePatternInput,
  type CopyPreviousMonthInput,
  type ApplySchedulePatternResult,
  type ShiftScheduleEntry,
  type UpsertScheduleDayInput,
} from '@/lib/shift-schedule-store';

export type ShiftActionResult =
  | { ok: true; shift: ShiftRecord; history?: ShiftRecord[] }
  | { ok: false; error: string };

export type CancelShiftActionResult =
  | { ok: true }
  | { ok: false; error: string };

export async function cancelActiveShiftAction(
  brigadeShiftId: number,
): Promise<CancelShiftActionResult> {
  await requireAdmin();
  try {
    const res = await cancelActiveShift(brigadeShiftId);
    if (!res.ok) return res;
    revalidateShiftRoutes();
    return { ok: true };
  } catch {
    return { ok: false, error: 'Не удалось отменить смену.' };
  }
}

async function requireAdmin() {
  const me = await currentAdmin();
  if (!me || !ADMIN_ROLES.includes(me.role)) redirect('/vhod');
  return me;
}

function revalidateShiftRoutes() {
  revalidatePath('/smeny');
  revalidatePath('/grafik');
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

export async function updateActiveShiftTimesAction(
  shiftId: number,
  plannedStartTime: string | null,
  plannedEndTime: string | null,
): Promise<ShiftActionResult> {
  await requireAdmin();
  try {
    const res = await updateShiftPlanTimes(shiftId, plannedStartTime, plannedEndTime);
    if (!res.ok) return res;
    revalidateShiftRoutes();
    return { ok: true, shift: res.shift };
  } catch {
    return { ok: false, error: 'Не удалось обновить время смены.' };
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
    revalidatePath('/grafik');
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
    revalidatePath('/grafik');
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
    revalidatePath('/grafik');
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
    revalidatePath('/grafik');
    return { ok: true, ...res };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Не удалось применить график.',
    };
  }
}

export type CopyPreviousMonthResult =
  | {
      ok: true;
      copied: number;
      skipped: number;
      message?: string;
      entries: Awaited<ReturnType<typeof copyPreviousMonthSchedule>>['entries'];
    }
  | { ok: false; error: string };

export async function copyPreviousMonthScheduleAction(
  input: CopyPreviousMonthInput,
): Promise<CopyPreviousMonthResult> {
  await requireAdmin();
  try {
    const res = await copyPreviousMonthSchedule(input);
    revalidatePath('/smeny');
    revalidatePath('/grafik');
    return {
      ok: true,
      copied: res.copied,
      skipped: res.skipped,
      message: res.message,
      entries: res.entries,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Не удалось скопировать график.',
    };
  }
}

export type HistoryEditResult =
  | { ok: true; shift: ShiftRecord; history: ShiftRecord[] }
  | { ok: false; error: string };

async function historyEditResult(res: ShiftMutationResult): Promise<HistoryEditResult> {
  if (!res.ok) return res;
  revalidateShiftRoutes();
  const history = await listShiftHistory();
  return { ok: true, shift: res.shift, history };
}

/** Ручная правка часов участника закрытой смены; hours = null возвращает часы по таймеру. */
export async function setHistoryMemberHoursAction(
  shiftId: number,
  personalShiftId: number,
  hours: number | null,
): Promise<HistoryEditResult> {
  await requireAdmin();
  try {
    return await historyEditResult(
      await setClosedShiftMemberManualHours(shiftId, personalShiftId, hours),
    );
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Не удалось сохранить часы.',
    };
  }
}

/** Инлайн-правка заметки закрытой смены. */
export async function updateHistoryShiftNoteAction(
  shiftId: number,
  note: string,
): Promise<HistoryEditResult> {
  await requireAdmin();
  try {
    return await historyEditResult(await updateClosedShiftNote(shiftId, note));
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Не удалось сохранить заметку.',
    };
  }
}
