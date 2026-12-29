import { useEffect, useMemo, useRef, useState } from 'react';
import {
  activateOppositeQtySide,
  analyzeLiveOrderbook,
  buildReadyOrder,
  evaluateLivePairCurrencyChoice,
  findBestExchangeRoutes,
  rankSpreadOpportunities,
  rankStoreOfValue,
  reorientOrderbook,
  resolvePivotReferenceSide,
  resolveSmartDefaultPairState,
  searchExchangeCatalog,
  swapExchangePair,
  type CurrencyExchangeSnapshot,
  type CurrencyRatesSnapshot,
  type CurrencySearchEntry,
  type CurrencyTargetName,
  type ExchangeBudgetFilter,
  type ExchangeQtySide,
  type ParsedExchangeOrderbook,
  type ParsedOrderbookCurrency,
  type TradeStaticCategory,
} from '@poe2-pricecheck/core';
import { useI18n, type TranslationKey } from '../i18n/index.js';
import { formatGoldCompact } from './CurrencyCard.js';
import { CurrencyIcon } from './CurrencyIcon.js';
import { ChevronLeftIcon, SwapIcon, WarningIcon } from './Icons.js';
import {
  OrderbookCard,
  type ConfirmStrategyPayload,
} from './OrderbookCard.js';
import type { OptimizerLiveOffersContext } from './CurrencyOptimizerTab.js';
import type { CursorOcrPayload } from '../adapters/tauri-win32.js';
import type { ObservedLiveSpread } from '../services/pricecheck-service.js';
import {
  findFallbackLiveOrderbook,
  findLiveOrderbookForPair,
  resolveReturnToLiveBookSelection,
  storeLiveOrderbookInCache,
  type LiveBookFallbackNotice,
  type LiveOrderbooksByPair,
} from '../utils/live-orderbook-cache.js';

export type ExchangePanelTab = 'live' | 'router' | 'reserves' | 'spreads';

const FRESH_LIVE_BOOK_TTL_MS = 3 * 60 * 1000;

interface CurrencyExchangePanelProps {
  rates: CurrencyRatesSnapshot | null;
  exchangeSnapshot: CurrencyExchangeSnapshot | null;
  staticData?: TradeStaticCategory[];
  initialTab?: ExchangePanelTab;
  initialHaveId?: string;
  initialWantId?: string;
  initialAmount?: number;
  initialQtySide?: ExchangeQtySide;
  /** Opportunistic live orderbook spreads observed during this session (TTL 3 min) */
  liveSpreads?: readonly ObservedLiveSpread[];
  /** Live scanned orderbook from Ange (matched against active pair) */
  liveOrderbook?: ParsedExchangeOrderbook | null | undefined;
  /** Per-pair cache of scanned live orderbooks so switching tabs/currencies never loses scans */
  liveOrderbooksByPair?: LiveOrderbooksByPair | undefined;
  liveOrderbookUpdatedAt?: number | null | undefined;
  liveOrderbookOcrDebug?: CursorOcrPayload | null | undefined;
  liveOrderbookHourlySpreadPct?: number | undefined;
  /** Optional Optimizer context preserved when opening Live Book */
  optimizerContext?: OptimizerLiveOffersContext | null | undefined;
  /** True when opened from a CurrencyCard or Optimizer so we display the return button */
  cameFromCard?: boolean;
  /** Optional custom label for the return button (defaults to Card) */
  backButtonLabel?: string | undefined;
  /** Optional custom tooltip for the return button */
  backButtonTitle?: string | undefined;
  onTabChange?: (tab: ExchangePanelTab) => void;
  onPairStateChange?: (next: {
    wantId: string;
    haveId: string;
    qty: number;
    qtySide: ExchangeQtySide;
  }) => void;
  onChangeLiveOrderbookPair?: (
    want: ParsedOrderbookCurrency | undefined,
    have: ParsedOrderbookCurrency | undefined,
  ) => void;
  onBackToOptimizer?: (() => void) | undefined;
  onValidateOptimizerProceeds?:
    | ((
        rowKey: string,
        currency: CurrencyTargetName,
        amount: number,
        meta?: {
          block: 1 | 2;
          actualSoldQty: number;
          paidCurrency: string;
          receivedCurrency: string;
        },
      ) => void)
    | undefined;
  onConfirmStrategy?: ((payload: ConfirmStrategyPayload) => void) | undefined;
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
  qtyValue,
  qtyActive,
  qtyFlash,
  qtyAriaLabel,
  onQtyFocus,
  onQtyChange,
}: {
  label: string;
  valueId: string;
  rates: CurrencyRatesSnapshot;
  staticData?: TradeStaticCategory[] | undefined;
  onSelect: (id: string) => void;
  qtyValue?: string;
  qtyActive?: boolean;
  qtyFlash?: boolean;
  qtyAriaLabel?: string;
  onQtyFocus?: () => void;
  onQtyChange?: (raw: string) => void;
}) {
  const displayName = resolveDisplayName(valueId, rates);

  const [query, setQuery] = useState(displayName);
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const blurTimerRef = useRef<number | null>(null);
  const selectAllOnMouseUpRef = useRef(false);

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
      <div className={`cep-picker-box ${qtyActive ? 'cep-picker-box-active' : ''}`}>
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
        {qtyValue !== undefined && onQtyChange && (
          <div className={`cep-inline-qty-wrap ${qtyActive ? 'cep-inline-qty-wrap-active' : 'cep-inline-qty-wrap-est'} ${qtyFlash ? 'cep-inline-qty-flash' : ''}`}>
            {!qtyActive && (
              <span className="cep-inline-eq mono" aria-hidden="true">=</span>
            )}
            <input
              type="text"
              inputMode="decimal"
              className={`cep-inline-qty mono ${qtyActive ? 'cep-inline-qty-active' : 'cep-inline-qty-est'}`}
              value={qtyValue}
              aria-label={qtyAriaLabel ?? label}
              onMouseDown={(e) => {
                e.stopPropagation();
                if (!qtyActive) {
                  // Remember this click triggered a focus switch so onMouseUp preserves select-all
                  selectAllOnMouseUpRef.current = true;
                }
              }}
              onFocus={(e) => {
                onQtyFocus?.();
                const el = e.currentTarget;
                requestAnimationFrame(() => el.select());
              }}
              onMouseUp={(e) => {
                if (selectAllOnMouseUpRef.current) {
                  selectAllOnMouseUpRef.current = false;
                  e.preventDefault();
                  e.currentTarget.select();
                }
              }}
              onChange={(e) => onQtyChange(e.target.value)}
            />
          </div>
        )}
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

function resolveItemCategory(id: string, rates: CurrencyRatesSnapshot): string {
  return rates.exchangeCatalog?.[id]?.category ?? 'Currency';
}

function buildCurrencyPresets(
  qtySide: ExchangeQtySide,
  haveId: string,
  wantId: string,
  rates: CurrencyRatesSnapshot,
  optimizerQty?: number,
): number[] {
  const haveEx =
    haveId === 'exalted'
      ? 1
      : haveId === 'chaos'
        ? rates.chaosInExalted
        : haveId === 'divine'
          ? rates.divineInExalted
          : rates.exchangeCatalog?.[haveId]?.valueInExalted ?? rates.ratesInExalted[haveId] ?? 1;
  const wantEx =
    wantId === 'exalted'
      ? 1
      : wantId === 'chaos'
        ? rates.chaosInExalted
        : wantId === 'divine'
          ? rates.divineInExalted
          : rates.exchangeCatalog?.[wantId]?.valueInExalted ?? rates.ratesInExalted[wantId] ?? 1;
  const ratio = haveEx > 0 ? wantEx / haveEx : 1;

  let base: number[];
  if (qtySide === 'want' && ratio > 5) {
    base = [1, 2, 5, 10];
  } else if (qtySide === 'have' && ratio > 5) {
    base = [100, 500, 1000, 5000];
  } else {
    base = [1, 10, 50, 100];
  }

  if (optimizerQty && optimizerQty > 0) {
    const q = Math.round(optimizerQty);
    if (!base.includes(q)) {
      return [q, ...base.slice(0, 3)];
    }
  }
  return base;
}

function formatSmartOrderQty(val: number): string {
  if (!Number.isFinite(val)) return '0';
  return Math.round(val)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function resolveMatchingOrderbook(
  rawBook: ParsedExchangeOrderbook | null | undefined,
  wantId: string,
  haveId: string,
  rates: CurrencyRatesSnapshot,
): { book: ParsedExchangeOrderbook; hasLevels: boolean } {
  const wNorm = wantId.trim().toLowerCase();
  const hNorm = haveId.trim().toLowerCase();
  if (rawBook && rawBook.wantCurrency && rawBook.haveCurrency) {
    const bw = rawBook.wantCurrency.id.trim().toLowerCase();
    const bh = rawBook.haveCurrency.id.trim().toLowerCase();
    const hasLevels = rawBook.available.length > 0 || rawBook.competing.length > 0;
    if (bw === wNorm && bh === hNorm) {
      return { book: rawBook, hasLevels };
    }
    if (bw === hNorm && bh === wNorm) {
      return { book: reorientOrderbook(rawBook), hasLevels };
    }
  }

  // Fallback empty seeded book matching the shared pair state
  const wantName = resolveDisplayName(wantId, rates);
  const haveName = resolveDisplayName(haveId, rates);
  return {
    hasLevels: false,
    book: {
      wantCurrency: {
        id: wantId,
        name: wantName,
        category: resolveItemCategory(wantId, rates),
        confidence: 1,
        matchedLine: wantName,
      },
      haveCurrency: {
        id: haveId,
        name: haveName,
        category: resolveItemCategory(haveId, rates),
        confidence: 1,
        matchedLine: haveName,
      },
      available: [],
      competing: [],
      panelBounds: { left: 0, right: 0, top: 0, bottom: 0 },
      ratioColumnSplitX: 0,
      rawAvailableCount: 0,
      rawCompetingCount: 0,
    },
  };
}

export function CurrencyExchangePanel({
  rates,
  exchangeSnapshot,
  staticData,
  initialTab = 'router',
  initialHaveId = 'divine',
  initialWantId = 'exalted',
  initialAmount = 1,
  initialQtySide = 'have',
  liveSpreads = [],
  liveOrderbook,
  liveOrderbooksByPair,
  liveOrderbookUpdatedAt,
  liveOrderbookOcrDebug,
  liveOrderbookHourlySpreadPct,
  optimizerContext,
  cameFromCard = false,
  backButtonLabel,
  backButtonTitle,
  onTabChange,
  onPairStateChange,
  onChangeLiveOrderbookPair,
  onBackToOptimizer,
  onValidateOptimizerProceeds,
  onConfirmStrategy,
  onInspectCurrency,
  onBackToCard,
}: CurrencyExchangePanelProps) {
  const { t, locale } = useI18n();
  const [tab, setTab] = useState<ExchangePanelTab>(initialTab);
  const [haveId, setHaveId] = useState(initialHaveId);
  const [wantId, setWantId] = useState(initialWantId);
  const [qtySide, setQtySide] = useState<ExchangeQtySide>(initialQtySide);
  const [amountInput, setAmountInput] = useState(String(initialAmount));
  const [qtyTouched, setQtyTouched] = useState(false);
  const [budget, setBudget] = useState<ExchangeBudgetFilter>('all');
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [estFlashActive, setEstFlashActive] = useState(false);
  const [liveFallbackNotice, setLiveFallbackNotice] = useState<LiveBookFallbackNotice | null>(null);
  const estFlashTimerRef = useRef<number | null>(null);
  const prevEstRef = useRef<{ side: ExchangeQtySide; text: string; pair: string } | null>(null);
  // Track last state emitted upward so parent echo props never race with local focus switches
  const lastEmittedRef = useRef<{
    wantId: string;
    haveId: string;
    qty: number;
    qtySide: ExchangeQtySide;
  } | null>(null);

  const effectiveCache = useMemo<LiveOrderbooksByPair>(() => {
    const base = liveOrderbooksByPair ?? {};
    if (
      liveOrderbook &&
      liveOrderbook.wantCurrency &&
      liveOrderbook.haveCurrency &&
      (liveOrderbook.available.length > 0 || liveOrderbook.competing.length > 0)
    ) {
      return storeLiveOrderbookInCache(
        base,
        liveOrderbook,
        liveOrderbookUpdatedAt ?? Date.now(),
        liveOrderbookOcrDebug ?? null,
      );
    }
    return base;
  }, [liveOrderbook, liveOrderbookOcrDebug, liveOrderbookUpdatedAt, liveOrderbooksByPair]);

  const changeTab = (next: ExchangePanelTab) => {
    if (next === 'live' && tab !== 'live' && rates) {
      const resolution = resolveReturnToLiveBookSelection(
        effectiveCache,
        { wantId, haveId, qty: parsedAmount, qtySide },
        (id) => resolveDisplayName(id, rates),
      );
      if (!resolution.matched && resolution.entry && resolution.fallbackNotice) {
        setWantId(resolution.nextState.wantId);
        setHaveId(resolution.nextState.haveId);
        setQtySide(resolution.nextState.qtySide);
        setAmountInput(String(resolution.nextState.qty));
        emitPairState(
          resolution.nextState.wantId,
          resolution.nextState.haveId,
          resolution.nextState.qty,
          resolution.nextState.qtySide,
        );
        setLiveFallbackNotice(resolution.fallbackNotice);
      } else {
        setLiveFallbackNotice(null);
      }
    } else if (next !== 'live') {
      setLiveFallbackNotice(null);
    }
    setTab(next);
    onTabChange?.(next);
  };

  useEffect(() => {
    return () => {
      if (estFlashTimerRef.current !== null) {
        window.clearTimeout(estFlashTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!initialHaveId) return;
    if (lastEmittedRef.current?.haveId === initialHaveId) return;
    setHaveId(initialHaveId);
  }, [initialHaveId]);

  useEffect(() => {
    if (!initialWantId) return;
    if (lastEmittedRef.current?.wantId === initialWantId) return;
    setWantId(initialWantId);
  }, [initialWantId]);

  useEffect(() => {
    if (lastEmittedRef.current?.qtySide === initialQtySide) return;
    setQtySide(initialQtySide);
  }, [initialQtySide]);

  useEffect(() => {
    if (!(initialAmount > 0)) return;
    if (lastEmittedRef.current && Math.abs(lastEmittedRef.current.qty - initialAmount) < 1e-6) {
      return;
    }
    setAmountInput(String(initialAmount));
    setQtyTouched(false);
  }, [initialAmount]);

  const parsedAmount = useMemo(() => {
    const cleaned = amountInput.replace(/[^\d.,]/g, '').replace(',', '.');
    const n = Number.parseFloat(cleaned);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }, [amountInput]);

  const emitPairState = (
    nextWant: string,
    nextHave: string,
    nextQty: number,
    nextSide: ExchangeQtySide,
  ) => {
    lastEmittedRef.current = {
      wantId: nextWant,
      haveId: nextHave,
      qty: nextQty,
      qtySide: nextSide,
    };
    onPairStateChange?.({
      wantId: nextWant,
      haveId: nextHave,
      qty: nextQty,
      qtySide: nextSide,
    });
  };

  const applySmartPairChange = (nextWant: string, nextHave: string) => {
    setWantId(nextWant);
    setHaveId(nextHave);
    if (!qtyTouched && rates && !optimizerContext) {
      const smart = resolveSmartDefaultPairState(nextHave, nextWant, rates);
      setQtySide(smart.qtySide);
      setAmountInput(String(smart.qty));
      emitPairState(nextWant, nextHave, smart.qty, smart.qtySide);
    } else {
      emitPairState(nextWant, nextHave, parsedAmount, qtySide);
    }
  };

  const handleSelectHave = (nextId: string) => {
    if (nextId === wantId) {
      handleInvert();
      return;
    }
    applySmartPairChange(wantId, nextId);
  };

  const handleSelectWant = (nextId: string) => {
    if (nextId === haveId) {
      handleInvert();
      return;
    }
    applySmartPairChange(nextId, haveId);
  };

  const handleSelectPreset = (preset: number) => {
    setQtyTouched(true);
    setAmountInput(String(preset));
    emitPairState(wantId, haveId, preset, qtySide);
  };

  const pivotRefSide = useMemo(
    () => resolvePivotReferenceSide(haveId, wantId),
    [haveId, wantId],
  );
  const activePivotChipId = pivotRefSide === 'want' ? wantId : haveId;

  const handleSelectPivotChip = (chipId: 'exalted' | 'chaos' | 'divine') => {
    setLiveFallbackNotice(null);
    if (pivotRefSide === 'want') {
      handleSelectWant(chipId);
    } else {
      handleSelectHave(chipId);
    }
  };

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
      qtySide,
    );
  }, [exchangeSnapshot, haveId, locale, parsedAmount, qtySide, rates, tab, wantId]);

  const currencyChoice = useMemo(() => {
    if (!rates || tab !== 'router' || haveId === wantId) return null;
    return evaluateLivePairCurrencyChoice({
      wantName: resolveDisplayName(wantId, rates),
      haveName: resolveDisplayName(haveId, rates),
      qty: parsedAmount,
      qtySide,
      rates,
      ...(exchangeSnapshot ? { exchangeSnapshot } : {}),
      ...(staticData ? { staticData } : {}),
      locale,
    });
  }, [exchangeSnapshot, haveId, locale, parsedAmount, qtySide, rates, staticData, tab, wantId]);

  const bestRouteId = useMemo(
    () => routes.find((r) => r.isBest)?.id ?? routes.find((r) => r.feasible)?.id ?? null,
    [routes],
  );

  useEffect(() => {
    setSelectedRouteId(bestRouteId);
  }, [bestRouteId, haveId, wantId, parsedAmount, qtySide]);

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
    return buildReadyOrder({
      haveId,
      wantId,
      qty: parsedAmount,
      qtySide,
      rates,
      exchangeSnapshot: exchangeSnapshot ?? undefined,
    });
  }, [exchangeSnapshot, haveId, parsedAmount, qtySide, rates, tab, wantId]);

  const matchingBook = useMemo(() => {
    if (!rates) return null;
    const cachedExact = findLiveOrderbookForPair(effectiveCache, wantId, haveId);
    if (cachedExact) {
      return {
        book: cachedExact.orderbook,
        hasLevels: true,
        updatedAt: cachedExact.updatedAt,
        ocrDebug: cachedExact.ocrDebug ?? null,
      };
    }
    const fallback = resolveMatchingOrderbook(liveOrderbook, wantId, haveId, rates);
    return {
      ...fallback,
      updatedAt: fallback.hasLevels ? liveOrderbookUpdatedAt ?? null : null,
      ocrDebug: fallback.hasLevels ? liveOrderbookOcrDebug ?? null : null,
    };
  }, [effectiveCache, haveId, liveOrderbook, liveOrderbookOcrDebug, liveOrderbookUpdatedAt, rates, wantId]);

  const fallbackBookForEmptyState = useMemo(() => {
    if (matchingBook?.hasLevels) return null;
    return findFallbackLiveOrderbook(effectiveCache, wantId, haveId);
  }, [effectiveCache, haveId, matchingBook?.hasLevels, wantId]);

  const restoreLastBookInfo = useMemo(() => {
    if (!fallbackBookForEmptyState || !rates) return null;
    const fb = fallbackBookForEmptyState;
    const fbWant = fb.orderbook.wantCurrency;
    const fbHave = fb.orderbook.haveCurrency;
    if (!fbWant || !fbHave) return null;
    const resolution = resolveReturnToLiveBookSelection(
      effectiveCache,
      { wantId, haveId, qty: parsedAmount, qtySide },
      (id) => resolveDisplayName(id, rates),
    );
    const shortShown =
      resolution.fallbackNotice?.shownCurrencyId === 'chaos'
        ? 'Chaos'
        : resolution.fallbackNotice?.shownCurrencyId === 'divine'
          ? 'Divine'
          : resolution.fallbackNotice?.shownCurrencyId === 'exalted'
            ? 'Exalt'
            : resolution.fallbackNotice?.shownCurrencyName ?? fbWant.name;
    const timeStr = new Date(fb.updatedAt).toLocaleTimeString(
      locale === 'fr' ? 'fr-FR' : 'en-US',
      { hour: '2-digit', minute: '2-digit', second: '2-digit' },
    );
    return {
      label: t('obc.restoreLastBook', { curr: shortShown, time: timeStr }),
      nextState: resolution.nextState,
    };
  }, [effectiveCache, fallbackBookForEmptyState, haveId, locale, parsedAmount, qtySide, rates, t, wantId]);

  const hasFreshLiveBookForPair = Boolean(
    matchingBook?.hasLevels &&
      matchingBook.updatedAt &&
      Date.now() - matchingBook.updatedAt <= FRESH_LIVE_BOOK_TTL_MS,
  );

  // Clear fallback banner automatically if user scans/switches to a pair with its own live book
  useEffect(() => {
    if (
      liveFallbackNotice &&
      findLiveOrderbookForPair(
        effectiveCache,
        liveFallbackNotice.unscannedCurrencyId,
        pivotRefSide === 'want' ? haveId : wantId,
      )
    ) {
      setLiveFallbackNotice(null);
    }
  }, [effectiveCache, haveId, liveFallbackNotice, pivotRefSide, wantId]);

  // Estimate opposite side qty dynamically from the active optimal route (in Routes)
  // or the recommended / instant strategy (in Live Book), falling back cleanly to rates/order.
  const estimatedOppositeText = useMemo(() => {
    if (!rates || haveId === wantId) return '';
    const fmtEst = (val: number): string => {
      if (!Number.isFinite(val) || val <= 0) return '';
      if (val >= 100) return String(Math.round(val));
      if (val >= 10) return (Math.round(val * 10) / 10).toString().replace(/\.0$/, '');
      if (val >= 1) return (Math.round(val * 100) / 100).toString().replace(/\.?0+$/, '');
      return (Math.round(val * 1000) / 1000).toString().replace(/\.?0+$/, '');
    };

    if (tab === 'live' && hasFreshLiveBookForPair && matchingBook) {
      const liveAnalysis = analyzeLiveOrderbook(matchingBook.book, {
        qty: Math.max(1, Math.round(parsedAmount)),
        qtySide,
        locale,
      });
      const rec =
        liveAnalysis.strategies.find((s) => s.isRecommended && s.available) ??
        liveAnalysis.strategies.find((s) => s.kind === 'instant' && s.available);
      if (rec) {
        if (qtySide === 'have') {
          const val =
            rec.haveQty === Math.max(1, Math.round(parsedAmount))
              ? rec.wantQty
              : parsedAmount * rec.effectiveWantPerHave;
          return fmtEst(val);
        }
        const val =
          rec.wantQty === Math.max(1, Math.round(parsedAmount))
            ? rec.haveQty
            : parsedAmount * rec.effectiveHavePerWant;
        return fmtEst(val);
      }
    }

    if (tab === 'router' && selectedRoute && selectedRoute.feasible) {
      if (qtySide === 'have') {
        return fmtEst(selectedRoute.estimatedWantAmount);
      }
      if (selectedRoute.estimatedHaveCost !== undefined && selectedRoute.estimatedHaveCost > 0) {
        return fmtEst(selectedRoute.estimatedHaveCost);
      }
    }

    const refOrder =
      cleanOrder ??
      buildReadyOrder({
        haveId,
        wantId,
        qty: parsedAmount,
        qtySide,
        rates,
        exchangeSnapshot: exchangeSnapshot ?? undefined,
      });
    if (refOrder) {
      if (qtySide === 'have') {
        const val = refOrder.direct.belowOneUnitWarning
          ? parsedAmount * refOrder.direct.effectiveRate
          : refOrder.direct.wantQty;
        return fmtEst(val);
      }
      return fmtEst(refOrder.direct.haveQty);
    }
    const haveEx =
      haveId === 'exalted'
        ? 1
        : haveId === 'chaos'
          ? rates.chaosInExalted
          : haveId === 'divine'
            ? rates.divineInExalted
            : rates.exchangeCatalog?.[haveId]?.valueInExalted ?? rates.ratesInExalted[haveId] ?? 1;
    const wantEx =
      wantId === 'exalted'
        ? 1
        : wantId === 'chaos'
          ? rates.chaosInExalted
          : wantId === 'divine'
            ? rates.divineInExalted
            : rates.exchangeCatalog?.[wantId]?.valueInExalted ?? rates.ratesInExalted[wantId] ?? 1;
    if (haveEx <= 0 || wantEx <= 0) return '';
    const est = qtySide === 'have' ? (parsedAmount * haveEx) / wantEx : (parsedAmount * wantEx) / haveEx;
    return fmtEst(est);
  }, [
    cleanOrder,
    exchangeSnapshot,
    hasFreshLiveBookForPair,
    haveId,
    locale,
    matchingBook,
    parsedAmount,
    qtySide,
    rates,
    selectedRoute,
    tab,
    wantId,
  ]);

  // Brief ~250ms visual pulse when the auto-calculated opposite number updates (not on side switch)
  useEffect(() => {
    const pairKey = `${wantId}|${haveId}`;
    const prev = prevEstRef.current;
    prevEstRef.current = { side: qtySide, text: estimatedOppositeText, pair: pairKey };
    if (
      prev &&
      prev.side === qtySide &&
      prev.pair === pairKey &&
      prev.text !== estimatedOppositeText &&
      estimatedOppositeText.length > 0
    ) {
      setEstFlashActive(true);
      if (estFlashTimerRef.current !== null) {
        window.clearTimeout(estFlashTimerRef.current);
      }
      estFlashTimerRef.current = window.setTimeout(() => {
        setEstFlashActive(false);
        estFlashTimerRef.current = null;
      }, 260);
    }
  }, [estimatedOppositeText, haveId, qtySide, wantId]);

  const handleQtyFocusSide = (targetSide: ExchangeQtySide) => {
    if (qtySide === targetSide) {
      return;
    }
    const next = activateOppositeQtySide(
      { wantId, haveId, qty: parsedAmount, qtySide },
      targetSide,
      estimatedOppositeText,
    );
    setQtySide(next.qtySide);
    setAmountInput(String(next.qty));
    setQtyTouched(true);
    emitPairState(next.wantId, next.haveId, next.qty, next.qtySide);
  };

  const handleQtyInputForSide = (targetSide: ExchangeQtySide, raw: string) => {
    setQtyTouched(true);
    setQtySide(targetSide);
    setAmountInput(raw);
    const cleaned = raw.replace(/[^\d.,]/g, '').replace(',', '.');
    const n = Number.parseFloat(cleaned);
    if (Number.isFinite(n) && n > 0) {
      emitPairState(wantId, haveId, n, targetSide);
    }
  };

  const qtyPresets = useMemo(
    () =>
      rates
        ? buildCurrencyPresets(qtySide, haveId, wantId, rates, optimizerContext?.qty)
        : [1, 10, 50, 100],
    [haveId, optimizerContext?.qty, qtySide, rates, wantId],
  );

  const reserveRows = useMemo(() => {
    if (!rates || tab !== 'reserves') return [];
    return rankStoreOfValue(rates, { budget, limit: 15, locale });
  }, [budget, locale, rates, tab]);

  const spreadRows = useMemo(() => {
    if (!rates || tab !== 'spreads') return [];
    return rankSpreadOpportunities(rates, exchangeSnapshot ?? undefined, { limit: 15, locale });
  }, [exchangeSnapshot, locale, rates, tab]);

  const handleInvert = () => {
    const next = swapExchangePair({ wantId, haveId, qty: parsedAmount, qtySide });
    setWantId(next.wantId);
    setHaveId(next.haveId);
    setQtySide(next.qtySide);
    emitPairState(next.wantId, next.haveId, next.qty, next.qtySide);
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
            aria-selected={tab === 'live'}
            className={`cep-tab ${tab === 'live' ? 'cep-tab-active' : ''}`}
            onClick={() => changeTab('live')}
          >
            {t('cep.tabLive')}
          </button>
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
      ) : (tab === 'live' || tab === 'router') ? (
        <div className="cep-body">
          {/* Single shared top bar for Live Book and Routes (Ange-style inline qty) */}
          <div className="cep-router-inputs">
            <CurrencyAutocomplete
              label={t('cep.iWant')}
              valueId={wantId}
              rates={rates}
              staticData={staticData}
              onSelect={handleSelectWant}
              qtyValue={qtySide === 'want' ? amountInput : estimatedOppositeText}
              qtyActive={qtySide === 'want'}
              qtyFlash={qtySide !== 'want' && estFlashActive}
              qtyAriaLabel={t('obc.wantQtyLabel')}
              onQtyFocus={() => handleQtyFocusSide('want')}
              onQtyChange={(raw) => handleQtyInputForSide('want', raw)}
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
              qtyValue={qtySide === 'have' ? amountInput : estimatedOppositeText}
              qtyActive={qtySide === 'have'}
              qtyFlash={qtySide !== 'have' && estFlashActive}
              qtyAriaLabel={t('obc.haveQtyLabel')}
              onQtyFocus={() => handleQtyFocusSide('have')}
              onQtyChange={(raw) => handleQtyInputForSide('have', raw)}
            />
          </div>

          <div className="cep-utility-bar">
            <div className="cep-qty-presets">
              <span
                className="cep-preset-owner"
                title={resolveDisplayName(qtySide === 'want' ? wantId : haveId, rates)}
              >
                <CurrencyIcon
                  currency={qtySide === 'want' ? wantId : haveId}
                  staticData={staticData}
                  size={13}
                />
                <span className="cep-preset-owner-name">
                  {shortCurrencyUnitLabel(qtySide === 'want' ? wantId : haveId, rates)}
                </span>
              </span>
              {qtyPresets.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`obc-qty-chip mono ${Math.round(parsedAmount) === preset ? 'obc-qty-chip-active' : ''}`}
                  onClick={() => handleSelectPreset(preset)}
                >
                  {preset}
                </button>
              ))}
            </div>
            <div className="cep-pivot-chips">
              <span className="cep-target-label">{t('cep.targetLabel')}</span>
              {PIVOT_CHIPS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`cep-chip ${activePivotChipId === p.id ? 'cep-chip-active' : ''}`}
                  onClick={() => handleSelectPivotChip(p.id)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {tab === 'live' && matchingBook ? (
            <>
              {liveFallbackNotice && matchingBook.hasLevels && (
                <div className="cep-fallback-banner" role="status">
                  <span>
                    {t('obc.fallbackNotice', {
                      shown:
                        liveFallbackNotice.shownCurrencyId === 'chaos'
                          ? 'Chaos'
                          : liveFallbackNotice.shownCurrencyId === 'divine'
                            ? 'Divine'
                            : liveFallbackNotice.shownCurrencyId === 'exalted'
                              ? 'Exalt'
                              : liveFallbackNotice.shownCurrencyName,
                      missing:
                        liveFallbackNotice.unscannedCurrencyId === 'chaos'
                          ? 'Chaos'
                          : liveFallbackNotice.unscannedCurrencyId === 'divine'
                            ? 'Divine'
                            : liveFallbackNotice.unscannedCurrencyId === 'exalted'
                              ? 'Exalt'
                              : liveFallbackNotice.unscannedCurrencyName,
                    })}
                  </span>
                </div>
              )}
              <OrderbookCard
                embedded
                orderbook={matchingBook.book}
                rates={rates}
                exchangeSnapshot={exchangeSnapshot}
                {...(staticData ? { staticData } : {})}
                {...(liveOrderbookHourlySpreadPct !== undefined
                  ? { hourlySpreadPct: liveOrderbookHourlySpreadPct }
                  : {})}
                ocrDebug={matchingBook.ocrDebug}
                optimizerContext={optimizerContext}
                orderbookUpdatedAt={matchingBook.updatedAt}
                controlledQty={parsedAmount}
                controlledQtySide={qtySide}
                restoreLastBookLabel={restoreLastBookInfo?.label}
                onRestoreLastBook={
                  restoreLastBookInfo
                    ? () => {
                        setLiveFallbackNotice(null);
                        setWantId(restoreLastBookInfo.nextState.wantId);
                        setHaveId(restoreLastBookInfo.nextState.haveId);
                        setQtySide(restoreLastBookInfo.nextState.qtySide);
                        setAmountInput(String(restoreLastBookInfo.nextState.qty));
                        emitPairState(
                          restoreLastBookInfo.nextState.wantId,
                          restoreLastBookInfo.nextState.haveId,
                          restoreLastBookInfo.nextState.qty,
                          restoreLastBookInfo.nextState.qtySide,
                        );
                      }
                    : undefined
                }
                onSwitchToRoutes={() => changeTab('router')}
                onChangePair={(w, h) => {
                  setLiveFallbackNotice(null);
                  if (w && h) {
                    applySmartPairChange(w.id, h.id);
                  }
                  onChangeLiveOrderbookPair?.(w, h);
                }}
                onOpenRouter={(nextHave, nextWant, nextQty, nextSide) => {
                  setLiveFallbackNotice(null);
                  setHaveId(nextHave);
                  setWantId(nextWant);
                  setAmountInput(String(nextQty));
                  if (nextSide) setQtySide(nextSide);
                  emitPairState(nextWant, nextHave, nextQty, nextSide ?? qtySide);
                  changeTab('router');
                }}
                onInspectWant={(want) => onInspectCurrency(want.id, want.name, want.category)}
                onBackToOptimizer={onBackToOptimizer}
                onValidateOptimizerProceeds={onValidateOptimizerProceeds}
                onConfirmStrategy={onConfirmStrategy}
              />
            </>
          ) : (
            <>
              {currencyChoice && (
                <div className="cep-curr-compare">
                  <div className="cep-section-head">
                    <span>
                      {currencyChoice.direction === 'sell'
                        ? t('cep.currCompareTitleSell', { name: currencyChoice.itemName })
                        : t('cep.currCompareTitleBuy', { name: currencyChoice.itemName })}
                    </span>
                    <span className="cep-section-sub mono">
                      x{currencyChoice.itemQty}
                    </span>
                  </div>
                  <div className="cep-curr-table">
                    <div className="cep-curr-thead">
                      <span>{t('cep.currColCurrency')}</span>
                      <span>{t('cep.currColOrder')}</span>
                      <span className="cep-align-right">{t('cep.currColValueEx')}</span>
                      <span className="cep-align-right">{t('cep.currColGold')}</span>
                    </div>
                    {currencyChoice.options.map((opt) => {
                      const isBest = opt.currency === currencyChoice.bestCurrency;
                      const isActive = opt.currency === activePivotChipId;
                      const label =
                        opt.currency === 'divine'
                          ? 'Divine'
                          : opt.currency === 'chaos'
                            ? 'Chaos'
                            : 'Exalt';
                      const orderText = !opt.stackReachable && opt.minUnitsForOne
                        ? `Min. ${formatSmartOrderQty(opt.minUnitsForOne)} u`
                        : opt.leftoverItemQty > 0
                          ? t('cep.currOrderLeft', {
                              qty: formatSmartOrderQty(opt.quoteQtyInt),
                              unit: opt.shortLabel,
                              used: formatSmartOrderQty(opt.itemUsedQty),
                              left: formatSmartOrderQty(opt.leftoverItemQty),
                            })
                          : t('cep.currOrderExact', {
                              qty: formatSmartOrderQty(opt.quoteQtyInt),
                              unit: opt.shortLabel,
                              used: formatSmartOrderQty(opt.itemUsedQty),
                            });
                      const showRoundingGap =
                        opt.stackReachable &&
                        currencyChoice.mode === 'ggg-net' &&
                        opt.currency !== currencyChoice.currentCurrency &&
                        Math.abs(opt.diffVsCurrentPct - opt.directOrderDiffVsCurrentPct) >= 5;
                      const fmtSignedInt = (v: number) => {
                        const r = Math.round(v);
                        return r > 0 ? `+${r}%` : `${r}%`;
                      };
                      const unitExDisplay = Math.round(opt.effectiveUnitEx);
                      const marketExDisplay = Math.round(opt.unitEx);
                      const totalExDisplay = formatSmartOrderQty(opt.totalExForUsed);
                      const pctPositiveIsGood = currencyChoice.direction === 'sell';
                      const pctGood = pctPositiveIsGood
                        ? opt.diffVsCurrentPct >= 1
                        : opt.diffVsCurrentPct <= -1;
                      const pctBad = pctPositiveIsGood
                        ? opt.diffVsCurrentPct <= -1
                        : opt.diffVsCurrentPct >= 1;
                      return (
                        <button
                          key={opt.currency}
                          type="button"
                          disabled={!opt.stackReachable}
                          className={`cep-curr-row ${isActive ? 'cep-curr-row-active' : ''} ${
                            isBest ? 'cep-curr-row-best' : ''
                          } ${!opt.stackReachable ? 'cep-curr-row-dim' : ''}`}
                          title={
                            opt.stackReachable
                              ? `${t('cep.currMarketUnitTitle', { ex: marketExDisplay })} · ${t('cep.currSwitchTitle', { curr: label })}`
                              : undefined
                          }
                          onClick={() => handleSelectPivotChip(opt.currency)}
                        >
                          <span className="cep-curr-cell-name">
                            <CurrencyIcon currency={opt.currency} staticData={staticData} size={14} />
                            <span>{label}</span>
                            {isBest && (
                              <span className="cep-curr-best-pill">{t('cep.currBestPill')}</span>
                            )}
                          </span>
                          <span className="cep-curr-cell-order mono">{orderText}</span>
                          <span className="cep-curr-cell-val mono">
                            {opt.stackReachable ? (
                              <>
                                <strong>{unitExDisplay} ex/u</strong>
                                <span className="cep-curr-sub">
                                  {totalExDisplay} ex
                                  {opt.currency !== currencyChoice.currentCurrency &&
                                    currencyChoice.mode === 'ggg-net' && (
                                      <span
                                        className={`cep-curr-pct ${
                                          pctGood ? 'cep-meta-up' : pctBad ? 'cep-meta-down' : ''
                                        }`}
                                      >
                                        {' · '}
                                        {showRoundingGap
                                          ? t('cep.currRateGapNote', {
                                              direct: fmtSignedInt(opt.directOrderDiffVsCurrentPct),
                                              rate: fmtSignedInt(opt.diffVsCurrentPct),
                                            })
                                          : fmtSignedInt(opt.diffVsCurrentPct)}
                                      </span>
                                    )}
                                </span>
                              </>
                            ) : (
                              <span className="cep-curr-sub">
                                {marketExDisplay} ex/u
                              </span>
                            )}
                          </span>
                          <span className="cep-curr-cell-gold mono">
                            {opt.stackReachable ? formatGoldCompact(opt.goldForStack) : '-'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {routerLiveSpread && !hasFreshLiveBookForPair && (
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
                  {currencyChoice && (
                    <div className="cep-section-head cep-routes-head">
                      <span>
                        {t('cep.routesSectionTitle', {
                          name: resolveDisplayName(wantId, rates),
                        })}
                      </span>
                    </div>
                  )}
                  {routes.map((route) => {
                    const isEstimatedOnly = route.source === 'poe.ninja';
                    const isSelected = selectedRoute?.id === route.id && route.feasible;
                    const isWantMode = route.qtySide === 'want';
                    const wantUnitLabel = shortCurrencyUnitLabel(wantId, rates);
                    const haveUnitLabel = shortCurrencyUnitLabel(haveId, rates);
                    const hasSurplusBadge =
                      isWantMode &&
                      route.hasExcessSurplus &&
                      route.minViableHaveQty !== undefined &&
                      route.surplusWant !== undefined;
                    const deltaText = !route.feasible
                      ? t('cep.routeUnavailable')
                      : hasSurplusBadge
                        ? !isEstimatedOnly && directIsGggRoute && route.deltaPctVsDirect < -0.05
                          ? t('cep.routeSurplusViable', {
                              min: formatSmartOrderQty(route.minViableHaveQty!),
                              pct: Math.abs(route.deltaPctVsDirect).toFixed(1),
                              surplus: route.surplusWant!.toFixed(1).replace(/\.0$/, ''),
                              unit: wantUnitLabel,
                            })
                          : t('cep.routeSurplusFrom', {
                              min: formatSmartOrderQty(route.minViableHaveQty!),
                              surplus: route.surplusWant!.toFixed(1).replace(/\.0$/, ''),
                              unit: wantUnitLabel,
                            })
                        : route.isDirect
                          ? t('cep.routeRef')
                          : route.isUniformNinjaFallback
                            ? '0.0%'
                            : isEstimatedOnly || !directIsGggRoute
                              ? t('cep.routeEst')
                              : isWantMode
                                ? route.deltaPctVsDirect < -0.05
                                  ? t('cep.routeCheaperPct', {
                                      pct: Math.abs(route.deltaPctVsDirect).toFixed(1),
                                    })
                                  : route.deltaPctVsDirect > 0.05
                                    ? t('cep.routeMoreExpensivePct', {
                                        pct: route.deltaPctVsDirect.toFixed(1),
                                      })
                                    : '0.0%'
                                : `${route.deltaPctVsDirect >= 0 ? '+' : ''}${route.deltaPctVsDirect.toFixed(1)}%`;
                    const isDeltaGood = isWantMode
                      ? route.deltaPctVsDirect < -0.05
                      : route.deltaPctVsDirect > 0.05;
                    const isDeltaBad = isWantMode
                      ? route.deltaPctVsDirect > 0.05
                      : route.deltaPctVsDirect < -0.05;
                    const step1 = route.steps[0];
                    const step2 = route.steps[1];
                    const routePrimaryOut = !route.feasible
                      ? `Min. ${route.minRequiredHave ?? '?'} ${haveUnitLabel}`
                      : isWantMode
                        ? `${formatSmartOrderQty(route.estimatedHaveCost ?? 0)} ${haveUnitLabel}`
                        : `${formatQtyOutput(route.estimatedWantAmount)} ${wantUnitLabel}`;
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
                            {routePrimaryOut}
                          </span>
                        </div>
                        {route.feasible && !route.isDirect && step1 && step2 && (
                          <div className="cep-route-steps mono">
                            <span>
                              1) {formatSmartOrderQty(step1.haveQty)} {step1.haveName} -&gt; {formatSmartOrderQty(step1.wantQty)} {step1.wantName}
                            </span>
                            <span className="cep-route-steps-sep">·</span>
                            <span>
                              2) {formatSmartOrderQty(step2.haveQty)} {step2.haveName} -&gt; {step2.wantQty} {step2.wantName}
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
                                : isDeltaGood
                                  ? 'cep-meta-up'
                                  : isDeltaBad
                                    ? 'cep-meta-down'
                                    : 'cep-meta-muted'
                            }
                          >
                            {deltaText}
                          </span>
                          {route.feasible && <span>Gold {formatGoldCompact(route.totalGoldCost)}</span>}
                          {isWantMode && !hasSurplusBadge && route.surplusWant !== undefined && route.surplusWant > 0 && (
                            <span className="cep-meta-muted">
                              {t('cep.routeSurplusNote', {
                                qty: route.surplusWant,
                                unit: wantUnitLabel,
                              })}
                            </span>
                          )}
                          {!isWantMode && route.leftoverHave !== undefined && route.leftoverHave > 0 && (
                            <span className="cep-meta-muted">
                              {route.haveUsed !== undefined
                                ? t('cep.routeUsedLeftNote', {
                                    used: formatSmartOrderQty(route.haveUsed),
                                    left: formatSmartOrderQty(route.leftoverHave),
                                  })
                                : t('cep.routeLeftoverNote', {
                                    qty: formatSmartOrderQty(route.leftoverHave),
                                    unit: haveUnitLabel,
                                  })}
                            </span>
                          )}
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

              {hasFreshLiveBookForPair ? (
                <div className="cep-live-dedup-bar">
                  <span className="cep-live-dedup-text">{t('cep.routeLiveOrderDedup')}</span>
                  <button
                    type="button"
                    className="cep-live-dedup-btn"
                    onClick={() => changeTab('live')}
                  >
                    {t('cep.routeGoToLiveBook')}
                  </button>
                </div>
              ) : selectedRoute && !selectedRoute.isDirect && selectedRoute.feasible && selectedRoute.steps.length === 2 ? (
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
                          <span className="cep-order-gold mono">{formatGoldCompact(step.goldCost)}</span>
                        </div>
                        <div className="cep-order-pair mono">
                          <span>
                            {t('cep.iWant')}: <strong>{step.wantQty}</strong> {step.wantName}
                          </span>
                          <span>
                            {t('cep.iHave')}: <strong>{formatSmartOrderQty(step.haveQty)}</strong> {step.haveName}
                          </span>
                        </div>
                        <div className="cep-order-sub mono">
                          {formatStepRate(step.unitRate, step.haveName, step.wantName)}
                        </div>
                      </div>
                    ))}
                  </div>
                  {selectedRoute.leftoverHave !== undefined && selectedRoute.leftoverHave > 0 && (
                    <div className="cep-uniform-note">
                      {t('cep.orderLeftover', {
                        qty: formatSmartOrderQty(selectedRoute.leftoverHave),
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
                        <div className="cep-order-head">
                          <span>{t('cep.orderDirect')}</span>
                          {cleanOrder.direct.leftoverHave !== undefined &&
                            cleanOrder.direct.leftoverHave > 0 && (
                              <span className="cep-order-gold mono">
                                {t('cep.orderLeftInline', {
                                  qty: formatSmartOrderQty(cleanOrder.direct.leftoverHave),
                                  unit: shortCurrencyUnitLabel(haveId, rates),
                                })}
                              </span>
                            )}
                        </div>
                        <div className="cep-order-pair mono">
                          <span>
                            {t('cep.iWant')}: <strong>{formatSmartOrderQty(cleanOrder.direct.wantQty)}</strong>
                          </span>
                          <span>
                            {t('cep.iHave')}: <strong>{formatSmartOrderQty(cleanOrder.direct.haveQty)}</strong>
                          </span>
                        </div>
                        <div className="cep-order-sub mono">{cleanOrder.direct.formattedRatio}</div>
                      </div>
                      <div className="cep-order-card cep-order-card-limit">
                        <div className="cep-order-head">
                          <span>{t('cep.orderLimit')}</span>
                          {cleanOrder.limit.leftoverHave !== undefined &&
                          cleanOrder.limit.leftoverHave > 0 ? (
                            <span className="cep-order-gold mono">
                              {t('cep.orderLeftInline', {
                                qty: formatSmartOrderQty(cleanOrder.limit.leftoverHave),
                                unit: shortCurrencyUnitLabel(haveId, rates),
                              })}
                            </span>
                          ) : (
                            cleanOrder.limit.gainPctVsDirect > 0 && (
                              <span className="cep-limit-gain mono">
                                +{cleanOrder.limit.gainPctVsDirect.toFixed(1)}%
                              </span>
                            )
                          )}
                        </div>
                        <div className="cep-order-pair mono">
                          <span>
                            {t('cep.iWant')}: <strong>{formatSmartOrderQty(cleanOrder.limit.wantQty)}</strong>
                          </span>
                          <span>
                            {t('cep.iHave')}: <strong>{formatSmartOrderQty(cleanOrder.limit.haveQty)}</strong>
                          </span>
                        </div>
                        <div className="cep-order-sub mono">
                          {cleanOrder.limit.isConservativeFallback
                            ? t('cep.orderFallbackLimit', { pct: '6' })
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
                          {qtySide === 'want'
                            ? t('cep.orderBelowOneWant', {
                                unit: shortCurrencyUnitLabel(haveId, rates),
                                wantQty: formatSmartOrderQty(cleanOrder.direct.wantQty),
                                want: resolveDisplayName(wantId, rates),
                              })
                            : t('cep.orderBelowOne', {
                                min: formatSmartOrderQty(cleanOrder.direct.haveQty),
                                unit: shortCurrencyUnitLabel(haveId, rates),
                                want: resolveDisplayName(wantId, rates),
                              })}
                        </span>
                      </div>
                    )}
                  </div>
                )
              )}
            </>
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
                          const nextHave =
                            haveId === row.id
                              ? row.id === 'divine'
                                ? 'exalted'
                                : 'divine'
                              : haveId;
                          const smart = resolveSmartDefaultPairState(nextHave, row.id, rates);
                          setHaveId(nextHave);
                          setWantId(row.id);
                          setQtySide(smart.qtySide);
                          setAmountInput(String(smart.qty));
                          setQtyTouched(false);
                          emitPairState(row.id, nextHave, smart.qty, smart.qtySide);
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
                          const smart = resolveSmartDefaultPairState(row.id, row.quoteCurrency, rates);
                          setHaveId(row.id);
                          setWantId(row.quoteCurrency);
                          setQtySide(smart.qtySide);
                          setAmountInput(String(smart.qty));
                          setQtyTouched(false);
                          emitPairState(row.quoteCurrency, row.id, smart.qty, smart.qtySide);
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
