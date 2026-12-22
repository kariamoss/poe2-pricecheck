export type Locale = 'en' | 'fr';
export type LanguageSetting = 'auto' | Locale;

export const DEFAULT_LOCALE: Locale = 'en';
export const DEFAULT_LANGUAGE_SETTING: LanguageSetting = 'auto';

/**
 * Resolve the active locale from the user preference (`auto | en | fr`) and browser/OS language.
 * Rule: `fr*` -> `'fr'`, everything else -> `'en'`.
 */
export function resolveLocale(
  setting: LanguageSetting,
  navigatorLang?: string,
): Locale {
  if (setting === 'en' || setting === 'fr') {
    return setting;
  }
  const detected =
    navigatorLang !== undefined
      ? navigatorLang
      : typeof navigator !== 'undefined' && typeof navigator.language === 'string'
        ? navigator.language
        : '';
  return detected.trim().toLowerCase().startsWith('fr') ? 'fr' : 'en';
}
