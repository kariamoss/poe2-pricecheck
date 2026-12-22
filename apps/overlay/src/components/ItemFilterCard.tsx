import {
  computeAffixBalance,
  type AffixBalanceSummary,
  type ItemRankingResult,
  type ParsedItem,
  type TradeRarityOption,
  type WellOfSoulsOption,
} from '@poe2-pricecheck/core';
import {
  getIncludedParentLabelsMap,
  type FilterRow,
  type SelectionPresetKind,
  type TolerancePresetKind,
} from '../utils/filter-state.js';
import type { WellOfSoulsUiState } from '../utils/item-history.js';
import { useI18n, type TranslationKey } from '../i18n/index.js';
import { AlertTriangleIcon, SearchIcon, WellOrbIcon } from './Icons.js';
import { WellOfSoulsPanel } from './WellOfSoulsPanel.js';

interface ItemFilterCardProps {
  item: ParsedItem;
  ranking?: ItemRankingResult;
  affixBalance?: AffixBalanceSummary | null | undefined;
  showDetailedAffixBar?: boolean | undefined;
  rows: FilterRow[];
  activeSelection: SelectionPresetKind | null;
  activeTolerance: TolerancePresetKind | null;
  isDirty: boolean;
  isPricing: boolean;
  wellOfSouls?: WellOfSoulsUiState | null;
  onScanWellOfSouls?: () => void;
  onEstimateWellOption?: (option: WellOfSoulsOption) => void;
  onOpenWellTrade?: (url: string) => void;
  onToggleRow: (rowKey: string) => void;
  onChangeBound: (rowKey: string, field: 'min' | 'max', value: string) => void;
  onChangeRarity: (rarity: TradeRarityOption) => void;
  onApplySelection: (preset: SelectionPresetKind) => void;
  onApplyTolerance: (preset: TolerancePresetKind) => void;
  onSearch: () => void;
}

const RARITY_OPTIONS: Array<{ value: TradeRarityOption; labelKey: TranslationKey }> = [
  { value: 'nonunique', labelKey: 'filter.rarityNonUnique' },
  { value: 'any', labelKey: 'filter.rarityAny' },
  { value: 'normal', labelKey: 'filter.rarityNormal' },
  { value: 'magic', labelKey: 'filter.rarityMagic' },
  { value: 'rare', labelKey: 'filter.rarityRare' },
  { value: 'unique', labelKey: 'filter.rarityUnique' },
  { value: 'uniquefoil', labelKey: 'filter.rarityFoil' },
];

const SELECTION_PRESETS: Array<{
  id: SelectionPresetKind;
  labelKey: TranslationKey;
  titleKey: TranslationKey;
}> = [
  {
    id: 'auto',
    labelKey: 'filter.presetAuto',
    titleKey: 'filter.presetAutoTitle',
  },
];

const TOLERANCE_PRESETS: Array<{
  id: TolerancePresetKind;
  label?: string;
  labelKey?: TranslationKey;
  titleKey: TranslationKey;
}> = [
  { id: 'exact', labelKey: 'filter.presetExact', titleKey: 'filter.presetExactTitle' },
  { id: 'fuzzy5', label: '-5%', titleKey: 'filter.presetFuzzy5Title' },
  { id: 'fuzzy10', label: '-10%', titleKey: 'filter.presetFuzzy10Title' },
  { id: 'fuzzy15', label: '-15%', titleKey: 'filter.presetFuzzy15Title' },
];

export function ItemFilterCard({
  item,
  ranking,
  affixBalance: affixBalanceProp,
  showDetailedAffixBar = false,
  rows,
  activeSelection,
  activeTolerance,
  isDirty,
  isPricing,
  wellOfSouls,
  onScanWellOfSouls,
  onEstimateWellOption,
  onOpenWellTrade,
  onToggleRow,
  onChangeBound,
  onChangeRarity,
  onApplySelection,
  onApplyTolerance,
  onSearch,
}: ItemFilterCardProps) {
  const { t, locale } = useI18n();
  const propRows = rows.filter(
    (r) => r.group === 'property' || r.group === 'req' || r.group === 'type',
  );
  const pseudoRows = rows.filter((r) => r.group === 'pseudo');
  const modRows = rows.filter((r) => r.group === 'mod');
  const affixRows = rows.filter((r) => r.group === 'affix');
  const includedMap = getIncludedParentLabelsMap(rows, locale);
  const isUnrevealedDesecratedRow = (r: FilterRow): boolean =>
    r.unrevealed === true ||
    /^(?:unrevealed\s+)?desecrated\s+(?:prefix|suffix|modifier)$/i.test(r.label.trim());
  const firstUnrevealedDesecratedRowKey = modRows.find(isUnrevealedDesecratedRow)?.rowKey;

  const hasInteractiveControls = !item.isUnique && rows.some((r) => r.selectable);
  const hasModOrAffixSection =
    pseudoRows.length > 0 || modRows.length > 0 || affixRows.length > 0;
  const affixBalance =
    affixBalanceProp !== undefined
      ? affixBalanceProp
      : ranking
        ? computeAffixBalance(item, ranking.rankedMods, locale)
        : null;
  const isWellPanelActive = Boolean(wellOfSouls && (wellOfSouls.detected || wellOfSouls.scanning));
  const displayDetailedAffixBar = Boolean(
    affixBalance && (showDetailedAffixBar || isWellPanelActive),
  );

  if (propRows.length === 0 && !hasModOrAffixSection) {
    return null;
  }

  return (
    <section className="item-filter-card">
      {propRows.length > 0 && (
        <>
          <div className="props-strip">
            {propRows.map((row) => {
              if (row.id === 'type.rarity') {
                const rarityVal = (row.optionValue ?? 'nonunique') as TradeRarityOption;
                return (
                  <div
                    key={row.rowKey}
                    className={`prop-chip prop-chip-rarity ${
                      rarityVal !== 'any' ? 'prop-chip-rarity-filtered' : 'prop-chip-idle'
                    }`}
                    title={row.scoreTooltip ?? t('filter.rarityAria')}
                  >
                    <select
                      className="prop-rarity-select"
                      value={rarityVal}
                      aria-label={t('filter.rarityAria')}
                      onChange={(e) => onChangeRarity(e.target.value as TradeRarityOption)}
                    >
                      {RARITY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {t(opt.labelKey)}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              }

              const showInputs =
                row.enabled && row.selectable && (row.rawValue !== undefined || row.isMaxOnly);
              return (
                <div
                  key={row.rowKey}
                  className={`prop-chip ${row.enabled ? 'prop-chip-active' : 'prop-chip-idle'} ${
                    row.selectable ? 'prop-chip-clickable' : ''
                  }`}
                  title={row.scoreTooltip ?? row.label}
                  onClick={() => {
                    if (row.selectable) onToggleRow(row.rowKey);
                  }}
                >
                  <span className="prop-chip-name">{row.label}:</span>
                  {showInputs ? (
                    <div className="prop-chip-inputs" onClick={(e) => e.stopPropagation()}>
                      {row.isMaxOnly ? (
                        <>
                          <span className="bound-op">&lt;=</span>
                          <input
                            type="text"
                            inputMode="decimal"
                            className="bound-input"
                            value={row.max}
                            placeholder="max"
                            aria-label={`${row.label} max`}
                            onChange={(e) => onChangeBound(row.rowKey, 'max', e.target.value)}
                          />
                        </>
                      ) : (
                        <>
                          <input
                            type="text"
                            inputMode="decimal"
                            className="bound-input"
                            value={row.min}
                            placeholder="min"
                            aria-label={`${row.label} min`}
                            onChange={(e) => onChangeBound(row.rowKey, 'min', e.target.value)}
                          />
                          <input
                            type="text"
                            inputMode="decimal"
                            className={`bound-input bound-input-max ${
                              row.max.trim() === '' ? 'bound-input-max-empty' : ''
                            }`}
                            value={row.max}
                            placeholder="max"
                            aria-label={`${row.label} max`}
                            onChange={(e) => onChangeBound(row.rowKey, 'max', e.target.value)}
                          />
                        </>
                      )}
                    </div>
                  ) : (
                    <span className={`prop-chip-val ${row.id === 'type.base' ? '' : 'mono'}`}>
                      {row.displayValue}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          {hasModOrAffixSection && <div className="poe-divider" />}
        </>
      )}

      {hasModOrAffixSection && (
        <>
          {displayDetailedAffixBar && affixBalance && (
            <>
              <div className="affix-balance-bar" title={affixBalance.craftTooltip}>
                <div className="affix-balance-sides">
                  <span
                    className={`affix-balance-side ${
                      affixBalance.dominant === 'prefix' ? 'affix-balance-dominant' : ''
                    }`}
                  >
                    {t('filter.prefixes')}{' '}
                    <span className="mono">{affixBalance.prefixes.totalScore.toFixed(1)}</span>{' '}
                    <span className="affix-balance-count">
                      ({affixBalance.prefixes.used}/{affixBalance.prefixes.max})
                    </span>
                  </span>
                  <span className="affix-balance-sep" aria-hidden="true">
                    |
                  </span>
                  <span
                    className={`affix-balance-side ${
                      affixBalance.dominant === 'suffix' ? 'affix-balance-dominant' : ''
                    }`}
                  >
                    {t('filter.suffixes')}{' '}
                    <span className="mono">{affixBalance.suffixes.totalScore.toFixed(1)}</span>{' '}
                    <span className="affix-balance-count">
                      ({affixBalance.suffixes.used}/{affixBalance.suffixes.max})
                    </span>
                  </span>
                </div>
                <span className="affix-balance-note">{affixBalance.craftNote}</span>
              </div>
              <div className="poe-divider poe-divider-inset" />
            </>
          )}
          <div className="mods-list">
          {pseudoRows.map((row) => (
            <ModFilterRow
              key={row.rowKey}
              row={row}
              onToggle={onToggleRow}
              onChangeBound={onChangeBound}
            />
          ))}

          {pseudoRows.length > 0 && modRows.length > 0 && (
            <div className="poe-divider poe-divider-inset" />
          )}

          {modRows.map((row) => {
            const isAnchorDesecrated = row.rowKey === firstUnrevealedDesecratedRowKey;
            return (
              <div key={row.rowKey}>
                <ModFilterRow
                  row={row}
                  includedBadges={includedMap.get(row.rowKey)}
                  showWellScanButton={isAnchorDesecrated && Boolean(onScanWellOfSouls)}
                  wellScanning={Boolean(wellOfSouls?.scanning)}
                  {...(onScanWellOfSouls ? { onScanWellOfSouls } : {})}
                  onToggle={onToggleRow}
                  onChangeBound={onChangeBound}
                />
                {isAnchorDesecrated && wellOfSouls && onEstimateWellOption && (
                  <WellOfSoulsPanel
                    state={wellOfSouls}
                    onEstimateOption={onEstimateWellOption}
                    {...(onOpenWellTrade ? { onOpenTrade: onOpenWellTrade } : {})}
                  />
                )}
              </div>
            );
          })}

          {!firstUnrevealedDesecratedRowKey && wellOfSouls && onEstimateWellOption && (
            <WellOfSoulsPanel
              state={wellOfSouls}
              onEstimateOption={onEstimateWellOption}
              {...(onOpenWellTrade ? { onOpenTrade: onOpenWellTrade } : {})}
            />
          )}

          {affixRows.length > 0 && (pseudoRows.length > 0 || modRows.length > 0) && (
            <div className="poe-divider poe-divider-inset" />
          )}

          {affixRows.map((row) => (
            <ModFilterRow
              key={row.rowKey}
              row={row}
              onToggle={onToggleRow}
              onChangeBound={onChangeBound}
            />
          ))}
          </div>
        </>
      )}

      {hasInteractiveControls && (
        <>
          <div className="poe-divider" />
          <div className="filter-toolbar">
            <div className="filter-toolbar-groups">
              <div className="preset-group" role="group" aria-label={t('filter.selectionGroupAria')}>
                {SELECTION_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`preset-btn ${activeSelection === p.id ? 'preset-btn-active' : ''}`}
                    title={t(p.titleKey)}
                    disabled={isPricing}
                    onClick={() => onApplySelection(p.id)}
                  >
                    {t(p.labelKey)}
                  </button>
                ))}
              </div>

              <span className="toolbar-sep" aria-hidden="true" />

              <div className="preset-group" role="group" aria-label={t('filter.toleranceGroupAria')}>
                {TOLERANCE_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`preset-btn ${activeTolerance === p.id ? 'preset-btn-tolerance-active' : ''}`}
                    title={t(p.titleKey)}
                    disabled={isPricing}
                    onClick={() => onApplyTolerance(p.id)}
                  >
                    {p.labelKey ? t(p.labelKey) : p.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              className={`search-trigger-btn ${isDirty ? 'search-trigger-dirty' : ''}`}
              disabled={isPricing}
              onClick={onSearch}
              title={t('estimate.searchBtnTitle')}
            >
              <SearchIcon size={12} />
              <span>{t('estimate.searchBtn')}</span>
            </button>
          </div>
        </>
      )}
    </section>
  );
}

interface ModFilterRowProps {
  row: FilterRow;
  includedBadges?: string[] | undefined;
  showWellScanButton?: boolean;
  wellScanning?: boolean;
  onScanWellOfSouls?: () => void;
  onToggle: (rowKey: string) => void;
  onChangeBound: (rowKey: string, field: 'min' | 'max', value: string) => void;
}

function ModFilterRow({
  row,
  includedBadges,
  showWellScanButton,
  wellScanning,
  onScanWellOfSouls,
  onToggle,
  onChangeBound,
}: ModFilterRowProps) {
  const { t } = useI18n();
  const showInputs = row.enabled && row.selectable && row.rawValue !== undefined;
  const isIncluded = !row.enabled && Boolean(includedBadges && includedBadges.length > 0);
  const includedTooltip = isIncluded
    ? t('filter.includedTooltip', {
        parents: includedBadges!.map((b) => b.replace(/^(?:->|→)\s*/, '')).join(', '),
      })
    : undefined;
  const showStrongConflict =
    row.synergyKind === 'conflict' &&
    row.synergyDelta !== undefined &&
    row.synergyDelta <= -0.35;
  const conflictTooltip = showStrongConflict
    ? `${row.synergyReason || t('filter.offBuild')} (${row.synergyDelta!.toFixed(2)})`
    : undefined;

  const isUnmappedStat =
    !row.selectable &&
    row.group === 'mod' &&
    !row.unrevealed &&
    (row.scoreTooltip === 'Stat non reconnue par Trade2' ||
      row.scoreTooltip === 'Stat not recognized by Trade2');

  return (
    <div
      className={`mod-row ${
        row.enabled
          ? 'mod-row-selected'
          : isIncluded
            ? 'mod-row-included'
            : 'mod-row-unselected'
      } ${
        row.selectable ? 'mod-row-clickable' : 'mod-row-readonly'
      } ${isUnmappedStat ? 'mod-row-unmapped' : ''} ${row.section === 'fractured' ? 'mod-row-fractured' : ''} ${
        row.section === 'desecrated' ? 'mod-row-desecrated' : ''
      } ${row.section === 'implicit' || row.section === 'enchant' ? 'mod-row-implicit' : ''}`}
      title={isUnmappedStat ? t('filter.unmappedStat') : undefined}
      onClick={() => {
        if (row.selectable) onToggle(row.rowKey);
      }}
      role={row.selectable || isUnmappedStat ? 'checkbox' : undefined}
      aria-checked={row.selectable ? row.enabled : isUnmappedStat ? false : undefined}
      aria-disabled={isUnmappedStat ? true : undefined}
      tabIndex={row.selectable ? 0 : undefined}
      onKeyDown={(e) => {
        if (row.selectable && (e.key === ' ' || e.key === 'Spacebar')) {
          e.preventDefault();
          onToggle(row.rowKey);
        }
      }}
    >
      <div className="mod-row-main">
        {row.badge && (
          <span
            className={`mod-badge mod-badge-${row.badge.variant}`}
            title={row.scoreTooltip ?? row.badge.text}
          >
            {row.badge.text}
          </span>
        )}
        <span
          className="mod-row-text"
          title={
            includedTooltip
              ? `${includedTooltip}${row.scoreTooltip ? ` · ${row.scoreTooltip}` : ''}`
              : (row.scoreTooltip ?? row.label)
          }
        >
          {row.label}
        </span>
        {showStrongConflict && (
          <span
            className="mod-synergy-indicator mod-synergy-conflict"
            title={conflictTooltip}
            aria-label={conflictTooltip}
          >
            <AlertTriangleIcon size={12} />
          </span>
        )}
      </div>

      {isIncluded && (
        <div className="mod-included-badges" title={includedTooltip}>
          {includedBadges!.map((badgeText) => (
            <span key={badgeText} className="mod-included-badge">
              {badgeText}
            </span>
          ))}
        </div>
      )}

      {showWellScanButton && onScanWellOfSouls && (
        <button
          type="button"
          className="well-scan-btn"
          disabled={wellScanning}
          title={t('filter.wellScanBtnTitle')}
          onClick={(e) => {
            e.stopPropagation();
            onScanWellOfSouls();
          }}
        >
          {wellScanning ? (
            t('filter.wellScanning')
          ) : (
            <>
              <WellOrbIcon size={12} />
              <span>{t('filter.wellScanBtn')}</span>
            </>
          )}
        </button>
      )}

      {showInputs && (
        <div className="mod-row-bounds" onClick={(e) => e.stopPropagation()}>
          <input
            type="text"
            inputMode="decimal"
            className="bound-input"
            value={row.min}
            placeholder="min"
            aria-label={t('filter.minFor', { label: row.label })}
            onChange={(e) => onChangeBound(row.rowKey, 'min', e.target.value)}
          />
          <input
            type="text"
            inputMode="decimal"
            className="bound-input bound-input-max"
            value={row.max}
            placeholder="max"
            aria-label={t('filter.maxFor', { label: row.label })}
            onChange={(e) => onChangeBound(row.rowKey, 'max', e.target.value)}
          />
        </div>
      )}
    </div>
  );
}
