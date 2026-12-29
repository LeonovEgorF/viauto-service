/** Простые контурные иконки админки, без внешних библиотек. */
import type { ReactNode } from 'react';

const paths: Record<string, ReactNode> = {
  segodnya: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none" />
    </>
  ),
  smeny: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  grafik: (
    <>
      <rect x="4" y="5" width="16" height="15" rx="2.5" />
      <path d="M4 10h16M9 3v4M15 3v4" />
    </>
  ),
  brigady: (
    <>
      <circle cx="9" cy="9" r="3" />
      <path d="M3.5 19c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5" />
      <path d="M15.5 6.5a3 3 0 0 1 0 5.5M17.5 14.8c1.7.6 2.7 2 3 4.2" />
    </>
  ),
  kassa: (
    <>
      <rect x="3.5" y="6" width="17" height="12" rx="2.5" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M6.5 12h.01M17.5 12h.01" />
    </>
  ),
  metriki: (
    <>
      <path d="M4 20h16" />
      <path d="M7 16v-5M12 16V6M17 16v-8" />
    </>
  ),
  hranenie: (
    <>
      <path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5z" />
      <path d="M4 8.5 12 13l8-4.5M12 13v7" />
    </>
  ),
  nepoladki: (
    <>
      <path d="M12 4 3.5 19h17z" />
      <path d="M12 10v4M12 16.5h.01" />
    </>
  ),
  klienty: (
    <>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 20c.8-3.6 3.5-5.5 7-5.5s6.2 1.9 7 5.5" />
    </>
  ),
  promo: (
    <>
      <path d="M4 12.5V5.5A1.5 1.5 0 0 1 5.5 4h7l7.5 7.5-8 8z" />
      <circle cx="8.5" cy="8.5" r="1.3" />
    </>
  ),
  nastroyki: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M6 18l1.6-1.6M16.4 7.6 18 6" />
    </>
  ),
  site: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M4 12h16" />
      <path d="M12 4a12 12 0 0 1 0 16M12 4a12 12 0 0 0 0 16" />
    </>
  ),
  price: (
    <>
      <path d="M4 8.5V5.5A1.5 1.5 0 0 1 5.5 4h7l7.5 7.5-8 8z" />
      <circle cx="8.5" cy="8.5" r="1.3" />
    </>
  ),
  extras: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v8M8 12h8" />
    </>
  ),
  external: (
    <>
      <path d="M14 5h5v5" />
      <path d="M19 5 11 13" />
      <path d="M17 13.5V18a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 5 18V9A1.5 1.5 0 0 1 6.5 7.5H11" />
    </>
  ),
  sidebarCollapse: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M9.5 4.5v15" />
      <path d="M15.5 9.5 13 12l2.5 2.5" />
    </>
  ),
  sidebarExpand: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M9.5 4.5v15" />
      <path d="M13.5 9.5 16 12l-2.5 2.5" />
    </>
  ),
  logout: (
    <>
      <path d="M9 20H5.5A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4H9" />
      <path d="M15 16l4-4-4-4" />
      <path d="M19 12H9.5" />
    </>
  ),
  eshche: (
    <>
      <path d="M5 7h14M5 12h14M5 17h14" />
    </>
  ),
  composeManual: (
    <>
      <circle cx="9" cy="8.5" r="2.8" />
      <path d="M4.2 18c.5-2.6 2.4-4 4.8-4s4.3 1.4 4.8 4" />
      <path d="M15.2 7.2h4.2M17.3 5.1v4.2" />
      <path d="M14.8 14.2h5" />
    </>
  ),
  stoOff: (
    <>
      <rect x="4" y="5.5" width="16" height="14" rx="2.2" />
      <path d="M4 10h16M9 3.8v3.4M15 3.8v3.4" />
      <path d="M8.2 14.2 15.8 10.2" />
    </>
  ),
};

export function AdminIcon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name] ?? paths.segodnya}
    </svg>
  );
}
