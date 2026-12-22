import { describe, expect, it } from 'vitest';
import { en } from '../en.js';
import { fr } from '../fr.js';
import {
  formatAgeRangeLocalized,
  formatCompactGold,
  formatCompactNumber,
  formatDurationShort,
  resolveLocale,
  translate,
} from '../index.js';

const FORBIDDEN_GLYPHS = /[≥≤×→]/;
const SYSTEM_EMOJI = /[\p{Extended_Pictographic}]/u;

function extractPlaceholders(template: string): string[] {
  const matches = template.match(/\{(\w+)\}/g) ?? [];
  return [...matches].sort();
}

describe('i18n dictionaries', () => {
  const enKeys = Object.keys(en) as Array<keyof typeof en>;
  const frKeys = Object.keys(fr) as Array<keyof typeof fr>;

  it('has strict key parity between en and fr with no empty values', () => {
    expect([...frKeys].sort()).toEqual([...enKeys].sort());
    for (const key of enKeys) {
      expect(en[key].trim().length, `empty en value for ${key}`).toBeGreaterThan(0);
      expect(fr[key].trim().length, `empty fr value for ${key}`).toBeGreaterThan(0);
    }
  });

  it('has strict placeholder {var} parity between en and fr', () => {
    for (const key of enKeys) {
      const enVars = extractPlaceholders(en[key]);
      const frVars = extractPlaceholders(fr[key]);
      expect(frVars, `placeholder mismatch for ${key}`).toEqual(enVars);
    }
  });

  it('contains no Fontin-incompatible raw glyphs or system emojis', () => {
    for (const key of enKeys) {
      expect(en[key], `forbidden glyph in en[${key}]`).not.toMatch(FORBIDDEN_GLYPHS);
      expect(fr[key], `forbidden glyph in fr[${key}]`).not.toMatch(FORBIDDEN_GLYPHS);
      expect(en[key], `emoji in en[${key}]`).not.toMatch(SYSTEM_EMOJI);
      expect(fr[key], `emoji in fr[${key}]`).not.toMatch(SYSTEM_EMOJI);
    }
  });
});

describe('resolveLocale', () => {
  it('auto-detects French for fr* and defaults everything else to English', () => {
    expect(resolveLocale('auto', 'fr-FR')).toBe('fr');
    expect(resolveLocale('auto', 'fr')).toBe('fr');
    expect(resolveLocale('auto', 'FR-ca')).toBe('fr');
    expect(resolveLocale('auto', 'en-US')).toBe('en');
    expect(resolveLocale('auto', 'de-DE')).toBe('en');
    expect(resolveLocale('auto', 'ja-JP')).toBe('en');
    expect(resolveLocale('auto', '')).toBe('en');
  });

  it('respects explicit user overrides regardless of navigator language', () => {
    expect(resolveLocale('en', 'fr-FR')).toBe('en');
    expect(resolveLocale('fr', 'en-US')).toBe('fr');
    expect(resolveLocale('fr', 'de-DE')).toBe('fr');
  });
});

describe('translate & formatters', () => {
  it('interpolates parameters in both locales', () => {
    expect(translate('en', 'obc.gapBadge', { spread: '4.2' })).toBe('Gap 4.2%');
    expect(translate('fr', 'obc.gapBadge', { spread: '4.2' })).toBe('Écart 4.2%');
    expect(translate('en', 'obc.skipsDust', { count: '11', unit: 'ex' })).toBe('Ignores top 11 ex');
    expect(translate('fr', 'obc.skipsDust', { count: '11', unit: 'ex' })).toBe('Ignore 11 ex en tête');
    expect(translate('en', 'obc.skipsDust', { count: '11', unit: 'u' })).toBe('Ignores top 11 u');
    expect(translate('fr', 'obc.skipsDust', { count: '11', unit: 'u' })).toBe('Ignore 11 u en tête');
    expect(translate('en', 'cep.orderTitleRoute', { label: '2-step' })).toBe(
      'ORDER READY TO ENTER · 2-step',
    );
    expect(translate('fr', 'cep.orderTitleRoute', { label: '2 étapes' })).toBe(
      'ORDRE PRET A SAISIR · 2 étapes',
    );
  });

  it('formats compact numbers, gold, durations, and age ranges consistently', () => {
    expect(formatCompactNumber(1200)).toBe('1.2k');
    expect(formatCompactNumber(3_400_000)).toBe('3.4M');
    expect(formatCompactGold(950)).toBe('950g');
    expect(formatCompactGold(12_500)).toBe('13kg');
    expect(formatCompactGold(2_500_000)).toBe('2.5Mg');

    expect(formatDurationShort(3, 'en')).toBe('3h');
    expect(formatDurationShort(3, 'fr')).toBe('3h');
    expect(formatDurationShort(7 * 24, 'en')).toBe('7d');
    expect(formatDurationShort(7 * 24, 'fr')).toBe('7j');

    expect(formatAgeRangeLocalized(3, 7 * 24, 'en')).toBe('3h-7d');
    expect(formatAgeRangeLocalized(3, 7 * 24, 'fr')).toBe('3h-7j');
    expect(formatAgeRangeLocalized(7 * 24, 7 * 24, 'en')).toBe('7d');
    expect(formatAgeRangeLocalized(7 * 24, 7 * 24, 'fr')).toBe('7j');
  });
});
