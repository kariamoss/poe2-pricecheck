import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from 'react';
import { en, type TranslationKey } from './en.js';
import { fr } from './fr.js';
import {
  DEFAULT_LANGUAGE_SETTING,
  resolveLocale,
  type LanguageSetting,
  type Locale,
} from './resolve.js';

export type { LanguageSetting, Locale, TranslationKey };
export { DEFAULT_LOCALE, DEFAULT_LANGUAGE_SETTING, resolveLocale } from './resolve.js';
export {
  formatAgeExactLocalized,
  formatAgeRangeLocalized,
  formatCompactGold,
  formatCompactNumber,
  formatDurationShort,
  formatGroupedInt,
  formatPeriodShort,
} from './format.js';

export type TranslationParams = Record<string, string | number>;

const DICTIONARIES: Record<Locale, Record<TranslationKey, string>> = {
  en,
  fr,
};

/**
 * Translate a strongly typed key into the given locale with `{param}` interpolation.
 */
export function translate(
  locale: Locale,
  key: TranslationKey,
  params?: TranslationParams,
): string {
  const dict = DICTIONARIES[locale] ?? en;
  const template = dict[key] ?? en[key];
  if (!params) {
    return template;
  }
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const val = params[name];
    return val !== undefined ? String(val) : match;
  });
}

export interface I18nContextValue {
  locale: Locale;
  languageSetting: LanguageSetting;
  t: (key: TranslationKey, params?: TranslationParams) => string;
  setLanguageSetting: (next: LanguageSetting) => void;
}

const defaultTranslate = (key: TranslationKey, params?: TranslationParams): string =>
  translate('en', key, params);

const I18nContext = createContext<I18nContextValue>({
  locale: 'en',
  languageSetting: DEFAULT_LANGUAGE_SETTING,
  t: defaultTranslate,
  setLanguageSetting: () => {},
});

export interface I18nProviderProps {
  languageSetting: LanguageSetting;
  onChangeLanguageSetting?: (next: LanguageSetting) => void;
  children: ReactNode;
}

export function I18nProvider({
  languageSetting,
  onChangeLanguageSetting,
  children,
}: I18nProviderProps) {
  const locale = useMemo(() => resolveLocale(languageSetting), [languageSetting]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) => translate(locale, key, params),
    [locale],
  );

  const setLanguageSetting = useCallback(
    (next: LanguageSetting) => {
      onChangeLanguageSetting?.(next);
    },
    [onChangeLanguageSetting],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      languageSetting,
      t,
      setLanguageSetting,
    }),
    [languageSetting, locale, setLanguageSetting, t],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
