import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ENABLED_STASH_GROUPS,
  DEFAULT_STASH_CACHE_MAX_AGE_MS,
  DEFAULT_STASH_LOW_VALUE_TTL_MS,
  DEFAULT_STASH_PRICE_TTL_MS,
  DEFAULT_WAYSTONE_TIER_PRICES_EX,
  STASH_HISTORY_MAX_ENTRIES,
  STASH_SCAN_GROUPS,
  StatMatcher,
  TradeClient,
  UniquePricesLoader,
  VALID_TRADE2_CATEGORIES,
  appendStashHistoryEntry,
  buildDisjointSearchCategories,
  buildDisjointSearchSpecs,
  buildStashScanSnapshot,
  buildStashWealthSummary,
  buildUniquePricesSnapshot,
  classifyStashItemGroup,
  computeStashTotals,
  convertTrade2FetchToStashEntry,
  extractDiscoveredTabs,
  extractTrade2ExpectedBaseStatIds,
  extractWaystoneTier,
  filterEntriesByTab,
  formatStashTabLabel,
  hydrateUniquePricesSnapshot,
  inferStashTabType,
  matchStashTabName,
  mergeGroupSnapshots,
  partitionEntriesIntoGroupSnapshots,
  planStashPricing,
  purgeStaleStashCache,
  resolveTrade2PriceTtlMs,
  selectGroupsToScan,
  selectUnpricedItemsForTrade2,
  type CachedItemPrice,
  type CurrencyRatesSnapshot,
  type HttpRequest,
  type HttpTransport,
  type RawTrade2FetchEntry,
  type StashGroupSnapshot,
  type StashHistoryEntry,
  type StashScanGroupId,
  type TradeStatCategory,
  type UniquePricesSnapshot,
} from '../../src/index.js';

const TEST_STATS: TradeStatCategory[] = [
  {
    id: 'explicit',
    label: 'Explicit',
    entries: [
      { id: 'explicit.stat_3299347043', text: '+# to maximum Life', type: 'explicit' },
      { id: 'explicit.stat_1671376347', text: '+#% to Lightning Resistance', type: 'explicit' },
      { id: 'explicit.stat_3984865854', text: '#% reduced Spirit', type: 'explicit' },
      { id: 'explicit.stat_3015669065', text: 'Gain #% of Damage as Extra Fire Damage', type: 'explicit' },
      { id: 'explicit.stat_849987426', text: 'Allies in your Presence deal # to # added Attack Fire Damage', type: 'explicit' },
    ],
  },
  {
    id: 'implicit',
    label: 'Implicit',
    entries: [
      { id: 'implicit.stat_3372524247', text: '+#% to Fire Resistance', type: 'implicit' },
    ],
  },
];

const TEST_RATES: CurrencyRatesSnapshot = {
  league: 'Standard',
  ratesInExalted: {
    exalted: 1,
    chaos: 6,
    divine: 150,
    'omen-of-whittling': 25,
    'iron-rune': 2,
    'fixed-unique-amulet': 40,
    'guiding-palm-of-the-heart': 80,
  },
  divineInExalted: 150,
  chaosInExalted: 6,
  divineInChaos: 25,
  fetchedAt: 1_700_000_000_000,
  source: 'poe.ninja',
  exchangeCatalog: {
    'omen-of-whittling': {
      id: 'omen-of-whittling',
      name: 'Omen of Whittling',
      category: 'Ritual',
      primaryValue: 0.1667,
      valueInExalted: 25,
    },
    'greater-essence-of-haste': {
      id: 'greater-essence-of-haste',
      name: 'Greater Essence of Haste',
      category: 'Essences',
      primaryValue: 0.1,
      valueInExalted: 15,
    },
  },
};

function makeRareRingRaw(overrides: Partial<RawTrade2FetchEntry> = {}): RawTrade2FetchEntry {
  return {
    id: 'rare-ring-1',
    listing: {
      indexed: '2026-12-27T12:00:00Z',
      stash: { name: '  Dump  ', x: 3, y: 5 },
      price: { type: '~price', amount: 12, currency: 'exalted' },
    },
    item: {
      id: 'rare-ring-1',
      w: 1,
      h: 1,
      icon: 'https://web.poecdn.com/ring.png',
      frameType: 2,
      name: 'Brimstone Band',
      typeLine: 'Ruby Ring',
      baseType: 'Ruby Ring',
      ilvl: 78,
      implicitMods: [
        {
          description: '+24% to [Resistances|Fire Resistance]',
          domain: 'implicit',
          hash: 'stat.implicit.stat_3372524247',
        },
      ],
      explicitMods: [
        {
          description: '+72 to maximum Life',
          domain: 'explicit',
          hash: 'stat.explicit.stat_3299347043',
          mods: [{ name: 'Virile', tier: 'P2', level: 64, magnitudes: [{ min: '70', max: '79' }] }],
        },
        {
          description: '+35% to [Resistances|Lightning Resistance]',
          domain: 'explicit',
          hash: 'stat.explicit.stat_1671376347',
          mods: [{ name: 'of the Storm', tier: 'S3', level: 60, magnitudes: [{ min: '31', max: '35' }] }],
        },
      ],
      extended: {
        hashes: {
          implicit: [['implicit.stat_3372524247', [0]]],
          explicit: [
            ['explicit.stat_3299347043', [0]],
            ['explicit.stat_1671376347', [1]],
          ],
        },
      },
    },
    ...overrides,
  };
}

function makeCurrencyRaw(
  id: string,
  typeLine: string,
  stackSize: number,
  stashName: string,
  x: number,
  y: number,
): RawTrade2FetchEntry {
  return {
    id,
    listing: {
      indexed: '2026-12-27T12:00:00Z',
      stash: { name: stashName, x, y },
    },
    item: {
      id,
      w: 1,
      h: 1,
      frameType: 5,
      typeLine,
      stackSize,
      maxStackSize: 20,
    },
  };
}

function makeUniqueRaw(
  id: string,
  name: string,
  typeLine: string,
  variable: boolean,
  stashName = 'Dump',
): RawTrade2FetchEntry {
  return {
    id,
    listing: {
      indexed: '2026-12-27T12:00:00Z',
      stash: { name: stashName, x: 6, y: 1 },
    },
    item: {
      id,
      w: 2,
      h: 3,
      frameType: 3,
      name,
      typeLine,
      baseType: typeLine,
      ilvl: 82,
      explicitMods: [
        {
          description: '50% reduced [Spirit|Spirit]',
          domain: 'explicit',
          hash: 'stat.explicit.stat_3984865854',
          mods: [{ magnitudes: [{ min: '-50', max: '-50' }] }],
        },
        {
          description: '[Allies|Allies] in your [Presence|Presence] deal 18 to 35 added [Attack|Attack] [Fire|Fire] Damage',
          domain: 'explicit',
          hash: 'stat.explicit.stat_849987426',
          mods: [
            {
              magnitudes: variable
                ? [
                    { min: '15', max: '23' },
                    { min: '28', max: '35' },
                  ]
                : [
                    { min: '18', max: '18' },
                    { min: '35', max: '35' },
                  ],
            },
          ],
        },
      ],
    },
  };
}

describe('convertTrade2FetchToStashEntry', () => {
  const matcher = new StatMatcher(TEST_STATS);

  it('converts a rare Trade2 item preserving coordinates, size, price, itemId, and extended stat hashes', () => {
    const raw = makeRareRingRaw();
    const entry = convertTrade2FetchToStashEntry(raw, matcher);

    expect(entry).not.toBeNull();
    expect(entry!.itemId).toBe('rare-ring-1');
    expect(entry!.stashName).toBe('Dump');
    expect(entry!.x).toBe(3);
    expect(entry!.y).toBe(5);
    expect(entry!.w).toBe(1);
    expect(entry!.h).toBe(1);
    expect(entry!.name).toBe('Brimstone Band');
    expect(entry!.typeLine).toBe('Ruby Ring');
    expect(entry!.rarity).toBe('Rare');
    expect(entry!.category).toBe('accessory.ring');
    expect(entry!.stackSize).toBe(1);
    expect(entry!.iconUrl).toBe('https://web.poecdn.com/ring.png');
    expect(entry!.listedPrice).toEqual({ type: '~price', amount: 12, currency: 'exalted' });
    expect(entry!.hasVariableRolls).toBe(true);
    expect(entry!.parsedItem.affixCounts.prefixes).toBe(1);
    expect(entry!.parsedItem.affixCounts.suffixes).toBe(1);

    const expectedStatIds = extractTrade2ExpectedBaseStatIds(raw.item!);
    expect(expectedStatIds.has('stat_3299347043')).toBe(true);
    expect(expectedStatIds.has('stat_1671376347')).toBe(true);
    expect(expectedStatIds.has('stat_3372524247')).toBe(true);
  });

  it('converts currency stacks and detects variable vs fixed-roll uniques', () => {
    const curr = convertTrade2FetchToStashEntry(
      makeCurrencyRaw('chaos-stack', 'Chaos Orb', 15, 'Currency', 0, 2),
      matcher,
    );
    expect(curr).not.toBeNull();
    expect(curr!.rarity).toBe('Currency');
    expect(curr!.stackSize).toBe(15);
    expect(curr!.x).toBe(0);
    expect(curr!.y).toBe(2);

    const variableUnique = convertTrade2FetchToStashEntry(
      makeUniqueRaw('uniq-var', 'Guiding Palm of the Heart', 'Shrine Sceptre', true),
      matcher,
    );
    expect(variableUnique!.rarity).toBe('Unique');
    expect(variableUnique!.w).toBe(2);
    expect(variableUnique!.h).toBe(3);
    expect(variableUnique!.hasVariableRolls).toBe(true);

    const fixedUnique = convertTrade2FetchToStashEntry(
      makeUniqueRaw('uniq-fixed', 'Fixed Unique Amulet', 'Gold Amulet', false),
      matcher,
    );
    expect(fixedUnique!.hasVariableRolls).toBeUndefined();
  });
});

describe('planStashPricing', () => {
  const matcher = new StatMatcher(TEST_STATS);
  const now = 1_700_000_000_000;

  it('partitions cache hits, expired TTL, instant snapshot pricing (stackSize x unitPrice), and Trade2 queue', () => {
    const rareFresh = convertTrade2FetchToStashEntry(
      makeRareRingRaw({ id: 'rare-fresh', item: { ...makeRareRingRaw().item!, id: 'rare-fresh' } }),
      matcher,
    )!;
    const rareExpired = convertTrade2FetchToStashEntry(
      makeRareRingRaw({ id: 'rare-expired', item: { ...makeRareRingRaw().item!, id: 'rare-expired' } }),
      matcher,
    )!;
    const chaosStack = convertTrade2FetchToStashEntry(
      makeCurrencyRaw('chaos-stack', 'Chaos Orb', 10, 'Dump', 1, 0),
      matcher,
    )!;
    const omenStack = convertTrade2FetchToStashEntry(
      makeCurrencyRaw('omen-stack', 'Omen of Whittling', 2, 'Dump', 2, 0),
      matcher,
    )!;
    const essenceStack = convertTrade2FetchToStashEntry(
      makeCurrencyRaw('essence-stack', 'Greater Essence of Haste', 3, 'Dump', 3, 0),
      matcher,
    )!;
    const fixedUnique = convertTrade2FetchToStashEntry(
      makeUniqueRaw('uniq-fixed', 'Fixed Unique Amulet', 'Gold Amulet', false),
      matcher,
    )!;
    const variableUnique = convertTrade2FetchToStashEntry(
      makeUniqueRaw('uniq-var', 'Guiding Palm of the Heart', 'Shrine Sceptre', true),
      matcher,
    )!;

    const existingCache: Record<string, CachedItemPrice> = {
      'rare-fresh': {
        itemId: 'rare-fresh',
        estimatedExalted: 35,
        estimatedChaos: 35 / 6,
        estimatedDivine: 35 / 150,
        displayPrice: '35 ex',
        confidence: 78,
        source: 'trade2',
        pricedAt: now - 3_600_000, // 1h old -> fresh
        staleAfterMs: DEFAULT_STASH_PRICE_TTL_MS,
      },
      'rare-expired': {
        itemId: 'rare-expired',
        estimatedExalted: 20,
        displayPrice: '20 ex',
        confidence: 65,
        source: 'trade2',
        pricedAt: now - (DEFAULT_STASH_PRICE_TTL_MS + 60_000), // expired
        staleAfterMs: DEFAULT_STASH_PRICE_TTL_MS,
      },
    };

    const plan = planStashPricing(
      [rareFresh, rareExpired, chaosStack, omenStack, essenceStack, fixedUnique, variableUnique],
      existingCache,
      TEST_RATES,
      now,
      { priceRaresViaTrade2: true },
    );

    expect(plan.cacheHits.map((h) => h.entry.itemId)).toEqual(['rare-fresh']);
    expect(plan.snapshotPriced.map((s) => s.entry.itemId)).toEqual([
      'chaos-stack',
      'omen-stack',
      'essence-stack',
      'uniq-fixed',
    ]);
    expect(plan.tradeQueue.map((q) => q.itemId)).toEqual(['rare-expired', 'uniq-var']);

    // Verify stackSize * unitPrice multiplication
    const chaosPrice = plan.mergedCache['chaos-stack']!;
    expect(chaosPrice.estimatedExalted).toBe(60); // 10 * 6
    const omenPrice = plan.mergedCache['omen-stack']!;
    expect(omenPrice.estimatedExalted).toBe(50); // 2 * 25
    const essencePrice = plan.mergedCache['essence-stack']!;
    expect(essencePrice.estimatedExalted).toBe(45); // 3 * 15
    const fixedUniquePrice = plan.mergedCache['uniq-fixed']!;
    expect(fixedUniquePrice.estimatedExalted).toBe(40);

    // Total so far: 35 (cache) + 60 + 50 + 45 + 40 = 230 ex
    expect(plan.totals.totalValueExalted).toBe(230);
    expect(plan.totals.pricedCount).toBe(5);
    expect(plan.totals.pendingCount).toBe(2);
  });

  it('purges entries older than 7 days and computes tab totals accurately', () => {
    const cache: Record<string, CachedItemPrice> = {
      keep: {
        itemId: 'keep',
        estimatedExalted: 100,
        displayPrice: '100 ex',
        confidence: 90,
        source: 'snapshot',
        pricedAt: now - 24 * 3_600_000,
        staleAfterMs: DEFAULT_STASH_PRICE_TTL_MS,
      },
      purge: {
        itemId: 'purge',
        estimatedExalted: 500,
        displayPrice: '3.3 div',
        confidence: 80,
        source: 'trade2',
        pricedAt: now - (DEFAULT_STASH_CACHE_MAX_AGE_MS + 1000),
        staleAfterMs: DEFAULT_STASH_PRICE_TTL_MS,
      },
    };
    const purged = purgeStaleStashCache(cache, now);
    expect(Object.keys(purged)).toEqual(['keep']);

    const item = convertTrade2FetchToStashEntry(
      makeCurrencyRaw('keep', 'Divine Orb', 1, 'Dump', 0, 0),
      matcher,
    )!;
    const totals = computeStashTotals([item], purged, TEST_RATES);
    expect(totals.totalValueExalted).toBe(100);
    expect(totals.totalValueDivine).toBeCloseTo(100 / 150, 3);
    expect(totals.pricedCount).toBe(1);
    expect(totals.pendingCount).toBe(0);

    const snap = buildStashScanSnapshot({
      league: 'Standard',
      accountName: 'Player#1234',
      tabName: 'Dump',
      items: [item],
      priceCache: purged,
      rates: TEST_RATES,
      scannedAt: now,
      discoveredTabs: ['Dump', 'Sales'],
    });
    expect(snap.tabType).toBe('standard');
    expect(snap.gridCols).toBe(12);
    expect(snap.gridRows).toBe(12);
    expect(snap.totalValueExalted).toBe(100);
    expect(snap.discoveredTabs).toEqual(['Dump', 'Sales']);
  });
});

describe('tab matching and TradeClient.searchPublicStashTab', () => {
  const matcher = new StatMatcher(TEST_STATS);

  it('matches tab names ignoring case and surrounding whitespace', () => {
    expect(matchStashTabName('  Dump  ', 'dump')).toBe(true);
    expect(matchStashTabName('Dump', 'Sales')).toBe(false);
    expect(matchStashTabName('', 'Dump')).toBe(false);

    const entries = [
      convertTrade2FetchToStashEntry(makeCurrencyRaw('a', 'Chaos Orb', 1, '  Dump ', 0, 0), matcher)!,
      convertTrade2FetchToStashEntry(makeCurrencyRaw('b', 'Chaos Orb', 2, 'dump', 1, 0), matcher)!,
      convertTrade2FetchToStashEntry(makeCurrencyRaw('c', 'Chaos Orb', 3, 'Sales', 2, 0), matcher)!,
    ];

    expect(extractDiscoveredTabs(entries)).toEqual(['Dump', 'Sales']);
    expect(filterEntriesByTab(entries, '  DUMP ').map((e) => e.itemId)).toEqual(['a', 'b']);
  });

  it('sends account + status=any + sort indexed desc + sale_type=unpriced and fetches in batches of 10', async () => {
    const capturedRequests: HttpRequest[] = [];
    const ids = Array.from({ length: 12 }, (_, i) => `id-${i + 1}`);

    const transport: HttpTransport = {
      async request(req) {
        capturedRequests.push(req);
        if (req.method === 'POST') {
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({ id: 'q-stash-1', total: 12, result: ids }),
          };
        }
        const batchPart = req.url.split('/api/trade2/fetch/')[1]!.split('?')[0]!;
        const batchIds = batchPart.split(',');
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({
            result: batchIds.map((id) => makeCurrencyRaw(id, 'Chaos Orb', 1, 'Dump', 0, 0)),
          }),
        };
      },
    };

    const client = new TradeClient({ transport });
    const res = await client.searchPublicStashTab({
      league: 'Standard',
      accountName: 'Hero#1234',
      onlyUnpriced: true,
    });

    expect(capturedRequests).toHaveLength(3); // 1 search + 2 fetch batches (10 + 2)
    const searchBody = JSON.parse(capturedRequests[0]!.body!);
    expect(searchBody.query.status.option).toBe('any');
    expect(searchBody.query.filters.trade_filters.filters.account.input).toBe('Hero#1234');
    expect(searchBody.query.filters.trade_filters.filters.sale_type.option).toBe('unpriced');
    expect(searchBody.sort.indexed).toBe('desc');
    expect(res.entries).toHaveLength(12);
    expect(res.entries[0]!.listing?.['stash']).toEqual({ name: 'Dump', x: 0, y: 0 });
  });

  it('partitions >100 results by category, deduplicates by itemId, and flags truncated buckets', async () => {
    const globalIds = Array.from({ length: 100 }, (_, i) => `item-${i + 1}`);
    const searchCategories: string[] = [];

    const transport: HttpTransport = {
      async request(req) {
        if (req.method === 'POST') {
          const body = JSON.parse(req.body!) as {
            query?: { filters?: { type_filters?: { filters?: { category?: { option?: string } } } } };
          };
          const cat = body.query?.filters?.type_filters?.filters?.category?.option;
          if (!cat) {
            return {
              status: 200,
              headers: {},
              body: JSON.stringify({ id: 'q-global', total: 140, result: globalIds }),
            };
          }
          searchCategories.push(cat);
          if (cat === 'currency') {
            // Overlap item-1 & item-2 + add 2 new items
            return {
              status: 200,
              headers: {},
              body: JSON.stringify({
                id: 'q-currency',
                total: 4,
                result: ['item-1', 'item-2', 'curr-101', 'curr-102'],
              }),
            };
          }
          if (cat === 'map') {
            // Still truncated (>100)
            return {
              status: 200,
              headers: {},
              body: JSON.stringify({
                id: 'q-map',
                total: 120,
                result: ['item-3', 'map-103'],
              }),
            };
          }
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({ id: `q-${cat}`, total: 0, result: [] }),
          };
        }

        const batchPart = req.url.split('/api/trade2/fetch/')[1]!.split('?')[0]!;
        const batchIds = batchPart.split(',');
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({
            result: batchIds.map((id) => makeCurrencyRaw(id, 'Chaos Orb', 1, 'Monney', 0, 0)),
          }),
        };
      },
    };

    const client = new TradeClient({ transport });
    const res = await client.searchPublicStashTab({
      league: 'Standard',
      accountName: 'Hero#1234',
      onlyUnpriced: false,
    });

    expect(searchCategories).toEqual([
      'currency',
      'map',
      'jewel',
      'weapon',
      'armour',
      'accessory',
      'flask',
    ]);
    expect(res.totalReported).toBe(140);
    expect(res.truncated).toBe(true);
    // 100 global + 3 truly new (curr-101, curr-102, map-103) = 103 unique items
    expect(res.entries).toHaveLength(103);
    const uniqueIds = new Set(res.entries.map((e) => String(e.item?.['id'] ?? e.id)));
    expect(uniqueIds.size).toBe(103);
  });
});

describe('multi-tab wealth summary and fast snapshot mode', () => {
  const matcher = new StatMatcher(TEST_STATS);
  const now = 1_700_000_000_000;

  function makeWaystoneRaw(id: string, tier: number, stashName: string): RawTrade2FetchEntry {
    return {
      id,
      listing: {
        indexed: '2026-12-27T12:00:00Z',
        stash: { name: stashName, x: 0, y: 0 },
      },
      item: {
        id,
        w: 1,
        h: 1,
        frameType: 2,
        typeLine: `Waystone (Tier ${tier})`,
        properties: [{ name: 'Waystone Tier', values: [[String(tier), 0]] }],
      },
    };
  }

  it('prices Waystones & specialized tabs locally and queues 0 items when priceRaresViaTrade2=false', () => {
    const ws1 = convertTrade2FetchToStashEntry(makeWaystoneRaw('ws-1', 15, 'XV'), matcher)!;
    const ws2 = convertTrade2FetchToStashEntry(makeWaystoneRaw('ws-2', 15, 'XV'), matcher)!;
    const ws16 = convertTrade2FetchToStashEntry(makeWaystoneRaw('ws-3', 16, 'XVI'), matcher)!;
    const essence = convertTrade2FetchToStashEntry(
      makeCurrencyRaw('ess-1', 'Greater Essence of Haste', 2, 'Essences', 0, 0),
      matcher,
    )!;
    const omen = convertTrade2FetchToStashEntry(
      makeCurrencyRaw('om-1', 'Omen of Whittling', 1, 'Rituel', 0, 0),
      matcher,
    )!;
    const rare = convertTrade2FetchToStashEntry(makeRareRingRaw(), matcher)!;

    const plan = planStashPricing(
      [ws1, ws2, ws16, essence, omen, rare],
      {},
      TEST_RATES,
      now,
      // Default: priceRaresViaTrade2 = false
    );

    expect(plan.tradeQueue).toHaveLength(0);
    expect(plan.unpricedEntries.map((e) => e.itemId)).toEqual(['rare-ring-1']);
    expect(plan.mergedCache['ws-1']?.estimatedExalted).toBe(DEFAULT_WAYSTONE_TIER_PRICES_EX[15]);
    expect(plan.mergedCache['ws-3']?.estimatedExalted).toBe(DEFAULT_WAYSTONE_TIER_PRICES_EX[16]);
    expect(plan.mergedCache['ess-1']?.estimatedExalted).toBe(30); // 2 * 15
    expect(plan.mergedCache['om-1']?.estimatedExalted).toBe(25);
    expect(plan.totals.unpricedCount).toBe(1);
    expect(plan.totals.pricedCount).toBe(5);
  });

  it('aggregates multi-tab totals, infers tab types, groups identical stacks, and computes delta', () => {
    const ws1 = convertTrade2FetchToStashEntry(makeWaystoneRaw('ws-1', 15, 'XV'), matcher)!;
    const ws2 = convertTrade2FetchToStashEntry(makeWaystoneRaw('ws-2', 15, 'XV'), matcher)!;
    const essence = convertTrade2FetchToStashEntry(
      makeCurrencyRaw('ess-1', 'Greater Essence of Haste', 4, 'Essences', 0, 0),
      matcher,
    )!;
    const chaos = convertTrade2FetchToStashEntry(
      makeCurrencyRaw('ch-1', 'Chaos Orb', 2, 'Monney', 0, 0),
      matcher,
    )!;
    const omen = convertTrade2FetchToStashEntry(
      makeCurrencyRaw('om-1', 'Omen of Whittling', 1, 'Rituel', 0, 0),
      matcher,
    )!;
    const rare = convertTrade2FetchToStashEntry(makeRareRingRaw(), matcher)!;

    const plan = planStashPricing([ws1, ws2, essence, chaos, omen, rare], {}, TEST_RATES, now);
    const prevHistory: StashHistoryEntry = {
      timestamp: now - 3_600_000,
      league: 'Standard',
      totalExalted: 80,
      totalDivine: 80 / 150,
      byTab: {},
    };

    const summary = buildStashWealthSummary(
      [ws1, ws2, essence, chaos, omen, rare],
      plan.mergedCache,
      prevHistory,
      { groupIdentical: true, rates: TEST_RATES },
    );

    // Essences (60) + Rituel (25) + Monney (12) + XV (5+5=10) = 107 ex
    expect(summary.totalExalted).toBe(107);
    expect(summary.deltaExalted).toBe(27);
    expect(summary.unpricedCount).toBe(1);
    expect(summary.tabs.map((t) => t.tabName)).toEqual(['Essences', 'Rituel', 'Monney', 'XV', 'Dump']);
    expect(summary.tabs.map((t) => t.inferredTabType)).toEqual([
      'essence',
      'ritual',
      'currency',
      'map',
      'stash',
    ]);
    expect(inferStashTabType('XVI', [])).toBe('map');

    // Verify identical T15 waystones grouped into one row of stackSize=2 (10 ex total)
    const wsRow = summary.rows.find((r) => r.tabName === 'XV');
    expect(wsRow).toBeDefined();
    expect(wsRow!.stackSize).toBe(2);
    expect(wsRow!.totalExalted).toBe(10);
    expect(wsRow!.isGrouped).toBe(true);

    // Verify rows sorted descending with unpriced last
    expect(summary.rows[0]!.displayName).toBe('Greater Essence of Haste');
    expect(summary.rows[summary.rows.length - 1]!.source).toBe('unpriced');
  });

  it('deduplicates stash history within 15m and caps at 90 entries', () => {
    let hist: StashHistoryEntry[] = [];
    hist = appendStashHistoryEntry(hist, {
      timestamp: now,
      league: 'Standard',
      totalExalted: 10,
      totalDivine: 0.1,
      byTab: { Monney: 10 },
    });
    hist = appendStashHistoryEntry(hist, {
      timestamp: now + 5 * 60_000,
      league: 'Standard',
      totalExalted: 15,
      totalDivine: 0.15,
      byTab: { Monney: 15 },
    });
    expect(hist).toHaveLength(1);
    expect(hist[0]!.totalExalted).toBe(15);

    for (let i = 1; i <= 95; i++) {
      hist = appendStashHistoryEntry(hist, {
        timestamp: now + i * 20 * 60_000,
        league: 'Standard',
        totalExalted: i,
        totalDivine: 0.1,
        byTab: {},
      });
    }
    expect(hist).toHaveLength(STASH_HISTORY_MAX_ENTRIES);
  });
});

describe('STASH_SCAN_GROUPS, selectGroupsToScan, mergeGroupSnapshots, and desc+asc 2-pass', () => {
  const matcher = new StatMatcher(TEST_STATS);
  const now = 1_700_000_000_000;

  it('uses only official Trade2 category.option IDs present in VALID_TRADE2_CATEGORIES', () => {
    expect(DEFAULT_ENABLED_STASH_GROUPS).not.toContain('gear');
    expect(DEFAULT_ENABLED_STASH_GROUPS).toContain('currency');
    expect(DEFAULT_ENABLED_STASH_GROUPS).toContain('runes');
    expect(DEFAULT_ENABLED_STASH_GROUPS).toContain('ritual_fragments');
    expect(DEFAULT_ENABLED_STASH_GROUPS).toContain('maps');

    for (const group of STASH_SCAN_GROUPS) {
      // `runes` is populated locally from parent `currency` in multi-group scans;
      // single-group refresh always maps to at least 1 valid Trade2 category.
      expect(
        buildDisjointSearchSpecs([group.id], { singleGroup: true }).length,
      ).toBeGreaterThan(0);
      for (const cat of group.categories) {
        expect(
          VALID_TRADE2_CATEGORIES.has(cat),
          `Invalid Trade2 category "${cat}" in group "${group.id}"`,
        ).toBe(true);
      }
    }
  });

  it('selects groups accurately for stale, all, and single modes respecting freshness TTL', () => {
    const ttlMs = 15 * 60_000;
    const snapshots: Partial<Record<StashScanGroupId, StashGroupSnapshot>> = {
      currency: {
        groupId: 'currency',
        scannedAt: now - 5 * 60_000, // fresh (5m < 15m)
        items: [],
        totalReported: 0,
        truncated: false,
      },
      runes: {
        groupId: 'runes',
        scannedAt: now - 20 * 60_000, // stale (20m >= 15m)
        items: [],
        totalReported: 0,
        truncated: false,
      },
      // ritual_fragments missing -> stale
      maps: {
        groupId: 'maps',
        scannedAt: now - 2 * 60_000,
        items: [],
        totalReported: 0,
        truncated: false,
        error: 'previous timeout', // errored -> rescan
      },
    };

    expect(
      selectGroupsToScan(DEFAULT_ENABLED_STASH_GROUPS, snapshots, {
        mode: 'stale',
        ttlMs,
        now,
      }),
    ).toEqual(['runes', 'ritual_fragments', 'maps', 'uniques']);

    expect(
      selectGroupsToScan(DEFAULT_ENABLED_STASH_GROUPS, snapshots, {
        mode: 'all',
        ttlMs,
        now,
      }),
    ).toEqual(['currency', 'runes', 'ritual_fragments', 'maps', 'uniques']);

    expect(
      selectGroupsToScan(DEFAULT_ENABLED_STASH_GROUPS, snapshots, {
        mode: 'single',
        singleGroupId: 'gear',
        ttlMs,
        now,
      }),
    ).toEqual(['gear']);
  });

  it('merges multiple group snapshots, deduplicates by itemId, tracks truncated & delta', () => {
    const sharedOmen = convertTrade2FetchToStashEntry(
      makeCurrencyRaw('omen-shared', 'Omen of Whittling', 2, 'Rituel', 0, 0),
      matcher,
    )!;
    const chaos = convertTrade2FetchToStashEntry(
      makeCurrencyRaw('chaos-1', 'Chaos Orb', 5, 'Monney', 0, 0),
      matcher,
    )!;
    const ws = convertTrade2FetchToStashEntry(
      {
        id: 'ws-15',
        listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: 'XV', x: 0, y: 0 } },
        item: {
          id: 'ws-15',
          w: 1,
          h: 1,
          frameType: 2,
          typeLine: 'Waystone (Tier 15)',
          properties: [{ name: 'Waystone Tier', values: [['15', 0]] }],
        },
      },
      matcher,
    )!;

    const snapshots: Partial<Record<StashScanGroupId, StashGroupSnapshot>> = {
      currency: {
        groupId: 'currency',
        scannedAt: now - 60_000,
        items: [chaos, sharedOmen],
        totalReported: 2,
        truncated: false,
      },
      ritual_fragments: {
        groupId: 'ritual_fragments',
        scannedAt: now - 30_000,
        items: [sharedOmen], // duplicate itemId across parent `currency` and `currency.omen`
        totalReported: 1,
        truncated: false,
      },
      maps: {
        groupId: 'maps',
        scannedAt: now - 10_000,
        items: [ws],
        totalReported: 240,
        truncated: true,
      },
    };

    const plan = planStashPricing([chaos, sharedOmen, ws], {}, TEST_RATES, now);
    const merged = mergeGroupSnapshots(
      snapshots,
      ['currency', 'ritual_fragments', 'maps'],
      {
        prices: plan.mergedCache,
        previousSnapshot: { totalValueExalted: 60 },
        rates: TEST_RATES,
      },
    );

    expect(merged.items).toHaveLength(3); // deduplicated!
    expect(merged.truncated).toBe(true);
    expect(merged.totalReported).toBe(240);
    // Omen (50) + Chaos (30) + Waystone T15 (5) = 85 ex
    expect(merged.summary.totalExalted).toBe(85);
    expect(merged.summary.deltaExalted).toBe(25);
    expect(merged.summary.tabs.map((t) => t.tabName)).toEqual(['Rituel', 'Monney', 'XV']);
    expect(merged.summary.tabs[2]?.lastScannedAt).toBe(now - 10_000);
  });

  it('performs desc + asc 2-pass per category when total > 100 and deduplicates by itemId', async () => {
    const sortsSeen: string[] = [];
    const descIds = Array.from({ length: 100 }, (_, i) => `d-${i + 1}`);
    const ascIds = ['d-100', 'd-99', 'a-1', 'a-2']; // 2 overlapping + 2 new

    const transport: HttpTransport = {
      async request(req) {
        if (req.method === 'POST') {
          const body = JSON.parse(req.body!) as { sort: { indexed: string } };
          sortsSeen.push(body.sort.indexed);
          const ids = body.sort.indexed === 'desc' ? descIds : ascIds;
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({
              id: `q-${body.sort.indexed}`,
              total: 102,
              result: ids,
            }),
          };
        }
        const batchPart = req.url.split('/api/trade2/fetch/')[1]!.split('?')[0]!;
        const batchIds = batchPart.split(',');
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({
            result: batchIds.map((id) => makeCurrencyRaw(id, 'Chaos Orb', 1, 'Monney', 0, 0)),
          }),
        };
      },
    };

    const client = new TradeClient({ transport });
    const res = await client.searchPublicStashCategories({
      league: 'Standard',
      accountName: 'Hero#1234',
      categories: ['currency'],
      onlyUnpriced: true,
    });

    expect(sortsSeen).toEqual(['desc', 'asc']);
    // 100 desc + 2 new asc = 102 unique -> covers full totalHits so truncated=false!
    expect(res.entries).toHaveLength(102);
    expect(res.totalReported).toBe(102);
    expect(res.truncated).toBe(false);
  });

  it('prices rare/corrupted Waystones by tier (incl. Monster Level fallback) and upgrades cached unpriced entries', () => {
    const rareWs15 = convertTrade2FetchToStashEntry(
      {
        id: 'ws-rare-15',
        listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: '1', x: 0, y: 0 } },
        item: {
          id: 'ws-rare-15',
          w: 1,
          h: 1,
          frameType: 2,
          name: 'Nightmare Control',
          typeLine: 'Waystone (Tier 15)',
          baseType: 'Waystone (Tier 15)',
          corrupted: true,
          properties: [{ name: 'Monster Level', values: [['79', 0]] }],
        },
      },
      matcher,
    )!;

    const mlvlFallbackWs16 = convertTrade2FetchToStashEntry(
      {
        id: 'ws-mlvl-16',
        listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: '1', x: 1, y: 0 } },
        item: {
          id: 'ws-mlvl-16',
          w: 1,
          h: 1,
          frameType: 1,
          name: 'Corrupted Passage',
          typeLine: 'Waystone',
          corrupted: true,
          properties: [{ name: 'Monster Level', values: [['80', 0]] }],
        },
      },
      matcher,
    )!;

    expect(extractWaystoneTier(rareWs15)).toBe(15);
    expect(extractWaystoneTier(mlvlFallbackWs16)).toBe(16);

    // Simulate a previous scan that left an `unpriced` placeholder in cache
    const stalePlaceholderCache: Record<string, CachedItemPrice> = {
      'ws-rare-15': {
        itemId: 'ws-rare-15',
        displayPrice: '-',
        confidence: 0,
        source: 'unpriced',
        pricedAt: now - 60_000,
        staleAfterMs: DEFAULT_STASH_PRICE_TTL_MS,
      },
    };

    const plan = planStashPricing([rareWs15, mlvlFallbackWs16], stalePlaceholderCache, TEST_RATES, now);
    expect(plan.mergedCache['ws-rare-15']?.source).toBe('snapshot');
    expect(plan.mergedCache['ws-rare-15']?.estimatedExalted).toBe(DEFAULT_WAYSTONE_TIER_PRICES_EX[15]);
    expect(plan.mergedCache['ws-mlvl-16']?.source).toBe('snapshot');
    expect(plan.mergedCache['ws-mlvl-16']?.estimatedExalted).toBe(DEFAULT_WAYSTONE_TIER_PRICES_EX[16]);
  });

  it('infers Djinn Barya / Inscribed Ultimatum as map, labels numeric map tabs as Maps #N, and validates ritual_fragments', () => {
    const barya = convertTrade2FetchToStashEntry(
      {
        id: 'barya-1',
        listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: '1', x: 0, y: 0 } },
        item: {
          id: 'barya-1',
          w: 1,
          h: 1,
          frameType: 5,
          typeLine: 'Djinn Barya',
          properties: [{ name: 'Area Level', values: [['43', 0]] }],
        },
      },
      matcher,
    )!;
    const ultimatum = convertTrade2FetchToStashEntry(
      {
        id: 'ult-1',
        listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: '1', x: 1, y: 0 } },
        item: {
          id: 'ult-1',
          w: 1,
          h: 1,
          frameType: 5,
          typeLine: 'Inscribed Ultimatum',
          properties: [{ name: 'Area Level', values: [['43', 0]] }],
        },
      },
      matcher,
    )!;

    expect(barya.category).toBe('map.barya');
    expect(ultimatum.category).toBe('map.ultimatum');
    expect(inferStashTabType('1', [barya, ultimatum])).toBe('map');
    expect(formatStashTabLabel('1', 'map')).toBe('Maps #1');
    expect(formatStashTabLabel('Monney', 'currency')).toBe('Monney');

    const summary = buildStashWealthSummary([barya, ultimatum], {}, null, { rates: TEST_RATES });
    expect(summary.tabs[0]?.displayLabel).toBe('Maps #1');

    const rfGroup = STASH_SCAN_GROUPS.find((g) => g.id === 'ritual_fragments')!;
    // `currency.omen` is intentionally excluded from `ritual_fragments` because parent `currency` already covers it
    expect(rfGroup.categories).not.toContain('currency.omen');
    expect(rfGroup.categories).toContain('map.fragment');
    expect(rfGroup.categories).toContain('map.breachstone');
    expect(rfGroup.categories).toContain('map.bosskey');
    for (const cat of rfGroup.categories) {
      expect(VALID_TRADE2_CATEGORIES.has(cat)).toBe(true);
    }
  });

  it('prices Forgemarks (e.g. Sanguar Resin keyed under crimson-copper) via unified exchange lookup', () => {
    const ratesWithForgemark: CurrencyRatesSnapshot = {
      ...TEST_RATES,
      exchangeCatalog: {
        ...TEST_RATES.exchangeCatalog,
        'crimson-copper': {
          id: 'crimson-copper',
          name: 'Sanguar Resin',
          category: 'Forgemarks',
          primaryValue: 0.02431,
          valueInExalted: 8.75,
        },
      },
    };

    const resin = convertTrade2FetchToStashEntry(
      makeCurrencyRaw('resin-1', 'Sanguar Resin', 3, 'Monney', 0, 0),
      matcher,
    )!;
    const plan = planStashPricing([resin], {}, ratesWithForgemark, now);

    expect(plan.snapshotPriced).toHaveLength(1);
    expect(plan.mergedCache['resin-1']?.source).toBe('snapshot');
    expect(plan.mergedCache['resin-1']?.estimatedExalted).toBeCloseTo(26.25, 2); // 3 * 8.75
    expect(plan.unpricedEntries).toHaveLength(0);
  });

  it('selects all unpriced items including non-Rare Djinn Barya & Inscribed Ultimatum for forceSearch queue', () => {
    const barya = convertTrade2FetchToStashEntry(
      {
        id: 'barya-u1',
        listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: '1', x: 0, y: 0 } },
        item: {
          id: 'barya-u1',
          w: 1,
          h: 1,
          frameType: 5,
          typeLine: 'Djinn Barya',
          properties: [{ name: 'Area Level', values: [['43', 0]] }],
        },
      },
      matcher,
    )!;
    const ultimatum = convertTrade2FetchToStashEntry(
      {
        id: 'ult-u1',
        listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: '1', x: 1, y: 0 } },
        item: {
          id: 'ult-u1',
          w: 1,
          h: 1,
          frameType: 0,
          typeLine: 'Inscribed Ultimatum',
          properties: [{ name: 'Area Level', values: [['43', 0]] }],
        },
      },
      matcher,
    )!;
    const chaos = convertTrade2FetchToStashEntry(
      makeCurrencyRaw('chaos-p1', 'Chaos Orb', 5, 'Monney', 0, 0),
      matcher,
    )!;
    const rare = convertTrade2FetchToStashEntry(makeRareRingRaw(), matcher)!;

    const priceCache: Record<string, CachedItemPrice> = {
      'chaos-p1': {
        itemId: 'chaos-p1',
        estimatedExalted: 30,
        displayPrice: '30 ex',
        confidence: 95,
        source: 'snapshot',
        pricedAt: now,
        staleAfterMs: DEFAULT_STASH_PRICE_TTL_MS,
      },
      'ult-u1': {
        itemId: 'ult-u1',
        displayPrice: '-',
        confidence: 0,
        source: 'unpriced',
        pricedAt: now,
        staleAfterMs: DEFAULT_STASH_PRICE_TTL_MS,
      },
    };

    const allQueue = selectUnpricedItemsForTrade2([barya, ultimatum, chaos, rare], priceCache, null);
    expect(allQueue.map((e) => e.itemId)).toEqual(['barya-u1', 'ult-u1', 'rare-ring-1']);

    const tab1Queue = selectUnpricedItemsForTrade2([barya, ultimatum, chaos, rare], priceCache, '1');
    expect(tab1Queue.map((e) => e.itemId)).toEqual(['barya-u1', 'ult-u1']);
  });

  it('excludes no-listings items from unpriced count and from subsequent Trade2 queues', () => {
    const barya1 = convertTrade2FetchToStashEntry(
      {
        id: 'barya-nl-1',
        listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: '1', x: 0, y: 0 } },
        item: {
          id: 'barya-nl-1',
          w: 1,
          h: 1,
          frameType: 5,
          typeLine: 'Djinn Barya',
          properties: [{ name: 'Area Level', values: [['28', 0]] }],
        },
      },
      matcher,
    )!;
    const barya2 = convertTrade2FetchToStashEntry(
      {
        id: 'barya-u-2',
        listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: '1', x: 1, y: 0 } },
        item: {
          id: 'barya-u-2',
          w: 1,
          h: 1,
          frameType: 5,
          typeLine: 'Djinn Barya',
          properties: [{ name: 'Area Level', values: [['40', 0]] }],
        },
      },
      matcher,
    )!;

    const cache: Record<string, CachedItemPrice> = {
      'barya-nl-1': {
        itemId: 'barya-nl-1',
        displayPrice: '-',
        confidence: 0,
        source: 'no-listings',
        pricedAt: now,
        staleAfterMs: DEFAULT_STASH_PRICE_TTL_MS,
      },
      'barya-u-2': {
        itemId: 'barya-u-2',
        displayPrice: '-',
        confidence: 0,
        source: 'unpriced',
        pricedAt: now,
        staleAfterMs: DEFAULT_STASH_PRICE_TTL_MS,
      },
    };

    expect(selectUnpricedItemsForTrade2([barya1, barya2], cache, '1').map((e) => e.itemId)).toEqual([
      'barya-u-2',
    ]);
    const summary = buildStashWealthSummary([barya1, barya2], cache, null, { rates: TEST_RATES });
    expect(summary.unpricedCount).toBe(1);
    expect(summary.noListingsCount).toBe(1);
    expect(summary.rows.find((r) => r.primaryItem.itemId === 'barya-nl-1')?.source).toBe('no-listings');
  });

  it('uses 1 global search when total <= 100 and partitions Ritual/Fragments/Runes/Maps locally', async () => {
    const searchBodies: unknown[] = [];
    const transport: HttpTransport = {
      async request(req) {
        if (req.method === 'POST') {
          searchBodies.push(JSON.parse(req.body!));
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({
              id: 'q-single-global',
              total: 5,
              result: ['c1', 'r1', 'rit1', 'm1', 'g1'],
            }),
          };
        }
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({
            result: [
              makeCurrencyRaw('c1', 'Chaos Orb', 5, 'Monney', 0, 0),
              makeCurrencyRaw('r1', 'Lesser Iron Rune', 2, 'Runes', 0, 0),
              {
                id: 'rit1',
                listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: 'Rituel', x: 0, y: 0 } },
                item: { id: 'rit1', w: 1, h: 1, frameType: 5, typeLine: 'Omen of Resurgence' },
              },
              {
                id: 'm1',
                listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: '1', x: 0, y: 0 } },
                item: { id: 'm1', w: 1, h: 1, frameType: 0, typeLine: 'Djinn Barya' },
              },
              makeRareRingRaw(),
            ],
          }),
        };
      },
    };

    const client = new TradeClient({ transport });
    const res = await client.searchPublicStashTab({
      league: 'Standard',
      accountName: 'Hero#1234',
      onlyUnpriced: true,
      partitionOnTruncate: false,
    });

    // Strictly 1 search call without any category.option restriction
    expect(searchBodies).toHaveLength(1);
    const body = searchBodies[0] as { query: { filters: { type_filters?: unknown } } };
    expect(body.query.filters.type_filters).toBeUndefined();
    expect(res.truncated).toBe(false);
    expect(res.totalHits).toBe(5);

    const entries = res.entries
      .map((raw) => convertTrade2FetchToStashEntry(raw, matcher))
      .filter((e): e is NonNullable<typeof e> => e !== null);

    expect(classifyStashItemGroup(entries[0]!)).toBe('currency');
    expect(classifyStashItemGroup(entries[1]!)).toBe('runes');
    expect(classifyStashItemGroup(entries[2]!)).toBe('ritual_fragments');
    expect(classifyStashItemGroup(entries[3]!)).toBe('maps');
    expect(classifyStashItemGroup(entries[4]!)).toBe('gear');

    const grouped = partitionEntriesIntoGroupSnapshots(entries, now, { truncated: false });
    expect(grouped.currency?.items).toHaveLength(1);
    expect(grouped.runes?.items).toHaveLength(1);
    expect(grouped.ritual_fragments?.items).toHaveLength(1);
    expect(grouped.maps?.items).toHaveLength(1);
    expect(grouped.gear?.items).toHaveLength(1);
  });

  it('stops immediately on first HTTP 429 in searchPublicStashCategories without retrying or firing next category', async () => {
    let searchCalls = 0;
    const transport: HttpTransport = {
      async request(req) {
        if (req.method === 'POST') {
          searchCalls++;
          return {
            status: 429,
            headers: {
              'x-rate-limit-policy': 'trade-search-request-limit',
              'retry-after': '2',
            },
            body: JSON.stringify({ error: { message: 'Too Many Requests' } }),
          };
        }
        throw new Error('fetch should never run after 429');
      },
    };

    const client = new TradeClient({ transport });
    await expect(
      client.searchPublicStashCategories({
        league: 'Standard',
        accountName: 'Hero#1234',
        categories: ['currency.omen', 'map.fragment', 'map.breachstone'],
        onlyUnpriced: true,
      }),
    ).rejects.toThrow(/429/);

    expect(searchCalls).toBe(1);
    expect(client.rateLimiter.getBlockedUntilMs(['trade-search-request-limit'])).toBeGreaterThan(
      Date.now(),
    );
  });

  it('keeps STASH_SCAN_GROUPS strictly non-overlapping and collapses multi-group fallback cleanly', () => {
    const seen = new Set<string>();
    for (const group of STASH_SCAN_GROUPS) {
      for (const cat of group.categories) {
        expect(seen.has(cat)).toBe(false);
        seen.add(cat);
      }
    }
    // No group duplicates `currency.*` when parent `currency` is already defined
    expect([...seen].filter((c) => c.startsWith('currency.'))).toEqual([]);

    // Default multi-group fallback collapses to just 2 disjoint parent searches (`currency` + `map`)
    expect(buildDisjointSearchCategories(DEFAULT_ENABLED_STASH_GROUPS)).toEqual([
      'currency',
      'map',
    ]);
    // Single-group manual refresh on `runes` targets `currency.socketable` only
    expect(buildDisjointSearchCategories(['runes'], { singleGroup: true })).toEqual([
      'currency.socketable',
    ]);
    // Single-group manual refresh on `maps` collapses to 1 single `map` search
    expect(buildDisjointSearchCategories(['maps'], { singleGroup: true })).toEqual(['map']);
  });

  it('routes public Unique tab items to dedicated uniques group even when gear is disabled, and uses rarity=unique spec', async () => {
    const uniqueRaw: RawTrade2FetchEntry = {
      id: 'uniq-1',
      listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: 'Uniques', x: 0, y: 0 } },
      item: {
        id: 'uniq-1',
        w: 2,
        h: 3,
        frameType: 3,
        name: 'Goldrim',
        typeLine: 'Leather Cap',
      },
    };
    const uniqueEntry = convertTrade2FetchToStashEntry(uniqueRaw, matcher)!;
    expect(classifyStashItemGroup(uniqueEntry)).toBe('uniques');
    expect(DEFAULT_ENABLED_STASH_GROUPS).toContain('uniques');
    expect(DEFAULT_ENABLED_STASH_GROUPS).not.toContain('gear');

    const grouped = partitionEntriesIntoGroupSnapshots([uniqueEntry], now, { truncated: false });
    expect(grouped.uniques?.items).toHaveLength(1);
    const merged = mergeGroupSnapshots(grouped, DEFAULT_ENABLED_STASH_GROUPS, { rates: TEST_RATES });
    expect(merged.items.map((i) => i.itemId)).toEqual(['uniq-1']);
    expect(merged.hiddenItemsCount).toBe(0);

    // Fallback search specs emit `{ rarity: 'unique' }` without enabling `gear`
    const specs = buildDisjointSearchSpecs(DEFAULT_ENABLED_STASH_GROUPS);
    expect(specs.some((s) => s.rarity === 'unique' && !s.category)).toBe(true);

    // Truncated stash-global with `skipFetchIfTruncated: true` performs 0 /fetch calls
    let fetchCalls = 0;
    const truncClient = new TradeClient({
      transport: {
        async request(req) {
          if (req.method === 'GET') {
            fetchCalls++;
            throw new Error('should not fetch truncated global');
          }
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({ id: 'q-trunc', total: 90, result: Array.from({ length: 50 }, (_, i) => `id-${i}`) }),
          };
        },
      },
    });
    const globalTrunc = await truncClient.searchPublicStashTab({
      league: 'Standard',
      accountName: 'Hero#1234',
      partitionOnTruncate: false,
      skipFetchIfTruncated: true,
    });
    expect(globalTrunc.truncated).toBe(true);
    expect(globalTrunc.entries).toEqual([]);
    expect(fetchCalls).toBe(0);

    // `searchPublicStashCategories` deduplicates (category, rarity) and skips asc pass when total <= 100
    const seenSearches: string[] = [];
    const dedupClient = new TradeClient({
      transport: {
        async request(req) {
          if (req.method === 'POST') {
            const b = JSON.parse(req.body!) as {
              query: { filters: { type_filters?: { filters?: { category?: { option?: string }; rarity?: { option?: string } } } } };
            };
            const tf = b.query.filters.type_filters?.filters;
            seenSearches.push(`${tf?.category?.option ?? '*'}|${tf?.rarity?.option ?? '*'}`);
            return {
              status: 200,
              headers: {},
              body: JSON.stringify({ id: 'q-c', total: 66, result: ['u1'] }),
            };
          }
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({ result: [makeCurrencyRaw('u1', 'Chaos Orb', 1, 'Monney', 0, 0)] }),
          };
        },
      },
    });
    await dedupClient.searchPublicStashCategories({
      league: 'Standard',
      accountName: 'Hero#1234',
      categories: [],
      querySpecs: [
        { category: 'currency', label: 'currency' },
        { category: 'currency', label: 'currency-dup' },
        { rarity: 'unique', label: 'rarity:unique' },
      ],
    });
    expect(seenSearches).toEqual(['currency|*', '*|unique']);
  });

  it('short-circuits stash-global with total=91 (incl. 20 uniques) using strictly 1 /search and caps fallback groups to 1 /search each', async () => {
    const searchCalls: string[] = [];
    const currencyItems = Array.from({ length: 71 }, (_, i) =>
      makeCurrencyRaw(`c-${i}`, 'Chaos Orb', 1, 'Monney', i % 12, Math.floor(i / 12)),
    );
    const uniqueItems: RawTrade2FetchEntry[] = Array.from({ length: 20 }, (_, i) => ({
      id: `u-${i}`,
      listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: 'Unique', x: i % 6, y: Math.floor(i / 6) } },
      item: {
        id: `u-${i}`,
        w: 1,
        h: 2,
        frameType: 3,
        name: `Unique Item ${i}`,
        typeLine: 'Leather Cap',
      },
    }));
    const all91 = [...currencyItems, ...uniqueItems];
    const all91Ids = all91.map((e) => String(e.id));

    const client = new TradeClient({
      transport: {
        async request(req) {
          if (req.method === 'POST') {
            searchCalls.push(req.url);
            return {
              status: 200,
              headers: {},
              body: JSON.stringify({ id: 'q-91', total: 91, result: all91Ids }),
            };
          }
          const batchIds = req.url.split('/api/trade2/fetch/')[1]!.split('?')[0]!.split(',');
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({
              result: all91.filter((e) => batchIds.includes(String(e.id))),
            }),
          };
        },
      },
    });

    const globalRes = await client.searchPublicStashTab({
      league: 'Standard',
      accountName: 'Hero#1234',
      partitionOnTruncate: false,
      skipFetchIfTruncated: true,
    });
    expect(searchCalls).toHaveLength(1);
    expect(globalRes.truncated).toBe(false);
    expect(globalRes.totalHits).toBe(91);
    expect(globalRes.entries).toHaveLength(91);

    const entries = globalRes.entries
      .map((r) => convertTrade2FetchToStashEntry(r, matcher))
      .filter((e): e is NonNullable<typeof e> => e !== null);
    const grouped = partitionEntriesIntoGroupSnapshots(entries, now, { truncated: false });
    expect(grouped.uniques?.items).toHaveLength(20);
    expect(grouped.uniques?.scannedAt).toBe(now);
    expect(grouped.gear?.scannedAt).toBe(now);
    expect(grouped.currency?.items).toHaveLength(71);

    // Fallback specs for >100 items with ALL groups enabled: strictly 1 /search per group (max 4, never 7 gear searches!)
    const allGroupIds = STASH_SCAN_GROUPS.map((g) => g.id);
    const fallbackSpecs = buildDisjointSearchSpecs(allGroupIds);
    expect(fallbackSpecs).toEqual([
      { category: 'currency', label: 'currency' },
      { category: 'map', label: 'map' },
      { rarity: 'unique', label: 'rarity:unique' },
      { rarity: 'nonunique', label: 'rarity:nonunique' },
    ]);
    // Single-group refresh on `gear` is strictly 1 call (`rarity:nonunique`), never 7 category calls
    expect(buildDisjointSearchSpecs(['gear'], { singleGroup: true })).toEqual([
      { rarity: 'nonunique', label: 'rarity:nonunique' },
    ]);
  });

  it('computes per-tab deltaExalted from previousSnapshot.byTab and leaves new tabs undefined', () => {
    const monney = convertTrade2FetchToStashEntry(
      makeCurrencyRaw('m-d1', 'Chaos Orb', 5, 'Monney', 0, 0),
      matcher,
    )!;
    const essences = convertTrade2FetchToStashEntry(
      makeCurrencyRaw('e-d1', 'Chaos Orb', 2, 'Essences', 0, 0),
      matcher,
    )!;
    const newTab = convertTrade2FetchToStashEntry(
      makeCurrencyRaw('n-d1', 'Chaos Orb', 1, 'NewTab', 0, 0),
      matcher,
    )!;

    const prices: Record<string, CachedItemPrice> = {
      'm-d1': { itemId: 'm-d1', estimatedExalted: 120, displayPrice: '120 ex', confidence: 95, source: 'snapshot', pricedAt: now, staleAfterMs: DEFAULT_STASH_PRICE_TTL_MS },
      'e-d1': { itemId: 'e-d1', estimatedExalted: 9.2, displayPrice: '9.2 ex', confidence: 95, source: 'snapshot', pricedAt: now, staleAfterMs: DEFAULT_STASH_PRICE_TTL_MS },
      'n-d1': { itemId: 'n-d1', estimatedExalted: 15, displayPrice: '15 ex', confidence: 95, source: 'snapshot', pricedAt: now, staleAfterMs: DEFAULT_STASH_PRICE_TTL_MS },
    };
    const prev: StashHistoryEntry = {
      timestamp: now - 3_600_000,
      league: 'Standard',
      totalExalted: 145,
      totalDivine: 0.97,
      byTab: { Monney: 100, essences: 45 },
    };

    const summary = buildStashWealthSummary([monney, essences, newTab], prices, prev, {
      rates: TEST_RATES,
    });
    expect(summary.tabs.find((t) => t.tabName === 'Monney')?.deltaExalted).toBe(20);
    expect(summary.tabs.find((t) => t.tabName === 'Essences')?.deltaExalted).toBeCloseTo(-35.8, 1);
    expect(summary.tabs.find((t) => t.tabName === 'NewTab')?.deltaExalted).toBeUndefined();
  });

  it('prices standard non-corrupted Uniques instantly via poe2scout UniquePricesSnapshot (name + apostrophe normalization)', () => {
    const uniqueSnap = buildUniquePricesSnapshot(
      'Conquerors of Wraeclast',
      [
        { name: "Arakaali's Gift", typeLine: 'Antidote Charm', category: 'flask', priceExalted: 12, quantity: 40 },
        { name: 'Black Sun Crest', typeLine: 'Wrapped Greathelm', category: 'armour', priceExalted: 4, quantity: 120 },
      ],
      now,
      'poe2scout',
    );

    const arakaali = convertTrade2FetchToStashEntry(
      {
        id: 'u-arakaali',
        listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: 'Unique', x: 0, y: 0 } },
        item: {
          id: 'u-arakaali',
          w: 1,
          h: 2,
          frameType: 3,
          name: 'Arakaali’s Gift', // curly apostrophe
          typeLine: 'Antidote Charm',
          explicitMods: ['+12% to Chaos Resistance'],
        },
      },
      matcher,
    )!;
    const blackSun = convertTrade2FetchToStashEntry(
      {
        id: 'u-blacksun',
        listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: 'Unique', x: 1, y: 0 } },
        item: {
          id: 'u-blacksun',
          w: 2,
          h: 2,
          frameType: 3,
          name: 'Black Sun Crest',
          typeLine: 'Wrapped Greathelm',
          explicitMods: ['+10% increased Strength'],
        },
      },
      matcher,
    )!;
    const corruptedUnique = convertTrade2FetchToStashEntry(
      {
        id: 'u-corrupt',
        listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: 'Unique', x: 3, y: 0 } },
        item: {
          id: 'u-corrupt',
          w: 2,
          h: 2,
          frameType: 3,
          name: 'Black Sun Crest',
          typeLine: 'Wrapped Greathelm',
          corrupted: true,
        },
      },
      matcher,
    )!;

    const plan = planStashPricing([arakaali, blackSun, corruptedUnique], {}, TEST_RATES, now, {
      uniquePrices: uniqueSnap,
      priceRaresViaTrade2: false,
    });

    expect(plan.mergedCache['u-arakaali']?.source).toBe('snapshot');
    expect(plan.mergedCache['u-arakaali']?.estimatedExalted).toBe(12);
    expect(plan.mergedCache['u-blacksun']?.source).toBe('snapshot');
    expect(plan.mergedCache['u-blacksun']?.estimatedExalted).toBe(4);
    expect(plan.unpricedEntries.map((e) => e.itemId)).toEqual(['u-corrupt']);
  });

  it('preserves decimal Unique prices (0.2 ex The Blood Thorn, 3.2 ex Sanguis Heroum) and flags poe2scout floor=1 as <= 1 ex', () => {
    const decimalSnap = buildUniquePricesSnapshot(
      'Conquerors of Wraeclast',
      [
        { name: 'The Blood Thorn', typeLine: 'Wrapped Quarterstaff', category: 'weapon', priceExalted: 0.2, quantity: 5549 },
        { name: 'Sanguis Heroum', typeLine: 'Staunching Charm', category: 'flask', priceExalted: 3.2, quantity: 4835 },
        { name: 'Birthright Buckle', typeLine: 'Wide Belt', category: 'accessory', priceExalted: 1, isSubExaltedFloor: true, quantity: 15412 },
      ],
      now,
      'poe2scout',
    );

    const bloodThorn = convertTrade2FetchToStashEntry(
      {
        id: 'u-bt',
        listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: 'Unique', x: 0, y: 0 } },
        item: { id: 'u-bt', w: 2, h: 4, frameType: 3, name: 'The Blood Thorn', typeLine: 'Wrapped Quarterstaff' },
      },
      matcher,
    )!;
    const sanguis = convertTrade2FetchToStashEntry(
      {
        id: 'u-sh',
        listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: 'Unique', x: 2, y: 0 } },
        item: { id: 'u-sh', w: 1, h: 2, frameType: 3, name: 'Sanguis Heroum', typeLine: 'Staunching Charm' },
      },
      matcher,
    )!;
    const buckle = convertTrade2FetchToStashEntry(
      {
        id: 'u-bb',
        listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: 'Unique', x: 3, y: 0 } },
        item: { id: 'u-bb', w: 2, h: 1, frameType: 3, name: 'Birthright Buckle', typeLine: 'Wide Belt' },
      },
      matcher,
    )!;

    const plan = planStashPricing([bloodThorn, sanguis, buckle], {}, TEST_RATES, now, {
      uniquePrices: decimalSnap,
      priceRaresViaTrade2: false,
    });
    expect(plan.mergedCache['u-bt']?.estimatedExalted).toBe(0.2);
    expect(plan.mergedCache['u-bt']?.displayPrice).toBe('0.2 ex');
    expect(plan.mergedCache['u-sh']?.estimatedExalted).toBe(3.2);
    expect(plan.mergedCache['u-sh']?.displayPrice).toBe('3.2 ex');
    expect(plan.mergedCache['u-bb']?.displayPrice).toBe('<= 1 ex');
    expect(plan.mergedCache['u-bb']?.confidence).toBe(35);

    const summary = buildStashWealthSummary([bloodThorn, sanguis, buckle], plan.mergedCache, null, {
      rates: TEST_RATES,
    });
    const btRow = summary.rows.find((r) => r.primaryItem.itemId === 'u-bt')!;
    const shRow = summary.rows.find((r) => r.primaryItem.itemId === 'u-sh')!;
    const bbRow = summary.rows.find((r) => r.primaryItem.itemId === 'u-bb')!;
    expect(btRow.totalExalted).toBe(0.2);
    expect(btRow.displayTotalPrice).toBe('0.2 ex');
    expect(shRow.totalExalted).toBe(3.2);
    expect(shRow.displayTotalPrice).toBe('3.2 ex');
    expect(bbRow.displayTotalPrice).toBe('<= 1 ex');
    expect(summary.totalExalted).toBeCloseTo(4.4, 2);
  });

  it('recomputes stale source=snapshot entries to <= 1 ex while preserving source=trade2 prices, and marks all-floor tabs', () => {
    const floorSnap = buildUniquePricesSnapshot(
      'Conquerors of Wraeclast',
      [
        { name: 'Birthright Buckle', typeLine: 'Wide Belt', category: 'accessory', priceExalted: 1, isSubExaltedFloor: true },
        { name: 'Black Sun Crest', typeLine: 'Wrapped Greathelm', category: 'armour', priceExalted: 1, isSubExaltedFloor: true },
        { name: 'Sanguis Heroum', typeLine: 'Staunching Charm', category: 'flask', priceExalted: 1, isSubExaltedFloor: true },
      ],
      now,
      'poe2scout',
    );

    const buckle1 = convertTrade2FetchToStashEntry(
      {
        id: 'u-bb-1',
        listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: 'Unique', x: 0, y: 0 } },
        item: { id: 'u-bb-1', w: 2, h: 1, frameType: 3, name: 'Birthright Buckle', typeLine: 'Wide Belt' },
      },
      matcher,
    )!;
    const buckle2 = convertTrade2FetchToStashEntry(
      {
        id: 'u-bb-2',
        listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: 'Unique', x: 2, y: 0 } },
        item: { id: 'u-bb-2', w: 2, h: 1, frameType: 3, name: 'Birthright Buckle', typeLine: 'Wide Belt' },
      },
      matcher,
    )!;
    const crest = convertTrade2FetchToStashEntry(
      {
        id: 'u-bsc',
        listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: 'Unique', x: 4, y: 0 } },
        item: { id: 'u-bsc', w: 2, h: 2, frameType: 3, name: 'Black Sun Crest', typeLine: 'Wrapped Greathelm' },
      },
      matcher,
    )!;
    const sanguis = convertTrade2FetchToStashEntry(
      {
        id: 'u-sh-t2',
        listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: 'Unique', x: 6, y: 0 } },
        item: { id: 'u-sh-t2', w: 1, h: 2, frameType: 3, name: 'Sanguis Heroum', typeLine: 'Staunching Charm' },
      },
      matcher,
    )!;

    // Legacy 24h cache with old `1 ex` snapshot entries (without `isSubExaltedFloor`)
    // plus one verified Trade2 entry (`3 ex`) that must stay untouched.
    const legacyCache: Record<string, CachedItemPrice> = {
      'u-bb-1': {
        itemId: 'u-bb-1',
        estimatedExalted: 1,
        displayPrice: '1 ex',
        confidence: 75,
        source: 'snapshot',
        pricedAt: now - 1_000,
        staleAfterMs: DEFAULT_STASH_PRICE_TTL_MS,
      },
      'u-bsc': {
        itemId: 'u-bsc',
        estimatedExalted: 1,
        displayPrice: '1 ex',
        confidence: 75,
        source: 'snapshot',
        pricedAt: now - 1_000,
        staleAfterMs: DEFAULT_STASH_PRICE_TTL_MS,
      },
      'u-sh-t2': {
        itemId: 'u-sh-t2',
        estimatedExalted: 3,
        displayPrice: '3 ex',
        confidence: 88,
        source: 'trade2',
        pricedAt: now - 1_000,
        staleAfterMs: DEFAULT_STASH_PRICE_TTL_MS,
      },
    };

    const plan = planStashPricing([buckle1, buckle2, crest, sanguis], legacyCache, TEST_RATES, now, {
      uniquePrices: floorSnap,
      priceRaresViaTrade2: false,
    });

    // Trade2 entry is kept as a cache hit; snapshot entries are recomputed immediately.
    expect(plan.cacheHits.map((h) => h.entry.itemId)).toEqual(['u-sh-t2']);
    expect(plan.mergedCache['u-sh-t2']?.source).toBe('trade2');
    expect(plan.mergedCache['u-sh-t2']?.estimatedExalted).toBe(3);
    expect(plan.mergedCache['u-bb-1']?.isSubExaltedFloor).toBe(true);
    expect(plan.mergedCache['u-bb-1']?.displayPrice).toBe('<= 1 ex');
    expect(plan.mergedCache['u-bsc']?.isSubExaltedFloor).toBe(true);

    // Tab with a mix (Trade2 3 ex + floor items) is NOT marked all-floor
    const mixedSummary = buildStashWealthSummary(
      [buckle1, buckle2, crest, sanguis],
      plan.mergedCache,
      null,
      { rates: TEST_RATES, groupIdentical: true },
    );
    expect(mixedSummary.tabs[0]?.isSubExaltedFloor).toBeUndefined();
    const groupedBuckle = mixedSummary.rows.find((r) => r.displayName.startsWith('Birthright Buckle'))!;
    expect(groupedBuckle.stackSize).toBe(2);
    expect(groupedBuckle.displayUnitPrice).toBe('<= 1 ex');
    expect(groupedBuckle.displayTotalPrice).toBe('<= 2 ex');

    // Tab where every priced item is at the poe2scout floor gets `isSubExaltedFloor: true`
    const allFloorSummary = buildStashWealthSummary(
      [buckle1, buckle2, crest],
      plan.mergedCache,
      null,
      { rates: TEST_RATES, groupIdentical: true },
    );
    expect(allFloorSummary.tabs[0]?.isSubExaltedFloor).toBe(true);
    expect(allFloorSummary.tabs[0]?.totalExalted).toBe(3);
  });

  it('always selects all groups when running a full standard scan (ignoring legacy partial selections)', () => {
    const allIds = STASH_SCAN_GROUPS.map((g) => g.id);
    const freshSnapshots: Partial<Record<StashScanGroupId, StashGroupSnapshot>> = {};
    for (const id of allIds) {
      freshSnapshots[id] = {
        groupId: id,
        scannedAt: now - 30_000, // 30s ago — would have been skipped under old 'stale' TTL
        items: [],
        totalReported: 0,
        truncated: false,
      };
    }

    const selected = selectGroupsToScan(allIds, freshSnapshots, {
      mode: 'all',
      ttlMs: 15 * 60_000,
      now,
    });
    expect(selected).toEqual(allIds);
    expect(selected).toContain('uniques');
    expect(selected).toContain('gear');
  });

  it('hydrates legacy unique-prices cache (no isSubExaltedFloor) into <= 1 ex end-to-end and lets trade2 prices override it', async () => {
    const legacyDiskPayload: UniquePricesSnapshot = {
      league: 'Conquerors of Wraeclast',
      byNameAndType: {
        'the blood thorn::wrapped quarterstaff': {
          name: 'The Blood Thorn',
          typeLine: 'Wrapped Quarterstaff',
          category: 'weapon',
          priceExalted: 1,
          quantity: 5549,
        },
        'sanguis heroum::staunching charm': {
          name: 'Sanguis Heroum',
          typeLine: 'Staunching Charm',
          category: 'flask',
          priceExalted: 1,
          quantity: 4835,
        },
      },
      byName: {
        'the blood thorn': {
          name: 'The Blood Thorn',
          typeLine: 'Wrapped Quarterstaff',
          category: 'weapon',
          priceExalted: 1,
          quantity: 5549,
        },
        'sanguis heroum': {
          name: 'Sanguis Heroum',
          typeLine: 'Staunching Charm',
          category: 'flask',
          priceExalted: 1,
          quantity: 4835,
        },
      },
      fetchedAt: now - 5 * 60_000,
      source: 'poe2scout',
    };

    // Hydrate through UniquePricesLoader from a legacy disk cache (0 HTTP requests)
    const loader = new UniquePricesLoader({
      transport: {
        async request() {
          throw new Error('should read fresh legacy cache without fetching');
        },
      },
      cache: {
        async get() {
          return { data: legacyDiskPayload as never, fetchedAt: now - 5 * 60_000 };
        },
        async set() {},
        async delete() {},
      },
      now: () => now,
    });
    const hydrated = await loader.load('Conquerors of Wraeclast');
    expect(hydrated.source).toBe('cache');
    expect(hydrated.byName['the blood thorn']?.isSubExaltedFloor).toBe(true);
    expect(hydrateUniquePricesSnapshot(legacyDiskPayload, now, 'poe2scout').byName['sanguis heroum']?.isSubExaltedFloor).toBe(true);

    const bloodThorn = convertTrade2FetchToStashEntry(
      {
        id: 'u-leg-bt',
        listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: 'Unique', x: 0, y: 0 } },
        item: { id: 'u-leg-bt', w: 2, h: 4, frameType: 3, name: 'The Blood Thorn', typeLine: 'Wrapped Quarterstaff' },
      },
      matcher,
    )!;
    const sanguis = convertTrade2FetchToStashEntry(
      {
        id: 'u-leg-sh',
        listing: { indexed: '2026-12-27T12:00:00Z', stash: { name: 'Unique', x: 2, y: 0 } },
        item: { id: 'u-leg-sh', w: 1, h: 2, frameType: 3, name: 'Sanguis Heroum', typeLine: 'Staunching Charm' },
      },
      matcher,
    )!;

    // 1) Before Trade2 verification: both show `<= 1 ex` and the tab is marked all-floor
    const floorPlan = planStashPricing([bloodThorn, sanguis], {}, TEST_RATES, now, {
      uniquePrices: hydrated,
      priceRaresViaTrade2: false,
    });
    expect(floorPlan.mergedCache['u-leg-bt']?.isSubExaltedFloor).toBe(true);
    expect(floorPlan.mergedCache['u-leg-bt']?.displayPrice).toBe('<= 1 ex');
    expect(floorPlan.mergedCache['u-leg-sh']?.isSubExaltedFloor).toBe(true);
    expect(floorPlan.mergedCache['u-leg-sh']?.displayPrice).toBe('<= 1 ex');

    const floorSummary = buildStashWealthSummary([bloodThorn, sanguis], floorPlan.mergedCache, null, {
      rates: TEST_RATES,
    });
    expect(floorSummary.tabs[0]?.isSubExaltedFloor).toBe(true);
    expect(floorSummary.rows.every((r) => r.isSubExaltedFloor && r.displayTotalPrice === '<= 1 ex')).toBe(true);

    // 2) After real Trade2 prices (`0.2 ex` & `3 ex`): floor is immediately replaced and total updates
    const trade2Override: Record<string, CachedItemPrice> = {
      ...floorPlan.mergedCache,
      'u-leg-bt': {
        itemId: 'u-leg-bt',
        estimatedExalted: 0.2,
        displayPrice: '0.2 ex',
        confidence: 80,
        source: 'trade2',
        pricedAt: now,
        staleAfterMs: DEFAULT_STASH_PRICE_TTL_MS,
      },
      'u-leg-sh': {
        itemId: 'u-leg-sh',
        estimatedExalted: 3,
        displayPrice: '3 ex',
        confidence: 85,
        source: 'trade2',
        pricedAt: now,
        staleAfterMs: DEFAULT_STASH_PRICE_TTL_MS,
      },
    };
    const verifiedPlan = planStashPricing([bloodThorn, sanguis], trade2Override, TEST_RATES, now, {
      uniquePrices: hydrated,
      priceRaresViaTrade2: false,
    });
    const verifiedSummary = buildStashWealthSummary(
      [bloodThorn, sanguis],
      verifiedPlan.mergedCache,
      null,
      { rates: TEST_RATES },
    );
    expect(verifiedSummary.tabs[0]?.isSubExaltedFloor).toBeUndefined();
    expect(verifiedSummary.totalExalted).toBeCloseTo(3.2, 2);
    expect(verifiedSummary.rows.find((r) => r.primaryItem.itemId === 'u-leg-bt')?.displayTotalPrice).toBe('0.2 ex');
    expect(verifiedSummary.rows.find((r) => r.primaryItem.itemId === 'u-leg-sh')?.displayTotalPrice).toBe('3 ex');
  });

  it('recovers older Divine Orbs when GGG Trade2 caps result[] at 50 IDs (total=92 global & total=68 currency)', async () => {
    // Reproduce exact live trade-debug.log (00:20:58Z):
    // 92 total items, GGG returns only 50 newest IDs for `desc`; Divine Orbs sit in the oldest 42 (`asc`).
    const all92Ids = Array.from({ length: 92 }, (_, i) =>
      i === 91 ? 'divine-stack-4' : `item-${i + 1}`,
    );
    const desc50 = all92Ids.slice(0, 50);
    const asc50 = [...all92Ids].reverse().slice(0, 50);

    const globalSorts: string[] = [];
    const globalClient = new TradeClient({
      transport: {
        async request(req) {
          if (req.method === 'POST') {
            const body = JSON.parse(req.body!) as { sort: { indexed: string } };
            globalSorts.push(body.sort.indexed);
            const ids = body.sort.indexed === 'desc' ? desc50 : asc50;
            return {
              status: 200,
              headers: {},
              body: JSON.stringify({ id: `q-g-${body.sort.indexed}`, total: 92, result: ids }),
            };
          }
          const batchIds = req.url.split('/api/trade2/fetch/')[1]!.split('?')[0]!.split(',');
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({
              result: batchIds.map((id) =>
                id === 'divine-stack-4'
                  ? makeCurrencyRaw(id, 'Divine Orb', 4, 'Monney', 0, 0)
                  : makeCurrencyRaw(id, 'Chaos Orb', 1, 'Monney', 1, 0),
              ),
            }),
          };
        },
      },
    });

    const gRes = await globalClient.searchPublicStashTab({
      league: 'Conquerors of Wraeclast',
      accountName: 'Hero#1234',
      allowAscPass: true,
      skipFetchIfTruncated: true,
      partitionOnTruncate: false,
    });
    expect(globalSorts).toEqual(['desc', 'asc']);
    expect(gRes.truncated).toBe(false);
    expect(gRes.entries).toHaveLength(92);
    expect(gRes.entries.some((e) => String(e.item?.['id'] ?? e.id) === 'divine-stack-4')).toBe(true);

    // Same 50-ID cap in `searchPublicStashCategories` (total=68, desc=50): must trigger `asc` pass even though 68 <= 100
    const all68Ids = Array.from({ length: 68 }, (_, i) =>
      i === 67 ? 'divine-curr-4' : `curr-${i + 1}`,
    );
    const currDesc50 = all68Ids.slice(0, 50);
    const currAsc50 = [...all68Ids].reverse().slice(0, 50);

    const catSorts: string[] = [];
    const catClient = new TradeClient({
      transport: {
        async request(req) {
          if (req.method === 'POST') {
            const body = JSON.parse(req.body!) as { sort: { indexed: string } };
            catSorts.push(body.sort.indexed);
            const ids = body.sort.indexed === 'desc' ? currDesc50 : currAsc50;
            return {
              status: 200,
              headers: {},
              body: JSON.stringify({ id: `q-c-${body.sort.indexed}`, total: 68, result: ids }),
            };
          }
          const batchIds = req.url.split('/api/trade2/fetch/')[1]!.split('?')[0]!.split(',');
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({
              result: batchIds.map((id) =>
                id === 'divine-curr-4'
                  ? makeCurrencyRaw(id, 'Divine Orb', 4, 'Monney', 0, 0)
                  : makeCurrencyRaw(id, 'Chaos Orb', 1, 'Monney', 1, 0),
              ),
            }),
          };
        },
      },
    });

    const cRes = await catClient.searchPublicStashCategories({
      league: 'Conquerors of Wraeclast',
      accountName: 'Hero#1234',
      categories: ['currency'],
    });
    expect(catSorts).toEqual(['desc', 'asc']);
    expect(cRes.truncated).toBe(false);
    expect(cRes.entries).toHaveLength(68);
    expect(cRes.entries.some((e) => String(e.item?.['id'] ?? e.id) === 'divine-curr-4')).toBe(true);
  });

  it('applies tiered TTL: 7 days for Trade2 < 2 ex and no-listings, 24 hours for Trade2 >= 2 ex', () => {
    const DAY = 24 * 60 * 60 * 1000;
    expect(resolveTrade2PriceTtlMs('trade2', 0.9)).toBe(DEFAULT_STASH_LOW_VALUE_TTL_MS);
    expect(resolveTrade2PriceTtlMs('trade2', 1)).toBe(DEFAULT_STASH_LOW_VALUE_TTL_MS);
    expect(resolveTrade2PriceTtlMs('trade2', 1.99)).toBe(DEFAULT_STASH_LOW_VALUE_TTL_MS);
    expect(resolveTrade2PriceTtlMs('trade2', 2)).toBe(DEFAULT_STASH_PRICE_TTL_MS);
    expect(resolveTrade2PriceTtlMs('trade2', 4)).toBe(DEFAULT_STASH_PRICE_TTL_MS);
    expect(resolveTrade2PriceTtlMs('no-listings', undefined)).toBe(DEFAULT_STASH_LOW_VALUE_TTL_MS);

    const lowFresh = convertTrade2FetchToStashEntry(
      makeUniqueRaw('u-low-5d', 'Low Unique', 'Leather Cap', true, 'Unique'),
      matcher,
    )!;
    const lowExpired = convertTrade2FetchToStashEntry(
      makeUniqueRaw('u-low-8d', 'Old Low Unique', 'Leather Cap', true, 'Unique'),
      matcher,
    )!;
    const highExpired = convertTrade2FetchToStashEntry(
      makeUniqueRaw('u-high-30h', 'Sanguis Heroum', 'Staunching Charm', true, 'Unique'),
      matcher,
    )!;
    const noListFresh = convertTrade2FetchToStashEntry(
      makeUniqueRaw('u-nl-5d', 'No List Unique', 'Amber Amulet', true, 'Unique'),
      matcher,
    )!;

    // Include legacy `staleAfterMs: DEFAULT_STASH_PRICE_TTL_MS` (24h) to verify dynamic upgrade too
    const cache: Record<string, CachedItemPrice> = {
      'u-low-5d': {
        itemId: 'u-low-5d',
        estimatedExalted: 0.9,
        displayPrice: '0.9 ex',
        confidence: 70,
        source: 'trade2',
        pricedAt: now - 5 * DAY,
        staleAfterMs: DEFAULT_STASH_PRICE_TTL_MS,
      },
      'u-low-8d': {
        itemId: 'u-low-8d',
        estimatedExalted: 1,
        displayPrice: '1 ex',
        confidence: 70,
        source: 'trade2',
        pricedAt: now - (7 * DAY + 60_000),
        staleAfterMs: DEFAULT_STASH_LOW_VALUE_TTL_MS,
      },
      'u-high-30h': {
        itemId: 'u-high-30h',
        estimatedExalted: 4,
        displayPrice: '4 ex',
        confidence: 85,
        source: 'trade2',
        pricedAt: now - 30 * 60 * 60_000,
        staleAfterMs: DEFAULT_STASH_PRICE_TTL_MS,
      },
      'u-nl-5d': {
        itemId: 'u-nl-5d',
        displayPrice: '-',
        confidence: 0,
        source: 'no-listings',
        pricedAt: now - 5 * DAY,
        staleAfterMs: DEFAULT_STASH_PRICE_TTL_MS,
      },
    };

    const plan = planStashPricing(
      [lowFresh, lowExpired, highExpired, noListFresh],
      cache,
      TEST_RATES,
      now,
      { priceRaresViaTrade2: true },
    );

    // 5-day < 2 ex and 5-day no-listings remain valid cache hits (0 new Trade2 requests)
    expect(plan.cacheHits.map((h) => h.entry.itemId)).toEqual(['u-low-5d', 'u-nl-5d']);
    // 7d+ low unique and 30h 4 ex unique are expired and queued for refresh
    expect(plan.tradeQueue.map((q) => q.itemId)).toEqual(['u-low-8d', 'u-high-30h']);
  });
});
