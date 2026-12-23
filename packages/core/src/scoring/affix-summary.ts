import { DEFAULT_CORE_LOCALE, type CoreLocale } from '../i18n.js';
import {
  MAGIC_ONLY_AFFIX_CATEGORIES,
  getMaxAffixSlots,
  type AffixType,
  type ParsedItem,
  type ParsedMod,
} from '../parser/item-parser.js';
import type { RankedMod } from './mod-ranking.js';

export interface AffixSideSummary {
  used: number;
  max: number;
  open: number;
  totalScore: number;
  strongCount: number;
}

export type AffixDominance = 'prefix' | 'suffix' | 'balanced';

export interface AffixBalanceSummary {
  prefixes: AffixSideSummary;
  suffixes: AffixSideSummary;
  dominant: AffixDominance;
  craftNote: string;
  craftTooltip: string;
}

const AFFIX_SECTIONS = new Set<ParsedMod['section']>([
  'explicit',
  'fractured',
  'desecrated',
  'crafted',
]);

const EXCLUDED_EXACT_CATEGORIES = new Set([
  'sanctum.relic',
  'flask.charm',
  'flask',
  'flask.life',
  'flask.mana',
  'card',
  'unknown',
]);

const STRONG_MOD_MIN_SCORE = 2.5;
const DOMINANCE_MIN_DIFF = 1.5;
const DOMINANCE_MIN_RATIO = 1.25;

function round1(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

function isCategoryEligibleForAffixBalance(item: ParsedItem): boolean {
  if (
    item.states.corrupted ||
    item.states.doubleCorrupted ||
    item.states.mirrored ||
    item.isUnique ||
    item.rarity === 'Unique' ||
    item.rarity === 'Currency' ||
    item.rarity === 'Gem' ||
    item.rarity === 'Quest' ||
    item.rarity === 'Normal'
  ) {
    return false;
  }
  if (
    item.category.startsWith('currency') ||
    item.category.startsWith('gem.') ||
    item.category.startsWith('map.') ||
    item.category.startsWith('flask') ||
    EXCLUDED_EXACT_CATEGORIES.has(item.category)
  ) {
    return false;
  }
  return item.rarity === 'Rare' || item.rarity === 'Magic';
}

function resolveMaxSlots(item: ParsedItem): { maxPrefixes: number; maxSuffixes: number } {
  const cap = getMaxAffixSlots(item.category, item.rarity);
  if (MAGIC_ONLY_AFFIX_CATEGORIES.has(item.category)) {
    return cap;
  }
  if (item.affixCounts.maxPrefixes > 0 && item.affixCounts.maxSuffixes > 0) {
    return {
      maxPrefixes: item.affixCounts.maxPrefixes,
      maxSuffixes: item.affixCounts.maxSuffixes,
    };
  }
  if (cap.maxPrefixes > 0 && cap.maxSuffixes > 0) {
    return cap;
  }
  return { maxPrefixes: 3, maxSuffixes: 3 };
}

function summarizeSide(
  groups: Map<number, number>,
  maxSlots: number,
): AffixSideSummary {
  const used = groups.size;
  const open = Math.max(0, maxSlots - used);
  let sum = 0;
  let strongCount = 0;
  for (const score of groups.values()) {
    if (score > 0) {
      sum += score;
    }
    if (score >= STRONG_MOD_MIN_SCORE) {
      strongCount += 1;
    }
  }
  return {
    used,
    max: maxSlots,
    open,
    totalScore: round1(sum),
    strongCount,
  };
}

function buildCraftTooltip(
  prefixes: AffixSideSummary,
  suffixes: AffixSideSummary,
  dominant: AffixDominance,
  craftNote: string,
  locale: CoreLocale,
): string {
  const isFr = locale === 'fr';
  const openParts: string[] = [];
  if (prefixes.open > 0) {
    openParts.push(
      isFr
        ? `${prefixes.open} préfixe${prefixes.open > 1 ? 's' : ''} libre${prefixes.open > 1 ? 's' : ''}`
        : `${prefixes.open} open prefix${prefixes.open > 1 ? 'es' : ''}`,
    );
  }
  if (suffixes.open > 0) {
    openParts.push(
      isFr
        ? `${suffixes.open} suffixe${suffixes.open > 1 ? 's' : ''} libre${suffixes.open > 1 ? 's' : ''}`
        : `${suffixes.open} open suffix${suffixes.open > 1 ? 'es' : ''}`,
    );
  }
  const maxTotal = prefixes.max + suffixes.max;
  const openDesc =
    openParts.length > 0
      ? openParts.join(', ')
      : isFr
        ? `aucun slot libre (${maxTotal}/${maxTotal})`
        : `no open slots (${maxTotal}/${maxTotal})`;

  let advice = isFr
    ? 'Équilibre préfixes/suffixes (craft ou revente directe)'
    : 'Balanced prefixes/suffixes (craft or sell as-is)';
  if (dominant === 'prefix') {
    advice = isFr
      ? suffixes.open > 0
        ? 'Préserver les Préfixes (Omen / Fracture / Exalt sur Suffixe libre)'
        : 'Préserver les Préfixes (Omen d’annulation Suffixe / Fracture Préfixe)'
      : suffixes.open > 0
        ? 'Preserve Prefixes (Omen / Fracture / Exalt on open Suffix)'
        : 'Preserve Prefixes (Suffix annul Omen / Fracture Prefix)';
  } else if (dominant === 'suffix') {
    advice = isFr
      ? prefixes.open > 0
        ? 'Préserver les Suffixes (Omen / Fracture / Exalt sur Préfixe libre)'
        : 'Préserver les Suffixes (Omen d’annulation Préfixe / Fracture Suffixe)'
      : prefixes.open > 0
        ? 'Preserve Suffixes (Omen / Fracture / Exalt on open Prefix)'
        : 'Preserve Suffixes (Prefix annul Omen / Fracture Suffix)';
  }

  return isFr
    ? `${craftNote} · Forts (>=2.5) : ${prefixes.strongCount}P / ${suffixes.strongCount}S · ${openDesc} · ${advice}`
    : `${craftNote} · Strong (>=2.5): ${prefixes.strongCount}P / ${suffixes.strongCount}S · ${openDesc} · ${advice}`;
}

/**
 * Summarizes the prefix vs suffix value balance on craftable Rare/Magic gear & jewels
 * (`explicit`, `fractured`, `desecrated`, `crafted`), returning `null` for
 * Corrupted/Mirrored items, non-applicable categories (Uniques, Currency, Waystones,
 * Tablets, Relics, Charms, etc.), or when Prefix/Suffix side data is unavailable (plain Ctrl+C without Alt).
 */
export function computeAffixBalance(
  item: ParsedItem,
  rankedMods: readonly RankedMod[],
  locale: CoreLocale = DEFAULT_CORE_LOCALE,
): AffixBalanceSummary | null {
  if (!isCategoryEligibleForAffixBalance(item)) {
    return null;
  }

  const scoreByModId = new Map<string, number>();
  for (const rm of rankedMods) {
    scoreByModId.set(rm.mod.id, rm.score);
  }

  const prefixGroups = new Map<number, number>();
  const suffixGroups = new Map<number, number>();
  let affixModCount = 0;
  let sidedAffixModCount = 0;

  for (const mod of item.mods) {
    if (!AFFIX_SECTIONS.has(mod.section)) {
      continue;
    }
    affixModCount += 1;

    const side: AffixType | undefined = mod.affixType;
    if (!side) {
      continue;
    }
    sidedAffixModCount += 1;

    const targetMap = side === 'prefix' ? prefixGroups : suffixGroups;
    const rawScore = mod.unrevealed ? 0 : Math.max(0, scoreByModId.get(mod.id) ?? 0);
    const prevScore = targetMap.get(mod.affixGroupId);
    if (prevScore === undefined || rawScore > prevScore) {
      targetMap.set(mod.affixGroupId, rawScore);
    }
  }

  // In plain Ctrl+C mode without Alt decorators, Prefix/Suffix assignment is unknown.
  if (affixModCount > 0 && sidedAffixModCount === 0) {
    return null;
  }

  const { maxPrefixes, maxSuffixes } = resolveMaxSlots(item);
  const prefixes = summarizeSide(prefixGroups, maxPrefixes);
  const suffixes = summarizeSide(suffixGroups, maxSuffixes);

  const diff = prefixes.totalScore - suffixes.totalScore;
  const highSide = Math.max(prefixes.totalScore, suffixes.totalScore);
  const lowSide = Math.min(prefixes.totalScore, suffixes.totalScore);

  let dominant: AffixDominance = 'balanced';
  if (
    Math.abs(diff) >= DOMINANCE_MIN_DIFF &&
    (lowSide === 0 || highSide >= lowSide * DOMINANCE_MIN_RATIO)
  ) {
    dominant = diff > 0 ? 'prefix' : 'suffix';
  }

  const isFr = locale === 'fr';
  const craftNote =
    dominant === 'prefix'
      ? isFr
        ? 'Valeur sur les Préfixes'
        : 'Value in Prefixes'
      : dominant === 'suffix'
        ? isFr
          ? 'Valeur sur les Suffixes'
          : 'Value in Suffixes'
        : isFr
          ? 'Équilibré'
          : 'Balanced';

  return {
    prefixes,
    suffixes,
    dominant,
    craftNote,
    craftTooltip: buildCraftTooltip(prefixes, suffixes, dominant, craftNote, locale),
  };
}
