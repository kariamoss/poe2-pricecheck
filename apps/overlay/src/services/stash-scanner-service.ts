import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  DEFAULT_ENABLED_STASH_GROUPS,
  DEFAULT_STASH_CACHE_MAX_AGE_MS,
  DEFAULT_STASH_GROUP_FRESHNESS_TTL_MS,
  DEFAULT_STASH_LOW_VALUE_TTL_MS,
  DEFAULT_STASH_PRICE_TTL_MS,
  DEFAULT_TRADE_FETCH_POLICY,
  DEFAULT_TRADE_SEARCH_POLICY,
  RateLimitExceededError,
  STASH_SCAN_GROUPS,
  TradeClientError,
  applyConfirmedTradesToEntries,
  buildCachedPriceFromExalted,
  buildDisjointSearchSpecs,
  buildHistoryEntryFromSummary,
  buildStashScanSnapshot,
  buildStashWealthSummary,
  computeStashTotals,
  convertTrade2FetchToStashEntry,
  estimatePrice,
  isAbortError,
  mergeGroupSnapshots,
  normalizeItemCategory,
  normalizeUniqueLookupKey,
  partitionEntriesIntoGroupSnapshots,
  planStashPricing,
  purgeStaleStashCache,
  rankItemMods,
  resolveTrade2PriceTtlMs,
  runSearchLadder,
  selectGroupsToScan,
  selectUnpricedItemsForTrade2,
  throwIfAborted,
  type ActualProceedsOverridesMap,
  type CachedItemPrice,
  type ConfirmedTradeDelta,
  type CurrencyRatesSnapshot,
  type ParsedItem,
  type StashCacheData,
  type StashGroupSnapshot,
  type StashHistoryEntry,
  type StashItemEntry,
  type StashScanGroupId,
  type StashScanMode,
  type StashScanProgress,
  type StashScanSnapshot,
} from '@poe2-pricecheck/core';
import { pricecheckService } from './pricecheck-service.js';

export interface StashStateResponse {
  snapshot: StashScanSnapshot | null;
  groupSnapshots: Partial<Record<StashScanGroupId, StashGroupSnapshot>>;
  priceCache: Record<string, CachedItemPrice>;
  progress: StashScanProgress;
  discoveredTabs: string[];
  previousHistory: StashHistoryEntry | null;
  historyCount: number;
}

export interface StashScanStartOptions {
  /** Scan mode: `'stale'` (default), `'all'`, or `'single'`. */
  mode?: StashScanMode;
  /** Group ID when `mode === 'single'`. */
  singleGroupId?: StashScanGroupId;
  /** Active groups to merge/scan (defaults to user settings). */
  enabledGroups?: readonly StashScanGroupId[];
  /** Freshness TTL override in minutes (defaults to user settings, 15 min). */
  freshnessMinutes?: number;
  forceRefresh?: boolean;
  accountName?: string;
  /** Optional public tab name filter. Empty/omitted = all detected tabs. */
  tabName?: string;
  onlyUnpriced?: boolean;
  /** When `false` (default), skip Trade2 pricing queue for uncovered rares/items. */
  priceRaresViaTrade2?: boolean;
}

const MANUAL_PRIORITY_PAUSE_MS = 8_000;
const MAX_UTILIZATION_FOR_BACKGROUND = 0.72;
const MIN_BACKGROUND_DELAY_MS = 1_500;
const MIN_ACCOUNT_SEARCH_DELAY_MS = 5_000;
const AUTO_PRICE_UNPRICED_MAX_ITEMS = 15;
const ALL_STASH_GROUP_IDS: readonly StashScanGroupId[] = STASH_SCAN_GROUPS.map((g) => g.id);
const STASH_RATE_LIMIT_POLICIES = [
  DEFAULT_TRADE_SEARCH_POLICY,
  DEFAULT_TRADE_FETCH_POLICY,
] as const;

function isRateLimitFailure(err: unknown): boolean {
  return (
    err instanceof RateLimitExceededError ||
    (err instanceof TradeClientError && err.status === 429)
  );
}

function resolveBlockedUntilMs(
  err: unknown,
  rateLimiter: { getBlockedUntilMs: (policies?: readonly string[]) => number },
  now = Date.now(),
): number {
  const fromLimiter = rateLimiter.getBlockedUntilMs(STASH_RATE_LIMIT_POLICIES);
  const fromErr =
    err instanceof RateLimitExceededError
      ? now + Math.max(1_000, err.retryAfterMs)
      : err instanceof TradeClientError && err.status === 429
        ? now + 10_000
        : 0;
  return Math.max(fromLimiter, fromErr);
}

function hasTauriInternals(): boolean {
  return (
    typeof window !== 'undefined' &&
    '__TAURI_INTERNALS__' in (window as unknown as Record<string, unknown>)
  );
}

function defaultProgress(): StashScanProgress {
  return {
    status: 'idle',
    pricedCount: 0,
    totalCount: 0,
    nextRequestInMs: 0,
  };
}

async function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) {
    return;
  }
  throwIfAborted(signal);
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      cleanup();
      const err = new Error('Operation aborted');
      err.name = 'AbortError';
      reject(err);
    };
    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function normalizeStateResponse(raw: unknown): StashStateResponse {
  const empty: StashStateResponse = {
    snapshot: null,
    groupSnapshots: {},
    priceCache: {},
    progress: defaultProgress(),
    discoveredTabs: [],
    previousHistory: null,
    historyCount: 0,
  };
  if (!raw || typeof raw !== 'object') {
    return empty;
  }
  const obj = raw as Record<string, unknown>;
  const snapshot =
    obj['snapshot'] && typeof obj['snapshot'] === 'object'
      ? (obj['snapshot'] as StashScanSnapshot)
      : null;
  const groupSnapshots =
    obj['groupSnapshots'] &&
    typeof obj['groupSnapshots'] === 'object' &&
    !Array.isArray(obj['groupSnapshots'])
      ? (obj['groupSnapshots'] as Partial<Record<StashScanGroupId, StashGroupSnapshot>>)
      : {};
  const priceCache =
    obj['priceCache'] && typeof obj['priceCache'] === 'object' && !Array.isArray(obj['priceCache'])
      ? (obj['priceCache'] as Record<string, CachedItemPrice>)
      : {};
  const progress =
    obj['progress'] && typeof obj['progress'] === 'object'
      ? (obj['progress'] as StashScanProgress)
      : defaultProgress();
  const discoveredTabs = Array.isArray(obj['discoveredTabs'])
    ? obj['discoveredTabs'].filter((t): t is string => typeof t === 'string')
    : [];
  const previousHistory =
    obj['previousHistory'] && typeof obj['previousHistory'] === 'object'
      ? (obj['previousHistory'] as StashHistoryEntry)
      : null;
  const historyCount =
    typeof obj['historyCount'] === 'number' && Number.isFinite(obj['historyCount'])
      ? obj['historyCount']
      : 0;
  return {
    snapshot,
    groupSnapshots,
    priceCache,
    progress,
    discoveredTabs,
    previousHistory,
    historyCount,
  };
}

/**
 * Sequential, cancellable per-group Stash Scanner & Multi-Tab Wealth worker sharing
 * the overlay's single `TradeClient`, `RateLimitGuard`, `StatMatcher`, and
 * `CurrencyRatesSnapshot`. Lower priority than manual `Alt+E` price-checks.
 */
export class StashScannerService {
  private abortController: AbortController | null = null;
  private isRunning = false;
  private pausedUntilMs = 0;
  private progress: StashScanProgress = defaultProgress();
  private lastState: StashStateResponse = {
    snapshot: null,
    groupSnapshots: {},
    priceCache: {},
    progress: defaultProgress(),
    discoveredTabs: [],
    previousHistory: null,
    historyCount: 0,
  };
  private progressListeners = new Set<(progress: StashScanProgress) => void>();
  private stateListeners = new Set<(state: StashStateResponse) => void>();
  private fullScanListeners = new Set<(finishedAt: number) => void>();
  private tauriListenersAttached = false;
  private unlisteners: Array<() => void> = [];

  constructor() {
    pricecheckService.subscribeManualActivity(() => {
      this.pauseForManualPricecheck();
    });
  }

  subscribeProgress(listener: (progress: StashScanProgress) => void): () => void {
    this.progressListeners.add(listener);
    return () => {
      this.progressListeners.delete(listener);
    };
  }

  subscribeState(listener: (state: StashStateResponse) => void): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  subscribeFullScanComplete(listener: (finishedAt: number) => void): () => void {
    this.fullScanListeners.add(listener);
    return () => {
      this.fullScanListeners.delete(listener);
    };
  }

  /**
   * Permanently commit validated Optimizer trades into persisted `groupSnapshots` /
   * `lastSnapshot` + `priceCache` in `stash-cache.json` so `Inventaire` and `Optimiseur`
   * stay accurate after clicking `Terminer` and across overlay restarts.
   */
  async commitConfirmedTrades(
    confirmedTrades: readonly ConfirmedTradeDelta[] | ActualProceedsOverridesMap,
    rates?: CurrencyRatesSnapshot | null,
  ): Promise<void> {
    const state = await this.getState();
    const hasGroups = Object.keys(state.groupSnapshots).length > 0;
    const baseGroups: Partial<Record<StashScanGroupId, StashGroupSnapshot>> = hasGroups
      ? state.groupSnapshots
      : state.snapshot
        ? {
            currency: {
              groupId: 'currency',
              scannedAt: state.snapshot.scannedAt,
              items: state.snapshot.items,
              totalReported: state.snapshot.totalReported ?? state.snapshot.items.length,
              truncated: Boolean(state.snapshot.truncated),
            },
          }
        : {};

    const mergedBase = mergeGroupSnapshots(baseGroups, ALL_STASH_GROUP_IDS, {
      prices: state.priceCache,
      previousSnapshot: state.previousHistory,
      ...(rates ? { rates } : {}),
    });
    if (mergedBase.items.length === 0) {
      return;
    }

    const now = Date.now();
    const defaultCurrencyTab = mergedBase.summary.tabs.find(
      (t) => t.inferredTabType === 'currency',
    )?.tabName;
    const applied = applyConfirmedTradesToEntries(
      mergedBase.items,
      state.priceCache,
      confirmedTrades,
      {
        ...(rates ? { rates } : {}),
        ...(defaultCurrencyTab ? { defaultTabName: defaultCurrencyTab } : {}),
        nowMs: now,
      },
    );

    const nextGroups = partitionEntriesIntoGroupSnapshots(applied.items, now, {
      truncated: mergedBase.truncated,
    });
    const nextMerged = mergeGroupSnapshots(nextGroups, ALL_STASH_GROUP_IDS, {
      prices: applied.priceCache,
      previousSnapshot: state.previousHistory,
      ...(rates ? { rates } : {}),
    });

    const baseSnap = state.snapshot;
    const effectiveRates: CurrencyRatesSnapshot = rates ?? {
      league: baseSnap?.league ?? 'Standard',
      ratesInExalted: { exalted: 1, divine: 150, chaos: 6 },
      divineInExalted: 150,
      chaosInExalted: 6,
      divineInChaos: 25,
      fetchedAt: now,
      source: 'cache',
    };
    const nextSnapshot: StashScanSnapshot = buildStashScanSnapshot({
      league: baseSnap?.league ?? effectiveRates.league,
      accountName: baseSnap?.accountName ?? '',
      tabName: '',
      items: nextMerged.items,
      priceCache: applied.priceCache,
      rates: effectiveRates,
      scannedAt: baseSnap?.scannedAt ?? now,
      truncated: nextMerged.truncated,
      totalReported: nextMerged.totalReported,
      discoveredTabs: nextMerged.discoveredTabs,
    });

    const nextCache: StashCacheData = {
      version: 1,
      priceCache: applied.priceCache,
      lastSnapshot: nextSnapshot,
      groupSnapshots: nextGroups,
      discoveredTabs: nextMerged.discoveredTabs,
      savedAt: now,
    };
    await this.saveCache(nextCache);

    const nextState: StashStateResponse = {
      ...state,
      snapshot: nextSnapshot,
      groupSnapshots: nextGroups,
      priceCache: applied.priceCache,
      discoveredTabs: nextMerged.discoveredTabs,
    };
    this.lastState = nextState;
    for (const listener of this.stateListeners) {
      listener(nextState);
    }
  }

  getProgress(): StashScanProgress {
    return this.progress;
  }

  getCachedState(): StashStateResponse {
    return this.lastState;
  }

  pauseForManualPricecheck(durationMs = MANUAL_PRIORITY_PAUSE_MS): void {
    this.pausedUntilMs = Math.max(this.pausedUntilMs, Date.now() + durationMs);
  }

  async attachTauriListeners(): Promise<void> {
    if (this.tauriListenersAttached || !hasTauriInternals()) {
      return;
    }
    this.tauriListenersAttached = true;
    try {
      const unlistenStart = await listen<{ forceRefresh?: boolean }>(
        'stash-scan-requested',
        (event) => {
          void this.startScan({
            mode: event.payload?.forceRefresh ? 'all' : 'stale',
            forceRefresh: Boolean(event.payload?.forceRefresh),
          });
        },
      );
      const unlistenCancel = await listen('stash-scan-cancel-requested', () => {
        this.cancelLocal();
      });
      const unlistenPriceUnpriced = await listen<{ tabName?: string | null }>(
        'stash-price-unpriced-requested',
        (event) => {
          void this.priceUnpricedInTab(event.payload?.tabName ?? null);
        },
      );
      const unlistenProgress = await listen<StashScanProgress>(
        'stash-scan-progress',
        (event) => {
          if (event.payload) {
            this.progress = event.payload;
            this.lastState = { ...this.lastState, progress: event.payload };
            this.notifyLocalProgress(event.payload);
          }
        },
      );
      this.unlisteners.push(
        unlistenStart,
        unlistenCancel,
        unlistenPriceUnpriced,
        unlistenProgress,
      );
    } catch {
      this.tauriListenersAttached = false;
    }
  }

  detachTauriListeners(): void {
    for (const unlisten of this.unlisteners) {
      unlisten();
    }
    this.unlisteners = [];
    this.tauriListenersAttached = false;
  }

  async getState(): Promise<StashStateResponse> {
    if (!hasTauriInternals()) {
      return this.lastState;
    }
    const raw = await invoke<unknown>('stash_get_state');
    const normalized = normalizeStateResponse(raw);
    this.progress = normalized.progress;
    this.lastState = normalized;
    this.notifyStateListeners(normalized);
    return normalized;
  }

  async requestStartScan(options: StashScanStartOptions = {}): Promise<void> {
    if (
      hasTauriInternals() &&
      options.mode === undefined &&
      options.singleGroupId === undefined &&
      options.accountName === undefined &&
      options.tabName === undefined &&
      options.enabledGroups === undefined &&
      options.priceRaresViaTrade2 === undefined
    ) {
      await invoke('stash_start_scan', { forceRefresh: Boolean(options.forceRefresh) });
      return;
    }
    await this.startScan(options);
  }

  async requestCancelScan(): Promise<void> {
    this.cancelLocal();
    if (hasTauriInternals()) {
      await invoke('stash_cancel_scan');
    }
  }

  async requestPriceUnpriced(tabFilter?: string | null): Promise<void> {
    if (hasTauriInternals()) {
      await invoke('stash_price_unpriced', { tabName: tabFilter?.trim() || null });
      return;
    }
    await this.priceUnpricedInTab(tabFilter);
  }

  private cancelLocal(): void {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.isRunning = false;
  }

  private notifyLocalProgress(progress: StashScanProgress): void {
    for (const listener of this.progressListeners) {
      listener(progress);
    }
  }

  private notifyStateListeners(state: StashStateResponse): void {
    for (const listener of this.stateListeners) {
      listener(state);
    }
  }

  private async emitProgress(progress: StashScanProgress): Promise<void> {
    this.progress = progress;
    this.lastState = { ...this.lastState, progress };
    this.notifyLocalProgress(progress);
    this.notifyStateListeners(this.lastState);
    if (hasTauriInternals()) {
      try {
        await invoke('stash_update_progress', { progress });
      } catch {
        // Non-fatal UI broadcast failure
      }
    }
  }

  private async saveCache(cache: StashCacheData): Promise<void> {
    this.lastState = {
      ...this.lastState,
      snapshot: cache.lastSnapshot,
      groupSnapshots: { ...(cache.groupSnapshots ?? {}) },
      priceCache: { ...cache.priceCache },
      discoveredTabs: [...cache.discoveredTabs],
    };
    this.notifyStateListeners(this.lastState);
    if (!hasTauriInternals()) {
      return;
    }
    try {
      await invoke('stash_save_cache', { cache });
    } catch {
      // Non-fatal persistence error
    }
  }

  private async recordHistory(entry: StashHistoryEntry): Promise<StashHistoryEntry | null> {
    if (!hasTauriInternals()) {
      return this.lastState.previousHistory;
    }
    try {
      const prev = await invoke<StashHistoryEntry | null>('stash_append_history', { entry });
      this.lastState = {
        ...this.lastState,
        previousHistory: prev ?? null,
        historyCount: Math.min(90, this.lastState.historyCount + 1),
      };
      this.notifyStateListeners(this.lastState);
      return prev ?? null;
    } catch {
      return this.lastState.previousHistory;
    }
  }

  private async waitForBackgroundSlot(
    policies: readonly string[],
    baseProgress: StashScanProgress,
    signal: AbortSignal,
    rateLimiter: {
      getRequiredWaitMs: (policy: string) => number;
      getBlockedUntilMs: (policies?: readonly string[]) => number;
      getWaitUntilUtilizationBelow: (
        p: readonly string[],
        maxUtilization: number,
      ) => { waitMs: number; blockingLabel?: string };
    },
    extraDelayMs = MIN_BACKGROUND_DELAY_MS,
  ): Promise<void> {
    let waitedOnce = false;
    let lastResumeAtMs = 0;
    while (true) {
      throwIfAborted(signal);
      const now = Date.now();
      const blockedUntil = rateLimiter.getBlockedUntilMs(policies);
      if (blockedUntil > now) {
        throw new RateLimitExceededError(
          policies[0] ?? DEFAULT_TRADE_SEARCH_POLICY,
          blockedUntil - now,
          'Retry-After',
        );
      }
      const manualWait = this.pausedUntilMs > now ? this.pausedUntilMs - now : 0;
      let limiterWait = 0;
      for (const policy of policies) {
        limiterWait = Math.max(limiterWait, rateLimiter.getRequiredWaitMs(policy));
      }
      const headroom = rateLimiter.getWaitUntilUtilizationBelow(
        policies,
        MAX_UTILIZATION_FOR_BACKGROUND,
      );
      const rateWait = Math.max(limiterWait, headroom.waitMs);
      const neededWait = Math.max(
        manualWait,
        rateWait,
        waitedOnce ? 0 : extraDelayMs,
      );

      if (neededWait <= 0) {
        return;
      }

      const isPaused = manualWait > 0 || rateWait > 0;
      const pauseReason: 'rate-limit' | 'manual-check' =
        manualWait > 0 ? 'manual-check' : 'rate-limit';
      const resumeAtMs = now + neededWait;

      // Only emit when entering pause or when target resume time actually moves significantly (> 1.5s)
      if (!waitedOnce || Math.abs(resumeAtMs - lastResumeAtMs) > 1_500) {
        lastResumeAtMs = resumeAtMs;
        await this.emitProgress({
          ...baseProgress,
          status: isPaused ? 'paused' : baseProgress.status,
          nextRequestInMs: neededWait,
          ...(isPaused
            ? {
                resumeAtMs,
                pauseReason,
                ...(headroom.blockingLabel && pauseReason === 'rate-limit'
                  ? { pauseReasonLabel: headroom.blockingLabel }
                  : {}),
              }
            : {}),
        });
      }

      // Sleep cleanly for the full monotonic window (up to 10s chunk, immediately abortable)
      const chunk = Math.min(neededWait, 10_000);
      await sleepAbortable(chunk, signal);
      waitedOnce = true;
    }
  }

  private async runTrade2PricingQueue(params: {
    queue: StashItemEntry[];
    allItems: StashItemEntry[];
    currentCache: StashCacheData;
    baseProg: StashScanProgress;
    league: string;
    accountName: string;
    tabName: string;
    discoveredTabs: string[];
    truncated: boolean;
    totalReported: number;
    signal: AbortSignal;
    resources: Awaited<ReturnType<typeof pricecheckService.ensureSharedStashResources>>;
  }): Promise<void> {
    const {
      queue,
      allItems,
      currentCache,
      baseProg,
      league,
      accountName,
      tabName,
      discoveredTabs,
      truncated,
      totalReported,
      signal,
      resources,
    } = params;
    const {
      tradeClient,
      rateLimiter,
      tradeData,
      rates,
      settings,
      metaWeights,
      locale,
      persistRateLimit,
    } = resources;

    const totalInQueue = queue.length;
    let doneInQueue = 0;
    let lastQueueError: string | undefined;
    for (const entry of queue) {
      throwIfAborted(signal);

      const itemLabel = entry.name ? `${entry.name} (${entry.typeLine})` : entry.typeLine;
      const remaining = Math.max(0, totalInQueue - doneInQueue);
      const currentTotals = computeStashTotals(allItems, currentCache.priceCache, rates, remaining);
      const loopProg: StashScanProgress = {
        ...baseProg,
        status: 'pricing',
        pricedCount: doneInQueue,
        unpricedCount: currentTotals.unpricedCount,
        totalCount: totalInQueue,
        activeItemName: itemLabel,
        ...(lastQueueError !== undefined ? { lastError: lastQueueError } : {}),
        totalValueExalted: currentTotals.totalValueExalted,
        totalValueDivine: currentTotals.totalValueDivine,
        nextRequestInMs: 0,
      };

      await this.emitProgress(loopProg);

      await this.waitForBackgroundSlot(
        [DEFAULT_TRADE_SEARCH_POLICY, DEFAULT_TRADE_FETCH_POLICY],
        loopProg,
        signal,
        rateLimiter,
        MIN_BACKGROUND_DELAY_MS,
      );

      // Normalize stale cached category (e.g. legacy `Djinn Barya` saved as `currency`)
      const normalizedCategory = normalizeItemCategory(
        entry.parsedItem.itemClass,
        entry.parsedItem.rarity,
        entry.parsedItem.typeLine,
      );
      const itemForTrade =
        normalizedCategory !== 'unknown' && entry.parsedItem.category !== normalizedCategory
          ? { ...entry.parsedItem, category: normalizedCategory }
          : entry.parsedItem;

      const isTrialKey =
        itemForTrade.category === 'map.barya' || itemForTrade.category === 'map.ultimatum';

      const runOneQuery = async (relaxedTrialKey: boolean) => {
        const ranking = rankItemMods(itemForTrade, { metaWeights });
        const ladder = await runSearchLadder({
          item: itemForTrade,
          ranking,
          league,
          client: tradeClient,
          queryOptions: {
            status: settings.defaultStatus,
            priceOption: 'any',
            indexed: '3days',
            fuzzyPct: 0.1,
            forceSearch: true,
            tradeStats: tradeData.stats,
            tradeItems: tradeData.items,
            ...(relaxedTrialKey
              ? {
                  overrides: [
                    { id: 'misc.area_level', enabled: false },
                    { id: 'type.ilvl', enabled: false },
                  ],
                }
              : {}),
          },
          allowPass2: false,
          skip429Retry: true,
          disableAnonFallback: true,
          debugSource: 'stash-unpriced',
          signal,
          locale,
        });
        await persistRateLimit();

        const estimate = estimatePrice(ladder.listings, rates, {
          item: itemForTrade,
          status: ladder.status,
          totalHits: ladder.totalHits,
          ladderStep: ladder.ladderStep,
          appliedFilters: ladder.appliedFilters,
          ranking,
          staticData: tradeData.static,
          locale,
        });
        return { ladder, estimate };
      };

      const priceOne = async (): Promise<CachedItemPrice> => {
        let { ladder, estimate } = await runOneQuery(false);
        // Trial keys (`Djinn Barya`, `Inscribed Ultimatum`) at low iLvl often have 0 exact hits:
        // relax `area_level` / `ilvl` once to base type alone before recording `no-listings`.
        if (isTrialKey && ladder.totalHits === 0 && !estimate.hasEstimate) {
          await this.waitForBackgroundSlot(
            [DEFAULT_TRADE_SEARCH_POLICY, DEFAULT_TRADE_FETCH_POLICY],
            loopProg,
            signal,
            rateLimiter,
            1_200,
          );
          const relaxed = await runOneQuery(true);
          ladder = relaxed.ladder;
          estimate = relaxed.estimate;
        }

        if (estimate.hasEstimate && estimate.estimatedExalted !== undefined) {
          const unitEx = estimate.estimatedExalted / Math.max(1, entry.stackSize);
          return buildCachedPriceFromExalted(entry.itemId, estimate.estimatedExalted, rates, {
            source: 'trade2',
            confidence: estimate.confidence.score,
            pricedAt: Date.now(),
            staleAfterMs: resolveTrade2PriceTtlMs('trade2', unitEx),
          });
        }
        return {
          itemId: entry.itemId,
          displayPrice: '-',
          confidence: 0,
          source: 'no-listings',
          pricedAt: Date.now(),
          staleAfterMs: DEFAULT_STASH_LOW_VALUE_TTL_MS,
        };
      };

      let pricedEntry: CachedItemPrice | null = null;
      try {
        pricedEntry = await priceOne();
      } catch (err) {
        if (isAbortError(err)) {
          throw err;
        }
        // ZERO auto-retry loop on HTTP 429 / active Retry-After: stop immediately and surface cooldown
        if (isRateLimitFailure(err)) {
          await persistRateLimit();
          throw err;
        }
        lastQueueError = err instanceof Error ? err.message : String(err);
      }

      doneInQueue += 1;
      const remainingAfter = Math.max(0, totalInQueue - doneInQueue);
      if (pricedEntry) {
        currentCache.priceCache[entry.itemId] = pricedEntry;
      }
      currentCache.lastSnapshot = buildStashScanSnapshot({
        league,
        accountName,
        tabName,
        items: allItems,
        priceCache: currentCache.priceCache,
        rates,
        scannedAt: Date.now(),
        discoveredTabs,
        truncated,
        totalReported,
        pendingCount: remainingAfter,
      });
      await this.saveCache(currentCache);

      const updatedTotals = computeStashTotals(
        allItems,
        currentCache.priceCache,
        rates,
        remainingAfter,
      );
      await this.emitProgress({
        ...baseProg,
        status: 'pricing',
        pricedCount: doneInQueue,
        unpricedCount: updatedTotals.unpricedCount,
        totalCount: totalInQueue,
        activeItemName: itemLabel,
        ...(lastQueueError !== undefined ? { lastError: lastQueueError } : {}),
        lastScannedAt: currentCache.lastSnapshot.scannedAt,
        totalValueExalted: updatedTotals.totalValueExalted,
        totalValueDivine: updatedTotals.totalValueDivine,
        nextRequestInMs: 0,
      });
    }
  }

  /**
   * Re-evaluate all `source: 'snapshot'` entries locally (0 Trade2 requests) while keeping
   * verified `source: 'trade2'` and `source: 'no-listings'` entries intact.
   * Ensures updated `poe2scout` / `poe.ninja` rates and `<= 1 ex` floor flags apply immediately.
   */
  async recomputeLocalSnapshotPrices(): Promise<void> {
    if (this.isRunning) {
      return;
    }
    try {
      const resources = await pricecheckService.ensureSharedStashResources();
      const existing = await this.getState();
      const hasGroups = Object.keys(existing.groupSnapshots).length > 0;
      const merged = hasGroups
        ? mergeGroupSnapshots(existing.groupSnapshots, ALL_STASH_GROUP_IDS, {
            prices: existing.priceCache,
            previousSnapshot: existing.previousHistory,
            rates: resources.rates,
          })
        : null;
      const allItems =
        merged && merged.items.length > 0
          ? merged.items
          : existing.snapshot?.items ?? [];
      if (allItems.length === 0) {
        return;
      }
      const plan = planStashPricing(
        allItems,
        existing.priceCache,
        resources.rates,
        Date.now(),
        {
          ttlMs: DEFAULT_STASH_PRICE_TTL_MS,
          staticData: resources.tradeData.static,
          uniquePrices: resources.uniquePrices,
          priceRaresViaTrade2: false,
        },
      );
      const nextCache: StashCacheData = {
        version: 1,
        priceCache: plan.mergedCache,
        lastSnapshot: existing.snapshot
          ? buildStashScanSnapshot({
              league: existing.snapshot.league,
              accountName: existing.snapshot.accountName,
              tabName: existing.snapshot.tabName,
              items: allItems,
              priceCache: plan.mergedCache,
              rates: resources.rates,
              scannedAt: existing.snapshot.scannedAt,
              discoveredTabs: merged?.discoveredTabs ?? existing.discoveredTabs,
              ...(existing.snapshot.truncated !== undefined
                ? { truncated: existing.snapshot.truncated }
                : {}),
              ...(existing.snapshot.totalReported !== undefined
                ? { totalReported: existing.snapshot.totalReported }
                : {}),
            })
          : null,
        groupSnapshots: { ...existing.groupSnapshots },
        discoveredTabs: merged?.discoveredTabs ?? existing.discoveredTabs,
        savedAt: Date.now(),
      };
      await this.saveCache(nextCache);
    } catch {
      // Non-fatal local refresh failure
    }
  }

  /**
   * Sync a fresh `Alt+E` Trade2 estimate back into `stash-cache.json` whenever an item
   * matches by `name + typeLine` (for standard non-corrupted Uniques) or `itemId`.
   */
  async updateFromTrade2Estimate(
    item: ParsedItem,
    estimatedExalted: number,
    confidence: number,
    rates: CurrencyRatesSnapshot,
  ): Promise<void> {
    if (
      !item.isUnique ||
      item.states.corrupted ||
      !Number.isFinite(estimatedExalted) ||
      estimatedExalted <= 0
    ) {
      return;
    }
    const existing = await this.getState();
    const allItems = existing.snapshot?.items ?? [];
    if (allItems.length === 0) {
      return;
    }
    const targetName = normalizeUniqueLookupKey(item.name || '');
    const targetType = normalizeUniqueLookupKey(item.typeLine || '');
    if (!targetName) {
      return;
    }
    const matching = allItems.filter(
      (entry) =>
        entry.parsedItem.isUnique &&
        !entry.parsedItem.states.corrupted &&
        normalizeUniqueLookupKey(entry.name || '') === targetName &&
        (!targetType || normalizeUniqueLookupKey(entry.typeLine || '') === targetType),
    );
    if (matching.length === 0) {
      return;
    }
    const nextPriceCache: Record<string, CachedItemPrice> = { ...existing.priceCache };
    const now = Date.now();
    for (const entry of matching) {
      nextPriceCache[entry.itemId] = buildCachedPriceFromExalted(
        entry.itemId,
        estimatedExalted,
        rates,
        {
          source: 'trade2',
          confidence,
          pricedAt: now,
          staleAfterMs: resolveTrade2PriceTtlMs(
            'trade2',
            estimatedExalted / Math.max(1, item.stackSize?.current ?? 1),
          ),
        },
      );
    }
    const nextCache: StashCacheData = {
      version: 1,
      priceCache: nextPriceCache,
      lastSnapshot: existing.snapshot
        ? buildStashScanSnapshot({
            league: existing.snapshot.league,
            accountName: existing.snapshot.accountName,
            tabName: existing.snapshot.tabName,
            items: existing.snapshot.items,
            priceCache: nextPriceCache,
            rates,
            scannedAt: existing.snapshot.scannedAt,
            discoveredTabs: existing.discoveredTabs,
            ...(existing.snapshot.truncated !== undefined
              ? { truncated: existing.snapshot.truncated }
              : {}),
            ...(existing.snapshot.totalReported !== undefined
              ? { totalReported: existing.snapshot.totalReported }
              : {}),
          })
        : null,
      groupSnapshots: { ...existing.groupSnapshots },
      discoveredTabs: existing.discoveredTabs,
      savedAt: now,
    };
    await this.saveCache(nextCache);
  }

  /**
   * Price a single stash row immediately via Trade2 (`forceSearch: true`, zero auto-retry on 429/401)
   * and persist its exact decimal value in `stash-cache.json`.
   */
  async priceSingleItemById(itemId: string): Promise<void> {
    if (this.isRunning) {
      return;
    }
    const controller = new AbortController();
    this.abortController = controller;
    this.isRunning = true;
    const { signal } = controller;
    try {
      const resources = await pricecheckService.ensureSharedStashResources();
      const existing = await this.getState();
      const hasGroups = Object.keys(existing.groupSnapshots).length > 0;
      const merged = hasGroups
        ? mergeGroupSnapshots(existing.groupSnapshots, ALL_STASH_GROUP_IDS, {
            prices: existing.priceCache,
            previousSnapshot: existing.previousHistory,
            rates: resources.rates,
          })
        : null;
      const allItems =
        merged && merged.items.length > 0
          ? merged.items
          : existing.snapshot?.items ?? [];
      const target = allItems.find((e) => e.itemId === itemId);
      if (!target) {
        return;
      }
      const currentCache: StashCacheData = {
        version: 1,
        priceCache: { ...existing.priceCache },
        lastSnapshot: existing.snapshot,
        groupSnapshots: { ...existing.groupSnapshots },
        discoveredTabs: merged?.discoveredTabs ?? existing.discoveredTabs,
        savedAt: Date.now(),
      };
      const baseProg: StashScanProgress = {
        status: 'pricing',
        pricedCount: 0,
        totalCount: 1,
        nextRequestInMs: 0,
        discoveredTabs: currentCache.discoveredTabs,
        priceRaresViaTrade2: true,
      };
      await this.runTrade2PricingQueue({
        queue: [target],
        allItems,
        currentCache,
        baseProg,
        league: existing.snapshot?.league ?? resources.league,
        accountName: existing.snapshot?.accountName ?? resources.settings.stashAccountName ?? '',
        tabName: '',
        discoveredTabs: currentCache.discoveredTabs,
        truncated: merged?.truncated ?? Boolean(existing.snapshot?.truncated),
        totalReported: merged?.totalReported ?? existing.snapshot?.totalReported ?? allItems.length,
        signal,
        resources,
      });
      const finalSummary = buildStashWealthSummary(
        allItems,
        currentCache.priceCache,
        existing.previousHistory,
        { rates: resources.rates },
      );
      await this.emitProgress({
        ...baseProg,
        status: 'done',
        pricedCount: finalSummary.pricedCount,
        unpricedCount: finalSummary.unpricedCount,
        totalCount: allItems.length,
        totalValueExalted: finalSummary.totalExalted,
        totalValueDivine: finalSummary.totalDivine,
        nextRequestInMs: 0,
      });
    } catch (err) {
      if (!isAbortError(err)) {
        const resources = await pricecheckService.ensureSharedStashResources().catch(() => null);
        if (isRateLimitFailure(err) && resources) {
          const blockedUntil = resolveBlockedUntilMs(err, resources.rateLimiter);
          await this.emitProgress({
            ...this.progress,
            status: 'error',
            nextRequestInMs: Math.max(0, blockedUntil - Date.now()),
            resumeAtMs: blockedUntil,
            pauseReason: 'rate-limit',
            pauseReasonLabel: 'HTTP 429',
            lastError: `Rate-limit GGG (${Math.max(1, Math.ceil((blockedUntil - Date.now()) / 1000))}s)`,
          });
        } else {
          await this.emitProgress({
            ...this.progress,
            status: 'error',
            nextRequestInMs: 0,
            lastError: err instanceof Error ? err.message : String(err),
          });
        }
      }
    } finally {
      if (this.abortController === controller) {
        this.abortController = null;
      }
      this.isRunning = false;
    }
  }

  /**
   * Verify ambiguous `poe2scout` floor Uniques (`isSubExaltedFloor === true`) in the selected
   * tab via Trade2 in the background, respecting the strict GGG rate limiter and stopping
   * immediately on HTTP 429 / 401.
   */
  async priceFloorItemsInTab(tabFilter?: string | null): Promise<void> {
    if (this.isRunning) {
      return;
    }
    const controller = new AbortController();
    this.abortController = controller;
    this.isRunning = true;
    const { signal } = controller;

    try {
      const resources = await pricecheckService.ensureSharedStashResources();
      const initialBlockedUntil = resources.rateLimiter.getBlockedUntilMs(
        STASH_RATE_LIMIT_POLICIES,
      );
      if (initialBlockedUntil > Date.now()) {
        const waitMs = initialBlockedUntil - Date.now();
        await this.emitProgress({
          ...this.progress,
          status: 'error',
          nextRequestInMs: waitMs,
          resumeAtMs: initialBlockedUntil,
          pauseReason: 'rate-limit',
          pauseReasonLabel: 'HTTP 429',
          lastError: `Rate-limit GGG (${Math.max(1, Math.ceil(waitMs / 1000))}s)`,
        });
        return;
      }
      const existing = await this.getState();
      const hasGroups = Object.keys(existing.groupSnapshots).length > 0;
      const merged = hasGroups
        ? mergeGroupSnapshots(existing.groupSnapshots, ALL_STASH_GROUP_IDS, {
            prices: existing.priceCache,
            previousSnapshot: existing.previousHistory,
            rates: resources.rates,
          })
        : null;
      const allItems =
        merged && merged.items.length > 0
          ? merged.items
          : existing.snapshot?.items ?? [];
      if (allItems.length === 0) {
        return;
      }

      const targetLower = tabFilter?.trim().toLowerCase() || '';
      const queue = allItems.filter((item) => {
        if (targetLower && item.stashName.trim().toLowerCase() !== targetLower) {
          return false;
        }
        const cached = existing.priceCache[item.itemId];
        return (
          cached !== undefined &&
          cached.source === 'snapshot' &&
          Boolean(cached.isSubExaltedFloor || cached.displayPrice === '<= 1 ex')
        );
      });
      if (queue.length === 0) {
        return;
      }

      const discoveredTabs = merged?.discoveredTabs ?? existing.discoveredTabs;
      const truncated = merged?.truncated ?? Boolean(existing.snapshot?.truncated);
      const totalReported =
        merged?.totalReported ?? existing.snapshot?.totalReported ?? allItems.length;
      const league = existing.snapshot?.league ?? resources.league;
      const accountName =
        existing.snapshot?.accountName ?? resources.settings.stashAccountName ?? '';
      const currentCache: StashCacheData = {
        version: 1,
        priceCache: { ...existing.priceCache },
        lastSnapshot: existing.snapshot,
        groupSnapshots: { ...existing.groupSnapshots },
        discoveredTabs,
        savedAt: Date.now(),
      };
      const baseProg: StashScanProgress = {
        status: 'pricing',
        pricedCount: 0,
        totalCount: queue.length,
        nextRequestInMs: 0,
        accountName,
        tabName: tabFilter?.trim() || '',
        foundCount: allItems.length,
        queuedCount: queue.length,
        discoveredTabs,
        truncated,
        totalReported,
        priceRaresViaTrade2: true,
      };
      await this.emitProgress(baseProg);
      await this.runTrade2PricingQueue({
        queue,
        allItems,
        currentCache,
        baseProg,
        league,
        accountName,
        tabName: '',
        discoveredTabs,
        truncated,
        totalReported,
        signal,
        resources,
      });

      const finalSummary = buildStashWealthSummary(
        allItems,
        currentCache.priceCache,
        existing.previousHistory,
        { rates: resources.rates },
      );
      await this.emitProgress({
        ...baseProg,
        status: 'done',
        pricedCount: finalSummary.pricedCount,
        unpricedCount: finalSummary.unpricedCount,
        totalCount: allItems.length,
        totalValueExalted: finalSummary.totalExalted,
        totalValueDivine: finalSummary.totalDivine,
        nextRequestInMs: 0,
      });
    } catch (err) {
      if (!isAbortError(err)) {
        const resources = await pricecheckService.ensureSharedStashResources().catch(() => null);
        if (isRateLimitFailure(err) && resources) {
          const blockedUntil = resolveBlockedUntilMs(err, resources.rateLimiter);
          await this.emitProgress({
            ...this.progress,
            status: 'error',
            nextRequestInMs: Math.max(0, blockedUntil - Date.now()),
            resumeAtMs: blockedUntil,
            pauseReason: 'rate-limit',
            pauseReasonLabel: 'HTTP 429',
            lastError: `Rate-limit GGG (${Math.max(1, Math.ceil((blockedUntil - Date.now()) / 1000))}s)`,
          });
        } else {
          await this.emitProgress({
            ...this.progress,
            status: 'error',
            nextRequestInMs: 0,
            lastError: err instanceof Error ? err.message : String(err),
          });
        }
      }
    } finally {
      if (this.abortController === controller) {
        this.abortController = null;
      }
      this.isRunning = false;
    }
  }

  /**
   * Price only the currently unpriced items of a specific tab (or all tabs if `tabFilter`
   * is null/empty) via Trade2 in the background, reusing the last merged snapshot.
   */
  async priceUnpricedInTab(tabFilter?: string | null): Promise<void> {
    if (this.isRunning) {
      return;
    }

    const controller = new AbortController();
    this.abortController = controller;
    this.isRunning = true;
    const { signal } = controller;

    try {
      const resources = await pricecheckService.ensureSharedStashResources();
      const initialBlockedUntil = resources.rateLimiter.getBlockedUntilMs(
        STASH_RATE_LIMIT_POLICIES,
      );
      if (initialBlockedUntil > Date.now()) {
        const waitMs = initialBlockedUntil - Date.now();
        await this.emitProgress({
          ...this.progress,
          status: 'error',
          nextRequestInMs: waitMs,
          resumeAtMs: initialBlockedUntil,
          pauseReason: 'rate-limit',
          pauseReasonLabel: 'HTTP 429',
          lastError: `Rate-limit GGG (${Math.max(1, Math.ceil(waitMs / 1000))}s)`,
        });
        return;
      }
      const existing = await this.getState();
      const enabledGroups =
        resources.settings.stashEnabledGroups && resources.settings.stashEnabledGroups.length > 0
          ? resources.settings.stashEnabledGroups
          : DEFAULT_ENABLED_STASH_GROUPS;

      const hasGroups = Object.keys(existing.groupSnapshots).length > 0;
      const mergedExisting = hasGroups
        ? mergeGroupSnapshots(existing.groupSnapshots, enabledGroups, {
            prices: existing.priceCache,
            previousSnapshot: existing.previousHistory,
            rates: resources.rates,
          })
        : null;

      const allItems =
        mergedExisting && mergedExisting.items.length > 0
          ? mergedExisting.items
          : existing.snapshot?.items ?? [];

      if (allItems.length === 0) {
        return;
      }

      const league = existing.snapshot?.league ?? resources.league;
      const accountName = existing.snapshot?.accountName ?? resources.settings.stashAccountName ?? '';
      const discoveredTabs = mergedExisting?.discoveredTabs ?? existing.discoveredTabs;
      const truncated = mergedExisting?.truncated ?? Boolean(existing.snapshot?.truncated);
      const totalReported = mergedExisting?.totalReported ?? existing.snapshot?.totalReported ?? allItems.length;
      const scannedAt = mergedExisting?.lastScannedAt ?? existing.snapshot?.scannedAt ?? Date.now();

      // First resolve any newly-supported snapshot items locally (0 Trade2 requests!)
      const snapPlan = planStashPricing(
        allItems,
        existing.priceCache,
        resources.rates,
        Date.now(),
        {
          ttlMs: DEFAULT_STASH_PRICE_TTL_MS,
          staticData: resources.tradeData.static,
          uniquePrices: resources.uniquePrices,
          priceRaresViaTrade2: false,
        },
      );

      const currentCache: StashCacheData = {
        version: 1,
        priceCache: snapPlan.mergedCache,
        lastSnapshot: existing.snapshot,
        groupSnapshots: { ...existing.groupSnapshots },
        discoveredTabs,
        savedAt: Date.now(),
      };

      const queue = selectUnpricedItemsForTrade2(allItems, currentCache.priceCache, tabFilter);
      if (queue.length === 0) {
        currentCache.lastSnapshot = buildStashScanSnapshot({
          league,
          accountName,
          tabName: '',
          items: allItems,
          priceCache: currentCache.priceCache,
          rates: resources.rates,
          scannedAt,
          discoveredTabs,
          truncated,
          totalReported,
          pendingCount: 0,
        });
        await this.saveCache(currentCache);
        const doneSummary = buildStashWealthSummary(
          allItems,
          currentCache.priceCache,
          existing.previousHistory,
          { rates: resources.rates },
        );
        await this.emitProgress({
          status: 'done',
          pricedCount: doneSummary.pricedCount,
          unpricedCount: doneSummary.unpricedCount,
          totalCount: allItems.length,
          nextRequestInMs: 0,
          lastScannedAt: scannedAt,
          accountName,
          tabName: '',
          foundCount: allItems.length,
          totalValueExalted: doneSummary.totalExalted,
          totalValueDivine: doneSummary.totalDivine,
          discoveredTabs,
        });
        return;
      }

      const totalsBefore = computeStashTotals(
        allItems,
        currentCache.priceCache,
        resources.rates,
        queue.length,
      );
      const baseProg: StashScanProgress = {
        status: 'pricing',
        pricedCount: 0,
        unpricedCount: totalsBefore.unpricedCount,
        totalCount: queue.length,
        nextRequestInMs: 0,
        lastScannedAt: scannedAt,
        accountName,
        tabName: tabFilter?.trim() || '',
        foundCount: allItems.length,
        queuedCount: queue.length,
        totalValueExalted: totalsBefore.totalValueExalted,
        totalValueDivine: totalsBefore.totalValueDivine,
        discoveredTabs,
        priceRaresViaTrade2: true,
        truncated,
        totalReported,
      };

      await this.emitProgress(baseProg);
      await this.runTrade2PricingQueue({
        queue,
        allItems,
        currentCache,
        baseProg,
        league,
        accountName,
        tabName: '',
        discoveredTabs,
        truncated,
        totalReported,
        signal,
        resources,
      });

      const finishedAt = Date.now();
      currentCache.lastSnapshot = buildStashScanSnapshot({
        league,
        accountName,
        tabName: '',
        items: allItems,
        priceCache: currentCache.priceCache,
        rates: resources.rates,
        scannedAt: finishedAt,
        discoveredTabs,
        truncated,
        totalReported,
        pendingCount: 0,
      });
      await this.saveCache(currentCache);

      const finalSummary = buildStashWealthSummary(
        allItems,
        currentCache.priceCache,
        existing.previousHistory,
        { rates: resources.rates },
      );
      if (!truncated) {
        await this.recordHistory(
          buildHistoryEntryFromSummary(league, finishedAt, finalSummary),
        );
      }

      await this.emitProgress({
        ...baseProg,
        status: 'done',
        pricedCount: finalSummary.pricedCount,
        unpricedCount: finalSummary.unpricedCount,
        totalCount: allItems.length,
        lastScannedAt: finishedAt,
        totalValueExalted: finalSummary.totalExalted,
        totalValueDivine: finalSummary.totalDivine,
        ...(finalSummary.deltaExalted !== undefined
          ? { deltaExalted: finalSummary.deltaExalted }
          : {}),
        nextRequestInMs: 0,
      });
    } catch (err) {
      if (isAbortError(err)) {
        const snap = this.lastState.snapshot;
        await this.emitProgress({
          status: 'idle',
          pricedCount: snap?.pricedCount ?? 0,
          unpricedCount: snap?.unpricedCount ?? 0,
          totalCount: snap?.items.length ?? 0,
          nextRequestInMs: 0,
          ...(snap?.scannedAt !== undefined ? { lastScannedAt: snap.scannedAt } : {}),
          ...(snap ? { totalValueExalted: snap.totalValueExalted } : {}),
          ...(snap ? { totalValueDivine: snap.totalValueDivine } : {}),
          discoveredTabs: this.lastState.discoveredTabs,
        });
        return;
      }
      const isRl = isRateLimitFailure(err);
      let blockedUntil = 0;
      if (isRl) {
        try {
          const res = await pricecheckService.ensureSharedStashResources();
          blockedUntil = resolveBlockedUntilMs(err, res.rateLimiter);
        } catch {
          blockedUntil =
            err instanceof RateLimitExceededError
              ? Date.now() + Math.max(1_000, err.retryAfterMs)
              : 0;
        }
      }
      const waitMs = blockedUntil > Date.now() ? blockedUntil - Date.now() : 0;
      await this.emitProgress({
        ...this.progress,
        status: 'error',
        nextRequestInMs: waitMs,
        ...(blockedUntil > Date.now()
          ? {
              resumeAtMs: blockedUntil,
              pauseReason: 'rate-limit' as const,
              pauseReasonLabel: 'HTTP 429',
            }
          : {}),
        lastError: isRl
          ? `Rate-limit GGG (HTTP 429${waitMs > 0 ? ` · ${Math.max(1, Math.ceil(waitMs / 1000))}s` : ''})`
          : err instanceof Error
            ? err.message
            : String(err),
      });
    } finally {
      if (this.abortController === controller) {
        this.abortController = null;
      }
      this.isRunning = false;
    }
  }

  /**
   * Smart sequential group-based stash scan:
   * - `mode: 'stale'` (default): scans only enabled groups never scanned or older than TTL
   * - `mode: 'all'`: rescans all enabled groups sequentially
   * - `mode: 'single'`: scans only `singleGroupId`, preserving all other cached groups
   * Immediately persists each completed group to `stash-cache.json` and emits `stash-scan-progress`.
   */
  async startScan(options: StashScanStartOptions = {}): Promise<void> {
    if (this.isRunning) {
      return;
    }

    const controller = new AbortController();
    this.abortController = controller;
    this.isRunning = true;
    const { signal } = controller;

    let currentCache: StashCacheData = {
      version: 1,
      priceCache: {},
      lastSnapshot: null,
      groupSnapshots: {},
      discoveredTabs: [],
      savedAt: Date.now(),
    };
    let activeRateLimiter:
      | { getBlockedUntilMs: (policies?: readonly string[]) => number }
      | null = null;
    let persistRateLimitFn: (() => Promise<void>) | null = null;

    try {
      const resources = await pricecheckService.ensureSharedStashResources();
      throwIfAborted(signal);

      const {
        tradeClient,
        rateLimiter,
        statMatcher,
        tradeData,
        rates,
        uniquePrices,
        league,
        settings,
        locale,
        persistRateLimit,
      } = resources;
      activeRateLimiter = rateLimiter;
      persistRateLimitFn = persistRateLimit;

      // Fail fast with exact monotonic countdown if GGG rate-limit / Retry-After is still active
      const initialBlockedUntil = rateLimiter.getBlockedUntilMs(STASH_RATE_LIMIT_POLICIES);
      if (initialBlockedUntil > Date.now()) {
        const waitMs = initialBlockedUntil - Date.now();
        await this.emitProgress({
          ...this.progress,
          status: 'error',
          nextRequestInMs: waitMs,
          resumeAtMs: initialBlockedUntil,
          pauseReason: 'rate-limit',
          pauseReasonLabel: 'HTTP 429',
          lastError: `Rate-limit GGG (${Math.max(1, Math.ceil(waitMs / 1000))}s)`,
        });
        return;
      }

      const isFr = locale === 'fr';
      const accountName = (options.accountName ?? settings.stashAccountName ?? '').trim();
      // Always display & merge all public tabs (legacy `settings.stashTabName` is ignored).
      const tabFilter = '';
      const onlyUnpriced = options.onlyUnpriced ?? settings.stashOnlyUnpriced ?? true;
      const mode: StashScanMode = options.mode ?? 'all';
      // Always include all groups on full scans so legacy partial selections never hide tabs.
      const enabledGroups: readonly StashScanGroupId[] =
        mode === 'single'
          ? options.enabledGroups ?? settings.stashEnabledGroups ?? DEFAULT_ENABLED_STASH_GROUPS
          : ALL_STASH_GROUP_IDS;
      const freshnessMinutes = options.freshnessMinutes ?? settings.stashFreshnessMinutes ?? 15;
      const ttlMs = Math.max(60_000, freshnessMinutes * 60_000) || DEFAULT_STASH_GROUP_FRESHNESS_TTL_MS;

      if (!accountName) {
        await this.emitProgress({
          status: 'error',
          pricedCount: 0,
          totalCount: 0,
          nextRequestInMs: 0,
          lastError: isFr
            ? 'Renseigne le nom de compte PoE2 dans les Réglages (ex. Pseudo#1234).'
            : 'Enter your PoE2 account name in Settings (e.g. Name#1234).',
        });
        return;
      }

      const existingState = await this.getState();
      throwIfAborted(signal);

      const previousHistory = existingState.previousHistory;
      const now = Date.now();
      const purgedCache = purgeStaleStashCache(
        existingState.priceCache,
        now,
        DEFAULT_STASH_CACHE_MAX_AGE_MS,
      );
      const groupSnapshots: Partial<Record<StashScanGroupId, StashGroupSnapshot>> = {
        ...existingState.groupSnapshots,
      };
      currentCache = {
        version: 1,
        priceCache: purgedCache,
        lastSnapshot: existingState.snapshot,
        groupSnapshots,
        discoveredTabs: existingState.discoveredTabs,
        savedAt: now,
      };

      const selectOpts: Parameters<typeof selectGroupsToScan>[2] = {
        mode,
        ttlMs,
        now,
      };
      if (options.singleGroupId !== undefined) {
        selectOpts.singleGroupId = options.singleGroupId;
      }
      const groupsToScan = selectGroupsToScan(enabledGroups, groupSnapshots, selectOpts);

      const mergeEnabledList =
        mode === 'single' && options.singleGroupId && !enabledGroups.includes(options.singleGroupId)
          ? [...enabledGroups, options.singleGroupId]
          : enabledGroups;

      // Nothing stale/missing -> emit fresh merged summary immediately (0 HTTP requests!)
      if (groupsToScan.length === 0) {
        const merged = mergeGroupSnapshots(groupSnapshots, mergeEnabledList, {
          tabName: tabFilter,
          prices: currentCache.priceCache,
          previousSnapshot: previousHistory,
          rates,
        });
        await this.emitProgress({
          status: 'done',
          pricedCount: merged.summary.pricedCount,
          unpricedCount: merged.summary.unpricedCount,
          totalCount: merged.items.length,
          nextRequestInMs: 0,
          ...(merged.lastScannedAt !== undefined ? { lastScannedAt: merged.lastScannedAt } : {}),
          accountName,
          tabName: tabFilter,
          foundCount: merged.items.length,
          totalValueExalted: merged.summary.totalExalted,
          totalValueDivine: merged.summary.totalDivine,
          ...(merged.summary.deltaExalted !== undefined
            ? { deltaExalted: merged.summary.deltaExalted }
            : {}),
          truncated: merged.truncated,
          totalReported: merged.totalReported,
          discoveredTabs: merged.discoveredTabs,
          scanMode: mode,
          groupIndex: 0,
          groupTotal: 0,
          priceRaresViaTrade2: false,
        });
        return;
      }

      // Strategy "1 global search first" for normal/full scans (`mode !== 'single'`):
      // avoids firing 8-15 separate `/api/trade2/search` requests when total <= 100
      // and guarantees Ritual / Fragments / specialized tabs are never skipped.
      let usedGlobalSingleSearch = false;
      if (mode !== 'single') {
        const globalProg: StashScanProgress = {
          status: 'fetching-tab',
          pricedCount: 0,
          totalCount: 0,
          nextRequestInMs: 0,
          accountName,
          tabName: '',
          discoveredTabs: currentCache.discoveredTabs,
          scanMode: mode,
          priceRaresViaTrade2: false,
        };
        await this.emitProgress(globalProg);

        const globalRes = await tradeClient.searchPublicStashTab({
          league,
          accountName,
          onlyUnpriced,
          partitionOnTruncate: false,
          skipFetchIfTruncated: true,
          allowAscPass: true,
          skip429Retry: true,
          signal,
          waitBeforeNextBatch: async (policy) => {
            const minDelay =
              policy === DEFAULT_TRADE_SEARCH_POLICY
                ? MIN_ACCOUNT_SEARCH_DELAY_MS
                : 600;
            await this.waitForBackgroundSlot(
              [policy, ...STASH_RATE_LIMIT_POLICIES],
              globalProg,
              signal,
              rateLimiter,
              minDelay,
            );
          },
          onBatchProgress: (fetched, total) => {
            void this.emitProgress({
              ...globalProg,
              status: 'fetching-tab',
              pricedCount: fetched,
              totalCount: total,
            });
          },
        });
        await persistRateLimit();
        throwIfAborted(signal);

        console.info(
          `[StashScan] globalSearch mode=${mode} totalHits=${globalRes.totalHits} truncated=${globalRes.truncated} fetched=${globalRes.entries.length}`,
        );

        if (!globalRes.truncated && globalRes.totalHits <= 100) {
          usedGlobalSingleSearch = true;
          const scannedAt = Date.now();
          const allGlobalItems = globalRes.entries
            .map((raw) => convertTrade2FetchToStashEntry(raw, statMatcher))
            .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

          const plan = planStashPricing(
            allGlobalItems,
            currentCache.priceCache,
            rates,
            scannedAt,
            {
              ttlMs: DEFAULT_STASH_PRICE_TTL_MS,
              staticData: tradeData.static,
              uniquePrices,
              priceRaresViaTrade2: false,
            },
          );
          currentCache.priceCache = plan.mergedCache;

          const partitioned = partitionEntriesIntoGroupSnapshots(allGlobalItems, scannedAt, {
            truncated: false,
          });
          for (const [gid, gSnap] of Object.entries(partitioned)) {
            if (gSnap) {
              groupSnapshots[gid as StashScanGroupId] = gSnap;
            }
          }
          currentCache.groupSnapshots = groupSnapshots;

          const mergedGlobal = mergeGroupSnapshots(groupSnapshots, mergeEnabledList, {
            tabName: tabFilter,
            prices: currentCache.priceCache,
            previousSnapshot: previousHistory,
            rates,
          });
          currentCache.discoveredTabs = mergedGlobal.discoveredTabs;
          currentCache.lastSnapshot = buildStashScanSnapshot({
            league,
            accountName,
            tabName: tabFilter,
            items: mergedGlobal.items,
            priceCache: currentCache.priceCache,
            rates,
            scannedAt,
            discoveredTabs: mergedGlobal.discoveredTabs,
            truncated: false,
            totalReported: globalRes.totalReported,
            pendingCount: 0,
          });
          await this.saveCache(currentCache);
        } else {
          console.info(
            `[StashScan] falling back to disjoint category scan (reason: totalHits=${globalRes.totalHits} truncated=${globalRes.truncated})`,
          );
        }
      }

      // Disjoint, minimal Trade2 search fallback (only when `globalTotal > 100` OR `mode === 'single'`)
      if (!usedGlobalSingleSearch) {
        const querySpecs = buildDisjointSearchSpecs(groupsToScan, {
          singleGroup: mode === 'single',
        });
        console.info(
          `[StashScan] categoryScan mode=${mode} groups=${groupsToScan.join(',')} specs=${querySpecs.map((s) => s.label).join(',')}`,
        );
        if (querySpecs.length > 0) {
          const singleGroupId = mode === 'single' ? groupsToScan[0] : undefined;
          const progressBase: StashScanProgress = {
            status: 'fetching-tab',
            pricedCount: 0,
            totalCount: 0,
            nextRequestInMs: 0,
            accountName,
            tabName: '',
            discoveredTabs: currentCache.discoveredTabs,
            scanMode: mode,
            ...(singleGroupId ? { activeGroupId: singleGroupId } : {}),
            groupIndex: 1,
            groupTotal: querySpecs.length,
            categoryIndex: 1,
            categoryTotal: querySpecs.length,
            priceRaresViaTrade2: false,
          };
          await this.emitProgress(progressBase);

          await this.waitForBackgroundSlot(
            STASH_RATE_LIMIT_POLICIES,
            progressBase,
            signal,
            rateLimiter,
            MIN_ACCOUNT_SEARCH_DELAY_MS,
          );

          const catRes = await tradeClient.searchPublicStashCategories({
            league,
            accountName,
            categories: [],
            querySpecs,
            onlyUnpriced,
            skip429Retry: true,
            signal,
            onCategoryProgress: (catIdx, catTotal) => {
              progressBase.groupIndex = catIdx;
              progressBase.categoryIndex = catIdx;
              progressBase.categoryTotal = catTotal;
              void this.emitProgress({
                ...progressBase,
                status: 'fetching-tab',
                groupIndex: catIdx,
                categoryIndex: catIdx,
                categoryTotal: catTotal,
              });
            },
            waitBeforeNextBatch: async (policy) => {
              const isSearchPolicy = policy.toLowerCase().includes('search');
              await this.waitForBackgroundSlot(
                [policy, ...STASH_RATE_LIMIT_POLICIES],
                progressBase,
                signal,
                rateLimiter,
                isSearchPolicy ? MIN_ACCOUNT_SEARCH_DELAY_MS : MIN_BACKGROUND_DELAY_MS,
              );
            },
            onBatchProgress: (fetched, total) => {
              progressBase.groupItemsCount = fetched;
              void this.emitProgress({
                ...progressBase,
                status: 'fetching-tab',
                groupItemsCount: fetched,
                pricedCount: fetched,
                totalCount: total,
              });
            },
          });
          await persistRateLimit();
          throwIfAborted(signal);

          const scannedAt = Date.now();
          const fetchedItems = catRes.entries
            .map((raw) => convertTrade2FetchToStashEntry(raw, statMatcher))
            .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

          const plan = planStashPricing(
            fetchedItems,
            currentCache.priceCache,
            rates,
            scannedAt,
            {
              ttlMs: DEFAULT_STASH_PRICE_TTL_MS,
              staticData: tradeData.static,
              uniquePrices,
              priceRaresViaTrade2: false,
            },
          );
          currentCache.priceCache = plan.mergedCache;

          if (singleGroupId) {
            groupSnapshots[singleGroupId] = {
              groupId: singleGroupId,
              scannedAt,
              items: fetchedItems,
              totalReported: catRes.totalReported,
              truncated: catRes.truncated,
            };
          } else {
            const partitioned = partitionEntriesIntoGroupSnapshots(fetchedItems, scannedAt, {
              truncated: catRes.truncated,
            });
            for (const [gid, gSnap] of Object.entries(partitioned)) {
              if (gSnap) {
                groupSnapshots[gid as StashScanGroupId] = gSnap;
              }
            }
          }
          currentCache.groupSnapshots = groupSnapshots;

          const mergedCat = mergeGroupSnapshots(groupSnapshots, mergeEnabledList, {
            tabName: tabFilter,
            prices: currentCache.priceCache,
            previousSnapshot: previousHistory,
            rates,
          });
          currentCache.discoveredTabs = mergedCat.discoveredTabs;
          currentCache.lastSnapshot = buildStashScanSnapshot({
            league,
            accountName,
            tabName: tabFilter,
            items: mergedCat.items,
            priceCache: currentCache.priceCache,
            rates,
            scannedAt,
            discoveredTabs: mergedCat.discoveredTabs,
            truncated: mergedCat.truncated,
            totalReported: mergedCat.totalReported,
            pendingCount: 0,
          });
          await this.saveCache(currentCache);
        }
      }

      // Auto-price small leftovers (`<= 15` items, e.g. trial keys) in the same pass
      let postMerged = mergeGroupSnapshots(groupSnapshots, mergeEnabledList, {
        tabName: tabFilter,
        prices: currentCache.priceCache,
        previousSnapshot: previousHistory,
        rates,
      });
      if (mode !== 'single') {
        const autoQueue = selectUnpricedItemsForTrade2(
          postMerged.items,
          currentCache.priceCache,
          null,
        );
        if (
          autoQueue.length > 0 &&
          autoQueue.length <= AUTO_PRICE_UNPRICED_MAX_ITEMS &&
          rateLimiter.getBlockedUntilMs(STASH_RATE_LIMIT_POLICIES) <= Date.now()
        ) {
          await this.runTrade2PricingQueue({
            queue: autoQueue,
            allItems: postMerged.items,
            currentCache,
            baseProg: {
              status: 'pricing',
              pricedCount: 0,
              unpricedCount: autoQueue.length,
              totalCount: autoQueue.length,
              nextRequestInMs: 0,
              accountName,
              tabName: '',
              discoveredTabs: postMerged.discoveredTabs,
              truncated: postMerged.truncated,
              totalReported: postMerged.totalReported,
              priceRaresViaTrade2: true,
            },
            league,
            accountName,
            tabName: '',
            discoveredTabs: postMerged.discoveredTabs,
            truncated: postMerged.truncated,
            totalReported: postMerged.totalReported,
            signal,
            resources,
          });
          postMerged = mergeGroupSnapshots(groupSnapshots, mergeEnabledList, {
            tabName: tabFilter,
            prices: currentCache.priceCache,
            previousSnapshot: previousHistory,
            rates,
          });
        }
      }

      // Record history ONLY on a complete, non-truncated, non-partial, error-free scan
      const finishedAt = Date.now();
      const hasGroupError = ALL_STASH_GROUP_IDS.some((id) => Boolean(groupSnapshots[id]?.error));
      if (mode !== 'single' && !postMerged.truncated && !hasGroupError && !signal.aborted) {
        await this.recordHistory(
          buildHistoryEntryFromSummary(league, finishedAt, postMerged.summary),
        );
        for (const listener of this.fullScanListeners) {
          listener(finishedAt);
        }
      }
      await this.emitProgress({
        status: 'done',
        pricedCount: postMerged.summary.pricedCount,
        unpricedCount: postMerged.summary.unpricedCount,
        totalCount: postMerged.items.length,
        nextRequestInMs: 0,
        lastScannedAt: finishedAt,
        accountName,
        tabName: '',
        foundCount: postMerged.items.length,
        totalValueExalted: postMerged.summary.totalExalted,
        totalValueDivine: postMerged.summary.totalDivine,
        ...(postMerged.summary.deltaExalted !== undefined
          ? { deltaExalted: postMerged.summary.deltaExalted }
          : {}),
        truncated: postMerged.truncated,
        totalReported: postMerged.totalReported,
        discoveredTabs: postMerged.discoveredTabs,
        scanMode: mode,
        priceRaresViaTrade2: false,
      });
    } catch (err) {
      if (isAbortError(err)) {
        const snap = currentCache.lastSnapshot;
        await this.emitProgress({
          status: 'idle',
          pricedCount: snap?.pricedCount ?? this.progress.pricedCount,
          unpricedCount: snap?.unpricedCount ?? 0,
          totalCount: snap?.items.length ?? this.progress.totalCount,
          nextRequestInMs: 0,
          ...(snap?.scannedAt !== undefined ? { lastScannedAt: snap.scannedAt } : {}),
          ...(snap?.tabName !== undefined ? { tabName: snap.tabName } : {}),
          ...(snap?.accountName !== undefined ? { accountName: snap.accountName } : {}),
          ...(snap ? { foundCount: snap.items.length } : {}),
          ...(snap ? { totalValueExalted: snap.totalValueExalted } : {}),
          ...(snap ? { totalValueDivine: snap.totalValueDivine } : {}),
          discoveredTabs: currentCache.discoveredTabs,
        });
        return;
      }

      if (persistRateLimitFn) {
        await persistRateLimitFn();
      }
      const isRl = isRateLimitFailure(err);
      const blockedUntil =
        isRl && activeRateLimiter
          ? resolveBlockedUntilMs(err, activeRateLimiter)
          : 0;
      const waitMs = blockedUntil > Date.now() ? blockedUntil - Date.now() : 0;
      const msg = isRl
        ? `Rate-limit GGG (HTTP 429${waitMs > 0 ? ` · ${Math.max(1, Math.ceil(waitMs / 1000))}s` : ''})`
        : err instanceof Error
          ? err.message
          : String(err);

      await this.emitProgress({
        ...this.progress,
        status: 'error',
        nextRequestInMs: waitMs,
        ...(blockedUntil > Date.now()
          ? {
              resumeAtMs: blockedUntil,
              pauseReason: 'rate-limit' as const,
              pauseReasonLabel: 'HTTP 429',
            }
          : {}),
        lastError: msg,
        discoveredTabs: currentCache.discoveredTabs,
      });
    } finally {
      if (this.abortController === controller) {
        this.abortController = null;
      }
      this.isRunning = false;
    }
  }
}

export const stashScannerService = new StashScannerService();
