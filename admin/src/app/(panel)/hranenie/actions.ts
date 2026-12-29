'use server';

import { revalidatePath } from 'next/cache';
import { currentAdmin } from '@/lib/session';
import { ADMIN_ROLES } from '@/lib/store';
import {
  createStorageSet,
  releaseStorageSet,
  renewStorageSet,
  updateStorageDetails,
  type DetailsInput,
  type HranenieResult,
  type IntakeInput,
  type ReleaseInput,
  type RenewalInput,
} from '@/lib/hranenie-data';

async function run(fn: (adminId: number) => Promise<HranenieResult>): Promise<HranenieResult> {
  try {
    const me = await currentAdmin();
    if (!me || !ADMIN_ROLES.includes(me.role)) {
      return { ok: false, error: 'Сессия истекла. Войдите в админку заново.' };
    }
    const res = await fn(me.id);
    if (res.ok) {
      revalidatePath('/hranenie');
      revalidatePath('/');
      revalidatePath('/kassa');
    }
    return res;
  } catch {
    return { ok: false, error: 'Не удалось сохранить. Попробуйте ещё раз.' };
  }
}

/** Принять новый комплект на склад. */
export async function createSetAction(input: IntakeInput): Promise<HranenieResult> {
  return run((id) => createStorageSet(input, id));
}

/** Продлить хранение с оплатой. */
export async function renewSetAction(input: RenewalInput): Promise<HranenieResult> {
  return run((id) => renewStorageSet(input, id));
}

/** Выдать комплект после подтверждения. */
export async function releaseSetAction(input: ReleaseInput): Promise<HranenieResult> {
  return run((id) => releaseStorageSet(input, id));
}

/** Изменить ячейку или заметку. */
export async function updateDetailsAction(input: DetailsInput): Promise<HranenieResult> {
  return run((id) => updateStorageDetails(input, id));
}
