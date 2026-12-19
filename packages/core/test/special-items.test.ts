import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_META_WEIGHTS,
  RateLimitGuard,
  StatMatcher,
  TradeClient,
  buildTradeQuery,
  calibrateMetaWeights,
  parsePoE2Item,
  rankItemMods,
  runSearchLadder,
  type HttpRequest,
  type HttpResponse,
  type HttpTransport,
  type TradeItemCategory,
  type TradeListing,
  type TradeStatCategory,
} from '../src/index.js';

function loadTrade2Items(): TradeItemCategory[] {
  const cachePath = resolve(process.cwd(), '.cache/trade2-data-items.json');
  if (existsSync(cachePath)) {
    const parsed = JSON.parse(readFileSync(cachePath, 'utf8')) as {
      data?: TradeItemCategory[];
      result?: TradeItemCategory[];
    };
    return parsed.data ?? parsed.result ?? [];
  }
  return [
    {
      id: 'flask',
      label: 'Flasks',
      entries: [
        { type: 'Ultimate Mana Flask', text: 'Ultimate Mana Flask' },
        { type: 'Ultimate Life Flask', text: 'Ultimate Life Flask' },
        { type: 'Thawing Charm', text: 'Thawing Charm' },
        { type: 'Golden Charm', text: 'Golden Charm' },
      ],
    },
  ];
}

function loadTrade2Stats(): TradeStatCategory[] {
  const cachePath = resolve(process.cwd(), '.cache/trade2-data-stats.json');
  if (existsSync(cachePath)) {
    const parsed = JSON.parse(readFileSync(cachePath, 'utf8')) as {
      data?: TradeStatCategory[];
      result?: TradeStatCategory[];
    };
    return parsed.data ?? parsed.result ?? [];
  }
  return [
    {
      id: 'explicit',
      entries: [
        { id: 'explicit.stat_1310194496', text: '#% increased Global Physical Damage', type: 'explicit' },
        { id: 'explicit.stat_2106365538', text: '#% increased Evasion Rating', type: 'explicit' },
        { id: 'explicit.stat_3102607795', text: 'Add #% of maximum Energy Shield to your Stun Threshold', type: 'explicit' },
        { id: 'explicit.stat_1604736568', text: 'Recover #% of maximum Mana on Kill (Jewel)', type: 'explicit' },
        { id: 'explicit.stat_1030153674', text: 'Recover #% of maximum Mana on Kill', type: 'explicit' },
        { id: 'explicit.stat_2023107756', text: 'Recover #% of maximum Life on Kill', type: 'explicit' },
        { id: 'explicit.stat_2482852589', text: '#% increased maximum Energy Shield', type: 'explicit' },
        { id: 'explicit.stat_2974417149', text: '#% increased Spell Damage', type: 'explicit' },
        { id: 'explicit.stat_2891184298', text: '#% increased Cast Speed', type: 'explicit' },
        { id: 'explicit.stat_1060572482', text: '#% increased Effect of Small Passive Skills in Radius', type: 'explicit' },
        { id: 'explicit.stat_1022759479', text: 'Notable Passive Skills in Radius also grant #% increased Cast Speed', type: 'explicit' },
        { id: 'explicit.stat_1526933524', text: 'Instant Recovery', type: 'explicit' },
        { id: 'explicit.stat_2503377690', text: '#% of Recovery applied Instantly', type: 'explicit' },
        { id: 'explicit.stat_700317374', text: '#% increased Amount Recovered', type: 'explicit' },
        { id: 'explicit.stat_3196823591', text: '#% increased Charges gained', type: 'explicit' },
        { id: 'explicit.stat_1873752457', text: 'Gains # Charges per Second', type: 'explicit' },
        { id: 'explicit.stat_388617051', text: '#% increased Charges per use', type: 'explicit' },
        { id: 'explicit.stat_3585532255', text: '#% increased Charm Charges gained', type: 'explicit' },
        { id: 'explicit.stat_1389754388', text: '#% increased Charm Effect Duration', type: 'explicit' },
        { id: 'explicit.stat_3917489142', text: '#% increased Rarity of Items found', type: 'explicit' },
        { id: 'explicit.stat_1509134228', text: '#% increased Physical Damage', type: 'explicit' },
        { id: 'explicit.stat_210067635', text: '#% increased Attack Speed (Local)', type: 'explicit' },
        { id: 'explicit.stat_518292764', text: '#% to Critical Hit Chance', type: 'explicit' },
        { id: 'explicit.stat_124131830', text: '# to Level of all Spell Skills', type: 'explicit' },
        { id: 'explicit.stat_tablet_quant', text: '#% increased Quantity of Items found in your Maps', type: 'explicit' },
        { id: 'explicit.stat_tablet_breach_speed', text: 'Breaches in Area open and close #% faster', type: 'explicit' },
      ],
    },
    {
      id: 'implicit',
      entries: [
        { id: 'implicit.stat_1691862754', text: 'Used when you become Frozen', type: 'implicit' },
        { id: 'implicit.stat_tablet_breach_imp', text: '# Maps in Range contain Breaches', type: 'implicit' },
      ],
    },
    {
      id: 'sanctum',
      entries: [
        { id: 'sanctum.stat_2287831219', text: '#% to Honour Resistance', type: 'sanctum' },
        { id: 'sanctum.stat_3970123360', text: '#% increased maximum Honour', type: 'sanctum' },
      ],
    },
    {
      id: 'pseudo',
      entries: [
        { id: 'pseudo.pseudo_number_of_uses_remaining', text: '# uses remaining (Tablets)', type: 'pseudo' },
      ],
    },
  ];
}

const stats = loadTrade2Stats();
const tradeItems = loadTrade2Items();
const matcher = new StatMatcher(stats);

describe('Special items & strict manual filter protection', () => {
  it('never drops user-selected mods in Pass 2 when manualFilters=true returns 0 hits', async () => {
    const jewelText = [
      'Item Class: Jewels',
      'Rarity: Rare',
      'Hypnotic Star',
      'Diamond',
      '--------',
      'Item Level: 75',
      '--------',
      '10% increased Global Physical Damage',
      '18% increased Evasion Rating',
      'Add 9% of maximum Energy Shield to your Stun Threshold',
      'Recover 2% of maximum Mana on Kill',
    ].join('\n');

    const item = parsePoE2Item(jewelText, matcher);
    const ranking = rankItemMods(item);

    const calls: HttpRequest[] = [];
    const transport: HttpTransport = {
      async request(req): Promise<HttpResponse> {
        calls.push(req);
        return {
          status: 200,
          headers: {
            'x-rate-limit-policy': 'trade-search-request-limit',
            'x-rate-limit-rules': 'Account',
            'x-rate-limit-account': '10:60:60',
            'x-rate-limit-account-state': '1:60:0',
          },
          body: JSON.stringify({ id: 'q_manual_0', total: 0, result: [] }),
        };
      },
    };

    const client = new TradeClient({
      transport,
      rateLimiter: new RateLimitGuard({ sleep: async () => {} }),
    });

    const ladder = await runSearchLadder({
      item,
      ranking,
      league: 'Conquerors of Wraeclast',
      client,
      manualFilters: true,
      queryOptions: {
        fuzzyPct: 0,
        tradeStats: stats,
        overrides: [
          { id: 'explicit.stat_1310194496', enabled: true, min: 10 },
          { id: 'explicit.stat_2106365538', enabled: true, min: 18 },
          { id: 'explicit.stat_1604736568', enabled: true, min: 2 },
        ],
      },
    });

    // Strictly 1 search call (NO Pass 2 relaxation, NO /fetch on 0 hits)
    expect(calls).toHaveLength(1);
    expect(ladder.ladderStep).toBe(1);
    expect(ladder.totalHits).toBe(0);
    expect(ladder.listings).toHaveLength(0);
    expect(ladder.relaxationReason).toBeUndefined();

    const appliedModIds = ladder.appliedFilters
      .filter((f) => f.kind === 'mod')
      .map((f) => f.id);
    expect(appliedModIds).toContain('explicit.stat_1310194496');
    expect(appliedModIds).toContain('explicit.stat_2106365538');
    expect(appliedModIds).toContain('explicit.stat_1604736568');
    expect(appliedModIds).toHaveLength(3);
  });

  it('scores Hypnotic Star (Diamond), resolves Mana on Kill without Mana penalty, ignores ES Stun Threshold, and sets useBaseType', () => {
    const rawCtrlC = [
      'Item Class: Jewels',
      'Rarity: Rare',
      'Hypnotic Star',
      'Diamond',
      '--------',
      'Item Level: 75',
      '--------',
      '10% increased Global Physical Damage',
      '18% increased Evasion Rating',
      'Add 9% of maximum Energy Shield to your Stun Threshold',
      'Recover 2% of maximum Mana on Kill',
    ].join('\n');

    const item = parsePoE2Item(rawCtrlC, matcher);
    expect(item.category).toBe('jewel');

    const manaOnKillMod = item.mods.find((m) => /maximum mana on kill/i.test(m.rawText));
    expect(manaOnKillMod?.statMatch?.statId).toBe('explicit.stat_1604736568');

    const ranking = rankItemMods(item);
    const manaRanked = ranking.rankedMods.find((r) => r.mod.statMatch?.baseStatId === 'stat_1604736568')!;
    const stunRanked = ranking.rankedMods.find((r) => r.mod.statMatch?.baseStatId === 'stat_3102607795')!;
    expect(manaRanked.explanation.overrideScore).toBe(2.0);
    expect(manaRanked.explanation.tagsScore).toBeGreaterThanOrEqual(0);
    expect(manaRanked.score).toBeGreaterThan(stunRanked.score);

    const selectedIds = ranking.selectedFilters.map((f) => f.id);
    expect(selectedIds).toHaveLength(3);
    expect(selectedIds).toContain('explicit.stat_1310194496'); // Global Physical Damage
    expect(selectedIds).toContain('explicit.stat_2106365538'); // Evasion Rating
    expect(selectedIds).toContain('explicit.stat_1604736568'); // Recover 2% Mana on Kill
    expect(selectedIds).not.toContain('explicit.stat_3102607795'); // ES Stun Threshold

    const built = buildTradeQuery(item, ranking, { fuzzyPct: 0, tradeStats: stats });
    expect(built.payload?.query.type).toBe('Diamond');
    expect(built.payload?.query.filters.type_filters?.filters.category?.option).toBe('jewel');
  });

  it('values Caster/ES Sapphire jewel and Time-Lost jewel without penalizing Damage+Defences hybrids', () => {
    const rawSapphire = [
      'Item Class: Jewels',
      'Rarity: Rare',
      'Entropy Glimmer',
      'Sapphire',
      '--------',
      'Item Level: 79',
      '--------',
      '12% increased Spell Damage',
      '10% increased maximum Energy Shield',
      '6% increased Cast Speed',
    ].join('\n');

    const hybridWeights = {
      ...DEFAULT_META_WEIGHTS,
      slotTagSynergies: {
        jewel: {
          'Damage+Defences': -0.45,
          'Attack+Defences': -0.35,
          'Defences+Elemental': -0.35,
        },
      },
    };
    const sapphire = parsePoE2Item(rawSapphire, matcher);
    const sRank = rankItemMods(sapphire, { metaWeights: hybridWeights });
    expect(sRank.selectedFilters).toHaveLength(3);
    for (const r of sRank.rankedMods) {
      expect(r.explanation.synergyDelta ?? 0).toBeGreaterThanOrEqual(0);
    }
    const sQuery = buildTradeQuery(sapphire, sRank, { fuzzyPct: 0, tradeStats: stats });
    expect(sQuery.payload?.query.type).toBeUndefined();

    const rawTimeLost = [
      'Item Class: Jewels',
      'Rarity: Rare',
      'Vortex Heart',
      'Time-Lost Sapphire',
      '--------',
      'Item Level: 80',
      '--------',
      '12% increased Effect of Small Passive Skills in Radius',
      'Notable Passive Skills in Radius also grant 5% increased Cast Speed',
    ].join('\n');

    const tl = parsePoE2Item(rawTimeLost, matcher);
    const tlRank = rankItemMods(tl);
    expect(tlRank.selectedFilters.length).toBeGreaterThanOrEqual(2);
    const tlQuery = buildTradeQuery(tl, tlRank, { fuzzyPct: 0, tradeStats: stats });
    expect(tlQuery.payload?.query.type).toBe('Time-Lost Sapphire');
  });

  it('uses dedicated PoE2 profiles and useBaseType=true for Magic Mana Flask and Life Flask', () => {
    expect(DEFAULT_META_WEIGHTS.slotTagWeights['flask.mana']?.['Mana']).toBeGreaterThan(0);
    expect(DEFAULT_META_WEIGHTS.slotTagWeights['flask.life']?.['Life']).toBeGreaterThan(0);
    expect(DEFAULT_META_WEIGHTS.slotTagWeights['flask.mana']?.['Resistance']).toBeUndefined();

    const rawManaFlask = [
      'Item Class: Mana Flasks',
      'Rarity: Magic',
      'Substantial Ultimate Mana Flask of the Brewer',
      '--------',
      'Item Level: 75',
      '--------',
      '40% increased Amount Recovered',
      'Gains 0.25 Charges per Second',
    ].join('\n');

    const manaFlask = parsePoE2Item(rawManaFlask, matcher);
    expect(manaFlask.category).toBe('flask.mana');
    const mfRank = rankItemMods(manaFlask);
    expect(mfRank.excluded).toBe(false);
    expect(mfRank.selectedFilters).toHaveLength(2);
    const mfBuilt = buildTradeQuery(manaFlask, mfRank, {
      fuzzyPct: 0,
      tradeStats: stats,
      tradeItems,
    });
    expect(mfBuilt.payload?.query.type).toBe('Ultimate Mana Flask');
    expect(mfBuilt.payload?.query.filters.type_filters?.filters.category?.option).toBe('flask.mana');

    const rawLifeFlask = [
      'Item Class: Life Flasks',
      'Rarity: Magic',
      'Seething Ultimate Life Flask of the Alchemist',
      '--------',
      'Item Level: 75',
      '--------',
      'Instant Recovery',
      '25% increased Charges gained',
    ].join('\n');

    const lifeFlask = parsePoE2Item(rawLifeFlask, matcher);
    expect(lifeFlask.category).toBe('flask.life');
    const lfRank = rankItemMods(lifeFlask);
    expect(lfRank.excluded).toBe(false);
    expect(lfRank.selectedFilters).toHaveLength(2);
    const lfBuilt = buildTradeQuery(lifeFlask, lfRank, {
      fuzzyPct: 0,
      tradeStats: stats,
      tradeItems,
    });
    expect(lfBuilt.payload?.query.type).toBe('Ultimate Life Flask');
  });

  it('handles Thawing Charm (implicit excluded from double-scoring), Precursor Tablet (# Maps in Range), and Sanctum Relic with useBaseType=true', () => {
    const rawCharm = [
      'Item Class: Charms',
      'Rarity: Magic',
      'Bountiful Thawing Charm of Persistence',
      '--------',
      'Lasts 3 Seconds',
      '--------',
      'Item Level: 75',
      '--------',
      '{ Implicit Modifier }',
      'Used when you become Frozen (implicit)',
      '--------',
      '{ Prefix Modifier "Bountiful" (Tier: 1) — Charm }',
      '22(18-25)% increased Charm Charges gained',
      '{ Suffix Modifier "of Persistence" (Tier: 1) — Charm }',
      '20(15-25)% increased Charm Effect Duration',
    ].join('\n');

    const charm = parsePoE2Item(rawCharm, matcher);
    expect(charm.category).toBe('flask.charm');
    const charmRank = rankItemMods(charm);
    const charmSelectedIds = charmRank.selectedFilters.map((f) => f.id);
    expect(charmSelectedIds).not.toContain('implicit.stat_1691862754');
    expect(charmSelectedIds).toContain('explicit.stat_3585532255');
    expect(charmSelectedIds).toContain('explicit.stat_1389754388');
    const charmQuery = buildTradeQuery(charm, charmRank, { fuzzyPct: 0, tradeStats: stats });
    expect(charmQuery.payload?.query.type).toBe('Thawing Charm');

    const rawTablet = [
      'Item Class: Precursor Tablets',
      'Rarity: Magic',
      'Expeditious Breach Precursor Tablet of Bounty',
      '--------',
      'Item Level: 80',
      '--------',
      '{ Implicit Modifier }',
      '10(5-10) Maps in Range contain Breaches (implicit)',
      '10 uses remaining (implicit)',
      '--------',
      '{ Prefix Modifier "Expeditious" (Tier: 1) — Breach, Speed }',
      'Breaches in Area open and close 14(12-16)% faster',
      '{ Suffix Modifier "of Bounty" (Tier: 1) — Drop, Quantity }',
      '12(10-15)% increased Quantity of Items found in your Maps',
    ].join('\n');

    const tabletMatcher = new StatMatcher([
      ...stats,
      {
        id: 'implicit',
        entries: [
          {
            id: 'implicit.stat_tablet_breach_imp',
            text: '# Maps in Range contain Breaches',
            type: 'implicit',
          },
        ],
      },
      {
        id: 'explicit',
        entries: [
          {
            id: 'explicit.stat_tablet_quant',
            text: '#% increased Quantity of Items found in your Maps',
            type: 'explicit',
          },
          {
            id: 'explicit.stat_tablet_breach_speed',
            text: 'Breaches in Area open and close #% faster',
            type: 'explicit',
          },
        ],
      },
    ]);
    const tablet = parsePoE2Item(rawTablet, tabletMatcher);
    const tabletRank = rankItemMods(tablet);
    const tabletSelectedIds = tabletRank.selectedFilters.map((f) => f.id);
    expect(tabletSelectedIds).toContain('pseudo.pseudo_number_of_uses_remaining');
    expect(tabletSelectedIds).toContain('implicit.stat_tablet_breach_imp');
    const tabletQuery = buildTradeQuery(tablet, tabletRank, { fuzzyPct: 0, tradeStats: stats });
    expect(tabletQuery.payload?.query.type).toBe('Breach Precursor Tablet');

    const rawRelic = [
      'Item Class: Relics',
      'Rarity: Magic',
      'Enduring Urn Relic of Resistance',
      '--------',
      'Item Level: 79',
      '--------',
      '{ Prefix Modifier "Enduring" (Tier: 1) }',
      '25(20-30)% increased maximum Honour',
      '{ Suffix Modifier "of Resistance" (Tier: 1) }',
      '30(25-35)% to Honour Resistance',
    ].join('\n');

    const relic = parsePoE2Item(rawRelic, matcher);
    expect(relic.category).toBe('sanctum.relic');
    const relicRank = rankItemMods(relic);
    expect(relicRank.selectedFilters.map((f) => f.id)).toEqual(
      expect.arrayContaining(['sanctum.stat_2287831219', 'sanctum.stat_3970123360']),
    );
    const relicQuery = buildTradeQuery(relic, relicRank, { fuzzyPct: 0, tradeStats: stats });
    expect(relicQuery.payload?.query.type).toBe('Urn Relic');
  });

  it('scores Quarterstaff (weapon.warstaff) as an attack weapon so Phys/AS/Crit beat Caster mods', () => {
    const rawWarstaff = [
      'Item Class: Quarterstaves',
      'Rarity: Rare',
      'Gale Pillar',
      'Gothic Quarterstaff',
      '--------',
      'Physical Damage: 85-165 (augmented)',
      'Critical Hit Chance: 12.00% (augmented)',
      'Attacks per Second: 1.62 (augmented)',
      '--------',
      'Item Level: 78',
      '--------',
      '{ Prefix Modifier "Merciless" (Tier: 1) — Damage, Physical, Attack }',
      '170(160-179)% increased Physical Damage',
      '{ Suffix Modifier "of Celebration" (Tier: 1) — Attack, Speed }',
      '20(18-20)% increased Attack Speed',
      '{ Suffix Modifier "of Piercing" (Tier: 2) — Critical }',
      '+2.00(1.50-2.20)% to Critical Hit Chance',
      '{ Suffix Modifier "of the Mage" (Tier: 2) — Caster, Gem }',
      '+2 to Level of all Spell Skills',
    ].join('\n');

    const staff = parsePoE2Item(rawWarstaff, matcher);
    expect(staff.category).toBe('weapon.warstaff');

    const rank = rankItemMods(staff);
    const physMod = rank.rankedMods.find((r) => r.mod.statMatch?.baseStatId === 'stat_1509134228')!;
    const iasMod = rank.rankedMods.find((r) => r.mod.statMatch?.baseStatId === 'stat_210067635')!;
    const critMod = rank.rankedMods.find((r) => r.mod.statMatch?.baseStatId === 'stat_518292764')!;
    const spellMod = rank.rankedMods.find((r) => r.mod.statMatch?.baseStatId === 'stat_124131830')!;

    expect(physMod.score).toBeGreaterThan(spellMod.score);
    expect(iasMod.score).toBeGreaterThan(spellMod.score);
    expect(critMod.score).toBeGreaterThan(spellMod.score);
    expect(rank.selectedFilters.some((f) => f.kind === 'property' && f.id === 'PDPS')).toBe(true);
  });

  it('excludes base-intrinsic implicits from meta-calibrator on flask.charm and map.tablet', () => {
    const mkCharm = (id: string, explicitMod: string): TradeListing => ({
      id,
      indexed: '2026-12-19T10:00:00Z',
      indexedMs: Date.parse('2026-12-19T10:00:00Z'),
      accountName: `seller_${id}`,
      onlineStatus: 'securable',
      price: { type: '~b/o', amount: 10, currency: 'exalted' },
      itemDetails: {
        name: '',
        typeLine: 'Thawing Charm',
        baseType: 'Thawing Charm',
        rarity: 'Magic',
        corrupted: false,
        fractured: false,
        mirrored: false,
        sanctified: false,
        unidentified: false,
        properties: [],
        implicitMods: ['Used when you become Frozen'],
        enchantMods: [],
        fracturedMods: [],
        explicitMods: [explicitMod],
        desecratedMods: [],
        craftedMods: [],
        runeMods: [],
      },
    });

    const high = Array.from({ length: 6 }, (_, i) => mkCharm(`h_${i}`, '25% increased Charm Charges gained'));
    const low = Array.from({ length: 6 }, (_, i) => mkCharm(`l_${i}`, '10% increased Charm Effect Duration'));

    const res = calibrateMetaWeights(
      {
        league: 'Conquerors of Wraeclast',
        collectedAt: '2026-12-19T12:00:00Z',
        slots: {
          'flask.charm': {
            slot: 'flask.charm',
            highTierItems: high,
            lowTierItems: low,
          },
        },
      },
      DEFAULT_META_WEIGHTS,
      { statMatcher: matcher, minSupport: 3 },
    );

    const charmReport = res.report.slots.find((s) => s.slot === 'flask.charm')!;
    const allStats = [...charmReport.topRising, ...charmReport.topFalling].map((e) => e.statId);
    expect(allStats).not.toContain('stat_1691862754');
    expect(res.weights.statOverrides['stat_1691862754']).toBeUndefined();
  });
});
