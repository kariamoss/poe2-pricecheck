import {
  normalizeHeaders,
  throwIfAborted,
  type HttpAbortSignal,
  type HttpRequest,
  type HttpResponse,
  type HttpTransport,
} from '../net/http-transport.js';
import {
  RateLimitExceededError,
  RateLimitGuard,
  detectRateLimitAuthSignal,
  type RateLimitTierSummary,
} from '../net/rate-limiter.js';
import type { TradeSearchPayload, TradeSearchStatus } from './query-builder.js';
import type { RawTrade2FetchEntry } from '../stash/trade-item-adapter.js';
import type { StashSearchQuerySpec } from '../stash/stash-groups.js';
import { STASH_PARTITION_CATEGORIES } from '../stash/types.js';

export const DEFAULT_TRADE2_BASE_URL = 'https://www.pathofexile.com';
export const DEFAULT_TRADE_SEARCH_POLICY = 'trade-search-request-limit';
export const DEFAULT_TRADE_FETCH_POLICY = 'trade-fetch-request-limit';

export interface TradeListingPrice {
  type: string;
  amount: number;
  currency: string;
}

export interface TradeListingItemProperty {
  name: string;
  value: string;
  augmented?: boolean;
}

export interface TradeListingExtendedMod {
  name?: string;
  tier?: string;
  level?: number;
  hashes?: string[];
}

export interface TradeListingItemDetails {
  name?: string;
  typeLine: string;
  baseType?: string;
  rarity?: string;
  ilvl?: number;
  quality?: number;
  corrupted: boolean;
  doubleCorrupted?: boolean;
  fractured: boolean;
  desecrated?: boolean;
  mirrored?: boolean;
  sanctified?: boolean;
  unidentified?: boolean;
  runeSockets?: number;
  properties: TradeListingItemProperty[];
  implicitMods: string[];
  enchantMods: string[];
  fracturedMods: string[];
  explicitMods: string[];
  desecratedMods: string[];
  craftedMods: string[];
  runeMods: string[];
  extendedMods?: Record<string, TradeListingExtendedMod[]>;
}

export interface TradeListingItemSummary {
  name?: string;
  typeLine?: string;
  baseType?: string;
  ilvl?: number;
  corrupted?: boolean;
  mirrored?: boolean;
  sanctified?: boolean;
  explicitMods?: string[];
  implicitMods?: string[];
  extended?: Record<string, unknown>;
}

export interface TradeListing {
  id: string;
  indexed: string;
  indexedMs: number;
  price?: TradeListingPrice;
  accountName: string;
  onlineStatus: 'securable' | 'online' | 'afk' | 'offline';
  whisper?: string;
  fee?: number;
  item?: TradeListingItemSummary;
  itemDetails?: TradeListingItemDetails;
}

export interface TradeSearchResponse {
  queryId: string;
  totalHits: number;
  resultIds: string[];
  inexact?: boolean;
}

export interface TradeSearchReadyInfo {
  queryId: string;
  totalHits: number;
  tradeUrl: string;
  resultIds: string[];
  remainingResultIds: string[];
  fromCache: boolean;
}

export type TradeHttpDebugSource =
  | 'pricecheck'
  | 'stash-global'
  | 'stash-group'
  | 'stash-unpriced'
  | 'exchange';

export interface TradeHttpDebugEntry {
  ts: string;
  source: TradeHttpDebugSource;
  endpoint: 'search' | 'fetch';
  mode: 'auth' | 'anon';
  hasAccountFilter: boolean;
  category?: string;
  status: number;
  retryAfter?: string;
  server?: string;
  cfRay?: string;
  xRateLimitPolicy?: string;
  xRateLimitIp?: string;
  xRateLimitIpState?: string;
  xRateLimitAccount?: string;
  xRateLimitAccountState?: string;
  total?: number;
  /** Number of IDs actually returned inside the `result` array of `/search`. */
  idsCount?: number;
  /** Set when TradeClient downgrades an authenticated request to anonymous mode. */
  authDowngradedReason?: string;
  bodyExcerpt?: string;
}

export interface TradeRequestOptions {
  signal?: HttpAbortSignal;
  /** When `true`, disables automatic HTTP 429 retry for background callers (e.g. Stash Scanner). */
  skip429Retry?: boolean;
  /** When `true`, disables immediate anonymous retry after a 401/auth error (stops cleanly instead). */
  disableAnonFallback?: boolean;
  /** Diagnostic origin tag written to `trade-debug.log` (default: `'pricecheck'`). */
  debugSource?: TradeHttpDebugSource;
}

export interface TradeSearchAndFetchOptions {
  signal?: HttpAbortSignal;
  /** Fired immediately after `/api/trade2/search` resolves (before `/api/trade2/fetch`). */
  onSearchReady?: (info: TradeSearchReadyInfo) => void;
  /** Disable automatic HTTP 429 retry for background callers. */
  skip429Retry?: boolean;
  /** Disable automatic anonymous retry after a 401/auth error. */
  disableAnonFallback?: boolean;
  /** Diagnostic origin tag written to `trade-debug.log`. */
  debugSource?: TradeHttpDebugSource;
}

export interface TradeSearchAndFetchResult {
  queryId: string;
  totalHits: number;
  listings: TradeListing[];
  tradeUrl: string;
  /** Remaining result IDs returned by `/search` that were not yet fetched (for on-demand pagination). */
  remainingResultIds?: string[];
  fromCache?: boolean;
}

export interface SearchPublicStashTabOptions {
  league: string;
  accountName: string;
  /** Filter out items that already have a manual buyout price (default: true). */
  onlyUnpriced?: boolean;
  /** Automatically partition by Trade2 category when the global search exceeds 100 hits (default: true). */
  partitionOnTruncate?: boolean;
  /** Skip `/fetch` completely if global search is truncated (`total > 100` or `total > resultIds.length`). */
  skipFetchIfTruncated?: boolean;
  /**
   * Run a 2nd `sort: { indexed: "asc" }` pass when `totalHits <= 100` and GGG capped
   * `result[]` below `totalHits` (GGG Trade2 returns at most 50 IDs per `/search`).
   */
  allowAscPass?: boolean;
  /** Optional override for partition categories. */
  partitionCategories?: readonly string[];
  /** Optional abort signal. */
  signal?: HttpAbortSignal;
  /** Disable automatic HTTP 429 retry inside `RateLimitGuard.wrapTransport` (default: true for stash scans). */
  skip429Retry?: boolean;
  /** Optional callback fired before each fetch batch of 10 (e.g. for rate-limit pause updates). */
  onBatchProgress?: (fetchedCount: number, totalToFetch: number) => void;
  /** Optional hook allowing callers to wait before issuing the next search/fetch request. */
  waitBeforeNextBatch?: (policy: string) => Promise<void>;
}

export interface SearchPublicStashTabResult {
  queryId: string;
  totalHits: number;
  totalReported: number;
  truncated: boolean;
  entries: RawTrade2FetchEntry[];
}

export interface SearchPublicStashCategoriesOptions {
  league: string;
  accountName: string;
  /** Official Trade2 `type_filters.filters.category.option` IDs for this scan group. */
  categories: readonly string[];
  /** Optional generalized query specs (supports `{ rarity: 'unique' }` without a category filter). */
  querySpecs?: readonly StashSearchQuerySpec[];
  /** Filter out items that already have a manual buyout price (default: true). */
  onlyUnpriced?: boolean;
  /** Optional abort signal. */
  signal?: HttpAbortSignal;
  /** Disable automatic HTTP 429 retry inside `RateLimitGuard.wrapTransport` (default: true for stash scans). */
  skip429Retry?: boolean;
  /** Optional callback fired before each category search inside the group. */
  onCategoryProgress?: (index: number, total: number, category: string) => void;
  /** Optional callback fired before each fetch batch of 10. */
  onBatchProgress?: (fetchedCount: number, totalToFetch: number) => void;
  /** Optional hook allowing callers to wait before issuing the next search/fetch request. */
  waitBeforeNextBatch?: (policy: string) => Promise<void>;
}

export interface SearchPublicStashCategoriesResult {
  totalReported: number;
  truncated: boolean;
  entries: RawTrade2FetchEntry[];
}

export type TradeAuthStatus = 'none' | 'configured' | 'connected' | 'expired';

export interface TradeRateLimitStatus {
  searchUtilization: number;
  fetchUtilization: number;
  maxUtilization: number;
  cooldownMs: number;
  tiers: RateLimitTierSummary[];
  authStatus?: TradeAuthStatus;
}

export interface TradeSearchDiagnostic {
  mode: 'auth' | 'anon';
  status: number;
  rateLimitIp: string;
  rateLimitIpState: string;
  rateLimitAccount?: string;
  rateLimitAccountState?: string;
  totalHits?: number;
  waitMs: number;
}

export interface TradeAuthExpiredDiagnostic {
  status: number;
  endpoint: 'search' | 'fetch';
  message: string;
  headersSummary?: string;
  bodyExcerpt?: string;
}

export interface TradeClientOptions {
  transport: HttpTransport;
  rateLimiter?: RateLimitGuard;
  /** Defaults to `https://www.pathofexile.com` */
  baseUrl?: string;
  searchPolicy?: string;
  fetchPolicy?: string;
  /** Optional PoE session cookie (`POESESSID=...` or raw token) enabling authenticated Trade2 features (`weight2`) */
  sessionCookie?: string;
  /** Optional opt-in to fetch a 2nd batch of 10 in non-securable mode (default: false — 1 batch of 10 for all modes) */
  autoFetchSecondBatch?: boolean;
  /** Fetch a 2nd batch of 10 (only when `autoFetchSecondBatch: true`) when totalHits >= this threshold (default: 15) */
  secondBatchMinTotal?: number;
  /** Maximum fetch bucket utilization allowed before skipping the 2nd batch (default: 0.6) */
  secondBatchMaxUtilization?: number;
  /** Maximum Retry-After ms on HTTP 429 eligible for 1 automatic retry (default: 5000) */
  max429RetryWaitMs?: number;
  /** In-memory LRU search cache TTL in ms (default: 300_000 = 5 min; 0 disables cache) */
  searchCacheTtlMs?: number;
  /** In-memory LRU search cache capacity (default: 25) */
  searchCacheMaxEntries?: number;
  /** Clock provider for cache TTL (defaults to Date.now) */
  now?: () => number;
  /** Optional diagnostic callback fired when a sent POESESSID is marked expired. */
  onAuthExpired?: (info: TradeAuthExpiredDiagnostic) => void;
  /** Optional diagnostic callback fired after each `/api/trade2/search` response (never logs cookie). */
  onSearchDiagnostic?: (info: TradeSearchDiagnostic) => void;
  /** Optional structured JSONL debug logger invoked on every `/search` and `/fetch` response (never logs cookie). */
  onHttpDebugLog?: (entry: TradeHttpDebugEntry) => void;
}

const RATE_LIMIT_DIAGNOSTIC_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ['retry-after', 'Retry-After'],
  ['x-rate-limit-policy', 'X-Rate-Limit-Policy'],
  ['x-rate-limit-rules', 'X-Rate-Limit-Rules'],
  ['x-rate-limit-ip', 'X-Rate-Limit-Ip'],
  ['x-rate-limit-ip-state', 'X-Rate-Limit-Ip-State'],
  ['x-rate-limit-account-state', 'X-Rate-Limit-Account-State'],
  ['server', 'server'],
  ['cf-ray', 'cf-ray'],
];

/**
 * Format an allowlisted subset of HTTP rate-limit/proxy headers for diagnostics.
 * Never exposes sensitive headers such as `cookie` or `authorization`.
 */
export function formatRateLimitDiagnosticHeaders(
  headers: Record<string, string>,
): string {
  const normalized = normalizeHeaders(headers);
  const parts: string[] = [];
  for (const [lowerKey, label] of RATE_LIMIT_DIAGNOSTIC_HEADERS) {
    const val = normalized[lowerKey]?.trim();
    if (val) {
      parts.push(`${label}=${val}`);
    }
  }
  return parts.join(', ');
}

export class TradeClientError extends Error {
  readonly status: number | undefined;
  readonly endpoint: 'search' | 'fetch';

  constructor(endpoint: 'search' | 'fetch', message: string, status?: number) {
    super(`TradeClient [${endpoint}]: ${message}`);
    this.name = 'TradeClientError';
    this.endpoint = endpoint;
    this.status = status;
  }
}

interface RawSearchApiResponse {
  id?: unknown;
  total?: unknown;
  result?: unknown;
  inexact?: unknown;
  error?: { message?: unknown };
}

interface RawFetchListing {
  indexed?: unknown;
  whisper?: unknown;
  fee?: unknown;
  price?: {
    type?: unknown;
    amount?: unknown;
    currency?: unknown;
  } | null;
  account?: {
    name?: unknown;
    online?: {
      league?: unknown;
      status?: unknown;
    } | null;
  } | null;
}

interface RawFetchEntry {
  id?: unknown;
  listing?: RawFetchListing | null;
  item?: Record<string, unknown> | null;
}

interface RawFetchApiResponse {
  result?: unknown;
  error?: { message?: unknown };
}

function cleanModMarkup(raw: string): string {
  return raw
    .replace(/\[([^|\]]+)\|([^\]]+)\]/g, '$2')
    .replace(/\[([^\]]+)\]/g, '$1')
    .trim();
}

function extractModString(entry: unknown): string | null {
  if (typeof entry === 'string') {
    const cleaned = cleanModMarkup(entry);
    return cleaned.length > 0 ? cleaned : null;
  }
  if (entry && typeof entry === 'object') {
    const obj = entry as Record<string, unknown>;
    const candidate =
      typeof obj['text'] === 'string'
        ? obj['text']
        : typeof obj['description'] === 'string'
          ? obj['description']
          : typeof obj['line'] === 'string'
            ? obj['line']
            : typeof obj['string'] === 'string'
              ? obj['string']
              : typeof obj['label'] === 'string'
                ? obj['label']
                : undefined;
    if (candidate !== undefined) {
      const cleaned = cleanModMarkup(candidate);
      return cleaned.length > 0 ? cleaned : null;
    }
  }
  return null;
}

function toStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: string[] = [];
  for (const item of raw) {
    const text = extractModString(item);
    if (text !== null) {
      out.push(text);
    }
  }
  return out;
}

function mergeUniqueStrings(...arrays: string[][]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const arr of arrays) {
    for (const val of arr) {
      if (!seen.has(val)) {
        seen.add(val);
        out.push(val);
      }
    }
  }
  return out;
}

function parseExtendedModsMap(
  rawModsObj: unknown,
): {
  byCategory: Record<string, TradeListingExtendedMod[]>;
  fallbackTextByCategory: Record<string, string[]>;
} {
  const byCategory: Record<string, TradeListingExtendedMod[]> = {};
  const fallbackTextByCategory: Record<string, string[]> = {};

  if (!rawModsObj || typeof rawModsObj !== 'object' || Array.isArray(rawModsObj)) {
    return { byCategory, fallbackTextByCategory };
  }

  for (const [cat, rawList] of Object.entries(rawModsObj as Record<string, unknown>)) {
    if (!Array.isArray(rawList)) {
      continue;
    }
    const parsedEntries: TradeListingExtendedMod[] = [];
    const fallbackLines: string[] = [];

    for (const item of rawList) {
      const directText = extractModString(item);
      if (directText !== null) {
        fallbackLines.push(directText);
      }
      if (!item || typeof item !== 'object') {
        continue;
      }
      const obj = item as Record<string, unknown>;
      const entry: TradeListingExtendedMod = {};
      if (typeof obj['name'] === 'string' && obj['name'].trim().length > 0) {
        entry.name = obj['name'].trim();
      }
      if (typeof obj['tier'] === 'string' && obj['tier'].trim().length > 0) {
        entry.tier = obj['tier'].trim();
      }
      if (typeof obj['level'] === 'number' && Number.isFinite(obj['level'])) {
        entry.level = obj['level'];
      }
      const hashes: string[] = [];
      const magSummaries: string[] = [];
      if (Array.isArray(obj['magnitudes'])) {
        for (const mag of obj['magnitudes']) {
          if (!mag || typeof mag !== 'object') continue;
          const m = mag as Record<string, unknown>;
          if (typeof m['hash'] === 'string' && m['hash'].length > 0) {
            hashes.push(m['hash']);
          }
          const minStr =
            typeof m['min'] === 'string' || typeof m['min'] === 'number'
              ? String(m['min'])
              : undefined;
          const maxStr =
            typeof m['max'] === 'string' || typeof m['max'] === 'number'
              ? String(m['max'])
              : undefined;
          if (minStr !== undefined && maxStr !== undefined) {
            magSummaries.push(minStr === maxStr ? minStr : `${minStr}–${maxStr}`);
          } else if (minStr !== undefined) {
            magSummaries.push(minStr);
          }
        }
      }
      if (hashes.length > 0) {
        entry.hashes = hashes;
      }
      if (entry.name || entry.tier || entry.level !== undefined || entry.hashes) {
        parsedEntries.push(entry);
      }

      if (directText === null && (entry.name || entry.tier || magSummaries.length > 0)) {
        const prefix = [entry.tier, entry.name].filter(Boolean).join(' ');
        const vals = magSummaries.length > 0 ? ` (${magSummaries.join(', ')})` : '';
        const line = `${prefix || hashes[0] || cat}${vals}`.trim();
        if (line) {
          fallbackLines.push(line);
        }
      }
    }

    if (parsedEntries.length > 0) {
      byCategory[cat] = parsedEntries;
    }
    if (fallbackLines.length > 0) {
      fallbackTextByCategory[cat] = fallbackLines;
    }
  }

  return { byCategory, fallbackTextByCategory };
}

function cleanPropertyName(raw: string): string {
  return raw
    .replace(/\[([^|\]]+)\|([^\]]+)\]/g, '$2')
    .replace(/\[([^\]]+)\]/g, '$1')
    .replace(/:\s*$/, '')
    .trim();
}

function frameTypeToRarity(frameType: unknown): string | undefined {
  switch (frameType) {
    case 0:
      return 'Normal';
    case 1:
      return 'Magic';
    case 2:
      return 'Rare';
    case 3:
      return 'Unique';
    case 4:
      return 'Gem';
    case 5:
      return 'Currency';
    default:
      return undefined;
  }
}

function extractItemDetails(rawItem: Record<string, unknown>): TradeListingItemDetails {
  const extendedObj =
    rawItem['extended'] && typeof rawItem['extended'] === 'object'
      ? (rawItem['extended'] as Record<string, unknown>)
      : undefined;

  const parsedTopMods = parseExtendedModsMap(rawItem['mods']);
  const parsedExtMods = parseExtendedModsMap(extendedObj?.['mods']);

  let implicitMods = mergeUniqueStrings(
    toStringArray(rawItem['implicitMods']),
    toStringArray(rawItem['implicit']),
    parsedTopMods.fallbackTextByCategory['implicit'] ?? [],
  );
  let enchantMods = mergeUniqueStrings(
    toStringArray(rawItem['enchantMods']),
    toStringArray(rawItem['enchant']),
    parsedTopMods.fallbackTextByCategory['enchant'] ?? [],
  );
  let fracturedMods = mergeUniqueStrings(
    toStringArray(rawItem['fracturedMods']),
    Array.isArray(rawItem['fractured']) ? toStringArray(rawItem['fractured']) : [],
    parsedTopMods.fallbackTextByCategory['fractured'] ?? [],
  );
  let explicitMods = mergeUniqueStrings(
    toStringArray(rawItem['explicitMods']),
    toStringArray(rawItem['explicit']),
    toStringArray(rawItem['utilityMods']),
    toStringArray(rawItem['mutatedMods']),
    parsedTopMods.fallbackTextByCategory['explicit'] ?? [],
  );
  let desecratedMods = mergeUniqueStrings(
    toStringArray(rawItem['desecratedMods']),
    Array.isArray(rawItem['desecrated']) ? toStringArray(rawItem['desecrated']) : [],
    parsedTopMods.fallbackTextByCategory['desecrated'] ?? [],
  );
  let craftedMods = mergeUniqueStrings(
    toStringArray(rawItem['craftedMods']),
    toStringArray(rawItem['crafted']),
    parsedTopMods.fallbackTextByCategory['crafted'] ?? [],
  );
  let runeMods = mergeUniqueStrings(
    toStringArray(rawItem['runeMods']),
    toStringArray(rawItem['augmentMods']),
    toStringArray(rawItem['rune']),
    parsedTopMods.fallbackTextByCategory['rune'] ?? [],
  );

  // Fallback to extended.mods descriptions only when top-level mod arrays are absent for a category
  if (implicitMods.length === 0 && parsedExtMods.fallbackTextByCategory['implicit']) {
    implicitMods = parsedExtMods.fallbackTextByCategory['implicit'];
  }
  if (enchantMods.length === 0 && parsedExtMods.fallbackTextByCategory['enchant']) {
    enchantMods = parsedExtMods.fallbackTextByCategory['enchant'];
  }
  if (fracturedMods.length === 0 && parsedExtMods.fallbackTextByCategory['fractured']) {
    fracturedMods = parsedExtMods.fallbackTextByCategory['fractured'];
  }
  if (explicitMods.length === 0 && parsedExtMods.fallbackTextByCategory['explicit']) {
    explicitMods = parsedExtMods.fallbackTextByCategory['explicit'];
  }
  if (desecratedMods.length === 0 && parsedExtMods.fallbackTextByCategory['desecrated']) {
    desecratedMods = parsedExtMods.fallbackTextByCategory['desecrated'];
  }
  if (craftedMods.length === 0 && parsedExtMods.fallbackTextByCategory['crafted']) {
    craftedMods = parsedExtMods.fallbackTextByCategory['crafted'];
  }
  if (runeMods.length === 0 && parsedExtMods.fallbackTextByCategory['rune']) {
    runeMods = parsedExtMods.fallbackTextByCategory['rune'];
  }

  const properties: TradeListingItemProperty[] = [];
  let quality: number | undefined =
    typeof rawItem['quality'] === 'number' && Number.isFinite(rawItem['quality'])
      ? rawItem['quality']
      : undefined;

  if (Array.isArray(rawItem['properties'])) {
    for (const rawProp of rawItem['properties']) {
      if (!rawProp || typeof rawProp !== 'object') {
        continue;
      }
      const propObj = rawProp as Record<string, unknown>;
      const rawName = typeof propObj['name'] === 'string' ? propObj['name'] : '';
      if (!rawName) {
        continue;
      }
      const rawValues = Array.isArray(propObj['values']) ? propObj['values'] : [];
      const valueParts: string[] = [];
      let augmented = false;

      for (const tuple of rawValues) {
        if (Array.isArray(tuple)) {
          const v0 = tuple[0];
          const strVal =
            typeof v0 === 'string'
              ? v0
              : typeof v0 === 'number' && Number.isFinite(v0)
                ? String(v0)
                : '';
          if (strVal.length > 0) {
            valueParts.push(cleanModMarkup(strVal));
            if (tuple[1] === 1) {
              augmented = true;
            }
          }
        } else if (typeof tuple === 'string' && tuple.length > 0) {
          valueParts.push(cleanModMarkup(tuple));
        }
      }

      const displayMode = propObj['displayMode'];
      let formattedName = cleanPropertyName(rawName);
      let formattedValue = valueParts.join(', ');

      if (valueParts.length === 0) {
        continue;
      }

      if (displayMode === 3 && formattedName.includes('{0}')) {
        let interpolated = formattedName;
        for (let i = 0; i < valueParts.length; i++) {
          interpolated = interpolated.replace(`{${i}}`, valueParts[i]!);
        }
        formattedName = interpolated;
        formattedValue = '';
      }

      if (quality === undefined && /^quality$/i.test(formattedName)) {
        const match = formattedValue.match(/(\d+)/);
        if (match) {
          quality = Number.parseInt(match[1]!, 10);
        }
      }

      const entry: TradeListingItemProperty = {
        name: formattedName,
        value: formattedValue,
      };
      if (augmented) {
        entry.augmented = true;
      }
      properties.push(entry);
    }
  }

  // Enrich with computed extended stats (DPS, pDPS, eDPS, Armour, Evasion, ES, Spirit) if not already listed
  if (extendedObj) {
    const existingNames = new Set(properties.map((p) => p.name.toLowerCase()));
    const maybeAddExtended = (
      key: string,
      label: string,
      skipIfAny: string[],
      decimals = 0,
    ): void => {
      const val = extendedObj[key];
      if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) {
        return;
      }
      if (skipIfAny.some((n) => existingNames.has(n))) {
        return;
      }
      const rounded = decimals > 0 ? val.toFixed(decimals) : String(Math.round(val));
      properties.push({ name: label, value: rounded });
      existingNames.add(label.toLowerCase());
    };

    maybeAddExtended('dps', 'DPS', ['dps'], 1);
    maybeAddExtended('pdps', 'pDPS', ['pdps'], 1);
    maybeAddExtended('edps', 'eDPS', ['edps'], 1);
    maybeAddExtended('ar', 'Armour', ['armour', 'ar']);
    maybeAddExtended('ev', 'Evasion Rating', ['evasion rating', 'evasion', 'ev']);
    maybeAddExtended('es', 'Energy Shield', ['energy shield', 'es']);
    maybeAddExtended('spirit', 'Spirit', ['spirit']);
  }

  const typeLine =
    typeof rawItem['typeLine'] === 'string' && rawItem['typeLine'].length > 0
      ? rawItem['typeLine']
      : typeof rawItem['baseType'] === 'string'
        ? rawItem['baseType']
        : '';

  const details: TradeListingItemDetails = {
    typeLine,
    corrupted: rawItem['corrupted'] === true,
    fractured: rawItem['fractured'] === true || fracturedMods.length > 0,
    properties,
    implicitMods,
    enchantMods,
    fracturedMods,
    explicitMods,
    desecratedMods,
    craftedMods,
    runeMods,
  };

  if (rawItem['desecrated'] === true || desecratedMods.length > 0) {
    details.desecrated = true;
  }

  if (Array.isArray(rawItem['sockets'])) {
    details.runeSockets = rawItem['sockets'].length;
  } else if (runeMods.length > 0) {
    details.runeSockets = runeMods.length;
  }

  if (Object.keys(parsedExtMods.byCategory).length > 0) {
    details.extendedMods = parsedExtMods.byCategory;
  } else if (Object.keys(parsedTopMods.byCategory).length > 0) {
    details.extendedMods = parsedTopMods.byCategory;
  }

  if (typeof rawItem['name'] === 'string' && rawItem['name'].length > 0) {
    details.name = rawItem['name'];
  }
  if (typeof rawItem['baseType'] === 'string' && rawItem['baseType'].length > 0) {
    details.baseType = rawItem['baseType'];
  }
  const rarity =
    typeof rawItem['rarity'] === 'string' && rawItem['rarity'].length > 0
      ? rawItem['rarity']
      : frameTypeToRarity(rawItem['frameType']);
  if (rarity !== undefined) {
    details.rarity = rarity;
  }
  const rawIlvl =
    typeof rawItem['ilvl'] === 'number' && Number.isFinite(rawItem['ilvl'])
      ? rawItem['ilvl']
      : typeof rawItem['itemLevel'] === 'number' && Number.isFinite(rawItem['itemLevel'])
        ? rawItem['itemLevel']
        : undefined;
  if (rawIlvl !== undefined) {
    details.ilvl = rawIlvl;
  }
  if (quality !== undefined) {
    details.quality = quality;
  }
  if (rawItem['twiceCorrupted'] === true || rawItem['doubleCorrupted'] === true) {
    details.doubleCorrupted = true;
  }
  if (rawItem['mirrored'] === true) {
    details.mirrored = true;
  }
  if (rawItem['sanctified'] === true) {
    details.sanctified = true;
  }
  if (rawItem['identified'] === false) {
    details.unidentified = true;
  }

  return details;
}

function normalizeListing(
  entry: RawFetchEntry,
  searchStatus: TradeSearchStatus,
): TradeListing | null {
  if (typeof entry.id !== 'string' || !entry.listing) {
    return null;
  }

  const rawListing = entry.listing;
  const indexed = typeof rawListing.indexed === 'string' ? rawListing.indexed : '';
  const parsedMs = indexed ? Date.parse(indexed) : Number.NaN;
  const indexedMs = Number.isFinite(parsedMs) ? parsedMs : 0;

  const accountName =
    typeof rawListing.account?.name === 'string' ? rawListing.account.name : 'unknown';

  let onlineStatus: TradeListing['onlineStatus'] = 'offline';
  if (rawListing.account?.online && typeof rawListing.account.online === 'object') {
    const rawOnlineStatus = rawListing.account.online.status;
    onlineStatus =
      typeof rawOnlineStatus === 'string' && rawOnlineStatus.toLowerCase() === 'afk'
        ? 'afk'
        : 'online';
  } else if (typeof rawListing.fee === 'number' || searchStatus === 'securable') {
    onlineStatus = 'securable';
  }

  const listing: TradeListing = {
    id: entry.id,
    indexed,
    indexedMs,
    accountName,
    onlineStatus,
  };

  if (typeof rawListing.whisper === 'string' && rawListing.whisper.length > 0) {
    listing.whisper = rawListing.whisper;
  }

  if (typeof rawListing.fee === 'number' && Number.isFinite(rawListing.fee)) {
    listing.fee = rawListing.fee;
  }

  if (
    rawListing.price &&
    typeof rawListing.price.amount === 'number' &&
    Number.isFinite(rawListing.price.amount) &&
    rawListing.price.amount > 0 &&
    typeof rawListing.price.currency === 'string' &&
    rawListing.price.currency.trim().length > 0
  ) {
    listing.price = {
      type: typeof rawListing.price.type === 'string' ? rawListing.price.type : '~b/o',
      amount: rawListing.price.amount,
      currency: rawListing.price.currency.trim(),
    };
  }

  if (entry.item && typeof entry.item === 'object') {
    const rawItem = entry.item;
    const summary: TradeListingItemSummary = {};
    if (typeof rawItem['name'] === 'string' && rawItem['name'].length > 0) {
      summary.name = rawItem['name'];
    }
    if (typeof rawItem['typeLine'] === 'string') {
      summary.typeLine = rawItem['typeLine'];
    }
    if (typeof rawItem['baseType'] === 'string') {
      summary.baseType = rawItem['baseType'];
    }
    if (typeof rawItem['ilvl'] === 'number') {
      summary.ilvl = rawItem['ilvl'];
    }
    if (typeof rawItem['corrupted'] === 'boolean') {
      summary.corrupted = rawItem['corrupted'];
    }
    if (typeof rawItem['mirrored'] === 'boolean') {
      summary.mirrored = rawItem['mirrored'];
    }
    if (typeof rawItem['sanctified'] === 'boolean') {
      summary.sanctified = rawItem['sanctified'];
    }
    if (Array.isArray(rawItem['explicitMods'])) {
      summary.explicitMods = toStringArray(rawItem['explicitMods']);
    }
    if (Array.isArray(rawItem['implicitMods'])) {
      summary.implicitMods = toStringArray(rawItem['implicitMods']);
    }
    if (rawItem['extended'] && typeof rawItem['extended'] === 'object') {
      summary.extended = rawItem['extended'] as Record<string, unknown>;
    }
    listing.item = summary;
    listing.itemDetails = extractItemDetails(rawItem);
  }

  return listing;
}

/**
 * Build the direct Trade2 browser URL for a league and query ID.
 */
export function buildTrade2WebUrl(
  league: string,
  queryId: string,
  baseUrl = DEFAULT_TRADE2_BASE_URL,
): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return `${cleanBase}/trade2/search/poe2/${encodeURIComponent(league)}/${encodeURIComponent(queryId)}`;
}

function stripWrappingQuotes(value: string): string {
  let out = value.trim();
  while (
    out.length >= 2 &&
    ((out.startsWith('"') && out.endsWith('"')) || (out.startsWith("'") && out.endsWith("'")))
  ) {
    out = out.slice(1, -1).trim();
  }
  return out;
}

/**
 * Clean a user-provided `POESESSID` value: trims whitespace and surrounding quotes,
 * strips an optional `Cookie:` prefix and one or more `POESESSID=` prefixes,
 * and cuts at the first `;` to avoid sending malformed `Cookie: POESESSID=POESESSID=...`.
 */
export function sanitizePoeSessId(raw?: string): string | undefined {
  if (!raw) {
    return undefined;
  }
  let cleaned = stripWrappingQuotes(raw);
  if (!cleaned) {
    return undefined;
  }
  if (/^cookie\s*:/i.test(cleaned)) {
    cleaned = cleaned.replace(/^cookie\s*:/i, '').trim();
  }
  const semiIdx = cleaned.indexOf(';');
  if (semiIdx !== -1) {
    cleaned = cleaned.slice(0, semiIdx).trim();
  }
  cleaned = stripWrappingQuotes(cleaned);
  while (/^POESESSID\s*=/i.test(cleaned)) {
    cleaned = cleaned.replace(/^POESESSID\s*=/i, '').trim();
    cleaned = stripWrappingQuotes(cleaned);
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

function normalizeSessionCookie(raw: string | undefined): string | undefined {
  const id = sanitizePoeSessId(raw);
  return id ? `POESESSID=${id}` : undefined;
}

/**
 * Detect HTTP 400 errors returned by GGG Trade2 when a query is too complex for an
 * anonymous/guest session (including silently rejected or expired `POESESSID` cookies).
 */
export function isAuthOrComplexity400Error(
  status: number | undefined,
  message: string,
): boolean {
  return status === 400 && /log\s*in|logged\s*in|complex|too\s+many/i.test(message);
}

/**
 * Build a canonical LRU cache key for a Trade2 search query combining league,
 * status, priceOption, indexed filter, and normalized query JSON.
 */
export function buildSearchCacheKey(league: string, payload: TradeSearchPayload): string {
  const status = payload.query.status.option;
  const priceOption = payload.query.filters.trade_filters?.filters.price?.option ?? 'any';
  const indexed = payload.query.filters.trade_filters?.filters.indexed?.option ?? 'any';
  return `${league}::${status}::${priceOption}::${indexed}::${JSON.stringify(payload)}`;
}

interface SearchCacheEntry {
  cachedAt: number;
  result: TradeSearchAndFetchResult;
}

const DEFAULT_SEARCH_CACHE_TTL_MS = 300_000;
const DEFAULT_SEARCH_CACHE_MAX_ENTRIES = 25;

/**
 * Official PoE2 Trade2 API client wrapping `HttpTransport` with `RateLimitGuard`
 * and an in-memory LRU cache (TTL 300s / 5 min, 25 entries max).
 */
export class TradeClient {
  private readonly rawTransport: HttpTransport;
  private readonly guardedTransport: HttpTransport;
  readonly rateLimiter: RateLimitGuard;
  readonly baseUrl: string;
  private readonly searchPolicy: string;
  private readonly fetchPolicy: string;
  private readonly normalizedSessionCookie: string | undefined;
  private cookieDisabledForSession = false;
  private readonly onAuthExpired:
    | ((info: TradeAuthExpiredDiagnostic) => void)
    | undefined;
  private readonly onSearchDiagnostic:
    | ((info: TradeSearchDiagnostic) => void)
    | undefined;
  private readonly onHttpDebugLog:
    | ((entry: TradeHttpDebugEntry) => void)
    | undefined;
  private readonly autoFetchSecondBatch: boolean;
  private readonly secondBatchMinTotal: number;
  private readonly secondBatchMaxUtilization: number;
  private readonly searchCacheTtlMs: number;
  private readonly searchCacheMaxEntries: number;
  private readonly now: () => number;
  private readonly searchCache = new Map<string, SearchCacheEntry>();
  private lastObservedSearchPolicy: string;
  private lastObservedFetchPolicy: string;
  private authStatus: TradeAuthStatus;

  constructor(options: TradeClientOptions) {
    this.rawTransport = options.transport;
    this.rateLimiter = options.rateLimiter ?? new RateLimitGuard();
    this.baseUrl = (options.baseUrl ?? DEFAULT_TRADE2_BASE_URL).replace(/\/+$/, '');
    this.searchPolicy = options.searchPolicy ?? DEFAULT_TRADE_SEARCH_POLICY;
    this.fetchPolicy = options.fetchPolicy ?? DEFAULT_TRADE_FETCH_POLICY;
    this.normalizedSessionCookie = normalizeSessionCookie(options.sessionCookie);
    this.onAuthExpired = options.onAuthExpired;
    this.onSearchDiagnostic = options.onSearchDiagnostic;
    this.onHttpDebugLog = options.onHttpDebugLog;
    this.authStatus = this.normalizedSessionCookie !== undefined ? 'configured' : 'none';
    this.lastObservedSearchPolicy = this.searchPolicy;
    this.lastObservedFetchPolicy = this.fetchPolicy;
    this.autoFetchSecondBatch = options.autoFetchSecondBatch ?? false;
    this.secondBatchMinTotal = options.secondBatchMinTotal ?? 15;
    this.secondBatchMaxUtilization = options.secondBatchMaxUtilization ?? 0.6;
    this.searchCacheTtlMs = options.searchCacheTtlMs ?? DEFAULT_SEARCH_CACHE_TTL_MS;
    this.searchCacheMaxEntries = options.searchCacheMaxEntries ?? DEFAULT_SEARCH_CACHE_MAX_ENTRIES;
    this.now = options.now ?? (() => Date.now());

    this.guardedTransport = this.rateLimiter.wrapTransport(
      this.rawTransport,
      (req: HttpRequest) =>
        req.url.includes('/api/trade2/fetch/') ? this.fetchPolicy : this.searchPolicy,
      {
        retryOn429: true,
        max429RetryWaitMs: options.max429RetryWaitMs ?? 5000,
      },
    );
  }

  hasSessionCookie(): boolean {
    return this.normalizedSessionCookie !== undefined && !this.cookieDisabledForSession;
  }

  getAuthStatus(): TradeAuthStatus {
    return this.authStatus;
  }

  markAuthExpired(): void {
    if (this.normalizedSessionCookie !== undefined) {
      this.authStatus = 'expired';
      this.cookieDisabledForSession = true;
    }
  }

  private isExplicitAuthError(status: number, errorMessage: string): boolean {
    if (status === 401) {
      return true;
    }
    if (status === 403 || status === 429) {
      return false;
    }
    return (
      status === 400 &&
      /log\s*in|logged\s*in|invalid\s+session|session\s+expired|unauthorized/i.test(errorMessage)
    );
  }

  /**
   * True only when the failed response can be retried verbatim without the expired cookie
   * (`HTTP 401` or explicit invalid-session error without a "too complex / too many filters" query error).
   */
  private shouldRetryVerbatimWithoutCookie(status: number, errorMessage: string): boolean {
    if (status === 401) {
      return true;
    }
    if (status === 403 || status === 429) {
      return false;
    }
    return (
      status === 400 &&
      /invalid\s+session|session\s+expired|unauthorized/i.test(errorMessage) &&
      !/complex|too\s+many/i.test(errorMessage)
    );
  }

  /**
   * Returns `true` when an authenticated request received an explicit auth failure
   * and should be retried once anonymously (without Cookie header).
   * Never marks session expired on Cloudflare 403, rate-limit 429, or anonymous requests.
   */
  private updateAuthStatusFromResponse(
    endpoint: 'search' | 'fetch',
    status: number,
    headers: Record<string, string>,
    errorMessage = '',
    sentCookie = false,
    bodyExcerpt?: string,
  ): { retryAnon: boolean; downgradedReason?: string } {
    if (this.normalizedSessionCookie === undefined) {
      this.authStatus = 'none';
      return { retryAnon: false };
    }
    if (!sentCookie) {
      return { retryAnon: false };
    }
    const signal = detectRateLimitAuthSignal(headers);
    if (signal === 'account') {
      this.authStatus = 'connected';
      return { retryAnon: false };
    }
    if (status === 403 || status === 429) {
      return { retryAnon: false };
    }
    const headersSummary = formatRateLimitDiagnosticHeaders(headers);
    const trimmedExcerpt = bodyExcerpt
      ? bodyExcerpt.replace(/\s+/g, ' ').trim().slice(0, 160)
      : undefined;
    if (status === 200 && signal === 'ip') {
      this.authStatus = 'expired';
      this.cookieDisabledForSession = true;
      const reason = 'missing-account-ratelimit-header';
      this.onAuthExpired?.({
        status,
        endpoint,
        message: 'IP-only rate-limit rule returned for POESESSID (switched to anonymous)',
        ...(headersSummary ? { headersSummary } : {}),
        ...(trimmedExcerpt ? { bodyExcerpt: trimmedExcerpt } : {}),
      });
      return { retryAnon: false, downgradedReason: reason };
    }
    if (this.isExplicitAuthError(status, errorMessage)) {
      this.authStatus = 'expired';
      this.cookieDisabledForSession = true;
      const reason = status === 401 ? 'http-401' : 'invalid-session-error';
      this.onAuthExpired?.({
        status,
        endpoint,
        message: errorMessage || `HTTP ${status}`,
        ...(headersSummary ? { headersSummary } : {}),
        ...(trimmedExcerpt ? { bodyExcerpt: trimmedExcerpt } : {}),
      });
      return { retryAnon: true, downgradedReason: reason };
    }
    return { retryAnon: false };
  }

  private emitDebugLog(params: {
    source: TradeHttpDebugSource;
    endpoint: 'search' | 'fetch';
    sentCookie: boolean;
    hasAccountFilter: boolean;
    category?: string;
    status: number;
    headers: Record<string, string>;
    body: string;
    total?: number;
    idsCount?: number;
    authDowngradedReason?: string;
  }): void {
    if (!this.onHttpDebugLog) {
      return;
    }
    const h = params.headers;
    const entry: TradeHttpDebugEntry = {
      ts: new Date(this.now()).toISOString(),
      source: params.source,
      endpoint: params.endpoint,
      mode: params.sentCookie ? 'auth' : 'anon',
      hasAccountFilter: params.hasAccountFilter,
      status: params.status,
    };
    if (params.category) entry.category = params.category;
    if (h['retry-after']) entry.retryAfter = h['retry-after'];
    if (h['server']) entry.server = h['server'];
    if (h['cf-ray']) entry.cfRay = h['cf-ray'];
    if (h['x-rate-limit-policy']) entry.xRateLimitPolicy = h['x-rate-limit-policy'];
    if (h['x-rate-limit-ip']) entry.xRateLimitIp = h['x-rate-limit-ip'];
    if (h['x-rate-limit-ip-state']) entry.xRateLimitIpState = h['x-rate-limit-ip-state'];
    if (h['x-rate-limit-account']) entry.xRateLimitAccount = h['x-rate-limit-account'];
    if (h['x-rate-limit-account-state']) entry.xRateLimitAccountState = h['x-rate-limit-account-state'];
    if (params.total !== undefined) entry.total = params.total;
    if (params.idsCount !== undefined) entry.idsCount = params.idsCount;
    if (params.authDowngradedReason) entry.authDowngradedReason = params.authDowngradedReason;
    if (params.status >= 400 && params.body) {
      entry.bodyExcerpt = params.body.replace(/\s+/g, ' ').trim().slice(0, 200);
    }
    this.onHttpDebugLog(entry);
  }

  private async requestWithAnonFallback(
    endpoint: 'search' | 'fetch',
    buildReq: (includeCookie: boolean) => HttpRequest,
    disableAnonFallback = false,
  ): Promise<{ response: HttpResponse; sentCookie: boolean }> {
    const initialSendCookie = this.hasSessionCookie();
    const firstResp = await this.guardedTransport.request(buildReq(initialSendCookie));
    if (!initialSendCookie) {
      return { response: firstResp, sentCookie: false };
    }

    if (disableAnonFallback) {
      return { response: firstResp, sentCookie: true };
    }

    let apiMsg = '';
    if (firstResp.status === 401 || firstResp.status === 400) {
      try {
        const parsed = JSON.parse(firstResp.body) as { error?: { message?: unknown } };
        if (typeof parsed?.error?.message === 'string') {
          apiMsg = `: ${parsed.error.message}`;
        }
      } catch {
        // ignore JSON error here
      }
    }

    if (this.shouldRetryVerbatimWithoutCookie(firstResp.status, apiMsg)) {
      this.updateAuthStatusFromResponse(
        endpoint,
        firstResp.status,
        normalizeHeaders(firstResp.headers),
        apiMsg,
        true,
        firstResp.body,
      );
      const retryResp = await this.guardedTransport.request(buildReq(false));
      return { response: retryResp, sentCookie: false };
    }

    return { response: firstResp, sentCookie: true };
  }

  getSearchBucketUtilization(): number {
    return this.rateLimiter.getAggregateStatus([
      this.searchPolicy,
      this.lastObservedSearchPolicy,
    ]).maxUtilization;
  }

  getFetchBucketUtilization(): number {
    return this.rateLimiter.getAggregateStatus([
      this.fetchPolicy,
      this.lastObservedFetchPolicy,
    ]).maxUtilization;
  }

  getRateLimitStatus(): TradeRateLimitStatus {
    const searchStatus = this.rateLimiter.getAggregateStatus([
      this.searchPolicy,
      this.lastObservedSearchPolicy,
    ]);
    const fetchStatus = this.rateLimiter.getAggregateStatus([
      this.fetchPolicy,
      this.lastObservedFetchPolicy,
    ]);
    const globalStatus = this.rateLimiter.getAggregateStatus();
    const maxUtilization = Math.max(
      searchStatus.maxUtilization,
      fetchStatus.maxUtilization,
      globalStatus.maxUtilization,
    );
    const cooldownMs = Math.max(
      searchStatus.cooldownMs,
      fetchStatus.cooldownMs,
      globalStatus.cooldownMs,
    );
    return {
      searchUtilization: searchStatus.maxUtilization,
      fetchUtilization: fetchStatus.maxUtilization,
      maxUtilization,
      cooldownMs,
      tiers: globalStatus.tiers,
      authStatus: this.authStatus,
    };
  }

  clearSearchCache(): void {
    this.searchCache.clear();
  }

  private buildHeaders(
    extra: Record<string, string>,
    includeCookie = true,
  ): Record<string, string> {
    const headers: Record<string, string> = { ...extra };
    if (includeCookie && this.normalizedSessionCookie && !this.cookieDisabledForSession) {
      headers['cookie'] = this.normalizedSessionCookie;
    }
    return headers;
  }

  private format429Message(
    url: string,
    policy: string,
    apiMsg: string,
    headers: Record<string, string>,
  ): string {
    const waitMs = this.rateLimiter.getRequiredWaitMs(policy);
    const diag = formatRateLimitDiagnosticHeaders(headers);
    const waitPart =
      waitMs > 0 ? ` — retry after ${(waitMs / 1000).toFixed(1)}s (${Math.ceil(waitMs)}ms)` : '';
    const diagPart = diag ? ` [${diag}]` : '';
    return `HTTP 429 from ${url}${apiMsg}${waitPart}${diagPart}`;
  }

  async search(
    league: string,
    payload: TradeSearchPayload,
    options: TradeRequestOptions = {},
  ): Promise<TradeSearchResponse> {
    throwIfAborted(options.signal);
    const url = `${this.baseUrl}/api/trade2/search/${encodeURIComponent(league)}`;
    const body = JSON.stringify(payload);
    const { response, sentCookie } = await this.requestWithAnonFallback('search', (includeCookie) => {
      const req: HttpRequest = {
        method: 'POST',
        url,
        headers: this.buildHeaders(
          {
            'content-type': 'application/json',
            accept: 'application/json',
          },
          includeCookie,
        ),
        body,
      };
      if (options.signal) {
        req.signal = options.signal;
      }
      if (options.skip429Retry) {
        req.skip429Retry = true;
      }
      return req;
    }, Boolean(options.disableAnonFallback));

    const headers = normalizeHeaders(response.headers);
    const headerPolicy = headers['x-rate-limit-policy']?.trim();
    if (headerPolicy) {
      this.lastObservedSearchPolicy = headerPolicy;
    }

    const debugSource: TradeHttpDebugSource = options.debugSource ?? 'pricecheck';
    const hasAccountFilter = Boolean(
      payload.query?.filters?.trade_filters?.filters?.account?.input?.trim(),
    );
    const reqCategory = payload.query?.filters?.type_filters?.filters?.category?.option;

    let parsed: RawSearchApiResponse;
    try {
      parsed = JSON.parse(response.body) as RawSearchApiResponse;
    } catch {
      this.emitDebugLog({
        source: debugSource,
        endpoint: 'search',
        sentCookie,
        hasAccountFilter,
        ...(reqCategory ? { category: reqCategory } : {}),
        status: response.status,
        headers,
        body: response.body,
      });
      if (response.status === 429) {
        throw new TradeClientError(
          'search',
          this.format429Message(url, this.lastObservedSearchPolicy, '', headers),
          429,
        );
      }
      throw new TradeClientError(
        'search',
        `Invalid JSON from ${url} (HTTP ${response.status})`,
        response.status,
      );
    }

    if (response.status < 200 || response.status >= 300) {
      const apiMsg =
        typeof parsed?.error?.message === 'string' ? `: ${parsed.error.message}` : '';
      const authRes = this.updateAuthStatusFromResponse('search', response.status, headers, apiMsg, sentCookie, response.body);
      this.emitDebugLog({
        source: debugSource,
        endpoint: 'search',
        sentCookie,
        hasAccountFilter,
        ...(reqCategory ? { category: reqCategory } : {}),
        status: response.status,
        headers,
        body: response.body,
        ...(authRes.downgradedReason ? { authDowngradedReason: authRes.downgradedReason } : {}),
      });
      this.onSearchDiagnostic?.({
        mode: sentCookie ? 'auth' : 'anon',
        status: response.status,
        rateLimitIp: headers['x-rate-limit-ip'] ?? '-',
        rateLimitIpState: headers['x-rate-limit-ip-state'] ?? '-',
        ...(headers['x-rate-limit-account'] ? { rateLimitAccount: headers['x-rate-limit-account'] } : {}),
        ...(headers['x-rate-limit-account-state']
          ? { rateLimitAccountState: headers['x-rate-limit-account-state'] }
          : {}),
        waitMs: this.rateLimiter.getRequiredWaitMs(this.lastObservedSearchPolicy),
      });
      if (response.status === 429) {
        throw new TradeClientError(
          'search',
          this.format429Message(url, this.lastObservedSearchPolicy, apiMsg, headers),
          429,
        );
      }
      throw new TradeClientError(
        'search',
        `HTTP ${response.status} from ${url}${apiMsg}`,
        response.status,
      );
    }

    const authOkRes = this.updateAuthStatusFromResponse('search', response.status, headers, '', sentCookie, response.body);
    const idsCount = Array.isArray(parsed?.result) ? parsed.result.length : undefined;
    this.emitDebugLog({
      source: debugSource,
      endpoint: 'search',
      sentCookie,
      hasAccountFilter,
      ...(reqCategory ? { category: reqCategory } : {}),
      status: response.status,
      headers,
      body: response.body,
      ...(typeof parsed?.total === 'number' ? { total: parsed.total } : {}),
      ...(idsCount !== undefined ? { idsCount } : {}),
      ...(authOkRes.downgradedReason ? { authDowngradedReason: authOkRes.downgradedReason } : {}),
    });

    if (
      typeof parsed?.id !== 'string' ||
      typeof parsed.total !== 'number' ||
      !Array.isArray(parsed.result)
    ) {
      throw new TradeClientError(
        'search',
        `Unexpected search response schema from ${url}`,
        response.status,
      );
    }

    const resultIds = parsed.result.filter((id): id is string => typeof id === 'string');
    const searchRes: TradeSearchResponse = {
      queryId: parsed.id,
      totalHits: parsed.total,
      resultIds,
    };
    this.onSearchDiagnostic?.({
      mode: sentCookie ? 'auth' : 'anon',
      status: response.status,
      rateLimitIp: headers['x-rate-limit-ip'] ?? '-',
      rateLimitIpState: headers['x-rate-limit-ip-state'] ?? '-',
      ...(headers['x-rate-limit-account'] ? { rateLimitAccount: headers['x-rate-limit-account'] } : {}),
      ...(headers['x-rate-limit-account-state']
        ? { rateLimitAccountState: headers['x-rate-limit-account-state'] }
        : {}),
      totalHits: parsed.total,
      waitMs: this.rateLimiter.getRequiredWaitMs(this.lastObservedSearchPolicy),
    });
    if (typeof parsed.inexact === 'boolean') {
      searchRes.inexact = parsed.inexact;
    }
    return searchRes;
  }

  async fetchBatch(
    queryId: string,
    itemIds: string[],
    searchStatus: TradeSearchStatus = 'securable',
    options: TradeRequestOptions = {},
  ): Promise<TradeListing[]> {
    if (itemIds.length === 0) {
      return [];
    }
    throwIfAborted(options.signal);

    const idsSlice = itemIds.slice(0, 10);
    const url = `${this.baseUrl}/api/trade2/fetch/${idsSlice.join(',')}?query=${encodeURIComponent(queryId)}&realm=poe2`;
    const { response, sentCookie } = await this.requestWithAnonFallback('fetch', (includeCookie) => {
      const req: HttpRequest = {
        method: 'GET',
        url,
        headers: this.buildHeaders(
          {
            accept: 'application/json',
          },
          includeCookie,
        ),
      };
      if (options.signal) {
        req.signal = options.signal;
      }
      if (options.skip429Retry) {
        req.skip429Retry = true;
      }
      return req;
    }, Boolean(options.disableAnonFallback));

    const headers = normalizeHeaders(response.headers);
    const headerPolicy = headers['x-rate-limit-policy']?.trim();
    if (headerPolicy) {
      this.lastObservedFetchPolicy = headerPolicy;
    }

    const debugSource: TradeHttpDebugSource = options.debugSource ?? 'pricecheck';

    let parsed: RawFetchApiResponse;
    try {
      parsed = JSON.parse(response.body) as RawFetchApiResponse;
    } catch {
      this.emitDebugLog({
        source: debugSource,
        endpoint: 'fetch',
        sentCookie,
        hasAccountFilter: false,
        status: response.status,
        headers,
        body: response.body,
      });
      if (response.status === 429) {
        throw new TradeClientError(
          'fetch',
          this.format429Message(url, this.lastObservedFetchPolicy, '', headers),
          429,
        );
      }
      throw new TradeClientError(
        'fetch',
        `Invalid JSON from ${url} (HTTP ${response.status})`,
        response.status,
      );
    }

    if (response.status < 200 || response.status >= 300) {
      const apiMsg =
        typeof parsed?.error?.message === 'string' ? `: ${parsed.error.message}` : '';
      this.updateAuthStatusFromResponse('fetch', response.status, headers, apiMsg, sentCookie, response.body);
      this.emitDebugLog({
        source: debugSource,
        endpoint: 'fetch',
        sentCookie,
        hasAccountFilter: false,
        status: response.status,
        headers,
        body: response.body,
      });
      if (response.status === 429) {
        throw new TradeClientError(
          'fetch',
          this.format429Message(url, this.lastObservedFetchPolicy, apiMsg, headers),
          429,
        );
      }
      throw new TradeClientError(
        'fetch',
        `HTTP ${response.status} from ${url}${apiMsg}`,
        response.status,
      );
    }

    this.updateAuthStatusFromResponse('fetch', response.status, headers, '', sentCookie, response.body);
    this.emitDebugLog({
      source: debugSource,
      endpoint: 'fetch',
      sentCookie,
      hasAccountFilter: false,
      status: response.status,
      headers,
      body: response.body,
    });

    if (!Array.isArray(parsed?.result)) {
      throw new TradeClientError(
        'fetch',
        `Unexpected fetch response schema from ${url}`,
        response.status,
      );
    }

    const listings: TradeListing[] = [];
    for (const raw of parsed.result) {
      if (raw && typeof raw === 'object') {
        const normalized = normalizeListing(raw as RawFetchEntry, searchStatus);
        if (normalized) {
          listings.push(normalized);
        }
      }
    }
    return listings;
  }

  /**
   * Fetch raw `/api/trade2/fetch` result entries (`{ id, listing, item }`) preserving
   * `listing.stash`, `item.id`, `item.w`, `item.h`, `item.icon`, `item.stackSize`,
   * `extended.hashes`, and `extended.mods`. Uses the exact same guarded transport,
   * rate limiter, auth tracking, and retry logic as `fetchBatch`.
   */
  async fetchRawBatch(
    queryId: string,
    itemIds: string[],
    options: TradeRequestOptions = {},
  ): Promise<RawTrade2FetchEntry[]> {
    if (itemIds.length === 0) {
      return [];
    }
    throwIfAborted(options.signal);

    const idsSlice = itemIds.slice(0, 10);
    const url = `${this.baseUrl}/api/trade2/fetch/${idsSlice.join(',')}?query=${encodeURIComponent(queryId)}&realm=poe2`;
    const { response, sentCookie } = await this.requestWithAnonFallback('fetch', (includeCookie) => {
      const req: HttpRequest = {
        method: 'GET',
        url,
        headers: this.buildHeaders(
          {
            accept: 'application/json',
          },
          includeCookie,
        ),
      };
      if (options.signal) {
        req.signal = options.signal;
      }
      if (options.skip429Retry) {
        req.skip429Retry = true;
      }
      return req;
    }, Boolean(options.disableAnonFallback));

    const headers = normalizeHeaders(response.headers);
    const headerPolicy = headers['x-rate-limit-policy']?.trim();
    if (headerPolicy) {
      this.lastObservedFetchPolicy = headerPolicy;
    }

    const debugSource: TradeHttpDebugSource = options.debugSource ?? 'pricecheck';

    let parsed: RawFetchApiResponse;
    try {
      parsed = JSON.parse(response.body) as RawFetchApiResponse;
    } catch {
      this.emitDebugLog({
        source: debugSource,
        endpoint: 'fetch',
        sentCookie,
        hasAccountFilter: false,
        status: response.status,
        headers,
        body: response.body,
      });
      if (response.status === 429) {
        throw new TradeClientError(
          'fetch',
          this.format429Message(url, this.lastObservedFetchPolicy, '', headers),
          429,
        );
      }
      throw new TradeClientError(
        'fetch',
        `Invalid JSON from ${url} (HTTP ${response.status})`,
        response.status,
      );
    }

    if (response.status < 200 || response.status >= 300) {
      const apiMsg =
        typeof parsed?.error?.message === 'string' ? `: ${parsed.error.message}` : '';
      this.updateAuthStatusFromResponse('fetch', response.status, headers, apiMsg, sentCookie, response.body);
      this.emitDebugLog({
        source: debugSource,
        endpoint: 'fetch',
        sentCookie,
        hasAccountFilter: false,
        status: response.status,
        headers,
        body: response.body,
      });
      if (response.status === 429) {
        throw new TradeClientError(
          'fetch',
          this.format429Message(url, this.lastObservedFetchPolicy, apiMsg, headers),
          429,
        );
      }
      throw new TradeClientError(
        'fetch',
        `HTTP ${response.status} from ${url}${apiMsg}`,
        response.status,
      );
    }

    this.updateAuthStatusFromResponse('fetch', response.status, headers, '', sentCookie, response.body);
    this.emitDebugLog({
      source: debugSource,
      endpoint: 'fetch',
      sentCookie,
      hasAccountFilter: false,
      status: response.status,
      headers,
      body: response.body,
    });

    if (!Array.isArray(parsed?.result)) {
      throw new TradeClientError(
        'fetch',
        `Unexpected fetch response schema from ${url}`,
        response.status,
      );
    }

    const entries: RawTrade2FetchEntry[] = [];
    for (const raw of parsed.result) {
      if (raw && typeof raw === 'object') {
        entries.push(raw as RawTrade2FetchEntry);
      }
    }
    return entries;
  }

  /**
   * Search all public stash listings for an account via Trade2 (`status: "any"`,
   * `sort: { indexed: "desc" }`, optional `sale_type: "unpriced"`).
   * When the global search is truncated (> 100 hits), automatically runs partitioned
   * category sub-queries (`currency`, `map`, `jewel`, `weapon`, `armour`, `accessory`,
   * `flask`), deduplicates by `item.id`, and sets `truncated: true` if any bucket
   * still exceeds Trade2's 100-result cap.
   */
  async searchPublicStashTab(
    options: SearchPublicStashTabOptions,
  ): Promise<SearchPublicStashTabResult> {
    const accountName = options.accountName.trim();
    if (!accountName) {
      throw new TradeClientError('search', 'Account name is required for stash scan');
    }
    const onlyUnpriced = options.onlyUnpriced ?? true;
    const partitionOnTruncate = options.partitionOnTruncate ?? true;
    const partitionCategories = options.partitionCategories ?? STASH_PARTITION_CATEGORIES;

    const buildPayload = (category?: string, indexedOrder: 'desc' | 'asc' = 'desc'): TradeSearchPayload => {
      const tradeFilters: NonNullable<
        TradeSearchPayload['query']['filters']['trade_filters']
      >['filters'] = {
        account: { input: accountName },
      };
      if (onlyUnpriced) {
        tradeFilters.sale_type = { option: 'unpriced' };
      }

      const filters: TradeSearchPayload['query']['filters'] = {
        trade_filters: {
          filters: tradeFilters,
        },
      };
      if (category) {
        filters.type_filters = {
          filters: {
            category: { option: category },
          },
        };
      }

      return {
        query: {
          status: { option: 'any' },
          filters,
        },
        sort: { indexed: indexedOrder },
      };
    };

    const reqOpts: TradeRequestOptions = {
      skip429Retry: options.skip429Retry ?? true,
      disableAnonFallback: true,
      debugSource: 'stash-global',
    };
    if (options.signal) {
      reqOpts.signal = options.signal;
    }

    const extractEntryDedupKey = (entry: RawTrade2FetchEntry): string | null => {
      const rawItem = entry.item;
      if (rawItem && typeof rawItem['id'] === 'string' && rawItem['id'].trim().length > 0) {
        return rawItem['id'].trim();
      }
      if (typeof entry.id === 'string' && entry.id.trim().length > 0) {
        return entry.id.trim();
      }
      return null;
    };

    const seenResultIds = new Set<string>();
    const dedupedEntries = new Map<string, RawTrade2FetchEntry>();
    let totalEstimatedIds = 0;

    const fetchIdsForQuery = async (queryId: string, rawIds: string[]): Promise<void> => {
      const idsToFetch: string[] = [];
      for (const id of rawIds.slice(0, 100)) {
        if (!seenResultIds.has(id)) {
          seenResultIds.add(id);
          idsToFetch.push(id);
        }
      }
      totalEstimatedIds += idsToFetch.length;

      for (let i = 0; i < idsToFetch.length; i += 10) {
        throwIfAborted(options.signal);
        if (options.waitBeforeNextBatch && (i > 0 || dedupedEntries.size > 0)) {
          await options.waitBeforeNextBatch(this.lastObservedFetchPolicy);
          throwIfAborted(options.signal);
        }
        const batchIds = idsToFetch.slice(i, i + 10);
        const batch = await this.fetchRawBatch(queryId, batchIds, reqOpts);
        for (const entry of batch) {
          const key = extractEntryDedupKey(entry);
          if (key) {
            if (!dedupedEntries.has(key)) {
              dedupedEntries.set(key, entry);
            }
          } else {
            dedupedEntries.set(`__anon_${dedupedEntries.size}`, entry);
          }
        }
        options.onBatchProgress?.(dedupedEntries.size, totalEstimatedIds);
      }
    };

    const globalSearch = await this.search(options.league, buildPayload(), reqOpts);
    throwIfAborted(options.signal);

    const totalReported = globalSearch.totalHits;
    let truncated =
      globalSearch.totalHits > 100 || globalSearch.totalHits > globalSearch.resultIds.length;
    let ascSearch: TradeSearchResponse | null = null;

    // GGG Trade2 caps `result[]` at 50 IDs per search response: if `totalHits <= 100`
    // (e.g. 68 or 92 items), a single `indexed: "asc"` pass covers the entire stash in
    // 2 `/search` calls instead of falling back to 4+ separate group searches.
    if (
      options.allowAscPass &&
      globalSearch.totalHits <= 100 &&
      globalSearch.totalHits > globalSearch.resultIds.length &&
      globalSearch.resultIds.length > 0
    ) {
      if (options.waitBeforeNextBatch) {
        await options.waitBeforeNextBatch(this.lastObservedSearchPolicy);
        throwIfAborted(options.signal);
      }
      ascSearch = await this.search(options.league, buildPayload(undefined, 'asc'), reqOpts);
      throwIfAborted(options.signal);
      const unionIds = new Set<string>([...globalSearch.resultIds, ...ascSearch.resultIds]);
      truncated = globalSearch.totalHits > unionIds.size;
    }

    if (truncated && options.skipFetchIfTruncated) {
      return {
        queryId: globalSearch.queryId,
        totalHits: globalSearch.totalHits,
        totalReported,
        truncated: true,
        entries: [],
      };
    }

    if (ascSearch) {
      const unionIds = new Set<string>([...globalSearch.resultIds, ...ascSearch.resultIds]);
      totalEstimatedIds = unionIds.size;
    }
    const fetchWithAccurateTotal = async (queryId: string, rawIds: string[]): Promise<void> => {
      const idsToFetch: string[] = [];
      for (const id of rawIds.slice(0, 100)) {
        if (!seenResultIds.has(id)) {
          seenResultIds.add(id);
          idsToFetch.push(id);
        }
      }
      if (!ascSearch) {
        totalEstimatedIds += idsToFetch.length;
      }
      for (let i = 0; i < idsToFetch.length; i += 10) {
        throwIfAborted(options.signal);
        if (options.waitBeforeNextBatch && (i > 0 || dedupedEntries.size > 0)) {
          await options.waitBeforeNextBatch(this.lastObservedFetchPolicy);
          throwIfAborted(options.signal);
        }
        const batchIds = idsToFetch.slice(i, i + 10);
        const batch = await this.fetchRawBatch(queryId, batchIds, reqOpts);
        for (const entry of batch) {
          const key = extractEntryDedupKey(entry);
          if (key) {
            if (!dedupedEntries.has(key)) {
              dedupedEntries.set(key, entry);
            }
          } else {
            dedupedEntries.set(`__anon_${dedupedEntries.size}`, entry);
          }
        }
        options.onBatchProgress?.(dedupedEntries.size, totalEstimatedIds);
      }
    };

    await fetchWithAccurateTotal(globalSearch.queryId, globalSearch.resultIds);
    if (ascSearch && ascSearch.resultIds.length > 0) {
      await fetchWithAccurateTotal(ascSearch.queryId, ascSearch.resultIds);
    }

    if (truncated && partitionOnTruncate && partitionCategories.length > 0) {
      let anyBucketTruncated = false;
      for (const category of partitionCategories) {
        throwIfAborted(options.signal);
        if (options.waitBeforeNextBatch) {
          await options.waitBeforeNextBatch(this.lastObservedSearchPolicy);
          throwIfAborted(options.signal);
        }
        const partSearch = await this.search(options.league, buildPayload(category), reqOpts);
        throwIfAborted(options.signal);
        if (partSearch.totalHits > partSearch.resultIds.length) {
          anyBucketTruncated = true;
        }
        if (partSearch.resultIds.length > 0) {
          await fetchIdsForQuery(partSearch.queryId, partSearch.resultIds);
        }
      }
      truncated = anyBucketTruncated;
    }

    return {
      queryId: globalSearch.queryId,
      totalHits: globalSearch.totalHits,
      totalReported,
      truncated,
      entries: [...dedupedEntries.values()],
    };
  }

  /**
   * Scan a single logical stash group consisting of official Trade2 `category.option` IDs.
   * For any category returning `total > result.length` (> 100 hits), automatically runs
   * a second pass with `sort: { indexed: "asc" }` (in addition to `"desc"`), deduplicates
   * by `item.id` (up to 200 items per category), and flags `truncated: true` only when
   * `total > mergedUniqueCount`.
   */
  async searchPublicStashCategories(
    options: SearchPublicStashCategoriesOptions,
  ): Promise<SearchPublicStashCategoriesResult> {
    const accountName = options.accountName.trim();
    if (!accountName) {
      throw new TradeClientError('search', 'Account name is required for stash scan');
    }
    const onlyUnpriced = options.onlyUnpriced ?? true;
    const reqOpts: TradeRequestOptions = {
      skip429Retry: options.skip429Retry ?? true,
      disableAnonFallback: true,
      debugSource: 'stash-group',
    };
    if (options.signal) {
      reqOpts.signal = options.signal;
    }

    const buildPayload = (
      spec: StashSearchQuerySpec,
      indexedOrder: 'desc' | 'asc',
    ): TradeSearchPayload => {
      const tradeFilters: NonNullable<
        TradeSearchPayload['query']['filters']['trade_filters']
      >['filters'] = {
        account: { input: accountName },
      };
      if (onlyUnpriced) {
        tradeFilters.sale_type = { option: 'unpriced' };
      }
      const typeFilters: NonNullable<
        TradeSearchPayload['query']['filters']['type_filters']
      >['filters'] = {};
      if (spec.category) {
        typeFilters.category = { option: spec.category };
      }
      if (spec.rarity) {
        typeFilters.rarity = { option: spec.rarity };
      }
      const filters: TradeSearchPayload['query']['filters'] = {
        trade_filters: {
          filters: tradeFilters,
        },
      };
      if (Object.keys(typeFilters).length > 0) {
        filters.type_filters = { filters: typeFilters };
      }
      return {
        query: {
          status: { option: 'any' },
          filters,
        },
        sort: { indexed: indexedOrder },
      };
    };

    const extractEntryDedupKey = (entry: RawTrade2FetchEntry): string | null => {
      const rawItem = entry.item;
      if (rawItem && typeof rawItem['id'] === 'string' && rawItem['id'].trim().length > 0) {
        return rawItem['id'].trim();
      }
      if (typeof entry.id === 'string' && entry.id.trim().length > 0) {
        return entry.id.trim();
      }
      return null;
    };

    const seenResultIds = new Set<string>();
    const dedupedEntries = new Map<string, RawTrade2FetchEntry>();
    let totalReported = 0;
    let truncated = false;
    let totalEstimatedIds = 0;

    const fetchIdsForQuery = async (queryId: string, rawIds: string[]): Promise<number> => {
      const idsToFetch: string[] = [];
      for (const id of rawIds.slice(0, 100)) {
        if (!seenResultIds.has(id)) {
          seenResultIds.add(id);
          idsToFetch.push(id);
        }
      }
      totalEstimatedIds += idsToFetch.length;

      let fetchedInCall = 0;
      for (let i = 0; i < idsToFetch.length; i += 10) {
        throwIfAborted(options.signal);
        if (options.waitBeforeNextBatch && (i > 0 || dedupedEntries.size > 0)) {
          await options.waitBeforeNextBatch(this.lastObservedFetchPolicy);
          throwIfAborted(options.signal);
        }
        const batchIds = idsToFetch.slice(i, i + 10);
        const batch = await this.fetchRawBatch(queryId, batchIds, reqOpts);
        fetchedInCall += batch.length;
        for (const entry of batch) {
          const key = extractEntryDedupKey(entry);
          if (key) {
            if (!dedupedEntries.has(key)) {
              dedupedEntries.set(key, entry);
            }
          } else {
            dedupedEntries.set(`__anon_${dedupedEntries.size}`, entry);
          }
        }
        options.onBatchProgress?.(dedupedEntries.size, totalEstimatedIds);
      }
      return fetchedInCall;
    };

    const rawSpecs: StashSearchQuerySpec[] =
      options.querySpecs && options.querySpecs.length > 0
        ? [...options.querySpecs]
        : options.categories.map((cat) => ({ category: cat, label: cat }));
    // Strictly deduplicate (category, rarity) pairs so no query is ever sent twice in the same scan
    const specs: StashSearchQuerySpec[] = [];
    const seenSpecKeys = new Set<string>();
    for (const s of rawSpecs) {
      const key = `${s.category ?? '*'}|${s.rarity ?? '*'}`;
      if (seenSpecKeys.has(key)) continue;
      seenSpecKeys.add(key);
      specs.push(s);
    }

    for (let c = 0; c < specs.length; c++) {
      const spec = specs[c]!;
      throwIfAborted(options.signal);
      options.onCategoryProgress?.(c + 1, specs.length, spec.label);
      if (c > 0 && options.waitBeforeNextBatch) {
        await options.waitBeforeNextBatch(this.lastObservedSearchPolicy);
        throwIfAborted(options.signal);
      }

      const categoryIds = new Set<string>();
      const descSearch = await this.search(
        options.league,
        buildPayload(spec, 'desc'),
        reqOpts,
      );
      throwIfAborted(options.signal);
      totalReported += descSearch.totalHits;

      for (const id of descSearch.resultIds) {
        categoryIds.add(id);
      }
      if (descSearch.resultIds.length > 0) {
        await fetchIdsForQuery(descSearch.queryId, descSearch.resultIds);
      }

      // Run a 2nd `asc` pass whenever GGG Trade2 capped `result[]` below `totalHits`
      // (Trade2 returns at most 50 IDs per `/search`, so even `total=68` omits 18 items without `asc`).
      if (
        descSearch.totalHits > descSearch.resultIds.length &&
        descSearch.resultIds.length > 0 &&
        (descSearch.resultIds.length >= 50 || descSearch.totalHits > 100)
      ) {
        throwIfAborted(options.signal);
        if (options.waitBeforeNextBatch) {
          await options.waitBeforeNextBatch(this.lastObservedSearchPolicy);
          throwIfAborted(options.signal);
        }
        const ascSearch = await this.search(
          options.league,
          buildPayload(spec, 'asc'),
          reqOpts,
        );
        throwIfAborted(options.signal);
        for (const id of ascSearch.resultIds) {
          categoryIds.add(id);
        }
        if (ascSearch.resultIds.length > 0) {
          await fetchIdsForQuery(ascSearch.queryId, ascSearch.resultIds);
        }
        if (descSearch.totalHits > categoryIds.size) {
          truncated = true;
        }
      }
    }

    return {
      totalReported,
      truncated,
      entries: [...dedupedEntries.values()],
    };
  }

  /**
   * Fetch the next batch of up to 10 listings for an existing search `queryId`.
   */
  async fetchMore(
    queryId: string,
    remainingIds: readonly string[],
    searchStatus: TradeSearchStatus = 'securable',
    options: TradeRequestOptions = {},
  ): Promise<{ listings: TradeListing[]; remainingResultIds: string[] }> {
    const nextBatch = remainingIds.slice(0, 10);
    if (nextBatch.length === 0) {
      return { listings: [], remainingResultIds: [] };
    }
    const listings = await this.fetchBatch(queryId, nextBatch, searchStatus, options);
    return {
      listings,
      remainingResultIds: remainingIds.slice(10),
    };
  }

  /**
   * Execute `POST /api/trade2/search/<league>` and fetch a single batch of 10 listings by default.
   * - Serves from the 300s (5 min) in-memory LRU cache (`fromCache: true`) when an identical query was recently executed.
   * - Fires `options.onSearchReady` immediately after `/search` resolves (before `/fetch`).
   * - Fetches strictly 1 batch of 10 listings by default (even for `online`/`any`) and exposes `remainingResultIds`
   *   so callers can load additional batches on demand (`fetchMore`).
   * - If `autoFetchSecondBatch: true` is opted in, fetches a 2nd batch of 10 for `online`/`any` when
   *   `totalHits >= secondBatchMinTotal` and `getFetchBucketUtilization() < secondBatchMaxUtilization`.
   */
  async searchAndFetch(
    league: string,
    payload: TradeSearchPayload,
    options: TradeSearchAndFetchOptions = {},
  ): Promise<TradeSearchAndFetchResult> {
    throwIfAborted(options.signal);
    const cacheEnabled = this.searchCacheTtlMs > 0 && this.searchCacheMaxEntries > 0;
    const cacheKey = cacheEnabled ? buildSearchCacheKey(league, payload) : '';

    if (cacheEnabled) {
      const cached = this.searchCache.get(cacheKey);
      if (cached) {
        if (this.now() - cached.cachedAt < this.searchCacheTtlMs) {
          // Refresh LRU recency
          this.searchCache.delete(cacheKey);
          this.searchCache.set(cacheKey, cached);
          const clonedRemaining = cached.result.remainingResultIds
            ? [...cached.result.remainingResultIds]
            : [];
          options.onSearchReady?.({
            queryId: cached.result.queryId,
            totalHits: cached.result.totalHits,
            tradeUrl: cached.result.tradeUrl,
            resultIds: [],
            remainingResultIds: clonedRemaining,
            fromCache: true,
          });
          return {
            ...cached.result,
            listings: [...cached.result.listings],
            remainingResultIds: clonedRemaining,
            fromCache: true,
          };
        }
        this.searchCache.delete(cacheKey);
      }
    }

    const searchReqOpts: TradeRequestOptions = {};
    if (options.signal) {
      searchReqOpts.signal = options.signal;
    }
    if (options.skip429Retry) {
      searchReqOpts.skip429Retry = true;
    }
    if (options.disableAnonFallback) {
      searchReqOpts.disableAnonFallback = true;
    }
    if (options.debugSource) {
      searchReqOpts.debugSource = options.debugSource;
    }
    const searchRes = await this.search(league, payload, searchReqOpts);
    throwIfAborted(options.signal);

    const searchStatus = payload.query.status.option;
    const tradeUrl = buildTrade2WebUrl(league, searchRes.queryId, this.baseUrl);
    const initialRemainingIds = searchRes.resultIds.slice(10);

    options.onSearchReady?.({
      queryId: searchRes.queryId,
      totalHits: searchRes.totalHits,
      tradeUrl,
      resultIds: [...searchRes.resultIds],
      remainingResultIds: [...initialRemainingIds],
      fromCache: false,
    });

    let result: TradeSearchAndFetchResult;

    if (searchRes.resultIds.length === 0) {
      result = {
        queryId: searchRes.queryId,
        totalHits: searchRes.totalHits,
        listings: [],
        tradeUrl,
        remainingResultIds: [],
        fromCache: false,
      };
    } else {
      const batch1Ids = searchRes.resultIds.slice(0, 10);
      const listings = await this.fetchBatch(
        searchRes.queryId,
        batch1Ids,
        searchStatus,
        searchReqOpts,
      );
      let remainingResultIds = initialRemainingIds;

      if (
        this.autoFetchSecondBatch &&
        searchStatus !== 'securable' &&
        searchRes.totalHits >= this.secondBatchMinTotal &&
        searchRes.resultIds.length > 10 &&
        this.getFetchBucketUtilization() < this.secondBatchMaxUtilization
      ) {
        const batch2Ids = searchRes.resultIds.slice(10, 20);
        try {
          const batch2 = await this.fetchBatch(
            searchRes.queryId,
            batch2Ids,
            searchStatus,
            searchReqOpts,
          );
          listings.push(...batch2);
          remainingResultIds = searchRes.resultIds.slice(20);
        } catch (err) {
          const isRateLimit =
            err instanceof RateLimitExceededError ||
            (err instanceof TradeClientError && err.status === 429);
          if (!isRateLimit) {
            throw err;
          }
        }
      }

      result = {
        queryId: searchRes.queryId,
        totalHits: searchRes.totalHits,
        listings,
        tradeUrl,
        remainingResultIds,
        fromCache: false,
      };
    }

    if (cacheEnabled) {
      if (this.searchCache.has(cacheKey)) {
        this.searchCache.delete(cacheKey);
      } else if (this.searchCache.size >= this.searchCacheMaxEntries) {
        const oldestKey = this.searchCache.keys().next().value;
        if (oldestKey !== undefined) {
          this.searchCache.delete(oldestKey);
        }
      }
      this.searchCache.set(cacheKey, {
        cachedAt: this.now(),
        result: {
          ...result,
          listings: [...result.listings],
          remainingResultIds: result.remainingResultIds ? [...result.remainingResultIds] : [],
        },
      });
    }

    return result;
  }
}
