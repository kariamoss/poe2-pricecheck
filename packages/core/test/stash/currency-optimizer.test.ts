import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CURRENCY_OPTIMIZER_CONFIG,
  EXALTED_SWEEP_KEY,
  buildCurrencyOptimizationPlan,
  buildExchangePairKey,
  buildStashWealthSummary,
  computeOptimizationBlocks,
  normalizeOptimizerItemKey,
  resolveCurrencyReserveQty,
  resolveGrowthFamilyKey,
  summarizeOptimizationSelection,
  type CurrencyExchangeSnapshot,
  type CurrencyRatesSnapshot,
  type StashItemEntry,
  type StashWealthSummary,
} from '../../src/index.js';

function makeEntry(
  itemId: string,
  typeLine: string,
  options: {
    stashName?: string;
    stackSize?: number;
    rarity?: StashItemEntry['rarity'];
    category?: string;
    name?: string;
    isUnique?: boolean;
  } = {},
): StashItemEntry {
  const rarity = options.rarity ?? 'Currency';
  const category = options.category ?? 'currency';
  const stackSize = options.stackSize ?? 1;
  const isUnique = options.isUnique ?? rarity === 'Unique';
  return {
    itemId,
    stashName: options.stashName ?? 'Currency',
    x: 0,
    y: 0,
    w: 1,
    h: 1,
    ...(options.name ? { name: options.name } : {}),
    typeLine,
    rarity,
    category,
    stackSize,
    indexedAt: '2026-12-27T12:00:00Z',
    parsedItem: {
      rawText: typeLine,
      itemClass: category.startsWith('map.') ? 'Maps' : 'Stackable Currency',
      category,
      rarity,
      ...(options.name ? { name: options.name } : {}),
      typeLine,
      isUnique,
      properties: {},
      requirements: {},
      sockets: { total: 0, linked: 0, runes: 0 },
      stackSize: { current: stackSize, max: 100 },
      states: {
        corrupted: false,
        doubleCorrupted: false,
        mirrored: false,
        sanctified: false,
        unidentified: false,
        fractured: false,
        desecrated: false,
      },
      affixCounts: {
        prefixes: 0,
        suffixes: 0,
        emptyPrefixes: 0,
        emptySuffixes: 0,
      },
      mods: [],
      mode: 'ctrl-c',
    },
  };
}

function makeRates(overrides: Partial<CurrencyRatesSnapshot> = {}): CurrencyRatesSnapshot {
  return {
    league: 'Standard',
    ratesInExalted: {
      exalted: 1,
      chaos: 6,
      divine: 150,
      scrap: 2.5,
      whetstone: 1.5,
      vaal: 3,
      regal: 0.5,
      alch: 1,
      artificers: 1.142857,
      'crimson-copper': 8.75,
      'greater-essence-of-haste': 10,
      'omen-of-whittling': 40,
      'omen-of-light': 45,
      'fracturing-orb': 90,
      'ancient-jawbone': 30,
      'illiquid-soul-core': 12,
      'iron-rune': 1.2,
    },
    divineInExalted: 150,
    chaosInExalted: 6,
    divineInChaos: 25,
    fetchedAt: 1_700_000_000_000,
    source: 'poe.ninja',
    exchangeCatalog: {
      divine: {
        id: 'divine',
        name: 'Divine Orb',
        category: 'Currency',
        primaryValue: 1,
        valueInExalted: 150,
        volumePrimaryValue: 5000,
        sparkline: { data: [0, 0, 0, 0, 0, 0, 0], totalChange: 0 },
      },
      exalted: {
        id: 'exalted',
        name: 'Exalted Orb',
        category: 'Currency',
        primaryValue: 1 / 150,
        valueInExalted: 1,
        volumePrimaryValue: 9000,
        sparkline: { data: [0, 0, 0, 0, 0, 0, 0], totalChange: 0 },
      },
      chaos: {
        id: 'chaos',
        name: 'Chaos Orb',
        category: 'Currency',
        primaryValue: 6 / 150,
        valueInExalted: 6,
        volumePrimaryValue: 4000,
        sparkline: { data: [0, 0, -2, -4, -6, -8, -10], totalChange: -10 },
      },
      scrap: {
        id: 'scrap',
        name: "Armourer's Scrap",
        category: 'Currency',
        primaryValue: 2.5 / 150,
        valueInExalted: 2.5,
        volumePrimaryValue: 200,
        sparkline: { data: [0, 0, 0, 0, 0, 0, -2], totalChange: -2 },
      },
      whetstone: {
        id: 'whetstone',
        name: "Blacksmith's Whetstone",
        category: 'Currency',
        primaryValue: 1.5 / 150,
        valueInExalted: 1.5,
        volumePrimaryValue: 150,
        sparkline: { data: [0, 0, 0, 0, 0, 0, 1], totalChange: 1 },
      },
      vaal: {
        id: 'vaal',
        name: 'Vaal Orb',
        category: 'Currency',
        primaryValue: 3 / 150,
        valueInExalted: 3,
        volumePrimaryValue: 300,
        sparkline: { data: [0, 0, 0, 0, 0, 0, 0], totalChange: 0 },
      },
      regal: {
        id: 'regal',
        name: 'Regal Orb',
        category: 'Currency',
        primaryValue: 0.5 / 150,
        valueInExalted: 0.5,
        volumePrimaryValue: 120,
        sparkline: { data: [0, 0, 0, 0, 0, 0, 0], totalChange: 0 },
      },
      alch: {
        id: 'alch',
        name: 'Orb of Alchemy',
        category: 'Currency',
        primaryValue: 1 / 150,
        valueInExalted: 1,
        volumePrimaryValue: 120,
        sparkline: { data: [0, 0, 0, 0, 0, 0, 0], totalChange: 0 },
      },
      artificers: {
        id: 'artificers',
        name: "Artificer's Orb",
        category: 'Currency',
        primaryValue: 1.142857 / 150,
        valueInExalted: 1.142857,
        volumePrimaryValue: 200,
        sparkline: { data: [0, 0, -1, -2, -3, -4, -5], totalChange: -5 },
      },
      'crimson-copper': {
        id: 'crimson-copper',
        name: 'Sanguar Resin',
        category: 'Forgemarks',
        primaryValue: 8.75 / 150,
        valueInExalted: 8.75,
        volumePrimaryValue: 40,
        sparkline: { data: [0, 10, 25, 40, 55, 70, 79], totalChange: 79 },
      },
      'greater-essence-of-haste': {
        id: 'greater-essence-of-haste',
        name: 'Greater Essence of Haste',
        category: 'Essences',
        primaryValue: 10 / 150,
        valueInExalted: 10,
        volumePrimaryValue: 80,
        sparkline: { data: [0, 0, -1, -2, -2, -3, -3], totalChange: -3 },
      },
      'omen-of-whittling': {
        id: 'omen-of-whittling',
        name: 'Omen of Whittling',
        category: 'Ritual',
        primaryValue: 40 / 150,
        valueInExalted: 40,
        volumePrimaryValue: 120,
        sparkline: { data: [0, 3, 6, 9, 12, 16, 18], totalChange: 18 },
      },
      'omen-of-light': {
        id: 'omen-of-light',
        name: 'Omen of Light',
        category: 'Ritual',
        primaryValue: 45 / 150,
        valueInExalted: 45,
        volumePrimaryValue: 90,
        sparkline: { data: [0, 2, 5, 8, 10, 13, 15], totalChange: 15 },
      },
      'fracturing-orb': {
        id: 'fracturing-orb',
        name: 'Fracturing Orb',
        category: 'Currency',
        primaryValue: 90 / 150,
        valueInExalted: 90,
        volumePrimaryValue: 110,
        sparkline: { data: [0, 4, 8, 12, 16, 20, 24], totalChange: 24 },
      },
      'ancient-jawbone': {
        id: 'ancient-jawbone',
        name: 'Ancient Jawbone',
        category: 'Abyss',
        primaryValue: 30 / 150,
        valueInExalted: 30,
        volumePrimaryValue: 22,
        sparkline: { data: [0, 2, 4, 6, 8, 10, 12], totalChange: 12 },
      },
      'illiquid-soul-core': {
        id: 'illiquid-soul-core',
        name: 'Illiquid Soul Core',
        category: 'SoulCores',
        primaryValue: 12 / 150,
        valueInExalted: 12,
        volumePrimaryValue: 1.5, // LOW liquidity -> MUST NEVER be bought in Block 2!
        sparkline: { data: [0, 10, 25, 40, 55, 70, 95], totalChange: 95 },
      },
      'iron-rune': {
        id: 'iron-rune',
        name: 'Iron Rune',
        category: 'Runes',
        primaryValue: 1.2 / 150,
        valueInExalted: 1.2,
        volumePrimaryValue: 30,
        sparkline: { data: [0, 0, 0, 0, 0, 0, 0], totalChange: 0 },
      },
    },
    ...overrides,
  };
}

function makeSummary(entries: StashItemEntry[], rates: CurrencyRatesSnapshot): StashWealthSummary {
  return buildStashWealthSummary(entries, {}, null, { rates });
}

describe('currency-optimizer v2', () => {
  it('applies reserve floors per profile, reserveOverrides, ignoredItems, and permanently protects Divine Orb', () => {
    const entries = [
      makeEntry('div-1', 'Divine Orb', { stackSize: 12 }),
      makeEntry('scrap-1', "Armourer's Scrap", { stashName: 'Currency', stackSize: 25 }),
      makeEntry('scrap-2', "Armourer's Scrap", { stashName: 'Dump', stackSize: 34 }),
      makeEntry('vaal-1', 'Vaal Orb', { stackSize: 20 }),
      makeEntry('rune-1', 'Iron Rune', { stackSize: 25 }),
    ];
    const rates = makeRates();
    const summary = makeSummary(entries, rates);

    expect(resolveCurrencyReserveQty('Divine Orb', DEFAULT_CURRENCY_OPTIMIZER_CONFIG)).toBe(
      Number.POSITIVE_INFINITY,
    );
    expect(resolveCurrencyReserveQty("Armourer's Scrap", DEFAULT_CURRENCY_OPTIMIZER_CONFIG)).toBe(10);
    expect(resolveCurrencyReserveQty('Iron Rune', DEFAULT_CURRENCY_OPTIMIZER_CONFIG)).toBe(0);

    const hackedConfig = {
      ...DEFAULT_CURRENCY_OPTIMIZER_CONFIG,
      profile: 'max-liquidation' as const,
      reserveOverrides: {
        [normalizeOptimizerItemKey('Divine Orb')]: 0,
        [normalizeOptimizerItemKey("Armourer's Scrap")]: 20,
      },
      ignoredItems: [normalizeOptimizerItemKey('Iron Rune')],
    };
    const plan = buildCurrencyOptimizationPlan(summary, rates, hackedConfig);

    expect(plan.divineInStock).toBe(12);
    expect(plan.allCandidates.some((c) => c.exchangeId === 'divine')).toBe(false);

    const scrap = plan.sellCandidates.find((c) => c.exchangeId === 'scrap');
    expect(scrap).toBeDefined();
    expect(scrap?.totalQty).toBe(59);
    expect(scrap?.reserveQty).toBe(20);
    expect(scrap?.excessQty).toBe(39);
    expect(scrap?.hasReserveOverride).toBe(true);
    expect(scrap?.tabNames).toEqual(['Currency', 'Dump']);

    expect(plan.sellCandidates.some((c) => c.exchangeId === 'iron-rune')).toBe(false);
    expect(plan.ignoredCandidates.some((c) => c.exchangeId === 'iron-rune')).toBe(true);

    const craftPlan = buildCurrencyOptimizationPlan(summary, rates, {
      ...DEFAULT_CURRENCY_OPTIMIZER_CONFIG,
      profile: 'active-craft',
    });
    const craftScrap = craftPlan.sellCandidates.find((c) => c.exchangeId === 'scrap');
    expect(craftScrap?.reserveQty).toBe(30);
    expect(craftScrap?.excessQty).toBe(29);
  });

  it('excludes Uniques, Waystones, trial keys, and non-Ange items', () => {
    const entries = [
      makeEntry('uniq-1', 'Jade Amulet', { name: 'Astramentis', rarity: 'Unique', category: 'accessory.amulet' }),
      makeEntry('ws-1', 'Waystone (Tier 15)', { rarity: 'Rare', category: 'map.waystone' }),
      makeEntry('barya-1', 'Djinn Barya', { rarity: 'Normal', category: 'map.barya' }),
      makeEntry('ult-1', 'Inscribed Ultimatum', { rarity: 'Normal', category: 'map.ultimatum' }),
      makeEntry('unknown-1', 'Mysterious Unlisted Orb', { rarity: 'Currency', category: 'currency' }),
      makeEntry('scrap-1', "Armourer's Scrap", { stackSize: 30 }),
    ];
    const rates = makeRates();
    const plan = buildCurrencyOptimizationPlan(makeSummary(entries, rates), rates);

    expect(plan.allCandidates.map((c) => c.exchangeId)).toEqual(['scrap']);
  });

  it('selects ALL eroding/stagnant Block 1 items without Pareto 80% cutoff and holds rising items', () => {
    const entries = [
      makeEntry('sanguar-1', 'Sanguar Resin', { stackSize: 10, category: 'currency' }), // +79% -> held
      makeEntry('ess-1', 'Greater Essence of Haste', { stackSize: 12 }), // 120 ex
      makeEntry('scrap-1', "Armourer's Scrap", { stackSize: 50 }), // excess 40 -> 100 ex
      makeEntry('vaal-1', 'Vaal Orb', { stackSize: 15 }), // excess 10 -> 30 ex
      makeEntry('whet-1', "Blacksmith's Whetstone", { stackSize: 22 }), // excess 12 -> 18 ex
      makeEntry('alch-1', 'Orb of Alchemy', { stackSize: 18 }), // excess 8 -> 8 ex (< 15 ex threshold)
    ];
    const rates = makeRates();
    const plan = buildCurrencyOptimizationPlan(makeSummary(entries, rates), rates, {
      minTradeExalted: 15,
    });

    // Sanguar Resin is held in growth pocket and NOT in Block 1 sellCandidates
    const sanguar = plan.holdRisingCandidates.find((c) => c.exchangeId === 'crimson-copper');
    expect(sanguar).toBeDefined();
    expect(sanguar?.recommendation).toBe('hold-rising');
    expect(plan.defaultSelectedKeys).not.toContain(sanguar!.key);
    expect(plan.portfolio.heldGrowthExalted).toBeCloseTo(87.5, 1);

    // ALL 4 eligible eroding/stagnant items are selected (no 80% Pareto cutoff!)
    expect(plan.sellCandidates.length).toBe(4);
    expect(plan.defaultSelectedKeys.length).toBe(4);
    expect(plan.belowThresholdCandidates.some((c) => c.exchangeId === 'alch')).toBe(true);
    expect(plan.consolidation.coveragePct).toBeCloseTo(100, 1);
  });

  it('keeps >= +5% rising items out of Block 1 Purge and leaves +2%..+5% unchecked by default', () => {
    const rates = makeRates({
      exchangeCatalog: {
        ...makeRates().exchangeCatalog!,
        'ess-plus-68': {
          id: 'ess-plus-68',
          name: 'Greater Essence of Torment',
          category: 'Essences',
          primaryValue: 10 / 150,
          valueInExalted: 10,
          volumePrimaryValue: 80,
          sparkline: { data: [0, 1, 2, 3, 4, 5.5, 6.8], totalChange: 6.8 },
        },
        'ess-plus-11': {
          id: 'ess-plus-11',
          name: 'Greater Essence of Ice',
          category: 'Essences',
          primaryValue: 10 / 150,
          valueInExalted: 10,
          volumePrimaryValue: 80,
          sparkline: { data: [0, 2, 4, 6, 8, 9.5, 11], totalChange: 11 },
        },
        'ess-plus-14': {
          id: 'ess-plus-14',
          name: 'Greater Essence of Mind',
          category: 'Essences',
          primaryValue: 10 / 150,
          valueInExalted: 10,
          volumePrimaryValue: 80,
          sparkline: { data: [0, 2, 4, 7, 9, 12, 14], totalChange: 14 },
        },
        'ess-slight-35': {
          id: 'ess-slight-35',
          name: 'Greater Essence of Flame',
          category: 'Essences',
          primaryValue: 10 / 150,
          valueInExalted: 10,
          volumePrimaryValue: 80,
          sparkline: { data: [0, 0.5, 1, 1.5, 2, 2.8, 3.5], totalChange: 3.5 },
        },
      },
    });
    const entries = [
      makeEntry('e1', 'Greater Essence of Torment', { stackSize: 5 }), // +6.8% -> hold-rising
      makeEntry('e2', 'Greater Essence of Ice', { stackSize: 5 }), // +11% -> hold-rising
      makeEntry('e3', 'Greater Essence of Mind', { stackSize: 5 }), // +14% -> hold-rising
      makeEntry('e4', 'Greater Essence of Flame', { stackSize: 5 }), // +3.5% -> Block 1 unchecked
      makeEntry('s1', "Armourer's Scrap", { stackSize: 30 }), // -2% -> Block 1 checked
    ];
    const plan = buildCurrencyOptimizationPlan(makeSummary(entries, rates), rates);

    expect(plan.config.holdRisingThresholdPct).toBe(5);
    const holdIds = plan.holdRisingCandidates.map((c) => c.exchangeId);
    expect(holdIds).toContain('ess-plus-68');
    expect(holdIds).toContain('ess-plus-11');
    expect(holdIds).toContain('ess-plus-14');

    const slight = plan.sellCandidates.find((c) => c.exchangeId === 'ess-slight-35');
    expect(slight).toBeDefined();
    expect(slight?.slightlyPositive).toBe(true);
    expect(slight?.defaultSelected).toBe(false);
    expect(plan.defaultSelectedKeys).not.toContain(slight!.key);

    const scrap = plan.sellCandidates.find((c) => c.exchangeId === 'scrap');
    expect(scrap?.defaultSelected).toBe(true);
    expect(plan.defaultSelectedKeys).toContain(scrap!.key);
  });

  it('enforces integer buy orders, max 1 pick per family, anti-FOMO ranking, and transparent spare chaos toggle', () => {
    const rates = makeRates({
      divineInExalted: 150,
      chaosInExalted: 6,
      divineInChaos: 25,
      exchangeCatalog: {
        divine: {
          id: 'divine',
          name: 'Divine Orb',
          category: 'Currency',
          primaryValue: 1,
          valueInExalted: 150,
          volumePrimaryValue: 5000,
          sparkline: { data: [0, 0, 0, 0, 0, 0, 0], totalChange: 0 },
        },
        exalted: {
          id: 'exalted',
          name: 'Exalted Orb',
          category: 'Currency',
          primaryValue: 1 / 150,
          valueInExalted: 1,
          volumePrimaryValue: 9000,
          sparkline: { data: [0, 0, 0, 0, 0, 0, 0], totalChange: 0 },
        },
        chaos: {
          id: 'chaos',
          name: 'Chaos Orb',
          category: 'Currency',
          primaryValue: 6 / 150,
          valueInExalted: 6,
          volumePrimaryValue: 4000,
          sparkline: { data: [0, 0, 0, 0, 0, 0, 0], totalChange: 0 },
        },
        // Two high-liquidity Catalysts — MUST NOT both be selected!
        'adaptive-catalyst': {
          id: 'adaptive-catalyst',
          name: 'Adaptive Catalyst',
          category: 'Breach',
          primaryValue: 11 / 150,
          valueInExalted: 11,
          volumePrimaryValue: 150,
          sparkline: { data: [0, 5, 10, 15, 22, 30, 38], totalChange: 38 },
        },
        'flesh-catalyst': {
          id: 'flesh-catalyst',
          name: 'Flesh Catalyst',
          category: 'Breach',
          primaryValue: 9 / 150,
          valueInExalted: 9,
          volumePrimaryValue: 140,
          sparkline: { data: [0, 4, 9, 14, 20, 27, 35], totalChange: 35 },
        },
        // Meta-dependent +250% spike (FOMO trap) -> MUST lose to healthy good_store!
        'spike-meta-rune': {
          id: 'spike-meta-rune',
          name: 'Hype Meta Rune',
          category: 'Runes',
          primaryValue: 14 / 150,
          valueInExalted: 14,
          volumePrimaryValue: 100,
          sparkline: { data: [0, 30, 70, 110, 160, 210, 250], totalChange: 250 },
        },
        // Healthy good_store reserves
        'omen-of-whittling': {
          id: 'omen-of-whittling',
          name: 'Omen of Whittling',
          category: 'Ritual',
          primaryValue: 25 / 150,
          valueInExalted: 25,
          volumePrimaryValue: 120,
          sparkline: { data: [0, 3, 6, 10, 14, 18, 22], totalChange: 22 },
        },
        'ancient-jawbone': {
          id: 'ancient-jawbone',
          name: 'Ancient Jawbone',
          category: 'Abyss',
          primaryValue: 22 / 150,
          valueInExalted: 22,
          volumePrimaryValue: 95,
          sparkline: { data: [0, 3, 5, 8, 12, 15, 19], totalChange: 19 },
        },
      },
    });

    const entries = [
      makeEntry('div-1', 'Divine Orb', { stackSize: 4 }), // 600 ex
      makeEntry('chaos-1', 'Chaos Orb', { stackSize: 65 }), // reserve 5 -> 60 spare = 360 ex
    ];

    const plan = buildCurrencyOptimizationPlan(makeSummary(entries, rates), rates, {
      divineTargetPct: 50,
      minTradeExalted: 15,
    });

    expect(plan.reallocation.orders.length).toBe(3);

    // Every Block 2 order uses strictly INTEGER payAmount and estimatedReceiveQty >= 1
    for (const order of plan.reallocation.orders) {
      expect(Number.isInteger(order.payAmount)).toBe(true);
      expect(Number.isInteger(order.estimatedReceiveQty)).toBe(true);
      expect(order.payAmount).toBeGreaterThanOrEqual(1);
      expect(order.estimatedReceiveQty).toBeGreaterThanOrEqual(1);
    }

    // Family diversification: at most 1 item per family (never 2 Catalysts!)
    const families = plan.reallocation.orders.map((o) =>
      resolveGrowthFamilyKey({ name: o.name, category: o.category }),
    );
    expect(new Set(families).size).toBe(families.length);

    // Healthy good_store reserves beat the +250% meta-dependent spike!
    const pickedIds = plan.reallocation.orders.map((o) => o.exchangeId);
    expect(pickedIds).toContain('omen-of-whittling');
    expect(pickedIds).toContain('ancient-jawbone');
    expect(pickedIds).not.toContain('spike-meta-rune');

    // Transparent spare Chaos toggle moves 60 spare chaos cleanly into heldGrowthExalted
    const withoutChaos = computeOptimizationBlocks(plan, plan.defaultSelectedKeys, undefined, {
      includeSpareChaos: false,
    });
    expect(withoutChaos.reallocation.spareChaosIncluded).toBe(false);
    expect(withoutChaos.portfolio.heldSpareChaosUnits).toBe(60);
    expect(withoutChaos.portfolio.heldGrowthExalted).toBeCloseTo(360, 1);
    expect(withoutChaos.reallocation.availableCashExalted).toBe(0);
  });

  it('prevents severe Chaos Math.floor rounding loss (Artificer Orb x28 ~= 1.96 chaos)', () => {
    const chaosInEx = 16.32653; // 32 ex / 1.96 chaos
    const unitEx = 32 / 28; // 1.142857 ex
    const rates = makeRates({
      divineInExalted: 380,
      chaosInExalted: chaosInEx,
      divineInChaos: 380 / chaosInEx,
      ratesInExalted: {
        exalted: 1,
        chaos: chaosInEx,
        divine: 380,
        artificers: unitEx,
      },
      exchangeCatalog: {
        divine: {
          id: 'divine',
          name: 'Divine Orb',
          category: 'Currency',
          primaryValue: 1,
          valueInExalted: 380,
          volumePrimaryValue: 5000,
        },
        exalted: {
          id: 'exalted',
          name: 'Exalted Orb',
          category: 'Currency',
          primaryValue: 1 / 380,
          valueInExalted: 1,
          volumePrimaryValue: 9000,
        },
        chaos: {
          id: 'chaos',
          name: 'Chaos Orb',
          category: 'Currency',
          primaryValue: chaosInEx / 380,
          valueInExalted: chaosInEx,
          volumePrimaryValue: 4000,
        },
        artificers: {
          id: 'artificers',
          name: "Artificer's Orb",
          category: 'Currency',
          primaryValue: unitEx / 380,
          valueInExalted: unitEx,
          volumePrimaryValue: 250,
          maxVolumeCurrency: 'chaos',
        },
      },
    });

    const digest: CurrencyExchangeSnapshot = {
      league: 'Standard',
      fetchedAt: 1_700_000_000_000,
      source: 'ggg-cdn',
      pairs: {
        [buildExchangePairKey('divine', 'chaos')]: {
          baseId: 'divine',
          quoteId: 'chaos',
          baseVolume: 100,
          quoteVolume: 2300,
          lowestRatio: 23,
          highestRatio: 23.5,
          vwapRatio: 23.27,
        },
        [buildExchangePairKey('divine', 'exalted')]: {
          baseId: 'divine',
          quoteId: 'exalted',
          baseVolume: 100,
          quoteVolume: 38_000,
          lowestRatio: 378,
          highestRatio: 382,
          vwapRatio: 380,
        },
        [buildExchangePairKey('artificers', 'chaos')]: {
          baseId: 'artificers',
          quoteId: 'chaos',
          baseVolume: 500,
          quoteVolume: 100,
          lowestRatio: 0.068,
          highestRatio: 0.072,
          vwapRatio: 0.07, // 28 * 0.07 = 1.96 chaos!
        },
        [buildExchangePairKey('artificers', 'exalted')]: {
          baseId: 'artificers',
          quoteId: 'exalted',
          baseVolume: 500,
          quoteVolume: 1000,
          lowestRatio: 1.1,
          highestRatio: 1.18,
          vwapRatio: unitEx,
        },
      },
    };

    // Stock 33 -> light-farm reserve 5 -> excess 28 Artificer's Orbs (~32 ex ≈ 1.96 chaos)
    const entries = [makeEntry('art-1', "Artificer's Orb", { stackSize: 33 })];

    // With minTradeExalted = 15: adjusts sellQty down to 15 -> 1 chaos (leftover 13, loss <= 12%)
    const planAdjust = buildCurrencyOptimizationPlan(
      makeSummary(entries, rates),
      rates,
      { minTradeExalted: 15 },
      { exchangeSnapshot: digest },
    );
    const artAdj = planAdjust.sellCandidates.find((c) => c.exchangeId === 'artificers');
    expect(artAdj).toBeDefined();
    expect(artAdj?.roundingLossPct).toBeLessThanOrEqual(12);
    expect(artAdj?.targetCurrencyId).toBe('chaos');
    expect(artAdj?.estimatedTargetQty).toBe(1);
    expect(artAdj?.sellQty).toBe(15);
    expect(artAdj?.leftoverQty).toBe(13);
    expect(artAdj?.roundingAdjusted).toBe(true);

    // With minTradeExalted = 25: downward qty (15 -> ~17.1 ex) is below minTrade -> switches to Exalted Orb!
    const planFallback = buildCurrencyOptimizationPlan(
      makeSummary(entries, rates),
      rates,
      { minTradeExalted: 25 },
      { exchangeSnapshot: digest },
    );
    const artFb = planFallback.sellCandidates.find((c) => c.exchangeId === 'artificers');
    expect(artFb).toBeDefined();
    expect(artFb?.targetCurrencyId).toBe('exalted');
    expect(artFb?.sellQty).toBe(28);
    expect(artFb?.roundingFallbackToExalt).toBe(true);
    expect(artFb?.estimatedTargetQty).toBe(32);
  });

  it('adds an explicit final Exalted -> Chaos sweep line when spare + sale Exalts remain', () => {
    const entries = [
      makeEntry('ex-1', 'Exalted Orb', { stackSize: 50 }), // reserve 20 -> 30 spare ex
      makeEntry('scrap-1', "Armourer's Scrap", { stackSize: 30 }), // excess 20 -> 50 ex (no chaos pair)
    ];
    const rates = makeRates({
      divineInExalted: 380,
      chaosInExalted: 16,
      divineInChaos: 23.75,
      ratesInExalted: {
        exalted: 1,
        chaos: 16,
        divine: 380,
        scrap: 2.5,
      },
      exchangeCatalog: {
        divine: {
          id: 'divine',
          name: 'Divine Orb',
          category: 'Currency',
          primaryValue: 1,
          valueInExalted: 380,
          volumePrimaryValue: 5000,
        },
        exalted: {
          id: 'exalted',
          name: 'Exalted Orb',
          category: 'Currency',
          primaryValue: 1 / 380,
          valueInExalted: 1,
          volumePrimaryValue: 9000,
        },
        chaos: {
          id: 'chaos',
          name: 'Chaos Orb',
          category: 'Currency',
          primaryValue: 16 / 380,
          valueInExalted: 16,
          volumePrimaryValue: 4000,
        },
        scrap: {
          id: 'scrap',
          name: "Armourer's Scrap",
          category: 'Currency',
          primaryValue: 2.5 / 380,
          valueInExalted: 2.5,
          volumePrimaryValue: 10, // low volume so sells -> Exalted Orb
        },
      },
    });

    const plan = buildCurrencyOptimizationPlan(makeSummary(entries, rates), rates, {
      minTradeExalted: 15,
    });

    expect(plan.exaltedSweep).not.toBeNull();
    expect(plan.exaltedSweep?.spareExaltedInStock).toBe(30);
    expect(plan.exaltedSweep?.exaltedFromSales).toBe(50);
    expect(plan.exaltedSweep?.totalPoolExalted).toBe(80);
    expect(plan.exaltedSweep?.targetCurrencyId).toBe('chaos');
    expect(plan.exaltedSweep?.estimatedTargetQty).toBe(5);
    expect(plan.exaltedSweep?.sellQty).toBe(80);
  });

  it('caps Divine buys when already >= divineTargetPct (50%) and diversifies into 2-3 H/M rising picks', () => {
    // 4 Divine in stock = 600 ex; 60 Chaos spare (reserve 5 -> 55 spare) = 330 ex; Sanguar Resin = 87.5 ex
    // Total investable = 600 + 330 + 87.5 = 1017.5 ex -> Divine = 59.0% (>= 50%!)
    const entries = [
      makeEntry('div-1', 'Divine Orb', { stackSize: 4 }),
      makeEntry('chaos-1', 'Chaos Orb', { stackSize: 60 }),
      makeEntry('sanguar-1', 'Sanguar Resin', { stackSize: 10 }),
    ];
    const rates = makeRates();
    const plan = buildCurrencyOptimizationPlan(makeSummary(entries, rates), rates, {
      divineTargetPct: 50,
      minTradeExalted: 15,
    });

    expect(plan.portfolio.currentDivinePct).toBeGreaterThanOrEqual(50);
    expect(plan.reallocation.allocationCase).toBe('growth-allocation');

    // NEVER buys another Divine Orb when already >= 50%
    expect(plan.reallocation.orders.some((o) => o.exchangeId === 'divine')).toBe(false);

    // Allocates across 2-3 liquid (H/M) rising candidates
    expect(plan.reallocation.orders.length).toBeGreaterThanOrEqual(2);
    expect(plan.reallocation.orders.length).toBeLessThanOrEqual(3);

    // Strictly excludes Low-liquidity ('illiquid-soul-core') despite +95% trend!
    expect(plan.reallocation.orders.some((o) => o.exchangeId === 'illiquid-soul-core')).toBe(false);

    for (const order of plan.reallocation.orders) {
      expect(['high', 'medium']).toContain(order.liquidityTier);
      expect(order.allocationPct).toBeLessThanOrEqual(50);
      expect(order.trend7dVsDivPct).toBeGreaterThan(0);
    }
  });

  it('buys Divine first when below divineTargetPct (50%), or parks in Chaos when < 1 Divine', () => {
    const rates = makeRates();

    // Case A: 1 Divine (150 ex) + 40 Chaos spare (reserve 5 -> 35 spare = 210 ex) + 10 Sanguar (87.5 ex)
    // Total = 447.5 ex -> Divine = 33.5% (< 50%!) -> target = 223.75 ex -> shortfall 73.75 ex (<= 0.5 div = 75)
    // With divineTargetPct = 70: target = 313.25 ex -> shortfall 163.25 ex -> buys 1 Divine!
    const entriesA = [
      makeEntry('div-1', 'Divine Orb', { stackSize: 1 }),
      makeEntry('chaos-1', 'Chaos Orb', { stackSize: 40 }),
      makeEntry('sanguar-1', 'Sanguar Resin', { stackSize: 10 }),
    ];
    const planBuyDiv = buildCurrencyOptimizationPlan(makeSummary(entriesA, rates), rates, {
      divineTargetPct: 70,
    });
    expect(planBuyDiv.portfolio.currentDivinePct).toBeLessThan(70);
    expect(planBuyDiv.reallocation.orders[0]?.exchangeId).toBe('divine');
    expect(planBuyDiv.reallocation.orders[0]?.role).toBe('divine-core');
    expect(planBuyDiv.reallocation.orders[0]?.estimatedReceiveQty).toBe(1);

    // Case B: 0 Divine + 15 Chaos spare (reserve 5 -> 10 spare = 60 ex < 1 div) -> parks in Chaos buffer!
    const entriesB = [
      makeEntry('chaos-1', 'Chaos Orb', { stackSize: 15 }),
      makeEntry('sanguar-1', 'Sanguar Resin', { stackSize: 10 }),
    ];
    const planPark = buildCurrencyOptimizationPlan(makeSummary(entriesB, rates), rates, {
      divineTargetPct: 50,
    });
    expect(planPark.reallocation.allocationCase).toBe('parked-chaos-for-divine');
    expect(planPark.reallocation.orders.length).toBe(1);
    expect(planPark.reallocation.orders[0]?.exchangeId).toBe('chaos');
    expect(planPark.reallocation.orders[0]?.role).toBe('buffer-chaos');
  });

  it('recalculates Block 2 immediately when actualProceedsOverrides changes Ange proceeds', () => {
    const entries = [
      makeEntry('div-1', 'Divine Orb', { stackSize: 4 }),
      makeEntry('scrap-1', "Armourer's Scrap", { stackSize: 50 }), // excess 40 -> 100 ex
      makeEntry('ex-1', 'Exalted Orb', { stackSize: 20 }), // reserve 20 -> 0 spare
    ];
    const rates = makeRates();
    const plan = buildCurrencyOptimizationPlan(makeSummary(entries, rates), rates, {
      divineTargetPct: 50,
    });

    const scrap = plan.sellCandidates.find((c) => c.exchangeId === 'scrap')!;
    const beforeCash = plan.reallocation.availableCashExalted;

    // User actually received 35 Chaos (210 ex!) instead of snapshot estimate
    const updated = computeOptimizationBlocks(plan, plan.defaultSelectedKeys, {
      [scrap.key]: { currency: 'Chaos Orb', amount: 35, done: true },
    });
    expect(updated.reallocation.availableChaosUnits).toBeCloseTo(35, 1);
    expect(updated.reallocation.availableCashExalted).toBeCloseTo(35 * 6, 1);
    expect(updated.reallocation.availableCashExalted).not.toBeCloseTo(beforeCash, 1);

    // Turning off Exalted sweep override preserves Exalted units
    const summaryWithOverride = summarizeOptimizationSelection(
      plan,
      plan.defaultSelectedKeys,
      undefined,
      {
        [scrap.key]: { currency: 'Exalted Orb', amount: 120, done: true },
        [EXALTED_SWEEP_KEY]: { currency: 'Chaos Orb', amount: 20, done: false },
      },
    );
    expect(summaryWithOverride.totalAvailableExalted).toBeCloseTo(120, 1);
  });

  it('never downgrades Chaos Orb -> Exalted Orb when Chaos -> Divine beats Exalt -> Divine', () => {
    const chaosInEx = 380 / 22.7;
    const realRates = makeRates({
      divineInExalted: 380,
      chaosInExalted: chaosInEx,
      divineInChaos: 22.7,
      ratesInExalted: {
        exalted: 1,
        chaos: chaosInEx,
        divine: 380,
      },
      exchangeCatalog: {
        divine: {
          id: 'divine',
          name: 'Divine Orb',
          category: 'Currency',
          primaryValue: 1,
          valueInExalted: 380,
          volumePrimaryValue: 5000,
        },
        exalted: {
          id: 'exalted',
          name: 'Exalted Orb',
          category: 'Currency',
          primaryValue: 1 / 380,
          valueInExalted: 1,
          volumePrimaryValue: 9000,
        },
        chaos: {
          id: 'chaos',
          name: 'Chaos Orb',
          category: 'Currency',
          primaryValue: 1 / 22.7,
          valueInExalted: chaosInEx,
          volumePrimaryValue: 4000,
        },
      },
    });
    const realDigest: CurrencyExchangeSnapshot = {
      league: 'Standard',
      fetchedAt: 1_700_000_000_000,
      source: 'ggg-cdn',
      pairs: {
        [buildExchangePairKey('divine', 'chaos')]: {
          baseId: 'divine',
          quoteId: 'chaos',
          baseVolume: 100,
          quoteVolume: 2270,
          lowestRatio: 22.5,
          highestRatio: 22.9,
          vwapRatio: 22.7,
        },
        [buildExchangePairKey('divine', 'exalted')]: {
          baseId: 'divine',
          quoteId: 'exalted',
          baseVolume: 100,
          quoteVolume: 38_000,
          lowestRatio: 375,
          highestRatio: 385,
          vwapRatio: 380,
        },
      },
    };

    const entries = [makeEntry('chaos-1', 'Chaos Orb', { stackSize: 30 })];
    const plan = buildCurrencyOptimizationPlan(
      makeSummary(entries, realRates),
      realRates,
      DEFAULT_CURRENCY_OPTIMIZER_CONFIG,
      { exchangeSnapshot: realDigest },
    );

    expect(plan.preferredBridge).toBe('Chaos Orb');
    expect(plan.sellCandidates.some((c) => c.exchangeId === 'chaos')).toBe(false);
    expect(plan.spareChaosInStock).toBe(25);
    expect(plan.reallocation.orders[0]?.exchangeId).toBe('divine');
  });

  it('re-optimizes Block 2 accurately after validating Direct, Long-term, and Block 2 buys', () => {
    const rates = makeRates({
      divineInExalted: 150,
      chaosInExalted: 15,
      divineInChaos: 10,
      ratesInExalted: {
        exalted: 1,
        chaos: 15,
        divine: 150,
        whetstone: 1.25, // 24 * 1.25 = 30 ex = 2 chaos planned
      },
      exchangeCatalog: {
        ...makeRates().exchangeCatalog!,
        chaos: {
          id: 'chaos',
          name: 'Chaos Orb',
          category: 'Currency',
          primaryValue: 15 / 150,
          valueInExalted: 15,
          volumePrimaryValue: 5000,
          sparkline: { data: [0, 0, 0, 0, 0, 0, 0], totalChange: 0 },
        },
        whetstone: {
          id: 'whetstone',
          name: "Blacksmith's Whetstone",
          category: 'Currency',
          primaryValue: 1.25 / 150,
          valueInExalted: 1.25,
          volumePrimaryValue: 300,
          maxVolumeCurrency: 'chaos',
          sparkline: { data: [0, 0, -1, -2, -3, -4, -5], totalChange: -5 },
        },
      },
    });

    // 4 Divine (600 ex, > 50% target) + 34 Whetstones (reserve 10 -> 24 excess) + 10 Chaos spare (150 ex)
    const entries = [
      makeEntry('div-1', 'Divine Orb', { stackSize: 4 }),
      makeEntry('whet-1', "Blacksmith's Whetstone", { stackSize: 34 }),
      makeEntry('chaos-1', 'Chaos Orb', { stackSize: 15 }),
    ];
    const plan = buildCurrencyOptimizationPlan(makeSummary(entries, rates), rates, {
      divineTargetPct: 50,
      minTradeExalted: 15,
    });
    const whet = plan.sellCandidates.find((c) => c.exchangeId === 'whetstone')!;
    expect(whet).toBeDefined();
    expect(whet.excessQty).toBe(24);

    // 1. Validate Direct (15 -> 1 chaos out of 24 planned): Block 2 uses 1 chaos real + tracks 9 left
    const directRes = computeOptimizationBlocks(plan, plan.defaultSelectedKeys, {
      [whet.key]: {
        currency: 'Chaos Orb',
        amount: 1,
        actualSoldQty: 15,
        actualReceivedQty: 1,
        receivedCurrency: 'Chaos Orb',
        paidCurrency: "Blacksmith's Whetstone",
        goldSpent: 160,
        selectedTier: 'direct',
        timestamp: 1_700_000_010_000,
        done: true,
      },
    });
    expect(directRes.reallocation.availableChaosUnits).toBeCloseTo(11, 1); // 10 spare + 1 real
    expect(directRes.validatedLeftovers[whet.key]).toBe(9);
    expect(directRes.latestValidatedTradeTimestamp).toBe(1_700_000_010_000);

    // 2. Validate Long-term (26 -> 3 chaos instead of 2): +1 chaos surplus flows to Block 2
    const longRes = computeOptimizationBlocks(plan, plan.defaultSelectedKeys, {
      [whet.key]: {
        currency: 'Chaos Orb',
        amount: 3,
        actualSoldQty: 26,
        actualReceivedQty: 3,
        receivedCurrency: 'Chaos Orb',
        paidCurrency: "Blacksmith's Whetstone",
        goldSpent: 480,
        selectedTier: 'long',
        timestamp: 1_700_000_020_000,
        done: true,
      },
    });
    expect(longRes.reallocation.availableChaosUnits).toBeCloseTo(13, 1); // 10 spare + 3 real
    expect(longRes.validatedLeftovers[whet.key]).toBeUndefined();

    // 3. Validate a Block 2 growth buy: deducts spent cash from remaining budget & excludes already-bought item
    const firstBuy = longRes.reallocation.orders[0]!;
    expect(firstBuy).toBeDefined();
    const afterBuy = computeOptimizationBlocks(plan, plan.defaultSelectedKeys, {
      [whet.key]: {
        currency: 'Chaos Orb',
        amount: 3,
        actualSoldQty: 26,
        actualReceivedQty: 3,
        receivedCurrency: 'Chaos Orb',
        paidCurrency: "Blacksmith's Whetstone",
        goldSpent: 480,
        selectedTier: 'long',
        timestamp: 1_700_000_020_000,
        done: true,
      },
      [firstBuy.key]: {
        currency: firstBuy.payCurrency,
        amount: firstBuy.payAmount,
        actualSoldQty: firstBuy.payAmount,
        actualReceivedQty: firstBuy.estimatedReceiveQty,
        receivedCurrency: firstBuy.name,
        paidCurrency: firstBuy.payCurrency,
        goldSpent: firstBuy.estimatedGold,
        selectedTier: 'short',
        timestamp: 1_700_000_030_000,
        done: true,
      },
    });
    expect(afterBuy.reallocation.spentOnValidatedBuysExalted).toBeCloseTo(
      firstBuy.payAmount * 15,
      1,
    );
    expect(afterBuy.reallocation.availableCashExalted).toBeCloseTo(
      13 * 15 - firstBuy.payAmount * 15,
      1,
    );
    expect(afterBuy.reallocation.completedOrders.length).toBe(1);
    expect(afterBuy.reallocation.orders.some((o) => o.exchangeId === firstBuy.exchangeId)).toBe(false);
    expect(afterBuy.latestValidatedTradeTimestamp).toBe(1_700_000_030_000);
  });

  it('concentrates a small 4-chaos Block 2 pool onto 1 pick (unless forceDiversify), diversifies at 12 chaos, and deducts 3-chaos buy cleanly', () => {
    const rates = makeRates({
      divineInExalted: 150,
      chaosInExalted: 6,
      divineInChaos: 25,
      ratesInExalted: {
        exalted: 1,
        chaos: 6,
        divine: 150,
        'omen-of-sinistral-exaltation': 4,
        'prismatic-alloy': 4,
        'tul-catalyst': 4,
      },
      exchangeCatalog: {
        divine: {
          id: 'divine',
          name: 'Divine Orb',
          category: 'Currency',
          primaryValue: 1,
          valueInExalted: 150,
          volumePrimaryValue: 5000,
          sparkline: { totalChange: 0, data: [0, 0, 0, 0, 0, 0] },
        },
        chaos: {
          id: 'chaos',
          name: 'Chaos Orb',
          category: 'Currency',
          primaryValue: 1 / 25,
          valueInExalted: 6,
          volumePrimaryValue: 5000,
        },
        'omen-of-sinistral-exaltation': {
          id: 'omen-of-sinistral-exaltation',
          name: 'Omen of Sinistral Exaltation',
          category: 'Ritual',
          primaryValue: 4 / 150,
          valueInExalted: 4,
          volumePrimaryValue: 200,
          sparkline: { totalChange: 32, data: [0, 8, 16, 22, 27, 32] },
        },
        'prismatic-alloy': {
          id: 'prismatic-alloy',
          name: 'Prismatic Alloy',
          category: 'Delirium',
          primaryValue: 4 / 150,
          valueInExalted: 4,
          volumePrimaryValue: 180,
          sparkline: { totalChange: 28, data: [0, 7, 14, 19, 24, 28] },
        },
        'tul-catalyst': {
          id: 'tul-catalyst',
          name: 'Tul Catalyst',
          category: 'Breach',
          primaryValue: 4 / 150,
          valueInExalted: 4,
          volumePrimaryValue: 160,
          sparkline: { totalChange: 24, data: [0, 6, 12, 16, 20, 24] },
        },
      },
    });

    // 4 spare Chaos (9 in stock, light-farm reserve = 5 -> 4 spare = 24 ex)
    // 2 Divine in stock = 300 ex -> Divine ~92.6% (>= 50%)
    const entries4 = [
      makeEntry('div-1', 'Divine Orb', { stackSize: 2 }),
      makeEntry('chaos-1', 'Chaos Orb', { stackSize: 9 }),
    ];
    const plan4 = buildCurrencyOptimizationPlan(makeSummary(entries4, rates), rates, {
      profile: 'light-farm',
      divineTargetPct: 50,
      minTradeExalted: 10,
    });

    expect(plan4.reallocation.availableChaosUnits).toBeCloseTo(4, 1);
    expect(plan4.reallocation.isSmallPoolFocused).toBe(true);
    expect(plan4.reallocation.smallPoolCandidate).toBe(true);
    expect(plan4.reallocation.orders).toHaveLength(1);
    expect(plan4.reallocation.orders[0]?.payCurrencyId).toBe('chaos');
    expect(plan4.reallocation.orders[0]?.payAmount).toBeLessThanOrEqual(4);
    expect(plan4.reallocation.orders[0]?.allocationPct).toBe(100);

    // Explicitly forcing diversify splits the 4-chaos pool across 2 picks
    const forced4 = computeOptimizationBlocks(plan4, plan4.defaultSelectedKeys, undefined, {
      forceDiversify: true,
    });
    expect(forced4.reallocation.isSmallPoolFocused).toBe(false);
    expect(forced4.reallocation.smallPoolCandidate).toBe(true);
    expect(forced4.reallocation.orders.length).toBeGreaterThanOrEqual(2);

    // Validating a 3-chaos buy (e.g. 2:3 from maxBudgetQty=4) leaves 1 chaos remaining and closes pick 1
    const topPick = plan4.reallocation.orders[0]!;
    const after3Chaos = computeOptimizationBlocks(plan4, plan4.defaultSelectedKeys, {
      [topPick.key]: {
        currency: 'Chaos Orb',
        amount: 3,
        actualSoldQty: 3,
        actualReceivedQty: 2,
        receivedCurrency: topPick.name,
        paidCurrency: 'Chaos Orb',
        goldSpent: 320,
        selectedTier: 'short',
        timestamp: 1_700_000_050_000,
        done: true,
      },
    });
    expect(after3Chaos.reallocation.availableChaosUnits).toBeCloseTo(1, 1);
    expect(after3Chaos.reallocation.completedOrders).toHaveLength(1);
    expect(after3Chaos.reallocation.orders.some((o) => o.exchangeId === topPick.exchangeId)).toBe(false);

    // 12 spare Chaos (17 in stock, reserve = 5 -> 12 spare = 72 ex) diversifies across 2-3 picks
    const entries12 = [
      makeEntry('div-1', 'Divine Orb', { stackSize: 2 }),
      makeEntry('chaos-1', 'Chaos Orb', { stackSize: 17 }),
    ];
    const plan12 = buildCurrencyOptimizationPlan(makeSummary(entries12, rates), rates, {
      profile: 'light-farm',
      divineTargetPct: 50,
      minTradeExalted: 10,
    });
    expect(plan12.reallocation.availableChaosUnits).toBeCloseTo(12, 1);
    expect(plan12.reallocation.isSmallPoolFocused).toBe(false);
    expect(plan12.reallocation.orders.length).toBeGreaterThanOrEqual(2);
    expect(plan12.reallocation.orders.length).toBeLessThanOrEqual(3);
  });
});
