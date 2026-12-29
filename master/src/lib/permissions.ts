import type { BrigadeShift, Card, Employee } from "./types";

export type Action =
  | "shift.start" | "shift.pause" | "shift.end"
  | "cards.view" | "cards.edit" | "cards.cancel" | "cards.confirm"
  | "cards.pay" | "cards.noshow" | "cards.reopen"
  | "storage.view" | "storage.accept" | "storage.issue"
  | "brigade.request" | "brigade.manage" | "day.close"
  | "profile";

const NEWBIE: Action[] = ["shift.start", "shift.pause", "shift.end"];
const BRIGADIER: Action[] = ["cards.pay", "cards.noshow", "cards.reopen", "storage.issue", "brigade.manage", "day.close"];

export function isBrigadier(me: Pick<Employee, "id" | "onboardingDone">, shift: BrigadeShift | null): boolean {
  return !!shift && shift.status === "открыта" && shift.brigadierId === me.id && me.onboardingDone;
}

export function can(me: Pick<Employee, "id" | "onboardingDone" | "disabled">, shift: BrigadeShift | null, action: Action): boolean {
  if (me.disabled) return false;
  if (NEWBIE.includes(action)) return true;
  if (!me.onboardingDone) return false;
  if (BRIGADIER.includes(action)) return isBrigadier(me, shift);
  if (action === "brigade.request") return !!shift && shift.status === "открыта" && !isBrigadier(me, shift);
  return true;
}

/** Прошлую незакрытую смену закрывает её бригадир (п. 108). Если бригадира у неё не было, может бригадир сегодняшнего дня. */
export function canClosePrevious(me: Pick<Employee, "id" | "onboardingDone" | "disabled">, prev: BrigadeShift | null, today: BrigadeShift | null): boolean {
  if (!prev || me.disabled || !me.onboardingDone) return false;
  if (prev.brigadierId != null) return prev.brigadierId === me.id;
  return isBrigadier(me, today);
}

export function canEditCard(card: Pick<Card, "status">, cardDay: string, today: string): boolean {
  return card.status === "открыта" && cardDay === today;
}
