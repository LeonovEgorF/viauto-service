const token = () => process.env.TELEGRAM_BOT_TOKEN || "";
export const botReady = () => !!token();
export function botLink(start?: string): string | null {
  const u = (process.env.TELEGRAM_BOT_USERNAME || "").replace(/^@/, "");
  if (!u) return null;
  return "https://t.me/" + u + (start ? "?start=" + encodeURIComponent(start) : "");
}
export async function tg(method: string, body: Record<string, unknown>): Promise<boolean> {
  if (!token()) return false;
  try {
    const res = await fetch("https://api.telegram.org/bot" + token() + "/" + method, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      cache: "no-store", signal: AbortSignal.timeout(6000),
    });
    return res.ok;
  } catch { return false; }
}
export const realChat = (id: unknown) => typeof id === "string" && /^-?\d+$/.test(id);
export function askLogin(chat: string, pendingToken: string) {
  return tg("sendMessage", {
    chat_id: chat, text: "Вход в приложение мастера ВиАвто. Это ты?",
    reply_markup: { inline_keyboard: [[{ text: "Это я", callback_data: "login:" + pendingToken }]] },
  });
}
export function askBrigadier(chat: string, requestId: number, who: string) {
  return tg("sendMessage", {
    chat_id: chat, text: who + " хочет стать бригадиром. После передачи он принимает оплату, закрывает машины и кассу дня.",
    reply_markup: { inline_keyboard: [[{ text: "Передать роль", callback_data: "brig:1:" + requestId }, { text: "Отказать", callback_data: "brig:0:" + requestId }]] },
  });
}
