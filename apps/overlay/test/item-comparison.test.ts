import { describe, expect, it } from 'vitest';
import {
  StatMatcher,
  parsePoE2Item,
  rankItemMods,
  type TradeListing,
  type TradeStatCategory,
} from '@poe2-pricecheck/core';
import { computeListingComparison } from '../src/utils/item-comparison.js';

const TEST_STATS: TradeStatCategory[] = [
  {
    id: 'explicit',
    entries: [
      { id: 'explicit.stat_3299347043', text: '# to maximum Life', type: 'explicit' },
      { id: 'explicit.stat_3372524247', text: '#% to Fire Resistance', type: 'explicit' },
      { id: 'explicit.stat_4220027924', text: '#% to Cold Resistance', type: 'explicit' },
      { id: 'explicit.stat_4080418644', text: '# to Strength', type: 'explicit' },
      { id: 'explicit.stat_1940865751', text: 'Adds # to # Physical Damage', type: 'explicit' },
      { id: 'explicit.stat_210067635', text: '#% increased Attack Speed', type: 'explicit' },
    ],
  },
];

const matcher = new StatMatcher(TEST_STATS);

describe('computeListingComparison', () => {
  it('computes weapon pDPS/DPS/APS diffs and corrupted state discrepancy', () => {
    const rawBow = `Item Class: Bows
Rarity: Rare
Pain Blast
Composite Bow
--------
Quality: +20% (augmented)
Physical Damage: 50-100 (augmented)
Attacks per Second: 1.40
--------
Item Level: 75
--------
{ Prefix Modifier "Heavy" (Tier: 4) — Physical, Damage, Attack }
Adds 10(8-12) to 20(16-24) Physical Damage`;

    const currentItem = parsePoE2Item(rawBow, matcher);
    const currentRanking = rankItemMods(currentItem);
    // Current pDPS = ((50 + 100) / 2) * 1.40 = 105, APS = 1.40

    const listedBow: TradeListing = {
      id: 'w1',
      indexed: '2026-12-16T18:00:00Z',
      indexedMs: Date.parse('2026-12-16T18:00:00Z'),
      accountName: 'BowSeller#1',
      onlineStatus: 'securable',
      item: {
        typeLine: 'Composite Bow',
        ilvl: 78,
        corrupted: true,
        extended: { pdps: 117, dps: 117 },
      },
      itemDetails: {
        typeLine: 'Composite Bow',
        rarity: 'Rare',
        ilvl: 78,
        corrupted: true,
        fractured: false,
        properties: [
          { name: 'pDPS', value: '117' },
          { name: 'DPS', value: '117' },
          { name: 'Attacks per Second', value: '1.30' },
        ],
        implicitMods: [],
        enchantMods: [],
        fracturedMods: [],
        explicitMods: ['Adds 12 to 24 Physical Damage'],
        desecratedMods: [],
        craftedMods: [],
        runeMods: [],
      },
    };

    const diff = computeListingComparison(currentItem, listedBow, currentRanking);
    expect(diff.isWeapon).toBe(true);

    const pdps = diff.statDiffs.find((s) => s.key === 'pdps');
    expect(pdps).toEqual({
      key: 'pdps',
      label: 'pDPS',
      listedDisplay: '117',
      deltaDisplay: '+12',
      tone: 'pos',
    });

    const aps = diff.statDiffs.find((s) => s.key === 'aps');
    expect(aps).toEqual({
      key: 'aps',
      label: 'APS',
      listedDisplay: '1.30',
      deltaDisplay: '-0.10',
      tone: 'neg',
    });

    expect(diff.stateDiffs.find((s) => s.key === 'corrupted')?.text).toBe('Corrupted');
    expect(diff.stateDiffs.find((s) => s.key === 'ilvl')?.text).toBe('iLvl 78 (+3)');
  });

  it('computes armour/jewelry Life, Ele Res, defences, and open affix slot diffs while omitting 0 stats', () => {
    const rawChest = `Item Class: Body Armours
Rarity: Rare
Bramble Shell
Vaal Cuirass
--------
Quality: +20% (augmented)
Armour: 420 (augmented)
--------
Item Level: 78
--------
{ Prefix Modifier "Vigorous" (Tier: 2) — Life }
+70(60-79) to maximum Life
{ Suffix Modifier "of the Dragon" (Tier: 2) — Fire, Elemental, Resistance }
+40(36-40)% to Fire Resistance`;

    const currentItem = parsePoE2Item(rawChest, matcher);
    const currentRanking = rankItemMods(currentItem);
    // Current: 70 Life, 40 Ele Res, 420 Armour, 0 Ev, 0 ES, 4 open slots (6 - 2)

    const listedChest: TradeListing = {
      id: 'a1',
      indexed: '2026-12-16T18:00:00Z',
      indexedMs: Date.parse('2026-12-16T18:00:00Z'),
      accountName: 'ArmourSeller#2',
      onlineStatus: 'securable',
      item: {
        typeLine: 'Vaal Cuirass',
        ilvl: 78,
        corrupted: false,
        extended: { ar: 450 },
      },
      itemDetails: {
        typeLine: 'Vaal Cuirass',
        rarity: 'Rare',
        ilvl: 78,
        corrupted: false,
        fractured: false,
        properties: [{ name: 'Armour', value: '450' }],
        implicitMods: [],
        enchantMods: [],
        fracturedMods: [],
        explicitMods: [
          '+80 to maximum Life',
          '+10 to Strength', // +20 Life in PoE2 -> total 100 Life
          '+30% to Cold Resistance',
          '+15% to all Elemental Resistances', // +45 Ele Res -> total 75 Ele Res
        ],
        desecratedMods: [],
        craftedMods: [],
        runeMods: [],
        extendedMods: {
          explicit: [
            { tier: 'P1' },
            { tier: 'S3' },
            { tier: 'S2' },
            { tier: 'S1' },
          ], // 4 affixes -> 2 open slots (vs 4 open on current)
        },
      },
    };

    const diff = computeListingComparison(currentItem, listedChest, currentRanking, 'fr');
    expect(diff.isWeapon).toBe(false);

    expect(diff.statDiffs.find((s) => s.key === 'life')).toEqual({
      key: 'life',
      label: 'Vie',
      listedDisplay: '100',
      deltaDisplay: '+30',
      tone: 'pos',
    });
    expect(diff.statDiffs.find((s) => s.key === 'ele_res')).toEqual({
      key: 'ele_res',
      label: 'Ele Res',
      listedDisplay: '75%',
      deltaDisplay: '+35',
      tone: 'pos',
    });
    expect(diff.statDiffs.find((s) => s.key === 'ar')).toEqual({
      key: 'ar',
      label: 'Armour',
      listedDisplay: '450',
      deltaDisplay: '+30',
      tone: 'pos',
    });
    // Evasion & ES are 0 on both items -> must be omitted
    expect(diff.statDiffs.find((s) => s.key === 'ev')).toBeUndefined();
    expect(diff.statDiffs.find((s) => s.key === 'es')).toBeUndefined();

    // Corrupted and iLvl match -> omitted; Open slots differ (2 vs 4 -> -2)
    expect(diff.stateDiffs.find((s) => s.key === 'corrupted')).toBeUndefined();
    expect(diff.stateDiffs.find((s) => s.key === 'ilvl')).toBeUndefined();
    expect(diff.stateDiffs.find((s) => s.key === 'open_slots')).toEqual({
      key: 'open_slots',
      text: 'Slots 2 (-2)',
      tone: 'neg',
      tooltip: "Slots d'affixes ouverts : 2 sur l'offre vs 4 sur votre objet",
    });
  });
});
