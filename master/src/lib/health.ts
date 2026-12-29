export const HEALTH_TIMEOUT = 3000;
export const HEALTH_INTERVAL = 15000;

export async function pingHealth(fetcher: typeof fetch = fetch, timeout = HEALTH_TIMEOUT): Promise<boolean> {
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<false>((resolve) => {
    timer = setTimeout(() => { ctrl.abort(); resolve(false); }, timeout);
  });
  const run = (async () => {
    try {
      const res = await fetcher("/api/health", { cache: "no-store", signal: ctrl.signal });
      if (!res.ok) return false;
      const body = (await res.json()) as { ok?: boolean };
      return body?.ok === true;
    } catch {
      return false;
    }
  })();
  try { return await Promise.race([run, deadline]); } finally { clearTimeout(timer); }
}
