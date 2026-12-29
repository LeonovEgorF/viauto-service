"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { DEMO_IDS } from "@/lib/mock";
import { QUESTIONS, loadReview, reviewKey, type TestReview } from "@/lib/onboarding";
import { showPhone, telHref } from "@/lib/phone";
import { addDays, dayMonth, dayNum, monthIn, plural, weekday } from "@/lib/time";
import type { Absence } from "@/lib/types";
import { Page } from "./chrome";
import { Icon } from "./icons";
import { DemoSwitch, useDemoLogin } from "./Login";
import { carsWord } from "./shared";
import { ABS, nextShiftText } from "./Shift";
import { useMaster } from "./store";
import { Avatar, Btn, Col, cx, Empty, Field, G2, G3, Ghost, Head, Lbl, Note, Pri, Row, s, Stat3, Tile } from "./ui";

const FAQ: [string, string][] = [
  ["Забыл закончить смену", "Скажи бригадиру. Он закончит твою смену и поправит часы."],
  ["Клиент не даёт телефон", QUESTIONS[2].why],
  ["Приехала другая машина", "Открой карточку и нажми на машину. Выбери машину из гаража клиента или поменяй тип и радиус."],
  ["Неправильный радиус", QUESTIONS[3].why],
  ["Кто закрывает оплату", QUESTIONS[4].why],
  ["Как отменить карточку", QUESTIONS[5].why],
  ["Где начать смену", QUESTIONS[0].why],
];

export function Profile() {
  const { snap, me, my, brig, emp, logout } = useMaster();
  const router = useRouter();
  const q = useSearchParams();
  const qv = q.get("v");
  const [view, setView] = useState(qv ?? "");
  const demo = useDemoLogin();
  useEffect(() => { if (qv) setView(qv); }, [qv]);
  const back = () => { if (qv && view === qv) router.back(); else setView(""); };

  if (view === "schedule") {
    const days = snap.schedule.filter((d) => !d.dayOff && (d.members.includes(me.id) || d.brigadierId === me.id));
    return (
      <Page>
        <Head title="Мой график" sub={me.name} onBack={back} />
        {!days.length && <Empty icon="cal" t="Смен в графике нет" />}
        <Col>
          {days.map((d) => {
            const today = d.date === snap.today;
            const b = emp(d.brigadierId);
            return (
              <div key={d.date} className={cx(s.sd, today && s.now)}>
                <span className={s.sdd}><small>{weekday(d.date)}</small><b>{dayNum(d.date)}</b></span>
                <span className={s.rt}><b>{today ? "Сегодня" : dayMonth(d.date)}</b><small>{d.start}–{d.end}{b && b.id !== me.id ? " · бригадир " + b.firstName : ""}</small></span>
                {today && my ? <span className={s.okc}>Идёт</span> : d.brigadierId === me.id && <span className={s.tagb}>Бригадир</span>}
              </div>
            );
          })}
        </Col>
      </Page>
    );
  }
  if (view === "help") return <Help onBack={back} />;
  if (view === "absent") return <Absent onBack={back} />;
  if (view === "broken") return <Broken onBack={back} />;

  const role = (Object.keys(DEMO_IDS) as (keyof typeof DEMO_IDS)[]).find((k) => DEMO_IDS[k] === me.id);
  const mine = snap.absences.filter((a) => a.staffId === me.id);
  return (
    <Page foot={<Ghost icon="out" onClick={logout}>Выйти</Ghost>}>
      <Head title="Профиль" onBack={() => router.push("/master")} />
      <div className={s.profile}>
        <Avatar id={me.id} name={me.name} url={me.avatar} size={72} />
        <span className={s.rt}><b>{me.name}</b><small>{brig ? "Бригадир" : "Мастер"} · {showPhone(me.phone)}</small></span>
      </div>
      <Stat3 items={[[snap.myMonth.shifts, plural(snap.myMonth.shifts, "смена", "смены", "смен") + " в " + monthIn(snap.today)], [snap.myMonth.hours, plural(snap.myMonth.hours, "час", "часа", "часов")], [me.telegram ? "Да" : "Нет", "Telegram"]]} />
      <Col>
        <Row icon="cal" t="Мой график" sub={nextShiftText(snap)} onClick={() => setView("schedule")} />
        <Row icon="help" t="Помощь" sub="Инструкции, вопросы, поддержка" onClick={() => setView("help")} />
        <Row icon="play" t="Видео обучения" sub="Посмотреть ещё раз" onClick={() => router.push("/master/onboarding?v=rewatch")} />
        <Row icon="tool" t="Сломался станок" sub={my || brig ? "Переставить машины на другой пост" : "Доступно на смене"} onClick={my || brig ? () => setView("broken") : undefined} />
        <Row icon="out" t="Отпроситься" sub={mine.length ? ABS[mine[0].type] + " с " + dayMonth(mine[0].start) + (mine[0].status === "pending" ? " · на рассмотрении" : "") : "Отгул, отпуск или больничный"} onClick={() => setView("absent")} />
        <Row icon="home" t="Иконка на экран" sub="Как поставить приложение" onClick={() => router.push("/master/onboarding?v=install")} />
      </Col>
      {snap.testMode && <DemoSwitch current={snap.demo ? role : undefined} onPick={(r) => { demo(r); }} />}
    </Page>
  );
}

function Help({ onBack }: { onBack: () => void }) {
  const { act, toast, snap, me } = useMaster();
  const [open, setOpen] = useState(0);
  const [write, setWrite] = useState(false);
  const [text, setText] = useState("");
  const [review, setReview] = useState<TestReview | null>(null);
  const [showReview, setShowReview] = useState(false);
  const rkey = reviewKey(snap.mode, me.id);
  useEffect(() => { setReview(loadReview(localStorage, rkey)); }, [rkey]);
  if (showReview && review) return (
    <Page>
      <Head title="Разбор теста" sub={review.mistakes.length ? review.mistakes.length + " " + plural(review.mistakes.length, "ошибка", "ошибки", "ошибок") : "Без ошибок"} onBack={() => setShowReview(false)} />
      {!review.mistakes.length ? <Empty icon="check" t="Все ответы верные" /> : (
        <Col sm>
          {review.mistakes.map((m) => (
            <div key={m.q} className={s.faq}>
              <b>{m.q}</b>
              <p>Твой ответ: {m.answer}</p>
              <p>Правильно: {m.right}</p>
              <p>{m.why}</p>
            </div>
          ))}
        </Col>
      )}
    </Page>
  );
  if (write) return (
    <Page foot={<Pri disabled={!text.trim()} onClick={async () => { const r = await act("support.send", { text }); if (r.ok) { toast("Сообщение отправлено", true); setText(""); setWrite(false); } }}>Отправить</Pri>}>
      <Head title="Поддержка" onBack={() => setWrite(false)} />
      <label><div className={s.fl}>Что случилось</div><textarea className={s.input} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} /></label>
    </Page>
  );
  return (
    <Page foot={<Btn onClick={() => setWrite(true)}>Написать в поддержку</Btn>}>
      <Head title="Помощь" onBack={onBack} />
      {review && <Row icon="check" t="Разбор теста" sub={review.mistakes.length ? review.mistakes.length + " " + plural(review.mistakes.length, "ошибка", "ошибки", "ошибок") : "Без ошибок"} onClick={() => setShowReview(true)} />}
      <Col sm>
        {FAQ.map(([t, a], i) => open === i
          ? <div key={t} className={s.faq}><b>{t}</b><p>{a}</p></div>
          : <button type="button" key={t} className={s.faqbtn} onClick={() => setOpen(i)}>{t}<Icon n="next" s={22} className={s.chev} /></button>)}
      </Col>
    </Page>
  );
}

function Absent({ onBack }: { onBack: () => void }) {
  const { snap, act, toast } = useMaster();
  const [type, setType] = useState<Absence["type"]>("day_off");
  const [a, setA] = useState(addDays(snap.today, 1));
  const [b, setB] = useState(addDays(snap.today, 1));
  const [note, setNote] = useState("");
  return (
    <Page foot={<Pri disabled={!a || !b || b < a} onClick={async () => { const r = await act("absence.create", { type, start: a, end: b, note }); if (r.ok) { toast("Запрос отправлен владельцу", true); onBack(); } }}>Отправить владельцу</Pri>}>
      <Head title="Отпроситься" onBack={onBack} />
      <G3>
        {([["day_off", "Отгул"], ["vacation", "Отпуск"], ["sick_leave", "Больничный"]] as const).map(([k, l]) => <Tile key={k} t={l} on={type === k} onClick={() => setType(k)} />)}
      </G3>
      <G2>
        <Field label="С" type="date" value={a} onChange={(v) => { setA(v); if (b < v) setB(v); }} />
        <Field label="По" type="date" value={b} onChange={setB} />
      </G2>
      <Field label="Комментарий" value={note} onChange={setNote} ph="По желанию" max={500} />
    </Page>
  );
}

function Broken({ onBack }: { onBack: () => void }) {
  const { snap, act, toast } = useMaster();
  const posts = snap.posts.map((p) => p.number);
  const [from, setFrom] = useState(posts[0] ?? 1);
  const [to, setTo] = useState(posts[1] ?? 2);
  const count = snap.cards.filter((c) => c.status === "открыта" && c.post === from).length;
  return (
    <Page foot={<Pri disabled={from === to} onClick={async () => { const r = await act("post.broken", { from, to }); if (r.ok) { toast("Переставлено машин: " + r.result.moved, true); onBack(); } }}>Переставить на пост {to}</Pri>}>
      <Head title="Пост не работает" onBack={onBack} />
      <Lbl>Какой пост</Lbl>
      <G3>{posts.map((p) => <Tile key={p} cls="num2" t={p} on={from === p} onClick={() => { setFrom(p); if (to === p) setTo(posts.find((x) => x !== p) ?? p); }} />)}</G3>
      <Lbl>{count ? "Куда переставить " + carsWord(count) : "Куда переставить"}</Lbl>
      {!count && <Note kind="info">На этом посту сейчас нет открытых машин. Владелец всё равно получит сообщение.</Note>}
      <G2>{posts.filter((p) => p !== from).map((p) => <Tile key={p} t={"Пост " + p} on={to === p} onClick={() => setTo(p)} />)}</G2>
      {snap.settings.phone && <Btn icon="phone" href={telHref(snap.settings.phone)}>Позвонить в сервис</Btn>}
    </Page>
  );
}
