'use server';

import { revalidatePath } from 'next/cache';
import { currentAdmin } from '@/lib/session';
import { ADMIN_ROLES } from '@/lib/store';
import { saveShiftFact, type FactInput, type SaveFactResult } from '@/lib/kassa-data';

/** Сохранить или исправить факт по кассе закрытой смены. */
export async function saveFactAction(input: FactInput): Promise<SaveFactResult> {
  try {
    const me = await currentAdmin();
    if (!me || !ADMIN_ROLES.includes(me.role)) {
      return { ok: false, error: 'Сессия истекла. Войдите в админку заново.' };
    }
    const res = await saveShiftFact(input, me.id);
    if (res.ok) {
      revalidatePath('/kassa');
      revalidatePath('/');
    }
    return res;
  } catch {
    return { ok: false, error: 'Не удалось сохранить сверку. Попробуйте ещё раз.' };
  }
}
