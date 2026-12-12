'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import {
  Activity,
  CalendarRange,
  ClipboardList,
  Database,
  Globe,
  Moon,
  Sun,
  Upload,
  UserCog,
} from 'lucide-react';
import { useApp } from '@/components/app-context';
import { useLocale } from '@/components/locale-provider';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  {
    href: '/today/',
    match: ['/', '/today', '/today/'],
    labelZh: '今日状态',
    labelEn: 'Today',
    shortZh: '今日',
    shortEn: 'Today',
    icon: Activity,
  },
  {
    href: '/fitness/',
    match: ['/fitness', '/fitness/'],
    labelZh: '体能趋势',
    labelEn: 'Fitness',
    shortZh: '趋势',
    shortEn: 'Fitness',
    icon: CalendarRange,
  },
  {
    href: '/plan/',
    match: ['/plan', '/plan/'],
    labelZh: '训练计划',
    labelEn: 'Plan',
    shortZh: '计划',
    shortEn: 'Plan',
    icon: ClipboardList,
  },
  {
    href: '/activities/',
    match: ['/activities', '/activities/'],
    labelZh: '记录与导入',
    labelEn: 'Activities',
    shortZh: '记录',
    shortEn: 'Logs',
    icon: Database,
  },
  {
    href: '/profile/',
    match: ['/profile', '/profile/'],
    labelZh: '档案与设置',
    labelEn: 'Settings',
    shortZh: '设置',
    shortEn: 'Settings',
    icon: UserCog,
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const { namespace, setNamespace, importReport } = useApp();
  const { isEn, toggleLocale, tr } = useLocale();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted ? resolvedTheme === 'dark' : true;

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Fixed Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[232px] lg:shrink-0 lg:fixed lg:inset-y-0 lg:left-0 bg-[var(--bg-surface)] border-r border-[var(--border-subtle)] z-30">
        <div className="h-14 px-5 flex items-center justify-between border-b border-[var(--border-subtle)]">
          <Link href="/today/" className="flex items-center gap-2.5 group">
            <span className="px-2.5 py-1 rounded-lg bg-[var(--accent-brand)] text-white font-bold text-sm tracking-tight leading-none">
              Forma
            </span>
            <div className="leading-tight">
              <div className="text-xs font-semibold text-[var(--text-secondary)]">training</div>
              <div className="text-[10px] text-[var(--text-muted)]">
                {tr('本地隐私版', 'Local-First')}
              </div>
            </div>
          </Link>
        </div>

        {/* Mode Switcher */}
        <div className="p-3 border-b border-[var(--border-subtle)]">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[var(--bg-elevated)] text-xs font-medium">
            <button
              type="button"
              onClick={() => setNamespace('demo')}
              className={cn(
                'py-1.5 rounded-md transition-colors cursor-pointer',
                namespace === 'demo'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              {tr('示例数据', 'Demo')}
            </button>
            <button
              type="button"
              onClick={() => setNamespace('personal')}
              className={cn(
                'py-1.5 rounded-md transition-colors cursor-pointer',
                namespace === 'personal'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              {tr('我的数据', 'My Data')}
            </button>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = item.match.includes(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
                  active
                    ? 'bg-[var(--accent-fitness)]/12 text-[var(--accent-fitness)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                )}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{isEn ? item.labelEn : item.labelZh}</span>
              </Link>
            );
          })}
        </nav>

        {/* Bottom Actions */}
        <div className="p-3 border-t border-[var(--border-subtle)] space-y-2">
          <Link
            href="/activities/"
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-[var(--accent-brand)] hover:opacity-90 text-white text-xs font-semibold transition-opacity"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{tr('导入穿戴数据', 'Import Watch Data')}</span>
          </Link>
          <div className="flex items-center justify-between px-1 pt-1 text-[11px] text-[var(--text-muted)]">
            <span>{tr('本地存储 · 零上传', 'Local · Zero Upload')}</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label={tr('切换语言', 'Switch language')}
                onClick={toggleLocale}
                className="px-1.5 py-1 rounded-md hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer font-semibold text-[11px]"
                title={tr('Switch to English', '切换为中文')}
              >
                {isEn ? '中文' : 'EN'}
              </button>
              <button
                type="button"
                aria-label={tr('切换深浅色主题', 'Toggle dark/light theme')}
                onClick={() => setTheme(isDark ? 'light' : 'dark')}
                className="p-1.5 rounded-md hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                title={
                  isDark
                    ? tr('切换到浅色模式', 'Switch to Light Mode')
                    : tr('切换到暗色模式', 'Switch to Dark Mode')
                }
              >
                {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-[232px] flex flex-col min-w-0">
        {/* Top Utility Bar */}
        <header className="sticky top-0 z-20 h-14 bg-[var(--bg-surface)]/90 backdrop-blur border-b border-[var(--border-subtle)] px-4 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link href="/today/" className="lg:hidden flex items-center gap-2 shrink-0">
              <span className="px-2.5 py-1 rounded-lg bg-[var(--accent-brand)] text-white font-bold text-sm tracking-tight leading-none">
                Forma
              </span>
            </Link>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium shrink-0',
                namespace === 'demo'
                  ? 'bg-amber-500/12 text-amber-500'
                  : 'bg-emerald-500/12 text-emerald-500'
              )}
            >
              <span
                className={cn(
                  'w-1.5 h-1.5 rounded-full',
                  namespace === 'demo' ? 'bg-amber-500' : 'bg-emerald-500'
                )}
              />
              {namespace === 'demo' ? tr('示例数据', 'Demo Data') : tr('我的数据', 'My Data')}
            </span>
            {importReport && (
              <span className="hidden sm:inline-block text-xs text-[var(--text-muted)] truncate tabular-nums">
                {importReport.dateRange.start} → {importReport.dateRange.end}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Mobile quick namespace toggle */}
            <button
              type="button"
              onClick={() => setNamespace(namespace === 'demo' ? 'personal' : 'demo')}
              className="lg:hidden px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[var(--bg-elevated)] text-[var(--text-secondary)] cursor-pointer"
            >
              {namespace === 'demo' ? tr('切个人', 'My Data') : tr('切示例', 'Demo')}
            </button>
            <button
              type="button"
              onClick={toggleLocale}
              aria-label={tr('切换语言', 'Switch language')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[var(--bg-elevated)] hover:bg-[var(--border-subtle)] text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{isEn ? '中文' : 'EN'}</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
              aria-label={tr('切换深浅色主题', 'Toggle dark/light theme')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[var(--bg-elevated)] hover:bg-[var(--border-subtle)] text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">
                {isDark ? tr('浅色', 'Light') : tr('暗色', 'Dark')}
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1380px] mx-auto px-4 lg:px-6 py-5 pb-24 lg:pb-8 min-w-0">
          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom 5-Tab Navigation Bar */}
      <nav
        aria-label={tr('移动端主导航', 'Mobile navigation')}
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-[var(--bg-surface)]/95 backdrop-blur border-t border-[var(--border-subtle)] grid grid-cols-5"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = item.match.includes(pathname);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors',
                active ? 'text-[var(--accent-fitness)]' : 'text-[var(--text-muted)]'
              )}
            >
              <Icon className="w-4 h-4" />
              <span>{isEn ? item.shortEn : item.shortZh}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
