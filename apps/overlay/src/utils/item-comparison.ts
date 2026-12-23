import {
  evaluatePseudoMods,
  getMaxAffixSlots,
  type ItemRarity,
  type ItemRankingResult,
  type ParsedItem,
  type TradeListing,
} from '@poe2-pricecheck/core';

export type DiffTone = 'pos' | 'neg' | 'eq';
export type StateDiffTone = 'pos' | 'neg' | 'warn' | 'neutral';

export interface ComparisonStatDiff {
  key: string;
  label: string;
  listedDisplay: string;
  deltaDisplay: string;
  tone: DiffTone;
}

export interface ComparisonStateDiff {
  key: string;
  text: string;
  tone: StateDiffTone;
  tooltip: string;
}

export interface ListingComparisonResult {
  isWeapon: boolean;
  statDiffs: ComparisonStatDiff[];
  stateDiffs: ComparisonStateDiff[];
}

function parseLeadingNumber(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/,/g, '');
  const match = /[+-]?\d+(?:\.\d+)?/.exec(cleaned);
  if (!match) return undefined;
  const val = Number(match[0]);
  return Number.isFinite(val) ? val : undefined;
}

function getExtendedNumber(
  extended: Record<string, unknown> | undefined,
  keys: readonly string[],
): number | undefined {
  if (!extended) return undefined;
  for (const key of keys) {
    const val = extended[key];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      return val;
    }
  }
  return undefined;
}

function getPropertyNumber(
  listing: TradeListing,
  names: readonly string[],
): number | undefined {
  const props = listing.itemDetails?.properties ?? [];
  const lowerSet = new Set(names.map((n) => n.toLowerCase()));
  for (const prop of props) {
    if (lowerSet.has(prop.name.toLowerCase())) {
      const val = parseLeadingNumber(prop.value);
      if (val !== undefined) return val;
    }
  }
  return undefined;
}

function collectListingModLines(listing: TradeListing): string[] {
  const details = listing.itemDetails;
  const summary = listing.item;
  if (!details) {
    return [
      ...(summary?.implicitMods ?? []),
      ...(summary?.explicitMods ?? []),
    ];
  }
  return [
    ...details.enchantMods,
    ...(details.implicitMods.length > 0 ? details.implicitMods : (summary?.implicitMods ?? [])),
    ...details.fracturedMods,
    ...(details.explicitMods.length > 0 ? details.explicitMods : (summary?.explicitMods ?? [])),
    ...details.desecratedMods,
    ...details.craftedMods,
    ...details.runeMods,
  ];
}

function extractModScalarNumber(line: string): number | undefined {
  const cleaned = line.replace(/,/g, '');
  const m = /([+-]?\d+(?:\.\d+)?)/.exec(cleaned);
  if (!m) return undefined;
  const val = Number(m[1]);
  return Number.isFinite(val) ? val : undefined;
}

/**
 * Compute Total Life (Life + 2x Strength / all Attributes in PoE2) and
 * Total Elemental Resistance from a Trade2 listing's mod strings.
 */
export function extractListingLifeAndEleRes(listing: TradeListing): {
  totalLife: number;
  totalEleRes: number;
} {
  let totalLife = 0;
  let totalEleRes = 0;

  for (const rawLine of collectListingModLines(listing)) {
    const line = rawLine.trim();
    const val = extractModScalarNumber(line);
    if (val === undefined) continue;

    if (/\bto maximum life\b/i.test(line)) {
      totalLife += val;
    } else if (
      /\bto strength\b/i.test(line) ||
      /\bto strength and (?:dexterity|intelligence)\b/i.test(line) ||
      /\bto all attributes\b/i.test(line)
    ) {
      totalLife += val * 2;
    }

    if (/\bto all elemental resistances\b/i.test(line)) {
      totalEleRes += val * 3;
    } else if (
      /\bto (?:fire and cold|fire and lightning|cold and lightning) resistances?\b/i.test(line)
    ) {
      totalEleRes += val * 2;
    } else if (
      /\bto (?:fire|cold|lightning)(?: and chaos)? resistance\b/i.test(line)
    ) {
      totalEleRes += val;
    }
  }

  return {
    totalLife: Math.round(totalLife),
    totalEleRes: Math.round(totalEleRes),
  };
}

function estimateListedOpenSlots(
  listing: TradeListing,
  category: string,
): number | undefined {
  const details = listing.itemDetails;
  if (!details?.extendedMods) {
    return undefined;
  }
  const rawRarity = details.rarity?.toLowerCase();
  const normalizedRarity: ItemRarity | null =
    rawRarity === 'magic' ? 'Magic' : rawRarity === 'rare' ? 'Rare' : null;
  if (!normalizedRarity) {
    return undefined;
  }
  const { maxPrefixes, maxSuffixes } = getMaxAffixSlots(category, normalizedRarity);
  const maxAffixes = maxPrefixes + maxSuffixes;
  if (maxAffixes === 0) {
    return undefined;
  }

  const affixSections = ['explicit', 'fractured', 'desecrated', 'crafted', 'sanctum'] as const;
  let usedAffixes = 0;
  let sawExtendedEntries = false;
  for (const sec of affixSections) {
    if (sec === 'sanctum' && category !== 'sanctum.relic') {
      continue;
    }
    const entries = details.extendedMods[sec];
    if (Array.isArray(entries) && entries.length > 0) {
      sawExtendedEntries = true;
      usedAffixes += entries.length;
    }
  }

  if (!sawExtendedEntries) {
    return undefined;
  }
  return Math.max(0, maxAffixes - usedAffixes);
}

function buildIntStatDiff(
  key: string,
  label: string,
  currentVal: number,
  listedVal: number,
  unit = '',
): ComparisonStatDiff | null {
  const c = Math.round(currentVal);
  const l = Math.round(listedVal);
  if (c <= 0 && l <= 0) {
    return null;
  }
  const delta = l - c;
  return {
    key,
    label,
    listedDisplay: `${l}${unit}`,
    deltaDisplay: delta > 0 ? `+${delta}` : delta < 0 ? `${delta}` : '=',
    tone: delta > 0 ? 'pos' : delta < 0 ? 'neg' : 'eq',
  };
}

function buildApsDiff(
  currentAps: number,
  listedAps: number,
): ComparisonStatDiff | null {
  if (currentAps <= 0 && listedAps <= 0) {
    return null;
  }
  const c = Math.round(currentAps * 100) / 100;
  const l = Math.round(listedAps * 100) / 100;
  const delta = Math.round((l - c) * 100) / 100;
  return {
    key: 'aps',
    label: 'APS',
    listedDisplay: l.toFixed(2),
    deltaDisplay: delta > 0 ? `+${delta.toFixed(2)}` : delta < 0 ? delta.toFixed(2) : '=',
    tone: delta > 0 ? 'pos' : delta < 0 ? 'neg' : 'eq',
  };
}

function buildCritDiff(
  currentCrit: number,
  listedCrit: number,
): ComparisonStatDiff | null {
  if (currentCrit <= 0 && listedCrit <= 0) {
    return null;
  }
  const c = Math.round(currentCrit * 100) / 100;
  const l = Math.round(listedCrit * 100) / 100;
  const delta = Math.round((l - c) * 100) / 100;
  return {
    key: 'crit',
    label: 'Crit',
    listedDisplay: `${l.toFixed(2)}%`,
    deltaDisplay:
      Math.abs(delta) < 0.005
        ? '='
        : delta > 0
          ? `+${delta.toFixed(2)}%`
          : `${delta.toFixed(2)}%`,
    tone: Math.abs(delta) < 0.005 ? 'eq' : delta > 0 ? 'pos' : 'neg',
  };
}

/**
 * Compute side-by-side stat and state differences between a Trade2 listing and the current evaluated item.
 */
export function computeListingComparison(
  currentItem: ParsedItem,
  listing: TradeListing,
  currentRanking?: ItemRankingResult,
  locale: 'en' | 'fr' = 'en',
): ListingComparisonResult {
  const isFr = locale === 'fr';
  const isWeapon = currentItem.category.startsWith('weapon.');
  const np = currentItem.normalizedProperties;
  const extended = listing.item?.extended;
  const statDiffs: ComparisonStatDiff[] = [];

  if (isWeapon) {
    const curPdps = np.normalizedPdps ?? np.pdps ?? 0;
    const curEdps = np.edps ?? 0;
    const curDps = np.normalizedTotalDps ?? np.totalDps ?? 0;
    const curAps = np.attacksPerSecond ?? 0;
    const curCrit = np.criticalStrikeChance ?? 0;
    const curRunes = currentItem.sockets?.runeSockets ?? 0;

    const listPdps =
      getExtendedNumber(extended, ['pdps']) ?? getPropertyNumber(listing, ['pDPS']) ?? 0;
    const listEdps =
      getExtendedNumber(extended, ['edps']) ?? getPropertyNumber(listing, ['eDPS']) ?? 0;
    const listDps =
      getExtendedNumber(extended, ['dps']) ?? getPropertyNumber(listing, ['DPS']) ?? 0;
    const listAps = getPropertyNumber(listing, ['Attacks per Second']) ?? 0;
    const listCrit =
      getPropertyNumber(listing, ['Critical Hit Chance', 'Critical Strike Chance']) ?? 0;
    const listRunes =
      listing.itemDetails?.runeSockets ?? listing.itemDetails?.runeMods.length ?? 0;

    const pdpsDiff = buildIntStatDiff('pdps', 'pDPS', curPdps, listPdps);
    const edpsDiff = buildIntStatDiff('edps', 'eDPS', curEdps, listEdps);
    const dpsDiff = buildIntStatDiff('dps', 'DPS', curDps, listDps);
    const apsDiff = buildApsDiff(curAps, listAps);
    const critDiff =
      curCrit > 0 || listCrit > 0 ? buildCritDiff(curCrit, listCrit) : null;
    const runesDiff = buildIntStatDiff('runes', 'Runes', curRunes, listRunes);

    if (pdpsDiff) statDiffs.push(pdpsDiff);
    if (edpsDiff) statDiffs.push(edpsDiff);
    if (dpsDiff && (curEdps > 0 || listEdps > 0 || !pdpsDiff)) statDiffs.push(dpsDiff);
    if (apsDiff) statDiffs.push(apsDiff);
    if (critDiff) statDiffs.push(critDiff);
    if (runesDiff) statDiffs.push(runesDiff);
  } else {
    const pseudoEval = currentRanking?.pseudoEvaluation ?? evaluatePseudoMods(currentItem);
    const curLife =
      pseudoEval.pseudoMods.find((p) => p.id === 'pseudo.pseudo_total_life')?.value ?? 0;
    const curEleRes =
      pseudoEval.pseudoMods.find((p) => p.id === 'pseudo.pseudo_total_elemental_resistance')
        ?.value ?? 0;
    const { totalLife: listLife, totalEleRes: listEleRes } = extractListingLifeAndEleRes(listing);

    const curAr = np.normalizedArmour ?? np.armour ?? 0;
    const curEv = np.normalizedEvasionRating ?? np.evasionRating ?? 0;
    const curEs = np.normalizedEnergyShield ?? np.energyShield ?? 0;
    const curSpirit = np.spirit ?? 0;
    const curRunes = currentItem.sockets?.runeSockets ?? 0;

    const listAr =
      getExtendedNumber(extended, ['ar']) ?? getPropertyNumber(listing, ['Armour']) ?? 0;
    const listEv =
      getExtendedNumber(extended, ['ev']) ??
      getPropertyNumber(listing, ['Evasion Rating', 'Evasion']) ??
      0;
    const listEs =
      getExtendedNumber(extended, ['es']) ?? getPropertyNumber(listing, ['Energy Shield']) ?? 0;
    const listSpirit =
      getExtendedNumber(extended, ['spirit']) ?? getPropertyNumber(listing, ['Spirit']) ?? 0;
    const listRunes =
      listing.itemDetails?.runeSockets ?? listing.itemDetails?.runeMods.length ?? 0;

    const lifeDiff = buildIntStatDiff('life', isFr ? 'Vie' : 'Life', curLife, listLife);
    const resDiff = buildIntStatDiff('ele_res', 'Ele Res', curEleRes, listEleRes, '%');
    const arDiff = buildIntStatDiff('ar', 'Armour', curAr, listAr);
    const evDiff = buildIntStatDiff('ev', isFr ? 'Évasion' : 'Evasion', curEv, listEv);
    const esDiff = buildIntStatDiff('es', 'ES', curEs, listEs);
    const spiritDiff = buildIntStatDiff('spirit', 'Spirit', curSpirit, listSpirit);
    const runesDiff = buildIntStatDiff('runes', 'Runes', curRunes, listRunes);

    if (lifeDiff) statDiffs.push(lifeDiff);
    if (resDiff) statDiffs.push(resDiff);
    if (arDiff) statDiffs.push(arDiff);
    if (evDiff) statDiffs.push(evDiff);
    if (esDiff) statDiffs.push(esDiff);
    if (spiritDiff) statDiffs.push(spiritDiff);
    if (runesDiff) statDiffs.push(runesDiff);
  }

  const stateDiffs: ComparisonStateDiff[] = [];
  const details = listing.itemDetails;
  const summary = listing.item;

  const currentCorrupted = currentItem.states.corrupted || currentItem.states.doubleCorrupted;
  const listedCorrupted = Boolean(
    details?.corrupted || details?.doubleCorrupted || summary?.corrupted,
  );
  if (listedCorrupted !== currentCorrupted) {
    stateDiffs.push(
      listedCorrupted
        ? {
            key: 'corrupted',
            text: 'Corrupted',
            tone: 'warn',
            tooltip: isFr
              ? "L'offre est Corrupted (non craftable), contrairement à votre objet"
              : 'Listing is Corrupted (not craftable), unlike your item',
          }
        : {
            key: 'corrupted',
            text: 'Non-Corrupted',
            tone: 'pos',
            tooltip: isFr
              ? "L'offre est Non-Corrupted (craftable), contrairement à votre objet"
              : 'Listing is Non-Corrupted (craftable), unlike your item',
          },
    );
  }

  const currentOpen = !currentItem.affixCounts.estimated
    ? currentItem.affixCounts.emptyPrefixes + currentItem.affixCounts.emptySuffixes
    : undefined;
  const listedOpen = estimateListedOpenSlots(listing, currentItem.category);
  if (currentOpen !== undefined && listedOpen !== undefined && listedOpen !== currentOpen) {
    const delta = listedOpen - currentOpen;
    stateDiffs.push({
      key: 'open_slots',
      text: `Slots ${listedOpen} (${delta > 0 ? `+${delta}` : delta})`,
      tone: delta > 0 ? 'pos' : 'neg',
      tooltip: isFr
        ? `Slots d'affixes ouverts : ${listedOpen} sur l'offre vs ${currentOpen} sur votre objet`
        : `Open affix slots: ${listedOpen} on listing vs ${currentOpen} on your item`,
    });
  }

  const listedIlvl = details?.ilvl ?? summary?.ilvl;
  if (
    currentItem.itemLevel !== undefined &&
    listedIlvl !== undefined &&
    listedIlvl !== currentItem.itemLevel
  ) {
    const delta = listedIlvl - currentItem.itemLevel;
    stateDiffs.push({
      key: 'ilvl',
      text: `iLvl ${listedIlvl} (${delta > 0 ? `+${delta}` : delta})`,
      tone: delta > 0 ? 'pos' : 'neg',
      tooltip: isFr
        ? `Item Level : ${listedIlvl} sur l'offre vs ${currentItem.itemLevel} sur votre objet`
        : `Item Level: ${listedIlvl} on listing vs ${currentItem.itemLevel} on your item`,
    });
  }

  return {
    isWeapon,
    statDiffs,
    stateDiffs,
  };
}
