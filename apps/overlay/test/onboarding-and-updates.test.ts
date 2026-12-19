import { describe, expect, it } from 'vitest';
import type { CacheEntry, CacheStorage, HttpRequest, HttpResponse, HttpTransport } from '@poe2-pricecheck/core';
import {
  checkLatestGithubRelease,
  compareSemver,
  extractGithubOwnerRepo,
  extractWindowsInstallerUrl,
  GITHUB_RELEASE_CACHE_KEY,
  GITHUB_RELEASE_TTL_MS,
  isStrictlyNewerVersion,
  normalizeVersionTag,
} from '../src/services/update-checker.js';
import {
  DEFAULT_REMOTE_META_WEIGHTS_URL,
  DEFAULT_USER_SETTINGS,
  migrateLegacyRepoUrl,
  sanitizeUserSettings,
} from '../src/services/user-settings.js';

class MemoryCacheStorage implements CacheStorage {
  private readonly store = new Map<string, CacheEntry<unknown>>();

  async get<T>(key: string): Promise<CacheEntry<T> | null> {
    return (this.store.get(key) as CacheEntry<T> | undefined) ?? null;
  }

  async set<T>(key: string, entry: CacheEntry<T>): Promise<void> {
    this.store.set(key, entry);
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }
}

describe('Onboarding user-settings flag', () => {
  it('defaults hasCompletedOnboarding to false and preserves boolean values on sanitize', () => {
    expect(DEFAULT_USER_SETTINGS.hasCompletedOnboarding).toBe(false);
    expect(sanitizeUserSettings(undefined).hasCompletedOnboarding).toBe(false);
    expect(sanitizeUserSettings({}).hasCompletedOnboarding).toBe(false);
    expect(sanitizeUserSettings({ hasCompletedOnboarding: true }).hasCompletedOnboarding).toBe(true);
    expect(sanitizeUserSettings({ hasCompletedOnboarding: 'yes' }).hasCompletedOnboarding).toBe(false);
  });
});

describe('GitHub release update checker', () => {
  it('extracts owner/repo from raw.githubusercontent.com and github.com URLs with default fallback', () => {
    expect(extractGithubOwnerRepo(DEFAULT_REMOTE_META_WEIGHTS_URL)).toEqual({
      owner: 'kariamoss',
      repo: 'poe2-pricecheck',
    });

    expect(
      extractGithubOwnerRepo('https://github.com/acme/custom-poe2-overlay/raw/main/meta-weights.json'),
    ).toEqual({
      owner: 'acme',
      repo: 'custom-poe2-overlay',
    });

    // Empty or non-GitHub URL falls back cleanly to DEFAULT_REMOTE_META_WEIGHTS_URL
    expect(extractGithubOwnerRepo('')).toEqual({
      owner: 'kariamoss',
      repo: 'poe2-pricecheck',
    });
    expect(extractGithubOwnerRepo('https://example.com/meta-weights.json')).toEqual({
      owner: 'kariamoss',
      repo: 'poe2-pricecheck',
    });
  });

  it('normalizes tags and compares SemVer strictly', () => {
    expect(normalizeVersionTag('v0.3.0')).toBe('0.3.0');
    expect(normalizeVersionTag('V1.2.0')).toBe('1.2.0');

    expect(compareSemver('v0.3.0', '0.2.0')).toBe(1);
    expect(compareSemver('1.0.1', 'v1.0.1')).toBe(0);
    expect(compareSemver('1.0.1', '1.1.0')).toBe(-1);

    expect(isStrictlyNewerVersion('v1.1.0', '1.0.1')).toBe(true);
    expect(isStrictlyNewerVersion('v1.0.1', '1.0.1')).toBe(false);
    expect(isStrictlyNewerVersion('v1.0.0', '1.0.1')).toBe(false);
    expect(isStrictlyNewerVersion('v1.0.1-rc.1', '1.0.1')).toBe(false);
  });

  it('queries GitHub /releases/latest with Accept header, caches for 4h, and fails silently on error', async () => {
    const cache = new MemoryCacheStorage();
    const requests: HttpRequest[] = [];
    let currentTime = 1_000_000;

    expect(GITHUB_RELEASE_TTL_MS).toBe(4 * 60 * 60 * 1000);

    const transport: HttpTransport = {
      async request(req: HttpRequest): Promise<HttpResponse> {
        requests.push(req);
        return {
          status: 200,
          headers: { etag: 'W/"abc-120"' },
          body: JSON.stringify({
            tag_name: 'v1.2.0',
            html_url: 'https://github.com/kariamoss/poe2-pricecheck/releases/tag/v1.2.0',
            draft: false,
            prerelease: false,
            assets: [
              {
                name: 'SHA256SUMS.txt',
                browser_download_url:
                  'https://github.com/kariamoss/poe2-pricecheck/releases/download/v1.2.0/SHA256SUMS.txt',
              },
              {
                name: 'PoE2.Pricecheck_1.2.0_x64-setup.exe',
                browser_download_url:
                  'https://github.com/kariamoss/poe2-pricecheck/releases/download/v1.2.0/PoE2.Pricecheck_1.2.0_x64-setup.exe',
              },
            ],
          }),
        };
      },
    };

    const first = await checkLatestGithubRelease({
      currentVersion: '1.0.1',
      configuredMetaUrl: DEFAULT_REMOTE_META_WEIGHTS_URL,
      transport,
      cache,
      now: () => currentTime,
    });

    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toBe(
      'https://api.github.com/repos/kariamoss/poe2-pricecheck/releases/latest',
    );
    expect(requests[0]?.headers?.['Accept']).toBe('application/vnd.github+json');
    expect(requests[0]?.headers?.['If-None-Match']).toBeUndefined();
    expect(first).toMatchObject({
      currentVersion: '1.0.1',
      latestVersion: '1.2.0',
      tagName: 'v1.2.0',
      htmlUrl: 'https://github.com/kariamoss/poe2-pricecheck/releases/tag/v1.2.0',
      releaseUrl: 'https://github.com/kariamoss/poe2-pricecheck/releases/tag/v1.2.0',
      downloadUrl:
        'https://github.com/kariamoss/poe2-pricecheck/releases/download/v1.2.0/PoE2.Pricecheck_1.2.0_x64-setup.exe',
      hasUpdate: true,
      repo: 'kariamoss/poe2-pricecheck',
    });

    // Cached within 4h -> 0 extra network request
    currentTime += 2 * 60 * 60 * 1000;
    const second = await checkLatestGithubRelease({
      currentVersion: '1.0.1',
      configuredMetaUrl: DEFAULT_REMOTE_META_WEIGHTS_URL,
      transport,
      cache,
      now: () => currentTime,
    });
    expect(requests).toHaveLength(1);
    expect(second?.hasUpdate).toBe(true);
    expect(second?.fromCache).toBe(true);

    // After 4h -> refreshes; if offline / error, returns null silently keeping cache
    currentTime += 3 * 60 * 60 * 1000;
    const failingTransport: HttpTransport = {
      async request(): Promise<HttpResponse> {
        throw new Error('Network unreachable');
      },
    };
    const third = await checkLatestGithubRelease({
      currentVersion: '1.0.1',
      configuredMetaUrl: DEFAULT_REMOTE_META_WEIGHTS_URL,
      transport: failingTransport,
      cache,
      now: () => currentTime,
    });
    expect(third).toBeNull();
    expect(await cache.get(GITHUB_RELEASE_CACHE_KEY)).not.toBeNull();
  });

  it('sends If-None-Match and preserves cached release on HTTP 304 Not Modified', async () => {
    const cache = new MemoryCacheStorage();
    const seenHeaders: Array<Record<string, string> | undefined> = [];
    let currentTime = 2_000_000;

    await cache.set(GITHUB_RELEASE_CACHE_KEY, {
      fetchedAt: currentTime,
      data: {
        repo: 'kariamoss/poe2-pricecheck',
        tagName: 'v1.4.0',
        latestVersion: '1.4.0',
        htmlUrl: 'https://github.com/kariamoss/poe2-pricecheck/releases/tag/v1.4.0',
        releaseUrl: 'https://github.com/kariamoss/poe2-pricecheck/releases/tag/v1.4.0',
        downloadUrl:
          'https://github.com/kariamoss/poe2-pricecheck/releases/download/v1.4.0/PoE2.Pricecheck_1.4.0_x64-setup.exe',
        etag: 'W/"etag-v140"',
      },
    });

    const transport304: HttpTransport = {
      async request(req: HttpRequest): Promise<HttpResponse> {
        seenHeaders.push(req.headers);
        return {
          status: 304,
          headers: { ETag: 'W/"etag-v140-refreshed"' },
          body: '',
        };
      },
    };

    // Bypass fresh cache as startup/manual check does
    currentTime += 60_000;
    const res = await checkLatestGithubRelease({
      currentVersion: '1.3.0',
      configuredMetaUrl: DEFAULT_REMOTE_META_WEIGHTS_URL,
      transport: transport304,
      cache,
      now: () => currentTime,
      bypassTtl: true,
    });

    expect(seenHeaders).toHaveLength(1);
    expect(seenHeaders[0]?.['If-None-Match']).toBe('W/"etag-v140"');
    expect(res).toMatchObject({
      hasUpdate: true,
      latestVersion: '1.4.0',
      downloadUrl:
        'https://github.com/kariamoss/poe2-pricecheck/releases/download/v1.4.0/PoE2.Pricecheck_1.4.0_x64-setup.exe',
      notModified: true,
      checkedAt: currentTime,
    });

    const updatedCache = await cache.get<{ etag?: string }>(GITHUB_RELEASE_CACHE_KEY);
    expect(updatedCache?.fetchedAt).toBe(currentTime);
    expect(updatedCache?.data.etag).toBe('W/"etag-v140-refreshed"');

    // Manual forceRefresh also bypasses TTL
    currentTime += 5_000;
    const resForced = await checkLatestGithubRelease({
      currentVersion: '1.3.0',
      configuredMetaUrl: DEFAULT_REMOTE_META_WEIGHTS_URL,
      transport: transport304,
      cache,
      now: () => currentTime,
      forceRefresh: true,
    });
    expect(seenHeaders).toHaveLength(2);
    expect(seenHeaders[1]?.['If-None-Match']).toBe('W/"etag-v140-refreshed"');
    expect(resForced?.checkedAt).toBe(currentTime);
  });

  it('migrates legacy repo URLs, invalidates mismatched repo cache, extracts installer URL, and persists dismissedUpdateVersion', async () => {
    const legacyUrl =
      'https://raw.githubusercontent.com/kariamoss/poe2-overlay-pricing/meta-data/meta-weights.json';
    expect(migrateLegacyRepoUrl(legacyUrl)).toBe(DEFAULT_REMOTE_META_WEIGHTS_URL);
    expect(extractGithubOwnerRepo(legacyUrl)).toEqual({
      owner: 'kariamoss',
      repo: 'poe2-pricecheck',
    });

    const sanitized = sanitizeUserSettings({
      ...DEFAULT_USER_SETTINGS,
      remoteMetaWeightsUrl: legacyUrl,
      dismissedUpdateVersion: ' 1.4.0 ',
    });
    expect(sanitized.remoteMetaWeightsUrl).toBe(DEFAULT_REMOTE_META_WEIGHTS_URL);
    expect(sanitized.dismissedUpdateVersion).toBe('1.4.0');

    expect(
      extractWindowsInstallerUrl([
        { name: 'portable.exe', browser_download_url: 'https://example.com/portable.exe' },
        {
          name: 'app_1.4.0_x64-setup.exe',
          browser_download_url: 'https://example.com/app_1.4.0_x64-setup.exe',
        },
      ]),
    ).toBe('https://example.com/app_1.4.0_x64-setup.exe');
    expect(
      extractWindowsInstallerUrl([
        { name: 'notes.md', browser_download_url: 'https://example.com/notes.md' },
        { name: 'installer.exe', browser_download_url: 'https://example.com/installer.exe' },
      ]),
    ).toBe('https://example.com/installer.exe');

    // Mismatched legacy repo cache must be invalidated and never send its stale ETag
    const cache = new MemoryCacheStorage();
    const requests: HttpRequest[] = [];
    const nowMs = Date.now();
    await cache.set(GITHUB_RELEASE_CACHE_KEY, {
      fetchedAt: nowMs,
      data: {
        repo: 'kariamoss/poe2-overlay-pricing',
        tagName: 'v1.3.0',
        latestVersion: '1.3.0',
        htmlUrl: 'https://github.com/kariamoss/poe2-pricecheck/releases/tag/v1.3.0',
        etag: 'W/"stale-old-repo"',
      },
    });

    const freshTransport: HttpTransport = {
      async request(req: HttpRequest): Promise<HttpResponse> {
        requests.push(req);
        return {
          status: 200,
          headers: { etag: 'W/"new-v140"' },
          body: JSON.stringify({
            tag_name: 'v1.4.0',
            html_url: 'https://github.com/kariamoss/poe2-pricecheck/releases/tag/v1.4.0',
            draft: false,
            prerelease: false,
            assets: [
              {
                name: 'PoE2.Pricecheck_1.4.0_x64-setup.exe',
                browser_download_url:
                  'https://github.com/kariamoss/poe2-pricecheck/releases/download/v1.4.0/PoE2.Pricecheck_1.4.0_x64-setup.exe',
              },
            ],
          }),
        };
      },
    };

    const res = await checkLatestGithubRelease({
      currentVersion: '1.3.0',
      configuredMetaUrl: legacyUrl,
      transport: freshTransport,
      cache,
      now: () => nowMs + 1000,
    });

    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toBe(
      'https://api.github.com/repos/kariamoss/poe2-pricecheck/releases/latest',
    );
    expect(requests[0]?.headers?.['If-None-Match']).toBeUndefined();
    expect(res?.latestVersion).toBe('1.4.0');
    expect(res?.hasUpdate).toBe(true);
    expect(res?.repo).toBe('kariamoss/poe2-pricecheck');
  });
});
