import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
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
  parseRitualTributeFromClipboard,
  resolveExactBaseType,
  type CurrencyExchangeSnapshot,
  type CurrencySearchEntry,
  type ListingModComparisonResult,
  type MetaWeights,
  type ParsedExchangeOrderbook,
  type ParsedItem,
  type RecombinatorComboEvaluation,
  type TradeAuthStatus,
  type TradeIndexedOption,
  type TradePriceOption,
  type TradeRarityOption,
  type TradeSearchStatus,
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
  scanWellOfSouls,
  setAutostartEnabled,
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
import { ItemFilterCard } from './components/ItemFilterCard.js';
import { MarketListings } from './components/MarketListings.js';
import { OnboardingCard } from './components/OnboardingCard.js';
import { OrderbookCard } from './components/OrderbookCard.js';
import {
  RecombinatorPanel,
  type RecombinatorItemSide,
} from './components/RecombinatorPanel.js';
import { RitualFavourBanner } from './components/RitualFavourBanner.js';
import { SettingsDrawer } from './components/SettingsDrawer.js';
import { UpdateBanner } from './components/UpdateBanner.js';
import {
  pricecheckService,
  type PricecheckOutcome,
  type ProvisionalNinjaEstimate,
  type RateLimitSnapshot,
  type RecombinatorComboEstimate,
  type WellOptionPriceEstimate,
} from './services/pricecheck-service.js';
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

const BASE_OVERLAY_WIDTH = 600;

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
  const [exchangeCameFromCard, setExchangeCameFromCard] = useState(false);
  const [exchangeTab, setExchangeTab] = useState<ExchangePanelTab>('router');
  const [exchangeHaveId, setExchangeHaveId] = useState('divine');
  const [exchangeWantId, setExchangeWantId] = useState('exalted');
  const [exchangeAmount, setExchangeAmount] = useState(1);
  const [exchangeSnapshot, setExchangeSnapshot] = useState<CurrencyExchangeSnapshot | null>(() =>
    pricecheckService.getActiveExchangeSnapshot(),
  );
  const [liveOrderbook, setLiveOrderbook] = useState<ParsedExchangeOrderbook | null>(null);
  const [liveOrderbookOcrDebug, setLiveOrderbookOcrDebug] = useState<CursorOcrPayload | null>(null);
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

  // Apply UI scale, font style theme, and locale synchronization across services & Rust tray
  useEffect(() => {
    document.documentElement.style.setProperty('--ui-scale', String(settings.uiScale));
    document.documentElement.setAttribute('data-font-style', settings.fontStyle);
  }, [settings.fontStyle, settings.uiScale]);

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

  const syncOutcomeToControls = useCallback(
    (
      result: PricecheckOutcome,
      selection: SelectionPresetKind | null,
      tolerance: TolerancePresetKind | null,
      presetRows?: FilterRow[],
    ) => {
      setOutcome(result);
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
      setLiveOrderbook(null);
      setConverterOpen(false);
      setInspectedGroupKey(null);
      setInspectedPinned(false);
      void hideInspectorWindow();
      setRecombinatorOpen(false);
      setWellOfSouls(null);
      setRitualState(null);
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
      setLiveOrderbook(null);
      setConverterOpen(false);
      setInspectedGroupKey(null);
      setInspectedPinned(false);
      void hideInspectorWindow();
      setRecombinatorOpen(false);
      setWellOfSouls(null);
      setRitualState(null);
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

        const minDrawerHeight =
          settingsOpen || recombinatorOpen ? 500 : 320;
        const desiredHeight = Math.ceil(Math.max(contentHeight, minDrawerHeight));
        const desiredWidth = Math.round(BASE_OVERLAY_WIDTH * settings.uiScale);
        void resizeOverlayHeight(desiredHeight, desiredWidth, lockedWellRectRef.current);
      });
    };

    const observer = new ResizeObserver(measureAndResize);
    observer.observe(headerWrap);
    observer.observe(bodyInner);
    observer.observe(footerWrap);
    measureAndResize();

    const authStatus: TradeAuthStatus =
    rateLimit.authStatus ?? (settings.poeSessId ? 'configured' : 'none');

  return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [
    settings.uiScale,
    settingsOpen,
    recombinatorOpen,
    onboardingOpen,
    outcome,
    isPricing,
    errorBanner,
    wellOfSouls,
    lockedWellRect,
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
        const unlistenCapture = await listen<ItemCapturedEvent>('item-captured', (event) => {
          if (!active) return;
          const payload = event.payload;
          setElevation(payload.elevation);
          lastPoeHwndRef.current = payload.capture.poeHwnd;
          lastCursorRef.current = { x: payload.capture.cursorX, y: payload.capture.cursorY };

          if (bootCoordinatorRef.current.onManualOpen().runInitialNetworkBoot) {
            void runSync(false, true);
            runStartupNetworkSideEffects(appVersionRef.current);
          }

          setOnboardingOpen(false);
          void setOnboardingActive(false);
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
                    const ask0 = parsedBook.available[0];
                    const bid0 = parsedBook.competing[0];
                    const liveSpread =
                      ask0 && bid0 && ask0.havePerWant > 0
                        ? Math.max(0, Math.round((((ask0.havePerWant - bid0.havePerWant) / ask0.havePerWant) * 100) * 10) / 10)
                        : null;
                    pricecheckService.recordLiveSpread(parsedBook, liveSpread);
                    setLiveSpreadsVersion((v) => v + 1);
                    setConverterOpen(false);
                    setExchangeOpen(false);
                    setSettingsOpen(false);
                    setRecombinatorOpen(false);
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
                    setLiveOrderbook(parsedBook);
                    setLiveOrderbookOcrDebug(payload.ocrCapture);
                    setFailedOcrDebug(null);
                    setShowFailedOcrDebug(false);
                    setIsPricing(false);
                    const originX = payload.ocrCapture.captureOriginX;
                    const outer = parsedBook.exchangeOuterBounds;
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
          setLiveOrderbook(null);
          setErrorBanner(null);
          setInspectedGroupKey(null);
          setInspectedPinned(false);
          void hideInspectorWindow();
          setExchangeTab('router');
          setExchangeCameFromCard(false);
          setExchangeHaveId('divine');
          setExchangeWantId('exalted');
          setExchangeAmount(1);
          setExchangeOpen(true);
        });
        unlisteners.push(unlistenOpenExchange);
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

  const orderbookOpen = Boolean(liveOrderbook) && !exchangeOpen;
  const isHomeMode =
    !onboardingOpen && !exchangeOpen && !orderbookOpen && !isPricing && !outcome && !errorBanner;
  const orderbookSubtitle = liveOrderbook
    ? liveOrderbook.wantCurrency || liveOrderbook.haveCurrency
      ? `${liveOrderbook.wantCurrency?.name ?? '?'} <-> ${liveOrderbook.haveCurrency?.name ?? '?'}`
      : undefined
    : undefined;
  const frameRaritySlug = exchangeOpen || orderbookOpen || isHomeMode ? 'currency' : cardRaritySlug;
  const exchangeTabLabel = t('header.exchangeSubtitleDefault');
  const exchangeBackLabel = outcome?.item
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
      >
        <div ref={headerWrapRef} className="header-wrap" onMouseDown={handleHeaderMouseDown}>
          <HeaderBar
            item={outcome?.item}
            affixBalance={affixBalance}
            showDetailedAffixBar={showDetailedAffixBar}
            isPinned={isPinned}
            settingsOpen={settingsOpen}
            exchangeOpen={exchangeOpen}
            exchangeTabLabel={exchangeTabLabel}
            exchangeBackLabel={exchangeBackLabel}
            orderbookOpen={orderbookOpen}
            orderbookSubtitle={orderbookSubtitle}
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
            onBackFromExchange={() => setExchangeOpen(false)}
            onToggleExchange={() => {
              setConverterOpen(false);
              setSettingsOpen(false);
              setRecombinatorOpen(false);
              setInspectedGroupKey(null);
              setInspectedPinned(false);
              void hideInspectorWindow();
              setExchangeCameFromCard(false);
              setLiveOrderbook(null);
              setExchangeOpen((prev) => {
                if (!prev) {
                  setExchangeHaveId('divine');
                  setExchangeWantId('exalted');
                  setExchangeAmount(1);
                }
                return !prev;
              });
            }}
            onToggleRecombinator={handleToggleRecombinator}
            onTogglePin={handleTogglePin}
            onToggleSettings={() => {
              setConverterOpen(false);
              setInspectedGroupKey(null);
              setInspectedPinned(false);
              void hideInspectorWindow();
              setRecombinatorOpen(false);
              setSettingsOpenAdvanced(false);
              setFocusPoeSessId(false);
              setFocusUpdateSection(false);
              setSettingsOpen((prev) => !prev);
            }}
            onClose={handleClose}
          />
        </div>

        <div className="overlay-body-stage">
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

              {errorBanner && (
                <div className="banner banner-error">
                  <div className="banner-title">{errorBanner.title}</div>
                  <div>{errorBanner.detail}</div>
                  {errorBanner.kind === 'capture-failed' && (
                    <div className="error-quick-search-wrap">
                      <CurrencyQuickSearch
                        rates={activeRatesForSearch}
                        staticData={activeStaticData}
                        placeholder={t('error.captureSearchPlaceholder')}
                        onSelect={(entry) => void handleSelectCurrencyQuick(entry)}
                      />
                      {failedOcrDebug && failedOcrDebug.lines.length > 0 && (() => {
                        const dump = [
                          [
                            `capture: ${Math.round(failedOcrDebug.captureWidth)}x${Math.round(failedOcrDebug.captureHeight)}`,
                            `origin: (${Math.round(failedOcrDebug.captureOriginX ?? 0)},${Math.round(failedOcrDebug.captureOriginY ?? 0)})`,
                            `cursorRel: (${Math.round(failedOcrDebug.cursorRelX)},${Math.round(failedOcrDebug.cursorRelY)})`,
                            `segments: ${failedOcrDebug.lines.length}`,
                            ...(failedOcrDebug.debugNote ? [`note: ${failedOcrDebug.debugNote}`] : []),
                          ].join(' | '),
                          ...failedOcrDebug.lines.map(
                            (l) =>
                              `[${Math.round(l.x)},${Math.round(l.y)} ${Math.round(l.width)}x${Math.round(l.height)}] ${l.text}`,
                          ),
                        ].join('\n');
                        return (
                          <div className="obc-debug-wrap" style={{ marginTop: '0.45rem' }}>
                            <div className="obc-debug-bar">
                              <button
                                type="button"
                                className="obc-debug-toggle"
                                onClick={() => setShowFailedOcrDebug((v) => !v)}
                                aria-expanded={showFailedOcrDebug}
                              >
                                {showFailedOcrDebug
                                  ? t('obc.hideOcrDebug')
                                  : t('obc.showOcrDebug', { count: failedOcrDebug.lines.length })}
                              </button>
                              {showFailedOcrDebug && (
                                <button
                                  type="button"
                                  className="obc-debug-copy"
                                  onClick={() => {
                                    void copyTextToClipboard(dump);
                                    setCopiedFailedOcrFlash(true);
                                    window.setTimeout(() => setCopiedFailedOcrFlash(false), 1200);
                                  }}
                                >
                                  {copiedFailedOcrFlash ? t('common.copied') : t('common.copy')}
                                </button>
                              )}
                            </div>
                            {showFailedOcrDebug && (
                              <pre className="obc-debug-box mono">{dump}</pre>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              )}

              {onboardingOpen && (
                <OnboardingCard
                  appVersion={appVersion}
                  initialAutostartEnabled={autostartEnabled}
                  onComplete={handleCompleteOnboarding}
                />
              )}

              {!onboardingOpen && !exchangeOpen && !orderbookOpen && isPricing && !outcome && (
                <div className="loading-panel">
                  <span className="loading-spinner" />
                  <span>{t('footer.analyzingTrade2')}</span>
                </div>
              )}

              {isHomeMode && (
                <HomeReadyCard
                  poe2Running={poe2Running}
                  priceHotkey={settings.priceHotkey ?? 'Alt+E'}
                  exchangeHotkey={settings.exchangeHotkey ?? 'Alt+C'}
                  onOpenExchange={() => {
                    setConverterOpen(false);
                    setSettingsOpen(false);
                    setRecombinatorOpen(false);
                    setLiveOrderbook(null);
                    setErrorBanner(null);
                    setExchangeTab('router');
                    setExchangeCameFromCard(false);
                    setExchangeHaveId('divine');
                    setExchangeWantId('exalted');
                    setExchangeAmount(1);
                    setExchangeOpen(true);
                  }}
                  onOpenSettings={() => {
                    setConverterOpen(false);
                    setRecombinatorOpen(false);
                    setInspectedGroupKey(null);
                    setInspectedPinned(false);
                    void hideInspectorWindow();
                    setSettingsOpenAdvanced(false);
                    setFocusPoeSessId(false);
                    setFocusUpdateSection(false);
                    setSettingsOpen(true);
                  }}
                />
              )}

              {!onboardingOpen && orderbookOpen && liveOrderbook && (
                <OrderbookCard
                  orderbook={liveOrderbook}
                  rates={activeRatesForSearch ?? null}
                  {...(activeStaticData ? { staticData: activeStaticData } : {})}
                  {...(liveOrderbookHourlySpreadPct !== undefined
                    ? { hourlySpreadPct: liveOrderbookHourlySpreadPct }
                    : {})}
                  ocrDebug={liveOrderbookOcrDebug}
                  onChangePair={(want, have) => {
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
                  onOpenRouter={(haveId, wantId, haveQty) => {
                    setLiveOrderbook(null);
                    setExchangeHaveId(haveId);
                    setExchangeWantId(wantId);
                    setExchangeAmount(haveQty > 0 ? haveQty : 1);
                    setExchangeTab('router');
                    setExchangeCameFromCard(false);
                    setExchangeOpen(true);
                  }}
                  onInspectWant={(want) => {
                    setLiveOrderbook(null);
                    void handleSelectCurrencyQuick({
                      id: want.id,
                      name: want.name,
                      category: want.category,
                      valueInExalted: activeRatesForSearch?.ratesInExalted[want.id] ?? 1,
                    });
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
                  liveSpreads={freshLiveSpreads}
                  cameFromCard={exchangeCameFromCard}
                  onTabChange={setExchangeTab}
                  onInspectCurrency={(id, name, category) => {
                    void handleSelectCurrencyQuick({
                      id,
                      name,
                      category,
                      valueInExalted: activeRatesForSearch?.ratesInExalted[id] ?? 1,
                    });
                  }}
                  onBackToCard={() => setExchangeOpen(false)}
                />
              )}

              {!onboardingOpen && !exchangeOpen && !orderbookOpen && outcome && (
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
                        onOpenExchange={(haveId, stackSize) => {
                          setExchangeHaveId(haveId);
                          setExchangeWantId(haveId === 'divine' ? 'exalted' : 'divine');
                          setExchangeAmount(stackSize > 0 ? stackSize : 1);
                          setExchangeTab('router');
                          setExchangeCameFromCard(true);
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
