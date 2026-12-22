'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { currentAdmin } from '@/lib/session';
import { ADMIN_ROLES } from '@/lib/store';
import {
  addMemberToBrigade,
  createBrigade,
  deleteBrigade,
  moveMemberToBrigade,
  removeMemberFromBrigade,
  setBrigadeBrigadier,
  updateBrigade,
  type BrigadeRecord,
} from '@/lib/brigades-store';

export type BrigadeActionResult =
  | { ok: true; brigades: BrigadeRecord[] }
  | { ok: false; error: string };

async function requireAdmin() {
  const me = await currentAdmin();
  if (!me || !ADMIN_ROLES.includes(me.role)) redirect('/vhod');
  return me;
}

function cleanName(raw: string): { ok: true; value: string } | { ok: false; error: string } {
  const v = String(raw ?? '').trim();
  if (v.length < 2) return { ok: false, error: 'Название бригады: минимум 2 символа.' };
  if (v.length > 80) return { ok: false, error: 'Название бригады: максимум 80 символов.' };
  return { ok: true, value: v };
}

function cleanNote(raw?: string | null): string | null {
  const v = String(raw ?? '').trim();
  return v ? v.slice(0, 300) : null;
}

export async function createBrigadeAction(payload: {
  name: string;
  note?: string;
  memberIds?: number[];
  brigadierId?: number | null;
}): Promise<BrigadeActionResult> {
  await requireAdmin();
  const checked = cleanName(payload.name);
  if (!checked.ok) return checked;

  const memberIds = Array.isArray(payload.memberIds)
    ? payload.memberIds.filter((id) => Number.isInteger(id) && id > 0)
    : [];
  try {
    const brigades = await createBrigade({
      name: checked.value,
      note: cleanNote(payload.note),
      memberIds,
      brigadierId: null,
    });
    revalidatePath('/brigady');
    return { ok: true, brigades };
  } catch {
    return { ok: false, error: 'Не удалось создать бригаду.' };
  }
}

export async function updateBrigadeAction(
  id: number,
  payload: { name: string; note?: string },
): Promise<BrigadeActionResult> {
  await requireAdmin();
  if (!Number.isInteger(id) || id <= 0) return { ok: false, error: 'Некорректная бригада.' };
  const checked = cleanName(payload.name);
  if (!checked.ok) return checked;

  try {
    const brigades = await updateBrigade(id, {
      name: checked.value,
      note: cleanNote(payload.note),
    });
    revalidatePath('/brigady');
    return { ok: true, brigades };
  } catch {
    return { ok: false, error: 'Не удалось обновить бригаду.' };
  }
}

export async function deleteBrigadeAction(id: number): Promise<BrigadeActionResult> {
  await requireAdmin();
  if (!Number.isInteger(id) || id <= 0) return { ok: false, error: 'Некорректная бригада.' };

  try {
    const brigades = await deleteBrigade(id);
    revalidatePath('/brigady');
    return { ok: true, brigades };
  } catch {
    return { ok: false, error: 'Не удалось удалить бригаду.' };
  }
}

export async function addMemberToBrigadeAction(
  brigadeId: number,
  employeeId: number,
): Promise<BrigadeActionResult> {
  await requireAdmin();
  if (!Number.isInteger(brigadeId) || brigadeId <= 0 || !Number.isInteger(employeeId) || employeeId <= 0) {
    return { ok: false, error: 'Некорректные параметры.' };
  }
  try {
    const brigades = await addMemberToBrigade(brigadeId, employeeId);
    revalidatePath('/brigady');
    return { ok: true, brigades };
  } catch {
    return { ok: false, error: 'Не удалось добавить сотрудника в бригаду.' };
  }
}

export async function removeMemberFromBrigadeAction(
  brigadeId: number,
  employeeId: number,
): Promise<BrigadeActionResult> {
  await requireAdmin();
  if (!Number.isInteger(brigadeId) || brigadeId <= 0 || !Number.isInteger(employeeId) || employeeId <= 0) {
    return { ok: false, error: 'Некорректные параметры.' };
  }
  try {
    const brigades = await removeMemberFromBrigade(brigadeId, employeeId);
    revalidatePath('/brigady');
    return { ok: true, brigades };
  } catch {
    return { ok: false, error: 'Не удалось убрать сотрудника из бригады.' };
  }
}

export async function moveMemberToBrigadeAction(
  fromBrigadeId: number,
  toBrigadeId: number,
  employeeId: number,
): Promise<BrigadeActionResult> {
  await requireAdmin();
  if (
    !Number.isInteger(fromBrigadeId) ||
    fromBrigadeId <= 0 ||
    !Number.isInteger(toBrigadeId) ||
    toBrigadeId <= 0 ||
    !Number.isInteger(employeeId) ||
    employeeId <= 0
  ) {
    return { ok: false, error: 'Некорректные параметры перемещения.' };
  }
  try {
    const brigades = await moveMemberToBrigade(fromBrigadeId, toBrigadeId, employeeId);
    revalidatePath('/brigady');
    return { ok: true, brigades };
  } catch {
    return { ok: false, error: 'Не удалось переместить сотрудника.' };
  }
}

export async function setBrigadeBrigadierAction(
  brigadeId: number,
  employeeId: number | null,
): Promise<BrigadeActionResult> {
  await requireAdmin();
  if (!Number.isInteger(brigadeId) || brigadeId <= 0) {
    return { ok: false, error: 'Некорректная бригада.' };
  }
  if (employeeId !== null && (!Number.isInteger(employeeId) || employeeId <= 0)) {
    return { ok: false, error: 'Некорректный сотрудник.' };
  }
  try {
    const brigades = await setBrigadeBrigadier(brigadeId, employeeId);
    revalidatePath('/brigady');
    return { ok: true, brigades };
  } catch {
    return { ok: false, error: 'Не удалось назначить бригадира.' };
  }
}
