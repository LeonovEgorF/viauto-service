/* Серверный доступ к Supabase через REST. Ключ никогда не уходит в браузер. */

export type Row = Record<string, any>;
export type Filter = Record<string, string | number | boolean | null | { gte?: string; lte?: string; lt?: string; in?: (string | number)[] }>;

export interface Db {
  mode: "supabase" | "mock";
  select<T extends Row = Row>(table: string, filter?: Filter, opts?: { cols?: string; order?: string; limit?: number }): Promise<T[]>;
  insert<T extends Row = Row>(table: string, row: Row): Promise<T>;
  update<T extends Row = Row>(table: string, filter: Filter, patch: Row): Promise<T[]>;
  remove(table: string, filter: Filter): Promise<void>;
  hasColumn(table: string, col: string): Promise<boolean>;
  upload(bucket: string, path: string, bytes: Uint8Array, type: string): Promise<string>;
  sign(bucket: string, path: string): Promise<string | null>;
}

export class DbError extends Error {
  constructor(readonly status: number, readonly body: string) {
    super("Supabase: ошибка запроса " + status);
  }
}

export function supabaseEnv(env: Record<string, string | undefined> = process.env) {
  const url = (env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/$/, "");
  const key = (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();
  return url && key ? { url, key } : null;
}

export function toQuery(filter: Filter = {}): string[] {
  const out: string[] = [];
  const e = (v: unknown) => encodeURIComponent(String(v));
  for (const [k, v] of Object.entries(filter)) {
    if (v === null) out.push(k + "=is.null");
    else if (typeof v === "boolean") out.push(k + "=is." + v);
    else if (typeof v === "object") {
      if (v.gte !== undefined) out.push(k + "=gte." + e(v.gte));
      if (v.lte !== undefined) out.push(k + "=lte." + e(v.lte));
      if (v.lt !== undefined) out.push(k + "=lt." + e(v.lt));
      if (v.in) out.push(k + "=in.(" + v.in.map((x) => e('"' + String(x).replace(/"/g, "") + '"')).join(",") + ")");
    } else out.push(k + "=eq." + e(v));
  }
  return out;
}

export function matches(row: Row, filter: Filter = {}): boolean {
  for (const [k, v] of Object.entries(filter)) {
    const x = row[k] ?? null;
    if (v === null) { if (x !== null) return false; }
    else if (typeof v === "object") {
      if (v.gte !== undefined && !(x !== null && x >= v.gte)) return false;
      if (v.lte !== undefined && !(x !== null && x <= v.lte)) return false;
      if (v.lt !== undefined && !(x !== null && x < v.lt)) return false;
      if (v.in && !v.in.map(String).includes(String(x))) return false;
    } else if (String(x) !== String(v)) return false;
  }
  return true;
}

export function supabaseDb(cfg: { url: string; key: string }): Db {
  const auth: Record<string, string> = cfg.key.startsWith("sb_") ? { apikey: cfg.key } : { apikey: cfg.key, Authorization: "Bearer " + cfg.key };
  async function req(path: string, init: RequestInit = {}) {
    const res = await fetch(cfg.url + "/rest/v1/" + path, {
      ...init, cache: "no-store", signal: AbortSignal.timeout(10000),
      headers: { ...auth, "Content-Type": "application/json", ...(init.headers || {}) },
    });
    if (!res.ok) throw new DbError(res.status, await res.text().catch(() => ""));
    return res;
  }
  const cols = new Map<string, boolean>();
  return {
    mode: "supabase",
    async select(table, filter = {}, o = {}) {
      if (Object.values(filter).some((v) => v && typeof v === "object" && v.in && !v.in.length)) return [];
      const q = ["select=" + (o.cols ?? "*"), ...toQuery(filter)];
      if (o.order) q.push("order=" + o.order);
      q.push("limit=" + (o.limit ?? 1000));
      return (await req(table + "?" + q.join("&"))).json();
    },
    async insert(table, row) {
      const res = await req(table, { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(row) });
      return (await res.json())[0];
    },
    async update(table, filter, patch) {
      const q = toQuery(filter);
      if (!q.length) throw new Error("update без условия");
      const res = await req(table + "?" + q.join("&"), { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(patch) });
      return res.json();
    },
    async remove(table, filter) {
      const q = toQuery(filter);
      if (!q.length) throw new Error("delete без условия");
      await req(table + "?" + q.join("&"), { method: "DELETE" });
    },
    async hasColumn(table, col) {
      const k = table + "." + col;
      if (cols.get(k)) return true;
      try { await req(table + "?select=" + col + "&limit=0"); cols.set(k, true); return true; }
      catch (e) { if (e instanceof DbError && e.status === 400) return false; throw e; }
    },
    async upload(bucket, path, bytes, type) {
      const res = await fetch(cfg.url + "/storage/v1/object/" + bucket + "/" + path, {
        method: "POST", cache: "no-store", signal: AbortSignal.timeout(20000),
        headers: { ...auth, "Content-Type": type, "x-upsert": "true" }, body: Buffer.from(bytes),
      });
      if (!res.ok) throw new DbError(res.status, await res.text().catch(() => ""));
      return cfg.url + "/storage/v1/object/public/" + bucket + "/" + path;
    },
    async sign(bucket, path) {
      const res = await fetch(cfg.url + "/storage/v1/object/sign/" + bucket + "/" + path, {
        method: "POST", cache: "no-store", signal: AbortSignal.timeout(8000),
        headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 3600 }),
      });
      if (!res.ok) return null;
      const b = (await res.json()) as { signedURL?: string };
      return b.signedURL ? cfg.url + "/storage/v1" + b.signedURL : null;
    },
  };
}

export function memoryDb(seed: Record<string, Row[]>): Db {
  const t: Record<string, Row[]> = structuredClone(seed);
  const tab = (n: string) => (t[n] ??= []);
  const files = new Map<string, string>();
  const clone = <T>(x: T): T => structuredClone(x);
  return {
    mode: "mock",
    async select(table, filter = {}, o = {}) {
      let rows = tab(table).filter((r) => matches(r, filter));
      if (o.order) {
        const [c, dir] = o.order.split(".");
        rows = [...rows].sort((a, b) => (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0) * (dir === "desc" ? -1 : 1));
      }
      return clone(rows.slice(0, o.limit ?? 1000)) as any;
    },
    async insert(table, row) {
      const list = tab(table);
      const id = row.id ?? (table === "staff_absences" ? "a" + (list.length + 1) : list.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1);
      const r = { ...clone(row), id };
      list.push(r);
      return clone(r) as any;
    },
    async update(table, filter, patch) {
      const hit = tab(table).filter((r) => matches(r, filter));
      hit.forEach((r) => Object.assign(r, clone(patch)));
      return clone(hit) as any;
    },
    async remove(table, filter) { t[table] = tab(table).filter((r) => !matches(r, filter)); },
    async hasColumn() { return true; },
    async upload(bucket, path, bytes, type) {
      const url = "data:" + type + ";base64," + Buffer.from(bytes).toString("base64");
      files.set(bucket + "/" + path, url);
      return url;
    },
    async sign(bucket, path) { return files.get(bucket + "/" + path) ?? null; },
  };
}
