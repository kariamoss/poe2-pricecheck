import { describe, expect, it } from 'vitest';
import {
  DEFAULT_META_WEIGHTS,
  StatMatcher,
  calibrateMetaWeights,
  computeAffixBalance,
  computeItemSynergies,
  evaluateWellOfSoulsOptions,
  parsePoE2Item,
  rankItemMods,
  validateMetaWeights,
  type MetaSyncSnapshot,
  type MetaWeights,
  type TradeListing,
  type TradeStatCategory,
} from '../src/index.js';

const TEST_TRADE_STATS: TradeStatCategory[] = [
  {
    id: 'implicit',
    label: 'Implicit',
    entries: [
      { id: 'implicit.stat_328541901', text: '# to Intelligence', type: 'implicit' },
      { id: 'implicit.stat_2901986750', text: '#% to all Elemental Resistances', type: 'implicit' },
    ],
  },
  {
    id: 'explicit',
    label: 'Explicit',
    entries: [
      { id: 'explicit.stat_124131830', text: '# to Level of all Spell Skills', type: 'explicit' },
      { id: 'explicit.stat_2974417149', text: '#% increased Spell Damage', type: 'explicit' },
      { id: 'explicit.stat_2891184298', text: '#% increased Cast Speed', type: 'explicit' },
      { id: 'explicit.stat_3261801346', text: '# to Dexterity', type: 'explicit' },
      { id: 'explicit.stat_1379411836', text: '# to all Attributes', type: 'explicit' },
      { id: 'explicit.stat_1754445556', text: 'Adds # to # Lightning damage to Attacks', type: 'explicit' },
      { id: 'explicit.stat_681332047', text: '#% increased Attack Speed', type: 'explicit' },
      { id: 'explicit.stat_210067635', text: '#% increased Attack Speed (Local)', type: 'explicit' },
      { id: 'explicit.stat_1940865751', text: 'Adds # to # Physical Damage', type: 'explicit' },
      { id: 'explicit.stat_691932474', text: '# to Accuracy Rating', type: 'explicit' },
      { id: 'explicit.stat_3299347043', text: '# to maximum Life', type: 'explicit' },
      { id: 'explicit.stat_3372524247', text: '#% to Fire Resistance', type: 'explicit' },
      { id: 'explicit.stat_4220027924', text: '#% to Cold Resistance', type: 'explicit' },
      { id: 'explicit.stat_1671376347', text: '#% to Lightning Resistance', type: 'explicit' },
      { id: 'explicit.stat_2250533757', text: '#% increased Movement Speed', type: 'explicit' },
      { id: 'explicit.stat_1050105434', text: '# to maximum Mana', type: 'explicit' },
      { id: 'explicit.stat_4052037485', text: '# to maximum Energy Shield', type: 'explicit' },
      { id: 'explicit.stat_9187492', text: '# to Level of all Melee Skills', type: 'explicit' },
    ],
  },
  {
    id: 'desecrated',
    label: 'Desecrated',
    entries: [
      { id: 'desecrated.stat_2974417149', text: '#% increased Spell Damage', type: 'desecrated' },
      { id: 'desecrated.stat_1754445556', text: 'Adds # to # Lightning damage to Attacks', type: 'desecrated' },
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

const statMatcher = new StatMatcher(TEST_TRADE_STATS);

describe('Synergy & Archetype Engine (Jalon 7)', () => {
  it('boosts Caster + Gem mods on a Caster amulet, penalizes standalone Dexterity, and keeps # to all Attributes neutral', () => {
    const casterAmuletWithDex = `Item Class: Amulets
Rarity: Rare
Spirit Charm
Azure Amulet
--------
Requirements:
Level: 60
--------
Item Level: 78
--------
{ Prefix Modifier "Thaumaturge's" (Tier: 1) — Damage, Caster }
+65(55-70)% increased Spell Damage
{ Suffix Modifier "of the Wizard" (Tier: 1) — Caster, Gem }
+3 to Level of all Spell Skills
{ Suffix Modifier "of the Lynx" (Tier: 3) — Attribute }
+22(18-24) to Dexterity`;

    const itemDex = parsePoE2Item(casterAmuletWithDex, statMatcher);
    const rankingDex = rankItemMods(itemDex);

    expect(rankingDex.dominantArchetype).toBe('Caster');

    const spellSkills = rankingDex.rankedMods.find((m) =>
      m.mod.rawText.includes('Level of all Spell Skills'),
    );
    const spellDamage = rankingDex.rankedMods.find((m) =>
      m.mod.rawText.includes('increased Spell Damage'),
    );
    const dexMod = rankingDex.rankedMods.find((m) => m.mod.rawText.includes('to Dexterity'));

    expect(spellSkills?.explanation.synergyKind).toBe('synergy');
    expect(spellSkills?.explanation.synergyDelta).toBeGreaterThanOrEqual(0.25);
    expect(spellSkills?.explanation.synergyReason).toContain('Caster');

    expect(spellDamage?.explanation.synergyKind).toBe('synergy');
    expect(spellDamage?.explanation.synergyDelta).toBeGreaterThanOrEqual(0.25);

    expect(dexMod?.explanation.synergyKind).toBe('conflict');
    expect(dexMod?.explanation.synergyDelta).toBeLessThanOrEqual(-0.25);
    expect(dexMod?.explanation.synergyReason).toContain('Dexterity');

    // Replace Dexterity with "# to all Attributes": must NEVER be penalized
    const casterAmuletWithAllAttr = `Item Class: Amulets
Rarity: Rare
Spirit Charm
Azure Amulet
--------
Requirements:
Level: 60
--------
Item Level: 78
--------
{ Prefix Modifier "Thaumaturge's" (Tier: 1) — Damage, Caster }
+65(55-70)% increased Spell Damage
{ Suffix Modifier "of the Wizard" (Tier: 1) — Caster, Gem }
+3 to Level of all Spell Skills
{ Suffix Modifier "of the Polymath" (Tier: 2) — Attribute }
+14(12-16) to all Attributes`;

    const itemAllAttr = parsePoE2Item(casterAmuletWithAllAttr, statMatcher);
    const rankingAllAttr = rankItemMods(itemAllAttr);
    const allAttrMod = rankingAllAttr.rankedMods.find((m) =>
      m.mod.rawText.includes('all Attributes'),
    );

    expect(allAttrMod?.explanation.synergyKind).toBe('neutral');
    expect(allAttrMod?.explanation.synergyDelta).toBe(0);
  });

  it('penalizes Cast Speed on a dominant Attack ring without penalizing Attack mods', () => {
    const attackRing = `Item Class: Rings
Rarity: Rare
Storm Band
Topaz Ring
--------
Requirements:
Level: 54
--------
Item Level: 76
--------
{ Prefix Modifier "Electrocuting" (Tier: 1) — Damage, Elemental, Lightning, Attack }
Adds 12(10-15) to 38(32-44) Lightning Damage to Attacks
{ Suffix Modifier "of Skill" (Tier: 1) — Attack, Speed }
+14(12-16)% increased Attack Speed
{ Suffix Modifier "of Acclaim" (Tier: 4) — Caster, Speed }
+7(5-9)% increased Cast Speed`;

    const item = parsePoE2Item(attackRing, statMatcher);
    const ranking = rankItemMods(item);

    expect(ranking.dominantArchetype).toBe('Attack');

    const flatLightning = ranking.rankedMods.find((m) =>
      m.mod.rawText.includes('Lightning Damage to Attacks'),
    );
    const attackSpeed = ranking.rankedMods.find((m) =>
      m.mod.rawText.includes('increased Attack Speed'),
    );
    const castSpeed = ranking.rankedMods.find((m) =>
      m.mod.rawText.includes('increased Cast Speed'),
    );

    expect(flatLightning?.explanation.synergyKind).toBe('synergy');
    expect(flatLightning?.explanation.synergyDelta).toBeGreaterThan(0);
    expect(attackSpeed?.explanation.synergyKind).toBe('synergy');
    expect(attackSpeed?.explanation.synergyDelta).toBeGreaterThan(0);

    expect(castSpeed?.explanation.synergyKind).toBe('conflict');
    expect(castSpeed?.explanation.synergyDelta).toBeLessThanOrEqual(-0.25);
    expect(castSpeed?.explanation.synergyReason).toContain('Attack');
  });

  it('never applies artificial penalties to a purely defensive Life + Resistances + Move Speed item', () => {
    const defensiveBoots = `Item Class: Boots
Rarity: Rare
Viper Greaves
Iron Greaves
--------
Armour: 140
--------
Requirements:
Level: 55
--------
Item Level: 75
--------
{ Prefix Modifier "Sprinter's" (Tier: 1) — Speed }
30% increased Movement Speed
{ Prefix Modifier "Vigorous" (Tier: 2) — Life }
+85(80-95) to maximum Life
{ Suffix Modifier "of the Dragon" (Tier: 2) — Fire, Elemental, Resistance }
+38(36-40)% to Fire Resistance
{ Suffix Modifier "of the Yeti" (Tier: 2) — Cold, Elemental, Resistance }
+37(36-40)% to Cold Resistance`;

    const item = parsePoE2Item(defensiveBoots, statMatcher);
    const ranking = rankItemMods(item);

    expect(ranking.dominantArchetype).toBeNull();
    for (const rm of ranking.rankedMods) {
      expect(rm.explanation.synergyDelta).toBe(0);
      expect(rm.explanation.synergyKind).toBe('neutral');
    }
  });

  it('prefers a Spell mod over an equivalent-tier Attack mod in Well of Souls on a Caster item', () => {
    const casterDesecratedRing = `Item Class: Rings
Rarity: Rare
Glyph Loop
Sapphire Ring
--------
Requirements:
Level: 58
--------
Item Level: 78
--------
{ Suffix Modifier "of Casting" (Tier: 1) — Caster, Speed }
+15(13-16)% increased Cast Speed
{ Suffix Modifier "of the Wizard" (Tier: 1) — Caster, Gem }
+2 to Level of all Spell Skills
{ Prefix Modifier "Vigorous" (Tier: 2) — Life }
+72(68-79) to maximum Life
Unrevealed Desecrated Prefix
--------
Desecrated`;

    const item = parsePoE2Item(casterDesecratedRing, statMatcher);
    // Neutralize tag weight discrepancy on accessory.ring so both options start at equivalent base tier/weight
    const equalBaseWeights: MetaWeights = {
      ...DEFAULT_META_WEIGHTS,
      slotTagWeights: {
        ...DEFAULT_META_WEIGHTS.slotTagWeights,
        'accessory.ring': {
          Caster: 2,
          Attack: 2,
          Damage: 2,
          Elemental: 1,
          Life: 2,
        },
      },
    };

    const evaluation = evaluateWellOfSoulsOptions(
      item,
      [
        'Adds 15 to 25 Lightning damage to Attacks',
        '32% increased Spell Damage',
      ],
      statMatcher,
      equalBaseWeights,
    );

    expect(evaluation.options).toHaveLength(2);
    const spellOpt = evaluation.options.find((o) => o.cleanedText.includes('Spell Damage'));
    const attackOpt = evaluation.options.find((o) => o.cleanedText.includes('Lightning'));

    expect(spellOpt).toBeDefined();
    expect(attackOpt).toBeDefined();
    expect(spellOpt!.synergyKind).toBe('synergy');
    expect(spellOpt!.synergyDelta).toBeGreaterThan(0);
    expect(attackOpt!.synergyKind).toBe('conflict');
    expect(attackOpt!.synergyDelta).toBeLessThan(0);
    expect(spellOpt!.rank).toBe(1);
    expect(spellOpt!.metaScore).toBeGreaterThan(attackOpt!.metaScore);
  });

  it('computes Prefix / Suffix balance (counts, weighted scores, dominant side) and returns null on Uniques/Waystones', () => {
    const unbalancedGloves = `Item Class: Gloves
Rarity: Rare
Bramble Fist
Cultist Gloves
--------
Energy Shield: 85
--------
Item Level: 78
--------
{ Prefix Modifier "Prime" (Tier: 1) — Life }
+92(80-99) to maximum Life
{ Prefix Modifier "Dazzling" (Tier: 1) — Defences }
+45(40-50) to maximum Energy Shield
{ Suffix Modifier "of the Fox" (Tier: 7) — Attribute }
+9(8-12) to Dexterity
{ Suffix Modifier "of the Cloud" (Tier: 7) — Mana }
+18(15-24) to maximum Mana
{ Suffix Modifier "of Sparking" (Tier: 7) — Lightning, Elemental, Resistance }
+10(6-11)% to Lightning Resistance`;

    const item = parsePoE2Item(unbalancedGloves, statMatcher);
    const ranking = rankItemMods(item);
    const balance = computeAffixBalance(item, ranking.rankedMods, 'fr');

    expect(balance).not.toBeNull();
    expect(balance!.prefixes.used).toBe(2);
    expect(balance!.prefixes.max).toBe(3);
    expect(balance!.prefixes.open).toBe(1);
    expect(balance!.suffixes.used).toBe(3);
    expect(balance!.suffixes.max).toBe(3);
    expect(balance!.suffixes.open).toBe(0);
    expect(balance!.prefixes.totalScore).toBeGreaterThan(balance!.suffixes.totalScore);
    expect(balance!.dominant).toBe('prefix');
    expect(balance!.craftNote).toBe('Valeur sur les Préfixes');

    // Jewel max 2/2
    const rareJewel = `Item Class: Jewels
Rarity: Rare
Blood Eye
Emerald
--------
Item Level: 75
--------
{ Prefix Modifier "Sparking" (Tier: 1) — Damage, Caster }
+16(12-18)% increased Spell Damage
{ Suffix Modifier "of Quickening" (Tier: 1) — Speed }
+6(5-7)% increased Attack Speed`;
    const jewelItem = parsePoE2Item(rareJewel, statMatcher);
    const jewelRanking = rankItemMods(jewelItem);
    const jewelBalance = computeAffixBalance(jewelItem, jewelRanking.rankedMods);
    expect(jewelBalance).not.toBeNull();
    expect(jewelBalance!.prefixes.max).toBe(2);
    expect(jewelBalance!.suffixes.max).toBe(2);

    // Unique & Waystone return null
    const uniqueItem = parsePoE2Item(
      `Item Class: Rings
Rarity: Unique
Polcirkeln
Sapphire Ring
--------
Item Level: 70
--------
+25% to Cold Resistance (implicit)
--------
+40 to maximum Mana`,
      statMatcher,
    );
    expect(computeAffixBalance(uniqueItem, [])).toBeNull();

    const waystoneItem = parsePoE2Item(
      `Item Class: Waystones
Rarity: Rare
Blighted Waystone (Tier 15)
--------
Waystone Tier: 15
Item Quantity: +35%
--------
Item Level: 79`,
      statMatcher,
    );
    expect(computeAffixBalance(waystoneItem, [])).toBeNull();

    // Corrupted, Double Corrupted, and Mirrored Rare gear must return null (non-craftable)
    const corruptedGloves = parsePoE2Item(
      `${unbalancedGloves}\n--------\nCorrupted`,
      statMatcher,
    );
    expect(computeAffixBalance(corruptedGloves, ranking.rankedMods)).toBeNull();

    const doubleCorruptedGloves = parsePoE2Item(
      `${unbalancedGloves}\n--------\nDouble Corrupted`,
      statMatcher,
    );
    expect(computeAffixBalance(doubleCorruptedGloves, ranking.rankedMods)).toBeNull();

    const mirroredGloves = parsePoE2Item(
      `${unbalancedGloves}\n--------\nMirrored`,
      statMatcher,
    );
    expect(computeAffixBalance(mirroredGloves, ranking.rankedMods)).toBeNull();
  });

  it('calibrates distinct-mod tag pair co-occurrences without counting a single multi-tag mod as a pair', () => {
    const makeListing = (id: string, explicitMods: string[]): TradeListing => ({
      id,
      indexed: '2026-12-14T12:00:00Z',
      indexedMs: Date.parse('2026-12-14T12:00:00Z'),
      accountName: `seller-${id}`,
      onlineStatus: 'securable',
      itemDetails: {
        typeLine: 'Azure Amulet',
        corrupted: false,
        fractured: false,
        properties: [],
        implicitMods: [],
        enchantMods: [],
        fracturedMods: [],
        explicitMods,
        desecratedMods: [],
        craftedMods: [],
        runeMods: [],
      },
    });

    // High tier: 10 items with ONE single mod carrying both ['Attack', 'Speed'] ("#% increased Attack Speed"),
    // plus 10 items with TWO distinct mods: ['Caster', 'Gem'] + ['Caster', 'Damage'] -> distinct pair 'Caster+Gem' (and 'Damage+Gem').
    const highTierItems: TradeListing[] = [];
    const lowTierItems: TradeListing[] = [];

    for (let i = 0; i < 10; i++) {
      // Single multi-tag mod item: must NOT produce 'Attack+Speed' co-occurrence!
      highTierItems.push(makeListing(`h-single-${i}`, ['15% increased Attack Speed']));
      lowTierItems.push(makeListing(`l-single-${i}`, ['8% increased Attack Speed']));

      // Two distinct mods item in High: '# to Level of all Spell Skills' (Caster, Gem) + '#% increased Spell Damage' (Caster, Damage)
      highTierItems.push(
        makeListing(`h-pair-${i}`, [
          '+3 to Level of all Spell Skills',
          '60% increased Spell Damage',
        ]),
      );
      // Low tier items only have Life
      lowTierItems.push(makeListing(`l-pair-${i}`, ['+30 to maximum Life']));
    }

    const snapshot: MetaSyncSnapshot = {
      version: 1,
      league: 'Test League',
      collectedAt: '2026-12-15T12:00:00Z',
      slots: {
        'accessory.amulet': {
          slot: 'accessory.amulet',
          highTierItems,
          lowTierItems,
        },
      },
    };

    const { weights, report } = calibrateMetaWeights(snapshot, DEFAULT_META_WEIGHTS, {
      statMatcher,
      minPairSupport: 8,
    });

    const amuletSynergies = weights.slotTagSynergies?.['accessory.amulet'] ?? {};
    // Single mod ['Attack', 'Speed'] must NEVER count as 'Attack+Speed'
    expect(amuletSynergies['Attack+Speed']).toBeUndefined();
    // Distinct mods produced 'Damage+Gem' and 'Caster+Gem' (Wait: Spell Damage has ['Caster', 'Damage'], Spell Skills has ['Gem', 'Caster'])
    expect(amuletSynergies['Caster+Gem']).toBeGreaterThan(0);
    expect(amuletSynergies['Caster+Gem']).toBeLessThanOrEqual(0.8);
    expect(amuletSynergies['Damage+Gem']).toBeGreaterThan(0);

    const slotReport = report.slots.find((s) => s.slot === 'accessory.amulet');
    expect(slotReport?.topSynergies?.length).toBeGreaterThan(0);
  });

  it('validates slotTagSynergies with [-0.8, +0.8] clamping and remains backward-compatible when omitted', () => {
    const legacy = validateMetaWeights({
      version: 1,
      league: 'Standard',
      generatedAt: '2026-01-01T00:00:00.000Z',
      source: 'default',
      slotTagWeights: DEFAULT_META_WEIGHTS.slotTagWeights,
      statOverrides: {},
    });
    expect(legacy.ok).toBe(true);
    if (legacy.ok) {
      expect(legacy.weights.slotTagSynergies).toBeUndefined();
    }

    const withSyn = validateMetaWeights({
      version: 1,
      league: 'Standard',
      generatedAt: '2026-01-01T00:00:00.000Z',
      source: 'meta-sync',
      slotTagWeights: DEFAULT_META_WEIGHTS.slotTagWeights,
      statOverrides: {},
      slotTagSynergies: {
        'accessory.amulet': {
          'Caster+Gem': 2.5,
          'Attack+Caster': -1.9,
        },
      },
    });
    expect(withSyn.ok).toBe(true);
    if (withSyn.ok) {
      expect(withSyn.weights.slotTagSynergies?.['accessory.amulet']?.['Caster+Gem']).toBe(0.8);
      expect(withSyn.weights.slotTagSynergies?.['accessory.amulet']?.['Attack+Caster']).toBe(-0.8);
    }

    // Matrix synergy works between two distinct mods via computeItemSynergies
    const ring = parsePoE2Item(
      `Item Class: Rings
Rarity: Rare
Test Band
Gold Ring
--------
Item Level: 75
--------
{ Prefix Modifier "Vigorous" (Tier: 2) — Life }
+70(60-79) to maximum Life
{ Suffix Modifier "of the Salamander" (Tier: 2) — Fire, Elemental, Resistance }
+35(30-40)% to Fire Resistance`,
      statMatcher,
    );
    const customWeights: MetaWeights = {
      ...DEFAULT_META_WEIGHTS,
      slotTagSynergies: {
        'accessory.ring': {
          'Life+Resistance': 0.4,
        },
      },
    };
    const synAnalysis = computeItemSynergies(
      ring,
      ring.mods.map((mod) => ({ mod, score: 2.5 })),
      customWeights,
    );
    for (const res of synAnalysis.results) {
      expect(res.synergyDelta).toBeCloseTo(0.4, 2);
      expect(res.synergyKind).toBe('synergy');
    }
  });

  it('prevents halo-effect false positives when a star tag (80% High) co-occurs independently with a neutral/negative tag, and never lets positive matrix entries cancel an archetype conflict', () => {
    const makeListing = (id: string, explicitMods: string[]): TradeListing => ({
      id,
      indexed: '2026-12-14T12:00:00Z',
      indexedMs: Date.parse('2026-12-14T12:00:00Z'),
      accountName: `seller-${id}`,
      onlineStatus: 'securable',
      itemDetails: {
        typeLine: 'Azure Amulet',
        corrupted: false,
        fractured: false,
        properties: [],
        implicitMods: [],
        enchantMods: [],
        fracturedMods: [],
        explicitMods,
        desecratedMods: [],
        craftedMods: [],
        runeMods: [],
      },
    });

    // 40H / 40L synthetic market:
    // - Star tag 'Gem' (+Spell Skills) is on 80% of High items (32/40) and 10% of Low items (4/40).
    // - Independent tag 'Mana' (# to maximum Mana) is on 25% of High items (10/40) and 50% of Low items (20/40),
    //   distributed strictly independently across Gem vs non-Gem items:
    //   * High: 8/32 Gem items have Mana (25%), 2/8 non-Gem items have Mana (25%) -> P(AB|H) = P(A|H)*P(B|H).
    //   * Low: 2/4 Gem items have Mana (50%), 18/36 non-Gem items have Mana (50%) -> P(AB|L) = P(A|L)*P(B|L).
    // Raw pair lift would see 8/40 (20%) vs 2/40 (5%) = +1.5x halo! PMI difference must reject it (~0).
    const highTierItems: TradeListing[] = [];
    const lowTierItems: TradeListing[] = [];

    for (let i = 0; i < 40; i++) {
      const hasGemHigh = i < 32;
      const hasManaHigh = hasGemHigh ? i < 8 : i < 34; // 8 of 32 (25%), 2 of 8 (25%)
      const highMods: string[] = [];
      if (hasGemHigh) highMods.push('+3 to Level of all Spell Skills');
      if (hasManaHigh) highMods.push('+60 to maximum Mana');
      if (!hasGemHigh || !hasManaHigh) highMods.push('+80 to maximum Life');
      highTierItems.push(makeListing(`h-${i}`, highMods));

      const hasGemLow = i < 4;
      const hasManaLow = hasGemLow ? i < 2 : i < 22; // 2 of 4 (50%), 18 of 36 (50%)
      const lowMods: string[] = [];
      if (hasGemLow) lowMods.push('+1 to Level of all Spell Skills');
      if (hasManaLow) lowMods.push('+25 to maximum Mana');
      if (!hasGemLow || !hasManaLow) lowMods.push('+20 to maximum Life');
      lowTierItems.push(makeListing(`l-${i}`, lowMods));
    }

    const haloSnapshot: MetaSyncSnapshot = {
      version: 1,
      league: 'Halo Test',
      collectedAt: '2026-12-16T12:00:00Z',
      slots: {
        'accessory.amulet': {
          slot: 'accessory.amulet',
          highTierItems,
          lowTierItems,
        },
      },
    };

    const { weights } = calibrateMetaWeights(haloSnapshot, DEFAULT_META_WEIGHTS, {
      statMatcher,
      minPairSupport: 8,
    });

    const amuletSyn = weights.slotTagSynergies?.['accessory.amulet'] ?? {};
    expect(Math.abs(amuletSyn['Gem+Mana'] ?? 0)).toBeLessThan(0.08);
    expect(Math.abs(amuletSyn['Caster+Mana'] ?? 0)).toBeLessThan(0.08);

    // Explicit PoE2 archetype conflict (Attack mod on Caster amulet) must NEVER be cancelled by a positive calibrated entry
    const casterAmuletWithAttack = parsePoE2Item(
      `Item Class: Amulets
Rarity: Rare
Test Amulet
Azure Amulet
--------
Item Level: 78
--------
{ Prefix Modifier "Thaumaturge's" (Tier: 1) — Damage, Caster }
+65(55-70)% increased Spell Damage
{ Suffix Modifier "of the Wizard" (Tier: 1) — Caster, Gem }
+3 to Level of all Spell Skills
{ Prefix Modifier "Electrocuting" (Tier: 3) — Damage, Elemental, Lightning, Attack }
Adds 8(6-10) to 22(18-26) Lightning Damage to Attacks`,
      statMatcher,
    );
    const poisonedWeights: MetaWeights = {
      ...DEFAULT_META_WEIGHTS,
      slotTagSynergies: {
        'accessory.amulet': {
          'Attack+Caster': 0.8,
          'Attack+Gem': 0.8,
          'Caster+Damage': 0.8,
        },
      },
    };
    const ranking = rankItemMods(casterAmuletWithAttack, { metaWeights: poisonedWeights });
    const attackMod = ranking.rankedMods.find((m) =>
      m.mod.rawText.includes('Lightning Damage to Attacks'),
    );
    expect(attackMod?.explanation.synergyKind).toBe('conflict');
    expect(attackMod?.explanation.synergyDelta).toBeLessThan(0);
    expect(attackMod?.explanation.synergyReason).toBe('Hors-build sur item Caster');
  });

  it('does not award positive synergy to standalone Accuracy Rating or saturate synergy on a basic iLvl 9 weapon', () => {
    const lowIlvlBow = parsePoE2Item(
      `Item Class: Bows
Rarity: Rare
Shortbow of Aim
Shortbow
--------
Physical Damage: 12-24 (augmented)
Attacks per Second: 1.32
--------
Item Level: 9
--------
{ Prefix Modifier "Heavy" (Tier: 7) — Physical, Damage, Attack }
Adds 2(1-3) to 5(4-6) Physical Damage
{ Suffix Modifier "of Skill" (Tier: 5) — Attack, Speed }
+8(6-10)% increased Attack Speed
{ Suffix Modifier "of Precision" (Tier: 6) — Attack }
+22(15-30) to Accuracy Rating`,
      statMatcher,
    );

    const withWeaponMatrix: MetaWeights = {
      ...DEFAULT_META_WEIGHTS,
      slotTagSynergies: {
        'weapon.bow': {
          'Attack+Speed': 0.75,
          'Physical+Speed': 0.75,
          'Attack+Physical': 0.75,
        },
      },
    };

    const ranking = rankItemMods(lowIlvlBow, { metaWeights: withWeaponMatrix });
    const accuracyMod = ranking.rankedMods.find((m) =>
      m.mod.rawText.includes('Accuracy Rating'),
    );
    const physMod = ranking.rankedMods.find((m) =>
      m.mod.rawText.includes('Physical Damage'),
    );
    const speedMod = ranking.rankedMods.find((m) =>
      m.mod.rawText.includes('Attack Speed'),
    );

    expect(accuracyMod?.explanation.synergyDelta).toBe(0);
    expect(accuracyMod?.explanation.synergyKind).toBe('neutral');
    expect(physMod?.explanation.synergyDelta ?? 0).toBeLessThan(0.6);
    expect(speedMod?.explanation.synergyDelta ?? 0).toBeLessThan(0.6);
  });
});
