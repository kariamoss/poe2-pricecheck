import { describe, expect, it, vi } from 'vitest';
import {
  InvalidPoE2ItemError,
  StatMatcher,
  buildTradeQuery,
  isValidPoE2ItemText,
  parsePoE2Item,
  rankItemMods,
} from '@poe2-pricecheck/core';

const emptyMatcher = new StatMatcher([]);

describe('Strict PoE2 item clipboard guard', () => {
  it('rejects arbitrary prompt text and never builds a Trade2 query', () => {
    const promptText =
      'Lis docs/STATE.md pour le contexte du projet poe2-local-pricecheck.';
    const querySpy = vi.fn(buildTradeQuery);

    expect(isValidPoE2ItemText(promptText)).toBe(false);
    expect(() => parsePoE2Item(promptText, emptyMatcher)).toThrow(InvalidPoE2ItemError);

    let thrown: unknown;
    try {
      const item = parsePoE2Item(promptText, emptyMatcher);
      const ranking = rankItemMods(item);
      querySpy(item, ranking);
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toBeInstanceOf(InvalidPoE2ItemError);
    expect((thrown as Error).message).toContain('Path of Exile 2');
    expect(querySpy).not.toHaveBeenCalled();
  });

  it('rejects blank text, URLs, JSON blobs, standalone headers, and mid-sentence Rarity labels', () => {
    const invalidSamples = [
      '',
      '   \n\t  ',
      'https://www.pathofexile.com/trade2/search/poe2/Standard',
      '{"league":"Standard","poeSessId":"abc"}',
      'Rarity: Rare',
      'Item Class: Bows',
      'Look at this Rarity: Rare bow I found\nSecond line',
      'Rarity: Unknown\nSome arbitrary title',
    ];

    for (const sample of invalidSamples) {
      expect(isValidPoE2ItemText(sample)).toBe(false);
      expect(() => parsePoE2Item(sample, emptyMatcher)).toThrow(InvalidPoE2ItemError);
    }
  });

  it('accepts valid PoE2 clipboard headers (Item Class or Rarity + item name/type)', () => {
    const currencyRaw = `Item Class: Stackable Currency
Rarity: Currency
Divine Orb
--------
Stack Size: 1/10`;

    const rareNoClass = `Rarity: Rare
Storm Song
Composite Bow
--------
Item Level: 45`;

    expect(isValidPoE2ItemText(currencyRaw)).toBe(true);
    expect(isValidPoE2ItemText(rareNoClass)).toBe(true);
    expect(parsePoE2Item(currencyRaw, emptyMatcher).rarity).toBe('Currency');
    expect(parsePoE2Item(rareNoClass, emptyMatcher).rarity).toBe('Rare');
  });
});
