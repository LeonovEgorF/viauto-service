"use client";
import { useEffect, useState } from "react";

export interface InstallEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }
let deferred: InstallEvent | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function PwaBoot() {
  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); deferred = e as InstallEvent; emit(); };
    const onInstalled = () => { deferred = null; localStorage.setItem("viauto.install", "done"); emit(); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => {});
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);
  return null;
}

export function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone === true;
}

export function useInstallPrompt() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((x) => x + 1); subs.add(f); f(); return () => { subs.delete(f); }; }, []);
  return {
    available: !!deferred,
    install: async () => {
      if (!deferred) return false;
      const e = deferred;
      await e.prompt();
      const r = await e.userChoice;
      deferred = null; emit();
      return r.outcome === "accepted";
    },
  };
}
