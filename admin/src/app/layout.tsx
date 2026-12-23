import type { Metadata, Viewport } from 'next';
import { Onest, Oswald } from 'next/font/google';
import '@/styles/admin-globals.css';
import DisablePinchZoom from '@/components/DisablePinchZoom';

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
  description: 'Админ-панель шиномонтажа ВиАвто-Сервис',
  robots: { index: false, follow: false },
  appleWebApp: {
    capable: true,
    title: 'ВиАвто',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: '/icons/icon-192.png',
    apple: '/icons/apple-touch-icon.png',
  },
};

export const viewport: Viewport = {
  themeColor: '#0f1216',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export const dynamic = 'force-dynamic';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className={[oswald.variable, onest.variable].join(' ')}>
      <body>
        <DisablePinchZoom />
        {children}
      </body>
    </html>
  );
}
