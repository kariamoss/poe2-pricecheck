import { describe, expect, it } from 'vitest';
import { BUNDLED_META_WEIGHTS } from '../src/services/meta-weights-bundle.js';
import {
  DEFAULT_REMOTE_META_WEIGHTS_URL,
  DEFAULT_USER_SETTINGS,
  parseMetaWeightsJson,
  sanitizeUserSettings,
  validateRemoteMetaWeightsUrl,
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
});
