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
import { useI18n, type TranslationKey } from '../i18n/index.js';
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

function priceOptionBadgeKey(opt: TradePriceOption): TranslationKey | null {
  switch (opt) {
    case 'exalted_divine':
      return 'estimate.priceOptExDiv';
    case 'exalted':
      return 'estimate.priceOptEx';
    case 'divine':
      return 'estimate.priceOptDiv';
    case 'chaos':
      return 'estimate.priceOptChaos';
    case 'any':
      return 'estimate.priceOptAny';
    default:
      return null;
  }
}

function SparklineSvg({ sparkline, ariaLabel }: { sparkline: CurrencySparkline; ariaLabel: string }) {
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
      aria-label={ariaLabel}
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
  const { t } = useI18n();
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
                <span className="price-unit-hint">{t('estimate.perUnit')}</span>
                {directEstimate.stackSize > 1 && directEstimate.stackFormatted && (
                  <span className="stack-total-pill mono">
                    x{directEstimate.stackSize} ={' '}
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
                    {t('estimate.perUnitEx', {
                      val: formatAmountNumber(directEstimate.unitExalted, 'exalted'),
                    })}
                  </div>
                )}
            </div>

            {spark && (
              <div className="sparkline-box" title={t('estimate.spark7dTitle')}>
                <SparklineSvg
                  sparkline={spark}
                  ariaLabel={t('estimate.spark7dAria', { delta: deltaText ?? '' })}
                />
                {deltaText && (
                  <span
                    className={`delta-badge mono ${spark.totalChange >= 0 ? 'delta-up' : 'delta-down'}`}
                  >
                    {t('estimate.spark7dTag', { delta: deltaText })}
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
              title={t('estimate.copyPriceTitle')}
            >
              {copiedFlash ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
              <span>{copiedFlash ? t('estimate.copied') : t('estimate.copyPriceBtn')}</span>
            </button>
          )}
          <button
            type="button"
            className="action-pill action-pill-accent"
            disabled={isPricing}
            onClick={onForceTradeSearch}
            title={t('estimate.searchTrade2Title')}
          >
            <SearchIcon size={13} />
            <span>{t('estimate.searchTrade2Btn')}</span>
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
  const priceOptKey = priceOption !== 'any' ? priceOptionBadgeKey(priceOption) : null;
  const nonDefaultCurrencyLabel = priceOptKey ? t(priceOptKey) : '';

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
              title={t('estimate.retryTitle')}
            >
              <SearchIcon size={13} />
              <span>{t('common.retry')}</span>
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
                      ? t('estimate.ninjaFetching', { count: searchReadyInfo.totalHits })
                      : t('estimate.ninjaChecking')}
                  </span>
                </>
              ) : searchPhase === 'fetching' && searchReadyInfo ? (
                <>
                  <span className="hits-subtle hits-strong mono">
                    {searchReadyInfo.totalHits === 1
                      ? t('estimate.offerCountOne', { count: searchReadyInfo.totalHits })
                      : t('estimate.offersCount', { count: searchReadyInfo.totalHits })}
                  </span>
                  <span className="price-loading-hint">{t('estimate.loadingPrices')}</span>
                </>
              ) : (
                <span className="price-loading-hint">{t('estimate.searchingTrade2')}</span>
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
                <span className="price-median-chip mono" title={t('estimate.exEqTitle')}>
                  ({formatCurrencyAmount(estimate.estimatedExalted, 'exalted')})
                </span>
                <span className="hits-subtle mono">
                  {t('estimate.offersCount', { count: ladder.totalHits })}
                </span>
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
                  <span className="hits-subtle mono">
                    {t('estimate.offersCount', { count: ladder.totalHits })}
                  </span>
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
                  <span className="price-median-chip mono" title={t('estimate.medianTitle')}>
                    {t('estimate.medianShort', { val: priceBlock.median })}
                  </span>
                  <span className="hits-subtle mono">
                    {t('estimate.offersCount', { count: ladder.totalHits })}
                  </span>
                </div>
              )
            ) : (
              <div className="price-headline">
                <span className="price-unavailable">{t('estimate.noComparable')}</span>
                <span className="hits-subtle mono">
                  {t('estimate.offersCount', { count: ladder.totalHits })}
                </span>
              </div>
            )}

            {(ladder.fromCache || nonDefaultCurrencyLabel) && (
              <div className="banner-sub-badges">
                {ladder.fromCache && (
                  <span
                    className="subtle-meta-pill mono"
                    title={t('estimate.cacheTitle')}
                  >
                    {t('estimate.cacheBadge')}
                  </span>
                )}
                {nonDefaultCurrencyLabel && (
                  <button
                    type="button"
                    className="subtle-meta-pill subtle-meta-pill-btn"
                    onClick={onOpenSettings}
                    title={t('estimate.currencyFilterTitle')}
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
                title={t('estimate.confTitle')}
              >
                <span className="conf-dot" />
                <span className="mono">{conf.score}%</span>
                {ladder.ladderStep > 1 && <span className="pass-tag">P{ladder.ladderStep}</span>}
              </button>

              {reasonsOpen && (
                <div className="conf-popover" role="tooltip">
                  <div className="conf-popover-head">
                    <strong>
                      {t('estimate.confHeader', { score: conf.score, label: conf.label })}
                    </strong>
                    <span className="pass-tag-inline">
                      {t('estimate.passLabel', { step: ladder.ladderStep })}
                    </span>
                  </div>
                  {ladder.relaxationReason && (
                    <div className="conf-popover-relax">
                      {t('estimate.relaxLabel', { reason: ladder.relaxationReason })}
                    </div>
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
            title={t('estimate.statusTitle')}
            aria-label={t('estimate.statusAria')}
          >
            <option value="securable">{t('estimate.statusBuyout')}</option>
            <option value="online">{t('estimate.statusOnline')}</option>
            <option value="any">{t('estimate.statusAny')}</option>
          </select>

          <select
            className="compact-select"
            value={indexed}
            onChange={(e) => onChangeIndexed(e.target.value as TradeIndexedOption)}
            title={t('estimate.ageTitle')}
            aria-label={t('estimate.ageAria')}
          >
            <option value="1day">{t('estimate.age1d')}</option>
            <option value="3days">{t('estimate.age3d')}</option>
            <option value="1week">{t('estimate.age7d')}</option>
            <option value="any">{t('estimate.ageAny')}</option>
          </select>
        </div>

        <div className="quick-buttons">
          {showInlineSearch && isDirty && (
            <button
              type="button"
              className="search-trigger-btn search-trigger-dirty"
              disabled={isPricing}
              onClick={onSearch}
              title={t('estimate.searchBtnTitle')}
            >
              <SearchIcon size={13} />
              <span>{t('estimate.searchBtn')}</span>
            </button>
          )}
          {copyNote && (
            <button
              type="button"
              className={`action-pill ${copiedFlash ? 'action-pill-ok' : ''}`}
              onClick={() => triggerCopy(copyNote)}
              title={t('estimate.copyNoteTitle', { note: copyNote })}
            >
              {copiedFlash ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
              <span>{copiedFlash ? t('estimate.copied') : '~price'}</span>
            </button>
          )}
          {effectiveTradeUrl && (
            <button
              type="button"
              className="action-pill"
              onClick={() => onOpenTrade(effectiveTradeUrl)}
              title={t('estimate.tradeBtnTitle')}
            >
              <span>{t('estimate.tradeBtn')}</span>
              <ExternalLinkIcon size={12} />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
