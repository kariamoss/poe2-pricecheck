import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  InvalidPoE2ItemError,
  RateLimitExceededError,
  TradeClientError,
  checkRecombinatorCompatibility,
  compareListingMods,
  computeAffixBalance,
  getExchangePairStats,
  isAbortError,
  isRecombinatorItemEligible,
  mergeRuneshapeScans,
  parseRitualTributeFromClipboard,
  parseRuneshapeLines,
  priceRuneshapeEntries,
  reorientOrderbook,
  resolveExactBaseType,
  type ActualProceedsOverridesMap,
  type CurrencyExchangeSnapshot,
  type CurrencyOptimizerConfig,
  type CurrencySearchEntry,
  type CurrencyTargetName,
  type ListingModComparisonResult,
  type MetaWeights,
  type ParsedExchangeOrderbook,
  type ParsedItem,
  type RecombinatorComboEvaluation,
  type RuneshapeParsedLine,
  type RuneshapePricedEntry,
  type RuneshapeResolvedOverride,
  type RuneshapeTradeStatus,
  type TradeAuthStatus,
  type TradeIndexedOption,
  type TradePriceOption,
  type TradeRarityOption,
  type TradeSearchStatus,
  type UniquePricesSnapshot,
  type WellOfSoulsEvaluation,
  type WellOfSoulsOption,
} from '@poe2-pricecheck/core';
import { BUNDLED_META_WEIGHTS } from './services/meta-weights-bundle.js';
import {
  checkElevationMismatch,
  clearWellAnchor,
  copyTextToClipboard,
  emitToInspector,
  getAutostartEnabled,
  getOverlayVersion,
  getStartupContext,
  hideAndRefocusGame,
  hideInspectorWindow,
  hideToTray,
  openExternalReleaseUrl,
  openExternalTradeUrl,
  positionOverlayForOrderbook,
  positionOverlayForWell,
  resizeOverlayHeight,
  scanRitualTribute,
  scanRuneshapeCombinations,
  scanWellOfSouls,
  setAutostartEnabled,
  setActiveView,
  setOnboardingActive,
  setPinned,
  setTrayLocale,
  setTrayUpdateAvailable,
  showOnboardingCentered,
  type CursorOcrPayload,
  type ElevationStatus,
  type InspectorHoverEvent,
  type ItemCapturedEvent,
  type Poe2LifecycleEvent,
  type RitualScanResult,
  type RuneshapeScanEvent,
  type WellOfSoulsScanResult,
  type WindowRect,
} from './adapters/tauri-win32.js';
import { DeferredBootCoordinator } from './utils/startup-lifecycle.js';
import { CurrencyCard } from './components/CurrencyCard.js';
import {
  CurrencyExchangePanel,
  type ExchangePanelTab,
} from './components/CurrencyExchangePanel.js';
import { CurrencyQuickSearch } from './components/CurrencyQuickSearch.js';
import { EstimateBanner, type SearchPhase } from './components/EstimateBanner.js';
import { FooterBar, type FooterCacheState } from './components/FooterBar.js';
import { HeaderBar } from './components/HeaderBar.js';
import { HomeReadyCard } from './components/HomeReadyCard.js';
import { RecentScansCard } from './components/RecentScansCard.js';
import { ItemFilterCard } from './components/ItemFilterCard.js';
import { MarketListings } from './components/MarketListings.js';
import { OnboardingCard } from './components/OnboardingCard.js';
import {
  RuneshapePanel,
  type RuneshapeHistoryEntry,
} from './components/RuneshapePanel.js';
import {
  RecombinatorPanel,
  type RecombinatorItemSide,
} from './components/RecombinatorPanel.js';
import { RitualFavourBanner } from './components/RitualFavourBanner.js';
import { SettingsDrawer } from './components/SettingsDrawer.js';
import {
  StashWealthPanel,
  type OptimizerLiveOffersContext,
  type StashPanelSubTab,
} from './components/StashWealthPanel.js';
import { UpdateBanner } from './components/UpdateBanner.js';
import {
  pricecheckService,
  type PricecheckOutcome,
  type ProvisionalNinjaEstimate,
  type RateLimitSnapshot,
  type RecombinatorComboEstimate,
  type WellOptionPriceEstimate,
} from './services/pricecheck-service.js';
import { stashScannerService } from './services/stash-scanner-service.js';
import { UpdateService, type UpdateState } from './update-service.js';
import { DEFAULT_USER_SETTINGS, type LanguageSetting, type UserSettings } from './services/user-settings.js';
import {
  I18nProvider,
  resolveLocale,
  translate,
  type Locale,
  type TranslationKey,
  type TranslationParams,
} from './i18n/index.js';
import {
  applySelectionPreset,
  applyTolerancePreset,
  buildFilterOverrides,
  buildInitialFilterRows,
  findMedianGroupKey,
  formatAmountNumber,
  formatShortCurrency,
  fuzzyPctToTolerancePreset,
  groupMarketListings,
  toggleFilterRow,
  type FilterRow,
  type PriceGroup,
  type SelectionPresetKind,
  type TolerancePresetKind,
} from './utils/filter-state.js';
import {
  computeItemFingerprint,
  getHistoryEntryFingerprint,
  getHistoryItemDisplayName,
  isSameHistoryItem,
  updateItemHistoryEntry,
  upsertItemHistory,
  type ItemHistoryEntry,
  type RitualUiState,
  type WellOfSoulsUiState,
} from './utils/item-history.js';
import {
  storeLiveOrderbookInCache,
  type LiveOrderbooksByPair,
} from './utils/live-orderbook-cache.js';

const BASE_OVERLAY_WIDTH = 600;
const STASH_INVENTORY_WIDTH = 620;
const STASH_INVENTORY_MAX_HEIGHT = 620;
const STASH_OPTIMIZER_WIDTH = 820;
const STASH_OPTIMIZER_MAX_HEIGHT = 700;
const EXCHANGE_OVERLAY_WIDTH = 680;
const SETTINGS_OVERLAY_WIDTH = 780;
const SETTINGS_OVERLAY_HEIGHT = 700;

function formatCachedPriceForRecombinator(outcome: PricecheckOutcome): {
  displayPrice: string;
  estimatedExalted?: number | undefined;
} {
  const est = outcome.estimate;
  if (est?.hasEstimate && est.estimated) {
    const raw = est.estimated.rawAmount ?? est.estimated.amount;
    return {
      displayPrice: `~${formatAmountNumber(raw, est.estimated.currency)} ${formatShortCurrency(est.estimated.currency)}`,
      estimatedExalted: est.estimatedExalted,
    };
  }
  if (est?.nativeFloorPrice) {
    return {
      displayPrice: `~${formatAmountNumber(est.nativeFloorPrice.amount, est.nativeFloorPrice.currency)} ${formatShortCurrency(est.nativeFloorPrice.currency)}`,
      estimatedExalted: est.estimatedExalted,
    };
  }
  return { displayPrice: '? ex' };
}

function buildRecombinatorSide(outcome: PricecheckOutcome): RecombinatorItemSide {
  const cached = formatCachedPriceForRecombinator(outcome);
  return {
    rawText: outcome.item.rawText,
    item: outcome.item,
    displayName: getHistoryItemDisplayName(outcome.item),
    baseType: resolveExactBaseType(outcome.item),
    itemLevel: outcome.item.itemLevel,
    displayPrice: cached.displayPrice,
    estimatedExalted: cached.estimatedExalted,
  };
}

function formatErrorMessage(err: unknown, locale: Locale): { title: string; detail: string } {
  if (err instanceof InvalidPoE2ItemError) {
    return {
      title: translate(locale, 'error.invalidItemTitle'),
      detail: err.message,
    };
  }
  if (err instanceof RateLimitExceededError) {
    const secs = Math.max(1, Math.ceil(err.retryAfterMs / 1000));
    return {
      title: translate(locale, 'error.rateLimitTitle'),
      detail: translate(locale, 'error.rateLimitDetail', { secs, policy: err.policy }),
    };
  }
  if (err instanceof TradeClientError) {
    return {
      title: translate(locale, 'error.apiTitle', { status: err.status ?? '?' }),
      detail: err.message,
    };
  }
  if (err instanceof Error) {
    return {
      title: translate(locale, 'error.pricecheckTitle'),
      detail: err.message,
    };
  }
  return {
    title: translate(locale, 'error.unexpectedTitle'),
    detail: String(err),
  };
}

export function App() {
  const [cacheState, setCacheState] = useState<FooterCacheState>({
    status: 'loading',
    message: translate(resolveLocale(DEFAULT_USER_SETTINGS.language), 'footer.loadingCaches'),
  });
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_USER_SETTINGS);
  const activeLocale = useMemo<Locale>(
    () => resolveLocale(settings.language),
    [settings.language],
  );
  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) => translate(activeLocale, key, params),
    [activeLocale],
  );
  const [activeMetaWeights, setActiveMetaWeights] = useState<MetaWeights>(BUNDLED_META_WEIGHTS);
  const [rateLimit, setRateLimit] = useState<RateLimitSnapshot>({
    searchUtilization: 0,
    fetchUtilization: 0,
    maxUtilization: 0,
    cooldownMs: 0,
  });

  const [elevation, setElevation] = useState<ElevationStatus | null>(null);
  const [isPinned, setIsPinned] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsOpenAdvanced, setSettingsOpenAdvanced] = useState(false);
  const [recentsOpen, setRecentsOpen] = useState(false);
  const [shortcutsForced, setShortcutsForced] = useState(false);
  const [focusPoeSessId, setFocusPoeSessId] = useState(false);
  const [focusUpdateSection, setFocusUpdateSection] = useState(false);
  const [converterOpen, setConverterOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [appVersion, setAppVersion] = useState('1.8.0');
  const [autostartEnabled, setAutostartEnabledState] = useState(false);
  const [poe2Running, setPoe2Running] = useState(false);
  const [updateState, setUpdateState] = useState<UpdateState>({
    status: 'idle',
    currentVersion: '1.8.0',
    canInstallInApp: false,
    usedFallback: false,
    progressPct: 0,
    downloadedBytes: 0,
    totalBytes: 0,
  });

  const [isPricing, setIsPricing] = useState(false);
  const [searchPhase, setSearchPhase] = useState<SearchPhase>('idle');
  const [provisionalEstimate, setProvisionalEstimate] =
    useState<ProvisionalNinjaEstimate | null>(null);
  const [searchReadyInfo, setSearchReadyInfo] = useState<{
    totalHits: number;
    tradeUrl: string;
  } | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [outcome, setOutcome] = useState<PricecheckOutcome | null>(null);
  const [wellOfSouls, setWellOfSouls] = useState<WellOfSoulsUiState | null>(null);
  const [ritualState, setRitualState] = useState<RitualUiState | null>(null);
  const [runeshapeOpen, setRuneshapeOpen] = useState(false);
  const [runeshapeLines, setRuneshapeLines] = useState<RuneshapeParsedLine[]>([]);
  const [runeshapeScanning, setRuneshapeScanning] = useState(false);
  const [runeshapeNotice, setRuneshapeNotice] = useState<string | null>(null);
  const [runeshapeMergeInfo, setRuneshapeMergeInfo] = useState<{
    addedCount: number;
    overlapCount: number;
  } | null>(null);
  const [runeshapeOverrides, setRuneshapeOverrides] = useState<
    Record<string, RuneshapeResolvedOverride>
  >({});
  const [runeshapeTradeStates, setRuneshapeTradeStates] = useState<
    Record<string, { status: RuneshapeTradeStatus; error?: string; tradeUrl?: string }>
  >({});
  const [runeshapeHistory, setRuneshapeHistory] = useState<RuneshapeHistoryEntry[]>([]);
  const [uniquePricesSnap, setUniquePricesSnap] = useState<UniquePricesSnapshot | null>(null);
  const runeshapeLinesRef = useRef(runeshapeLines);
  runeshapeLinesRef.current = runeshapeLines;
  const runeshapeOpenRef = useRef(runeshapeOpen);
  runeshapeOpenRef.current = runeshapeOpen;
  const runeshapeOverridesRef = useRef(runeshapeOverrides);
  runeshapeOverridesRef.current = runeshapeOverrides;
  const [lockedWellRect, setLockedWellRect] = useState<WindowRect | null>(null);
  const [errorBanner, setErrorBanner] = useState<{
    title: string;
    detail: string;
    kind?: 'capture-failed';
  } | null>(null);
  const [history, setHistory] = useState<ItemHistoryEntry[]>([]);
  const [historyIndex, setHistoryIndex] = useState(0);

  // Interactive query & filter controls
  const [filterRows, setFilterRows] = useState<FilterRow[]>([]);
  const [activeSelection, setActiveSelection] = useState<SelectionPresetKind | null>('auto');
  const [activeTolerance, setActiveTolerance] = useState<TolerancePresetKind | null>(
    fuzzyPctToTolerancePreset(DEFAULT_USER_SETTINGS.defaultFuzzyPct),
  );
  const [priceOption, setPriceOption] = useState<TradePriceOption>(
    DEFAULT_USER_SETTINGS.defaultPriceOption,
  );
  const [status, setStatus] = useState<TradeSearchStatus>(DEFAULT_USER_SETTINGS.defaultStatus);
  const [indexed, setIndexed] = useState<TradeIndexedOption>(DEFAULT_USER_SETTINGS.defaultIndexed);
  const [activeFuzzyPct, setActiveFuzzyPct] = useState<number>(
    DEFAULT_USER_SETTINGS.defaultFuzzyPct,
  );
  const [isDirty, setIsDirty] = useState(false);

  // Listing inspector state (rendered in dedicated secondary Tauri window)
  const [inspectedGroupKey, setInspectedGroupKey] = useState<string | null>(null);
  const [inspectedPinned, setInspectedPinned] = useState(false);
  const inspectedPinnedRef = useRef(inspectedPinned);
  inspectedPinnedRef.current = inspectedPinned;
  const closeInspectorTimerRef = useRef<number | null>(null);

  // Recombinator analyzer state (0 Trade2 calls on open)
  const [recombinatorOpen, setRecombinatorOpen] = useState(false);
  const [exchangeOpen, setExchangeOpen] = useState(false);
  const lastSizedViewRef = useRef<'pricecheck' | 'stash-inventory' | 'stash-optimizer' | 'exchange' | 'settings'>('pricecheck');
  const lastWindowSizeRef = useRef<{ width: number; height: number }>({
    width: BASE_OVERLAY_WIDTH,
    height: 420,
  });
  const [panelSizeStyle, setPanelSizeStyle] = useState<CSSProperties | undefined>(undefined);
  const [panelContentFade, setPanelContentFade] = useState(false);
  const windowTransitionTimersRef = useRef<number[]>([]);
  const panelAnimRafRef = useRef<number | null>(null);
  const pendingShrinkRef = useRef<{ desiredHeight: number; desiredWidth: number | undefined } | null>(null);
  const lastSentResizeRef = useRef<{ width: number; height: number; wellKey: string } | null>(null);
  const lastScanSeqRef = useRef(0);
  const cancelPendingResizeAnimation = useCallback(() => {
    for (const tId of windowTransitionTimersRef.current) {
      window.clearTimeout(tId);
    }
    windowTransitionTimersRef.current = [];
    if (panelAnimRafRef.current !== null) {
      cancelAnimationFrame(panelAnimRafRef.current);
      panelAnimRafRef.current = null;
    }
    pendingShrinkRef.current = null;
    setPanelSizeStyle(undefined);
    setPanelContentFade(false);
  }, []);
  useEffect(() => {
    return () => {
      for (const tId of windowTransitionTimersRef.current) {
        window.clearTimeout(tId);
      }
      windowTransitionTimersRef.current = [];
      if (panelAnimRafRef.current !== null) {
        cancelAnimationFrame(panelAnimRafRef.current);
        panelAnimRafRef.current = null;
      }
      pendingShrinkRef.current = null;
    };
  }, []);
  const [stashOpen, setStashOpen] = useState(false);
  const [stashSubTab, setStashSubTab] = useState<StashPanelSubTab>('inventory');
  const [exchangeBackTarget, setExchangeBackTarget] = useState<'none' | 'card' | 'optimizer'>('none');
  const [exchangeTab, setExchangeTab] = useState<ExchangePanelTab>('router');
  const [exchangeHaveId, setExchangeHaveId] = useState('divine');
  const [exchangeWantId, setExchangeWantId] = useState('exalted');
  const [exchangeAmount, setExchangeAmount] = useState(1);
  const [exchangeQtySide, setExchangeQtySide] = useState<'have' | 'want'>('have');
  const exchangePairRef = useRef({
    haveId: 'divine',
    wantId: 'exalted',
    qty: 1,
    qtySide: 'have' as 'have' | 'want',
  });
  useEffect(() => {
    exchangePairRef.current = {
      haveId: exchangeHaveId,
      wantId: exchangeWantId,
      qty: exchangeAmount,
      qtySide: exchangeQtySide,
    };
  }, [exchangeAmount, exchangeHaveId, exchangeQtySide, exchangeWantId]);
  const [exchangeSnapshot, setExchangeSnapshot] = useState<CurrencyExchangeSnapshot | null>(() =>
    pricecheckService.getActiveExchangeSnapshot(),
  );
  const [liveOrderbook, setLiveOrderbook] = useState<ParsedExchangeOrderbook | null>(null);
  const [liveOrderbookOcrDebug, setLiveOrderbookOcrDebug] = useState<CursorOcrPayload | null>(null);
  const [liveOrderbookUpdatedAt, setLiveOrderbookUpdatedAt] = useState<number | null>(null);
  const [liveOrderbooksByPair, setLiveOrderbooksByPair] = useState<LiveOrderbooksByPair>({});
  const [optimizerLiveContext, setOptimizerLiveContext] = useState<OptimizerLiveOffersContext | null>(null);
  const actualProceedsOverrides = useMemo<ActualProceedsOverridesMap>(
    () => settings.actualProceedsOverrides ?? {},
    [settings.actualProceedsOverrides],
  );
  const handleUpdateActualProceeds = useCallback((next: ActualProceedsOverridesMap) => {
    setSettings((prev) => ({ ...prev, actualProceedsOverrides: next }));
    void pricecheckService
      .updateSettings({ ...settingsRef.current, actualProceedsOverrides: next })
      .catch(() => {
        // Keep optimistic trade confirmations in memory
      });
  }, []);

  const handleFinishOptimizerSession = useCallback(
    (doneOnly: ActualProceedsOverridesMap) => {
      const finishedAt = Date.now();
      const remaining: ActualProceedsOverridesMap = {};
      for (const [k, v] of Object.entries(settingsRef.current.actualProceedsOverrides ?? {})) {
        if (!v.done) {
          remaining[k] = v;
        }
      }
      const nextSettings: UserSettings = {
        ...settingsRef.current,
        actualProceedsOverrides: remaining,
        stashLocalAdjustedAt: finishedAt,
      };
      setSettings((prev) => ({
        ...prev,
        actualProceedsOverrides: remaining,
        stashLocalAdjustedAt: finishedAt,
      }));
      void pricecheckService.updateSettings(nextSettings).catch(() => {
        // Ignore persistence errors outside Tauri
      });
      void stashScannerService.commitConfirmedTrades(
        doneOnly,
        pricecheckService.getActiveRates() ?? null,
      );
    },
    [],
  );

  useEffect(() => {
    return stashScannerService.subscribeFullScanComplete((finishedAt) => {
      const current = settingsRef.current;
      const cleanedOverrides: ActualProceedsOverridesMap = {};
      for (const [k, v] of Object.entries(current.actualProceedsOverrides ?? {})) {
        if (v.timestamp && v.timestamp > finishedAt) {
          cleanedOverrides[k] = v;
        }
      }
      const nextSettings: UserSettings = {
        ...current,
        actualProceedsOverrides: cleanedOverrides,
      };
      delete nextSettings.stashLocalAdjustedAt;
      setSettings(nextSettings);
      void pricecheckService.updateSettings(nextSettings).catch(() => {
        // Ignore persistence errors outside Tauri
      });
    });
  }, []);
  const liveOrderbookRef = useRef<ParsedExchangeOrderbook | null>(null);
  const optimizerLiveContextRef = useRef<OptimizerLiveOffersContext | null>(null);
  useEffect(() => {
    liveOrderbookRef.current = liveOrderbook;
  }, [liveOrderbook]);
  useEffect(() => {
    optimizerLiveContextRef.current = optimizerLiveContext;
  }, [optimizerLiveContext]);
  const [failedOcrDebug, setFailedOcrDebug] = useState<CursorOcrPayload | null>(null);
  const [showFailedOcrDebug, setShowFailedOcrDebug] = useState(false);
  const [copiedFailedOcrFlash, setCopiedFailedOcrFlash] = useState(false);
  const [liveSpreadsVersion, setLiveSpreadsVersion] = useState(0);
  const [recombinatorPartnerRawText, setRecombinatorPartnerRawText] = useState('');
  const [recombinatorEstimates, setRecombinatorEstimates] = useState<
    Record<string, RecombinatorComboEstimate>
  >({});

  const lastPoeHwndRef = useRef<number | null>(null);
  const lastCursorRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lockedWellRectRef = useRef<WindowRect | null>(null);
  const requestIdRef = useRef(0);
  const wellReqIdRef = useRef(0);
  const activeAbortRef = useRef<AbortController | null>(null);
  const historyIndexRef = useRef(historyIndex);
  historyIndexRef.current = historyIndex;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const initialOnboardingCheckedRef = useRef(false);
  const bootCoordinatorRef = useRef(new DeferredBootCoordinator());
  const appVersionRef = useRef('1.8.0');
  const updateServiceRef = useRef<UpdateService | null>(null);
  if (!updateServiceRef.current) {
    updateServiceRef.current = new UpdateService({
      currentVersion: appVersionRef.current,
      configuredMetaUrl: () => settingsRef.current.remoteMetaWeightsUrl,
      fallbackCheck: (version, opts) => pricecheckService.checkForUpdates(version, opts),
      onBeforeRelaunch: () => pricecheckService.flushPendingSettings(),
    });
  }

  useEffect(() => {
    const svc = updateServiceRef.current;
    if (!svc) return;
    const unsubscribe = svc.subscribe((next) => {
      setUpdateState(next);
    });
    return () => {
      unsubscribe();
      svc.dispose();
    };
  }, []);

  const shellRef = useRef<HTMLDivElement | null>(null);
  const headerWrapRef = useRef<HTMLDivElement | null>(null);
  const bodyElRef = useRef<HTMLElement | null>(null);
  const bodyInnerRef = useRef<HTMLDivElement | null>(null);
  const footerWrapRef = useRef<HTMLDivElement | null>(null);

  // Apply UI scale, Fontin theme, and locale synchronization across services & Rust tray
  useEffect(() => {
    document.documentElement.style.setProperty('--ui-scale', String(settings.uiScale));
    document.documentElement.setAttribute('data-font-style', 'poe2');
  }, [settings.uiScale]);

  useEffect(() => {
    pricecheckService.setLocale(activeLocale);
    updateServiceRef.current?.setLocale(activeLocale);
    void setTrayLocale(activeLocale);
  }, [activeLocale]);

  const handleChangeLanguageSetting = useCallback((next: LanguageSetting) => {
    const nextLocale = resolveLocale(next);
    pricecheckService.setLocale(nextLocale);
    updateServiceRef.current?.setLocale(nextLocale);
    void setTrayLocale(nextLocale);
    setSettings((prev) => ({ ...prev, language: next }));
    void pricecheckService
      .updateSettings({ ...settingsRef.current, language: next })
      .then((res) => {
        setSettings((prev) => ({ ...prev, language: res.settings.language }));
      })
      .catch(() => {
        // Keep optimistic language selection in memory
      });
  }, []);

  const handleUpdateOptimizerConfig = useCallback((next: CurrencyOptimizerConfig) => {
    setSettings((prev) => ({ ...prev, optimizerConfig: next }));
    void pricecheckService
      .updateSettings({ ...settingsRef.current, optimizerConfig: next })
      .then((res) => {
        if (res.settings.optimizerConfig) {
          setSettings((prev) => ({ ...prev, optimizerConfig: res.settings.optimizerConfig! }));
        }
      })
      .catch(() => {
        // Keep optimistic optimizer config in memory
      });
  }, []);

  const handleBackFromExchange = useCallback(() => {
    const target = exchangeBackTarget;
    setExchangeOpen(false);
    setExchangeBackTarget('none');
    if (target === 'optimizer') {
      setStashSubTab('optimizer');
      setStashOpen(true);
    }
  }, [exchangeBackTarget]);

  const syncOutcomeToControls = useCallback(
    (
      result: PricecheckOutcome,
      selection: SelectionPresetKind | null,
      tolerance: TolerancePresetKind | null,
      presetRows?: FilterRow[],
    ) => {
      setOutcome(result);
      if (
        result.ladder.mode === 'trade-search' &&
        result.estimate?.hasEstimate &&
        result.estimate.estimatedExalted !== undefined &&
        !result.searchError
      ) {
        void stashScannerService.updateFromTrade2Estimate(
          result.item,
          result.estimate.estimatedExalted,
          result.estimate.confidence.score,
          result.rates,
        );
      }
      setPriceOption(result.searchParams.priceOption);
      setStatus(result.searchParams.status);
      setIndexed(result.searchParams.indexed);
      setActiveFuzzyPct(result.searchParams.fuzzyPct);
      setFilterRows(
        presetRows ??
          buildInitialFilterRows(
            result.item,
            result.ranking,
            result.ladder.appliedFilters,
            result.searchParams.fuzzyPct,
            resolveLocale(settingsRef.current.language),
          ),
      );
      setActiveSelection(selection);
      setActiveTolerance(tolerance);
      setIsDirty(false);
      setRateLimit(result.rateLimit);
      setInspectedGroupKey(null);
      setInspectedPinned(false);
      void hideInspectorWindow();
    },
    [],
  );

  const lockWellAnchor = useCallback((rect: WindowRect | null) => {
    lockedWellRectRef.current = rect;
    setLockedWellRect(rect);
    if (rect) {
      void positionOverlayForWell(rect);
    } else {
      void clearWellAnchor();
    }
  }, []);

  const restoreHistoryEntry = useCallback(
    (entry: ItemHistoryEntry) => {
      syncOutcomeToControls(
        entry.outcome,
        entry.activeSelection,
        entry.activeTolerance,
        entry.filterRows,
      );
      setPriceOption(entry.priceOption);
      setStatus(entry.status);
      setIndexed(entry.indexed);
      setActiveFuzzyPct(entry.activeFuzzyPct);
      setIsDirty(entry.isDirty);
      setErrorBanner(entry.errorBanner);
      setWellOfSouls(entry.wellOfSouls ?? null);
      setRitualState(entry.ritual ?? null);
      lockWellAnchor(entry.wellOfSouls?.wellPanelRect ?? null);
      setSettingsOpen(false);
      setRecombinatorOpen(false);
    },
    [lockWellAnchor, syncOutcomeToControls],
  );

  const runSync = useCallback(async (forceRefresh: boolean, skipOnboardingAutoShow = false) => {
    if (forceRefresh) {
      setConverterOpen(false);
    }
    const loc = resolveLocale(settingsRef.current.language);
    setCacheState({
      status: 'loading',
      message: translate(loc, forceRefresh ? 'footer.syncing' : 'footer.loading'),
    });
    try {
      const snapshot = await pricecheckService.initialize(forceRefresh);
      setCacheState({ status: 'ready', snapshot });
      setSettings(snapshot.settings);
      setActiveMetaWeights(snapshot.activeMetaWeights);
      setRateLimit(snapshot.rateLimit);
      setPriceOption(snapshot.settings.defaultPriceOption);
      setStatus(snapshot.settings.defaultStatus);
      setIndexed(snapshot.settings.defaultIndexed);
      setActiveFuzzyPct(snapshot.settings.defaultFuzzyPct);

      if (!forceRefresh && !skipOnboardingAutoShow && !initialOnboardingCheckedRef.current) {
        initialOnboardingCheckedRef.current = true;
        if (!snapshot.settings.hasCompletedOnboarding) {
          setOnboardingOpen(true);
          requestAnimationFrame(() => {
            void showOnboardingCentered();
          });
        }
      }
    } catch (err) {
      const formatted = formatErrorMessage(err, resolveLocale(settingsRef.current.language));
      setCacheState({ status: 'error', message: formatted.detail });

      if (!forceRefresh && !skipOnboardingAutoShow && !initialOnboardingCheckedRef.current) {
        initialOnboardingCheckedRef.current = true;
        if (!pricecheckService.getSettings().hasCompletedOnboarding) {
          setOnboardingOpen(true);
          requestAnimationFrame(() => {
            void showOnboardingCentered();
          });
        }
      }
    }
  }, []);

  const updateWellOptionEstimateInState = useCallback(
    (
      targetRawText: string,
      optionIndex: number,
      estimate: WellOptionPriceEstimate,
      applyUi: boolean,
    ) => {
      if (applyUi) {
        setWellOfSouls((prev) =>
          prev
            ? {
                ...prev,
                priceEstimates: {
                  ...prev.priceEstimates,
                  [optionIndex]: estimate,
                },
              }
            : prev,
        );
      }
      setHistory((prev) => {
        const idx = prev.findIndex((e) => e.rawText === targetRawText);
        if (idx < 0) return prev;
        return updateItemHistoryEntry(prev, idx, (existing) => {
          if (!existing.wellOfSouls) return existing;
          return {
            ...existing,
            wellOfSouls: {
              ...existing.wellOfSouls,
              priceEstimates: {
                ...existing.wellOfSouls.priceEstimates,
                [optionIndex]: estimate,
              },
            },
          };
        });
      });
    },
    [],
  );

  const runAutoWellPricing = useCallback(
    async (
      reqId: number,
      wellId: number,
      targetOutcome: PricecheckOutcome,
      evaluation: WellOfSoulsEvaluation,
      activeRows: FilterRow[],
      overrideParams?: {
        status: TradeSearchStatus;
        priceOption: TradePriceOption;
        indexed: TradeIndexedOption;
        fuzzyPct: number;
      },
    ) => {
      if (!settingsRef.current.autoEstimateWellChoice1) {
        return;
      }

      const goodOptions = evaluation.options.filter(
        (opt) => opt.resolved && opt.metaScore >= 2.0,
      );
      if (goodOptions.length === 0) {
        return;
      }

      const rawText = targetOutcome.item.rawText;
      const isCurrent = () => requestIdRef.current === reqId && wellReqIdRef.current === wellId;
      const activeOverrides = buildFilterOverrides(activeRows);

      let currentSnap = pricecheckService.getRateLimitSnapshot();
      for (const opt of goodOptions) {
        if (!isCurrent()) {
          return;
        }
        if (currentSnap.cooldownMs > 0 || currentSnap.maxUtilization >= 0.6) {
          return;
        }

        updateWellOptionEstimateInState(rawText, opt.index, { status: 'loading' }, isCurrent());
        const res = await pricecheckService.estimateWellOptionPrice({
          option: opt,
          baseItem: targetOutcome.item,
          baseRanking: targetOutcome.ranking,
          params: {
            ...(overrideParams ?? targetOutcome.searchParams),
            ...(targetOutcome.searchParams.rarityOption !== undefined
              ? { rarityOption: targetOutcome.searchParams.rarityOption }
              : {}),
            overrides: activeOverrides,
          },
          ...(targetOutcome.estimate?.estimatedExalted !== undefined
            ? { baseEstimatedExalted: targetOutcome.estimate.estimatedExalted }
            : {}),
        });
        updateWellOptionEstimateInState(rawText, opt.index, res.result, isCurrent());
        currentSnap = res.rateLimit;
        if (isCurrent()) {
          setRateLimit(res.rateLimit);
        }
      }
    },
    [updateWellOptionEstimateInState],
  );

  const runPricecheck = useCallback(
    async (
      rawText: string,
      triggerMeta?: { source: string; cursorX: number; cursorY: number },
    ) => {
      activeAbortRef.current?.abort();
      const abortController = new AbortController();
      activeAbortRef.current = abortController;
      const reqId = ++requestIdRef.current;
      const wellId = ++wellReqIdRef.current;

      setErrorBanner(null);
      setFailedOcrDebug(null);
      setShowFailedOcrDebug(false);
      setSettingsOpen(false);
      setExchangeOpen(false);
      setStashOpen(false);
      setLiveOrderbook(null);
      setLiveOrderbookUpdatedAt(null);
      setOptimizerLiveContext(null);
      setConverterOpen(false);
      setInspectedGroupKey(null);
      setInspectedPinned(false);
      void hideInspectorWindow();
      setRecombinatorOpen(false);
      setWellOfSouls(null);
      setRitualState(null);
      setRuneshapeOpen(false);
      setProvisionalEstimate(null);
      setSearchReadyInfo(null);
      setIsLoadingMore(false);
      lockWellAnchor(null);
      setSearchPhase('searching');
      setIsPricing(true);

      const clipboardRitual = parseRitualTributeFromClipboard(rawText);
      const shouldScanWell =
        triggerMeta?.source === 'hotkey' && /desecrated/i.test(rawText);
      const shouldScanRitual =
        triggerMeta?.source === 'hotkey' && !shouldScanWell;

      const wellPromise: Promise<WellOfSoulsScanResult | null> = shouldScanWell
        ? scanWellOfSouls(triggerMeta.cursorX, triggerMeta.cursorY, false)
            .then((scan) => {
              console.debug('[WellOfSouls] auto-scan:', {
                detected: scan.detected,
                modLines: scan.modLines,
                rawOcrLines: scan.rawOcrLines,
                reason: scan.reason,
                wellPanelRect: scan.wellPanelRect,
              });
              if (requestIdRef.current === reqId && scan.detected && scan.wellPanelRect) {
                lockWellAnchor(scan.wellPanelRect);
              }
              return scan;
            })
            .catch((err) => {
              console.warn('[WellOfSouls] auto-scan failed:', err);
              return null;
            })
        : Promise.resolve(null);

      // Silent background OCR scan: RitualFavourBanner is never displayed until detected === true
      const ritualPromise: Promise<RitualScanResult | null> = shouldScanRitual
        ? scanRitualTribute(triggerMeta.cursorX, triggerMeta.cursorY, false)
            .then((scan) => {
              console.debug('[Ritual] auto-scan:', scan);
              return scan;
            })
            .catch((err) => {
              console.warn('[Ritual] auto-scan failed:', err);
              return null;
            })
        : Promise.resolve(null);

      try {
        const result = await pricecheckService.priceItem(
          rawText,
          {},
          {
            signal: abortController.signal,
            onParsed: (info) => {
              if (requestIdRef.current !== reqId) {
                return;
              }
              // Step 1 (< 15 ms): immediately render the NEW item (header, P/S, stats, pre-checked affixes, Recombinator)
              const step1Outcome: PricecheckOutcome = {
                item: info.item,
                ranking: info.ranking,
                ladder: {
                  mode: info.mode,
                  status: info.searchParams.status,
                  listings: [],
                  totalHits: 0,
                  ladderStep: 1,
                  appliedFilters: info.plannedFilters,
                },
                league: info.league,
                rates: info.rates,
                staticData: info.staticData,
                elapsedMs: 0,
                searchParams: info.searchParams,
                rateLimit: pricecheckService.getRateLimitSnapshot(),
              };
              const step1Rows = buildInitialFilterRows(
                info.item,
                info.ranking,
                info.plannedFilters,
                info.searchParams.fuzzyPct,
                resolveLocale(settingsRef.current.language),
              );
              const step1Tolerance = fuzzyPctToTolerancePreset(info.searchParams.fuzzyPct);
              setProvisionalEstimate(info.provisionalEstimate ?? null);
              setSearchReadyInfo(null);
              setSearchPhase(info.mode === 'trade-search' ? 'searching' : 'idle');
              if (clipboardRitual) {
                setRitualState({
                  scanning: false,
                  detected: true,
                  ...(clipboardRitual.tributeCost !== undefined
                    ? { tributeCost: clipboardRitual.tributeCost }
                    : {}),
                  ...(clipboardRitual.deferCost !== undefined
                    ? { deferCost: clipboardRitual.deferCost }
                    : {}),
                  source: 'clipboard',
                });
              } else {
                setRitualState(null);
              }
              syncOutcomeToControls(step1Outcome, 'auto', step1Tolerance, step1Rows);
            },
            onSearchReady: (ready) => {
              if (requestIdRef.current !== reqId) {
                return;
              }
              // Step 2 (~3.2 s): show totalHits & make "Trade ↗" clickable immediately before /fetch
              setSearchReadyInfo({
                totalHits: ready.totalHits,
                tradeUrl: ready.tradeUrl,
              });
              setSearchPhase('fetching');
              setOutcome((prev) =>
                prev
                  ? {
                      ...prev,
                      ladder: {
                        ...prev.ladder,
                        queryId: ready.queryId,
                        totalHits: ready.totalHits,
                        tradeUrl: ready.tradeUrl,
                        remainingResultIds: ready.remainingResultIds,
                      },
                    }
                  : prev,
              );
            },
          },
        );
        if (requestIdRef.current !== reqId) {
          return;
        }

        // Step 3: immediately display final estimate & MARCHÉ without waiting on OCR scans
        const initialRows = buildInitialFilterRows(
          result.item,
          result.ranking,
          result.ladder.appliedFilters,
          result.searchParams.fuzzyPct,
          resolveLocale(settingsRef.current.language),
        );
        const initialTolerance = fuzzyPctToTolerancePreset(result.searchParams.fuzzyPct);
        const initialClipboardRitual: RitualUiState | null = clipboardRitual
          ? {
              scanning: false,
              detected: true,
              ...(clipboardRitual.tributeCost !== undefined
                ? { tributeCost: clipboardRitual.tributeCost }
                : {}),
              ...(clipboardRitual.deferCost !== undefined
                ? { deferCost: clipboardRitual.deferCost }
                : {}),
              source: 'clipboard',
            }
          : null;

        setHistory((prev) => {
          const existing = prev.find((e) => e.rawText === rawText);
          const mergedWell =
            triggerMeta?.source === 'hotkey'
              ? null
              : (existing?.wellOfSouls ?? null);
          const mergedRitual =
            triggerMeta?.source === 'hotkey'
              ? initialClipboardRitual
              : (initialClipboardRitual ?? existing?.ritual ?? null);
          const newEntry: ItemHistoryEntry = {
            rawText,
            outcome: result,
            filterRows: initialRows,
            activeSelection: 'auto',
            activeTolerance: initialTolerance,
            priceOption: result.searchParams.priceOption,
            status: result.searchParams.status,
            indexed: result.searchParams.indexed,
            activeFuzzyPct: result.searchParams.fuzzyPct,
            isDirty: false,
            errorBanner: null,
            wellOfSouls: mergedWell,
            ritual: mergedRitual,
          };
          return upsertItemHistory(prev, newEntry);
        });
        setHistoryIndex(0);
        setSearchPhase('idle');
        setProvisionalEstimate(null);
        setSearchReadyInfo(null);
        setRitualState(initialClipboardRitual);
        syncOutcomeToControls(result, 'auto', initialTolerance, initialRows);

        // Attach silent OCR results (Well of Souls / Ritual) asynchronously once ready
        const itemHasDesecrated =
          result.item.states.desecrated ||
          result.item.mods.some((m) => m.section === 'desecrated' || m.unrevealed);

        void (async () => {
          const [wellScanInit, ritualScan] = await Promise.all([wellPromise, ritualPromise]);
          let wellScan = wellScanInit;
          if (
            !shouldScanWell &&
            triggerMeta?.source === 'hotkey' &&
            itemHasDesecrated &&
            requestIdRef.current === reqId
          ) {
            wellScan = await scanWellOfSouls(triggerMeta.cursorX, triggerMeta.cursorY, false)
              .then((scan) => {
                if (requestIdRef.current === reqId && scan.detected && scan.wellPanelRect) {
                  lockWellAnchor(scan.wellPanelRect);
                }
                return scan;
              })
              .catch(() => null);
          }
          if (requestIdRef.current !== reqId) {
            return;
          }

          let wellState: WellOfSoulsUiState | null = null;
          if (wellScan?.detected && itemHasDesecrated) {
            if (wellScan.wellPanelRect) {
              lockWellAnchor(wellScan.wellPanelRect);
            }
            const evaluation = pricecheckService.evaluateWellOfSouls(
              result.item,
              wellScan.modLines,
            );
            wellState = {
              scanning: false,
              detected: true,
              wellPanelRect: wellScan.wellPanelRect,
              evaluation,
              priceEstimates: {},
              ...(wellScan.reason ? { notice: wellScan.reason } : {}),
            };
          }

          let nextRitualState: RitualUiState | null = null;
          if (!wellState?.detected && (clipboardRitual || ritualScan?.detected)) {
            const mergedCost = clipboardRitual?.tributeCost ?? ritualScan?.tributeCost;
            const mergedDefer = clipboardRitual?.deferCost ?? ritualScan?.deferCost;
            const mergedAvail = ritualScan?.availableTribute;
            nextRitualState = {
              scanning: false,
              detected: true,
              ...(mergedCost !== undefined ? { tributeCost: mergedCost } : {}),
              ...(mergedDefer !== undefined ? { deferCost: mergedDefer } : {}),
              ...(mergedAvail !== undefined ? { availableTribute: mergedAvail } : {}),
              source: clipboardRitual?.tributeCost !== undefined ? 'clipboard' : 'ocr',
            };
          }

          if (wellState) {
            setWellOfSouls(wellState);
          }
          if (nextRitualState) {
            setRitualState(nextRitualState);
          }
          if (wellState || nextRitualState) {
            setHistory((prev) => {
              const idx = prev.findIndex((e) => e.rawText === rawText);
              if (idx < 0) return prev;
              return updateItemHistoryEntry(prev, idx, (existing) => ({
                ...existing,
                ...(wellState ? { wellOfSouls: wellState } : {}),
                ...(nextRitualState ? { ritual: nextRitualState } : {}),
              }));
            });
          }

          if (wellState?.evaluation) {
            void runAutoWellPricing(reqId, wellId, result, wellState.evaluation, initialRows);
          }
        })();
      } catch (err) {
        if (isAbortError(err) || requestIdRef.current !== reqId) {
          return;
        }
        setOutcome(null);
        setFilterRows([]);
        setWellOfSouls(null);
        setRitualState(null);
        setSearchPhase('idle');
        setProvisionalEstimate(null);
        setSearchReadyInfo(null);
        lockWellAnchor(null);
        setRateLimit(pricecheckService.getRateLimitSnapshot());
        setErrorBanner(formatErrorMessage(err, resolveLocale(settingsRef.current.language)));
      } finally {
        if (requestIdRef.current === reqId) {
          setIsPricing(false);
          if (activeAbortRef.current === abortController) {
            activeAbortRef.current = null;
          }
        }
      }
    },
    [lockWellAnchor, runAutoWellPricing, syncOutcomeToControls],
  );

  const handleRerunSearch = useCallback(
    async (opts?: {
      forceSearch?: boolean;
      rows?: FilterRow[];
      fuzzyPct?: number;
      selection?: SelectionPresetKind | null;
      tolerance?: TolerancePresetKind | null;
    }) => {
      if (!outcome) {
        return;
      }
      activeAbortRef.current?.abort();
      const abortController = new AbortController();
      activeAbortRef.current = abortController;
      const reqId = ++requestIdRef.current;
      const targetRawText = history[historyIndex]?.rawText ?? outcome.item.rawText;
      const targetIndex = historyIndex;

      setErrorBanner(null);
      setInspectedGroupKey(null);
      setInspectedPinned(false);
      void hideInspectorWindow();
      setSearchReadyInfo(null);
      setProvisionalEstimate(null);
      setIsLoadingMore(false);
      setSearchPhase('searching');
      setIsPricing(true);

      const effectiveRows = opts?.rows ?? filterRows;
      const effectiveFuzzy = opts?.fuzzyPct ?? activeFuzzyPct;
      const effectiveSelection = opts?.selection !== undefined ? opts.selection : activeSelection;
      const effectiveTolerance = opts?.tolerance !== undefined ? opts.tolerance : activeTolerance;
      const overrides = buildFilterOverrides(effectiveRows);
      const nextForceSearch = opts?.forceSearch ?? outcome.searchParams.forceSearch;

      try {
        const repriceParams: Parameters<typeof pricecheckService.repriceItem>[2] = {
          status,
          priceOption,
          indexed,
          fuzzyPct: effectiveFuzzy,
          forceSearch: nextForceSearch,
          overrides,
          manualFilters: true,
        };
        const result = await pricecheckService.repriceItem(
          outcome.item,
          outcome.ranking,
          repriceParams,
          {
            signal: abortController.signal,
            onSearchReady: (ready) => {
              if (requestIdRef.current !== reqId) {
                return;
              }
              setSearchReadyInfo({
                totalHits: ready.totalHits,
                tradeUrl: ready.tradeUrl,
              });
              setSearchPhase('fetching');
              setOutcome((prev) =>
                prev
                  ? {
                      ...prev,
                      ladder: {
                        ...prev.ladder,
                        queryId: ready.queryId,
                        totalHits: ready.totalHits,
                        tradeUrl: ready.tradeUrl,
                        remainingResultIds: ready.remainingResultIds,
                      },
                    }
                  : prev,
              );
            },
          },
        );
        if (requestIdRef.current !== reqId) {
          return;
        }
        // Strictly preserve the user's filterRows on manual recheck/search — never let
        // backend response rebuild or uncheck manually selected affixes.
        const nextRows = effectiveRows;
        const markWellStale = (prevWell: WellOfSoulsUiState | null | undefined) => {
          if (!prevWell || Object.keys(prevWell.priceEstimates).length === 0) {
            return prevWell;
          }
          const nextEstimates: WellOfSoulsUiState['priceEstimates'] = {};
          for (const [k, est] of Object.entries(prevWell.priceEstimates)) {
            const idx = Number(k);
            nextEstimates[idx] =
              est && est.status === 'done' ? { ...est, stale: true } : est;
          }
          return {
            ...prevWell,
            priceEstimates: nextEstimates,
          };
        };
        setWellOfSouls((prev) => markWellStale(prev) ?? prev);
        setHistory((prev) => {
          const foundIdx = prev.findIndex((e) => e.rawText === targetRawText);
          const idxToUpdate = foundIdx >= 0 ? foundIdx : targetIndex;
          return updateItemHistoryEntry(prev, idxToUpdate, (existing) => {
            const updatedWell = markWellStale(existing.wellOfSouls);
            return {
              ...existing,
              outcome: result,
              filterRows: nextRows,
              activeSelection: effectiveSelection,
              activeTolerance: effectiveTolerance,
              priceOption: result.searchParams.priceOption,
              status: result.searchParams.status,
              indexed: result.searchParams.indexed,
              activeFuzzyPct: result.searchParams.fuzzyPct,
              isDirty: false,
              errorBanner: null,
              ...(updatedWell !== undefined ? { wellOfSouls: updatedWell } : {}),
            };
          });
        });
        setSearchPhase('idle');
        setProvisionalEstimate(null);
        setSearchReadyInfo(null);
        syncOutcomeToControls(result, effectiveSelection, effectiveTolerance, nextRows);
      } catch (err) {
        if (isAbortError(err) || requestIdRef.current !== reqId) {
          return;
        }
        const formatted = formatErrorMessage(err, resolveLocale(settingsRef.current.language));
        setSearchPhase('idle');
        setProvisionalEstimate(null);
        setSearchReadyInfo(null);
        setRateLimit(pricecheckService.getRateLimitSnapshot());
        setErrorBanner(formatted);
        setHistory((prev) => {
          const foundIdx = prev.findIndex((e) => e.rawText === targetRawText);
          const idxToUpdate = foundIdx >= 0 ? foundIdx : targetIndex;
          return updateItemHistoryEntry(prev, idxToUpdate, (existing) => ({
            ...existing,
            filterRows: effectiveRows,
            activeSelection: effectiveSelection,
            activeTolerance: effectiveTolerance,
            priceOption,
            status,
            indexed,
            activeFuzzyPct: effectiveFuzzy,
            isDirty,
            errorBanner: formatted,
          }));
        });
      } finally {
        if (requestIdRef.current === reqId) {
          setIsPricing(false);
          if (activeAbortRef.current === abortController) {
            activeAbortRef.current = null;
          }
        }
      }
    },
    [
      activeFuzzyPct,
      activeSelection,
      activeTolerance,
      filterRows,
      history,
      historyIndex,
      indexed,
      isDirty,
      outcome,
      priceOption,
      status,
      syncOutcomeToControls,
    ],
  );

  const handleLoadMoreListings = useCallback(async () => {
    if (!outcome || isLoadingMore || !outcome.ladder.remainingResultIds?.length) {
      return;
    }
    const reqId = requestIdRef.current;
    const targetRawText = history[historyIndex]?.rawText ?? outcome.item.rawText;
    const targetIndex = historyIndex;
    setIsLoadingMore(true);
    try {
      const updated = await pricecheckService.loadMoreListings(
        outcome,
        activeAbortRef.current?.signal,
      );
      if (!updated || requestIdRef.current !== reqId) {
        return;
      }
      setOutcome(updated);
      setRateLimit(updated.rateLimit);
      setHistory((prev) => {
        const foundIdx = prev.findIndex((e) => e.rawText === targetRawText);
        const idxToUpdate = foundIdx >= 0 ? foundIdx : targetIndex;
        return updateItemHistoryEntry(prev, idxToUpdate, (existing) => ({
          ...existing,
          outcome: updated,
        }));
      });
    } catch (err) {
      if (!isAbortError(err) && requestIdRef.current === reqId) {
        setRateLimit(pricecheckService.getRateLimitSnapshot());
        setErrorBanner(formatErrorMessage(err, resolveLocale(settingsRef.current.language)));
      }
    } finally {
      if (requestIdRef.current === reqId) {
        setIsLoadingMore(false);
      }
    }
  }, [history, historyIndex, isLoadingMore, outcome]);

  const handleScanWellOfSouls = useCallback(async () => {
    if (!outcome) return;
    const reqId = requestIdRef.current;
    const wellId = ++wellReqIdRef.current;
    const targetRawText = outcome.item.rawText;

    setWellOfSouls({
      scanning: true,
      detected: false,
      evaluation: null,
      priceEstimates: {},
    });

    try {
      const scan = await scanWellOfSouls(
        lastCursorRef.current.x,
        lastCursorRef.current.y,
        true,
      );
      console.debug('[WellOfSouls] manual-scan:', {
        detected: scan.detected,
        modLines: scan.modLines,
        rawOcrLines: scan.rawOcrLines,
        reason: scan.reason,
        wellPanelRect: scan.wellPanelRect,
      });
      if (requestIdRef.current !== reqId || wellReqIdRef.current !== wellId) {
        return;
      }
      if (!scan.detected) {
        const loc = resolveLocale(settingsRef.current.language);
        const ocrSummary =
          scan.rawOcrLines.length > 0
            ? translate(loc, 'well.ocrLinesSummary', {
                count: scan.rawOcrLines.length,
                lines: scan.rawOcrLines
                  .slice(0, 6)
                  .map((l) => `[${l.yRatio.toFixed(2)}] ${l.text}`)
                  .join(' · '),
              })
            : translate(loc, 'well.noLines');
        const reasonMsg = scan.reason ?? translate(loc, 'well.panelNotDetected');
        const failedState: WellOfSoulsUiState = {
          scanning: false,
          detected: false,
          evaluation: null,
          priceEstimates: {},
          notice: reasonMsg,
          diagnosticTooltip: `${reasonMsg}\n${ocrSummary}`,
        };
        setWellOfSouls(failedState);
        return;
      }

      if (scan.wellPanelRect) {
        lockWellAnchor(scan.wellPanelRect);
      }

      const evaluation = pricecheckService.evaluateWellOfSouls(outcome.item, scan.modLines);
      const nextState: WellOfSoulsUiState = {
        scanning: false,
        detected: true,
        wellPanelRect: scan.wellPanelRect,
        evaluation,
        priceEstimates: {},
        ...(scan.reason ? { notice: scan.reason } : {}),
      };
      setWellOfSouls(nextState);
      setHistory((prev) => {
        const idx = prev.findIndex((e) => e.rawText === targetRawText);
        if (idx < 0) return prev;
        return updateItemHistoryEntry(prev, idx, (existing) => ({
          ...existing,
          wellOfSouls: nextState,
        }));
      });

      if (evaluation) {
        void runAutoWellPricing(reqId, wellId, outcome, evaluation, filterRows, {
          status,
          priceOption,
          indexed,
          fuzzyPct: activeFuzzyPct,
        });
      }
    } catch (err) {
      if (requestIdRef.current !== reqId || wellReqIdRef.current !== wellId) {
        return;
      }
      setWellOfSouls({
        scanning: false,
        detected: false,
        evaluation: null,
        priceEstimates: {},
        notice: err instanceof Error ? err.message : String(err),
      });
    }
  }, [
    activeFuzzyPct,
    filterRows,
    indexed,
    lockWellAnchor,
    outcome,
    priceOption,
    runAutoWellPricing,
    status,
  ]);

  const handleEstimateWellOption = useCallback(
    async (opt: WellOfSoulsOption) => {
      if (!outcome) return;
      const reqId = requestIdRef.current;
      const wellId = wellReqIdRef.current;
      const targetRawText = outcome.item.rawText;
      const isCurrent = () => requestIdRef.current === reqId && wellReqIdRef.current === wellId;

      updateWellOptionEstimateInState(targetRawText, opt.index, { status: 'loading' }, isCurrent());
      const res = await pricecheckService.estimateWellOptionPrice({
        option: opt,
        baseItem: outcome.item,
        baseRanking: outcome.ranking,
        params: {
          status,
          priceOption,
          indexed,
          fuzzyPct: activeFuzzyPct,
          overrides: buildFilterOverrides(filterRows),
          ...(outcome.searchParams.rarityOption !== undefined
            ? { rarityOption: outcome.searchParams.rarityOption }
            : {}),
        },
        ...(outcome.estimate?.estimatedExalted !== undefined
          ? { baseEstimatedExalted: outcome.estimate.estimatedExalted }
          : {}),
      });
      updateWellOptionEstimateInState(targetRawText, opt.index, res.result, isCurrent());
      if (isCurrent()) {
        setRateLimit(res.rateLimit);
      }
    },
    [
      activeFuzzyPct,
      filterRows,
      indexed,
      outcome,
      priceOption,
      status,
      updateWellOptionEstimateInState,
    ],
  );

  const handleNavigateHistory = useCallback(
    (nextIndex: number) => {
      if (nextIndex < 0 || nextIndex >= history.length || nextIndex === historyIndex) {
        return;
      }
      const nextEntry = history[nextIndex];
      if (!nextEntry) {
        return;
      }

      activeAbortRef.current?.abort();
      activeAbortRef.current = null;
      requestIdRef.current += 1;
      setIsPricing(false);
      setSearchPhase('idle');
      setProvisionalEstimate(null);
      setSearchReadyInfo(null);
      setIsLoadingMore(false);
      setOnboardingOpen(false);
      void setOnboardingActive(false);

      if (outcome) {
        setHistory((prev) =>
          updateItemHistoryEntry(prev, historyIndex, (existing) => ({
            ...existing,
            filterRows,
            activeSelection,
            activeTolerance,
            priceOption,
            status,
            indexed,
            activeFuzzyPct,
            isDirty,
            errorBanner,
            wellOfSouls,
            ritual: ritualState,
          })),
        );
      }

      setHistoryIndex(nextIndex);
      restoreHistoryEntry(nextEntry);
    },
    [
      activeFuzzyPct,
      activeSelection,
      activeTolerance,
      errorBanner,
      filterRows,
      history,
      historyIndex,
      indexed,
      isDirty,
      outcome,
      priceOption,
      restoreHistoryEntry,
      ritualState,
      status,
      wellOfSouls,
    ],
  );

  const handleTogglePin = useCallback(() => {
    setIsPinned((prev) => {
      const next = !prev;
      void setPinned(next);
      void pricecheckService.setPinnedPreference(next).then((saved) => {
        setSettings(saved);
      });
      return next;
    });
  }, []);

  const handleClose = useCallback(() => {
    if (onboardingOpen) {
      setOnboardingOpen(false);
      void setOnboardingActive(false);
      if (!outcome) {
        void hideToTray();
      }
      return;
    }
    lockWellAnchor(null);
    void hideAndRefocusGame(lastPoeHwndRef.current);
  }, [lockWellAnchor, onboardingOpen, outcome]);

  const handleCompleteOnboarding = useCallback((enableAutostart: boolean) => {
    setOnboardingOpen(false);
    void setOnboardingActive(false);
    void hideToTray();
    void setAutostartEnabled(enableAutostart)
      .then(() => {
        setAutostartEnabledState(enableAutostart);
      })
      .catch(() => {
        // Keep onboarding dismissal non-blocking if registry update fails
      });
    void pricecheckService.markOnboardingCompleted(enableAutostart).then((saved) => {
      setSettings(saved);
    });
  }, []);

  const handleReopenOnboarding = useCallback(() => {
    setSettingsOpen(false);
    setConverterOpen(false);
    setInspectedGroupKey(null);
    setInspectedPinned(false);
    void hideInspectorWindow();
    setRecombinatorOpen(false);
    setOnboardingOpen(true);
    requestAnimationFrame(() => {
      void showOnboardingCentered();
    });
  }, []);

  const handleCloseSettings = useCallback(() => {
    setSettingsOpen(false);
    setSettingsOpenAdvanced(false);
    setFocusPoeSessId(false);
    setFocusUpdateSection(false);
  }, []);

  const handleOpenExpiredSessionSettings = useCallback(() => {
    setConverterOpen(false);
    setInspectedGroupKey(null);
    setInspectedPinned(false);
    void hideInspectorWindow();
    setRecombinatorOpen(false);
    setSettingsOpenAdvanced(true);
    setFocusPoeSessId(true);
    setFocusUpdateSection(false);
    setSettingsOpen(true);
  }, []);

  const handleOpenUpdateSettings = useCallback(() => {
    setConverterOpen(false);
    setInspectedGroupKey(null);
    setInspectedPinned(false);
    void hideInspectorWindow();
    setRecombinatorOpen(false);
    setOnboardingOpen(false);
    void setOnboardingActive(false);
    setSettingsOpenAdvanced(false);
    setFocusPoeSessId(false);
    setFocusUpdateSection(true);
    setSettingsOpen(true);
  }, []);

  const handleOpenReleaseUrl = useCallback((url: string) => {
    void openExternalReleaseUrl(url);
  }, []);

  const handleCheckUpdates = useCallback(async (): Promise<UpdateState> => {
    const svc = updateServiceRef.current;
    if (!svc) {
      return updateState;
    }
    svc.setCurrentVersion(appVersionRef.current);
    return svc.checkForUpdates({ manual: true, forceRefresh: true });
  }, [updateState]);

  const handleInstallUpdate = useCallback(async (): Promise<boolean> => {
    const svc = updateServiceRef.current;
    if (!svc) {
      return false;
    }
    return svc.installAndRelaunch();
  }, []);

  const handleDismissUpdate = useCallback(() => {
    const version = updateState.latestVersion;
    if (!version) {
      return;
    }
    setSettings((prev) => ({ ...prev, dismissedUpdateVersion: version }));
    void pricecheckService.dismissUpdateVersion(version).then((saved) => {
      setSettings(saved);
    });
  }, [updateState.latestVersion]);

  // Keep the Windows tray context menu in sync with detected updates
  useEffect(() => {
    const url = updateState.downloadUrl ?? updateState.releaseUrl ?? null;
    if (
      updateState.latestVersion &&
      url &&
      (updateState.status === 'available' ||
        updateState.status === 'downloading' ||
        updateState.status === 'installing')
    ) {
      void setTrayUpdateAvailable(updateState.latestVersion, url);
    } else {
      void setTrayUpdateAvailable(null, null);
    }
  }, [updateState]);

  const handleHeaderMouseDown = useCallback((event: MouseEvent<HTMLElement>) => {
    if (event.button !== 0) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, input, select, a, [role="button"], .history-pager')) {
      return;
    }
    try {
      void getCurrentWindow().startDragging().catch(() => {
        // Ignore outside Tauri runtime
      });
    } catch {
      // Ignore outside Tauri runtime
    }
  }, []);

  const handleCopyPrice = useCallback((note: string) => {
    void copyTextToClipboard(note);
  }, []);

  const handleSelectCurrencyQuick = useCallback(
    async (entry: CurrencySearchEntry) => {
      activeAbortRef.current?.abort();
      const reqId = ++requestIdRef.current;
      setErrorBanner(null);
      setFailedOcrDebug(null);
      setShowFailedOcrDebug(false);
      setSettingsOpen(false);
      setExchangeOpen(false);
      setStashOpen(false);
      setLiveOrderbook(null);
      setLiveOrderbookUpdatedAt(null);
      setOptimizerLiveContext(null);
      setConverterOpen(false);
      setInspectedGroupKey(null);
      setInspectedPinned(false);
      void hideInspectorWindow();
      setRecombinatorOpen(false);
      setWellOfSouls(null);
      setRitualState(null);
      setRuneshapeOpen(false);
      setProvisionalEstimate(null);
      setSearchReadyInfo(null);
      setSearchPhase('idle');
      setIsPricing(true);
      try {
        const res = await pricecheckService.lookupCurrencyById(entry.name, 1, entry.category);
        if (requestIdRef.current !== reqId) return;
        if (res) {
          setHistory((prev) =>
            upsertItemHistory(prev, {
              rawText: res.item.rawText,
              outcome: res,
              filterRows: [],
              activeSelection: 'auto',
              activeTolerance: fuzzyPctToTolerancePreset(res.searchParams.fuzzyPct),
              priceOption: res.searchParams.priceOption,
              status: res.searchParams.status,
              indexed: res.searchParams.indexed,
              activeFuzzyPct: res.searchParams.fuzzyPct,
              isDirty: false,
              errorBanner: null,
              wellOfSouls: null,
              ritual: null,
            }),
          );
          setHistoryIndex(0);
          syncOutcomeToControls(
            res,
            'auto',
            fuzzyPctToTolerancePreset(res.searchParams.fuzzyPct),
            [],
          );
        }
      } catch (err) {
        if (requestIdRef.current === reqId) {
          setErrorBanner(formatErrorMessage(err, resolveLocale(settingsRef.current.language)));
        }
      } finally {
        if (requestIdRef.current === reqId) {
          setIsPricing(false);
        }
      }
    },
    [syncOutcomeToControls],
  );

  const handleOpenTrade = useCallback((url: string) => {
    void openExternalTradeUrl(url);
  }, []);

  const handleToggleRow = useCallback((rowKey: string) => {
    setFilterRows((prev) => toggleFilterRow(prev, rowKey));
    setActiveSelection(null);
    setIsDirty(true);
  }, []);

  const handleChangeBound = useCallback(
    (rowKey: string, field: 'min' | 'max', value: string) => {
      setFilterRows((prev) =>
        prev.map((row) => (row.rowKey === rowKey ? { ...row, [field]: value } : row)),
      );
      setActiveTolerance(null);
      setIsDirty(true);
    },
    [],
  );

  const handleApplySelection = useCallback(
    (_preset: SelectionPresetKind) => {
      if (!outcome || isPricing) return;
      const defaultFuzzy = settings.defaultFuzzyPct;
      const nextTol = fuzzyPctToTolerancePreset(defaultFuzzy);
      const nextRows = applySelectionPreset(
        'auto',
        filterRows,
        outcome.item,
        outcome.ranking,
        defaultFuzzy,
      );
      setFilterRows(nextRows);
      setActiveFuzzyPct(defaultFuzzy);
      setActiveSelection('auto');
      setActiveTolerance(nextTol);
      setIsDirty(true);
    },
    [filterRows, isPricing, outcome, settings.defaultFuzzyPct],
  );

  const handleApplyTolerance = useCallback(
    (preset: TolerancePresetKind) => {
      if (!outcome) return;
      const { rows: nextRows, fuzzyPct: nextFuzzy } = applyTolerancePreset(preset, filterRows);
      setFilterRows(nextRows);
      setActiveFuzzyPct(nextFuzzy);
      setActiveTolerance(preset);
      void handleRerunSearch({
        rows: nextRows,
        fuzzyPct: nextFuzzy,
        selection: activeSelection,
        tolerance: preset,
      });
    },
    [activeSelection, filterRows, handleRerunSearch, outcome],
  );

  const handleChangeStatus = useCallback((val: TradeSearchStatus) => {
    setStatus(val);
    setIsDirty(true);
  }, []);

  const handleChangeIndexed = useCallback((val: TradeIndexedOption) => {
    setIndexed(val);
    setIsDirty(true);
  }, []);

  const handleChangeRarity = useCallback((val: TradeRarityOption) => {
    setFilterRows((prev) =>
      prev.map((row) =>
        row.rowKey === 'type:rarity'
          ? {
              ...row,
              optionValue: val,
              displayValue: val,
            }
          : row,
      ),
    );
    setIsDirty(true);
  }, []);

  const handleSaveSettings = useCallback(
    async (next: UserSettings) => {
      const prevWeights = activeMetaWeights;
      const prevPriceOption = settings.defaultPriceOption;
      const prevRemoteUrl = settings.remoteMetaWeightsUrl;
      const res = await pricecheckService.updateSettings(next);
      const nextWeights = pricecheckService.getActiveMetaWeights();
      setSettings(res.settings);
      setActiveMetaWeights(nextWeights);
      if (res.snapshot) {
        setCacheState({ status: 'ready', snapshot: res.snapshot });
        setRateLimit(res.snapshot.rateLimit);
      } else {
        setRateLimit(pricecheckService.getRateLimitSnapshot());
      }

      if (res.settings.remoteMetaWeightsUrl !== prevRemoteUrl) {
        const svc = updateServiceRef.current;
        if (svc) {
          svc.setCurrentVersion(appVersion);
          void svc.checkForUpdates({ manual: false });
        }
      }

      if (res.settings.defaultPriceOption !== prevPriceOption) {
        setPriceOption(res.settings.defaultPriceOption);
        if (outcome) {
          setIsDirty(true);
        }
      }

      // If meta weights changed while an item is loaded, re-rank immediately so user can hit Enter
      if (outcome && prevWeights !== nextWeights) {
        const nextRanking = pricecheckService.rerankItem(outcome.item);
        const initialApplied = nextRanking.selectedFilters.map((f) => ({ id: f.id }));
        const nextRows = buildInitialFilterRows(
          outcome.item,
          nextRanking,
          initialApplied,
          res.settings.defaultFuzzyPct,
          resolveLocale(res.settings.language),
        );
        const nextTol = fuzzyPctToTolerancePreset(res.settings.defaultFuzzyPct);
        setOutcome((prev) => (prev ? { ...prev, ranking: nextRanking } : prev));
        setFilterRows(nextRows);
        setActiveFuzzyPct(res.settings.defaultFuzzyPct);
        setActiveSelection('auto');
        setActiveTolerance(nextTol);
        setIsDirty(true);
        setHistory((prev) =>
          updateItemHistoryEntry(prev, historyIndex, (existing) => ({
            ...existing,
            outcome: { ...existing.outcome, ranking: nextRanking },
            filterRows: nextRows,
            activeFuzzyPct: res.settings.defaultFuzzyPct,
            activeSelection: 'auto',
            activeTolerance: nextTol,
            isDirty: true,
          })),
        );
      }
    },
    [
      activeMetaWeights,
      appVersion,
      historyIndex,
      outcome,
      settings.defaultPriceOption,
      settings.remoteMetaWeightsUrl,
    ],
  );

  // Subscribe to background GGG Currency Exchange digest updates
  useEffect(() => {
    setExchangeSnapshot(pricecheckService.getActiveExchangeSnapshot());
    return pricecheckService.subscribeExchangeSnapshotChange((snap) => {
      setExchangeSnapshot(snap);
    });
  }, []);

  // Subscribe to background or manual remote MetaWeights updates
  useEffect(() => {
    return pricecheckService.subscribeMetaWeightsChange((nextWeights) => {
      setActiveMetaWeights(nextWeights);
      setOutcome((prev) => {
        if (!prev) {
          return prev;
        }
        const nextRanking = pricecheckService.rerankItem(prev.item);
        const initialApplied = nextRanking.selectedFilters.map((f) => ({ id: f.id }));
        const nextRows = buildInitialFilterRows(
          prev.item,
          nextRanking,
          initialApplied,
          settings.defaultFuzzyPct,
          resolveLocale(settingsRef.current.language),
        );
        setFilterRows(nextRows);
        setIsDirty(true);
        setHistory((hist) =>
          updateItemHistoryEntry(hist, historyIndexRef.current, (existing) => ({
            ...existing,
            outcome: { ...existing.outcome, ranking: nextRanking },
            filterRows: nextRows,
            isDirty: true,
          })),
        );
        return { ...prev, ranking: nextRanking };
      });
    });
  }, [settings.defaultFuzzyPct]);

  const priceGroups = useMemo<PriceGroup[]>(() => {
    if (!outcome || outcome.ladder.mode !== 'trade-search') {
      return [];
    }
    return groupMarketListings(
      outcome.ladder.listings,
      outcome.estimate?.evaluatedListings ?? [],
      outcome.rates,
      outcome.staticData,
      Date.now(),
      outcome.estimate?.hasEstimate ? outcome.estimate.estimatedExalted : undefined,
    );
  }, [outcome]);

  const medianGroupKey = useMemo(
    () =>
      findMedianGroupKey(
        priceGroups,
        outcome?.estimate?.hasEstimate ? outcome.estimate.estimatedExalted : undefined,
      ),
    [outcome, priceGroups],
  );

  const cancelCloseInspector = useCallback(() => {
    if (closeInspectorTimerRef.current !== null) {
      window.clearTimeout(closeInspectorTimerRef.current);
      closeInspectorTimerRef.current = null;
    }
  }, []);

  const handleCloseInspector = useCallback(() => {
    cancelCloseInspector();
    setInspectedGroupKey(null);
    setInspectedPinned(false);
    void hideInspectorWindow();
  }, [cancelCloseInspector]);

  const scheduleCloseInspector = useCallback(() => {
    cancelCloseInspector();
    if (inspectedPinnedRef.current) {
      return;
    }
    closeInspectorTimerRef.current = window.setTimeout(() => {
      closeInspectorTimerRef.current = null;
      if (!inspectedPinnedRef.current) {
        setInspectedGroupKey(null);
        void hideInspectorWindow();
      }
    }, 200);
  }, [cancelCloseInspector]);

  const activeStaticDataForInspector =
    outcome?.staticData ??
    (cacheState.status === 'ready' ? cacheState.snapshot.staticData : undefined);

  const openInspectorWindow = useCallback(
    (group: PriceGroup, anchorYOffset: number, pin: boolean) => {
      cancelCloseInspector();
      setConverterOpen(false);
      if (pin) {
        setRecombinatorOpen(false);
      }
      setInspectedGroupKey(group.key);
      if (pin) {
        setInspectedPinned(true);
      }
      const statMatcher = pricecheckService.getStatMatcher();
      const modComparisons: Record<string, ListingModComparisonResult> = {};
      if (outcome?.item && statMatcher) {
        for (const entry of group.entries) {
          modComparisons[entry.listing.id] = compareListingMods(
            outcome.item,
            entry.listing,
            statMatcher,
            activeMetaWeights,
          );
        }
      }
      const mainModsEl = shellRef.current?.querySelector('.mods-list') as HTMLElement | null;
      const mainModsTopLogical =
        mainModsEl && mainModsEl.getBoundingClientRect().height > 0
          ? Math.round(mainModsEl.getBoundingClientRect().top)
          : undefined;
      void emitToInspector({
        group,
        index: 0,
        ...(outcome?.item ? { currentItem: outcome.item } : {}),
        ...(outcome?.ranking ? { currentRanking: outcome.ranking } : {}),
        ...(Object.keys(modComparisons).length > 0 ? { modComparisons } : {}),
        ...(activeStaticDataForInspector ? { staticData: activeStaticDataForInspector } : {}),
        anchorYOffset,
        ...(mainModsTopLogical !== undefined ? { mainModsTopLogical } : {}),
        uiScale: settings.uiScale,
        fontStyle: settings.fontStyle,
        locale: activeLocale,
      });
    },
    [
      activeLocale,
      activeMetaWeights,
      activeStaticDataForInspector,
      cancelCloseInspector,
      outcome?.item,
      outcome?.ranking,
      settings.fontStyle,
      settings.uiScale,
    ],
  );

  const handleHoverInspectGroup = useCallback(
    (group: PriceGroup, anchorYOffset = 0) => {
      cancelCloseInspector();
      if (inspectedPinnedRef.current) {
        return;
      }
      openInspectorWindow(group, anchorYOffset, false);
    },
    [cancelCloseInspector, openInspectorWindow],
  );

  const handleInspectGroup = useCallback(
    (group: PriceGroup, anchorYOffset = 0) => {
      if (inspectedGroupKey === group.key && inspectedPinned) {
        handleCloseInspector();
        return;
      }
      openInspectorWindow(group, anchorYOffset, true);
    },
    [handleCloseInspector, inspectedGroupKey, inspectedPinned, openInspectorWindow],
  );

  useEffect(() => {
    let active = true;
    const unlisteners: Array<() => void> = [];

    const bindInspectorEvents = async () => {
      try {
        const unlistenHover = await listen<InspectorHoverEvent>('inspector:hover', (event) => {
          if (!active) return;
          if (event.payload.hovering) {
            cancelCloseInspector();
          } else {
            scheduleCloseInspector();
          }
        });
        unlisteners.push(unlistenHover);

        const unlistenClosed = await listen('inspector:closed', () => {
          if (!active) return;
          cancelCloseInspector();
          setInspectedGroupKey(null);
          setInspectedPinned(false);
        });
        unlisteners.push(unlistenClosed);
      } catch {
        // Ignore outside Tauri runtime
      }
    };

    void bindInspectorEvents();
    const authStatus: TradeAuthStatus =
    rateLimit.authStatus ?? (settings.poeSessId ? 'configured' : 'none');

  return () => {
      active = false;
      cancelCloseInspector();
      for (const unlisten of unlisteners) {
        unlisten();
      }
    };
  }, [cancelCloseInspector, scheduleCloseInspector]);

  const recombinatorItemA = useMemo<RecombinatorItemSide | null>(() => {
    if (!outcome || !isRecombinatorItemEligible(outcome.item, activeLocale).eligible) {
      return null;
    }
    return buildRecombinatorSide(outcome);
  }, [activeLocale, outcome]);

  const recombinatorPartners = useMemo<RecombinatorItemSide[]>(() => {
    if (!outcome || !recombinatorItemA) {
      return [];
    }
    const currentFp = computeItemFingerprint(outcome.item);
    const seenFps = new Set<string>([currentFp]);
    const list: RecombinatorItemSide[] = [];

    for (let idx = 0; idx < history.length; idx++) {
      const entry = history[idx]!;
      if (idx === historyIndex || isSameHistoryItem(entry.outcome.item, outcome.item)) {
        continue;
      }
      const entryFp = getHistoryEntryFingerprint(entry);
      if (seenFps.has(entryFp)) {
        continue;
      }
      if (
        checkRecombinatorCompatibility(outcome.item, entry.outcome.item, undefined, activeLocale)
          .compatible
      ) {
        seenFps.add(entryFp);
        list.push(buildRecombinatorSide(entry.outcome));
      }
    }
    return list;
  }, [activeLocale, history, historyIndex, outcome, recombinatorItemA]);

  const recombinatorTarget = useMemo(() => {
    const firstPartner = recombinatorPartners[0];
    if (!firstPartner) {
      return null;
    }
    return {
      displayName: firstPartner.displayName,
      partnerCount: recombinatorPartners.length,
    };
  }, [recombinatorPartners]);

  const handleToggleRecombinator = useCallback(() => {
    if (recombinatorPartners.length === 0) {
      return;
    }
    setConverterOpen(false);
    setInspectedGroupKey(null);
    setInspectedPinned(false);
    void hideInspectorWindow();
    setSettingsOpen(false);
    setRecombinatorPartnerRawText((prev) =>
      recombinatorPartners.some((p) => p.rawText === prev)
        ? prev
        : recombinatorPartners[0]!.rawText,
    );
    setRecombinatorOpen((prev) => !prev);
  }, [recombinatorPartners]);

  const handleEstimateRecombinatorCombo = useCallback(
    async (
      comboKey: string,
      partnerItem: ParsedItem,
      evaluation: RecombinatorComboEvaluation,
    ) => {
      if (!outcome || !evaluation.valid) {
        return;
      }
      const reqId = requestIdRef.current;
      setRecombinatorEstimates((prev) => ({
        ...prev,
        [comboKey]: { status: 'loading' },
      }));
      const res = await pricecheckService.estimateRecombinatorComboPrice({
        itemA: outcome.item,
        itemB: partnerItem,
        evaluation,
        params: {
          status,
          priceOption,
          indexed,
          fuzzyPct: 0.10,
        },
      });
      setRecombinatorEstimates((prev) => ({
        ...prev,
        [comboKey]: res.result,
      }));
      if (requestIdRef.current === reqId) {
        setRateLimit(res.rateLimit);
      }
    },
    [indexed, outcome, priceOption, status],
  );

  // Auto-fit overlay window height (and scaled width) to rendered content via ResizeObserver
  useLayoutEffect(() => {
    const headerWrap = headerWrapRef.current;
    const bodyEl = bodyElRef.current;
    const bodyInner = bodyInnerRef.current;
    const footerWrap = footerWrapRef.current;
    const shellEl = shellRef.current;
    if (!headerWrap || !bodyEl || !bodyInner || !footerWrap || !shellEl) {
      return;
    }

    let rafId = 0;
    const measureAndResize = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const shellStyle = getComputedStyle(shellEl);
        const bodyStyle = getComputedStyle(bodyEl);
        const shellPadY =
          parseFloat(shellStyle.paddingTop) + parseFloat(shellStyle.paddingBottom);
        const bodyPadY =
          parseFloat(bodyStyle.paddingTop) + parseFloat(bodyStyle.paddingBottom);

        const contentHeight =
          shellPadY +
          2 + // card top+bottom border
          headerWrap.getBoundingClientRect().height +
          bodyPadY +
          bodyInner.getBoundingClientRect().height +
          footerWrap.getBoundingClientRect().height;

        const viewMode: 'pricecheck' | 'stash-inventory' | 'stash-optimizer' | 'exchange' | 'settings' =
          settingsOpen
            ? 'settings'
            : stashOpen
              ? stashSubTab === 'optimizer'
                ? 'stash-optimizer'
                : 'stash-inventory'
              : exchangeOpen
                ? 'exchange'
                : 'pricecheck';
        const prevView = lastSizedViewRef.current;
        const viewChanged = prevView !== viewMode;
        lastSizedViewRef.current = viewMode;

        const maxScreenH =
          typeof window !== 'undefined' && window.screen?.availHeight > 0
            ? Math.round(window.screen.availHeight * 0.9)
            : STASH_OPTIMIZER_MAX_HEIGHT;
        const maxInventoryH =
          typeof window !== 'undefined' && window.screen?.availHeight > 0
            ? Math.min(STASH_INVENTORY_MAX_HEIGHT, Math.round(window.screen.availHeight * 0.65))
            : STASH_INVENTORY_MAX_HEIGHT;
        const maxOptimizerH =
          typeof window !== 'undefined' && window.screen?.availHeight > 0
            ? Math.min(STASH_OPTIMIZER_MAX_HEIGHT, Math.round(window.screen.availHeight * 0.78))
            : STASH_OPTIMIZER_MAX_HEIGHT;
        const maxScreenW =
          typeof window !== 'undefined' && window.screen?.availWidth > 0
            ? Math.round(window.screen.availWidth * 0.9)
            : 1200;

        const minDrawerHeight =
          viewMode === 'stash-optimizer'
            ? 280
            : viewMode === 'stash-inventory'
              ? 340
              : viewMode === 'settings'
                ? 560
                : recombinatorOpen
                  ? 500
                  : 320;
        const desiredHeight = Math.round(
          viewMode === 'stash-optimizer'
            ? Math.ceil(Math.min(maxOptimizerH, Math.max(contentHeight, minDrawerHeight)))
            : viewMode === 'stash-inventory'
              ? Math.ceil(Math.min(maxInventoryH, Math.max(contentHeight, minDrawerHeight)))
              : viewMode === 'settings'
                ? Math.ceil(Math.min(SETTINGS_OVERLAY_HEIGHT, Math.min(maxScreenH, Math.max(contentHeight, minDrawerHeight))))
                : Math.ceil(Math.min(maxScreenH, Math.max(contentHeight, minDrawerHeight))),
        );

        let desiredWidth: number;
        if (viewMode === 'stash-optimizer') {
          desiredWidth = Math.min(
            maxScreenW,
            Math.round(STASH_OPTIMIZER_WIDTH * Math.min(settings.uiScale, 1.08)),
          );
        } else if (viewMode === 'stash-inventory') {
          desiredWidth = Math.min(
            maxScreenW,
            Math.round(STASH_INVENTORY_WIDTH * Math.min(settings.uiScale, 1.08)),
          );
        } else if (viewMode === 'settings') {
          desiredWidth = Math.min(
            maxScreenW,
            Math.round(SETTINGS_OVERLAY_WIDTH * Math.min(settings.uiScale, 1.1)),
          );
        } else if (viewMode === 'exchange') {
          desiredWidth = Math.min(
            maxScreenW,
            Math.round(EXCHANGE_OVERLAY_WIDTH * Math.min(settings.uiScale, 1.15)),
          );
        } else {
          desiredWidth = Math.min(
            maxScreenW,
            Math.round(BASE_OVERLAY_WIDTH * settings.uiScale),
          );
        }

        const wellRectNow = lockedWellRectRef.current;
        const wellKey = wellRectNow
          ? `${wellRectNow.left},${wellRectNow.top},${wellRectNow.right},${wellRectNow.bottom}`
          : '';
        const sendSizeIfChanged = (h: number, w: number) => {
          const rh = Math.round(h);
          const rw = Math.round(w);
          const prevSent = lastSentResizeRef.current;
          if (prevSent && prevSent.width === rw && prevSent.height === rh && prevSent.wellKey === wellKey) {
            return;
          }
          lastSentResizeRef.current = { width: rw, height: rh, wellKey };
          void resizeOverlayHeight(rh, rw, wellRectNow);
        };

        const prefersReduced =
          typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const prevSize = lastWindowSizeRef.current;
        const deltaW = Math.abs(desiredWidth - prevSize.width);
        const deltaH = Math.abs(desiredHeight - prevSize.height);
        const shouldAnimate = viewChanged && !prefersReduced && (deltaW >= 12 || deltaH >= 12);

        if (shouldAnimate) {
          for (const tId of windowTransitionTimersRef.current) {
            window.clearTimeout(tId);
          }
          windowTransitionTimersRef.current = [];
          if (panelAnimRafRef.current !== null) {
            cancelAnimationFrame(panelAnimRafRef.current);
            panelAnimRafRef.current = null;
          }
          pendingShrinkRef.current = null;

          const cardEl = shellEl.querySelector('.overlay-card') as HTMLElement | null;
          const liveRect = cardEl?.getBoundingClientRect();
          const fromW = liveRect && liveRect.width > 120 ? Math.round(liveRect.width) : Math.max(200, prevSize.width - 8);
          const fromH = liveRect && liveRect.height > 120 ? Math.round(liveRect.height) : Math.max(200, prevSize.height - 8);
          const toW = Math.max(200, desiredWidth - 8);
          const toH = Math.max(200, desiredHeight - 8);
          const needsShrinkAfter = desiredWidth < prevSize.width || desiredHeight < prevSize.height;
          const growFirstW = Math.max(prevSize.width, desiredWidth);
          const growFirstH = Math.max(prevSize.height, desiredHeight);

          // Expand OS window immediately when growing (transparent space stays invisible);
          // keep OS window large during shrinking until the CSS transition ends.
          if (growFirstW > prevSize.width || growFirstH > prevSize.height) {
            sendSizeIfChanged(growFirstH, growFirstW);
          }
          if (needsShrinkAfter) {
            pendingShrinkRef.current = { desiredHeight, desiredWidth };
          }

          setPanelSizeStyle({
            width: `${fromW}px`,
            height: `${fromH}px`,
            transition: 'none',
          });
          setPanelContentFade(true);

          panelAnimRafRef.current = requestAnimationFrame(() => {
            panelAnimRafRef.current = null;
            setPanelSizeStyle({
              width: `${toW}px`,
              height: `${toH}px`,
              transition:
                'width 160ms cubic-bezier(0.22, 1, 0.36, 1), height 160ms cubic-bezier(0.22, 1, 0.36, 1)',
            });
          });

          const endTimer = window.setTimeout(() => {
            const target = pendingShrinkRef.current ?? { desiredHeight, desiredWidth };
            pendingShrinkRef.current = null;
            if (needsShrinkAfter) {
              sendSizeIfChanged(target.desiredHeight, target.desiredWidth ?? desiredWidth);
            }
            lastWindowSizeRef.current = {
              width: target.desiredWidth ?? desiredWidth,
              height: target.desiredHeight,
            };
            setPanelSizeStyle(undefined);
            setPanelContentFade(false);
          }, 175);
          windowTransitionTimersRef.current.push(endTimer);
        } else if (pendingShrinkRef.current) {
          pendingShrinkRef.current = { desiredHeight, desiredWidth };
        } else {
          if (viewChanged) {
            for (const tId of windowTransitionTimersRef.current) {
              window.clearTimeout(tId);
            }
            windowTransitionTimersRef.current = [];
            if (panelAnimRafRef.current !== null) {
              cancelAnimationFrame(panelAnimRafRef.current);
              panelAnimRafRef.current = null;
            }
            setPanelSizeStyle(undefined);
            setPanelContentFade(false);
          }
          lastWindowSizeRef.current = { width: desiredWidth, height: desiredHeight };
          sendSizeIfChanged(desiredHeight, desiredWidth);
        }
      });
    };

    const observer = new ResizeObserver(measureAndResize);
    observer.observe(headerWrap);
    observer.observe(bodyInner);
    observer.observe(footerWrap);
    measureAndResize();

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [
    settings.uiScale,
    settingsOpen,
    recombinatorOpen,
    onboardingOpen,
    stashOpen,
    stashSubTab,
    exchangeOpen,
    outcome,
    isPricing,
    errorBanner,
    wellOfSouls,
    lockedWellRect,
    runeshapeOpen,
    runeshapeLines.length,
    runeshapeScanning,
  ]);

  // Global keyboard shortcuts: Esc closes converter popover first (or overlay); Enter reruns search if dirty; Left/Right pages inspector
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (converterOpen) {
          setConverterOpen(false);
          return;
        }
        if (exchangeOpen) {
          setExchangeOpen(false);
          return;
        }
        if (liveOrderbook) {
          setLiveOrderbook(null);
          setLiveOrderbookUpdatedAt(null);
          setOptimizerLiveContext(null);
          return;
        }
        if (recombinatorOpen) {
          setRecombinatorOpen(false);
          return;
        }
        if (inspectedGroupKey && inspectedPinned) {
          handleCloseInspector();
          return;
        }
        handleClose();
        return;
      }

      if (
        event.key === 'Enter' &&
        !settingsOpen &&
        !converterOpen &&
        !recombinatorOpen &&
        isDirty &&
        outcome &&
        !isPricing
      ) {
        const tag = (event.target as HTMLElement | null)?.tagName;
        if (tag !== 'BUTTON' && tag !== 'TEXTAREA') {
          event.preventDefault();
          void handleRerunSearch();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    converterOpen,
    exchangeOpen,
    liveOrderbook,
    handleClose,
    handleCloseInspector,
    handleRerunSearch,
    inspectedGroupKey,
    inspectedPinned,
    isDirty,
    isPricing,
    outcome,
    recombinatorOpen,
    settingsOpen,
  ]);

  // Boot & Tauri event listeners: item-captured, poe2-lifecycle, tray-open-settings & tray-sync-caches
  useEffect(() => {
    let active = true;
    const unlisteners: Array<() => void> = [];

    const runStartupNetworkSideEffects = (version: string) => {
      void checkElevationMismatch()
        .then((st) => {
          if (active) setElevation(st);
        })
        .catch(() => {
          // Ignore outside Tauri runtime
        });
      const svc = updateServiceRef.current;
      if (svc) {
        svc.setCurrentVersion(version);
        svc.startBackgroundScheduler();
      }
    };

    const bind = async () => {
      try {
        void stashScannerService.attachTauriListeners();
        const unlistenCapture = await listen<ItemCapturedEvent>('item-captured', (event) => {
          if (!active) return;
          const payload = event.payload;
          if (typeof payload.scanSeq === 'number') {
            if (payload.scanSeq < lastScanSeqRef.current) {
              return;
            }
            lastScanSeqRef.current = payload.scanSeq;
          }
          cancelPendingResizeAnimation();
          setElevation(payload.elevation);
          lastPoeHwndRef.current = payload.capture.poeHwnd;
          lastCursorRef.current = { x: payload.capture.cursorX, y: payload.capture.cursorY };

          if (bootCoordinatorRef.current.onManualOpen().runInitialNetworkBoot) {
            void runSync(false, true);
            runStartupNetworkSideEffects(appVersionRef.current);
          }

          setOnboardingOpen(false);
          void setOnboardingActive(false);
          // Alt+E always forces pricecheck view deterministically
          setRecentsOpen(false);
          setShortcutsForced(false);
          setStashOpen(false);
          setExchangeOpen(false);
          setSettingsOpen(false);
          setRecombinatorOpen(false);
          setRuneshapeOpen(false);
          if (!settingsRef.current.hasCompletedOnboarding) {
            void pricecheckService.markOnboardingCompleted().then((saved) => {
              setSettings(saved);
            });
          }

          if (!payload.capture.ok || !payload.capture.rawText.trim()) {
            const showCaptureError = (ocrPayload?: CursorOcrPayload) => {
              setConverterOpen(false);
              setLiveOrderbook(null);
              setLiveOrderbookOcrDebug(null);
              setFailedOcrDebug(ocrPayload && ocrPayload.lines.length > 0 ? ocrPayload : null);
              setShowFailedOcrDebug(false);
              setOutcome(null);
              setWellOfSouls(null);
              setRitualState(null);
              setInspectedGroupKey(null);
              setInspectedPinned(false);
              setFilterRows([]);
              setIsPricing(false);
              const loc = resolveLocale(settingsRef.current.language);
              setErrorBanner({
                kind: 'capture-failed',
                title: translate(loc, 'error.captureTitle'),
                detail: payload.capture.error ?? translate(loc, 'error.captureDetail'),
              });
            };

            if ((payload.ocrCapture && payload.ocrCapture.lines.length > 0) || (payload.ocrText && payload.ocrText.trim())) {
              setErrorBanner(null);
              setIsPricing(true);
              const reqId = ++requestIdRef.current;
              void (async () => {
                // V3: test live orderbook tooltip (`AVAILABLE TRADES / COMPETING TRADES`) FIRST
                if (payload.ocrCapture && payload.ocrCapture.lines.length > 0) {
                  const parsedBook = await pricecheckService.parseOrderbookFromOcr(payload.ocrCapture);
                  if (!active || requestIdRef.current !== reqId) return;
                  if (parsedBook) {
                    const activeOptCtx = optimizerLiveContextRef.current;
                    const wasOrderbookOpen = Boolean(liveOrderbookRef.current);
                    let nextBook = parsedBook;
                    const scannedAt = Date.now();
                    if (activeOptCtx && wasOrderbookOpen && parsedBook.wantCurrency && parsedBook.haveCurrency) {
                      const sWant = parsedBook.wantCurrency.id.trim().toLowerCase();
                      const sHave = parsedBook.haveCurrency.id.trim().toLowerCase();
                      const cWant = activeOptCtx.wantId.trim().toLowerCase();
                      const cHave = activeOptCtx.haveId.trim().toLowerCase();
                      if (sWant === cHave && sHave === cWant) {
                        // Reversed direction scanned at Ange -> auto-flip to preserve Optimizer orientation
                        nextBook = reorientOrderbook(parsedBook);
                      }
                      setLiveOrderbookUpdatedAt(scannedAt);
                    } else if (!activeOptCtx) {
                      setLiveOrderbookUpdatedAt(scannedAt);
                    }
                    setLiveOrderbooksByPair((prev) =>
                      storeLiveOrderbookInCache(prev, nextBook, scannedAt, payload.ocrCapture),
                    );
                    const ask0 = nextBook.available[0];
                    const bid0 = nextBook.competing[0];
                    const liveSpread =
                      ask0 && bid0 && ask0.havePerWant > 0
                        ? Math.max(0, Math.round((((ask0.havePerWant - bid0.havePerWant) / ask0.havePerWant) * 100) * 10) / 10)
                        : null;
                    pricecheckService.recordLiveSpread(nextBook, liveSpread);
                    setLiveSpreadsVersion((v) => v + 1);
                    setConverterOpen(false);
                    setSettingsOpen(false);
                    setRecombinatorOpen(false);
                    setStashOpen(false);
                    setRecentsOpen(false);
                    setShortcutsForced(false);
                    setRuneshapeOpen(false);
                    setInspectedGroupKey(null);
                    setInspectedPinned(false);
                    void hideInspectorWindow();
                    setOutcome(null);
                    setWellOfSouls(null);
                    setRitualState(null);
                    setFilterRows([]);
                    setSearchPhase('idle');
                    setProvisionalEstimate(null);
                    setSearchReadyInfo(null);
                    setLiveOrderbook(nextBook);
                    setLiveOrderbookOcrDebug(payload.ocrCapture);
                    setFailedOcrDebug(null);
                    setShowFailedOcrDebug(false);
                    setIsPricing(false);
                    // Sync shared pair state into unified Currency Exchange -> Live Book
                    if (nextBook.wantCurrency && nextBook.haveCurrency) {
                      const nw = nextBook.wantCurrency.id;
                      const nh = nextBook.haveCurrency.id;
                      if (activeOptCtx) {
                        setExchangeWantId(activeOptCtx.wantId);
                        setExchangeHaveId(activeOptCtx.haveId);
                        setExchangeAmount(Math.max(1, Math.round(activeOptCtx.qty)));
                        setExchangeQtySide(activeOptCtx.qtySide);
                        setExchangeBackTarget('optimizer');
                      } else {
                        const prevPair = exchangePairRef.current;
                        const samePair =
                          prevPair.wantId.toLowerCase() === nw.toLowerCase() &&
                          prevPair.haveId.toLowerCase() === nh.toLowerCase();
                        setExchangeWantId(nw);
                        setExchangeHaveId(nh);
                        if (!samePair) {
                          const bestAsk = nextBook.available[0];
                          const defaultQty = bestAsk && bestAsk.wantUnit === 1 && bestAsk.stock >= 10 ? 10 : 1;
                          setExchangeQtySide('want');
                          setExchangeAmount(defaultQty);
                        }
                      }
                    }
                    setExchangeTab('live');
                    setExchangeOpen(true);
                    const originX = payload.ocrCapture.captureOriginX;
                    const outer = nextBook.exchangeOuterBounds;
                    const avoidLeft =
                      originX !== undefined && outer
                        ? Math.round(originX + outer.left)
                        : undefined;
                    const avoidRight =
                      originX !== undefined && outer
                        ? Math.round(originX + outer.right)
                        : undefined;
                    void positionOverlayForOrderbook(
                      payload.capture.cursorX,
                      payload.capture.cursorY,
                      avoidLeft,
                      avoidRight,
                    );
                    return;
                  }
                }

                // Existing CurrencyCard fallback (I WANT 3-column grid and I WANT / I HAVE slots)
                const ocrOutcome = await pricecheckService.lookupCurrencyFromOcr(
                  payload.ocrText ?? '',
                  payload.ocrCapture,
                );
                if (!active || requestIdRef.current !== reqId) return;
                if (ocrOutcome) {
                  setLiveOrderbook(null);
                  setFailedOcrDebug(null);
                  setShowFailedOcrDebug(false);
                  setHistory((prev) =>
                    upsertItemHistory(prev, {
                      rawText: ocrOutcome.item.rawText,
                      outcome: ocrOutcome,
                      filterRows: [],
                      activeSelection: 'auto',
                      activeTolerance: fuzzyPctToTolerancePreset(ocrOutcome.searchParams.fuzzyPct),
                      priceOption: ocrOutcome.searchParams.priceOption,
                      status: ocrOutcome.searchParams.status,
                      indexed: ocrOutcome.searchParams.indexed,
                      activeFuzzyPct: ocrOutcome.searchParams.fuzzyPct,
                      isDirty: false,
                      errorBanner: null,
                      wellOfSouls: null,
                      ritual: null,
                    }),
                  );
                  setHistoryIndex(0);
                  setSearchPhase('idle');
                  setProvisionalEstimate(null);
                  setSearchReadyInfo(null);
                  syncOutcomeToControls(
                    ocrOutcome,
                    'auto',
                    fuzzyPctToTolerancePreset(ocrOutcome.searchParams.fuzzyPct),
                    [],
                  );
                  setIsPricing(false);
                } else {
                  showCaptureError(payload.ocrCapture);
                }
              })().catch(() => {
                if (!active || requestIdRef.current !== reqId) return;
                showCaptureError(payload.ocrCapture);
              });
              return;
            }

            showCaptureError();
            return;
          }

          void runPricecheck(payload.capture.rawText, {
            source: payload.source,
            cursorX: payload.capture.cursorX,
            cursorY: payload.capture.cursorY,
          });
        });
        unlisteners.push(unlistenCapture);

        const unlistenLifecycle = await listen<Poe2LifecycleEvent>('poe2-lifecycle', (event) => {
          if (!active) return;
          setPoe2Running(event.payload.running);
          if (!event.payload.running) return;
          const decision = bootCoordinatorRef.current.onPoe2Active();
          if (decision.runInitialNetworkBoot) {
            void runSync(false);
            runStartupNetworkSideEffects(appVersionRef.current);
          } else if (decision.refreshIfStale) {
            void pricecheckService
              .refreshCachesIfStale()
              .then((snapshot) => {
                if (!active) return;
                setCacheState({ status: 'ready', snapshot });
                setActiveMetaWeights(snapshot.activeMetaWeights);
                setRateLimit(snapshot.rateLimit);
              })
              .catch(() => {
                // Silent stale refresh fallback
              });
            runStartupNetworkSideEffects(appVersionRef.current);
          }
        });
        unlisteners.push(unlistenLifecycle);

        const unlistenOpenOverlay = await listen('tray-open-overlay', () => {
          if (!active) return;
          if (bootCoordinatorRef.current.onManualOpen().runInitialNetworkBoot) {
            void runSync(false, true);
            runStartupNetworkSideEffects(appVersionRef.current);
          }
          setOnboardingOpen(false);
          void setOnboardingActive(false);
          setConverterOpen(false);
          setSettingsOpen(false);
          setRecombinatorOpen(false);
          setInspectedGroupKey(null);
          setInspectedPinned(false);
          void hideInspectorWindow();
        });
        unlisteners.push(unlistenOpenOverlay);

        const unlistenOpenSettings = await listen('tray-open-settings', () => {
          if (!active) return;
          if (bootCoordinatorRef.current.onManualOpen().runInitialNetworkBoot) {
            void runSync(false, true);
            runStartupNetworkSideEffects(appVersionRef.current);
          }
          setOnboardingOpen(false);
          void setOnboardingActive(false);
          setConverterOpen(false);
          setInspectedGroupKey(null);
          setInspectedPinned(false);
          void hideInspectorWindow();
          setRecombinatorOpen(false);
          setSettingsOpenAdvanced(false);
          setFocusPoeSessId(false);
          setFocusUpdateSection(false);
          setSettingsOpen(true);
        });
        unlisteners.push(unlistenOpenSettings);

        const unlistenSync = await listen('tray-sync-caches', () => {
          if (!active) return;
          bootCoordinatorRef.current.onManualOpen();
          void runSync(true);
          void updateServiceRef.current?.checkForUpdates({ manual: false, forceRefresh: true });
        });
        unlisteners.push(unlistenSync);

        const unlistenOpenUpdate = await listen<string>('tray-open-update', () => {
          if (!active) return;
          if (bootCoordinatorRef.current.onManualOpen().runInitialNetworkBoot) {
            void runSync(false, true);
            runStartupNetworkSideEffects(appVersionRef.current);
          }
          handleOpenUpdateSettings();
        });
        unlisteners.push(unlistenOpenUpdate);

        const unlistenOpenExchange = await listen('open-currency-exchange', () => {
          if (!active) return;
          if (bootCoordinatorRef.current.onManualOpen().runInitialNetworkBoot) {
            void runSync(false, true);
            runStartupNetworkSideEffects(appVersionRef.current);
          }
          setOnboardingOpen(false);
          void setOnboardingActive(false);
          setConverterOpen(false);
          setSettingsOpen(false);
          setRecombinatorOpen(false);
          setStashOpen(false);
          setLiveOrderbook(null);
          setErrorBanner(null);
          setInspectedGroupKey(null);
          setInspectedPinned(false);
          void hideInspectorWindow();
          setRecentsOpen(false);
          setShortcutsForced(false);
          setExchangeTab('router');
          setExchangeBackTarget('none');
          setExchangeHaveId('divine');
          setExchangeWantId('exalted');
          setExchangeAmount(1);
          setExchangeQtySide('have');
          setExchangeOpen(true);
        });
        unlisteners.push(unlistenOpenExchange);

        const unlistenForcePricecheck = await listen('force-view-pricecheck', () => {
          if (!active) return;
          cancelPendingResizeAnimation();
          setOnboardingOpen(false);
          void setOnboardingActive(false);
          setRecentsOpen(false);
          setShortcutsForced(false);
          setStashOpen(false);
          setExchangeOpen(false);
          setSettingsOpen(false);
          setRecombinatorOpen(false);
          setConverterOpen(false);
        });
        unlisteners.push(unlistenForcePricecheck);

        const unlistenOpenStash = await listen('open-stash-wealth', () => {
          if (!active) return;
          if (bootCoordinatorRef.current.onManualOpen().runInitialNetworkBoot) {
            void runSync(false, true);
            runStartupNetworkSideEffects(appVersionRef.current);
          }
          setOnboardingOpen(false);
          void setOnboardingActive(false);
          setConverterOpen(false);
          setSettingsOpen(false);
          setRecombinatorOpen(false);
          setExchangeOpen(false);
          setLiveOrderbook(null);
          setRuneshapeOpen(false);
          setErrorBanner(null);
          setInspectedGroupKey(null);
          setInspectedPinned(false);
          void hideInspectorWindow();
          setRecentsOpen(false);
          setShortcutsForced(false);
          setExchangeBackTarget('none');
          // Rust handles toggle-hide when already visible on 'stash'; always force 'stash' here
          setStashOpen(true);
        });
        unlisteners.push(unlistenOpenStash);

        const unlistenRuneshape = await listen<RuneshapeScanEvent>('runeshape-scan', (event) => {
          if (!active) return;
          const payload = event.payload;
          if (typeof payload.scanSeq === 'number') {
            if (payload.scanSeq < lastScanSeqRef.current) {
              return;
            }
            lastScanSeqRef.current = payload.scanSeq;
          }
          cancelPendingResizeAnimation();
          if (bootCoordinatorRef.current.onManualOpen().runInitialNetworkBoot) {
            void runSync(false, true);
            runStartupNetworkSideEffects(appVersionRef.current);
          }
          setOnboardingOpen(false);
          void setOnboardingActive(false);
          setRecentsOpen(false);
          setShortcutsForced(false);
          setStashOpen(false);
          setExchangeOpen(false);
          setSettingsOpen(false);
          setRecombinatorOpen(false);
          setConverterOpen(false);
          setLiveOrderbook(null);
          setErrorBanner(null);
          setInspectedGroupKey(null);
          setInspectedPinned(false);
          void hideInspectorWindow();
          lockWellAnchor(null);
          setIsPricing(false);
          setRuneshapeScanning(false);

          const incoming = parseRuneshapeLines(payload.lines);
          const prevLines = runeshapeLinesRef.current;
          const shouldMerge = runeshapeOpenRef.current && prevLines.length > 0;
          const merged = shouldMerge
            ? mergeRuneshapeScans(prevLines, incoming)
            : { lines: incoming, addedCount: incoming.length, overlapCount: 0 };

          setRuneshapeLines(merged.lines);
          setRuneshapeMergeInfo(
            shouldMerge
              ? { addedCount: merged.addedCount, overlapCount: merged.overlapCount }
              : null,
          );
          setRuneshapeNotice(
            merged.lines.length === 0 ? (payload.reason ?? null) : null,
          );
          setRuneshapeOpen(true);

          const ratesNow = pricecheckService.getActiveRates();
          if (ratesNow && merged.lines.length > 0) {
            const priced = priceRuneshapeEntries(merged.lines, ratesNow, {
              resolvedOverrides: runeshapeOverridesRef.current,
            });
            const best = priced.bestIndex !== null ? priced.entries[priced.bestIndex - 1] : undefined;
            const histEntry: RuneshapeHistoryEntry = {
              id: 'runeshape-latest',
              scannedAt: Date.now(),
              lines: merged.lines,
              bestLabel: best ? `${best.qty}x ${best.itemName}` : '',
              bestPrice: best ? best.displayPrice : '-',
              ...(best?.iconId ? { bestIconId: best.iconId } : {}),
            };
            setRuneshapeHistory((prev) => [
              histEntry,
              ...prev.filter((e) => e.id !== histEntry.id),
            ].slice(0, 5));
          }
        });
        unlisteners.push(unlistenRuneshape);
      } catch {
        // Running in plain Vite browser preview without Tauri runtime
      }
    };

    const boot = async () => {
      await bind();
      if (!active) return;

      const [ver, localSettings, autostart, startupCtx] = await Promise.all([
        getOverlayVersion(),
        pricecheckService.loadSettingsOnly(),
        getAutostartEnabled(),
        getStartupContext(),
      ]);
      if (!active) return;

      appVersionRef.current = ver;
      setAppVersion(ver);
      updateServiceRef.current?.setCurrentVersion(ver);
      setSettings(localSettings);
      const initialPinned = localSettings.isPinned ?? false;
      setIsPinned(initialPinned);
      void setPinned(initialPinned);
      setAutostartEnabledState(localSettings.launchWithWindows ?? autostart);
      setPoe2Running(startupCtx.poe2Running);

      const bootDecision = bootCoordinatorRef.current.onStartupContext(startupCtx);
      if (!bootDecision.runNetworkBootNow) {
        setCacheState({
          status: 'loading',
          message: translate(resolveLocale(localSettings.language), 'footer.standby'),
        });
        return;
      }

      void runSync(false);
      runStartupNetworkSideEffects(ver);
    };

    void boot();

    return () => {
      active = false;
      for (const unlisten of unlisteners) {
        unlisten();
      }
      stashScannerService.detachTauriListeners();
    };
  }, [runPricecheck, runSync]);

  const activeLeague =
    cacheState.status === 'ready' ? cacheState.snapshot.league : outcome?.league ?? 'Standard';
  const availableLeagues = cacheState.status === 'ready' ? cacheState.snapshot.leagues : [];
  const activeStaticData =
    outcome?.staticData ??
    (cacheState.status === 'ready' ? cacheState.snapshot.staticData : undefined);
  const activeRatesForSearch =
    outcome?.rates ??
    (cacheState.status === 'ready'
      ? cacheState.snapshot.rates
      : (pricecheckService.getActiveRates() ?? undefined));

  useEffect(() => {
    if (cacheState.status !== 'ready' || uniquePricesSnap) {
      return;
    }
    let alive = true;
    void pricecheckService
      .getActiveUniquePrices()
      .then((snap) => {
        if (alive) setUniquePricesSnap(snap);
      })
      .catch(() => {
        // Optional snapshot fallback
      });
    return () => {
      alive = false;
    };
  }, [cacheState.status, uniquePricesSnap]);

  const runeshapeSummary = useMemo(() => {
    if (!activeRatesForSearch) {
      return {
        entries: [],
        bestIndex: null,
        totalRows: 0,
        unresolvedCount: 0,
      };
    }
    return priceRuneshapeEntries(runeshapeLines, activeRatesForSearch, {
      ...(activeStaticData ? { staticData: activeStaticData } : {}),
      uniquePrices: uniquePricesSnap,
      resolvedOverrides: runeshapeOverrides,
      tradeStates: runeshapeTradeStates,
    });
  }, [
    activeRatesForSearch,
    activeStaticData,
    runeshapeLines,
    runeshapeOverrides,
    runeshapeTradeStates,
    uniquePricesSnap,
  ]);

  const handleScanNextRuneshape = useCallback(async () => {
    setRuneshapeScanning(true);
    setRuneshapeNotice(null);
    try {
      const scan = await scanRuneshapeCombinations();
      if (typeof scan.scanSeq === 'number') {
        if (scan.scanSeq < lastScanSeqRef.current) {
          return;
        }
        lastScanSeqRef.current = scan.scanSeq;
      }
      if (!scan.detected) {
        setRuneshapeNotice(scan.reason ?? t('runeshape.notDetected'));
        return;
      }
      const incoming = parseRuneshapeLines(scan.lines);
      const prevLines = runeshapeLinesRef.current;
      const merged = mergeRuneshapeScans(prevLines, incoming);
      setRuneshapeLines(merged.lines);
      setRuneshapeMergeInfo({
        addedCount: merged.addedCount,
        overlapCount: merged.overlapCount,
      });
      if (incoming.length === 0) {
        setRuneshapeNotice(scan.reason ?? t('runeshape.empty'));
      }
      const ratesNow = activeRatesForSearch ?? pricecheckService.getActiveRates();
      if (ratesNow && merged.lines.length > 0) {
        const priced = priceRuneshapeEntries(merged.lines, ratesNow, {
          ...(activeStaticData ? { staticData: activeStaticData } : {}),
          uniquePrices: uniquePricesSnap,
          resolvedOverrides: runeshapeOverridesRef.current,
        });
        const best = priced.bestIndex !== null ? priced.entries[priced.bestIndex - 1] : undefined;
        setRuneshapeHistory((prev) => [
          {
            id: 'runeshape-latest',
            scannedAt: Date.now(),
            lines: merged.lines,
            bestLabel: best ? `${best.qty}x ${best.itemName}` : '',
            bestPrice: best ? best.displayPrice : '-',
            ...(best?.iconId ? { bestIconId: best.iconId } : {}),
          },
          ...prev.filter((e) => e.id !== 'runeshape-latest'),
        ].slice(0, 5));
      }
    } catch (err) {
      setRuneshapeNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setRuneshapeScanning(false);
    }
  }, [activeRatesForSearch, activeStaticData, t, uniquePricesSnap]);

  const handleClearRuneshape = useCallback(() => {
    setRuneshapeLines([]);
    setRuneshapeMergeInfo(null);
    setRuneshapeNotice(null);
    setRuneshapeTradeStates({});
    setRuneshapeOverrides({});
  }, []);

  const handleEstimateRuneshapeEntry = useCallback(async (entry: RuneshapePricedEntry) => {
    const key = entry.dedupeKey;
    setRuneshapeTradeStates((prev) => ({
      ...prev,
      [key]: { status: 'loading' },
    }));
    const res = await pricecheckService.estimateRuneshapeEntryPrice(entry);
    setRateLimit(res.rateLimit);
    if (res.result.status === 'done' && res.result.unitExalted > 0) {
      setRuneshapeOverrides((prev) => ({
        ...prev,
        [key]: res.result,
      }));
      setRuneshapeTradeStates((prev) => ({
        ...prev,
        [key]: {
          status: 'done',
          ...(res.result.tradeUrl ? { tradeUrl: res.result.tradeUrl } : {}),
        },
      }));
    } else {
      setRuneshapeTradeStates((prev) => ({
        ...prev,
        [key]: {
          status: 'error',
          ...(res.result.error ? { error: res.result.error } : {}),
          ...(res.result.tradeUrl ? { tradeUrl: res.result.tradeUrl } : {}),
        },
      }));
    }
  }, []);
  const cardRaritySlug = outcome?.item ? outcome.item.rarity.toLowerCase() : 'normal';

  const prevHistoryEntry = historyIndex > 0 ? history[historyIndex - 1] : undefined;
  const nextHistoryEntry =
    historyIndex < history.length - 1 ? history[historyIndex + 1] : undefined;
  const prevItemName = prevHistoryEntry
    ? getHistoryItemDisplayName(prevHistoryEntry.outcome.item)
    : undefined;
  const nextItemName = nextHistoryEntry
    ? getHistoryItemDisplayName(nextHistoryEntry.outcome.item)
    : undefined;

  const ritualUnitPriceEx = useMemo(() => {
    if (!outcome) return null;
    if (outcome.ladder.mode === 'direct-currency') {
      return outcome.directEstimate?.supported && outcome.directEstimate.unitExalted !== undefined
        ? outcome.directEstimate.unitExalted
        : null;
    }
    return outcome.estimate?.hasEstimate && outcome.estimate.estimatedExalted !== undefined
      ? outcome.estimate.estimatedExalted
      : null;
  }, [outcome]);

  const handleUpdateRitualTributeCost = useCallback(
    (nextCost: number) => {
      const targetRawText = outcome?.item.rawText;
      setRitualState((prev) => ({
        ...(prev ?? { scanning: false, detected: true }),
        scanning: false,
        detected: true,
        tributeCost: nextCost,
        source: 'manual',
      }));
      if (targetRawText) {
        setHistory((prev) => {
          const idx = prev.findIndex((e) => e.rawText === targetRawText);
          if (idx < 0) return prev;
          return updateItemHistoryEntry(prev, idx, (existing) => ({
            ...existing,
            ritual: {
              ...(existing.ritual ?? { scanning: false, detected: true }),
              scanning: false,
              detected: true,
              tributeCost: nextCost,
              source: 'manual',
            },
          }));
        });
      }
    },
    [outcome],
  );

  const affixBalance = useMemo(
    () =>
      outcome ? computeAffixBalance(outcome.item, outcome.ranking.rankedMods, activeLocale) : null,
    [activeLocale, outcome],
  );
  const isWellPanelActive = Boolean(wellOfSouls && (wellOfSouls.detected || wellOfSouls.scanning));
  const showDetailedAffixBar = settings.showDetailedAffixBar || isWellPanelActive;

  const authStatus: TradeAuthStatus =
    rateLimit.authStatus ?? (settings.poeSessId ? 'configured' : 'none');

  const showUpdateBanner = Boolean(
    updateState.latestVersion &&
      (updateState.status === 'available' ||
        updateState.status === 'downloading' ||
        updateState.status === 'installing') &&
      (updateState.status !== 'available' ||
        settings.dismissedUpdateVersion !== updateState.latestVersion),
  );

  const freshLiveSpreads = useMemo(
    () => pricecheckService.getFreshLiveSpreads(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [liveSpreadsVersion, exchangeOpen],
  );

  const liveOrderbookHourlySpreadPct = useMemo(() => {
    if (!liveOrderbook?.wantCurrency || !liveOrderbook?.haveCurrency) return undefined;
    const snap = exchangeSnapshot ?? pricecheckService.getActiveExchangeSnapshot();
    const wantId = liveOrderbook.wantCurrency.id.trim().toLowerCase();
    const haveId = liveOrderbook.haveCurrency.id.trim().toLowerCase();
    const isPivotId = (id: string): id is 'exalted' | 'chaos' | 'divine' =>
      id === 'exalted' || id === 'chaos' || id === 'divine';
    const pair = isPivotId(haveId)
      ? getExchangePairStats(snap ?? undefined, wantId, haveId)
      : isPivotId(wantId)
        ? getExchangePairStats(snap ?? undefined, haveId, wantId)
        : undefined;
    if (!pair || pair.lowestRatio <= 0 || pair.highestRatio <= 0 || pair.highestRatio <= pair.lowestRatio) {
      return undefined;
    }
    return ((pair.highestRatio - pair.lowestRatio) / pair.highestRatio) * 100;
  }, [exchangeSnapshot, liveOrderbook]);

  const activeViewKey: 'pricecheck' | 'stash' | 'exchange' | 'settings' = settingsOpen
    ? 'settings'
    : stashOpen
      ? 'stash'
      : exchangeOpen
        ? 'exchange'
        : 'pricecheck';
  useEffect(() => {
    void setActiveView(activeViewKey);
  }, [activeViewKey]);

  const orderbookOpen = false;
  const isHomeMode =
    !onboardingOpen &&
    !exchangeOpen &&
    !stashOpen &&
    !recentsOpen &&
    !runeshapeOpen &&
    (shortcutsForced || (!isPricing && !outcome && !errorBanner));
  const orderbookSubtitle = undefined;
  const frameRaritySlug =
    exchangeOpen || stashOpen || runeshapeOpen || isHomeMode || recentsOpen
      ? 'currency'
      : cardRaritySlug;
  const exchangeTabLabel = (() => {
    if (exchangeTab === 'live' || exchangeTab === 'router') {
      const resolveLabel = (id: string): string => {
        if (id === 'exalted') return 'EXALTED ORB';
        if (id === 'chaos') return 'CHAOS ORB';
        if (id === 'divine') return 'DIVINE ORB';
        if (id === 'annul') return 'ORB OF ANNULMENT';
        const catName = activeRatesForSearch?.exchangeCatalog?.[id]?.name;
        if (catName) return catName.toUpperCase();
        return id.toUpperCase();
      };
      if (exchangeWantId && exchangeHaveId) {
        return `${resolveLabel(exchangeWantId)} <-> ${resolveLabel(exchangeHaveId)}`;
      }
    }
    return t('header.exchangeSubtitleDefault');
  })();
  const exchangeBackLabel =
    exchangeBackTarget === 'optimizer'
      ? t('opt.backShort')
      : exchangeBackTarget === 'card' && outcome?.item
        ? outcome.item.name || outcome.item.typeLine
        : undefined;

  return (
    <I18nProvider
      languageSetting={settings.language}
      onChangeLanguageSetting={handleChangeLanguageSetting}
    >
    <div className="overlay-shell" ref={shellRef}>
      <div
        className={`overlay-card poe-frame-${frameRaritySlug} ${isPinned ? 'overlay-card-pinned' : ''}`}
        style={panelSizeStyle}
      >
        <div ref={headerWrapRef} className="header-wrap" onMouseDown={handleHeaderMouseDown}>
          <HeaderBar
            item={outcome?.item}
            affixBalance={affixBalance}
            showDetailedAffixBar={showDetailedAffixBar}
            isPinned={isPinned}
            settingsOpen={settingsOpen}
            recentsOpen={recentsOpen}
            exchangeOpen={exchangeOpen}
            exchangeTabLabel={exchangeTabLabel}
            exchangeBackLabel={undefined}
            stashOpen={stashOpen}
            stashBackLabel={undefined}
            stashHotkey={settings.stashHotkey ?? 'Alt+W'}
            orderbookOpen={orderbookOpen}
            orderbookSubtitle={orderbookSubtitle}
            runeshapeOpen={runeshapeOpen && !exchangeOpen && !stashOpen && !recentsOpen && !shortcutsForced}
            isHomeMode={isHomeMode}
            appVersion={appVersion}
            recombinatorOpen={recombinatorOpen}
            recombinatorTarget={recombinatorTarget}
            historyCount={history.length}
            historyIndex={historyIndex}
            prevItemName={prevItemName}
            nextItemName={nextItemName}
            onHistoryPrev={() => handleNavigateHistory(historyIndex - 1)}
            onHistoryNext={() => handleNavigateHistory(historyIndex + 1)}
            onBackFromExchange={handleBackFromExchange}
            onBackFromStash={() => {
              setRecentsOpen(false);
              setShortcutsForced(false);
              setStashOpen(false);
            }}
            onSelectRecents={() => {
              if (recentsOpen && !settingsOpen) {
                return;
              }
              setConverterOpen(false);
              setSettingsOpen(false);
              setRecombinatorOpen(false);
              setStashOpen(false);
              setExchangeOpen(false);
              setRuneshapeOpen(false);
              setExchangeBackTarget('none');
              setShortcutsForced(false);
              setInspectedGroupKey(null);
              setInspectedPinned(false);
              void hideInspectorWindow();
              setRecentsOpen(true);
            }}
            onSelectShortcuts={() => {
              if (isHomeMode && !settingsOpen) {
                return;
              }
              setConverterOpen(false);
              setSettingsOpen(false);
              setRecombinatorOpen(false);
              setStashOpen(false);
              setExchangeOpen(false);
              setRuneshapeOpen(false);
              setExchangeBackTarget('none');
              setRecentsOpen(false);
              setInspectedGroupKey(null);
              setInspectedPinned(false);
              void hideInspectorWindow();
              setShortcutsForced(true);
            }}
            onToggleStash={() => {
              if (stashOpen && !settingsOpen) {
                return;
              }
              setRecentsOpen(false);
              setShortcutsForced(false);
              setConverterOpen(false);
              setSettingsOpen(false);
              setRecombinatorOpen(false);
              setExchangeOpen(false);
              setExchangeBackTarget('none');
              setInspectedGroupKey(null);
              setInspectedPinned(false);
              void hideInspectorWindow();
              setLiveOrderbook(null);
              setStashOpen(true);
            }}
            onToggleExchange={() => {
              if (exchangeOpen && !settingsOpen) {
                return;
              }
              setRecentsOpen(false);
              setShortcutsForced(false);
              setConverterOpen(false);
              setSettingsOpen(false);
              setRecombinatorOpen(false);
              setStashOpen(false);
              setInspectedGroupKey(null);
              setInspectedPinned(false);
              void hideInspectorWindow();
              setExchangeBackTarget('none');
              setExchangeTab('router');
              setExchangeOpen(true);
            }}
            onToggleRecombinator={handleToggleRecombinator}
            onTogglePin={handleTogglePin}
            onToggleSettings={() => {
              if (settingsOpen) {
                return;
              }
              setConverterOpen(false);
              setExchangeBackTarget('none');
              setInspectedGroupKey(null);
              setInspectedPinned(false);
              void hideInspectorWindow();
              setRecombinatorOpen(false);
              setSettingsOpenAdvanced(false);
              setFocusPoeSessId(false);
              setFocusUpdateSection(false);
              setSettingsOpen(true);
            }}
            onClose={handleClose}
          />
        </div>

        <div className={`overlay-body-stage ${panelContentFade ? 'overlay-body-fade-in' : ''}`}>
          <main className="overlay-body" ref={bodyElRef}>
            <div className="overlay-body-inner" ref={bodyInnerRef}>
              {showUpdateBanner && (
                <UpdateBanner
                  updateState={updateState}
                  onOpenUpdateSettings={handleOpenUpdateSettings}
                  onDownloadManual={handleOpenReleaseUrl}
                  onOpenNotes={handleOpenReleaseUrl}
                  onDismiss={handleDismissUpdate}
                />
              )}

              {elevation?.mismatch && (
                <div className="banner banner-warn">
                  <div className="banner-title">{t('error.uacTitle')}</div>
                  <div>{activeLocale === 'fr' && elevation.message ? elevation.message : t('error.uacDetail')}</div>
                </div>
              )}

              {!onboardingOpen && !stashOpen && !exchangeOpen && !settingsOpen && !isHomeMode && errorBanner && (
                <div className="banner banner-error">
                  <div className="banner-title">{errorBanner.title}</div>
                  <div>{errorBanner.detail}</div>
                </div>
              )}

              {onboardingOpen && (
                <OnboardingCard
                  appVersion={appVersion}
                  initialAutostartEnabled={autostartEnabled}
                  onComplete={handleCompleteOnboarding}
                />
              )}

              {!onboardingOpen && !exchangeOpen && !stashOpen && !recentsOpen && !orderbookOpen && !runeshapeOpen && !shortcutsForced && isPricing && !outcome && (
                <div className="loading-panel">
                  <span className="loading-spinner" />
                  <span>{t('footer.analyzingTrade2')}</span>
                </div>
              )}

              {!onboardingOpen && recentsOpen && !stashOpen && !exchangeOpen && (
                <RecentScansCard
                  entries={history}
                  activeIndex={historyIndex}
                  priceHotkey={settings.priceHotkey ?? 'Alt+E'}
                  staticData={activeStaticData}
                  runeshapeEntries={runeshapeHistory}
                  onSelectRuneshapeEntry={(rs) => {
                    setRuneshapeLines(rs.lines);
                    setRuneshapeMergeInfo(null);
                    setRuneshapeNotice(null);
                    setErrorBanner(null);
                    setLiveOrderbook(null);
                    setRecentsOpen(false);
                    setShortcutsForced(false);
                    setRuneshapeOpen(true);
                  }}
                  onSelectEntry={(idx) => {
                    setErrorBanner(null);
                    setLiveOrderbook(null);
                    setRuneshapeOpen(false);
                    setRecentsOpen(false);
                    setShortcutsForced(false);
                    if (idx !== historyIndex) {
                      handleNavigateHistory(idx);
                    }
                  }}
                  onClearHistory={() => {
                    setHistory([]);
                    setRuneshapeHistory([]);
                    setHistoryIndex(0);
                    setOutcome(null);
                    setErrorBanner(null);
                  }}
                />
              )}

              {!onboardingOpen && !exchangeOpen && !stashOpen && !recentsOpen && !shortcutsForced && runeshapeOpen && (
                <RuneshapePanel
                  summary={runeshapeSummary}
                  scanning={runeshapeScanning}
                  notice={runeshapeNotice}
                  lastMergeInfo={runeshapeMergeInfo}
                  staticData={activeStaticData}
                  onEstimateEntry={(entry) => void handleEstimateRuneshapeEntry(entry)}
                  onOpenTrade={handleOpenTrade}
                  onScanNext={() => void handleScanNextRuneshape()}
                  onClear={handleClearRuneshape}
                />
              )}

              {isHomeMode && (
                <HomeReadyCard
                  poe2Running={poe2Running}
                  priceHotkey={settings.priceHotkey ?? 'Alt+E'}
                  exchangeHotkey={settings.exchangeHotkey ?? 'Alt+C'}
                  stashHotkey={settings.stashHotkey ?? 'Alt+W'}
                />
              )}

              {!onboardingOpen && stashOpen && (
                <StashWealthPanel
                  rates={activeRatesForSearch ?? null}
                  exchangeSnapshot={exchangeSnapshot ?? pricecheckService.getActiveExchangeSnapshot()}
                  {...(activeStaticData ? { staticData: activeStaticData } : {})}
                  accountName={settings.stashAccountName}
                  onlyUnpriced={settings.stashOnlyUnpriced ?? true}
                  trashThresholdEx={settings.stashTrashThresholdEx ?? 5}
                  subTab={stashSubTab}
                  onSubTabChange={setStashSubTab}
                  optimizerConfig={settings.optimizerConfig}
                  actualProceedsOverrides={actualProceedsOverrides}
                  localAdjustedAt={settings.stashLocalAdjustedAt}
                  onUpdateActualProceeds={handleUpdateActualProceeds}
                  onFinishOptimizerSession={handleFinishOptimizerSession}
                  onUpdateOptimizerConfig={handleUpdateOptimizerConfig}
                  onOpenLiveOffers={(ctx) => {
                    const prevBook = liveOrderbookRef.current;
                    const sameBookPair =
                      prevBook?.wantCurrency &&
                      prevBook?.haveCurrency &&
                      ((prevBook.wantCurrency.id.toLowerCase() === ctx.wantId.toLowerCase() &&
                        prevBook.haveCurrency.id.toLowerCase() === ctx.haveId.toLowerCase()) ||
                        (prevBook.wantCurrency.id.toLowerCase() === ctx.haveId.toLowerCase() &&
                          prevBook.haveCurrency.id.toLowerCase() === ctx.wantId.toLowerCase()));
                    if (!sameBookPair) {
                      setLiveOrderbook({
                        wantCurrency: {
                          id: ctx.wantId,
                          name: ctx.wantName,
                          category: ctx.wantCategory,
                          confidence: 1,
                          matchedLine: ctx.wantName,
                        },
                        haveCurrency: {
                          id: ctx.haveId,
                          name: ctx.haveName,
                          category: ctx.haveCategory,
                          confidence: 1,
                          matchedLine: ctx.haveName,
                        },
                        available: [],
                        competing: [],
                        panelBounds: { left: 0, right: 0, top: 0, bottom: 0 },
                        ratioColumnSplitX: 0,
                        rawAvailableCount: 0,
                        rawCompetingCount: 0,
                      });
                      setLiveOrderbookOcrDebug(null);
                      setLiveOrderbookUpdatedAt(null);
                    }
                    setOptimizerLiveContext(ctx);
                    setExchangeWantId(ctx.wantId);
                    setExchangeHaveId(ctx.haveId);
                    setExchangeAmount(Math.max(1, Math.round(ctx.qty)));
                    setExchangeQtySide(ctx.qtySide);
                    setExchangeBackTarget('optimizer');
                    setExchangeTab('live');
                    setStashSubTab('optimizer');
                    setStashOpen(false);
                    setExchangeOpen(true);
                  }}
                  onOpenSettings={() => {
                    setSettingsOpenAdvanced(false);
                    setFocusPoeSessId(false);
                    setFocusUpdateSection(false);
                    setSettingsOpen(true);
                  }}
                />
              )}

              {!onboardingOpen && exchangeOpen && (
                <CurrencyExchangePanel
                  rates={activeRatesForSearch ?? null}
                  exchangeSnapshot={exchangeSnapshot ?? pricecheckService.getActiveExchangeSnapshot()}
                  {...(activeStaticData ? { staticData: activeStaticData } : {})}
                  initialTab={exchangeTab}
                  initialHaveId={exchangeHaveId}
                  initialWantId={exchangeWantId}
                  initialAmount={exchangeAmount}
                  initialQtySide={exchangeQtySide}
                  liveSpreads={freshLiveSpreads}
                  liveOrderbook={liveOrderbook}
                  liveOrderbooksByPair={liveOrderbooksByPair}
                  liveOrderbookUpdatedAt={liveOrderbookUpdatedAt}
                  liveOrderbookOcrDebug={liveOrderbookOcrDebug}
                  {...(liveOrderbookHourlySpreadPct !== undefined
                    ? { liveOrderbookHourlySpreadPct }
                    : {})}
                  optimizerContext={optimizerLiveContext}
                  cameFromCard={
                    exchangeBackTarget !== 'none' &&
                    !(exchangeTab === 'live' && Boolean(optimizerLiveContext))
                  }
                  backButtonLabel={exchangeBackLabel}
                  onTabChange={setExchangeTab}
                  onPairStateChange={(next) => {
                    setExchangeWantId(next.wantId);
                    setExchangeHaveId(next.haveId);
                    setExchangeAmount(next.qty);
                    setExchangeQtySide(next.qtySide);
                  }}
                  onChangeLiveOrderbookPair={(want, have) => {
                    if (!liveOrderbook) return;
                    const updated: ParsedExchangeOrderbook = { ...liveOrderbook };
                    if (want) updated.wantCurrency = want;
                    else delete updated.wantCurrency;
                    if (have) updated.haveCurrency = have;
                    else delete updated.haveCurrency;
                    setLiveOrderbook(updated);
                    const ask0 = updated.available[0];
                    const bid0 = updated.competing[0];
                    const sp =
                      ask0 && bid0 && ask0.havePerWant > 0
                        ? Math.max(0, Math.round((((ask0.havePerWant - bid0.havePerWant) / ask0.havePerWant) * 100) * 10) / 10)
                        : null;
                    pricecheckService.recordLiveSpread(updated, sp);
                    setLiveSpreadsVersion((v) => v + 1);
                  }}
                  onBackToOptimizer={() => {
                    setExchangeOpen(false);
                    setOptimizerLiveContext(null);
                    setExchangeBackTarget('none');
                    setStashSubTab('optimizer');
                    setStashOpen(true);
                  }}
                  onValidateOptimizerProceeds={(rowKey, currency: CurrencyTargetName, amount, meta) => {
                    const isBlock2 = meta?.block === 2;
                    handleUpdateActualProceeds({
                      ...actualProceedsOverrides,
                      [rowKey]: {
                        currency,
                        amount: isBlock2 && meta ? meta.actualSoldQty : amount,
                        ...(meta ? { actualSoldQty: meta.actualSoldQty } : {}),
                        actualReceivedQty: amount,
                        ...(meta
                          ? {
                              paidCurrency: meta.paidCurrency,
                              receivedCurrency: meta.receivedCurrency,
                            }
                          : {}),
                        selectedTier: 'manual',
                        timestamp: Date.now(),
                        done: true,
                      },
                    });
                    setExchangeOpen(false);
                    setOptimizerLiveContext(null);
                    setExchangeBackTarget('none');
                    setStashSubTab('optimizer');
                    setStashOpen(true);
                  }}
                  onConfirmStrategy={(payload) => {
                    handleUpdateActualProceeds({
                      ...actualProceedsOverrides,
                      [payload.rowKey]: {
                        currency: payload.targetCurrency,
                        amount: payload.block === 1 ? payload.actualReceivedQty : payload.actualSoldQty,
                        actualSoldQty: payload.actualSoldQty,
                        actualReceivedQty: payload.actualReceivedQty,
                        receivedCurrency: payload.receivedCurrency,
                        paidCurrency: payload.paidCurrency,
                        goldSpent: payload.goldSpent,
                        selectedTier: payload.selectedTier,
                        timestamp: payload.timestamp,
                        done: true,
                      },
                    });
                    setExchangeOpen(false);
                    setOptimizerLiveContext(null);
                    setExchangeBackTarget('none');
                    setStashSubTab('optimizer');
                    setStashOpen(true);
                  }}
                  onInspectCurrency={(id, name, category) => {
                    void handleSelectCurrencyQuick({
                      id,
                      name,
                      category,
                      valueInExalted: activeRatesForSearch?.ratesInExalted[id] ?? 1,
                    });
                  }}
                  onBackToCard={handleBackFromExchange}
                />
              )}

              {!onboardingOpen && !exchangeOpen && !stashOpen && !recentsOpen && !orderbookOpen && !runeshapeOpen && !shortcutsForced && outcome && (
                <div className="outcome-stack">
                  {outcome.ladder.mode === 'direct-currency' &&
                  outcome.currencyAdvice &&
                  !outcome.searchError ? (
                    <>
                      <CurrencyCard
                        advice={outcome.currencyAdvice}
                        rates={outcome.rates}
                        {...(activeStaticData ? { staticData: activeStaticData } : {})}
                        isPricing={isPricing}
                        onCopyPrice={handleCopyPrice}
                        onForceTradeSearch={() => void handleRerunSearch({ forceSearch: true })}
                        onSelectCurrency={(entry) => void handleSelectCurrencyQuick(entry)}
                        onOpenExchange={(haveId, stackSize, wantId) => {
                          const fallbackWant = haveId === 'divine' ? 'exalted' : 'divine';
                          const resolvedWant = wantId && wantId !== haveId ? wantId : fallbackWant;
                          const hasFreshLiveBook = Boolean(
                            liveOrderbook &&
                              (liveOrderbook.available.length > 0 || liveOrderbook.competing.length > 0) &&
                              liveOrderbookUpdatedAt &&
                              Date.now() - liveOrderbookUpdatedAt <= 3 * 60 * 1000 &&
                              liveOrderbook.wantCurrency &&
                              liveOrderbook.haveCurrency &&
                              ((liveOrderbook.wantCurrency.id.toLowerCase() === resolvedWant.toLowerCase() &&
                                liveOrderbook.haveCurrency.id.toLowerCase() === haveId.toLowerCase()) ||
                                (liveOrderbook.wantCurrency.id.toLowerCase() === haveId.toLowerCase() &&
                                  liveOrderbook.haveCurrency.id.toLowerCase() === resolvedWant.toLowerCase())),
                          );
                          setExchangeHaveId(haveId);
                          setExchangeWantId(resolvedWant);
                          setExchangeAmount(stackSize > 0 ? stackSize : 1);
                          setExchangeQtySide('have');
                          setExchangeTab(hasFreshLiveBook ? 'live' : 'router');
                          setExchangeBackTarget('card');
                          setExchangeOpen(true);
                        }}
                      />
                      {ritualState && ritualState.detected && (
                        <RitualFavourBanner
                          ritualState={ritualState}
                          unitPriceEx={ritualUnitPriceEx}
                          stackSize={outcome.item.stackSize?.current ?? 1}
                          divToExRate={outcome.rates.divineInExalted}
                          patientDevotion={settings.ritualPatientDevotion}
                          isPricing={isPricing}
                          onUpdateTributeCost={handleUpdateRitualTributeCost}
                        />
                      )}
                    </>
                  ) : (
                    <>
                      <EstimateBanner
                        {...(outcome.estimate ? { estimate: outcome.estimate } : {})}
                        {...(outcome.directEstimate ? { directEstimate: outcome.directEstimate } : {})}
                        {...(outcome.searchError ? { searchError: outcome.searchError } : {})}
                        searchPhase={searchPhase}
                        {...(provisionalEstimate ? { provisionalEstimate } : {})}
                        {...(searchReadyInfo ? { searchReadyInfo } : {})}
                        {...(activeStaticData ? { staticData: activeStaticData } : {})}
                        ladder={outcome.ladder}
                        priceOption={priceOption}
                        status={status}
                        indexed={indexed}
                        isDirty={isDirty}
                        showInlineSearch={outcome.item.isUnique || !filterRows.some((r) => r.selectable)}
                        isPricing={isPricing}
                        onChangeStatus={handleChangeStatus}
                        onChangeIndexed={handleChangeIndexed}
                        onOpenSettings={() => {
                          setInspectedGroupKey(null);
                          setInspectedPinned(false);
                          void hideInspectorWindow();
                          setSettingsOpenAdvanced(false);
                          setFocusPoeSessId(false);
                          setFocusUpdateSection(false);
                          setSettingsOpen(true);
                        }}
                        onCopyPrice={handleCopyPrice}
                        onOpenTrade={handleOpenTrade}
                        onSearch={() => void handleRerunSearch()}
                        onForceTradeSearch={() => void handleRerunSearch({ forceSearch: true })}
                        onRetry={() => void handleRerunSearch()}
                      />

                      {ritualState && ritualState.detected && (
                        <RitualFavourBanner
                          ritualState={ritualState}
                          unitPriceEx={ritualUnitPriceEx}
                          stackSize={outcome.item.stackSize?.current ?? 1}
                          divToExRate={outcome.rates.divineInExalted}
                          patientDevotion={settings.ritualPatientDevotion}
                          isPricing={isPricing}
                          onUpdateTributeCost={handleUpdateRitualTributeCost}
                        />
                      )}

                      <ItemFilterCard
                        item={outcome.item}
                        ranking={outcome.ranking}
                        affixBalance={affixBalance}
                        showDetailedAffixBar={showDetailedAffixBar}
                        rows={filterRows}
                        activeSelection={activeSelection}
                        activeTolerance={activeTolerance}
                        isDirty={isDirty}
                        isPricing={isPricing}
                        wellOfSouls={wellOfSouls}
                        onScanWellOfSouls={() => void handleScanWellOfSouls()}
                        onEstimateWellOption={(opt) => void handleEstimateWellOption(opt)}
                        onOpenWellTrade={handleOpenTrade}
                        onToggleRow={handleToggleRow}
                        onChangeBound={handleChangeBound}
                        onChangeRarity={handleChangeRarity}
                        onApplySelection={handleApplySelection}
                        onApplyTolerance={handleApplyTolerance}
                        onSearch={() => void handleRerunSearch()}
                      />

                      {searchPhase === 'idle' &&
                        outcome.ladder.mode === 'trade-search' &&
                        !outcome.searchError && (
                          <MarketListings
                            groups={priceGroups}
                            totalHits={outcome.ladder.totalHits}
                            remainingCount={outcome.ladder.remainingResultIds?.length ?? 0}
                            isLoadingMore={isLoadingMore}
                            onLoadMore={() => void handleLoadMoreListings()}
                            medianGroupKey={medianGroupKey}
                            {...(activeStaticData ? { staticData: activeStaticData } : {})}
                            inspectedGroupKey={inspectedGroupKey}
                            onInspectGroup={handleInspectGroup}
                            onHoverInspectGroup={handleHoverInspectGroup}
                            onLeaveInspectTrigger={scheduleCloseInspector}
                            onCopyPrice={handleCopyPrice}
                          />
                        )}
                    </>
                  )}
                </div>
              )}
            </div>
          </main>

          {recombinatorOpen &&
            !settingsOpen &&
            recombinatorItemA &&
            recombinatorPartners.length > 0 && (
              <RecombinatorPanel
                itemA={recombinatorItemA}
                partners={recombinatorPartners}
                selectedPartnerRawText={recombinatorPartnerRawText}
                estimatesByComboKey={recombinatorEstimates}
                onSelectPartner={setRecombinatorPartnerRawText}
                onEstimateCombo={(key, partnerItem, evaluation) =>
                  void handleEstimateRecombinatorCombo(key, partnerItem, evaluation)
                }
                onOpenTrade={handleOpenTrade}
                onClose={() => setRecombinatorOpen(false)}
              />
            )}

          {settingsOpen && (
            <SettingsDrawer
              settings={settings}
              activeLeague={activeLeague}
              leagues={availableLeagues}
              activeMetaWeights={activeMetaWeights}
              appVersion={appVersion}
              autostartEnabled={autostartEnabled}
              authStatus={authStatus}
              initialOpenAdvanced={settingsOpenAdvanced}
              focusPoeSessId={focusPoeSessId}
              focusUpdateSection={focusUpdateSection}
              updateState={updateState}
              onRefreshRemoteWeights={(url) => pricecheckService.refreshRemoteMetaWeights(url)}
              onCheckUpdates={handleCheckUpdates}
              onInstallUpdate={handleInstallUpdate}
              onOpenReleaseUrl={handleOpenReleaseUrl}
              onReopenOnboarding={handleReopenOnboarding}
              onAutostartChange={setAutostartEnabledState}
              onSwitchToAnonymous={async () => {
                const res = await pricecheckService.clearSessionCookie();
                setSettings(res.settings);
                setRateLimit(res.rateLimit);
              }}
              onSave={handleSaveSettings}
              onClose={handleCloseSettings}
            />
          )}
        </div>

        {converterOpen && cacheState.status === 'ready' && (
          <div
            className="converter-backdrop"
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setConverterOpen(false);
            }}
          />
        )}

        <div ref={footerWrapRef} className="footer-wrap">
          <FooterBar
            cacheState={cacheState}
            {...(activeStaticData ? { staticData: activeStaticData } : {})}
            rateLimit={rateLimit}
            authStatus={authStatus}
            converterOpen={converterOpen && cacheState.status === 'ready'}
            updateState={updateState}
            onToggleConverter={() => setConverterOpen((prev) => !prev)}
            onCloseConverter={() => setConverterOpen(false)}
            onCopyValue={handleCopyPrice}
            onOpenUpdateSettings={handleOpenUpdateSettings}
            onOpenExpiredSessionSettings={handleOpenExpiredSessionSettings}
            onSync={() => {
              void runSync(true);
              void handleCheckUpdates();
            }}
          />
        </div>
      </div>
    </div>
    </I18nProvider>
  );
}
