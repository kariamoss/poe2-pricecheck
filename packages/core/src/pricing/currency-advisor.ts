import type {
  CoreCurrencyId,
  CurrencyRatesSnapshot,
  CurrencySparkline,
  ExchangeCatalogEntry,
} from '../data/currency-rates.js';
import type { TradeStaticCategory } from '../data/trade-data.js';
import {
  DEFAULT_CORE_LOCALE,
  getLiquidityLabel,
  type CoreLocale,
  type LiquidityLabel,
} from '../i18n.js';
import type { ParsedItem } from '../parser/item-parser.js';
import {
  EXCHANGE_PIVOT_CURRENCIES,
  getExchangePairStats,
  inferExchangeCategoryFromItem,
  matchParsedItemToExchange,
  resolveCanonicalExchangeId,
  type CurrencyExchangeSnapshot,
  type ExchangePairStats,
} from './currency-exchange-client.js';
import {
  resolveCurrencyPrior,
  type CurrencyStorePrior,
  type CurrencyStoreProfile,
} from './currency-priors.js';

export type ExchangeLiquidityLevel = 'high' | 'medium' | 'low';
export type ExchangeExecutionMode = 'direct' | 'limit' | 'wide_spread';
export type ReserveVerdictStage = 'prior' | 'diverging' | 'confirmed';

export interface GoldFeeConfig {
  /** Estimated Gold cost per Exalted Orb requested (default: 120) */
  exalted: number;
  /** Estimated Gold cost per Chaos Orb requested (default: 160) */
  chaos: number;
  /** Estimated Gold cost per Divine Orb requested (default: 800) */
  divine: number;
  /**
   * Conversion rate expressing how much 1,000 Gold is valued in Exalted Orbs
   * when comparing nominal gain vs Gold cost (default: 0.5 ex / 1,000g).
   */
  goldValueInExaltedPer1000: number;
  /** Minimum hourly quote volume per pivot currency to consider a GGG pair liquid */
  minHourlyQuoteVolume: Record<CoreCurrencyId, number>;
  /** Minimum stack value in Exalted before triggering "Accumuler avant de vendre" */
  minRecommendedStackExalted: number;
  /** Max gold-to-value ratio before triggering "Accumuler avant de vendre" */
  maxGoldToValueRatio: number;
}

export const DEFAULT_GOLD_FEE_CONFIG: GoldFeeConfig = {
  exalted: 120,
  chaos: 160,
  divine: 800,
  goldValueInExaltedPer1000: 0.5,
  minHourlyQuoteVolume: {
    exalted: 20,
    chaos: 5,
    divine: 1,
  },
  minRecommendedStackExalted: 3,
  maxGoldToValueRatio: 0.25,
};

export interface CurrencyUnitValues {
  exalted: number;
  chaos: number;
  divine: number;
}

export interface CurrencyPairComparison {
  currency: CoreCurrencyId;
  shortLabel: 'ex' | 'chaos' | 'div';
  displayName: string;
  source: 'ggg-cdn' | 'poe.ninja';
  /** Effective quote units received per 1 unit of item */
  ratePerUnit: number;
  /** Human-friendly PoE2 ratio string (`X ex / u` if >= 1, else `N : 1 ex`) */
  formattedRatio: string;
  /** True when `stackSize` can buy at least 1 integer unit of this quote currency */
  stackReachable: boolean;
  /** Minimum units required to trade for 1 unit of this quote currency (when `!stackReachable`) */
  minUnitsForOne?: number;
  /** Gross stack proceeds expressed in this quote currency */
  stackQuoteAmount: number;
  /** Whole exchangeable units of quote currency for the current stack (`Math.floor(stackQuoteAmount)`) */
  wholeQuoteUnitsForStack: number;
  /** Whole exchangeable units received for the current stack (alias of `wholeQuoteUnitsForStack`) */
  receiveQtyForStack: number;
  /** Actual Exalted value received for the current stack after whole-unit rounding */
  receiveExForStack: number;
  /** Gross value of 1 item converted back to Exalted Orbs */
  grossUnitExalted: number;
  /** Normalized unit value in Exalted according to this pair's own rate */
  unitExEquivalent: number;
  /**
   * Percentage difference of this pair's real rate vs the best eligible pair
   * (also computed for unreachable liquid pairs such as Divine below Min. N u).
   */
  rateDiffPct: number;
  /** Estimated Gold fee for selling the whole exchangeable units of the current stack */
  estimatedGoldForStack: number;
  /** Gold fee for the current stack (alias of `estimatedGoldForStack`) */
  goldCost: number;
  /** Gold fee converted to Exalted-equivalent cost */
  goldCostExaltedForStack: number;
  /** Net value of the stack in Exalted after Gold fee */
  netStackExalted: number;
  /** Percentage delta vs best liquid pair on GROSS nominal value (0 when no real GGG pairs) */
  deltaNominalPct: number;
  /** Percentage delta vs best liquid pair on NET value (after Gold) (0 when no real GGG pairs) */
  deltaNetPct: number;
  /** True when comparing real GGG CDN pairs (not cross-divided poe.ninja equivalents) */
  hasRealMarketDelta: boolean;
  /** Whether this pair meets liquidity thresholds */
  isLiquid: boolean;
  illiquidReason?: string;
  isBest: boolean;
  isBestNominal: boolean;
  /** Hourly volumes if backed by GGG CDN */
  baseVolume?: number;
  quoteVolume?: number;
  /** Hourly low/high quote-per-base ratios if backed by GGG CDN */
  lowestRatio?: number;
  highestRatio?: number;
  spreadPct?: number;
}

export interface ExchangeSpreadAdvice {
  mode: ExchangeExecutionMode;
  liquidity: ExchangeLiquidityLevel;
  liquidityLabel: LiquidityLabel;
  source: 'ggg-cdn' | 'poe.ninja-volume';
  /** Estimated bid/ask spread percentage (0-100+) when GGG low/high ratios exist */
  spreadPct?: number;
  /** Recommended quote currency used for spread advice */
  pairCurrency?: CoreCurrencyId;
  lowestRatio?: number;
  highestRatio?: number;
  /** Suggested limit order target ratio (sell-side) */
  suggestedLimitRatio?: number;
  /** Estimated gain % of limit order vs instant floor */
  suggestedGainPct?: number;
  label: string;
  warning?: string;
}

export interface RelativeSparklineAnalysis {
  /** Relative 7d percentage change vs Divine Orb (null when insufficient data or Divine itself) */
  delta7dVsDiv: number | null;
  /** Aligned relative % series vs Divine Orb */
  relativeSeries: number[];
  /** Number of valid aligned points */
  validPointsCount: number;
  /** Raw poe.ninja 7d sparkline (in Exalted Orbs; used directly for Divine Orb) */
  rawSparkline?: CurrencySparkline;
  /** True when analyzing Divine Orb itself as the market benchmark */
  isDivineBenchmark?: boolean;
  /** Divine Orb's real 7d % change vs Exalted Orbs */
  delta7dVsEx?: number | null;
  /** Divine Orb's 7d purchasing power change vs Mirror (or Hinekora's Lock fallback) */
  delta7dVsBenchmark?: number | null;
  /** Reference currency used for Divine Orb's purchasing power comparison */
  benchmarkCurrency?: 'mirror' | 'hinekoras-lock';
  /** Human-readable name of the benchmark currency (`Mirror` or `Hinekora's Lock`) */
  benchmarkName?: string;
}

export interface CurrencyReserveVerdict {
  stage: ReserveVerdictStage;
  prior: CurrencyStorePrior;
  /** Observed/hybrid profile badge text */
  displayLabel: string;
  /** Short badge pill text for compact UI */
  shortLabel: string;
  /** Optional explicit pill override (e.g. `REF` for Divine Orb) */
  badgeLabel?: string;
  /** Whether league data significantly contradicts the historical prior */
  diverging: boolean;
  /** Short 1-line explanation */
  explanation: string;
  /** Tooltip preserving historical prior when confirmed or diverging */
  priorTooltip: string;
  /** Relative 7-day % change vs Divine Orb */
  delta7dVsDiv: number | null;
  validPointsCount: number;
  tone: 'positive' | 'neutral' | 'warning' | 'negative';
}

export interface CurrencyPairEvaluationForQty extends CurrencyPairComparison {
  /** Rounding loss in quote units from flooring `stackQuoteAmount` */
  roundingLossUnits: number;
  /** Rounding loss percentage (0-100) from flooring `stackQuoteAmount` */
  roundingLossPct: number;
  /** Extra Gold cost vs the winning pair (0 for best) */
  goldDiffVsBest: number;
  /** Gold multiplier vs the winning pair (1 for best) */
  goldMultipleVsBest: number;
  /** True when this pair is the winner for the evaluated quantity */
  isBestForQty: boolean;
}

export interface UnreachableRateUpside {
  currency: CoreCurrencyId;
  minUnitsForOne: number;
  rateDiffPct: number;
}

export interface CurrencyQtyRanking {
  quantity: number;
  mode: 'ggg-net' | 'gold-fallback';
  /** Evaluated pairs sorted: eligible liquid first (winner first), then unreachable liquid, then illiquid */
  comparisons: CurrencyPairEvaluationForQty[];
  /** Explicit winning target currency for this quantity */
  bestCurrency: CoreCurrencyId | null;
  /** Winning pair details for this quantity */
  bestPair: CurrencyPairEvaluationForQty | null;
  /** Runner-up eligible pair when at least 2 pairs are eligible */
  nextBestPair: CurrencyPairEvaluationForQty | null;
  /** Percentage rate advantage of `bestPair` vs `nextBestPair` (0 when rates are equal) */
  rateDiffVsNextPct: number;
  /** Best unreachable liquid pair offering a significantly higher rate (>= +2%) once Min. N u is reached */
  unreachableUpside: UnreachableRateUpside | null;
  /** Short reason explaining why `bestCurrency` was chosen */
  reasonShort: string | null;
  /** Gold saved vs the runner-up eligible pair (0 if fewer than 2 eligible pairs) */
  goldSavedVsNext: number;
  /** Whole integer units received for `bestCurrency` */
  estimatedReceiveInteger: number;
  /** Optional note when integer flooring trims a noticeable fraction (>= 5%) */
  roundingNote?: string;
}

export interface CurrencyAdvice {
  id: string;
  name: string;
  category: string;
  stackSize: number;
  maxStackSize?: number;
  gemLevel?: number;
  unit: CurrencyUnitValues;
  stack: CurrencyUnitValues;
  /** Reference Chaos Orb value in Exalted Orbs (`1 chaos = X ex`) */
  chaosInExalted: number;
  /** Reference Divine Orb value in Exalted Orbs (`1 div = X ex`) */
  divineInExalted: number;
  volumePrimaryValue?: number;
  maxVolumeCurrency?: string;
  maxVolumeRate?: number;
  icon?: string;
  /** Comparison table across Exalted / Chaos / Divine (excluding self-pair) */
  comparisons: CurrencyPairComparison[];
  /** True when >= 2 reachable liquid pairs come from real GGG CDN markets */
  hasRealMarketComparison: boolean;
  /** Best liquid currency for `stackSize` (GGG net after Gold, or lowest Gold fee in poe.ninja fallback) */
  bestCurrency: CoreCurrencyId | null;
  /** Best liquid currency by raw nominal price (before Gold) */
  bestNominalCurrency: CoreCurrencyId | null;
  /** Short reason why `bestCurrency` won for `stackSize` */
  reasonShort: string | null;
  /** Gold saved vs the runner-up eligible currency for `stackSize` */
  goldSavedVsNext: number;
  /** Whole integer units received in `bestCurrency` for `stackSize` */
  estimatedReceiveInteger: number;
  /** Optional rounding note when integer flooring trims a noticeable fraction (>= 5%) */
  roundingNote?: string;
  /** True when Gold fees flip the winner vs nominal price (real gain > 0.5%) */
  goldInefficiencyWarning: boolean;
  goldWarningMessage?: string;
  /** True when the current stack is too small relative to Gold fees */
  accumulateWarning: boolean;
  accumulateMessage?: string;
  /** Direct vs Limit Order execution advice */
  spreadAdvice: ExchangeSpreadAdvice;
  /** 7-day relative performance vs Divine Orb */
  relativeTrend: RelativeSparklineAnalysis;
  /** Hybrid prior -> live league reserve verdict */
  reserveVerdict: CurrencyReserveVerdict;
  /** Data sources actually used */
  sources: {
    poeNinja: boolean;
    gggCdn: boolean;
    gggSource?: CurrencyExchangeSnapshot['source'];
    digestId?: number;
    gggReason?: string;
  };
  goldConfig: GoldFeeConfig;
}

export interface AnalyzeCurrencyOptions {
  exchangeSnapshot?: CurrencyExchangeSnapshot;
  staticData?: TradeStaticCategory[];
  goldConfig?: Partial<Omit<GoldFeeConfig, 'minHourlyQuoteVolume'>> & {
    minHourlyQuoteVolume?: Partial<Record<CoreCurrencyId, number>>;
  };
  /** Optional quantity override (defaults to `item.stackSize.current ?? 1`) */
  stackSizeOverride?: number;
  /** Output locale for human-readable labels and warnings (default: `'en'`) */
  locale?: CoreLocale;
}

export interface CurrencyYieldResult {
  quantity: number;
  exalted: number;
  chaos: number;
  divine: number;
  estimatedGold: Partial<Record<CoreCurrencyId, number>>;
  recommendedCurrency: CoreCurrencyId | null;
  recommendedGold: number | null;
  accumulateWarning: boolean;
  bestCurrency: CoreCurrencyId | null;
  reasonShort: string | null;
  goldSavedVsNext: number;
  estimatedReceiveInteger: number;
  roundingNote?: string;
  ranking: CurrencyQtyRanking;
}

const CURRENCY_LABELS: Record<CoreCurrencyId, { shortLabel: 'ex' | 'chaos' | 'div'; displayName: string }> = {
  exalted: { shortLabel: 'ex', displayName: 'Exalted Orb' },
  chaos: { shortLabel: 'chaos', displayName: 'Chaos Orb' },
  divine: { shortLabel: 'div', displayName: 'Divine Orb' },
};

function mergeGoldConfig(
  override?: AnalyzeCurrencyOptions['goldConfig'],
): GoldFeeConfig {
  return {
    exalted: override?.exalted ?? DEFAULT_GOLD_FEE_CONFIG.exalted,
    chaos: override?.chaos ?? DEFAULT_GOLD_FEE_CONFIG.chaos,
    divine: override?.divine ?? DEFAULT_GOLD_FEE_CONFIG.divine,
    goldValueInExaltedPer1000:
      override?.goldValueInExaltedPer1000 ?? DEFAULT_GOLD_FEE_CONFIG.goldValueInExaltedPer1000,
    minHourlyQuoteVolume: {
      exalted:
        override?.minHourlyQuoteVolume?.exalted ??
        DEFAULT_GOLD_FEE_CONFIG.minHourlyQuoteVolume.exalted,
      chaos:
        override?.minHourlyQuoteVolume?.chaos ??
        DEFAULT_GOLD_FEE_CONFIG.minHourlyQuoteVolume.chaos,
      divine:
        override?.minHourlyQuoteVolume?.divine ??
        DEFAULT_GOLD_FEE_CONFIG.minHourlyQuoteVolume.divine,
    },
    minRecommendedStackExalted:
      override?.minRecommendedStackExalted ?? DEFAULT_GOLD_FEE_CONFIG.minRecommendedStackExalted,
    maxGoldToValueRatio:
      override?.maxGoldToValueRatio ?? DEFAULT_GOLD_FEE_CONFIG.maxGoldToValueRatio,
  };
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function formatSignedPct(val: number): string {
  const rounded = roundTo(val, 1);
  return `${rounded >= 0 ? '+' : ''}${rounded.toFixed(1)}`;
}

function formatThousandsSpace(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function formatFloatShort(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '0';
  if (val >= 100) return formatThousandsSpace(val);
  if (val >= 10) return val.toFixed(1).replace(/\.0$/, '');
  if (val >= 2) return val.toFixed(1).replace(/\.0$/, '');
  return val.toFixed(2).replace(/\.?0+$/, '');
}

const WHOLE_EPS = 1e-9;

function computeUnitNetExalted(
  comp: Pick<CurrencyPairComparison, 'currency' | 'ratePerUnit' | 'grossUnitExalted'>,
  goldConfig: GoldFeeConfig,
): number {
  return (
    comp.grossUnitExalted -
    ((comp.ratePerUnit * goldConfig[comp.currency]) / 1000) * goldConfig.goldValueInExaltedPer1000
  );
}

/**
 * Pure quantity-aware ranking across target pivot currencies (Exalt / Chaos / Divine).
 * - Excludes illiquid pairs and pairs where `qty < minUnitsForOne`.
 * - When >= 2 eligible pairs are backed by live GGG 1h markets, ranks by net Exalted yield after Gold
 *   (breaking near-ties by lower total Gold fee, then lower integer-floor rounding loss).
 * - In `poe.ninja` fallback mode (nominally equivalent rates), ranks by lowest total Gold fee for `qty`
 *   (breaking ties by lower integer-floor rounding loss), and surfaces a rounding note when flooring
 *   trims >= 5% of the received amount.
 */
export function rankCurrencyPairsForQuantity(
  baseComparisons: readonly CurrencyPairComparison[],
  rawQuantity: number,
  goldConfig: GoldFeeConfig,
  locale: CoreLocale = DEFAULT_CORE_LOCALE,
): CurrencyQtyRanking {
  const isFr = locale === 'fr';
  const quantity = Math.max(0, Math.floor(Number.isFinite(rawQuantity) ? rawQuantity : 0));

  const evaluated: CurrencyPairEvaluationForQty[] = baseComparisons.map((base) => {
    const stackQuoteAmount = base.ratePerUnit * quantity;
    const stackReachable = quantity > 0 && stackQuoteAmount >= 1 - WHOLE_EPS;
    const minUnitsForOne =
      !stackReachable && base.ratePerUnit > 0 ? Math.ceil(1 / base.ratePerUnit - WHOLE_EPS) : undefined;
    const wholeQuoteUnitsForStack = stackReachable
      ? Math.max(1, Math.floor(stackQuoteAmount + WHOLE_EPS))
      : 0;
    const quoteInEx =
      base.ratePerUnit > 0 ? base.grossUnitExalted / base.ratePerUnit : 0;
    const receiveExForStack = stackReachable ? wholeQuoteUnitsForStack * quoteInEx : 0;
    const estimatedGoldForStack = stackReachable
      ? wholeQuoteUnitsForStack * goldConfig[base.currency]
      : 0;
    const goldCostExaltedForStack =
      (estimatedGoldForStack / 1000) * goldConfig.goldValueInExaltedPer1000;
    const netStackExalted = stackReachable
      ? receiveExForStack - goldCostExaltedForStack
      : 0;
    const roundingLossUnits = stackReachable
      ? Math.max(0, stackQuoteAmount - wholeQuoteUnitsForStack)
      : 0;
    const roundingLossPct =
      stackReachable && stackQuoteAmount > 0
        ? roundTo((roundingLossUnits / stackQuoteAmount) * 100, 1)
        : 0;

    const item: CurrencyPairEvaluationForQty = {
      ...base,
      stackReachable,
      stackQuoteAmount,
      wholeQuoteUnitsForStack,
      receiveQtyForStack: wholeQuoteUnitsForStack,
      receiveExForStack,
      unitExEquivalent: base.grossUnitExalted,
      rateDiffPct: 0,
      estimatedGoldForStack,
      goldCost: estimatedGoldForStack,
      goldCostExaltedForStack,
      netStackExalted,
      deltaNominalPct: 0,
      deltaNetPct: 0,
      hasRealMarketDelta: false,
      isBest: false,
      isBestNominal: false,
      isBestForQty: false,
      roundingLossUnits,
      roundingLossPct,
      goldDiffVsBest: 0,
      goldMultipleVsBest: 1,
    };
    if (minUnitsForOne !== undefined) {
      item.minUnitsForOne = minUnitsForOne;
    } else {
      delete item.minUnitsForOne;
    }
    return item;
  });

  const eligible = evaluated.filter((c) => c.isLiquid && c.stackReachable);
  const gggEligible = eligible.filter((c) => c.source === 'ggg-cdn');
  const mode: CurrencyQtyRanking['mode'] =
    gggEligible.length >= 2 ? 'ggg-net' : 'gold-fallback';

  let bestNominalComp: CurrencyPairEvaluationForQty | undefined;
  for (const c of eligible) {
    if (!bestNominalComp || c.grossUnitExalted > bestNominalComp.grossUnitExalted) {
      bestNominalComp = c;
    }
  }
  if (bestNominalComp) {
    bestNominalComp.isBestNominal = true;
  }

  const compareEligible = (a: CurrencyPairEvaluationForQty, b: CurrencyPairEvaluationForQty): number => {
    if (mode === 'ggg-net') {
      // Compare true per-unit net Exalted rate after Gold fees (integer batch ratios avoid losing
      // fractional units in PoE2 Exchange), breaking near-ties by Gold cost then rounding loss.
      const aUnitNet = computeUnitNetExalted(a, goldConfig);
      const bUnitNet = computeUnitNetExalted(b, goldConfig);
      const maxNet = Math.max(Math.abs(aUnitNet), Math.abs(bUnitNet), 1);
      if (Math.abs(bUnitNet - aUnitNet) / maxNet > 0.0005) {
        return bUnitNet - aUnitNet;
      }
      if (Math.abs(a.estimatedGoldForStack - b.estimatedGoldForStack) > 1e-6) {
        return a.estimatedGoldForStack - b.estimatedGoldForStack;
      }
      return a.roundingLossPct - b.roundingLossPct;
    }

    // Fallback poe.ninja mode: all pairs share the same nominal Exalted rate per unit.
    // Guard against integer-floor rounding wiping out >= 5% of stack value just to save Gold.
    const stackGrossRef = Math.max(a.grossUnitExalted * quantity, b.grossUnitExalted * quantity, 1);
    const netGapRatio = Math.abs(b.netStackExalted - a.netStackExalted) / stackGrossRef;
    if (netGapRatio >= 0.05) {
      return b.netStackExalted - a.netStackExalted;
    }
    if (Math.abs(a.estimatedGoldForStack - b.estimatedGoldForStack) > 1e-6) {
      return a.estimatedGoldForStack - b.estimatedGoldForStack;
    }
    if (Math.abs(a.roundingLossPct - b.roundingLossPct) > 0.05) {
      return a.roundingLossPct - b.roundingLossPct;
    }
    return b.netStackExalted - a.netStackExalted;
  };

  const rankedEligible = [...eligible].sort(compareEligible);
  const bestPair = rankedEligible[0] ?? null;
  const nextBestPair = rankedEligible[1] ?? null;

  if (bestPair) {
    bestPair.isBest = true;
    bestPair.isBestForQty = true;
  }

  const bestGold = bestPair?.estimatedGoldForStack ?? 0;
  for (const c of eligible) {
    if (bestPair && c !== bestPair) {
      c.goldDiffVsBest = Math.max(0, c.estimatedGoldForStack - bestGold);
      c.goldMultipleVsBest =
        bestGold > 0 ? roundTo(c.estimatedGoldForStack / bestGold, 1) : 1;
    }
  }

  if (bestPair) {
    const bestRateRef = bestPair.unitExEquivalent;
    const bestNetUnit = computeUnitNetExalted(bestPair, goldConfig);
    const nominalRef = bestNominalComp?.grossUnitExalted ?? bestRateRef;
    for (const c of evaluated) {
      // Compute rateDiffPct for EVERY liquid GGG pair (including unreachable pairs like Divine below Min. N u)
      if (c.source === 'ggg-cdn' && bestRateRef > 0) {
        c.rateDiffPct = roundTo(((c.unitExEquivalent - bestRateRef) / bestRateRef) * 100, 1);
      } else {
        c.rateDiffPct = 0;
      }

      if (mode === 'ggg-net') {
        c.hasRealMarketDelta = c.source === 'ggg-cdn';
        if (!c.isLiquid || !c.stackReachable) {
          c.deltaNominalPct = 0;
          c.deltaNetPct = 0;
          continue;
        }
        const cUnitNet = computeUnitNetExalted(c, goldConfig);
        c.deltaNominalPct =
          nominalRef > 0 ? roundTo(((c.grossUnitExalted - nominalRef) / nominalRef) * 100, 1) : 0;
        c.deltaNetPct =
          bestNetUnit > 0 ? roundTo(((cUnitNet - bestNetUnit) / bestNetUnit) * 100, 1) : 0;
      }
    }
  }

  const rateDiffVsNextPct =
    mode === 'ggg-net' && bestPair && nextBestPair && nextBestPair.unitExEquivalent > 0
      ? roundTo(
          ((bestPair.unitExEquivalent - nextBestPair.unitExEquivalent) /
            nextBestPair.unitExEquivalent) *
            100,
          1,
        )
      : 0;

  let unreachableUpside: UnreachableRateUpside | null = null;
  if (bestPair) {
    for (const c of evaluated) {
      if (
        c.isLiquid &&
        !c.stackReachable &&
        c.source === 'ggg-cdn' &&
        c.minUnitsForOne !== undefined &&
        c.rateDiffPct >= 2
      ) {
        if (!unreachableUpside || c.rateDiffPct > unreachableUpside.rateDiffPct) {
          unreachableUpside = {
            currency: c.currency,
            minUnitsForOne: c.minUnitsForOne,
            rateDiffPct: c.rateDiffPct,
          };
        }
      }
    }
  }

  // Sort final display list: eligible in ranked order, then unreachable liquid, then illiquid
  const orderMap = new Map<CoreCurrencyId, number>();
  rankedEligible.forEach((c, idx) => orderMap.set(c.currency, idx));

  evaluated.sort((a, b) => {
    if (a.isLiquid !== b.isLiquid) return a.isLiquid ? -1 : 1;
    if (a.stackReachable !== b.stackReachable) return a.stackReachable ? -1 : 1;
    if (a.isLiquid && a.stackReachable) {
      return (orderMap.get(a.currency) ?? 99) - (orderMap.get(b.currency) ?? 99);
    }
    const aMin = a.minUnitsForOne ?? Number.POSITIVE_INFINITY;
    const bMin = b.minUnitsForOne ?? Number.POSITIVE_INFINITY;
    return aMin - bMin;
  });

  const goldSavedVsNext =
    bestPair && nextBestPair
      ? Math.max(0, Math.round(nextBestPair.estimatedGoldForStack - bestPair.estimatedGoldForStack))
      : 0;
  const estimatedReceiveInteger = bestPair ? bestPair.wholeQuoteUnitsForStack : 0;

  let reasonShort: string | null = null;
  if (bestPair) {
    if (mode === 'ggg-net') {
      reasonShort = isFr ? 'Meilleur net après Gold' : 'Best net after Gold';
    } else if (nextBestPair && goldSavedVsNext > 0) {
      reasonShort = isFr ? 'Moins de Gold' : 'Lowest Gold fee';
    } else if (nextBestPair) {
      reasonShort = isFr ? 'Moins de perte d’arrondi' : 'Least rounding loss';
    } else {
      reasonShort = isFr ? 'Seule devise atteignable' : 'Only reachable target';
    }
  }

  let roundingNote: string | undefined;
  if (bestPair && bestPair.roundingLossPct >= 5) {
    const exactStr = formatFloatShort(bestPair.stackQuoteAmount);
    roundingNote = isFr
      ? `Arrondi entier : ${bestPair.wholeQuoteUnitsForStack} sur ${exactStr} ${bestPair.shortLabel} (-${bestPair.roundingLossPct.toFixed(1)}%)`
      : `Whole-unit rounding: ${bestPair.wholeQuoteUnitsForStack} of ${exactStr} ${bestPair.shortLabel} (-${bestPair.roundingLossPct.toFixed(1)}%)`;
  }

  const result: CurrencyQtyRanking = {
    quantity,
    mode,
    comparisons: evaluated,
    bestCurrency: bestPair?.currency ?? null,
    bestPair,
    nextBestPair,
    rateDiffVsNextPct,
    unreachableUpside,
    reasonShort,
    goldSavedVsNext,
    estimatedReceiveInteger,
  };
  if (roundingNote) {
    result.roundingNote = roundingNote;
  }
  return result;
}

/**
 * Format an exchange rate into a readable PoE2 ratio:
 * - `rate >= 1`: `"150 ex / u"`, `"2.5 div / u"`
 * - `rate < 1`: inverted natural ratio `"4.2 : 1 ex"`, `"48 : 1 chaos"`, `"1 250 : 1 div"`
 */
export function formatExchangeRatio(rate: number, quoteCurrency: CoreCurrencyId): string {
  const short = CURRENCY_LABELS[quoteCurrency].shortLabel;
  if (!Number.isFinite(rate) || rate <= 0) {
    return `0 ${short} / u`;
  }
  if (rate >= 1) {
    const formatted =
      rate >= 100
        ? formatThousandsSpace(rate)
        : rate >= 10
          ? rate.toFixed(1).replace(/\.0$/, '')
          : rate.toFixed(2).replace(/\.?0+$/, '');
    return `${formatted} ${short} / u`;
  }
  const inv = 1 / rate;
  let formattedInv: string;
  if (inv >= 100) {
    formattedInv = formatThousandsSpace(inv);
  } else if (inv >= 10) {
    formattedInv = Math.round(inv).toString();
  } else {
    const ceilMin = Math.ceil(inv - WHOLE_EPS);
    const floorMin = Math.floor(inv + WHOLE_EPS);
    const oneDec = inv.toFixed(1);
    // Never round down an integer-crossing ratio (e.g. 3.04 -> never "3 : 1 div" beside "Min. 4 u")
    if (ceilMin > floorMin && Number.parseFloat(oneDec) <= floorMin) {
      const twoDec = inv.toFixed(2);
      if (Number.parseFloat(twoDec) > floorMin) {
        formattedInv = twoDec.replace(/0$/, '');
      } else {
        formattedInv = (Math.ceil(inv * 10 - WHOLE_EPS) / 10).toFixed(1);
      }
    } else {
      formattedInv = oneDec.replace(/\.0$/, '');
    }
  }
  return `${formattedInv} : 1 ${short}`;
}

/**
 * Compute relative 7-day percentage change of an item versus Divine Orb
 * to cancel out Exalted Orb inflation.
 *
 * poe.ninja sparklines represent `%` change from the 7-day baseline (so index = `1 + p/100`).
 * Example: item `+20%`, divine `+30%` -> `((1.20 / 1.30) - 1) * 100 = -7.69%` (`-7.7%`).
 */
export function computeDelta7dVsDivine(
  itemId: string,
  itemSparkline: CurrencySparkline | undefined,
  divineSparkline: CurrencySparkline | undefined,
): RelativeSparklineAnalysis {
  if (itemId.trim().toLowerCase() === 'divine') {
    const validPts = divineSparkline?.data.filter((v) => typeof v === 'number' && Number.isFinite(v)) ?? [];
    const delta7dVsEx =
      divineSparkline && Number.isFinite(divineSparkline.totalChange)
        ? roundTo(divineSparkline.totalChange, 1)
        : null;
    const base: RelativeSparklineAnalysis = {
      delta7dVsDiv: null,
      relativeSeries: [],
      validPointsCount: validPts.length,
      isDivineBenchmark: true,
      delta7dVsEx,
    };
    if (divineSparkline) {
      base.rawSparkline = divineSparkline;
    }
    return base;
  }

  if (!itemSparkline || !divineSparkline) {
    const base: RelativeSparklineAnalysis = {
      delta7dVsDiv: null,
      relativeSeries: [],
      validPointsCount: 0,
    };
    if (itemSparkline) {
      base.rawSparkline = itemSparkline;
    }
    return base;
  }

  const itemData = itemSparkline.data;
  const divData = divineSparkline.data;
  const len = Math.min(itemData.length, divData.length);
  const relativeSeries: number[] = [];

  for (let i = 0; i < len; i++) {
    const iVal = itemData[itemData.length - len + i];
    const dVal = divData[divData.length - len + i];
    if (
      typeof iVal !== 'number' ||
      typeof dVal !== 'number' ||
      !Number.isFinite(iVal) ||
      !Number.isFinite(dVal)
    ) {
      continue;
    }
    const iIdx = 1 + iVal / 100;
    const dIdx = 1 + dVal / 100;
    // Skip collapsed baselines (< 0.25) that produce runaway +500% division artifacts
    if (iIdx < 0.25 || dIdx < 0.25) {
      continue;
    }
    relativeSeries.push((iIdx / dIdx - 1) * 100);
  }

  let delta7dVsDiv: number | null = null;
  const endItemIdx = 1 + itemSparkline.totalChange / 100;
  const endDivIdx = 1 + divineSparkline.totalChange / 100;
  if (
    Number.isFinite(itemSparkline.totalChange) &&
    Number.isFinite(divineSparkline.totalChange)
  ) {
    if (endItemIdx < 0.25 || endDivIdx < 0.25) {
      delta7dVsDiv = null;
    } else {
      const rawDelta = (endItemIdx / endDivIdx - 1) * 100;
      delta7dVsDiv = roundTo(Math.max(-90, Math.min(250, rawDelta)), 1);
    }
  } else if (relativeSeries.length > 0) {
    const last = relativeSeries[relativeSeries.length - 1]!;
    delta7dVsDiv = roundTo(Math.max(-90, Math.min(250, last)), 1);
  }

  return {
    delta7dVsDiv,
    relativeSeries,
    validPointsCount: relativeSeries.length,
    rawSparkline: itemSparkline,
  };
}

function estimateLiquidityLevel(
  itemId: string,
  catalogEntry: ExchangeCatalogEntry | undefined,
  bestPair: ExchangePairStats | undefined,
  divineInExalted: number,
  rates: CurrencyRatesSnapshot,
): ExchangeLiquidityLevel {
  if (itemId === 'exalted' || itemId === 'divine' || itemId === 'chaos') {
    return 'high';
  }

  const volPrimary = catalogEntry?.volumePrimaryValue;
  if (volPrimary !== undefined && Number.isFinite(volPrimary)) {
    if (volPrimary >= 50) return 'high';
    if (volPrimary >= 5) return 'medium';
    return 'low';
  }

  if (bestPair && divineInExalted > 0) {
    const quoteInEx = rates.ratesInExalted[bestPair.quoteId] ?? 1;
    const hourlyDiv = (bestPair.quoteVolume * quoteInEx) / divineInExalted;
    if (hourlyDiv >= 10) return 'high';
    if (hourlyDiv >= 1) return 'medium';
    return 'low';
  }

  // Without volume telemetry, avoid claiming high liquidity on obscure items
  return 'medium';
}

function isProfileContradicted(profile: CurrencyStoreProfile, delta7dVsDiv: number): boolean {
  switch (profile) {
    case 'excellent_store':
    case 'good_store':
      return delta7dVsDiv <= -12;
    case 'early_erosion':
      return delta7dVsDiv >= 12;
    case 'liquid_pivot':
      return Math.abs(delta7dVsDiv) >= 18;
    case 'meta_dependent':
      return false;
  }
}

function resolveDivineBenchmarkSparkline(
  rates: CurrencyRatesSnapshot,
): {
  currency: 'mirror' | 'hinekoras-lock';
  name: string;
  sparkline: CurrencySparkline;
} | null {
  const mirrorSpark =
    rates.exchangeCatalog?.['mirror']?.sparkline ??
    rates.exchangeCatalog?.['mirror-of-kalandra']?.sparkline ??
    rates.sparklines?.['mirror'] ??
    rates.sparklines?.['mirror-of-kalandra'];
  if (mirrorSpark && Number.isFinite(mirrorSpark.totalChange)) {
    return {
      currency: 'mirror',
      name: 'Mirror',
      sparkline: mirrorSpark,
    };
  }

  const lockSpark =
    rates.exchangeCatalog?.['hinekoras-lock']?.sparkline ??
    rates.exchangeCatalog?.['hinekora-s-lock']?.sparkline ??
    rates.sparklines?.['hinekoras-lock'] ??
    rates.sparklines?.['hinekora-s-lock'];
  if (lockSpark && Number.isFinite(lockSpark.totalChange)) {
    return {
      currency: 'hinekoras-lock',
      name: "Hinekora's Lock",
      sparkline: lockSpark,
    };
  }

  return null;
}

function buildDivineBenchmarkReserveVerdict(
  prior: CurrencyStorePrior,
  trend: RelativeSparklineAnalysis,
  locale: CoreLocale,
): CurrencyReserveVerdict {
  const isFr = locale === 'fr';
  const priorTooltip = isFr
    ? `Prior historique : ${prior.label} — ${prior.explanation}`
    : `Historical profile: ${prior.label} — ${prior.explanation}`;
  const dayUnit = isFr ? '7j' : '7d';

  const parts: string[] = [];
  if (trend.delta7dVsEx !== undefined && trend.delta7dVsEx !== null) {
    parts.push(`${formatSignedPct(trend.delta7dVsEx)}% vs Exalt`);
  }
  if (
    trend.delta7dVsBenchmark !== undefined &&
    trend.delta7dVsBenchmark !== null &&
    trend.benchmarkName
  ) {
    parts.push(`${formatSignedPct(trend.delta7dVsBenchmark)}% vs ${trend.benchmarkName}`);
  }

  const explanation =
    parts.length > 0
      ? isFr
        ? `Référence liquide : ${parts.join(' · ')} (${dayUnit})`
        : `Liquid benchmark: ${parts.join(' · ')} (${dayUnit})`
      : isFr
        ? 'Référence liquide du marché (historique 7j indisponible)'
        : 'Liquid market benchmark (7d history unavailable)';

  return {
    stage: 'confirmed',
    prior,
    displayLabel: isFr ? 'Étalon du marché' : 'Market benchmark',
    shortLabel: 'REF',
    badgeLabel: 'REF',
    diverging: false,
    explanation,
    priorTooltip,
    delta7dVsDiv: null,
    validPointsCount: trend.validPointsCount,
    tone: 'neutral',
  };
}

function buildReserveVerdict(
  prior: CurrencyStorePrior,
  trend: RelativeSparklineAnalysis,
  liquidity: ExchangeLiquidityLevel,
  unit: CurrencyUnitValues,
  locale: CoreLocale,
): CurrencyReserveVerdict {
  const isFr = locale === 'fr';
  const { delta7dVsDiv, validPointsCount } = trend;
  const priorTooltip = isFr
    ? `Prior historique : ${prior.label} — ${prior.explanation}`
    : `Historical profile: ${prior.label} — ${prior.explanation}`;
  const isSignificantValue = unit.exalted >= 2 || unit.divine >= 0.01;
  const dayUnit = isFr ? '7j' : '7d';

  // Stage 1: Insufficient history (< 3 valid points or missing Divine baseline)
  if (validPointsCount < 3 || delta7dVsDiv === null) {
    const tone: CurrencyReserveVerdict['tone'] =
      prior.profile === 'excellent_store' || prior.profile === 'good_store'
        ? 'positive'
        : prior.profile === 'early_erosion'
          ? 'negative'
          : 'neutral';
    return {
      stage: 'prior',
      prior,
      displayLabel: isFr ? `Généralement : ${prior.label}` : `Typically: ${prior.label}`,
      shortLabel: prior.label,
      diverging: false,
      explanation: prior.explanation,
      priorTooltip,
      delta7dVsDiv,
      validPointsCount,
      tone,
    };
  }

  // Stage 2: Transition / Divergence when 7d live data contradicts the historical prior.
  // Suppress dramatic warning banners on low-value bubblegum currencies (< 2 ex) or low liquidity.
  if (isProfileContradicted(prior.profile, delta7dVsDiv)) {
    const signed = formatSignedPct(delta7dVsDiv);
    if (!isSignificantValue || liquidity === 'low') {
      return {
        stage: 'prior',
        prior,
        displayLabel: isFr ? `Généralement : ${prior.label}` : `Typically: ${prior.label}`,
        shortLabel: prior.label,
        diverging: false,
        explanation: isFr
          ? `${prior.explanation} (${signed}% vs Div sur ${dayUnit}).`
          : `${prior.explanation} (${signed}% vs Div over ${dayUnit}).`,
        priorTooltip,
        delta7dVsDiv,
        validPointsCount,
        tone: 'neutral',
      };
    }
    return {
      stage: 'diverging',
      prior,
      displayLabel: isFr
        ? `Généralement ${prior.label} · ${signed}% vs Div (${dayUnit})`
        : `Typically ${prior.label} · ${signed}% vs Div (${dayUnit})`,
      shortLabel: `${signed}% vs Div`,
      diverging: true,
      explanation: isFr
        ? `Cette ligue s’écarte du profil habituel (${prior.label.toLowerCase()}) : ${signed}% face à la Divine sur ${dayUnit}.`
        : `This league diverges from its usual profile (${prior.label.toLowerCase()}): ${signed}% vs Divine over ${dayUnit}.`,
      priorTooltip,
      delta7dVsDiv,
      validPointsCount,
      tone: 'warning',
    };
  }

  // Stage 3: Confirmed by the league (>= 6 valid points + liquidity >= medium)
  if (validPointsCount >= 6 && liquidity !== 'low') {
    if (delta7dVsDiv >= 8) {
      return {
        stage: 'confirmed',
        prior,
        displayLabel: isFr ? 'En hausse vs Div' : 'Rising vs Div',
        shortLabel: isFr ? 'En hausse vs Div' : 'Rising vs Div',
        diverging: false,
        explanation: isFr
          ? `Confirmé cette ligue : ${formatSignedPct(delta7dVsDiv)}% face à la Divine sur ${dayUnit}.`
          : `Confirmed this league: ${formatSignedPct(delta7dVsDiv)}% vs Divine over ${dayUnit}.`,
        priorTooltip,
        delta7dVsDiv,
        validPointsCount,
        tone: 'positive',
      };
    }
    if (delta7dVsDiv <= -10) {
      return {
        stage: 'confirmed',
        prior,
        displayLabel: isFr ? 'En érosion cette ligue' : 'Losing value this league',
        shortLabel: isFr ? 'En érosion' : 'Eroding',
        diverging: false,
        explanation: isFr
          ? `Confirmé cette ligue : ${formatSignedPct(delta7dVsDiv)}% face à la Divine sur ${dayUnit}.`
          : `Confirmed this league: ${formatSignedPct(delta7dVsDiv)}% vs Divine over ${dayUnit}.`,
        priorTooltip,
        delta7dVsDiv,
        validPointsCount,
        tone: 'negative',
      };
    }
    if (prior.profile === 'excellent_store' || prior.profile === 'good_store') {
      return {
        stage: 'confirmed',
        prior,
        displayLabel: isFr ? 'Réserve confirmée' : 'Confirmed store',
        shortLabel: isFr ? 'Réserve confirmée' : 'Confirmed store',
        diverging: false,
        explanation: isFr
          ? `Maintient sa valeur face à la Divine (${formatSignedPct(delta7dVsDiv)}% sur ${dayUnit}).`
          : `Holds its value against Divine Orbs (${formatSignedPct(delta7dVsDiv)}% over ${dayUnit}).`,
        priorTooltip,
        delta7dVsDiv,
        validPointsCount,
        tone: 'positive',
      };
    }
    return {
      stage: 'confirmed',
      prior,
      displayLabel: isFr ? 'Stable vs Div' : 'Stable vs Div',
      shortLabel: isFr ? 'Stable vs Div' : 'Stable vs Div',
      diverging: false,
      explanation: isFr
        ? `Évolue de façon stable face à la Divine (${formatSignedPct(delta7dVsDiv)}% sur ${dayUnit}).`
        : `Moving steadily relative to Divine Orbs (${formatSignedPct(delta7dVsDiv)}% over ${dayUnit}).`,
      priorTooltip,
      delta7dVsDiv,
      validPointsCount,
      tone: 'neutral',
    };
  }

  // Intermediate history (3-5 points) consistent with prior
  const tone: CurrencyReserveVerdict['tone'] =
    prior.profile === 'excellent_store' || prior.profile === 'good_store'
      ? 'positive'
      : prior.profile === 'early_erosion'
        ? 'negative'
        : 'neutral';
  return {
    stage: 'prior',
    prior,
    displayLabel: isFr ? `Généralement : ${prior.label}` : `Typically: ${prior.label}`,
    shortLabel: prior.label,
    diverging: false,
    explanation: isFr
      ? `${prior.explanation} (${formatSignedPct(delta7dVsDiv)}% vs Div sur ${dayUnit}).`
      : `${prior.explanation} (${formatSignedPct(delta7dVsDiv)}% vs Div over ${dayUnit}).`,
    priorTooltip,
    delta7dVsDiv,
    validPointsCount,
    tone,
  };
}

function buildSpreadAdvice(
  liquidity: ExchangeLiquidityLevel,
  bestComp: CurrencyPairComparison | undefined,
  gggDigestLoaded: boolean,
  locale: CoreLocale,
): ExchangeSpreadAdvice {
  const isFr = locale === 'fr';
  const liquidityLabel = getLiquidityLabel(liquidity, locale);

  if (
    bestComp &&
    bestComp.source === 'ggg-cdn' &&
    bestComp.lowestRatio !== undefined &&
    bestComp.highestRatio !== undefined &&
    bestComp.lowestRatio > 0 &&
    bestComp.spreadPct !== undefined
  ) {
    const spread = roundTo(bestComp.spreadPct, 1);
    const suggestedLimitRatio =
      bestComp.lowestRatio + (bestComp.highestRatio - bestComp.lowestRatio) * 0.75;
    const suggestedGainPct = roundTo(
      ((suggestedLimitRatio - bestComp.lowestRatio) / bestComp.lowestRatio) * 100,
      1,
    );
    const lowLiqWarning =
      liquidity === 'low'
        ? isFr
          ? 'Liquidité faible : risque de bloquer un slot Exchange (1/10) et de perdre le Gold si annulé.'
          : 'Low liquidity: may tie up an Exchange slot (1/10) and lose Gold if cancelled.'
        : undefined;

    if (spread < 6) {
      return {
        mode: 'direct',
        liquidity,
        liquidityLabel,
        source: 'ggg-cdn',
        spreadPct: spread,
        pairCurrency: bestComp.currency,
        lowestRatio: bestComp.lowestRatio,
        highestRatio: bestComp.highestRatio,
        label: isFr ? 'Achat/vente direct' : 'Direct buy / sell',
      };
    }

    if (spread <= 18) {
      const advice: ExchangeSpreadAdvice = {
        mode: 'limit',
        liquidity,
        liquidityLabel,
        source: 'ggg-cdn',
        spreadPct: spread,
        pairCurrency: bestComp.currency,
        lowestRatio: bestComp.lowestRatio,
        highestRatio: bestComp.highestRatio,
        suggestedLimitRatio,
        suggestedGainPct,
        label: isFr
          ? `Écart ${Math.round(spread)}% · Ordre limite (+${Math.round(suggestedGainPct)}%)`
          : `${Math.round(spread)}% spread · Limit order (+${Math.round(suggestedGainPct)}%)`,
      };
      if (lowLiqWarning) {
        advice.warning = lowLiqWarning;
      }
      return advice;
    }

    const advice: ExchangeSpreadAdvice = {
      mode: 'wide_spread',
      liquidity,
      liquidityLabel,
      source: 'ggg-cdn',
      spreadPct: spread,
      pairCurrency: bestComp.currency,
      lowestRatio: bestComp.lowestRatio,
      highestRatio: bestComp.highestRatio,
      suggestedLimitRatio,
      suggestedGainPct,
      label: isFr
        ? `Écart ${Math.round(spread)}% · Ordre limite conseillé`
        : `${Math.round(spread)}% spread · Limit order advised`,
    };
    if (lowLiqWarning) {
      advice.warning = lowLiqWarning;
    }
    return advice;
  }

  // Fallback when no valid GGG CDN pair exists for this item
  const noPairLabel = gggDigestLoaded
    ? isFr
      ? 'Aucun échange GGG sur la dernière heure'
      : 'No GGG trades in the past hour'
    : isFr
      ? 'spread GGG indisponible'
      : 'GGG gap unavailable';
  if (liquidity === 'high') {
    return {
      mode: 'direct',
      liquidity,
      liquidityLabel,
      source: 'poe.ninja-volume',
      label: isFr ? 'Achat/vente direct (volume élevé)' : 'Direct buy / sell (high volume)',
    };
  }
  if (liquidity === 'low') {
    return {
      mode: 'wide_spread',
      liquidity,
      liquidityLabel,
      source: 'poe.ninja-volume',
      label: isFr
        ? 'Liquidité faible — privilégier un ordre limite'
        : 'Low liquidity — prefer a limit order',
      warning: isFr
        ? `${noPairLabel} : risque de bloquer un slot Exchange (1/10).`
        : `${noPairLabel}: may tie up an Exchange slot (1/10).`,
    };
  }
  return {
    mode: 'direct',
    liquidity,
    liquidityLabel,
    source: 'poe.ninja-volume',
    label: isFr ? `Achat/vente direct (${noPairLabel})` : `Direct buy / sell (${noPairLabel})`,
  };
}

/**
 * Full Currency Intelligence analysis for a parsed PoE2 Exchange item.
 * Pure, synchronous, zero network I/O (< 1 ms).
 */
export function analyzeCurrencyItem(
  item: ParsedItem,
  rates: CurrencyRatesSnapshot,
  options: AnalyzeCurrencyOptions = {},
): CurrencyAdvice | null {
  const locale: CoreLocale = options.locale ?? DEFAULT_CORE_LOCALE;
  const isFr = locale === 'fr';
  const matched = matchParsedItemToExchange(item, rates, options.staticData);
  if (!matched) {
    return null;
  }

  const stackSize = Math.max(1, Math.round(options.stackSizeOverride ?? matched.stackSize));
  const unitExalted =
    matched.catalogEntry?.valueInExalted ?? rates.ratesInExalted[matched.id];
  if (typeof unitExalted !== 'number' || !Number.isFinite(unitExalted) || unitExalted <= 0) {
    return null;
  }

  const chaosInEx = rates.chaosInExalted > 0 ? rates.chaosInExalted : 6;
  const divineInEx = rates.divineInExalted > 0 ? rates.divineInExalted : 150;
  const goldConfig = mergeGoldConfig(options.goldConfig);

  const unit: CurrencyUnitValues = {
    exalted: unitExalted,
    chaos: unitExalted / chaosInEx,
    divine: unitExalted / divineInEx,
  };
  const stack: CurrencyUnitValues = {
    exalted: unit.exalted * stackSize,
    chaos: unit.chaos * stackSize,
    divine: unit.divine * stackSize,
  };

  // Compare Exalted / Chaos / Divine triangle (excluding self-pair)
  const comparisons: CurrencyPairComparison[] = [];
  for (const quoteId of EXCHANGE_PIVOT_CURRENCIES) {
    if (quoteId === matched.id) {
      continue;
    }

    const quoteInEx = quoteId === 'exalted' ? 1 : quoteId === 'chaos' ? chaosInEx : divineInEx;
    const gggPair = getExchangePairStats(options.exchangeSnapshot, matched.id, quoteId);
    const meta = CURRENCY_LABELS[quoteId];

    let ratePerUnit: number;
    let source: 'ggg-cdn' | 'poe.ninja';
    let isLiquid = true;
    let illiquidReason: string | undefined;
    let spreadPct: number | undefined;
    let lowestRatio: number | undefined;
    let highestRatio: number | undefined;

    if (gggPair && gggPair.lowestRatio > 0 && gggPair.highestRatio > 0) {
      const midRatio = (gggPair.lowestRatio + gggPair.highestRatio) / 2;
      const candidateRate =
        gggPair.vwapRatio !== undefined && Number.isFinite(gggPair.vwapRatio) && gggPair.vwapRatio > 0
          ? gggPair.vwapRatio
          : midRatio;
      const impliedUnitEx = candidateRate * quoteInEx;
      const hourlyValueEx = gggPair.quoteVolume * quoteInEx;
      const deviationPct =
        unitExalted > 0 ? Math.abs(impliedUnitEx - unitExalted) / unitExalted : 0;
      const minQuoteVol = goldConfig.minHourlyQuoteVolume[quoteId];
      const isOutlierPrice = unitExalted > 0 && deviationPct > 0.45;
      const isTooThin = gggPair.baseVolume <= 0 || gggPair.quoteVolume < 2 || hourlyValueEx < 10;

      if (isOutlierPrice || isTooThin) {
        // Ignore aberrant / near-empty hourly GGG pairs so they never distort ratios or spread
        source = 'poe.ninja';
        ratePerUnit = unitExalted / quoteInEx;
        isLiquid = false;
        illiquidReason = isOutlierPrice
          ? isFr
            ? `Paire GGG aberrante ignorée (${Math.round(deviationPct * 100)}% vs poe.ninja)`
            : `Outlier GGG pair ignored (${Math.round(deviationPct * 100)}% vs poe.ninja)`
          : isFr
            ? `Volume horaire GGG trop faible (${Math.round(hourlyValueEx)} ex/h)`
            : `GGG hourly volume too low (${Math.round(hourlyValueEx)} ex/h)`;
      } else {
        source = 'ggg-cdn';
        lowestRatio = gggPair.lowestRatio;
        highestRatio = gggPair.highestRatio;
        ratePerUnit = candidateRate;
        spreadPct = midRatio > 0 ? ((gggPair.highestRatio - gggPair.lowestRatio) / midRatio) * 100 : 0;

        if (gggPair.quoteVolume < minQuoteVol) {
          isLiquid = false;
          illiquidReason = isFr
            ? `Volume horaire trop faible (${Math.round(gggPair.quoteVolume)} ${meta.shortLabel}/h)`
            : `Hourly volume too low (${Math.round(gggPair.quoteVolume)} ${meta.shortLabel}/h)`;
        }
      }
    } else {
      source = 'poe.ninja';
      ratePerUnit = unitExalted / quoteInEx;
      if (
        matched.catalogEntry?.volumePrimaryValue !== undefined &&
        matched.catalogEntry.volumePrimaryValue < 0.25
      ) {
        isLiquid = false;
        illiquidReason = isFr
          ? 'Volume global très faible (poe.ninja)'
          : 'Very low global volume (poe.ninja)';
      }
    }

    const stackQuoteAmount = ratePerUnit * stackSize;
    const stackReachable = stackQuoteAmount >= 1 - 1e-9;
    const minUnitsForOne = !stackReachable && ratePerUnit > 0 ? Math.ceil(1 / ratePerUnit) : undefined;
    const wholeQuoteUnitsForStack = stackReachable ? Math.max(1, Math.floor(stackQuoteAmount)) : 0;
    const grossUnitExalted = ratePerUnit * quoteInEx;
    const estimatedGoldForStack = stackReachable ? wholeQuoteUnitsForStack * goldConfig[quoteId] : 0;
    const goldCostExaltedForStack =
      (estimatedGoldForStack / 1000) * goldConfig.goldValueInExaltedPer1000;
    const netStackExalted = stackReachable
      ? wholeQuoteUnitsForStack * quoteInEx - goldCostExaltedForStack
      : 0;

    const comp: CurrencyPairComparison = {
      currency: quoteId,
      shortLabel: meta.shortLabel,
      displayName: meta.displayName,
      source,
      ratePerUnit,
      formattedRatio: formatExchangeRatio(ratePerUnit, quoteId),
      stackReachable,
      stackQuoteAmount,
      wholeQuoteUnitsForStack,
      receiveQtyForStack: wholeQuoteUnitsForStack,
      receiveExForStack: stackReachable ? wholeQuoteUnitsForStack * quoteInEx : 0,
      grossUnitExalted,
      unitExEquivalent: grossUnitExalted,
      rateDiffPct: 0,
      estimatedGoldForStack,
      goldCost: estimatedGoldForStack,
      goldCostExaltedForStack,
      netStackExalted,
      deltaNominalPct: 0,
      deltaNetPct: 0,
      hasRealMarketDelta: false,
      isLiquid,
      isBest: false,
      isBestNominal: false,
    };
    if (minUnitsForOne !== undefined) comp.minUnitsForOne = minUnitsForOne;
    if (illiquidReason) comp.illiquidReason = illiquidReason;
    if (gggPair) {
      comp.baseVolume = gggPair.baseVolume;
      comp.quoteVolume = gggPair.quoteVolume;
    }
    if (lowestRatio !== undefined) comp.lowestRatio = lowestRatio;
    if (highestRatio !== undefined) comp.highestRatio = highestRatio;
    if (spreadPct !== undefined) comp.spreadPct = spreadPct;

    comparisons.push(comp);
  }

  // Rank pairs for the initial `stackSize` using the shared pure helper
  const initialRanking = rankCurrencyPairsForQuantity(comparisons, stackSize, goldConfig, locale);
  const hasRealMarketComparison = initialRanking.mode === 'ggg-net';
  const rankedComparisons: CurrencyPairComparison[] = initialRanking.comparisons;
  const bestNominalComp = rankedComparisons.find((c) => c.isBestNominal);
  const bestNetComp = initialRanking.bestPair ?? undefined;
  const reachableLiquidPairs = rankedComparisons.filter((c) => c.isLiquid && c.stackReachable);

  // Detect Gold inefficiency ONLY when real GGG pairs show a genuine nominal gain (> 0.5%) wiped out by Gold
  let goldInefficiencyWarning = false;
  let goldWarningMessage: string | undefined;
  if (
    hasRealMarketComparison &&
    bestNominalComp &&
    bestNetComp &&
    bestNominalComp.currency !== bestNetComp.currency
  ) {
    const nominalGainPct =
      bestNetComp.grossUnitExalted > 0
        ? roundTo(
            ((bestNominalComp.grossUnitExalted - bestNetComp.grossUnitExalted) /
              bestNetComp.grossUnitExalted) *
              100,
            1,
          )
        : 0;
    if (nominalGainPct > 0.5) {
      goldInefficiencyWarning = true;
      goldWarningMessage = isFr
        ? `Gain nominal +${nominalGainPct.toFixed(1)} % en ${bestNominalComp.displayName} absorbé par le Gold (${Math.round(bestNominalComp.estimatedGoldForStack)}g vs ${Math.round(bestNetComp.estimatedGoldForStack)}g en ${bestNetComp.displayName}).`
        : `Nominal gain +${nominalGainPct.toFixed(1)}% in ${bestNominalComp.displayName} eaten by Gold (${Math.round(bestNominalComp.estimatedGoldForStack)}g vs ${Math.round(bestNetComp.estimatedGoldForStack)}g in ${bestNetComp.displayName}).`;
    }
  }

  // Detect tiny stacks where Gold cost eats too much value (or stack < 1 unit in all liquid currencies).
  // Do NOT display "stack inférieur au minimum d'échange" when stack already has value >= 1 ex
  // and pairs are simply illiquid (e.g. Kulemak's Dominion at 1 ex / u, Liq. Faible).
  const bestGoldRatio =
    bestNetComp && stack.exalted > 0
      ? bestNetComp.goldCostExaltedForStack / stack.exalted
      : 0;
  const belowMinEverywhere =
    stack.exalted < 1 || (reachableLiquidPairs.length === 0 && rankedComparisons.every((c) => !c.stackReachable));
  const smallStackHighGold =
    reachableLiquidPairs.length > 0 &&
    (stack.exalted < goldConfig.minRecommendedStackExalted ||
      bestGoldRatio >= goldConfig.maxGoldToValueRatio);
  const accumulateWarning = belowMinEverywhere || smallStackHighGold;
  const accumulateMessage = accumulateWarning
    ? belowMinEverywhere
      ? isFr
        ? 'Accumuler avant de vendre : stack inférieur au minimum d’échange (1 unité cible).'
        : 'Accumulate before selling: stack is below the minimum trade (1 target unit).'
      : isFr
        ? `Accumuler avant de vendre : valeur du stack faible face aux frais en Gold (${Math.round(bestNetComp?.estimatedGoldForStack ?? 0)}g).`
        : `Accumulate before selling: stack value is low relative to Gold fees (${Math.round(bestNetComp?.estimatedGoldForStack ?? 0)}g).`
    : undefined;

  // Liquidity & Spread advice: always use the MOST LIQUID valid GGG pair (highest hourly value in Ex),
  // never a near-empty Divine pair.
  const validGggPairs = rankedComparisons.filter(
    (c) => c.source === 'ggg-cdn' && c.quoteVolume !== undefined && c.quoteVolume > 0,
  );
  validGggPairs.sort((a, b) => {
    const aEx =
      (a.quoteVolume ?? 0) *
      (a.currency === 'exalted' ? 1 : a.currency === 'chaos' ? chaosInEx : divineInEx);
    const bEx =
      (b.quoteVolume ?? 0) *
      (b.currency === 'exalted' ? 1 : b.currency === 'chaos' ? chaosInEx : divineInEx);
    return bEx - aEx;
  });
  const spreadRefComp = validGggPairs[0] ?? bestNetComp;
  const bestGggPair = spreadRefComp
    ? getExchangePairStats(options.exchangeSnapshot, matched.id, spreadRefComp.currency)
    : undefined;
  const liquidity = estimateLiquidityLevel(
    matched.id,
    matched.catalogEntry,
    bestGggPair,
    divineInEx,
    rates,
  );
  const gggDigestLoaded =
    options.exchangeSnapshot?.source === 'ggg-cdn' ||
    options.exchangeSnapshot?.source === 'cache' ||
    options.exchangeSnapshot?.source === 'stale-cache';
  const spreadAdvice = buildSpreadAdvice(liquidity, spreadRefComp, gggDigestLoaded, locale);

  // Relative 7d sparkline vs Divine + hybrid reserve verdict
  const itemSparkline =
    matched.catalogEntry?.sparkline ??
    rates.sparklines?.[matched.id] ??
    rates.sparklines?.[item.typeLine.trim().toLowerCase()];
  const divineSparkline =
    rates.exchangeCatalog?.['divine']?.sparkline ?? rates.sparklines?.['divine'];
  const relativeTrend = computeDelta7dVsDivine(matched.id, itemSparkline, divineSparkline);

  if (matched.id === 'divine') {
    const benchmark = resolveDivineBenchmarkSparkline(rates);
    if (benchmark) {
      const benchVsDiv = computeDelta7dVsDivine(
        benchmark.currency,
        benchmark.sparkline,
        divineSparkline,
      );
      if (benchVsDiv.delta7dVsDiv !== null) {
        const benchIdx = 1 + benchVsDiv.delta7dVsDiv / 100;
        if (benchIdx >= 0.25) {
          relativeTrend.delta7dVsBenchmark = roundTo(
            Math.max(-90, Math.min(250, (1 / benchIdx - 1) * 100)),
            1,
          );
          relativeTrend.benchmarkCurrency = benchmark.currency;
          relativeTrend.benchmarkName = benchmark.name;
        }
      }
    }
  }

  const prior = resolveCurrencyPrior(
    {
      id: matched.id,
      name: matched.name,
      category: matched.category || inferExchangeCategoryFromItem(item),
      valueInDivine: unit.divine,
      ...(matched.gemLevel !== undefined ? { gemLevel: matched.gemLevel } : {}),
    },
    locale,
  );
  const reserveVerdict =
    matched.id === 'divine'
      ? buildDivineBenchmarkReserveVerdict(prior, relativeTrend, locale)
      : buildReserveVerdict(prior, relativeTrend, liquidity, unit, locale);

  const advice: CurrencyAdvice = {
    id: matched.id,
    name: matched.name,
    category: matched.category,
    stackSize,
    unit,
    stack,
    chaosInExalted: chaosInEx,
    divineInExalted: divineInEx,
    comparisons: rankedComparisons,
    hasRealMarketComparison,
    bestCurrency: initialRanking.bestCurrency,
    bestNominalCurrency: bestNominalComp?.currency ?? null,
    reasonShort: initialRanking.reasonShort,
    goldSavedVsNext: initialRanking.goldSavedVsNext,
    estimatedReceiveInteger: initialRanking.estimatedReceiveInteger,
    goldInefficiencyWarning,
    accumulateWarning,
    spreadAdvice,
    relativeTrend,
    reserveVerdict,
    sources: {
      poeNinja: true,
      gggCdn: rankedComparisons.some((c) => c.source === 'ggg-cdn'),
      ...(options.exchangeSnapshot ? { gggSource: options.exchangeSnapshot.source } : {}),
      ...(options.exchangeSnapshot?.digestId !== undefined
        ? { digestId: options.exchangeSnapshot.digestId }
        : {}),
      ...(options.exchangeSnapshot?.fallbackReason
        ? { gggReason: options.exchangeSnapshot.fallbackReason }
        : {}),
    },
    goldConfig,
  };

  if (initialRanking.roundingNote) {
    advice.roundingNote = initialRanking.roundingNote;
  }

  if (matched.maxStackSize !== undefined) advice.maxStackSize = matched.maxStackSize;
  if (matched.gemLevel !== undefined) advice.gemLevel = matched.gemLevel;
  if (matched.catalogEntry?.volumePrimaryValue !== undefined) {
    advice.volumePrimaryValue = matched.catalogEntry.volumePrimaryValue;
  }
  if (matched.catalogEntry?.maxVolumeCurrency !== undefined) {
    advice.maxVolumeCurrency = matched.catalogEntry.maxVolumeCurrency;
  }
  if (matched.catalogEntry?.maxVolumeRate !== undefined) {
    advice.maxVolumeRate = matched.catalogEntry.maxVolumeRate;
  }
  if (matched.catalogEntry?.icon !== undefined) {
    advice.icon = matched.catalogEntry.icon;
  }
  if (goldWarningMessage) {
    advice.goldWarningMessage = goldWarningMessage;
  }
  if (accumulateMessage) {
    advice.accumulateMessage = accumulateMessage;
  }

  return advice;
}

/**
 * Instant calculator for an arbitrary integer quantity on an already-computed `CurrencyAdvice`.
 */
export function computeCurrencyYield(
  advice: CurrencyAdvice,
  rawQuantity: number,
  locale: CoreLocale = DEFAULT_CORE_LOCALE,
): CurrencyYieldResult {
  const quantity = Math.max(0, Math.floor(Number.isFinite(rawQuantity) ? rawQuantity : 0));
  const exalted = advice.unit.exalted * quantity;
  const chaos = advice.unit.chaos * quantity;
  const divine = advice.unit.divine * quantity;

  const ranking = rankCurrencyPairsForQuantity(
    advice.comparisons,
    quantity,
    advice.goldConfig,
    locale,
  );

  const estimatedGold: Partial<Record<CoreCurrencyId, number>> = {};
  for (const comp of ranking.comparisons) {
    estimatedGold[comp.currency] = comp.estimatedGoldForStack;
  }

  const recommendedCurrency = ranking.bestCurrency;
  const recommendedGold =
    recommendedCurrency !== null ? (estimatedGold[recommendedCurrency] ?? null) : null;
  const goldCostEx =
    recommendedGold !== null
      ? (recommendedGold / 1000) * advice.goldConfig.goldValueInExaltedPer1000
      : 0;
  const accumulateWarning =
    quantity > 0 &&
    (exalted < advice.goldConfig.minRecommendedStackExalted ||
      (exalted > 0 && goldCostEx / exalted >= advice.goldConfig.maxGoldToValueRatio));

  const result: CurrencyYieldResult = {
    quantity,
    exalted,
    chaos,
    divine,
    estimatedGold,
    recommendedCurrency,
    recommendedGold,
    accumulateWarning,
    bestCurrency: ranking.bestCurrency,
    reasonShort: ranking.reasonShort,
    goldSavedVsNext: ranking.goldSavedVsNext,
    estimatedReceiveInteger: ranking.estimatedReceiveInteger,
    ranking,
  };
  if (ranking.roundingNote) {
    result.roundingNote = ranking.roundingNote;
  }
  return result;
}

export interface EvaluateLivePairCurrencyChoiceInput {
  wantName: string;
  haveName: string;
  qty: number;
  qtySide: 'want' | 'have';
  rates: CurrencyRatesSnapshot;
  exchangeSnapshot?: CurrencyExchangeSnapshot | undefined;
  staticData?: TradeStaticCategory[] | undefined;
  goldConfig?: AnalyzeCurrencyOptions['goldConfig'];
  locale?: CoreLocale;
}

export interface LivePairCurrencyOption {
  currency: CoreCurrencyId;
  shortLabel: 'ex' | 'chaos' | 'div';
  unitEx: number;
  netUnitEx: number;
  /** Whole currency units actually received/paid for the current stack */
  quoteQtyInt: number;
  /** Whole item units actually traded (`< itemQty` when rounding leaves leftover units) */
  itemUsedQty: number;
  /** Item units left unspent in stash after whole-unit rounding */
  leftoverItemQty: number;
  /** Total Exalted value of the whole integer order (`quoteQtyInt * quoteInEx`) */
  totalExForUsed: number;
  /** Effective Exalted value per actually-traded unit (`totalExForUsed / itemUsedQty`) */
  effectiveUnitEx: number;
  /** Real integer-order % difference vs `currentCurrency` */
  directOrderDiffVsCurrentPct: number;
  /** Human-readable rate string (`3.04 : 1 div`, `5.58 chaos / u`, `77.2 ex / u`) */
  formattedOrderRate: string;
  goldForStack: number;
  stackReachable: boolean;
  minUnitsForOne?: number;
  /** Percentage vs `currentCurrency` at market rate (+18.0 = 18% better in sell, -12.0 = 12% cheaper in buy) */
  diffVsCurrentPct: number;
  source: 'ggg-cdn' | 'poe.ninja';
}

export interface LivePairCurrencyEvaluation {
  direction: 'sell' | 'buy';
  itemId: string;
  itemName: string;
  itemQty: number;
  currentCurrency: CoreCurrencyId;
  bestCurrency: CoreCurrencyId;
  isCurrentBest: boolean;
  /** True when `bestCurrency` beats `currentCurrency` by >= 3% net or >= 1,000 Gold at equal rate */
  isMeaningfullyBetter: boolean;
  /** Signed percentage advantage of `bestCurrency` vs `currentCurrency` at market rate (+18.0 sell, -12.0 buy) */
  diffPct: number;
  /** Signed percentage advantage on the real whole-unit order for `itemQty` */
  directOrderDiffPct: number;
  /** True when whole-unit rounding materially trims the market-rate edge (>= 5 points) */
  roundingGapAlert: boolean;
  /** Gold saved by using `bestCurrency` vs `currentCurrency` at equal rate */
  goldSavedVsCurrent: number;
  mode: 'ggg-net' | 'gold-fallback';
  options: LivePairCurrencyOption[];
  unreachableUpside: UnreachableRateUpside | null;
}

const PIVOT_CURRENCY_SET = new Set<string>(EXCHANGE_PIVOT_CURRENCIES);

function resolvePivotId(name: string): CoreCurrencyId | null {
  const canonical = resolveCanonicalExchangeId(name);
  if (PIVOT_CURRENCY_SET.has(canonical)) {
    return canonical as CoreCurrencyId;
  }
  const lower = name.trim().toLowerCase();
  if (lower === 'exalt' || lower === 'exalts' || lower === 'exalted orb') return 'exalted';
  if (lower === 'chaos' || lower === 'chaos orb') return 'chaos';
  if (lower === 'div' || lower === 'divine' || lower === 'divines' || lower === 'divine orb') {
    return 'divine';
  }
  return null;
}

/**
 * Pure directional evaluator for a live Currency Exchange pair (`I WANT <-> I HAVE`).
 * Returns `null` if both sides are pivot currencies (`Divine <-> Chaos`), neither side is a pivot,
 * or the non-pivot item has no known valuation in `rates`.
 *
 * - `direction === 'sell'` (`haveName` = item, `wantName` = pivot): higher net Exalted proceeds wins.
 * - `direction === 'buy'` (`wantName` = item, `haveName` = pivot): lower net Exalted cost per item wins.
 */
export function evaluateLivePairCurrencyChoice(
  input: EvaluateLivePairCurrencyChoiceInput,
): LivePairCurrencyEvaluation | null {
  const wantPivot = resolvePivotId(input.wantName);
  const havePivot = resolvePivotId(input.haveName);

  // Skip pivot <-> pivot pairs and non-pivot <-> non-pivot pairs
  if ((wantPivot !== null) === (havePivot !== null)) {
    return null;
  }

  const direction: 'sell' | 'buy' = wantPivot !== null ? 'sell' : 'buy';
  const currentCurrency: CoreCurrencyId = (wantPivot ?? havePivot)!;
  const rawItemName = (direction === 'sell' ? input.haveName : input.wantName).trim();
  if (!rawItemName) {
    return null;
  }

  const itemId = resolveCanonicalExchangeId(rawItemName);
  const catalogEntry =
    input.rates.exchangeCatalog?.[itemId] ??
    Object.values(input.rates.exchangeCatalog ?? {}).find(
      (e) => e.name.trim().toLowerCase() === rawItemName.toLowerCase(),
    );
  const resolvedId = catalogEntry?.id ?? itemId;
  const resolvedName = catalogEntry?.name ?? rawItemName;
  const unitExalted =
    catalogEntry?.valueInExalted ?? input.rates.ratesInExalted[resolvedId];
  if (typeof unitExalted !== 'number' || !Number.isFinite(unitExalted) || unitExalted <= 0) {
    return null;
  }

  const chaosInEx = input.rates.chaosInExalted > 0 ? input.rates.chaosInExalted : 6;
  const divineInEx = input.rates.divineInExalted > 0 ? input.rates.divineInExalted : 150;
  const goldConfig = mergeGoldConfig(input.goldConfig);
  const quoteExOf = (c: CoreCurrencyId): number =>
    c === 'exalted' ? 1 : c === 'chaos' ? chaosInEx : divineInEx;

  const currentQuoteEx = quoteExOf(currentCurrency);
  const rawQty = Math.max(1, Number.isFinite(input.qty) ? Math.floor(input.qty) : 1);
  const itemSideActive =
    (direction === 'sell' && input.qtySide === 'have') ||
    (direction === 'buy' && input.qtySide === 'want');
  const itemQty = itemSideActive
    ? rawQty
    : Math.max(1, Math.round((rawQty * currentQuoteEx) / unitExalted));

  const options: LivePairCurrencyOption[] = [];
  for (const quoteId of EXCHANGE_PIVOT_CURRENCIES) {
    const quoteInEx = quoteExOf(quoteId);
    const meta = CURRENCY_LABELS[quoteId];
    const gggPair = getExchangePairStats(input.exchangeSnapshot, resolvedId, quoteId);

    let ratePerUnit = unitExalted / quoteInEx;
    let source: 'ggg-cdn' | 'poe.ninja' = 'poe.ninja';

    if (gggPair && gggPair.lowestRatio > 0 && gggPair.highestRatio > 0) {
      const midRatio = (gggPair.lowestRatio + gggPair.highestRatio) / 2;
      const candidateRate =
        gggPair.vwapRatio !== undefined && Number.isFinite(gggPair.vwapRatio) && gggPair.vwapRatio > 0
          ? gggPair.vwapRatio
          : midRatio;
      const impliedUnitEx = candidateRate * quoteInEx;
      const hourlyValueEx = gggPair.quoteVolume * quoteInEx;
      const deviationPct = Math.abs(impliedUnitEx - unitExalted) / unitExalted;
      const isOutlier = deviationPct > 0.45;
      const isTooThin = gggPair.baseVolume <= 0 || gggPair.quoteVolume < 2 || hourlyValueEx < 10;
      if (!isOutlier && !isTooThin) {
        ratePerUnit = candidateRate;
        source = 'ggg-cdn';
      }
    }

    const unitEx = ratePerUnit * quoteInEx;
    const stackQuoteAmount = ratePerUnit * itemQty;
    const stackReachable = direction === 'buy' ? true : stackQuoteAmount >= 1 - WHOLE_EPS;
    const minUnitsForOne =
      !stackReachable && ratePerUnit > 0 ? Math.ceil(1 / ratePerUnit - WHOLE_EPS) : undefined;

    let quoteQtyInt = 0;
    let itemUsedQty = itemQty;
    let leftoverItemQty = 0;
    if (direction === 'buy') {
      quoteQtyInt = Math.max(1, Math.ceil(stackQuoteAmount - WHOLE_EPS));
      itemUsedQty = itemQty;
      leftoverItemQty = 0;
    } else if (stackReachable) {
      if (ratePerUnit < 1) {
        let w = Math.max(1, Math.floor(stackQuoteAmount + WHOLE_EPS));
        let h = Math.max(1, Math.ceil(w / ratePerUnit - WHOLE_EPS));
        if (h > itemQty && w > 1) {
          w -= 1;
          h = Math.max(1, Math.ceil(w / ratePerUnit - WHOLE_EPS));
        } else if (h > itemQty) {
          h = itemQty;
        }
        quoteQtyInt = w;
        itemUsedQty = h;
        leftoverItemQty = Math.max(0, itemQty - h);
      } else {
        quoteQtyInt = Math.max(1, Math.floor(stackQuoteAmount + WHOLE_EPS));
        itemUsedQty = itemQty;
        leftoverItemQty = 0;
      }
    }

    const totalExForUsed = stackReachable ? quoteQtyInt * quoteInEx : 0;
    const effectiveUnitEx =
      stackReachable && itemUsedQty > 0 ? totalExForUsed / itemUsedQty : unitEx;
    const goldForStack = stackReachable ? quoteQtyInt * goldConfig[quoteId] : 0;
    const unitGoldCostEx = ((ratePerUnit * goldConfig[quoteId]) / 1000) * goldConfig.goldValueInExaltedPer1000;
    const netUnitEx = direction === 'sell' ? unitEx - unitGoldCostEx : unitEx + unitGoldCostEx;

    const opt: LivePairCurrencyOption = {
      currency: quoteId,
      shortLabel: meta.shortLabel,
      unitEx,
      netUnitEx,
      quoteQtyInt,
      itemUsedQty,
      leftoverItemQty,
      totalExForUsed,
      effectiveUnitEx,
      directOrderDiffVsCurrentPct: 0,
      formattedOrderRate: formatExchangeRatio(ratePerUnit, quoteId),
      goldForStack,
      stackReachable,
      diffVsCurrentPct: 0,
      source,
    };
    if (minUnitsForOne !== undefined) {
      opt.minUnitsForOne = minUnitsForOne;
    }
    options.push(opt);
  }

  const eligible = options.filter((o) => o.stackReachable);
  if (eligible.length === 0) {
    return null;
  }

  const gggEligible = eligible.filter((o) => o.source === 'ggg-cdn');
  const mode: LivePairCurrencyEvaluation['mode'] =
    gggEligible.length >= 2 ? 'ggg-net' : 'gold-fallback';

  const currentOpt = options.find((o) => o.currency === currentCurrency) ?? eligible[0]!;
  for (const o of options) {
    if (currentOpt.netUnitEx > 0) {
      o.diffVsCurrentPct = roundTo(
        ((o.netUnitEx - currentOpt.netUnitEx) / currentOpt.netUnitEx) * 100,
        1,
      );
    }
    if (currentOpt.effectiveUnitEx > 0 && o.stackReachable) {
      o.directOrderDiffVsCurrentPct = roundTo(
        ((o.effectiveUnitEx - currentOpt.effectiveUnitEx) / currentOpt.effectiveUnitEx) * 100,
        1,
      );
    }
  }

  const ranked = [...eligible].sort((a, b) => {
    if (mode === 'ggg-net') {
      const maxNet = Math.max(Math.abs(a.netUnitEx), Math.abs(b.netUnitEx), 1);
      if (Math.abs(a.netUnitEx - b.netUnitEx) / maxNet > 0.0005) {
        return direction === 'sell' ? b.netUnitEx - a.netUnitEx : a.netUnitEx - b.netUnitEx;
      }
      return a.goldForStack - b.goldForStack;
    }
    return a.goldForStack - b.goldForStack;
  });

  const bestOpt = ranked[0]!;
  const isCurrentBest = bestOpt.currency === currentCurrency;
  const diffPct =
    mode === 'ggg-net' && currentOpt.netUnitEx > 0
      ? roundTo(((bestOpt.netUnitEx - currentOpt.netUnitEx) / currentOpt.netUnitEx) * 100, 1)
      : 0;
  const directOrderDiffPct =
    mode === 'ggg-net' && currentOpt.effectiveUnitEx > 0
      ? roundTo(((bestOpt.effectiveUnitEx - currentOpt.effectiveUnitEx) / currentOpt.effectiveUnitEx) * 100, 1)
      : 0;
  const roundingGapAlert =
    !isCurrentBest &&
    mode === 'ggg-net' &&
    Math.abs(diffPct - directOrderDiffPct) >= 5;
  const goldSavedVsCurrent =
    currentOpt.stackReachable ? Math.max(0, Math.round(currentOpt.goldForStack - bestOpt.goldForStack)) : 0;

  const isMeaningfullyBetter =
    !isCurrentBest &&
    (mode === 'ggg-net'
      ? direction === 'sell'
        ? diffPct >= 3
        : diffPct <= -3
      : goldSavedVsCurrent >= 1000);

  let unreachableUpside: UnreachableRateUpside | null = null;
  for (const o of options) {
    if (o.stackReachable || o.source !== 'ggg-cdn' || o.minUnitsForOne === undefined) {
      continue;
    }
    const advantagePct =
      bestOpt.unitEx > 0
        ? roundTo(
            direction === 'sell'
              ? ((o.unitEx - bestOpt.unitEx) / bestOpt.unitEx) * 100
              : ((bestOpt.unitEx - o.unitEx) / bestOpt.unitEx) * 100,
            1,
          )
        : 0;
    if (advantagePct >= 2) {
      if (!unreachableUpside || advantagePct > unreachableUpside.rateDiffPct) {
        unreachableUpside = {
          currency: o.currency,
          minUnitsForOne: o.minUnitsForOne,
          rateDiffPct: advantagePct,
        };
      }
    }
  }

  return {
    direction,
    itemId: resolvedId,
    itemName: resolvedName,
    itemQty,
    currentCurrency,
    bestCurrency: bestOpt.currency,
    isCurrentBest,
    isMeaningfullyBetter,
    diffPct,
    directOrderDiffPct,
    roundingGapAlert,
    goldSavedVsCurrent,
    mode,
    options,
    unreachableUpside,
  };
}
