import type { HttpTransport } from '../net/http-transport.js';
import type { RateLimitGuard } from '../net/rate-limiter.js';
import type { CacheEntry, CacheStorage } from './cache-storage.js';

export type TradeDataEndpoint = 'stats' | 'items' | 'static' | 'leagues';

export interface TradeStatOption {
  id: number | string;
  text: string;
}

export interface TradeStatEntry {
  id: string;
  text: string;
  type: string;
  option?: {
    options: TradeStatOption[];
  };
}

export interface TradeStatCategory {
  id: string;
  label?: string;
  entries: TradeStatEntry[];
}

export interface TradeItemEntry {
  type: string;
  text: string;
  name?: string;
  disc?: string;
  flags?: {
    unique?: boolean;
  };
}

export interface TradeItemCategory {
  id: string;
  label?: string;
  entries: TradeItemEntry[];
}

export interface TradeStaticEntry {
  id: string;
  text: string;
  image?: string;
}

export interface TradeStaticCategory {
  id: string;
  label?: string;
  entries: TradeStaticEntry[];
}

export interface TradeLeague {
  id: string;
  realm: string;
  text: string;
}

export interface TradeDataBundle {
  stats: TradeStatCategory[];
  items: TradeItemCategory[];
  static: TradeStaticCategory[];
  leagues: TradeLeague[];
}

export type LoadSource = 'cache' | 'network' | 'not-modified' | 'stale-cache';

export interface LoadedResource<T> {
  data: T;
  source: LoadSource;
  fetchedAt: number;
  etag?: string;
}

export interface TradeDataLoaderOptions {
  transport: HttpTransport;
  cache: CacheStorage;
  rateLimiter?: RateLimitGuard;
  /**
   * Trade2 API base URL. Defaults to `https://www.pathofexile.com` because
   * `pathofexile2.com` serves the frontend HTML shell on `/api/trade2/data/*`.
   */
  baseUrl?: string;
  /** Cache TTL in milliseconds (default: 24 hours) */
  ttlMs?: number;
  /** Rate-limit policy key used before responses establish server policy */
  rateLimitPolicy?: string;
  /** Clock provider (defaults to Date.now) */
  now?: () => number;
}

export interface LoadEndpointOptions {
  forceRefresh?: boolean;
  allowStaleOnError?: boolean;
}

export class TradeDataError extends Error {
  readonly endpoint: TradeDataEndpoint;
  readonly status: number | undefined;

  constructor(endpoint: TradeDataEndpoint, message: string, status?: number) {
    super(`TradeDataLoader [${endpoint}]: ${message}`);
    this.name = 'TradeDataError';
    this.endpoint = endpoint;
    this.status = status;
  }
}

export const DEFAULT_TRADE_BASE_URL = 'https://www.pathofexile.com';
export const DEFAULT_TRADE_DATA_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_RATE_LIMIT_POLICY = 'trade-data';

const ENDPOINT_PATHS: Record<TradeDataEndpoint, string> = {
  stats: '/api/trade2/data/stats',
  items: '/api/trade2/data/items',
  static: '/api/trade2/data/static',
  leagues: '/api/trade2/data/leagues',
};

/**
 * Loads and caches the 4 public PoE2 Trade2 metadata endpoints with a 24h TTL
 * and conditional `ETag` / `If-None-Match` validation.
 */
export class TradeDataLoader {
  private readonly transport: HttpTransport;
  private readonly cache: CacheStorage;
  private readonly rateLimiter: RateLimitGuard | undefined;
  private readonly baseUrl: string;
  private readonly ttlMs: number;
  private readonly rateLimitPolicy: string;
  private readonly now: () => number;

  constructor(options: TradeDataLoaderOptions) {
    this.transport = options.transport;
    this.cache = options.cache;
    this.rateLimiter = options.rateLimiter;
    this.baseUrl = (options.baseUrl ?? DEFAULT_TRADE_BASE_URL).replace(/\/+$/, '');
    this.ttlMs = options.ttlMs ?? DEFAULT_TRADE_DATA_TTL_MS;
    this.rateLimitPolicy = options.rateLimitPolicy ?? DEFAULT_RATE_LIMIT_POLICY;
    this.now = options.now ?? (() => Date.now());
  }

  loadStats(options?: LoadEndpointOptions): Promise<LoadedResource<TradeStatCategory[]>> {
    return this.loadEndpoint<TradeStatCategory[]>('stats', options);
  }

  loadItems(options?: LoadEndpointOptions): Promise<LoadedResource<TradeItemCategory[]>> {
    return this.loadEndpoint<TradeItemCategory[]>('items', options);
  }

  loadStatic(options?: LoadEndpointOptions): Promise<LoadedResource<TradeStaticCategory[]>> {
    return this.loadEndpoint<TradeStaticCategory[]>('static', options);
  }

  loadLeagues(options?: LoadEndpointOptions): Promise<LoadedResource<TradeLeague[]>> {
    return this.loadEndpoint<TradeLeague[]>('leagues', options);
  }

  async loadAll(options?: LoadEndpointOptions): Promise<{
    data: TradeDataBundle;
    sources: Record<TradeDataEndpoint, LoadSource>;
  }> {
    const [leaguesRes, statsRes, itemsRes, staticRes] = await Promise.all([
      this.loadLeagues(options),
      this.loadStats(options),
      this.loadItems(options),
      this.loadStatic(options),
    ]);

    return {
      data: {
        leagues: leaguesRes.data,
        stats: statsRes.data,
        items: itemsRes.data,
        static: staticRes.data,
      },
      sources: {
        leagues: leaguesRes.source,
        stats: statsRes.source,
        items: itemsRes.source,
        static: staticRes.source,
      },
    };
  }

  async loadEndpoint<T>(
    endpoint: TradeDataEndpoint,
    options: LoadEndpointOptions = {},
  ): Promise<LoadedResource<T>> {
    const cacheKey = `trade2-data-${endpoint}`;
    const cached = await this.cache.get<T>(cacheKey);
    const now = this.now();
    const forceRefresh = options.forceRefresh ?? false;
    const allowStaleOnError = options.allowStaleOnError ?? !forceRefresh;

    if (!forceRefresh && cached && now - cached.fetchedAt < this.ttlMs) {
      const result: LoadedResource<T> = {
        data: cached.data,
        source: 'cache',
        fetchedAt: cached.fetchedAt,
      };
      if (cached.etag !== undefined) {
        result.etag = cached.etag;
      }
      return result;
    }

    const url = `${this.baseUrl}${ENDPOINT_PATHS[endpoint]}`;
    const headers: Record<string, string> = {};
    if (cached?.etag) {
      headers['if-none-match'] = cached.etag;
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

      if (response.status === 304 && cached) {
        const nextEtag = response.headers['etag'] ?? cached.etag;
        const refreshedEntry: CacheEntry<T> = {
          data: cached.data,
          fetchedAt: now,
        };
        if (nextEtag !== undefined) {
          refreshedEntry.etag = nextEtag;
        }
        await this.cache.set(cacheKey, refreshedEntry);

        const result: LoadedResource<T> = {
          data: cached.data,
          source: 'not-modified',
          fetchedAt: now,
        };
        if (nextEtag !== undefined) {
          result.etag = nextEtag;
        }
        return result;
      }

      if (response.status < 200 || response.status >= 300) {
        throw new TradeDataError(
          endpoint,
          `HTTP ${response.status} from ${url}`,
          response.status,
        );
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(response.body);
      } catch {
        throw new TradeDataError(
          endpoint,
          `Invalid JSON response from ${url} (content-type: ${response.headers['content-type'] ?? 'unknown'})`,
          response.status,
        );
      }

      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        !Array.isArray((parsed as { result?: unknown }).result)
      ) {
        throw new TradeDataError(
          endpoint,
          `Unexpected response schema from ${url}: missing "result" array`,
          response.status,
        );
      }

      const data = (parsed as { result: T }).result;
      const etag = response.headers['etag'];
      const entry: CacheEntry<T> = {
        data,
        fetchedAt: now,
      };
      if (etag !== undefined) {
        entry.etag = etag;
      }
      await this.cache.set(cacheKey, entry);

      const result: LoadedResource<T> = {
        data,
        source: 'network',
        fetchedAt: now,
      };
      if (etag !== undefined) {
        result.etag = etag;
      }
      return result;
    } catch (error) {
      if (allowStaleOnError && cached) {
        const result: LoadedResource<T> = {
          data: cached.data,
          source: 'stale-cache',
          fetchedAt: cached.fetchedAt,
        };
        if (cached.etag !== undefined) {
          result.etag = cached.etag;
        }
        return result;
      }
      throw error;
    }
  }
}
