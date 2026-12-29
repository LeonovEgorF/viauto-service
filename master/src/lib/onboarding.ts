export const STEPS = ["photo", "telegram", "video", "test"] as const;
export type Step = (typeof STEPS)[number];
export type Progress = Record<Step, boolean>;

export function nextStep(p: Progress): Step | null {
  return STEPS.find((s) => !p[s]) ?? null;
}
export function canOpenStep(p: Progress, s: Step): boolean {
  const i = STEPS.indexOf(s);
  return STEPS.slice(0, i).every((x) => p[x]);
}
export const onboardingComplete = (p: Progress) => STEPS.every((s) => p[s]);

export interface Question { q: string; options: string[]; right: number; why: string }
export const QUESTIONS: Question[] = [
  { q: "Где можно начать смену?", options: ["Из дома", "Ближе 1 км от сервиса", "Где угодно"], right: 1, why: "Смена начинается только рядом с сервисом, в радиусе 1 км." },
  { q: "Идёт ли пауза в рабочие часы?", options: ["Да", "Нет"], right: 1, why: "Время паузы в рабочие часы не входит." },
  { q: "Клиент из очереди не захотел оставить телефон. Что делаешь?", options: ["Создаю карточку без телефона", "Не обслуживаю", "Вписываю любой номер"], right: 0, why: "Телефон необязателен. Карточка создаётся без номера." },
  { q: "Приехала машина с другим радиусом. Что делаешь?", options: ["Оставляю как есть", "Меняю радиус в карточке", "Создаю вторую карточку"], right: 1, why: "Правишь ту же карточку, сумма пересчитается сама." },
  { q: "Кто может закрыть машину с оплатой?", options: ["Любой мастер", "Только бригадир"], right: 1, why: "Создать и поправить карточку можешь ты. Принимает оплату и закрывает машину бригадир смены." },
  { q: "Что нужно, чтобы отменить карточку?", options: ["Ничего", "Указать причину"], right: 1, why: "При отмене причина обязательна. Её видит владелец." },
];

export function scoreTest(answers: number[]): { errors: number; wrong: number[]; complete: boolean } {
  const wrong: number[] = [];
  QUESTIONS.forEach((q, i) => { if (answers[i] !== q.right) wrong.push(i); });
  const complete = answers.length === QUESTIONS.length && answers.every((a, i) => Number.isInteger(a) && a >= 0 && a < QUESTIONS[i].options.length);
  return { errors: wrong.length, wrong, complete };
}

export const CHAPTERS = [
  { title: "Как работает ВиАвто", sec: 60, cap: "ВиАвто: шиномонтаж и хранение шин", demo: "ВиАвто-Сервис" },
  { title: "Моя смена", sec: 50, cap: "Начни смену, когда пришёл на место", demo: "Начать смену" },
  { title: "Карточка машины", sec: 90, cap: "Нажми на машину, чтобы открыть карточку", demo: "Geely Monjaro" },
  { title: "Очередь и звонок", sec: 70, cap: "«Новая машина» для очереди, «Звонок» для записи", demo: "Новая машина" },
  { title: "Хранение шин", sec: 60, cap: "Прими шины и отметь оплату", demo: "205/55 R16" },
];
export const VIDEO_TOTAL = CHAPTERS.reduce((s, c) => s + c.sec, 0);
export function chapterAt(sec: number): number {
  let acc = 0;
  for (let i = 0; i < CHAPTERS.length; i++) {
    acc += CHAPTERS[i].sec;
    if (sec < acc) return i;
  }
  return CHAPTERS.length - 1;
}

export interface TestMistake { q: string; answer: string; right: string; why: string }
export interface TestReview { at: string; mistakes: TestMistake[] }
type KV = Pick<Storage, "getItem" | "setItem">;
export const reviewKey = (mode: string, id: number) => "viauto.test." + mode + "." + id;

export function buildReview(answers: number[], at = new Date().toISOString()): TestReview {
  return {
    at,
    mistakes: scoreTest(answers).wrong.map((i) => {
      const q = QUESTIONS[i];
      return { q: q.q, answer: q.options[answers[i]] ?? "", right: q.options[q.right], why: q.why };
    }),
  };
}
export function saveReview(kv: KV, key: string, r: TestReview) {
  try { kv.setItem(key, JSON.stringify(r)); } catch { /* хранилище браузера недоступно */ }
}
export function loadReview(kv: KV, key: string): TestReview | null {
  try {
    const r = JSON.parse(kv.getItem(key) ?? "null") as TestReview | null;
    return r && Array.isArray(r.mistakes) ? r : null;
  } catch { return null; }
}
