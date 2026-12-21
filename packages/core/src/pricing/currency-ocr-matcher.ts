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

/**
 * Collect deduplicated Exchange items from a `CurrencyRatesSnapshot` (catalog first,
 * falling back to `staticData` / `ratesInExalted`).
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
      for (const entry of cat.entries) {
        if (!entry.id || entry.id === 'sep' || !entry.text) continue;
        const id = entry.id.trim().toLowerCase();
        if (byId.has(id)) continue;
        const val = rates.ratesInExalted[id];
        if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
          const item: ExchangeCandidateItem = {
            id,
            name: entry.text.trim(),
            category: cat.id,
            valueInExalted: val,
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

  const rawLines = ocrText
    .split(/\r?\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 3);
  if (rawLines.length === 0) {
    return null;
  }

  const normalizedLines = rawLines.map((raw) => ({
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
    const maxDist = cand.clean.length >= 16 ? 2 : cand.clean.length >= 7 ? 1 : 0;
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

  return bestFuzzy ? bestFuzzy.result : null;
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
    let score = 1;
    if (normName === normQuery) score = 100;
    else if (normName.startsWith(normQuery)) score = 60;
    else if (containsWholePhrase(normName, normQuery)) score = 40;
    const pRank = PRIORITY_RANK_MAP.get(item.id);
    if (pRank !== undefined) score += 8 - pRank * 0.5;
    scored.push({
      entry: item,
      score: score - normName.length * 0.05 + Math.min(5, (item.volumePrimaryValue ?? 0) / 1000),
    });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.entry);
}
