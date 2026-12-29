import { useEffect, useMemo, useState } from 'react';
import {
  analyzeLiveOrderbook,
  evaluateLivePairCurrencyChoice,
  type ActualProceedsTier,
  type CurrencyExchangeSnapshot,
  type CurrencyRatesSnapshot,
  type CurrencySearchEntry,
  type CurrencyTargetName,
  type OrderbookEntry,
  type OrderbookQtySide,
  type OrderbookStrategy,
  type ParsedExchangeOrderbook,
  type ParsedOrderbookCurrency,
  type TradeStaticCategory,
} from '@poe2-pricecheck/core';
import { useI18n } from '../i18n/index.js';
import { formatGoldCompact } from './CurrencyCard.js';
import { CurrencyIcon } from './CurrencyIcon.js';
import { CurrencyQuickSearch } from './CurrencyQuickSearch.js';
import type { OptimizerLiveOffersContext } from './CurrencyOptimizerTab.js';
import { CheckIcon, ChevronLeftIcon, CopyIcon, SwapIcon, WarningIcon } from './Icons.js';
import { copyTextToClipboard, type CursorOcrPayload } from '../adapters/tauri-win32.js';

export interface ConfirmStrategyPayload {
  rowKey: string;
  block: 1 | 2;
  actualSoldQty: number;
  actualReceivedQty: number;
  receivedCurrency: string;
  paidCurrency: string;
  targetCurrency: CurrencyTargetName;
  goldSpent: number;
  selectedTier: ActualProceedsTier;
  timestamp: number;
}

interface OrderbookCardProps {
  orderbook: ParsedExchangeOrderbook;
  rates: CurrencyRatesSnapshot | null;
  exchangeSnapshot?: CurrencyExchangeSnapshot | null | undefined;
  staticData?: TradeStaticCategory[];
  hourlySpreadPct?: number;
  ocrDebug?: CursorOcrPayload | null;
  optimizerContext?: OptimizerLiveOffersContext | null | undefined;
  orderbookUpdatedAt?: number | null | undefined;
  /** When embedded inside CurrencyExchangePanel's Live Book tab, hide duplicated pair & qty controls */
  embedded?: boolean;
  /** Shared quantity override when `embedded` is true */
  controlledQty?: number;
  /** Shared quantity side override when `embedded` is true */
  controlledQtySide?: OrderbookQtySide;
  /** Switch to Routes tab keeping exact pair, qtySide and qty */
  onSwitchToRoutes?: () => void;
  /** Optional 1-click button label to return to the last scanned book when viewing an unscanned currency */
  restoreLastBookLabel?: string | undefined;
  onRestoreLastBook?: (() => void) | undefined;
  onChangePair: (want: ParsedOrderbookCurrency | undefined, have: ParsedOrderbookCurrency | undefined) => void;
  onOpenRouter: (haveId: string, wantId: string, haveQty: number, qtySide?: OrderbookQtySide) => void;
  onInspectWant: (want: ParsedOrderbookCurrency) => void;
  onBackToOptimizer?: (() => void) | undefined;
  onValidateOptimizerProceeds?:
    | ((
        rowKey: string,
        currency: CurrencyTargetName,
        amount: number,
        meta?: {
          block: 1 | 2;
          actualSoldQty: number;
          paidCurrency: string;
          receivedCurrency: string;
        },
      ) => void)
    | undefined;
  onConfirmStrategy?: ((payload: ConfirmStrategyPayload) => void) | undefined;
}

function formatStockInt(val: number): string {
  return Math.round(val)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function defaultWantQty(orderbook: ParsedExchangeOrderbook): number {
  const bestAsk = orderbook.available[0];
  if (!bestAsk) return 1;
  if (bestAsk.wantUnit === 1 && bestAsk.stock >= 10) {
    return 10;
  }
  return 1;
}

function formatShortCurrencyLabel(currency: ParsedOrderbookCurrency | undefined): string {
  if (!currency) return 'u';
  if (currency.id === 'exalted') return 'ex';
  if (currency.id === 'chaos') return 'chaos';
  if (currency.id === 'divine') return 'div';
  if (currency.name.length <= 18) return currency.name;
  return `${currency.name.slice(0, 16)}..`;
}

function strategyTierFromKind(kind: OrderbookStrategy['kind']): ActualProceedsTier {
  if (kind === 'instant') return 'direct';
  if (kind === 'short') return 'short';
  return 'long';
}

function StrategyTile({
  strategy,
  wantShort,
  instantHaveQty,
  showConfirm,
  onConfirm,
}: {
  strategy: OrderbookStrategy;
  wantShort: string;
  instantHaveQty?: number | undefined;
  showConfirm: boolean;
  onConfirm?: (() => void) | undefined;
}) {
  const { t } = useI18n();
  const hasWantGain =
    strategy.kind !== 'instant' &&
    strategy.gainWantQty !== undefined &&
    strategy.gainWantQty > 0 &&
    strategy.gainWantPct !== undefined &&
    strategy.gainWantPct > 0;
  const savedHaveReal =
    instantHaveQty !== undefined
      ? Math.max(0, instantHaveQty - strategy.haveQty)
      : strategy.savingsHave;
  const hasRealHaveSavings =
    strategy.kind !== 'instant' &&
    !hasWantGain &&
    savedHaveReal > 0 &&
    (instantHaveQty === undefined || strategy.haveQty < instantHaveQty) &&
    strategy.savingsPct > 0;
  const savedDisplay =
    savedHaveReal >= 10
      ? String(Math.round(savedHaveReal))
      : savedHaveReal.toFixed(1).replace(/\.0$/, '');
  const gainDisplay =
    strategy.gainWantQty !== undefined
      ? strategy.gainWantQty >= 10
        ? String(Math.round(strategy.gainWantQty))
        : strategy.gainWantQty.toFixed(1).replace(/\.0$/, '')
      : '0';
  const savingsText =
    strategy.kind === 'instant'
      ? t('obc.instantFillLabel')
      : hasWantGain
        ? t('obc.gainCompact', {
            gain: gainDisplay,
            unit: wantShort,
            pct: Math.round(strategy.gainWantPct!),
          })
        : hasRealHaveSavings
          ? t('obc.savingsCompact', {
              saved: savedDisplay,
              pct: Math.round(strategy.savingsPct),
            })
          : strategy.savingsPct > 0
            ? `-${Math.round(strategy.savingsPct)}%`
            : '0%';

  return (
    <div
      className={`obc-strat-card ${strategy.isRecommended ? 'obc-strat-recommended' : ''} ${
        !strategy.available ? 'obc-strat-disabled' : ''
      }`}
      title={strategy.available ? strategy.goldNote : strategy.unavailableReason}
    >
      <div className="obc-strat-head">
        <span className="obc-strat-title">{strategy.title}</span>
        {strategy.isRecommended && (
          <span className="obc-strat-badge">{t('obc.recommended')}</span>
        )}
      </div>

      {strategy.available ? (
        <>
          <div className="obc-strat-ratio mono">{strategy.formattedRatio}</div>
          <div className="obc-strat-pair mono">
            <span>
              {t('obc.iWant')}: <strong>{formatStockInt(strategy.wantQty)}</strong>
            </span>
            <span>
              {t('obc.iHave')}: <strong>{formatStockInt(strategy.haveQty)}</strong>
            </span>
          </div>
          {strategy.roundingNote && (
            <div className="obc-rounding-note mono">{strategy.roundingNote}</div>
          )}
          <div
            className={`obc-strat-savings mono ${
              strategy.kind !== 'instant' && strategy.savingsPct > 0 ? 'obc-savings-pos' : ''
            }`}
          >
            {savingsText}
          </div>
          {strategy.skippedDustStock !== undefined && strategy.skippedDustStock > 0 && (
            <div className="obc-strat-dust mono">
              {t('obc.skipsDust', {
                count: formatStockInt(strategy.skippedDustStock),
                unit: wantShort,
              })}
            </div>
          )}
          {strategy.queueAheadStock !== undefined && strategy.wallStock !== undefined && (
            <div className="obc-strat-queue mono">
              {t('obc.queueContext', {
                ahead: formatStockInt(strategy.queueAheadStock),
                wall: formatStockInt(strategy.wallStock),
              })}
            </div>
          )}
          <div className="obc-strat-gold mono" title={strategy.goldNote}>
            {formatGoldCompact(strategy.estimatedGold)}
            {strategy.kind !== 'instant' ? t('obc.goldNoRefund') : ''}
          </div>
          {strategy.slippageWarning && (
            <div className="obc-strat-slippage">
              <WarningIcon size={10} />
              <span>{strategy.slippageWarning}</span>
            </div>
          )}
          {showConfirm && onConfirm && (
            <button
              type="button"
              className={`obc-confirm-price-btn ${
                strategy.isRecommended ? 'obc-confirm-price-primary' : ''
              }`}
              onClick={onConfirm}
            >
              {t('obc.optConfirmPriceBtn')}
            </button>
          )}
        </>
      ) : (
        <div className="obc-strat-unavail">
          {strategy.unavailableReason ?? t('obc.notApplicable')}
        </div>
      )}
    </div>
  );
}

function DepthColumn({
  title,
  side,
  entries,
}: {
  title: string;
  side: 'ask' | 'bid';
  entries: readonly OrderbookEntry[];
}) {
  const { t } = useI18n();
  const maxStock = useMemo(() => {
    const nonTail = entries.filter((e) => !e.isTailBucket);
    const base = nonTail.length > 0 ? nonTail : entries;
    return base.reduce((m, e) => (e.stock > m ? e.stock : m), 1);
  }, [entries]);

  return (
    <div className={`obc-book-col obc-book-${side}`}>
      <div className="obc-book-title">{title}</div>
      <div className="obc-book-subhead">
        <span>{t('obc.colRatio')}</span>
        <span>{t('obc.colStock')}</span>
      </div>
      {entries.length === 0 ? (
        <div className="obc-book-empty">{t('obc.noVisibleLevels')}</div>
      ) : (
        <div className="obc-book-rows">
          {entries.slice(0, 6).map((entry, idx) => {
            const pct = entry.isTailBucket
              ? 100
              : Math.max(4, Math.min(100, (entry.stock / maxStock) * 100));
            return (
              <div
                key={`${side}-${idx}-${entry.rawRatio}-${entry.stock}`}
                className={`obc-book-row ${idx === 0 ? 'obc-book-top' : ''} ${
                  entry.isWall ? 'obc-book-wall' : ''
                } ${entry.isTailBucket ? 'obc-book-tail' : ''}`}
                title={
                  entry.isWall
                    ? t('obc.wallTooltip', { pct: entry.stockSharePct?.toFixed(1) ?? '?' })
                    : entry.isTailBucket
                      ? t('obc.tailTooltip')
                      : undefined
                }
              >
                <span
                  className={`obc-depth-bar ${entry.isTailBucket ? 'obc-depth-tail' : `obc-depth-${side}`}`}
                  style={{ width: `${pct.toFixed(1)}%` }}
                  aria-hidden="true"
                />
                <span className="obc-book-ratio mono">
                  {entry.rawRatio}
                  {entry.isWall && <span className="obc-wall-tag">{t('obc.wallTag')}</span>}
                </span>
                <span className="obc-book-stock mono">
                  {entry.stockUnknown || entry.stock <= 0 ? '—' : formatStockInt(entry.stock)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function OrderbookCard({
  orderbook,
  rates,
  exchangeSnapshot,
  staticData,
  hourlySpreadPct,
  ocrDebug,
  optimizerContext,
  orderbookUpdatedAt,
  embedded = false,
  controlledQty,
  controlledQtySide,
  onSwitchToRoutes,
  restoreLastBookLabel,
  onRestoreLastBook,
  onChangePair,
  onOpenRouter,
  onInspectWant,
  onBackToOptimizer,
  onValidateOptimizerProceeds,
  onConfirmStrategy,
}: OrderbookCardProps) {
  const { t, locale } = useI18n();
  const [wantCurrency, setWantCurrency] = useState<ParsedOrderbookCurrency | undefined>(
    orderbook.wantCurrency,
  );
  const [haveCurrency, setHaveCurrency] = useState<ParsedOrderbookCurrency | undefined>(
    orderbook.haveCurrency,
  );
  const [editingSide, setEditingSide] = useState<'want' | 'have' | null>(null);
  const [localQtySide, setLocalQtySide] = useState<OrderbookQtySide>(optimizerContext?.qtySide ?? 'want');
  const [localQtyInput, setLocalQtyInput] = useState(() =>
    optimizerContext ? String(Math.max(1, Math.round(optimizerContext.qty))) : String(defaultWantQty(orderbook)),
  );
  const qtySide: OrderbookQtySide = embedded && controlledQtySide ? controlledQtySide : localQtySide;
  const setQtySide = (next: OrderbookQtySide) => setLocalQtySide(next);
  const [receivedInput, setReceivedInput] = useState(() =>
    optimizerContext ? String(Math.max(0, optimizerContext.plannedReceive)) : '',
  );
  const [showOcrDebug, setShowOcrDebug] = useState(false);
  const [copiedOcrFlash, setCopiedOcrFlash] = useState(false);

  const formattedOcrDebugText = useMemo(() => {
    if (!ocrDebug) return '';
    const header = [
      `capture: ${Math.round(ocrDebug.captureWidth)}x${Math.round(ocrDebug.captureHeight)}`,
      `origin: (${Math.round(ocrDebug.captureOriginX ?? 0)},${Math.round(ocrDebug.captureOriginY ?? 0)})`,
      `cursorRel: (${Math.round(ocrDebug.cursorRelX)},${Math.round(ocrDebug.cursorRelY)})`,
      `segments: ${ocrDebug.lines.length}`,
      ...(ocrDebug.debugNote ? [`note: ${ocrDebug.debugNote}`] : []),
    ].join(' | ');
    const rows = ocrDebug.lines.map(
      (l) =>
        `[${Math.round(l.x)},${Math.round(l.y)} ${Math.round(l.width)}x${Math.round(l.height)}] ${l.text}`,
    );
    return `${header}\n${rows.join('\n')}`;
  }, [ocrDebug]);

  const optCtxSig = optimizerContext
    ? `${optimizerContext.rowKey}:${optimizerContext.haveId}:${optimizerContext.wantId}:${optimizerContext.qty}:${optimizerContext.qtySide}`
    : '';
  useEffect(() => {
    setWantCurrency(orderbook.wantCurrency);
    setHaveCurrency(orderbook.haveCurrency);
    setEditingSide(null);
    setShowOcrDebug(false);
    if (!embedded && !optimizerContext) {
      setLocalQtySide('want');
      setLocalQtyInput(String(defaultWantQty(orderbook)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderbook, embedded]);

  useEffect(() => {
    if (optimizerContext) {
      if (!embedded) {
        setLocalQtySide(optimizerContext.qtySide);
        setLocalQtyInput(String(Math.max(1, Math.round(optimizerContext.qty))));
      }
      setReceivedInput(String(Math.max(0, optimizerContext.plannedReceive)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optCtxSig, embedded]);

  const effectiveOrderbook = useMemo<ParsedExchangeOrderbook>(() => {
    const next: ParsedExchangeOrderbook = { ...orderbook };
    if (wantCurrency) {
      next.wantCurrency = wantCurrency;
    } else {
      delete next.wantCurrency;
    }
    if (haveCurrency) {
      next.haveCurrency = haveCurrency;
    } else {
      delete next.haveCurrency;
    }
    return next;
  }, [haveCurrency, orderbook, wantCurrency]);

  const parsedWantQty = useMemo(() => {
    if (embedded && controlledQty !== undefined && Number.isFinite(controlledQty) && controlledQty > 0) {
      return Math.max(1, Math.round(controlledQty));
    }
    const cleaned = localQtyInput.replace(/[^\d]/g, '');
    const n = Number.parseInt(cleaned, 10);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }, [controlledQty, embedded, localQtyInput]);

  const wantUnitExalted = useMemo(() => {
    if (!rates || !wantCurrency) return undefined;
    if (wantCurrency.id === 'exalted') return 1;
    if (wantCurrency.id === 'chaos') return rates.chaosInExalted;
    if (wantCurrency.id === 'divine') return rates.divineInExalted;
    return (
      rates.exchangeCatalog?.[wantCurrency.id]?.valueInExalted ??
      rates.ratesInExalted[wantCurrency.id]
    );
  }, [rates, wantCurrency]);

  const referenceHavePerWant = useMemo(() => {
    if (!rates || !haveCurrency || !wantUnitExalted || wantUnitExalted <= 0) return undefined;
    const hEx =
      haveCurrency.id === 'exalted'
        ? 1
        : haveCurrency.id === 'chaos'
          ? rates.chaosInExalted
          : haveCurrency.id === 'divine'
            ? rates.divineInExalted
            : rates.exchangeCatalog?.[haveCurrency.id]?.valueInExalted ??
              rates.ratesInExalted[haveCurrency.id];
    if (hEx && hEx > 0) {
      return wantUnitExalted / hEx;
    }
    return undefined;
  }, [haveCurrency, rates, wantUnitExalted]);

  const analysis = useMemo(
    () =>
      analyzeLiveOrderbook(effectiveOrderbook, {
        qty: parsedWantQty,
        qtySide,
        ...(optimizerContext?.block === 2 &&
        qtySide === 'have' &&
        optimizerContext.maxBudgetQty !== undefined
          ? { maxBudgetQty: optimizerContext.maxBudgetQty }
          : {}),
        ...(hourlySpreadPct !== undefined ? { hourlySpreadPct } : {}),
        ...(referenceHavePerWant !== undefined ? { referenceHavePerWant } : {}),
        ...(wantUnitExalted !== undefined ? { wantUnitExalted } : {}),
        locale,
      }),
    [effectiveOrderbook, hourlySpreadPct, locale, optimizerContext?.block, optimizerContext?.maxBudgetQty, parsedWantQty, qtySide, referenceHavePerWant, wantUnitExalted],
  );

  const handleSelectSideCurrency = (side: 'want' | 'have', entry: CurrencySearchEntry) => {
    const ref: ParsedOrderbookCurrency = {
      id: entry.id,
      name: entry.name,
      category: entry.category,
      confidence: 1,
      matchedLine: entry.name,
    };
    if (side === 'want') {
      setWantCurrency(ref);
      onChangePair(ref, haveCurrency);
    } else {
      setHaveCurrency(ref);
      onChangePair(wantCurrency, ref);
    }
    setEditingSide(null);
  };

  const wantShortLabel = formatShortCurrencyLabel(wantCurrency);

  const spreadBadgeClass =
    analysis.verdictTone === 'instant'
      ? 'obc-spread-instant'
      : analysis.verdictTone === 'limit'
        ? 'obc-spread-limit'
        : analysis.verdictTone === 'strong-limit'
          ? 'obc-spread-strong'
          : analysis.verdictTone === 'long'
            ? 'obc-spread-long'
            : 'obc-spread-neutral';

  const shortVerdict =
    analysis.noAvailableStock && analysis.orderbook.competing.length > 0
      ? t('obc.verdictNoStock')
      : analysis.spreadPct === null
        ? t('obc.verdictPartial')
      : analysis.verdictTone === 'long'
        ? analysis.longTermAnchor && analysis.longTermQueueAheadStock !== undefined
          ? t('obc.verdictLongQueue', {
              ahead: formatStockInt(analysis.longTermQueueAheadStock),
              ratio: analysis.longTermAnchor.rawRatio.replace(/\s*:\s*/g, ':'),
            })
          : t('obc.verdictLong')
        : analysis.verdictTone === 'instant'
          ? analysis.spreadPct >= 5
            ? t('obc.verdictInstantMarginal')
            : t('obc.verdictTight')
          : analysis.verdictTone === 'limit'
            ? t('obc.verdictWorthwhile')
            : t('obc.verdictStrong');

  const liveCurrencyChoice = useMemo(() => {
    if (!rates || !wantCurrency || !haveCurrency) {
      return null;
    }
    return evaluateLivePairCurrencyChoice({
      wantName: wantCurrency.name,
      haveName: haveCurrency.name,
      qty: parsedWantQty,
      qtySide,
      rates,
      ...(exchangeSnapshot ? { exchangeSnapshot } : {}),
      ...(staticData ? { staticData } : {}),
      locale,
    });
  }, [exchangeSnapshot, haveCurrency, locale, parsedWantQty, qtySide, rates, staticData, wantCurrency]);

  const shortPivotLabel = (curr: string): string =>
    curr === 'chaos' ? 'Chaos' : curr === 'divine' ? 'Divine' : 'Exalt';

  const currencyChoiceBadge = useMemo(() => {
    if (!liveCurrencyChoice) return null;
    if (!liveCurrencyChoice.isCurrentBest && !liveCurrencyChoice.isMeaningfullyBetter) {
      return null;
    }
    const currLabel = shortPivotLabel(liveCurrencyChoice.bestCurrency);
    const details = liveCurrencyChoice.options
      .map((o) => {
        const name = shortPivotLabel(o.currency);
        if (!o.stackReachable && o.minUnitsForOne) {
          return `${name}: Min. ${o.minUnitsForOne} u`;
        }
        const pct = o.diffVsCurrentPct;
        const pctStr =
          Math.abs(pct) < 0.1
            ? '0%'
            : `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`;
        return `${name}: ${pctStr} (${formatGoldCompact(o.goldForStack)})`;
      })
      .join(' · ');
    const upside = liveCurrencyChoice.unreachableUpside;
    const upsideStr = upside
      ? t('obc.currencyUpsideSuffix', {
          curr: shortPivotLabel(upside.currency),
          pct: upside.rateDiffPct.toFixed(1),
          min: upside.minUnitsForOne,
        })
      : '';
    const title = t('obc.currencyOptTitle', { details: `${details}${upsideStr}` });

    if (liveCurrencyChoice.isCurrentBest) {
      return {
        text: t('obc.currencyBest', { curr: currLabel }),
        tone: 'obc-curr-badge-ok',
        title,
      };
    }
    if (liveCurrencyChoice.mode === 'gold-fallback') {
      return {
        text: t('obc.currencyBetterGold', {
          curr: currLabel,
          gold: formatGoldCompact(liveCurrencyChoice.goldSavedVsCurrent),
        }),
        tone: 'obc-curr-badge-warn',
        title,
      };
    }
    if (liveCurrencyChoice.direction === 'buy') {
      return {
        text: t('obc.currencyBetterBuy', {
          curr: currLabel,
          pct: liveCurrencyChoice.diffPct.toFixed(0),
        }),
        tone: 'obc-curr-badge-warn',
        title,
      };
    }
    if (liveCurrencyChoice.roundingGapAlert) {
      const directSigned =
        liveCurrencyChoice.directOrderDiffPct >= 0
          ? `+${Math.round(liveCurrencyChoice.directOrderDiffPct)}`
          : `${Math.round(liveCurrencyChoice.directOrderDiffPct)}`;
      return {
        text: t('obc.currencyBetterSellRounding', {
          curr: currLabel,
          direct: directSigned,
          pct: Math.abs(liveCurrencyChoice.diffPct).toFixed(0),
        }),
        tone: 'obc-curr-badge-warn',
        title,
      };
    }
    return {
      text: t('obc.currencyBetterSell', {
        curr: currLabel,
        pct: Math.abs(liveCurrencyChoice.diffPct).toFixed(0),
      }),
      tone: 'obc-curr-badge-warn',
      title,
    };
  }, [liveCurrencyChoice, t]);

  const canOpenRouter = Boolean(wantCurrency && haveCurrency);
  const isEmptyAwaitingScan =
    analysis.orderbook.available.length === 0 && analysis.orderbook.competing.length === 0;
  const triggerSwitchToRoutes = () => {
    if (onSwitchToRoutes) {
      onSwitchToRoutes();
      return;
    }
    if (wantCurrency && haveCurrency) {
      onOpenRouter(haveCurrency.id, wantCurrency.id, parsedWantQty, qtySide);
    }
  };
  const isPartialBook =
    analysis.orderbook.available.length === 0 ||
    analysis.orderbook.competing.length === 0 ||
    !wantCurrency ||
    !haveCurrency;
  const qtyPresets = useMemo(() => {
    const base = [1, 10, 50, 100];
    if (optimizerContext && optimizerContext.qty > 0) {
      const q = Math.round(optimizerContext.qty);
      if (!base.includes(q)) {
        return [q, 1, 10, 50];
      }
    }
    return base;
  }, [optimizerContext]);
  const updatedTimeStr = orderbookUpdatedAt
    ? new Date(orderbookUpdatedAt).toLocaleTimeString(locale === 'fr' ? 'fr-FR' : 'en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : null;

  const shortWantName =
    optimizerContext?.wantName === 'Chaos Orb'
      ? 'Chaos'
      : optimizerContext?.wantName === 'Divine Orb'
        ? 'Divine'
        : optimizerContext?.wantName === 'Exalted Orb'
          ? 'Exalt'
          : optimizerContext?.wantName ?? '';

  const optActionLabel = optimizerContext
    ? optimizerContext.block === 1
      ? t('obc.optSellContext', {
          qty: Math.round(optimizerContext.qty),
          want: shortWantName,
        })
      : t('obc.optBuyContext', {
          qty: Math.round(optimizerContext.qty),
          want: shortWantName,
        })
    : '';
  const optReceivedCurrencyLabel = optimizerContext
    ? optimizerContext.block === 1
      ? optimizerContext.targetCurrencyName
      : (wantCurrency?.name ?? optimizerContext.wantName)
    : '';

  return (
    <section className="obc-card" aria-label={t('obc.ariaLabel')}>
      {/* Single-line compact Optimizer bar */}
      {optimizerContext && (
        <div className="obc-opt-bar-inline">
          {onBackToOptimizer && (
            <button
              type="button"
              className="obc-opt-back-btn"
              onClick={onBackToOptimizer}
            >
              <ChevronLeftIcon size={11} />
              <span>{t('obc.optBackBtn')}</span>
            </button>
          )}
          <span className="obc-opt-action-label mono" title={optActionLabel}>
            {optActionLabel}
          </span>
          {onValidateOptimizerProceeds && (
            <div className="obc-opt-inline-validate">
              <span className="obc-opt-got-label">{t('obc.optReceivedLabel')}</span>
              <input
                type="number"
                min={0}
                step="any"
                className="obc-opt-got-input mono"
                aria-label={t('obc.optReceivedAria', {
                  currency: optReceivedCurrencyLabel,
                })}
                value={receivedInput}
                onChange={(e) => setReceivedInput(e.target.value)}
              />
              <button
                type="button"
                className="obc-opt-validate-btn"
                onClick={() => {
                  const parsed = Number.parseFloat(receivedInput.replace(',', '.'));
                  const amount =
                    Number.isFinite(parsed) && parsed >= 0
                      ? parsed
                      : optimizerContext.plannedReceive;
                  const actualSoldQty =
                    qtySide === 'have'
                      ? parsedWantQty
                      : Math.max(1, Math.round(optimizerContext.qty));
                  onValidateOptimizerProceeds(
                    optimizerContext.rowKey,
                    optimizerContext.targetCurrencyName,
                    amount,
                    {
                      block: optimizerContext.block,
                      actualSoldQty,
                      paidCurrency: haveCurrency?.name ?? optimizerContext.haveName,
                      receivedCurrency: wantCurrency?.name ?? optimizerContext.wantName,
                    },
                  );
                }}
              >
                <CheckIcon size={10} />
                <span>{t('obc.optValidateBtn')}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {!embedded && (
        <>
          <div className="obc-pair-bar">
            <div className="obc-pair-side">
              <span className="obc-side-label">{t('obc.iWant')}</span>
              <button
                type="button"
                className={`obc-side-btn ${!wantCurrency ? 'obc-side-missing' : ''}`}
                onClick={() => setEditingSide((prev) => (prev === 'want' ? null : 'want'))}
                title={wantCurrency?.name ?? t('obc.wantTitle')}
              >
                {wantCurrency ? (
                  <>
                    <CurrencyIcon currency={wantCurrency.id} staticData={staticData} size={18} reserveSlot />
                    <span className="obc-side-name">{wantCurrency.name}</span>
                  </>
                ) : (
                  <span className="obc-side-placeholder">{t('obc.choose')}</span>
                )}
              </button>
            </div>

            <div className="obc-pair-arrow" aria-hidden="true">
              <SwapIcon size={12} />
            </div>

            <div className="obc-pair-side">
              <span className="obc-side-label">{t('obc.iHave')}</span>
              <button
                type="button"
                className={`obc-side-btn ${!haveCurrency ? 'obc-side-missing' : ''}`}
                onClick={() => setEditingSide((prev) => (prev === 'have' ? null : 'have'))}
                title={haveCurrency?.name ?? t('obc.haveTitle')}
              >
                {haveCurrency ? (
                  <>
                    <CurrencyIcon currency={haveCurrency.id} staticData={staticData} size={18} reserveSlot />
                    <span className="obc-side-name">{haveCurrency.name}</span>
                  </>
                ) : (
                  <span className="obc-side-placeholder">{t('obc.choose')}</span>
                )}
              </button>
            </div>
          </div>

          {editingSide && rates && (
            <div className="obc-picker-wrap">
              <CurrencyQuickSearch
                rates={rates}
                staticData={staticData}
                placeholder={
                  editingSide === 'want'
                    ? t('obc.pickWantPlaceholder')
                    : t('obc.pickHavePlaceholder')
                }
                onSelect={(entry) => handleSelectSideCurrency(editingSide, entry)}
              />
            </div>
          )}
        </>
      )}

      {isEmptyAwaitingScan && embedded ? (
        <div className="obc-empty-state">
          <div className="obc-empty-hint">{t('obc.awaitingScanHint')}</div>
          <div className="obc-empty-actions">
            {restoreLastBookLabel && onRestoreLastBook && (
              <button
                type="button"
                className="obc-restore-last-btn"
                onClick={onRestoreLastBook}
              >
                <ChevronLeftIcon size={11} />
                <span>{restoreLastBookLabel}</span>
              </button>
            )}
            {currencyChoiceBadge && (
              <button
                type="button"
                className={`obc-curr-badge ${currencyChoiceBadge.tone}`}
                title={currencyChoiceBadge.title}
                onClick={triggerSwitchToRoutes}
              >
                {currencyChoiceBadge.text}
              </button>
            )}
            <button
              type="button"
              className="obc-action-btn obc-action-primary obc-empty-routes-btn"
              disabled={!canOpenRouter}
              onClick={triggerSwitchToRoutes}
            >
              <SwapIcon size={12} />
              <span>{t('obc.emptyGoToRoutes')}</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="obc-verdict-row">
            <span className={`obc-spread-badge mono ${spreadBadgeClass}`}>
              {analysis.noAvailableStock && analysis.orderbook.competing.length > 0
                ? t('obc.noStockBadge')
                : analysis.spreadPct !== null
                  ? analysis.verdictTone === 'long' && analysis.wallSpreadPct !== undefined
                    ? t('obc.gapWallBadge', {
                        spread: analysis.spreadPct.toFixed(1),
                        wallSpread: analysis.wallSpreadPct.toFixed(1),
                      })
                    : t('obc.gapBadge', { spread: analysis.spreadPct.toFixed(1) })
                  : t('obc.partialBadge')}
            </span>
            <span className="obc-verdict-text">
              {isEmptyAwaitingScan ? t('obc.awaitingScanHint') : shortVerdict}
            </span>
            {currencyChoiceBadge && !isEmptyAwaitingScan && (
              <button
                type="button"
                className={`obc-curr-badge ${currencyChoiceBadge.tone}`}
                title={currencyChoiceBadge.title}
                onClick={triggerSwitchToRoutes}
              >
                {currencyChoiceBadge.text}
              </button>
            )}
            {hourlySpreadPct !== undefined && !isEmptyAwaitingScan && (
              <span
                className="obc-hourly-ref mono"
                title={analysis.hourlySpreadInflatedNote}
              >
                {t('obc.hourlyRef', { pct: hourlySpreadPct.toFixed(1) })}
              </span>
            )}
            {updatedTimeStr && (
              <span className="obc-updated-pill mono">{updatedTimeStr}</span>
            )}
          </div>

          {!embedded && (
            <div className="obc-qty-bar">
              <div className="obc-qty-side-toggle" role="group">
                <button
                  type="button"
                  className={`obc-side-chip ${qtySide === 'have' ? 'obc-side-chip-active' : ''}`}
                  onClick={() => setQtySide('have')}
                >
                  {t('obc.qtySideHave')}
                </button>
                <button
                  type="button"
                  className={`obc-side-chip ${qtySide === 'want' ? 'obc-side-chip-active' : ''}`}
                  onClick={() => setQtySide('want')}
                >
                  {t('obc.qtySideWant')}
                </button>
              </div>
              <input
                id="obc-want-qty"
                type="text"
                inputMode="numeric"
                className="obc-qty-input mono"
                aria-label={qtySide === 'have' ? t('obc.haveQtyLabel') : t('obc.wantQtyLabel')}
                value={localQtyInput}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setLocalQtyInput(e.target.value)}
              />
              <div className="obc-qty-presets">
                {qtyPresets.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`obc-qty-chip mono ${parsedWantQty === preset ? 'obc-qty-chip-active' : ''}`}
                    onClick={() => setLocalQtyInput(String(preset))}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="obc-strat-grid">
            {analysis.strategies.map((strat) => {
              const instantHaveQty = analysis.strategies[0]?.available
                ? analysis.strategies[0].haveQty
                : undefined;
              return (
              <StrategyTile
                key={strat.kind}
                strategy={strat}
                wantShort={wantShortLabel}
                instantHaveQty={instantHaveQty}
                showConfirm={Boolean(optimizerContext && onConfirmStrategy)}
                onConfirm={
                  optimizerContext && onConfirmStrategy && strat.available
                    ? () =>
                        onConfirmStrategy({
                          rowKey: optimizerContext.rowKey,
                          block: optimizerContext.block,
                          actualSoldQty: strat.haveQty,
                          actualReceivedQty: strat.wantQty,
                          receivedCurrency: wantCurrency?.name ?? optimizerContext.wantName,
                          paidCurrency: haveCurrency?.name ?? optimizerContext.haveName,
                          targetCurrency: optimizerContext.targetCurrencyName,
                          goldSpent: strat.estimatedGold,
                          selectedTier: strategyTierFromKind(strat.kind),
                          timestamp: Date.now(),
                        })
                    : undefined
                }
              />
              );
            })}
          </div>

          <div className="obc-book-grid">
            <DepthColumn title={t('obc.colAvailable')} side="ask" entries={analysis.orderbook.available} />
            <DepthColumn title={t('obc.colCompeting')} side="bid" entries={analysis.orderbook.competing} />
          </div>

          {isPartialBook && ocrDebug && (
            <div className="obc-debug-wrap">
              <div className="obc-debug-bar">
                <button
                  type="button"
                  className="obc-debug-toggle"
                  onClick={() => setShowOcrDebug((v) => !v)}
                  aria-expanded={showOcrDebug}
                >
                  {showOcrDebug
                    ? t('obc.hideOcrDebug')
                    : t('obc.showOcrDebug', { count: ocrDebug.lines.length })}
                </button>
                {showOcrDebug && (
                  <button
                    type="button"
                    className="obc-debug-copy"
                    onClick={() => {
                      void copyTextToClipboard(formattedOcrDebugText);
                      setCopiedOcrFlash(true);
                      window.setTimeout(() => setCopiedOcrFlash(false), 1200);
                    }}
                    title={t('obc.copyOcrTitle')}
                  >
                    {copiedOcrFlash ? <CheckIcon size={10} /> : <CopyIcon size={10} />}
                    <span>{copiedOcrFlash ? t('common.copied') : t('common.copy')}</span>
                  </button>
                )}
              </div>
              {showOcrDebug && (
                <pre className="obc-debug-box mono">
                  {formattedOcrDebugText || t('common.empty')}
                </pre>
              )}
            </div>
          )}

          <div className="obc-footer-actions">
            <button
              type="button"
              className="obc-action-btn obc-action-primary"
              disabled={!canOpenRouter}
              title={canOpenRouter ? t('obc.compareInTradesTitle') : t('obc.selectBothTitle')}
              onClick={triggerSwitchToRoutes}
            >
              <SwapIcon size={12} />
              <span>{t('obc.compareInTrades')}</span>
            </button>
            {wantCurrency && (
              <button
                type="button"
                className="obc-action-btn"
                onClick={() => onInspectWant(wantCurrency)}
                title={t('obc.openCardTitle', { name: wantCurrency.name })}
              >
                {t('obc.openCardBtn', { name: wantShortLabel })}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
