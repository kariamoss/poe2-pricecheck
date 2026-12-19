import type { MetaWeights } from './meta-weights-schema.js';

export type { MetaWeights } from './meta-weights-schema.js';

// Shared slot weight groups from docs/parser-and-scoring-spec.md §1.2
const ATTACK_WEAPON_WEIGHTS: Record<string, number> = {
  Damage: 3,
  Critical: 3,
  Attack: 2,
  Elemental: 2,
  Physical: 2,
  Caster: 2,
  Speed: 2,
  Life: 1,
  Mana: -1,
  Defences: -1,
  Minion: -2,
};

const CASTER_WEAPON_WEIGHTS: Record<string, number> = {
  Caster: 3,
  Critical: 3,
  Elemental: 2,
  Life: 1,
  Defences: 1,
  Mana: -1,
  Attack: -2,
  Minion: -2,
};

const SHIELD_WEIGHTS: Record<string, number> = {
  Defences: 3,
  Resistance: 3,
  Life: 2,
  Attribute: 2,
  Mana: 1,
  Critical: -1,
  Attack: -1,
  Minion: -2,
};

const GENERIC_ARMOUR_WEIGHTS: Record<string, number> = {
  Resistance: 3,
  Attribute: 2,
  Life: 2,
  Defences: 2,
  Mana: -1,
  Critical: -1,
  Minion: -2,
};

const QUARTERSTAFF_WEIGHTS: Record<string, number> = {
  Damage: 3,
  Critical: 3,
  Attack: 2,
  Physical: 2,
  Elemental: 2,
  Speed: 2,
  Life: 1,
  Mana: -1,
  Defences: -1,
  Minion: -2,
};

const FLASK_BASE_WEIGHTS: Record<string, number> = {
  Flask: 3,
  Charges: 3,
  Recovery: 3,
  Speed: 2,
};

/**
 * Default MetaWeights table for PoE2, mapping slot tag weights (e3) and verified Trade2
 * `stat_*` IDs from `/api/trade2/data/stats`. Externalizable via JSON for seasonal updates.
 */
export const DEFAULT_META_WEIGHTS: MetaWeights = {
  version: 1,
  league: 'Standard',
  generatedAt: '2026-01-01T00:00:00.000Z',
  source: 'default',
  slotTagWeights: {
    'weapon.bow': ATTACK_WEAPON_WEIGHTS,
    'weapon.claw': ATTACK_WEAPON_WEIGHTS,
    'weapon.crossbow': ATTACK_WEAPON_WEIGHTS,
    'weapon.flail': ATTACK_WEAPON_WEIGHTS,
    'weapon.oneaxe': ATTACK_WEAPON_WEIGHTS,
    'weapon.onemace': ATTACK_WEAPON_WEIGHTS,
    'weapon.onesword': ATTACK_WEAPON_WEIGHTS,
    'weapon.spear': ATTACK_WEAPON_WEIGHTS,
    'weapon.twoaxe': ATTACK_WEAPON_WEIGHTS,
    'weapon.twomace': ATTACK_WEAPON_WEIGHTS,
    'weapon.twosword': ATTACK_WEAPON_WEIGHTS,
    'weapon.talisman': ATTACK_WEAPON_WEIGHTS,

    'weapon.dagger': CASTER_WEAPON_WEIGHTS,
    'weapon.rod': CASTER_WEAPON_WEIGHTS,
    'weapon.staff': CASTER_WEAPON_WEIGHTS,
    'weapon.wand': CASTER_WEAPON_WEIGHTS,
    'weapon.warstaff': QUARTERSTAFF_WEIGHTS,
    'armour.focus': CASTER_WEAPON_WEIGHTS,

    'weapon.sceptre': {
      Minion: 3,
      Aura: 3,
      Damage: 2,
      Resistance: 2,
      Attribute: 1,
      Mana: -1,
      Attack: -2,
    },

    'armour.shield': SHIELD_WEIGHTS,
    'armour.buckler': SHIELD_WEIGHTS,

    'armour.chest': GENERIC_ARMOUR_WEIGHTS,
    'armour.helmet': GENERIC_ARMOUR_WEIGHTS,
    'accessory.belt': GENERIC_ARMOUR_WEIGHTS,
    flask: FLASK_BASE_WEIGHTS,
    'flask.life': {
      ...FLASK_BASE_WEIGHTS,
      Life: 2,
    },
    'flask.mana': {
      ...FLASK_BASE_WEIGHTS,
      Mana: 2,
    },
    'flask.charm': {
      Charm: 3,
      Rarity: 3,
      Speed: 2,
      Resistance: 2,
      Defences: 2,
      Life: 2,
      Mana: 1,
      Flask: 1,
    },

    'map.tablet': {
      Drop: 3,
      Quantity: 3,
      Rarity: 3,
      Monster: 2,
      Pack: 2,
      Breach: 2,
      Delirium: 2,
      Ritual: 2,
      Expedition: 2,
      Boss: 2,
      Map: 2,
      Experience: 1,
      Speed: 1,
    },

    'sanctum.relic': {
      Sanctum: 3,
      Drop: 3,
      Resistance: 3,
      Defences: 2,
      Life: 2,
      Speed: 2,
      Boss: 2,
      Merchant: 2,
      Key: 2,
      Gold: 1,
    },

    'armour.boots': {
      Speed: 3,
      Resistance: 2,
      Life: 2,
      Defences: 2,
      Attribute: 1,
      Mana: -1,
      Minion: -2,
      Caster: -2,
    },

    'armour.gloves': {
      Damage: 3,
      Attack: 3,
      Elemental: 2,
      Critical: 2,
      Speed: 2,
      Life: 1,
      Resistance: 1,
      Defences: 1,
      Mana: -1,
      Minion: -2,
    },

    'armour.quiver': {
      Damage: 3,
      Critical: 3,
      Attack: 2,
      Elemental: 2,
      Speed: 2,
      Life: 2,
      Resistance: 1,
      Mana: -1,
      Minion: -2,
    },

    'accessory.amulet': {
      Gem: 3,
      Damage: 3,
      Critical: 2,
      Resistance: 2,
      Defences: 2,
      Attribute: 1,
      Mana: -1,
    },

    'accessory.ring': {
      Resistance: 3,
      Life: 3,
      Attribute: 2,
      Critical: 2,
      Damage: 2,
      Speed: 1,
      Mana: -1,
      Minion: -2,
    },

    jewel: {
      Damage: 3,
      Critical: 3,
      Resistance: 2,
      Life: 2,
      Attribute: 2,
      Defences: 1.5,
      Caster: 1.5,
      Elemental: 1.5,
      Physical: 1.5,
      Aura: 1.5,
      Spirit: 1.5,
      Attack: 1,
      Speed: 1,
      Mana: -1,
      Minion: -1,
    },
  },
  // Verified against live /api/trade2/data/stats
  statOverrides: {
    // +3.0: Melee/Projectile/Trap skill gem levels & flat Spirit
    stat_9187492: 3.0, // # to Level of all Melee Skills
    stat_1202301673: 3.0, // # to Level of all Projectile Skills
    stat_239953100: 3.0, // # to Level of all Trap Skills
    stat_3981240776: 3.0, // # to Spirit (global / amulet / chest)
    stat_2704225257: 3.0, // # to Spirit (sceptre / local)

    // +2.0: % Spirit, Jewel radius, Rarity of Items found
    stat_3984865854: 2.0, // #% increased Spirit
    stat_1416406066: 2.0, // #% increased Spirit
    stat_3891355829: 2.0, // Upgrades Radius to Medium / Large (with |optionId)
    stat_3917489142: 2.0, // #% increased Rarity of Items found

    // +0.5: Local Energy Shield flat & %
    stat_4052037485: 0.5, // # to maximum Energy Shield (Local)
    stat_4015621042: 0.5, // #% increased Energy Shield

    // -2.0: Flat Life Regeneration per second
    stat_3325883026: -2.0, // # Life Regeneration per second

    // Endgame Waystones / Tablets
    stat_1715784068: 3.0, // Players in Area are #% Delirious
    stat_3138466258: 2.0, // #% increased Tablets found in Area

    // Charms
    stat_1949851472: 3.0, // #% chance when a Charm is used to use another Charm without consuming Charges
    stat_3480095574: 2.5, // Charms applied to you have #% increased Effect
    stat_185580205: 2.5, // Charms gain # charge per Second
    stat_501873429: 2.5, // #% chance for Charms you use to not consume Charges
    stat_3585532255: 2.0, // #% increased Charm Charges gained
    stat_1570770415: 2.0, // #% reduced Charm Charges used
    stat_1389754388: 1.5, // #% increased Charm Effect Duration

    // Sanctum Relics
    stat_3096543632: 3.0, // #% to Maximum Honour Resistance
    stat_2287831219: 2.5, // #% to Honour Resistance
    stat_3878191575: 3.0, // Zarokh, the Temporal drops an additional Barya
    stat_3970123360: 1.5, // #% increased maximum Honour
    stat_3134588943: 1.5, // #% increased chance to avoid Honour loss from Enemy Melee Hits
    stat_2545161750: -2.0, // Cannot restore Honour
    stat_4191312223: -2.0, // Maximum Honour is 1

    // Jewels (verified against live /api/trade2/data/stats)
    stat_1604736568: 2.0, // Recover #% of maximum Mana on Kill (Jewel)
    stat_1030153674: 2.0, // Recover #% of maximum Mana on Kill
    stat_2023107756: 2.0, // Recover #% of maximum Life on Kill
    stat_2482852589: 1.5, // #% increased maximum Energy Shield
    stat_2106365538: 1.5, // #% increased Evasion Rating
    stat_2866361420: 1.5, // #% increased Armour
    stat_4147897060: 1.5, // #% increased Block chance
    stat_280731498: 1.5, // #% increased Area of Effect
    stat_3377888098: 1.5, // #% increased Skill Effect Duration
    stat_1060572482: 2.5, // #% increased Effect of Small Passive Skills in Radius (Time-Lost)

    // Flasks (Life / Mana) — verified against live /api/trade2/data/stats
    stat_1526933524: 3.0, // Instant Recovery
    stat_2503377690: 2.5, // #% of Recovery applied Instantly
    stat_1200347828: 2.0, // Life Flasks used while on Low Life apply Recovery Instantly
    stat_1839832419: 2.0, // Mana Flasks used while on Low Mana apply Recovery Instantly
    stat_700317374: 2.0, // #% increased Amount Recovered
    stat_3196823591: 2.0, // #% increased Charges gained
    stat_1873752457: 2.5, // Gains # Charges per Second
    stat_644456512: 2.0, // #% reduced Flask Charges used
    stat_388617051: 2.0, // #% increased Charges per use (negated via reduced -> increased)
    stat_173226756: 1.5, // #% increased Recovery rate
    stat_1366840608: 1.0, // #% increased maximum Charges
  },
};
