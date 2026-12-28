import type { CurrencyRatesSnapshot } from '../data/currency-rates.js';
import {
  extractWaystoneTier,
  formatStashCompactPrice,
} from './stash-planner.js';
import {
  STASH_HISTORY_DEDUP_WINDOW_MS,
  STASH_HISTORY_MAX_ENTRIES,
  type CachedItemPrice,
  type InferredStashTabType,
  type StashHistoryEntry,
  type StashItemEntry,
  type StashPriceSource,
  type StashScanSnapshot,
  type StashTabWealthSummary,
  type StashWealthRow,
  type StashWealthSummary,
} from './types.js';

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

const ROMAN_MAP_TAB_REGEX = /^(?:maps?\s+|t)?[ivx]{1,6}$/i;

function inferTabTypeFromName(tabName: string): InferredStashTabType | null {
  const lower = tabName.trim().toLowerCase();
  if (!lower) {
    return null;
  }
  if (/essence/.test(lower)) return 'essence';
  if (/fragment|breach|simulacrum|delirium|expedition/.test(lower)) return 'fragment';
  if (/rune|soul\s*core|socket|idol/.test(lower)) return 'rune';
  if (/ritual|rituel|omen/.test(lower)) return 'ritual';
  if (/monney|money|currency|devis|orb/.test(lower)) return 'currency';
  if (/waystone|\bmaps?\b|carte/.test(lower) || ROMAN_MAP_TAB_REGEX.test(lower)) {
    return 'map';
  }
  if (/unique/.test(lower)) return 'unique';
  return null;
}

function classifyEntryForTabInference(entry: StashItemEntry): InferredStashTabType {
  const cat = entry.category;
  const typeLower = entry.typeLine.toLowerCase();
  if (cat === 'currency.omen' || /\bomen\b/.test(typeLower)) return 'ritual';
  if (
    cat === 'currency.rune' ||
    cat === 'currency.soulcore' ||
    cat === 'currency.idol' ||
    /\b(rune|soul core|idol)\b/.test(typeLower)
  ) {
    return 'rune';
  }
  if (/\bessence\b/.test(typeLower)) return 'essence';
  if (
    cat === 'map.fragment' ||
    cat === 'map.breachstone' ||
    cat === 'map.bosskey' ||
    /\b(fragment|splinter|breachstone|simulacrum|distilled)\b/.test(typeLower)
  ) {
    return 'fragment';
  }
  if (
    cat === 'map.waystone' ||
    cat === 'map.barya' ||
    cat === 'map.ultimatum' ||
    cat === 'map.logbook' ||
    /\b(waystone|barya|ultimatum|logbook)\b/.test(typeLower)
  ) {
    return 'map';
  }
  if (entry.rarity === 'Currency' || cat.startsWith('currency')) return 'currency';
  if (entry.rarity === 'Unique' || entry.parsedItem.isUnique) return 'unique';
  return 'stash';
}

export function inferStashTabType(
  tabName: string,
  entries: readonly StashItemEntry[],
): InferredStashTabType {
  const fromName = inferTabTypeFromName(tabName);
  if (fromName) {
    return fromName;
  }
  if (entries.length === 0) {
    return 'stash';
  }
  const counts = new Map<InferredStashTabType, number>();
  for (const entry of entries) {
    const t = classifyEntryForTabInference(entry);
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  let best: InferredStashTabType = 'stash';
  let bestCount = 0;
  for (const [kind, count] of counts.entries()) {
    if (count > bestCount || (count === bestCount && best === 'stash')) {
      best = kind;
      bestCount = count;
    }
  }
  return best;
}

/**
 * Format a readable pill label for a stash tab.
 * Purely numeric map sub-tabs (`1`..`6`, `22`) are displayed as `Maps #1`, etc.
 */
export function formatStashTabLabel(
  tabName: string,
  inferredTabType: InferredStashTabType,
): string {
  const trimmed = tabName.trim();
  if (/^\d+$/.test(trimmed) && inferredTabType === 'map') {
    return `Maps #${trimmed}`;
  }
  return trimmed || tabName;
}

export interface BuildStashWealthSummaryOptions {
  /** Group identical stacks within the same tab (default: `true`). */
  groupIdentical?: boolean;
  /** Optional exchange rates snapshot for `divineInExalted` conversion & compact price labels. */
  rates?: Pick<CurrencyRatesSnapshot, 'divineInExalted' | 'ratesInExalted'>;
}

type PreviousTotalLike =
  | Pick<StashScanSnapshot, 'totalValueExalted'>
  | (Pick<StashHistoryEntry, 'totalExalted'> & Partial<Pick<StashHistoryEntry, 'byTab'>>)
  | number
  | null
  | undefined;

function extractPreviousByTab(prev: PreviousTotalLike): Record<string, number> | null {
  if (!prev || typeof prev !== 'object' || !('byTab' in prev) || !prev.byTab) {
    return null;
  }
  const map: Record<string, number> = {};
  for (const [k, v] of Object.entries(prev.byTab)) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      map[k.trim().toLowerCase()] = v;
    }
  }
  return map;
}

function extractPreviousExalted(prev: PreviousTotalLike): number | undefined {
  if (prev === null || prev === undefined) {
    return undefined;
  }
  if (typeof prev === 'number') {
    return Number.isFinite(prev) ? prev : undefined;
  }
  if ('totalValueExalted' in prev && typeof prev.totalValueExalted === 'number') {
    return Number.isFinite(prev.totalValueExalted) ? prev.totalValueExalted : undefined;
  }
  if ('totalExalted' in prev && typeof prev.totalExalted === 'number') {
    return Number.isFinite(prev.totalExalted) ? prev.totalExalted : undefined;
  }
  return undefined;
}

function getRowDisplayName(entry: StashItemEntry): string {
  if (entry.name && entry.name.trim()) {
    return `${entry.name.trim()} (${entry.typeLine})`;
  }
  const tier = entry.category === 'map.waystone' ? extractWaystoneTier(entry) : null;
  if (tier !== null && !/\(tier\s*\d+\)/i.test(entry.typeLine)) {
    return `${entry.typeLine} (T${tier})`;
  }
  return entry.typeLine;
}

/**
 * Pure multi-tab wealth aggregator:
 * - computes global totals + optional delta vs previous snapshot/history point
 * - breaks down totals and inferred type per public tab (`tabs[]`)
 * - emits rows sorted by total value descending (`unitExalted x stackSize`), optionally
 *   grouping identical stacks within the same tab (e.g. multiple identical Waystones T15).
 */
export function buildStashWealthSummary(
  entries: readonly StashItemEntry[],
  prices: Record<string, CachedItemPrice>,
  previousSnapshot?: PreviousTotalLike,
  options: BuildStashWealthSummaryOptions = {},
): StashWealthSummary {
  const groupIdentical = options.groupIdentical ?? true;
  const divineRate =
    options.rates && options.rates.divineInExalted > 0
      ? options.rates.divineInExalted
      : 150;
  const priceFormatRates = options.rates ?? {
    divineInExalted: divineRate,
    ratesInExalted: { exalted: 1, divine: divineRate, chaos: 6 },
  };

  let totalExalted = 0;
  let totalStacks = 0;
  let pricedCount = 0;
  let unpricedCount = 0;
  let noListingsCount = 0;

  const byTabEntries = new Map<string, StashItemEntry[]>();
  const byTabTotals = new Map<
    string,
    {
      tabName: string;
      itemCount: number;
      stackCount: number;
      pricedCount: number;
      floorPricedCount: number;
      unpricedCount: number;
      noListingsCount: number;
      totalExalted: number;
    }
  >();

  const rowsMap = new Map<string, StashWealthRow>();

  for (const entry of entries) {
    const tabName = entry.stashName.trim() || 'Stash';
    const tabKey = tabName.toLowerCase();
    const stack = Math.max(1, Math.floor(entry.stackSize));
    totalStacks += stack;

    const list = byTabEntries.get(tabKey) ?? [];
    list.push(entry);
    byTabEntries.set(tabKey, list);

    const tabAcc = byTabTotals.get(tabKey) ?? {
      tabName,
      itemCount: 0,
      stackCount: 0,
      pricedCount: 0,
      floorPricedCount: 0,
      unpricedCount: 0,
      noListingsCount: 0,
      totalExalted: 0,
    };
    tabAcc.itemCount += 1;
    tabAcc.stackCount += stack;

    const cached = prices[entry.itemId];
    const isNoListings = cached?.source === 'no-listings';
    const hasPrice =
      cached !== undefined &&
      cached.source !== 'unpriced' &&
      cached.source !== 'no-listings' &&
      typeof cached.estimatedExalted === 'number' &&
      Number.isFinite(cached.estimatedExalted);

    const entryTotalEx = hasPrice ? cached.estimatedExalted! : undefined;
    const entryUnitEx = hasPrice ? entryTotalEx! / stack : undefined;
    const source: StashPriceSource = hasPrice
      ? cached.source
      : isNoListings
        ? 'no-listings'
        : 'unpriced';
    const confidence = hasPrice ? cached.confidence : 0;

    const isEntrySubExFloor =
      hasPrice &&
      cached.source === 'snapshot' &&
      Boolean(cached.isSubExaltedFloor || cached.displayPrice === '<= 1 ex') &&
      entry.parsedItem.isUnique;

    if (hasPrice && entryTotalEx !== undefined) {
      pricedCount += 1;
      tabAcc.pricedCount += 1;
      if (isEntrySubExFloor) {
        tabAcc.floorPricedCount += 1;
      }
      totalExalted += entryTotalEx;
      tabAcc.totalExalted += entryTotalEx;
    } else if (isNoListings) {
      noListingsCount += 1;
      tabAcc.noListingsCount += 1;
    } else {
      unpricedCount += 1;
      tabAcc.unpricedCount += 1;
    }
    byTabTotals.set(tabKey, tabAcc);

    const displayName = getRowDisplayName(entry);
    const tier = entry.category === 'map.waystone' ? extractWaystoneTier(entry) : null;
    const canGroup =
      groupIdentical &&
      ((entry.category === 'map.waystone' && source === 'snapshot') ||
        (entry.rarity !== 'Rare' && (!entry.parsedItem.isUnique || !entry.hasVariableRolls)));

    const unitBucket = entryUnitEx !== undefined ? roundTo(entryUnitEx, 3) : 'u';
    const groupKey = canGroup
      ? `${tabKey}::${entry.rarity}::${displayName.toLowerCase()}::${tier ?? ''}::${source}::${unitBucket}`
      : `${tabKey}::item::${entry.itemId}`;

    const existing = rowsMap.get(groupKey);
    if (existing) {
      existing.itemIds.push(entry.itemId);
      existing.stackSize += stack;
      existing.isGrouped = true;
      if (hasPrice && entryTotalEx !== undefined) {
        const nextTotal = (existing.totalExalted ?? 0) + entryTotalEx;
        existing.totalExalted = roundTo(nextTotal, 4);
        existing.totalDivine = divineRate > 0 ? roundTo(nextTotal / divineRate, 3) : 0;
        const nextUnit = nextTotal / existing.stackSize;
        existing.unitExalted = roundTo(nextUnit, 4);
        existing.displayUnitPrice = existing.isSubExaltedFloor
          ? '<= 1 ex'
          : formatStashCompactPrice(nextUnit, priceFormatRates);
        existing.displayTotalPrice = existing.isSubExaltedFloor
          ? `<= ${formatStashCompactPrice(nextTotal, priceFormatRates)}`
          : formatStashCompactPrice(nextTotal, priceFormatRates);
      }
      continue;
    }

    const isSubExFloor = isEntrySubExFloor;

    const row: StashWealthRow = {
      key: groupKey,
      itemIds: [entry.itemId],
      primaryItem: entry,
      tabName,
      displayName,
      typeLine: entry.typeLine,
      rarity: entry.rarity,
      category: entry.category,
      stackSize: stack,
      displayUnitPrice:
        entryUnitEx !== undefined
          ? isSubExFloor
            ? '<= 1 ex'
            : formatStashCompactPrice(entryUnitEx, priceFormatRates)
          : '-',
      displayTotalPrice:
        entryTotalEx !== undefined
          ? isSubExFloor && stack === 1
            ? '<= 1 ex'
            : formatStashCompactPrice(entryTotalEx, priceFormatRates)
          : '-',
      source,
      confidence,
      ...(isSubExFloor ? { isSubExaltedFloor: true } : {}),
      isGrouped: false,
    };
    if (entry.iconUrl) {
      row.iconUrl = entry.iconUrl;
    }
    if (entryUnitEx !== undefined) {
      row.unitExalted = roundTo(entryUnitEx, 4);
    }
    if (entryTotalEx !== undefined) {
      row.totalExalted = roundTo(entryTotalEx, 4);
      row.totalDivine = divineRate > 0 ? roundTo(entryTotalEx / divineRate, 3) : 0;
    }
    rowsMap.set(groupKey, row);
  }

  const prevByTab = extractPreviousByTab(previousSnapshot);
  const tabs: StashTabWealthSummary[] = [];
  for (const [tabKey, acc] of byTabTotals.entries()) {
    const tabEntries = byTabEntries.get(tabKey) ?? [];
    const inferredTabType = inferStashTabType(acc.tabName, tabEntries);
    const tabExalted = roundTo(acc.totalExalted, 2);
    const prevTabEx = prevByTab ? prevByTab[tabKey] : undefined;
    const tabSummary: StashTabWealthSummary = {
      tabName: acc.tabName,
      displayLabel: formatStashTabLabel(acc.tabName, inferredTabType),
      inferredTabType,
      itemCount: acc.itemCount,
      stackCount: acc.stackCount,
      pricedCount: acc.pricedCount,
      unpricedCount: acc.unpricedCount,
      noListingsCount: acc.noListingsCount,
      totalExalted: tabExalted,
      totalDivine: divineRate > 0 ? roundTo(acc.totalExalted / divineRate, 3) : 0,
      ...(acc.pricedCount > 0 && acc.floorPricedCount === acc.pricedCount
        ? { isSubExaltedFloor: true }
        : {}),
    };
    if (prevTabEx !== undefined) {
      tabSummary.deltaExalted = roundTo(tabExalted - prevTabEx, 2);
    }
    tabs.push(tabSummary);
  }
  tabs.sort((a, b) => {
    if (b.totalExalted !== a.totalExalted) {
      return b.totalExalted - a.totalExalted;
    }
    return a.tabName.localeCompare(b.tabName);
  });

  const rows = [...rowsMap.values()].sort((a, b) => {
    const aVal = a.totalExalted ?? -1;
    const bVal = b.totalExalted ?? -1;
    if (bVal !== aVal) {
      return bVal - aVal;
    }
    if (b.stackSize !== a.stackSize) {
      return b.stackSize - a.stackSize;
    }
    return a.displayName.localeCompare(b.displayName);
  });

  const roundedTotalEx = roundTo(totalExalted, 2);
  const roundedTotalDiv = divineRate > 0 ? roundTo(totalExalted / divineRate, 3) : 0;
  const prevEx = extractPreviousExalted(previousSnapshot);

  const summary: StashWealthSummary = {
    totalExalted: roundedTotalEx,
    totalDivine: roundedTotalDiv,
    itemCount: entries.length,
    stackCount: totalStacks,
    pricedCount,
    unpricedCount,
    noListingsCount,
    tabs,
    rows,
  };
  if (prevEx !== undefined) {
    summary.deltaExalted = roundTo(roundedTotalEx - prevEx, 2);
  }
  return summary;
}

/**
 * Append a stash wealth history point with 15-minute deduplication (replaces
 * the latest entry if same league and within `dedupWindowMs`) and cap at `maxEntries` (90).
 */
export function appendStashHistoryEntry(
  history: readonly StashHistoryEntry[],
  next: StashHistoryEntry,
  options: { maxEntries?: number; dedupWindowMs?: number } = {},
): StashHistoryEntry[] {
  const maxEntries = options.maxEntries ?? STASH_HISTORY_MAX_ENTRIES;
  const dedupWindowMs = options.dedupWindowMs ?? STASH_HISTORY_DEDUP_WINDOW_MS;
  const out = [...history];
  const last = out[out.length - 1];
  if (
    last &&
    last.league === next.league &&
    Math.abs(next.timestamp - last.timestamp) < dedupWindowMs
  ) {
    out[out.length - 1] = next;
  } else {
    out.push(next);
  }
  if (out.length > maxEntries) {
    return out.slice(out.length - maxEntries);
  }
  return out;
}

export function buildHistoryEntryFromSummary(
  league: string,
  timestamp: number,
  summary: StashWealthSummary,
): StashHistoryEntry {
  const byTab: Record<string, number> = {};
  for (const tab of summary.tabs) {
    byTab[tab.tabName] = tab.totalExalted;
  }
  return {
    timestamp,
    league,
    totalExalted: summary.totalExalted,
    totalDivine: summary.totalDivine,
    byTab,
  };
}
