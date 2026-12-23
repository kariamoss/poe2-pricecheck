import { describe, expect, it } from 'vitest';
import {
  StatMatcher,
  buildTradeQuery,
  estimatePrice,
  parsePoE2Item,
  rankItemMods,
  type CurrencyRatesSnapshot,
  type TradeListing,
  type TradeStatCategory,
} from '@poe2-pricecheck/core';
import {
  applyTolerancePreset,
  buildFilterOverrides,
  buildInitialFilterRows,
  classifyFreshness,
  findMedianGroupKey,
  formatAgeExact,
  getIncludedParentLabelsMap,
  groupMarketListings,
  toggleFilterRow,
} from '../src/utils/filter-state.js';

const TEST_STATS: TradeStatCategory[] = [
  {
    id: 'explicit',
    entries: [
      {
        id: 'explicit.stat_1241625305',
        text: '#% increased Damage with Bow Skills',
        type: 'explicit',
      },
      {
        id: 'explicit.stat_3032590688',
        text: 'Adds # to # Physical Damage to Attacks',
        type: 'explicit',
      },
      {
        id: 'explicit.stat_1573130764',
        text: 'Adds # to # Fire Damage to Attacks',
        type: 'explicit',
      },
    ],
  },
  {
    id: 'fractured',
    entries: [
      {
        id: 'fractured.stat_1241625305',
        text: '#% increased Damage with Bow Skills',
        type: 'fractured',
      },
    ],
  },
];

const matcher = new StatMatcher(TEST_STATS);

const NOW_MS = Date.parse('2026-12-15T02:00:00Z');
const RATES: CurrencyRatesSnapshot = {
  league: 'Conquerors of Wraeclast',
  ratesInExalted: { exalted: 1, divine: 150, chaos: 6 },
  divineInExalted: 150,
  chaosInExalted: 6,
  divineInChaos: 25,
  fetchedAt: NOW_MS,
  source: 'cache',
};

describe('Overlay filter-state & market sorting', () => {
  it('Fate Barb (Sacral Quiver, allowWeight2=false): never double-selects Σ pseudo + raw P8/P7 mods and supports mutual exclusion', () => {
    const rawQuiver = `Item Class: Quivers
Rarity: Rare
Fate Barb
Sacral Quiver
--------
Requires: Level 24
--------
Item Level: 28
--------
{ Fractured Prefix Modifier "Archer's" (Tier: 4) — Damage, Attack }
23(20-29)% increased Damage with Bow Skills (fractured)
{ Prefix Modifier "Heavy" (Tier: 8) — Damage, Physical, Attack }
Adds 2(1-2) to 4(3-5) Physical Damage to Attacks
{ Prefix Modifier "Heated" (Tier: 7) — Damage, Elemental, Fire, Attack }
Adds 5(4-6) to 9(8-10) Fire Damage to Attacks`;

    const item = parsePoE2Item(rawQuiver, matcher);
    const ranking = rankItemMods(item);

    // Core ranking must never include both a pseudo and its source mod
    const coreSelectedIds = ranking.selectedFilters.map((f) => f.id);
    expect(coreSelectedIds).toHaveLength(3);
    expect(coreSelectedIds).not.toContain('explicit.stat_3032590688');
    expect(coreSelectedIds).not.toContain('explicit.stat_1573130764');

    // Unauthenticated query (allowWeight2=false) simplifies weight2 pseudos to direct stats
    const built = buildTradeQuery(item, ranking, {
      allowWeight2: false,
      fuzzyPct: 0,
      tradeStats: TEST_STATS,
    });
    expect(built.appliedFilters.filter((f) => f.kind !== 'misc')).toHaveLength(3);

    // UI initial filter rows must have EXACTLY 3 active filters (no Σ + P8/P7 duplicate!)
    const rows = buildInitialFilterRows(item, ranking, built.appliedFilters, 0, 'fr');
    const enabledRows = rows.filter((r) => r.enabled);
    expect(enabledRows).toHaveLength(3);
    expect(enabledRows.filter((r) => r.group === 'pseudo')).toHaveLength(2);
    expect(enabledRows.filter((r) => r.group === 'mod')).toHaveLength(1);

    // Raw P8/P7 mod rows are unchecked and highlighted with → Dégâts Phys. / → Dégâts Élem.
    const fracRow = rows.find((r) => r.group === 'mod' && r.section === 'fractured')!;
    expect(fracRow.badge).toEqual({ text: 'Frac P4', variant: 'fractured' });

    const p8Row = rows.find((r) => r.group === 'mod' && r.id === 'explicit.stat_3032590688')!;
    const p7Row = rows.find((r) => r.group === 'mod' && r.id === 'explicit.stat_1573130764')!;
    expect(p8Row.enabled).toBe(false);
    expect(p7Row.enabled).toBe(false);

    const includedMap = getIncludedParentLabelsMap(rows, 'fr');
    expect(includedMap.get(p8Row.rowKey)).toEqual(['-> Dégâts Phys.']);
    expect(includedMap.get(p7Row.rowKey)).toEqual(['-> Dégâts Élem.']);

    // Rebuilding query from initial rows preserves all 3 filters cleanly
    const rerunBuilt = buildTradeQuery(item, ranking, {
      allowWeight2: false,
      fuzzyPct: 0,
      overrides: buildFilterOverrides(rows),
      tradeStats: TEST_STATS,
    });
    expect(rerunBuilt.appliedFilters.filter((f) => f.kind !== 'misc')).toHaveLength(3);

    // Mutual exclusion on click: enabling raw P8 unchecks parent Σ Phys, and enabling Σ Phys unchecks P8
    const toggledP8 = toggleFilterRow(rows, p8Row.rowKey);
    const sigmaPhysKey = 'pseudo:pseudo.pseudo_adds_physical_damage_to_attacks';
    expect(toggledP8.find((r) => r.rowKey === p8Row.rowKey)?.enabled).toBe(true);
    expect(toggledP8.find((r) => r.rowKey === sigmaPhysKey)?.enabled).toBe(false);
    expect(toggledP8.filter((r) => r.enabled)).toHaveLength(3);

    const toggledSigmaBack = toggleFilterRow(toggledP8, sigmaPhysKey);
    expect(toggledSigmaBack.find((r) => r.rowKey === sigmaPhysKey)?.enabled).toBe(true);
    expect(toggledSigmaBack.find((r) => r.rowKey === p8Row.rowKey)?.enabled).toBe(false);
    expect(toggledSigmaBack.filter((r) => r.enabled)).toHaveLength(3);
  });

  it('sorts MARCHÉ grouped tiers by Exalted equivalent ascending (5 ex < 4 chaos 24 ex < 17 chaos 102 ex)', () => {
    const mk = (id: string, amount: number, currency: string): TradeListing => ({
      id,
      indexed: new Date(NOW_MS - 3_600_000).toISOString(),
      indexedMs: NOW_MS - 3_600_000,
      accountName: `seller_${id}#1234`,
      onlineStatus: 'securable',
      price: { type: '~b/o', amount, currency },
    });

    // Deliberately unsorted Trade2 API order: 4 chaos (24 ex), 17 chaos (102 ex), 5 ex (5 ex)
    const listings = [mk('a', 4, 'chaos'), mk('b', 17, 'chaos'), mk('c', 5, 'exalted')];
    const est = estimatePrice(listings, RATES, {
      status: 'securable',
      totalHits: 3,
      ladderStep: 1,
      nowMs: NOW_MS,
    });

    const groups = groupMarketListings(
      listings,
      est.evaluatedListings,
      RATES,
      [],
      NOW_MS,
    );

    expect(groups.map((g) => g.displayPrice)).toEqual(['5 ex', '4 chaos', '17 chaos']);
    expect(groups.map((g) => g.priceInExalted)).toEqual([5, 24, 102]);
  });

  it('exposes clickable Empty Prefix/Suffix, Base, iLvl, and Rarity crafter rows in filter-state', () => {
    const rawQuiver = `Item Class: Quivers
Rarity: Rare
Fate Barb
Sacral Quiver
--------
Item Level: 78
--------
{ Prefix Modifier "Heavy" (Tier: 8) — Damage, Physical, Attack }
Adds 2 to 4 Physical Damage to Attacks
{ Suffix Modifier "of the Flame" (Tier: 7) — Elemental, Fire, Damage, Attack }
Adds 5 to 9 Fire Damage to Attacks`;

    const item = parsePoE2Item(rawQuiver, matcher);
    const ranking = rankItemMods(item);
    const built = buildTradeQuery(item, ranking, { allowWeight2: false });
    const rows = buildInitialFilterRows(item, ranking, built.appliedFilters, 0, 'fr');

    const baseRow = rows.find((r) => r.id === 'type.base');
    const ilvlRow = rows.find((r) => r.id === 'type.ilvl');
    const rarityRow = rows.find((r) => r.id === 'type.rarity');
    const emptyPref = rows.find((r) => r.id === 'pseudo.pseudo_number_of_empty_prefix_mods');
    const emptySuff = rows.find((r) => r.id === 'pseudo.pseudo_number_of_empty_suffix_mods');

    expect(baseRow?.enabled).toBe(false);
    expect(ilvlRow?.enabled).toBe(false);
    expect(ilvlRow?.min).toBe('78');
    expect(rarityRow?.optionValue).toBe('nonunique');
    expect(emptyPref?.enabled).toBe(false);
    expect(emptyPref?.selectable).toBe(true);
    expect(emptyPref?.min).toBe('2');
    expect(emptySuff?.min).toBe('2');

    // Toggle Empty Prefix, Base, iLvl on -> apply -10% tolerance -> bounds on affix/type rows stay exact!
    let next = toggleFilterRow(rows, 'affix:empty_prefix');
    next = toggleFilterRow(next, 'type:base');
    next = toggleFilterRow(next, 'type:ilvl');
    const tol = applyTolerancePreset('fuzzy10', next);

    expect(tol.rows.find((r) => r.id === 'type.ilvl')?.min).toBe('78');
    expect(
      tol.rows.find((r) => r.id === 'pseudo.pseudo_number_of_empty_prefix_mods')?.min,
    ).toBe('2');

    const overrides = buildFilterOverrides(tol.rows);
    expect(overrides).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'type.base', enabled: true }),
        expect.objectContaining({ id: 'type.ilvl', enabled: true, min: 78 }),
        expect.objectContaining({ id: 'type.rarity', enabled: true, option: 'nonunique' }),
        expect.objectContaining({
          id: 'pseudo.pseudo_number_of_empty_prefix_mods',
          enabled: true,
          min: 2,
        }),
      ]),
    );
  });

  it('marks "Desecrated Prefix" as section desecrated, unrevealed, with green Des P badge', () => {
    const rawRing = `Item Class: Rings
Rarity: Rare
Foe Coil
Prismatic Ring
--------
Item Level: 35
--------
{ Prefix Modifier }
Desecrated Prefix`;

    const item = parsePoE2Item(rawRing, matcher);
    const ranking = rankItemMods(item);
    const built = buildTradeQuery(item, ranking, { allowWeight2: false });
    const rows = buildInitialFilterRows(item, ranking, built.appliedFilters, 0, 'fr');

    const desRow = rows.find((r) => r.group === 'mod' && r.label === 'Desecrated Prefix');
    expect(desRow).toBeDefined();
    expect(desRow?.section).toBe('desecrated');
    expect(desRow?.unrevealed).toBe(true);
    expect(desRow?.selectable).toBe(false);
    expect(desRow?.badge).toEqual({ text: 'Des P', variant: 'desecrated' });
  });

  it('disables unmapped mods with explicit tooltip "Stat non reconnue par Trade2"', () => {
    const rawJewel = `Item Class: Jewels
Rarity: Rare
Mystery Shard
Ruby
--------
Item Level: 75
--------
{ Prefix Modifier "Exotic" (Tier: 1) }
Some Unknown Exotic Stat 42%`;

    const item = parsePoE2Item(rawJewel, matcher);
    const ranking = rankItemMods(item);
    const built = buildTradeQuery(item, ranking, { allowWeight2: false });
    const rows = buildInitialFilterRows(item, ranking, built.appliedFilters, 0, 'fr');

    const unknownRow = rows.find((r) => r.group === 'mod' && /Mystery|Unknown/i.test(r.label));
    expect(unknownRow).toBeDefined();
    expect(unknownRow?.selectable).toBe(false);
    expect(unknownRow?.enabled).toBe(false);
    expect(unknownRow?.scoreTooltip).toBe('Stat non reconnue par Trade2');
  });

  it('detects single-seller clusters, stale underpriced anomalies, freshness tiers, median group, and sorts tier entries newest-first', () => {
    const mk = (
      id: string,
      amount: number,
      currency: string,
      accountName: string,
      ageHours: number,
    ): TradeListing => ({
      id,
      indexed: new Date(NOW_MS - ageHours * 3_600_000).toISOString(),
      indexedMs: NOW_MS - ageHours * 3_600_000,
      accountName,
      onlineStatus: 'securable',
      price: { type: '~b/o', amount, currency },
    });

    const listings = [
      // 1 isolated underpriced offer: 3 ex (< 40% of 20 ex) and 3h old (>= 2h)
      mk('underpriced', 3, 'exalted', 'baiter#1', 3),
      // 2 offers at 10 ex from the SAME seller (older listed first, newer second)
      mk('cluster-old', 10, 'exalted', 'Fixer#99', 5),
      mk('cluster-new', 10, 'exalted', 'Fixer#99', 0.25),
      // 2 offers at 20 ex from different sellers (median tier)
      mk('med-1', 20, 'exalted', 'SellerA#1', 2),
      mk('med-2', 20, 'exalted', 'SellerB#2', 26),
    ];

    const est = estimatePrice(listings, RATES, {
      status: 'securable',
      totalHits: 5,
      ladderStep: 1,
      nowMs: NOW_MS,
    });

    const groups = groupMarketListings(
      listings,
      est.evaluatedListings,
      RATES,
      [],
      NOW_MS,
      20,
    );

    const gUnder = groups.find((g) => g.amount === 3)!;
    const gCluster = groups.find((g) => g.amount === 10)!;
    const gMedian = groups.find((g) => g.amount === 20)!;

    expect(gUnder.isUnderpricedAnomaly).toBe(true);
    expect(gUnder.isSingleSellerCluster).toBe(false);
    expect(gUnder.boNote).toBe('~b/o 3 exalted');
    expect(gUnder.freshness).toBe('recent'); // 3h -> 30m-6h gold

    expect(gCluster.isSingleSellerCluster).toBe(true);
    expect(gCluster.uniqueSellers).toBe(1);
    expect(gCluster.freshness).toBe('fresh'); // minAge 0.25h (< 30m) -> green
    // Entries sorted newest -> oldest
    expect(gCluster.entries.map((e) => e.listing.id)).toEqual(['cluster-new', 'cluster-old']);

    expect(gMedian.isSingleSellerCluster).toBe(false);
    expect(gMedian.uniqueSellers).toBe(2);
    expect(findMedianGroupKey(groups, 20)).toBe(gMedian.key);

    expect(classifyFreshness(0.2)).toBe('fresh');
    expect(classifyFreshness(2)).toBe('recent');
    expect(classifyFreshness(12)).toBe('aging');
    expect(classifyFreshness(25)).toBe('stale');

    expect(formatAgeExact(0.25, 'fr')).toBe('15 min');
    expect(formatAgeExact(2.25, 'fr')).toBe('2h 15m');
    expect(formatAgeExact(27, 'fr')).toBe('1j 3h');
  });

  it('badges "Grants Skill: ..." lines as Skill (implicit style) instead of generic Mod', () => {
    const skillMatcher = new StatMatcher([
      ...TEST_STATS,
      {
        id: 'skill',
        entries: [
          {
            id: 'skill.stat_skeletal_warrior',
            text: 'Grants Skill: Level # Skeletal Warrior',
            type: 'skill',
          },
        ],
      },
    ]);
    const rawSceptre = `Item Class: Sceptres
Rarity: Rare
Spirit Call
Rattling Sceptre
--------
Item Level: 75
--------
Grants Skill: Level 12 Skeletal Warrior
--------
{ Prefix Modifier "Vigorous" (Tier: 1) — Life }
+90(85-99) to maximum Life`;

    const item = parsePoE2Item(rawSceptre, skillMatcher);
    const ranking = rankItemMods(item);
    const built = buildTradeQuery(item, ranking, { allowWeight2: false });
    const rows = buildInitialFilterRows(item, ranking, built.appliedFilters, 0, 'fr');

    const skillRow = rows.find((r) => r.group === 'mod' && r.label.startsWith('Grants Skill:'));
    expect(skillRow).toBeDefined();
    expect(skillRow?.badge).toEqual({ text: 'Skill', variant: 'implicit' });

    // Also verify when parsed with an untiered generic section (e.g. explicit)
    const fallbackItem = {
      ...item,
      mods: [
        ...item.mods.filter((m) => !m.rawText.startsWith('Grants Skill:')),
        {
          id: 'mod:99:0',
          affixGroupId: 99,
          section: 'explicit' as const,
          tags: [],
          rawText: 'Grants Skill: Level 10 Fireball',
          statMatch: null,
          unmet: false,
        },
      ],
    };
    const fallbackRows = buildInitialFilterRows(fallbackItem, rankItemMods(fallbackItem), [], 0);
    const fallbackSkillRow = fallbackRows.find(
      (r) => r.group === 'mod' && r.label === 'Grants Skill: Level 10 Fireball',
    );
    expect(fallbackSkillRow?.badge).toEqual({ text: 'Skill', variant: 'implicit' });
  });

  it('hides Empty Prefix / Empty Suffix rows on a full 1P+1S Magic Relic and shows only the open side for 1P', () => {
    const relicMatcher = new StatMatcher([
      {
        id: 'sanctum',
        label: 'Sanctum',
        entries: [
          {
            id: 'sanctum.stat_3096543632',
            text: '#% to Maximum Honour Resistance',
            type: 'sanctum',
          },
          {
            id: 'sanctum.stat_2287831219',
            text: '#% to Honour Resistance',
            type: 'sanctum',
          },
        ],
      },
    ]);

    const fullRelic = parsePoE2Item(
      [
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
      ].join('\n'),
      relicMatcher,
    );
    const fullRanking = rankItemMods(fullRelic);
    const fullRows = buildInitialFilterRows(fullRelic, fullRanking, [], 0, 'fr');
    expect(fullRows.filter((r) => r.group === 'affix')).toEqual([]);

    const onePrefixRelic = parsePoE2Item(
      [
        'Item Class: Relics',
        'Rarity: Magic',
        'Fortified Urn Relic',
        '--------',
        'Item Level: 79',
        '--------',
        '{ Prefix Modifier "Fortified" (Tier: 1) }',
        '2(1-3)% to Maximum Honour Resistance',
      ].join('\n'),
      relicMatcher,
    );
    const onePrefixRanking = rankItemMods(onePrefixRelic);
    const onePrefixRows = buildInitialFilterRows(onePrefixRelic, onePrefixRanking, [], 0, 'fr');
    expect(onePrefixRows.find((r) => r.rowKey === 'affix:empty_prefix')).toBeUndefined();
    expect(onePrefixRows.find((r) => r.rowKey === 'affix:empty_suffix')?.label).toBe('1 Empty Suffix');

    // Defensive guard against stale empty counts when already at cap or estimated
    const staleFullRelic = {
      ...fullRelic,
      affixCounts: {
        ...fullRelic.affixCounts,
        emptyPrefixes: 1,
        emptySuffixes: 1,
      },
    };
    const staleRows = buildInitialFilterRows(staleFullRelic, fullRanking, [], 0, 'fr');
    expect(staleRows.filter((r) => r.group === 'affix')).toEqual([]);
  });
});
