import {
  sanitizePoeSessId,
  validateMetaWeights,
  type CacheStorage,
  type MetaWeights,
  type TradeIndexedOption,
  type TradePriceOption,
  type TradeSearchStatus,
} from '@poe2-pricecheck/core';

export const USER_SETTINGS_CACHE_KEY = 'user-settings';
export const LEGACY_GITHUB_REPO = 'kariamoss/poe2-overlay-pricing';
export const CURRENT_GITHUB_REPO = 'kariamoss/poe2-pricecheck';
export const DEFAULT_REMOTE_META_WEIGHTS_URL = `https://raw.githubusercontent.com/${CURRENT_GITHUB_REPO}/meta-data/meta-weights.json`;

/**
 * Migrate references to the renamed legacy repository (`kariamoss/poe2-overlay-pricing`)
 * to the canonical repository (`kariamoss/poe2-pricecheck`).
 */
export function migrateLegacyRepoUrl(url: string): string {
  return url.replace(/kariamoss\/poe2-overlay-pricing/gi, CURRENT_GITHUB_REPO);
}

export type FuzzyPresetPct = 0 | 0.05 | 0.1 | 0.15;
export type UiScalePreset = 0.9 | 1 | 1.15 | 1.3;
export type FontStylePreset = 'poe2' | 'modern';

export interface UserSettings {
  /** Explicitly chosen league ID (omit/empty to auto-detect active challenge league) */
  league?: string;
  /** Default price currency filter (`any` includes all listings including alch/chaos) */
  defaultPriceOption: TradePriceOption;
  /** Default Trade2 availability status */
  defaultStatus: TradeSearchStatus;
  /** Default listing freshness filter */
  defaultIndexed: TradeIndexedOption;
  /** Default fuzzy lower-bound percentage (0 = Exact / 100%) */
  defaultFuzzyPct: FuzzyPresetPct;
  /** UI zoom scale factor (default: 1 = 100%) */
  uiScale: UiScalePreset;
  /** Typography theme: authentic PoE2 Fontin serif vs neutral modern sans-serif */
  fontStyle: FontStylePreset;
  /** Optional PoE session cookie value (never logged) */
  poeSessId?: string;
  /** Optional custom MetaWeights table imported from local JSON */
  customMetaWeights?: MetaWeights;
  /** Optional human-readable label for imported custom weights */
  customMetaWeightsLabel?: string;
  /** Optional remote URL for meta-weights.json (e.g. GitHub Raw or Gist, empty by default) */
  remoteMetaWeightsUrl?: string;
  /** Whether to auto-estimate Well of Souls choices with a good meta weight (>= 2.0) */
  autoEstimateWellChoice1: boolean;
  /** Whether the Ritual Atlas passive Patient Devotion (-50% Deferral cost) is active */
  ritualPatientDevotion: boolean;
  /** Whether to show the full-width Prefix/Suffix balance bar above mods (off by default) */
  showDetailedAffixBar: boolean;
  /** Whether the user has completed or bypassed the initial onboarding check */
  hasCompletedOnboarding: boolean;
  /** Release version whose top update banner was dismissed by the user (e.g. "1.4.0") */
  dismissedUpdateVersion?: string;
  /** Shortcut label for opening the Currency Exchange companion panel (default: "Alt+C") */
  exchangeHotkey?: string;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  defaultPriceOption: 'any',
  defaultStatus: 'securable',
  defaultIndexed: '3days',
  defaultFuzzyPct: 0,
  uiScale: 1,
  fontStyle: 'poe2',
  remoteMetaWeightsUrl: DEFAULT_REMOTE_META_WEIGHTS_URL,
  autoEstimateWellChoice1: true,
  ritualPatientDevotion: false,
  showDetailedAffixBar: false,
  hasCompletedOnboarding: false,
  exchangeHotkey: 'Alt+C',
};

const VALID_PRICE_OPTIONS = new Set<TradePriceOption>([
  'exalted_divine',
  'exalted',
  'divine',
  'chaos',
  'any',
]);

const VALID_STATUS_OPTIONS = new Set<TradeSearchStatus>(['securable', 'online', 'any']);

const VALID_INDEXED_OPTIONS = new Set<TradeIndexedOption>([
  '1hour',
  '3hours',
  '12hours',
  '1day',
  '3days',
  '1week',
  '1month',
  'any',
]);

const VALID_FUZZY_OPTIONS = new Set<FuzzyPresetPct>([0, 0.05, 0.1, 0.15]);
const VALID_UI_SCALE_OPTIONS = new Set<UiScalePreset>([0.9, 1, 1.15, 1.3]);
const VALID_FONT_STYLES = new Set<FontStylePreset>(['poe2', 'modern']);

/**
 * Migrate pre-Jalon-4 cached user settings (`categoryTagWeights` + string `version`)
 * to v1 `MetaWeights` shape before running strict `validateMetaWeights`.
 */
function migrateLegacyCachedMetaWeights(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return raw;
  }
  const obj = raw as Record<string, unknown>;
  if (obj['version'] !== 1 && obj['slotTagWeights'] === undefined && obj['categoryTagWeights'] !== undefined) {
    return {
      version: 1,
      league: typeof obj['league'] === 'string' && obj['league'].trim() ? obj['league'] : 'Standard',
      generatedAt: new Date(0).toISOString(),
      source: 'custom',
      slotTagWeights: obj['categoryTagWeights'],
      statOverrides: obj['statOverrides'],
    };
  }
  return raw;
}

export function validateMetaWeightsPayload(
  parsed: unknown,
): { ok: true; weights: MetaWeights } | { ok: false; error: string } {
  const res = validateMetaWeights(parsed);
  if (!res.ok) {
    return res;
  }
  return { ok: true, weights: res.weights };
}

export function parseMetaWeightsJson(
  rawJson: string,
): { ok: true; weights: MetaWeights } | { ok: false; error: string } {
  try {
    const parsed: unknown = JSON.parse(rawJson);
    return validateMetaWeightsPayload(parsed);
  } catch (err) {
    return {
      ok: false,
      error: `JSON invalide : ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export function validateRemoteMetaWeightsUrl(
  rawUrl: string,
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'Veuillez saisir une URL distante valide.' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, error: 'L’URL doit utiliser le protocole http:// ou https://.' };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, error: 'Format d’URL invalide.' };
  }
}

export function sanitizeUserSettings(raw: unknown): UserSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_USER_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;

  const defaultPriceOption =
    typeof obj['defaultPriceOption'] === 'string' &&
    VALID_PRICE_OPTIONS.has(obj['defaultPriceOption'] as TradePriceOption)
      ? (obj['defaultPriceOption'] as TradePriceOption)
      : DEFAULT_USER_SETTINGS.defaultPriceOption;

  const defaultStatus =
    typeof obj['defaultStatus'] === 'string' &&
    VALID_STATUS_OPTIONS.has(obj['defaultStatus'] as TradeSearchStatus)
      ? (obj['defaultStatus'] as TradeSearchStatus)
      : DEFAULT_USER_SETTINGS.defaultStatus;

  const defaultIndexed =
    typeof obj['defaultIndexed'] === 'string' &&
    VALID_INDEXED_OPTIONS.has(obj['defaultIndexed'] as TradeIndexedOption)
      ? (obj['defaultIndexed'] as TradeIndexedOption)
      : DEFAULT_USER_SETTINGS.defaultIndexed;

  const defaultFuzzyPct =
    typeof obj['defaultFuzzyPct'] === 'number' &&
    VALID_FUZZY_OPTIONS.has(obj['defaultFuzzyPct'] as FuzzyPresetPct)
      ? (obj['defaultFuzzyPct'] as FuzzyPresetPct)
      : DEFAULT_USER_SETTINGS.defaultFuzzyPct;

  const uiScale =
    typeof obj['uiScale'] === 'number' &&
    VALID_UI_SCALE_OPTIONS.has(obj['uiScale'] as UiScalePreset)
      ? (obj['uiScale'] as UiScalePreset)
      : DEFAULT_USER_SETTINGS.uiScale;

  const fontStyle =
    typeof obj['fontStyle'] === 'string' &&
    VALID_FONT_STYLES.has(obj['fontStyle'] as FontStylePreset)
      ? (obj['fontStyle'] as FontStylePreset)
      : DEFAULT_USER_SETTINGS.fontStyle;

  const autoEstimateWellChoice1 =
    typeof obj['autoEstimateWellChoice1'] === 'boolean'
      ? obj['autoEstimateWellChoice1']
      : DEFAULT_USER_SETTINGS.autoEstimateWellChoice1;

  const ritualPatientDevotion =
    typeof obj['ritualPatientDevotion'] === 'boolean'
      ? obj['ritualPatientDevotion']
      : DEFAULT_USER_SETTINGS.ritualPatientDevotion;

  const showDetailedAffixBar =
    typeof obj['showDetailedAffixBar'] === 'boolean'
      ? obj['showDetailedAffixBar']
      : DEFAULT_USER_SETTINGS.showDetailedAffixBar;

  const hasCompletedOnboarding =
    typeof obj['hasCompletedOnboarding'] === 'boolean'
      ? obj['hasCompletedOnboarding']
      : DEFAULT_USER_SETTINGS.hasCompletedOnboarding;

  const settings: UserSettings = {
    defaultPriceOption,
    defaultStatus,
    defaultIndexed,
    defaultFuzzyPct,
    uiScale,
    fontStyle,
    autoEstimateWellChoice1,
    ritualPatientDevotion,
    showDetailedAffixBar,
    hasCompletedOnboarding,
  };

  if (typeof obj['league'] === 'string' && obj['league'].trim().length > 0) {
    settings.league = obj['league'].trim();
  }

  if (typeof obj['poeSessId'] === 'string') {
    const cleanSess = sanitizePoeSessId(obj['poeSessId']);
    if (cleanSess) {
      settings.poeSessId = cleanSess;
    }
  }

  if (!('remoteMetaWeightsUrl' in obj)) {
    settings.remoteMetaWeightsUrl = DEFAULT_REMOTE_META_WEIGHTS_URL;
  } else if (typeof obj['remoteMetaWeightsUrl'] === 'string') {
    const trimmedRemote = migrateLegacyRepoUrl(obj['remoteMetaWeightsUrl'].trim());
    if (trimmedRemote.length === 0) {
      settings.remoteMetaWeightsUrl = '';
    } else {
      const validUrl = validateRemoteMetaWeightsUrl(trimmedRemote);
      if (validUrl.ok) {
        settings.remoteMetaWeightsUrl = validUrl.url;
      }
    }
  }

  if (
    typeof obj['dismissedUpdateVersion'] === 'string' &&
    obj['dismissedUpdateVersion'].trim().length > 0
  ) {
    settings.dismissedUpdateVersion = obj['dismissedUpdateVersion'].trim();
  }

  if (typeof obj['exchangeHotkey'] === 'string' && obj['exchangeHotkey'].trim().length > 0) {
    settings.exchangeHotkey = obj['exchangeHotkey'].trim();
  }

  if (obj['customMetaWeights'] !== undefined) {
    const migrated = migrateLegacyCachedMetaWeights(obj['customMetaWeights']);
    const validated = validateMetaWeightsPayload(migrated);
    if (validated.ok) {
      settings.customMetaWeights = validated.weights;
      if (
        typeof obj['customMetaWeightsLabel'] === 'string' &&
        obj['customMetaWeightsLabel'].trim().length > 0
      ) {
        settings.customMetaWeightsLabel = obj['customMetaWeightsLabel'].trim();
      }
    }
  }

  return settings;
}

export async function loadUserSettings(cache: CacheStorage): Promise<UserSettings> {
  try {
    const entry = await cache.get<unknown>(USER_SETTINGS_CACHE_KEY);
    if (entry?.data) {
      return sanitizeUserSettings(entry.data);
    }
  } catch {
    // Fallback cleanly to defaults
  }
  return { ...DEFAULT_USER_SETTINGS };
}

export async function saveUserSettings(
  cache: CacheStorage,
  settings: UserSettings,
): Promise<UserSettings> {
  const clean = sanitizeUserSettings(settings);
  await cache.set<UserSettings>(USER_SETTINGS_CACHE_KEY, {
    data: clean,
    fetchedAt: Date.now(),
  });
  return clean;
}
