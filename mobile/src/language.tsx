import { File, Paths } from 'expo-file-system';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import categories from '../../shared/categories.json';

export type Language = 'mk' | 'en';

type LanguageValue = {
  language: Language;
  setLanguage: (language: Language) => void;
  text: (mk: string, en: string) => string;
};

const LanguageContext = createContext<LanguageValue | undefined>(undefined);
const preferenceFile = () => new File(Paths.document, 'language.txt');

const categoryNames: Record<string, [string, string]> = Object.fromEntries(
  [...categories.categories, categories.unknown].map(category => [
    category.id,
    [category.label_mk, category.label_en] as [string, string],
  ]),
);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>('mk');

  useEffect(() => {
    const file = preferenceFile();
    if (!file.exists) return;
    file.text().then(value => {
      if (value === 'mk' || value === 'en') setLanguage(value);
    }).catch(() => undefined);
  }, []);

  const chooseLanguage = useCallback((next: Language) => {
    setLanguage(next);
    try { preferenceFile().write(next); } catch { /* The current session still uses the selection. */ }
  }, []);

  const value = useMemo<LanguageValue>(() => ({
    language,
    setLanguage: chooseLanguage,
    text: (mk, en) => language === 'mk' ? mk : en,
  }), [chooseLanguage, language]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error('useLanguage must be used inside LanguageProvider');
  return context;
}

export function categoryName(category: string, language: Language) {
  const names = categoryNames[category] ?? categoryNames.other;
  return names[language === 'mk' ? 0 : 1];
}
