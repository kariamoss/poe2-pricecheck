import { describe, expect, it } from 'vitest';
import {
  buildCatalogIconSegmentMap,
  computeCleanExchangeOrder,
  computeDelta7dVsDivine,
  findBestExchangeRoutes,
  normalizeExchangeItemId,
  parseGggExchangeDigest,
  rankSpreadOpportunities,
  rankStoreOfValue,
  resolveCanonicalExchangeId,
  searchExchangeCatalog,
  type CurrencyExchangeSnapshot,
  type CurrencyRatesSnapshot,
} from '@poe2-pricecheck/core';

function makeRates(): CurrencyRatesSnapshot {
  return {
    league: 'Conquerors of Wraeclast',
    ratesInExalted: {
      exalted: 1,
      chaos: 10,
      divine: 200,
      'omen-of-whittling': 400,
      'omen-of-light': 4000,
      'diallas-desire': 19_000,
      'flesh-catalyst': 50,
      vaal: 4,
      alch: 1,
      'illiquid-relic': 1000,
    },
    divineInExalted: 200,
    chaosInExalted: 10,
    divineInChaos: 20,
    fetchedAt: 1_000_000,
    source: 'poe.ninja',
    exchangeCatalog: {
      exalted: {
        id: 'exalted',
        name: 'Exalted Orb',
        category: 'Currency',
        primaryValue: 1 / 200,
        valueInExalted: 1,
        volumePrimaryValue: 5000,
        sparkline: { totalChange: -30, data: [0, -5, -10, -15, -20, -25, -30] },
      },
      chaos: {
        id: 'chaos',
        name: 'Chaos Orb',
        category: 'Currency',
        primaryValue: 10 / 200,
        valueInExalted: 10,
        volumePrimaryValue: 3000,
        sparkline: { totalChange: 0, data: [0, 0, 0, 0, 0, 0, 0] },
      },
      divine: {
        id: 'divine',
        name: 'Divine Orb',
        category: 'Currency',
        primaryValue: 1,
        valueInExalted: 200,
        volumePrimaryValue: 8000,
        sparkline: { totalChange: 0, data: [0, 0, 0, 0, 0, 0, 0] },
      },
      'omen-of-whittling': {
        id: 'omen-of-whittling',
        name: 'Omen of Whittling',
        category: 'Ritual',
        primaryValue: 2,
        valueInExalted: 400,
        volumePrimaryValue: 180,
        sparkline: { totalChange: 14, data: [0, 2, 4, 6, 9, 12, 14] },
      },
      'flesh-catalyst': {
        id: 'flesh-catalyst',
        name: 'Flesh Catalyst',
        category: 'Breach',
        primaryValue: 0.25,
        valueInExalted: 50,
        volumePrimaryValue: 90,
        sparkline: { totalChange: 6, data: [0, 1, 2, 3, 4, 5, 6] },
      },
      'diallas-desire': {
        id: 'diallas-desire',
        name: "Dialla's Desire",
        category: 'LineageSupportGems',
        primaryValue: 95,
        valueInExalted: 19_000,
        volumePrimaryValue: 60,
        sparkline: { totalChange: 18, data: [0, 3, 6, 9, 12, 15, 18] },
      },
      vaal: {
        id: 'vaal',
        name: 'Vaal Orb',
        category: 'Currency',
        primaryValue: 0.02,
        valueInExalted: 4,
        volumePrimaryValue: 400,
        sparkline: { totalChange: -18, data: [0, -3, -6, -9, -12, -15, -18] },
      },
      'illiquid-relic': {
        id: 'illiquid-relic',
        name: 'Illiquid Relic',
        category: 'Fragments',
        primaryValue: 5,
        valueInExalted: 1000,
        volumePrimaryValue: 0.5, // Low liquidity -> must be excluded from rankings
        sparkline: { totalChange: 90, data: [0, 15, 30, 45, 60, 75, 90] },
      },
      'architects-orb': {
        id: 'architects-orb',
        name: "Architect's Orb",
        category: 'Currency',
        primaryValue: 1,
        valueInExalted: 200,
        volumePrimaryValue: 45,
        sparkline: { totalChange: 5, data: [0, 1, 2, 3, 4, 5, 5] },
      },
    },
  };
}

describe('currency-router: GGG slug normalization & 2-hop router', () => {
  it('normalizes apostrophe/hyphen GGG IDs cleanly', () => {
    const iconMap = buildCatalogIconSegmentMap(makeRates().exchangeCatalog);
    expect(normalizeExchangeItemId("Metadata/Items/Gems/SupportGemDiallaLineage")).toBe(
      'diallas-desire',
    );
    expect(normalizeExchangeItemId("Metadata/Items/Currency/HinekorasLock")).toBe('hinekoras-lock');
    expect(normalizeExchangeItemId("Metadata/Items/MapFragments/KulemaksDominion")).toBe(
      'kulemaks-dominion',
    );
    expect(normalizeExchangeItemId("Metadata/Items/Currency/ArchitectsOrb", undefined, undefined, iconMap)).toBe(
      'architects-orb',
    );
  });

  it('finds a profitable 2-hop route (Item -> Chaos -> Divine) beating Direct', () => {
    const rates = makeRates();
    const ggg: CurrencyExchangeSnapshot = {
      league: 'Conquerors of Wraeclast',
      fetchedAt: 1_000_000,
      source: 'ggg-cdn',
      pairs: {
        // Direct Item -> Divine: 1.9 div/u
        'omen-of-whittling|divine': {
          baseId: 'omen-of-whittling',
          quoteId: 'divine',
          baseVolume: 40,
          quoteVolume: 76,
          lowestRatio: 1.85,
          highestRatio: 1.95,
          vwapRatio: 1.9,
        },
        // Item -> Chaos: 46 chaos/u (worth 2.3 div/u!)
        'omen-of-whittling|chaos': {
          baseId: 'omen-of-whittling',
          quoteId: 'chaos',
          baseVolume: 50,
          quoteVolume: 2300,
          lowestRatio: 45,
          highestRatio: 47,
          vwapRatio: 46,
        },
        // Chaos -> Divine: 1 div = 20 chaos
        'chaos|divine': {
          baseId: 'chaos',
          quoteId: 'divine',
          baseVolume: 4000,
          quoteVolume: 200,
          lowestRatio: 1 / 20.2,
          highestRatio: 1 / 19.8,
          vwapRatio: 1 / 20,
        },
      },
    };

    const routes = findBestExchangeRoutes('omen-of-whittling', 'divine', 5, rates, ggg);
    expect(routes[0]?.id).toBe('via-chaos');
    expect(routes[0]?.isBest).toBe(true);
    expect(routes[0]?.estimatedWantAmount).toBeCloseTo(11.5, 2);
    expect(routes[0]?.deltaPctVsDirect).toBeGreaterThan(15);
    expect(routes[0]?.totalGoldCost).toBeGreaterThan(0);
  });

  it('flags goldWarning when extra Gold cancels a tiny nominal gain on a 2-hop route', () => {
    const rates = makeRates();
    const ggg: CurrencyExchangeSnapshot = {
      league: 'Conquerors of Wraeclast',
      fetchedAt: 1_000_000,
      source: 'ggg-cdn',
      pairs: {
        // Direct Item -> Divine: 2.00 div/u
        'omen-of-whittling|divine': {
          baseId: 'omen-of-whittling',
          quoteId: 'divine',
          baseVolume: 40,
          quoteVolume: 80,
          lowestRatio: 1.98,
          highestRatio: 2.02,
          vwapRatio: 2.0,
        },
        // Item -> Exalt: 404 ex/u (+1% nominal), huge Gold fee (404 * 120g = 48.5kg per item!)
        'omen-of-whittling|exalted': {
          baseId: 'omen-of-whittling',
          quoteId: 'exalted',
          baseVolume: 30,
          quoteVolume: 12_120,
          lowestRatio: 400,
          highestRatio: 408,
          vwapRatio: 404,
        },
        'exalted|divine': {
          baseId: 'exalted',
          quoteId: 'divine',
          baseVolume: 50_000,
          quoteVolume: 250,
          lowestRatio: 1 / 202,
          highestRatio: 1 / 198,
          vwapRatio: 1 / 200,
        },
      },
    };

    const routes = findBestExchangeRoutes('omen-of-whittling', 'divine', 5, rates, ggg);
    const viaEx = routes.find((r) => r.id === 'via-exalted');
    expect(viaEx?.deltaPctVsDirect).toBeGreaterThan(0);
    expect(viaEx?.goldWarning).toBe(true);
    expect(viaEx?.warningMessage).toContain('Gold');
    expect(routes[0]?.id).toBe('direct');
  });
});

describe('currency-router: clean integer order, store-of-value & spread rankings', () => {
  it('computes clean integer orders for fractional ratios (5.2:1 ex and 95 div/u)', () => {
    const rates = makeRates();
    rates.ratesInExalted['transmute'] = 1 / 5.2;
    rates.exchangeCatalog!['transmute'] = {
      id: 'transmute',
      name: 'Orb of Transmutation',
      category: 'Currency',
      primaryValue: 1 / (5.2 * 200),
      valueInExalted: 1 / 5.2,
      volumePrimaryValue: 300,
    };

    const transmuteOrder = computeCleanExchangeOrder('transmute', 'exalted', 26, rates);
    expect(transmuteOrder).not.toBeNull();
    expect(Number.isInteger(transmuteOrder!.direct.wantQty)).toBe(true);
    expect(Number.isInteger(transmuteOrder!.direct.haveQty)).toBe(true);
    expect(transmuteOrder!.direct.wantQty / transmuteOrder!.direct.haveQty).toBeCloseTo(1 / 5.2, 2);
    expect(transmuteOrder!.limit.wantQty / transmuteOrder!.limit.haveQty).toBeGreaterThan(
      transmuteOrder!.direct.wantQty / transmuteOrder!.direct.haveQty,
    );

    const diallaOrder = computeCleanExchangeOrder('diallas-desire', 'divine', 1, rates);
    expect(diallaOrder).not.toBeNull();
    expect(diallaOrder!.direct.wantQty).toBe(95);
    expect(diallaOrder!.direct.haveQty).toBe(1);
    expect(diallaOrder!.limit.wantQty).toBeGreaterThanOrEqual(96);
  });

  it('ranks Store of Value by budget tier, excludes illiquid items, and supports erosion mode', () => {
    const rates = makeRates();
    const all = rankStoreOfValue(rates, { budget: 'all' });
    expect(all.some((r) => r.id === 'illiquid-relic')).toBe(false);
    expect(all[0]?.id).toBe('diallas-desire');

    const small = rankStoreOfValue(rates, { budget: 'small' });
    expect(small.every((r) => r.unitDivine < 1)).toBe(true);
    expect(small.some((r) => r.id === 'flesh-catalyst')).toBe(true);

    const medium = rankStoreOfValue(rates, { budget: 'medium' });
    expect(medium.every((r) => r.unitDivine >= 1 && r.unitDivine < 15)).toBe(true);
    expect(medium.some((r) => r.id === 'omen-of-whittling')).toBe(true);

    const endgame = rankStoreOfValue(rates, { budget: 'endgame' });
    expect(endgame.every((r) => r.unitDivine >= 15)).toBe(true);
    expect(endgame[0]?.id).toBe('diallas-desire');

    const erosion = rankStoreOfValue(rates, { budget: 'erosion' });
    expect(erosion.some((r) => r.id === 'exalted')).toBe(true);
    expect(erosion.some((r) => r.id === 'vaal')).toBe(true);
    expect(erosion.some((r) => r.id === 'diallas-desire')).toBe(false);
  });

  it('ranks valid liquid GGG spread opportunities and excludes outliers / illiquids', () => {
    const rates = makeRates();
    const ggg: CurrencyExchangeSnapshot = {
      league: 'Conquerors of Wraeclast',
      fetchedAt: 1_000_000,
      source: 'ggg-cdn',
      pairs: {
        'omen-of-whittling|divine': {
          baseId: 'omen-of-whittling',
          quoteId: 'divine',
          baseVolume: 50,
          quoteVolume: 100,
          lowestRatio: 1.8,
          highestRatio: 2.2, // 20% spread
          vwapRatio: 2.0,
        },
        'flesh-catalyst|exalted': {
          baseId: 'flesh-catalyst',
          quoteId: 'exalted',
          baseVolume: 100,
          quoteVolume: 5000,
          lowestRatio: 47,
          highestRatio: 53, // 12% spread
          vwapRatio: 50,
        },
        // Outlier (way off poe.ninja) -> excluded
        'architects-orb|divine': {
          baseId: 'architects-orb',
          quoteId: 'divine',
          baseVolume: 20,
          quoteVolume: 10,
          lowestRatio: 1.8,
          highestRatio: 4.5,
          vwapRatio: 3.1,
        },
        // Illiquid -> excluded
        'illiquid-relic|divine': {
          baseId: 'illiquid-relic',
          quoteId: 'divine',
          baseVolume: 1,
          quoteVolume: 0.5,
          lowestRatio: 3,
          highestRatio: 7,
          vwapRatio: 5,
        },
      },
    };

    const spreads = rankSpreadOpportunities(rates, ggg);
    expect(spreads.map((s) => s.id)).toEqual(['omen-of-whittling', 'flesh-catalyst']);
    expect(spreads[0]?.spreadPct).toBeCloseTo(18.2, 0);
    expect(spreads[1]?.spreadPct).toBeCloseTo(11.3, 0);
    expect(spreads[0]?.formattedLow).toBeTruthy();
    expect(spreads[0]?.formattedHigh).toBeTruthy();
  });

  it('uses homogeneous poe.ninja rates (zero fake % delta) when GGG pairs are incomplete', () => {
    const rates = makeRates();
    const partialGgg: CurrencyExchangeSnapshot = {
      league: 'Conquerors of Wraeclast',
      fetchedAt: 1_000_000,
      source: 'ggg-cdn',
      pairs: {
        // Only Chaos->Divine exists, missing Item->Chaos / Item->Divine
        'chaos|divine': {
          baseId: 'chaos',
          quoteId: 'divine',
          baseVolume: 5000,
          quoteVolume: 230, // ~21.7 chaos/div vs poe.ninja 20 -> would have caused fake -8% delta!
          lowestRatio: 1 / 22,
          highestRatio: 1 / 21,
          vwapRatio: 1 / 21.7,
        },
      },
    };

    const routes = findBestExchangeRoutes('omen-of-whittling', 'divine', 2, rates, partialGgg);
    expect(routes.length).toBeGreaterThanOrEqual(2);
    expect(routes.every((r) => r.isUniformNinjaFallback === true)).toBe(true);
    expect(routes.every((r) => r.deltaPctVsDirect === 0)).toBe(true);
  });

  it('rejects small integer rounding spreads (1:1 vs 1:3) and low-value Chaos quotes', () => {
    const rates = makeRates();
    rates.ratesInExalted['whetstone'] = 0.5;
    rates.exchangeCatalog!['whetstone'] = {
      id: 'whetstone',
      name: "Blacksmith's Whetstone",
      category: 'Currency',
      primaryValue: 0.5 / 200,
      valueInExalted: 0.5,
      volumePrimaryValue: 100,
    };
    rates.ratesInExalted['tiny-item'] = 10;
    rates.exchangeCatalog!['tiny-item'] = {
      id: 'tiny-item',
      name: 'Tiny Item',
      category: 'Essences',
      primaryValue: 10 / 200,
      valueInExalted: 10,
      volumePrimaryValue: 80,
    };

    const ggg: CurrencyExchangeSnapshot = {
      league: 'Conquerors of Wraeclast',
      fetchedAt: 1_000_000,
      source: 'ggg-cdn',
      pairs: {
        // Whetstone (< 1 ex) quoted in Chaos -> rejected
        'whetstone|chaos': {
          baseId: 'whetstone',
          quoteId: 'chaos',
          baseVolume: 400,
          quoteVolume: 20,
          lowestRatio: 1 / 30,
          highestRatio: 1 / 12,
          vwapRatio: 1 / 20,
        },
        // Tiny integer rounding spread 1:1 vs 1:2 in Chaos -> rejected
        'tiny-item|chaos': {
          baseId: 'tiny-item',
          quoteId: 'chaos',
          baseVolume: 20,
          quoteVolume: 20,
          lowestRatio: 1,
          highestRatio: 2,
          vwapRatio: 1,
        },
      },
    };

    expect(rankSpreadOpportunities(rates, ggg)).toEqual([]);
  });

  it('excludes leveling Uncut Gems (< 19), guards collapsed sparklines, and sorts empty search by pivots + volume', () => {
    const rates = makeRates();
    rates.exchangeCatalog!['uncut-spirit-gem-14'] = {
      id: 'uncut-spirit-gem-14',
      name: 'Uncut Spirit Gem (Level 14)',
      category: 'UncutGems',
      primaryValue: 0.1,
      valueInExalted: 20,
      volumePrimaryValue: 100,
      sparkline: { totalChange: 25, data: [0, 5, 10, 15, 20, 25] },
    };
    rates.exchangeCatalog!['uncut-spirit-gem-20'] = {
      id: 'uncut-spirit-gem-20',
      name: 'Uncut Spirit Gem (Level 20)',
      category: 'UncutGems',
      primaryValue: 4,
      valueInExalted: 800,
      volumePrimaryValue: 120,
      sparkline: { totalChange: 10, data: [0, 2, 4, 6, 8, 10] },
    };

    const ranked = rankStoreOfValue(rates, { budget: 'all', limit: 20 });
    expect(ranked.some((r) => r.id === 'uncut-spirit-gem-14')).toBe(false);
    expect(ranked.some((r) => r.id === 'uncut-spirit-gem-20')).toBe(true);

    // Collapsed Divine baseline (-92%) must NOT produce runaway +595% delta7dVsDiv
    const guarded = computeDelta7dVsDivine(
      'some-item',
      { totalChange: 12, data: [0, 2, 4, 6, 8, 10, 12] },
      { totalChange: -92, data: [-10, -30, -50, -70, -82, -88, -92] },
    );
    expect(guarded.delta7dVsDiv).toBeNull();

    // Empty search puts Exalted / Chaos / Divine first, then highest volume (never highest price!)
    const hits = searchExchangeCatalog('', rates, undefined, 5);
    expect(hits.slice(0, 3).map((h) => h.id)).toEqual(['exalted', 'chaos', 'divine']);
  });

  it('indexes live GGG pairs bidirectionally (incl. CurrencyRemoveMod & outlier wick on divine|exalted) and computes real deltas', () => {
    const rates = makeRates();
    rates.divineInExalted = 301;
    rates.chaosInExalted = 11.5;
    rates.divineInChaos = 301 / 11.5;
    rates.ratesInExalted['divine'] = 301;
    rates.ratesInExalted['chaos'] = 11.5;
    rates.ratesInExalted['annul'] = 115.8;
    rates.exchangeCatalog!['annul'] = {
      id: 'annul',
      name: 'Orb of Annulment',
      category: 'Currency',
      primaryValue: 115.8 / 301,
      valueInExalted: 115.8,
      volumePrimaryValue: 900,
    };

    const parsed = parseGggExchangeDigest(
      {
        next_change_id: 1700003600,
        markets: [
          {
            league: 'Conquerors of Wraeclast',
            market_id: 'Metadata/Items/Currency/CurrencyRerollRare|Metadata/Items/Currency/CurrencyModValues',
            market_pair: ['Metadata/Items/Currency/CurrencyRerollRare', 'Metadata/Items/Currency/CurrencyModValues'],
            volume_traded: {
              'Metadata/Items/Currency/CurrencyRerollRare': 7_590_618,
              'Metadata/Items/Currency/CurrencyModValues': 270_378,
            },
            lowest_ratio: {
              'Metadata/Items/Currency/CurrencyRerollRare': 25,
              'Metadata/Items/Currency/CurrencyModValues': 1,
            },
            highest_ratio: {
              'Metadata/Items/Currency/CurrencyRerollRare': 29,
              'Metadata/Items/Currency/CurrencyModValues': 1,
            },
          },
          {
            league: 'Conquerors of Wraeclast',
            market_id: 'Metadata/Items/Currency/CurrencyRerollRare|Metadata/Items/Currency/CurrencyAddModToRare',
            market_pair: ['Metadata/Items/Currency/CurrencyRerollRare', 'Metadata/Items/Currency/CurrencyAddModToRare'],
            volume_traded: {
              'Metadata/Items/Currency/CurrencyRerollRare': 138_664,
              'Metadata/Items/Currency/CurrencyAddModToRare': 1_655_163,
            },
            lowest_ratio: {
              'Metadata/Items/Currency/CurrencyRerollRare': 1,
              'Metadata/Items/Currency/CurrencyAddModToRare': 13,
            },
            highest_ratio: {
              'Metadata/Items/Currency/CurrencyRerollRare': 1,
              'Metadata/Items/Currency/CurrencyAddModToRare': 10,
            },
          },
          {
            league: 'Conquerors of Wraeclast',
            market_id: 'Metadata/Items/Currency/CurrencyModValues|Metadata/Items/Currency/CurrencyAddModToRare',
            market_pair: ['Metadata/Items/Currency/CurrencyModValues', 'Metadata/Items/Currency/CurrencyAddModToRare'],
            volume_traded: {
              'Metadata/Items/Currency/CurrencyModValues': 18_047,
              'Metadata/Items/Currency/CurrencyAddModToRare': 5_590_837,
            },
            // Real live fat-finger wick (100 ex/div) must NOT kill the 5.6M exalt/h market!
            lowest_ratio: {
              'Metadata/Items/Currency/CurrencyModValues': 1,
              'Metadata/Items/Currency/CurrencyAddModToRare': 321,
            },
            highest_ratio: {
              'Metadata/Items/Currency/CurrencyModValues': 1,
              'Metadata/Items/Currency/CurrencyAddModToRare': 100,
            },
          },
          {
            league: 'Conquerors of Wraeclast',
            market_id: 'Metadata/Items/Currency/CurrencyRemoveMod|Metadata/Items/Currency/CurrencyAddModToRare',
            market_pair: ['Metadata/Items/Currency/CurrencyRemoveMod', 'Metadata/Items/Currency/CurrencyAddModToRare'],
            volume_traded: {
              'Metadata/Items/Currency/CurrencyRemoveMod': 4_026,
              'Metadata/Items/Currency/CurrencyAddModToRare': 412_885,
            },
            lowest_ratio: {
              'Metadata/Items/Currency/CurrencyRemoveMod': 1,
              'Metadata/Items/Currency/CurrencyAddModToRare': 114,
            },
            highest_ratio: {
              'Metadata/Items/Currency/CurrencyRemoveMod': 1,
              'Metadata/Items/Currency/CurrencyAddModToRare': 93,
            },
          },
          {
            league: 'Conquerors of Wraeclast',
            market_id: 'Metadata/Items/Currency/CurrencyRerollRare|Metadata/Items/Currency/CurrencyRemoveMod',
            market_pair: ['Metadata/Items/Currency/CurrencyRerollRare', 'Metadata/Items/Currency/CurrencyRemoveMod'],
            volume_traded: {
              'Metadata/Items/Currency/CurrencyRerollRare': 334_952,
              'Metadata/Items/Currency/CurrencyRemoveMod': 34_214,
            },
            lowest_ratio: {
              'Metadata/Items/Currency/CurrencyRerollRare': 8,
              'Metadata/Items/Currency/CurrencyRemoveMod': 1,
            },
            highest_ratio: {
              'Metadata/Items/Currency/CurrencyRerollRare': 11,
              'Metadata/Items/Currency/CurrencyRemoveMod': 1,
            },
          },
        ],
      },
      'Conquerors of Wraeclast',
    );

    expect(parsed).not.toBeNull();
    expect(resolveCanonicalExchangeId('orb-of-annulment')).toBe('annul');
    expect(parsed!.pairs['annul|exalted']).toBeDefined();
    expect(parsed!.pairs['divine|exalted']).toBeDefined();
    expect(parsed!.pairs['exalted|divine']).toBeDefined();
    expect(parsed!.pairs['divine|chaos']).toBeDefined();
    expect(parsed!.pairs['chaos|exalted']).toBeDefined();

    const ggg: CurrencyExchangeSnapshot = {
      league: 'Conquerors of Wraeclast',
      fetchedAt: 1_000_000,
      source: 'ggg-cdn',
      pairs: parsed!.pairs,
    };

    // Divine -> Exalt: BOTH Direct (309.8 ex) AND Via Chaos (28.07 * 11.94 = 335.1 ex) use real GGG rates!
    const divRoutes = findBestExchangeRoutes('divine-orb', 'exalted-orb', 1, rates, ggg);
    const divDirect = divRoutes.find((r) => r.id === 'direct');
    const divViaChaos = divRoutes.find((r) => r.id === 'via-chaos');
    expect(divDirect?.source).toBe('ggg-cdn');
    expect(divViaChaos?.source).toBe('ggg-cdn');
    expect(divViaChaos?.deltaPctVsDirect).not.toBe(0);
    expect(divRoutes.every((r) => !r.isUniformNinjaFallback)).toBe(true);

    // Exalt -> Annul: Direct AND Via Chaos stay real GGG even though divine|annul is missing!
    const annulRoutes = findBestExchangeRoutes('exalted', 'orb-of-annulment', 100, rates, ggg);
    const annulDirect = annulRoutes.find((r) => r.id === 'direct');
    const annulViaChaos = annulRoutes.find((r) => r.id === 'via-chaos');
    const annulViaDiv = annulRoutes.find((r) => r.id === 'via-divine');
    expect(annulDirect?.source).toBe('ggg-cdn');
    expect(annulViaChaos?.source).toBe('ggg-cdn');
    expect(annulViaChaos?.deltaPctVsDirect).not.toBe(0);
    expect(annulViaDiv?.source).toBe('poe.ninja');

    // Limit order on Divine -> Exalt uses real GGG spread (NOT conservative fallback!)
    const divOrder = computeCleanExchangeOrder('divine', 'exalted', 1, rates, ggg);
    expect(divOrder?.direct.wantQty).toBe(310);
    expect(divOrder?.direct.haveQty).toBe(1);
    expect(divOrder?.limit.isConservativeFallback).toBe(false);
    expect(divOrder?.limit.spreadPct).toBeGreaterThan(0);
    expect(divOrder?.limit.spreadPct).toBeLessThan(15);
  });

  it('respects entered quantity in computeCleanExchangeOrder (never multiplies by 20x) and warns below 1 unit', () => {
    const rates = makeRates();
    rates.divineInExalted = 301;
    rates.ratesInExalted['divine'] = 301;
    rates.ratesInExalted['annul'] = 115.8;
    rates.exchangeCatalog!['annul'] = {
      id: 'annul',
      name: 'Orb of Annulment',
      category: 'Currency',
      primaryValue: 115.8 / 301,
      valueInExalted: 115.8,
      volumePrimaryValue: 900,
    };

    // 100 ex for Orb of Annulment (115.8 ex) -> 0.862 < 1 -> minimum 1 : 116 (NEVER 2200!)
    const annulOrder = computeCleanExchangeOrder('exalted', 'annul', 100, rates);
    expect(annulOrder).not.toBeNull();
    expect(annulOrder!.direct.wantQty).toBe(1);
    expect(annulOrder!.direct.haveQty).toBe(116);
    expect(annulOrder!.direct.belowOneUnitWarning).toBe(true);
    expect(annulOrder!.direct.requestedHaveAmount).toBe(100);
    expect(annulOrder!.limit.haveQty).toBeLessThan(120);

    // 1 Divine for Exalted (301 ex/div) -> exact 301 : 1
    const divOrder = computeCleanExchangeOrder('divine', 'exalted', 1, rates);
    expect(divOrder).not.toBeNull();
    expect(divOrder!.direct.wantQty).toBe(301);
    expect(divOrder!.direct.haveQty).toBe(1);
    expect(divOrder!.direct.belowOneUnitWarning).toBeUndefined();
  });

  it('enforces whole-unit pivot feasibility, returns 2 structured steps, caps limit haveQty <= budget, and penalizes lowball spread wicks', () => {
    const rates = makeRates();
    rates.divineInExalted = 301;
    rates.chaosInExalted = 11.5;
    rates.divineInChaos = 301 / 11.5;
    rates.ratesInExalted['divine'] = 301;
    rates.ratesInExalted['chaos'] = 11.5;

    // 1. 100 Exalted Orbs -> Chaos Orb with 1 div = 301 ex: Via Divine MUST be infeasible!
    const exToChaosRoutes = findBestExchangeRoutes('exalted', 'chaos', 100, rates);
    const viaDiv = exToChaosRoutes.find((r) => r.id === 'via-divine');
    expect(viaDiv).toBeDefined();
    expect(viaDiv?.feasible).toBe(false);
    expect(viaDiv?.isBest).toBe(false);
    expect(viaDiv?.minRequiredHave).toBeGreaterThanOrEqual(301);
    expect(exToChaosRoutes[0]?.feasible).toBe(true);
    expect(exToChaosRoutes[0]?.isBest).toBe(true);

    // 2. 1 Divine -> Exalted Orb via Chaos: feasible with 2 coherent whole-unit steps!
    const ggg: CurrencyExchangeSnapshot = {
      league: 'Conquerors of Wraeclast',
      fetchedAt: 1_000_000,
      source: 'ggg-cdn',
      pairs: {
        'divine|exalted': {
          baseId: 'divine',
          quoteId: 'exalted',
          baseVolume: 18_000,
          quoteVolume: 5_400_000,
          lowestRatio: 295,
          highestRatio: 305,
          vwapRatio: 300,
        },
        'divine|chaos': {
          baseId: 'divine',
          quoteId: 'chaos',
          baseVolume: 100_000,
          quoteVolume: 2_740_000,
          lowestRatio: 26,
          highestRatio: 29,
          vwapRatio: 27.4,
        },
        'chaos|exalted': {
          baseId: 'chaos',
          quoteId: 'exalted',
          baseVolume: 140_000,
          quoteVolume: 1_736_000,
          lowestRatio: 11,
          highestRatio: 13.5,
          vwapRatio: 12.4,
        },
      },
    };
    const divRoutes = findBestExchangeRoutes('divine', 'exalted', 1, rates, ggg);
    const viaChaos = divRoutes.find((r) => r.id === 'via-chaos');
    expect(viaChaos?.feasible).toBe(true);
    expect(viaChaos?.steps.length).toBe(2);
    expect(viaChaos?.steps[0]?.haveQty).toBe(1);
    expect(viaChaos?.steps[0]?.wantQty).toBe(27);
    expect(viaChaos?.steps[1]?.haveQty).toBe(27);
    expect(viaChaos?.steps[1]?.wantQty).toBe(Math.floor(27 * 12.4));

    // 3. computeCleanExchangeOrder with haveAmount = 100 in limit mode: haveQty MUST remain <= 100!
    const cappedOrder = computeCleanExchangeOrder('exalted', 'chaos', 100, rates);
    expect(cappedOrder).not.toBeNull();
    expect(cappedOrder!.direct.haveQty).toBeLessThanOrEqual(100);
    expect(cappedOrder!.limit.haveQty).toBeLessThanOrEqual(100);

    // 4. rankSpreadOpportunities exposes VWAP and penalizes lowest_ratio < 0.70 * vwap
    const spreadRates = makeRates();
    const spreadGgg: CurrencyExchangeSnapshot = {
      league: 'Conquerors of Wraeclast',
      fetchedAt: 1_000_000,
      source: 'ggg-cdn',
      pairs: {
        // Lowball wick: lowestRatio 30 vs vwap 50 (0.60 * vwap -> flagged & penalized!)
        'flesh-catalyst|exalted': {
          baseId: 'flesh-catalyst',
          quoteId: 'exalted',
          baseVolume: 100,
          quoteVolume: 5000,
          lowestRatio: 30,
          highestRatio: 54,
          vwapRatio: 50,
        },
        // Clean realistic spread: lowestRatio 1.75 vs vwap 2.0 (0.875 * vwap -> ranked #1!)
        'omen-of-whittling|divine': {
          baseId: 'omen-of-whittling',
          quoteId: 'divine',
          baseVolume: 50,
          quoteVolume: 100,
          lowestRatio: 1.75,
          highestRatio: 2.25,
          vwapRatio: 2.0,
        },
      },
    };
    const spreads = rankSpreadOpportunities(spreadRates, spreadGgg);
    expect(spreads.length).toBe(2);
    expect(spreads[0]?.id).toBe('omen-of-whittling');
    expect(spreads[0]?.isLowballWick).toBe(false);
    expect(spreads[0]?.vwapRatio).toBeCloseTo(2.0, 2);
    expect(spreads[1]?.id).toBe('flesh-catalyst');
    expect(spreads[1]?.isLowballWick).toBe(true);
    expect(spreads[1]?.sortScore).toBeLessThan(spreads[1]!.spreadPct);
  });
});
