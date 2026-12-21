import { useEffect, useState } from 'react';
import type { TradeStaticCategory } from '@poe2-pricecheck/core';
import { resolveCurrencyIconUrl } from '../utils/currency-icons.js';
import { formatShortCurrency } from '../utils/filter-state.js';

interface CurrencyIconProps {
  currency: string;
  staticData?: TradeStaticCategory[] | undefined;
  size?: number;
  title?: string;
  showFallbackText?: boolean;
  /** Keep a fixed `size x size` placeholder slot so CSS grids never shift when icon is absent */
  reserveSlot?: boolean;
}

export function CurrencyIcon({
  currency,
  staticData,
  size = 18,
  title,
  showFallbackText = false,
  reserveSlot = false,
}: CurrencyIconProps) {
  const url = resolveCurrencyIconUrl(currency, staticData);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [url]);

  if (!url || failed) {
    if (showFallbackText) {
      return (
        <span className="currency-fallback-pill mono" title={title ?? currency}>
          {formatShortCurrency(currency)}
        </span>
      );
    }
    if (reserveSlot) {
      return (
        <span
          className="currency-icon-placeholder"
          style={{ width: size, height: size }}
          aria-hidden="true"
        >
          <span className="currency-icon-dot" />
        </span>
      );
    }
    return null;
  }

  return (
    <img
      className="currency-icon"
      style={{ width: size, height: size, flexShrink: 0 }}
      src={url}
      width={size}
      height={size}
      alt=""
      title={title ?? currency}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
