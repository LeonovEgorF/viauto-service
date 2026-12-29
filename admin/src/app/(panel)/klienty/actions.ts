'use server';

import { revalidatePath } from 'next/cache';
import { currentAdmin } from '@/lib/session';
import { ADMIN_ROLES } from '@/lib/store';
import {
  liftClientBlock,
  markComplaintViewed,
  type KlientyResult,
  type LiftInput,
} from '@/lib/klienty-data';

async function run(fn: (adminId: number) => Promise<KlientyResult>): Promise<KlientyResult> {
  try {
    const me = await currentAdmin();
    if (!me || me.is_disabled || !ADMIN_ROLES.includes(me.role)) {
      return { ok: false, error: 'Сессия истекла. Войдите в админку заново.' };
    }
    const res = await fn(me.id);
    if (res.ok) {
      revalidatePath('/klienty');
      revalidatePath('/');
    }
    return res;
  } catch {
    return { ok: false, error: 'Не удалось сохранить. Попробуйте ещё раз.' };
  }
}

/** Снять ограничение на онлайн-запись после подтверждения. */
export async function liftClientBlockAction(input: LiftInput): Promise<KlientyResult> {
  return run((id) => liftClientBlock(input, id));
}

/** Отметить жалобу просмотренной. */
export async function markComplaintViewedAction(complaintId: number): Promise<KlientyResult> {
  return run((id) => markComplaintViewed(complaintId, id));
}
