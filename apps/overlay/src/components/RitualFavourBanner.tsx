import { useEffect, useRef, useState, type FormEvent } from 'react';
import { evaluateRitualFavour, type RitualVerdict } from '@poe2-pricecheck/core';
import { useI18n, type TranslationKey } from '../i18n/index.js';
import type { RitualUiState } from '../utils/item-history.js';
import { EditPencilIcon, RitualAltarIcon } from './Icons.js';

interface RitualFavourBannerProps {
  ritualState: RitualUiState;
  unitPriceEx: number | null;
  stackSize: number;
  divToExRate: number;
  patientDevotion: boolean;
  isPricing: boolean;
  onUpdateTributeCost: (tributeCost: number) => void;
}

function formatExAmount(val: number): string {
  if (!Number.isFinite(val)) return '0';
  if (Math.abs(val - Math.round(val)) < 0.05) {
    return String(Math.round(val));
  }
  if (val >= 100) {
    return String(Math.round(val));
  }
  return val.toFixed(1);
}

function formatTributeInt(val: number): string {
  return Math.round(val)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function formatExPer1k(val: number): string {
  if (!Number.isFinite(val)) return '0.0';
  if (val >= 100) return String(Math.round(val));
  return val.toFixed(1);
}

function verdictBadgeKey(verdict: RitualVerdict): TranslationKey {
  switch (verdict) {
    case 'jackpot':
      return 'ritual.jackpot';
    case 'profitable':
      return 'ritual.profitable';
    case 'marginal':
      return 'ritual.marginal';
    case 'skip':
      return 'ritual.skip';
  }
}

export function RitualFavourBanner({
  ritualState,
  unitPriceEx,
  stackSize,
  divToExRate,
  patientDevotion,
  isPricing,
  onUpdateTributeCost,
}: RitualFavourBannerProps) {
  const { t, locale } = useI18n();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setEditing(false);
    setDraft(ritualState.tributeCost !== undefined ? String(ritualState.tributeCost) : '');
  }, [ritualState.tributeCost]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  if (!ritualState.detected) {
    return null;
  }

  const commitDraft = (raw: string) => {
    const cleaned = raw.replace(/[\s,\u00A0]+/g, '');
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 500_000) {
      onUpdateTributeCost(Math.round(parsed));
    }
    setEditing(false);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    commitDraft(draft);
  };

  const tributeCost = ritualState.tributeCost;
  const hasCost = tributeCost !== undefined && tributeCost > 0;
  const evaluation =
    hasCost && unitPriceEx !== null && unitPriceEx >= 0
      ? evaluateRitualFavour({
          unitPriceEx,
          stackSize,
          divToExRate,
          tributeCost,
          ...(ritualState.deferCost !== undefined ? { deferCost: ritualState.deferCost } : {}),
          ...(ritualState.availableTribute !== undefined
            ? { availableTribute: ritualState.availableTribute }
            : {}),
          deferCostMultiplier: patientDevotion ? 0.5 : 1.0,
          locale,
        })
      : null;

  const verdictClass = evaluation ? `ritual-verdict-${evaluation.verdict}` : 'ritual-verdict-neutral';

  return (
    <section className={`ritual-banner ${verdictClass}`}>
      <div className="ritual-header-row">
        <span className="ritual-title">
          <RitualAltarIcon size={13} />
          <span>{t('ritual.title')}</span>
        </span>

        {evaluation ? (
          <div className="ritual-metrics-right">
            <span className="ritual-ratio mono">
              {formatExPer1k(evaluation.exPer1kTribute)} ex / 1k
            </span>
            <span className={`ritual-verdict-badge ritual-badge-${evaluation.verdict}`}>
              {t(verdictBadgeKey(evaluation.verdict))}
            </span>
          </div>
        ) : hasCost ? (
          <span className="ritual-scanning-hint">
            {isPricing ? t('ritual.calculating') : t('ritual.priceUnavailable')}
          </span>
        ) : null}
      </div>

      <div className="ritual-main-row">
        {hasCost && !editing ? (
          <button
            type="button"
            className="ritual-cost-chip mono"
            onClick={() => {
              setDraft(String(tributeCost));
              setEditing(true);
            }}
            title={t('ritual.editCostTitle')}
          >
            <span>{formatTributeInt(tributeCost)} Tribute</span>
            <EditPencilIcon size={11} />
          </button>
        ) : (
          <form className="ritual-cost-form" onSubmit={handleSubmit}>
            <label className="ritual-cost-label" htmlFor="ritual-tribute-input">
              {t('ritual.tributeLabel')}
            </label>
            <input
              id="ritual-tribute-input"
              ref={inputRef}
              type="text"
              inputMode="numeric"
              className="ritual-cost-input mono"
              placeholder={t('ritual.tributePlaceholder')}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => {
                if (hasCost) {
                  commitDraft(draft);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setEditing(false);
                  setDraft(hasCost ? String(tributeCost) : '');
                }
              }}
            />
            <button type="submit" className="ritual-cost-ok">
              OK
            </button>
          </form>
        )}

        {stackSize > 1 && unitPriceEx !== null && (
          <span className="ritual-stack-calc mono">
            {stackSize} x {formatExAmount(unitPriceEx)} ex ={' '}
            {formatExAmount(unitPriceEx * stackSize)} ex
          </span>
        )}

        {evaluation && (evaluation.verdict !== 'skip' || ritualState.deferCost !== undefined) && (
          <span
            className="ritual-defer-chip mono"
            title={
              evaluation.deferCostSource === 'exact'
                ? t('ritual.deferExactTitle')
                : patientDevotion
                  ? t('ritual.deferPatientTitle')
                  : t('ritual.deferEstTitle')
            }
          >
            Defer {evaluation.deferCostSource === 'exact' ? '' : '~'}
            {formatTributeInt(evaluation.estimatedDeferCost)}
          </span>
        )}

        {ritualState.availableTribute !== undefined && (
          <span className="ritual-balance-chip mono" title={t('ritual.balanceTitle')}>
            {t('ritual.balanceLabel', { val: formatTributeInt(ritualState.availableTribute) })}
          </span>
        )}
      </div>

      {evaluation && <div className="ritual-reco-line">{evaluation.recommendation}</div>}
    </section>
  );
}
