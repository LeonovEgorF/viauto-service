"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { makePayment, paymentError, splitMixed } from "@/lib/payment";
import { digits, fmtPhone, samePhone } from "@/lib/phone";
import { cardTotal, extraAmount, isStorageExtra, money, r2 } from "@/lib/pricing";
import { addDays, dayLabel, dayNum, hm, plural, weekday } from "@/lib/time";
import type { Card, CardExtra, Extra, Payment, PayMethod } from "@/lib/types";
import { Page, Top } from "./chrome";
import { CarIcon, Icon } from "./icons";
import { api, useMaster } from "./store";
import { Btn, Col, cx, Empty, G2, G3, Ghost, Head, Lbl, Note, Pri, Rad, s, Stepper, Tile, Total } from "./ui";

export const carName = (c: Pick<Card, "brand" | "carType">) => c.brand || c.carType;
export const sourceLabel = (c: Card) => (c.source === "живая очередь" ? "Очередь" : c.source === "звонок" ? "Звонок" : "Запись");
export const payLabel = (p: Payment | null) => {
  if (!p) return "";
  if (p.method === "cash") return "Наличные";
  if (p.method === "card") return "Карта";
  return "Смешанная " + money(p.cash) + " + " + money(p.card);
};
export const num = (v: string) => Number(v.replace(",", ".").replace(/[^\d.]/g, "")) || 0;
export const carsWord = (n: number) => n + " " + plural(n, "машина", "машины", "машин");

export function extraName(cat: Extra[], e: CardExtra) {
  return cat.find((x) => x.id === e.extraId)?.name ?? "Услуга";
}
export function extrasLine(cat: Extra[], list: CardExtra[]) {
  return list.length ? list.map((e) => extraName(cat, e) + " · " + money(e.amount) + " BYN").join(", ") : "Не выбраны";
}

export function CarRow({ c, onClick, onPay, dim, fresh }: { c: Card; onClick?: () => void; onPay?: () => void; dim?: boolean; fresh?: boolean }) {
  const { snap } = useMaster();
  const linked = snap.storage.find((x) => x.id === c.storageId);
  const stored = !linked && c.clientPhone && snap.storage.some((x) => x.status === "шины приняты" && samePhone(x.phone, c.clientPhone));
  const tag = linked ? "Сдаёт шины на хранение" : stored ? "Шины клиента лежат у нас на хранении" : "";
  const ex = c.extras.length ? " + " + (c.extras.length === 1 ? extraName(snap.extras, c.extras[0]).toLowerCase() : c.extras.length + " доп.") : "";
  const inner = (<>
    <div className={s.ctime}><b>{hm(c.at)}</b><small>{fresh ? "Только что" : sourceLabel(c)}</small></div>
    <div className={s.cmid}>
      <b>{carName(c)}</b>
      <span><Rad r={c.radius} />{c.carType}{ex}</span>
      <small>{!c.confirmed ? "Ожидается подтверждение" : dim ? "Нужно перенести" : c.clientName || (c.clientPhone ? "Клиент" : "Без телефона")}</small>
    </div>
    <div className={s.cright}><b>{money(c.total)}</b><small>пост {c.post}</small></div>
  </>);
  const now = Math.abs(Date.parse(c.at) - Date.now()) < 15 * 60_000;
  return (
    <div className={cx(s.card, (!c.confirmed || dim) && s.dim, fresh && s.new, now && !dim && c.confirmed && s.now)} data-testid="car">
      {tag && <div className={s.ctag}><Icon n="store" s={20} />{tag}</div>}
      {onClick ? <button type="button" className={s.crow} onClick={onClick}>{inner}</button> : <div className={s.crow}>{inner}</div>}
      {onPay && c.confirmed && <div className={s.cfoot}><button type="button" className={s.cpay} onClick={onPay}>Принять оплату · {money(c.total)} BYN</button></div>}
    </div>
  );
}

export function CarBadge({ c }: { c: Pick<Card, "carType"> }) {
  return <CarIcon t={c.carType} s={44} />;
}

export function NeedShift({ tab }: { tab: 0 | 1 }) {
  const router = useRouter();
  const prev = useMaster().snap.previous;
  return (
    <Page tab={tab} foot={<Pri onClick={() => router.push("/master/shift")}>Перейти к смене</Pri>}>
      <Top />
      {prev && <div className={s.panel}>
        <div className={s.lead}>Прошлый день не закрыт</div>
        <div className={s.mut}>{dayLabel(prev.shift.date)}. Закрой оставшиеся машины и кассу.</div>
        <Btn onClick={() => router.push("/master/shift?v=prev")}>Закрыть прошлый день</Btn>
      </div>}
      <Empty icon="lock" t="Сначала начни смену" sub="Машины дня и хранение видны после начала смены." />
    </Page>
  );
}

export function PhoneField({ label = "Телефон", value, onChange }: { label?: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className={s.field} style={{ display: "block" }}>
      <div className={s.fl}>{label}</div>
      <input className={s.input} type="tel" inputMode="tel" placeholder="+375 29 000-00-00" value={value ? fmtPhone(value) : ""}
        onChange={(e) => {
          const raw = e.target.value;
          let d = digits(raw);
          if (raw.trim().startsWith("+375") || (d.startsWith("375") && d.length > 9)) d = d.slice(3);
          else if (d.startsWith("80") && d.length === 11) d = d.slice(2);
          onChange(d.slice(0, 9));
        }} />
    </label>
  );
}

/* ---------- Доп. услуги ---------- */
export function ExtrasPicker({ base, value, onDone, onBack, percent = 0, onStorage, storage }: {
  base: number; value: CardExtra[]; onDone: (v: CardExtra[]) => void; onBack: () => void; percent?: number; onStorage?: () => void;
  storage?: { linked: boolean; amount?: number };
}) {
  const { snap } = useMaster();
  const [list, setList] = useState<CardExtra[]>(value);
  const [edit, setEdit] = useState<Extra | null>(null);
  const set = (id: number, amount: number | null) => setList((l) => [...l.filter((x) => x.extraId !== id), ...(amount == null ? [] : [{ extraId: id, amount }])]);
  if (edit) return <ExtraDetail x={edit} current={list.find((e) => e.extraId === edit.id)} onBack={() => setEdit(null)}
    onSave={(a) => { set(edit.id, a); setEdit(null); }} />;
  // Хранение привязывается отдельной карточкой и не зависит от справочника доп. услуг.
  const cat = snap.extras.filter((x) => !isStorageExtra(x) || (!storage && list.some((e) => e.extraId === x.id)));
  return (
    <Page foot={<><Total label="Итого" value={cardTotal(base, list, percent)} old={base} /><Pri onClick={() => onDone(list)}>Готово</Pri></>}>
      <Head title="Доп. услуги" onBack={onBack} />
      {!cat.length && !storage && <Empty t="Доп. услуг нет" />}
      <Col>
        {cat.map((x) => {
          const cur = list.find((e) => e.extraId === x.id);
          const complex = x.unit === "wheel" || x.from;
          const wheels = cur && x.unit === "wheel" && !x.from ? Math.round(cur.amount / x.price) : 0;
          return (
            <button type="button" key={x.id} className={cx(s.ex, cur && s.on)} aria-pressed={!!cur}
              onClick={() => complex ? setEdit(x) : set(x.id, cur ? null : x.price)}>
              <span className={s.box}>{cur && <Icon n="check" s={22} />}</span>
              <span className={s.rt}><b>{x.name}</b><small>{wheels ? wheels + " " + plural(wheels, "колесо", "колеса", "колёс") : x.unit === "wheel" ? "за колесо" : "за комплект"}</small></span>
              <span className={s.exp}>{cur ? money(cur.amount) : (x.from ? "от " : "") + money(x.price)}</span>
            </button>
          );
        })}
        {storage && (
          <button type="button" className={cx(s.ex, storage.linked && s.on)} data-testid="link-storage"
            aria-pressed={storage.linked} disabled={storage.linked} onClick={onStorage}>
            <span className={s.box}>{storage.linked && <Icon n="check" s={22} />}</span>
            <span className={s.rt}>
              <b>{storage.linked ? "Хранение шин" : "+ Хранение шин"}</b>
              <small>{storage.linked ? "Уже добавлено к машине" : "Отдельная карточка хранения"}</small>
            </span>
            {storage.amount != null && <span className={s.exp}>{money(storage.amount)}</span>}
          </button>
        )}
      </Col>
    </Page>
  );
}

const WHEELS = ["Перед лево", "Перед право", "Зад лево", "Зад право"];
function ExtraDetail({ x, current, onBack, onSave }: { x: Extra; current?: CardExtra; onBack: () => void; onSave: (a: number | null) => void }) {
  const init = current && x.unit === "wheel" && !x.from ? Math.max(1, Math.round(current.amount / x.price)) : 1;
  const [w, setW] = useState<number[]>(Array.from({ length: init }, (_, i) => i));
  const [price, setPrice] = useState<number>(current?.amount ?? x.price);
  const count = x.unit === "wheel" ? w.length : 1;
  const min = extraAmount(x, Math.max(1, count));
  const amount = extraAmount(x, Math.max(1, count), x.from ? price : undefined);
  const wheel = (i: number) => (
    <button type="button" className={cx(s.w, w.includes(i) && s.on)} aria-pressed={w.includes(i)}
      onClick={() => setW((l) => (l.includes(i) ? l.filter((k) => k !== i) : [...l, i]))}>{WHEELS[i]}</button>
  );
  return (
    <Page foot={<>
      <Pri disabled={!count} onClick={() => onSave(amount)}>{current ? "Сохранить" : "Добавить"} · {money(amount)} BYN</Pri>
      {current && <Ghost onClick={() => onSave(null)}>Убрать услугу</Ghost>}
    </>}>
      <Head title={x.name} sub={(x.from ? "от " : "") + money(x.price) + " BYN " + (x.unit === "wheel" ? "за колесо" : "за комплект")} onBack={onBack} />
      {x.unit === "wheel" && <>
        <Lbl>Какие колёса</Lbl>
        <div className={s.wheels}>{wheel(0)}<div className={s.bodyc} />{wheel(1)}{wheel(2)}{wheel(3)}</div>
      </>}
      {x.from && <>
        <Lbl right={"от " + money(min)}>Цена за работу</Lbl>
        <Stepper value={money(amount)} unit="BYN" onMinus={() => setPrice(Math.max(min, amount - 5))} onPlus={() => setPrice(r2(amount + 5))} />
      </>}
      {x.slots > 1 && <Note kind="info">Эта работа занимает {x.slots} слота подряд при записи.</Note>}
    </Page>
  );
}

/* ---------- Оплата ---------- */
export function usePay(total: number, init: PayMethod | null = null) {
  const [method, setMethod] = useState<PayMethod | null>(init);
  const [cash, setCash] = useState("");
  const [card, setCard] = useState("");
  const pay = method ? makePayment(method, total, num(card), num(cash)) : null;
  const err = pay ? paymentError(pay, total) : "Выбери способ оплаты";
  const edit = (f: "cash" | "card", v: string) => {
    const clean = v.replace(/[^\d.,]/g, "");
    const sp = splitMixed(total, f, num(clean));
    if (f === "cash") { setCash(clean); setCard(clean ? String(sp.card) : ""); }
    else { setCard(clean); setCash(clean ? String(sp.cash) : ""); }
  };
  return { method, setMethod, cash, card, edit, pay, err, total };
}
export type PayState = ReturnType<typeof usePay>;

export function PayChoice({ p, storage, only }: { p: PayState; storage?: boolean; only?: boolean }) {
  const cashL = storage ? "Нал" : "Наличные";
  const cardL = storage ? "Безнал" : "Карта";
  return (<>
    {only ? null : storage ? (
      <G3>
        <Tile t={cashL} on={p.method === "cash"} onClick={() => p.setMethod("cash")} />
        <Tile t={cardL} on={p.method === "card"} onClick={() => p.setMethod("card")} />
        <Tile t="Смеш." on={p.method === "mixed"} onClick={() => p.setMethod("mixed")} />
      </G3>
    ) : (<>
      <G2>
        <Tile t={cashL} cls="paysel" on={p.method === "cash"} onClick={() => p.setMethod("cash")} />
        <Tile t={cardL} cls="paysel" on={p.method === "card"} onClick={() => p.setMethod("card")} />
      </G2>
      <Tile t="Смешанная" sub="Часть картой, часть наличными" on={p.method === "mixed"} onClick={() => p.setMethod("mixed")} />
    </>)}
    {p.method === "mixed" && <>
      <G2>
        <label className={s.cashf}><div className={s.fl}>Терминал</div><div className={s.cv}><input inputMode="decimal" placeholder="0" value={p.card} onChange={(e) => p.edit("card", e.target.value)} aria-label="Терминал" /></div></label>
        <label className={s.cashf}><div className={s.fl}>Наличные</div><div className={s.cv}><input inputMode="decimal" placeholder="0" value={p.cash} onChange={(e) => p.edit("cash", e.target.value)} aria-label="Наличные" /></div></label>
      </G2>
      {p.err ? <Note kind="warn">{p.err}. Итого {money(p.total)} BYN</Note>
        : <div className={s.okline}><Icon n="check" />{money(p.pay!.card)} + {money(p.pay!.cash)} = {money(p.total)} BYN</div>}
    </>}
  </>);
}

/* ---------- Слоты ---------- */
export function SlotPicker({ day, time, onDay, onTime, need = 1, ignore, tick = 0 }: {
  day: string; time: string | null; onDay: (d: string) => void; onTime: (t: string | null) => void; need?: number; ignore?: number; tick?: number;
}) {
  const { snap } = useMaster();
  const [slots, setSlots] = useState<string[] | null>(null);
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    let live = true;
    setSlots(null);
    api<{ slots: string[] }>("/api/master?view=slots&day=" + day + "&need=" + need + (ignore ? "&ignore=" + ignore : ""))
      .then((r) => live && setSlots(r.ok ? r.data.slots : [])).catch(() => live && setSlots([]));
    return () => { live = false; };
  }, [day, need, ignore, tick]);
  const days = Array.from({ length: 5 }, (_, i) => addDays(snap.today, offset + i));
  return (<>
    <div className={s.days}>
      {days.map((d) => <button type="button" key={d} className={cx(d === day && s.on)} onClick={() => { onDay(d); onTime(null); }}><small>{weekday(d)}</small><b>{dayNum(d)}</b></button>)}
    </div>
    <G2>
      <Btn disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - 5))}>Раньше</Btn>
      <Btn disabled={offset >= 10} onClick={() => setOffset((o) => Math.min(10, o + 5))}>Позже</Btn>
    </G2>
    {slots == null ? <div className={s.wait}><i />Ищем свободное время</div>
      : !slots.length ? <Note kind="warn">На этот день свободного времени нет. Выбери другой день.</Note>
      : <G3>{slots.map((t) => <Tile key={t} t={t} cls="num2" on={t === time} onClick={() => onTime(t)} />)}</G3>}
  </>);
}
