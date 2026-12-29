import {
  areAllWellOptionsSameAffixSlot,
  formatWellModDisplayText,
  type WellOfSoulsOption,
} from '@poe2-pricecheck/core';
import type { ReactNode } from 'react';
import { useI18n } from '../i18n/index.js';
import type { WellOfSoulsUiState } from '../utils/item-history.js';
import { AlertTriangleIcon, EstimateCoinIcon, WellOrbIcon } from './Icons.js';

interface WellOfSoulsPanelProps {
  state: WellOfSoulsUiState;
  onEstimateOption: (option: WellOfSoulsOption) => void;
  onOpenTrade?: (url: string) => void;
}

function weightBarPercent(score: number): number {
  if (!Number.isFinite(score) || score <= 0) {
    return 4;
  }
  return Math.min(100, Math.max(8, Math.round((score / 5.0) * 100)));
}

function weightTone(score: number): 'high' | 'mid' | 'low' {
  if (score >= 2.8) return 'high';
  if (score >= 1.5) return 'mid';
  return 'low';
}

const INLINE_PAREN_RANGE_RE = /(\(\s*[+-]?\d+(?:[.,]\d+)?\s*-\s*[+-]?\d+(?:[.,]\d+)?\s*\))/g;

function renderModTextWithRollRange(opt: WellOfSoulsOption): ReactNode {
  const displayText = opt.displayText || formatWellModDisplayText(opt);
  const rollRange = opt.rollRange;
  if (!rollRange || rollRange.isFixed) {
    return displayText;
  }

  const parts = displayText.split(INLINE_PAREN_RANGE_RE);
  if (parts.length <= 1) {
    return displayText;
  }

  return parts.map((part, idx) => {
    if (idx % 2 === 1) {
      return (
        <span
          key={`rr-${idx}`}
          className={`well-roll-range well-roll-range-${rollRange.quality} mono`}
        >
          {part}
        </span>
      );
    }
    return part;
  });
}

function stripLeadingTilde(value: string): string {
  return value.replace(/^~\s*/, '');
}

export function WellOfSoulsPanel({
  state,
  onEstimateOption,
  onOpenTrade,
}: WellOfSoulsPanelProps) {
  const { t } = useI18n();
  if (state.scanning) {
    return (
      <div className="well-panel well-panel-loading">
        <span className="loading-spinner" />
        <span>{t('well.scanning')}</span>
      </div>
    );
  }

  if (!state.detected && state.notice) {
    return (
      <div
        className="well-panel-notice"
        title={state.diagnosticTooltip ?? state.notice}
      >
        {state.notice}
      </div>
    );
  }

  const evalData = state.evaluation;
  if (!state.detected || !evalData) {
    return null;
  }

  const options = evalData.options;
  const count = options.length;
  const titleText =
    count === 3
      ? t('well.title3')
      : t('well.titleCount', { count });
  const showSlotBadge = !(
    evalData.allSameAffixSlot ??
    areAllWellOptionsSameAffixSlot(options, evalData.slotAffixType)
  );

  return (
    <div className="well-panel" role="region" aria-label={t('well.ariaLabel')}>
      <div className="well-panel-header">
        <span className="well-panel-title">
          <WellOrbIcon size={13} />
          <span>{titleText}</span>
        </span>
        <span className="well-panel-slot-tag mono">
          {evalData.slotAffixType === 'prefix' ? 'Prefix' : 'Suffix'}
        </span>
      </div>

      {options.length === 0 ? (
        <div className="well-panel-empty">
          {state.notice ?? t('well.emptyMods')}
        </div>
      ) : (
        <div className="well-choices-list">
          {options.map((opt) => {
            const priceInfo = state.priceEstimates[opt.index];
            const tone = weightTone(opt.metaScore);
            const barPct = weightBarPercent(opt.metaScore);
            const deltaClass =
              priceInfo?.deltaExalted !== undefined
                ? priceInfo.deltaExalted >= 0
                  ? 'well-price-delta-up'
                  : 'well-price-delta-down'
                : '';
            const showSynergy = Math.abs(opt.synergyDelta) >= 0.25;
            const showUnmapped = !opt.resolved;
            const hasMetaLeft = showSynergy || showUnmapped;

            const rollRange = opt.rollRange;
            const rollTooltip = rollRange
              ? rollRange.isFixed
                ? t('well.rollFixedTitle', { min: rollRange.min })
                : rollRange.quality === 'max'
                  ? t('well.rollMaxTitle', {
                      min: rollRange.min,
                      max: rollRange.max,
                      pct: rollRange.rollPct,
                    })
                  : rollRange.quality === 'min'
                    ? t('well.rollMinTitle', {
                        min: rollRange.min,
                        max: rollRange.max,
                        pct: rollRange.rollPct,
                      })
                    : t('well.rollPctTitle', {
                        min: rollRange.min,
                        max: rollRange.max,
                        pct: rollRange.rollPct,
                      })
              : undefined;
            const modTitle = rollTooltip ? `${rollTooltip}\n${opt.rawText}` : opt.rawText;

            return (
              <div
                key={`well-opt-${opt.index}`}
                className={`well-choice-row ${
                  opt.isRecommended ? 'well-choice-recommended' : ''
                }`}
              >
                <div className="well-choice-main">
                  <div className="well-choice-left">
                    <span
                      className={`well-rank-badge ${
                        opt.isRecommended ? 'well-rank-star' : ''
                      }`}
                      title={
                        opt.isRecommended
                          ? t('well.bestTitle')
                          : t('well.rankTitle', { rank: opt.rank })
                      }
                    >
                      {opt.isRecommended ? `★ #${opt.rank}` : `#${opt.rank}`}
                    </span>

                    {showSlotBadge && (
                      <span
                        className={`mod-badge ${
                          opt.affixType === 'prefix' ? 'mod-badge-prefix' : 'mod-badge-suffix'
                        }`}
                        title={
                          opt.tierTooltip ??
                          (opt.affixType === 'prefix' ? 'Prefix' : 'Suffix')
                        }
                      >
                        {opt.tierLabel}
                      </span>
                    )}

                    <span className="well-mod-text" title={modTitle}>
                      {renderModTextWithRollRange(opt)}
                    </span>
                  </div>

                  {hasMetaLeft && (
                    <div className="well-deltas">
                      {showSynergy && (
                        <span
                          className={`well-synergy-badge ${
                            opt.synergyKind === 'conflict'
                              ? 'well-synergy-neg'
                              : 'well-synergy-pos'
                          }`}
                          title={`${opt.synergyReason || (opt.synergyKind === 'conflict' ? t('filter.offBuild') : t('filter.synergy'))} (${opt.synergyDelta >= 0 ? '+' : ''}${opt.synergyDelta.toFixed(2)})`}
                        >
                          {opt.synergyKind === 'conflict'
                            ? `${t('filter.offBuild')} ${opt.synergyDelta.toFixed(1)}`
                            : `${t('filter.synergy')} +${opt.synergyDelta.toFixed(1)}`}
                        </span>
                      )}
                      {showUnmapped && (
                        <span className="well-unmatched-chip">{t('well.unmapped')}</span>
                      )}
                    </div>
                  )}
                </div>

                <div className="well-choice-aside">
                  <div className="well-choice-right">
                    {priceInfo?.status === 'loading' ? (
                      <span className="well-price-loading">
                        <span className="loading-spinner well-spinner" />
                        <span>{t('well.estimating')}</span>
                      </span>
                    ) : priceInfo?.status === 'done' && !priceInfo.stale ? (
                      (() => {
                        const totalHits =
                          priceInfo.totalHits ?? priceInfo.estimate?.stats.totalHits;
                        const confidenceScore =
                          priceInfo.confidenceScore ?? priceInfo.estimate?.confidence.score;
                        const hasPrice = Boolean(
                          priceInfo.estimate?.hasEstimate ||
                            priceInfo.estimate?.nativeFloorPrice,
                        );
                        const isNoComparable =
                          !hasPrice &&
                          (totalHits === 0 ||
                            /no comparable|aucun comparable/i.test(
                              priceInfo.displayPrice ?? '',
                            ));
                        const isLowReliability =
                          isNoComparable ||
                          (totalHits !== undefined && totalHits < 5) ||
                          (confidenceScore !== undefined && confidenceScore < 45);
                        const hitsLabel =
                          totalHits !== undefined
                            ? totalHits === 1
                              ? t('estimate.offerCountOne', { count: totalHits })
                              : t('estimate.offersCount', { count: totalHits })
                            : undefined;
                        const confSuffix =
                          confidenceScore !== undefined ? ` · conf. ${confidenceScore}%` : '';
                        const reliabilityTitle = isLowReliability
                          ? t('well.lowReliability', {
                              hits: hitsLabel ?? t('well.fewComparables'),
                              conf: confSuffix,
                            })
                          : t('well.reliableTitle', {
                              hits: hitsLabel ?? '',
                              conf: confSuffix,
                            });

                        return (
                          <div className="well-price-group">
                            {isNoComparable ? (
                              <div
                                className="well-price-pill well-price-pill-warn mono"
                                title={reliabilityTitle}
                              >
                                <AlertTriangleIcon size={11} />
                                <span>{t('well.noComparableShort')}</span>
                              </div>
                            ) : (
                              <div
                                className={`well-price-pill mono ${
                                  isLowReliability ? 'well-price-pill-warn' : ''
                                }`}
                                title={reliabilityTitle}
                              >
                                <span className="well-price-val">
                                  {stripLeadingTilde(priceInfo.displayPrice ?? '')}
                                </span>
                                {priceInfo.deltaFormatted && (
                                  <span className={`well-price-delta ${deltaClass}`}>
                                    {priceInfo.deltaFormatted}
                                  </span>
                                )}
                                {isLowReliability ? (
                                  <span className="well-price-hits well-price-hits-warn">
                                    <AlertTriangleIcon size={11} />
                                    <span>{hitsLabel ?? t('well.lowLabel')}</span>
                                  </span>
                                ) : (
                                  hitsLabel && (
                                    <span className="well-price-hits">· {hitsLabel}</span>
                                  )
                                )}
                              </div>
                            )}
                            {priceInfo.tradeUrl && (
                              <button
                                type="button"
                                className="well-trade-link-btn"
                                title={t('well.openTradeTitle')}
                                aria-label={t('well.openTradeAria')}
                                onClick={() => {
                                  if (onOpenTrade && priceInfo.tradeUrl) {
                                    onOpenTrade(priceInfo.tradeUrl);
                                  }
                                }}
                              >
                                ↗
                              </button>
                            )}
                          </div>
                        );
                      })()
                    ) : (
                      <button
                        type="button"
                        className={`well-estimate-btn ${
                          priceInfo?.stale ? 'well-estimate-btn-stale' : ''
                        }`}
                        title={
                          priceInfo?.stale
                            ? t('well.staleTitle', {
                                prev: priceInfo.displayPrice
                                  ? ` (${stripLeadingTilde(priceInfo.displayPrice)})`
                                  : '',
                              })
                            : priceInfo?.status === 'error' && priceInfo.error
                              ? t('well.errorRetryTitle', { error: priceInfo.error })
                              : t('well.estimateTitle')
                        }
                        onClick={() => onEstimateOption(opt)}
                      >
                        {priceInfo?.stale ? (
                          t('well.reestimate')
                        ) : priceInfo?.status === 'error' ? (
                          t('common.retry')
                        ) : (
                          <>
                            <EstimateCoinIcon size={12} />
                            <span>{t('well.estimateBtn')}</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  <div
                    className="well-weight-box"
                    title={t('well.weightTooltip', {
                      score: opt.metaScore.toFixed(1),
                      syn:
                        Math.abs(opt.synergyDelta) >= 0.05
                          ? ` · ${opt.synergyReason || t('filter.synergy')} (${opt.synergyDelta >= 0 ? '+' : ''}${opt.synergyDelta.toFixed(2)})`
                          : '',
                      tags: opt.tags.join(', ') || t('common.none'),
                    })}
                  >
                    <span className={`well-weight-badge well-weight-${tone} mono`}>
                      {t('well.weightBadge', { score: opt.metaScore.toFixed(1) })}
                    </span>
                    <span className="well-weight-bar" aria-hidden="true">
                      <span
                        className={`well-weight-fill well-weight-fill-${tone}`}
                        style={{ width: `${barPct}%` }}
                      />
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
