"use client";
import type { ReactNode } from "react";
import s from "./ui.module.css";
import { CarIcon, Icon, type IconName } from "./icons";
import { money } from "@/lib/pricing";
import { CAR_TYPES, RADII, type CarType } from "@/lib/types";

export { s };
export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");

export function Screen({ children, foot, tabs, busy }: { children: ReactNode; foot?: ReactNode; tabs?: ReactNode; busy?: boolean }) {
  return (
    <div className={s.app} data-screen>
      <main className={cx(s.body, busy && s.busy)}>{children}</main>
      {(foot || tabs) && (
        <div className={s.dock}>
          {foot && <div className={s.foot}>{foot}</div>}
          {tabs}
        </div>
      )}
    </div>
  );
}

type BtnKind = "pri" | "sec" | "ghost" | "red" | "redo" | "dis";
export function Btn({ children, kind = "sec", icon, sub, onClick, disabled, href, testId }: {
  children: ReactNode; kind?: BtnKind; icon?: IconName; sub?: ReactNode; onClick?: () => void; disabled?: boolean; href?: string; testId?: string;
}) {
  const inner = (<>{icon && <Icon n={icon} />}<span>{children}{sub && <small>{sub}</small>}</span></>);
  const cls = cx(s.btn, s[kind]);
  if (href) return <a className={cls} href={href} data-btn={kind} data-testid={testId}>{inner}</a>;
  return <button type="button" className={cls} onClick={onClick} disabled={disabled} data-btn={kind} data-testid={testId}>{inner}</button>;
}
export const Pri = (p: Omit<Parameters<typeof Btn>[0], "kind">) => <Btn {...p} kind="pri" />;
export const Ghost = (p: Omit<Parameters<typeof Btn>[0], "kind">) => <Btn {...p} kind="ghost" />;

export function Head({ title, sub, onBack, right }: { title: ReactNode; sub?: ReactNode; onBack?: () => void; right?: ReactNode }) {
  return (
    <div className={s.head}>
      {onBack && <button type="button" className={s.hb} onClick={onBack} aria-label="Назад"><Icon n="back" s={28} /></button>}
      <div className={s.ht}><div className={s.htt}>{title}</div>{sub && <div className={s.hs}>{sub}</div>}</div>
      {right}
    </div>
  );
}
export const Hero = ({ title, sub, sm }: { title: ReactNode; sub?: ReactNode; sm?: boolean }) => (
  <div className={cx(s.hero, sm && s.sm)}><h2>{title}</h2>{sub && <p>{sub}</p>}</div>
);
export const Lbl = ({ children, right }: { children: ReactNode; right?: ReactNode }) => <div className={s.lbl}><span>{children}</span><span>{right}</span></div>;
export const Col = ({ children, sm, faded }: { children: ReactNode; sm?: boolean; faded?: boolean }) => <div className={cx(s.col, sm && s.sm, faded && s.faded)}>{children}</div>;
export const G2 = ({ children }: { children: ReactNode }) => <div className={s.g2}>{children}</div>;
export const G3 = ({ children }: { children: ReactNode }) => <div className={s.g3}>{children}</div>;

export function Tile({ t, sub, on, cls, icon, onClick, disabled }: { t: ReactNode; sub?: ReactNode; on?: boolean; cls?: string; icon?: IconName; onClick?: () => void; disabled?: boolean }) {
  const extra = (cls ?? "").split(" ").filter(Boolean).map((c) => s[c]);
  return (
    <button type="button" className={cx(s.tile, on && s.on, ...extra)} onClick={onClick} disabled={disabled} aria-pressed={on}>
      {icon && <Icon n={icon} s={28} className={s.ic} />}
      <b>{t}</b>{sub && <small>{sub}</small>}
    </button>
  );
}

export function Row({ t, sub, icon, left, right, onClick, cls, chev = true }: { t: ReactNode; sub?: ReactNode; icon?: IconName; left?: ReactNode; right?: ReactNode; onClick?: () => void; cls?: string; chev?: boolean }) {
  const inner = (<>
    {left ?? (icon && <span className={s.ri}><Icon n={icon} s={26} /></span>)}
    <span className={s.rt}><b>{t}</b>{sub && <small>{sub}</small>}</span>
    {right && <span className={s.rr}>{right}</span>}
    {onClick && chev && <Icon n="next" s={22} className={s.chev} />}
  </>);
  const c = cx(s.row, cls && s[cls]);
  return onClick ? <button type="button" className={c} onClick={onClick}>{inner}</button> : <div className={c}>{inner}</div>;
}

export const Note = ({ children, kind = "", icon }: { children: ReactNode; kind?: "" | "warn" | "bad" | "good" | "info"; icon?: IconName }) => (
  <div className={cx(s.note, kind && s[kind])} role={kind === "bad" ? "alert" : undefined}>{icon && <Icon n={icon} />}<div>{children}</div></div>
);

export function Field({ label, value, onChange, ph, type = "text", mode, max }: { label: string; value: string; onChange: (v: string) => void; ph?: string; type?: string; mode?: "text" | "tel" | "numeric" | "decimal"; max?: number }) {
  return (
    <label className={s.field} style={{ display: "block" }}>
      <div className={s.fl}>{label}</div>
      <input className={s.input} value={value} onChange={(e) => onChange(e.target.value)} placeholder={ph} type={type} inputMode={mode} maxLength={max ?? 120} />
    </label>
  );
}

export const Rad = ({ r }: { r: number }) => <span className={s.rad}><i>R</i>{r}</span>;
export function RadGrid({ value, onChange }: { value: number | null; onChange: (r: number) => void }) {
  return (
    <div className={s.rg} role="group" aria-label="Радиус">
      {RADII.map((r) => <button type="button" key={r} className={cx(s.rc, value === r && s.on)} onClick={() => onChange(r)} aria-pressed={value === r}><i>R</i>{r}</button>)}
    </div>
  );
}
export function CarGrid({ value, onChange, price }: { value: CarType | null; onChange: (t: CarType) => void; price?: (t: CarType) => number }) {
  return (
    <div className={s.g2} role="group" aria-label="Тип машины">
      {CAR_TYPES.map((t) => (
        <button type="button" key={t} className={cx(s.ctile, value === t && s.on)} onClick={() => onChange(t)} aria-pressed={value === t}>
          <CarIcon t={t} s={46} /><b>{t}</b>{price && <small>{money(price(t))} BYN</small>}
        </button>
      ))}
    </div>
  );
}

export function Avatar({ id, name, url, size = 56 }: { id: number; name: string; url?: string | null; size?: number }) {
  const ini = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return (
    <span className={cx(s.av, s["c" + (((id - 1) % 6) + 1)])} style={{ width: size, height: size, fontSize: Math.max(14, Math.round(size * 0.36)) }}>
      {url ? <img src={url} alt="" /> : ini}
    </span>
  );
}
export const Dot = ({ k = "ok" }: { k?: "ok" | "off" | "warn" }) => <i className={cx(s.dot, s[k])} />;

export function Person({ e, status, right, cls, role, onClick }: { e: { id: number; name: string; avatar?: string | null }; status: ReactNode; right?: ReactNode; cls?: string; role?: string; onClick?: () => void }) {
  const inner = (<>
    <Avatar id={e.id} name={e.name} url={e.avatar} size={58} />
    <span className={s.rt}><b>{e.name}</b>{role && <em>{role}</em>}<small>{status}</small></span>
    {right}
  </>);
  const c = cx(s.person, cls && s[cls]);
  return onClick ? <button type="button" className={c} onClick={onClick}>{inner}</button> : <div className={c}>{inner}</div>;
}

export function Keypad({ onKey, onDel, lite = true }: { onKey: (d: string) => void; onDel: () => void; lite?: boolean }) {
  return (
    <div className={cx(s.kb, lite && s.lite)} data-testid="keypad">
      {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => <button type="button" key={d} className={s.key} onClick={() => onKey(d)}>{d}</button>)}
      <div className={cx(s.key, s.blank)} />
      <button type="button" className={s.key} onClick={() => onKey("0")}>0</button>
      <button type="button" className={cx(s.key, s.blank)} onClick={onDel} aria-label="Стереть"><Icon n="del" s={30} /></button>
    </div>
  );
}

export function Seg<T extends string | number>({ items, value, onChange }: { items: [T, ReactNode][]; value: T; onChange: (v: T) => void }) {
  return (
    <div className={s.seg} role="tablist">
      {items.map(([k, l]) => <button type="button" role="tab" aria-selected={k === value} key={String(k)} className={cx(k === value && s.on)} onClick={() => onChange(k)}>{l}</button>)}
    </div>
  );
}
export const Steps = ({ i, n, label }: { i: number; n: number; label?: string }) => (
  <div className={s.steps}><div className={s.sbars}>{Array.from({ length: n }, (_, j) => <i key={j} className={cx(j < i && s.on)} />)}</div><span>{label ?? "Шаг " + i + " из " + n}</span></div>
);
export const Total = ({ label, value, old }: { label: ReactNode; value: number; old?: number }) => (
  <div className={s.total}><span>{label}</span><b>{old != null && old !== value && <s>{money(old)}</s>}{money(value)}<em>BYN</em></b></div>
);
export const Stepper = ({ value, unit, onMinus, onPlus }: { value: ReactNode; unit?: string; onMinus: () => void; onPlus: () => void }) => (
  <div className={s.stepper}>
    <button type="button" className={s.sb} onClick={onMinus} aria-label="Меньше"><Icon n="minus" s={28} /></button>
    <div className={s.sv}>{value}{unit && <small>{unit}</small>}</div>
    <button type="button" className={s.sb} onClick={onPlus} aria-label="Больше"><Icon n="plus" s={28} /></button>
  </div>
);
export const Check = ({ t, sub, on, onClick }: { t: ReactNode; sub?: ReactNode; on: boolean; onClick: () => void }) => (
  <button type="button" className={cx(s.chk, on && s.on)} onClick={onClick} role="checkbox" aria-checked={on}>
    <span className={s.box}>{on && <Icon n="check" s={22} />}</span>
    <span className={s.rt}><b>{t}</b>{sub && <small>{sub}</small>}</span>
  </button>
);
export const Mark = ({ icon = "check", k }: { icon?: IconName; k?: "mute" | "warnm" }) => <div className={cx(s.donemark, k && s[k])}><Icon n={icon} s={48} /></div>;
export const Stat3 = ({ items }: { items: [ReactNode, ReactNode][] }) => <div className={s.stat3}>{items.map(([a, b], i) => <div key={i}><b>{a}</b><small>{b}</small></div>)}</div>;
export const Empty = ({ icon = "tire", t, sub }: { icon?: IconName; t: string; sub?: string }) => <div className={s.empty}><Icon n={icon} s={56} /><b>{t}</b>{sub && <p>{sub}</p>}</div>;
