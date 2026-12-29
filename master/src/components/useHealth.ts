"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { HEALTH_INTERVAL, pingHealth } from "@/lib/health";

export function useHealth(onBack?: () => void) {
  const [online, setOnline] = useState(true);
  const [checking, setChecking] = useState(false);
  const [lastCheck, setLastCheck] = useState<number | null>(null);
  const [lastOk, setLastOk] = useState<number | null>(null);
  const prev = useRef(true);
  const back = useRef(onBack);
  back.current = onBack;
  const inflight = useRef<Promise<boolean> | null>(null);

  const check = useCallback(() => {
    if (inflight.current) return inflight.current;
    setChecking(true);
    const p = pingHealth().then((ok) => {
      const t = Date.now();
      setLastCheck(t);
      if (ok) setLastOk(t);
      if (ok && !prev.current) back.current?.();
      prev.current = ok;
      setOnline(ok);
      setChecking(false);
      inflight.current = null;
      return ok;
    });
    inflight.current = p;
    return p;
  }, []);

  const markDown = useCallback(() => { prev.current = false; setOnline(false); setLastCheck(Date.now()); }, []);

  useEffect(() => {
    check();
    const id = setInterval(() => { if (document.visibilityState === "visible") check(); }, HEALTH_INTERVAL);
    const vis = () => { if (document.visibilityState === "visible") check(); };
    const off = () => { markDown(); check(); };
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("focus", vis);
    window.addEventListener("online", vis);
    window.addEventListener("offline", off);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("focus", vis);
      window.removeEventListener("online", vis);
      window.removeEventListener("offline", off);
    };
  }, [check, markDown]);

  return { online, checking, lastCheck, lastOk, check, markDown };
}
