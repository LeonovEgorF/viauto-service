import type { NextRequest } from "next/server";
import { body, errorResponse, isTest, json, withSession } from "@/lib/api";
import { findEmployeeByInvite, findEmployeeByPhone, liveDb, loadSettings, mainDb, toEmployee } from "@/lib/master-data";
import { DEMO_IDS } from "@/lib/mock";
import { maskPhone, validPhone } from "@/lib/phone";
import { COOKIE, createPending, getPending, markConfirmed, pending, wasConfirmed } from "@/lib/session";
import { askLogin, botLink, botReady, realChat } from "@/lib/telegram";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const db = mainDb();
    const st = await loadSettings(db);
    const invite = req.nextUrl.searchParams.get("invite");
    let who = null;
    if (invite) {
      const r = await findEmployeeByInvite(db, invite);
      if (r && !r.is_disabled) { const e = toEmployee(r); who = { id: e.id, firstName: e.firstName, name: e.name, phone: e.phone }; }
    }
    return json({ testMode: isTest(req), live: !!liveDb(), siteOnly: st.siteOnly, servicePhone: st.phone, invite: who, bot: botLink() });
  } catch (e) { return errorResponse(e); }
}

export async function POST(req: NextRequest) {
  try {
    const b = await body(req);
    const test = isTest(req);
    const db = mainDb();
    if (b.op === "logout") {
      const res = json({ ok: true });
      res.cookies.delete(COOKIE);
      return res;
    }
    if (b.op === "demo") {
      const id = DEMO_IDS[b.role as keyof typeof DEMO_IDS];
      if (!test || !id) return json({ error: "Тестовый вход выключен" }, 403);
      return withSession(req, json({ ok: true }), id, true);
    }
    if ((await loadSettings(db)).siteOnly) return json({ error: "Приложение сейчас выключено", code: "siteonly" }, 423);

    if (b.op === "invite") {
      const r = await findEmployeeByInvite(db, String(b.token ?? ""));
      if (!r || r.is_disabled) return json({ error: "Приглашение не действует", code: "noaccess" }, 403);
      if (r.onboarding_done) return json({ error: "Приглашение уже использовано. Войди по номеру телефона", code: "used" }, 409);
      return withSession(req, json({ ok: true }), Number(r.id), false);
    }
    if (b.op === "start") {
      const phone = String(b.phone ?? "");
      if (!validPhone(phone)) return json({ error: "Введи номер полностью" }, 400);
      const r = await findEmployeeByPhone(db, phone);
      if (!r || r.is_disabled) return json({ error: "Доступ закрыт", code: "noaccess" }, 403);
      const p = createPending(Number(r.id));
      if (botReady() && realChat(r.telegram_id)) p.sent = await askLogin(r.telegram_id, p.token);
      return json({ token: p.token, masked: maskPhone(phone), sent: p.sent, bot: botLink(), canTest: test });
    }
    if (b.op === "check" || b.op === "test") {
      const token = String(b.token ?? "");
      const p = getPending(token);
      // Токен уже использован успешным подтверждением: параллельный опрос не должен показывать ложное «время вышло».
      if (!p && wasConfirmed(token)) return json({ ok: true, confirmed: true });
      if (!p) return json({ error: "Время подтверждения вышло. Введи номер снова", code: "expired" }, 410);
      if (b.op === "test") {
        if (!test) return json({ error: "Тестовое подтверждение выключено" }, 403);
        p.approved = true;
      }
      if (!p.approved) return json({ ok: false });
      pending().delete(p.token);
      markConfirmed(p.token);
      return withSession(req, json({ ok: true }), p.id, false);
    }
    return json({ error: "Неизвестное действие" }, 400);
  } catch (e) { return errorResponse(e); }
}
