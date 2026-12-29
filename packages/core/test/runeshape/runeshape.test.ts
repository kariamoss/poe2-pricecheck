import { describe, expect, it } from 'vitest';
import {
  mergeRuneshapeScans,
  parseRuneshapeLine,
  parseRuneshapeLines,
  priceRuneshapeEntries,
  type CurrencyRatesSnapshot,
} from '../../src/index.js';

function makeRatesSnapshot(overrides?: Partial<CurrencyRatesSnapshot>): CurrencyRatesSnapshot {
  return {
    league: 'Conquerors of Wraeclast',
    ratesInExalted: {
      exalted: 1,
      divine: 346.3,
      chaos: 15.2,
      'greater-orb-of-augmentation': 0.69,
      'lesser-jewellers-orb': 0.04,
      regal: 0.89,
      'uncut-spirit-gem-18': 9.6,
      'uncut-spirit-gem-19': 37.33,
      'uncut-spirit-gem-20': 1236.29,
      'uncut-skill-gem-19': 10.85,
      'perfect-exalted-orb': 862.29,
    },
    divineInExalted: 346.3,
    chaosInExalted: 15.2,
    divineInChaos: 346.3 / 15.2,
    fetchedAt: 1_766_000_000_000,
    source: 'poe.ninja',
    exchangeCatalog: {
      'greater-orb-of-augmentation': {
        id: 'greater-orb-of-augmentation',
        name: 'Greater Orb of Augmentation',
        category: 'Currency',
        primaryValue: 0.69 / 346.3,
        valueInExalted: 0.69,
      },
      'lesser-jewellers-orb': {
        id: 'lesser-jewellers-orb',
        name: "Lesser Jeweller's Orb",
        category: 'Currency',
        primaryValue: 0.04 / 346.3,
        valueInExalted: 0.04,
      },
      regal: {
        id: 'regal',
        name: 'Regal Orb',
        category: 'Currency',
        primaryValue: 0.89 / 346.3,
        valueInExalted: 0.89,
      },
      'uncut-spirit-gem-18': {
        id: 'uncut-spirit-gem-18',
        name: 'Uncut Spirit Gem (Level 18)',
        category: 'UncutGems',
        primaryValue: 9.6 / 346.3,
        valueInExalted: 9.6,
      },
      'uncut-spirit-gem-19': {
        id: 'uncut-spirit-gem-19',
        name: 'Uncut Spirit Gem (Level 19)',
        category: 'UncutGems',
        primaryValue: 37.33 / 346.3,
        valueInExalted: 37.33,
      },
      'uncut-spirit-gem-20': {
        id: 'uncut-spirit-gem-20',
        name: 'Uncut Spirit Gem (Level 20)',
        category: 'UncutGems',
        primaryValue: 1236.29 / 346.3,
        valueInExalted: 1236.29,
      },
      'uncut-skill-gem-19': {
        id: 'uncut-skill-gem-19',
        name: 'Uncut Skill Gem (Level 19)',
        category: 'UncutGems',
        primaryValue: 10.85 / 346.3,
        valueInExalted: 10.85,
      },
    },
    ...overrides,
  };
}

describe('Runeshape parser', () => {
  it('parses the 5 reference lines exactly', () => {
    const raw = [
      '3x Greater Orb of Augmentation',
      '1x Uncut Spirit Gem (Level 19)',
      "1x Lesser Jeweller's Orb",
      '3x Regal Orb',
      '2x Exalted Orb',
    ];

    const parsed = parseRuneshapeLines(raw);
    expect(parsed).toHaveLength(5);

    expect(parsed[0]).toMatchObject({
      qty: 3,
      itemName: 'Greater Orb of Augmentation',
      baseName: 'Greater Orb of Augmentation',
    });
    expect(parsed[0]?.level).toBeUndefined();

    expect(parsed[1]).toMatchObject({
      qty: 1,
      itemName: 'Uncut Spirit Gem (Level 19)',
      baseName: 'Uncut Spirit Gem',
      level: 19,
    });

    expect(parsed[2]).toMatchObject({
      qty: 1,
      itemName: "Lesser Jeweller's Orb",
      baseName: "Lesser Jeweller's Orb",
    });

    expect(parsed[3]).toMatchObject({
      qty: 3,
      itemName: 'Regal Orb',
      baseName: 'Regal Orb',
    });

    expect(parsed[4]).toMatchObject({
      qty: 2,
      itemName: 'Exalted Orb',
      baseName: 'Exalted Orb',
    });
  });

  it('tolerates noisy OCR variants (lx, Ix, ×, curly apostrophes, missing spaces, edge noise)', () => {
    expect(parseRuneshapeLine('lx Uncut Spirit Gem (Level 19)')).toMatchObject({
      qty: 1,
      itemName: 'Uncut Spirit Gem (Level 19)',
      level: 19,
    });
    expect(parseRuneshapeLine('Ix Lesser Jeweller’s Orb')).toMatchObject({
      qty: 1,
      itemName: "Lesser Jeweller's Orb",
    });
    expect(parseRuneshapeLine('· 3 × Greater Orb of Augmentation')).toMatchObject({
      qty: 3,
      itemName: 'Greater Orb of Augmentation',
    });
    expect(parseRuneshapeLine('2xExalted Orb')).toMatchObject({
      qty: 2,
      itemName: 'Exalted Orb',
    });
    expect(parseRuneshapeLine('1x Uncut Skill Gem (Lvl 19)')).toMatchObject({
      qty: 1,
      itemName: 'Uncut Skill Gem (Level 19)',
      level: 19,
    });
    expect(parseRuneshapeLine('1x Uncut Spirit Gem [Niveau 19]')).toMatchObject({
      qty: 1,
      itemName: 'Uncut Spirit Gem (Level 19)',
      level: 19,
    });
    expect(parseRuneshapeLine('|x Regal Orb')).toMatchObject({
      qty: 1,
      itemName: 'Regal Orb',
    });
  });

  it('rejects panel headers and non-reward OCR noise', () => {
    expect(parseRuneshapeLine('Runeshape Combinations')).toBeNull();
    expect(parseRuneshapeLine('COMBINAISONS DE RUNESHAPE')).toBeNull();
    expect(parseRuneshapeLine('---')).toBeNull();
    expect(parseRuneshapeLine('12')).toBeNull();
    expect(parseRuneshapeLine('xx')).toBeNull();
  });
});

describe('Runeshape pricing', () => {
  it('prices qty and exact gem level (Level 19), marking Uncut Spirit Gem (Level 19) as best', () => {
    const lines = parseRuneshapeLines([
      '3x Greater Orb of Augmentation',
      '1x Uncut Spirit Gem (Level 19)',
      "1x Lesser Jeweller's Orb",
      '3x Regal Orb',
      '2x Exalted Orb',
    ]);
    const summary = priceRuneshapeEntries(lines, makeRatesSnapshot());

    expect(summary.totalRows).toBe(5);
    expect(summary.unresolvedCount).toBe(0);
    expect(summary.bestIndex).toBe(2);

    expect(summary.entries[0]).toMatchObject({
      index: 1,
      displayPrice: '2.07 ex',
      unitDisplayPrice: '0.69 ex / u',
      priceSource: 'snapshot',
      isBest: false,
      iconId: 'greater-orb-of-augmentation',
    });

    expect(summary.entries[1]).toMatchObject({
      index: 2,
      displayPrice: '37.33 ex',
      priceSource: 'snapshot',
      isBest: true,
      iconId: 'uncut-spirit-gem-19',
    });

    expect(summary.entries[2]).toMatchObject({
      index: 3,
      displayPrice: '0.04 ex',
      isBest: false,
    });

    expect(summary.entries[3]).toMatchObject({
      index: 4,
      displayPrice: '2.67 ex',
      unitDisplayPrice: '0.89 ex / u',
      isBest: false,
    });

    expect(summary.entries[4]).toMatchObject({
      index: 5,
      displayPrice: '2.00 ex',
      unitDisplayPrice: '1.00 ex / u',
      priceSource: 'exact-currency',
      isBest: false,
      iconId: 'exalted',
    });
  });

  it('shows primary div and secondary ex when total >= 1 divine, and never substitutes another gem level', () => {
    const lines = parseRuneshapeLines([
      '2x Divine Orb',
      '1x Uncut Spirit Gem (Level 15)', // Missing in snapshot (only 18, 19, 20 exist)
      '1x Uncut Spirit Gem (Level 20)',
    ]);
    const summary = priceRuneshapeEntries(lines, makeRatesSnapshot());

    expect(summary.entries[0]).toMatchObject({
      priceSource: 'exact-currency',
      displayPrice: '2.00 div',
      secondaryDisplayPrice: '692.60 ex',
    });

    expect(summary.entries[1]).toMatchObject({
      priceSource: 'unresolved',
      isUnresolved: true,
      displayPrice: '-',
    });

    expect(summary.entries[2]).toMatchObject({
      priceSource: 'snapshot',
      displayPrice: '3.57 div',
      secondaryDisplayPrice: '1236 ex',
      isBest: true,
    });

    expect(summary.unresolvedCount).toBe(1);
    expect(summary.bestIndex).toBe(3);
  });

  it('applies Trade2 override prices and recomputes global best', () => {
    const lines = parseRuneshapeLines([
      '2x Exalted Orb',
      '1x Uncut Spirit Gem (Level 15)',
    ]);
    const missingKey = lines[1]!.dedupeKey;
    const summary = priceRuneshapeEntries(lines, makeRatesSnapshot(), {
      resolvedOverrides: {
        [missingKey]: {
          unitExalted: 88.5,
          status: 'done',
          tradeUrl: 'https://www.pathofexile.com/trade2/search/poe2/Test/abc',
        },
      },
    });

    expect(summary.unresolvedCount).toBe(0);
    expect(summary.bestIndex).toBe(2);
    expect(summary.entries[1]).toMatchObject({
      priceSource: 'trade2',
      displayPrice: '88.50 ex',
      isBest: true,
      tradeUrl: 'https://www.pathofexile.com/trade2/search/poe2/Test/abc',
    });
  });
});

describe('mergeRuneshapeScans', () => {
  it('deduplicates a 2-line scroll overlap and keeps continuous numbering with recalculated best', () => {
    const page1 = parseRuneshapeLines([
      '3x Greater Orb of Augmentation',
      '1x Uncut Spirit Gem (Level 19)',
      "1x Lesser Jeweller's Orb",
      '3x Regal Orb',
      '2x Exalted Orb',
    ]);
    const page2 = parseRuneshapeLines([
      '3x Regal Orb',
      '2x Exalted Orb',
      '1x Uncut Spirit Gem (Level 20)',
      '1x Divine Orb',
    ]);

    const merged = mergeRuneshapeScans(page1, page2);
    expect(merged.overlapCount).toBe(2);
    expect(merged.addedCount).toBe(2);
    expect(merged.lines).toHaveLength(7);

    const summary = priceRuneshapeEntries(merged.lines, makeRatesSnapshot());
    expect(summary.entries.map((e) => e.index)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(summary.entries[5]?.itemName).toBe('Uncut Spirit Gem (Level 20)');
    expect(summary.bestIndex).toBe(6);
    expect(summary.entries[5]?.isBest).toBe(true);
    expect(summary.entries[1]?.isBest).toBe(false);
  });

  it('handles full repeat scan without adding duplicates', () => {
    const page1 = parseRuneshapeLines([
      '3x Regal Orb',
      '2x Exalted Orb',
    ]);
    const merged = mergeRuneshapeScans(page1, page1);
    expect(merged.overlapCount).toBe(2);
    expect(merged.addedCount).toBe(0);
    expect(merged.lines).toHaveLength(2);
  });

  it('preserves disjoint scans and legitimate duplicate rewards separated by other rows', () => {
    const page1 = parseRuneshapeLines([
      '2x Exalted Orb',
      '3x Regal Orb',
    ]);
    const page2 = parseRuneshapeLines([
      '1x Divine Orb',
      '2x Exalted Orb',
    ]);
    const merged = mergeRuneshapeScans(page1, page2);
    expect(merged.overlapCount).toBe(0);
    expect(merged.addedCount).toBe(2);
    expect(merged.lines).toHaveLength(4);
  });
});
