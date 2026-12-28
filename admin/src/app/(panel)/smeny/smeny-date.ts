/** Сдвиг даты YYYY-MM-DD на deltaDays календарных дней (без учёта времени). */
export function parseYmd(iso: string): Date | null {
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function shiftIsoDate(iso: string, deltaDays: number): string {
  const d = parseYmd(iso);
  if (!d) return iso;
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return (
    d.getUTCFullYear() +
    '-' +
    String(d.getUTCMonth() + 1).padStart(2, '0') +
    '-' +
    String(d.getUTCDate()).padStart(2, '0')
  );
}
