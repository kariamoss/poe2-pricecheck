import {
  normalizeCurrencyId,
  type CurrencyRatesSnapshot,
} from '../data/currency-rates.js';
import type { TradeStaticCategory } from '../data/trade-data.js';
import {
  lookupUniquePriceEntry,
  type UniquePricesSnapshot,
} from '../data/unique-prices.js';
import type {
  RuneshapeParsedLine,
  RuneshapePricedEntry,
  RuneshapePriceSource,
  RuneshapePricingSummary,
  RuneshapeResolvedOverride,
} from './types.js';

export interface PriceRuneshapeOptions {
  staticData?: TradeStaticCategory[];
  uniquePrices?: UniquePricesSnapshot | null;
  resolvedOverrides?: Readonly<Record<string, RuneshapeResolvedOverride>>;
  /** Optional status map (e.g. `loading` / `error`) keyed by `dedupeKey`. */
  tradeStates?: Readonly<Record<string, { status: 'idle' | 'loading' | 'done' | 'error'; error?: string; tradeUrl?: string }>>;
}

interface ResolvedSnapshotUnit {
  unitExalted: number;
  priceSource: RuneshapePriceSource;
  iconId?: string;
}

function toSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\u2018\u2019'`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizeDisplayName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\u2018\u2019'`]/g, '')
    .replace(/\s+/g, ' ');
}

function formatDecimalNumber(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return '0';
  }
  if (value < 0.01) {
    return value.toFixed(3);
  }
  if (value >= 1000) {
    return Math.round(value).toString();
  }
  return value.toFixed(2);
}

/**
 * Format a Runeshape total price in Exalted / Divine without leading `~`.
 * Shows `div` as primary when `totalExalted >= divineInExalted` (with secondary `ex` equivalent).
 */
export function formatRuneshapePrice(
  totalExalted: number,
  divineInExalted: number,
): { displayPrice: string; secondaryDisplayPrice?: string } {
  if (!Number.isFinite(totalExalted) || totalExalted <= 0) {
    return { displayPrice: '-' };
  }
  if (Number.isFinite(divineInExalted) && divineInExalted > 0 && totalExalted >= divineInExalted) {
    const divAmount = totalExalted / divineInExalted;
    return {
      displayPrice: `${formatDecimalNumber(divAmount)} div`,
      secondaryDisplayPrice: `${formatDecimalNumber(totalExalted)} ex`,
    };
  }
  return {
    displayPrice: `${formatDecimalNumber(totalExalted)} ex`,
  };
}

function lookupInRatesOrCatalog(
  key: string,
  rates: CurrencyRatesSnapshot,
): { unitExalted: number; iconId: string } | null {
  if (!key) return null;
  const cat = rates.exchangeCatalog?.[key];
  if (
    cat &&
    typeof cat.valueInExalted === 'number' &&
    Number.isFinite(cat.valueInExalted) &&
    cat.valueInExalted > 0
  ) {
    return { unitExalted: cat.valueInExalted, iconId: cat.id || key };
  }
  const direct = rates.ratesInExalted[key];
  if (typeof direct === 'number' && Number.isFinite(direct) && direct > 0) {
    return { unitExalted: direct, iconId: key };
  }
  return null;
}

/**
 * Resolve the exact unit price in Exalted Orbs from local snapshots without any network call.
 * For Uncut Gems with a `(Level N)` suffix, strictly requires the exact level `N` key
 * (never silently substituting a different gem level).
 */
export function resolveRuneshapeUnitPrice(
  line: RuneshapeParsedLine,
  rates: CurrencyRatesSnapshot,
  staticData?: TradeStaticCategory[],
  uniquePrices?: UniquePricesSnapshot | null,
): ResolvedSnapshotUnit | null {
  const normBase = normalizeDisplayName(line.baseName);

  // Core pivot currencies: always exact
  if (normBase === 'exalted orb' || normBase === 'exalted') {
    return { unitExalted: 1, priceSource: 'exact-currency', iconId: 'exalted' };
  }
  if (normBase === 'divine orb' || normBase === 'divine') {
    const divRate = rates.divineInExalted > 0 ? rates.divineInExalted : 1;
    return { unitExalted: divRate, priceSource: 'exact-currency', iconId: 'divine' };
  }
  if (normBase === 'chaos orb' || normBase === 'chaos') {
    const chaosRate = rates.chaosInExalted;
    if (Number.isFinite(chaosRate) && chaosRate > 0) {
      return { unitExalted: chaosRate, priceSource: 'snapshot', iconId: 'chaos' };
    }
  }

  // Uncut Gems: strict exact-level matching (e.g. `uncut-spirit-gem-19`)
  const isUncutGem = /^uncut\s+(skill|spirit|support)\s+gem$/i.test(normBase);
  if (isUncutGem) {
    if (line.level === undefined) {
      return null;
    }
    const baseSlug = toSlug(line.baseName);
    const exactLevelKey = `${baseSlug}-${line.level}`;
    const foundByKey = lookupInRatesOrCatalog(exactLevelKey, rates);
    if (foundByKey) {
      return {
        unitExalted: foundByKey.unitExalted,
        priceSource: 'snapshot',
        iconId: foundByKey.iconId,
      };
    }

    const expectedFullNorm = normalizeDisplayName(line.itemName);
    if (rates.exchangeCatalog) {
      for (const [k, entry] of Object.entries(rates.exchangeCatalog)) {
        if (
          normalizeDisplayName(entry.name) === expectedFullNorm &&
          typeof entry.valueInExalted === 'number' &&
          Number.isFinite(entry.valueInExalted) &&
          entry.valueInExalted > 0
        ) {
          return {
            unitExalted: entry.valueInExalted,
            priceSource: 'snapshot',
            iconId: entry.id || k,
          };
        }
      }
    }

    // Never fall back to another gem level: leave unresolved for Trade2 lookup
    return null;
  }

  // Standard currencies, essences, runes, omens, fragments, etc.
  const candidateKeys = new Set<string>();
  try {
    candidateKeys.add(normalizeCurrencyId(line.itemName, staticData));
  } catch {
    // Ignore normalization failure and try slug/name lookups
  }
  candidateKeys.add(toSlug(line.itemName));
  if (line.level === undefined) {
    try {
      candidateKeys.add(normalizeCurrencyId(line.baseName, staticData));
    } catch {
      // Ignore
    }
    candidateKeys.add(toSlug(line.baseName));
    candidateKeys.add(line.baseName.trim().toLowerCase());
  }

  for (const key of candidateKeys) {
    const found = lookupInRatesOrCatalog(key, rates);
    if (found) {
      return {
        unitExalted: found.unitExalted,
        priceSource: 'snapshot',
        iconId: found.iconId,
      };
    }
  }

  // Exact display name match in poe.ninja exchangeCatalog
  const expectedNorm = normalizeDisplayName(line.itemName);
  if (rates.exchangeCatalog) {
    for (const [k, entry] of Object.entries(rates.exchangeCatalog)) {
      if (
        normalizeDisplayName(entry.name) === expectedNorm &&
        typeof entry.valueInExalted === 'number' &&
        Number.isFinite(entry.valueInExalted) &&
        entry.valueInExalted > 0
      ) {
        return {
          unitExalted: entry.valueInExalted,
          priceSource: 'snapshot',
          iconId: entry.id || k,
        };
      }
    }
  }

  // Optional fallback for standard Uniques when present in poe2scout snapshot
  if (uniquePrices && line.level === undefined) {
    const uniqueHit = lookupUniquePriceEntry(line.baseName, undefined, uniquePrices);
    if (uniqueHit && Number.isFinite(uniqueHit.priceExalted) && uniqueHit.priceExalted > 0) {
      return {
        unitExalted: uniqueHit.priceExalted,
        priceSource: 'snapshot',
      };
    }
  }

  return null;
}

/**
 * Price an ordered list of parsed Runeshape reward lines, applying any cached Trade2
 * overrides and computing the global best reward index.
 */
export function priceRuneshapeEntries(
  lines: readonly RuneshapeParsedLine[],
  rates: CurrencyRatesSnapshot,
  options: PriceRuneshapeOptions = {},
): RuneshapePricingSummary {
  const divRate = rates.divineInExalted > 0 ? rates.divineInExalted : 0;
  let bestIdx: number | null = null;
  let bestTotalEx = -1;
  let unresolvedCount = 0;

  const entries: RuneshapePricedEntry[] = lines.map((line, i) => {
    const displayIndex = i + 1;
    const override = options.resolvedOverrides?.[line.dedupeKey];
    const tradeState = options.tradeStates?.[line.dedupeKey];
    const snapshotHit = resolveRuneshapeUnitPrice(
      line,
      rates,
      options.staticData,
      options.uniquePrices,
    );

    const hasOverride =
      override !== undefined &&
      Number.isFinite(override.unitExalted) &&
      override.unitExalted > 0;

    const unitExalted = hasOverride
      ? override.unitExalted
      : snapshotHit?.unitExalted;
    const priceSource: RuneshapePriceSource = hasOverride
      ? 'trade2'
      : (snapshotHit?.priceSource ?? 'unresolved');

    const iconId = snapshotHit?.iconId ?? (
      /^uncut\s+(skill|spirit|support)\s+gem$/i.test(normalizeDisplayName(line.baseName)) &&
      line.level !== undefined
        ? `${toSlug(line.baseName)}-${line.level}`
        : toSlug(line.baseName)
    );

    if (unitExalted === undefined || !Number.isFinite(unitExalted) || unitExalted <= 0) {
      unresolvedCount += 1;
      const unresolvedEntry: RuneshapePricedEntry = {
        ...line,
        index: displayIndex,
        priceSource: 'unresolved',
        displayPrice: '-',
        iconId,
        isBest: false,
        isUnresolved: true,
      };
      const status = tradeState?.status ?? override?.status;
      if (status) unresolvedEntry.tradeStatus = status;
      const errMsg = tradeState?.error ?? override?.error;
      if (errMsg) unresolvedEntry.error = errMsg;
      const tradeUrl = tradeState?.tradeUrl ?? override?.tradeUrl;
      if (tradeUrl) unresolvedEntry.tradeUrl = tradeUrl;
      return unresolvedEntry;
    }

    const totalExalted = unitExalted * line.qty;
    const totalDivine = divRate > 0 ? totalExalted / divRate : undefined;
    const formatted = formatRuneshapePrice(totalExalted, divRate);

    if (totalExalted > bestTotalEx) {
      bestTotalEx = totalExalted;
      bestIdx = displayIndex;
    }

    const entry: RuneshapePricedEntry = {
      ...line,
      index: displayIndex,
      unitExalted,
      totalExalted,
      priceSource,
      displayPrice: formatted.displayPrice,
      iconId,
      isBest: false,
      isUnresolved: false,
    };
    if (totalDivine !== undefined) {
      entry.totalDivine = totalDivine;
    }
    if (formatted.secondaryDisplayPrice !== undefined) {
      entry.secondaryDisplayPrice = formatted.secondaryDisplayPrice;
    }
    if (line.qty > 1) {
      entry.unitDisplayPrice = `${formatDecimalNumber(unitExalted)} ex / u`;
    }
    const status = tradeState?.status ?? override?.status;
    if (status) entry.tradeStatus = status;
    const tradeUrl = tradeState?.tradeUrl ?? override?.tradeUrl;
    if (tradeUrl) entry.tradeUrl = tradeUrl;
    return entry;
  });

  if (bestIdx !== null) {
    const winner = entries[bestIdx - 1];
    if (winner) {
      winner.isBest = true;
    }
  }

  return {
    entries,
    bestIndex: bestIdx,
    totalRows: entries.length,
    unresolvedCount,
  };
}
