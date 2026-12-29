"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { fmtPhone } from "@/lib/phone";
import { basePrice, cardTotal, money, slotsNeeded } from "@/lib/pricing";
import { ddmm, hm, plural } from "@/lib/time";
import type { CardExtra, CarType, ClientInfo } from "@/lib/types";
import { Page } from "./chrome";
import { CarBadge, ExtrasPicker, extrasLine, NeedShift, PhoneField, SlotPicker } from "./shared";
import { api, useMaster } from "./store";
import { Btn, CarGrid, Col, Field, Head, Keypad, Lbl, Note, Pri, RadGrid, Row, s, Steps, Total } from "./ui";

export function NewCard() {
  const { snap, my, brig, act, toast } = useMaster();
  const router = useRouter();
  const q = useSearchParams();
  const call = q.get("v") === "call";
  const slot = q.get("slot");
  const [step, setStep] = useState(call ? "client" : "car");
  const [type, setType] = useState<CarType>("Легковая");
  const [radius, setRadius] = useState(16);
  const [brand, setBrand] = useState("");
  const [carId, setCarId] = useState<number | null>(null);
  const [extras, setExtras] = useState<CardExtra[]>([]);
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [client, setClient] = useState<ClientInfo | null>(null);
  const [day, setDay] = useState(snap.today);
  const [time, setTime] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!call || phone.length !== 9) { setClient(null); return; }
    let live = true;
    api<{ client: ClientInfo | null }>("/api/master?view=client&phone=" + phone).then((r) => {
      if (!live || !r.ok) return;
      const c = r.data.client;
      setClient(c);
      if (c) {
        setName(c.name);
        const g = c.cars[0];
        if (g) { setCarId(g.id); setType(g.carType); setRadius(g.radius); setBrand(g.brand); }
      }
    }).catch(() => {});
    return () => { live = false; };
  }, [call, phone]);

  if (!my && !brig) return <NeedShift tab={0} />;
  const base = basePrice(snap.prices, type, radius);
  const total = cardTotal(base, extras);
  const exit = () => router.push("/master");

  const create = async (withPhone: boolean) => {
    const r = await act("card.create", {
      carType: type, radius, brand, extras, carId,
      phone: withPhone ? phone : "", name,
      ...(call ? { source: "звонок", day, time } : slot ? { slotAt: slot } : {}),
    });
    if (r.ok) {
      toast(call ? "Записали на " + ddmm(day) + ", " + time : "Машина добавлена", true);
      router.replace(call && day !== snap.today ? "/master" : "/master/cards/" + r.result.id);
    } else if (r.err.code === "slot") { setTime(null); setTick((t) => t + 1); }
  };

  if (step === "extras") return <ExtrasPicker base={base} value={extras} onBack={() => setStep("car")} onDone={(v) => { setExtras(v); setStep("car"); }} />;

  if (step === "client") return (
    <Page foot={<Pri disabled={phone.length !== 9} onClick={() => setStep("car")}>Дальше: машина</Pri>}>
      <Head title="Запись по звонку" onBack={exit} />
      <Steps i={1} n={3} />
      <PhoneField value={phone} onChange={(v) => { setPhone(v); setCarId(null); setBrand(""); }} />
      <Field label="Имя" value={name} onChange={setName} ph="Как зовут клиента" />
      {client && client.noShows > 0 && <Note kind="warn" icon="warn"><b>У клиента {client.noShows} {plural(client.noShows, "неявка", "неявки", "неявок")}.</b> Записать по звонку всё равно можно.</Note>}
      {client && client.cars.length > 0 && <>
        <Lbl>Машина</Lbl>
        <Col>
          {client.cars.map((g) => <Row key={g.id} left={<CarBadge c={g} />} t={g.brand || g.carType} sub={g.carType + " R" + g.radius} chev={false}
            right={carId === g.id ? "✓" : undefined} onClick={() => { setCarId(g.id); setType(g.carType); setRadius(g.radius); setBrand(g.brand); }} />)}
          <Row icon="plus" t="Другая машина" sub="Выбрать тип" chev={false} right={carId == null ? "✓" : undefined} onClick={() => { setCarId(null); setBrand(""); }} />
        </Col>
      </>}
    </Page>
  );

  if (step === "time") return (
    <Page foot={<><Total label={(name || "Клиент") + " · R" + radius} value={total} /><Pri disabled={!time} onClick={() => create(true)}>{time ? "Записать на " + ddmm(day) + ", " + time : "Выбери время"}</Pri></>}>
      <Head title="Запись по звонку" onBack={() => setStep("car")} />
      <Steps i={3} n={3} />
      <SlotPicker day={day} time={time} onDay={setDay} onTime={setTime} need={slotsNeeded(extras, snap.extras)} tick={tick} />
    </Page>
  );

  if (step === "phone") return (
    <Page foot={<><Pri disabled={phone.length !== 9} onClick={() => create(true)}>Создать</Pri><Btn onClick={() => create(false)}>Без телефона</Btn></>}>
      <Head title="Телефон клиента" sub={type + " · R" + radius + " · " + money(total) + " BYN"} onBack={() => setStep("car")} />
      <Note kind="info">Спроси клиента, оставит ли номер. Ему придёт ссылка на запись и акции.</Note>
      <div className={s.field + " " + s.huge}>
        <div className={s.fl}>Телефон</div>
        <div className={s.fv}><span>{fmtPhone(phone)}{phone.length < 9 && <span className={s.caret} />}</span></div>
      </div>
      <Keypad onKey={(d) => setPhone((v) => (v + d).slice(0, 9))} onDel={() => setPhone((v) => v.slice(0, -1))} />
    </Page>
  );

  return (
    <Page foot={<><Total label={extras.length ? "Итого" : "Шиномонтаж"} value={total} old={extras.length ? base : undefined} />
      <Pri onClick={() => setStep(call ? "time" : "phone")}>{call ? "Выбрать время" : "Дальше"}</Pri></>}>
      <Head title={call ? "Запись по звонку" : "Новая машина"} sub={call ? undefined : slot ? "На " + hm(slot) + " · пост 3" : "Пост 3"} onBack={call ? () => setStep("client") : exit} />
      {call && <Steps i={2} n={3} />}
      <CarGrid value={type} onChange={(t) => { setType(t); setCarId(null); }} price={(t) => basePrice(snap.prices, t, radius)} />
      <RadGrid value={radius} onChange={(r) => { setRadius(r); setCarId(null); }} />
      {extras.length ? <Row icon="plus" t="Доп. услуги" sub={extrasLine(snap.extras, extras)} onClick={() => setStep("extras")} />
        : <Btn icon="plus" onClick={() => setStep("extras")} testId="add-extras">Добавить доп. услуги</Btn>}
      {call && <Field label="Марка и модель" value={brand} onChange={setBrand} ph="Необязательно" />}
    </Page>
  );
}
