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

function StrategyTile({
  strategy,
  haveShort,
}: {
  strategy: OrderbookStrategy;
  haveShort: string;
}) {
  const savingsText =
    strategy.kind === 'instant'
      ? 'Execution immediate'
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
        {strategy.isRecommended && <span className="obc-strat-badge">Conseille</span>}
      </div>
      <div className="obc-strat-sub">{strategy.subtitle}</div>
      {strategy.available ? (
        <>
          <div className="obc-strat-pair mono">
            <span>
              Je veux : <strong>{formatStockInt(strategy.wantQty)}</strong>
            </span>
            <span>
              J'ai : <strong>{formatStockInt(strategy.haveQty)}</strong>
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
          <div className="obc-strat-gold mono" title={strategy.goldNote}>
            Gold ~{formatGoldCompact(strategy.estimatedGold)}
            {strategy.kind !== 'instant' && (
              <span className="obc-gold-norefund"> (non remb.)</span>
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
          {strategy.unavailableReason ?? 'Non applicable'}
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
  const maxStock = useMemo(() => {
    const nonTail = entries.filter((e) => !e.isTailBucket);
    const base = nonTail.length > 0 ? nonTail : entries;
    return base.reduce((m, e) => (e.stock > m ? e.stock : m), 1);
  }, [entries]);

  return (
    <div className={`obc-book-col obc-book-${side}`}>
      <div className="obc-book-title">{title}</div>
      <div className="obc-book-subhead">
        <span>Ratio</span>
        <span>Stock</span>
      </div>
      {entries.length === 0 ? (
        <div className="obc-book-empty">Aucun palier visible</div>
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
                    ? `Mur de liquidite (${entry.stockSharePct?.toFixed(1) ?? '?'}% du stock visible)`
                    : entry.isTailBucket
                      ? 'Palier de queue agrege (exclu des murs)'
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
                  {entry.isWall && <span className="obc-wall-tag">Mur</span>}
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

  const referenceHavePerWant = useMemo(() => {
    if (!rates || !wantCurrency || !haveCurrency) return undefined;
    const wEx =
      wantCurrency.id === 'exalted'
        ? 1
        : wantCurrency.id === 'chaos'
          ? rates.chaosInExalted
          : wantCurrency.id === 'divine'
            ? rates.divineInExalted
            : rates.exchangeCatalog?.[wantCurrency.id]?.valueInExalted ??
              rates.ratesInExalted[wantCurrency.id];
    const hEx =
      haveCurrency.id === 'exalted'
        ? 1
        : haveCurrency.id === 'chaos'
          ? rates.chaosInExalted
          : haveCurrency.id === 'divine'
            ? rates.divineInExalted
            : rates.exchangeCatalog?.[haveCurrency.id]?.valueInExalted ??
              rates.ratesInExalted[haveCurrency.id];
    if (wEx && hEx && wEx > 0 && hEx > 0) {
      return wEx / hEx;
    }
    return undefined;
  }, [haveCurrency, rates, wantCurrency]);

  const analysis = useMemo(
    () =>
      analyzeLiveOrderbook(effectiveOrderbook, {
        wantQty: parsedWantQty,
        ...(hourlySpreadPct !== undefined ? { hourlySpreadPct } : {}),
        ...(referenceHavePerWant !== undefined ? { referenceHavePerWant } : {}),
      }),
    [effectiveOrderbook, hourlySpreadPct, parsedWantQty, referenceHavePerWant],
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

  const haveShortLabel = haveCurrency
    ? haveCurrency.id === 'exalted'
      ? 'ex'
      : haveCurrency.id === 'chaos'
        ? 'chaos'
        : haveCurrency.id === 'divine'
          ? 'div'
          : formatShortName(haveCurrency.name)
    : 'u';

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
    <section className="obc-card" aria-label="Carnet d'ordres live PoE2">
      <div className="obc-pair-bar">
        <div className="obc-pair-side">
          <span className="obc-side-label">Je veux</span>
          <button
            type="button"
            className={`obc-side-btn ${!wantCurrency ? 'obc-side-missing' : ''}`}
            onClick={() => setEditingSide((prev) => (prev === 'want' ? null : 'want'))}
            title="Cliquer pour choisir ou corriger la currency I WANT"
          >
            {wantCurrency ? (
              <>
                <CurrencyIcon currency={wantCurrency.id} staticData={staticData} size={18} reserveSlot />
                <span className="obc-side-name">{formatShortName(wantCurrency.name)}</span>
              </>
            ) : (
              <span className="obc-side-placeholder">Choisir...</span>
            )}
          </button>
        </div>

        <div className="obc-pair-arrow" aria-hidden="true">
          <SwapIcon size={12} />
        </div>

        <div className="obc-pair-side">
          <span className="obc-side-label">J'ai</span>
          <button
            type="button"
            className={`obc-side-btn ${!haveCurrency ? 'obc-side-missing' : ''}`}
            onClick={() => setEditingSide((prev) => (prev === 'have' ? null : 'have'))}
            title="Cliquer pour choisir ou corriger la currency I HAVE"
          >
            {haveCurrency ? (
              <>
                <CurrencyIcon currency={haveCurrency.id} staticData={staticData} size={18} reserveSlot />
                <span className="obc-side-name">{formatShortName(haveCurrency.name)}</span>
              </>
            ) : (
              <span className="obc-side-placeholder">Choisir...</span>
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
                ? 'Selectionner la currency I WANT...'
                : 'Selectionner la currency I HAVE...'
            }
            onSelect={(entry) => handleSelectSideCurrency(editingSide, entry)}
          />
        </div>
      )}

      <div className="obc-verdict-row">
        <span className={`obc-spread-badge mono ${spreadBadgeClass}`}>
          {analysis.spreadPct !== null ? `Écart ${analysis.spreadPct.toFixed(1)}%` : 'Partiel'}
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
          Qte voulue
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
          <StrategyTile key={strat.kind} strategy={strat} haveShort={haveShortLabel} />
        ))}
      </div>

      <div className="obc-book-grid">
        <DepthColumn title="AVAILABLE (Achat direct)" side="ask" entries={analysis.orderbook.available} />
        <DepthColumn title="COMPETING (En attente)" side="bid" entries={analysis.orderbook.competing} />
      </div>

      {analysis.walls.length > 0 && (
        <div className="obc-walls-note">
          Murs détectés :{' '}
          <span className="mono">
            {analysis.walls.map((w) => `${w.side === 'available' ? 'Direct' : 'File'} ${w.label}`).join(' · ')}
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
              {showOcrDebug ? 'Masquer Details OCR' : `Details OCR (${ocrDebug.lines.length} segments)`}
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
                title="Copier les segments OCR avec coordonnees et dimensions de capture"
              >
                {copiedOcrFlash ? <CheckIcon size={10} /> : <CopyIcon size={10} />}
                <span>{copiedOcrFlash ? 'Copie' : 'Copier'}</span>
              </button>
            )}
          </div>
          {showOcrDebug && (
            <pre className="obc-debug-box mono">
              {formattedOcrDebugText || '(vide)'}
            </pre>
          )}
        </div>
      )}

      <div className="obc-footer-actions">
        <button
          type="button"
          className="obc-action-btn obc-action-primary"
          disabled={!canOpenRouter}
          title={
            canOpenRouter
              ? 'Vérifier si un échange indirect bat les offres live'
              : 'Sélectionnez les deux currencies ci-dessus'
          }
          onClick={() => {
            if (!wantCurrency || !haveCurrency) return;
            const qty = instantStrat?.available && instantStrat.haveQty > 0 ? instantStrat.haveQty : parsedWantQty;
            onOpenRouter(haveCurrency.id, wantCurrency.id, qty);
          }}
        >
          <SwapIcon size={12} />
          <span>Comparer dans Échanges</span>
        </button>
        {wantCurrency && (
          <button
            type="button"
            className="obc-action-btn"
            onClick={() => onInspectWant(wantCurrency)}
            title={`Ouvrir la fiche ${wantCurrency.name}`}
          >
            Fiche {formatShortName(wantCurrency.name)}
          </button>
        )}
      </div>
    </section>
  );
}
