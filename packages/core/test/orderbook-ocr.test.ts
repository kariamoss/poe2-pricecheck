import { describe, expect, it } from 'vitest';
import {
  analyzeLiveOrderbook,
  cleanExchangeOcrText,
  collectExchangeCandidates,
  isLiveOrderbookSpreadPlausible,
  matchCurrencyFromOcrLines,
  matchCurrencyFromOcrText,
  parseExchangeOrderbookFromOcr,
  reorientOrderbook,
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

  it('keeps Short-term and Long-term integer pairs compact on Omen of Refreshment <-> Exalted Orb (no 95:12 or 98:11)', () => {
    const omenOrderbook = {
      wantCurrency: { id: 'omen-of-refreshment', name: 'Omen of Refreshment', category: 'Omen' },
      haveCurrency: { id: 'exalted', name: 'Exalted Orb', category: 'Currency' },
      available: [
        { rawRatio: '3:1', wantUnit: 3, haveUnit: 1, havePerWant: 1 / 3, wantPerHave: 3, stock: 50, isTailBucket: false },
      ],
      competing: [
        { rawRatio: '8:1', wantUnit: 8, haveUnit: 1, havePerWant: 1 / 8, wantPerHave: 8, stock: 24, isTailBucket: false },
        { rawRatio: '9:1', wantUnit: 9, haveUnit: 1, havePerWant: 1 / 9, wantPerHave: 9, stock: 438, isTailBucket: false, isWall: true },
      ],
      warnings: [],
    };

    const a1 = analyzeLiveOrderbook(omenOrderbook, { wantQty: 1, locale: 'fr' });
    const short1 = a1.strategies.find((s) => s.kind === 'short')!;
    const long1 = a1.strategies.find((s) => s.kind === 'long')!;
    expect(short1.available).toBe(true);
    expect(short1.wantQty).toBe(7);
    expect(short1.haveQty).toBe(1);
    expect(short1.isRoundedMinUnit).toBe(true);
    expect(short1.roundingNote).toContain('7');
    expect(long1.available).toBe(true);
    expect(long1.wantQty).toBe(17);
    expect(long1.haveQty).toBe(2);
    expect(long1.isRoundedMinUnit).toBe(true);

    const a10 = analyzeLiveOrderbook(omenOrderbook, { wantQty: 10, locale: 'fr' });
    const short10 = a10.strategies.find((s) => s.kind === 'short')!;
    const long10 = a10.strategies.find((s) => s.kind === 'long')!;
    expect(short10.available).toBe(true);
    expect(short10.wantQty).toBe(10);
    expect(short10.haveQty).toBe(2);
    expect(long10.available).toBe(true);
    expect(long10.wantQty).toBe(17);
    expect(long10.haveQty).toBe(2);
  });

  it('supports qtySide="have" for selling 23 Blacksmith Whetstones -> Chaos Orb without blowing up to 23 -> 342', () => {
    const whetstoneBook = {
      wantCurrency: { id: 'chaos', name: 'Chaos Orb', category: 'Currency', confidence: 1, matchedLine: 'Chaos Orb' },
      haveCurrency: { id: 'whetstone', name: "Blacksmith's Whetstone", category: 'Currency', confidence: 1, matchedLine: "Blacksmith's Whetstone" },
      available: [
        { rawRatio: '1 : 14.80', wantUnit: 1, haveUnit: 14.8, havePerWant: 14.8, wantPerHave: 1 / 14.8, stock: 500, isTailBucket: false },
      ],
      competing: [
        { rawRatio: '1 : 13', wantUnit: 1, haveUnit: 13, havePerWant: 13, wantPerHave: 1 / 13, stock: 200, isTailBucket: false },
        { rawRatio: '1 : 9', wantUnit: 1, haveUnit: 9, havePerWant: 9, wantPerHave: 1 / 9, stock: 1200, isTailBucket: false, isWall: true },
      ],
      panelBounds: { left: 0, right: 200, top: 0, bottom: 200 },
      ratioColumnSplitX: 100,
      rawAvailableCount: 1,
      rawCompetingCount: 2,
    };

    const res = analyzeLiveOrderbook(whetstoneBook, {
      qty: 23,
      qtySide: 'have',
      locale: 'fr',
    });

    expect(res.qtySide).toBe('have');
    expect(res.qty).toBe(23);

    const instant = res.strategies.find((s) => s.kind === 'instant')!;
    const short = res.strategies.find((s) => s.kind === 'short')!;
    const long = res.strategies.find((s) => s.kind === 'long')!;

    expect(instant.available).toBe(true);
    expect(instant.wantQty).toBe(1);
    expect(instant.haveQty).toBeLessThanOrEqual(23);
    expect(instant.haveQty).toBe(15);

    expect(short.available).toBe(true);
    expect(short.wantQty).toBeLessThanOrEqual(2);
    expect(short.haveQty).toBeLessThanOrEqual(23);
    expect(short.haveQty / short.wantQty).toBeGreaterThan(13);
    expect(short.haveQty / short.wantQty).toBeLessThan(14.8);

    expect(long.available).toBe(true);
    expect(long.wantQty).toBe(2);
    expect(long.haveQty).toBeLessThanOrEqual(23);
    expect(long.haveQty / long.wantQty).toBeGreaterThan(9);
    expect(long.haveQty / long.wantQty).toBeLessThan(13);

    // Ensure reorientOrderbook cleanly swaps WANT <-> HAVE & AVAILABLE <-> COMPETING
    const flipped = reorientOrderbook(whetstoneBook);
    expect(flipped.wantCurrency?.id).toBe('whetstone');
    expect(flipped.haveCurrency?.id).toBe('chaos');
    expect(flipped.available[0]?.havePerWant).toBeCloseTo(1 / 13, 4);
    expect(flipped.competing[0]?.havePerWant).toBeCloseTo(1 / 14.8, 4);
  });

  it('optimizes Long-term Order to 2:21 (1:10.5, 3 left) and recommends it over Short-term 2:27 on Chaos <-> Whetstone (qty=24, have)', () => {
    const chaosWhetstoneBook = {
      wantCurrency: { id: 'chaos', name: 'Chaos Orb', category: 'Currency', confidence: 1, matchedLine: 'Chaos Orb' },
      haveCurrency: { id: 'blacksmiths-whetstone', name: "Blacksmith's Whetstone", category: 'Currency', confidence: 1, matchedLine: "Blacksmith's Whetstone" },
      available: [
        { rawRatio: '1 : 14', wantUnit: 1, haveUnit: 14, havePerWant: 14, wantPerHave: 1 / 14, stock: 173, isTailBucket: false },
        { rawRatio: '1 : 14.50', wantUnit: 1, haveUnit: 14.5, havePerWant: 14.5, wantPerHave: 1 / 14.5, stock: 2, isTailBucket: false },
        { rawRatio: '1 : 14.97', wantUnit: 1, haveUnit: 14.97, havePerWant: 14.97, wantPerHave: 1 / 14.97, stock: 30, isTailBucket: false },
      ],
      competing: [
        { rawRatio: '1 : 13', wantUnit: 1, haveUnit: 13, havePerWant: 13, wantPerHave: 1 / 13, stock: 65, isTailBucket: false },
        { rawRatio: '1 : 10', wantUnit: 1, haveUnit: 10, havePerWant: 10, wantPerHave: 1 / 10, stock: 3330, isTailBucket: false },
        { rawRatio: '1 : 9', wantUnit: 1, haveUnit: 9, havePerWant: 9, wantPerHave: 1 / 9, stock: 99, isTailBucket: false },
      ],
      panelBounds: { left: 0, right: 200, top: 0, bottom: 200 },
      ratioColumnSplitX: 100,
      rawAvailableCount: 3,
      rawCompetingCount: 3,
    };

    const res = analyzeLiveOrderbook(chaosWhetstoneBook, {
      qty: 24,
      qtySide: 'have',
      locale: 'fr',
    });

    const instant = res.strategies.find((s) => s.kind === 'instant')!;
    const short = res.strategies.find((s) => s.kind === 'short')!;
    const long = res.strategies.find((s) => s.kind === 'long')!;

    expect(res.spreadPct).toBe(7.1);
    expect(res.wallSpreadPct).toBe(28.6);
    expect(res.longTermQueueAheadStock).toBe(65);
    expect(res.recommendedStrategy).toBe('long');
    expect(res.verdictTone).toBe('long');
    expect(res.verdictLabel).toContain('Long terme conseillé');
    expect(res.verdictLabel).toContain('28.6%');
    expect(res.verdictLabel).toContain('65');

    // Instant stays valid inside budget
    expect(instant.available).toBe(true);
    expect(instant.isRecommended).toBe(false);

    // Short-term stays valid at front of queue (2:27 / 1:13.5), notes +3 above 24, NOT recommended
    expect(short.available).toBe(true);
    expect(short.wantQty).toBe(2);
    expect(short.haveQty).toBe(27);
    expect(short.formattedRatio).toBe('1 : 13.5');
    expect(short.savingsPct).toBeCloseTo(3.6, 1);
    expect(short.roundingNote).toBe('+3 au-dessus de 24');
    expect(short.isRecommended).toBe(false);

    // Long-term picks minimal cost ahead of the 1:10 wall (2:21 / 1:10.5, 3 left, -25%) and earns recommended badge
    expect(long.available).toBe(true);
    expect(long.wantQty).toBe(2);
    expect(long.haveQty).toBe(21);
    expect(long.formattedRatio).toBe('1 : 10.5');
    expect(long.savingsPct).toBeCloseTo(25, 1);
    expect(long.roundingNote).toBe('3 laissés');
    expect(long.queueAheadStock).toBe(65);
    expect(long.wallStock).toBe(3330);
    expect(long.isRecommended).toBe(true);

    // Increasing qty to 35 still chooses minimal cost for 3 Chaos (3:31, 4 left), NOT 3:35
    const res35 = analyzeLiveOrderbook(chaosWhetstoneBook, {
      qty: 35,
      qtySide: 'have',
      locale: 'fr',
    });
    const long35 = res35.strategies.find((s) => s.kind === 'long')!;
    expect(long35.wantQty).toBe(3);
    expect(long35.haveQty).toBe(31);
    expect(long35.roundingNote).toBe('4 laissés');
  });

  it('minimizes Short-term to 1:5 (3 left), blocks over-budget 4:19 Long-term, and keeps all 6 AVAILABLE/COMPETING rows on Chaos <-> Glassblower Bauble (qty=8, have)', () => {
    const baubleCatalog: ExchangeCandidateItem[] = [
      ...MOCK_CATALOG,
      { id: 'glassblowers-bauble', name: "Glassblower's Bauble", category: 'Currency', valueInExalted: 3 },
    ];

    // 1. Reproduce partial DISPO (`1:9.50 (24)` and `1:11 (247)`) with massive `1:4.99 (544)` ahead of `1:4.70 (611)`
    const partialBook = {
      wantCurrency: { id: 'chaos', name: 'Chaos Orb', category: 'Currency', confidence: 1, matchedLine: 'Chaos Orb' },
      haveCurrency: { id: 'glassblowers-bauble', name: "Glassblower's Bauble", category: 'Currency', confidence: 1, matchedLine: "Glassblower's Bauble" },
      available: [
        { rawRatio: '1 : 9.50', wantUnit: 1, haveUnit: 9.5, havePerWant: 9.5, wantPerHave: 1 / 9.5, stock: 24, isTailBucket: false },
        { rawRatio: '1 : 11', wantUnit: 1, haveUnit: 11, havePerWant: 11, wantPerHave: 1 / 11, stock: 247, isTailBucket: false },
      ],
      competing: [
        { rawRatio: '1 : 4.99', wantUnit: 1, haveUnit: 4.99, havePerWant: 4.99, wantPerHave: 1 / 4.99, stock: 544, isTailBucket: false },
        { rawRatio: '1 : 4.70', wantUnit: 1, haveUnit: 4.7, havePerWant: 4.7, wantPerHave: 1 / 4.7, stock: 611, isTailBucket: false },
        { rawRatio: '1 : 4.70', wantUnit: 1, haveUnit: 4.7, havePerWant: 4.7, wantPerHave: 1 / 4.7, stock: 108, isTailBucket: false },
        { rawRatio: '1 : 4.62', wantUnit: 1, haveUnit: 4.62, havePerWant: 4.62, wantPerHave: 1 / 4.62, stock: 180, isTailBucket: false },
        { rawRatio: '1 : 4.60', wantUnit: 1, haveUnit: 4.6, havePerWant: 4.6, wantPerHave: 1 / 4.6, stock: 167, isTailBucket: false },
        { rawRatio: '> 1 : 4.60', wantUnit: 1, haveUnit: 4.6, havePerWant: 4.6, wantPerHave: 1 / 4.6, stock: 7611, isTailBucket: true, tailOperator: '>' as const },
      ],
      panelBounds: { left: 0, right: 200, top: 0, bottom: 200 },
      ratioColumnSplitX: 100,
      rawAvailableCount: 2,
      rawCompetingCount: 6,
    };

    const resPartial = analyzeLiveOrderbook(partialBook, {
      qty: 8,
      qtySide: 'have',
      locale: 'fr',
    });
    const shortP = resPartial.strategies.find((s) => s.kind === 'short')!;
    const longP = resPartial.strategies.find((s) => s.kind === 'long')!;

    expect(shortP.available).toBe(true);
    expect(shortP.wantQty).toBe(1);
    expect(shortP.haveQty).toBe(5);
    expect(shortP.formattedRatio).toBe('1 : 5');
    expect(shortP.savingsPct).toBeCloseTo(47.4, 1);
    expect(shortP.roundingNote).toBe('3 laissés');
    expect(shortP.isRecommended).toBe(true);

    // Wall logic does NOT jump past massive 1:4.99 (544 u) to 1:4.70 (611 u), so Long-term stays sober/unavailable
    expect(longP.available).toBe(false);
    expect(longP.isRecommended).toBe(false);

    // 2. Even if `1:4.99` were small (30 u), budget/gain guardrail MUST block `4:19` (+11 over 8, only 5% vs 1:5)
    const smallFrontBook = {
      ...partialBook,
      competing: [
        { rawRatio: '1 : 4.99', wantUnit: 1, haveUnit: 4.99, havePerWant: 4.99, wantPerHave: 1 / 4.99, stock: 30, isTailBucket: false },
        ...partialBook.competing.slice(1),
      ],
    };
    const resGuard = analyzeLiveOrderbook(smallFrontBook, {
      qty: 8,
      qtySide: 'have',
      locale: 'fr',
    });
    const shortG = resGuard.strategies.find((s) => s.kind === 'short')!;
    const longG = resGuard.strategies.find((s) => s.kind === 'long')!;
    expect(shortG.wantQty).toBe(1);
    expect(shortG.haveQty).toBe(5);
    expect(longG.available).toBe(false);
    expect(longG.unavailableReason).toBe('Hors budget · min. 4 : 19');

    // 3. Full OCR payload keeps ALL 6 AVAILABLE rows (including `1:5 (4)` and `< 1:11 (247)`) and ALL 6 COMPETING rows
    const fullPayload: CursorOcrPayload = {
      cursorRelX: 520,
      cursorRelY: 160,
      captureWidth: 1200,
      captureHeight: 720,
      lines: [
        { text: 'I WANT', x: 100, y: 40, width: 65, height: 18 },
        { text: 'Chaos Orb', x: 88, y: 74, width: 96, height: 20 },
        { text: 'I HAVE', x: 900, y: 40, width: 62, height: 18 },
        { text: "Glassblower's Bauble", x: 860, y: 74, width: 170, height: 20 },
        { text: 'AVAILABLE TRADES', x: 420, y: 120, width: 190, height: 20 },
        { text: 'Ratio', x: 400, y: 150, width: 52, height: 16 },
        { text: 'Stock', x: 610, y: 150, width: 54, height: 16 },
        { text: '1 : 5', x: 400, y: 176, width: 52, height: 16 },
        { text: '4', x: 632, y: 176, width: 16, height: 16 },
        { text: '1 : 9', x: 400, y: 200, width: 52, height: 16 },
        { text: '72', x: 626, y: 200, width: 22, height: 16 },
        { text: '1 : 9.50', x: 400, y: 224, width: 68, height: 16 },
        { text: '24', x: 626, y: 224, width: 22, height: 16 },
        { text: '1 : 10', x: 400, y: 248, width: 56, height: 16 },
        { text: '8', x: 632, y: 248, width: 16, height: 16 },
        { text: '1 : 11', x: 400, y: 272, width: 56, height: 16 },
        { text: '9', x: 632, y: 272, width: 16, height: 16 },
        { text: '< 1 : 11', x: 382, y: 296, width: 74, height: 16 },
        { text: '247', x: 618, y: 296, width: 32, height: 16 },
        { text: 'COMPETING TRADES', x: 420, y: 340, width: 196, height: 20 },
        { text: 'Ratio', x: 400, y: 370, width: 52, height: 16 },
        { text: 'Stock', x: 610, y: 370, width: 54, height: 16 },
        { text: '1 : 4.99', x: 400, y: 396, width: 68, height: 16 },
        { text: '544', x: 618, y: 396, width: 32, height: 16 },
        { text: '1 : 4.70', x: 400, y: 420, width: 68, height: 16 },
        { text: '611', x: 618, y: 420, width: 32, height: 16 },
        { text: '1 : 4.70', x: 400, y: 444, width: 68, height: 16 },
        { text: '108', x: 618, y: 444, width: 32, height: 16 },
        { text: '1 : 4.62', x: 400, y: 468, width: 68, height: 16 },
        { text: '180', x: 618, y: 468, width: 32, height: 16 },
        { text: '1 : 4.60', x: 400, y: 492, width: 68, height: 16 },
        { text: '167', x: 618, y: 492, width: 32, height: 16 },
        { text: '> 1 : 4.60', x: 382, y: 516, width: 86, height: 16 },
        { text: '7 611', x: 604, y: 516, width: 46, height: 16 },
      ],
    };

    const parsedFull = parseExchangeOrderbookFromOcr(fullPayload, baubleCatalog);
    expect(parsedFull).not.toBeNull();
    expect(parsedFull!.available).toHaveLength(6);
    expect(parsedFull!.available.map((e) => [e.rawRatio, e.stock, e.isTailBucket])).toEqual([
      ['1 : 5', 4, false],
      ['1 : 9', 72, false],
      ['1 : 9.50', 24, false],
      ['1 : 10', 8, false],
      ['1 : 11', 9, false],
      ['< 1 : 11', 247, true],
    ]);
    expect(parsedFull!.competing).toHaveLength(6);
    expect(parsedFull!.competing.map((e) => [e.rawRatio, e.stock, e.isTailBucket])).toEqual([
      ['1 : 4.99', 544, false],
      ['1 : 4.70', 611, false],
      ['1 : 4.70', 108, false],
      ['1 : 4.62', 180, false],
      ['1 : 4.60', 167, false],
      ['> 1 : 4.60', 7611, true],
    ]);

    // Instant Buy with small top level `1:5 (4)` uses exact whole-unit cost (20 for 4 Chaos, 5 left — NOT 22)
    const fullRes25 = analyzeLiveOrderbook(parsedFull!, {
      qty: 25,
      qtySide: 'have',
      locale: 'fr',
    });
    const instant25 = fullRes25.strategies.find((s) => s.kind === 'instant')!;
    expect(instant25.wantQty).toBe(4);
    expect(instant25.haveQty).toBe(20);
    expect(instant25.roundingNote).toBe('5 laissés');
  });

  it('infers orientation per section and repairs crossed 1.45:1 -> 1:1.45 on Omen of Sinistral Exaltation <-> Chaos Orb', () => {
    const omenCatalog: ExchangeCandidateItem[] = [
      ...MOCK_CATALOG,
      { id: 'omen-of-sinistral-exaltation', name: 'Omen of Sinistral Exaltation', category: 'Ritual', valueInExalted: 35 },
    ];

    // Exact cross-1:1 book where COMPETING has 5 `X : 1` rows outvoting AVAILABLE's 4 `1 : X` rows
    // and AVAILABLE row 0 is OCR-truncated to `1.45 :` (should become `1 : 1.45`, NOT `1.45 : 1`)
    const payload: CursorOcrPayload = {
      cursorRelX: 520,
      cursorRelY: 160,
      captureWidth: 1200,
      captureHeight: 720,
      lines: [
        { text: 'I WANT', x: 100, y: 40, width: 65, height: 18 },
        { text: 'Omen of Sinistral Exaltation', x: 60, y: 74, width: 200, height: 20 },
        { text: 'I HAVE', x: 900, y: 40, width: 62, height: 18 },
        { text: 'Chaos Orb', x: 888, y: 74, width: 98, height: 20 },
        { text: 'AVAILABLE TRADES', x: 420, y: 120, width: 190, height: 20 },
        { text: 'Ratio', x: 400, y: 150, width: 52, height: 16 },
        { text: 'Stock', x: 610, y: 150, width: 54, height: 16 },
        { text: '1.45 :', x: 400, y: 176, width: 56, height: 16 },
        { text: '38', x: 626, y: 176, width: 22, height: 16 },
        { text: '1 : 2', x: 400, y: 200, width: 52, height: 16 },
        { text: '250', x: 618, y: 200, width: 32, height: 16 },
        { text: '1 : 2.13', x: 400, y: 224, width: 68, height: 16 },
        { text: '75', x: 626, y: 224, width: 22, height: 16 },
        { text: '1 : 2.15', x: 400, y: 248, width: 68, height: 16 },
        { text: '94', x: 626, y: 248, width: 22, height: 16 },
        { text: '< 1 : 2.15', x: 382, y: 272, width: 86, height: 16 },
        { text: '215', x: 618, y: 272, width: 32, height: 16 },
        { text: 'COMPETING TRADES', x: 420, y: 320, width: 196, height: 20 },
        { text: 'Ratio', x: 400, y: 350, width: 52, height: 16 },
        { text: 'Stock', x: 610, y: 350, width: 54, height: 16 },
        { text: '1 : 1', x: 400, y: 376, width: 52, height: 16 },
        { text: '6 692', x: 604, y: 376, width: 46, height: 16 },
        { text: '1.11 : 1', x: 400, y: 400, width: 68, height: 16 },
        { text: '90', x: 626, y: 400, width: 22, height: 16 },
        { text: '1.18 : 1', x: 400, y: 424, width: 68, height: 16 },
        { text: '100', x: 618, y: 424, width: 32, height: 16 },
        { text: '1.20 : 1', x: 400, y: 448, width: 68, height: 16 },
        { text: '320', x: 618, y: 448, width: 32, height: 16 },
        { text: '1.25 : 1', x: 400, y: 472, width: 68, height: 16 },
        { text: '332', x: 618, y: 472, width: 32, height: 16 },
        { text: '> 1.25 : 1', x: 382, y: 496, width: 86, height: 16 },
        { text: '1 805', x: 604, y: 496, width: 46, height: 16 },
      ],
    };

    const parsed = parseExchangeOrderbookFromOcr(payload, omenCatalog);
    expect(parsed).not.toBeNull();
    expect(parsed!.available[0]).toMatchObject({ wantUnit: 1, haveUnit: 1.45, havePerWant: 1.45, stock: 38 });
    expect(parsed!.competing[0]).toMatchObject({ wantUnit: 1, haveUnit: 1, havePerWant: 1, stock: 6692 });

    const analysis = analyzeLiveOrderbook(parsed!, { qty: 2, qtySide: 'have', locale: 'fr' });
    expect(analysis.spreadPct).toBeCloseTo(31.0, 1);
    expect(analysis.verdictTone).toBe('strong-limit');
    const short = analysis.strategies.find((s) => s.kind === 'short')!;
    expect(short.available).toBe(true);
    expect(short.isRecommended).toBe(true);
    expect(short.effectiveHavePerWant).toBeGreaterThan(1);
    expect(short.effectiveHavePerWant).toBeLessThan(1.45);

    // Even if OCR completely read `1.45 : 1` (not truncated), crossed-book guard flips it back to `1 : 1.45`
    const fullMisreadPayload: CursorOcrPayload = {
      ...payload,
      lines: payload.lines.map((l) => (l.text === '1.45 :' ? { ...l, text: '1.45 : 1' } : l)),
    };
    const parsedMisread = parseExchangeOrderbookFromOcr(fullMisreadPayload, omenCatalog);
    expect(parsedMisread!.available[0]).toMatchObject({ wantUnit: 1, haveUnit: 1.45, havePerWant: 1.45, stock: 38 });

    // Real in-game screenshot without 1:1.45 (`DISPO 1:2 (192)` vs `COMPETING 1:1 (6662)`) -> 50% gap, `2:3` recommended
    const screenshotBook = {
      ...parsed!,
      available: parsed!.available.slice(1),
    };
    const screenshotAnalysis = analyzeLiveOrderbook(screenshotBook, { qty: 2, qtySide: 'have', locale: 'fr' });
    expect(screenshotAnalysis.spreadPct).toBe(50.0);
    expect(screenshotAnalysis.verdictTone).toBe('strong-limit');
    const shotShort = screenshotAnalysis.strategies.find((s) => s.kind === 'short')!;
    expect(shotShort.available).toBe(true);
    expect(shotShort.wantQty).toBe(2);
    expect(shotShort.haveQty).toBe(3);
    expect(shotShort.formattedRatio).toBe('1 : 1.5');
    expect(shotShort.savingsPct).toBe(25);
    expect(shotShort.isRecommended).toBe(true);

    // Block 2 pool budget (`qty = 2`, `maxBudgetQty = 4`): `2 : 3` is valid inside pool and clearly noted
    const poolRes2to3 = analyzeLiveOrderbook(screenshotBook, {
      qty: 2,
      qtySide: 'have',
      maxBudgetQty: 4,
      locale: 'fr',
    });
    const poolShort23 = poolRes2to3.strategies.find((s) => s.kind === 'short')!;
    expect(poolShort23.wantQty).toBe(2);
    expect(poolShort23.haveQty).toBe(3);
    expect(poolShort23.isRoundedMinUnit).toBeFalsy();
    expect(poolShort23.roundingNote).toBe('+1 pris sur le reste Bloc 2 (3/4)');
    expect(poolShort23.isRecommended).toBe(true);

    // Same Block 2 pool budget with `1 : 1.45` present: `3 : 4` uses full 4/4 pool validly
    const poolRes3to4 = analyzeLiveOrderbook(parsed!, {
      qty: 2,
      qtySide: 'have',
      maxBudgetQty: 4,
      locale: 'fr',
    });
    const poolShort34 = poolRes3to4.strategies.find((s) => s.kind === 'short')!;
    expect(poolShort34.wantQty).toBe(3);
    expect(poolShort34.haveQty).toBe(4);
    expect(poolShort34.isRoundedMinUnit).toBeFalsy();
    expect(poolShort34.roundingNote).toBe('+2 pris sur le reste Bloc 2 (4/4)');
    expect(poolShort34.isRecommended).toBe(true);

    // If `maxBudgetQty` is only 3 and order needs 4, over-budget note is preserved
    const poolResOver = analyzeLiveOrderbook(parsed!, {
      qty: 2,
      qtySide: 'have',
      maxBudgetQty: 3,
      locale: 'fr',
    });
    const poolShortOver = poolResOver.strategies.find((s) => s.kind === 'short')!;
    expect(poolShortOver.isRoundedMinUnit).toBe(true);
    expect(poolShortOver.roundingNote).toBe('+1 au-dessus du budget');
  });

  it('preserves AVAILABLE 5.88:1..5:1, keeps COMPETING 6.60:1 without stock, rejects truncated outlier 35:1, and floors Instant Buy to 5:1 on 5.56:1', () => {
    const payload = {
      captureWidth: 1669,
      captureHeight: 1209,
      cursorRelX: 820,
      cursorRelY: 420,
      lines: [
        // Left side: I WANT
        { text: 'I WANT', x: 180, y: 120, width: 100, height: 22 },
        { text: 'Omen of Refreshment', x: 160, y: 160, width: 220, height: 26 },
        // Right side: I HAVE
        { text: 'I HAVE', x: 1180, y: 120, width: 100, height: 22 },
        { text: 'Chaos Orb', x: 1170, y: 160, width: 140, height: 26 },
        // Central tooltip: AVAILABLE TRADES
        { text: 'AVAILABLE TRADES', x: 640, y: 260, width: 240, height: 24 },
        { text: 'Ratio', x: 620, y: 294, width: 60, height: 18 },
        { text: 'Stock', x: 820, y: 294, width: 60, height: 18 },
        { text: '5.88 : 1', x: 615, y: 326, width: 85, height: 20 },
        { text: '606', x: 830, y: 326, width: 45, height: 20 },
        { text: '5.56 : 1', x: 615, y: 356, width: 85, height: 20 },
        { text: '950', x: 830, y: 356, width: 45, height: 20 },
        { text: '5.43 : 1', x: 615, y: 386, width: 85, height: 20 },
        { text: '38', x: 840, y: 386, width: 35, height: 20 },
        { text: '5 : 1', x: 630, y: 416, width: 65, height: 20 },
        { text: '75', x: 840, y: 416, width: 35, height: 20 },
        // Central tooltip: COMPETING TRADES (no Stock read for 6.60:1, truncated 7.35 -> 35:1)
        { text: 'COMPETING TRADES', x: 640, y: 540, width: 240, height: 24 },
        { text: 'Ratio', x: 620, y: 574, width: 60, height: 18 },
        { text: 'Stock', x: 820, y: 574, width: 60, height: 18 },
        { text: '6.60 : 1', x: 615, y: 608, width: 85, height: 20 },
        { text: '35 : 1', x: 630, y: 638, width: 70, height: 20 },
      ],
    };

    const catalog = [
      { id: 'omen-of-refreshment', name: 'Omen of Refreshment', category: 'Ritual', valueInExalted: 3 },
      { id: 'chaos', name: 'Chaos Orb', category: 'Currency', valueInExalted: 18 },
    ];
    const parsed = parseExchangeOrderbookFromOcr(payload, catalog)!;
    expect(parsed).not.toBeNull();
    expect(parsed.wantCurrency?.id).toBe('omen-of-refreshment');
    expect(parsed.haveCurrency?.id).toBe('chaos');

    // All 4 AVAILABLE rows preserved strictly monotonically
    expect(parsed.available.map((e) => e.rawRatio)).toEqual([
      '5.88 : 1',
      '5.56 : 1',
      '5.43 : 1',
      '5 : 1',
    ]);
    expect(parsed.available.map((e) => e.stock)).toEqual([606, 950, 38, 75]);

    // COMPETING keeps 6.60 : 1 with stockUnknown=true and drops truncated outlier 35 : 1
    expect(parsed.competing).toHaveLength(1);
    expect(parsed.competing[0]!.rawRatio).toBe('6.60 : 1');
    expect(parsed.competing[0]!.stockUnknown).toBe(true);
    expect(parsed.competing[0]!.stock).toBe(0);

    // Direct Buy rounding invariant on 5.56 : 1 (wantQty=1): must propose 5 : 1, NEVER 6 : 1
    const only556 = {
      ...parsed,
      available: [parsed.available[1]!],
    };
    const analysis = analyzeLiveOrderbook(only556, {
      qty: 1,
      qtySide: 'want',
      locale: 'fr',
    });
    const instant = analysis.strategies.find((s) => s.kind === 'instant')!;
    expect(instant.available).toBe(true);
    expect(instant.haveQty).toBe(1);
    expect(instant.wantQty).toBe(5);
    expect(instant.wantQty / instant.haveQty).toBeLessThanOrEqual(5.56 + 1e-6);

    // Short-term order and spread still work despite unknown Stock in COMPETING
    expect(analysis.spreadPct).not.toBeNull();
    expect(analysis.shortTermAnchor?.rawRatio).toBe('6.60 : 1');
  });

  it('reconstructs Perfect Exalted Orb <-> Exalted Orb No Stock dump (Spock, Exall, 1+681/680/670, duplicate 670 on >1:670)', () => {
    const payload = {
      captureWidth: 1669,
      captureHeight: 1209,
      cursorRelX: 820,
      cursorRelY: 260,
      lines: [
        { text: 'MARKET RATIO', x: 780, y: 211, width: 120, height: 20 },
        { text: 'I HAVE', x: 1135, y: 242, width: 70, height: 20 },
        { text: 'Perfect Exalted Orb', x: 417, y: 298, width: 185, height: 24 },
        { text: 'Exalted Orb', x: 1083, y: 298, width: 115, height: 24 },
        { text: 'Exall', x: 1083, y: 302, width: 42, height: 18 },
        { text: 'No Stock', x: 775, y: 255, width: 85, height: 20 },
        { text: 'COMPETING TRADES', x: 730, y: 282, width: 180, height: 22 },
        { text: 'Ratio', x: 745, y: 313, width: 55, height: 18 },
        { text: 'Spock', x: 857, y: 313, width: 55, height: 18 },
        { text: '1 : 731', x: 744, y: 344, width: 65, height: 18 },
        { text: '731', x: 869, y: 344, width: 40, height: 18 },
        { text: '1 : 730', x: 744, y: 374, width: 65, height: 18 },
        { text: '730', x: 869, y: 374, width: 40, height: 18 },
        // Missing `:` rows: `1` + `681` + `681`, `1` + `680` + `6120`, `1` + `670` + `670`
        { text: '1', x: 744, y: 406, width: 14, height: 18 },
        { text: '681', x: 776, y: 404, width: 35, height: 18 },
        { text: '681', x: 869, y: 404, width: 40, height: 18 },
        { text: '1', x: 744, y: 436, width: 14, height: 18 },
        { text: '680', x: 776, y: 434, width: 35, height: 18 },
        { text: '6 120', x: 859, y: 434, width: 50, height: 18 },
        { text: '1', x: 744, y: 466, width: 14, height: 18 },
        { text: '670', x: 776, y: 464, width: 35, height: 18 },
        { text: '670', x: 869, y: 464, width: 40, height: 18 },
        // Overlapping Pass-1/Pass-2 duplicate `670` inside `> 1 : 670` beside `20 264`
        { text: '> 1 : 670', x: 729, y: 496, width: 84, height: 18 },
        { text: '670', x: 777, y: 496, width: 35, height: 18 },
        { text: '20 264', x: 853, y: 496, width: 58, height: 18 },
      ],
    };

    const catalog = [
      { id: 'perfect-exalted-orb', name: 'Perfect Exalted Orb', category: 'Currency', valueInExalted: 730 },
      { id: 'exalted', name: 'Exalted Orb', category: 'Currency', valueInExalted: 1 },
    ];
    const parsed = parseExchangeOrderbookFromOcr(payload, catalog)!;
    expect(parsed).not.toBeNull();
    expect(parsed.wantCurrency?.name).toBe('Perfect Exalted Orb');
    expect(parsed.haveCurrency?.name).toBe('Exalted Orb');
    expect(parsed.noAvailableStock).toBe(true);
    expect(parsed.available).toEqual([]);

    expect(parsed.competing.map((e) => `${e.rawRatio} (${e.stock})`)).toEqual([
      '1 : 731 (731)',
      '1 : 730 (730)',
      '1 : 681 (681)',
      '1 : 680 (6120)',
      '1 : 670 (670)',
      '> 1 : 670 (20264)',
    ]);
    expect(parsed.competing.some((e) => e.stock === 67020264)).toBe(false);

    const analysis = analyzeLiveOrderbook(parsed, { qty: 1, qtySide: 'want', locale: 'fr' });
    expect(analysis.noAvailableStock).toBe(true);
    expect(analysis.verdictLabel).toContain('No Stock');

    const instant = analysis.strategies.find((s) => s.kind === 'instant')!;
    expect(instant.available).toBe(false);

    const short = analysis.strategies.find((s) => s.kind === 'short')!;
    expect(short.available).toBe(true);
    expect(short.wantQty).toBe(1);
    expect(short.haveQty).toBe(732);
    expect(short.formattedRatio).toBe('1 : 732');
    expect(short.isRecommended).toBe(true);

    const long = analysis.strategies.find((s) => s.kind === 'long')!;
    expect(long.available).toBe(true);
    expect(long.haveQty).toBe(681);
    expect(long.wallStock).toBe(6120);
  });

  it('uses stockUnknown AVAILABLE 1:48 instead of jumping to 1:51 on Perfect Exalted Orb <-> Chaos Orb', () => {
    const parsed = {
      available: [
        { wantUnit: 1, haveUnit: 48, havePerWant: 48, wantPerHave: 1 / 48, stock: 0, stockUnknown: true, isTailBucket: false, rawRatio: '1 : 48' },
        { wantUnit: 1, haveUnit: 49, havePerWant: 49, wantPerHave: 1 / 49, stock: 0, stockUnknown: true, isTailBucket: false, rawRatio: '1 : 49' },
        { wantUnit: 1, haveUnit: 51, havePerWant: 51, wantPerHave: 1 / 51, stock: 41, isTailBucket: false, rawRatio: '1 : 51' },
      ],
      competing: [
        { wantUnit: 1, haveUnit: 46.5, havePerWant: 46.5, wantPerHave: 1 / 46.5, stock: 465, isTailBucket: false, rawRatio: '1 : 46.50' },
      ],
      wantCurrency: { id: 'perfect-exalted-orb', name: 'Perfect Exalted Orb', category: 'Currency', confidence: 1, matchedLine: 'Perfect Exalted Orb' },
      haveCurrency: { id: 'chaos', name: 'Chaos Orb', category: 'Currency', confidence: 1, matchedLine: 'Chaos Orb' },
      panelBounds: { left: 600, right: 900, top: 200, bottom: 600 },
      ratioColumnSplitX: 780,
      rawAvailableCount: 3,
      rawCompetingCount: 1,
    };

    const analysis = analyzeLiveOrderbook(parsed, { qty: 1, qtySide: 'want', locale: 'fr' });
    expect(analysis.spreadPct).toBeCloseTo(((48 - 46.5) / 48) * 100, 1);

    const instant = analysis.strategies.find((s) => s.kind === 'instant')!;
    expect(instant.available).toBe(true);
    expect(instant.wantQty).toBe(1);
    expect(instant.haveQty).toBe(48);
    expect(instant.formattedRatio).toBe('1 : 48');
    expect(instant.slippageWarning).toContain('Stock non lu');
  });

  it('handles Dump 1 (COMPETING overlapping MARKET RATIO, "s for these two item", Stockr, I : 695) and Dump 2 (COMPETING below No Stock, Spock, 1 • 697, 1:+696)', () => {
    const catalog = [
      { id: 'perfect-exalted-orb', name: 'Perfect Exalted Orb', category: 'Currency', valueInExalted: 695 },
      { id: 'exalted', name: 'Exalted Orb', category: 'Currency', valueInExalted: 1 },
    ];

    // Dump 1: COMPETING TRADES at y=231 covers MARKET RATIO / No Stock, leaving only fragment `s for these two item`
    const dump1 = {
      captureWidth: 1669,
      captureHeight: 1209,
      cursorRelX: 830,
      cursorRelY: 235,
      lines: [
        { text: 's for these two item', x: 1014, y: 224, width: 229, height: 20 },
        { text: 'Perfect Exalted Orb', x: 417, y: 298, width: 191, height: 19 },
        { text: 'Exalted Orb', x: 1083, y: 298, width: 113, height: 19 },
        { text: 'COMPETING TRADES', x: 724, y: 231, width: 225, height: 18 },
        { text: 'Ratio', x: 737, y: 263, width: 55, height: 18 },
        { text: 'Stockr', x: 857, y: 262, width: 60, height: 18 },
        { text: '1 : 696', x: 736, y: 294, width: 65, height: 18 },
        { text: '2 088', x: 862, y: 294, width: 50, height: 18 },
        { text: 'I : 695', x: 736, y: 324, width: 65, height: 18 },
        { text: '695', x: 870, y: 324, width: 42, height: 18 },
        { text: '1 : 690', x: 736, y: 354, width: 65, height: 18 },
        { text: '1 380', x: 862, y: 354, width: 50, height: 18 },
        { text: '1 : 680', x: 736, y: 384, width: 65, height: 18 },
        { text: '4 080', x: 862, y: 384, width: 50, height: 18 },
        { text: '1 : 670', x: 736, y: 414, width: 65, height: 18 },
        { text: '670', x: 870, y: 414, width: 42, height: 18 },
        { text: '> 1 : 670', x: 722, y: 444, width: 82, height: 18 },
        { text: '19 880', x: 854, y: 444, width: 58, height: 18 },
      ],
    };

    const parsed1 = parseExchangeOrderbookFromOcr(dump1, catalog)!;
    expect(parsed1).not.toBeNull();
    expect(parsed1.noAvailableStock).toBe(true);
    expect(parsed1.wantCurrency?.name).toBe('Perfect Exalted Orb');
    expect(parsed1.haveCurrency?.name).toBe('Exalted Orb');
    expect(parsed1.competing.map((e) => `${e.rawRatio} (${e.stock})`)).toEqual([
      '1 : 696 (2088)',
      '1 : 695 (695)',
      '1 : 690 (1380)',
      '1 : 680 (4080)',
      '1 : 670 (670)',
      '> 1 : 670 (19880)',
    ]);

    const analysis1 = analyzeLiveOrderbook(parsed1, { qty: 1, qtySide: 'want', locale: 'fr' });
    expect(analysis1.noAvailableStock).toBe(true);
    const short1 = analysis1.strategies.find((s) => s.kind === 'short')!;
    const long1 = analysis1.strategies.find((s) => s.kind === 'long')!;
    expect(short1.available).toBe(true);
    expect(short1.formattedRatio).toBe('1 : 697');
    expect(long1.available).toBe(true);
    expect(long1.formattedRatio).toBe('1 : 681');
    expect(long1.wallStock).toBe(4080);

    // Dump 2: COMPETING TRADES at y=281 under MARKET RATIO / No Stock, Spock, `1 • 697`, `1:` + `696`
    const dump2 = {
      captureWidth: 1669,
      captureHeight: 1209,
      cursorRelX: 830,
      cursorRelY: 285,
      lines: [
        { text: 'MARKET RATIO', x: 780, y: 211, width: 120, height: 20 },
        { text: 'No Stock', x: 775, y: 245, width: 85, height: 20 },
        { text: 'I HAVE', x: 1135, y: 242, width: 70, height: 20 },
        { text: 'Perfect Exalted Orb', x: 417, y: 298, width: 191, height: 19 },
        { text: 'Exalted Orb', x: 1083, y: 298, width: 113, height: 19 },
        { text: 'COMPETING TRADES', x: 724, y: 281, width: 225, height: 18 },
        { text: 'Ratio', x: 737, y: 313, width: 55, height: 18 },
        { text: 'Spock', x: 857, y: 312, width: 55, height: 18 },
        { text: '1 • 697', x: 736, y: 344, width: 65, height: 18 },
        { text: '697', x: 870, y: 344, width: 42, height: 18 },
        { text: '1:', x: 736, y: 374, width: 18, height: 18 },
        { text: '696', x: 760, y: 374, width: 38, height: 18 },
        { text: '2 088', x: 862, y: 374, width: 50, height: 18 },
        { text: '1 : 695', x: 736, y: 404, width: 65, height: 18 },
        { text: '695', x: 870, y: 404, width: 42, height: 18 },
        { text: '1 : 690', x: 736, y: 434, width: 65, height: 18 },
        { text: '1 380', x: 862, y: 434, width: 50, height: 18 },
        { text: '1 : 680', x: 736, y: 464, width: 65, height: 18 },
        { text: '4 080', x: 862, y: 464, width: 50, height: 18 },
        { text: '> 1 : 680', x: 722, y: 494, width: 82, height: 18 },
        { text: '20 550', x: 854, y: 494, width: 58, height: 18 },
      ],
    };

    const parsed2 = parseExchangeOrderbookFromOcr(dump2, catalog)!;
    expect(parsed2).not.toBeNull();
    expect(parsed2.noAvailableStock).toBe(true);
    expect(parsed2.wantCurrency?.name).toBe('Perfect Exalted Orb');
    expect(parsed2.haveCurrency?.name).toBe('Exalted Orb');
    expect(parsed2.competing.map((e) => `${e.rawRatio} (${e.stock})`)).toEqual([
      '1 : 697 (697)',
      '1 : 696 (2088)',
      '1 : 695 (695)',
      '1 : 690 (1380)',
      '1 : 680 (4080)',
      '> 1 : 680 (20550)',
    ]);
  });

  it('reports real received gain (+1 chaos, +9.1%) on Short-term when qtySide: have keeps haveQty identical (11:2 vs 12:2)', () => {
    const parsed = {
      available: [
        { wantUnit: 5.5, haveUnit: 1, havePerWant: 1 / 5.5, wantPerHave: 5.5, stock: 50, isTailBucket: false, rawRatio: '5.50 : 1' },
      ],
      competing: [
        { wantUnit: 6.2, haveUnit: 1, havePerWant: 1 / 6.2, wantPerHave: 6.2, stock: 80, isTailBucket: false, rawRatio: '6.20 : 1' },
      ],
      wantCurrency: { id: 'chaos', name: 'Chaos Orb', category: 'Currency', confidence: 1, matchedLine: 'Chaos Orb' },
      haveCurrency: { id: 'preserved-cranium', name: 'Preserved Cranium', category: 'Abyss', confidence: 1, matchedLine: 'Preserved Cranium' },
      panelBounds: { left: 600, right: 900, top: 200, bottom: 600 },
      ratioColumnSplitX: 780,
      rawAvailableCount: 1,
      rawCompetingCount: 1,
    };

    const analysis = analyzeLiveOrderbook(parsed, {
      qty: 2,
      qtySide: 'have',
      locale: 'fr',
    });
    const instant = analysis.strategies.find((s) => s.kind === 'instant')!;
    const short = analysis.strategies.find((s) => s.kind === 'short')!;

    expect(instant.available).toBe(true);
    expect(instant.haveQty).toBe(2);
    expect(instant.wantQty).toBe(11);

    expect(short.available).toBe(true);
    expect(short.haveQty).toBe(2);
    expect(short.wantQty).toBe(12);
    expect(short.gainWantQty).toBe(1);
    expect(short.gainWantPct).toBeCloseTo(9.1, 1);
  });
});
