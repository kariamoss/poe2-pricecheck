import { useEffect, useMemo, useState } from 'react';
import {
  computeRecombinatorEv,
  type ParsedItem,
  type RecombinatorComboEvaluation,
  type RecombinatorPoolMod,
  type WellOfSoulsAggregatedStats,
} from '@poe2-pricecheck/core';
import { useI18n } from '../i18n/index.js';
import {
  pricecheckService,
  type RecombinatorComboEstimate,
} from '../services/pricecheck-service.js';
import { formatAmountNumber } from '../utils/filter-state.js';
import { isSameHistoryItem } from '../utils/item-history.js';
import {
  AlertTriangleIcon,
  CloseIcon,
  EstimateCoinIcon,
  RecombinatorIcon,
} from './Icons.js';

export interface RecombinatorItemSide {
  rawText: string;
  item: ParsedItem;
  displayName: string;
  baseType: string;
  itemLevel?: number | undefined;
  displayPrice: string;
  estimatedExalted?: number | undefined;
}

interface RecombinatorPanelProps {
  itemA: RecombinatorItemSide;
  partners: RecombinatorItemSide[];
  selectedPartnerRawText: string;
  estimatesByComboKey: Record<string, RecombinatorComboEstimate>;
  onSelectPartner: (rawText: string) => void;
  onEstimateCombo: (
    comboKey: string,
    partnerItem: ParsedItem,
    evaluation: RecombinatorComboEvaluation,
  ) => void;
  onOpenTrade: (url: string) => void;
  onClose: () => void;
}

type RecombinatorTab = 'suggestions' | 'custom';

function buildComboKey(
  itemARawText: string,
  itemBRawText: string,
  evaluation: RecombinatorComboEvaluation,
): string {
  const modIds = [...evaluation.selectedA, ...evaluation.selectedB]
    .map((m) => m.poolId)
    .sort()
    .join(',');
  return `${itemARawText.length}:${itemBRawText.length}:${modIds}`;
}

function parseChanceInput(raw: string): number | null {
  const normalized = raw.trim().replace(',', '.').replace('%', '');
  if (!normalized) return null;
  const val = Number(normalized);
  if (!Number.isFinite(val)) return null;
  return Math.min(100, Math.max(0, val));
}

function formatExValue(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 10) {
    return `${Math.round(val)} ex`;
  }
  const rounded = Math.round(val * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)} ex`;
}

function formatAggregatedHighlights(
  stats: WellOfSoulsAggregatedStats | null,
  locale: 'en' | 'fr',
): string[] {
  if (!stats) return [];
  const isFr = locale === 'fr';
  const chips: string[] = [];
  if (stats.pDPS > 0) chips.push(`pDPS ${Math.round(stats.pDPS)}`);
  if (stats.eDPS > 0) chips.push(`eDPS ${Math.round(stats.eDPS)}`);
  if (stats.pDPS === 0 && stats.eDPS === 0 && stats.DPS > 0) {
    chips.push(`DPS ${Math.round(stats.DPS)}`);
  }
  if (stats.totalLife > 0) chips.push(`${Math.round(stats.totalLife)} ${isFr ? 'Vie' : 'Life'}`);
  if (stats.totalEleRes > 0) chips.push(`${Math.round(stats.totalEleRes)}% ${isFr ? 'Rés.' : 'Res.'}`);
  if (stats.totalChaosRes > 0) chips.push(`${Math.round(stats.totalChaosRes)}% Chaos`);
  if (stats.armour > 0) chips.push(`${Math.round(stats.armour)} Ar`);
  if (stats.evasion > 0) chips.push(`${Math.round(stats.evasion)} Ev`);
  if (stats.energyShield > 0) chips.push(`${Math.round(stats.energyShield)} ES`);
  if (stats.spirit > 0) chips.push(`${Math.round(stats.spirit)} Spirit`);
  if (stats.movementSpeed > 0) chips.push(`${Math.round(stats.movementSpeed)}% ${isFr ? 'Vit.' : 'MS'}`);
  return chips.slice(0, 4);
}

interface ComboEstimateAndEvBarProps {
  comboKey: string;
  evaluation: RecombinatorComboEvaluation;
  estimate?: RecombinatorComboEstimate | undefined;
  costAEx: number;
  costBEx: number;
  chanceText: string;
  onChanceChange: (value: string) => void;
  onEstimate: () => void;
  onOpenTrade: (url: string) => void;
}

function ComboEstimateAndEvBar({
  evaluation,
  estimate,
  costAEx,
  costBEx,
  chanceText,
  onChanceChange,
  onEstimate,
  onOpenTrade,
}: ComboEstimateAndEvBarProps) {
  const { t } = useI18n();
  const totalHits = estimate?.totalHits ?? estimate?.estimate?.stats.totalHits;
  const confidenceScore = estimate?.confidenceScore ?? estimate?.estimate?.confidence.score;
  const isLowReliability =
    (totalHits !== undefined && totalHits < 5) ||
    (confidenceScore !== undefined && confidenceScore < 45);
  const hitsLabel =
    totalHits !== undefined
      ? totalHits === 1
        ? t('estimate.offerCountOne', { count: totalHits })
        : t('estimate.offersCount', { count: totalHits })
      : undefined;
  const confSuffix = confidenceScore !== undefined ? ` · conf. ${confidenceScore}%` : '';

  const estimatedEx = estimate?.estimatedExalted;
  const parsedChance = parseChanceInput(chanceText);
  const evResult =
    estimate?.status === 'done' && estimatedEx !== undefined && parsedChance !== null
      ? computeRecombinatorEv(estimatedEx, parsedChance, costAEx, costBEx)
      : null;

  return (
    <div className="recomb-action-footer">
      <div className="recomb-estimate-row">
        {estimate?.status === 'loading' ? (
          <span className="well-price-loading">
            <span className="loading-spinner well-spinner" />
            <span>{t('recomb.estimating')}</span>
          </span>
        ) : estimate?.status === 'done' ? (
          <div className="well-price-group">
            <div
              className={`well-price-pill mono ${
                isLowReliability ? 'well-price-pill-warn' : ''
              }`}
              title={
                isLowReliability
                  ? t('recomb.lowCompTitle', { hits: hitsLabel ?? '?', conf: confSuffix })
                  : t('recomb.estTitle', { hits: hitsLabel ?? '?', conf: confSuffix })
              }
            >
              <span className="well-price-val">{estimate.displayPrice}</span>
              {isLowReliability ? (
                <span className="well-price-hits well-price-hits-warn">
                  <AlertTriangleIcon size={11} />
                  <span>{hitsLabel ?? t('well.lowLabel')}</span>
                </span>
              ) : (
                hitsLabel && <span className="well-price-hits">· {hitsLabel}</span>
              )}
            </div>
            {estimate.tradeUrl && (
              <button
                type="button"
                className="well-trade-link-btn"
                title={t('recomb.openTradeTitle')}
                aria-label={t('well.openTradeAria')}
                onClick={() => onOpenTrade(estimate.tradeUrl!)}
              >
                ↗
              </button>
            )}
          </div>
        ) : (
          <button
            type="button"
            className="well-estimate-btn recomb-estimate-btn"
            disabled={!evaluation.valid}
            title={
              estimate?.status === 'error' && estimate.error
                ? t('well.errorRetryTitle', { error: estimate.error })
                : t('recomb.estimateTitle')
            }
            onClick={onEstimate}
          >
            {estimate?.status === 'error' ? (
              t('common.retry')
            ) : (
              <>
                <EstimateCoinIcon size={12} />
                <span>{t('well.estimateBtn')}</span>
              </>
            )}
          </button>
        )}

        {estimate?.status === 'done' && estimatedEx !== undefined && (
          <label className="recomb-chance-field" title={t('recomb.chanceTitle')}>
            <span className="recomb-chance-label">{t('recomb.chanceLabel')}</span>
            <input
              type="text"
              inputMode="decimal"
              className="recomb-chance-input mono"
              placeholder="35"
              value={chanceText}
              aria-label={t('recomb.chanceLabel')}
              onChange={(e) => onChanceChange(e.target.value)}
            />
          </label>
        )}
      </div>

      {evResult && (
        <div
          className={`recomb-ev-pill mono recomb-ev-${evResult.verdict}`}
          title={t('recomb.evTitle', {
            est: formatAmountNumber(evResult.estimatedEx, 'exalted'),
            pct: evResult.successChancePct,
            ev: evResult.expectedValueEx,
            cost: evResult.totalCostEx,
          })}
        >
          <span>EV ~{formatExValue(evResult.expectedValueEx)}</span>
          <span aria-hidden="true">·</span>
          <span>
            {t('recomb.evNet', {
              val: `${evResult.netProfitEx >= 0 ? '+' : ''}${formatExValue(evResult.netProfitEx)}`,
            })}
          </span>
        </div>
      )}
    </div>
  );
}

export function RecombinatorPanel({
  itemA,
  partners,
  selectedPartnerRawText,
  estimatesByComboKey,
  onSelectPartner,
  onEstimateCombo,
  onOpenTrade,
  onClose,
}: RecombinatorPanelProps) {
  const { t, locale } = useI18n();
  const [activeTab, setActiveTab] = useState<RecombinatorTab>('suggestions');
  const [chanceByKey, setChanceByKey] = useState<Record<string, string>>({});
  const [customSelAIds, setCustomSelAIds] = useState<string[]>([]);
  const [customSelBIds, setCustomSelBIds] = useState<string[]>([]);

  const distinctPartners = useMemo(
    () => partners.filter((p) => !isSameHistoryItem(p.item, itemA.item)),
    [itemA.item, partners],
  );

  const itemB = useMemo(
    () =>
      distinctPartners.find((p) => p.rawText === selectedPartnerRawText) ?? distinctPartners[0],
    [distinctPartners, selectedPartnerRawText],
  );

  const analysis = useMemo(() => {
    if (!itemB) return null;
    return pricecheckService.analyzeRecombinatorPair(itemA.item, itemB.item);
  }, [itemA.item, itemB]);

  // Reset custom selection cleanly when switching partner or base item
  useEffect(() => {
    if (!analysis) {
      setCustomSelAIds([]);
      setCustomSelBIds([]);
      return;
    }
    const topSuggestion = analysis.suggestions[0]?.evaluation;
    if (topSuggestion) {
      setCustomSelAIds(topSuggestion.selectedA.map((m) => m.poolId));
      setCustomSelBIds(topSuggestion.selectedB.map((m) => m.poolId));
    } else {
      const firstA = analysis.pools.poolA[0];
      const firstB = analysis.pools.poolB.find(
        (m) => !firstA || m.conflictKey !== firstA.conflictKey,
      );
      setCustomSelAIds(firstA ? [firstA.poolId] : []);
      setCustomSelBIds(firstB ? [firstB.poolId] : []);
    }
  }, [analysis, itemA.rawText, itemB?.rawText]);

  const customEvaluation = useMemo(() => {
    if (!itemB || !analysis) return null;
    const poolAById = new Map(analysis.pools.poolA.map((m) => [m.poolId, m]));
    const poolBById = new Map(analysis.pools.poolB.map((m) => [m.poolId, m]));
    const selA = customSelAIds
      .map((id) => poolAById.get(id))
      .filter((m): m is RecombinatorPoolMod => m !== undefined);
    const selB = customSelBIds
      .map((id) => poolBById.get(id))
      .filter((m): m is RecombinatorPoolMod => m !== undefined);
    return pricecheckService.evaluateRecombinatorSelection(itemA.item, itemB.item, selA, selB);
  }, [analysis, customSelAIds, customSelBIds, itemA.item, itemB]);

  if (!itemB || !analysis) {
    return null;
  }

  const costAEx = itemA.estimatedExalted ?? 0;
  const costBEx = itemB.estimatedExalted ?? 0;
  const hasMissingCost = itemA.estimatedExalted === undefined || itemB.estimatedExalted === undefined;

  const toggleCustomMod = (mod: RecombinatorPoolMod) => {
    if (mod.source === 'A') {
      setCustomSelAIds((prev) =>
        prev.includes(mod.poolId) ? prev.filter((id) => id !== mod.poolId) : [...prev, mod.poolId],
      );
    } else {
      setCustomSelBIds((prev) =>
        prev.includes(mod.poolId) ? prev.filter((id) => id !== mod.poolId) : [...prev, mod.poolId],
      );
    }
  };

  const selectedConflictsFromA = new Set(
    analysis.pools.poolA
      .filter((m) => customSelAIds.includes(m.poolId))
      .map((m) => m.conflictKey),
  );
  const selectedConflictsFromB = new Set(
    analysis.pools.poolB
      .filter((m) => customSelBIds.includes(m.poolId))
      .map((m) => m.conflictKey),
  );

  const customComboKey = customEvaluation
    ? buildComboKey(itemA.rawText, itemB.rawText, customEvaluation)
    : 'custom-invalid';

  return (
    <div
      className="drawer-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        className="recombinator-panel"
        role="dialog"
        aria-modal="true"
        aria-label={t('recomb.ariaLabel')}
      >
        <header className="inspector-header recomb-header">
          <div className="recomb-title-wrap">
            <span className="recomb-title">
              <RecombinatorIcon size={14} />
              <span>{t('recomb.title')}</span>
            </span>
            <span className="recomb-subtitle mono">{analysis.compatibility.itemCategory}</span>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={t('common.close')}
            title={t('common.closeEsc')}
          >
            <CloseIcon size={14} />
          </button>
        </header>

        <div className="recomb-body">
          {/* Pair Header: Item A + Item B */}
          <div className="recomb-pair-grid">
            <div className="recomb-item-card recomb-item-card-a">
              <div className="recomb-item-card-top">
                <span className="recomb-side-tag recomb-side-a">A</span>
                <span className="recomb-item-name" title={itemA.displayName}>
                  {itemA.displayName}
                </span>
              </div>
              <div className="recomb-item-meta">
                <span>
                  {itemA.baseType}
                  {itemA.itemLevel ? ` · iLvl ${itemA.itemLevel}` : ''}
                </span>
                <span className="recomb-cached-price mono">{itemA.displayPrice}</span>
              </div>
            </div>

            <div className="recomb-item-card recomb-item-card-b">
              <div className="recomb-item-card-top">
                <span className="recomb-side-tag recomb-side-b">B</span>
                {distinctPartners.length > 1 ? (
                  <select
                    className="recomb-partner-select"
                    value={itemB.rawText}
                    aria-label={t('recomb.partnerAria')}
                    onChange={(e) => onSelectPartner(e.target.value)}
                  >
                    {distinctPartners.map((p) => (
                      <option key={p.rawText} value={p.rawText}>
                        {p.displayName} ({p.displayPrice})
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="recomb-item-name" title={itemB.displayName}>
                    {itemB.displayName}
                  </span>
                )}
              </div>
              <div className="recomb-item-meta">
                <span>
                  {itemB.baseType}
                  {itemB.itemLevel ? ` · iLvl ${itemB.itemLevel}` : ''}
                </span>
                <span className="recomb-cached-price mono">{itemB.displayPrice}</span>
              </div>
            </div>
          </div>

          {hasMissingCost && <div className="recomb-info-note">{t('recomb.missingCost')}</div>}

          {analysis.compatibility.warnings.length > 0 && (
            <div className="recomb-warnings-box">
              {analysis.compatibility.warnings.map((w) => (
                <div key={w} className="recomb-warning-line">
                  <AlertTriangleIcon size={12} className="recomb-inline-icon" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Mode Tabs */}
          <div className="recomb-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'suggestions'}
              className={`recomb-tab-btn ${activeTab === 'suggestions' ? 'recomb-tab-active' : ''}`}
              onClick={() => setActiveTab('suggestions')}
            >
              {t('recomb.tabSuggestions', { count: Math.max(1, analysis.suggestions.length) })}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'custom'}
              className={`recomb-tab-btn ${activeTab === 'custom' ? 'recomb-tab-active' : ''}`}
              onClick={() => setActiveTab('custom')}
            >
              {t('recomb.tabCustom')}
            </button>
          </div>

          {activeTab === 'suggestions' && (
            <div className="recomb-suggestions-list">
              {analysis.suggestions.length === 0 ? (
                <div className="recomb-empty-msg">{t('recomb.noCombos')}</div>
              ) : (
                analysis.suggestions.map((sug) => {
                  const ev = sug.evaluation;
                  const key = buildComboKey(itemA.rawText, itemB.rawText, ev);
                  const estimate = estimatesByComboKey[key];
                  const statsChips = formatAggregatedHighlights(ev.aggregatedStats, locale);
                  const allMods = [...ev.selectedA, ...ev.selectedB];

                  return (
                    <article
                      key={sug.id}
                      className={`recomb-combo-card ${
                        sug.isRisky ? 'recomb-combo-risky' : ''
                      }`}
                    >
                      <div className="recomb-combo-head">
                        <div className="recomb-combo-badges">
                          <span
                            className={`recomb-role-badge ${
                              sug.isRisky ? 'recomb-role-risky' : ''
                            }`}
                          >
                            {sug.badge}
                          </span>
                          <span className="recomb-score-badge mono">
                            {t('recomb.scoreBadge', { score: ev.totalScore.toFixed(1) })}
                          </span>
                          {ev.synergySum > 0.05 && (
                            <span
                              className="well-synergy-badge well-synergy-pos"
                              title={ev.synergiesDetected.map((s) => s.reason).join(' · ')}
                            >
                              {t('filter.synergy')} +{ev.synergySum.toFixed(1)}
                            </span>
                          )}
                          {ev.conflictsDetected.length > 0 && (
                            <span
                              className="well-synergy-badge well-synergy-neg"
                              title={ev.conflictsDetected.map((c) => c.reason).join(' · ')}
                            >
                              {t('filter.offBuild')} {ev.synergySum.toFixed(1)}
                            </span>
                          )}
                        </div>
                        <span className="recomb-affix-count mono">
                          {ev.prefixCount}P / {ev.suffixCount}S
                        </span>
                      </div>

                      <div className="recomb-combo-mods">
                        {allMods.map((pm) => {
                          const syn = ev.modSynergiesByPoolId[pm.poolId];
                          const modTitle =
                            syn && Math.abs(syn.delta) >= 0.05 && syn.reason
                              ? `${pm.rawText} · ${syn.reason} (${syn.delta >= 0 ? '+' : ''}${syn.delta.toFixed(2)})`
                              : pm.rawText;
                          return (
                            <div key={pm.poolId} className="recomb-mod-line">
                              <span
                                className={`recomb-side-tag ${
                                  pm.source === 'A' ? 'recomb-side-a' : 'recomb-side-b'
                                }`}
                              >
                                [{pm.source}]
                              </span>
                              <span
                                className={`mod-badge ${
                                  pm.affixType === 'prefix'
                                    ? 'mod-badge-prefix'
                                    : pm.affixType === 'suffix'
                                      ? 'mod-badge-suffix'
                                      : 'mod-badge-tier'
                                }`}
                              >
                                {pm.tierLabel}
                              </span>
                              <span className="recomb-mod-text" title={modTitle}>
                                {pm.rawText}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      {statsChips.length > 0 && (
                        <div className="recomb-stats-row">
                          {statsChips.map((chip) => (
                            <span key={chip} className="well-delta-chip mono">
                              {chip}
                            </span>
                          ))}
                        </div>
                      )}

                      {ev.warnings.some((w) => /consomme|Conflit potentiel|takes .* slot|Potential conflict/i.test(w)) && (
                        <div className="recomb-combo-alerts">
                          {ev.warnings
                            .filter((w) => /consomme|Conflit potentiel|takes .* slot|Potential conflict/i.test(w))
                            .map((w) => (
                              <span key={w} className="recomb-combo-alert-line">
                                <AlertTriangleIcon size={11} className="recomb-inline-icon" />
                                <span>{w}</span>
                              </span>
                            ))}
                        </div>
                      )}

                      <ComboEstimateAndEvBar
                        comboKey={key}
                        evaluation={ev}
                        estimate={estimate}
                        costAEx={costAEx}
                        costBEx={costBEx}
                        chanceText={chanceByKey[key] ?? ''}
                        onChanceChange={(val) =>
                          setChanceByKey((prev) => ({ ...prev, [key]: val }))
                        }
                        onEstimate={() => onEstimateCombo(key, itemB.item, ev)}
                        onOpenTrade={onOpenTrade}
                      />
                    </article>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'custom' && (
            <div className="recomb-custom-view">
              <div className="recomb-custom-pools">
                {[
                  {
                    label: 'Item A',
                    source: 'A' as const,
                    pool: analysis.pools.poolA,
                    fractured: analysis.pools.fracturedA,
                    selectedIds: customSelAIds,
                    oppositeConflicts: selectedConflictsFromB,
                  },
                  {
                    label: 'Item B',
                    source: 'B' as const,
                    pool: analysis.pools.poolB,
                    fractured: analysis.pools.fracturedB,
                    selectedIds: customSelBIds,
                    oppositeConflicts: selectedConflictsFromA,
                  },
                ].map((col) => (
                  <div key={col.source} className="recomb-pool-col">
                    <div className="recomb-pool-header">
                      <span
                        className={`recomb-side-tag ${
                          col.source === 'A' ? 'recomb-side-a' : 'recomb-side-b'
                        }`}
                      >
                        {col.source}
                      </span>
                      <span className="recomb-pool-title">
                        {t('recomb.selectableMods', { count: col.pool.length })}
                      </span>
                    </div>

                    {col.fractured.map((frac) => (
                      <div
                        key={frac.id}
                        className="recomb-pool-row recomb-pool-fractured"
                        title={t('recomb.fracTitle')}
                      >
                        <span className="mod-badge mod-badge-fractured">Frac</span>
                        <span className="recomb-mod-text">{frac.rawText}</span>
                        <span className="recomb-frac-note">{t('recomb.fracNote')}</span>
                      </div>
                    ))}

                    {col.pool.length === 0 ? (
                      <div className="recomb-pool-empty">{t('recomb.noEligibleMod')}</div>
                    ) : (
                      col.pool.map((pm) => {
                        const checked = col.selectedIds.includes(pm.poolId);
                        const blockedByOpposite = !checked && col.oppositeConflicts.has(pm.conflictKey);
                        const syn = customEvaluation?.modSynergiesByPoolId[pm.poolId];
                        return (
                          <label
                            key={pm.poolId}
                            className={`recomb-pool-row ${
                              checked ? 'recomb-pool-row-selected' : ''
                            } ${blockedByOpposite ? 'recomb-pool-row-blocked' : ''}`}
                            title={
                              blockedByOpposite
                                ? t('recomb.blockedConflict')
                                : t('recomb.baseScore', { score: pm.baseScore.toFixed(1) })
                            }
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={blockedByOpposite}
                              onChange={() => toggleCustomMod(pm)}
                            />
                            <span
                              className={`mod-badge ${
                                pm.affixType === 'prefix'
                                  ? 'mod-badge-prefix'
                                  : pm.affixType === 'suffix'
                                    ? 'mod-badge-suffix'
                                    : 'mod-badge-tier'
                              }`}
                            >
                              {pm.tierLabel}
                            </span>
                            <span
                              className="recomb-mod-text"
                              title={
                                syn && Math.abs(syn.delta) >= 0.05 && syn.reason
                                  ? `${pm.rawText} · ${syn.reason} (${syn.delta >= 0 ? '+' : ''}${syn.delta.toFixed(2)})`
                                  : pm.rawText
                              }
                            >
                              {pm.rawText}
                            </span>
                            <span className="recomb-mod-score mono">{pm.baseScore.toFixed(1)}</span>
                          </label>
                        );
                      })
                    )}
                  </div>
                ))}
              </div>

              {customEvaluation && (
                <div className="recomb-custom-summary">
                  <div className="recomb-combo-head">
                    <div className="recomb-combo-badges">
                      <span
                        className={`recomb-affix-count mono ${
                          customEvaluation.prefixCount > 3 || customEvaluation.suffixCount > 3
                            ? 'recomb-count-error'
                            : ''
                        }`}
                      >
                        {customEvaluation.prefixCount}/3 P · {customEvaluation.suffixCount}/3 S
                      </span>
                      {customEvaluation.valid && (
                        <>
                          <span className="recomb-score-badge mono">
                            {t('recomb.scoreBadge', { score: customEvaluation.totalScore.toFixed(1) })}
                          </span>
                          {customEvaluation.synergySum > 0.05 && (
                            <span className="well-synergy-badge well-synergy-pos">
                              {t('filter.synergy')} +{customEvaluation.synergySum.toFixed(1)}
                            </span>
                          )}
                          {customEvaluation.conflictsDetected.length > 0 && (
                            <span className="well-synergy-badge well-synergy-neg">
                              {t('filter.offBuild')} ({customEvaluation.conflictsDetected.length})
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {!customEvaluation.valid && customEvaluation.validationErrors.length > 0 && (
                    <div className="recomb-validation-errors">
                      {customEvaluation.validationErrors.map((err) => (
                        <div key={err} className="recomb-error-line">
                          ✕ {err}
                        </div>
                      ))}
                    </div>
                  )}

                  {customEvaluation.valid && (
                    <>
                      {formatAggregatedHighlights(customEvaluation.aggregatedStats, locale).length > 0 && (
                        <div className="recomb-stats-row">
                          {formatAggregatedHighlights(customEvaluation.aggregatedStats, locale).map(
                            (chip) => (
                              <span key={chip} className="well-delta-chip mono">
                                {chip}
                              </span>
                            ),
                          )}
                        </div>
                      )}
                      {customEvaluation.warnings
                        .filter((w) => /consomme|Conflit potentiel|takes .* slot|Potential conflict/i.test(w))
                        .map((w) => (
                          <div key={w} className="recomb-combo-alert-line">
                            <AlertTriangleIcon size={11} className="recomb-inline-icon" />
                            <span>{w}</span>
                          </div>
                        ))}
                    </>
                  )}

                  <ComboEstimateAndEvBar
                    comboKey={customComboKey}
                    evaluation={customEvaluation}
                    estimate={estimatesByComboKey[customComboKey]}
                    costAEx={costAEx}
                    costBEx={costBEx}
                    chanceText={chanceByKey[customComboKey] ?? ''}
                    onChanceChange={(val) =>
                      setChanceByKey((prev) => ({ ...prev, [customComboKey]: val }))
                    }
                    onEstimate={() =>
                      onEstimateCombo(customComboKey, itemB.item, customEvaluation)
                    }
                    onOpenTrade={onOpenTrade}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
