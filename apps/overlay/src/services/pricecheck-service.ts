import {
  CurrencyExchangeClient,
  CurrencyRatesLoader,
  RateLimitExceededError,
  RateLimitGuard,
  StatMatcher,
  TradeClient,
  TradeClientError,
  TradeDataLoader,
  UniquePricesLoader,
  analyzeCurrencyItem,
  buildRecombinatorTradeQueryOptions,
  buildTradeQuery,
  buildWellSimulatedOverrides,
  checkRecombinatorCompatibility,
  estimateDirectCurrencyPrice,
  estimatePrice,
  evaluateRecombinatorCombo,
  evaluateWellOfSoulsOptions,
  extractRecombinatorModPools,
  isAbortError,
  isLiveOrderbookSpreadPlausible,
  matchCurrencyFromOcrLines,
  matchCurrencyFromOcrText,
  matchParsedItemToExchange,
  parseExchangeOrderbookFromOcr,
  parsePoE2Item,
  rankItemMods,
  resolveCanonicalExchangeId,
  runSearchLadder,
  sanitizePoeSessId,
  suggestRecombinatorCombos,
  throwIfAborted,
  toBestCurrency,
  validateMetaWeights,
  type AppliedFilterSummary,
  type BuildTradeQueryOptions,
  type CoreLocale,
  type CurrencyAdvice,
  type CurrencyExchangeSnapshot,
  type CurrencyRatesSnapshot,
  type CursorOcrPayload,
  type DirectCurrencyEstimate,
  type FilterOverride,
  type ItemRankingResult,
  type MetaWeights,
  type ParsedExchangeOrderbook,
  type ParsedItem,
  type PriceEstimate,
  type RecombinatorComboEvaluation,
  type RecombinatorCompatibility,
  type RecombinatorModPools,
  type RecombinatorPoolMod,
  type RecombinatorSuggestion,
  type RuneshapeParsedLine,
  type RuneshapeResolvedOverride,
  type SearchLadderResult,
  type SerializedRateLimitState,
  type TradeAuthStatus,
  type TradeDataBundle,
  type TradeHttpDebugEntry,
  type TradeIndexedOption,
  type TradeLeague,
  type TradePriceOption,
  type TradeRarityOption,
  type TradeSearchReadyInfo,
  type TradeSearchStatus,
  type UniquePricesSnapshot,
  type WellOfSoulsEvaluation,
  type WellOfSoulsOption,
} from '@poe2-pricecheck/core';
import { formatAmountNumber, formatShortCurrency } from '../utils/filter-state.js';
import { TauriCacheStorage } from '../adapters/tauri-cache.js';
import { TauriHttpTransport } from '../adapters/tauri-http.js';
import { BUNDLED_META_WEIGHTS } from './meta-weights-bundle.js';
import {
  checkLatestGithubRelease,
  type ReleaseCheckResult,
} from './update-checker.js';
import {
  DEFAULT_USER_SETTINGS,
  loadUserSettings,
  saveUserSettings,
  validateRemoteMetaWeightsUrl,
  type UserSettings,
} from './user-settings.js';

const RATE_LIMIT_CACHE_KEY = 'rate-limit-state';
export const META_WEIGHTS_REMOTE_CACHE_KEY = 'meta-weights-remote';
export const META_WEIGHTS_REMOTE_TTL_MS = 24 * 60 * 60 * 1000;

interface RemoteMetaWeightsCacheEntry {
  url: string;
  weights: MetaWeights;
}

export interface RateLimitSnapshot {
  searchUtilization: number;
  fetchUtilization: number;
  maxUtilization: number;
  cooldownMs: number;
  tiers?: ReturnType<TradeClient['getRateLimitStatus']>['tiers'];
  /** Passive Trade2 session authentication status (0 extra requests) */
  authStatus?: TradeAuthStatus;
  /** Timestamp (ms) when cooldownMs was sampled */
  capturedAtMs?: number;
  /** Timestamp (ms) of the latest active Trade2 HTTP hit / response */
  lastHttpAtMs?: number;
}

export interface ReadyEngineSnapshot {
  league: string;
  leagues: TradeLeague[];
  rates: CurrencyRatesSnapshot;
  staticData: TradeDataBundle['static'];
  statsCount: number;
  lastSyncedAt: number;
  settings: UserSettings;
  activeMetaWeights: MetaWeights;
  rateLimit: RateLimitSnapshot;
}

export interface InteractiveSearchParams {
  status?: TradeSearchStatus;
  priceOption?: TradePriceOption;
  indexed?: TradeIndexedOption;
  fuzzyPct?: number;
  rarityOption?: TradeRarityOption;
  overrides?: FilterOverride[];
  forceSearch?: boolean;
  maxRequiredLevel?: number | boolean;
  /** When `true`, strictly executes user-chosen filters with no Pass 2 mod relaxation */
  manualFilters?: boolean;
}

export interface SearchErrorInfo {
  title: string;
  detail: string;
  isRateLimit: boolean;
  retryAfterSeconds?: number;
}

export interface WellOptionPriceEstimate {
  status: 'idle' | 'loading' | 'done' | 'error';
  estimate?: PriceEstimate;
  estimatedExalted?: number;
  displayPrice?: string;
  deltaExalted?: number;
  deltaFormatted?: string;
  totalHits?: number;
  confidenceScore?: number;
  stale?: boolean;
  tradeUrl?: string;
  error?: string;
}

export interface EstimateWellOptionRequest {
  option: WellOfSoulsOption;
  baseItem: ParsedItem;
  baseRanking: ItemRankingResult;
  params: InteractiveSearchParams;
  baseEstimatedExalted?: number;
}

export interface RecombinatorComboEstimate {
  status: 'idle' | 'loading' | 'done' | 'error';
  estimate?: PriceEstimate;
  estimatedExalted?: number;
  displayPrice?: string;
  totalHits?: number;
  confidenceScore?: number;
  tradeUrl?: string;
  error?: string;
}

export interface EstimateRecombinatorComboRequest {
  itemA: ParsedItem;
  itemB: ParsedItem;
  evaluation: RecombinatorComboEvaluation;
  params?: {
    status?: TradeSearchStatus;
    priceOption?: TradePriceOption;
    indexed?: TradeIndexedOption;
    fuzzyPct?: number;
  };
}

export interface RecombinatorPairAnalysis {
  compatibility: RecombinatorCompatibility;
  pools: RecombinatorModPools;
  suggestions: RecombinatorSuggestion[];
}

export interface ProvisionalNinjaEstimate {
  amountExalted: number;
  displayPrice: string;
}

export interface PricecheckParsedInfo {
  item: ParsedItem;
  ranking: ItemRankingResult;
  mode: 'direct-currency' | 'trade-search';
  plannedFilters: AppliedFilterSummary[];
  searchParams: PricecheckOutcome['searchParams'];
  league: string;
  rates: CurrencyRatesSnapshot;
  staticData: TradeDataBundle['static'];
  provisionalEstimate?: ProvisionalNinjaEstimate;
}

export interface PricecheckProgressCallbacks {
  signal?: AbortSignal;
  /** Step 1 (< 15 ms, synchronous right after parsePoE2Item + rankItemMods) */
  onParsed?: (info: PricecheckParsedInfo) => void;
  /** Step 2 (~3.2 s, right after /api/trade2/search resolves before /fetch) */
  onSearchReady?: (info: TradeSearchReadyInfo) => void;
}

export interface PricecheckOutcome {
  item: ParsedItem;
  ranking: ItemRankingResult;
  ladder: SearchLadderResult;
  league: string;
  rates: CurrencyRatesSnapshot;
  staticData: TradeDataBundle['static'];
  estimate?: PriceEstimate;
  directEstimate?: DirectCurrencyEstimate;
  currencyAdvice?: CurrencyAdvice;
  searchError?: SearchErrorInfo;
  elapsedMs: number;
  searchParams: {
    status: TradeSearchStatus;
    priceOption: TradePriceOption;
    indexed: TradeIndexedOption;
    fuzzyPct: number;
    forceSearch: boolean;
    rarityOption?: TradeRarityOption;
  };
  rateLimit: RateLimitSnapshot;
}

function formatTradeSearchError(err: unknown, locale: CoreLocale = 'en'): SearchErrorInfo {
  const isFr = locale === 'fr';
  if (err instanceof RateLimitExceededError) {
    const secs = Math.max(1, Math.ceil(err.retryAfterMs / 1000));
    return {
      title: isFr ? `Limite Trade2 atteinte (${secs} s)` : `Trade2 rate limit reached (${secs}s)`,
      detail: isFr
        ? `Requête bloquée localement pour éviter un bannissement GGG (${err.policy}). Réessayez après le compte à rebours.`
        : `Request blocked locally to avoid a GGG ban (${err.policy}). Retry after the countdown.`,
      isRateLimit: true,
      retryAfterSeconds: secs,
    };
  }
  if (err instanceof TradeClientError) {
    const isRateLimit = err.status === 429;
    return {
      title: isRateLimit
        ? 'Rate-limit GGG (HTTP 429)'
        : isFr
          ? `Erreur API Trade2 (HTTP ${err.status ?? '?'})`
          : `Trade2 API Error (HTTP ${err.status ?? '?'})`,
      detail: err.message,
      isRateLimit,
    };
  }
  if (err instanceof Error) {
    return {
      title: isFr ? 'Erreur réseau Trade2' : 'Trade2 network error',
      detail: err.message,
      isRateLimit: false,
    };
  }
  return {
    title: isFr ? 'Erreur réseau Trade2' : 'Trade2 network error',
    detail: String(err),
    isRateLimit: false,
  };
}

function selectActiveLeague(leagues: TradeLeague[], preferredId?: string): string {
  if (preferredId) {
    const match = leagues.find((l) => l.id === preferredId);
    if (match) {
      return match.id;
    }
  }
  const preferred = leagues.find(
    (l) => !l.id.startsWith('HC ') && l.id !== 'Standard' && l.id !== 'Hardcore',
  );
  return preferred?.id ?? leagues[0]?.id ?? 'Standard';
}

function lookupProvisionalUniqueEstimate(
  item: ParsedItem,
  rates: CurrencyRatesSnapshot,
): ProvisionalNinjaEstimate | undefined {
  if (!item.isUnique) {
    return undefined;
  }
  const candidates = [item.name, item.typeLine]
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    .flatMap((raw) => {
      const lower = raw.trim().toLowerCase();
      const slug = lower
        .replace(/['’]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      return slug && slug !== lower ? [lower, slug] : [lower];
    });

  for (const key of candidates) {
    const val = rates.ratesInExalted[key];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      const best = toBestCurrency(val, rates);
      const displayPrice = `~${formatAmountNumber(best.rawAmount, best.currency)} ${formatShortCurrency(best.currency)}`;
      return { amountExalted: val, displayPrice };
    }
  }
  return undefined;
}

export interface ObservedLiveSpread {
  wantId: string;
  haveId: string;
  spreadPct: number;
  bestAskRaw: string;
  bestBidRaw?: string;
  bestAskHavePerWant: number;
  bestBidHavePerWant?: number;
  observedAt: number;
}

const LIVE_SPREAD_TTL_MS = 3 * 60 * 1000;

export class OverlayPricecheckService {
  private readonly transport = new TauriHttpTransport();
  private readonly cache = new TauriCacheStorage();
  private readonly rateLimiter = new RateLimitGuard({
    onResponseRecorded: () => {
      void this.persistRateLimitState();
    },
  });
  private readonly tradeLoader: TradeDataLoader;
  private readonly uniquePricesLoader: UniquePricesLoader;
  private readonly exchangeClient: CurrencyExchangeClient;
  private tradeClient: TradeClient;

  private tradeData: TradeDataBundle | null = null;
  private statMatcher: StatMatcher | null = null;
  private rates: CurrencyRatesSnapshot | null = null;
  private exchangeSnapshot: CurrencyExchangeSnapshot | null = null;
  private liveSpreads = new Map<string, ObservedLiveSpread>();
  private runeshapePriceCache = new Map<
    string,
    { unitExalted: number; tradeUrl?: string; fetchedAt: number }
  >();
  private activeLeague = 'Standard';
  private settings: UserSettings = { ...DEFAULT_USER_SETTINGS };
  private settingsLoaded = false;
  private initPromise: Promise<ReadyEngineSnapshot> | null = null;
  private rateLimitLoaded = false;
  private remoteMetaWeights: MetaWeights | null = null;
  private remoteMetaLoaded = false;
  private metaWeightsListeners = new Set<(weights: MetaWeights) => void>();
  private exchangeSnapshotListeners = new Set<(snap: CurrencyExchangeSnapshot | null) => void>();
  private manualActivityListeners = new Set<() => void>();
  private locale: CoreLocale = 'en';

  setLocale(locale: CoreLocale): void {
    this.locale = locale;
  }

  getLocale(): CoreLocale {
    return this.locale;
  }

  constructor() {
    this.tradeLoader = new TradeDataLoader({
      transport: this.transport,
      cache: this.cache,
      rateLimiter: this.rateLimiter,
    });
    this.uniquePricesLoader = new UniquePricesLoader({
      transport: this.transport,
      cache: this.cache,
    });
    this.exchangeClient = new CurrencyExchangeClient({
      transport: this.transport,
      cache: this.cache,
      onDiagnostic: (msg) => console.warn(msg),
      onHttpDebugLog: (entry) => this.appendTradeDebugLog(entry),
    });
    this.tradeClient = this.createTradeClient(undefined);
  }

  private appendTradeDebugLog(entry: TradeHttpDebugEntry): void {
    if (
      typeof window !== 'undefined' &&
      '__TAURI_INTERNALS__' in (window as unknown as Record<string, unknown>)
    ) {
      void import('@tauri-apps/api/core')
        .then(({ invoke }) =>
          invoke('trade_log_append', { line: JSON.stringify(entry) }),
        )
        .catch(() => {
          // Non-fatal diagnostic log failure
        });
    }
  }

  private createTradeClient(sessionCookie: string | undefined): TradeClient {
    const cleanSess = sanitizePoeSessId(sessionCookie);
    const opts: ConstructorParameters<typeof TradeClient>[0] = {
      transport: this.transport,
      rateLimiter: this.rateLimiter,
      onAuthExpired: ({ status, endpoint, message, headersSummary, bodyExcerpt }) => {
        console.warn(
          `[Trade2 Auth] POESESSID marked expired (HTTP ${status} on ${endpoint}: ${message})` +
            (headersSummary ? ` [${headersSummary}]` : '') +
            (bodyExcerpt ? ` body="${bodyExcerpt}"` : '') +
            ' — falling back to anonymous mode.',
        );
      },
      onSearchDiagnostic: (d) => {
        const acct = d.rateLimitAccountState
          ? ` acct=${d.rateLimitAccount ?? '-'} state=${d.rateLimitAccountState}`
          : '';
        console.info(
          `[Trade2 /search] mode=${d.mode} status=${d.status} ip=${d.rateLimitIp} state=${d.rateLimitIpState}${acct} total=${d.totalHits ?? '-'} waitMs=${d.waitMs}`,
        );
      },
      onHttpDebugLog: (entry) => this.appendTradeDebugLog(entry),
    };
    if (cleanSess) {
      opts.sessionCookie = cleanSess;
    }
    return new TradeClient(opts);
  }

  async clearSessionCookie(): Promise<{ settings: UserSettings; rateLimit: RateLimitSnapshot }> {
    await this.ensureSettingsLoaded();
    const next: UserSettings = { ...this.settings };
    delete next.poeSessId;
    const saved = await saveUserSettings(this.cache, next);
    this.settings = saved;
    this.tradeClient = this.createTradeClient(undefined);
    return {
      settings: saved,
      rateLimit: this.getRateLimitSnapshot(),
    };
  }

  getAuthStatus(): TradeAuthStatus {
    return this.tradeClient.getAuthStatus();
  }

  getSettings(): UserSettings {
    return this.settings;
  }

  getActiveMetaWeights(): MetaWeights {
    return this.settings.customMetaWeights ?? this.remoteMetaWeights ?? BUNDLED_META_WEIGHTS;
  }

  getActiveUniquePrices(): Promise<UniquePricesSnapshot> {
    return this.uniquePricesLoader.load(this.activeLeague);
  }

  async estimateRuneshapeEntryPrice(
    entry: RuneshapeParsedLine,
  ): Promise<{ result: RuneshapeResolvedOverride; rateLimit: RateLimitSnapshot }> {
    const cacheKey = `${this.activeLeague.toLowerCase()}::${entry.dedupeKey}`;
    const cached = this.runeshapePriceCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < 10 * 60 * 1000) {
      return {
        result: {
          unitExalted: cached.unitExalted,
          status: 'done',
          ...(cached.tradeUrl ? { tradeUrl: cached.tradeUrl } : {}),
        },
        rateLimit: this.getRateLimitSnapshot(),
      };
    }

    if (!this.tradeData || !this.rates) {
      await this.initialize(false);
    }
    const tradeData = this.tradeData;
    const rates = this.rates;
    if (!tradeData || !rates) {
      return {
        result: {
          unitExalted: 0,
          status: 'error',
          error:
            this.locale === 'fr'
              ? 'Les caches Trade2 ne sont pas encore initialisés.'
              : 'Trade2 caches are not initialized yet.',
        },
        rateLimit: this.getRateLimitSnapshot(),
      };
    }

    const isUncutGem = /^uncut\s+(skill|spirit|support)\s+gem$/i.test(entry.baseName.trim());
    const filters: Record<string, unknown> = {
      trade_filters: {
        filters: {
          price: { min: 0 },
        },
      },
    };
    if (isUncutGem && entry.level !== undefined) {
      filters['misc_filters'] = {
        filters: {
          gem_level: { min: entry.level, max: entry.level },
        },
      };
    }

    const queryBody: Record<string, unknown> = {
      status: { option: 'securable' },
      filters,
    };
    if (isUncutGem) {
      queryBody['type'] = entry.baseName;
    } else {
      queryBody['term'] = entry.baseName;
    }

    const payload = {
      query: queryBody,
      sort: { price: 'asc' },
    };

    try {
      const searchRes = await this.tradeClient.searchAndFetch(
        this.activeLeague,
        payload as Parameters<TradeClient['searchAndFetch']>[1],
        {
          debugSource: 'pricecheck',
          skip429Retry: true,
        },
      );

      const est = estimatePrice(searchRes.listings, rates, {
        status: 'securable',
        totalHits: searchRes.totalHits,
        ladderStep: 1,
        appliedFilters: [],
        staticData: tradeData.static,
        locale: this.locale,
      });

      if (!est.hasEstimate || est.estimatedExalted === undefined || est.estimatedExalted <= 0) {
        return {
          result: {
            unitExalted: 0,
            status: 'error',
            ...(searchRes.tradeUrl ? { tradeUrl: searchRes.tradeUrl } : {}),
            error:
              this.locale === 'fr'
                ? 'Aucune offre comparable trouvée.'
                : 'No comparable listing found.',
          },
          rateLimit: this.getRateLimitSnapshot(),
        };
      }

      this.runeshapePriceCache.set(cacheKey, {
        unitExalted: est.estimatedExalted,
        ...(searchRes.tradeUrl ? { tradeUrl: searchRes.tradeUrl } : {}),
        fetchedAt: Date.now(),
      });

      return {
        result: {
          unitExalted: est.estimatedExalted,
          status: 'done',
          ...(searchRes.tradeUrl ? { tradeUrl: searchRes.tradeUrl } : {}),
        },
        rateLimit: this.getRateLimitSnapshot(),
      };
    } catch (err) {
      const info = formatTradeSearchError(err, this.locale);
      return {
        result: {
          unitExalted: 0,
          status: 'error',
          error: info.title,
        },
        rateLimit: this.getRateLimitSnapshot(),
      };
    } finally {
      await this.persistRateLimitState();
    }
  }

  getStatMatcher(): StatMatcher | null {
    return this.statMatcher;
  }

  subscribeMetaWeightsChange(listener: (weights: MetaWeights) => void): () => void {
    this.metaWeightsListeners.add(listener);
    return () => {
      this.metaWeightsListeners.delete(listener);
    };
  }

  private notifyMetaWeightsChanged(): void {
    const active = this.getActiveMetaWeights();
    for (const listener of this.metaWeightsListeners) {
      listener(active);
    }
  }

  subscribeExchangeSnapshotChange(
    listener: (snap: CurrencyExchangeSnapshot | null) => void,
  ): () => void {
    this.exchangeSnapshotListeners.add(listener);
    return () => {
      this.exchangeSnapshotListeners.delete(listener);
    };
  }

  subscribeManualActivity(listener: () => void): () => void {
    this.manualActivityListeners.add(listener);
    return () => {
      this.manualActivityListeners.delete(listener);
    };
  }

  notifyManualActivity(): void {
    for (const listener of this.manualActivityListeners) {
      listener();
    }
  }

  async ensureSharedStashResources(): Promise<{
    tradeClient: TradeClient;
    rateLimiter: RateLimitGuard;
    statMatcher: StatMatcher;
    tradeData: TradeDataBundle;
    rates: CurrencyRatesSnapshot;
    uniquePrices: UniquePricesSnapshot;
    league: string;
    settings: UserSettings;
    metaWeights: MetaWeights;
    locale: CoreLocale;
    persistRateLimit: () => Promise<void>;
  }> {
    if (!this.tradeData || !this.statMatcher || !this.rates) {
      await this.initialize(false);
    }
    if (!this.tradeData || !this.statMatcher || !this.rates) {
      throw new Error(
        this.locale === 'fr'
          ? 'Les caches Trade2 ne sont pas encore initialisés.'
          : 'Trade2 caches are not initialized yet.',
      );
    }
    const uniquePrices = await this.uniquePricesLoader.load(this.activeLeague);
    return {
      tradeClient: this.tradeClient,
      rateLimiter: this.rateLimiter,
      statMatcher: this.statMatcher,
      tradeData: this.tradeData,
      rates: this.rates,
      uniquePrices,
      league: this.activeLeague,
      settings: this.settings,
      metaWeights: this.getActiveMetaWeights(),
      locale: this.locale,
      persistRateLimit: () => this.persistRateLimitState(),
    };
  }

  private notifyExchangeSnapshotChanged(): void {
    const active = this.getActiveExchangeSnapshot();
    for (const listener of this.exchangeSnapshotListeners) {
      listener(active);
    }
  }

  getRateLimitSnapshot(): RateLimitSnapshot {
    const status = this.tradeClient.getRateLimitStatus();
    const nowMs = Date.now();
    let lastHttpAtMs: number | undefined;
    const exported = this.rateLimiter.exportState();
    for (const policyState of Object.values(exported.policies)) {
      for (const tiers of Object.values(policyState.rules)) {
        for (const tier of tiers) {
          const latest = tier.hitTimestamps[tier.hitTimestamps.length - 1];
          if (latest !== undefined && (lastHttpAtMs === undefined || latest > lastHttpAtMs)) {
            lastHttpAtMs = latest;
          }
        }
      }
    }
    return {
      ...status,
      authStatus: this.tradeClient.getAuthStatus(),
      capturedAtMs: nowMs,
      ...(lastHttpAtMs !== undefined ? { lastHttpAtMs } : {}),
    };
  }

  private async loadRemoteMetaWeightsCacheAndMaybeSync(forceBackground = false): Promise<void> {
    const configuredUrl = this.settings.remoteMetaWeightsUrl?.trim();

    if (!this.remoteMetaLoaded) {
      this.remoteMetaLoaded = true;
      try {
        const entry = await this.cache.get<RemoteMetaWeightsCacheEntry>(META_WEIGHTS_REMOTE_CACHE_KEY);
        if (entry?.data) {
          const validated = validateMetaWeights(entry.data.weights);
          if (validated.ok && (!configuredUrl || entry.data.url === configuredUrl)) {
            this.remoteMetaWeights = validated.weights;
          }
        }
      } catch {
        // Ignore corrupted remote cache and fall back cleanly
      }
    }

    if (!configuredUrl) {
      if (this.remoteMetaWeights !== null) {
        this.remoteMetaWeights = null;
        this.notifyMetaWeightsChanged();
      }
      return;
    }

    let needsRefresh = forceBackground;
    if (!needsRefresh) {
      try {
        const entry = await this.cache.get<RemoteMetaWeightsCacheEntry>(META_WEIGHTS_REMOTE_CACHE_KEY);
        if (
          !entry?.data ||
          entry.data.url !== configuredUrl ||
          Date.now() - entry.fetchedAt > META_WEIGHTS_REMOTE_TTL_MS
        ) {
          needsRefresh = true;
        } else {
          const validated = validateMetaWeights(entry.data.weights);
          if (!validated.ok) {
            needsRefresh = true;
          }
        }
      } catch {
        needsRefresh = true;
      }
    }

    if (needsRefresh) {
      void this.refreshRemoteMetaWeights(configuredUrl).catch(() => {
        // Silent background fallback to cached weights or DEFAULT_META_WEIGHTS
      });
    }
  }

  async refreshRemoteMetaWeights(
    rawUrl: string,
  ): Promise<{ ok: true; weights: MetaWeights } | { ok: false; error: string }> {
    const urlCheck = validateRemoteMetaWeightsUrl(rawUrl);
    if (!urlCheck.ok) {
      return urlCheck;
    }

    try {
      const response = await this.transport.request({
        method: 'GET',
        url: urlCheck.url,
        headers: { accept: 'application/json' },
        timeoutMs: 12_000,
      });

      if (response.status < 200 || response.status >= 300) {
        return {
          ok: false,
          error:
            this.locale === 'fr'
              ? `Échec du téléchargement (HTTP ${response.status}).`
              : `Download failed (HTTP ${response.status}).`,
        };
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(response.body);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
          ok: false,
          error:
            this.locale === 'fr'
              ? `JSON distant invalide : ${msg}`
              : `Invalid remote JSON: ${msg}`,
        };
      }

      const validated = validateMetaWeights(parsed);
      if (!validated.ok) {
        return { ok: false, error: validated.error };
      }

      this.remoteMetaWeights = validated.weights;
      this.remoteMetaLoaded = true;
      await this.cache.set<RemoteMetaWeightsCacheEntry>(META_WEIGHTS_REMOTE_CACHE_KEY, {
        data: {
          url: urlCheck.url,
          weights: validated.weights,
        },
        fetchedAt: Date.now(),
      });
      this.notifyMetaWeightsChanged();
      return { ok: true, weights: validated.weights };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  private async ensureSettingsLoaded(): Promise<UserSettings> {
    if (!this.settingsLoaded) {
      this.settingsLoaded = true;
      this.settings = await loadUserSettings(this.cache);
      this.tradeClient = this.createTradeClient(this.settings.poeSessId);
    }
    return this.settings;
  }

  private async loadRateLimitStateOnce(): Promise<void> {
    if (this.rateLimitLoaded) {
      return;
    }
    this.rateLimitLoaded = true;
    try {
      const entry = await this.cache.get<SerializedRateLimitState>(RATE_LIMIT_CACHE_KEY);
      if (entry?.data) {
        this.rateLimiter.importState(entry.data);
      }
    } catch {
      // Ignore corrupted state and start with clean rate-limit buckets.
    }
  }

  private async persistRateLimitState(): Promise<void> {
    try {
      await this.cache.set<SerializedRateLimitState>(RATE_LIMIT_CACHE_KEY, {
        data: this.rateLimiter.exportState(),
        fetchedAt: Date.now(),
      });
    } catch {
      // Best-effort persistence.
    }
  }

  private async loadRatesForLeague(
    league: string,
    bundle: TradeDataBundle,
    forceRefresh: boolean,
  ): Promise<CurrencyRatesSnapshot> {
    const ratesLoader = new CurrencyRatesLoader({
      transport: this.transport,
      cache: this.cache,
      rateLimiter: this.rateLimiter,
      staticData: bundle.static,
    });

    let rates = await ratesLoader.loadRates(league, {
      forceRefresh,
      staticData: bundle.static,
    });

    if (
      !forceRefresh &&
      rates.source === 'cache' &&
      (Object.keys(rates.ratesInExalted).length <= 3 || !rates.sparklines || !rates.exchangeCatalog)
    ) {
      rates = await ratesLoader.loadRates(league, {
        forceRefresh: true,
        staticData: bundle.static,
      });
    }

    return rates;
  }

  private refreshExchangeSnapshotInBackground(
    league: string,
    staticData: TradeDataBundle['static'],
    forceRefresh: boolean,
  ): void {
    const exchangeCatalog = this.rates?.exchangeCatalog;
    void this.exchangeClient
      .loadSnapshot(league, {
        forceRefresh,
        staticData,
        ...(exchangeCatalog ? { exchangeCatalog } : {}),
      })
      .then((snap) => {
        if (this.activeLeague === league) {
          this.exchangeSnapshot = snap;
          this.notifyExchangeSnapshotChanged();
        }
      })
      .catch(() => {
        // Graceful fallback to poe.ninja alone
      });
  }

  async loadSettingsOnly(): Promise<UserSettings> {
    return this.ensureSettingsLoaded();
  }

  async refreshCachesIfStale(): Promise<ReadyEngineSnapshot> {
    if (!this.initPromise || !this.tradeData) {
      return this.initialize(false);
    }

    await this.ensureSettingsLoaded();
    await this.loadRemoteMetaWeightsCacheAndMaybeSync(false);
    const rates = await this.loadRatesForLeague(this.activeLeague, this.tradeData, false);
    this.rates = rates;
    this.refreshExchangeSnapshotInBackground(this.activeLeague, this.tradeData.static, false);

    const statsCount = this.tradeData.stats.reduce((sum, cat) => sum + cat.entries.length, 0);
    return {
      league: this.activeLeague,
      leagues: this.tradeData.leagues,
      rates,
      staticData: this.tradeData.static,
      statsCount,
      lastSyncedAt: Date.now(),
      settings: this.settings,
      activeMetaWeights: this.getActiveMetaWeights(),
      rateLimit: this.getRateLimitSnapshot(),
    };
  }

  async initialize(forceRefresh = false): Promise<ReadyEngineSnapshot> {
    if (!forceRefresh && this.initPromise) {
      return this.initPromise;
    }

    const run = async (): Promise<ReadyEngineSnapshot> => {
      await this.ensureSettingsLoaded();
      await this.loadRateLimitStateOnce();
      await this.loadRemoteMetaWeightsCacheAndMaybeSync(forceRefresh);
      try {
        const tradeRes = await this.tradeLoader.loadAll({ forceRefresh });
        const bundle = tradeRes.data;
        const activeLeague = selectActiveLeague(bundle.leagues, this.settings.league);
        const rates = await this.loadRatesForLeague(activeLeague, bundle, forceRefresh);

        this.tradeData = bundle;
        this.statMatcher = new StatMatcher(bundle.stats);
        this.activeLeague = activeLeague;
        this.rates = rates;
        this.refreshExchangeSnapshotInBackground(activeLeague, bundle.static, forceRefresh);

        const statsCount = bundle.stats.reduce((sum, cat) => sum + cat.entries.length, 0);
        return {
          league: activeLeague,
          leagues: bundle.leagues,
          rates,
          staticData: bundle.static,
          statsCount,
          lastSyncedAt: Date.now(),
          settings: this.settings,
          activeMetaWeights: this.getActiveMetaWeights(),
          rateLimit: this.getRateLimitSnapshot(),
        };
      } finally {
        await this.persistRateLimitState();
      }
    };

    const promise = run();
    this.initPromise = promise;
    try {
      return await promise;
    } catch (err) {
      if (this.initPromise === promise) {
        this.initPromise = null;
      }
      throw err;
    }
  }

  async updateSettings(
    next: UserSettings,
  ): Promise<{ settings: UserSettings; snapshot?: ReadyEngineSnapshot }> {
    const prevSess = this.settings.poeSessId;
    const prevLeague = this.activeLeague;
    const prevRemoteUrl = this.settings.remoteMetaWeightsUrl;

    const saved = await saveUserSettings(this.cache, next);
    this.settings = saved;
    this.settingsLoaded = true;

    if (saved.poeSessId !== prevSess) {
      this.tradeClient = this.createTradeClient(saved.poeSessId);
    }

    if (saved.remoteMetaWeightsUrl !== prevRemoteUrl) {
      await this.loadRemoteMetaWeightsCacheAndMaybeSync(Boolean(saved.remoteMetaWeightsUrl));
    }
    this.notifyMetaWeightsChanged();

    if (this.tradeData) {
      const targetLeague = selectActiveLeague(this.tradeData.leagues, saved.league);
      if (targetLeague !== prevLeague || !this.rates) {
        this.tradeClient.clearSearchCache();
        const rates = await this.loadRatesForLeague(targetLeague, this.tradeData, false);
        this.activeLeague = targetLeague;
        this.rates = rates;
        this.refreshExchangeSnapshotInBackground(targetLeague, this.tradeData.static, false);
      }

      const statsCount = this.tradeData.stats.reduce((sum, cat) => sum + cat.entries.length, 0);
      return {
        settings: saved,
        snapshot: {
          league: this.activeLeague,
          leagues: this.tradeData.leagues,
          rates: this.rates,
          staticData: this.tradeData.static,
          statsCount,
          lastSyncedAt: Date.now(),
          settings: saved,
          activeMetaWeights: this.getActiveMetaWeights(),
          rateLimit: this.getRateLimitSnapshot(),
        },
      };
    }

    return { settings: saved };
  }

  async markOnboardingCompleted(launchWithWindows?: boolean): Promise<UserSettings> {
    await this.ensureSettingsLoaded();
    const nextLaunch =
      launchWithWindows !== undefined ? launchWithWindows : this.settings.launchWithWindows;
    if (
      this.settings.hasCompletedOnboarding &&
      nextLaunch === this.settings.launchWithWindows
    ) {
      return this.settings;
    }
    const next: UserSettings = {
      ...this.settings,
      hasCompletedOnboarding: true,
    };
    if (nextLaunch !== undefined) {
      next.launchWithWindows = nextLaunch;
    }
    const saved = await saveUserSettings(this.cache, next);
    this.settings = saved;
    return saved;
  }

  async setLaunchWithWindows(enabled: boolean): Promise<UserSettings> {
    await this.ensureSettingsLoaded();
    const saved = await saveUserSettings(this.cache, {
      ...this.settings,
      launchWithWindows: enabled,
    });
    this.settings = saved;
    return saved;
  }

  async setPinnedPreference(pinned: boolean): Promise<UserSettings> {
    await this.ensureSettingsLoaded();
    const saved = await saveUserSettings(this.cache, {
      ...this.settings,
      isPinned: pinned,
    });
    this.settings = saved;
    return saved;
  }

  async dismissUpdateVersion(version: string): Promise<UserSettings> {
    await this.ensureSettingsLoaded();
    const trimmed = version.trim();
    const saved = await saveUserSettings(this.cache, {
      ...this.settings,
      dismissedUpdateVersion: trimmed,
    });
    this.settings = saved;
    return saved;
  }

  async flushPendingSettings(): Promise<void> {
    try {
      await this.ensureSettingsLoaded();
      await saveUserSettings(this.cache, this.settings);
    } catch {
      // Best-effort flush before relaunch
    }
  }

  async checkForUpdates(
    currentVersion: string,
    options?: { forceRefresh?: boolean; bypassTtl?: boolean; ttlMs?: number },
  ): Promise<ReleaseCheckResult | null> {
    await this.ensureSettingsLoaded();
    return checkLatestGithubRelease({
      currentVersion,
      ...(this.settings.remoteMetaWeightsUrl !== undefined
        ? { configuredMetaUrl: this.settings.remoteMetaWeightsUrl }
        : {}),
      transport: this.transport,
      cache: this.cache,
      ...(options?.forceRefresh !== undefined ? { forceRefresh: options.forceRefresh } : {}),
      ...(options?.bypassTtl !== undefined ? { bypassTtl: options.bypassTtl } : {}),
      ...(options?.ttlMs !== undefined ? { ttlMs: options.ttlMs } : {}),
    });
  }

  getActiveRates(): CurrencyRatesSnapshot | null {
    return this.rates;
  }

  getActiveExchangeSnapshot(): CurrencyExchangeSnapshot | null {
    if (this.exchangeSnapshot && this.exchangeSnapshot.league === this.activeLeague) {
      return this.exchangeSnapshot;
    }
    return this.exchangeClient.getCachedSnapshot(this.activeLeague) ?? null;
  }

  getActiveStaticData(): TradeDataBundle['static'] | null {
    return this.tradeData?.static ?? null;
  }

  async lookupCurrencyById(
    nameOrId: string,
    stackSize = 1,
    categoryHint?: string,
  ): Promise<PricecheckOutcome | null> {
    if (!this.tradeData || !this.rates) {
      await this.initialize(false);
    }
    const tradeData = this.tradeData;
    const rates = this.rates;
    if (!tradeData || !rates) {
      return null;
    }

    const entry =
      rates.exchangeCatalog?.[nameOrId.trim().toLowerCase()] ??
      Object.values(rates.exchangeCatalog ?? {}).find(
        (e) =>
          e.id.toLowerCase() === nameOrId.trim().toLowerCase() ||
          e.name.toLowerCase() === nameOrId.trim().toLowerCase(),
      );
    const displayName = entry?.name ?? nameOrId.trim();
    const isGem = (entry?.category ?? categoryHint) === 'UncutGems' || /uncut/i.test(displayName);
    const itemClass = isGem
      ? 'Skill Gems'
      : (entry?.category ?? categoryHint) === 'Ritual'
        ? 'Omen'
        : 'Stackable Currency';
    const syntheticRaw = `Item Class: ${itemClass}
Rarity: Currency
${displayName}
--------
Stack Size: ${Math.max(1, Math.round(stackSize))}/10`;

    const item = parsePoE2Item(syntheticRaw, this.statMatcher ?? new StatMatcher([]));
    const ranking = this.rerankItem(item);
    const activeExchangeSnap =
      this.exchangeSnapshot && this.exchangeSnapshot.league === this.activeLeague
        ? this.exchangeSnapshot
        : this.exchangeClient.getCachedSnapshot(this.activeLeague);
    const currencyAdvice = analyzeCurrencyItem(item, rates, {
      ...(activeExchangeSnap ? { exchangeSnapshot: activeExchangeSnap } : {}),
      staticData: tradeData.static,
      stackSizeOverride: Math.max(1, Math.round(stackSize)),
      locale: this.locale,
    });
    if (!currencyAdvice) {
      return null;
    }
    const directEstimate = estimateDirectCurrencyPrice(
      item,
      rates,
      tradeData.static,
      this.locale,
    );
    return {
      item,
      ranking,
      ladder: {
        mode: 'direct-currency',
        status: this.settings.defaultStatus,
        listings: [],
        totalHits: 0,
        ladderStep: 1,
        appliedFilters: [],
      },
      league: this.activeLeague,
      rates,
      staticData: tradeData.static,
      directEstimate,
      currencyAdvice,
      elapsedMs: 1,
      searchParams: {
        status: this.settings.defaultStatus,
        priceOption: this.settings.defaultPriceOption,
        indexed: this.settings.defaultIndexed,
        fuzzyPct: this.settings.defaultFuzzyPct,
        forceSearch: false,
      },
      rateLimit: this.getRateLimitSnapshot(),
    };
  }

  private buildLiveSpreadKey(idA: string, idB: string): string {
    const a = resolveCanonicalExchangeId(idA);
    const b = resolveCanonicalExchangeId(idB);
    return a <= b ? `${a}|${b}` : `${b}|${a}`;
  }

  private resolveReferenceHavePerWant(wantId: string, haveId: string): number | undefined {
    const rates = this.rates;
    if (!rates) return undefined;
    const wKey = resolveCanonicalExchangeId(wantId);
    const hKey = resolveCanonicalExchangeId(haveId);
    const lookup = (k: string, raw: string): number | undefined => {
      if (k === 'exalted') return 1;
      if (k === 'chaos') return rates.chaosInExalted > 0 ? rates.chaosInExalted : undefined;
      if (k === 'divine') return rates.divineInExalted > 0 ? rates.divineInExalted : undefined;
      return rates.exchangeCatalog?.[k]?.valueInExalted ?? rates.ratesInExalted[k] ?? rates.ratesInExalted[raw];
    };
    const wEx = lookup(wKey, wantId);
    const hEx = lookup(hKey, haveId);
    if (wEx && hEx && wEx > 0 && hEx > 0) {
      return wEx / hEx;
    }
    return undefined;
  }

  recordLiveSpread(orderbook: ParsedExchangeOrderbook, spreadPct: number | null): void {
    const wantId = orderbook.wantCurrency?.id;
    const haveId = orderbook.haveCurrency?.id;
    const bestAsk = orderbook.available[0];
    if (!wantId || !haveId || !bestAsk || spreadPct === null || !Number.isFinite(spreadPct)) {
      return;
    }
    const bestBid = orderbook.competing[0];
    const refRate = this.resolveReferenceHavePerWant(wantId, haveId);
    if (
      !isLiveOrderbookSpreadPlausible(
        bestAsk.havePerWant,
        bestBid?.havePerWant,
        refRate,
      )
    ) {
      return;
    }
    const entry: ObservedLiveSpread = {
      wantId: resolveCanonicalExchangeId(wantId),
      haveId: resolveCanonicalExchangeId(haveId),
      spreadPct,
      bestAskRaw: bestAsk.rawRatio,
      bestAskHavePerWant: bestAsk.havePerWant,
      observedAt: Date.now(),
    };
    if (bestBid) {
      entry.bestBidRaw = bestBid.rawRatio;
      entry.bestBidHavePerWant = bestBid.havePerWant;
    }
    this.liveSpreads.set(this.buildLiveSpreadKey(wantId, haveId), entry);
  }

  getLiveSpreadForPair(idA: string, idB: string, nowMs = Date.now()): ObservedLiveSpread | null {
    const key = this.buildLiveSpreadKey(idA, idB);
    const entry = this.liveSpreads.get(key);
    if (!entry) return null;
    if (nowMs - entry.observedAt > LIVE_SPREAD_TTL_MS) {
      this.liveSpreads.delete(key);
      return null;
    }
    return entry;
  }

  getFreshLiveSpreads(nowMs = Date.now()): ObservedLiveSpread[] {
    const out: ObservedLiveSpread[] = [];
    for (const [key, entry] of this.liveSpreads.entries()) {
      if (nowMs - entry.observedAt > LIVE_SPREAD_TTL_MS) {
        this.liveSpreads.delete(key);
      } else {
        out.push(entry);
      }
    }
    return out;
  }

  async parseOrderbookFromOcr(
    ocrCapture?: CursorOcrPayload,
  ): Promise<ParsedExchangeOrderbook | null> {
    if (!ocrCapture || ocrCapture.lines.length === 0) {
      return null;
    }
    if (!this.tradeData || !this.rates) {
      await this.initialize(false);
    }
    const parsed = parseExchangeOrderbookFromOcr(
      ocrCapture,
      this.rates ?? undefined,
      this.tradeData?.static,
    );
    if (!parsed || (parsed.available.length === 0 && parsed.competing.length === 0)) {
      return null;
    }
    return parsed;
  }

  async lookupCurrencyFromOcr(
    ocrText: string,
    ocrCapture?: CursorOcrPayload,
  ): Promise<PricecheckOutcome | null> {
    if (!ocrText.trim() && !(ocrCapture && ocrCapture.lines.length > 0)) {
      return null;
    }
    if (!this.tradeData || !this.rates) {
      await this.initialize(false);
    }
    const tradeData = this.tradeData;
    const rates = this.rates;
    if (!tradeData || !rates) {
      return null;
    }
    const match =
      ocrCapture && ocrCapture.lines.length > 0
        ? matchCurrencyFromOcrLines(ocrCapture, rates, tradeData.static)
        : matchCurrencyFromOcrText(ocrText, rates, tradeData.static);
    if (!match || match.confidence < 0.82) {
      console.debug('[CurrencyOCR] No confident match:', { ocrText, ocrCapture, match });
      return null;
    }
    console.debug('[CurrencyOCR] Matched:', match);
    return this.lookupCurrencyById(match.name, 1, match.category);
  }

  rerankItem(item: ParsedItem): ItemRankingResult {
    return rankItemMods(item, { metaWeights: this.getActiveMetaWeights() });
  }

  evaluateWellOfSouls(item: ParsedItem, rawLines: string[]): WellOfSoulsEvaluation | null {
    if (!this.statMatcher) {
      return null;
    }
    return evaluateWellOfSoulsOptions(
      item,
      rawLines,
      this.statMatcher,
      this.getActiveMetaWeights(),
      this.locale,
    );
  }

  async estimateWellOptionPrice(
    request: EstimateWellOptionRequest,
  ): Promise<{ result: WellOptionPriceEstimate; rateLimit: RateLimitSnapshot }> {
    if (!this.tradeData || !this.statMatcher || !this.rates) {
      await this.initialize(false);
    }

    const tradeData = this.tradeData;
    const rates = this.rates;
    if (!tradeData || !rates) {
      throw new Error(
        this.locale === 'fr'
          ? 'Les caches Trade2 ne sont pas encore initialisés.'
          : 'Trade2 caches are not initialized yet.',
      );
    }

    const { option, baseItem, baseRanking, params, baseEstimatedExalted } = request;
    const status: TradeSearchStatus = params.status ?? this.settings.defaultStatus;
    const priceOption: TradePriceOption = params.priceOption ?? this.settings.defaultPriceOption;
    const indexed: TradeIndexedOption = params.indexed ?? this.settings.defaultIndexed;
    const fuzzyPct = params.fuzzyPct ?? this.settings.defaultFuzzyPct;

    const simulatedOverrides = params.overrides
      ? buildWellSimulatedOverrides({
          baseItem,
          baseRanking,
          option,
          baseOverrides: params.overrides,
          baseFuzzyPct: fuzzyPct,
        })
      : undefined;

    const queryOptions: BuildTradeQueryOptions = {
      status,
      priceOption,
      indexed,
      fuzzyPct,
      tradeStats: tradeData.stats,
      tradeItems: tradeData.items,
      ...(simulatedOverrides !== undefined ? { overrides: simulatedOverrides } : {}),
      ...(params.rarityOption !== undefined ? { rarityOption: params.rarityOption } : {}),
      ...(params.maxRequiredLevel !== undefined ? { maxRequiredLevel: params.maxRequiredLevel } : {}),
    };

    try {
      // Strictly 1 Trade2 pass (no Pass 2 relaxation fallback) to preserve quota
      const ladder = await runSearchLadder({
        item: option.simulatedItem,
        ranking: option.simulatedRanking,
        league: this.activeLeague,
        client: this.tradeClient,
        queryOptions,
        allowPass2: false,
        locale: this.locale,
      });

      const estimate = estimatePrice(ladder.listings, rates, {
        item: option.simulatedItem,
        status: ladder.status,
        totalHits: ladder.totalHits,
        ladderStep: ladder.ladderStep,
        appliedFilters: ladder.appliedFilters,
        ranking: option.simulatedRanking,
        staticData: tradeData.static,
        locale: this.locale,
      });

      let displayPrice = this.locale === 'fr' ? 'Aucun comparable' : 'No comparable';
      if (estimate.hasEstimate && estimate.estimated) {
        const raw = estimate.estimated.rawAmount ?? estimate.estimated.amount;
        displayPrice = `${formatAmountNumber(raw, estimate.estimated.currency)} ${formatShortCurrency(estimate.estimated.currency)}`;
      } else if (estimate.nativeFloorPrice) {
        displayPrice = `${formatAmountNumber(estimate.nativeFloorPrice.amount, estimate.nativeFloorPrice.currency)} ${formatShortCurrency(estimate.nativeFloorPrice.currency)}`;
      }

      let deltaExalted: number | undefined;
      let deltaFormatted: string | undefined;
      if (
        estimate.hasEstimate &&
        estimate.estimatedExalted !== undefined &&
        baseEstimatedExalted !== undefined &&
        Number.isFinite(baseEstimatedExalted)
      ) {
        deltaExalted = estimate.estimatedExalted - baseEstimatedExalted;
        const absDelta = Math.abs(deltaExalted);
        const sign = deltaExalted >= 0 ? '+' : '-';
        if (absDelta < 0.05) {
          deltaFormatted = '(=)';
        } else {
          deltaFormatted = `(${sign}${formatAmountNumber(absDelta, 'exalted')} ex)`;
        }
      }

      const result: WellOptionPriceEstimate = {
        status: 'done',
        estimate,
        displayPrice,
        totalHits: ladder.totalHits,
        confidenceScore: estimate.confidence.score,
        stale: false,
        ...(estimate.estimatedExalted !== undefined
          ? { estimatedExalted: estimate.estimatedExalted }
          : {}),
        ...(deltaExalted !== undefined ? { deltaExalted } : {}),
        ...(deltaFormatted !== undefined ? { deltaFormatted } : {}),
        ...(ladder.tradeUrl ? { tradeUrl: ladder.tradeUrl } : {}),
      };

      return { result, rateLimit: this.getRateLimitSnapshot() };
    } catch (err) {
      const info = formatTradeSearchError(err, this.locale);
      return {
        result: {
          status: 'error',
          error: info.title,
        },
        rateLimit: this.getRateLimitSnapshot(),
      };
    } finally {
      await this.persistRateLimitState();
    }
  }

  analyzeRecombinatorPair(itemA: ParsedItem, itemB: ParsedItem): RecombinatorPairAnalysis {
    const matcher = this.statMatcher ?? new StatMatcher([]);
    const metaWeights = this.getActiveMetaWeights();
    const compatibility = checkRecombinatorCompatibility(
      itemA,
      itemB,
      this.tradeData?.items,
    );
    const pools = extractRecombinatorModPools(itemA, itemB, metaWeights);
    const suggestions = compatibility.compatible
      ? suggestRecombinatorCombos(itemA, itemB, matcher, metaWeights, 3, this.locale)
      : [];
    return {
      compatibility,
      pools,
      suggestions,
    };
  }

  evaluateRecombinatorSelection(
    itemA: ParsedItem,
    itemB: ParsedItem,
    selectedFromA: readonly RecombinatorPoolMod[],
    selectedFromB: readonly RecombinatorPoolMod[],
  ): RecombinatorComboEvaluation {
    const matcher = this.statMatcher ?? new StatMatcher([]);
    return evaluateRecombinatorCombo(
      itemA,
      itemB,
      selectedFromA,
      selectedFromB,
      matcher,
      this.getActiveMetaWeights(),
      this.locale,
    );
  }

  async estimateRecombinatorComboPrice(
    request: EstimateRecombinatorComboRequest,
  ): Promise<{ result: RecombinatorComboEstimate; rateLimit: RateLimitSnapshot }> {
    if (!this.tradeData || !this.statMatcher || !this.rates) {
      await this.initialize(false);
    }

    const tradeData = this.tradeData;
    const rates = this.rates;
    if (!tradeData || !rates) {
      throw new Error(
        this.locale === 'fr'
          ? 'Les caches Trade2 ne sont pas encore initialisés.'
          : 'Trade2 caches are not initialized yet.',
      );
    }

    const { itemA, itemB, evaluation, params } = request;
    const status: TradeSearchStatus = params?.status ?? this.settings.defaultStatus;
    const priceOption: TradePriceOption = params?.priceOption ?? this.settings.defaultPriceOption;
    const indexed: TradeIndexedOption = params?.indexed ?? this.settings.defaultIndexed;
    const fuzzyPct = params?.fuzzyPct ?? 0.10;

    const { simulatedItem, simulatedRanking, queryOptions } = buildRecombinatorTradeQueryOptions(
      itemA,
      itemB,
      evaluation,
      {
        status,
        priceOption,
        indexed,
        fuzzyPct,
        tradeStats: tradeData.stats,
        tradeItems: tradeData.items,
      },
    );

    try {
      // Strictly 1 Trade2 pass (no Pass 2 fallback) to preserve quota
      const ladder = await runSearchLadder({
        item: simulatedItem,
        ranking: simulatedRanking,
        league: this.activeLeague,
        client: this.tradeClient,
        queryOptions,
        allowPass2: false,
        locale: this.locale,
      });

      const estimate = estimatePrice(ladder.listings, rates, {
        item: simulatedItem,
        status: ladder.status,
        totalHits: ladder.totalHits,
        ladderStep: ladder.ladderStep,
        appliedFilters: ladder.appliedFilters,
        ranking: simulatedRanking,
        staticData: tradeData.static,
        locale: this.locale,
      });

      let displayPrice = this.locale === 'fr' ? 'Aucun comparable' : 'No comparable';
      if (estimate.hasEstimate && estimate.estimated) {
        const raw = estimate.estimated.rawAmount ?? estimate.estimated.amount;
        displayPrice = `~${formatAmountNumber(raw, estimate.estimated.currency)} ${formatShortCurrency(estimate.estimated.currency)}`;
      } else if (estimate.nativeFloorPrice) {
        displayPrice = `~${formatAmountNumber(estimate.nativeFloorPrice.amount, estimate.nativeFloorPrice.currency)} ${formatShortCurrency(estimate.nativeFloorPrice.currency)}`;
      }

      const result: RecombinatorComboEstimate = {
        status: 'done',
        estimate,
        displayPrice,
        totalHits: ladder.totalHits,
        confidenceScore: estimate.confidence.score,
        ...(estimate.estimatedExalted !== undefined
          ? { estimatedExalted: estimate.estimatedExalted }
          : {}),
        ...(ladder.tradeUrl ? { tradeUrl: ladder.tradeUrl } : {}),
      };

      return { result, rateLimit: this.getRateLimitSnapshot() };
    } catch (err) {
      const info = formatTradeSearchError(err, this.locale);
      return {
        result: {
          status: 'error',
          error: info.title,
        },
        rateLimit: this.getRateLimitSnapshot(),
      };
    } finally {
      await this.persistRateLimitState();
    }
  }

  async loadMoreListings(
    outcome: PricecheckOutcome,
    signal?: AbortSignal,
  ): Promise<PricecheckOutcome | null> {
    const queryId = outcome.ladder.queryId;
    const remainingIds = outcome.ladder.remainingResultIds;
    if (!queryId || !remainingIds || remainingIds.length === 0) {
      return null;
    }

    try {
      const more = await this.tradeClient.fetchMore(
        queryId,
        remainingIds,
        outcome.ladder.status,
        signal ? { signal } : {},
      );
      const mergedListings = [...outcome.ladder.listings, ...more.listings];
      const nextLadder: SearchLadderResult = {
        ...outcome.ladder,
        listings: mergedListings,
        remainingResultIds: more.remainingResultIds,
      };
      const nextEstimate = estimatePrice(mergedListings, outcome.rates, {
        item: outcome.item,
        status: nextLadder.status,
        totalHits: nextLadder.totalHits,
        ladderStep: nextLadder.ladderStep,
        appliedFilters: nextLadder.appliedFilters,
        ranking: outcome.ranking,
        staticData: outcome.staticData,
        locale: this.locale,
      });

      return {
        ...outcome,
        ladder: nextLadder,
        estimate: nextEstimate,
        rateLimit: this.getRateLimitSnapshot(),
      };
    } finally {
      await this.persistRateLimitState();
    }
  }

  async priceItem(
    rawText: string,
    params: InteractiveSearchParams = {},
    callbacks?: PricecheckProgressCallbacks,
  ): Promise<PricecheckOutcome> {
    throwIfAborted(callbacks?.signal);
    if (!this.tradeData || !this.statMatcher || !this.rates) {
      await this.initialize(false);
    }
    throwIfAborted(callbacks?.signal);

    const statMatcher = this.statMatcher;
    if (!statMatcher) {
      throw new Error(
        this.locale === 'fr'
          ? 'Les caches Trade2 ne sont pas encore initialisés.'
          : 'Trade2 caches are not initialized yet.',
      );
    }

    const item = parsePoE2Item(rawText, statMatcher);
    const ranking = this.rerankItem(item);
    return this.repriceItem(item, ranking, params, callbacks);
  }

  async repriceItem(
    item: ParsedItem,
    ranking: ItemRankingResult,
    params: InteractiveSearchParams = {},
    callbacks?: PricecheckProgressCallbacks,
  ): Promise<PricecheckOutcome> {
    this.notifyManualActivity();
    const startedAt = performance.now();
    throwIfAborted(callbacks?.signal);

    if (!this.tradeData || !this.statMatcher || !this.rates) {
      await this.initialize(false);
    }
    throwIfAborted(callbacks?.signal);

    const tradeData = this.tradeData;
    const rates = this.rates;
    if (!tradeData || !rates) {
      throw new Error(
        this.locale === 'fr'
          ? 'Les caches Trade2 ne sont pas encore initialisés.'
          : 'Trade2 caches are not initialized yet.',
      );
    }

    const status: TradeSearchStatus = params.status ?? this.settings.defaultStatus;
    const priceOption: TradePriceOption = params.priceOption ?? this.settings.defaultPriceOption;
    const indexed: TradeIndexedOption = params.indexed ?? this.settings.defaultIndexed;
    const fuzzyPct = params.fuzzyPct ?? this.settings.defaultFuzzyPct;
    const forceSearch = params.forceSearch ?? false;

    const queryOptions: BuildTradeQueryOptions = {
      status,
      priceOption,
      indexed,
      fuzzyPct,
      forceSearch,
      tradeStats: tradeData.stats,
      tradeItems: tradeData.items,
    };
    if (params.rarityOption !== undefined) {
      queryOptions.rarityOption = params.rarityOption;
    }
    if (params.overrides !== undefined) {
      queryOptions.overrides = params.overrides;
    }
    if (params.maxRequiredLevel !== undefined) {
      queryOptions.maxRequiredLevel = params.maxRequiredLevel;
    }

    const searchParams: PricecheckOutcome['searchParams'] = {
      status,
      priceOption,
      indexed,
      fuzzyPct,
      forceSearch,
      ...(params.rarityOption !== undefined ? { rarityOption: params.rarityOption } : {}),
    };

    const planned = buildTradeQuery(item, ranking, {
      ...queryOptions,
      allowWeight2: false,
    });
    const provisionalEstimate = lookupProvisionalUniqueEstimate(item, rates);

    // Short-circuit any Exchange-listed item (currencies, omens, fragments, catalysts, essences,
    // soul cores, runes, uncut/lineage gems, abyss, etc.) unless user forced Trade2 search.
    const exchangeMatch = !forceSearch
      ? matchParsedItemToExchange(item, rates, tradeData.static)
      : null;
    const isDirectExchange =
      !forceSearch &&
      (planned.mode === 'direct-currency' ||
        (exchangeMatch !== null &&
          (item.rarity === 'Currency' ||
            item.category.startsWith('currency') ||
            item.category === 'map.fragment' ||
            item.category === 'map.bosskey' ||
            item.category === 'map.breachstone' ||
            (item.category.startsWith('gem.') &&
              (/uncut/i.test(item.typeLine) || /lineage/i.test(item.itemClass))))));

    const effectiveMode: 'direct-currency' | 'trade-search' = isDirectExchange
      ? 'direct-currency'
      : planned.mode;

    // Step 1 (< 15 ms): notify UI immediately before any network round-trip
    callbacks?.onParsed?.({
      item,
      ranking,
      mode: effectiveMode,
      plannedFilters: planned.appliedFilters,
      searchParams,
      league: this.activeLeague,
      rates,
      staticData: tradeData.static,
      ...(provisionalEstimate !== undefined ? { provisionalEstimate } : {}),
    });

    if (effectiveMode === 'direct-currency') {
      const activeExchangeSnap =
        this.exchangeSnapshot && this.exchangeSnapshot.league === this.activeLeague
          ? this.exchangeSnapshot
          : this.exchangeClient.getCachedSnapshot(this.activeLeague);
      const currencyAdvice = analyzeCurrencyItem(item, rates, {
        ...(activeExchangeSnap ? { exchangeSnapshot: activeExchangeSnap } : {}),
        staticData: tradeData.static,
        locale: this.locale,
      });
      const directEstimate = estimateDirectCurrencyPrice(
        item,
        rates,
        tradeData.static,
        this.locale,
      );
      return {
        item,
        ranking,
        ladder: {
          mode: 'direct-currency',
          status,
          listings: [],
          totalHits: 0,
          ladderStep: 1,
          appliedFilters: planned.appliedFilters,
        },
        league: this.activeLeague,
        rates,
        staticData: tradeData.static,
        directEstimate,
        ...(currencyAdvice ? { currencyAdvice } : {}),
        elapsedMs: Math.round(performance.now() - startedAt),
        searchParams,
        rateLimit: this.getRateLimitSnapshot(),
      };
    }

    try {
      let ladder: SearchLadderResult;
      let searchError: SearchErrorInfo | undefined;

      try {
        ladder = await runSearchLadder({
          item,
          ranking,
          league: this.activeLeague,
          client: this.tradeClient,
          queryOptions,
          ...(params.manualFilters ? { manualFilters: true, allowPass2: false } : {}),
          ...(callbacks?.signal ? { signal: callbacks.signal } : {}),
          ...(callbacks?.onSearchReady ? { onSearchReady: callbacks.onSearchReady } : {}),
          locale: this.locale,
        });
      } catch (err) {
        if (isAbortError(err)) {
          throw err;
        }
        ladder = {
          mode: planned.mode,
          status,
          listings: [],
          totalHits: 0,
          ladderStep: 1,
          appliedFilters: planned.appliedFilters,
        };
        searchError = formatTradeSearchError(err, this.locale);
      }

      throwIfAborted(callbacks?.signal);

      const baseOutcome: PricecheckOutcome = {
        item,
        ranking,
        ladder,
        league: this.activeLeague,
        rates,
        staticData: tradeData.static,
        elapsedMs: Math.round(performance.now() - startedAt),
        searchParams,
        rateLimit: this.getRateLimitSnapshot(),
        ...(searchError !== undefined ? { searchError } : {}),
      };

      if (ladder.mode === 'direct-currency') {
        baseOutcome.directEstimate = estimateDirectCurrencyPrice(
          item,
          rates,
          tradeData.static,
          this.locale,
        );
        const activeExchangeSnap =
          this.exchangeSnapshot && this.exchangeSnapshot.league === this.activeLeague
            ? this.exchangeSnapshot
            : this.exchangeClient.getCachedSnapshot(this.activeLeague);
        const currencyAdvice = analyzeCurrencyItem(item, rates, {
          ...(activeExchangeSnap ? { exchangeSnapshot: activeExchangeSnap } : {}),
          staticData: tradeData.static,
          locale: this.locale,
        });
        if (currencyAdvice) {
          baseOutcome.currencyAdvice = currencyAdvice;
        }
        return baseOutcome;
      }

      if (searchError === undefined) {
        baseOutcome.estimate = estimatePrice(ladder.listings, rates, {
          item,
          status: ladder.status,
          totalHits: ladder.totalHits,
          ladderStep: ladder.ladderStep,
          appliedFilters: ladder.appliedFilters,
          ranking,
          staticData: tradeData.static,
          locale: this.locale,
        });
      }

      return baseOutcome;
    } finally {
      if (!callbacks?.signal?.aborted) {
        await this.persistRateLimitState();
      }
    }
  }
}

export const pricecheckService = new OverlayPricecheckService();
