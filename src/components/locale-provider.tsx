'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { SPORT_MAP, type SportId } from '@/types/health';

export type Locale = 'zh' | 'en';

const STORAGE_KEY = 'forma_locale_v1';

interface LocaleContextValue {
  locale: Locale;
  isEn: boolean;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
  tr: (zh: string, en: string) => string;
  sportLabel: (sportId: SportId | string) => string;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>('zh');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'zh') {
        setLocaleState(saved);
        document.documentElement.lang = saved === 'en' ? 'en' : 'zh-CN';
        return;
      }
      const navLang = (navigator.language || '').toLowerCase();
      const detected: Locale = navLang.startsWith('zh') ? 'zh' : 'en';
      setLocaleState(detected);
      document.documentElement.lang = detected === 'en' ? 'en' : 'zh-CN';
    } catch {
      // keep default 'zh'
    }
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage quota errors
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = next === 'en' ? 'en' : 'zh-CN';
    }
  }, []);

  const toggleLocale = useCallback(() => {
    setLocale(locale === 'zh' ? 'en' : 'zh');
  }, [locale, setLocale]);

  const tr = useCallback(
    (zh: string, en: string) => (locale === 'en' ? en : zh),
    [locale]
  );

  const sportLabel = useCallback(
    (sportId: SportId | string) => {
      const sp = SPORT_MAP[sportId as SportId] ?? SPORT_MAP.other;
      return locale === 'en' ? sp.nameEn : sp.nameZh;
    },
    [locale]
  );

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      isEn: locale === 'en',
      setLocale,
      toggleLocale,
      tr,
      sportLabel,
    }),
    [locale, setLocale, toggleLocale, tr, sportLabel]
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error('useLocale must be used inside LocaleProvider');
  return ctx;
}
