"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { fmtPhone, showPhone, telHref } from "@/lib/phone";
import { Logo } from "./icons";
import { api, post, useStore } from "./store";
import { Btn, Col, G3, Ghost, Head, Hero, Keypad, Mark, Note, Pri, Row, Avatar, s, Screen, Tile } from "./ui";

type Info = { testMode: boolean; live: boolean; siteOnly: boolean; servicePhone: string; invite: { id: number; firstName: string; name: string; phone: string } | null };
type Pending = { token: string; masked: string; sent: boolean; bot: string | null; canTest: boolean };

export function DemoSwitch({ onPick, current }: { onPick: (r: string) => void; current?: string }) {
  return (
    <div className={s.demo} data-testid="demo">
      <b>Тестовый вход</b>
      <G3>
        {([["newbie", "Новичок"], ["master", "Мастер"], ["brigadier", "Бригадир"]] as const).map(([k, l]) => (
          <Tile key={k} t={l} on={current === k} onClick={() => onPick(k)} />
        ))}
      </G3>
    </div>
  );
}

export function useDemoLogin() {
  const { reload, toast } = useStore();
  const router = useRouter();
  return async (role: string) => {
    const r = await post("/api/auth", { op: "demo", role });
    if (!r.ok) { toast(r.data.error); return false; }
    const snap = await reload();
    if (role === "newbie" && snap && !snap.me.onboardingDone) router.replace("/master/onboarding?v=invite");
    else router.replace(snap && !snap.me.onboardingDone ? "/master/shift" : "/master");
    return true;
  };
}

export function Login() {
  const { reload, state, snap, toast } = useStore();
  const router = useRouter();
  const q = useSearchParams();
  const invite = q.get("invite");
  const demoLogin = useDemoLogin();
  const [switching, setSwitching] = useState(false);
  const demo = async (r: string) => { setSwitching(true); try { if (!(await demoLogin(r))) setSwitching(false); } catch { setSwitching(false); toast("Нет связи с сервером"); } };
  const [info, setInfo] = useState<Info | null>(null);
  const [num, setNum] = useState("");
  const [pend, setPend] = useState<Pending | null>(null);
  const [closed, setClosed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Info>("/api/auth" + (invite ? "?invite=" + encodeURIComponent(invite) : "")).then((r) => r.ok && setInfo(r.data)).catch(() => {});
  }, [invite]);

  useEffect(() => {
    if (state === "ready" && snap && !invite && !switching) router.replace(snap.me.onboardingDone ? "/master" : "/master/shift");
  }, [state, snap, invite, router, switching]);

  // После первого успешного подтверждения опрос останавливается, а запоздавшие ответы (в т.ч. 410) игнорируются.
  const confirmed = useRef(false);
  const pollAbort = useRef<AbortController | null>(null);
  const stopPolling = () => { confirmed.current = true; pollAbort.current?.abort(); };

  const done = async () => {
    stopPolling();
    const sn = await reload();
    router.replace(sn && !sn.me.onboardingDone ? "/master/shift" : "/master");
  };

  useEffect(() => {
    if (!pend) return;
    confirmed.current = false;
    const ac = new AbortController();
    pollAbort.current = ac;
    let busy = false;
    let expiredHits = 0;
    const id = setInterval(async () => {
      if (busy || confirmed.current || ac.signal.aborted) return;
      busy = true;
      const r = await post("/api/auth", { op: "check", token: pend.token }, ac.signal).catch(() => null);
      busy = false;
      if (confirmed.current || ac.signal.aborted) return;
      if (r?.ok && r.data.ok) { stopPolling(); clearInterval(id); done(); return; }
      if (r && r.data.code === "expired") {
        // Одиночный 410 может прийти из-за гонки параллельных запросов, поэтому ждём несколько подряд.
        expiredHits += 1;
        if (expiredHits >= 3 && !confirmed.current) { clearInterval(id); setPend(null); toast(r.data.error); }
        return;
      }
      if (r) expiredHits = 0;
    }, 2500);
    return () => { ac.abort(); clearInterval(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pend]);

  useEffect(() => {
    if (pend || closed) return;
    const h = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) setNum((v) => (v + e.key).slice(0, 9));
      if (e.key === "Backspace") setNum((v) => v.slice(0, -1));
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [pend, closed]);

  const start = async () => {
    setBusy(true);
    try {
      const r = await post<Pending>("/api/auth", { op: "start", phone: num });
      if (r.ok) setPend(r.data);
      else if (r.data.code === "noaccess") setClosed(true);
      else toast(r.data.error);
    } catch { toast("Нет связи с сервером"); } finally { setBusy(false); }
  };

  if (info?.siteOnly) return <Screen><Mark icon="lock" k="mute" /><Hero title="Приложение сейчас выключено" sub="Работа через карточки остановлена. Когда их снова включат, вход заработает." /></Screen>;

  if (invite && info?.invite) {
    const w = info.invite;
    return (
      <Screen foot={<Pri disabled={busy} onClick={async () => {
        setBusy(true);
        const r = await post("/api/auth", { op: "invite", token: invite });
        setBusy(false);
        if (!r.ok) { toast(r.data.error); if (r.data.code === "used") router.replace("/master/login"); return; }
        await reload();
        router.replace("/master/onboarding?v=install");
      }}>Войти</Pri>}>
        <InviteBody id={w.id} first={w.firstName} name={w.name} phone={w.phone} />
      </Screen>
    );
  }

  if (closed) return (
    <Screen foot={<>
      {info?.servicePhone && <Btn icon="phone" href={telHref(info.servicePhone)} sub={showPhone(info.servicePhone)}>Позвонить в сервис</Btn>}
      <Ghost onClick={() => { setClosed(false); setNum(""); }}>Ввести другой номер</Ghost>
    </>}>
      <Mark icon="lock" k="mute" />
      <Hero title="Доступ закрыт" sub="Этот номер не подключён к приложению. Если это ошибка, позвони в сервис." />
    </Screen>
  );

  if (pend) return (
    <Screen foot={<>
      {pend.bot && <Pri icon="tg" onClick={() => window.open(pend.bot!, "_blank")}>Открыть Telegram</Pri>}
      {pend.canTest && <Btn kind={pend.bot ? "sec" : "pri"} onClick={async () => {
        const r = await post("/api/auth", { op: "test", token: pend.token });
        if (r.ok) { stopPolling(); done(); } else toast(r.data.error);
      }} sub="Только в тестовом режиме">Подтвердить тестово</Btn>}
      <Ghost onClick={() => setPend(null)}>Ввести другой номер</Ghost>
    </>}>
      <Head title="Подтверди вход" onBack={() => setPend(null)} />
      <Hero title={<>Подтверждение<br />ждёт в Telegram</>} sub={"Номер " + pend.masked + ". В боте ВиАвто нажми «Это я». На этом телефоне вход больше не спросят."} />
      {!pend.sent && <Note kind="warn" icon="warn">Бот Telegram пока не отправил запрос. {pend.canTest ? "Можно подтвердить вход тестово." : "Обратись к владельцу."}</Note>}
      <div className={s.wait}><i />Ждём подтверждения</div>
    </Screen>
  );

  return (
    <Screen foot={<Pri onClick={start} disabled={num.length < 9 || busy}>Войти</Pri>}>
      <div className={s.brand + " " + s.sm}><Logo s={48} /><div><b>ВиАвто</b><small>Вход для мастера</small></div></div>
      <div className={s.field + " " + s.huge}>
        <div className={s.fl}>Твой номер телефона</div>
        <div className={s.fv} data-testid="phone"><span>{fmtPhone(num)}{num.length < 9 && <span className={s.caret} />}</span></div>
      </div>
      <Keypad onKey={(d) => setNum((v) => (v + d).slice(0, 9))} onDel={() => setNum((v) => v.slice(0, -1))} />
      {info?.testMode && <DemoSwitch onPick={demo} />}
    </Screen>
  );
}

export function InviteBody({ id, first, name, phone }: { id: number; first: string; name: string; phone: string }) {
  return (<>
    <div className={s.brand}><Logo s={64} /><div><b>ВиАвто</b><small>Приложение мастера</small></div></div>
    <Col>
      <Hero title={<>{first},<br />это твоё<br />рабочее место</>} />
      <Row t={name} sub={showPhone(phone)} left={<Avatar id={id} name={name} />} />
    </Col>
    <div className={s.road}>
      {[["Поставить на экран", "Чтобы открывать как обычное приложение"], ["Начать смену", "Часы считаются с первого дня"], ["Пройти обучение", "После него откроются карточки машин"]].map(([a, b], i) => (
        <div key={a}><i>{i + 1}</i><span><b>{a}</b><small>{b}</small></span></div>
      ))}
    </div>
  </>);
}
