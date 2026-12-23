import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FALLBACK_RATES_IN_EXALTED,
  MAGIC_ONLY_AFFIX_CATEGORIES,
  StatMatcher,
  buildTradeQuery,
  collectExchangeCandidates,
  parsePoE2Item,
  rankItemMods,
  type CurrencyRatesSnapshot,
  type TradeItemCategory,
  type TradeStatCategory,
  type TradeStaticCategory,
} from '../../src/index.js';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(THIS_DIR, '../../../..');
const FIXTURE_DIR = resolve(REPO_ROOT, 'fixtures/regression/clipboard');

interface ClipboardFixtureExpected {
  category?: string;
  rarity?: string;
  name?: string;
  typeLine?: string;
  mode?: 'trade-search' | 'direct-currency';
  tradeCategory?: string;
  tradeName?: string;
  tradeType?: string;
  directCurrencyId?: string;
  states?: Record<string, boolean>;
  affixCounts?: {
    prefixes?: number;
    suffixes?: number;
    maxPrefixes?: number;
    maxSuffixes?: number;
    emptyPrefixes?: number;
    emptySuffixes?: number;
  };
  requiredFilterIds?: string[];
  forbiddenFilterIds?: string[];
}

function loadCachedArray<T>(relPath: string): T[] | null {
  const fullPath = resolve(REPO_ROOT, relPath);
  if (!existsSync(fullPath)) return null;
  try {
    const parsed = JSON.parse(readFileSync(fullPath, 'utf8')) as {
      data?: T[];
      result?: T[];
    };
    return parsed.data ?? parsed.result ?? null;
  } catch {
    return null;
  }
}

function loadStats(): TradeStatCategory[] {
  const cached = loadCachedArray<TradeStatCategory>('.cache/trade2-data-stats.json');
  if (cached && cached.length > 0) return cached;
  return [
    {
      id: 'explicit',
      label: 'Explicit',
      entries: [
        { id: 'explicit.stat_1509134228', text: '#% increased Physical Damage', type: 'explicit' },
        { id: 'explicit.stat_3032590688', text: 'Adds # to # Physical Damage to Attacks', type: 'explicit' },
        { id: 'explicit.stat_1940865751', text: 'Adds # to # Physical Damage', type: 'explicit' },
        { id: 'explicit.stat_1754445556', text: 'Adds # to # Lightning Damage to Attacks', type: 'explicit' },
        { id: 'explicit.stat_210067635', text: '#% increased Attack Speed (Local)', type: 'explicit' },
        { id: 'explicit.stat_681332047', text: '#% increased Attack Speed', type: 'explicit' },
        { id: 'explicit.stat_3885405204', text: 'Bow Attacks fire # additional Arrows', type: 'explicit' },
        { id: 'explicit.stat_3299347043', text: '+# to maximum Life', type: 'explicit' },
        { id: 'explicit.stat_1050105434', text: '+# to maximum Mana', type: 'explicit' },
        { id: 'explicit.stat_3695891184', text: 'Gain # Life per Enemy Killed', type: 'explicit' },
        { id: 'explicit.stat_3372524247', text: '+#% to Fire Resistance', type: 'explicit' },
        { id: 'explicit.stat_4220027924', text: '+#% to Cold Resistance', type: 'explicit' },
        { id: 'explicit.stat_1671376347', text: '+#% to Lightning Resistance', type: 'explicit' },
        { id: 'explicit.stat_1241625305', text: '#% increased Damage with Bow Skills', type: 'explicit' },
        { id: 'explicit.stat_2369960685', text: '#% increased Projectile Speed', type: 'explicit' },
        { id: 'explicit.stat_3291658075', text: '#% increased Cold Damage', type: 'explicit' },
        { id: 'explicit.stat_3556824919', text: '#% increased Critical Damage Bonus', type: 'explicit' },
        { id: 'explicit.stat_700317374', text: '#% increased Amount Recovered', type: 'explicit' },
        { id: 'explicit.stat_3196823591', text: '#% increased Charges gained', type: 'explicit' },
        { id: 'explicit.stat_1120862500', text: 'Recover # Mana when Used', type: 'explicit' },
        { id: 'explicit.stat_1366840608', text: '#% increased maximum Charges', type: 'explicit' },
        { id: 'explicit.stat_124859000', text: '#% increased Evasion Rating', type: 'explicit' },
        { id: 'explicit.stat_1776411443', text: 'Monsters deal #% of Damage as Extra Lightning', type: 'explicit' },
      ],
    },
    {
      id: 'implicit',
      label: 'Implicit',
      entries: [
        { id: 'implicit.stat_3885405204', text: 'Bow Attacks fire # additional Arrows', type: 'implicit' },
        { id: 'implicit.stat_4220027924', text: '+#% to Cold Resistance', type: 'implicit' },
        { id: 'implicit.stat_3032590688', text: 'Adds # to # Physical Damage to Attacks', type: 'implicit' },
        { id: 'implicit.stat_charm_slow', text: 'Used when you are affected by a Slow', type: 'implicit' },
      ],
    },
    {
      id: 'enchant',
      label: 'Enchant',
      entries: [
        { id: 'enchant.stat_1715784068', text: 'Players in Area are #% Delirious', type: 'enchant' },
      ],
    },
    {
      id: 'sanctum',
      label: 'Sanctum',
      entries: [
        { id: 'sanctum.stat_3096543632', text: '#% to Maximum Honour Resistance', type: 'sanctum' },
        { id: 'sanctum.stat_2287831219', text: '#% to Honour Resistance', type: 'sanctum' },
        { id: 'sanctum.stat_3970123360', text: '#% increased maximum Honour', type: 'sanctum' },
      ],
    },
  ];
}

function loadItems(): TradeItemCategory[] {
  const cached = loadCachedArray<TradeItemCategory>('.cache/trade2-data-items.json');
  if (cached && cached.length > 0) return cached;
  return [
    {
      id: 'flask',
      label: 'Flasks',
      entries: [
        { type: 'Ultimate Life Flask', text: 'Ultimate Life Flask' },
        { type: 'Silver Charm', text: 'Silver Charm' },
      ],
    },
    {
      id: 'sanctum',
      label: 'Relics',
      entries: [
        { type: 'Urn Relic', text: 'Urn Relic' },
        { type: 'Seal Relic', text: 'Seal Relic' },
      ],
    },
  ];
}

function loadStaticData(): TradeStaticCategory[] {
  const cached = loadCachedArray<TradeStaticCategory>('.cache/trade2-data-static.json');
  if (cached && cached.length > 0) return cached;
  return [
    {
      id: 'Currency',
      label: 'Currency',
      entries: [
        { id: 'greater-orb-of-transmutation', text: 'Greater Orb of Transmutation' },
        { id: 'perfect-orb-of-transmutation', text: 'Perfect Orb of Transmutation' },
        { id: 'greater-orb-of-augmentation', text: 'Greater Orb of Augmentation' },
        { id: 'perfect-orb-of-augmentation', text: 'Perfect Orb of Augmentation' },
        { id: 'greater-chaos-orb', text: 'Greater Chaos Orb' },
        { id: 'perfect-chaos-orb', text: 'Perfect Chaos Orb' },
        { id: 'greater-regal-orb', text: 'Greater Regal Orb' },
        { id: 'perfect-regal-orb', text: 'Perfect Regal Orb' },
        { id: 'greater-exalted-orb', text: 'Greater Exalted Orb' },
        { id: 'perfect-exalted-orb', text: 'Perfect Exalted Orb' },
        { id: 'greater-jewellers-orb', text: "Greater Jeweller's Orb" },
        { id: 'perfect-jewellers-orb', text: "Perfect Jeweller's Orb" },
      ],
    },
  ];
}

/**
 * Recursively asserts that no number in an object graph is NaN or Infinity.
 */
function assertNoNonFiniteNumbers(value: unknown, path = 'root'): void {
  if (typeof value === 'number') {
    expect(Number.isFinite(value), `Non-finite number (${value}) at ${path}`).toBe(true);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry, idx) => assertNoNonFiniteNumbers(entry, `${path}[${idx}]`));
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      assertNoNonFiniteNumbers(entry, `${path}.${key}`);
    }
  }
}

/**
 * Asserts that serialized JSON never contains the literal string "undefined", "NaN", or "Infinity"
 * as a value token.
 */
function assertCleanSerializedJson(value: unknown, label: string): void {
  const json = JSON.stringify(value);
  expect(json, `${label} failed to serialize`).toBeTruthy();
  expect(json, `${label} contains serialized undefined`).not.toContain(':undefined');
  expect(json, `${label} contains literal NaN`).not.toMatch(/[:,\[]NaN[,\]}]/);
  expect(json, `${label} contains literal Infinity`).not.toMatch(/[:,\[]-?Infinity[,\]}]/);
}

/**
 * Extract top-level translation keys from a flat TS object dictionary file
 * (`apps/overlay/src/i18n/en.ts` / `fr.ts`) without requiring DOM/React imports.
 */
function extractTranslationKeys(filePath: string): Set<string> {
  const content = readFileSync(filePath, 'utf8');
  const keys = new Set<string>();
  const keyRegex = /^\s*'([a-zA-Z0-9._-]+)'\s*:/gm;
  let match: RegExpExecArray | null;
  while ((match = keyRegex.exec(content)) !== null) {
    if (match[1]) keys.add(match[1]);
  }
  return keys;
}

const stats = loadStats();
const tradeItems = loadItems();
const staticData = loadStaticData();
const matcher = new StatMatcher(stats);

const fixtureNames = readdirSync(FIXTURE_DIR)
  .filter((name) => name.endsWith('.txt'))
  .map((name) => name.replace(/\.txt$/, ''))
  .sort();

describe('Golden clipboard regression suite & universal invariants', () => {
  it('contains at least 10 golden clipboard fixtures', () => {
    expect(fixtureNames.length).toBeGreaterThanOrEqual(10);
  });

  it('maintains complete EN/FR i18n key parity', () => {
    const enPath = resolve(REPO_ROOT, 'apps/overlay/src/i18n/en.ts');
    const frPath = resolve(REPO_ROOT, 'apps/overlay/src/i18n/fr.ts');
    const enKeys = extractTranslationKeys(enPath);
    const frKeys = extractTranslationKeys(frPath);
    expect(enKeys.size).toBeGreaterThan(50);

    const missingInFr = [...enKeys].filter((k) => !frKeys.has(k));
    const missingInEn = [...frKeys].filter((k) => !enKeys.has(k));
    expect(missingInFr, `Missing keys in fr.ts: ${missingInFr.join(', ')}`).toEqual([]);
    expect(missingInEn, `Missing keys in en.ts: ${missingInEn.join(', ')}`).toEqual([]);
  });

  it('includes all tiered (Greater/Perfect) currencies in the Live Offers catalog', () => {
    const ratesSnapshot: CurrencyRatesSnapshot = {
      ratesInExalted: { ...DEFAULT_FALLBACK_RATES_IN_EXALTED },
    };
    const candidates = collectExchangeCandidates(ratesSnapshot, staticData);
    const candidateIds = new Set(candidates.map((c) => c.id));
    const candidateNames = new Set(candidates.map((c) => c.name.toLowerCase()));

    const currencyCat = staticData.find((c) => c.id === 'Currency');
    const tieredEntries = (currencyCat?.entries ?? []).filter(
      (entry) => /^(Greater|Perfect)\s/i.test(entry.text),
    );
    expect(tieredEntries.length).toBeGreaterThanOrEqual(6);

    for (const entry of tieredEntries) {
      const normalizedId = entry.id.trim().toLowerCase();
      expect(
        candidateIds.has(normalizedId) || candidateNames.has(entry.text.trim().toLowerCase()),
        `Tiered currency missing from Live Offers catalog: ${entry.text} (${entry.id})`,
      ).toBe(true);
    }
  });

  for (const name of fixtureNames) {
    it(`passes pipeline & invariants for fixture "${name}"`, () => {
      const rawText = readFileSync(join(FIXTURE_DIR, `${name}.txt`), 'utf8');
      const expectedPath = join(FIXTURE_DIR, `${name}.expected.json`);
      expect(existsSync(expectedPath), `Missing expected file for ${name}`).toBe(true);
      const expected = JSON.parse(readFileSync(expectedPath, 'utf8')) as ClipboardFixtureExpected;

      // Full pipeline: parse -> rank -> buildTradeQuery
      const item = parsePoE2Item(rawText, matcher);
      const ranking = rankItemMods(item);
      const built = buildTradeQuery(item, ranking, {
        fuzzyPct: 0,
        tradeStats: stats,
        tradeItems,
      });

      // Universal invariant 1: zero NaN / Infinity / serialized undefined
      assertNoNonFiniteNumbers(item, `${name}.item`);
      assertNoNonFiniteNumbers(ranking, `${name}.ranking`);
      assertNoNonFiniteNumbers(built, `${name}.built`);
      assertCleanSerializedJson(item, `${name}.item`);
      assertCleanSerializedJson(ranking, `${name}.ranking`);
      assertCleanSerializedJson(built, `${name}.built`);

      // Universal invariant 2: Magic-only 1P/1S cap & zero empty announced on 2-explicit items
      const counts = item.affixCounts;
      if (MAGIC_ONLY_AFFIX_CATEGORIES.has(item.category) && item.rarity === 'Magic') {
        expect(counts.maxPrefixes).toBe(1);
        expect(counts.maxSuffixes).toBe(1);
        const explicitCount = item.mods.filter(
          (m) => m.section === 'explicit' || m.section === 'sanctum',
        ).length;
        if (explicitCount >= 2) {
          expect(counts.emptyPrefixes).toBe(0);
          expect(counts.emptySuffixes).toBe(0);
          expect(counts.emptyAffixes).toBe(0);
        }
      }

      // Universal invariant 3: prefixCount + emptyPrefixes <= maxPrefixes (idem suffixes)
      expect(counts.prefixes + counts.emptyPrefixes).toBeLessThanOrEqual(counts.maxPrefixes);
      expect(counts.suffixes + counts.emptySuffixes).toBeLessThanOrEqual(counts.maxSuffixes);

      // Universal invariant 4: valid filters (min <= max, no duplicate statId in and-groups)
      const statGroups = built.payload?.query.stats ?? [];
      for (const group of statGroups) {
        if (group.type === 'and') {
          const seenIds = new Set<string>();
          for (const f of group.filters) {
            expect(seenIds.has(f.id), `Duplicate statId ${f.id} in ${name}`).toBe(false);
            seenIds.add(f.id);
            if (f.value?.min !== undefined && f.value?.max !== undefined) {
              expect(
                f.value.min,
                `Invalid range min (${f.value.min}) > max (${f.value.max}) on ${f.id} in ${name}`,
              ).toBeLessThanOrEqual(f.value.max);
            }
          }
        }
      }
      const eqFilters = built.payload?.query.filters.equipment_filters?.filters;
      if (eqFilters) {
        for (const [key, val] of Object.entries(eqFilters)) {
          if (val?.min !== undefined && val?.max !== undefined) {
            expect(val.min, `Invalid equipment filter ${key} in ${name}`).toBeLessThanOrEqual(val.max);
          }
        }
      }
      const mapFilters = built.payload?.query.filters.map_filters?.filters;
      if (mapFilters) {
        for (const [key, val] of Object.entries(mapFilters)) {
          if (val && typeof val === 'object' && 'min' in val && 'max' in val) {
            if (val.min !== undefined && val.max !== undefined) {
              expect(val.min, `Invalid map filter ${key} in ${name}`).toBeLessThanOrEqual(val.max);
            }
          }
        }
      }

      // Golden expectations
      if (expected.category !== undefined) {
        expect(item.category).toBe(expected.category);
      }
      if (expected.rarity !== undefined) {
        expect(item.rarity).toBe(expected.rarity);
      }
      if (expected.name !== undefined) {
        expect(item.name).toBe(expected.name);
      }
      if (expected.typeLine !== undefined) {
        expect(item.typeLine).toBe(expected.typeLine);
      }
      if (expected.mode !== undefined) {
        expect(built.mode).toBe(expected.mode);
      }
      if (expected.tradeCategory !== undefined) {
        expect(built.payload?.query.filters.type_filters?.filters.category?.option).toBe(
          expected.tradeCategory,
        );
      }
      if (expected.tradeName !== undefined) {
        expect(built.payload?.query.name).toBe(expected.tradeName);
      }
      if (expected.tradeType !== undefined) {
        expect(built.payload?.query.type).toBe(expected.tradeType);
      }
      if (expected.directCurrencyId !== undefined) {
        const resolvedId = built.directCurrency?.knownCurrencyId;
        if (resolvedId !== undefined) {
          expect(resolvedId).toBe(expected.directCurrencyId);
        }
      }
      if (expected.states) {
        for (const [stateKey, stateVal] of Object.entries(expected.states)) {
          expect((item.states as unknown as Record<string, boolean>)[stateKey]).toBe(stateVal);
        }
      }
      if (expected.affixCounts) {
        for (const [k, v] of Object.entries(expected.affixCounts)) {
          if (v !== undefined) {
            expect((counts as unknown as Record<string, number>)[k]).toBe(v);
          }
        }
      }
      const appliedIds = new Set(built.appliedFilters.map((f) => f.id));
      for (const reqId of expected.requiredFilterIds ?? []) {
        expect(appliedIds.has(reqId), `Expected filter ${reqId} missing in ${name}`).toBe(true);
      }
      for (const forbId of expected.forbiddenFilterIds ?? []) {
        expect(appliedIds.has(forbId), `Forbidden filter ${forbId} present in ${name}`).toBe(false);
      }
    });
  }
});
