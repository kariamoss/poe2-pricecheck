import { useRef, useState, type WheelEvent } from 'react';
import type {
  ComparedListingMod,
  ItemRankingResult,
  ListingModComparisonResult,
  ParsedItem,
  StatSectionCategory,
  TradeStaticCategory,
} from '@poe2-pricecheck/core';
import {
  formatAgeExact,
  formatCurrencyAmount,
  type PriceGroup,
} from '../utils/filter-state.js';
import { computeListingComparison, type ComparisonStatDiff } from '../utils/item-comparison.js';
import { useI18n } from '../i18n/index.js';
import { CurrencyIcon } from './CurrencyIcon.js';
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  CopyIcon,
} from './Icons.js';

interface ListingInspectorProps {
  group: PriceGroup;
  index: number;
  currentItem?: ParsedItem;
  currentRanking?: ItemRankingResult;
  modComparison?: ListingModComparisonResult;
  staticData?: TradeStaticCategory[];
  standaloneWindow?: boolean;
  onChangeIndex: (nextIndex: number) => void;
  onCopyPrice: (note: string) => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  onClose: () => void;
}

function normalizeRaritySlug(rarity?: string): string {
  switch (rarity?.toLowerCase()) {
    case 'unique':
      return 'unique';
    case 'rare':
      return 'rare';
    case 'magic':
      return 'magic';
    case 'currency':
      return 'currency';
    case 'gem':
      return 'gem';
    default:
      return 'normal';
  }
}

function detailsRarityClass(rarity?: string): string {
  return `rarity-${normalizeRaritySlug(rarity)}`;
}

function sectionRowClass(section: StatSectionCategory): string {
  if (section === 'fractured') return 'mod-row-fractured';
  if (section === 'desecrated') return 'mod-row-desecrated';
  if (section === 'implicit' || section === 'enchant') return 'mod-row-implicit';
  return '';
}

function fallbackBadgeForSection(section: StatSectionCategory): {
  text: string;
  variant: NonNullable<ComparedListingMod['badge']>['variant'];
} | null {
  switch (section) {
    case 'implicit':
      return { text: 'Imp', variant: 'implicit' };
    case 'enchant':
      return { text: 'Ench', variant: 'enchant' };
    case 'fractured':
      return { text: 'Frac', variant: 'fractured' };
    case 'desecrated':
      return { text: 'Des', variant: 'desecrated' };
    case 'crafted':
      return { text: 'Craft', variant: 'crafted' };
    case 'rune':
      return { text: 'Rune', variant: 'rune' };
    default:
      return null;
  }
}

function buildFallbackMods(
  implicitMods: string[],
  enchantMods: string[],
  fracturedMods: string[],
  explicitMods: string[],
  desecratedMods: string[],
  craftedMods: string[],
  runeMods: string[],
): ComparedListingMod[] {
  const sections: Array<{ section: StatSectionCategory; lines: string[] }> = [
    { section: 'enchant', lines: enchantMods },
    { section: 'implicit', lines: implicitMods },
    { section: 'fractured', lines: fracturedMods },
    { section: 'explicit', lines: explicitMods },
    { section: 'desecrated', lines: desecratedMods },
    { section: 'crafted', lines: craftedMods },
    { section: 'rune', lines: runeMods },
  ];

  const rows: ComparedListingMod[] = [];
  let seq = 0;
  for (const { section, lines } of sections) {
    for (const rawText of lines) {
      rows.push({
        id: `raw:${section}:${seq++}`,
        rawText,
        section,
        badge: fallbackBadgeForSection(section),
        listingValue: null,
        referenceValue: null,
        delta: null,
        status: 'extra',
        formattedDelta: null,
        metaScore: 0,
        highValue: false,
      });
    }
  }
  return rows;
}

export function ListingInspector({
  group,
  index,
  currentItem,
  currentRanking,
  modComparison,
  staticData,
  standaloneWindow = false,
  onChangeIndex,
  onCopyPrice,
  onMouseEnter,
  onMouseLeave,
  onClose,
}: ListingInspectorProps) {
  const { t, locale } = useI18n();
  const [copied, setCopied] = useState(false);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  const safeIdx = Math.min(Math.max(0, index), Math.max(0, group.entries.length - 1));
  const entry = group.entries[safeIdx];
  if (!entry) {
    return null;
  }

  const { listing, ageHours } = entry;
  const details = listing.itemDetails;
  const summary = listing.item;
  const itemTitle =
    details?.name ||
    details?.typeLine ||
    summary?.name ||
    summary?.typeLine ||
    t('inspector.defaultItemName');
  const baseTypeLine = details?.typeLine || summary?.typeLine || '';
  const showBase = Boolean((details?.name || summary?.name) && baseTypeLine);
  const ilvl = details?.ilvl ?? summary?.ilvl;
  const ilvlDelta =
    currentItem?.itemLevel !== undefined && ilvl !== undefined
      ? ilvl - currentItem.itemLevel
      : null;
  const raritySlug = normalizeRaritySlug(details?.rarity);

  const comparison = currentItem
    ? computeListingComparison(currentItem, listing, currentRanking, locale)
    : null;

  const propsList = details?.properties ?? [];
  const qualityProp = propsList.find((p) => /^quality$/i.test(p.name));
  const parsedQualityFromProp = qualityProp?.value.match(/(\d+)/)?.[1];
  const effectiveQuality =
    details?.quality ?? (parsedQualityFromProp ? Number.parseInt(parsedQualityFromProp, 10) : 0);

  const currentCorrupted = Boolean(
    currentItem && (currentItem.states.corrupted || currentItem.states.doubleCorrupted),
  );
  const listedDoubleCorrupted = Boolean(details?.doubleCorrupted);
  const listedCorrupted = Boolean(
    details?.corrupted || details?.doubleCorrupted || summary?.corrupted,
  );
  const listedFractured = Boolean(
    details?.fractured || (details?.fracturedMods.length ?? 0) > 0,
  );
  const listedDesecrated = Boolean(
    details?.desecrated || (details?.desecratedMods.length ?? 0) > 0,
  );
  const listedMirrored = Boolean(details?.mirrored || summary?.mirrored);
  const listedUnidentified = Boolean(details?.unidentified);

  const headerBadges: Array<{
    key: string;
    label: string;
    toneClass: string;
    title?: string;
  }> = [];

  if (listedDoubleCorrupted) {
    headerBadges.push({
      key: 'corrupted',
      label: '2x Corrupted',
      toneClass: 'state-danger',
    });
  } else if (listedCorrupted) {
    headerBadges.push({
      key: 'corrupted',
      label: 'Corrupted',
      toneClass: 'state-danger',
    });
  } else if (currentCorrupted) {
    headerBadges.push({
      key: 'corrupted',
      label: 'Non-Corrupted',
      toneClass: 'state-safe',
      title: t('inspector.nonCorruptedTitle'),
    });
  }

  if (listedFractured) {
    headerBadges.push({ key: 'fractured', label: 'Fractured', toneClass: 'state-fractured' });
  }
  if (listedDesecrated) {
    headerBadges.push({ key: 'desecrated', label: 'Desecrated', toneClass: 'state-desecrated' });
  }
  if (listedMirrored) {
    headerBadges.push({ key: 'mirrored', label: 'Mirrored', toneClass: 'state-warn' });
  }
  if (listedUnidentified) {
    headerBadges.push({ key: 'unidentified', label: 'Unidentified', toneClass: 'state-warn' });
  }
  if (effectiveQuality > 0) {
    headerBadges.push({
      key: 'quality',
      label: `Q+${effectiveQuality}%`,
      toneClass: 'state-quality',
    });
  }

  const enchantMods = details?.enchantMods ?? [];
  const implicitMods =
    details && details.implicitMods.length > 0
      ? details.implicitMods
      : (summary?.implicitMods ?? []);
  const fracturedMods = details?.fracturedMods ?? [];
  const explicitMods =
    details && details.explicitMods.length > 0
      ? details.explicitMods
      : (summary?.explicitMods ?? []);
  const desecratedMods = details?.desecratedMods ?? [];
  const craftedMods = details?.craftedMods ?? [];
  const runeMods = details?.runeMods ?? [];

  const matchedMods = modComparison?.matchedMods ?? [];
  const extraMods = modComparison
    ? modComparison.extraMods
    : buildFallbackMods(
        implicitMods,
        enchantMods,
        fracturedMods,
        explicitMods,
        desecratedMods,
        craftedMods,
        runeMods,
      );
  const missingKeyMods = modComparison?.missingKeyMods ?? [];
  const hasAnyModRows = matchedMods.length > 0 || extraMods.length > 0;
  const showSeparator = matchedMods.length > 0 && extraMods.length > 0;

  // Merge open-slot diff into compact stats strip if relevant
  const openSlotDiff = comparison?.stateDiffs.find((s) => s.key === 'open_slots');
  const statChips: ComparisonStatDiff[] = [...(comparison?.statDiffs ?? [])];

  const handleCopy = () => {
    onCopyPrice(group.boNote);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1100);
  };

  const handleWheel = (e: WheelEvent<HTMLElement>) => {
    if (group.entries.length <= 1 || Math.abs(e.deltaY) < 1) {
      return;
    }
    const bodyEl = bodyRef.current;
    const targetNode = e.target as Node | null;
    if (
      !e.shiftKey &&
      bodyEl &&
      targetNode &&
      bodyEl.contains(targetNode) &&
      bodyEl.scrollHeight > bodyEl.clientHeight + 2
    ) {
      const atTop = bodyEl.scrollTop <= 1;
      const atBottom = bodyEl.scrollTop + bodyEl.clientHeight >= bodyEl.scrollHeight - 1;
      if ((e.deltaY < 0 && !atTop) || (e.deltaY > 0 && !atBottom)) {
        return;
      }
    }
    e.preventDefault();
    if (e.deltaY > 0 && safeIdx < group.entries.length - 1) {
      onChangeIndex(safeIdx + 1);
    } else if (e.deltaY < 0 && safeIdx > 0) {
      onChangeIndex(safeIdx - 1);
    }
  };

  const hasExaltedEq =
    group.priceInExalted !== null &&
    group.currency !== 'exalted' &&
    group.currency !== 'ex';

  return (
    <aside
      className={`inspector-popover-wrap ${standaloneWindow ? 'inspector-standalone-wrap' : ''}`}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onWheel={handleWheel}
      aria-label={t('inspector.ariaLabel')}
    >
      <div
        className={`inspector-panel inspector-popover-panel overlay-card poe-frame-${raritySlug}`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className={`inspector-header overlay-header poe-cartouche poe-cartouche-${raritySlug}`}>
          <div className="header-identity">
            <div className="header-title-row">
              <h1
                className={`item-title ${detailsRarityClass(details?.rarity)}`}
                title={showBase ? `${itemTitle} — ${baseTypeLine}` : itemTitle}
              >
                {itemTitle}
              </h1>
            </div>
            {(showBase || ilvl !== undefined || headerBadges.length > 0) && (
              <div className="header-sub-row">
                {(showBase || ilvl !== undefined) && (
                  <span className="item-subtitle-text">
                    {showBase ? baseTypeLine : ''}
                    {showBase && ilvl !== undefined ? ' · ' : ''}
                    {ilvl !== undefined && (
                      <>
                        iLvl {ilvl}
                        {ilvlDelta !== null && ilvlDelta !== 0 && (
                          <span
                            className={`sub-delta mono ${ilvlDelta > 0 ? 'diff-pos' : 'diff-neg'}`}
                            title={t('inspector.ilvlTitle', {
                              listed: ilvl,
                              current: currentItem?.itemLevel ?? '?',
                            })}
                          >
                            {' '}
                            ({ilvlDelta > 0 ? `+${ilvlDelta}` : ilvlDelta})
                          </span>
                        )}
                      </>
                    )}
                  </span>
                )}
                {headerBadges.map((b) => (
                  <span key={b.key} className={`state-badge ${b.toneClass}`} title={b.title}>
                    {b.label}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="header-actions">
            <button
              type="button"
              className="icon-btn icon-btn-close inspector-close-btn"
              onClick={onClose}
              title={t('inspector.closeTitle')}
              aria-label={t('inspector.closeAria')}
            >
              <CloseIcon size={14} />
            </button>
          </div>
        </header>

        <div className="inspector-body" ref={bodyRef}>
          <div className="inspector-body-content">
            <section className="estimate-banner inspector-price-banner">
              <div className="inspector-price-row">
                <div className="inspector-price-bar">
                  <CurrencyIcon currency={group.currency} staticData={staticData} size={20} />
                  <span className="price-primary inspector-price mono">{group.displayPrice}</span>
                  {hasExaltedEq && (
                    <span className="price-unit-hint mono">
                      · {formatCurrencyAmount(group.priceInExalted!, 'exalted')}
                    </span>
                  )}
                  <button
                    type="button"
                    className={`action-pill inspector-copy-pill ${copied ? 'action-pill-ok' : ''}`}
                    onClick={handleCopy}
                    title={t('market.copyBoTitle', { note: group.boNote })}
                  >
                    {copied ? <CheckIcon size={12} /> : <CopyIcon size={12} />}
                    <span>{copied ? t('common.ok') : '~b/o'}</span>
                  </button>
                </div>

                {group.entries.length > 1 && (
                  <div
                    className="pager-controls"
                    title={t('inspector.pagerTitle')}
                  >
                    <button
                      type="button"
                      className="icon-btn inspector-pager-btn"
                      disabled={safeIdx <= 0}
                      onClick={() => onChangeIndex(safeIdx - 1)}
                      title={t('inspector.prevNewer')}
                      aria-label={t('inspector.prevAria')}
                    >
                      <ChevronLeftIcon size={13} />
                    </button>
                    <span className="pager-count mono">
                      {safeIdx + 1}/{group.entries.length}
                    </span>
                    <button
                      type="button"
                      className="icon-btn inspector-pager-btn"
                      disabled={safeIdx >= group.entries.length - 1}
                      onClick={() => onChangeIndex(safeIdx + 1)}
                      title={t('inspector.nextOlder')}
                      aria-label={t('inspector.nextAria')}
                    >
                      <ChevronRightIcon size={13} />
                    </button>
                  </div>
                )}
              </div>
            </section>

            <section className="item-filter-card inspector-mirror-card">
              {(statChips.length > 0 || openSlotDiff) && (
                <>
                  <div className="props-strip inspector-stats-grid">
                    {statChips.map((d) => {
                      const showStatDelta =
                        d.tone !== 'eq' &&
                        d.deltaDisplay !== '=' &&
                        d.deltaDisplay !== '0' &&
                        d.deltaDisplay !== '+0' &&
                        d.deltaDisplay !== '0%' &&
                        d.deltaDisplay !== '0.00' &&
                        d.deltaDisplay !== '0.00%';
                      return (
                        <div key={d.key} className="prop-chip prop-chip-idle inspector-stat-chip">
                          <span className="prop-chip-name">{d.label}</span>
                          <span className="prop-chip-val mono">{d.listedDisplay}</span>
                          {showStatDelta && (
                            <span className={`prop-diff mono diff-${d.tone}`}>
                              ({d.deltaDisplay})
                            </span>
                          )}
                        </div>
                      );
                    })}
                    {openSlotDiff && (
                      <div
                        className="prop-chip prop-chip-idle inspector-stat-chip"
                        title={openSlotDiff.tooltip}
                      >
                        <span className={`prop-diff mono diff-${openSlotDiff.tone}`}>
                          {openSlotDiff.text}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="poe-divider" />
                </>
              )}

              <div className="mods-list inspector-mods-list">
                {!hasAnyModRows ? (
                  <div className="inspector-no-mods">{t('inspector.noMods')}</div>
                ) : (
                  <>
                    {matchedMods.map((mod) => (
                      <div
                        key={mod.id}
                        className={`mod-row mod-row-compared ${sectionRowClass(mod.section)}`}
                      >
                        <div className="mod-row-main">
                          {mod.badge ? (
                            <span
                              className={`mod-badge mod-badge-${mod.badge.variant}`}
                              title={mod.tierLabel ?? mod.section}
                            >
                              {mod.badge.text}
                            </span>
                          ) : (
                            <span className="mod-bullet-dot" aria-hidden="true" />
                          )}
                          <span className="mod-row-text" title={mod.rawText}>
                            {mod.rawText}
                          </span>
                        </div>
                        <span
                          className={`mod-diff-pill mod-diff-${mod.status} mono`}
                          title={
                            mod.referenceValue !== null && mod.listingValue !== null
                              ? t('inspector.modCompareTitle', {
                                  listed: mod.listingValue,
                                  current: mod.referenceValue,
                                })
                              : undefined
                          }
                        >
                          {mod.formattedDelta ?? '='}
                        </span>
                      </div>
                    ))}

                    {showSeparator && (
                      <div className="inspector-mods-separator">
                        <span>{t('inspector.otherMods')}</span>
                      </div>
                    )}

                    {extraMods.map((mod) => (
                      <div
                        key={mod.id}
                        className={`mod-row mod-row-extra ${sectionRowClass(mod.section)} ${
                          mod.highValue ? 'mod-row-extra-high' : ''
                        }`}
                      >
                        <div className="mod-row-main">
                          {mod.badge ? (
                            <span
                              className={`mod-badge mod-badge-${mod.badge.variant}`}
                              title={mod.tierLabel ?? mod.section}
                            >
                              {mod.badge.text}
                            </span>
                          ) : (
                            <span className="mod-bullet-dot" aria-hidden="true" />
                          )}
                          <span className="mod-row-text" title={mod.rawText}>
                            {mod.rawText}
                          </span>
                        </div>
                      </div>
                    ))}

                    {missingKeyMods.length > 0 && (
                      <div
                        className="inspector-missing-line"
                        title={missingKeyMods.map((m) => m.rawText).join(' · ')}
                      >
                        {t('inspector.missingMods', {
                          mods: missingKeyMods.map((m) => m.shortLabel).join(' · '),
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>
          </div>
        </div>

        <footer className="inspector-meta-footer">
          <span className="mono" title={t('inspector.ageTooltip')}>
            {t('inspector.ageLabel', { age: formatAgeExact(ageHours, locale) })}
          </span>
          <span className="inspector-seller" title={listing.accountName}>
            {t('inspector.sellerLabel')} <strong>{listing.accountName}</strong> ({listing.onlineStatus})
          </span>
        </footer>
      </div>
    </aside>
  );
}
