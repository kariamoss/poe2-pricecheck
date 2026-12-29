import type { RuneshapeMergeResult, RuneshapeParsedLine } from './types.js';

const HEADER_OR_CHROME_REGEX =
  /\b(runeshape|rune\s*shape|combinations?|combinaisons?|formes?\s+runiques?|scroll\s+to|confirm|close|cancel)\b/i;

const LEVEL_SUFFIX_REGEX =
  /\s*[[(]?\s*(?:level|lvl|niveau|niv\.?)\s*[:.]?\s*(\d{1,2})\s*[\])]?\s*$/i;

const QTY_PREFIX_REGEX =
  /^(\d+|[Il|!][0-9]*|[0-9]+[Oo]|[Oo][0-9]+)\s*[xX×]\s*(.+)$/;

function normalizeApostrophesAndSpaces(raw: string): string {
  return raw
    .replace(/[\u2018\u2019\u02BC`]/g, "'")
    .replace(/[\u00A0\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripEdgeNoise(raw: string): string {
  // Keep leading `|` or `!` when it represents OCR `1` in `|x Regal Orb` / `!x ...`
  const preserveQtyLead = /^[|!]\s*[xX×]/.test(raw);
  const leading = preserveQtyLead
    ? raw
    : raw.replace(/^[\s|•·\-—–:;,.*°<>«»"'`~[\]()]+/, '');
  return leading
    .replace(/[\s|•·\-—–:;,.*°<>«»"`~]+$/, '')
    .trim();
}

function decodeOcrQuantityToken(rawQty: string): number | null {
  const mapped = rawQty
    .replace(/[Il|!]/g, '1')
    .replace(/[Oo]/g, '0');
  if (!/^\d+$/.test(mapped)) {
    return null;
  }
  const value = Number.parseInt(mapped, 10);
  if (!Number.isFinite(value) || value < 1 || value > 9999) {
    return null;
  }
  return value;
}

function normalizeKeyPart(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\u2018\u2019'`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function buildRuneshapeDedupeKey(
  qty: number,
  baseName: string,
  level?: number,
): string {
  return `${qty}::${normalizeKeyPart(baseName)}::${level ?? ''}`;
}

export function cleanRuneshapeItemName(raw: string): {
  baseName: string;
  level?: number;
  itemName: string;
} | null {
  let cleaned = normalizeApostrophesAndSpaces(raw);
  // Strip trailing stray punctuation while preserving closing paren for `(Level 19)`
  cleaned = cleaned.replace(/[\s|•·\-—–:;,.°<>«»"`~]+$/, '').trim();
  if (!cleaned) {
    return null;
  }

  let level: number | undefined;
  const levelMatch = LEVEL_SUFFIX_REGEX.exec(cleaned);
  if (levelMatch?.[1]) {
    const parsedLevel = Number.parseInt(levelMatch[1], 10);
    if (Number.isFinite(parsedLevel) && parsedLevel >= 1 && parsedLevel <= 30) {
      level = parsedLevel;
      cleaned = cleaned.slice(0, levelMatch.index).trim();
    }
  }

  // Fix missing space before opening paren if any remained, and strip trailing dangling delimiters
  cleaned = cleaned.replace(/[\s([{]+$/, '').trim();
  const alphaCount = (cleaned.match(/[A-Za-z]/g) ?? []).length;
  if (alphaCount < 3) {
    return null;
  }

  const itemName = level !== undefined ? `${cleaned} (Level ${level})` : cleaned;
  if (level !== undefined) {
    return { baseName: cleaned, level, itemName };
  }
  return { baseName: cleaned, itemName };
}

/**
 * Parse a single Runeshape Combinations reward line into `{ qty, itemName, baseName, level, dedupeKey }`.
 * Tolerates common WinRT OCR mistakes (`lx`, `Ix`, `×`, curly apostrophes, missing spaces, edge noise).
 */
export function parseRuneshapeLine(rawLine: string): RuneshapeParsedLine | null {
  if (!rawLine || typeof rawLine !== 'string') {
    return null;
  }

  const stripped = stripEdgeNoise(normalizeApostrophesAndSpaces(rawLine));
  if (!stripped || stripped.length < 4) {
    return null;
  }

  if (HEADER_OR_CHROME_REGEX.test(stripped) && !QTY_PREFIX_REGEX.test(stripped)) {
    return null;
  }

  const match = QTY_PREFIX_REGEX.exec(stripped);
  if (!match?.[1] || !match[2]) {
    return null;
  }

  const qty = decodeOcrQuantityToken(match[1]);
  if (qty === null) {
    return null;
  }

  const parsedName = cleanRuneshapeItemName(match[2]);
  if (!parsedName) {
    return null;
  }

  if (HEADER_OR_CHROME_REGEX.test(parsedName.baseName)) {
    return null;
  }

  const result: RuneshapeParsedLine = {
    rawText: stripped,
    qty,
    itemName: parsedName.itemName,
    baseName: parsedName.baseName,
    dedupeKey: buildRuneshapeDedupeKey(qty, parsedName.baseName, parsedName.level),
  };
  if (parsedName.level !== undefined) {
    result.level = parsedName.level;
  }
  return result;
}

/**
 * Parse an ordered array of raw OCR lines from a Runeshape Combinations scan.
 * Skips headers, rune-glyph artifacts, and unparseable lines.
 */
export function parseRuneshapeLines(rawLines: readonly string[]): RuneshapeParsedLine[] {
  const parsed: RuneshapeParsedLine[] = [];
  for (const raw of rawLines) {
    const line = parseRuneshapeLine(raw);
    if (line) {
      parsed.push(line);
    }
  }
  return parsed;
}

/**
 * Merge a newly scanned Runeshape page into an existing list by deduplicating
 * the longest contiguous suffix/prefix overlap (e.g. rows 4-5 repeated at the top
 * of the next scrolled page), keeping continuous order without losing genuine
 * duplicate reward lines elsewhere in the book.
 */
export function mergeRuneshapeScans(
  existing: readonly RuneshapeParsedLine[],
  incoming: readonly RuneshapeParsedLine[],
): RuneshapeMergeResult {
  if (existing.length === 0) {
    return {
      lines: [...incoming],
      addedCount: incoming.length,
      overlapCount: 0,
    };
  }
  if (incoming.length === 0) {
    return {
      lines: [...existing],
      addedCount: 0,
      overlapCount: 0,
    };
  }

  const maxOverlap = Math.min(existing.length, incoming.length);
  let overlapCount = 0;

  for (let k = maxOverlap; k >= 1; k--) {
    let matches = true;
    const startIdx = existing.length - k;
    for (let i = 0; i < k; i++) {
      if (existing[startIdx + i]?.dedupeKey !== incoming[i]?.dedupeKey) {
        matches = false;
        break;
      }
    }
    if (matches) {
      overlapCount = k;
      break;
    }
  }

  const appended = incoming.slice(overlapCount);
  return {
    lines: [...existing, ...appended],
    addedCount: appended.length,
    overlapCount,
  };
}
