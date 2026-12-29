"use client";
import { Children, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { dayLabel, hm } from "@/lib/time";
import { Icon, type IconName } from "./icons";
import { useMaster, useStore } from "./store";
import { Avatar, Btn, cx, Dot, Mark, Hero, Note, Pri, s, Screen } from "./ui";

export function Tabs({ active }: { active: 0 | 1 | 2 }) {
  const { me, toast } = useMaster();
  const router = useRouter();
  const items: [IconName, string, string][] = [["tire", "Шиномонтаж", "/master"], ["store", "Хранение", "/master/storage"], ["crew", "Смена", "/master/shift"]];
  return (
    <nav className={s.tabs}>
      {items.map(([ic, label, href], i) => {
        const locked = !me.onboardingDone && i < 2;
        return (
          <button type="button" key={href} className={cx(s.tab, i === active && s.on, locked && s.lockd)} aria-current={i === active ? "page" : undefined}
            onClick={() => (locked ? toast("Откроется после обучения") : router.push(href))}>
            <Icon n={locked ? "lock" : ic} s={28} /><span>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}

export function Top({ title, status }: { title?: string; status?: string }) {
  const { me, my, pause, brig, snap } = useMaster();
  const router = useRouter();
  const st = status ?? (pause ? "На паузе" : my ? (brig ? "Бригадир · на смене с " : "На смене с ") + hm(my.start) : brig ? "Бригадир · смена закончена" : "Смена не начата");
  return (
    <div className={s.top}>
      <button type="button" className={s.avb} aria-label="Профиль" onClick={() => me.onboardingDone && router.push("/master/profile")}>
        <Avatar id={me.id} name={me.name} url={me.avatar} size={52} />
      </button>
      <div className={s.tt}><b>{title ?? dayLabel(snap.today)}</b><small><Dot k={pause ? "warn" : my ? "ok" : "off"} />{st}</small></div>
      {my && !pause && <button type="button" className={s.topb} onClick={() => router.push("/master/shift?v=pause")}><Icon n="pause" s={22} />Пауза</button>}
    </div>
  );
}

export function OfflineBanner() {
  const { health, snap } = useStore();
  if (health.online) return null;
  return (
    <div className={s.offline} data-testid="offline">
      <Note kind="warn" icon="wifi"><b>Нет связи с сервером.</b> {snap ? "Показаны данные на " + hm(snap.now) + ". " : ""}Сохранить изменения можно, когда связь вернётся.</Note>
      <div className={s.sync}>
        <div><span>Последняя удачная синхронизация</span><b>{snap ? hm(snap.now) : "нет"}</b></div>
        <div><span>Последняя проверка</span><b className={s.bad}>{health.lastCheck ? hm(health.lastCheck) : ""}, нет ответа</b></div>
        <small>Проверяем сами каждые 15 секунд и сразу, когда возвращаешься в приложение.</small>
      </div>
    </div>
  );
}

export function Page({ children, foot, tab, busy }: { children: ReactNode; foot?: ReactNode; tab?: 0 | 1 | 2; busy?: boolean }) {
  const { health, busy: b } = useStore();
  const f = !health.online
    ? <Pri icon="refresh" onClick={() => health.check()} disabled={health.checking}>{health.checking ? "Проверяем…" : "Проверить связь сейчас"}</Pri>
    : foot;
  return (
    <Screen foot={f} tabs={tab !== undefined ? <Tabs active={tab} /> : undefined} busy={busy ?? b}>
      {health.online ? children : (() => { const k = Children.toArray(children); return <>{k[0]}<OfflineBanner />{k.slice(1)}</>; })()}
    </Screen>
  );
}

export function Gate({ children, need = "trained" }: { children: ReactNode; need?: "any" | "trained" }) {
  const { state, snap, reload, health } = useStore();
  const router = useRouter();
  if (state === "siteonly") return <Screen><Mark icon="lock" k="mute" /><Hero title="Приложение сейчас выключено" sub="Работа через карточки остановлена. Когда их снова включат, вход заработает." /></Screen>;
  if (state === "noaccess") return <Screen foot={<Btn onClick={() => router.replace("/master/login")}>Ко входу</Btn>}><Mark icon="lock" k="mute" /><Hero title="Доступ закрыт" sub="Этот номер не подключён к приложению. Если это ошибка, позвони в сервис." /></Screen>;
  if (state === "error") return <Screen foot={<Pri icon="refresh" onClick={async () => { await health.check(); reload(); }}>Проверить связь сейчас</Pri>}><Mark icon="wifi" k="warnm" /><Hero title="Нет связи с сервером" sub="Не получилось загрузить данные." /></Screen>;
  if (!snap) return <div className={s.app}><div className={s.loading}><div className={s.wait}><i />Загружаем</div></div></div>;
  if (need === "trained" && !snap.me.onboardingDone) {
    return <Screen foot={<Pri onClick={() => router.replace("/master/onboarding")}>Перейти к обучению</Pri>}><Mark icon="lock" k="mute" /><Hero title="Сначала обучение" sub="Машины и хранение откроются после обучения." /></Screen>;
  }
  return <>{children}</>;
}

export function Toast() {
  const { toastMsg } = useStore();
  if (!toastMsg) return null;
  return <div className={cx(s.toast, toastMsg.good && s.good)} role="status">{toastMsg.text}</div>;
}
