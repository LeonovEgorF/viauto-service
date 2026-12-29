import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { PwaBoot } from "@/components/PwaBoot";

const onest = localFont({ src: "../fonts/Onest.ttf", variable: "--font-onest", weight: "100 900", display: "swap" });
const oswald = localFont({ src: "../fonts/Oswald.ttf", variable: "--font-oswald", weight: "200 700", display: "swap" });

export const metadata: Metadata = {
  title: "ВиАвто: мастер",
  description: "Приложение мастера ВиАвто-Сервис",
  manifest: "/manifest.webmanifest",
  applicationName: "ВиАвто",
  appleWebApp: { capable: true, title: "ВиАвто", statusBarStyle: "black-translucent" },
  icons: { icon: [{ url: "/icon-192.png", sizes: "192x192", type: "image/png" }], apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }] },
  other: { "apple-mobile-web-app-capable": "yes", "mobile-web-app-capable": "yes" },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0e1012", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className={onest.variable + " " + oswald.variable}>
      <body>{children}<PwaBoot /></body>
    </html>
  );
}
