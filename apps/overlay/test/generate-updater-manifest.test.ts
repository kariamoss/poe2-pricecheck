import { describe, expect, it } from 'vitest';
import {
  buildReleaseAssetUrl,
  buildUpdaterManifest,
  normalizeGithubReleaseAssetName,
  normalizeManifestVersion,
  validateUpdaterManifest,
} from '../../../scripts/generate-updater-manifest.js';

describe('generate-updater-manifest', () => {
  it('normalizes version tags and GitHub Release asset filenames', () => {
    expect(normalizeManifestVersion('v1.6.1')).toBe('1.6.1');
    expect(normalizeManifestVersion('1.7.0-beta.1')).toBe('1.7.0-beta.1');
    expect(() => normalizeManifestVersion('not-a-version')).toThrow();

    expect(normalizeGithubReleaseAssetName('PoE2 Pricecheck_1.6.1_x64-setup.exe')).toBe(
      'PoE2.Pricecheck_1.6.1_x64-setup.exe',
    );
    expect(
      buildReleaseAssetUrl(
        'kariamoss/poe2-pricecheck',
        'v1.6.1',
        'PoE2 Pricecheck_1.6.1_x64-setup.exe',
      ),
    ).toBe(
      'https://github.com/kariamoss/poe2-pricecheck/releases/download/v1.6.1/PoE2.Pricecheck_1.6.1_x64-setup.exe',
    );
  });

  it('builds and validates a Tauri v2 updater latest.json manifest', () => {
    const manifest = buildUpdaterManifest({
      tag: 'v1.7.0',
      signature: 'dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXkK\n',
      installerFileName: 'PoE2 Pricecheck_1.7.0_x64-setup.exe',
      repo: 'kariamoss/poe2-pricecheck',
      notes: '### Nouveautés\n- Mise à jour en 1 clic',
      pubDate: '2026-12-22T18:00:00.000Z',
    });

    expect(manifest).toEqual({
      version: '1.7.0',
      notes: '### Nouveautés\n- Mise à jour en 1 clic',
      pub_date: '2026-12-22T18:00:00.000Z',
      platforms: {
        'windows-x86_64': {
          signature: 'dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXkK',
          url: 'https://github.com/kariamoss/poe2-pricecheck/releases/download/v1.7.0/PoE2.Pricecheck_1.7.0_x64-setup.exe',
        },
      },
    });

    expect(validateUpdaterManifest(manifest)).toEqual({
      ok: true,
      manifest,
    });
  });

  it('rejects empty signatures and invalid manifests', () => {
    expect(() =>
      buildUpdaterManifest({
        tag: 'v1.7.0',
        signature: '   ',
        installerFileName: 'PoE2.Pricecheck_1.7.0_x64-setup.exe',
        repo: 'kariamoss/poe2-pricecheck',
      }),
    ).toThrow(/signature/i);

    expect(
      validateUpdaterManifest({
        version: '1.7.0',
        notes: '',
        pub_date: '2026-12-22T18:00:00.000Z',
        platforms: {},
      }).ok,
    ).toBe(false);

    expect(
      validateUpdaterManifest({
        version: '1.7.0',
        notes: '',
        pub_date: 'invalid-date',
        platforms: {
          'windows-x86_64': {
            signature: 'sig',
            url: 'https://example.com/setup.exe',
          },
        },
      }).ok,
    ).toBe(false);
  });
});
