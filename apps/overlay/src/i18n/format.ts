import type { Locale } from './resolve.js';

/**
 * Format a number compactly (`1.2k`, `3.4M`, `1.2B`).
 */
export function formatCompactNumber(value: number, _locale: Locale = 'en'): string {
  if (!Number.isFinite(value)) return '0';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    const b = abs / 1_000_000_000;
    return `${sign}${b >= 100 ? Math.round(b) : b.toFixed(1).replace(/\.0$/, '')}B`;
  }
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    return `${sign}${m >= 100 ? Math.round(m) : m.toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (abs >= 1_000) {
    const k = abs / 1_000;
    return `${sign}${k >= 10 ? Math.round(k) : k.toFixed(1).replace(/\.0$/, '')}k`;
  }
  return `${sign}${Math.round(abs)}`;
}

/**
 * Format a Gold fee compactly (`850g`, `1.2kg`, `3.4Mg`, `1.2Gg`).
 */
export function formatCompactGold(gold: number, _locale: Locale = 'en'): string {
  if (!Number.isFinite(gold) || gold <= 0) return '0g';
  if (gold >= 1_000_000_000) {
    const g = gold / 1_000_000_000;
    return `${g >= 100 ? Math.round(g) : g.toFixed(1)}Gg`;
  }
  if (gold >= 1_000_000) {
    const m = gold / 1_000_000;
    return `${m >= 100 ? Math.round(m) : m.toFixed(1)}Mg`;
  }
  if (gold >= 1_000) {
    const k = gold / 1_000;
    return `${k >= 10 ? Math.round(k) : k.toFixed(1)}kg`;
  }
  return `${Math.round(gold)}g`;
}

/**
 * Format an integer with locale-consistent grouping (`1,350` in EN vs `1 350` in FR).
 */
export function formatGroupedInt(value: number, locale: Locale = 'en'): string {
  const sep = locale === 'fr' ? ' ' : ',';
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

/**
 * Format a short duration from hours (`< 1h`, `3h`, `7d` in EN vs `7j` in FR).
 */
export function formatDurationShort(hours: number, locale: Locale = 'en'): string {
  const dayUnit = locale === 'fr' ? 'j' : 'd';
  if (!Number.isFinite(hours) || hours < 0) return '?';
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
  if (hours < 24) return `${Math.round(hours)}h`;
  return `${Math.round(hours / 24)}${dayUnit}`;
}

/**
 * Format an age window between two listings in hours.
 */
export function formatAgeRangeLocalized(
  minHours: number,
  maxHours: number,
  locale: Locale = 'en',
): string {
  const a = formatDurationShort(minHours, locale);
  const b = formatDurationShort(maxHours, locale);
  return a === b ? a : `${a}-${b}`;
}

/**
 * Format an exact listing age (`12m`, `3h`, `2d 4h` / `2j 4h`).
 */
export function formatAgeExactLocalized(hours: number, locale: Locale = 'en'): string {
  const dayUnit = locale === 'fr' ? 'j' : 'd';
  if (!Number.isFinite(hours) || hours < 0) return '?';
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
  if (hours < 24) return `${Math.round(hours)}h`;
  const days = Math.floor(hours / 24);
  const remH = Math.round(hours - days * 24);
  if (remH > 0 && days < 7) {
    return `${days}${dayUnit} ${remH}h`;
  }
  return `${Math.round(hours / 24)}${dayUnit}`;
}

/**
 * Format a rate-limit window duration in seconds (`12s`, `5 min`, `6h`).
 */
export function formatPeriodShort(periodSeconds: number, locale: Locale = 'en'): string {
  if (!Number.isFinite(periodSeconds) || periodSeconds <= 0) {
    return '0s';
  }
  if (periodSeconds < 60) {
    return `${Math.round(periodSeconds)}s`;
  }
  if (periodSeconds < 3600) {
    const mins = Math.floor(periodSeconds / 60);
    const remSecs = Math.round(periodSeconds % 60);
    return remSecs === 0 ? `${mins} min` : `${mins} min ${remSecs}s`;
  }
  const hours = Math.floor(periodSeconds / 3600);
  const remMins = Math.round((periodSeconds % 3600) / 60);
  if (locale === 'fr') {
    return remMins === 0 ? `${hours} h` : `${hours} h ${remMins} min`;
  }
  return remMins === 0 ? `${hours}h` : `${hours}h ${remMins}m`;
}
