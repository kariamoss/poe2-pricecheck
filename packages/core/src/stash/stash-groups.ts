import {
  DEFAULT_STASH_GROUP_FRESHNESS_TTL_MS,
  STASH_SCAN_GROUPS,
  type CachedItemPrice,
  type StashGroupSnapshot,
  type StashHistoryEntry,
  type StashItemEntry,
  type StashScanGroupId,
  type StashScanMode,
  type StashScanSnapshot,
  type StashWealthSummary,
} from './types.js';
import type { CurrencyRatesSnapshot } from '../data/currency-rates.js';
import {
  extractDiscoveredTabs,
  filterEntriesByTab,
} from './trade-item-adapter.js';
import { buildStashWealthSummary } from './wealth-summary.js';

export interface SelectGroupsToScanOptions {
  mode?: StashScanMode;
  singleGroupId?: StashScanGroupId;
  ttlMs?: number;
  now?: number;
}

const GROUP_ORDER_INDEX = new Map<StashScanGroupId, number>(
  STASH_SCAN_GROUPS.map((g, idx) => [g.id, idx]),
);

function sortByCanonicalGroupOrder(ids: readonly StashScanGroupId[]): StashScanGroupId[] {
  const unique = [...new Set(ids)];
  return unique.sort(
    (a, b) => (GROUP_ORDER_INDEX.get(a) ?? 99) - (GROUP_ORDER_INDEX.get(b) ?? 99),
  );
}

/**
 * Determine which stash scan groups should be executed based on the requested mode:
 * - `'stale'` (default): only enabled groups never scanned or older than `ttlMs` (15 min)
 * - `'all'`: all enabled groups
 * - `'single'`: only `options.singleGroupId` (leaves all other cached groups intact)
 */
export function selectGroupsToScan(
  enabledGroups: readonly StashScanGroupId[],
  groupSnapshots: Partial<Record<StashScanGroupId, StashGroupSnapshot>>,
  options: SelectGroupsToScanOptions = {},
): StashScanGroupId[] {
  const mode = options.mode ?? 'stale';
  const ttlMs = options.ttlMs ?? DEFAULT_STASH_GROUP_FRESHNESS_TTL_MS;
  const now = options.now ?? Date.now();

  if (mode === 'single') {
    return options.singleGroupId ? [options.singleGroupId] : [];
  }

  const ordered = sortByCanonicalGroupOrder(enabledGroups);
  if (mode === 'all') {
    return ordered;
  }

  return ordered.filter((groupId) => {
    const snap = groupSnapshots[groupId];
    if (!snap || typeof snap.scannedAt !== 'number' || snap.scannedAt <= 0) {
      return true;
    }
    if (snap.error) {
      return true;
    }
    return now - snap.scannedAt >= ttlMs;
  });
}

export interface MergeGroupSnapshotsOptions {
  /** Optional public tab name filter (empty/omitted = all detected tabs). */
  tabName?: string;
  /** Cached item prices keyed by `itemId`. */
  prices?: Record<string, CachedItemPrice>;
  /** Previous snapshot or history point for computing `deltaExalted` (global and per tab). */
  previousSnapshot?:
    | Pick<StashScanSnapshot, 'totalValueExalted'>
    | (Pick<StashHistoryEntry, 'totalExalted'> & Partial<Pick<StashHistoryEntry, 'byTab'>>)
    | number
    | null;
  /** Exchange rates snapshot for conversions & formatting. */
  rates?: Pick<CurrencyRatesSnapshot, 'divineInExalted' | 'ratesInExalted'>;
  /** Group identical stacks within the same tab (default: `true`). */
  groupIdentical?: boolean;
}

export interface StashSearchQuerySpec {
  category?: string;
  rarity?: string;
  label: string;
}

export interface MergedGroupSnapshotsResult {
  items: StashItemEntry[];
  discoveredTabs: string[];
  truncated: boolean;
  totalReported: number;
  lastScannedAt?: number;
  lastScannedAtByTab: Record<string, number>;
  /** Number of unique cached items belonging to currently-disabled groups. */
  hiddenItemsCount: number;
  summary: StashWealthSummary;
}

/**
 * Pure incremental merger across cached per-group snapshots:
 * - merges items from `enabledGroups` only, deduplicating by `itemId` (keeping newest `scannedAt`)
 * - computes `discoveredTabs`, `truncated`, `totalReported`, and per-tab `lastScannedAt`
 * - produces a complete `StashWealthSummary` with optional `deltaExalted`
 */
export function mergeGroupSnapshots(
  groupSnapshots: Partial<Record<StashScanGroupId, StashGroupSnapshot>>,
  enabledGroups: readonly StashScanGroupId[],
  options: MergeGroupSnapshotsOptions = {},
): MergedGroupSnapshotsResult {
  const ordered = sortByCanonicalGroupOrder(enabledGroups);
  const byItemId = new Map<string, { item: StashItemEntry; scannedAt: number }>();
  const lastScannedAtByTab = new Map<string, number>();

  let truncated = false;
  let totalReported = 0;
  let latestScannedAt: number | undefined;

  for (const groupId of ordered) {
    const snap = groupSnapshots[groupId];
    if (!snap) {
      continue;
    }
    if (snap.truncated) {
      truncated = true;
    }
    if (typeof snap.totalReported === 'number' && Number.isFinite(snap.totalReported)) {
      totalReported = Math.max(totalReported, snap.totalReported);
    }
    if (typeof snap.scannedAt === 'number' && snap.scannedAt > 0) {
      if (latestScannedAt === undefined || snap.scannedAt > latestScannedAt) {
        latestScannedAt = snap.scannedAt;
      }
    }

    for (const item of snap.items) {
      const existing = byItemId.get(item.itemId);
      if (!existing || snap.scannedAt >= existing.scannedAt) {
        byItemId.set(item.itemId, { item, scannedAt: snap.scannedAt });
      }
      const tabKey = (item.stashName.trim() || 'Stash').toLowerCase();
      const prevTabTs = lastScannedAtByTab.get(tabKey) ?? 0;
      if (snap.scannedAt > prevTabTs) {
        lastScannedAtByTab.set(tabKey, snap.scannedAt);
      }
    }
  }

  const allItems = [...byItemId.values()].map((v) => v.item);
  const discoveredTabs = extractDiscoveredTabs(allItems);
  const tabFilter = options.tabName?.trim() ?? '';
  const scopedItems = tabFilter ? filterEntriesByTab(allItems, tabFilter) : allItems;

  const summary = buildStashWealthSummary(
    scopedItems,
    options.prices ?? {},
    options.previousSnapshot,
    {
      groupIdentical: options.groupIdentical ?? true,
      ...(options.rates ? { rates: options.rates } : {}),
    },
  );

  // Attach per-tab `lastScannedAt`
  const tabTimestampsRecord: Record<string, number> = {};
  for (const tab of summary.tabs) {
    const ts = lastScannedAtByTab.get(tab.tabName.toLowerCase());
    if (ts !== undefined && ts > 0) {
      tab.lastScannedAt = ts;
      tabTimestampsRecord[tab.tabName] = ts;
    }
  }

  // Count unique items sitting in disabled groups so users see if anything is filtered out
  const enabledSet = new Set(ordered);
  const hiddenIds = new Set<string>();
  for (const def of STASH_SCAN_GROUPS) {
    if (enabledSet.has(def.id)) {
      continue;
    }
    const snap = groupSnapshots[def.id];
    if (!snap) continue;
    for (const item of snap.items) {
      if (!byItemId.has(item.itemId)) {
        hiddenIds.add(item.itemId);
      }
    }
  }

  const result: MergedGroupSnapshotsResult = {
    items: scopedItems,
    discoveredTabs,
    truncated,
    totalReported: Math.max(totalReported, allItems.length),
    lastScannedAtByTab: tabTimestampsRecord,
    hiddenItemsCount: hiddenIds.size,
    summary,
  };
  if (latestScannedAt !== undefined) {
    result.lastScannedAt = latestScannedAt;
  }
  return result;
}

/**
 * Classify a fetched `StashItemEntry` into its logical `StashScanGroupId` purely locally
 * (used when the single global `/api/trade2/search` returns `<= 100` hits so no per-category
 * searches are needed and no Ritual / Fragment / specialized tab is ever skipped).
 */
export function classifyStashItemGroup(entry: StashItemEntry): StashScanGroupId {
  const cat = (entry.category || entry.parsedItem.category || '').toLowerCase();
  const typeLower = entry.typeLine.toLowerCase();
  const stashLower = entry.stashName.toLowerCase();

  // Dedicated Uniques group (always visible regardless of whether `gear` is enabled)
  if (entry.rarity === 'Unique' || entry.parsedItem.isUnique) {
    return 'uniques';
  }

  // Runes, Soul Cores, Idols
  if (
    cat === 'currency.socketable' ||
    cat === 'currency.rune' ||
    cat === 'currency.soulcore' ||
    cat === 'currency.idol' ||
    /\b(rune|soul core|idol)\b/i.test(typeLower)
  ) {
    return 'runes';
  }

  // Ritual / Omens / Fragments / Breachstones / Boss Keys / Simulacrum
  if (
    cat === 'currency.omen' ||
    cat === 'map.fragment' ||
    cat === 'map.breachstone' ||
    cat === 'map.bosskey' ||
    /\b(omen|breachstone|simulacrum|splinter|fragment|crisis|audience with the king)\b/i.test(
      typeLower,
    ) ||
    /\b(ritual|rituel|fragment|breach|simulacrum|delirium)\b/i.test(stashLower)
  ) {
    return 'ritual_fragments';
  }

  // Maps, Waystones, Tablets, Logbooks, Trial Keys
  if (
    cat === 'map.waystone' ||
    cat === 'map.tablet' ||
    cat === 'map.logbook' ||
    cat === 'map.barya' ||
    cat === 'map.ultimatum' ||
    /\b(waystone|tablet|logbook|barya|ultimatum)\b/i.test(typeLower)
  ) {
    return 'maps';
  }

  // Base Currencies, Essences, Catalysts, Distilled Emotions, Forgemarks
  if (
    entry.rarity === 'Currency' ||
    cat.startsWith('currency') ||
    /\b(essence|catalyst|distilled|emotion|verisium|forgemark|orb|shard|scrap|whetstone|bauble|etcher|prism)\b/i.test(
      typeLower,
    )
  ) {
    return 'currency';
  }

  return 'gear';
}

/**
 * Partition globally-fetched stash entries locally into per-group `StashGroupSnapshot` records.
 * Every group in `STASH_SCAN_GROUPS` receives an updated `scannedAt` timestamp (including empty
 * groups such as `ritual_fragments` when the account truly has 0 matching public items).
 */
export function partitionEntriesIntoGroupSnapshots(
  entries: readonly StashItemEntry[],
  scannedAt: number,
  options: { truncated?: boolean } = {},
): Partial<Record<StashScanGroupId, StashGroupSnapshot>> {
  const buckets = new Map<StashScanGroupId, StashItemEntry[]>();
  for (const def of STASH_SCAN_GROUPS) {
    buckets.set(def.id, []);
  }
  for (const entry of entries) {
    const groupId = classifyStashItemGroup(entry);
    const list = buckets.get(groupId) ?? [];
    list.push(entry);
    buckets.set(groupId, list);
  }
  const out: Partial<Record<StashScanGroupId, StashGroupSnapshot>> = {};
  for (const def of STASH_SCAN_GROUPS) {
    const items = buckets.get(def.id) ?? [];
    out[def.id] = {
      groupId: def.id,
      scannedAt,
      items,
      totalReported: items.length,
      truncated: Boolean(options.truncated),
    };
  }
  return out;
}

/**
 * Build the minimal disjoint list of Trade2 `category.option` queries for the requested groups:
 * - For `mode === 'single'` on `runes`, queries `['currency.socketable']` (1 targeted search).
 * - For multi-group fallback (`total > 100`), removes any subcategory covered by an active parent
 *   (`currency` covers `currency.*`, and multiple `map.*` collapse into 1 single `'map'` search)
 *   so no overlapping `/api/trade2/search` calls are ever sent.
 */
export function buildDisjointSearchCategories(
  groupIds: readonly StashScanGroupId[],
  options: { singleGroup?: boolean } = {},
): string[] {
  const uniqueIds = new Set(groupIds);
  if (options.singleGroup && uniqueIds.size === 1) {
    const only = [...uniqueIds][0]!;
    if (only === 'runes') {
      return ['currency.socketable'];
    }
    const def = STASH_SCAN_GROUPS.find((g) => g.id === only);
    if (!def) {
      return [];
    }
    const cats = [...def.categories];
    if (cats.length > 1 && cats.every((c) => c.startsWith('map.'))) {
      return ['map'];
    }
    return cats;
  }

  const rawCategories = new Set<string>();
  for (const id of uniqueIds) {
    const def = STASH_SCAN_GROUPS.find((g) => g.id === id);
    if (!def) continue;
    for (const c of def.categories) {
      rawCategories.add(c);
    }
  }

  // Collapse multiple `map.*` subcategories into 1 single parent `'map'` search
  const mapSubs = [...rawCategories].filter((c) => c.startsWith('map.'));
  if (mapSubs.length > 1) {
    for (const sub of mapSubs) {
      rawCategories.delete(sub);
    }
    rawCategories.add('map');
  }

  // Drop any `currency.*` subcategory when parent `'currency'` is already included
  if (rawCategories.has('currency')) {
    for (const c of [...rawCategories]) {
      if (c.startsWith('currency.')) {
        rawCategories.delete(c);
      }
    }
  }

  return [...rawCategories];
}

/**
 * Build strictly deduplicated `(category, rarity)` Trade2 search specs for fallback/single-group scans.
 * Guarantees AT MOST 1 `/api/trade2/search` per group (never 7 sequential gear searches):
 * - `currency`: `{ category: 'currency' }` (covers Devises, Runes, Essences, Omens)
 * - `runes` (single-group refresh only): `{ category: 'currency.socketable' }`
 * - `ritual_fragments` / `maps`: collapsed to a single `{ category: 'map' }`
 * - `uniques`: `{ rarity: 'unique' }` (1 call covers all unique gear/jewels/flasks/tablets)
 * - `gear`: `{ rarity: 'nonunique' }` (1 call instead of 7; deduplicated locally by `itemId`)
 */
export function buildDisjointSearchSpecs(
  groupIds: readonly StashScanGroupId[],
  options: { singleGroup?: boolean } = {},
): StashSearchQuerySpec[] {
  const specs: StashSearchQuerySpec[] = [];
  const seen = new Set<string>();
  const pushSpec = (spec: StashSearchQuerySpec) => {
    const key = `${spec.category ?? '*'}|${spec.rarity ?? '*'}`;
    if (seen.has(key)) return;
    seen.add(key);
    specs.push(spec);
  };

  const uniqueIds = new Set(groupIds);
  if (options.singleGroup && uniqueIds.size === 1) {
    const only = [...uniqueIds][0]!;
    if (only === 'currency') return [{ category: 'currency', label: 'currency' }];
    if (only === 'runes') return [{ category: 'currency.socketable', label: 'currency.socketable' }];
    if (only === 'ritual_fragments' || only === 'maps') return [{ category: 'map', label: 'map' }];
    if (only === 'uniques') return [{ rarity: 'unique', label: 'rarity:unique' }];
    if (only === 'gear') return [{ rarity: 'nonunique', label: 'rarity:nonunique' }];
    return [];
  }

  if (uniqueIds.has('currency')) {
    pushSpec({ category: 'currency', label: 'currency' });
  }
  if (uniqueIds.has('ritual_fragments') || uniqueIds.has('maps')) {
    pushSpec({ category: 'map', label: 'map' });
  }
  if (uniqueIds.has('uniques')) {
    pushSpec({ rarity: 'unique', label: 'rarity:unique' });
  }
  if (uniqueIds.has('gear')) {
    pushSpec({ rarity: 'nonunique', label: 'rarity:nonunique' });
  }

  return specs;
}
