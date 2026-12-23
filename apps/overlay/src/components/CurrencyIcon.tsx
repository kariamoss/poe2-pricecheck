import { useEffect, useState } from 'react';
import type { TradeStaticCategory } from '@poe2-pricecheck/core';
import { resolveCurrencyIconUrl } from '../utils/currency-icons.js';
import { formatShortCurrency } from '../utils/filter-state.js';

interface CurrencyIconProps {
  currency: string;
  staticData?: TradeStaticCategory[] | undefined;
  /** Optional fallback icon URL (e.g. from poe.ninja catalog) when staticData has no entry */
  fallbackUrl?: string | undefined;
  size?: number;
  title?: string;
  showFallbackText?: boolean;
  /** Keep a fixed `size x size` placeholder slot so CSS grids never shift when icon is absent */
  reserveSlot?: boolean;
}

function normalizeIconUrl(raw: string | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return trimmed.startsWith('/') ? `https://web.poecdn.com${trimmed}` : `https://web.poecdn.com/${trimmed}`;
}

export function CurrencyIcon({
  currency,
  staticData,
  fallbackUrl,
  size = 18,
  title,
  showFallbackText = false,
  reserveSlot = false,
}: CurrencyIconProps) {
  const url = resolveCurrencyIconUrl(currency, staticData) ?? normalizeIconUrl(fallbackUrl);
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
