import { useState } from 'react';
import type {
  ConfidenceLabel,
  CurrencySparkline,
  DirectCurrencyEstimate,
  PriceEstimate,
  SearchLadderResult,
  TradeIndexedOption,
  TradePriceOption,
  TradeSearchStatus,
  TradeStaticCategory,
} from '@poe2-pricecheck/core';
import {
  formatAmountNumber,
  formatBestCurrencyCopyNote,
  formatCopyPriceNote,
  formatCurrencyAmount,
  formatShortCurrency,
} from '../utils/filter-state.js';
import type { ProvisionalNinjaEstimate, SearchErrorInfo } from '../services/pricecheck-service.js';
import { CurrencyIcon } from './CurrencyIcon.js';
import { CheckIcon, CopyIcon, ExternalLinkIcon, SearchIcon } from './Icons.js';

export type SearchPhase = 'idle' | 'searching' | 'fetching';

interface EstimateBannerProps {
  estimate?: PriceEstimate;
  directEstimate?: DirectCurrencyEstimate;
  searchError?: SearchErrorInfo;
  searchPhase?: SearchPhase;
  provisionalEstimate?: ProvisionalNinjaEstimate;
  searchReadyInfo?: { totalHits: number; tradeUrl: string };
  ladder: SearchLadderResult;
  staticData?: TradeStaticCategory[];
  priceOption: TradePriceOption;
  status: TradeSearchStatus;
  indexed: TradeIndexedOption;
  isDirty: boolean;
  showInlineSearch: boolean;
  isPricing: boolean;
  onChangeStatus: (value: TradeSearchStatus) => void;
  onChangeIndexed: (value: TradeIndexedOption) => void;
  onOpenSettings: () => void;
  onCopyPrice: (text: string) => void;
  onOpenTrade: (url: string) => void;
  onSearch: () => void;
  onForceTradeSearch: () => void;
  onRetry?: () => void;
}

function confidenceTone(label: ConfidenceLabel): 'high' | 'mid' | 'low' {
  if (label === 'Very High' || label === 'High') return 'high';
  if (label === 'Moderate') return 'mid';
  return 'low';
}

function priceOptionBadgeLabel(opt: TradePriceOption): string {
  switch (opt) {
    case 'exalted_divine':
      return 'Ex / Div';
    case 'exalted':
      return 'Ex uniquement';
    case 'divine':
      return 'Div uniquement';
    case 'chaos':
      return 'Chaos';
    case 'any':
      return 'Toutes devises';
    default:
      return '';
  }
}

function SparklineSvg({ sparkline }: { sparkline: CurrencySparkline }) {
  const pts = sparkline.data;
  if (pts.length < 2) {
    return null;
  }
  const width = 92;
  const height = 26;
  const padY = 3;
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 1;

  const coords = pts.map((val, idx) => {
    const x = (idx / (pts.length - 1)) * width;
    const y = height - padY - ((val - min) / span) * (height - padY * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const isUp = sparkline.totalChange >= 0;
  const stroke = isUp ? '#6bc477' : '#e06464';
  const fill = isUp ? 'rgba(107, 196, 119, 0.14)' : 'rgba(224, 100, 100, 0.14)';
  const areaPoints = `0,${height} ${coords.join(' ')} ${width},${height}`;

  return (
    <svg
      className="sparkline-svg"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-label={`Tendance 7 jours : ${sparkline.totalChange >= 0 ? '+' : ''}${sparkline.totalChange.toFixed(1)}%`}
    >
      <polygon points={areaPoints} fill={fill} />
      <polyline
        points={coords.join(' ')}
        fill="none"
        stroke={stroke}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function EstimateBanner({
  estimate,
  directEstimate,
  searchError,
  searchPhase = 'idle',
  provisionalEstimate,
  searchReadyInfo,
  ladder,
  staticData,
  priceOption,
  status,
  indexed,
  isDirty,
  showInlineSearch,
  isPricing,
  onChangeStatus,
  onChangeIndexed,
  onOpenSettings,
  onCopyPrice,
  onOpenTrade,
  onSearch,
  onForceTradeSearch,
  onRetry,
}: EstimateBannerProps) {
  const [reasonsOpen, setReasonsOpen] = useState(false);
  const [copiedFlash, setCopiedFlash] = useState(false);

  const triggerCopy = (note: string) => {
    onCopyPrice(note);
    setCopiedFlash(true);
    window.setTimeout(() => setCopiedFlash(false), 1200);
  };

  // Direct currency / fragment mode (no Trade2 search quota spent)
  if (ladder.mode === 'direct-currency' && directEstimate) {
    const spark = directEstimate.sparkline;
    const deltaText =
      spark !== undefined
        ? `${spark.totalChange >= 0 ? '+' : ''}${spark.totalChange.toFixed(1)}%`
        : null;

    return (
      <section className="estimate-banner">
        {directEstimate.supported && directEstimate.unitFormatted ? (
          <div className="estimate-top-row">
            <div className="price-hero">
              <div className="price-headline">
                <span className="price-value-with-icon">
                  <span className="price-primary mono">
                    {formatAmountNumber(
                      directEstimate.unitFormatted.rawAmount,
                      directEstimate.unitFormatted.currency,
                    )}{' '}
                    {formatShortCurrency(directEstimate.unitFormatted.currency)}
                  </span>
                  <CurrencyIcon
                    currency={directEstimate.unitFormatted.currency}
                    staticData={staticData}
                    size={18}
                  />
                </span>
                <span className="price-unit-hint">/ unité</span>
                {directEstimate.stackSize > 1 && directEstimate.stackFormatted && (
                  <span className="stack-total-pill mono">
                    ×{directEstimate.stackSize} ={' '}
                    {formatAmountNumber(
                      directEstimate.stackFormatted.rawAmount,
                      directEstimate.stackFormatted.currency,
                    )}{' '}
                    {formatShortCurrency(directEstimate.stackFormatted.currency)}
                    <CurrencyIcon
                      currency={directEstimate.stackFormatted.currency}
                      staticData={staticData}
                      size={16}
                    />
                  </span>
                )}
              </div>
              {directEstimate.unitExalted !== undefined &&
                directEstimate.unitFormatted.currency !== 'exalted' && (
                  <div className="price-meta-line mono">
                    {formatAmountNumber(directEstimate.unitExalted, 'exalted')} ex / u · poe.ninja
                  </div>
                )}
            </div>

            {spark && (
              <div className="sparkline-box" title="Variation sur 7 jours (poe.ninja)">
                <SparklineSvg sparkline={spark} />
                {deltaText && (
                  <span
                    className={`delta-badge mono ${spark.totalChange >= 0 ? 'delta-up' : 'delta-down'}`}
                  >
                    {deltaText} 7j
                  </span>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="estimate-empty-msg">{directEstimate.reason}</div>
        )}

        <div className="quick-actions-row">
          {directEstimate.supported && directEstimate.unitFormatted && (
            <button
              type="button"
              className={`action-pill ${copiedFlash ? 'action-pill-ok' : ''}`}
              onClick={() => triggerCopy(formatBestCurrencyCopyNote(directEstimate.unitFormatted!))}
              title="Copier la note ~price pour le coffre"
            >
              {copiedFlash ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
              <span>{copiedFlash ? 'Copié' : 'Copier ~price'}</span>
            </button>
          )}
          <button
            type="button"
            className="action-pill action-pill-accent"
            disabled={isPricing}
            onClick={onForceTradeSearch}
            title="Interroger l'API Trade2 directement pour cette devise"
          >
            <SearchIcon size={13} />
            <span>Chercher sur Trade2</span>
          </button>
        </div>
      </section>
    );
  }

  // Standard Trade2 estimate mode
  const hasPrice = Boolean(
    estimate?.hasEstimate && estimate.low && estimate.estimated && estimate.high,
  );

  let priceBlock:
    | { mode: 'single'; text: string; currency: string }
    | { mode: 'range'; range: string; median: string; currency: string }
    | null = null;

  if (hasPrice && estimate?.low && estimate.estimated && estimate.high) {
    const lowRaw = estimate.low.rawAmount ?? estimate.low.amount;
    const estRaw = estimate.estimated.rawAmount ?? estimate.estimated.amount;
    const highRaw = estimate.high.rawAmount ?? estimate.high.amount;

    const lowShort = formatShortCurrency(estimate.low.currency);
    const highShort = formatShortCurrency(estimate.high.currency);
    const medShort = formatShortCurrency(estimate.estimated.currency);

    const lowFormatted = `${formatAmountNumber(lowRaw, estimate.low.currency)} ${lowShort}`;
    const highFormatted = `${formatAmountNumber(highRaw, estimate.high.currency)} ${highShort}`;
    const medFormatted = `${formatAmountNumber(estRaw, estimate.estimated.currency)} ${medShort}`;

    const lowEx = estimate.lowExalted ?? 0;
    const estEx = estimate.estimatedExalted ?? 0;
    const highEx = estimate.highExalted ?? 0;

    const isTight =
      lowFormatted === highFormatted ||
      (estEx > 0 && (highEx - lowEx) / estEx < 0.08);

    if (isTight) {
      priceBlock = {
        mode: 'single',
        text: `~${medFormatted}`,
        currency: estimate.estimated.currency,
      };
    } else {
      const sameUnit = estimate.low.currency === estimate.high.currency;
      const rangeStr = sameUnit
        ? `${formatAmountNumber(lowRaw, estimate.low.currency)} – ${formatAmountNumber(highRaw, estimate.high.currency)} ${highShort}`
        : `${lowFormatted} – ${highFormatted}`;
      priceBlock = {
        mode: 'range',
        range: rangeStr,
        median: medFormatted,
        currency: estimate.estimated.currency,
      };
    }
  }

  const nativeFloor = hasPrice ? estimate?.nativeFloorPrice : undefined;
  const copyNote =
    nativeFloor
      ? formatCopyPriceNote(nativeFloor.amount, nativeFloor.currency)
      : hasPrice && estimate?.estimated
        ? formatBestCurrencyCopyNote(estimate.estimated)
        : null;
  const conf = estimate?.confidence;
  const confTone = conf ? confidenceTone(conf.label) : 'low';
  const nonDefaultCurrencyLabel =
    priceOption !== 'any' ? priceOptionBadgeLabel(priceOption) : '';

  const effectiveTradeUrl = searchReadyInfo?.tradeUrl ?? ladder.tradeUrl;
  const isProgressLoading = searchPhase === 'searching' || searchPhase === 'fetching';

  return (
    <section className="estimate-banner">
      {searchError ? (
        <div className="banner-inline-error" role="alert">
          <div className="banner-inline-error-text">
            <div className="banner-title">{searchError.title}</div>
            <div className="banner-inline-error-detail">{searchError.detail}</div>
          </div>
          {onRetry && (
            <button
              type="button"
              className="action-pill action-pill-accent"
              disabled={isPricing}
              onClick={onRetry}
              title="Relancer la recherche Trade2"
            >
              <SearchIcon size={13} />
              <span>Réessayer</span>
            </button>
          )}
        </div>
      ) : isProgressLoading ? (
        <div className="estimate-top-row">
          <div className="price-hero">
            <div className="price-headline price-headline-loading" aria-live="polite">
              <span className="loading-spinner loading-spinner-sm" aria-hidden="true" />
              {provisionalEstimate ? (
                <>
                  <span className="price-primary mono">{provisionalEstimate.displayPrice}</span>
                  <span className="price-loading-hint">
                    {searchPhase === 'fetching' && searchReadyInfo
                      ? `poe.ninja · ${searchReadyInfo.totalHits} offres — chargement Trade2…`
                      : 'poe.ninja — vérification Trade2…'}
                  </span>
                </>
              ) : searchPhase === 'fetching' && searchReadyInfo ? (
                <>
                  <span className="hits-subtle hits-strong mono">
                    {searchReadyInfo.totalHits} offre{searchReadyInfo.totalHits > 1 ? 's' : ''}
                  </span>
                  <span className="price-loading-hint">Chargement des prix…</span>
                </>
              ) : (
                <span className="price-loading-hint">Recherche Trade2…</span>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="estimate-top-row">
          <div className="price-hero">
            {nativeFloor && estimate?.estimatedExalted !== undefined ? (
              <div className="price-headline">
                <span className="price-value-with-icon">
                  <span className="price-primary mono">
                    ~{formatCurrencyAmount(nativeFloor.amount, nativeFloor.currency)}
                  </span>
                  <CurrencyIcon
                    currency={nativeFloor.currency}
                    staticData={staticData}
                    size={18}
                  />
                </span>
                <span className="price-median-chip mono" title="Équivalent en Exalted Orbs">
                  ({formatCurrencyAmount(estimate.estimatedExalted, 'exalted')})
                </span>
                <span className="hits-subtle mono">{ladder.totalHits} offres</span>
              </div>
            ) : priceBlock ? (
              priceBlock.mode === 'single' ? (
                <div className="price-headline">
                  <span className="price-value-with-icon">
                    <span className="price-primary mono">{priceBlock.text}</span>
                    <CurrencyIcon
                      currency={priceBlock.currency}
                      staticData={staticData}
                      size={18}
                    />
                  </span>
                  <span className="hits-subtle mono">{ladder.totalHits} offres</span>
                </div>
              ) : (
                <div className="price-headline">
                  <span className="price-value-with-icon">
                    <span className="price-range-text mono">{priceBlock.range}</span>
                    <CurrencyIcon
                      currency={priceBlock.currency}
                      staticData={staticData}
                      size={18}
                    />
                  </span>
                  <span className="price-median-chip mono" title="Prix médian pondéré par fraîcheur">
                    méd. {priceBlock.median}
                  </span>
                  <span className="hits-subtle mono">{ladder.totalHits} offres</span>
                </div>
              )
            ) : (
              <div className="price-headline">
                <span className="price-unavailable">Aucun comparable</span>
                <span className="hits-subtle mono">{ladder.totalHits} offres</span>
              </div>
            )}

            {(ladder.fromCache || nonDefaultCurrencyLabel) && (
              <div className="banner-sub-badges">
                {ladder.fromCache && (
                  <span
                    className="subtle-meta-pill mono"
                    title="Résultat servi depuis le cache local (TTL 5 min, 0 requête Trade2)"
                  >
                    cache
                  </span>
                )}
                {nonDefaultCurrencyLabel && (
                  <button
                    type="button"
                    className="subtle-meta-pill subtle-meta-pill-btn"
                    onClick={onOpenSettings}
                    title="Filtre devise actif (modifiable dans Réglages ⚙)"
                  >
                    {nonDefaultCurrencyLabel}
                  </button>
                )}
              </div>
            )}
          </div>

          {conf && (
            <div
              className="confidence-anchor"
              onMouseEnter={() => setReasonsOpen(true)}
              onMouseLeave={() => setReasonsOpen(false)}
            >
              <button
                type="button"
                className={`conf-pill conf-${confTone}`}
                onClick={() => setReasonsOpen((prev) => !prev)}
                aria-expanded={reasonsOpen}
                title="Détails de l'indice de confiance"
              >
                <span className="conf-dot" />
                <span className="mono">{conf.score}%</span>
                {ladder.ladderStep > 1 && <span className="pass-tag">P{ladder.ladderStep}</span>}
              </button>

              {reasonsOpen && (
                <div className="conf-popover" role="tooltip">
                  <div className="conf-popover-head">
                    <strong>
                      Confiance {conf.score}/100 · {conf.label}
                    </strong>
                    <span className="pass-tag-inline">Passe {ladder.ladderStep}</span>
                  </div>
                  {ladder.relaxationReason && (
                    <div className="conf-popover-relax">Relâchement : {ladder.relaxationReason}</div>
                  )}
                  <ul className="conf-popover-list">
                    {conf.reasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="quick-actions-row">
        <div className="quick-selects">
          <select
            className="compact-select"
            value={status}
            onChange={(e) => onChangeStatus(e.target.value as TradeSearchStatus)}
            title="Statut des offres Trade2"
            aria-label="Statut"
          >
            <option value="securable">Buyout</option>
            <option value="online">Online</option>
            <option value="any">All</option>
          </select>

          <select
            className="compact-select"
            value={indexed}
            onChange={(e) => onChangeIndexed(e.target.value as TradeIndexedOption)}
            title="Âge maximum des offres"
            aria-label="Âge"
          >
            <option value="1day">1j</option>
            <option value="3days">3j</option>
            <option value="1week">7j</option>
            <option value="any">Tous</option>
          </select>
        </div>

        <div className="quick-buttons">
          {showInlineSearch && isDirty && (
            <button
              type="button"
              className="search-trigger-btn search-trigger-dirty"
              disabled={isPricing}
              onClick={onSearch}
              title="Relancer la recherche Trade2 (Entrée)"
            >
              <SearchIcon size={13} />
              <span>↵ Rechercher</span>
            </button>
          )}
          {copyNote && (
            <button
              type="button"
              className={`action-pill ${copiedFlash ? 'action-pill-ok' : ''}`}
              onClick={() => triggerCopy(copyNote)}
              title={`Copier "${copyNote}"`}
            >
              {copiedFlash ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
              <span>{copiedFlash ? 'Copié' : '~price'}</span>
            </button>
          )}
          {effectiveTradeUrl && (
            <button
              type="button"
              className="action-pill"
              onClick={() => onOpenTrade(effectiveTradeUrl)}
              title="Ouvrir cette recherche sur pathofexile.com/trade2"
            >
              <span>Trade</span>
              <ExternalLinkIcon size={12} />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
