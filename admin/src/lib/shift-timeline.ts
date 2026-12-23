import type { ShiftRecord } from './shifts-store';

export type ShiftTimelineTone = 'ok' | 'acc' | 'muted';

export interface ShiftTimelineEvent {
  id: string;
  at: string;
  atMs: number;
  tone: ShiftTimelineTone;
  title: string;
  detail: string | null;
}

export interface BuildShiftTimelineOptions {
  resolveEmployeeName: (employeeId: number) => string;
  brigadeName?: string | null;
}

const LATE_JOIN_THRESHOLD_MS = 60_000;

function formatMinutesShort(totalMinutes: number): string {
  const m = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return rem + ' мин';
  if (rem === 0) return h + ' ч';
  return h + ' ч ' + rem + ' мин';
}

function pluralMastersShort(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return n + ' мастер';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return n + ' мастера';
  return n + ' мастеров';
}

/**
 * Собирает реальную хронологию текущей смены строго из записей ShiftRecord
 * (открытие смены, добор мастеров, уходы/возвраты с пауз, завершения выходов).
 * Сортировка — от самых свежих событий к более ранним.
 */
export function buildShiftTimeline(
  shift: ShiftRecord,
  options: BuildShiftTimelineOptions,
): ShiftTimelineEvent[] {
  const { resolveEmployeeName, brigadeName = null } = options;
  const events: Array<ShiftTimelineEvent & { order: number }> = [];

  const shiftStartMs = Date.parse(shift.started_at);
  const validShiftStart = Number.isFinite(shiftStartMs);

  let initialMemberCount = 0;

  for (const m of shift.members) {
    const memberStartMs = Date.parse(m.started_at);
    const isLateJoin =
      validShiftStart &&
      Number.isFinite(memberStartMs) &&
      memberStartMs - shiftStartMs > LATE_JOIN_THRESHOLD_MS;

    const name = resolveEmployeeName(m.employee_id);

    if (isLateJoin) {
      events.push({
        id: 'member-join-' + m.id,
        at: m.started_at,
        atMs: memberStartMs,
        tone: 'ok',
        title: name + ' добавлен в смену',
        detail: null,
        order: 2,
      });
    } else {
      initialMemberCount += 1;
    }

    for (const p of m.pauses) {
      const pStartMs = Date.parse(p.started_at);
      if (Number.isFinite(pStartMs)) {
        const cleanReason = p.reason?.trim() || null;
        events.push({
          id: 'pause-start-' + m.id + '-' + p.id,
          at: p.started_at,
          atMs: pStartMs,
          tone: 'acc',
          title: name + ' ушёл на паузу',
          detail: cleanReason ?? (p.ended_at === null ? 'Сейчас на паузе' : null),
          order: 3,
        });
      }

      if (p.ended_at) {
        const pEndMs = Date.parse(p.ended_at);
        if (Number.isFinite(pEndMs)) {
          const durMin =
            Number.isFinite(pStartMs) && pEndMs > pStartMs
              ? Math.round((pEndMs - pStartMs) / 60_000)
              : 0;
          events.push({
            id: 'pause-end-' + m.id + '-' + p.id,
            at: p.ended_at,
            atMs: pEndMs,
            tone: 'ok',
            title: name + ' вернулся с паузы',
            detail: durMin >= 1 ? 'Пауза ' + formatMinutesShort(durMin) : 'Пауза менее 1 мин',
            order: 4,
          });
        }
      }
    }

    if (m.ended_at) {
      const endMs = Date.parse(m.ended_at);
      if (Number.isFinite(endMs)) {
        events.push({
          id: 'member-end-' + m.id,
          at: m.ended_at,
          atMs: endMs,
          tone: 'muted',
          title: name + ' завершил выход',
          detail: m.workedMinutes > 0 ? 'Чистыми ' + formatMinutesShort(m.workedMinutes) : null,
          order: 5,
        });
      }
    }
  }

  if (validShiftStart) {
    const startParts: string[] = [];
    if (brigadeName) startParts.push(brigadeName);
    const countForStart = initialMemberCount > 0 ? initialMemberCount : shift.members.length;
    if (countForStart > 0) startParts.push('старт: ' + pluralMastersShort(countForStart));

    events.push({
      id: 'shift-open-' + shift.id,
      at: shift.started_at,
      atMs: shiftStartMs,
      tone: 'ok',
      title: 'Смена открыта',
      detail: startParts.length > 0 ? startParts.join(' · ') : null,
      order: 1,
    });
  }

  events.sort((a, b) => {
    if (b.atMs !== a.atMs) return b.atMs - a.atMs;
    if (b.order !== a.order) return b.order - a.order;
    return b.id.localeCompare(a.id);
  });

  return events.map((ev) => ({ id: ev.id, at: ev.at, atMs: ev.atMs, tone: ev.tone, title: ev.title, detail: ev.detail }));
}

