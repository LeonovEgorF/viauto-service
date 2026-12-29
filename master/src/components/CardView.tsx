"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { makePayment } from "@/lib/payment";
import { canEditCard } from "@/lib/permissions";
import { national, showPhone, telHref } from "@/lib/phone";
import { basePrice, cardTotal, money, slotsNeeded, storagePrice } from "@/lib/pricing";
import { dayOf, ddmm, hm, plural } from "@/lib/time";
import type { Card, CarType, Promo } from "@/lib/types";
import { Page } from "./chrome";
import { Icon } from "./icons";
import { CarBadge, carName, CarRow, ExtrasPicker, extrasLine, NeedShift, PayChoice, payLabel, PhoneField, SlotPicker, usePay } from "./shared";
import { api, useMaster, type ApiError } from "./store";
import { Btn, CarGrid, Check, Col, Empty, Field, G2, Ghost, Head, Hero, Lbl, Mark, Note, Pri, Rad, RadGrid, Row, s, Tile, Total } from "./ui";

export function CardView({ id }: { id: number }) {
  const { snap, my, brig } = useMaster();
  const router = useRouter();
  if (!my && !brig) return <NeedShift tab={0} />;
  const c = snap.cards.find((x) => x.id === id);
  if (!c) return <Page foot={<Pri onClick={() => router.replace("/master")}>К машинам дня</Pri>}><Head title="Карточка" /><Empty t="Карточка не найдена" sub="Возможно, её перенесли на другой день." /></Page>;
  return <Inner c={c} />;
}

const EDITS = ["car", "extras", "storage", "post", "promo", "pay", "more", "noshow", "cancel", "move", "multi"];
const REASONS = ["Передумал", "Сломалась машина", "Записали дважды", "Не можем принять"];

function Inner({ c: live }: { c: Card }) {
  const { snap, brig, may, act, reload, toast } = useMaster();
  const router = useRouter();
  const q = useSearchParams();
  const qv = q.get("v");
  const [view, setViewRaw] = useState(qv ?? "");
  const stOf = (x: Card) => snap.storage.find((y) => y.id === x.storageId && y.status === "запись на сдачу");
  // Версия фиксируется при открытии правки, автообновление её не подменяет.
  const [frozen, setFrozen] = useState<{ c: Card; stAmount: number } | null>(() => (qv && EDITS.includes(qv) ? { c: live, stAmount: stOf(live)?.amount ?? 0 } : null));
  const c = frozen?.c ?? live;
  const setView = (v: string) => {
    if (!EDITS.includes(v)) setFrozen(null);
    else setFrozen((f) => f ?? { c: live, stAmount: stOf(live)?.amount ?? 0 });
    setViewRaw(v);
  };
  const [conflict, setConflict] = useState<ApiError | null>(null);
  const list = () => router.push("/master");
  const home = () => { setView(""); if (qv) router.replace("/master/cards/" + c.id); };
  const run = async (type: string, p: Record<string, unknown> = {}, msg?: string) => {
    const r = await act(type, { id: c.id, version: c.version, ...p }, ["conflict"]);
    if (!r.ok) { if (r.err.code === "conflict") setConflict(r.err); return false; }
    if (msg) toast(msg, true);
    return true;
  };
  const save = async (type: string, p: Record<string, unknown>, msg?: string) => { if (await run(type, p, msg)) home(); };
  const title = carName(c) + " · " + hm(c.at);
  const callBtn = c.clientPhone ? <Btn icon="phone" href={telHref(c.clientPhone)} sub={showPhone(c.clientPhone)}>Позвонить клиенту</Btn> : null;
  const st = snap.storage.find((x) => x.id === c.storageId && x.status === "запись на сдачу");

  if (conflict) return (
    <Page foot={<Pri icon="refresh" onClick={async () => { await reload(); setConflict(null); home(); }}>Обновить карточку</Pri>}>
      <Mark icon="refresh" k="warnm" />
      <Hero title="Карточку уже изменили" sub={(conflict.who ? conflict.who + ": " + (conflict.text || "изменил карточку") + ". " : "") + "Твоя правка не сохранилась."} />
    </Page>
  );

  if (!canEditCard(c, dayOf(c.at), snap.today)) return (
    <Page foot={may("cards.reopen") ? <Pri onClick={() => save("card.reopen", {}, "Карточка снова открыта")}>Открыть снова и исправить</Pri> : <Btn onClick={list}>К списку</Btn>}>
      <Head title={carName(c)} sub={c.closedAt ? "Закрыта в " + hm(c.closedAt) : undefined} onBack={list} />
      <div className={s.panel}>
        {c.result === "оплата" ? <Total label={payLabel(c.pay)} value={c.total} /> : <div className={s.h3}>{c.result === "отмена" ? "Отменена" : "Не приехал"}</div>}
        {c.cancelReason && <div>{c.cancelReason}</div>}
        <div className={s.mut}>{c.carType} · R{c.radius}{c.closedBy ? " · закрыл " + c.closedBy : ""}</div>
      </div>
      {c.history.length > 0 && <>
        <Lbl>Что менялось</Lbl>
        <div className={s.hist}>{c.history.map((h, i) => <div key={i}><b>{dayOf(h.at) === snap.today ? hm(h.at) : ddmm(dayOf(h.at))} · {h.who}</b>{h.text}</div>)}</div>
      </>}
    </Page>
  );

  if (!c.confirmed && view !== "cancel") return (
    <Page foot={<><Pri onClick={() => save("card.confirm", {}, "Запись подтверждена")}>Запись подтверждена</Pri><Ghost onClick={() => setView("cancel")}>Не приедет, отменить</Ghost></>}>
      <Head title={"Запись на " + hm(c.at)} onBack={list} />
      <div className={s.ghostc}>
        <b>{carName(c)}</b>
        <span><Rad r={c.radius} />{c.carType} · {money(c.total)} BYN</span>
        <p>{c.clientName || "Клиент"}</p>
        <div className={s.wm}>Ожидается <span>подтверждение</span></div>
      </div>
      {callBtn}
    </Page>
  );

  if (view === "car") return <EditCar c={c} onBack={home} onSave={(p) => save("card.car", p, "Машина изменена")} />;
  if (view === "extras") return <ExtrasPicker base={c.base} value={c.extras} percent={c.promo?.percent} onBack={home} onDone={(extras) => save("card.extras", { extras }, "Доп. услуги сохранены")} onStorage={c.storageId ? undefined : () => setView("storage")} storage={{ linked: !!c.storageId, amount: c.storageId ? snap.storage.find((x) => x.id === c.storageId)?.amount : storagePrice("R" + c.radius, snap.extras) }} />;
  if (view === "storage") return <LinkStorage c={c} onBack={home} onSave={(p) => save("storage.link", p, "Хранение добавлено")} />;
  if (view === "post") return (
    <Page>
      <Head title="Пост" sub={carName(c)} onBack={home} />
      <div className={s.posts}>
        {snap.posts.map((p) => <button type="button" key={p.number} className={p.number === c.post ? s.on : undefined} onClick={() => (p.number === c.post ? home() : save("card.post", { post: p.number }, "Пост " + p.number))}><small>Пост</small><b>{p.number}</b></button>)}
      </div>
      <Note kind="info">Если на посту сломался станок, переставь машину на другой.</Note>
    </Page>
  );
  if (view === "promo" && !c.promo) return <PromoView c={c} onBack={home} onSave={(code) => save("card.promo", { code }, "Скидка применена")} />;
  if (view === "pay" && brig) return <PayView c={c} stAmount={frozen?.stAmount ?? st?.amount ?? 0} onBack={home} onPay={async (p) => { if (await run("card.pay", p, "Машина закрыта")) router.replace("/master"); }} />;
  if (view === "more") return (
    <Page>
      <Head title="Что сделать" sub={title} onBack={home} />
      <Col>
        <Row icon="cal" t="Перенести" sub="Клиент просит другое время" onClick={() => setView("move")} />
        {may("cards.noshow") && <Row icon="warn" t="Не приехал" sub="Засчитывается неявка" onClick={() => setView("noshow")} />}
        <Row icon="x" cls="danger" t="Отменить карточку" sub="Нужна причина" onClick={() => setView("cancel")} />
      </Col>
      {brig && <Btn onClick={() => router.push("/master?v=batch")}>Оплата пачкой</Btn>}
    </Page>
  );
  if (view === "noshow" && brig) return (
    <Page foot={<><Btn kind="red" onClick={async () => { if (await run("card.noshow", {}, "Отмечено: не приехал")) router.replace("/master"); }}>Да, не приехал</Btn><Ghost onClick={home}>Подождать ещё</Ghost></>}>
      <Head title="Не приехал" onBack={home} />
      <Hero title={(c.clientName || "Клиент") + " не приехал?"} sub={c.clientId ? "У клиента будет " + (c.noShows + 1) + " " + plural(c.noShows + 1, "неявка", "неявки", "неявок") + ". После второй он не сможет записаться на сайте." : "Карточка закроется без оплаты."} />
      {callBtn}
    </Page>
  );
  if (view === "cancel") return <CancelView c={c} onBack={home} onSave={async (p) => { if (await run("card.cancel", p, "Карточка отменена")) router.replace("/master"); }} />;
  if (view === "move" || view === "multi") return <MoveView c={c} multi={view === "multi"} onBack={home} onCancel={() => setView("cancel")}
    onSave={async (day, time) => { const ok = await run("card.move", { day, time }, "Перенесли на " + ddmm(day) + ", " + time); if (ok) { if (day !== snap.today) router.replace("/master"); else home(); } return ok; }} />;

  return (
    <Page foot={<>
      <Total label={st ? "Вместе" : "Итого"} value={st ? c.total + st.amount : c.total} old={st ? undefined : c.base} />
      {brig ? <Pri onClick={() => setView("pay")}>Принять оплату</Pri> : <><Pri onClick={list}>Готово, к списку</Pri><div className={s.under}>Оплату примет бригадир</div></>}
    </>}>
      <Head title="Карточка" onBack={list} />
      <div className={s.chd}>
        <div className={s.ctime}><b>{hm(c.at)}</b><small>{c.source === "сайт" ? "Запись с сайта" : c.source === "звонок" ? "Звонок" : "Очередь"}</small></div>
        <div className={s.cwho}><b>{c.clientName || (c.clientPhone ? "Клиент" : "Без клиента")}</b><small>{c.clientPhone ? showPhone(c.clientPhone) : "Без телефона"}</small></div>
        {c.clientPhone ? <a className={s.calli} href={telHref(c.clientPhone)} aria-label="Позвонить"><Icon n="phone" s={28} /></a> : <span />}
      </div>
      <Row left={<CarBadge c={c} />} t={carName(c)} sub={c.carType + " · R" + c.radius + " · " + money(c.base) + " BYN"} onClick={() => setView("car")} />
      <Row icon="plus" t="Доп. услуги" sub={extrasLine(snap.extras, c.extras)} onClick={() => setView("extras")} />
      {st && <div className={s.stlink}>
        <div className={s.lk}>Хранение с собой</div>
        <div className={s.stc}><span className={s.size}>{st.size}</span><span className={s.rt}><b>{st.name}</b><small>{st.brand || "Шины"}</small><span className={s.sts}>{money(st.amount)} BYN</span></span></div>
        <div className={s.sumrow}><span>Шиномонтаж</span><b>{money(c.total)}</b></div>
        <div className={s.sumrow}><span>Хранение</span><b>{money(st.amount)}</b></div>
      </div>}
      <G2>
        <Tile cls="left" t={"Пост " + c.post} sub="Сменить" onClick={() => setView("post")} />
        <Tile cls="left" t="Промокод" sub={c.promo ? c.promo.code + " · " + c.promo.percent + "%" : "Добавить"} onClick={() => (c.promo ? toast("Промокод уже применён и не заменяется") : setView("promo"))} />
      </G2>
      <Ghost onClick={() => setView("more")}>{brig ? "Перенести, отменить, не приехал" : "Перенести или отменить"}</Ghost>
    </Page>
  );
}

function EditCar({ c, onBack, onSave }: { c: Card; onBack: () => void; onSave: (p: Record<string, unknown>) => void }) {
  const { snap } = useMaster();
  const [t, setT] = useState<CarType>(c.carType);
  const [r, setR] = useState(c.radius);
  const [brand, setBrand] = useState(c.brand);
  const [carId, setCarId] = useState(c.carId);
  const base = t === c.carType && r === c.radius ? c.base : basePrice(snap.prices, t, r, c.createdAt);
  return (
    <Page foot={<Pri onClick={() => onSave({ carType: t, radius: r, brand, carId })}>Сохранить · {money(cardTotal(base, c.extras, c.promo?.percent))} BYN</Pri>}>
      <Head title="Машина" sub="Приехала другая машина" onBack={onBack} />
      {c.garage.length > 0 && <>
        <Lbl>Гараж клиента</Lbl>
        <Col sm>{c.garage.map((g) => <Tile key={g.id} cls="left" t={g.brand || g.carType} sub={g.carType + " R" + g.radius} on={carId === g.id} onClick={() => { setCarId(g.id); setT(g.carType); setR(g.radius); setBrand(g.brand); }} />)}</Col>
      </>}
      <CarGrid value={t} onChange={(v) => { setT(v); setCarId(null); }} price={(x) => basePrice(snap.prices, x, r, c.createdAt)} />
      <RadGrid value={r} onChange={(v) => { setR(v); setCarId(null); }} />
      <Field label="Марка и модель" value={brand} onChange={setBrand} />
    </Page>
  );
}

function PromoView({ c, onBack, onSave }: { c: Card; onBack: () => void; onSave: (code: string) => void }) {
  const [code, setCode] = useState("");
  const [promo, setPromo] = useState<Promo | null>(null);
  const [err, setErr] = useState("");
  const check = async () => {
    const r = await api<{ promo: Promo }>("/api/master?view=promo&code=" + encodeURIComponent(code)).catch(() => null);
    if (r?.ok) { setPromo(r.data.promo); setErr(""); } else { setPromo(null); setErr(r?.data.error || "Нет связи"); }
  };
  return (
    <Page foot={promo ? <><Total label="Новый итог" value={cardTotal(c.base, c.extras, promo.percent)} old={c.total} /><Pri onClick={() => onSave(promo.code)}>Применить скидку</Pri></>
      : <Pri disabled={!code.trim()} onClick={check}>Проверить промокод</Pri>}>
      <Head title="Промокод" onBack={onBack} />
      <Field label="Код со слов клиента" value={code} onChange={(v) => { setCode(v.toUpperCase()); setPromo(null); setErr(""); }} />
      {err && <Note kind="bad">{err}</Note>}
      {promo && <Note kind="good"><b>Скидка {promo.percent}%</b> на всю карточку. После применения код нельзя будет заменить.</Note>}
    </Page>
  );
}

function PayView({ c, stAmount, onBack, onPay }: { c: Card; stAmount: number; onBack: () => void; onPay: (p: Record<string, unknown>) => void }) {
  const p = usePay(c.total);
  const [stM, setStM] = useState<"cash" | "card">("cash");
  const total = c.total + stAmount;
  const label = !p.method ? "Выбери способ оплаты" : p.method === "mixed" ? "Закрыть машину" : "Закрыть · " + (p.method === "cash" ? "наличные " : "карта ") + money(total) + " BYN";
  return (
    <Page foot={<Pri disabled={!!p.err} onClick={() => onPay({ pay: p.pay, ...(stAmount && p.method === "mixed" ? { storagePay: makePayment(stM, stAmount) } : {}) })}>{label}</Pri>}>
      <Head title="Оплата" onBack={onBack} />
      <div className={s.payh}><small>{carName(c)} · {hm(c.at)}{stAmount ? " · вместе с хранением" : ""}</small><b>{money(total)}<span>BYN</span></b></div>
      <PayChoice p={p} />
      {stAmount > 0 && p.method === "mixed" && <>
        <Lbl>Хранение {money(stAmount)} BYN</Lbl>
        <G2><Tile t="Наличные" on={stM === "cash"} onClick={() => setStM("cash")} /><Tile t="Карта" on={stM === "card"} onClick={() => setStM("card")} /></G2>
      </>}
    </Page>
  );
}

function CancelView({ c, onBack, onSave }: { c: Card; onBack: () => void; onSave: (p: Record<string, unknown>) => void }) {
  const [called, setCalled] = useState(false);
  const [reason, setReason] = useState("");
  const [more, setMore] = useState("");
  const text = [reason, more.trim()].filter(Boolean).join(". ");
  return (
    <Page foot={<Btn kind="red" disabled={!text} onClick={() => onSave({ reason: text, called })}>Отменить карточку</Btn>}>
      <Head title="Отменить карточку" sub={carName(c) + " · " + hm(c.at)} onBack={onBack} />
      <Check t="Клиент сам позвонил" on={called} onClick={() => setCalled((v) => !v)} />
      <Lbl>Причина</Lbl>
      <G2>{REASONS.map((r) => <Tile key={r} t={r} on={reason === r} onClick={() => setReason(reason === r ? "" : r)} />)}</G2>
      <Field label="Дописать" value={more} onChange={setMore} ph="Своими словами" max={250} />
    </Page>
  );
}

function MoveView({ c, multi, onBack, onCancel, onSave }: { c: Card; multi: boolean; onBack: () => void; onCancel: () => void; onSave: (d: string, t: string) => Promise<boolean> }) {
  const { snap } = useMaster();
  const [day, setDay] = useState(snap.today);
  const [time, setTime] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [tick, setTick] = useState(0);
  const first = multi ? snap.cards.find((x) => x.id !== c.id && x.status === "открыта" && x.at === c.at && x.post === c.post) : undefined;
  return (
    <Page foot={<>
      <Pri disabled={!time || (multi && !agreed)} onClick={async () => { if (time && !(await onSave(day, time))) { setTime(null); setTick((t) => t + 1); } }}>{time ? "Перенести на " + ddmm(day) + ", " + time : "Выбери время"}</Pri>
      {multi && <Ghost onClick={onCancel}>Клиент отказался, отменить</Ghost>}
    </>}>
      <Head title={multi ? hm(c.at) + " · две машины" : "Перенести"} sub={multi ? undefined : carName(c) + " · сейчас " + hm(c.at)} onBack={onBack} />
      {multi && <>
        {first && <CarRow c={first} />}
        <CarRow c={c} dim />
        {c.clientPhone && <Btn icon="phone" href={telHref(c.clientPhone)}>Позвонить клиенту</Btn>}
        <Check t="Согласовал с клиентом по телефону" on={agreed} onClick={() => setAgreed((v) => !v)} />
        <Lbl>Новое время</Lbl>
      </>}
      <SlotPicker day={day} time={time} onDay={setDay} onTime={setTime} need={slotsNeeded(c.extras, snap.extras)} ignore={c.id} tick={tick} />
    </Page>
  );
}

function LinkStorage({ c, onBack, onSave }: { c: Card; onBack: () => void; onSave: (p: Record<string, unknown>) => void }) {
  const { snap } = useMaster();
  const [name, setName] = useState(c.clientName);
  const [phone, setPhone] = useState(national(c.clientPhone));
  const [brand, setBrand] = useState("");
  const size = "R" + c.radius;
  return (
    <Page foot={<><Total label="Хранение" value={storagePrice(size, snap.extras)} /><Pri disabled={!name.trim() || phone.length !== 9} onClick={() => onSave({ name, phone, brand, size })}>Добавить хранение</Pri></>}>
      <Head title="Хранение шин" sub={"Отдельная карточка · " + size} onBack={onBack} />
      <Field label="Имя" value={name} onChange={setName} />
      <PhoneField value={phone} onChange={setPhone} />
      <Field label="Марка шин" value={brand} onChange={setBrand} />
      <Note kind="info">Оплата хранения пройдёт вместе с оплатой машины.</Note>
    </Page>
  );
}
