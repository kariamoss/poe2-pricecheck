import type { ParsedItem, ParsedMod } from '../parser/item-parser.js';
import { classifyStatTagFamilies } from './meta-calibrator.js';
import {
  META_SYNERGY_MAX,
  META_SYNERGY_MIN,
  clampMetaWeight,
  type MetaWeights,
} from './meta-weights-schema.js';

export type OffensiveArchetype = 'Attack' | 'Caster' | 'Minion';
export type SynergyKind = 'synergy' | 'conflict' | 'neutral';

export interface BaseScoredModInput {
  mod: ParsedMod;
  score: number;
}

export interface ModSynergyResult {
  modId: string;
  synergyDelta: number;
  synergyReason: string;
  synergyKind: SynergyKind;
}

export interface ItemSynergyAnalysis {
  dominantArchetype: OffensiveArchetype | null;
  archetypeScores: Record<OffensiveArchetype, number>;
  byModId: Record<string, ModSynergyResult>;
  results: ModSynergyResult[];
}

const ARCHETYPE_MOD_SECTIONS = new Set<ParsedMod['section']>([
  'explicit',
  'desecrated',
  'fractured',
  'crafted',
]);

const SYNERGY_PARTICIPATING_SECTIONS = new Set<ParsedMod['section']>([
  'explicit',
  'desecrated',
  'fractured',
  'crafted',
  'implicit',
  'sanctum',
]);

const ATTACK_WEAPON_OR_QUIVER_CATEGORIES = new Set([
  'weapon.bow',
  'weapon.crossbow',
  'weapon.oneaxe',
  'weapon.twoaxe',
  'weapon.onesword',
  'weapon.twosword',
  'weapon.onemace',
  'weapon.twomace',
  'weapon.spear',
  'weapon.claw',
  'weapon.flail',
  'weapon.talisman',
  'weapon.warstaff',
  'armour.quiver',
]);

const STAT_IDS = {
  STR: 'stat_4080418644',
  DEX: 'stat_3261801346',
  INT: 'stat_328541901',
  ALL_ATTR_1: 'stat_1379411836',
  ALL_ATTR_2: 'stat_2897413282',
  ATTACK_SPEED_AND_CAST_SPEED: 'stat_2672805335',
  MINION_ATTACK_CAST_SPEED: 'stat_3091578504',
  LOCAL_PHYS_FLAT: 'stat_1940865751',
  LOCAL_PHYS_PCT: 'stat_1509134228',
  LOCAL_FIRE_FLAT: 'stat_709508406',
  LOCAL_COLD_FLAT: 'stat_1037193709',
  LOCAL_LIGHTNING_FLAT: 'stat_3336890334',
  LOCAL_CHAOS_FLAT: 'stat_2223678961',
  LOCAL_IAS: 'stat_210067635',
} as const;

type AttributeKind = 'str' | 'dex' | 'int' | 'all' | 'hybrid' | null;

interface ModSemanticProfile {
  mod: ParsedMod;
  score: number;
  isRealAffix: boolean;
  families: Set<string>;
  axes: Set<OffensiveArchetype>;
  isPureAttack: boolean;
  isPureCaster: boolean;
  isMinion: boolean;
  isAccuracyOnly: boolean;
  isHybridAttackCaster: boolean;
  isMeleeOrBow: boolean;
  isSpell: boolean;
  isGem: boolean;
  isAttackSpeed: boolean;
  isCastSpeed: boolean;
  isMovementSpeed: boolean;
  isPlayerCrit: boolean;
  isSpellCrit: boolean;
  isPhysicalDamage: boolean;
  isElementalDamage: boolean;
  isAura: boolean;
  isSpirit: boolean;
  attrKind: AttributeKind;
  hasArmour: boolean;
  hasEvasion: boolean;
  hasEnergyShield: boolean;
}

const ARCHETYPE_MIN_AXIS_SCORE = 3.0;
const ARCHETYPE_MIN_MARGIN = 2.0;
const ARCHETYPE_MIN_RATIO = 1.4;

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function normalizeTagToken(raw: string): string | null {
  const lower = raw.trim().toLowerCase();
  if (!lower) return null;
  switch (lower) {
    case 'attack':
      return 'Attack';
    case 'caster':
    case 'spell':
      return 'Caster';
    case 'minion':
      return 'Minion';
    case 'gem':
      return 'Gem';
    case 'speed':
      return 'Speed';
    case 'critical':
      return 'Critical';
    case 'physical':
      return 'Physical';
    case 'elemental':
    case 'fire':
    case 'cold':
    case 'lightning':
      return 'Elemental';
    case 'chaos':
      return 'Chaos';
    case 'aura':
      return 'Aura';
    case 'spirit':
      return 'Spirit';
    case 'life':
      return 'Life';
    case 'mana':
      return 'Mana';
    case 'defences':
    case 'defence':
      return 'Defences';
    case 'resistance':
    case 'resistances':
      return 'Resistance';
    case 'attribute':
    case 'attributes':
      return 'Attribute';
    case 'damage':
      return 'Damage';
    case 'rarity':
      return 'Rarity';
    default:
      return null;
  }
}

function detectAttributeKind(bareStatId: string, text: string): AttributeKind {
  if (
    bareStatId === STAT_IDS.ALL_ATTR_1 ||
    bareStatId === STAT_IDS.ALL_ATTR_2 ||
    /\ball attributes\b/i.test(text)
  ) {
    return 'all';
  }
  if (/\brequirement\b/i.test(text) || /\bper \d+ (?:strength|dexterity|intelligence)\b/i.test(text)) {
    return null;
  }
  if (bareStatId === STAT_IDS.STR) return 'str';
  if (bareStatId === STAT_IDS.DEX) return 'dex';
  if (bareStatId === STAT_IDS.INT) return 'int';

  const hasStr = /\bstrength\b/i.test(text);
  const hasDex = /\bdexterity\b/i.test(text);
  const hasInt = /\bintelligence\b/i.test(text);
  const count = (hasStr ? 1 : 0) + (hasDex ? 1 : 0) + (hasInt ? 1 : 0);
  if (count >= 2) return 'hybrid';
  if (hasStr) return 'str';
  if (hasDex) return 'dex';
  if (hasInt) return 'int';
  return null;
}

function buildModSemanticProfile(
  mod: ParsedMod,
  score: number,
  itemCategory: string,
): ModSemanticProfile {
  const bareStatId = mod.statMatch?.baseStatId.split('|')[0] ?? '';
  const text = (mod.statMatch?.templateText ?? mod.rawText).toLowerCase();
  const families = new Set<string>(classifyStatTagFamilies(bareStatId, text));

  for (const rawTag of mod.tags) {
    const mapped = normalizeTagToken(rawTag);
    if (!mapped) continue;
    // Do not tag elemental resistances as offensive Elemental
    if (mapped === 'Elemental' && (families.has('Resistance') || /\bresistance/.test(text))) {
      continue;
    }
    // Do not tag damage taken / reflect as offensive Damage
    if (
      mapped === 'Damage' &&
      /\bdamage\b.*\btaken\b|\btake\b.*\bdamage\b|\brecouped\b|\breflect/.test(text)
    ) {
      continue;
    }
    families.add(mapped);
  }

  const isMinionOrPresence =
    families.has('Minion') || /\bminions?\b|\ballies in your presence\b/.test(text);
  if (isMinionOrPresence) {
    families.add('Minion');
    // Minion/Allies mods like "Minions have #% increased Attack and Cast Speed" are Minion mods,
    // NOT player Attack or player Caster mods.
    if (!/\byou and your allies\b/.test(text)) {
      families.delete('Attack');
      families.delete('Caster');
    }
  }

  const isHybridAttackCaster =
    bareStatId === STAT_IDS.ATTACK_SPEED_AND_CAST_SPEED ||
    (!isMinionOrPresence && /\battack and cast speed\b/.test(text));

  const isAttackWeaponOrQuiver = ATTACK_WEAPON_OR_QUIVER_CATEGORIES.has(itemCategory);
  const isLocalWeaponAttackMod =
    isAttackWeaponOrQuiver &&
    (bareStatId === STAT_IDS.LOCAL_PHYS_FLAT ||
      bareStatId === STAT_IDS.LOCAL_PHYS_PCT ||
      bareStatId === STAT_IDS.LOCAL_FIRE_FLAT ||
      bareStatId === STAT_IDS.LOCAL_COLD_FLAT ||
      bareStatId === STAT_IDS.LOCAL_LIGHTNING_FLAT ||
      bareStatId === STAT_IDS.LOCAL_CHAOS_FLAT ||
      bareStatId === STAT_IDS.LOCAL_IAS ||
      (/\badds # to # (?:physical|fire|cold|lightning|chaos) damage\b/.test(text) &&
        !/\bto spells\b/.test(text)));

  if (isLocalWeaponAttackMod) {
    families.add('Attack');
  }

  const isResistance = families.has('Resistance') || /\bresistance/.test(text);
  const isAccuracyOnly =
    /\baccuracy\b/.test(text) &&
    !/\bphysical damage\b|\battack speed\b|\bcritical\b|\bmelee\b|\bprojectile\b|\bdamage\b/.test(
      text,
    );
  if (isAccuracyOnly) {
    families.delete('Attack');
  }
  const isMovementSpeed = /\bmovement speed\b/.test(text);
  const isCastSpeed =
    !isMinionOrPresence && (/\bcast speed\b/.test(text) || isHybridAttackCaster);
  const isAttackSpeed =
    !isMinionOrPresence &&
    (/\battack speed\b/.test(text) || bareStatId === STAT_IDS.LOCAL_IAS || isHybridAttackCaster);

  const isMeleeOrBow =
    !isMinionOrPresence &&
    !isAccuracyOnly &&
    /\bmelee\b|\bbows?\b|\bcrossbows?\b|\bprojectile\b|\bto attacks\b|\battack damage\b|\battack speed\b/.test(
      text,
    );
  const isSpell =
    !isMinionOrPresence &&
    !isHybridAttackCaster &&
    /\bspells?\b|\bcast speed\b|\bcaster\b/.test(text);

  const axes = new Set<OffensiveArchetype>();
  if (families.has('Minion')) {
    axes.add('Minion');
  }
  if (!isAccuracyOnly && (families.has('Attack') || isMeleeOrBow)) {
    axes.add('Attack');
  }
  if (families.has('Caster') || isSpell) {
    axes.add('Caster');
  }

  const isPureAttack = axes.has('Attack') && !axes.has('Caster') && !axes.has('Minion');
  const isPureCaster = axes.has('Caster') && !axes.has('Attack') && !axes.has('Minion');
  const isMinion = axes.has('Minion');

  const isCritical = families.has('Critical') || /\bcritical\b/.test(text);
  const isSpellCrit = isCritical && /\bspells?\b/.test(text);
  const isPlayerCrit = isCritical && !isMinionOrPresence;

  const isPhysicalDamage =
    families.has('Physical') &&
    !isResistance &&
    !/\breduction\b|\btaken\b/.test(text);
  const isElementalDamage =
    families.has('Elemental') &&
    !isResistance &&
    (families.has('Damage') || /\bdamage\b|\badds\b/.test(text));

  const attrKind = detectAttributeKind(bareStatId, text);
  const isRealAffix = ARCHETYPE_MOD_SECTIONS.has(mod.section) && !mod.unrevealed;

  return {
    mod,
    score,
    isRealAffix,
    families,
    axes,
    isPureAttack,
    isPureCaster,
    isMinion,
    isAccuracyOnly,
    isHybridAttackCaster,
    isMeleeOrBow,
    isSpell,
    isGem: families.has('Gem'),
    isAttackSpeed,
    isCastSpeed,
    isMovementSpeed,
    isPlayerCrit,
    isSpellCrit,
    isPhysicalDamage,
    isElementalDamage,
    isAura: families.has('Aura'),
    isSpirit: families.has('Spirit'),
    attrKind,
    hasArmour: /\barmour\b/.test(text),
    hasEvasion: /\bevasion\b/.test(text),
    hasEnergyShield: /\benergy shield\b/.test(text),
  };
}

function detectDominantArchetype(
  profiles: readonly ModSemanticProfile[],
): { dominant: OffensiveArchetype | null; scores: Record<OffensiveArchetype, number> } {
  const scores: Record<OffensiveArchetype, number> = {
    Attack: 0,
    Caster: 0,
    Minion: 0,
  };

  for (const p of profiles) {
    if (!p.isRealAffix || p.score <= 0) {
      continue;
    }
    if (p.axes.has('Attack') && !p.isHybridAttackCaster) {
      scores.Attack += p.score;
    }
    if (p.axes.has('Caster') && !p.isHybridAttackCaster) {
      scores.Caster += p.score;
    }
    if (p.axes.has('Minion')) {
      scores.Minion += p.score;
    }
  }

  scores.Attack = round2(scores.Attack);
  scores.Caster = round2(scores.Caster);
  scores.Minion = round2(scores.Minion);

  const ranked = (['Attack', 'Caster', 'Minion'] as const)
    .map((axis) => ({ axis, score: scores[axis] }))
    .sort((a, b) => b.score - a.score);

  const top = ranked[0]!;
  const second = ranked[1]!;

  if (
    top.score >= ARCHETYPE_MIN_AXIS_SCORE &&
    top.score - second.score >= ARCHETYPE_MIN_MARGIN &&
    top.score >= second.score * ARCHETYPE_MIN_RATIO
  ) {
    return { dominant: top.axis, scores };
  }

  return { dominant: null, scores };
}

function isDistinctMod(a: ModSemanticProfile, b: ModSemanticProfile): boolean {
  if (a.mod.id === b.mod.id) {
    return false;
  }
  if (a.mod.affixGroupId >= 0 && b.mod.affixGroupId >= 0 && a.mod.affixGroupId === b.mod.affixGroupId) {
    return false;
  }
  return true;
}

function evaluateBusinessPrior(
  target: ModSemanticProfile,
  others: readonly ModSemanticProfile[],
  dominant: OffensiveArchetype | null,
): { delta: number; reason: string } {
  const positiveSignals: Array<{ delta: number; reason: string }> = [];
  const negativeSignals: Array<{ delta: number; reason: string }> = [];

  // Only meaningful mods (score >= 2.0) can contribute positive build synergy to another mod.
  const meaningfulOthers = others.filter((o) => o.score >= 2.0);

  const hasOtherCaster = meaningfulOthers.some((o) => o.axes.has('Caster') && !o.isHybridAttackCaster);
  const hasOtherCasterGem = meaningfulOthers.some((o) => o.axes.has('Caster') && o.isGem);
  const hasOtherGem = meaningfulOthers.some((o) => o.isGem);
  const hasOtherAttack = meaningfulOthers.some(
    (o) => !o.isAccuracyOnly && o.axes.has('Attack') && !o.isHybridAttackCaster,
  );
  const hasOtherAttackSupport = meaningfulOthers.some(
    (o) =>
      !o.isAccuracyOnly &&
      (o.isAttackSpeed ||
        o.isPlayerCrit ||
        o.isPhysicalDamage ||
        o.isElementalDamage ||
        (o.axes.has('Attack') && !o.isHybridAttackCaster)),
  );
  const hasOtherMinion = meaningfulOthers.some((o) => o.isMinion);
  const hasOtherMinionSupport = meaningfulOthers.some((o) => o.isMinion && (o.isGem || o.isAura || o.isSpirit));
  const hasOtherAuraOrSpirit = meaningfulOthers.some((o) => o.isAura || o.isSpirit);
  const hasOtherEs = meaningfulOthers.some((o) => o.hasEnergyShield);
  const hasOtherEvasion = meaningfulOthers.some((o) => o.hasEvasion);
  const hasOtherArmour = meaningfulOthers.some((o) => o.hasArmour);
  const hasOtherMelee = meaningfulOthers.some((o) => /\bmelee\b/i.test(o.mod.statMatch?.templateText ?? o.mod.rawText));

  // --- Contradictions (NEVER applied to mods of the dominant axis) ---
  if (dominant === 'Caster') {
    const isOnDominantAxis = target.axes.has('Caster');
    if (!isOnDominantAxis) {
      if (target.isPureAttack || target.isMeleeOrBow) {
        negativeSignals.push({ delta: -0.55, reason: 'Hors-build sur item Caster' });
      } else if (target.attrKind === 'dex') {
        // Never penalize "# to all Attributes"
        negativeSignals.push({ delta: -0.35, reason: 'Dexterity hors-build sur item Caster' });
      }
    }
  } else if (dominant === 'Attack') {
    const isOnDominantAxis = target.axes.has('Attack') || target.isAttackSpeed;
    if (!isOnDominantAxis) {
      if (target.isPureCaster || target.isSpell) {
        negativeSignals.push({ delta: -0.55, reason: 'Hors-build sur item Attack' });
      }
    }
  } else if (dominant === 'Minion') {
    const isOnDominantAxis = target.isMinion || target.isAura || target.isSpirit;
    if (!isOnDominantAxis) {
      if (target.isPureAttack || target.isMeleeOrBow || target.isPlayerCrit) {
        negativeSignals.push({ delta: -0.55, reason: 'Hors-build sur item Minion' });
      }
    }
  }

  // If a mod already triggers a build conflict, do not reward spurious secondary synergies
  if (negativeSignals.length > 0) {
    const worst = negativeSignals.sort((a, b) => a.delta - b.delta)[0]!;
    return worst;
  }

  // Standalone Accuracy Rating is generic low-value Attack filler; do not boost it via synergy
  if (target.isAccuracyOnly) {
    return { delta: 0, reason: '' };
  }

  // --- Positive Synergies (require at least one distinct supporting mod) ---
  // 1. Caster + Gem
  if (target.axes.has('Caster') && target.isGem && hasOtherCaster) {
    positiveSignals.push({ delta: 0.5, reason: 'Synergie Caster + Gem' });
  } else if (target.axes.has('Caster') && !target.isHybridAttackCaster && hasOtherCasterGem) {
    positiveSignals.push({ delta: 0.45, reason: 'Synergie Caster + Gem' });
  } else if (target.axes.has('Caster') && !target.isHybridAttackCaster && hasOtherCaster) {
    positiveSignals.push({ delta: 0.3, reason: 'Synergie Caster' });
  }

  // 2. Attack + Speed / Critical / Physical / Elemental
  if ((target.isPureAttack || (target.axes.has('Attack') && target.isGem)) && hasOtherAttackSupport) {
    const hasSpeedOrCrit = meaningfulOthers.some((o) => o.isAttackSpeed || o.isPlayerCrit);
    positiveSignals.push({
      delta: hasSpeedOrCrit ? 0.45 : 0.35,
      reason: hasSpeedOrCrit ? 'Synergie Attack + Speed/Crit' : 'Synergie Attack',
    });
  } else if (
    (target.isAttackSpeed || target.isPlayerCrit || target.isPhysicalDamage || target.isElementalDamage) &&
    (dominant === 'Attack' || hasOtherAttack) &&
    !target.isSpellCrit
  ) {
    const label = target.isAttackSpeed
      ? 'Synergie Attack + Speed'
      : target.isPlayerCrit
        ? 'Synergie Attack + Crit'
        : target.isPhysicalDamage
          ? 'Synergie Attack + Physical'
          : 'Synergie Attack + Elemental';
    positiveSignals.push({ delta: 0.35, reason: label });
  }

  // 3. Minion + Gem / Aura / Spirit
  if (target.isMinion && (hasOtherGem || hasOtherAuraOrSpirit || hasOtherMinion)) {
    const hasGemOrSpirit = meaningfulOthers.some((o) => o.isGem || o.isSpirit || o.isAura);
    positiveSignals.push({
      delta: hasGemOrSpirit ? 0.45 : 0.35,
      reason: hasGemOrSpirit ? 'Synergie Minion + Gem/Spirit' : 'Synergie Minion',
    });
  } else if (
    (target.isAura || target.isSpirit || (target.isGem && hasOtherMinion)) &&
    (dominant === 'Minion' || hasOtherMinion || hasOtherMinionSupport)
  ) {
    const reason = target.isSpirit
      ? 'Synergie Minion + Spirit'
      : target.isAura
        ? 'Synergie Minion + Aura'
        : 'Synergie Minion + Gem';
    positiveSignals.push({ delta: 0.4, reason });
  }

  // 4. Attribute / build coherence (Int + Caster/ES, Dex + Attack/Evasion, Str + Melee/Armour)
  if (target.attrKind === 'int' && (dominant === 'Caster' || hasOtherCaster || hasOtherEs)) {
    positiveSignals.push({ delta: 0.3, reason: 'Cohérence Int + Caster/ES' });
  } else if (target.attrKind === 'dex' && (dominant === 'Attack' || hasOtherAttack || hasOtherEvasion)) {
    positiveSignals.push({ delta: 0.3, reason: 'Cohérence Dex + Attack/Evasion' });
  } else if (target.attrKind === 'str' && (hasOtherMelee || hasOtherArmour)) {
    positiveSignals.push({ delta: 0.3, reason: 'Cohérence Str + Melee/Armour' });
  }

  if (positiveSignals.length === 0) {
    return { delta: 0, reason: '' };
  }

  positiveSignals.sort((a, b) => b.delta - a.delta);
  const strongest = positiveSignals[0]!;
  // Small additive boost if multiple distinct positive rules fire, bounded safely
  const extra = positiveSignals.length > 1 ? Math.min(0.2, (positiveSignals.length - 1) * 0.1) : 0;
  return {
    delta: Math.min(META_SYNERGY_MAX, strongest.delta + extra),
    reason: strongest.reason,
  };
}

const JEWEL_HYBRID_OFFENSIVE_TAGS = new Set([
  'Damage',
  'Attack',
  'Elemental',
  'Physical',
  'Caster',
  'Critical',
  'Speed',
]);

function isProtectedJewelHybridPair(pairKey: string, itemCategory: string): boolean {
  if (itemCategory !== 'jewel') {
    return false;
  }
  const parts = pairKey.split('+');
  if (parts.length !== 2) {
    return false;
  }
  const [a, b] = parts;
  return (
    (a === 'Defences' && JEWEL_HYBRID_OFFENSIVE_TAGS.has(b!)) ||
    (b === 'Defences' && JEWEL_HYBRID_OFFENSIVE_TAGS.has(a!))
  );
}

function evaluateCalibratedMatrix(
  target: ModSemanticProfile,
  others: readonly ModSemanticProfile[],
  dominant: OffensiveArchetype | null,
  slotMatrix: Readonly<Record<string, number>> | undefined,
  itemCategory: string,
): { delta: number; reason: string } {
  if (!slotMatrix || target.families.size === 0 || target.isAccuracyOnly) {
    return { delta: 0, reason: '' };
  }

  const isTargetOnDominantAxis =
    dominant !== null &&
    (target.axes.has(dominant) ||
      (dominant === 'Attack' && target.isAttackSpeed) ||
      (dominant === 'Minion' && (target.isAura || target.isSpirit)));

  const activePairs = new Map<string, number>();
  for (const other of others) {
    for (const tagA of target.families) {
      for (const tagB of other.families) {
        if (tagA === tagB) continue;
        const pairKey = tagA < tagB ? `${tagA}+${tagB}` : `${tagB}+${tagA}`;
        if (activePairs.has(pairKey)) continue;
        const val = slotMatrix[pairKey];
        if (val === undefined || !Number.isFinite(val) || val === 0) continue;
        // Never penalize a mod on the dominant axis via a negative co-occurrence
        if (val < 0 && isTargetOnDominantAxis) continue;
        // Never penalize hybrid offensive+defensive jewel pairs (e.g. Damage+Defences, Attack+Defences)
        if (val < 0 && isProtectedJewelHybridPair(pairKey, itemCategory)) continue;
        activePairs.set(pairKey, clampMetaWeight(val, META_SYNERGY_MIN, META_SYNERGY_MAX));
      }
    }
  }

  if (activePairs.size === 0) {
    return { delta: 0, reason: '' };
  }

  let sum = 0;
  let bestPair = '';
  let bestAbs = 0;
  for (const [pairKey, val] of activePairs.entries()) {
    sum += val;
    if (Math.abs(val) > bestAbs) {
      bestAbs = Math.abs(val);
      bestPair = pairKey;
    }
  }

  // Average-damped combination so multiple pairs don't saturate immediately
  const combined = activePairs.size === 1 ? sum : sum / Math.sqrt(activePairs.size);
  const clamped = clampMetaWeight(combined, META_SYNERGY_MIN, META_SYNERGY_MAX);
  return {
    delta: clamped,
    reason: bestPair ? `Méta ${bestPair.replace('+', ' + ')}` : '',
  };
}

export interface ComputeSynergiesOptions {
  forcedDominantArchetype?: OffensiveArchetype | null;
}

/**
 * Computes PoE2 archetype & cross-mod synergies/conflicts for each scored mod on an item.
 * Combines PoE2 business priors with optional calibrated `metaWeights.slotTagSynergies`
 * evaluated strictly across pairs of DISTINCT mods.
 */
export function computeItemSynergies(
  item: ParsedItem,
  baseScoredMods: readonly BaseScoredModInput[],
  metaWeights?: MetaWeights,
  options?: ComputeSynergiesOptions,
): ItemSynergyAnalysis {
  const scoreMap = new Map<string, number>();
  for (const entry of baseScoredMods) {
    scoreMap.set(entry.mod.id, entry.score);
  }

  const participatingMods = item.mods.filter(
    (m) => SYNERGY_PARTICIPATING_SECTIONS.has(m.section) && !m.unrevealed,
  );
  const profiles = participatingMods.map((m) =>
    buildModSemanticProfile(m, scoreMap.get(m.id) ?? 0, item.category),
  );

  const detected = detectDominantArchetype(profiles);
  const dominantArchetype =
    options?.forcedDominantArchetype !== undefined
      ? options.forcedDominantArchetype
      : detected.dominant;
  const archetypeScores = detected.scores;
  const slotMatrix = metaWeights?.slotTagSynergies?.[item.category];

  const byModId: Record<string, ModSynergyResult> = {};
  const results: ModSynergyResult[] = [];

  for (const entry of baseScoredMods) {
    const profile = profiles.find((p) => p.mod.id === entry.mod.id);
    if (!profile) {
      const neutral: ModSynergyResult = {
        modId: entry.mod.id,
        synergyDelta: 0,
        synergyReason: '',
        synergyKind: 'neutral',
      };
      byModId[entry.mod.id] = neutral;
      results.push(neutral);
      continue;
    }

    const others = profiles.filter((o) => isDistinctMod(profile, o));
    const prior = evaluateBusinessPrior(profile, others, dominantArchetype);
    const matrix = evaluateCalibratedMatrix(
      profile,
      others,
      dominantArchetype,
      slotMatrix,
      item.category,
    );

    const hasExplicitConflict = prior.delta < 0;
    // If PoE2 business rules detected an explicit archetype conflict, never allow any positive
    // calibrated matrix entry to cancel or weaken it.
    let rawCombined =
      hasExplicitConflict && matrix.delta > 0
        ? prior.delta
        : prior.delta + matrix.delta * (prior.delta !== 0 ? 0.5 : 1);

    if (rawCombined > 0) {
      const meaningfulSupportCount = others.filter(
        (o) => !o.isAccuracyOnly && o.score >= 2.0,
      ).length;
      if (item.itemLevel !== undefined && item.itemLevel < 30) {
        rawCombined = rawCombined * 0.55;
      } else if (prior.delta > 0 && meaningfulSupportCount < 2) {
        rawCombined = Math.min(0.55, rawCombined);
      }
    }
    const clamped = round2(clampMetaWeight(rawCombined, META_SYNERGY_MIN, META_SYNERGY_MAX));
    const finalDelta = Math.abs(clamped) < 0.05 ? 0 : clamped;

    let synergyKind: SynergyKind = 'neutral';
    if (finalDelta >= 0.05) {
      synergyKind = 'synergy';
    } else if (finalDelta <= -0.05) {
      synergyKind = 'conflict';
    }

    let synergyReason = '';
    if (synergyKind !== 'neutral') {
      if (hasExplicitConflict && prior.reason) {
        synergyReason = prior.reason;
      } else if (prior.reason && matrix.reason && Math.sign(prior.delta) === Math.sign(matrix.delta)) {
        synergyReason = prior.reason;
      } else if (Math.abs(prior.delta) >= Math.abs(matrix.delta)) {
        synergyReason = prior.reason || matrix.reason;
      } else {
        synergyReason = matrix.reason || prior.reason;
      }
    }

    const res: ModSynergyResult = {
      modId: entry.mod.id,
      synergyDelta: finalDelta,
      synergyReason,
      synergyKind,
    };
    byModId[entry.mod.id] = res;
    results.push(res);
  }

  return {
    dominantArchetype,
    archetypeScores,
    byModId,
    results,
  };
}
