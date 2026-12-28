import { describe, expect, it } from 'vitest';
import {
  applyConfirmedTradesToEntries,
  applyConfirmedTradesToSummary,
  buildStashWealthSummary,
  type CachedItemPrice,
  type CurrencyRatesSnapshot,
  type StashItemEntry,
} from '../../src/index.js';

function makeRates(): CurrencyRatesSnapshot {
  return {
    league: 'Standard',
    divineInExalted: 150,
    chaosInExalted: 15,
    divineInChaos: 10,
    fetchedAt: 1_000_000,
    source: 'poe.ninja',
    ratesInExalted: {
      exalted: 1,
      chaos: 15,
      divine: 150,
      'blacksmiths-whetstone': 1.25,
      'omen-of-sinistral-exaltation': 22.5,
    },
    exchangeCatalog: {
      chaos: {
        id: 'chaos',
        name: 'Chaos Orb',
        category: 'Currency',
        primaryValue: 0.1,
        valueInExalted: 15,
      },
      'blacksmiths-whetstone': {
        id: 'blacksmiths-whetstone',
        name: "Blacksmith's Whetstone",
        category: 'Currency',
        primaryValue: 1.25 / 150,
        valueInExalted: 1.25,
      },
      'omen-of-sinistral-exaltation': {
        id: 'omen-of-sinistral-exaltation',
        name: 'Omen of Sinistral Exaltation',
        category: 'Ritual',
        primaryValue: 22.5 / 150,
        valueInExalted: 22.5,
      },
    },
  };
}

function makeItem(id: string, tab: string, name: string, stackSize: number): StashItemEntry {
  return {
    itemId: id,
    stashName: tab,
    x: 0,
    y: 0,
    w: 1,
    h: 1,
    typeLine: name,
    rarity: 'Currency',
    category: 'currency',
    stackSize,
    indexedAt: '2026-12-28T12:00:00Z',
    parsedItem: {
      rawText: name,
      hasAdvancedDecorators: false,
      itemClass: 'Stackable Currency',
      category: 'currency',
      rarity: 'Currency',
      isUnique: false,
      typeLine: name,
      requirements: {},
      stackSize: { current: stackSize, max: 40 },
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
      normalizedProperties: {
        quality: 0,
        targetQuality: 20,
        canNormalizeQuality: false,
        qualityScaleFactor: 1,
      },
      mods: [],
      affixCounts: {
        prefixes: 0,
        suffixes: 0,
        maxPrefixes: 0,
        maxSuffixes: 0,
        emptyPrefixes: 0,
        emptySuffixes: 0,
        totalAffixes: 0,
        emptyAffixes: 0,
        estimated: false,
      },
      unparsedLines: [],
    },
  };
}

describe('applyConfirmedTradesToSummary', () => {
  const rates = makeRates();

  function buildBase() {
    const items = [
      makeItem('whet-1', 'Currency', "Blacksmith's Whetstone", 40),
      makeItem('chaos-1', 'Currency', 'Chaos Orb', 5),
    ];
    const prices: Record<string, CachedItemPrice> = {
      'whet-1': {
        itemId: 'whet-1',
        estimatedExalted: 40 * 1.25,
        displayPrice: '50 ex',
        confidence: 90,
        source: 'snapshot',
        pricedAt: 1_000_000,
        staleAfterMs: 3_600_000,
      },
      'chaos-1': {
        itemId: 'chaos-1',
        estimatedExalted: 5 * 15,
        displayPrice: '75 ex',
        confidence: 90,
        source: 'snapshot',
        pricedAt: 1_000_000,
        staleAfterMs: 3_600_000,
      },
    };
    const summary = buildStashWealthSummary(items, prices, null, { rates });
    return { items, prices, summary };
  }

  it('sells 24 Whetstones for 2 Chaos Orb (40 -> 16, 5 -> 7) and updates totals', () => {
    const { summary } = buildBase();
    const updated = applyConfirmedTradesToSummary(
      summary,
      [
        {
          paidCurrency: "Blacksmith's Whetstone",
          actualSoldQty: 24,
          receivedCurrency: 'Chaos Orb',
          actualReceivedQty: 2,
        },
      ],
      { rates },
    );

    const whet = updated.rows.find((r) => r.typeLine === "Blacksmith's Whetstone")!;
    const chaos = updated.rows.find((r) => r.typeLine === 'Chaos Orb')!;
    expect(whet.stackSize).toBe(16);
    expect(whet.totalExalted).toBeCloseTo(20, 2);
    expect(chaos.stackSize).toBe(7);
    expect(chaos.totalExalted).toBeCloseTo(105, 2);
    expect(updated.totalExalted).toBeCloseTo(125, 2);
    expect(updated.tabs[0]?.totalExalted).toBeCloseTo(125, 2);

    // Pure / non-mutating: base summary remains untouched (no double-subtraction)
    const baseWhet = summary.rows.find((r) => r.typeLine === "Blacksmith's Whetstone")!;
    const baseChaos = summary.rows.find((r) => r.typeLine === 'Chaos Orb')!;
    expect(baseWhet.stackSize).toBe(40);
    expect(baseChaos.stackSize).toBe(5);
  });

  it('buys 2 Omen of Sinistral Exaltation for 3 Chaos Orb (absent item created cleanly)', () => {
    const { summary } = buildBase();
    const updated = applyConfirmedTradesToSummary(
      summary,
      {
        'growth:omen-of-sinistral-exaltation': {
          currency: 'Chaos Orb',
          amount: 3,
          actualSoldQty: 3,
          actualReceivedQty: 2,
          paidCurrency: 'Chaos Orb',
          receivedCurrency: 'Omen of Sinistral Exaltation',
          done: true,
        },
      },
      { rates },
    );

    const chaos = updated.rows.find((r) => r.typeLine === 'Chaos Orb')!;
    const omen = updated.rows.find((r) => r.typeLine === 'Omen of Sinistral Exaltation')!;
    expect(chaos.stackSize).toBe(2);
    expect(omen).toBeDefined();
    expect(omen.stackSize).toBe(2);
    expect(omen.tabName).toBe('Currency');
    expect(omen.totalExalted).toBeCloseTo(45, 2);
    expect(updated.totalExalted).toBeCloseTo(50 + 30 + 45, 2);
  });

  it('removes a stack cleanly when sold down to 0 with no negative qty or NaN', () => {
    const { summary } = buildBase();
    const updated = applyConfirmedTradesToSummary(
      summary,
      [
        {
          paidCurrency: 'Chaos Orb',
          actualSoldQty: 10, // exceeds 5 in stash -> clamps cleanly to 0 and removes row
          receivedCurrency: 'Divine Orb',
          actualReceivedQty: 1,
        },
      ],
      { rates },
    );

    expect(updated.rows.find((r) => r.typeLine === 'Chaos Orb')).toBeUndefined();
    const div = updated.rows.find((r) => r.typeLine === 'Divine Orb')!;
    expect(div.stackSize).toBe(1);
    expect(div.totalExalted).toBeCloseTo(150, 2);
    expect(Number.isFinite(updated.totalExalted)).toBe(true);
    expect(updated.totalExalted).toBeCloseTo(50 + 150, 2);
  });

  it('is idempotent on baseSummary -> effectiveSummary and commits raw entries accurately', () => {
    const { items, prices, summary } = buildBase();
    const overrides = {
      'sell:whet': {
        currency: 'Chaos Orb' as const,
        amount: 2,
        actualSoldQty: 24,
        actualReceivedQty: 2,
        paidCurrency: "Blacksmith's Whetstone",
        receivedCurrency: 'Chaos Orb',
        done: true,
      },
      'growth:omen': {
        currency: 'Chaos Orb' as const,
        amount: 3,
        actualSoldQty: 3,
        actualReceivedQty: 2,
        paidCurrency: 'Chaos Orb',
        receivedCurrency: 'Omen of Sinistral Exaltation',
        done: true,
      },
    };

    const eff1 = applyConfirmedTradesToSummary(summary, overrides, { rates });
    const eff2 = applyConfirmedTradesToSummary(summary, overrides, { rates });
    expect(eff1.totalExalted).toBeCloseTo(eff2.totalExalted, 2);
    expect(eff1.rows.find((r) => r.typeLine === "Blacksmith's Whetstone")?.stackSize).toBe(16);
    expect(eff1.rows.find((r) => r.typeLine === 'Chaos Orb')?.stackSize).toBe(4);
    expect(eff1.rows.find((r) => r.typeLine === 'Omen of Sinistral Exaltation')?.stackSize).toBe(2);

    const committed = applyConfirmedTradesToEntries(items, prices, overrides, { rates });
    const committedSummary = buildStashWealthSummary(committed.items, committed.priceCache, null, {
      rates,
    });
    expect(committedSummary.rows.find((r) => r.typeLine === "Blacksmith's Whetstone")?.stackSize).toBe(16);
    expect(committedSummary.rows.find((r) => r.typeLine === 'Chaos Orb')?.stackSize).toBe(4);
    expect(committedSummary.rows.find((r) => r.typeLine === 'Omen of Sinistral Exaltation')?.stackSize).toBe(2);
    expect(committedSummary.totalExalted).toBeCloseTo(eff1.totalExalted, 2);
  });
});
