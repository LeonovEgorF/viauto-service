import { NextResponse, type NextRequest } from "next/server";
import { mainDb, mockDb, UserError } from "./master-data";
import { COOKIE, readSession, signSession, testModeFor } from "./session";
import { DbError } from "./supabase";

export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
export const isTest = (req: NextRequest) => testModeFor(req.headers.get("host"));

export function sessionOf(req: NextRequest) {
  const s = readSession(req.cookies.get(COOKIE)?.value);
  if (!s) return null;
  const testMode = isTest(req);
  if (s.demo && !testMode) return null;
  return { ...s, testMode, db: s.demo ? mockDb() : mainDb() };
}
export function withSession(req: NextRequest, res: NextResponse, id: number, demo: boolean) {
  const secure = req.nextUrl.protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
  res.cookies.set(COOKIE, signSession(id, demo), { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 180 * 86400 });
  return res;
}
export function errorResponse(e: unknown) {
  if (e instanceof UserError) {
    const status = e.code === "noaccess" ? 403 : e.code === "siteonly" ? 423 : e.code === "conflict" ? 409 : 400;
    return json({ error: e.message, code: e.code, ...e.extra }, status);
  }
  if (e instanceof DbError) console.error("supabase", e.status, e.body.slice(0, 300));
  else console.error(e);
  return json({ error: "Не удалось связаться с базой. Попробуй ещё раз", code: "db" }, 502);
}
export async function body(req: NextRequest): Promise<Record<string, any>> {
  try { return (await req.json()) ?? {}; } catch { return {}; }
}
