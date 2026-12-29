import type { Pause, PersonalShift } from "./types";

export const GEO_RADIUS_M = 1000;
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000, rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export type GeoCheck = { ok: true; distance: number } | { ok: false; reason: "missing" | "far"; distance: number };
export function checkGeo(pos: { lat: number; lng: number } | null | undefined, service: { lat: number; lng: number }): GeoCheck {
  if (!pos || !Number.isFinite(pos.lat) || !Number.isFinite(pos.lng)) return { ok: false, reason: "missing", distance: 0 };
  const distance = distanceM(pos, service);
  return distance <= GEO_RADIUS_M ? { ok: true, distance } : { ok: false, reason: "far", distance };
}

export type PauseChoice = { kind: "preset"; minutes: number } | { kind: "custom"; minutes: number } | { kind: "fact" };
export const PAUSE_PRESETS = [15, 30, 60];
export const CUSTOM_MIN = 5, CUSTOM_MAX = 240;

export function plannedMinutes(c: PauseChoice): number | null {
  if (c.kind === "fact") return null;
  const m = Math.round(c.minutes);
  if (!Number.isFinite(m) || m < CUSTOM_MIN || m > CUSTOM_MAX) throw new Error("Пауза от 5 до 240 минут");
  return m;
}
export function pauseState(p: Pick<Pause, "start" | "planned">, now: number) {
  const elapsed = Math.max(0, now - Date.parse(p.start));
  if (p.planned == null) return { fact: true as const, elapsed, left: 0, over: false };
  const left = p.planned * 60_000 - elapsed;
  return { fact: false as const, elapsed, left: Math.max(0, left), over: left <= 0 };
}

export function pauseMinutes(pauses: Pause[], now: number): number {
  return pauses.reduce((s, p) => s + Math.max(0, ((p.end ? Date.parse(p.end) : now) - Date.parse(p.start)) / 60_000), 0);
}
export function workedMinutes(s: PersonalShift, now: number): number {
  if (s.manualHours != null) return s.manualHours * 60;
  if (s.end && s.hours != null) return s.hours * 60;
  const end = s.end ? Date.parse(s.end) : now;
  return Math.max(0, (end - Date.parse(s.start)) / 60_000 - pauseMinutes(s.pauses, end));
}
export const activePause = (s: PersonalShift | undefined) => s?.pauses.find((p) => !p.end) ?? null;
export const currentShift = (list: PersonalShift[], id: number) => list.find((s) => s.employeeId === id && !s.end);
export const dayMinutes = (list: PersonalShift[], id: number, now: number) =>
  list.filter((s) => s.employeeId === id).reduce((a, s) => a + workedMinutes(s, now), 0);
