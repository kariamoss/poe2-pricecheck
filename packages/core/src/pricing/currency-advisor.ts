import type {
  CoreCurrencyId,
  CurrencyRatesSnapshot,
  CurrencySparkline,
  ExchangeCatalogEntry,
} from '../data/currency-rates.js';
import type { TradeStaticCategory } from '../data/trade-data.js';
import type { ParsedItem } from '../parser/item-parser.js';
import {
  EXCHANGE_PIVOT_CURRENCIES,
  getExchangePairStats,
  inferExchangeCategoryFromItem,
  matchParsedItemToExchange,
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
  /** Gross value of 1 item converted back to Exalted Orbs */
  grossUnitExalted: number;
  /** Estimated Gold fee for selling the whole exchangeable units of the current stack */
  estimatedGoldForStack: number;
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
  liquidityLabel: 'Haute' | 'Moyenne' | 'Faible';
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
  /** Relative 7d percentage change vs Divine Orb (null when insufficient data) */
  delta7dVsDiv: number | null;
  /** Aligned relative % series vs Divine Orb */
  relativeSeries: number[];
  /** Number of valid aligned points */
  validPointsCount: number;
  /** Raw poe.ninja 7d sparkline (fallback when Divine sparkline unavailable) */
  rawSparkline?: CurrencySparkline;
}

export interface CurrencyReserveVerdict {
  stage: ReserveVerdictStage;
  prior: CurrencyStorePrior;
  /** Observed/hybrid profile badge text */
  displayLabel: string;
  /** Short badge pill text for compact UI */
  shortLabel: string;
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

export interface CurrencyAdvice {
  id: string;
  name: string;
  category: string;
  stackSize: number;
  maxStackSize?: number;
  gemLevel?: number;
  unit: CurrencyUnitValues;
  stack: CurrencyUnitValues;
  volumePrimaryValue?: number;
  maxVolumeCurrency?: string;
  maxVolumeRate?: number;
  icon?: string;
  /** Comparison table across Exalted / Chaos / Divine (excluding self-pair) */
  comparisons: CurrencyPairComparison[];
  /** True when >= 2 reachable liquid pairs come from real GGG CDN markets */
  hasRealMarketComparison: boolean;
  /** Best liquid currency after Gold cost */
  bestCurrency: CoreCurrencyId | null;
  /** Best liquid currency by raw nominal price (before Gold) */
  bestNominalCurrency: CoreCurrencyId | null;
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
}

const CURRENCY_LABELS: Record<CoreCurrencyId, { shortLabel: 'ex' | 'chaos' | 'div'; displayName: string }> = {
  exalted: { shortLabel: 'ex', displayName: 'Exalted Orb' },
  chaos: { shortLabel: 'chaos', displayName: 'Chaos Orb' },
  divine: { shortLabel: 'div', displayName: 'Divine Orb' },
};

const LIQUIDITY_LABELS: Record<ExchangeLiquidityLevel, 'Haute' | 'Moyenne' | 'Faible'> = {
  high: 'Haute',
  medium: 'Moyenne',
  low: 'Faible',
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
  const formattedInv =
    inv >= 100
      ? formatThousandsSpace(inv)
      : inv >= 10
        ? Math.round(inv).toString()
        : inv.toFixed(1).replace(/\.0$/, '');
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
    const pts = divineSparkline?.data.length ? divineSparkline.data.map(() => 0) : [0, 0, 0, 0, 0, 0, 0];
    const base: RelativeSparklineAnalysis = {
      delta7dVsDiv: 0,
      relativeSeries: pts,
      validPointsCount: pts.length,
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

function buildReserveVerdict(
  prior: CurrencyStorePrior,
  trend: RelativeSparklineAnalysis,
  liquidity: ExchangeLiquidityLevel,
  unit: CurrencyUnitValues,
): CurrencyReserveVerdict {
  const { delta7dVsDiv, validPointsCount } = trend;
  const priorTooltip = `Prior historique : ${prior.label} — ${prior.explanation}`;
  const isSignificantValue = unit.exalted >= 2 || unit.divine >= 0.01;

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
      displayLabel: `Généralement : ${prior.label}`,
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
        displayLabel: `Généralement : ${prior.label}`,
        shortLabel: prior.label,
        diverging: false,
        explanation: `${prior.explanation} (${signed}% vs Div sur 7j).`,
        priorTooltip,
        delta7dVsDiv,
        validPointsCount,
        tone: 'neutral',
      };
    }
    return {
      stage: 'diverging',
      prior,
      displayLabel: `Généralement ${prior.label} · ⚠ ${signed}% vs Div (7j)`,
      shortLabel: `${signed}% vs Div`,
      diverging: true,
      explanation: `Cette ligue s’écarte du profil habituel (${prior.label.toLowerCase()}) : ${signed}% face à la Divine sur 7j.`,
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
        displayLabel: 'En hausse vs Div',
        shortLabel: 'En hausse vs Div',
        diverging: false,
        explanation: `Confirmé cette ligue : ${formatSignedPct(delta7dVsDiv)}% face à la Divine sur 7j.`,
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
        displayLabel: 'En érosion cette ligue',
        shortLabel: 'En érosion',
        diverging: false,
        explanation: `Confirmé cette ligue : ${formatSignedPct(delta7dVsDiv)}% face à la Divine sur 7j.`,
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
        displayLabel: 'Réserve confirmée',
        shortLabel: 'Réserve confirmée',
        diverging: false,
        explanation: `Maintient sa valeur face à la Divine (${formatSignedPct(delta7dVsDiv)}% sur 7j).`,
        priorTooltip,
        delta7dVsDiv,
        validPointsCount,
        tone: 'positive',
      };
    }
    return {
      stage: 'confirmed',
      prior,
      displayLabel: 'Stable vs Div',
      shortLabel: 'Stable vs Div',
      diverging: false,
      explanation: `Évolue de façon stable face à la Divine (${formatSignedPct(delta7dVsDiv)}% sur 7j).`,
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
    displayLabel: `Généralement : ${prior.label}`,
    shortLabel: prior.label,
    diverging: false,
    explanation: `${prior.explanation} (${formatSignedPct(delta7dVsDiv)}% vs Div sur 7j).`,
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
): ExchangeSpreadAdvice {
  const liquidityLabel = LIQUIDITY_LABELS[liquidity];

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
        ? 'Liquidité faible : risque de bloquer un slot Exchange (1/10) et de perdre le Gold si annulé.'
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
        label: 'Achat/vente direct',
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
        label: `Ordre limite conseillé (~+${Math.round(suggestedGainPct)} %)`,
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
      label: `Spread large (~${Math.round(spread)} %) — poser un ordre limite`,
    };
    if (lowLiqWarning) {
      advice.warning = lowLiqWarning;
    }
    return advice;
  }

  // Fallback when no valid GGG CDN pair exists for this item
  const noPairLabel = gggDigestLoaded
    ? 'Aucun échange GGG sur la dernière heure'
    : 'spread GGG indisponible';
  if (liquidity === 'high') {
    return {
      mode: 'direct',
      liquidity,
      liquidityLabel,
      source: 'poe.ninja-volume',
      label: gggDigestLoaded
        ? 'Achat/vente direct (volume élevé)'
        : 'Achat/vente direct (volume élevé)',
    };
  }
  if (liquidity === 'low') {
    return {
      mode: 'wide_spread',
      liquidity,
      liquidityLabel,
      source: 'poe.ninja-volume',
      label: 'Liquidité faible — privilégier un ordre limite',
      warning: `${noPairLabel} : risque de bloquer un slot Exchange (1/10).`,
    };
  }
  return {
    mode: 'direct',
    liquidity,
    liquidityLabel,
    source: 'poe.ninja-volume',
    label: `Achat/vente direct (${noPairLabel})`,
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
          ? `Paire GGG aberrante ignorée (${Math.round(deviationPct * 100)}% vs poe.ninja)`
          : `Volume horaire GGG trop faible (~${Math.round(hourlyValueEx)} ex/h)`;
      } else {
        source = 'ggg-cdn';
        lowestRatio = gggPair.lowestRatio;
        highestRatio = gggPair.highestRatio;
        ratePerUnit = candidateRate;
        spreadPct = midRatio > 0 ? ((gggPair.highestRatio - gggPair.lowestRatio) / midRatio) * 100 : 0;

        if (gggPair.quoteVolume < minQuoteVol) {
          isLiquid = false;
          illiquidReason = `Volume horaire trop faible (${Math.round(gggPair.quoteVolume)} ${meta.shortLabel}/h)`;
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
        illiquidReason = 'Volume global très faible (poe.ninja)';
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
      grossUnitExalted,
      estimatedGoldForStack,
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

  // Only consider reachable liquid pairs for "Meilleure" & Gold comparison
  const reachableLiquidPairs = comparisons.filter((c) => c.isLiquid && c.stackReachable);
  const gggReachableLiquidPairs = reachableLiquidPairs.filter((c) => c.source === 'ggg-cdn');
  const hasRealMarketComparison = gggReachableLiquidPairs.length >= 2;

  let bestNominalComp: CurrencyPairComparison | undefined;
  let bestNetComp: CurrencyPairComparison | undefined;

  // Compare unit gross value across real GGG pairs (avoid rounding artifacts from integer floor on poe.ninja fallback)
  for (const c of reachableLiquidPairs) {
    if (!bestNominalComp || c.grossUnitExalted > bestNominalComp.grossUnitExalted) {
      bestNominalComp = c;
    }
    // Use per-unit net value after Gold when comparing nominal vs net efficiency
    const cUnitNet =
      c.grossUnitExalted -
      ((c.ratePerUnit * goldConfig[c.currency]) / 1000) * goldConfig.goldValueInExaltedPer1000;
    const bestUnitNet = bestNetComp
      ? bestNetComp.grossUnitExalted -
        ((bestNetComp.ratePerUnit * goldConfig[bestNetComp.currency]) / 1000) *
          goldConfig.goldValueInExaltedPer1000
      : Number.NEGATIVE_INFINITY;
    if (!bestNetComp || cUnitNet > bestUnitNet) {
      bestNetComp = c;
    }
  }

  if (bestNominalComp) bestNominalComp.isBestNominal = true;
  if (bestNetComp) bestNetComp.isBest = true;

  if (hasRealMarketComparison) {
    const nominalRef = bestNominalComp?.grossUnitExalted ?? 0;
    const bestNetUnit = bestNetComp
      ? bestNetComp.grossUnitExalted -
        ((bestNetComp.ratePerUnit * goldConfig[bestNetComp.currency]) / 1000) *
          goldConfig.goldValueInExaltedPer1000
      : 0;

    for (const c of comparisons) {
      c.hasRealMarketDelta = c.source === 'ggg-cdn';
      if (!c.stackReachable || !c.isLiquid) {
        c.deltaNominalPct = 0;
        c.deltaNetPct = 0;
        continue;
      }
      const cUnitNet =
        c.grossUnitExalted -
        ((c.ratePerUnit * goldConfig[c.currency]) / 1000) * goldConfig.goldValueInExaltedPer1000;
      c.deltaNominalPct =
        nominalRef > 0 ? roundTo(((c.grossUnitExalted - nominalRef) / nominalRef) * 100, 1) : 0;
      c.deltaNetPct =
        bestNetUnit > 0 ? roundTo(((cUnitNet - bestNetUnit) / bestNetUnit) * 100, 1) : 0;
    }
  } else {
    // Pure poe.ninja fallback (or only 1 GGG pair): never invent fake %-deltas between cross-divided equivalents
    for (const c of comparisons) {
      c.hasRealMarketDelta = false;
      c.deltaNominalPct = 0;
      c.deltaNetPct = 0;
    }
  }

  // Sort: reachable liquid pairs first, then unreachable liquid pairs, then illiquid pairs
  comparisons.sort((a, b) => {
    if (a.isLiquid !== b.isLiquid) return a.isLiquid ? -1 : 1;
    if (a.stackReachable !== b.stackReachable) return a.stackReachable ? -1 : 1;
    return b.netStackExalted - a.netStackExalted;
  });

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
      goldWarningMessage = `Gain nominal +${nominalGainPct.toFixed(1)} % en ${bestNominalComp.displayName} absorbé par le Gold (~${Math.round(bestNominalComp.estimatedGoldForStack)}g vs ~${Math.round(bestNetComp.estimatedGoldForStack)}g en ${bestNetComp.displayName}).`;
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
    stack.exalted < 1 || (reachableLiquidPairs.length === 0 && comparisons.every((c) => !c.stackReachable));
  const smallStackHighGold =
    reachableLiquidPairs.length > 0 &&
    (stack.exalted < goldConfig.minRecommendedStackExalted ||
      bestGoldRatio >= goldConfig.maxGoldToValueRatio);
  const accumulateWarning = belowMinEverywhere || smallStackHighGold;
  const accumulateMessage = accumulateWarning
    ? belowMinEverywhere
      ? 'Accumuler avant de vendre : stack inférieur au minimum d’échange (1 unité cible).'
      : `Accumuler avant de vendre : valeur du stack faible face aux frais en Gold (~${Math.round(bestNetComp?.estimatedGoldForStack ?? 0)}g).`
    : undefined;

  // Liquidity & Spread advice: always use the MOST LIQUID valid GGG pair (highest hourly value in Ex),
  // never a near-empty Divine pair.
  const validGggPairs = comparisons.filter(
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
  const spreadAdvice = buildSpreadAdvice(liquidity, spreadRefComp, gggDigestLoaded);

  // Relative 7d sparkline vs Divine + hybrid reserve verdict
  const itemSparkline =
    matched.catalogEntry?.sparkline ??
    rates.sparklines?.[matched.id] ??
    rates.sparklines?.[item.typeLine.trim().toLowerCase()];
  const divineSparkline =
    rates.exchangeCatalog?.['divine']?.sparkline ?? rates.sparklines?.['divine'];
  const relativeTrend = computeDelta7dVsDivine(matched.id, itemSparkline, divineSparkline);

  const prior = resolveCurrencyPrior({
    id: matched.id,
    name: matched.name,
    category: matched.category || inferExchangeCategoryFromItem(item),
    valueInDivine: unit.divine,
    ...(matched.gemLevel !== undefined ? { gemLevel: matched.gemLevel } : {}),
  });
  const reserveVerdict = buildReserveVerdict(prior, relativeTrend, liquidity, unit);

  const advice: CurrencyAdvice = {
    id: matched.id,
    name: matched.name,
    category: matched.category,
    stackSize,
    unit,
    stack,
    comparisons,
    hasRealMarketComparison,
    bestCurrency: bestNetComp?.currency ?? null,
    bestNominalCurrency: bestNominalComp?.currency ?? null,
    goldInefficiencyWarning,
    accumulateWarning,
    spreadAdvice,
    relativeTrend,
    reserveVerdict,
    sources: {
      poeNinja: true,
      gggCdn: comparisons.some((c) => c.source === 'ggg-cdn'),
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
): CurrencyYieldResult {
  const quantity = Math.max(0, Math.floor(Number.isFinite(rawQuantity) ? rawQuantity : 0));
  const exalted = advice.unit.exalted * quantity;
  const chaos = advice.unit.chaos * quantity;
  const divine = advice.unit.divine * quantity;

  const estimatedGold: Partial<Record<CoreCurrencyId, number>> = {};
  for (const comp of advice.comparisons) {
    const quoteQty = comp.ratePerUnit * quantity;
    if (quoteQty >= 1 - 1e-9) {
      estimatedGold[comp.currency] = Math.floor(quoteQty) * advice.goldConfig[comp.currency];
    } else if (quantity === 1 && comp.ratePerUnit > 0) {
      // When user explicitly checks quantity = 1, show Gold for 1 target unit only if reachable via higher qty
      estimatedGold[comp.currency] = 0;
    } else {
      estimatedGold[comp.currency] = 0;
    }
  }

  const recommendedCurrency = advice.bestCurrency;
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

  return {
    quantity,
    exalted,
    chaos,
    divine,
    estimatedGold,
    recommendedCurrency,
    recommendedGold,
    accumulateWarning,
  };
}
