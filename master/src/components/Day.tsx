"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { cashSummary } from "@/lib/payment";
import { money } from "@/lib/pricing";
import { addDays, dayLabel, hm } from "@/lib/time";
import type { Card, RedSlot } from "@/lib/types";
import { Batch } from "./Batch";
import { Page, Top } from "./chrome";
import { Icon } from "./icons";
import { carName, CarRow, NeedShift, payLabel } from "./shared";
import { api, useMaster } from "./store";
import { Btn, Col, cx, Empty, Head, Lbl, Note, Pri, Rad, Row, s, Seg, Stat3 } from "./ui";

export function Day() {
  const { snap, my, brig, fresh, clearFresh, act, toast } = useMaster();
  const router = useRouter();
  const q = useSearchParams();
  const [tab, setTab] = useState<"open" | "closed">("open");
  const [view, setView] = useState(q.get("v") ?? "");
  const [red, setRed] = useState<RedSlot | null>(null);
  const [day, setDay] = useState(addDays(snap.today, 1));
  const [other, setOther] = useState<Card[] | null>(null);

  useEffect(() => {
    if (view !== "other") return;
    let live = true;
    setOther(null);
    api<{ cards: Card[] }>("/api/master?view=day&day=" + day).then((r) => live && setOther(r.ok ? r.data.cards : [])).catch(() => live && setOther([]));
    return () => { live = false; };
  }, [view, day]);

  if (!my && !brig) return <NeedShift tab={0} />;
  const open = snap.cards.filter((c) => c.status === "открыта");
  const closed = snap.cards.filter((c) => c.status === "закрыта").reverse();
  const back = () => { setView(""); setRed(null); if (q.get("v")) router.replace("/master"); };

  if (view === "batch" && brig) return <Batch title="Оплата пачкой" onBack={back} onDone={back} />;

  if (view === "other") return (
    <Page>
      <Head title="Другой день" onBack={back} />
      <div className={s.dayn}>
        <button type="button" className={s.hb} aria-label="Предыдущий день" onClick={() => setDay(addDays(day, -1))}><Icon n="back" s={28} /></button>
        <b>{dayLabel(day)}</b>
        <button type="button" className={s.hb} aria-label="Следующий день" onClick={() => setDay(addDays(day, 1))}><Icon n="next" s={28} /></button>
      </div>
      <Note kind="info" icon="lock">Только просмотр.</Note>
      {other == null ? <div className={s.wait}><i />Загружаем</div> : !other.length ? <Empty t="Записей нет" /> : <Col>{other.map((c) => <CarRow key={c.id} c={c} />)}</Col>}
    </Page>
  );

  if (red && brig) {
    const later = open.filter((c) => c.at > red.at);
    return (
      <Page>
        <Head title={"Слот " + hm(red.at)} onBack={back} />
        <div className={s.redbox}>
          <div className={s.bigd}>{hm(red.at)}</div>
          <b>Свободно</b>
          <p>{red.who} {red.reason}. До {hm(red.until)} место можно занять.</p>
        </div>
        <Lbl>Кого поставить</Lbl>
        <Col>
          <Row icon="plus" t="Машина из очереди" sub="Создать новую карточку" onClick={() => router.push("/master/cards/new?slot=" + encodeURIComponent(red.at))} />
          {later.map((c) => <Row key={c.id} left={<span className={s.rmini}><Rad r={c.radius} /></span>} t={carName(c)} sub={"Запись на " + hm(c.at) + ", приехал раньше"}
            onClick={async () => { const r = await act("card.red", { id: c.id, version: c.version, slotAt: red.at }); if (r.ok) { toast("Поставили на " + hm(red.at), true); back(); } }} />)}
        </Col>
      </Page>
    );
  }

  const dup = new Set<number>();
  const seen = new Set<string>();
  for (const c of open) {
    if (c.source === "живая очередь") continue;
    const k = c.at + "/" + c.post;
    if (seen.has(k)) dup.add(c.id); else seen.add(k);
  }
  const items: ({ k: "c"; c: Card; at: string } | { k: "r"; r: RedSlot; at: string })[] = [
    ...open.map((c) => ({ k: "c" as const, c, at: c.at })),
    ...snap.redSlots.map((r) => ({ k: "r" as const, r, at: r.at })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const sum = cashSummary(snap.cards, [], null);

  return (
    <Page tab={0} foot={<div className={s.newrow}>
      <Pri icon="plus" onClick={() => router.push("/master/cards/new")}>Новая машина</Pri>
      <button type="button" className={s.callb} onClick={() => router.push("/master/cards/new?v=call")}><Icon n="phone" s={26} />Звонок</button>
    </div>}>
      <Top />
      {fresh && <div className={s.live}><span><b>Новая запись на {hm(fresh.at)}</b><small>{carName(fresh)} · R{fresh.radius}</small></span><button type="button" className={s.hb} aria-label="Скрыть" onClick={clearFresh}><Icon n="x" /></button></div>}
      <Seg items={[["open", "Открытые " + open.length], ["closed", "Закрытые " + closed.length]]} value={tab} onChange={setTab} />
      {tab === "open" ? (!items.length ? <Empty t="Открытых машин нет" sub="Новые записи с сайта появятся здесь сами." /> : (
        <Col>
          {items.map((it) => it.k === "r" ? (
            <button type="button" key={"r" + it.at} className={cx(s.card, s.redc)} onClick={() => setRed(it.r)}>
              <span className={s.crow}>
                <span className={s.ctime}><b>{hm(it.r.at)}</b><small>Свободно</small></span>
                <span className={s.cmid}><b>Красный слот</b><small>{it.r.who} {it.r.reason}. Можно занять до {hm(it.r.until)}</small></span>
                <Icon n="next" s={22} />
              </span>
            </button>
          ) : <CarRow key={it.c.id} c={it.c} dim={dup.has(it.c.id)} fresh={fresh?.id === it.c.id}
            onClick={() => router.push("/master/cards/" + it.c.id + (dup.has(it.c.id) ? "?v=multi" : ""))}
            onPay={brig && !dup.has(it.c.id) ? () => router.push("/master/cards/" + it.c.id + "?v=pay") : undefined} />)}
        </Col>
      )) : (!closed.length ? <Empty t="Закрытых машин нет" /> : (<>
        <Stat3 items={[[money(sum.total), "BYN всего"], [money(sum.cash), "нал"], [money(sum.card), "карта"]]} />
        <Col sm>
          {closed.map((c) => (
            <button type="button" key={c.id} className={cx(s.dn, c.result !== "оплата" && s.mute)} onClick={() => router.push("/master/cards/" + c.id)}>
              <span className={s.bt}>{hm(c.at)}</span>
              <span>{carName(c)}<Rad r={c.radius} /><small>{c.result === "оплата" ? payLabel(c.pay) : c.result === "отмена" ? "Отмена" : "Не приехал"}</small></span>
              <b className={s.bp}>{c.result === "оплата" ? money(c.total) : 0}</b>
            </button>
          ))}
        </Col>
      </>))}
      {brig && tab === "open" && open.length > 1 && <Btn onClick={() => setView("batch")}>Оплата пачкой</Btn>}
      <Btn kind="ghost" icon="cal" onClick={() => setView("other")}>Посмотреть другой день</Btn>
    </Page>
  );
}
