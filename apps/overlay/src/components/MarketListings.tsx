import { useState } from 'react';
import type { TradeStaticCategory } from '@poe2-pricecheck/core';
import {
  formatAgeRange,
  formatCurrencyAmount,
  type PriceGroup,
} from '../utils/filter-state.js';
import { useI18n } from '../i18n/index.js';
import { CurrencyIcon } from './CurrencyIcon.js';
import { AlertTriangleIcon, CheckIcon, CopyIcon, EyeIcon } from './Icons.js';

interface MarketListingsProps {
  groups: PriceGroup[];
  totalHits: number;
  remainingCount?: number;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
  medianGroupKey?: string | null | undefined;
  staticData?: TradeStaticCategory[];
  inspectedGroupKey: string | null;
  onInspectGroup: (group: PriceGroup, anchorYOffset?: number) => void;
  onHoverInspectGroup?: (group: PriceGroup, anchorYOffset?: number) => void;
  onLeaveInspectTrigger?: () => void;
  onCopyPrice: (note: string) => void;
}

function computeRowAnchorOffset(btn: HTMLElement): number {
  const rect = btn.getBoundingClientRect();
  return Math.max(0, Math.round(rect.top - 42));
}

const INITIAL_VISIBLE_GROUPS = 6;

export function MarketListings({
  groups,
  totalHits,
  remainingCount = 0,
  isLoadingMore = false,
  onLoadMore,
  medianGroupKey,
  staticData,
  inspectedGroupKey,
  onInspectGroup,
  onHoverInspectGroup,
  onLeaveInspectTrigger,
  onCopyPrice,
}: MarketListingsProps) {
  const { t, locale } = useI18n();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  const handleCopy = (group: PriceGroup) => {
    onCopyPrice(group.boNote);
    setCopiedKey(group.key);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === group.key ? null : prev));
    }, 1100);
  };

  const hasOverflow = groups.length > INITIAL_VISIBLE_GROUPS;
  const visibleGroups =
    hasOverflow && !expanded ? groups.slice(0, INITIAL_VISIBLE_GROUPS) : groups;
  const hiddenCount = groups.length - visibleGroups.length;
  const totalDisplayedCount = Math.max(
    1,
    visibleGroups.reduce((sum, g) => sum + g.count, 0),
  );

  return (
    <section className="market-section">
      <div className="market-header">
        <span className="market-title">{t('market.title')}</span>
        <span className="market-meta mono">
          {groups.length > 0
            ? groups.length === 1
              ? t('market.tierCountOne', { count: groups.length })
              : t('market.tiersCount', { count: groups.length })
            : t('market.noOffersCount')}{' '}
          · {t('market.totalCount', { count: totalHits })}
        </span>
      </div>
      <div className="poe-divider" />

      {groups.length === 0 ? (
        <div className="market-empty">{t('market.empty')}</div>
      ) : (
        <>
          <div className="market-list" role="list">
            {visibleGroups.map((group) => {
              const ageText = formatAgeRange(group.minAgeHours, group.maxAgeHours, locale);
              const isInspected = inspectedGroupKey === group.key;
              const isCopied = copiedKey === group.key;
              const isMedian = medianGroupKey === group.key;
              const volumePct = Math.min(100, Math.round((group.count / totalDisplayedCount) * 100));
              const rowTooltip = group.isUnderpricedAnomaly
                ? t('market.underpricedTooltip')
                : isMedian
                  ? t('market.medianTooltip')
                  : undefined;

              return (
                <div
                  key={group.key}
                  role="listitem"
                  title={rowTooltip}
                  className={`market-row ${group.allOutliers ? 'market-row-outlier' : ''} ${
                    group.isUnderpricedAnomaly ? 'market-row-underpriced' : ''
                  } ${isMedian ? 'market-row-median' : ''} ${
                    isInspected ? 'market-row-inspected' : ''
                  }`}
                >
                  <span
                    className="market-row-volume-bar"
                    style={{ width: `${volumePct}%` }}
                    aria-hidden="true"
                  />
                  <div className="market-row-left">
                    <span
                      className={`group-count mono ${group.count > 1 ? 'group-count-multi' : ''}`}
                      title={
                        group.count === 1
                          ? t('market.countTooltipOne', { count: group.count })
                          : t('market.countTooltip', { count: group.count })
                      }
                    >
                      x{group.count}
                    </span>
                    <span className="group-price-wrap">
                      <CurrencyIcon
                        currency={group.currency}
                        staticData={staticData}
                        size={18}
                      />
                      <span className="group-price mono">{group.displayPrice}</span>
                    </span>
                    {group.priceInExalted !== null &&
                      group.currency !== 'exalted' &&
                      group.currency !== 'ex' && (
                        <span className="group-eq mono">
                          ({formatCurrencyAmount(group.priceInExalted, 'exalted')})
                        </span>
                      )}
                    {group.isSingleSellerCluster && (
                      <span
                        className="market-seller-warn"
                        title={t('market.sameSellerWarn')}
                        aria-label={t('market.sameSellerWarn')}
                      >
                        <AlertTriangleIcon size={12} />
                      </span>
                    )}
                  </div>

                  <div className="market-row-right">
                    <span className="group-age mono" title={t('market.ageTooltip', { age: ageText })}>
                      <span className={`fresh-dot fresh-${group.freshness}`} />
                      {ageText}
                    </span>

                    <button
                      type="button"
                      className={`row-icon-btn ${isCopied ? 'row-icon-btn-ok' : ''}`}
                      onClick={() => handleCopy(group)}
                      title={t('market.copyBoTitle', { note: group.boNote })}
                      aria-label={t('estimate.copyNoteTitle', { note: group.boNote })}
                    >
                      {isCopied ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
                    </button>

                    <button
                      type="button"
                      className={`row-icon-btn ${isInspected ? 'row-icon-btn-active' : ''}`}
                      onClick={(e) => onInspectGroup(group, computeRowAnchorOffset(e.currentTarget))}
                      onMouseEnter={(e) =>
                        onHoverInspectGroup?.(group, computeRowAnchorOffset(e.currentTarget))
                      }
                      onMouseLeave={() => onLeaveInspectTrigger?.()}
                      title={
                        group.count > 1
                          ? t('market.inspectTitle', { count: group.count })
                          : t('market.inspectTitleOne')
                      }
                      aria-label={t('market.inspectTitleOne')}
                    >
                      <EyeIcon size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {(hasOverflow || (remainingCount > 0 && onLoadMore)) && (
            <>
              <div className="poe-divider" />
              <div className="market-footer-actions">
                {hasOverflow && (
                  <button
                    type="button"
                    className="market-expand-btn"
                    onClick={() => setExpanded((prev) => !prev)}
                  >
                    {expanded
                      ? t('market.collapse')
                      : t('market.expandAll', { total: groups.length, hidden: hiddenCount })}
                  </button>
                )}
                {remainingCount > 0 && onLoadMore && (
                  <button
                    type="button"
                    className="market-expand-btn market-load-more-btn"
                    disabled={isLoadingMore}
                    onClick={onLoadMore}
                    title={t('market.loadMoreTitle')}
                  >
                    {isLoadingMore
                      ? t('common.loading')
                      : t('market.loadMore', { count: Math.min(10, remainingCount) })}
                  </button>
                )}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
