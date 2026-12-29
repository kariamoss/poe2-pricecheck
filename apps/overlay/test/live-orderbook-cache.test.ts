import { describe, expect, it } from 'vitest';
import type { ParsedExchangeOrderbook } from '@poe2-pricecheck/core';
import {
  buildLiveOrderbookPairKey,
  findLiveOrderbookForPair,
  resolveReturnToLiveBookSelection,
  storeLiveOrderbookInCache,
} from '../src/utils/live-orderbook-cache.js';

function makeOrderbook(
  wantId: string,
  wantName: string,
  haveId: string,
  haveName: string,
): ParsedExchangeOrderbook {
  return {
    wantCurrency: {
      id: wantId,
      name: wantName,
      category: 'Currency',
      confidence: 1,
      matchedLine: wantName,
    },
    haveCurrency: {
      id: haveId,
      name: haveName,
      category: 'Abyss',
      confidence: 1,
      matchedLine: haveName,
    },
    available: [
      {
        wantUnit: 5.5,
        haveUnit: 1,
        havePerWant: 1 / 5.5,
        wantPerHave: 5.5,
        stock: 50,
        isTailBucket: false,
        rawRatio: '5.50 : 1',
      },
    ],
    competing: [
      {
        wantUnit: 6.2,
        haveUnit: 1,
        havePerWant: 1 / 6.2,
        wantPerHave: 6.2,
        stock: 80,
        isTailBucket: false,
        rawRatio: '6.20 : 1',
      },
    ],
    panelBounds: { left: 600, right: 900, top: 200, bottom: 600 },
    ratioColumnSplitX: 780,
    rawAvailableCount: 1,
    rawCompetingCount: 1,
  };
}

describe('live-orderbook-cache', () => {
  it('restores last scanned Chaos book with preserved qty=35 when returning from Routes on unscanned Divine', () => {
    const chaosBook = makeOrderbook('chaos', 'Chaos Orb', 'preserved-cranium', 'Preserved Cranium');
    const cache = storeLiveOrderbookInCache({}, chaosBook, 1_700_000_000_000);

    // User switched to Routes, bumped qty from 8 -> 35 and picked Divine
    const resolution = resolveReturnToLiveBookSelection(
      cache,
      {
        wantId: 'divine',
        haveId: 'preserved-cranium',
        qty: 35,
        qtySide: 'have',
      },
      (id) => (id === 'divine' ? 'Divine Orb' : id === 'chaos' ? 'Chaos Orb' : id),
    );

    expect(resolution.matched).toBe(false);
    expect(resolution.entry).not.toBeNull();
    expect(resolution.entry!.orderbook.available).toHaveLength(1);
    expect(resolution.entry!.orderbook.competing).toHaveLength(1);
    expect(resolution.nextState).toEqual({
      wantId: 'chaos',
      haveId: 'preserved-cranium',
      qty: 35,
      qtySide: 'have',
    });
    expect(resolution.fallbackNotice).toEqual({
      shownCurrencyId: 'chaos',
      shownCurrencyName: 'Chaos Orb',
      unscannedCurrencyId: 'divine',
      unscannedCurrencyName: 'Divine Orb',
    });
  });

  it('returns exact cached book without fallback notice and reorients reverse pairs automatically', () => {
    const chaosBook = makeOrderbook('chaos', 'Chaos Orb', 'preserved-cranium', 'Preserved Cranium');
    const divineBook = makeOrderbook('divine', 'Divine Orb', 'preserved-cranium', 'Preserved Cranium');
    let cache = storeLiveOrderbookInCache({}, chaosBook, 1_000);
    cache = storeLiveOrderbookInCache(cache, divineBook, 2_000);

    expect(buildLiveOrderbookPairKey('chaos', 'preserved-cranium')).toBe(
      buildLiveOrderbookPairKey('preserved-cranium', 'chaos'),
    );

    const exact = resolveReturnToLiveBookSelection(cache, {
      wantId: 'divine',
      haveId: 'preserved-cranium',
      qty: 12,
      qtySide: 'have',
    });
    expect(exact.matched).toBe(true);
    expect(exact.fallbackNotice).toBeNull();
    expect(exact.nextState.wantId).toBe('divine');
    expect(exact.nextState.qty).toBe(12);

    // Reversed lookup still matches and auto-reorients
    const reversed = findLiveOrderbookForPair(cache, 'preserved-cranium', 'chaos');
    expect(reversed).not.toBeNull();
    expect(reversed!.orderbook.wantCurrency?.id).toBe('preserved-cranium');
    expect(reversed!.orderbook.haveCurrency?.id).toBe('chaos');
  });
});
