import { describe, expect, it } from 'vitest';
import {
  DEFAULT_META_WEIGHTS,
  StatMatcher,
  TradeClient,
  buildRecombinatorTradeQueryOptions,
  buildTradeQuery,
  checkRecombinatorCompatibility,
  computeRecombinatorEv,
  evaluateRecombinatorCombo,
  extractRecombinatorModPools,
  parsePoE2Item,
  runSearchLadder,
  suggestRecombinatorCombos,
  type HttpTransport,
  type TradeStatCategory,
} from '../src/index.js';

const RECOMB_TEST_STATS: TradeStatCategory[] = [
  {
    id: 'implicit',
    label: 'Implicit',
    entries: [
      { id: 'implicit.stat_328541901', text: '# to Intelligence', type: 'implicit' },
      { id: 'implicit.stat_3981240776', text: '+# to Spirit', type: 'implicit' },
      { id: 'implicit.stat_2901986750', text: '#% to all Elemental Resistances', type: 'implicit' },
    ],
  },
  {
    id: 'explicit',
    label: 'Explicit',
    entries: [
      { id: 'explicit.stat_124131830', text: '# to Level of all Spell Skills', type: 'explicit' },
      { id: 'explicit.stat_591105508', text: '# to Level of all Fire Spell Skills', type: 'explicit' },
      { id: 'explicit.stat_2974417149', text: '#% increased Spell Damage', type: 'explicit' },
      { id: 'explicit.stat_2891184298', text: '#% increased Cast Speed', type: 'explicit' },
      { id: 'explicit.stat_3981240776', text: '+# to Spirit', type: 'explicit' },
      { id: 'explicit.stat_3261801346', text: '# to Dexterity', type: 'explicit' },
      { id: 'explicit.stat_3299347043', text: '# to maximum Life', type: 'explicit' },
      { id: 'explicit.stat_3372524247', text: '#% to Fire Resistance', type: 'explicit' },
      { id: 'explicit.stat_4220027924', text: '#% to Cold Resistance', type: 'explicit' },
      { id: 'explicit.stat_1671376347', text: '#% to Lightning Resistance', type: 'explicit' },
      { id: 'explicit.stat_2923486259', text: '#% to Chaos Resistance', type: 'explicit' },
      { id: 'explicit.stat_1050105434', text: '# to maximum Mana', type: 'explicit' },
      { id: 'explicit.stat_4052037485', text: '# to maximum Energy Shield', type: 'explicit' },
      { id: 'explicit.stat_1509134228', text: '#% increased Physical Damage', type: 'explicit' },
      { id: 'explicit.stat_1940865751', text: 'Adds # to # Physical Damage', type: 'explicit' },
      { id: 'explicit.stat_210067635', text: '#% increased Attack Speed (Local)', type: 'explicit' },
      { id: 'explicit.stat_3325883026', text: '# Life Regeneration per second', type: 'explicit' },
    ],
  },
  {
    id: 'desecrated',
    label: 'Desecrated',
    entries: [
      { id: 'desecrated.stat_3299347043', text: '# to maximum Life', type: 'desecrated' },
      { id: 'desecrated.stat_2974417149', text: '#% increased Spell Damage', type: 'desecrated' },
    ],
  },
  {
    id: 'fractured',
    label: 'Fractured',
    entries: [
      { id: 'fractured.stat_3372524247', text: '#% to Fire Resistance', type: 'fractured' },
      { id: 'fractured.stat_3299347043', text: '# to maximum Life', type: 'fractured' },
    ],
  },
  {
    id: 'pseudo',
    label: 'Pseudo',
    entries: [
      { id: 'pseudo.pseudo_total_life', text: '+# total maximum Life', type: 'pseudo' },
      { id: 'pseudo.pseudo_total_elemental_resistance', text: '+#% total Elemental Resistance', type: 'pseudo' },
    ],
  },
];

const statMatcher = new StatMatcher(RECOMB_TEST_STATS);

describe('Recombinator Engine (Jalon 8)', () => {
  it('checks compatibility: allows Magic/Rare of same gear/jewellery category and rejects Corrupted, Unique, or mismatched/non-gear categories', () => {
    const rareAmulet = parsePoE2Item(
      `Item Class: Amulets
Rarity: Rare
Spirit Charm
Azure Amulet
--------
Item Level: 80
--------
{ Prefix Modifier "Vigorous" (Tier: 2) — Life }
+75(70-84) to maximum Life`,
      statMatcher,
    );

    const magicAmuletLowerIlvl = parsePoE2Item(
      `Item Class: Amulets
Rarity: Magic
Solar Amulet of the Wizard
--------
Item Level: 70
--------
{ Suffix Modifier "of the Wizard" (Tier: 1) — Caster, Gem }
+3 to Level of all Spell Skills`,
      statMatcher,
    );

    const compatOk = checkRecombinatorCompatibility(rareAmulet, magicAmuletLowerIlvl, undefined, 'fr');
    expect(compatOk.compatible).toBe(true);
    expect(compatOk.sameBaseType).toBe(false);
    expect(compatOk.ilvlDiff).toBe(10);
    expect(compatOk.warnings.some((w) => w.includes("Écart d'iLvl"))).toBe(true);

    const corruptedAmulet = parsePoE2Item(
      `Item Class: Amulets
Rarity: Rare
Doom Choker
Azure Amulet
--------
Item Level: 78
--------
+60 to maximum Life
--------
Corrupted`,
      statMatcher,
    );
    expect(checkRecombinatorCompatibility(rareAmulet, corruptedAmulet).compatible).toBe(false);

    const uniqueAmulet = parsePoE2Item(
      `Item Class: Amulets
Rarity: Unique
Astramentis
Stellar Amulet
--------
Item Level: 78
--------
+80 to all Attributes`,
      statMatcher,
    );
    expect(checkRecombinatorCompatibility(rareAmulet, uniqueAmulet).compatible).toBe(false);

    const rareRing = parsePoE2Item(
      `Item Class: Rings
Rarity: Rare
Grim Loop
Ruby Ring
--------
Item Level: 78
--------
+60 to maximum Life`,
      statMatcher,
    );
    expect(checkRecombinatorCompatibility(rareAmulet, rareRing).compatible).toBe(false);

    const waystone = parsePoE2Item(
      `Item Class: Waystones
Rarity: Rare
Deadly Path
Waystone (Tier 15)
--------
Waystone Tier: 15
--------
Item Level: 80`,
      statMatcher,
    );
    expect(checkRecombinatorCompatibility(waystone, waystone).compatible).toBe(false);

    const charm = parsePoE2Item(
      `Item Class: Charms
Rarity: Magic
Thawing Charm
--------
Lasts 3 Seconds
--------
Item Level: 75
--------
+20% to Cold Resistance`,
      statMatcher,
    );
    expect(checkRecombinatorCompatibility(charm, charm).compatible).toBe(false);
  });

  it('excludes implicits/unrevealed/fractured from pools, rejects statId duplicates and missing A/B mods, enforces 3P/3S cap, and warns on fractured slot usage', () => {
    const itemA = parsePoE2Item(
      `Item Class: Rings
Rarity: Rare
Pain Band
Ruby Ring
--------
Item Level: 80
--------
+25% to Fire Resistance (implicit)
--------
{ Prefix Modifier "Vigorous" (Tier: 1) — Life }
+75(70-84) to maximum Life (fractured)
{ Prefix Modifier "Brimming" (Tier: 2) — Mana }
+85(80-95) to maximum Mana
{ Prefix Modifier "Resplendent" (Tier: 2) — Defences }
+45(40-52) to maximum Energy Shield
{ Suffix Modifier "of the Furnace" (Tier: 2) — Fire, Elemental, Resistance }
+36(30-40)% to Fire Resistance
Unrevealed Desecrated Suffix`,
      statMatcher,
    );

    const itemB = parsePoE2Item(
      `Item Class: Rings
Rarity: Rare
Storm Coil
Ruby Ring
--------
Item Level: 79
--------
{ Prefix Modifier "Vigorous" (Tier: 2) — Life }
+65(60-72) to maximum Life
{ Prefix Modifier "Resplendent" (Tier: 1) — Defences }
+55(50-60) to maximum Energy Shield
{ Suffix Modifier "of the Tempest" (Tier: 2) — Lightning, Elemental, Resistance }
+38(30-40)% to Lightning Resistance
{ Suffix Modifier "of the Yeti" (Tier: 2) — Cold, Elemental, Resistance }
+37(30-40)% to Cold Resistance
{ Desecrated Prefix Modifier (Tier: 2) — Life }
+62(55-68) to maximum Life (desecrated)`,
      statMatcher,
    );

    const pools = extractRecombinatorModPools(itemA, itemB, DEFAULT_META_WEIGHTS);
    // Item A fractured Life + implicit Fire Res + unrevealed Desecrated Suffix must NOT be selectable
    expect(pools.fracturedA).toHaveLength(1);
    expect(pools.fracturedA[0]!.note).toContain('Stays with its base if kept');
    expect(pools.poolA.some((m) => m.rawText.includes('Unrevealed'))).toBe(false);
    expect(pools.poolA.some((m) => m.rawText.includes('75'))).toBe(false);
    expect(pools.poolA.map((m) => m.rawText)).toEqual([
      '+85(80-95) to maximum Mana',
      '+45(40-52) to maximum Energy Shield',
      '+36(30-40)% to Fire Resistance',
    ]);

    const manaA = pools.poolA.find((m) => m.rawText.includes('Mana'))!;
    const esA = pools.poolA.find((m) => m.rawText.includes('Energy Shield'))!;
    const fireResA = pools.poolA.find((m) => m.rawText.includes('Fire Resistance'))!;

    const lifeB = pools.poolB.find((m) => m.section === 'explicit' && m.rawText.includes('Life'))!;
    const desecratedLifeB = pools.poolB.find(
      (m) => m.section === 'desecrated' && m.rawText.includes('Life'),
    )!;
    const esB = pools.poolB.find((m) => m.rawText.includes('Energy Shield'))!;
    const lightResB = pools.poolB.find((m) => m.rawText.includes('Lightning Resistance'))!;
    const coldResB = pools.poolB.find((m) => m.rawText.includes('Cold Resistance'))!;

    // 1. Must select >= 1 from A and >= 1 from B
    const missingB = evaluateRecombinatorCombo(
      itemA,
      itemB,
      [manaA],
      [],
      statMatcher,
      undefined,
      'fr',
    );
    expect(missingB.valid).toBe(false);
    expect(missingB.validationErrors.some((e) => e.includes("l'objet B"))).toBe(true);

    // 2. Rejects duplicate statId (ES on A + ES on B)
    const dupEs = evaluateRecombinatorCombo(
      itemA,
      itemB,
      [esA],
      [esB],
      statMatcher,
      undefined,
      'fr',
    );
    expect(dupEs.valid).toBe(false);
    expect(dupEs.validationErrors.some((e) => e.includes('Doublon'))).toBe(true);

    // 3. Rejects duplicate between explicit Life and desecrated Life
    const dupLife = evaluateRecombinatorCombo(itemA, itemB, [manaA], [lifeB, desecratedLifeB], statMatcher);
    expect(dupLife.valid).toBe(false);

    // 4. Valid 3-Prefix selection (Mana A + ES A + Life B) warns about fractured Prefix on A
    const threePrefixes = evaluateRecombinatorCombo(
      itemA,
      itemB,
      [manaA, esA],
      [lifeB],
      statMatcher,
      undefined,
      'fr',
    );
    expect(threePrefixes.valid).toBe(true);
    expect(threePrefixes.prefixCount).toBe(3);
    expect(threePrefixes.warnings.some((w) => w.includes('consomme 1 slot Préfixe'))).toBe(true);
    // Also warns that selected Life B conflicts with fractured Life on A if A is kept
    expect(
      threePrefixes.warnings.some((w) => w.includes('Conflit potentiel avec le mod fracturé')),
    ).toBe(true);

    // 5. Rejects > 3 Suffixes (4 suffixes)
    const fourSuffixes = evaluateRecombinatorCombo(
      itemA,
      itemB,
      [fireResA],
      [lightResB, coldResB, fireResA],
      statMatcher,
    );
    expect(fourSuffixes.valid).toBe(false);
  });

  it('ranks Top 3 diversified suggestions favoring Caster synergy (+Spell Skills + Spell Damage/Spirit) over off-build Dexterity', () => {
    const casterAmuletA = parsePoE2Item(
      `Item Class: Amulets
Rarity: Rare
Spirit Charm
Azure Amulet
--------
Requirements:
Level: 62
--------
Item Level: 80
--------
{ Suffix Modifier "of the Wizard" (Tier: 1) — Caster, Gem }
+3 to Level of all Spell Skills
{ Suffix Modifier "of the Lynx" (Tier: 3) — Attribute }
+24(20-28) to Dexterity
{ Prefix Modifier "Hale" (Tier: 5) — Life }
+25(20-30) to maximum Life`,
      statMatcher,
    );

    const casterAmuletB = parsePoE2Item(
      `Item Class: Amulets
Rarity: Rare
Oracle Pendant
Azure Amulet
--------
Requirements:
Level: 62
--------
Item Level: 79
--------
{ Prefix Modifier "Thaumaturge's" (Tier: 1) — Damage, Caster }
+68(60-75)% increased Spell Damage
{ Prefix Modifier "Radiant" (Tier: 1) — Spirit }
+48(42-50) to Spirit
{ Suffix Modifier "of Acclaim" (Tier: 2) — Caster, Speed }
+16(14-18)% increased Cast Speed
{ Suffix Modifier "of Rejuvenation" (Tier: 5) — Life }
+8(6-10) Life Regeneration per second`,
      statMatcher,
    );

    const suggestions = suggestRecombinatorCombos(
      casterAmuletA,
      casterAmuletB,
      statMatcher,
      DEFAULT_META_WEIGHTS,
      3,
    );

    expect(suggestions.length).toBe(3);

    // Best 1+1 should pair +3 Spell Skills with +Spell Damage or +Spirit (never Dexterity)
    const first = suggestions[0]!;
    expect(first.role).toBe('1+1');
    const firstTexts = [...first.evaluation.selectedA, ...first.evaluation.selectedB].map(
      (m) => m.rawText,
    );
    expect(firstTexts.some((t) => t.includes('Level of all Spell Skills'))).toBe(true);
    expect(firstTexts.some((t) => t.includes('Dexterity'))).toBe(false);
    expect(first.evaluation.conflictsDetected).toHaveLength(0);

    // Best 2+1 should combine Spell Skills + Caster/Spirit mods cleanly without Dexterity
    const second = suggestions[1]!;
    expect(second.role).toBe('2+1');
    const secondTexts = [...second.evaluation.selectedA, ...second.evaluation.selectedB].map(
      (m) => m.rawText,
    );
    expect(secondTexts.some((t) => t.includes('Level of all Spell Skills'))).toBe(true);
    expect(secondTexts.some((t) => t.includes('Dexterity'))).toBe(false);
    expect(second.evaluation.synergySum).toBeGreaterThan(0);

    // No suggestion in Top 3 should pick off-build Dexterity when clean combos exist
    for (const s of suggestions) {
      expect(s.evaluation.conflictsDetected).toHaveLength(0);
    }
  });

  it('builds Trade2 queries with zero desecrated.stat_* IDs, standard pseudo-mod aggregation, -10% margin, nonunique rarity, no req/ilvl, and conditional exact base + 1-pass SearchLadder', async () => {
    const ringA = parsePoE2Item(
      `Item Class: Rings
Rarity: Rare
Dusk Band
Ruby Ring
--------
Requirements:
Level: 48
--------
Item Level: 80
--------
{ Desecrated Prefix Modifier (Tier: 1) — Life }
+70(65-75) to maximum Life (desecrated)
{ Suffix Modifier "of the Furnace" (Tier: 2) — Fire, Elemental, Resistance }
+36(32-40)% to Fire Resistance`,
      statMatcher,
    );

    const ringB = parsePoE2Item(
      `Item Class: Rings
Rarity: Rare
Frost Loop
Sapphire Ring
--------
Requirements:
Level: 48
--------
Item Level: 78
--------
{ Suffix Modifier "of the Yeti" (Tier: 2) — Cold, Elemental, Resistance }
+34(30-38)% to Cold Resistance`,
      statMatcher,
    );

    const pools = extractRecombinatorModPools(ringA, ringB, DEFAULT_META_WEIGHTS);
    const desecratedLifeA = pools.poolA.find((m) => m.rawText.includes('Life'))!;
    const fireResA = pools.poolA.find((m) => m.rawText.includes('Fire Resistance'))!;
    const coldResB = pools.poolB.find((m) => m.rawText.includes('Cold Resistance'))!;

    const evaluation = evaluateRecombinatorCombo(
      ringA,
      ringB,
      [desecratedLifeA, fireResA],
      [coldResB],
      statMatcher,
      DEFAULT_META_WEIGHTS,
    );

    expect(evaluation.valid).toBe(true);
    expect(evaluation.aggregatedStats?.totalLife).toBe(70);
    expect(evaluation.aggregatedStats?.totalEleRes).toBe(70);

    // Build Trade2 query for different baseTypes (Ruby Ring vs Sapphire Ring -> NO query.type)
    const configDiffBase = buildRecombinatorTradeQueryOptions(ringA, ringB, evaluation);
    expect(configDiffBase.sameBaseType).toBe(false);

    const builtDiff = buildTradeQuery(
      configDiffBase.simulatedItem,
      configDiffBase.simulatedRanking,
      configDiffBase.queryOptions,
    );
    expect(builtDiff.mode).toBe('trade-search');
    expect(builtDiff.payload).toBeDefined();

    const payloadJson = JSON.stringify(builtDiff.payload);
    // ZERO desecrated.stat_* anywhere
    expect(payloadJson).not.toContain('desecrated.stat_');
    // Aggregated pseudo-mods with -10% margin (70 * 0.9 = 63)
    const andFilters = builtDiff.payload!.query.stats?.[0]?.filters ?? [];
    const lifeFilter = andFilters.find((f) => f.id === 'pseudo.pseudo_total_life');
    const eleResFilter = andFilters.find((f) => f.id === 'pseudo.pseudo_total_elemental_resistance');
    expect(lifeFilter?.value?.min).toBe(63);
    expect(eleResFilter?.value?.min).toBe(63);
    // Non-Unique rarity, no req.lvl, no type.ilvl, no exact baseType
    expect(builtDiff.payload!.query.filters.type_filters?.filters.rarity?.option).toBe('nonunique');
    expect(builtDiff.payload!.query.filters.type_filters?.filters.ilvl).toBeUndefined();
    expect(builtDiff.payload!.query.filters.req_filters).toBeUndefined();
    expect(builtDiff.payload!.query.type).toBeUndefined();

    // Same baseTypes (Ruby Ring vs Ruby Ring -> query.type IS set)
    const ringBSameBase = parsePoE2Item(
      ringB.rawText.replace('Sapphire Ring', 'Ruby Ring'),
      statMatcher,
    );
    const configSameBase = buildRecombinatorTradeQueryOptions(ringA, ringBSameBase, evaluation);
    expect(configSameBase.sameBaseType).toBe(true);
    const builtSame = buildTradeQuery(
      configSameBase.simulatedItem,
      configSameBase.simulatedRanking,
      configSameBase.queryOptions,
    );
    expect(builtSame.payload!.query.type).toBe('Ruby Ring');

    // Verify SearchLadder with allowPass2: false runs strictly 1 search pass even on 0 hits
    let searchPostCount = 0;
    const mockTransport: HttpTransport = {
      async request(req) {
        if (req.url.includes('/api/trade2/search/')) {
          searchPostCount++;
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({ id: 'q-recomb-1', total: 0, result: [] }),
          };
        }
        return { status: 404, headers: {}, body: '{}' };
      },
    };
    const client = new TradeClient({ transport: mockTransport });
    const ladderRes = await runSearchLadder({
      item: configDiffBase.simulatedItem,
      ranking: configDiffBase.simulatedRanking,
      league: 'Standard',
      client,
      queryOptions: configDiffBase.queryOptions,
      allowPass2: false,
    });
    expect(searchPostCount).toBe(1);
    expect(ladderRes.ladderStep).toBe(1);
  });

  it('computes Expected Value (EV), net profit, and verdict across profitable, marginal, loss, and 0% scenarios', () => {
    const profitable = computeRecombinatorEv(240, 35, 12, 20);
    expect(profitable.expectedValueEx).toBe(84);
    expect(profitable.totalCostEx).toBe(32);
    expect(profitable.netProfitEx).toBe(52);
    expect(profitable.verdict).toBe('profitable');

    const marginal = computeRecombinatorEv(100, 21, 10, 10);
    expect(marginal.expectedValueEx).toBe(21);
    expect(marginal.totalCostEx).toBe(20);
    expect(marginal.netProfitEx).toBe(1);
    expect(marginal.verdict).toBe('marginal');

    const loss = computeRecombinatorEv(50, 20, 15, 15);
    expect(loss.expectedValueEx).toBe(10);
    expect(loss.totalCostEx).toBe(30);
    expect(loss.netProfitEx).toBe(-20);
    expect(loss.verdict).toBe('loss');

    const zeroChance = computeRecombinatorEv(200, 0, 10, 10);
    expect(zeroChance.expectedValueEx).toBe(0);
    expect(zeroChance.totalCostEx).toBe(20);
    expect(zeroChance.netProfitEx).toBe(-20);
    expect(zeroChance.verdict).toBe('loss');
  });

  it('deduplicates identical final mod sets across swapped A/B provenance in Top 3 suggestions', () => {
    const ringA = parsePoE2Item(
      `Item Class: Rings
Rarity: Rare
Mirror Band A
Ruby Ring
--------
Item Level: 80
--------
{ Prefix Modifier "Vigorous" (Tier: 2) — Life }
+70(65-79) to maximum Life
{ Suffix Modifier "of the Yeti" (Tier: 2) — Cold, Elemental, Resistance }
+36(30-40)% to Cold Resistance
{ Suffix Modifier "of the Tempest" (Tier: 2) — Lightning, Elemental, Resistance }
+35(30-40)% to Lightning Resistance`,
      statMatcher,
    );

    const ringB = parsePoE2Item(
      `Item Class: Rings
Rarity: Rare
Mirror Band B
Ruby Ring
--------
Item Level: 78
--------
{ Prefix Modifier "Vigorous" (Tier: 2) — Life }
+70(65-79) to maximum Life
{ Suffix Modifier "of the Yeti" (Tier: 2) — Cold, Elemental, Resistance }
+36(30-40)% to Cold Resistance
{ Suffix Modifier "of the Tempest" (Tier: 2) — Lightning, Elemental, Resistance }
+35(30-40)% to Lightning Resistance`,
      statMatcher,
    );

    const suggestions = suggestRecombinatorCombos(
      ringA,
      ringB,
      statMatcher,
      DEFAULT_META_WEIGHTS,
      3,
    );

    expect(suggestions.length).toBeGreaterThan(0);

    const finalSignatures = suggestions.map((s) =>
      [...s.evaluation.selectedA, ...s.evaluation.selectedB]
        .map((m) => `${m.canonicalStatId}:${m.rawText}:${m.tier?.current ?? ''}`)
        .sort()
        .join('|'),
    );
    expect(new Set(finalSignatures).size).toBe(suggestions.length);
  });

  it('emits accurate PoE2 base conservation and armour defence-type warnings without any false 50 % text', () => {
    const armourBoots = parsePoE2Item(
      `Item Class: Boots
Rarity: Rare
Iron Treads
Iron Greaves
--------
Armour: 140
--------
Requirements:
Level: 45
--------
Item Level: 75
--------
{ Prefix Modifier "Vigorous" (Tier: 2) — Life }
+75(70-85) to maximum Life`,
      statMatcher,
    );

    const esBoots = parsePoE2Item(
      `Item Class: Boots
Rarity: Rare
Silk Slippers
Velvet Slippers
--------
Energy Shield: 85
--------
Requirements:
Level: 22
--------
Item Level: 55
--------
{ Suffix Modifier "of the Yeti" (Tier: 3) — Cold, Elemental, Resistance }
+28(24-29)% to Cold Resistance`,
      statMatcher,
    );

    const compat = checkRecombinatorCompatibility(armourBoots, esBoots, undefined, 'fr');
    expect(compat.compatible).toBe(true);
    expect(compat.sameBaseType).toBe(false);

    const joined = compat.warnings.join('\n');
    expect(joined).not.toMatch(/50\s*%/);
    expect(joined).toContain('conservation non garantie');
    expect(joined).toContain('plus bas niveau');
    expect(joined).toContain('Types de défense différents');
  });
});
