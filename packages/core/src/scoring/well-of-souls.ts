import { DEFAULT_CORE_LOCALE, type CoreLocale } from '../i18n.js';
import {
  computeNormalizedProperties,
  type AffixCounts,
  type AffixType,
  type ItemProperties,
  type ModRollInfo,
  type ModTierInfo,
  type ParsedItem,
  type ParsedMod,
} from '../parser/item-parser.js';
import {
  evaluatePseudoMods,
  type EquipmentPropertyKey,
} from '../parser/pseudo-mods.js';
import {
  StatMatcher,
  stripPoE2GlossaryMarkup,
  stripTrailingModSuffixes,
  type StatMatch,
} from '../parser/stat-matcher.js';
import type { FilterOverride } from '../trade/query-builder.js';
import { DEFAULT_META_WEIGHTS } from './default-meta-weights.js';
import { classifyStatTagFamilies } from './meta-calibrator.js';
import type { MetaWeights } from './meta-weights-schema.js';
import {
  rankItemMods,
  scoreMod,
  type ItemRankingResult,
  type ModScoreExplanation,
} from './mod-ranking.js';
import { computeItemSynergies, type SynergyKind } from './synergy.js';

export type PoE2Item = ParsedItem;

export interface WellOfSoulsStatDelta {
  key: string;
  label: string;
  delta: number;
  formatted: string;
}

export interface WellOfSoulsAggregatedStats {
  pDPS: number;
  eDPS: number;
  DPS: number;
  totalLife: number;
  totalMana: number;
  totalEleRes: number;
  totalChaosRes: number;
  armour: number;
  evasion: number;
  energyShield: number;
  spirit: number;
  attackPhysDmg: number;
  attackEleDmg: number;
  attackChaosDmg: number;
  movementSpeed: number;
  rarity: number;
}

export interface WellOfSoulsOcrLine {
  text: string;
  x?: number;
  y: number;
  width?: number;
  height?: number;
}

export interface WellOfSoulsOption {
  /** Original 0-based index from the 3 Well of Souls choices */
  index: number;
  /** 1-based rank sorted by descending `metaScore` */
  rank: number;
  /** Raw OCR line */
  rawText: string;
  /** OCR-cleaned and normalized mod text */
  cleanedText: string;
  /** Whether StatMatcher resolved this line to a Trade2 stat */
  resolved: boolean;
  /** Prefix or Suffix slot */
  affixType: AffixType;
  /** Resolved Trade2 stat match */
  statMatch: StatMatch | null;
  /** Estimated tier information for the item's baseType / iLvl */
  tier: ModTierInfo | null;
  /** Compact badge label (e.g. `P5`, `S2`, or `P`/`S` without `?` when single/unapplicable) */
  tierLabel: string;
  /** Optional tooltip explaining the tier badge (e.g. single-tier / non-applicable on Time-Lost Jewels) */
  tierTooltip?: string;
  /** Canonical tag families used for meta scoring */
  tags: string[];
  /** Meta score computed by `scoreMod(..., metaWeights)` adjusted by synergyDelta */
  metaScore: number;
  /** Synergy / conflict delta in [-0.8, +0.8] relative to the item's existing mods */
  synergyDelta: number;
  /** Short readable explanation for synergy or off-build conflict */
  synergyReason: string;
  /** Synergy classification */
  synergyKind: SynergyKind;
  /** Structured explanation from `scoreMod` */
  scoreExplanation: ModScoreExplanation | null;
  /** True only for the top-ranked choice when `metaScore >= 2.0` */
  isRecommended: boolean;
  /** Net stat gains compared to the item before revealing the Desecrated slot */
  statDeltas: WellOfSoulsStatDelta[];
  /** Aggregated stats before adding the candidate mod */
  beforeStats: WellOfSoulsAggregatedStats;
  /** Aggregated stats after adding the candidate mod */
  afterStats: WellOfSoulsAggregatedStats;
  /** Cloned item with Desecrated Prefix/Suffix replaced by this candidate mod */
  simulatedItem: PoE2Item;
  /** Re-evaluated ranking of `simulatedItem` */
  simulatedRanking: ItemRankingResult;
}

export interface WellOfSoulsEvaluation {
  slotAffixType: AffixType;
  options: WellOfSoulsOption[];
  recommendedOption: WellOfSoulsOption | null;
}

export const WELL_RECOMMENDED_MIN_SCORE = 2.0;

const TIME_LOST_PREFIX_RE =
  /^(?:notable|small)\s+passive\s+skills\s+in\s+radius\s+also\s+grant\b/i;

function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) * 0.5;
}

function normalizeWellChromeToken(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/0/g, 'O')
    .replace(/1/g, 'L')
    .replace(/[^A-Z]/g, '');
}

function isWellChromeOrButtonLine(raw: string): boolean {
  const compact = normalizeWellChromeToken(raw);
  return (
    !compact ||
    compact === 'CONFIRM' ||
    compact === 'CONFLRM' ||
    compact === 'REVEAL' ||
    compact === 'ALTINSPECT' ||
    compact === 'INSPECT' ||
    compact === 'ALT' ||
    compact.includes('WELLOFSOUL')
  );
}

/**
 * Pure vertical block clusterer for OCR lines captured from *The Well of Souls* panel.
 * Groups 1, 2, or 3 closely spaced wrapped lines per choice (never dropping lines that lack digits
 * or start with `NOTABLE PASSIVE SKILLS...`), separates the 3 choice bands by large vertical gaps
 * relative to the median line height, and joins each block in ascending `y` order with a single space.
 */
export function groupWellOfSoulsOcrBlocks(
  lines: readonly WellOfSoulsOcrLine[],
  options: {
    panelHeight?: number;
    choiceYMin?: number;
    choiceYMax?: number;
    maxChoices?: number;
  } = {},
): string[] {
  const maxChoices = options.maxChoices ?? 3;
  const cleanedLines = lines
    .map((l) => {
      const text = l.text.replace(/\s+/g, ' ').trim();
      const h = l.height !== undefined && l.height > 0 ? l.height : undefined;
      const yTop = h !== undefined ? l.y : undefined;
      const yBot = h !== undefined ? l.y + h : undefined;
      const yCenter = h !== undefined ? l.y + h * 0.5 : l.y;
      return {
        text,
        x: l.x ?? 0,
        yCenter,
        yTop,
        yBot,
        height: h,
      };
    })
    .filter((l) => l.text.length > 0 && !isWellChromeOrButtonLine(l.text));

  if (cleanedLines.length === 0) {
    return [];
  }

  let filtered = cleanedLines;
  if (options.choiceYMin !== undefined || options.choiceYMax !== undefined) {
    const minY = options.choiceYMin ?? Number.NEGATIVE_INFINITY;
    const maxY = options.choiceYMax ?? Number.POSITIVE_INFINITY;
    filtered = filtered.filter((l) => l.yCenter >= minY && l.yCenter <= maxY);
  }
  if (filtered.length === 0) {
    return [];
  }

  filtered.sort((a, b) => a.yCenter - b.yCenter || a.x - b.x);

  const explicitHeights = filtered
    .map((l) => l.height)
    .filter((h): h is number => h !== undefined && h > 0);
  let medianH = computeMedian(explicitHeights);

  if (medianH === null) {
    const tightGaps: number[] = [];
    const maxTight = options.panelHeight ? options.panelHeight * 0.055 : 50;
    for (let i = 1; i < filtered.length; i++) {
      const dy = filtered[i]!.yCenter - filtered[i - 1]!.yCenter;
      if (dy > 0 && dy <= maxTight) {
        tightGaps.push(dy);
      }
    }
    const inferredGap = computeMedian(tightGaps);
    if (inferredGap !== null) {
      medianH = inferredGap / 1.25;
    } else {
      medianH = options.panelHeight ? options.panelHeight * 0.025 : 24;
    }
  }

  // Intra-choice center-to-center spacing is ~1.15x-1.6x line height;
  // inter-choice spacing is >= ~2.2x line height.
  const intraCenterMaxGap = Math.max(medianH * 1.9, options.panelHeight ? options.panelHeight * 0.04 : 0);
  const intraEdgeMaxGap = medianH * 0.95;

  const blocks: Array<typeof filtered> = [];
  for (const line of filtered) {
    const lastBlock = blocks[blocks.length - 1];
    const prev = lastBlock?.[lastBlock.length - 1];
    let shouldMerge = false;
    if (lastBlock && prev) {
      const centerDy = line.yCenter - prev.yCenter;
      if (prev.yBot !== undefined && line.yTop !== undefined) {
        const edgeGap = line.yTop - prev.yBot;
        shouldMerge = edgeGap <= intraEdgeMaxGap || centerDy <= intraCenterMaxGap;
      } else {
        shouldMerge = centerDy <= intraCenterMaxGap;
      }
    }
    if (shouldMerge && lastBlock) {
      lastBlock.push(line);
    } else {
      blocks.push([line]);
    }
  }

  while (blocks.length > maxChoices) {
    let bestIdx = -1;
    let bestGap = Number.POSITIVE_INFINITY;
    let maxGap = 0;
    for (let i = 0; i < blocks.length - 1; i++) {
      const prevLast = blocks[i]![blocks[i]!.length - 1]!;
      const nextFirst = blocks[i + 1]![0]!;
      const gap = nextFirst.yCenter - prevLast.yCenter;
      if (gap > maxGap) maxGap = gap;
      if (gap < bestGap) {
        bestGap = gap;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0 && bestGap <= intraCenterMaxGap * 1.45 && bestGap < maxGap * 0.72) {
      blocks[bestIdx]!.push(...blocks[bestIdx + 1]!);
      blocks.splice(bestIdx + 1, 1);
      continue;
    }
    break;
  }

  return blocks
    .slice(0, maxChoices)
    .map((block) =>
      [...block]
        .sort((a, b) => a.yCenter - b.yCenter || a.x - b.x)
        .map((l) => l.text)
        .join(' '),
    )
    .filter((s) => s.length > 0);
}

interface TierBracket {
  minIlvl: number;
  min: number;
  max: number;
}

const STAT_IDS = {
  MAX_LIFE: 'stat_3299347043',
  MAX_MANA: 'stat_1050105434',
  FIRE_RES: 'stat_3372524247',
  COLD_RES: 'stat_4220027924',
  LIGHTNING_RES: 'stat_1671376347',
  ALL_ELE_RES: 'stat_2901986750',
  CHAOS_RES: 'stat_2923486259',
  MOVEMENT_SPEED: 'stat_2250533757',
  RARITY: 'stat_3917489142',
  STR: 'stat_4080418644',
  DEX: 'stat_3261801346',
  INT: 'stat_328541901',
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
  GLOBAL_ARMOUR_FLAT: 'stat_809229260',
  LOCAL_ARMOUR_PCT: 'stat_1062208444',
  LOCAL_EVASION_FLAT: 'stat_53045048',
  GLOBAL_EVASION_FLAT: 'stat_2144192055',
  LOCAL_EVASION_PCT: 'stat_124859000',
  LOCAL_ES_FLAT: 'stat_4052037485',
  GLOBAL_ES_FLAT: 'stat_3489782002',
  LOCAL_ES_PCT: 'stat_4015621042',
  HYBRID_AR_EV_PCT: 'stat_2451402625',
  HYBRID_AR_ES_PCT: 'stat_3321629045',
  HYBRID_EV_ES_PCT: 'stat_1999113824',
  HYBRID_AR_EV_ES_PCT: 'stat_3523867985',
  WARD_FLAT_1: 'stat_774059442',
  WARD_FLAT_2: 'stat_3336230913',
  WARD_PCT_1: 'stat_830161081',
  WARD_PCT_2: 'stat_4273473110',
} as const;

const SUFFIX_HINT_STATS = new Set<string>([
  STAT_IDS.FIRE_RES,
  STAT_IDS.COLD_RES,
  STAT_IDS.LIGHTNING_RES,
  STAT_IDS.ALL_ELE_RES,
  STAT_IDS.CHAOS_RES,
  STAT_IDS.STR,
  STAT_IDS.DEX,
  STAT_IDS.INT,
  STAT_IDS.LOCAL_IAS,
  STAT_IDS.LOCAL_CRIT_FLAT,
  STAT_IDS.CRIT_PCT_1,
  STAT_IDS.CRIT_PCT_2,
]);

const PREFIX_HINT_STATS = new Set<string>([
  STAT_IDS.MAX_LIFE,
  STAT_IDS.MAX_MANA,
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
  STAT_IDS.GLOBAL_EVASION_FLAT,
  STAT_IDS.LOCAL_EVASION_PCT,
  STAT_IDS.LOCAL_ES_FLAT,
  STAT_IDS.GLOBAL_ES_FLAT,
  STAT_IDS.LOCAL_ES_PCT,
  STAT_IDS.MOVEMENT_SPEED,
  STAT_IDS.SPIRIT_GLOBAL,
  STAT_IDS.SPIRIT_LOCAL,
]);

const CHEST_LIFE_TIERS: readonly TierBracket[] = [
  { minIlvl: 80, min: 140, max: 159 },
  { minIlvl: 70, min: 120, max: 139 },
  { minIlvl: 60, min: 100, max: 119 },
  { minIlvl: 48, min: 80, max: 99 },
  { minIlvl: 36, min: 60, max: 79 },
  { minIlvl: 24, min: 45, max: 59 },
  { minIlvl: 12, min: 30, max: 44 },
  { minIlvl: 1, min: 10, max: 29 },
];

const MEDIUM_LIFE_TIERS: readonly TierBracket[] = [
  { minIlvl: 78, min: 100, max: 119 },
  { minIlvl: 66, min: 85, max: 99 },
  { minIlvl: 54, min: 70, max: 84 },
  { minIlvl: 42, min: 55, max: 69 },
  { minIlvl: 30, min: 40, max: 54 },
  { minIlvl: 18, min: 28, max: 39 },
  { minIlvl: 8, min: 16, max: 27 },
  { minIlvl: 1, min: 5, max: 15 },
];

const RING_GLOVE_LIFE_TIERS: readonly TierBracket[] = [
  { minIlvl: 78, min: 80, max: 99 },
  { minIlvl: 65, min: 68, max: 79 },
  { minIlvl: 52, min: 56, max: 67 },
  { minIlvl: 40, min: 45, max: 55 },
  { minIlvl: 28, min: 35, max: 44 },
  { minIlvl: 18, min: 25, max: 34 },
  { minIlvl: 8, min: 15, max: 24 },
  { minIlvl: 1, min: 5, max: 14 },
];

const JEWELLERY_ELEM_ATTACK_TIERS: readonly TierBracket[] = [
  { minIlvl: 78, min: 24, max: 36 },
  { minIlvl: 64, min: 19, max: 23.5 },
  { minIlvl: 48, min: 14, max: 18.5 },
  { minIlvl: 34, min: 10.5, max: 13.5 },
  { minIlvl: 22, min: 7.5, max: 10 },
  { minIlvl: 11, min: 4.5, max: 7 },
  { minIlvl: 1, min: 1.5, max: 4 },
];

const WEAPON_ELEM_ATTACK_TIERS: readonly TierBracket[] = [
  { minIlvl: 78, min: 55, max: 85 },
  { minIlvl: 64, min: 42, max: 54.5 },
  { minIlvl: 50, min: 30, max: 41.5 },
  { minIlvl: 36, min: 20, max: 29.5 },
  { minIlvl: 22, min: 12, max: 19.5 },
  { minIlvl: 10, min: 6, max: 11.5 },
  { minIlvl: 1, min: 1.5, max: 5.5 },
];

const JEWELLERY_PHYS_ATTACK_TIERS: readonly TierBracket[] = [
  { minIlvl: 78, min: 16, max: 24 },
  { minIlvl: 64, min: 12, max: 15.5 },
  { minIlvl: 48, min: 9, max: 11.5 },
  { minIlvl: 32, min: 6, max: 8.5 },
  { minIlvl: 16, min: 3, max: 5.5 },
  { minIlvl: 1, min: 1, max: 2.5 },
];

const WEAPON_PHYS_FLAT_TIERS: readonly TierBracket[] = [
  { minIlvl: 78, min: 42, max: 65 },
  { minIlvl: 64, min: 30, max: 41.5 },
  { minIlvl: 50, min: 22, max: 29.5 },
  { minIlvl: 36, min: 14, max: 21.5 },
  { minIlvl: 22, min: 8, max: 13.5 },
  { minIlvl: 1, min: 2, max: 7.5 },
];

const RING_EVASION_TIERS: readonly TierBracket[] = [
  { minIlvl: 78, min: 140, max: 185 },
  { minIlvl: 65, min: 110, max: 139 },
  { minIlvl: 52, min: 85, max: 109 },
  { minIlvl: 38, min: 60, max: 84 },
  { minIlvl: 24, min: 40, max: 59 },
  { minIlvl: 12, min: 22, max: 39 },
  { minIlvl: 1, min: 6, max: 21 },
];

const SINGLE_ELE_RES_TIERS: readonly TierBracket[] = [
  { minIlvl: 78, min: 41, max: 45 },
  { minIlvl: 64, min: 36, max: 40 },
  { minIlvl: 50, min: 30, max: 35 },
  { minIlvl: 36, min: 24, max: 29 },
  { minIlvl: 24, min: 18, max: 23 },
  { minIlvl: 12, min: 12, max: 17 },
  { minIlvl: 1, min: 6, max: 11 },
];

const ALL_ELE_RES_TIERS: readonly TierBracket[] = [
  { minIlvl: 75, min: 15, max: 18 },
  { minIlvl: 55, min: 12, max: 14 },
  { minIlvl: 35, min: 9, max: 11 },
  { minIlvl: 15, min: 6, max: 8 },
  { minIlvl: 1, min: 3, max: 5 },
];

const CHAOS_RES_TIERS: readonly TierBracket[] = [
  { minIlvl: 78, min: 23, max: 27 },
  { minIlvl: 60, min: 18, max: 22 },
  { minIlvl: 42, min: 13, max: 17 },
  { minIlvl: 24, min: 8, max: 12 },
  { minIlvl: 1, min: 4, max: 7 },
];

const MOVEMENT_SPEED_TIERS: readonly TierBracket[] = [
  { minIlvl: 78, min: 35, max: 35 },
  { minIlvl: 60, min: 30, max: 30 },
  { minIlvl: 40, min: 25, max: 25 },
  { minIlvl: 24, min: 20, max: 20 },
  { minIlvl: 10, min: 15, max: 15 },
  { minIlvl: 1, min: 10, max: 10 },
];

const ATTRIBUTE_TIERS: readonly TierBracket[] = [
  { minIlvl: 78, min: 28, max: 33 },
  { minIlvl: 62, min: 23, max: 27 },
  { minIlvl: 46, min: 18, max: 22 },
  { minIlvl: 30, min: 13, max: 17 },
  { minIlvl: 15, min: 8, max: 12 },
  { minIlvl: 1, min: 3, max: 7 },
];

const MANA_TIERS: readonly TierBracket[] = [
  { minIlvl: 78, min: 120, max: 155 },
  { minIlvl: 64, min: 95, max: 119 },
  { minIlvl: 48, min: 70, max: 94 },
  { minIlvl: 32, min: 50, max: 69 },
  { minIlvl: 16, min: 30, max: 49 },
  { minIlvl: 1, min: 10, max: 29 },
];

const LOCAL_PHYS_PCT_TIERS: readonly TierBracket[] = [
  { minIlvl: 78, min: 170, max: 179 },
  { minIlvl: 64, min: 155, max: 169 },
  { minIlvl: 50, min: 135, max: 154 },
  { minIlvl: 36, min: 110, max: 134 },
  { minIlvl: 22, min: 85, max: 109 },
  { minIlvl: 10, min: 65, max: 84 },
  { minIlvl: 1, min: 40, max: 64 },
];

const LOCAL_IAS_TIERS: readonly TierBracket[] = [
  { minIlvl: 75, min: 22, max: 25 },
  { minIlvl: 55, min: 17, max: 21 },
  { minIlvl: 35, min: 13, max: 16 },
  { minIlvl: 15, min: 9, max: 12 },
  { minIlvl: 1, min: 5, max: 8 },
];

const SPIRIT_TIERS: readonly TierBracket[] = [
  { minIlvl: 75, min: 45, max: 50 },
  { minIlvl: 55, min: 35, max: 44 },
  { minIlvl: 35, min: 25, max: 34 },
  { minIlvl: 15, min: 15, max: 24 },
  { minIlvl: 1, min: 8, max: 14 },
];

const RARITY_TIERS: readonly TierBracket[] = [
  { minIlvl: 75, min: 25, max: 32 },
  { minIlvl: 55, min: 18, max: 24 },
  { minIlvl: 35, min: 12, max: 17 },
  { minIlvl: 1, min: 6, max: 11 },
];

const LOCAL_DEFENCE_FLAT_TIERS: readonly TierBracket[] = [
  { minIlvl: 78, min: 120, max: 180 },
  { minIlvl: 62, min: 85, max: 119 },
  { minIlvl: 46, min: 55, max: 84 },
  { minIlvl: 30, min: 30, max: 54 },
  { minIlvl: 15, min: 15, max: 29 },
  { minIlvl: 1, min: 4, max: 14 },
];

const LOCAL_DEFENCE_PCT_TIERS: readonly TierBracket[] = [
  { minIlvl: 78, min: 92, max: 110 },
  { minIlvl: 62, min: 74, max: 91 },
  { minIlvl: 46, min: 56, max: 73 },
  { minIlvl: 30, min: 39, max: 55 },
  { minIlvl: 15, min: 24, max: 38 },
  { minIlvl: 1, min: 10, max: 23 },
];

/**
 * Cleans a raw OCR line from the Well of Souls panel:
 * normalizes punctuation/whitespace, fixes common OCR digit confusions (`O -> 0`, `I/l -> 1`)
 * around numbers without mangling English words.
 */
export function cleanOcrModLine(rawLine: string): string {
  let line = stripPoE2GlossaryMarkup(stripTrailingModSuffixes(rawLine).text)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/°\/o|o\/o/gi, '%')
    .replace(/^[\s•·|*>\-]+(?=[A-Za-z0-9+\-])/, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!line) {
    return '';
  }

  // Fix sign + OCR letter immediately before/after digits (e.g. "+O", "+l2", "+I5")
  line = line.replace(/([+-])[Oo](?=\d|\b|%|\s|$)/g, '$10');
  line = line.replace(/([+-])[Il](?=\d|\b|%|\s|$)/g, '$11');

  // Standalone single-token OCR numerals (e.g. "Adds l to 23" or "Gain I Life" or "O% chance")
  line = line.replace(/(^|\s)[Il](?=\s|%|$)/g, '$11');
  line = line.replace(/(^|\s)O(?=\s|%|$)/g, '$10');

  // Characters O/o or I/l adjacent to digits (run twice for multi-digit runs like "1OO" or "lO")
  for (let pass = 0; pass < 2; pass++) {
    line = line
      .replace(/(\d)[Oo]/g, '$10')
      .replace(/[Oo](?=\d)/g, '0')
      .replace(/(\d)[Il]/g, '$11')
      .replace(/[Il](?=\d)/g, '1');
  }

  // Reverse OCR digit confusions inside alphabetic words (e.g. "Evas1on" -> "Evasion", "Evasi0n" -> "Evasion")
  line = line
    .replace(/([a-zA-Z])1([a-zA-Z])/g, '$1i$2')
    .replace(/([a-zA-Z])0([a-zA-Z])/g, '$1o$2');

  // Fix dropped spaces around "to" between numbers and "%" spacing
  line = line
    .replace(/(\d)(to)(\d)/gi, '$1 $2 $3')
    .replace(/(\d)\s+%/g, '$1%')
    .replace(/\s+/g, ' ')
    .trim();

  return line;
}

function getScalarFromMatch(match: StatMatch | null): number | null {
  if (!match || match.values.length === 0) {
    return null;
  }
  if (match.values.length >= 2) {
    return (match.values[0]!.value + match.values[1]!.value) / 2;
  }
  return match.values[0]!.value;
}

function resolveTierBrackets(
  baseStatId: string,
  itemCategory: string,
  baseType?: string,
): readonly TierBracket[] | undefined {
  const bare = baseStatId.split('|')[0] ?? baseStatId;
  const cat = itemCategory || (baseType?.toLowerCase().includes('ring') ? 'accessory.ring' : '');

  switch (bare) {
    case STAT_IDS.MAX_LIFE:
      if (cat === 'armour.chest') return CHEST_LIFE_TIERS;
      if (cat === 'accessory.ring' || cat === 'armour.gloves' || cat === 'armour.boots' || cat === 'armour.quiver') {
        return RING_GLOVE_LIFE_TIERS;
      }
      return MEDIUM_LIFE_TIERS;

    case STAT_IDS.MAX_MANA:
      return MANA_TIERS;

    case STAT_IDS.FIRE_RES:
    case STAT_IDS.COLD_RES:
    case STAT_IDS.LIGHTNING_RES:
      return SINGLE_ELE_RES_TIERS;

    case STAT_IDS.ALL_ELE_RES:
      return ALL_ELE_RES_TIERS;

    case STAT_IDS.CHAOS_RES:
      return CHAOS_RES_TIERS;

    case STAT_IDS.MOVEMENT_SPEED:
      return MOVEMENT_SPEED_TIERS;

    case STAT_IDS.RARITY:
      return RARITY_TIERS;

    case STAT_IDS.STR:
    case STAT_IDS.DEX:
    case STAT_IDS.INT:
      return ATTRIBUTE_TIERS;

    case STAT_IDS.SPIRIT_GLOBAL:
    case STAT_IDS.SPIRIT_LOCAL:
      return SPIRIT_TIERS;

    case STAT_IDS.ATTACK_FIRE:
    case STAT_IDS.ATTACK_COLD:
    case STAT_IDS.ATTACK_LIGHTNING:
      return cat.startsWith('weapon.') ? WEAPON_ELEM_ATTACK_TIERS : JEWELLERY_ELEM_ATTACK_TIERS;

    case STAT_IDS.LOCAL_FIRE_FLAT:
    case STAT_IDS.LOCAL_COLD_FLAT:
    case STAT_IDS.LOCAL_LIGHTNING_FLAT:
      return WEAPON_ELEM_ATTACK_TIERS;

    case STAT_IDS.ATTACK_PHYS:
      return cat.startsWith('weapon.') ? WEAPON_PHYS_FLAT_TIERS : JEWELLERY_PHYS_ATTACK_TIERS;

    case STAT_IDS.LOCAL_PHYS_FLAT:
      return WEAPON_PHYS_FLAT_TIERS;

    case STAT_IDS.LOCAL_PHYS_PCT:
      return LOCAL_PHYS_PCT_TIERS;

    case STAT_IDS.LOCAL_IAS:
      return LOCAL_IAS_TIERS;

    case STAT_IDS.GLOBAL_EVASION_FLAT:
    case STAT_IDS.GLOBAL_ARMOUR_FLAT:
    case STAT_IDS.GLOBAL_ES_FLAT:
      return RING_EVASION_TIERS;

    case STAT_IDS.LOCAL_ARMOUR_FLAT:
    case STAT_IDS.LOCAL_EVASION_FLAT:
    case STAT_IDS.LOCAL_ES_FLAT:
      return cat.startsWith('accessory.') ? RING_EVASION_TIERS : LOCAL_DEFENCE_FLAT_TIERS;

    case STAT_IDS.LOCAL_ARMOUR_PCT:
    case STAT_IDS.LOCAL_EVASION_PCT:
    case STAT_IDS.LOCAL_ES_PCT:
    case STAT_IDS.HYBRID_AR_EV_PCT:
    case STAT_IDS.HYBRID_AR_ES_PCT:
    case STAT_IDS.HYBRID_EV_ES_PCT:
    case STAT_IDS.HYBRID_AR_EV_ES_PCT:
      return LOCAL_DEFENCE_PCT_TIERS;

    default:
      return undefined;
  }
}

/**
 * Estimates the PoE2 mod tier (`{ current, max: 1, count }`) and roll ratio from `baseType` / `itemLevel`
 * for an OCR-resolved stat match (where Ctrl+Alt+C tier decorators are not present).
 */
export function calculateModTier(
  match: StatMatch | null,
  itemCategory: string,
  itemLevel?: number,
  baseType?: string,
): { tier?: ModTierInfo; roll?: ModRollInfo } {
  const scalar = getScalarFromMatch(match);
  if (!match || scalar === null) {
    return {};
  }

  const brackets = resolveTierBrackets(match.baseStatId, itemCategory, baseType);
  if (!brackets || brackets.length === 0) {
    return {};
  }

  const count = brackets.length;
  // Find bracket containing scalar (or closest bracket respecting itemLevel if above/below)
  let matchedIndex = brackets.findIndex((b) => scalar >= b.min && scalar <= b.max);
  if (matchedIndex === -1) {
    if (scalar > brackets[0]!.max) {
      matchedIndex = 0;
    } else if (scalar < brackets[count - 1]!.min) {
      matchedIndex = count - 1;
    } else {
      // Between two brackets due to rounding or base variance: pick nearest midpoint
      let bestDist = Number.POSITIVE_INFINITY;
      for (let i = 0; i < count; i++) {
        const b = brackets[i]!;
        const mid = (b.min + b.max) / 2;
        const dist = Math.abs(scalar - mid);
        if (dist < bestDist) {
          bestDist = dist;
          matchedIndex = i;
        }
      }
    }
  }

  // Clamp impossible tiers above itemLevel only by keeping within [0..count-1]
  if (itemLevel !== undefined && itemLevel > 0 && matchedIndex >= 0) {
    const firstAllowed = brackets.findIndex((b) => itemLevel >= b.minIlvl);
    if (firstAllowed > 0 && matchedIndex < firstAllowed) {
      matchedIndex = firstAllowed;
    }
  }

  const chosen = brackets[Math.max(0, matchedIndex)]!;
  const current = matchedIndex + 1;
  const isFixed = chosen.max === chosen.min;
  const percentage = isFixed
    ? 1
    : Math.min(1, Math.max(0, (scalar - chosen.min) / (chosen.max - chosen.min)));

  return {
    tier: {
      current,
      max: 1,
      count,
    },
    roll: {
      percentage,
      min: chosen.min,
      max: chosen.max,
      isFixed,
    },
  };
}

/**
 * Determines whether the Well of Souls reveal slot on `item` is a `prefix` or `suffix`.
 */
export function inferDesecratedSlotAffixType(
  item: PoE2Item,
  matches: ReadonlyArray<StatMatch | null> = [],
): AffixType {
  for (const mod of item.mods) {
    if (mod.section === 'desecrated' && mod.unrevealed) {
      if (mod.affixType) {
        return mod.affixType;
      }
      if (/\bsuffix\b/i.test(mod.rawText)) {
        return 'suffix';
      }
      if (/\bprefix\b/i.test(mod.rawText)) {
        return 'prefix';
      }
    }
  }

  for (const mod of item.mods) {
    if (mod.section === 'desecrated' && mod.affixType) {
      return mod.affixType;
    }
  }

  if (item.affixCounts.emptyPrefixes > 0 && item.affixCounts.emptySuffixes === 0) {
    return 'prefix';
  }
  if (item.affixCounts.emptySuffixes > 0 && item.affixCounts.emptyPrefixes === 0) {
    return 'suffix';
  }

  let prefixVotes = 0;
  let suffixVotes = 0;
  for (const m of matches) {
    if (!m) continue;
    const bare = m.baseStatId.split('|')[0] ?? m.baseStatId;
    if (PREFIX_HINT_STATS.has(bare)) prefixVotes++;
    if (SUFFIX_HINT_STATS.has(bare)) suffixVotes++;
  }
  if (suffixVotes > prefixVotes) {
    return 'suffix';
  }
  return 'prefix';
}

function cloneItemProperties(props: ItemProperties): ItemProperties {
  const cloned: ItemProperties = {
    ...props,
    elementalDamages: props.elementalDamages.map((r) => ({ ...r })),
  };
  if (props.physicalDamage) {
    cloned.physicalDamage = { ...props.physicalDamage };
  }
  if (props.chaosDamage) {
    cloned.chaosDamage = { ...props.chaosDamage };
  }
  if (props.inherentEffects) {
    cloned.inherentEffects = [...props.inherentEffects];
  }
  return cloned;
}

function cloneItemBase(item: PoE2Item): PoE2Item {
  const cloned: PoE2Item = {
    ...item,
    requirements: { ...item.requirements },
    states: { ...item.states },
    properties: cloneItemProperties(item.properties),
    normalizedProperties: { ...item.normalizedProperties },
    mods: item.mods.map((m) => ({ ...m, tags: [...m.tags] })),
    affixCounts: { ...item.affixCounts },
    unparsedLines: [...item.unparsedLines],
  };
  if (item.stackSize) cloned.stackSize = { ...item.stackSize };
  if (item.sockets) cloned.sockets = { ...item.sockets };
  return cloned;
}

function applyModEffectToProperties(
  item: PoE2Item,
  candidateMod: ParsedMod,
  replacedMod: ParsedMod | undefined,
): void {
  const match = candidateMod.statMatch;
  if (!match || match.values.length === 0) {
    item.normalizedProperties = computeNormalizedProperties(item.properties, item.states);
    return;
  }

  const bare = match.baseStatId.split('|')[0] ?? match.baseStatId;
  const props = item.properties;
  const isWeapon = item.category.startsWith('weapon.');
  const isArmour = item.category.startsWith('armour.') && item.category !== 'armour.quiver';

  // If replacing a previously revealed desecrated mod, avoid double-counting only for local numeric additions
  const prevMatch = replacedMod && !replacedMod.unrevealed ? replacedMod.statMatch : null;
  const prevBare = prevMatch ? (prevMatch.baseStatId.split('|')[0] ?? prevMatch.baseStatId) : undefined;

  if (isWeapon) {
    if (
      bare === STAT_IDS.LOCAL_FIRE_FLAT ||
      bare === STAT_IDS.LOCAL_COLD_FLAT ||
      bare === STAT_IDS.LOCAL_LIGHTNING_FLAT ||
      bare === STAT_IDS.ATTACK_FIRE ||
      bare === STAT_IDS.ATTACK_COLD ||
      bare === STAT_IDS.ATTACK_LIGHTNING
    ) {
      if (match.values.length >= 2) {
        props.elementalDamages.push({
          min: match.values[0]!.value,
          max: match.values[1]!.value,
        });
      }
    } else if (bare === STAT_IDS.LOCAL_CHAOS_FLAT) {
      if (match.values.length >= 2) {
        const min = match.values[0]!.value;
        const max = match.values[1]!.value;
        props.chaosDamage = props.chaosDamage
          ? { min: props.chaosDamage.min + min, max: props.chaosDamage.max + max }
          : { min, max };
      }
    } else if (bare === STAT_IDS.LOCAL_PHYS_FLAT && match.values.length >= 2 && props.physicalDamage) {
      let existingPct = 0;
      for (const m of item.mods) {
        if (m.id !== candidateMod.id && m.statMatch?.baseStatId === STAT_IDS.LOCAL_PHYS_PCT) {
          existingPct += m.statMatch.values[0]?.value ?? 0;
        }
      }
      const scale = 1 + (existingPct + props.quality) / 100;
      props.physicalDamage.min = Math.round(props.physicalDamage.min + match.values[0]!.value * scale);
      props.physicalDamage.max = Math.round(props.physicalDamage.max + match.values[1]!.value * scale);
    } else if (bare === STAT_IDS.LOCAL_PHYS_PCT && props.physicalDamage) {
      let oldPct = 0;
      for (const m of item.mods) {
        if (m.id !== candidateMod.id && m.statMatch?.baseStatId === STAT_IDS.LOCAL_PHYS_PCT) {
          oldPct += m.statMatch.values[0]?.value ?? 0;
        }
      }
      const addPct = match.values[0]!.value;
      const oldFactor = Math.max(1, 100 + props.quality + oldPct);
      const newFactor = Math.max(1, 100 + props.quality + oldPct + addPct);
      const ratio = newFactor / oldFactor;
      props.physicalDamage.min = Math.round(props.physicalDamage.min * ratio);
      props.physicalDamage.max = Math.round(props.physicalDamage.max * ratio);
    } else if (bare === STAT_IDS.LOCAL_IAS && props.attacksPerSecond !== undefined) {
      let oldIas = 0;
      for (const m of item.mods) {
        if (m.id !== candidateMod.id && m.statMatch?.baseStatId === STAT_IDS.LOCAL_IAS) {
          oldIas += m.statMatch.values[0]?.value ?? 0;
        }
      }
      const addIas = match.values[0]!.value;
      const ratio = (100 + oldIas + addIas) / Math.max(1, 100 + oldIas);
      props.attacksPerSecond = Math.round(props.attacksPerSecond * ratio * 100) / 100;
    } else if (bare === STAT_IDS.LOCAL_CRIT_FLAT && props.criticalStrikeChance !== undefined) {
      props.criticalStrikeChance =
        Math.round((props.criticalStrikeChance + match.values[0]!.value) * 100) / 100;
    }
  }

  if (isArmour) {
    const val = match.values[0]!.value;
    if (bare === STAT_IDS.LOCAL_ARMOUR_FLAT) {
      props.armour = (props.armour ?? 0) + val;
    } else if (bare === STAT_IDS.LOCAL_EVASION_FLAT) {
      props.evasionRating = (props.evasionRating ?? 0) + val;
    } else if (bare === STAT_IDS.LOCAL_ES_FLAT) {
      props.energyShield = (props.energyShield ?? 0) + val;
    } else if (bare === STAT_IDS.WARD_FLAT_1 || bare === STAT_IDS.WARD_FLAT_2) {
      props.ward = (props.ward ?? 0) + val;
    } else if (bare === STAT_IDS.LOCAL_ARMOUR_PCT && props.armour !== undefined) {
      props.armour = Math.round(props.armour * (1 + val / 100));
    } else if (bare === STAT_IDS.LOCAL_EVASION_PCT && props.evasionRating !== undefined) {
      props.evasionRating = Math.round(props.evasionRating * (1 + val / 100));
    } else if (bare === STAT_IDS.LOCAL_ES_PCT && props.energyShield !== undefined) {
      props.energyShield = Math.round(props.energyShield * (1 + val / 100));
    } else if (bare === STAT_IDS.HYBRID_AR_EV_PCT) {
      if (props.armour !== undefined) props.armour = Math.round(props.armour * (1 + val / 100));
      if (props.evasionRating !== undefined) props.evasionRating = Math.round(props.evasionRating * (1 + val / 100));
    } else if (bare === STAT_IDS.HYBRID_AR_ES_PCT) {
      if (props.armour !== undefined) props.armour = Math.round(props.armour * (1 + val / 100));
      if (props.energyShield !== undefined) props.energyShield = Math.round(props.energyShield * (1 + val / 100));
    } else if (bare === STAT_IDS.HYBRID_EV_ES_PCT) {
      if (props.evasionRating !== undefined) props.evasionRating = Math.round(props.evasionRating * (1 + val / 100));
      if (props.energyShield !== undefined) props.energyShield = Math.round(props.energyShield * (1 + val / 100));
    } else if (bare === STAT_IDS.HYBRID_AR_EV_ES_PCT) {
      if (props.armour !== undefined) props.armour = Math.round(props.armour * (1 + val / 100));
      if (props.evasionRating !== undefined) props.evasionRating = Math.round(props.evasionRating * (1 + val / 100));
      if (props.energyShield !== undefined) props.energyShield = Math.round(props.energyShield * (1 + val / 100));
    } else if (bare === STAT_IDS.SPIRIT_GLOBAL || bare === STAT_IDS.SPIRIT_LOCAL) {
      if (prevBare !== bare) {
        props.spirit = (props.spirit ?? 0) + val;
      }
    }
  }

  item.normalizedProperties = computeNormalizedProperties(props, item.states);
}

function updateAffixCountsAfterInjection(
  counts: AffixCounts,
  affixType: AffixType,
  replacedExistingSlot: boolean,
): AffixCounts {
  if (replacedExistingSlot) {
    return { ...counts };
  }
  const prefixes = counts.prefixes + (affixType === 'prefix' ? 1 : 0);
  const suffixes = counts.suffixes + (affixType === 'suffix' ? 1 : 0);
  const emptyPrefixes = Math.max(0, counts.emptyPrefixes - (affixType === 'prefix' ? 1 : 0));
  const emptySuffixes = Math.max(0, counts.emptySuffixes - (affixType === 'suffix' ? 1 : 0));
  const totalAffixes = counts.totalAffixes + 1;
  const emptyAffixes = Math.max(0, counts.emptyAffixes - 1);
  return {
    ...counts,
    prefixes,
    suffixes,
    emptyPrefixes,
    emptySuffixes,
    totalAffixes,
    emptyAffixes,
  };
}

function sumGlobalStat(item: PoE2Item, targetBaseIds: ReadonlySet<string>): number {
  let sum = 0;
  for (const mod of item.mods) {
    if (!mod.statMatch) continue;
    const bare = mod.statMatch.baseStatId.split('|')[0] ?? mod.statMatch.baseStatId;
    if (targetBaseIds.has(bare) && mod.statMatch.values[0]) {
      sum += mod.statMatch.values[0].value;
    }
  }
  return sum;
}

export function computeAggregatedStats(item: PoE2Item): WellOfSoulsAggregatedStats {
  const pseudo = evaluatePseudoMods(item);
  const pseudoMap = new Map(pseudo.pseudoMods.map((p) => [p.id, p.value]));
  const np = item.normalizedProperties;

  const globalArmour = sumGlobalStat(item, new Set([STAT_IDS.GLOBAL_ARMOUR_FLAT]));
  const globalEvasion = sumGlobalStat(item, new Set([STAT_IDS.GLOBAL_EVASION_FLAT]));
  const globalEs = sumGlobalStat(item, new Set([STAT_IDS.GLOBAL_ES_FLAT]));

  return {
    pDPS: np.normalizedPdps ?? np.pdps ?? 0,
    eDPS: np.edps ?? 0,
    DPS: np.normalizedTotalDps ?? np.totalDps ?? 0,
    totalLife: pseudoMap.get('pseudo.pseudo_total_life') ?? 0,
    totalMana: pseudoMap.get('pseudo.pseudo_total_mana') ?? 0,
    totalEleRes: pseudoMap.get('pseudo.pseudo_total_elemental_resistance') ?? 0,
    totalChaosRes: pseudoMap.get('pseudo.pseudo_total_chaos_resistance') ?? 0,
    armour: (np.normalizedArmour ?? np.armour ?? 0) + globalArmour,
    evasion: (np.normalizedEvasionRating ?? np.evasionRating ?? 0) + globalEvasion,
    energyShield: (np.normalizedEnergyShield ?? np.energyShield ?? 0) + globalEs,
    spirit: np.spirit ?? sumGlobalStat(item, new Set([STAT_IDS.SPIRIT_GLOBAL, STAT_IDS.SPIRIT_LOCAL])),
    attackPhysDmg: pseudoMap.get('pseudo.pseudo_adds_physical_damage_to_attacks') ?? 0,
    attackEleDmg: pseudoMap.get('pseudo.pseudo_adds_elemental_damage_to_attacks') ?? 0,
    attackChaosDmg: pseudoMap.get('pseudo.pseudo_adds_damage_to_attacks')
      ? Math.max(
          0,
          (pseudoMap.get('pseudo.pseudo_adds_damage_to_attacks') ?? 0) -
            (pseudoMap.get('pseudo.pseudo_adds_physical_damage_to_attacks') ?? 0) -
            (pseudoMap.get('pseudo.pseudo_adds_elemental_damage_to_attacks') ?? 0),
        )
      : 0,
    movementSpeed: pseudoMap.get('pseudo.pseudo_increased_movement_speed') ?? 0,
    rarity: pseudoMap.get('pseudo.pseudo_increased_item_found_rarity') ?? 0,
  };
}

function formatDeltaNum(val: number): string {
  const rounded = Math.round(val * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
}

function buildStatDeltas(
  before: WellOfSoulsAggregatedStats,
  after: WellOfSoulsAggregatedStats,
  statMatch: StatMatch | null,
  locale: CoreLocale = DEFAULT_CORE_LOCALE,
): WellOfSoulsStatDelta[] {
  const isFr = locale === 'fr';
  const specs: Array<{
    key: keyof WellOfSoulsAggregatedStats;
    label: string;
    unit?: string;
    suppressIf?: boolean;
  }> = [
    { key: 'pDPS', label: 'pDPS' },
    { key: 'eDPS', label: 'eDPS' },
    {
      key: 'DPS',
      label: 'DPS',
      suppressIf: Math.abs(after.pDPS - before.pDPS) > 0.05 || Math.abs(after.eDPS - before.eDPS) > 0.05,
    },
    { key: 'totalLife', label: isFr ? 'Vie' : 'Life' },
    { key: 'totalEleRes', label: isFr ? 'Rés. Élem.' : 'Ele Res', unit: '%' },
    { key: 'totalChaosRes', label: isFr ? 'Rés. Chaos' : 'Chaos Res', unit: '%' },
    { key: 'armour', label: isFr ? 'Armure' : 'Armour' },
    { key: 'evasion', label: 'Evasion' },
    { key: 'energyShield', label: 'ES' },
    { key: 'spirit', label: 'Spirit' },
    { key: 'movementSpeed', label: isFr ? 'Vit. Dépl.' : 'Move Spd', unit: '%' },
    { key: 'rarity', label: isFr ? 'Rareté' : 'Rarity', unit: '%' },
    { key: 'attackEleDmg', label: isFr ? 'Dégâts Élem.' : 'Ele Dmg' },
    { key: 'attackPhysDmg', label: isFr ? 'Dégâts Phys.' : 'Phys Dmg' },
    { key: 'attackChaosDmg', label: isFr ? 'Dégâts Chaos' : 'Chaos Dmg' },
    { key: 'totalMana', label: 'Mana' },
  ];

  const deltas: WellOfSoulsStatDelta[] = [];
  for (const spec of specs) {
    if (spec.suppressIf) continue;
    const diff = after[spec.key] - before[spec.key];
    if (Math.abs(diff) < 0.05) {
      continue;
    }
    const sign = diff > 0 ? '+' : '';
    const unit = spec.unit ?? '';
    deltas.push({
      key: spec.key,
      label: spec.label,
      delta: Math.round(diff * 100) / 100,
      formatted: `${sign}${formatDeltaNum(diff)}${unit} ${spec.label}`,
    });
  }

  // Fallback for stats not covered by the aggregate buckets (e.g. +Gem Level, Crit, Leech)
  if (deltas.length === 0 && statMatch && statMatch.values.length > 0) {
    const scalar = getScalarFromMatch(statMatch);
    if (scalar !== null && Math.abs(scalar) >= 0.05) {
      const sign = scalar > 0 ? '+' : '';
      const shortTemplate = statMatch.templateText
        .replace(TIME_LOST_PREFIX_RE, '')
        .replace(/\+#|#%?|to maximum |increased |of all |Skills/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      const shortLabel = shortTemplate.length > 22 ? `${shortTemplate.slice(0, 21)}…` : shortTemplate;
      deltas.push({
        key: statMatch.baseStatId,
        label: shortLabel || 'Stat',
        delta: scalar,
        formatted: `${sign}${formatDeltaNum(scalar)} ${shortLabel || 'Stat'}`,
      });
    }
  }

  return deltas;
}

function normalizeWellStatMatchToExplicit(match: StatMatch | null): StatMatch | null {
  if (!match) {
    return null;
  }
  if (!match.statId.startsWith('desecrated.')) {
    return match;
  }
  return {
    ...match,
    statId: `explicit.${match.statId.slice('desecrated.'.length)}`,
    category: 'explicit',
  };
}

function normalizeWellStatId(statId: string): string {
  return statId.startsWith('desecrated.')
    ? `explicit.${statId.slice('desecrated.'.length)}`
    : statId;
}

/**
 * Cleans OCR-scanned Well of Souls mod lines, resolves them via `StatMatcher`,
 * scores each choice with `metaWeights`, clones and simulates the resulting item
 * (recomputing pDPS/eDPS/DPS/Life/Res/Defences and net stat deltas), and ranks
 * the 3 choices by descending `metaScore`.
 */
export function evaluateWellOfSoulsOptions(
  item: PoE2Item,
  rawLines: string[],
  statMatcher: StatMatcher,
  metaWeights: MetaWeights = DEFAULT_META_WEIGHTS,
  locale: CoreLocale = DEFAULT_CORE_LOCALE,
): WellOfSoulsEvaluation {
  const isFr = locale === 'fr';
  const cleanedLines = rawLines.map((raw) => ({
    raw,
    cleaned: cleanOcrModLine(raw),
  }));

  const matches = cleanedLines.map(({ cleaned }) => {
    if (!cleaned) {
      return null;
    }
    const explicitMatch = statMatcher.matchTextFuzzy(cleaned, {
      sectionCategory: 'explicit',
      itemCategory: item.category,
    });
    const desecratedMatch = statMatcher.matchTextFuzzy(cleaned, {
      sectionCategory: 'desecrated',
      itemCategory: item.category,
    });

    let chosen: StatMatch | null = null;
    if (explicitMatch && desecratedMatch) {
      const inputIsTimeLost = TIME_LOST_PREFIX_RE.test(cleaned);
      const expIsTimeLost = TIME_LOST_PREFIX_RE.test(explicitMatch.templateText);
      const desIsTimeLost = TIME_LOST_PREFIX_RE.test(desecratedMatch.templateText);
      if (inputIsTimeLost && desIsTimeLost && !expIsTimeLost) {
        chosen = desecratedMatch;
      } else if (inputIsTimeLost && expIsTimeLost && !desIsTimeLost) {
        chosen = explicitMatch;
      } else if (desecratedMatch.matchConfidence > explicitMatch.matchConfidence + 0.02) {
        chosen = desecratedMatch;
      } else {
        chosen = explicitMatch;
      }
    } else {
      chosen = explicitMatch ?? desecratedMatch;
    }

    return normalizeWellStatMatchToExplicit(chosen);
  });

  const slotAffixType = inferDesecratedSlotAffixType(item, matches);
  const categoryTagWeights = metaWeights.slotTagWeights[item.category] ?? {};

  // Build baseline item without any unrevealed/existing desecrated mod if replacing an existing slot
  const baselineItem = cloneItemBase(item);
  const existingDesecratedIdx = baselineItem.mods.findIndex(
    (m) =>
      m.section === 'desecrated' &&
      (m.unrevealed || m.affixType === slotAffixType || baselineItem.mods.filter((x) => x.section === 'desecrated').length === 1),
  );
  const replacedMod = existingDesecratedIdx >= 0 ? baselineItem.mods[existingDesecratedIdx] : undefined;
  if (replacedMod && !replacedMod.unrevealed) {
    // Compare against the item before revealing (without the old desecrated mod)
    baselineItem.mods.splice(existingDesecratedIdx, 1);
  }
  const beforeStats = computeAggregatedStats(baselineItem);
  const baselineRanking = rankItemMods(baselineItem, { metaWeights });
  const baselineDominant = baselineRanking.dominantArchetype ?? null;
  const baselineSynergy = computeItemSynergies(
    baselineItem,
    baselineRanking.rankedMods.map((rm) => ({ mod: rm.mod, score: rm.score })),
    metaWeights,
  );

  const evaluated: WellOfSoulsOption[] = cleanedLines.map((entry, idx) => {
    const statMatch = matches[idx] ?? null;
    const { tier, roll } = calculateModTier(
      statMatch,
      item.category,
      item.itemLevel,
      item.typeLine,
    );
    const tags = statMatch
      ? classifyStatTagFamilies(statMatch.baseStatId, statMatch.templateText)
      : [];

    const simulatedItem = cloneItemBase(item);
    simulatedItem.states.desecrated = true;

    const targetIdx = simulatedItem.mods.findIndex(
      (m) =>
        m.section === 'desecrated' &&
        (m.unrevealed || m.affixType === slotAffixType),
    );
    const fallbackIdx =
      targetIdx >= 0
        ? targetIdx
        : simulatedItem.mods.findIndex((m) => m.section === 'desecrated');

    const replaced = fallbackIdx >= 0 ? simulatedItem.mods[fallbackIdx] : undefined;
    const groupId =
      replaced?.affixGroupId ??
      (simulatedItem.mods.reduce((max, m) => Math.max(max, m.affixGroupId), 0) + 1);

    const candidateMod: ParsedMod = {
      id: replaced?.id ?? `mod:well:${idx}`,
      affixGroupId: groupId,
      section: 'desecrated',
      affixType: slotAffixType,
      tags,
      rawText: entry.cleaned || entry.raw,
      statMatch,
      unmet: false,
    };
    if (tier !== undefined) candidateMod.tier = tier;
    if (roll !== undefined) candidateMod.roll = roll;

    let score = 0;
    let explanation: ModScoreExplanation | null = null;
    let baseScore = 0;
    if (statMatch) {
      const scored = scoreMod(
        candidateMod,
        categoryTagWeights,
        metaWeights.statOverrides,
        item.itemLevel,
        item.category,
      );
      baseScore = scored.score;
      score = scored.score;
      explanation = scored.explanation;
    }

    if (fallbackIdx >= 0) {
      simulatedItem.mods[fallbackIdx] = candidateMod;
    } else {
      simulatedItem.mods.push(candidateMod);
    }

    simulatedItem.affixCounts = updateAffixCountsAfterInjection(
      simulatedItem.affixCounts,
      slotAffixType,
      fallbackIdx >= 0,
    );
    applyModEffectToProperties(simulatedItem, candidateMod, replaced);

    const afterStats = computeAggregatedStats(simulatedItem);
    const statDeltas = buildStatDeltas(beforeStats, afterStats, statMatch, locale);
    const simulatedRanking = rankItemMods(simulatedItem, { metaWeights });

    let synergyDelta = 0;
    let synergyReason = '';
    let synergyKind: SynergyKind = 'neutral';
    if (statMatch) {
      const rankedCandidate = simulatedRanking.rankedMods.find(
        (rm) => rm.mod.id === candidateMod.id,
      );
      if (rankedCandidate) {
        score = rankedCandidate.score;
        explanation = rankedCandidate.explanation;
        synergyDelta = rankedCandidate.explanation.synergyDelta ?? 0;
        synergyReason = rankedCandidate.explanation.synergyReason ?? '';
        synergyKind = rankedCandidate.explanation.synergyKind ?? 'neutral';

        if (synergyKind === 'neutral' && baselineDominant !== null) {
          const baselineAxisScore = baselineSynergy.archetypeScores[baselineDominant];
          if (baseScore < baselineAxisScore) {
            const forced = computeItemSynergies(
              simulatedItem,
              simulatedRanking.rankedMods.map((rm) => ({
                mod: rm.mod,
                score: rm.mod.id === candidateMod.id ? baseScore : rm.score,
              })),
              metaWeights,
              { forcedDominantArchetype: baselineDominant },
            );
            const forcedSyn = forced.byModId[candidateMod.id];
            if (forcedSyn && forcedSyn.synergyDelta !== 0) {
              synergyDelta = forcedSyn.synergyDelta;
              synergyReason = forcedSyn.synergyReason;
              synergyKind = forcedSyn.synergyKind;
              score = Math.round((baseScore + synergyDelta + Number.EPSILON) * 10_000) / 10_000;
              explanation = {
                ...explanation,
                synergyDelta,
                synergyKind,
                ...(synergyReason ? { synergyReason } : {}),
              };
            }
          }
        }
      }
    }

    const prefixChar = slotAffixType === 'prefix' ? 'P' : 'S';
    const sideLabel = slotAffixType === 'prefix' ? 'Prefix' : 'Suffix';
    const isTimeLost = Boolean(
      statMatch && TIME_LOST_PREFIX_RE.test(statMatch.templateText),
    );
    const tierLabel = tier ? `${prefixChar}${tier.current}` : prefixChar;
    const tierTooltip = tier
      ? tier.count === 1
        ? `${sideLabel} ${prefixChar}${tier.current} (${isFr ? 'palier unique' : 'single tier'})`
        : `${sideLabel} ${prefixChar}${tier.current}${tier.count ? `/${tier.count}` : ''}`
      : isTimeLost || item.category === 'jewel'
        ? isFr
          ? `${sideLabel} — palier unique / non applicable (${item.typeLine || 'Jewel'})`
          : `${sideLabel} — single tier / not applicable (${item.typeLine || 'Jewel'})`
        : isFr
          ? `${sideLabel} — palier exact non disponible pour ce mod`
          : `${sideLabel} — exact tier unavailable for this mod`;

    return {
      index: idx,
      rank: idx + 1,
      rawText: entry.raw,
      cleanedText: entry.cleaned,
      resolved: statMatch !== null,
      affixType: slotAffixType,
      statMatch,
      tier: tier ?? null,
      tierLabel,
      tierTooltip,
      tags,
      metaScore: score,
      synergyDelta,
      synergyReason,
      synergyKind,
      scoreExplanation: explanation,
      isRecommended: false,
      statDeltas,
      beforeStats,
      afterStats,
      simulatedItem,
      simulatedRanking,
    };
  });

  evaluated.sort((a, b) => b.metaScore - a.metaScore || a.index - b.index);

  for (let i = 0; i < evaluated.length; i++) {
    const opt = evaluated[i]!;
    opt.rank = i + 1;
    opt.isRecommended = i === 0 && opt.resolved && opt.metaScore >= WELL_RECOMMENDED_MIN_SCORE;
  }

  const recommendedOption = evaluated[0]?.isRecommended ? evaluated[0] : null;

  return {
    slotAffixType,
    options: evaluated,
    recommendedOption,
  };
}

export interface BuildWellSimulatedOverridesOptions {
  baseItem: PoE2Item;
  option: WellOfSoulsOption;
  baseOverrides: FilterOverride[];
  baseFuzzyPct: number;
  baseRanking?: ItemRankingResult;
  /** Optional explicit tolerance for the added candidate mod (defaults to -10% when baseFuzzyPct is 0) */
  candidateFuzzyPct?: number;
}

const WELL_EQUIPMENT_PROP_KEYS: EquipmentPropertyKey[] = [
  'PDPS',
  'EDPS',
  'DPS',
  'Armour',
  'EvasionRating',
  'EnergyShield',
  'Ward',
  'Spirit',
  'AttacksPerSecond',
  'CriticalStrikeChance',
];

function applyWellFuzzyMin(value: number, fuzzyPct: number, decimalPrecision = false): number {
  const pct = Math.min(0.99, Math.max(0, fuzzyPct));
  if (decimalPrecision) {
    const factor = value >= 0 ? 1 - pct : 1 + pct;
    return Math.floor((value * factor + Number.EPSILON) * 100) / 100;
  }
  if (value >= 0) {
    const floored = Math.floor(value * (1 - pct));
    if (value >= 1 && floored < 1) {
      return 1;
    }
    return floored;
  }
  return Math.floor(value * (1 + pct));
}

function getItemEquipmentPropertyValue(item: PoE2Item, key: EquipmentPropertyKey): number {
  const np = item.normalizedProperties;
  switch (key) {
    case 'PDPS':
      return np.normalizedPdps ?? np.pdps ?? 0;
    case 'EDPS':
      return np.edps ?? 0;
    case 'DPS':
      return np.normalizedTotalDps ?? np.totalDps ?? 0;
    case 'Armour':
      return np.normalizedArmour ?? np.armour ?? 0;
    case 'EvasionRating':
      return np.normalizedEvasionRating ?? np.evasionRating ?? 0;
    case 'EnergyShield':
      return np.normalizedEnergyShield ?? np.energyShield ?? 0;
    case 'Ward':
      return np.normalizedWard ?? np.ward ?? 0;
    case 'Spirit':
      return np.spirit ?? 0;
    case 'AttacksPerSecond':
      return np.attacksPerSecond ?? 0;
    case 'CriticalStrikeChance':
      return np.criticalStrikeChance ?? 0;
  }
}

/**
 * Builds Trade2 `FilterOverride[]` for a simulated Well of Souls option based strictly
 * on the user's currently active overlay filters (`baseOverrides`):
 * - Keeps checked/unchecked base filters and their bounds untouched.
 * - Updates any active parent pseudo-mod (`pseudo_total_life`, `pseudo_total_elemental_resistance`, ...)
 *   or active equipment property (`PDPS`, `EDPS`, `DPS`, defences) when the candidate mod feeds it.
 * - Otherwise adds the unveiled candidate mod directly.
 * - Uses `-10%` fuzzy margin on the added candidate delta/value when `baseFuzzyPct === 0`,
 *   or respects `baseFuzzyPct` when the user already picked `-5%` / `-10%` / `-15%`.
 * - Explicitly disables any auto-selected filters in `option.simulatedRanking` not present in `baseOverrides`.
 */
export function buildWellSimulatedOverrides(
  options: BuildWellSimulatedOverridesOptions,
): FilterOverride[] {
  const { baseItem, option, baseOverrides, baseFuzzyPct, baseRanking } = options;
  const candidateFuzzyPct =
    options.candidateFuzzyPct !== undefined
      ? Math.min(0.99, Math.max(0, options.candidateFuzzyPct))
      : baseFuzzyPct > 0
        ? Math.min(0.99, baseFuzzyPct)
        : 0.1;

  const resultMap = new Map<string, FilterOverride>();
  for (const ov of baseOverrides) {
    const normalizedId = normalizeWellStatId(ov.id);
    resultMap.set(normalizedId, { ...ov, id: normalizedId });
  }

  const candidateMod = option.simulatedItem.mods.find(
    (m) =>
      m.section === 'desecrated' &&
      !m.unrevealed &&
      (!option.statMatch ||
        (m.statMatch && normalizeWellStatId(m.statMatch.statId) === normalizeWellStatId(option.statMatch.statId))),
  );
  const candidateValues = candidateMod?.statMatch?.values ?? option.statMatch?.values ?? [];
  const candidateScalar =
    candidateValues.length >= 2
      ? (candidateValues[0]!.value + candidateValues[1]!.value) / 2
      : candidateValues[0]?.value;
  const normalizedCandidateStatId = option.statMatch
    ? normalizeWellStatId(option.statMatch.statId)
    : undefined;

  const basePseudos = baseRanking?.pseudoEvaluation.pseudoMods ?? evaluatePseudoMods(baseItem).pseudoMods;
  const basePseudoValueMap = new Map<string, number>();
  for (const pseudo of basePseudos) {
    basePseudoValueMap.set(pseudo.id, pseudo.value);
  }

  const baseModStatIdByModId = new Map<string, string>();
  for (const m of baseItem.mods) {
    if (m.statMatch?.statId) {
      baseModStatIdByModId.set(m.id, normalizeWellStatId(m.statMatch.statId));
    }
  }

  let coveredByActiveParent = false;

  for (const simPseudo of option.simulatedRanking.pseudoEvaluation.pseudoMods) {
    const fedByCandidate = Boolean(
      (candidateMod && simPseudo.sourceModIds.includes(candidateMod.id)) ||
        (normalizedCandidateStatId &&
          simPseudo.sourceHashes.some((h) => normalizeWellStatId(h) === normalizedCandidateStatId)),
    );
    if (!fedByCandidate) {
      continue;
    }
    const existingOv = resultMap.get(simPseudo.id);
    if (existingOv) {
      if (existingOv.enabled !== true) {
        continue;
      }
      const prevVal = basePseudoValueMap.get(simPseudo.id) ?? 0;
      const delta = simPseudo.value - prevVal;
      if (delta > 0) {
        if (typeof existingOv.min === 'number' && Number.isFinite(existingOv.min)) {
          existingOv.min = existingOv.min + applyWellFuzzyMin(delta, candidateFuzzyPct);
        } else {
          existingOv.min = applyWellFuzzyMin(simPseudo.value, candidateFuzzyPct);
        }
        coveredByActiveParent = true;
      }
      continue;
    }

    // Newly created visible pseudo-mod (e.g., pseudo_total_life when base ring had 0 life)
    if (!simPseudo.hidden && simPseudo.value > 0) {
      const hasExplicitlyDisabledSource = simPseudo.sourceModIds.some((modId) => {
        if (candidateMod && modId === candidateMod.id) {
          return false;
        }
        const srcStatId = baseModStatIdByModId.get(modId);
        return srcStatId !== undefined && resultMap.get(srcStatId)?.enabled === false;
      });
      if (!hasExplicitlyDisabledSource) {
        resultMap.set(simPseudo.id, {
          id: simPseudo.id,
          enabled: true,
          min: applyWellFuzzyMin(simPseudo.value, candidateFuzzyPct),
        });
        coveredByActiveParent = true;
      }
    }
  }

  for (const propKey of WELL_EQUIPMENT_PROP_KEYS) {
    const link = option.simulatedRanking.pseudoEvaluation.propertyLinks[propKey];
    const feedsLink = Boolean(
      link &&
        ((candidateMod && link.sourceModIds.includes(candidateMod.id)) ||
          (normalizedCandidateStatId &&
            link.sourceHashes.some((h) => normalizeWellStatId(h) === normalizedCandidateStatId))),
    );
    const prevProp = getItemEquipmentPropertyValue(baseItem, propKey);
    const nextProp = getItemEquipmentPropertyValue(option.simulatedItem, propKey);
    const delta = nextProp - prevProp;
    if (!feedsLink && delta <= 0.05) {
      continue;
    }
    const existingOv = resultMap.get(propKey);
    if (!existingOv || existingOv.enabled !== true) {
      continue;
    }
    if (delta > 0) {
      const isDecimal = propKey === 'AttacksPerSecond' || propKey === 'CriticalStrikeChance';
      if (typeof existingOv.min === 'number' && Number.isFinite(existingOv.min)) {
        const added = applyWellFuzzyMin(delta, candidateFuzzyPct, isDecimal);
        existingOv.min = isDecimal
          ? Math.round((existingOv.min + added) * 100) / 100
          : existingOv.min + added;
      } else {
        existingOv.min = applyWellFuzzyMin(nextProp, candidateFuzzyPct, isDecimal);
      }
      coveredByActiveParent = true;
    }
  }

  if (!coveredByActiveParent && normalizedCandidateStatId) {
    const existingCandidate = resultMap.get(normalizedCandidateStatId);
    if (existingCandidate) {
      existingCandidate.enabled = true;
      if (candidateScalar !== undefined) {
        if (typeof existingCandidate.min === 'number' && Number.isFinite(existingCandidate.min)) {
          existingCandidate.min =
            existingCandidate.min + applyWellFuzzyMin(candidateScalar, candidateFuzzyPct);
        } else {
          existingCandidate.min = applyWellFuzzyMin(candidateScalar, candidateFuzzyPct);
        }
      }
    } else {
      const candOv: FilterOverride = {
        id: normalizedCandidateStatId,
        enabled: true,
      };
      if (candidateScalar !== undefined) {
        candOv.min = applyWellFuzzyMin(candidateScalar, candidateFuzzyPct);
      }
      resultMap.set(normalizedCandidateStatId, candOv);
    }
  }

  // Prevent any auto-selected filter on `simulatedRanking` from sneaking in if absent from `baseOverrides`
  for (const sf of option.simulatedRanking.selectedFilters) {
    const normalizedSfId = normalizeWellStatId(sf.id);
    if (!resultMap.has(normalizedSfId)) {
      resultMap.set(normalizedSfId, { id: normalizedSfId, enabled: false });
    }
  }

  return Array.from(resultMap.values());
}
