import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  StatMatcher,
  buildTradeQuery,
  parsePoE2Item,
  rankItemMods,
  type TradeItemCategory,
  type TradeStatCategory,
} from '../packages/core/src/index.js';

const rawName = process.argv[2]?.trim();
if (!rawName) {
  console.error('Usage: npm run fixture:add -- <name>');
  process.exit(1);
}

const safeName = rawName.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
if (!safeName) {
  console.error(`Invalid fixture name: "${rawName}"`);
  process.exit(1);
}

function readWindowsClipboard(): string {
  try {
    return execFileSync(
      'powershell',
      ['-NoProfile', '-Command', '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Get-Clipboard -Raw'],
      { encoding: 'utf8' },
    );
  } catch (err) {
    console.error('Failed to read Windows clipboard:', err);
    process.exit(1);
  }
}

const clipboardText = readWindowsClipboard().replace(/\r\n/g, '\n').trim();
if (!clipboardText) {
  console.error('Clipboard is empty. Copy an item in PoE2 (Ctrl+Alt+C or Ctrl+C) first.');
  process.exit(1);
}

const outDir = resolve(process.cwd(), 'fixtures/regression/clipboard');
mkdirSync(outDir, { recursive: true });

const txtPath = resolve(outDir, `${safeName}.txt`);
const expectedPath = resolve(outDir, `${safeName}.expected.json`);

writeFileSync(txtPath, `${clipboardText}\n`, 'utf8');

function loadCached<T>(relPath: string): T[] {
  const fullPath = resolve(process.cwd(), relPath);
  if (!existsSync(fullPath)) return [];
  try {
    const parsed = JSON.parse(readFileSync(fullPath, 'utf8')) as { data?: T[]; result?: T[] };
    return parsed.data ?? parsed.result ?? [];
  } catch {
    return [];
  }
}

const stats = loadCached<TradeStatCategory>('.cache/trade2-data-stats.json');
const tradeItems = loadCached<TradeItemCategory>('.cache/trade2-data-items.json');
const matcher = new StatMatcher(stats);

try {
  const item = parsePoE2Item(clipboardText, matcher);
  const ranking = rankItemMods(item);
  const built = buildTradeQuery(item, ranking, {
    fuzzyPct: 0,
    tradeStats: stats,
    tradeItems,
  });

  const draft: Record<string, unknown> = {
    category: item.category,
    rarity: item.rarity,
    ...(item.name ? { name: item.name } : {}),
    typeLine: item.typeLine,
    mode: built.mode,
    ...(built.payload?.query.filters.type_filters?.filters.category?.option
      ? { tradeCategory: built.payload.query.filters.type_filters.filters.category.option }
      : {}),
    ...(built.payload?.query.type ? { tradeType: built.payload.query.type } : {}),
    ...(built.directCurrency?.knownCurrencyId
      ? { directCurrencyId: built.directCurrency.knownCurrencyId }
      : {}),
    affixCounts: {
      prefixes: item.affixCounts.prefixes,
      suffixes: item.affixCounts.suffixes,
      maxPrefixes: item.affixCounts.maxPrefixes,
      maxSuffixes: item.affixCounts.maxSuffixes,
      emptyPrefixes: item.affixCounts.emptyPrefixes,
      emptySuffixes: item.affixCounts.emptySuffixes,
    },
    ...(built.appliedFilters.length > 0
      ? { requiredFilterIds: built.appliedFilters.slice(0, 3).map((f) => f.id) }
      : {}),
  };

  if (item.states.corrupted || item.states.fractured || item.states.desecrated || item.states.mirrored) {
    draft['states'] = {
      ...(item.states.corrupted ? { corrupted: true } : {}),
      ...(item.states.fractured ? { fractured: true } : {}),
      ...(item.states.desecrated ? { desecrated: true } : {}),
      ...(item.states.mirrored ? { mirrored: true } : {}),
    };
  }

  writeFileSync(expectedPath, `${JSON.stringify(draft, null, 2)}\n`, 'utf8');
  console.log(`Created fixture "${safeName}":`);
  console.log(`  - ${txtPath}`);
  console.log(`  - ${expectedPath}`);
  console.log('Review the draft expected JSON, then run: npm run test:regression');
} catch (err) {
  const draft = {
    _parseError: err instanceof Error ? err.message : String(err),
  };
  writeFileSync(expectedPath, `${JSON.stringify(draft, null, 2)}\n`, 'utf8');
  console.warn(`Saved raw text to ${txtPath}, but parsing failed:`, err);
  process.exit(1);
}
