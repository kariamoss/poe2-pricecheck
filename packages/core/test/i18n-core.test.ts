import { describe, expect, it } from 'vitest';
import {
  StatMatcher,
  analyzeCurrencyItem,
  analyzeLiveOrderbook,
  evaluateRitualFavour,
  findBestExchangeRoutes,
  getLiquidityLabel,
  parsePoE2Item,
  rankStoreOfValue,
  resolveCurrencyPrior,
  type CurrencyExchangeSnapshot,
  type CurrencyRatesSnapshot,
  type ParsedExchangeOrderbook,
} from '../src/index.js';

const FRENCH_LEAK_PATTERNS = [
  /\bÉcart\b/i,
  /\bÉchanger\b/i,
  /\bRéserve\b/i,
  /\bInstantané\b/i,
  /\bDevancer\b/i,
  /\bRentable\b/i,
  /\bMoyen\b/i,
  /\bFaible\b/i,
  /\bForte\b/i,
  /\bHaute\b/i,
  /\bMoyenne\b/i,
  /\bTrès\b/i,
  /\bConvertir\b/i,
  /\bGarder\b/i,
  /\bLiquide\b/i,
  /\bIlliquide\b/i,
  /\bÉtapes?\b/i,
  /\bÉquiv\b/i,
  /\bOr insuffisant\b/i,
  /\bEn attente\b/i,
  /\bPlafond\b/i,
  /\bConflit\b/i,
  /\bAucun[e]?\b/i,
  /\bIndisponible\b/i,
  /\bInconnu\b/i,
  /\bVérifier\b/i,
  /\bAchat direct\b/i,
  /\bOrdre limite\b/i,
  /\bnon rembours/i,
  /[≥≤×→]/,
];

function assertNoFrenchLeaks(label: string, text: string): void {
  for (const pat of FRENCH_LEAK_PATTERNS) {
    expect(text, `${label} matched ${pat} in "${text}"`).not.toMatch(pat);
  }
}

const SAMPLE_RATES: CurrencyRatesSnapshot = {
  league: 'Dawn of the Hunt',
  ratesInExalted: {
    exalted: 1,
    chaos: 6,
    divine: 150,
    mirror: 50_000,
    'omen-of-whittling': 100,
    'perfect-chaos-orb': 450,
  },
  divineInExalted: 150,
  chaosInExalted: 6,
  divineInChaos: 25,
  fetchedAt: 1_000_000,
  source: 'poe.ninja',
  exchangeCatalog: [
    {
      id: 'divine',
      name: 'Divine Orb',
      category: 'Currency',
      valueInExalted: 150,
      volumePrimaryValue: 1200,
      sparkline7d: {
        data: [120, 130, 135, 140, 145, 148, 150],
        totalChange: 25,
      },
    },
    {
      id: 'exalted',
      name: 'Exalted Orb',
      category: 'Currency',
      valueInExalted: 1,
      volumePrimaryValue: 8000,
      sparkline7d: {
        data: [1, 1, 1, 1, 1, 1, 1],
        totalChange: 0,
      },
    },
    {
      id: 'chaos',
      name: 'Chaos Orb',
      category: 'Currency',
      valueInExalted: 6,
      volumePrimaryValue: 4000,
      sparkline7d: {
        data: [6, 6, 6, 6, 6, 6, 6],
        totalChange: 0,
      },
    },
    {
      id: 'omen-of-whittling',
      name: 'Omen of Whittling',
      category: 'Ritual',
      valueInExalted: 100,
      volumePrimaryValue: 45,
      sparkline7d: {
        data: [90, 92, 95, 96, 98, 99, 100],
        totalChange: 11,
      },
    },
  ],
};

const SAMPLE_EXCHANGE_SNAPSHOT: CurrencyExchangeSnapshot = {
  league: 'Dawn of the Hunt',
  fetchedAt: 1_000_000,
  source: 'ggg-cdn',
  pairs: {
    'divine|exalted': {
      baseId: 'divine',
      quoteId: 'exalted',
      baseVolume: 25,
      quoteVolume: 3750,
      lowestRatio: 148,
      highestRatio: 152,
      lowestStock: 5,
    },
    'omen-of-whittling|divine': {
      baseId: 'omen-of-whittling',
      quoteId: 'divine',
      baseVolume: 18,
      quoteVolume: 12,
      lowestRatio: 0.64,
      highestRatio: 0.7,
      lowestStock: 3,
    },
    'omen-of-whittling|exalted': {
      baseId: 'omen-of-whittling',
      quoteId: 'exalted',
      baseVolume: 12,
      quoteVolume: 1200,
      lowestRatio: 94,
      highestRatio: 104,
      lowestStock: 2,
    },
  },
};

const SAMPLE_DIVINE_RAW = [
  'Item Class: Stackable Currency',
  'Rarity: Currency',
  'Divine Orb',
  '--------',
  'Stack Size: 10/10',
  '--------',
  'Randomises the values of the random modifiers on an item',
].join('\n');

const SAMPLE_ORDERBOOK: ParsedExchangeOrderbook = {
  available: [
    {
      wantUnit: 1,
      haveUnit: 152,
      havePerWant: 152,
      wantPerHave: 1 / 152,
      stock: 4,
      isTailBucket: false,
      rawRatio: '152:1',
    },
    {
      wantUnit: 1,
      haveUnit: 154,
      havePerWant: 154,
      wantPerHave: 1 / 154,
      stock: 10,
      isTailBucket: false,
      rawRatio: '154:1',
    },
  ],
  competing: [
    {
      wantUnit: 1,
      haveUnit: 145,
      havePerWant: 145,
      wantPerHave: 1 / 145,
      stock: 3,
      isTailBucket: false,
      rawRatio: '145:1',
    },
    {
      wantUnit: 1,
      haveUnit: 144,
      havePerWant: 144,
      wantPerHave: 1 / 144,
      stock: 8,
      isTailBucket: false,
      rawRatio: '144:1',
    },
  ],
  wantCurrency: {
    id: 'divine',
    name: 'Divine Orb',
    category: 'Currency',
    confidence: 1,
    matchedLine: 'Divine Orb',
  },
  haveCurrency: {
    id: 'exalted',
    name: 'Exalted Orb',
    category: 'Currency',
    confidence: 1,
    matchedLine: 'Exalted Orb',
  },
  panelBounds: { left: 0, right: 300, top: 0, bottom: 250 },
};

describe('core i18n localization (en / fr)', () => {
  it('localizes liquidity labels cleanly in en and fr', () => {
    expect(getLiquidityLabel('high', 'en')).toBe('High');
    expect(getLiquidityLabel('medium', 'en')).toBe('Medium');
    expect(getLiquidityLabel('low', 'en')).toBe('Low');

    expect(getLiquidityLabel('high', 'fr')).toBe('Haute');
    expect(getLiquidityLabel('medium', 'fr')).toBe('Moyenne');
    expect(getLiquidityLabel('low', 'fr')).toBe('Faible');
  });

  it('localizes currency-priors and currency-advisor with zero French leaks in en', () => {
    const item = parsePoE2Item(SAMPLE_DIVINE_RAW, new StatMatcher([]));
    const priorEn = resolveCurrencyPrior(
      { id: 'divine', name: 'Divine Orb', category: 'Currency' },
      'en',
    );
    const priorFr = resolveCurrencyPrior(
      { id: 'divine', name: 'Divine Orb', category: 'Currency' },
      'fr',
    );
    assertNoFrenchLeaks('priorEn.explanation', priorEn.explanation);
    expect(priorFr.explanation).not.toBe(priorEn.explanation);

    const adviceEn = analyzeCurrencyItem(item, SAMPLE_RATES, {
      exchangeSnapshot: SAMPLE_EXCHANGE_SNAPSHOT,
      locale: 'en',
    });
    const adviceFr = analyzeCurrencyItem(item, SAMPLE_RATES, {
      exchangeSnapshot: SAMPLE_EXCHANGE_SNAPSHOT,
      locale: 'fr',
    });
    expect(adviceEn).not.toBeNull();
    expect(adviceFr).not.toBeNull();

    const enTexts = [
      adviceEn!.reserveVerdict.displayLabel,
      adviceEn!.reserveVerdict.shortLabel,
      adviceEn!.reserveVerdict.explanation,
      adviceEn!.reserveVerdict.priorTooltip,
      adviceEn!.spreadAdvice.liquidityLabel,
      adviceEn!.spreadAdvice.label,
      adviceEn!.spreadAdvice.warning ?? '',
      adviceEn!.goldWarningMessage ?? '',
      adviceEn!.accumulateMessage ?? '',
      ...adviceEn!.comparisons.map((c) => c.illiquidReason ?? ''),
    ].join(' | ');
    assertNoFrenchLeaks('currency-advisor en', enTexts);

    expect(adviceFr!.spreadAdvice.liquidityLabel).toBe('Haute');
    expect(adviceEn!.spreadAdvice.liquidityLabel).toBe('High');
    expect(adviceFr!.reserveVerdict.explanation).not.toBe(adviceEn!.reserveVerdict.explanation);
    expect(adviceFr!.spreadAdvice.label).not.toBe(adviceEn!.spreadAdvice.label);
  });

  it('localizes currency-router routes and store-of-value entries', () => {
    const routesEn = findBestExchangeRoutes(
      'omen-of-whittling',
      'chaos',
      5,
      SAMPLE_RATES,
      SAMPLE_EXCHANGE_SNAPSHOT,
      undefined,
      'en',
    );
    const routesFr = findBestExchangeRoutes(
      'omen-of-whittling',
      'chaos',
      5,
      SAMPLE_RATES,
      SAMPLE_EXCHANGE_SNAPSHOT,
      undefined,
      'fr',
    );
    expect(routesEn.length).toBeGreaterThan(0);
    expect(routesFr.length).toBeGreaterThan(0);
    for (const r of routesEn) {
      assertNoFrenchLeaks('route.label', r.label);
      assertNoFrenchLeaks('route.minLiquidityLabel', r.minLiquidityLabel);
      for (const st of r.steps) {
        assertNoFrenchLeaks('route.step.label', st.label);
      }
    }

    const sovEn = rankStoreOfValue(SAMPLE_RATES, { locale: 'en', limit: 5 });
    const sovFr = rankStoreOfValue(SAMPLE_RATES, { locale: 'fr', limit: 5 });
    expect(sovEn.length).toBeGreaterThan(0);
    expect(sovFr.length).toBeGreaterThan(0);
    for (const e of sovEn) {
      assertNoFrenchLeaks('sov.liquidityLabel', e.liquidityLabel);
      assertNoFrenchLeaks('sov.verdictShort', e.verdictShort);
    }
  });

  it('localizes orderbook-ocr strategies and verdicts cleanly', () => {
    const analysisEn = analyzeLiveOrderbook(SAMPLE_ORDERBOOK, { wantQty: 1, locale: 'en' });
    const analysisFr = analyzeLiveOrderbook(SAMPLE_ORDERBOOK, { wantQty: 1, locale: 'fr' });

    const stratTitlesEn = analysisEn.strategies.map((s) => s.title);
    expect(stratTitlesEn).toContain('Instant Buy');
    expect(stratTitlesEn).toContain('Short-term Order');
    expect(stratTitlesEn).toContain('Long-term Order');

    const enTexts = [
      analysisEn.verdictLabel,
      analysisEn.hourlySpreadInflatedNote ?? '',
      ...analysisEn.strategies.flatMap((s) => [s.title, s.subtitle, s.goldNote]),
    ].join(' | ');
    assertNoFrenchLeaks('orderbook en', enTexts);

    const stratTitlesFr = analysisFr.strategies.map((s) => s.title);
    expect(stratTitlesFr).not.toEqual(stratTitlesEn);
  });

  it('localizes ritual favour recommendations cleanly', () => {
    const enProfit = evaluateRitualFavour({
      unitPriceEx: 150,
      tributeCost: 1000,
      divToExRate: 150,
      locale: 'en',
    });
    const frProfit = evaluateRitualFavour({
      unitPriceEx: 150,
      tributeCost: 1000,
      divToExRate: 150,
      locale: 'fr',
    });
    expect(enProfit.verdict).toBe('jackpot');
    expect(frProfit.verdict).toBe('jackpot');
    assertNoFrenchLeaks('ritual en', enProfit.recommendation);
    expect(frProfit.recommendation).not.toBe(enProfit.recommendation);
  });
});
