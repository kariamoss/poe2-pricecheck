import type {
  CoreCurrencyId,
  CurrencyRatesSnapshot,
  CurrencySparkline,
  ExchangeCatalogEntry,
} from '../data/currency-rates.js';
import {
  DEFAULT_CORE_LOCALE,
  getLiquidityLabel,
  type CoreLocale,
  type LiquidityLabel,
} from '../i18n.js';
import {
  DEFAULT_GOLD_FEE_CONFIG,
  computeDelta7dVsDivine,
  formatExchangeRatio,
  type ExchangeLiquidityLevel,
  type GoldFeeConfig,
} from './currency-advisor.js';
import {
  EXCHANGE_PIVOT_CURRENCIES,
  getExchangePairStats,
  resolveCanonicalExchangeId,
  type CurrencyExchangeSnapshot,
  type ExchangePairStats,
} from './currency-exchange-client.js';
import { resolveCurrencyPrior } from './currency-priors.js';

export type ExchangeBudgetFilter = 'all' | 'small' | 'medium' | 'endgame' | 'erosion';
export type ExchangeQtySide = 'have' | 'want';

export interface RouteHop {
  fromId: string;
  toId: string;
  rate: number;
  goldCost: number;
  liquidity: ExchangeLiquidityLevel;
  source: 'ggg-cdn' | 'poe.ninja';
  spreadPct?: number;
}

export interface ExchangeRouteStep {
  index: 1 | 2;
  label: string;
  haveId: string;
  haveName: string;
  haveQty: number;
  wantId: string;
  wantName: string;
  wantQty: number;
  unitRate: number;
  goldCost: number;
}

export interface ExchangeRoute {
  id: string;
  label: string;
  hops: RouteHop[];
  steps: ExchangeRouteStep[];
  pivot?: CoreCurrencyId;
  /** Which side the user's entered quantity applies to */
  qtySide: ExchangeQtySide;
  /** False when step 1 cannot purchase at least 1 whole unit of the pivot currency (qtySide: 'have') */
  feasible: boolean;
  /** Minimum input amount required when a 2-hop route is infeasible */
  minRequiredHave?: number;
  /** Input units left unspent after flooring to whole integer units */
  leftoverHave?: number;
  /** Whole input units actually spent in step 1 (e.g. `7` when selling `8` with `1` left) */
  haveUsed?: number;
  /** Whole integer output units reachable in `qtySide: 'have'` */
  wantInt?: number;
  /** Integer input cost in `haveId` required in `qtySide: 'want'` */
  estimatedHaveCost?: number;
  /** Exact continuous input cost in `haveId` for comparing route rates in `qtySide: 'want'` */
  exactHaveCost?: number;
  /** Extra `wantId` units obtained when rounding an intermediate pivot up in `qtySide: 'want'` */
  surplusWant?: number;
  /** True when a 2-hop route in `qtySide: 'want'` forces >1.5x Direct cost or >50% surplus */
  hasExcessSurplus?: boolean;
  /** Minimum input quantity required for the 2-hop route when `hasExcessSurplus` is true */
  minViableHaveQty?: number;
  estimatedWantAmount: number;
  /**
   * Percentage delta vs Direct:
   * - `qtySide: 'have'`: positive = MORE `want` received (better)
   * - `qtySide: 'want'`: negative = LOWER cost in `have` (cheaper/better), positive = MORE expensive
   */
  deltaPctVsDirect: number;
  totalGoldCost: number;
  goldCostExalted: number;
  netValueExalted: number;
  minLiquidity: ExchangeLiquidityLevel;
  minLiquidityLabel: LiquidityLabel;
  source: 'ggg-cdn' | 'mixed' | 'poe.ninja';
  isDirect: boolean;
  isBest: boolean;
  goldWarning: boolean;
  /** True when route comparison fell back homogeneously to poe.ninja rates */
  isUniformNinjaFallback?: boolean;
  warningMessage?: string;
}

export interface CleanExchangeOrderSide {
  mode: 'direct' | 'limit';
  wantQty: number;
  haveQty: number;
  effectiveRate: number;
  havePerWant: number;
  formattedRatio: string;
  spreadPct?: number;
  /** Unspent `have` budget when `qtySide === 'have'` and `haveBudget > haveQty` */
  leftoverHave?: number;
  gainPctVsDirect: number;
  gainExaltedVsDirect: number;
  isConservativeFallback: boolean;
  /** True when requested `have` cannot buy 1 target unit (or requested `want` < 1 `have` unit) */
  belowOneUnitWarning?: boolean;
  /** Original requested quantity when `belowOneUnitWarning` is true */
  requestedHaveAmount?: number;
}

export interface CleanExchangeOrderResult {
  haveId: string;
  wantId: string;
  qtySide: ExchangeQtySide;
  requestedQty: number;
  direct: CleanExchangeOrderSide;
  limit: CleanExchangeOrderSide;
}

export interface BuildReadyOrderOptions {
  haveId: string;
  wantId: string;
  qty: number;
  qtySide: ExchangeQtySide;
  rates: CurrencyRatesSnapshot;
  exchangeSnapshot?: CurrencyExchangeSnapshot | undefined;
  goldConfig?: Partial<GoldFeeConfig> | undefined;
  /** Optional explicit limit discount/improvement ratio (e.g. 0.06 for 6%) */
  targetLimitPct?: number | undefined;
}

export interface StoreOfValueRankEntry {
  id: string;
  name: string;
  category: string;
  unitExalted: number;
  unitDivine: number;
  delta7dVsDiv: number | null;
  sparklineSeries: number[];
  rawSparkline?: CurrencySparkline;
  liquidity: ExchangeLiquidityLevel;
  liquidityLabel: LiquidityLabel;
  verdictShort: string;
  priorProfile: string;
  score: number;
  volumePrimaryValue?: number;
  icon?: string;
}

export interface SpreadOpportunityEntry {
  id: string;
  name: string;
  category: string;
  quoteCurrency: CoreCurrencyId;
  quoteShort: 'ex' | 'chaos' | 'div';
  spreadPct: number;
  vwapRatio: number;
  formattedVwap: string;
  /** True when `lowestRatio < 0.70 * vwapRatio` (likely a lowball wick at bottom of book) */
  isLowballWick: boolean;
  /** Penalized ranking score used to keep realistic opportunities above lowball wicks */
  sortScore: number;
  lowestRatio: number;
  highestRatio: number;
  formattedLow: string;
  formattedHigh: string;
  liquidity: ExchangeLiquidityLevel;
  liquidityLabel: LiquidityLabel;
  hourlyValueEx: number;
  quoteVolume: number;
  baseVolume: number;
  unitExalted: number;
  icon?: string;
}

const LIQUIDITY_RANK: Record<ExchangeLiquidityLevel, number> = {
  low: 0,
  medium: 1,
  high: 2,
};

const PIVOT_SHORT: Record<CoreCurrencyId, 'ex' | 'chaos' | 'div'> = {
  exalted: 'ex',
  chaos: 'chaos',
  divine: 'div',
};

const PIVOT_NAME: Record<CoreCurrencyId, string> = {
  exalted: 'Exalt',
  chaos: 'Chaos',
  divine: 'Divine',
};

function isPivot(id: string): id is CoreCurrencyId {
  return id === 'exalted' || id === 'chaos' || id === 'divine';
}

function roundTo(val: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round((val + Number.EPSILON) * f) / f;
}

function normalizeGoldConfig(override?: Partial<GoldFeeConfig>): GoldFeeConfig {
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

function resolveItemValueInExalted(
  id: string,
  rates: CurrencyRatesSnapshot,
): number | undefined {
  const key = resolveCanonicalExchangeId(id);
  const rawKey = id.trim().toLowerCase();
  if (key === 'exalted') return 1;
  if (key === 'chaos') return rates.chaosInExalted > 0 ? rates.chaosInExalted : 6;
  if (key === 'divine') return rates.divineInExalted > 0 ? rates.divineInExalted : 150;
  const cat = rates.exchangeCatalog?.[key] ?? rates.exchangeCatalog?.[rawKey];
  if (cat && Number.isFinite(cat.valueInExalted) && cat.valueInExalted > 0) {
    return cat.valueInExalted;
  }
  const rate = rates.ratesInExalted[key] ?? rates.ratesInExalted[rawKey];
  if (typeof rate === 'number' && Number.isFinite(rate) && rate > 0) {
    return rate;
  }
  return undefined;
}

function itemLiquidityFromCatalog(
  id: string,
  rates: CurrencyRatesSnapshot,
  pair?: ExchangePairStats,
): ExchangeLiquidityLevel {
  const key = resolveCanonicalExchangeId(id);
  if (isPivot(key)) {
    return 'high';
  }
  const cat = rates.exchangeCatalog?.[key] ?? rates.exchangeCatalog?.[id.trim().toLowerCase()];
  if (cat?.volumePrimaryValue !== undefined && Number.isFinite(cat.volumePrimaryValue)) {
    if (cat.volumePrimaryValue >= 50) return 'high';
    if (cat.volumePrimaryValue >= 5) return 'medium';
    return 'low';
  }
  if (pair && rates.divineInExalted > 0) {
    const qInEx = resolveItemValueInExalted(pair.quoteId, rates) ?? 1;
    const hourlyDiv = (pair.quoteVolume * qInEx) / rates.divineInExalted;
    if (hourlyDiv >= 10) return 'high';
    if (hourlyDiv >= 1) return 'medium';
    return 'low';
  }
  return 'medium';
}

interface ValidatedGggPair {
  valid: boolean;
  rateQuotePerBase: number;
  spreadPct: number;
  spreadLow: number;
  spreadHigh: number;
  hasReliableSpread: boolean;
  /** True when BOTH raw lowestRatio and highestRatio sit within ±45% of reference */
  hasCleanBounds: boolean;
  liquidity: ExchangeLiquidityLevel;
  hourlyValueEx: number;
}

function validateGggPair(
  pair: ExchangePairStats | undefined,
  baseId: string,
  rates: CurrencyRatesSnapshot,
  goldConfig: GoldFeeConfig,
): ValidatedGggPair | null {
  if (!pair || pair.lowestRatio <= 0 || pair.highestRatio <= 0) {
    return null;
  }
  const baseEx = resolveItemValueInExalted(baseId, rates);
  const quoteEx = resolveItemValueInExalted(pair.quoteId, rates);
  if (!baseEx || !quoteEx) {
    return null;
  }
  const mid = (pair.lowestRatio + pair.highestRatio) / 2;
  const rate =
    pair.vwapRatio !== undefined && Number.isFinite(pair.vwapRatio) && pair.vwapRatio > 0
      ? pair.vwapRatio
      : mid;
  const impliedEx = rate * quoteEx;
  const dev = Math.abs(impliedEx - baseEx) / baseEx;
  const hourlyValueEx = pair.quoteVolume * quoteEx;
  const minQuoteVol = goldConfig.minHourlyQuoteVolume[pair.quoteId];
  if (
    pair.baseVolume <= 0 ||
    pair.quoteVolume < 2 ||
    hourlyValueEx < 10 ||
    dev > 0.45
  ) {
    return null;
  }

  // Evaluate raw spread bounds individually so a single fat-finger wick (e.g. 100 ex/div
  // inside a 5.6M exalt/h market averaging 309.8 ex/div) does NOT discard the entire market.
  const lowDevVsRate = Math.abs(pair.lowestRatio - rate) / rate;
  const highDevVsRate = Math.abs(pair.highestRatio - rate) / rate;
  const isLowCredible = lowDevVsRate <= 0.45;
  const isHighCredible = highDevVsRate <= 0.45;
  const hasCleanBounds = isLowCredible && isHighCredible;

  const spreadLow = isLowCredible ? pair.lowestRatio : Math.min(rate, isHighCredible ? pair.highestRatio : rate);
  const spreadHigh = isHighCredible ? pair.highestRatio : Math.max(rate, isLowCredible ? pair.lowestRatio : rate);
  const hasReliableSpread = spreadHigh > spreadLow && (isLowCredible || isHighCredible);

  // Bounded spread `(high - low) / high * 100` (consistent, never explodes > 100%)
  const spreadPct =
    hasReliableSpread && spreadHigh > 0
      ? Math.max(0, ((spreadHigh - spreadLow) / spreadHigh) * 100)
      : 0;
  let liquidity: ExchangeLiquidityLevel = itemLiquidityFromCatalog(baseId, rates, pair);
  if (pair.quoteVolume < minQuoteVol) {
    liquidity = 'low';
  } else if (hourlyValueEx >= rates.divineInExalted * 10) {
    liquidity = 'high';
  }
  return {
    valid: true,
    rateQuotePerBase: rate,
    spreadPct,
    spreadLow,
    spreadHigh,
    hasReliableSpread,
    hasCleanBounds,
    liquidity,
    hourlyValueEx,
  };
}

function computeHopGold(toId: string, receivedQty: number, goldConfig: GoldFeeConfig): number {
  const feeUnit = isPivot(toId) ? goldConfig[toId] : goldConfig.exalted;
  if (receivedQty <= 0) return 0;
  const units = Math.max(1, Math.floor(receivedQty));
  return units * feeUnit;
}

function evaluateSingleHop(
  fromId: string,
  toId: string,
  rates: CurrencyRatesSnapshot,
  exchangeSnapshot: CurrencyExchangeSnapshot | undefined,
  goldConfig: GoldFeeConfig,
): { rate: number; liquidity: ExchangeLiquidityLevel; source: 'ggg-cdn' | 'poe.ninja'; spreadPct?: number } | null {
  const fromEx = resolveItemValueInExalted(fromId, rates);
  const toEx = resolveItemValueInExalted(toId, rates);
  if (!fromEx || !toEx) {
    return null;
  }

  // Case 1: direct GGG pair where `toId` is a pivot currency
  if (isPivot(toId)) {
    const pair = getExchangePairStats(exchangeSnapshot, fromId, toId);
    const v = validateGggPair(pair, fromId, rates, goldConfig);
    if (v) {
      return {
        rate: v.rateQuotePerBase,
        liquidity: v.liquidity,
        source: 'ggg-cdn',
        spreadPct: v.spreadPct,
      };
    }
  }

  // Case 2: inverse GGG pair where `fromId` is a pivot currency
  if (isPivot(fromId)) {
    const revPair = getExchangePairStats(exchangeSnapshot, toId, fromId);
    const v = validateGggPair(revPair, toId, rates, goldConfig);
    if (v && v.rateQuotePerBase > 0) {
      return {
        rate: 1 / v.rateQuotePerBase,
        liquidity: v.liquidity,
        source: 'ggg-cdn',
        spreadPct: v.spreadPct,
      };
    }
  }

  // Fallback to poe.ninja reference cross-rate
  const liqFrom = itemLiquidityFromCatalog(fromId, rates);
  const liqTo = itemLiquidityFromCatalog(toId, rates);
  const minLiq = LIQUIDITY_RANK[liqFrom] <= LIQUIDITY_RANK[liqTo] ? liqFrom : liqTo;
  return {
    rate: fromEx / toEx,
    liquidity: minLiq,
    source: 'poe.ninja',
  };
}

function minLiquidityOf(a: ExchangeLiquidityLevel, b: ExchangeLiquidityLevel): ExchangeLiquidityLevel {
  return LIQUIDITY_RANK[a] <= LIQUIDITY_RANK[b] ? a : b;
}

function shortStepName(id: string, rates: CurrencyRatesSnapshot): string {
  if (id === 'exalted') return 'ex';
  if (id === 'chaos') return 'chaos';
  if (id === 'divine') return 'div';
  if (id === 'annul') return 'Annul';
  return rates.exchangeCatalog?.[id]?.name ?? id;
}

export interface WholeStepOrder {
  wantInt: number;
  haveUsed: number;
  leftoverHave: number;
}

/**
 * Single canonical whole-unit step calculator used across Direct routes, 2-hop route Step 1,
 * `buildReadyOrder`, and currency comparisons so `haveUsed` and `leftoverHave` NEVER disagree
 * (e.g. `8 Preserved Cranium` at `3.04 : 1 div` always yields `wantInt = 2`, `haveUsed = 7`, `leftoverHave = 1`).
 */
export function computeWholeStepOrder(
  rawHaveBudget: number,
  rateWantPerHave: number,
): WholeStepOrder {
  const haveBudget = Math.max(0, Math.floor(rawHaveBudget));
  if (!Number.isFinite(rateWantPerHave) || rateWantPerHave <= 0 || haveBudget < 1) {
    return { wantInt: 0, haveUsed: 0, leftoverHave: haveBudget };
  }
  const rawWant = haveBudget * rateWantPerHave;
  if (rawWant < 1 - 1e-9) {
    return { wantInt: 0, haveUsed: 0, leftoverHave: haveBudget };
  }
  if (rateWantPerHave < 1) {
    let wantInt = Math.max(1, Math.floor(rawWant + 1e-9));
    let haveUsed = Math.max(1, Math.ceil(wantInt / rateWantPerHave - 1e-9));
    if (haveUsed > haveBudget && wantInt > 1) {
      wantInt -= 1;
      haveUsed = Math.max(1, Math.ceil(wantInt / rateWantPerHave - 1e-9));
    } else if (haveUsed > haveBudget) {
      haveUsed = haveBudget;
    }
    return { wantInt, haveUsed, leftoverHave: Math.max(0, haveBudget - haveUsed) };
  }
  const wantInt = Math.max(1, Math.floor(rawWant + 1e-9));
  return { wantInt, haveUsed: haveBudget, leftoverHave: 0 };
}

export interface ExchangePairInputState {
  wantId: string;
  haveId: string;
  qty: number;
  qtySide: ExchangeQtySide;
}

/**
 * Normalize an auto-calculated opposite quantity before adopting it as the active input:
 * - values >= 1 round to the nearest integer (>= 1), matching PoE2 Exchange whole-unit entries,
 * - values in (0, 1) keep up to 2 clean decimals instead of jumping up to 1.
 */
export function normalizeOppositeQtyValue(rawValue: number | string): number | null {
  const cleaned =
    typeof rawValue === 'number'
      ? rawValue
      : Number.parseFloat(rawValue.replace(/[^\d.,]/g, '').replace(',', '.'));
  if (!Number.isFinite(cleaned) || cleaned <= 0) {
    return null;
  }
  if (cleaned >= 1) {
    return Math.max(1, Math.round(cleaned));
  }
  const rounded = Math.round(cleaned * 100) / 100;
  return rounded > 0 ? rounded : 0.01;
}

/**
 * Pure symmetric transition when focusing/clicking the opposite quantity input:
 * adopts the currently displayed opposite value as the new active `qty` before switching `qtySide`,
 * guaranteeing that clicking back and forth between I Want and I Have never jumps trade volume.
 */
export function activateOppositeQtySide(
  state: ExchangePairInputState,
  targetSide: ExchangeQtySide,
  displayedOppositeValue: number | string,
): ExchangePairInputState {
  if (state.qtySide === targetSide) {
    return state;
  }
  const adopted = normalizeOppositeQtyValue(displayedOppositeValue);
  return {
    ...state,
    qtySide: targetSide,
    qty: adopted ?? state.qty,
  };
}

/**
 * Pure swap transition: swaps `wantId <-> haveId` and flips `qtySide` so the entered
 * quantity and active lock remain attached to the exact same currency.
 */
export function swapExchangePair(state: ExchangePairInputState): ExchangePairInputState {
  return {
    wantId: state.haveId,
    haveId: state.wantId,
    qty: state.qty,
    qtySide: state.qtySide === 'want' ? 'have' : 'want',
  };
}

/**
 * Return the smart default quantity & side when switching pairs manually:
 * if `want` is worth much more than `have` (ratio > 5), switch to `qtySide: 'want', qty: 1`
 * instead of showing useless fractions like `1 ex -> 0.0013 Perfect Exalt`.
 */
export function resolveSmartDefaultPairState(
  rawHaveId: string,
  rawWantId: string,
  rates: CurrencyRatesSnapshot,
): { qtySide: ExchangeQtySide; qty: number } {
  const haveEx = resolveItemValueInExalted(rawHaveId, rates) ?? 1;
  const wantEx = resolveItemValueInExalted(rawWantId, rates) ?? 1;
  if (haveEx > 0 && wantEx / haveEx > 5) {
    return { qtySide: 'want', qty: 1 };
  }
  const divInEx = rates.divineInExalted > 0 ? rates.divineInExalted : 150;
  if (haveEx >= divInEx) return { qtySide: 'have', qty: 1 };
  if (haveEx >= 10) return { qtySide: 'have', qty: 10 };
  return { qtySide: 'have', qty: 100 };
}

/**
 * Determine which side of a pair holds the reference pivot currency (`Exalt` / `Chaos` / `Divine`):
 * - Selling an item (`have` is non-pivot, `want` is pivot): replace `want` side.
 * - Buying an item (`want` is non-pivot, `have` is pivot) or pivot-to-pivot: replace `have` side.
 */
export function resolvePivotReferenceSide(
  rawHaveId: string,
  rawWantId: string,
): 'want' | 'have' {
  const haveIsPivot = isPivot(resolveCanonicalExchangeId(rawHaveId));
  const wantIsPivot = isPivot(resolveCanonicalExchangeId(rawWantId));
  if (!haveIsPivot && wantIsPivot) {
    return 'want';
  }
  return 'have';
}

/**
 * Evaluate the direct route (`have -> want`) and 2-hop routes via `exalted`, `chaos`, `divine`.
 * Supports both directions via `qtySide`:
 * - `'have'` (default): maximize output in `wantId` for a given budget of `haveId`.
 * - `'want'`: minimize total cost in `haveId` to obtain exactly `rawAmount` of `wantId`.
 * Pure, instant (< 1 ms), zero network calls.
 */
export function findBestExchangeRoutes(
  rawHaveId: string,
  rawWantId: string,
  rawAmount: number,
  rates: CurrencyRatesSnapshot,
  exchangeSnapshot?: CurrencyExchangeSnapshot,
  goldConfigOverride?: Partial<GoldFeeConfig>,
  locale: CoreLocale = DEFAULT_CORE_LOCALE,
  qtySide: ExchangeQtySide = 'have',
): ExchangeRoute[] {
  const isFr = locale === 'fr';
  const haveId = resolveCanonicalExchangeId(rawHaveId);
  const wantId = resolveCanonicalExchangeId(rawWantId);
  const amount = Number.isFinite(rawAmount) && rawAmount > 0 ? rawAmount : 1;
  if (!haveId || !wantId || haveId === wantId) {
    return [];
  }
  const haveEx = resolveItemValueInExalted(haveId, rates);
  const wantEx = resolveItemValueInExalted(wantId, rates);
  if (!haveEx || !wantEx) {
    return [];
  }

  const goldConfig = normalizeGoldConfig(goldConfigOverride);
  const haveLabel = shortStepName(haveId, rates);
  const wantLabel = shortStepName(wantId, rates);

  // Evaluate each route independently on real GGG pairs so one missing hop never downgrades the rest.
  const rawDirectHop = evaluateSingleHop(haveId, wantId, rates, exchangeSnapshot, goldConfig);
  if (!rawDirectHop) {
    return [];
  }

  const rawTwoHops: Array<{
    pivot: CoreCurrencyId;
    hop1: NonNullable<ReturnType<typeof evaluateSingleHop>>;
    hop2: NonNullable<ReturnType<typeof evaluateSingleHop>>;
  }> = [];
  for (const pivot of EXCHANGE_PIVOT_CURRENCIES) {
    if (pivot === haveId || pivot === wantId) continue;
    const h1 = evaluateSingleHop(haveId, pivot, rates, exchangeSnapshot, goldConfig);
    const h2 = evaluateSingleHop(pivot, wantId, rates, exchangeSnapshot, goldConfig);
    if (h1 && h2) {
      rawTwoHops.push({ pivot, hop1: h1, hop2: h2 });
    }
  }

  const directIsGgg = rawDirectHop.source === 'ggg-cdn';
  const hasAnyFullGggTwoHop = rawTwoHops.some(
    (r) => r.hop1.source === 'ggg-cdn' && r.hop2.source === 'ggg-cdn',
  );
  const isUniformNinjaFallback = !directIsGgg && !hasAnyFullGggTwoHop;

  const routes: ExchangeRoute[] = [];

  if (qtySide === 'want') {
    // --- WANT-SIDE MODE: minimize total cost in `haveId` to acquire `amount` of `wantId` ---
    const directRate = directIsGgg ? rawDirectHop.rate : haveEx / wantEx;
    const directSource: 'ggg-cdn' | 'poe.ninja' = directIsGgg ? 'ggg-cdn' : 'poe.ninja';
    const exactDirectHave = amount / directRate;
    const directHaveQty = Math.max(1, Math.ceil(exactDirectHave - 1e-9));
    const directGold = computeHopGold(wantId, amount, goldConfig);
    const directGoldEx = (directGold / 1000) * goldConfig.goldValueInExaltedPer1000;
    const directNetCostEx = exactDirectHave * haveEx + directGoldEx;
    const directHop: RouteHop = {
      fromId: haveId,
      toId: wantId,
      rate: directRate,
      goldCost: directGold,
      liquidity: rawDirectHop.liquidity,
      source: directSource,
      ...(directIsGgg && rawDirectHop.spreadPct !== undefined
        ? { spreadPct: rawDirectHop.spreadPct }
        : {}),
    };
    const directWantStepQty =
      amount >= 1 ? Math.round(amount) : roundTo(amount, 2);

    routes.push({
      id: 'direct',
      label: 'Direct',
      hops: [directHop],
      steps: [
        {
          index: 1,
          label: 'Direct',
          haveId,
          haveName: haveLabel,
          haveQty: directHaveQty,
          wantId,
          wantName: wantLabel,
          wantQty: directWantStepQty,
          unitRate: directRate,
          goldCost: directGold,
        },
      ],
      qtySide: 'want',
      feasible: true,
      estimatedHaveCost: directHaveQty,
      exactHaveCost: exactDirectHave,
      estimatedWantAmount: amount,
      deltaPctVsDirect: 0,
      totalGoldCost: directGold,
      goldCostExalted: directGoldEx,
      netValueExalted: -directNetCostEx,
      minLiquidity: rawDirectHop.liquidity,
      minLiquidityLabel: getLiquidityLabel(rawDirectHop.liquidity, locale),
      source: directSource,
      isDirect: true,
      isBest: false,
      goldWarning: false,
      ...(isUniformNinjaFallback ? { isUniformNinjaFallback: true } : {}),
    });

    for (const { pivot, hop1: hop1Raw, hop2: hop2Raw } of rawTwoHops) {
      const pivotEx = resolveItemValueInExalted(pivot, rates)!;
      const isRouteGgg = hop1Raw.source === 'ggg-cdn' && hop2Raw.source === 'ggg-cdn';
      const rate1 = isRouteGgg ? hop1Raw.rate : haveEx / pivotEx;
      const rate2 = isRouteGgg ? hop2Raw.rate : pivotEx / wantEx;
      const routeSource: ExchangeRoute['source'] = isRouteGgg ? 'ggg-cdn' : 'poe.ninja';
      const minLiq = minLiquidityOf(hop1Raw.liquidity, hop2Raw.liquidity);
      const pivotLabel = shortStepName(pivot, rates);

      // Work backwards from desired `amount` of `wantId` with whole pivot units.
      const rawPivotNeeded = amount / rate2;
      const pivotQty = Math.max(1, Math.ceil(rawPivotNeeded - 1e-9));
      const haveQtyForStep1 = Math.max(1, Math.ceil(pivotQty / rate1 - 1e-9));
      const exactHaveCost = amount / (rate1 * rate2);
      const actualWantOut = pivotQty * rate2;
      const surplusWant =
        actualWantOut - amount >= 0.05 ? roundTo(actualWantOut - amount, 2) : undefined;
      const costOvershootRatio = directHaveQty > 0 ? haveQtyForStep1 / directHaveQty : 1;
      const surplusRatio = amount > 0 && surplusWant !== undefined ? surplusWant / amount : 0;
      const hasExcessSurplus = costOvershootRatio > 1.5 || surplusRatio > 0.5;

      const gold1 = computeHopGold(pivot, pivotQty, goldConfig);
      const gold2 = computeHopGold(wantId, actualWantOut, goldConfig);
      const totalGold = gold1 + gold2;
      const goldEx = (totalGold / 1000) * goldConfig.goldValueInExaltedPer1000;

      const canCompareAgainstDirect = isRouteGgg && directIsGgg && exactDirectHave > 0;
      const deltaPctVsDirect = canCompareAgainstDirect
        ? roundTo(((exactHaveCost - exactDirectHave) / exactDirectHave) * 100, 1)
        : 0;
      const netCostExalted = exactHaveCost * haveEx + goldEx;

      let goldWarning = false;
      let warningMessage: string | undefined;
      if (minLiq === 'low') {
        goldWarning = true;
        warningMessage = isFr
          ? `Pivot ${PIVOT_NAME[pivot]} peu liquide sur ce trajet.`
          : `Low liquidity on ${PIVOT_NAME[pivot]} pivot for this route.`;
      } else if (deltaPctVsDirect < 0 && netCostExalted > directNetCostEx) {
        goldWarning = true;
        warningMessage = isFr
          ? `Remise nominale ${deltaPctVsDirect.toFixed(1)}% annulée par le surcoût en Gold.`
          : `Nominal discount ${deltaPctVsDirect.toFixed(1)}% wiped out by extra Gold fee.`;
      }

      const hop1: RouteHop = {
        fromId: haveId,
        toId: pivot,
        rate: rate1,
        goldCost: gold1,
        liquidity: hop1Raw.liquidity,
        source: routeSource,
        ...(isRouteGgg && hop1Raw.spreadPct !== undefined ? { spreadPct: hop1Raw.spreadPct } : {}),
      };
      const hop2: RouteHop = {
        fromId: pivot,
        toId: wantId,
        rate: rate2,
        goldCost: gold2,
        liquidity: hop2Raw.liquidity,
        source: routeSource,
        ...(isRouteGgg && hop2Raw.spreadPct !== undefined ? { spreadPct: hop2Raw.spreadPct } : {}),
      };

      const step2WantQty =
        surplusWant !== undefined
          ? roundTo(actualWantOut, 2)
          : amount >= 1
            ? Math.round(amount)
            : roundTo(actualWantOut, 2);

      const steps: ExchangeRouteStep[] = [
        {
          index: 1,
          label: isFr ? 'Étape 1' : 'Step 1',
          haveId,
          haveName: haveLabel,
          haveQty: haveQtyForStep1,
          wantId: pivot,
          wantName: pivotLabel,
          wantQty: pivotQty,
          unitRate: rate1,
          goldCost: gold1,
        },
        {
          index: 2,
          label: isFr ? 'Étape 2' : 'Step 2',
          haveId: pivot,
          haveName: pivotLabel,
          haveQty: pivotQty,
          wantId,
          wantName: wantLabel,
          wantQty: step2WantQty,
          unitRate: rate2,
          goldCost: gold2,
        },
      ];

      routes.push({
        id: `via-${pivot}`,
        label: `Via ${PIVOT_NAME[pivot]}`,
        hops: [hop1, hop2],
        steps,
        pivot,
        qtySide: 'want',
        feasible: true,
        estimatedHaveCost: haveQtyForStep1,
        exactHaveCost,
        ...(surplusWant !== undefined ? { surplusWant } : {}),
        ...(hasExcessSurplus ? { hasExcessSurplus: true, minViableHaveQty: haveQtyForStep1 } : {}),
        estimatedWantAmount: actualWantOut,
        deltaPctVsDirect,
        totalGoldCost: totalGold,
        goldCostExalted: goldEx,
        netValueExalted: -netCostExalted,
        minLiquidity: minLiq,
        minLiquidityLabel: getLiquidityLabel(minLiq, locale),
        source: routeSource,
        isDirect: false,
        isBest: false,
        goldWarning,
        ...(isUniformNinjaFallback ? { isUniformNinjaFallback: true } : {}),
        ...(warningMessage ? { warningMessage } : {}),
      });
    }

    routes.sort((a, b) => {
      if (a.feasible !== b.feasible) return a.feasible ? -1 : 1;
      const aLiqOk = a.minLiquidity !== 'low';
      const bLiqOk = b.minLiquidity !== 'low';
      if (aLiqOk !== bLiqOk) return aLiqOk ? -1 : 1;
      // Never promote a huge-surplus 2-hop route over Direct / right-sized routes
      if (Boolean(a.hasExcessSurplus) !== Boolean(b.hasExcessSurplus)) {
        return a.hasExcessSurplus ? 1 : -1;
      }
      if (!isUniformNinjaFallback) {
        const aGgg = a.source === 'ggg-cdn';
        const bGgg = b.source === 'ggg-cdn';
        if (aGgg !== bGgg) return aGgg ? -1 : 1;
      }
      // `netValueExalted` is negated cost in want-mode, so higher = lower total cost!
      if (Math.abs(b.netValueExalted - a.netValueExalted) > 1e-6) {
        return b.netValueExalted - a.netValueExalted;
      }
      return a.hops.length - b.hops.length;
    });

    if (routes[0] && routes[0].feasible) {
      routes[0].isBest = true;
    }

    return routes;
  }

  // --- HAVE-SIDE MODE (default): maximize output in `wantId` for a given budget of `haveId` ---
  // 1. Direct route
  const directRate = directIsGgg ? rawDirectHop.rate : haveEx / wantEx;
  const directSource: 'ggg-cdn' | 'poe.ninja' = directIsGgg ? 'ggg-cdn' : 'poe.ninja';
  const directWhole = computeWholeStepOrder(amount, directRate);
  const directWantAmount = amount * directRate;
  const directWantInt = directWhole.wantInt;
  const directHaveUsed = directWhole.haveUsed > 0 ? directWhole.haveUsed : amount;
  const directLeftover = directWhole.wantInt > 0 ? directWhole.leftoverHave : 0;
  const directGold = computeHopGold(wantId, directWantAmount, goldConfig);
  const directGoldEx = (directGold / 1000) * goldConfig.goldValueInExaltedPer1000;
  const directHop: RouteHop = {
    fromId: haveId,
    toId: wantId,
    rate: directRate,
    goldCost: directGold,
    liquidity: rawDirectHop.liquidity,
    source: directSource,
    ...(directIsGgg && rawDirectHop.spreadPct !== undefined
      ? { spreadPct: rawDirectHop.spreadPct }
      : {}),
  };

  routes.push({
    id: 'direct',
    label: 'Direct',
    hops: [directHop],
    steps: [
      {
        index: 1,
        label: 'Direct',
        haveId,
        haveName: haveLabel,
        haveQty: directHaveUsed,
        wantId,
        wantName: wantLabel,
        wantQty: directWantAmount >= 1 ? directWantInt : roundTo(directWantAmount, 2),
        unitRate: directRate,
        goldCost: directGold,
      },
    ],
    qtySide: 'have',
    feasible: true,
    wantInt: directWantInt,
    haveUsed: directHaveUsed,
    ...(directLeftover >= 1 ? { leftoverHave: directLeftover } : {}),
    estimatedWantAmount: directWantAmount,
    deltaPctVsDirect: 0,
    totalGoldCost: directGold,
    goldCostExalted: directGoldEx,
    netValueExalted: directWantAmount * wantEx - directGoldEx,
    minLiquidity: rawDirectHop.liquidity,
    minLiquidityLabel: getLiquidityLabel(rawDirectHop.liquidity, locale),
    source: directSource,
    isDirect: true,
    isBest: false,
    goldWarning: false,
    ...(isUniformNinjaFallback ? { isUniformNinjaFallback: true } : {}),
  });

  // 2. Two-hop routes through liquid pivot currencies
  for (const { pivot, hop1: hop1Raw, hop2: hop2Raw } of rawTwoHops) {
    const pivotEx = resolveItemValueInExalted(pivot, rates)!;
    const isRouteGgg = hop1Raw.source === 'ggg-cdn' && hop2Raw.source === 'ggg-cdn';
    const rate1 = isRouteGgg ? hop1Raw.rate : haveEx / pivotEx;
    const rate2 = isRouteGgg ? hop2Raw.rate : pivotEx / wantEx;
    const routeSource: ExchangeRoute['source'] = isRouteGgg ? 'ggg-cdn' : 'poe.ninja';
    const minLiq = minLiquidityOf(hop1Raw.liquidity, hop2Raw.liquidity);
    const pivotLabel = shortStepName(pivot, rates);

    // PoE2 Currency Exchange only trades whole integer quantities: use canonical step-1 helper
    // so `haveUsed` and `leftoverHave` match Direct and `buildReadyOrder` identically.
    const step1Whole = computeWholeStepOrder(amount, rate1);
    const pivotQty = step1Whole.wantInt;
    if (pivotQty < 1) {
      const minRequiredHave = Math.max(1, Math.ceil(1 / rate1));
      const hop1: RouteHop = {
        fromId: haveId,
        toId: pivot,
        rate: rate1,
        goldCost: 0,
        liquidity: hop1Raw.liquidity,
        source: routeSource,
        ...(isRouteGgg && hop1Raw.spreadPct !== undefined ? { spreadPct: hop1Raw.spreadPct } : {}),
      };
      const hop2: RouteHop = {
        fromId: pivot,
        toId: wantId,
        rate: rate2,
        goldCost: 0,
        liquidity: hop2Raw.liquidity,
        source: routeSource,
        ...(isRouteGgg && hop2Raw.spreadPct !== undefined ? { spreadPct: hop2Raw.spreadPct } : {}),
      };
      routes.push({
        id: `via-${pivot}`,
        label: `Via ${PIVOT_NAME[pivot]}`,
        hops: [hop1, hop2],
        steps: [],
        pivot,
        qtySide: 'have',
        feasible: false,
        minRequiredHave,
        estimatedWantAmount: 0,
        deltaPctVsDirect: 0,
        totalGoldCost: 0,
        goldCostExalted: 0,
        netValueExalted: Number.NEGATIVE_INFINITY,
        minLiquidity: minLiq,
        minLiquidityLabel: getLiquidityLabel(minLiq, locale),
        source: routeSource,
        isDirect: false,
        isBest: false,
        goldWarning: false,
        ...(isUniformNinjaFallback ? { isUniformNinjaFallback: true } : {}),
        warningMessage: isFr
          ? `Min. ${minRequiredHave} ${haveLabel} pour passer par 1 ${PIVOT_NAME[pivot]}`
          : `Min. ${minRequiredHave} ${haveLabel} to route through 1 ${PIVOT_NAME[pivot]}`,
      });
      continue;
    }

    const step1HaveUsed = step1Whole.haveUsed;
    const leftoverHave = step1Whole.leftoverHave >= 1 ? step1Whole.leftoverHave : undefined;
    const finalWantAmount = pivotQty * rate2;
    const finalWantInt = Math.floor(finalWantAmount + 1e-9);
    const gold1 = computeHopGold(pivot, pivotQty, goldConfig);
    const gold2 = computeHopGold(wantId, finalWantAmount, goldConfig);
    const totalGold = gold1 + gold2;
    const goldEx = (totalGold / 1000) * goldConfig.goldValueInExaltedPer1000;

    // Compare at EQUAL actually-sold quantity so unspent units left in stash are NEVER counted as a loss!
    const directWantForUsed = step1HaveUsed * directRate;
    const canCompareAgainstDirect = isRouteGgg && directIsGgg && directWantForUsed > 0;
    const deltaPctVsDirect = canCompareAgainstDirect
      ? roundTo(((finalWantAmount - directWantForUsed) / directWantForUsed) * 100, 1)
      : 0;
    const leftoverValueEx =
      step1Whole.leftoverHave > 0
        ? step1Whole.leftoverHave * (directIsGgg ? directRate * wantEx : haveEx)
        : 0;
    const netValueExalted = finalWantAmount * wantEx + leftoverValueEx - goldEx;
    const directNetEx = directWantAmount * wantEx - directGoldEx;

    let goldWarning = false;
    let warningMessage: string | undefined;
    if (minLiq === 'low') {
      goldWarning = true;
      warningMessage = isFr
        ? `Pivot ${PIVOT_NAME[pivot]} peu liquide sur ce trajet.`
        : `Low liquidity on ${PIVOT_NAME[pivot]} pivot for this route.`;
    } else if (deltaPctVsDirect > 0 && netValueExalted < directNetEx) {
      goldWarning = true;
      warningMessage = isFr
        ? `Gain nominal +${deltaPctVsDirect.toFixed(1)}% annulé par le surcoût en Gold.`
        : `Nominal gain +${deltaPctVsDirect.toFixed(1)}% wiped out by extra Gold fee.`;
    }

    const hop1: RouteHop = {
      fromId: haveId,
      toId: pivot,
      rate: rate1,
      goldCost: gold1,
      liquidity: hop1Raw.liquidity,
      source: routeSource,
      ...(isRouteGgg && hop1Raw.spreadPct !== undefined ? { spreadPct: hop1Raw.spreadPct } : {}),
    };
    const hop2: RouteHop = {
      fromId: pivot,
      toId: wantId,
      rate: rate2,
      goldCost: gold2,
      liquidity: hop2Raw.liquidity,
      source: routeSource,
      ...(isRouteGgg && hop2Raw.spreadPct !== undefined ? { spreadPct: hop2Raw.spreadPct } : {}),
    };

    const step2WantQty =
      finalWantAmount >= 1 ? finalWantInt : roundTo(finalWantAmount, 2);

    const steps: ExchangeRouteStep[] = [
      {
        index: 1,
        label: isFr ? 'Étape 1' : 'Step 1',
        haveId,
        haveName: haveLabel,
        haveQty: step1HaveUsed,
        wantId: pivot,
        wantName: pivotLabel,
        wantQty: pivotQty,
        unitRate: rate1,
        goldCost: gold1,
      },
      {
        index: 2,
        label: isFr ? 'Étape 2' : 'Step 2',
        haveId: pivot,
        haveName: pivotLabel,
        haveQty: pivotQty,
        wantId,
        wantName: wantLabel,
        wantQty: step2WantQty,
        unitRate: rate2,
        goldCost: gold2,
      },
    ];

    routes.push({
      id: `via-${pivot}`,
      label: `Via ${PIVOT_NAME[pivot]}`,
      hops: [hop1, hop2],
      steps,
      pivot,
      qtySide: 'have',
      feasible: true,
      haveUsed: step1HaveUsed,
      wantInt: finalWantInt,
      ...(leftoverHave !== undefined ? { leftoverHave } : {}),
      estimatedWantAmount: finalWantAmount,
      deltaPctVsDirect,
      totalGoldCost: totalGold,
      goldCostExalted: goldEx,
      netValueExalted,
      minLiquidity: minLiq,
      minLiquidityLabel: getLiquidityLabel(minLiq, locale),
      source: routeSource,
      isDirect: false,
      isBest: false,
      goldWarning,
      ...(isUniformNinjaFallback ? { isUniformNinjaFallback: true } : {}),
      ...(warningMessage ? { warningMessage } : {}),
    });
  }

  // Sort: feasible routes first, then >= medium liquidity, then real GGG-backed routes over
  // unverified fallbacks, then highest net value after Gold, then direct preferred on tie.
  routes.sort((a, b) => {
    if (a.feasible !== b.feasible) return a.feasible ? -1 : 1;
    const aLiqOk = a.minLiquidity !== 'low';
    const bLiqOk = b.minLiquidity !== 'low';
    if (aLiqOk !== bLiqOk) return aLiqOk ? -1 : 1;
    if (!isUniformNinjaFallback) {
      const aGgg = a.source === 'ggg-cdn';
      const bGgg = b.source === 'ggg-cdn';
      if (aGgg !== bGgg) return aGgg ? -1 : 1;
    }
    if (Math.abs(b.netValueExalted - a.netValueExalted) > 1e-6) {
      return b.netValueExalted - a.netValueExalted;
    }
    return a.hops.length - b.hops.length;
  });

  if (routes[0] && routes[0].feasible) {
    routes[0].isBest = true;
  }

  return routes;
}

function approximateCleanIntegerPair(
  targetWantPerHave: number,
  baseHaveQty: number,
): { wantQty: number; haveQty: number; belowOneUnitWarning: boolean } {
  if (!Number.isFinite(targetWantPerHave) || targetWantPerHave <= 0 || baseHaveQty <= 0) {
    return { wantQty: 1, haveQty: 1, belowOneUnitWarning: false };
  }

  const rawWantExact = baseHaveQty * targetWantPerHave;

  // If the requested amount cannot even buy 1 target unit, show the exact minimum for 1 unit
  // instead of silently multiplying the user's quantity by 20x.
  if (rawWantExact < 1 - 1e-9) {
    return {
      wantQty: 1,
      haveQty: Math.max(1, Math.ceil(1 / targetWantPerHave)),
      belowOneUnitWarning: true,
    };
  }

  // Strictly respect the user's budget: never propose haveQty > floor(baseHaveQty) when >= 1 unit is reachable.
  const maxHave = Math.max(1, Math.floor(baseHaveQty));
  const baseWant = Math.max(1, Math.round(maxHave * targetWantPerHave));
  const baseErr = Math.abs(baseWant / maxHave - targetWantPerHave) / targetWantPerHave;

  // Keep the user's exact quantity whenever rounding error is <= 2%.
  if (baseErr <= 0.02) {
    return { wantQty: baseWant, haveQty: maxHave, belowOneUnitWarning: false };
  }

  // Only allow a gentle downward adjustment within [90%..100%] of the budget if it sharply improves precision.
  const minHave = Math.max(1, Math.floor(maxHave * 0.9));
  let best = { wantQty: baseWant, haveQty: maxHave, err: baseErr };

  for (let h = minHave; h <= maxHave; h++) {
    const w = Math.max(1, Math.round(h * targetWantPerHave));
    const err = Math.abs(w / h - targetWantPerHave) / targetWantPerHave;
    if (err < best.err - 0.002 && (err <= 0.005 || err <= baseErr * 0.5)) {
      best = { wantQty: w, haveQty: h, err };
    }
  }

  return { wantQty: best.wantQty, haveQty: best.haveQty, belowOneUnitWarning: false };
}

/**
 * Pure integer order generator for PoE2's Currency Exchange ("Ordre prêt à saisir").
 * Prevents overpaying when `haveBudget` buys a whole number of expensive `want` units:
 * e.g. `1000 ex` against `Perfect Exalted Orb` at `747 ex/u` ALWAYS produces
 * `Direct: want 1 / have 747 (253 left)` and `Limit: want 1 / have 702 (298 left)` — never `1 : 1000`.
 */
export function buildReadyOrder(
  options: BuildReadyOrderOptions,
): CleanExchangeOrderResult | null {
  const haveId = resolveCanonicalExchangeId(options.haveId);
  const wantId = resolveCanonicalExchangeId(options.wantId);
  const qtySide: ExchangeQtySide = options.qtySide;
  const requestedQty = Number.isFinite(options.qty) && options.qty > 0 ? options.qty : 1;
  const rates = options.rates;
  const exchangeSnapshot = options.exchangeSnapshot;
  const goldConfig = normalizeGoldConfig(options.goldConfig);
  const wantEx = resolveItemValueInExalted(wantId, rates);
  if (!wantEx) {
    return null;
  }

  const hop = evaluateSingleHop(haveId, wantId, rates, exchangeSnapshot, goldConfig);
  if (!hop || hop.rate <= 0) {
    return null;
  }

  const directRate = hop.rate; // want per 1 have
  const havePerWant = 1 / directRate;

  // Determine spread & limit rate from GGG hourly stats when available
  let gggLimitHavePerWant: number | undefined;
  let isConservativeFallback = true;
  let spreadPct: number | undefined;

  if (isPivot(wantId)) {
    const p = getExchangePairStats(exchangeSnapshot, haveId, wantId);
    const v = validateGggPair(p, haveId, rates, goldConfig);
    if (v && v.hasReliableSpread && v.spreadHigh > v.spreadLow) {
      const limitWantPerHave = v.spreadLow + (v.spreadHigh - v.spreadLow) * 0.75;
      if (limitWantPerHave > directRate) {
        gggLimitHavePerWant = 1 / limitWantPerHave;
        spreadPct = roundTo(v.spreadPct, 1);
        isConservativeFallback = false;
      }
    }
  } else if (isPivot(haveId)) {
    const rev = getExchangePairStats(exchangeSnapshot, wantId, haveId);
    const v = validateGggPair(rev, wantId, rates, goldConfig);
    if (v && v.hasReliableSpread && v.spreadHigh > v.spreadLow && v.spreadLow > 0) {
      // Buying item with pivot -> want lowest item cost (havePerWant)
      const bestTargetItemCost = v.spreadLow + (v.spreadHigh - v.spreadLow) * 0.25;
      if (bestTargetItemCost < havePerWant) {
        gggLimitHavePerWant = bestTargetItemCost;
        spreadPct = roundTo(v.spreadPct, 1);
        isConservativeFallback = false;
      }
    }
  }

  const fmtQuote: CoreCurrencyId = isPivot(wantId) ? wantId : 'exalted';
  const formatPairLabel = (rate: number): string =>
    isPivot(wantId)
      ? formatExchangeRatio(rate, fmtQuote)
      : rate >= 1
        ? `${roundTo(rate, 2)} / u`
        : `${roundTo(1 / rate, 1)} : 1`;

  let directWantQty: number;
  let directHaveQty: number;
  let directLeftoverHave: number | undefined;
  let limitWantQty: number;
  let limitHaveQty: number;
  let limitLeftoverHave: number | undefined;
  let belowOneUnitWarning = false;

  if (qtySide === 'want') {
    const targetWant = Math.max(1, Math.round(requestedQty));
    const exactHaveNeeded = targetWant * havePerWant;
    const defaultTargetPct = options.targetLimitPct ?? 0.06;

    if (exactHaveNeeded < 1 - 1e-9) {
      // Requested `want` costs less than 1 `have` unit (e.g. 1 ex paid in Divine): show minimum 1 `have` unit
      belowOneUnitWarning = true;
      directHaveQty = 1;
      directWantQty = Math.max(1, Math.floor(1 / havePerWant + 1e-9));
      const targetRate =
        gggLimitHavePerWant !== undefined
          ? 1 / gggLimitHavePerWant
          : directRate * (1 + (options.targetLimitPct ?? 0.02));
      limitHaveQty = 1;
      limitWantQty = Math.max(directWantQty + 1, Math.round(targetRate));
    } else {
      directWantQty = targetWant;
      directHaveQty = Math.max(1, Math.ceil(exactHaveNeeded - 1e-9));

      limitWantQty = targetWant;
      if (gggLimitHavePerWant !== undefined) {
        limitHaveQty = Math.max(1, Math.round(targetWant * gggLimitHavePerWant));
      } else {
        limitHaveQty = Math.max(1, Math.round(exactHaveNeeded * (1 - defaultTargetPct)));
      }
      if (directHaveQty > 1 && limitHaveQty >= directHaveQty) {
        limitHaveQty = directHaveQty - 1;
      }
    }
  } else {
    // qtySide === 'have'
    const haveBudget = Math.max(1, Math.floor(requestedQty));
    const rawWantExact = haveBudget / havePerWant;

    if (rawWantExact < 1 - 1e-9) {
      // Budget too small for 1 whole unit: show explicit minimum required for 1 unit
      belowOneUnitWarning = true;
      directWantQty = 1;
      directHaveQty = Math.max(1, Math.ceil(havePerWant - 1e-9));
      const targetPct = options.targetLimitPct ?? 0.06;
      limitWantQty = 1;
      if (gggLimitHavePerWant !== undefined) {
        limitHaveQty = Math.max(1, Math.round(gggLimitHavePerWant));
      } else {
        limitHaveQty = Math.max(1, Math.round(havePerWant * (1 - targetPct)));
      }
      if (directHaveQty > 1 && limitHaveQty >= directHaveQty) {
        limitHaveQty = directHaveQty - 1;
      }
    } else if (havePerWant > 1) {
      // Reuse canonical `computeWholeStepOrder` so Direct, 2-hop Step 1, and Ready Order agree identically.
      const whole = computeWholeStepOrder(haveBudget, directRate);
      const wantInt = Math.max(1, whole.wantInt);
      const haveUsed = Math.max(1, whole.haveUsed);
      directWantQty = wantInt;
      directHaveQty = haveUsed;
      const leftover = Math.max(0, haveBudget - haveUsed);
      if (leftover > 0) {
        directLeftoverHave = leftover;
      }

      // Limit order applies targetPct to the REAL cost `wantInt * havePerWant` (NEVER to `haveBudget`!)
      const targetPct = options.targetLimitPct ?? 0.06;
      limitWantQty = wantInt;
      if (gggLimitHavePerWant !== undefined) {
        limitHaveQty = Math.max(1, Math.round(wantInt * gggLimitHavePerWant));
      } else {
        limitHaveQty = Math.max(1, Math.round(wantInt * havePerWant * (1 - targetPct)));
      }
      if (directHaveQty > 1 && limitHaveQty >= directHaveQty) {
        limitHaveQty = directHaveQty - 1;
      }
      const limitLeftover = haveBudget - limitHaveQty;
      if (limitLeftover > 0) {
        limitLeftoverHave = limitLeftover;
      }
    } else {
      // Selling expensive `have` for cheaper `want` (e.g. 1 div -> 301 ex)
      const directPair = approximateCleanIntegerPair(directRate, haveBudget);
      directWantQty = directPair.wantQty;
      directHaveQty = directPair.haveQty;
      const leftover = haveBudget - directHaveQty;
      if (leftover > 0) {
        directLeftoverHave = leftover;
      }

      const directEff = directWantQty / directHaveQty;
      const limitRate =
        gggLimitHavePerWant !== undefined
          ? 1 / gggLimitHavePerWant
          : directRate * (1 + (options.targetLimitPct ?? 0.02));
      let limitPair = approximateCleanIntegerPair(limitRate, haveBudget);
      let limitEff = limitPair.wantQty / limitPair.haveQty;

      if (!limitPair.belowOneUnitWarning && limitEff <= directEff && limitRate > directRate) {
        const minHave = Math.max(1, Math.floor(haveBudget * 0.9));
        let bestImproved: { wantQty: number; haveQty: number; diff: number } | null = null;
        for (let h = minHave; h <= haveBudget; h++) {
          for (const w of [Math.max(1, Math.floor(h * limitRate)), Math.max(1, Math.ceil(h * limitRate))]) {
            const eff = w / h;
            if (eff <= directEff + 1e-9) continue;
            const diff = Math.abs(eff - limitRate) / limitRate;
            if (!bestImproved || diff < bestImproved.diff) {
              bestImproved = { wantQty: w, haveQty: h, diff };
            }
          }
        }
        if (bestImproved && bestImproved.diff <= 0.06) {
          limitPair = {
            wantQty: bestImproved.wantQty,
            haveQty: bestImproved.haveQty,
            belowOneUnitWarning: false,
          };
          limitEff = limitPair.wantQty / limitPair.haveQty;
        }
      }
      limitWantQty = limitPair.wantQty;
      limitHaveQty = limitPair.haveQty;
      const limitLeftover = haveBudget - limitHaveQty;
      if (limitLeftover > 0) {
        limitLeftoverHave = limitLeftover;
      }
    }
  }

  const directEffRate = directWantQty / directHaveQty;
  const limitEffRate = limitWantQty / limitHaveQty;
  const gainPctVsDirect =
    directEffRate > 0 ? roundTo(((limitEffRate - directEffRate) / directEffRate) * 100, 1) : 0;
  const gainExaltedVsDirect =
    qtySide === 'want' || havePerWant > 1
      ? Math.max(0, (directHaveQty - limitHaveQty) * (resolveItemValueInExalted(haveId, rates) ?? 1))
      : Math.max(0, (limitEffRate - directEffRate) * requestedQty * wantEx);

  return {
    haveId,
    wantId,
    qtySide,
    requestedQty,
    direct: {
      mode: 'direct',
      wantQty: directWantQty,
      haveQty: directHaveQty,
      effectiveRate: directEffRate,
      havePerWant: directHaveQty / directWantQty,
      formattedRatio: formatPairLabel(directEffRate),
      ...(spreadPct !== undefined ? { spreadPct } : {}),
      ...(directLeftoverHave !== undefined ? { leftoverHave: directLeftoverHave } : {}),
      gainPctVsDirect: 0,
      gainExaltedVsDirect: 0,
      isConservativeFallback: false,
      ...(belowOneUnitWarning
        ? { belowOneUnitWarning: true, requestedHaveAmount: requestedQty }
        : {}),
    },
    limit: {
      mode: 'limit',
      wantQty: limitWantQty,
      haveQty: limitHaveQty,
      effectiveRate: limitEffRate,
      havePerWant: limitHaveQty / limitWantQty,
      formattedRatio: formatPairLabel(limitEffRate),
      ...(spreadPct !== undefined ? { spreadPct } : {}),
      ...(limitLeftoverHave !== undefined ? { leftoverHave: limitLeftoverHave } : {}),
      gainPctVsDirect,
      gainExaltedVsDirect: roundTo(gainExaltedVsDirect, 1),
      isConservativeFallback,
      ...(belowOneUnitWarning
        ? { belowOneUnitWarning: true, requestedHaveAmount: requestedQty }
        : {}),
    },
  };
}

/**
 * Compute clean integer `(wantQty, haveQty)` pairs ready to type into PoE2's Currency Exchange
 * for both Direct execution and a favorable Limit Order.
 */
export function computeCleanExchangeOrder(
  rawHaveId: string,
  rawWantId: string,
  rawHaveAmount: number,
  rates: CurrencyRatesSnapshot,
  exchangeSnapshot?: CurrencyExchangeSnapshot,
  goldConfigOverride?: Partial<GoldFeeConfig>,
  qtySide: ExchangeQtySide = 'have',
): CleanExchangeOrderResult | null {
  return buildReadyOrder({
    haveId: rawHaveId,
    wantId: rawWantId,
    qty: rawHaveAmount,
    qtySide,
    rates,
    ...(exchangeSnapshot ? { exchangeSnapshot } : {}),
    ...(goldConfigOverride ? { goldConfig: goldConfigOverride } : {}),
  });
}

function getUniqueCatalogEntries(rates: CurrencyRatesSnapshot): ExchangeCatalogEntry[] {
  const seen = new Set<string>();
  const list: ExchangeCatalogEntry[] = [];
  if (!rates.exchangeCatalog) {
    return list;
  }
  for (const entry of Object.values(rates.exchangeCatalog)) {
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    list.push(entry);
  }
  return list;
}

/**
 * Rank liquid Exchange currencies (`liquidity >= 'medium'`) as Store-of-Value picks
 * or early-erosion candidates (`budget === 'erosion'`).
 */
export function rankStoreOfValue(
  rates: CurrencyRatesSnapshot,
  options: {
    budget?: ExchangeBudgetFilter;
    limit?: number;
    locale?: CoreLocale;
  } = {},
): StoreOfValueRankEntry[] {
  const budget = options.budget ?? 'all';
  const limit = options.limit ?? 15;
  const locale: CoreLocale = options.locale ?? DEFAULT_CORE_LOCALE;
  const isFr = locale === 'fr';
  const divineInEx = rates.divineInExalted > 0 ? rates.divineInExalted : 150;
  const divineSpark =
    rates.exchangeCatalog?.['divine']?.sparkline ?? rates.sparklines?.['divine'];

  const items = getUniqueCatalogEntries(rates);
  const ranked: StoreOfValueRankEntry[] = [];

  for (const entry of items) {
    // Exclude intermediate leveling Uncut Gems (< Level 19): only Level 19-20 are real stores of value.
    if (
      entry.category === 'UncutGems' ||
      /^uncut\s+(skill|spirit|support)\s+gem\b/i.test(entry.name)
    ) {
      const lvlMatch = /(?:level|lvl)\s*(\d+)/i.exec(entry.name) ?? /-(\d+)$/.exec(entry.id);
      const lvl = lvlMatch?.[1] ? Number.parseInt(lvlMatch[1], 10) : 0;
      if (lvl > 0 && lvl < 19) {
        continue;
      }
    }

    const liq = itemLiquidityFromCatalog(entry.id, rates);
    if (liq === 'low') {
      continue;
    }

    const unitEx = entry.valueInExalted;
    const unitDiv = unitEx / divineInEx;
    const spark = entry.sparkline ?? rates.sparklines?.[entry.id];
    const trend = computeDelta7dVsDivine(entry.id, spark, divineSpark);
    const delta = trend.delta7dVsDiv;
    const prior = resolveCurrencyPrior(
      {
        id: entry.id,
        name: entry.name,
        category: entry.category,
        valueInDivine: unitDiv,
      },
      locale,
    );

    // Budget filtering
    if (budget === 'small' && unitDiv >= 1) continue;
    if (budget === 'medium' && (unitDiv < 1 || unitDiv >= 15)) continue;
    if (budget === 'endgame' && unitDiv < 15) continue;
    if (budget === 'erosion') {
      const isEroding =
        prior.profile === 'early_erosion' || (delta !== null && delta <= -10);
      if (!isEroding) continue;
    }

    const priorBaseScore =
      prior.profile === 'excellent_store'
        ? 45
        : prior.profile === 'good_store'
          ? 34
          : prior.profile === 'liquid_pivot'
            ? 24
            : prior.profile === 'meta_dependent'
              ? 12
              : -10;
    const deltaScore = delta !== null ? Math.max(-35, Math.min(40, delta * 1.1)) : 0;
    const liqBonus = liq === 'high' ? 12 : 4;

    let score: number;
    if (budget === 'erosion') {
      const erosionPrior = prior.profile === 'early_erosion' ? 35 : 10;
      const erosionDelta = delta !== null ? Math.max(-20, Math.min(50, -delta * 1.4)) : 0;
      score = roundTo(erosionPrior + erosionDelta + liqBonus, 1);
    } else {
      score = roundTo(priorBaseScore + deltaScore + liqBonus, 1);
    }

    let verdictShort = prior.label;
    if (delta !== null && trend.validPointsCount >= 6) {
      if (delta >= 8) verdictShort = isFr ? 'En hausse' : 'Rising';
      else if (delta <= -10) verdictShort = isFr ? 'En érosion' : 'Eroding';
      else if (prior.profile === 'excellent_store' || prior.profile === 'good_store') {
        verdictShort = isFr ? 'Confirmée' : 'Confirmed';
      } else verdictShort = 'Stable';
    }

    const row: StoreOfValueRankEntry = {
      id: entry.id,
      name: entry.name,
      category: entry.category,
      unitExalted: unitEx,
      unitDivine: unitDiv,
      delta7dVsDiv: delta,
      sparklineSeries:
        trend.relativeSeries.length >= 2
          ? trend.relativeSeries
          : spark?.data ?? [],
      liquidity: liq,
      liquidityLabel: getLiquidityLabel(liq, locale),
      verdictShort,
      priorProfile: prior.profile,
      score,
    };
    if (spark) row.rawSparkline = spark;
    if (entry.volumePrimaryValue !== undefined) row.volumePrimaryValue = entry.volumePrimaryValue;
    if (entry.icon) row.icon = entry.icon;
    ranked.push(row);
  }

  ranked.sort((a, b) => b.score - a.score);
  return ranked.slice(0, limit);
}

/**
 * Rank valid, liquid GGG hourly spread opportunities suitable for limit orders.
 * Reuses the V1 anti-outlier rules (`quoteVolume >= 2`, `hourlyValueEx >= 10`, deviation `<= 45%`).
 */
export function rankSpreadOpportunities(
  rates: CurrencyRatesSnapshot,
  exchangeSnapshot: CurrencyExchangeSnapshot | undefined,
  options: {
    limit?: number;
    minSpreadPct?: number;
    maxSpreadPct?: number;
    goldConfig?: Partial<GoldFeeConfig>;
    locale?: CoreLocale;
  } = {},
): SpreadOpportunityEntry[] {
  const locale: CoreLocale = options.locale ?? DEFAULT_CORE_LOCALE;
  if (!exchangeSnapshot || Object.keys(exchangeSnapshot.pairs).length === 0) {
    return [];
  }
  const limit = options.limit ?? 15;
  const minSpreadPct = options.minSpreadPct ?? 4;
  const maxSpreadPct = options.maxSpreadPct ?? 65;
  const goldConfig = normalizeGoldConfig(options.goldConfig);

  const byItem = new Map<string, SpreadOpportunityEntry>();

  for (const pair of Object.values(exchangeSnapshot.pairs)) {
    if (isPivot(pair.baseId) && pair.baseId === pair.quoteId) {
      continue;
    }
    const v = validateGggPair(pair, pair.baseId, rates, goldConfig);
    if (!v || v.liquidity === 'low' || !v.hasCleanBounds) {
      continue;
    }
    // Require serious hourly liquidity on both sides (reject 1-2 unit rounding artefacts like 1:1 vs 1:3)
    if (pair.baseVolume < 5 || (pair.quoteVolume < 10 && v.hourlyValueEx < 50)) {
      continue;
    }
    const unitEx = resolveItemValueInExalted(pair.baseId, rates);
    if (!unitEx) {
      continue;
    }
    // Reject overly granular low-value items quoted in high denominations (e.g. Whetstone in Chaos)
    if (unitEx < 1 && pair.quoteId !== 'exalted') {
      continue;
    }
    // Reject integer 1-unit rounding spreads (e.g. 1:1 vs 1:2 on tiny Exalt/Chaos ratios)
    const invLow = pair.lowestRatio > 0 ? 1 / pair.lowestRatio : 0;
    const invHigh = pair.highestRatio > 0 ? 1 / pair.highestRatio : 0;
    const integerStepGap =
      pair.lowestRatio >= 1
        ? pair.highestRatio - pair.lowestRatio
        : Math.abs(invLow - invHigh);
    if (
      pair.quoteId !== 'divine' &&
      integerStepGap <= 1.05 &&
      pair.lowestRatio < 10 &&
      invLow < 10
    ) {
      continue;
    }
    if (v.spreadPct < minSpreadPct || v.spreadPct > maxSpreadPct) {
      continue;
    }

    const existing = byItem.get(pair.baseId);
    // Keep the most liquid valid quote currency per item
    if (existing && existing.hourlyValueEx >= v.hourlyValueEx) {
      continue;
    }

    const vwap = v.rateQuotePerBase;
    const isLowballWick = vwap > 0 && pair.lowestRatio < vwap * 0.7;
    const sortScore = roundTo(isLowballWick ? v.spreadPct * 0.35 : v.spreadPct, 2);

    const catEntry = rates.exchangeCatalog?.[pair.baseId];
    const name = catEntry?.name ?? pair.baseId;
    const category = catEntry?.category ?? 'Currency';
    const opp: SpreadOpportunityEntry = {
      id: pair.baseId,
      name,
      category,
      quoteCurrency: pair.quoteId,
      quoteShort: PIVOT_SHORT[pair.quoteId],
      spreadPct: roundTo(v.spreadPct, 1),
      vwapRatio: vwap,
      formattedVwap: formatExchangeRatio(vwap, pair.quoteId),
      isLowballWick,
      sortScore,
      lowestRatio: pair.lowestRatio,
      highestRatio: pair.highestRatio,
      formattedLow: formatExchangeRatio(pair.lowestRatio, pair.quoteId),
      formattedHigh: formatExchangeRatio(pair.highestRatio, pair.quoteId),
      liquidity: v.liquidity,
      liquidityLabel: getLiquidityLabel(v.liquidity, locale),
      hourlyValueEx: roundTo(v.hourlyValueEx, 0),
      quoteVolume: pair.quoteVolume,
      baseVolume: pair.baseVolume,
      unitExalted: unitEx,
      ...(catEntry?.icon ? { icon: catEntry.icon } : {}),
    };
    byItem.set(pair.baseId, opp);
  }

  return Array.from(byItem.values())
    .sort((a, b) => b.sortScore - a.sortScore || b.hourlyValueEx - a.hourlyValueEx)
    .slice(0, limit);
}
