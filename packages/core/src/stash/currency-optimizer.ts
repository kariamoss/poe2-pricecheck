import type {
  CoreCurrencyId,
  CurrencyRatesSnapshot,
  ExchangeCatalogEntry,
} from '../data/currency-rates.js';
import type { TradeStaticCategory } from '../data/trade-data.js';
import { DEFAULT_CORE_LOCALE, type CoreLocale } from '../i18n.js';
import {
  DEFAULT_GOLD_FEE_CONFIG,
  analyzeCurrencyItem,
  computeDelta7dVsDivine,
  type ExchangeLiquidityLevel,
  type GoldFeeConfig,
} from '../pricing/currency-advisor.js';
import {
  getExchangePairStats,
  matchParsedItemToExchange,
  type CurrencyExchangeSnapshot,
} from '../pricing/currency-exchange-client.js';
import {
  resolveCurrencyPrior,
  type CurrencyStoreProfile,
} from '../pricing/currency-priors.js';
import type { StashItemEntry, StashWealthSummary } from './types.js';

export type CurrencyReserveProfile =
  | 'light-farm'
  | 'active-craft'
  | 'max-liquidation';

export type CurrencyOptimizationRecommendation =
  | 'sell-priority'
  | 'sell'
  | 'hold-rising'
  | 'below-threshold'
  | 'low-efficiency';

export type CurrencyTargetName = 'Exalted Orb' | 'Chaos Orb' | 'Divine Orb';
export type CurrencyBridgeName = 'Chaos Orb' | 'Exalted Orb';
export type CurrencyBridgeId = 'chaos' | 'exalted';
export type PortfolioAllocationCase =
  | 'underweight-divine'
  | 'parked-chaos-for-divine'
  | 'growth-allocation'
  | 'divine-then-growth'
  | 'fallback-chaos'
  | 'no-cash';

export type ActualProceedsTier = 'direct' | 'short' | 'long' | 'manual';

export interface ActualProceedsOverride {
  currency: CurrencyTargetName;
  amount: number;
  done: boolean;
  /** Real quantity given / sold (Block 1 sell qty or Block 2 paid qty) */
  actualSoldQty?: number;
  /** Real quantity received (Block 1 proceeds or Block 2 bought units) */
  actualReceivedQty?: number;
  /** Display name of the currency received */
  receivedCurrency?: string;
  /** Display name of the currency paid */
  paidCurrency?: string;
  /** Real Gold spent for this execution */
  goldSpent?: number;
  /** Which Live Offers tier was selected (`direct` | `short` | `long` | `manual`) */
  selectedTier?: ActualProceedsTier;
  /** Epoch ms timestamp of confirmation */
  timestamp?: number;
}

export type ActualProceedsOverridesMap = Record<string, ActualProceedsOverride>;

export interface CurrencyOptimizerConfig {
  profile: CurrencyReserveProfile;
  minTradeExalted: number;
  holdRisingThresholdPct: number;
  /** Target portfolio share (0..100) for Divine Orb core outside farm reserves (default: 50) */
  divineTargetPct: number;
  /** Schema version for one-shot migration of legacy default holdRisingThresholdPct (15 -> 5) */
  configVersion?: number;
  reserveOverrides: Record<string, number>;
  ignoredItems: string[];
}

export const CURRENCY_RESERVE_PROFILES: readonly CurrencyReserveProfile[] = [
  'light-farm',
  'active-craft',
  'max-liquidation',
] as const;

export const CURRENT_OPTIMIZER_CONFIG_VERSION = 2;
export const DIVINE_TARGET_PCT_PRESETS = [40, 50, 60, 70] as const;
export const DEFAULT_CURRENCY_OPTIMIZER_MIN_TRADE_EX = 15;
export const DEFAULT_CURRENCY_OPTIMIZER_HOLD_RISING_PCT = 5;
export const SLIGHT_RISE_UNCHECKED_PCT = 2;
export const DEFAULT_DIVINE_TARGET_PCT = 50;
export const MAX_ROUNDING_LOSS_PCT = 12;
export const MAX_GROWTH_PICKS = 3;
export const MAX_GROWTH_ALLOCATION_SHARE = 0.5;
export const LOW_EFFICIENCY_EX_PER_1K_GOLD = 4;
export const EXALTED_SWEEP_KEY = '__exalted_sweep__';

/**
 * Normalize an item display name into a stable reserve/ignore override key.
 * Example: `"Armourer's Scrap"` -> `"armourers scrap"`.
 */
export function normalizeOptimizerItemKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export const DIVINE_ORB_KEY = normalizeOptimizerItemKey('Divine Orb');
export const EXALTED_ORB_KEY = normalizeOptimizerItemKey('Exalted Orb');
export const CHAOS_ORB_KEY = normalizeOptimizerItemKey('Chaos Orb');

const LIGHT_FARM_RESERVES: Readonly<Record<string, number>> = {
  [DIVINE_ORB_KEY]: Number.POSITIVE_INFINITY,
  [EXALTED_ORB_KEY]: 20,
  [CHAOS_ORB_KEY]: 5,
  [normalizeOptimizerItemKey('Regal Orb')]: 15,
  [normalizeOptimizerItemKey('Orb of Alchemy')]: 10,
  [normalizeOptimizerItemKey('Vaal Orb')]: 5,
  [normalizeOptimizerItemKey("Armourer's Scrap")]: 10,
  [normalizeOptimizerItemKey("Blacksmith's Whetstone")]: 10,
  [normalizeOptimizerItemKey("Artificer's Orb")]: 5,
  [normalizeOptimizerItemKey("Glassblower's Bauble")]: 5,
  [normalizeOptimizerItemKey("Arcanist's Etcher")]: 5,
  [normalizeOptimizerItemKey("Gemcutter's Prism")]: 5,
};

const ACTIVE_CRAFT_RESERVES: Readonly<Record<string, number>> = {
  [DIVINE_ORB_KEY]: Number.POSITIVE_INFINITY,
  [EXALTED_ORB_KEY]: 50,
  [CHAOS_ORB_KEY]: 15,
  [normalizeOptimizerItemKey('Regal Orb')]: 40,
  [normalizeOptimizerItemKey('Orb of Alchemy')]: 25,
  [normalizeOptimizerItemKey('Vaal Orb')]: 10,
  [normalizeOptimizerItemKey("Armourer's Scrap")]: 30,
  [normalizeOptimizerItemKey("Blacksmith's Whetstone")]: 30,
  [normalizeOptimizerItemKey("Artificer's Orb")]: 15,
  [normalizeOptimizerItemKey("Glassblower's Bauble")]: 15,
  [normalizeOptimizerItemKey("Arcanist's Etcher")]: 15,
  [normalizeOptimizerItemKey("Gemcutter's Prism")]: 15,
  [normalizeOptimizerItemKey('Orb of Transmutation')]: 20,
  [normalizeOptimizerItemKey('Orb of Augmentation')]: 20,
};

const MAX_LIQUIDATION_RESERVES: Readonly<Record<string, number>> = {
  [DIVINE_ORB_KEY]: Number.POSITIVE_INFINITY,
};

export const PROFILE_RESERVE_DEFAULTS: Readonly<
  Record<CurrencyReserveProfile, Readonly<Record<string, number>>>
> = {
  'light-farm': LIGHT_FARM_RESERVES,
  'active-craft': ACTIVE_CRAFT_RESERVES,
  'max-liquidation': MAX_LIQUIDATION_RESERVES,
};

export const DEFAULT_CURRENCY_OPTIMIZER_CONFIG: CurrencyOptimizerConfig = {
  profile: 'light-farm',
  minTradeExalted: DEFAULT_CURRENCY_OPTIMIZER_MIN_TRADE_EX,
  holdRisingThresholdPct: DEFAULT_CURRENCY_OPTIMIZER_HOLD_RISING_PCT,
  divineTargetPct: DEFAULT_DIVINE_TARGET_PCT,
  configVersion: CURRENT_OPTIMIZER_CONFIG_VERSION,
  reserveOverrides: {},
  ignoredItems: [],
};

export function sanitizeCurrencyOptimizerConfig(
  raw?: Partial<CurrencyOptimizerConfig> | null,
): CurrencyOptimizerConfig {
  const profile: CurrencyReserveProfile =
    raw?.profile && CURRENCY_RESERVE_PROFILES.includes(raw.profile)
      ? raw.profile
      : DEFAULT_CURRENCY_OPTIMIZER_CONFIG.profile;

  const minTradeExalted =
    typeof raw?.minTradeExalted === 'number' &&
    Number.isFinite(raw.minTradeExalted) &&
    raw.minTradeExalted >= 0
      ? Math.round(raw.minTradeExalted * 100) / 100
      : DEFAULT_CURRENCY_OPTIMIZER_MIN_TRADE_EX;

  const rawVersion =
    typeof raw?.configVersion === 'number' && Number.isFinite(raw.configVersion)
      ? raw.configVersion
      : 1;

  let holdRisingThresholdPct: number;
  if (
    typeof raw?.holdRisingThresholdPct === 'number' &&
    Number.isFinite(raw.holdRisingThresholdPct) &&
    raw.holdRisingThresholdPct >= 0
  ) {
    // One-shot migration: old unversioned configs persisted the hardcoded default `15`
    if (rawVersion < CURRENT_OPTIMIZER_CONFIG_VERSION && raw.holdRisingThresholdPct === 15) {
      holdRisingThresholdPct = DEFAULT_CURRENCY_OPTIMIZER_HOLD_RISING_PCT;
    } else {
      holdRisingThresholdPct = Math.round(raw.holdRisingThresholdPct * 10) / 10;
    }
  } else {
    holdRisingThresholdPct = DEFAULT_CURRENCY_OPTIMIZER_HOLD_RISING_PCT;
  }

  const divineTargetPct =
    typeof raw?.divineTargetPct === 'number' &&
    Number.isFinite(raw.divineTargetPct) &&
    raw.divineTargetPct >= 0 &&
    raw.divineTargetPct <= 100
      ? Math.round(raw.divineTargetPct)
      : DEFAULT_DIVINE_TARGET_PCT;

  const reserveOverrides: Record<string, number> = {};
  if (raw?.reserveOverrides && typeof raw.reserveOverrides === 'object') {
    for (const [k, v] of Object.entries(raw.reserveOverrides)) {
      const normKey = normalizeOptimizerItemKey(k);
      if (!normKey || normKey === DIVINE_ORB_KEY) {
        continue;
      }
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        reserveOverrides[normKey] = Math.floor(v);
      }
    }
  }

  const ignoredSet = new Set<string>();
  if (Array.isArray(raw?.ignoredItems)) {
    for (const entry of raw.ignoredItems) {
      if (typeof entry !== 'string') continue;
      const normKey = normalizeOptimizerItemKey(entry);
      if (normKey && normKey !== DIVINE_ORB_KEY) {
        ignoredSet.add(normKey);
      }
    }
  }

  return {
    profile,
    minTradeExalted,
    holdRisingThresholdPct,
    divineTargetPct,
    configVersion: Math.max(rawVersion, CURRENT_OPTIMIZER_CONFIG_VERSION),
    reserveOverrides,
    ignoredItems: [...ignoredSet],
  };
}

/**
 * Resolve the effective reserve floor for a currency item.
 * `Divine Orb` is ALWAYS permanently protected (`Infinity`), even under `max-liquidation`
 * or if an override attempts to lower it.
 */
export function resolveCurrencyReserveQty(
  itemNameOrKey: string,
  config: CurrencyOptimizerConfig,
): number {
  const key = normalizeOptimizerItemKey(itemNameOrKey);
  if (key === DIVINE_ORB_KEY) {
    return Number.POSITIVE_INFINITY;
  }
  const override = config.reserveOverrides[key];
  if (typeof override === 'number' && Number.isFinite(override) && override >= 0) {
    return Math.floor(override);
  }
  const profileDefaults = PROFILE_RESERVE_DEFAULTS[config.profile];
  const preset = profileDefaults[key];
  if (typeof preset === 'number') {
    return preset;
  }
  return 0;
}

export interface CurrencyOptimizationCandidate {
  /** Stable normalized key derived from the item display name */
  key: string;
  /** Canonical exchange ID used by CurrencyExchangePanel / poe.ninja */
  exchangeId: string;
  name: string;
  category: string;
  iconUrl?: string;
  totalQty: number;
  reserveQty: number;
  /** Whether `reserveQty` comes from a user override */
  hasReserveOverride: boolean;
  /** Total quantity above the farm reserve (`totalQty - reserveQty`) */
  excessQty: number;
  /** Quantity actually recommended to sell after integer-rounding protection */
  sellQty: number;
  /** Quantity intentionally left in stock to avoid integer-floor rounding loss */
  leftoverQty: number;
  unitExalted: number;
  /** Value of full `excessQty` in Exalted */
  excessExalted: number;
  /** Value of full `excessQty` in Divine */
  excessDivine: number;
  /** Value of `sellQty` actually sold in Exalted */
  sellExalted: number;
  /** Percentage of value lost to `Math.floor` on the target currency (0..100) */
  roundingLossPct: number;
  /** True when `sellQty` was adjusted downward to keep `roundingLossPct <= 12%` */
  roundingAdjusted: boolean;
  /** True when target switched from Chaos/Divine to Exalted Orb to avoid rounding waste */
  roundingFallbackToExalt: boolean;
  trend7dVsDivPct: number | null;
  liquidityTier: ExchangeLiquidityLevel;
  estimatedGold: number;
  exPer1kGold: number;
  targetCurrency: CurrencyTargetName;
  targetCurrencyId: CoreCurrencyId;
  /** Estimated whole units received of `targetCurrency` (e.g. `1` Chaos or `32` Exalted) */
  estimatedTargetQty: number;
  recommendation: CurrencyOptimizationRecommendation;
  /** True when explicitly ignored by the user */
  ignored: boolean;
  /** True when trend is slightly positive (+2%..holdRisingThresholdPct) -> unchecked by default */
  slightlyPositive: boolean;
  /** True when selected by default in Block 1 (only eroding/stagnant items < +2%) */
  defaultSelected: boolean;
  /** Weighted priority score used for ordering sellable rows */
  sortScore: number;
  /** Source stash tabs contributing to `totalQty` */
  tabNames: string[];
}

export interface CurrencyExaltedSweepLine {
  key: typeof EXALTED_SWEEP_KEY;
  exchangeId: 'exalted';
  name: 'Exalted Orb';
  spareExaltedInStock: number;
  exaltedFromSales: number;
  totalPoolExalted: number;
  sellQty: number;
  leftoverExalted: number;
  targetCurrency: CurrencyTargetName;
  targetCurrencyId: 'chaos' | 'divine';
  estimatedTargetQty: number;
  estimatedGold: number;
  roundingLossPct: number;
  roundingAdjusted: boolean;
}

export interface CurrencyPortfolioState {
  /** Value of Divine Orbs held in stock (excluding pending Block 1 trades) */
  stockDivineExalted: number;
  /** Direct Divine Orb proceeds from active Block 1 sales (including overrides) */
  divineFromSalesUnits: number;
  /** Total Divine core value (`stockDivineExalted + divineFromSalesUnits * divineInExalted`) */
  divineBaseExalted: number;
  /** Value of held rising assets above their farm reserves (incl. held spare Chaos when toggled off) */
  heldGrowthExalted: number;
  /** Spare Chaos units kept in `heldGrowthExalted` instead of Block 2 cash */
  heldSpareChaosUnits: number;
  /** Value of farm reserves excluded from portfolio allocation */
  farmReservesExalted: number;
  farmReservesDivine: number;
  /** Available cash pool (spare Chaos + spare/swept Exalt + Block 1 non-Divine proceeds) */
  availableCashExalted: number;
  /** Total investable portfolio (`divineBaseExalted + heldGrowthExalted + availableCashExalted`) */
  totalInvestableExalted: number;
  /** Current Divine Orb share (`0..100`) of investable portfolio */
  currentDivinePct: number;
  /** Current held growth share (`0..100`) of investable portfolio */
  heldGrowthPct: number;
  /** Current cash share (`0..100`) of investable portfolio */
  cashPct: number;
  /** Configured Divine Orb target share (`0..100`, default `50`) */
  divineTargetPct: number;
  /** Projected Divine share (`0..100`) after executing Block 2 buys */
  projectedDivinePct: number;
  /** Positive shortfall in Exalted to hit `divineTargetPct` */
  divineShortfallExalted: number;
}

export type CurrencyAllocationRole = 'divine-core' | 'growth' | 'buffer-chaos';

export interface CurrencyAllocationOrder {
  key: string;
  exchangeId: string;
  name: string;
  category: string;
  iconUrl?: string;
  role: CurrencyAllocationRole;
  payCurrency: CurrencyBridgeName;
  payCurrencyId: CurrencyBridgeId;
  /** Integer amount to enter in `I Have` when opening Live Offers */
  payAmount: number;
  allocatedExalted: number;
  /** Share of the allocated cash envelope (`0..100`) */
  allocationPct: number;
  estimatedReceiveQty: number;
  unitExalted: number;
  estimatedGold: number;
  goldToValueRatio: number;
  trend7dVsDivPct: number | null;
  liquidityTier: ExchangeLiquidityLevel;
  priorProfile: CurrencyStoreProfile;
  priorLabel: string;
  reason: string;
  score: number;
  /** True when cash is already parked in Chaos Orb and no trade is needed */
  isHoldOnly?: boolean;
}

export interface CompletedAllocationRecord {
  key: string;
  exchangeId: string;
  name: string;
  paidCurrency: CurrencyBridgeName;
  paidCurrencyId: CurrencyBridgeId;
  paidQty: number;
  receivedQty: number;
  spentExalted: number;
  goldSpent: number;
  selectedTier: ActualProceedsTier;
  timestamp?: number;
}

export interface CurrencyReallocationPlan {
  allocationCase: PortfolioAllocationCase;
  headline: string;
  detail: string;
  /** Real Chaos units mobilized for Block 2 (spare + sales + sweep) */
  availableChaosUnits: number;
  /** Real Exalted units left unswept / leftover for Block 2 */
  availableExaltedUnits: number;
  /** Total cash value in Exalted equivalent (net of already-validated Block 2 buys) */
  availableCashExalted: number;
  /** Gross cash produced before deducting validated Block 2 buys */
  grossCashExalted: number;
  /** Cash already spent on validated Block 2 buys */
  spentOnValidatedBuysExalted: number;
  /** Already validated Block 2 buy records */
  completedOrders: CompletedAllocationRecord[];
  /** True when spare Chaos Orb stock is included inside Block 2 available cash */
  spareChaosIncluded: boolean;
  /** Spare Chaos units above farm reserve available in stash */
  spareChaosInStock: number;
  /** True when small Chaos budget concentrated allocation onto 1 top pick */
  isSmallPoolFocused?: boolean;
  /** True when the budget qualifies for small-pool concentration (shows Diversify toggle) */
  smallPoolCandidate?: boolean;
  /** Cash earmarked for growth purchases */
  growthBudgetExalted: number;
  /** Unallocated tiny remainder left in Chaos/Exalted */
  leftoverCashExalted: number;
  /** Total estimated Gold for Block 2 buys */
  estimatedBuyGold: number;
  /** Ordered purchase / hold recommendations */
  orders: CurrencyAllocationOrder[];
}

export interface CurrencyConsolidationSummary {
  selectedCount: number;
  selectedExalted: number;
  selectedDivine: number;
  /** Total realistic Gold = `salesGold + sweepGold + buyGold` */
  selectedGold: number;
  /** Gold consumed by the individual Block 1 item sales */
  salesGold: number;
  /** Gold consumed by the final Exalted sweep and Block 2 buys */
  consolidationGold: number;
  preferredBridge: CurrencyBridgeName;
  preferredBridgeId: CurrencyBridgeId;
  /** Total liquidable excess from eligible Block 1 items */
  totalLiquidableExalted: number;
  /** Share (`0..100`) of `totalLiquidableExalted` captured by the current selection */
  coveragePct: number;
  /** Spare `Exalted Orb` stock already above its reserve floor */
  spareExaltedInStock: number;
  /** Spare `Chaos Orb` stock already above its reserve floor */
  spareChaosInStock: number;
  /** Chaos units produced by selected rows targeting `Chaos Orb` */
  chaosFromSales: number;
  /** Exalted units produced by selected rows targeting `Exalted Orb` */
  exaltedFromSales: number;
  /** Direct Divine units produced by selected rows targeting `Divine Orb` */
  directDivinesFromSales: number;
  /** Total Chaos available (`spareChaosInStock + chaosFromSales + chaosFromSweep`) */
  totalChaosAvailable: number;
  /** Total Exalted available before sweep (`spareExaltedInStock + exaltedFromSales`) */
  totalExaltedPool: number;
  /** Whole Chaos units required to buy planned Divine Orbs */
  chaosToConvertForDivines: number;
  /** Exalted amount converted in sweep (or toward Chaos) */
  exToChaosNeeded: number;
  /** Total cash available in Exalted equivalent */
  totalAvailableExalted: number;
  /** Complete Divine Orbs planned to buy in Block 2 (respects `divineTargetPct`) */
  convertableDivines: number;
  /** Exact Exalted equivalent needed for `convertableDivines` */
  exaltedToConvertForDivines: number;
  /** Leftover Exalted equivalent remaining after planned Divine purchases */
  remainingExaltedAfterDiv: number;
  /** Progress (`0..100`) of `remainingExaltedAfterDiv` toward the next Divine Orb */
  nextDivineProgressPct: number;
  divineInExalted: number;
  divineInChaos: number;
  chaosInExalted: number;
}

export interface CurrencyOptimizationPlan {
  config: CurrencyOptimizerConfig;
  preferredBridge: CurrencyBridgeName;
  preferredBridgeId: CurrencyBridgeId;
  bridgeGoldPerDivine: number;
  altBridgeGoldPerDivine: number;
  divineInExalted: number;
  divineInChaos: number;
  chaosInExalted: number;
  divineInStock: number;
  exaltedInStock: number;
  exaltedReserve: number;
  spareExaltedInStock: number;
  chaosInStock: number;
  chaosReserve: number;
  spareChaosInStock: number;
  farmReservesExalted: number;
  farmReservesDivine: number;
  /** All eligible eroding/stagnant Block 1 candidates sorted by impact descending */
  sellCandidates: CurrencyOptimizationCandidate[];
  /** Explicit final sweep line converting spare/sale Exalted Orbs -> Chaos/Divine */
  exaltedSweep: CurrencyExaltedSweepLine | null;
  /** Items paused because 7d trend vs Divine >= `holdRisingThresholdPct` */
  holdRisingCandidates: CurrencyOptimizationCandidate[];
  /** Items with excess value strictly below `minTradeExalted` */
  belowThresholdCandidates: CurrencyOptimizationCandidate[];
  /** Items excluded from default selection due to very low Gold efficiency */
  lowEfficiencyCandidates: CurrencyOptimizationCandidate[];
  /** Items explicitly ignored by the user */
  ignoredCandidates: CurrencyOptimizationCandidate[];
  /** Items with excessQty === 0 (at or below their reserve floor) */
  reservedCandidates: CurrencyOptimizationCandidate[];
  /** Union of all non-pivot exchangeable items found in the scan */
  allCandidates: CurrencyOptimizationCandidate[];
  /** Candidate keys checked by default in Block 1 (all `sellCandidates`) */
  defaultSelectedKeys: string[];
  /** Live portfolio state outside farm reserves */
  portfolio: CurrencyPortfolioState;
  /** Block 2 cash reallocation plan respecting `divineTargetPct` */
  reallocation: CurrencyReallocationPlan;
  /** Summary metrics for Block 1 + Block 2 */
  consolidation: CurrencyConsolidationSummary;
  /** Reference snapshot rates retained for fast live recalculation */
  snapshotRates: CurrencyRatesSnapshot;
  /** Reference GGG digest retained for fast live recalculation */
  exchangeSnapshot?: CurrencyExchangeSnapshot;
  /** Reference locale retained for fast live recalculation */
  locale: CoreLocale;
  /** Gold config used to build this plan */
  goldConfig: GoldFeeConfig;
}

export interface BuildCurrencyOptimizationPlanOptions {
  staticData?: TradeStaticCategory[];
  exchangeSnapshot?: CurrencyExchangeSnapshot;
  goldConfig?: Partial<GoldFeeConfig>;
  actualProceedsOverrides?: ActualProceedsOverridesMap;
  includeSpareChaos?: boolean;
  forceDiversify?: boolean;
  locale?: CoreLocale;
}

export interface RecomputeOptimizationBlocksResult {
  exaltedSweep: CurrencyExaltedSweepLine | null;
  portfolio: CurrencyPortfolioState;
  reallocation: CurrencyReallocationPlan;
  consolidation: CurrencyConsolidationSummary;
  /** Per-row unsold leftover quantity after a validated Block 1 trade */
  validatedLeftovers: Record<string, number>;
  /** Latest timestamp across all validated (`done: true`) overrides */
  latestValidatedTradeTimestamp: number | null;
}

const CORE_CURRENCY_IDS = new Set<string>(['exalted', 'divine', 'chaos']);

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function formatNumCompact(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (Math.abs(value) >= 10) return String(Math.round(value));
  return value.toFixed(1).replace(/\.0$/, '');
}

function mergeGoldConfig(override?: Partial<GoldFeeConfig>): GoldFeeConfig {
  return {
    ...DEFAULT_GOLD_FEE_CONFIG,
    ...override,
    minHourlyQuoteVolume: {
      ...DEFAULT_GOLD_FEE_CONFIG.minHourlyQuoteVolume,
      ...(override?.minHourlyQuoteVolume ?? {}),
    },
  };
}

function currencyIdFromName(name: CurrencyTargetName): CoreCurrencyId {
  if (name === 'Divine Orb') return 'divine';
  if (name === 'Chaos Orb') return 'chaos';
  return 'exalted';
}

function isExcludedStashRow(entry: StashItemEntry): boolean {
  if (entry.rarity === 'Unique' || entry.parsedItem.isUnique) {
    return true;
  }
  const cat = (entry.category || entry.parsedItem.category || '').toLowerCase();
  const typeLower = entry.typeLine.trim().toLowerCase();

  if (cat === 'map.waystone' || /\bwaystone\b/.test(typeLower)) {
    return true;
  }
  if (
    cat === 'map.barya' ||
    cat === 'map.ultimatum' ||
    cat === 'map.logbook' ||
    /\b(djinn barya|inscribed ultimatum|expedition logbook)\b/.test(typeLower)
  ) {
    return true;
  }
  if (
    entry.rarity === 'Rare' ||
    entry.rarity === 'Magic' ||
    cat.startsWith('weapon.') ||
    cat.startsWith('armour.') ||
    cat.startsWith('accessory.') ||
    cat.startsWith('flask') ||
    cat === 'jewel' ||
    cat === 'map.tablet' ||
    cat === 'sanctum.relic'
  ) {
    return true;
  }
  return false;
}

function hasGggDigestPairs(snapshot: CurrencyExchangeSnapshot | undefined): boolean {
  return Boolean(snapshot && Object.keys(snapshot.pairs).length > 0);
}

function getValidatedGggPairRate(
  exchangeSnapshot: CurrencyExchangeSnapshot | undefined,
  baseId: string,
  quoteId: CoreCurrencyId,
  baseUnitExalted: number,
  quoteUnitExalted: number,
  goldCfg: GoldFeeConfig,
): number | null {
  const pair = getExchangePairStats(exchangeSnapshot, baseId, quoteId);
  if (!pair || pair.lowestRatio <= 0 || pair.highestRatio <= 0) {
    return null;
  }
  if (baseUnitExalted <= 0 || quoteUnitExalted <= 0) {
    return null;
  }
  const mid = (pair.lowestRatio + pair.highestRatio) / 2;
  const rate =
    pair.vwapRatio !== undefined && Number.isFinite(pair.vwapRatio) && pair.vwapRatio > 0
      ? pair.vwapRatio
      : mid;
  const impliedEx = rate * quoteUnitExalted;
  const deviationPct = Math.abs(impliedEx - baseUnitExalted) / baseUnitExalted;
  const hourlyValueEx = pair.quoteVolume * quoteUnitExalted;
  const minQuoteVol = goldCfg.minHourlyQuoteVolume[quoteId];
  if (
    pair.baseVolume <= 0 ||
    pair.quoteVolume < minQuoteVol ||
    hourlyValueEx < 10 ||
    deviationPct > 0.45
  ) {
    return null;
  }
  return rate;
}

function resolvePreferredDivineBridge(
  rates: CurrencyRatesSnapshot,
  exchangeSnapshot: CurrencyExchangeSnapshot | undefined,
  goldCfg: GoldFeeConfig,
): {
  preferredBridge: CurrencyBridgeName;
  preferredBridgeId: CurrencyBridgeId;
  divineInExalted: number;
  chaosInExalted: number;
  divineInChaos: number;
  chaosGoldPerDiv: number;
  exaltGoldPerDiv: number;
} {
  const baseDivInEx = rates.divineInExalted > 0 ? rates.divineInExalted : 150;
  const baseChaosInEx = rates.chaosInExalted > 0 ? rates.chaosInExalted : 6;
  const baseDivInChaos =
    rates.divineInChaos > 0 ? rates.divineInChaos : baseDivInEx / baseChaosInEx;

  const gggChaosPerDiv = getValidatedGggPairRate(
    exchangeSnapshot,
    'divine',
    'chaos',
    baseDivInEx,
    baseChaosInEx,
    goldCfg,
  );
  const gggExPerDiv = getValidatedGggPairRate(
    exchangeSnapshot,
    'divine',
    'exalted',
    baseDivInEx,
    1,
    goldCfg,
  );

  const effectiveDivInChaos = gggChaosPerDiv ?? baseDivInChaos;
  const effectiveDivInEx = gggExPerDiv ?? baseDivInEx;

  const chaosGoldPerDiv = Math.max(1, Math.floor(effectiveDivInChaos)) * goldCfg.chaos;
  const exaltGoldPerDiv = Math.max(1, Math.floor(effectiveDivInEx)) * goldCfg.exalted;

  const chaosEffectiveCostEx =
    effectiveDivInChaos * baseChaosInEx +
    (chaosGoldPerDiv / 1000) * goldCfg.goldValueInExaltedPer1000;
  const exaltEffectiveCostEx =
    effectiveDivInEx +
    (exaltGoldPerDiv / 1000) * goldCfg.goldValueInExaltedPer1000;

  const useChaos =
    chaosEffectiveCostEx < exaltEffectiveCostEx - 1e-6 ||
    (Math.abs(chaosEffectiveCostEx - exaltEffectiveCostEx) <= 1e-6 &&
      chaosGoldPerDiv <= exaltGoldPerDiv);

  return {
    preferredBridge: useChaos ? 'Chaos Orb' : 'Exalted Orb',
    preferredBridgeId: useChaos ? 'chaos' : 'exalted',
    divineInExalted: effectiveDivInEx,
    chaosInExalted: baseChaosInEx,
    divineInChaos: effectiveDivInChaos,
    chaosGoldPerDiv,
    exaltGoldPerDiv,
  };
}

interface RoundingGuardOutcome {
  sellQty: number;
  leftoverQty: number;
  wholeUnits: number;
  roundingLossPct: number;
  roundingAdjusted: boolean;
  shouldFallbackToExalt: boolean;
}

/**
 * Guard against integer `Math.floor` value loss when selling toward Chaos Orb or Divine Orb.
 * Example: 28 Artificer's Orbs (~1.96 chaos) would lose ~49% if floored to 1 chaos.
 * - First tries reducing `sellQty` downward to the clean integer multiple (e.g. 15 -> 1 chaos, ~4.8% loss)
 *   ONLY if the resulting sale value stays `>= minTradeExalted`.
 * - Otherwise signals fallback to `Exalted Orb`.
 */
function applyIntegerRoundingGuard(
  excessQty: number,
  unitRate: number,
  unitExalted: number,
  minTradeExalted: number,
  allowFallbackToExalt: boolean,
): RoundingGuardOutcome {
  if (excessQty <= 0 || unitRate <= 0) {
    return {
      sellQty: excessQty,
      leftoverQty: 0,
      wholeUnits: 0,
      roundingLossPct: 0,
      roundingAdjusted: false,
      shouldFallbackToExalt: allowFallbackToExalt,
    };
  }

  const rawUnits = excessQty * unitRate;
  const wholeUnits = Math.floor(rawUnits + 1e-9);
  if (wholeUnits < 1) {
    return {
      sellQty: excessQty,
      leftoverQty: 0,
      wholeUnits: 0,
      roundingLossPct: 100,
      roundingAdjusted: false,
      shouldFallbackToExalt: allowFallbackToExalt,
    };
  }

  const initialLossPct = rawUnits > 0 ? ((rawUnits - wholeUnits) / rawUnits) * 100 : 0;
  if (initialLossPct <= MAX_ROUNDING_LOSS_PCT) {
    return {
      sellQty: excessQty,
      leftoverQty: 0,
      wholeUnits,
      roundingLossPct: roundTo(Math.max(0, initialLossPct), 1),
      roundingAdjusted: false,
      shouldFallbackToExalt: false,
    };
  }

  // Try adjusting sellQty downward to the smallest integer qty delivering `wholeUnits` cleanly
  const cleanQty = Math.min(excessQty, Math.ceil((wholeUnits - 1e-9) / unitRate));
  const newRaw = cleanQty * unitRate;
  const newWhole = Math.floor(newRaw + 1e-9);
  const newLossPct = newRaw > 0 ? ((newRaw - newWhole) / newRaw) * 100 : 100;
  const newValueEx = cleanQty * unitExalted;

  if (
    cleanQty >= 1 &&
    cleanQty < excessQty &&
    newWhole >= 1 &&
    newLossPct <= MAX_ROUNDING_LOSS_PCT &&
    newValueEx >= minTradeExalted - 1e-6
  ) {
    return {
      sellQty: cleanQty,
      leftoverQty: excessQty - cleanQty,
      wholeUnits: newWhole,
      roundingLossPct: roundTo(Math.max(0, newLossPct), 1),
      roundingAdjusted: true,
      shouldFallbackToExalt: false,
    };
  }

  if (allowFallbackToExalt) {
    return {
      sellQty: excessQty,
      leftoverQty: 0,
      wholeUnits,
      roundingLossPct: roundTo(Math.max(0, initialLossPct), 1),
      roundingAdjusted: false,
      shouldFallbackToExalt: true,
    };
  }

  // When Exalt fallback is disallowed (e.g. Chaos -> Divine), keep clean downward qty if it avoids loss
  if (cleanQty >= 1 && cleanQty < excessQty && newWhole >= 1 && newLossPct < initialLossPct) {
    return {
      sellQty: cleanQty,
      leftoverQty: excessQty - cleanQty,
      wholeUnits: newWhole,
      roundingLossPct: roundTo(Math.max(0, newLossPct), 1),
      roundingAdjusted: true,
      shouldFallbackToExalt: false,
    };
  }

  return {
    sellQty: excessQty,
    leftoverQty: 0,
    wholeUnits,
    roundingLossPct: roundTo(Math.max(0, initialLossPct), 1),
    roundingAdjusted: false,
    shouldFallbackToExalt: false,
  };
}

interface AggregatedBucket {
  key: string;
  exchangeId: string;
  name: string;
  category: string;
  iconUrl?: string;
  totalQty: number;
  unitExalted: number;
  primaryItem: StashItemEntry;
  tabNames: Set<string>;
}

interface EvaluatedCandidateMarket {
  targetCurrency: CurrencyTargetName;
  targetCurrencyId: CoreCurrencyId;
  sellQty: number;
  leftoverQty: number;
  estimatedTargetQty: number;
  estimatedGold: number;
  exPer1kGold: number;
  roundingLossPct: number;
  roundingAdjusted: boolean;
  roundingFallbackToExalt: boolean;
  trend7dVsDivPct: number | null;
  liquidityTier: ExchangeLiquidityLevel;
}

function buildExaltedFallbackEvaluation(
  excessQty: number,
  effExRate: number,
  unitExalted: number,
  goldCfg: GoldFeeConfig,
  trend7dVsDivPct: number | null,
  liquidityTier: ExchangeLiquidityLevel,
  roundingFallbackToExalt: boolean,
): EvaluatedCandidateMarket {
  const rawEx = excessQty * effExRate;
  const exWhole = rawEx >= 1 - 1e-9 ? Math.floor(rawEx + 1e-9) : 0;
  const exLossPct = rawEx > 0 ? Math.max(0, ((rawEx - exWhole) / rawEx) * 100) : 0;
  const sellExalted = excessQty * unitExalted;
  const estimatedGold = exWhole > 0 ? Math.round(exWhole * goldCfg.exalted) : 0;
  const exPer1kGold =
    estimatedGold > 0 ? roundTo((sellExalted / estimatedGold) * 1000, 2) : 0;
  return {
    targetCurrency: 'Exalted Orb',
    targetCurrencyId: 'exalted',
    sellQty: excessQty,
    leftoverQty: 0,
    estimatedTargetQty: exWhole,
    estimatedGold,
    exPer1kGold,
    roundingLossPct: roundTo(exLossPct, 1),
    roundingAdjusted: false,
    roundingFallbackToExalt,
    trend7dVsDivPct,
    liquidityTier,
  };
}

function evaluateCandidateTargetAndGold(
  exchangeId: string,
  unitExalted: number,
  excessQty: number,
  excessExalted: number,
  minTradeExalted: number,
  primaryItem: StashItemEntry,
  snapshotRates: CurrencyRatesSnapshot,
  preferredBridgeId: CurrencyBridgeId,
  divineInExalted: number,
  chaosInExalted: number,
  options: {
    staticData?: TradeStaticCategory[];
    exchangeSnapshot?: CurrencyExchangeSnapshot;
    goldCfg: GoldFeeConfig;
  },
): EvaluatedCandidateMarket {
  const { staticData, exchangeSnapshot, goldCfg } = options;

  const advice = analyzeCurrencyItem(primaryItem.parsedItem, snapshotRates, {
    ...(staticData ? { staticData } : {}),
    ...(exchangeSnapshot ? { exchangeSnapshot } : {}),
    goldConfig: goldCfg,
    stackSizeOverride: excessQty > 0 ? excessQty : 1,
  });

  let trend7dVsDivPct: number | null = advice?.relativeTrend.delta7dVsDiv ?? null;
  if (trend7dVsDivPct === null) {
    const divSpark =
      snapshotRates.exchangeCatalog?.['divine']?.sparkline ??
      snapshotRates.sparklines?.['divine'];
    const itemSpark =
      snapshotRates.sparklines?.[primaryItem.typeLine.trim().toLowerCase()];
    if (itemSpark && divSpark) {
      trend7dVsDivPct = computeDelta7dVsDivine(
        primaryItem.typeLine,
        itemSpark,
        divSpark,
      ).delta7dVsDiv;
    }
  }

  const liquidityTier: ExchangeLiquidityLevel = advice?.spreadAdvice.liquidity ?? 'medium';

  const effChaosRate =
    getValidatedGggPairRate(
      exchangeSnapshot,
      exchangeId,
      'chaos',
      unitExalted,
      chaosInExalted,
      goldCfg,
    ) ?? unitExalted / chaosInExalted;
  const effExRate =
    getValidatedGggPairRate(
      exchangeSnapshot,
      exchangeId,
      'exalted',
      unitExalted,
      1,
      goldCfg,
    ) ?? unitExalted;
  const effDivRate =
    getValidatedGggPairRate(
      exchangeSnapshot,
      exchangeId,
      'divine',
      unitExalted,
      divineInExalted,
      goldCfg,
    ) ?? unitExalted / divineInExalted;

  // Special case: Chaos Orb >= 1 Divine (when Chaos is not held) sells directly -> Divine Orb
  if (exchangeId === 'chaos' && excessExalted >= divineInExalted) {
    const guard = applyIntegerRoundingGuard(
      excessQty,
      effDivRate,
      unitExalted,
      minTradeExalted,
      false,
    );
    const wholeDiv = Math.max(1, guard.wholeUnits);
    const chaosPerDiv = divineInExalted / chaosInExalted;
    const estimatedGold = Math.round(
      wholeDiv * Math.max(1, Math.floor(chaosPerDiv)) * goldCfg.chaos,
    );
    const sellEx = guard.sellQty * unitExalted;
    const exPer1kGold =
      estimatedGold > 0 ? roundTo((sellEx / estimatedGold) * 1000, 2) : 0;
    return {
      targetCurrency: 'Divine Orb',
      targetCurrencyId: 'divine',
      sellQty: guard.sellQty,
      leftoverQty: guard.leftoverQty,
      estimatedTargetQty: wholeDiv,
      estimatedGold,
      exPer1kGold,
      roundingLossPct: guard.roundingLossPct,
      roundingAdjusted: guard.roundingAdjusted,
      roundingFallbackToExalt: false,
      trend7dVsDivPct,
      liquidityTier,
    };
  }

  // High-value excess >= 1 Divine attempts direct sale -> Divine Orb
  if (excessExalted >= divineInExalted) {
    const guard = applyIntegerRoundingGuard(
      excessQty,
      effDivRate,
      unitExalted,
      minTradeExalted,
      true,
    );
    if (!guard.shouldFallbackToExalt && guard.wholeUnits >= 1) {
      const sellEx = guard.sellQty * unitExalted;
      const estimatedGold = Math.round(guard.wholeUnits * goldCfg.divine);
      const exPer1kGold =
        estimatedGold > 0 ? roundTo((sellEx / estimatedGold) * 1000, 2) : 0;
      return {
        targetCurrency: 'Divine Orb',
        targetCurrencyId: 'divine',
        sellQty: guard.sellQty,
        leftoverQty: guard.leftoverQty,
        estimatedTargetQty: guard.wholeUnits,
        estimatedGold,
        exPer1kGold,
        roundingLossPct: guard.roundingLossPct,
        roundingAdjusted: guard.roundingAdjusted,
        roundingFallbackToExalt: false,
        trend7dVsDivPct,
        liquidityTier,
      };
    }
    // If Divine rounding is too steep, fall through to Chaos / Exalted evaluation below
  }

  // Compare direct sale into Chaos Orb vs Exalted Orb
  const digestLoaded = hasGggDigestPairs(exchangeSnapshot);
  const gggChaosRate = getValidatedGggPairRate(
    exchangeSnapshot,
    exchangeId,
    'chaos',
    unitExalted,
    chaosInExalted,
    goldCfg,
  );
  const catalogEntry =
    snapshotRates.exchangeCatalog?.[exchangeId] ??
    snapshotRates.exchangeCatalog?.[primaryItem.typeLine.trim().toLowerCase()];

  const chaosViable =
    exchangeId !== 'chaos' &&
    (digestLoaded
      ? gggChaosRate !== null
      : catalogEntry?.maxVolumeCurrency === 'chaos' ||
        (preferredBridgeId === 'chaos' &&
          (catalogEntry?.volumePrimaryValue === undefined
            ? liquidityTier === 'high'
            : catalogEntry.volumePrimaryValue >= 20)));

  const chaosUnitNetEx =
    effChaosRate * chaosInExalted -
    ((effChaosRate * goldCfg.chaos) / 1000) * goldCfg.goldValueInExaltedPer1000;
  const exUnitNetEx =
    effExRate -
    ((effExRate * goldCfg.exalted) / 1000) * goldCfg.goldValueInExaltedPer1000;

  if (chaosViable && chaosUnitNetEx >= exUnitNetEx - 1e-6) {
    const guard = applyIntegerRoundingGuard(
      excessQty,
      effChaosRate,
      unitExalted,
      minTradeExalted,
      true,
    );
    if (!guard.shouldFallbackToExalt && guard.wholeUnits >= 1) {
      const sellEx = guard.sellQty * unitExalted;
      const estimatedGold = Math.round(guard.wholeUnits * goldCfg.chaos);
      const exPer1kGold =
        estimatedGold > 0 ? roundTo((sellEx / estimatedGold) * 1000, 2) : 0;
      return {
        targetCurrency: 'Chaos Orb',
        targetCurrencyId: 'chaos',
        sellQty: guard.sellQty,
        leftoverQty: guard.leftoverQty,
        estimatedTargetQty: guard.wholeUnits,
        estimatedGold,
        exPer1kGold,
        roundingLossPct: guard.roundingLossPct,
        roundingAdjusted: guard.roundingAdjusted,
        roundingFallbackToExalt: false,
        trend7dVsDivPct,
        liquidityTier,
      };
    }
    return buildExaltedFallbackEvaluation(
      excessQty,
      effExRate,
      unitExalted,
      goldCfg,
      trend7dVsDivPct,
      liquidityTier,
      true,
    );
  }

  return buildExaltedFallbackEvaluation(
    excessQty,
    effExRate,
    unitExalted,
    goldCfg,
    trend7dVsDivPct,
    liquidityTier,
    false,
  );
}

function buildExaltedSweepLine(
  spareExaltedInStock: number,
  exaltedFromSales: number,
  config: CurrencyOptimizerConfig,
  divineInExalted: number,
  chaosInExalted: number,
  preferredBridgeId: CurrencyBridgeId,
  goldCfg: GoldFeeConfig,
): CurrencyExaltedSweepLine | null {
  const totalPool = Math.floor(Math.max(0, spareExaltedInStock) + Math.max(0, exaltedFromSales));
  if (totalPool <= 0 || totalPool < config.minTradeExalted) {
    return null;
  }

  // Sweep into Chaos Orb when Chaos is the preferred bridge or when below 1 Divine
  const useDivine =
    preferredBridgeId === 'exalted' && totalPool >= divineInExalted;
  const targetCurrencyId: 'chaos' | 'divine' = useDivine ? 'divine' : 'chaos';
  const targetCurrency: CurrencyTargetName = useDivine ? 'Divine Orb' : 'Chaos Orb';
  const unitRate = useDivine ? 1 / divineInExalted : 1 / chaosInExalted;

  const guard = applyIntegerRoundingGuard(
    totalPool,
    unitRate,
    1,
    config.minTradeExalted,
    false,
  );
  if (guard.wholeUnits < 1) {
    return null;
  }

  const estimatedGold =
    targetCurrencyId === 'divine'
      ? Math.round(guard.wholeUnits * goldCfg.divine)
      : Math.round(guard.wholeUnits * goldCfg.chaos);

  return {
    key: EXALTED_SWEEP_KEY,
    exchangeId: 'exalted',
    name: 'Exalted Orb',
    spareExaltedInStock: Math.floor(Math.max(0, spareExaltedInStock)),
    exaltedFromSales: Math.floor(Math.max(0, exaltedFromSales)),
    totalPoolExalted: totalPool,
    sellQty: guard.sellQty,
    leftoverExalted: Math.max(0, totalPool - guard.sellQty),
    targetCurrency,
    targetCurrencyId,
    estimatedTargetQty: guard.wholeUnits,
    estimatedGold,
    roundingLossPct: guard.roundingLossPct,
    roundingAdjusted: guard.roundingAdjusted,
  };
}

function getUniqueCatalogEntriesForGrowth(
  rates: CurrencyRatesSnapshot,
): ExchangeCatalogEntry[] {
  const catalog = rates.exchangeCatalog;
  if (!catalog) return [];
  const seen = new Set<string>();
  const out: ExchangeCatalogEntry[] = [];
  for (const entry of Object.values(catalog)) {
    if (!entry || !entry.id || seen.has(entry.id)) continue;
    seen.add(entry.id);
    if (CORE_CURRENCY_IDS.has(entry.id)) continue;
    if (!Number.isFinite(entry.valueInExalted) || entry.valueInExalted <= 0) continue;
    out.push(entry);
  }
  return out;
}

function resolveGrowthLiquidity(
  entry: ExchangeCatalogEntry,
  exchangeSnapshot: CurrencyExchangeSnapshot | undefined,
  divineInExalted: number,
  rates: CurrencyRatesSnapshot,
): ExchangeLiquidityLevel {
  const vol = entry.volumePrimaryValue;
  if (vol !== undefined && Number.isFinite(vol)) {
    if (vol >= 50) return 'high';
    if (vol >= 5) return 'medium';
    return 'low';
  }
  // Without poe.ninja volume telemetry, require a liquid GGG digest pair to pass H/M
  const pairChaos = getExchangePairStats(exchangeSnapshot, entry.id, 'chaos');
  const pairEx = getExchangePairStats(exchangeSnapshot, entry.id, 'exalted');
  const bestPair = pairChaos ?? pairEx;
  if (bestPair && divineInExalted > 0) {
    const quoteInEx = rates.ratesInExalted[bestPair.quoteId] ?? 1;
    const hourlyEx = bestPair.quoteVolume * quoteInEx;
    if (hourlyEx >= 500) return 'high';
    if (hourlyEx >= 50) return 'medium';
  }
  return 'low';
}

interface ScoredGrowthCandidate {
  entry: ExchangeCatalogEntry;
  familyKey: string;
  liquidityTier: ExchangeLiquidityLevel;
  delta7dVsDiv: number;
  priorProfile: CurrencyStoreProfile;
  priorLabel: string;
  score: number;
}

/**
 * Group similar currencies into families so Block 2 picks at most 1 item per family
 * (e.g. never two Catalysts at the same time when other liquid families exist).
 */
export function resolveGrowthFamilyKey(entry: Pick<ExchangeCatalogEntry, 'name' | 'category'>): string {
  const nameLower = entry.name.trim().toLowerCase();
  if (/\bcatalyst\b/.test(nameLower)) return 'catalyst';
  if (/\bessence\b/.test(nameLower)) return 'essence';
  if (/\bsoul core\b/.test(nameLower)) return 'soulcore';
  if (/\bomen of\b/.test(nameLower)) return 'omen';
  if (/\brune\b/.test(nameLower)) return 'rune';
  if (/\bidol\b/.test(nameLower)) return 'idol';
  if (/\bdistilled\b|\bliquid\s+(?:ire|guilt|greed|paranoia|envy|disgust|despair|fear|suffering|isolation)\b/.test(nameLower)) {
    return 'delirium';
  }
  if (/\b(?:jawbone|collarbone|rib|vertebra|cranium)\b/.test(nameLower)) return 'abyss-bone';
  if (/\bgaze\b/.test(nameLower)) return 'abyss-gaze';
  if (/\buncut\b/.test(nameLower)) return 'uncut-gem';
  if (/\bfragment\b/.test(nameLower)) return 'fragment';
  const cat = entry.category.trim().toLowerCase();
  return cat || 'other';
}

function computeAntiFomoTrendScore(delta7dVsDiv: number): number {
  if (delta7dVsDiv <= 0) return 0;
  if (delta7dVsDiv <= 10) {
    return delta7dVsDiv * 1.2;
  }
  if (delta7dVsDiv <= 80) {
    // Optimal healthy zone (+10% to +80%)
    return 12 + (delta7dVsDiv - 10) * 0.35;
  }
  if (delta7dVsDiv <= 120) {
    // Flat cap: no extra reward above +80%
    return 36.5;
  }
  // Caution discount on extreme spikes (> +120% in 7d) to avoid buying the top
  return Math.max(10, 36.5 - (delta7dVsDiv - 120) * 0.25);
}

function selectGrowthCandidates(
  rates: CurrencyRatesSnapshot,
  exchangeSnapshot: CurrencyExchangeSnapshot | undefined,
  config: CurrencyOptimizerConfig,
  budgetExalted: number,
  ignoredSet: ReadonlySet<string>,
  locale: CoreLocale,
): ScoredGrowthCandidate[] {
  const divineInExalted = rates.divineInExalted > 0 ? rates.divineInExalted : 150;
  const divineSpark =
    rates.exchangeCatalog?.['divine']?.sparkline ?? rates.sparklines?.['divine'];
  const entries = getUniqueCatalogEntriesForGrowth(rates);
  const scored: ScoredGrowthCandidate[] = [];

  for (const entry of entries) {
    const normKey = normalizeOptimizerItemKey(entry.name);
    if (ignoredSet.has(normKey) || ignoredSet.has(entry.id.toLowerCase())) {
      continue;
    }

    // Exclude shards and intermediate leveling Uncut Gems (< Level 19)
    if (/-shard$/i.test(entry.id) || /\bshard$/i.test(entry.name)) {
      continue;
    }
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

    // Strict liquidity filter: ONLY High (H) or Medium (M), NEVER Low (L)
    const liquidityTier = resolveGrowthLiquidity(
      entry,
      exchangeSnapshot,
      divineInExalted,
      rates,
    );
    if (liquidityTier === 'low') {
      continue;
    }

    // Long-term league signal (reuse existing currency-priors research)
    const unitDiv = entry.valueInExalted / divineInExalted;
    const prior = resolveCurrencyPrior(
      {
        id: entry.id,
        name: entry.name,
        category: entry.category,
        valueInDivine: unitDiv,
      },
      locale,
    );
    // Exclude purely inflationary / leveling consumables
    if (prior.profile === 'early_erosion') {
      continue;
    }

    // Confirmed 7d trend vs Divine (> 0% with >= 3 aligned points)
    const spark = entry.sparkline ?? rates.sparklines?.[entry.id];
    const trend = computeDelta7dVsDivine(entry.id, spark, divineSpark);
    if (
      trend.delta7dVsDiv === null ||
      trend.delta7dVsDiv <= 0 ||
      trend.validPointsCount < 3
    ) {
      continue;
    }

    // Avoid abnormal unconfirmed micro-spikes on medium-liquidity assets
    if (liquidityTier === 'medium' && trend.delta7dVsDiv > 120) {
      continue;
    }

    // Must be able to buy at least 1 whole unit within a diversified ticket
    const maxSingleTicketEx = Math.max(
      config.minTradeExalted,
      budgetExalted * MAX_GROWTH_ALLOCATION_SHARE,
    );
    if (entry.valueInExalted > maxSingleTicketEx) {
      continue;
    }

    // Strongly favor proven long-term reserves over meta-dependent picks
    const priorScore =
      prior.profile === 'excellent_store'
        ? 52
        : prior.profile === 'good_store'
          ? 45
          : prior.profile === 'liquid_pivot'
            ? 26
            : 10;
    const liqScore = liquidityTier === 'high' ? 18 : 6;
    const trendScore = computeAntiFomoTrendScore(trend.delta7dVsDiv);
    const score = roundTo(priorScore + liqScore + trendScore, 1);

    scored.push({
      entry,
      familyKey: resolveGrowthFamilyKey(entry),
      liquidityTier,
      delta7dVsDiv: trend.delta7dVsDiv,
      priorProfile: prior.profile,
      priorLabel: prior.label,
      score,
    });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.liquidityTier !== b.liquidityTier) return a.liquidityTier === 'high' ? -1 : 1;
    return a.entry.name.localeCompare(b.entry.name);
  });

  // Enforce strict family diversification: at most 1 pick per sub-category / family
  const diversified: ScoredGrowthCandidate[] = [];
  const usedFamilies = new Set<string>();
  for (const item of scored) {
    if (usedFamilies.has(item.familyKey)) {
      continue;
    }
    usedFamilies.add(item.familyKey);
    diversified.push(item);
  }

  return diversified;
}

/**
 * Distribute a growth budget across 2-3 candidates with a strict diversification cap
 * (`maxShare = 0.50` when >= 2 candidates exist).
 */
function computeDiversifiedWeights(scores: readonly number[]): number[] {
  const n = scores.length;
  if (n === 0) return [];
  if (n === 1) return [1];

  const cap = n === 2 ? 0.5 : 0.48;
  const totalScore = scores.reduce((s, v) => s + Math.max(1, v), 0);
  const weights = scores.map((v) => Math.max(1, v) / totalScore);

  // Iteratively cap overweight lines and redistribute surplus to uncapped lines
  for (let iter = 0; iter < 5; iter++) {
    let excess = 0;
    let uncappedSum = 0;
    const capped = weights.map((w) => {
      if (w > cap) {
        excess += w - cap;
        return true;
      }
      uncappedSum += w;
      return false;
    });
    if (excess <= 1e-6 || uncappedSum <= 1e-6) {
      break;
    }
    for (let i = 0; i < n; i++) {
      if (capped[i]) {
        weights[i] = cap;
      } else {
        weights[i] = weights[i]! + (weights[i]! / uncappedSum) * excess;
      }
    }
  }

  const finalSum = weights.reduce((s, w) => s + w, 0);
  return weights.map((w) => w / finalSum);
}

const SMALL_POOL_CHAOS_THRESHOLD = 6;
const MIN_CHAOS_PER_SPLIT_LINE = 3;

function buildGrowthOrders(
  budgetExalted: number,
  chaosAvailable: number,
  exaltedAvailable: number,
  preferredBridgeId: CurrencyBridgeId,
  rates: CurrencyRatesSnapshot,
  exchangeSnapshot: CurrencyExchangeSnapshot | undefined,
  config: CurrencyOptimizerConfig,
  ignoredSet: ReadonlySet<string>,
  goldCfg: GoldFeeConfig,
  locale: CoreLocale,
  forceDiversify = false,
): {
  orders: CurrencyAllocationOrder[];
  leftoverCashExalted: number;
  isSmallPoolFocused: boolean;
  smallPoolCandidate: boolean;
} {
  if (budgetExalted < config.minTradeExalted) {
    return {
      orders: [],
      leftoverCashExalted: roundTo(budgetExalted, 2),
      isSmallPoolFocused: false,
      smallPoolCandidate: false,
    };
  }

  const chaosInEx = rates.chaosInExalted > 0 ? rates.chaosInExalted : 6;
  const maxGoldRatio = goldCfg.maxGoldToValueRatio;
  const chaosBudget =
    preferredBridgeId === 'chaos' && chaosAvailable >= 1
      ? Math.floor(chaosAvailable)
      : Math.floor(budgetExalted / chaosInEx);
  const candidates = selectGrowthCandidates(
    rates,
    exchangeSnapshot,
    config,
    budgetExalted,
    ignoredSet,
    locale,
  );

  // Determine whether the budget qualifies for small-pool concentration (`<= 6 chaos`
  // or splitting into 2 picks would leave `< 3 chaos` per line).
  const isChaosSmallPool =
    preferredBridgeId === 'chaos' &&
    chaosBudget >= 1 &&
    (chaosBudget <= SMALL_POOL_CHAOS_THRESHOLD ||
      Math.floor(chaosBudget / 2) < MIN_CHAOS_PER_SPLIT_LINE);

  // Filter out candidates whose Gold fee ratio exceeds maxGoldRatio when buying with preferred bridge
  const divisor =
    isChaosSmallPool && !forceDiversify
      ? 1
      : Math.max(1, Math.min(candidates.length, MAX_GROWTH_PICKS));
  const viable = candidates.filter((cand) => {
    const payIsChaos = preferredBridgeId === 'chaos' && chaosAvailable >= 1;
    const payUnitEx = payIsChaos ? chaosInEx : 1;
    const goldPerPay = payIsChaos ? goldCfg.chaos : goldCfg.exalted;
    const estimatedPay = Math.max(1, Math.floor((budgetExalted / divisor) / payUnitEx));
    const ticketEx = estimatedPay * payUnitEx;
    const goldValueEx = ((estimatedPay * goldPerPay) / 1000) * goldCfg.goldValueInExaltedPer1000;
    return ticketEx > 0 && goldValueEx / ticketEx <= maxGoldRatio;
  });

  if (viable.length === 0) {
    return {
      orders: [],
      leftoverCashExalted: roundTo(budgetExalted, 2),
      isSmallPoolFocused: false,
      smallPoolCandidate: false,
    };
  }

  let smallPoolCandidate = false;
  let isSmallPoolFocused = false;
  let picks = viable.slice(0, MAX_GROWTH_PICKS);

  if (preferredBridgeId === 'chaos' && viable.length >= 2) {
    const splitWeights = computeDiversifiedWeights(viable.slice(0, 2).map((p) => p.score));
    const minChaosSplit2 = Math.min(...splitWeights.map((w) => w * chaosBudget));
    smallPoolCandidate =
      chaosBudget <= SMALL_POOL_CHAOS_THRESHOLD ||
      minChaosSplit2 < MIN_CHAOS_PER_SPLIT_LINE;

    if (smallPoolCandidate && !forceDiversify) {
      // Focus the entire small Chaos pool onto the single highest-scoring affordable pick
      const firstAffordable =
        viable.find((cand) => {
          const maxUnits = Math.max(1, Math.floor(chaosAvailable));
          const spendEx = Math.min(budgetExalted, maxUnits * chaosInEx);
          return Math.floor(spendEx / cand.entry.valueInExalted) >= 1;
        }) ?? viable[0]!;
      picks = [firstAffordable];
      isSmallPoolFocused = true;
    }
  }

  // Otherwise drop smallest pick if its ticket falls below minTradeExalted (or < 3 chaos on Chaos bridge)
  while (!isSmallPoolFocused && picks.length > 1) {
    const weights = computeDiversifiedWeights(picks.map((p) => p.score));
    const smallestTicket = Math.min(...weights.map((w) => w * budgetExalted));
    const smallestChaos = Math.min(...weights.map((w) => w * chaosBudget));
    if (
      smallestTicket >= config.minTradeExalted &&
      (preferredBridgeId !== 'chaos' ||
        forceDiversify ||
        smallestChaos >= MIN_CHAOS_PER_SPLIT_LINE)
    ) {
      break;
    }
    picks = picks.slice(0, picks.length - 1);
  }

  const weights = computeDiversifiedWeights(picks.map((p) => p.score));
  const orders: CurrencyAllocationOrder[] = [];
  let remainingChaos = Math.max(0, Math.floor(chaosAvailable));
  let remainingEx = Math.max(0, Math.floor(exaltedAvailable));
  let allocatedSumEx = 0;

  for (let i = 0; i < picks.length; i++) {
    const pick = picks[i]!;
    const share = weights[i]!;
    const targetEx = budgetExalted * share;
    if (targetEx < config.minTradeExalted - 1e-6) {
      continue;
    }

    const useChaos =
      (preferredBridgeId === 'chaos' && remainingChaos * chaosInEx >= Math.min(targetEx, config.minTradeExalted)) ||
      (remainingEx < config.minTradeExalted && remainingChaos >= 1);

    const payCurrencyId: CurrencyBridgeId = useChaos ? 'chaos' : 'exalted';
    const payCurrency: CurrencyBridgeName = useChaos ? 'Chaos Orb' : 'Exalted Orb';
    const payUnitEx = useChaos ? chaosInEx : 1;
    const availableUnits = useChaos ? remainingChaos : remainingEx;
    const maxPayUnits = availableUnits > 0 ? availableUnits : Math.floor(targetEx / payUnitEx);
    if (maxPayUnits < 1) {
      continue;
    }

    // Compute an integer-only (payAmount, estimatedReceiveQty) pair with >= 1 whole unit
    const spendableTargetEx = Math.min(targetEx, maxPayUnits * payUnitEx);
    let receiveQty = Math.floor(spendableTargetEx / pick.entry.valueInExalted);
    if (receiveQty < 1) {
      // Skip candidate if allocated budget cannot afford even 1 whole unit
      continue;
    }

    let payAmount = Math.max(1, Math.round((receiveQty * pick.entry.valueInExalted) / payUnitEx));
    if (payAmount * payUnitEx < receiveQty * pick.entry.valueInExalted * 0.9) {
      payAmount = Math.ceil((receiveQty * pick.entry.valueInExalted) / payUnitEx);
    }
    while (receiveQty >= 1 && payAmount > maxPayUnits) {
      receiveQty -= 1;
      payAmount = Math.max(1, Math.round((receiveQty * pick.entry.valueInExalted) / payUnitEx));
    }
    if (receiveQty < 1 || payAmount < 1 || payAmount > maxPayUnits) {
      continue;
    }

    if (useChaos && remainingChaos >= payAmount) {
      remainingChaos -= payAmount;
    } else if (!useChaos && remainingEx >= payAmount) {
      remainingEx -= payAmount;
    }

    const allocatedExalted = roundTo(payAmount * payUnitEx, 2);
    const estimatedGold = Math.round(
      payAmount * (useChaos ? goldCfg.chaos : goldCfg.exalted),
    );
    const goldValueEx = (estimatedGold / 1000) * goldCfg.goldValueInExaltedPer1000;
    const goldToValueRatio =
      allocatedExalted > 0 ? roundTo(goldValueEx / allocatedExalted, 3) : 0;

    if (goldToValueRatio > maxGoldRatio) {
      continue;
    }

    allocatedSumEx += allocatedExalted;
    const signedTrend = `+${formatNumCompact(pick.delta7dVsDiv)}%`;
    const isFr = locale === 'fr';
    const spikeTag =
      pick.delta7dVsDiv > 120
        ? isFr
          ? ' (pic récent)'
          : ' (recent spike)'
        : '';
    const reason = isFr
      ? `${signedTrend} vs Div (7j)${spikeTag} · ${pick.priorLabel}`
      : `${signedTrend} vs Div (7d)${spikeTag} · ${pick.priorLabel}`;

    const order: CurrencyAllocationOrder = {
      key: `growth:${pick.entry.id}`,
      exchangeId: pick.entry.id,
      name: pick.entry.name,
      category: pick.entry.category,
      role: 'growth',
      payCurrency,
      payCurrencyId,
      payAmount,
      allocatedExalted,
      allocationPct: roundTo(share * 100, 1),
      estimatedReceiveQty: receiveQty,
      unitExalted: roundTo(pick.entry.valueInExalted, 4),
      estimatedGold,
      goldToValueRatio,
      trend7dVsDivPct: pick.delta7dVsDiv,
      liquidityTier: pick.liquidityTier,
      priorProfile: pick.priorProfile,
      priorLabel: pick.priorLabel,
      reason,
      score: pick.score,
    };
    if (pick.entry.icon) {
      order.iconUrl = pick.entry.icon;
    }
    orders.push(order);
  }

  return {
    orders,
    leftoverCashExalted: roundTo(Math.max(0, budgetExalted - allocatedSumEx), 2),
    isSmallPoolFocused,
    smallPoolCandidate,
  };
}

function buildDivineBuyOrder(
  divinesToBuy: number,
  chaosAvailable: number,
  exaltedAvailable: number,
  preferredBridgeId: CurrencyBridgeId,
  divineInExalted: number,
  divineInChaos: number,
  chaosInExalted: number,
  goldCfg: GoldFeeConfig,
  rates: CurrencyRatesSnapshot,
  locale: CoreLocale,
): {
  order: CurrencyAllocationOrder;
  chaosSpent: number;
  exaltedSpent: number;
} {
  const isFr = locale === 'fr';
  const neededChaos = Math.ceil(divinesToBuy * divineInChaos);
  const neededEx = Math.ceil(divinesToBuy * divineInExalted);

  const canPayInChaos = preferredBridgeId === 'chaos' && chaosAvailable >= neededChaos;
  const useChaos = canPayInChaos || (chaosAvailable >= neededChaos && exaltedAvailable < neededEx);

  const payCurrencyId: CurrencyBridgeId = useChaos ? 'chaos' : 'exalted';
  const payCurrency: CurrencyBridgeName = useChaos ? 'Chaos Orb' : 'Exalted Orb';
  const payAmount = useChaos ? neededChaos : neededEx;
  const allocatedExalted = roundTo(
    useChaos ? payAmount * chaosInExalted : payAmount,
    2,
  );
  const estimatedGold = Math.round(
    payAmount * (useChaos ? goldCfg.chaos : goldCfg.exalted),
  );
  const goldValueEx = (estimatedGold / 1000) * goldCfg.goldValueInExaltedPer1000;
  const goldToValueRatio =
    allocatedExalted > 0 ? roundTo(goldValueEx / allocatedExalted, 3) : 0;

  const iconUrl = rates.exchangeCatalog?.['divine']?.icon;
  const order: CurrencyAllocationOrder = {
    key: 'buy:divine',
    exchangeId: 'divine',
    name: 'Divine Orb',
    category: 'Currency',
    role: 'divine-core',
    payCurrency,
    payCurrencyId,
    payAmount,
    allocatedExalted,
    allocationPct: 100,
    estimatedReceiveQty: divinesToBuy,
    unitExalted: roundTo(divineInExalted, 2),
    estimatedGold,
    goldToValueRatio,
    trend7dVsDivPct: 0,
    liquidityTier: 'high',
    priorProfile: 'liquid_pivot',
    priorLabel: isFr ? 'Socle liquide' : 'Core anchor',
    reason: isFr
      ? `Renforce le socle Divine (+${divinesToBuy} div)`
      : `Tops up Divine core (+${divinesToBuy} div)`,
    score: 100,
  };
  if (iconUrl) {
    order.iconUrl = iconUrl;
  }

  return {
    order,
    chaosSpent: useChaos ? payAmount : 0,
    exaltedSpent: useChaos ? 0 : payAmount,
  };
}

function buildChaosBufferOrder(
  bufferChaosUnits: number,
  bufferExaltedUnits: number,
  chaosInExalted: number,
  goldCfg: GoldFeeConfig,
  rates: CurrencyRatesSnapshot,
  isFallbackNoGrowth: boolean,
  locale: CoreLocale,
): CurrencyAllocationOrder {
  const isFr = locale === 'fr';
  const totalEx = roundTo(bufferChaosUnits * chaosInExalted + bufferExaltedUnits, 2);
  const iconUrl = rates.exchangeCatalog?.['chaos']?.icon;
  const needsExConversion = bufferExaltedUnits >= chaosInExalted;
  const payAmount = needsExConversion ? Math.floor(bufferExaltedUnits) : Math.floor(bufferChaosUnits);
  const recvQty = needsExConversion
    ? Math.max(1, Math.floor(bufferExaltedUnits / chaosInExalted))
    : Math.max(0, Math.floor(bufferChaosUnits));
  const estimatedGold = needsExConversion ? Math.round(recvQty * goldCfg.chaos) : 0;

  const order: CurrencyAllocationOrder = {
    key: 'buffer:chaos',
    exchangeId: 'chaos',
    name: 'Chaos Orb',
    category: 'Currency',
    role: 'buffer-chaos',
    payCurrency: needsExConversion ? 'Exalted Orb' : 'Chaos Orb',
    payCurrencyId: needsExConversion ? 'exalted' : 'chaos',
    payAmount,
    allocatedExalted: totalEx,
    allocationPct: 100,
    estimatedReceiveQty: recvQty,
    unitExalted: roundTo(chaosInExalted, 2),
    estimatedGold,
    goldToValueRatio:
      totalEx > 0
        ? roundTo(((estimatedGold / 1000) * goldCfg.goldValueInExaltedPer1000) / totalEx, 3)
        : 0,
    trend7dVsDivPct: null,
    liquidityTier: 'high',
    priorProfile: 'liquid_pivot',
    priorLabel: isFr ? 'Tampon liquide' : 'Liquid buffer',
    reason: isFallbackNoGrowth
      ? isFr
        ? 'Aucun candidat haussier liquide (H/M) — conserver en Chaos.'
        : 'No liquid rising (H/M) candidate — keep surplus in Chaos.'
      : isFr
        ? 'En attente d’atteindre 1 Divine Orb (tampon anti-inflation).'
        : 'Waiting to reach 1 Divine Orb (anti-inflation buffer).',
    score: 50,
    isHoldOnly: !needsExConversion,
  };
  if (iconUrl) {
    order.iconUrl = iconUrl;
  }
  return order;
}

function evaluateBlocksFromSelection(
  allCandidates: readonly CurrencyOptimizationCandidate[],
  holdRisingCandidates: readonly CurrencyOptimizationCandidate[],
  selectedKeys: ReadonlySet<string>,
  actualProceedsOverrides: ActualProceedsOverridesMap | undefined,
  meta: {
    config: CurrencyOptimizerConfig;
    preferredBridge: CurrencyBridgeName;
    preferredBridgeId: CurrencyBridgeId;
    divineInStock: number;
    spareExaltedInStock: number;
    spareChaosInStock: number;
    includeSpareChaos: boolean;
    forceDiversify?: boolean;
    farmReservesExalted: number;
    farmReservesDivine: number;
    divineInExalted: number;
    divineInChaos: number;
    chaosInExalted: number;
    totalLiquidableExalted: number;
    snapshotRates: CurrencyRatesSnapshot;
    exchangeSnapshot?: CurrencyExchangeSnapshot;
    goldCfg: GoldFeeConfig;
    locale: CoreLocale;
  },
): RecomputeOptimizationBlocksResult {
  const {
    config,
    preferredBridge,
    preferredBridgeId,
    divineInStock,
    spareExaltedInStock,
    spareChaosInStock,
    includeSpareChaos,
    forceDiversify = false,
    farmReservesExalted,
    farmReservesDivine,
    divineInExalted,
    divineInChaos,
    chaosInExalted,
    totalLiquidableExalted,
    snapshotRates,
    exchangeSnapshot,
    goldCfg,
    locale,
  } = meta;

  const isFr = locale === 'fr';
  const safeDivRate = divineInExalted > 0 ? divineInExalted : 150;
  const safeChaosRate = chaosInExalted > 0 ? chaosInExalted : 6;
  const safeDivInChaos = divineInChaos > 0 ? divineInChaos : safeDivRate / safeChaosRate;

  let selectedCount = 0;
  let selectedExalted = 0;
  let salesGold = 0;
  let chaosFromSales = 0;
  let exaltedFromSales = 0;
  let directDivinesFromSales = 0;
  const validatedLeftovers: Record<string, number> = {};
  let latestValidatedTradeTimestamp: number | null = null;

  const trackTimestamp = (ts: number | undefined) => {
    if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) {
      latestValidatedTradeTimestamp =
        latestValidatedTradeTimestamp === null ? ts : Math.max(latestValidatedTradeTimestamp, ts);
    }
  };

  for (const c of allCandidates) {
    const override = actualProceedsOverrides?.[c.key];
    const isActive = override ? override.done : selectedKeys.has(c.key);
    if (!isActive || c.excessQty <= 0) {
      continue;
    }
    selectedCount += 1;

    if (override) {
      trackTimestamp(override.timestamp);
      const realGold =
        typeof override.goldSpent === 'number' && Number.isFinite(override.goldSpent) && override.goldSpent >= 0
          ? override.goldSpent
          : c.estimatedGold;
      salesGold += realGold;

      const realSold =
        typeof override.actualSoldQty === 'number' && Number.isFinite(override.actualSoldQty) && override.actualSoldQty >= 0
          ? override.actualSoldQty
          : c.sellQty;
      const leftover = Math.max(0, c.excessQty - realSold);
      if (leftover > 0) {
        validatedLeftovers[c.key] = leftover;
      }

      const recvAmt =
        typeof override.actualReceivedQty === 'number' &&
        Number.isFinite(override.actualReceivedQty) &&
        override.actualReceivedQty >= 0
          ? override.actualReceivedQty
          : override.amount;

      if (Number.isFinite(recvAmt) && recvAmt >= 0) {
        const targetId = currencyIdFromName(override.currency);
        if (targetId === 'chaos') {
          chaosFromSales += recvAmt;
          selectedExalted += recvAmt * safeChaosRate;
        } else if (targetId === 'divine') {
          directDivinesFromSales += recvAmt;
          selectedExalted += recvAmt * safeDivRate;
        } else {
          exaltedFromSales += recvAmt;
          selectedExalted += recvAmt;
        }
      }
      continue;
    }

    salesGold += c.estimatedGold;
    selectedExalted += c.sellExalted;
    if (c.targetCurrencyId === 'chaos') {
      chaosFromSales += c.estimatedTargetQty;
    } else if (c.targetCurrencyId === 'exalted') {
      exaltedFromSales += c.estimatedTargetQty;
    } else if (c.targetCurrencyId === 'divine') {
      directDivinesFromSales += c.estimatedTargetQty;
    }
  }

  // Final Exalted sweep line (spare Exalts in stock + Exalted proceeds from Block 1)
  const rawSweep = buildExaltedSweepLine(
    spareExaltedInStock,
    exaltedFromSales,
    config,
    safeDivRate,
    safeChaosRate,
    preferredBridgeId,
    goldCfg,
  );
  const sweepOverride = actualProceedsOverrides?.[EXALTED_SWEEP_KEY];

  let chaosFromSweep = 0;
  let divinesFromSweep = 0;
  let leftoverExaltedUnits = 0;
  let sweepGold = 0;

  if (rawSweep) {
    const sweepActive = sweepOverride ? sweepOverride.done : true;
    if (sweepActive) {
      if (sweepOverride) {
        trackTimestamp(sweepOverride.timestamp);
        sweepGold =
          typeof sweepOverride.goldSpent === 'number' && Number.isFinite(sweepOverride.goldSpent) && sweepOverride.goldSpent >= 0
            ? sweepOverride.goldSpent
            : rawSweep.estimatedGold;
        const realSold =
          typeof sweepOverride.actualSoldQty === 'number' && Number.isFinite(sweepOverride.actualSoldQty) && sweepOverride.actualSoldQty >= 0
            ? sweepOverride.actualSoldQty
            : rawSweep.sellQty;
        leftoverExaltedUnits = Math.max(0, rawSweep.totalPoolExalted - realSold);
        const recvAmt =
          typeof sweepOverride.actualReceivedQty === 'number' &&
          Number.isFinite(sweepOverride.actualReceivedQty) &&
          sweepOverride.actualReceivedQty >= 0
            ? sweepOverride.actualReceivedQty
            : sweepOverride.amount;
        if (Number.isFinite(recvAmt) && recvAmt >= 0) {
          const sid = currencyIdFromName(sweepOverride.currency);
          if (sid === 'chaos') chaosFromSweep = recvAmt;
          else if (sid === 'divine') divinesFromSweep = recvAmt;
          else leftoverExaltedUnits += recvAmt;
        }
      } else {
        sweepGold = rawSweep.estimatedGold;
        leftoverExaltedUnits = rawSweep.leftoverExalted;
        if (rawSweep.targetCurrencyId === 'chaos') {
          chaosFromSweep = rawSweep.estimatedTargetQty;
        } else {
          divinesFromSweep = rawSweep.estimatedTargetQty;
        }
      }
    } else {
      leftoverExaltedUnits = rawSweep.totalPoolExalted;
    }
  } else {
    leftoverExaltedUnits = Math.max(0, spareExaltedInStock + exaltedFromSales);
  }

  // Deduct already-validated Block 2 buy orders (`growth:*` and `buy:divine`)
  const completedOrders: CompletedAllocationRecord[] = [];
  const excludedGrowthIds = new Set<string>();
  let spentChaosOnBuys = 0;
  let spentExOnBuys = 0;
  let validatedDivinesBought = 0;
  let validatedBuyGold = 0;

  if (actualProceedsOverrides) {
    for (const [key, ov] of Object.entries(actualProceedsOverrides)) {
      if (!ov.done) continue;
      const isBuyDivine = key === 'buy:divine';
      const isGrowthBuy = key.startsWith('growth:');
      if (!isBuyDivine && !isGrowthBuy) continue;

      trackTimestamp(ov.timestamp);
      const exchId = isBuyDivine ? 'divine' : key.slice('growth:'.length);
      const paidLower = (ov.paidCurrency ?? '').toLowerCase();
      const paidId: CurrencyBridgeId = paidLower.includes('exalt') ? 'exalted' : 'chaos';
      const paidCurrency: CurrencyBridgeName = paidId === 'chaos' ? 'Chaos Orb' : 'Exalted Orb';
      const paidQty =
        typeof ov.actualSoldQty === 'number' && Number.isFinite(ov.actualSoldQty) && ov.actualSoldQty >= 0
          ? ov.actualSoldQty
          : ov.amount;
      const recvQty =
        typeof ov.actualReceivedQty === 'number' &&
        Number.isFinite(ov.actualReceivedQty) &&
        ov.actualReceivedQty >= 0
          ? ov.actualReceivedQty
          : 1;
      const goldSpent =
        typeof ov.goldSpent === 'number' && Number.isFinite(ov.goldSpent) && ov.goldSpent >= 0
          ? ov.goldSpent
          : 0;
      const spentEx = paidId === 'chaos' ? paidQty * safeChaosRate : paidQty;

      if (paidId === 'chaos') spentChaosOnBuys += paidQty;
      else spentExOnBuys += paidQty;
      validatedBuyGold += goldSpent;

      if (isBuyDivine) {
        validatedDivinesBought += recvQty;
      } else {
        excludedGrowthIds.add(exchId.toLowerCase());
      }

      const displayName =
        ov.receivedCurrency ||
        snapshotRates.exchangeCatalog?.[exchId]?.name ||
        (isBuyDivine ? 'Divine Orb' : exchId);

      const rec: CompletedAllocationRecord = {
        key,
        exchangeId: exchId,
        name: displayName,
        paidCurrency,
        paidCurrencyId: paidId,
        paidQty,
        receivedQty: recvQty,
        spentExalted: roundTo(spentEx, 2),
        goldSpent,
        selectedTier: ov.selectedTier ?? 'manual',
      };
      if (ov.timestamp !== undefined) rec.timestamp = ov.timestamp;
      completedOrders.push(rec);
    }
  }

  const cashSpareChaos = includeSpareChaos ? spareChaosInStock : 0;
  const heldSpareChaosUnits = includeSpareChaos ? 0 : spareChaosInStock;
  const grossChaosAvailable = roundTo(cashSpareChaos + chaosFromSales + chaosFromSweep, 2);
  const grossExaltedUnits = Math.max(0, leftoverExaltedUnits);
  const grossCashExalted = roundTo(grossChaosAvailable * safeChaosRate + grossExaltedUnits, 2);
  const spentOnValidatedBuysExalted = roundTo(spentChaosOnBuys * safeChaosRate + spentExOnBuys, 2);

  const totalChaosAvailable = roundTo(Math.max(0, grossChaosAvailable - spentChaosOnBuys), 2);
  leftoverExaltedUnits = roundTo(Math.max(0, grossExaltedUnits - spentExOnBuys), 2);

  const totalDivineFromBlock1 = directDivinesFromSales + divinesFromSweep;
  const stockDivineExalted = roundTo(divineInStock * safeDivRate, 2);
  const divineBaseExalted = roundTo(
    stockDivineExalted + (totalDivineFromBlock1 + validatedDivinesBought) * safeDivRate,
    2,
  );

  // Held rising growth assets in stock (above farm reserves) + held spare Chaos + completed growth buys
  let heldGrowthExalted = heldSpareChaosUnits * safeChaosRate;
  for (const h of holdRisingCandidates) {
    const override = actualProceedsOverrides?.[h.key];
    const isSold = override ? override.done : selectedKeys.has(h.key);
    if (!isSold && h.excessQty > 0) {
      heldGrowthExalted += h.excessExalted;
    }
  }
  for (const co of completedOrders) {
    if (co.exchangeId !== 'divine') {
      heldGrowthExalted += co.spentExalted;
    }
  }
  heldGrowthExalted = roundTo(heldGrowthExalted, 2);

  const availableCashExalted = roundTo(
    totalChaosAvailable * safeChaosRate + leftoverExaltedUnits,
    2,
  );

  // Exclude already-bought growth assets when reallocating remaining cash
  const effectiveGrowthConfig: CurrencyOptimizerConfig =
    excludedGrowthIds.size > 0
      ? {
          ...config,
          ignoredItems: [...new Set([...config.ignoredItems, ...excludedGrowthIds])],
        }
      : config;
  const ignoredSet = new Set(effectiveGrowthConfig.ignoredItems);

  const totalInvestableExalted = roundTo(
    divineBaseExalted + heldGrowthExalted + availableCashExalted,
    2,
  );
  const currentDivinePct =
    totalInvestableExalted > 0
      ? roundTo((divineBaseExalted / totalInvestableExalted) * 100, 1)
      : 0;
  const heldGrowthPct =
    totalInvestableExalted > 0
      ? roundTo((heldGrowthExalted / totalInvestableExalted) * 100, 1)
      : 0;
  const cashPct =
    totalInvestableExalted > 0
      ? roundTo((availableCashExalted / totalInvestableExalted) * 100, 1)
      : 0;

  const targetDivineExalted = totalInvestableExalted * (config.divineTargetPct / 100);
  const divineShortfallExalted = roundTo(Math.max(0, targetDivineExalted - divineBaseExalted), 2);

  // --- BLOCK 2: Portfolio-driven cash allocation ---
  let allocationCase: PortfolioAllocationCase = 'no-cash';
  let headline = '';
  let detail = '';
  const orders: CurrencyAllocationOrder[] = [];
  let divinesToBuy = 0;
  let chaosToConvertForDivines = 0;
  let isSmallPoolFocused = false;
  let smallPoolCandidate = false;
  let remChaos = Math.max(0, totalChaosAvailable);
  let remEx = Math.max(0, leftoverExaltedUnits);
  let remCashEx = availableCashExalted;
  let growthBudgetExalted = 0;
  let leftoverCashExalted = availableCashExalted;

  if (availableCashExalted < Math.min(config.minTradeExalted, safeChaosRate)) {
    allocationCase = 'no-cash';
    headline = isFr
      ? `Aucun cash disponible à réallouer`
      : `No available cash to reallocate`;
    detail = isFr
      ? `Socle Divine : ${Math.round(currentDivinePct)}% (cible ${config.divineTargetPct}%).`
      : `Divine core: ${Math.round(currentDivinePct)}% (target ${config.divineTargetPct}%).`;
    leftoverCashExalted = availableCashExalted;
  } else if (currentDivinePct < config.divineTargetPct && divineShortfallExalted > 0) {
    // CASE A: Divine core underweight
    const idealDivs = divineShortfallExalted / safeDivRate;
    const maxAffordableDivs = Math.floor(availableCashExalted / safeDivRate);
    const baseNeeded = Math.floor(idealDivs);
    const allowRoundingOne = baseNeeded === 0 && divineShortfallExalted >= safeDivRate * 0.5;
    divinesToBuy = Math.min(maxAffordableDivs, baseNeeded > 0 ? baseNeeded : allowRoundingOne ? 1 : 0);

    if (divinesToBuy >= 1) {
      const divBuy = buildDivineBuyOrder(
        divinesToBuy,
        remChaos,
        remEx,
        preferredBridgeId,
        safeDivRate,
        safeDivInChaos,
        safeChaosRate,
        goldCfg,
        snapshotRates,
        locale,
      );
      orders.push(divBuy.order);
      chaosToConvertForDivines = divBuy.chaosSpent;
      remChaos = Math.max(0, remChaos - divBuy.chaosSpent);
      remEx = Math.max(0, remEx - divBuy.exaltedSpent);
      remCashEx = roundTo(Math.max(0, availableCashExalted - divinesToBuy * safeDivRate), 2);

      const postDivPct =
        totalInvestableExalted > 0
          ? ((divineBaseExalted + divinesToBuy * safeDivRate) / totalInvestableExalted) * 100
          : 0;

      if (remCashEx >= config.minTradeExalted && postDivPct >= config.divineTargetPct - 1) {
        growthBudgetExalted = remCashEx;
        const growthRes = buildGrowthOrders(
          growthBudgetExalted,
          remChaos,
          remEx,
          preferredBridgeId,
          snapshotRates,
          exchangeSnapshot,
          config,
          ignoredSet,
          goldCfg,
          locale,
          forceDiversify,
        );
        isSmallPoolFocused = growthRes.isSmallPoolFocused;
        smallPoolCandidate = growthRes.smallPoolCandidate;
        if (growthRes.orders.length > 0) {
          allocationCase = 'divine-then-growth';
          orders.push(...growthRes.orders);
          leftoverCashExalted = growthRes.leftoverCashExalted;
          const gCount = growthRes.orders.length;
          headline = isFr
            ? `Renforcer le socle Divine (+${divinesToBuy} div) puis réallouer le reste`
            : `Top up Divine core (+${divinesToBuy} div) then allocate surplus`;
          detail = isFr
            ? `Socle actuel ${Math.round(currentDivinePct)}% (< ${config.divineTargetPct}%). Reste ${Math.round(remCashEx)} ex vers ${gCount} ${gCount > 1 ? 'actifs liquides' : 'actif liquide'}.`
            : `Current core ${Math.round(currentDivinePct)}% (< ${config.divineTargetPct}%). Remaining ${Math.round(remCashEx)} ex to ${gCount} ${gCount > 1 ? 'liquid growth picks' : 'liquid growth pick'}.`;
        } else {
          allocationCase = 'underweight-divine';
          orders.push(
            buildChaosBufferOrder(remChaos, remEx, safeChaosRate, goldCfg, snapshotRates, true, locale),
          );
          leftoverCashExalted = remCashEx;
          headline = isFr
            ? `Renforcer le socle Divine (+${divinesToBuy} div) · reste en Chaos`
            : `Top up Divine core (+${divinesToBuy} div) · keep rest in Chaos`;
          detail = isFr
            ? `Aucun candidat haussier liquide (H/M) trouvé pour les ${Math.round(remCashEx)} ex restants.`
            : `No liquid rising (H/M) candidate found for the remaining ${Math.round(remCashEx)} ex.`;
        }
      } else {
        allocationCase = 'underweight-divine';
        leftoverCashExalted = remCashEx;
        headline = isFr
          ? `Renforcer le socle Divine (+${divinesToBuy} div)`
          : `Top up Divine core (+${divinesToBuy} div)`;
        detail = isFr
          ? `Socle actuel ${Math.round(currentDivinePct)}% -> ${Math.round(postDivPct)}% (cible ${config.divineTargetPct}%).`
          : `Current core ${Math.round(currentDivinePct)}% -> ${Math.round(postDivPct)}% (target ${config.divineTargetPct}%).`;
      }
    } else {
      // Cash < 1 Divine while underweight -> park in Chaos Orb liquid buffer
      allocationCase = 'parked-chaos-for-divine';
      orders.push(
        buildChaosBufferOrder(remChaos, remEx, safeChaosRate, goldCfg, snapshotRates, false, locale),
      );
      leftoverCashExalted = availableCashExalted;
      headline = isFr
        ? `Stationner en Chaos en attendant 1 Divine Orb`
        : `Park cash in Chaos until 1 Divine Orb`;
      detail = isFr
        ? `Socle à ${Math.round(currentDivinePct)}% (< ${config.divineTargetPct}%), mais ${Math.round(availableCashExalted)}/${Math.round(safeDivRate)} ex disponibles.`
        : `Core at ${Math.round(currentDivinePct)}% (< ${config.divineTargetPct}%), with ${Math.round(availableCashExalted)}/${Math.round(safeDivRate)} ex available.`;
    }
  } else {
    // CASE B: Divine core already at or above target -> NO more Divine buys!
    growthBudgetExalted = availableCashExalted;
    const growthRes = buildGrowthOrders(
      growthBudgetExalted,
      remChaos,
      remEx,
      preferredBridgeId,
      snapshotRates,
      exchangeSnapshot,
      config,
      ignoredSet,
      goldCfg,
      locale,
      forceDiversify,
    );
    isSmallPoolFocused = growthRes.isSmallPoolFocused;
    smallPoolCandidate = growthRes.smallPoolCandidate;

    if (growthRes.orders.length > 0) {
      allocationCase = 'growth-allocation';
      orders.push(...growthRes.orders);
      leftoverCashExalted = growthRes.leftoverCashExalted;
      const gCount = growthRes.orders.length;
      headline = isFr
        ? `Socle Divine déjà à ${Math.round(currentDivinePct)}% (>= ${config.divineTargetPct}%) — réallocation vers ${gCount} ${gCount > 1 ? 'devises montantes' : 'devise montante'}`
        : `Divine core already at ${Math.round(currentDivinePct)}% (>= ${config.divineTargetPct}%) — allocate to ${gCount} ${gCount > 1 ? 'rising picks' : 'rising pick'}`;
      detail = isFr
        ? `Aucun achat de Divine supplémentaire. Investissements long terme conseillés.`
        : `No additional Divine purchase. Long-term picks recommended.`;
    } else {
      allocationCase = 'fallback-chaos';
      orders.push(
        buildChaosBufferOrder(remChaos, remEx, safeChaosRate, goldCfg, snapshotRates, true, locale),
      );
      leftoverCashExalted = availableCashExalted;
      headline = isFr
        ? `Socle atteint (${Math.round(currentDivinePct)}%) — conserver le surplus en Chaos`
        : `Target met (${Math.round(currentDivinePct)}%) — hold surplus in Chaos`;
      detail = isFr
        ? `Aucun candidat haussier liquide (H/M) ne respecte les critères de tendance et de prix.`
        : `No liquid rising (H/M) candidate meets the trend and ticket criteria.`;
    }
  }

  // Recompute exact percentage share of orders relative to allocated total for display clarity
  const allocatedOrdersSum = orders.reduce(
    (sum, o) => sum + (o.isHoldOnly ? 0 : o.allocatedExalted),
    0,
  );
  if (orders.length > 1) {
    const growthOnly = orders.filter((o) => o.role === 'growth');
    const growthSum = growthOnly.reduce((s, o) => s + o.allocatedExalted, 0);
    if (growthSum > 0) {
      for (const o of growthOnly) {
        o.allocationPct = roundTo((o.allocatedExalted / growthSum) * 100, 1);
      }
    }
  } else if (orders.length === 1 && allocatedOrdersSum > 0) {
    orders[0]!.allocationPct = 100;
  }

  const estimatedBuyGold = Math.round(
    orders.reduce((sum, o) => sum + o.estimatedGold, 0),
  );
  const projectedDivineExalted = divineBaseExalted + divinesToBuy * safeDivRate;
  const projectedDivinePct =
    totalInvestableExalted > 0
      ? roundTo((projectedDivineExalted / totalInvestableExalted) * 100, 1)
      : 0;

  const portfolio: CurrencyPortfolioState = {
    stockDivineExalted,
    divineFromSalesUnits: roundTo(totalDivineFromBlock1, 3),
    divineBaseExalted,
    heldGrowthExalted,
    heldSpareChaosUnits: roundTo(heldSpareChaosUnits, 2),
    farmReservesExalted: roundTo(farmReservesExalted, 2),
    farmReservesDivine: roundTo(farmReservesDivine, 2),
    availableCashExalted,
    totalInvestableExalted,
    currentDivinePct,
    heldGrowthPct,
    cashPct,
    divineTargetPct: config.divineTargetPct,
    projectedDivinePct,
    divineShortfallExalted,
  };

  const reallocation: CurrencyReallocationPlan = {
    allocationCase,
    headline,
    detail,
    availableChaosUnits: roundTo(totalChaosAvailable, 2),
    availableExaltedUnits: roundTo(leftoverExaltedUnits, 2),
    availableCashExalted,
    grossCashExalted,
    spentOnValidatedBuysExalted,
    completedOrders,
    spareChaosIncluded: includeSpareChaos,
    spareChaosInStock: roundTo(spareChaosInStock, 2),
    isSmallPoolFocused,
    smallPoolCandidate,
    growthBudgetExalted: roundTo(growthBudgetExalted, 2),
    leftoverCashExalted,
    estimatedBuyGold: Math.round(estimatedBuyGold + validatedBuyGold),
    orders,
  };

  const roundedSelectedEx = roundTo(selectedExalted, 2);
  const roundedSelectedDiv = roundTo(roundedSelectedEx / safeDivRate, 3);
  const coveragePct =
    totalLiquidableExalted > 0
      ? roundTo((roundedSelectedEx / totalLiquidableExalted) * 100, 1)
      : 0;
  const consolidationGold = Math.round(sweepGold + estimatedBuyGold);
  const totalGold = Math.round(salesGold + consolidationGold);

  const remainingExaltedAfterDiv = roundTo(
    Math.max(0, availableCashExalted - divinesToBuy * safeDivRate),
    2,
  );
  const nextDivineProgressPct = roundTo(
    Math.min(100, (remainingExaltedAfterDiv / safeDivRate) * 100),
    1,
  );

  const consolidation: CurrencyConsolidationSummary = {
    selectedCount,
    selectedExalted: roundedSelectedEx,
    selectedDivine: roundedSelectedDiv,
    selectedGold: totalGold,
    salesGold: Math.round(salesGold),
    consolidationGold,
    preferredBridge,
    preferredBridgeId,
    totalLiquidableExalted: roundTo(totalLiquidableExalted, 2),
    coveragePct,
    spareExaltedInStock: roundTo(spareExaltedInStock, 2),
    spareChaosInStock: roundTo(spareChaosInStock, 2),
    chaosFromSales: roundTo(chaosFromSales, 2),
    exaltedFromSales: roundTo(exaltedFromSales, 2),
    directDivinesFromSales: roundTo(totalDivineFromBlock1, 3),
    totalChaosAvailable,
    totalExaltedPool: roundTo(spareExaltedInStock + exaltedFromSales, 2),
    chaosToConvertForDivines,
    exToChaosNeeded: rawSweep ? rawSweep.sellQty : 0,
    totalAvailableExalted: availableCashExalted,
    convertableDivines: divinesToBuy,
    exaltedToConvertForDivines: roundTo(divinesToBuy * safeDivRate, 2),
    remainingExaltedAfterDiv,
    nextDivineProgressPct,
    divineInExalted: safeDivRate,
    divineInChaos: roundTo(safeDivInChaos, 2),
    chaosInExalted: safeChaosRate,
  };

  return {
    exaltedSweep: rawSweep,
    portfolio,
    reallocation,
    consolidation,
    validatedLeftovers,
    latestValidatedTradeTimestamp,
  };
}

/**
 * Recompute Block 1 sweep, Portfolio state, Block 2 reallocation, and summary live
 * when the user checks/unchecks rows or edits actual Ange proceeds.
 */
export function computeOptimizationBlocks(
  plan: CurrencyOptimizationPlan,
  selectedKeys: readonly string[] | ReadonlySet<string>,
  actualProceedsOverrides?: ActualProceedsOverridesMap,
  options?: {
    goldConfigOverride?: Partial<GoldFeeConfig>;
    includeSpareChaos?: boolean;
    forceDiversify?: boolean;
    locale?: CoreLocale;
  },
): RecomputeOptimizationBlocksResult {
  const keySet = selectedKeys instanceof Set ? selectedKeys : new Set(selectedKeys);
  const goldCfg = options?.goldConfigOverride
    ? mergeGoldConfig({ ...plan.goldConfig, ...options.goldConfigOverride })
    : plan.goldConfig;

  return evaluateBlocksFromSelection(
    plan.allCandidates,
    plan.holdRisingCandidates,
    keySet,
    actualProceedsOverrides,
    {
      config: plan.config,
      preferredBridge: plan.preferredBridge,
      preferredBridgeId: plan.preferredBridgeId,
      divineInStock: plan.divineInStock,
      spareExaltedInStock: plan.spareExaltedInStock,
      spareChaosInStock: plan.spareChaosInStock,
      includeSpareChaos: options?.includeSpareChaos ?? true,
      ...(options?.forceDiversify !== undefined ? { forceDiversify: options.forceDiversify } : {}),
      farmReservesExalted: plan.farmReservesExalted,
      farmReservesDivine: plan.farmReservesDivine,
      divineInExalted: plan.divineInExalted,
      divineInChaos: plan.divineInChaos,
      chaosInExalted: plan.chaosInExalted,
      totalLiquidableExalted: plan.consolidation.totalLiquidableExalted,
      snapshotRates: plan.snapshotRates,
      ...(plan.exchangeSnapshot ? { exchangeSnapshot: plan.exchangeSnapshot } : {}),
      goldCfg,
      locale: options?.locale ?? plan.locale,
    },
  );
}

/**
 * Backward-compatible helper returning only the updated summary metrics.
 */
export function summarizeOptimizationSelection(
  plan: CurrencyOptimizationPlan,
  selectedKeys: readonly string[] | ReadonlySet<string>,
  goldConfigOverride?: Partial<GoldFeeConfig>,
  actualProceedsOverrides?: ActualProceedsOverridesMap,
): CurrencyConsolidationSummary {
  return computeOptimizationBlocks(plan, selectedKeys, actualProceedsOverrides, {
    ...(goldConfigOverride ? { goldConfigOverride } : {}),
  }).consolidation;
}

/**
 * Pure, 100% local two-block Currency Portfolio Optimizer (v2).
 * - Block 1 (Purge): all eroding/stagnant exchangeable piles above reserve & minTradeExalted,
 *   with integer rounding-loss protection (> 12% triggers clean downward qty or Exalted fallback)
 *   and an explicit final Exalted -> Chaos sweep line.
 * - Block 2 (Reallocation): allocates cash (spare Chaos + spare/swept Exalt + Block 1 proceeds,
 *   honoring `actualProceedsOverrides`) toward the configured Divine core target (default 50%)
 *   and then across 2-3 liquid (H/M) rising growth currencies.
 */
export function buildCurrencyOptimizationPlan(
  summary: StashWealthSummary,
  snapshotRates: CurrencyRatesSnapshot,
  rawConfig?: Partial<CurrencyOptimizerConfig> | null,
  options: BuildCurrencyOptimizationPlanOptions = {},
): CurrencyOptimizationPlan {
  const config = sanitizeCurrencyOptimizerConfig(rawConfig);
  const ignoredSet = new Set(config.ignoredItems);
  const goldCfg = mergeGoldConfig(options.goldConfig);
  const locale: CoreLocale = options.locale ?? DEFAULT_CORE_LOCALE;

  const bridgeInfo = resolvePreferredDivineBridge(
    snapshotRates,
    options.exchangeSnapshot,
    goldCfg,
  );
  const {
    preferredBridge,
    preferredBridgeId,
    divineInExalted,
    chaosInExalted,
    divineInChaos,
    chaosGoldPerDiv,
    exaltGoldPerDiv,
  } = bridgeInfo;

  const buckets = new Map<string, AggregatedBucket>();

  for (const row of summary.rows) {
    const entry = row.primaryItem;
    if (isExcludedStashRow(entry)) {
      continue;
    }

    const matched = matchParsedItemToExchange(
      entry.parsedItem,
      snapshotRates,
      options.staticData,
    );
    if (!matched) {
      continue;
    }
    if (!matched.catalogEntry && !CORE_CURRENCY_IDS.has(matched.id)) {
      continue;
    }

    const unitExalted =
      matched.catalogEntry?.valueInExalted ?? snapshotRates.ratesInExalted[matched.id];
    if (
      typeof unitExalted !== 'number' ||
      !Number.isFinite(unitExalted) ||
      unitExalted <= 0
    ) {
      continue;
    }

    const displayName = matched.name || entry.typeLine;
    const key = normalizeOptimizerItemKey(displayName);
    if (!key) {
      continue;
    }

    const qty = Math.max(1, Math.floor(row.stackSize));
    const existing = buckets.get(key);
    if (existing) {
      existing.totalQty += qty;
      existing.tabNames.add(row.tabName);
      const iconCandidate = row.iconUrl ?? matched.catalogEntry?.icon;
      if (!existing.iconUrl && iconCandidate) {
        existing.iconUrl = iconCandidate;
      }
    } else {
      const iconUrl = row.iconUrl ?? matched.catalogEntry?.icon;
      const bucket: AggregatedBucket = {
        key,
        exchangeId: matched.id,
        name: displayName,
        category: matched.category || entry.category,
        totalQty: qty,
        unitExalted,
        primaryItem: entry,
        tabNames: new Set([row.tabName]),
      };
      if (iconUrl) {
        bucket.iconUrl = iconUrl;
      }
      buckets.set(key, bucket);
    }
  }

  const divineBucket = buckets.get(DIVINE_ORB_KEY);
  const divineInStock = divineBucket?.totalQty ?? 0;

  const exaltedBucket = buckets.get(EXALTED_ORB_KEY);
  const exaltedInStock = exaltedBucket?.totalQty ?? 0;
  const exaltedReserve = resolveCurrencyReserveQty('Exalted Orb', config);
  const spareExaltedInStock = Math.max(0, exaltedInStock - exaltedReserve);

  const chaosBucket = buckets.get(CHAOS_ORB_KEY);
  const chaosInStock = chaosBucket?.totalQty ?? 0;
  const chaosReserve = resolveCurrencyReserveQty('Chaos Orb', config);
  const rawSpareChaos = Math.max(0, chaosInStock - chaosReserve);

  const divSpark =
    snapshotRates.exchangeCatalog?.['divine']?.sparkline ??
    snapshotRates.sparklines?.['divine'];
  const chaosSpark =
    snapshotRates.exchangeCatalog?.['chaos']?.sparkline ??
    snapshotRates.sparklines?.['chaos'];
  const chaosTrend = computeDelta7dVsDivine('chaos', chaosSpark, divSpark);
  const chaosIsRising =
    chaosTrend.delta7dVsDiv !== null && chaosTrend.delta7dVsDiv > 0;

  // Exclude Chaos Orb from Block 1 purge whenever Chaos is the best pivot OR rising
  const chaosHeldAsCash = preferredBridgeId === 'chaos' || chaosIsRising;
  const spareChaosInStock = chaosHeldAsCash ? rawSpareChaos : 0;

  // Track total farm reserves value (excluded from portfolio allocation)
  let farmReservesExalted = 0;
  farmReservesExalted += Math.min(exaltedInStock, exaltedReserve);
  farmReservesExalted += Math.min(chaosInStock, chaosReserve) * chaosInExalted;

  const sellCandidates: CurrencyOptimizationCandidate[] = [];
  const holdRisingCandidates: CurrencyOptimizationCandidate[] = [];
  const belowThresholdCandidates: CurrencyOptimizationCandidate[] = [];
  const lowEfficiencyCandidates: CurrencyOptimizationCandidate[] = [];
  const ignoredCandidates: CurrencyOptimizationCandidate[] = [];
  const reservedCandidates: CurrencyOptimizationCandidate[] = [];

  for (const bucket of buckets.values()) {
    if (bucket.key === DIVINE_ORB_KEY || bucket.key === EXALTED_ORB_KEY) {
      continue;
    }
    if (bucket.key === CHAOS_ORB_KEY && chaosHeldAsCash) {
      continue;
    }

    const hasReserveOverride = Object.prototype.hasOwnProperty.call(
      config.reserveOverrides,
      bucket.key,
    );
    const reserveQty = resolveCurrencyReserveQty(bucket.name, config);
    const keptQty = Math.min(bucket.totalQty, reserveQty);
    farmReservesExalted += keptQty * bucket.unitExalted;

    const excessQty = Math.max(0, bucket.totalQty - reserveQty);
    const excessExalted = roundTo(excessQty * bucket.unitExalted, 2);
    const excessDivine = roundTo(excessExalted / divineInExalted, 3);
    const ignored = ignoredSet.has(bucket.key);

    const evaluated = evaluateCandidateTargetAndGold(
      bucket.exchangeId,
      bucket.unitExalted,
      excessQty,
      excessExalted,
      config.minTradeExalted,
      bucket.primaryItem,
      snapshotRates,
      preferredBridgeId,
      divineInExalted,
      chaosInExalted,
      {
        ...(options.staticData ? { staticData: options.staticData } : {}),
        ...(options.exchangeSnapshot ? { exchangeSnapshot: options.exchangeSnapshot } : {}),
        goldCfg,
      },
    );

    const sellExalted = roundTo(evaluated.sellQty * bucket.unitExalted, 2);

    let sortScore = sellExalted;
    if (evaluated.trend7dVsDivPct !== null && evaluated.trend7dVsDivPct <= -5) {
      const fallingBonus = Math.min(0.25, Math.abs(evaluated.trend7dVsDivPct) / 100);
      sortScore *= 1 + fallingBonus;
    }
    if (evaluated.estimatedGold > 0 && evaluated.exPer1kGold < 6) {
      sortScore *= 0.85;
    }

    let recommendation: CurrencyOptimizationRecommendation;
    if (excessQty <= 0 || excessExalted < config.minTradeExalted) {
      recommendation = 'below-threshold';
    } else if (
      evaluated.trend7dVsDivPct !== null &&
      evaluated.trend7dVsDivPct >= config.holdRisingThresholdPct
    ) {
      recommendation = 'hold-rising';
    } else if (
      evaluated.estimatedGold > 0 &&
      evaluated.exPer1kGold < LOW_EFFICIENCY_EX_PER_1K_GOLD
    ) {
      recommendation = 'low-efficiency';
    } else {
      recommendation = 'sell';
    }

    const candidate: CurrencyOptimizationCandidate = {
      key: bucket.key,
      exchangeId: bucket.exchangeId,
      name: bucket.name,
      category: bucket.category,
      totalQty: bucket.totalQty,
      reserveQty,
      hasReserveOverride,
      excessQty,
      sellQty: evaluated.sellQty,
      leftoverQty: evaluated.leftoverQty,
      unitExalted: roundTo(bucket.unitExalted, 4),
      excessExalted,
      excessDivine,
      sellExalted,
      roundingLossPct: evaluated.roundingLossPct,
      roundingAdjusted: evaluated.roundingAdjusted,
      roundingFallbackToExalt: evaluated.roundingFallbackToExalt,
      trend7dVsDivPct: evaluated.trend7dVsDivPct,
      liquidityTier: evaluated.liquidityTier,
      estimatedGold: evaluated.estimatedGold,
      exPer1kGold: evaluated.exPer1kGold,
      targetCurrency: evaluated.targetCurrency,
      targetCurrencyId: evaluated.targetCurrencyId,
      estimatedTargetQty: evaluated.estimatedTargetQty,
      recommendation,
      ignored,
      slightlyPositive:
        evaluated.trend7dVsDivPct !== null &&
        evaluated.trend7dVsDivPct >= SLIGHT_RISE_UNCHECKED_PCT &&
        evaluated.trend7dVsDivPct < config.holdRisingThresholdPct,
      defaultSelected: false,
      sortScore: roundTo(sortScore, 2),
      tabNames: [...bucket.tabNames].sort((a, b) => a.localeCompare(b)),
    };
    if (bucket.iconUrl) {
      candidate.iconUrl = bucket.iconUrl;
    }

    if (ignored) {
      ignoredCandidates.push(candidate);
    } else if (excessQty <= 0) {
      reservedCandidates.push(candidate);
    } else if (recommendation === 'below-threshold') {
      belowThresholdCandidates.push(candidate);
    } else if (recommendation === 'hold-rising') {
      holdRisingCandidates.push(candidate);
    } else if (recommendation === 'low-efficiency') {
      lowEfficiencyCandidates.push(candidate);
    } else {
      sellCandidates.push(candidate);
    }
  }

  const byImpactDesc = (
    a: CurrencyOptimizationCandidate,
    b: CurrencyOptimizationCandidate,
  ): number => {
    if (b.sortScore !== a.sortScore) return b.sortScore - a.sortScore;
    if (b.sellExalted !== a.sellExalted) return b.sellExalted - a.sellExalted;
    return a.name.localeCompare(b.name);
  };

  sellCandidates.sort(byImpactDesc);
  holdRisingCandidates.sort(byImpactDesc);
  belowThresholdCandidates.sort(byImpactDesc);
  lowEfficiencyCandidates.sort(byImpactDesc);
  ignoredCandidates.sort(byImpactDesc);
  reservedCandidates.sort((a, b) => b.totalQty * b.unitExalted - a.totalQty * a.unitExalted);

  // Block 1 (Purge): auto-check ONLY eroding or flat items (< +2% vs Div);
  // keep slightly positive items (+2%..holdRisingThresholdPct) visible but unchecked by default.
  const defaultSelectedKeys: string[] = [];
  for (const candidate of sellCandidates) {
    if (candidate.slightlyPositive) {
      candidate.defaultSelected = false;
      candidate.recommendation = 'sell';
    } else {
      candidate.defaultSelected = true;
      candidate.recommendation = 'sell-priority';
      defaultSelectedKeys.push(candidate.key);
    }
  }

  const totalLiquidableExalted = sellCandidates.reduce(
    (sum, c) => sum + c.sellExalted,
    0,
  );
  const allCandidates: CurrencyOptimizationCandidate[] = [
    ...sellCandidates,
    ...holdRisingCandidates,
    ...lowEfficiencyCandidates,
    ...belowThresholdCandidates,
    ...ignoredCandidates,
    ...reservedCandidates,
  ];

  const roundedFarmReservesEx = roundTo(farmReservesExalted, 2);
  const roundedFarmReservesDiv = roundTo(roundedFarmReservesEx / divineInExalted, 2);

  const blocks = evaluateBlocksFromSelection(
    allCandidates,
    holdRisingCandidates,
    new Set(defaultSelectedKeys),
    options.actualProceedsOverrides,
    {
      config,
      preferredBridge,
      preferredBridgeId,
      divineInStock,
      spareExaltedInStock,
      spareChaosInStock,
      includeSpareChaos: options.includeSpareChaos ?? true,
      ...(options.forceDiversify !== undefined ? { forceDiversify: options.forceDiversify } : {}),
      farmReservesExalted: roundedFarmReservesEx,
      farmReservesDivine: roundedFarmReservesDiv,
      divineInExalted,
      divineInChaos,
      chaosInExalted,
      totalLiquidableExalted,
      snapshotRates,
      ...(options.exchangeSnapshot ? { exchangeSnapshot: options.exchangeSnapshot } : {}),
      goldCfg,
      locale,
    },
  );

  const result: CurrencyOptimizationPlan = {
    config,
    preferredBridge,
    preferredBridgeId,
    bridgeGoldPerDivine: preferredBridgeId === 'chaos' ? chaosGoldPerDiv : exaltGoldPerDiv,
    altBridgeGoldPerDivine: preferredBridgeId === 'chaos' ? exaltGoldPerDiv : chaosGoldPerDiv,
    divineInExalted,
    divineInChaos: roundTo(divineInChaos, 2),
    chaosInExalted,
    divineInStock,
    exaltedInStock,
    exaltedReserve,
    spareExaltedInStock,
    chaosInStock,
    chaosReserve,
    spareChaosInStock,
    farmReservesExalted: roundedFarmReservesEx,
    farmReservesDivine: roundedFarmReservesDiv,
    sellCandidates,
    exaltedSweep: blocks.exaltedSweep,
    holdRisingCandidates,
    belowThresholdCandidates,
    lowEfficiencyCandidates,
    ignoredCandidates,
    reservedCandidates,
    allCandidates,
    defaultSelectedKeys,
    portfolio: blocks.portfolio,
    reallocation: blocks.reallocation,
    consolidation: blocks.consolidation,
    snapshotRates,
    locale,
    goldConfig: goldCfg,
  };
  if (options.exchangeSnapshot) {
    result.exchangeSnapshot = options.exchangeSnapshot;
  }
  return result;
}
