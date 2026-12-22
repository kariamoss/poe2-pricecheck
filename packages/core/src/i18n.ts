/**
 * Supported display locales for user-facing strings produced by `@poe2-pricecheck/core`.
 * Pure TypeScript with zero Node or DOM dependencies.
 */
export type CoreLocale = 'en' | 'fr';

export const DEFAULT_CORE_LOCALE: CoreLocale = 'en';

export type LiquidityLabel = 'High' | 'Medium' | 'Low' | 'Haute' | 'Moyenne' | 'Faible';

export function getLiquidityLabel(
  level: 'high' | 'medium' | 'low',
  locale: CoreLocale = DEFAULT_CORE_LOCALE,
): LiquidityLabel {
  if (locale === 'fr') {
    return level === 'high' ? 'Haute' : level === 'medium' ? 'Moyenne' : 'Faible';
  }
  return level === 'high' ? 'High' : level === 'medium' ? 'Medium' : 'Low';
}
