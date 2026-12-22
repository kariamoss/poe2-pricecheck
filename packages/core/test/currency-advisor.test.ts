import { describe, expect, it } from 'vitest';
import {
  CurrencyExchangeClient,
  DEFAULT_POE_NINJA_EXCHANGE_TYPES,
  MemoryCacheStorage,
  analyzeCurrencyItem,
  buildCatalogIconSegmentMap,
  buildStaticMetadataPathMap,
  computeCurrencyYield,
  computeDelta7dVsDivine,
  formatExchangeRatio,
  matchCurrencyFromOcrLines,
  matchCurrencyFromOcrText,
  matchParsedItemToExchange,
  parseGggExchangeDigest,
  parsePoE2Item,
  parsePoeNinjaExchangeCatalog,
  resolveCurrencyPrior,
  searchExchangeCatalog,
  type CurrencyExchangeSnapshot,
  type CurrencyRatesSnapshot,
  type HttpTransport,
  type TradeStaticCategory,
} from '@poe2-pricecheck/core';

function makeRates(overrides: Partial<CurrencyRatesSnapshot> = {}): CurrencyRatesSnapshot {
  return {
    league: 'Conquerors of Wraeclast',
    ratesInExalted: {
      exalted: 1,
      chaos: 6,
      divine: 150,
      'omen-of-whittling': 100,
      'omen-of-light': 900,
      'perfect-chaos-orb': 450,
      'mirror': 50_000,
      'vaal': 4,
      'lesser-jewellers-orb': 0.5,
      'flesh-catalyst': 5,
      'uncut-skill-gem-level-20': 300,
    },
    divineInExalted: 150,
    chaosInExalted: 6,
    divineInChaos: 25,
    fetchedAt: 1_000_000,
    source: 'poe.ninja',
    ...overrides,
  };
}

function makeItem(typeLine: string, stack = '1/10', itemClass = 'Stackable Currency') {
  return parsePoE2Item(`Item Class: ${itemClass}
Rarity: Currency
${typeLine}
--------
Stack Size: ${stack}`);
}

describe('poe.ninja Exchange catalog & GGG CurrencyExchangeClient', () => {
  it('covers all 15 PoE2 Exchange categories and parses rich catalog entries', () => {
    const expected = [
      'Currency',
      'Fragments',
      'Abyss',
      'UncutGems',
      'LineageSupportGems',
      'Essences',
      'SoulCores',
      'Idols',
      'Runes',
      'Ritual',
      'Expedition',
      'Delirium',
      'Breach',
      'Verisium',
      'Forgemarks',
    ];
    for (const cat of expected) {
      expect(DEFAULT_POE_NINJA_EXCHANGE_TYPES).toContain(cat);
    }

    const payload = {
      core: {
        primary: 'divine',
        rates: { exalted: 150, chaos: 25 },
        items: [{ id: 'omen-of-whittling', name: 'Omen of Whittling', image: '/whittling.png' }],
      },
      lines: [
        {
          id: 'omen-of-whittling',
          primaryValue: 2,
          volumePrimaryValue: 180,
          maxVolumeCurrency: 'divine',
          maxVolumeRate: 0.5,
          sparkline: { totalChange: 12.5, data: [0, 2, 5, 8, 10, 12.5] },
        },
      ],
    };

    const catalog = parsePoeNinjaExchangeCatalog(payload, 'Ritual', 150);
    const entry = catalog['omen-of-whittling'];
    expect(entry).toBeDefined();
    expect(entry?.name).toBe('Omen of Whittling');
    expect(entry?.category).toBe('Ritual');
    expect(entry?.primaryValue).toBe(2);
    expect(entry?.valueInExalted).toBe(300);
    expect(entry?.volumePrimaryValue).toBe(180);
    expect(entry?.maxVolumeCurrency).toBe('divine');
    expect(entry?.maxVolumeRate).toBe(0.5);
    expect(entry?.sparkline?.totalChange).toBe(12.5);
  });

  it('parses GGG CDN digest ratios, falls back H-1 -> H-2, caches 30 min, and logs diagnostics', async () => {
    let nowMs = 1_797_872_600_000; // aligned past hour boundary
    const currentHourSec = Math.floor(nowMs / 1000 / 3600) * 3600;
    const h1 = currentHourSec - 3600;
    const h2 = currentHourSec - 7200;
    const requestedUrls: string[] = [];
    const diagnostics: string[] = [];
    let shouldFail = false;

    const digest = {
      next_change_id: h1,
      markets: [
        {
          league: 'Conquerors of Wraeclast',
          market_id: 'omen-of-whittling|Metadata/Items/Currency/CurrencyAddModToRare',
          market_pair: ['omen-of-whittling', 'Metadata/Items/Currency/CurrencyAddModToRare'],
          volume_traded: {
            'omen-of-whittling': 40,
            'Metadata/Items/Currency/CurrencyAddModToRare': 4000,
          },
          lowest_ratio: {
            'omen-of-whittling': 1,
            'Metadata/Items/Currency/CurrencyAddModToRare': 98,
          },
          highest_ratio: {
            'omen-of-whittling': 1,
            'Metadata/Items/Currency/CurrencyAddModToRare': 102,
          },
        },
        {
          league: 'Other League',
          market_id: 'omen-of-whittling|chaos',
          market_pair: ['omen-of-whittling', 'chaos'],
          volume_traded: { 'omen-of-whittling': 5, chaos: 90 },
          lowest_ratio: { 'omen-of-whittling': 1, chaos: 18 },
          highest_ratio: { 'omen-of-whittling': 1, chaos: 18 },
        },
      ],
    };

    const parsed = parseGggExchangeDigest(digest, 'Conquerors of Wraeclast');
    expect(parsed?.digestId).toBe(h1);
    expect(parsed?.pairs['omen-of-whittling|exalted']?.lowestRatio).toBe(98);
    expect(parsed?.pairs['omen-of-whittling|exalted']?.highestRatio).toBe(102);
    expect(parsed?.pairs['omen-of-whittling|exalted']?.vwapRatio).toBe(100);
    expect(parsed?.pairs['omen-of-whittling|chaos']).toBeUndefined();

    const transport: HttpTransport = {
      async request(req) {
        requestedUrls.push(req.url);
        if (shouldFail) {
          return { status: 503, headers: {}, body: 'unavailable' };
        }
        // Simulate H-1 not published yet -> fallback to H-2
        if (req.url.endsWith(`/${h1}`)) {
          return { status: 200, headers: {}, body: JSON.stringify({ next_change_id: h1, markets: [] }) };
        }
        return { status: 200, headers: {}, body: JSON.stringify(digest) };
      },
    };
    const cache = new MemoryCacheStorage();
    const client = new CurrencyExchangeClient({
      transport,
      cache,
      now: () => nowMs,
      onDiagnostic: (msg) => diagnostics.push(msg),
    });

    const live = await client.loadSnapshot('Conquerors of Wraeclast');
    expect(live.source).toBe('ggg-cdn');
    expect(live.digestId).toBe(h2);
    expect(requestedUrls[0]).toContain(`/${h1}`);
    expect(requestedUrls[1]).toContain(`/${h2}`);
    expect(diagnostics.some((d) => d.includes('No active pairs'))).toBe(true);
    const callCountAfterLive = requestedUrls.length;

    // Within 30 min TTL -> served from memory cache
    nowMs += 15 * 60 * 1000;
    const cached = await client.loadSnapshot('Conquerors of Wraeclast');
    expect(cached.source).toBe('cache');
    expect(requestedUrls.length).toBe(callCountAfterLive);

    // After 30 min TTL + CDN down -> stale-cache fallback
    nowMs += 20 * 60 * 1000;
    shouldFail = true;
    const stale = await client.loadSnapshot('Conquerors of Wraeclast');
    expect(stale.source).toBe('stale-cache');
    expect(stale.pairs['omen-of-whittling|exalted']).toBeDefined();

    // Fresh client with empty cache + CDN down -> unavailable without throwing
    const freshClient = new CurrencyExchangeClient({
      transport,
      now: () => nowMs,
      onDiagnostic: (msg) => diagnostics.push(msg),
    });
    const unavailable = await freshClient.loadSnapshot('Conquerors of Wraeclast');
    expect(unavailable.source).toBe('unavailable');
    expect(unavailable.pairs).toEqual({});
    expect(unavailable.fallbackReason).toContain('503');
  });

  it('builds unique metadata paths from staticData icons and skips shared orb icons', () => {
    // base64 for {"f":"2DItems/Currency/CurrencyUpgradeToMagic"}
    const sharedB64 = Buffer.from(
      JSON.stringify({ f: '2DItems/Currency/CurrencyUpgradeToMagic', scale: 1, realm: 'poe2' }),
    ).toString('base64');
    const uniqueB64 = Buffer.from(
      JSON.stringify({ f: '2DItems/Currency/OmenWhittlingUnique', scale: 1, realm: 'poe2' }),
    ).toString('base64');

    const staticData: TradeStaticCategory[] = [
      {
        id: 'Currency',
        entries: [
          { id: 'transmute', text: 'Orb of Transmutation', image: `/gen/image/${sharedB64}/a.png` },
          { id: 'greater-orb-of-transmutation', text: 'Greater Orb of Transmutation', image: `/gen/image/${sharedB64}/a.png` },
        ],
      },
      {
        id: 'Ritual',
        entries: [
          { id: 'omen-of-whittling', text: 'Omen of Whittling', image: `/gen/image/${uniqueB64}/b.png` },
        ],
      },
    ];

    const map = buildStaticMetadataPathMap(staticData);
    expect(map['metadata/items/currency/currencyupgradetomagic']).toBeUndefined();
    expect(map['metadata/items/currency/omenwhittlingunique']).toBe('omen-of-whittling');
  });

  it('matches parsed stackable items including stackSize and Uncut Gem level 20', () => {
    const rates = makeRates({
      exchangeCatalog: {
        'uncut-skill-gem-level-20': {
          id: 'uncut-skill-gem-level-20',
          name: 'Uncut Skill Gem (Level 20)',
          category: 'UncutGems',
          primaryValue: 2,
          valueInExalted: 300,
          volumePrimaryValue: 90,
        },
      },
    });
    const gemItem = parsePoE2Item(`Item Class: Skill Gems
Rarity: Currency
Uncut Skill Gem
--------
Level: 20
Stack Size: 3/10`);
    const match = matchParsedItemToExchange(gemItem, rates);
    expect(match?.id).toBe('uncut-skill-gem-level-20');
    expect(match?.category).toBe('UncutGems');
    expect(match?.stackSize).toBe(3);
  });
});

describe('currency-advisor: unit/stack, illiquid filtering & Gold triangle', () => {
  it('computes unit and stack valuations and filters out illiquid pairs', () => {
    const rates = makeRates({
      exchangeCatalog: {
        'omen-of-whittling': {
          id: 'omen-of-whittling',
          name: 'Omen of Whittling',
          category: 'Ritual',
          primaryValue: 1,
          valueInExalted: 150,
          volumePrimaryValue: 120,
        },
      },
    });

    const exchangeSnapshot: CurrencyExchangeSnapshot = {
      league: 'Conquerors of Wraeclast',
      fetchedAt: 1_000_000,
      source: 'ggg-cdn',
      pairs: {
        'omen-of-whittling|exalted': {
          baseId: 'omen-of-whittling',
          quoteId: 'exalted',
          baseVolume: 50,
          quoteVolume: 7500,
          lowestRatio: 148,
          highestRatio: 152,
        },
        'omen-of-whittling|chaos': {
          baseId: 'omen-of-whittling',
          quoteId: 'chaos',
          baseVolume: 40,
          quoteVolume: 1000,
          lowestRatio: 24.5,
          highestRatio: 25.5,
        },
        'omen-of-whittling|divine': {
          // Dead / illiquid pair with huge fake price -> must NEVER be recommended
          baseId: 'omen-of-whittling',
          quoteId: 'divine',
          baseVolume: 1,
          quoteVolume: 0.5,
          lowestRatio: 5,
          highestRatio: 5,
        },
      },
    };

    const item = makeItem('Omen of Whittling', '4/10', 'Omen');
    const advice = analyzeCurrencyItem(item, rates, { exchangeSnapshot });
    expect(advice).not.toBeNull();
    expect(advice!.stackSize).toBe(4);
    expect(advice!.unit.exalted).toBe(150);
    expect(advice!.unit.chaos).toBeCloseTo(25, 4);
    expect(advice!.unit.divine).toBeCloseTo(1, 4);
    expect(advice!.stack.exalted).toBe(600);
    expect(advice!.stack.divine).toBeCloseTo(4, 4);

    const divPair = advice!.comparisons.find((c) => c.currency === 'divine');
    expect(divPair?.isLiquid).toBe(false);
    expect(divPair?.isBest).toBe(false);
    expect(advice!.bestCurrency).not.toBe('divine');

    const y = computeCurrencyYield(advice!, 10);
    expect(y.quantity).toBe(10);
    expect(y.exalted).toBe(1500);
    expect(y.divine).toBeCloseTo(10, 4);
  });

  it('downgrades a slight nominal gain in Exalts when Gold fee makes Chaos more profitable', () => {
    const rates = makeRates({
      exchangeCatalog: {
        'omen-of-whittling': {
          id: 'omen-of-whittling',
          name: 'Omen of Whittling',
          category: 'Ritual',
          primaryValue: 100 / 150,
          valueInExalted: 100,
          volumePrimaryValue: 80,
        },
      },
    });

    // Exalts pay +3% nominal (103 ex vs 100 ex in Chaos = 16.67 chaos),
    // but Exalt Gold cost is ~12,360g (~6.18 ex) vs Chaos ~2,667g (~1.33 ex).
    const exchangeSnapshot: CurrencyExchangeSnapshot = {
      league: 'Conquerors of Wraeclast',
      fetchedAt: 1_000_000,
      source: 'ggg-cdn',
      pairs: {
        'omen-of-whittling|exalted': {
          baseId: 'omen-of-whittling',
          quoteId: 'exalted',
          baseVolume: 100,
          quoteVolume: 10_300,
          lowestRatio: 102,
          highestRatio: 104,
        },
        'omen-of-whittling|chaos': {
          baseId: 'omen-of-whittling',
          quoteId: 'chaos',
          baseVolume: 100,
          quoteVolume: 1_667,
          lowestRatio: 16.5,
          highestRatio: 16.84,
        },
        'omen-of-whittling|divine': {
          baseId: 'omen-of-whittling',
          quoteId: 'divine',
          baseVolume: 2,
          quoteVolume: 0.5, // illiquid
          lowestRatio: 0.6,
          highestRatio: 0.7,
        },
      },
    };

    const item = makeItem('Omen of Whittling', '1/10', 'Omen');
    const advice = analyzeCurrencyItem(item, rates, { exchangeSnapshot });
    expect(advice).not.toBeNull();
    expect(advice!.bestNominalCurrency).toBe('exalted');
    expect(advice!.bestCurrency).toBe('chaos');
    expect(advice!.goldInefficiencyWarning).toBe(true);
    expect(advice!.goldWarningMessage).toContain('Exalted Orb');
    expect(advice!.goldWarningMessage).toContain('Chaos Orb');
  });

  it('warns "Accumuler avant de vendre" on tiny stacks', () => {
    const rates = makeRates();
    const item = makeItem('Lesser Jeweller\'s Orb', '2/20');
    const advice = analyzeCurrencyItem(item, rates, { locale: 'fr' });
    expect(advice).not.toBeNull();
    expect(advice!.stack.exalted).toBe(1);
    expect(advice!.accumulateWarning).toBe(true);
    expect(advice!.accumulateMessage).toContain('Accumuler avant de vendre');
  });
});

describe('currency-advisor: spread Direct vs Limit Order', () => {
  const baseRates = makeRates({
    exchangeCatalog: {
      'flesh-catalyst': {
        id: 'flesh-catalyst',
        name: 'Flesh Catalyst',
        category: 'Breach',
        primaryValue: 0.05,
        valueInExalted: 7.5,
        volumePrimaryValue: 25, // Medium liquidity
      },
    },
  });

  const makeSnap = (low: number, high: number): CurrencyExchangeSnapshot => ({
    league: 'Conquerors of Wraeclast',
    fetchedAt: 1_000_000,
    source: 'ggg-cdn',
    pairs: {
      'flesh-catalyst|exalted': {
        baseId: 'flesh-catalyst',
        quoteId: 'exalted',
        baseVolume: 200,
        quoteVolume: 2000,
        lowestRatio: low,
        highestRatio: high,
      },
    },
  });

  it('recommends direct execution when spread < 6%', () => {
    const advice = analyzeCurrencyItem(makeItem('Flesh Catalyst', '20/20'), baseRates, {
      exchangeSnapshot: makeSnap(9.8, 10.2), // ~4% spread
      locale: 'fr',
    });
    expect(advice?.spreadAdvice.mode).toBe('direct');
    expect(advice?.spreadAdvice.label).toBe('Achat/vente direct');
  });

  it('recommends a limit order when spread is 6-18% with >= Medium liquidity', () => {
    const advice = analyzeCurrencyItem(makeItem('Flesh Catalyst', '20/20'), baseRates, {
      exchangeSnapshot: makeSnap(9.4, 10.6), // ~12% spread
      locale: 'fr',
    });
    expect(advice?.spreadAdvice.mode).toBe('limit');
    expect(advice?.spreadAdvice.liquidity).toBe('medium');
    expect(advice?.spreadAdvice.label).toContain('Ordre limite conseillé');
    expect(advice?.spreadAdvice.suggestedLimitRatio).toBeGreaterThan(9.4);
  });

  it('flags wide spread (> 18%) and warns on low liquidity slot/gold risk', () => {
    const lowLiqRates = makeRates({
      exchangeCatalog: {
        'flesh-catalyst': {
          id: 'flesh-catalyst',
          name: 'Flesh Catalyst',
          category: 'Breach',
          primaryValue: 0.05,
          valueInExalted: 7.5,
          volumePrimaryValue: 1.5, // Low liquidity
        },
      },
    });
    const advice = analyzeCurrencyItem(makeItem('Flesh Catalyst', '20/20'), lowLiqRates, {
      exchangeSnapshot: makeSnap(8, 12), // 40% spread
      locale: 'fr',
    });
    expect(advice?.spreadAdvice.mode).toBe('wide_spread');
    expect(advice?.spreadAdvice.liquidity).toBe('low');
    expect(advice?.spreadAdvice.label).toContain('Spread large');
    expect(advice?.spreadAdvice.warning).toContain('1/10');
  });
});

describe('currency-advisor: delta7dVsDiv & 3-stage reserve verdict', () => {
  it('computes relative 7d delta vs Divine canceling Exalted inflation (+20% vs +30% = -7.7%)', () => {
    const res = computeDelta7dVsDivine(
      'omen-of-light',
      { totalChange: 20, data: [0, 5, 10, 14, 16, 18, 20] },
      { totalChange: 30, data: [0, 6, 12, 18, 22, 26, 30] },
    );
    expect(res.delta7dVsDiv).toBe(-7.7);
    expect(res.validPointsCount).toBe(7);
  });

  it('maps PoE2 consensus priors accurately across all 5 profiles', () => {
    expect(resolveCurrencyPrior({ id: 'mirror', name: 'Mirror of Kalandra' }).profile).toBe(
      'excellent_store',
    );
    expect(resolveCurrencyPrior({ id: 'hinekoras-lock', name: "Hinekora's Lock" }).profile).toBe(
      'excellent_store',
    );
    expect(resolveCurrencyPrior({ id: 'omen-of-whittling', name: 'Omen of Whittling', category: 'Ritual' }).profile).toBe(
      'good_store',
    );
    expect(resolveCurrencyPrior({ id: 'divine', name: 'Divine Orb' }).profile).toBe('liquid_pivot');
    expect(resolveCurrencyPrior({ id: 'flesh-catalyst', name: 'Flesh Catalyst', category: 'Breach' }).profile).toBe(
      'meta_dependent',
    );
    expect(resolveCurrencyPrior({ id: 'exalted', name: 'Exalted Orb' }).profile).toBe(
      'early_erosion',
    );
    expect(resolveCurrencyPrior({ id: 'vaal', name: 'Vaal Orb' }).profile).toBe('early_erosion');
  });

  it('transitions reserve verdict: prior -> diverging warning -> league-confirmed', () => {
    // Stage 1: Insufficient history (< 3 points) -> prior ("Généralement")
    const stage1Rates = makeRates({
      exchangeCatalog: {
        'omen-of-whittling': {
          id: 'omen-of-whittling',
          name: 'Omen of Whittling',
          category: 'Ritual',
          primaryValue: 1,
          valueInExalted: 150,
          volumePrimaryValue: 100,
          sparkline: { totalChange: 2, data: [0, 2] },
        },
        divine: {
          id: 'divine',
          name: 'Divine Orb',
          category: 'Currency',
          primaryValue: 1,
          valueInExalted: 150,
          sparkline: { totalChange: 1, data: [0, 1] },
        },
      },
    });
    const s1 = analyzeCurrencyItem(makeItem('Omen of Whittling', '1/10', 'Omen'), stage1Rates, {
      locale: 'fr',
    });
    expect(s1?.reserveVerdict.stage).toBe('prior');
    expect(s1?.reserveVerdict.displayLabel).toContain('Généralement : Très bonne réserve');

    // Stage 2: Diverging (good_store prior but -20% vs Div over 7d) -> alert
    const stage2Rates = makeRates({
      exchangeCatalog: {
        'omen-of-whittling': {
          id: 'omen-of-whittling',
          name: 'Omen of Whittling',
          category: 'Ritual',
          primaryValue: 1,
          valueInExalted: 150,
          volumePrimaryValue: 100,
          sparkline: { totalChange: -16, data: [0, -4, -8, -12, -16] },
        },
        divine: {
          id: 'divine',
          name: 'Divine Orb',
          category: 'Currency',
          primaryValue: 1,
          valueInExalted: 150,
          sparkline: { totalChange: 5, data: [0, 1, 2, 4, 5] },
        },
      },
    });
    const s2 = analyzeCurrencyItem(makeItem('Omen of Whittling', '1/10', 'Omen'), stage2Rates, {
      locale: 'fr',
    });
    expect(s2?.reserveVerdict.stage).toBe('diverging');
    expect(s2?.reserveVerdict.diverging).toBe(true);
    expect(s2?.reserveVerdict.displayLabel).toContain('-20.0% vs Div (7j)');

    // Stage 3: Confirmed (>= 6 valid points & liquidity >= medium)
    const stage3Rates = makeRates({
      exchangeCatalog: {
        'omen-of-whittling': {
          id: 'omen-of-whittling',
          name: 'Omen of Whittling',
          category: 'Ritual',
          primaryValue: 1,
          valueInExalted: 150,
          volumePrimaryValue: 100,
          sparkline: { totalChange: 12, data: [0, 2, 4, 6, 8, 10, 12] },
        },
        divine: {
          id: 'divine',
          name: 'Divine Orb',
          category: 'Currency',
          primaryValue: 1,
          valueInExalted: 150,
          sparkline: { totalChange: 10, data: [0, 2, 3, 5, 7, 9, 10] },
        },
      },
    });
    const s3 = analyzeCurrencyItem(makeItem('Omen of Whittling', '1/10', 'Omen'), stage3Rates, {
      locale: 'fr',
    });
    expect(s3?.reserveVerdict.stage).toBe('confirmed');
    expect(s3?.reserveVerdict.displayLabel).toBe('Réserve confirmée');
    expect(s3?.reserveVerdict.priorTooltip).toContain('Très bonne réserve');
  });
});

describe('currency-advisor: PoE2 readable ratios, 29x Transmute realism & OCR matcher', () => {
  it('formats ratios < 1 as inverted N : 1 ratios and >= 1 as X / u', () => {
    expect(formatExchangeRatio(150, 'exalted')).toBe('150 ex / u');
    expect(formatExchangeRatio(2.5, 'divine')).toBe('2.5 div / u');
    expect(formatExchangeRatio(1 / 4.2, 'exalted')).toBe('4.2 : 1 ex');
    expect(formatExchangeRatio(1 / 48, 'chaos')).toBe('48 : 1 chaos');
    expect(formatExchangeRatio(0.0008, 'divine')).toBe('1 250 : 1 div');
  });

  it('handles 29x Orb of Transmutation realistically in poe.ninja fallback mode', () => {
    const rates = makeRates({
      ratesInExalted: {
        exalted: 1,
        chaos: 12,
        divine: 300,
        transmute: 0.24,
      },
      divineInExalted: 300,
      chaosInExalted: 12,
      divineInChaos: 25,
      exchangeCatalog: {
        transmute: {
          id: 'transmute',
          name: 'Orb of Transmutation',
          category: 'Currency',
          primaryValue: 0.24 / 300,
          valueInExalted: 0.24,
          volumePrimaryValue: 200,
          sparkline: { totalChange: 25, data: [0, 5, 10, 15, 20, 25] }, // contradicts early_erosion prior
        },
        divine: {
          id: 'divine',
          name: 'Divine Orb',
          category: 'Currency',
          primaryValue: 1,
          valueInExalted: 300,
          sparkline: { totalChange: 0, data: [0, 0, 0, 0, 0, 0] },
        },
      },
    });

    const item = makeItem('Orb of Transmutation', '29/40');
    const advice = analyzeCurrencyItem(item, rates, { locale: 'fr' });
    expect(advice).not.toBeNull();

    // Fallback poe.ninja mode -> no fake % deltas, no "Gain nominal +0.0%" Gold warning
    expect(advice!.hasRealMarketComparison).toBe(false);
    expect(advice!.goldInefficiencyWarning).toBe(false);

    const divPair = advice!.comparisons.find((c) => c.currency === 'divine');
    expect(divPair?.stackReachable).toBe(false);
    expect(divPair?.minUnitsForOne).toBe(1250);
    expect(divPair?.estimatedGoldForStack).toBe(0);
    expect(divPair?.isBest).toBe(false);
    expect(divPair?.formattedRatio).toBe('1 250 : 1 div');

    const chaosPair = advice!.comparisons.find((c) => c.currency === 'chaos');
    expect(chaosPair?.stackReachable).toBe(false);
    expect(chaosPair?.minUnitsForOne).toBe(50);
    expect(chaosPair?.estimatedGoldForStack).toBe(0);

    const exPair = advice!.comparisons.find((c) => c.currency === 'exalted');
    expect(exPair?.stackReachable).toBe(true);
    expect(exPair?.wholeQuoteUnitsForStack).toBe(6); // floor(29 * 0.24 = 6.96)
    expect(exPair?.estimatedGoldForStack).toBe(6 * 120);
    expect(exPair?.deltaNominalPct).toBe(0);
    expect(exPair?.deltaNetPct).toBe(0);
    expect(advice!.bestCurrency).toBe('exalted');

    // Bubblegum currency (< 2 ex) must NOT trigger dramatic divergence ALERTE banner
    expect(advice!.reserveVerdict.diverging).toBe(false);
    expect(advice!.reserveVerdict.stage).toBe('prior');
    expect(advice!.reserveVerdict.tone).toBe('neutral');
  });

  it('matches noisy tooltip OCR text and distinguishes Aug / Greater Aug / Perfect Aug', () => {
    const catalog = {
      'fracturing-orb': {
        id: 'fracturing-orb',
        name: 'Fracturing Orb',
        category: 'Currency',
        primaryValue: 1.5,
        valueInExalted: 450,
      },
      aug: {
        id: 'aug',
        name: 'Orb of Augmentation',
        category: 'Currency',
        primaryValue: 0.001,
        valueInExalted: 0.3,
      },
      'greater-orb-of-augmentation': {
        id: 'greater-orb-of-augmentation',
        name: 'Greater Orb of Augmentation',
        category: 'Currency',
        primaryValue: 0.003,
        valueInExalted: 0.9,
      },
      'perfect-orb-of-augmentation': {
        id: 'perfect-orb-of-augmentation',
        name: 'Perfect Orb of Augmentation',
        category: 'Currency',
        primaryValue: 0.2,
        valueInExalted: 60,
      },
    };

    const noisyFract = matchCurrencyFromOcrText(
      'FRACTURING ORB\nFRACTURE A RANDOM MODIFIER ON A RARE ITEM\nLOCKING IT IN PLACE',
      catalog,
    );
    expect(noisyFract?.id).toBe('fracturing-orb');
    expect(noisyFract?.confidence).toBeGreaterThanOrEqual(0.9);

    const exactAug = matchCurrencyFromOcrText('Orb of Augmentation\nStack Size: 14', catalog);
    expect(exactAug?.id).toBe('aug');

    const greaterAug = matchCurrencyFromOcrText('Greater Orb of Augmentation\nAugments a Magic item', catalog);
    expect(greaterAug?.id).toBe('greater-orb-of-augmentation');

    const perfectAug = matchCurrencyFromOcrText('PERFECT 0RB OF AUGMENTATION\nI WANT', catalog);
    expect(perfectAug?.id).toBe('perfect-orb-of-augmentation');

    // Quick search helper filters cleanly
    const rates = makeRates({ exchangeCatalog: catalog });
    const hits = searchExchangeCatalog('perfect aug', rates);
    expect(hits[0]?.id).toBe('perfect-orb-of-augmentation');
  });

  it('targets the exact hovered slot in a 3-column Currency Exchange grid using BoundingRect', () => {
    const gridCatalog = {
      'kulemaks-dominion': {
        id: 'kulemaks-dominion',
        name: "Kulemak's Dominion",
        category: 'Fragments',
        primaryValue: 0.0033,
        valueInExalted: 1,
      },
      'amanamus-tithe': {
        id: 'amanamus-tithe',
        name: "Amanamu's Tithe",
        category: 'Abyss',
        primaryValue: 0.05,
        valueInExalted: 15,
      },
      'eshs-radiance': {
        id: 'eshs-radiance',
        name: "Esh's Radiance",
        category: 'Breach',
        primaryValue: 0.02,
        valueInExalted: 6,
      },
      'rakiatas-flow': {
        id: 'rakiatas-flow',
        name: "Rakiata's Flow",
        category: 'Idols',
        primaryValue: 0.03,
        valueInExalted: 9,
      },
      'tacatis-ire': {
        id: 'tacatis-ire',
        name: "Tacati's Ire",
        category: 'LineageSupportGems',
        primaryValue: 0.04,
        valueInExalted: 12,
      },
      aug: {
        id: 'aug',
        name: 'Orb of Augmentation',
        category: 'Currency',
        primaryValue: 0.001,
        valueInExalted: 0.3,
      },
      'greater-orb-of-augmentation': {
        id: 'greater-orb-of-augmentation',
        name: 'Greater Orb of Augmentation',
        category: 'Currency',
        primaryValue: 0.003,
        valueInExalted: 0.9,
      },
    };

    // Simulated 3-column grid (row height ~50px, column gap > 30px)
    const lines = [
      { text: "Kulemak's Dominion", x: 10, y: 12, width: 150, height: 18 },
      { text: "Amanamu's Tithe", x: 200, y: 12, width: 135, height: 18 },
      { text: "Esh's Radiance", x: 380, y: 12, width: 110, height: 18 },
      { text: "Rakiata's Flow", x: 90, y: 64, width: 115, height: 18 },
      { text: "Tacati's Ire", x: 250, y: 64, width: 95, height: 18 },
    ];

    // 1. Cursor directly on Tacati's Ire (never let Kulemak's Dominion above-left win!)
    const hitTacati = matchCurrencyFromOcrLines(
      { cursorRelX: 280, cursorRelY: 73, captureWidth: 460, captureHeight: 280, lines },
      gridCatalog,
    );
    expect(hitTacati?.id).toBe('tacatis-ire');
    expect(hitTacati?.spatialPass).toBe('slot');

    // 2. Cursor hovering icon 45px left of Rakiata's Flow label on same row
    const hitRakiata = matchCurrencyFromOcrLines(
      { cursorRelX: 45, cursorRelY: 72, captureWidth: 460, captureHeight: 280, lines },
      gridCatalog,
    );
    expect(hitRakiata?.id).toBe('rakiatas-flow');
    expect(hitRakiata?.spatialPass).toBe('slot');

    // 3. Greater Orb of Augmentation vs Orb of Augmentation on the same line
    const hitGreaterAug = matchCurrencyFromOcrLines(
      {
        cursorRelX: 80,
        cursorRelY: 50,
        captureWidth: 460,
        captureHeight: 280,
        lines: [{ text: 'Greater Orb of Augmentation', x: 30, y: 41, width: 200, height: 18 }],
      },
      gridCatalog,
    );
    expect(hitGreaterAug?.id).toBe('greater-orb-of-augmentation');
  });

  it('filters aberrant GGG Divine pair (708:1 div on 0.24 ex) and picks liquid Exalt spread', () => {
    const rates = makeRates({
      ratesInExalted: {
        exalted: 1,
        chaos: 12,
        divine: 297,
        transmute: 0.24,
      },
      divineInExalted: 297,
      chaosInExalted: 12,
      divineInChaos: 24.75,
      exchangeCatalog: {
        transmute: {
          id: 'transmute',
          name: 'Orb of Transmutation',
          category: 'Currency',
          primaryValue: 0.24 / 297,
          valueInExalted: 0.24,
          volumePrimaryValue: 200,
        },
      },
    });

    const exchangeSnapshot: CurrencyExchangeSnapshot = {
      league: 'Conquerors of Wraeclast',
      fetchedAt: 1_000_000,
      source: 'ggg-cdn',
      digestId: 1797868800,
      pairs: {
        'transmute|exalted': {
          baseId: 'transmute',
          quoteId: 'exalted',
          baseVolume: 20_000,
          quoteVolume: 4800,
          lowestRatio: 1 / 4.3,
          highestRatio: 1 / 4.1,
          vwapRatio: 0.24,
        },
        'transmute|divine': {
          // 708 : 1 div -> implied 0.42 ex/u (+75% vs poe.ninja 0.24 ex!) + fake 111% spread
          baseId: 'transmute',
          quoteId: 'divine',
          baseVolume: 2124,
          quoteVolume: 3,
          lowestRatio: 1 / 1200,
          highestRatio: 1 / 350,
          vwapRatio: 1 / 708,
        },
      },
    };

    const advice = analyzeCurrencyItem(makeItem('Orb of Transmutation', '29/40'), rates, {
      exchangeSnapshot,
    });
    expect(advice).not.toBeNull();
    const divPair = advice!.comparisons.find((c) => c.currency === 'divine');
    expect(divPair?.source).toBe('poe.ninja');
    expect(divPair?.isLiquid).toBe(false);
    expect(divPair?.isBest).toBe(false);
    // Spread comes from liquid Exalt pair (~4.8% direct), NOT the aberrant 111% Divine pair
    expect(advice!.spreadAdvice.pairCurrency).toBe('exalted');
    expect(advice!.spreadAdvice.mode).toBe('direct');
    expect((advice!.spreadAdvice.spreadPct ?? 99)).toBeLessThan(6);
  });

  it('does not show "stack inférieur au minimum d\'échange" on Kulemak\'s Dominion (1 ex, low liquidity)', () => {
    const rates = makeRates({
      ratesInExalted: {
        exalted: 1,
        chaos: 12,
        divine: 297,
        'kulemaks-dominion': 1,
      },
      exchangeCatalog: {
        'kulemaks-dominion': {
          id: 'kulemaks-dominion',
          name: "Kulemak's Dominion",
          category: 'Fragments',
          primaryValue: 1 / 297,
          valueInExalted: 1,
          volumePrimaryValue: 0.1, // Low liquidity -> all fallback pairs marked illiquid
        },
      },
    });
    const advice = analyzeCurrencyItem(makeItem("Kulemak's Dominion", '1/10', 'Fragments'), rates, {
      exchangeSnapshot: {
        league: 'Conquerors of Wraeclast',
        fetchedAt: 1_000_000,
        source: 'ggg-cdn',
        pairs: {},
      },
      locale: 'fr',
    });
    expect(advice).not.toBeNull();
    expect(advice!.spreadAdvice.liquidity).toBe('low');
    expect(advice!.accumulateWarning).toBe(false);
    expect(advice!.accumulateMessage).toBeUndefined();
    expect(advice!.spreadAdvice.label).toContain('Liquidité faible');
    expect(advice!.spreadAdvice.warning).toContain('Aucun échange GGG sur la dernière heure');
  });

  it('maps poe.ninja icon stems to GGG Metadata/Items segments across categories', () => {
    const iconMap = buildCatalogIconSegmentMap({
      'omen-of-abyssal-echoes': {
        id: 'omen-of-abyssal-echoes',
        name: 'Omen of Abyssal Echoes',
        category: 'Ritual',
        primaryValue: 2.38,
        valueInExalted: 700,
        icon: 'https://assets.poe.ninja/poe2/items/omen/omenonabyssrerolloptions.webp',
      },
    });
    expect(iconMap['omenonabyssrerolloptions']).toBe('omen-of-abyssal-echoes');
  });

  it('uses real 7d Exalted curve and inverse Mirror / Lock purchasing power for Divine Orb benchmark', () => {
    // Divine +10% vs Exalted, Mirror +37.5% vs Exalted -> Mirror +25% vs Divine -> Divine -20% vs Mirror
    const ratesWithMirror = makeRates({
      exchangeCatalog: {
        divine: {
          id: 'divine',
          name: 'Divine Orb',
          category: 'Currency',
          primaryValue: 1,
          valueInExalted: 150,
          volumePrimaryValue: 1000,
          sparkline: { totalChange: 10, data: [0, 2, 4, 6, 8, 9, 10] },
        },
        mirror: {
          id: 'mirror',
          name: 'Mirror of Kalandra',
          category: 'Currency',
          primaryValue: 333,
          valueInExalted: 50_000,
          volumePrimaryValue: 200,
          sparkline: { totalChange: 37.5, data: [0, 6, 12, 18, 25, 31, 37.5] },
        },
      },
    });

    const divFr = analyzeCurrencyItem(makeItem('Divine Orb', '1/10'), ratesWithMirror, {
      locale: 'fr',
    })!;
    expect(divFr.relativeTrend.isDivineBenchmark).toBe(true);
    expect(divFr.relativeTrend.delta7dVsDiv).toBeNull();
    expect(divFr.relativeTrend.relativeSeries).toEqual([]);
    expect(divFr.relativeTrend.delta7dVsEx).toBe(10);
    expect(divFr.relativeTrend.delta7dVsBenchmark).toBe(-20);
    expect(divFr.relativeTrend.benchmarkCurrency).toBe('mirror');
    expect(divFr.reserveVerdict.displayLabel).toBe('Étalon du marché');
    expect(divFr.reserveVerdict.badgeLabel).toBe('REF');
    expect(divFr.reserveVerdict.displayLabel).not.toContain('Stable vs Div');
    expect(divFr.reserveVerdict.explanation).toBe(
      'Référence liquide : +10.0% vs Exalt · -20.0% vs Mirror (7j)',
    );

    const divEn = analyzeCurrencyItem(makeItem('Divine Orb', '1/10'), ratesWithMirror, {
      locale: 'en',
    })!;
    expect(divEn.reserveVerdict.displayLabel).toBe('Market benchmark');
    expect(divEn.reserveVerdict.badgeLabel).toBe('REF');
    expect(divEn.reserveVerdict.explanation).toBe(
      'Liquid benchmark: +10.0% vs Exalt · -20.0% vs Mirror (7d)',
    );

    // Fallback to Hinekora's Lock when Mirror sparkline is unavailable
    const ratesWithLock = makeRates({
      exchangeCatalog: {
        divine: {
          id: 'divine',
          name: 'Divine Orb',
          category: 'Currency',
          primaryValue: 1,
          valueInExalted: 150,
          sparkline: { totalChange: 0, data: [0, 0, 0, 0, 0, 0, 0] },
        },
        'hinekoras-lock': {
          id: 'hinekoras-lock',
          name: "Hinekora's Lock",
          category: 'Currency',
          primaryValue: 40,
          valueInExalted: 6000,
          sparkline: { totalChange: 25, data: [0, 5, 10, 15, 18, 22, 25] },
        },
      },
    });
    const divLock = analyzeCurrencyItem(makeItem('Divine Orb', '1/10'), ratesWithLock, {
      locale: 'en',
    })!;
    expect(divLock.relativeTrend.benchmarkCurrency).toBe('hinekoras-lock');
    expect(divLock.relativeTrend.delta7dVsBenchmark).toBe(-20);
    expect(divLock.reserveVerdict.explanation).toBe(
      "Liquid benchmark: +0.0% vs Exalt · -20.0% vs Hinekora's Lock (7d)",
    );

    // Omits Mirror/Lock part completely when neither curve is available
    const ratesNoBench = makeRates({
      exchangeCatalog: {
        divine: {
          id: 'divine',
          name: 'Divine Orb',
          category: 'Currency',
          primaryValue: 1,
          valueInExalted: 150,
          sparkline: { totalChange: 12.4, data: [0, 2, 4, 6, 8, 10, 12.4] },
        },
      },
    });
    const divSolo = analyzeCurrencyItem(makeItem('Divine Orb', '1/10'), ratesNoBench, {
      locale: 'fr',
    })!;
    expect(divSolo.relativeTrend.delta7dVsBenchmark).toBeUndefined();
    expect(divSolo.reserveVerdict.explanation).toBe('Référence liquide : +12.4% vs Exalt (7j)');
  });
});
