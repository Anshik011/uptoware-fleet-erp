import type { Metadata } from 'next';
import './globals.css';
import { BrandingProvider } from '@/context/BrandingContext';
import { AuthProvider } from '@/context/AuthContext';
import { MineProvider } from '@/context/MineContext';
import { InstallAppBanner } from '@/components/layout/InstallAppBanner';
import { branding } from '@/config/branding';

export const metadata: Metadata = {
  title: `${branding.name} | Enterprise Operations Portal`,
  description: `${branding.company} - Commercial fleet operations, statutory compliance and dispatch management.`,
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Uptoware Fleet ERP',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: [
      { url: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
      { url: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/favicon.ico', sizes: 'any' },
    ],
    shortcut: '/pwa-512x512.png',
    apple: '/pwa-192x192.png',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="h-full bg-slate-900">
      <body className="min-h-full antialiased bg-slate-900 text-slate-900">
        <BrandingProvider>
          <AuthProvider>
            <MineProvider>
              <InstallAppBanner />
              {children}
            </MineProvider>
          </AuthProvider>
        </BrandingProvider>
      </body>
    </html>
  );
}
