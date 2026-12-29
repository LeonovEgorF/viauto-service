"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { cashReady, cashSummary, parseCash } from "@/lib/payment";
import { money, r2 } from "@/lib/pricing";
import { activePause, checkGeo, currentShift, CUSTOM_MAX, CUSTOM_MIN, dayMinutes, pauseMinutes, pauseState, workedMinutes, type PauseChoice } from "@/lib/shift";
import { addDays, dayLabel, dayMonth, dur, durLong, hm, monthIn, plural, stopwatch } from "@/lib/time";
import type { Absence, Employee, PreviousDay } from "@/lib/types";
import { Batch } from "./Batch";
import { Page, Top } from "./chrome";
import { Icon } from "./icons";
import { getPosition } from "./media";
import { carsWord } from "./shared";
import { useMaster, useNow } from "./store";
import { Avatar, Btn, Col, cx, Dot, Empty, Field, G2, Ghost, Head, Hero, Lbl, Mark, Note, Person, Pri, Row, s, Stat3, Stepper, Tile } from "./ui";

export const ABS: Record<Absence["type"], string> = { vacation: "В отпуске", sick_leave: "На больничном", day_off: "Отгул" };
export function absenceOf(list: Absence[], id: number, day: string) {
  return list.find((a) => a.staffId === id && a.status === "approved" && a.start <= day && (!a.end || a.end >= day));
}
export function nextShiftText(snap: ReturnType<typeof useMaster>["snap"]) {
  const n = snap.schedule.find((d) => d.date > snap.today && !d.dayOff && d.members.includes(snap.me.id));
  if (!n) return "Ближайших смен в графике нет";
  return "Следующая смена " + (n.date === addDays(snap.today, 1) ? "завтра" : dayMonth(n.date)) + " в " + n.start;
}

type GeoErr = { kind: "geo" | "far"; distance: number; op: "shift.start" | "shift.resume" };

export function Shift() {
  const m = useMaster();
  const { snap, me, my, pause, brig, plan, emp, brigadier, act, toast } = m;
  const router = useRouter();
  const q = useSearchParams();
  const qv = q.get("v");
  const [view, setView] = useState(qv ?? "");
  const [who, setWho] = useState<number | null>(null);
  const [geoErr, setGeoErr] = useState<GeoErr | null>(null);
  const [locating, setLocating] = useState(false);
  const [done, setDone] = useState<{ cars: number; total: number; people: number; diff: number } | null>(null);
  const now = useNow(1000);
  useEffect(() => { if (qv) setView(qv); }, [qv]);
  const home = () => { setView(""); setWho(null); if (qv) router.replace("/master/shift"); };

  const withGeo = async (op: GeoErr["op"], test = false) => {
    let payload: Record<string, unknown> = { testGeo: true };
    if (!test) {
      setLocating(true);
      const pos = await getPosition();
      setLocating(false);
      const c = checkGeo(pos, snap.settings);
      if (!c.ok) { setGeoErr({ kind: c.reason === "far" ? "far" : "geo", distance: c.distance, op }); return; }
      payload = { geo: pos };
    }
    const r = await act(op, payload, ["geo", "far"]);
    if (r.ok) { setGeoErr(null); home(); toast(op === "shift.start" ? "Смена начата" : "Смена продолжена", true); }
    else if (r.err.code === "geo" || r.err.code === "far") setGeoErr({ kind: r.err.code, distance: Number(r.err.distance) || 0, op });
  };
  const testGeo = (op: GeoErr["op"]) => snap.testMode && <Btn icon="pin" sub="Тестовый режим: точка на сервисе" onClick={() => withGeo(op, true)} testId="test-geo">Тестовая геоточка</Btn>;

  if (geoErr) return (
    <Page foot={<>
      <Pri icon={geoErr.kind === "geo" ? "pin" : "refresh"} disabled={locating} onClick={() => withGeo(geoErr.op)}>{locating ? "Определяем место…" : geoErr.kind === "geo" ? "Разрешить геолокацию" : "Проверить ещё раз"}</Pri>
      {testGeo(geoErr.op)}
      {geoErr.kind === "geo" && geoErr.op === "shift.start" && !brig && <Ghost onClick={() => { setGeoErr(null); toast("Попроси бригадира открыть тебе смену"); }}>Позвать бригадира</Ghost>}
    </>}>
      <Head title={geoErr.op === "shift.start" ? "Начать смену" : "Продолжить смену"} onBack={() => setGeoErr(null)} />
      {geoErr.kind === "geo" ? <>
        <Mark icon="pin" k="warnm" />
        <Hero sm title="Для того чтобы начать смену, нужно разрешить геолокацию" sub="Проверяем место только в этот момент. Во время работы приложение тебя не отслеживает." />
      </> : <>
        <Hero title="Ты ещё не на месте" />
        <div className={s.farbox}>
          <div className={s.bigd}>{(geoErr.distance / 1000).toFixed(1).replace(".", ",")} км</div>
          <div>до сервиса: {snap.settings.address}</div>
          <div className={s.mut}>Можно ближе чем в 1 км</div>
        </div>
      </>}
    </Page>
  );

  if (done) return (
    <Page foot={<Pri onClick={() => { setDone(null); home(); }}>Готово</Pri>}>
      <Mark />
      <Hero title="День закрыт" />
      <Stat3 items={[[done.cars, plural(done.cars, "машина", "машины", "машин")], [money(done.total), "BYN"], [done.people, plural(done.people, "человек", "человека", "человек")]]} />
      <Note kind={done.diff ? "warn" : "good"}>{done.diff ? "Разница в кассе " + money(done.diff) + " BYN." : "Касса сошлась."} Если позже найдётся ошибка, её исправит владелец.</Note>
    </Page>
  );

  const worked = snap.personal.some((p) => p.employeeId === me.id);
  const open = snap.cards.filter((c) => c.status === "открыта");
  const closed = snap.cards.filter((c) => c.status === "закрыта" && c.result === "оплата");
  const myReq = snap.requests.find((r) => r.requesterId === me.id && r.status === "ожидает");
  const incoming = snap.requests.filter((r) => r.status === "ожидает" && r.requesterId !== me.id);
  const planned = plan && !plan.dayOff ? plan.members : [];
  const crewIds = [...new Set([...planned, ...snap.personal.map((p) => p.employeeId)])].filter((id) => id !== me.id);
  const crew = crewIds.map((id) => emp(id)).filter((e): e is Employee => !!e);

  const statusOf = (e: Employee) => {
    const a = absenceOf(snap.absences, e.id, snap.today);
    const ps = currentShift(snap.personal, e.id);
    const pz = activePause(ps);
    if (pz) return { t: <><Dot k="warn" />{pz.planned ? "Пауза до " + hm(Date.parse(pz.start) + pz.planned * 60_000) : "На паузе с " + hm(pz.start)}</>, cls: "paused", on: true };
    if (ps) return { t: <><Dot />Работает · с {hm(ps.start)}</>, cls: "", on: true };
    if (a) return { t: ABS[a.type] + (a.end ? " до " + dayMonth(a.end) : ""), cls: "off", on: false, abs: true };
    if (snap.personal.some((p) => p.employeeId === e.id)) return { t: <><Dot k="off" />Ушёл · {dur(dayMinutes(snap.personal, e.id, now))}</>, cls: "", on: false };
    return { t: <><Dot k="off" />Не начинал смену</>, cls: "", on: false };
  };

  /* Подэкраны */
  if (view === "pause" && my && !pause) return <PausePick onBack={home} onStart={async (choice, reason) => { const r = await act("shift.pause", { choice, reason }); if (r.ok) home(); }} />;

  if (view === "end" && my) return (
    <Page foot={<>
      <Pri onClick={async () => {
        const pos = await Promise.race([getPosition(), new Promise<null>((r) => setTimeout(() => r(null), 1500))]);
        const r = await act("shift.end", pos ? { geo: pos } : {});
        if (r.ok) setView("ended");
      }}>Закончить смену</Pri>
      <Ghost onClick={home}>Остаться</Ghost>
    </>}>
      <Head title="Закончить смену" onBack={home} />
      <Hero title={"Уходишь, " + me.firstName + "?"} />
      <Stat3 items={[[hm(my.start), "пришёл"], [hm(now), "сейчас"], [dur(dayMinutes(snap.personal, me.id, now)), "в табель"]]} />
      <Note kind="info">{open.length && !brig ? carsWord(open.length) + " закроет бригадир" + (brigadier ? " " + brigadier.name : "") + ". " : ""}{brig ? "Ответственность за день остаётся за тобой. " : ""}Если вернёшься сегодня, можно начать смену снова.</Note>
    </Page>
  );

  if (view === "ended" && !my) return (
    <Page foot={<><Pri onClick={home}>Готово</Pri><Btn onClick={() => withGeo("shift.start")}>Вернулся, начать снова</Btn>{testGeo("shift.start")}</>}>
      <Mark />
      <Hero title="Смена закончена" sub={"Записано " + durLong(dayMinutes(snap.personal, me.id, now)) + ". " + nextShiftText(snap) + "."} />
    </Page>
  );

  if (view === "ask" && !brig) {
    if (myReq) return (
      <Page foot={<>
        <Pri onClick={() => router.push("/master")}>К машинам дня</Pri>
        {snap.testMode && <Btn sub="Только в тестовом режиме" onClick={async () => { const r = await act("brigade.answer", { id: myReq.id, approve: true }); if (r.ok) { home(); toast("Теперь ты бригадир", true); } }}>Подтвердить тестово</Btn>}
      </>}>
        <Head title="Стать бригадиром" onBack={home} />
        <Mark icon="tg" />
        <Hero title="Запрос отправлен" sub={(brigadier ? brigadier.name + " получил запрос в " + hm(myReq.at) + ". " : "Запрос отправлен в " + hm(myReq.at) + ". ") + "Когда его подтвердят, у тебя появятся оплата и закрытие дня."} />
      </Page>
    );
    const away = !brigadier || !currentShift(snap.personal, brigadier.id);
    return (
      <Page foot={<><Pri onClick={() => act("brigade.request")}>Стать бригадиром</Pri><Ghost onClick={home}>Назад</Ghost></>}>
        <Head title="Бригадир дня" onBack={home} />
        <Hero sm title={!brigadier ? "Бригадир не назначен" : away ? brigadier.name + " не на смене" : "Взять роль бригадира?"} sub="Бригадир принимает оплату, закрывает машины и кассу дня." />
        <Note kind="info">Запрос можно отправить в любой момент дня. Если бригадир не ответит, роль сменит владелец.</Note>
      </Page>
    );
  }

  if (brig && view === "leave") return (
    <Page foot={<Pri onClick={() => setView("end")}>Закончить мою смену</Pri>}>
      <Head title="Уйти раньше" onBack={home} />
      <Hero sm title="Кто закроет сегодняшний день?" />
      <Col>
        <Tile cls="left" t="Закрою сам позже" sub="Моя смена закончится. Вечером закрою машины и кассу с телефона, хоть из дома." on onClick={() => setView("end")} />
        <Tile cls="left" t="Передам другому" sub="Пусть мастер нажмёт «Стать бригадиром», а я подтвержу запрос." onClick={() => { home(); toast("Попроси мастера нажать «Стать бригадиром»"); }} />
      </Col>
    </Page>
  );

  if (brig && view === "member" && who) {
    const e = emp(who);
    if (e) return <Member e={e} onBack={home} />;
  }

  if (brig && view === "add") {
    const list = snap.employees.filter((e) => e.id !== me.id && !e.disabled && !currentShift(snap.personal, e.id));
    return (
      <Page>
        <Head title="Кого добавить" sub={"Сегодня, " + dayMonth(snap.today)} onBack={home} />
        {!list.length && <Empty icon="crew" t="Все уже на смене" />}
        <Col>
          {list.map((e) => {
            const st = statusOf(e);
            return (
              <div key={e.id} className={st.abs ? undefined : s.personw}>
                <Person e={e} status={st.t} cls={st.cls} role={e.onboardingDone ? undefined : "Учится"} />
                {!st.abs && <button type="button" className={s.pillb} onClick={async () => { const r = await act("brigade.open", { employeeId: e.id }); if (r.ok) { home(); toast("Смена открыта: " + e.name, true); } }}>Открыть</button>}
              </div>
            );
          })}
        </Col>
        <Note kind="info">Смена, открытая бригадиром без геолокации сотрудника, будет отмечена в отчёте дня.</Note>
      </Page>
    );
  }

  const prev = snap.previous;
  if (prev && (view === "prev" || view === "prevcash")) {
    const left = prev.cards.some((c) => c.status === "открыта");
    if (left) return <Batch key={prev.shift.id} prevShiftId={prev.shift.id} title="Закрыть прошлый день" onBack={home} onDone={() => setView("prevcash")} />;
    return <Cash key={prev.shift.id} prev={prev} onBack={home} onDone={setDone} />;
  }
  const prevNote = prev ? (
    <div className={s.panel} data-testid="prev-day">
      <div className={s.lead}>Прошлый день не закрыт</div>
      <div className={s.mut}>{dayLabel(prev.shift.date)}. Закрой оставшиеся машины и кассу. Новый день можно начинать и без этого.</div>
      <Btn onClick={() => setView("prev")}>Закрыть прошлый день</Btn>
    </div>
  ) : snap.stale ? <Note kind="warn" icon="warn"><b>Прошлая смена не закрыта.</b> {dayLabel(snap.stale.date)}. Её должен закрыть бригадир или владелец.</Note> : null;

  if (brig && view === "close") {
    if (open.length) return <Batch title="Закрыть день" onBack={home} onDone={() => setView("cash")} />;
    return <Cash onBack={home} onDone={setDone} />;
  }
  if (brig && view === "cash") return open.length ? <Batch title="Закрыть день" onBack={home} onDone={() => setView("cash")} /> : <Cash onBack={home} onDone={setDone} />;

  /* Пауза */
  if (my && pause) {
    const ps = pauseState(pause, Math.max(now, Date.now()));
    return (
      <Page tab={2} foot={<>
        <Pri icon="play" disabled={locating} onClick={() => withGeo("shift.resume")}>{locating ? "Определяем место…" : ps.fact ? "Вернулся" : "Продолжить смену"}</Pri>
        {testGeo("shift.resume")}
        <Ghost onClick={() => setView("end")}>Закончить смену</Ghost>
      </>}>
        <Top />
        <div className={s.pausebox} data-testid="onpause">
          <Icon n="pause" s={40} />
          <div className={s.bigd}>{stopwatch(ps.fact || ps.over ? ps.elapsed : ps.left)}</div>
          <p>{ps.fact ? "Пауза по факту с " + hm(pause.start) : ps.over ? "Время паузы вышло" : "до конца паузы, в " + hm(Date.parse(pause.start) + (pause.planned ?? 0) * 60_000)}</p>
          {pause.reason && <p>{pause.reason}</p>}
        </div>
      </Page>
    );
  }

  const startBtn = (label: string) => (<>
    <Pri disabled={locating} onClick={() => withGeo("shift.start")}>{locating ? "Определяем место…" : label}</Pri>
    {testGeo("shift.start")}
  </>);
  const hours = (plan?.start ?? snap.settings.open) + "–" + (plan?.end ?? snap.settings.close);

  /* Новичок */
  if (!me.onboardingDone) return (
    <Page tab={2} foot={my ? <Btn onClick={() => setView("end")}>Закончить смену</Btn> : startBtn(worked ? "Начать смену снова" : "Начать смену")}>
      <Top />
      <div className={s.shiftp}>
        <div className={s.bigd}>{my ? dur(dayMinutes(snap.personal, me.id, now)) : hm(now)}</div>
        <div className={s.lead}>{my ? "Часы идут" : brigadier ? "Ты в бригаде: " + brigadier.name : "Смена ещё не начата"}</div>
        <div className={s.mut}>По графику {hours}</div>
      </div>
      <div className={s.panel}>
        <div className={s.h3}>Обучение мастера</div>
        <div className={s.mut}>4 шага. После них откроются машины и хранение.</div>
        <Btn onClick={() => router.push("/master/onboarding?v=hub")}>Перейти к обучению</Btn>
      </div>
      <div className={s.under}>«Стать бригадиром» станет доступно после обучения.</div>
    </Page>
  );

  /* Не на смене */
  if (!my && !(brig && worked)) {
    const isB = brig || (!snap.shift && plan?.brigadierId === me.id);
    const off = !!plan && !plan.members.includes(me.id) && plan.brigadierId !== me.id;
    return (
      <Page tab={2} foot={startBtn(worked ? "Начать смену снова" : isB ? "Начать смену бригадиром" : off ? "Начать смену с ними" : "Начать смену")}>
        <Top />
        {prevNote}
        {isB ? (
          <div className={s.role}>
            <span className={s.rolek}>Сегодня ты бригадир</span>
            <b>{me.firstName}, за тобой машины и касса</b>
            <div className={s.rolef}>
              {snap.shift && <span><strong>{open.length}</strong>открытых машин</span>}
              <span><strong>{plan?.start ?? snap.settings.open}</strong>начало смены</span>
            </div>
          </div>
        ) : off ? (
          <Hero sm title={me.firstName + ", сегодня у тебя выходной"} sub="Если вышел помочь, начнёшь смену с бригадой дня." />
        ) : (
          <div className={s.shiftp}>
            <div className={s.lead}>Привет, {me.firstName}</div>
            <div className={s.bigd}>{hm(now)}</div>
            <div className={s.mut}>{worked ? "Сегодня уже отработано " + durLong(dayMinutes(snap.personal, me.id, now)) : "По графику сегодня " + hours}</div>
          </div>
        )}
        <Lbl>Бригада на сегодня</Lbl>
        <Col>
          {!isB && brigadier && <Person e={brigadier} role="Бригадир" status={statusOf(brigadier).t} />}
          {crew.filter((e) => isB || e.id !== brigadier?.id).slice(0, isB ? 8 : 3).map((e) => { const st = statusOf(e); return <Person key={e.id} e={e} status={st.t} cls={st.cls} role={e.onboardingDone ? undefined : "Учится"} />; })}
        </Col>
      </Page>
    );
  }

  /* Бригадир */
  if (brig) {
    const onCount = crew.filter((e) => statusOf(e).on).length;
    const pz = snap.personal.filter((p) => p.employeeId === me.id).reduce((a, p) => a + pauseMinutes(p.pauses, now), 0);
    return (
      <Page tab={2} foot={<Pri onClick={() => setView("close")}>Закрыть день</Pri>}>
        <Top title="Смена" status={my ? "Бригадир" : "Бригадир · личная смена закончена"} />
        {prev && prevNote}
        {incoming.map((r) => {
          const e = emp(r.requesterId);
          return (
            <div key={r.id} className={s.panel}>
              <div className={s.lead}>{e?.name ?? "Мастер"} хочет стать бригадиром</div>
              <div className={s.mut}>После передачи он принимает оплату, закрывает машины и кассу дня.</div>
              <G2>
                <Btn onClick={() => act("brigade.answer", { id: r.id, approve: true })}>Передать роль</Btn>
                <Btn kind="redo" onClick={() => act("brigade.answer", { id: r.id, approve: false })}>Отказать</Btn>
              </G2>
            </div>
          );
        })}
        <Stat3 items={[[dur(dayMinutes(snap.personal, me.id, now)), "отработано"], [closed.length, "машин закрыто"], [dur(pz), "пауза"]]} />
        <Lbl right={onCount + " из " + crew.length}>Бригада</Lbl>
        <Col>
          {crew.map((e) => {
            const st = statusOf(e);
            const role = e.onboardingDone ? undefined : "Учится";
            if (!st.on && !st.abs && !snap.personal.some((p) => p.employeeId === e.id)) return (
              <div key={e.id} className={s.personw}>
                <Person e={e} status={st.t} role={role} />
                <button type="button" className={s.pillb} onClick={async () => { const r = await act("brigade.open", { employeeId: e.id }); if (r.ok) toast("Смена открыта: " + e.name, true); }}>Открыть</button>
              </div>
            );
            return <Person key={e.id} e={e} status={st.t} cls={st.cls} role={role} onClick={st.abs ? undefined : () => { setWho(e.id); setView("member"); }} right={st.abs ? undefined : <Icon n="next" s={22} className={s.chev} />} />;
          })}
          <Row icon="plus" t="Добавить человека в бригаду" onClick={() => setView("add")} />
        </Col>
        <G2>
          <Btn icon="cal" onClick={() => router.push("/master/profile?v=schedule")}>Мой график</Btn>
          <Btn icon="help" onClick={() => router.push("/master/profile?v=help")}>Помощь</Btn>
        </G2>
        {my ? <Ghost onClick={() => setView("leave")}>Уйти раньше</Ghost> : <Ghost onClick={() => withGeo("shift.start")}>Вернуться на смену</Ghost>}
      </Page>
    );
  }

  /* Мастер */
  return (
    <Page tab={2} foot={<Btn onClick={() => setView("end")}>Закончить смену</Btn>}>
      <Top title="Смена" />
      {prev && prevNote}
      <Stat3 items={[[dur(dayMinutes(snap.personal, me.id, now)), "сегодня"], [snap.myMonth.shifts, plural(snap.myMonth.shifts, "смена", "смены", "смен") + " в " + monthIn(snap.today)], [snap.myMonth.hours, plural(snap.myMonth.hours, "час", "часа", "часов") + " в " + monthIn(snap.today)]]} />
      <div className={s.brig} data-testid="brig">
        <div className={s.brigh}>
          {brigadier ? <Avatar id={brigadier.id} name={brigadier.name} url={brigadier.avatar} size={58} /> : <span className={s.sq}><Icon n="user" s={28} /></span>}
          <span className={s.rt}><b>{brigadier?.name ?? "Бригадир не назначен"}</b><small>{myReq ? "Запрос отправлен в " + hm(myReq.at) : brigadier && !currentShift(snap.personal, brigadier.id) ? "Бригадир дня · не на смене" : "Бригадир дня"}</small></span>
        </div>
        <Btn onClick={() => setView("ask")} testId="become-brig">{myReq ? "Посмотреть запрос" : "Стать бригадиром"}</Btn>
      </div>
      <Col>
        <Row icon="cal" t="Мой график" sub={nextShiftText(snap)} onClick={() => router.push("/master/profile?v=schedule")} />
        <Row icon="help" t="Помощь" sub="Инструкции, вопросы, поддержка" onClick={() => router.push("/master/profile?v=help")} />
        <Row icon="play" t="Видео обучения" sub="Посмотреть ещё раз" onClick={() => router.push("/master/onboarding?v=rewatch")} />
      </Col>
    </Page>
  );
}

const PRESETS: [number, string][] = [[15, "15 мин"], [30, "30 мин"], [45, "45 мин"], [60, "1 час"]];

function PausePick({ onBack, onStart }: { onBack: () => void; onStart: (c: PauseChoice, reason: string) => void }) {
  const now = useNow(15000);
  const [c, setC] = useState<PauseChoice>({ kind: "preset", minutes: 30 });
  const [custom, setCustom] = useState(20);
  const [raw, setRaw] = useState<string | null>(null);
  const [reason, setReason] = useState("Обед");
  const choice: PauseChoice = c.kind === "custom" ? { kind: "custom", minutes: custom } : c;
  return (
    <Page foot={<Pri onClick={() => onStart(choice, reason)}>{choice.kind === "fact" ? "Начать паузу по факту" : "Пауза до " + hm(now + choice.minutes * 60_000)}</Pri>}>
      <Head title="Пауза" onBack={onBack} />
      <G2>{PRESETS.map(([v, l]) => <Tile key={v} t={l} cls="num" on={c.kind === "preset" && c.minutes === v} onClick={() => setC({ kind: "preset", minutes: v })} />)}</G2>
      <Col sm>
        <Tile cls="pwide" icon="pause" t="По факту (без таймера)" sub="Счётчик идёт, пока не нажмёшь «Вернулся»" on={c.kind === "fact"} onClick={() => setC({ kind: "fact" })} />
        <Tile cls="pwide" icon="plus" t="Своё время" sub="Ввести минуты вручную" on={c.kind === "custom"} onClick={() => setC({ kind: "custom", minutes: custom })} />
      </Col>
      {c.kind === "custom" && <>
        <Stepper value={custom} unit="мин" onMinus={() => { setRaw(null); setCustom((v) => Math.max(CUSTOM_MIN, v - 5)); }} onPlus={() => { setRaw(null); setCustom((v) => Math.min(CUSTOM_MAX, v + 5)); }} />
        <Field label="Или впиши минуты (5–240)" mode="numeric" max={3} value={raw ?? String(custom)} onChange={(v) => { const d = v.replace(/\D/g, ""); setRaw(d); const n = Number(d); if (n >= CUSTOM_MIN && n <= CUSTOM_MAX) setCustom(n); }} />
      </>}
      <Lbl>Зачем</Lbl>
      <G2>{["Обед", "Перерыв"].map((r) => <Tile key={r} t={r} on={reason === r} onClick={() => setReason(r)} />)}</G2>
      <Note kind="info" icon="pause">Пауза в рабочие часы не идёт. Продолжить смену можно рядом с сервисом.</Note>
    </Page>
  );
}

function Member({ e, onBack }: { e: Employee; onBack: () => void }) {
  const { snap, act, toast } = useMaster();
  const now = Date.now();
  const ps = currentShift(snap.personal, e.id);
  const all = snap.personal.filter((p) => p.employeeId === e.id);
  const [h, setH] = useState(Math.round(dayMinutes(snap.personal, e.id, now) / 30) / 2);
  const [note, setNote] = useState("");
  const pauses = all.flatMap((p) => p.pauses);
  return (
    <Page foot={<>
      <Pri onClick={async () => { const r = await act("brigade.hours", { employeeId: e.id, hours: h, note }); if (r.ok) { toast("Часы сохранены", true); onBack(); } }}>Сохранить часы</Pri>
      {ps ? <Btn kind="redo" onClick={async () => { const r = await act("brigade.close", { employeeId: e.id }); if (r.ok) { toast("Смена закончена", true); onBack(); } }}>Закончить его смену</Btn>
        : <Btn onClick={async () => { const r = await act("brigade.open", { employeeId: e.id }); if (r.ok) { toast("Смена открыта", true); onBack(); } }}>Открыть смену снова</Btn>}
    </>}>
      <Head title={e.name} sub={ps ? "На смене с " + hm(ps.start) : "Смена закончена"} onBack={onBack} />
      <Person e={e} status={(ps ? "Работает " : "Отработал ") + durLong(dayMinutes(snap.personal, e.id, now))} />
      {pauses.map((p) => <Row key={p.id} icon="pause" t="Пауза" sub={hm(p.start) + "–" + (p.end ? hm(p.end) : "сейчас") + (p.reason ? " · " + p.reason : "")} />)}
      <Lbl>Часы за день</Lbl>
      <Stepper value={String(h).replace(".", ",")} unit="ч" onMinus={() => setH((v) => Math.max(0, v - 0.5))} onPlus={() => setH((v) => Math.min(24, v + 0.5))} />
      <Field label="Заметка" value={note} onChange={setNote} ph="Почему меняешь часы" max={200} />
      {ps && ps.noGeo && <Note kind="info">Смену открыл бригадир без геолокации. {durLong(workedMinutes(ps, now))}</Note>}
    </Page>
  );
}

function Cash({ onBack, onDone, prev }: { onBack: () => void; onDone: (d: { cars: number; total: number; people: number; diff: number }) => void; prev?: PreviousDay }) {
  const { snap, act } = useMaster();
  const router = useRouter();
  const sum = prev ? cashSummary(prev.cards, prev.storage, prev.shift.id) : cashSummary(snap.cards, snap.storage, snap.shift?.id ?? null);
  const [cash, setCash] = useState("");
  const [card, setCard] = useState("");
  const [comment, setComment] = useState("");
  const vc = parseCash(cash), vk = parseCash(card);
  const ready = cashReady(cash, card);
  const dc = vc == null ? 0 : r2(vc - sum.cash), dk = vk == null ? 0 : r2(vk - sum.card);
  const diff = r2(dc + dk);
  const bad = ready && (dc !== 0 || dk !== 0);
  const field = (label: string, v: string, set: (x: string) => void, val: number | null, d: number, exp: number) => (
    <label className={s.cashf}>
      <div className={s.fl}>{label} · по карточкам {money(exp)}</div>
      <div className={s.cv}>
        <input inputMode="decimal" value={v} placeholder="Сумма" onChange={(e) => set(e.target.value.replace(/[^\d.,]/g, ""))} aria-label={label} />
        {val == null ? null : d ? <span className={s.badc}>{d > 0 ? "+" : "−"}{money(Math.abs(d))}</span> : <span className={s.okc}><Icon n="check" s={20} />сошлось</span>}
      </div>
    </label>
  );
  return (
    <Page foot={<Pri disabled={!ready} onClick={async () => {
      if (vc == null || vk == null) return;
      const people = prev ? prev.people : new Set(snap.personal.map((p) => p.employeeId)).size;
      const r = prev
        ? await act("close_previous_day", { shiftId: prev.shift.id, cash: vc, card: vk, comment })
        : await act("day.close", { cash: vc, card: vk, comment });
      if (r.ok) onDone({ cars: sum.cars, total: sum.total, people, diff: diff || dc || dk });
    }}>{!ready ? "Введи обе суммы" : bad ? "Закрыть день с разницей" : "Закрыть день"}</Pri>}>
      <Head title={prev ? "Касса прошлого дня" : "Касса дня"} sub={prev ? dayLabel(prev.shift.date) + " · все машины закрыты" : "Все машины закрыты"} onBack={onBack} />
      <div>
        <div className={s.sumrow}><span>Машины · {sum.cars}</span><b>{money(sum.carsTotal)}</b></div>
        <div className={s.sumrow}><span>Хранение · {sum.storage}</span><b>{money(sum.storageTotal)}</b></div>
        <div className={cx(s.sumrow)}><span>По карточкам</span><b>{money(sum.total)} BYN</b></div>
      </div>
      {field("Наличные", cash, setCash, vc, dc, sum.cash)}
      {field("Безнал", card, setCard, vk, dk, sum.card)}
      {!ready && <Note kind="info">Пересчитай деньги и впиши, сколько получилось. Если ничего нет, поставь 0.</Note>}
      {bad ? <>
        <Note kind="bad" icon="warn">{diff < 0 ? "В кассе на " + money(-diff) + " BYN меньше." : diff > 0 ? "В кассе на " + money(diff) + " BYN больше." : "Наличные и безнал не сходятся."} Владелец увидит разницу в кассе.</Note>
        <Field label="Что случилось (не обязательно)" value={comment} onChange={setComment} max={500} />
      </> : !prev && <Row icon="plus" t="Все машины внесены?" sub="Забыл одну, добавь сейчас" onClick={() => router.push("/master/cards/new")} />}
    </Page>
  );
}
