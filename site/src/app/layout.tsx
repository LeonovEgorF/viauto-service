import type { Metadata, Viewport } from 'next';
import { JetBrains_Mono, Onest, Oswald } from 'next/font/google';
import '@/styles/globals.css';

const oswald = Oswald({
  subsets: ['cyrillic', 'latin'],
  weight: ['400', '500'],
  variable: '--font-oswald',
  display: 'swap',
});
const onest = Onest({
  subsets: ['cyrillic', 'latin'],
  weight: ['400', '500'],
  variable: '--font-onest',
  display: 'swap',
});
const mono = JetBrains_Mono({
  subsets: ['cyrillic', 'latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
  display: 'swap',
});

const SITE_URL = 'https://viauto.by';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'Шиномонтаж в Минске у ТЦ МОМО, ст. м. Могилёвская | ВиАвто-Сервис',
    template: '%s | ВиАвто-Сервис',
  },
  description:
    'Шиномонтаж у ТЦ МОМО в Минске: комплекс R17 от 80 BYN за 4 колеса, онлайн-запись без очереди, хранение шин с фото, правка дисков. Открыто до 21:00.',
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    locale: 'ru_BY',
    url: SITE_URL,
    siteName: 'ВиАвто-Сервис',
    title: 'Шиномонтаж в Минске у ТЦ МОМО | ВиАвто-Сервис',
    description:
      'Честная смета по строкам, запись на точное время, хранение шин с фото. Ст. м. Могилёвская.',
    images: [
      {
        url: '/img/a-wheel-lift.jpg',
        width: 1200,
        height: 800,
        alt: 'Колесо на подъёмнике в ВиАвто',
      },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: '#0E1012',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className={`${oswald.variable} ${onest.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
