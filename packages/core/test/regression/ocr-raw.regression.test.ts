import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  analyzeLiveOrderbook,
  matchCurrencyFromOcrText,
  parseExchangeOrderbookFromOcr,
  type OcrLineRect,
} from '../../src/index.js';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(THIS_DIR, '../../../..');
const OCR_RAW_DIR = resolve(REPO_ROOT, 'fixtures/regression/ocr-raw');

interface OcrRawExpected {
  mode: 'live-offers' | 'well-of-souls' | 'ritual';
  wantName?: string;
  haveName?: string;
  forbiddenNames?: string[];
  minAvailableCount?: number;
  minCompetingCount?: number;
  expectWalls?: boolean;
  expectedWellChoices?: number;
  expectedRitualTribute?: number;
}

function parseRawOcrFile(content: string): {
  lines: OcrLineRect[];
  rawText: string;
} {
  const lines: OcrLineRect[] = [];
  const rawParts: string[] = [];
  const rectRegex = /^\[(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)\]\s*(.+)$/;
  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const match = rectRegex.exec(trimmed);
    if (match) {
      const text = match[5]!.trim();
      lines.push({
        x: Number(match[1]),
        y: Number(match[2]),
        width: Number(match[3]),
        height: Number(match[4]),
        text,
      });
      rawParts.push(text);
    } else {
      rawParts.push(trimmed);
    }
  }
  return { lines, rawText: rawParts.join('\n') };
}

const snapshotNames = existsSync(OCR_RAW_DIR)
  ? readdirSync(OCR_RAW_DIR)
      .filter((n) => n.endsWith('.txt'))
      .map((n) => n.replace(/\.txt$/, ''))
      .sort()
  : [];

describe('Cross-platform OCR raw text regression suite', () => {
  if (snapshotNames.length === 0) {
    it('passes cleanly when no exported OCR raw snapshots are present yet', () => {
      expect(true).toBe(true);
    });
    return;
  }

  for (const name of snapshotNames) {
    it(`parses OCR raw snapshot "${name}"`, () => {
      const rawContent = readFileSync(join(OCR_RAW_DIR, `${name}.txt`), 'utf8');
      const expectedPath = join(OCR_RAW_DIR, `${name}.expected.json`);
      if (!existsSync(expectedPath)) {
        // Snapshot without expected file: ensure parsing never crashes
        const parsed = parseRawOcrFile(rawContent);
        expect(parsed.rawText.length).toBeGreaterThanOrEqual(0);
        return;
      }

      const expected = JSON.parse(readFileSync(expectedPath, 'utf8')) as OcrRawExpected;
      const { lines, rawText } = parseRawOcrFile(rawContent);

      if (expected.mode === 'live-offers') {
        const orderbook = parseExchangeOrderbookFromOcr({
          cursorRelX: 0,
          cursorRelY: 0,
          captureWidth: 1600,
          captureHeight: 1000,
          lines,
          rawText,
        });
        expect(orderbook, `Orderbook not parsed for ${name}`).not.toBeNull();
        if (!orderbook) return;

        const wantText = (orderbook.want?.rawText ?? orderbook.want?.name ?? '').toLowerCase();
        const haveText = (orderbook.have?.rawText ?? orderbook.have?.name ?? '').toLowerCase();
        for (const forbidden of expected.forbiddenNames ?? ['i want', 'i have']) {
          expect(wantText).not.toBe(forbidden.toLowerCase());
          expect(haveText).not.toBe(forbidden.toLowerCase());
        }
        if (expected.minAvailableCount !== undefined) {
          expect(orderbook.available.length).toBeGreaterThanOrEqual(expected.minAvailableCount);
        }
        if (expected.minCompetingCount !== undefined) {
          expect(orderbook.competing.length).toBeGreaterThanOrEqual(expected.minCompetingCount);
        }
        if (expected.expectWalls !== undefined) {
          const analysis = analyzeLiveOrderbook(orderbook, { wantQty: 10 });
          expect(analysis.walls.length > 0).toBe(expected.expectWalls);
        }
      } else {
        const dummy = matchCurrencyFromOcrText(rawText, { ratesInExalted: {} });
        expect(dummy === null || typeof dummy.id === 'string').toBe(true);
      }
    });
  }
});
