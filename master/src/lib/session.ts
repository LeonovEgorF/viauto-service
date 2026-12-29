import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { supabaseEnv } from "./supabase";

export const COOKIE = "viauto_master";
export interface Session { id: number; demo: boolean; exp: number }

const gs = globalThis as unknown as { __viautoSecret?: string };
function secret(): string {
  if (process.env.MASTER_SESSION_SECRET) return process.env.MASTER_SESSION_SECRET;
  const cfg = supabaseEnv();
  if (cfg) return createHash("sha256").update("viauto-master:" + cfg.key).digest("hex");
  return (gs.__viautoSecret ??= randomBytes(32).toString("hex"));
}
const mac = (v: string) => createHmac("sha256", secret()).update(v).digest("base64url");

export function signSession(id: number, demo: boolean, days = 180): string {
  const body = Buffer.from(JSON.stringify({ id, demo, exp: Date.now() + days * 86400_000 })).toString("base64url");
  return body + "." + mac(body);
}
export function readSession(token: string | undefined | null): Session | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(mac(body));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString()) as Session;
    return s.exp > Date.now() && Number.isFinite(s.id) ? s : null;
  } catch { return null; }
}

export function testModeFor(host: string | null, env: Record<string, string | undefined> = process.env): boolean {
  const flag = env.MASTER_TEST_MODE;
  if (flag === "1" || flag === "true") return true;
  if (flag === "0" || flag === "false") return false;
  if (!supabaseEnv(env)) return true;
  const h = (host ?? "").replace(/:\d+$/, "");
  return h === "localhost" || h === "127.0.0.1" || h === "[::1]";
}
