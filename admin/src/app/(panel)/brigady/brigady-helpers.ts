import type { AdminRole } from '@/lib/store';
import type { AssignableRole, EmployeeField, EmployeeRecord } from '@/lib/employees-store';

export type FilterId = 'active' | 'masters' | 'admins' | 'disabled';

export interface EmployeeCounts {
  active: number;
  masters: number;
  admins: number;
  disabled: number;
  withBot: number;
  inBrigadesActive: number;
}

export const ROLE_LABELS: Record<AdminRole, string> = {
  мастер: 'Мастер',
  администратор: 'Админ',
  владелец: 'Владелец',
  суперадмин: 'Суперадмин',
};

export const ROLE_GENITIVE: Record<AdminRole, string> = {
  мастер: 'мастера',
  администратор: 'администратора',
  владелец: 'владельца',
  суперадмин: 'суперадмина',
};

export const ROLE_OPTIONS: Array<{
  value: AssignableRole;
  title: string;
  hint: string;
}> = [
  {
    value: 'мастер',
    title: 'Мастер',
    hint: 'Выходит в смены и ведёт карточки в приложении. В админку не заходит.',
  },
  {
    value: 'администратор',
    title: 'Администратор',
    hint: 'Полный доступ к админке: смены, сотрудники, настройки и касса.',
  },
  {
    value: 'владелец',
    title: 'Владелец',
    hint: 'Полный доступ ко всем разделам и управлению сервисом.',
  },
];

export const ROLE_ORDER: Record<AdminRole, number> = {
  владелец: 0,
  суперадмин: 1,
  администратор: 2,
  мастер: 3,
};

export function sortList(list: EmployeeRecord[]): EmployeeRecord[] {
  return [...list].sort((a, b) => {
    if (a.is_disabled !== b.is_disabled) return a.is_disabled ? 1 : -1;
    const rd = (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9);
    if (rd !== 0) return rd;
    const na = [a.first_name, a.last_name].filter(Boolean).join(' ');
    const nb = [b.first_name, b.last_name].filter(Boolean).join(' ');
    return na.localeCompare(nb, 'ru');
  });
}

export function initials(first: string, last: string | null): string {
  const f = first.trim().charAt(0).toUpperCase();
  const l = (last ?? '').trim().charAt(0).toUpperCase();
  return f + l || '?';
}

export function telHref(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits ? 'tel:+' + digits : '#';
}

export function buildTelegramUrl(emp: Pick<EmployeeRecord, 'telegram_username' | 'phone'>): string | null {
  if (emp.telegram_username) {
    return 'https://t.me/' + emp.telegram_username;
  }
  const digits = emp.phone.replace(/\D/g, '');
  if (digits.length >= 9) {
    return 'https://t.me/+' + digits;
  }
  return null;
}

export function isAdminRole(role: AdminRole): boolean {
  return role === 'администратор' || role === 'владелец' || role === 'суперадмин';
}

export function roleTone(role: AdminRole): 'master' | 'admin' | 'owner' | 'super' {
  if (role === 'владелец') return 'owner';
  if (role === 'суперадмин') return 'super';
  if (role === 'администратор') return 'admin';
  return 'master';
}

export function readinessScore(emp: EmployeeRecord): {
  hasPhone: boolean;
  hasBot: boolean;
  hasOnboarding: boolean;
  done: number;
  label: string;
} {
  const hasPhone = emp.phone.replace(/\D/g, '').length >= 9;
  const hasBot = Boolean(emp.telegram_id);
  const hasOnboarding = Boolean(emp.onboarding_done);
  const done = (hasPhone ? 1 : 0) + (hasBot ? 1 : 0) + (hasOnboarding ? 1 : 0);
  const label = done === 3 ? 'Готов' : done + ' из 3';
  return { hasPhone, hasBot, hasOnboarding, done, label };
}


export const getReadiness = readinessScore;

export function formatShiftDate(workDate: string): string {
  const parts = workDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return workDate;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Minsk',
    day: 'numeric',
    month: 'short',
    weekday: 'short',
  }).format(d);
}

export function formatMinskTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Minsk',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

export function formatHours(v: number): string {
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10).replace('.', ',');
}

export function pluralPauses(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return count + ' перерыв';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return count + ' перерыва';
  return count + ' перерывов';
}


export async function prepareAvatarFile(file: File): Promise<File> {
  const TARGET = 256;
  const canvas = document.createElement('canvas');
  canvas.width = TARGET;
  canvas.height = TARGET;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas недоступен');

  let source: CanvasImageSource;
  let width = 0;
  let height = 0;
  let cleanup: (() => void) | null = null;

  if (typeof createImageBitmap === 'function') {
    const bmp = await createImageBitmap(file);
    source = bmp;
    width = bmp.width;
    height = bmp.height;
    cleanup = () => bmp.close();
  } else {
    const objUrl = URL.createObjectURL(file);
    cleanup = () => URL.revokeObjectURL(objUrl);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Не удалось прочитать изображение'));
      el.src = objUrl;
    });
    source = img;
    width = img.naturalWidth || img.width;
    height = img.naturalHeight || img.height;
  }

  try {
    const side = Math.min(width, height);
    const sx = Math.max(0, (width - side) / 2);
    const sy = Math.max(0, (height - side) / 2);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, sx, sy, side, side, 0, 0, TARGET, TARGET);
  } finally {
    cleanup?.();
  }

  const toBlob = (mime: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.86));

  let blob = await toBlob('image/webp');
  let mime = 'image/webp';
  let ext = 'webp';
  if (!blob || blob.type !== 'image/webp') {
    blob = await toBlob('image/jpeg');
    mime = 'image/jpeg';
    ext = 'jpg';
  }
  if (!blob) {
    throw new Error('Не удалось сжать изображение');
  }

  return new File([blob], 'avatar.' + ext, { type: mime });
}

/* ---------- типы форм ---------- */

export interface CreateModalState {
  first_name: string;
  last_name: string;
  phone: string;
  role: AssignableRole;
  email: string;
  telegram_username: string;
  brigade_id: string;
  error: string | null;
  fieldErrors: Partial<Record<EmployeeField, string>>;
}

export interface EditFormState {
  employeeId: number;
  first_name: string;
  last_name: string;
  phone: string;
  role: AdminRole;
  email: string;
  telegram_username: string;
  error: string | null;
  fieldErrors: Partial<Record<EmployeeField, string>>;
}

export function makeEditState(emp: EmployeeRecord): EditFormState {
  return {
    employeeId: emp.id,
    first_name: emp.first_name,
    last_name: emp.last_name ?? '',
    phone: emp.phone,
    role: emp.role,
    email: emp.email ?? '',
    telegram_username: emp.telegram_username ? '@' + emp.telegram_username : '',
    error: null,
    fieldErrors: {},
  };
}
