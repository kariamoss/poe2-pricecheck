import type { CurrencyId } from '../data/currency-rates.js';
import type { TradeItemCategory, TradeStatCategory } from '../data/trade-data.js';
import type { ParsedItem, ParsedMod } from '../parser/item-parser.js';
import {
  PROPERTY_COMPOSING_BASE_STAT_IDS,
  type EquipmentPropertyKey,
} from '../parser/pseudo-mods.js';
import type {
  ItemRankingResult,
  MapFilterKey,
  SelectedFilterCandidate,
} from '../scoring/mod-ranking.js';

export type TradeSearchStatus = 'securable' | 'online' | 'any';

export type TradePriceOption = 'exalted_divine' | 'exalted' | 'divine' | 'chaos' | 'any';

export type TradeRarityOption =
  | 'any'
  | 'normal'
  | 'magic'
  | 'rare'
  | 'unique'
  | 'uniquefoil'
  | 'nonunique';

export type TradeIndexedOption =
  | '1hour'
  | '3hours'
  | '12hours'
  | '1day'
  | '3days'
  | '1week'
  | '1month'
  | 'any';

export type EquipmentFilterKey =
  | 'damage'
  | 'aps'
  | 'crit'
  | 'dps'
  | 'pdps'
  | 'edps'
  | 'reload_time'
  | 'ar'
  | 'ev'
  | 'es'
  | 'ward'
  | 'block'
  | 'spirit'
  | 'rune_sockets'
  | 'total_augment_sockets';

export interface TradeMinMaxValue {
  min?: number;
  max?: number;
}

export interface TradeOptionValue {
  option: string;
}

export interface TradeStatFilter {
  id: string;
  value?: TradeMinMaxValue;
  disabled?: boolean;
}

export interface TradeWeight2Filter {
  id: string;
  value: { weight: number };
  disabled?: boolean;
}

export type TradeStatGroup =
  | {
      type: 'and';
      filters: TradeStatFilter[];
      disabled?: boolean;
    }
  | {
      type: 'weight2';
      filters: TradeWeight2Filter[];
      value?: TradeMinMaxValue;
      disabled?: boolean;
    };

export interface TradeSearchQueryFilters {
  type_filters?: {
    filters: {
      category?: TradeOptionValue;
      rarity?: TradeOptionValue;
      ilvl?: TradeMinMaxValue;
      quality?: TradeMinMaxValue;
    };
  };
  equipment_filters?: {
    filters: Partial<Record<EquipmentFilterKey, TradeMinMaxValue>>;
  };
  req_filters?: {
    filters: {
      lvl?: TradeMinMaxValue;
    };
  };
  map_filters?: {
    filters: {
      map_tier?: TradeMinMaxValue;
      map_bonus?: TradeMinMaxValue;
      map_iiq?: TradeMinMaxValue;
      map_iir?: TradeMinMaxValue;
      map_packsize?: TradeMinMaxValue;
      map_magic_monsters?: TradeMinMaxValue;
      map_rare_monsters?: TradeMinMaxValue;
      map_revives?: TradeMinMaxValue;
      ultimatum_hint?: TradeOptionValue;
    };
  };
  misc_filters?: {
    filters: {
      corrupted?: TradeOptionValue;
      twice_corrupted?: TradeOptionValue;
      identified?: TradeOptionValue;
      sanctified?: TradeOptionValue;
      mirrored?: TradeOptionValue;
      gem_level?: TradeMinMaxValue;
      area_level?: TradeMinMaxValue;
    };
  };
  trade_filters?: {
    filters: {
      account?: { input: string };
      sale_type?: TradeOptionValue;
      collapse?: TradeOptionValue;
      price?: TradeMinMaxValue & { option?: string };
      indexed?: TradeOptionValue;
    };
  };
}

export interface TradeSearchPayload {
  query: {
    status: { option: TradeSearchStatus };
    name?: string;
    type?: string;
    stats?: TradeStatGroup[];
    filters: TradeSearchQueryFilters;
  };
  sort: {
    price?: 'asc' | 'desc';
    indexed?: 'asc' | 'desc';
  };
}

export interface FilterOverride {
  /** Filter ID (`explicit.stat_*`, `pseudo.pseudo_*`, `PDPS`, `pdps`, `ar`, `type.base`, `type.ilvl`, `type.rarity`, etc.) */
  id: string;
  /** Explicitly enable (`true`) or disable (`false`) this filter */
  enabled?: boolean;
  /** Override fuzzy lower bound (`null` clears `min` to match stat presence only) */
  min?: number | null;
  /** Override upper bound (`null` clears `max`) */
  max?: number | null;
  /** Optional string option override (e.g. for `type.rarity`) */
  option?: string | null;
  /** Override fuzzy percentage just for this filter */
  fuzzyPct?: number;
}

export interface BuildTradeQueryOptions {
  /** Listing availability status (default: `'securable'` — Instant Buyout PoE2) */
  status?: TradeSearchStatus;
  /** Fuzzy lower-bound tolerance for numeric values (default: `0.10` = 10%) */
  fuzzyPct?: number;
  /** Force generating a Trade2 search query even for direct-currency items */
  forceSearch?: boolean;
  /** Collapse listings by seller account (default: `true`) */
  collapse?: boolean;
  /** Minimum price filter in trade_filters (default: `0`) */
  minPrice?: number;
  /**
   * Optional `type_filters.filters.rarity.option` override.
   * Defaults to `'nonunique'` on Rare/Magic, `'normal'` on Normal bases, `'unique'` on Unique.
   */
  rarityOption?: TradeRarityOption;
  /**
   * Price currency filter in `trade_filters.filters.price.option` (default: `'any'`).
   * Use `'exalted_divine'`, `'exalted'`, `'divine'`, or `'chaos'` to restrict currency.
   */
  priceOption?: TradePriceOption;
  /**
   * Listing age / freshness filter in `trade_filters.filters.indexed.option`.
   * Use `'any'` or omit to include listings of any age.
   */
  indexed?: TradeIndexedOption;
  /** Interactive UI filter overrides (enable/disable mods, adjust min/max) */
  overrides?: FilterOverride[];
  /** Optional Trade2 stats metadata to verify live `pseudo.*` support dynamically */
  tradeStats?: TradeStatCategory[];
  /** Optional Trade2 items metadata to extract exact baseType on Magic items */
  tradeItems?: TradeItemCategory[];
  /** Explicit set of `pseudo.*` IDs supported natively by `/api/trade2/data/stats` */
  knownPseudoStatIds?: ReadonlySet<string>;
  /**
   * Whether `weight2` stat groups are allowed (default: `true`).
   * Set `false` for unauthenticated Trade2 sessions (no `POESESSID`) so single-source
   * weight2 pseudo-mods simplify to `and` filters and multi-source ones are omitted.
   */
  allowWeight2?: boolean;
  /**
   * Optional maximum required level filter (`req_filters.filters.lvl.max`) for leveling gear.
   * - `number`: sets `lvl.max` explicitly
   * - `true`: enables `lvl.max = item.requirements.level` on leveling gear (`reqLvl <= 45`)
   * - `false`: disables even the default for leveling weapons
   * - `undefined` (default): enabled by default for leveling weapons (`reqLvl > 0 && reqLvl <= 45`) with good stats
   */
  maxRequiredLevel?: number | boolean;
}

export interface AppliedFilterSummary {
  id: string;
  candidateId?: string;
  kind: 'property' | 'pseudo' | 'mod' | 'misc';
  label: string;
  score: number;
  tradeFilterKey?: EquipmentFilterKey | MapFilterKey;
  min?: number;
  max?: number;
  option?: string;
  weight2?: boolean;
  sourceHashes?: string[];
}

export interface DirectCurrencyInfo {
  typeLine: string;
  category: string;
  stackSize: number;
  knownCurrencyId?: CurrencyId;
}

export interface BuiltTradeQuery {
  mode: 'direct-currency' | 'trade-search';
  payload?: TradeSearchPayload;
  directCurrency?: DirectCurrencyInfo;
  appliedFilters: AppliedFilterSummary[];
  tradeCategory?: string;
  fuzzyPct: number;
}

/**
 * Verified `pseudo.*` stat IDs present in `/api/trade2/data/stats` (PoE2).
 * Any `pseudo.*` ID absent from this set (e.g. `pseudo_increased_item_found_rarity`,
 * `pseudo_adds_*`, `pseudo_increased_*_spell_damage`) is automatically serialized
 * as a Trade2 `weight2` stat group using its `sourceHashes`.
 */
export const DEFAULT_API_PSEUDO_STAT_IDS: ReadonlySet<string> = new Set([
  'pseudo.pseudo_total_cold_resistance',
  'pseudo.pseudo_total_fire_resistance',
  'pseudo.pseudo_total_lightning_resistance',
  'pseudo.pseudo_total_elemental_resistance',
  'pseudo.pseudo_total_chaos_resistance',
  'pseudo.pseudo_total_resistance',
  'pseudo.pseudo_count_resistances',
  'pseudo.pseudo_count_elemental_resistances',
  'pseudo.pseudo_total_all_elemental_resistances',
  'pseudo.pseudo_total_strength',
  'pseudo.pseudo_total_dexterity',
  'pseudo.pseudo_total_intelligence',
  'pseudo.pseudo_total_all_attributes',
  'pseudo.pseudo_total_attributes',
  'pseudo.pseudo_total_life',
  'pseudo.pseudo_total_mana',
  'pseudo.pseudo_total_energy_shield',
  'pseudo.pseudo_increased_energy_shield',
  'pseudo.pseudo_increased_movement_speed',
  'pseudo.pseudo_number_of_enchant_mods',
  'pseudo.pseudo_number_of_implicit_mods',
  'pseudo.pseudo_number_of_prefix_mods',
  'pseudo.pseudo_number_of_suffix_mods',
  'pseudo.pseudo_number_of_affix_mods',
  'pseudo.pseudo_number_of_desecrated_prefix_mods',
  'pseudo.pseudo_number_of_desecrated_suffix_mods',
  'pseudo.pseudo_number_of_desecrated_mods',
  'pseudo.pseudo_number_of_unrevealed_prefix_mods',
  'pseudo.pseudo_number_of_unrevealed_suffix_mods',
  'pseudo.pseudo_number_of_unrevealed_mods',
  'pseudo.pseudo_number_of_empty_prefix_mods',
  'pseudo.pseudo_number_of_empty_suffix_mods',
  'pseudo.pseudo_number_of_empty_affix_mods',
  'pseudo.pseudo_number_of_fractured_mods',
  'pseudo.pseudo_number_of_crafted_mods',
  'pseudo.pseudo_number_of_uses_remaining',
]);

/**
 * Valid `type_filters.filters.category.option` values from `/api/trade2/data/filters`.
 */
export const VALID_TRADE2_CATEGORIES: ReadonlySet<string> = new Set([
  'weapon',
  'weapon.onemelee',
  'weapon.unarmed',
  'weapon.claw',
  'weapon.dagger',
  'weapon.onesword',
  'weapon.oneaxe',
  'weapon.onemace',
  'weapon.spear',
  'weapon.flail',
  'weapon.twomelee',
  'weapon.twosword',
  'weapon.twoaxe',
  'weapon.twomace',
  'weapon.warstaff',
  'weapon.talisman',
  'weapon.ranged',
  'weapon.bow',
  'weapon.crossbow',
  'weapon.caster',
  'weapon.wand',
  'weapon.sceptre',
  'weapon.staff',
  'weapon.rod',
  'weapon.trap',
  'armour',
  'armour.helmet',
  'armour.chest',
  'armour.gloves',
  'armour.boots',
  'armour.quiver',
  'armour.shield',
  'armour.focus',
  'armour.buckler',
  'accessory',
  'accessory.amulet',
  'accessory.belt',
  'accessory.ring',
  'gem',
  'gem.activegem',
  'gem.supportgem',
  'gem.metagem',
  'jewel',
  'flask',
  'flask.life',
  'flask.mana',
  'flask.charm',
  'map',
  'map.waystone',
  'map.fragment',
  'map.logbook',
  'map.breachstone',
  'map.barya',
  'map.bosskey',
  'map.ultimatum',
  'map.tablet',
  'card',
  'sanctum.relic',
  'wombgift',
  'currency',
  'currency.omen',
  'currency.socketable',
  'currency.rune',
  'currency.soulcore',
  'currency.idol',
]);

const PROPERTY_TO_EQUIPMENT_KEY: Record<string, EquipmentFilterKey> = {
  PDPS: 'pdps',
  pdps: 'pdps',
  EDPS: 'edps',
  edps: 'edps',
  DPS: 'dps',
  dps: 'dps',
  Armour: 'ar',
  ar: 'ar',
  EvasionRating: 'ev',
  ev: 'ev',
  EnergyShield: 'es',
  es: 'es',
  Ward: 'ward',
  ward: 'ward',
  Spirit: 'spirit',
  spirit: 'spirit',
  RuneSockets: 'rune_sockets',
  rune_sockets: 'rune_sockets',
  AttacksPerSecond: 'aps',
  aps: 'aps',
  CriticalStrikeChance: 'crit',
  crit: 'crit',
};

const DECIMAL_EQUIPMENT_KEYS = new Set<EquipmentFilterKey>(['aps', 'crit', 'reload_time']);

const MAP_FILTER_META: Record<
  MapFilterKey,
  { label: string; extract: (item: ParsedItem) => number | undefined; exactRange?: boolean }
> = {
  map_tier: { label: 'Waystone Tier', extract: (i) => i.properties.waystoneTier, exactRange: true },
  map_iiq: { label: 'Item Quantity', extract: (i) => i.properties.itemQuantity },
  map_iir: { label: 'Item Rarity', extract: (i) => i.properties.itemRarity },
  map_packsize: { label: 'Monster Pack Size', extract: (i) => i.properties.packSize },
  map_rare_monsters: { label: 'Rare Monsters', extract: (i) => i.properties.rareMonsters },
  map_magic_monsters: { label: 'Magic Monsters', extract: (i) => i.properties.magicMonsters },
  map_bonus: { label: 'Waystone Drop Chance', extract: (i) => i.properties.waystoneDropChance },
  map_revives: { label: 'Revives Available', extract: (i) => i.properties.revives },
};

const EXACT_BASE_ENDGAME_CATEGORIES = new Set([
  'map.tablet',
  'map.logbook',
  'map.barya',
  'map.ultimatum',
  'sanctum.relic',
  'wombgift',
  'flask.charm',
  'flask.life',
  'flask.mana',
]);

export function isSpecialJewelBase(baseType: string): boolean {
  const trimmed = baseType.trim();
  return (
    /^time-lost\b/i.test(trimmed) ||
    /^diamond$/i.test(trimmed) ||
    /^timeless jewel$/i.test(trimmed)
  );
}

const AREA_LEVEL_ENDGAME_CATEGORIES = new Set([
  'map.logbook',
  'map.barya',
  'map.ultimatum',
]);

const KNOWN_DIRECT_CURRENCY_NAME_MAP: Record<string, CurrencyId> = {
  'exalted orb': 'exalted',
  'divine orb': 'divine',
  'chaos orb': 'chaos',
};

/**
 * Extract supported `pseudo.*` stat IDs from loaded `/api/trade2/data/stats` categories.
 */
export function extractKnownPseudoStatIds(stats: TradeStatCategory[]): Set<string> {
  const ids = new Set<string>();
  const pseudoCat = stats.find((c) => c.id === 'pseudo');
  if (pseudoCat) {
    for (const entry of pseudoCat.entries) {
      ids.add(entry.id);
    }
  }
  return ids.size > 0 ? ids : new Set(DEFAULT_API_PSEUDO_STAT_IDS);
}

/**
 * Determine whether a parsed item qualifies for direct currency/exchange valuation
 * instead of consuming Trade2 search quota.
 */
export function isDirectCurrencyItem(item: ParsedItem): boolean {
  if (item.category === 'currency' || item.category.startsWith('currency.')) {
    return true;
  }
  if (
    item.category === 'map.fragment' ||
    item.category === 'map.bosskey' ||
    item.category === 'map.breachstone'
  ) {
    return true;
  }
  if (item.rarity === 'Currency' && !item.category.startsWith('gem.')) {
    return true;
  }
  return false;
}

/**
 * Determine whether an item is a crafting base that should auto-filter by Base (`typeLine`)
 * and Item Level (`ilvl`): Normal white base, high-level Magic base (`iLvl >= 75`),
 * or a Fractured item without high DPS / finished mod count.
 */
export function isCrafterBaseItem(item: ParsedItem): boolean {
  if (
    item.isUnique ||
    isDirectCurrencyItem(item) ||
    item.category.startsWith('gem.') ||
    item.category.startsWith('map.') ||
    item.category === 'card' ||
    item.category === 'sanctum.relic'
  ) {
    return false;
  }
  if (item.rarity === 'Normal') {
    return true;
  }
  if (item.rarity === 'Magic' && (item.itemLevel ?? 0) >= 75) {
    return true;
  }
  if (item.states.fractured) {
    if (item.category.startsWith('weapon.')) {
      const effDps =
        item.normalizedProperties.normalizedTotalDps ?? item.normalizedProperties.totalDps ?? 0;
      return effDps < 150;
    }
    return item.mods.length <= 2;
  }
  return false;
}

/**
 * Default Trade2 `type_filters.filters.rarity.option` for a parsed item.
 */
export function getDefaultTradeRarityOption(item: ParsedItem): TradeRarityOption {
  if (item.isUnique || item.rarity === 'Unique') {
    return 'unique';
  }
  if (
    item.category === 'map.waystone' ||
    item.category === 'map.logbook' ||
    item.category === 'map.barya' ||
    item.category === 'map.ultimatum'
  ) {
    return 'nonunique';
  }
  if (item.rarity === 'Normal') {
    return 'normal';
  }
  if (item.rarity === 'Rare' || item.rarity === 'Magic') {
    return 'nonunique';
  }
  return 'any';
}

function applyFuzzyMin(value: number, fuzzyPct: number, decimalPrecision = false): number {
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

function extractModScalarValue(mod: ParsedMod): number | undefined {
  const match = mod.statMatch;
  if (!match || match.values.length === 0) {
    return undefined;
  }
  if (match.values.length === 2) {
    return (match.values[0]!.value + match.values[1]!.value) / 2;
  }
  return match.values[0]!.value;
}

function resolveEquipmentPropertyValue(item: ParsedItem, eqKey: EquipmentFilterKey): number | undefined {
  const np = item.normalizedProperties;
  switch (eqKey) {
    case 'pdps':
      return np.normalizedPdps ?? np.pdps;
    case 'edps':
      return np.edps;
    case 'dps':
      return np.normalizedTotalDps ?? np.totalDps;
    case 'ar':
      return np.normalizedArmour ?? np.armour;
    case 'ev':
      return np.normalizedEvasionRating ?? np.evasionRating;
    case 'es':
      return np.normalizedEnergyShield ?? np.energyShield;
    case 'ward':
      return np.normalizedWard ?? np.ward;
    case 'spirit':
      return np.spirit;
    case 'rune_sockets':
      return item.sockets?.runeSockets;
    case 'aps':
      return np.attacksPerSecond;
    case 'crit':
      return np.criticalStrikeChance;
    default:
      return undefined;
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Resolve the canonical Trade2 base `type` for an item.
 * For `Magic` items (whose clipboard `typeLine` mixes prefix/base/suffix like `"Vigorous Gold Ring"`
 * or `"Composite Bow of Alacrity"`), strips modifier names or matches against `/api/trade2/data/items`.
 */
export function resolveExactBaseType(item: ParsedItem, tradeItems?: TradeItemCategory[]): string {
  const raw = item.typeLine.trim();
  if (!raw || item.rarity !== 'Magic') {
    return raw;
  }

  if (tradeItems && tradeItems.length > 0) {
    let bestMatch = '';
    for (const cat of tradeItems) {
      for (const entry of cat.entries) {
        if (entry.flags?.unique || !entry.type) {
          continue;
        }
        const candidate = entry.type.trim();
        if (candidate.length <= bestMatch.length || !raw.includes(candidate)) {
          continue;
        }
        const boundaryRe = new RegExp(`(?:^|\\s)${escapeRegex(candidate)}(?:$|\\s)`);
        if (boundaryRe.test(raw)) {
          bestMatch = candidate;
        }
      }
    }
    if (bestMatch) {
      return bestMatch;
    }
  }

  // Fallback without tradeItems: strip parsed prefix/suffix modifier names
  let cleaned = raw;
  for (const mod of item.mods) {
    if (mod.modifierName && mod.affixType === 'prefix') {
      const prefixRe = new RegExp(`^${escapeRegex(mod.modifierName.trim())}\\s+`, 'i');
      cleaned = cleaned.replace(prefixRe, '');
    }
  }
  for (const mod of item.mods) {
    if (mod.modifierName && mod.affixType === 'suffix') {
      const suffixRe = new RegExp(`\\s+${escapeRegex(mod.modifierName.trim())}$`, 'i');
      cleaned = cleaned.replace(suffixRe, '');
    }
  }
  // If non-advanced Ctrl+C copy without tradeItems, strip trailing " of ..." suffix
  if (!item.hasAdvancedDecorators) {
    cleaned = cleaned.replace(/\s+of\s+.+$/i, '');
  }
  return cleaned.trim() || raw;
}

function canonicalOverrideKey(id: string): string {
  const mapped = PROPERTY_TO_EQUIPMENT_KEY[id];
  return mapped ? `eq:${mapped}` : id;
}

function resolveCandidateFromItem(
  rawId: string,
  item: ParsedItem,
  ranking: ItemRankingResult,
): SelectedFilterCandidate | undefined {
  if (Object.prototype.hasOwnProperty.call(MAP_FILTER_META, rawId)) {
    const mapKey = rawId as MapFilterKey;
    const meta = MAP_FILTER_META[mapKey];
    const val = meta.extract(item);
    if (val !== undefined && Number.isFinite(val)) {
      const candidate: SelectedFilterCandidate = {
        kind: 'map',
        id: mapKey,
        label: meta.label,
        value: val,
        score: 3,
        weightedSum: false,
      };
      if (meta.exactRange) {
        candidate.exactRange = true;
      }
      return candidate;
    }
  }

  const eqKey = PROPERTY_TO_EQUIPMENT_KEY[rawId];
  if (eqKey) {
    const rankedProp = ranking.rankedProperties.find(
      (p) => PROPERTY_TO_EQUIPMENT_KEY[p.property] === eqKey,
    );
    if (rankedProp) {
      return {
        kind: 'property',
        id: rankedProp.property,
        label: rankedProp.property,
        value: rankedProp.value,
        score: rankedProp.score,
        weightedSum: false,
      };
    }
    const val = resolveEquipmentPropertyValue(item, eqKey);
    if (val !== undefined) {
      return {
        kind: 'property',
        id: eqKey as EquipmentPropertyKey,
        label: eqKey,
        value: val,
        score: 0,
        weightedSum: false,
      };
    }
  }

  const rankedPseudo = ranking.rankedPseudoMods.find((p) => p.pseudoMod.id === rawId);
  if (rankedPseudo) {
    const candidate: SelectedFilterCandidate = {
      kind: 'pseudo',
      id: rankedPseudo.pseudoMod.id,
      label: rankedPseudo.pseudoMod.label,
      value: rankedPseudo.pseudoMod.value,
      score: rankedPseudo.score,
      weightedSum: rankedPseudo.pseudoMod.weightedSum,
    };
    if (rankedPseudo.pseudoMod.weight2Hashes !== undefined) {
      candidate.weight2Hashes = rankedPseudo.pseudoMod.weight2Hashes;
    }
    return candidate;
  }

  const rawPseudo = ranking.pseudoEvaluation.pseudoMods.find((p) => p.id === rawId);
  if (rawPseudo) {
    const candidate: SelectedFilterCandidate = {
      kind: 'pseudo',
      id: rawPseudo.id,
      label: rawPseudo.label,
      value: rawPseudo.value,
      score: 0,
      weightedSum: rawPseudo.weightedSum,
    };
    const hashes = rawPseudo.weight2Hashes ?? rawPseudo.sourceHashes;
    if (hashes.length > 0) {
      candidate.weight2Hashes = hashes;
    }
    return candidate;
  }

  // Empty Prefix / Suffix / Affix pseudo-mods for crafters (verified against trade2-data-stats.json)
  const maxTotalAffixes = item.affixCounts.maxPrefixes + item.affixCounts.maxSuffixes;
  const isAtAffixCap = maxTotalAffixes > 0 && item.affixCounts.totalAffixes >= maxTotalAffixes;
  if (
    rawId === 'pseudo.pseudo_number_of_empty_prefix_mods' &&
    !item.affixCounts.estimated &&
    !isAtAffixCap &&
    item.affixCounts.emptyPrefixes > 0 &&
    item.affixCounts.prefixes < item.affixCounts.maxPrefixes
  ) {
    return {
      kind: 'pseudo',
      id: rawId,
      label: '# Empty Prefix Modifiers',
      value: item.affixCounts.emptyPrefixes,
      score: 0,
      weightedSum: false,
    };
  }
  if (
    rawId === 'pseudo.pseudo_number_of_empty_suffix_mods' &&
    !item.affixCounts.estimated &&
    !isAtAffixCap &&
    item.affixCounts.emptySuffixes > 0 &&
    item.affixCounts.suffixes < item.affixCounts.maxSuffixes
  ) {
    return {
      kind: 'pseudo',
      id: rawId,
      label: '# Empty Suffix Modifiers',
      value: item.affixCounts.emptySuffixes,
      score: 0,
      weightedSum: false,
    };
  }
  if (rawId === 'pseudo.pseudo_number_of_empty_affix_mods' && item.affixCounts.emptyAffixes > 0) {
    return {
      kind: 'pseudo',
      id: rawId,
      label: '# Empty Modifiers',
      value: item.affixCounts.emptyAffixes,
      score: 0,
      weightedSum: false,
    };
  }

  const rankedMod = ranking.rankedMods.find(
    (m) => (m.mod.statMatch?.statId ?? m.mod.id) === rawId,
  );
  if (rankedMod) {
    return {
      kind: 'mod',
      id: rankedMod.mod.statMatch?.statId ?? rankedMod.mod.id,
      label: rankedMod.mod.rawText,
      section: rankedMod.mod.section,
      score: rankedMod.score,
      weightedSum: false,
      mod: rankedMod.mod,
    };
  }

  const rawMod = item.mods.find((m) => (m.statMatch?.statId ?? m.id) === rawId);
  if (rawMod) {
    return {
      kind: 'mod',
      id: rawMod.statMatch?.statId ?? rawMod.id,
      label: rawMod.rawText,
      section: rawMod.section,
      score: 0,
      weightedSum: false,
      mod: rawMod,
    };
  }

  return undefined;
}

/**
 * Build an official PoE2 Trade2 search payload (`POST /api/trade2/search/<league>`)
 * from a parsed item and its `modRanking` result, supporting `weight2` pseudo groups,
 * equipment filters, unique misc flags, direct-currency detection, and UI overrides.
 */
export function buildTradeQuery(
  item: ParsedItem,
  ranking: ItemRankingResult,
  options: BuildTradeQueryOptions = {},
): BuiltTradeQuery {
  const status: TradeSearchStatus = options.status ?? 'securable';
  const fuzzyPct = options.fuzzyPct ?? 0.10;
  const collapse = options.collapse ?? true;
  const minPrice = options.minPrice ?? 0;
  const priceOption: TradePriceOption = options.priceOption ?? 'any';
  const indexed = options.indexed;
  const forceSearch = options.forceSearch ?? false;
  const allowWeight2 = options.allowWeight2 ?? true;

  const knownPseudoIds =
    options.knownPseudoStatIds ??
    (options.tradeStats
      ? extractKnownPseudoStatIds(options.tradeStats)
      : DEFAULT_API_PSEUDO_STAT_IDS);

  const tradeCategory = VALID_TRADE2_CATEGORIES.has(item.category)
    ? item.category
    : undefined;

  const priceFilter: TradeMinMaxValue & { option?: string } = { min: minPrice };
  if (priceOption !== 'any') {
    priceFilter.option = priceOption;
  }

  const baseTradeFilters: NonNullable<TradeSearchQueryFilters['trade_filters']> = {
    filters: {
      price: priceFilter,
    },
  };
  if (collapse) {
    baseTradeFilters.filters.collapse = { option: 'true' };
  }
  if (indexed !== undefined && indexed !== 'any') {
    baseTradeFilters.filters.indexed = { option: indexed };
  }

  // 1. Direct-currency mode (Currency / Fragments / Runes / Omens)
  if (isDirectCurrencyItem(item)) {
    const knownCurrencyId = KNOWN_DIRECT_CURRENCY_NAME_MAP[item.typeLine.trim().toLowerCase()];
    const directCurrency: DirectCurrencyInfo = {
      typeLine: item.typeLine,
      category: item.category,
      stackSize: item.stackSize?.current ?? 1,
    };
    if (knownCurrencyId !== undefined) {
      directCurrency.knownCurrencyId = knownCurrencyId;
    }

    if (!forceSearch) {
      const result: BuiltTradeQuery = {
        mode: 'direct-currency',
        directCurrency,
        appliedFilters: [],
        fuzzyPct,
      };
      if (tradeCategory !== undefined) {
        result.tradeCategory = tradeCategory;
      }
      return result;
    }

    const currencyFilters: TradeSearchQueryFilters = {
      trade_filters: baseTradeFilters,
    };
    if (tradeCategory !== undefined) {
      currencyFilters.type_filters = {
        filters: {
          category: { option: tradeCategory },
        },
      };
    }

    const payload: TradeSearchPayload = {
      query: {
        status: { option: status },
        type: item.typeLine,
        filters: currencyFilters,
      },
      sort: { price: 'asc' },
    };

    const result: BuiltTradeQuery = {
      mode: 'trade-search',
      payload,
      directCurrency,
      appliedFilters: [],
      fuzzyPct,
    };
    if (tradeCategory !== undefined) {
      result.tradeCategory = tradeCategory;
    }
    return result;
  }

  // 2. Unique items: name + type + misc_filters
  if (item.isUnique) {
    const filters: TradeSearchQueryFilters = {
      misc_filters: {
        filters: {
          corrupted: { option: item.states.corrupted ? 'true' : 'false' },
          twice_corrupted: { option: item.states.doubleCorrupted ? 'true' : 'false' },
          identified: { option: item.states.unidentified ? 'false' : 'true' },
          sanctified: { option: item.states.sanctified ? 'true' : 'false' },
          mirrored: { option: item.states.mirrored ? 'true' : 'false' },
        },
      },
      trade_filters: baseTradeFilters,
    };

    const uniqueRarityOv = options.overrides?.find(
      (ov) => canonicalOverrideKey(ov.id) === 'type.rarity',
    );
    let effectiveUniqueRarity: TradeRarityOption = options.rarityOption ?? 'unique';
    if (uniqueRarityOv) {
      if (
        uniqueRarityOv.enabled === false ||
        uniqueRarityOv.option === null ||
        uniqueRarityOv.option === 'any'
      ) {
        effectiveUniqueRarity = 'any';
      } else if (typeof uniqueRarityOv.option === 'string') {
        effectiveUniqueRarity = uniqueRarityOv.option as TradeRarityOption;
      }
    }

    if (item.states.unidentified || effectiveUniqueRarity !== 'any') {
      const rarityToSend =
        effectiveUniqueRarity !== 'any'
          ? effectiveUniqueRarity
          : item.states.unidentified
            ? 'unique'
            : undefined;
      if (rarityToSend !== undefined || (item.states.unidentified && tradeCategory !== undefined)) {
        filters.type_filters = {
          filters: {
            ...(rarityToSend !== undefined ? { rarity: { option: rarityToSend } } : {}),
            ...(item.states.unidentified && tradeCategory !== undefined
              ? { category: { option: tradeCategory } }
              : {}),
          },
        };
      }
    }

    const query: TradeSearchPayload['query'] = {
      status: { option: status },
      filters,
    };
    if (item.name && !item.states.unidentified) {
      query.name = item.name;
    }
    if (item.typeLine) {
      query.type = item.typeLine;
    }

    const appliedFilters: AppliedFilterSummary[] = [
      ...(effectiveUniqueRarity !== 'any'
        ? [
            {
              id: 'type.rarity',
              kind: 'misc' as const,
              label: `Rarity: ${effectiveUniqueRarity}`,
              score: 0,
              option: effectiveUniqueRarity,
            },
          ]
        : []),
      {
        id: 'misc.corrupted',
        kind: 'misc',
        label: `Corrupted: ${item.states.corrupted ? 'Yes' : 'No'}`,
        score: 0,
      },
      {
        id: 'misc.twice_corrupted',
        kind: 'misc',
        label: `Twice Corrupted: ${item.states.doubleCorrupted ? 'Yes' : 'No'}`,
        score: 0,
      },
      {
        id: 'misc.identified',
        kind: 'misc',
        label: `Identified: ${item.states.unidentified ? 'No' : 'Yes'}`,
        score: 0,
      },
      {
        id: 'misc.sanctified',
        kind: 'misc',
        label: `Sanctified: ${item.states.sanctified ? 'Yes' : 'No'}`,
        score: 0,
      },
      {
        id: 'misc.mirrored',
        kind: 'misc',
        label: `Mirrored: ${item.states.mirrored ? 'Yes' : 'No'}`,
        score: 0,
      },
    ];

    const result: BuiltTradeQuery = {
      mode: 'trade-search',
      payload: {
        query,
        sort: { price: 'asc' },
      },
      appliedFilters,
      fuzzyPct,
    };
    if (tradeCategory !== undefined) {
      result.tradeCategory = tradeCategory;
    }
    return result;
  }

  // 3. Rare / Magic / other non-unique items
  const overrideByKey = new Map<string, FilterOverride>();
  if (options.overrides) {
    for (const ov of options.overrides) {
      overrideByKey.set(canonicalOverrideKey(ov.id), ov);
    }
  }

  const candidateMap = new Map<string, SelectedFilterCandidate>();
  for (const candidate of ranking.selectedFilters) {
    candidateMap.set(canonicalOverrideKey(candidate.id), candidate);
  }

  const SPECIAL_TYPE_AND_REQ_OVERRIDE_KEYS = new Set([
    'req.lvl',
    'req_filters.lvl',
    'maxRequiredLevel',
    'type.base',
    'type.ilvl',
    'type.rarity',
    'misc.corrupted',
    'misc.area_level',
    'map.ultimatum_hint',
  ]);

  // Apply explicit enable/disable overrides
  if (options.overrides) {
    for (const ov of options.overrides) {
      if (SPECIAL_TYPE_AND_REQ_OVERRIDE_KEYS.has(ov.id)) {
        continue;
      }
      const key = canonicalOverrideKey(ov.id);
      if (ov.enabled === false) {
        candidateMap.delete(key);
        continue;
      }
      if (ov.enabled === true && !candidateMap.has(key)) {
        const resolved = resolveCandidateFromItem(ov.id, item, ranking);
        if (resolved) {
          candidateMap.set(key, resolved);
        }
      }
    }
  }

  // Strictly deduplicate local mods (including fractured) composing any active aggregated property
  const blockedModIds = new Set<string>();
  const blockedAffixGroupIds = new Set<number>();
  const blockedBaseStatIds = new Set<string>();
  for (const candidate of candidateMap.values()) {
    if (candidate.kind === 'property') {
      const propKey = candidate.id;
      const composingStats = PROPERTY_COMPOSING_BASE_STAT_IDS[propKey];
      if (composingStats) {
        for (const sid of composingStats) {
          blockedBaseStatIds.add(sid);
        }
      }
      const link = ranking.pseudoEvaluation.propertyLinks[propKey];
      if (link) {
        for (const mid of link.sourceModIds) blockedModIds.add(mid);
        if (link.sourceAffixGroupIds) {
          for (const gid of link.sourceAffixGroupIds) blockedAffixGroupIds.add(gid);
        }
      }
      if (candidate.sourceModIds) {
        for (const mid of candidate.sourceModIds) blockedModIds.add(mid);
      }
      if (candidate.sourceAffixGroupIds) {
        for (const gid of candidate.sourceAffixGroupIds) blockedAffixGroupIds.add(gid);
      }
    } else if (candidate.kind === 'pseudo') {
      const pseudoRecord = ranking.pseudoEvaluation.pseudoMods.find((p) => p.id === candidate.id);
      const sourceModIds = candidate.sourceModIds ?? pseudoRecord?.sourceModIds ?? [];
      for (const mid of sourceModIds) {
        blockedModIds.add(mid);
      }
      if (candidate.id === 'pseudo.pseudo_increased_movement_speed') {
        blockedBaseStatIds.add('stat_2250533757');
      }
    }
  }
  for (const [key, candidate] of candidateMap.entries()) {
    if (candidate.kind !== 'mod') {
      continue;
    }
    const baseStatId = candidate.mod.statMatch?.baseStatId;
    if (
      blockedModIds.has(candidate.mod.id) ||
      blockedAffixGroupIds.has(candidate.mod.affixGroupId) ||
      (baseStatId !== undefined && blockedBaseStatIds.has(baseStatId))
    ) {
      candidateMap.delete(key);
    }
  }

  const equipmentFilters: Partial<Record<EquipmentFilterKey, TradeMinMaxValue>> = {};
  const mapFilters: NonNullable<TradeSearchQueryFilters['map_filters']>['filters'] = {};
  const miscFilters: NonNullable<TradeSearchQueryFilters['misc_filters']>['filters'] = {};
  const andFilters: TradeStatFilter[] = [];
  const seenAndStatIds = new Set<string>();
  const weight2Groups: TradeStatGroup[] = [];
  const appliedFilters: AppliedFilterSummary[] = [];

  const pushAndFilter = (statFilter: TradeStatFilter, summary: AppliedFilterSummary): void => {
    if (seenAndStatIds.has(statFilter.id)) {
      return;
    }
    seenAndStatIds.add(statFilter.id);
    andFilters.push(statFilter);
    appliedFilters.push(summary);
  };

  for (const [key, candidate] of candidateMap.entries()) {
    const override = overrideByKey.get(key);
    if (override?.enabled === false) {
      continue;
    }
    const localFuzzy = override?.fuzzyPct ?? fuzzyPct;

    if (candidate.kind === 'map') {
      const valRange: TradeMinMaxValue = {};
      if (override?.min !== undefined) {
        if (override.min !== null) {
          valRange.min = override.min;
        }
      } else if (candidate.exactRange) {
        valRange.min = candidate.value;
      } else {
        valRange.min = applyFuzzyMin(candidate.value, localFuzzy);
      }

      if (override?.max !== undefined) {
        if (override.max !== null) {
          valRange.max = override.max;
        }
      } else if (candidate.exactRange) {
        valRange.max = candidate.value;
      }

      mapFilters[candidate.id] = valRange;
      const summary: AppliedFilterSummary = {
        id: candidate.id,
        kind: 'property',
        label: candidate.label,
        score: candidate.score,
        tradeFilterKey: candidate.id,
      };
      if (valRange.min !== undefined) summary.min = valRange.min;
      if (valRange.max !== undefined) summary.max = valRange.max;
      appliedFilters.push(summary);
      continue;
    }

    if (candidate.kind === 'property') {
      const eqKey = PROPERTY_TO_EQUIPMENT_KEY[candidate.id];
      if (!eqKey) {
        continue;
      }
      const isDecimal = DECIMAL_EQUIPMENT_KEYS.has(eqKey);
      const valRange: TradeMinMaxValue = {};

      if (override?.min !== undefined) {
        if (override.min !== null) {
          valRange.min = override.min;
        }
      } else {
        valRange.min = applyFuzzyMin(candidate.value, localFuzzy, isDecimal);
      }

      if (override?.max !== undefined && override.max !== null) {
        valRange.max = override.max;
      }

      equipmentFilters[eqKey] = valRange;
      const summary: AppliedFilterSummary = {
        id: candidate.id,
        kind: 'property',
        label: candidate.label,
        score: candidate.score,
        tradeFilterKey: eqKey,
      };
      if (valRange.min !== undefined) summary.min = valRange.min;
      if (valRange.max !== undefined) summary.max = valRange.max;
      appliedFilters.push(summary);
      continue;
    }

    if (candidate.kind === 'pseudo') {
      const valRange: TradeMinMaxValue = {};
      if (override?.min !== undefined) {
        if (override.min !== null) {
          valRange.min = override.min;
        }
      } else {
        valRange.min = applyFuzzyMin(candidate.value, localFuzzy);
      }
      if (override?.max !== undefined && override.max !== null) {
        valRange.max = override.max;
      }

      const existsInApi = knownPseudoIds.has(candidate.id);
      const needsWeight2 = candidate.weightedSum || !existsInApi;

      if (needsWeight2) {
        const pseudoRecord = ranking.pseudoEvaluation.pseudoMods.find(
          (p) => p.id === candidate.id,
        );
        if (!allowWeight2) {
          const itemSourceHashes = Array.from(new Set(pseudoRecord?.sourceHashes ?? []));
          if (itemSourceHashes.length === 1 && !itemSourceHashes[0]!.startsWith('pseudo.')) {
            const directId = itemSourceHashes[0]!;
            const directOverride = overrideByKey.get(directId);
            if (directOverride?.enabled === false && override?.enabled !== true) {
              continue;
            }
            const effMin =
              directOverride?.min !== undefined
                ? directOverride.min === null
                  ? undefined
                  : directOverride.min
                : valRange.min;
            const effMax =
              directOverride?.max !== undefined
                ? directOverride.max === null
                  ? undefined
                  : directOverride.max
                : valRange.max;
            const statFilter: TradeStatFilter = { id: directId };
            if (effMin !== undefined || effMax !== undefined) {
              statFilter.value = {};
              if (effMin !== undefined) statFilter.value.min = effMin;
              if (effMax !== undefined) statFilter.value.max = effMax;
            }
            const summary: AppliedFilterSummary = {
              id: directId,
              candidateId: candidate.id,
              kind: 'mod',
              label: candidate.label,
              score: candidate.score,
              weight2: false,
            };
            if (effMin !== undefined) summary.min = effMin;
            if (effMax !== undefined) summary.max = effMax;
            pushAndFilter(statFilter, summary);
          }
          continue;
        }

        const rawHashes =
          candidate.weight2Hashes ??
          pseudoRecord?.weight2Hashes ??
          pseudoRecord?.sourceHashes ??
          [];
        const uniqueHashes = Array.from(new Set(rawHashes));
        if (uniqueHashes.length === 0) {
          continue;
        }

        const w2Group: TradeStatGroup = {
          type: 'weight2',
          filters: uniqueHashes.map((id) => ({ id, value: { weight: 1 } })),
        };
        if (valRange.min !== undefined || valRange.max !== undefined) {
          w2Group.value = valRange;
        }
        weight2Groups.push(w2Group);

        const summary: AppliedFilterSummary = {
          id: candidate.id,
          kind: 'pseudo',
          label: candidate.label,
          score: candidate.score,
          weight2: true,
          sourceHashes: uniqueHashes,
        };
        if (valRange.min !== undefined) summary.min = valRange.min;
        if (valRange.max !== undefined) summary.max = valRange.max;
        appliedFilters.push(summary);
      } else {
        const statFilter: TradeStatFilter = { id: candidate.id };
        if (valRange.min !== undefined || valRange.max !== undefined) {
          statFilter.value = valRange;
        }

        const summary: AppliedFilterSummary = {
          id: candidate.id,
          kind: 'pseudo',
          label: candidate.label,
          score: candidate.score,
          weight2: false,
        };
        if (valRange.min !== undefined) summary.min = valRange.min;
        if (valRange.max !== undefined) summary.max = valRange.max;
        pushAndFilter(statFilter, summary);
      }
      continue;
    }

    // Standard mod filter
    const statId = candidate.mod.statMatch?.statId;
    if (!statId) {
      continue;
    }
    const scalar = extractModScalarValue(candidate.mod);
    const valRange: TradeMinMaxValue = {};
    if (override?.min !== undefined) {
      if (override.min !== null) {
        valRange.min = override.min;
      }
    } else if (scalar !== undefined) {
      valRange.min = applyFuzzyMin(scalar, localFuzzy);
    }
    if (override?.max !== undefined && override.max !== null) {
      valRange.max = override.max;
    }

    const statFilter: TradeStatFilter = { id: statId };
    if (valRange.min !== undefined || valRange.max !== undefined) {
      statFilter.value = valRange;
    }

    const summary: AppliedFilterSummary = {
      id: statId,
      kind: 'mod',
      label: candidate.label,
      score: candidate.score,
    };
    if (valRange.min !== undefined) summary.min = valRange.min;
    if (valRange.max !== undefined) summary.max = valRange.max;
    pushAndFilter(statFilter, summary);
  }

  const statsGroups: TradeStatGroup[] = [];
  if (andFilters.length > 0 || weight2Groups.length === 0) {
    statsGroups.push({
      type: 'and',
      filters: andFilters,
    });
  }
  statsGroups.push(...weight2Groups);

  const queryFilters: TradeSearchQueryFilters = {
    trade_filters: baseTradeFilters,
  };

  // Crafter & Endgame Base filters: Base (query.type), iLvl (type_filters.ilvl), and Rarity (type_filters.rarity)
  const isCrafterDefault = isCrafterBaseItem(item);
  const resolvedBaseType = resolveExactBaseType(item, options.tradeItems);
  const isEndgameExactBase =
    EXACT_BASE_ENDGAME_CATEGORIES.has(item.category) ||
    (item.category === 'jewel' && isSpecialJewelBase(resolvedBaseType));
  const baseOverride = overrideByKey.get('type.base');
  const ilvlOverride = overrideByKey.get('type.ilvl');
  const rarityOverride = overrideByKey.get('type.rarity');

  const includeExactBase =
    baseOverride?.enabled === true
      ? Boolean(resolvedBaseType)
      : baseOverride?.enabled === false
        ? false
        : (isCrafterDefault || isEndgameExactBase) && Boolean(resolvedBaseType);

  let minIlvl: number | undefined;
  let maxIlvl: number | undefined;
  if (ilvlOverride?.enabled === false) {
    minIlvl = undefined;
    maxIlvl = undefined;
  } else if (ilvlOverride?.enabled === true || typeof ilvlOverride?.min === 'number' || typeof ilvlOverride?.max === 'number') {
    if (ilvlOverride.min !== null) {
      minIlvl = typeof ilvlOverride.min === 'number' ? ilvlOverride.min : item.itemLevel;
    }
    if (typeof ilvlOverride.max === 'number') {
      maxIlvl = ilvlOverride.max;
    }
  } else if (isCrafterDefault && item.itemLevel !== undefined) {
    minIlvl = item.itemLevel;
  }

  let effectiveRarity: TradeRarityOption =
    options.rarityOption ?? getDefaultTradeRarityOption(item);
  if (rarityOverride) {
    if (rarityOverride.enabled === false || rarityOverride.option === null || rarityOverride.option === 'any') {
      effectiveRarity = 'any';
    } else if (typeof rarityOverride.option === 'string') {
      effectiveRarity = rarityOverride.option as TradeRarityOption;
    }
  }

  const typeFiltersObj: NonNullable<TradeSearchQueryFilters['type_filters']>['filters'] = {};
  if (tradeCategory !== undefined) {
    typeFiltersObj.category = { option: tradeCategory };
  }
  if (effectiveRarity !== 'any') {
    typeFiltersObj.rarity = { option: effectiveRarity };
  }
  if (minIlvl !== undefined || maxIlvl !== undefined) {
    typeFiltersObj.ilvl = {};
    if (minIlvl !== undefined) typeFiltersObj.ilvl.min = minIlvl;
    if (maxIlvl !== undefined) typeFiltersObj.ilvl.max = maxIlvl;
  }
  if (Object.keys(typeFiltersObj).length > 0) {
    queryFilters.type_filters = {
      filters: typeFiltersObj,
    };
  }

  if (includeExactBase && resolvedBaseType) {
    appliedFilters.push({
      id: 'type.base',
      kind: 'misc',
      label: `Base: ${resolvedBaseType}`,
      score: 0,
      option: resolvedBaseType,
    });
  }
  if (minIlvl !== undefined || maxIlvl !== undefined) {
    const ilvlSummary: AppliedFilterSummary = {
      id: 'type.ilvl',
      kind: 'misc',
      label: `iLvl >= ${minIlvl ?? ''}`,
      score: 0,
    };
    if (minIlvl !== undefined) ilvlSummary.min = minIlvl;
    if (maxIlvl !== undefined) ilvlSummary.max = maxIlvl;
    appliedFilters.push(ilvlSummary);
  }
  if (effectiveRarity !== 'any') {
    appliedFilters.push({
      id: 'type.rarity',
      kind: 'misc',
      label: `Rarity: ${effectiveRarity}`,
      score: 0,
      option: effectiveRarity,
    });
  }

  if (Object.keys(equipmentFilters).length > 0) {
    queryFilters.equipment_filters = {
      filters: equipmentFilters,
    };
  }

  // Endgame misc_filters & map_filters: Waystone corrupted, Logbook/Barya/Ultimatum area_level & ultimatum_hint
  const corruptedOv = overrideByKey.get('misc.corrupted');
  if (corruptedOv?.enabled === false) {
    // explicitly disabled
  } else if (corruptedOv?.enabled === true && (corruptedOv.option === 'true' || corruptedOv.option === 'false')) {
    miscFilters.corrupted = { option: corruptedOv.option };
    appliedFilters.push({
      id: 'misc.corrupted',
      kind: 'misc',
      label: `Corrupted: ${corruptedOv.option === 'true' ? 'Yes' : 'No'}`,
      score: 0,
      option: corruptedOv.option,
    });
  } else if (item.category === 'map.waystone' && item.states.corrupted) {
    miscFilters.corrupted = { option: 'true' };
    appliedFilters.push({
      id: 'misc.corrupted',
      kind: 'misc',
      label: 'Corrupted: Yes',
      score: 0,
      option: 'true',
    });
  }

  const areaLevelOv = overrideByKey.get('misc.area_level');
  if (areaLevelOv?.enabled !== false) {
    let areaMin: number | undefined;
    let areaMax: number | undefined;
    if (areaLevelOv && (areaLevelOv.enabled === true || typeof areaLevelOv.min === 'number' || typeof areaLevelOv.max === 'number')) {
      if (areaLevelOv.min !== null) {
        areaMin = typeof areaLevelOv.min === 'number' ? areaLevelOv.min : item.properties.areaLevel;
      }
      if (typeof areaLevelOv.max === 'number') {
        areaMax = areaLevelOv.max;
      }
    } else if (
      AREA_LEVEL_ENDGAME_CATEGORIES.has(item.category) &&
      item.properties.areaLevel !== undefined &&
      item.properties.areaLevel > 0
    ) {
      areaMin = item.properties.areaLevel;
    }

    if (areaMin !== undefined || areaMax !== undefined) {
      const range: TradeMinMaxValue = {};
      if (areaMin !== undefined) range.min = areaMin;
      if (areaMax !== undefined) range.max = areaMax;
      miscFilters.area_level = range;
      const summary: AppliedFilterSummary = {
        id: 'misc.area_level',
        kind: 'misc',
        label: `Area Level >= ${areaMin ?? ''}`,
        score: 0,
      };
      if (areaMin !== undefined) summary.min = areaMin;
      if (areaMax !== undefined) summary.max = areaMax;
      appliedFilters.push(summary);
    }
  }

  const ultimatumHintOv = overrideByKey.get('map.ultimatum_hint');
  if (
    ultimatumHintOv?.enabled !== false &&
    item.category === 'map.ultimatum' &&
    item.properties.ultimatumHint
  ) {
    const hintOpt =
      typeof ultimatumHintOv?.option === 'string'
        ? ultimatumHintOv.option
        : item.properties.ultimatumHint;
    mapFilters.ultimatum_hint = { option: hintOpt };
    appliedFilters.push({
      id: 'map.ultimatum_hint',
      kind: 'misc',
      label: `Ultimatum: ${hintOpt}`,
      score: 0,
      option: hintOpt,
    });
  }

  if (Object.keys(mapFilters).length > 0) {
    queryFilters.map_filters = {
      filters: mapFilters,
    };
  }
  if (Object.keys(miscFilters).length > 0) {
    queryFilters.misc_filters = {
      filters: miscFilters,
    };
  }

  // Optional maxRequiredLevel (`req_filters.filters.lvl.max`) for leveling gear
  const reqOverride =
    overrideByKey.get('req.lvl') ??
    overrideByKey.get('req_filters.lvl') ??
    overrideByKey.get('maxRequiredLevel');
  const reqLvl = item.requirements.level;
  const hasGoodStatFilters =
    appliedFilters.some((f) => f.kind === 'property' || f.kind === 'pseudo' || f.kind === 'mod') &&
    (appliedFilters.some((f) => f.score >= 3.0) || ranking.selectedFilters.length > 0);

  let maxReqLevel: number | undefined;
  if (reqOverride?.enabled === false || reqOverride?.max === null) {
    maxReqLevel = undefined;
  } else if (reqOverride?.enabled === true || typeof reqOverride?.max === 'number') {
    const target = typeof reqOverride.max === 'number' ? reqOverride.max : reqLvl;
    if (target !== undefined && target > 0) {
      maxReqLevel = target;
    }
  } else if (typeof options.maxRequiredLevel === 'number') {
    if (options.maxRequiredLevel > 0) {
      maxReqLevel = options.maxRequiredLevel;
    }
  } else if (options.maxRequiredLevel === true) {
    if (reqLvl !== undefined && reqLvl > 0 && reqLvl <= 45 && hasGoodStatFilters) {
      maxReqLevel = reqLvl;
    }
  } else if (options.maxRequiredLevel === undefined) {
    if (
      item.category.startsWith('weapon.') &&
      reqLvl !== undefined &&
      reqLvl > 0 &&
      reqLvl <= 45 &&
      hasGoodStatFilters
    ) {
      maxReqLevel = reqLvl;
    }
  }

  if (maxReqLevel !== undefined) {
    queryFilters.req_filters = {
      filters: {
        lvl: { max: maxReqLevel },
      },
    };
    appliedFilters.push({
      id: 'req.lvl',
      kind: 'misc',
      label: `Req. Level <= ${maxReqLevel}`,
      score: 0,
      max: maxReqLevel,
    });
  }

  const queryObj: TradeSearchPayload['query'] = {
    status: { option: status },
    stats: statsGroups,
    filters: queryFilters,
  };
  if (includeExactBase && resolvedBaseType) {
    queryObj.type = resolvedBaseType;
  }

  const payload: TradeSearchPayload = {
    query: queryObj,
    sort: { price: 'asc' },
  };

  const result: BuiltTradeQuery = {
    mode: 'trade-search',
    payload,
    appliedFilters,
    fuzzyPct,
  };
  if (tradeCategory !== undefined) {
    result.tradeCategory = tradeCategory;
  }
  return result;
}
