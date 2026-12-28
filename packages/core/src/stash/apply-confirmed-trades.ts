import type { CurrencyRatesSnapshot } from '../data/currency-rates.js';
import type { ParsedItem } from '../parser/item-parser.js';
import type { ActualProceedsOverridesMap } from './currency-optimizer.js';
import { formatStashCompactPrice } from './stash-planner.js';
import type {
  CachedItemPrice,
  InferredStashTabType,
  StashItemEntry,
  StashTabWealthSummary,
  StashWealthRow,
  StashWealthSummary,
} from './types.js';

export interface ConfirmedTradeDelta {
  paidCurrency: string;
  actualSoldQty: number;
  receivedCurrency: string;
  actualReceivedQty: number;
  timestamp?: number;
}

export interface ApplyConfirmedTradesOptions {
  rates?: Pick<
    CurrencyRatesSnapshot,
    'divineInExalted' | 'ratesInExalted' | 'exchangeCatalog'
  >;
  /** Fallback tab name when adding a newly purchased item absent from stash */
  defaultTabName?: string;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function normalizeCurrencyName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/\s+/g, ' ');
}

function slugifyCurrencyName(raw: string): string {
  return normalizeCurrencyName(raw)
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function rowMatchesCurrency(
  displayName: string,
  typeLine: string,
  targetName: string,
): boolean {
  const targetNorm = normalizeCurrencyName(targetName);
  if (!targetNorm) return false;
  if (normalizeCurrencyName(typeLine) === targetNorm) return true;
  if (normalizeCurrencyName(displayName) === targetNorm) return true;
  return false;
}

function resolveCatalogMeta(
  currencyName: string,
  rates?: ApplyConfirmedTradesOptions['rates'],
): {
  id: string;
  name: string;
  category: string;
  unitExalted?: number;
  iconUrl?: string;
} {
  const norm = normalizeCurrencyName(currencyName);
  const slug = slugifyCurrencyName(currencyName);

  if (norm === 'exalted orb' || norm === 'exalted' || slug === 'exalted') {
    return {
      id: 'exalted',
      name: 'Exalted Orb',
      category: 'currency',
      unitExalted: 1,
    };
  }
  if (norm === 'divine orb' || norm === 'divine' || slug === 'divine') {
    return {
      id: 'divine',
      name: 'Divine Orb',
      category: 'currency',
      ...(rates?.divineInExalted && rates.divineInExalted > 0
        ? { unitExalted: rates.divineInExalted }
        : {}),
    };
  }
  if (norm === 'chaos orb' || norm === 'chaos' || slug === 'chaos') {
    const chaosRate =
      rates?.ratesInExalted?.['chaos'] && rates.ratesInExalted['chaos'] > 0
        ? rates.ratesInExalted['chaos']
        : undefined;
    return {
      id: 'chaos',
      name: 'Chaos Orb',
      category: 'currency',
      ...(chaosRate !== undefined ? { unitExalted: chaosRate } : {}),
    };
  }

  if (rates?.exchangeCatalog) {
    for (const entry of Object.values(rates.exchangeCatalog)) {
      if (
        normalizeCurrencyName(entry.name) === norm ||
        entry.id.toLowerCase() === slug ||
        entry.id.toLowerCase() === norm
      ) {
        return {
          id: entry.id,
          name: entry.name,
          category: entry.category ? `currency.${entry.category.toLowerCase()}` : 'currency',
          ...(Number.isFinite(entry.valueInExalted) && entry.valueInExalted > 0
            ? { unitExalted: entry.valueInExalted }
            : {}),
          ...(entry.icon ? { iconUrl: entry.icon } : {}),
        };
      }
    }
  }

  const rateFromMap =
    rates?.ratesInExalted?.[slug] ?? rates?.ratesInExalted?.[norm];
  return {
    id: slug || norm,
    name: currencyName.trim(),
    category: 'currency',
    ...(rateFromMap !== undefined && Number.isFinite(rateFromMap) && rateFromMap > 0
      ? { unitExalted: rateFromMap }
      : {}),
  };
}

/**
 * Normalize either a `ConfirmedTradeDelta[]` array or an `ActualProceedsOverridesMap`
 * into a clean list of validated (`done: true`) trades with non-negative quantities.
 */
export function extractConfirmedTradeDeltas(
  trades: readonly ConfirmedTradeDelta[] | ActualProceedsOverridesMap | undefined,
): ConfirmedTradeDelta[] {
  if (!trades) return [];
  if (Array.isArray(trades)) {
    return trades
      .filter(
        (t) =>
          t.paidCurrency.trim().length > 0 &&
          t.receivedCurrency.trim().length > 0 &&
          Number.isFinite(t.actualSoldQty) &&
          Number.isFinite(t.actualReceivedQty) &&
          (t.actualSoldQty > 0 || t.actualReceivedQty > 0),
      )
      .map((t) => ({
        paidCurrency: t.paidCurrency.trim(),
        actualSoldQty: Math.max(0, t.actualSoldQty),
        receivedCurrency: t.receivedCurrency.trim(),
        actualReceivedQty: Math.max(0, t.actualReceivedQty),
        ...(t.timestamp !== undefined ? { timestamp: t.timestamp } : {}),
      }));
  }

  const out: ConfirmedTradeDelta[] = [];
  for (const ov of Object.values(trades as ActualProceedsOverridesMap)) {
    if (!ov || !ov.done) continue;
    const paidCurrency = (ov.paidCurrency ?? '').trim();
    const receivedCurrency = (ov.receivedCurrency ?? ov.currency ?? '').trim();
    const actualSoldQty =
      typeof ov.actualSoldQty === 'number' && Number.isFinite(ov.actualSoldQty)
        ? Math.max(0, ov.actualSoldQty)
        : 0;
    const actualReceivedQty =
      typeof ov.actualReceivedQty === 'number' && Number.isFinite(ov.actualReceivedQty)
        ? Math.max(0, ov.actualReceivedQty)
        : typeof ov.amount === 'number' && Number.isFinite(ov.amount)
          ? Math.max(0, ov.amount)
          : 0;
    if (!paidCurrency || !receivedCurrency || (actualSoldQty <= 0 && actualReceivedQty <= 0)) {
      continue;
    }
    out.push({
      paidCurrency,
      actualSoldQty,
      receivedCurrency,
      actualReceivedQty,
      ...(ov.timestamp !== undefined ? { timestamp: ov.timestamp } : {}),
    });
  }
  return out;
}

function buildSyntheticItemEntry(
  itemId: string,
  tabName: string,
  currencyName: string,
  stackSize: number,
  meta: ReturnType<typeof resolveCatalogMeta>,
): StashItemEntry {
  const name = meta.name || currencyName;
  const category = meta.category || 'currency';
  const rawText = `Item Class: Stackable Currency\nRarity: Currency\n${name}\n--------\nStack Size: ${stackSize}/10`;
  const parsedItem: ParsedItem = {
    rawText,
    hasAdvancedDecorators: false,
    itemClass: 'Stackable Currency',
    category,
    rarity: 'Currency',
    isUnique: false,
    typeLine: name,
    requirements: {},
    stackSize: { current: stackSize, max: 10 },
    states: {
      corrupted: false,
      doubleCorrupted: false,
      mirrored: false,
      sanctified: false,
      unidentified: false,
      fractured: false,
      desecrated: false,
    },
    properties: { quality: 0, qualityAugmented: false, elementalDamages: [] },
    normalizedProperties: {
      quality: 0,
      targetQuality: 20,
      canNormalizeQuality: false,
      qualityScaleFactor: 1,
    },
    mods: [],
    affixCounts: {
      prefixes: 0,
      suffixes: 0,
      maxPrefixes: 0,
      maxSuffixes: 0,
      emptyPrefixes: 0,
      emptySuffixes: 0,
      totalAffixes: 0,
      emptyAffixes: 0,
      estimated: false,
    },
    unparsedLines: [],
  };
  return {
    itemId,
    stashName: tabName,
    x: 0,
    y: 0,
    w: 1,
    h: 1,
    typeLine: name,
    rarity: 'Currency',
    category,
    stackSize,
    ...(meta.iconUrl ? { iconUrl: meta.iconUrl } : {}),
    indexedAt: new Date().toISOString(),
    parsedItem,
  };
}

function chooseTargetTabName(
  tabs: readonly { tabName: string; inferredTabType: InferredStashTabType }[],
  fallbackTab?: string,
): string {
  const currencyTab = tabs.find((t) => t.inferredTabType === 'currency');
  if (currencyTab) return currencyTab.tabName;
  if (tabs[0]) return tabs[0].tabName;
  return fallbackTab?.trim() || 'Stash';
}

function recomputeSummaryFromRows(
  rows: StashWealthRow[],
  originalTabs: readonly StashTabWealthSummary[],
  divineRate: number,
  originalDeltaExalted: number | undefined,
): StashWealthSummary {
  const tabMetaByKey = new Map<string, StashTabWealthSummary>();
  for (const t of originalTabs) {
    tabMetaByKey.set(t.tabName.toLowerCase(), t);
  }

  const byTabAcc = new Map<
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

  let totalExalted = 0;
  let totalStacks = 0;
  let pricedCount = 0;
  let unpricedCount = 0;
  let noListingsCount = 0;

  for (const row of rows) {
    const tabKey = row.tabName.toLowerCase();
    const acc = byTabAcc.get(tabKey) ?? {
      tabName: row.tabName,
      itemCount: 0,
      stackCount: 0,
      pricedCount: 0,
      floorPricedCount: 0,
      unpricedCount: 0,
      noListingsCount: 0,
      totalExalted: 0,
    };

    const rowItemCount = Math.max(1, row.itemIds.length);
    acc.itemCount += rowItemCount;
    acc.stackCount += row.stackSize;
    totalStacks += row.stackSize;

    const hasPrice =
      row.source !== 'unpriced' &&
      row.source !== 'no-listings' &&
      typeof row.totalExalted === 'number' &&
      Number.isFinite(row.totalExalted);

    if (hasPrice) {
      acc.pricedCount += rowItemCount;
      pricedCount += rowItemCount;
      if (row.isSubExaltedFloor) {
        acc.floorPricedCount += rowItemCount;
      }
      acc.totalExalted += row.totalExalted!;
      totalExalted += row.totalExalted!;
    } else if (row.source === 'no-listings') {
      acc.noListingsCount += rowItemCount;
      noListingsCount += rowItemCount;
    } else {
      acc.unpricedCount += rowItemCount;
      unpricedCount += rowItemCount;
    }

    byTabAcc.set(tabKey, acc);
  }

  const tabs: StashTabWealthSummary[] = [];
  for (const [tabKey, acc] of byTabAcc.entries()) {
    const orig = tabMetaByKey.get(tabKey);
    const tabEx = roundTo(acc.totalExalted, 2);
    const inferredTabType: InferredStashTabType = orig?.inferredTabType ?? 'currency';
    const tabSummary: StashTabWealthSummary = {
      tabName: acc.tabName,
      displayLabel: orig?.displayLabel ?? acc.tabName,
      inferredTabType,
      itemCount: acc.itemCount,
      stackCount: acc.stackCount,
      pricedCount: acc.pricedCount,
      unpricedCount: acc.unpricedCount,
      noListingsCount: acc.noListingsCount,
      totalExalted: tabEx,
      totalDivine: divineRate > 0 ? roundTo(acc.totalExalted / divineRate, 3) : 0,
      ...(acc.pricedCount > 0 && acc.floorPricedCount === acc.pricedCount
        ? { isSubExaltedFloor: true }
        : {}),
      ...(orig?.deltaExalted !== undefined ? { deltaExalted: orig.deltaExalted } : {}),
    };
    tabs.push(tabSummary);
  }

  tabs.sort((a, b) => {
    if (b.totalExalted !== a.totalExalted) {
      return b.totalExalted - a.totalExalted;
    }
    return a.tabName.localeCompare(b.tabName);
  });

  const sortedRows = [...rows].sort((a, b) => {
    const aVal = a.totalExalted ?? -1;
    const bVal = b.totalExalted ?? -1;
    if (bVal !== aVal) return bVal - aVal;
    if (b.stackSize !== a.stackSize) return b.stackSize - a.stackSize;
    return a.displayName.localeCompare(b.displayName);
  });

  const itemCount = sortedRows.reduce((s, r) => s + Math.max(1, r.itemIds.length), 0);
  const roundedTotalEx = roundTo(totalExalted, 2);
  const summary: StashWealthSummary = {
    totalExalted: roundedTotalEx,
    totalDivine: divineRate > 0 ? roundTo(totalExalted / divineRate, 3) : 0,
    itemCount,
    stackCount: totalStacks,
    pricedCount,
    unpricedCount,
    noListingsCount,
    tabs,
    rows: sortedRows,
    ...(originalDeltaExalted !== undefined ? { deltaExalted: originalDeltaExalted } : {}),
  };
  return summary;
}

/**
 * Pure, non-mutating, idempotent transformer applying confirmed trades (`done: true`)
 * on top of a `StashWealthSummary`:
 * - Decrements `paidCurrency` across matching rows (clamped `>= 0`, removes rows at `0`)
 * - Increments `receivedCurrency` (or creates a new row in the currency tab / first tab)
 * - Recomputes per-tab and global Exalted/Divine totals cleanly without NaN.
 */
export function applyConfirmedTradesToSummary(
  summary: StashWealthSummary,
  confirmedTrades: readonly ConfirmedTradeDelta[] | ActualProceedsOverridesMap,
  options: ApplyConfirmedTradesOptions = {},
): StashWealthSummary {
  const deltas = extractConfirmedTradeDeltas(confirmedTrades);
  if (deltas.length === 0) {
    return summary;
  }

  const divineRate =
    options.rates?.divineInExalted && options.rates.divineInExalted > 0
      ? options.rates.divineInExalted
      : summary.totalDivine > 0 && summary.totalExalted > 0
        ? summary.totalExalted / summary.totalDivine
        : 150;
  const priceFormatRates = options.rates ?? {
    divineInExalted: divineRate,
    ratesInExalted: { exalted: 1, divine: divineRate, chaos: 6 },
  };

  let rows: StashWealthRow[] = summary.rows.map((r) => ({
    ...r,
    itemIds: [...r.itemIds],
    primaryItem: { ...r.primaryItem },
  }));

  const tabTypeByLower = new Map<string, InferredStashTabType>();
  for (const t of summary.tabs) {
    tabTypeByLower.set(t.tabName.toLowerCase(), t.inferredTabType);
  }
  const defaultTabName = chooseTargetTabName(summary.tabs, options.defaultTabName);

  const updateRowPriceFromStack = (row: StashWealthRow) => {
    const unitEx =
      row.unitExalted !== undefined && Number.isFinite(row.unitExalted)
        ? row.unitExalted
        : row.totalExalted !== undefined && row.stackSize > 0
          ? row.totalExalted / row.stackSize
          : undefined;
    if (unitEx !== undefined && Number.isFinite(unitEx) && unitEx >= 0) {
      const nextTotal = roundTo(unitEx * row.stackSize, 4);
      row.unitExalted = roundTo(unitEx, 4);
      row.totalExalted = nextTotal;
      row.totalDivine = divineRate > 0 ? roundTo(nextTotal / divineRate, 3) : 0;
      row.displayUnitPrice = row.isSubExaltedFloor
        ? '<= 1 ex'
        : formatStashCompactPrice(unitEx, priceFormatRates);
      row.displayTotalPrice = row.isSubExaltedFloor
        ? `<= ${formatStashCompactPrice(nextTotal, priceFormatRates)}`
        : formatStashCompactPrice(nextTotal, priceFormatRates);
    }
  };

  for (const trade of deltas) {
    // 1. Decrement paidCurrency
    let remainingToSell = Math.max(0, trade.actualSoldQty);
    if (remainingToSell > 0) {
      const matchingIndices = rows
        .map((r, idx) => ({ r, idx }))
        .filter(({ r }) => rowMatchesCurrency(r.displayName, r.typeLine, trade.paidCurrency))
        .sort((a, b) => {
          const aCur = tabTypeByLower.get(a.r.tabName.toLowerCase()) === 'currency' ? 0 : 1;
          const bCur = tabTypeByLower.get(b.r.tabName.toLowerCase()) === 'currency' ? 0 : 1;
          if (aCur !== bCur) return aCur - bCur;
          return b.r.stackSize - a.r.stackSize;
        });

      for (const { idx } of matchingIndices) {
        if (remainingToSell <= 0) break;
        const row = rows[idx]!;
        const take = Math.min(row.stackSize, remainingToSell);
        row.stackSize = Math.max(0, roundTo(row.stackSize - take, 4));
        remainingToSell = Math.max(0, roundTo(remainingToSell - take, 4));
        if (row.stackSize > 0) {
          updateRowPriceFromStack(row);
        }
      }
      rows = rows.filter((r) => r.stackSize > 0);
    }

    // 2. Increment receivedCurrency (or create entry if absent)
    const recvQty = Math.max(0, trade.actualReceivedQty);
    if (recvQty > 0) {
      const matchingRecv = rows
        .filter((r) => rowMatchesCurrency(r.displayName, r.typeLine, trade.receivedCurrency))
        .sort((a, b) => {
          const aCur = tabTypeByLower.get(a.tabName.toLowerCase()) === 'currency' ? 0 : 1;
          const bCur = tabTypeByLower.get(b.tabName.toLowerCase()) === 'currency' ? 0 : 1;
          if (aCur !== bCur) return aCur - bCur;
          return b.stackSize - a.stackSize;
        });

      if (matchingRecv.length > 0) {
        const target = matchingRecv[0]!;
        target.stackSize = roundTo(target.stackSize + recvQty, 4);
        target.primaryItem = { ...target.primaryItem, stackSize: target.stackSize };
        updateRowPriceFromStack(target);
      } else {
        const meta = resolveCatalogMeta(trade.receivedCurrency, options.rates);
        const syntheticId = `local-trade::${meta.id}`;
        const syntheticItem = buildSyntheticItemEntry(
          syntheticId,
          defaultTabName,
          trade.receivedCurrency,
          recvQty,
          meta,
        );
        const unitEx = meta.unitExalted;
        const totalEx =
          unitEx !== undefined && Number.isFinite(unitEx)
            ? roundTo(unitEx * recvQty, 4)
            : undefined;
        const newRow: StashWealthRow = {
          key: `${defaultTabName.toLowerCase()}::local::${meta.id}`,
          itemIds: [syntheticId],
          primaryItem: syntheticItem,
          tabName: defaultTabName,
          displayName: meta.name || trade.receivedCurrency,
          typeLine: meta.name || trade.receivedCurrency,
          rarity: 'Currency',
          category: meta.category || 'currency',
          stackSize: recvQty,
          displayUnitPrice:
            unitEx !== undefined ? formatStashCompactPrice(unitEx, priceFormatRates) : '-',
          displayTotalPrice:
            totalEx !== undefined ? formatStashCompactPrice(totalEx, priceFormatRates) : '-',
          source: unitEx !== undefined ? 'snapshot' : 'unpriced',
          confidence: unitEx !== undefined ? 70 : 0,
          isGrouped: false,
          ...(meta.iconUrl ? { iconUrl: meta.iconUrl } : {}),
          ...(unitEx !== undefined ? { unitExalted: roundTo(unitEx, 4) } : {}),
          ...(totalEx !== undefined
            ? {
                totalExalted: totalEx,
                totalDivine: divineRate > 0 ? roundTo(totalEx / divineRate, 3) : 0,
              }
            : {}),
        };
        rows.push(newRow);
      }
    }
  }

  return recomputeSummaryFromRows(rows, summary.tabs, divineRate, summary.deltaExalted);
}

/**
 * Pure helper to permanently commit confirmed trades into raw `StashItemEntry[]` + `priceCache`
 * (used when the user clicks `Terminer` to persist the adjusted stash summary to disk).
 */
export function applyConfirmedTradesToEntries(
  entries: readonly StashItemEntry[],
  priceCache: Record<string, CachedItemPrice>,
  confirmedTrades: readonly ConfirmedTradeDelta[] | ActualProceedsOverridesMap,
  options: ApplyConfirmedTradesOptions & { nowMs?: number } = {},
): { items: StashItemEntry[]; priceCache: Record<string, CachedItemPrice> } {
  const deltas = extractConfirmedTradeDeltas(confirmedTrades);
  if (deltas.length === 0) {
    return { items: [...entries], priceCache: { ...priceCache } };
  }

  const now = options.nowMs ?? Date.now();
  const divineRate =
    options.rates?.divineInExalted && options.rates.divineInExalted > 0
      ? options.rates.divineInExalted
      : 150;
  const priceFormatRates = options.rates ?? {
    divineInExalted: divineRate,
    ratesInExalted: { exalted: 1, divine: divineRate, chaos: 6 },
  };
  const fallbackTab = options.defaultTabName?.trim() || entries[0]?.stashName || 'Stash';

  let items = entries.map((e) => ({ ...e }));
  const nextCache: Record<string, CachedItemPrice> = { ...priceCache };

  const updateCachedPriceForStack = (entry: StashItemEntry, prevStack: number) => {
    const existing = nextCache[entry.itemId];
    if (
      !existing ||
      existing.source === 'unpriced' ||
      existing.source === 'no-listings' ||
      typeof existing.estimatedExalted !== 'number' ||
      prevStack <= 0
    ) {
      return;
    }
    const unitEx = existing.estimatedExalted / prevStack;
    const nextTotalEx = roundTo(unitEx * entry.stackSize, 4);
    nextCache[entry.itemId] = {
      ...existing,
      estimatedExalted: nextTotalEx,
      estimatedDivine: divineRate > 0 ? roundTo(nextTotalEx / divineRate, 3) : 0,
      displayPrice: formatStashCompactPrice(nextTotalEx, priceFormatRates),
    };
  };

  for (const trade of deltas) {
    let remainingToSell = Math.max(0, trade.actualSoldQty);
    if (remainingToSell > 0) {
      const matching = items
        .map((item, idx) => ({ item, idx }))
        .filter(({ item }) =>
          rowMatchesCurrency(
            item.name ? `${item.name} (${item.typeLine})` : item.typeLine,
            item.typeLine,
            trade.paidCurrency,
          ),
        )
        .sort((a, b) => b.item.stackSize - a.item.stackSize);

      for (const { idx } of matching) {
        if (remainingToSell <= 0) break;
        const item = items[idx]!;
        const prevStack = item.stackSize;
        const take = Math.min(prevStack, remainingToSell);
        item.stackSize = Math.max(0, roundTo(prevStack - take, 4));
        remainingToSell = Math.max(0, roundTo(remainingToSell - take, 4));
        if (item.stackSize > 0) {
          updateCachedPriceForStack(item, prevStack);
        } else {
          delete nextCache[item.itemId];
        }
      }
      items = items.filter((e) => e.stackSize > 0);
    }

    const recvQty = Math.max(0, trade.actualReceivedQty);
    if (recvQty > 0) {
      const existingIdx = items.findIndex((item) =>
        rowMatchesCurrency(
          item.name ? `${item.name} (${item.typeLine})` : item.typeLine,
          item.typeLine,
          trade.receivedCurrency,
        ),
      );
      if (existingIdx >= 0) {
        const target = items[existingIdx]!;
        const prevStack = target.stackSize;
        target.stackSize = roundTo(prevStack + recvQty, 4);
        updateCachedPriceForStack(target, prevStack);
      } else {
        const meta = resolveCatalogMeta(trade.receivedCurrency, options.rates);
        const itemId = `local-trade::${meta.id}`;
        const synthetic = buildSyntheticItemEntry(
          itemId,
          fallbackTab,
          trade.receivedCurrency,
          recvQty,
          meta,
        );
        items.push(synthetic);
        if (meta.unitExalted !== undefined && Number.isFinite(meta.unitExalted)) {
          const totalEx = roundTo(meta.unitExalted * recvQty, 4);
          nextCache[itemId] = {
            itemId,
            estimatedExalted: totalEx,
            estimatedDivine: divineRate > 0 ? roundTo(totalEx / divineRate, 3) : 0,
            displayPrice: formatStashCompactPrice(totalEx, priceFormatRates),
            confidence: 70,
            source: 'snapshot',
            pricedAt: now,
            staleAfterMs: 24 * 60 * 60 * 1000,
          };
        }
      }
    }
  }

  return { items, priceCache: nextCache };
}
