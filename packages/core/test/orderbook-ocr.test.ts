import { describe, expect, it } from 'vitest';
import {
  analyzeLiveOrderbook,
  cleanExchangeOcrText,
  collectExchangeCandidates,
  isLiveOrderbookSpreadPlausible,
  matchCurrencyFromOcrLines,
  matchCurrencyFromOcrText,
  parseExchangeOrderbookFromOcr,
  parseOrderbookRatio,
  parseOrderbookStock,
  searchExchangeCatalog,
  simulateInstantFill,
  type CurrencyRatesSnapshot,
  type CursorOcrPayload,
  type ExchangeCandidateItem,
  type TradeStaticCategory,
} from '../src/index.js';

const MOCK_CATALOG: ExchangeCandidateItem[] = [
  { id: 'omen-of-sanctification', name: 'Omen of Sanctification', category: 'Ritual', valueInExalted: 300 },
  { id: 'chaos', name: 'Chaos Orb', category: 'Currency', valueInExalted: 25 },
  { id: 'exalted', name: 'Exalted Orb', category: 'Currency', valueInExalted: 1 },
  { id: 'divine', name: 'Divine Orb', category: 'Currency', valueInExalted: 301 },
  { id: 'annul', name: 'Orb of Annulment', category: 'Currency', valueInExalted: 115 },
  { id: 'blacksmiths-whetstone', name: "Blacksmith's Whetstone", category: 'Currency', valueInExalted: 0.9 },
  { id: 'perfect-orb-of-transmutation', name: 'Perfect Orb of Transmutation', category: 'Currency', valueInExalted: 12 },
  { id: 'perfect-orb-of-augmentation', name: 'Perfect Orb of Augmentation', category: 'Currency', valueInExalted: 5 },
];

function buildRealOmenOrderbookPayload(): CursorOcrPayload {
  return {
    cursorRelX: 490,
    cursorRelY: 80,
    captureWidth: 980,
    captureHeight: 580,
    lines: [
      // Left side (`I WANT` currency box)
      { text: 'I WANT', x: 110, y: 20, width: 65, height: 16 },
      { text: 'Omen of Sanctification', x: 85, y: 48, width: 185, height: 20 },
      // Right side (`I HAVE` currency box)
      { text: 'I HAVE', x: 760, y: 20, width: 62, height: 16 },
      { text: 'Chaos Orb', x: 745, y: 48, width: 92, height: 20 },
      // Central tooltip panel (`AVAILABLE TRADES` / `COMPETING TRADES`)
      { text: 'AVAILABLE TRADES', x: 405, y: 115, width: 170, height: 18 },
      { text: 'Ratio', x: 375, y: 140, width: 42, height: 15 },
      { text: 'Stock', x: 560, y: 140, width: 45, height: 15 },
      { text: '1 : 12', x: 375, y: 162, width: 52, height: 16 },
      { text: '46', x: 575, y: 162, width: 24, height: 16 },
      { text: '1 : 13', x: 375, y: 184, width: 52, height: 16 },
      { text: '149', x: 569, y: 184, width: 32, height: 16 },
      { text: '1 : 13.43', x: 375, y: 206, width: 72, height: 16 },
      { text: '7', x: 584, y: 206, width: 16, height: 16 },
      { text: '1 : 15', x: 375, y: 228, width: 52, height: 16 },
      { text: '69', x: 575, y: 228, width: 24, height: 16 },
      { text: '1 : 16', x: 375, y: 250, width: 52, height: 16 },
      { text: '6', x: 584, y: 250, width: 16, height: 16 },
      { text: '< 1 : 16', x: 365, y: 272, width: 62, height: 16 },
      { text: '9', x: 584, y: 272, width: 16, height: 16 },
      { text: 'COMPETING TRADES', x: 405, y: 310, width: 174, height: 18 },
      { text: 'Ratio', x: 375, y: 335, width: 42, height: 15 },
      { text: 'Stock', x: 560, y: 335, width: 45, height: 15 },
      { text: '1 : 10.25', x: 375, y: 358, width: 74, height: 16 },
      { text: '43', x: 575, y: 358, width: 24, height: 16 },
      { text: '1 : 10.20', x: 375, y: 380, width: 74, height: 16 },
      { text: '102', x: 569, y: 380, width: 32, height: 16 },
      { text: '1 : 10', x: 375, y: 402, width: 52, height: 16 },
      { text: '1 350', x: 558, y: 402, width: 44, height: 16 },
      { text: '1 : 9', x: 375, y: 424, width: 44, height: 16 },
      { text: '396', x: 569, y: 424, width: 32, height: 16 },
      { text: '1 : 6', x: 375, y: 446, width: 44, height: 16 },
      { text: '30', x: 575, y: 446, width: 24, height: 16 },
    ],
  };
}

describe('orderbook-ocr parser & live analyzer', () => {
  it('parses ratios in both orientations, tail buckets, and OCR separator noise', () => {
    expect(parseOrderbookRatio('1 : 12')).toMatchObject({
      wantUnit: 1,
      haveUnit: 12,
      havePerWant: 12,
      isTailBucket: false,
    });
    expect(parseOrderbookRatio('1 ; 10.25')).toMatchObject({
      wantUnit: 1,
      haveUnit: 10.25,
      havePerWant: 10.25,
      isTailBucket: false,
    });
    expect(parseOrderbookRatio('1 . 15')).toMatchObject({
      wantUnit: 1,
      haveUnit: 15,
      havePerWant: 15,
      isTailBucket: false,
    });
    expect(parseOrderbookRatio('< 1 : 16')).toMatchObject({
      wantUnit: 1,
      haveUnit: 16,
      havePerWant: 16,
      isTailBucket: true,
      tailOperator: '<',
    });
    expect(parseOrderbookRatio('301 : 1')).toMatchObject({
      wantUnit: 301,
      haveUnit: 1,
      wantPerHave: 301,
      isTailBucket: false,
    });
    expect(parseOrderbookRatio('13.43 : 1')).toMatchObject({
      wantUnit: 13.43,
      haveUnit: 1,
      wantPerHave: 13.43,
      isTailBucket: false,
    });

    expect(parseOrderbookStock('1 350')).toBe(1350);
    expect(parseOrderbookStock('1,350')).toBe(1350);
    expect(parseOrderbookStock('1350')).toBe(1350);
    expect(parseOrderbookStock('46')).toBe(46);
  });

  it('parses the full PoE2 Omen of Sanctification / Chaos Orb orderbook and extracts side currencies', () => {
    const parsed = parseExchangeOrderbookFromOcr(buildRealOmenOrderbookPayload(), MOCK_CATALOG);
    expect(parsed).not.toBeNull();
    expect(parsed!.wantCurrency?.id).toBe('omen-of-sanctification');
    expect(parsed!.haveCurrency?.id).toBe('chaos');

    expect(parsed!.available).toHaveLength(6);
    expect(parsed!.available[0]).toMatchObject({ wantUnit: 1, haveUnit: 12, stock: 46, isTailBucket: false });
    expect(parsed!.available[1]).toMatchObject({ wantUnit: 1, haveUnit: 13, stock: 149 });
    expect(parsed!.available[2]).toMatchObject({ wantUnit: 1, haveUnit: 13.43, stock: 7 });
    expect(parsed!.available[5]).toMatchObject({
      wantUnit: 1,
      haveUnit: 16,
      stock: 9,
      isTailBucket: true,
      tailOperator: '<',
    });

    expect(parsed!.competing).toHaveLength(5);
    expect(parsed!.competing[0]).toMatchObject({ wantUnit: 1, haveUnit: 10.25, stock: 43 });
    expect(parsed!.competing[1]).toMatchObject({ wantUnit: 1, haveUnit: 10.2, stock: 102 });
    expect(parsed!.competing[2]).toMatchObject({ wantUnit: 1, haveUnit: 10, stock: 1350 });
    expect(parsed!.competing[3]).toMatchObject({ wantUnit: 1, haveUnit: 9, stock: 396 });
    expect(parsed!.competing[4]).toMatchObject({ wantUnit: 1, haveUnit: 6, stock: 30 });
  });

  it('computes exact top-of-book spread (14.6%, not 53.8%), detects 1:10 wall, and flags bottom-of-book inflation', () => {
    const parsed = parseExchangeOrderbookFromOcr(buildRealOmenOrderbookPayload(), MOCK_CATALOG)!;
    const analysis = analyzeLiveOrderbook(parsed, { wantQty: 10, hourlySpreadPct: 53.8 });

    expect(analysis.spreadPct).toBe(14.6);
    expect(analysis.verdictTone).toBe('strong-limit');
    expect(analysis.hourlySpreadInflatedNote).toContain('53.8%');

    const compWall = analysis.walls.find((w) => w.side === 'competing' && w.entry.stock === 1350);
    expect(compWall).toBeDefined();
    expect(compWall!.entry.rawRatio).toBe('1 : 10');
    expect(compWall!.label).toBe('1 : 10 (1 350 u)');
  });

  it('simulates instant fill slippage on wantQty = 60 (46*12 + 14*13 = 734 chaos)', () => {
    const parsed = parseExchangeOrderbookFromOcr(buildRealOmenOrderbookPayload(), MOCK_CATALOG)!;
    const sim = simulateInstantFill(parsed.available, 60);

    expect(sim).not.toBeNull();
    expect(sim!.filledWantQty).toBe(60);
    expect(sim!.unfilledWantQty).toBe(0);
    expect(sim!.totalHaveCost).toBe(734);
    expect(sim!.levelsConsumed).toBe(2);
    expect(sim!.hasSlippage).toBe(true);
    expect(sim!.exhaustedBook).toBe(false);
    expect(sim!.warning).toMatch(/Slippage/);
  });

  it('builds Short-term Order strictly ahead of 1:10.25 and Long-term Order ahead of 1:10 wall for Omen / Chaos', () => {
    const parsed = parseExchangeOrderbookFromOcr(buildRealOmenOrderbookPayload(), MOCK_CATALOG)!;
    const analysis = analyzeLiveOrderbook(parsed, {
      wantQty: 10,
      wantUnitExalted: 120,
      locale: 'fr',
    });

    const instant = analysis.strategies.find((s) => s.kind === 'instant')!;
    const shortOrder = analysis.strategies.find((s) => s.kind === 'short')!;
    const longOrder = analysis.strategies.find((s) => s.kind === 'long')!;

    expect(instant.available).toBe(true);
    expect(instant.title).toBe('Achat direct');
    expect(instant.wantQty).toBe(10);
    expect(instant.haveQty).toBe(120);

    // 43 Omen of Sanctification (~5160 ex) must NEVER be skipped as dust
    expect(analysis.skippedDustStock).toBe(0);
    expect(shortOrder.available).toBe(true);
    expect(shortOrder.title).toBe('Offre court terme');
    expect(shortOrder.skippedDustStock).toBeUndefined();
    expect(shortOrder.effectiveHavePerWant).toBeGreaterThan(10.25);
    expect(shortOrder.effectiveHavePerWant).toBeLessThan(12);
    expect(shortOrder.savingsHave).toBeGreaterThan(0);
    expect(shortOrder.savingsPct).toBeGreaterThan(0);
    expect(shortOrder.goldNote).toMatch(/non rembours/i);

    // Long-term Order sits behind 43 + 102 = 145 u and strictly ahead of the 1:10 [1350] wall
    expect(longOrder.available).toBe(true);
    expect(longOrder.title).toBe('Offre long terme');
    expect(longOrder.queueAheadStock).toBe(145);
    expect(longOrder.wallStock).toBe(1350);
    expect(longOrder.effectiveHavePerWant).toBeGreaterThan(10);
    expect(longOrder.effectiveHavePerWant).toBeLessThan(10.2);
    expect(longOrder.savingsPct - shortOrder.savingsPct).toBeGreaterThanOrEqual(2.0);
  });

  it('handles reversed orientation (301 : 1 Exalted Orb / Divine Orb) accurately', () => {
    const payload: CursorOcrPayload = {
      cursorRelX: 490,
      cursorRelY: 80,
      captureWidth: 980,
      captureHeight: 580,
      lines: [
        { text: 'Exalted Orb', x: 95, y: 46, width: 120, height: 18 },
        { text: 'Divine Orb', x: 745, y: 46, width: 105, height: 18 },
        { text: 'AVAILAB1E TRADES', x: 405, y: 120, width: 170, height: 18 },
        { text: 'Ratio', x: 375, y: 145, width: 42, height: 15 },
        { text: 'Stock', x: 560, y: 145, width: 45, height: 15 },
        { text: '301 : 1', x: 375, y: 170, width: 64, height: 16 },
        { text: '1 505', x: 558, y: 170, width: 44, height: 16 },
        { text: '299 : 1', x: 375, y: 194, width: 64, height: 16 },
        { text: '3 000', x: 558, y: 194, width: 44, height: 16 },
        { text: 'C0MPETING TRADES', x: 405, y: 240, width: 170, height: 18 },
        { text: '310 : 1', x: 375, y: 270, width: 64, height: 16 },
        { text: '1 240', x: 558, y: 270, width: 44, height: 16 },
        { text: '320 : 1', x: 375, y: 294, width: 64, height: 16 },
        { text: '6 400', x: 558, y: 294, width: 44, height: 16 },
      ],
    };

    const parsed = parseExchangeOrderbookFromOcr(payload, MOCK_CATALOG)!;
    expect(parsed.wantCurrency?.id).toBe('exalted');
    expect(parsed.haveCurrency?.id).toBe('divine');

    // Top-of-book spread: ((1/301) - (1/310)) / (1/301) * 100 = 2.9%
    const analysis = analyzeLiveOrderbook(parsed, { wantQty: 2000 });
    expect(analysis.spreadPct).toBeCloseTo(2.9, 1);
    expect(analysis.verdictTone).toBe('instant');

    // Slippage when consuming 1505 @ 301:1 and 495 @ 299:1
    expect(analysis.instantFill!.levelsConsumed).toBe(2);
    expect(analysis.instantFill!.hasSlippage).toBe(true);
    const expectedDivCost = 1505 / 301 + 495 / 299;
    expect(analysis.instantFill!.totalHaveCost).toBeCloseTo(expectedDivCost, 3);

    // Short-term integer strategy must sit strictly inside (1/310, 1/301) -> wantPerHave in (301, 310)
    const shortOrder = analysis.strategies.find((s) => s.kind === 'short')!;
    expect(shortOrder.available).toBe(true);
    expect(shortOrder.effectiveHavePerWant).toBeGreaterThan(1 / 310);
    expect(shortOrder.effectiveHavePerWant).toBeLessThan(1 / 301);
  });

  it('returns null when no orderbook header is present and preserves CurrencyCard fallback on 980x580 crop', () => {
    const gridPayload: CursorOcrPayload = {
      cursorRelX: 490,
      cursorRelY: 80,
      captureWidth: 980,
      captureHeight: 580,
      lines: [
        { text: 'Chaos Orb', x: 200, y: 72, width: 92, height: 18 },
        { text: 'Orb of Annulment', x: 515, y: 72, width: 140, height: 18 },
        { text: 'Divine Orb', x: 740, y: 72, width: 92, height: 18 },
      ],
    };

    expect(parseExchangeOrderbookFromOcr(gridPayload, MOCK_CATALOG)).toBeNull();

    const fallbackMatch = matchCurrencyFromOcrLines(gridPayload, MOCK_CATALOG);
    expect(fallbackMatch).not.toBeNull();
    expect(fallbackMatch!.id).toBe('annul');
    expect(fallbackMatch!.spatialPass).toBe('slot');
  });

  it('parses real Exalted Orb 1440p capture (noisy separators), excludes tail buckets from walls, and avoids 1:1 rounding', () => {
    const payload: CursorOcrPayload = {
      cursorRelX: 800,
      cursorRelY: 220,
      captureWidth: 1600,
      captureHeight: 1120,
      lines: [
        // Left header (`I WANT`) with slightly different vertical position than `I HAVE`
        { text: 'I WANT', x: 180, y: 80, width: 70, height: 18 },
        { text: 'Exalted Orb', x: 160, y: 116, width: 120, height: 20 },
        // Right header (`I HAVE`) offset vertically by 18px
        { text: 'I HAVE', x: 1260, y: 98, width: 70, height: 18 },
        { text: 'Chaos Orb', x: 1245, y: 134, width: 100, height: 20 },
        // Central tooltip (`AVAILABLE TRADES` + `COMPETING TRADES`) with noisy OCR separators
        { text: 'AVAILABLE TRADES', x: 690, y: 260, width: 220, height: 22 },
        { text: 'Ratio', x: 660, y: 292, width: 52, height: 18 },
        { text: 'Stock', x: 890, y: 292, width: 54, height: 18 },
        { text: '1.56 1', x: 655, y: 326, width: 70, height: 18 },
        { text: '42', x: 905, y: 326, width: 28, height: 18 },
        { text: '1.50 ; 1', x: 655, y: 356, width: 78, height: 18 },
        { text: '88', x: 905, y: 356, width: 28, height: 18 },
        { text: '1.40 : 1', x: 655, y: 386, width: 78, height: 18 },
        { text: '96', x: 905, y: 386, width: 28, height: 18 },
        { text: '1.30:1 130', x: 655, y: 416, width: 278, height: 18 },
        { text: '1.20 : 1', x: 655, y: 446, width: 78, height: 18 },
        { text: '341', x: 898, y: 446, width: 38, height: 18 },
        { text: '< 1.20 : 1', x: 642, y: 476, width: 92, height: 18 },
        { text: '12 765', x: 876, y: 476, width: 62, height: 18 },
        { text: 'COMPETING TRADES', x: 690, y: 540, width: 224, height: 22 },
        { text: 'Ratio', x: 660, y: 572, width: 52, height: 18 },
        { text: 'Stock', x: 890, y: 572, width: 54, height: 18 },
        { text: '1.71 : 1', x: 655, y: 606, width: 78, height: 18 },
        { text: '55', x: 905, y: 606, width: 28, height: 18 },
        { text: '1.80 1', x: 655, y: 636, width: 70, height: 18 },
        { text: '120', x: 898, y: 636, width: 38, height: 18 },
        { text: '1.91 ; 1', x: 655, y: 666, width: 78, height: 18 },
        { text: '160', x: 898, y: 666, width: 38, height: 18 },
        { text: '1.95 : 1', x: 655, y: 696, width: 78, height: 18 },
        { text: '210', x: 898, y: 696, width: 38, height: 18 },
        { text: '1.96 : 1', x: 655, y: 726, width: 78, height: 18 },
        { text: '190', x: 898, y: 726, width: 38, height: 18 },
        { text: '> 1.96 : 1', x: 642, y: 756, width: 92, height: 18 },
        { text: '8000', x: 890, y: 756, width: 48, height: 18 },
      ],
    };

    const parsed = parseExchangeOrderbookFromOcr(payload, MOCK_CATALOG);
    expect(parsed).not.toBeNull();
    expect(parsed!.wantCurrency?.id).toBe('exalted');
    expect(parsed!.haveCurrency?.id).toBe('chaos');
    expect(parsed!.available).toHaveLength(6);
    expect(parsed!.competing).toHaveLength(6);
    expect(parsed!.available[5]).toMatchObject({ isTailBucket: true, stock: 12765 });
    expect(parsed!.competing[5]).toMatchObject({ isTailBucket: true, stock: 8000 });
    expect(parsed!.exchangeOuterBounds?.left).toBeLessThanOrEqual(160);
    expect(parsed!.exchangeOuterBounds?.right).toBeGreaterThanOrEqual(1345);

    const analysis = analyzeLiveOrderbook(parsed!, { wantQty: 1 });
    // Spread = ((1/1.56) - (1/1.71)) / (1/1.56) * 100 = 8.8%
    expect(analysis.spreadPct).toBeCloseTo(8.8, 1);

    // Tail buckets `< 1.20 : 1 (12 765)` and `> 1.96 : 1 (8000)` must NEVER be classified as walls
    expect(analysis.walls.some((w) => w.entry.isTailBucket)).toBe(false);
    expect(analysis.orderbook.available[5]?.isWall).toBeFalsy();
    expect(analysis.orderbook.competing[5]?.isWall).toBeFalsy();

    // Instant strategy on wantQty = 1 must NOT show misleading `1 : 1`
    const instant = analysis.strategies.find((s) => s.kind === 'instant')!;
    expect(instant.available).toBe(true);
    expect(instant.formattedRatio).toBe('1.56 : 1');
    expect(instant.formattedRatio).not.toBe('1 : 1');
    expect(instant.isRoundedMinUnit).toBe(true);
    expect(instant.roundingNote).toContain('1.56');

    // Short-term Order must sit strictly between 1.56 and 1.71
    const shortOrder = analysis.strategies.find((s) => s.kind === 'short')!;
    expect(shortOrder.available).toBe(true);
    expect(shortOrder.effectiveWantPerHave).toBeGreaterThan(1.56);
    expect(shortOrder.effectiveWantPerHave).toBeLessThan(1.71);
  });

  it('recovers clipped LAB LE TRADES, stacked Blacksmiths Whetstone, 1.20 1, repairs 11.43->1.43, and ignores orphan stock 8151', () => {
    const payload: CursorOcrPayload = {
      cursorRelX: 540,
      cursorRelY: 220,
      captureWidth: 1331,
      captureHeight: 1120,
      lines: [
        // Left `I WANT` box
        { text: 'I WANT', x: 90, y: 80, width: 70, height: 18 },
        { text: 'Exalted Orb', x: 80, y: 112, width: 120, height: 20 },
        // Right `I HAVE` box with name split on 2 stacked lines
        { text: 'I HAVE', x: 960, y: 80, width: 70, height: 18 },
        { text: "Blacksmith's", x: 950, y: 112, width: 126, height: 20 },
        { text: 'Whetstone', x: 955, y: 134, width: 110, height: 20 },
        // Clipped `AVAILABLE TRADES` header (`LAB LE TRADES`)
        { text: 'LAB LE TRADES', x: 430, y: 260, width: 170, height: 20 },
        { text: 'Ratio', x: 400, y: 292, width: 52, height: 18 },
        { text: 'Stock', x: 640, y: 292, width: 54, height: 18 },
        { text: '1.05 : 1', x: 398, y: 326, width: 78, height: 18 },
        { text: '110', x: 650, y: 326, width: 38, height: 18 },
        { text: '1.03 : 1', x: 398, y: 356, width: 78, height: 18 },
        { text: '31', x: 655, y: 356, width: 28, height: 18 },
        { text: '< 1.03 : 1', x: 384, y: 386, width: 92, height: 18 },
        { text: '12562', x: 632, y: 386, width: 60, height: 18 },
        // `COMPETING TRADES,` with trailing comma, space ratio `1.20 1`, OCR spike `11.43 : 1`, orphan stock `8151`, and tail `> 1.50 : 1`
        { text: 'COMPETING TRADES,', x: 425, y: 450, width: 210, height: 20 },
        { text: 'Ratio', x: 400, y: 482, width: 52, height: 18 },
        { text: 'Stock', x: 640, y: 482, width: 54, height: 18 },
        { text: '1.20 1', x: 398, y: 516, width: 70, height: 18 },
        { text: '667', x: 650, y: 516, width: 38, height: 18 },
        { text: '11.43 : 1', x: 390, y: 546, width: 88, height: 18 },
        { text: '119', x: 650, y: 546, width: 38, height: 18 },
        { text: '1.50 : 1', x: 398, y: 576, width: 78, height: 18 },
        { text: '70', x: 655, y: 576, width: 28, height: 18 },
        // Orphan stock from an unreadable ratio line strictly between 1.50 and > 1.50
        { text: '8151', x: 642, y: 606, width: 48, height: 18 },
        { text: '> 1.50 : 1', x: 384, y: 636, width: 92, height: 18 },
        { text: '130043', x: 624, y: 636, width: 70, height: 18 },
      ],
    };

    const parsed = parseExchangeOrderbookFromOcr(payload, MOCK_CATALOG);
    expect(parsed).not.toBeNull();
    expect(parsed!.wantCurrency?.id).toBe('exalted');
    expect(parsed!.haveCurrency?.id).toBe('blacksmiths-whetstone');

    // All 3 AVAILABLE rows recovered from clipped `LAB LE TRADES`
    expect(parsed!.available).toHaveLength(3);
    expect(parsed!.available[0]).toMatchObject({ wantUnit: 1.05, haveUnit: 1, stock: 110 });
    expect(parsed!.available[1]).toMatchObject({ wantUnit: 1.03, haveUnit: 1, stock: 31 });
    expect(parsed!.available[2]).toMatchObject({ wantUnit: 1.03, haveUnit: 1, stock: 12562, isTailBucket: true });

    // COMPETING rows: `1.20 1` parsed, `11.43 : 1` repaired to `1.43 : 1`, `8151` orphan skipped, `> 1.50 : 1` gets `130043`
    expect(parsed!.competing).toHaveLength(4);
    expect(parsed!.competing[0]).toMatchObject({ wantUnit: 1.2, haveUnit: 1, stock: 667 });
    expect(parsed!.competing[1]).toMatchObject({ wantUnit: 1.43, haveUnit: 1, stock: 119 });
    expect(parsed!.competing[2]).toMatchObject({ wantUnit: 1.5, haveUnit: 1, stock: 70 });
    expect(parsed!.competing[3]).toMatchObject({
      wantUnit: 1.5,
      haveUnit: 1,
      stock: 130043,
      isTailBucket: true,
    });

    const analysis = analyzeLiveOrderbook(parsed!, { wantQty: 10 });
    // Spread between 1.05:1 (0.9524) and 1.20:1 (0.8333) = 12.5%
    expect(analysis.spreadPct).toBeCloseTo(12.5, 1);
    expect(analysis.walls.some((w) => w.entry.isTailBucket)).toBe(false);
  });

  it('recovers AVAILABLE rows above COMPETING TRADES even when the AVAILABLE header is completely absent', () => {
    const payload: CursorOcrPayload = {
      cursorRelX: 540,
      cursorRelY: 220,
      captureWidth: 1331,
      captureHeight: 1120,
      lines: [
        { text: 'Ratio', x: 400, y: 292, width: 52, height: 18 },
        { text: 'Stock', x: 640, y: 292, width: 54, height: 18 },
        { text: '1.05 : 1', x: 398, y: 326, width: 78, height: 18 },
        { text: '110', x: 650, y: 326, width: 38, height: 18 },
        { text: '1.03 : 1', x: 398, y: 356, width: 78, height: 18 },
        { text: '31', x: 655, y: 356, width: 28, height: 18 },
        { text: 'COMPETING TRADES', x: 425, y: 450, width: 210, height: 20 },
        { text: '1.20 : 1', x: 398, y: 516, width: 78, height: 18 },
        { text: '667', x: 650, y: 516, width: 38, height: 18 },
      ],
    };

    const parsed = parseExchangeOrderbookFromOcr(payload, MOCK_CATALOG);
    expect(parsed).not.toBeNull();
    expect(parsed!.available).toHaveLength(2);
    expect(parsed!.competing).toHaveLength(1);
    expect(parsed!.available[0]).toMatchObject({ wantUnit: 1.05, haveUnit: 1, stock: 110 });
    expect(parsed!.competing[0]).toMatchObject({ wantUnit: 1.2, haveUnit: 1, stock: 667 });
  });

  it('reproduces the real 37-segment 1615x1209 dump (dl.50, truncated : 1, Black/Blacksmith dedup, duplicate trailing 2.08 tail)', () => {
    const payload: CursorOcrPayload = {
      cursorRelX: 830,
      cursorRelY: 220,
      captureWidth: 1615,
      captureHeight: 1209,
      captureOriginX: 0,
      captureOriginY: 0,
      lines: [
        // Left side `I WANT`
        { text: 'I WANT', x: 185, y: 120, width: 78, height: 18 },
        { text: 'Exalted Orb', x: 175, y: 162, width: 132, height: 22 },
        // Top center `Market Ratio`
        { text: 'MARKET RATIO', x: 750, y: 110, width: 148, height: 18 },
        { text: '1.50 : 1', x: 775, y: 136, width: 82, height: 18 },
        // Right side `I HAVE` with overlapping truncated OCR stub `Black` beside `Blacksmith's`
        { text: 'I HAVE', x: 1125, y: 120, width: 78, height: 18 },
        { text: 'Black', x: 1122, y: 158, width: 58, height: 20 },
        { text: "Blacksmith's", x: 1120, y: 158, width: 130, height: 20 },
        { text: 'Whetstone', x: 1124, y: 182, width: 112, height: 20 },
        // Central orderbook headers
        { text: 'AVAILABLE TRADES', x: 740, y: 270, width: 204, height: 22 },
        { text: 'Ratio', x: 754, y: 304, width: 52, height: 18 },
        { text: 'Stock', x: 938, y: 304, width: 56, height: 18 },
        // AVAILABLE rows (noisy `dl.50`, full `1.20 : 1`, truncated `1.11 •`, truncated `< 1.11 •`)
        { text: 'dl.50', x: 754, y: 338, width: 52, height: 18 },
        { text: '30', x: 952, y: 338, width: 28, height: 18 },
        { text: '1.20 : 1', x: 754, y: 372, width: 76, height: 18 },
        { text: '42', x: 952, y: 372, width: 28, height: 18 },
        { text: '1.11 •', x: 754, y: 406, width: 58, height: 18 },
        { text: '620', x: 944, y: 406, width: 38, height: 18 },
        { text: '< 1.11 •', x: 740, y: 440, width: 74, height: 18 },
        { text: '12875', x: 924, y: 440, width: 60, height: 18 },
        // COMPETING headers
        { text: 'COMPETING TRADES', x: 738, y: 510, width: 210, height: 22 },
        { text: 'Ratio', x: 754, y: 544, width: 52, height: 18 },
        { text: 'Stock', x: 938, y: 544, width: 56, height: 18 },
        // COMPETING rows (`2.02 :` x2, `2.07 : 1`, `2.08 •`, `[754,693] 2.08 •` + `[819,695] 1`)
        { text: '2.02 :', x: 754, y: 576, width: 58, height: 18 },
        { text: '100', x: 944, y: 576, width: 38, height: 18 },
        { text: '2.02 :', x: 754, y: 606, width: 58, height: 18 },
        { text: '88', x: 952, y: 606, width: 28, height: 18 },
        { text: '2.07 : 1', x: 754, y: 636, width: 76, height: 18 },
        { text: '29', x: 952, y: 636, width: 28, height: 18 },
        { text: '2.08 •', x: 754, y: 666, width: 58, height: 18 },
        { text: '12', x: 952, y: 666, width: 28, height: 18 },
        { text: '2.08 •', x: 754, y: 693, width: 58, height: 18 },
        { text: '1', x: 819, y: 695, width: 12, height: 16 },
        { text: '7898', x: 936, y: 694, width: 48, height: 18 },
        // Extra UI noise segments below / far sides
        { text: 'PLACE ORDER', x: 380, y: 310, width: 140, height: 22 },
        { text: '360', x: 420, y: 260, width: 40, height: 18 },
        { text: '3', x: 320, y: 165, width: 14, height: 18 },
        { text: '2', x: 1030, y: 165, width: 14, height: 18 },
      ],
    };

    const parsed = parseExchangeOrderbookFromOcr(payload, MOCK_CATALOG);
    expect(parsed).not.toBeNull();
    expect(parsed!.wantCurrency?.id).toBe('exalted');
    expect(parsed!.haveCurrency?.id).toBe('blacksmiths-whetstone');

    // AVAILABLE: 1.50:1 (30), 1.20:1 (42), 1.11:1 (620), < 1.11:1 (tail, 12875)
    expect(parsed!.available).toHaveLength(4);
    expect(parsed!.available[0]).toMatchObject({ wantUnit: 1.5, haveUnit: 1, stock: 30, isTailBucket: false });
    expect(parsed!.available[1]).toMatchObject({ wantUnit: 1.2, haveUnit: 1, stock: 42, isTailBucket: false });
    expect(parsed!.available[2]).toMatchObject({ wantUnit: 1.11, haveUnit: 1, stock: 620, isTailBucket: false });
    expect(parsed!.available[3]).toMatchObject({
      wantUnit: 1.11,
      haveUnit: 1,
      stock: 12875,
      isTailBucket: true,
    });

    // COMPETING: 2.02:1 (100), 2.02:1 (88), 2.07:1 (29), 2.08:1 (12), > 2.08:1 (auto-detected tail, 7898)
    expect(parsed!.competing).toHaveLength(5);
    expect(parsed!.competing[0]).toMatchObject({ wantUnit: 2.02, haveUnit: 1, stock: 100, isTailBucket: false });
    expect(parsed!.competing[1]).toMatchObject({ wantUnit: 2.02, haveUnit: 1, stock: 88, isTailBucket: false });
    expect(parsed!.competing[2]).toMatchObject({ wantUnit: 2.07, haveUnit: 1, stock: 29, isTailBucket: false });
    expect(parsed!.competing[3]).toMatchObject({ wantUnit: 2.08, haveUnit: 1, stock: 12, isTailBucket: false });
    expect(parsed!.competing[4]).toMatchObject({
      wantUnit: 2.08,
      haveUnit: 1,
      stock: 7898,
      isTailBucket: true,
    });

    // Spread between bestAsk 1.50:1 and bestBid 2.02:1 = ((1/1.50 - 1/2.02) / (1/1.50)) * 100 = 25.7%
    const analysis = analyzeLiveOrderbook(parsed!, { wantQty: 10 });
    expect(analysis.spreadPct).toBeCloseTo(25.7, 1);
    expect(analysis.walls.some((w) => w.entry.isTailBucket)).toBe(false);
    expect(analysis.orderbook.competing[4]?.isWall).toBeFalsy();
  });

  it('recovers AVAILABLE and COMPETING sections from two stacked Ratio/Stock header pairs when both title banners are missing', () => {
    const payload: CursorOcrPayload = {
      cursorRelX: 540,
      cursorRelY: 200,
      captureWidth: 1331,
      captureHeight: 1120,
      lines: [
        // Block 1 (no AVAILABLE TRADES title banner)
        { text: 'Ratio', x: 400, y: 280, width: 52, height: 18 },
        { text: 'Stock', x: 640, y: 280, width: 54, height: 18 },
        { text: '1.50 : 1', x: 398, y: 314, width: 78, height: 18 },
        { text: '30', x: 655, y: 314, width: 28, height: 18 },
        { text: '1.20 : 1', x: 398, y: 344, width: 78, height: 18 },
        { text: '42', x: 655, y: 344, width: 28, height: 18 },
        // Block 2 (no COMPETING TRADES title banner)
        { text: 'Ratio', x: 400, y: 460, width: 52, height: 18 },
        { text: 'Stock', x: 640, y: 460, width: 54, height: 18 },
        { text: '2.02 : 1', x: 398, y: 494, width: 78, height: 18 },
        { text: '100', x: 650, y: 494, width: 38, height: 18 },
      ],
    };

    const parsed = parseExchangeOrderbookFromOcr(payload, MOCK_CATALOG);
    expect(parsed).not.toBeNull();
    expect(parsed!.available).toHaveLength(2);
    expect(parsed!.competing).toHaveLength(1);
    expect(parsed!.available[0]).toMatchObject({ wantUnit: 1.5, haveUnit: 1, stock: 30 });
    expect(parsed!.competing[0]).toMatchObject({ wantUnit: 2.02, haveUnit: 1, stock: 100 });
  });

  it('strips Roman/OCR tier badges (III/II) on stacked names and parses fragmented short/decimal ratios', () => {
    const payload: CursorOcrPayload = {
      cursorRelX: 540,
      cursorRelY: 200,
      captureWidth: 1331,
      captureHeight: 1120,
      lines: [
        { text: 'I WANT', x: 90, y: 80, width: 70, height: 18 },
        { text: 'Perfect Orb of', x: 80, y: 112, width: 130, height: 18 },
        { text: 'III Transmutation', x: 76, y: 134, width: 150, height: 18 },
        { text: 'I HAVE', x: 960, y: 80, width: 70, height: 18 },
        { text: 'Exalted Orb', x: 950, y: 116, width: 115, height: 18 },
        { text: 'AVAILABLE TRADES', x: 420, y: 240, width: 190, height: 20 },
        { text: 'Ratio', x: 400, y: 274, width: 52, height: 18 },
        { text: 'Stock', x: 640, y: 274, width: 54, height: 18 },
        // Fragmented `1 : 21` and `1 : 22.20`
        { text: '1', x: 398, y: 310, width: 12, height: 18 },
        { text: ':', x: 416, y: 310, width: 8, height: 18 },
        { text: '21', x: 430, y: 310, width: 24, height: 18 },
        { text: '85', x: 655, y: 310, width: 28, height: 18 },
        { text: '1', x: 398, y: 342, width: 12, height: 18 },
        { text: '•', x: 416, y: 342, width: 8, height: 18 },
        { text: '22', x: 430, y: 342, width: 24, height: 18 },
        { text: '.20', x: 458, y: 342, width: 28, height: 18 },
        { text: '5', x: 660, y: 342, width: 16, height: 18 },
        // Short integer ratio `2 : 1` in its own test below via COMPETING
        { text: 'COMPETING TRADES', x: 420, y: 400, width: 195, height: 20 },
        { text: 'Ratio', x: 400, y: 434, width: 52, height: 18 },
        { text: 'Stock', x: 640, y: 434, width: 54, height: 18 },
        { text: '1', x: 398, y: 468, width: 12, height: 18 },
        { text: ';', x: 416, y: 468, width: 8, height: 18 },
        { text: '18', x: 430, y: 468, width: 24, height: 18 },
        { text: '120', x: 650, y: 468, width: 38, height: 18 },
      ],
    };

    const parsed = parseExchangeOrderbookFromOcr(payload, MOCK_CATALOG);
    expect(parsed).not.toBeNull();
    expect(parsed!.wantCurrency?.id).toBe('perfect-orb-of-transmutation');
    expect(parsed!.available).toHaveLength(2);
    expect(parsed!.available[0]).toMatchObject({ wantUnit: 1, haveUnit: 21, stock: 85 });
    expect(parsed!.available[1]).toMatchObject({ wantUnit: 1, haveUnit: 22.2, stock: 5 });
    expect(parsed!.competing[0]).toMatchObject({ wantUnit: 1, haveUnit: 18, stock: 120 });

    // Short integer ratio `2 : 1` (`3123`)
    const shortRatioPayload: CursorOcrPayload = {
      cursorRelX: 540,
      cursorRelY: 200,
      captureWidth: 1331,
      captureHeight: 1120,
      lines: [
        { text: 'AVAILABLE TRADES', x: 420, y: 240, width: 190, height: 20 },
        { text: 'Ratio', x: 400, y: 274, width: 52, height: 18 },
        { text: 'Stock', x: 640, y: 274, width: 54, height: 18 },
        { text: '2', x: 398, y: 310, width: 14, height: 18 },
        { text: ':', x: 418, y: 310, width: 8, height: 18 },
        { text: '1', x: 432, y: 310, width: 12, height: 18 },
        { text: '3123', x: 642, y: 310, width: 48, height: 18 },
      ],
    };
    const shortParsed = parseExchangeOrderbookFromOcr(shortRatioPayload, MOCK_CATALOG);
    expect(shortParsed!.available[0]).toMatchObject({ wantUnit: 2, haveUnit: 1, stock: 3123 });
  });

  it('keeps Short-term Order strictly ahead of bestBid (5:1 vs 5.20:1, never 5.20:1)', () => {
    const augBook = {
      available: [{ wantUnit: 5, haveUnit: 1, havePerWant: 1 / 5, wantPerHave: 5, stock: 200, isTailBucket: false, rawRatio: '5 : 1' }],
      competing: [{ wantUnit: 5.2, haveUnit: 1, havePerWant: 1 / 5.2, wantPerHave: 5.2, stock: 500, isTailBucket: false, rawRatio: '5.20 : 1' }],
      wantCurrency: { id: 'perfect-orb-of-augmentation', name: 'Perfect Orb of Augmentation', category: 'Currency', confidence: 1, matchedLine: 'Perfect Orb of Augmentation' },
      haveCurrency: { id: 'exalted', name: 'Exalted Orb', category: 'Currency', confidence: 1, matchedLine: 'Exalted Orb' },
      panelBounds: { left: 400, right: 700, top: 240, bottom: 500 },
      ratioColumnSplitX: 550,
      rawAvailableCount: 1,
      rawCompetingCount: 1,
    };

    for (const qty of [1, 5, 10, 25]) {
      const analysis = analyzeLiveOrderbook(augBook, { wantQty: qty, wantUnitExalted: 5 });
      const shortOrder = analysis.strategies.find((s) => s.kind === 'short')!;
      expect(shortOrder.available).toBe(true);
      expect(shortOrder.effectiveWantPerHave).toBeLessThan(5.2);
      expect(shortOrder.effectiveWantPerHave).toBeGreaterThan(5.0);
      expect(shortOrder.effectiveHavePerWant).toBeGreaterThan(1 / 5.2 + 1e-6);
      expect(shortOrder.effectiveHavePerWant).toBeLessThan(1 / 5.0 - 1e-6);
    }
  });

  it('skips dust on Exalted <-> Vaal Orb (10 u at 5.20:1) and disables Long-term Order when 5.50:1 adds < +2%', () => {
    const vaalBook = {
      available: [
        { wantUnit: 5, haveUnit: 1, havePerWant: 1 / 5, wantPerHave: 5, stock: 50, isTailBucket: false, rawRatio: '5 : 1' },
      ],
      competing: [
        { wantUnit: 5.2, haveUnit: 1, havePerWant: 1 / 5.2, wantPerHave: 5.2, stock: 10, isTailBucket: false, rawRatio: '5.20 : 1' },
        { wantUnit: 5.45, haveUnit: 1, havePerWant: 1 / 5.45, wantPerHave: 5.45, stock: 1000, isTailBucket: false, rawRatio: '5.45 : 1' },
        { wantUnit: 5.5, haveUnit: 1, havePerWant: 1 / 5.5, wantPerHave: 5.5, stock: 1204, isTailBucket: false, rawRatio: '5.50 : 1' },
      ],
      wantCurrency: { id: 'exalted', name: 'Exalted Orb', category: 'Currency', confidence: 1, matchedLine: 'Exalted Orb' },
      haveCurrency: { id: 'vaal', name: 'Vaal Orb', category: 'Currency', confidence: 1, matchedLine: 'Vaal Orb' },
      panelBounds: { left: 400, right: 700, top: 240, bottom: 500 },
      ratioColumnSplitX: 550,
      rawAvailableCount: 1,
      rawCompetingCount: 3,
    };

    const analysis = analyzeLiveOrderbook(vaalBook, {
      wantQty: 10,
      wantUnitExalted: 1,
      locale: 'fr',
    });

    expect(analysis.skippedDustStock).toBe(10);
    expect(analysis.shortTermAnchor?.rawRatio).toBe('5.45 : 1');
    // Real spread uses 5.45:1 instead of dust 5.20:1: (1 - 5/5.45) * 100 = 8.3%
    expect(analysis.spreadPct).toBeCloseTo(8.3, 1);
    expect(analysis.verdictTone).toBe('limit');

    const shortOrder = analysis.strategies.find((s) => s.kind === 'short')!;
    const longOrder = analysis.strategies.find((s) => s.kind === 'long')!;
    expect(shortOrder.available).toBe(true);
    expect(shortOrder.skippedDustStock).toBe(10);
    expect(shortOrder.effectiveWantPerHave).toBeLessThan(5.45);
    expect(shortOrder.effectiveWantPerHave).toBeGreaterThan(5.0);

    // 5.50:1 cannot provide >= +2.0% extra savings beyond shortOrder -> Long-term Order stays inactive
    expect(longOrder.available).toBe(false);
    expect(longOrder.unavailableReason).toBe('Pas de mur plus rentable plus bas');
  });

  it('skips dust on Exalted <-> Blacksmiths Whetstone (16 u at 1.25:1) and activates Long-term Order ahead of 2:1 [3123] wall', () => {
    const whetBook = {
      available: [
        { wantUnit: 1.15, haveUnit: 1, havePerWant: 1 / 1.15, wantPerHave: 1.15, stock: 490, isTailBucket: false, rawRatio: '1.15 : 1' },
      ],
      competing: [
        { wantUnit: 1.25, haveUnit: 1, havePerWant: 1 / 1.25, wantPerHave: 1.25, stock: 16, isTailBucket: false, rawRatio: '1.25 : 1' },
        { wantUnit: 1.9, haveUnit: 1, havePerWant: 1 / 1.9, wantPerHave: 1.9, stock: 140, isTailBucket: false, rawRatio: '1.90 : 1' },
        { wantUnit: 1.96, haveUnit: 1, havePerWant: 1 / 1.96, wantPerHave: 1.96, stock: 96, isTailBucket: false, rawRatio: '1.96 : 1' },
        { wantUnit: 2, haveUnit: 1, havePerWant: 0.5, wantPerHave: 2, stock: 3123, isTailBucket: false, rawRatio: '2 : 1' },
      ],
      wantCurrency: { id: 'exalted', name: 'Exalted Orb', category: 'Currency', confidence: 1, matchedLine: 'Exalted Orb' },
      haveCurrency: { id: 'blacksmiths-whetstone', name: "Blacksmith's Whetstone", category: 'Currency', confidence: 1, matchedLine: "Blacksmith's Whetstone" },
      panelBounds: { left: 400, right: 700, top: 240, bottom: 500 },
      ratioColumnSplitX: 550,
      rawAvailableCount: 1,
      rawCompetingCount: 4,
    };

    const analysis = analyzeLiveOrderbook(whetBook, {
      wantQty: 10,
      wantUnitExalted: 1,
      locale: 'en',
    });

    expect(analysis.skippedDustStock).toBe(16);
    expect(analysis.shortTermAnchor?.rawRatio).toBe('1.90 : 1');
    // Real spread uses 1.90:1 instead of dust 1.25:1: (1 - 1.15/1.90) * 100 = 39.5%
    expect(analysis.spreadPct).toBeCloseTo(39.5, 1);

    const shortOrder = analysis.strategies.find((s) => s.kind === 'short')!;
    const longOrder = analysis.strategies.find((s) => s.kind === 'long')!;

    expect(shortOrder.available).toBe(true);
    expect(shortOrder.skippedDustStock).toBe(16);
    expect(shortOrder.effectiveWantPerHave).toBeLessThan(1.9);
    expect(shortOrder.effectiveWantPerHave).toBeGreaterThan(1.15);

    expect(longOrder.available).toBe(true);
    expect(longOrder.queueAheadStock).toBe(16 + 140 + 96);
    expect(longOrder.wallStock).toBe(3123);
    expect(longOrder.effectiveWantPerHave).toBeLessThan(2);
    expect(longOrder.effectiveWantPerHave).toBeGreaterThan(1.96);
    expect(longOrder.savingsPct - shortOrder.savingsPct).toBeGreaterThanOrEqual(2.0);
  });

  it('filters aberrant first AVAILABLE row (5113:1 before 4.87/4.80/4.75 with COMPETING 5.20:1) and blocks implausible live cache entries', () => {
    const payload: CursorOcrPayload = {
      cursorRelX: 540,
      cursorRelY: 200,
      captureWidth: 1331,
      captureHeight: 1120,
      lines: [
        { text: 'I WANT', x: 90, y: 80, width: 70, height: 18 },
        { text: 'Perfect Orb of Augmentation', x: 80, y: 112, width: 210, height: 20 },
        { text: 'I HAVE', x: 960, y: 80, width: 70, height: 18 },
        { text: 'Exalted Orb', x: 950, y: 112, width: 120, height: 20 },
        { text: 'AVAILABLE TRADES', x: 420, y: 240, width: 190, height: 20 },
        { text: 'Ratio', x: 400, y: 274, width: 52, height: 18 },
        { text: 'Stock', x: 640, y: 274, width: 54, height: 18 },
        // Aberrant OCR scale glitch on row 0: `5113 : 1`
        { text: '5113 : 1', x: 392, y: 310, width: 84, height: 18 },
        { text: '12', x: 655, y: 310, width: 28, height: 18 },
        { text: '4.87 : 1', x: 398, y: 340, width: 78, height: 18 },
        { text: '100', x: 650, y: 340, width: 38, height: 18 },
        { text: '4.80 : 1', x: 398, y: 370, width: 78, height: 18 },
        { text: '210', x: 650, y: 370, width: 38, height: 18 },
        { text: '4.75 : 1', x: 398, y: 400, width: 78, height: 18 },
        { text: '90', x: 655, y: 400, width: 28, height: 18 },
        { text: 'COMPETING TRADES', x: 420, y: 460, width: 195, height: 20 },
        { text: 'Ratio', x: 400, y: 494, width: 52, height: 18 },
        { text: 'Stock', x: 640, y: 494, width: 54, height: 18 },
        { text: '5.20 : 1', x: 398, y: 528, width: 78, height: 18 },
        { text: '300', x: 650, y: 528, width: 38, height: 18 },
      ],
    };

    const parsed = parseExchangeOrderbookFromOcr(payload, MOCK_CATALOG);
    expect(parsed).not.toBeNull();
    // `5113 : 1` must be discarded -> real `bestAsk` is `4.87 : 1`
    expect(parsed!.available[0]).toMatchObject({ wantUnit: 4.87, haveUnit: 1, stock: 100 });
    expect(parsed!.available.some((e) => e.wantUnit > 100)).toBe(false);

    const analysis = analyzeLiveOrderbook(parsed!, { wantQty: 10 });
    expect(analysis.bestAsk?.wantUnit).toBe(4.87);
    expect(analysis.bestBid?.wantUnit).toBe(5.2);
    // Spread between 4.87:1 (0.2053) and 5.20:1 (0.1923) = ~6.3% (NOT 0.0%!)
    expect(analysis.spreadPct).toBeCloseTo(6.3, 1);

    // Direct plausibility guard for the 3-min session cache
    expect(isLiveOrderbookSpreadPlausible(1 / 5113, 1 / 5.2)).toBe(false);
    expect(isLiveOrderbookSpreadPlausible(1 / 4.87, 1 / 5.2)).toBe(true);
    expect(isLiveOrderbookSpreadPlausible(1 / 25, 1 / 24, 1 / 5)).toBe(false);
  });

  it('cleans UI labels and tier badges for multi-line Greater Orb of Augmentation OCR and returns null on bare I WANT', () => {
    const tieredCatalog: ExchangeCandidateItem[] = [
      ...MOCK_CATALOG,
      { id: 'aug', name: 'Orb of Augmentation', category: 'Currency', valueInExalted: 0.24 },
      { id: 'greater-orb-of-augmentation', name: 'Greater Orb of Augmentation', category: 'Currency', valueInExalted: 0.74 },
      { id: 'greater-orb-of-transmutation', name: 'Greater Orb of Transmutation', category: 'Currency', valueInExalted: 1.03 },
    ];

    expect(cleanExchangeOcrText('Greater Orb of\nII Augmentation')).toBe('Greater Orb of Augmentation');
    expect(cleanExchangeOcrText('I WANT\nGreater Orb of\n11 Augmentation')).toBe('Greater Orb of Augmentation');
    expect(cleanExchangeOcrText('I WANT\nMARKET RATIO\nPLACE ORDER')).toBe('');
    expect(cleanExchangeOcrText('Uncut Skill Gem (Level 11)')).toBe('Uncut Skill Gem (Level 11)');

    const m1 = matchCurrencyFromOcrText('Greater Orb of\nII Augmentation', tieredCatalog);
    expect(m1?.id).toBe('greater-orb-of-augmentation');
    expect(m1?.name).toBe('Greater Orb of Augmentation');

    const m2 = matchCurrencyFromOcrText('I WANT\nGreater Orb of\n11 Augmentation', tieredCatalog);
    expect(m2?.id).toBe('greater-orb-of-augmentation');
    expect(m2?.name).toBe('Greater Orb of Augmentation');

    const m3 = matchCurrencyFromOcrText('Greater Orb of\nI Augmentation', tieredCatalog);
    expect(m3?.id).toBe('greater-orb-of-augmentation');

    const m4 = matchCurrencyFromOcrText('Greater Orb of\nll\nAugmentation', tieredCatalog);
    expect(m4?.id).toBe('greater-orb-of-augmentation');

    const m5 = matchCurrencyFromOcrText('Greater Orb of || Augmentation', tieredCatalog);
    expect(m5?.id).toBe('greater-orb-of-augmentation');

    // Tolerant multi-line fuzzy / missing short word fallback
    const mFuzzy = matchCurrencyFromOcrText('Greater 0rb\nAugmentat1on', tieredCatalog);
    expect(mFuzzy?.id).toBe('greater-orb-of-augmentation');

    // UI chrome alone must never resolve to anything
    expect(matchCurrencyFromOcrText('I WANT', tieredCatalog)).toBeNull();
    expect(matchCurrencyFromOcrText('I HAVE', tieredCatalog)).toBeNull();
    expect(matchCurrencyFromOcrText('MARKET RATIO\nPLACE ORDER', tieredCatalog)).toBeNull();

    // Full spatial orderbook capture with 3-line split ("Greater Orb of" / "II" / "Augmentation")
    const payload: CursorOcrPayload = {
      cursorRelX: 520,
      cursorRelY: 160,
      captureWidth: 1200,
      captureHeight: 700,
      lines: [
        { text: 'I WANT', x: 100, y: 40, width: 65, height: 18 },
        { text: 'Greater Orb of', x: 80, y: 74, width: 130, height: 20 },
        { text: 'II', x: 136, y: 96, width: 18, height: 16 },
        { text: 'Augmentation', x: 88, y: 114, width: 116, height: 20 },
        { text: 'I HAVE', x: 900, y: 40, width: 62, height: 18 },
        { text: 'Chaos Orb', x: 888, y: 80, width: 98, height: 20 },
        { text: 'AVAILABLE TRADES', x: 430, y: 200, width: 185, height: 20 },
        { text: 'Ratio', x: 400, y: 230, width: 52, height: 18 },
        { text: 'Stock', x: 610, y: 230, width: 54, height: 18 },
        { text: '1 : 2', x: 400, y: 260, width: 50, height: 18 },
        { text: '42', x: 620, y: 260, width: 24, height: 18 },
        { text: 'COMPETING TRADES', x: 430, y: 310, width: 185, height: 20 },
        { text: 'Ratio', x: 400, y: 340, width: 52, height: 18 },
        { text: 'Stock', x: 610, y: 340, width: 54, height: 18 },
        { text: '1 : 1', x: 400, y: 370, width: 50, height: 18 },
        { text: '85', x: 620, y: 370, width: 24, height: 18 },
      ],
    };

    const parsed = parseExchangeOrderbookFromOcr(payload, tieredCatalog);
    expect(parsed?.wantCurrency?.id).toBe('greater-orb-of-augmentation');
    expect(parsed?.wantCurrency?.name).toBe('Greater Orb of Augmentation');
    expect(parsed?.haveCurrency?.id).toBe('chaos');
  });

  it('keeps all static Currency Exchange orbs selectable regardless of low/missing price and prioritizes orbs for "great"', () => {
    const staticData: TradeStaticCategory[] = [
      {
        id: 'Currency',
        entries: [
          { id: 'exalted', text: 'Exalted Orb', image: '/ex.png' },
          { id: 'chaos', text: 'Chaos Orb', image: '/c.png' },
          { id: 'divine', text: 'Divine Orb', image: '/div.png' },
          { id: 'greater-orb-of-augmentation', text: 'Greater Orb of Augmentation', image: '/g-aug.png' },
          { id: 'perfect-orb-of-augmentation', text: 'Perfect Orb of Augmentation', image: '/p-aug.png' },
          { id: 'greater-orb-of-transmutation', text: 'Greater Orb of Transmutation', image: '/g-trans.png' },
          { id: 'perfect-orb-of-transmutation', text: 'Perfect Orb of Transmutation', image: '/p-trans.png' },
          { id: 'greater-chaos-orb', text: 'Greater Chaos Orb', image: '/g-chaos.png' },
          { id: 'greater-exalted-orb', text: 'Greater Exalted Orb', image: '/g-ex.png' },
          { id: 'greater-regal-orb', text: 'Greater Regal Orb', image: '/g-reg.png' },
          { id: 'greater-jewellers-orb', text: "Greater Jeweller's Orb", image: '/g-jew.png' },
        ],
      },
      {
        id: 'Runes',
        entries: [
          { id: 'greater-iron-rune', text: 'Greater Iron Rune', image: '/g-iron.png' },
          { id: 'greater-body-rune', text: 'Greater Body Rune', image: '/g-body.png' },
          { id: 'greater-mind-rune', text: 'Greater Mind Rune', image: '/g-mind.png' },
          { id: 'greater-ward-rune', text: 'Greater Ward Rune', image: '/g-ward.png' },
          { id: 'greater-storm-rune', text: 'Greater Storm Rune', image: '/g-storm.png' },
          { id: 'the-greatwolfs-rune-of-claws', text: "The Greatwolf's Rune of Claws", image: '/gw.png' },
        ],
      },
    ];

    const rates: CurrencyRatesSnapshot = {
      league: 'Standard',
      ratesInExalted: {
        exalted: 1,
        chaos: 25,
        divine: 300,
        // Intentionally low (< 1 ex) and intentionally missing for `greater-orb-of-transmutation`
        'greater-orb-of-augmentation': 0.2,
        'greater-chaos-orb': 40,
        'greater-iron-rune': 5,
        'greater-body-rune': 3,
        'greater-mind-rune': 0.8,
        'greater-ward-rune': 3.7,
        'greater-storm-rune': 1.3,
        'the-greatwolfs-rune-of-claws': 10,
      },
      divineInExalted: 300,
      chaosInExalted: 25,
      divineInChaos: 12,
      fetchedAt: Date.now(),
      source: 'poe.ninja',
      exchangeCatalog: {
        'greatwolfs-bane': {
          id: 'greatwolfs-bane',
          name: "Greatwolf's Bane",
          category: 'Misc',
          primaryValue: 1,
          valueInExalted: 300,
          volumePrimaryValue: 5000,
        },
        'greater-iron-rune': {
          id: 'greater-iron-rune',
          name: 'Greater Iron Rune',
          category: 'Runes',
          primaryValue: 0.02,
          valueInExalted: 5,
          volumePrimaryValue: 2000,
        },
      },
    };

    const allCandidates = collectExchangeCandidates(rates, staticData);
    expect(allCandidates.some((c) => c.id === 'greater-orb-of-augmentation')).toBe(true);
    expect(allCandidates.some((c) => c.id === 'greater-orb-of-transmutation')).toBe(true);
    expect(allCandidates.some((c) => c.id === 'perfect-orb-of-augmentation')).toBe(true);

    const results = searchExchangeCatalog('great', rates, staticData, 8);
    const ids = results.map((r) => r.id);
    // All 6 Greater Currency orbs must appear in the top 6 before runes/secondary items
    expect(ids.slice(0, 6)).toContain('greater-orb-of-augmentation');
    expect(ids.slice(0, 6)).toContain('greater-orb-of-transmutation');
    expect(ids.slice(0, 6)).toContain('greater-chaos-orb');
    expect(ids.slice(0, 6)).toContain('greater-exalted-orb');
    expect(ids.slice(0, 6)).toContain('greater-regal-orb');
    expect(ids.slice(0, 6)).toContain('greater-jewellers-orb');

    // `Greatwolf's Bane` (high volume, non-Currency, `great` prefix only via secondary word? Actually `Greatwolf's Bane` starts with `great`!)
    // must still rank BELOW `Currency` orbs on tie of prefix match.
    const augPos = ids.indexOf('greater-orb-of-augmentation');
    const gwBanePos = results.findIndex((r) => r.id === 'greatwolfs-bane');
    expect(augPos).toBeGreaterThanOrEqual(0);
    if (gwBanePos >= 0) {
      expect(augPos).toBeLessThan(gwBanePos);
    }
  });
});
