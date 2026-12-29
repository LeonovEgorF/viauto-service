"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { can, isBrigadier, type Action } from "@/lib/permissions";
import { activePause, currentShift } from "@/lib/shift";
import type { Card, Snapshot } from "@/lib/types";
import { useHealth } from "./useHealth";

export type Snap = Snapshot & { bot?: string | null };
export type ApiError = { error: string; code?: string; [k: string]: any };
export type ActResult = { ok: true; result: Record<string, any> } | { ok: false; err: ApiError };

interface Store {
  snap: Snap | null;
  state: "loading" | "ready" | "anon" | "noaccess" | "siteonly" | "error";
  reload: () => Promise<Snap | null>;
  act: (type: string, payload?: Record<string, unknown>, quiet?: string[]) => Promise<ActResult>;
  busy: boolean;
  toast: (text: string, good?: boolean) => void;
  toastMsg: { text: string; good: boolean } | null;
  health: ReturnType<typeof useHealth>;
  fresh: Card | null;
  clearFresh: () => void;
  logout: () => Promise<void>;
}
const C = createContext<Store | null>(null);

export async function api<T = any>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: T & ApiError }> {
  const res = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...(init?.headers || {}) } });
  const data = await res.json().catch(() => ({ error: "Ошибка сервера" }));
  return { ok: res.ok, status: res.status, data };
}
export const post = <T = any,>(url: string, body: unknown, signal?: AbortSignal) => api<T>(url, { method: "POST", body: JSON.stringify(body), signal });

export function StoreProvider({ children }: { children: ReactNode }) {
  const [snap, setSnap] = useState<Snap | null>(null);
  const [state, setState] = useState<Store["state"]>("loading");
  const [busy, setBusy] = useState(false);
  const [toastMsg, setToast] = useState<Store["toastMsg"]>(null);
  const [fresh, setFresh] = useState<Card | null>(null);
  const known = useRef<Set<number> | null>(null);
  const who = useRef<number | null>(null);
  const seq = useRef(0);
  const router = useRouter();
  const path = usePathname();

  const apply = useCallback((next: Snap, track = false) => {
    if (who.current !== next.me.id) { known.current = null; who.current = next.me.id; setFresh(null); }
    if (track && known.current && known.current.size) {
      const n = next.cards.find((c) => !known.current!.has(c.id) && c.status === "открыта");
      if (n) setFresh(n);
    }
    known.current = new Set(next.cards.map((c) => c.id));
    setSnap(next);
    setState("ready");
  }, []);

  const reload = useCallback(async () => {
    const my = ++seq.current;
    try {
      const r = await api<Snap>("/api/master?probe=1");
      if (my !== seq.current) return null;
      if (r.ok && r.data.code !== "auth") { apply(r.data, true); return r.data; }
      if (r.data.code === "auth") { setSnap(null); setState("anon"); }
      else if (r.data.code === "noaccess") { setSnap(null); setState("noaccess"); }
      else if (r.data.code === "siteonly") { setSnap(null); setState("siteonly"); }
      else setState((st) => (st === "ready" ? st : "error"));
    } catch {
      setState((st) => (st === "ready" ? st : "error"));
    }
    return null;
  }, [apply]);

  const health = useHealth(() => { reload(); });

  useEffect(() => { reload(); }, [reload]);
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === "visible" && state === "ready") reload(); }, 15000);
    const vis = () => { if (document.visibilityState === "visible" && state === "ready") reload(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", vis); };
  }, [reload, state]);

  useEffect(() => {
    if (state === "anon" && !path.startsWith("/master/login")) router.replace("/master/login");
  }, [state, path, router]);

  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const toast = useCallback((text: string, good = false) => {
    setToast({ text, good });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 3500);
  }, []);

  const act = useCallback<Store["act"]>(async (type, payload = {}, quiet = []) => {
    setBusy(true);
    seq.current++;
    try {
      const r = await post<{ result: Record<string, any>; snapshot: Snap }>("/api/master", { type, payload });
      if (r.ok) { seq.current++; apply(r.data.snapshot); return { ok: true, result: r.data.result }; }
      if (r.data.code === "auth") setState("anon");
      if (r.data.code === "noaccess") setState("noaccess");
      if (!quiet.includes(r.data.code ?? "")) toast(r.data.error || "Не получилось");
      return { ok: false, err: r.data };
    } catch {
      health.markDown();
      toast("Нет связи с сервером. Изменение не сохранено");
      return { ok: false, err: { error: "Нет связи", code: "offline" } };
    } finally { setBusy(false); }
  }, [apply, toast, health.markDown]);

  const logout = useCallback(async () => {
    await post("/api/auth", { op: "logout" }).catch(() => null);
    seq.current++;
    known.current = null;
    setSnap(null);
    setState("anon");
    router.replace("/master/login");
  }, [router]);

  const value: Store = { snap, state, reload, act, busy, toast, toastMsg, health, fresh, clearFresh: () => setFresh(null), logout };
  return <C.Provider value={value}>{children}</C.Provider>;
}

export function useStore() {
  const v = useContext(C);
  if (!v) throw new Error("no store");
  return v;
}

export function useMaster() {
  const st = useStore();
  const snap = st.snap!;
  return useMemo(() => {
    const my = currentShift(snap.personal, snap.me.id);
    const pause = activePause(my);
    const brig = isBrigadier(snap.me, snap.shift);
    const plan = snap.schedule.find((d) => d.date === snap.today) ?? null;
    const emp = (id: number | null | undefined) => snap.employees.find((e) => e.id === id);
    const brigadierId = snap.shift ? snap.shift.brigadierId : plan?.brigadierId ?? null;
    return { ...st, snap, me: snap.me, my, pause, brig, plan, emp, brigadier: emp(brigadierId), may: (a: Action) => can(snap.me, snap.shift, a) };
  }, [st, snap]);
}

export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}
