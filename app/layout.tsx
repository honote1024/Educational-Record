import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'マナビノート | 個別指導記録',
  description: '生徒ごとの指導内容と学習の進みを、オフラインでも記録できるアプリ。',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icon.svg', apple: '/icon.svg' },
  appleWebApp: { capable: true, title: 'マナビノート', statusBarStyle: 'black-translucent' },
};

export const viewport: Viewport = { themeColor: '#24332c', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ja"><body>{children}</body></html>;
}
