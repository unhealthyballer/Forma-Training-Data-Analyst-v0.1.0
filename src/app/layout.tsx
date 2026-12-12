import type { Metadata } from 'next';
import './globals.css';
import { ThemeProvider } from '@/components/theme-provider';
import { LocaleProvider } from '@/components/locale-provider';
import { AppProvider } from '@/components/app-context';
import { AppShell } from '@/components/layout/app-shell';

export const metadata: Metadata = {
  title: 'Forma-Training — Local-First Athletic Analytics & Training Plan Workbench',
  description:
    'Local-First athletic analytics & scientific training plan workbench for Apple Watch, Garmin, COROS and more.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body>
        <ThemeProvider>
          <LocaleProvider>
            <AppProvider>
              <AppShell>{children}</AppShell>
            </AppProvider>
          </LocaleProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
