import type { CarType } from "@/lib/types";

const ICONS = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  phone: '<path d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 006 6l1.5-2 4 1.5v3a2 2 0 01-2 2A16 16 0 014.5 5.5a2 2 0 012-2z"/>',
  tire: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.5"/>',
  store: '<path d="M4 9h16M4 9l1.5-4.5h13L20 9v10.5H4z"/><path d="M9.5 19.5v-5h5v5"/>',
  crew: '<circle cx="9" cy="8.5" r="3.3"/><path d="M3 19.5c.6-3.6 3-5.3 6-5.3s5.4 1.7 6 5.3"/><path d="M15.5 5.5a3.2 3.2 0 010 6M17.5 14.6c2 .7 3 2.4 3.5 4.9"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 017 0v2.5"/>',
  pause: '<path d="M9 6v12M15 6v12"/>',
  play: '<path d="M8 5.5l11 6.5-11 6.5z"/>',
  pin: '<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0113 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  cam: '<path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z"/><circle cx="12" cy="13" r="3.3"/>',
  tg: '<path d="M3.5 11.5l16.5-7-3 15-5-4-3 3v-4.5l8-6.5-10 5.5z"/>',
  del: '<path d="M9 6h11v12H9l-5.5-6z"/><path d="M12 9.5l5 5M17 9.5l-5 5"/>',
  warn: '<path d="M12 4l9 15.5H3z"/><path d="M12 10v4M12 17h.01"/>',
  wifi: '<path d="M3 9a13 13 0 0118 0M6.5 12.8a8 8 0 0111 0M10 16.5a3 3 0 014 0M4 4l16 16"/>',
  cal: '<rect x="4" y="5.5" width="16" height="14" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M15.5 15.5L20 20"/>',
  help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.7 9.5a2.4 2.4 0 014.6.8c0 1.7-2.3 2-2.3 3.7M12 17h.01"/>',
  share: '<path d="M12 15V4M8 8l4-4 4 4M6 12v8h12v-8"/>',
  dots: '<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="4"/>',
  vdots: '<path d="M12 6h.01M12 12h.01M12 18h.01" stroke-width="4"/>',
  refresh: '<path d="M20 12a8 8 0 11-2.4-5.7M20 4v5h-5"/>',
  home: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.8 8.2l-2.3 5.3-5.3 2.3 2.3-5.3z" fill="currentColor" stroke="none"/>',
  image: '<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M5 18l5-5 3 3 2-2 4 4"/>',
  tool: '<path d="M14.5 6.5a4 4 0 00-5.3 5.3L4 17l3 3 5.2-5.2a4 4 0 005.3-5.3l-2.5 2.5-2.5-.5-.5-2.5z"/>',
  out: '<path d="M14 5h5v14h-5M10 8l-4 4 4 4M6 12h10"/>',
  user: '<circle cx="12" cy="8.5" r="3.8"/><path d="M5 20c.8-4 3.6-6 7-6s6.2 2 7 6"/>',
} as const;
export type IconName = keyof typeof ICONS;

export function Icon({ n, s = 24, className }: { n: IconName; s?: number; className?: string }) {
  return <svg className={className} width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flex: "none" }} dangerouslySetInnerHTML={{ __html: ICONS[n] }} />;
}

const CARS: Record<CarType, string> = {
  "Легковая": '<path d="M3 16v-3.5l3-1.2 3-4.3h7.5l3.5 4.3 4 1V16z"/><circle cx="8.5" cy="16.5" r="2.2"/><circle cx="19" cy="16.5" r="2.2"/>',
  "Кроссовер": '<path d="M3 16v-4.5l2.5-1 2.5-4.5h10l2.5 4.5 3.5 1V16z"/><circle cx="8.5" cy="16.5" r="2.3"/><circle cx="19" cy="16.5" r="2.3"/>',
  "Внедорожник": '<path d="M3.5 15.5V6h13l2 4.5 5.5.8v4.2z"/><path d="M4 10.5h14.5"/><circle cx="8.5" cy="16.3" r="2.6"/><circle cx="19" cy="16.3" r="2.6"/>',
  "Микроавтобус": '<path d="M3 16V5.5h15.5l4 5.5h1.5v5z"/><path d="M3.5 10.5h18.5M9 5.5v5M14 5.5v5"/><circle cx="8" cy="16.5" r="2.2"/><circle cx="19.5" cy="16.5" r="2.2"/>',
};
export function CarIcon({ t, s = 40 }: { t: CarType; s?: number }) {
  return <svg width={s} height={Math.round((s * 24) / 27)} viewBox="0 0 27 22" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" aria-hidden style={{ flex: "none" }} dangerouslySetInnerHTML={{ __html: CARS[t] }} />;
}
export function Logo({ s = 64 }: { s?: number }) {
  return (
    <svg width={s} height={s} viewBox="0 0 64 64" aria-hidden style={{ flex: "none" }}>
      <rect width="64" height="64" rx="16" fill="#1b1f24" />
      <circle cx="32" cy="32" r="18" fill="none" stroke="#f5b400" strokeWidth="6" strokeDasharray="9 3.6" />
      <circle cx="32" cy="32" r="7" fill="#f5b400" />
    </svg>
  );
}
