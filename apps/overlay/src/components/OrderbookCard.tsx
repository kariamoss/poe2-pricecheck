import { useEffect, useMemo, useState } from 'react';
import {
  analyzeLiveOrderbook,
  type CurrencyRatesSnapshot,
  type CurrencySearchEntry,
  type OrderbookEntry,
  type OrderbookStrategy,
  type ParsedExchangeOrderbook,
  type ParsedOrderbookCurrency,
  type TradeStaticCategory,
} from '@poe2-pricecheck/core';
import { useI18n } from '../i18n/index.js';
import { formatGoldCompact } from './CurrencyCard.js';
import { CurrencyIcon } from './CurrencyIcon.js';
import { CurrencyQuickSearch } from './CurrencyQuickSearch.js';
import { CheckIcon, CopyIcon, SwapIcon, WarningIcon } from './Icons.js';
import { copyTextToClipboard, type CursorOcrPayload } from '../adapters/tauri-win32.js';

interface OrderbookCardProps {
  orderbook: ParsedExchangeOrderbook;
  rates: CurrencyRatesSnapshot | null;
  staticData?: TradeStaticCategory[];
  hourlySpreadPct?: number;
  ocrDebug?: CursorOcrPayload | null;
  onChangePair: (want: ParsedOrderbookCurrency | undefined, have: ParsedOrderbookCurrency | undefined) => void;
  onOpenRouter: (haveId: string, wantId: string, haveQty: number) => void;
  onInspectWant: (want: ParsedOrderbookCurrency) => void;
}

function formatStockInt(val: number): string {
  return Math.round(val)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function formatShortName(name: string): string {
  if (name.length <= 20) return name;
  return `${name.slice(0, 18)}..`;
}

function defaultWantQty(orderbook: ParsedExchangeOrderbook): number {
  const bestAsk = orderbook.available[0];
  if (!bestAsk) return 1;
  // Normal orientation (`1 : 12`): default 10 when stock allows so integer front-of-queue savings are clear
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
  return formatShortName(currency.name);
}

function StrategyTile({
  strategy,
  wantShort,
  haveShort,
}: {
  strategy: OrderbookStrategy;
  wantShort: string;
  haveShort: string;
}) {
  const { t } = useI18n();
  const savingsText =
    strategy.kind === 'instant'
      ? t('obc.instantFillLabel')
      : strategy.savingsPct > 0
        ? `-${strategy.savingsPct.toFixed(1)}% (${strategy.savingsHave >= 10 ? Math.round(strategy.savingsHave) : strategy.savingsHave.toFixed(1)} ${haveShort})`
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
      <div className="obc-strat-sub">{strategy.subtitle}</div>
      {strategy.available ? (
        <>
          <div className="obc-strat-pair mono">
            <span>
              {t('obc.iWant')}: <strong>{formatStockInt(strategy.wantQty)}</strong>
            </span>
            <span>
              {t('obc.iHave')}: <strong>{formatStockInt(strategy.haveQty)}</strong>
            </span>
          </div>
          <div className="obc-strat-ratio mono">{strategy.formattedRatio}</div>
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
            Gold ~{formatGoldCompact(strategy.estimatedGold)}
            {strategy.kind !== 'instant' && (
              <span className="obc-gold-norefund">{t('obc.goldNoRefund')}</span>
            )}
          </div>
          {strategy.slippageWarning && (
            <div className="obc-strat-slippage">
              <WarningIcon size={10} />
              <span>{strategy.slippageWarning}</span>
            </div>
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
                <span className="obc-book-stock mono">{formatStockInt(entry.stock)}</span>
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
  staticData,
  hourlySpreadPct,
  ocrDebug,
  onChangePair,
  onOpenRouter,
  onInspectWant,
}: OrderbookCardProps) {
  const { t, locale } = useI18n();
  const [wantCurrency, setWantCurrency] = useState<ParsedOrderbookCurrency | undefined>(
    orderbook.wantCurrency,
  );
  const [haveCurrency, setHaveCurrency] = useState<ParsedOrderbookCurrency | undefined>(
    orderbook.haveCurrency,
  );
  const [editingSide, setEditingSide] = useState<'want' | 'have' | null>(null);
  const [qtyInput, setQtyInput] = useState(() => String(defaultWantQty(orderbook)));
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

  useEffect(() => {
    setWantCurrency(orderbook.wantCurrency);
    setHaveCurrency(orderbook.haveCurrency);
    setEditingSide(null);
    setShowOcrDebug(false);
    setQtyInput(String(defaultWantQty(orderbook)));
  }, [orderbook]);

  const effectiveOrderbook = useMemo<ParsedExchangeOrderbook>(() => {
    const next: ParsedExchangeOrderbook = {
      ...orderbook,
    };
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
    const cleaned = qtyInput.replace(/[^\d]/g, '');
    const n = Number.parseInt(cleaned, 10);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }, [qtyInput]);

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
        wantQty: parsedWantQty,
        ...(hourlySpreadPct !== undefined ? { hourlySpreadPct } : {}),
        ...(referenceHavePerWant !== undefined ? { referenceHavePerWant } : {}),
        ...(wantUnitExalted !== undefined ? { wantUnitExalted } : {}),
        locale,
      }),
    [effectiveOrderbook, hourlySpreadPct, locale, parsedWantQty, referenceHavePerWant, wantUnitExalted],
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
  const haveShortLabel = formatShortCurrencyLabel(haveCurrency);

  const spreadBadgeClass =
    analysis.verdictTone === 'instant'
      ? 'obc-spread-instant'
      : analysis.verdictTone === 'limit'
        ? 'obc-spread-limit'
        : analysis.verdictTone === 'strong-limit'
          ? 'obc-spread-strong'
          : 'obc-spread-neutral';

  const instantStrat = analysis.strategies[0];
  const canOpenRouter = Boolean(wantCurrency && haveCurrency);
  const isPartialBook =
    analysis.orderbook.available.length === 0 ||
    analysis.orderbook.competing.length === 0 ||
    !wantCurrency ||
    !haveCurrency;

  return (
    <section className="obc-card" aria-label={t('obc.ariaLabel')}>
      <div className="obc-pair-bar">
        <div className="obc-pair-side">
          <span className="obc-side-label">{t('obc.iWant')}</span>
          <button
            type="button"
            className={`obc-side-btn ${!wantCurrency ? 'obc-side-missing' : ''}`}
            onClick={() => setEditingSide((prev) => (prev === 'want' ? null : 'want'))}
            title={t('obc.wantTitle')}
          >
            {wantCurrency ? (
              <>
                <CurrencyIcon currency={wantCurrency.id} staticData={staticData} size={18} reserveSlot />
                <span className="obc-side-name">{formatShortName(wantCurrency.name)}</span>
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
            title={t('obc.haveTitle')}
          >
            {haveCurrency ? (
              <>
                <CurrencyIcon currency={haveCurrency.id} staticData={staticData} size={18} reserveSlot />
                <span className="obc-side-name">{formatShortName(haveCurrency.name)}</span>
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

      <div className="obc-verdict-row">
        <span className={`obc-spread-badge mono ${spreadBadgeClass}`}>
          {analysis.spreadPct !== null
            ? t('obc.gapBadge', { spread: analysis.spreadPct.toFixed(1) })
            : t('obc.partialBadge')}
        </span>
        <span className="obc-verdict-text">{analysis.verdictLabel}</span>
      </div>

      {analysis.hourlySpreadInflatedNote && (
        <div className="obc-note-line">
          <WarningIcon size={11} />
          <span>{analysis.hourlySpreadInflatedNote}</span>
        </div>
      )}

      <div className="obc-qty-bar">
        <label className="obc-qty-label" htmlFor="obc-want-qty">
          {t('obc.wantQtyLabel')}
        </label>
        <input
          id="obc-want-qty"
          type="text"
          inputMode="numeric"
          className="obc-qty-input mono"
          value={qtyInput}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setQtyInput(e.target.value)}
        />
        <div className="obc-qty-presets">
          {[1, 10, 50, 100].map((preset) => (
            <button
              key={preset}
              type="button"
              className={`obc-qty-chip mono ${parsedWantQty === preset ? 'obc-qty-chip-active' : ''}`}
              onClick={() => setQtyInput(String(preset))}
            >
              {preset}
            </button>
          ))}
        </div>
      </div>

      <div className="obc-strat-grid">
        {analysis.strategies.map((strat) => (
          <StrategyTile
            key={strat.kind}
            strategy={strat}
            wantShort={wantShortLabel}
            haveShort={haveShortLabel}
          />
        ))}
      </div>

      <div className="obc-book-grid">
        <DepthColumn title={t('obc.colAvailable')} side="ask" entries={analysis.orderbook.available} />
        <DepthColumn title={t('obc.colCompeting')} side="bid" entries={analysis.orderbook.competing} />
      </div>

      {analysis.walls.length > 0 && (
        <div className="obc-walls-note">
          {t('obc.wallsDetected')}{' '}
          <span className="mono">
            {analysis.walls
              .map(
                (w) =>
                  `${w.side === 'available' ? t('obc.sideDirect') : t('obc.sideQueue')} ${w.label}`,
              )
              .join(' · ')}
          </span>
        </div>
      )}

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
          onClick={() => {
            if (!wantCurrency || !haveCurrency) return;
            const qty = instantStrat?.available && instantStrat.haveQty > 0 ? instantStrat.haveQty : parsedWantQty;
            onOpenRouter(haveCurrency.id, wantCurrency.id, qty);
          }}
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
            {t('obc.openCardBtn', { name: formatShortName(wantCurrency.name) })}
          </button>
        )}
      </div>
    </section>
  );
}
