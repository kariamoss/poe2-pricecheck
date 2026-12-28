import {
  normalizeCurrencyId,
  toBestCurrency,
  type CurrencyRatesSnapshot,
} from '../data/currency-rates.js';
import type { TradeStaticCategory } from '../data/trade-data.js';
import {
  lookupUniquePriceEntry,
  lookupUniquePriceExalted,
  type UniquePricesSnapshot,
} from '../data/unique-prices.js';
import { matchParsedItemToExchange } from '../pricing/currency-exchange-client.js';
import { isDirectCurrencyItem } from '../trade/query-builder.js';
import { filterEntriesByTab } from './trade-item-adapter.js';
import {
  DEFAULT_STASH_CACHE_MAX_AGE_MS,
  DEFAULT_STASH_LOW_VALUE_TTL_MS,
  DEFAULT_STASH_PRICE_TTL_MS,
  DEFAULT_WAYSTONE_TIER_PRICES_EX,
  STASH_LOW_VALUE_TTL_THRESHOLD_EX,
  STASH_STANDARD_GRID_COLS,
  STASH_STANDARD_GRID_ROWS,
  type CachedItemPrice,
  type StashItemEntry,
  type StashPriceSource,
  type StashScanSnapshot,
} from './types.js';

export interface PlanStashPricingOptions {
  /** Freshness TTL for cached item prices (default: 24h) */
  ttlMs?: number;
  /** Optional static Trade2 catalog to resolve currency aliases cleanly */
  staticData?: TradeStaticCategory[];
  /** Ignore cache hits and force recomputing snapshot/queue items */
  forceRefresh?: boolean;
  /**
   * When `false` (default for fast multi-tab Wealth View), only valid cache hits and
   * local snapshot prices are used — uncovered rares/items stay in `unpricedEntries`
   * with 0 Trade2 requests queued.
   */
  priceRaresViaTrade2?: boolean;
  /** Optional override table for Waystone tier baseline values in Exalted Orbs */
  waystoneTierPricesEx?: Readonly<Record<number, number>>;
  /** Optional `poe2scout` Unique baseline prices snapshot (0 Trade2 requests). */
  uniquePrices?: UniquePricesSnapshot | null;
}

export interface StashTotalsSummary {
  totalValueExalted: number;
  totalValueDivine: number;
  pricedCount: number;
  pendingCount: number;
  unpricedCount: number;
  noListingsCount: number;
}

export interface StashPricingPlan {
  cacheHits: Array<{ entry: StashItemEntry; price: CachedItemPrice }>;
  snapshotPriced: Array<{ entry: StashItemEntry; price: CachedItemPrice }>;
  tradeQueue: StashItemEntry[];
  unpricedEntries: StashItemEntry[];
  mergedCache: Record<string, CachedItemPrice>;
  totals: StashTotalsSummary;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function formatStashCompactPrice(
  exaltedAmount: number,
  rates: Pick<CurrencyRatesSnapshot, 'divineInExalted' | 'ratesInExalted'>,
): string {
  if (!Number.isFinite(exaltedAmount) || exaltedAmount <= 0) {
    return '0 ex';
  }
  const best = toBestCurrency(exaltedAmount, rates.ratesInExalted, { decimals: 2 });
  const unit = best.currency === 'divine' ? 'div' : 'ex';
  const amount =
    Math.abs(best.rawAmount) >= 10
      ? Math.round(best.rawAmount)
      : roundTo(best.rawAmount, 1);
  return `${amount} ${unit}`;
}

/**
 * Compute the persistent cache TTL for a Trade2 / `no-listings` stash price entry:
 * - `no-listings` or `trade2` with `unitExalted < 2 ex`: **7 days**
 * - `trade2` with `unitExalted >= 2 ex`: **24 hours**
 */
export function resolveTrade2PriceTtlMs(
  source: StashPriceSource,
  unitExalted: number | undefined,
): number {
  if (source === 'no-listings') {
    return DEFAULT_STASH_LOW_VALUE_TTL_MS;
  }
  if (
    source === 'trade2' &&
    typeof unitExalted === 'number' &&
    Number.isFinite(unitExalted) &&
    unitExalted < STASH_LOW_VALUE_TTL_THRESHOLD_EX
  ) {
    return DEFAULT_STASH_LOW_VALUE_TTL_MS;
  }
  return DEFAULT_STASH_PRICE_TTL_MS;
}

export function isCachedPriceFresh(
  cached: CachedItemPrice | undefined,
  now: number,
  stackSize = 1,
): cached is CachedItemPrice {
  if (!cached) {
    return false;
  }
  const hasExplicitCustomTtl =
    Number.isFinite(cached.staleAfterMs) &&
    cached.staleAfterMs > 0 &&
    cached.staleAfterMs !== DEFAULT_STASH_PRICE_TTL_MS;
  const safeStack = Math.max(1, Math.floor(stackSize));
  const unitExalted =
    typeof cached.estimatedExalted === 'number' && Number.isFinite(cached.estimatedExalted)
      ? cached.estimatedExalted / safeStack
      : undefined;
  const ttl = hasExplicitCustomTtl
    ? cached.staleAfterMs
    : cached.source === 'trade2' || cached.source === 'no-listings'
      ? resolveTrade2PriceTtlMs(cached.source, unitExalted)
      : Number.isFinite(cached.staleAfterMs) && cached.staleAfterMs > 0
        ? cached.staleAfterMs
        : DEFAULT_STASH_PRICE_TTL_MS;
  return now - cached.pricedAt < ttl;
}

/**
 * Remove cache entries older than `maxAgeMs` (default: 7 days).
 */
export function purgeStaleStashCache(
  cache: Record<string, CachedItemPrice>,
  now: number,
  maxAgeMs = DEFAULT_STASH_CACHE_MAX_AGE_MS,
): Record<string, CachedItemPrice> {
  const out: Record<string, CachedItemPrice> = {};
  for (const [itemId, entry] of Object.entries(cache)) {
    if (!entry || typeof entry.pricedAt !== 'number' || !Number.isFinite(entry.pricedAt)) {
      continue;
    }
    if (now - entry.pricedAt <= maxAgeMs) {
      out[itemId] = entry;
    }
  }
  return out;
}

export function buildCachedPriceFromExalted(
  itemId: string,
  estimatedExalted: number,
  rates: CurrencyRatesSnapshot,
  options: {
    source: StashPriceSource;
    confidence: number;
    pricedAt: number;
    staleAfterMs?: number;
    displayPrice?: string;
  },
): CachedItemPrice {
  const safeEx = Number.isFinite(estimatedExalted) && estimatedExalted >= 0 ? estimatedExalted : 0;
  const chaosRate = rates.chaosInExalted > 0 ? rates.chaosInExalted : 0;
  const divineRate = rates.divineInExalted > 0 ? rates.divineInExalted : 0;

  const entry: CachedItemPrice = {
    itemId,
    estimatedExalted: roundTo(safeEx, 4),
    displayPrice: options.displayPrice ?? formatStashCompactPrice(safeEx, rates),
    confidence: options.confidence,
    source: options.source,
    pricedAt: options.pricedAt,
    staleAfterMs: options.staleAfterMs ?? DEFAULT_STASH_PRICE_TTL_MS,
  };
  if (chaosRate > 0) {
    entry.estimatedChaos = roundTo(safeEx / chaosRate, 4);
  }
  if (divineRate > 0) {
    entry.estimatedDivine = roundTo(safeEx / divineRate, 4);
  }
  return entry;
}

function toSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const INSTANT_KEYWORD_REGEX =
  /\b(rune|omen|essence|soul core|catalyst|distilled|emotion|splinter|breachstone|simulacrum|idol|delirium|expedition|logbook|verisium|forgemark|fragment|crisis|tablet splinter|key|orb|shard|prism|scrap|whetstone|bauble|etcher|scroll)\b/i;

function isWaystoneEntry(entry: StashItemEntry): boolean {
  return (
    entry.category === 'map.waystone' ||
    entry.parsedItem.category === 'map.waystone' ||
    /\bwaystone\b/i.test(entry.typeLine)
  );
}

export function extractWaystoneTier(entry: StashItemEntry): number | null {
  const propTier = entry.parsedItem.properties.waystoneTier;
  if (typeof propTier === 'number' && Number.isFinite(propTier) && propTier >= 1) {
    return Math.min(16, Math.floor(propTier));
  }
  const tierRegex = /(?:waystone\s+)?\(?\s*tier\s*[:\s]*(\d+)\s*\)?/i;
  for (const text of [entry.typeLine, entry.parsedItem.typeLine, entry.parsedItem.rawText]) {
    if (!text) continue;
    const match = tierRegex.exec(text);
    if (match?.[1]) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed >= 1) {
        return Math.min(16, parsed);
      }
    }
  }
  // PoE2 fallback: Monster Level 65..80 corresponds to Waystone Tier 1..16
  if (isWaystoneEntry(entry)) {
    const mlvl = entry.parsedItem.properties.areaLevel;
    if (typeof mlvl === 'number' && Number.isFinite(mlvl) && mlvl >= 65) {
      return Math.min(16, Math.max(1, Math.floor(mlvl) - 64));
    }
  }
  return null;
}

function isInstantStackableCandidate(
  entry: StashItemEntry,
  snapshotCatalog: CurrencyRatesSnapshot,
  staticData?: TradeStaticCategory[],
): boolean {
  const { category, rarity, parsedItem, typeLine } = entry;
  if (rarity === 'Currency' || category.startsWith('currency')) {
    return true;
  }
  if (
    category === 'map.fragment' ||
    category === 'map.bosskey' ||
    category === 'map.breachstone'
  ) {
    return true;
  }
  if (isDirectCurrencyItem(parsedItem)) {
    return true;
  }
  if (
    category.startsWith('gem.') &&
    (/uncut/i.test(typeLine) || /lineage/i.test(parsedItem.itemClass) || /support/i.test(parsedItem.itemClass))
  ) {
    return true;
  }
  if (rarity === 'Normal' && INSTANT_KEYWORD_REGEX.test(typeLine)) {
    return true;
  }
  // Never mis-match rare/magic/unique gear, jewels, flasks, or tablets against exchange catalog
  if (
    rarity === 'Rare' ||
    rarity === 'Magic' ||
    parsedItem.isUnique ||
    category.startsWith('weapon.') ||
    category.startsWith('armour.') ||
    category.startsWith('accessory.') ||
    category.startsWith('flask') ||
    category === 'jewel' ||
    category === 'map.tablet' ||
    category === 'sanctum.relic'
  ) {
    return false;
  }
  // Any non-equipment item directly listed in the exchange catalog (including internal IDs matched by name,
  // e.g. Forgemarks `Sanguar Resin` -> `crimson-copper`).
  if (matchParsedItemToExchange(parsedItem, snapshotCatalog, staticData) !== null) {
    return true;
  }
  const lower = typeLine.trim().toLowerCase();
  const slug = toSlug(typeLine);
  if (snapshotCatalog.exchangeCatalog?.[lower] || snapshotCatalog.exchangeCatalog?.[slug]) {
    return true;
  }
  return false;
}

function hasDetectedVariableRolls(entry: StashItemEntry): boolean {
  if (entry.hasVariableRolls === true) {
    return true;
  }
  if (entry.parsedItem.mods.some((m) => m.roll !== undefined && !m.roll.isFixed)) {
    return true;
  }
  return false;
}

function lookupRateInSnapshot(
  candidates: string[],
  rates: CurrencyRatesSnapshot,
): number | undefined {
  for (const key of candidates) {
    if (!key) continue;
    const catEntry = rates.exchangeCatalog?.[key];
    if (
      catEntry &&
      typeof catEntry.valueInExalted === 'number' &&
      Number.isFinite(catEntry.valueInExalted) &&
      catEntry.valueInExalted > 0
    ) {
      return catEntry.valueInExalted;
    }
    const direct = rates.ratesInExalted[key];
    if (typeof direct === 'number' && Number.isFinite(direct) && direct > 0) {
      return direct;
    }
  }
  return undefined;
}

/**
 * Resolve a local baseline price for a non-unique Waystone by tier (`T1–T16`).
 */
export function lookupWaystoneTierPriceExalted(
  entry: StashItemEntry,
  snapshotCatalog: CurrencyRatesSnapshot,
  tierPrices: Readonly<Record<number, number>> = DEFAULT_WAYSTONE_TIER_PRICES_EX,
): number | null {
  if (entry.parsedItem.isUnique || !isWaystoneEntry(entry)) {
    return null;
  }
  const tier = extractWaystoneTier(entry);
  if (tier === null) {
    return null;
  }
  const fromSnapshot = lookupRateInSnapshot(
    [
      `waystone-tier-${tier}`,
      `waystone (tier ${tier})`,
      `waystone-t${tier}`,
    ],
    snapshotCatalog,
  );
  if (fromSnapshot !== undefined) {
    return fromSnapshot;
  }
  const fallback = tierPrices[tier];
  return typeof fallback === 'number' && Number.isFinite(fallback) && fallback > 0
    ? fallback
    : null;
}

/**
 * Resolve a local snapshot unit price in Exalted Orbs without consuming Trade2 quota.
 * Covers currencies, essences, runes, soul cores, idols, omens, ritual items, fragments,
 * breachstones, simulacrum, splinters, distilled emotions, catalysts, uncut/lineage gems,
 * base Waystones (T1–T16), and fixed-roll uniques present in `snapshotCatalog`.
 */
export function lookupSnapshotUnitPriceExalted(
  entry: StashItemEntry,
  snapshotCatalog: CurrencyRatesSnapshot,
  staticData?: TradeStaticCategory[],
  waystoneTierPrices?: Readonly<Record<number, number>>,
  uniquePrices?: UniquePricesSnapshot | null,
): number | null {
  const { parsedItem, typeLine, name } = entry;

  // 1) Stackable currencies & specialized exchange tabs (uses the exact same resolver as price-check)
  if (isInstantStackableCandidate(entry, snapshotCatalog, staticData)) {
    const matched = matchParsedItemToExchange(parsedItem, snapshotCatalog, staticData);
    if (matched) {
      const catVal = matched.catalogEntry?.valueInExalted;
      if (typeof catVal === 'number' && Number.isFinite(catVal) && catVal > 0) {
        return catVal;
      }
      const directVal = snapshotCatalog.ratesInExalted[matched.id];
      if (typeof directVal === 'number' && Number.isFinite(directVal) && directVal > 0) {
        return directVal;
      }
    }
    const keys: string[] = [];
    try {
      keys.push(normalizeCurrencyId(typeLine, staticData));
    } catch {
      // Fall back to slug/lowercase keys
    }
    const lower = typeLine.trim().toLowerCase();
    const slug = toSlug(typeLine);
    keys.push(lower, slug);
    const unitEx = lookupRateInSnapshot(keys, snapshotCatalog);
    return unitEx ?? null;
  }

  // 2) Non-unique Waystones priced locally by tier (T1–T16)
  const waystoneEx = lookupWaystoneTierPriceExalted(entry, snapshotCatalog, waystoneTierPrices);
  if (waystoneEx !== null) {
    return waystoneEx;
  }

  // 3) Standard non-corrupted Uniques resolved via poe2scout Unique snapshot or exchange catalog
  if (parsedItem.isUnique && !parsedItem.states.corrupted) {
    const scoutUniqueEx = lookupUniquePriceExalted(name, typeLine, uniquePrices);
    if (scoutUniqueEx !== null) {
      return scoutUniqueEx;
    }
    if (!hasDetectedVariableRolls(entry)) {
      const matched = matchParsedItemToExchange(parsedItem, snapshotCatalog, staticData);
      if (matched) {
        const catVal = matched.catalogEntry?.valueInExalted;
        if (typeof catVal === 'number' && Number.isFinite(catVal) && catVal > 0) {
          return catVal;
        }
        const directVal = snapshotCatalog.ratesInExalted[matched.id];
        if (typeof directVal === 'number' && Number.isFinite(directVal) && directVal > 0) {
          return directVal;
        }
      }
      const keys: string[] = [];
      for (const raw of [name, typeLine]) {
        if (!raw || !raw.trim()) continue;
        keys.push(raw.trim().toLowerCase(), toSlug(raw));
      }
      const unitEx = lookupRateInSnapshot(keys, snapshotCatalog);
      return unitEx ?? null;
    }
  }

  return null;
}

/**
 * Select ALL items currently lacking a resolved price (`!cached` or `source === 'unpriced'`)
 * for an optional tab filter — intentionally NOT excluding non-Rare items so `Djinn Barya`,
 * `Inscribed Ultimatum`, bases, magic jewels, and variable uniques are all eligible for Trade2
 * lookup with `forceSearch: true`.
 */
export function selectUnpricedItemsForTrade2(
  items: readonly StashItemEntry[],
  priceCache: Record<string, CachedItemPrice>,
  tabFilter?: string | null,
): StashItemEntry[] {
  const scoped =
    tabFilter && tabFilter.trim().length > 0
      ? filterEntriesByTab(items, tabFilter)
      : [...items];
  return scoped.filter((item) => {
    const cached = priceCache[item.itemId];
    return !cached || cached.source === 'unpriced';
  });
}

/**
 * Compute aggregate stash totals (`totalValueExalted`, `totalValueDivine`,
 * `pricedCount`, `pendingCount`, `unpricedCount`) from the current item list and price cache.
 */
export function computeStashTotals(
  items: readonly StashItemEntry[],
  priceCache: Record<string, CachedItemPrice>,
  rates: CurrencyRatesSnapshot,
  pendingCountOverride?: number,
): StashTotalsSummary {
  let totalValueExalted = 0;
  let pricedCount = 0;
  let unpricedCount = 0;
  let noListingsCount = 0;

  for (const item of items) {
    const cached = priceCache[item.itemId];
    if (!cached || cached.source === 'unpriced') {
      unpricedCount++;
      continue;
    }
    if (cached.source === 'no-listings') {
      noListingsCount++;
      continue;
    }
    pricedCount++;
    if (typeof cached.estimatedExalted === 'number' && Number.isFinite(cached.estimatedExalted)) {
      totalValueExalted += cached.estimatedExalted;
    }
  }

  const divineRate = rates.divineInExalted > 0 ? rates.divineInExalted : 0;
  const totalValueDivine = divineRate > 0 ? totalValueExalted / divineRate : 0;

  return {
    totalValueExalted: roundTo(totalValueExalted, 2),
    totalValueDivine: roundTo(totalValueDivine, 3),
    pricedCount,
    pendingCount: pendingCountOverride ?? unpricedCount,
    unpricedCount,
    noListingsCount,
  };
}

/**
 * Pure partitioning planner for a stash scan:
 * 1) valid cache hit by `itemId` (not expired) -> 0 request
 * 2) instant local snapshot pricing (multiplied by `stackSize`) -> 0 Trade2 request
 * 3) remaining items:
 *    - queued in `tradeQueue` when `priceRaresViaTrade2 === true`
 *    - kept in `unpricedEntries` (0 Trade2 requests) when `priceRaresViaTrade2 === false` (default)
 */
export function planStashPricing(
  entries: readonly StashItemEntry[],
  existingCache: Record<string, CachedItemPrice>,
  snapshotCatalog: CurrencyRatesSnapshot,
  now: number,
  options: PlanStashPricingOptions = {},
): StashPricingPlan {
  const ttlMs = options.ttlMs ?? DEFAULT_STASH_PRICE_TTL_MS;
  const forceRefresh = options.forceRefresh ?? false;
  const priceRaresViaTrade2 = options.priceRaresViaTrade2 ?? false;
  const mergedCache: Record<string, CachedItemPrice> = { ...existingCache };

  const cacheHits: StashPricingPlan['cacheHits'] = [];
  const snapshotPriced: StashPricingPlan['snapshotPriced'] = [];
  const tradeQueue: StashItemEntry[] = [];
  const unpricedEntries: StashItemEntry[] = [];

  for (const entry of entries) {
    // 1) Persistent cache hit ONLY for verified Trade2 prices or confirmed `no-listings`.
    //    `source: 'snapshot'` entries are always recomputed on the fly (0 quota) so fresh
    //    rates and `isSubExaltedFloor` flags apply immediately without waiting 24h.
    const cached = existingCache[entry.itemId];
    if (
      !forceRefresh &&
      isCachedPriceFresh(cached, now, entry.stackSize) &&
      (cached.source === 'trade2' || cached.source === 'no-listings')
    ) {
      cacheHits.push({ entry, price: cached });
      continue;
    }

    // 2) Instant local snapshot pricing (currencies, essences, runes, omens, fragments, waystones, standard uniques)
    const uniqueEntry =
      entry.parsedItem.isUnique && !entry.parsedItem.states.corrupted
        ? lookupUniquePriceEntry(entry.name, entry.typeLine, options.uniquePrices)
        : null;
    const isSubExFloor = Boolean(uniqueEntry?.isSubExaltedFloor);
    const unitEx = uniqueEntry
      ? uniqueEntry.priceExalted
      : lookupSnapshotUnitPriceExalted(
          entry,
          snapshotCatalog,
          options.staticData,
          options.waystoneTierPricesEx,
          options.uniquePrices,
        );
    if (unitEx !== null) {
      const stack = Math.max(1, Math.floor(entry.stackSize));
      const totalEx = unitEx * stack;
      const isWaystone = isWaystoneEntry(entry);
      const displayPrice =
        isSubExFloor && stack === 1
          ? '<= 1 ex'
          : formatStashCompactPrice(totalEx, snapshotCatalog);
      const price = buildCachedPriceFromExalted(
        entry.itemId,
        totalEx,
        snapshotCatalog,
        {
          source: 'snapshot',
          confidence: isSubExFloor
            ? 35
            : isWaystone
              ? 60
              : entry.parsedItem.isUnique
                ? 75
                : 95,
          pricedAt: now,
          staleAfterMs: ttlMs,
          displayPrice,
        },
      );
      if (isSubExFloor) {
        price.isSubExaltedFloor = true;
      }
      mergedCache[entry.itemId] = price;
      snapshotPriced.push({ entry, price });
      continue;
    }

    // Preserve fresh 'unpriced' cache hit only when NOT doing a Trade2 pass
    if (
      !forceRefresh &&
      !priceRaresViaTrade2 &&
      cached?.source === 'unpriced' &&
      isCachedPriceFresh(cached, now, entry.stackSize)
    ) {
      cacheHits.push({ entry, price: cached });
      continue;
    }

    // 3) Either queue for background Trade2 pricing or leave cleanly unpriced (fast Wealth mode)
    if (priceRaresViaTrade2) {
      tradeQueue.push(entry);
    } else {
      unpricedEntries.push(entry);
    }
  }

  // Only count prices matching the current tab/scan entries
  const tabPriceView: Record<string, CachedItemPrice> = {};
  for (const hit of cacheHits) {
    tabPriceView[hit.entry.itemId] = hit.price;
  }
  for (const snap of snapshotPriced) {
    tabPriceView[snap.entry.itemId] = snap.price;
  }

  const totals = computeStashTotals(
    entries,
    tabPriceView,
    snapshotCatalog,
    tradeQueue.length,
  );

  return {
    cacheHits,
    snapshotPriced,
    tradeQueue,
    unpricedEntries,
    mergedCache,
    totals,
  };
}

export function buildStashScanSnapshot(params: {
  league: string;
  accountName: string;
  tabName: string;
  items: StashItemEntry[];
  priceCache: Record<string, CachedItemPrice>;
  rates: CurrencyRatesSnapshot;
  scannedAt: number;
  discoveredTabs?: string[];
  truncated?: boolean;
  totalReported?: number;
  pendingCount?: number;
}): StashScanSnapshot {
  const totals = computeStashTotals(
    params.items,
    params.priceCache,
    params.rates,
    params.pendingCount,
  );
  const snapshot: StashScanSnapshot = {
    league: params.league,
    accountName: params.accountName,
    tabName: params.tabName,
    tabType: 'standard',
    gridCols: STASH_STANDARD_GRID_COLS,
    gridRows: STASH_STANDARD_GRID_ROWS,
    scannedAt: params.scannedAt,
    items: params.items,
    totalValueExalted: totals.totalValueExalted,
    totalValueDivine: totals.totalValueDivine,
    pricedCount: totals.pricedCount,
    pendingCount: totals.pendingCount,
    unpricedCount: totals.unpricedCount,
  };
  if (params.discoveredTabs && params.discoveredTabs.length > 0) {
    snapshot.discoveredTabs = [...params.discoveredTabs];
  }
  if (params.truncated !== undefined) {
    snapshot.truncated = params.truncated;
  }
  if (params.totalReported !== undefined) {
    snapshot.totalReported = params.totalReported;
  }
  return snapshot;
}
