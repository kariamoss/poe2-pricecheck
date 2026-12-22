import type { ParsedItem, ParsedMod } from '../parser/item-parser.js';
import {
  PROPERTY_COMPOSING_BASE_STAT_IDS,
  evaluatePseudoMods,
  type EquipmentPropertyKey,
  type PseudoModResult,
  type PseudoModsEvaluation,
} from '../parser/pseudo-mods.js';
import { classifyStatTagFamilies } from './meta-calibrator.js';
import { DEFAULT_META_WEIGHTS, type MetaWeights } from './default-meta-weights.js';
import {
  computeItemSynergies,
  type OffensiveArchetype,
  type SynergyKind,
} from './synergy.js';

export interface TagScoreContribution {
  tag: string;
  weight: number;
  factor: number;
  score: number;
  monoTagBonus: number;
}

export interface ModScoreExplanation {
  tierScore: number;
  tierSource: 'tiered' | 'unknown';
  tagsScore: number;
  tagBreakdown: TagScoreContribution[];
  rollScore: number;
  rollSource: 'roll' | 'fixed' | 'unknown';
  overrideScore: number;
  overrideStatId?: string;
  lowTierCapApplied?: number;
  synergyDelta?: number;
  synergyReason?: string;
  synergyKind?: SynergyKind;
}

export interface RankedMod {
  mod: ParsedMod;
  score: number;
  normalized: number;
  hidden: boolean;
  explanation: ModScoreExplanation;
}

export interface RankedPseudoMod {
  pseudoMod: PseudoModResult;
  score: number;
  normalized: number;
}

export interface RankedProperty {
  property: EquipmentPropertyKey;
  value: number;
  score: number;
  normalized: number;
  sourceModIds: string[];
}

export type MapFilterKey =
  | 'map_tier'
  | 'map_bonus'
  | 'map_iiq'
  | 'map_iir'
  | 'map_packsize'
  | 'map_magic_monsters'
  | 'map_rare_monsters'
  | 'map_revives';

export type SelectedFilterCandidate =
  | {
      kind: 'property';
      id: EquipmentPropertyKey;
      label: string;
      value: number;
      score: number;
      weightedSum: false;
      sourceModIds?: string[];
      sourceAffixGroupIds?: number[];
    }
  | {
      kind: 'map';
      id: MapFilterKey;
      label: string;
      value: number;
      score: number;
      weightedSum: false;
      exactRange?: boolean;
    }
  | {
      kind: 'pseudo';
      id: string;
      label: string;
      value: number;
      score: number;
      weightedSum: boolean;
      weight2Hashes?: string[];
      sourceModIds?: string[];
    }
  | {
      kind: 'mod';
      id: string;
      label: string;
      section: ParsedMod['section'];
      score: number;
      weightedSum: false;
      mod: ParsedMod;
    };

export interface ItemRankingResult {
  excluded: boolean;
  exclusionReason?: string;
  rankedMods: RankedMod[];
  rankedPseudoMods: RankedPseudoMod[];
  rankedProperties: RankedProperty[];
  pseudoEvaluation: PseudoModsEvaluation;
  selectedFilters: SelectedFilterCandidate[];
  dominantArchetype?: OffensiveArchetype | null;
}

export interface RankItemOptions {
  metaWeights?: MetaWeights;
  minScore?: number;
  maxFilters?: number;
  maxWeightedSum?: number;
}

const SCORED_SECTIONS = new Set(['explicit', 'desecrated', 'crafted', 'fractured', 'sanctum']);
const EXCLUDED_MAP_CATEGORIES = new Set([
  'map',
  'map.fragment',
  'map.breachstone',
  'map.bosskey',
  'map.logbook',
  'map.barya',
  'map.ultimatum',
]);
const TAG_FACTORS = [0.75, 0.5, 0.25] as const;

const ATTACK_WEAPON_CATEGORIES = new Set([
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
]);

const SPECIAL_MAGIC_AFFIX_SLOTS = new Set([
  'flask.life',
  'flask.mana',
  'flask.charm',
  'map.tablet',
  'sanctum.relic',
]);

const MANA_PENALTY_EXEMPT_BASE_STATS = new Set([
  'stat_1604736568', // Recover #% of maximum Mana on Kill (Jewel)
  'stat_1030153674', // Recover #% of maximum Mana on Kill
]);

const TIME_LOST_RADIUS_GRANT_RE = /^(?:Notable|Small)\s+Passive\s+Skills\s+in\s+Radius\s+also\s+grant\b/i;
const TIME_LOST_UTILITY_LOW_RE =
  /\b(?:mana|life)?\s*flasks?\b|\bcharges?\s+per\s+second\b|\bflask\s+charges?\b|\bcharms?\b|\blight\s+radius\b|\brecovery\s+rate\b|\blife\s+regeneration\b|\bmana\s+regeneration\b|\bstun\s+recovery\b/i;
const TIME_LOST_HIGH_VALUE_RE =
  /\bcritical\s+damage\s+bonus\b|\bcritical\s+(?:hit|strike)\s+chance\b|\bdamage\s+penetrates\b|\blevel\s+of\s+all\b|\bgain\s+#%\s+of\b.*\bas\s+extra\b|\bspirit\b|\bmovement\s+speed\b/i;
const TIME_LOST_GOOD_VALUE_RE =
  /\bincreased\s+(?:attack|cast|skill|reload)\s+speed\b|\bincreased\s+(?:maximum\s+energy\s+shield|maximum\s+life|elemental\s+damage|spell\s+damage|attack\s+damage|damage|global\s+defences|evasion|armour)\b|\belemental\s+resistances?\b|\bchaos\s+resistance\b/i;
const TIME_LOST_NICHE_RE =
  /\bhazards?\b|\btraps?\b|\bmines?\b|\btotems?\b|\bfissures?\b|\bimpales?\b|\brearm\b|\bwarcr(?:y|ies)\b|\bbanners?\b|\bcorpses?\b|\bofferings?\b/i;

function computeTimeLostSemanticOverride(
  templateText: string,
  tags: readonly string[],
  categoryTagWeights: Record<string, number>,
): number {
  const effect = templateText.replace(TIME_LOST_RADIUS_GRANT_RE, '').trim();
  if (!effect) {
    return 0;
  }
  if (TIME_LOST_UTILITY_LOW_RE.test(effect)) {
    return 0;
  }
  if (TIME_LOST_HIGH_VALUE_RE.test(effect)) {
    return 1.5;
  }
  if (TIME_LOST_GOOD_VALUE_RE.test(effect)) {
    return 1.2;
  }
  if (TIME_LOST_NICHE_RE.test(effect)) {
    return 0.25;
  }
  let bestPositiveWeight = 0;
  for (const tag of tags) {
    const w = categoryTagWeights[tag] ?? 0;
    if (w > bestPositiveWeight) {
      bestPositiveWeight = w;
    }
  }
  if (bestPositiveWeight >= 2) {
    return 0.8;
  }
  if (bestPositiveWeight >= 1) {
    return 0.4;
  }
  return 0.25;
}
const TABLET_MAPS_IN_RANGE_RE = /\bmaps?\s+in\s+range\b/i;

function isSpecialMagicAffixSlot(category: string): boolean {
  return SPECIAL_MAGIC_AFFIX_SLOTS.has(category);
}

function isQuantitativeTabletImplicit(mod: ParsedMod): boolean {
  if (mod.section !== 'implicit' || !mod.statMatch?.statId) {
    return false;
  }
  if (!TABLET_MAPS_IN_RANGE_RE.test(mod.rawText)) {
    return false;
  }
  const value = mod.statMatch.values[0]?.value;
  if (value === undefined || !Number.isFinite(value) || value <= 1) {
    return false;
  }
  if (mod.roll && !mod.roll.isFixed) {
    return value > mod.roll.min;
  }
  return value >= 6;
}

const DPS_PROPERTIES = new Set<EquipmentPropertyKey>(['PDPS', 'EDPS', 'DPS']);
const ARMOUR_DEFENCE_PROPERTIES: readonly EquipmentPropertyKey[] = [
  'Armour',
  'EvasionRating',
  'EnergyShield',
  'Ward',
];

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function resolveStatOverride(
  mod: ParsedMod,
  statOverrides: Record<string, number>,
): { score: number; matchedKey?: string } {
  const match = mod.statMatch;
  if (!match) {
    return { score: 0 };
  }

  const candidates = [match.statId, match.baseStatId];
  const pipeIdx = match.baseStatId.indexOf('|');
  if (pipeIdx > 0) {
    candidates.push(match.baseStatId.slice(0, pipeIdx));
  }

  for (const key of candidates) {
    const val = statOverrides[key];
    if (val !== undefined) {
      return { score: val, matchedKey: key };
    }
  }
  return { score: 0 };
}

export function scoreMod(
  mod: ParsedMod,
  categoryTagWeights: Record<string, number>,
  statOverrides: Record<string, number>,
  itemLevel?: number,
  itemCategory?: string,
): { score: number; explanation: ModScoreExplanation } {
  // 1. Tier component (0..2.0 for effective T1-T5 or known count; low-tier penalty + guardrail for T6+ relative to itemLevel)
  let tierScore = 1.0;
  let tierSource: 'tiered' | 'unknown' = 'unknown';
  let lowTierCap: number | undefined;
  if (mod.tier && mod.tier.current > 0) {
    const maxTier = mod.tier.max > 0 ? mod.tier.max : 1;
    if (mod.tier.count && mod.tier.count > 0) {
      const denom = Math.max(1, mod.tier.count - maxTier + 1);
      tierScore = clamp(((mod.tier.count - mod.tier.current + 1) / denom) * 2, 0, 2);
    } else {
      // On leveling weapons/armour (< 55), shift tier expectations relative to itemLevel
      // so best-in-slot leveling tiers (T6-T8 at iLvl ~20) aren't crushed as endgame low-tiers.
      // Do NOT apply tierShift on jewellery/jewels so small isolated mods (e.g. 13% Fire Damage) stay below 3.0.
      const isAccessoryOrJewel =
        itemCategory !== undefined &&
        (itemCategory.startsWith('accessory.') || itemCategory === 'jewel');
      const tierShift =
        !isAccessoryOrJewel && itemLevel !== undefined && itemLevel < 55
          ? Math.min(5, Math.ceil((55 - itemLevel) / 10))
          : 0;
      const effectiveTier = Math.max(1, mod.tier.current - tierShift);

      if (effectiveTier <= 5) {
        const denom = Math.max(1, 8 - maxTier + 1);
        tierScore = clamp(((8 - effectiveTier + 1) / denom) * 2, 0, 2);
      } else {
        // Ctrl+Alt+C does not expose total tier count: apply progressive low-tier penalty
        // and base-score ceiling for effective T6+ so low-tier mods don't clear auto-select (>= 3)
        // purely via high tag weights (while leaving T1-T5 completely untouched).
        const excess = effectiveTier - 5;
        tierScore = clamp(1.0 - excess * 0.5, -2.0, 2.0);
        lowTierCap = Math.max(0.8, 3.3 - excess * 0.5);
      }
    }
    tierSource = 'tiered';
  }

  // 2. Tags component (descending sort * [0.75, 0.5, 0.25] + 0.5 mono-tag bonus if weight >= 2)
  const bareBaseStatId = mod.statMatch?.baseStatId.split('|')[0] ?? '';
  const skipManaPenalty = MANA_PENALTY_EXEMPT_BASE_STATS.has(bareBaseStatId);
  const rawTags =
    mod.tags.length > 0
      ? mod.tags
      : mod.statMatch &&
          itemCategory !== undefined &&
          (itemCategory === 'jewel' || isSpecialMagicAffixSlot(itemCategory) || itemCategory === 'flask')
        ? classifyStatTagFamilies(mod.statMatch.baseStatId, mod.statMatch.templateText)
        : mod.tags;

  const weightedTags = rawTags
    .map((tag) => {
      let weight = categoryTagWeights[tag] ?? 0;
      if (tag === 'Mana' && weight < 0 && skipManaPenalty) {
        weight = 0;
      }
      return { tag, weight };
    })
    .sort((a, b) => b.weight - a.weight);

  let tagsScore = 0;
  const tagBreakdown: TagScoreContribution[] = [];
  const limit = Math.min(3, weightedTags.length);
  for (let i = 0; i < limit; i++) {
    const entry = weightedTags[i]!;
    const factor = TAG_FACTORS[i]!;
    const baseScore = entry.weight * factor;
    const monoTagBonus = weightedTags.length === 1 && entry.weight >= 2 ? 0.5 : 0;
    const total = baseScore + monoTagBonus;
    tagsScore += total;
    tagBreakdown.push({
      tag: entry.tag,
      weight: entry.weight,
      factor,
      score: total,
      monoTagBonus,
    });
  }

  // 3. Roll component (0..0.5, or 0.25 if fixed/unknown)
  let rollScore = 0.25;
  let rollSource: 'roll' | 'fixed' | 'unknown' = 'unknown';
  if (mod.roll) {
    if (mod.roll.isFixed) {
      rollScore = 0.25;
      rollSource = 'fixed';
    } else {
      rollScore = 0.5 * clamp(mod.roll.percentage, 0, 1);
      rollSource = 'roll';
    }
  }

  // 4. Stat overrides (with semantic Time-Lost radius grant fallback on jewels)
  const override = resolveStatOverride(mod, statOverrides);
  let overrideScore = override.score;
  let overrideStatId = override.matchedKey;
  if (
    overrideScore === 0 &&
    itemCategory === 'jewel' &&
    mod.statMatch &&
    TIME_LOST_RADIUS_GRANT_RE.test(mod.statMatch.templateText)
  ) {
    overrideScore = computeTimeLostSemanticOverride(
      mod.statMatch.templateText,
      rawTags,
      categoryTagWeights,
    );
    overrideStatId = mod.statMatch.baseStatId;
  }

  const rawBaseScore = tierScore + tagsScore + rollScore;
  const cappedBaseScore =
    lowTierCap !== undefined && rawBaseScore > lowTierCap ? lowTierCap : rawBaseScore;
  const totalScore = round4(cappedBaseScore + overrideScore);

  const explanation: ModScoreExplanation = {
    tierScore: round4(tierScore),
    tierSource,
    tagsScore: round4(tagsScore),
    tagBreakdown,
    rollScore: round4(rollScore),
    rollSource,
    overrideScore: round4(overrideScore),
  };
  if (overrideStatId !== undefined) {
    explanation.overrideStatId = overrideStatId;
  }
  if (lowTierCap !== undefined && rawBaseScore > lowTierCap) {
    explanation.lowTierCapApplied = round4(lowTierCap);
  }

  return { score: totalScore, explanation };
}

function round4(n: number): number {
  return Math.round((n + Number.EPSILON) * 10_000) / 10_000;
}

function getPropertyValue(
  item: ParsedItem,
  property: EquipmentPropertyKey,
): number | undefined {
  const norm = item.normalizedProperties;
  switch (property) {
    case 'PDPS':
      return norm.normalizedPdps ?? norm.pdps;
    case 'EDPS':
      return norm.edps;
    case 'DPS':
      return norm.normalizedTotalDps ?? norm.totalDps;
    case 'Armour':
      return norm.normalizedArmour ?? norm.armour;
    case 'EvasionRating':
      return norm.normalizedEvasionRating ?? norm.evasionRating;
    case 'EnergyShield':
      return norm.normalizedEnergyShield ?? norm.energyShield;
    case 'Ward':
      return norm.normalizedWard ?? norm.ward;
    case 'Spirit':
      return norm.spirit;
    case 'AttacksPerSecond':
      return norm.attacksPerSecond;
    case 'CriticalStrikeChance':
      return norm.criticalStrikeChance;
  }
}

function candidateKindPriority(kind: SelectedFilterCandidate['kind']): number {
  if (kind === 'property') return 0;
  if (kind === 'map') return 0;
  if (kind === 'pseudo') return 1;
  return 2;
}

function isModComposedByProperty(
  mod: ParsedMod,
  propCandidate: Extract<SelectedFilterCandidate, { kind: 'property' }>,
): boolean {
  if (propCandidate.sourceModIds?.includes(mod.id)) {
    return true;
  }
  if (propCandidate.sourceAffixGroupIds?.includes(mod.affixGroupId)) {
    return true;
  }
  const baseId = mod.statMatch?.baseStatId;
  if (baseId && PROPERTY_COMPOSING_BASE_STAT_IDS[propCandidate.id]?.has(baseId)) {
    return true;
  }
  return false;
}

function isModDuplicatedBySelection(
  mod: ParsedMod,
  selected: readonly SelectedFilterCandidate[],
): boolean {
  const baseId = mod.statMatch?.baseStatId;
  for (const s of selected) {
    if (s.kind === 'property' && isModComposedByProperty(mod, s)) {
      return true;
    }
    if (s.kind === 'pseudo') {
      if (s.sourceModIds?.includes(mod.id)) {
        return true;
      }
      if (mod.statMatch?.statId && s.weight2Hashes?.includes(mod.statMatch.statId)) {
        return true;
      }
      if (s.id === 'pseudo.pseudo_increased_movement_speed' && baseId === 'stat_2250533757') {
        return true;
      }
    }
  }
  return false;
}

/**
 * Select top ranked properties/pseudo-mods/mods matching `score >= minScore`,
 * limited to `maxFilters` (default 4) and at most `maxWeightedSum` (default 2),
 * while strictly deduplicating local mods (including fractured) that compose a selected property.
 */
export function selectTopRanked(
  candidates: SelectedFilterCandidate[],
  options: { minScore?: number; maxFilters?: number; maxWeightedSum?: number } = {},
): SelectedFilterCandidate[] {
  const minScore = options.minScore ?? 3;
  const maxFilters = options.maxFilters ?? 4;
  const maxWeightedSum = options.maxWeightedSum ?? 2;

  const eligible = candidates
    .filter((c) => c.score >= minScore)
    .sort((a, b) => b.score - a.score || candidateKindPriority(a.kind) - candidateKindPriority(b.kind));

  const selected: SelectedFilterCandidate[] = [];
  let weightedSumCount = 0;

  for (const item of eligible) {
    if (item.kind === 'mod' && isModDuplicatedBySelection(item.mod, selected)) {
      continue;
    }

    if (item.kind === 'property') {
      // Remove any earlier mod candidate that composes this property (order-independent guard)
      for (let i = selected.length - 1; i >= 0; i--) {
        const prev = selected[i]!;
        if (prev.kind === 'mod' && isModComposedByProperty(prev.mod, item)) {
          selected.splice(i, 1);
        }
      }
    } else if (item.kind === 'pseudo') {
      for (let i = selected.length - 1; i >= 0; i--) {
        const prev = selected[i]!;
        if (prev.kind === 'mod' && isModDuplicatedBySelection(prev.mod, [item])) {
          selected.splice(i, 1);
        }
      }
    }

    if (selected.length >= maxFilters) {
      break;
    }
    if (item.weightedSum) {
      if (weightedSumCount >= maxWeightedSum) {
        continue;
      }
      weightedSumCount++;
    }
    selected.push(item);
  }

  return selected;
}

function rankWaystoneItem(
  item: ParsedItem,
  pseudoEvaluation: PseudoModsEvaluation,
  options: RankItemOptions,
): ItemRankingResult {
  const props = item.properties;
  const candidates: SelectedFilterCandidate[] = [];

  if (props.waystoneTier !== undefined && props.waystoneTier > 0) {
    candidates.push({
      kind: 'map',
      id: 'map_tier',
      label: 'Waystone Tier',
      value: props.waystoneTier,
      score: 5.0,
      weightedSum: false,
      exactRange: true,
    });
  }

  // Delirium instillation enchant (`enchant.stat_1715784068`)
  const deliriumMod = item.mods.find((m) => m.statMatch?.baseStatId === 'stat_1715784068');
  const rankedMods: RankedMod[] = [];
  if (deliriumMod) {
    const score = 4.5;
    rankedMods.push({
      mod: deliriumMod,
      score,
      normalized: 1,
      hidden: false,
      explanation: {
        tierScore: 1,
        tierSource: 'unknown',
        tagsScore: 0,
        tagBreakdown: [],
        rollScore: 0.5,
        rollSource: 'fixed',
        overrideScore: 3.0,
        overrideStatId: 'stat_1715784068',
      },
    });
    candidates.push({
      kind: 'mod',
      id: deliriumMod.statMatch?.statId ?? deliriumMod.id,
      label: deliriumMod.rawText,
      section: deliriumMod.section,
      score,
      weightedSum: false,
      mod: deliriumMod,
    });
  }

  const mapProps: Array<{
    id: MapFilterKey;
    label: string;
    value: number | undefined;
    score: number;
  }> = [
    { id: 'map_iiq', label: 'Item Quantity', value: props.itemQuantity, score: 4.0 },
    { id: 'map_iir', label: 'Item Rarity', value: props.itemRarity, score: 3.8 },
    { id: 'map_packsize', label: 'Monster Pack Size', value: props.packSize, score: 3.6 },
    { id: 'map_rare_monsters', label: 'Rare Monsters', value: props.rareMonsters, score: 3.4 },
    { id: 'map_bonus', label: 'Waystone Drop Chance', value: props.waystoneDropChance, score: 3.2 },
    { id: 'map_revives', label: 'Revives Available', value: props.revives, score: 3.0 },
    { id: 'map_magic_monsters', label: 'Magic Monsters', value: props.magicMonsters, score: 2.5 },
  ];

  for (const mp of mapProps) {
    if (mp.value !== undefined && Number.isFinite(mp.value) && mp.value > 0) {
      candidates.push({
        kind: 'map',
        id: mp.id,
        label: mp.label,
        value: mp.value,
        score: mp.score,
        weightedSum: false,
      });
    }
  }

  const selectOpts: { minScore?: number; maxFilters?: number; maxWeightedSum?: number } = {
    maxFilters: options.maxFilters ?? 8,
  };
  if (options.minScore !== undefined) selectOpts.minScore = options.minScore;
  if (options.maxWeightedSum !== undefined) selectOpts.maxWeightedSum = options.maxWeightedSum;

  const selectedFilters = selectTopRanked(candidates, selectOpts);

  return {
    excluded: false,
    rankedMods,
    rankedPseudoMods: [],
    rankedProperties: [],
    pseudoEvaluation,
    selectedFilters,
  };
}

/**
 * Evaluate `pseudoMods`, score `explicit`/`desecrated`/`crafted`/`fractured`/`sanctum` mods using `MetaWeights`,
 * propagate scores to linked equipment properties, and select top trade filters (`selectTopRanked`).
 */
export function rankItemMods(
  item: ParsedItem,
  options: RankItemOptions = {},
): ItemRankingResult {
  const pseudoEvaluation = evaluatePseudoMods(item);

  if (item.isUnique) {
    return {
      excluded: true,
      exclusionReason: 'Unique items are excluded from rare mod ranking',
      rankedMods: [],
      rankedPseudoMods: [],
      rankedProperties: [],
      pseudoEvaluation,
      selectedFilters: [],
    };
  }

  if (item.category === 'map.waystone') {
    return rankWaystoneItem(item, pseudoEvaluation, options);
  }

  if (EXCLUDED_MAP_CATEGORIES.has(item.category)) {
    return {
      excluded: true,
      exclusionReason: `Category "${item.category}" uses structural/area filters rather than mod ranking`,
      rankedMods: [],
      rankedPseudoMods: [],
      rankedProperties: [],
      pseudoEvaluation,
      selectedFilters: [],
    };
  }

  const metaWeights = options.metaWeights ?? DEFAULT_META_WEIGHTS;
  const categoryTagWeights = metaWeights.slotTagWeights[item.category] ?? {};
  const mergedSet = new Set(pseudoEvaluation.mergedSourceModIds);

  const rawRankedMods: Array<Omit<RankedMod, 'normalized'>> = [];
  const scoreByModId = new Map<string, number>();

  for (const mod of item.mods) {
    if (!SCORED_SECTIONS.has(mod.section) || mod.unrevealed) {
      continue;
    }
    const { score, explanation } = scoreMod(
      mod,
      categoryTagWeights,
      metaWeights.statOverrides,
      item.itemLevel,
      item.category,
    );
    scoreByModId.set(mod.id, score);

    rawRankedMods.push({
      mod,
      score,
      hidden: mod.section !== 'fractured' && mergedSet.has(mod.id),
      explanation,
    });
  }

  const synergyAnalysis = computeItemSynergies(
    item,
    rawRankedMods.map((rm) => ({ mod: rm.mod, score: rm.score })),
    metaWeights,
  );
  for (const rm of rawRankedMods) {
    const syn = synergyAnalysis.byModId[rm.mod.id];
    if (!syn) continue;
    let nextScore = round4(rm.score + syn.synergyDelta);
    if (rm.explanation.lowTierCapApplied !== undefined && syn.synergyDelta > 0) {
      const lowTierCeiling = round4(
        rm.explanation.lowTierCapApplied + rm.explanation.overrideScore,
      );
      nextScore = Math.min(nextScore, lowTierCeiling);
    }
    rm.score = nextScore;
    scoreByModId.set(rm.mod.id, rm.score);
    rm.explanation.synergyDelta = syn.synergyDelta;
    rm.explanation.synergyKind = syn.synergyKind;
    if (syn.synergyReason) {
      rm.explanation.synergyReason = syn.synergyReason;
    }
  }

  const rawRankedPseudo: Array<Omit<RankedPseudoMod, 'normalized'>> = [];
  for (const pseudo of pseudoEvaluation.pseudoMods) {
    if (pseudo.hidden) {
      continue;
    }
    let bestScore = 0;
    for (const sourceId of pseudo.sourceModIds) {
      const s = scoreByModId.get(sourceId) ?? 0;
      if (s > bestScore) {
        bestScore = s;
      }
    }
    rawRankedPseudo.push({
      pseudoMod: pseudo,
      score: bestScore,
    });
  }

  const rawRankedProps: Array<Omit<RankedProperty, 'normalized'> & { sourceAffixGroupIds?: number[] }> = [];
  for (const [propKey, link] of Object.entries(pseudoEvaluation.propertyLinks)) {
    if (!link) continue;
    const property = propKey as EquipmentPropertyKey;
    const value = getPropertyValue(item, property);
    if (value === undefined) continue;

    let bestScore = 0;
    for (const sourceId of link.sourceModIds) {
      const s = scoreByModId.get(sourceId) ?? 0;
      if (s > bestScore) {
        bestScore = s;
      }
    }
    const propEntry: Omit<RankedProperty, 'normalized'> & { sourceAffixGroupIds?: number[] } = {
      property,
      value,
      score: bestScore,
      sourceModIds: link.sourceModIds,
    };
    if (link.sourceAffixGroupIds !== undefined) {
      propEntry.sourceAffixGroupIds = link.sourceAffixGroupIds;
    }
    rawRankedProps.push(propEntry);
  }

  // Attack weapon primary DPS archetype evaluation
  const isAttackWeapon = ATTACK_WEAPON_CATEGORIES.has(item.category);
  const effPdps = item.normalizedProperties.normalizedPdps ?? item.normalizedProperties.pdps ?? 0;
  const effEdps = item.normalizedProperties.edps ?? 0;
  const effTotalDps =
    item.normalizedProperties.normalizedTotalDps ?? item.normalizedProperties.totalDps ?? 0;
  const primaryDpsProp: EquipmentPropertyKey | undefined =
    isAttackWeapon && effTotalDps > 0
      ? effPdps / effTotalDps >= 0.7
        ? 'PDPS'
        : effEdps / effTotalDps >= 0.7
          ? 'EDPS'
          : 'DPS'
      : undefined;

  const hasLocalWeaponDamageMod = Boolean(
    pseudoEvaluation.propertyLinks.PDPS ||
      pseudoEvaluation.propertyLinks.EDPS ||
      rawRankedProps.some((p) => p.property === 'DPS' && p.sourceModIds.length > 0),
  );

  if (primaryDpsProp && (hasLocalWeaponDamageMod || effTotalDps > 0)) {
    const primaryVal = getPropertyValue(item, primaryDpsProp);
    if (primaryVal !== undefined && primaryVal > 0) {
      let existing = rawRankedProps.find((p) => p.property === primaryDpsProp);
      if (!existing) {
        const dpsLink = pseudoEvaluation.propertyLinks.DPS;
        const bestDpsScore = Math.max(
          3.5,
          ...rawRankedProps
            .filter((p) => DPS_PROPERTIES.has(p.property) || p.property === 'AttacksPerSecond')
            .map((p) => p.score),
        );
        existing = {
          property: primaryDpsProp,
          value: primaryVal,
          score: bestDpsScore,
          sourceModIds: dpsLink?.sourceModIds ?? [],
        };
        if (dpsLink?.sourceAffixGroupIds !== undefined) {
          existing.sourceAffixGroupIds = dpsLink.sourceAffixGroupIds;
        }
        rawRankedProps.push(existing);
      } else {
        existing.score = Math.max(existing.score, 3.5);
      }
    }
  }

  const maxScore = Math.max(
    1,
    ...rawRankedMods.map((m) => m.score),
    ...rawRankedPseudo.map((p) => p.score),
    ...rawRankedProps.map((p) => p.score),
  );

  const rankedMods: RankedMod[] = rawRankedMods.map((m) => ({
    ...m,
    normalized: round4(m.score / maxScore),
  }));

  const rankedPseudoMods: RankedPseudoMod[] = rawRankedPseudo.map((p) => ({
    ...p,
    normalized: round4(p.score / maxScore),
  }));

  const rankedProperties: RankedProperty[] = rawRankedProps.map((p) => ({
    property: p.property,
    value: p.value,
    score: p.score,
    sourceModIds: p.sourceModIds,
    normalized: round4(p.score / maxScore),
  }));

  const propAffixGroupsByKey = new Map(
    rawRankedProps.map((p) => [p.property, p.sourceAffixGroupIds]),
  );

  const isLeveling = item.itemLevel !== undefined && item.itemLevel < 55;
  const isArmourOrJewellery =
    item.category.startsWith('armour.') || item.category.startsWith('accessory.');

  // Avoid double-filtering pDPS/eDPS/DPS + AttacksPerSecond on attack weapons unless local AS is top-tier (T1/T2 or >= 18%)
  const apsLink = pseudoEvaluation.propertyLinks.AttacksPerSecond;
  const hasTopTierLocalAttackSpeed = Boolean(
    apsLink &&
      item.mods.some(
        (m) =>
          apsLink.sourceModIds.includes(m.id) &&
          ((m.tier !== undefined && m.tier.current > 0 && m.tier.current <= 2) ||
            (m.statMatch?.values[0]?.value ?? 0) >= 18),
      ),
  );
  const suppressAutoAps = Boolean(primaryDpsProp && !hasTopTierLocalAttackSpeed);

  // Determine main local defence property for armour (excluding quiver)
  let mainLocalDefenceProp: EquipmentPropertyKey | undefined;
  if (item.category.startsWith('armour.') && item.category !== 'armour.quiver') {
    let bestVal = 0;
    for (const prop of rankedProperties) {
      if (ARMOUR_DEFENCE_PROPERTIES.includes(prop.property) && prop.sourceModIds.length > 0) {
        if (prop.value > bestVal) {
          bestVal = prop.value;
          mainLocalDefenceProp = prop.property;
        }
      }
    }
  }

  const filterCandidates: SelectedFilterCandidate[] = [
    ...rankedProperties
      .filter((p) => {
        if (suppressAutoAps && p.property === 'AttacksPerSecond') {
          return false;
        }
        if (primaryDpsProp && DPS_PROPERTIES.has(p.property)) {
          return p.property === primaryDpsProp;
        }
        return true;
      })
      .map((p) => {
        let candidateScore = p.score;
        if (primaryDpsProp && p.property === primaryDpsProp) {
          candidateScore = Math.max(candidateScore, 3.5);
        } else if (mainLocalDefenceProp && p.property === mainLocalDefenceProp) {
          candidateScore = Math.max(candidateScore, 3.2);
        }
        const candidate: Extract<SelectedFilterCandidate, { kind: 'property' }> = {
          kind: 'property',
          id: p.property,
          label: p.property,
          value: p.value,
          score: candidateScore,
          weightedSum: false,
          sourceModIds: p.sourceModIds,
        };
        const grpIds = propAffixGroupsByKey.get(p.property);
        if (grpIds !== undefined) {
          candidate.sourceAffixGroupIds = grpIds;
        }
        return candidate;
      }),
    ...rankedPseudoMods.map((p) => {
      let candidateScore = p.score;
      if (
        item.category === 'armour.boots' &&
        p.pseudoMod.id === 'pseudo.pseudo_increased_movement_speed' &&
        p.pseudoMod.value >= 15
      ) {
        candidateScore = Math.max(candidateScore, 3.5);
      } else if (isArmourOrJewellery) {
        if (
          p.pseudoMod.id === 'pseudo.pseudo_total_elemental_resistance' &&
          p.pseudoMod.value >= (isLeveling ? 15 : 25)
        ) {
          candidateScore = Math.max(candidateScore, 3.2);
        } else if (
          p.pseudoMod.id === 'pseudo.pseudo_total_life' &&
          p.pseudoMod.value >= (isLeveling ? 25 : 45)
        ) {
          candidateScore = Math.max(candidateScore, 3.2);
        }
      }

      const candidate: Extract<SelectedFilterCandidate, { kind: 'pseudo' }> = {
        kind: 'pseudo',
        id: p.pseudoMod.id,
        label: p.pseudoMod.label,
        value: p.pseudoMod.value,
        score: candidateScore,
        weightedSum: p.pseudoMod.weightedSum,
        sourceModIds: p.pseudoMod.sourceModIds,
      };
      if (p.pseudoMod.weight2Hashes !== undefined) {
        candidate.weight2Hashes = p.pseudoMod.weight2Hashes;
      }
      return candidate;
    }),
    ...rankedMods
      .filter((m) => !m.hidden)
      .map((m) => ({
        kind: 'mod' as const,
        id: m.mod.statMatch?.statId ?? m.mod.id,
        label: m.mod.rawText,
        section: m.mod.section,
        score: m.score,
        weightedSum: false as const,
        mod: m.mod,
      })),
  ];

  // Tablet uses remaining (`pseudo.pseudo_number_of_uses_remaining`) structural candidate
  if (
    item.category === 'map.tablet' &&
    item.properties.tabletUses !== undefined &&
    item.properties.tabletUses > 0 &&
    !rankedPseudoMods.some((p) => p.pseudoMod.id === 'pseudo.pseudo_number_of_uses_remaining')
  ) {
    filterCandidates.push({
      kind: 'pseudo',
      id: 'pseudo.pseudo_number_of_uses_remaining',
      label: '# uses remaining (Tablets)',
      value: item.properties.tabletUses,
      score: 3.2,
      weightedSum: false,
    });
  }

  // Tablet quantitative implicits (e.g. `# Maps in Range` rolling above base minimum)
  if (item.category === 'map.tablet') {
    for (const mod of item.mods) {
      if (!isQuantitativeTabletImplicit(mod)) {
        continue;
      }
      const statId = mod.statMatch!.statId;
      if (filterCandidates.some((c) => c.id === statId)) {
        continue;
      }
      filterCandidates.push({
        kind: 'mod',
        id: statId,
        label: mod.rawText,
        section: mod.section,
        score: 3.1,
        weightedSum: false,
        mod,
      });
    }
  }

  const isJewelSlot = item.category === 'jewel';
  const isEndgameAffixSlot = isSpecialMagicAffixSlot(item.category);

  const selectOpts: { minScore?: number; maxFilters?: number; maxWeightedSum?: number } = {};
  if (options.minScore !== undefined) {
    selectOpts.minScore = options.minScore;
  } else if (isJewelSlot) {
    // Jewels have max 4 affixes without P1/S1 tier scaling: lower threshold to pick 2-3 strong mods
    selectOpts.minScore = 2.5;
  } else if (isEndgameAffixSlot && item.rarity === 'Magic') {
    // Magic 2-affix special slots (Flasks, Charms, Tablets, Relics): lower threshold for 1-2 mods
    selectOpts.minScore = 2.0;
  }
  if (options.maxFilters !== undefined) {
    selectOpts.maxFilters = options.maxFilters;
  } else if (isJewelSlot) {
    selectOpts.maxFilters = 3;
  }
  if (options.maxWeightedSum !== undefined) selectOpts.maxWeightedSum = options.maxWeightedSum;

  let selectedFilters = selectTopRanked(filterCandidates, selectOpts);

  // Structural guarantee for attack weapons: auto-promote primary DPS property (PDPS / EDPS / DPS)
  const maxFiltersLimit = selectOpts.maxFilters ?? 4;
  if (primaryDpsProp && maxFiltersLimit > 0) {
    const primaryCandidate = filterCandidates.find(
      (c) => c.kind === 'property' && c.id === primaryDpsProp,
    );
    if (primaryCandidate && !selectedFilters.some((f) => f.id === primaryCandidate.id)) {
      if (selectedFilters.length < maxFiltersLimit) {
        selectedFilters = [...selectedFilters, primaryCandidate].sort((a, b) => b.score - a.score);
      } else {
        selectedFilters = [...selectedFilters.slice(0, maxFiltersLimit - 1), primaryCandidate].sort(
          (a, b) => b.score - a.score,
        );
      }
      // Deduplicate any composing mods that may have been selected earlier
      selectedFilters = selectedFilters.filter(
        (f) => f.kind !== 'mod' || !isModDuplicatedBySelection(f.mod, selectedFilters),
      );
    }
  }

  // Structural guarantee for boots: auto-promote Movement Speed >= 15% when present
  if (item.category === 'armour.boots' && maxFiltersLimit > 0) {
    const msCandidate = filterCandidates.find(
      (c) =>
        c.kind === 'pseudo' &&
        c.id === 'pseudo.pseudo_increased_movement_speed' &&
        c.value >= 15,
    );
    if (msCandidate && !selectedFilters.some((f) => f.id === msCandidate.id)) {
      if (selectedFilters.length < maxFiltersLimit) {
        selectedFilters = [...selectedFilters, msCandidate].sort((a, b) => b.score - a.score);
      } else {
        selectedFilters = [...selectedFilters.slice(0, maxFiltersLimit - 1), msCandidate].sort(
          (a, b) => b.score - a.score,
        );
      }
    }
  }

  // Structural fallback for Rare items & special Magic items (Flasks, Tablets, Sanctum Relics, Charms):
  // ensure Magic 1-2 mod special items keep their positive-scored explicit mods active when < 2 cleared minScore.
  if (
    (item.rarity === 'Rare' || (isEndgameAffixSlot && item.rarity === 'Magic')) &&
    options.minScore === undefined &&
    filterCandidates.length > 0 &&
    maxFiltersLimit > 0
  ) {
    if (selectedFilters.length === 0) {
      const positive = filterCandidates.filter((c) => c.score > 0);
      const pool = positive.length > 0 ? positive : filterCandidates;
      selectedFilters = selectTopRanked(pool, {
        ...selectOpts,
        minScore: Number.NEGATIVE_INFINITY,
        maxFilters: Math.min(2, maxFiltersLimit),
      });
    } else if (isEndgameAffixSlot && item.rarity === 'Magic') {
      const explicitModCount = selectedFilters.filter(
        (f) => f.kind === 'mod' && f.section !== 'implicit',
      ).length;
      if (explicitModCount < 2 && selectedFilters.length < maxFiltersLimit) {
        const chosenIds = new Set(selectedFilters.map((f) => f.id));
        const extraMods = filterCandidates
          .filter(
            (c) =>
              c.kind === 'mod' &&
              c.section !== 'implicit' &&
              c.score > 0 &&
              !chosenIds.has(c.id),
          )
          .sort((a, b) => b.score - a.score);
        for (const extra of extraMods) {
          if (selectedFilters.length >= maxFiltersLimit) break;
          selectedFilters = [...selectedFilters, extra];
        }
      }
    }
  }

  // Weapon safety guard: never retain AttacksPerSecond alone as the sole filter on a weapon
  if (
    item.category.startsWith('weapon.') &&
    selectedFilters.length === 1 &&
    selectedFilters[0]?.kind === 'property' &&
    selectedFilters[0].id === 'AttacksPerSecond'
  ) {
    const primaryCandidate = primaryDpsProp
      ? filterCandidates.find((c) => c.kind === 'property' && c.id === primaryDpsProp)
      : undefined;
    const altCandidate =
      primaryCandidate ??
      filterCandidates
        .filter((c) => c.id !== 'AttacksPerSecond' && !isModDuplicatedBySelection(
          c.kind === 'mod' ? c.mod : ({ id: '', affixGroupId: -1 } as ParsedMod),
          selectedFilters,
        ))
        .sort((a, b) => b.score - a.score)[0];

    if (altCandidate && maxFiltersLimit >= 2) {
      selectedFilters = [altCandidate, selectedFilters[0]!].sort((a, b) => b.score - a.score);
    } else if (primaryCandidate) {
      selectedFilters = [primaryCandidate];
    } else {
      selectedFilters = [];
    }
  }

  return {
    excluded: false,
    rankedMods,
    rankedPseudoMods,
    rankedProperties,
    pseudoEvaluation,
    selectedFilters,
    dominantArchetype: synergyAnalysis.dominantArchetype,
  };
}
