"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { digits, showPhone, telHref } from "@/lib/phone";
import { money, storagePrice } from "@/lib/pricing";
import { addDays, dayMonth, dayOf } from "@/lib/time";
import { RADII, type StorageCard } from "@/lib/types";
import { Page, Top } from "./chrome";
import { Icon } from "./icons";
import { readImage } from "./media";
import { CarRow, NeedShift, PayChoice, payLabel, PhoneField, usePay } from "./shared";
import { useMaster } from "./store";
import { Btn, Check, Col, cx, Empty, Field, G3, Ghost, Head, Lbl, Note, Pri, s, Seg, Tile, Total } from "./ui";

const WIDTHS = [175, 185, 195, 205, 215, 225, 235, 245, 255, 265, 275, 285];
const PROFILES = [35, 40, 45, 50, 55, 60, 65, 70, 75];

export function Storage() {
  const { snap, my, brig, act, toast } = useMaster();
  const router = useRouter();
  const [tab, setTab] = useState<"wait" | "in">("wait");
  const [find, setFind] = useState("");
  const [view, setView] = useState("");
  const [sel, setSel] = useState<number | null>(null);
  if (!my && !brig) return <NeedShift tab={1} />;
  const home = () => { setView(""); setSel(null); };
  const cur = snap.storage.find((x) => x.id === sel);
  const when = (iso: string) => { const d = dayOf(iso); return d === snap.today ? "сегодня" : d === addDays(snap.today, -1) ? "вчера" : dayMonth(d); };
  const old = (x: StorageCard) => !x.withCard && x.status === "запись на сдачу" && x.source === "сайт" && Date.now() - Date.parse(x.createdAt) > 7 * 86400_000;

  if (view === "new") return <NewStorage onBack={home} onDone={() => { home(); setTab("in"); toast("Шины приняты", true); }} />;
  if (cur && cur.status === "запись на сдачу") {
    if (cur.withCard) {
      const car = snap.cards.find((c) => c.id === cur.withCard);
      return (
        <Page foot={car ? <Pri onClick={() => router.push("/master/cards/" + car.id)}>Открыть карточку машины</Pri> : <Btn onClick={home}>К списку</Btn>}>
          <Head title="Вместе с машиной" onBack={home} />
          <Item x={cur} sub="Вместе с машиной" />
          <Total label="Хранение" value={cur.amount} />
          {car ? <><Lbl>Машина</Lbl><CarRow c={car} onClick={() => router.push("/master/cards/" + car.id)} /></>
            : <Note kind="info">Машина записана на другой день. Хранение примут вместе с ней.</Note>}
          <Note kind="info">Эти шины принимаются и оплачиваются вместе с машиной.</Note>
        </Page>
      );
    }
    if (old(cur) && brig && view !== "accept") return (
      <Page foot={<>
        <Pri onClick={async () => { const r = await act("storage.week", { id: cur.id, found: true }); if (r.ok) { home(); toast("Шины оставлены", true); } }}>Шины есть, оставить</Pri>
        <Btn kind="redo" onClick={async () => { const r = await act("storage.week", { id: cur.id, found: false }); if (r.ok) { home(); toast("Запись удалена", true); } }}>Шин нет, удалить запись</Btn>
      </>}>
        <Head title="Проверь склад" onBack={home} />
        <Item x={cur} sub={"Записался " + when(cur.createdAt)} />
        {cur.thenBrigadier && <Note kind="info">{cur.thenBrigadier} был бригадиром в тот день.</Note>}
        <Note kind="warn" icon="store">Сходи на склад и посмотри, есть ли эти шины.</Note>
        <Ghost onClick={() => setView("accept")}>Принять с оплатой</Ghost>
      </Page>
    );
    return <Accept x={cur} onBack={home} onDone={() => { home(); setTab("in"); toast("Шины приняты", true); }} />;
  }
  if (cur) return (
    <Page foot={<>
      {brig ? <Pri onClick={async () => { const r = await act("storage.issue", { id: cur.id }); if (r.ok) { home(); toast("Шины выданы", true); } }}>Выдать шины</Pri> : <div className={s.under}>Выдаёт шины бригадир</div>}
      {cur.phone && <Btn icon="phone" href={telHref(cur.phone)}>Позвонить клиенту</Btn>}
    </>}>
      <Head title="Шины на хранении" onBack={home} />
      <div className={s.sizecard}>
        <small>{cur.brand || "Шины"}</small>
        <b>{cur.size.split(" ").map((p) => <span key={p} className={s.size2}>{p}</span>)}</b>
        <p>{cur.name} · {showPhone(cur.phone)}</p>
      </div>
      {cur.pay ? <Note kind="good" icon="check"><b>Оплачено {money(cur.amount)} BYN.</b> {payLabel(cur.pay)} при приёме {when(cur.createdAt)}</Note> : <Note kind="warn">Оплата не отмечена</Note>}
      {cur.photos.length > 0 && <div className={s.phgrid}>{cur.photos.map((u, i) => <img key={i} src={u} alt={"Фото шин " + (i + 1)} />)}</div>}
    </Page>
  );

  const f = find.trim().toLowerCase();
  const fd = digits(f);
  const match = (x: StorageCard) => !f || x.name.toLowerCase().includes(f) || (fd.length > 1 && digits(x.phone).includes(fd));
  const wait = snap.storage.filter((x) => x.status === "запись на сдачу");
  const inn = snap.storage.filter((x) => x.status === "шины приняты");
  const shown = (tab === "wait" ? wait : inn).filter(match);
  return (
    <Page tab={1} foot={<Pri icon="plus" onClick={() => setView("new")}>Принять шины</Pri>}>
      <Top />
      <label className={s.srch}><Icon n="search" /><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Имя или телефон" aria-label="Поиск" /></label>
      <Seg items={[["wait", "Ждём " + wait.length], ["in", "У нас " + inn.length]]} value={tab} onChange={setTab} />
      {!shown.length ? <Empty icon="store" t={f ? "Ничего не нашли" : tab === "wait" ? "Никого не ждём" : "На хранении пусто"} /> : (
        <Col>{shown.map((x) => <Item key={x.id} x={x} onClick={() => setSel(x.id)}
          sub={x.withCard && x.status === "запись на сдачу" ? "Вместе с машиной" : old(x) ? "Больше недели · " + when(x.createdAt) : x.status === "запись на сдачу" ? "Записался " + when(x.createdAt) : "Принято " + when(x.createdAt)} />)}</Col>
      )}
    </Page>
  );
}

function Item({ x, sub, onClick }: { x: Pick<StorageCard, "size" | "name" | "brand">; sub: string; onClick?: () => void }) {
  const inner = (<>
    <span className={s.size}>{x.size}</span>
    <span className={s.rt}><b>{x.name}</b><small>{x.brand || "Марка не указана"}</small><span className={s.sts}>{sub}</span></span>
    {onClick && <Icon n="next" s={22} className={s.chev} />}
  </>);
  return onClick ? <button type="button" className={s.stc} onClick={onClick}>{inner}</button> : <div className={s.stc}>{inner}</div>;
}

function Photos({ list, setList }: { list: string[]; setList: (l: string[]) => void }) {
  const { snap, toast } = useMaster();
  const cam = useRef<HTMLInputElement>(null);
  const pick = async (f?: File) => {
    if (!f) return;
    try { setList([...list, await readImage(f, 1024)].slice(0, 2)); } catch { toast("Не удалось открыть фото"); }
  };
  const shoot = () => cam.current?.click();
  return (<>
    <Lbl right={list.length + " из 2"}>Фото шин (1–2 фото)</Lbl>
    <input ref={cam} className={s.hidden} type="file" accept="image/*" capture="environment" data-testid="tire-photo"
      onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
    <div className={s.phrow}>
      <button type="button" className={s.phcam} disabled={list.length >= 2} onClick={shoot}><Icon n="cam" s={36} /><b>Снять</b></button>
      {[0, 1].map((i) => list[i]
        ? <button type="button" key={i} className={s.phshot} aria-label={"Удалить фото " + (i + 1)} onClick={() => setList(list.filter((_, k) => k !== i))}>
            <img src={list[i]} alt="" /><span className={s.phx}><Icon n="x" s={20} /></span><small>Фото {i + 1}</small>
          </button>
        : <button type="button" key={i} className={s.phslot} onClick={shoot}><small>Фото {i + 1}</small></button>)}
    </div>
    {!snap.storagePhotos && <Note kind="warn">Хранилище фото ещё не подключено. Фото пока не сохранятся.</Note>}
  </>);
}

function NewStorage({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const { snap, act } = useMaster();
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [w, setW] = useState(205);
  const [pr, setPr] = useState(55);
  const [r, setR] = useState(16);
  const [pick, setPick] = useState<"" | "w" | "p" | "r">("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [payStep, setPayStep] = useState(false);
  const size = w + "/" + pr + " R" + r;
  const amount = storagePrice(size, snap.extras);
  if (payStep) return <PayStorage x={{ size, name, brand, phone }} amount={amount} sub="Новая карточка" onBack={() => setPayStep(false)}
    onSave={async (pay) => { const res = await act("storage.accept", { phone, name, brand, size, photos, pay }); if (res.ok) onDone(); }} />;
  const opts = pick === "w" ? WIDTHS : pick === "p" ? PROFILES : pick === "r" ? [...RADII] : [];
  const val = pick === "w" ? w : pick === "p" ? pr : r;
  return (
    <Page foot={<Pri disabled={phone.length !== 9 || !name.trim()} onClick={() => setPayStep(true)}>Дальше, к оплате</Pri>}>
      <Head title="Принять шины" onBack={onBack} />
      <PhoneField value={phone} onChange={setPhone} />
      <Field label="Имя" value={name} onChange={setName} ph="Имя клиента" />
      <Field label="Марка шин" value={brand} onChange={setBrand} ph="Например, Continental" />
      <Lbl right={money(amount) + " BYN"}>Размер</Lbl>
      <div className={s.sz}>
        <button type="button" className={cx(pick === "w" && s.on)} onClick={() => setPick(pick === "w" ? "" : "w")}><small>Ширина</small><b>{w}</b></button>
        <button type="button" className={cx(pick === "p" && s.on)} onClick={() => setPick(pick === "p" ? "" : "p")}><small>Профиль</small><b>{pr}</b></button>
        <button type="button" className={cx(pick === "r" && s.on)} onClick={() => setPick(pick === "r" ? "" : "r")}><small>Радиус</small><b>R{r}</b></button>
      </div>
      {pick && <G3>{opts.map((o) => <Tile key={o} cls="num2" t={pick === "r" ? "R" + o : o} on={o === val} onClick={() => { (pick === "w" ? setW : pick === "p" ? setPr : setR)(o); setPick(""); }} />)}</G3>}
      <Photos list={photos} setList={setPhotos} />
    </Page>
  );
}

function Accept({ x, onBack, onDone }: { x: StorageCard; onBack: () => void; onDone: () => void }) {
  const { act } = useMaster();
  const [photos, setPhotos] = useState<string[]>([]);
  return <PayStorage x={x} amount={x.amount} sub={x.source === "сайт" ? "Запись с сайта" : "Запись на сдачу"} onBack={onBack}
    extra={<Photos list={photos} setList={setPhotos} />}
    onSave={async (pay) => { const r = await act("storage.accept", { id: x.id, pay, photos }); if (r.ok) onDone(); }} />;
}

function PayStorage({ x, amount, sub, onBack, onSave, extra }: { x: Pick<StorageCard, "size" | "name" | "brand" | "phone">; amount: number; sub: string; onBack: () => void; onSave: (p: unknown) => void; extra?: React.ReactNode }) {
  const p = usePay(amount);
  const [a, setA] = useState(false);
  const [b, setB] = useState(false);
  return (
    <Page foot={<Pri disabled={!a || !b || !!p.err} onClick={() => onSave(p.pay)}>Принято и оплачено</Pri>}>
      <Head title="Приём шин" sub={sub} onBack={onBack} />
      <Item x={x} sub={showPhone(x.phone)} />
      <Col sm>
        <Check t="Шины принесли" on={a} onClick={() => setA((v) => !v)} />
        <Check t="Марка и размер совпадают" on={b} onClick={() => setB((v) => !v)} />
      </Col>
      {extra}
      <Total label="Хранение" value={amount} />
      <PayChoice p={p} storage />
    </Page>
  );
}
