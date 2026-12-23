import { describe, expect, it } from 'vitest';
import {
  StatMatcher,
  VALID_TRADE2_CATEGORIES,
  normalizeItemCategory,
  parsePoE2Item,
  type TradeStatCategory,
} from '../src/index.js';

const STATS: TradeStatCategory[] = [
  {
    id: 'explicit',
    label: 'Explicit',
    entries: [
      { id: 'explicit.stat_587431675', text: '#% increased Critical Hit Chance', type: 'explicit' },
      { id: 'explicit.stat_2375316951', text: '#% increased Critical Hit Chance', type: 'explicit' },
      { id: 'explicit.stat_681332047', text: '#% increased Attack Speed', type: 'explicit' },
      { id: 'explicit.stat_210067635', text: '#% increased Attack Speed (Local)', type: 'explicit' },
      { id: 'explicit.stat_2886964002', text: '#% more Spell Damage', type: 'explicit' },
      { id: 'explicit.stat_586295982', text: '#% more Spell Damage', type: 'explicit' },
      { id: 'explicit.stat_3217704906', text: '#% more Spell Damage', type: 'explicit' },
      { id: 'explicit.stat_1509134228', text: '#% increased Physical Damage', type: 'explicit' },
      { id: 'explicit.stat_691932474', text: '# to Accuracy Rating (Local)', type: 'explicit' },
      { id: 'explicit.stat_1263695895', text: '#% increased Light Radius', type: 'explicit' },
      { id: 'explicit.stat_1062208444', text: '#% increased Armour (Local)', type: 'explicit' },
      { id: 'explicit.stat_3299347043', text: '+# to maximum Life', type: 'explicit' },
    ],
  },
  {
    id: 'implicit',
    label: 'Implicit',
    entries: [
      { id: 'implicit.stat_1416292992', text: 'Has # Charm Slot', type: 'implicit' },
    ],
  },
  {
    id: 'sanctum',
    label: 'Sanctum',
    entries: [
      {
        id: 'sanctum.stat_386901949',
        text: 'An additional Room is revealed on the Trial Map',
        type: 'sanctum',
      },
    ],
  },
];

describe('Live Trade2 audit regression fixes', () => {
  const matcher = new StatMatcher(STATS);

  it('disambiguates local vs global Critical Hit Chance and Attack Speed (including reduced)', () => {
    expect(
      matcher.matchText('54% increased Critical Hit Chance', {
        sectionCategory: 'explicit',
        itemCategory: 'weapon.crossbow',
      })?.statId,
    ).toBe('explicit.stat_2375316951');

    expect(
      matcher.matchText('25% increased Critical Hit Chance', {
        sectionCategory: 'explicit',
        itemCategory: 'accessory.ring',
      })?.statId,
    ).toBe('explicit.stat_587431675');

    const reducedAs = matcher.matchText('10% reduced Attack Speed', {
      sectionCategory: 'explicit',
      itemCategory: 'weapon.twomace',
    });
    expect(reducedAs?.statId).toBe('explicit.stat_210067635');
    expect(reducedAs?.invertedSign).toBe(true);
    expect(reducedAs?.values[0]?.value).toBe(-10);
  });

  it('disambiguates #% more Spell Damage for wand, focus, and staff', () => {
    expect(
      matcher.matchText('53% more Spell Damage', {
        sectionCategory: 'explicit',
        itemCategory: 'weapon.wand',
      })?.statId,
    ).toBe('explicit.stat_586295982');

    expect(
      matcher.matchText('15% more Spell Damage', {
        sectionCategory: 'explicit',
        itemCategory: 'armour.focus',
      })?.statId,
    ).toBe('explicit.stat_3217704906');

    expect(
      matcher.matchText('74% more Spell Damage', {
        sectionCategory: 'explicit',
        itemCategory: 'weapon.staff',
      })?.statId,
    ).toBe('explicit.stat_2886964002');
  });

  it('deduplicates non-adjacent hybrid modifier blocks sharing name + tier (no false P4/S4)', () => {
    const raw = [
      'Item Class: Bows',
      'Rarity: Rare',
      'Hate Thunder',
      'Dualstring Bow',
      '--------',
      'Item Level: 81',
      '--------',
      '{ Prefix Modifier "Mercenary\'s" (Tier: 5) }',
      '36% increased Physical Damage',
      '{ Suffix Modifier "of Radiance" (Tier: 1) }',
      '+130 to Accuracy Rating',
      '{ Prefix Modifier "Mercenary\'s" (Tier: 5) }',
      '+130 to Accuracy Rating',
      '{ Suffix Modifier "of Radiance" (Tier: 1) }',
      '15% increased Light Radius',
    ].join('\n');

    const item = parsePoE2Item(raw, matcher);
    expect(item.affixCounts.prefixes).toBe(1);
    expect(item.affixCounts.suffixes).toBe(1);
    expect(item.affixCounts.emptyPrefixes).toBe(2);
    expect(item.affixCounts.emptySuffixes).toBe(2);
  });

  it('counts stacked double-affix decorator headers without reporting a false empty prefix', () => {
    const raw = [
      'Item Class: Body Armours',
      'Rarity: Rare',
      'Loath Shell',
      'Vaal Cuirass',
      '--------',
      'Item Level: 80',
      '--------',
      '{ Prefix Modifier "Buttressed" (Tier: 5) }',
      '{ Prefix Modifier "Octopus\'" (Tier: 2) }',
      '99% increased Armour',
      '{ Prefix Modifier "Rapturous" (Tier: 2) }',
      '+254 to maximum Life',
    ].join('\n');

    const item = parsePoE2Item(raw, matcher);
    expect(item.affixCounts.prefixes).toBe(3);
    expect(item.affixCounts.emptyPrefixes).toBe(0);
  });

  it('supports corrupted 8-mod Waystone (P4/S4) without divergence or false empties', () => {
    const lines = [
      'Item Class: Waystones',
      'Rarity: Rare',
      'Graven Compass',
      'Waystone (Tier 15)',
      '--------',
      'Item Level: 81',
      '--------',
      '{ Prefix Modifier "A" (Tier: 1) }',
      '36% increased Physical Damage',
      '{ Prefix Modifier "B" (Tier: 1) }',
      '37% increased Physical Damage',
      '{ Prefix Modifier "C" (Tier: 1) }',
      '38% increased Physical Damage',
      '{ Prefix Modifier "D" (Tier: 1) }',
      '39% increased Physical Damage',
      '{ Suffix Modifier "E" (Tier: 1) }',
      '15% increased Light Radius',
      '{ Suffix Modifier "F" (Tier: 1) }',
      '16% increased Light Radius',
      '{ Suffix Modifier "G" (Tier: 1) }',
      '17% increased Light Radius',
      '{ Suffix Modifier "H" (Tier: 1) }',
      '18% increased Light Radius',
      '--------',
      'Corrupted',
    ].join('\n');

    const item = parsePoE2Item(lines, matcher);
    expect(item.affixCounts.prefixes).toBe(4);
    expect(item.affixCounts.suffixes).toBe(4);
    expect(item.affixCounts.maxPrefixes).toBe(4);
    expect(item.affixCounts.maxSuffixes).toBe(4);
    expect(item.affixCounts.emptyPrefixes).toBe(0);
    expect(item.affixCounts.emptySuffixes).toBe(0);
  });

  it('matches singular/plural Charm Slots, Sanctum additional Rooms revealed, and wombgift category', () => {
    expect(
      matcher.matchText('Has 2 Charm Slots (implicit)', {
        sectionCategory: 'implicit',
        itemCategory: 'accessory.belt',
      })?.statId,
    ).toBe('implicit.stat_1416292992');

    expect(
      matcher.matchText('Has 1 Charm Slot (implicit)', {
        sectionCategory: 'implicit',
        itemCategory: 'accessory.belt',
      })?.statId,
    ).toBe('implicit.stat_1416292992');

    const roomsMatch = matcher.matchText('2 additional Rooms are revealed on the Trial Map', {
      sectionCategory: 'sanctum',
      itemCategory: 'sanctum.relic',
    });
    expect(roomsMatch?.statId).toBe('sanctum.stat_386901949');
    expect(roomsMatch?.values[0]?.value).toBe(2);

    expect(normalizeItemCategory('Wombgifts', 'Normal', 'Ornate Wombgift')).toBe('wombgift');
    expect(normalizeItemCategory('', 'Normal', 'Ornate Wombgift')).toBe('wombgift');
    expect(VALID_TRADE2_CATEGORIES.has('wombgift')).toBe(true);
  });
});
