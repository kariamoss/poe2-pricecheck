import { useEffect, useMemo, useRef, useState } from 'react';
import type { CurrencyRatesSnapshot, TradeStaticCategory } from '@poe2-pricecheck/core';
import {
  CONVERTER_CURRENCIES,
  CONVERTER_CURRENCY_LABELS,
  CONVERTER_QUICK_AMOUNTS,
  computeCurrencyConversions,
  parseConverterAmount,
  type QuickConverterCurrency,
} from '../utils/currency-converter.js';
import { useI18n } from '../i18n/index.js';
import { CurrencyIcon } from './CurrencyIcon.js';
import { CheckIcon, CloseIcon, CopyIcon } from './Icons.js';

interface CurrencyConverterPopoverProps {
  rates: CurrencyRatesSnapshot;
  staticData?: TradeStaticCategory[] | undefined;
  onCopyValue: (text: string) => void;
  onClose: () => void;
}

export function CurrencyConverterPopover({
  rates,
  staticData,
  onCopyValue,
  onClose,
}: CurrencyConverterPopoverProps) {
  const { t } = useI18n();
  const [amountInput, setAmountInput] = useState('1');
  const [fromCurrency, setFromCurrency] = useState<QuickConverterCurrency>('divine');
  const [copiedCurrency, setCopiedCurrency] = useState<QuickConverterCurrency | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const el = inputRef.current;
    if (el) {
      el.focus();
      el.select();
    }
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const parsedAmount = useMemo(() => parseConverterAmount(amountInput), [amountInput]);
  const conversions = useMemo(
    () => computeCurrencyConversions(parsedAmount, fromCurrency, rates, staticData),
    [parsedAmount, fromCurrency, rates, staticData],
  );

  const handleAmountChange = (nextRaw: string) => {
    if (/^[0-9.,\s]*$/.test(nextRaw)) {
      setAmountInput(nextRaw);
    }
  };

  const handleQuickAmount = (val: string) => {
    setAmountInput(val);
    inputRef.current?.focus();
  };

  const handleSelectCurrency = (next: QuickConverterCurrency) => {
    setFromCurrency(next);
    inputRef.current?.focus();
  };

  const handleCopy = (currency: QuickConverterCurrency, roundedText: string) => {
    if (!roundedText || roundedText === '—') {
      return;
    }
    onCopyValue(roundedText);
    setCopiedCurrency(currency);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedCurrency((prev) => (prev === currency ? null : prev));
    }, 1100);
  };

  return (
    <section
      className="converter-popover"
      role="dialog"
      aria-label={t('converter.ariaLabel')}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="converter-header">
        <span className="converter-title">{t('converter.title')}</span>
        <button
          type="button"
          className="icon-btn converter-close-btn"
          onClick={onClose}
          title={t('converter.closeTitle')}
          aria-label={t('converter.closeAria')}
        >
          <CloseIcon size={12} />
        </button>
      </div>

      <div className="converter-input-row">
        <input
          ref={inputRef}
          type="text"
          inputMode="decimal"
          className="converter-input mono"
          value={amountInput}
          onChange={(e) => handleAmountChange(e.target.value)}
          placeholder="0.4"
          aria-label={t('converter.amountAria')}
        />

        <div className="converter-currency-seg" role="group" aria-label={t('converter.sourceAria')}>
          {CONVERTER_CURRENCIES.map((cur) => {
            const meta = CONVERTER_CURRENCY_LABELS[cur];
            const active = fromCurrency === cur;
            return (
              <button
                key={cur}
                type="button"
                className={`converter-seg-btn ${active ? 'converter-seg-btn-active' : ''}`}
                onClick={() => handleSelectCurrency(cur)}
                title={meta.full}
                aria-pressed={active}
              >
                <CurrencyIcon currency={cur} staticData={staticData} size={14} />
                <span>{meta.short}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="converter-shortcuts" role="group" aria-label={t('converter.quickAria')}>
        {CONVERTER_QUICK_AMOUNTS.map((preset) => {
          const isMatch = parsedAmount !== null && Math.abs(parsedAmount - Number(preset)) < 1e-9;
          return (
            <button
              key={preset}
              type="button"
              className={`converter-chip mono ${isMatch ? 'converter-chip-active' : ''}`}
              onClick={() => handleQuickAmount(preset)}
            >
              {preset}
            </button>
          );
        })}
      </div>

      <div className="poe-divider" />

      <div className="converter-results">
        {conversions.map((row) => {
          const isCopied = copiedCurrency === row.currency;
          const canCopy = row.roundedText !== '—';
          return (
            <div key={row.currency} className="converter-result-row">
              <div className="converter-result-left">
                <CurrencyIcon currency={row.currency} staticData={staticData} size={17} />
                <span className="converter-result-name">{row.shortLabel}</span>
              </div>

              <div className="converter-result-right">
                <span className="converter-result-value mono">
                  {row.roundedText}
                  {canCopy && (
                    <span className="converter-result-unit"> {row.shortLabel.toLowerCase()}</span>
                  )}
                </span>
                <button
                  type="button"
                  className={`row-icon-btn converter-copy-btn ${isCopied ? 'row-icon-btn-ok' : ''}`}
                  disabled={!canCopy}
                  onClick={() => handleCopy(row.currency, row.roundedText)}
                  title={
                    canCopy
                      ? t('converter.copyTitle', { val: row.roundedText })
                      : t('converter.invalidAmount')
                  }
                  aria-label={t('converter.copyAria', {
                    val: row.roundedText,
                    unit: row.shortLabel,
                  })}
                >
                  {isCopied ? <CheckIcon size={12} /> : <CopyIcon size={12} />}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
