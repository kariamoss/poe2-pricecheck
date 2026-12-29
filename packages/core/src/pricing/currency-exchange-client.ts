import type { CacheEntry, CacheStorage } from '../data/cache-storage.js';
import {
  buildCurrencyAliasMap,
  normalizeCurrencyId,
  type CoreCurrencyId,
  type CurrencyRatesSnapshot,
  type ExchangeCatalogEntry,
} from '../data/currency-rates.js';
import type { TradeStaticCategory } from '../data/trade-data.js';
import { normalizeHeaders, type HttpTransport } from '../net/http-transport.js';
import type { TradeHttpDebugEntry } from '../trade/trade-client.js';
import type { ParsedItem } from '../parser/item-parser.js';

export const DEFAULT_CURRENCY_EXCHANGE_BASE_URL =
  'https://web.poecdn.com/api/currency-exchange/poe2';
export const DEFAULT_CURRENCY_EXCHANGE_TTL_MS = 30 * 60 * 1000;

export const EXCHANGE_PIVOT_CURRENCIES: readonly CoreCurrencyId[] = [
  'exalted',
  'chaos',
  'divine',
] as const;

const PIVOT_SET = new Set<string>(EXCHANGE_PIVOT_CURRENCIES);

/**
 * GGG `Metadata/Items/...` path mappings to canonical PoE2 Trade2 / poe.ninja IDs.
 * Covers core orbs and common currency classes so raw CDN digests resolve cleanly.
 */
const METADATA_ID_ALIASES: Record<string, string> = {
  'metadata/items/currency/currencyaddmodtorare': 'exalted',
  'metadata/items/currency/currencyaddmodtorare2': 'greater-exalted-orb',
  'metadata/items/currency/currencyaddmodtorare3': 'perfect-exalted-orb',
  'metadata/items/currency/currencyrerollrare': 'chaos',
  'metadata/items/currency/currencyrerollrare2': 'greater-chaos-orb',
  'metadata/items/currency/currencyrerollrare3': 'perfect-chaos-orb',
  'metadata/items/currency/currencymodvalues': 'divine',
  'metadata/items/currency/currencyupgradetorare': 'alch',
  'metadata/items/currency/currencyupgrademagictorare': 'regal',
  'metadata/items/currency/currencyupgrademagictorare2': 'greater-regal-orb',
  'metadata/items/currency/currencyupgrademagictorare3': 'perfect-regal-orb',
  'metadata/items/currency/currencyupgradetomagic': 'transmute',
  'metadata/items/currency/currencyupgradetomagic2': 'greater-orb-of-transmutation',
  'metadata/items/currency/currencyupgradetomagic3': 'perfect-orb-of-transmutation',
  'metadata/items/currency/currencyaddmodtomagic': 'aug',
  'metadata/items/currency/currencyaddmodtomagic2': 'greater-orb-of-augmentation',
  'metadata/items/currency/currencyaddmodtomagic3': 'perfect-orb-of-augmentation',
  'metadata/items/currency/currencyupgradetounique': 'chance',
  'metadata/items/currency/currencyvaal': 'vaal',
  'metadata/items/currency/currencyremovemod': 'annul',
  'metadata/items/currency/annullorb': 'annul',
  'metadata/items/currency/currencyduplicate': 'mirror',
  'metadata/items/currency/currencyduplicatepiece': 'mirror-shard',
  'metadata/items/currency/hinekoraslock': 'hinekoras-lock',
  'metadata/items/currency/fracturingorb': 'fracturing-orb',
  'metadata/items/currency/currencyaddequipmentsocket': 'artificers',
  'metadata/items/currency/currencyarmourquality': 'scrap',
  'metadata/items/currency/currencyweaponquality': 'whetstone',
  'metadata/items/currency/currencyweaponmagicquality': 'etcher',
  'metadata/items/currency/currencyflaskquality': 'bauble',
  'metadata/items/currency/currencygemquality': 'gcp',
  'metadata/items/currency/currencyidentification': 'wisdom',
  'metadata/items/currency/currencyrerollsocketnumbers01': 'lesser-jewellers-orb',
  'metadata/items/currency/currencyrerollsocketnumbers02': 'greater-jewellers-orb',
  'metadata/items/currency/currencyrerollsocketnumbers03': 'perfect-jewellers-orb',
  'metadata/items/gems/supportgemdiallalineage': 'diallas-desire',
  'metadata/items/gems/supportgemdiallasdesirelineage': 'diallas-desire',
  'metadata/items/currency/architectsorb': 'architects-orb',
  'metadata/items/currency/kulemaksdominion': 'kulemaks-dominion',
  'metadata/items/mapfragments/kulemaksdominion': 'kulemaks-dominion',
  // Verified Abyssal Well / Bone crafting currencies (GGG internal market IDs)
  'metadata/items/currency/abyssalbenchticketweaponlow': 'gnawed-jawbone',
  'metadata/items/currency/abyssalbenchticketweapon': 'preserved-jawbone',
  'metadata/items/currency/abyssalbenchticketweaponhigh': 'ancient-jawbone',
  'metadata/items/currency/abyssalbenchticketarmourlow': 'gnawed-rib',
  'metadata/items/currency/abyssalbenchticketarmour': 'preserved-rib',
  'metadata/items/currency/abyssalbenchticketarmourhigh': 'ancient-rib',
  'metadata/items/currency/abyssalbenchticketjewellerylow': 'gnawed-collarbone',
  'metadata/items/currency/abyssalbenchticketjewellery': 'preserved-collarbone',
  'metadata/items/currency/abyssalbenchticketjewelleryhigh': 'ancient-collarbone',
  'metadata/items/currency/abyssalbenchticketbreach': 'altered-collarbone',
  'metadata/items/currency/abyssalbenchticketjewel': 'preserved-cranium',
  'metadata/items/currency/abysspinnaclekey': 'kulemaks-invitation',
  'metadata/items/mapfragments/abysspinnaclekey': 'kulemaks-invitation',
  'metadata/items/currency/currencyhinekoraslock': 'hinekoras-lock',
  'metadata/items/currency/currencyfracturerare': 'fracturing-orb',
};

/**
 * Bare GGG internal segment aliases (used both when parsing digests with varying path prefixes
 * and for reverse lookup against already-cached snapshots on disk).
 */
const INTERNAL_SEGMENT_ALIASES: Readonly<Record<string, string>> = {
  abyssalbenchticketweaponlow: 'gnawed-jawbone',
  abyssalbenchticketweapon: 'preserved-jawbone',
  abyssalbenchticketweaponhigh: 'ancient-jawbone',
  abyssalbenchticketarmourlow: 'gnawed-rib',
  abyssalbenchticketarmour: 'preserved-rib',
  abyssalbenchticketarmourhigh: 'ancient-rib',
  abyssalbenchticketjewellerylow: 'gnawed-collarbone',
  abyssalbenchticketjewellery: 'preserved-collarbone',
  abyssalbenchticketjewelleryhigh: 'ancient-collarbone',
  abyssalbenchticketbreach: 'altered-collarbone',
  abyssalbenchticketjewel: 'preserved-cranium',
  abysspinnaclekey: 'kulemaks-invitation',
  currencyhinekoraslock: 'hinekoras-lock',
  currencyfracturerare: 'fracturing-orb',
};

const CANONICAL_TO_INTERNAL_SEGMENTS: Readonly<Record<string, readonly string[]>> = (() => {
  const map: Record<string, string[]> = {};
  for (const [internalSeg, canonicalId] of Object.entries(INTERNAL_SEGMENT_ALIASES)) {
    const list = map[canonicalId] ?? (map[canonicalId] = []);
    list.push(internalSeg);
  }
  return map;
})();

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function decodeBase64Pure(input: string): string | null {
  const cleaned = input.replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/=]/g, '');
  if (!cleaned) return null;
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned.charAt(i);
    if (ch === '=') break;
    const idx = BASE64_CHARS.indexOf(ch);
    if (idx < 0) return null;
    buffer = (buffer << 6) | idx;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((buffer >> bits) & 0xff);
    }
  }
  return out;
}

/**
 * Extract unique `metadata/items/...` -> canonical static ID mappings from
 * `/api/trade2/data/static` base64-encoded `/gen/image/<b64>/...` URLs.
 * Paths shared by multiple static entries (e.g. normal/greater/perfect orbs sharing an icon)
 * are skipped so explicit `METADATA_ID_ALIASES` handles them unambiguously.
 */
export function buildStaticMetadataPathMap(
  staticData?: TradeStaticCategory[],
): Record<string, string> {
  const result: Record<string, string> = {};
  if (!staticData) {
    return result;
  }

  const counts = new Map<string, number>();
  const candidates: Array<{ metaPath: string; id: string }> = [];

  for (const cat of staticData) {
    if (cat.id === 'Waystones' || cat.id === 'Misc') {
      continue;
    }
    for (const entry of cat.entries) {
      if (!entry.id || entry.id === 'sep' || !entry.image) {
        continue;
      }
      const match = /\/gen\/image\/([A-Za-z0-9+/_-]+)\//.exec(entry.image);
      if (!match?.[1]) {
        continue;
      }
      const decoded = decodeBase64Pure(match[1]);
      if (!decoded) {
        continue;
      }
      const fMatch = /"f"\s*:\s*"2DItems\/([^"]+)"/i.exec(decoded);
      if (!fMatch?.[1]) {
        continue;
      }
      const metaPath = `metadata/items/${fMatch[1].toLowerCase()}`;
      counts.set(metaPath, (counts.get(metaPath) ?? 0) + 1);
      candidates.push({ metaPath, id: entry.id.trim().toLowerCase() });
    }
  }

  for (const { metaPath, id } of candidates) {
    if ((counts.get(metaPath) ?? 0) === 1) {
      result[metaPath] = id;
    }
  }
  return result;
}

/**
 * Extract unique icon filename stems (e.g. `omenonabyssrerolloptions` from
 * `https://assets.poe.ninja/poe2/items/omen/omenonabyssrerolloptions.webp`)
 * to match GGG `Metadata/Items/.../<Segment>` market IDs across Omens, Catalysts,
 * Essences, Soul Cores, Runes, Idols, Fragments, and Lineage Gems.
 */
export function buildCatalogIconSegmentMap(
  exchangeCatalog?: Record<string, ExchangeCatalogEntry>,
): Record<string, string> {
  const result: Record<string, string> = {};
  if (!exchangeCatalog) {
    return result;
  }

  const seenIds = new Set<string>();
  const counts = new Map<string, number>();
  const candidates: Array<{ stem: string; id: string }> = [];

  for (const entry of Object.values(exchangeCatalog)) {
    if (seenIds.has(entry.id) || !entry.icon) continue;
    seenIds.add(entry.id);
    const cleanUrl = entry.icon.split('?')[0] ?? '';
    const lastSlash = cleanUrl.lastIndexOf('/');
    const file = (lastSlash >= 0 ? cleanUrl.slice(lastSlash + 1) : cleanUrl).toLowerCase();
    const stem = file.replace(/\.[a-z0-9]+$/i, '').replace(/[^a-z0-9]/g, '');
    if (stem.length < 4) continue;
    counts.set(stem, (counts.get(stem) ?? 0) + 1);
    candidates.push({ stem, id: entry.id.trim().toLowerCase() });
  }

  for (const { stem, id } of candidates) {
    if ((counts.get(stem) ?? 0) === 1) {
      result[stem] = id;
    }
  }
  // Also index compact apostrophe/hyphen-free catalog IDs and names
  // (e.g. `diallasdesire` -> `diallas-desire`, `architectsorb` -> `architects-orb`)
  const compactCounts = new Map<string, number>();
  const compactCandidates: Array<{ compact: string; id: string }> = [];
  const seenForCompact = new Set<string>();
  for (const entry of Object.values(exchangeCatalog)) {
    if (seenForCompact.has(entry.id)) continue;
    seenForCompact.add(entry.id);
    const idCompact = entry.id.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (idCompact.length >= 4) {
      compactCounts.set(idCompact, (compactCounts.get(idCompact) ?? 0) + 1);
      compactCandidates.push({ compact: idCompact, id: entry.id.trim().toLowerCase() });
    }
    const nameCompact = entry.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (nameCompact.length >= 4 && nameCompact !== idCompact) {
      compactCounts.set(nameCompact, (compactCounts.get(nameCompact) ?? 0) + 1);
      compactCandidates.push({ compact: nameCompact, id: entry.id.trim().toLowerCase() });
    }
  }
  for (const { compact, id } of compactCandidates) {
    if ((compactCounts.get(compact) ?? 0) === 1 && result[compact] === undefined) {
      result[compact] = id;
    }
  }
  return result;
}

export interface ExchangePairStats {
  baseId: string;
  quoteId: CoreCurrencyId;
  /** Hourly volume traded on the base (item) side */
  baseVolume: number;
  /** Hourly volume traded on the quote (pivot currency) side */
  quoteVolume: number;
  /** Lowest observed quote-per-base ratio during the hour */
  lowestRatio: number;
  /** Highest observed quote-per-base ratio during the hour */
  highestRatio: number;
  /** Volume-weighted average quote-per-base ratio when both volumes > 0 */
  vwapRatio?: number;
  lowestStockBase?: number;
  highestStockBase?: number;
  lowestStockQuote?: number;
  highestStockQuote?: number;
  digestId?: number;
}

export interface CurrencyExchangeSnapshot {
  league: string;
  fetchedAt: number;
  digestId?: number;
  source: 'ggg-cdn' | 'cache' | 'stale-cache' | 'unavailable';
  fallbackReason?: string;
  /** Keyed by `${baseId}|${quoteId}` */
  pairs: Record<string, ExchangePairStats>;
}

export interface CurrencyExchangeClientOptions {
  transport: HttpTransport;
  cache?: CacheStorage;
  baseUrl?: string;
  /** Cache TTL in milliseconds (default: 30 minutes) */
  ttlMs?: number;
  /** Timeout for GGG CDN requests in milliseconds (default: 8000 ms) */
  timeoutMs?: number;
  staticData?: TradeStaticCategory[];
  now?: () => number;
  /** Optional diagnostic logger for CDN fallback/errors */
  onDiagnostic?: (message: string) => void;
}

export interface LoadExchangeOptions {
  forceRefresh?: boolean;
  /** Optional explicit hourly digest Unix timestamp (seconds) */
  digestId?: number;
  staticData?: TradeStaticCategory[];
  /** Optional poe.ninja Exchange catalog used to map icon basenames to GGG metadata paths */
  exchangeCatalog?: Record<string, ExchangeCatalogEntry>;
}

interface RawGggMarket {
  league?: unknown;
  market_id?: unknown;
  market_pair?: unknown;
  volume_traded?: Record<string, unknown>;
  lowest_stock?: Record<string, unknown>;
  highest_stock?: Record<string, unknown>;
  lowest_ratio?: Record<string, unknown>;
  highest_ratio?: Record<string, unknown>;
}

interface RawGggExchangeResponse {
  next_change_id?: unknown;
  markets?: unknown;
}

export function buildExchangePairKey(baseId: string, quoteId: CoreCurrencyId): string {
  return `${baseId.trim().toLowerCase()}|${quoteId}`;
}

export function normalizeExchangeItemId(
  rawId: string,
  aliasMap?: Record<string, string>,
  metadataPathMap?: Record<string, string>,
  iconSegmentMap?: Record<string, string>,
): string {
  const trimmed = rawId.trim();
  const lower = trimmed.toLowerCase();
  if (!lower) {
    return '';
  }

  const metaMapped = METADATA_ID_ALIASES[lower];
  if (metaMapped) {
    return metaMapped;
  }

  if (metadataPathMap) {
    const dynamicMeta = metadataPathMap[lower];
    if (dynamicMeta) {
      return dynamicMeta;
    }
  }

  // Strip GGG metadata path prefix if present and match against verified internal aliases,
  // poe.ninja icon basename, or compact slug
  const lastSegment = lower.includes('/') ? lower.slice(lower.lastIndexOf('/') + 1) : lower;
  const compactSeg = lastSegment.replace(/['’`\-_\s]+/g, '').replace(/[^a-z0-9]/g, '');
  const internalMapped =
    INTERNAL_SEGMENT_ALIASES[lastSegment] ?? INTERNAL_SEGMENT_ALIASES[compactSeg];
  if (internalMapped) {
    return internalMapped;
  }
  if (iconSegmentMap) {
    const iconMapped = iconSegmentMap[compactSeg];
    if (iconMapped) {
      return iconMapped;
    }
  }
  if (aliasMap) {
    const noApos = lastSegment.replace(/['’`]/g, '');
    const exact = aliasMap[lower] ?? aliasMap[lastSegment] ?? aliasMap[noApos] ?? aliasMap[compactSeg];
    if (exact) {
      return exact.toLowerCase();
    }
  }

  const normalizedSlug = lastSegment
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalizedSlug || lastSegment;
}

function readPositiveNumber(dict: Record<string, unknown> | undefined, key: string): number | undefined {
  if (!dict || typeof dict !== 'object') {
    return undefined;
  }
  const val = dict[key];
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return val;
  }
  return undefined;
}

function readNonNegativeNumber(dict: Record<string, unknown> | undefined, key: string): number | undefined {
  if (!dict || typeof dict !== 'object') {
    return undefined;
  }
  const val = dict[key];
  if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
    return val;
  }
  return undefined;
}

function extractRatioQuotePerBase(
  ratioDict: Record<string, unknown> | undefined,
  rawBase: string,
  rawQuote: string,
): number | undefined {
  if (!ratioDict || typeof ratioDict !== 'object') {
    return undefined;
  }
  const quoteVal = readPositiveNumber(ratioDict, rawQuote);
  const baseVal = readPositiveNumber(ratioDict, rawBase);
  if (quoteVal !== undefined && baseVal !== undefined) {
    return quoteVal / baseVal;
  }
  return undefined;
}

function extractRawMarketPair(market: RawGggMarket): [string, string] | null {
  if (Array.isArray(market.market_pair) && market.market_pair.length >= 2) {
    const a = market.market_pair[0];
    const b = market.market_pair[1];
    if (typeof a === 'string' && typeof b === 'string' && a.trim() && b.trim()) {
      return [a.trim(), b.trim()];
    }
  }
  if (typeof market.market_id === 'string' && market.market_id.includes('|')) {
    const parts = market.market_id.split('|');
    const a = parts[0]?.trim();
    const b = parts[1]?.trim();
    if (a && b) {
      return [a, b];
    }
  }
  return null;
}

/**
 * Parse a GGG public Currency Exchange hourly digest payload (`markets[]`)
 * for a given league into `ExchangePairStats` keyed by `${baseId}|${quoteId}`
 * for every pair touching `exalted`, `chaos`, or `divine`.
 */
export function parseGggExchangeDigest(
  payload: unknown,
  league: string,
  staticData?: TradeStaticCategory[],
  exchangeCatalog?: Record<string, ExchangeCatalogEntry>,
): { digestId?: number; pairs: Record<string, ExchangePairStats> } | null {
  if (!payload || typeof payload !== 'object') {
    return null;
  }
  const data = payload as RawGggExchangeResponse;
  if (!Array.isArray(data.markets)) {
    return null;
  }

  const digestId =
    typeof data.next_change_id === 'number' && Number.isFinite(data.next_change_id)
      ? Math.trunc(data.next_change_id)
      : undefined;
  const aliasMap = buildCurrencyAliasMap(staticData);
  const metadataPathMap = buildStaticMetadataPathMap(staticData);
  const iconSegmentMap = buildCatalogIconSegmentMap(exchangeCatalog);
  const targetLeague = league.trim().toLowerCase();
  const pairs: Record<string, ExchangePairStats> = {};

  const recordPair = (
    rawBase: string,
    rawQuote: string,
    baseId: string,
    quoteId: CoreCurrencyId,
    market: RawGggMarket,
  ) => {
    const baseVolume = readNonNegativeNumber(market.volume_traded, rawBase) ?? 0;
    const quoteVolume = readNonNegativeNumber(market.volume_traded, rawQuote) ?? 0;

    const rLowRaw = extractRatioQuotePerBase(market.lowest_ratio, rawBase, rawQuote);
    const rHighRaw = extractRatioQuotePerBase(market.highest_ratio, rawBase, rawQuote);
    const vwap = baseVolume > 0 && quoteVolume > 0 ? quoteVolume / baseVolume : undefined;

    let lowestRatio: number;
    let highestRatio: number;
    if (rLowRaw !== undefined && rHighRaw !== undefined) {
      lowestRatio = Math.min(rLowRaw, rHighRaw);
      highestRatio = Math.max(rLowRaw, rHighRaw);
    } else if (rLowRaw !== undefined) {
      lowestRatio = rLowRaw;
      highestRatio = rLowRaw;
    } else if (rHighRaw !== undefined) {
      lowestRatio = rHighRaw;
      highestRatio = rHighRaw;
    } else if (vwap !== undefined) {
      lowestRatio = vwap;
      highestRatio = vwap;
    } else {
      return;
    }

    const stats: ExchangePairStats = {
      baseId,
      quoteId,
      baseVolume,
      quoteVolume,
      lowestRatio,
      highestRatio,
    };
    if (vwap !== undefined) stats.vwapRatio = vwap;
    const lowStockBase = readNonNegativeNumber(market.lowest_stock, rawBase);
    const highStockBase = readNonNegativeNumber(market.highest_stock, rawBase);
    const lowStockQuote = readNonNegativeNumber(market.lowest_stock, rawQuote);
    const highStockQuote = readNonNegativeNumber(market.highest_stock, rawQuote);
    if (lowStockBase !== undefined) stats.lowestStockBase = lowStockBase;
    if (highStockBase !== undefined) stats.highestStockBase = highStockBase;
    if (lowStockQuote !== undefined) stats.lowestStockQuote = lowStockQuote;
    if (highStockQuote !== undefined) stats.highestStockQuote = highStockQuote;
    if (digestId !== undefined) stats.digestId = digestId;

    const key = buildExchangePairKey(baseId, quoteId);
    const existing = pairs[key];
    if (!existing) {
      pairs[key] = stats;
    } else {
      // Aggregate multiple market entries for the same normalized pair
      existing.baseVolume += baseVolume;
      existing.quoteVolume += quoteVolume;
      existing.lowestRatio = Math.min(existing.lowestRatio, lowestRatio);
      existing.highestRatio = Math.max(existing.highestRatio, highestRatio);
      if (existing.baseVolume > 0 && existing.quoteVolume > 0) {
        existing.vwapRatio = existing.quoteVolume / existing.baseVolume;
      }
    }
  };

  for (const rawMarket of data.markets) {
    if (!rawMarket || typeof rawMarket !== 'object') {
      continue;
    }
    const market = rawMarket as RawGggMarket;
    if (typeof market.league !== 'string' || market.league.trim().toLowerCase() !== targetLeague) {
      continue;
    }

    const pair = extractRawMarketPair(market);
    if (!pair) {
      continue;
    }
    const [rawA, rawB] = pair;
    const idA = normalizeExchangeItemId(rawA, aliasMap, metadataPathMap, iconSegmentMap);
    const idB = normalizeExchangeItemId(rawB, aliasMap, metadataPathMap, iconSegmentMap);
    if (!idA || !idB || idA === idB) {
      continue;
    }

    if (PIVOT_SET.has(idB)) {
      recordPair(rawA, rawB, idA, idB as CoreCurrencyId, market);
    }
    if (PIVOT_SET.has(idA)) {
      recordPair(rawB, rawA, idB, idA as CoreCurrencyId, market);
    }
  }

  return digestId !== undefined ? { digestId, pairs } : { pairs };
}

const DEFAULT_EXCHANGE_ALIAS_MAP = buildCurrencyAliasMap();

/**
 * Resolve any currency ID, slug, or display name (e.g. `orb-of-annulment`, `Divine Orb`,
 * `annul`, `exalted-orb`) to the canonical exchange ID used across `rates` and GGG pair keys.
 */
export function resolveCanonicalExchangeId(
  rawId: string,
  aliasMap?: Record<string, string>,
): string {
  const trimmed = rawId.trim();
  const lower = trimmed.toLowerCase();
  if (!lower) {
    return '';
  }
  const activeMap = aliasMap ?? DEFAULT_EXCHANGE_ALIAS_MAP;
  const slug = lower
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const spaced = slug.replace(/-/g, ' ');
  const mapped = activeMap[lower] ?? activeMap[slug] ?? activeMap[spaced];
  if (mapped) {
    return mapped.toLowerCase();
  }
  return slug || lower;
}

/**
 * Look up hourly exchange pair stats for `(itemId, quoteId)` in a snapshot.
 */
export function getExchangePairStats(
  snapshot: CurrencyExchangeSnapshot | undefined,
  itemId: string,
  quoteId: CoreCurrencyId,
): ExchangePairStats | undefined {
  if (!snapshot) {
    return undefined;
  }
  const lowerId = itemId.trim().toLowerCase();
  const rawKey = buildExchangePairKey(lowerId, quoteId);
  const direct = snapshot.pairs[rawKey];
  if (direct) {
    return direct;
  }
  const canonical = resolveCanonicalExchangeId(lowerId);
  if (canonical && canonical !== lowerId) {
    const canonicalDirect = snapshot.pairs[buildExchangePairKey(canonical, quoteId)];
    if (canonicalDirect) {
      return canonicalDirect;
    }
  }
  // Reverse lookup for snapshots cached on disk before new internal aliases were added
  const targetCanonical = canonical || lowerId;
  const legacySegments = CANONICAL_TO_INTERNAL_SEGMENTS[targetCanonical];
  if (legacySegments) {
    for (const seg of legacySegments) {
      const hit = snapshot.pairs[buildExchangePairKey(seg, quoteId)];
      if (hit) {
        return hit;
      }
    }
  }
  return undefined;
}

/**
 * Pure client for GGG's public Currency Exchange hourly digest CDN
 * (`https://web.poecdn.com/api/currency-exchange/poe2`) with memory + disk caching
 * (TTL 30 min) and graceful degradation when unavailable.
 */
export class CurrencyExchangeClient {
  private readonly transport: HttpTransport;
  private readonly cache: CacheStorage | undefined;
  private readonly baseUrl: string;
  private readonly ttlMs: number;
  private readonly timeoutMs: number;
  private readonly staticData: TradeStaticCategory[] | undefined;
  private readonly now: () => number;
  private readonly onDiagnostic: ((message: string) => void) | undefined;
  private readonly onHttpDebugLog: ((entry: TradeHttpDebugEntry) => void) | undefined;
  private readonly memoryCache = new Map<string, CurrencyExchangeSnapshot>();

  constructor(options: CurrencyExchangeClientOptions & { onHttpDebugLog?: (entry: TradeHttpDebugEntry) => void }) {
    this.transport = options.transport;
    this.cache = options.cache;
    this.baseUrl = (options.baseUrl ?? DEFAULT_CURRENCY_EXCHANGE_BASE_URL).replace(/\/+$/, '');
    this.ttlMs = options.ttlMs ?? DEFAULT_CURRENCY_EXCHANGE_TTL_MS;
    this.timeoutMs = options.timeoutMs ?? 8000;
    this.staticData = options.staticData;
    this.now = options.now ?? (() => Date.now());
    this.onDiagnostic = options.onDiagnostic;
    this.onHttpDebugLog = options.onHttpDebugLog;
  }

  private diag(message: string): void {
    this.onDiagnostic?.(message);
  }

  private cacheKeyForLeague(league: string): string {
    const slug = league.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    return `currency-exchange-poe2-${slug || 'default'}`;
  }

  getCachedSnapshot(league: string): CurrencyExchangeSnapshot | undefined {
    return this.memoryCache.get(league.trim().toLowerCase());
  }

  async loadSnapshot(
    league: string,
    options: LoadExchangeOptions = {},
  ): Promise<CurrencyExchangeSnapshot> {
    const leagueKey = league.trim().toLowerCase();
    const cacheKey = this.cacheKeyForLeague(league);
    const now = this.now();
    const forceRefresh = options.forceRefresh ?? false;
    const staticData = options.staticData ?? this.staticData;

    const mem = this.memoryCache.get(leagueKey);
    if (!forceRefresh && mem && mem.source !== 'unavailable' && now - mem.fetchedAt < this.ttlMs) {
      return {
        ...mem,
        source: 'cache',
      };
    }

    let diskEntry: CacheEntry<CurrencyExchangeSnapshot> | null = null;
    if (this.cache) {
      try {
        diskEntry = await this.cache.get<CurrencyExchangeSnapshot>(cacheKey);
      } catch {
        diskEntry = null;
      }
      if (
        !forceRefresh &&
        diskEntry?.data &&
        Object.keys(diskEntry.data.pairs).length > 0 &&
        now - diskEntry.fetchedAt < this.ttlMs
      ) {
        const hydrated: CurrencyExchangeSnapshot = {
          ...diskEntry.data,
          league,
          fetchedAt: diskEntry.fetchedAt,
          source: 'cache',
        };
        this.memoryCache.set(leagueKey, hydrated);
        return hydrated;
      }
    }

    // GGG's base endpoint `/poe2` starts at the historical genesis (empty `markets: []`).
    // Query the completed hourly digest `H-1`, falling back to `H-2` and `H-3` if not yet published.
    const candidateDigests: number[] = [];
    if (options.digestId !== undefined) {
      candidateDigests.push(Math.trunc(options.digestId));
    } else {
      const currentHourSec = Math.floor(now / 1000 / 3600) * 3600;
      candidateDigests.push(currentHourSec - 3600, currentHourSec - 7200, currentHourSec - 10_800);
    }

    const errors: string[] = [];
    for (const digestTs of candidateDigests) {
      const url = `${this.baseUrl}/${digestTs}`;
      try {
        const response = await this.transport.request({
          method: 'GET',
          url,
          headers: { accept: 'application/json' },
          timeoutMs: this.timeoutMs,
        });

        if (this.onHttpDebugLog) {
          const h = normalizeHeaders(response.headers);
          const entry: TradeHttpDebugEntry = {
            ts: new Date(this.now()).toISOString(),
            source: 'exchange',
            endpoint: 'fetch',
            mode: 'anon',
            hasAccountFilter: false,
            status: response.status,
          };
          if (h['retry-after']) entry.retryAfter = h['retry-after'];
          if (h['server']) entry.server = h['server'];
          if (h['cf-ray']) entry.cfRay = h['cf-ray'];
          if (response.status >= 400 && response.body) {
            entry.bodyExcerpt = response.body.replace(/\s+/g, ' ').trim().slice(0, 200);
          }
          this.onHttpDebugLog(entry);
        }

        if (response.status < 200 || response.status >= 300) {
          const msg = `HTTP ${response.status} on ${url}`;
          errors.push(msg);
          this.diag(`[CurrencyExchange] ${msg}`);
          continue;
        }

        let parsedJson: unknown;
        try {
          parsedJson = JSON.parse(response.body);
        } catch {
          const msg = `Invalid JSON on ${url}`;
          errors.push(msg);
          this.diag(`[CurrencyExchange] ${msg}`);
          continue;
        }

        const parsed = parseGggExchangeDigest(
          parsedJson,
          league,
          staticData,
          options.exchangeCatalog,
        );
        if (!parsed) {
          const msg = `Unexpected schema on ${url}`;
          errors.push(msg);
          this.diag(`[CurrencyExchange] ${msg}`);
          continue;
        }

        if (Object.keys(parsed.pairs).length === 0) {
          const msg = `No active pairs for "${league}" in digest ${digestTs}`;
          errors.push(msg);
          this.diag(`[CurrencyExchange] ${msg}`);
          continue;
        }

        const snapshot: CurrencyExchangeSnapshot = {
          league,
          fetchedAt: now,
          source: 'ggg-cdn',
          digestId: digestTs,
          pairs: parsed.pairs,
        };

        this.memoryCache.set(leagueKey, snapshot);
        if (this.cache) {
          try {
            await this.cache.set(cacheKey, {
              data: snapshot,
              fetchedAt: now,
            });
          } catch {
            // Best-effort disk cache
          }
        }
        return snapshot;
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        const msg = `Request failed on ${url}: ${reason}`;
        errors.push(msg);
        this.diag(`[CurrencyExchange] ${msg}`);
      }
    }

    const finalReason = errors.join(' | ') || 'No GGG hourly digest available';
    this.diag(`[CurrencyExchange] Falling back to poe.ninja only: ${finalReason}`);
    return this.fallback(league, leagueKey, mem ?? diskEntry?.data, now, finalReason);
  }

  private fallback(
    league: string,
    leagueKey: string,
    stale: CurrencyExchangeSnapshot | undefined,
    now: number,
    reason: string,
  ): CurrencyExchangeSnapshot {
    if (stale && Object.keys(stale.pairs).length > 0) {
      const degraded: CurrencyExchangeSnapshot = {
        ...stale,
        league,
        source: 'stale-cache',
        fallbackReason: reason,
      };
      this.memoryCache.set(leagueKey, degraded);
      return degraded;
    }
    return {
      league,
      fetchedAt: now,
      source: 'unavailable',
      fallbackReason: reason,
      pairs: {},
    };
  }
}

export interface MatchedExchangeItem {
  id: string;
  name: string;
  category: string;
  stackSize: number;
  maxStackSize?: number;
  gemLevel?: number;
  catalogEntry?: ExchangeCatalogEntry;
}

function slugifyName(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Infer a human-friendly Exchange category from a parsed PoE2 item when not present in catalog.
 */
export function inferExchangeCategoryFromItem(item: ParsedItem): string {
  const cat = item.category.toLowerCase();
  const typeLower = item.typeLine.trim().toLowerCase();
  if (cat === 'currency.omen' || typeLower.startsWith('omen of ')) return 'Ritual';
  if (cat === 'currency.rune') return 'Runes';
  if (cat === 'currency.soulcore') return 'SoulCores';
  if (cat === 'currency.idol') return 'Idols';
  if (cat === 'map.fragment' || cat === 'map.bosskey' || cat === 'map.breachstone') return 'Fragments';
  if (cat.startsWith('gem.')) {
    return /lineage/i.test(item.itemClass) || /lineage/i.test(typeLower)
      ? 'LineageSupportGems'
      : 'UncutGems';
  }
  if (typeLower.includes('catalyst')) return 'Breach';
  if (typeLower.includes('essence')) return 'Essences';
  if (typeLower.includes('liquid ') || typeLower.includes('emotion')) return 'Delirium';
  if (
    typeLower.includes('jawbone') ||
    typeLower.includes('collarbone') ||
    typeLower.includes('rib') ||
    typeLower.includes('cranium') ||
    typeLower.includes("'s gaze")
  ) {
    return 'Abyss';
  }
  return 'Currency';
}

/**
 * Match a parsed PoE2 stackable item (currency, omen, fragment, catalyst, essence,
 * soul core, rune, uncut/lineage gem, etc.) to its Exchange catalog entry and stack size.
 */
export function matchParsedItemToExchange(
  item: ParsedItem,
  rates: CurrencyRatesSnapshot,
  staticData?: TradeStaticCategory[],
): MatchedExchangeItem | null {
  const rawType = item.typeLine.trim();
  if (!rawType) {
    return null;
  }

  const stackSize = Math.max(1, item.stackSize?.current ?? 1);
  const maxStackSize = item.stackSize?.max;
  const gemLevel = item.properties.gemLevel;
  const catalog = rates.exchangeCatalog;

  const candidateKeys: string[] = [];
  const pushKey = (k: string | undefined) => {
    if (!k) return;
    const norm = k.trim().toLowerCase();
    if (norm && !candidateKeys.includes(norm)) {
      candidateKeys.push(norm);
    }
  };

  try {
    pushKey(normalizeCurrencyId(rawType, staticData));
  } catch {
    // Ignore normalization failure and try slug/name fallbacks
  }

  const slug = slugifyName(rawType);
  if (gemLevel !== undefined && /^uncut\b/i.test(rawType)) {
    pushKey(`${slug}-level-${gemLevel}`);
    pushKey(`${slug}-${gemLevel}`);
  }
  pushKey(slug);
  pushKey(rawType.toLowerCase());
  if (item.name && item.name.trim()) {
    pushKey(slugifyName(item.name));
    pushKey(item.name.trim().toLowerCase());
  }

  let catalogEntry: ExchangeCatalogEntry | undefined;
  if (catalog) {
    for (const key of candidateKeys) {
      if (catalog[key]) {
        catalogEntry = catalog[key];
        break;
      }
    }
    if (!catalogEntry) {
      const typeLower = rawType.toLowerCase();
      for (const entry of Object.values(catalog)) {
        if (entry.name.trim().toLowerCase() === typeLower) {
          catalogEntry = entry;
          break;
        }
        if (
          gemLevel !== undefined &&
          entry.name.trim().toLowerCase() === `${typeLower} (level ${gemLevel})`
        ) {
          catalogEntry = entry;
          break;
        }
      }
    }
  }

  if (catalogEntry) {
    const matched: MatchedExchangeItem = {
      id: catalogEntry.id,
      name: catalogEntry.name,
      category: catalogEntry.category,
      stackSize,
      catalogEntry,
    };
    if (maxStackSize !== undefined) matched.maxStackSize = maxStackSize;
    if (gemLevel !== undefined) matched.gemLevel = gemLevel;
    return matched;
  }

  // Fallback to ratesInExalted (e.g. legacy snapshots or minimal test fixtures)
  for (const key of candidateKeys) {
    const val = rates.ratesInExalted[key];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      const matched: MatchedExchangeItem = {
        id: key,
        name: rawType,
        category: inferExchangeCategoryFromItem(item),
        stackSize,
      };
      if (maxStackSize !== undefined) matched.maxStackSize = maxStackSize;
      if (gemLevel !== undefined) matched.gemLevel = gemLevel;
      return matched;
    }
  }

  return null;
}
