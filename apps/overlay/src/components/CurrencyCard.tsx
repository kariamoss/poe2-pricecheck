import { useEffect, useMemo, useState } from 'react';
import {
  computeCurrencyYield,
  type CoreCurrencyId,
  type CurrencyAdvice,
  type CurrencyPairEvaluationForQty,
  type CurrencyRatesSnapshot,
  type CurrencySearchEntry,
  type TradeStaticCategory,
} from '@poe2-pricecheck/core';
import { useI18n, type TranslationKey } from '../i18n/index.js';
import { formatAmountNumber, formatCopyPriceNote } from '../utils/filter-state.js';
import { CurrencyIcon } from './CurrencyIcon.js';
import { CurrencyQuickSearch } from './CurrencyQuickSearch.js';
import { BalanceIcon, CheckIcon, CopyIcon, ExternalLinkIcon, SearchIcon, WarningIcon } from './Icons.js';

interface CurrencyCardProps {
  advice: CurrencyAdvice;
  rates?: CurrencyRatesSnapshot;
  staticData?: TradeStaticCategory[];
  isPricing: boolean;
  onCopyPrice: (text: string) => void;
  onForceTradeSearch: () => void;
  onSelectCurrency?: (entry: CurrencySearchEntry) => void;
  onOpenExchange?: (haveId: string, stackSize: number, wantId?: CoreCurrencyId) => void;
}

const CATEGORY_KEYS: Record<string, TranslationKey> = {
  Currency: 'cc.catCurrency',
  Fragments: 'cc.catFragments',
  Abyss: 'cc.catAbyss',
  UncutGems: 'cc.catUncutGems',
  LineageSupportGems: 'cc.catLineageGems',
  Essences: 'cc.catEssences',
  SoulCores: 'cc.catSoulCores',
  Idols: 'cc.catIdols',
  Runes: 'cc.catRunes',
  Ritual: 'cc.catRitual',
  Expedition: 'cc.catExpedition',
  Delirium: 'cc.catDelirium',
  Breach: 'cc.catBreach',
  Verisium: 'cc.catVerisium',
  Forgemarks: 'cc.catForgemarks',
};

function formatIntSpaces(val: number): string {
  return Math.round(val)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function formatGoldCompact(gold: number): string {
  if (!Number.isFinite(gold) || gold <= 0) return '0g';
  if (gold >= 1_000_000_000) {
    const g = gold / 1_000_000_000;
    return `${g >= 100 ? Math.round(g) : g.toFixed(1)}Gg`;
  }
  if (gold >= 1_000_000) {
    const m = gold / 1_000_000;
    return `${m >= 100 ? Math.round(m) : m.toFixed(1)}Mg`;
  }
  if (gold >= 1000) {
    const k = gold / 1000;
    return `${k >= 10 ? Math.round(k) : k.toFixed(1)}kg`;
  }
  return `${Math.round(gold)}g`;
}

function formatGold(gold: number): string {
  return formatGoldCompact(gold);
}

function formatCurrencyInline(val: number, unit: 'exalted' | 'chaos' | 'divine'): string {
  if (!Number.isFinite(val) || val <= 0) return '0';
  if (unit === 'divine' && val < 1) {
    return `${val.toFixed(val < 0.1 ? 3 : 2)} div`;
  }
  if (unit === 'exalted' && val < 1) {
    return `${val.toFixed(val < 0.1 ? 3 : 2)} ex`;
  }
  if (val >= 100) {
    return `${formatIntSpaces(val)} ${unit === 'exalted' ? 'ex' : unit === 'divine' ? 'div' : 'chaos'}`;
  }
  const num = formatAmountNumber(val, unit);
  const short = unit === 'exalted' ? 'ex' : unit === 'divine' ? 'div' : 'chaos';
  return `${num} ${short}`;
}

function formatSignedDelta(val: number): string {
  const rounded = Math.round(val * 10) / 10;
  return `${rounded >= 0 ? '+' : ''}${rounded.toFixed(1)}%`;
}

function RelativeSparklineSvg({
  series,
  deltaPct,
  label,
}: {
  series: number[];
  deltaPct: number;
  label: string;
}) {
  if (series.length < 2) {
    return null;
  }
  const width = 92;
  const height = 28;
  const padY = 3;
  const min = Math.min(...series);
  const max = Math.max(...series);
  const span = max - min || 1;

  const coords = series.map((val, idx) => {
    const x = (idx / (series.length - 1)) * width;
    const y = height - padY - ((val - min) / span) * (height - padY * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const stroke = deltaPct >= 1 ? '#6bc477' : deltaPct <= -1 ? '#e06464' : '#c8a858';
  const fill =
    deltaPct >= 1
      ? 'rgba(107, 196, 119, 0.14)'
      : deltaPct <= -1
        ? 'rgba(224, 100, 100, 0.14)'
        : 'rgba(200, 168, 88, 0.12)';
  const areaPoints = `0,${height} ${coords.join(' ')} ${width},${height}`;

  return (
    <svg
      className="currency-sparkline-svg"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-label={label}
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

function shortPivotName(currency: CoreCurrencyId): string {
  return currency === 'chaos' ? 'Chaos' : currency === 'divine' ? 'Divine' : 'Exalt';
}

function formatExRef(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '0';
  if (val >= 100) return formatIntSpaces(val);
  if (val >= 10) return val.toFixed(1).replace(/\.0$/, '');
  return val.toFixed(2).replace(/\.?0+$/, '');
}

function formatSignedRatePct(val: number): string {
  const rounded = Math.round(val * 10) / 10;
  if (Math.abs(rounded) < 0.05) return '0%';
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}%`;
}

function renderDeltaCell(
  comp: CurrencyPairEvaluationForQty,
  mode: 'ggg-net' | 'gold-fallback',
  t: (key: TranslationKey, params?: Record<string, string | number>) => string,
): { text: string; className: string } {
  if (!comp.isLiquid) {
    return { text: t('cc.deltaIlliquid'), className: 'cc-delta-illiquid' };
  }
  if (!comp.stackReachable) {
    const minStr = comp.minUnitsForOne ? formatIntSpaces(comp.minUnitsForOne) : '?';
    if (comp.source === 'ggg-cdn' && Math.abs(comp.rateDiffPct) >= 0.1) {
      const pctText = formatSignedRatePct(comp.rateDiffPct);
      return {
        text: t('cc.deltaRateMin', { pct: pctText, count: minStr }),
        className: comp.rateDiffPct >= 2 ? 'cc-delta-neutral' : 'cc-delta-unreachable',
      };
    }
    if (mode === 'gold-fallback') {
      return {
        text: t('cc.deltaSameRateMin', { count: minStr }),
        className: 'cc-delta-unreachable',
      };
    }
    return { text: t('cc.deltaMinUnits', { count: minStr }), className: 'cc-delta-unreachable' };
  }
  if (comp.isBestForQty) {
    return { text: t('cc.deltaBest'), className: 'cc-delta-best' };
  }
  if (mode === 'ggg-net') {
    const rounded = Math.round(comp.rateDiffPct * 10) / 10;
    if (Math.abs(rounded) < 0.05) {
      return { text: '0%', className: 'cc-delta-equiv' };
    }
    if (rounded > 0) {
      return { text: `+${rounded.toFixed(1)}%`, className: 'cc-delta-neutral' };
    }
    return {
      text: `${rounded.toFixed(1)}%`,
      className: rounded <= -5 ? 'cc-delta-bad' : 'cc-delta-warn',
    };
  }
  if (comp.roundingLossPct >= 5) {
    return {
      text: t('cc.deltaRoundingLoss', { pct: comp.roundingLossPct.toFixed(1) }),
      className: comp.roundingLossPct >= 10 ? 'cc-delta-bad' : 'cc-delta-warn',
    };
  }
  return { text: t('cc.deltaSameRate'), className: 'cc-delta-equiv' };
}

export function CurrencyCard({
  advice,
  rates,
  staticData,
  isPricing,
  onCopyPrice,
  onForceTradeSearch,
  onSelectCurrency,
  onOpenExchange,
}: CurrencyCardProps) {
  const { t, locale } = useI18n();
  const [qtyInput, setQtyInput] = useState(String(advice.stackSize));
  const [copiedFlash, setCopiedFlash] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    setQtyInput(String(advice.stackSize));
    setSearchOpen(false);
  }, [advice.id, advice.stackSize]);

  const parsedQty = useMemo(() => {
    const cleaned = qtyInput.replace(/[^\d]/g, '');
    if (!cleaned) return 0;
    const n = Number.parseInt(cleaned, 10);
    return Number.isFinite(n) && n >= 0 ? Math.min(n, 999_999) : 0;
  }, [qtyInput]);

  const yieldCalc = useMemo(
    () => computeCurrencyYield(advice, parsedQty, locale),
    [advice, locale, parsedQty],
  );
  const liveRanking = yieldCalc.ranking;
  const effectiveQty = parsedQty > 0 ? parsedQty : advice.stackSize;
  const bestPairForQty = liveRanking.bestPair;

  const catKey = CATEGORY_KEYS[advice.category];
  const categoryLabel = catKey ? t(catKey) : advice.category;
  const liquidityTone = advice.spreadAdvice.liquidity;
  const localizedLiqLabel =
    liquidityTone === 'high'
      ? t('cc.liqHigh')
      : liquidityTone === 'medium'
        ? t('cc.liqMedium')
        : t('cc.liqLow');

  const isDivineBenchmark =
    advice.id === 'divine' || advice.relativeTrend.isDivineBenchmark === true;
  const hasRelativeSpark = !isDivineBenchmark && advice.relativeTrend.relativeSeries.length >= 2;
  const sparkSeries = isDivineBenchmark
    ? (advice.relativeTrend.rawSparkline?.data ?? [])
    : hasRelativeSpark
      ? advice.relativeTrend.relativeSeries
      : (advice.relativeTrend.rawSparkline?.data ?? []);
  const sparkDelta = isDivineBenchmark
    ? (advice.relativeTrend.delta7dVsEx ?? advice.relativeTrend.rawSparkline?.totalChange ?? null)
    : hasRelativeSpark
      ? (advice.relativeTrend.delta7dVsDiv ?? 0)
      : (advice.relativeTrend.rawSparkline?.totalChange ?? null);
  const sparkCaption = isDivineBenchmark
    ? t('cc.sparkCaptionEx')
    : hasRelativeSpark
      ? t('cc.sparkCaptionDiv')
      : t('cc.sparkCaptionRaw');
  const sparkTitle = isDivineBenchmark
    ? t('cc.sparkTitleEx')
    : hasRelativeSpark
      ? t('cc.sparkTitleDiv', { count: advice.relativeTrend.validPointsCount })
      : t('cc.sparkTitleRaw');

  const primaryUnitIsDivine = advice.unit.divine >= 1;
  const primaryUnitText = primaryUnitIsDivine
    ? formatCurrencyInline(advice.unit.divine, 'divine')
    : formatCurrencyInline(advice.unit.exalted, 'exalted');
  const secondaryUnitText = primaryUnitIsDivine
    ? formatCurrencyInline(advice.unit.exalted, 'exalted')
    : advice.unit.divine >= 0.25
      ? formatCurrencyInline(advice.unit.divine, 'divine')
      : formatCurrencyInline(advice.unit.chaos, 'chaos');

  const copyNote =
    advice.unit.divine >= 1
      ? formatCopyPriceNote(advice.unit.divine, 'divine')
      : formatCopyPriceNote(advice.unit.exalted, 'exalted');

  const handleCopy = () => {
    onCopyPrice(copyNote);
    setCopiedFlash(true);
    window.setTimeout(() => setCopiedFlash(false), 1200);
  };

  // Live-localized compact trend pill next to Liq. badge (replaces bulky green reserve box)
  const delta7d = advice.reserveVerdict.delta7dVsDiv;
  const trendPill = (() => {
    if (isDivineBenchmark) {
      return { text: t('cc.trendRef'), className: 'cc-trend-ref' };
    }
    if (advice.reserveVerdict.diverging) {
      return { text: t('cc.trendAlert'), className: 'cc-trend-warning' };
    }
    if (advice.reserveVerdict.stage === 'confirmed' && delta7d !== null) {
      if (delta7d >= 8) {
        return { text: t('cc.trendRising'), className: 'cc-trend-positive' };
      }
      if (delta7d <= -10) {
        return { text: t('cc.trendFalling'), className: 'cc-trend-negative' };
      }
      if (advice.reserveVerdict.tone === 'positive') {
        return { text: t('cc.trendConfirmed'), className: 'cc-trend-positive' };
      }
      return { text: t('cc.trendStable'), className: '' };
    }
    return null;
  })();
  const trendTooltip = [advice.reserveVerdict.explanation, advice.reserveVerdict.priorTooltip]
    .filter(Boolean)
    .join('\n');

  // Live-localized concise spread label (immune to stale cached core locale)
  const localizedSpreadLabel = (() => {
    const sa = advice.spreadAdvice;
    if (sa.source === 'ggg-cdn' && sa.spreadPct !== undefined) {
      if (sa.mode === 'direct') {
        return t('cc.spreadDirect');
      }
      if (sa.mode === 'limit') {
        return t('cc.spreadLimit', {
          spread: Math.round(sa.spreadPct),
          gain: Math.round(sa.suggestedGainPct ?? 0),
        });
      }
      return t('cc.spreadWide', { spread: Math.round(sa.spreadPct) });
    }
    if (sa.liquidity === 'high') {
      return t('cc.spreadDirectHighVol');
    }
    if (sa.liquidity === 'low') {
      return t('cc.spreadLowLiq');
    }
    return t('cc.spreadDirect');
  })();

  const spreadTone =
    advice.spreadAdvice.mode === 'direct'
      ? 'cc-spread-direct'
      : advice.spreadAdvice.mode === 'limit'
        ? 'cc-spread-limit'
        : 'cc-spread-wide';

  const gggDigestLoaded =
    advice.sources.gggSource === 'ggg-cdn' ||
    advice.sources.gggSource === 'cache' ||
    advice.sources.gggSource === 'stale-cache';
  const sourceHint = advice.sources.gggCdn
    ? `poe.ninja + GGG Exchange${advice.sources.digestId ? ` (#${advice.sources.digestId})` : ''}`
    : gggDigestLoaded
      ? t('cc.srcNoGggHour')
      : advice.sources.gggReason
        ? t('cc.srcNinjaOnly', { reason: advice.sources.gggReason })
        : t('cc.srcNinjaNoSpread');

  return (
    <section className="currency-card" aria-label={t('cc.ariaLabel')}>
      {/* 1. Compact meta bar */}
      <div className="cc-meta-bar">
        <div className="cc-meta-left">
          <CurrencyIcon currency={advice.id} staticData={staticData} size={18} />
          <span className="cc-cat-pill">{categoryLabel}</span>
          <span
            className={`cc-liq-badge cc-liq-${liquidityTone}`}
            title={
              advice.volumePrimaryValue !== undefined
                ? t('cc.volTitle', {
                    vol: advice.volumePrimaryValue.toFixed(1),
                    source: sourceHint,
                  })
                : sourceHint
            }
          >
            {t('cc.liqPrefix', { label: localizedLiqLabel })}
          </span>
          {trendPill && (
            <span
              className={`cc-trend-pill ${trendPill.className}`}
              title={trendTooltip}
            >
              {trendPill.text}
            </span>
          )}
        </div>
        {onSelectCurrency && (
          <button
            type="button"
            className={`cc-search-toggle ${searchOpen ? 'cc-search-toggle-active' : ''}`}
            onClick={() => setSearchOpen((prev) => !prev)}
            title={t('cc.searchToggleTitle')}
          >
            <SearchIcon size={12} />
            <span>{t('cc.searchToggle')}</span>
          </button>
        )}
      </div>

      {searchOpen && onSelectCurrency && (
        <CurrencyQuickSearch
          rates={rates}
          staticData={staticData}
          autoFocus
          onSelect={(entry) => {
            setSearchOpen(false);
            onSelectCurrency(entry);
          }}
          onClose={() => setSearchOpen(false)}
        />
      )}

      {/* 2. Unit value + Sparkline */}
      <div className="cc-value-block">
        <div className="cc-value-nums">
          <div className="cc-unit-row">
            <span className="cc-unit-val mono">{primaryUnitText}</span>
            <span className="cc-unit-sep">/ u</span>
            <span className="cc-unit-alt mono">{secondaryUnitText}</span>
          </div>
        </div>

        {sparkSeries.length >= 2 && sparkDelta !== null && (
          <div className="cc-spark-box" title={sparkTitle}>
            <RelativeSparklineSvg
              series={sparkSeries}
              deltaPct={sparkDelta}
              label={`${sparkCaption} : ${formatSignedDelta(sparkDelta)}`}
            />
            <span
              className={`cc-delta-pill mono ${
                sparkDelta >= 1 ? 'delta-up' : sparkDelta <= -1 ? 'delta-down' : 'delta-flat'
              }`}
            >
              {formatSignedDelta(sparkDelta)} {sparkCaption}
            </span>
          </div>
        )}
      </div>

      {/* 3. Triangle comparator (Exalt / Chaos / Divine) */}
      {liveRanking.comparisons.length > 0 && (
        <div className="cc-compare-wrap">
          <div className="cc-compare-head">
            <span>{t('cc.colCurrency')}</span>
            <span>{t('cc.colRatio')}</span>
            <span>{t('cc.colVsBest')}</span>
            <span>{t('cc.colGoldEst')}</span>
          </div>
          {liveRanking.comparisons.slice(0, 3).map((comp) => {
            const delta = renderDeltaCell(comp, liveRanking.mode, t);
            const isEligible = comp.isLiquid && comp.stackReachable;
            const isClickable = isEligible && Boolean(onOpenExchange);
            const baseTitle =
              comp.illiquidReason ??
              (!comp.stackReachable && comp.minUnitsForOne
                ? t('cc.rowStackTooSmall', {
                    stack: effectiveQty,
                    min: formatIntSpaces(comp.minUnitsForOne),
                    curr: comp.displayName,
                  })
                : comp.source === 'ggg-cdn' && comp.spreadPct !== undefined
                  ? t('cc.rowGggTooltip', {
                      spread: comp.spreadPct.toFixed(1),
                      vol: Math.round(comp.quoteVolume ?? 0),
                      unit: comp.shortLabel,
                    })
                  : t('cc.rowNinjaTooltip'));
            const goldDetailTitle =
              isEligible && !comp.isBestForQty && bestPairForQty && comp.goldDiffVsBest > 0
                ? comp.goldMultipleVsBest >= 2
                  ? t('cc.rowGoldMultipleTitle', {
                      mult: comp.goldMultipleVsBest.toFixed(1).replace(/\.0$/, ''),
                      best: shortPivotName(bestPairForQty.currency),
                      diff: formatGold(comp.goldDiffVsBest),
                    })
                  : t('cc.rowGoldDiffTitle', {
                      diff: formatGold(comp.goldDiffVsBest),
                      best: shortPivotName(bestPairForQty.currency),
                    })
                : null;
            const rowTitle = [baseTitle, goldDetailTitle, isClickable ? t('cc.openRowInExchange') : null]
              .filter(Boolean)
              .join(' · ');
            const refRateTitle =
              comp.currency === 'chaos'
                ? t('cc.refRateChaos', { ex: formatExRef(advice.chaosInExalted) })
                : comp.currency === 'divine'
                  ? t('cc.refRateDiv', { ex: formatExRef(advice.divineInExalted) })
                  : undefined;
            const rowClass = [
              'cc-compare-row',
              comp.isBestForQty ? 'cc-compare-row-best' : '',
              !isEligible ? 'cc-compare-row-dim' : '',
              isClickable ? 'cc-compare-row-clickable' : '',
            ]
              .filter(Boolean)
              .join(' ');
            const rowContent = (
              <>
                <span className="cc-pair-curr">
                  <CurrencyIcon currency={comp.currency} staticData={staticData} size={14} />
                  <span>{shortPivotName(comp.currency)}</span>
                </span>
                <span className="cc-pair-rate mono">
                  <span>{comp.formattedRatio}</span>
                  {comp.currency !== 'exalted' && (
                    <span className="cc-pair-ex-eq" title={refRateTitle}>
                      {t('cc.ratioExEq', { ex: formatExRef(comp.unitExEquivalent) })}
                    </span>
                  )}
                </span>
                <span className={`cc-pair-delta mono ${delta.className}`}>{delta.text}</span>
                <span className="cc-pair-gold mono">
                  {comp.stackReachable ? formatGold(comp.estimatedGoldForStack) : '—'}
                </span>
              </>
            );
            if (isClickable && onOpenExchange) {
              return (
                <button
                  key={comp.currency}
                  type="button"
                  className={rowClass}
                  title={rowTitle}
                  onClick={() => onOpenExchange(advice.id, effectiveQty, comp.currency)}
                >
                  {rowContent}
                </button>
              );
            }
            return (
              <div key={comp.currency} className={rowClass} title={rowTitle}>
                {rowContent}
              </div>
            );
          })}
          {advice.goldInefficiencyWarning && advice.goldWarningMessage && (
            <div className="cc-inline-note cc-note-amber">
              <WarningIcon size={12} />
              <span>{advice.goldWarningMessage}</span>
            </div>
          )}
          {advice.accumulateWarning && advice.accumulateMessage && (
            <div className="cc-inline-note cc-note-muted">
              <WarningIcon size={12} />
              <span>{advice.accumulateMessage}</span>
            </div>
          )}
          {!advice.sources.gggCdn && (
            <div className="cc-inline-source" title={sourceHint}>
              {gggDigestLoaded ? t('cc.inlineNoGgg') : t('cc.inlineNinja')}
            </div>
          )}
        </div>
      )}

      {/* 4. Single compact quantity + stack result row */}
      <div className="cc-calc-row">
        <label className="cc-calc-label" htmlFor="cc-qty-input">
          {t('common.qty')}
        </label>
        <input
          id="cc-qty-input"
          className="cc-calc-input mono"
          type="text"
          inputMode="numeric"
          value={qtyInput}
          onChange={(e) => setQtyInput(e.target.value)}
          aria-label={t('cc.qtyAria')}
        />
        <div className="cc-calc-outputs mono">
          {bestPairForQty && parsedQty > 0 ? (
            <>
              <span className="cc-calc-arrow">→</span>
              <span className="cc-calc-best">
                {`${formatIntSpaces(bestPairForQty.wholeQuoteUnitsForStack)} ${bestPairForQty.shortLabel}`}
              </span>
              {bestPairForQty.currency !== 'exalted' && (
                <>
                  <span className="cc-calc-sep">·</span>
                  <span>{formatCurrencyInline(yieldCalc.exalted, 'exalted')}</span>
                </>
              )}
              {bestPairForQty.currency !== 'chaos' && bestPairForQty.currency === 'exalted' && (
                <>
                  <span className="cc-calc-sep">·</span>
                  <span>{formatCurrencyInline(yieldCalc.chaos, 'chaos')}</span>
                </>
              )}
              {bestPairForQty.currency !== 'divine' && (
                <>
                  <span className="cc-calc-sep">·</span>
                  <span>{formatCurrencyInline(yieldCalc.divine, 'divine')}</span>
                </>
              )}
            </>
          ) : (
            <>
              <span>{formatCurrencyInline(yieldCalc.exalted, 'exalted')}</span>
              <span className="cc-calc-sep">·</span>
              <span>{formatCurrencyInline(yieldCalc.chaos, 'chaos')}</span>
              <span className="cc-calc-sep">·</span>
              <span>{formatCurrencyInline(yieldCalc.divine, 'divine')}</span>
            </>
          )}
          {yieldCalc.recommendedGold !== null && yieldCalc.recommendedGold > 0 && parsedQty > 0 && (
            <>
              <span className="cc-calc-sep">·</span>
              <span
                className={yieldCalc.accumulateWarning ? 'cc-gold-warn' : 'cc-gold-ok'}
                title={t('cc.goldPairTitle', { curr: yieldCalc.recommendedCurrency ?? '' })}
              >
                {formatGold(yieldCalc.recommendedGold)}
              </span>
            </>
          )}
        </div>
      </div>

      {/* 5. Footer: concise localized spread signal + actions */}
      <div className="cc-footer-row">
        <div
          className={`cc-spread-line ${spreadTone}`}
          title={advice.spreadAdvice.warning ?? sourceHint}
        >
          <span>{localizedSpreadLabel}</span>
          {advice.spreadAdvice.warning && (
            <WarningIcon size={12} className="cc-warn-icon-inline" />
          )}
        </div>
        <div className="cc-actions">
          {onOpenExchange && (
            <button
              type="button"
              className="cc-action-btn"
              onClick={() =>
                onOpenExchange(advice.id, effectiveQty, yieldCalc.bestCurrency ?? undefined)
              }
              title={t('cc.openExchangeTitle')}
            >
              <BalanceIcon size={12} />
              <span>{t('cc.openExchangeBtn')}</span>
            </button>
          )}
          <button
            type="button"
            className={`cc-action-btn ${copiedFlash ? 'cc-action-ok' : ''}`}
            onClick={handleCopy}
            title={t('cc.copyTitle', { note: copyNote })}
          >
            {copiedFlash ? <CheckIcon size={12} /> : <CopyIcon size={12} />}
            <span>{copiedFlash ? t('common.copied') : '~price'}</span>
          </button>
          <button
            type="button"
            className="cc-action-btn cc-action-trade"
            disabled={isPricing}
            onClick={onForceTradeSearch}
            title={t('cc.trade2Title')}
          >
            <span>Trade2</span>
            <ExternalLinkIcon size={11} />
          </button>
        </div>
      </div>
    </section>
  );
}
