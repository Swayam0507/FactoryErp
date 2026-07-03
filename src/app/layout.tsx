import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { Toaster } from 'sonner';

const font = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-sans' });

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Vaghani Group — ERP',
  description:
    'Production-ready factory attendance, salary, and employee management system.',
  keywords: 'Vaghani Group, ERP, attendance management, salary management, employee management',
  manifest: '/manifest.json',
};

export const viewport = {
  themeColor: '#4f46e5',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${font.variable} font-sans antialiased bg-zinc-50 text-zinc-900`}>
        {children}
        <Toaster
          position="top-right"
          richColors
          closeButton
          toastOptions={{
            duration: 4000,
          }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', function() {
                  navigator.serviceWorker.register('/sw.js');
                });
              }
            `,
          }}
        />
      </body>
    </html>
  );
}
