import { describe, expect, it } from 'vitest';
import {
  MAGIC_ONLY_AFFIX_CATEGORIES,
  StatMatcher,
  computeAffixBalance,
  getMaxAffixSlots,
  parsePoE2Item,
  rankItemMods,
  type TradeStatCategory,
} from '../src/index.js';

const MOCK_STATS: TradeStatCategory[] = [
  {
    id: 'explicit',
    label: 'Explicit',
    entries: [
      { id: 'explicit.stat_life_flask_rec', text: '#% increased Amount Recovered', type: 'explicit' },
      { id: 'explicit.stat_flask_charges', text: '#% increased Charges gained', type: 'explicit' },
      { id: 'explicit.stat_charm_charges', text: '#% increased Charm Charges gained', type: 'explicit' },
      { id: 'explicit.stat_iir', text: '#% increased Rarity of Items found', type: 'explicit' },
      { id: 'explicit.stat_life', text: '+# to maximum Life', type: 'explicit' },
      { id: 'explicit.stat_fire_res', text: '+#% to Fire Resistance', type: 'explicit' },
      { id: 'explicit.stat_spell_dmg', text: '#% increased Spell Damage', type: 'explicit' },
      { id: 'explicit.stat_as', text: '#% increased Attack Speed', type: 'explicit' },
      { id: 'explicit.stat_cold_res', text: '+#% to Cold Resistance', type: 'explicit' },
      { id: 'explicit.stat_light_res', text: '+#% to Lightning Resistance', type: 'explicit' },
    ],
  },
  {
    id: 'implicit',
    label: 'Implicit',
    entries: [
      { id: 'implicit.stat_charm_slow', text: 'Used when you are affected by a Slow', type: 'implicit' },
    ],
  },
  {
    id: 'sanctum',
    label: 'Sanctum',
    entries: [
      { id: 'sanctum.stat_3096543632', text: '#% to Maximum Honour Resistance', type: 'sanctum' },
      { id: 'sanctum.stat_2287831219', text: '#% to Honour Resistance', type: 'sanctum' },
      { id: 'sanctum.stat_3970123360', text: '#% increased maximum Honour', type: 'sanctum' },
      { id: 'sanctum.stat_1680962389', text: '#% increased quantity of Relics dropped by Monsters', type: 'sanctum' },
    ],
  },
];

describe('Affix caps and empty slot counting across PoE2 categories', () => {
  const matcher = new StatMatcher(MOCK_STATS);

  it('caps Magic-only categories strictly at 1P / 1S regardless of rarity', () => {
    for (const cat of ['sanctum.relic', 'flask', 'flask.life', 'flask.mana', 'flask.charm']) {
      expect(MAGIC_ONLY_AFFIX_CATEGORIES.has(cat)).toBe(true);
      expect(getMaxAffixSlots(cat, 'Magic')).toEqual({ maxPrefixes: 1, maxSuffixes: 1 });
      expect(getMaxAffixSlots(cat, 'Rare')).toEqual({ maxPrefixes: 1, maxSuffixes: 1 });
      expect(getMaxAffixSlots(cat, 'Normal')).toEqual({ maxPrefixes: 0, maxSuffixes: 0 });
      expect(getMaxAffixSlots(cat, 'Unique')).toEqual({ maxPrefixes: 0, maxSuffixes: 0 });
    }
    expect(getMaxAffixSlots('jewel', 'Rare')).toEqual({ maxPrefixes: 2, maxSuffixes: 2 });
    expect(getMaxAffixSlots('jewel', 'Magic')).toEqual({ maxPrefixes: 1, maxSuffixes: 1 });
    expect(getMaxAffixSlots('armour.gloves', 'Rare')).toEqual({ maxPrefixes: 3, maxSuffixes: 3 });
    expect(getMaxAffixSlots('armour.gloves', 'Magic')).toEqual({ maxPrefixes: 1, maxSuffixes: 1 });
    expect(getMaxAffixSlots('map.waystone', 'Rare')).toEqual({ maxPrefixes: 3, maxSuffixes: 3 });
  });

  it('counts a Magic Sanctum Relic with 1P + 1S as full (0 empty prefixes, 0 empty suffixes)', () => {
    const rawRelic = [
      'Item Class: Relics',
      'Rarity: Magic',
      'Fortified Urn Relic of Resistance',
      '--------',
      'Item Level: 79',
      '--------',
      '{ Prefix Modifier "Fortified" (Tier: 1) }',
      '2(1-3)% to Maximum Honour Resistance',
      '{ Suffix Modifier "of Resistance" (Tier: 1) }',
      '32(25-35)% to Honour Resistance',
    ].join('\n');

    const item = parsePoE2Item(rawRelic, matcher);
    expect(item.category).toBe('sanctum.relic');
    expect(item.mods[0]!.section).toBe('sanctum');
    expect(item.mods[1]!.section).toBe('sanctum');
    expect(item.affixCounts).toEqual({
      prefixes: 1,
      suffixes: 1,
      maxPrefixes: 1,
      maxSuffixes: 1,
      emptyPrefixes: 0,
      emptySuffixes: 0,
      totalAffixes: 2,
      emptyAffixes: 0,
      estimated: false,
    });
  });

  it('infers 1P + 1S unambiguously for a 2-mod Sanctum Relic copied without decorators (Ctrl+C)', () => {
    const rawRelicSimple = [
      'Item Class: Sanctum Relic',
      'Rarity: Magic',
      'Enduring Amphora Relic of Resistance',
      '--------',
      'Item Level: 78',
      '--------',
      '25% increased maximum Honour',
      '30% to Honour Resistance',
    ].join('\n');

    const item = parsePoE2Item(rawRelicSimple, matcher);
    expect(item.category).toBe('sanctum.relic');
    expect(item.affixCounts).toEqual({
      prefixes: 1,
      suffixes: 1,
      maxPrefixes: 1,
      maxSuffixes: 1,
      emptyPrefixes: 0,
      emptySuffixes: 0,
      totalAffixes: 2,
      emptyAffixes: 0,
      estimated: false,
    });
  });

  it('reports 0 empty prefixes and 1 empty suffix for a 1-prefix Magic Sanctum Relic', () => {
    const rawRelicOnePrefix = [
      'Item Class: Relics',
      'Rarity: Magic',
      'Enduring Seal Relic',
      '--------',
      'Item Level: 80',
      '--------',
      '{ Prefix Modifier "Enduring" (Tier: 1) }',
      '25(20-30)% increased maximum Honour',
    ].join('\n');

    const item = parsePoE2Item(rawRelicOnePrefix, matcher);
    expect(item.affixCounts).toEqual({
      prefixes: 1,
      suffixes: 0,
      maxPrefixes: 1,
      maxSuffixes: 1,
      emptyPrefixes: 0,
      emptySuffixes: 1,
      totalAffixes: 1,
      emptyAffixes: 1,
      estimated: false,
    });
  });

  it('avoids misleading empty side slots when P/S classification is unknown on a 1-mod Relic', () => {
    const rawRelicUnknownSide = [
      'Item Class: Relics',
      'Rarity: Magic',
      'Enduring Incense Relic',
      '--------',
      'Item Level: 75',
      '--------',
      '25% increased maximum Honour',
    ].join('\n');

    const item = parsePoE2Item(rawRelicUnknownSide, matcher);
    expect(item.affixCounts).toEqual({
      prefixes: 0,
      suffixes: 0,
      maxPrefixes: 1,
      maxSuffixes: 1,
      emptyPrefixes: 0,
      emptySuffixes: 0,
      totalAffixes: 1,
      emptyAffixes: 1,
      estimated: true,
    });
  });

  it('counts Magic Charm, Life Flask, and Mana Flask with 2 mods as 0 empty slots', () => {
    const rawCharm = [
      'Item Class: Charms',
      'Rarity: Magic',
      'Bountiful Golden Charm of Plunder',
      '--------',
      'Lasts 3 Seconds',
      'Consumes 40 of 40 Charges on use',
      'Currently has 40 Charges',
      '--------',
      'Item Level: 78',
      '--------',
      '{ Implicit Modifier }',
      'Used when you are affected by a Slow',
      '--------',
      '{ Prefix Modifier "Bountiful" (Tier: 1) }',
      '25(20-30)% increased Charm Charges gained',
      '{ Suffix Modifier "of Plunder" (Tier: 1) }',
      '18(15-20)% increased Rarity of Items found',
    ].join('\n');

    const charm = parsePoE2Item(rawCharm, matcher);
    expect(charm.category).toBe('flask.charm');
    expect(charm.affixCounts).toEqual({
      prefixes: 1,
      suffixes: 1,
      maxPrefixes: 1,
      maxSuffixes: 1,
      emptyPrefixes: 0,
      emptySuffixes: 0,
      totalAffixes: 2,
      emptyAffixes: 0,
      estimated: false,
    });

    const rawLifeFlask = [
      'Item Class: Life Flasks',
      'Rarity: Magic',
      'Abundant Ultimate Life Flask of the Alchemist',
      '--------',
      'Recovers 920 Life over 3 Seconds',
      'Consumes 10 of 75 Charges on use',
      '--------',
      'Item Level: 76',
      '--------',
      '40% increased Amount Recovered',
      '25% increased Charges gained',
    ].join('\n');

    const lifeFlask = parsePoE2Item(rawLifeFlask, matcher);
    expect(lifeFlask.category).toBe('flask.life');
    expect(lifeFlask.affixCounts).toEqual({
      prefixes: 1,
      suffixes: 1,
      maxPrefixes: 1,
      maxSuffixes: 1,
      emptyPrefixes: 0,
      emptySuffixes: 0,
      totalAffixes: 2,
      emptyAffixes: 0,
      estimated: false,
    });

    const rawManaFlask = [
      'Item Class: Mana Flasks',
      'Rarity: Magic',
      'Abundant Ultimate Mana Flask of the Alchemist',
      '--------',
      'Recovers 420 Mana over 3 Seconds',
      'Consumes 10 of 75 Charges on use',
      '--------',
      'Item Level: 76',
      '--------',
      '{ Prefix Modifier "Abundant" (Tier: 1) }',
      '40(35-45)% increased Amount Recovered',
      '{ Suffix Modifier "of the Alchemist" (Tier: 1) }',
      '25(20-30)% increased Charges gained',
    ].join('\n');

    const manaFlask = parsePoE2Item(rawManaFlask, matcher);
    expect(manaFlask.category).toBe('flask.mana');
    expect(manaFlask.affixCounts).toEqual({
      prefixes: 1,
      suffixes: 1,
      maxPrefixes: 1,
      maxSuffixes: 1,
      emptyPrefixes: 0,
      emptySuffixes: 0,
      totalAffixes: 2,
      emptyAffixes: 0,
      estimated: false,
    });
  });

  it('keeps 2P/2S on Jewels (including Time-Lost) and 3P/3S on Rare standard gear (1P/1S on Magic gear)', () => {
    const rawTimeLostJewel = [
      'Item Class: Jewels',
      'Rarity: Rare',
      'Fulgent Joy',
      'Time-Lost Emerald',
      '--------',
      'Item Level: 80',
      '--------',
      '{ Prefix Modifier "Arcing" (Tier: 1) }',
      '14(10-16)% increased Spell Damage',
      '{ Suffix Modifier "of Quickening" (Tier: 1) }',
      '5(4-6)% increased Attack Speed',
    ].join('\n');

    const jewel = parsePoE2Item(rawTimeLostJewel, matcher);
    expect(jewel.category).toBe('jewel');
    expect(jewel.affixCounts).toEqual({
      prefixes: 1,
      suffixes: 1,
      maxPrefixes: 2,
      maxSuffixes: 2,
      emptyPrefixes: 1,
      emptySuffixes: 1,
      totalAffixes: 2,
      emptyAffixes: 2,
      estimated: false,
    });
    const jewelBalance = computeAffixBalance(jewel, rankItemMods(jewel).rankedMods);
    expect(jewelBalance?.prefixes.max).toBe(2);
    expect(jewelBalance?.suffixes.max).toBe(2);

    const rawRareGloves = [
      'Item Class: Gloves',
      'Rarity: Rare',
      'Beast Grip',
      'Vaal Gloves',
      '--------',
      'Item Level: 82',
      '--------',
      '{ Prefix Modifier "Vigorous" (Tier: 1) }',
      '+85(80-89) to maximum Life',
      '{ Suffix Modifier "of the Dragon" (Tier: 1) }',
      '+40(36-40)% to Fire Resistance',
      '{ Suffix Modifier "of the Walrus" (Tier: 1) }',
      '+40(36-40)% to Cold Resistance',
      '{ Suffix Modifier "of the Storm" (Tier: 1) }',
      '+40(36-40)% to Lightning Resistance',
    ].join('\n');

    const rareGloves = parsePoE2Item(rawRareGloves, matcher);
    expect(rareGloves.affixCounts).toEqual({
      prefixes: 1,
      suffixes: 3,
      maxPrefixes: 3,
      maxSuffixes: 3,
      emptyPrefixes: 2,
      emptySuffixes: 0,
      totalAffixes: 4,
      emptyAffixes: 2,
      estimated: false,
    });

    const rawMagicRing = [
      'Item Class: Rings',
      'Rarity: Magic',
      'Vigorous Gold Ring',
      '--------',
      'Item Level: 80',
      '--------',
      '{ Prefix Modifier "Vigorous" (Tier: 1) }',
      '+85(80-89) to maximum Life',
    ].join('\n');

    const magicRing = parsePoE2Item(rawMagicRing, matcher);
    expect(magicRing.affixCounts).toEqual({
      prefixes: 1,
      suffixes: 0,
      maxPrefixes: 1,
      maxSuffixes: 1,
      emptyPrefixes: 0,
      emptySuffixes: 1,
      totalAffixes: 1,
      emptyAffixes: 1,
      estimated: false,
    });
  });

  it('uses actual max total slots in affix balance tooltip when full (Jewel 4/4, Gear 6/6)', () => {
    const rawFullJewel = [
      'Item Class: Jewels',
      'Rarity: Rare',
      'Soul Spark',
      'Ruby',
      '--------',
      'Item Level: 79',
      '--------',
      '{ Prefix Modifier "A" (Tier: 1) }',
      '14(10-16)% increased Spell Damage',
      '{ Prefix Modifier "B" (Tier: 1) }',
      '+40(35-45) to maximum Life',
      '{ Suffix Modifier "C" (Tier: 1) }',
      '5(4-6)% increased Attack Speed',
      '{ Suffix Modifier "D" (Tier: 1) }',
      '+12(10-14)% to Fire Resistance',
    ].join('\n');

    const fullJewel = parsePoE2Item(rawFullJewel, matcher);
    const balance = computeAffixBalance(fullJewel, rankItemMods(fullJewel).rankedMods, 'fr');
    expect(balance?.prefixes.max).toBe(2);
    expect(balance?.suffixes.max).toBe(2);
    expect(balance?.craftTooltip).toContain('aucun slot libre (4/4)');
    expect(balance?.craftTooltip).not.toContain('(6/6)');
  });
});
