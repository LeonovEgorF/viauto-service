"use client";
import { useState } from "react";
import { batchTotals, linkedStorage, makePayment, storagePayFor, type BatchMark } from "@/lib/payment";
import { money } from "@/lib/pricing";
import { dayLabel, hm } from "@/lib/time";
import type { Card, Payment, StorageCard } from "@/lib/types";
import { Page } from "./chrome";
import { carName, carsWord, PayChoice, usePay } from "./shared";
import { useMaster } from "./store";
import { Col, cx, Empty, G2, Head, Lbl, Pri, Rad, s, Tile } from "./ui";

type Frozen = { cards: Card[]; storage: StorageCard[] };

export function Batch({ title, onBack, onDone, prevShiftId }: { title: string; onBack: () => void; onDone: () => void; prevShiftId?: number }) {
  const { snap, act, reload } = useMaster();
  const prev = prevShiftId != null && snap.previous?.shift.id === prevShiftId ? snap.previous : null;
  const pick = (sn: typeof snap): Frozen => {
    const p = prevShiftId != null ? (sn.previous?.shift.id === prevShiftId ? sn.previous : null) : null;
    const cards = prevShiftId != null ? p?.cards ?? [] : sn.cards;
    const storage = prevShiftId != null ? p?.storage ?? [] : sn.storage;
    return { cards: cards.filter((c) => c.status === "открыта"), storage };
  };
  // Исходные версии карточек фиксируются при открытии и не меняются автообновлением.
  const [frozen, setFrozen] = useState<Frozen>(() => pick(snap));
  const open = frozen.cards;
  const [marks, setMarks] = useState<Record<number, BatchMark>>({});
  const [mixed, setMixed] = useState<Card | null>(null);
  const put = (id: number, m: BatchMark | null) => setMarks((o) => { const n = { ...o }; if (m) n[id] = m; else delete n[id]; return n; });
  const chosen = open.filter((c) => marks[c.id]);
  const sum = batchTotals(open, frozen.storage, marks);
  const day = prevShiftId != null ? prev?.shift.date ?? snap.today : snap.today;
  const paid = (c: Card, pay: Payment, stM: "cash" | "card" = "cash"): BatchMark => {
    const st = linkedStorage(c, frozen.storage);
    return st ? { pay, storagePay: storagePayFor(pay, st.amount, stM) } : { pay };
  };

  if (mixed) return <MixedFor c={mixed} stAmount={linkedStorage(mixed, frozen.storage)?.amount ?? 0} onBack={() => setMixed(null)}
    onSave={(pay, stM) => { put(mixed.id, paid(mixed, pay, stM)); setMixed(null); }} />;

  const submit = async () => {
    const r = await act("card.batch", {
      items: chosen.map((c) => ({ id: c.id, version: c.version, ...marks[c.id] })),
      ...(prevShiftId != null ? { prevShiftId } : {}),
    });
    if (r.ok) {
      setMarks({});
      if (chosen.length === open.length) onDone();
      else setFrozen((f) => ({ ...f, cards: f.cards.filter((c) => !marks[c.id]) }));
    } else if (r.err.code === "conflict") {
      setMarks({});
      const next = await reload();
      if (next) setFrozen(pick(next));
    }
  };
  return (
    <Page foot={open.length ? <>
      {sum.storage > 0 && <div className={s.under}>Машины {money(sum.cars)} + хранение {money(sum.storage)} BYN</div>}
      <Pri disabled={!chosen.length} onClick={submit}>{chosen.length ? "Закрыть " + carsWord(chosen.length) + " · " + money(sum.total) + " BYN" : "Отметь оплату"}</Pri>
    </> : <Pri onClick={onDone}>Дальше</Pri>}>
      <Head title={title} sub={dayLabel(day)} onBack={onBack} />
      {!open.length ? <Empty icon="check" t="Все машины закрыты" /> : <>
        <div className={s.alertbar}><span><b>Не закрыто: {carsWord(open.length)}</b><small>Отметь, как оплатили. Хранение, добавленное к машине, оплачивается вместе с ней.</small></span></div>
        <Col>
          {open.map((c) => {
            const m = marks[c.id];
            const k = !m ? "" : "noshow" in m ? "noshow" : m.pay.method;
            const tog = (key: string, v: BatchMark) => put(c.id, k === key ? null : v);
            const st = linkedStorage(c, frozen.storage);
            return (
              <div key={c.id} className={s.brow}>
                <div className={s.brh}><span className={s.bt}>{hm(c.at)}</span><span>{carName(c)}<Rad r={c.radius} /></span><span className={s.bp}>{money(c.total)}</span></div>
                {st && <div className={s.sumrow}><span>+ Хранение шин</span><b>{money(st.amount)}</b></div>}
                <div className={s.pay3}>
                  <button type="button" className={cx(k === "cash" && s.on)} onClick={() => tog("cash", paid(c, makePayment("cash", c.total)))}>Нал</button>
                  <button type="button" className={cx(k === "card" && s.on)} onClick={() => tog("card", paid(c, makePayment("card", c.total)))}>Карта</button>
                  <button type="button" className={cx(k === "mixed" && s.on)} onClick={() => (k === "mixed" ? put(c.id, null) : setMixed(c))}>Смеш.</button>
                  <button type="button" className={cx(k === "noshow" && s.on)} onClick={() => tog("noshow", { noshow: true })}>Не приехал</button>
                </div>
              </div>
            );
          })}
        </Col>
      </>}
    </Page>
  );
}

function MixedFor({ c, stAmount, onBack, onSave }: { c: Card; stAmount: number; onBack: () => void; onSave: (p: Payment, stM: "cash" | "card") => void }) {
  const p = usePay(c.total, "mixed");
  const [stM, setStM] = useState<"cash" | "card">("cash");
  return (
    <Page foot={<Pri disabled={!!p.err} onClick={() => p.pay && onSave(p.pay, stM)}>Готово</Pri>}>
      <Head title="Смешанная оплата" sub={carName(c) + " · итого " + money(c.total) + " BYN"} onBack={onBack} />
      <PayChoice p={p} only />
      {stAmount > 0 && <>
        <Lbl>Хранение {money(stAmount)} BYN</Lbl>
        <G2><Tile t="Наличные" on={stM === "cash"} onClick={() => setStM("cash")} /><Tile t="Карта" on={stM === "card"} onClick={() => setStM("card")} /></G2>
      </>}
    </Page>
  );
}
