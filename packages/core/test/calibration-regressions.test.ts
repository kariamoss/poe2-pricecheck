import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  StatMatcher,
  buildTradeQuery,
  estimatePrice,
  parsePoE2Item,
  rankItemMods,
  selectTopRanked,
  type CurrencyRatesSnapshot,
  type TradeListing,
  type TradeStatCategory,
} from '@poe2-pricecheck/core';

function loadTrade2Stats(): TradeStatCategory[] {
  const cachePath = resolve(process.cwd(), '.cache/trade2-data-stats.json');
  if (existsSync(cachePath)) {
    const parsed = JSON.parse(readFileSync(cachePath, 'utf8')) as { data: TradeStatCategory[] };
    return parsed.data;
  }

  return [
    {
      id: 'pseudo',
      entries: [
        { id: 'pseudo.pseudo_total_life', text: '+# total maximum Life', type: 'pseudo' },
        {
          id: 'pseudo.pseudo_total_elemental_resistance',
          text: '+#% total Elemental Resistance',
          type: 'pseudo',
        },
        {
          id: 'pseudo.pseudo_increased_movement_speed',
          text: '#% increased Movement Speed',
          type: 'pseudo',
        },
      ],
    },
    {
      id: 'explicit',
      entries: [
        { id: 'explicit.stat_1509134228', text: '#% increased Physical Damage', type: 'explicit' },
        { id: 'explicit.stat_1940865751', text: 'Adds # to # Physical Damage', type: 'explicit' },
        { id: 'explicit.stat_709508406', text: 'Adds # to # Fire Damage', type: 'explicit' },
        { id: 'explicit.stat_1037193709', text: 'Adds # to # Cold Damage', type: 'explicit' },
        { id: 'explicit.stat_3336890334', text: 'Adds # to # Lightning Damage', type: 'explicit' },
        { id: 'explicit.stat_210067635', text: '#% increased Attack Speed (Local)', type: 'explicit' },
        { id: 'explicit.stat_3032590688', text: 'Adds # to # Physical Damage to Attacks', type: 'explicit' },
        { id: 'explicit.stat_1754445556', text: 'Adds # to # Lightning damage to Attacks', type: 'explicit' },
        { id: 'explicit.stat_1050105434', text: '# to maximum Mana', type: 'explicit' },
        { id: 'explicit.stat_3695891184', text: 'Gain # Life per enemy killed', type: 'explicit' },
        { id: 'explicit.stat_3299347043', text: '# to maximum Life', type: 'explicit' },
        { id: 'explicit.stat_3372524247', text: '#% to Fire Resistance', type: 'explicit' },
        { id: 'explicit.stat_4220027924', text: '#% to Cold Resistance', type: 'explicit' },
        { id: 'explicit.stat_2250533757', text: '#% increased Movement Speed', type: 'explicit' },
        { id: 'explicit.stat_3484657501', text: '# to Armour (Local)', type: 'explicit' },
        { id: 'explicit.stat_3962278098', text: '#% increased Fire Damage', type: 'explicit' },
        { id: 'explicit.stat_328541901', text: '# to Intelligence', type: 'explicit' },
        { id: 'explicit.stat_1671376347', text: '#% to Lightning Resistance', type: 'explicit' },
      ],
    },
    {
      id: 'implicit',
      entries: [
        { id: 'implicit.stat_4220027924', text: '#% to Cold Resistance', type: 'implicit' },
      ],
    },
    {
      id: 'fractured',
      entries: [
        { id: 'fractured.stat_1509134228', text: '#% increased Physical Damage', type: 'fractured' },
        { id: 'fractured.stat_210067635', text: '#% increased Attack Speed (Local)', type: 'fractured' },
        { id: 'fractured.stat_3032590688', text: 'Adds # to # Physical Damage to Attacks', type: 'fractured' },
      ],
    },
  ];
}

const statMatcher = new StatMatcher(loadTrade2Stats());

const NOW_MS = Date.parse('2026-12-15T00:00:00Z');
const RATES: CurrencyRatesSnapshot = {
  league: 'Conquerors of Wraeclast',
  ratesInExalted: { exalted: 1, divine: 150, chaos: 6 },
  divineInExalted: 150,
  chaosInExalted: 6,
  divineInChaos: 25,
  fetchedAt: NOW_MS,
  source: 'cache',
};

function makeListing(id: string, amount: number, hoursAgo = 2): TradeListing {
  const indexedMs = NOW_MS - hoursAgo * 3_600_000;
  return {
    id,
    indexed: new Date(indexedMs).toISOString(),
    indexedMs,
    accountName: `acc_${id}#0001`,
    onlineStatus: 'securable',
    price: { type: '~b/o', amount, currency: 'exalted' },
  };
}

describe('Calibration Regressions (Real-world items & Trade2 filters)', () => {
  it('Real Case 1: Composite Bow iLvl 20 with fractured 72% Phys + flat phys + 9% AS filters PDPS without duplicates or false desecrated', () => {
    const rawCompositeBow = `Item Class: Bows
Rarity: Rare
Dusk Fletcher
Composite Bow
--------
Physical Damage: 35-62 (augmented)
Critical Hit Chance: 5.00%
Attacks per Second: 1.31 (augmented)
--------
Requires: Level 16, 40 Dex
--------
Item Level: 20
--------
{ Fractured Prefix Modifier "Cruel" (Tier: 6) — Damage, Physical, Attack }
72(65-84)% increased Physical Damage (fractured)
{ Prefix Modifier "Heavy" (Tier: 7) — Damage, Physical, Attack }
Adds 4(3-5) to 8(7-10) Physical Damage
{ Suffix Modifier "of Skill" (Tier: 6) — Attack, Speed }
9(8-10)% increased Attack Speed
--------
Fractured Item`;

    const item = parsePoE2Item(rawCompositeBow, statMatcher);
    expect(item.category).toBe('weapon.bow');
    expect(item.states.fractured).toBe(true);
    expect(item.states.desecrated).toBe(false);

    // Also verify Ctrl+Alt+C where decorator omits "Fractured" but line has "(fractured)"
    const altVariant = rawCompositeBow.replace(
      '{ Fractured Prefix Modifier "Cruel" (Tier: 6) — Damage, Physical, Attack }',
      '{ Prefix Modifier "Cruel" (Tier: 6) — Damage, Physical, Attack }',
    );
    const altItem = parsePoE2Item(altVariant, statMatcher);
    expect(altItem.states.fractured).toBe(true);
    expect(altItem.states.desecrated).toBe(false);
    expect(altItem.mods[0]?.section).toBe('fractured');

    const ranking = rankItemMods(item);

    // Fractured 72% Phys must feed PDPS propertyLinks & score
    const pdpsLink = ranking.pseudoEvaluation.propertyLinks.PDPS;
    expect(pdpsLink).toBeDefined();
    expect(pdpsLink!.sourceHashes).toContain('fractured.stat_1509134228');

    const selectedIds = ranking.selectedFilters.map((f) => f.id);
    expect(selectedIds).toContain('PDPS');
    expect(selectedIds).not.toContain('AttacksPerSecond');
    expect(ranking.rankedProperties.some((p) => p.property === 'AttacksPerSecond')).toBe(true);

    // Strictly zero duplicate local mods (neither fractured 72% Phys nor flat phys nor 9% AS)
    expect(selectedIds.some((id) => id.includes('stat_1509134228'))).toBe(false);
    expect(selectedIds.some((id) => id.includes('stat_1940865751'))).toBe(false);
    expect(selectedIds.some((id) => id.includes('stat_210067635'))).toBe(false);

    const built = buildTradeQuery(item, ranking);
    expect(built.mode).toBe('trade-search');
    const eq = built.payload!.query.filters.equipment_filters?.filters;
    expect(eq?.pdps?.min).toBeGreaterThan(0);
    expect(eq?.aps).toBeUndefined();

    // Default maxRequiredLevel enabled for leveling weapon (reqLvl 16 <= 45)
    expect(built.payload!.query.filters.req_filters?.filters.lvl).toEqual({ max: 16 });

    // No duplicate stat filters in `stats`
    const allStatFilterIds = (built.payload!.query.stats ?? []).flatMap((g) =>
      g.filters.map((f) => f.id),
    );
    expect(allStatFilterIds).toEqual([]);
  });

  it('Real Case 2: Shortbow iLvl 8 with fractured 10% AS + 2 flat elem promotes EDPS/DPS and avoids APS/AS duplicates', () => {
    const rawShortbow = `Item Class: Bows
Rarity: Rare
Woe Twine
Shortbow
--------
Physical Damage: 6-12
Elemental Damage: 8-15 (augmented), 3-21 (augmented)
Critical Hit Chance: 5.00%
Attacks per Second: 1.38 (augmented)
--------
Requires: Level 5, 16 Dex
--------
Item Level: 8
--------
{ Fractured Suffix Modifier "of Readiness" (Tier: 5) — Attack, Speed }
10(8-10)% increased Attack Speed (fractured)
{ Prefix Modifier "Heated" (Tier: 8) — Damage, Elemental, Fire, Attack }
Adds 8(6-9) to 15(12-16) Fire Damage
{ Prefix Modifier "Humming" (Tier: 8) — Damage, Elemental, Lightning, Attack }
Adds 3(1-4) to 21(18-24) Lightning Damage
--------
Fractured Item`;

    const item = parsePoE2Item(rawShortbow, statMatcher);
    expect(item.states.fractured).toBe(true);
    expect(item.states.desecrated).toBe(false);

    const ranking = rankItemMods(item);
    const selectedIds = ranking.selectedFilters.map((f) => f.id);

    // Must promote DPS or EDPS and NEVER retain AttacksPerSecond alone
    expect(selectedIds.some((id) => id === 'DPS' || id === 'EDPS')).toBe(true);
    expect(selectedIds).not.toEqual(['AttacksPerSecond']);

    // Strictly zero duplicate fractured AS or local elemental damage mods
    expect(selectedIds.some((id) => id.includes('stat_210067635'))).toBe(false);
    expect(selectedIds.some((id) => id.includes('stat_709508406'))).toBe(false);
    expect(selectedIds.some((id) => id.includes('stat_3336890334'))).toBe(false);

    const built = buildTradeQuery(item, ranking);
    const eq = built.payload!.query.filters.equipment_filters?.filters;
    expect(eq?.dps !== undefined || eq?.edps !== undefined).toBe(true);
    const allStatFilterIds = (built.payload!.query.stats ?? []).flatMap((g) =>
      g.filters.map((f) => f.id),
    );
    expect(allStatFilterIds.some((id) => id.includes('stat_210067635'))).toBe(false);
  });

  it('Real Case 3: Gloves iLvl 34 (tests_objets_reels/1.txt) never produce 0 filters or 93/100 Very High', () => {
    const rawGloves34 = readFileSync(resolve(process.cwd(), 'tests_objets_reels/1.txt'), 'utf8');
    const item = parsePoE2Item(rawGloves34, statMatcher);
    const ranking = rankItemMods(item);

    // Must NOT return 0 filters
    expect(ranking.selectedFilters.length).toBeGreaterThanOrEqual(1);

    const built = buildTradeQuery(item, ranking, { allowWeight2: false });
    const statApplied = built.appliedFilters.filter(
      (f) => f.kind === 'property' || f.kind === 'pseudo' || f.kind === 'mod',
    );
    expect(statApplied.length).toBeGreaterThanOrEqual(1);

    // Even with 15 tight, fresh listings and saturated 10000+ hits, confidence must be capped at <= 45 (Low)
    const tightListings = Array.from({ length: 15 }, (_, i) => makeListing(`g_${i}`, 2, 1));
    const estSaturated = estimatePrice(tightListings, RATES, {
      item,
      status: 'securable',
      totalHits: 10_000,
      ladderStep: 1,
      appliedFilters: built.appliedFilters,
      ranking,
      nowMs: NOW_MS,
    });
    expect(estSaturated.confidence.score).toBeLessThanOrEqual(45);
    expect(estSaturated.confidence.label).toBe('Low');
    expect(estSaturated.confidence.reasons.some((r) => r.includes('10000+'))).toBe(true);

    // Even with < 10000 hits and 1 glove filter, never >= 90 / Very High
    const estSmall = estimatePrice(tightListings, RATES, {
      item,
      status: 'securable',
      totalHits: 80,
      ladderStep: 1,
      appliedFilters: built.appliedFilters,
      ranking,
      nowMs: NOW_MS,
    });
    expect(estSmall.confidence.score).toBeLessThan(80);
    expect(estSmall.confidence.label).not.toBe('Very High');
  });

  it('enforces strict deduplication in selectTopRanked & QueryBuilder even with explicit duplicate candidates', () => {
    const rawBow = `Item Class: Bows
Rarity: Rare
Test Bow
Composite Bow
--------
Physical Damage: 50-100 (augmented)
Attacks per Second: 1.40 (augmented)
--------
Item Level: 70
--------
{ Fractured Prefix Modifier "Cruel" (Tier: 3) — Damage, Physical, Attack }
100(90-109)% increased Physical Damage (fractured)
{ Fractured Suffix Modifier "of Readiness" (Tier: 2) — Attack, Speed }
14(12-15)% increased Attack Speed (fractured)`;

    const item = parsePoE2Item(rawBow, statMatcher);
    const ranking = rankItemMods(item);

    // Force-select both properties and their fractured mods via overrides in QueryBuilder
    const built = buildTradeQuery(item, ranking, {
      overrides: [
        { id: 'PDPS', enabled: true },
        { id: 'AttacksPerSecond', enabled: true },
        { id: 'fractured.stat_1509134228', enabled: true },
        { id: 'fractured.stat_210067635', enabled: true },
      ],
    });
    const statIds = (built.payload!.query.stats ?? []).flatMap((g) => g.filters.map((f) => f.id));
    expect(statIds).toEqual([]);
    expect(built.payload!.query.filters.equipment_filters?.filters.pdps).toBeDefined();
    expect(built.payload!.query.filters.equipment_filters?.filters.aps).toBeDefined();

    // Direct selectTopRanked call with competing property and fractured mod
    const direct = selectTopRanked([
      {
        kind: 'mod',
        id: 'fractured.stat_210067635',
        label: '14% AS',
        section: 'fractured',
        score: 4.5,
        weightedSum: false,
        mod: item.mods[1]!,
      },
      {
        kind: 'property',
        id: 'AttacksPerSecond',
        label: 'AttacksPerSecond',
        value: 1.4,
        score: 4.5,
        weightedSum: false,
        sourceModIds: [item.mods[1]!.id],
      },
    ]);
    expect(direct.map((c) => c.id)).toEqual(['AttacksPerSecond']);
  });

  it('auto-promotes Movement Speed >= 15% on leveling boots and structural stats on leveling armour', () => {
    const rawBoots = `Item Class: Boots
Rarity: Rare
Swift Greaves
Rough Greaves
--------
Armour: 42 (augmented)
--------
Requires: Level 18, 25 Str
--------
Item Level: 22
--------
{ Prefix Modifier "Runner's" (Tier: 4) — Speed }
15(15-15)% increased Movement Speed
{ Prefix Modifier "Sturdy" (Tier: 7) — Defences }
+18(15-22) to Armour
{ Suffix Modifier "of the Salamander" (Tier: 7) — Elemental, Fire, Resistance }
+14(12-16)% to Fire Resistance
{ Suffix Modifier "of the Inuit" (Tier: 7) — Elemental, Cold, Resistance }
+15(12-16)% to Cold Resistance`;

    const boots = parsePoE2Item(rawBoots, statMatcher);
    const ranking = rankItemMods(boots);
    const ids = ranking.selectedFilters.map((f) => f.id);
    expect(ids).toContain('pseudo.pseudo_increased_movement_speed');
    expect(ids).toContain('pseudo.pseudo_total_elemental_resistance');

    // maxRequiredLevel off by default for armour, opt-in via option or UI override
    const defaultQuery = buildTradeQuery(boots, ranking);
    expect(defaultQuery.payload!.query.filters.req_filters).toBeUndefined();

    const optInQuery = buildTradeQuery(boots, ranking, { maxRequiredLevel: true });
    expect(optInQuery.payload!.query.filters.req_filters?.filters.lvl).toEqual({ max: 18 });
  });

  it('caps confidence realistically for 0-filter, 10000+ 1-filter, and single-mod Rare searches', () => {
    const rawRing = `Item Class: Rings
Rarity: Rare
Plain Band
Iron Ring
--------
Item Level: 40
--------
{ Prefix Modifier "Hale" (Tier: 6) — Life }
+30(25-34) to maximum Life`;

    const ring = parsePoE2Item(rawRing, statMatcher);
    const ranking = rankItemMods(ring);
    const tightListings = Array.from({ length: 15 }, (_, i) => makeListing(`r_${i}`, 5, 1));

    // 0 filters applied -> max 25 (Very Low)
    const zeroEst = estimatePrice(tightListings, RATES, {
      item: ring,
      totalHits: 10_000,
      appliedFilters: [],
      ranking,
      nowMs: NOW_MS,
      locale: 'fr',
    });
    expect(zeroEst.confidence.score).toBeLessThanOrEqual(25);
    expect(zeroEst.confidence.label).toBe('Very Low');
    expect(zeroEst.confidence.reasons).toContain(
      "Aucun filtre d'affixe/stat appliqué (recherche générique)",
    );

    // 1 filter + 10000+ hits -> max 45 (Low)
    const built1 = buildTradeQuery(ring, ranking);
    const oneHitOverflow = estimatePrice(tightListings, RATES, {
      item: ring,
      totalHits: 10_000,
      appliedFilters: built1.appliedFilters,
      ranking,
      nowMs: NOW_MS,
      locale: 'fr',
    });
    expect(oneHitOverflow.confidence.score).toBeLessThanOrEqual(45);
    expect(oneHitOverflow.confidence.label).toBe('Low');
    expect(oneHitOverflow.confidence.reasons).toContain(
      "Trop d'offres génériques (10000+, requête trop peu spécifique)",
    );

    // Rare weapon with 1 strong PDPS filter and < 10000 hits CAN reach Very High (>= 80)
    const rawBow = `Item Class: Bows
Rarity: Rare
Strong Bow
Composite Bow
--------
Physical Damage: 120-200 (augmented)
Attacks per Second: 1.30
--------
Item Level: 75
--------
{ Prefix Modifier "Merciless" (Tier: 1) — Damage, Physical, Attack }
175(170-179)% increased Physical Damage`;
    const bow = parsePoE2Item(rawBow, statMatcher);
    const bowRanking = rankItemMods(bow);
    const bowQuery = buildTradeQuery(bow, bowRanking);
    const bowEst = estimatePrice(tightListings, RATES, {
      item: bow,
      totalHits: 35,
      appliedFilters: bowQuery.appliedFilters,
      ranking: bowRanking,
      nowMs: NOW_MS,
    });
    expect(bowEst.confidence.score).toBeGreaterThanOrEqual(80);
    expect(bowEst.confidence.label).toBe('Very High');
  });

  it('Real Case 4: Skull Knuckle (Sapphire Ring iLvl 20, fractured flat phys, 13% Fire, +9 Int, +9% Light Res) prevents spell promo, jewelry tier inflation, and pseudo/mod duplicates', () => {
    const rawSkullKnuckle = `Item Class: Rings
Rarity: Rare
Skull Knuckle
Sapphire Ring
--------
Requires: Level 12
--------
Item Level: 20
--------
{ Implicit Modifier — Elemental, Cold, Resistance }
+22(20-30)% to Cold Resistance (implicit)
--------
{ Fractured Prefix Modifier "Honed" (Tier: 4) — Damage, Physical, Attack }
Adds 6(5-7) to 9(8-10) Physical Damage to Attacks (fractured)
{ Prefix Modifier "Heating" (Tier: 7) — Damage, Elemental, Fire }
13(10-14)% increased Fire Damage
{ Suffix Modifier "of the Pupil" (Tier: 8) — Attribute }
+9(8-12) to Intelligence
{ Suffix Modifier "of the Cloud" (Tier: 8) — Elemental, Lightning, Resistance }
+9(6-11)% to Lightning Resistance
--------
Fractured Item`;

    const ring = parsePoE2Item(rawSkullKnuckle, statMatcher);
    expect(ring.category).toBe('accessory.ring');
    expect(ring.states.fractured).toBe(true);
    expect(ring.states.desecrated).toBe(false);

    const ranking = rankItemMods(ring);

    // 13% increased Fire Damage without increased Spell Damage on a ring MUST NOT create *_spell_damage pseudo-mods
    expect(
      ranking.pseudoEvaluation.pseudoMods.some((p) => p.id.includes('spell_damage')),
    ).toBe(false);

    // Leveling ring (iLvl < 50) must NOT apply tierShift to push small isolated mods (13% Fire, +9 Int) >= 3.0
    const fireMod = ranking.rankedMods.find((m) => m.mod.statMatch?.baseStatId === 'stat_3962278098');
    const intMod = ranking.rankedMods.find((m) => m.mod.statMatch?.baseStatId === 'stat_328541901');
    expect(fireMod?.score).toBeLessThan(3.0);
    expect(intMod?.score).toBeLessThan(3.0);

    // Structural elemental resistance (22 + 9 = 31%) must be selected
    const selectedIds = ranking.selectedFilters.map((f) => f.id);
    expect(selectedIds).toContain('pseudo.pseudo_total_elemental_resistance');

    // If pseudo_adds_physical_damage_to_attacks is selected, its fractured source mod MUST NOT also be selected
    expect(selectedIds.some((id) => id.includes('stat_3032590688'))).toBe(false);

    // Verify QueryBuilder deduplication both with allowWeight2=true and allowWeight2=false (unauthenticated)
    for (const allowWeight2 of [true, false]) {
      const built = buildTradeQuery(ring, ranking, { allowWeight2 });
      const andFilters =
        built.payload!.query.stats?.find((g) => g.type === 'and')?.filters ?? [];
      const andIds = andFilters.map((f) => f.id);
      expect(new Set(andIds).size).toBe(andIds.length);
      expect(
        andIds.filter((id) => id.includes('stat_3032590688')).length,
      ).toBeLessThanOrEqual(1);
    }

    // Even if overrides try to inject the same statId twice alongside pseudo_adds_physical_damage_to_attacks, QueryBuilder deduplicates strictly
    const forcedQuery = buildTradeQuery(ring, ranking, {
      allowWeight2: false,
      overrides: [
        { id: 'pseudo.pseudo_adds_physical_damage_to_attacks', enabled: true },
        { id: 'fractured.stat_3032590688', enabled: true },
      ],
    });
    const forcedAndIds = (
      forcedQuery.payload!.query.stats?.find((g) => g.type === 'and')?.filters ?? []
    ).map((f) => f.id);
    expect(forcedAndIds.filter((id) => id.includes('stat_3032590688')).length).toBe(1);

    // Contrast: on a caster wand, % Fire Damage CAN activate spell damage pseudo-mod
    const rawWand = `Item Class: Wands
Rarity: Rare
Pyre Branch
Withered Wand
--------
Item Level: 75
--------
{ Prefix Modifier "Heating" (Tier: 2) — Damage, Elemental, Fire }
45(40-49)% increased Fire Damage`;
    const wand = parsePoE2Item(rawWand, statMatcher);
    const wandRanking = rankItemMods(wand);
    expect(
      wandRanking.pseudoEvaluation.pseudoMods.some(
        (p) => p.id === 'pseudo.pseudo_increased_elemental_spell_damage',
      ),
    ).toBe(true);
  });

  it('Real Case 5: Pain Blast (9% AS T4, Req. Level 22) pre-selects PDPS + Req. Level <= 22 without pre-checking APS; T2 or >= 18% AS keeps APS', () => {
    const rawPainBlast = `Item Class: Bows
Rarity: Rare
Pain Blast
Composite Bow
--------
Quality: +20% (augmented)
Physical Damage: 46-84 (augmented)
Critical Hit Chance: 5.00%
Attacks per Second: 1.31 (augmented)
--------
Requires: Level 22, 52 Dex
--------
Item Level: 24
--------
{ Prefix Modifier "Cruel" (Tier: 5) — Damage, Physical, Attack }
82(70-89)% increased Physical Damage
{ Prefix Modifier "Heavy" (Tier: 6) — Damage, Physical, Attack }
Adds 6(5-7) to 11(10-13) Physical Damage
{ Suffix Modifier "of Skill" (Tier: 4) — Attack, Speed }
9(8-10)% increased Attack Speed`;

    const painBlast = parsePoE2Item(rawPainBlast, statMatcher);
    const ranking = rankItemMods(painBlast);
    const selectedIds = ranking.selectedFilters.map((f) => f.id);

    expect(selectedIds).toContain('PDPS');
    expect(selectedIds).not.toContain('AttacksPerSecond');
    expect(ranking.rankedProperties.some((p) => p.property === 'AttacksPerSecond')).toBe(true);

    const built = buildTradeQuery(painBlast, ranking);
    expect(built.payload!.query.filters.equipment_filters?.filters.pdps?.min).toBeGreaterThan(0);
    expect(built.payload!.query.filters.equipment_filters?.filters.aps).toBeUndefined();
    expect(built.payload!.query.filters.req_filters?.filters.lvl).toEqual({ max: 22 });

    // Contrast: very high tier local AS (T2 or >= 18%) CAN still pre-select APS alongside PDPS
    const rawHighAsBow = `Item Class: Bows
Rarity: Rare
Tempest String
Expert Zealot Bow
--------
Physical Damage: 130-240 (augmented)
Critical Hit Chance: 5.00%
Attacks per Second: 1.56 (augmented)
--------
Requires: Level 75, 190 Dex
--------
Item Level: 82
--------
{ Prefix Modifier "Merciless" (Tier: 1) — Damage, Physical, Attack }
175(170-179)% increased Physical Damage
{ Suffix Modifier "of Celebration" (Tier: 2) — Attack, Speed }
20(18-22)% increased Attack Speed`;

    const highAsBow = parsePoE2Item(rawHighAsBow, statMatcher);
    const highRanking = rankItemMods(highAsBow);
    expect(highRanking.selectedFilters.map((f) => f.id)).toContain('PDPS');
    expect(highRanking.selectedFilters.map((f) => f.id)).toContain('AttacksPerSecond');
  });
});
