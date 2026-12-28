import type { ItemRarity, TradeStaticCategory } from '@poe2-pricecheck/core';
import { useI18n } from '../i18n/index.js';
import { formatAmountNumber, formatShortCurrency } from '../utils/filter-state.js';
import type { ItemHistoryEntry } from '../utils/item-history.js';
import { CurrencyIcon } from './CurrencyIcon.js';

interface RecentScansCardProps {
  entries: ItemHistoryEntry[];
  activeIndex: number;
  priceHotkey: string;
  staticData?: TradeStaticCategory[] | undefined;
  onSelectEntry: (index: number) => void;
  onClearHistory: () => void;
}

function rarityClass(rarity: ItemRarity): string {
  switch (rarity) {
    case 'Unique':
      return 'rarity-unique';
    case 'Rare':
      return 'rarity-rare';
    case 'Magic':
      return 'rarity-magic';
    case 'Currency':
      return 'rarity-currency';
    case 'Gem':
      return 'rarity-gem';
    default:
      return 'rarity-normal';
  }
}

function formatEntryPrice(entry: ItemHistoryEntry): string {
  const est = entry.outcome.estimate;
  if (est?.hasEstimate && est.estimated) {
    const raw = est.estimated.rawAmount ?? est.estimated.amount;
    return `${formatAmountNumber(raw, est.estimated.currency)} ${formatShortCurrency(est.estimated.currency)}`;
  }
  if (est?.nativeFloorPrice) {
    return `${formatAmountNumber(est.nativeFloorPrice.amount, est.nativeFloorPrice.currency)} ${formatShortCurrency(est.nativeFloorPrice.currency)}`;
  }
  const direct = entry.outcome.directEstimate;
  if (direct?.unitExalted !== undefined && direct.unitExalted > 0) {
    return `${formatAmountNumber(direct.unitExalted, 'exalted')} ex`;
  }
  if (entry.outcome.currencyAdvice) {
    return `${formatAmountNumber(entry.outcome.currencyAdvice.unit.exalted, 'exalted')} ex`;
  }
  return '-';
}

function formatRelativeAge(
  timestamp: number | undefined,
  t: ReturnType<typeof useI18n>['t'],
): string {
  if (!timestamp || !Number.isFinite(timestamp) || timestamp <= 0) {
    return '';
  }
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 45) return t('recents.justNow');
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return t('recents.minsAgo', { count: diffMin });
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return t('recents.hoursAgo', { count: diffHours });
  return new Date(timestamp).toLocaleDateString(undefined, {
    day: '2-digit',
    month: '2-digit',
  });
}

export function RecentScansCard({
  entries,
  activeIndex,
  priceHotkey,
  staticData,
  onSelectEntry,
  onClearHistory,
}: RecentScansCardProps) {
  const { t } = useI18n();
  const formattedHotkey = (priceHotkey || 'Alt+E')
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean)
    .join('+');

  return (
    <section className="recents-card" aria-label={t('recents.ariaLabel')}>
      <div className="recents-header">
        <span className="recents-title">
          {t('recents.heading')}
          {entries.length > 0 && <span className="recents-count mono"> ({entries.length})</span>}
        </span>
        {entries.length > 0 && (
          <button
            type="button"
            className="mini-btn recents-clear-btn"
            onClick={onClearHistory}
          >
            {t('recents.clearBtn')}
          </button>
        )}
      </div>

      {entries.length === 0 ? (
        <div className="recents-empty">
          {t('recents.empty', { hotkey: formattedHotkey })}
        </div>
      ) : (
        <ul className="recents-list">
          {entries.map((entry, idx) => {
            const item = entry.outcome.item;
            const title = item.name || item.typeLine;
            const sub = item.name && item.typeLine ? item.typeLine : item.rarity;
            const adviceId = entry.outcome.currencyAdvice?.id;
            const priceLabel = formatEntryPrice(entry);
            const ageLabel = formatRelativeAge(entry.scannedAt, t);
            return (
              <li key={`${entry.fingerprint ?? entry.rawText}-${idx}`}>
                <button
                  type="button"
                  className={`recents-row ${idx === activeIndex ? 'recents-row-active' : ''}`}
                  onClick={() => onSelectEntry(idx)}
                >
                  <div className="recents-row-icon">
                    {adviceId ? (
                      <CurrencyIcon
                        currency={adviceId}
                        staticData={staticData}
                        size={18}
                        reserveSlot
                      />
                    ) : (
                      <span
                        className={`recents-rarity-dot recents-dot-${item.rarity.toLowerCase()}`}
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <div className="recents-row-main">
                    <span className={`recents-row-name ${rarityClass(item.rarity)}`}>
                      {title}
                    </span>
                    <span className="recents-row-sub">{sub}</span>
                  </div>
                  <div className="recents-row-meta mono">
                    <span className="recents-row-price">{priceLabel}</span>
                    {ageLabel && <span className="recents-row-age">{ageLabel}</span>}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
