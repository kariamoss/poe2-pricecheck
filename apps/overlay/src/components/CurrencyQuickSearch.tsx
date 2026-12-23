import { useEffect, useMemo, useRef, useState } from 'react';
import {
  searchExchangeCatalog,
  type CurrencyRatesSnapshot,
  type CurrencySearchEntry,
  type TradeStaticCategory,
} from '@poe2-pricecheck/core';
import { useI18n } from '../i18n/index.js';
import { CurrencyIcon } from './CurrencyIcon.js';
import { CloseIcon, SearchIcon } from './Icons.js';

interface CurrencyQuickSearchProps {
  rates?: CurrencyRatesSnapshot | undefined;
  staticData?: TradeStaticCategory[] | undefined;
  placeholder?: string;
  autoFocus?: boolean;
  onSelect: (entry: CurrencySearchEntry) => void;
  onClose?: () => void;
}

function formatQuickEx(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '';
  if (val >= 100) return `${Math.round(val)} ex`;
  if (val >= 1) return `${val.toFixed(1).replace(/\.0$/, '')} ex`;
  return `${(1 / val).toFixed(1).replace(/\.0$/, '')}:1 ex`;
}

export function CurrencyQuickSearch({
  rates,
  staticData,
  placeholder,
  autoFocus = false,
  onSelect,
  onClose,
}: CurrencyQuickSearchProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus();
    }
  }, [autoFocus]);

  const results = useMemo(() => {
    if (!rates) return [];
    return searchExchangeCatalog(query, rates, staticData, 20);
  }, [query, rates, staticData]);

  return (
    <div className="cc-quick-search">
      <div className="cc-qs-input-row">
        <SearchIcon size={12} className="cc-qs-icon" />
        <input
          ref={inputRef}
          type="text"
          className="cc-qs-input"
          value={query}
          placeholder={placeholder ?? t('cqs.placeholder')}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && results[0]) {
              e.preventDefault();
              onSelect(results[0]);
            } else if (e.key === 'Escape' && onClose) {
              e.preventDefault();
              e.stopPropagation();
              onClose();
            }
          }}
          aria-label={t('cqs.ariaLabel')}
        />
        {onClose && (
          <button
            type="button"
            className="cc-qs-close"
            onClick={onClose}
            aria-label={t('cqs.closeAria')}
          >
            <CloseIcon size={11} />
          </button>
        )}
      </div>

      {results.length > 0 ? (
        <div className="cc-qs-list" role="listbox">
          {results.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className="cc-qs-item"
              onClick={() => onSelect(entry)}
              role="option"
              aria-selected={false}
            >
              <span className="cc-qs-item-left">
                <CurrencyIcon
                  currency={entry.id}
                  staticData={staticData}
                  fallbackUrl={entry.icon}
                  size={16}
                  reserveSlot
                />
                <span className="cc-qs-item-name">{entry.name}</span>
              </span>
              <span className="cc-qs-item-val mono">{formatQuickEx(entry.valueInExalted)}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="cc-qs-empty">{rates ? t('cqs.notFound') : t('cqs.loading')}</div>
      )}
    </div>
  );
}
