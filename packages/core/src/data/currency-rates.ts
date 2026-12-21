import type { HttpTransport } from '../net/http-transport.js';
import type { RateLimitGuard } from '../net/rate-limiter.js';
import type { CacheEntry, CacheStorage } from './cache-storage.js';
import type { TradeStaticCategory } from './trade-data.js';

export type CoreCurrencyId = 'exalted' | 'divine' | 'chaos';
export type CurrencyId = CoreCurrencyId;
export type CurrencyInput = string;

export type CurrencyRatesMap = Record<string, number> & Record<CoreCurrencyId, number>;

export interface CurrencySparkline {
  /** 7-day trend points extracted from poe.ninja */
  data: number[];
  /** Overall 7-day percentage change (e.g. +4.2 or -8.5) */
  totalChange: number;
}

export interface ExchangeCatalogEntry {
  id: string;
  name: string;
  category: string;
  primaryValue: number;
  valueInExalted: number;
  volumePrimaryValue?: number;
  maxVolumeCurrency?: string;
  maxVolumeRate?: number;
  sparkline?: CurrencySparkline;
  icon?: string;
}

export interface CurrencyRatesSnapshot {
  league: string;
  /** Value of 1 unit of each currency expressed in Exalted Orbs (`exalted = 1`). */
  ratesInExalted: CurrencyRatesMap;
  divineInExalted: number;
  chaosInExalted: number;
  divineInChaos: number;
  fetchedAt: number;
  source: 'poe.ninja' | 'cache' | 'stale-cache' | 'fallback';
  fallbackReason?: string;
  /** Optional 7-day sparklines & % change keyed by canonical currency ID */
  sparklines?: Record<string, CurrencySparkline>;
  /** Unified Exchange catalog covering all poe.ninja PoE2 Exchange categories */
  exchangeCatalog?: Record<string, ExchangeCatalogEntry>;
  /** Raw `core.rates` map from poe.ninja (units per 1 `primaryCurrency`) */
  coreRates?: Record<string, number>;
  /** Primary reference currency declared by poe.ninja (`divine` / `chaos` / `exalted`) */
  primaryCurrency?: string;
}

export type CurrencyRatesInput =
  | CurrencyRatesSnapshot
  | Record<string, number>;

export interface BestCurrencyOptions {
  /** Decimal places for rounded output amount (default: 2) */
  decimals?: number;
}

export interface BestCurrencyResult {
  amount: number;
  rawAmount: number;
  currency: CoreCurrencyId;
  formatted: string;
}

export interface CurrencyRatesLoaderOptions {
  transport: HttpTransport;
  cache: CacheStorage;
  rateLimiter?: RateLimitGuard;
  baseUrl?: string;
  /** Cache TTL in milliseconds (default: 1 hour) */
  ttlMs?: number;
  rateLimitPolicy?: string;
  fallbackRatesInExalted?: Record<string, number> & Record<CoreCurrencyId, number>;
  /** Optional `/api/trade2/data/static` categories used to map currency display names/IDs */
  staticData?: TradeStaticCategory[];
  now?: () => number;
}

export interface LoadRatesOptions {
  forceRefresh?: boolean;
  /** Optional `/api/trade2/data/static` categories used to map currency display names/IDs */
  staticData?: TradeStaticCategory[];
}

export class CurrencyConversionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CurrencyConversionError';
  }
}

export const DEFAULT_POE_NINJA_BASE_URL = 'https://poe.ninja';
export const DEFAULT_CURRENCY_RATES_TTL_MS = 60 * 60 * 1000;
export const DEFAULT_POE_NINJA_EXCHANGE_TYPES = [
  'Currency',
  'Fragments',
  'Abyss',
  'UncutGems',
  'LineageSupportGems',
  'Essences',
  'SoulCores',
  'Idols',
  'Runes',
  'Ritual',
  'Expedition',
  'Delirium',
  'Breach',
  'Verisium',
  'Forgemarks',
] as const;

export type PoeNinjaExchangeCategory = (typeof DEFAULT_POE_NINJA_EXCHANGE_TYPES)[number];

const EXCHANGE_CATALOG_CACHE_VERSION = 2;
export const DEFAULT_FALLBACK_RATES_IN_EXALTED: CurrencyRatesMap = {
  exalted: 1,
  divine: 150,
  chaos: 6,
};

/**
 * Canonical Trade2 currency IDs (`trade2-data-static.json` category `"Currency"`)
 * and common abbreviations / poe.ninja / display-name aliases.
 */
const CURRENCY_ALIASES: Record<string, string> = {
  // Core currencies
  exalted: 'exalted',
  'exalted orb': 'exalted',
  exalt: 'exalted',
  ex: 'exalted',
  exa: 'exalted',
  divine: 'divine',
  'divine orb': 'divine',
  div: 'divine',
  chaos: 'chaos',
  'chaos orb': 'chaos',
  c: 'chaos',

  // Common Trade2 static currency IDs & abbreviations
  alch: 'alch',
  'orb of alchemy': 'alch',
  alchemy: 'alch',
  regal: 'regal',
  'regal orb': 'regal',
  vaal: 'vaal',
  'vaal orb': 'vaal',
  annul: 'annul',
  'orb of annulment': 'annul',
  annulment: 'annul',
  chance: 'chance',
  'orb of chance': 'chance',
  mirror: 'mirror',
  'mirror of kalandra': 'mirror',
  aug: 'aug',
  'orb of augmentation': 'aug',
  augmentation: 'aug',
  transmute: 'transmute',
  'orb of transmutation': 'transmute',
  transmutation: 'transmute',
  gcp: 'gcp',
  gemcutter: 'gcp',
  "gemcutter's prism": 'gcp',
  'gemcutters prism': 'gcp',
  artificers: 'artificers',
  "artificer's orb": 'artificers',
  'artificers orb': 'artificers',
  scrap: 'scrap',
  "armourer's scrap": 'scrap',
  'armourers scrap': 'scrap',
  whetstone: 'whetstone',
  "blacksmith's whetstone": 'whetstone',
  'blacksmiths whetstone': 'whetstone',
  etcher: 'etcher',
  "arcanist's etcher": 'etcher',
  'arcanists etcher': 'etcher',
  bauble: 'bauble',
  "glassblower's bauble": 'bauble',
  'glassblowers bauble': 'bauble',
  wisdom: 'wisdom',
  'scroll of wisdom': 'wisdom',
  'fracturing-orb': 'fracturing-orb',
  'fracturing orb': 'fracturing-orb',
  'hinekoras-lock': 'hinekoras-lock',
  "hinekora's lock": 'hinekoras-lock',
  'hinekoras lock': 'hinekoras-lock',
  'cryptic-key': 'cryptic-key',
  'cryptic key': 'cryptic-key',
  'lesser-jewellers-orb': 'lesser-jewellers-orb',
  "lesser jeweller's orb": 'lesser-jewellers-orb',
  'greater-jewellers-orb': 'greater-jewellers-orb',
  "greater jeweller's orb": 'greater-jewellers-orb',
  'perfect-jewellers-orb': 'perfect-jewellers-orb',
  "perfect jeweller's orb": 'perfect-jewellers-orb',
  'greater-exalted-orb': 'greater-exalted-orb',
  'greater exalted orb': 'greater-exalted-orb',
  'perfect-exalted-orb': 'perfect-exalted-orb',
  'perfect exalted orb': 'perfect-exalted-orb',
  'greater-chaos-orb': 'greater-chaos-orb',
  'greater chaos orb': 'greater-chaos-orb',
  'perfect-chaos-orb': 'perfect-chaos-orb',
  'perfect chaos orb': 'perfect-chaos-orb',
  'greater-regal-orb': 'greater-regal-orb',
  'greater regal orb': 'greater-regal-orb',
  'perfect-regal-orb': 'perfect-regal-orb',
  'perfect regal orb': 'perfect-regal-orb',
  'greater-orb-of-augmentation': 'greater-orb-of-augmentation',
  'greater orb of augmentation': 'greater-orb-of-augmentation',
  'perfect-orb-of-augmentation': 'perfect-orb-of-augmentation',
  'perfect orb of augmentation': 'perfect-orb-of-augmentation',
  'greater-orb-of-transmutation': 'greater-orb-of-transmutation',
  'greater orb of transmutation': 'greater-orb-of-transmutation',
  'perfect-orb-of-transmutation': 'perfect-orb-of-transmutation',
  'perfect orb of transmutation': 'perfect-orb-of-transmutation',
  'transmutation-shard': 'transmutation-shard',
  'transmutation shard': 'transmutation-shard',
  'chance-shard': 'chance-shard',
  'chance shard': 'chance-shard',
  'regal-shard': 'regal-shard',
  'regal shard': 'regal-shard',
  'artificers-shard': 'artificers-shard',
  "artificer's shard": 'artificers-shard',
};

const IGNORED_STATIC_ALIAS_CATEGORIES = new Set(['Waystones', 'UncutGems', 'LineageSupportGems', 'Misc']);

/**
 * Build a currency alias lookup map combining built-in PoE2 aliases with
 * `/api/trade2/data/static` (`Currency`, `Ritual`, `Fragments`, `Runes`, `Essences`, etc.) entries.
 */
export function buildCurrencyAliasMap(
  staticData?: TradeStaticCategory[],
): Record<string, string> {
  const map: Record<string, string> = { ...CURRENCY_ALIASES };
  if (!staticData) {
    return map;
  }

  // Process `Currency` first so core IDs always take precedence, then all other exchange categories.
  const orderedCategories = [
    ...staticData.filter((cat) => cat.id === 'Currency'),
    ...staticData.filter(
      (cat) => cat.id !== 'Currency' && !IGNORED_STATIC_ALIAS_CATEGORIES.has(cat.id),
    ),
  ];

  for (const cat of orderedCategories) {
    for (const entry of cat.entries) {
      if (!entry.id || entry.id === 'sep') {
        continue;
      }
      const idLower = entry.id.trim().toLowerCase();
      if (map[idLower] === undefined) {
        map[idLower] = entry.id;
      }
      if (entry.text && entry.text.trim().length > 0) {
        const textLower = entry.text.trim().toLowerCase();
        if (map[textLower] === undefined) {
          map[textLower] = entry.id;
        }
        const noApostrophe = textLower.replace(/['’]/g, '');
        if (map[noApostrophe] === undefined) {
          map[noApostrophe] = entry.id;
        }
      }
    }
  }
  return map;
}

function toCurrencySlug(key: string): string | null {
  const slug = key
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug && /^[a-z0-9-]+$/.test(slug) ? slug : null;
}

/**
 * Normalize user/API currency names or abbreviations into a canonical Trade2 currency ID.
 */
export function normalizeCurrencyId(
  input: CurrencyInput,
  staticData?: TradeStaticCategory[],
): string {
  const key = input.trim().toLowerCase();
  if (!key) {
    throw new CurrencyConversionError(`Unsupported currency "${input}"`);
  }
  const aliasMap = staticData ? buildCurrencyAliasMap(staticData) : CURRENCY_ALIASES;
  const resolved = aliasMap[key] ?? aliasMap[key.replace(/['’]/g, '')];
  if (resolved) {
    return resolved;
  }
  // Allow kebab-case / lowercase Trade2 IDs or human names slugified to poe.ninja IDs
  if (/^[a-z0-9-]+$/.test(key)) {
    return key;
  }
  const slug = toCurrencySlug(key);
  if (slug) {
    return aliasMap[slug] ?? slug;
  }
  throw new CurrencyConversionError(`Unsupported currency "${input}"`);
}

function tryNormalizeCurrencyId(
  input: string,
  aliasMap: Record<string, string> = CURRENCY_ALIASES,
): string | null {
  const key = input.trim().toLowerCase();
  if (!key) {
    return null;
  }
  const resolved = aliasMap[key] ?? aliasMap[key.replace(/['’]/g, '')];
  if (resolved) {
    return resolved;
  }
  if (/^[a-z0-9-]+$/.test(key)) {
    return key;
  }
  const slug = toCurrencySlug(key);
  if (slug) {
    return aliasMap[slug] ?? slug;
  }
  return null;
}

function extractRatesMap(rates: CurrencyRatesInput): Record<string, number> {
  if ('ratesInExalted' in rates && typeof rates.ratesInExalted === 'object') {
    return rates.ratesInExalted as Record<string, number>;
  }
  return rates as Record<string, number>;
}

/**
 * Convert `amount` from `fromCurrency` to `toCurrency` using a currency snapshot or rates table.
 */
export function convert(
  amount: number,
  fromCurrency: CurrencyInput,
  toCurrency: CurrencyInput,
  rates: CurrencyRatesInput,
  staticData?: TradeStaticCategory[],
): number {
  if (!Number.isFinite(amount)) {
    throw new CurrencyConversionError(`Invalid currency amount: ${amount}`);
  }
  const from = normalizeCurrencyId(fromCurrency, staticData);
  const to = normalizeCurrencyId(toCurrency, staticData);

  if (from === to) {
    return amount;
  }

  const map = extractRatesMap(rates);
  const fromRate = map[from];
  const toRate = map[to];

  if (fromRate === undefined || !Number.isFinite(fromRate) || fromRate <= 0) {
    throw new CurrencyConversionError(`Invalid rate for "${from}": ${fromRate}`);
  }
  if (toRate === undefined || !Number.isFinite(toRate) || toRate <= 0) {
    throw new CurrencyConversionError(`Invalid rate for "${to}": ${toRate}`);
  }

  return (amount * fromRate) / toRate;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * Pick the most readable PoE 2 trade currency (`divine` when >= 1 divine, otherwise `exalted`)
 * for an amount denominated in Exalted Orbs.
 */
export function toBestCurrency(
  exaltedAmount: number,
  rates: CurrencyRatesInput,
  options: BestCurrencyOptions = {},
): BestCurrencyResult {
  if (!Number.isFinite(exaltedAmount)) {
    throw new CurrencyConversionError(`Invalid exalted amount: ${exaltedAmount}`);
  }

  const decimals = options.decimals ?? 2;
  const map = extractRatesMap(rates);
  const divineInExalted = map['divine'] ?? DEFAULT_FALLBACK_RATES_IN_EXALTED.divine;

  let currency: CoreCurrencyId = 'exalted';
  let rawAmount = exaltedAmount;

  if (
    Number.isFinite(divineInExalted) &&
    divineInExalted > 0 &&
    Math.abs(exaltedAmount) >= divineInExalted
  ) {
    currency = 'divine';
    rawAmount = exaltedAmount / divineInExalted;
  }

  const amount = roundTo(rawAmount, decimals);
  const shortUnit = currency === 'divine' ? 'div' : 'ex';
  return {
    amount,
    rawAmount,
    currency,
    formatted: `${amount} ${shortUnit}`,
  };
}

/**
 * Convenience helper binding `convert` and `toBestCurrency` to a specific snapshot.
 */
export function createCurrencyConverter(
  rates: CurrencyRatesInput,
  staticData?: TradeStaticCategory[],
) {
  return {
    convert: (amount: number, from: CurrencyInput, to: CurrencyInput): number =>
      convert(amount, from, to, rates, staticData),
    toBestCurrency: (exaltedAmount: number, options?: BestCurrencyOptions): BestCurrencyResult =>
      toBestCurrency(exaltedAmount, rates, options),
  };
}

interface RawPoeNinjaSparkline {
  totalChange?: unknown;
  data?: unknown;
}

interface PoeNinjaCoreItemMeta {
  id?: unknown;
  name?: unknown;
  image?: unknown;
  icon?: unknown;
  category?: unknown;
}

interface PoeNinjaOverviewPayload {
  core?: {
    primary?: unknown;
    rates?: Record<string, unknown>;
    items?: PoeNinjaCoreItemMeta[];
  };
  lines?: Array<{
    id?: unknown;
    name?: unknown;
    primaryValue?: unknown;
    volumePrimaryValue?: unknown;
    maxVolumeCurrency?: unknown;
    maxVolumeRate?: unknown;
    sparkline?: RawPoeNinjaSparkline | null;
    receiveSparkLine?: RawPoeNinjaSparkline | null;
  }>;
  items?: PoeNinjaCoreItemMeta[];
}

function normalizeSparkline(raw: RawPoeNinjaSparkline | null | undefined): CurrencySparkline | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const points: number[] = [];
  if (Array.isArray(raw.data)) {
    for (const point of raw.data) {
      if (typeof point === 'number' && Number.isFinite(point)) {
        points.push(point);
      }
    }
  }
  const totalChange =
    typeof raw.totalChange === 'number' && Number.isFinite(raw.totalChange)
      ? raw.totalChange
      : points.length >= 2
        ? points[points.length - 1]! - points[0]!
        : Number.NaN;

  if (points.length === 0 && !Number.isFinite(totalChange)) {
    return null;
  }

  return {
    data: points.length > 0 ? points : [0, totalChange],
    totalChange: Number.isFinite(totalChange) ? totalChange : 0,
  };
}

/**
 * Extract optional 7-day sparklines and % change per currency from a poe.ninja
 * exchange overview payload.
 */
export function parsePoeNinjaSparklines(
  payload: unknown,
  staticData?: TradeStaticCategory[],
): Record<string, CurrencySparkline> {
  const result: Record<string, CurrencySparkline> = {};
  if (typeof payload !== 'object' || payload === null) {
    return result;
  }

  const aliasMap = buildCurrencyAliasMap(staticData);
  const data = payload as PoeNinjaOverviewPayload;
  if (!Array.isArray(data.lines)) {
    return result;
  }

  for (const line of data.lines) {
    if (typeof line !== 'object' || line === null || typeof line.id !== 'string') {
      continue;
    }
    const sparkline = normalizeSparkline(line.sparkline ?? line.receiveSparkLine);
    if (!sparkline) {
      continue;
    }
    const canonical = tryNormalizeCurrencyId(line.id, aliasMap);
    if (canonical && result[canonical] === undefined) {
      result[canonical] = sparkline;
    }
    const rawKey = line.id.trim().toLowerCase();
    if (rawKey && result[rawKey] === undefined) {
      result[rawKey] = sparkline;
    }
  }

  return result;
}

/**
 * Parse poe.ninja PoE2 exchange overview payload into `ratesInExalted` including
 * ALL currencies from `lines[]` mapped to Trade2 official static IDs.
 * Returns `null` if required core rates (`exalted`, `divine`, `chaos`) cannot be derived.
 */
export function parsePoeNinjaAllCurrencyRates(
  payload: unknown,
  staticData?: TradeStaticCategory[],
): CurrencyRatesMap | null {
  if (typeof payload !== 'object' || payload === null) {
    return null;
  }

  const aliasMap = buildCurrencyAliasMap(staticData);
  const data = payload as PoeNinjaOverviewPayload;
  const primaryRaw = typeof data.core?.primary === 'string' ? data.core.primary : 'divine';
  const primaryCurrency = tryNormalizeCurrencyId(primaryRaw, aliasMap);
  if (!primaryCurrency) {
    return null;
  }

  const valueInPrimary: Record<string, number> = {
    [primaryCurrency]: 1,
  };

  if (data.core?.rates && typeof data.core.rates === 'object') {
    for (const [key, rawRate] of Object.entries(data.core.rates)) {
      const currency = tryNormalizeCurrencyId(key, aliasMap);
      if (!currency || typeof rawRate !== 'number' || !Number.isFinite(rawRate) || rawRate <= 0) {
        continue;
      }
      // `core.rates[c]` is how many units of `c` equal 1 unit of `primary`
      valueInPrimary[currency] = 1 / rawRate;
    }
  }

  if (Array.isArray(data.lines)) {
    for (const line of data.lines) {
      if (typeof line !== 'object' || line === null || typeof line.id !== 'string') {
        continue;
      }
      const currency = tryNormalizeCurrencyId(line.id, aliasMap);
      if (!currency) {
        continue;
      }
      if (
        typeof line.primaryValue === 'number' &&
        Number.isFinite(line.primaryValue) &&
        line.primaryValue > 0
      ) {
        if (valueInPrimary[currency] === undefined) {
          valueInPrimary[currency] = line.primaryValue;
        }
        // Preserve raw poe.ninja ID alias if it differs from canonical Trade2 ID
        const rawKey = line.id.trim().toLowerCase();
        if (rawKey && valueInPrimary[rawKey] === undefined) {
          valueInPrimary[rawKey] = line.primaryValue;
        }
      }
    }
  }

  const exaltedInPrimary = valueInPrimary['exalted'];
  const divineInPrimary = valueInPrimary['divine'];
  const chaosInPrimary = valueInPrimary['chaos'];

  if (
    exaltedInPrimary === undefined ||
    divineInPrimary === undefined ||
    chaosInPrimary === undefined ||
    exaltedInPrimary <= 0 ||
    divineInPrimary <= 0 ||
    chaosInPrimary <= 0
  ) {
    return null;
  }

  const result: Record<string, number> = {};
  for (const [id, val] of Object.entries(valueInPrimary)) {
    if (Number.isFinite(val) && val > 0) {
      result[id] = val / exaltedInPrimary;
    }
  }
  result['exalted'] = 1;
  result['divine'] = divineInPrimary / exaltedInPrimary;
  result['chaos'] = chaosInPrimary / exaltedInPrimary;

  return result as CurrencyRatesMap;
}

function parseSecondaryLinesUsingBaseDivine(
  payload: unknown,
  baseDivineInExalted: number,
  staticData?: TradeStaticCategory[],
): Record<string, number> | null {
  if (
    typeof payload !== 'object' ||
    payload === null ||
    !Number.isFinite(baseDivineInExalted) ||
    baseDivineInExalted <= 0
  ) {
    return null;
  }
  const data = payload as PoeNinjaOverviewPayload;
  if (!Array.isArray(data.lines)) {
    return null;
  }
  const primaryRaw = typeof data.core?.primary === 'string' ? data.core.primary.trim().toLowerCase() : 'divine';
  const primaryInExalted = primaryRaw === 'exalted' ? 1 : baseDivineInExalted;
  const aliasMap = buildCurrencyAliasMap(staticData);
  const result: Record<string, number> = {};

  for (const line of data.lines) {
    if (
      typeof line !== 'object' ||
      line === null ||
      typeof line.id !== 'string' ||
      typeof line.primaryValue !== 'number' ||
      !Number.isFinite(line.primaryValue) ||
      line.primaryValue <= 0
    ) {
      continue;
    }
    const valExalted = line.primaryValue * primaryInExalted;
    const currency = tryNormalizeCurrencyId(line.id, aliasMap);
    if (currency && result[currency] === undefined) {
      result[currency] = valExalted;
    }
    const rawKey = line.id.trim().toLowerCase();
    if (rawKey && result[rawKey] === undefined) {
      result[rawKey] = valExalted;
    }
  }
  return Object.keys(result).length > 0 ? result : null;
}

/**
 * Extract raw `core.rates` and `core.primary` from a poe.ninja PoE2 exchange overview payload.
 */
export function parsePoeNinjaCoreRates(
  payload: unknown,
  staticData?: TradeStaticCategory[],
): { primaryCurrency: string; coreRates: Record<string, number> } | null {
  if (typeof payload !== 'object' || payload === null) {
    return null;
  }
  const aliasMap = buildCurrencyAliasMap(staticData);
  const data = payload as PoeNinjaOverviewPayload;
  const primaryRaw = typeof data.core?.primary === 'string' ? data.core.primary : 'divine';
  const primaryCurrency = tryNormalizeCurrencyId(primaryRaw, aliasMap) ?? 'divine';
  const coreRates: Record<string, number> = { [primaryCurrency]: 1 };

  if (data.core?.rates && typeof data.core.rates === 'object') {
    for (const [key, rawRate] of Object.entries(data.core.rates)) {
      const currency = tryNormalizeCurrencyId(key, aliasMap);
      if (!currency || typeof rawRate !== 'number' || !Number.isFinite(rawRate) || rawRate <= 0) {
        continue;
      }
      coreRates[currency] = rawRate;
    }
  }
  return { primaryCurrency, coreRates };
}

function buildStaticDisplayNameMap(staticData?: TradeStaticCategory[]): Map<string, { name: string; image?: string }> {
  const map = new Map<string, { name: string; image?: string }>();
  if (!staticData) {
    return map;
  }
  for (const cat of staticData) {
    for (const entry of cat.entries) {
      if (!entry.id || entry.id === 'sep') continue;
      const key = entry.id.trim().toLowerCase();
      if (!map.has(key) && entry.text) {
        const info: { name: string; image?: string } = { name: entry.text.trim() };
        if (entry.image) info.image = entry.image;
        map.set(key, info);
      }
    }
  }
  return map;
}

function humanizeCurrencyId(id: string): string {
  return id
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => {
      if (part === 'of' || part === 'the' || part === 'and' || part === 'with') {
        return part;
      }
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join(' ');
}

/**
 * Parse a poe.ninja PoE2 exchange overview payload into rich `ExchangeCatalogEntry` records
 * retaining `id`, `name`, `category`, `primaryValue`, `volumePrimaryValue`,
 * `maxVolumeCurrency`, `maxVolumeRate`, and 7-day `sparkline`.
 */
export function parsePoeNinjaExchangeCatalog(
  payload: unknown,
  category: string,
  baseDivineInExalted: number,
  staticData?: TradeStaticCategory[],
): Record<string, ExchangeCatalogEntry> {
  const result: Record<string, ExchangeCatalogEntry> = {};
  if (typeof payload !== 'object' || payload === null) {
    return result;
  }
  const data = payload as PoeNinjaOverviewPayload;
  if (!Array.isArray(data.lines)) {
    return result;
  }

  const aliasMap = buildCurrencyAliasMap(staticData);
  const staticNames = buildStaticDisplayNameMap(staticData);
  const primaryRaw =
    typeof data.core?.primary === 'string' ? data.core.primary.trim().toLowerCase() : 'divine';
  const primaryInExalted =
    primaryRaw === 'exalted'
      ? 1
      : Number.isFinite(baseDivineInExalted) && baseDivineInExalted > 0
        ? baseDivineInExalted
        : DEFAULT_FALLBACK_RATES_IN_EXALTED.divine;

  // Build item metadata lookup from `items[]` or `core.items[]`
  const itemMetaMap = new Map<string, { name?: string; icon?: string }>();
  const rawItems = [
    ...(Array.isArray(data.items) ? data.items : []),
    ...(Array.isArray(data.core?.items) ? data.core.items : []),
  ];
  for (const meta of rawItems) {
    if (!meta || typeof meta !== 'object' || typeof meta.id !== 'string') {
      continue;
    }
    const rawKey = meta.id.trim().toLowerCase();
    const entry: { name?: string; icon?: string } = {};
    if (typeof meta.name === 'string' && meta.name.trim()) {
      entry.name = meta.name.trim();
    }
    const img =
      typeof meta.image === 'string' && meta.image.trim()
        ? meta.image.trim()
        : typeof meta.icon === 'string' && meta.icon.trim()
          ? meta.icon.trim()
          : undefined;
    if (img) {
      entry.icon = img;
    }
    if (!itemMetaMap.has(rawKey)) {
      itemMetaMap.set(rawKey, entry);
    }
  }

  for (const line of data.lines) {
    if (typeof line !== 'object' || line === null || typeof line.id !== 'string') {
      continue;
    }
    if (
      typeof line.primaryValue !== 'number' ||
      !Number.isFinite(line.primaryValue) ||
      line.primaryValue <= 0
    ) {
      continue;
    }

    const rawKey = line.id.trim().toLowerCase();
    const canonical = tryNormalizeCurrencyId(line.id, aliasMap) ?? rawKey;
    const meta = itemMetaMap.get(rawKey) ?? itemMetaMap.get(canonical);
    const staticInfo = staticNames.get(canonical) ?? staticNames.get(rawKey);
    const displayName =
      (typeof line.name === 'string' && line.name.trim() ? line.name.trim() : undefined) ??
      meta?.name ??
      staticInfo?.name ??
      humanizeCurrencyId(line.id.trim());

    const entry: ExchangeCatalogEntry = {
      id: canonical,
      name: displayName,
      category,
      primaryValue: line.primaryValue,
      valueInExalted: line.primaryValue * primaryInExalted,
    };

    if (
      typeof line.volumePrimaryValue === 'number' &&
      Number.isFinite(line.volumePrimaryValue) &&
      line.volumePrimaryValue >= 0
    ) {
      entry.volumePrimaryValue = line.volumePrimaryValue;
    }
    if (typeof line.maxVolumeCurrency === 'string' && line.maxVolumeCurrency.trim()) {
      entry.maxVolumeCurrency =
        tryNormalizeCurrencyId(line.maxVolumeCurrency, aliasMap) ??
        line.maxVolumeCurrency.trim().toLowerCase();
    }
    if (
      typeof line.maxVolumeRate === 'number' &&
      Number.isFinite(line.maxVolumeRate) &&
      line.maxVolumeRate > 0
    ) {
      entry.maxVolumeRate = line.maxVolumeRate;
    }
    const sparkline = normalizeSparkline(line.sparkline ?? line.receiveSparkLine);
    if (sparkline) {
      entry.sparkline = sparkline;
    }
    const icon = meta?.icon ?? staticInfo?.image;
    if (icon) {
      entry.icon = icon;
    }

    if (result[canonical] === undefined) {
      result[canonical] = entry;
    }
    if (rawKey && rawKey !== canonical && result[rawKey] === undefined) {
      result[rawKey] = entry;
    }
  }

  return result;
}

/**
 * Parse poe.ninja PoE2 exchange overview payload into core `exalted`/`divine`/`chaos` rates.
 * Returns `null` if the schema changed or required rates cannot be derived reliably.
 */
export function parsePoeNinjaCurrencyOverview(
  payload: unknown,
): Record<CoreCurrencyId, number> | null {
  const all = parsePoeNinjaAllCurrencyRates(payload);
  if (!all) {
    return null;
  }
  return {
    exalted: 1,
    divine: all.divine,
    chaos: all.chaos,
  };
}

interface CachedCurrencyData {
  ratesInExalted: Record<string, number>;
  sparklines?: Record<string, CurrencySparkline>;
  exchangeCatalog?: Record<string, ExchangeCatalogEntry>;
  coreRates?: Record<string, number>;
  primaryCurrency?: string;
  exchangeTypes?: string[];
  catalogVersion?: number;
}

type StoredCurrencyCachePayload = Record<string, number> | CachedCurrencyData;

function unpackCachedCurrencyPayload(raw: StoredCurrencyCachePayload): CachedCurrencyData {
  if (
    raw &&
    typeof raw === 'object' &&
    'ratesInExalted' in raw &&
    typeof raw.ratesInExalted === 'object' &&
    raw.ratesInExalted !== null
  ) {
    const typed = raw as CachedCurrencyData;
    const result: CachedCurrencyData = {
      ratesInExalted: typed.ratesInExalted,
    };
    if (typed.sparklines && typeof typed.sparklines === 'object') {
      result.sparklines = typed.sparklines;
    }
    if (typed.exchangeCatalog && typeof typed.exchangeCatalog === 'object') {
      result.exchangeCatalog = typed.exchangeCatalog;
    }
    if (typed.coreRates && typeof typed.coreRates === 'object') {
      result.coreRates = typed.coreRates;
    }
    if (typeof typed.primaryCurrency === 'string') {
      result.primaryCurrency = typed.primaryCurrency;
    }
    if (Array.isArray(typed.exchangeTypes)) {
      result.exchangeTypes = typed.exchangeTypes;
    }
    if (typeof typed.catalogVersion === 'number') {
      result.catalogVersion = typed.catalogVersion;
    }
    return result;
  }
  return {
    ratesInExalted: raw as Record<string, number>,
  };
}

function buildSnapshot(
  league: string,
  ratesInExalted: Record<string, number>,
  fetchedAt: number,
  source: CurrencyRatesSnapshot['source'],
  fallbackReason?: string,
  sparklines?: Record<string, CurrencySparkline>,
  extras?: {
    exchangeCatalog?: Record<string, ExchangeCatalogEntry>;
    coreRates?: Record<string, number>;
    primaryCurrency?: string;
  },
): CurrencyRatesSnapshot {
  const divine = ratesInExalted['divine'] ?? DEFAULT_FALLBACK_RATES_IN_EXALTED.divine;
  const chaos = ratesInExalted['chaos'] ?? DEFAULT_FALLBACK_RATES_IN_EXALTED.chaos;
  const normalizedRates: CurrencyRatesMap = {
    ...ratesInExalted,
    exalted: 1,
    divine,
    chaos,
  };

  const snapshot: CurrencyRatesSnapshot = {
    league,
    ratesInExalted: normalizedRates,
    divineInExalted: divine,
    chaosInExalted: chaos,
    divineInChaos: divine / chaos,
    fetchedAt,
    source,
  };
  if (fallbackReason !== undefined) {
    snapshot.fallbackReason = fallbackReason;
  }
  if (sparklines !== undefined && Object.keys(sparklines).length > 0) {
    snapshot.sparklines = sparklines;
  }
  if (extras?.exchangeCatalog && Object.keys(extras.exchangeCatalog).length > 0) {
    snapshot.exchangeCatalog = extras.exchangeCatalog;
  }
  if (extras?.coreRates && Object.keys(extras.coreRates).length > 0) {
    snapshot.coreRates = extras.coreRates;
  }
  if (extras?.primaryCurrency) {
    snapshot.primaryCurrency = extras.primaryCurrency;
  }
  return snapshot;
}

/**
 * Loads and caches PoE2 currency exchange rates (core + all poe.ninja `lines[]` currencies)
 * with 1h TTL, ETag validation, and clean fallback to stale cache or defaults.
 */
export class CurrencyRatesLoader {
  private readonly transport: HttpTransport;
  private readonly cache: CacheStorage;
  private readonly rateLimiter: RateLimitGuard | undefined;
  private readonly baseUrl: string;
  private readonly ttlMs: number;
  private readonly rateLimitPolicy: string;
  private readonly fallbackRatesInExalted: CurrencyRatesMap;
  private readonly staticData: TradeStaticCategory[] | undefined;
  private readonly now: () => number;

  constructor(options: CurrencyRatesLoaderOptions) {
    this.transport = options.transport;
    this.cache = options.cache;
    this.rateLimiter = options.rateLimiter;
    this.baseUrl = (options.baseUrl ?? DEFAULT_POE_NINJA_BASE_URL).replace(/\/+$/, '');
    this.ttlMs = options.ttlMs ?? DEFAULT_CURRENCY_RATES_TTL_MS;
    this.rateLimitPolicy = options.rateLimitPolicy ?? 'poe-ninja-economy';
    this.fallbackRatesInExalted =
      options.fallbackRatesInExalted ?? DEFAULT_FALLBACK_RATES_IN_EXALTED;
    this.staticData = options.staticData;
    this.now = options.now ?? (() => Date.now());
  }

  async loadRates(
    league: string,
    options: LoadRatesOptions = {},
  ): Promise<CurrencyRatesSnapshot> {
    const slug = league.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const cacheKey = `currency-rates-${slug || 'default'}`;
    const cachedRaw = await this.cache.get<StoredCurrencyCachePayload>(cacheKey);
    const cachedData = cachedRaw ? unpackCachedCurrencyPayload(cachedRaw.data) : null;
    const now = this.now();
    const forceRefresh = options.forceRefresh ?? false;
    const staticData = options.staticData ?? this.staticData;

    const hasExtendedExchangeTypes =
      cachedData?.catalogVersion === EXCHANGE_CATALOG_CACHE_VERSION &&
      cachedData?.exchangeTypes?.includes('Ritual') === true &&
      cachedData?.exchangeTypes?.includes('Fragments') === true;

    if (
      !forceRefresh &&
      cachedRaw &&
      cachedData &&
      hasExtendedExchangeTypes &&
      now - cachedRaw.fetchedAt < this.ttlMs
    ) {
      const extras: {
        exchangeCatalog?: Record<string, ExchangeCatalogEntry>;
        coreRates?: Record<string, number>;
        primaryCurrency?: string;
      } = {};
      if (cachedData.exchangeCatalog) extras.exchangeCatalog = cachedData.exchangeCatalog;
      if (cachedData.coreRates) extras.coreRates = cachedData.coreRates;
      if (cachedData.primaryCurrency) extras.primaryCurrency = cachedData.primaryCurrency;
      return buildSnapshot(
        league,
        cachedData.ratesInExalted,
        cachedRaw.fetchedAt,
        'cache',
        undefined,
        cachedData.sparklines,
        extras,
      );
    }

    const url = `${this.baseUrl}/poe2/api/economy/exchange/current/overview?league=${encodeURIComponent(league)}&type=Currency`;
    const headers: Record<string, string> = {};
    if (cachedRaw?.etag && hasExtendedExchangeTypes) {
      headers['if-none-match'] = cachedRaw.etag;
    }

    try {
      if (this.rateLimiter) {
        await this.rateLimiter.acquire(this.rateLimitPolicy);
      }

      const response = await this.transport.request({
        method: 'GET',
        url,
        headers,
      });

      if (this.rateLimiter) {
        this.rateLimiter.recordResponse(response, this.rateLimitPolicy);
      }

      if (response.status === 304 && cachedRaw && cachedData) {
        const nextEtag = response.headers['etag'] ?? cachedRaw.etag;
        const entry: CacheEntry<StoredCurrencyCachePayload> = {
          data: cachedRaw.data,
          fetchedAt: now,
        };
        if (nextEtag !== undefined) {
          entry.etag = nextEtag;
        }
        await this.cache.set(cacheKey, entry);
        const extras: {
          exchangeCatalog?: Record<string, ExchangeCatalogEntry>;
          coreRates?: Record<string, number>;
          primaryCurrency?: string;
        } = {};
        if (cachedData.exchangeCatalog) extras.exchangeCatalog = cachedData.exchangeCatalog;
        if (cachedData.coreRates) extras.coreRates = cachedData.coreRates;
        if (cachedData.primaryCurrency) extras.primaryCurrency = cachedData.primaryCurrency;
        return buildSnapshot(
          league,
          cachedData.ratesInExalted,
          now,
          'poe.ninja',
          undefined,
          cachedData.sparklines,
          extras,
        );
      }

      if (response.status < 200 || response.status >= 300) {
        return this.fallback(
          league,
          cachedRaw,
          cachedData,
          now,
          `poe.ninja returned HTTP ${response.status}`,
        );
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(response.body);
      } catch {
        return this.fallback(league, cachedRaw, cachedData, now, 'poe.ninja returned invalid JSON');
      }

      const rates = parsePoeNinjaAllCurrencyRates(parsed, staticData);
      if (!rates) {
        return this.fallback(
          league,
          cachedRaw,
          cachedData,
          now,
          'poe.ninja response schema unexpected or missing Exalted/Divine/Chaos rates',
        );
      }

      const sparklines = parsePoeNinjaSparklines(parsed, staticData);
      const coreMeta = parsePoeNinjaCoreRates(parsed, staticData);
      const mergedRates: Record<string, number> = { ...rates };
      const mergedSparklines: Record<string, CurrencySparkline> = { ...sparklines };
      const mergedCatalog: Record<string, ExchangeCatalogEntry> = {
        ...parsePoeNinjaExchangeCatalog(parsed, 'Currency', rates.divine, staticData),
      };
      const loadedTypes: string[] = ['Currency'];

      // Enrich with all PoE2 Exchange categories in parallel (best-effort per category).
      const secondaryTypes = DEFAULT_POE_NINJA_EXCHANGE_TYPES.filter((t) => t !== 'Currency');
      const secondaryResults = await Promise.allSettled(
        secondaryTypes.map(async (secType) => {
          const secUrl = `${this.baseUrl}/poe2/api/economy/exchange/current/overview?league=${encodeURIComponent(league)}&type=${encodeURIComponent(secType)}`;
          const secRes = await this.transport.request({
            method: 'GET',
            url: secUrl,
            headers: {},
          });
          if (secRes.status < 200 || secRes.status >= 300) {
            return null;
          }
          const secJson: unknown = JSON.parse(secRes.body);
          return { secType, secJson };
        }),
      );

      for (const res of secondaryResults) {
        if (res.status !== 'fulfilled' || !res.value) {
          continue;
        }
        const { secType, secJson } = res.value;
        loadedTypes.push(secType);

        const secRates =
          parsePoeNinjaAllCurrencyRates(secJson, staticData) ??
          parseSecondaryLinesUsingBaseDivine(secJson, rates.divine, staticData);
        if (secRates) {
          for (const [id, val] of Object.entries(secRates)) {
            if (mergedRates[id] === undefined && Number.isFinite(val) && val > 0) {
              mergedRates[id] = val;
            }
          }
        }
        const secSparks = parsePoeNinjaSparklines(secJson, staticData);
        for (const [id, sp] of Object.entries(secSparks)) {
          if (mergedSparklines[id] === undefined) {
            mergedSparklines[id] = sp;
          }
        }
        const secCatalog = parsePoeNinjaExchangeCatalog(secJson, secType, rates.divine, staticData);
        for (const [id, entry] of Object.entries(secCatalog)) {
          if (mergedCatalog[id] === undefined) {
            mergedCatalog[id] = entry;
          }
        }
      }

      const finalRates = mergedRates as CurrencyRatesMap;
      const storedPayload: CachedCurrencyData = {
        ratesInExalted: finalRates,
        exchangeTypes: loadedTypes,
        catalogVersion: EXCHANGE_CATALOG_CACHE_VERSION,
      };
      if (Object.keys(mergedSparklines).length > 0) {
        storedPayload.sparklines = mergedSparklines;
      }
      if (Object.keys(mergedCatalog).length > 0) {
        storedPayload.exchangeCatalog = mergedCatalog;
      }
      if (coreMeta) {
        storedPayload.coreRates = coreMeta.coreRates;
        storedPayload.primaryCurrency = coreMeta.primaryCurrency;
      }

      const etag = response.headers['etag'];
      const entry: CacheEntry<CachedCurrencyData> = {
        data: storedPayload,
        fetchedAt: now,
      };
      if (etag !== undefined) {
        entry.etag = etag;
      }
      await this.cache.set(cacheKey, entry);

      const extras: {
        exchangeCatalog?: Record<string, ExchangeCatalogEntry>;
        coreRates?: Record<string, number>;
        primaryCurrency?: string;
      } = {};
      if (Object.keys(mergedCatalog).length > 0) {
        extras.exchangeCatalog = mergedCatalog;
      }
      if (coreMeta) {
        extras.coreRates = coreMeta.coreRates;
        extras.primaryCurrency = coreMeta.primaryCurrency;
      }

      return buildSnapshot(
        league,
        finalRates,
        now,
        'poe.ninja',
        undefined,
        mergedSparklines,
        extras,
      );
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      return this.fallback(league, cachedRaw, cachedData, now, reason);
    }
  }

  private fallback(
    league: string,
    cachedRaw: CacheEntry<StoredCurrencyCachePayload> | null,
    cachedData: CachedCurrencyData | null,
    now: number,
    reason: string,
  ): CurrencyRatesSnapshot {
    if (cachedRaw && cachedData) {
      const extras: {
        exchangeCatalog?: Record<string, ExchangeCatalogEntry>;
        coreRates?: Record<string, number>;
        primaryCurrency?: string;
      } = {};
      if (cachedData.exchangeCatalog) extras.exchangeCatalog = cachedData.exchangeCatalog;
      if (cachedData.coreRates) extras.coreRates = cachedData.coreRates;
      if (cachedData.primaryCurrency) extras.primaryCurrency = cachedData.primaryCurrency;
      return buildSnapshot(
        league,
        cachedData.ratesInExalted,
        cachedRaw.fetchedAt,
        'stale-cache',
        reason,
        cachedData.sparklines,
        extras,
      );
    }
    return buildSnapshot(league, this.fallbackRatesInExalted, now, 'fallback', reason);
  }
}
