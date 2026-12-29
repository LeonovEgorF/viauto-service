"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CHAPTERS, QUESTIONS, STEPS, VIDEO_TOTAL, buildReview, canOpenStep, chapterAt, nextStep, reviewKey, saveReview, scoreTest, type Progress, type Step } from "@/lib/onboarding";
import { showPhone } from "@/lib/phone";
import { plural } from "@/lib/time";
import { Page } from "./chrome";
import { Icon } from "./icons";
import { Install } from "./Install";
import { InviteBody } from "./Login";
import { readImage } from "./media";
import { isStandalone } from "./PwaBoot";
import { useMaster } from "./store";
import { Avatar, Btn, Col, cx, G2, Head, Hero, Lbl, Mark, Note, Pri, Rad, Row, s, Steps, Tile } from "./ui";

const META: Record<Step, [string, string]> = {
  photo: ["Своё фото", "Чтобы бригада тебя узнавала"],
  telegram: ["Подключить Telegram", "Для входа и напоминаний"],
  video: ["Видео", "Про работу в ВиАвто и приложение"],
  test: ["Короткий тест", QUESTIONS.length + " вопросов"],
};
const NEXT: Record<Step, string> = { photo: "фото", telegram: "Telegram", video: "видео", test: "тест" };

export function Onboarding() {
  const { me, snap, act, reload, toast } = useMaster();
  const router = useRouter();
  const q = useSearchParams();
  const init = q.get("v");
  const [view, setView] = useState<string>(init ?? "hub");
  const [toHub, setToHub] = useState(false);
  useEffect(() => {
    if (!init && !me.onboardingDone && !localStorage.getItem("viauto.install") && !isStandalone()) { setToHub(true); setView("install"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const vkey = "viauto.video." + snap.mode + "." + me.id;
  const [video, setVideo] = useState(false);
  const [errors, setErrors] = useState(0);
  useEffect(() => { setVideo(localStorage.getItem(vkey) === "1"); }, [vkey]);
  useEffect(() => { if (init) setView(init); }, [init]);

  const p: Progress = { photo: !!me.avatar, telegram: me.telegram, video, test: me.testDone };
  const next = nextStep(p);

  if (view === "invite") return (
    <Page foot={<Pri onClick={() => (isStandalone() ? router.replace("/master/shift") : setView("install"))}>Войти</Pri>}>
      <InviteBody id={me.id} first={me.firstName} name={me.name} phone={me.phone} />
    </Page>
  );
  if (view === "install") return toHub
    ? <Install onBack={() => setView("hub")} onDone={() => setView("hub")} />
    : <Install onBack={() => router.push("/master/shift")} onDone={() => router.replace("/master/shift")} />;
  if (view === "rewatch") return <Video rewatch onBack={() => router.back()} onDone={() => router.back()} />;
  if (view === "done") return (
    <Page foot={<Pri onClick={() => router.replace("/master")}>К машинам дня</Pri>}>
      <Mark />
      <Hero title={"Готово, " + me.firstName + ". Работаем"} sub={"Тест сдан, " + errors + " " + plural(errors, "ошибка", "ошибки", "ошибок") + ". Разбор сохранён в «Помощи»."} />
      <Col><Row icon="tire" t="Шиномонтаж" sub="Все машины на сегодня" /><Row icon="store" t="Хранение" sub="Приём шин" /></Col>
    </Page>
  );
  if (me.onboardingDone) return (
    <Page foot={<Pri onClick={() => router.replace("/master")}>К машинам дня</Pri>}>
      <Mark /><Hero title="Обучение пройдено" sub="Все разделы открыты." />
    </Page>
  );

  const back = () => setView("hub");
  if (view === "photo") return <Photo onBack={back} onSave={async (image) => { const r = await act("onb.photo", { image }); if (r.ok) back(); }} />;
  if (view === "telegram") return (
    <Page foot={<>
      {me.telegram ? <Pri onClick={back}>Дальше</Pri> : <>
        {snap.bot && <Pri icon="tg" onClick={() => window.open(snap.bot!, "_blank")}>Открыть Telegram</Pri>}
        {snap.testMode && <Btn kind={snap.bot ? "sec" : "pri"} sub="Только в тестовом режиме" onClick={async () => { const r = await act("onb.telegram.test"); if (r.ok) back(); }}>Подключить тестово</Btn>}
        <Btn kind="ghost" onClick={async () => { const n = await reload(); if (n?.me.telegram) back(); else toast("Telegram ещё не подключён"); }}>Я подключил, проверить</Btn>
      </>}
    </>}>
      <Head title="Telegram" onBack={back} />
      <Steps i={2} n={4} />
      <Hero title={<>Подключи свой<br />Telegram</>} />
      <div className={cx(s.facts, s.big)}><div>Вход в приложение без пароля</div><div>Напоминание, что пауза заканчивается</div><div>Запросы бригадиру</div></div>
      <Note kind="info" icon="tg">В Telegram должен быть номер <b>{showPhone(me.phone)}</b>. В боте нажми «Старт», потом «Поделиться номером».</Note>
      {!snap.bot && !snap.testMode && <Note kind="warn" icon="warn">Бот Telegram ещё не настроен. Обратись к владельцу.</Note>}
    </Page>
  );
  if (view === "video") return <Video onBack={back} onDone={() => { localStorage.setItem(vkey, "1"); setVideo(true); back(); }} />;
  if (view === "test") return <Test onBack={back} onFinish={async (answers) => {
    const r = await act("onb.finish", { answers, video: true });
    if (r.ok) { saveReview(localStorage, reviewKey(snap.mode, me.id), buildReview(answers)); setErrors(r.result.errors); setView("done"); }
  }} />;

  return (
    <Page foot={next && <Pri onClick={() => setView(next)}>Дальше: {NEXT[next]}</Pri>}>
      <Head title="Обучение" sub={me.name} onBack={() => router.push("/master/shift")} />
      <Col>
        {STEPS.map((st, i) => (
          <button type="button" key={st} className={cx(s.ostep, p[st] && s.done, next === st && s.cur)} disabled={!canOpenStep(p, st)} onClick={() => setView(st)}>
            <span className={s.on_}>{p[st] ? <Icon n="check" /> : i + 1}</span>
            <span className={s.rt}><b>{META[st][0]}</b><small>{p[st] ? "Готово" : META[st][1]}</small></span>
          </button>
        ))}
      </Col>
      <Lbl>После обучения откроется</Lbl>
      <div className={s.facts}><div>Машины на сегодня</div><div>Живая очередь и запись по звонку</div><div>Хранение шин</div></div>
    </Page>
  );
}

function Photo({ onBack, onSave }: { onBack: () => void; onSave: (img: string) => void }) {
  const { me, toast } = useMaster();
  const [img, setImg] = useState<string | null>(me.avatar);
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const pick = async (f?: File) => { if (!f) return; try { setImg(await readImage(f, 640)); } catch { toast("Не удалось открыть фото"); } };
  return (
    <Page foot={<Pri disabled={!img || img === me.avatar} onClick={() => img && onSave(img)}>Сохранить фото</Pri>}>
      <Head title="Своё фото" onBack={onBack} />
      <Steps i={1} n={4} />
      <Hero title="Фото для бригады" sub="Лицо целиком, при нормальном свете" />
      <div className={s.photo}><Avatar id={me.id} name={me.name} url={img} size={200} /></div>
      <input ref={cam} className={s.hidden} type="file" accept="image/*" capture="user" onChange={(e) => pick(e.target.files?.[0])} />
      <input ref={gal} className={s.hidden} type="file" accept="image/*" onChange={(e) => pick(e.target.files?.[0])} data-testid="avatar-file" />
      <G2>
        <Btn icon="cam" onClick={() => cam.current?.click()}>Камера</Btn>
        <Btn icon="image" onClick={() => gal.current?.click()}>Из галереи</Btn>
      </G2>
    </Page>
  );
}

const mmss = (t: number) => Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");

function Video({ onBack, onDone, rewatch }: { onBack: () => void; onDone: () => void; rewatch?: boolean }) {
  const src = process.env.NEXT_PUBLIC_TRAINING_VIDEO_URL;
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  // Без загруженного ролика показываем обучающие кадры в ускоренном темпе (около 33 секунд)
  useEffect(() => {
    if (!playing || src) return;
    const id = setInterval(() => setT((v) => {
      const n = Math.min(VIDEO_TOTAL, v + 1);
      if (n >= VIDEO_TOTAL) { setPlaying(false); setEnded(true); }
      return n;
    }), 100);
    return () => clearInterval(id);
  }, [playing, src]);
  const ci = chapterAt(t);
  const ch = CHAPTERS[ci];
  return (
    <Page foot={<Pri disabled={!ended && !rewatch} onClick={onDone}>{ended || rewatch ? "Дальше" : "Досмотри видео"}</Pri>}>
      <Head title="Видео" onBack={onBack} />
      {!rewatch && <Steps i={3} n={4} />}
      <div className={s.video}>
        {src ? <video src={src} controls playsInline onEnded={() => setEnded(true)} /> : <>
          <div className={s.vfr}>
            <div className={s.mini}><span>11:00</span><b>{ch.demo}</b><Rad r={18} /></div>
            <button type="button" className={s.playb} aria-label={playing ? "Пауза" : "Смотреть"} onClick={() => { if (t >= VIDEO_TOTAL) setT(0); setPlaying((v) => !v); }}>
              <Icon n={playing ? "pause" : "play"} s={36} />
            </button>
            <div className={s.vcap}>{ch.cap}</div>
          </div>
          <div className={s.vbar}><i style={{ width: (t / VIDEO_TOTAL) * 100 + "%" }} /></div>
          <div className={s.vt}><span>{mmss(t)}</span><span>{mmss(VIDEO_TOTAL)}</span></div>
        </>}
      </div>
      <div className={s.chap}>
        {CHAPTERS.map((c, i) => (
          <div key={c.title} className={cx(i < ci || ended ? s.done : i === ci && s.cur)}>
            <span>{i < ci || ended ? <Icon n="check" s={20} /> : i + 1}</span><b>{c.title}</b><small>{mmss(c.sec)}</small>
          </div>
        ))}
      </div>
    </Page>
  );
}

function Test({ onBack, onFinish }: { onBack: () => void; onFinish: (a: number[]) => void }) {
  const [answers, setAnswers] = useState<number[]>([]);
  const [pick, setPick] = useState<number | null>(null);
  const [shown, setShown] = useState(false);
  const i = Math.min(answers.length - (shown ? 1 : 0), QUESTIONS.length - 1);
  const q = QUESTIONS[i];
  const errs = answers.filter((a, k) => a !== QUESTIONS[k].right).length;
  const advance = (list: number[]) => {
    setShown(false); setPick(null);
    if (list.length === QUESTIONS.length) onFinish(list);
  };
  const submit = () => {
    if (pick == null) return;
    const list = [...answers, pick];
    setAnswers(list);
    if (pick === q.right) advance(list); else setShown(true);
  };
  if (answers.length === QUESTIONS.length && !shown) {
    const r = scoreTest(answers);
    return <Page foot={<Pri onClick={() => onFinish(answers)}>Завершить обучение</Pri>}><Head title="Тест" /><Hero title="Тест пройден" sub={"Ошибок: " + r.errors} /></Page>;
  }
  return (
    <Page foot={shown ? <Pri onClick={() => advance(answers)}>Понял, дальше</Pri> : <Pri disabled={pick == null} onClick={submit}>Ответить</Pri>}>
      <Head title="Тест" sub={errs ? "Ошибок: " + errs : undefined} onBack={onBack} />
      <Steps i={i + 1} n={QUESTIONS.length} label={"Вопрос " + (i + 1) + " из " + QUESTIONS.length} />
      <div className={s.h3}>{q.q}</div>
      <Col>
        {q.options.map((o, k) => shown
          ? <Tile key={o} t={o} cls={k === q.right ? "good" : k === answers[i] ? "bad" : "left"} icon={k === q.right ? "check" : k === answers[i] ? "x" : undefined} />
          : <Tile key={o} t={o} cls="left" on={pick === k} onClick={() => setPick(k)} />)}
      </Col>
      {shown && <Note kind="info">{q.why}</Note>}
    </Page>
  );
}
