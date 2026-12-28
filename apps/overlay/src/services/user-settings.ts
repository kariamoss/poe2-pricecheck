import { invoke } from '@tauri-apps/api/core';
import {
  DEFAULT_CURRENCY_OPTIMIZER_CONFIG,
  sanitizeCurrencyOptimizerConfig,
  sanitizePoeSessId,
  validateMetaWeights,
  type ActualProceedsOverridesMap,
  type CacheStorage,
  type CurrencyOptimizerConfig,
  type MetaWeights,
  type StashScanGroupId,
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
export type UiScalePreset = 0.85 | 1 | 1.15 | 1.3;
export type FontStylePreset = 'poe2' | 'modern';
export type LanguageSetting = 'auto' | 'en' | 'fr';

export const CURRENT_UI_SCALE_VERSION = 2;

export interface UserSettings {
  /** UI & core analysis language (`auto` follows system locale: `fr*` -> French, else English) */
  language: LanguageSetting;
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
  /** UI zoom scale factor (default: 1 = 100%, equivalent to previous 115%) */
  uiScale: UiScalePreset;
  /** Schema version for one-shot UI scale migration (v2 promotes old 115% to 100%) */
  uiScaleVersion?: number;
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
  /** Whether to dump OCR debug artifacts into `ocr-debug/<timestamp>_<mode>/` (off by default) */
  ocrDebug?: boolean;
  /** Whether the user has completed or bypassed the initial onboarding check */
  hasCompletedOnboarding: boolean;
  /** Release version whose top update banner was dismissed by the user (e.g. "1.4.0") */
  dismissedUpdateVersion?: string;
  /** Shortcut label for triggering item / orderbook price-check (default: "Alt+E") */
  priceHotkey?: string;
  /** Shortcut label for opening the Currency Exchange companion panel (default: "Alt+C") */
  exchangeHotkey?: string;
  /** Shortcut label for opening the Stash Wealth view (default: "Alt+W") */
  stashHotkey?: string;
  /** Explicitly persisted "Lancer avec Windows" preference used to reconcile HKCU Run on boot */
  launchWithWindows?: boolean;
  /** Whether the overlay window starts pinned (does not hide on focus loss) */
  isPinned?: boolean;
  /** PoE2 account name for public stash tab scanning (e.g. "Pseudo#1234") */
  stashAccountName?: string;
  /** Exact name of the public Standard (12x12) stash tab to scan */
  stashTabName?: string;
  /** Ignore items that already have a manual buyout price (default: true) */
  stashOnlyUnpriced?: boolean;
  /** Trash / low-value threshold in Exalted Orbs saved for Pass 2 grid highlighting */
  stashTrashThresholdEx?: number;
  /** Enabled Trade2 scan groups for the Stash Wealth view */
  stashEnabledGroups?: StashScanGroupId[];
  /** Freshness TTL in minutes before a group is considered stale (default: 15) */
  stashFreshnessMinutes?: number;
  /** Persisted settings for the local Currency Optimizer tab */
  optimizerConfig?: CurrencyOptimizerConfig;
  /** Persisted actual Ange trade confirmations for the Optimizer */
  actualProceedsOverrides?: ActualProceedsOverridesMap;
  /** Timestamp of the last committed Optimizer session (cleared on next full scan) */
  stashLocalAdjustedAt?: number;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  language: 'auto',
  defaultPriceOption: 'any',
  defaultStatus: 'securable',
  defaultIndexed: '3days',
  defaultFuzzyPct: 0,
  uiScale: 1,
  uiScaleVersion: CURRENT_UI_SCALE_VERSION,
  fontStyle: 'poe2',
  remoteMetaWeightsUrl: DEFAULT_REMOTE_META_WEIGHTS_URL,
  autoEstimateWellChoice1: true,
  ritualPatientDevotion: false,
  showDetailedAffixBar: false,
  ocrDebug: false,
  hasCompletedOnboarding: false,
  priceHotkey: 'Alt+E',
  exchangeHotkey: 'Alt+C',
  stashHotkey: 'Alt+W',
  isPinned: false,
  stashOnlyUnpriced: true,
  stashTrashThresholdEx: 5,
  stashEnabledGroups: ['currency', 'runes', 'ritual_fragments', 'maps', 'uniques'],
  stashFreshnessMinutes: 15,
  optimizerConfig: {
    ...DEFAULT_CURRENCY_OPTIMIZER_CONFIG,
    reserveOverrides: {},
    ignoredItems: [],
  },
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
const VALID_UI_SCALE_OPTIONS = new Set<UiScalePreset>([0.85, 1, 1.15, 1.3]);
const VALID_LANGUAGE_OPTIONS = new Set<LanguageSetting>(['auto', 'en', 'fr']);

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
  locale: 'en' | 'fr' = 'en',
): { ok: true; weights: MetaWeights } | { ok: false; error: string } {
  try {
    const parsed: unknown = JSON.parse(rawJson);
    return validateMetaWeightsPayload(parsed);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      error: locale === 'fr' ? `JSON invalide : ${msg}` : `Invalid JSON: ${msg}`,
    };
  }
}

export function validateRemoteMetaWeightsUrl(
  rawUrl: string,
  locale: 'en' | 'fr' = 'en',
): { ok: true; url: string } | { ok: false; error: string } {
  const isFr = locale === 'fr';
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: isFr
        ? 'Veuillez saisir une URL distante valide.'
        : 'Please enter a valid remote URL.',
    };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        ok: false,
        error: isFr
          ? 'L’URL doit utiliser le protocole http:// ou https://.'
          : 'URL must use http:// or https://.',
      };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return {
      ok: false,
      error: isFr ? 'Format d’URL invalide.' : 'Invalid URL format.',
    };
  }
}

export interface StorageLike {
  getItem(key: string): string | null;
  removeItem?(key: string): void;
}

const LEGACY_LOCAL_STORAGE_KEYS = [
  USER_SETTINGS_CACHE_KEY,
  'poe2-user-settings',
  'poe2-pricecheck-settings',
] as const;

function hasTauriInternals(): boolean {
  return (
    typeof window !== 'undefined' &&
    '__TAURI_INTERNALS__' in (window as unknown as Record<string, unknown>)
  );
}

function unwrapEnvelopeObject(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (
    'data' in obj &&
    'fetchedAt' in obj &&
    obj['data'] &&
    typeof obj['data'] === 'object' &&
    !Array.isArray(obj['data'])
  ) {
    return obj['data'] as Record<string, unknown>;
  }
  return obj;
}

/**
 * Field-by-field merge of arbitrary persisted JSON with `DEFAULT_USER_SETTINGS`.
 * Unknown or newly added keys never wipe valid existing preferences (`league`, `poeSessId`,
 * hotkeys, `launchWithWindows`, etc.).
 */
export function mergeWithDefaults(raw: unknown): UserSettings {
  const obj = unwrapEnvelopeObject(raw);
  if (!obj) {
    return { ...DEFAULT_USER_SETTINGS };
  }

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

  const rawUiScaleVersion =
    typeof obj['uiScaleVersion'] === 'number' && Number.isFinite(obj['uiScaleVersion'])
      ? obj['uiScaleVersion']
      : 0;
  let uiScale: UiScalePreset;
  if (rawUiScaleVersion < CURRENT_UI_SCALE_VERSION) {
    const rawScale = obj['uiScale'];
    if (rawScale === 1.15) {
      uiScale = 1;
    } else if (rawScale === 1.3) {
      uiScale = 1.15;
    } else if (rawScale === 0.9) {
      uiScale = 0.85;
    } else if (rawScale === 0.85 || rawScale === 1) {
      uiScale = rawScale;
    } else {
      uiScale = DEFAULT_USER_SETTINGS.uiScale;
    }
  } else {
    uiScale =
      typeof obj['uiScale'] === 'number' &&
      VALID_UI_SCALE_OPTIONS.has(obj['uiScale'] as UiScalePreset)
        ? (obj['uiScale'] as UiScalePreset)
        : DEFAULT_USER_SETTINGS.uiScale;
  }
  const uiScaleVersion =
    rawUiScaleVersion >= CURRENT_UI_SCALE_VERSION
      ? rawUiScaleVersion
      : CURRENT_UI_SCALE_VERSION;

  const fontStyle: FontStylePreset = 'poe2';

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

  const ocrDebug =
    typeof obj['ocrDebug'] === 'boolean'
      ? obj['ocrDebug']
      : DEFAULT_USER_SETTINGS.ocrDebug;

  const hasCompletedOnboarding =
    typeof obj['hasCompletedOnboarding'] === 'boolean'
      ? obj['hasCompletedOnboarding']
      : DEFAULT_USER_SETTINGS.hasCompletedOnboarding;

  const isPinned =
    typeof obj['isPinned'] === 'boolean'
      ? obj['isPinned']
      : DEFAULT_USER_SETTINGS.isPinned;

  const language =
    typeof obj['language'] === 'string' &&
    VALID_LANGUAGE_OPTIONS.has(obj['language'] as LanguageSetting)
      ? (obj['language'] as LanguageSetting)
      : DEFAULT_USER_SETTINGS.language;

  const settings: UserSettings = {
    language,
    defaultPriceOption,
    defaultStatus,
    defaultIndexed,
    defaultFuzzyPct,
    uiScale,
    uiScaleVersion,
    fontStyle,
    autoEstimateWellChoice1,
    ritualPatientDevotion,
    showDetailedAffixBar,
    ocrDebug: ocrDebug ?? false,
    hasCompletedOnboarding,
    isPinned: isPinned ?? false,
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

  settings.priceHotkey =
    typeof obj['priceHotkey'] === 'string' && obj['priceHotkey'].trim().length > 0
      ? obj['priceHotkey'].trim()
      : DEFAULT_USER_SETTINGS.priceHotkey!;

  settings.exchangeHotkey =
    typeof obj['exchangeHotkey'] === 'string' && obj['exchangeHotkey'].trim().length > 0
      ? obj['exchangeHotkey'].trim()
      : DEFAULT_USER_SETTINGS.exchangeHotkey!;

  settings.stashHotkey =
    typeof obj['stashHotkey'] === 'string' && obj['stashHotkey'].trim().length > 0
      ? obj['stashHotkey'].trim()
      : DEFAULT_USER_SETTINGS.stashHotkey!;

  if (typeof obj['launchWithWindows'] === 'boolean') {
    settings.launchWithWindows = obj['launchWithWindows'];
  }

  if (typeof obj['stashAccountName'] === 'string') {
    const trimmedAccount = obj['stashAccountName'].trim();
    if (trimmedAccount.length > 0) {
      settings.stashAccountName = trimmedAccount;
    }
  }

  // Legacy `stashTabName` is intentionally ignored so Wealth View always shows all public tabs.
  delete settings.stashTabName;

  settings.stashOnlyUnpriced =
    typeof obj['stashOnlyUnpriced'] === 'boolean'
      ? obj['stashOnlyUnpriced']
      : DEFAULT_USER_SETTINGS.stashOnlyUnpriced!;

  settings.stashTrashThresholdEx =
    typeof obj['stashTrashThresholdEx'] === 'number' &&
    Number.isFinite(obj['stashTrashThresholdEx']) &&
    obj['stashTrashThresholdEx'] >= 0
      ? Math.round(obj['stashTrashThresholdEx'] * 100) / 100
      : DEFAULT_USER_SETTINGS.stashTrashThresholdEx!;

  const VALID_STASH_GROUPS = new Set<StashScanGroupId>([
    'currency',
    'runes',
    'ritual_fragments',
    'maps',
    'gear',
  ]);
  if (Array.isArray(obj['stashEnabledGroups'])) {
    const filtered = obj['stashEnabledGroups'].filter(
      (g): g is StashScanGroupId => typeof g === 'string' && VALID_STASH_GROUPS.has(g as StashScanGroupId),
    );
    settings.stashEnabledGroups =
      filtered.length > 0 ? [...new Set(filtered)] : [...DEFAULT_USER_SETTINGS.stashEnabledGroups!];
  } else {
    settings.stashEnabledGroups = [...DEFAULT_USER_SETTINGS.stashEnabledGroups!];
  }

  settings.stashFreshnessMinutes =
    typeof obj['stashFreshnessMinutes'] === 'number' &&
    Number.isFinite(obj['stashFreshnessMinutes']) &&
    obj['stashFreshnessMinutes'] >= 1
      ? Math.min(24 * 60, Math.round(obj['stashFreshnessMinutes']))
      : DEFAULT_USER_SETTINGS.stashFreshnessMinutes!;

  settings.optimizerConfig = sanitizeCurrencyOptimizerConfig(
    obj['optimizerConfig'] && typeof obj['optimizerConfig'] === 'object'
      ? (obj['optimizerConfig'] as Partial<CurrencyOptimizerConfig>)
      : undefined,
  );

  if (obj['actualProceedsOverrides'] && typeof obj['actualProceedsOverrides'] === 'object' && !Array.isArray(obj['actualProceedsOverrides'])) {
    const cleanOverrides: ActualProceedsOverridesMap = {};
    for (const [k, rawVal] of Object.entries(obj['actualProceedsOverrides'] as Record<string, unknown>)) {
      if (!rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) continue;
      const v = rawVal as Record<string, unknown>;
      const currency =
        v['currency'] === 'Divine Orb' || v['currency'] === 'Chaos Orb' || v['currency'] === 'Exalted Orb'
          ? v['currency']
          : 'Exalted Orb';
      const amount = typeof v['amount'] === 'number' && Number.isFinite(v['amount']) && v['amount'] >= 0 ? v['amount'] : 0;
      const done = Boolean(v['done']);
      const entry: ActualProceedsOverridesMap[string] = { currency, amount, done };
      if (typeof v['actualSoldQty'] === 'number' && Number.isFinite(v['actualSoldQty']) && v['actualSoldQty'] >= 0) {
        entry.actualSoldQty = v['actualSoldQty'];
      }
      if (typeof v['actualReceivedQty'] === 'number' && Number.isFinite(v['actualReceivedQty']) && v['actualReceivedQty'] >= 0) {
        entry.actualReceivedQty = v['actualReceivedQty'];
      }
      if (typeof v['receivedCurrency'] === 'string' && v['receivedCurrency'].trim()) {
        entry.receivedCurrency = v['receivedCurrency'].trim();
      }
      if (typeof v['paidCurrency'] === 'string' && v['paidCurrency'].trim()) {
        entry.paidCurrency = v['paidCurrency'].trim();
      }
      if (typeof v['goldSpent'] === 'number' && Number.isFinite(v['goldSpent']) && v['goldSpent'] >= 0) {
        entry.goldSpent = v['goldSpent'];
      }
      if (v['selectedTier'] === 'direct' || v['selectedTier'] === 'short' || v['selectedTier'] === 'long' || v['selectedTier'] === 'manual') {
        entry.selectedTier = v['selectedTier'];
      }
      if (typeof v['timestamp'] === 'number' && Number.isFinite(v['timestamp']) && v['timestamp'] > 0) {
        entry.timestamp = v['timestamp'];
      }
      cleanOverrides[k] = entry;
    }
    settings.actualProceedsOverrides = cleanOverrides;
  }

  if (
    typeof obj['stashLocalAdjustedAt'] === 'number' &&
    Number.isFinite(obj['stashLocalAdjustedAt']) &&
    obj['stashLocalAdjustedAt'] > 0
  ) {
    settings.stashLocalAdjustedAt = obj['stashLocalAdjustedAt'];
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

export function sanitizeUserSettings(raw: unknown): UserSettings {
  return mergeWithDefaults(raw);
}

/**
 * One-shot migration helper: reads legacy settings JSON stored in `localStorage` and
 * merges ONLY keys that are missing from `fileRaw`, never overriding newer file values.
 */
export function migrateLocalStorageSettings(
  fileRaw: Record<string, unknown> | null,
  storage?: StorageLike | null,
): { mergedRaw: Record<string, unknown> | null; migrated: boolean } {
  const targetStorage =
    storage !== undefined
      ? storage
      : typeof globalThis !== 'undefined' && 'localStorage' in globalThis
        ? globalThis.localStorage
        : null;
  if (!targetStorage) {
    return { mergedRaw: fileRaw, migrated: false };
  }

  let legacyRaw: Record<string, unknown> | null = null;
  for (const key of LEGACY_LOCAL_STORAGE_KEYS) {
    try {
      const val = targetStorage.getItem(key);
      if (!val) continue;
      const parsed: unknown = JSON.parse(val);
      const unwrapped = unwrapEnvelopeObject(parsed);
      if (unwrapped && Object.keys(unwrapped).length > 0) {
        legacyRaw = { ...(legacyRaw ?? {}), ...unwrapped };
      }
    } catch {
      // Ignore invalid legacy entries
    }
  }

  if (!legacyRaw) {
    return { mergedRaw: fileRaw, migrated: false };
  }

  const base: Record<string, unknown> = fileRaw ? { ...fileRaw } : {};
  let migrated = false;
  for (const [key, value] of Object.entries(legacyRaw)) {
    if (base[key] === undefined && value !== undefined) {
      base[key] = value;
      migrated = true;
    }
  }

  return { mergedRaw: base, migrated };
}

export async function loadUserSettings(
  cache: CacheStorage,
  options?: { localStorage?: StorageLike | null },
): Promise<UserSettings> {
  let rawFromFile: Record<string, unknown> | null = null;

  if (hasTauriInternals()) {
    try {
      const rawJson = await invoke<string | null>('settings_read');
      if (rawJson) {
        rawFromFile = unwrapEnvelopeObject(JSON.parse(rawJson));
      }
    } catch {
      // Fall back cleanly to cache storage
    }
  }

  if (!rawFromFile) {
    try {
      const entry = await cache.get<unknown>(USER_SETTINGS_CACHE_KEY);
      if (entry?.data) {
        rawFromFile = unwrapEnvelopeObject(entry.data);
      }
    } catch {
      // Fall back cleanly to defaults / localStorage migration
    }
  }

  const { mergedRaw, migrated } = migrateLocalStorageSettings(
    rawFromFile,
    options?.localStorage,
  );
  const unwrappedForScale = unwrapEnvelopeObject(mergedRaw);
  const needsUiScaleMigration =
    unwrappedForScale !== null &&
    (typeof unwrappedForScale['uiScaleVersion'] !== 'number' ||
      unwrappedForScale['uiScaleVersion'] < CURRENT_UI_SCALE_VERSION);
  const merged = mergeWithDefaults(mergedRaw);

  if (migrated || needsUiScaleMigration) {
    try {
      await saveUserSettings(cache, merged);
    } catch {
      // Best-effort migration persistence
    }
  }

  return merged;
}

export async function saveUserSettings(
  cache: CacheStorage,
  settings: UserSettings,
): Promise<UserSettings> {
  const clean = mergeWithDefaults(settings);
  if (hasTauriInternals()) {
    await invoke<void>('settings_write', {
      value: JSON.stringify(clean),
    });
    return clean;
  }
  await cache.set<UserSettings>(USER_SETTINGS_CACHE_KEY, {
    data: clean,
    fetchedAt: Date.now(),
  });
  return clean;
}
