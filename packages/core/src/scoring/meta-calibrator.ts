import type { TradeStatCategory } from '../data/trade-data.js';
import { StatMatcher, type StatSectionCategory } from '../parser/stat-matcher.js';
import type { TradeListing, TradeListingItemDetails } from '../trade/trade-client.js';
import { DEFAULT_META_WEIGHTS } from './default-meta-weights.js';
import {
  META_OVERRIDE_CALIBRATED_MAX,
  META_OVERRIDE_CALIBRATED_MIN,
  META_SYNERGY_MAX,
  META_SYNERGY_MIN,
  META_WEIGHT_MAX,
  META_WEIGHT_MIN,
  clampMetaWeight,
  validateMetaWeights,
  type MetaOverridesFile,
  type MetaSampleSummary,
  type MetaSlotSampleCount,
  type MetaWeights,
} from './meta-weights-schema.js';

export type MetaCalibrationTier = 'stratified' | 'standard' | 'premium';
export type MetaSubTier = 'classic' | 'premium';

export const DEFAULT_HIGH_MIN_DIV = 3;
export const DEFAULT_PREMIUM_MIN_DIV = 10;
export const DEFAULT_HIGH_MAX_DIV = 50;
export const DEFAULT_MAX_SNAPSHOT_AGE_DAYS = 14;

/** Slots with lower price ceilings that use a single High band (`highMin..highMax`) instead of stratified Classic/Premium sub-tiers. */
export const NON_STRATIFIED_HIGH_SLOTS: ReadonlySet<string> = new Set([
  'sanctum.relic',
  'flask.charm',
  'map.tablet',
  'flask.life',
  'flask.mana',
  'map.waystone',
]);

export function isStratifiedEligibleSlot(slot: string): boolean {
  return !NON_STRATIFIED_HIGH_SLOTS.has(slot);
}

export interface MetaTaggedListing extends TradeListing {
  metaSubTier?: MetaSubTier;
}

export interface StratifiedSampleBreakdown {
  classic: number;
  premium: number;
  backfilledFromClassic: number;
  duplicatesRemoved: number;
}

export interface BuildStratifiedHighSampleInput {
  slot: string;
  sampleSize: number;
  classicListings: readonly TradeListing[];
  premiumListings: readonly TradeListing[];
  /** Maximum listings kept per seller account across the combined High pool (default: 1; <= 0 disables cap) */
  maxItemsPerSeller?: number;
}

export interface BuildStratifiedHighSampleResult {
  items: MetaTaggedListing[];
  breakdown: StratifiedSampleBreakdown;
}

export interface MetaSlotCollectionParams {
  sampleSize: number;
  highMinDiv: number;
  premiumMinDiv?: number;
  highMaxDiv: number;
  minIlvl: number;
  tier?: MetaCalibrationTier;
}

export interface MetaSlotSample {
  slot: string;
  highTierItems: MetaTaggedListing[];
  lowTierItems: MetaTaggedListing[];
  highTotalHits?: number;
  lowTotalHits?: number;
  highBreakdown?: StratifiedSampleBreakdown;
  collectedAt?: string;
  completed?: boolean;
  collectionParams?: MetaSlotCollectionParams;
}

export interface MetaSnapshotSlotMergeStats {
  highRaw: number;
  lowRaw: number;
  highDuplicatesRemoved: number;
  lowDuplicatesRemoved: number;
  highClassicCount?: number;
  highPremiumCount?: number;
  highBackfilledCount?: number;
}

export interface MetaSnapshotMergeInfo {
  snapshotCount: number;
  snapshotDates: string[];
  rawHighItems: number;
  rawLowItems: number;
  duplicatesRemoved: number;
  duplicateRatePct: number;
  highClassicCount?: number;
  highPremiumCount?: number;
  highBackfilledCount?: number;
  skippedOldCount?: number;
  perSlot?: Record<string, MetaSnapshotSlotMergeStats>;
}

export interface MergeMetaSnapshotsOptions {
  /** Maximum listings kept per seller account per `(slot, tier)` (default: 1; <= 0 disables cap) */
  maxItemsPerSeller?: number;
  /** Ignore snapshots older than this many days (default: 14; <= 0 disables age filter) */
  maxAgeDays?: number;
  /** Reference timestamp in ms for age checks (default: Date.now()) */
  nowMs?: number;
  /** Optional callback invoked when a snapshot is skipped (e.g. too old) */
  onWarning?: (message: string) => void;
}

export interface MetaSyncSnapshot {
  version?: 1;
  league: string;
  collectedAt: string;
  generatedAt?: string;
  highMinDiv?: number;
  premiumMinDiv?: number;
  highMaxDiv?: number;
  lowMaxEx?: number;
  tier?: MetaCalibrationTier;
  mergeInfo?: MetaSnapshotMergeInfo;
  slots: Record<string, MetaSlotSample>;
}

export interface MetaCalibrationOptions {
  statMatcher?: StatMatcher;
  tradeStats?: TradeStatCategory[];
  /** Explicit minimum total occurrences (`highCount + lowCount`); when omitted, scales dynamically via `max(5, round(effectiveN * 0.08))` */
  minSupport?: number;
  /** Minimum total items (`highCount + lowCount`) required to calibrate a distinct-mod tag pair synergy (default: `max(8, slotMinSupport)`) */
  minPairSupport?: number;
  /** Maximum listings kept per seller account within each tier slice (default: 1; <= 0 disables cap) */
  maxItemsPerSeller?: number;
  /** Laplace smoothing constant epsilon (default: 0.05) */
  epsilon?: number;
  /** Override additive adjustment factor alpha for both statOverrides and slotTagWeights */
  alpha?: number;
  /** Additive adjustment factor for statOverrides: clamp(prior + statAlpha * measured, -3.0, 4.0) (default: 0.40) */
  statAlpha?: number;
  /** Additive adjustment factor for slotTagWeights: clamp(prior + tagAlpha * measured, -3.0, 4.0) (default: 0.50) */
  tagAlpha?: number;
  /** Multiplier converting log2 lift into calibrated statOverride (default: 0.85) */
  liftOverrideScale?: number;
  /** Multiplier converting family log2 lift into tag weight (default: 0.85) */
  liftTagScale?: number;
  /** Minimum |lift| required for un-priored stats/tags to be emitted (default: 0.45) */
  minDiscriminantLift?: number;
  /** Optional manual overrides applied on top of calibrated results */
  manualOverrides?: MetaOverridesFile;
  /** Override output timestamp */
  generatedAt?: string;
  /** Mod sections to inspect on TradeListing.itemDetails */
  sections?: readonly StatSectionCategory[];
  /** Optional notes string */
  notes?: string;
}

export interface MetaStatLiftEntry {
  statId: string;
  label: string;
  tagFamilies: string[];
  highCount: number;
  lowCount: number;
  highRate: number;
  lowRate: number;
  lift: number;
  shrinkage: number;
  medianHigh?: number;
  medianLow?: number;
  magnitudeBonus: number;
  combinedScore: number;
  priorOverride: number;
  calibratedOverride: number;
  deltaVsPrior: number;
}

export interface MetaSlotTagDelta {
  tag: string;
  prior: number;
  measured: number;
  finalWeight: number;
  delta: number;
}

export interface MetaSlotSynergyEntry {
  pair: string;
  highCount: number;
  lowCount: number;
  highRate: number;
  lowRate: number;
  lift: number;
  delta: number;
}

export interface MetaSlotReport {
  slot: string;
  highSampleSize: number;
  lowSampleSize: number;
  highRawSampleSize: number;
  lowRawSampleSize: number;
  highDuplicatesRemoved: number;
  lowDuplicatesRemoved: number;
  highClassicCount?: number;
  highPremiumCount?: number;
  highBackfilledCount?: number;
  minSupportUsed: number;
  highTotalHits?: number;
  lowTotalHits?: number;
  statsAnalyzed: number;
  topRising: MetaStatLiftEntry[];
  topFalling: MetaStatLiftEntry[];
  tagDeltas: MetaSlotTagDelta[];
  topSynergies?: MetaSlotSynergyEntry[];
  topAntiSynergies?: MetaSlotSynergyEntry[];
}

export interface WaystoneMetricLift {
  metric:
    | 'itemQuantity'
    | 'itemRarity'
    | 'packSize'
    | 'rareMonsters'
    | 'magicMonsters'
    | 'waystoneDropChance'
    | 'revives'
    | 'monsterLevel'
    | 'deliriumPct'
    | 'corrupted';
  label: string;
  highAvg: number;
  lowAvg: number;
  highPresenceRate: number;
  lowPresenceRate: number;
  lift: number;
  calibratedWeight: number;
}

export interface WaystoneCalibrationSummary {
  slot: 'map.waystone';
  highSampleSize: number;
  lowSampleSize: number;
  highTotalHits?: number;
  lowTotalHits?: number;
  metrics: WaystoneMetricLift[];
}

export interface MetaCalibrationReport {
  league: string;
  generatedAt: string;
  alpha: number;
  minSupport: number;
  epsilon: number;
  totalHighItems: number;
  totalLowItems: number;
  snapshotCount: number;
  snapshotDates: string[];
  rawTotalItems: number;
  duplicatesRemoved: number;
  duplicateRatePct: number;
  highClassicCount?: number;
  highPremiumCount?: number;
  highBackfilledCount?: number;
  slots: MetaSlotReport[];
  waystoneSummary?: WaystoneCalibrationSummary;
}

export interface MetaCalibrationResult {
  weights: MetaWeights;
  report: MetaCalibrationReport;
}

const DEFAULT_CALIBRATION_SECTIONS: readonly StatSectionCategory[] = [
  'explicit',
  'fractured',
  'desecrated',
  'crafted',
  'implicit',
  'sanctum',
];

// Slots whose implicits are intrinsic to the base type (`useBaseType = true`),
// so calibrating implicits would pollute explicit affix `statOverrides` (e.g. "Used when you become Frozen").
const EXCLUDED_IMPLICIT_CALIBRATION_SLOTS = new Set(['flask.charm', 'map.tablet']);

const PROTECTED_JEWEL_HYBRID_OFFENSIVE_TAGS = new Set([
  'Damage',
  'Attack',
  'Elemental',
  'Physical',
  'Caster',
  'Critical',
  'Speed',
]);

function isExcludedNegativeCooccurrence(slot: string, pairKey: string): boolean {
  if (pairKey === 'Damage+Defences') {
    return true;
  }
  if (slot !== 'jewel') {
    return false;
  }
  const parts = pairKey.split('+');
  if (parts.length !== 2) {
    return false;
  }
  const [a, b] = parts;
  return (
    (a === 'Defences' && PROTECTED_JEWEL_HYBRID_OFFENSIVE_TAGS.has(b!)) ||
    (b === 'Defences' && PROTECTED_JEWEL_HYBRID_OFFENSIVE_TAGS.has(a!))
  );
}

function getEffectiveCalibrationSections(
  slot: string,
  baseSections: readonly StatSectionCategory[],
): readonly StatSectionCategory[] {
  if (EXCLUDED_IMPLICIT_CALIBRATION_SLOTS.has(slot)) {
    return baseSections.filter((s) => s !== 'implicit');
  }
  return baseSections;
}

const CURATED_STAT_TAG_HINTS: Readonly<Record<string, readonly string[]>> = {
  stat_3299347043: ['Life'], // # to maximum Life
  stat_3325883026: ['Life'], // # Life Regeneration per second
  stat_1050105434: ['Mana'], // # to maximum Mana
  stat_3981240776: ['Spirit'], // # to Spirit
  stat_2704225257: ['Spirit'], // # to Spirit (sceptre)
  stat_3984865854: ['Spirit'], // #% increased Spirit
  stat_1416406066: ['Spirit'], // #% increased Spirit
  stat_3917489142: ['Rarity'], // #% increased Rarity of Items found
  stat_2250533757: ['Speed'], // #% increased Movement Speed
  stat_210067635: ['Speed', 'Attack'], // #% increased Attack Speed (Local)
  stat_9187492: ['Gem', 'Attack'], // # to Level of all Melee Skills
  stat_1202301673: ['Gem', 'Attack'], // # to Level of all Projectile Skills
  stat_239953100: ['Gem'], // # to Level of all Trap Skills
  stat_4052037485: ['Defences'], // # to maximum Energy Shield
  stat_4015621042: ['Defences'], // #% increased Energy Shield
  stat_3484657501: ['Defences'], // # to Armour
  stat_1062208444: ['Defences'], // #% increased Armour
  stat_53045048: ['Defences'], // # to Evasion Rating
  stat_124859000: ['Defences'], // #% increased Evasion Rating
  stat_2481353198: ['Defences'], // #% increased Block chance
  stat_3372524247: ['Resistance', 'Elemental'], // Fire Res
  stat_4220027924: ['Resistance', 'Elemental'], // Cold Res
  stat_1671376347: ['Resistance', 'Elemental'], // Lightning Res
  stat_2901986750: ['Resistance', 'Elemental'], // All Ele Res
  stat_2923486259: ['Resistance'], // Chaos Res
  stat_4080418644: ['Attribute'], // Strength
  stat_3261801346: ['Attribute'], // Dexterity
  stat_328541901: ['Attribute'], // Intelligence
  stat_1379411836: ['Attribute'], // All Attributes
  stat_2897413282: ['Attribute'], // All Attributes
  stat_587431675: ['Critical'], // #% increased Critical Hit Chance
  stat_2375316951: ['Critical'], // #% increased Critical Hit Chance
  stat_518292764: ['Critical'], // # to Critical Hit Chance
  // Endgame Sanctum / Charm / Tablet curated hints
  stat_3096543632: ['Sanctum', 'Resistance'], // Maximum Honour Resistance
  stat_2287831219: ['Sanctum', 'Resistance'], // Honour Resistance
  stat_3878191575: ['Sanctum', 'Drop'], // Zarokh drops additional Barya
  stat_3970123360: ['Sanctum', 'Life'], // maximum Honour
  stat_3134588943: ['Sanctum', 'Defences'], // avoid Honour loss
  stat_1949851472: ['Charm'], // use another Charm without consuming Charges
  stat_3480095574: ['Charm'], // Charms applied to you have #% increased Effect
  stat_185580205: ['Charm'], // Charms gain # charge per Second
  stat_501873429: ['Charm'], // chance for Charms to not consume Charges
  stat_3585532255: ['Charm'], // Charm Charges gained
  stat_1570770415: ['Charm'], // reduced Charm Charges used
  stat_1389754388: ['Charm'], // Charm Effect Duration
  stat_3138466258: ['Drop', 'Map'], // increased Tablets found
  stat_1715784068: ['Delirium', 'Map'], // Players in Area are #% Delirious
  // Jewels curated hints
  stat_1604736568: ['Mana'], // Recover #% of maximum Mana on Kill (Jewel)
  stat_1030153674: ['Mana'], // Recover #% of maximum Mana on Kill
  stat_2023107756: ['Life'], // Recover #% of maximum Life on Kill
  stat_2482852589: ['Defences'], // #% increased maximum Energy Shield
  stat_2106365538: ['Defences'], // #% increased Evasion Rating
  stat_2866361420: ['Defences'], // #% increased Armour
  stat_4147897060: ['Defences'], // #% increased Block chance
  stat_1060572482: ['Jewel'], // #% increased Effect of Small Passive Skills in Radius
  // Flasks curated hints
  stat_1526933524: ['Flask', 'Recovery'], // Instant Recovery
  stat_2503377690: ['Flask', 'Recovery'], // #% of Recovery applied Instantly
  stat_1200347828: ['Flask', 'Recovery', 'Life'], // Life Flasks used while on Low Life apply Recovery Instantly
  stat_1839832419: ['Flask', 'Recovery', 'Mana'], // Mana Flasks used while on Low Mana apply Recovery Instantly
  stat_700317374: ['Flask', 'Recovery'], // #% increased Amount Recovered
  stat_3196823591: ['Flask', 'Charges'], // #% increased Charges gained
  stat_1873752457: ['Flask', 'Charges'], // Gains # Charges per Second
  stat_644456512: ['Flask', 'Charges'], // #% reduced Flask Charges used
  stat_388617051: ['Flask', 'Charges'], // #% increased Charges per use
  stat_173226756: ['Flask', 'Recovery', 'Speed'], // #% increased Recovery rate
  stat_1366840608: ['Flask', 'Charges'], // #% increased maximum Charges
};

function round3(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

function round4(value: number): number {
  return Math.round((value + Number.EPSILON) * 10_000) / 10_000;
}

function cleanTemplateLabel(templateText: string): string {
  return templateText.replace(/\s*\n\s*/g, ' / ').trim();
}

/**
 * Map any resolved Trade2 stat (`stat_*` + template text) to canonical tag families
 * used in `MetaWeights.slotTagWeights` and `MetaCalibrationReport`.
 */
export function classifyStatTagFamilies(baseStatId: string, templateText: string): string[] {
  const bareId = baseStatId.split('|')[0] ?? baseStatId;
  const curated = CURATED_STAT_TAG_HINTS[bareId];
  if (curated) {
    return [...curated];
  }

  const text = templateText.toLowerCase();
  const families = new Set<string>();

  if (/\bspirit\b|\breservation\b/.test(text)) {
    families.add('Spirit');
  }
  if (/\bhonour\b|\bzarokh\b|\bmerchant\b|\bsacred water\b/.test(text)) {
    families.add('Sanctum');
  }
  if (/\bcharm\b|\bcharms\b/.test(text)) {
    families.add('Charm');
  }
  if (/\bflask\b|\bflasks\b/.test(text)) {
    families.add('Flask');
  }
  if (/\bcharges?\s+(?:gained|per second|used|per use)\b|\bmaximum charges\b/.test(text)) {
    families.add('Charges');
  }
  if (/\brecover(?:y|ed)\b|\binstant(?:ly)?\b/.test(text) && !/\bon kill\b/.test(text)) {
    families.add('Recovery');
  }
  if (/\bbreach\b|\bbreaches\b/.test(text)) {
    families.add('Breach');
  }
  if (/\bdeliri/.test(text)) {
    families.add('Delirium');
  }
  if (/\britual\b/.test(text)) {
    families.add('Ritual');
  }
  if (/\bexpedition\b|\brunic\b|\blogbook\b/.test(text)) {
    families.add('Expedition');
  }
  if (/\bquantity of items\b|\bwaystones found\b|\btablets found\b|\bdrops an additional\b/.test(text)) {
    families.add('Drop');
    if (/\bquantity\b/.test(text)) {
      families.add('Quantity');
    }
  }
  if (/\brarity of items\b|\bitem rarity\b/.test(text)) {
    families.add('Rarity');
  }
  if (/\blevel of all\b.*\bskills?\b|\blevel of\b.*\bgems?\b/.test(text)) {
    families.add('Gem');
  }
  if (/\bminion|\ballies in your presence\b/.test(text)) {
    families.add('Minion');
  }
  if (/\baura\b|\bpresence\b/.test(text)) {
    families.add('Aura');
  }
  if (/\bresistance\b|\bresistances\b/.test(text)) {
    families.add('Resistance');
    if (/\bfire\b|\bcold\b|\blightning\b|\belemental\b/.test(text)) {
      families.add('Elemental');
    }
  }
  if (/\blife\b/.test(text)) {
    families.add('Life');
  }
  if (/\bmana\b/.test(text)) {
    families.add('Mana');
  }
  if (
    /\benergy shield\b|\bevasion\b|\barmour\b|\bward\b|\bdefences\b|\bblock chance\b|\bstun threshold\b|\bailment threshold\b/.test(
      text,
    )
  ) {
    families.add('Defences');
  }
  if (
    /\bmovement speed\b|\battack speed\b|\bcast speed\b|\bskill speed\b|\breload speed\b|\breload time\b/.test(
      text,
    )
  ) {
    families.add('Speed');
  }
  if (/\bcritical\b/.test(text)) {
    families.add('Critical');
  }
  if (/\bstrength\b|\bdexterity\b|\bintelligence\b|\battributes\b/.test(text)) {
    families.add('Attribute');
  }
  if (/\battack\b|\battacks\b|\baccuracy\b|\bbow\b|\bcrossbow\b|\bmelee\b|\bprojectile\b/.test(text)) {
    families.add('Attack');
  }
  if (/\bspell\b|\bcaster\b|\bcast speed\b/.test(text)) {
    families.add('Caster');
  }
  if (/\bphysical\b/.test(text)) {
    families.add('Physical');
  }
  if (/\bfire\b|\bcold\b|\blightning\b|\belemental\b/.test(text) && !families.has('Resistance')) {
    families.add('Elemental');
  }
  if (
    /\bdamage\b|\badds # to #\b/.test(text) &&
    !/\bdamage\b.*\btaken\b|\btake\b.*\bdamage\b|\btaken\b.*\bdamage\b|\brecouped\b|\breflect(?:ed|s)?\b/.test(
      text,
    )
  ) {
    families.add('Damage');
  }

  return Array.from(families);
}

function getSectionModLines(
  listing: TradeListing,
  section: StatSectionCategory,
): string[] {
  const details: TradeListingItemDetails | undefined = listing.itemDetails;
  if (details) {
    switch (section) {
      case 'explicit':
        return details.explicitMods;
      case 'implicit':
        return details.implicitMods;
      case 'fractured':
        return details.fracturedMods;
      case 'desecrated':
        return details.desecratedMods;
      case 'crafted':
        return details.craftedMods;
      case 'enchant':
        return details.enchantMods;
      case 'rune':
        return details.runeMods;
      default:
        return [];
    }
  }

  if (listing.item) {
    if (section === 'explicit' && listing.item.explicitMods) {
      return listing.item.explicitMods;
    }
    if (section === 'implicit' && listing.item.implicitMods) {
      return listing.item.implicitMods;
    }
  }
  return [];
}

interface StatObservation {
  baseStatId: string;
  label: string;
  tagFamilies: string[];
  highCount: number;
  lowCount: number;
  highValues: number[];
  lowValues: number[];
}

interface PairObservation {
  pairKey: string;
  tagA: string;
  tagB: string;
  highCount: number;
  lowCount: number;
}

interface SlotPairObservations {
  pairObsMap: Map<string, PairObservation>;
  tagHighCounts: Map<string, number>;
  tagLowCounts: Map<string, number>;
}

function extractSlotPairObservations(
  slot: string,
  items: readonly TradeListing[],
  isHigh: boolean,
  matcher: StatMatcher,
  sections: readonly StatSectionCategory[],
  acc: SlotPairObservations,
): void {
  const tagCounts = isHigh ? acc.tagHighCounts : acc.tagLowCounts;

  for (const listing of items) {
    const modTagSets: string[][] = [];
    const seenTagsInItem = new Set<string>();

    for (const section of sections) {
      const lines = getSectionModLines(listing, section);
      if (lines.length === 0) {
        continue;
      }
      const matched = matcher.matchSectionLines(lines, {
        sectionCategory: section,
        itemCategory: slot,
      });
      for (const entry of matched) {
        const match = entry.match;
        if (!match) {
          continue;
        }
        const label = cleanTemplateLabel(match.templateText);
        const families = classifyStatTagFamilies(match.baseStatId, label);
        if (families.length > 0) {
          modTagSets.push(families);
          for (const fam of families) {
            seenTagsInItem.add(fam);
          }
        }
      }
    }

    for (const tag of seenTagsInItem) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }

    if (modTagSets.length < 2) {
      continue;
    }

    const seenPairsInItem = new Map<string, { tagA: string; tagB: string }>();
    for (let i = 0; i < modTagSets.length; i++) {
      const tagsA = modTagSets[i]!;
      for (let j = i + 1; j < modTagSets.length; j++) {
        const tagsB = modTagSets[j]!;
        for (const rawA of tagsA) {
          for (const rawB of tagsB) {
            if (rawA === rawB) continue;
            const [tagA, tagB] = rawA < rawB ? [rawA, rawB] : [rawB, rawA];
            const pairKey = `${tagA}+${tagB}`;
            if (!seenPairsInItem.has(pairKey)) {
              seenPairsInItem.set(pairKey, { tagA, tagB });
            }
          }
        }
      }
    }

    for (const [pairKey, { tagA, tagB }] of seenPairsInItem.entries()) {
      let obs = acc.pairObsMap.get(pairKey);
      if (!obs) {
        obs = { pairKey, tagA, tagB, highCount: 0, lowCount: 0 };
        acc.pairObsMap.set(pairKey, obs);
      }
      if (isHigh) {
        obs.highCount += 1;
      } else {
        obs.lowCount += 1;
      }
    }
  }
}

function computeMedian(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid]!;
  }
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function extractSlotStatObservations(
  slot: string,
  items: readonly TradeListing[],
  isHigh: boolean,
  matcher: StatMatcher,
  sections: readonly StatSectionCategory[],
  obsMap: Map<string, StatObservation>,
): void {
  for (const listing of items) {
    const seenInItem = new Set<string>();
    for (const section of sections) {
      const lines = getSectionModLines(listing, section);
      if (lines.length === 0) {
        continue;
      }
      const matched = matcher.matchSectionLines(lines, {
        sectionCategory: section,
        itemCategory: slot,
      });
      for (const entry of matched) {
        const match = entry.match;
        if (!match) {
          continue;
        }
        const key = match.baseStatId;
        if (seenInItem.has(key)) {
          continue;
        }
        seenInItem.add(key);

        let obs = obsMap.get(key);
        if (!obs) {
          const label = cleanTemplateLabel(match.templateText);
          obs = {
            baseStatId: key,
            label,
            tagFamilies: classifyStatTagFamilies(key, label),
            highCount: 0,
            lowCount: 0,
            highValues: [],
            lowValues: [],
          };
          obsMap.set(key, obs);
        }
        const scalar =
          match.values.length >= 2
            ? (match.values[0]!.value + match.values[1]!.value) / 2
            : match.values[0]?.value;
        if (isHigh) {
          obs.highCount += 1;
          if (scalar !== undefined && Number.isFinite(scalar) && scalar > 0) {
            obs.highValues.push(scalar);
          }
        } else {
          obs.lowCount += 1;
          if (scalar !== undefined && Number.isFinite(scalar) && scalar > 0) {
            obs.lowValues.push(scalar);
          }
        }
      }
    }
  }
}

export function computeLaplaceLift(
  highCount: number,
  highTotal: number,
  lowCount: number,
  lowTotal: number,
  epsilon = 0.05,
): { highRate: number; lowRate: number; lift: number } {
  const safeEps = Math.max(1e-6, epsilon);
  const highRate = highTotal > 0 ? highCount / highTotal : 0;
  const lowRate = lowTotal > 0 ? lowCount / lowTotal : 0;
  const lift = Math.log2((highRate + safeEps) / (lowRate + safeEps));
  return { highRate, lowRate, lift };
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function normalizeLeagueKey(league: string): string {
  return league.trim().toLowerCase();
}

function getListingRawId(item: TradeListing): string | undefined {
  const rec = item as unknown as Record<string, unknown>;
  const candidates: unknown[] = [
    item.id,
    rec['listingId'],
    rec['itemId'],
    (item.item as unknown as Record<string, unknown> | undefined)?.['id'],
    (item.itemDetails as unknown as Record<string, unknown> | undefined)?.['id'],
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string') {
      const trimmed = candidate.trim();
      if (trimmed.length > 0) {
        return trimmed;
      }
    }
  }
  return undefined;
}

function normalizeModLineForFingerprint(line: string): string {
  return line.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Build a deterministic normalized fingerprint (`name + base + mods`) used as a
 * deduplication fallback when a listing has no `listingId` / `itemId`.
 */
export function buildListingFingerprint(item: TradeListing): string {
  const name = (item.itemDetails?.name ?? item.item?.name ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const base = (
    item.itemDetails?.baseType ??
    item.item?.baseType ??
    item.itemDetails?.typeLine ??
    item.item?.typeLine ??
    ''
  )
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  const rawMods: string[] = [];
  if (item.itemDetails) {
    rawMods.push(
      ...item.itemDetails.implicitMods,
      ...item.itemDetails.enchantMods,
      ...item.itemDetails.fracturedMods,
      ...item.itemDetails.explicitMods,
      ...item.itemDetails.desecratedMods,
      ...item.itemDetails.craftedMods,
      ...item.itemDetails.runeMods,
    );
  } else if (item.item) {
    if (item.item.implicitMods) rawMods.push(...item.item.implicitMods);
    if (item.item.explicitMods) rawMods.push(...item.item.explicitMods);
  }

  const mods = rawMods
    .map(normalizeModLineForFingerprint)
    .filter((m) => m.length > 0)
    .sort();

  return `fp:${name}::${base}::${mods.join('|')}`;
}

/**
 * Deduplicate listings by `listingId` / `itemId` (falling back to a normalized
 * `name + base + mods` fingerprint if no ID is present) and cap items per `accountName`
 * (`maxPerSeller`, default `1`) so neither unsold relisted duplicates nor dump-tab sellers
 * skew affix distributions.
 */
export function deduplicateListingsBySeller<T extends TradeListing = TradeListing>(
  items: readonly T[],
  maxPerSeller = 1,
): {
  items: T[];
  rawCount: number;
  duplicatesRemoved: number;
  idDuplicatesRemoved: number;
  sellerDuplicatesRemoved: number;
} {
  const seenKeys = new Set<string>();
  const sellerCounts = new Map<string, number>();
  const kept: T[] = [];
  let idDuplicatesRemoved = 0;
  let sellerDuplicatesRemoved = 0;

  for (const item of items) {
    const rawId = getListingRawId(item);
    const dedupeKey = rawId !== undefined ? `id:${rawId}` : buildListingFingerprint(item);
    if (seenKeys.has(dedupeKey)) {
      idDuplicatesRemoved += 1;
      continue;
    }
    seenKeys.add(dedupeKey);

    const sellerKey = item.accountName?.trim().toLowerCase() ?? '';
    if (maxPerSeller > 0 && sellerKey.length > 0 && sellerKey !== 'unknown') {
      const count = sellerCounts.get(sellerKey) ?? 0;
      if (count >= maxPerSeller) {
        sellerDuplicatesRemoved += 1;
        continue;
      }
      sellerCounts.set(sellerKey, count + 1);
    }
    kept.push(item);
  }

  return {
    items: kept,
    rawCount: items.length,
    duplicatesRemoved: Math.max(0, items.length - kept.length),
    idDuplicatesRemoved,
    sellerDuplicatesRemoved,
  };
}

/**
 * Combine disjoint Classic (`highMin..premiumMin`) and Premium (`premiumMin..highMax`)
 * High-tier slices into a single deduplicated High sample of size `sampleSize`.
 *
 * - Premium items are prioritized first (target `ceil(sampleSize / 2)`).
 * - Classic items target `floor(sampleSize / 2)` and automatically backfill any
 *   shortfall from Premium so sparse or early-league slots retain a full High pool.
 * - Both sub-tiers are strictly deduplicated against each other by `listingId`/`itemId`
 *   (fallback normalized fingerprint) and capped at `maxItemsPerSeller` (default `1`).
 */
export function buildStratifiedHighSample(
  input: BuildStratifiedHighSampleInput,
): BuildStratifiedHighSampleResult {
  const sampleSize = Math.max(0, Math.floor(input.sampleSize));
  const maxPerSeller = input.maxItemsPerSeller ?? 1;
  const premiumTarget = Math.ceil(sampleSize / 2);
  const classicTarget = Math.floor(sampleSize / 2);

  const seenKeys = new Set<string>();
  const sellerCounts = new Map<string, number>();
  let duplicatesRemoved = 0;

  const selectedPremium: MetaTaggedListing[] = [];
  for (const item of input.premiumListings) {
    if (selectedPremium.length >= premiumTarget) {
      break;
    }
    const rawId = getListingRawId(item);
    const dedupeKey = rawId !== undefined ? `id:${rawId}` : buildListingFingerprint(item);
    if (seenKeys.has(dedupeKey)) {
      duplicatesRemoved += 1;
      continue;
    }
    const sellerKey = item.accountName?.trim().toLowerCase() ?? '';
    if (maxPerSeller > 0 && sellerKey.length > 0 && sellerKey !== 'unknown') {
      const count = sellerCounts.get(sellerKey) ?? 0;
      if (count >= maxPerSeller) {
        duplicatesRemoved += 1;
        continue;
      }
      sellerCounts.set(sellerKey, count + 1);
    }
    seenKeys.add(dedupeKey);
    selectedPremium.push({ ...item, metaSubTier: 'premium' });
  }

  const shortfall = Math.max(0, premiumTarget - selectedPremium.length);
  const effectiveClassicTarget = classicTarget + shortfall;

  const selectedClassic: MetaTaggedListing[] = [];
  for (const item of input.classicListings) {
    if (selectedClassic.length >= effectiveClassicTarget) {
      break;
    }
    const rawId = getListingRawId(item);
    const dedupeKey = rawId !== undefined ? `id:${rawId}` : buildListingFingerprint(item);
    if (seenKeys.has(dedupeKey)) {
      duplicatesRemoved += 1;
      continue;
    }
    const sellerKey = item.accountName?.trim().toLowerCase() ?? '';
    if (maxPerSeller > 0 && sellerKey.length > 0 && sellerKey !== 'unknown') {
      const count = sellerCounts.get(sellerKey) ?? 0;
      if (count >= maxPerSeller) {
        duplicatesRemoved += 1;
        continue;
      }
      sellerCounts.set(sellerKey, count + 1);
    }
    seenKeys.add(dedupeKey);
    selectedClassic.push({ ...item, metaSubTier: 'classic' });
  }

  const backfilledFromClassic = Math.max(0, selectedClassic.length - classicTarget);

  return {
    items: [...selectedPremium, ...selectedClassic],
    breakdown: {
      classic: selectedClassic.length,
      premium: selectedPremium.length,
      backfilledFromClassic,
      duplicatesRemoved,
    },
  };
}

/**
 * Merge multiple snapshots (e.g. collected across consecutive days), rejecting
 * mismatched leagues, skipping snapshots older than `maxAgeDays` (default 14) with
 * a warning, and strictly deduplicating by `listingId` / `itemId` (fallback on
 * normalized `name + base + mods`) and `accountName` (`maxItemsPerSeller`, default `1`)
 * per `(slot, tier)` on the global merged pool.
 */
export function mergeMetaSnapshots(
  snapshots: readonly MetaSyncSnapshot[],
  optionsOrMaxPerSeller: number | MergeMetaSnapshotsOptions = 1,
): MetaSyncSnapshot {
  if (snapshots.length === 0) {
    throw new Error('Aucun snapshot fourni pour la fusion.');
  }

  const opts: MergeMetaSnapshotsOptions =
    typeof optionsOrMaxPerSeller === 'number'
      ? { maxItemsPerSeller: optionsOrMaxPerSeller }
      : optionsOrMaxPerSeller;
  const maxItemsPerSeller = opts.maxItemsPerSeller ?? 1;
  const maxAgeDays = opts.maxAgeDays ?? DEFAULT_MAX_SNAPSHOT_AGE_DAYS;
  const nowMs = opts.nowMs ?? Date.now();
  const maxAgeMs = maxAgeDays > 0 ? maxAgeDays * 86_400_000 : 0;

  // 1. Validate league consistency strictly across all provided snapshots
  let expectedLeague: string | undefined;
  let expectedLeagueKey: string | undefined;
  for (const snap of snapshots) {
    if (!snap || !snap.slots || typeof snap.league !== 'string' || snap.league.trim().length === 0) {
      throw new Error('Snapshot invalide fourni pour la fusion (champ league/slots manquant).');
    }
    const key = normalizeLeagueKey(snap.league);
    if (expectedLeagueKey === undefined) {
      expectedLeague = snap.league.trim();
      expectedLeagueKey = key;
    } else if (key !== expectedLeagueKey) {
      throw new Error(
        `Impossible de fusionner des snapshots de ligues différentes : "${expectedLeague}" vs "${snap.league.trim()}".`,
      );
    }
  }

  // 2. Filter out snapshots older than maxAgeDays (with warning callback)
  const freshSnapshots: MetaSyncSnapshot[] = [];
  let skippedOldCount = 0;
  for (const snap of snapshots) {
    if (maxAgeMs > 0 && snap.collectedAt) {
      const parsedMs = Date.parse(snap.collectedAt);
      if (Number.isFinite(parsedMs) && nowMs - parsedMs > maxAgeMs) {
        const ageDays = Math.floor((nowMs - parsedMs) / 86_400_000);
        skippedOldCount += 1;
        opts.onWarning?.(
          `Snapshot du ${snap.collectedAt} ignoré (${ageDays} jours > max ${maxAgeDays} jours).`,
        );
        continue;
      }
    }
    freshSnapshots.push(snap);
  }

  if (freshSnapshots.length === 0) {
    throw new Error(
      `Aucun snapshot récent à fusionner (tous les ${snapshots.length} snapshot(s) dépassent ${maxAgeDays} jours).`,
    );
  }

  const league = expectedLeague!;
  let latestCollectedAt = freshSnapshots[0]!.collectedAt;
  let highMinDiv: number | undefined;
  let premiumMinDiv: number | undefined;
  let highMaxDiv: number | undefined;
  let lowMaxEx: number | undefined;
  let tier: MetaCalibrationTier | undefined;
  const snapshotDates: string[] = [];

  const slotAcc = new Map<
    string,
    {
      highRaw: MetaTaggedListing[];
      lowRaw: MetaTaggedListing[];
      highTotalHits?: number;
      lowTotalHits?: number;
      highBackfilledCount: number;
      hasBreakdown: boolean;
      collectedAt?: string;
    }
  >();

  for (const snap of freshSnapshots) {
    if (snap.collectedAt) {
      snapshotDates.push(snap.collectedAt);
      if (snap.collectedAt > latestCollectedAt) {
        latestCollectedAt = snap.collectedAt;
      }
    }
    if (highMinDiv === undefined && snap.highMinDiv !== undefined) {
      highMinDiv = snap.highMinDiv;
    }
    if (premiumMinDiv === undefined && snap.premiumMinDiv !== undefined) {
      premiumMinDiv = snap.premiumMinDiv;
    }
    if (highMaxDiv === undefined && snap.highMaxDiv !== undefined) {
      highMaxDiv = snap.highMaxDiv;
    }
    if (lowMaxEx === undefined && snap.lowMaxEx !== undefined) {
      lowMaxEx = snap.lowMaxEx;
    }
    if (tier === undefined && snap.tier !== undefined) {
      tier = snap.tier;
    }

    for (const [slotKey, sample] of Object.entries(snap.slots)) {
      const slot = sample.slot || slotKey;
      let acc = slotAcc.get(slot);
      if (!acc) {
        acc = { highRaw: [], lowRaw: [], highBackfilledCount: 0, hasBreakdown: false };
        slotAcc.set(slot, acc);
      }
      if (Array.isArray(sample.highTierItems)) {
        acc.highRaw.push(...sample.highTierItems);
      }
      if (Array.isArray(sample.lowTierItems)) {
        acc.lowRaw.push(...sample.lowTierItems);
      }
      if (sample.highTotalHits !== undefined) {
        acc.highTotalHits = Math.max(acc.highTotalHits ?? 0, sample.highTotalHits);
      }
      if (sample.lowTotalHits !== undefined) {
        acc.lowTotalHits = Math.max(acc.lowTotalHits ?? 0, sample.lowTotalHits);
      }
      if (sample.highBreakdown) {
        acc.hasBreakdown = true;
        acc.highBackfilledCount += sample.highBreakdown.backfilledFromClassic;
      }
      if (sample.collectedAt && (!acc.collectedAt || sample.collectedAt > acc.collectedAt)) {
        acc.collectedAt = sample.collectedAt;
      }
    }
  }

  snapshotDates.sort();

  const mergedSlots: Record<string, MetaSlotSample> = {};
  const perSlotMergeStats: Record<string, MetaSnapshotSlotMergeStats> = {};
  let rawHighItems = 0;
  let rawLowItems = 0;
  let totalDuplicatesRemoved = 0;
  let totalHighClassic = 0;
  let totalHighPremium = 0;
  let totalHighBackfilled = 0;
  let hasAnyStratified = false;

  for (const [slot, acc] of slotAcc.entries()) {
    const highDedup = deduplicateListingsBySeller(acc.highRaw, maxItemsPerSeller);
    const lowDedup = deduplicateListingsBySeller(acc.lowRaw, maxItemsPerSeller);
    rawHighItems += highDedup.rawCount;
    rawLowItems += lowDedup.rawCount;
    totalDuplicatesRemoved += highDedup.duplicatesRemoved + lowDedup.duplicatesRemoved;

    let slotClassic = 0;
    let slotPremium = 0;
    let hasTaggedItems = false;
    for (const item of highDedup.items) {
      if (item.metaSubTier === 'classic') {
        slotClassic += 1;
        hasTaggedItems = true;
      } else if (item.metaSubTier === 'premium') {
        slotPremium += 1;
        hasTaggedItems = true;
      }
    }

    const slotMergeStats: MetaSnapshotSlotMergeStats = {
      highRaw: highDedup.rawCount,
      lowRaw: lowDedup.rawCount,
      highDuplicatesRemoved: highDedup.duplicatesRemoved,
      lowDuplicatesRemoved: lowDedup.duplicatesRemoved,
    };
    const sample: MetaSlotSample = {
      slot,
      highTierItems: highDedup.items,
      lowTierItems: lowDedup.items,
      completed: highDedup.items.length > 0 || lowDedup.items.length > 0,
    };

    if (hasTaggedItems || acc.hasBreakdown) {
      hasAnyStratified = true;
      totalHighClassic += slotClassic;
      totalHighPremium += slotPremium;
      totalHighBackfilled += acc.highBackfilledCount;
      slotMergeStats.highClassicCount = slotClassic;
      slotMergeStats.highPremiumCount = slotPremium;
      slotMergeStats.highBackfilledCount = acc.highBackfilledCount;
      sample.highBreakdown = {
        classic: slotClassic,
        premium: slotPremium,
        backfilledFromClassic: acc.highBackfilledCount,
        duplicatesRemoved: highDedup.duplicatesRemoved,
      };
    }

    perSlotMergeStats[slot] = slotMergeStats;
    if (acc.highTotalHits !== undefined) sample.highTotalHits = acc.highTotalHits;
    if (acc.lowTotalHits !== undefined) sample.lowTotalHits = acc.lowTotalHits;
    if (acc.collectedAt !== undefined) sample.collectedAt = acc.collectedAt;
    mergedSlots[slot] = sample;
  }

  const rawTotalItems = rawHighItems + rawLowItems;
  const duplicateRatePct =
    rawTotalItems > 0 ? round2((totalDuplicatesRemoved / rawTotalItems) * 100) : 0;

  const mergeInfo: MetaSnapshotMergeInfo = {
    snapshotCount: freshSnapshots.length,
    snapshotDates,
    rawHighItems,
    rawLowItems,
    duplicatesRemoved: totalDuplicatesRemoved,
    duplicateRatePct,
    perSlot: perSlotMergeStats,
  };
  if (hasAnyStratified) {
    mergeInfo.highClassicCount = totalHighClassic;
    mergeInfo.highPremiumCount = totalHighPremium;
    mergeInfo.highBackfilledCount = totalHighBackfilled;
  }
  if (skippedOldCount > 0) {
    mergeInfo.skippedOldCount = skippedOldCount;
  }

  const merged: MetaSyncSnapshot = {
    version: 1,
    league,
    collectedAt: latestCollectedAt,
    generatedAt: latestCollectedAt,
    mergeInfo,
    slots: mergedSlots,
  };
  if (highMinDiv !== undefined) merged.highMinDiv = highMinDiv;
  if (premiumMinDiv !== undefined) merged.premiumMinDiv = premiumMinDiv;
  if (highMaxDiv !== undefined) merged.highMaxDiv = highMaxDiv;
  if (lowMaxEx !== undefined) merged.lowMaxEx = lowMaxEx;
  if (tier !== undefined) merged.tier = tier;
  return merged;
}

interface GlobalStatAccumulator {
  statId: string;
  weightedLiftSum: number;
  totalWeight: number;
  maxHighCount: number;
  maxLowCount: number;
}

function parseFirstNum(raw: string): number | undefined {
  const m = /[+-]?\d+(?:,\d{3})*(?:\.\d+)?/.exec(raw);
  if (!m) return undefined;
  const n = Number(m[0].replace(/,/g, ''));
  return Number.isFinite(n) ? n : undefined;
}

interface ExtractedWaystoneMetrics {
  itemQuantity?: number;
  itemRarity?: number;
  packSize?: number;
  rareMonsters?: number;
  magicMonsters?: number;
  waystoneDropChance?: number;
  revives?: number;
  monsterLevel?: number;
  deliriumPct?: number;
  corrupted: boolean;
}

function extractWaystoneMetricsFromListing(listing: TradeListing): ExtractedWaystoneMetrics {
  const out: ExtractedWaystoneMetrics = {
    corrupted: Boolean(listing.itemDetails?.corrupted ?? listing.item?.corrupted),
  };
  const props = listing.itemDetails?.properties ?? [];
  for (const p of props) {
    const name = p.name.toLowerCase();
    const val = parseFirstNum(p.value);
    if (val === undefined) continue;
    if (name.includes('item quantity')) out.itemQuantity = val;
    else if (name.includes('item rarity')) out.itemRarity = val;
    else if (name.includes('pack size')) out.packSize = val;
    else if (name.includes('rare monsters') || name.includes('monster rarity')) out.rareMonsters = val;
    else if (name.includes('magic monsters') || name.includes('monster effectiveness')) out.magicMonsters = val;
    else if (name.includes('waystone drop chance')) out.waystoneDropChance = val;
    else if (name.includes('revives')) out.revives = val;
    else if (name.includes('monster level') || name.includes('area level')) out.monsterLevel = val;
    else if (name.includes('deliri')) out.deliriumPct = val;
  }

  const allModLines = [
    ...(listing.itemDetails?.enchantMods ?? []),
    ...(listing.itemDetails?.implicitMods ?? []),
    ...(listing.itemDetails?.explicitMods ?? []),
  ];
  for (const line of allModLines) {
    if (out.deliriumPct === undefined) {
      const dm = /players in area are (\d+)% delirious/i.exec(line) ?? /(\d+)%\s*delirious/i.exec(line);
      if (dm?.[1]) {
        out.deliriumPct = Number(dm[1]);
      }
    }
    if (out.itemQuantity === undefined) {
      const qm = /(\d+)%\s+increased\s+quantity\s+of\s+items\s+found/i.exec(line);
      if (qm?.[1]) {
        out.itemQuantity = Number(qm[1]);
      }
    }
  }

  return out;
}

function analyzeWaystoneSample(
  sample: MetaSlotSample,
  epsilon: number,
  alpha: number,
  priorWeights: Record<string, number>,
): { summary: WaystoneCalibrationSummary; slotWeights: Record<string, number> } {
  const highMetrics = (sample.highTierItems ?? []).map(extractWaystoneMetricsFromListing);
  const lowMetrics = (sample.lowTierItems ?? []).map(extractWaystoneMetricsFromListing);
  const highN = highMetrics.length;
  const lowN = lowMetrics.length;

  const specs: Array<{
    metric: WaystoneMetricLift['metric'];
    label: string;
    tagKey: string;
    allowZero?: boolean;
    getVal: (m: ExtractedWaystoneMetrics) => number | undefined;
  }> = [
    { metric: 'itemQuantity', label: 'Item Quantity %', tagKey: 'Quantity', getVal: (m) => m.itemQuantity },
    { metric: 'itemRarity', label: 'Item Rarity %', tagKey: 'Rarity', getVal: (m) => m.itemRarity },
    { metric: 'packSize', label: 'Pack Size %', tagKey: 'PackSize', getVal: (m) => m.packSize },
    { metric: 'rareMonsters', label: 'Rare Monsters / Monster Rarity %', tagKey: 'RareMonsters', getVal: (m) => m.rareMonsters },
    { metric: 'magicMonsters', label: 'Monster Effectiveness %', tagKey: 'MagicMonsters', getVal: (m) => m.magicMonsters },
    { metric: 'waystoneDropChance', label: 'Waystone Drop Chance %', tagKey: 'WaystoneDrop', getVal: (m) => m.waystoneDropChance },
    { metric: 'revives', label: 'Revives Available', tagKey: 'Revives', allowZero: true, getVal: (m) => m.revives },
    { metric: 'monsterLevel', label: 'Monster Level', tagKey: 'MonsterLevel', getVal: (m) => m.monsterLevel },
    { metric: 'deliriumPct', label: 'Delirium %', tagKey: 'Delirium', getVal: (m) => m.deliriumPct },
    { metric: 'corrupted', label: 'Corrupted', tagKey: 'Corrupted', getVal: (m) => (m.corrupted ? 1 : undefined) },
  ];

  const slotWeights: Record<string, number> = { ...priorWeights };
  const metrics: WaystoneMetricLift[] = [];

  for (const spec of specs) {
    const highVals = highMetrics
      .map(spec.getVal)
      .filter((v): v is number => v !== undefined && (spec.allowZero ? v >= 0 : v > 0));
    const lowVals = lowMetrics
      .map(spec.getVal)
      .filter((v): v is number => v !== undefined && (spec.allowZero ? v >= 0 : v > 0));

    const highAvg = highVals.length > 0 ? highVals.reduce((s, v) => s + v, 0) / highVals.length : 0;
    const lowAvg = lowVals.length > 0 ? lowVals.reduce((s, v) => s + v, 0) / lowVals.length : 0;
    const { highRate, lowRate, lift: presenceLift } = computeLaplaceLift(
      highVals.length,
      highN,
      lowVals.length,
      lowN,
      epsilon,
    );

    const valueLift =
      spec.metric !== 'corrupted' && (highAvg > 0 || lowAvg > 0)
        ? Math.log2((highAvg + (spec.allowZero ? 1 : 5)) / (lowAvg + (spec.allowZero ? 1 : 5)))
        : 0;
    const combinedLift = spec.allowZero
      ? valueLift
      : presenceLift * 0.65 + valueLift * 0.35;

    const prior = priorWeights[spec.tagKey] ?? 0;
    const measured = clampMetaWeight(combinedLift * 0.9, META_WEIGHT_MIN, META_WEIGHT_MAX);
    const calibratedWeight = round3(
      clampMetaWeight(prior + alpha * measured, META_WEIGHT_MIN, META_WEIGHT_MAX),
    );
    slotWeights[spec.tagKey] = calibratedWeight;

    metrics.push({
      metric: spec.metric,
      label: spec.label,
      highAvg: round3(highAvg),
      lowAvg: round3(lowAvg),
      highPresenceRate: round4(highRate),
      lowPresenceRate: round4(lowRate),
      lift: round3(combinedLift),
      calibratedWeight,
    });
  }

  metrics.sort((a, b) => b.lift - a.lift);

  const summary: WaystoneCalibrationSummary = {
    slot: 'map.waystone',
    highSampleSize: highN,
    lowSampleSize: lowN,
    metrics,
  };
  if (sample.highTotalHits !== undefined) summary.highTotalHits = sample.highTotalHits;
  if (sample.lowTotalHits !== undefined) summary.lowTotalHits = sample.lowTotalHits;

  return { summary, slotWeights };
}

/**
 * Pure market-lift calibration engine.
 * Computes Laplace-smoothed log2 lift per `stat_*` (resolved via `StatMatcher`)
 * across `highTierItems` vs `lowTierItems`, blends with `baseWeights` using `alpha`,
 * updates `slotTagWeights` and `statOverrides`, applies optional manual overrides,
 * and returns both validated `MetaWeights` and a structured `MetaCalibrationReport`.
 */
export function calibrateMetaWeights(
  snapshot: MetaSyncSnapshot,
  baseWeights: MetaWeights = DEFAULT_META_WEIGHTS,
  options: MetaCalibrationOptions = {},
): MetaCalibrationResult {
  const explicitMinSupport =
    options.minSupport !== undefined ? Math.max(1, Math.floor(options.minSupport)) : undefined;
  const maxItemsPerSeller = options.maxItemsPerSeller ?? 1;
  const epsilon = Math.max(1e-6, options.epsilon ?? 0.05);
  const statAlpha = clampMetaWeight(options.statAlpha ?? options.alpha ?? 0.40, 0, 1);
  const tagAlpha = clampMetaWeight(options.tagAlpha ?? options.alpha ?? 0.50, 0, 1);
  const liftOverrideScale = options.liftOverrideScale ?? 0.85;
  const liftTagScale = options.liftTagScale ?? 0.85;
  const minDiscriminantLift = Math.max(0, options.minDiscriminantLift ?? 0.35);
  const sections = options.sections ?? DEFAULT_CALIBRATION_SECTIONS;
  const generatedAt = options.generatedAt ?? snapshot.collectedAt ?? new Date().toISOString();

  const matcher =
    options.statMatcher ??
    (options.tradeStats ? new StatMatcher(options.tradeStats) : new StatMatcher([]));

  const slotTagWeights: Record<string, Record<string, number>> = {};
  for (const [slot, table] of Object.entries(baseWeights.slotTagWeights)) {
    slotTagWeights[slot] = { ...table };
  }

  const slotTagSynergies: Record<string, Record<string, number>> = {};
  if (baseWeights.slotTagSynergies) {
    for (const [slot, table] of Object.entries(baseWeights.slotTagSynergies)) {
      slotTagSynergies[slot] = { ...table };
    }
  }

  const globalStatAccumulators = new Map<string, GlobalStatAccumulator>();
  const pendingSlotEntries = new Map<
    string,
    {
      sample: MetaSlotSample;
      highEffectiveN: number;
      lowEffectiveN: number;
      highRawCount: number;
      lowRawCount: number;
      highDuplicatesRemoved: number;
      lowDuplicatesRemoved: number;
      highClassicCount?: number;
      highPremiumCount?: number;
      highBackfilledCount?: number;
      minSupportUsed: number;
      entries: Array<{
        obs: StatObservation;
        highRate: number;
        lowRate: number;
        lift: number;
        shrinkage: number;
        medianHigh?: number;
        medianLow?: number;
        magnitudeBonus: number;
        combinedScore: number;
      }>;
      tagDeltas: MetaSlotTagDelta[];
      topSynergies: MetaSlotSynergyEntry[];
      topAntiSynergies: MetaSlotSynergyEntry[];
    }
  >();

  let totalHighItems = 0;
  let totalLowItems = 0;
  let totalRawHighItems = 0;
  let totalRawLowItems = 0;
  let totalDuplicatesRemoved = 0;
  let totalHighClassic = 0;
  let totalHighPremium = 0;
  let totalHighBackfilled = 0;
  let hasAnyStratified = false;
  const slotCounts: Record<string, MetaSlotSampleCount> = {};
  let waystoneSummary: WaystoneCalibrationSummary | undefined;

  for (const [slotKey, sample] of Object.entries(snapshot.slots)) {
    const slot = sample.slot || slotKey;
    const highDedup = deduplicateListingsBySeller(sample.highTierItems ?? [], maxItemsPerSeller);
    const lowDedup = deduplicateListingsBySeller(sample.lowTierItems ?? [], maxItemsPerSeller);
    const mergeSlotStats = snapshot.mergeInfo?.perSlot?.[slot];
    const effectiveHighRaw = mergeSlotStats
      ? Math.max(mergeSlotStats.highRaw, highDedup.rawCount)
      : highDedup.rawCount;
    const effectiveLowRaw = mergeSlotStats
      ? Math.max(mergeSlotStats.lowRaw, lowDedup.rawCount)
      : lowDedup.rawCount;
    const effectiveHighDups = Math.max(0, effectiveHighRaw - highDedup.items.length);
    const effectiveLowDups = Math.max(0, effectiveLowRaw - lowDedup.items.length);

    let slotClassic: number | undefined;
    let slotPremium: number | undefined;
    let slotBackfilled: number | undefined;
    let taggedClassic = 0;
    let taggedPremium = 0;
    let hasTagged = false;
    for (const item of highDedup.items) {
      if (item.metaSubTier === 'classic') {
        taggedClassic += 1;
        hasTagged = true;
      } else if (item.metaSubTier === 'premium') {
        taggedPremium += 1;
        hasTagged = true;
      }
    }
    if (hasTagged) {
      slotClassic = taggedClassic;
      slotPremium = taggedPremium;
      slotBackfilled =
        mergeSlotStats?.highBackfilledCount ?? sample.highBreakdown?.backfilledFromClassic ?? 0;
    } else if (sample.highBreakdown) {
      slotClassic = sample.highBreakdown.classic;
      slotPremium = sample.highBreakdown.premium;
      slotBackfilled = sample.highBreakdown.backfilledFromClassic;
    } else if (
      mergeSlotStats?.highClassicCount !== undefined &&
      mergeSlotStats.highPremiumCount !== undefined
    ) {
      slotClassic = mergeSlotStats.highClassicCount;
      slotPremium = mergeSlotStats.highPremiumCount;
      slotBackfilled = mergeSlotStats.highBackfilledCount ?? 0;
    }
    if (slotClassic !== undefined && slotPremium !== undefined) {
      hasAnyStratified = true;
      totalHighClassic += slotClassic;
      totalHighPremium += slotPremium;
      totalHighBackfilled += slotBackfilled ?? 0;
    }

    const highItems = highDedup.items;
    const lowItems = lowDedup.items;
    const highN = highItems.length;
    const lowN = lowItems.length;

    totalHighItems += highN;
    totalLowItems += lowN;
    totalRawHighItems += effectiveHighRaw;
    totalRawLowItems += effectiveLowRaw;
    totalDuplicatesRemoved += effectiveHighDups + effectiveLowDups;

    const countInfo: MetaSlotSampleCount = { high: highN, low: lowN };
    if (sample.highTotalHits !== undefined) {
      countInfo.highTotalHits = sample.highTotalHits;
    }
    if (sample.lowTotalHits !== undefined) {
      countInfo.lowTotalHits = sample.lowTotalHits;
    }
    if (effectiveHighRaw > 0 || effectiveLowRaw > 0) {
      countInfo.highRaw = effectiveHighRaw;
      countInfo.lowRaw = effectiveLowRaw;
      countInfo.duplicatesRemoved = effectiveHighDups + effectiveLowDups;
    }
    if (slotClassic !== undefined && slotPremium !== undefined) {
      countInfo.highClassicCount = slotClassic;
      countInfo.highPremiumCount = slotPremium;
      countInfo.highBackfilledCount = slotBackfilled ?? 0;
    }
    slotCounts[slot] = countInfo;

    if (slot === 'map.waystone') {
      if (highN > 0 && lowN > 0) {
        const ws = analyzeWaystoneSample(
          {
            ...sample,
            highTierItems: highItems,
            lowTierItems: lowItems,
          },
          epsilon,
          tagAlpha,
          slotTagWeights['map.waystone'] ?? {},
        );
        waystoneSummary = ws.summary;
        slotTagWeights['map.waystone'] = ws.slotWeights;
      }
      continue;
    }

    const effectiveSampleN = Math.min(highN, lowN);
    const isSparsePoolSlot = slot === 'map.tablet' || slot === 'sanctum.relic';
    const slotMinSupport =
      explicitMinSupport ??
      (isSparsePoolSlot
        ? Math.max(4, Math.round(effectiveSampleN * 0.05))
        : Math.max(5, Math.round(effectiveSampleN * 0.08)));

    if (highN === 0 || lowN === 0) {
      pendingSlotEntries.set(slot, {
        sample,
        highEffectiveN: highN,
        lowEffectiveN: lowN,
        highRawCount: effectiveHighRaw,
        lowRawCount: effectiveLowRaw,
        highDuplicatesRemoved: effectiveHighDups,
        lowDuplicatesRemoved: effectiveLowDups,
        ...(slotClassic !== undefined ? { highClassicCount: slotClassic } : {}),
        ...(slotPremium !== undefined ? { highPremiumCount: slotPremium } : {}),
        ...(slotBackfilled !== undefined ? { highBackfilledCount: slotBackfilled } : {}),
        minSupportUsed: slotMinSupport,
        entries: [],
        tagDeltas: [],
        topSynergies: [],
        topAntiSynergies: [],
      });
      continue;
    }

    const slotSections = getEffectiveCalibrationSections(slot, sections);
    const obsMap = new Map<string, StatObservation>();
    extractSlotStatObservations(slot, highItems, true, matcher, slotSections, obsMap);
    extractSlotStatObservations(slot, lowItems, false, matcher, slotSections, obsMap);

    const pairAcc: SlotPairObservations = {
      pairObsMap: new Map<string, PairObservation>(),
      tagHighCounts: new Map<string, number>(),
      tagLowCounts: new Map<string, number>(),
    };
    extractSlotPairObservations(slot, highItems, true, matcher, slotSections, pairAcc);
    extractSlotPairObservations(slot, lowItems, false, matcher, slotSections, pairAcc);

    const eligibleEntries: Array<{
      obs: StatObservation;
      highRate: number;
      lowRate: number;
      lift: number;
      shrinkage: number;
      medianHigh?: number;
      medianLow?: number;
      magnitudeBonus: number;
      combinedScore: number;
    }> = [];

    const familyAccumulators = new Map<string, { weightedLift: number; totalSupport: number }>();
    const shrinkage = effectiveSampleN / (effectiveSampleN + 10);

    for (const obs of obsMap.values()) {
      const totalSupport = obs.highCount + obs.lowCount;
      if (totalSupport < slotMinSupport) {
        continue;
      }

      const { highRate, lowRate, lift } = computeLaplaceLift(
        obs.highCount,
        highN,
        obs.lowCount,
        lowN,
        epsilon,
      );

      let medianHigh: number | undefined;
      let medianLow: number | undefined;
      let magnitudeBonus = 0;
      if (obs.highValues.length >= 3 && obs.lowValues.length >= 3) {
        medianHigh = computeMedian(obs.highValues);
        medianLow = computeMedian(obs.lowValues);
        const ratio = medianHigh / Math.max(medianLow, 1);
        if (ratio > 1) {
          magnitudeBonus = clampMetaWeight(Math.log2(ratio) * 0.65, 0, 1.5);
        }
      }

      const combinedScore = lift * shrinkage + magnitudeBonus;
      const entryItem: (typeof eligibleEntries)[number] = {
        obs,
        highRate,
        lowRate,
        lift,
        shrinkage,
        magnitudeBonus,
        combinedScore,
      };
      if (medianHigh !== undefined) entryItem.medianHigh = medianHigh;
      if (medianLow !== undefined) entryItem.medianLow = medianLow;
      eligibleEntries.push(entryItem);

      const supportWeight = totalSupport;
      let acc = globalStatAccumulators.get(obs.baseStatId);
      if (!acc) {
        acc = {
          statId: obs.baseStatId,
          weightedLiftSum: 0,
          totalWeight: 0,
          maxHighCount: 0,
          maxLowCount: 0,
        };
        globalStatAccumulators.set(obs.baseStatId, acc);
      }
      acc.weightedLiftSum += combinedScore * supportWeight;
      acc.totalWeight += supportWeight;
      acc.maxHighCount = Math.max(acc.maxHighCount, obs.highCount);
      acc.maxLowCount = Math.max(acc.maxLowCount, obs.lowCount);

      for (const family of obs.tagFamilies) {
        let fam = familyAccumulators.get(family);
        if (!fam) {
          fam = { weightedLift: 0, totalSupport: 0 };
          familyAccumulators.set(family, fam);
        }
        fam.weightedLift += combinedScore * supportWeight;
        fam.totalSupport += supportWeight;
      }
    }

    const currentTable = slotTagWeights[slot] ? { ...slotTagWeights[slot] } : {};
    const tagDeltas: MetaSlotTagDelta[] = [];

    for (const [tag, fam] of familyAccumulators.entries()) {
      if (fam.totalSupport <= 0) {
        continue;
      }
      const avgFamilyLift = fam.weightedLift / fam.totalSupport;
      const hasPrior = Object.prototype.hasOwnProperty.call(currentTable, tag);
      if (!hasPrior && Math.abs(avgFamilyLift) < minDiscriminantLift) {
        continue;
      }

      const prior = currentTable[tag] ?? 0;
      const measured = clampMetaWeight(avgFamilyLift * liftTagScale, META_WEIGHT_MIN, META_WEIGHT_MAX);
      const finalWeight = round3(
        clampMetaWeight(prior + tagAlpha * measured, META_WEIGHT_MIN, META_WEIGHT_MAX),
      );
      currentTable[tag] = finalWeight;
      tagDeltas.push({
        tag,
        prior: round3(prior),
        measured: round3(measured),
        finalWeight,
        delta: round3(finalWeight - prior),
      });
    }

    tagDeltas.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
    slotTagWeights[slot] = currentTable;

    // Distinct-mod tag pair co-occurrence synergies/conflicts via PMI difference (excess interaction lift)
    const pairMinSupport =
      options.minPairSupport !== undefined
        ? Math.max(1, Math.floor(options.minPairSupport))
        : Math.max(8, slotMinSupport);
    const pmiSmooth = Math.max(0.25, epsilon * 10);
    const minPmiThreshold = 0.08;
    const minInteractionLift = 0.2;
    const minPairAbsDelta = 0.06;
    const slotSynergyTable: Record<string, number> = {};
    const pairEntries: MetaSlotSynergyEntry[] = [];

    for (const pObs of pairAcc.pairObsMap.values()) {
      const totalPairSupport = pObs.highCount + pObs.lowCount;
      if (totalPairSupport < pairMinSupport) {
        continue;
      }

      const highRate = highN > 0 ? pObs.highCount / highN : 0;
      const lowRate = lowN > 0 ? pObs.lowCount / lowN : 0;

      const countA_H = pairAcc.tagHighCounts.get(pObs.tagA) ?? 0;
      const countB_H = pairAcc.tagHighCounts.get(pObs.tagB) ?? 0;
      const countA_L = pairAcc.tagLowCounts.get(pObs.tagA) ?? 0;
      const countB_L = pairAcc.tagLowCounts.get(pObs.tagB) ?? 0;

      const denomH = highN + 2 * pmiSmooth;
      const denomL = lowN + 2 * pmiSmooth;
      const pA_H = (countA_H + pmiSmooth) / denomH;
      const pB_H = (countB_H + pmiSmooth) / denomH;
      const pAB_H = (pObs.highCount + pmiSmooth) / denomH;

      const pA_L = (countA_L + pmiSmooth) / denomL;
      const pB_L = (countB_L + pmiSmooth) / denomL;
      const pAB_L = (pObs.lowCount + pmiSmooth) / denomL;

      const minMargH = Math.min(countA_H, countB_H);
      const minMargL = Math.min(countA_L, countB_L);
      const pmiH =
        minMargH > 0 ? (minMargH / (minMargH + 3)) * Math.log(pAB_H / (pA_H * pB_H)) : 0;
      const pmiL =
        minMargL > 0 ? (minMargL / (minMargL + 3)) * Math.log(pAB_L / (pA_L * pB_L)) : 0;
      const interactionLift = pmiH - pmiL;

      if (Math.abs(interactionLift) < minInteractionLift) {
        continue;
      }

      // Anti-noise guardrails on finite samples:
      // - Positive synergy: pair must genuinely over-co-occur in High (pmiH > 0.08)
      //   and neither tag may be strongly negative on this slot (slotTagWeights > -0.5).
      // - Negative anti-synergy: pair must genuinely avoid co-occurring in High (pmiH < -0.08)
      //   and must not be more frequent in High than in Low.
      if (interactionLift > 0) {
        const weightA = currentTable[pObs.tagA] ?? 0;
        const weightB = currentTable[pObs.tagB] ?? 0;
        if (pmiH <= minPmiThreshold || weightA <= -0.5 || weightB <= -0.5) {
          continue;
        }
      } else {
        if (
          pmiH >= -minPmiThreshold ||
          highRate > lowRate ||
          isExcludedNegativeCooccurrence(slot, pObs.pairKey)
        ) {
          continue;
        }
      }

      const pairShrinkage = totalPairSupport / (totalPairSupport + 12);
      const delta = round3(
        clampMetaWeight(interactionLift * pairShrinkage * 0.4, META_SYNERGY_MIN, META_SYNERGY_MAX),
      );
      if (Math.abs(delta) < minPairAbsDelta) {
        continue;
      }
      slotSynergyTable[pObs.pairKey] = delta;
      pairEntries.push({
        pair: pObs.pairKey,
        highCount: pObs.highCount,
        lowCount: pObs.lowCount,
        highRate: round4(highRate),
        lowRate: round4(lowRate),
        lift: round3(interactionLift),
        delta,
      });
    }

    if (Object.keys(slotSynergyTable).length > 0) {
      slotTagSynergies[slot] = slotSynergyTable;
    } else {
      delete slotTagSynergies[slot];
    }

    const topSynergies = pairEntries
      .filter((p) => p.delta > 0)
      .sort((a, b) => b.delta - a.delta || b.highCount - a.highCount)
      .slice(0, 3);
    const topAntiSynergies = pairEntries
      .filter((p) => p.delta < 0)
      .sort((a, b) => a.delta - b.delta || b.lowCount - a.lowCount)
      .slice(0, 2);

    pendingSlotEntries.set(slot, {
      sample,
      highEffectiveN: highN,
      lowEffectiveN: lowN,
      highRawCount: effectiveHighRaw,
      lowRawCount: effectiveLowRaw,
      highDuplicatesRemoved: effectiveHighDups,
      lowDuplicatesRemoved: effectiveLowDups,
      ...(slotClassic !== undefined ? { highClassicCount: slotClassic } : {}),
      ...(slotPremium !== undefined ? { highPremiumCount: slotPremium } : {}),
      ...(slotBackfilled !== undefined ? { highBackfilledCount: slotBackfilled } : {}),
      minSupportUsed: slotMinSupport,
      entries: eligibleEntries,
      tagDeltas,
      topSynergies,
      topAntiSynergies,
    });
  }

  // Compute global statOverrides blended with priors
  const statOverrides: Record<string, number> = { ...baseWeights.statOverrides };

  for (const [statId, acc] of globalStatAccumulators.entries()) {
    if (acc.totalWeight <= 0) {
      continue;
    }
    const avgLift = acc.weightedLiftSum / acc.totalWeight;
    const prior = baseWeights.statOverrides[statId] ?? 0;
    const hasPrior = Object.prototype.hasOwnProperty.call(baseWeights.statOverrides, statId);

    if (!hasPrior && Math.abs(avgLift) < minDiscriminantLift) {
      continue;
    }

    const measured = clampMetaWeight(
      avgLift * liftOverrideScale,
      META_OVERRIDE_CALIBRATED_MIN,
      META_OVERRIDE_CALIBRATED_MAX,
    );
    const adjusted = clampMetaWeight(
      prior + statAlpha * measured,
      META_WEIGHT_MIN,
      META_WEIGHT_MAX,
    );
    const rounded = round3(adjusted);
    if (hasPrior || Math.abs(rounded) >= 0.2) {
      statOverrides[statId] = rounded;
    }
  }

  // Apply optional manual overrides (meta-overrides.json) on top of calculated weights
  if (options.manualOverrides) {
    if (options.manualOverrides.slotTagWeights) {
      for (const [slot, table] of Object.entries(options.manualOverrides.slotTagWeights)) {
        const target = slotTagWeights[slot] ? { ...slotTagWeights[slot] } : {};
        for (const [tag, weight] of Object.entries(table)) {
          target[tag] = round3(clampMetaWeight(weight));
        }
        slotTagWeights[slot] = target;
      }
    }
    if (options.manualOverrides.statOverrides) {
      for (const [statId, bonus] of Object.entries(options.manualOverrides.statOverrides)) {
        statOverrides[statId] = round3(clampMetaWeight(bonus));
      }
    }
  }

  // Build final slot reports using the resolved statOverrides
  const slotReports: MetaSlotReport[] = [];
  for (const [slot, data] of pendingSlotEntries.entries()) {
    const liftEntries: MetaStatLiftEntry[] = data.entries.map((item) => {
      const { obs, highRate, lowRate, lift, shrinkage, medianHigh, medianLow, magnitudeBonus, combinedScore } = item;
      const priorOverride = baseWeights.statOverrides[obs.baseStatId] ?? 0;
      const calibratedOverride = statOverrides[obs.baseStatId] ?? priorOverride;
      const entry: MetaStatLiftEntry = {
        statId: obs.baseStatId,
        label: obs.label,
        tagFamilies: obs.tagFamilies,
        highCount: obs.highCount,
        lowCount: obs.lowCount,
        highRate: round4(highRate),
        lowRate: round4(lowRate),
        lift: round3(lift),
        shrinkage: round3(shrinkage),
        magnitudeBonus: round3(magnitudeBonus),
        combinedScore: round3(combinedScore),
        priorOverride: round3(priorOverride),
        calibratedOverride: round3(calibratedOverride),
        deltaVsPrior: round3(calibratedOverride - priorOverride),
      };
      if (medianHigh !== undefined) entry.medianHigh = round3(medianHigh);
      if (medianLow !== undefined) entry.medianLow = round3(medianLow);
      return entry;
    });

    // Strict sign separation: never classify a positive score under falling (↓) or vice versa
    const topRising = liftEntries
      .filter((e) => e.calibratedOverride > 0 && e.combinedScore > 0)
      .sort(
        (a, b) =>
          b.combinedScore - a.combinedScore ||
          b.deltaVsPrior - a.deltaVsPrior ||
          b.highCount - a.highCount,
      )
      .slice(0, 5);

    const topFalling = liftEntries
      .filter((e) => e.calibratedOverride < 0 && e.combinedScore < 0)
      .sort(
        (a, b) =>
          a.combinedScore - b.combinedScore ||
          a.calibratedOverride - b.calibratedOverride ||
          b.lowCount - a.lowCount,
      )
      .slice(0, 3);

    const slotReport: MetaSlotReport = {
      slot,
      highSampleSize: data.highEffectiveN,
      lowSampleSize: data.lowEffectiveN,
      highRawSampleSize: data.highRawCount,
      lowRawSampleSize: data.lowRawCount,
      highDuplicatesRemoved: data.highDuplicatesRemoved,
      lowDuplicatesRemoved: data.lowDuplicatesRemoved,
      ...(data.highClassicCount !== undefined ? { highClassicCount: data.highClassicCount } : {}),
      ...(data.highPremiumCount !== undefined ? { highPremiumCount: data.highPremiumCount } : {}),
      ...(data.highBackfilledCount !== undefined
        ? { highBackfilledCount: data.highBackfilledCount }
        : {}),
      minSupportUsed: data.minSupportUsed,
      statsAnalyzed: liftEntries.length,
      topRising,
      topFalling,
      tagDeltas: data.tagDeltas,
      ...(data.topSynergies.length > 0 ? { topSynergies: data.topSynergies } : {}),
      ...(data.topAntiSynergies.length > 0 ? { topAntiSynergies: data.topAntiSynergies } : {}),
    };
    if (data.sample.highTotalHits !== undefined) {
      slotReport.highTotalHits = data.sample.highTotalHits;
    }
    if (data.sample.lowTotalHits !== undefined) {
      slotReport.lowTotalHits = data.sample.lowTotalHits;
    }
    slotReports.push(slotReport);
  }

  const snapshotCount = snapshot.mergeInfo?.snapshotCount ?? 1;
  const snapshotDates =
    snapshot.mergeInfo?.snapshotDates && snapshot.mergeInfo.snapshotDates.length > 0
      ? [...snapshot.mergeInfo.snapshotDates]
      : snapshot.collectedAt
        ? [snapshot.collectedAt]
        : [];
  const rawTotalItems = totalRawHighItems + totalRawLowItems;
  const duplicateRatePct =
    rawTotalItems > 0 ? round2((totalDuplicatesRemoved / rawTotalItems) * 100) : 0;

  const sampleSummary: MetaSampleSummary = {
    totalHighItems,
    totalLowItems,
    slotsAnalyzed:
      slotReports.filter((s) => s.highSampleSize > 0 && s.lowSampleSize > 0).length +
      (waystoneSummary ? 1 : 0),
    snapshotCount,
    snapshotDates,
    rawTotalItems,
    duplicatesRemoved: totalDuplicatesRemoved,
    duplicateRatePct,
    ...(hasAnyStratified
      ? {
          highClassicCount: totalHighClassic,
          highPremiumCount: totalHighPremium,
          highBackfilledCount: totalHighBackfilled,
        }
      : {}),
    slotCounts,
  };

  const noteParts = [options.notes, options.manualOverrides?.notes].filter(
    (s): s is string => typeof s === 'string' && s.trim().length > 0,
  );

  const rawWeights: MetaWeights = {
    version: 1,
    league: snapshot.league,
    generatedAt,
    source: 'meta-sync',
    slotTagWeights,
    statOverrides,
    sampleSummary,
  };
  if (Object.keys(slotTagSynergies).length > 0) {
    rawWeights.slotTagSynergies = slotTagSynergies;
  }
  if (noteParts.length > 0) {
    rawWeights.notes = noteParts.join(' | ');
  }

  const validated = validateMetaWeights(rawWeights, baseWeights.slotTagWeights);
  if (!validated.ok) {
    throw new Error(`Calibration produced invalid MetaWeights: ${validated.error}`);
  }

  const reportMinSupport =
    explicitMinSupport ??
    (slotReports.length > 0
      ? Math.max(
          5,
          Math.round(
            slotReports.reduce((sum, s) => sum + s.minSupportUsed, 0) / slotReports.length,
          ),
        )
      : 5);

  const finalReport: MetaCalibrationReport = {
    league: snapshot.league,
    generatedAt,
    alpha: statAlpha,
    minSupport: reportMinSupport,
    epsilon,
    totalHighItems,
    totalLowItems,
    snapshotCount,
    snapshotDates,
    rawTotalItems,
    duplicatesRemoved: totalDuplicatesRemoved,
    duplicateRatePct,
    ...(hasAnyStratified
      ? {
          highClassicCount: totalHighClassic,
          highPremiumCount: totalHighPremium,
          highBackfilledCount: totalHighBackfilled,
        }
      : {}),
    slots: slotReports,
  };
  if (waystoneSummary) {
    finalReport.waystoneSummary = waystoneSummary;
  }

  return {
    weights: validated.weights,
    report: finalReport,
  };
}
