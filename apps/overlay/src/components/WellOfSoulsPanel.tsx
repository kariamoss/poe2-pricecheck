import type { WellOfSoulsOption } from '@poe2-pricecheck/core';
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

export function WellOfSoulsPanel({
  state,
  onEstimateOption,
  onOpenTrade,
}: WellOfSoulsPanelProps) {
  if (state.scanning) {
    return (
      <div className="well-panel well-panel-loading">
        <span className="loading-spinner" />
        <span>Scan OCR Well of Souls en cours…</span>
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
      ? 'Well of Souls — 3 choix détectés'
      : `Well of Souls — ${count} choix détecté${count > 1 ? 's' : ''}`;

  return (
    <div className="well-panel" role="region" aria-label="Analyseur Well of Souls">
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
          {state.notice ?? 'Aucun mod détecté dans les boutons Well of Souls.'}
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

            return (
              <div
                key={`well-opt-${opt.index}`}
                className={`well-choice-row ${
                  opt.isRecommended ? 'well-choice-recommended' : ''
                }`}
              >
                <div className="well-choice-top">
                  <div className="well-choice-left">
                    <span
                      className={`well-rank-badge ${
                        opt.isRecommended ? 'well-rank-star' : ''
                      }`}
                      title={
                        opt.isRecommended
                          ? 'Meilleur choix recommandé selon les poids méta'
                          : `Rang #${opt.rank}`
                      }
                    >
                      {opt.isRecommended ? `★ #${opt.rank}` : `#${opt.rank}`}
                    </span>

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

                    <span className="well-mod-text" title={opt.rawText}>
                      {opt.cleanedText || opt.rawText}
                    </span>
                  </div>

                  <div className="well-choice-right">
                    {priceInfo?.status === 'loading' ? (
                      <span className="well-price-loading">
                        <span className="loading-spinner well-spinner" />
                        <span>Estimation…</span>
                      </span>
                    ) : priceInfo?.status === 'done' && !priceInfo.stale ? (
                      (() => {
                        const totalHits =
                          priceInfo.totalHits ?? priceInfo.estimate?.stats.totalHits;
                        const confidenceScore =
                          priceInfo.confidenceScore ?? priceInfo.estimate?.confidence.score;
                        const isLowReliability =
                          (totalHits !== undefined && totalHits < 5) ||
                          (confidenceScore !== undefined && confidenceScore < 45);
                        const hitsLabel =
                          totalHits !== undefined
                            ? `${totalHits} offre${totalHits > 1 ? 's' : ''}`
                            : undefined;
                        const reliabilityTitle = isLowReliability
                          ? `Fiabilité faible (${hitsLabel ?? 'peu de comparables'}${confidenceScore !== undefined ? ` · conf. ${confidenceScore}%` : ''}) — prix potentiellement gonflé`
                          : `Estimation Trade2 (${hitsLabel ?? 'comparables'}${confidenceScore !== undefined ? ` · conf. ${confidenceScore}%` : ''})`;

                        return (
                          <div className="well-price-group">
                            <div
                              className={`well-price-pill mono ${
                                isLowReliability ? 'well-price-pill-warn' : ''
                              }`}
                              title={reliabilityTitle}
                            >
                              <span className="well-price-val">{priceInfo.displayPrice}</span>
                              {priceInfo.deltaFormatted && (
                                <span className={`well-price-delta ${deltaClass}`}>
                                  {priceInfo.deltaFormatted}
                                </span>
                              )}
                              {isLowReliability ? (
                                <span className="well-price-hits well-price-hits-warn">
                                  <AlertTriangleIcon size={11} />
                                  <span>{hitsLabel ?? 'faible'}</span>
                                </span>
                              ) : (
                                hitsLabel && (
                                  <span className="well-price-hits">· {hitsLabel}</span>
                                )
                              )}
                            </div>
                            {priceInfo.tradeUrl && (
                              <button
                                type="button"
                                className="well-trade-link-btn"
                                title="Ouvrir cette recherche Trade2 dans le navigateur"
                                aria-label="Ouvrir sur Trade2"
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
                            ? `Filtres modifiés — cliquer pour ré-estimer${priceInfo.displayPrice ? ` (précédent : ${priceInfo.displayPrice})` : ''}`
                            : priceInfo?.status === 'error' && priceInfo.error
                              ? `${priceInfo.error} — Cliquer pour réessayer`
                              : 'Lancer une estimation Trade2 pour ce choix'
                        }
                        onClick={() => onEstimateOption(opt)}
                      >
                        {priceInfo?.stale ? (
                          '↻ Ré-estimer'
                        ) : priceInfo?.status === 'error' ? (
                          '↻ Réessayer'
                        ) : (
                          <>
                            <EstimateCoinIcon size={12} />
                            <span>Estimer</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                <div className="well-choice-meta-row">
                  <div className="well-deltas">
                    {Math.abs(opt.synergyDelta) >= 0.25 && (
                      <span
                        className={`well-synergy-badge ${
                          opt.synergyKind === 'conflict' ? 'well-synergy-neg' : 'well-synergy-pos'
                        }`}
                        title={`${opt.synergyReason || (opt.synergyKind === 'conflict' ? 'Hors-build' : 'Synergie')} (${opt.synergyDelta >= 0 ? '+' : ''}${opt.synergyDelta.toFixed(2)})`}
                      >
                        {opt.synergyKind === 'conflict'
                          ? `Hors-build ${opt.synergyDelta.toFixed(1)}`
                          : `Synergie +${opt.synergyDelta.toFixed(1)}`}
                      </span>
                    )}
                    {opt.statDeltas.slice(0, 3).map((d) => (
                      <span key={d.key} className="well-delta-chip mono">
                        {d.formatted}
                      </span>
                    ))}
                    {!opt.resolved && (
                      <span className="well-unmatched-chip">Non mappé Trade2</span>
                    )}
                  </div>

                  <div
                    className="well-weight-box"
                    title={`Poids méta ${opt.metaScore.toFixed(1)}${Math.abs(opt.synergyDelta) >= 0.05 ? ` · ${opt.synergyReason || 'Synergie'} (${opt.synergyDelta >= 0 ? '+' : ''}${opt.synergyDelta.toFixed(2)})` : ''} · Tags : ${opt.tags.join(', ') || 'aucun'}`}
                  >
                    <span className={`well-weight-badge well-weight-${tone} mono`}>
                      Poids {opt.metaScore.toFixed(1)}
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
