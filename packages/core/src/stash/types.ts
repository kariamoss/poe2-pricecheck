import type { ItemRarity, ParsedItem } from '../parser/item-parser.js';

export type StashTabType = 'standard' | 'quad' | 'currency';

export type InferredStashTabType =
  | 'currency'
  | 'essence'
  | 'fragment'
  | 'rune'
  | 'ritual'
  | 'map'
  | 'unique'
  | 'stash';

export const STASH_STANDARD_GRID_COLS = 12;
export const STASH_STANDARD_GRID_ROWS = 12;
export const DEFAULT_STASH_PRICE_TTL_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_STASH_LOW_VALUE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const STASH_LOW_VALUE_TTL_THRESHOLD_EX = 2;
export const DEFAULT_STASH_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const DEFAULT_STASH_TRASH_THRESHOLD_EX = 5;
export const STASH_HISTORY_MAX_ENTRIES = 90;
export const STASH_HISTORY_DEDUP_WINDOW_MS = 15 * 60 * 1000;

export const STASH_PARTITION_CATEGORIES = [
  'currency',
  'map',
  'jewel',
  'weapon',
  'armour',
  'accessory',
  'flask',
] as const;

export type StashPartitionCategory = (typeof STASH_PARTITION_CATEGORIES)[number];

export type StashScanGroupId =
  | 'currency'
  | 'runes'
  | 'ritual_fragments'
  | 'maps'
  | 'uniques'
  | 'gear';

export interface StashScanGroupDef {
  id: StashScanGroupId;
  /** Official Trade2 `type_filters.filters.category.option` IDs (verified in `VALID_TRADE2_CATEGORIES`). */
  categories: readonly string[];
  /** Optional Trade2 `type_filters.filters.rarity.option` filter (e.g. `'unique'` for the dedicated Uniques tab). */
  rarity?: string;
  defaultEnabled: boolean;
}

/**
 * Disjoint, non-overlapping PoE2 Trade2 scan groups:
 * - `currency`: base currencies, Essences, Catalysts, Emotions, Runes, Soul Cores, Idols, Omens (`currency` includes all `currency.*`)
 * - `runes`: logical UI pill populated locally from `currency` (0 redundant `/search`; single-group refresh uses `currency.socketable`)
 * - `ritual_fragments`: Fragments, Breachstones, Boss Keys (Omens already covered by `currency`)
 * - `maps`: Waystones, Precursor Tablets, Logbooks, Barya, Ultimatum
 * - `uniques`: dedicated Uniques pill (`type_filters.filters.rarity.option = "unique"` in fallback `> 100`, 1 `/search` without enabling `gear`)
 * - `gear`: non-unique Weapons, Armour, Accessories, Jewels, Flasks, Gems, Relics (disabled by default)
 */
export const STASH_SCAN_GROUPS: readonly StashScanGroupDef[] = [
  {
    id: 'currency',
    categories: ['currency'],
    defaultEnabled: true,
  },
  {
    id: 'runes',
    categories: [],
    defaultEnabled: true,
  },
  {
    id: 'ritual_fragments',
    categories: ['map.fragment', 'map.breachstone', 'map.bosskey'],
    defaultEnabled: true,
  },
  {
    id: 'maps',
    categories: ['map.waystone', 'map.tablet', 'map.logbook', 'map.barya', 'map.ultimatum'],
    defaultEnabled: true,
  },
  {
    id: 'uniques',
    categories: [],
    rarity: 'unique',
    defaultEnabled: true,
  },
  {
    id: 'gear',
    categories: [],
    rarity: 'nonunique',
    defaultEnabled: false,
  },
] as const;

export const DEFAULT_ENABLED_STASH_GROUPS: readonly StashScanGroupId[] = STASH_SCAN_GROUPS
  .filter((g) => g.defaultEnabled)
  .map((g) => g.id);

export const DEFAULT_STASH_GROUP_FRESHNESS_TTL_MS = 15 * 60 * 1000;

export type StashScanMode = 'stale' | 'all' | 'single';

export interface StashGroupSnapshot {
  groupId: StashScanGroupId;
  scannedAt: number;
  items: StashItemEntry[];
  totalReported: number;
  truncated: boolean;
  error?: string;
}

/**
 * Fallback local baseline values per Waystone tier (in Exalted Orbs) when
 * Waystones are not present in the poe.ninja exchange snapshot.
 */
export const DEFAULT_WAYSTONE_TIER_PRICES_EX: Readonly<Record<number, number>> = {
  1: 0.2,
  2: 0.2,
  3: 0.25,
  4: 0.25,
  5: 0.3,
  6: 0.4,
  7: 0.5,
  8: 0.5,
  9: 0.75,
  10: 1,
  11: 1.5,
  12: 2,
  13: 2.5,
  14: 3,
  15: 5,
  16: 18,
};

export interface StashListedPrice {
  type: string;
  amount: number;
  currency: string;
}

export interface StashItemEntry {
  itemId: string;
  stashName: string;
  x: number;
  y: number;
  w: number;
  h: number;
  name?: string;
  typeLine: string;
  rarity: ItemRarity;
  category: string;
  stackSize: number;
  iconUrl?: string;
  indexedAt: string;
  listedPrice?: StashListedPrice;
  hasVariableRolls?: boolean;
  parsedItem: ParsedItem;
}

export type StashPriceSource = 'snapshot' | 'trade2' | 'unpriced' | 'no-listings';

export interface CachedItemPrice {
  itemId: string;
  estimatedChaos?: number;
  estimatedExalted?: number;
  estimatedDivine?: number;
  displayPrice: string;
  confidence: number;
  source: StashPriceSource;
  /** True when `poe2scout` returned its ambiguous integer floor of `1` ex (often `< 1 ex`). */
  isSubExaltedFloor?: boolean;
  pricedAt: number;
  staleAfterMs: number;
}

export interface StashScanSnapshot {
  league: string;
  accountName: string;
  tabName: string;
  tabType: StashTabType;
  gridCols: number;
  gridRows: number;
  scannedAt: number;
  items: StashItemEntry[];
  totalValueExalted: number;
  totalValueDivine: number;
  pricedCount: number;
  pendingCount: number;
  unpricedCount?: number;
  truncated?: boolean;
  totalReported?: number;
  discoveredTabs?: string[];
}

export interface StashHistoryEntry {
  timestamp: number;
  league: string;
  totalExalted: number;
  totalDivine: number;
  byTab: Record<string, number>;
}

export interface StashTabWealthSummary {
  tabName: string;
  displayLabel?: string;
  inferredTabType: InferredStashTabType;
  itemCount: number;
  stackCount: number;
  pricedCount: number;
  unpricedCount: number;
  noListingsCount?: number;
  totalExalted: number;
  totalDivine: number;
  /** True when all priced items in this tab are ambiguous `poe2scout` `<= 1 ex` floor estimates. */
  isSubExaltedFloor?: boolean;
  /** Change in Exalted vs previous history point's `byTab` entry (undefined for newly appeared tabs). */
  deltaExalted?: number;
  lastScannedAt?: number;
}

export interface StashWealthRow {
  key: string;
  itemIds: string[];
  primaryItem: StashItemEntry;
  tabName: string;
  displayName: string;
  typeLine: string;
  rarity: ItemRarity;
  category: string;
  stackSize: number;
  iconUrl?: string;
  unitExalted?: number;
  totalExalted?: number;
  totalDivine?: number;
  displayUnitPrice: string;
  displayTotalPrice: string;
  source: StashPriceSource;
  confidence: number;
  isSubExaltedFloor?: boolean;
  isGrouped: boolean;
}

export interface StashWealthSummary {
  totalExalted: number;
  totalDivine: number;
  deltaExalted?: number;
  itemCount: number;
  stackCount: number;
  pricedCount: number;
  unpricedCount: number;
  noListingsCount?: number;
  tabs: StashTabWealthSummary[];
  rows: StashWealthRow[];
}

export type StashScanStatus =
  | 'idle'
  | 'fetching-tab'
  | 'pricing'
  | 'done'
  | 'paused'
  | 'error';

export interface StashScanProgress {
  status: StashScanStatus;
  pricedCount: number;
  totalCount: number;
  nextRequestInMs: number;
  resumeAtMs?: number;
  pauseReason?: 'rate-limit' | 'manual-check';
  lastError?: string;
  lastScannedAt?: number;
  tabName?: string;
  accountName?: string;
  foundCount?: number;
  cacheHitCount?: number;
  snapshotCount?: number;
  queuedCount?: number;
  unpricedCount?: number;
  totalValueExalted?: number;
  totalValueDivine?: number;
  deltaExalted?: number;
  truncated?: boolean;
  totalReported?: number;
  discoveredTabs?: string[];
  priceRaresViaTrade2?: boolean;
  activeGroupId?: StashScanGroupId;
  groupIndex?: number;
  groupTotal?: number;
  categoryIndex?: number;
  categoryTotal?: number;
  scanMode?: StashScanMode;
  groupItemsCount?: number;
  activeItemName?: string;
  pauseReasonLabel?: string;
}

export interface StashCacheData {
  version: 1;
  priceCache: Record<string, CachedItemPrice>;
  lastSnapshot: StashScanSnapshot | null;
  groupSnapshots?: Partial<Record<StashScanGroupId, StashGroupSnapshot>>;
  discoveredTabs: string[];
  savedAt: number;
}
