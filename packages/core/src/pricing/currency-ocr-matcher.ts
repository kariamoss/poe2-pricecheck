import type { CurrencyRatesSnapshot, ExchangeCatalogEntry } from '../data/currency-rates.js';
import type { TradeStaticCategory } from '../data/trade-data.js';

const PRIORITY_CURRENCY_IDS = [
  'exalted',
  'chaos',
  'divine',
  'annul',
  'regal',
  'vaal',
  'fracturing-orb',
  'perfect-jewellers-orb',
  'mirror',
] as const;

const PRIORITY_RANK_MAP = new Map<string, number>(
  PRIORITY_CURRENCY_IDS.map((id, idx) => [id, idx]),
);

export interface CurrencySearchEntry {
  id: string;
  name: string;
  category: string;
  valueInExalted: number;
  volumePrimaryValue?: number;
  icon?: string;
}

export interface OcrLineRect {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CursorOcrPayload {
  cursorRelX: number;
  cursorRelY: number;
  captureWidth: number;
  captureHeight: number;
  captureOriginX?: number;
  captureOriginY?: number;
  lines: OcrLineRect[];
  rawText?: string;
  debugNote?: string;
}

export interface CurrencyOcrMatchResult {
  id: string;
  name: string;
  category: string;
  confidence: number;
  matchKind: 'exact' | 'substring' | 'fuzzy';
  matchedLine: string;
  spatialPass?: 'slot' | 'tooltip-above' | 'text-fallback';
}

function stripDiacritics(input: string): string {
  return input.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Normalize OCR or user text for Exchange item name matching:
 * strips diacritics, normalizes quotes/apostrophes and collapses punctuation/whitespace.
 */
export function normalizeCurrencyMatchText(raw: string): string {
  return stripDiacritics(raw)
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Light OCR digit-to-letter cleanup (e.g. `0RB` -> `ORB`, `WH1TTL1NG` -> `WHITTLING`).
 */
function cleanOcrConfusions(raw: string): string {
  return normalizeCurrencyMatchText(
    raw
      .replace(/0/g, 'o')
      .replace(/1/g, 'i')
      .replace(/5/g, 's')
      .replace(/\|/g, 'l'),
  );
}

/**
 * Bounded Levenshtein edit distance (pure ES2022).
 */
export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  if (a === b) return 0;

  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) {
    prev[j] = j;
  }

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const chA = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = chA === b.charCodeAt(j - 1) ? 0 : 1;
      const del = prev[j]! + 1;
      const ins = curr[j - 1]! + 1;
      const sub = prev[j - 1]! + cost;
      curr[j] = del < ins ? (del < sub ? del : sub) : ins < sub ? ins : sub;
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n]!;
}

function humanizeId(id: string): string {
  return id
    .split(/[-_]+/)
    .filter(Boolean)
    .map((p) => (p === 'of' || p === 'the' || p === 'and' || p === 'with' ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(' ');
}

export interface ExchangeCandidateItem {
  id: string;
  name: string;
  category: string;
  valueInExalted: number;
  volumePrimaryValue?: number;
  icon?: string;
}

const EXCHANGE_UI_LABEL_RE =
  /\b(?:I\s+WANT|IWANT|L\s+WANT|I\s+HAVE|IHAVE|L\s+HAVE|MARKET\s+RATIO|PLACE\s+ORDER|AVAILABLE\s+TRADES|COMPETING\s+TRADES)\b/gi;

const TIER_BADGE_TOKEN_RE = /^(?:III|II|Il|lI|ll|111|11|\|{1,3}|I)$/;

const TIER_MODIFIER_WORDS = new Set(['greater', 'perfect', 'lesser']);

const OVERLAP_STOPWORDS = new Set(['of', 'the', 'and', 'with', 'a', 'to', 'for', 'in']);

/**
 * Clean PoE2 Currency Exchange OCR text for item matching:
 * - removes leaked game UI labels (`I WANT`, `I HAVE`, `MARKET RATIO`, `PLACE ORDER`, etc.)
 * - strips isolated tier badge tokens (`I`, `II`, `III`, `Il`, `lI`, `ll`, `11`, `111`, `|`, `||`, `|||`)
 *   while preserving real level/tier numbers such as `(Level 11)` or `(Tier 11)`
 * - collapses newlines and repeated whitespace.
 */
export function cleanExchangeOcrText(raw: string): string {
  if (!raw) return '';
  const withoutLabels = raw
    .replace(/[\r\n]+/g, ' ')
    .replace(EXCHANGE_UI_LABEL_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!withoutLabels) return '';

  const tokens = withoutLabels.split(' ');
  const kept: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]!;
    if (TIER_BADGE_TOKEN_RE.test(tok)) {
      const prev = i > 0 ? tokens[i - 1]!.toLowerCase().replace(/[^a-z]/g, '') : '';
      const isRealNumber =
        (tok === '11' || tok === '111') && (prev === 'level' || prev === 'tier');
      if (!isRealNumber) {
        continue;
      }
    }
    kept.push(tok);
  }
  return kept.join(' ').trim();
}

function extractTierModifiers(tokens: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (const tok of tokens) {
    if (TIER_MODIFIER_WORDS.has(tok)) {
      out.add(tok);
    }
  }
  return out;
}

function sameTierModifiers(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
}

/**
 * Collect deduplicated Exchange items from a `CurrencyRatesSnapshot` (catalog first,
 * falling back to `staticData` / `ratesInExalted`).
 *
 * Never filters out any Currency Exchange item by minimum price or volume:
 * every official entry in Trade2 `staticData` category `"Currency"` is always retained
 * even if its unit value is low (< 1 ex) or temporarily missing from poe.ninja.
 */
export function collectExchangeCandidates(
  rates: CurrencyRatesSnapshot,
  staticData?: TradeStaticCategory[],
): ExchangeCandidateItem[] {
  const byId = new Map<string, ExchangeCandidateItem>();

  if (rates.exchangeCatalog) {
    for (const entry of Object.values(rates.exchangeCatalog)) {
      if (!byId.has(entry.id)) {
        const item: ExchangeCandidateItem = {
          id: entry.id,
          name: entry.name,
          category: entry.category,
          valueInExalted: entry.valueInExalted,
        };
        if (entry.volumePrimaryValue !== undefined) {
          item.volumePrimaryValue = entry.volumePrimaryValue;
        }
        if (entry.icon) item.icon = entry.icon;
        byId.set(entry.id, item);
      }
    }
  }

  if (staticData) {
    for (const cat of staticData) {
      if (cat.id === 'Waystones' || cat.id === 'Misc') continue;
      const isCoreCurrencyCat = cat.id === 'Currency';
      for (const entry of cat.entries) {
        if (!entry.id || entry.id === 'sep' || !entry.text) continue;
        const id = entry.id.trim().toLowerCase();
        const existing = byId.get(id);
        if (existing) {
          if (!existing.icon && entry.image) {
            existing.icon = entry.image;
          }
          continue;
        }
        const val = rates.ratesInExalted[id];
        const hasPositiveRate = typeof val === 'number' && Number.isFinite(val) && val > 0;
        if (isCoreCurrencyCat || hasPositiveRate) {
          const item: ExchangeCandidateItem = {
            id,
            name: entry.text.trim(),
            category: cat.id,
            valueInExalted: hasPositiveRate ? val : 0,
          };
          if (entry.image) item.icon = entry.image;
          byId.set(id, item);
        }
      }
    }
  }

  for (const [id, val] of Object.entries(rates.ratesInExalted)) {
    const key = id.trim().toLowerCase();
    if (!byId.has(key) && typeof val === 'number' && Number.isFinite(val) && val > 0) {
      byId.set(key, {
        id: key,
        name: humanizeId(key),
        category: 'Currency',
        valueInExalted: val,
      });
    }
  }

  return Array.from(byId.values());
}

function containsWholePhrase(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  let idx = haystack.indexOf(needle);
  while (idx >= 0) {
    const leftOk = idx === 0 || haystack.charCodeAt(idx - 1) === 32;
    const end = idx + needle.length;
    const rightOk = end === haystack.length || haystack.charCodeAt(end) === 32;
    if (leftOk && rightOk) {
      return true;
    }
    idx = haystack.indexOf(needle, idx + 1);
  }
  return false;
}

/**
 * Pure OCR currency matcher for PoE2 Currency Exchange tooltip / list captures.
 * Cleans OCR noise, checks exact / whole-phrase substring / bounded fuzzy matches,
 * and prioritizes the longest matching name so `"Greater Orb of Augmentation"` and
 * `"Perfect Orb of Augmentation"` are never confused with `"Orb of Augmentation"`.
 */
export function matchCurrencyFromOcrText(
  ocrText: string,
  catalogInput:
    | Record<string, ExchangeCatalogEntry>
    | readonly ExchangeCandidateItem[]
    | CurrencyRatesSnapshot,
  staticData?: TradeStaticCategory[],
): CurrencyOcrMatchResult | null {
  if (!ocrText || !ocrText.trim()) {
    return null;
  }

  let candidates: ExchangeCandidateItem[];
  if (Array.isArray(catalogInput)) {
    candidates = [...catalogInput];
  } else if ('ratesInExalted' in catalogInput) {
    candidates = collectExchangeCandidates(catalogInput as CurrencyRatesSnapshot, staticData);
  } else {
    const seen = new Set<string>();
    candidates = [];
    for (const entry of Object.values(catalogInput as Record<string, ExchangeCatalogEntry>)) {
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      candidates.push({
        id: entry.id,
        name: entry.name,
        category: entry.category,
        valueInExalted: entry.valueInExalted,
        ...(entry.icon ? { icon: entry.icon } : {}),
      });
    }
  }

  if (candidates.length === 0) {
    return null;
  }

  const rawSplitLines = ocrText
    .split(/\r?\n+/)
    .map((l) => cleanExchangeOcrText(l))
    .filter((l) => l.length >= 3);

  const combinedText = cleanExchangeOcrText(ocrText);
  const candidateLines: string[] = [];
  const seenLines = new Set<string>();
  const pushLine = (line: string) => {
    const trimmed = line.trim();
    if (trimmed.length < 3 || seenLines.has(trimmed)) return;
    seenLines.add(trimmed);
    candidateLines.push(trimmed);
  };

  if (combinedText) {
    pushLine(combinedText);
  }
  for (let i = 0; i < rawSplitLines.length; i++) {
    const l1 = rawSplitLines[i]!;
    pushLine(l1);
    if (i + 1 < rawSplitLines.length) {
      pushLine(`${l1} ${rawSplitLines[i + 1]!}`);
      if (i + 2 < rawSplitLines.length) {
        pushLine(`${l1} ${rawSplitLines[i + 1]!} ${rawSplitLines[i + 2]!}`);
      }
    }
  }

  if (candidateLines.length === 0) {
    return null;
  }

  const normalizedLines = candidateLines.map((raw) => ({
    raw,
    norm: normalizeCurrencyMatchText(raw),
    clean: cleanOcrConfusions(raw),
    tokens: normalizeCurrencyMatchText(raw).split(' ').filter(Boolean),
    cleanTokens: cleanOcrConfusions(raw).split(' ').filter(Boolean),
  }));

  const normalizedCandidates = candidates
    .map((item) => ({
      item,
      norm: normalizeCurrencyMatchText(item.name),
      clean: cleanOcrConfusions(item.name),
    }))
    .filter((c) => c.norm.length >= 4);

  // Pass 1: exact line match (longest name wins, earlier line breaks ties)
  let bestExact: { result: CurrencyOcrMatchResult; length: number; lineIdx: number } | null = null;
  for (const cand of normalizedCandidates) {
    for (let li = 0; li < normalizedLines.length; li++) {
      const line = normalizedLines[li]!;
      if (line.norm === cand.norm || line.clean === cand.clean) {
        const isBetter =
          !bestExact ||
          cand.norm.length > bestExact.length ||
          (cand.norm.length === bestExact.length && li < bestExact.lineIdx);
        if (isBetter) {
          bestExact = {
            length: cand.norm.length,
            lineIdx: li,
            result: {
              id: cand.item.id,
              name: cand.item.name,
              category: cand.item.category,
              confidence: line.norm === cand.norm ? 1.0 : 0.96,
              matchKind: 'exact',
              matchedLine: line.raw,
            },
          };
        }
      }
    }
  }
  if (bestExact) {
    return bestExact.result;
  }

  // Pass 2: whole-phrase substring match inside any line (strictly longest match wins!)
  let bestSub: { result: CurrencyOcrMatchResult; length: number; lineIdx: number } | null = null;
  for (const cand of normalizedCandidates) {
    for (let li = 0; li < normalizedLines.length; li++) {
      const line = normalizedLines[li]!;
      const exactHit = containsWholePhrase(line.norm, cand.norm);
      const cleanHit = !exactHit && containsWholePhrase(line.clean, cand.clean);
      if (exactHit || cleanHit) {
        const isBetter =
          !bestSub ||
          cand.norm.length > bestSub.length ||
          (cand.norm.length === bestSub.length && li < bestSub.lineIdx);
        if (isBetter) {
          bestSub = {
            length: cand.norm.length,
            lineIdx: li,
            result: {
              id: cand.item.id,
              name: cand.item.name,
              category: cand.item.category,
              confidence: exactHit ? 0.92 : 0.88,
              matchKind: 'substring',
              matchedLine: line.raw,
            },
          };
        }
      }
    }
  }
  if (bestSub) {
    return bestSub.result;
  }

  // Pass 3: light fuzzy sliding-window match against lines (bounded Levenshtein distance)
  let bestFuzzy: {
    result: CurrencyOcrMatchResult;
    score: number;
    length: number;
    lineIdx: number;
  } | null = null;

  for (const cand of normalizedCandidates) {
    const candTokens = cand.clean.split(' ').filter(Boolean);
    const k = candTokens.length;
    if (k === 0) continue;
    const maxDist =
      cand.clean.length >= 24 ? 3 : cand.clean.length >= 16 ? 2 : cand.clean.length >= 7 ? 1 : 0;
    if (maxDist === 0) continue;

    for (let li = 0; li < normalizedLines.length; li++) {
      const line = normalizedLines[li]!;
      if (line.cleanTokens.length < k) continue;

      for (let start = 0; start <= line.cleanTokens.length - k; start++) {
        const windowStr = line.cleanTokens.slice(start, start + k).join(' ');
        if (Math.abs(windowStr.length - cand.clean.length) > maxDist) {
          continue;
        }
        const dist = levenshteinDistance(windowStr, cand.clean);
        if (dist > maxDist) continue;
        const sim = 1 - dist / Math.max(windowStr.length, cand.clean.length);
        if (sim < 0.82) continue;

        // Avoid matching a base name when a modifier word ("greater"/"perfect"/"lesser") directly precedes the window
        const prevToken = start > 0 ? line.cleanTokens[start - 1] : undefined;
        const hasUnmatchedTierPrefix =
          (prevToken === 'greater' || prevToken === 'perfect' || prevToken === 'lesser') &&
          candTokens[0] !== prevToken;
        if (hasUnmatchedTierPrefix) {
          continue;
        }

        const isBetter =
          !bestFuzzy ||
          sim > bestFuzzy.score + 0.02 ||
          (Math.abs(sim - bestFuzzy.score) <= 0.02 && cand.clean.length > bestFuzzy.length) ||
          (Math.abs(sim - bestFuzzy.score) <= 0.02 &&
            cand.clean.length === bestFuzzy.length &&
            li < bestFuzzy.lineIdx);

        if (isBetter) {
          bestFuzzy = {
            score: sim,
            length: cand.clean.length,
            lineIdx: li,
            result: {
              id: cand.item.id,
              name: cand.item.name,
              category: cand.item.category,
              confidence: Math.round(sim * 100) / 100,
              matchKind: 'fuzzy',
              matchedLine: line.raw,
            },
          };
        }
      }
    }
  }

  if (bestFuzzy) {
    return bestFuzzy.result;
  }

  // Pass 4: tolerant token-overlap match for multi-line OCR names with missing/corrupted short words
  // (e.g. `"Greater Orb Augmentation"` or `"Greater 0rb Augmentat1on"`). Requires matching tier modifiers.
  let bestOverlap: {
    result: CurrencyOcrMatchResult;
    score: number;
    length: number;
  } | null = null;

  for (const cand of normalizedCandidates) {
    if (cand.clean.length < 10) continue;
    const candTokens = cand.clean.split(' ').filter(Boolean);
    const candCore = candTokens.filter((tok) => !OVERLAP_STOPWORDS.has(tok));
    if (candCore.length < 2) continue;
    const candTiers = extractTierModifiers(candCore);

    for (const line of normalizedLines) {
      const lineCore = line.cleanTokens.filter((tok) => !OVERLAP_STOPWORDS.has(tok));
      if (lineCore.length < 2) continue;
      const lineTiers = extractTierModifiers(lineCore);
      if (!sameTierModifiers(candTiers, lineTiers)) continue;

      let matchedCount = 0;
      const usedLine = new Set<number>();
      for (const ct of candCore) {
        for (let j = 0; j < lineCore.length; j++) {
          if (usedLine.has(j)) continue;
          const lt = lineCore[j]!;
          const maxTokDist = ct.length >= 9 ? 2 : ct.length >= 5 ? 1 : 0;
          if (ct === lt || (maxTokDist > 0 && levenshteinDistance(ct, lt) <= maxTokDist)) {
            matchedCount++;
            usedLine.add(j);
            break;
          }
        }
      }

      const denom = Math.max(candCore.length, lineCore.length);
      const overlap = matchedCount / denom;
      if (overlap < 0.85 && !(candCore.length >= 3 && matchedCount === candCore.length && lineCore.length <= candCore.length + 1)) {
        continue;
      }
      const conf = Math.min(0.89, Math.round(overlap * 0.9 * 100) / 100);
      if (conf < 0.82) continue;

      const isBetter =
        !bestOverlap ||
        conf > bestOverlap.score + 0.01 ||
        (Math.abs(conf - bestOverlap.score) <= 0.01 && cand.clean.length > bestOverlap.length);
      if (isBetter) {
        bestOverlap = {
          score: conf,
          length: cand.clean.length,
          result: {
            id: cand.item.id,
            name: cand.item.name,
            category: cand.item.category,
            confidence: conf,
            matchKind: 'fuzzy',
            matchedLine: line.raw,
          },
        };
      }
    }
  }

  return bestOverlap ? bestOverlap.result : null;
}

function mergeHorizontalBands(rawLines: readonly OcrLineRect[]): OcrLineRect[] {
  const valid = rawLines
    .filter((l) => l.text.trim().length > 0)
    .map((l) => ({
      text: l.text.trim(),
      x: Number.isFinite(l.x) ? l.x : 0,
      y: Number.isFinite(l.y) ? l.y : 0,
      width: Number.isFinite(l.width) && l.width > 0 ? l.width : 0,
      height: Number.isFinite(l.height) && l.height > 0 ? l.height : 0,
    }))
    .sort((a, b) => a.y - b.y || a.x - b.x);

  const bands: OcrLineRect[] = [];
  const used = new Array<boolean>(valid.length).fill(false);

  for (let i = 0; i < valid.length; i++) {
    if (used[i]) continue;
    const seed = valid[i]!;
    const seedCy = seed.y + seed.height * 0.5;
    const group: OcrLineRect[] = [seed];
    used[i] = true;

    for (let j = i + 1; j < valid.length; j++) {
      if (used[j]) continue;
      const cand = valid[j]!;
      const candCy = cand.y + cand.height * 0.5;
      if (Math.abs(candCy - seedCy) <= 12) {
        group.push(cand);
        used[j] = true;
      }
    }

    group.sort((a, b) => a.x - b.x);

    // Split band into contiguous clusters wherever horizontal gap > 24px
    // so adjacent grid columns on the same row are never fused.
    let cur = { ...group[0]! };
    for (let k = 1; k < group.length; k++) {
      const next = group[k]!;
      const curRight = cur.x + cur.width;
      const gap = next.x - curRight;
      if (gap <= 24) {
        const nextRight = next.x + next.width;
        const minY = Math.min(cur.y, next.y);
        const maxY = Math.max(cur.y + cur.height, next.y + next.height);
        cur = {
          text: `${cur.text} ${next.text}`,
          x: Math.min(cur.x, next.x),
          y: minY,
          width: Math.max(curRight, nextRight) - Math.min(cur.x, next.x),
          height: maxY - minY,
        };
      } else {
        bands.push(cur);
        cur = { ...next };
      }
    }
    bands.push(cur);
  }

  return bands;
}

function isMostlyUppercaseLine(raw: string): boolean {
  const letters = raw.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, '');
  if (letters.length < 4) return false;
  let upper = 0;
  for (let i = 0; i < letters.length; i++) {
    const ch = letters.charAt(i);
    if (ch === ch.toUpperCase() && ch !== ch.toLowerCase()) {
      upper++;
    }
  }
  return upper / letters.length >= 0.72;
}

function resolveCatalogCandidates(
  catalogInput:
    | Record<string, ExchangeCatalogEntry>
    | readonly ExchangeCandidateItem[]
    | CurrencyRatesSnapshot,
  staticData?: TradeStaticCategory[],
): ExchangeCandidateItem[] {
  if (Array.isArray(catalogInput)) {
    return [...catalogInput];
  }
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

/**
 * Spatial-first OCR currency matcher for PoE2's 3-column `I WANT` Currency Exchange grid.
 *
 * - Pass 1 (`slot`): selects merged bands on the cursor's row (`|centerY - cursorRelY| <= 28px`)
 *   that horizontally cover `cursorRelX` OR start up to `75px` to the right (hovering the item icon).
 *   Ranks by geometric distance FIRST, then match quality & longest name.
 * - Pass 2 (`tooltip-above`): only when Pass 1 finds nothing, looks for an uppercase PoE2 tooltip title
 *   above the cursor (`centerY < cursorRelY`), closest vertically & horizontally centered around `cursorRelX`.
 */
export function matchCurrencyFromOcrLines(
  payload: CursorOcrPayload,
  catalogInput:
    | Record<string, ExchangeCatalogEntry>
    | readonly ExchangeCandidateItem[]
    | CurrencyRatesSnapshot,
  staticData?: TradeStaticCategory[],
): CurrencyOcrMatchResult | null {
  const candidates = resolveCatalogCandidates(catalogInput, staticData);
  if (candidates.length === 0) {
    return null;
  }

  const bands = mergeHorizontalBands(payload.lines);
  if (bands.length === 0) {
    return payload.rawText ? matchCurrencyFromOcrText(payload.rawText, candidates, staticData) : null;
  }

  const { cursorRelX, cursorRelY } = payload;

  // Pass 1: exact slot under cursor (row band + horizontal hit or icon offset <= 75px right)
  const slotMatches: Array<{
    result: CurrencyOcrMatchResult;
    distScore: number;
    kindRank: number;
    nameLen: number;
  }> = [];

  for (const band of bands) {
    const centerY = band.y + band.height * 0.5;
    const dy = Math.abs(centerY - cursorRelY);
    if (dy > 28) {
      continue;
    }

    const left = band.x;
    const right = band.x + band.width;
    const hitsHorizontally = cursorRelX >= left - 4 && cursorRelX <= right + 4;
    const iconLeftOfLabel = left >= cursorRelX && left - cursorRelX <= 75;
    if (!hitsHorizontally && !iconLeftOfLabel) {
      continue;
    }

    const match = matchCurrencyFromOcrText(band.text, candidates, staticData);
    if (!match) {
      continue;
    }

    const dx = hitsHorizontally ? 0 : left - cursorRelX;
    const distScore = dy * 2.5 + dx;
    const kindRank = match.matchKind === 'exact' ? 3 : match.matchKind === 'substring' ? 2 : 1;

    slotMatches.push({
      result: { ...match, spatialPass: 'slot' },
      distScore,
      kindRank,
      nameLen: match.name.length,
    });
  }

  if (slotMatches.length > 0) {
    slotMatches.sort((a, b) => {
      if (Math.abs(a.distScore - b.distScore) > 4) {
        return a.distScore - b.distScore;
      }
      if (a.kindRank !== b.kindRank) {
        return b.kindRank - a.kindRank;
      }
      return b.nameLen - a.nameLen;
    });
    return slotMatches[0]!.result;
  }

  // Pass 2: fallback to uppercase PoE2 tooltip title strictly above the cursor
  const tooltipMatches: Array<{
    result: CurrencyOcrMatchResult;
    score: number;
    nameLen: number;
  }> = [];

  for (const band of bands) {
    const centerY = band.y + band.height * 0.5;
    if (centerY >= cursorRelY) {
      continue;
    }
    if (!isMostlyUppercaseLine(band.text)) {
      continue;
    }
    const match = matchCurrencyFromOcrText(band.text, candidates, staticData);
    if (!match) {
      continue;
    }
    const centerX = band.x + band.width * 0.5;
    const dy = cursorRelY - centerY;
    const dx = Math.abs(centerX - cursorRelX);
    tooltipMatches.push({
      result: { ...match, spatialPass: 'tooltip-above' },
      score: dy + dx * 0.35,
      nameLen: match.name.length,
    });
  }

  if (tooltipMatches.length > 0) {
    tooltipMatches.sort((a, b) => {
      if (Math.abs(a.score - b.score) > 6) {
        return a.score - b.score;
      }
      return b.nameLen - a.nameLen;
    });
    return tooltipMatches[0]!.result;
  }

  return null;
}

/**
 * Instant client-side search across the Exchange catalog for the quick lookup input.
 */
export function searchExchangeCatalog(
  query: string,
  rates: CurrencyRatesSnapshot,
  staticData?: TradeStaticCategory[],
  limit = 10,
): CurrencySearchEntry[] {
  const normQuery = normalizeCurrencyMatchText(query);
  const candidates = collectExchangeCandidates(rates, staticData);

  if (!normQuery) {
    return candidates
      .sort((a, b) => {
        const pa = PRIORITY_RANK_MAP.get(a.id);
        const pb = PRIORITY_RANK_MAP.get(b.id);
        if (pa !== undefined && pb !== undefined) return pa - pb;
        if (pa !== undefined) return -1;
        if (pb !== undefined) return 1;
        const va = a.volumePrimaryValue ?? 0;
        const vb = b.volumePrimaryValue ?? 0;
        if (va !== vb) return vb - va;
        return a.name.localeCompare(b.name);
      })
      .slice(0, limit);
  }

  const queryTokens = normQuery.split(' ').filter(Boolean);
  const scored: Array<{ entry: CurrencySearchEntry; score: number }> = [];

  for (const item of candidates) {
    const normName = normalizeCurrencyMatchText(item.name);
    if (!queryTokens.every((tok) => normName.includes(tok))) {
      continue;
    }

    const nameTokens = normName.split(' ').filter(Boolean);
    const allTokensPrefix = queryTokens.every((qt) => nameTokens.some((nt) => nt.startsWith(qt)));

    // Prioritize exact > name prefix > word-prefix > whole-phrase > partial substring
    let score = 100;
    if (normName === normQuery) score = 1000;
    else if (normName.startsWith(normQuery)) score = 500;
    else if (allTokensPrefix) score = 300;
    else if (containsWholePhrase(normName, normQuery)) score = 200;

    // On same match tier, keep core Currency Exchange orbs ahead of secondary items (Runes/Essences/Omens)
    if (item.category === 'Currency') {
      score += 80;
    }
    const pRank = PRIORITY_RANK_MAP.get(item.id);
    if (pRank !== undefined) {
      score += 25 - pRank * 1.5;
    }
    const volumeBoost = Math.min(12, Math.log10(1 + Math.max(0, item.volumePrimaryValue ?? 0)) * 2.5);
    scored.push({
      entry: item,
      score: score + volumeBoost - normName.length * 0.05,
    });
  }

  return scored
    .sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name))
    .slice(0, limit)
    .map((x) => x.entry);
}
