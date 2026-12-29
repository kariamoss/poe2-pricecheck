import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_META_WEIGHTS,
  StatMatcher,
  TradeClient,
  areAllWellOptionsSameAffixSlot,
  buildTradeQuery,
  buildWellSimulatedOverrides,
  cleanOcrModLine,
  evaluateWellOfSoulsOptions,
  formatWellModDisplayText,
  groupWellOfSoulsOcrBlocks,
  normalizeWellModTextCasing,
  parsePoE2Item,
  rankItemMods,
  resolveWellChoiceRollRange,
  runSearchLadder,
  validateMetaWeights,
  type FilterOverride,
  type HttpTransport,
  type TradeStatCategory,
} from '@poe2-pricecheck/core';

function loadWellTestStats(): TradeStatCategory[] {
  const cachePath = resolve(process.cwd(), '.cache/trade2-data-stats.json');
  if (existsSync(cachePath)) {
    const parsed = JSON.parse(readFileSync(cachePath, 'utf8')) as { data: TradeStatCategory[] };
    return parsed.data;
  }

  return [
    {
      id: 'implicit',
      entries: [
        { id: 'implicit.stat_2901986750', text: '#% to all Elemental Resistances', type: 'implicit' },
      ],
    },
    {
      id: 'explicit',
      entries: [
        { id: 'explicit.stat_3299347043', text: '# to maximum Life', type: 'explicit' },
        { id: 'explicit.stat_1754445556', text: 'Adds # to # Lightning damage to Attacks', type: 'explicit' },
        { id: 'explicit.stat_2144192055', text: '# to Evasion Rating', type: 'explicit' },
        { id: 'explicit.stat_53045048', text: '# to Evasion Rating (Local)', type: 'explicit' },
        { id: 'explicit.stat_3372524247', text: '#% to Fire Resistance', type: 'explicit' },
        { id: 'explicit.stat_4220027924', text: '#% to Cold Resistance', type: 'explicit' },
        { id: 'explicit.stat_3261801346', text: '# to Dexterity', type: 'explicit' },
        { id: 'explicit.stat_1050105434', text: '# to maximum Mana', type: 'explicit' },
        { id: 'explicit.stat_3325883026', text: '# Life Regeneration per second', type: 'explicit' },
        { id: 'explicit.stat_709508406', text: 'Adds # to # Fire Damage', type: 'explicit' },
        { id: 'explicit.stat_1509134228', text: '#% increased Physical Damage', type: 'explicit' },
        { id: 'explicit.stat_55876295', text: 'Leech #% of Physical Attack Damage as Life', type: 'explicit' },
        { id: 'explicit.stat_3917489142', text: '#% increased Rarity of Items found', type: 'explicit' },
        { id: 'explicit.stat_2359002191', text: 'Notable Passive Skills in Radius also grant #% increased Critical Damage Bonus', type: 'explicit' },
        { id: 'explicit.stat_3326644072', text: 'Notable Passive Skills in Radius also grant Hazards have #% Surpassing Chance to Rearm', type: 'explicit' },
        { id: 'explicit.stat_3939216292', text: 'Notable Passive Skills in Radius also grant Mana Flasks gain # charges per Second', type: 'explicit' },
        { id: 'explicit.stat_138409382', text: 'Traps have #% Surpassing Chance to Rearm', type: 'explicit' },
        { id: 'explicit.stat_731781020', text: 'Flasks gain # charges per Second', type: 'explicit' },
        { id: 'explicit.stat_2200293569', text: 'Mana Flasks gain # charges per Second', type: 'explicit' },
        { id: 'explicit.stat_2250533757', text: '#% increased Movement Speed', type: 'explicit' },
        { id: 'explicit.stat_656461285', text: '#% increased Intelligence', type: 'explicit' },
        { id: 'explicit.stat_1829102168', text: '#% increased Duration of Damaging Ailments on Enemies', type: 'explicit' },
        { id: 'explicit.stat_3741323227', text: '#% increased Flask Effect Duration', type: 'explicit' },
      ],
    },
    {
      id: 'desecrated',
      entries: [
        { id: 'desecrated.stat_3299347043', text: '# to maximum Life', type: 'desecrated' },
        { id: 'desecrated.stat_1754445556', text: 'Adds # to # Lightning damage to Attacks', type: 'desecrated' },
        { id: 'desecrated.stat_2144192055', text: '# to Evasion Rating', type: 'desecrated' },
        { id: 'desecrated.stat_53045048', text: '# to Evasion Rating (Local)', type: 'desecrated' },
        { id: 'desecrated.stat_1050105434', text: '# to maximum Mana', type: 'desecrated' },
        { id: 'desecrated.stat_3325883026', text: '# Life Regeneration per second', type: 'desecrated' },
        { id: 'desecrated.stat_709508406', text: 'Adds # to # Fire Damage', type: 'desecrated' },
        { id: 'desecrated.stat_3372524247', text: '#% to Fire Resistance', type: 'desecrated' },
        { id: 'desecrated.stat_2359002191', text: 'Notable Passive Skills in Radius also grant #% increased Critical Damage Bonus', type: 'desecrated' },
        { id: 'desecrated.stat_3326644072', text: 'Notable Passive Skills in Radius also grant Hazards have #% Surpassing Chance to Rearm', type: 'desecrated' },
        { id: 'desecrated.stat_3939216292', text: 'Notable Passive Skills in Radius also grant Mana Flasks gain # charges per Second', type: 'desecrated' },
        { id: 'desecrated.stat_138409382', text: 'Traps have #% Surpassing Chance to Rearm', type: 'desecrated' },
        { id: 'desecrated.stat_2200293569', text: 'Mana Flasks gain # charges per Second', type: 'desecrated' },
        { id: 'desecrated.stat_2250533757', text: '#% increased Movement Speed', type: 'desecrated' },
        { id: 'desecrated.stat_656461285', text: '#% increased Intelligence', type: 'desecrated' },
        { id: 'desecrated.stat_1829102168', text: '#% increased Duration of Damaging Ailments on Enemies', type: 'desecrated' },
        { id: 'desecrated.stat_3741323227', text: '#% increased Flask Effect Duration', type: 'desecrated' },
      ],
    },
    {
      id: 'pseudo',
      entries: [
        { id: 'pseudo.pseudo_total_life', text: '+# total maximum Life', type: 'pseudo' },
        { id: 'pseudo.pseudo_total_elemental_resistance', text: '+#% total Elemental Resistance', type: 'pseudo' },
      ],
    },
  ];
}

const statMatcher = new StatMatcher(loadWellTestStats());

const FOE_COIL_RAW = `Item Class: Rings
Rarity: Rare
Foe Coil
Prismatic Ring
--------
Requirements:
Level: 26
--------
Item Level: 35
--------
+8% to all Elemental Resistances (implicit)
--------
+24% to Fire Resistance
+19% to Cold Resistance
+14 to Dexterity
Unrevealed Desecrated Prefix
--------
Desecrated`;

describe('Well of Souls analyzer (evaluateWellOfSoulsOptions)', () => {
  it('evaluates Foe Coil (Prismatic Ring, iLvl 35) choices, ranks Life > Lightning > Evasion, computes deltas and clones simulatedItem', () => {
    const item = parsePoE2Item(FOE_COIL_RAW, statMatcher);
    expect(item.category).toBe('accessory.ring');
    expect(item.itemLevel).toBe(35);
    expect(item.states.desecrated).toBe(true);
    expect(item.mods.some((m) => m.unrevealed && m.affixType === 'prefix')).toBe(true);

    const evaluation = evaluateWellOfSoulsOptions(
      item,
      [
        '+42 to maximum Life',
        'Adds 1 to 23 Lightning Damage to Attacks',
        '+44 to Evasion Rating',
      ],
      statMatcher,
      DEFAULT_META_WEIGHTS,
      'fr',
    );

    expect(evaluation.slotAffixType).toBe('prefix');
    expect(evaluation.options).toHaveLength(3);

    const [first, second, third] = evaluation.options;
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    expect(third).toBeDefined();

    // Ranking order: #1 Life -> #2 Lightning Damage -> #3 Evasion Rating
    expect(first!.rank).toBe(1);
    expect(first!.statMatch?.baseStatId).toBe('stat_3299347043');
    expect(first!.isRecommended).toBe(true);
    expect(first!.metaScore).toBeGreaterThanOrEqual(2.0);
    expect(first!.tierLabel).toMatch(/^P\d+$/);

    expect(second!.rank).toBe(2);
    expect(second!.statMatch?.baseStatId).toBe('stat_1754445556');
    expect(second!.isRecommended).toBe(false);

    expect(third!.rank).toBe(3);
    expect(third!.statMatch?.baseStatId).toBe('stat_2144192055');
    expect(third!.isRecommended).toBe(false);

    expect(first!.metaScore).toBeGreaterThan(second!.metaScore);
    expect(second!.metaScore).toBeGreaterThan(third!.metaScore);

    // Stat deltas
    expect(first!.statDeltas.map((d) => d.formatted)).toContain('+42 Vie');
    expect(first!.afterStats.totalLife - first!.beforeStats.totalLife).toBe(42);

    expect(second!.statDeltas.map((d) => d.formatted)).toContain('+12 Dégâts Élem.');
    expect(second!.afterStats.attackEleDmg - second!.beforeStats.attackEleDmg).toBe(12);

    expect(third!.statDeltas.map((d) => d.formatted)).toContain('+44 Evasion');
    expect(third!.afterStats.evasion - third!.beforeStats.evasion).toBe(44);

    // Simulated item integrity: unrevealed mod replaced cleanly without mutating original item
    expect(item.mods.some((m) => m.unrevealed)).toBe(true);
    expect(first!.simulatedItem.mods.some((m) => m.unrevealed)).toBe(false);
    const simulatedDesecrated = first!.simulatedItem.mods.find((m) => m.section === 'desecrated');
    expect(simulatedDesecrated).toBeDefined();
    expect(simulatedDesecrated?.affixType).toBe('prefix');
    expect(simulatedDesecrated?.statMatch?.baseStatId).toBe('stat_3299347043');
    expect(
      first!.simulatedRanking.pseudoEvaluation.pseudoMods.find(
        (p) => p.id === 'pseudo.pseudo_total_life',
      )?.value,
    ).toBe(42);
  });

  it('also preserves Foe Coil ranking with bundled calibrated meta-weights.json', () => {
    const weightsPath = resolve(process.cwd(), 'meta-weights.json');
    if (!existsSync(weightsPath)) {
      return;
    }
    const rawWeights = JSON.parse(readFileSync(weightsPath, 'utf8')) as unknown;
    const validated = validateMetaWeights(rawWeights);
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;

    const item = parsePoE2Item(FOE_COIL_RAW, statMatcher);
    const evaluation = evaluateWellOfSoulsOptions(
      item,
      [
        '+42 to maximum Life',
        'Adds 1 to 23 Lightning Damage to Attacks',
        '+44 to Evasion Rating',
      ],
      statMatcher,
      validated.weights,
    );

    expect(evaluation.options.map((o) => o.statMatch?.baseStatId)).toEqual([
      'stat_3299347043',
      'stat_1754445556',
      'stat_2144192055',
    ]);
    expect(evaluation.recommendedOption?.statMatch?.baseStatId).toBe('stat_3299347043');
  });

  it('tolerates OCR digit/character confusions (O->0, I/l->1, casing, fuzzy typos)', () => {
    expect(cleanOcrModLine('+4O to maximum Life')).toBe('+40 to maximum Life');
    expect(cleanOcrModLine('Adds l to 23 Lightning Damage to Attacks')).toBe(
      'Adds 1 to 23 Lightning Damage to Attacks',
    );
    expect(cleanOcrModLine('+I5% to Fire Resistance')).toBe('+15% to Fire Resistance');

    const item = parsePoE2Item(FOE_COIL_RAW, statMatcher);
    const evaluation = evaluateWellOfSoulsOptions(
      item,
      [
        '+42 to maxirnum Life',
        'ADDS l TO 23 LIGHTNING DAMAGE TO ATTACKS',
        '+44 to Evas1on Rating',
      ],
      statMatcher,
      DEFAULT_META_WEIGHTS,
      'fr',
    );

    expect(evaluation.options.every((o) => o.resolved)).toBe(true);
    expect(evaluation.options.map((o) => o.statMatch?.baseStatId)).toEqual([
      'stat_3299347043',
      'stat_1754445556',
      'stat_2144192055',
    ]);
    expect(evaluation.options[0]?.isRecommended).toBe(true);
  });

  it('recomputes weapon eDPS and statDeltas when simulating elemental damage on a bow', () => {
    const rawBow = `Item Class: Bows
Rarity: Rare
Gale String
Expert Zealot Bow
--------
Physical Damage: 80-140 (augmented)
Critical Hit Chance: 5.00%
Attacks per Second: 1.40
--------
Item Level: 75
--------
100% increased Physical Damage
Unrevealed Desecrated Prefix
--------
Desecrated`;

    const bow = parsePoE2Item(rawBow, statMatcher);
    const evaluation = evaluateWellOfSoulsOptions(
      bow,
      ['Adds 10 to 20 Fire Damage'],
      statMatcher,
      DEFAULT_META_WEIGHTS,
      'fr',
    );

    const opt = evaluation.options[0]!;
    expect(opt.resolved).toBe(true);
    // (10 + 20) / 2 * 1.40 = 21 eDPS
    expect(opt.afterStats.eDPS - opt.beforeStats.eDPS).toBeCloseTo(21, 1);
    expect(opt.statDeltas.map((d) => d.formatted)).toContain('+21 eDPS');
  });

  it('does not mark any choice as recommended when all options score below 2.0', () => {
    const item = parsePoE2Item(FOE_COIL_RAW, statMatcher);
    const evaluation = evaluateWellOfSoulsOptions(
      item,
      ['+15 to maximum Mana', '+12 to Evasion Rating'],
      statMatcher,
      DEFAULT_META_WEIGHTS,
      'fr',
    );

    expect(evaluation.options.every((o) => o.resolved)).toBe(true);
    expect(evaluation.options.every((o) => !o.isRecommended)).toBe(true);
    expect(evaluation.recommendedOption).toBeNull();
  });

  it('detects real in-game "Desecrated Prefix" / "Desecrated Suffix" lines without "Unrevealed" in Ctrl+Alt+C and Ctrl+C', () => {
    const rawFoeCoilInGame = `Item Class: Rings
Rarity: Rare
Foe Coil
Prismatic Ring
--------
Requirements:
Level: 35
--------
Item Level: 35
--------
{ Implicit Modifier — Elemental, Resistance }
+8(7-10)% to all Elemental Resistances (implicit)
--------
{ Prefix Modifier "Magpie's" (Tier: 2) — Rarity }
14(12-15)% increased Rarity of Items found
{ Suffix Modifier "of the Inuit" (Tier: 6) — Elemental, Cold, Resistance }
+17(16-20)% to Cold Resistance
{ Suffix Modifier "of the Ember" (Tier: 7) — Elemental, Fire, Resistance }
+11(11-15)% to Fire Resistance
{ Prefix Modifier }
Desecrated Prefix`;

    const parsed = parsePoE2Item(rawFoeCoilInGame, statMatcher);
    expect(parsed.states.desecrated).toBe(true);
    const desMod = parsed.mods.find((m) => m.rawText === 'Desecrated Prefix');
    expect(desMod).toBeDefined();
    expect(desMod?.section).toBe('desecrated');
    expect(desMod?.unrevealed).toBe(true);
    expect(desMod?.affixType).toBe('prefix');

    const ctrlC = `Item Class: Rings
Rarity: Rare
Foe Coil
Prismatic Ring
--------
Item Level: 35
--------
Desecrated Suffix`;
    const parsedSimple = parsePoE2Item(ctrlC, statMatcher);
    expect(parsedSimple.states.desecrated).toBe(true);
    expect(parsedSimple.mods[0]).toMatchObject({
      section: 'desecrated',
      unrevealed: true,
      affixType: 'suffix',
    });
  });

  it('builds simulated Trade2 query from active user filters (keeps unchecked Leech/req.lvl out and applies -10% margin on Exact)', () => {
    const rawWithLeech = `Item Class: Rings
Rarity: Rare
Foe Coil
Prismatic Ring
--------
Requirements:
Level: 35
--------
Item Level: 35
--------
+8% to all Elemental Resistances (implicit)
--------
14% increased Rarity of Items found
+17% to Cold Resistance
Leech 6.57% of Physical Attack Damage as Life
+11% to Fire Resistance
Desecrated Prefix`;

    const baseItem = parsePoE2Item(rawWithLeech, statMatcher);
    const baseRanking = rankItemMods(baseItem, { metaWeights: DEFAULT_META_WEIGHTS });
    const leechMod = baseItem.mods.find((m) => m.rawText.includes('Leech'));
    const rarityMod = baseItem.mods.find((m) => m.rawText.includes('Rarity'));
    expect(leechMod?.statMatch?.statId).toBeDefined();
    expect(rarityMod?.statMatch?.statId).toBeDefined();

    const leechStatId = leechMod!.statMatch!.statId;
    const rarityStatId = rarityMod!.statMatch!.statId;

    const evaluation = evaluateWellOfSoulsOptions(
      baseItem,
      [
        '+42 to maximum Life',
        'Adds 1 to 23 Lightning Damage to Attacks',
        '+44 to Evasion Rating',
      ],
      statMatcher,
      DEFAULT_META_WEIGHTS,
      'fr',
    );

    const lifeOpt = evaluation.options.find((o) => o.cleanedText.includes('maximum Life'));
    expect(lifeOpt).toBeDefined();
    expect(lifeOpt?.statMatch?.statId).toBeDefined();

    // User keeps Total Ele Res (min 36) + Rarity (min 14), unchecks Leech + Req. Level
    const baseOverrides: FilterOverride[] = [
      { id: 'req.lvl', enabled: false },
      { id: 'pseudo.pseudo_total_elemental_resistance', enabled: true, min: 36 },
      { id: rarityStatId, enabled: true, min: 14 },
      { id: leechStatId, enabled: false },
    ];

    // Exact (0%) tolerance on overlay -> added candidate Life mod (+42) gets default -10% margin => min 37
    const simOverridesExact = buildWellSimulatedOverrides({
      baseItem,
      baseRanking,
      option: lifeOpt!,
      baseOverrides,
      baseFuzzyPct: 0,
    });

    const builtExact = buildTradeQuery(lifeOpt!.simulatedItem, lifeOpt!.simulatedRanking, {
      overrides: simOverridesExact,
      fuzzyPct: 0,
      tradeStats: loadWellTestStats(),
      allowWeight2: false,
    });

    const flatFilters = (builtExact.payload?.query.stats ?? []).flatMap((g) => g.filters);
    const flatIds = flatFilters.map((f) => f.id);
    expect(flatIds).not.toContain(leechStatId);
    expect(flatIds.some((id) => id.startsWith('desecrated.'))).toBe(false);
    expect(builtExact.payload?.query.filters.req_filters?.filters?.lvl).toBeUndefined();
    expect(flatIds).toContain(rarityStatId);
    expect(flatFilters.find((f) => f.id === rarityStatId)?.value?.min).toBe(14);
    expect(flatIds).toContain('pseudo.pseudo_total_life');
    expect(flatFilters.find((f) => f.id === 'pseudo.pseudo_total_life')?.value?.min).toBe(37);

    // Manual -5% tolerance -> candidate pseudo_total_life respects -5% => floor(42 * 0.95) = 39
    const simOverrides5 = buildWellSimulatedOverrides({
      baseItem,
      baseRanking,
      option: lifeOpt!,
      baseOverrides,
      baseFuzzyPct: 0.05,
    });
    const built5 = buildTradeQuery(lifeOpt!.simulatedItem, lifeOpt!.simulatedRanking, {
      overrides: simOverrides5,
      fuzzyPct: 0.05,
      tradeStats: loadWellTestStats(),
      allowWeight2: false,
    });
    const flat5 = (built5.payload?.query.stats ?? []).flatMap((g) => g.filters);
    expect(flat5.some((f) => f.id.startsWith('desecrated.'))).toBe(false);
    expect(flat5.find((f) => f.id === 'pseudo.pseudo_total_life')?.value?.min).toBe(39);

    // Non-pseudo candidate (+44 Evasion Rating) normalizes desecrated.* -> explicit.*
    const evaOpt = evaluation.options.find((o) => o.cleanedText.includes('Evasion Rating'))!;
    expect(evaOpt.statMatch?.statId.startsWith('explicit.')).toBe(true);
    const simEvaOverrides = buildWellSimulatedOverrides({
      baseItem,
      baseRanking,
      option: evaOpt,
      baseOverrides,
      baseFuzzyPct: 0,
    });
    const builtEva = buildTradeQuery(evaOpt.simulatedItem, evaOpt.simulatedRanking, {
      overrides: simEvaOverrides,
      fuzzyPct: 0,
      tradeStats: loadWellTestStats(),
      allowWeight2: false,
    });
    const flatEvaIds = (builtEva.payload?.query.stats ?? []).flatMap((g) => g.filters).map((f) => f.id);
    expect(flatEvaIds.some((id) => id.startsWith('desecrated.'))).toBe(false);
    expect(flatEvaIds).toContain(evaOpt.statMatch!.statId);
  });

  it('updates active parent pseudo-mod delta without duplicating raw candidate mod and limits Well ladder to 1 pass', async () => {
    const rawRingWithLife = `Item Class: Rings
Rarity: Rare
Foe Coil
Prismatic Ring
--------
Item Level: 35
--------
+8% to all Elemental Resistances (implicit)
--------
+30 to maximum Life
+17% to Cold Resistance
Desecrated Prefix`;

    const baseItem = parsePoE2Item(rawRingWithLife, statMatcher);
    const baseRanking = rankItemMods(baseItem, { metaWeights: DEFAULT_META_WEIGHTS });
    const evalRes = evaluateWellOfSoulsOptions(
      baseItem,
      ['+42 to maximum Life', '+44 to Evasion Rating', '+20 to maximum Mana'],
      statMatcher,
      DEFAULT_META_WEIGHTS,
      'fr',
    );
    const lifeOpt = evalRes.options.find((o) => o.cleanedText.includes('maximum Life'))!;

    const baseOverrides: FilterOverride[] = [
      { id: 'pseudo.pseudo_total_life', enabled: true, min: 30 },
    ];
    const simOverrides = buildWellSimulatedOverrides({
      baseItem,
      baseRanking,
      option: lifeOpt,
      baseOverrides,
      baseFuzzyPct: 0,
    });

    // Total Life pseudo updated from 30 + floor(42 * 0.9) = 67; raw desecrated life not added separately
    const lifePseudoOv = simOverrides.find((o) => o.id === 'pseudo.pseudo_total_life');
    expect(lifePseudoOv).toMatchObject({ enabled: true, min: 67 });
    expect(simOverrides.some((o) => o.id === lifeOpt.statMatch!.statId && o.enabled)).toBe(false);

    // Strictly 1 search request when allowPass2: false even with 0 hits
    let searchCalls = 0;
    const mockTransport: HttpTransport = {
      async request(req) {
        if (req.url.includes('/search/')) {
          searchCalls += 1;
        }
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({ id: 'q-well-1', result: [], total: 0 }),
        };
      },
    };
    const client = new TradeClient({ transport: mockTransport });
    const ladder = await runSearchLadder({
      item: lifeOpt.simulatedItem,
      ranking: lifeOpt.simulatedRanking,
      league: 'Standard',
      client,
      queryOptions: { overrides: simOverrides, fuzzyPct: 0, allowWeight2: false },
      allowPass2: false,
    });
    expect(searchCalls).toBe(1);
    expect(ladder.ladderStep).toBe(1);
    expect(ladder.totalHits).toBe(0);
  });

  it('produces exact Trade2 payload parity between simulated "+42 to maximum Life" before reveal and revealed Foe Coil', () => {
    const rawFoeCoilBeforeReveal = `Item Class: Rings
Rarity: Rare
Foe Coil
Prismatic Ring
--------
Requirements:
Level: 35
--------
Item Level: 35
--------
+8% to all Elemental Resistances (implicit)
--------
14% increased Rarity of Items found
+17% to Cold Resistance
Leech 6.57% of Physical Attack Damage as Life
+11% to Fire Resistance
Desecrated Prefix`;

    const rawFoeCoilAfterReveal = `Item Class: Rings
Rarity: Rare
Foe Coil
Prismatic Ring
--------
Requirements:
Level: 35
--------
Item Level: 35
--------
+8% to all Elemental Resistances (implicit)
--------
14% increased Rarity of Items found
+17% to Cold Resistance
Leech 6.57% of Physical Attack Damage as Life
+11% to Fire Resistance
+42 to maximum Life (desecrated)`;

    const stats = loadWellTestStats();
    const unrevealed = parsePoE2Item(rawFoeCoilBeforeReveal, statMatcher);
    const unrevealedRanking = rankItemMods(unrevealed, { metaWeights: DEFAULT_META_WEIGHTS });
    const revealed = parsePoE2Item(rawFoeCoilAfterReveal, statMatcher);
    const revealedRanking = rankItemMods(revealed, { metaWeights: DEFAULT_META_WEIGHTS });

    const builtRevealed = buildTradeQuery(revealed, revealedRanking, {
      status: 'securable',
      priceOption: 'any',
      indexed: '3days',
      fuzzyPct: 0,
      tradeStats: stats,
      allowWeight2: false,
    });

    const evalRes = evaluateWellOfSoulsOptions(
      unrevealed,
      [
        '+42 to maximum Life',
        'Adds 1 to 23 Lightning Damage to Attacks',
        '+44 to Evasion Rating',
      ],
      statMatcher,
      DEFAULT_META_WEIGHTS,
      'fr',
    );
    const lifeOpt = evalRes.options.find((o) => o.cleanedText.includes('maximum Life'))!;

    const rarityMod = unrevealed.mods.find((m) => m.rawText.includes('Rarity'))!;
    const leechMod = unrevealed.mods.find((m) => m.rawText.includes('Leech'))!;

    const revealedWithUserFilters = buildTradeQuery(revealed, revealedRanking, {
      status: 'securable',
      priceOption: 'any',
      indexed: '3days',
      fuzzyPct: 0,
      overrides: [
        { id: 'req.lvl', enabled: false, max: null },
        { id: 'type.base', enabled: false },
        { id: 'type.ilvl', enabled: false, min: null, max: null },
        { id: 'type.rarity', enabled: true, option: 'nonunique' },
        { id: 'pseudo.pseudo_total_life', enabled: true, min: 42, max: null },
        { id: 'pseudo.pseudo_total_elemental_resistance', enabled: true, min: 52, max: null },
        { id: 'pseudo.pseudo_increased_item_found_rarity', enabled: true, min: 14, max: null },
        { id: leechMod.statMatch!.statId, enabled: true, min: 6, max: null },
        { id: 'pseudo.pseudo_number_of_empty_prefix_mods', enabled: false },
      ],
      tradeStats: stats,
      allowWeight2: false,
    });

    const userOverlayOverrides: FilterOverride[] = [
      { id: 'req.lvl', enabled: false, max: null },
      { id: 'type.base', enabled: false },
      { id: 'type.ilvl', enabled: false, min: null, max: null },
      { id: 'type.rarity', enabled: true, option: 'nonunique' },
      { id: 'pseudo.pseudo_total_elemental_resistance', enabled: true, min: 52, max: null },
      { id: rarityMod.statMatch!.statId, enabled: true, min: 14, max: null },
      { id: leechMod.statMatch!.statId, enabled: true, min: 6, max: null },
      { id: 'pseudo.pseudo_number_of_empty_prefix_mods', enabled: false },
    ];

    // Exact 0% comparison: payload must match revealed Foe Coil JSON identically, with zero desecrated.stat_* IDs
    const simOverridesExactParity = buildWellSimulatedOverrides({
      baseItem: unrevealed,
      baseRanking: unrevealedRanking,
      option: lifeOpt,
      baseOverrides: userOverlayOverrides,
      baseFuzzyPct: 0,
      candidateFuzzyPct: 0,
    });
    const builtSimulatedExactParity = buildTradeQuery(
      lifeOpt.simulatedItem,
      lifeOpt.simulatedRanking,
      {
        status: 'securable',
        priceOption: 'any',
        indexed: '3days',
        fuzzyPct: 0,
        overrides: simOverridesExactParity,
        tradeStats: stats,
        allowWeight2: false,
      },
    );

    const simPayloadJson = JSON.stringify(builtSimulatedExactParity.payload);
    expect(simPayloadJson).not.toContain('desecrated.');

    // Canonicalize `stats[0].filters` order before deep equality check on the full Trade2 payload
    const normalizePayload = (p: NonNullable<typeof builtSimulatedExactParity.payload>) => ({
      ...p,
      query: {
        ...p.query,
        stats: p.query.stats.map((g) => ({
          ...g,
          filters: [...g.filters].sort((a, b) => a.id.localeCompare(b.id)),
        })),
      },
    });

    expect(builtSimulatedExactParity.payload).toBeDefined();
    expect(revealedWithUserFilters.payload).toBeDefined();
    expect(normalizePayload(builtSimulatedExactParity.payload!)).toEqual(
      normalizePayload(revealedWithUserFilters.payload!),
    );
    expect(builtRevealed.payload?.query.type).toEqual(builtSimulatedExactParity.payload?.query.type);

    const flatSimFilters = (builtSimulatedExactParity.payload?.query.stats ?? []).flatMap((g) => g.filters);
    expect(flatSimFilters.find((f) => f.id === 'pseudo.pseudo_total_life')?.value?.min).toBe(42);
    expect((builtSimulatedExactParity.payload?.query.filters as Record<string, unknown>)['misc_filters']).toBeUndefined();
  });

  it('reconstructs 6-line Well of Souls OCR for Fulgent Joy (Time-Lost Emerald, iLvl 43), maps full Time-Lost stats, applies semantic weights, and avoids S?', () => {
    const fulgentJoyRaw = `Item Class: Jewels
Rarity: Rare
Fulgent Joy
Time-Lost Emerald
--------
Item Level: 43
--------
Small Passive Skills in Radius also grant Damage Penetrates 1% Elemental Resistances
Small Passive Skills in Radius also grant 1% increased Damage
Notable Passive Skills in Radius also grant 3% increased Attack Speed
Desecrated Suffix
--------
Desecrated`;

    const item = parsePoE2Item(fulgentJoyRaw, statMatcher);
    expect(item.category).toBe('jewel');
    expect(item.typeLine).toBe('Time-Lost Emerald');
    expect(item.itemLevel).toBe(43);

    // Exact 6 OCR lines captured at 1440p (2-line wrapped choices with tight ~32px intra-choice
    // spacing and ~110px inter-choice spacing, plus chrome lines ALT INSPECT & CONFIRM).
    const grouped = groupWellOfSoulsOcrBlocks(
      [
        { text: 'THE WELL OF SOULS', x: 180, y: 50, height: 30 },
        { text: 'ALT INSPECT', x: 460, y: 340, height: 20 },
        { text: 'NOTABLE PASSIVE SKILLS IN RADIUS ALSO GRANT HAZARDS', x: 14, y: 400, height: 24 },
        { text: 'HAVE 3% SURPASSING CHANCE TO REARM', x: 110, y: 432, height: 24 },
        { text: 'NOTABLE PASSIVE SKILLS IN RADIUS ALSO GRANT 8%', x: 18, y: 515, height: 24 },
        { text: 'INCREASED CRITICAL DAMAGE BONUS', x: 130, y: 547, height: 24 },
        { text: 'NOTABLE PASSIVE SKILLS IN RADIUS ALSO GRANT MANA', x: 15, y: 630, height: 24 },
        { text: 'FLASKS GAIN 0.1 CHARGES PER SECOND', x: 120, y: 662, height: 24 },
        { text: 'CONFIRM', x: 280, y: 760, height: 28 },
      ],
      { panelHeight: 880 },
    );

    expect(grouped).toEqual([
      'NOTABLE PASSIVE SKILLS IN RADIUS ALSO GRANT HAZARDS HAVE 3% SURPASSING CHANCE TO REARM',
      'NOTABLE PASSIVE SKILLS IN RADIUS ALSO GRANT 8% INCREASED CRITICAL DAMAGE BONUS',
      'NOTABLE PASSIVE SKILLS IN RADIUS ALSO GRANT MANA FLASKS GAIN 0.1 CHARGES PER SECOND',
    ]);
    expect(grouped[0]).toContain('3%');
    expect(grouped[1]).toContain('8%');
    expect(grouped[2]).toContain('0.1');

    const evaluation = evaluateWellOfSoulsOptions(
      item,
      grouped,
      statMatcher,
      DEFAULT_META_WEIGHTS,
      'fr',
    );

    expect(evaluation.slotAffixType).toBe('suffix');
    expect(evaluation.options).toHaveLength(3);
    expect(evaluation.options.every((o) => o.resolved)).toBe(true);

    // No deceptive "S?" or "P?" tier badges anywhere
    for (const opt of evaluation.options) {
      expect(opt.tierLabel).not.toContain('?');
      expect(opt.tierTooltip).toBeTruthy();
    }

    const critOpt = evaluation.options.find((o) => o.cleanedText.includes('CRITICAL DAMAGE BONUS'))!;
    const hazardOpt = evaluation.options.find((o) => o.cleanedText.includes('HAZARDS'))!;
    const manaFlaskOpt = evaluation.options.find((o) => o.cleanedText.includes('MANA FLASKS'))!;

    // Critical Damage Bonus is mapped Trade2, ranked #1, recommended, and beats Hazards & Mana Flasks
    expect(critOpt.rank).toBe(1);
    expect(critOpt.isRecommended).toBe(true);
    expect(critOpt.statMatch?.baseStatId).toBe('stat_2359002191');
    expect(critOpt.statMatch?.values[0]?.value).toBe(8);
    expect(critOpt.metaScore).toBeGreaterThan(0);
    expect(critOpt.metaScore).toBeGreaterThan(hazardOpt.metaScore);
    expect(critOpt.metaScore).toBeGreaterThan(manaFlaskOpt.metaScore);
    expect(critOpt.tierLabel).toBe('S');

    // Hazards and Mana Flasks map to their Time-Lost variants — NEVER to generic Traps / Flasks mods
    expect(hazardOpt.statMatch?.baseStatId).toBe('stat_3326644072');
    expect(hazardOpt.statMatch?.baseStatId).not.toBe('stat_138409382');
    expect(hazardOpt.statMatch?.templateText).toMatch(/^Notable Passive Skills in Radius also grant/i);
    expect(hazardOpt.metaScore).toBeLessThan(2.0);

    expect(manaFlaskOpt.statMatch?.baseStatId).toBe('stat_3939216292');
    expect(manaFlaskOpt.statMatch?.baseStatId).not.toBe('stat_731781020');
    expect(manaFlaskOpt.statMatch?.baseStatId).not.toBe('stat_2200293569');
    expect(manaFlaskOpt.statMatch?.templateText).toMatch(/^Notable Passive Skills in Radius also grant/i);
    expect(manaFlaskOpt.metaScore).toBeLessThan(2.0);
    expect(manaFlaskOpt.metaScore).toBeLessThan(hazardOpt.metaScore);
  });

  it('supports 3-line wrapped Well of Souls blocks via vertical clustering without dropping digitless lines', () => {
    const blocks = groupWellOfSoulsOcrBlocks(
      [
        { text: 'THE WELL OF SOULS', x: 180, y: 40, height: 30 },
        { text: 'NOTABLE PASSIVE SKILLS IN RADIUS', x: 20, y: 400, height: 22 },
        { text: 'ALSO GRANT INCREASED CRITICAL', x: 30, y: 428, height: 22 },
        { text: 'DAMAGE BONUS BY 8%', x: 80, y: 456, height: 22 },
        { text: '+42 to maximum Life', x: 140, y: 560, height: 22 },
        { text: 'CONFIRM', x: 280, y: 760, height: 28 },
      ],
      { panelHeight: 880 },
    );

    expect(blocks).toEqual([
      'NOTABLE PASSIVE SKILLS IN RADIUS ALSO GRANT INCREASED CRITICAL DAMAGE BONUS BY 8%',
      '+42 to maximum Life',
    ]);
  });

  it('resolves verified min-max roll ranges, quality metrics, casing and allSameAffixSlot for Emerald iLvl 68 Well choices', () => {
    const rawEmerald = `Item Class: Jewels
Rarity: Rare
Grim Eye
Emerald
--------
Item Level: 68
--------
17(12-18)% increased Evasion Rating
10(9-12)% increased Damage with Bows
4(2-4)% increased Attack Speed
Desecrated Suffix
--------
Desecrated`;

    const item = parsePoE2Item(rawEmerald, statMatcher);
    expect(item.category).toBe('jewel');
    expect(item.itemLevel).toBe(68);

    const evaluation = evaluateWellOfSoulsOptions(
      item,
      [
        '1% INCREASED INTELLIGENCE',
        '6% INCREASED DURATION OF DAMAGING AILMENTS ON ENEMIES',
        '8% INCREASED FLASK EFFECT DURATION',
      ],
      statMatcher,
      DEFAULT_META_WEIGHTS,
      'fr',
    );

    expect(evaluation.slotAffixType).toBe('suffix');
    expect(evaluation.allSameAffixSlot).toBe(true);
    expect(areAllWellOptionsSameAffixSlot(evaluation.options, 'suffix')).toBe(true);
    expect(
      areAllWellOptionsSameAffixSlot([
        { affixType: 'prefix' },
        { affixType: 'suffix' },
      ]),
    ).toBe(false);

    const intOpt = evaluation.options.find((o) => o.statMatch?.baseStatId === 'stat_656461285')!;
    const ailmentOpt = evaluation.options.find((o) => o.statMatch?.baseStatId === 'stat_1829102168')!;
    const flaskOpt = evaluation.options.find((o) => o.statMatch?.baseStatId === 'stat_3741323227')!;

    expect(intOpt.rollRange).toEqual({
      min: 1,
      max: 2,
      rollPct: 0,
      quality: 'min',
      isFixed: false,
      source: 'table',
    });
    expect(intOpt.displayText).toBe('1(1-2)% increased Intelligence');

    expect(ailmentOpt.rollRange).toEqual({
      min: 6,
      max: 9,
      rollPct: 0,
      quality: 'min',
      isFixed: false,
      source: 'table',
    });
    expect(ailmentOpt.displayText).toBe('6(6-9)% increased Duration of Damaging Ailments on Enemies');

    expect(flaskOpt.rollRange).toEqual({
      min: 6,
      max: 9,
      rollPct: 67,
      quality: 'high',
      isFixed: false,
      source: 'table',
    });
    expect(flaskOpt.displayText).toBe('8(6-9)% increased Flask Effect Duration');

    // No redundant template-stripping fallback green chips (e.g. "+1 Intelligence")
    expect(intOpt.statDeltas).toEqual([]);
    expect(ailmentOpt.statDeltas).toEqual([]);
    expect(flaskOpt.statDeltas).toEqual([]);
  });

  it('handles inline ranges (single & dual), fixed ranges, unknown mods, and casing normalization', () => {
    // 1. Inline dual range extracted cleanly without overwriting text
    const dualInline = resolveWellChoiceRollRange(
      {
        rawText: 'Adds 1(1-2) to 23(19-28) Lightning Damage to Attacks',
        cleanedText: 'Adds 1(1-2) to 23(19-28) Lightning Damage to Attacks',
        statMatch: null,
      },
      { category: 'accessory.ring', itemLevel: 68, baseType: 'Prismatic Ring' },
    );
    expect(dualInline).toEqual({
      min: 1,
      max: 2,
      secondary: { min: 19, max: 28 },
      rollPct: 0,
      quality: 'min',
      isFixed: false,
      source: 'inline',
    });

    // 2. Fixed range (min === max) on boots Movement Speed tier
    const bootsRaw = `Item Class: Boots
Rarity: Rare
Storm Greaves
Rough Greaves
--------
Item Level: 70
--------
+45 to maximum Life
Unrevealed Desecrated Prefix
--------
Desecrated`;
    const boots = parsePoE2Item(bootsRaw, statMatcher);
    const bootsEval = evaluateWellOfSoulsOptions(
      boots,
      ['30% INCREASED MOVEMENT SPEED'],
      statMatcher,
      DEFAULT_META_WEIGHTS,
      'en',
    );
    const msOpt = bootsEval.options[0]!;
    expect(msOpt.rollRange).toEqual({
      min: 30,
      max: 30,
      rollPct: 100,
      quality: 'max',
      isFixed: true,
      source: 'tier',
    });
    expect(msOpt.displayText).toBe('30% increased Movement Speed');

    // 3. Unknown mod returns undefined safely and keeps normalized lowercase text without invented range
    const unknownRange = resolveWellChoiceRollRange(
      {
        rawText: 'SOME COMPLETELY UNKNOWN MOD 12%',
        cleanedText: 'SOME COMPLETELY UNKNOWN MOD 12%',
        statMatch: null,
      },
      { category: 'jewel', itemLevel: 68, baseType: 'Emerald' },
    );
    expect(unknownRange).toBeUndefined();
    expect(
      formatWellModDisplayText({
        rawText: 'SOME COMPLETELY UNKNOWN MOD 12%',
        cleanedText: 'SOME COMPLETELY UNKNOWN MOD 12%',
        statMatch: null,
      }),
    ).toBe('Some completely unknown mod 12%');
    expect(
      normalizeWellModTextCasing(
        '8% INCREASED FLASK EFFECT DURATION',
        '#% increased Flask Effect Duration (jewel)',
      ),
    ).toBe('8% increased Flask Effect Duration');

    // 4. Time-Lost jewel must never borrow basic jewel ranges
    const timeLostMatch = statMatcher.matchTextFuzzy(
      '1% increased Intelligence',
      { sectionCategory: 'explicit', itemCategory: 'jewel' },
    );
    expect(
      resolveWellChoiceRollRange(
        {
          rawText: '1% increased Intelligence',
          cleanedText: '1% increased Intelligence',
          statMatch: timeLostMatch,
        },
        { category: 'jewel', itemLevel: 75, baseType: 'Time-Lost Emerald' },
      ),
    ).toBeUndefined();
  });
});
