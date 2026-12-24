import type { AdminRole } from '@/lib/store';
import type { EmployeeRecord } from '@/lib/employees-store';

export function empFullName(emp: Pick<EmployeeRecord, 'first_name' | 'last_name'> | undefined): string {
  if (!emp) return 'Сотрудник';
  return [emp.first_name, emp.last_name].filter(Boolean).join(' ');
}

export function roleTone(role: AdminRole): 'master' | 'admin' | 'owner' | 'super' {
  if (role === 'владелец') return 'owner';
  if (role === 'суперадмин') return 'super';
  if (role === 'администратор') return 'admin';
  return 'master';
}

export function formatMinskTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Minsk',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatShiftDate(workDate: string): string {
  const parts = workDate.split('-');
  if (parts.length !== 3) return workDate;
  const d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12));
  if (Number.isNaN(d.getTime())) return workDate;
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Minsk',
    day: 'numeric',
    month: 'short',
    weekday: 'short',
  }).format(d);
}

export function formatDurationMinutes(totalMinutes: number): string {
  const m = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return rem + ' мин';
  if (rem === 0) return h + ' ч';
  return h + ' ч ' + rem + ' мин';
}

export function formatHours(v: number): string {
  const rounded = Math.round(v * 10) / 10;
  return String(rounded).replace('.', ',') + ' ч';
}

export function pluralMasters(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return n + ' мастер';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return n + ' мастера';
  return n + ' мастеров';
}

export function currentMinskYearMonth(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Minsk',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const y = parts.find((p) => p.type === 'year')?.value ?? String(now.getUTCFullYear());
  const m = parts.find((p) => p.type === 'month')?.value ?? String(now.getUTCMonth() + 1).padStart(2, '0');
  return y + '-' + m;
}

export function formatMonthTitle(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, 1, 12));
  const title = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(d);
  return title.charAt(0).toUpperCase() + title.slice(1);
}

export function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return (
    d.getUTCFullYear() +
    '-' +
    String(d.getUTCMonth() + 1).padStart(2, '0')
  );
}

/**
 * Фактическая длительность смены в часах (стенные часы от started_at
 * до closed_at, либо до now для открытой смены).
 * Это НЕ человеко-часы: ShiftRecord.totalHours суммирует вклад мастеров.
 */
export function shiftDurationHours(
  shift: { started_at: string; closed_at: string | null },
  nowMs = Date.now(),
): number {
  const startMs = Date.parse(shift.started_at);
  if (!Number.isFinite(startMs)) return 0;
  const endMs = shift.closed_at ? Date.parse(shift.closed_at) : nowMs;
  if (!Number.isFinite(endMs) || endMs <= startMs) return 0;
  return Math.round(((endMs - startMs) / 3_600_000) * 10) / 10;
}


/** «1 смена», «2 смены», «5 смен». */
export function pluralShifts(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return n + ' смена';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) {
    return n + ' смены';
  }
  return n + ' смен';
}
