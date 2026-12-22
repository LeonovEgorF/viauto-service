import type { Metadata, Viewport } from 'next';
import { Onest, Oswald } from 'next/font/google';
import '@/styles/admin-globals.css';

// Шрифты админки подключены отдельно от сайта: смена шрифтов сайта админку не меняет.
const oswald = Oswald({
  subsets: ['cyrillic', 'latin'],
  weight: ['400', '500'],
  variable: '--font-oswald',
  display: 'swap',
});
const onest = Onest({
  subsets: ['cyrillic', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-onest',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Админка | ВиАвто-Сервис',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#0E1012',
  width: 'device-width',
  initialScale: 1,
};

export const dynamic = 'force-dynamic';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className={`${oswald.variable} ${onest.variable}`}>
      <body>{children}</body>
    </html>
  );
}
