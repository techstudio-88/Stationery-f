import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  manifest: '/manifest.json',
  appleWebApp: { capable: true, title: 'KalamKosh', statusBarStyle: 'black-translucent' },
  title: 'KalamKosh · Stationery Business OS',
  description:
    'Complete stationery shop management — billing, stock, purchases, udhaar, staff, reports. Hindi · English · Hinglish.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#4f46e5',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}