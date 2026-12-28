import type { HttpTransport } from '../net/http-transport.js';
import type { CacheEntry, CacheStorage } from './cache-storage.js';

export const DEFAULT_POE2SCOUT_BASE_URL = 'https://api.poe2scout.com';
export const DEFAULT_UNIQUE_PRICES_TTL_MS = 60 * 60 * 1000; // 1 hour (same as currency rates)
export const UNIQUE_PRICES_SCHEMA_VERSION = 2;

export const UNIQUE_PRICE_CATEGORIES = [
  'accessory',
  'armour',
  'flask',
  'jewel',
  'map',
  'weapon',
  'sanctum',
] as const;

export type UniquePriceCategory = (typeof UNIQUE_PRICE_CATEGORIES)[number];

export interface UniquePriceEntry {
  name: string;
  typeLine: string;
  category: string;
  /** Baseline market price expressed in Exalted Orbs (preserves decimals, never floored to 1). */
  priceExalted: number;
  /** True when `poe2scout` returned its ambiguous integer floor of `1` ex (often `< 1 ex` in-game). */
  isSubExaltedFloor?: boolean;
  quantity?: number;
}

export interface UniquePricesSnapshot {
  schemaVersion?: number;
  league: string;
  /** Keyed by normalized `"<name>::<typeLine>"` for exact disambiguation. */
  byNameAndType: Record<string, UniquePriceEntry>;
  /** Keyed by normalized `"<name>"` (populated only when unique or keeping highest-quantity entry). */
  byName: Record<string, UniquePriceEntry>;
  fetchedAt: number;
  source: 'poe2scout' | 'cache' | 'stale-cache' | 'unavailable';
}

export interface UniquePricesLoaderOptions {
  transport: HttpTransport;
  cache: CacheStorage;
  baseUrl?: string;
  ttlMs?: number;
  timeoutMs?: number;
  now?: () => number;
}

/**
 * Normalize a Unique item name or base type for resilient snapshot lookups
 * (handles casing, smart/straight apostrophes, and extra whitespace).
 */
export function normalizeUniqueLookupKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\u2018\u2019'`]/g, '')
    .replace(/\s+/g, ' ');
}

interface RawPoe2ScoutUniqueItem {
  Name?: unknown;
  Type?: unknown;
  CategoryApiId?: unknown;
  CurrentPrice?: unknown;
  CurrentQuantity?: unknown;
}

interface RawPoe2ScoutUniqueResponse {
  Pages?: unknown;
  Items?: unknown;
}

/**
 * Dynamically normalize a `UniquePriceEntry`, ensuring `isSubExaltedFloor` is always
 * derived for ambiguous `poe2scout` integer floor (`priceExalted === 1`) entries even
 * when loaded from a legacy cache file that predates the flag.
 */
export function normalizeUniquePriceEntry(
  entry: UniquePriceEntry,
  source: UniquePricesSnapshot['source'],
): UniquePriceEntry {
  const isPoe2ScoutLike =
    source === 'poe2scout' || source === 'cache' || source === 'stale-cache';
  if (
    isPoe2ScoutLike &&
    entry.priceExalted === 1 &&
    entry.isSubExaltedFloor === undefined
  ) {
    return { ...entry, isSubExaltedFloor: true };
  }
  return entry;
}

/**
 * Hydrate a cached or raw `UniquePricesSnapshot`, recomputing `isSubExaltedFloor`
 * dynamically on every entry so legacy disk caches never mask ambiguous `<= 1 ex` prices.
 */
export function hydrateUniquePricesSnapshot(
  raw: UniquePricesSnapshot,
  fetchedAt: number,
  source: UniquePricesSnapshot['source'],
): UniquePricesSnapshot {
  const byNameAndType: Record<string, UniquePriceEntry> = {};
  for (const [k, v] of Object.entries(raw.byNameAndType ?? {})) {
    if (v && Number.isFinite(v.priceExalted) && v.priceExalted > 0) {
      byNameAndType[k] = normalizeUniquePriceEntry(v, source);
    }
  }
  const byName: Record<string, UniquePriceEntry> = {};
  for (const [k, v] of Object.entries(raw.byName ?? {})) {
    if (v && Number.isFinite(v.priceExalted) && v.priceExalted > 0) {
      byName[k] = normalizeUniquePriceEntry(v, source);
    }
  }
  return {
    schemaVersion: UNIQUE_PRICES_SCHEMA_VERSION,
    league: raw.league,
    byNameAndType,
    byName,
    fetchedAt,
    source,
  };
}

/**
 * Merge raw `poe2scout` `/Uniques/ByCategory` item records into a `UniquePricesSnapshot`.
 */
export function buildUniquePricesSnapshot(
  league: string,
  items: readonly UniquePriceEntry[],
  fetchedAt: number,
  source: UniquePricesSnapshot['source'] = 'poe2scout',
): UniquePricesSnapshot {
  const byNameAndType: Record<string, UniquePriceEntry> = {};
  const byName: Record<string, UniquePriceEntry> = {};

  for (const rawItem of items) {
    if (
      !rawItem.name ||
      !Number.isFinite(rawItem.priceExalted) ||
      rawItem.priceExalted <= 0
    ) {
      continue;
    }
    const item = normalizeUniquePriceEntry(rawItem, source);
    const nameKey = normalizeUniqueLookupKey(item.name);
    const typeKey = normalizeUniqueLookupKey(item.typeLine || '');
    if (!nameKey) continue;

    if (typeKey) {
      byNameAndType[`${nameKey}::${typeKey}`] = item;
    }
    const existing = byName[nameKey];
    if (!existing || (item.quantity ?? 0) > (existing.quantity ?? 0)) {
      byName[nameKey] = item;
    }
  }

  return {
    schemaVersion: UNIQUE_PRICES_SCHEMA_VERSION,
    league,
    byNameAndType,
    byName,
    fetchedAt,
    source,
  };
}

/**
 * Parse a raw `poe2scout` `/Uniques/ByCategory` JSON payload into normalized entries.
 */
export function parsePoe2ScoutUniquePage(
  raw: unknown,
  fallbackCategory: string,
): { pages: number; entries: UniquePriceEntry[] } {
  if (!raw || typeof raw !== 'object') {
    return { pages: 1, entries: [] };
  }
  const obj = raw as RawPoe2ScoutUniqueResponse;
  const pages =
    typeof obj.Pages === 'number' && Number.isFinite(obj.Pages) && obj.Pages >= 1
      ? Math.floor(obj.Pages)
      : 1;
  if (!Array.isArray(obj.Items)) {
    return { pages, entries: [] };
  }

  const entries: UniquePriceEntry[] = [];
  for (const rawItem of obj.Items) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const it = rawItem as RawPoe2ScoutUniqueItem;
    const name = typeof it.Name === 'string' ? it.Name.trim() : '';
    const typeLine = typeof it.Type === 'string' ? it.Type.trim() : '';
    const price =
      typeof it.CurrentPrice === 'number' && Number.isFinite(it.CurrentPrice)
        ? it.CurrentPrice
        : NaN;
    if (!name || !Number.isFinite(price) || price <= 0) {
      continue;
    }
    const entry: UniquePriceEntry = {
      name,
      typeLine,
      category:
        typeof it.CategoryApiId === 'string' && it.CategoryApiId.trim()
          ? it.CategoryApiId.trim()
          : fallbackCategory,
      priceExalted: price,
    };
    if (price === 1) {
      entry.isSubExaltedFloor = true;
    }
    if (typeof it.CurrentQuantity === 'number' && Number.isFinite(it.CurrentQuantity)) {
      entry.quantity = it.CurrentQuantity;
    }
    entries.push(entry);
  }
  return { pages, entries };
}

/**
 * Look up a standard Unique baseline price entry (exact decimal preserved, never floored to 1):
 * 1) Exact normalized `name::typeLine` match (disambiguates shared names)
 * 2) Normalized `name` match
 */
export function lookupUniquePriceEntry(
  name: string | undefined,
  typeLine: string | undefined,
  snapshot: UniquePricesSnapshot | undefined | null,
): UniquePriceEntry | null {
  if (!snapshot || !name || !name.trim()) {
    return null;
  }
  const nameKey = normalizeUniqueLookupKey(name);
  if (!nameKey) {
    return null;
  }
  if (typeLine && typeLine.trim()) {
    const typeKey = normalizeUniqueLookupKey(typeLine);
    const exact = snapshot.byNameAndType[`${nameKey}::${typeKey}`];
    if (exact && Number.isFinite(exact.priceExalted) && exact.priceExalted > 0) {
      return normalizeUniquePriceEntry(exact, snapshot.source);
    }
  }
  const byNameMatch = snapshot.byName[nameKey];
  if (byNameMatch && Number.isFinite(byNameMatch.priceExalted) && byNameMatch.priceExalted > 0) {
    return normalizeUniquePriceEntry(byNameMatch, snapshot.source);
  }
  return null;
}

export function lookupUniquePriceExalted(
  name: string | undefined,
  typeLine: string | undefined,
  snapshot: UniquePricesSnapshot | undefined | null,
): number | null {
  return lookupUniquePriceEntry(name, typeLine, snapshot)?.priceExalted ?? null;
}

/**
 * Pure cached loader for PoE2 standard Unique prices from `api.poe2scout.com`.
 * Zero Trade2 quota consumed; degrades gracefully to stale cache or empty snapshot.
 */
export class UniquePricesLoader {
  private readonly transport: HttpTransport;
  private readonly cache: CacheStorage;
  private readonly baseUrl: string;
  private readonly ttlMs: number;
  private readonly timeoutMs: number;
  private readonly now: () => number;
  private readonly memoryCache = new Map<string, UniquePricesSnapshot>();

  constructor(options: UniquePricesLoaderOptions) {
    this.transport = options.transport;
    this.cache = options.cache;
    this.baseUrl = (options.baseUrl ?? DEFAULT_POE2SCOUT_BASE_URL).replace(/\/+$/, '');
    this.ttlMs = options.ttlMs ?? DEFAULT_UNIQUE_PRICES_TTL_MS;
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.now = options.now ?? (() => Date.now());
  }

  private cacheKey(league: string): string {
    const slug = league
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return `unique-prices-${slug || 'default'}`;
  }

  async load(league: string, options: { forceRefresh?: boolean } = {}): Promise<UniquePricesSnapshot> {
    const now = this.now();
    const leagueKey = league.trim().toLowerCase();
    const force = options.forceRefresh ?? false;

    const mem = this.memoryCache.get(leagueKey);
    if (!force && mem && mem.source !== 'unavailable' && now - mem.fetchedAt < this.ttlMs) {
      return mem;
    }

    const key = this.cacheKey(league);
    let cachedEntry: CacheEntry<UniquePricesSnapshot> | null | undefined;
    try {
      cachedEntry = await this.cache.get<UniquePricesSnapshot>(key);
    } catch {
      cachedEntry = undefined;
    }

    if (
      !force &&
      cachedEntry?.data &&
      now - cachedEntry.fetchedAt < this.ttlMs &&
      Object.keys(cachedEntry.data.byName).length > 0
    ) {
      const hydrated = hydrateUniquePricesSnapshot(
        cachedEntry.data,
        cachedEntry.fetchedAt,
        'cache',
      );
      this.memoryCache.set(leagueKey, hydrated);
      return hydrated;
    }

    const collected: UniquePriceEntry[] = [];
    let anySuccess = false;
    for (const category of UNIQUE_PRICE_CATEGORIES) {
      const url = `${this.baseUrl}/poe2/Leagues/${encodeURIComponent(league)}/Uniques/ByCategory?category=${encodeURIComponent(category)}&page=1&perPage=250`;
      try {
        const resp = await this.transport.request({
          method: 'GET',
          url,
          headers: { accept: 'application/json' },
          timeoutMs: this.timeoutMs,
        });
        if (resp.status < 200 || resp.status >= 300) {
          continue;
        }
        const parsedJson: unknown = JSON.parse(resp.body);
        const page1 = parsePoe2ScoutUniquePage(parsedJson, category);
        anySuccess = true;
        collected.push(...page1.entries);

        const maxPages = Math.min(page1.pages, 3);
        for (let p = 2; p <= maxPages; p++) {
          const nextUrl = `${this.baseUrl}/poe2/Leagues/${encodeURIComponent(league)}/Uniques/ByCategory?category=${encodeURIComponent(category)}&page=${p}&perPage=250`;
          const nextResp = await this.transport.request({
            method: 'GET',
            url: nextUrl,
            headers: { accept: 'application/json' },
            timeoutMs: this.timeoutMs,
          });
          if (nextResp.status < 200 || nextResp.status >= 300) {
            break;
          }
          const nextParsed: unknown = JSON.parse(nextResp.body);
          collected.push(...parsePoe2ScoutUniquePage(nextParsed, category).entries);
        }
      } catch {
        // Ignore individual category failures and keep any fetched categories
      }
    }

    if (anySuccess && collected.length > 0) {
      const snapshot = buildUniquePricesSnapshot(league, collected, now, 'poe2scout');
      this.memoryCache.set(leagueKey, snapshot);
      try {
        await this.cache.set<UniquePricesSnapshot>(key, {
          data: snapshot,
          fetchedAt: now,
        });
      } catch {
        // Non-fatal cache persistence failure
      }
      return snapshot;
    }

    if (cachedEntry?.data && Object.keys(cachedEntry.data.byName).length > 0) {
      const stale = hydrateUniquePricesSnapshot(
        cachedEntry.data,
        cachedEntry.fetchedAt,
        'stale-cache',
      );
      this.memoryCache.set(leagueKey, stale);
      return stale;
    }

    return buildUniquePricesSnapshot(league, [], now, 'unavailable');
  }
}
