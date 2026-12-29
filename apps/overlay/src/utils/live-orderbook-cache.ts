import {
  reorientOrderbook,
  type ExchangeQtySide,
  type ParsedExchangeOrderbook,
} from '@poe2-pricecheck/core';
import type { CursorOcrPayload } from '../adapters/tauri-win32.js';

export interface CachedLiveOrderbook {
  key: string;
  orderbook: ParsedExchangeOrderbook;
  ocrDebug?: CursorOcrPayload | null;
  updatedAt: number;
}

export type LiveOrderbooksByPair = Record<string, CachedLiveOrderbook>;

export interface LiveBookPairState {
  wantId: string;
  haveId: string;
  qty: number;
  qtySide: ExchangeQtySide;
}

export interface LiveBookFallbackNotice {
  shownCurrencyId: string;
  shownCurrencyName: string;
  unscannedCurrencyId: string;
  unscannedCurrencyName: string;
}

export interface LiveBookReturnResolution {
  /** True when the current pair already had its own cached live book */
  matched: boolean;
  /** Selected cached entry (auto-reoriented to align any shared item) */
  entry: CachedLiveOrderbook | null;
  /** Resulting pair/quantity state to display in Currency Exchange */
  nextState: LiveBookPairState;
  /** Informative notice when falling back to another scanned currency */
  fallbackNotice: LiveBookFallbackNotice | null;
}

export function buildLiveOrderbookPairKey(idA: string, idB: string): string {
  const a = idA.trim().toLowerCase();
  const b = idB.trim().toLowerCase();
  return a <= b ? `${a}|${b}` : `${b}|${a}`;
}

export function orderbookHasLevels(book: ParsedExchangeOrderbook | null | undefined): boolean {
  return Boolean(book && (book.available.length > 0 || book.competing.length > 0));
}

export function storeLiveOrderbookInCache(
  cache: LiveOrderbooksByPair,
  orderbook: ParsedExchangeOrderbook,
  updatedAt: number,
  ocrDebug?: CursorOcrPayload | null,
): LiveOrderbooksByPair {
  if (
    !orderbook.wantCurrency ||
    !orderbook.haveCurrency ||
    !orderbookHasLevels(orderbook)
  ) {
    return cache;
  }
  const key = buildLiveOrderbookPairKey(
    orderbook.wantCurrency.id,
    orderbook.haveCurrency.id,
  );
  return {
    ...cache,
    [key]: {
      key,
      orderbook,
      ocrDebug: ocrDebug ?? null,
      updatedAt,
    },
  };
}

export function findLiveOrderbookForPair(
  cache: LiveOrderbooksByPair,
  wantId: string,
  haveId: string,
): CachedLiveOrderbook | null {
  if (!wantId || !haveId) return null;
  const key = buildLiveOrderbookPairKey(wantId, haveId);
  const entry = cache[key];
  if (!entry || !orderbookHasLevels(entry.orderbook)) {
    return null;
  }
  const bw = entry.orderbook.wantCurrency?.id.trim().toLowerCase();
  const bh = entry.orderbook.haveCurrency?.id.trim().toLowerCase();
  const nw = wantId.trim().toLowerCase();
  const nh = haveId.trim().toLowerCase();
  if (bw === nw && bh === nh) {
    return entry;
  }
  if (bw === nh && bh === nw) {
    return {
      ...entry,
      orderbook: reorientOrderbook(entry.orderbook),
    };
  }
  return null;
}

/**
 * Find the most recently scanned live orderbook with levels, prioritizing a book
 * that shares one item with `(currentWantId, currentHaveId)` (e.g. same item in another quote currency).
 */
export function findFallbackLiveOrderbook(
  cache: LiveOrderbooksByPair,
  currentWantId: string,
  currentHaveId: string,
): CachedLiveOrderbook | null {
  const nw = currentWantId.trim().toLowerCase();
  const nh = currentHaveId.trim().toLowerCase();
  const currentKey = buildLiveOrderbookPairKey(nw, nh);

  let bestShared: CachedLiveOrderbook | null = null;
  let bestAny: CachedLiveOrderbook | null = null;

  for (const entry of Object.values(cache)) {
    if (!orderbookHasLevels(entry.orderbook)) continue;
    if (entry.key === currentKey) continue;
    const bw = entry.orderbook.wantCurrency?.id.trim().toLowerCase();
    const bh = entry.orderbook.haveCurrency?.id.trim().toLowerCase();
    if (!bw || !bh) continue;

    const sharesItem = bw === nw || bw === nh || bh === nw || bh === nh;
    if (sharesItem && (!bestShared || entry.updatedAt > bestShared.updatedAt)) {
      bestShared = entry;
    }
    if (!bestAny || entry.updatedAt > bestAny.updatedAt) {
      bestAny = entry;
    }
  }

  const chosen = bestShared ?? bestAny;
  if (!chosen || !chosen.orderbook.wantCurrency || !chosen.orderbook.haveCurrency) {
    return null;
  }

  // Reorient so any shared item stays on the exact same side (`have` or `want`) as currentState
  const bw = chosen.orderbook.wantCurrency.id.trim().toLowerCase();
  const bh = chosen.orderbook.haveCurrency.id.trim().toLowerCase();
  const needsFlip = (bw === nh && bh !== nw) || (bh === nw && bw !== nh);
  if (needsFlip) {
    return {
      ...chosen,
      orderbook: reorientOrderbook(chosen.orderbook),
    };
  }
  return chosen;
}

/**
 * Pure selection logic when returning to the `Live Book` tab from `Routes` / `Market` / `Buy / Sell`:
 * - If the current pair has its own cached live book, display it immediately with current `qty`/`qtySide`.
 * - Otherwise restore the most recent cached live book (preferring the same item in another quote currency),
 *   keep the quantity of the shared item, and return an informative notice naming the unscanned currency.
 */
export function resolveReturnToLiveBookSelection(
  cache: LiveOrderbooksByPair,
  currentState: LiveBookPairState,
  resolveName: (id: string) => string = (id) => id,
): LiveBookReturnResolution {
  const exact = findLiveOrderbookForPair(cache, currentState.wantId, currentState.haveId);
  if (exact) {
    return {
      matched: true,
      entry: exact,
      nextState: currentState,
      fallbackNotice: null,
    };
  }

  const fallback = findFallbackLiveOrderbook(cache, currentState.wantId, currentState.haveId);
  if (!fallback || !fallback.orderbook.wantCurrency || !fallback.orderbook.haveCurrency) {
    return {
      matched: false,
      entry: null,
      nextState: currentState,
      fallbackNotice: null,
    };
  }

  const fbWant = fallback.orderbook.wantCurrency;
  const fbHave = fallback.orderbook.haveCurrency;
  const nw = currentState.wantId.trim().toLowerCase();
  const nh = currentState.haveId.trim().toLowerCase();
  const bw = fbWant.id.trim().toLowerCase();
  const bh = fbHave.id.trim().toLowerCase();

  let shownCurrencyId = fbWant.id;
  let shownCurrencyName = fbWant.name;
  let unscannedCurrencyId = currentState.wantId;
  let unscannedCurrencyName = resolveName(currentState.wantId);
  let nextQtySide: ExchangeQtySide = currentState.qtySide;

  if (bh === nh && bw !== nw) {
    // Shared item on `have` side (e.g. `Divine <-> Cranium` falling back to `Chaos <-> Cranium`)
    shownCurrencyId = fbWant.id;
    shownCurrencyName = fbWant.name;
    unscannedCurrencyId = currentState.wantId;
    unscannedCurrencyName = resolveName(currentState.wantId);
    // Keep qty attached to the common item on `have`
    nextQtySide = 'have';
  } else if (bw === nw && bh !== nh) {
    // Shared item on `want` side
    shownCurrencyId = fbHave.id;
    shownCurrencyName = fbHave.name;
    unscannedCurrencyId = currentState.haveId;
    unscannedCurrencyName = resolveName(currentState.haveId);
    // Keep qty attached to the common item on `want`
    nextQtySide = 'want';
  }

  return {
    matched: false,
    entry: fallback,
    nextState: {
      wantId: fbWant.id,
      haveId: fbHave.id,
      qty: currentState.qty,
      qtySide: nextQtySide,
    },
    fallbackNotice: {
      shownCurrencyId,
      shownCurrencyName,
      unscannedCurrencyId,
      unscannedCurrencyName,
    },
  };
}
