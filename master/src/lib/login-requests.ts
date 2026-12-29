import { createHash, randomBytes } from "node:crypto";
import { memoryDb, type Db, type Row } from "./supabase";

export const LOGIN_TTL = 10 * 60_000;
const TABLE = "master_login_requests";

export interface LoginRequest { employeeId: number; status: "pending" | "approved" | "used"; expiresAt: number }

const g = globalThis as unknown as { __viautoLogins?: Db };
/** Без Supabase запросы входа живут в памяти процесса. */
export function loginStore(db: Db): Db {
  return db.mode === "supabase" ? db : (g.__viautoLogins ??= memoryDb({ [TABLE]: [] }));
}

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const valid = (token: unknown): token is string => typeof token === "string" && /^[A-Za-z0-9_-]{16,48}$/.test(token);

export async function createLoginRequest(db: Db, employeeId: number, now = Date.now()): Promise<string> {
  const st = loginStore(db);
  await st.remove(TABLE, { expires_at: { lt: new Date(now - LOGIN_TTL).toISOString() } }).catch(() => {});
  // 22 символа: callback_data «login:…» укладывается в 64 байта Telegram.
  const token = randomBytes(16).toString("base64url");
  await st.insert(TABLE, {
    token_hash: hashToken(token), employee_id: employeeId, status: "pending",
    created_at: new Date(now).toISOString(), expires_at: new Date(now + LOGIN_TTL).toISOString(),
  });
  return token;
}

export async function getLoginRequest(db: Db, token: unknown, now = Date.now()): Promise<LoginRequest | null> {
  if (!valid(token)) return null;
  const [r] = await loginStore(db).select(TABLE, { token_hash: hashToken(token) }, { limit: 1 });
  if (!r) return null;
  const expiresAt = Date.parse(String(r.expires_at));
  if (!(expiresAt > now)) return null;
  return { employeeId: Number(r.employee_id), status: r.status, expiresAt };
}

export async function approveLoginRequest(db: Db, token: unknown, employeeId: number, now = Date.now()): Promise<boolean> {
  const r = await getLoginRequest(db, token, now);
  if (!r || r.employeeId !== employeeId || r.status === "used") return false;
  if (r.status === "approved") return true;
  const hit = await loginStore(db).update(TABLE, { token_hash: hashToken(token as string), employee_id: employeeId, status: "pending" }, { status: "approved" });
  return hit.length > 0;
}

/** Гасит подтверждённый запрос. Сессию получает только тот, кто первым перевёл его в used. */
export async function consumeLoginRequest(db: Db, token: string): Promise<boolean> {
  const hit: Row[] = await loginStore(db).update(TABLE, { token_hash: hashToken(token), status: "approved" }, { status: "used" });
  return hit.length > 0;
}
