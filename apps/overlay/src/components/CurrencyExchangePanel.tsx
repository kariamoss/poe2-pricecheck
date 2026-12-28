import { useEffect, useMemo, useRef, useState } from 'react';
import {
  computeCleanExchangeOrder,
  findBestExchangeRoutes,
  rankSpreadOpportunities,
  rankStoreOfValue,
  searchExchangeCatalog,
  type CurrencyExchangeSnapshot,
  type CurrencyRatesSnapshot,
  type CurrencySearchEntry,
  type ExchangeBudgetFilter,
  type TradeStaticCategory,
} from '@poe2-pricecheck/core';
import { useI18n, type TranslationKey } from '../i18n/index.js';
import { formatGoldCompact } from './CurrencyCard.js';
import { CurrencyIcon } from './CurrencyIcon.js';
import { ChevronLeftIcon, SwapIcon, WarningIcon } from './Icons.js';
import type { ObservedLiveSpread } from '../services/pricecheck-service.js';

export type ExchangePanelTab = 'router' | 'reserves' | 'spreads';

interface CurrencyExchangePanelProps {
  rates: CurrencyRatesSnapshot | null;
  exchangeSnapshot: CurrencyExchangeSnapshot | null;
  staticData?: TradeStaticCategory[];
  initialTab?: ExchangePanelTab;
  initialHaveId?: string;
  initialWantId?: string;
  initialAmount?: number;
  /** Opportunistic live orderbook spreads observed during this session (TTL 3 min) */
  liveSpreads?: readonly ObservedLiveSpread[];
  /** True when opened from a CurrencyCard or Optimizer so we display the return button */
  cameFromCard?: boolean;
  /** Optional custom label for the return button (defaults to Card) */
  backButtonLabel?: string | undefined;
  /** Optional custom tooltip for the return button */
  backButtonTitle?: string | undefined;
  onTabChange?: (tab: ExchangePanelTab) => void;
  onInspectCurrency: (id: string, name: string, category: string) => void;
  onBackToCard?: () => void;
}

const BUDGET_FILTERS: Array<{ id: ExchangeBudgetFilter; labelKey: TranslationKey }> = [
  { id: 'all', labelKey: 'cep.filterAll' },
  { id: 'small', labelKey: 'cep.filterSmall' },
  { id: 'medium', labelKey: 'cep.filterMedium' },
  { id: 'endgame', labelKey: 'cep.filterEndgame' },
  { id: 'erosion', labelKey: 'cep.filterErosion' },
];

const PIVOT_CHIPS: Array<{ id: 'exalted' | 'chaos' | 'divine'; label: string }> = [
  { id: 'exalted', label: 'Exalt' },
  { id: 'chaos', label: 'Chaos' },
  { id: 'divine', label: 'Divine' },
];

function formatUnitCompact(unitEx: number, unitDiv: number): string {
  if (unitDiv >= 1) {
    return `${unitDiv >= 100 ? Math.round(unitDiv) : unitDiv.toFixed(1).replace(/\.0$/, '')} div`;
  }
  if (unitEx >= 10) return `${Math.round(unitEx)} ex`;
  if (unitEx >= 1) return `${unitEx.toFixed(1).replace(/\.0$/, '')} ex`;
  return `${(1 / Math.max(unitEx, 0.0001)).toFixed(1).replace(/\.0$/, '')}:1 ex`;
}

function formatQtyOutput(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '0';
  if (val >= 100) return String(Math.round(val));
  if (val >= 10) return val.toFixed(1).replace(/\.0$/, '');
  if (val >= 1) return val.toFixed(2).replace(/\.?0+$/, '');
  if (val >= 0.01) return val.toFixed(3);
  return val.toFixed(4);
}

function formatShortRatioBound(ratio: number): string {
  if (!Number.isFinite(ratio) || ratio <= 0) return '?';
  if (ratio >= 100) return String(Math.round(ratio));
  if (ratio >= 10) return ratio.toFixed(1).replace(/\.0$/, '');
  if (ratio >= 1) return ratio.toFixed(2).replace(/\.?0+$/, '');
  const inv = 1 / ratio;
  return inv >= 10 ? String(Math.round(inv)) : inv.toFixed(1).replace(/\.0$/, '');
}

function formatStepRate(unitRate: number, haveName: string, wantName: string): string {
  if (!Number.isFinite(unitRate) || unitRate <= 0) return '-';
  if (unitRate >= 1) {
    return `${formatShortRatioBound(unitRate)} ${wantName} / ${haveName}`;
  }
  return `${formatShortRatioBound(1 / unitRate)} ${haveName} : 1 ${wantName}`;
}

function formatSpreadRange(low: number, high: number, quoteShort: 'ex' | 'chaos' | 'div'): string {
  if (low >= 1 && high >= 1) {
    return `${formatShortRatioBound(low)} -> ${formatShortRatioBound(high)} ${quoteShort}`;
  }
  // Natural inverted ratio: higher quote-per-base means fewer base units per 1 quote
  return `${formatShortRatioBound(high)} -> ${formatShortRatioBound(low)} : 1 ${quoteShort}`;
}

function smartDefaultQty(itemId: string, rates: CurrencyRatesSnapshot): number {
  const unitEx =
    itemId === 'exalted'
      ? 1
      : itemId === 'chaos'
        ? rates.chaosInExalted
        : itemId === 'divine'
          ? rates.divineInExalted
          : rates.exchangeCatalog?.[itemId]?.valueInExalted ?? rates.ratesInExalted[itemId] ?? 1;
  const divInEx = rates.divineInExalted > 0 ? rates.divineInExalted : 150;
  if (unitEx >= divInEx) return 1;
  if (unitEx >= 10) return 10;
  return 100;
}

function MiniSparkSvg({ series, delta }: { series: number[]; delta: number | null }) {
  if (series.length < 2) {
    return <span className="cep-spark-empty">-</span>;
  }
  const w = 48;
  const h = 16;
  const min = Math.min(...series);
  const max = Math.max(...series);
  const span = max - min || 1;
  const pts = series
    .map((v, i) => {
      const x = (i / (series.length - 1)) * w;
      const y = h - 2 - ((v - min) / span) * (h - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const color =
    delta === null ? '#c8a858' : delta >= 1 ? '#6bc477' : delta <= -1 ? '#e06464' : '#c8a858';
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function shortCurrencyUnitLabel(id: string, rates: CurrencyRatesSnapshot): string {
  if (id === 'divine') return 'div';
  if (id === 'chaos') return 'chaos';
  if (id === 'exalted') return 'ex';
  if (id === 'annul') return 'Annul';
  const name = rates.exchangeCatalog?.[id]?.name;
  if (!name) return id;
  if (name.length <= 14) return name;
  return `${name.slice(0, 12)}..`;
}

function resolveDisplayName(id: string, rates: CurrencyRatesSnapshot): string {
  return (
    rates.exchangeCatalog?.[id]?.name ??
    (id === 'exalted'
      ? 'Exalted Orb'
      : id === 'chaos'
        ? 'Chaos Orb'
        : id === 'divine'
          ? 'Divine Orb'
          : id === 'annul'
            ? 'Orb of Annulment'
            : id)
  );
}

function findExactCatalogMatch(
  rawText: string,
  rates: CurrencyRatesSnapshot,
): { id: string; name: string } | null {
  const needle = rawText.trim().toLowerCase();
  if (!needle) return null;
  const cores: Array<{ id: string; name: string }> = [
    { id: 'exalted', name: 'Exalted Orb' },
    { id: 'chaos', name: 'Chaos Orb' },
    { id: 'divine', name: 'Divine Orb' },
    { id: 'annul', name: 'Orb of Annulment' },
  ];
  for (const c of cores) {
    if (c.name.toLowerCase() === needle || c.id === needle) {
      return c;
    }
  }
  if (rates.exchangeCatalog) {
    for (const entry of Object.values(rates.exchangeCatalog)) {
      if (entry.name.trim().toLowerCase() === needle || entry.id.toLowerCase() === needle) {
        return { id: entry.id, name: entry.name };
      }
    }
  }
  return null;
}

function CurrencyAutocomplete({
  label,
  valueId,
  rates,
  staticData,
  onSelect,
}: {
  label: string;
  valueId: string;
  rates: CurrencyRatesSnapshot;
  staticData?: TradeStaticCategory[] | undefined;
  onSelect: (id: string) => void;
}) {
  const displayName = resolveDisplayName(valueId, rates);

  const [query, setQuery] = useState(displayName);
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const blurTimerRef = useRef<number | null>(null);

  const clearBlurTimer = () => {
    if (blurTimerRef.current !== null) {
      window.clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      setQuery(displayName);
    }
  }, [displayName, open]);

  useEffect(() => {
    return () => clearBlurTimer();
  }, []);

  const isExactCurrent = query.trim().toLowerCase() === displayName.trim().toLowerCase();

  const matches = useMemo<CurrencySearchEntry[]>(() => {
    if (!open) return [];
    const effectiveQuery = isExactCurrent ? '' : query;
    return searchExchangeCatalog(effectiveQuery, rates, staticData, 24);
  }, [isExactCurrent, open, query, rates, staticData]);

  useEffect(() => {
    setActiveIdx(0);
  }, [matches.length, query]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const el = listRef.current.children[activeIdx] as HTMLElement | undefined;
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIdx, open]);

  const commit = (id: string, name?: string) => {
    clearBlurTimer();
    const resolvedName = name ?? resolveDisplayName(id, rates);
    setQuery(resolvedName);
    setOpen(false);
    if (id !== valueId) {
      onSelect(id);
    }
  };

  const reconcileOrRestore = (raw: string) => {
    clearBlurTimer();
    const exact = findExactCatalogMatch(raw, rates);
    if (exact && exact.id !== valueId) {
      commit(exact.id, exact.name);
      return;
    }
    setOpen(false);
    setQuery(displayName);
  };

  useEffect(() => {
    if (!open) return;
    const handleOutside = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        reconcileOrRestore(query);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  });

  return (
    <div className="cep-picker" ref={containerRef}>
      <span className="cep-picker-label">{label}</span>
      <div className="cep-picker-box">
        {isExactCurrent && (
          <CurrencyIcon currency={valueId} staticData={staticData} size={18} reserveSlot />
        )}
        <input
          type="text"
          className="cep-picker-input"
          value={query}
          onFocus={(e) => {
            clearBlurTimer();
            setOpen(true);
            e.currentTarget.select();
          }}
          onClick={(e) => {
            clearBlurTimer();
            if (!open) {
              setOpen(true);
              e.currentTarget.select();
            }
          }}
          onBlur={(e) => {
            const valAtBlur = e.currentTarget.value;
            clearBlurTimer();
            blurTimerRef.current = window.setTimeout(() => {
              reconcileOrRestore(valAtBlur);
            }, 120);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              if (!open) {
                setOpen(true);
                return;
              }
              setActiveIdx((prev) => (matches.length > 0 ? (prev + 1) % matches.length : 0));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              if (!open) {
                setOpen(true);
                return;
              }
              setActiveIdx((prev) =>
                matches.length > 0 ? (prev - 1 + matches.length) % matches.length : 0,
              );
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (open && matches.length > 0) {
                const chosen = matches[activeIdx] ?? matches[0];
                if (chosen) {
                  commit(chosen.id, chosen.name);
                  return;
                }
              }
              reconcileOrRestore(query);
            } else if (e.key === 'Escape' && open) {
              e.preventDefault();
              e.stopPropagation();
              clearBlurTimer();
              setOpen(false);
              setQuery(displayName);
            }
          }}
          aria-label={label}
          aria-expanded={open}
        />
      </div>
      {open && matches.length > 0 && (
        <div className="cep-picker-dropdown" role="listbox" ref={listRef}>
          {matches.map((m, idx) => (
            <button
              key={m.id}
              type="button"
              role="option"
              aria-selected={idx === activeIdx}
              className={`cep-picker-option ${idx === activeIdx ? 'cep-picker-option-active' : ''}`}
              onMouseEnter={() => setActiveIdx(idx)}
              onMouseDown={(e) => {
                e.preventDefault();
                commit(m.id, m.name);
              }}
            >
              <span className="cep-picker-opt-left">
                <CurrencyIcon currency={m.id} staticData={staticData} size={20} reserveSlot />
                <span className="cep-picker-opt-name">{m.name}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function CurrencyExchangePanel({
  rates,
  exchangeSnapshot,
  staticData,
  initialTab = 'router',
  initialHaveId = 'divine',
  initialWantId = 'exalted',
  initialAmount = 1,
  liveSpreads = [],
  cameFromCard = false,
  backButtonLabel,
  backButtonTitle,
  onTabChange,
  onInspectCurrency,
  onBackToCard,
}: CurrencyExchangePanelProps) {
  const { t, locale } = useI18n();
  const [tab, setTab] = useState<ExchangePanelTab>(initialTab);
  const [haveId, setHaveId] = useState(initialHaveId);
  const [wantId, setWantId] = useState(initialWantId);
  const [amountInput, setAmountInput] = useState(String(initialAmount));
  const [qtyTouched, setQtyTouched] = useState(false);
  const [budget, setBudget] = useState<ExchangeBudgetFilter>('all');
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);

  const changeTab = (next: ExchangePanelTab) => {
    setTab(next);
    onTabChange?.(next);
  };

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (initialHaveId) setHaveId(initialHaveId);
  }, [initialHaveId]);

  useEffect(() => {
    if (initialWantId) setWantId(initialWantId);
  }, [initialWantId]);

  useEffect(() => {
    if (initialAmount > 0) {
      setAmountInput(String(initialAmount));
      setQtyTouched(false);
    }
  }, [initialAmount]);

  const handleSelectHave = (nextId: string) => {
    if (nextId === wantId) {
      setHaveId(wantId);
      setWantId(haveId);
      if (!qtyTouched && rates) {
        setAmountInput(String(smartDefaultQty(wantId, rates)));
      }
      return;
    }
    setHaveId(nextId);
    if (!qtyTouched && rates) {
      setAmountInput(String(smartDefaultQty(nextId, rates)));
    }
  };

  const handleSelectWant = (nextId: string) => {
    if (nextId === haveId) {
      setHaveId(wantId);
      setWantId(haveId);
      if (!qtyTouched && rates) {
        setAmountInput(String(smartDefaultQty(wantId, rates)));
      }
      return;
    }
    setWantId(nextId);
  };

  const parsedAmount = useMemo(() => {
    const cleaned = amountInput.replace(/[^\d.]/g, '');
    const n = Number.parseFloat(cleaned);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }, [amountInput]);

  const routes = useMemo(() => {
    if (!rates || tab !== 'router') return [];
    return findBestExchangeRoutes(
      haveId,
      wantId,
      parsedAmount,
      rates,
      exchangeSnapshot ?? undefined,
      undefined,
      locale,
    );
  }, [exchangeSnapshot, haveId, locale, parsedAmount, rates, tab, wantId]);

  const bestRouteId = useMemo(
    () => routes.find((r) => r.isBest)?.id ?? routes.find((r) => r.feasible)?.id ?? null,
    [routes],
  );

  useEffect(() => {
    setSelectedRouteId(bestRouteId);
  }, [bestRouteId, haveId, wantId, parsedAmount]);

  const selectedRoute = useMemo(
    () =>
      routes.find((r) => r.id === selectedRouteId && r.feasible) ??
      routes.find((r) => r.isBest) ??
      routes.find((r) => r.feasible) ??
      null,
    [routes, selectedRouteId],
  );

  const cleanOrder = useMemo(() => {
    if (!rates || tab !== 'router') return null;
    return computeCleanExchangeOrder(haveId, wantId, parsedAmount, rates, exchangeSnapshot ?? undefined);
  }, [exchangeSnapshot, haveId, parsedAmount, rates, tab, wantId]);

  const reserveRows = useMemo(() => {
    if (!rates || tab !== 'reserves') return [];
    return rankStoreOfValue(rates, { budget, limit: 15, locale });
  }, [budget, locale, rates, tab]);

  const spreadRows = useMemo(() => {
    if (!rates || tab !== 'spreads') return [];
    return rankSpreadOpportunities(rates, exchangeSnapshot ?? undefined, { limit: 15, locale });
  }, [exchangeSnapshot, locale, rates, tab]);

  const handleInvert = () => {
    setHaveId(wantId);
    setWantId(haveId);
    if (!qtyTouched && rates) {
      setAmountInput(String(smartDefaultQty(wantId, rates)));
    }
  };

  const nameForId = (id: string) =>
    rates?.exchangeCatalog?.[id]?.name ??
    (id === 'exalted'
      ? 'Exalted Orb'
      : id === 'chaos'
        ? 'Chaos Orb'
        : id === 'divine'
          ? 'Divine Orb'
          : id);

  const gggLoaded =
    exchangeSnapshot?.source === 'ggg-cdn' ||
    exchangeSnapshot?.source === 'cache' ||
    exchangeSnapshot?.source === 'stale-cache';

  const isUniformNinjaRoutes = routes.length > 0 && routes[0]?.isUniformNinjaFallback === true;
  const hasAnyGggRoute = routes.some((r) => r.source === 'ggg-cdn');
  const allRoutesGgg = routes.length > 0 && routes.every((r) => r.source === 'ggg-cdn');
  const directIsGggRoute = routes.some((r) => r.isDirect && r.source === 'ggg-cdn');

  const findLiveSpread = (idA: string, idB: string): ObservedLiveSpread | undefined => {
    const a = idA.trim().toLowerCase();
    const b = idB.trim().toLowerCase();
    return liveSpreads.find(
      (s) =>
        (s.wantId === a && s.haveId === b) ||
        (s.wantId === b && s.haveId === a),
    );
  };
  const routerLiveSpread = findLiveSpread(haveId, wantId);

  return (
    <section className="cep-panel" aria-label={t('cep.ariaLabel')}>
      <div className="cep-header">
        <div className="cep-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'router'}
            className={`cep-tab ${tab === 'router' ? 'cep-tab-active' : ''}`}
            onClick={() => changeTab('router')}
          >
            {t('cep.tabTrades')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'reserves'}
            className={`cep-tab ${tab === 'reserves' ? 'cep-tab-active' : ''}`}
            onClick={() => changeTab('reserves')}
          >
            {t('cep.tabMarket')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'spreads'}
            className={`cep-tab ${tab === 'spreads' ? 'cep-tab-active' : ''}`}
            onClick={() => changeTab('spreads')}
          >
            {t('cep.tabSpreads')}
          </button>
        </div>
        {cameFromCard && onBackToCard && (
          <button
            type="button"
            className="cep-back-btn"
            onClick={onBackToCard}
            title={backButtonTitle ?? t('cep.backBtnTitle')}
          >
            <ChevronLeftIcon size={12} />
            <span>{backButtonLabel ?? t('cep.backBtn')}</span>
          </button>
        )}
      </div>

      {!rates ? (
        <div className="cep-empty">{t('cep.loadingCatalog')}</div>
      ) : tab === 'router' ? (
        <div className="cep-body">
          <div className="cep-router-inputs">
            <CurrencyAutocomplete
              label={t('cep.iWant')}
              valueId={wantId}
              rates={rates}
              staticData={staticData}
              onSelect={handleSelectWant}
            />
            <button
              type="button"
              className="cep-swap-btn"
              onClick={handleInvert}
              title={t('cep.swapTitle')}
              aria-label={t('cep.swapTitle')}
            >
              <SwapIcon size={13} />
            </button>
            <CurrencyAutocomplete
              label={t('cep.iHave')}
              valueId={haveId}
              rates={rates}
              staticData={staticData}
              onSelect={handleSelectHave}
            />
          </div>

          <div className="cep-quick-row">
            <div className="cep-qty-wrap">
              <span className="cep-qty-label">
                {t('common.qty')} ({shortCurrencyUnitLabel(haveId, rates)})
              </span>
              <input
                type="text"
                inputMode="decimal"
                className="cep-qty-input mono"
                value={amountInput}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => {
                  setQtyTouched(true);
                  setAmountInput(e.target.value);
                }}
                aria-label={t('cep.qtyAria')}
              />
            </div>
            <div className="cep-pivot-chips">
              <span className="cep-target-label">{t('cep.targetLabel')}</span>
              {PIVOT_CHIPS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`cep-chip ${wantId === p.id ? 'cep-chip-active' : ''}`}
                  onClick={() => handleSelectWant(p.id)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {routerLiveSpread && (
            <div className="cep-live-note mono">
              {t('cep.liveSpreadBanner', {
                spread: routerLiveSpread.spreadPct.toFixed(1),
                ask: routerLiveSpread.bestAskRaw,
                bid: routerLiveSpread.bestBidRaw
                  ? t('cep.liveSpreadBidPart', { bid: routerLiveSpread.bestBidRaw })
                  : '',
              })}
            </div>
          )}

          {routes.length === 0 ? (
            <div className="cep-empty">{t('cep.pickTwo')}</div>
          ) : (
            <div className="cep-routes-list">
              {routes.map((route) => {
                const isEstimatedOnly = route.source === 'poe.ninja';
                const isSelected = selectedRoute?.id === route.id && route.feasible;
                const deltaText = !route.feasible
                  ? t('cep.routeUnavailable')
                  : route.isDirect
                    ? t('cep.routeRef')
                    : route.isUniformNinjaFallback
                      ? '0.0%'
                      : isEstimatedOnly || !directIsGggRoute
                        ? t('cep.routeEst')
                        : `${route.deltaPctVsDirect >= 0 ? '+' : ''}${route.deltaPctVsDirect.toFixed(1)}%`;
                const wantUnitLabel = shortCurrencyUnitLabel(wantId, rates);
                const haveUnitLabel = shortCurrencyUnitLabel(haveId, rates);
                const step1 = route.steps[0];
                const step2 = route.steps[1];
                return (
                  <button
                    key={route.id}
                    type="button"
                    disabled={!route.feasible}
                    aria-pressed={isSelected}
                    onClick={() => {
                      if (route.feasible) setSelectedRouteId(route.id);
                    }}
                    className={`cep-route-card ${route.isBest ? 'cep-route-best' : ''} ${
                      isSelected ? 'cep-route-selected' : ''
                    } ${route.goldWarning ? 'cep-route-warn' : ''} ${
                      !route.feasible ? 'cep-route-infeasible' : ''
                    }`}
                  >
                    <div className="cep-route-top">
                      <span className="cep-route-label">
                        {route.label}
                        {route.isBest && <span className="cep-best-tag">{t('cep.routeOptimal')}</span>}
                        {hasAnyGggRoute && isEstimatedOnly && route.feasible && (
                          <span
                            className="cep-source-tag cep-source-est"
                            title={t('cep.routeEstTitle')}
                          >
                            {t('cep.routeEst')}
                          </span>
                        )}
                      </span>
                      <span className="cep-route-out mono">
                        {route.feasible
                          ? `${formatQtyOutput(route.estimatedWantAmount)} ${wantUnitLabel}`
                          : `Min. ~${route.minRequiredHave ?? '?'} ${haveUnitLabel}`}
                      </span>
                    </div>
                    {route.feasible && !route.isDirect && step1 && step2 && (
                      <div className="cep-route-steps mono">
                        <span>
                          1) {step1.haveQty} {step1.haveName} -&gt; {step1.wantQty} {step1.wantName}
                        </span>
                        <span className="cep-route-steps-sep">·</span>
                        <span>
                          2) {step2.haveQty} {step2.haveName} -&gt; {step2.wantQty} {step2.wantName}
                        </span>
                      </div>
                    )}
                    <div className="cep-route-meta mono">
                      <span
                        className={
                          !route.feasible ||
                          route.isDirect ||
                          route.isUniformNinjaFallback ||
                          isEstimatedOnly ||
                          !directIsGggRoute
                            ? 'cep-meta-muted'
                            : route.deltaPctVsDirect > 0
                              ? 'cep-meta-up'
                              : route.deltaPctVsDirect < 0
                                ? 'cep-meta-down'
                                : 'cep-meta-muted'
                        }
                      >
                        {deltaText}
                      </span>
                      {route.feasible && <span>Gold ~{formatGoldCompact(route.totalGoldCost)}</span>}
                      <span className={`cep-liq-dot cep-liq-${route.minLiquidity}`}>
                        Liq. {route.minLiquidityLabel}
                      </span>
                    </div>
                    {route.warningMessage && (
                      <div className="cep-route-warning">
                        <WarningIcon size={11} />
                        <span>{route.warningMessage}</span>
                      </div>
                    )}
                  </button>
                );
              })}
              <div className="cep-uniform-note">
                {allRoutesGgg
                  ? t('cep.routeNoteAllGgg')
                  : hasAnyGggRoute
                    ? t('cep.routeNoteMixed')
                    : t('cep.routeNoteNinja')}
              </div>
            </div>
          )}

          {selectedRoute && !selectedRoute.isDirect && selectedRoute.feasible && selectedRoute.steps.length === 2 ? (
            <div className="cep-order-box">
              <div className="cep-order-title">
                {t('cep.orderTitleRoute', { label: selectedRoute.label.toUpperCase() })}
              </div>
              <div className="cep-order-grid">
                {selectedRoute.steps.map((step) => (
                  <div
                    key={step.index}
                    className={`cep-order-card ${step.index === 2 ? 'cep-order-card-limit' : ''}`}
                  >
                    <div className="cep-order-head">
                      <span>{step.label}</span>
                      <span className="cep-order-gold mono">~{formatGoldCompact(step.goldCost)}</span>
                    </div>
                    <div className="cep-order-pair mono">
                      <span>
                        {t('cep.iHave')}: <strong>{step.haveQty}</strong> {step.haveName}
                      </span>
                      <span>
                        {t('cep.iWant')}: <strong>{step.wantQty}</strong> {step.wantName}
                      </span>
                    </div>
                    <div className="cep-order-sub mono">
                      {formatStepRate(step.unitRate, step.haveName, step.wantName)}
                    </div>
                  </div>
                ))}
              </div>
              {selectedRoute.leftoverHave !== undefined && (
                <div className="cep-uniform-note">
                  {t('cep.orderLeftover', {
                    qty: selectedRoute.leftoverHave,
                    unit: shortCurrencyUnitLabel(haveId, rates),
                  })}
                </div>
              )}
            </div>
          ) : (
            cleanOrder && (
              <div className="cep-order-box">
                <div className="cep-order-title">{t('cep.orderTitleDirect')}</div>
                <div className="cep-order-grid">
                  <div className="cep-order-card">
                    <div className="cep-order-head">{t('cep.orderDirect')}</div>
                    <div className="cep-order-pair mono">
                      <span>
                        {t('cep.iWant')}: <strong>{cleanOrder.direct.wantQty}</strong>
                      </span>
                      <span>
                        {t('cep.iHave')}: <strong>{cleanOrder.direct.haveQty}</strong>
                      </span>
                    </div>
                    <div className="cep-order-sub mono">{cleanOrder.direct.formattedRatio}</div>
                  </div>
                  <div className="cep-order-card cep-order-card-limit">
                    <div className="cep-order-head">
                      <span>{t('cep.orderLimit')}</span>
                      {cleanOrder.limit.gainPctVsDirect > 0 && (
                        <span className="cep-limit-gain mono">
                          +{cleanOrder.limit.gainPctVsDirect.toFixed(1)}%
                        </span>
                      )}
                    </div>
                    <div className="cep-order-pair mono">
                      <span>
                        {t('cep.iWant')}: <strong>{cleanOrder.limit.wantQty}</strong>
                      </span>
                      <span>
                        {t('cep.iHave')}: <strong>{cleanOrder.limit.haveQty}</strong>
                      </span>
                    </div>
                    <div className="cep-order-sub mono">
                      {cleanOrder.limit.isConservativeFallback
                        ? t('cep.orderFallbackLimit')
                        : cleanOrder.limit.spreadPct !== undefined
                          ? t('cep.orderLimitGap', {
                              ratio: cleanOrder.limit.formattedRatio,
                              spread: cleanOrder.limit.spreadPct.toFixed(1),
                            })
                          : cleanOrder.limit.formattedRatio}
                    </div>
                  </div>
                </div>
                {cleanOrder.direct.belowOneUnitWarning && (
                  <div className="cep-order-warn">
                    <WarningIcon size={11} />
                    <span>
                      {t('cep.orderBelowOne', {
                        qty: cleanOrder.direct.requestedHaveAmount ?? parsedAmount,
                        min: cleanOrder.direct.haveQty,
                      })}
                    </span>
                  </div>
                )}
              </div>
            )
          )}
        </div>
      ) : tab === 'reserves' ? (
        <div className="cep-body">
          <div className="cep-filter-pills">
            {BUDGET_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`cep-chip ${budget === f.id ? 'cep-chip-active' : ''}`}
                onClick={() => setBudget(f.id)}
              >
                {t(f.labelKey)}
              </button>
            ))}
          </div>
          {reserveRows.length === 0 ? (
            <div className="cep-empty">{t('cep.marketEmpty')}</div>
          ) : (
            <div className="cep-list-wrap">
              <div className="cep-col-head cep-col-head-reserves">
                <span />
                <span>{t('cep.colCurrency')}</span>
                <span className="cep-align-right">{t('cep.colPrice')}</span>
                <span className="cep-align-right">{t('cep.col7dVsDiv')}</span>
                <span className="cep-align-center" title={t('cep.colLiqTitle')}>
                  Liq.
                </span>
              </div>
              <div className="cep-list">
                {reserveRows.map((row) => {
                  const deltaStr =
                    row.delta7dVsDiv !== null
                      ? `${row.delta7dVsDiv >= 0 ? '+' : ''}${row.delta7dVsDiv.toFixed(1)}%`
                      : '-';
                  const liqTitle =
                    row.liquidity === 'high' ? t('cep.liqHighTitle') : t('cep.liqMedTitle');
                  return (
                    <div key={row.id} className="cep-list-row">
                      <button
                        type="button"
                        className="cep-list-main"
                        onClick={() => onInspectCurrency(row.id, row.name, row.category)}
                        title={t('cep.openCardTitle', { name: row.name })}
                      >
                        <CurrencyIcon currency={row.id} staticData={staticData} size={20} reserveSlot />
                        <span className="cep-row-name">{row.name}</span>
                        <span className="cep-row-price mono">
                          {formatUnitCompact(row.unitExalted, row.unitDivine)}
                        </span>
                        <span className="cep-row-trend-cell">
                          <MiniSparkSvg series={row.sparklineSeries} delta={row.delta7dVsDiv} />
                          <span
                            className={`cep-row-delta mono ${
                              row.delta7dVsDiv === null
                                ? 'cep-meta-muted'
                                : row.delta7dVsDiv >= 1
                                  ? 'cep-meta-up'
                                  : row.delta7dVsDiv <= -1
                                    ? 'cep-meta-down'
                                    : 'cep-meta-muted'
                            }`}
                          >
                            {deltaStr}
                          </span>
                        </span>
                        <span className={`cep-row-liq cep-liq-${row.liquidity}`} title={liqTitle}>
                          {row.liquidity === 'high' ? 'H' : 'M'}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="cep-row-route-btn"
                        title={t('cep.sendToTradesTitle', { name: row.name })}
                        aria-label={t('cep.sendToTradesAria', { name: row.name })}
                        onClick={() => {
                          setWantId(row.id);
                          if (haveId === row.id) {
                            const nextHave = row.id === 'divine' ? 'exalted' : 'divine';
                            setHaveId(nextHave);
                            setAmountInput(String(smartDefaultQty(nextHave, rates)));
                          }
                          changeTab('router');
                        }}
                      >
                        <SwapIcon size={11} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="cep-body">
          {spreadRows.length === 0 ? (
            <div className="cep-empty">
              {gggLoaded ? t('cep.spreadsEmptyGgg') : t('cep.spreadsEmptyNoGgg')}
            </div>
          ) : (
            <div className="cep-list-wrap">
              <div className="cep-col-head cep-col-head-spreads">
                <span />
                <span>{t('cep.colCurrency')}</span>
                <span className="cep-align-center">{t('cep.colPair')}</span>
                <span className="cep-align-right">{t('cep.colRangeAvg')}</span>
                <span className="cep-align-right" title={t('cep.colGap1hTitle')}>
                  {t('cep.colGap1h')}
                </span>
                <span className="cep-align-center" title={t('cep.colLiqTitle')}>
                  Liq.
                </span>
              </div>
              <div className="cep-list">
                {spreadRows.map((row) => {
                  const liqTitle =
                    row.liquidity === 'high' ? t('cep.liqHighTitle') : t('cep.liqMedTitle');
                  const vwapText = formatShortRatioBound(row.vwapRatio);
                  const liveForRow = findLiveSpread(row.id, row.quoteCurrency);
                  return (
                    <div key={row.id} className="cep-list-row cep-spread-row">
                      <button
                        type="button"
                        className="cep-spread-main"
                        onClick={() => onInspectCurrency(row.id, nameForId(row.id), row.category)}
                        title={
                          row.isLowballWick
                            ? t('cep.lowballTooltip', { name: row.name, vol: row.hourlyValueEx })
                            : t('cep.spreadRowTitle', { name: row.name, vol: row.hourlyValueEx })
                        }
                      >
                        <CurrencyIcon currency={row.id} staticData={staticData} size={20} reserveSlot />
                        <span className="cep-row-name">{row.name}</span>
                        <span className="cep-spread-pair mono">{row.quoteShort}</span>
                        <span className="cep-spread-range-col mono">
                          <span className="cep-spread-range">
                            {formatSpreadRange(row.lowestRatio, row.highestRatio, row.quoteShort)}
                          </span>
                          <span className="cep-spread-vwap">
                            {t('cep.avgShort', { val: vwapText })}
                            {row.isLowballWick && (
                              <span
                                className="cep-lowball-dot"
                                title={t('cep.lowballDotTitle')}
                              >
                                !
                              </span>
                            )}
                          </span>
                        </span>
                        <span
                          className={`cep-spread-pct mono ${row.isLowballWick ? 'cep-spread-pct-warn' : ''}`}
                          title={
                            liveForRow
                              ? t('cep.liveGapTitle', { spread: liveForRow.spreadPct.toFixed(1) })
                              : undefined
                          }
                        >
                          {row.spreadPct.toFixed(1)}%
                          {liveForRow && (
                            <span className="cep-live-pill">
                              {t('cep.livePill', { spread: liveForRow.spreadPct.toFixed(1) })}
                            </span>
                          )}
                        </span>
                        <span className={`cep-row-liq cep-liq-${row.liquidity}`} title={liqTitle}>
                          {row.liquidity === 'high' ? 'H' : 'M'}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="cep-row-route-btn"
                        title={t('cep.sendToTradesTitle', { name: row.name })}
                        onClick={() => {
                          setHaveId(row.id);
                          setWantId(row.quoteCurrency);
                          setAmountInput(String(smartDefaultQty(row.id, rates)));
                          changeTab('router');
                        }}
                      >
                        <SwapIcon size={11} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
