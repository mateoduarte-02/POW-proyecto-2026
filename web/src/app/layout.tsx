import type { Metadata, Viewport } from 'next';
import { AuthProvider } from '@/contexts/auth';
import { ThemeProvider } from '@/contexts/theme';
import { ToastProvider } from '@/contexts/toast';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Convenios UNLPam', template: '%s · Convenios UNLPam' },
  description: 'Registro y seguimiento de convenios institucionales de la Universidad Nacional de La Pampa.',
  robots: { index: false, follow: false }, // sistema interno: no indexar
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // Modo claro por defecto; ThemeProvider aplica el oscuro solo si se eligió.
    <html lang="es" data-theme="light" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&display=swap" rel="stylesheet" />
        <style>{`:root{--font-sans:'IBM Plex Sans';--font-mono:'IBM Plex Mono'}`}</style>
      </head>
      <body>
        <ThemeProvider>
          <ToastProvider>
            <AuthProvider>{children}</AuthProvider>
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
