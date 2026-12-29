"use client";
import { useEffect, useState, type ReactNode } from "react";
import { detectPlatform, iosVersion, isInAppBrowser, isIosOtherBrowser, type Platform } from "@/lib/pwa";
import { Icon } from "./icons";
import { useInstallPrompt } from "./PwaBoot";
import { Btn, Ghost, Head, Hero, Lbl, Note, Pri, s, Screen, Seg } from "./ui";

function Step({ n, icon, t, sub }: { n: number; icon: ReactNode; t: string; sub: string }) {
  return <div className={s.istep}><i>{n}</i><span className={s.sq}>{icon}</span><span><b>{t}</b><small>{sub}</small></span></div>;
}

export function Install({ onDone, onBack }: { onDone: (later: boolean) => void; onBack?: () => void }) {
  const [pf, setPf] = useState<Platform>("ios");
  const [ua, setUa] = useState("");
  const prompt = useInstallPrompt();
  useEffect(() => {
    const u = navigator.userAgent;
    setUa(u);
    setPf(detectPlatform(u, navigator.maxTouchPoints));
  }, []);
  const finish = (later: boolean) => { localStorage.setItem("viauto.install", later ? "later" : "done"); onDone(later); };
  const inApp = ua && isInAppBrowser(ua);
  const other = ua && isIosOtherBrowser(ua);
  const v = iosVersion(ua);
  const newIos = v != null && v >= 26;

  const seg = <Seg<Platform> items={[["ios", "iPhone (Safari)"], ["android", "Android (Chrome)"]]} value={pf} onChange={setPf} />;

  if (pf === "ios") {
    const steps: [ReactNode, string, string][] = [
      [<Icon key="c" n="compass" s={30} />, "Открой ссылку в Safari", "Если открыл из Telegram, нажми «•••» или компас и выбери «Открыть в Safari»"],
      ...(newIos ? [[<Icon key="d" n="dots" s={30} />, "Нажми «•••» справа внизу", "В компактной панели Safari кнопка «Поделиться» спрятана здесь"] as [ReactNode, string, string]] : []),
      [<Icon key="s" n="share" s={30} />, "Нажми «Поделиться»", newIos ? "Квадрат со стрелкой вверх в открывшемся меню" : "Квадрат со стрелкой вверх, внизу экрана. Если видишь «•••», нажми сначала его"],
      [<Icon key="h" n="home" s={30} />, "Пролистай вниз и нажми «На экран \"Домой\"»", newIos ? "Если пункта нет, нажми «Ещё»" : "В списке действий, который откроется"],
      [<span key="a" className={s.addw}>Добавить</span>, "Нажми «Добавить»", "Справа сверху. Иконка «ВиАвто» появится на экране"],
    ];
    return (
      <Screen foot={<><Pri onClick={() => finish(false)}>Готово</Pri><Ghost onClick={() => finish(true)}>Сделаю позже</Ghost></>}>
        <Head title="На экран телефона" onBack={onBack} />
        {seg}
        {(inApp || other) && <Note kind="warn" icon="warn">Сейчас открыт не Safari. Сначала перейди в Safari, иначе иконку не поставить.</Note>}
        <div className={s.isteps}>{steps.map(([ic, t, sub], i) => <Step key={t} n={i + 1} icon={ic} t={t} sub={sub} />)}</div>
      </Screen>
    );
  }

  const fallback = (
    <div className={s.isteps}>
      <Step n={1} icon={<Icon n="vdots" s={30} />} t="Нажми «⋮» справа сверху" sub="Меню браузера Chrome" />
      <Step n={2} icon={<Icon n="home" s={30} />} t="Выбери «Установить приложение»" sub="Или «Добавить на главный экран»" />
      <Step n={3} icon={<Icon n="check" s={30} />} t="Нажми «Установить»" sub="Иконка «ВиАвто» появится на экране" />
    </div>
  );
  return (
    <Screen foot={<>
      {prompt.available ? <Btn onClick={() => finish(false)}>Готово</Btn> : <Pri onClick={() => finish(false)}>Готово</Pri>}
      <Ghost onClick={() => finish(true)}>Сделаю позже</Ghost>
    </>}>
      <Head title="На экран телефона" onBack={onBack} />
      {seg}
      {inApp && <Note kind="warn" icon="warn">Открой эту ссылку в Chrome: нажми «⋮» и выбери «Открыть в Chrome».</Note>}
      {prompt.available && <>
        <Hero sm title={<>Установи<br />приложение</>} sub="Одна кнопка, и иконка «ВиАвто» появится на экране." />
        <Pri icon="plus" onClick={async () => { if (await prompt.install()) finish(false); }}>Установить приложение</Pri>
        <Lbl>Если кнопка не сработала</Lbl>
      </>}
      {fallback}
    </Screen>
  );
}
