import { describe, expect, it } from 'vitest';
import type { CurrencyRatesSnapshot } from '@poe2-pricecheck/core';
import {
  computeCurrencyConversions,
  parseConverterAmount,
} from '../src/utils/currency-converter.js';
import {
  computeItemFingerprint,
  getHistoryItemDisplayName,
  isSameHistoryItem,
  MAX_ITEM_HISTORY,
  updateItemHistoryEntry,
  upsertItemHistory,
  type ItemHistoryEntry,
} from '../src/utils/item-history.js';

const RATES: CurrencyRatesSnapshot = {
  league: 'Conquerors of Wraeclast',
  ratesInExalted: { exalted: 1, divine: 157, chaos: 6 },
  divineInExalted: 157,
  chaosInExalted: 6,
  divineInChaos: 157 / 6,
  fetchedAt: Date.now(),
  source: 'cache',
};

function makeHistoryEntry(id: string, name?: string): ItemHistoryEntry {
  return {
    rawText: `RAW_${id}`,
    outcome: {
      item: {
        rawText: `RAW_${id}`,
        hasAdvancedDecorators: true,
        itemClass: 'Rings',
        category: 'accessory.ring',
        rarity: 'Rare',
        isUnique: false,
        ...(name ? { name } : {}),
        typeLine: `Base ${id}`,
        requirements: {},
        states: {
          corrupted: false,
          doubleCorrupted: false,
          mirrored: false,
          sanctified: false,
          unidentified: false,
          fractured: false,
          desecrated: false,
        },
        properties: { quality: 0, qualityAugmented: false, elementalDamages: [] },
        normalized: {
          quality: 0,
          targetQuality: 20,
          canNormalizeQuality: false,
          qualityScaleFactor: 1,
        },
        affixCounts: {
          prefixes: 0,
          suffixes: 0,
          maxPrefixes: 3,
          maxSuffixes: 3,
          emptyPrefixes: 3,
          emptySuffixes: 3,
          totalAffixes: 0,
          emptyAffixes: 6,
          estimated: false,
        },
        mods: [],
      },
      ranking: {
        rankedMods: [],
        selectedFilters: [],
        pseudoMods: [],
        totalScore: 0,
      },
      ladder: {
        mode: 'trade-search',
        status: 'securable',
        listings: [],
        totalHits: 0,
        ladderStep: 1,
        appliedFilters: [],
      },
      league: 'Conquerors of Wraeclast',
      rates: RATES,
      staticData: [],
      elapsedMs: 10,
      searchParams: {
        status: 'securable',
        priceOption: 'any',
        indexed: '1week',
        fuzzyPct: 0,
        forceSearch: false,
      },
      rateLimit: {
        searchUtilization: 0,
        fetchUtilization: 0,
        maxUtilization: 0,
        cooldownMs: 0,
      },
    },
    filterRows: [],
    activeSelection: 'auto',
    activeTolerance: 'exact',
    priceOption: 'any',
    status: 'securable',
    indexed: '1week',
    activeFuzzyPct: 0,
    isDirty: false,
    errorBanner: null,
  };
}

describe('Overlay item history (circular 15-item buffer)', () => {
  it('caps history at MAX_ITEM_HISTORY entries in most-recent-first order', () => {
    let history: ItemHistoryEntry[] = [];
    for (let i = 1; i <= MAX_ITEM_HISTORY + 1; i++) {
      history = upsertItemHistory(history, makeHistoryEntry(String(i), `Item ${i}`));
    }

    expect(history).toHaveLength(MAX_ITEM_HISTORY);
    expect(history[0]?.rawText).toBe(`RAW_${MAX_ITEM_HISTORY + 1}`);
    expect(history[MAX_ITEM_HISTORY - 1]?.rawText).toBe('RAW_2');
  });

  it('deduplicates by exact rawText and moves the updated entry to head', () => {
    let history: ItemHistoryEntry[] = [];
    for (const id of ['A', 'B', 'C']) {
      history = upsertItemHistory(history, makeHistoryEntry(id, `Item ${id}`));
    }
    expect(history.map((e) => e.rawText)).toEqual(['RAW_C', 'RAW_B', 'RAW_A']);

    const refreshedA = makeHistoryEntry('A', 'Item A v2');
    refreshedA.outcome.elapsedMs = 99;
    history = upsertItemHistory(history, refreshedA);

    expect(history).toHaveLength(3);
    expect(history.map((e) => e.rawText)).toEqual(['RAW_A', 'RAW_C', 'RAW_B']);
    expect(history[0]?.outcome.elapsedMs).toBe(99);
    expect(getHistoryItemDisplayName(history[0]!.outcome.item)).toBe('Item A v2 — Base A');
  });

  it('updates an older entry in place when filters are modified and re-searched', () => {
    let history: ItemHistoryEntry[] = [];
    for (const id of ['A', 'B', 'C']) {
      history = upsertItemHistory(history, makeHistoryEntry(id, `Item ${id}`));
    }

    history = updateItemHistoryEntry(history, 2, (prev) => ({
      ...prev,
      activeFuzzyPct: 0.1,
      activeTolerance: 'fuzzy10',
      isDirty: false,
      outcome: {
        ...prev.outcome,
        ladder: { ...prev.outcome.ladder, totalHits: 42 },
      },
    }));

    expect(history.map((e) => e.rawText)).toEqual(['RAW_C', 'RAW_B', 'RAW_A']);
    expect(history[2]?.outcome.ladder.totalHits).toBe(42);
    expect(history[2]?.activeTolerance).toBe('fuzzy10');
  });

  it('deduplicates identical items by normalized fingerprint even when rawText differs slightly', () => {
    const first = makeHistoryEntry('X1', 'Grim Coil');
    first.outcome.item.typeLine = 'Ruby Ring';
    first.outcome.item.itemLevel = 78;
    first.outcome.item.mods = [
      {
        id: 'm1',
        affixGroupId: 1,
        section: 'explicit',
        tags: ['Life'],
        rawText: '+72 to maximum Life',
        statMatch: null,
        unmet: false,
      },
    ];

    const second = makeHistoryEntry('X2', 'Grim Coil');
    second.rawText = 'RAW_X1\nNote: ~price 10 ex';
    second.outcome.item.rawText = second.rawText;
    second.outcome.item.typeLine = 'Ruby Ring';
    second.outcome.item.itemLevel = 78;
    second.outcome.item.mods = [
      {
        id: 'm2',
        affixGroupId: 1,
        section: 'explicit',
        tags: ['Life'],
        rawText: '+72   to maximum Life',
        statMatch: null,
        unmet: false,
      },
    ];

    expect(computeItemFingerprint(first.outcome.item)).toBe(
      computeItemFingerprint(second.outcome.item),
    );
    expect(isSameHistoryItem(first.outcome.item, second.outcome.item)).toBe(true);

    let history = upsertItemHistory([], first);
    history = upsertItemHistory(history, second);
    expect(history).toHaveLength(1);
    expect(history[0]?.rawText).toBe(second.rawText);
  });
});

describe('Overlay quick currency converter', () => {
  it('parses decimal amounts with dot or comma', () => {
    expect(parseConverterAmount('0.4')).toBeCloseTo(0.4);
    expect(parseConverterAmount('0,4')).toBeCloseTo(0.4);
    expect(parseConverterAmount(' 1,25 ')).toBeCloseTo(1.25);
    expect(parseConverterAmount('.5')).toBeCloseTo(0.5);
    expect(parseConverterAmount(',75')).toBeCloseTo(0.75);
    expect(parseConverterAmount('')).toBeNull();
    expect(parseConverterAmount('.')).toBeNull();
    expect(parseConverterAmount('-2')).toBeNull();
    expect(parseConverterAmount('abc')).toBeNull();
  });

  it('computes equivalents across Divine, Exalted, and Chaos using in-memory rates', () => {
    const fromDiv = computeCurrencyConversions(0.4, 'divine', RATES);
    expect(fromDiv.map((r) => [r.currency, r.roundedText])).toEqual([
      ['exalted', '63'],
      ['chaos', '10'],
    ]);

    const fromEx = computeCurrencyConversions(39, 'exalted', RATES);
    expect(fromEx.map((r) => [r.currency, r.roundedText])).toEqual([
      ['divine', '0.2'],
      ['chaos', '6.5'],
    ]);

    const fromChaos = computeCurrencyConversions(null, 'chaos', RATES);
    expect(fromChaos.map((r) => [r.currency, r.roundedText])).toEqual([
      ['divine', '—'],
      ['exalted', '—'],
    ]);
  });
});
