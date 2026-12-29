import type { CurrencyRatesSnapshot, ExchangeCatalogEntry } from '../data/currency-rates.js';
import type { TradeStaticCategory } from '../data/trade-data.js';
import { DEFAULT_CORE_LOCALE, type CoreLocale } from '../i18n.js';
import { DEFAULT_GOLD_FEE_CONFIG, type GoldFeeConfig } from './currency-advisor.js';
import {
  cleanExchangeOcrText,
  collectExchangeCandidates,
  matchCurrencyFromOcrText,
  type CursorOcrPayload,
  type ExchangeCandidateItem,
  type OcrLineRect,
} from './currency-ocr-matcher.js';

export interface OrderbookEntry {
  wantUnit: number;
  haveUnit: number;
  /** Price of 1 `I WANT` unit expressed in `I HAVE` units (lower = cheaper for buyer) */
  havePerWant: number;
  /** Inverse ratio: how many `I WANT` units per 1 `I HAVE` unit */
  wantPerHave: number;
  stock: number;
  /** True when OCR read a valid ratio but missed the aligned `Stock` integer. */
  stockUnknown?: boolean;
  isTailBucket: boolean;
  tailOperator?: '<' | '>';
  rawRatio: string;
  isWall?: boolean;
  stockSharePct?: number;
}

export interface ParsedOrderbookCurrency {
  id: string;
  name: string;
  category: string;
  confidence: number;
  matchedLine: string;
}

export interface ParsedExchangeOrderbook {
  available: OrderbookEntry[];
  competing: OrderbookEntry[];
  /** True when PoE2 explicitly displayed `No Stock` / `There are no available trades for these two items`. */
  noAvailableStock?: boolean;
  wantCurrency?: ParsedOrderbookCurrency;
  haveCurrency?: ParsedOrderbookCurrency;
  panelBounds: {
    left: number;
    right: number;
    top: number;
    bottom: number;
  };
  /** Optional screen-relative outer bounds including detected `I WANT` / `I HAVE` boxes */
  exchangeOuterBounds?: {
    left: number;
    right: number;
  };
  ratioColumnSplitX: number;
  rawAvailableCount: number;
  rawCompetingCount: number;
}

export interface InstantFillSimulation {
  requestedWantQty: number;
  filledWantQty: number;
  unfilledWantQty: number;
  totalHaveCost: number;
  effectiveHavePerWant: number;
  effectiveWantPerHave: number;
  levelsConsumed: number;
  worstRatioUsed?: string;
  hasSlippage: boolean;
  slippagePct: number;
  exhaustedBook: boolean;
  warning?: string;
}

export interface OrderbookWall {
  side: 'available' | 'competing';
  entry: OrderbookEntry;
  stockSharePct: number;
  medianRatioMultiple: number;
  label: string;
}

export type OrderbookStrategyKind = 'instant' | 'short' | 'long';

export interface OrderbookStrategy {
  kind: OrderbookStrategyKind;
  title: string;
  subtitle: string;
  wantQty: number;
  haveQty: number;
  effectiveHavePerWant: number;
  effectiveWantPerHave: number;
  formattedRatio: string;
  savingsHave: number;
  savingsPct: number;
  /** Extra whole `want` units received vs Instant Fill when `haveQty` is identical (`qtySide === 'have'`) */
  gainWantQty?: number;
  /** Percentage gain on received `want` units vs Instant Fill when `haveQty` is identical */
  gainWantPct?: number;
  estimatedGold: number;
  goldNote: string;
  isRecommended: boolean;
  available: boolean;
  isRoundedMinUnit?: boolean;
  roundingNote?: string;
  unavailableReason?: string;
  slippageWarning?: string;
  /** Number of leading dust units skipped in COMPETING (populated on `short`) */
  skippedDustStock?: number;
  /** Non-tail units queued ahead of this order (populated on `long`) */
  queueAheadStock?: number;
  /** Stock of the protecting wall/deep level behind this order (populated on `long`) */
  wallStock?: number;
  /** Raw ratio label of the anchor level this order sits ahead of */
  anchorRatio?: string;
}

export type OrderbookQtySide = 'want' | 'have';

export interface AnalyzeLiveOrderbookOptions {
  /** Requested quantity on `qtySide` (default: 1) */
  qty?: number;
  /** Legacy alias for `qty` when `qtySide === 'want'` */
  wantQty?: number;
  /** Which side `qty` applies to: `'want'` (buy N) or `'have'` (sell N). Default: `'want'`. */
  qtySide?: OrderbookQtySide;
  /** Optional max remaining pool budget on `I HAVE` (e.g. Block 2 total Chaos across picks) */
  maxBudgetQty?: number;
  goldConfig?: Partial<GoldFeeConfig>;
  /** Optional reference price (`wantEx / haveEx` from poe.ninja) to guard against OCR scale glitches */
  referenceHavePerWant?: number;
  /** Optional unit value in Exalted Orbs of `I WANT` (prevents skipping high-value leading offers as dust) */
  wantUnitExalted?: number;
  /** Optional GGG hourly spread % for comparison note against live top-of-book spread */
  hourlySpreadPct?: number;
  nowMs?: number;
  /** Output locale for human-readable labels and warnings (default: `'en'`) */
  locale?: CoreLocale;
}

export interface LiveOrderbookAnalysis {
  orderbook: ParsedExchangeOrderbook;
  wantQty: number;
  qty: number;
  qtySide: OrderbookQtySide;
  /** True when the game explicitly showed `No Stock` / no sellers available. */
  noAvailableStock?: boolean;
  bestAsk?: OrderbookEntry;
  bestBid?: OrderbookEntry;
  /** First serious non-dust COMPETING level after skipping leading dust */
  shortTermAnchor?: OrderbookEntry;
  /** Deep wall/significant level targeted by Long-term Order */
  longTermAnchor?: OrderbookEntry;
  /** Total leading dust units skipped in COMPETING */
  skippedDustStock?: number;
  spreadPct: number | null;
  /** Spread % between bestAsk and the detected deep wall anchor when available */
  wallSpreadPct?: number;
  /** Non-tail units queued ahead of the detected deep wall anchor */
  longTermQueueAheadStock?: number;
  /** Strategy kind that earned the recommended badge (when book is complete) */
  recommendedStrategy?: OrderbookStrategyKind;
  hourlySpreadInflatedNote?: string;
  instantFill?: InstantFillSimulation;
  walls: OrderbookWall[];
  strategies: OrderbookStrategy[];
  verdictLabel: string;
  verdictTone: 'instant' | 'limit' | 'strong-limit' | 'long' | 'neutral';
  observedAt: number;
}

export type OrderbookCatalogInput =
  | Record<string, ExchangeCatalogEntry>
  | readonly ExchangeCandidateItem[]
  | CurrencyRatesSnapshot;

function roundTo(val: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round((val + Number.EPSILON) * f) / f;
}

function formatThousandsSpace(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function formatRatioPart(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '0';
  if (val >= 100) return formatThousandsSpace(val);
  if (val >= 10) return val.toFixed(2).replace(/\.?0+$/, '');
  if (val >= 1) return val.toFixed(2).replace(/\.?0+$/, '');
  return val.toFixed(3).replace(/\.?0+$/, '');
}

export function formatOrderbookRatioPair(wantQty: number, haveQty: number): string {
  if (!Number.isFinite(wantQty) || !Number.isFinite(haveQty) || wantQty <= 0 || haveQty <= 0) {
    return '-';
  }
  if (haveQty >= wantQty) {
    return `1 : ${formatRatioPart(haveQty / wantQty)}`;
  }
  return `${formatRatioPart(wantQty / haveQty)} : 1`;
}

function normalizeHeaderToken(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/0/g, 'O')
    .replace(/1/g, 'I')
    .replace(/5/g, 'S')
    .replace(/\$/g, 'S')
    .replace(/[^A-Z]+/g, ' ')
    .trim();
}

function isAvailableTradesHeader(raw: string): boolean {
  const norm = normalizeHeaderToken(raw);
  const compact = norm.replace(/ /g, '');
  return (
    compact.includes('AVAILABLETRADE') ||
    compact.includes('AVAILABILETRADE') ||
    compact.includes('AVALLABLETRADE') ||
    compact.includes('VAILABLETRADE') ||
    compact.includes('LABLETRADE') ||
    compact.includes('ABLETRADE') ||
    compact.includes('AIBLETRADE') ||
    (norm.includes('AVAIL') && norm.includes('TRADE')) ||
    (norm.includes('ABLE') && norm.includes('TRADE')) ||
    (norm.includes('LAB') && norm.includes('TRADE'))
  );
}

function isCompetingTradesHeader(raw: string): boolean {
  const norm = normalizeHeaderToken(raw);
  const compact = norm.replace(/ /g, '');
  return (
    compact.includes('COMPETINGTRADE') ||
    compact.includes('COMPETLNGTRADE') ||
    (norm.includes('COMPET') && norm.includes('TRADE'))
  );
}

function editDistanceLe(a: string, b: string, maxDist: number): boolean {
  if (Math.abs(a.length - b.length) > maxDist) return false;
  if (a === b) return true;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]!;
    dp[0] = i;
    let rowMin = dp[0]!;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]!;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev + cost);
      prev = tmp;
      if (dp[j]! < rowMin) rowMin = dp[j]!;
    }
    if (rowMin > maxDist) return false;
  }
  return dp[b.length]! <= maxDist;
}

function isMarketRatioHeader(raw: string): boolean {
  const norm = normalizeHeaderToken(raw);
  const compact = norm.replace(/ /g, '');
  return compact.includes('MARKETRATIO') || (norm.includes('MARKET') && norm.includes('RAT'));
}

function isNoStockBanner(raw: string): boolean {
  const norm = normalizeHeaderToken(raw);
  const compact = norm.replace(/ /g, '');
  return (
    compact === 'NOSTOCK' ||
    compact.includes('NOSTOCK') ||
    compact.includes('NOSPOCK') ||
    compact.includes('NOAVAILABLETRADE') ||
    compact.includes('NOAVAILABLEOFFER') ||
    compact.includes('FORTHESETWOITEM') ||
    compact.includes('THESETWOITEM') ||
    compact.includes('AVAILABLETRADESFORTHESE') ||
    (norm.includes('NO') && (norm.includes('STOCK') || norm.includes('SPOCK'))) ||
    (norm.includes('AVAILABLE') && norm.includes('THESE') && norm.includes('ITEMS'))
  );
}

function isRatioColumnHeader(raw: string): boolean {
  const norm = normalizeHeaderToken(raw);
  const first = norm.split(' ')[0] ?? '';
  return (
    norm === 'RATIO' ||
    norm === 'RATLO' ||
    norm === 'RATQ' ||
    norm.startsWith('RATIO ') ||
    /^R[A4]T[IL1][O0Q]$/.test(first) ||
    (first.length >= 4 && first.length <= 6 && editDistanceLe(first, 'RATIO', 1))
  );
}

function isStockColumnHeader(raw: string): boolean {
  const norm = normalizeHeaderToken(raw);
  const parts = norm.split(' ');
  const last = parts[parts.length - 1] ?? '';
  return (
    norm === 'STOCK' ||
    norm === 'STQCK' ||
    norm === 'STOCX' ||
    norm === 'SPOCK' ||
    norm.endsWith(' STOCK') ||
    /^S[TP][O0C][CG][KX]$/.test(last) ||
    (last.length >= 4 && last.length <= 6 && editDistanceLe(last, 'STOCK', 2) && !last.includes('STAK'))
  );
}

function isColumnHeaderLine(raw: string): boolean {
  const norm = normalizeHeaderToken(raw);
  if (norm === 'RATIO STOCK' || norm === 'STOCK RATIO') return true;
  return isRatioColumnHeader(raw) || isStockColumnHeader(raw) || isNoStockBanner(raw);
}

function sanitizeRatioNumber(raw: string): number {
  // Handle single decimal comma (e.g. `10,25`) vs thousand separator (`1,350`)
  let cleaned = raw.trim().replace(/\s+/g, '');
  if (/^\d+,\d{1,2}$/.test(cleaned)) {
    cleaned = cleaned.replace(',', '.');
  } else {
    cleaned = cleaned.replace(/,/g, '');
  }
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) && n > 0 ? n : NaN;
}

export type RatioOrientation = 'want-gt-1' | 'have-gt-1';

/**
 * Deduplicate strongly overlapping OCR segments on the same line using 2D bounding-box overlap:
 * - Same anchor (`|x1-x2| <= 12`, `|y1-y2| <= 8`), OR
 * - Shorter segment contained in / strongly overlapping a longer segment on the same horizontal line
 *   (`overlapX / minWidth >= 0.5 && overlapY / minHeight >= 0.45`), preventing Pass-1/Pass-2 stubs
 *   like `670` inside `> 1 : 670` or `Exall` on top of `Exalted Orb` from polluting parsing or Stock.
 */
function deduplicateOverlappingSegments(rawLines: readonly OcrLineRect[]): OcrLineRect[] {
  const valid = rawLines.filter((l) => l.text.trim().length > 0);
  const kept: OcrLineRect[] = [];

  // Process longest / widest segments first so stubs are cleanly absorbed
  const sorted = [...valid].sort(
    (a, b) => b.text.trim().length - a.text.trim().length || b.width - a.width,
  );

  for (const seg of sorted) {
    const sx1 = seg.x;
    const sy1 = seg.y;
    const sx2 = seg.x + Math.max(1, seg.width);
    const sy2 = seg.y + Math.max(1, seg.height);
    const sw = sx2 - sx1;
    const sh = sy2 - sy1;

    const isDuplicate = kept.some((k) => {
      if (Math.abs(k.x - seg.x) <= 12 && Math.abs(k.y - seg.y) <= 8) {
        return true;
      }
      const kx1 = k.x;
      const ky1 = k.y;
      const kx2 = k.x + Math.max(1, k.width);
      const ky2 = k.y + Math.max(1, k.height);
      const kw = kx2 - kx1;
      const kh = ky2 - ky1;

      const overlapX = Math.max(0, Math.min(sx2, kx2) - Math.max(sx1, kx1));
      const overlapY = Math.max(0, Math.min(sy2, ky2) - Math.max(sy1, ky1));
      const minW = Math.min(sw, kw);
      const minH = Math.min(sh, kh);
      if (overlapX / minW >= 0.5 && overlapY / minH >= 0.45) {
        return true;
      }
      // Guard against right-aligned text stubs sharing start x or y band with `>`/`<` prefix
      const sameBand = Math.abs((sy1 + sy2) * 0.5 - (ky1 + ky2) * 0.5) <= 8;
      if (sameBand && sx1 >= kx1 - 4 && sx2 <= kx2 + 4 && k.text.includes(seg.text.trim())) {
        return true;
      }
      return false;
    });
    if (!isDuplicate) {
      kept.push(seg);
    }
  }

  return kept.sort((a, b) => a.y - b.y || a.x - b.x);
}

/**
 * Recover partial/truncated ratio tokens where WinRT OCR dropped the `1` (e.g. `2.02 :`, `1.11 •`,
 * `< 1.11 •`, `2.08 ·`) or prefixed a decimal with 1-2 noisy chars (e.g. `dl.50` -> `1.50`, `d1.50` -> `1.50`).
 * Requires a known majority orientation (`X : 1` vs `1 : X`) AND an aligned Stock row.
 */
function parsePartialOrderbookRatio(
  raw: string,
  orientation: RatioOrientation,
): Omit<OrderbookEntry, 'stock'> | null {
  if (!raw || !raw.trim()) return null;

  let text = raw
    .trim()
    .replace(/[\u2039\u00AB]/g, '<')
    .replace(/[\u203A\u00BB]/g, '>')
    .replace(/[¦|•·∙;]/g, ':')
    .replace(/\s+/g, ' ');

  let tailOperator: '<' | '>' | undefined;
  const tailMatch = /^([<>])\s*(.*)$/.exec(text);
  if (tailMatch && tailMatch[2] !== undefined) {
    tailOperator = tailMatch[1] === '<' ? '<' : '>';
    text = tailMatch[2].trim();
  } else {
    const garbledTailMatch = /^([cvCV(\[])\s+(\d.*)$/.exec(text);
    if (garbledTailMatch && garbledTailMatch[1] && garbledTailMatch[2]) {
      tailOperator = garbledTailMatch[1].toLowerCase() === 'v' ? '>' : '<';
      text = garbledTailMatch[2].trim();
    }
  }

  // Strip trailing separator artifacts (`2.02 :`, `1.11 :`, `2.08 :`)
  text = text.replace(/\s*:\s*$/, '').trim();
  // Also strip trailing `:` followed by a stray non-digit artifact
  text = text.replace(/^([^:]+):\s*[Il]$/, '$1 : 1').trim();

  // If stripping revealed a complete ratio (e.g. `dl.50 : 1` or `2.08 : 1`), clean prefix noise first
  const fullParts = /^(\S+)\s*:\s*(\S+)$/.exec(text);
  if (fullParts && fullParts[1] && fullParts[2]) {
    const cleanedLeft = cleanNoisyRatioNumber(fullParts[1]);
    const cleanedRight = cleanNoisyRatioNumber(fullParts[2]);
    if (cleanedLeft && cleanedRight) {
      return parseOrderbookRatio(
        `${tailOperator ? `${tailOperator} ` : ''}${cleanedLeft} : ${cleanedRight}`,
      );
    }
  }

  const numStr = cleanNoisyRatioNumber(text);
  if (!numStr) return null;
  const val = sanitizeRatioNumber(numStr);
  if (!Number.isFinite(val) || val <= 0) return null;

  const wantUnit = orientation === 'want-gt-1' ? val : 1;
  const haveUnit = orientation === 'want-gt-1' ? 1 : val;
  const isTailBucket = tailOperator !== undefined;
  const formattedRaw = `${tailOperator ? `${tailOperator} ` : ''}${
    orientation === 'want-gt-1' ? `${numStr} : 1` : `1 : ${numStr}`
  }`;

  const out: Omit<OrderbookEntry, 'stock'> = {
    wantUnit,
    haveUnit,
    havePerWant: haveUnit / wantUnit,
    wantPerHave: wantUnit / haveUnit,
    isTailBucket,
    rawRatio: formattedRaw,
  };
  if (tailOperator) {
    out.tailOperator = tailOperator;
  }
  return out;
}

function cleanNoisyRatioNumber(raw: string): string | null {
  let s = raw.trim().replace(/,/g, '.');
  // Pure number already valid (`2.02`, `1.11`, `12`)
  if (/^\d+(?:\.\d+)?$/.test(s)) {
    return s;
  }
  // OCR prefix noise before `.digits` where last prefix char is `l`/`I`/`i`/`|` (e.g. `dl.50` -> `1.50`)
  const lDotMatch = /^[A-Za-z]{0,2}[lIi|]\.(\d+)$/.exec(s);
  if (lDotMatch && lDotMatch[1]) {
    return `1.${lDotMatch[1]}`;
  }
  // 1-2 stray letters prefixed directly before a decimal number (e.g. `d1.50` -> `1.50`)
  const prefixNumMatch = /^[A-Za-z]{1,2}(\d+\.\d+)$/.exec(s);
  if (prefixNumMatch && prefixNumMatch[1]) {
    return prefixNumMatch[1];
  }
  // Common `O`/`o` -> `0` and `l`/`I` -> `1` inside short numeric tokens
  const mapped = s.replace(/[Oo]/g, '0').replace(/[lI]/g, '1');
  if (/^\d+(?:\.\d+)?$/.test(mapped)) {
    return mapped;
  }
  return null;
}

function markDuplicateTrailingTailBucket(
  entries: OrderbookEntry[],
  side: 'available' | 'competing',
): OrderbookEntry[] {
  if (entries.length < 2) return entries;
  const last = entries[entries.length - 1]!;
  const prev = entries[entries.length - 2]!;
  if (
    !last.isTailBucket &&
    prev.havePerWant > 0 &&
    Math.abs(last.havePerWant - prev.havePerWant) <= prev.havePerWant * 0.002
  ) {
    const op: '<' | '>' = side === 'available' ? '<' : '>';
    const raw =
      last.rawRatio.startsWith('<') || last.rawRatio.startsWith('>')
        ? last.rawRatio
        : `${op} ${last.rawRatio}`;
    entries[entries.length - 1] = {
      ...last,
      isTailBucket: true,
      tailOperator: op,
      rawRatio: raw,
    };
  }
  return entries;
}

/**
 * Parse a PoE2 Currency Exchange orderbook ratio string in either orientation:
 * - `"1 : 12"`, `"1 : 10.25"`, `"13.43 : 1"`, `"301 : 1"`
 * - Tail buckets: `"< 1 : 16"`, `"> 1 : 16"` -> `isTailBucket: true`
 * - Tolerates common OCR separator glitches (`;`, `|`, isolated `.`, spaces).
 */
export function parseOrderbookRatio(raw: string): Omit<OrderbookEntry, 'stock'> | null {
  if (!raw || !raw.trim()) return null;

  // Normalize OCR artifacts around digits/operators
  let text = raw
    .trim()
    .replace(/[\u2039\u00AB\u2264\u27E8\u3008]/g, '<')
    .replace(/[\u203A\u00BB\u2265\u27E9\u3009]/g, '>')
    .replace(/[¦|•·∙]/g, ':')
    .replace(/;/g, ':')
    .replace(/[Oo]/g, '0')
    .replace(/[lI]/g, '1')
    .replace(/\s+/g, ' ');

  let tailOperator: '<' | '>' | undefined;
  // Standard tail symbols (`<`, `>`, `«`, `»`, `‹`, `›`, `≤`, `≥`) or OCR-garbled `c`/`v`/`(`/``[` before a ratio
  const tailMatch = /^([<>])\s*(.*)$/.exec(text);
  if (tailMatch && tailMatch[2] !== undefined) {
    tailOperator = tailMatch[1] === '<' ? '<' : '>';
    text = tailMatch[2].trim();
  } else {
    const garbledTailMatch =
      /^([cvCV(\[])\s*(\d+\s*:.*)$/.exec(text) ??
      /^([cvCV(\[])\s+(\d.*)$/.exec(text);
    if (garbledTailMatch && garbledTailMatch[1] && garbledTailMatch[2]) {
      const tok = garbledTailMatch[1].toLowerCase();
      tailOperator = tok === 'v' ? '>' : '<';
      text = garbledTailMatch[2].trim();
    }
  }

  // When an explicit `:` separator is present, rejoin fragmented decimal dots (`1 : 22 .20` -> `1 : 22.20`)
  if (text.includes(':')) {
    text = text.replace(/(\d)\s*\.\s*(\d)/g, '$1.$2');
  }

  // Primary: explicit `:` separator (`1 : 12`, `1:10.25`, `301 : 1`, `13.43:1`, `2 : 1`, `1 : 22.20`)
  let leftStr: string | undefined;
  let rightStr: string | undefined;
  const colonMatch = /^(\d+(?:[.,]\d+)?)\s*:\s*(\d+(?:[.,]\d+)?)$/.exec(text);
  if (colonMatch) {
    leftStr = colonMatch[1];
    rightStr = colonMatch[2];
  } else {
    // Fallback: OCR dropped `:` into space or isolated dot (`1 . 12`, `1. 12`, `1 .12`, `1 12`, `13.43 1`, `301 1`)
    const spacedMatch = /^(\d+(?:[.,]\d+)?)\s*(?:\.\s+|\s+\.\s*|\s+)(\d+(?:[.,]\d+)?)$/.exec(text);
    if (spacedMatch) {
      leftStr = spacedMatch[1];
      rightStr = spacedMatch[2];
    }
  }

  if (!leftStr || !rightStr) {
    return null;
  }

  const wantUnit = sanitizeRatioNumber(leftStr);
  const haveUnit = sanitizeRatioNumber(rightStr);
  if (!Number.isFinite(wantUnit) || !Number.isFinite(haveUnit) || wantUnit <= 0 || haveUnit <= 0) {
    return null;
  }

  const isTailBucket = tailOperator !== undefined;
  const formattedRaw = `${tailOperator ? `${tailOperator} ` : ''}${leftStr} : ${rightStr}`;
  const out: Omit<OrderbookEntry, 'stock'> = {
    wantUnit,
    haveUnit,
    havePerWant: haveUnit / wantUnit,
    wantPerHave: wantUnit / haveUnit,
    isTailBucket,
    rawRatio: formattedRaw,
  };
  if (tailOperator) {
    out.tailOperator = tailOperator;
  }
  return out;
}

/**
 * Parse a PoE2 orderbook `Stock` integer, stripping thousand separators (`1 350`, `1,350`, `1.350`).
 */
export function parseOrderbookStock(raw: string): number | null {
  if (!raw || !raw.trim()) return null;
  const cleaned = raw
    .trim()
    .replace(/[Oo]/g, '0')
    .replace(/[lI]/g, '1')
    .replace(/[\s,.'\u00A0]+/g, '');
  if (!/^\d+$/.test(cleaned)) {
    return null;
  }
  const n = Number.parseInt(cleaned, 10);
  if (!Number.isFinite(n) || n <= 0) {
    return null;
  }
  return n;
}

function groupSegmentsByVerticalBand(
  segments: readonly OcrLineRect[],
  yTolerancePx = 10,
): OcrLineRect[][] {
  const sorted = [...segments]
    .filter((s) => s.text.trim().length > 0)
    .sort((a, b) => a.y + a.height * 0.5 - (b.y + b.height * 0.5) || a.x - b.x);

  const bands: Array<{ anchorCy: number; items: OcrLineRect[] }> = [];
  for (const seg of sorted) {
    const cy = seg.y + seg.height * 0.5;
    let matched = false;
    for (const band of bands) {
      if (Math.abs(cy - band.anchorCy) <= yTolerancePx) {
        band.items.push(seg);
        matched = true;
        break;
      }
    }
    if (!matched) {
      bands.push({ anchorCy: cy, items: [seg] });
    }
  }

  for (const band of bands) {
    band.items.sort((a, b) => a.x - b.x);
  }
  return bands.map((b) => b.items);
}

function groupColumnSegments(
  segments: readonly OcrLineRect[],
  yTolerancePx = 10,
): Array<{ cy: number; x: number; text: string }> {
  return groupSegmentsByVerticalBand(segments, yTolerancePx).map((band) => {
    const cy =
      band.reduce((sum, s) => sum + (s.y + s.height * 0.5), 0) / band.length;
    const x = Math.min(...band.map((s) => s.x));
    const text = band.map((s) => s.text.trim()).join(' ');
    return { cy, x, text };
  });
}

interface RawSectionParseDraft {
  complete: Array<{ cy: number; entry: OrderbookEntry }>;
  pending: Array<{ cy: number; ratioText: string; stock: number }>;
}

function draftOrderbookSection(
  sectionSegs: readonly OcrLineRect[],
  splitX: number,
): RawSectionParseDraft {
  if (sectionSegs.length === 0) {
    return { complete: [], pending: [] };
  }

  const ratioSegs: OcrLineRect[] = [];
  const stockSegs: OcrLineRect[] = [];
  const complete: Array<{ cy: number; entry: OrderbookEntry }> = [];
  const pending: Array<{ cy: number; ratioText: string; stock: number }> = [];

  for (const seg of sectionSegs) {
    const trimmed = seg.text.trim();
    if (
      isAvailableTradesHeader(trimmed) ||
      isCompetingTradesHeader(trimmed) ||
      isColumnHeaderLine(trimmed)
    ) {
      continue;
    }

    const left = seg.x;
    const right = seg.x + seg.width;
    const cy = seg.y + seg.height * 0.5;

    // Detect single wide OCR segment spanning both Ratio and Stock columns (e.g. "1.30:1 130")
    if (left < splitX && right > splitX) {
      const tokens = trimmed.split(/\s+/).filter(Boolean);
      let matchedFused = false;
      for (let takeStock = 1; takeStock <= Math.min(2, tokens.length - 1); takeStock++) {
        const stockVal = parseOrderbookStock(tokens.slice(tokens.length - takeStock).join(' '));
        const parsedRatio = parseOrderbookRatio(tokens.slice(0, tokens.length - takeStock).join(' '));
        if (parsedRatio && stockVal !== null) {
          complete.push({ cy, entry: { ...parsedRatio, stock: stockVal } });
          matchedFused = true;
          break;
        }
      }
      if (matchedFused) {
        continue;
      }
    }

    const cx = seg.x + seg.width * 0.5;
    if (cx < splitX) {
      ratioSegs.push(seg);
    } else {
      stockSegs.push(seg);
    }
  }

  const ratioRows = groupColumnSegments(ratioSegs, 10);
  // Pre-group stock column segments into horizontal bands; if a band holds 2+ widely separated
  // numeric tokens (e.g. OCR missed `:` so `681` landed right of `splitX` beside Stock `681`),
  // keep them unmerged so we can reconstruct `1 : 681` + Stock `681` cleanly.
  const rawStockBands = groupSegmentsByVerticalBand(stockSegs, 10);
  const stockRows: Array<{ cy: number; stock: number; used: boolean }> = [];
  const leakedRatioByBand: Array<{ cy: number; text: string; x: number }> = [];

  for (const band of rawStockBands) {
    const cy = band.reduce((sum, s) => sum + (s.y + s.height * 0.5), 0) / band.length;
    if (band.length >= 2) {
      const first = band[0]!;
      const last = band[band.length - 1]!;
      const gap = last.x - (first.x + first.width);
      // If there's a wide column gap (>= 18px) and the leftmost token matches a valid ratio component
      // while the right side parses as a Stock integer, split them back into ratio part + Stock!
      const leftRatioBand = band.slice(0, band.length - 1);
      const leftGap = last.x - (leftRatioBand[leftRatioBand.length - 1]!.x + leftRatioBand[leftRatioBand.length - 1]!.width);
      const leftText = leftRatioBand.map((s) => s.text.trim()).join(' ');
      const rightStock = parseOrderbookStock(last.text);
      const hasAlignedBareRatio = ratioRows.some(
        (r) =>
          Math.abs(r.cy - cy) <= 12 &&
          !parseOrderbookRatio(r.text) &&
          /^\d+(?:[.,]\d+)?\s*:?$/.test(r.text.trim()),
      );
      if (hasAlignedBareRatio && leftGap >= 16 && rightStock !== null && /^\d+(?:[.,]\d+)?$/.test(leftText)) {
        leakedRatioByBand.push({ cy, text: leftText, x: first.x });
        stockRows.push({ cy, stock: rightStock, used: false });
        continue;
      }
      void gap;
    }
    const joined = band.map((s) => s.text.trim()).join(' ');
    const parsedStock = parseOrderbookStock(joined);
    if (parsedStock !== null) {
      stockRows.push({ cy, stock: parsedStock, used: false });
    }
  }

  // Merge any leaked ratio fragments (`681` that sat right of `splitX`) back into their aligned `ratioRows`
  const mergedRatioRows = ratioRows.map((r) => {
    const leakedIdx = leakedRatioByBand.findIndex((l) => Math.abs(l.cy - r.cy) <= 12);
    if (leakedIdx >= 0) {
      const [leaked] = leakedRatioByBand.splice(leakedIdx, 1);
      const baseLeft = r.text.trim().replace(/\s*:\s*$/, '');
      return {
        ...r,
        text: `${baseLeft} : ${leaked!.text}`,
      };
    }
    return r;
  });

  for (const rRow of mergedRatioRows) {
    if (
      isAvailableTradesHeader(rRow.text) ||
      isCompetingTradesHeader(rRow.text) ||
      isColumnHeaderLine(rRow.text)
    ) {
      continue;
    }

    // Strictly pair only with an unused Stock row whose vertical center matches within <= 14px
    const findAlignedStockIdx = (): number => {
      let bestIdx = -1;
      let bestDy = Infinity;
      for (let si = 0; si < stockRows.length; si++) {
        const sRow = stockRows[si]!;
        if (sRow.used) continue;
        const dy = Math.abs(sRow.cy - rRow.cy);
        if (dy <= 14 && dy < bestDy) {
          bestDy = dy;
          bestIdx = si;
        }
      }
      return bestIdx;
    };

    const parsedRatio = parseOrderbookRatio(rRow.text);
    if (parsedRatio) {
      const bestIdx = findAlignedStockIdx();
      if (bestIdx >= 0) {
        stockRows[bestIdx]!.used = true;
        complete.push({
          cy: rRow.cy,
          entry: { ...parsedRatio, stock: stockRows[bestIdx]!.stock },
        });
        continue;
      }
      // Keep valid ratios even when OCR missed the aligned `Stock` integer (shown as `—` in UI)
      complete.push({
        cy: rRow.cy,
        entry: { ...parsedRatio, stock: 0, stockUnknown: true },
      });
      continue;
    }

    // Fallback: fused Ratio + Stock inside the left column itself (e.g. "1.56 1 142")
    const flatTokens = rRow.text.split(/\s+/).filter(Boolean);
    let matchedFusedLeft = false;
    for (let takeStock = 1; takeStock <= Math.min(2, flatTokens.length - 1); takeStock++) {
      const stockVal = parseOrderbookStock(flatTokens.slice(flatTokens.length - takeStock).join(' '));
      const ratioPart = parseOrderbookRatio(flatTokens.slice(0, flatTokens.length - takeStock).join(' '));
      if (ratioPart && stockVal !== null) {
        complete.push({ cy: rRow.cy, entry: { ...ratioPart, stock: stockVal } });
        matchedFusedLeft = true;
        break;
      }
    }
    if (matchedFusedLeft) continue;

    // Defer truncated/noisy ratio tokens (`dl.50`, `1.11 •`, `< 1.11 •`, `2.02 :`, `2.08 •`)
    // ONLY when an aligned unused integer Stock exists on the same horizontal band (`|dy| <= 14px`).
    const alignedIdx = findAlignedStockIdx();
    if (alignedIdx >= 0) {
      stockRows[alignedIdx]!.used = true;
      pending.push({
        cy: rRow.cy,
        ratioText: rRow.text,
        stock: stockRows[alignedIdx]!.stock,
      });
    }
  }

  return { complete, pending };
}

function inferMajorityOrientation(
  completeEntries: readonly OrderbookEntry[],
  hintLines: readonly OcrLineRect[],
  fallback?: RatioOrientation,
): RatioOrientation {
  let wantGt1 = 0;
  let haveGt1 = 0;
  for (const e of completeEntries) {
    if (e.wantUnit > e.haveUnit) wantGt1++;
    else if (e.haveUnit > e.wantUnit) haveGt1++;
  }
  if (wantGt1 > haveGt1) return 'want-gt-1';
  if (haveGt1 > wantGt1) return 'have-gt-1';

  if (fallback) {
    return fallback;
  }

  // Fallback: inspect any complete ratio above the panel (e.g. `Market Ratio 1.50 : 1`)
  for (const l of hintLines) {
    const r = parseOrderbookRatio(l.text);
    if (r) {
      if (r.wantUnit > r.haveUnit) return 'want-gt-1';
      if (r.haveUnit > r.wantUnit) return 'have-gt-1';
    }
  }

  return 'want-gt-1';
}

function resolveSectionDraft(
  draft: RawSectionParseDraft,
  orientation: RatioOrientation,
): OrderbookEntry[] {
  const combined: Array<{ cy: number; entry: OrderbookEntry }> = [...draft.complete];
  for (const p of draft.pending) {
    const partial = parsePartialOrderbookRatio(p.ratioText, orientation);
    if (partial) {
      combined.push({
        cy: p.cy,
        entry: { ...partial, stock: p.stock },
      });
    }
  }
  combined.sort((a, b) => a.cy - b.cy);
  return combined.map((c) => c.entry);
}

function isMonotonePair(
  prevRate: number,
  nextRate: number,
  direction: 'asc' | 'desc',
): boolean {
  const tol = 0.005;
  if (direction === 'asc') {
    return nextRate >= prevRate * (1 - tol);
  }
  return nextRate <= prevRate * (1 + tol);
}

function tryRepairLeadingDigit(
  entry: OrderbookEntry,
  prevRate: number | undefined,
  nextRate: number | undefined,
  direction: 'asc' | 'desc',
): OrderbookEntry | null {
  const fitsNeighbors = (rate: number): boolean => {
    const okPrev = prevRate === undefined || isMonotonePair(prevRate, rate, direction);
    const okNext = nextRate === undefined || isMonotonePair(rate, nextRate, direction);
    return okPrev && okNext;
  };

  // Try stripping a spurious leading digit on `wantUnit` (e.g. `11.43 : 1` -> `1.43 : 1`)
  const wantStr = String(entry.wantUnit);
  if (/^\d{2,}(\.\d+)?$/.test(wantStr)) {
    const repairedWant = Number.parseFloat(wantStr.slice(1));
    if (Number.isFinite(repairedWant) && repairedWant > 0) {
      const rate = entry.haveUnit / repairedWant;
      if (fitsNeighbors(rate)) {
        const prefix = entry.tailOperator ? `${entry.tailOperator} ` : '';
        return {
          ...entry,
          wantUnit: repairedWant,
          havePerWant: rate,
          wantPerHave: repairedWant / entry.haveUnit,
          rawRatio: `${prefix}${wantStr.slice(1)} : ${entry.haveUnit}`,
        };
      }
    }
  }

  // Try stripping a spurious leading digit on `haveUnit` (e.g. `1 : 112` -> `1 : 12`)
  const haveStr = String(entry.haveUnit);
  if (/^\d{2,}(\.\d+)?$/.test(haveStr)) {
    const repairedHave = Number.parseFloat(haveStr.slice(1));
    if (Number.isFinite(repairedHave) && repairedHave > 0) {
      const rate = repairedHave / entry.wantUnit;
      if (fitsNeighbors(rate)) {
        const prefix = entry.tailOperator ? `${entry.tailOperator} ` : '';
        return {
          ...entry,
          haveUnit: repairedHave,
          havePerWant: rate,
          wantPerHave: entry.wantUnit / repairedHave,
          rawRatio: `${prefix}${entry.wantUnit} : ${haveStr.slice(1)}`,
        };
      }
    }
  }

  return null;
}

/**
 * Enforce monotonicity across orderbook levels (`AVAILABLE` non-decreasing in `havePerWant`,
 * `COMPETING` non-increasing in `havePerWant`). Repairs obvious duplicated-leading-digit OCR
 * glitches (e.g. `11.43 : 1` between `1.20 : 1` and `1.50 : 1` -> `1.43 : 1`), and drops
 * gross non-monotonic outliers that cannot be repaired.
 */
const MAX_CROSS_SIDE_OUTLIER_FACTOR = 4;

/**
 * Checks whether a pair of live top-of-book rates (`bestAskHavePerWant`, optional `bestBidHavePerWant`)
 * is internally coherent and consistent with an optional `poe.ninja` reference rate (`<= 4x` divergence).
 * Rejects OCR scale glitches such as `5113 : 1` next to `5.20 : 1`.
 */
export function isLiveOrderbookSpreadPlausible(
  bestAskHavePerWant: number,
  bestBidHavePerWant?: number,
  referenceHavePerWant?: number,
): boolean {
  if (!Number.isFinite(bestAskHavePerWant) || bestAskHavePerWant <= 0) {
    return false;
  }
  if (bestBidHavePerWant !== undefined) {
    if (!Number.isFinite(bestBidHavePerWant) || bestBidHavePerWant <= 0) {
      return false;
    }
    const crossRatio = bestAskHavePerWant / bestBidHavePerWant;
    if (
      crossRatio > MAX_CROSS_SIDE_OUTLIER_FACTOR ||
      crossRatio < 1 / MAX_CROSS_SIDE_OUTLIER_FACTOR
    ) {
      return false;
    }
  }
  if (referenceHavePerWant !== undefined && Number.isFinite(referenceHavePerWant) && referenceHavePerWant > 0) {
    const askVsRef = bestAskHavePerWant / referenceHavePerWant;
    if (
      askVsRef > MAX_CROSS_SIDE_OUTLIER_FACTOR ||
      askVsRef < 1 / MAX_CROSS_SIDE_OUTLIER_FACTOR
    ) {
      return false;
    }
    if (bestBidHavePerWant !== undefined) {
      const bidVsRef = bestBidHavePerWant / referenceHavePerWant;
      if (
        bidVsRef > MAX_CROSS_SIDE_OUTLIER_FACTOR ||
        bidVsRef < 1 / MAX_CROSS_SIDE_OUTLIER_FACTOR
      ) {
        return false;
      }
    }
  }
  return true;
}

function sanitizeMonotonicOrderbook(
  entries: readonly OrderbookEntry[],
  direction: 'asc' | 'desc',
): OrderbookEntry[] {
  if (entries.length === 0) return [];

  // First reject gross scale outliers vs the section median (> 4x or < 0.25x),
  // e.g. row 0 `5113 : 1` (`0.000196`) before `4.87 : 1`, `4.80 : 1`, `4.75 : 1` (`~0.208`).
  // Keep entries whose leading-digit OCR repair brings them back within range (e.g. `11.43 : 1` -> `1.43 : 1`).
  let filtered: OrderbookEntry[] = [...entries];
  if (entries.length >= 3) {
    const med = medianOf(entries.map((e) => e.havePerWant));
    if (med > 0) {
      const scaleClean: OrderbookEntry[] = [];
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i]!;
        const inScale =
          e.havePerWant <= med * MAX_CROSS_SIDE_OUTLIER_FACTOR &&
          e.havePerWant >= med / MAX_CROSS_SIDE_OUTLIER_FACTOR;
        if (inScale) {
          scaleClean.push(e);
          continue;
        }
        const prevRate = i > 0 ? entries[i - 1]!.havePerWant : undefined;
        const nextRate = i + 1 < entries.length ? entries[i + 1]!.havePerWant : undefined;
        const repaired = tryRepairLeadingDigit(e, prevRate, nextRate, direction);
        if (
          repaired &&
          repaired.havePerWant <= med * MAX_CROSS_SIDE_OUTLIER_FACTOR &&
          repaired.havePerWant >= med / MAX_CROSS_SIDE_OUTLIER_FACTOR
        ) {
          scaleClean.push(repaired);
        }
      }
      if (scaleClean.length >= 2) {
        filtered = scaleClean;
      }
    }
  }

  if (filtered.length === 2) {
    // Reject truncated/gross outlier even in a 2-row section (e.g. COMPETING `6.60 : 1` -> `35 : 1`,
    // where `35` is a fragmented `7.35` — > 3x jump in `havePerWant`).
    const first = filtered[0]!;
    const second = filtered[1]!;
    const ratioGap =
      first.havePerWant > 0 && second.havePerWant > 0
        ? Math.max(first.havePerWant / second.havePerWant, second.havePerWant / first.havePerWant)
        : 1;
    if (ratioGap > 3.0) {
      // For `COMPETING` (`desc`), a huge downward rate drop on row 2 is typically a truncated leading digit
      // (e.g. `7.35 : 1` -> `35 : 1`), regardless of whether row 1 had its `Stock` read by OCR.
      if (direction === 'desc' && second.havePerWant < first.havePerWant) {
        return [first];
      }
      const firstIsStockKnown = !first.stockUnknown && first.stock > 0;
      const secondIsStockKnown = !second.stockUnknown && second.stock > 0;
      if (direction === 'asc' && first.havePerWant < second.havePerWant && !firstIsStockKnown && secondIsStockKnown) {
        return [second];
      }
      return [first];
    }
    return filtered;
  }

  if (filtered.length < 2) return filtered;

  const out: OrderbookEntry[] = [];
  for (let i = 0; i < filtered.length; i++) {
    const cur = filtered[i]!;
    const prevRate = out.length > 0 ? out[out.length - 1]!.havePerWant : undefined;
    const nextRate = i + 1 < filtered.length ? filtered[i + 1]!.havePerWant : undefined;

    const okPrev = prevRate === undefined || isMonotonePair(prevRate, cur.havePerWant, direction);
    const okNext = nextRate === undefined || isMonotonePair(cur.havePerWant, nextRate, direction);

    if (okPrev && okNext) {
      out.push(cur);
      continue;
    }

    // Attempt leading-digit OCR repair (e.g. `11.43 : 1` -> `1.43 : 1`)
    const repaired = tryRepairLeadingDigit(cur, prevRate, nextRate, direction);
    if (repaired) {
      out.push(repaired);
      continue;
    }

    // Drop gross outlier when surrounded by mutually monotonic neighbors
    if (
      prevRate !== undefined &&
      nextRate !== undefined &&
      isMonotonePair(prevRate, nextRate, direction)
    ) {
      continue;
    }

    // Drop extreme edge spike (> 2.5x or < 0.4x vs adjacent entry)
    const refRate = prevRate ?? nextRate;
    if (refRate !== undefined && (cur.havePerWant > refRate * 2.5 || cur.havePerWant < refRate * 0.4)) {
      continue;
    }

    out.push(cur);
  }
  return out;
}

function flipOrderbookEntryRatio(entry: OrderbookEntry): OrderbookEntry {
  const newWantUnit = entry.haveUnit;
  const newHaveUnit = entry.wantUnit;
  const prefix = entry.tailOperator ? `${entry.tailOperator} ` : '';
  const out: OrderbookEntry = {
    ...entry,
    wantUnit: newWantUnit,
    haveUnit: newHaveUnit,
    havePerWant: newHaveUnit / newWantUnit,
    wantPerHave: newWantUnit / newHaveUnit,
    rawRatio: `${prefix}${newWantUnit} : ${newHaveUnit}`,
  };
  return out;
}

function rejectCrossSideTopOutliers(
  available: OrderbookEntry[],
  competing: OrderbookEntry[],
): { available: OrderbookEntry[]; competing: OrderbookEntry[] } {
  let avail = [...available];
  let comp = [...competing];

  for (let iter = 0; iter < 4; iter++) {
    const a0 = avail[0];
    const b0 = comp[0];
    if (!a0 || !b0) break;

    const aNext = avail[1];
    const bNext = comp[1];

    // Guard against crossed / inverted top-of-book (`bestAsk < bestBid`, physically impossible in PoE2).
    // Around `1 : 1` pairs (e.g. `AVAILABLE 1 : 1.45, 1 : 2` vs `COMPETING 1 : 1, 1.11 : 1`),
    // OCR or partial ratio recovery can accidentally flip `1 : 1.45` into `1.45 : 1` (`0.69 < 1.0`).
    if (a0.havePerWant < b0.havePerWant * (1 - 1e-4)) {
      const flippedA = flipOrderbookEntryRatio(a0);
      const aFlipValid =
        a0.wantUnit !== a0.haveUnit &&
        flippedA.havePerWant >= b0.havePerWant * (1 - 1e-4) &&
        (aNext === undefined || flippedA.havePerWant <= aNext.havePerWant * (1 + 0.005));
      if (aFlipValid) {
        avail[0] = flippedA;
        continue;
      }

      const flippedB = flipOrderbookEntryRatio(b0);
      const bFlipValid =
        b0.wantUnit !== b0.haveUnit &&
        a0.havePerWant >= flippedB.havePerWant * (1 - 1e-4) &&
        (bNext === undefined || flippedB.havePerWant >= bNext.havePerWant * (1 - 0.005));
      if (bFlipValid) {
        comp[0] = flippedB;
        continue;
      }

      const aNextUncrossed = aNext !== undefined && aNext.havePerWant >= b0.havePerWant * (1 - 1e-4);
      const bNextUncrossed = bNext !== undefined && a0.havePerWant >= bNext.havePerWant * (1 - 1e-4);
      if (aNextUncrossed && !bNextUncrossed) {
        avail.shift();
        continue;
      }
      if (bNextUncrossed && !aNextUncrossed) {
        comp.shift();
        continue;
      }
    }

    if (isLiveOrderbookSpreadPlausible(a0.havePerWant, b0.havePerWant)) break;

    // Compare each top row against the rest of its own section to drop whichever row spiked
    const aMatchesNext =
      aNext !== undefined && isLiveOrderbookSpreadPlausible(aNext.havePerWant, b0.havePerWant);
    const bMatchesNext =
      bNext !== undefined && isLiveOrderbookSpreadPlausible(a0.havePerWant, bNext.havePerWant);

    if (aMatchesNext && !bMatchesNext) {
      avail.shift();
      continue;
    }
    if (bMatchesNext && !aMatchesNext) {
      comp.shift();
      continue;
    }
    // Check deviation vs each section's tail median
    const aRestMed = avail.length >= 2 ? medianOf(avail.slice(1).map((e) => e.havePerWant)) : undefined;
    const bRestMed = comp.length >= 2 ? medianOf(comp.slice(1).map((e) => e.havePerWant)) : undefined;
    const aBadVsRest =
      aRestMed !== undefined &&
      (a0.havePerWant > aRestMed * 2.5 || a0.havePerWant < aRestMed / 2.5);
    const bBadVsRest =
      bRestMed !== undefined &&
      (b0.havePerWant > bRestMed * 2.5 || b0.havePerWant < bRestMed / 2.5);
    if (aBadVsRest && !bBadVsRest) {
      avail.shift();
      continue;
    }
    if (bBadVsRest && !aBadVsRest) {
      comp.shift();
      continue;
    }
    break;
  }

  return { available: avail, competing: comp };
}

function resolveCatalogList(
  catalogInput: OrderbookCatalogInput | undefined,
  staticData?: TradeStaticCategory[],
): ExchangeCandidateItem[] {
  if (!catalogInput) return [];
  if (Array.isArray(catalogInput)) return [...catalogInput];
  if ('ratesInExalted' in catalogInput) {
    return collectExchangeCandidates(catalogInput as CurrencyRatesSnapshot, staticData);
  }
  const seen = new Set<string>();
  const out: ExchangeCandidateItem[] = [];
  for (const entry of Object.values(catalogInput as Record<string, ExchangeCatalogEntry>)) {
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    out.push({
      id: entry.id,
      name: entry.name,
      category: entry.category,
      valueInExalted: entry.valueInExalted,
      ...(entry.icon ? { icon: entry.icon } : {}),
    });
  }
  return out;
}

function isWantHeader(raw: string): boolean {
  const norm = normalizeHeaderToken(raw);
  return norm === 'I WANT' || norm === 'IWANT' || norm === 'L WANT' || norm === 'WANT';
}

function isHaveHeader(raw: string): boolean {
  const norm = normalizeHeaderToken(raw);
  return norm === 'I HAVE' || norm === 'IHAVE' || norm === 'L HAVE' || norm === 'HAVE';
}

function filterSideSegmentsAnchoredToHeader(
  segments: readonly OcrLineRect[],
  isHeaderFn: (raw: string) => boolean,
): OcrLineRect[] {
  if (segments.length === 0) return [];
  const bands = groupSegmentsByVerticalBand(segments, 12);
  let headerBottomY: number | undefined;
  for (const band of bands) {
    const joined = band.map((s) => s.text.trim()).join(' ');
    if (isHeaderFn(joined)) {
      headerBottomY = Math.max(...band.map((s) => s.y + s.height));
      break;
    }
  }
  if (headerBottomY === undefined) {
    return [...segments];
  }
  const below = segments.filter((s) => {
    const cy = s.y + s.height * 0.5;
    return cy >= headerBottomY! - 4 && cy <= headerBottomY! + 140;
  });
  return below.length > 0 ? below : [...segments];
}

function matchBestSideCurrency(
  segments: readonly OcrLineRect[],
  candidates: readonly ExchangeCandidateItem[],
  staticData?: TradeStaticCategory[],
  isHeaderFn?: (raw: string) => boolean,
): ParsedOrderbookCurrency | undefined {
  if (segments.length === 0 || candidates.length === 0) return undefined;

  const scoped = isHeaderFn ? filterSideSegmentsAnchoredToHeader(segments, isHeaderFn) : segments;
  const bands = groupSegmentsByVerticalBand(scoped, 12);
  const bandMeta = bands
    .map((band) => {
      const minX = Math.min(...band.map((s) => s.x));
      const maxRight = Math.max(...band.map((s) => s.x + s.width));
      return {
        text: cleanExchangeOcrText(band.map((s) => s.text.trim()).join(' ')),
        x: minX,
        cx: (minX + maxRight) * 0.5,
        y: Math.min(...band.map((s) => s.y)),
      };
    })
    .filter((b) => b.text.length >= 2);

  // Build single-line AND vertically stacked multi-line candidates inside the same box.
  // Allow both left-aligned and centered PoE2 lines (`min(|x1-x2|, |cx1-cx2|) <= 90px`)
  // and slightly larger gaps (`0 < dy <= 60px`) so 2-line names split by a tier badge
  // (e.g. `"Greater Orb of"` + `"II"` + `"Augmentation"`) still recombine cleanly.
  const isVerticallyStacked = (
    a: { x: number; cx: number; y: number },
    b: { x: number; cx: number; y: number },
  ): boolean => {
    const dy = b.y - a.y;
    if (dy <= 0 || dy > 60) return false;
    const alignDist = Math.min(Math.abs(a.x - b.x), Math.abs(a.cx - b.cx));
    return alignDist <= 90;
  };

  const candidateTexts: string[] = [];
  for (let i = 0; i < bandMeta.length; i++) {
    const b1 = bandMeta[i]!;
    if (b1.text.length >= 3) {
      candidateTexts.push(b1.text);
    }
    if (i + 1 < bandMeta.length) {
      const b2 = bandMeta[i + 1]!;
      if (isVerticallyStacked(b1, b2)) {
        const joined12 = cleanExchangeOcrText(`${b1.text} ${b2.text}`);
        if (joined12.length >= 3) candidateTexts.push(joined12);
        if (i + 2 < bandMeta.length) {
          const b3 = bandMeta[i + 2]!;
          if (isVerticallyStacked(b2, b3)) {
            const joined123 = cleanExchangeOcrText(`${b1.text} ${b2.text} ${b3.text}`);
            if (joined123.length >= 3) candidateTexts.push(joined123);
          }
        }
      }
    }
  }

  let best:
    | {
        ref: ParsedOrderbookCurrency;
        kindRank: number;
        nameLen: number;
        score: number;
      }
    | undefined;

  for (const joined of candidateTexts) {
    if (joined.length < 3) continue;
    const match = matchCurrencyFromOcrText(joined, candidates, staticData);
    if (!match || match.confidence < 0.82) continue;
    const kindRank = match.matchKind === 'exact' ? 3 : match.matchKind === 'substring' ? 2 : 1;
    const ref: ParsedOrderbookCurrency = {
      id: match.id,
      name: match.name,
      category: match.category,
      confidence: match.confidence,
      matchedLine: match.matchedLine,
    };

    if (
      !best ||
      kindRank > best.kindRank ||
      (kindRank === best.kindRank && match.confidence > best.score + 0.01) ||
      (kindRank === best.kindRank &&
        Math.abs(match.confidence - best.score) <= 0.01 &&
        match.name.length > best.nameLen)
    ) {
      best = {
        ref,
        kindRank,
        nameLen: match.name.length,
        score: match.confidence,
      };
    }
  }

  return best?.ref;
}

/**
 * Spatial parser for PoE2's `AVAILABLE TRADES` / `COMPETING TRADES` tooltip captured via OCR.
 *
 * 1. Locates `AVAILABLE TRADES` and/or `COMPETING TRADES` headers (OCR-tolerant).
 * 2. Computes strict horizontal bounds `[panelLeft, panelRight]` for the central orderbook panel
 *    so `I WANT` (left) and `I HAVE` (right) currency names never leak into table rows.
 * 3. Groups row segments by vertical band (`|dy| <= 10px`) and splits `Ratio` vs `Stock`.
 * 4. Extracts `wantCurrency` (left zone) and `haveCurrency` (right zone) when readable.
 */
export function parseExchangeOrderbookFromOcr(
  payload: CursorOcrPayload,
  catalogInput?: OrderbookCatalogInput,
  staticData?: TradeStaticCategory[],
): ParsedExchangeOrderbook | null {
  const lines = deduplicateOverlappingSegments(payload.lines);
  if (lines.length === 0) {
    return null;
  }

  // First merge very close horizontal words (<= 24px) inside vertical bands so headers split
  // across word rects (e.g. "AVAILABLE" + "TRADES") are detected reliably.
  const preBands = groupSegmentsByVerticalBand(lines, 10);
  const headerSegments: {
    available: OcrLineRect[];
    competing: OcrLineRect[];
    ratio: OcrLineRect[];
    stock: OcrLineRect[];
    marketRatio: OcrLineRect[];
    wantHeader: OcrLineRect[];
    haveHeader: OcrLineRect[];
    noStock: OcrLineRect[];
  } = {
    available: [],
    competing: [],
    ratio: [],
    stock: [],
    marketRatio: [],
    wantHeader: [],
    haveHeader: [],
    noStock: [],
  };

  for (const band of preBands) {
    // Build contiguous spans inside the band (gap <= 32px)
    const spans: OcrLineRect[] = [];
    let cur = { ...band[0]! };
    for (let i = 1; i < band.length; i++) {
      const next = band[i]!;
      const curRight = cur.x + cur.width;
      if (next.x - curRight <= 32) {
        const nextRight = next.x + next.width;
        const minY = Math.min(cur.y, next.y);
        const maxY = Math.max(cur.y + cur.height, next.y + next.height);
        cur = {
          text: `${cur.text.trim()} ${next.text.trim()}`,
          x: Math.min(cur.x, next.x),
          y: minY,
          width: Math.max(curRight, nextRight) - Math.min(cur.x, next.x),
          height: maxY - minY,
        };
      } else {
        spans.push(cur);
        cur = { ...next };
      }
    }
    spans.push(cur);

    for (const sp of spans) {
      const norm = normalizeHeaderToken(sp.text);
      if (isNoStockBanner(sp.text)) {
        headerSegments.noStock.push(sp);
      } else if (isMarketRatioHeader(sp.text)) {
        headerSegments.marketRatio.push(sp);
      } else if (isWantHeader(sp.text)) {
        headerSegments.wantHeader.push(sp);
      } else if (isHaveHeader(sp.text)) {
        headerSegments.haveHeader.push(sp);
      } else if (isAvailableTradesHeader(sp.text)) {
        headerSegments.available.push(sp);
      } else if (isCompetingTradesHeader(sp.text)) {
        headerSegments.competing.push(sp);
      } else if (norm === 'RATIO STOCK') {
        const mid = sp.x + sp.width * 0.5;
        headerSegments.ratio.push({ ...sp, text: 'Ratio', width: sp.width * 0.45 });
        headerSegments.stock.push({ ...sp, text: 'Stock', x: mid, width: sp.width * 0.45 });
      } else if (isRatioColumnHeader(sp.text)) {
        headerSegments.ratio.push(sp);
      } else if (isStockColumnHeader(sp.text)) {
        headerSegments.stock.push(sp);
      }
    }
  }

  let sectionHeaders = [...headerSegments.available, ...headerSegments.competing];
  let syntheticAvailHeader: OcrLineRect | undefined;
  let syntheticCompHeader: OcrLineRect | undefined;

  // Fallback when BOTH `AVAILABLE TRADES` and `COMPETING TRADES` title banners are unreadable,
  // but two stacked `Ratio` + `Stock` column header pairs appear in the same central column:
  // block 1 -> `AVAILABLE`, block 2 -> `COMPETING`.
  if (sectionHeaders.length === 0) {
    const ratioRows = [...headerSegments.ratio].sort((a, b) => a.y - b.y);
    const stockRows = [...headerSegments.stock].sort((a, b) => a.y - b.y);
    const pairs: Array<{ y: number; left: number; right: number; height: number }> = [];
    for (const r of ratioRows) {
      const rCy = r.y + r.height * 0.5;
      const matchStock = stockRows.find(
        (s) => Math.abs(s.y + s.height * 0.5 - rCy) <= 12 && s.x > r.x + r.width,
      );
      if (matchStock) {
        pairs.push({
          y: Math.min(r.y, matchStock.y),
          left: r.x,
          right: matchStock.x + matchStock.width,
          height: Math.max(r.height, matchStock.height),
        });
      }
    }

    if (pairs.length >= 2) {
      const first = pairs[0]!;
      const second = pairs.find(
        (p) => p.y - first.y >= 60 && Math.abs(p.left - first.left) <= 80,
      );
      if (second) {
        syntheticAvailHeader = {
          text: 'AVAILABLE TRADES',
          x: first.left,
          y: first.y - 4,
          width: first.right - first.left,
          height: first.height,
        };
        syntheticCompHeader = {
          text: 'COMPETING TRADES',
          x: second.left,
          y: second.y - 4,
          width: second.right - second.left,
          height: second.height,
        };
        sectionHeaders = [syntheticAvailHeader, syntheticCompHeader];
      }
    }
  }

  if (sectionHeaders.length === 0) {
    return null;
  }

  const allHeaders = [
    ...sectionHeaders,
    ...headerSegments.ratio,
    ...headerSegments.stock,
  ];

  let headerMinX = Infinity;
  let headerMaxX = -Infinity;
  let headerMinY = Infinity;
  for (const h of allHeaders) {
    headerMinX = Math.min(headerMinX, h.x);
    headerMaxX = Math.max(headerMaxX, h.x + h.width);
    headerMinY = Math.min(headerMinY, h.y);
  }

  const sectionCenterX =
    sectionHeaders.reduce((sum, h) => sum + (h.x + h.width * 0.5), 0) / sectionHeaders.length;
  const headerWidth = Math.max(headerMaxX - headerMinX, 120);
  const baseHalf = Math.max(headerWidth * 0.5 + 42, 130);

  let panelLeft = Math.max(0, Math.min(sectionCenterX - baseHalf, headerMinX - 45));
  let panelRight = Math.min(
    payload.captureWidth > 0 ? payload.captureWidth : Infinity,
    Math.max(sectionCenterX + baseHalf, headerMaxX + 45),
  );

  // Restrict Ratio / Stock headers to those near the central tooltip panel
  const localRatioHeaders = headerSegments.ratio.filter((h) => {
    const cx = h.x + h.width * 0.5;
    return cx >= panelLeft - 20 && cx <= panelRight + 20;
  });
  const localStockHeaders = headerSegments.stock.filter((h) => {
    const cx = h.x + h.width * 0.5;
    return cx >= panelLeft - 20 && cx <= panelRight + 20;
  });

  if (localRatioHeaders.length > 0) {
    const minRatioX = Math.min(...localRatioHeaders.map((h) => h.x));
    panelLeft = Math.max(0, Math.min(panelLeft, minRatioX - 40));
  }
  if (localStockHeaders.length > 0) {
    const maxStockRight = Math.max(...localStockHeaders.map((h) => h.x + h.width));
    panelRight = Math.min(
      payload.captureWidth > 0 ? payload.captureWidth : Infinity,
      Math.max(panelRight, maxStockRight + 45),
    );
  }

  // Compute horizontal split between Ratio (left) and Stock (right) columns
  let ratioColumnSplitX: number;
  if (localRatioHeaders.length > 0 && localStockHeaders.length > 0) {
    const avgRatioRight =
      localRatioHeaders.reduce((sum, h) => sum + (h.x + h.width), 0) / localRatioHeaders.length;
    const avgStockLeft =
      localStockHeaders.reduce((sum, h) => sum + h.x, 0) / localStockHeaders.length;
    ratioColumnSplitX = (avgRatioRight + avgStockLeft) * 0.5;
  } else if (localStockHeaders.length > 0) {
    ratioColumnSplitX =
      localStockHeaders.reduce((sum, h) => sum + h.x, 0) / localStockHeaders.length - 18;
  } else {
    ratioColumnSplitX = (panelLeft + panelRight) * 0.5 + 16;
  }

  const availHeader = headerSegments.available[0] ?? syntheticAvailHeader;
  const compHeader = headerSegments.competing[0] ?? syntheticCompHeader;
  const availCy = availHeader ? availHeader.y + availHeader.height * 0.5 : undefined;
  const compCy = compHeader ? compHeader.y + compHeader.height * 0.5 : undefined;

  const availRawSegs: OcrLineRect[] = [];
  const compRawSegs: OcrLineRect[] = [];
  const leftSideSegs: OcrLineRect[] = [];
  const rightSideSegs: OcrLineRect[] = [];

  const firstSectionCy = Math.min(
    availCy ?? Infinity,
    compCy ?? Infinity,
  );
  // Currency boxes (`I WANT` / `I HAVE`) sit on the horizontal band around `MARKET RATIO`
  // or slightly above/beside the tooltip header — never depend on both headers being present.
  const marketRatioHeader = headerSegments.marketRatio[0];
  const anchorSideHeaderY = Math.min(
    marketRatioHeader?.y ?? Infinity,
    headerSegments.wantHeader[0]?.y ?? Infinity,
    headerSegments.haveHeader[0]?.y ?? Infinity,
  );
  const currencyZoneMinY = Number.isFinite(anchorSideHeaderY)
    ? Math.max(0, anchorSideHeaderY - 20)
    : 0;
  const currencyZoneMaxY = Number.isFinite(anchorSideHeaderY)
    ? Math.min(
        payload.captureHeight > 0 ? payload.captureHeight : Infinity,
        anchorSideHeaderY + 140,
      )
    : Math.min(
        payload.captureHeight > 0 ? payload.captureHeight : Infinity,
        firstSectionCy + 140,
      );
  const sideSplitX = marketRatioHeader
    ? marketRatioHeader.x + marketRatioHeader.width * 0.5
    : sectionCenterX;

  let panelBottom = headerMinY;

  for (const seg of lines) {
    const cx = seg.x + seg.width * 0.5;
    const cy = seg.y + seg.height * 0.5;

    if (cx < panelLeft) {
      if (cy >= currencyZoneMinY && cy <= currencyZoneMaxY) {
        leftSideSegs.push(seg);
      }
      continue;
    }
    if (cx > panelRight) {
      if (cy >= currencyZoneMinY && cy <= currencyZoneMaxY) {
        rightSideSegs.push(seg);
      }
      continue;
    }

    // Also capture a currency name slightly protruding inside the outer edge of `panelLeft`/`panelRight`
    // when it sits on the `MARKET RATIO` / `I WANT` / `I HAVE` horizontal band above the orderbook rows.
    if (
      cy >= currencyZoneMinY &&
      cy <= Math.min(currencyZoneMaxY, firstSectionCy - 8) &&
      !isNoStockBanner(seg.text) &&
      !isMarketRatioHeader(seg.text) &&
      !isColumnHeaderLine(seg.text) &&
      !isWantHeader(seg.text) &&
      !isHaveHeader(seg.text)
    ) {
      if (cx < sideSplitX) {
        leftSideSegs.push(seg);
      } else {
        rightSideSegs.push(seg);
      }
    }

    // Strictly inside the central tooltip panel
    panelBottom = Math.max(panelBottom, seg.y + seg.height);

    if (availCy !== undefined && compCy !== undefined) {
      if (availCy < compCy) {
        if (cy > availCy + 6 && cy < compCy - 6) {
          availRawSegs.push(seg);
        } else if (cy > compCy + 6) {
          compRawSegs.push(seg);
        }
      } else {
        if (cy > compCy + 6 && cy < availCy - 6) {
          compRawSegs.push(seg);
        } else if (cy > availCy + 6) {
          availRawSegs.push(seg);
        }
      }
    } else if (availCy !== undefined) {
      if (cy > availCy + 6) {
        availRawSegs.push(seg);
      }
    } else if (compCy !== undefined) {
      // Safety net when `AVAILABLE` header was completely garbled/clipped:
      // any Ratio/Stock rows strictly above `COMPETING TRADES` inside the central panel belong to `AVAILABLE`.
      if (cy < compCy - 6) {
        availRawSegs.push(seg);
      } else if (cy > compCy + 6) {
        compRawSegs.push(seg);
      }
    }
  }

  const availDraft = draftOrderbookSection(availRawSegs, ratioColumnSplitX);
  const compDraft = draftOrderbookSection(compRawSegs, ratioColumnSplitX);
  const allComplete = [
    ...availDraft.complete.map((c) => c.entry),
    ...compDraft.complete.map((c) => c.entry),
  ];
  const hintAboveLines = lines.filter((s) => s.y + s.height * 0.5 < firstSectionCy);
  const globalOrientation = inferMajorityOrientation(allComplete, hintAboveLines);
  const availOrientation = inferMajorityOrientation(
    availDraft.complete.map((c) => c.entry),
    hintAboveLines,
    globalOrientation,
  );
  const compOrientation = inferMajorityOrientation(
    compDraft.complete.map((c) => c.entry),
    hintAboveLines,
    globalOrientation,
  );

  const availableRaw = resolveSectionDraft(availDraft, availOrientation);
  const competingRaw = resolveSectionDraft(compDraft, compOrientation);

  const cleanAvailRaw = markDuplicateTrailingTailBucket(
    sanitizeMonotonicOrderbook(availableRaw, 'asc'),
    'available',
  );
  const cleanCompRaw = markDuplicateTrailingTailBucket(
    sanitizeMonotonicOrderbook(competingRaw, 'desc'),
    'competing',
  );
  const { available, competing } = rejectCrossSideTopOutliers(cleanAvailRaw, cleanCompRaw);

  const hasNoStockBanner = headerSegments.noStock.length > 0;
  const hasAvailHeader = Boolean(headerSegments.available[0] || syntheticAvailHeader);
  const hasCompHeader = Boolean(headerSegments.competing[0] || syntheticCompHeader);
  // In PoE2, AVAILABLE TRADES always renders above COMPETING TRADES whenever any seller exists.
  // So COMPETING with >= 1 valid level and zero AVAILABLE header/levels implies real `No Stock`.
  const noAvailableStock =
    available.length === 0 &&
    (hasNoStockBanner || (hasCompHeader && !hasAvailHeader && competing.length >= 1));

  if (available.length === 0 && competing.length === 0 && !hasNoStockBanner) {
    return null;
  }

  const candidates = resolveCatalogList(catalogInput, staticData);
  const wantCurrency = matchBestSideCurrency(leftSideSegs, candidates, staticData, isWantHeader);
  const haveCurrency = matchBestSideCurrency(rightSideSegs, candidates, staticData, isHaveHeader);

  let outerLeft = panelLeft;
  let outerRight = panelRight;
  for (const seg of leftSideSegs) {
    outerLeft = Math.min(outerLeft, seg.x);
  }
  for (const seg of rightSideSegs) {
    outerRight = Math.max(outerRight, seg.x + seg.width);
  }

  const result: ParsedExchangeOrderbook = {
    available,
    competing,
    ...(noAvailableStock ? { noAvailableStock: true } : {}),
    panelBounds: {
      left: roundTo(panelLeft, 1),
      right: roundTo(panelRight, 1),
      top: roundTo(headerMinY, 1),
      bottom: roundTo(panelBottom, 1),
    },
    exchangeOuterBounds: {
      left: roundTo(outerLeft, 1),
      right: roundTo(outerRight, 1),
    },
    ratioColumnSplitX: roundTo(ratioColumnSplitX, 1),
    rawAvailableCount: available.length,
    rawCompetingCount: competing.length,
  };
  if (wantCurrency) result.wantCurrency = wantCurrency;
  if (haveCurrency) result.haveCurrency = haveCurrency;
  return result;
}

function medianOf(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid]!;
  }
  return (sorted[mid - 1]! + sorted[mid]!) * 0.5;
}

/**
 * Detect liquidity walls inside `AVAILABLE` and `COMPETING` orderbook sections:
 * a level holding `>= 35%` of the section's non-tail visible stock AND `>= 3x` the median stock of the other non-tail levels.
 * Tail buckets (`isTailBucket === true`, e.g. `< 1.20 : 1` or `> 1.96 : 1`) aggregate the rest of the book
 * and are ALWAYS excluded from both wall candidates and the stock denominator.
 */
export function detectOrderbookWalls(
  available: readonly OrderbookEntry[],
  competing: readonly OrderbookEntry[],
): OrderbookWall[] {
  const walls: OrderbookWall[] = [];

  const scanSide = (side: 'available' | 'competing', entries: readonly OrderbookEntry[]) => {
    const nonTail = entries.filter((e) => !e.isTailBucket);
    if (nonTail.length < 3) return;
    const totalStock = nonTail.reduce((sum, e) => sum + e.stock, 0);
    if (totalStock <= 0) return;

    for (let i = 0; i < nonTail.length; i++) {
      const entry = nonTail[i]!;
      const sharePct = (entry.stock / totalStock) * 100;
      if (sharePct < 35) continue;

      const others = nonTail.filter((_, idx) => idx !== i).map((e) => e.stock);
      const med = medianOf(others);
      if (med <= 0) continue;

      const multiple = entry.stock / med;
      if (multiple >= 3) {
        walls.push({
          side,
          entry,
          stockSharePct: roundTo(sharePct, 1),
          medianRatioMultiple: roundTo(multiple, 1),
          label: `${entry.rawRatio} (${formatThousandsSpace(entry.stock)} u)`,
        });
      }
    }
  };

  scanSide('available', available);
  scanSide('competing', competing);
  return walls;
}

/**
 * Flip a parsed orderbook's orientation (`I WANT` <-> `I HAVE`) cleanly,
 * swapping `AVAILABLE` and `COMPETING` and inverting every ratio entry.
 */
export function reorientOrderbook(orderbook: ParsedExchangeOrderbook): ParsedExchangeOrderbook {
  const invertEntry = (entry: OrderbookEntry): OrderbookEntry => {
    const newWantUnit = entry.haveUnit;
    const newHaveUnit = entry.wantUnit;
    const newHavePerWant = entry.havePerWant > 0 ? 1 / entry.havePerWant : 0;
    const newWantPerHave = entry.wantPerHave > 0 ? 1 / entry.wantPerHave : 0;
    const prefix = entry.rawRatio.trimStart().startsWith('<')
      ? '> '
      : entry.rawRatio.trimStart().startsWith('>')
        ? '< '
        : '';
    const out: OrderbookEntry = {
      rawRatio: `${prefix}${formatOrderbookRatioPair(newWantUnit, newHaveUnit)}`,
      wantUnit: newWantUnit,
      haveUnit: newHaveUnit,
      havePerWant: newHavePerWant,
      wantPerHave: newWantPerHave,
      stock: entry.havePerWant > 0 ? Math.max(1, Math.round(entry.stock * entry.havePerWant)) : entry.stock,
      isTailBucket: entry.isTailBucket,
    };
    if (entry.isWall) out.isWall = true;
    if (entry.stockSharePct !== undefined) out.stockSharePct = entry.stockSharePct;
    return out;
  };

  const out: ParsedExchangeOrderbook = {
    ...orderbook,
    available: orderbook.competing.map(invertEntry),
    competing: orderbook.available.map(invertEntry),
  };
  if (orderbook.haveCurrency) {
    out.wantCurrency = orderbook.haveCurrency;
  } else {
    delete out.wantCurrency;
  }
  if (orderbook.wantCurrency) {
    out.haveCurrency = orderbook.wantCurrency;
  } else {
    delete out.haveCurrency;
  }
  return out;
}

/**
 * Simulate an instant fill across `AVAILABLE TRADES` levels for `wantQty`.
 * Returns exact total `I HAVE` cost, weighted effective rate, levels consumed, and slippage warning.
 */
export function simulateInstantFill(
  available: readonly OrderbookEntry[],
  wantQty: number,
  locale: CoreLocale = DEFAULT_CORE_LOCALE,
): InstantFillSimulation | null {
  const isFr = locale === 'fr';
  if (available.length === 0) return null;
  const req = Math.max(1, Math.floor(wantQty));
  const best = available[0]!;
  if (best.havePerWant <= 0) return null;

  let remaining = req;
  let filled = 0;
  let totalHaveCost = 0;
  let levelsConsumed = 0;
  let worstRatioUsed: string | undefined;

  let usedUnknownStock = false;
  for (const level of available) {
    if (remaining <= 0) break;
    if (level.isTailBucket || level.havePerWant <= 0) continue;
    const isUnknownStock = Boolean(level.stockUnknown);
    if (!isUnknownStock && level.stock <= 0) continue;
    // Never skip a valid best `AVAILABLE` price solely because OCR missed its `Stock` integer
    const take = isUnknownStock ? remaining : Math.min(remaining, level.stock);
    if (isUnknownStock) usedUnknownStock = true;
    totalHaveCost += take * level.havePerWant;
    filled += take;
    remaining -= take;
    levelsConsumed++;
    worstRatioUsed = level.rawRatio;
  }

  const exhaustedBook = remaining > 0;
  const effectiveHavePerWant = filled > 0 ? totalHaveCost / filled : best.havePerWant;
  const effectiveWantPerHave = effectiveHavePerWant > 0 ? 1 / effectiveHavePerWant : 0;
  const slippagePct =
    best.havePerWant > 0 ? ((effectiveHavePerWant - best.havePerWant) / best.havePerWant) * 100 : 0;
  const hasSlippage = levelsConsumed > 1 || exhaustedBook;

  let warning: string | undefined;
  if (exhaustedBook) {
    warning = isFr
      ? `Carnet visible insuffisant : ${formatThousandsSpace(filled)} / ${formatThousandsSpace(req)} u disponibles (${levelsConsumed} paliers).`
      : `Visible offers insufficient: ${formatThousandsSpace(filled)} / ${formatThousandsSpace(req)} available (${levelsConsumed} levels).`;
  } else if (levelsConsumed > 1) {
    warning = isFr
      ? `Slippage +${slippagePct.toFixed(1)}% (${levelsConsumed} paliers, jusqu'a ${worstRatioUsed ?? best.rawRatio}).`
      : `Slippage +${slippagePct.toFixed(1)}% (${levelsConsumed} levels, up to ${worstRatioUsed ?? best.rawRatio}).`;
  } else if (usedUnknownStock) {
    warning = isFr
      ? 'Stock non lu sur le meilleur palier.'
      : 'Unread stock on the best level.';
  }

  const out: InstantFillSimulation = {
    requestedWantQty: req,
    filledWantQty: filled,
    unfilledWantQty: remaining,
    totalHaveCost: roundTo(totalHaveCost, 4),
    effectiveHavePerWant,
    effectiveWantPerHave,
    levelsConsumed,
    hasSlippage,
    slippagePct: roundTo(slippagePct, 1),
    exhaustedBook,
  };
  if (worstRatioUsed) out.worstRatioUsed = worstRatioUsed;
  if (warning) out.warning = warning;
  return out;
}

function estimateGoldCost(
  wantCurrencyId: string | undefined,
  wantQty: number,
  goldConfig: GoldFeeConfig,
): number {
  const units = Math.max(1, Math.round(wantQty));
  if (wantCurrencyId === 'divine') return units * goldConfig.divine;
  if (wantCurrencyId === 'chaos') return units * goldConfig.chaos;
  if (wantCurrencyId === 'exalted') return units * goldConfig.exalted;
  return units * goldConfig.exalted;
}

const STRICT_RATE_EPS = 1e-6;

/**
 * Find a clean integer order `(wantQty, haveQty)` whose `havePerWant` ratio sits STRICTLY
 * inside `(lowerBound + 1e-6, upperBound - 1e-6)` so a front-of-queue order is ALWAYS strictly
 * better than `bestBid` (never tied behind the existing queue!) and strictly cheaper than `bestAsk`.
 * Works seamlessly in BOTH normal (`1 : 12`) and reversed (`5 : 1`, `301 : 1`) PoE2 orientations.
 */
function findIntegerOrderInBand(
  requestedWantQty: number,
  targetRate: number,
  lowerBound: number,
  upperBound: number,
  preferMinCost = false,
): { wantQty: number; haveQty: number } | null {
  const strictLo = lowerBound + STRICT_RATE_EPS;
  const strictHi = upperBound - STRICT_RATE_EPS;
  if (
    !Number.isFinite(lowerBound) ||
    !Number.isFinite(upperBound) ||
    lowerBound <= 0 ||
    strictHi <= strictLo
  ) {
    return null;
  }

  const reqW = Math.max(1, Math.round(requestedWantQty));
  const clampedTarget = Math.min(strictHi, Math.max(strictLo, targetRate));

  // Try exact requested `wantQty` first (natural for normal orientation like `10 : 103`)
  const minH = Math.floor(reqW * strictLo) + 1;
  const maxH = Math.ceil(reqW * strictHi) - 1;
  if (minH <= maxH && minH >= 1) {
    if (preferMinCost) {
      for (let h = minH; h <= maxH; h++) {
        const ratio = h / reqW;
        if (ratio > strictLo && ratio < strictHi) {
          return { wantQty: reqW, haveQty: h };
        }
      }
    } else {
      const idealH = Math.round(reqW * clampedTarget);
      const chosenH = Math.min(maxH, Math.max(minH, idealH));
      const ratio = chosenH / reqW;
      if (ratio > strictLo && ratio < strictHi) {
        return { wantQty: reqW, haveQty: chosenH };
      }
    }
  }

  // Find the smallest valid integer pair `(wantQty, haveQty)` strictly inside `(strictLo, strictHi)`.
  // For that minimal `h`, choose the largest valid `w` (best savings ratio for the smallest `I Have` cost).
  let minValidPair: { wantQty: number; haveQty: number } | null = null;
  for (let h = 1; h <= 120; h++) {
    const minW = Math.floor(h / strictHi) + 1;
    const maxW = Math.ceil(h / strictLo) - 1;
    if (minW <= maxW && minW >= 1) {
      // Confirm floating-point strict inequality on the best-savings candidate first
      for (let w = maxW; w >= minW; w--) {
        const ratio = h / w;
        if (ratio > strictLo && ratio < strictHi) {
          minValidPair = { wantQty: w, haveQty: h };
          break;
        }
      }
      if (minValidPair) {
        break;
      }
    }
  }
  if (!minValidPair) {
    return null;
  }

  // Never propose an absurdly large denominator (e.g. `60:11` on `5.45:1` vs `5.50:1` with `reqW = 10`)
  // just to fit between two ultra-tight ticks.
  if (minValidPair.wantQty > Math.max(reqW * 5, 55) && minValidPair.haveQty >= 10) {
    return null;
  }

  // Cap order size tightly relative to `reqW` so small requests never explode into `95:12` / `98:11`.
  const maxAllowedW = Math.max(reqW * 3, minValidPair.wantQty);
  const maxAllowedH = Math.max(Math.ceil(reqW * strictHi * 3), minValidPair.haveQty);

  // If `reqW` is smaller than the minimal valid pair, return the compact minimal pair directly.
  if (reqW < minValidPair.wantQty) {
    return minValidPair;
  }

  // Otherwise pick the valid pair within the cap with the smallest clean `haveQty` closest to `clampedTarget`.
  let bestPair: { wantQty: number; haveQty: number } | null = null;
  let bestScore = Infinity;
  for (let h = minValidPair.haveQty; h <= Math.min(maxAllowedH, 120); h++) {
    const minW = Math.max(1, Math.floor(h / strictHi) + 1);
    const maxW = Math.min(maxAllowedW, Math.ceil(h / strictLo) - 1);
    if (minW > maxW) continue;
    for (let w = minW; w <= maxW; w++) {
      const ratio = h / w;
      if (ratio <= strictLo || ratio >= strictHi) continue;
      const err = preferMinCost
        ? (ratio - strictLo) / strictLo
        : Math.abs(ratio - clampedTarget) / clampedTarget;
      const sizePenalty = Math.abs(w - reqW) / Math.max(1, reqW);
      // Strongly prefer compact integer denominators `h` and quantities close to `reqW`
      const score = h * 0.25 + sizePenalty * 0.35 + err * 0.4;
      if (score < bestScore) {
        bestScore = score;
        bestPair = { wantQty: w, haveQty: h };
      }
    }
  }

  return bestPair ?? minValidPair;
}

const MAX_DUST_CUMULATIVE_SHARE_PCT = 4;
const MAX_DUST_LEVEL_STOCK = 25;
const MAX_DUST_VALUE_EXALTED = 50;
const MIN_LONG_TERM_WALL_SHARE_PCT = 25;
const MIN_LONG_TERM_EXTRA_SAVINGS_PCT = 2.0;
const MIN_SHORT_TERM_SAVINGS_PCT = 6.0;
const MIN_LONG_TERM_RECOMMEND_EXTRA_SAVINGS_PCT = 10.0;
const MAX_LONG_TERM_QUEUE_WALL_RATIO = 0.1;
const MAX_SHORT_EXCEED_WEAK_SAVINGS_PCT = 10.0;
const MAX_LONG_TERM_BUDGET_FACTOR = 1.5;
const MAX_LONG_TERM_BUDGET_EXTRA_UNITS = 4;
const MIN_LONG_TERM_RELATIVE_RATIO_GAIN_PCT = 8.0;

interface ShortTermAnchorResult {
  anchor: OrderbookEntry | undefined;
  anchorNonTailIdx: number;
  skippedDustStock: number;
  nonTail: OrderbookEntry[];
  totalNonTailStock: number;
}

/**
 * Scan non-tail levels of `COMPETING` from highest Bid downward and skip leading dust offers:
 * - at least one non-tail level remains behind it
 * - cumulative skipped stock <= 4% of total non-tail COMPETING stock
 * - level stock <= 25 units (or < wantQty)
 * - if `wantUnitExalted` is known, total level value < 50 ex
 */
function findShortTermAnchor(
  competing: readonly OrderbookEntry[],
  wantQty: number,
  wantUnitExalted?: number,
): ShortTermAnchorResult {
  const nonTail = competing.filter((e) => !e.isTailBucket);
  if (nonTail.length === 0) {
    return {
      anchor: competing[0],
      anchorNonTailIdx: -1,
      skippedDustStock: 0,
      nonTail,
      totalNonTailStock: 0,
    };
  }

  const totalNonTailStock = nonTail.reduce((sum, e) => sum + e.stock, 0);
  const hasKnownValue =
    wantUnitExalted !== undefined &&
    Number.isFinite(wantUnitExalted) &&
    wantUnitExalted > 0;

  let skippedDustStock = 0;
  let anchorNonTailIdx = 0;

  while (anchorNonTailIdx < nonTail.length - 1) {
    const level = nonTail[anchorNonTailIdx]!;
    const nextCum = skippedDustStock + level.stock;
    const cumSharePct = totalNonTailStock > 0 ? (nextCum / totalNonTailStock) * 100 : 100;
    const isSmallShare = cumSharePct <= MAX_DUST_CUMULATIVE_SHARE_PCT;
    const isSmallQty = level.stock <= MAX_DUST_LEVEL_STOCK || level.stock < wantQty;
    const isLowValue = !hasKnownValue || level.stock * wantUnitExalted < MAX_DUST_VALUE_EXALTED;

    if (isSmallShare && isSmallQty && isLowValue) {
      skippedDustStock = nextCum;
      anchorNonTailIdx++;
      continue;
    }
    break;
  }

  return {
    anchor: nonTail[anchorNonTailIdx]!,
    anchorNonTailIdx,
    skippedDustStock,
    nonTail,
    totalNonTailStock,
  };
}

interface LongTermAnchorResult {
  anchor: OrderbookEntry;
  anchorNonTailIdx: number;
  prevEntry: OrderbookEntry;
  queueAheadStock: number;
  wallStock: number;
}

/**
 * Find the best deep anchor strictly after `shortAnchorNonTailIdx`:
 * 1. First detected wall (`isWall === true`)
 * 2. Fallback: level with largest stock holding >= 25% of non-tail COMPETING stock
 */
function findLongTermAnchor(
  nonTail: readonly OrderbookEntry[],
  shortAnchorNonTailIdx: number,
  totalNonTailStock: number,
): LongTermAnchorResult | null {
  if (shortAnchorNonTailIdx < 0 || totalNonTailStock <= 0) {
    return null;
  }

  let selectedIdx = -1;
  for (let i = shortAnchorNonTailIdx + 1; i < nonTail.length; i++) {
    if (nonTail[i]!.isWall) {
      selectedIdx = i;
      break;
    }
  }

  if (selectedIdx < 0) {
    let bestStock = -1;
    for (let i = shortAnchorNonTailIdx + 1; i < nonTail.length; i++) {
      const entry = nonTail[i]!;
      const sharePct = (entry.stock / totalNonTailStock) * 100;
      if (sharePct >= MIN_LONG_TERM_WALL_SHARE_PCT && entry.stock > bestStock) {
        bestStock = entry.stock;
        selectedIdx = i;
      }
    }
  }

  if (selectedIdx < 1) {
    return null;
  }

  const shortAnchor = nonTail[shortAnchorNonTailIdx]!;
  const anchor = nonTail[selectedIdx]!;
  const shortAnchorSharePct = (shortAnchor.stock / totalNonTailStock) * 100;
  // Do not jump past a front-of-queue level that is already nearly as massive as the candidate wall
  // (e.g. `1 : 4.99 (544 u)` ahead of `1 : 4.70 (611 u)`).
  if (
    shortAnchorSharePct >= MIN_LONG_TERM_WALL_SHARE_PCT &&
    shortAnchor.stock >= anchor.stock * 0.65
  ) {
    return null;
  }

  const queueAheadStock = nonTail
    .slice(0, selectedIdx)
    .reduce((sum, e) => sum + e.stock, 0);
  const prevEntry = nonTail[selectedIdx - 1]!;

  return {
    anchor,
    anchorNonTailIdx: selectedIdx,
    prevEntry,
    queueAheadStock,
    wallStock: anchor.stock,
  };
}

/**
 * Simulate selling `haveQty` (`I HAVE` side) across `AVAILABLE TRADES` levels.
 */
function simulateInstantFillFromHave(
  available: readonly OrderbookEntry[],
  haveQty: number,
  locale: CoreLocale = DEFAULT_CORE_LOCALE,
): InstantFillSimulation | null {
  const isFr = locale === 'fr';
  if (available.length === 0) return null;
  const reqHave = Math.max(1, Math.floor(haveQty));
  const best = available[0]!;
  if (best.havePerWant <= 0) return null;

  let remainingHave = reqHave;
  let filledWant = 0;
  let totalHaveSpent = 0;
  let levelsConsumed = 0;
  let worstRatioUsed: string | undefined;

  for (const level of available) {
    if (remainingHave <= 0) break;
    if (level.isTailBucket || level.havePerWant <= 0) continue;
    const isUnknownStock = Boolean(level.stockUnknown);
    if (!isUnknownStock && level.stock <= 0) continue;
    const spendHave = isUnknownStock
      ? remainingHave
      : Math.min(remainingHave, level.stock * level.havePerWant);
    const takeWant = spendHave / level.havePerWant;
    totalHaveSpent += spendHave;
    filledWant += takeWant;
    remainingHave -= spendHave;
    levelsConsumed++;
    worstRatioUsed = level.rawRatio;
  }

  const exhaustedBook = remainingHave > 1e-3;
  const effHavePerWant = filledWant > 0 ? totalHaveSpent / filledWant : best.havePerWant;
  const effWantPerHave = effHavePerWant > 0 ? 1 / effHavePerWant : 0;
  const slippagePct =
    best.havePerWant > 0 ? ((effHavePerWant - best.havePerWant) / best.havePerWant) * 100 : 0;
  const hasSlippage = levelsConsumed > 1 || exhaustedBook;

  let warning: string | undefined;
  if (exhaustedBook) {
    warning = isFr
      ? `Carnet visible insuffisant : ${formatThousandsSpace(totalHaveSpent)} / ${formatThousandsSpace(reqHave)} dispo (${levelsConsumed} paliers).`
      : `Visible offers insufficient: ${formatThousandsSpace(totalHaveSpent)} / ${formatThousandsSpace(reqHave)} available (${levelsConsumed} levels).`;
  } else if (levelsConsumed > 1) {
    warning = isFr
      ? `Slippage +${slippagePct.toFixed(1)}% (${levelsConsumed} paliers, jusqu'a ${worstRatioUsed ?? best.rawRatio}).`
      : `Slippage +${slippagePct.toFixed(1)}% (${levelsConsumed} levels, up to ${worstRatioUsed ?? best.rawRatio}).`;
  }

  const out: InstantFillSimulation = {
    requestedWantQty: Math.max(1, Math.floor(filledWant + 1e-9)),
    filledWantQty: filledWant,
    unfilledWantQty: 0,
    totalHaveCost: roundTo(totalHaveSpent, 4),
    effectiveHavePerWant: effHavePerWant,
    effectiveWantPerHave: effWantPerHave,
    levelsConsumed,
    hasSlippage,
    slippagePct: roundTo(slippagePct, 1),
    exhaustedBook,
  };
  if (worstRatioUsed) out.worstRatioUsed = worstRatioUsed;
  if (warning) out.warning = warning;
  return out;
}

/**
 * Find an integer order `(wantQty, haveQty)` strictly inside `(lowerBound, upperBound)`
 * when the user specifies their budget on the `I HAVE` side (e.g. sell `23 Whetstones -> Chaos`).
 * Prefers pairs with `haveQty <= reqHave` so the order never exceeds what the player holds.
 */
function findIntegerOrderInBandForHave(
  requestedHaveQty: number,
  targetRate: number,
  lowerBound: number,
  upperBound: number,
  preferMinCost = false,
): { wantQty: number; haveQty: number } | null {
  const strictLo = lowerBound + STRICT_RATE_EPS;
  const strictHi = upperBound - STRICT_RATE_EPS;
  if (
    !Number.isFinite(lowerBound) ||
    !Number.isFinite(upperBound) ||
    lowerBound <= 0 ||
    strictHi <= strictLo
  ) {
    return null;
  }

  const reqH = Math.max(1, Math.round(requestedHaveQty));
  const clampedTarget = Math.min(strictHi, Math.max(strictLo, targetRate));

  if (preferMinCost) {
    // Maximize integer `wantQty` achievable within `haveQty <= reqH`,
    // and for that `wantQty` pick the MINIMUM integer `haveQty` strictly above `lowerBound`.
    const maxPossibleW = Math.floor(reqH / strictLo);
    for (let w = maxPossibleW; w >= 1; w--) {
      const startH = Math.max(1, Math.floor(w * strictLo) + 1);
      for (let h = startH; h <= reqH; h++) {
        const ratio = h / w;
        if (ratio >= strictHi) break;
        if (ratio > strictLo) {
          return { wantQty: w, haveQty: h };
        }
      }
    }
  } else {
    // Search for exact `haveQty = reqH` first (uses the player's entire stack!)
    const minWExact = Math.floor(reqH / strictHi) + 1;
    const maxWExact = Math.ceil(reqH / strictLo) - 1;
    if (minWExact <= maxWExact && minWExact >= 1) {
      let bestW: number | null = null;
      let bestErr = Infinity;
      for (let w = minWExact; w <= maxWExact; w++) {
        const ratio = reqH / w;
        if (ratio <= strictLo || ratio >= strictHi) continue;
        const err = Math.abs(ratio - clampedTarget);
        if (err < bestErr) {
          bestErr = err;
          bestW = w;
        }
      }
      if (bestW !== null) {
        return { wantQty: bestW, haveQty: reqH };
      }
    }

    // Next, search strictly <= `reqH` picking the pair closest to `clampedTarget` and `reqH`
    let bestUnder: { wantQty: number; haveQty: number } | null = null;
    let bestUnderScore = Infinity;
    for (let h = reqH; h >= 1; h--) {
      const minW = Math.floor(h / strictHi) + 1;
      const maxW = Math.ceil(h / strictLo) - 1;
      if (minW > maxW || minW < 1) continue;
      for (let w = minW; w <= maxW; w++) {
        const ratio = h / w;
        if (ratio <= strictLo || ratio >= strictHi) continue;
        const err = Math.abs(ratio - clampedTarget) / clampedTarget;
        const unusedPenalty = (reqH - h) / reqH;
        const score = err * 0.55 + unusedPenalty * 0.45;
        if (score < bestUnderScore) {
          bestUnderScore = score;
          bestUnder = { wantQty: w, haveQty: h };
        }
      }
      if (bestUnder && reqH - h >= Math.max(2, Math.floor(reqH * 0.5))) {
        break;
      }
    }
    if (bestUnder) {
      return bestUnder;
    }
  }

  // Fallback when `reqH` is smaller than even 1 unit (e.g. `reqH = 10` on `1:14`): find minimal valid pair
  const fallbackUpper = Math.min(Math.max(reqH * 3, 120), 200);
  for (let h = reqH + 1; h <= fallbackUpper; h++) {
    const minW = Math.floor(h / strictHi) + 1;
    const maxW = Math.ceil(h / strictLo) - 1;
    if (minW <= maxW && minW >= 1) {
      for (let w = maxW; w >= minW; w--) {
        const ratio = h / w;
        if (ratio > strictLo && ratio < strictHi) {
          return { wantQty: w, haveQty: h };
        }
      }
    }
  }

  return null;
}

function pickRecommendedStrategy(
  strategies: readonly OrderbookStrategy[],
  spreadPct: number | null,
  shortSavingsPctRaw: number,
  longSavingsPctRaw: number,
  shortExceedsQty: boolean,
): OrderbookStrategyKind | undefined {
  if (spreadPct === null) {
    return undefined;
  }

  const instant = strategies.find((s) => s.kind === 'instant');
  const short = strategies.find((s) => s.kind === 'short');
  const long = strategies.find((s) => s.kind === 'long');

  const shortMarginal = !short?.available || shortSavingsPctRaw < MIN_SHORT_TERM_SAVINGS_PCT;
  const shortWeakForExceed =
    shortExceedsQty && shortSavingsPctRaw < MAX_SHORT_EXCEED_WEAK_SAVINGS_PCT;

  if (long?.available) {
    const queueAhead = long.queueAheadStock ?? Infinity;
    const wallStock = long.wallStock ?? 0;
    const hasSmallQueue =
      wallStock > 0 && queueAhead < wallStock * MAX_LONG_TERM_QUEUE_WALL_RATIO;
    const extraSavings = longSavingsPctRaw - (short?.available ? shortSavingsPctRaw : 0);
    if (
      hasSmallQueue &&
      extraSavings >= MIN_LONG_TERM_RECOMMEND_EXTRA_SAVINGS_PCT - 1e-9 &&
      (shortMarginal || shortWeakForExceed)
    ) {
      return 'long';
    }
  }

  if (spreadPct >= 5 && short?.available && !shortMarginal) {
    return 'short';
  }

  if (instant?.available) {
    return 'instant';
  }

  return undefined;
}

export interface BuildOrderbookStrategiesOptions {
  wantUnitExalted?: number;
  shortTermAnchorInfo?: ShortTermAnchorResult;
  qtySide?: OrderbookQtySide;
  maxBudgetQty?: number;
}

/**
 * Build 3 ready-to-type integer strategies ordered fastest to slowest:
 * 1. `instant` — Instant Buy across `AVAILABLE TRADES` (with slippage)
 * 2. `short` — Short-term Order strictly ahead of the first serious `COMPETING` level (skips leading dust)
 * 3. `long` — Long-term Order strictly ahead of the main wall / deep level (>= +2.0% extra savings)
 */
export function buildOrderbookStrategies(
  orderbook: ParsedExchangeOrderbook,
  qty: number,
  instantFill: InstantFillSimulation | null,
  spreadPct: number | null,
  goldConfig: GoldFeeConfig,
  locale: CoreLocale = DEFAULT_CORE_LOCALE,
  options?: BuildOrderbookStrategiesOptions,
): OrderbookStrategy[] {
  const isFr = locale === 'fr';
  const bestAsk = orderbook.available[0];
  const qtySide: OrderbookQtySide = options?.qtySide ?? 'want';
  const isHaveSide = qtySide === 'have';
  const reqQty = Math.max(1, Math.round(qty));
  const hasPoolBudget =
    isHaveSide &&
    options?.maxBudgetQty !== undefined &&
    Number.isFinite(options.maxBudgetQty) &&
    Math.floor(options.maxBudgetQty) > reqQty;
  const effectiveBudget = hasPoolBudget ? Math.floor(options!.maxBudgetQty!) : reqQty;
  const formatExceedBudgetNote = (haveQty: number): string => {
    if (hasPoolBudget && haveQty <= effectiveBudget) {
      const fromPool = haveQty - reqQty;
      return isFr
        ? `+${fromPool} pris sur le reste Bloc 2 (${haveQty}/${effectiveBudget})`
        : `+${fromPool} from Block 2 pool (${haveQty}/${effectiveBudget})`;
    }
    const extraHave = haveQty - effectiveBudget;
    return hasPoolBudget
      ? isFr
        ? `+${extraHave} au-dessus du budget`
        : `+${extraHave} above budget`
      : isFr
        ? `+${extraHave} au-dessus de ${reqQty}`
        : `+${extraHave} above ${reqQty}`;
  };
  const wantId = orderbook.wantCurrency?.id;
  const strategies: OrderbookStrategy[] = [];

  const anchorInfo =
    options?.shortTermAnchorInfo ??
    findShortTermAnchor(
      orderbook.competing,
      isHaveSide && bestAsk && bestAsk.havePerWant > 0
        ? Math.max(1, Math.floor(reqQty / bestAsk.havePerWant))
        : reqQty,
      options?.wantUnitExalted,
    );
  const shortAnchor = anchorInfo.anchor;
  const skippedDustStock = anchorInfo.skippedDustStock;

  const findPair = (
    targetRate: number,
    lowerBound: number,
    upperBound: number,
    preferMinCost = false,
  ): { wantQty: number; haveQty: number } | null =>
    isHaveSide
      ? findIntegerOrderInBandForHave(reqQty, targetRate, lowerBound, upperBound, preferMinCost)
      : findIntegerOrderInBand(reqQty, targetRate, lowerBound, upperBound, preferMinCost);

  const instantTitle = isFr ? 'Achat direct' : 'Instant Buy';
  const instantSubtitle = isFr
    ? 'Échange immédiat au prix dispo'
    : 'Fills now at best available offer';
  const shortTitle = isFr ? 'Offre court terme' : 'Short-term Order';
  const shortSubtitle = isFr
    ? 'En tête de la file réelle'
    : 'Front of the real queue';
  const longTitle = isFr ? 'Offre long terme' : 'Long-term Order';
  const longSubtitle = isFr
    ? 'Devant le gros mur · à laisser tourner'
    : 'Ahead of main wall · set & forget';
  const nonRefundableGold = isFr
    ? 'Gold non remboursé si annulé.'
    : 'Gold not refunded if cancelled.';

  const noAvailableStock = Boolean(orderbook.noAvailableStock && orderbook.available.length === 0);

  // 1. Instant Buy strategy
  if (instantFill && bestAsk) {
    const effHavePerWant = instantFill.effectiveHavePerWant;
    const effWantPerHave = instantFill.effectiveWantPerHave;

    let instantWant: number;
    let instantHave: number;
    let formattedRatio: string;
    let isRoundedMinUnit = false;
    let roundingNote: string | undefined;

    if (isHaveSide) {
      const wholeWant = Math.floor(instantFill.filledWantQty + 1e-9);
      if (wholeWant < 1) {
        instantWant = 1;
        instantHave = Math.max(1, Math.ceil(effHavePerWant - 1e-9));
        isRoundedMinUnit = true;
        roundingNote = isFr
          ? `min. 1 Je veux -> ${instantHave} J'ai`
          : `min. 1 I Want -> ${instantHave} I Have`;
      } else {
        instantWant = wholeWant;
        const exactWholeSim = simulateInstantFill(orderbook.available, instantWant, locale);
        const exactWholeCost =
          exactWholeSim && exactWholeSim.unfilledWantQty === 0
            ? exactWholeSim.totalHaveCost
            : instantWant * effHavePerWant;
        instantHave = Math.max(
          1,
          Math.min(reqQty, Math.ceil(exactWholeCost - 1e-9)),
        );
        if (instantHave < reqQty) {
          roundingNote = isFr
            ? `${reqQty - instantHave} laissés`
            : `${reqQty - instantHave} left`;
        }
      }
      formattedRatio = formatOrderbookRatioPair(instantWant, instantHave);
    } else {
      const rawWant = Math.max(1, instantFill.filledWantQty);
      instantWant = rawWant;
      instantHave = Math.max(1, Math.ceil(instantFill.totalHaveCost - 1e-9));
      formattedRatio = formatOrderbookRatioPair(instantWant, instantHave);

      // Avoid misleading integer rounding like `1 : 1` when `totalHaveCost < 1` (e.g. `wantQty = 1` on `5.56 : 1`).
      // Always floor `instantWant` so the submitted ratio (`5 : 1`) is guaranteed executable vs `5.56 : 1`
      // (never `6 : 1`, which demands more `I WANT` per `I HAVE` than the best available offer).
      if (instantFill.totalHaveCost < 1 && effWantPerHave > 0) {
        instantHave = 1;
        instantWant = Math.max(1, Math.floor(instantHave * effWantPerHave + 1e-9));
        formattedRatio = formatOrderbookRatioPair(effWantPerHave, 1);
        isRoundedMinUnit = true;
        roundingNote = isFr
          ? `min. 1 J'ai -> ${formatRatioPart(effWantPerHave)} Je veux`
          : `min. 1 I Have -> ${formatRatioPart(effWantPerHave)} I Want`;
      } else if (
        effHavePerWant > 0 &&
        Math.abs(instantHave / instantWant - effHavePerWant) / effHavePerWant > 0.12
      ) {
        formattedRatio = formatOrderbookRatioPair(effWantPerHave, 1);
      }
    }

    const strat: OrderbookStrategy = {
      kind: 'instant',
      title: instantTitle,
      subtitle: instantSubtitle,
      wantQty: instantWant,
      haveQty: instantHave,
      effectiveHavePerWant: effHavePerWant,
      effectiveWantPerHave: effWantPerHave,
      formattedRatio,
      savingsHave: 0,
      savingsPct: 0,
      estimatedGold: estimateGoldCost(wantId, instantWant, goldConfig),
      goldNote: isFr ? "Gold prélevé à l'exécution." : 'Gold charged on execution.',
      isRecommended: false,
      available: true,
    };
    if (isRoundedMinUnit) {
      strat.isRoundedMinUnit = true;
    }
    if (roundingNote) {
      strat.roundingNote = roundingNote;
    }
    if (instantFill.warning) {
      strat.slippageWarning = instantFill.warning;
    }
    strategies.push(strat);
  } else {
    strategies.push({
      kind: 'instant',
      title: instantTitle,
      subtitle: instantSubtitle,
      wantQty: isHaveSide ? 1 : reqQty,
      haveQty: isHaveSide ? reqQty : 0,
      effectiveHavePerWant: 0,
      effectiveWantPerHave: 0,
      formattedRatio: '-',
      savingsHave: 0,
      savingsPct: 0,
      estimatedGold: 0,
      goldNote: noAvailableStock
        ? isFr
          ? 'Aucun vendeur dispo (No Stock).'
          : 'No sellers available (No Stock).'
        : isFr
          ? 'Aucun ordre AVAILABLE visible.'
          : 'No visible AVAILABLE offers.',
      isRecommended: false,
      available: false,
      unavailableReason: noAvailableStock
        ? isFr
          ? 'Aucun vendeur dispo (No Stock).'
          : 'No sellers available (No Stock).'
        : isFr
          ? 'Aucun palier AVAILABLE visible.'
          : 'No visible AVAILABLE levels.',
    });
  }

  const refHavePerWant = instantFill?.effectiveHavePerWant ?? bestAsk?.havePerWant;
  const instantStratRef = strategies.find((s) => s.kind === 'instant' && s.available);

  // 2. Short-term Order (strictly ahead of `shortTermAnchor`, skipping leading dust)
  let shortPair: { wantQty: number; haveQty: number } | null = null;
  let shortSavingsPctRaw = 0;
  let shortEffRate = 0;

  if (noAvailableStock && shortAnchor && shortAnchor.havePerWant > 0) {
    // No sellers available: place strictly ahead of the top competing bid (e.g. `1 : 732` ahead of `1 : 731`)
    const w = isHaveSide ? Math.max(1, Math.floor(reqQty / (shortAnchor.havePerWant + 1))) : reqQty;
    const h = Math.floor(w * shortAnchor.havePerWant + STRICT_RATE_EPS) + 1;
    shortPair = { wantQty: w, haveQty: h };
    shortEffRate = h / w;
    strategies.push({
      kind: 'short',
      title: shortTitle,
      subtitle: shortSubtitle,
      wantQty: w,
      haveQty: h,
      effectiveHavePerWant: shortEffRate,
      effectiveWantPerHave: 1 / shortEffRate,
      formattedRatio: formatOrderbookRatioPair(w, h),
      savingsHave: 0,
      savingsPct: 0,
      estimatedGold: estimateGoldCost(wantId, w, goldConfig),
      goldNote: nonRefundableGold,
      isRecommended: true,
      available: true,
      anchorRatio: shortAnchor.rawRatio,
      ...(skippedDustStock > 0 ? { skippedDustStock } : {}),
    });
  } else if (bestAsk && shortAnchor && shortAnchor.havePerWant < bestAsk.havePerWant && refHavePerWant) {
    const targetShort = Math.min(
      bestAsk.havePerWant - STRICT_RATE_EPS,
      shortAnchor.havePerWant * 1.01,
    );
    shortPair = findPair(targetShort, shortAnchor.havePerWant, bestAsk.havePerWant, isHaveSide);

    if (shortPair) {
      shortEffRate = shortPair.haveQty / shortPair.wantQty;
      const instantCostForPair = shortPair.wantQty * refHavePerWant;
      const savingsHave = Math.max(0, instantCostForPair - shortPair.haveQty);
      shortSavingsPctRaw = instantCostForPair > 0 ? (savingsHave / instantCostForPair) * 100 : 0;

      const shortStrat: OrderbookStrategy = {
        kind: 'short',
        title: shortTitle,
        subtitle: shortSubtitle,
        wantQty: shortPair.wantQty,
        haveQty: shortPair.haveQty,
        effectiveHavePerWant: shortEffRate,
        effectiveWantPerHave: 1 / shortEffRate,
        formattedRatio: formatOrderbookRatioPair(shortPair.wantQty, shortPair.haveQty),
        savingsHave: roundTo(savingsHave, 2),
        savingsPct: roundTo(shortSavingsPctRaw, 1),
        estimatedGold: estimateGoldCost(wantId, shortPair.wantQty, goldConfig),
        goldNote: nonRefundableGold,
        isRecommended: false,
        available: true,
        anchorRatio: shortAnchor.rawRatio,
      };
      if (
        isHaveSide &&
        instantStratRef &&
        shortPair.haveQty === instantStratRef.haveQty &&
        shortPair.wantQty > instantStratRef.wantQty &&
        instantStratRef.wantQty > 0
      ) {
        const gainQty = shortPair.wantQty - instantStratRef.wantQty;
        shortStrat.gainWantQty = gainQty;
        shortStrat.gainWantPct = roundTo((gainQty / instantStratRef.wantQty) * 100, 1);
      }
      if (!isHaveSide && shortPair.wantQty > reqQty) {
        shortStrat.isRoundedMinUnit = true;
        shortStrat.roundingNote = isFr
          ? `min. ${shortPair.haveQty} J'ai -> ${shortPair.wantQty} Je veux`
          : `min. ${shortPair.haveQty} I Have -> ${shortPair.wantQty} I Want`;
      } else if (isHaveSide && shortPair.haveQty < reqQty) {
        shortStrat.roundingNote = isFr
          ? `${reqQty - shortPair.haveQty} laissés`
          : `${reqQty - shortPair.haveQty} left`;
      } else if (isHaveSide && shortPair.haveQty > reqQty) {
        if (!hasPoolBudget || shortPair.haveQty > effectiveBudget) {
          shortStrat.isRoundedMinUnit = true;
        }
        shortStrat.roundingNote = formatExceedBudgetNote(shortPair.haveQty);
      }
      if (skippedDustStock > 0) {
        shortStrat.skippedDustStock = skippedDustStock;
      }
      strategies.push(shortStrat);
    } else {
      strategies.push({
        kind: 'short',
        title: shortTitle,
        subtitle: shortSubtitle,
        wantQty: isHaveSide ? 1 : reqQty,
        haveQty: isHaveSide ? reqQty : 0,
        effectiveHavePerWant: 0,
        effectiveWantPerHave: 0,
        formattedRatio: '-',
        savingsHave: 0,
        savingsPct: 0,
        estimatedGold: 0,
        goldNote: nonRefundableGold,
        isRecommended: false,
        available: false,
        unavailableReason: isFr
          ? 'Écart trop faible pour un ratio entier intermédiaire.'
          : 'Gap too tight for an intermediate whole-number ratio.',
      });
    }
  } else {
    strategies.push({
      kind: 'short',
      title: shortTitle,
      subtitle: shortSubtitle,
      wantQty: isHaveSide ? 1 : reqQty,
      haveQty: isHaveSide ? reqQty : 0,
      effectiveHavePerWant: 0,
      effectiveWantPerHave: 0,
      formattedRatio: '-',
      savingsHave: 0,
      savingsPct: 0,
      estimatedGold: 0,
      goldNote: nonRefundableGold,
      isRecommended: false,
      available: false,
      unavailableReason:
        !bestAsk || !shortAnchor
          ? isFr
            ? 'Requiert les 2 colonnes AVAILABLE et COMPETING.'
            : 'Requires both AVAILABLE and COMPETING columns.'
          : isFr
            ? 'Aucun écart exploitable entre Bid et Ask.'
            : 'No usable gap between Bid and Ask.',
    });
  }

  // 3. Long-term Order (strictly ahead of deep wall / >= 25% level, strictly >= +2.0% better than Short-term)
  let longUnavailableReason = isFr
    ? 'Pas de mur plus rentable plus bas'
    : 'No better wall deeper in queue';

  const longInfo = findLongTermAnchor(
    anchorInfo.nonTail,
    anchorInfo.anchorNonTailIdx,
    anchorInfo.totalNonTailStock,
  );

  let longBuilt = false;
  let longSavingsPctRaw = 0;
  if (noAvailableStock && longInfo && shortPair && shortAnchor) {
    const w = isHaveSide ? Math.max(1, Math.floor(reqQty / (longInfo.anchor.havePerWant + 1))) : reqQty;
    const h = Math.floor(w * longInfo.anchor.havePerWant + STRICT_RATE_EPS) + 1;
    const longEffRate = h / w;
    if (longEffRate < shortEffRate - STRICT_RATE_EPS) {
      const refRate = shortEffRate;
      const savingsHave = Math.max(0, w * refRate - h);
      longSavingsPctRaw = w * refRate > 0 ? (savingsHave / (w * refRate)) * 100 : 0;
      strategies.push({
        kind: 'long',
        title: longTitle,
        subtitle: longSubtitle,
        wantQty: w,
        haveQty: h,
        effectiveHavePerWant: longEffRate,
        effectiveWantPerHave: 1 / longEffRate,
        formattedRatio: formatOrderbookRatioPair(w, h),
        savingsHave: roundTo(savingsHave, 2),
        savingsPct: roundTo(longSavingsPctRaw, 1),
        estimatedGold: estimateGoldCost(wantId, w, goldConfig),
        goldNote: nonRefundableGold,
        isRecommended: false,
        available: true,
        queueAheadStock: longInfo.queueAheadStock,
        wallStock: longInfo.wallStock,
        anchorRatio: longInfo.anchor.rawRatio,
      });
      longBuilt = true;
    }
  } else if (longInfo && bestAsk && refHavePerWant && shortPair) {
    const upperBound = Math.min(bestAsk.havePerWant, longInfo.prevEntry.havePerWant);
    const lowerBound = longInfo.anchor.havePerWant;
    if (upperBound > lowerBound + STRICT_RATE_EPS * 2) {
      const targetLong = Math.min(upperBound - STRICT_RATE_EPS, lowerBound * 1.01);
      const longPair = findPair(targetLong, lowerBound, upperBound, true);
      if (longPair) {
        const longEffRate = longPair.haveQty / longPair.wantQty;
        const instantCostForPair = longPair.wantQty * refHavePerWant;
        const savingsHave = Math.max(0, instantCostForPair - longPair.haveQty);
        longSavingsPctRaw = instantCostForPair > 0 ? (savingsHave / instantCostForPair) * 100 : 0;
        const isDistinct = Math.abs(longEffRate - shortEffRate) > STRICT_RATE_EPS;
        const extraSavings = longSavingsPctRaw - shortSavingsPctRaw;

        const maxReasonableHave = Math.max(
          effectiveBudget * MAX_LONG_TERM_BUDGET_FACTOR,
          effectiveBudget + MAX_LONG_TERM_BUDGET_EXTRA_UNITS,
        );
        const relRatioGainPct =
          shortEffRate > 0 ? ((shortEffRate - longEffRate) / shortEffRate) * 100 : 0;
        const isOverBudget = isHaveSide && longPair.haveQty > maxReasonableHave;
        const isWeakRatioGain =
          relRatioGainPct < MIN_LONG_TERM_RELATIVE_RATIO_GAIN_PCT - 1e-9;

        if (
          isHaveSide &&
          ((isOverBudget && isWeakRatioGain) ||
            (isOverBudget && longPair.haveQty > effectiveBudget * 2) ||
            (longPair.haveQty > effectiveBudget && isWeakRatioGain))
        ) {
          longUnavailableReason = isOverBudget
            ? isFr
              ? `Hors budget · min. ${longPair.wantQty} : ${longPair.haveQty}`
              : `Over budget · min. ${longPair.wantQty} : ${longPair.haveQty}`
            : isFr
              ? `Écart trop faible vs ${formatOrderbookRatioPair(shortPair.wantQty, shortPair.haveQty)}`
              : `Gap too small vs ${formatOrderbookRatioPair(shortPair.wantQty, shortPair.haveQty)}`;
        } else if (isDistinct && extraSavings >= MIN_LONG_TERM_EXTRA_SAVINGS_PCT - 1e-9) {
          const longStrat: OrderbookStrategy = {
            kind: 'long',
            title: longTitle,
            subtitle: longSubtitle,
            wantQty: longPair.wantQty,
            haveQty: longPair.haveQty,
            effectiveHavePerWant: longEffRate,
            effectiveWantPerHave: 1 / longEffRate,
            formattedRatio: formatOrderbookRatioPair(longPair.wantQty, longPair.haveQty),
            savingsHave: roundTo(savingsHave, 2),
            savingsPct: roundTo(longSavingsPctRaw, 1),
            estimatedGold: estimateGoldCost(wantId, longPair.wantQty, goldConfig),
            goldNote: nonRefundableGold,
            isRecommended: false,
            available: true,
            queueAheadStock: longInfo.queueAheadStock,
            wallStock: longInfo.wallStock,
            anchorRatio: longInfo.anchor.rawRatio,
          };
          if (
            isHaveSide &&
            instantStratRef &&
            longPair.haveQty === instantStratRef.haveQty &&
            longPair.wantQty > instantStratRef.wantQty &&
            instantStratRef.wantQty > 0
          ) {
            const gainQty = longPair.wantQty - instantStratRef.wantQty;
            longStrat.gainWantQty = gainQty;
            longStrat.gainWantPct = roundTo((gainQty / instantStratRef.wantQty) * 100, 1);
          }
          if (!isHaveSide && longPair.wantQty > reqQty) {
            longStrat.isRoundedMinUnit = true;
            longStrat.roundingNote = isFr
              ? `min. ${longPair.haveQty} J'ai -> ${longPair.wantQty} Je veux`
              : `min. ${longPair.haveQty} I Have -> ${longPair.wantQty} I Want`;
          } else if (isHaveSide && longPair.haveQty < reqQty) {
            longStrat.roundingNote = isFr
              ? `${reqQty - longPair.haveQty} laissés`
              : `${reqQty - longPair.haveQty} left`;
          } else if (isHaveSide && longPair.haveQty > reqQty) {
            if (!hasPoolBudget || longPair.haveQty > effectiveBudget) {
              longStrat.isRoundedMinUnit = true;
            }
            longStrat.roundingNote = formatExceedBudgetNote(longPair.haveQty);
          }
          strategies.push(longStrat);
          longBuilt = true;
        }
      }
    }
  }

  if (!longBuilt) {
    strategies.push({
      kind: 'long',
      title: longTitle,
      subtitle: longSubtitle,
      wantQty: isHaveSide ? 1 : reqQty,
      haveQty: isHaveSide ? reqQty : 0,
      effectiveHavePerWant: 0,
      effectiveWantPerHave: 0,
      formattedRatio: '-',
      savingsHave: 0,
      savingsPct: 0,
      estimatedGold: 0,
      goldNote: nonRefundableGold,
      isRecommended: false,
      available: false,
      unavailableReason: longUnavailableReason,
    });
  }

  const shortExceedsQty = Boolean(isHaveSide && shortPair && shortPair.haveQty > effectiveBudget);
  const recommended = pickRecommendedStrategy(
    strategies,
    spreadPct,
    shortSavingsPctRaw,
    longBuilt ? longSavingsPctRaw : 0,
    shortExceedsQty,
  );
  if (recommended) {
    for (const s of strategies) {
      s.isRecommended = s.kind === recommended;
    }
  }

  return strategies;
}

/**
 * Full live orderbook analysis engine (pure, instant, zero network calls).
 */
export function analyzeLiveOrderbook(
  orderbook: ParsedExchangeOrderbook,
  options: AnalyzeLiveOrderbookOptions = {},
): LiveOrderbookAnalysis {
  const locale: CoreLocale = options.locale ?? DEFAULT_CORE_LOCALE;
  const isFr = locale === 'fr';
  const qtySide: OrderbookQtySide = options.qtySide ?? 'want';
  const qty = Math.max(1, Math.floor(options.qty ?? options.wantQty ?? 1));
  const wantQty = qtySide === 'want' ? qty : 1;
  const goldConfig: GoldFeeConfig = {
    ...DEFAULT_GOLD_FEE_CONFIG,
    ...options.goldConfig,
    minHourlyQuoteVolume: {
      ...DEFAULT_GOLD_FEE_CONFIG.minHourlyQuoteVolume,
      ...options.goldConfig?.minHourlyQuoteVolume,
    },
  };

  // Guard against aberrant top-of-book ratios (e.g. `5113 : 1` vs `5.20 : 1` or > 4x vs poe.ninja reference)
  const crossCleaned = rejectCrossSideTopOutliers(orderbook.available, orderbook.competing);
  let filteredAvailable = crossCleaned.available;
  let filteredCompeting = crossCleaned.competing;

  const refRate = options.referenceHavePerWant;
  if (refRate !== undefined && Number.isFinite(refRate) && refRate > 0) {
    const a0 = filteredAvailable[0];
    if (a0 && (a0.havePerWant > refRate * MAX_CROSS_SIDE_OUTLIER_FACTOR || a0.havePerWant < refRate / MAX_CROSS_SIDE_OUTLIER_FACTOR)) {
      filteredAvailable = filteredAvailable.slice(1);
    }
    const b0 = filteredCompeting[0];
    if (b0 && (b0.havePerWant > refRate * MAX_CROSS_SIDE_OUTLIER_FACTOR || b0.havePerWant < refRate / MAX_CROSS_SIDE_OUTLIER_FACTOR)) {
      filteredCompeting = filteredCompeting.slice(1);
    }
  }

  // Detect walls and annotate copies cleanly
  const walls = detectOrderbookWalls(filteredAvailable, filteredCompeting);
  const availWallMap = new Map<number, OrderbookWall>();
  const compWallMap = new Map<number, OrderbookWall>();
  for (const w of walls) {
    if (w.side === 'available') {
      const idx = filteredAvailable.indexOf(w.entry);
      if (idx >= 0) availWallMap.set(idx, w);
    } else {
      const idx = filteredCompeting.indexOf(w.entry);
      if (idx >= 0) compWallMap.set(idx, w);
    }
  }

  const annotatedAvailable = filteredAvailable.map((e, idx) => {
    const w = availWallMap.get(idx);
    return w ? { ...e, isWall: true, stockSharePct: w.stockSharePct } : { ...e };
  });
  const annotatedCompeting = filteredCompeting.map((e, idx) => {
    const w = compWallMap.get(idx);
    return w ? { ...e, isWall: true, stockSharePct: w.stockSharePct } : { ...e };
  });

  const annotatedOrderbook: ParsedExchangeOrderbook = {
    ...orderbook,
    available: annotatedAvailable,
    competing: annotatedCompeting,
  };

  const bestAsk = annotatedAvailable[0];
  const bestBid = annotatedCompeting[0];

  const shortAnchorInfo = findShortTermAnchor(
    annotatedCompeting,
    wantQty,
    options.wantUnitExalted,
  );
  const shortTermAnchor = shortAnchorInfo.anchor;
  const longAnchorInfo = findLongTermAnchor(
    shortAnchorInfo.nonTail,
    shortAnchorInfo.anchorNonTailIdx,
    shortAnchorInfo.totalNonTailStock,
  );

  // Compute primary spread & recommendation against the first SERIOUS competing level
  // so an isolated tiny dust offer does not mask a real profitable gap right behind it.
  let spreadPct: number | null = null;
  if (
    bestAsk &&
    shortTermAnchor &&
    bestAsk.havePerWant > 0 &&
    isLiveOrderbookSpreadPlausible(bestAsk.havePerWant, shortTermAnchor.havePerWant, refRate)
  ) {
    const rawSpread =
      ((bestAsk.havePerWant - shortTermAnchor.havePerWant) / bestAsk.havePerWant) * 100;
    spreadPct = roundTo(Math.max(0, rawSpread), 1);
  }

  // Flag inflated hourly/extreme-offer spreads vs real live top-of-book gap
  let hourlySpreadInflatedNote: string | undefined;
  if (spreadPct !== null && bestAsk && annotatedCompeting.length >= 2) {
    const deepestBid = annotatedCompeting[annotatedCompeting.length - 1]!;
    const deepSpread = ((bestAsk.havePerWant - deepestBid.havePerWant) / bestAsk.havePerWant) * 100;
    if (
      options.hourlySpreadPct !== undefined &&
      options.hourlySpreadPct > spreadPct + 8
    ) {
      hourlySpreadInflatedNote = isFr
        ? `Écart 1h GGG (${options.hourlySpreadPct.toFixed(1)}%) gonflé par des offres extrêmes (écart réel actuel : ${spreadPct.toFixed(1)}%).`
        : `GGG 1h gap (${options.hourlySpreadPct.toFixed(1)}%) inflated by extreme offers (current real gap: ${spreadPct.toFixed(1)}%).`;
    } else if (deepSpread > spreadPct + 12) {
      hourlySpreadInflatedNote = isFr
        ? `Offres extrêmes très écartées (${deepestBid.rawRatio}, amplitude visible ${deepSpread.toFixed(1)}% vs écart actuel ${spreadPct.toFixed(1)}%).`
        : `Extreme offers far apart (${deepestBid.rawRatio}, visible range ${deepSpread.toFixed(1)}% vs current gap ${spreadPct.toFixed(1)}%).`;
    }
  }

  const instantFill =
    qtySide === 'have'
      ? simulateInstantFillFromHave(annotatedAvailable, qty, locale)
      : simulateInstantFill(annotatedAvailable, wantQty, locale);
  const strategies = buildOrderbookStrategies(
    annotatedOrderbook,
    qty,
    instantFill,
    spreadPct,
    goldConfig,
    locale,
    {
      ...(options.wantUnitExalted !== undefined ? { wantUnitExalted: options.wantUnitExalted } : {}),
      shortTermAnchorInfo: shortAnchorInfo,
      qtySide,
      ...(options.maxBudgetQty !== undefined ? { maxBudgetQty: options.maxBudgetQty } : {}),
    },
  );

  const recommendedStrategy = strategies.find((s) => s.isRecommended)?.kind;
  let wallSpreadPct: number | undefined;
  let longTermQueueAheadStock: number | undefined;
  if (
    bestAsk &&
    longAnchorInfo?.anchor &&
    bestAsk.havePerWant > 0 &&
    isLiveOrderbookSpreadPlausible(bestAsk.havePerWant, longAnchorInfo.anchor.havePerWant, refRate)
  ) {
    const rawWallSpread =
      ((bestAsk.havePerWant - longAnchorInfo.anchor.havePerWant) / bestAsk.havePerWant) * 100;
    wallSpreadPct = roundTo(Math.max(0, rawWallSpread), 1);
    longTermQueueAheadStock = longAnchorInfo.queueAheadStock;
  }

  let verdictLabel: string;
  let verdictTone: LiveOrderbookAnalysis['verdictTone'];
  const isNoStock = Boolean(annotatedOrderbook.noAvailableStock && annotatedAvailable.length === 0);
  if (isNoStock && annotatedCompeting.length > 0) {
    verdictLabel = isFr
      ? 'Aucun vendeur dispo (No Stock)'
      : 'No sellers available (No Stock)';
    verdictTone = 'limit';
  } else if (spreadPct === null) {
    verdictLabel = isFr
      ? 'Offres partielles (une seule colonne lisible)'
      : 'Partial offers (only one column readable)';
    verdictTone = 'neutral';
  } else if (recommendedStrategy === 'long' && longAnchorInfo?.anchor && wallSpreadPct !== undefined) {
    const queueLabel = formatThousandsSpace(longAnchorInfo.queueAheadStock);
    verdictLabel = isFr
      ? `Long terme conseillé (mur ${wallSpreadPct.toFixed(1)}% · file ${queueLabel} u avant ${longAnchorInfo.anchor.rawRatio})`
      : `Long-term Order advised (wall ${wallSpreadPct.toFixed(1)}% · queue ${queueLabel} u before ${longAnchorInfo.anchor.rawRatio})`;
    verdictTone = 'long';
  } else if (recommendedStrategy === 'instant' || spreadPct < 5) {
    if (spreadPct >= 5) {
      verdictLabel = isFr
        ? 'Achat direct conseillé (gain court terme marginal)'
        : 'Instant Buy advised (marginal short-term gain)';
    } else {
      verdictLabel = isFr
        ? 'Achat direct conseillé (écart faible)'
        : 'Instant Buy advised (tight gap)';
    }
    verdictTone = 'instant';
  } else if (spreadPct < 12) {
    verdictLabel = isFr
      ? `Offre court terme intéressante (${spreadPct.toFixed(1)}% d'économie)`
      : `Short-term Order worthwhile (${spreadPct.toFixed(1)}% savings)`;
    verdictTone = 'limit';
  } else {
    verdictLabel = isFr
      ? `Offre court terme très rentable (${spreadPct.toFixed(1)}% d'économie)`
      : `Short-term Order very profitable (${spreadPct.toFixed(1)}% savings)`;
    verdictTone = 'strong-limit';
  }

  const result: LiveOrderbookAnalysis = {
    orderbook: annotatedOrderbook,
    wantQty: instantFill && qtySide === 'have' ? Math.max(1, Math.floor(instantFill.filledWantQty + 1e-9)) : wantQty,
    qty,
    qtySide,
    ...(isNoStock ? { noAvailableStock: true } : {}),
    spreadPct,
    walls,
    strategies,
    verdictLabel,
    verdictTone,
    observedAt: options.nowMs ?? Date.now(),
    skippedDustStock: shortAnchorInfo.skippedDustStock,
  };
  if (bestAsk) result.bestAsk = bestAsk;
  if (bestBid) result.bestBid = bestBid;
  if (shortTermAnchor) result.shortTermAnchor = shortTermAnchor;
  if (longAnchorInfo?.anchor) result.longTermAnchor = longAnchorInfo.anchor;
  if (wallSpreadPct !== undefined) result.wallSpreadPct = wallSpreadPct;
  if (longTermQueueAheadStock !== undefined) {
    result.longTermQueueAheadStock = longTermQueueAheadStock;
  }
  if (recommendedStrategy) result.recommendedStrategy = recommendedStrategy;
  if (hourlySpreadInflatedNote) result.hourlySpreadInflatedNote = hourlySpreadInflatedNote;
  if (instantFill) result.instantFill = instantFill;

  return result;
}
