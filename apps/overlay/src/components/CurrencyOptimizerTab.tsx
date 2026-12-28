import { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_CURRENCY_OPTIMIZER_CONFIG,
  DIVINE_TARGET_PCT_PRESETS,
  EXALTED_SWEEP_KEY,
  buildCurrencyOptimizationPlan,
  computeOptimizationBlocks,
  sanitizeCurrencyOptimizerConfig,
  type ActualProceedsOverridesMap,
  type CurrencyAllocationOrder,
  type CurrencyExchangeSnapshot,
  type CurrencyOptimizationCandidate,
  type CurrencyOptimizerConfig,
  type CurrencyRatesSnapshot,
  type CurrencyReserveProfile,
  type CurrencyTargetName,
  type StashWealthSummary,
  type TradeStaticCategory,
} from '@poe2-pricecheck/core';
import { useI18n, type TranslationKey } from '../i18n/index.js';
import { formatCompactNumber } from '../i18n/format.js';
import { CurrencyIcon } from './CurrencyIcon.js';
import { CloseIcon, SwapIcon } from './Icons.js';

export interface OptimizerLiveOffersContext {
  rowKey: string;
  block: 1 | 2;
  haveId: string;
  haveName: string;
  haveCategory: string;
  wantId: string;
  wantName: string;
  wantCategory: string;
  qty: number;
  qtySide: 'have' | 'want';
  /** Remaining total Block 2 pool in the same payment currency (for `block === 2`) */
  maxBudgetQty?: number;
  targetCurrencyName: CurrencyTargetName;
  plannedReceive: number;
}

interface CurrencyOptimizerTabProps {
  summary: StashWealthSummary;
  rates: CurrencyRatesSnapshot | null;
  exchangeSnapshot?: CurrencyExchangeSnapshot | null | undefined;
  staticData?: TradeStaticCategory[] | undefined;
  lastScannedAt?: number | null | undefined;
  config?: CurrencyOptimizerConfig | undefined;
  actualProceedsOverrides?: ActualProceedsOverridesMap | undefined;
  onUpdateActualProceeds?: ((next: ActualProceedsOverridesMap) => void) | undefined;
  onUpdateConfig: (next: CurrencyOptimizerConfig) => void;
  onOpenLiveOffers: (context: OptimizerLiveOffersContext) => void;
  onFinishSession?: ((doneOverrides: ActualProceedsOverridesMap) => void) | undefined;
  onSwitchToInventory: () => void;
}

const PROFILE_OPTIONS: Array<{ id: CurrencyReserveProfile; labelKey: TranslationKey }> = [
  { id: 'light-farm', labelKey: 'opt.profileLightFarm' },
  { id: 'active-craft', labelKey: 'opt.profileActiveCraft' },
  { id: 'max-liquidation', labelKey: 'opt.profileMaxLiquidation' },
];

const MIN_TRADE_PRESETS = [10, 15, 25, 50] as const;

function formatGoldShort(gold: number): string {
  if (!Number.isFinite(gold) || gold <= 0) return '0';
  if (gold >= 1000) return formatCompactNumber(gold);
  return String(Math.round(gold));
}

function formatExVal(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  if (value >= 10) return String(Math.round(value));
  return value.toFixed(1).replace(/\.0$/, '');
}

function formatSignedPct(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  const fixed =
    Math.abs(rounded) >= 10 ? String(Math.round(rounded)) : rounded.toFixed(1).replace(/\.0$/, '');
  return `${rounded > 0 ? '+' : ''}${fixed}`;
}

function shortTargetLabel(target: CurrencyTargetName): string {
  if (target === 'Divine Orb') return 'div';
  if (target === 'Chaos Orb') return 'chaos';
  return 'ex';
}

export function CurrencyOptimizerTab({
  summary,
  rates,
  exchangeSnapshot,
  staticData,
  lastScannedAt,
  config: rawConfig,
  actualProceedsOverrides: controlledOverrides,
  onUpdateActualProceeds,
  onUpdateConfig,
  onOpenLiveOffers,
  onFinishSession,
  onSwitchToInventory,
}: CurrencyOptimizerTabProps) {
  const { t, locale } = useI18n();
  const config = useMemo(
    () => sanitizeCurrencyOptimizerConfig(rawConfig ?? DEFAULT_CURRENCY_OPTIMIZER_CONFIG),
    [rawConfig],
  );

  const [includeSpareChaos, setIncludeSpareChaos] = useState(true);
  const [forceDiversify, setForceDiversify] = useState(false);

  const plan = useMemo(() => {
    if (!rates || summary.rows.length === 0) {
      return null;
    }
    return buildCurrencyOptimizationPlan(summary, rates, config, {
      ...(staticData ? { staticData } : {}),
      ...(exchangeSnapshot ? { exchangeSnapshot } : {}),
      includeSpareChaos,
      forceDiversify,
      locale,
    });
  }, [config, exchangeSnapshot, forceDiversify, includeSpareChaos, locale, rates, staticData, summary]);

  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [localProceedsOverrides, setLocalProceedsOverrides] =
    useState<ActualProceedsOverridesMap>({});
  const actualProceedsOverrides = controlledOverrides ?? localProceedsOverrides;
  const setActualProceedsOverrides = (
    updater:
      | ActualProceedsOverridesMap
      | ((prev: ActualProceedsOverridesMap) => ActualProceedsOverridesMap),
  ) => {
    const next = typeof updater === 'function' ? updater(actualProceedsOverrides) : updater;
    if (onUpdateActualProceeds) {
      onUpdateActualProceeds(next);
    } else {
      setLocalProceedsOverrides(next);
    }
  };
  const [secondaryOpen, setSecondaryOpen] = useState(false);

  const defaultKeysSignature = useMemo(
    () => (plan ? plan.defaultSelectedKeys.join('|') : ''),
    [plan],
  );
  useEffect(() => {
    if (!plan) {
      setSelectedKeys(new Set());
      return;
    }
    setSelectedKeys(new Set(plan.defaultSelectedKeys));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultKeysSignature, config.profile, config.minTradeExalted]);

  const blocks = useMemo(() => {
    if (!plan) return null;
    return computeOptimizationBlocks(plan, selectedKeys, actualProceedsOverrides, {
      includeSpareChaos,
      forceDiversify,
      locale,
    });
  }, [actualProceedsOverrides, forceDiversify, includeSpareChaos, locale, plan, selectedKeys]);

  const hasOverrides = Object.keys(config.reserveOverrides).length > 0;
  const hasReceivedOverrides = Object.keys(actualProceedsOverrides).length > 0;

  const updateProfile = (profile: CurrencyReserveProfile) => {
    onUpdateConfig({ ...config, profile });
  };

  const updateMinTrade = (minTradeExalted: number) => {
    onUpdateConfig({ ...config, minTradeExalted });
  };

  const updateDivineTargetPct = (divineTargetPct: number) => {
    onUpdateConfig({ ...config, divineTargetPct });
  };

  const setReserveOverride = (key: string, nextVal: number) => {
    const clean = Math.max(0, Math.floor(Number.isFinite(nextVal) ? nextVal : 0));
    onUpdateConfig({
      ...config,
      reserveOverrides: {
        ...config.reserveOverrides,
        [key]: clean,
      },
    });
  };

  const resetReserves = () => {
    onUpdateConfig({ ...config, reserveOverrides: {} });
  };

  const setReceivedOverride = (key: string, currency: CurrencyTargetName, rawValue: string) => {
    const trimmed = rawValue.trim();
    if (!trimmed) {
      setActualProceedsOverrides((prev) => {
        if (!(key in prev)) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
      return;
    }
    const parsed = Number.parseFloat(trimmed.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed < 0) {
      return;
    }
    setActualProceedsOverrides((prev) => ({
      ...prev,
      [key]: { currency, amount: parsed, done: true },
    }));
  };

  const toggleIgnore = (key: string, ignore: boolean) => {
    const set = new Set(config.ignoredItems);
    if (ignore) {
      set.add(key);
    } else {
      set.delete(key);
    }
    setSelectedKeys((prev) => {
      if (!ignore) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
    onUpdateConfig({ ...config, ignoredItems: [...set] });
  };

  const toggleSelection = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const toggleSweepDone = () => {
    const current = actualProceedsOverrides[EXALTED_SWEEP_KEY];
    if (!blocks?.exaltedSweep) return;
    if (current) {
      setActualProceedsOverrides((prev) => ({
        ...prev,
        [EXALTED_SWEEP_KEY]: { ...current, done: !current.done },
      }));
    } else {
      setActualProceedsOverrides((prev) => ({
        ...prev,
        [EXALTED_SWEEP_KEY]: {
          currency: blocks.exaltedSweep!.targetCurrency,
          amount: blocks.exaltedSweep!.estimatedTargetQty,
          done: false,
        },
      }));
    }
  };

  const renderTrendBadge = (
    trendPct: number | null,
    isRisingHold?: boolean,
    isSlightRise?: boolean,
  ) => {
    if (trendPct === null) {
      return <span className="opt-trend opt-trend-flat mono">-</span>;
    }
    const signed = formatSignedPct(trendPct);
    if (isRisingHold || trendPct >= config.holdRisingThresholdPct) {
      return (
        <span
          className="opt-trend opt-trend-up mono"
          title={t('opt.risingTooltip', { pct: signed })}
        >
          {t('opt.risingHoldBadge', { pct: signed })}
        </span>
      );
    }
    if (isSlightRise) {
      return (
        <span
          className="opt-trend opt-trend-slight mono"
          title={t('opt.slightRiseTooltip', { pct: signed })}
        >
          {t('opt.slightRiseBadge', { pct: signed })}
        </span>
      );
    }
    if (trendPct > 0) {
      return <span className="opt-trend opt-trend-up mono">{signed}%</span>;
    }
    if (trendPct <= -5) {
      return (
        <span
          className="opt-trend opt-trend-down mono"
          title={t('opt.fallingTooltip', { pct: signed })}
        >
          {signed}%
        </span>
      );
    }
    return <span className="opt-trend opt-trend-flat mono">{signed}%</span>;
  };

  const renderLiqBadge = (tier: CurrencyOptimizationCandidate['liquidityTier']) => {
    const tierLabel =
      tier === 'high' ? t('opt.liqHigh') : tier === 'medium' ? t('opt.liqMedium') : t('opt.liqLow');
    const short = tier === 'high' ? 'H' : tier === 'medium' ? 'M' : 'L';
    return (
      <span
        className={`opt-liq opt-liq-${tier} mono`}
        title={t('opt.liqTooltip', { tier: tierLabel })}
      >
        {short}
      </span>
    );
  };

  const removeProceedsOverride = (key: string) => {
    setActualProceedsOverrides((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const renderPurgeRow = (
    row: CurrencyOptimizationCandidate,
    options?: { isIgnored?: boolean; isReserved?: boolean; isSecondary?: boolean },
  ) => {
    const isIgnored = Boolean(options?.isIgnored);
    const isReserved = Boolean(options?.isReserved);
    const canSelect = !isIgnored && !isReserved && row.excessQty > 0;
    const override = actualProceedsOverrides[row.key];
    const isValidatedDone = Boolean(override?.done);
    const isChecked = canSelect && (override ? override.done : selectedKeys.has(row.key));
    const isRising =
      row.trend7dVsDivPct !== null && row.trend7dVsDivPct >= config.holdRisingThresholdPct;

    if (isValidatedDone && override && !options?.isSecondary) {
      const sold = override.actualSoldQty ?? row.sellQty;
      const recv = override.actualReceivedQty ?? override.amount;
      const leftover = blocks?.validatedLeftovers[row.key] ?? Math.max(0, row.excessQty - sold);
      const unitShort = shortTargetLabel(override.currency);
      return (
        <div key={row.key} className="opt-row opt-row-done">
          <div className="opt-done-left">
            <CurrencyIcon
              currency={row.exchangeId}
              staticData={staticData}
              fallbackUrl={row.iconUrl}
              size={18}
              reserveSlot
            />
            <span className="opt-row-name">{row.name}</span>
            <span className="opt-done-badge mono">
              {t('opt.doneBadge', { sold: Math.round(sold), recv, unit: unitShort })}
            </span>
            {leftover > 0 && (
              <>
                <span className="opt-done-sep" aria-hidden="true">·</span>
                <span className="opt-rounding-note mono">
                  {t('opt.doneLeftover', { qty: Math.round(leftover) })}
                </span>
              </>
            )}
          </div>
          <button
            type="button"
            className="mini-btn opt-undo-btn"
            onClick={() => removeProceedsOverride(row.key)}
          >
            {t('opt.undoDoneBtn')}
          </button>
        </div>
      );
    }

    const estDisplay =
      row.targetCurrencyId === 'chaos' && row.estimatedTargetQty > 0
        ? `+${row.estimatedTargetQty} chaos`
        : row.targetCurrencyId === 'divine' && row.estimatedTargetQty >= 1
          ? `+${row.estimatedTargetQty} div`
          : `+${formatExVal(row.estimatedTargetQty > 0 ? row.estimatedTargetQty : row.sellExalted)} ex`;

    const receivedPlaceholder =
      row.targetCurrencyId === 'chaos'
        ? String(row.estimatedTargetQty)
        : row.targetCurrencyId === 'divine'
          ? String(row.estimatedTargetQty)
          : String(Math.round(row.estimatedTargetQty > 0 ? row.estimatedTargetQty : row.sellExalted));

    return (
      <div
        key={row.key}
        className={`opt-row opt-grid-purge ${isChecked ? 'opt-row-selected' : ''} ${
          isRising ? 'opt-row-rising' : ''
        } ${isIgnored || isReserved ? 'opt-row-muted' : ''}`}
      >
        {/* Col 1: Check */}
        <input
          type="checkbox"
          className="opt-checkbox"
          checked={isChecked}
          disabled={!canSelect}
          aria-label={t('opt.selectRowAria', { name: row.name })}
          onChange={() => {
            if (override) {
              setActualProceedsOverrides((prev) => ({
                ...prev,
                [row.key]: { ...override, done: !override.done },
              }));
            } else {
              toggleSelection(row.key);
            }
          }}
        />

        {/* Col 2: Icon + Name + Stock + Trend + Liq */}
        <div className="opt-cell-item">
          <CurrencyIcon
            currency={row.exchangeId}
            staticData={staticData}
            fallbackUrl={row.iconUrl}
            size={20}
            reserveSlot
          />
          <div className="opt-row-identity">
            <div className="opt-row-name-line">
              <span className="opt-row-name" title={row.name}>
                {row.name}
              </span>
              <span className="opt-row-stock mono">x{row.totalQty}</span>
            </div>
            <div className="opt-row-badges">
              {renderTrendBadge(row.trend7dVsDivPct, isRising, row.slightlyPositive)}
              {renderLiqBadge(row.liquidityTier)}
              {row.roundingAdjusted && row.leftoverQty > 0 && (
                <span
                  className="opt-rounding-note mono"
                  title={t('opt.roundingAdjustedTooltip', {
                    raw: row.excessQty,
                    loss: row.roundingLossPct,
                  })}
                >
                  {t('opt.leftoverNote', { qty: row.leftoverQty })}
                </span>
              )}
              {row.roundingFallbackToExalt && (
                <span
                  className="opt-rounding-note mono"
                  title={t('opt.roundingFallbackTooltip')}
                >
                  {t('opt.roundingFallbackBadge')}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Col 3: Sell X · Keep - N + */}
        <div className="opt-cell-qty">
          <span className="opt-row-sell mono">
            {t('opt.sellQty', { qty: row.sellQty })}
          </span>
          <span className="opt-keep-group">
            <span className="opt-keep-label">{t('opt.keepLabel')}</span>
            <button
              type="button"
              className="opt-step-btn"
              title={t('opt.keepDecTitle')}
              disabled={row.reserveQty <= 0}
              onClick={() => setReserveOverride(row.key, row.reserveQty - 1)}
            >
              -
            </button>
            <input
              type="number"
              min={0}
              max={Math.max(99999, row.totalQty)}
              className={`opt-keep-input mono ${
                row.hasReserveOverride ? 'opt-keep-overridden' : ''
              }`}
              aria-label={t('opt.keepInputAria', { name: row.name })}
              value={Number.isFinite(row.reserveQty) ? row.reserveQty : 0}
              onChange={(e) => {
                const parsed = Number.parseInt(e.target.value, 10);
                setReserveOverride(row.key, Number.isFinite(parsed) ? parsed : 0);
              }}
            />
            <button
              type="button"
              className="opt-step-btn"
              title={t('opt.keepIncTitle')}
              onClick={() => setReserveOverride(row.key, row.reserveQty + 1)}
            >
              +
            </button>
          </span>
        </div>

        {/* Col 4: +Y chaos / Gold */}
        <div className="opt-row-value mono">
          <span className="opt-val-main">{estDisplay}</span>
          <span className="opt-val-meta">
            <span>
              {row.targetCurrencyId === 'divine'
                ? t('opt.targetDiv')
                : row.targetCurrencyId === 'chaos'
                  ? t('opt.targetChaos')
                  : t('opt.targetEx')}
            </span>
            <span
              title={t('opt.goldEstTitle', {
                eff: row.exPer1kGold.toFixed(1),
              })}
            >
              {formatGoldShort(row.estimatedGold)}g
            </span>
          </span>
        </div>

        {/* Col 5: Received input */}
        <div className="opt-cell-received">
          {canSelect && !options?.isSecondary && (
            <div className="opt-received-wrap" title={t('opt.receivedInputTitle')}>
              <span className="opt-received-label">{t('opt.receivedLabel')}</span>
              <input
                type="number"
                min={0}
                step="any"
                className={`opt-received-input mono ${
                  override ? 'opt-keep-overridden' : ''
                }`}
                aria-label={t('opt.receivedInputAria', {
                  name: row.name,
                  currency: shortTargetLabel(row.targetCurrency),
                })}
                placeholder={receivedPlaceholder}
                value={override ? String(override.amount) : ''}
                onChange={(e) =>
                  setReceivedOverride(row.key, row.targetCurrency, e.target.value)
                }
              />
            </div>
          )}
        </div>

        {/* Col 6: Actions */}
        <div className="opt-row-actions">
          {canSelect && (
            <button
              type="button"
              className="mini-btn opt-live-btn"
              title={t('opt.liveOffersTitle', {
                qty: row.sellQty,
                name: row.name,
                target: row.targetCurrency,
              })}
              onClick={() =>
                onOpenLiveOffers({
                  rowKey: row.key,
                  block: 1,
                  haveId: row.exchangeId,
                  haveName: row.name,
                  haveCategory: row.category,
                  wantId: row.targetCurrencyId,
                  wantName: row.targetCurrency,
                  wantCategory: 'Currency',
                  qty: row.sellQty,
                  qtySide: 'have',
                  targetCurrencyName: row.targetCurrency,
                  plannedReceive:
                    row.estimatedTargetQty > 0
                      ? row.estimatedTargetQty
                      : Math.round(row.sellExalted),
                })
              }
            >
              <SwapIcon size={10} />
              <span>{t('opt.liveOffersBtn')}</span>
            </button>
          )}
          {isIgnored ? (
            <button
              type="button"
              className="mini-btn opt-restore-btn"
              title={t('opt.restoreTitle')}
              onClick={() => toggleIgnore(row.key, false)}
            >
              {t('opt.restoreBtn')}
            </button>
          ) : (
            <button
              type="button"
              className="opt-ignore-btn"
              title={t('opt.ignoreTitle')}
              aria-label={t('opt.ignoreTitle')}
              onClick={() => toggleIgnore(row.key, true)}
            >
              <CloseIcon size={10} />
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderAllocationOrder = (order: CurrencyAllocationOrder) => {
    const roleClass =
      order.role === 'divine-core'
        ? 'opt-role-core'
        : order.role === 'growth'
          ? 'opt-role-growth'
          : 'opt-role-buffer';
    const roleLabel =
      order.role === 'divine-core'
        ? t('opt.roleCore')
        : order.role === 'growth'
          ? t('opt.roleGrowth')
          : t('opt.roleBuffer');
    const payShort = order.payCurrencyId === 'chaos' ? 'chaos' : 'ex';
    const recvInt = Math.max(1, Math.round(order.estimatedReceiveQty));

    return (
      <div key={order.key} className={`opt-buy-row opt-grid-buy ${roleClass}`}>
        {/* Col 1: Icon + Name + Role + Liq + % */}
        <div className="opt-cell-item">
          <CurrencyIcon
            currency={order.exchangeId}
            staticData={staticData}
            fallbackUrl={order.iconUrl}
            size={20}
            reserveSlot
          />
          <div className="opt-row-identity">
            <div className="opt-row-name-line">
              <span className="opt-row-name" title={order.name}>
                {order.name}
              </span>
            </div>
            <div className="opt-row-badges">
              <span className={`opt-role-badge ${roleClass}`}>{roleLabel}</span>
              {order.role === 'growth' && renderLiqBadge(order.liquidityTier)}
              {order.role === 'growth' && (
                <span
                  className="opt-alloc-pct mono"
                  title={t('opt.allocShareTooltip')}
                >
                  {Math.round(order.allocationPct)}%
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Col 2: Reason / Trend */}
        <div className="opt-buy-reason">{order.reason}</div>

        {/* Col 3: Whole order + Gold */}
        <div className="opt-row-value mono">
          <span className="opt-val-main">
            {order.isHoldOnly
              ? t('opt.holdBufferLine', { qty: order.payAmount, pay: payShort })
              : t('opt.buyConvertLine', {
                  qty: order.payAmount,
                  pay: payShort,
                  recv: String(recvInt),
                })}
          </span>
          <span className="opt-val-meta">
            <span>{formatExVal(order.allocatedExalted)} ex</span>
            {order.estimatedGold > 0 && (
              <span title={t('opt.buyGoldEstTitle')}>
                {formatGoldShort(order.estimatedGold)}g
              </span>
            )}
          </span>
        </div>

        {/* Col 4: Live Offers button */}
        <div className="opt-row-actions">
          {!order.isHoldOnly && (
            <button
              type="button"
              className="mini-btn opt-live-btn opt-live-buy-btn"
              title={t('opt.liveOffersBuyTitle', {
                name: order.name,
                qty: order.payAmount,
                pay: order.payCurrency,
              })}
              onClick={() => {
                const maxBudgetQty =
                  order.payCurrencyId === 'chaos'
                    ? Math.max(order.payAmount, Math.floor(reallocation.availableChaosUnits))
                    : Math.max(order.payAmount, Math.floor(reallocation.availableExaltedUnits));
                onOpenLiveOffers({
                  rowKey: order.key,
                  block: 2,
                  haveId: order.payCurrencyId,
                  haveName: order.payCurrency,
                  haveCategory: 'Currency',
                  wantId: order.exchangeId,
                  wantName: order.name,
                  wantCategory: order.category,
                  qty: order.payAmount,
                  qtySide: 'have',
                  maxBudgetQty,
                  targetCurrencyName: order.payCurrency,
                  plannedReceive: Math.max(1, Math.round(order.estimatedReceiveQty)),
                });
              }}
            >
              <SwapIcon size={10} />
              <span>{t('opt.liveOffersBtn')}</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  if (!rates || summary.rows.length === 0 || !plan || !blocks) {
    return (
      <div className="opt-empty-card" aria-label={t('opt.ariaLabel')}>
        <div className="stash-empty-text">{t('opt.noScanHint')}</div>
        <button type="button" className="mini-btn" onClick={onSwitchToInventory}>
          {t('opt.goToInventory')}
        </button>
      </div>
    );
  }

  const {
    exaltedSweep,
    portfolio,
    reallocation,
    consolidation,
    latestValidatedTradeTimestamp,
  } = blocks;
  const sweepOverride = actualProceedsOverrides[EXALTED_SWEEP_KEY];
  const sweepChecked = sweepOverride ? sweepOverride.done : true;
  const hasNewScanAfterTrades = Boolean(
    lastScannedAt &&
      latestValidatedTradeTimestamp &&
      lastScannedAt > latestValidatedTradeTimestamp,
  );
  const hasValidatedTrades = Object.values(actualProceedsOverrides).some((ov) => ov.done);
  const hasOpenBlock1 =
    plan.sellCandidates.some(
      (r) => selectedKeys.has(r.key) && !actualProceedsOverrides[r.key]?.done,
    ) || Boolean(exaltedSweep && sweepChecked && !sweepOverride?.done);
  const hasOpenBlock2 = reallocation.orders.some((o) => !o.isHoldOnly);
  const isSessionComplete = hasValidatedTrades && !hasOpenBlock1 && !hasOpenBlock2;

  const handleFinishSession = () => {
    const doneOnly: ActualProceedsOverridesMap = {};
    const kept: ActualProceedsOverridesMap = {};
    for (const [k, v] of Object.entries(actualProceedsOverrides)) {
      if (v.done) {
        doneOnly[k] = v;
      } else {
        kept[k] = v;
      }
    }
    if (onFinishSession) {
      onFinishSession(doneOnly);
    } else {
      setActualProceedsOverrides(kept);
    }
  };

  const secondaryCount =
    plan.holdRisingCandidates.length +
    plan.lowEfficiencyCandidates.length +
    plan.belowThresholdCandidates.length +
    plan.ignoredCandidates.length +
    plan.reservedCandidates.length;

  const cashPoolParts: string[] = [];
  if (reallocation.availableChaosUnits > 0) {
    cashPoolParts.push(`${Math.round(reallocation.availableChaosUnits * 10) / 10} chaos`);
  }
  if (reallocation.availableExaltedUnits >= 1) {
    cashPoolParts.push(`${Math.round(reallocation.availableExaltedUnits)} ex`);
  }
  const cashPoolText =
    cashPoolParts.length > 0
      ? `${cashPoolParts.join(' + ')} (${formatExVal(reallocation.availableCashExalted)} ex)`
      : '0 ex';

  return (
    <div className="opt-panel" aria-label={t('opt.ariaLabel')}>
      {/* Compact Controls Bar */}
      <div className="opt-controls">
        <div className="opt-ctrl-group">
          <span className="opt-ctrl-label">{t('opt.profileLabel')}</span>
          <div className="opt-seg">
            {PROFILE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`opt-chip ${config.profile === opt.id ? 'opt-chip-active' : ''}`}
                onClick={() => updateProfile(opt.id)}
              >
                {t(opt.labelKey)}
              </button>
            ))}
          </div>
        </div>

        <div className="opt-ctrl-group" title={t('opt.minTradeTooltip')}>
          <span className="opt-ctrl-label">{t('opt.minTradeLabel')}</span>
          <div className="opt-seg">
            {MIN_TRADE_PRESETS.map((threshold) => (
              <button
                key={threshold}
                type="button"
                className={`opt-chip mono ${
                  config.minTradeExalted === threshold ? 'opt-chip-active' : ''
                }`}
                onClick={() => updateMinTrade(threshold)}
              >
                {t('opt.minTradeBtn', { qty: threshold })}
              </button>
            ))}
          </div>
        </div>

        <div className="opt-ctrl-group" title={t('opt.divineTargetTooltip')}>
          <span className="opt-ctrl-label">{t('opt.divineTargetLabel')}</span>
          <div className="opt-seg">
            {DIVINE_TARGET_PCT_PRESETS.map((pct) => (
              <button
                key={pct}
                type="button"
                className={`opt-chip mono ${
                  config.divineTargetPct === pct ? 'opt-chip-active' : ''
                }`}
                onClick={() => updateDivineTargetPct(pct)}
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>

        {(hasOverrides || hasReceivedOverrides) && (
          <div className="opt-reset-group">
            {hasOverrides && (
              <button
                type="button"
                className="opt-reset-btn"
                title={t('opt.resetReservesTitle')}
                onClick={resetReserves}
              >
                {t('opt.resetReserves')}
              </button>
            )}
            {hasReceivedOverrides && (
              <button
                type="button"
                className="opt-reset-btn"
                onClick={() => setActualProceedsOverrides({})}
              >
                {t('opt.resetReceived')}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Portfolio Allocation Gauge */}
      <div className="opt-banner">
        <div className="opt-gauge-metrics mono">
          <span className="opt-gauge-div">
            {t('opt.gaugeDivine', {
              pct: Math.round(portfolio.currentDivinePct),
              target: portfolio.divineTargetPct,
            })}
          </span>
          <span className="opt-gauge-growth">
            {t('opt.gaugeGrowth', {
              pct: Math.round(portfolio.heldGrowthPct),
            })}
            {portfolio.heldSpareChaosUnits > 0
              ? ` (${t('opt.chaosHeldNote', { qty: Math.round(portfolio.heldSpareChaosUnits) })})`
              : ''}
          </span>
          <span className="opt-gauge-cash">
            {t('opt.gaugeCash', {
              ex: formatExVal(portfolio.availableCashExalted),
            })}
          </span>
        </div>

        <div className="opt-gauge-track">
          <div
            className="opt-gauge-seg opt-gauge-seg-div"
            style={{ width: `${Math.min(100, Math.max(0, portfolio.currentDivinePct))}%` }}
          />
          <div
            className="opt-gauge-seg opt-gauge-seg-growth"
            style={{ width: `${Math.min(100, Math.max(0, portfolio.heldGrowthPct))}%` }}
          />
          <div
            className="opt-gauge-seg opt-gauge-seg-cash"
            style={{ width: `${Math.min(100, Math.max(0, portfolio.cashPct))}%` }}
          />
          <div
            className="opt-gauge-target-line"
            style={{ left: `${Math.min(98, Math.max(2, portfolio.divineTargetPct))}%` }}
          />
        </div>

        <div className="opt-gauge-footer mono">
          <span>
            {t('opt.gaugeReserves', {
              ex: formatExVal(portfolio.farmReservesExalted),
            })}
          </span>
          <span
            title={t('opt.goldBreakdownTooltip', {
              sales: formatGoldShort(consolidation.salesGold),
              consol: formatGoldShort(consolidation.consolidationGold),
            })}
          >
            {t('opt.estimatedGoldTotal', {
              gold: formatGoldShort(consolidation.selectedGold),
            })}
          </span>
        </div>
      </div>

      {/* Scrollable Two-Block Body */}
      <div className="opt-rows-list">
        {hasNewScanAfterTrades && (
          <div className="opt-new-scan-banner">
            <span>{t('opt.newScanBanner')}</span>
            <button
              type="button"
              className="mini-btn"
              onClick={() => setActualProceedsOverrides({})}
            >
              {t('opt.clearValidatedBtn')}
            </button>
          </div>
        )}

        {/* BLOCK 1 - PURGE */}
        <div className="opt-block-card">
          <div className="opt-block-header">
            <span className="opt-block-title">{t('opt.block1Title')}</span>
            <span className="opt-block-meta mono">
              {consolidation.selectedCount === 1
                ? t('opt.paretoSummaryOne', { pct: Math.round(consolidation.coveragePct) })
                : consolidation.selectedCount > 1
                  ? t('opt.paretoSummaryMany', {
                      count: consolidation.selectedCount,
                      pct: Math.round(consolidation.coveragePct),
                    })
                  : t('opt.paretoSummaryEmpty')}
            </span>
          </div>

          {plan.sellCandidates.length === 0 && !exaltedSweep ? (
            <div className="opt-empty-inline">
              <div>{t('opt.block1Empty')}</div>
            </div>
          ) : (
            <div className="opt-block-body">
              {plan.sellCandidates.map((row) => renderPurgeRow(row))}

              {exaltedSweep && (
                <div
                  className={`opt-row opt-grid-purge opt-row-sweep ${
                    sweepChecked ? 'opt-row-selected' : 'opt-row-muted'
                  }`}
                >
                  <input
                    type="checkbox"
                    className="opt-checkbox"
                    checked={sweepChecked}
                    aria-label={t('opt.sweepLabel')}
                    onChange={toggleSweepDone}
                  />

                  <div className="opt-cell-item">
                    <CurrencyIcon
                      currency="exalted"
                      staticData={staticData}
                      size={20}
                      reserveSlot
                    />
                    <div className="opt-row-identity">
                      <div className="opt-row-name-line">
                        <span className="opt-row-name">{t('opt.sweepLabel')}</span>
                        <span className="opt-row-stock mono">x{exaltedSweep.sellQty}</span>
                      </div>
                      <div className="opt-row-badges mono">
                        <span className="opt-sweep-detail">
                          {t('opt.sweepDetail', {
                            spare: exaltedSweep.spareExaltedInStock,
                            sales: exaltedSweep.exaltedFromSales,
                            target: shortTargetLabel(exaltedSweep.targetCurrency),
                          })}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="opt-cell-qty mono">
                    <span className="opt-row-sell">
                      {t('opt.sellQty', { qty: exaltedSweep.sellQty })}
                    </span>
                    {exaltedSweep.leftoverExalted > 0 && (
                      <span className="opt-rounding-note">
                        {t('opt.sweepLeftover', { qty: exaltedSweep.leftoverExalted })}
                      </span>
                    )}
                  </div>

                  <div className="opt-row-value mono">
                    <span className="opt-val-main">
                      +{exaltedSweep.estimatedTargetQty}{' '}
                      {shortTargetLabel(exaltedSweep.targetCurrency)}
                    </span>
                    <span className="opt-val-meta">
                      <span>
                        {exaltedSweep.targetCurrencyId === 'divine'
                          ? t('opt.targetDiv')
                          : t('opt.targetChaos')}
                      </span>
                      <span>{formatGoldShort(exaltedSweep.estimatedGold)}g</span>
                    </span>
                  </div>

                  <div className="opt-cell-received">
                    <div className="opt-received-wrap" title={t('opt.receivedInputTitle')}>
                      <span className="opt-received-label">{t('opt.receivedLabel')}</span>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        className={`opt-received-input mono ${
                          sweepOverride ? 'opt-keep-overridden' : ''
                        }`}
                        aria-label={t('opt.receivedInputAria', {
                          name: 'Exalted Orb',
                          currency: shortTargetLabel(exaltedSweep.targetCurrency),
                        })}
                        placeholder={String(exaltedSweep.estimatedTargetQty)}
                        value={sweepOverride ? String(sweepOverride.amount) : ''}
                        onChange={(e) =>
                          setReceivedOverride(
                            EXALTED_SWEEP_KEY,
                            exaltedSweep.targetCurrency,
                            e.target.value,
                          )
                        }
                      />
                    </div>
                  </div>

                  <div className="opt-row-actions">
                    <button
                      type="button"
                      className="mini-btn opt-live-btn"
                      title={t('opt.liveOffersTitle', {
                        qty: exaltedSweep.sellQty,
                        name: 'Exalted Orb',
                        target: exaltedSweep.targetCurrency,
                      })}
                      onClick={() =>
                        onOpenLiveOffers({
                          rowKey: EXALTED_SWEEP_KEY,
                          block: 1,
                          haveId: 'exalted',
                          haveName: 'Exalted Orb',
                          haveCategory: 'Currency',
                          wantId: exaltedSweep.targetCurrencyId,
                          wantName: exaltedSweep.targetCurrency,
                          wantCategory: 'Currency',
                          qty: exaltedSweep.sellQty,
                          qtySide: 'have',
                          targetCurrencyName: exaltedSweep.targetCurrency,
                          plannedReceive: exaltedSweep.estimatedTargetQty,
                        })
                      }
                    >
                      <SwapIcon size={10} />
                      <span>{t('opt.liveOffersBtn')}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* BLOCK 2 - CASH REALLOCATION */}
        <div className="opt-block-card opt-block-alloc">
          <div className="opt-block-header">
            <span className="opt-block-title">{t('opt.block2Title')}</span>
            <div className="opt-block-header-right">
              {reallocation.spareChaosInStock > 0 && (
                <label
                  className="opt-chaos-toggle"
                  title={t('opt.includeSpareChaosTitle')}
                >
                  <input
                    type="checkbox"
                    className="opt-checkbox"
                    checked={includeSpareChaos}
                    onChange={(e) => setIncludeSpareChaos(e.target.checked)}
                  />
                  <span>
                    {t('opt.includeSpareChaosLabel', {
                      qty: Math.round(reallocation.spareChaosInStock),
                    })}
                  </span>
                </label>
              )}
              {reallocation.smallPoolCandidate && (
                <label
                  className="opt-chaos-toggle"
                  title={t('opt.diversifyTitle')}
                >
                  <input
                    type="checkbox"
                    className="opt-checkbox"
                    checked={forceDiversify}
                    onChange={(e) => setForceDiversify(e.target.checked)}
                  />
                  <span>{t('opt.diversifyLabel')}</span>
                </label>
              )}
              <span className="opt-block-meta mono">
                {t('opt.cashPoolLabel')} {cashPoolText}
              </span>
            </div>
          </div>

          <div className="opt-alloc-decision">
            <div className="opt-alloc-headline">{reallocation.headline}</div>
            <div className="opt-alloc-detail">
              <span>{reallocation.detail}</span>
              {reallocation.isSmallPoolFocused && (
                <span className="opt-focus-badge" title={t('opt.smallPoolNote')}>
                  {t('opt.focusOneBadge')}
                </span>
              )}
            </div>
          </div>

          {reallocation.completedOrders.length > 0 && (
            <div className="opt-completed-list">
              <div className="opt-sec-title">{t('opt.completedBuysTitle')}</div>
              {reallocation.completedOrders.map((co) => (
                <div key={co.key} className="opt-row opt-row-done">
                  <div className="opt-done-left">
                    <CurrencyIcon
                      currency={co.exchangeId}
                      staticData={staticData}
                      size={18}
                      reserveSlot
                    />
                    <span className="opt-row-name">{co.name}</span>
                    <span className="opt-done-badge mono">
                      {t('opt.doneBadge', {
                        sold: `${Math.round(co.paidQty)} ${co.paidCurrencyId === 'chaos' ? 'chaos' : 'ex'}`,
                        recv: co.receivedQty,
                        unit: co.name,
                      })}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="mini-btn opt-undo-btn"
                    onClick={() => removeProceedsOverride(co.key)}
                  >
                    {t('opt.undoDoneBtn')}
                  </button>
                </div>
              ))}
            </div>
          )}

          {reallocation.orders.length > 0 && (
            <div className="opt-block-body">
              {reallocation.orders.map((order) => renderAllocationOrder(order))}
            </div>
          )}

          <div className="opt-consolidation-sub opt-bridge-note mono">
            {t('opt.bridgeNote', {
              bridge: plan.preferredBridge,
              gold: formatGoldShort(plan.bridgeGoldPerDivine),
            })}
            {!includeSpareChaos && portfolio.heldSpareChaosUnits > 0
              ? ` · ${t('opt.chaosHeldNote', { qty: Math.round(portfolio.heldSpareChaosUnits) })}`
              : ''}
          </div>
        </div>

        {hasValidatedTrades && (
          <div className={`opt-finish-bar ${isSessionComplete ? 'opt-finish-bar-complete' : ''}`}>
            <span className="opt-finish-hint">
              {isSessionComplete ? t('opt.finishHintComplete') : t('opt.finishHintPartial')}
            </span>
            <button
              type="button"
              className={isSessionComplete ? 'primary-btn opt-finish-btn' : 'mini-btn opt-finish-btn'}
              onClick={handleFinishSession}
            >
              {t('opt.finishBtn')}
            </button>
          </div>
        )}

        {plan.divineInStock > 0 && (
          <div className="opt-divine-note">
            {t('opt.divineProtectedNote', { count: plan.divineInStock })}
          </div>
        )}

        {/* Collapsible Secondary Section */}
        {secondaryCount > 0 && (
          <div className="opt-secondary-wrap">
            <button
              type="button"
              className="opt-secondary-toggle"
              aria-expanded={secondaryOpen}
              onClick={() => setSecondaryOpen((prev) => !prev)}
            >
              <span>{t('opt.secondaryToggle', { count: secondaryCount })}</span>
              <span className="mono">{secondaryOpen ? '-' : '+'}</span>
            </button>

            {secondaryOpen && (
              <div className="opt-secondary-body">
                {plan.holdRisingCandidates.length > 0 && (
                  <div className="opt-sec-group">
                    <div className="opt-sec-title">{t('opt.groupRising')}</div>
                    {plan.holdRisingCandidates.map((row) =>
                      renderPurgeRow(row, { isSecondary: true }),
                    )}
                  </div>
                )}
                {plan.lowEfficiencyCandidates.length > 0 && (
                  <div className="opt-sec-group">
                    <div className="opt-sec-title">{t('opt.groupLowEff')}</div>
                    {plan.lowEfficiencyCandidates.map((row) =>
                      renderPurgeRow(row, { isSecondary: true }),
                    )}
                  </div>
                )}
                {plan.belowThresholdCandidates.length > 0 && (
                  <div className="opt-sec-group">
                    <div className="opt-sec-title">
                      {t('opt.groupBelowThreshold', { min: config.minTradeExalted })}
                    </div>
                    {plan.belowThresholdCandidates.map((row) =>
                      renderPurgeRow(row, { isSecondary: true }),
                    )}
                  </div>
                )}
                {plan.reservedCandidates.length > 0 && (
                  <div className="opt-sec-group">
                    <div className="opt-sec-title">{t('opt.groupReserved')}</div>
                    {plan.reservedCandidates.map((row) =>
                      renderPurgeRow(row, { isReserved: true, isSecondary: true }),
                    )}
                  </div>
                )}
                {plan.ignoredCandidates.length > 0 && (
                  <div className="opt-sec-group">
                    <div className="opt-sec-title">{t('opt.groupIgnored')}</div>
                    {plan.ignoredCandidates.map((row) =>
                      renderPurgeRow(row, { isIgnored: true, isSecondary: true }),
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
