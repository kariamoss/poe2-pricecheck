import { useEffect, useMemo, useState } from 'react';
import {
  type ActualProceedsOverridesMap,
  STASH_SCAN_GROUPS,
  applyConfirmedTradesToSummary,
  formatStashTabLabel,
  mergeGroupSnapshots,
  type CurrencyExchangeSnapshot,
  type CurrencyOptimizerConfig,
  type CurrencyRatesSnapshot,
  type StashScanGroupId,
  type StashWealthRow,
  type TradeStaticCategory,
} from '@poe2-pricecheck/core';
import { useI18n, type TranslationKey } from '../i18n/index.js';
import {
  stashScannerService,
  type StashStateResponse,
} from '../services/stash-scanner-service.js';
import {
  CurrencyOptimizerTab,
  type OptimizerLiveOffersContext,
} from './CurrencyOptimizerTab.js';
import { CloseIcon, RefreshIcon, SearchIcon } from './Icons.js';

export type { OptimizerLiveOffersContext };
export type StashPanelSubTab = 'inventory' | 'optimizer';

interface StashWealthPanelProps {
  rates: CurrencyRatesSnapshot | null;
  exchangeSnapshot?: CurrencyExchangeSnapshot | null | undefined;
  staticData?: TradeStaticCategory[] | undefined;
  accountName?: string | undefined;
  onlyUnpriced: boolean;
  trashThresholdEx: number;
  subTab?: StashPanelSubTab | undefined;
  onSubTabChange?: ((tab: StashPanelSubTab) => void) | undefined;
  optimizerConfig?: CurrencyOptimizerConfig | undefined;
  actualProceedsOverrides?: ActualProceedsOverridesMap | undefined;
  localAdjustedAt?: number | undefined;
  onUpdateActualProceeds?: ((next: ActualProceedsOverridesMap) => void) | undefined;
  onFinishOptimizerSession?: ((doneOverrides: ActualProceedsOverridesMap) => void) | undefined;
  onUpdateOptimizerConfig?: ((next: CurrencyOptimizerConfig) => void) | undefined;
  onOpenLiveOffers?: ((context: OptimizerLiveOffersContext) => void) | undefined;
  onOpenSettings: () => void;
}

const GROUP_LABEL_KEYS: Record<StashScanGroupId, TranslationKey> = {
  currency: 'stash.groupCurrency',
  runes: 'stash.groupRunes',
  ritual_fragments: 'stash.groupRitualFragments',
  maps: 'stash.groupMaps',
  uniques: 'stash.groupUniques',
  gear: 'stash.groupGear',
};

const ALL_STASH_GROUP_IDS: readonly StashScanGroupId[] = STASH_SCAN_GROUPS.map((g) => g.id);

function formatGroupedInt(value: number): string {
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function formatExOrDiv(
  ex: number,
  div: number,
  divineRate: number,
): { primary: string; secondary: string | null } {
  const safeEx = Number.isFinite(ex) ? ex : 0;
  const safeDiv = Number.isFinite(div) ? div : divineRate > 0 ? safeEx / divineRate : 0;
  if (safeDiv >= 1) {
    return {
      primary: `${safeDiv >= 10 ? formatGroupedInt(safeDiv) : safeDiv.toFixed(1)} div`,
      secondary: `${formatGroupedInt(safeEx)} ex`,
    };
  }
  return {
    primary: `${safeEx >= 10 ? formatGroupedInt(safeEx) : safeEx.toFixed(1)} ex`,
    secondary: safeDiv >= 0.05 ? `${safeDiv.toFixed(2)} div` : null,
  };
}

function formatDeltaEx(delta: number): string {
  const sign = delta > 0 ? '+' : '';
  const rounded = Math.abs(delta) >= 10 ? Math.round(delta) : Math.round(delta * 10) / 10;
  return `${sign}${rounded} ex`;
}

function rarityClass(rarity: StashWealthRow['rarity']): string {
  switch (rarity) {
    case 'Unique':
      return 'rarity-unique';
    case 'Rare':
      return 'rarity-rare';
    case 'Magic':
      return 'rarity-magic';
    case 'Currency':
      return 'rarity-currency';
    case 'Gem':
      return 'rarity-gem';
    default:
      return 'rarity-normal';
  }
}

export function StashWealthPanel({
  rates,
  exchangeSnapshot,
  staticData,
  accountName,
  onlyUnpriced,
  trashThresholdEx,
  subTab: controlledSubTab,
  onSubTabChange,
  optimizerConfig,
  actualProceedsOverrides,
  localAdjustedAt,
  onUpdateActualProceeds,
  onFinishOptimizerSession,
  onUpdateOptimizerConfig,
  onOpenLiveOffers,
  onOpenSettings,
}: StashWealthPanelProps) {
  const { t, locale } = useI18n();
  const [localSubTab, setLocalSubTab] = useState<StashPanelSubTab>(controlledSubTab ?? 'inventory');
  const activeSubTab = controlledSubTab ?? localSubTab;
  const setActiveSubTab = (next: StashPanelSubTab) => {
    setLocalSubTab(next);
    onSubTabChange?.(next);
  };
  const [state, setState] = useState<StashStateResponse>(() =>
    stashScannerService.getCachedState(),
  );
  const [selectedTab, setSelectedTab] = useState<string>('__all__');
  const [sessionFinishedNotice, setSessionFinishedNotice] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    let mounted = true;
    void stashScannerService.getState().then((st) => {
      if (mounted) {
        setState(st);
        // Re-evaluate `source: 'snapshot'` prices immediately on open (0 Trade2 requests)
        void stashScannerService.recomputeLocalSnapshotPrices();
      }
    });
    const unsubState = stashScannerService.subscribeState((next) => {
      if (mounted) {
        setState(next);
      }
    });
    const unsubProg = stashScannerService.subscribeProgress((progress) => {
      if (mounted) {
        setState((prev) => ({ ...prev, progress }));
      }
    });
    return () => {
      mounted = false;
      unsubState();
      unsubProg();
    };
  }, []);

  const { snapshot, groupSnapshots, priceCache, progress, previousHistory } = state;
  const isBusy =
    progress.status === 'fetching-tab' ||
    progress.status === 'pricing' ||
    progress.status === 'paused';

  // Tick every 1s while paused or cooling down after an HTTP 429; otherwise every 30s
  const hasActiveCountdown =
    progress.status === 'paused' ||
    Boolean(progress.resumeAtMs && progress.resumeAtMs > nowTick);
  useEffect(() => {
    const intervalMs = hasActiveCountdown ? 1_000 : 30_000;
    const timer = window.setInterval(() => setNowTick(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [hasActiveCountdown]);

  const hasGroupCache = Object.keys(groupSnapshots).length > 0;
  const merged = useMemo(() => {
    if (hasGroupCache) {
      // Always display all groups so legacy partial `enabledGroups` never hide real tabs
      return mergeGroupSnapshots(groupSnapshots, ALL_STASH_GROUP_IDS, {
        prices: priceCache,
        previousSnapshot: previousHistory,
        ...(rates ? { rates } : {}),
        groupIdentical: true,
      });
    }
    const fakeGroups = snapshot
      ? {
          currency: {
            groupId: 'currency' as const,
            scannedAt: snapshot.scannedAt,
            items: snapshot.items,
            totalReported: snapshot.totalReported ?? snapshot.items.length,
            truncated: Boolean(snapshot.truncated),
          },
        }
      : {};
    return mergeGroupSnapshots(fakeGroups, ['currency'], {
      prices: priceCache,
      previousSnapshot: previousHistory,
      ...(rates ? { rates } : {}),
      groupIdentical: true,
    });
  }, [hasGroupCache, groupSnapshots, priceCache, previousHistory, rates, snapshot]);

  const { summary: baseSummary } = merged;
  const effectiveSummary = useMemo(
    () =>
      applyConfirmedTradesToSummary(
        baseSummary,
        actualProceedsOverrides ?? {},
        rates ? { rates } : undefined,
      ),
    [actualProceedsOverrides, baseSummary, rates],
  );
  // Inventaire shows live effectiveSummary; Optimiseur reads baseSummary + overrides (no double-counting)
  const summary = effectiveSummary;

  const tabLabelByRawName = useMemo(() => {
    const map = new Map<string, string>();
    for (const tab of summary.tabs) {
      map.set(
        tab.tabName.toLowerCase(),
        tab.displayLabel ?? formatStashTabLabel(tab.tabName, tab.inferredTabType),
      );
    }
    return map;
  }, [summary.tabs]);

  useEffect(() => {
    if (
      selectedTab !== '__all__' &&
      !summary.tabs.some((tab) => tab.tabName.toLowerCase() === selectedTab.toLowerCase())
    ) {
      setSelectedTab('__all__');
    }
  }, [selectedTab, summary.tabs]);

  const activeTabSummary =
    selectedTab === '__all__'
      ? null
      : summary.tabs.find((tab) => tab.tabName.toLowerCase() === selectedTab.toLowerCase()) ??
        null;

  const visibleRows = useMemo(() => {
    if (selectedTab === '__all__') {
      return summary.rows;
    }
    const target = selectedTab.toLowerCase();
    return summary.rows.filter((row) => row.tabName.toLowerCase() === target);
  }, [selectedTab, summary.rows]);

  const unpricedInScope = activeTabSummary ? activeTabSummary.unpricedCount : summary.unpricedCount;
  const floorInScope = useMemo(
    () =>
      visibleRows.reduce(
        (sum, row) => sum + (row.isSubExaltedFloor ? row.itemIds.length : 0),
        0,
      ),
    [visibleRows],
  );
  const divineRate = rates?.divineInExalted && rates.divineInExalted > 0 ? rates.divineInExalted : 150;
  const formattedTotal = formatExOrDiv(
    activeTabSummary ? activeTabSummary.totalExalted : summary.totalExalted,
    activeTabSummary ? activeTabSummary.totalDivine : summary.totalDivine,
    divineRate,
  );

  const lastScanTime = useMemo(() => {
    const ts = merged.lastScannedAt ?? progress.lastScannedAt ?? snapshot?.scannedAt;
    if (!ts || !Number.isFinite(ts) || ts <= 0) {
      return null;
    }
    return new Date(ts).toLocaleTimeString(locale === 'fr' ? 'fr-FR' : 'en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }, [merged.lastScannedAt, progress.lastScannedAt, snapshot?.scannedAt, locale]);

  // Progress bar tracks real batch fetch in global mode, or groups in multi-group fallback
  const progressPct = (() => {
    if (
      (progress.status === 'fetching-tab' || progress.status === 'paused') &&
      progress.groupTotal &&
      progress.groupTotal > 0 &&
      progress.groupIndex
    ) {
      return Math.min(100, Math.round((progress.groupIndex / progress.groupTotal) * 100));
    }
    if (progress.status === 'fetching-tab' && progress.totalCount > 0) {
      return Math.min(100, Math.round((progress.pricedCount / progress.totalCount) * 100));
    }
    if (progress.status === 'pricing' && progress.totalCount > 0) {
      return Math.min(100, Math.round((progress.pricedCount / progress.totalCount) * 100));
    }
    return isBusy ? 8 : 0;
  })();

  const statusText = (() => {
    const groupLabel = progress.activeGroupId ? t(GROUP_LABEL_KEYS[progress.activeGroupId]) : '';
    switch (progress.status) {
      case 'fetching-tab':
        if (progress.groupIndex && progress.groupTotal && groupLabel) {
          if (progress.groupItemsCount !== undefined && progress.groupItemsCount > 0) {
            return t('stash.progressGroup', {
              index: progress.groupIndex,
              total: progress.groupTotal,
              group: groupLabel,
              items: progress.groupItemsCount,
            });
          }
          if (progress.categoryTotal && progress.categoryTotal > 1 && progress.categoryIndex) {
            return t('stash.progressGroupSearchingCat', {
              index: progress.groupIndex,
              total: progress.groupTotal,
              group: groupLabel,
              catIdx: progress.categoryIndex,
              catTotal: progress.categoryTotal,
            });
          }
          return t('stash.progressGroupSearching', {
            index: progress.groupIndex,
            total: progress.groupTotal,
            group: groupLabel,
          });
        }
        if ((progress.totalCount ?? 0) > 0) {
          return t('stash.progressGlobalFetch', {
            done: progress.pricedCount ?? 0,
            total: progress.totalCount ?? 0,
          });
        }
        return t('stash.progressGlobalSearch');
      case 'pricing': {
        const base = progress.activeItemName
          ? t('stash.pricingItem', {
              done: progress.pricedCount ?? 0,
              total: progress.totalCount ?? 0,
              item: progress.activeItemName,
            })
          : t('settings.stashStatusPricing', {
              done: progress.pricedCount ?? 0,
              total: progress.totalCount ?? 0,
            });
        return progress.lastError ? `${base} · ${progress.lastError}` : base;
      }
      case 'paused': {
        const remainingMs = progress.resumeAtMs
          ? Math.max(0, progress.resumeAtMs - nowTick)
          : Math.max(0, progress.nextRequestInMs ?? 0);
        const secs = Math.max(1, Math.ceil(remainingMs / 1000));
        const suffix =
          progress.groupIndex && progress.groupTotal && groupLabel
            ? ` · ${t('stash.progressGroupShort', {
                index: progress.groupIndex,
                total: progress.groupTotal,
                group: groupLabel,
              })}`
            : '';
        const reasonTag = progress.pauseReasonLabel ? ` (${progress.pauseReasonLabel})` : '';
        return progress.pauseReason === 'manual-check'
          ? t('stash.pausedManual', { secs, suffix })
          : t('stash.pausedRateLimit', { secs, suffix, reason: reasonTag });
      }
      case 'error':
        if (progress.resumeAtMs && progress.resumeAtMs > nowTick) {
          const secs = Math.max(1, Math.ceil((progress.resumeAtMs - nowTick) / 1000));
          const reasonTag = progress.pauseReasonLabel ? ` (${progress.pauseReasonLabel})` : '';
          return t('stash.stoppedRateLimit', { secs, reason: reasonTag });
        }
        return t('settings.stashStatusError', { error: progress.lastError ?? '?' });
      case 'done': {
        const base = t('stash.statusDoneMerged', {
          priced: summary.pricedCount,
          total: summary.itemCount,
        });
        return progress.lastError ? `${base} · ${progress.lastError}` : base;
      }
      default:
        return null;
    }
  })();

  const handleScan = () => {
    setSessionFinishedNotice(false);
    void stashScannerService.startScan({
      accountName: accountName?.trim() ?? '',
      tabName: '',
      onlyUnpriced,
      mode: 'all',
      forceRefresh: true,
      priceRaresViaTrade2: false,
    });
  };

  const handleCancel = () => {
    void stashScannerService.requestCancelScan();
  };

  const handlePriceRares = () => {
    void stashScannerService.requestPriceUnpriced(
      selectedTab === '__all__' ? null : selectedTab,
    );
  };

  const handleVerifyFloors = () => {
    void stashScannerService.priceFloorItemsInTab(
      selectedTab === '__all__' ? null : selectedTab,
    );
  };

  const hasAccount = Boolean(accountName?.trim());
  const deltaEx = activeTabSummary ? activeTabSummary.deltaExalted : summary.deltaExalted;
  const activeTabLabel = activeTabSummary
    ? activeTabSummary.displayLabel ??
      formatStashTabLabel(activeTabSummary.tabName, activeTabSummary.inferredTabType)
    : null;
  const isBannerFloor = activeTabSummary
    ? Boolean(activeTabSummary.isSubExaltedFloor)
    : summary.pricedCount > 0 &&
      summary.tabs.length > 0 &&
      summary.tabs.every((tab) => tab.pricedCount === 0 || tab.isSubExaltedFloor);
  const bannerPrimaryText = isBannerFloor
    ? `<= ${formattedTotal.primary}`
    : formattedTotal.primary;
  const hasAnyData = summary.itemCount > 0 || Boolean(snapshot);
  const tabCountWord =
    summary.tabs.length <= 1 ? t('stash.tabWordSingular') : t('stash.tabWordPlural');

  return (
    <section className="stash-wealth-panel" aria-label={t('stash.panelTitle')}>
      <div className="stash-subtabs" role="tablist" aria-label={t('stash.subTabsAria')}>
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'inventory'}
          className={`stash-subtab ${activeSubTab === 'inventory' ? 'stash-subtab-active' : ''}`}
          onClick={() => setActiveSubTab('inventory')}
        >
          {t('stash.subTabInventory')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'optimizer'}
          className={`stash-subtab ${activeSubTab === 'optimizer' ? 'stash-subtab-active' : ''}`}
          onClick={() => setActiveSubTab('optimizer')}
        >
          {t('stash.subTabOptimizer')}
        </button>
      </div>

      {activeSubTab === 'optimizer' ? (
        <CurrencyOptimizerTab
          summary={baseSummary}
          rates={rates}
          exchangeSnapshot={exchangeSnapshot}
          staticData={staticData}
          lastScannedAt={merged.lastScannedAt}
          config={optimizerConfig}
          actualProceedsOverrides={actualProceedsOverrides}
          onUpdateActualProceeds={onUpdateActualProceeds}
          onUpdateConfig={(next) => onUpdateOptimizerConfig?.(next)}
          onOpenLiveOffers={(ctx) => onOpenLiveOffers?.(ctx)}
          onFinishSession={(doneOnly) => {
            if (onFinishOptimizerSession) {
              onFinishOptimizerSession(doneOnly);
            } else {
              void stashScannerService.commitConfirmedTrades(doneOnly, rates);
            }
            setSessionFinishedNotice(true);
            setActiveSubTab('inventory');
          }}
          onSwitchToInventory={() => setActiveSubTab('inventory')}
        />
      ) : (
        <>
          {sessionFinishedNotice && !localAdjustedAt && (
            <div className="stash-finished-banner" role="status">
              <span>{t('opt.sessionFinishedBanner')}</span>
              <button
                type="button"
                className="icon-btn stash-finished-close"
                onClick={() => setSessionFinishedNotice(false)}
                aria-label={t('common.close')}
                title={t('common.close')}
              >
                <CloseIcon size={12} />
              </button>
            </div>
          )}
          <div className="stash-wealth-banner">
        <div className="stash-wealth-totals">
          <div className="stash-wealth-primary-row">
            <span className="stash-wealth-total-main mono">{bannerPrimaryText}</span>
            {formattedTotal.secondary && (
              <span className="stash-wealth-total-sub mono">{formattedTotal.secondary}</span>
            )}
            {deltaEx !== undefined && Math.abs(deltaEx) >= 0.1 && (
              <span
                className={`stash-wealth-delta mono ${
                  deltaEx > 0 ? 'stash-delta-pos' : 'stash-delta-neg'
                }`}
              >
                {formatDeltaEx(deltaEx)}
              </span>
            )}
          </div>
          <div className="stash-wealth-meta-row">
            {hasAnyData ? (
              activeTabSummary && activeTabLabel ? (
                <span>
                  {t('stash.summarySingleTab', {
                    items: activeTabSummary.itemCount,
                    tab: activeTabLabel,
                  })}
                </span>
              ) : (
                <span>
                  {t('stash.summaryCounts', {
                    items: summary.itemCount,
                    tabs: summary.tabs.length,
                    tabWord: tabCountWord,
                  })}
                </span>
              )
            ) : (
              <span>{t('stash.noScanYet')}</span>
            )}
            {lastScanTime && (
              <span>
                {' · '}
                {t('settings.stashLastScan', { time: lastScanTime })}
              </span>
            )}
            {localAdjustedAt && (
              <span className="stash-adjusted-badge">
                {t('stash.localAdjustedBadge')}
              </span>
            )}
            {merged.hiddenItemsCount > 0 && (
              <span
                className="stash-truncated-badge"
                title={t('stash.hiddenGroupsHint', { count: merged.hiddenItemsCount })}
              >
                {t('stash.hiddenGroupsBadge', { count: merged.hiddenItemsCount })}
              </span>
            )}
            {merged.truncated && (
              <span
                className="stash-truncated-badge"
                title={t('stash.truncatedTooltip', {
                  reported: merged.totalReported,
                })}
              >
                {t('stash.truncatedBadge')}
              </span>
            )}
          </div>
        </div>

        <div className="stash-wealth-actions">
          {isBusy ? (
            <button type="button" className="mini-btn" onClick={handleCancel}>
              {t('settings.stashCancelBtn')}
            </button>
          ) : hasAccount ? (
            <button
              type="button"
              className="primary-btn stash-scan-btn"
              onClick={handleScan}
              title={t('stash.scanAllTitle')}
            >
              <RefreshIcon size={12} />
              <span>{t('stash.scanBtn')}</span>
            </button>
          ) : (
            <button type="button" className="primary-btn stash-scan-btn" onClick={onOpenSettings}>
              {t('stash.configureBtn')}
            </button>
          )}
        </div>
      </div>

      {(isBusy || statusText) && (
        <div className="stash-progress-wrap">
          {isBusy && (
            <div className="stash-progress-track">
              <div
                className={`stash-progress-fill ${
                  progress.status === 'paused' ? 'stash-progress-paused' : ''
                }`}
                style={{ width: `${Math.max(4, progressPct)}%` }}
              />
            </div>
          )}
          {statusText && (
            <div
              className={`stash-progress-label ${
                progress.status === 'error' || progress.lastError ? 'feedback-err' : ''
              }`}
            >
              {statusText}
            </div>
          )}
        </div>
      )}

      {!hasAccount && (
        <div className="stash-empty-card">
          <div className="stash-empty-text">{t('stash.missingAccountHint')}</div>
          <button type="button" className="mini-btn" onClick={onOpenSettings}>
            {t('stash.configureBtn')}
          </button>
        </div>
      )}

      {summary.tabs.length > 0 && (
        <div className="stash-tabs-bar" role="tablist" aria-label={t('stash.tabsAria')}>
          <button
            type="button"
            role="tab"
            aria-selected={selectedTab === '__all__'}
            className={`stash-pill ${selectedTab === '__all__' ? 'stash-pill-active' : ''}`}
            onClick={() => setSelectedTab('__all__')}
          >
            <span className="stash-pill-name">{t('stash.allTabs')}</span>
            <span className="stash-pill-val mono">
              {formatExOrDiv(summary.totalExalted, summary.totalDivine, divineRate).primary}
            </span>
          </button>
          {summary.tabs.map((tab) => {
            const active =
              selectedTab !== '__all__' &&
              selectedTab.toLowerCase() === tab.tabName.toLowerCase();
            const label = tab.displayLabel ?? formatStashTabLabel(tab.tabName, tab.inferredTabType);
            return (
              <button
                key={tab.tabName}
                type="button"
                role="tab"
                aria-selected={active}
                className={`stash-pill ${active ? 'stash-pill-active' : ''}`}
                title={`${label} (${tab.inferredTabType}) · ${tab.itemCount} items`}
                onClick={() => setSelectedTab(tab.tabName)}
              >
                <span className="stash-pill-name">{label}</span>
                <span className="stash-pill-val mono">
                  {tab.isSubExaltedFloor ? '<= ' : ''}
                  {formatExOrDiv(tab.totalExalted, tab.totalDivine, divineRate).primary}
                </span>
                {tab.deltaExalted !== undefined && Math.abs(tab.deltaExalted) >= 1 && (
                  <span
                    className={`stash-pill-delta mono ${
                      tab.deltaExalted > 0 ? 'stash-pill-delta-pos' : 'stash-pill-delta-neg'
                    }`}
                  >
                    {tab.deltaExalted > 0
                      ? `+${Math.round(tab.deltaExalted)}`
                      : `${Math.round(tab.deltaExalted)}`}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {hasAnyData && unpricedInScope > 0 && !isBusy && (
        <div className="stash-unpriced-bar">
          <span className="stash-unpriced-info">
            {t('stash.unpricedNotice', { count: unpricedInScope })}
          </span>
          <button type="button" className="mini-btn" onClick={handlePriceRares}>
            <SearchIcon size={11} />
            <span>{t('stash.priceRaresBtn', { count: unpricedInScope })}</span>
          </button>
        </div>
      )}

      {hasAnyData && selectedTab !== '__all__' && floorInScope > 0 && !isBusy && hasAccount && (
        <div className="stash-unpriced-bar">
          <span className="stash-unpriced-info">
            {t('stash.floorNotice', { count: floorInScope })}
          </span>
          <button type="button" className="mini-btn" onClick={handleVerifyFloors}>
            <SearchIcon size={11} />
            <span>{t('stash.verifyFloorBtn', { count: floorInScope })}</span>
          </button>
        </div>
      )}

      <div className="stash-rows-list">
        {visibleRows.length === 0 ? (
          hasAnyData ? (
            <div className="stash-empty-card">
              <div className="stash-empty-text">{t('stash.emptyTab')}</div>
            </div>
          ) : null
        ) : (
          visibleRows.map((row) => {
            const isLow =
              row.source !== 'unpriced' &&
              row.source !== 'no-listings' &&
              row.totalExalted !== undefined &&
              row.totalExalted < trashThresholdEx;
            const isUnpriced = row.source === 'unpriced';
            const isNoListings = row.source === 'no-listings';
            const badgeLabel = tabLabelByRawName.get(row.tabName.toLowerCase()) ?? row.tabName;
            return (
              <div
                key={row.key}
                className={`stash-row ${isLow ? 'stash-row-low' : ''} ${
                  isUnpriced || isNoListings ? 'stash-row-unpriced' : ''
                }`}
              >
                <div className="stash-row-icon">
                  {row.iconUrl ? (
                    <img src={row.iconUrl} alt="" loading="lazy" />
                  ) : (
                    <span className="stash-row-icon-dot" />
                  )}
                </div>
                <div className="stash-row-main">
                  <div className="stash-row-title-line">
                    <span className={`stash-row-name ${rarityClass(row.rarity)}`}>
                      {row.displayName}
                    </span>
                    {row.stackSize > 1 && (
                      <span className="stash-row-qty mono">x{row.stackSize}</span>
                    )}
                    {isNoListings && (
                      <span className="stash-row-nolistings-badge">
                        {t('stash.noListingsBadge')}
                      </span>
                    )}
                    {selectedTab === '__all__' && (
                      <span className="stash-row-tab-badge">{badgeLabel}</span>
                    )}
                  </div>
                </div>
                <div className="stash-row-prices mono">
                  <span className="stash-row-unit">
                    {!isUnpriced && !isNoListings && row.stackSize > 1 ? row.displayUnitPrice : ''}
                  </span>
                  <span
                    className={`stash-row-total ${row.isSubExaltedFloor ? 'stash-row-floor' : ''}`}
                    title={row.isSubExaltedFloor ? t('stash.subExFloorTooltip') : undefined}
                  >
                    {row.displayTotalPrice}
                  </span>
                  {(row.rarity === 'Unique' || row.rarity === 'Rare' || isUnpriced) &&
                    hasAccount && (
                      <button
                        type="button"
                        className="stash-row-check-btn"
                        disabled={isBusy}
                        onClick={() =>
                          void stashScannerService.priceSingleItemById(row.primaryItem.itemId)
                        }
                        title={t('stash.checkSingleItemTitle')}
                        aria-label={t('stash.checkSingleItemTitle')}
                      >
                        <SearchIcon size={10} />
                      </button>
                    )}
                </div>
              </div>
            );
          })
        )}
          </div>
        </>
      )}
    </section>
  );
}
