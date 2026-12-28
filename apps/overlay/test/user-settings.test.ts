import { describe, expect, it } from 'vitest';
import type { CacheEntry, CacheStorage } from '@poe2-pricecheck/core';
import { BUNDLED_META_WEIGHTS } from '../src/services/meta-weights-bundle.js';
import {
  CURRENT_UI_SCALE_VERSION,
  DEFAULT_REMOTE_META_WEIGHTS_URL,
  DEFAULT_USER_SETTINGS,
  loadUserSettings,
  mergeWithDefaults,
  migrateLocalStorageSettings,
  parseMetaWeightsJson,
  sanitizeUserSettings,
  validateRemoteMetaWeightsUrl,
  type StorageLike,
} from '../src/services/user-settings.js';

describe('user-settings MetaWeights & remote URL validation', () => {
  it('validates remote MetaWeights URLs strictly', () => {
    expect(
      validateRemoteMetaWeightsUrl('https://raw.githubusercontent.com/user/repo/main/meta-weights.json'),
    ).toEqual({
      ok: true,
      url: 'https://raw.githubusercontent.com/user/repo/main/meta-weights.json',
    });

    expect(validateRemoteMetaWeightsUrl('').ok).toBe(false);
    expect(validateRemoteMetaWeightsUrl('javascript:alert(1)').ok).toBe(false);
    expect(validateRemoteMetaWeightsUrl('not a url').ok).toBe(false);
  });

  it('persists valid remoteMetaWeightsUrl and strips invalid URLs in sanitizeUserSettings', () => {
    const clean = sanitizeUserSettings({
      ...DEFAULT_USER_SETTINGS,
      remoteMetaWeightsUrl: '  https://gist.githubusercontent.com/u/1/raw/meta-weights.json  ',
    });
    expect(clean.remoteMetaWeightsUrl).toBe(
      'https://gist.githubusercontent.com/u/1/raw/meta-weights.json',
    );

    const rejected = sanitizeUserSettings({
      ...DEFAULT_USER_SETTINGS,
      remoteMetaWeightsUrl: 'ftp://invalid.example.com/weights.json',
    });
    expect(rejected.remoteMetaWeightsUrl).toBeUndefined();
  });

  it('migrates legacy Jalon 3 cached customMetaWeights while keeping strict parseMetaWeightsJson', () => {
    const migrated = sanitizeUserSettings({
      ...DEFAULT_USER_SETTINGS,
      customMetaWeights: {
        version: 'poe2-default-1.0.0',
        categoryTagWeights: {
          'armour.boots': { Speed: 3 },
        },
        statOverrides: { stat_3981240776: 3 },
      },
      customMetaWeightsLabel: 'legacy.json',
    });
    expect(migrated.customMetaWeights?.version).toBe(1);
    expect(migrated.customMetaWeights?.slotTagWeights['armour.boots']).toEqual({ Speed: 3 });

    // Strict v1 validation rejects legacy schema on direct import
    const legacyImport = parseMetaWeightsJson(
      JSON.stringify({
        version: 'poe2-default-1.0.0',
        categoryTagWeights: {},
        statOverrides: {},
      }),
    );
    expect(legacyImport.ok).toBe(false);
  });

  it('provides zero-config default remote URL, allows clearing it, and embeds bundled MetaWeights', () => {
    expect(DEFAULT_USER_SETTINGS.remoteMetaWeightsUrl).toBe(
      'https://raw.githubusercontent.com/kariamoss/poe2-pricecheck/meta-data/meta-weights.json',
    );
    expect(DEFAULT_USER_SETTINGS.remoteMetaWeightsUrl).toBe(DEFAULT_REMOTE_META_WEIGHTS_URL);

    // Pre-Jalon-5 cached settings without remoteMetaWeightsUrl receive the default URL
    const legacySettings = sanitizeUserSettings({ defaultStatus: 'securable' });
    expect(legacySettings.remoteMetaWeightsUrl).toBe(DEFAULT_REMOTE_META_WEIGHTS_URL);

    // Explicitly clearing the URL in settings persists '' rather than snapping back to default
    const cleared = sanitizeUserSettings({
      ...DEFAULT_USER_SETTINGS,
      remoteMetaWeightsUrl: '   ',
    });
    expect(cleared.remoteMetaWeightsUrl).toBe('');

    // Bundled fallback meta-weights.json is valid and ready offline
    expect(BUNDLED_META_WEIGHTS.version).toBe(1);
    expect(Object.keys(BUNDLED_META_WEIGHTS.slotTagWeights).length).toBeGreaterThanOrEqual(15);
  });

  it('defaults ritualPatientDevotion and showDetailedAffixBar to false and persists boolean toggles cleanly', () => {
    expect(DEFAULT_USER_SETTINGS.ritualPatientDevotion).toBe(false);
    expect(DEFAULT_USER_SETTINGS.showDetailedAffixBar).toBe(false);
    expect(sanitizeUserSettings({}).ritualPatientDevotion).toBe(false);
    expect(sanitizeUserSettings({}).showDetailedAffixBar).toBe(false);
    expect(
      sanitizeUserSettings({
        ...DEFAULT_USER_SETTINGS,
        ritualPatientDevotion: true,
        showDetailedAffixBar: true,
      }),
    ).toMatchObject({
      ritualPatientDevotion: true,
      showDetailedAffixBar: true,
    });
  });

  it('sanitizes malformed POESESSID values on save/load and omits empty values', () => {
    expect(
      sanitizeUserSettings({
        ...DEFAULT_USER_SETTINGS,
        poeSessId: '  "Cookie: POESESSID=POESESSID=abc123; path=/"  ',
      }).poeSessId,
    ).toBe('abc123');

    expect(
      sanitizeUserSettings({
        ...DEFAULT_USER_SETTINGS,
        poeSessId: 'POESESSID= ; foo=bar',
      }).poeSessId,
    ).toBeUndefined();
  });

  it('merges partial legacy v1.5 settings with v1.6 defaults without losing existing values', () => {
    const legacyPartial = {
      league: 'Dawn of the Hunt',
      poeSessId: 'legacy-session-42',
      exchangeHotkey: 'Ctrl+Alt+C',
      launchWithWindows: true,
      defaultFuzzyPct: 0.1,
    };

    const merged = mergeWithDefaults(legacyPartial);
    expect(merged.league).toBe('Dawn of the Hunt');
    expect(merged.poeSessId).toBe('legacy-session-42');
    expect(merged.exchangeHotkey).toBe('Ctrl+Alt+C');
    expect(merged.launchWithWindows).toBe(true);
    expect(merged.defaultFuzzyPct).toBe(0.1);
    // New v1.6 defaults filled cleanly
    expect(merged.priceHotkey).toBe('Alt+E');
    expect(merged.isPinned).toBe(false);
    expect(merged.defaultStatus).toBe('securable');
    expect(merged.defaultPriceOption).toBe('any');
    expect(merged.defaultIndexed).toBe('3days');
    expect(merged.fontStyle).toBe('poe2');
  });

  it('migrates missing settings from localStorage once without overwriting canonical JSON keys', async () => {
    const fakeLocal: StorageLike = {
      getItem(key: string) {
        if (key === 'user-settings') {
          return JSON.stringify({
            league: 'Old League',
            poeSessId: 'from-local-storage',
            launchWithWindows: true,
          });
        }
        return null;
      },
    };

    const { mergedRaw, migrated } = migrateLocalStorageSettings(
      { league: 'New League' },
      fakeLocal,
    );
    expect(migrated).toBe(true);
    expect(mergedRaw).toEqual({
      league: 'New League',
      poeSessId: 'from-local-storage',
      launchWithWindows: true,
    });

    const store = new Map<string, CacheEntry<unknown>>();
    const memCache: CacheStorage = {
      async get<T>(key: string) {
        return (store.get(key) as CacheEntry<T> | undefined) ?? null;
      },
      async set<T>(key: string, entry: CacheEntry<T>) {
        store.set(key, entry);
      },
      async delete(key: string) {
        store.delete(key);
      },
    };
    await memCache.set('user-settings', {
      fetchedAt: Date.now(),
      data: { league: 'Canonical League' },
    });

    const loaded = await loadUserSettings(memCache, { localStorage: fakeLocal });
    expect(loaded.league).toBe('Canonical League');
    expect(loaded.poeSessId).toBe('from-local-storage');
    expect(loaded.launchWithWindows).toBe(true);
    expect(store.get('user-settings')?.data).toMatchObject({
      league: 'Canonical League',
      poeSessId: 'from-local-storage',
      launchWithWindows: true,
    });
  });

  it('migrates legacy uiScale once to uiScaleVersion 2 (115->100, 130->115, 90->85, 100->100)', async () => {
    expect(DEFAULT_USER_SETTINGS.uiScale).toBe(1);
    expect(DEFAULT_USER_SETTINGS.uiScaleVersion).toBe(CURRENT_UI_SCALE_VERSION);

    expect(mergeWithDefaults({ uiScale: 1.15 })).toMatchObject({
      uiScale: 1,
      uiScaleVersion: 2,
    });
    expect(mergeWithDefaults({ uiScale: 1.3 })).toMatchObject({
      uiScale: 1.15,
      uiScaleVersion: 2,
    });
    expect(mergeWithDefaults({ uiScale: 0.9 })).toMatchObject({
      uiScale: 0.85,
      uiScaleVersion: 2,
    });
    expect(mergeWithDefaults({ uiScale: 1 })).toMatchObject({
      uiScale: 1,
      uiScaleVersion: 2,
    });

    // Once uiScaleVersion >= 2, values are preserved as-is without re-migrating
    expect(mergeWithDefaults({ uiScale: 1.3, uiScaleVersion: 2 })).toMatchObject({
      uiScale: 1.3,
      uiScaleVersion: 2,
    });
    expect(mergeWithDefaults({ uiScale: 1.15, uiScaleVersion: 2 })).toMatchObject({
      uiScale: 1.15,
      uiScaleVersion: 2,
    });

    // loadUserSettings persists the migrated v2 settings once
    const store = new Map<string, CacheEntry<unknown>>();
    const memCache: CacheStorage = {
      async get<T>(key: string) {
        return (store.get(key) as CacheEntry<T> | undefined) ?? null;
      },
      async set<T>(key: string, entry: CacheEntry<T>) {
        store.set(key, entry);
      },
      async delete(key: string) {
        store.delete(key);
      },
    };
    await memCache.set('user-settings', {
      fetchedAt: Date.now(),
      data: { uiScale: 1.15, league: 'Standard' },
    });

    const loaded = await loadUserSettings(memCache, { localStorage: null });
    expect(loaded.uiScale).toBe(1);
    expect(loaded.uiScaleVersion).toBe(2);
    expect(loaded.league).toBe('Standard');
    expect(store.get('user-settings')?.data).toMatchObject({
      uiScale: 1,
      uiScaleVersion: 2,
      league: 'Standard',
    });
  });

  it('defaults and sanitizes optimizerConfig without breaking legacy settings', () => {
    const legacy = mergeWithDefaults({ league: 'Standard' });
    expect(legacy.optimizerConfig).toEqual({
      profile: 'light-farm',
      minTradeExalted: 15,
      holdRisingThresholdPct: 5,
      divineTargetPct: 50,
      configVersion: 2,
      reserveOverrides: {},
      ignoredItems: [],
    });

    // Legacy unversioned default holdRisingThresholdPct=15 migrates once to 5
    const migratedOldDefault = mergeWithDefaults({
      optimizerConfig: {
        profile: 'light-farm',
        minTradeExalted: 15,
        holdRisingThresholdPct: 15,
        divineTargetPct: 50,
      },
    });
    expect(migratedOldDefault.optimizerConfig?.holdRisingThresholdPct).toBe(5);
    expect(migratedOldDefault.optimizerConfig?.configVersion).toBe(2);

    const custom = mergeWithDefaults({
      optimizerConfig: {
        profile: 'active-craft',
        minTradeExalted: 25,
        holdRisingThresholdPct: 20,
        divineTargetPct: 60,
        reserveOverrides: {
          "Armourer's Scrap": 40,
          'Divine Orb': 0,
        },
        ignoredItems: ['Iron Rune', 'iron rune', 'Divine Orb'],
      },
    });
    expect(custom.optimizerConfig).toEqual({
      profile: 'active-craft',
      minTradeExalted: 25,
      holdRisingThresholdPct: 20,
      divineTargetPct: 60,
      configVersion: 2,
      reserveOverrides: {
        'armourers scrap': 40,
      },
      ignoredItems: ['iron rune'],
    });
  });
});
