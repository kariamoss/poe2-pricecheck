import { describe, expect, it } from 'vitest';
import {
  activateOppositeQtySide,
  buildCatalogIconSegmentMap,
  buildReadyOrder,
  computeCleanExchangeOrder,
  computeDelta7dVsDivine,
  computeWholeStepOrder,
  evaluateLivePairCurrencyChoice,
  findBestExchangeRoutes,
  normalizeExchangeItemId,
  normalizeOppositeQtyValue,
  parseGggExchangeDigest,
  rankSpreadOpportunities,
  rankStoreOfValue,
  resolveCanonicalExchangeId,
  resolvePivotReferenceSide,
  resolveSmartDefaultPairState,
  searchExchangeCatalog,
  swapExchangePair,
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

describe('currency-router: bidirectional routes (qtySide) & buildReadyOrder overpayment fix', () => {
  function makePerfectExaltRates(): CurrencyRatesSnapshot {
    return {
      league: 'Conquerors of Wraeclast',
      ratesInExalted: {
        exalted: 1,
        chaos: 11.5,
        divine: 301,
        'perfect-exalted-orb': 747,
      },
      divineInExalted: 301,
      chaosInExalted: 11.5,
      divineInChaos: 301 / 11.5,
      fetchedAt: 1_000_000,
      source: 'poe.ninja',
      exchangeCatalog: {
        exalted: {
          id: 'exalted',
          name: 'Exalted Orb',
          category: 'Currency',
          primaryValue: 1 / 301,
          valueInExalted: 1,
          volumePrimaryValue: 5000,
        },
        chaos: {
          id: 'chaos',
          name: 'Chaos Orb',
          category: 'Currency',
          primaryValue: 11.5 / 301,
          valueInExalted: 11.5,
          volumePrimaryValue: 3000,
        },
        divine: {
          id: 'divine',
          name: 'Divine Orb',
          category: 'Currency',
          primaryValue: 1,
          valueInExalted: 301,
          volumePrimaryValue: 8000,
        },
        'perfect-exalted-orb': {
          id: 'perfect-exalted-orb',
          name: 'Perfect Exalted Orb',
          category: 'Currency',
          primaryValue: 747 / 301,
          valueInExalted: 747,
          volumePrimaryValue: 250,
        },
      },
    };
  }

  it('computes all 3 routes in Exalted cost for Perfect Exalted Orb <-> Exalted Orb with qtySide: want, qty: 1', () => {
    const rates = makePerfectExaltRates();
    const routes = findBestExchangeRoutes(
      'exalted',
      'perfect-exalted-orb',
      1,
      rates,
      undefined,
      undefined,
      'fr',
      'want',
    );

    expect(routes.map((r) => r.id).sort()).toEqual(['direct', 'via-chaos', 'via-divine']);
    for (const r of routes) {
      expect(r.feasible).toBe(true);
      expect(r.qtySide).toBe('want');
      expect(r.estimatedHaveCost).toBeGreaterThanOrEqual(747);
      expect(r.warningMessage ?? '').not.toContain('~');
    }

    const direct = routes.find((r) => r.id === 'direct')!;
    const viaChaos = routes.find((r) => r.id === 'via-chaos')!;
    const viaDivine = routes.find((r) => r.id === 'via-divine')!;
    expect(direct.isBest).toBe(true);
    expect(direct.estimatedHaveCost).toBe(747);
    expect(viaChaos.steps).toHaveLength(2);
    expect(viaChaos.steps[1]?.wantQty).toBeGreaterThanOrEqual(1);
    expect(viaDivine.steps).toHaveLength(2);
    expect(viaDivine.steps[0]?.wantQty).toBe(3); // ceil(747 / 301) = 3 div
    expect(viaDivine.surplusWant).toBeGreaterThan(0);

    const order = buildReadyOrder({
      haveId: 'exalted',
      wantId: 'perfect-exalted-orb',
      qty: 1,
      qtySide: 'want',
      rates,
    });
    expect(order).not.toBeNull();
    expect(order!.direct.wantQty).toBe(1);
    expect(order!.direct.haveQty).toBe(747);
    expect(order!.limit.wantQty).toBe(1);
    expect(order!.limit.haveQty).toBe(702);
    expect(order!.limit.haveQty).toBeLessThan(order!.direct.haveQty);
    expect(order!.direct.belowOneUnitWarning).toBeUndefined();
  });

  it('picks the cheapest total-cost route in qtySide: want when live GGG rates favor Via Chaos', () => {
    const rates = makePerfectExaltRates();
    const ggg: CurrencyExchangeSnapshot = {
      league: 'Conquerors of Wraeclast',
      fetchedAt: 1_000_000,
      source: 'ggg-cdn',
      pairs: {
        // Direct: 1 Perfect Exalt = 780 ex
        'perfect-exalted-orb|exalted': {
          baseId: 'perfect-exalted-orb',
          quoteId: 'exalted',
          baseVolume: 100,
          quoteVolume: 78_000,
          lowestRatio: 750,
          highestRatio: 810,
          vwapRatio: 780,
        },
        // Chaos -> Exalt: 1 chaos = 12 ex
        'chaos|exalted': {
          baseId: 'chaos',
          quoteId: 'exalted',
          baseVolume: 50_000,
          quoteVolume: 600_000,
          lowestRatio: 11.5,
          highestRatio: 12.5,
          vwapRatio: 12,
        },
        // Perfect Exalt -> Chaos: 60 chaos (= 720 ex -> cheaper than 780 ex direct!)
        'perfect-exalted-orb|chaos': {
          baseId: 'perfect-exalted-orb',
          quoteId: 'chaos',
          baseVolume: 100,
          quoteVolume: 6_000,
          lowestRatio: 58,
          highestRatio: 62,
          vwapRatio: 60,
        },
      },
    };

    const routes = findBestExchangeRoutes(
      'exalted',
      'perfect-exalted-orb',
      1,
      rates,
      ggg,
      undefined,
      'fr',
      'want',
    );
    expect(routes[0]?.id).toBe('via-chaos');
    expect(routes[0]?.isBest).toBe(true);
    expect(routes[0]?.deltaPctVsDirect).toBeLessThan(0); // negative = cheaper!
    expect(routes[0]?.estimatedHaveCost).toBe(720);
  });

  it('prevents 1:1000 overpayment in qtySide: have with qty: 1000 Exalt -> Perfect Exalted Orb', () => {
    const rates = makePerfectExaltRates();
    const order = buildReadyOrder({
      haveId: 'exalted',
      wantId: 'perfect-exalted-orb',
      qty: 1000,
      qtySide: 'have',
      rates,
    });

    expect(order).not.toBeNull();
    expect(order!.direct.wantQty).toBe(1);
    expect(order!.direct.haveQty).toBe(747);
    expect(order!.direct.haveQty).not.toBe(1000);
    expect(order!.direct.leftoverHave).toBe(253);

    expect(order!.limit.wantQty).toBe(1);
    expect(order!.limit.haveQty).toBe(702);
    expect(order!.limit.haveQty).toBeLessThan(order!.direct.haveQty);
    expect(order!.limit.leftoverHave).toBe(298);
    expect(order!.limit.gainPctVsDirect).toBeGreaterThan(0);
  });

  it('explicitly warns minimum required Exalts when qtySide: have and qty: 1 vs Perfect Exalted Orb', () => {
    const rates = makePerfectExaltRates();
    const order = buildReadyOrder({
      haveId: 'exalted',
      wantId: 'perfect-exalted-orb',
      qty: 1,
      qtySide: 'have',
      rates,
    });

    expect(order).not.toBeNull();
    expect(order!.direct.belowOneUnitWarning).toBe(true);
    expect(order!.direct.requestedHaveAmount).toBe(1);
    expect(order!.direct.wantQty).toBe(1);
    expect(order!.direct.haveQty).toBe(747);
    expect(order!.limit.belowOneUnitWarning).toBe(true);
    expect(order!.limit.haveQty).toBe(702);
    expect(order!.limit.haveQty).toBeLessThan(order!.direct.haveQty);
  });

  it('uses smart default qtySide/qty and resolves the right pivot reference side', () => {
    const rates = makePerfectExaltRates();
    expect(resolveSmartDefaultPairState('exalted', 'perfect-exalted-orb', rates)).toEqual({
      qtySide: 'want',
      qty: 1,
    });
    expect(resolveSmartDefaultPairState('divine', 'exalted', rates)).toEqual({
      qtySide: 'have',
      qty: 1,
    });
    // Buying an item with a pivot -> Devise chip replaces I HAVE side
    expect(resolvePivotReferenceSide('exalted', 'perfect-exalted-orb')).toBe('have');
    // Selling an item for a pivot -> Devise chip replaces I WANT side
    expect(resolvePivotReferenceSide('perfect-exalted-orb', 'exalted')).toBe('want');
  });

  it('keeps Direct optimal over a huge-surplus Via Divine route (want: 2 Chaos, have: Preserved Cranium)', () => {
    const rates: CurrencyRatesSnapshot = {
      league: 'Conquerors of Wraeclast',
      ratesInExalted: {
        exalted: 1,
        chaos: 15,
        divine: 300,
        'preserved-cranium': 82,
      },
      divineInExalted: 300,
      chaosInExalted: 15,
      divineInChaos: 20,
      fetchedAt: 1_000_000,
      source: 'poe.ninja',
      exchangeCatalog: {
        exalted: { id: 'exalted', name: 'Exalted Orb', category: 'Currency', primaryValue: 1 / 300, valueInExalted: 1, volumePrimaryValue: 5000 },
        chaos: { id: 'chaos', name: 'Chaos Orb', category: 'Currency', primaryValue: 15 / 300, valueInExalted: 15, volumePrimaryValue: 3000 },
        divine: { id: 'divine', name: 'Divine Orb', category: 'Currency', primaryValue: 1, valueInExalted: 300, volumePrimaryValue: 8000 },
        'preserved-cranium': { id: 'preserved-cranium', name: 'Preserved Cranium', category: 'Abyss', primaryValue: 82 / 300, valueInExalted: 82, volumePrimaryValue: 200 },
      },
    };
    const ggg: CurrencyExchangeSnapshot = {
      league: 'Conquerors of Wraeclast',
      fetchedAt: 1_000_000,
      source: 'ggg-cdn',
      pairs: {
        // Direct: 1 Cranium -> 5.5 Chaos
        'preserved-cranium|chaos': {
          baseId: 'preserved-cranium',
          quoteId: 'chaos',
          baseVolume: 300,
          quoteVolume: 1650,
          lowestRatio: 5,
          highestRatio: 6,
          vwapRatio: 5.5,
        },
        // Cranium -> Divine: ~0.31 div/u -> needs 4 Cranium for 1 div (1.24 div -> surplus)
        'preserved-cranium|divine': {
          baseId: 'preserved-cranium',
          quoteId: 'divine',
          baseVolume: 200,
          quoteVolume: 62,
          lowestRatio: 0.28,
          highestRatio: 0.34,
          vwapRatio: 0.31,
        },
        // Divine -> Chaos: 1 div -> 19.43 Chaos (rate advantage, huge surplus for want=2!)
        'divine|chaos': {
          baseId: 'divine',
          quoteId: 'chaos',
          baseVolume: 500,
          quoteVolume: 9715,
          lowestRatio: 18.5,
          highestRatio: 20.5,
          vwapRatio: 19.43,
        },
      },
    };

    const routes = findBestExchangeRoutes(
      'preserved-cranium',
      'chaos',
      2,
      rates,
      ggg,
      undefined,
      'fr',
      'want',
    );
    const direct = routes.find((r) => r.id === 'direct')!;
    const viaDiv = routes.find((r) => r.id === 'via-divine')!;

    expect(routes[0]?.id).toBe('direct');
    expect(direct.isBest).toBe(true);
    expect(direct.estimatedHaveCost).toBe(1);

    expect(viaDiv.isBest).toBe(false);
    expect(viaDiv.hasExcessSurplus).toBe(true);
    expect(viaDiv.minViableHaveQty).toBe(4);
    expect(viaDiv.surplusWant).toBeCloseTo(17.43, 1);
  });

  it('switches qtySide symmetrically without jumping volume (10 Cranium <-> 58 Chaos and 10 Chaos <-> 2 Cranium)', () => {
    const rates: CurrencyRatesSnapshot = {
      league: 'Conquerors of Wraeclast',
      ratesInExalted: {
        exalted: 1,
        chaos: 15,
        divine: 300,
        'preserved-cranium': 82,
      },
      divineInExalted: 300,
      chaosInExalted: 15,
      divineInChaos: 20,
      fetchedAt: 1_000_000,
      source: 'poe.ninja',
      exchangeCatalog: {
        exalted: { id: 'exalted', name: 'Exalted Orb', category: 'Currency', primaryValue: 1 / 300, valueInExalted: 1, volumePrimaryValue: 5000 },
        chaos: { id: 'chaos', name: 'Chaos Orb', category: 'Currency', primaryValue: 15 / 300, valueInExalted: 15, volumePrimaryValue: 3000 },
        divine: { id: 'divine', name: 'Divine Orb', category: 'Currency', primaryValue: 1, valueInExalted: 300, volumePrimaryValue: 8000 },
        'preserved-cranium': { id: 'preserved-cranium', name: 'Preserved Cranium', category: 'Abyss', primaryValue: 82 / 300, valueInExalted: 82, volumePrimaryValue: 200 },
      },
    };
    const ggg: CurrencyExchangeSnapshot = {
      league: 'Conquerors of Wraeclast',
      fetchedAt: 1_000_000,
      source: 'ggg-cdn',
      pairs: {
        'preserved-cranium|chaos': {
          baseId: 'preserved-cranium',
          quoteId: 'chaos',
          baseVolume: 300,
          quoteVolume: 1650,
          lowestRatio: 5,
          highestRatio: 6,
          vwapRatio: 5.5,
        },
        'preserved-cranium|divine': {
          baseId: 'preserved-cranium',
          quoteId: 'divine',
          baseVolume: 200,
          quoteVolume: 62,
          lowestRatio: 0.28,
          highestRatio: 0.34,
          vwapRatio: 0.31,
        },
        'divine|chaos': {
          baseId: 'divine',
          quoteId: 'chaos',
          baseVolume: 500,
          quoteVolume: 9715,
          lowestRatio: 18.5,
          highestRatio: 20.5,
          vwapRatio: 19.43,
        },
      },
    };

    // Case 1: preset 10 when J'ai is active (Preserved Cranium) -> Via Divine optimal (~58.3 Chaos)
    const state10Have = { wantId: 'chaos', haveId: 'preserved-cranium', qty: 10, qtySide: 'have' as const };
    const routes10 = findBestExchangeRoutes(
      state10Have.haveId,
      state10Have.wantId,
      state10Have.qty,
      rates,
      ggg,
      undefined,
      'fr',
      state10Have.qtySide,
    );
    expect(routes10[0]?.id).toBe('via-divine');
    expect(routes10[0]?.estimatedWantAmount).toBeCloseTo(58.3, 1);

    // Clicking Je veux displaying 58.3 MUST adopt 58 (NEVER 10) and keep Via Divine optimal!
    const afterClickWant = activateOppositeQtySide(state10Have, 'want', '58.3');
    expect(afterClickWant).toEqual({
      wantId: 'chaos',
      haveId: 'preserved-cranium',
      qty: 58,
      qtySide: 'want',
    });
    const routes58Want = findBestExchangeRoutes(
      afterClickWant.haveId,
      afterClickWant.wantId,
      afterClickWant.qty,
      rates,
      ggg,
      undefined,
      'fr',
      afterClickWant.qtySide,
    );
    expect(routes58Want[0]?.id).toBe('via-divine');

    // Case 2: Je veux = 10 Chaos -> Direct optimal (2 Cranium)
    const state10Want = { wantId: 'chaos', haveId: 'preserved-cranium', qty: 10, qtySide: 'want' as const };
    const routes10Want = findBestExchangeRoutes(
      state10Want.haveId,
      state10Want.wantId,
      state10Want.qty,
      rates,
      ggg,
      undefined,
      'fr',
      state10Want.qtySide,
    );
    expect(routes10Want[0]?.id).toBe('direct');
    expect(routes10Want[0]?.estimatedHaveCost).toBe(2);

    // Clicking J'ai displaying 2 MUST adopt 2 (NEVER 10) and keep Direct optimal!
    const afterClickHave = activateOppositeQtySide(state10Want, 'have', '2');
    expect(afterClickHave).toEqual({
      wantId: 'chaos',
      haveId: 'preserved-cranium',
      qty: 2,
      qtySide: 'have',
    });
    const routes2Have = findBestExchangeRoutes(
      afterClickHave.haveId,
      afterClickHave.wantId,
      afterClickHave.qty,
      rates,
      ggg,
      undefined,
      'fr',
      afterClickHave.qtySide,
    );
    expect(routes2Have[0]?.id).toBe('direct');

    // Case 3: Swap keeps qty=10 attached to Preserved Cranium on the Je veux side
    expect(swapExchangePair(state10Have)).toEqual({
      wantId: 'preserved-cranium',
      haveId: 'chaos',
      qty: 10,
      qtySide: 'want',
    });

    // Small decimals (< 1) are preserved cleanly instead of jumping to 1
    expect(normalizeOppositeQtyValue('0.35')).toBe(0.35);
    expect(normalizeOppositeQtyValue(58.3)).toBe(58);
  });

  it('aligns 8 Preserved Cranium across Direct, Via Divine, Ready Order, and currency choice (1 left, no fake -13%)', () => {
    // 1 div = 368 ex, 1 chaos = 18.14 ex (5.58 chaos/u = ~101.2 ex/u), Exalt 77.2 ex/u, Divine 3.04:1 (~121.1 ex/u)
    const rates: CurrencyRatesSnapshot = {
      league: 'Conquerors of Wraeclast',
      ratesInExalted: {
        exalted: 1,
        chaos: 18.14,
        divine: 368,
        'preserved-cranium': 101.2,
      },
      divineInExalted: 368,
      chaosInExalted: 18.14,
      divineInChaos: 368 / 18.14,
      fetchedAt: 1_000_000,
      source: 'poe.ninja',
      exchangeCatalog: {
        exalted: { id: 'exalted', name: 'Exalted Orb', category: 'Currency', primaryValue: 1 / 368, valueInExalted: 1, volumePrimaryValue: 5000 },
        chaos: { id: 'chaos', name: 'Chaos Orb', category: 'Currency', primaryValue: 18.14 / 368, valueInExalted: 18.14, volumePrimaryValue: 3000 },
        divine: { id: 'divine', name: 'Divine Orb', category: 'Currency', primaryValue: 1, valueInExalted: 368, volumePrimaryValue: 8000 },
        'preserved-cranium': { id: 'preserved-cranium', name: 'Preserved Cranium', category: 'Abyss', primaryValue: 101.2 / 368, valueInExalted: 101.2, volumePrimaryValue: 200 },
      },
    };
    const ggg: CurrencyExchangeSnapshot = {
      league: 'Conquerors of Wraeclast',
      fetchedAt: 1_000_000,
      source: 'ggg-cdn',
      pairs: {
        'preserved-cranium|chaos': {
          baseId: 'preserved-cranium',
          quoteId: 'chaos',
          baseVolume: 300,
          quoteVolume: 1674,
          lowestRatio: 5.2,
          highestRatio: 5.9,
          vwapRatio: 5.58,
        },
        'preserved-cranium|exalted': {
          baseId: 'preserved-cranium',
          quoteId: 'exalted',
          baseVolume: 200,
          quoteVolume: 15_440,
          lowestRatio: 72,
          highestRatio: 82,
          vwapRatio: 77.2,
        },
        'preserved-cranium|divine': {
          baseId: 'preserved-cranium',
          quoteId: 'divine',
          baseVolume: 150,
          quoteVolume: 50,
          lowestRatio: 1 / 3.2,
          highestRatio: 1 / 2.9,
          vwapRatio: 1 / 3.04,
        },
        'divine|chaos': {
          baseId: 'divine',
          quoteId: 'chaos',
          baseVolume: 400,
          quoteVolume: 7780,
          lowestRatio: 19,
          highestRatio: 20,
          vwapRatio: 19.45,
        },
      },
    };

    // 1. Canonical whole-step math: 8 Cranium at 1/3.04 div/u ALWAYS yields wantInt=2, haveUsed=7, leftover=1
    const whole = computeWholeStepOrder(8, 1 / 3.04);
    expect(whole).toEqual({ wantInt: 2, haveUsed: 7, leftoverHave: 1 });

    // 2. Direct (Divine) and Via Divine (to Chaos) agree on haveUsed=7, leftover=1!
    const divRoutes = findBestExchangeRoutes('preserved-cranium', 'divine', 8, rates, ggg, undefined, 'fr', 'have');
    const divDirect = divRoutes.find((r) => r.id === 'direct')!;
    expect(divDirect.wantInt).toBe(2);
    expect(divDirect.haveUsed).toBe(7);
    expect(divDirect.leftoverHave).toBe(1);

    const chaosRoutes = findBestExchangeRoutes('preserved-cranium', 'chaos', 8, rates, ggg, undefined, 'fr', 'have');
    const viaDiv = chaosRoutes.find((r) => r.id === 'via-divine')!;
    expect(viaDiv.haveUsed).toBe(7);
    expect(viaDiv.leftoverHave).toBe(1);
    expect(viaDiv.steps[0]?.haveQty).toBe(7);
    expect(viaDiv.steps[0]?.wantQty).toBe(2);
    // Comparing at equal sold quantity (7 u): 2 * 19.45 = 38.9 vs 7 * 5.58 = 39.06 -> -0.4%, NEVER -13%!
    expect(viaDiv.deltaPctVsDirect).toBeCloseTo(-0.4, 1);

    // 3. buildReadyOrder matches identically (7 -> 2 div, 1 left)
    const readyDiv = buildReadyOrder({
      haveId: 'preserved-cranium',
      wantId: 'divine',
      qty: 8,
      qtySide: 'have',
      rates,
      exchangeSnapshot: ggg,
    });
    expect(readyDiv?.direct.wantQty).toBe(2);
    expect(readyDiv?.direct.haveQty).toBe(7);
    expect(readyDiv?.direct.leftoverHave).toBe(1);

    // 4. Unified currency choice evaluator shows both market-rate edge (+19%) and direct-order edge (+5%)
    const choice = evaluateLivePairCurrencyChoice({
      wantName: 'Chaos Orb',
      haveName: 'Preserved Cranium',
      qty: 8,
      qtySide: 'have',
      rates,
      exchangeSnapshot: ggg,
      locale: 'fr',
    });
    expect(choice).not.toBeNull();
    expect(choice!.bestCurrency).toBe('divine');
    expect(choice!.diffPct).toBeGreaterThan(15);
    expect(choice!.directOrderDiffPct).toBeGreaterThan(0);
    expect(choice!.directOrderDiffPct).toBeLessThan(10);
    expect(choice!.roundingGapAlert).toBe(true);

    const divOpt = choice!.options.find((o) => o.currency === 'divine')!;
    expect(divOpt.quoteQtyInt).toBe(2);
    expect(divOpt.itemUsedQty).toBe(7);
    expect(divOpt.leftoverItemQty).toBe(1);
    expect(divOpt.totalExForUsed).toBe(736);
    expect(divOpt.effectiveUnitEx).toBeCloseTo(736 / 7, 1);
  });
});
