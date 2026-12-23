import {
  PROPERTY_COMPOSING_BASE_STAT_IDS,
  buildTradeQuery,
  convert,
  getDefaultTradeRarityOption,
  resolveExactBaseType,
  type BestCurrencyResult,
  type CurrencyRatesSnapshot,
  type EquipmentPropertyKey,
  type EvaluatedListing,
  type FilterOverride,
  type ItemRankingResult,
  type ParsedItem,
  type ParsedMod,
  type SynergyKind,
  type TradeListing,
  type TradeRarityOption,
  type TradeStaticCategory,
} from '@poe2-pricecheck/core';

export type FilterBadgeVariant =
  | 'prop'
  | 'pseudo'
  | 'prefix'
  | 'suffix'
  | 'tier'
  | 'fractured'
  | 'implicit'
  | 'enchant'
  | 'desecrated'
  | 'crafted'
  | 'rune';

export interface FilterRow {
  rowKey: string;
  id: string;
  group: 'property' | 'type' | 'req' | 'pseudo' | 'mod' | 'affix';
  label: string;
  displayValue?: string;
  rawValue?: number;
  isDecimal?: boolean;
  isMaxOnly?: boolean;
  optionValue?: string;
  enabled: boolean;
  selectable: boolean;
  min: string;
  max: string;
  badge?: {
    text: string;
    variant: FilterBadgeVariant;
  };
  score?: number;
  scoreTooltip?: string;
  synergyDelta?: number;
  synergyReason?: string;
  synergyKind?: SynergyKind;
  sourceModIds?: string[];
  modId?: string;
  baseStatId?: string;
  affixGroupId?: number;
  section?: ParsedMod['section'];
  unrevealed?: boolean;
}

export type SelectionPresetKind = 'auto';
export type TolerancePresetKind = 'exact' | 'fuzzy5' | 'fuzzy10' | 'fuzzy15';
export type FilterPresetKind = SelectionPresetKind | TolerancePresetKind;

export interface PriceGroupEntry {
  listing: TradeListing;
  evaluated?: EvaluatedListing;
  ageHours: number;
}

export interface PriceGroup {
  key: string;
  amount: number;
  currency: string;
  displayPrice: string;
  copyNote: string;
  boNote: string;
  priceInExalted: number | null;
  count: number;
  uniqueSellers: number;
  isSingleSellerCluster: boolean;
  isUnderpricedAnomaly: boolean;
  minAgeHours: number;
  maxAgeHours: number;
  freshness: 'fresh' | 'recent' | 'aging' | 'stale';
  allOutliers: boolean;
  entries: PriceGroupEntry[];
}

export function computeFuzzyMinValue(
  rawValue: number,
  fuzzyPct: number,
  isDecimal = false,
): number {
  const pct = Math.min(0.99, Math.max(0, fuzzyPct));
  if (isDecimal) {
    const factor = rawValue >= 0 ? 1 - pct : 1 + pct;
    return Math.floor((rawValue * factor + Number.EPSILON) * 100) / 100;
  }
  if (rawValue >= 0) {
    const floored = Math.floor(rawValue * (1 - pct));
    if (rawValue >= 1 && floored < 1) {
      return 1;
    }
    return floored;
  }
  return Math.floor(rawValue * (1 + pct));
}

function formatNumInput(val: number | undefined, isDecimal = false): string {
  if (val === undefined || !Number.isFinite(val)) {
    return '';
  }
  if (isDecimal) {
    return String(Math.round(val * 100) / 100);
  }
  return String(Math.round(val));
}

function extractModScalar(mod: ParsedMod): number | undefined {
  const match = mod.statMatch;
  if (!match || match.values.length === 0) {
    return undefined;
  }
  if (match.values.length === 2) {
    return (match.values[0]!.value + match.values[1]!.value) / 2;
  }
  return match.values[0]!.value;
}

function formatModExplanationTooltip(
  score: number,
  explanation: ItemRankingResult['rankedMods'][number]['explanation'],
): string {
  const parts: string[] = [`Score ${score.toFixed(1)}`];
  if (explanation.tierScore !== 0) {
    parts.push(`Tier ${explanation.tierScore > 0 ? '+' : ''}${explanation.tierScore.toFixed(1)}`);
  }
  if (explanation.tagsScore !== 0) {
    parts.push(`Tags ${explanation.tagsScore > 0 ? '+' : ''}${explanation.tagsScore.toFixed(1)}`);
  }
  if (explanation.rollScore !== 0) {
    parts.push(`Roll ${explanation.rollScore > 0 ? '+' : ''}${explanation.rollScore.toFixed(1)}`);
  }
  if (explanation.overrideScore !== 0) {
    parts.push(
      `Meta ${explanation.overrideScore > 0 ? '+' : ''}${explanation.overrideScore.toFixed(1)}`,
    );
  }
  if (explanation.lowTierCapApplied !== undefined) {
    parts.push(`T6+ cap (${explanation.lowTierCapApplied})`);
  }
  if (explanation.synergyDelta !== undefined && Math.abs(explanation.synergyDelta) >= 0.05) {
    const sign = explanation.synergyDelta >= 0 ? '+' : '';
    const label = explanation.synergyReason
      ? `${explanation.synergyReason} (${sign}${explanation.synergyDelta.toFixed(2)})`
      : `Synergy ${sign}${explanation.synergyDelta.toFixed(2)}`;
    parts.push(label);
  }
  return parts.join(' · ');
}

const PROPERTY_DISPLAY_META: Record<
  string,
  { label: string; isDecimal?: boolean; unit?: string }
> = {
  PDPS: { label: 'pDPS' },
  EDPS: { label: 'eDPS' },
  DPS: { label: 'DPS' },
  AttacksPerSecond: { label: 'APS', isDecimal: true },
  CriticalStrikeChance: { label: 'Crit', isDecimal: true, unit: '%' },
  Armour: { label: 'Armour' },
  EvasionRating: { label: 'Evasion' },
  EnergyShield: { label: 'Energy Shield' },
  Ward: { label: 'Ward' },
  Spirit: { label: 'Spirit' },
  RuneSockets: { label: 'Runes' },
  map_tier: { label: 'Waystone Tier' },
  map_iiq: { label: 'Item Quantity', unit: '%' },
  map_iir: { label: 'Item Rarity', unit: '%' },
  map_packsize: { label: 'Pack Size', unit: '%' },
  map_rare_monsters: { label: 'Rare Monsters', unit: '%' },
  map_magic_monsters: { label: 'Magic Monsters', unit: '%' },
  map_bonus: { label: 'Waystone Drop', unit: '%' },
  map_revives: { label: 'Revives' },
  'misc.area_level': { label: 'Area Level' },
};

const SECTION_ORDER: Record<ParsedMod['section'], number> = {
  enchant: 0,
  implicit: 1,
  fractured: 2,
  explicit: 3,
  desecrated: 4,
  crafted: 5,
  rune: 6,
  sanctum: 7,
  skill: 8,
  pseudo: 9,
};

function getModBadge(mod: ParsedMod): { text: string; variant: FilterBadgeVariant } | undefined {
  if (mod.section === 'fractured') {
    if (mod.affixType === 'prefix' && mod.tier) {
      return { text: `Frac P${mod.tier.current}`, variant: 'fractured' };
    }
    if (mod.affixType === 'suffix' && mod.tier) {
      return { text: `Frac S${mod.tier.current}`, variant: 'fractured' };
    }
    if (mod.tier) {
      return { text: `Frac T${mod.tier.current}`, variant: 'fractured' };
    }
    return { text: 'Frac', variant: 'fractured' };
  }
  if (mod.section === 'implicit') {
    return { text: 'Imp', variant: 'implicit' };
  }
  if (mod.section === 'enchant') {
    return { text: 'Ench', variant: 'enchant' };
  }
  if (mod.section === 'rune') {
    return { text: 'Rune', variant: 'rune' };
  }
  if (mod.section === 'skill' || /^grants\s+skill\s*:/i.test(mod.rawText.trim())) {
    return { text: 'Skill', variant: 'implicit' };
  }
  if (mod.section === 'crafted') {
    if (mod.affixType === 'prefix' && mod.tier) {
      return { text: `P${mod.tier.current}`, variant: 'prefix' };
    }
    if (mod.affixType === 'suffix' && mod.tier) {
      return { text: `S${mod.tier.current}`, variant: 'suffix' };
    }
    return { text: 'Craft', variant: 'crafted' };
  }
  if (mod.section === 'desecrated') {
    if (mod.unrevealed) {
      const side =
        mod.affixType === 'prefix' ? ' P' : mod.affixType === 'suffix' ? ' S' : '';
      return { text: `Des${side}`, variant: 'desecrated' };
    }
    if (mod.affixType === 'prefix' && mod.tier) {
      return { text: `Des P${mod.tier.current}`, variant: 'desecrated' };
    }
    if (mod.affixType === 'suffix' && mod.tier) {
      return { text: `Des S${mod.tier.current}`, variant: 'desecrated' };
    }
    return { text: 'Des', variant: 'desecrated' };
  }
  if (mod.affixType === 'prefix') {
    return { text: mod.tier ? `P${mod.tier.current}` : 'P', variant: 'prefix' };
  }
  if (mod.affixType === 'suffix') {
    return { text: mod.tier ? `S${mod.tier.current}` : 'S', variant: 'suffix' };
  }
  if (mod.tier) {
    return { text: `T${mod.tier.current}`, variant: 'tier' };
  }
  return { text: 'Mod', variant: 'tier' };
}

/**
 * Build the complete interactive list of property, pseudo, requirement, and mod rows
 * for an item, synchronized with the active Trade2 search's applied filters.
 */
export function buildInitialFilterRows(
  item: ParsedItem,
  ranking: ItemRankingResult,
  appliedFilters: Array<{ id: string; candidateId?: string; min?: number; max?: number; option?: string }>,
  fuzzyPct: number,
  locale: 'en' | 'fr' = 'en',
): FilterRow[] {
  const isFr = locale === 'fr';
  const rows: FilterRow[] = [];
  const appliedById = new Map<string, { min?: number; max?: number; option?: string }>();
  for (const f of appliedFilters) {
    const entry: { min?: number; max?: number; option?: string } = {};
    if (f.min !== undefined) entry.min = f.min;
    if (f.max !== undefined) entry.max = f.max;
    if (f.option !== undefined) entry.option = f.option;
    appliedById.set(f.id, entry);
    if (f.candidateId) {
      appliedById.set(f.candidateId, entry);
    }
  }

  const rankedPropById = new Map(ranking.rankedProperties.map((p) => [p.property as string, p]));
  const np = item.normalizedProperties;

  // 1. Key equipment properties present on the item
  const propCandidates: Array<{ id: string; value: number | undefined }> = [
    { id: 'PDPS', value: np.normalizedPdps ?? np.pdps },
    { id: 'EDPS', value: np.edps },
    { id: 'DPS', value: np.normalizedTotalDps ?? np.totalDps },
    { id: 'AttacksPerSecond', value: np.attacksPerSecond },
    { id: 'CriticalStrikeChance', value: np.criticalStrikeChance },
    { id: 'Armour', value: np.normalizedArmour ?? np.armour },
    { id: 'EvasionRating', value: np.normalizedEvasionRating ?? np.evasionRating },
    { id: 'EnergyShield', value: np.normalizedEnergyShield ?? np.energyShield },
    { id: 'Ward', value: np.normalizedWard ?? np.ward },
    { id: 'Spirit', value: np.spirit },
  ];
  if (item.sockets && item.sockets.runeSockets > 0) {
    propCandidates.push({ id: 'RuneSockets', value: item.sockets.runeSockets });
  }
  if (item.category === 'map.waystone') {
    const p = item.properties;
    propCandidates.push(
      { id: 'map_tier', value: p.waystoneTier },
      { id: 'map_iiq', value: p.itemQuantity },
      { id: 'map_iir', value: p.itemRarity },
      { id: 'map_packsize', value: p.packSize },
      { id: 'map_rare_monsters', value: p.rareMonsters },
      { id: 'map_bonus', value: p.waystoneDropChance },
      { id: 'map_revives', value: p.revives },
      { id: 'map_magic_monsters', value: p.magicMonsters },
    );
  }
  if (item.properties.areaLevel !== undefined && item.properties.areaLevel > 0) {
    propCandidates.push({ id: 'misc.area_level', value: item.properties.areaLevel });
  }

  for (const prop of propCandidates) {
    if (prop.value === undefined || !Number.isFinite(prop.value) || prop.value <= 0) {
      continue;
    }
    const meta = PROPERTY_DISPLAY_META[prop.id] ?? { label: prop.id };
    const ranked = rankedPropById.get(prop.id);
    const applied = appliedById.get(prop.id);
    const enabled = applied !== undefined;
    const isDecimal = meta.isDecimal === true;
    const defaultMin = computeFuzzyMinValue(prop.value, fuzzyPct, isDecimal);
    const link = ranking.pseudoEvaluation.propertyLinks[prop.id as keyof typeof ranking.pseudoEvaluation.propertyLinks];

    const displayVal = isDecimal
      ? `${prop.value.toFixed(2)}${meta.unit ?? ''}`
      : `${Math.round(prop.value)}${meta.unit ?? ''}`;

    const row: FilterRow = {
      rowKey: `prop:${prop.id}`,
      id: prop.id,
      group: 'property',
      label: meta.label,
      displayValue: displayVal,
      rawValue: prop.value,
      isDecimal,
      enabled,
      selectable: !item.isUnique,
      min: formatNumInput(applied?.min ?? defaultMin, isDecimal),
      max: formatNumInput(applied?.max, isDecimal),
      badge: { text: 'Prop', variant: 'prop' },
    };
    if (ranked) {
      row.score = ranked.score;
      row.scoreTooltip = isFr
        ? `Score ${ranked.score.toFixed(1)} · Propriété agrégée (${displayVal})`
        : `Score ${ranked.score.toFixed(1)} · Aggregated property (${displayVal})`;
      row.sourceModIds = ranked.sourceModIds;
    } else if (link) {
      row.sourceModIds = link.sourceModIds;
    }
    rows.push(row);
  }

  // 2. Req. Level max (when applicable on non-unique gear)
  if (!item.isUnique && item.requirements.level !== undefined && item.requirements.level > 0) {
    const appliedReq = appliedById.get('req.lvl');
    rows.push({
      rowKey: 'req:lvl',
      id: 'req.lvl',
      group: 'req',
      label: 'Req. Level',
      displayValue: `<= ${item.requirements.level}`,
      rawValue: item.requirements.level,
      isMaxOnly: true,
      enabled: appliedReq !== undefined,
      selectable: true,
      min: '',
      max: String(appliedReq?.max ?? item.requirements.level),
      scoreTooltip: isFr
        ? 'Filtre sur le niveau requis maximum (utile en leveling)'
        : 'Maximum required level filter (useful for leveling)',
    });
  }

  // 2b. Crafter chips: Base exacte (query.type), iLvl min (type_filters.ilvl), and Rareté (type_filters.rarity)
  const isCurrencyOrGem =
    item.category.startsWith('currency') || item.category.startsWith('gem.');
  if (!isCurrencyOrGem) {
    if (!item.isUnique && item.typeLine) {
      const appliedBase = appliedById.get('type.base');
      const baseDisplay = appliedBase?.option ?? resolveExactBaseType(item);
      rows.push({
        rowKey: 'type:base',
        id: 'type.base',
        group: 'type',
        label: 'Base',
        displayValue: baseDisplay,
        enabled: appliedBase !== undefined,
        selectable: true,
        min: '',
        max: '',
        scoreTooltip: isFr
          ? `Filtre Trade2 sur la base exacte (${baseDisplay})`
          : `Trade2 exact base type filter (${baseDisplay})`,
      });
    }

    if (!item.isUnique && item.itemLevel !== undefined && item.itemLevel > 0) {
      const appliedIlvl = appliedById.get('type.ilvl');
      rows.push({
        rowKey: 'type:ilvl',
        id: 'type.ilvl',
        group: 'type',
        label: 'iLvl',
        displayValue: `${item.itemLevel}`,
        rawValue: item.itemLevel,
        enabled: appliedIlvl !== undefined,
        selectable: true,
        min: formatNumInput(appliedIlvl?.min ?? item.itemLevel),
        max: formatNumInput(appliedIlvl?.max),
        scoreTooltip: isFr
          ? "Filtre Trade2 sur l'Item Level minimum (tiers de mods / craft)"
          : 'Trade2 minimum Item Level filter (mod tiers / crafting)',
      });
    }

    const appliedRarity = appliedById.get('type.rarity');
    const defaultRarity: TradeRarityOption = getDefaultTradeRarityOption(item);
    const currentRarity = (appliedRarity?.option as TradeRarityOption | undefined) ?? defaultRarity;
    rows.push({
      rowKey: 'type:rarity',
      id: 'type.rarity',
      group: 'type',
      label: isFr ? 'Rareté' : 'Rarity',
      displayValue: currentRarity,
      optionValue: currentRarity,
      enabled: false,
      selectable: false,
      min: '',
      max: '',
      scoreTooltip: isFr ? 'Filtre de rareté' : 'Rarity filter',
    });
  }

  // 3. Aggregated pseudo-mods (shown when selected or when combining multiple sources / high value)
  if (!item.isUnique) {
    for (const rp of ranking.rankedPseudoMods) {
      const pm = rp.pseudoMod;
      const applied = appliedById.get(pm.id);
      const isSelected = applied !== undefined;
      const combinesMultiple = pm.sourceModIds.length > 1;
      // Show pseudo rows that are active OR genuinely aggregate 2+ mods (so single mods aren't duplicated needlessly unless active)
      if (!isSelected && !combinesMultiple) {
        continue;
      }
      const defaultMin = computeFuzzyMinValue(pm.value, fuzzyPct, false);
      rows.push({
        rowKey: `pseudo:${pm.id}`,
        id: pm.id,
        group: 'pseudo',
        label: `${pm.label}: ${Math.round(pm.value)}`,
        rawValue: pm.value,
        enabled: isSelected,
        selectable: true,
        min: formatNumInput(applied?.min ?? defaultMin),
        max: formatNumInput(applied?.max),
        badge: { text: 'Σ', variant: 'pseudo' },
        score: rp.score,
        scoreTooltip: `Score ${rp.score.toFixed(1)} · Pseudo-mod (${pm.sourceModIds.length} source${pm.sourceModIds.length > 1 ? 's' : ''})`,
        sourceModIds: pm.sourceModIds,
      });
    }
  }

  // 4. ALL mods of the item (never hide any mod)
  const rankedModByModId = new Map(ranking.rankedMods.map((rm) => [rm.mod.id, rm]));
  const sortedMods = [...item.mods].sort((a, b) => {
    const oa = SECTION_ORDER[a.section] ?? 99;
    const ob = SECTION_ORDER[b.section] ?? 99;
    return oa - ob;
  });

  const seenStatIds = new Set<string>();
  for (const mod of sortedMods) {
    const statId = mod.statMatch?.statId;
    const id = statId ?? mod.id;
    const ranked = rankedModByModId.get(mod.id);
    const scalar = extractModScalar(mod);

    // Check if directly applied as a mod filter (never double-select a mod already covered by an active property/pseudo)
    const appliedDirect = statId ? appliedById.get(statId) : undefined;
    // Avoid marking duplicate statId rows both enabled if same statId appears twice
    const enabled = appliedDirect !== undefined && !seenStatIds.has(id);
    if (enabled) {
      seenStatIds.add(id);
    }

    const defaultMin =
      scalar !== undefined ? computeFuzzyMinValue(scalar, fuzzyPct, false) : undefined;
    const badge = getModBadge(mod);

    const row: FilterRow = {
      rowKey: `mod:${mod.id}`,
      id,
      group: 'mod',
      label: mod.rawText,
      enabled,
      selectable: !item.isUnique && statId !== undefined && !mod.unrevealed,
      min: formatNumInput(appliedDirect?.min ?? defaultMin),
      max: formatNumInput(appliedDirect?.max),
      modId: mod.id,
      affixGroupId: mod.affixGroupId,
      section: mod.section,
      ...(mod.unrevealed ? { unrevealed: true } : {}),
    };
    if (mod.statMatch?.baseStatId !== undefined) {
      row.baseStatId = mod.statMatch.baseStatId;
    }
    if (scalar !== undefined) {
      row.rawValue = scalar;
    }
    if (badge !== undefined) {
      row.badge = badge;
    }
    if (ranked) {
      row.score = ranked.score;
      row.scoreTooltip = !statId
        ? isFr
          ? 'Stat non reconnue par Trade2'
          : 'Stat not recognized by Trade2'
        : formatModExplanationTooltip(ranked.score, ranked.explanation);
      if (ranked.explanation.synergyDelta !== undefined) {
        row.synergyDelta = ranked.explanation.synergyDelta;
      }
      if (ranked.explanation.synergyReason !== undefined) {
        row.synergyReason = ranked.explanation.synergyReason;
      }
      if (ranked.explanation.synergyKind !== undefined) {
        row.synergyKind = ranked.explanation.synergyKind;
      }
    } else if (mod.unrevealed) {
      row.scoreTooltip = isFr ? 'Mod Desecrated non révélé' : 'Unrevealed Desecrated mod';
    } else if (!statId) {
      row.scoreTooltip = isFr
        ? 'Stat non reconnue par Trade2'
        : 'Stat not recognized by Trade2';
    } else {
      row.scoreTooltip = `${mod.section}`;
    }

    rows.push(row);
  }

  // Deduplicate: if an active property or pseudo-mod already covers a mod row, keep that mod row unchecked
  const coveredModKeys = new Set<string>();
  for (const r of rows) {
    if (r.enabled && (r.group === 'property' || r.group === 'pseudo')) {
      for (const k of getParentCoveredModKeys(r, rows)) {
        coveredModKeys.add(k);
      }
    }
  }
  if (coveredModKeys.size > 0) {
    for (const r of rows) {
      if (r.group === 'mod' && r.enabled && coveredModKeys.has(r.rowKey)) {
        r.enabled = false;
      }
    }
  }

  // 5. Clickable Empty Prefix / Empty Suffix crafter rows (Rare / Magic equipment)
  const {
    prefixes,
    suffixes,
    maxPrefixes,
    maxSuffixes,
    emptyPrefixes,
    emptySuffixes,
    totalAffixes,
    estimated,
  } = item.affixCounts;
  const maxTotalAffixes = maxPrefixes + maxSuffixes;
  const isAtAffixCap = maxTotalAffixes > 0 && totalAffixes >= maxTotalAffixes;
  if (!item.isUnique && (item.rarity === 'Rare' || item.rarity === 'Magic') && !estimated && !isAtAffixCap) {
    if (emptyPrefixes > 0 && prefixes < maxPrefixes) {
      const n = emptyPrefixes;
      const appliedEmptyPref = appliedById.get('pseudo.pseudo_number_of_empty_prefix_mods');
      rows.push({
        rowKey: 'affix:empty_prefix',
        id: 'pseudo.pseudo_number_of_empty_prefix_mods',
        group: 'affix',
        label: `${n} Empty Prefix${n > 1 ? 'es' : ''}`,
        rawValue: n,
        enabled: appliedEmptyPref !== undefined,
        selectable: true,
        min: formatNumInput(appliedEmptyPref?.min ?? n),
        max: formatNumInput(appliedEmptyPref?.max),
        badge: { text: isFr ? 'Vide' : 'Empty', variant: 'prefix' },
        scoreTooltip: isFr
          ? 'Filtre Trade2 : nombre minimum de préfixes vides (pseudo_number_of_empty_prefix_mods)'
          : 'Trade2 filter: minimum empty prefixes (pseudo_number_of_empty_prefix_mods)',
      });
    }
    if (emptySuffixes > 0 && suffixes < maxSuffixes) {
      const n = emptySuffixes;
      const appliedEmptySuff = appliedById.get('pseudo.pseudo_number_of_empty_suffix_mods');
      rows.push({
        rowKey: 'affix:empty_suffix',
        id: 'pseudo.pseudo_number_of_empty_suffix_mods',
        group: 'affix',
        label: `${n} Empty Suffix${n > 1 ? 'es' : ''}`,
        rawValue: n,
        enabled: appliedEmptySuff !== undefined,
        selectable: true,
        min: formatNumInput(appliedEmptySuff?.min ?? n),
        max: formatNumInput(appliedEmptySuff?.max),
        badge: { text: isFr ? 'Vide' : 'Empty', variant: 'suffix' },
        scoreTooltip: isFr
          ? 'Filtre Trade2 : nombre minimum de suffixes vides (pseudo_number_of_empty_suffix_mods)'
          : 'Trade2 filter: minimum empty suffixes (pseudo_number_of_empty_suffix_mods)',
      });
    }
  }

  return rows;
}

/**
 * Toggle a filter row while automatically resolving conflicts between aggregated
 * properties/pseudos and their underlying raw mods so every click works predictably.
 */
export function toggleFilterRow(rows: FilterRow[], rowKey: string): FilterRow[] {
  const target = rows.find((r) => r.rowKey === rowKey);
  if (!target || !target.selectable) {
    return rows;
  }
  const nextEnabled = !target.enabled;
  const targetCoveredKeys =
    nextEnabled && (target.group === 'property' || target.group === 'pseudo')
      ? getParentCoveredModKeys(target, rows)
      : null;

  return rows.map((row) => {
    if (row.rowKey === rowKey) {
      return { ...row, enabled: nextEnabled };
    }

    if (nextEnabled) {
      // Enabling a parent property/pseudo -> disable raw mods it aggregates
      if (targetCoveredKeys && row.group === 'mod' && targetCoveredKeys.has(row.rowKey)) {
        return { ...row, enabled: false };
      }

      // Enabling a raw mod -> disable any active parent property/pseudo that aggregates it
      if (
        target.group === 'mod' &&
        (row.group === 'property' || row.group === 'pseudo') &&
        row.enabled &&
        getParentCoveredModKeys(row, rows).has(target.rowKey)
      ) {
        return { ...row, enabled: false };
      }
    }

    return row;
  });
}

export function fuzzyPctToTolerancePreset(fuzzyPct: number): TolerancePresetKind | null {
  if (Math.abs(fuzzyPct) < 0.005) return 'exact';
  if (Math.abs(fuzzyPct - 0.05) < 0.005) return 'fuzzy5';
  if (Math.abs(fuzzyPct - 0.1) < 0.005) return 'fuzzy10';
  if (Math.abs(fuzzyPct - 0.15) < 0.005) return 'fuzzy15';
  return null;
}

const PARENT_INCLUDED_BADGE_LABELS_FR: Record<string, string> = {
  PDPS: '-> pDPS',
  EDPS: '-> eDPS',
  DPS: '-> DPS',
  AttacksPerSecond: '-> APS',
  CriticalStrikeChance: '-> Crit',
  Armour: '-> Armour',
  EvasionRating: '-> Evasion',
  EnergyShield: '-> ES',
  Ward: '-> Ward',
  Spirit: '-> Spirit',
  'pseudo.pseudo_total_elemental_resistance': '-> Rés.',
  'pseudo.pseudo_total_chaos_resistance': '-> Chaos',
  'pseudo.pseudo_total_life': '-> Vie',
  'pseudo.pseudo_total_mana': '-> Mana',
  'pseudo.pseudo_total_attributes': '-> Attr.',
  'pseudo.pseudo_increased_movement_speed': '-> Vit.',
  'pseudo.pseudo_increased_item_found_rarity': '-> Rareté',
  'pseudo.pseudo_adds_physical_damage_to_attacks': '-> Dégâts Phys.',
  'pseudo.pseudo_adds_elemental_damage_to_attacks': '-> Dégâts Élem.',
  'pseudo.pseudo_adds_damage_to_attacks': '-> Dégâts Att.',
  'pseudo.pseudo_increased_elemental_spell_damage': '-> Sorts',
  'pseudo.pseudo_increased_chaos_spell_damage': '-> Sorts Chaos',
};

const PARENT_INCLUDED_BADGE_LABELS_EN: Record<string, string> = {
  PDPS: '-> pDPS',
  EDPS: '-> eDPS',
  DPS: '-> DPS',
  AttacksPerSecond: '-> APS',
  CriticalStrikeChance: '-> Crit',
  Armour: '-> Armour',
  EvasionRating: '-> Evasion',
  EnergyShield: '-> ES',
  Ward: '-> Ward',
  Spirit: '-> Spirit',
  'pseudo.pseudo_total_elemental_resistance': '-> Res.',
  'pseudo.pseudo_total_chaos_resistance': '-> Chaos',
  'pseudo.pseudo_total_life': '-> Life',
  'pseudo.pseudo_total_mana': '-> Mana',
  'pseudo.pseudo_total_attributes': '-> Attr.',
  'pseudo.pseudo_increased_movement_speed': '-> Move Spd',
  'pseudo.pseudo_increased_item_found_rarity': '-> Rarity',
  'pseudo.pseudo_adds_physical_damage_to_attacks': '-> Phys Dmg',
  'pseudo.pseudo_adds_elemental_damage_to_attacks': '-> Ele Dmg',
  'pseudo.pseudo_adds_damage_to_attacks': '-> Atk Dmg',
  'pseudo.pseudo_increased_elemental_spell_damage': '-> Spells',
  'pseudo.pseudo_increased_chaos_spell_damage': '-> Chaos Spells',
};

const LOCAL_ATTACK_SPEED_STAT_ID = 'stat_210067635';

function getParentCoveredModKeys(
  parent: FilterRow,
  allRows: readonly FilterRow[],
): Set<string> {
  const covered = new Set<string>();
  const modRows = allRows.filter((r) => r.group === 'mod');
  const sourceModIds = new Set(parent.sourceModIds ?? []);
  const composingStats =
    parent.group === 'property'
      ? new Set(PROPERTY_COMPOSING_BASE_STAT_IDS[parent.id as EquipmentPropertyKey] ?? [])
      : null;

  if (
    composingStats &&
    (parent.id === 'PDPS' || parent.id === 'EDPS' || parent.id === 'DPS')
  ) {
    composingStats.add(LOCAL_ATTACK_SPEED_STAT_ID);
  }

  const matchedAffixGroupIds = new Set<number>();
  if (parent.group === 'property') {
    for (const mr of modRows) {
      if (mr.section === 'fractured' || mr.affixGroupId === undefined) continue;
      const isPrimary =
        (mr.modId !== undefined && sourceModIds.has(mr.modId)) ||
        (mr.baseStatId !== undefined && composingStats?.has(mr.baseStatId) === true);
      if (isPrimary) {
        matchedAffixGroupIds.add(mr.affixGroupId);
      }
    }
  }

  for (const mr of modRows) {
    const isDirectSource = mr.modId !== undefined && sourceModIds.has(mr.modId);
    const isComposingStat =
      mr.baseStatId !== undefined && composingStats?.has(mr.baseStatId) === true;
    const isHybridCompanion =
      mr.section !== 'fractured' &&
      mr.affixGroupId !== undefined &&
      matchedAffixGroupIds.has(mr.affixGroupId);

    if (isDirectSource || isComposingStat || isHybridCompanion) {
      covered.add(mr.rowKey);
    }
  }

  return covered;
}

/**
 * Identify individual mod rows that are already aggregated inside an active
 * `property` or `pseudo` filter (e.g. local %Phys / Flat Phys / AS inside active `pDPS`,
 * or elemental resistances / implicit inside active `total Elemental Resistance`).
 */
export function getIncludedParentLabelsMap(
  rows: FilterRow[],
  locale: 'en' | 'fr' = 'en',
): Map<string, string[]> {
  const result = new Map<string, string[]>();
  const activeParents = rows.filter(
    (r) => r.enabled && (r.group === 'property' || r.group === 'pseudo'),
  );
  if (activeParents.length === 0) {
    return result;
  }

  const labelTable = locale === 'fr' ? PARENT_INCLUDED_BADGE_LABELS_FR : PARENT_INCLUDED_BADGE_LABELS_EN;
  const fallbackAggregated = locale === 'fr' ? '-> Agrégé' : '-> Aggregated';
  const rowByKey = new Map(rows.map((r) => [r.rowKey, r]));
  for (const parent of activeParents) {
    const badgeLabel =
      labelTable[parent.id] ??
      (parent.group === 'property' ? `-> ${parent.label}` : fallbackAggregated);
    for (const modKey of getParentCoveredModKeys(parent, rows)) {
      const mr = rowByKey.get(modKey);
      if (!mr || mr.enabled) continue;
      const list = result.get(modKey) ?? [];
      if (!list.includes(badgeLabel)) {
        list.push(badgeLabel);
        result.set(modKey, list);
      }
    }
  }

  return result;
}

/**
 * Apply the `auto` selection preset to reset checked rows according to `modRanking`.
 */
export function applySelectionPreset(
  _preset: SelectionPresetKind,
  _rows: FilterRow[],
  item: ParsedItem,
  ranking: ItemRankingResult,
  targetFuzzyPct: number,
): FilterRow[] {
  const rebuilt = buildTradeQuery(item, ranking, {
    fuzzyPct: targetFuzzyPct,
    allowWeight2: false,
  });
  return buildInitialFilterRows(item, ranking, rebuilt.appliedFilters, targetFuzzyPct);
}

/**
 * Apply a tolerance preset (`exact`, `fuzzy5`, `fuzzy10`, `fuzzy15`) and recalculate `min` bounds.
 */
export function applyTolerancePreset(
  preset: TolerancePresetKind,
  rows: FilterRow[],
): { rows: FilterRow[]; fuzzyPct: number } {
  const fuzzyPct =
    preset === 'exact' ? 0 : preset === 'fuzzy5' ? 0.05 : preset === 'fuzzy15' ? 0.15 : 0.1;
  const nextRows = rows.map((row) => {
    if (
      row.isMaxOnly ||
      row.rawValue === undefined ||
      row.group === 'type' ||
      row.group === 'affix'
    ) {
      return row;
    }
    const nextMin = computeFuzzyMinValue(row.rawValue, fuzzyPct, row.isDecimal === true);
    return {
      ...row,
      min: formatNumInput(nextMin, row.isDecimal === true),
    };
  });
  return { rows: nextRows, fuzzyPct };
}

/**
 * Apply a 1-click preset (`auto`, `exact`, `fuzzy5`, `fuzzy10`, `fuzzy15`) to filter rows.
 */
export function applyFilterPreset(
  preset: FilterPresetKind,
  rows: FilterRow[],
  item: ParsedItem,
  ranking: ItemRankingResult,
  defaultFuzzyPct: number,
): FilterRow[] {
  if (preset === 'auto') {
    return applySelectionPreset(preset, rows, item, ranking, defaultFuzzyPct);
  }
  return applyTolerancePreset(preset, rows).rows;
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim().replace(',', '.');
  if (!trimmed) {
    return null;
  }
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

/**
 * Convert interactive UI rows into `FilterOverride[]` for `buildTradeQuery` / `runSearchLadder`.
 */
export function buildFilterOverrides(rows: FilterRow[]): FilterOverride[] {
  const overrides: FilterOverride[] = [];
  const seenEnabledIds = new Set<string>();
  const coveredModKeys = new Set<string>();

  for (const row of rows) {
    if (row.enabled && (row.group === 'property' || row.group === 'pseudo')) {
      for (const k of getParentCoveredModKeys(row, rows)) {
        coveredModKeys.add(k);
      }
    }
  }

  for (const row of rows) {
    if (row.id === 'type.rarity') {
      overrides.push({
        id: 'type.rarity',
        enabled: row.optionValue !== undefined && row.optionValue !== 'any',
        option: row.optionValue ?? 'any',
      });
      continue;
    }
    if (!row.selectable) {
      continue;
    }
    if (row.group === 'req') {
      const maxVal = parseOptionalNumber(row.max);
      overrides.push({
        id: 'req.lvl',
        enabled: row.enabled,
        max: row.enabled ? maxVal : null,
      });
      continue;
    }
    if (row.id === 'type.base') {
      overrides.push({
        id: 'type.base',
        enabled: row.enabled,
      });
      continue;
    }
    if (row.id === 'type.ilvl') {
      const minVal = parseOptionalNumber(row.min);
      const maxVal = parseOptionalNumber(row.max);
      overrides.push({
        id: 'type.ilvl',
        enabled: row.enabled,
        min: row.enabled ? minVal : null,
        max: row.enabled ? maxVal : null,
      });
      continue;
    }

    if (row.enabled) {
      seenEnabledIds.add(row.id);
      const minVal = parseOptionalNumber(row.min);
      const maxVal = parseOptionalNumber(row.max);
      overrides.push({
        id: row.id,
        enabled: true,
        min: minVal,
        max: maxVal,
      });
    } else if (!seenEnabledIds.has(row.id) && !coveredModKeys.has(row.rowKey)) {
      overrides.push({
        id: row.id,
        enabled: false,
      });
    }
  }

  return overrides;
}

/**
 * Short display unit for Trade2 currency IDs.
 */
export function formatShortCurrency(currency: string): string {
  const lower = currency.trim().toLowerCase();
  if (lower === 'exalted' || lower === 'exalt' || lower === 'ex') return 'ex';
  if (lower === 'divine' || lower === 'div') return 'div';
  if (lower === 'chaos' || lower === 'c') return 'chaos';
  if (lower === 'alch') return 'alch';
  if (lower === 'vaal') return 'vaal';
  if (lower === 'regal') return 'regal';
  if (lower === 'annul') return 'annul';
  if (lower === 'chance') return 'chance';
  return lower;
}

/**
 * Unified number formatting for prices across banner, market list, and conversions:
 * - `< 10` (both `ex`, `div`, etc.): 1 decimal if non-integer (e.g. `1.6`, `1.2`, never rounded to `2`),
 *   or 2 decimals when `< 0.1` (`0.05`).
 * - `>= 10`: rounded integer (`15`).
 */
export function formatAmountNumber(amount: number, _currency?: string): string {
  if (!Number.isFinite(amount)) {
    return '0';
  }
  const abs = Math.abs(amount);
  if (abs > 0 && abs < 0.1) {
    const tiny = Math.round((amount + Number.EPSILON) * 100) / 100;
    return String(tiny);
  }
  if (abs < 10) {
    const oneDec = Math.round((amount + Number.EPSILON) * 10) / 10;
    if (Math.abs(oneDec) >= 10) {
      return String(Math.round(oneDec));
    }
    return Number.isInteger(oneDec) ? String(oneDec) : oneDec.toFixed(1);
  }
  return String(Math.round(amount));
}

export function formatCurrencyAmount(amount: number, currency: string): string {
  return `${formatAmountNumber(amount, currency)} ${formatShortCurrency(currency)}`;
}

/**
 * Format a PoE2 stash tab `~price` note string (e.g. `~price 18 exalted`, `~price 1.5 divine`).
 */
export function formatCopyPriceNote(amount: number, currency: string): string {
  const cleanAmount = formatAmountNumber(amount, currency);
  const lower = currency.trim().toLowerCase();
  const canonical =
    lower === 'ex' || lower === 'exa' || lower === 'exalt'
      ? 'exalted'
      : lower === 'div'
        ? 'divine'
        : lower === 'c'
          ? 'chaos'
          : lower;
  return `~price ${cleanAmount} ${canonical}`;
}

/**
 * Format a PoE2 buyout tag string (`~b/o 18 exalted`, `~b/o 1.5 divine`).
 */
export function formatBuyoutPriceNote(amount: number, currency: string): string {
  return formatCopyPriceNote(amount, currency).replace(/^~price\b/, '~b/o');
}

export function formatBestCurrencyCopyNote(price: BestCurrencyResult): string {
  return formatCopyPriceNote(price.rawAmount ?? price.amount, price.currency);
}

export function formatAgeShort(ageHours: number, locale: 'en' | 'fr' = 'en'): string {
  if (!Number.isFinite(ageHours) || ageHours < 0) return '?';
  if (ageHours < 1) return `${Math.max(1, Math.round(ageHours * 60))}m`;
  if (ageHours < 48) return `${Math.round(ageHours)}h`;
  return `${Math.round(ageHours / 24)}${locale === 'fr' ? 'j' : 'd'}`;
}

export function formatAgeExact(ageHours: number, locale: 'en' | 'fr' = 'en'): string {
  if (!Number.isFinite(ageHours) || ageHours < 0) return '?';
  const totalMinutes = Math.round(ageHours * 60);
  if (totalMinutes < 1) return '< 1 min';
  if (totalMinutes < 60) return `${totalMinutes} min`;
  if (ageHours < 24) {
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  const days = Math.floor(ageHours / 24);
  const remHours = Math.round(ageHours % 24);
  const dUnit = locale === 'fr' ? 'j' : 'd';
  return remHours > 0 ? `${days}${dUnit} ${remHours}h` : `${days}${dUnit}`;
}

export function formatAgeRange(
  minHours: number,
  maxHours: number,
  locale: 'en' | 'fr' = 'en',
): string {
  const a = formatAgeShort(minHours, locale);
  const b = formatAgeShort(maxHours, locale);
  return a === b ? a : `${a} – ${b}`;
}

export function classifyFreshness(ageHours: number): PriceGroup['freshness'] {
  if (!Number.isFinite(ageHours) || ageHours < 0) return 'stale';
  if (ageHours < 0.5) return 'fresh';
  if (ageHours < 6) return 'recent';
  if (ageHours <= 24) return 'aging';
  return 'stale';
}

function countUniqueKnownSellers(entries: readonly PriceGroupEntry[]): number {
  const sellers = new Set<string>();
  for (const e of entries) {
    const name = e.listing.accountName.trim().toLowerCase();
    if (name && name !== 'unknown') {
      sellers.add(name);
    }
  }
  return sellers.size;
}

/**
 * Find the price group closest to the weighted median estimate (`estimatedExalted`).
 */
export function findMedianGroupKey(
  groups: readonly PriceGroup[],
  estimatedExalted?: number,
): string | null {
  if (
    estimatedExalted === undefined ||
    !Number.isFinite(estimatedExalted) ||
    estimatedExalted <= 0
  ) {
    return null;
  }
  let bestKey: string | null = null;
  let bestDiff = Number.POSITIVE_INFINITY;
  let bestIsOutlier = true;

  for (const group of groups) {
    if (group.priceInExalted === null || !Number.isFinite(group.priceInExalted)) {
      continue;
    }
    const diff = Math.abs(group.priceInExalted - estimatedExalted);
    if (
      diff < bestDiff - 1e-9 ||
      (Math.abs(diff - bestDiff) <= 1e-9 && bestIsOutlier && !group.allOutliers)
    ) {
      bestDiff = diff;
      bestKey = group.key;
      bestIsOutlier = group.allOutliers;
    }
  }
  return bestKey;
}

/**
 * Group listings sharing the exact same price (`amount` + `currency`) into compact rows,
 * sorting entries from newest to oldest and flagging single-seller or stale underpriced anomalies.
 */
export function groupMarketListings(
  listings: TradeListing[],
  evaluatedListings: EvaluatedListing[],
  rates: CurrencyRatesSnapshot,
  staticData: TradeStaticCategory[],
  nowMs = Date.now(),
  estimatedExalted?: number,
): PriceGroup[] {
  const evalById = new Map(evaluatedListings.map((e) => [e.listing.id, e]));
  const groupsMap = new Map<string, PriceGroup>();
  const orderedGroups: PriceGroup[] = [];

  for (const listing of listings) {
    if (!listing.price) {
      continue;
    }
    const ev = evalById.get(listing.id);
    const amount = listing.price.amount;
    const currency = listing.price.currency.trim().toLowerCase();
    const key = `${amount}::${currency}`;

    let priceInExalted: number | null = ev?.priceInExalted ?? null;
    if (priceInExalted === null) {
      try {
        priceInExalted = convert(amount, currency, 'exalted', rates, staticData);
      } catch {
        priceInExalted = null;
      }
    }

    const ageHours =
      ev?.ageHours ??
      (listing.indexedMs > 0
        ? Math.max(0, (nowMs - listing.indexedMs) / 3_600_000)
        : Number.NaN);

    const entry: PriceGroupEntry = {
      listing,
      ageHours,
    };
    if (ev !== undefined) {
      entry.evaluated = ev;
    }

    const existing = groupsMap.get(key);
    if (existing) {
      existing.entries.push(entry);
      existing.count = existing.entries.length;
      if (Number.isFinite(ageHours)) {
        existing.minAgeHours = Number.isFinite(existing.minAgeHours)
          ? Math.min(existing.minAgeHours, ageHours)
          : ageHours;
        existing.maxAgeHours = Number.isFinite(existing.maxAgeHours)
          ? Math.max(existing.maxAgeHours, ageHours)
          : ageHours;
        existing.freshness = classifyFreshness(existing.minAgeHours);
      }
      if (ev === undefined || ev.outlierStatus === 'kept') {
        existing.allOutliers = false;
      }
    } else {
      const group: PriceGroup = {
        key,
        amount,
        currency,
        displayPrice: formatCurrencyAmount(amount, currency),
        copyNote: formatCopyPriceNote(amount, currency),
        boNote: formatBuyoutPriceNote(amount, currency),
        priceInExalted,
        count: 1,
        uniqueSellers: 0,
        isSingleSellerCluster: false,
        isUnderpricedAnomaly: false,
        minAgeHours: ageHours,
        maxAgeHours: ageHours,
        freshness: classifyFreshness(ageHours),
        allOutliers: ev !== undefined && ev.outlierStatus !== 'kept',
        entries: [entry],
      };
      groupsMap.set(key, group);
      orderedGroups.push(group);
    }
  }

  for (const group of orderedGroups) {
    // Sort entries from most recent to oldest
    group.entries.sort((a, b) => {
      const aAge = Number.isFinite(a.ageHours) ? a.ageHours : Number.POSITIVE_INFINITY;
      const bAge = Number.isFinite(b.ageHours) ? b.ageHours : Number.POSITIVE_INFINITY;
      if (aAge !== bAge) {
        return aAge - bAge;
      }
      return b.listing.indexedMs - a.listing.indexedMs;
    });

    const uniqueSellers = countUniqueKnownSellers(group.entries);
    group.uniqueSellers = uniqueSellers;
    group.isSingleSellerCluster = group.count >= 2 && uniqueSellers === 1;
    group.isUnderpricedAnomaly =
      group.count === 1 &&
      estimatedExalted !== undefined &&
      Number.isFinite(estimatedExalted) &&
      estimatedExalted > 0 &&
      group.priceInExalted !== null &&
      group.priceInExalted < estimatedExalted * 0.4 &&
      Number.isFinite(group.minAgeHours) &&
      group.minAgeHours >= 2;
  }

  orderedGroups.sort((a, b) => {
    if (a.priceInExalted !== null && b.priceInExalted !== null) {
      if (a.priceInExalted !== b.priceInExalted) {
        return a.priceInExalted - b.priceInExalted;
      }
      return a.minAgeHours - b.minAgeHours;
    }
    if (a.priceInExalted !== null) return -1;
    if (b.priceInExalted !== null) return 1;
    return 0;
  });

  return orderedGroups;
}
