import { DEFAULT_CORE_LOCALE, type CoreLocale } from '../i18n.js';
import type { TradeItemCategory, TradeStatCategory } from '../data/trade-data.js';
import {
  computeNormalizedProperties,
  type AffixCounts,
  type AffixType,
  type DamageRange,
  type ItemProperties,
  type ModTierInfo,
  type ParsedItem,
  type ParsedMod,
} from '../parser/item-parser.js';
import {
  PROPERTY_COMPOSING_BASE_STAT_IDS,
  type EquipmentPropertyKey,
} from '../parser/pseudo-mods.js';
import {
  StatMatcher,
  extractBaseStatId,
  type StatMatch,
} from '../parser/stat-matcher.js';
import {
  resolveExactBaseType,
  type BuildTradeQueryOptions,
  type FilterOverride,
  type TradeIndexedOption,
  type TradePriceOption,
  type TradeSearchStatus,
} from '../trade/query-builder.js';
import { DEFAULT_META_WEIGHTS } from './default-meta-weights.js';
import type { MetaWeights } from './meta-weights-schema.js';
import {
  rankItemMods,
  scoreMod,
  type ItemRankingResult,
  type ModScoreExplanation,
} from './mod-ranking.js';
import { computeItemSynergies, type OffensiveArchetype, type SynergyKind } from './synergy.js';
import { computeAggregatedStats, type WellOfSoulsAggregatedStats } from './well-of-souls.js';

export type RecombinatorSource = 'A' | 'B';
export type RecombinatorEvVerdict = 'profitable' | 'marginal' | 'loss';

export interface RecombinatorEligibilityResult {
  eligible: boolean;
  reason?: string;
}

export interface RecombinatorFracturedMod {
  id: string;
  source: RecombinatorSource;
  affixGroupId: number;
  affixType: AffixType | 'unknown';
  rawText: string;
  statId: string | null;
  conflictKey: string;
  note: string;
  mods: ParsedMod[];
}

export interface RecombinatorCompatibility {
  compatible: boolean;
  reason?: string;
  itemCategory: string;
  sameBaseType: boolean;
  baseTypeA: string;
  baseTypeB: string;
  ilvlA?: number;
  ilvlB?: number;
  ilvlDiff?: number;
  fracturedModsA: RecombinatorFracturedMod[];
  fracturedModsB: RecombinatorFracturedMod[];
  warnings: string[];
}

export interface RecombinatorPoolMod {
  poolId: string;
  source: RecombinatorSource;
  affixGroupId: number;
  affixType: AffixType | 'unknown';
  section: ParsedMod['section'];
  rawText: string;
  tierLabel: string;
  tier?: ModTierInfo;
  canonicalStatId: string | null;
  conflictKey: string;
  baseScore: number;
  scoreExplanation: ModScoreExplanation | null;
  mods: ParsedMod[];
}

export interface RecombinatorModPools {
  poolA: RecombinatorPoolMod[];
  poolB: RecombinatorPoolMod[];
  fracturedA: RecombinatorFracturedMod[];
  fracturedB: RecombinatorFracturedMod[];
}

export interface RecombinatorModSynergyNote {
  poolId: string;
  source: RecombinatorSource;
  modId: string;
  rawText: string;
  delta: number;
  reason: string;
  kind: SynergyKind;
}

export interface RecombinatorComboEvaluation {
  valid: boolean;
  validationErrors: string[];
  warnings: string[];
  selectedA: RecombinatorPoolMod[];
  selectedB: RecombinatorPoolMod[];
  prefixCount: number;
  suffixCount: number;
  unknownSideCount: number;
  totalSelectedCount: number;
  baseScoreSum: number;
  synergySum: number;
  totalScore: number;
  dominantArchetype: OffensiveArchetype | null;
  synergiesDetected: RecombinatorModSynergyNote[];
  conflictsDetected: RecombinatorModSynergyNote[];
  modSynergiesByPoolId: Record<string, RecombinatorModSynergyNote>;
  simulatedItem: ParsedItem | null;
  simulatedRanking: ItemRankingResult | null;
  aggregatedStats: WellOfSoulsAggregatedStats | null;
}

export type RecombinatorSuggestionRole = '1+1' | '2+1' | '2+2' | 'alt';

export interface RecombinatorSuggestion {
  id: string;
  role: RecombinatorSuggestionRole;
  badge: string;
  isRisky: boolean;
  evaluation: RecombinatorComboEvaluation;
}

export interface RecombinatorEvResult {
  estimatedEx: number;
  successChancePct: number;
  costAEx: number;
  costBEx: number;
  expectedValueEx: number;
  totalCostEx: number;
  netProfitEx: number;
  verdict: RecombinatorEvVerdict;
}

export interface RecombinatorTradeQueryConfig {
  simulatedItem: ParsedItem;
  simulatedRanking: ItemRankingResult;
  queryOptions: BuildTradeQueryOptions;
  sameBaseType: boolean;
}

export interface BuildRecombinatorTradeOptions {
  status?: TradeSearchStatus;
  priceOption?: TradePriceOption;
  indexed?: TradeIndexedOption;
  fuzzyPct?: number;
  tradeStats?: TradeStatCategory[];
  tradeItems?: TradeItemCategory[];
  allowWeight2?: boolean;
}

const STAT_IDS = {
  MAX_LIFE: 'stat_3299347043',
  MAX_MANA: 'stat_1050105434',
  FIRE_RES: 'stat_3372524247',
  COLD_RES: 'stat_4220027924',
  LIGHTNING_RES: 'stat_1671376347',
  ALL_ELE_RES: 'stat_2901986750',
  FIRE_COLD_RES: 'stat_2915988346',
  FIRE_LIGHTNING_RES: 'stat_3441501978',
  COLD_LIGHTNING_RES: 'stat_4277795662',
  CHAOS_RES: 'stat_2923486259',
  MOVEMENT_SPEED: 'stat_2250533757',
  RARITY: 'stat_3917489142',
  STR: 'stat_4080418644',
  DEX: 'stat_3261801346',
  INT: 'stat_328541901',
  ALL_ATTR_1: 'stat_1379411836',
  ALL_ATTR_2: 'stat_2897413282',
  SPIRIT_GLOBAL: 'stat_3981240776',
  SPIRIT_LOCAL: 'stat_2704225257',
  SPIRIT_PCT_1: 'stat_3984865854',
  SPIRIT_PCT_2: 'stat_1416406066',
  ATTACK_PHYS: 'stat_3032590688',
  ATTACK_FIRE: 'stat_1573130764',
  ATTACK_COLD: 'stat_4067062424',
  ATTACK_LIGHTNING: 'stat_1754445556',
  ATTACK_CHAOS: 'stat_674553446',
  LOCAL_PHYS_FLAT: 'stat_1940865751',
  LOCAL_PHYS_PCT: 'stat_1509134228',
  LOCAL_FIRE_FLAT: 'stat_709508406',
  LOCAL_COLD_FLAT: 'stat_1037193709',
  LOCAL_LIGHTNING_FLAT: 'stat_3336890334',
  LOCAL_CHAOS_FLAT: 'stat_2223678961',
  LOCAL_IAS: 'stat_210067635',
  LOCAL_CRIT_FLAT: 'stat_518292764',
  CRIT_PCT_1: 'stat_587431675',
  CRIT_PCT_2: 'stat_2375316951',
  LOCAL_ARMOUR_FLAT: 'stat_3484657501',
  LOCAL_ARMOUR_PCT: 'stat_1062208444',
  LOCAL_EVASION_FLAT: 'stat_53045048',
  LOCAL_EVASION_PCT: 'stat_124859000',
  LOCAL_ES_FLAT: 'stat_4052037485',
  LOCAL_ES_PCT: 'stat_4015621042',
  HYBRID_AR_EV_PCT: 'stat_2451402625',
  HYBRID_AR_ES_PCT: 'stat_3321629045',
  HYBRID_EV_ES_PCT: 'stat_1999113824',
  HYBRID_AR_EV_ES_PCT: 'stat_3523867985',
  WARD_FLAT_1: 'stat_774059442',
  WARD_FLAT_2: 'stat_3336230913',
  WARD_PCT_1: 'stat_830161081',
  WARD_PCT_2: 'stat_4273473110',
  SPELL_DMG: 'stat_2974417149',
  ELEM_DMG: 'stat_3141070085',
  FIRE_DMG: 'stat_3962278098',
  COLD_DMG: 'stat_3291658075',
  LIGHTNING_DMG: 'stat_2231156303',
  CHAOS_DMG: 'stat_736967255',
  CAST_SPEED: 'stat_2891184298',
  ATTACK_SPEED_GLOBAL: 'stat_681332047',
  GEM_SPELL: 'stat_124131830',
  GEM_LIGHTNING_SPELL: 'stat_1545858329',
  GEM_FIRE_SPELL: 'stat_591105508',
  GEM_COLD_SPELL: 'stat_2254480358',
  GEM_CHAOS_SPELL: 'stat_4226189338',
  GEM_PHYS_SPELL: 'stat_1600707273',
  GEM_ELEM: 'stat_2901213448',
  GEM_FIRE: 'stat_599749213',
  GEM_COLD: 'stat_1078455967',
  GEM_LIGHTNING: 'stat_1147690586',
  GEM_MELEE: 'stat_9187492',
  GEM_PROJ: 'stat_1202301673',
  GEM_MINION: 'stat_2162097452',
  GEM_ATTACK: 'stat_3035140377',
} as const;

const EXCLUSIVE_STAT_FAMILIES = new Map<string, string>([
  [STAT_IDS.GEM_SPELL, 'family:gem_spell_level'],
  [STAT_IDS.GEM_LIGHTNING_SPELL, 'family:gem_spell_level'],
  [STAT_IDS.GEM_FIRE_SPELL, 'family:gem_spell_level'],
  [STAT_IDS.GEM_COLD_SPELL, 'family:gem_spell_level'],
  [STAT_IDS.GEM_CHAOS_SPELL, 'family:gem_spell_level'],
  [STAT_IDS.GEM_PHYS_SPELL, 'family:gem_spell_level'],
  [STAT_IDS.GEM_ELEM, 'family:gem_elem_level'],
  [STAT_IDS.GEM_FIRE, 'family:gem_elem_level'],
  [STAT_IDS.GEM_COLD, 'family:gem_elem_level'],
  [STAT_IDS.GEM_LIGHTNING, 'family:gem_elem_level'],
]);

const PREFIX_HINT_STATS = new Set<string>([
  STAT_IDS.MAX_LIFE,
  STAT_IDS.MAX_MANA,
  STAT_IDS.MOVEMENT_SPEED,
  STAT_IDS.SPIRIT_GLOBAL,
  STAT_IDS.SPIRIT_LOCAL,
  STAT_IDS.SPIRIT_PCT_1,
  STAT_IDS.SPIRIT_PCT_2,
  STAT_IDS.ATTACK_PHYS,
  STAT_IDS.ATTACK_FIRE,
  STAT_IDS.ATTACK_COLD,
  STAT_IDS.ATTACK_LIGHTNING,
  STAT_IDS.ATTACK_CHAOS,
  STAT_IDS.LOCAL_PHYS_FLAT,
  STAT_IDS.LOCAL_PHYS_PCT,
  STAT_IDS.LOCAL_FIRE_FLAT,
  STAT_IDS.LOCAL_COLD_FLAT,
  STAT_IDS.LOCAL_LIGHTNING_FLAT,
  STAT_IDS.LOCAL_CHAOS_FLAT,
  STAT_IDS.LOCAL_ARMOUR_FLAT,
  STAT_IDS.LOCAL_ARMOUR_PCT,
  STAT_IDS.LOCAL_EVASION_FLAT,
  STAT_IDS.LOCAL_EVASION_PCT,
  STAT_IDS.LOCAL_ES_FLAT,
  STAT_IDS.LOCAL_ES_PCT,
  STAT_IDS.HYBRID_AR_EV_PCT,
  STAT_IDS.HYBRID_AR_ES_PCT,
  STAT_IDS.HYBRID_EV_ES_PCT,
  STAT_IDS.HYBRID_AR_EV_ES_PCT,
  STAT_IDS.WARD_FLAT_1,
  STAT_IDS.WARD_FLAT_2,
  STAT_IDS.WARD_PCT_1,
  STAT_IDS.WARD_PCT_2,
  STAT_IDS.SPELL_DMG,
  STAT_IDS.ELEM_DMG,
  STAT_IDS.FIRE_DMG,
  STAT_IDS.COLD_DMG,
  STAT_IDS.LIGHTNING_DMG,
  STAT_IDS.CHAOS_DMG,
]);

const SUFFIX_HINT_STATS = new Set<string>([
  STAT_IDS.FIRE_RES,
  STAT_IDS.COLD_RES,
  STAT_IDS.LIGHTNING_RES,
  STAT_IDS.ALL_ELE_RES,
  STAT_IDS.FIRE_COLD_RES,
  STAT_IDS.FIRE_LIGHTNING_RES,
  STAT_IDS.COLD_LIGHTNING_RES,
  STAT_IDS.CHAOS_RES,
  STAT_IDS.STR,
  STAT_IDS.DEX,
  STAT_IDS.INT,
  STAT_IDS.ALL_ATTR_1,
  STAT_IDS.ALL_ATTR_2,
  STAT_IDS.LOCAL_IAS,
  STAT_IDS.ATTACK_SPEED_GLOBAL,
  STAT_IDS.CAST_SPEED,
  STAT_IDS.LOCAL_CRIT_FLAT,
  STAT_IDS.CRIT_PCT_1,
  STAT_IDS.CRIT_PCT_2,
  STAT_IDS.RARITY,
  STAT_IDS.GEM_SPELL,
  STAT_IDS.GEM_LIGHTNING_SPELL,
  STAT_IDS.GEM_FIRE_SPELL,
  STAT_IDS.GEM_COLD_SPELL,
  STAT_IDS.GEM_CHAOS_SPELL,
  STAT_IDS.GEM_PHYS_SPELL,
  STAT_IDS.GEM_ELEM,
  STAT_IDS.GEM_FIRE,
  STAT_IDS.GEM_COLD,
  STAT_IDS.GEM_LIGHTNING,
  STAT_IDS.GEM_MELEE,
  STAT_IDS.GEM_PROJ,
  STAT_IDS.GEM_MINION,
  STAT_IDS.GEM_ATTACK,
]);

const SELECTABLE_SECTIONS = new Set<ParsedMod['section']>(['explicit', 'desecrated', 'crafted']);
const ALL_LOCAL_MOD_SECTIONS = new Set<ParsedMod['section']>([
  'explicit',
  'desecrated',
  'crafted',
  'fractured',
]);

const MAX_PREFIXES = 3;
const MAX_SUFFIXES = 3;
const MAX_TOTAL_AFFIXES = 6;
const RECOMBINATOR_STRONG_MOD_MIN = 2.5;
const ILVL_DIFF_WARN_THRESHOLD = 5;

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function round4(n: number): number {
  return Math.round((n + Number.EPSILON) * 10_000) / 10_000;
}

function isGearOrJewelleryCategory(category: string): boolean {
  return (
    category.startsWith('weapon.') ||
    category.startsWith('armour.') ||
    category.startsWith('accessory.')
  );
}

/**
 * Checks whether a single `ParsedItem` satisfies PoE2 Recombinator prerequisites
 * (Magic or Rare equipment/jewellery, non-Unique, non-Corrupted, non-Mirrored).
 */
export function isRecombinatorItemEligible(
  item: ParsedItem,
  locale: CoreLocale = DEFAULT_CORE_LOCALE,
): RecombinatorEligibilityResult {
  const isFr = locale === 'fr';
  if (item.isUnique || item.rarity === 'Unique') {
    return {
      eligible: false,
      reason: isFr
        ? 'Les objets Unique ne sont pas éligibles au Recombinateur.'
        : 'Unique items are not eligible for the Recombinator.',
    };
  }
  if (item.rarity !== 'Magic' && item.rarity !== 'Rare') {
    return {
      eligible: false,
      reason: isFr
        ? `Rareté "${item.rarity}" non éligible (Magic ou Rare uniquement).`
        : `Rarity "${item.rarity}" is not eligible (Magic or Rare only).`,
    };
  }
  if (item.states.corrupted || item.states.doubleCorrupted) {
    return {
      eligible: false,
      reason: isFr
        ? 'Les objets Corrupted ne peuvent pas être recombinés.'
        : 'Corrupted items cannot be recombined.',
    };
  }
  if (item.states.mirrored) {
    return {
      eligible: false,
      reason: isFr
        ? 'Les objets Mirrored ne peuvent pas être recombinés.'
        : 'Mirrored items cannot be recombined.',
    };
  }
  if (item.states.unidentified) {
    return {
      eligible: false,
      reason: isFr
        ? 'Identifiez l’objet avant de le recombiner.'
        : 'Identify the item before recombining it.',
    };
  }
  if (!isGearOrJewelleryCategory(item.category)) {
    return {
      eligible: false,
      reason: isFr
        ? `Catégorie "${item.category}" non supportée (équipements et bijoux uniquement).`
        : `Category "${item.category}" is not supported (gear and jewellery only).`,
    };
  }
  return { eligible: true };
}

function normalizeStatMatchToExplicit(match: StatMatch | null): StatMatch | null {
  if (!match) {
    return null;
  }
  if (match.statId.startsWith('explicit.') && match.category === 'explicit') {
    return match;
  }
  const bare = extractBaseStatId(match.statId);
  return {
    ...match,
    statId: `explicit.${bare}`,
    category: 'explicit',
  };
}

function normalizeModForRecombinator(mod: ParsedMod): ParsedMod {
  const normalizedMatch = normalizeStatMatchToExplicit(mod.statMatch);
  const cloned: ParsedMod = {
    ...mod,
    section: 'explicit',
    tags: [...mod.tags],
    statMatch: normalizedMatch,
  };
  return cloned;
}

function inferModAffixType(mods: readonly ParsedMod[]): AffixType | 'unknown' {
  for (const mod of mods) {
    if (mod.affixType) {
      return mod.affixType;
    }
  }
  for (const mod of mods) {
    const bare = mod.statMatch?.baseStatId.split('|')[0];
    if (!bare) continue;
    if (PREFIX_HINT_STATS.has(bare)) return 'prefix';
    if (SUFFIX_HINT_STATS.has(bare)) return 'suffix';
  }
  return 'unknown';
}

function buildGroupConflictKey(mods: readonly ParsedMod[]): {
  canonicalStatId: string | null;
  conflictKey: string;
} {
  const canonicalIds: string[] = [];
  for (const mod of mods) {
    if (mod.statMatch) {
      const bare = extractBaseStatId(mod.statMatch.statId);
      if (bare && !canonicalIds.includes(bare)) {
        canonicalIds.push(bare);
      }
    }
  }

  if (canonicalIds.length === 0) {
    const fallbackText = mods
      .map((m) => m.rawText)
      .join(' | ')
      .toLowerCase()
      .replace(/[\d.+\-()%]+/g, '#')
      .replace(/\s+/g, ' ')
      .trim();
    return {
      canonicalStatId: null,
      conflictKey: `text:${fallbackText}`,
    };
  }

  const sorted = [...canonicalIds].sort();
  if (sorted.length === 1) {
    const only = sorted[0]!;
    const bareOnly = only.split('|')[0] ?? only;
    const exclusiveFamily = EXCLUSIVE_STAT_FAMILIES.get(bareOnly);
    return {
      canonicalStatId: `explicit.${only}`,
      conflictKey: exclusiveFamily ?? `stat:${only}`,
    };
  }

  return {
    canonicalStatId: `explicit.${canonicalIds[0]!}`,
    conflictKey: `stat:${sorted.join('+')}`,
  };
}

function formatPoolTierLabel(
  affixType: AffixType | 'unknown',
  tier: ModTierInfo | undefined,
  section: ParsedMod['section'],
): string {
  const sideChar = affixType === 'prefix' ? 'P' : affixType === 'suffix' ? 'S' : '?';
  const core = tier ? `${sideChar}${tier.current}` : sideChar;
  if (section === 'desecrated') {
    return `Des ${core}`;
  }
  if (section === 'crafted') {
    return tier ? core : 'Craft';
  }
  return core;
}

function extractFracturedMods(
  item: ParsedItem,
  source: RecombinatorSource,
): RecombinatorFracturedMod[] {
  const byGroup = new Map<number, ParsedMod[]>();
  for (const mod of item.mods) {
    if (mod.section !== 'fractured') {
      continue;
    }
    const list = byGroup.get(mod.affixGroupId) ?? [];
    list.push(mod);
    byGroup.set(mod.affixGroupId, list);
  }

  const out: RecombinatorFracturedMod[] = [];
  for (const [groupId, mods] of byGroup.entries()) {
    const affixType = inferModAffixType(mods);
    const { canonicalStatId, conflictKey } = buildGroupConflictKey(mods);
    out.push({
      id: `${source}:frac:${groupId}`,
      source,
      affixGroupId: groupId,
      affixType,
      rawText: mods.map((m) => m.rawText).join(' / '),
      statId: canonicalStatId,
      conflictKey,
      note: 'Stays with its base if kept',
      mods: mods.map((m) => normalizeModForRecombinator(m)),
    });
  }
  return out;
}

function getArmourDefenceProfile(item: ParsedItem, locale: CoreLocale): string {
  const isFr = locale === 'fr';
  const parts: string[] = [];
  if ((item.properties.armour ?? 0) > 0) parts.push(isFr ? 'Armure' : 'Armour');
  if ((item.properties.evasionRating ?? 0) > 0) parts.push(isFr ? 'Évasion' : 'Evasion');
  if ((item.properties.energyShield ?? 0) > 0) parts.push('ES');
  if ((item.properties.ward ?? 0) > 0) parts.push('Ward');
  return parts.join('/');
}

/**
 * Checks whether two `ParsedItem` instances can be combined in the PoE2 Recombinator,
 * detects fractured base mods, iLvl gap warnings, and baseType parity.
 */
export function checkRecombinatorCompatibility(
  itemA: ParsedItem,
  itemB: ParsedItem,
  tradeItems?: TradeItemCategory[],
  locale: CoreLocale = DEFAULT_CORE_LOCALE,
): RecombinatorCompatibility {
  const isFr = locale === 'fr';
  const baseTypeA = resolveExactBaseType(itemA, tradeItems);
  const baseTypeB = resolveExactBaseType(itemB, tradeItems);
  const sameBaseType = baseTypeA.trim().toLowerCase() === baseTypeB.trim().toLowerCase();
  const fracturedModsA = extractFracturedMods(itemA, 'A');
  const fracturedModsB = extractFracturedMods(itemB, 'B');

  const baseResult: RecombinatorCompatibility = {
    compatible: false,
    itemCategory: itemA.category,
    sameBaseType,
    baseTypeA,
    baseTypeB,
    fracturedModsA,
    fracturedModsB,
    warnings: [],
  };
  if (itemA.itemLevel !== undefined) baseResult.ilvlA = itemA.itemLevel;
  if (itemB.itemLevel !== undefined) baseResult.ilvlB = itemB.itemLevel;
  if (itemA.itemLevel !== undefined && itemB.itemLevel !== undefined) {
    baseResult.ilvlDiff = Math.abs(itemA.itemLevel - itemB.itemLevel);
  }

  const eligA = isRecombinatorItemEligible(itemA, locale);
  if (!eligA.eligible) {
    return {
      ...baseResult,
      compatible: false,
      reason: isFr ? `Item A non éligible : ${eligA.reason}` : `Item A ineligible: ${eligA.reason}`,
    };
  }

  const eligB = isRecombinatorItemEligible(itemB, locale);
  if (!eligB.eligible) {
    return {
      ...baseResult,
      compatible: false,
      reason: isFr ? `Item B non éligible : ${eligB.reason}` : `Item B ineligible: ${eligB.reason}`,
    };
  }

  if (itemA.category !== itemB.category) {
    return {
      ...baseResult,
      compatible: false,
      reason: isFr
        ? `Catégories incompatibles (${itemA.category} vs ${itemB.category}).`
        : `Incompatible categories (${itemA.category} vs ${itemB.category}).`,
    };
  }

  const warnings: string[] = [];
  const reqLvlA = itemA.requirements.level;
  const reqLvlB = itemB.requirements.level;
  const reqLvlDiff =
    reqLvlA !== undefined && reqLvlB !== undefined ? Math.abs(reqLvlA - reqLvlB) : 0;
  const hasNotableIlvlGap =
    baseResult.ilvlDiff !== undefined && baseResult.ilvlDiff >= ILVL_DIFF_WARN_THRESHOLD;
  const hasNotableLevelGap = hasNotableIlvlGap || reqLvlDiff >= ILVL_DIFF_WARN_THRESHOLD;

  if (hasNotableIlvlGap) {
    const avgIlvl = Math.floor((itemA.itemLevel! + itemB.itemLevel!) / 2);
    warnings.push(
      isFr
        ? `Écart d'iLvl entre les bases (${itemA.itemLevel} vs ${itemB.itemLevel} -> iLvl moyen ~${avgIlvl})`
        : `iLvl gap between bases (${itemA.itemLevel} vs ${itemB.itemLevel} -> avg iLvl ~${avgIlvl})`,
    );
  }
  if (fracturedModsA.length > 0 || fracturedModsB.length > 0) {
    warnings.push(
      isFr
        ? 'Base fracturée : le mod fracturé suit uniquement sa base si conservée'
        : 'Fractured base: fractured mod stays only with its own base if kept',
    );
  }
  if (!sameBaseType) {
    const gapNote = hasNotableLevelGap
      ? isFr
        ? ' — mélanger une base inférieure réduit les chances de conserver la meilleure base'
        : ' — mixing a lower base reduces odds of keeping the better base'
      : '';
    warnings.push(
      isFr
        ? `Bases différentes (${baseTypeA} vs ${baseTypeB}) : conservation non garantie (PoE2 tend à favoriser la base de plus bas niveau ; implicite et stats de base non garantis${gapNote}).`
        : `Different bases (${baseTypeA} vs ${baseTypeB}): base choice not guaranteed (PoE2 favors lower-level bases; implicit and base stats may change${gapNote}).`,
    );
  }

  if (itemA.category.startsWith('armour.') && itemA.category !== 'armour.quiver') {
    const defA = getArmourDefenceProfile(itemA, locale);
    const defB = getArmourDefenceProfile(itemB, locale);
    if (defA && defB && defA !== defB) {
      warnings.push(
        isFr
          ? `Types de défense différents (${defA} vs ${defB}) : vérifiez la compatibilité des mods de défense locaux avec la base conservée.`
          : `Different defence types (${defA} vs ${defB}): verify local defence mod compatibility with the kept base.`,
      );
    }
  }

  return {
    ...baseResult,
    compatible: true,
    warnings,
  };
}

/**
 * Extracts selectable affix pools for one item (`'A'` or `'B'`), excluding implicits,
 * enchants, runes, unrevealed desecrated mods, and fractured mods.
 */
export function extractSelectablePoolMods(
  item: ParsedItem,
  source: RecombinatorSource,
  metaWeights: MetaWeights = DEFAULT_META_WEIGHTS,
): RecombinatorPoolMod[] {
  const categoryTagWeights = metaWeights.slotTagWeights[item.category] ?? {};
  const byGroup = new Map<number, ParsedMod[]>();

  for (const mod of item.mods) {
    if (!SELECTABLE_SECTIONS.has(mod.section)) {
      continue;
    }
    if (mod.unrevealed) {
      continue;
    }
    const list = byGroup.get(mod.affixGroupId) ?? [];
    list.push(mod);
    byGroup.set(mod.affixGroupId, list);
  }

  const pool: RecombinatorPoolMod[] = [];
  for (const [groupId, groupMods] of byGroup.entries()) {
    const normalizedMods = groupMods.map((m) => normalizeModForRecombinator(m));
    const affixType = inferModAffixType(groupMods);
    const { canonicalStatId, conflictKey } = buildGroupConflictKey(normalizedMods);
    const primaryRaw = groupMods[0]!;
    const tier = groupMods.find((m) => m.tier !== undefined)?.tier;

    let bestScore = Number.NEGATIVE_INFINITY;
    let bestExplanation: ModScoreExplanation | null = null;
    for (const normMod of normalizedMods) {
      const scored = scoreMod(
        normMod,
        categoryTagWeights,
        metaWeights.statOverrides,
        item.itemLevel,
        item.category,
      );
      if (scored.score > bestScore) {
        bestScore = scored.score;
        bestExplanation = scored.explanation;
      }
    }

    const entry: RecombinatorPoolMod = {
      poolId: `${source}:${groupId}`,
      source,
      affixGroupId: groupId,
      affixType,
      section: primaryRaw.section,
      rawText: groupMods.map((m) => m.rawText).join(' / '),
      tierLabel: formatPoolTierLabel(affixType, tier, primaryRaw.section),
      canonicalStatId,
      conflictKey,
      baseScore: Number.isFinite(bestScore) ? round4(bestScore) : 0,
      scoreExplanation: bestExplanation,
      mods: normalizedMods,
    };
    if (tier !== undefined) {
      entry.tier = tier;
    }
    pool.push(entry);
  }

  return pool;
}

/**
 * Extracts both selectable mod pools and fractured base notes for items A and B.
 */
export function extractRecombinatorModPools(
  itemA: ParsedItem,
  itemB: ParsedItem,
  metaWeights: MetaWeights = DEFAULT_META_WEIGHTS,
): RecombinatorModPools {
  return {
    poolA: extractSelectablePoolMods(itemA, 'A', metaWeights),
    poolB: extractSelectablePoolMods(itemB, 'B', metaWeights),
    fracturedA: extractFracturedMods(itemA, 'A'),
    fracturedB: extractFracturedMods(itemB, 'B'),
  };
}

function resolvePoolSelection(
  inputs: readonly (RecombinatorPoolMod | ParsedMod | string)[],
  pool: readonly RecombinatorPoolMod[],
): RecombinatorPoolMod[] {
  const byPoolId = new Map(pool.map((p) => [p.poolId, p]));
  const byModId = new Map<string, RecombinatorPoolMod>();
  for (const p of pool) {
    for (const m of p.mods) {
      byModId.set(m.id, p);
    }
  }

  const resolved: RecombinatorPoolMod[] = [];
  const seenPoolIds = new Set<string>();

  for (const item of inputs) {
    let match: RecombinatorPoolMod | undefined;
    if (typeof item === 'string') {
      match = byPoolId.get(item) ?? byModId.get(item);
    } else if ('poolId' in item) {
      match = byPoolId.get(item.poolId) ?? item;
    } else {
      match = byModId.get(item.id);
    }
    if (match && !seenPoolIds.has(match.poolId)) {
      seenPoolIds.add(match.poolId);
      resolved.push(match);
    }
  }

  return resolved;
}

function cloneItemProperties(props: ItemProperties): ItemProperties {
  const cloned: ItemProperties = {
    ...props,
    elementalDamages: props.elementalDamages.map((r) => ({ ...r })),
  };
  if (props.physicalDamage) cloned.physicalDamage = { ...props.physicalDamage };
  if (props.chaosDamage) cloned.chaosDamage = { ...props.chaosDamage };
  if (props.inherentEffects) cloned.inherentEffects = [...props.inherentEffects];
  return cloned;
}

function sumLocalStatValue(
  mods: readonly ParsedMod[],
  targetBaseIds: ReadonlySet<string>,
  sections: ReadonlySet<ParsedMod['section']>,
): number {
  let sum = 0;
  for (const mod of mods) {
    if (!sections.has(mod.section) || !mod.statMatch || mod.statMatch.values.length === 0) {
      continue;
    }
    const bare = mod.statMatch.baseStatId.split('|')[0] ?? mod.statMatch.baseStatId;
    if (targetBaseIds.has(bare)) {
      sum += mod.statMatch.values[0]!.value;
    }
  }
  return sum;
}

function collectLocalDamageRanges(
  mods: readonly ParsedMod[],
  targetBaseId: string,
  sections: ReadonlySet<ParsedMod['section']>,
): DamageRange[] {
  const ranges: DamageRange[] = [];
  for (const mod of mods) {
    if (!sections.has(mod.section) || !mod.statMatch || mod.statMatch.values.length < 2) {
      continue;
    }
    const bare = mod.statMatch.baseStatId.split('|')[0] ?? mod.statMatch.baseStatId;
    if (bare === targetBaseId) {
      ranges.push({
        min: mod.statMatch.values[0]!.value,
        max: mod.statMatch.values[1]!.value,
      });
    }
  }
  return ranges;
}

function recalculateSimulatedProperties(
  baseTemplate: ParsedItem,
  selectedMods: readonly ParsedMod[],
): ItemProperties {
  const props = cloneItemProperties(baseTemplate.properties);
  const existingMods = baseTemplate.mods;
  const qualityFactor = 1 + (props.quality || 0) / 100;
  const isWeapon = baseTemplate.category.startsWith('weapon.');
  const isArmour =
    baseTemplate.category.startsWith('armour.') && baseTemplate.category !== 'armour.quiver';

  if (isWeapon) {
    if (props.physicalDamage) {
      const oldPhysPct = sumLocalStatValue(
        existingMods,
        new Set([STAT_IDS.LOCAL_PHYS_PCT]),
        ALL_LOCAL_MOD_SECTIONS,
      );
      const oldPhysRanges = collectLocalDamageRanges(
        existingMods,
        STAT_IDS.LOCAL_PHYS_FLAT,
        ALL_LOCAL_MOD_SECTIONS,
      );
      const oldFlatMin = oldPhysRanges.reduce((s, r) => s + r.min, 0);
      const oldFlatMax = oldPhysRanges.reduce((s, r) => s + r.max, 0);

      const oldDivisor = Math.max(0.01, qualityFactor * (1 + oldPhysPct / 100));
      const basePhysMin = Math.max(1, props.physicalDamage.min / oldDivisor - oldFlatMin);
      const basePhysMax = Math.max(basePhysMin, props.physicalDamage.max / oldDivisor - oldFlatMax);

      const newPhysPct = sumLocalStatValue(
        selectedMods,
        new Set([STAT_IDS.LOCAL_PHYS_PCT]),
        ALL_LOCAL_MOD_SECTIONS,
      );
      const newPhysRanges = collectLocalDamageRanges(
        selectedMods,
        STAT_IDS.LOCAL_PHYS_FLAT,
        ALL_LOCAL_MOD_SECTIONS,
      );
      const newFlatMin = newPhysRanges.reduce((s, r) => s + r.min, 0);
      const newFlatMax = newPhysRanges.reduce((s, r) => s + r.max, 0);
      const newMult = qualityFactor * (1 + newPhysPct / 100);

      props.physicalDamage = {
        min: Math.round((basePhysMin + newFlatMin) * newMult),
        max: Math.round((basePhysMax + newFlatMax) * newMult),
      };
    }

    const oldEleRanges = [
      ...collectLocalDamageRanges(existingMods, STAT_IDS.LOCAL_FIRE_FLAT, ALL_LOCAL_MOD_SECTIONS),
      ...collectLocalDamageRanges(existingMods, STAT_IDS.LOCAL_COLD_FLAT, ALL_LOCAL_MOD_SECTIONS),
      ...collectLocalDamageRanges(
        existingMods,
        STAT_IDS.LOCAL_LIGHTNING_FLAT,
        ALL_LOCAL_MOD_SECTIONS,
      ),
      ...collectLocalDamageRanges(existingMods, STAT_IDS.ATTACK_FIRE, ALL_LOCAL_MOD_SECTIONS),
      ...collectLocalDamageRanges(existingMods, STAT_IDS.ATTACK_COLD, ALL_LOCAL_MOD_SECTIONS),
      ...collectLocalDamageRanges(existingMods, STAT_IDS.ATTACK_LIGHTNING, ALL_LOCAL_MOD_SECTIONS),
    ];
    const oldEleSumMin = oldEleRanges.reduce((s, r) => s + r.min, 0);
    const oldEleSumMax = oldEleRanges.reduce((s, r) => s + r.max, 0);
    const displayedEleMin = props.elementalDamages.reduce((s, r) => s + r.min, 0);
    const displayedEleMax = props.elementalDamages.reduce((s, r) => s + r.max, 0);
    const inherentEleMin = Math.max(0, displayedEleMin - oldEleSumMin);
    const inherentEleMax = Math.max(0, displayedEleMax - oldEleSumMax);

    const newEleRanges = [
      ...collectLocalDamageRanges(selectedMods, STAT_IDS.LOCAL_FIRE_FLAT, ALL_LOCAL_MOD_SECTIONS),
      ...collectLocalDamageRanges(selectedMods, STAT_IDS.LOCAL_COLD_FLAT, ALL_LOCAL_MOD_SECTIONS),
      ...collectLocalDamageRanges(
        selectedMods,
        STAT_IDS.LOCAL_LIGHTNING_FLAT,
        ALL_LOCAL_MOD_SECTIONS,
      ),
      ...collectLocalDamageRanges(selectedMods, STAT_IDS.ATTACK_FIRE, ALL_LOCAL_MOD_SECTIONS),
      ...collectLocalDamageRanges(selectedMods, STAT_IDS.ATTACK_COLD, ALL_LOCAL_MOD_SECTIONS),
      ...collectLocalDamageRanges(selectedMods, STAT_IDS.ATTACK_LIGHTNING, ALL_LOCAL_MOD_SECTIONS),
    ];
    props.elementalDamages = [
      ...(inherentEleMax > 0 ? [{ min: inherentEleMin, max: inherentEleMax }] : []),
      ...newEleRanges,
    ];

    const newChaosRanges = collectLocalDamageRanges(
      selectedMods,
      STAT_IDS.LOCAL_CHAOS_FLAT,
      ALL_LOCAL_MOD_SECTIONS,
    );
    if (newChaosRanges.length > 0) {
      props.chaosDamage = {
        min: newChaosRanges.reduce((s, r) => s + r.min, 0),
        max: newChaosRanges.reduce((s, r) => s + r.max, 0),
      };
    } else {
      delete props.chaosDamage;
    }

    if (props.attacksPerSecond !== undefined && props.attacksPerSecond > 0) {
      const oldIas = sumLocalStatValue(
        existingMods,
        new Set([STAT_IDS.LOCAL_IAS]),
        ALL_LOCAL_MOD_SECTIONS,
      );
      const baseAps = props.attacksPerSecond / Math.max(0.01, 1 + oldIas / 100);
      const newIas = sumLocalStatValue(
        selectedMods,
        new Set([STAT_IDS.LOCAL_IAS]),
        ALL_LOCAL_MOD_SECTIONS,
      );
      props.attacksPerSecond = round2(baseAps * (1 + newIas / 100));
    }

    if (props.criticalStrikeChance !== undefined) {
      const oldCrit = sumLocalStatValue(
        existingMods,
        new Set([STAT_IDS.LOCAL_CRIT_FLAT]),
        ALL_LOCAL_MOD_SECTIONS,
      );
      const baseCrit = Math.max(0, props.criticalStrikeChance - oldCrit);
      const newCrit = sumLocalStatValue(
        selectedMods,
        new Set([STAT_IDS.LOCAL_CRIT_FLAT]),
        ALL_LOCAL_MOD_SECTIONS,
      );
      props.criticalStrikeChance = round2(baseCrit + newCrit);
    }
  }

  if (isArmour) {
    const recomputeDefence = (
      currentVal: number | undefined,
      flatStatIds: ReadonlySet<string>,
      pctStatIds: ReadonlySet<string>,
    ): number | undefined => {
      if (currentVal === undefined) {
        const newFlatOnly = sumLocalStatValue(selectedMods, flatStatIds, ALL_LOCAL_MOD_SECTIONS);
        return newFlatOnly > 0 ? Math.round(newFlatOnly * qualityFactor) : undefined;
      }
      const oldFlat = sumLocalStatValue(existingMods, flatStatIds, ALL_LOCAL_MOD_SECTIONS);
      const oldPct = sumLocalStatValue(existingMods, pctStatIds, ALL_LOCAL_MOD_SECTIONS);
      const baseVal = Math.max(
        0,
        currentVal / Math.max(0.01, qualityFactor * (1 + oldPct / 100)) - oldFlat,
      );
      const newFlat = sumLocalStatValue(selectedMods, flatStatIds, ALL_LOCAL_MOD_SECTIONS);
      const newPct = sumLocalStatValue(selectedMods, pctStatIds, ALL_LOCAL_MOD_SECTIONS);
      return Math.round((baseVal + newFlat) * (1 + newPct / 100) * qualityFactor);
    };

    const nextAr = recomputeDefence(
      props.armour,
      new Set([STAT_IDS.LOCAL_ARMOUR_FLAT]),
      new Set([
        STAT_IDS.LOCAL_ARMOUR_PCT,
        STAT_IDS.HYBRID_AR_EV_PCT,
        STAT_IDS.HYBRID_AR_ES_PCT,
        STAT_IDS.HYBRID_AR_EV_ES_PCT,
      ]),
    );
    if (nextAr !== undefined) props.armour = nextAr;

    const nextEv = recomputeDefence(
      props.evasionRating,
      new Set([STAT_IDS.LOCAL_EVASION_FLAT]),
      new Set([
        STAT_IDS.LOCAL_EVASION_PCT,
        STAT_IDS.HYBRID_AR_EV_PCT,
        STAT_IDS.HYBRID_EV_ES_PCT,
        STAT_IDS.HYBRID_AR_EV_ES_PCT,
      ]),
    );
    if (nextEv !== undefined) props.evasionRating = nextEv;

    const nextEs = recomputeDefence(
      props.energyShield,
      new Set([STAT_IDS.LOCAL_ES_FLAT]),
      new Set([
        STAT_IDS.LOCAL_ES_PCT,
        STAT_IDS.HYBRID_AR_ES_PCT,
        STAT_IDS.HYBRID_EV_ES_PCT,
        STAT_IDS.HYBRID_AR_EV_ES_PCT,
      ]),
    );
    if (nextEs !== undefined) props.energyShield = nextEs;

    const nextWard = recomputeDefence(
      props.ward,
      new Set([STAT_IDS.WARD_FLAT_1, STAT_IDS.WARD_FLAT_2]),
      new Set([STAT_IDS.WARD_PCT_1, STAT_IDS.WARD_PCT_2]),
    );
    if (nextWard !== undefined) props.ward = nextWard;
  }

  const spiritIds = new Set([STAT_IDS.SPIRIT_GLOBAL, STAT_IDS.SPIRIT_LOCAL]);
  const oldSpirit = sumLocalStatValue(existingMods, spiritIds, ALL_LOCAL_MOD_SECTIONS);
  const baseSpirit = Math.max(0, (props.spirit ?? 0) - oldSpirit);
  const newSpirit = sumLocalStatValue(selectedMods, spiritIds, ALL_LOCAL_MOD_SECTIONS);
  if (baseSpirit + newSpirit > 0) {
    props.spirit = Math.round(baseSpirit + newSpirit);
  } else {
    delete props.spirit;
  }

  return props;
}

function buildSimulatedRareItem(
  itemA: ParsedItem,
  itemB: ParsedItem,
  selectedPoolMods: readonly RecombinatorPoolMod[],
  statMatcher: StatMatcher,
): ParsedItem {
  const ilvlA = itemA.itemLevel;
  const ilvlB = itemB.itemLevel;
  const chosenBase =
    ilvlB !== undefined && (ilvlA === undefined || ilvlB > ilvlA) ? itemB : itemA;

  const cleanTypeLine = resolveExactBaseType(chosenBase);
  const simulatedIlvl =
    ilvlA !== undefined && ilvlB !== undefined
      ? Math.floor((ilvlA + ilvlB) / 2)
      : (ilvlA ?? ilvlB);

  const simulatedMods: ParsedMod[] = [];
  let nextGroupId = 1;

  for (const poolMod of selectedPoolMods) {
    const groupId = nextGroupId++;
    for (let lineIdx = 0; lineIdx < poolMod.mods.length; lineIdx++) {
      const srcMod = poolMod.mods[lineIdx]!;
      let statMatch = normalizeStatMatchToExplicit(srcMod.statMatch);
      if (!statMatch && srcMod.rawText.trim()) {
        const fuzzy = statMatcher.matchTextFuzzy(srcMod.rawText, {
          sectionCategory: 'explicit',
          itemCategory: chosenBase.category,
        });
        statMatch = normalizeStatMatchToExplicit(fuzzy);
      }

      const cloned: ParsedMod = {
        id: `mod:recomb:${groupId}:${lineIdx}`,
        affixGroupId: groupId,
        section: 'explicit',
        tags: [...srcMod.tags],
        rawText: srcMod.rawText,
        statMatch,
        unmet: false,
      };
      if (poolMod.affixType === 'prefix' || poolMod.affixType === 'suffix') {
        cloned.affixType = poolMod.affixType;
      } else if (srcMod.affixType !== undefined) {
        cloned.affixType = srcMod.affixType;
      }
      if (srcMod.modifierName !== undefined) cloned.modifierName = srcMod.modifierName;
      if (srcMod.tier !== undefined) cloned.tier = { ...srcMod.tier };
      if (srcMod.roll !== undefined) cloned.roll = { ...srcMod.roll };
      simulatedMods.push(cloned);
    }
  }

  let prefixCount = 0;
  let suffixCount = 0;
  let unknownCount = 0;
  for (const pm of selectedPoolMods) {
    if (pm.affixType === 'prefix') prefixCount++;
    else if (pm.affixType === 'suffix') suffixCount++;
    else unknownCount++;
  }

  const totalAffixes = selectedPoolMods.length;
  const affixCounts: AffixCounts = {
    prefixes: prefixCount,
    suffixes: suffixCount,
    maxPrefixes: MAX_PREFIXES,
    maxSuffixes: MAX_SUFFIXES,
    emptyPrefixes: Math.max(0, MAX_PREFIXES - prefixCount),
    emptySuffixes: Math.max(0, MAX_SUFFIXES - suffixCount),
    totalAffixes,
    emptyAffixes: Math.max(0, MAX_TOTAL_AFFIXES - totalAffixes),
    estimated: unknownCount > 0,
  };

  const cleanStates = {
    corrupted: false,
    doubleCorrupted: false,
    mirrored: false,
    sanctified: false,
    unidentified: false,
    fractured: false,
    desecrated: false,
  };

  const properties = recalculateSimulatedProperties(chosenBase, simulatedMods);
  const normalizedProperties = computeNormalizedProperties(properties, cleanStates);

  const simulatedItem: ParsedItem = {
    rawText: '',
    hasAdvancedDecorators: true,
    itemClass: chosenBase.itemClass,
    category: chosenBase.category,
    rarity: 'Rare',
    isUnique: false,
    name: 'Recombinator Simulation',
    typeLine: cleanTypeLine,
    requirements: { ...chosenBase.requirements },
    states: cleanStates,
    properties,
    normalizedProperties,
    mods: simulatedMods,
    affixCounts,
    unparsedLines: [],
  };
  if (simulatedIlvl !== undefined) {
    simulatedItem.itemLevel = simulatedIlvl;
  }

  return simulatedItem;
}

function appendFracturedWarnings(
  warnings: string[],
  label: 'A' | 'B',
  fracturedMods: readonly RecombinatorFracturedMod[],
  selectedPrefixCount: number,
  selectedSuffixCount: number,
  selectedConflictKeys: ReadonlySet<string>,
  locale: CoreLocale = DEFAULT_CORE_LOCALE,
): void {
  if (fracturedMods.length === 0) {
    return;
  }
  const isFr = locale === 'fr';
  const fracPrefixes = fracturedMods.filter((m) => m.affixType === 'prefix').length;
  const fracSuffixes = fracturedMods.filter((m) => m.affixType === 'suffix').length;

  if (fracPrefixes > 0 && selectedPrefixCount + fracPrefixes > MAX_PREFIXES) {
    warnings.push(
      isFr
        ? `Base ${label} fracturée : le mod fracturé consomme ${fracPrefixes} slot Préfixe (${selectedPrefixCount + fracPrefixes}/${MAX_PREFIXES} si conservée)`
        : `Base ${label} fractured: fractured mod takes ${fracPrefixes} Prefix slot (${selectedPrefixCount + fracPrefixes}/${MAX_PREFIXES} if kept)`,
    );
  }
  if (fracSuffixes > 0 && selectedSuffixCount + fracSuffixes > MAX_SUFFIXES) {
    warnings.push(
      isFr
        ? `Base ${label} fracturée : le mod fracturé consomme ${fracSuffixes} slot Suffixe (${selectedSuffixCount + fracSuffixes}/${MAX_SUFFIXES} si conservée)`
        : `Base ${label} fractured: fractured mod takes ${fracSuffixes} Suffix slot (${selectedSuffixCount + fracSuffixes}/${MAX_SUFFIXES} if kept)`,
    );
  }
  for (const frac of fracturedMods) {
    if (selectedConflictKeys.has(frac.conflictKey)) {
      warnings.push(
        isFr
          ? `Conflit potentiel avec le mod fracturé de la base ${label} (${frac.rawText}) si cette base est conservée`
          : `Potential conflict with fractured mod on base ${label} (${frac.rawText}) if kept`,
      );
    }
  }
}

/**
 * Validates PoE2 Recombinator rules (`>= 1` mod from A, `>= 1` mod from B, max `3P`/`3S`,
 * zero `statId`/family conflict), builds a normalized Rare `simulatedItem` (never `desecrated.stat_*`),
 * recalculates mechanical properties (`pDPS`, `eDPS`, `DPS`, Life, Res, Defences),
 * and scores the combination with `scoreMod` + `computeItemSynergies` (Jalon 7).
 */
export function evaluateRecombinatorCombo(
  itemA: ParsedItem,
  itemB: ParsedItem,
  selectedFromA: readonly (RecombinatorPoolMod | ParsedMod | string)[],
  selectedFromB: readonly (RecombinatorPoolMod | ParsedMod | string)[],
  statMatcher: StatMatcher,
  metaWeights: MetaWeights = DEFAULT_META_WEIGHTS,
  locale: CoreLocale = DEFAULT_CORE_LOCALE,
): RecombinatorComboEvaluation {
  const isFr = locale === 'fr';
  const compat = checkRecombinatorCompatibility(itemA, itemB, undefined, locale);
  const pools = extractRecombinatorModPools(itemA, itemB, metaWeights);
  const selectedA = resolvePoolSelection(selectedFromA, pools.poolA);
  const selectedB = resolvePoolSelection(selectedFromB, pools.poolB);
  const allSelected = [...selectedA, ...selectedB];

  const validationErrors: string[] = [];
  if (!compat.compatible) {
    validationErrors.push(
      compat.reason ??
        (isFr
          ? 'Objets incompatibles pour le Recombinateur.'
          : 'Items are incompatible for the Recombinator.'),
    );
  }
  if (selectedA.length < 1) {
    validationErrors.push(
      isFr ? "Sélectionnez au moins 1 mod de l'objet A." : 'Select at least 1 mod from item A.',
    );
  }
  if (selectedB.length < 1) {
    validationErrors.push(
      isFr ? "Sélectionnez au moins 1 mod de l'objet B." : 'Select at least 1 mod from item B.',
    );
  }

  let prefixCount = 0;
  let suffixCount = 0;
  let unknownSideCount = 0;
  const seenConflictKeys = new Map<string, RecombinatorPoolMod>();

  for (const pm of allSelected) {
    if (pm.affixType === 'prefix') prefixCount++;
    else if (pm.affixType === 'suffix') suffixCount++;
    else unknownSideCount++;

    const prev = seenConflictKeys.get(pm.conflictKey);
    if (prev) {
      validationErrors.push(
        isFr
          ? `Doublon / conflit interdit entre [${prev.source}] ${prev.rawText} et [${pm.source}] ${pm.rawText}.`
          : `Duplicate / conflicting mod between [${prev.source}] ${prev.rawText} and [${pm.source}] ${pm.rawText}.`,
      );
    } else {
      seenConflictKeys.set(pm.conflictKey, pm);
    }
  }

  if (prefixCount > MAX_PREFIXES) {
    validationErrors.push(
      isFr
        ? `Trop de Préfixes sélectionnés (${prefixCount}/${MAX_PREFIXES} max).`
        : `Too many Prefixes selected (${prefixCount}/${MAX_PREFIXES} max).`,
    );
  }
  if (suffixCount > MAX_SUFFIXES) {
    validationErrors.push(
      isFr
        ? `Trop de Suffixes sélectionnés (${suffixCount}/${MAX_SUFFIXES} max).`
        : `Too many Suffixes selected (${suffixCount}/${MAX_SUFFIXES} max).`,
    );
  }
  if (allSelected.length > MAX_TOTAL_AFFIXES) {
    validationErrors.push(
      isFr
        ? `Trop d'affixes sélectionnés (${allSelected.length}/${MAX_TOTAL_AFFIXES} max).`
        : `Too many affixes selected (${allSelected.length}/${MAX_TOTAL_AFFIXES} max).`,
    );
  }

  const warnings = [...compat.warnings];
  const selectedConflictSet = new Set(seenConflictKeys.keys());
  appendFracturedWarnings(
    warnings,
    'A',
    pools.fracturedA,
    prefixCount,
    suffixCount,
    selectedConflictSet,
    locale,
  );
  appendFracturedWarnings(
    warnings,
    'B',
    pools.fracturedB,
    prefixCount,
    suffixCount,
    selectedConflictSet,
    locale,
  );

  if (validationErrors.length > 0) {
    return {
      valid: false,
      validationErrors,
      warnings,
      selectedA,
      selectedB,
      prefixCount,
      suffixCount,
      unknownSideCount,
      totalSelectedCount: allSelected.length,
      baseScoreSum: 0,
      synergySum: 0,
      totalScore: 0,
      dominantArchetype: null,
      synergiesDetected: [],
      conflictsDetected: [],
      modSynergiesByPoolId: {},
      simulatedItem: null,
      simulatedRanking: null,
      aggregatedStats: null,
    };
  }

  const simulatedItem = buildSimulatedRareItem(itemA, itemB, allSelected, statMatcher);
  const aggregatedStats = computeAggregatedStats(simulatedItem);
  const categoryTagWeights = metaWeights.slotTagWeights[simulatedItem.category] ?? {};

  // Map simulated affixGroupId (1..N) back to poolMod
  const groupToPoolMod = new Map<number, RecombinatorPoolMod>();
  for (let i = 0; i < allSelected.length; i++) {
    groupToPoolMod.set(i + 1, allSelected[i]!);
  }

  const baseScoredMods: Array<{ mod: ParsedMod; score: number }> = [];
  const groupBestScore = new Map<number, number>();
  for (const mod of simulatedItem.mods) {
    const scored = scoreMod(
      mod,
      categoryTagWeights,
      metaWeights.statOverrides,
      simulatedItem.itemLevel,
      simulatedItem.category,
    );
    baseScoredMods.push({ mod, score: scored.score });
    const prev = groupBestScore.get(mod.affixGroupId);
    if (prev === undefined || scored.score > prev) {
      groupBestScore.set(mod.affixGroupId, scored.score);
    }
  }

  const synergyAnalysis = computeItemSynergies(simulatedItem, baseScoredMods, metaWeights);

  let baseScoreSum = 0;
  let synergySum = 0;
  const synergiesDetected: RecombinatorModSynergyNote[] = [];
  const conflictsDetected: RecombinatorModSynergyNote[] = [];
  const modSynergiesByPoolId: Record<string, RecombinatorModSynergyNote> = {};

  for (let i = 0; i < allSelected.length; i++) {
    const poolMod = allSelected[i]!;
    const groupId = i + 1;
    const baseScore = groupBestScore.get(groupId) ?? poolMod.baseScore;
    baseScoreSum += Math.max(0, baseScore);

    const groupMods = simulatedItem.mods.filter((m) => m.affixGroupId === groupId);
    let bestNote: RecombinatorModSynergyNote | null = null;
    for (const gm of groupMods) {
      const syn = synergyAnalysis.byModId[gm.id];
      if (!syn) continue;
      if (!bestNote || Math.abs(syn.synergyDelta) > Math.abs(bestNote.delta)) {
        bestNote = {
          poolId: poolMod.poolId,
          source: poolMod.source,
          modId: gm.id,
          rawText: poolMod.rawText,
          delta: syn.synergyDelta,
          reason: syn.synergyReason,
          kind: syn.synergyKind,
        };
      }
    }

    if (bestNote) {
      modSynergiesByPoolId[poolMod.poolId] = bestNote;
      synergySum += bestNote.delta;
      if (bestNote.kind === 'synergy' && bestNote.delta > 0) {
        synergiesDetected.push(bestNote);
      } else if (bestNote.kind === 'conflict' && bestNote.delta < 0) {
        conflictsDetected.push(bestNote);
      }
    }
  }

  const roundedBase = round2(baseScoreSum);
  const roundedSynergy = round2(synergySum);
  const totalScore = round2(roundedBase + roundedSynergy);

  const simulatedRanking = rankItemMods(simulatedItem, {
    metaWeights,
    minScore: Number.NEGATIVE_INFINITY,
    maxFilters: MAX_TOTAL_AFFIXES,
  });

  return {
    valid: true,
    validationErrors: [],
    warnings,
    selectedA,
    selectedB,
    prefixCount,
    suffixCount,
    unknownSideCount,
    totalSelectedCount: allSelected.length,
    baseScoreSum: roundedBase,
    synergySum: roundedSynergy,
    totalScore,
    dominantArchetype: synergyAnalysis.dominantArchetype,
    synergiesDetected,
    conflictsDetected,
    modSynergiesByPoolId,
    simulatedItem,
    simulatedRanking,
    aggregatedStats,
  };
}

function generateSubsetsOfSize<T>(items: readonly T[], size: number): T[][] {
  if (size <= 0) return [[]];
  if (size > items.length) return [];
  const results: T[][] = [];
  const current: T[] = [];

  const backtrack = (start: number) => {
    if (current.length === size) {
      results.push([...current]);
      return;
    }
    const needed = size - current.length;
    for (let i = start; i <= items.length - needed; i++) {
      current.push(items[i]!);
      backtrack(i + 1);
      current.pop();
    }
  };

  backtrack(0);
  return results;
}

function isQuickComboValid(
  selA: readonly RecombinatorPoolMod[],
  selB: readonly RecombinatorPoolMod[],
): boolean {
  let prefixes = 0;
  let suffixes = 0;
  const conflicts = new Set<string>();
  for (const m of selA) {
    if (m.affixType === 'prefix') prefixes++;
    else if (m.affixType === 'suffix') suffixes++;
    if (conflicts.has(m.conflictKey)) return false;
    conflicts.add(m.conflictKey);
  }
  for (const m of selB) {
    if (m.affixType === 'prefix') prefixes++;
    else if (m.affixType === 'suffix') suffixes++;
    if (conflicts.has(m.conflictKey)) return false;
    conflicts.add(m.conflictKey);
  }
  return prefixes <= MAX_PREFIXES && suffixes <= MAX_SUFFIXES;
}

function comboSignature(evalResult: RecombinatorComboEvaluation): string {
  return [...evalResult.selectedA, ...evalResult.selectedB]
    .map((m) => m.poolId)
    .sort()
    .join('|');
}

function poolModCanonicalSignature(pm: RecombinatorPoolMod): string {
  const statKey = pm.canonicalStatId ?? pm.conflictKey;
  const valParts = pm.mods
    .map((m) =>
      m.statMatch && m.statMatch.values.length > 0
        ? m.statMatch.values.map((v) => String(v.value)).join('-')
        : m.rawText
            .toLowerCase()
            .replace(/\s+/g, ' ')
            .trim(),
    )
    .join(',');
  const tierKey = pm.tier ? `T${pm.tier.current}` : '';
  return `${statKey}:${valParts}:${tierKey}`;
}

function resultModSetSignature(evalResult: RecombinatorComboEvaluation): string {
  return [...evalResult.selectedA, ...evalResult.selectedB]
    .map(poolModCanonicalSignature)
    .sort()
    .join('|');
}

function compareVariantPreference(
  candidate: RecombinatorComboEvaluation,
  existing: RecombinatorComboEvaluation,
  ilvlA: number | undefined,
  ilvlB: number | undefined,
): number {
  if (candidate.totalScore !== existing.totalScore) {
    return candidate.totalScore - existing.totalScore;
  }
  const balanceCand = Math.abs(candidate.selectedA.length - candidate.selectedB.length);
  const balanceExist = Math.abs(existing.selectedA.length - existing.selectedB.length);
  if (balanceCand !== balanceExist) {
    return balanceExist - balanceCand;
  }
  if (ilvlA !== undefined && ilvlB !== undefined && ilvlA !== ilvlB) {
    const candBetterCount = ilvlA > ilvlB ? candidate.selectedA.length : candidate.selectedB.length;
    const existBetterCount = ilvlA > ilvlB ? existing.selectedA.length : existing.selectedB.length;
    if (candBetterCount !== existBetterCount) {
      return candBetterCount - existBetterCount;
    }
  }
  return candidate.selectedA.length - existing.selectedA.length;
}

function comboOverlapCount(
  a: RecombinatorComboEvaluation,
  b: RecombinatorComboEvaluation,
): number {
  const setA = new Set([...a.selectedA, ...a.selectedB].map(poolModCanonicalSignature));
  let overlap = 0;
  for (const m of [...b.selectedA, ...b.selectedB]) {
    if (setA.has(poolModCanonicalSignature(m))) overlap++;
  }
  return overlap;
}

/**
 * Explores practical Recombinator combinations (`1+1`, `2+1` / `1+2`, plus risky `2+2`
 * only when every mod scores `>= 2.5` with positive synergy), filters out combos with
 * strong archetype conflicts (unless no clean alternative exists), deduplicates combos
 * producing the exact same final mod set regardless of A/B provenance, and returns a
 * diversified Top `limit` (default 3).
 */
export function suggestRecombinatorCombos(
  itemA: ParsedItem,
  itemB: ParsedItem,
  statMatcher: StatMatcher,
  metaWeights: MetaWeights = DEFAULT_META_WEIGHTS,
  limit = 3,
  locale: CoreLocale = DEFAULT_CORE_LOCALE,
): RecombinatorSuggestion[] {
  const isFr = locale === 'fr';
  const compat = checkRecombinatorCompatibility(itemA, itemB, undefined, locale);
  if (!compat.compatible || limit <= 0) {
    return [];
  }

  const pools = extractRecombinatorModPools(itemA, itemB, metaWeights);
  if (pools.poolA.length === 0 || pools.poolB.length === 0) {
    return [];
  }

  // Sort pools descending by baseScore to keep combinatorics bounded & focused on strong mods
  const sortedA = [...pools.poolA].sort((a, b) => b.baseScore - a.baseScore).slice(0, 6);
  const sortedB = [...pools.poolB].sort((a, b) => b.baseScore - a.baseScore).slice(0, 6);

  const pairs1A = generateSubsetsOfSize(sortedA, 1);
  const pairs1B = generateSubsetsOfSize(sortedB, 1);
  const pairs2A = generateSubsetsOfSize(sortedA, 2);
  const pairs2B = generateSubsetsOfSize(sortedB, 2);

  interface RawCandidate {
    role: RecombinatorSuggestionRole;
    evaluation: RecombinatorComboEvaluation;
  }
  const byResultSig = new Map<string, RawCandidate>();
  const seenPoolSigs = new Set<string>();

  const pushCandidate = (
    role: RecombinatorSuggestionRole,
    selA: readonly RecombinatorPoolMod[],
    selB: readonly RecombinatorPoolMod[],
  ) => {
    if (!isQuickComboValid(selA, selB)) {
      return;
    }
    const evaluation = evaluateRecombinatorCombo(
      itemA,
      itemB,
      selA,
      selB,
      statMatcher,
      metaWeights,
      locale,
    );
    if (!evaluation.valid) {
      return;
    }
    const poolSig = comboSignature(evaluation);
    if (seenPoolSigs.has(poolSig)) {
      return;
    }
    seenPoolSigs.add(poolSig);

    const resSig = resultModSetSignature(evaluation);
    const existing = byResultSig.get(resSig);
    if (
      !existing ||
      compareVariantPreference(
        evaluation,
        existing.evaluation,
        itemA.itemLevel,
        itemB.itemLevel,
      ) > 0
    ) {
      byResultSig.set(resSig, { role, evaluation });
    }
  };

  // 1+1 combos
  for (const a of pairs1A) {
    for (const b of pairs1B) {
      pushCandidate('1+1', a, b);
    }
  }

  // 2+1 and 1+2 combos
  for (const a of pairs2A) {
    for (const b of pairs1B) {
      pushCandidate('2+1', a, b);
    }
  }
  for (const a of pairs1A) {
    for (const b of pairs2B) {
      pushCandidate('2+1', a, b);
    }
  }

  // 2+2 risky combos: strictly all mods >= 2.5 and positive synergy
  const strongA = sortedA.filter((m) => m.baseScore >= RECOMBINATOR_STRONG_MOD_MIN);
  const strongB = sortedB.filter((m) => m.baseScore >= RECOMBINATOR_STRONG_MOD_MIN);
  if (strongA.length >= 2 && strongB.length >= 2) {
    const strongPairs2A = generateSubsetsOfSize(strongA.slice(0, 4), 2);
    const strongPairs2B = generateSubsetsOfSize(strongB.slice(0, 4), 2);
    for (const a of strongPairs2A) {
      for (const b of strongPairs2B) {
        if (!isQuickComboValid(a, b)) continue;
        const evaluation = evaluateRecombinatorCombo(
          itemA,
          itemB,
          a,
          b,
          statMatcher,
          metaWeights,
          locale,
        );
        if (
          evaluation.valid &&
          evaluation.synergySum > 0 &&
          evaluation.conflictsDetected.length === 0
        ) {
          const poolSig = comboSignature(evaluation);
          if (seenPoolSigs.has(poolSig)) continue;
          seenPoolSigs.add(poolSig);

          const resSig = resultModSetSignature(evaluation);
          const existing = byResultSig.get(resSig);
          if (
            !existing ||
            compareVariantPreference(
              evaluation,
              existing.evaluation,
              itemA.itemLevel,
              itemB.itemLevel,
            ) > 0
          ) {
            byResultSig.set(resSig, { role: '2+2', evaluation });
          }
        }
      }
    }
  }

  const allCandidates = Array.from(byResultSig.values());
  if (allCandidates.length === 0) {
    return [];
  }

  // Filter out strong archetype contradictions unless no clean alternative exists
  const cleanCandidates = allCandidates.filter(
    (c) => c.evaluation.conflictsDetected.length === 0,
  );
  const activePool = cleanCandidates.length > 0 ? cleanCandidates : allCandidates;

  const sortByScore = (a: RawCandidate, b: RawCandidate): number =>
    b.evaluation.totalScore - a.evaluation.totalScore ||
    b.evaluation.synergySum - a.evaluation.synergySum ||
    b.evaluation.baseScoreSum - a.evaluation.baseScoreSum;

  const chosen: RecombinatorSuggestion[] = [];
  const chosenResultSigs = new Set<string>();

  const pickCandidate = (cand: RawCandidate, badge: string, isRisky = false) => {
    const resSig = resultModSetSignature(cand.evaluation);
    if (chosenResultSigs.has(resSig)) return;
    chosenResultSigs.add(resSig);
    chosen.push({
      id: `recomb:${comboSignature(cand.evaluation)}`,
      role: cand.role,
      badge,
      isRisky,
      evaluation: cand.evaluation,
    });
  };

  const label11 = isFr ? '1+1 · Proba élevée' : '1+1 · High odds';
  const label21 = isFr ? '2+1 · Haute valeur' : '2+1 · High value';
  const label22 = isFr ? '2+2 · Risqué' : '2+2 · Risky';

  // Slot 1: Best 1+1
  const best1Plus1 = activePool.filter((c) => c.role === '1+1').sort(sortByScore)[0];
  if (best1Plus1 && chosen.length < limit) {
    pickCandidate(best1Plus1, label11);
  }

  // Slot 2: Best 2+1
  const best2Plus1 = activePool.filter((c) => c.role === '2+1').sort(sortByScore)[0];
  if (best2Plus1 && chosen.length < limit) {
    pickCandidate(best2Plus1, label21);
  }

  // Slot 3: Best 2+2 risky if available & top-scoring, otherwise best diverse alternative
  const best2Plus2 = activePool.filter((c) => c.role === '2+2').sort(sortByScore)[0];
  if (best2Plus2 && chosen.length < limit) {
    pickCandidate(best2Plus2, label22, true);
  }

  if (chosen.length < limit) {
    const remaining = activePool
      .filter((c) => !chosenResultSigs.has(resultModSetSignature(c.evaluation)))
      .sort((a, b) => {
        const maxOverlapA = chosen.reduce(
          (max, c) => Math.max(max, comboOverlapCount(a.evaluation, c.evaluation)),
          0,
        );
        const maxOverlapB = chosen.reduce(
          (max, c) => Math.max(max, comboOverlapCount(b.evaluation, c.evaluation)),
          0,
        );
        const divPenaltyA = maxOverlapA >= a.evaluation.totalSelectedCount ? 1.0 : 0;
        const divPenaltyB = maxOverlapB >= b.evaluation.totalSelectedCount ? 1.0 : 0;
        const effScoreA = a.evaluation.totalScore - divPenaltyA;
        const effScoreB = b.evaluation.totalScore - divPenaltyB;
        return effScoreB - effScoreA || sortByScore(a, b);
      });

    for (const cand of remaining) {
      if (chosen.length >= limit) break;
      const badge =
        cand.role === '2+2'
          ? label22
          : chosen.some((c) => c.role === '1+1') && chosen.some((c) => c.role === '2+1')
            ? 'Alternative'
            : cand.role === '1+1'
              ? label11
              : label21;
      pickCandidate(cand, badge, cand.role === '2+2');
    }
  }

  return chosen.slice(0, limit);
}

/**
 * Builds lean Trade2 search options for a simulated Recombinator item:
 * - Only selected mods (aggregated into standard pseudo-mods / equipment properties)
 * - `-10%` fuzzy margin on lower bounds by default
 * - `nonunique` rarity
 * - Never filters `Req. Level` or `iLvl` by default
 * - Exact Base (`type.base`) ONLY when A and B share the same baseType
 */
export function buildRecombinatorTradeQueryOptions(
  itemA: ParsedItem,
  itemB: ParsedItem,
  evaluation: RecombinatorComboEvaluation,
  options: BuildRecombinatorTradeOptions = {},
): RecombinatorTradeQueryConfig {
  if (!evaluation.valid || !evaluation.simulatedItem || !evaluation.simulatedRanking) {
    throw new Error('Cannot build Trade2 query for an invalid Recombinator combination.');
  }

  const simulatedItem = evaluation.simulatedItem;
  const simulatedRanking = evaluation.simulatedRanking;
  const baseTypeA = resolveExactBaseType(itemA, options.tradeItems);
  const baseTypeB = resolveExactBaseType(itemB, options.tradeItems);
  const sameBaseType = baseTypeA.trim().toLowerCase() === baseTypeB.trim().toLowerCase();

  const fuzzyPct = options.fuzzyPct ?? 0.10;
  const overrides: FilterOverride[] = [
    { id: 'type.rarity', enabled: true, option: 'nonunique' },
    { id: 'type.ilvl', enabled: false },
    { id: 'req.lvl', enabled: false },
    { id: 'type.base', enabled: sameBaseType },
  ];

  const propLinks = simulatedRanking.pseudoEvaluation.propertyLinks;
  const hasLocalDpsMod = Boolean(propLinks.PDPS || propLinks.EDPS || propLinks.DPS);
  if (simulatedItem.category.startsWith('weapon.') && !hasLocalDpsMod) {
    overrides.push(
      { id: 'PDPS', enabled: false },
      { id: 'EDPS', enabled: false },
      { id: 'DPS', enabled: false },
    );
    // If local Attack Speed was selected without local damage, keep AttacksPerSecond active
    if (propLinks.AttacksPerSecond) {
      overrides.push({ id: 'AttacksPerSecond', enabled: true });
    }
  }

  // Ensure every selected mod not aggregated by an active property or pseudo-mod is explicitly enabled
  const activeCandidateIds = new Set(simulatedRanking.selectedFilters.map((f) => f.id));
  const coveredModIds = new Set<string>();
  const coveredBaseStats = new Set<string>();

  for (const sf of simulatedRanking.selectedFilters) {
    if (sf.kind === 'property') {
      if (simulatedItem.category.startsWith('weapon.') && !hasLocalDpsMod && (sf.id === 'PDPS' || sf.id === 'EDPS' || sf.id === 'DPS')) {
        continue;
      }
      const composing = PROPERTY_COMPOSING_BASE_STAT_IDS[sf.id as EquipmentPropertyKey];
      if (composing) {
        for (const sid of composing) coveredBaseStats.add(sid);
      }
      const link = propLinks[sf.id as EquipmentPropertyKey];
      if (link) {
        for (const mid of link.sourceModIds) coveredModIds.add(mid);
      }
    } else if (sf.kind === 'pseudo') {
      const pseudoRec = simulatedRanking.pseudoEvaluation.pseudoMods.find((p) => p.id === sf.id);
      for (const mid of pseudoRec?.sourceModIds ?? sf.sourceModIds ?? []) {
        coveredModIds.add(mid);
      }
    }
  }

  for (const mod of simulatedItem.mods) {
    const statId = mod.statMatch?.statId;
    if (!statId) continue;
    const baseId = mod.statMatch?.baseStatId;
    if (
      activeCandidateIds.has(statId) ||
      coveredModIds.has(mod.id) ||
      (baseId !== undefined && coveredBaseStats.has(baseId))
    ) {
      continue;
    }
    overrides.push({ id: statId, enabled: true });
  }

  const queryOptions: BuildTradeQueryOptions = {
    status: options.status ?? 'securable',
    priceOption: options.priceOption ?? 'any',
    fuzzyPct,
    rarityOption: 'nonunique',
    maxRequiredLevel: false,
    overrides,
    ...(options.indexed !== undefined ? { indexed: options.indexed } : {}),
    ...(options.tradeStats !== undefined ? { tradeStats: options.tradeStats } : {}),
    ...(options.tradeItems !== undefined ? { tradeItems: options.tradeItems } : {}),
    ...(options.allowWeight2 !== undefined ? { allowWeight2: options.allowWeight2 } : {}),
  };

  return {
    simulatedItem,
    simulatedRanking,
    queryOptions,
    sameBaseType,
  };
}

/**
 * Computes Expected Value (EV), total crafting input cost, net profit, and verdict
 * for a Recombinator attempt given an estimated result value and in-game success chance %.
 */
export function computeRecombinatorEv(
  estimatedEx: number,
  successChancePct: number,
  costAEx: number,
  costBEx: number,
): RecombinatorEvResult {
  const safeEstimated = Number.isFinite(estimatedEx) ? Math.max(0, estimatedEx) : 0;
  const safePct = Number.isFinite(successChancePct)
    ? Math.min(100, Math.max(0, successChancePct))
    : 0;
  const safeCostA = Number.isFinite(costAEx) ? Math.max(0, costAEx) : 0;
  const safeCostB = Number.isFinite(costBEx) ? Math.max(0, costBEx) : 0;

  const expectedValueEx = round2(safeEstimated * (safePct / 100));
  const totalCostEx = round2(safeCostA + safeCostB);
  const netProfitEx = round2(expectedValueEx - totalCostEx);

  let verdict: RecombinatorEvVerdict;
  if (safePct <= 0 || expectedValueEx <= 0 || netProfitEx < 0) {
    verdict = 'loss';
  } else {
    const minComfortProfit = totalCostEx > 0 ? Math.max(2, totalCostEx * 0.15) : 0.01;
    verdict = netProfitEx >= minComfortProfit ? 'profitable' : 'marginal';
  }

  return {
    estimatedEx: round2(safeEstimated),
    successChancePct: round2(safePct),
    costAEx: round2(safeCostA),
    costBEx: round2(safeCostB),
    expectedValueEx,
    totalCostEx,
    netProfitEx,
    verdict,
  };
}
