export interface Occupant { id: number; start: number; count: number }

/** Занятость минут дня: сколько машин стоит на каждом слоте с учётом длительности. */
export function occupancy(list: Occupant[], step: number, ignore?: number): Map<number, number> {
  const busy = new Map<number, number>();
  for (const o of list) {
    if (o.id === ignore) continue;
    for (let k = 0; k < Math.max(1, o.count); k++) {
      const m = o.start + k * step;
      busy.set(m, (busy.get(m) ?? 0) + 1);
    }
  }
  return busy;
}

export function fits(busy: Map<number, number>, start: number, count: number, step: number, cap: number): boolean {
  for (let k = 0; k < Math.max(1, count); k++) if ((busy.get(start + k * step) ?? 0) >= cap) return false;
  return true;
}

export function slotStarts(start: string, count: number, step: number): string[] {
  const t = Date.parse(start);
  return Array.from({ length: Math.max(1, count) }, (_, i) => new Date(t + i * step * 60_000).toISOString());
}

/** При одновременной записи время остаётся за теми, чья запись сохранилась раньше. */
export function lostRace(list: Occupant[], me: Occupant, step: number, cap: number): boolean {
  const earlier = list.filter((o) => o.id < me.id);
  return !fits(occupancy(earlier, step), me.start, me.count, step, cap);
}

/** Перенос уступает, если после записи время оказалось занято сверх лимита. */
export function lostMoveRace(list: Occupant[], me: Occupant, step: number, cap: number): boolean {
  return !fits(occupancy(list, step, me.id), me.start, me.count, step, cap);
}

/** Свободный пост на весь интервал записи. */
export function pickPost(list: Occupant[], posts: Map<number, number>, start: number, count: number, step: number, fallback: number, ignore?: number, candidates = [1, 2]): number {
  const end = start + Math.max(1, count) * step;
  const taken = new Set(list
    .filter((o) => o.id !== ignore && o.start < end && o.start + Math.max(1, o.count) * step > start)
    .map((o) => posts.get(o.id)));
  if (!taken.has(fallback)) return fallback;
  return candidates.find((x) => !taken.has(x)) ?? fallback;
}
