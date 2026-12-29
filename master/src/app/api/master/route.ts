import type { NextRequest } from "next/server";
import { body, errorResponse, json, sessionOf } from "@/lib/api";
import { act, checkPromo, freeSlots, loadDay, loadSnapshot, lookupClient } from "@/lib/master-data";
import { askBrigadier, botLink, realChat } from "@/lib/telegram";

export const dynamic = "force-dynamic";
const anon = () => json({ error: "Нужно войти", code: "auth" }, 401);

export async function GET(req: NextRequest) {
  const s = sessionOf(req);
  if (!s) return req.nextUrl.searchParams.get("probe") ? json({ error: "Нужно войти", code: "auth" }) : anon();
  try {
    const q = req.nextUrl.searchParams;
    const view = q.get("view");
    if (view) {
      const [me] = await s.db.select("employees", { id: s.id }, { cols: "id,is_disabled,onboarding_done" });
      if (!me || me.is_disabled || !me.onboarding_done) return json({ error: "Нет доступа", code: "forbidden" }, 403);
      if (view === "day") return json({ cards: await loadDay(s.db, s.id, q.get("day") ?? "") });
      if (view === "client") return json({ client: await lookupClient(s.db, q.get("phone") ?? "") });
      if (view === "promo") return json({ promo: await checkPromo(s.db, q.get("code") ?? "") });
      if (view === "slots") return json({ slots: await freeSlots(s.db, q.get("day") ?? "", Math.max(1, Math.min(6, Number(q.get("need")) || 1)), Number(q.get("ignore")) || undefined) });
    }
    const snap = await loadSnapshot(s.db, s.id, { demo: s.demo, testMode: s.testMode });
    return json({ ...snap, bot: botLink("link") });
  } catch (e) { return errorResponse(e); }
}

export async function POST(req: NextRequest) {
  const s = sessionOf(req);
  if (!s) return anon();
  try {
    const b = await body(req);
    const type = String(b.type ?? "");
    const result = await act({ db: s.db, meId: s.id, testMode: s.testMode }, type, b.payload ?? {});
    if (type === "brigade.request" && result.addressee) {
      const rows = await s.db.select("employees", { id: { in: [result.addressee, s.id] } }, { cols: "id,first_name,last_name,telegram_id" });
      const to = rows.find((r) => Number(r.id) === Number(result.addressee));
      const from = rows.find((r) => Number(r.id) === s.id);
      if (to && realChat(to.telegram_id)) await askBrigadier(to.telegram_id, Number(result.id), [from?.first_name, from?.last_name].join(" "));
    }
    const snap = await loadSnapshot(s.db, s.id, { demo: s.demo, testMode: s.testMode });
    return json({ result, snapshot: { ...snap, bot: botLink("link") } });
  } catch (e) { return errorResponse(e); }
}
