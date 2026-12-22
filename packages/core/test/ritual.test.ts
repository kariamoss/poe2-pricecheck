import { describe, expect, it } from 'vitest';
import {
  CurrencyRatesLoader,
  MemoryCacheStorage,
  buildTradeQuery,
  estimateDirectCurrencyPrice,
  evaluateRitualFavour,
  isDirectCurrencyItem,
  parsePoE2Item,
  parseRitualTributeFromClipboard,
  rankItemMods,
  type HttpTransport,
  type TradeStaticCategory,
} from '../src/index.js';

describe('parseRitualTributeFromClipboard', () => {
  it('parses comma-formatted and space-formatted Tribute costs and Deferral costs', () => {
    const omenWithCost = `Item Class: Omens
Rarity: Currency
Omen of Whittling
--------
Cost: 2,450 Tribute
Deferral Cost: 368`;
    expect(parseRitualTributeFromClipboard(omenWithCost)).toEqual({
      tributeCost: 2450,
      deferCost: 368,
    });

    const spaceFormatted = `Item Class: Stackable Currency
Rarity: Currency
Divine Orb
--------
12 400 Tribute`;
    expect(parseRitualTributeFromClipboard(spaceFormatted)).toEqual({
      tributeCost: 12400,
    });

    const labeledTributeCost = `Item Class: Pinnacle Keys
Rarity: Normal
An Audience with the King
--------
Tribute Cost: 4,200`;
    expect(parseRitualTributeFromClipboard(labeledTributeCost)).toEqual({
      tributeCost: 4200,
    });
  });

  it('returns null when no Tribute cost appears in clipboard text (and ignores Mana Cost)', () => {
    const gemText = `Item Class: Skill Gems
Rarity: Gem
Spark
--------
Level: 18
Cost: 120 Mana`;
    expect(parseRitualTributeFromClipboard(gemText)).toBeNull();

    const regularItem = `Item Class: Rings
Rarity: Rare
Amber Loop
Gold Ring
--------
+60 to maximum Life`;
    expect(parseRitualTributeFromClipboard(regularItem)).toBeNull();
  });
});

describe('evaluateRitualFavour', () => {
  it('scores a solo Omen of Whittling (2 div for 4,500 Tribute) as jackpot with defer estimate', () => {
    const res = evaluateRitualFavour({
      unitPriceEx: 300, // 2 div at 150 ex/div
      stackSize: 1,
      divToExRate: 150,
      tributeCost: 4500,
      locale: 'fr',
    });

    expect(res.totalValueEx).toBe(300);
    expect(res.exPer1kTribute).toBeCloseTo(66.67, 2);
    expect(res.divPer1kTribute).toBeCloseTo(0.4444, 3);
    expect(res.estimatedDeferCost).toBe(675); // ceil(4500 * 0.15)
    expect(res.deferCostSource).toBe('estimated');
    expect(res.affordability).toBe('unknown');
    expect(res.verdict).toBe('jackpot');
    expect(res.recommendation).toBe('Prendre immédiatement');
  });

  it('computes stack value (5x Chaos Orb at 6 ex each for 1,800 Tribute = 16.7 ex / 1k)', () => {
    const res = evaluateRitualFavour({
      unitPriceEx: 6,
      stackSize: 5,
      divToExRate: 150,
      tributeCost: 1800,
    });

    expect(res.totalValueEx).toBe(30);
    expect(res.exPer1kTribute).toBeCloseTo(16.6667, 3);
    expect(Number(res.exPer1kTribute.toFixed(1))).toBe(16.7);
    expect(res.divPer1kTribute).toBeCloseTo(30 / 1800 * 1000 / 150, 5);
    expect(res.verdict).toBe('jackpot');
  });

  it('adapts profitability thresholds dynamically when divToExRate varies (50 vs 250 ex/div)', () => {
    // 2 ex per 1,000 Tribute:
    // - At 50 ex/div => 0.04 div / 1k => 'profitable' (>= 0.025)
    // - At 250 ex/div => 0.008 div / 1k => 'marginal' (< 0.025, >= 0.008)
    // And 1.5 ex per 1,000 Tribute at 250 ex/div => 0.006 div / 1k => 'skip'
    const earlyLeague = evaluateRitualFavour({
      unitPriceEx: 4,
      stackSize: 1,
      divToExRate: 50,
      tributeCost: 2000,
    });
    expect(earlyLeague.exPer1kTribute).toBeCloseTo(2, 4);
    expect(earlyLeague.divPer1kTribute).toBeCloseTo(0.04, 4);
    expect(earlyLeague.verdict).toBe('profitable');

    const lateLeague = evaluateRitualFavour({
      unitPriceEx: 4,
      stackSize: 1,
      divToExRate: 250,
      tributeCost: 2000,
    });
    expect(lateLeague.divPer1kTribute).toBeCloseTo(0.008, 4);
    expect(lateLeague.verdict).toBe('marginal');

    const lateSkip = evaluateRitualFavour({
      unitPriceEx: 3,
      stackSize: 1,
      divToExRate: 250,
      tributeCost: 2000,
      locale: 'fr',
    });
    expect(lateSkip.divPer1kTribute).toBeCloseTo(0.006, 4);
    expect(lateSkip.verdict).toBe('skip');
    expect(lateSkip.recommendation).toBe('Skip — préférer Reroll / Offrir au King');
  });

  it('handles availableTribute (buy vs defer_only vs cannot_afford) and Patient Devotion (0.5x)', () => {
    const canBuy = evaluateRitualFavour({
      unitPriceEx: 200,
      divToExRate: 200,
      tributeCost: 2450,
      availableTribute: 3000,
      locale: 'fr',
    });
    expect(canBuy.affordability).toBe('buy');
    expect(canBuy.estimatedDeferCost).toBe(368); // ceil(2450 * 0.15)
    expect(canBuy.recommendation).toBe('Prendre immédiatement');

    const deferOnly = evaluateRitualFavour({
      unitPriceEx: 200,
      divToExRate: 200,
      tributeCost: 2450,
      availableTribute: 500,
      locale: 'fr',
    });
    expect(deferOnly.affordability).toBe('defer_only');
    expect(deferOnly.estimatedDeferCost).toBe(368);
    expect(deferOnly.recommendation).toBe('Defer obligatoire (~368 Tribute)');

    // Without Patient Devotion: 250 < 368 => cannot_afford
    const cannotAffordBase = evaluateRitualFavour({
      unitPriceEx: 200,
      divToExRate: 200,
      tributeCost: 2450,
      availableTribute: 250,
    });
    expect(cannotAffordBase.affordability).toBe('cannot_afford');

    // With Patient Devotion (0.5x): ceil(2450 * 0.15 * 0.5) = 184 <= 250 => defer_only!
    const patientDevotion = evaluateRitualFavour({
      unitPriceEx: 200,
      divToExRate: 200,
      tributeCost: 2450,
      availableTribute: 250,
      deferCostMultiplier: 0.5,
      locale: 'fr',
    });
    expect(patientDevotion.estimatedDeferCost).toBe(184);
    expect(patientDevotion.affordability).toBe('defer_only');
    expect(patientDevotion.recommendation).toBe('Defer obligatoire (~184 Tribute)');
  });
});

describe('Ritual direct-currency poe.ninja coverage & stacks', () => {
  it('resolves Ritual Omens, keys/fragments, and stack sizes via poe.ninja with 0 Trade2 queries', async () => {
    const staticData: TradeStaticCategory[] = [
      {
        id: 'Currency',
        entries: [
          { id: 'exalted', text: 'Exalted Orb' },
          { id: 'divine', text: 'Divine Orb' },
          { id: 'chaos', text: 'Chaos Orb' },
        ],
      },
      {
        id: 'Ritual',
        entries: [
          { id: 'omen-of-whittling', text: 'Omen of Whittling' },
          { id: 'an-audience-with-the-king', text: 'An Audience with the King' },
          { id: 'head-of-the-king', text: 'Head of the King' },
          { id: 'call-of-the-shadows', text: 'Call of the Shadows' },
        ],
      },
    ];

    const transport: HttpTransport = {
      async request(req) {
        const core = {
          primary: 'divine',
          rates: { exalted: 200, chaos: 30 },
        };
        if (req.url.includes('type=Currency')) {
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({
              core,
              lines: [
                { id: 'divine', primaryValue: 1 },
                { id: 'exalted', primaryValue: 0.005 },
                { id: 'chaos', primaryValue: 0.033333 },
              ],
            }),
          };
        }
        if (req.url.includes('type=Ritual')) {
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({
              core,
              lines: [{ id: 'omen-of-whittling', primaryValue: 2.3 }],
            }),
          };
        }
        if (req.url.includes('type=Fragments')) {
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({
              core,
              lines: [
                { id: 'an-audience-with-the-king', primaryValue: 1.0 },
                { id: 'head-of-the-king', primaryValue: 1.4 },
                { id: 'call-of-the-shadows', primaryValue: 0.08 },
              ],
            }),
          };
        }
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({ core, lines: [] }),
        };
      },
    };

    const loader = new CurrencyRatesLoader({
      transport,
      cache: new MemoryCacheStorage(),
      staticData,
    });
    const rates = await loader.loadRates('Conquerors of Wraeclast');

    const omen = parsePoE2Item(`Item Class: Omens
Rarity: Currency
Omen of Whittling
--------
Stack Size: 1/10`);
    expect(isDirectCurrencyItem(omen)).toBe(true);
    expect(buildTradeQuery(omen, rankItemMods(omen)).mode).toBe('direct-currency');
    const omenEst = estimateDirectCurrencyPrice(omen, rates, staticData);
    expect(omenEst.supported).toBe(true);
    expect(omenEst.unitExalted).toBeCloseTo(460, 1);

    const audience = parsePoE2Item(`Item Class: Pinnacle Keys
Rarity: Normal
An Audience with the King`);
    expect(audience.category).toBe('map.bosskey');
    expect(isDirectCurrencyItem(audience)).toBe(true);
    expect(buildTradeQuery(audience, rankItemMods(audience)).mode).toBe('direct-currency');
    const audienceEst = estimateDirectCurrencyPrice(audience, rates, staticData);
    expect(audienceEst.supported).toBe(true);
    expect(audienceEst.unitExalted).toBeCloseTo(200, 1);

    const head = parsePoE2Item(`Item Class: Map Fragments
Rarity: Normal
Head of the King`);
    expect(isDirectCurrencyItem(head)).toBe(true);
    expect(estimateDirectCurrencyPrice(head, rates, staticData).unitExalted).toBeCloseTo(280, 1);

    const shadowsStack = parsePoE2Item(`Item Class: Map Fragments
Rarity: Normal
Call of the Shadows
--------
Stack Size: 3/10`);
    expect(shadowsStack.stackSize).toEqual({ current: 3, max: 10 });
    expect(isDirectCurrencyItem(shadowsStack)).toBe(true);
    const shadowsEst = estimateDirectCurrencyPrice(shadowsStack, rates, staticData);
    expect(shadowsEst.supported).toBe(true);
    expect(shadowsEst.unitExalted).toBeCloseTo(16, 1);
    expect(shadowsEst.stackExalted).toBeCloseTo(48, 1);

    const ritualStack = evaluateRitualFavour({
      unitPriceEx: shadowsEst.unitExalted!,
      stackSize: shadowsStack.stackSize!.current,
      divToExRate: rates.divineInExalted,
      tributeCost: 2400,
    });
    expect(ritualStack.totalValueEx).toBeCloseTo(48, 1);
    expect(ritualStack.exPer1kTribute).toBeCloseTo(20, 1);
  });
});
