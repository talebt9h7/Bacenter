'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { LANGUAGE_COOKIE, LANGUAGE_STORAGE_KEY, type AppLanguage, normalizeLanguage } from '@/lib/i18n-store';

type LanguageContextValue = {
  language: AppLanguage;
  setLanguage: (language: AppLanguage) => void;
  isArabic: boolean;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ initialLanguage, children }: { initialLanguage: AppLanguage; children: ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>(initialLanguage);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    document.cookie = `${LANGUAGE_COOKIE}=${language}; Path=/; Max-Age=31536000; SameSite=Lax`;
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  }, [language]);

  const setLanguage = useCallback((next: AppLanguage) => {
    setLanguageState(normalizeLanguage(next));
  }, []);

  const value = useMemo(() => ({ language, setLanguage, isArabic: language === 'ar' }), [language, setLanguage]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

// Used if a component renders outside the provider (seen in rare error/recovery renders of the home page):
// fall back to the page's own language instead of crashing the page.
const fallbackSetLanguage = (next: AppLanguage) => {
  if (typeof document === 'undefined') return;
  document.cookie = `${LANGUAGE_COOKIE}=${normalizeLanguage(next)}; Path=/; Max-Age=31536000; SameSite=Lax`;
  window.location.reload();
};
function fallbackContext(): LanguageContextValue {
  const language = normalizeLanguage(typeof document !== 'undefined' ? document.documentElement.lang : 'ar');
  return { language, setLanguage: fallbackSetLanguage, isArabic: language === 'ar' };
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    if (process.env.NODE_ENV !== 'production') console.warn('useLanguage used outside LanguageProvider');
    return fallbackContext();
  }
  return context;
}
