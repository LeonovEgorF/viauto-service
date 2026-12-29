import type { NextRequest } from "next/server";
import { body, json } from "@/lib/api";
import { act, findEmployeeByPhone, mainDb } from "@/lib/master-data";
import { getPending } from "@/lib/session";
import { tg } from "@/lib/telegram";

export const dynamic = "force-dynamic";

/** Вебхук Telegram-бота: подтверждение входа, привязка номера, передача роли. */
export async function POST(req: NextRequest) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || req.headers.get("x-telegram-bot-api-secret-token") !== secret) return json({ error: "forbidden" }, 403);
  const u = await body(req);
  const db = mainDb();
  try {
    const cb = u.callback_query;
    if (cb) {
      const from = String(cb.from?.id ?? "");
      const [kind, a, b] = String(cb.data ?? "").split(":");
      const [emp] = await db.select("employees", { telegram_id: from }, { cols: "id,is_disabled", limit: 1 });
      let text = "Не получилось";
      if (emp && !emp.is_disabled) {
        if (kind === "login") {
          const p = getPending(a);
          if (p && p.id === Number(emp.id)) { p.approved = true; text = "Вход подтверждён"; }
        } else if (kind === "brig") {
          await act({ db, meId: Number(emp.id), testMode: false }, "brigade.answer", { id: Number(b), approve: a === "1" });
          text = a === "1" ? "Роль передана" : "Отказано";
        }
      }
      await tg("answerCallbackQuery", { callback_query_id: cb.id, text });
      return json({ ok: true });
    }
    const m = u.message;
    if (m?.contact && m.contact.user_id === m.from?.id) {
      const emp = await findEmployeeByPhone(db, String(m.contact.phone_number ?? ""));
      if (emp && !emp.is_disabled) {
        await db.update("employees", { id: emp.id }, { telegram_id: String(m.from.id), telegram_username: m.from.username ?? null });
        await tg("sendMessage", { chat_id: m.chat.id, text: "Telegram подключён. Возвращайся в приложение.", reply_markup: { remove_keyboard: true } });
      } else await tg("sendMessage", { chat_id: m.chat.id, text: "Этот номер не найден среди сотрудников." });
    } else if (m?.text?.startsWith("/start")) {
      await tg("sendMessage", { chat_id: m.chat.id, text: "Поделись номером, чтобы подключить Telegram.", reply_markup: { keyboard: [[{ text: "Поделиться номером", request_contact: true }]], resize_keyboard: true, one_time_keyboard: true } });
    }
  } catch (e) { console.error("telegram", e); }
  return json({ ok: true });
}
