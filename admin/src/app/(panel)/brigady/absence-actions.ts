'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { currentAdmin } from '@/lib/session';
import { ADMIN_ROLES } from '@/lib/store';
import { minskWorkDate } from '@/lib/shifts-store';
import {
  closeSickLeave,
  createAbsence,
  deleteAbsence,
  listAbsences,
  updateAbsence,
  type AbsenceMutationResult,
} from '@/lib/absences-store';
import type { AbsenceInput } from '@/lib/absences';

/**
 * Серверные действия для отсутствий сотрудников (P1.2).
 * UI ввода будет в отдельной вкладке «Отсутствия» после утверждения макета,
 * сами действия уже готовы: создать, изменить, удалить, закрыть больничный.
 */

async function requireAdmin() {
  const me = await currentAdmin();
  if (!me || !ADMIN_ROLES.includes(me.role)) redirect('/vhod');
  return me;
}

function revalidateAbsenceRoutes() {
  revalidatePath('/brigady');
  revalidatePath('/grafik');
  revalidatePath('/smeny');
}

export async function createAbsenceAction(input: AbsenceInput): Promise<AbsenceMutationResult> {
  await requireAdmin();
  const res = await createAbsence(input);
  if (res.ok) revalidateAbsenceRoutes();
  return res;
}

export async function updateAbsenceAction(
  id: string,
  input: AbsenceInput,
): Promise<AbsenceMutationResult> {
  await requireAdmin();
  if (!id) return { ok: false, error: 'Запись отсутствия не найдена.' };
  const res = await updateAbsence(id, input);
  if (res.ok) revalidateAbsenceRoutes();
  return res;
}

export async function deleteAbsenceAction(id: string): Promise<AbsenceMutationResult> {
  await requireAdmin();
  if (!id) return { ok: false, error: 'Запись отсутствия не найдена.' };
  const res = await deleteAbsence(id);
  if (res.ok) revalidateAbsenceRoutes();
  return res;
}

/** «Закрыть больничный» в 1 клик: дата окончания = сегодня по Минску. */
export async function closeSickLeaveAction(id: string): Promise<AbsenceMutationResult> {
  await requireAdmin();
  if (!id) return { ok: false, error: 'Запись отсутствия не найдена.' };
  const res = await closeSickLeave(id, minskWorkDate());
  if (res.ok) revalidateAbsenceRoutes();
  return res;
}

export async function listAbsencesAction(): Promise<AbsenceMutationResult> {
  await requireAdmin();
  try {
    return { ok: true, absences: await listAbsences() };
  } catch {
    return { ok: false, error: 'Не удалось загрузить отсутствия.' };
  }
}
