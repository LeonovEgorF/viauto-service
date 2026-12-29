"use client";
import { useState } from "react";
import { makePayment } from "@/lib/payment";
import { money, r2 } from "@/lib/pricing";
import { dayLabel, hm } from "@/lib/time";
import type { Card, Payment } from "@/lib/types";
import { Page } from "./chrome";
import { carName, carsWord, PayChoice, usePay } from "./shared";
import { useMaster } from "./store";
import { Col, cx, Empty, Head, Pri, Rad, s } from "./ui";

type Mark = { pay: Payment } | { noshow: true };

export function Batch({ title, onBack, onDone }: { title: string; onBack: () => void; onDone: () => void }) {
  const { snap, act, reload } = useMaster();
  const open = snap.cards.filter((c) => c.status === "открыта");
  const [marks, setMarks] = useState<Record<number, Mark>>({});
  const [mixed, setMixed] = useState<Card | null>(null);
  const put = (id: number, m: Mark | null) => setMarks((o) => { const n = { ...o }; if (m) n[id] = m; else delete n[id]; return n; });
  const chosen = open.filter((c) => marks[c.id]);
  const sum = r2(chosen.reduce((a, c) => a + ("pay" in marks[c.id] ? c.total : 0), 0));

  if (mixed) return <MixedFor c={mixed} onBack={() => setMixed(null)} onSave={(pay) => { put(mixed.id, { pay }); setMixed(null); }} />;

  const submit = async () => {
    const r = await act("card.batch", { items: chosen.map((c) => ({ id: c.id, version: c.version, ...marks[c.id] })) });
    if (r.ok) { setMarks({}); if (chosen.length === open.length) onDone(); }
    else if (r.err.code === "conflict") { setMarks({}); reload(); }
  };
  return (
    <Page foot={open.length ? <Pri disabled={!chosen.length} onClick={submit}>{chosen.length ? "Закрыть " + carsWord(chosen.length) + " · " + money(sum) + " BYN" : "Отметь оплату"}</Pri> : <Pri onClick={onDone}>Дальше</Pri>}>
      <Head title={title} sub={dayLabel(snap.today)} onBack={onBack} />
      {!open.length ? <Empty icon="check" t="Все машины закрыты" /> : <>
        <div className={s.alertbar}><span><b>Не закрыто: {carsWord(open.length)}</b><small>Отметь, как оплатили. Хранение закрытию дня не мешает.</small></span></div>
        <Col>
          {open.map((c) => {
            const m = marks[c.id];
            const k = !m ? "" : "noshow" in m ? "noshow" : m.pay.method;
            const tog = (key: string, v: Mark) => put(c.id, k === key ? null : v);
            return (
              <div key={c.id} className={s.brow}>
                <div className={s.brh}><span className={s.bt}>{hm(c.at)}</span><span>{carName(c)}<Rad r={c.radius} /></span><span className={s.bp}>{money(c.total)}</span></div>
                <div className={s.pay3}>
                  <button type="button" className={cx(k === "cash" && s.on)} onClick={() => tog("cash", { pay: makePayment("cash", c.total) })}>Нал</button>
                  <button type="button" className={cx(k === "card" && s.on)} onClick={() => tog("card", { pay: makePayment("card", c.total) })}>Карта</button>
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

function MixedFor({ c, onBack, onSave }: { c: Card; onBack: () => void; onSave: (p: Payment) => void }) {
  const p = usePay(c.total, "mixed");
  return (
    <Page foot={<Pri disabled={!!p.err} onClick={() => p.pay && onSave(p.pay)}>Готово</Pri>}>
      <Head title="Смешанная оплата" sub={carName(c) + " · итого " + money(c.total) + " BYN"} onBack={onBack} />
      <PayChoice p={p} only />
    </Page>
  );
}
