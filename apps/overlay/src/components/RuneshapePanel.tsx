import type {
  RuneshapeParsedLine,
  RuneshapePricedEntry,
  RuneshapePricingSummary,
  TradeStaticCategory,
} from '@poe2-pricecheck/core';
import { useI18n } from '../i18n/index.js';
import { CurrencyIcon } from './CurrencyIcon.js';

export interface RuneshapeHistoryEntry {
  id: string;
  scannedAt: number;
  lines: RuneshapeParsedLine[];
  bestLabel: string;
  bestPrice: string;
  bestIconId?: string;
}

interface RuneshapePanelProps {
  summary: RuneshapePricingSummary;
  scanning: boolean;
  notice?: string | null;
  lastMergeInfo?: { addedCount: number; overlapCount: number } | null;
  staticData?: TradeStaticCategory[] | undefined;
  onEstimateEntry: (entry: RuneshapePricedEntry) => void;
  onOpenTrade?: (url: string) => void;
  onScanNext: () => void;
  onClear: () => void;
}

export function RuneshapePanel({
  summary,
  scanning,
  notice,
  lastMergeInfo,
  staticData,
  onEstimateEntry,
  onOpenTrade,
  onScanNext,
  onClear,
}: RuneshapePanelProps) {
  const { t } = useI18n();
  const rowCountLabel =
    summary.totalRows === 1
      ? t('runeshape.rowCountOne', { count: summary.totalRows })
      : t('runeshape.rowCountMany', { count: summary.totalRows });

  const mergeBadge = lastMergeInfo
    ? lastMergeInfo.addedCount > 0
      ? lastMergeInfo.addedCount === 1
        ? t('runeshape.mergedAdded', { count: lastMergeInfo.addedCount })
        : t('runeshape.mergedAddedMany', { count: lastMergeInfo.addedCount })
      : lastMergeInfo.overlapCount > 0
        ? t('runeshape.mergedNone')
        : null
    : null;

  const mergeTitle =
    lastMergeInfo && lastMergeInfo.overlapCount > 0
      ? lastMergeInfo.overlapCount === 1
        ? t('runeshape.mergedOverlap', { count: lastMergeInfo.overlapCount })
        : t('runeshape.mergedOverlapMany', { count: lastMergeInfo.overlapCount })
      : undefined;

  return (
    <section className="runeshape-panel" aria-label={t('runeshape.ariaLabel')}>
      <div className="runeshape-header">
        <div className="runeshape-header-left">
          <span className="runeshape-title">{t('runeshape.title')}</span>
        </div>
        <div className="runeshape-header-right">
          {mergeBadge && (
            <span className="runeshape-merge-badge mono" title={mergeTitle}>
              {mergeBadge}
            </span>
          )}
          <span className="runeshape-count-pill mono">{rowCountLabel}</span>
        </div>
      </div>

      {notice && <div className="runeshape-notice">{notice}</div>}

      {summary.entries.length === 0 ? (
        <div className="runeshape-empty">{t('runeshape.empty')}</div>
      ) : (
        <div className="runeshape-table-wrap">
          <table className="runeshape-table">
            <thead>
              <tr>
                <th className="runeshape-col-idx">{t('runeshape.colIndex')}</th>
                <th className="runeshape-col-reward">{t('runeshape.colReward')}</th>
                <th className="runeshape-col-price">{t('runeshape.colPrice')}</th>
              </tr>
            </thead>
            <tbody>
              {summary.entries.map((entry) => {
                const unitTitle =
                  entry.qty > 1 && entry.unitDisplayPrice
                    ? t('runeshape.unitTooltip', {
                        unit: entry.unitDisplayPrice,
                        qty: entry.qty,
                      })
                    : undefined;
                const priceTitle = [
                  unitTitle,
                  entry.priceSource === 'trade2' ? t('runeshape.sourceTrade2') : undefined,
                  entry.error,
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <tr
                    key={`${entry.index}-${entry.dedupeKey}`}
                    className={`runeshape-row ${entry.isBest ? 'runeshape-row-best' : ''} ${
                      entry.isUnresolved ? 'runeshape-row-unresolved' : ''
                    }`}
                  >
                    <td className="runeshape-cell-idx mono">{entry.index}</td>
                    <td className="runeshape-cell-reward">
                      <div className="runeshape-reward-inner">
                        <span className="runeshape-icon-slot">
                          <CurrencyIcon
                            currency={entry.iconId ?? entry.baseName}
                            staticData={staticData}
                            size={18}
                            reserveSlot
                          />
                        </span>
                        <span className="runeshape-qty mono">{entry.qty}x</span>
                        <span className="runeshape-name" title={entry.itemName}>
                          {entry.itemName}
                        </span>
                      </div>
                    </td>
                    <td className="runeshape-cell-price mono" title={priceTitle || undefined}>
                      {entry.isUnresolved ? (
                        entry.tradeStatus === 'loading' ? (
                          <span className="runeshape-price-loading">
                            <span className="loading-spinner runeshape-mini-spinner" />
                            <span>{t('runeshape.estimating')}</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="runeshape-estimate-btn"
                            title={entry.error || t('runeshape.estimateTitle')}
                            onClick={() => onEstimateEntry(entry)}
                          >
                            {entry.tradeStatus === 'error'
                              ? t('common.retry')
                              : t('runeshape.estimateBtn')}
                          </button>
                        )
                      ) : (
                        <div className="runeshape-price-stack">
                          <span className="runeshape-price-main-row">
                            <span className="runeshape-price-val">{entry.displayPrice}</span>
                            {entry.tradeUrl && onOpenTrade && (
                              <button
                                type="button"
                                className="runeshape-trade-link"
                                title={t('runeshape.openTradeTitle')}
                                onClick={() => onOpenTrade(entry.tradeUrl!)}
                              >
                                ↗
                              </button>
                            )}
                          </span>
                          {entry.secondaryDisplayPrice && (
                            <span className="runeshape-price-sub">
                              {entry.secondaryDisplayPrice}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="runeshape-footer">
        <button
          type="button"
          className="runeshape-scan-btn"
          disabled={scanning}
          onClick={onScanNext}
        >
          {scanning ? (
            <>
              <span className="loading-spinner runeshape-mini-spinner" />
              <span>{t('runeshape.scanning')}</span>
            </>
          ) : (
            t('runeshape.scanNextBtn')
          )}
        </button>

        {summary.entries.length > 0 && (
          <button
            type="button"
            className="mini-btn runeshape-clear-btn"
            onClick={onClear}
          >
            {t('runeshape.clearBtn')}
          </button>
        )}
      </div>
    </section>
  );
}
