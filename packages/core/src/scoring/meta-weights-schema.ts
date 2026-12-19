import { DEFAULT_META_WEIGHTS } from './default-meta-weights.js';

export type MetaWeightsSource = 'default' | 'meta-sync' | 'custom';

export interface MetaSlotSampleCount {
  high: number;
  low: number;
  highTotalHits?: number;
  lowTotalHits?: number;
  highRaw?: number;
  lowRaw?: number;
  duplicatesRemoved?: number;
  highClassicCount?: number;
  highPremiumCount?: number;
  highBackfilledCount?: number;
}

export interface MetaSampleSummary {
  totalHighItems: number;
  totalLowItems: number;
  slotsAnalyzed: number;
  snapshotCount?: number;
  snapshotDates?: string[];
  rawTotalItems?: number;
  duplicatesRemoved?: number;
  duplicateRatePct?: number;
  highClassicCount?: number;
  highPremiumCount?: number;
  highBackfilledCount?: number;
  slotCounts?: Record<string, MetaSlotSampleCount>;
}

export interface MetaWeights {
  version: 1;
  league: string;
  generatedAt: string;
  source: MetaWeightsSource;
  /** Tag weight tables indexed by normalized item category (e.g. 'weapon.bow', 'armour.boots') */
  slotTagWeights: Record<string, Record<string, number>>;
  /** Static score bonuses/penalties keyed by Trade2 bare `stat_*` ID (or full hash) */
  statOverrides: Record<string, number>;
  /** Optional calibrated tag-pair co-occurrence synergies per slot (`"TagA+TagB"` sorted, clamped in [-0.8, +0.8]) */
  slotTagSynergies?: Record<string, Record<string, number>>;
  /** Optional human-readable notes or manual override annotations */
  notes?: string;
  /** Optional summary of market sample sizes used during calibration */
  sampleSummary?: MetaSampleSummary;
}

export interface MetaOverridesFile {
  slotTagWeights?: Record<string, Record<string, number>>;
  statOverrides?: Record<string, number>;
  notes?: string;
}

export type ValidateMetaWeightsResult =
  | { ok: true; weights: MetaWeights; warnings: string[] }
  | { ok: false; error: string };

export const META_WEIGHT_MIN = -3.0;
export const META_WEIGHT_MAX = 4.0;
export const META_OVERRIDE_CALIBRATED_MIN = -2.0;
export const META_OVERRIDE_CALIBRATED_MAX = 3.5;
export const META_SYNERGY_MIN = -0.8;
export const META_SYNERGY_MAX = 0.8;

const VALID_SOURCES = new Set<MetaWeightsSource>(['default', 'meta-sync', 'custom']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function clampMetaWeight(value: number, min = META_WEIGHT_MIN, max = META_WEIGHT_MAX): number {
  return Math.min(max, Math.max(min, value));
}

function roundWeight(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

function validateSampleSummary(
  raw: unknown,
): { ok: true; value: MetaSampleSummary } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Champ "sampleSummary" invalide (objet attendu).' };
  }
  const totalHighItems = raw['totalHighItems'];
  const totalLowItems = raw['totalLowItems'];
  const slotsAnalyzed = raw['slotsAnalyzed'];
  if (
    typeof totalHighItems !== 'number' ||
    !Number.isFinite(totalHighItems) ||
    totalHighItems < 0 ||
    typeof totalLowItems !== 'number' ||
    !Number.isFinite(totalLowItems) ||
    totalLowItems < 0 ||
    typeof slotsAnalyzed !== 'number' ||
    !Number.isFinite(slotsAnalyzed) ||
    slotsAnalyzed < 0
  ) {
    return {
      ok: false,
      error: 'Champ "sampleSummary" invalide (totalHighItems/totalLowItems/slotsAnalyzed >= 0 requis).',
    };
  }

  const summary: MetaSampleSummary = {
    totalHighItems: Math.floor(totalHighItems),
    totalLowItems: Math.floor(totalLowItems),
    slotsAnalyzed: Math.floor(slotsAnalyzed),
  };

  if (raw['snapshotCount'] !== undefined) {
    if (
      typeof raw['snapshotCount'] !== 'number' ||
      !Number.isFinite(raw['snapshotCount']) ||
      raw['snapshotCount'] < 0
    ) {
      return { ok: false, error: 'Champ "sampleSummary.snapshotCount" invalide (>= 0 attendu).' };
    }
    summary.snapshotCount = Math.floor(raw['snapshotCount']);
  }

  if (raw['snapshotDates'] !== undefined) {
    if (!Array.isArray(raw['snapshotDates'])) {
      return { ok: false, error: 'Champ "sampleSummary.snapshotDates" invalide (tableau attendu).' };
    }
    const cleanDates: string[] = [];
    for (const d of raw['snapshotDates']) {
      if (typeof d !== 'string' || d.trim().length === 0 || Number.isNaN(Date.parse(d))) {
        return {
          ok: false,
          error: 'Champ "sampleSummary.snapshotDates" invalide (dates ISO attendues).',
        };
      }
      cleanDates.push(d.trim());
    }
    summary.snapshotDates = cleanDates;
  }

  if (raw['rawTotalItems'] !== undefined) {
    if (
      typeof raw['rawTotalItems'] !== 'number' ||
      !Number.isFinite(raw['rawTotalItems']) ||
      raw['rawTotalItems'] < 0
    ) {
      return { ok: false, error: 'Champ "sampleSummary.rawTotalItems" invalide (>= 0 attendu).' };
    }
    summary.rawTotalItems = Math.floor(raw['rawTotalItems']);
  }

  if (raw['duplicatesRemoved'] !== undefined) {
    if (
      typeof raw['duplicatesRemoved'] !== 'number' ||
      !Number.isFinite(raw['duplicatesRemoved']) ||
      raw['duplicatesRemoved'] < 0
    ) {
      return {
        ok: false,
        error: 'Champ "sampleSummary.duplicatesRemoved" invalide (>= 0 attendu).',
      };
    }
    summary.duplicatesRemoved = Math.floor(raw['duplicatesRemoved']);
  }

  if (raw['duplicateRatePct'] !== undefined) {
    if (
      typeof raw['duplicateRatePct'] !== 'number' ||
      !Number.isFinite(raw['duplicateRatePct']) ||
      raw['duplicateRatePct'] < 0 ||
      raw['duplicateRatePct'] > 100
    ) {
      return {
        ok: false,
        error: 'Champ "sampleSummary.duplicateRatePct" invalide (0..100 attendu).',
      };
    }
    summary.duplicateRatePct = roundWeight(raw['duplicateRatePct']);
  }

  for (const field of ['highClassicCount', 'highPremiumCount', 'highBackfilledCount'] as const) {
    const val = raw[field];
    if (val !== undefined) {
      if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
        return {
          ok: false,
          error: `Champ "sampleSummary.${field}" invalide (>= 0 attendu).`,
        };
      }
      summary[field] = Math.floor(val);
    }
  }

  if (raw['slotCounts'] !== undefined) {
    if (!isPlainObject(raw['slotCounts'])) {
      return { ok: false, error: 'Champ "sampleSummary.slotCounts" invalide (objet attendu).' };
    }
    const cleanCounts: Record<string, MetaSlotSampleCount> = {};
    for (const [slot, countObj] of Object.entries(raw['slotCounts'])) {
      if (!isPlainObject(countObj)) {
        return { ok: false, error: `Entrée "sampleSummary.slotCounts.${slot}" invalide.` };
      }
      const high = countObj['high'];
      const low = countObj['low'];
      if (
        typeof high !== 'number' ||
        !Number.isFinite(high) ||
        high < 0 ||
        typeof low !== 'number' ||
        !Number.isFinite(low) ||
        low < 0
      ) {
        return {
          ok: false,
          error: `Compteurs high/low invalides dans "sampleSummary.slotCounts.${slot}".`,
        };
      }
      const itemCount: MetaSlotSampleCount = {
        high: Math.floor(high),
        low: Math.floor(low),
      };
      if (countObj['highTotalHits'] !== undefined) {
        if (
          typeof countObj['highTotalHits'] !== 'number' ||
          !Number.isFinite(countObj['highTotalHits']) ||
          countObj['highTotalHits'] < 0
        ) {
          return {
            ok: false,
            error: `highTotalHits invalide dans "sampleSummary.slotCounts.${slot}".`,
          };
        }
        itemCount.highTotalHits = Math.floor(countObj['highTotalHits']);
      }
      if (countObj['lowTotalHits'] !== undefined) {
        if (
          typeof countObj['lowTotalHits'] !== 'number' ||
          !Number.isFinite(countObj['lowTotalHits']) ||
          countObj['lowTotalHits'] < 0
        ) {
          return {
            ok: false,
            error: `lowTotalHits invalide dans "sampleSummary.slotCounts.${slot}".`,
          };
        }
        itemCount.lowTotalHits = Math.floor(countObj['lowTotalHits']);
      }
      if (countObj['highRaw'] !== undefined) {
        if (
          typeof countObj['highRaw'] !== 'number' ||
          !Number.isFinite(countObj['highRaw']) ||
          countObj['highRaw'] < 0
        ) {
          return {
            ok: false,
            error: `highRaw invalide dans "sampleSummary.slotCounts.${slot}".`,
          };
        }
        itemCount.highRaw = Math.floor(countObj['highRaw']);
      }
      if (countObj['lowRaw'] !== undefined) {
        if (
          typeof countObj['lowRaw'] !== 'number' ||
          !Number.isFinite(countObj['lowRaw']) ||
          countObj['lowRaw'] < 0
        ) {
          return {
            ok: false,
            error: `lowRaw invalide dans "sampleSummary.slotCounts.${slot}".`,
          };
        }
        itemCount.lowRaw = Math.floor(countObj['lowRaw']);
      }
      if (countObj['duplicatesRemoved'] !== undefined) {
        if (
          typeof countObj['duplicatesRemoved'] !== 'number' ||
          !Number.isFinite(countObj['duplicatesRemoved']) ||
          countObj['duplicatesRemoved'] < 0
        ) {
          return {
            ok: false,
            error: `duplicatesRemoved invalide dans "sampleSummary.slotCounts.${slot}".`,
          };
        }
        itemCount.duplicatesRemoved = Math.floor(countObj['duplicatesRemoved']);
      }
      for (const field of ['highClassicCount', 'highPremiumCount', 'highBackfilledCount'] as const) {
        const val = countObj[field];
        if (val !== undefined) {
          if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
            return {
              ok: false,
              error: `${field} invalide dans "sampleSummary.slotCounts.${slot}".`,
            };
          }
          itemCount[field] = Math.floor(val);
        }
      }
      cleanCounts[slot] = itemCount;
    }
    summary.slotCounts = cleanCounts;
  }

  return { ok: true, value: summary };
}

/**
 * Strictly validate an unknown JSON payload as a versioned `MetaWeights` (v1) object.
 * - Rejects malformed structures, obsolete/unsupported versions, or non-finite numeric weights.
 * - Clamps all tag weights and stat overrides to `[-3.0, +4.0]`.
 * - Falls back cleanly on `fallbackSlotWeights` (typically `DEFAULT_META_WEIGHTS.slotTagWeights`)
 *   for any missing slot category so scoring never breaks.
 */
export function validateMetaWeights(
  raw: unknown,
  fallbackSlotWeights: Readonly<Record<string, Readonly<Record<string, number>>>> = DEFAULT_META_WEIGHTS.slotTagWeights,
): ValidateMetaWeightsResult {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Le payload MetaWeights doit être un objet JSON racine.' };
  }

  if (raw['version'] !== 1) {
    return {
      ok: false,
      error: `Version MetaWeights non supportée (${String(raw['version'])}). Version attendue : 1.`,
    };
  }

  let league = 'Standard';
  if (raw['league'] !== undefined) {
    if (typeof raw['league'] !== 'string' || raw['league'].trim().length === 0) {
      return { ok: false, error: 'Champ "league" invalide (chaîne non vide attendue).' };
    }
    league = raw['league'].trim();
  }

  let generatedAt = new Date(0).toISOString();
  if (raw['generatedAt'] !== undefined) {
    if (
      typeof raw['generatedAt'] !== 'string' ||
      raw['generatedAt'].trim().length === 0 ||
      Number.isNaN(Date.parse(raw['generatedAt']))
    ) {
      return { ok: false, error: 'Champ "generatedAt" invalide (date ISO attendue).' };
    }
    generatedAt = raw['generatedAt'].trim();
  }

  let source: MetaWeightsSource = 'custom';
  if (raw['source'] !== undefined) {
    if (typeof raw['source'] !== 'string' || !VALID_SOURCES.has(raw['source'] as MetaWeightsSource)) {
      return {
        ok: false,
        error: 'Champ "source" invalide (attendu : "default" | "meta-sync" | "custom").',
      };
    }
    source = raw['source'] as MetaWeightsSource;
  }

  const rawSlots = raw['slotTagWeights'];
  if (!isPlainObject(rawSlots)) {
    return {
      ok: false,
      error: 'Champ requis manquant ou invalide : "slotTagWeights" (objet).',
    };
  }

  const rawOverrides = raw['statOverrides'];
  if (!isPlainObject(rawOverrides)) {
    return {
      ok: false,
      error: 'Champ requis manquant ou invalide : "statOverrides" (objet).',
    };
  }

  const warnings: string[] = [];
  const slotTagWeights: Record<string, Record<string, number>> = {};

  for (const [slot, table] of Object.entries(rawSlots)) {
    const trimmedSlot = slot.trim();
    if (!trimmedSlot) {
      return { ok: false, error: 'Nom de catégorie vide dans "slotTagWeights".' };
    }
    if (!isPlainObject(table)) {
      return {
        ok: false,
        error: `Catégorie "${trimmedSlot}" invalide dans "slotTagWeights" (objet attendu).`,
      };
    }
    const cleanTable: Record<string, number> = {};
    for (const [tag, weight] of Object.entries(table)) {
      const trimmedTag = tag.trim();
      if (!trimmedTag) {
        return { ok: false, error: `Tag vide dans "slotTagWeights.${trimmedSlot}".` };
      }
      if (typeof weight !== 'number' || !Number.isFinite(weight)) {
        return {
          ok: false,
          error: `Poids invalide pour "${trimmedSlot}.${trimmedTag}" (nombre fini attendu).`,
        };
      }
      const clamped = roundWeight(clampMetaWeight(weight));
      if (clamped !== roundWeight(weight)) {
        warnings.push(`Poids clampé pour ${trimmedSlot}.${trimmedTag} (${weight} -> ${clamped}).`);
      }
      cleanTable[trimmedTag] = clamped;
    }
    slotTagWeights[trimmedSlot] = cleanTable;
  }

  // Repli propre sur DEFAULT_META_WEIGHTS pour toute catégorie manquante
  for (const [defaultSlot, defaultTable] of Object.entries(fallbackSlotWeights)) {
    if (!slotTagWeights[defaultSlot]) {
      slotTagWeights[defaultSlot] = { ...defaultTable };
      warnings.push(`Catégorie manquante "${defaultSlot}" complétée depuis DEFAULT_META_WEIGHTS.`);
    }
  }

  const statOverrides: Record<string, number> = {};
  for (const [statId, bonus] of Object.entries(rawOverrides)) {
    const trimmedId = statId.trim();
    if (!trimmedId) {
      return { ok: false, error: 'Identifiant stat vide dans "statOverrides".' };
    }
    if (typeof bonus !== 'number' || !Number.isFinite(bonus)) {
      return {
        ok: false,
        error: `Override invalide pour "${trimmedId}" (nombre fini attendu).`,
      };
    }
    const clamped = roundWeight(clampMetaWeight(bonus));
    if (clamped !== roundWeight(bonus)) {
      warnings.push(`Override clampé pour ${trimmedId} (${bonus} -> ${clamped}).`);
    }
    statOverrides[trimmedId] = clamped;
  }

  const result: MetaWeights = {
    version: 1,
    league,
    generatedAt,
    source,
    slotTagWeights,
    statOverrides,
  };

  if (raw['notes'] !== undefined) {
    if (typeof raw['notes'] !== 'string') {
      return { ok: false, error: 'Champ "notes" invalide (chaîne attendue).' };
    }
    if (raw['notes'].trim().length > 0) {
      result.notes = raw['notes'].trim();
    }
  }

  if (raw['slotTagSynergies'] !== undefined) {
    const rawSyn = raw['slotTagSynergies'];
    if (!isPlainObject(rawSyn)) {
      return { ok: false, error: 'Champ "slotTagSynergies" invalide (objet attendu).' };
    }
    const slotTagSynergies: Record<string, Record<string, number>> = {};
    for (const [slot, table] of Object.entries(rawSyn)) {
      const trimmedSlot = slot.trim();
      if (!trimmedSlot) {
        return { ok: false, error: 'Nom de catégorie vide dans "slotTagSynergies".' };
      }
      if (!isPlainObject(table)) {
        return {
          ok: false,
          error: `Catégorie "${trimmedSlot}" invalide dans "slotTagSynergies" (objet attendu).`,
        };
      }
      const cleanTable: Record<string, number> = {};
      for (const [pairKey, val] of Object.entries(table)) {
        const trimmedPair = pairKey.trim();
        if (!trimmedPair) {
          return { ok: false, error: `Paire vide dans "slotTagSynergies.${trimmedSlot}".` };
        }
        if (typeof val !== 'number' || !Number.isFinite(val)) {
          return {
            ok: false,
            error: `Synergie invalide pour "${trimmedSlot}.${trimmedPair}" (nombre fini attendu).`,
          };
        }
        const clamped = roundWeight(clampMetaWeight(val, META_SYNERGY_MIN, META_SYNERGY_MAX));
        if (clamped !== roundWeight(val)) {
          warnings.push(
            `Synergie clampée pour ${trimmedSlot}.${trimmedPair} (${val} -> ${clamped}).`,
          );
        }
        cleanTable[trimmedPair] = clamped;
      }
      slotTagSynergies[trimmedSlot] = cleanTable;
    }
    result.slotTagSynergies = slotTagSynergies;
  }

  if (raw['sampleSummary'] !== undefined) {
    const parsedSummary = validateSampleSummary(raw['sampleSummary']);
    if (!parsedSummary.ok) {
      return parsedSummary;
    }
    result.sampleSummary = parsedSummary.value;
  }

  return { ok: true, weights: result, warnings };
}

/**
 * Validate a partial `meta-overrides.json` overlay file containing manual `slotTagWeights`
 * and/or `statOverrides` tweaks.
 */
export function validateMetaOverridesFile(
  raw: unknown,
): { ok: true; overrides: MetaOverridesFile } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Le fichier meta-overrides.json doit contenir un objet JSON.' };
  }

  const overrides: MetaOverridesFile = {};

  if (raw['slotTagWeights'] !== undefined) {
    if (!isPlainObject(raw['slotTagWeights'])) {
      return { ok: false, error: 'Champ "slotTagWeights" invalide dans meta-overrides.json.' };
    }
    const cleanSlots: Record<string, Record<string, number>> = {};
    for (const [slot, table] of Object.entries(raw['slotTagWeights'])) {
      if (!isPlainObject(table)) {
        return {
          ok: false,
          error: `Catégorie "${slot}" invalide dans meta-overrides.json.`,
        };
      }
      const cleanTable: Record<string, number> = {};
      for (const [tag, weight] of Object.entries(table)) {
        if (typeof weight !== 'number' || !Number.isFinite(weight)) {
          return {
            ok: false,
            error: `Poids invalide pour "${slot}.${tag}" dans meta-overrides.json.`,
          };
        }
        cleanTable[tag.trim()] = roundWeight(clampMetaWeight(weight));
      }
      cleanSlots[slot.trim()] = cleanTable;
    }
    overrides.slotTagWeights = cleanSlots;
  }

  if (raw['statOverrides'] !== undefined) {
    if (!isPlainObject(raw['statOverrides'])) {
      return { ok: false, error: 'Champ "statOverrides" invalide dans meta-overrides.json.' };
    }
    const cleanStats: Record<string, number> = {};
    for (const [statId, bonus] of Object.entries(raw['statOverrides'])) {
      if (typeof bonus !== 'number' || !Number.isFinite(bonus)) {
        return {
          ok: false,
          error: `Override invalide pour "${statId}" dans meta-overrides.json.`,
        };
      }
      cleanStats[statId.trim()] = roundWeight(clampMetaWeight(bonus));
    }
    overrides.statOverrides = cleanStats;
  }

  if (raw['notes'] !== undefined) {
    if (typeof raw['notes'] !== 'string') {
      return { ok: false, error: 'Champ "notes" invalide dans meta-overrides.json.' };
    }
    if (raw['notes'].trim().length > 0) {
      overrides.notes = raw['notes'].trim();
    }
  }

  return { ok: true, overrides };
}
