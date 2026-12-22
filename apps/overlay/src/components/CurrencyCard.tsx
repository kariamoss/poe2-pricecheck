import { useEffect, useMemo, useState } from 'react';
import {
  computeCurrencyYield,
  type CurrencyAdvice,
  type CurrencyPairComparison,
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
  onOpenExchange?: (haveId: string, stackSize: number) => void;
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

function stripWarningGlyph(label: string): string {
  return label.replace(/[\u26A0\uFE0F]/g, '').replace(/\s{2,}/g, ' ').trim();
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

function renderDeltaCell(
  comp: CurrencyPairComparison,
  hasRealMarketComparison: boolean,
  t: (key: TranslationKey, params?: Record<string, string | number>) => string,
): { text: string; className: string } {
  if (!comp.isLiquid) {
    return { text: t('cc.deltaIlliquid'), className: 'cc-delta-illiquid' };
  }
  if (!comp.stackReachable) {
    const minStr = comp.minUnitsForOne ? formatIntSpaces(comp.minUnitsForOne) : '?';
    return { text: t('cc.deltaMinUnits', { count: minStr }), className: 'cc-delta-unreachable' };
  }
  if (!hasRealMarketComparison) {
    return { text: t('cc.deltaEquiv'), className: 'cc-delta-equiv' };
  }
  if (comp.isBest) {
    return { text: t('cc.deltaBest'), className: 'cc-delta-best' };
  }
  const rounded = Math.round(comp.deltaNetPct * 10) / 10;
  if (rounded >= 0) {
    return { text: `+${rounded.toFixed(1)}%`, className: 'cc-delta-neutral' };
  }
  return {
    text: `${rounded.toFixed(1)}%`,
    className: rounded <= -5 ? 'cc-delta-bad' : 'cc-delta-warn',
  };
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
  const { t } = useI18n();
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
    () => computeCurrencyYield(advice, parsedQty),
    [advice, parsedQty],
  );

  const catKey = CATEGORY_KEYS[advice.category];
  const categoryLabel = catKey ? t(catKey) : advice.category;
  const liquidityTone = advice.spreadAdvice.liquidity;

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

  const stackPrimaryUnit: 'divine' | 'exalted' =
    advice.stack.divine >= 1 ? 'divine' : 'exalted';
  const stackPrimaryValue =
    stackPrimaryUnit === 'divine' ? advice.stack.divine : advice.stack.exalted;

  const copyNote =
    advice.unit.divine >= 1
      ? formatCopyPriceNote(advice.unit.divine, 'divine')
      : formatCopyPriceNote(advice.unit.exalted, 'exalted');

  const handleCopy = () => {
    onCopyPrice(copyNote);
    setCopiedFlash(true);
    window.setTimeout(() => setCopiedFlash(false), 1200);
  };

  const reserveLabel = stripWarningGlyph(advice.reserveVerdict.displayLabel);
  const isCompactReserveLine =
    !advice.reserveVerdict.diverging &&
    advice.unit.exalted < 2 &&
    advice.unit.divine < 0.01;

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
            {t('cc.liqPrefix', { label: advice.spreadAdvice.liquidityLabel })}
          </span>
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

      {/* 2. Bloc Valeur unitaire + Total stack + Sparkline */}
      <div className="cc-value-block">
        <div className="cc-value-nums">
          <div className="cc-unit-row">
            <span className="cc-unit-val mono">{primaryUnitText}</span>
            <span className="cc-unit-sep">/ u</span>
            <span className="cc-unit-alt mono">{secondaryUnitText}</span>
          </div>
          <div className="cc-stack-total-row">
            <span className="cc-stack-total-label">
              {t('cc.stackLabel', { count: advice.stackSize })}
            </span>
            <span className="cc-stack-total-val mono">
              {formatCurrencyInline(stackPrimaryValue, stackPrimaryUnit)}
              <CurrencyIcon currency={stackPrimaryUnit} staticData={staticData} size={15} />
            </span>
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

      {/* 3. Verdict Réserve / Cycle de ligue (sobre sur petites currencies < 2 ex) */}
      {isCompactReserveLine ? (
        <div className="cc-reserve-sober" title={advice.reserveVerdict.priorTooltip}>
          <span className="cc-reserve-sober-label">{reserveLabel}</span>
        </div>
      ) : (
        <div
          className={`cc-reserve-box cc-reserve-${advice.reserveVerdict.tone} ${
            isDivineBenchmark ? 'cc-reserve-ref' : ''
          }`}
          title={advice.reserveVerdict.priorTooltip}
        >
          <div className="cc-reserve-badge-row">
            {advice.reserveVerdict.diverging && <WarningIcon size={13} className="cc-warn-icon" />}
            <span className="cc-reserve-title">{reserveLabel}</span>
            <span className={`cc-reserve-stage ${advice.reserveVerdict.badgeLabel ? 'cc-reserve-stage-ref' : ''}`}>
              {advice.reserveVerdict.badgeLabel ??
                (advice.reserveVerdict.stage === 'confirmed'
                  ? t('cc.stageLeague')
                  : advice.reserveVerdict.stage === 'diverging'
                    ? t('cc.stageAlert')
                    : t('cc.stagePrior'))}
            </span>
          </div>
          <div className="cc-reserve-desc">{advice.reserveVerdict.explanation}</div>
        </div>
      )}

      {/* 4. Comparateur triangle Exalt / Chaos / Divine (max 3 lignes) */}
      {advice.comparisons.length > 0 && (
        <div className="cc-compare-wrap">
          <div className="cc-compare-head">
            <span>{t('cc.colCurrency')}</span>
            <span>{t('cc.colRatio')}</span>
            <span>{advice.hasRealMarketComparison ? t('cc.colVsBest') : t('cc.colStack')}</span>
            <span>{t('cc.colGoldEst')}</span>
          </div>
          {advice.comparisons.slice(0, 3).map((comp) => {
            const delta = renderDeltaCell(comp, advice.hasRealMarketComparison, t);
            const rowTitle =
              comp.illiquidReason ??
              (!comp.stackReachable && comp.minUnitsForOne
                ? t('cc.rowStackTooSmall', {
                    stack: advice.stackSize,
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
            return (
              <div
                key={comp.currency}
                className={`cc-compare-row ${comp.isBest && advice.hasRealMarketComparison ? 'cc-compare-row-best' : ''} ${!comp.isLiquid || !comp.stackReachable ? 'cc-compare-row-dim' : ''}`}
                title={rowTitle}
              >
                <span className="cc-pair-curr">
                  <CurrencyIcon currency={comp.currency} staticData={staticData} size={14} />
                  <span>{comp.shortLabel === 'chaos' ? 'Chaos' : comp.shortLabel === 'div' ? 'Divine' : 'Exalt'}</span>
                </span>
                <span className="cc-pair-rate mono">{comp.formattedRatio}</span>
                <span className={`cc-pair-delta mono ${delta.className}`}>{delta.text}</span>
                <span className="cc-pair-gold mono">
                  {comp.stackReachable ? `~${formatGold(comp.estimatedGoldForStack)}` : '—'}
                </span>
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

      {/* 5. Calculateur rapide de quantité */}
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
          <span>{formatCurrencyInline(yieldCalc.exalted, 'exalted')}</span>
          <span className="cc-calc-sep">·</span>
          <span>{formatCurrencyInline(yieldCalc.chaos, 'chaos')}</span>
          <span className="cc-calc-sep">·</span>
          <span>{formatCurrencyInline(yieldCalc.divine, 'divine')}</span>
          {yieldCalc.recommendedGold !== null && yieldCalc.recommendedGold > 0 && parsedQty > 0 && (
            <>
              <span className="cc-calc-sep">·</span>
              <span
                className={yieldCalc.accumulateWarning ? 'cc-gold-warn' : 'cc-gold-ok'}
                title={t('cc.goldPairTitle', { curr: yieldCalc.recommendedCurrency ?? '' })}
              >
                ~{formatGold(yieldCalc.recommendedGold)}
              </span>
            </>
          )}
        </div>
      </div>

      {/* 6. Conseil Exchange (1 ligne) + actions discrètes */}
      <div className="cc-footer-row">
        <div
          className={`cc-spread-line ${spreadTone}`}
          title={advice.spreadAdvice.warning ?? sourceHint}
        >
          <span>{advice.spreadAdvice.label}</span>
          {advice.spreadAdvice.warning && (
            <WarningIcon size={12} className="cc-warn-icon-inline" />
          )}
        </div>
        <div className="cc-actions">
          {onOpenExchange && (
            <button
              type="button"
              className="cc-action-btn"
              onClick={() => onOpenExchange(advice.id, advice.stackSize)}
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
