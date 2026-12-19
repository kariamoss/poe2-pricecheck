import {
  normalizeHeaders,
  type CacheEntry,
  type CacheStorage,
  type HttpTransport,
} from '@poe2-pricecheck/core';
import {
  CURRENT_GITHUB_REPO,
  DEFAULT_REMOTE_META_WEIGHTS_URL,
  LEGACY_GITHUB_REPO,
} from './user-settings.js';

export const GITHUB_RELEASE_CACHE_KEY = 'github-latest-release';
export const GITHUB_RELEASE_TTL_MS = 4 * 60 * 60 * 1000;
export const GITHUB_RELEASE_RESUME_MIN_AGE_MS = 10 * 60 * 1000;

export interface GithubRepoSlug {
  owner: string;
  repo: string;
}

interface CachedReleasePayload {
  repo: string;
  tagName: string;
  latestVersion: string;
  htmlUrl: string;
  releaseUrl?: string;
  downloadUrl?: string;
  etag?: string;
}

export interface ReleaseCheckResult {
  currentVersion: string;
  latestVersion?: string;
  tagName?: string;
  htmlUrl?: string;
  releaseUrl?: string;
  downloadUrl?: string;
  hasUpdate: boolean;
  repo: string;
  checkedAt: number;
  fromCache?: boolean;
  notModified?: boolean;
}

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  pre: string | null;
}

const VALID_SLUG_PART = /^[A-Za-z0-9_.-]+$/;
const RESERVED_GITHUB_PATHS = new Set([
  'about',
  'blog',
  'explore',
  'features',
  'gist',
  'login',
  'marketplace',
  'new',
  'notifications',
  'orgs',
  'search',
  'settings',
  'sponsors',
  'topics',
  'trending',
]);

function tryExtractSlugFromUrl(rawUrl: string | undefined): GithubRepoSlug | null {
  if (!rawUrl || !rawUrl.trim()) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const segments = parsed.pathname
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  if (host === 'raw.githubusercontent.com' || host === 'cdn.jsdelivr.net') {
    const startIdx = host === 'cdn.jsdelivr.net' && segments[0] === 'gh' ? 1 : 0;
    const owner = segments[startIdx];
    const repoRaw = segments[startIdx + 1]?.split('@')[0];
    if (
      owner &&
      repoRaw &&
      VALID_SLUG_PART.test(owner) &&
      VALID_SLUG_PART.test(repoRaw)
    ) {
      return { owner, repo: repoRaw.replace(/\.git$/i, '') };
    }
    return null;
  }

  if (host === 'github.com' || host === 'www.github.com') {
    const owner = segments[0];
    const repoRaw = segments[1];
    if (
      owner &&
      repoRaw &&
      !RESERVED_GITHUB_PATHS.has(owner.toLowerCase()) &&
      VALID_SLUG_PART.test(owner) &&
      VALID_SLUG_PART.test(repoRaw)
    ) {
      return { owner, repo: repoRaw.replace(/\.git$/i, '') };
    }
    return null;
  }

  return null;
}

function normalizeLegacyRepoSlug(slug: GithubRepoSlug): GithubRepoSlug {
  const full = `${slug.owner}/${slug.repo}`.toLowerCase();
  if (full === LEGACY_GITHUB_REPO.toLowerCase()) {
    const [owner, repo] = CURRENT_GITHUB_REPO.split('/');
    if (owner && repo) {
      return { owner, repo };
    }
  }
  return slug;
}

/**
 * Extract `{ owner, repo }` from the configured remote `meta-weights.json` URL,
 * automatically migrating the legacy renamed repo (`kariamoss/poe2-overlay-pricing`)
 * and falling back to `DEFAULT_REMOTE_META_WEIGHTS_URL`.
 */
export function extractGithubOwnerRepo(
  configuredUrl?: string,
  fallbackUrl = DEFAULT_REMOTE_META_WEIGHTS_URL,
): GithubRepoSlug | null {
  const raw = tryExtractSlugFromUrl(configuredUrl) ?? tryExtractSlugFromUrl(fallbackUrl);
  return raw ? normalizeLegacyRepoSlug(raw) : null;
}

/**
 * Strip leading `v`/`V` prefix from a release tag (e.g. `v0.3.0` -> `0.3.0`).
 */
export function normalizeVersionTag(raw: string): string {
  return raw.trim().replace(/^v/i, '');
}

export function parseSemver(raw: string): ParsedSemver | null {
  const cleaned = normalizeVersionTag(raw);
  const match = cleaned.match(
    /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/,
  );
  if (!match) {
    return null;
  }
  const major = Number.parseInt(match[1]!, 10);
  const minor = Number.parseInt(match[2]!, 10);
  const patch = Number.parseInt(match[3]!, 10);
  if (!Number.isFinite(major) || !Number.isFinite(minor) || !Number.isFinite(patch)) {
    return null;
  }
  return {
    major,
    minor,
    patch,
    pre: match[4] ?? null,
  };
}

function comparePreRelease(a: string | null, b: string | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;

  const partsA = a.split('.');
  const partsB = b.split('.');
  const len = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < len; i++) {
    const pa = partsA[i];
    const pb = partsB[i];
    if (pa === undefined) return -1;
    if (pb === undefined) return 1;

    const numA = /^\d+$/.test(pa) ? Number.parseInt(pa, 10) : null;
    const numB = /^\d+$/.test(pb) ? Number.parseInt(pb, 10) : null;
    if (numA !== null && numB !== null) {
      if (numA !== numB) return numA > numB ? 1 : -1;
    } else if (numA !== null) {
      return -1;
    } else if (numB !== null) {
      return 1;
    } else if (pa !== pb) {
      return pa > pb ? 1 : -1;
    }
  }
  return 0;
}

/**
 * Compare two SemVer versions (`1` if `a > b`, `-1` if `a < b`, `0` if equal).
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) {
    return 0;
  }
  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;
  return comparePreRelease(pa.pre, pb.pre);
}

export function isStrictlyNewerVersion(candidateTag: string, currentVersion: string): boolean {
  const cand = parseSemver(candidateTag);
  const cur = parseSemver(currentVersion);
  if (!cand || !cur) {
    return false;
  }
  return compareSemver(candidateTag, currentVersion) > 0;
}

function isSafeHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') {
    return false;
  }
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Extract the direct Windows installer download URL from GitHub release `assets[]`.
 * Prefers assets ending with `-setup.exe`, then falls back to any `.exe` asset.
 */
export function extractWindowsInstallerUrl(assets: unknown): string | undefined {
  if (!Array.isArray(assets)) {
    return undefined;
  }
  let fallbackExe: string | undefined;
  for (const asset of assets) {
    if (!asset || typeof asset !== 'object') {
      continue;
    }
    const obj = asset as Record<string, unknown>;
    const name = typeof obj['name'] === 'string' ? obj['name'].trim().toLowerCase() : '';
    const url = isSafeHttpUrl(obj['browser_download_url'])
      ? obj['browser_download_url'].trim()
      : '';
    if (!name || !url) {
      continue;
    }
    if (name.endsWith('-setup.exe')) {
      return url;
    }
    if (!fallbackExe && name.endsWith('.exe')) {
      fallbackExe = url;
    }
  }
  return fallbackExe;
}

export interface CheckLatestReleaseOptions {
  currentVersion: string;
  configuredMetaUrl?: string;
  transport: HttpTransport;
  cache: CacheStorage;
  now?: () => number;
  /** Force a conditional network check bypassing the TTL cache. */
  forceRefresh?: boolean;
  /** Bypass the TTL cache (e.g. startup or resume check) while still sending `If-None-Match`. */
  bypassTtl?: boolean;
  /** Override silent cache TTL in milliseconds (defaults to 4 h). */
  ttlMs?: number;
}

/**
 * Check GitHub Releases (`/releases/latest`) silently with ETag conditional requests
 * (`If-None-Match` / HTTP 304) and a 4 h in-session local cache.
 * Never throws on network errors or non-2xx responses.
 */
export async function checkLatestGithubRelease(
  options: CheckLatestReleaseOptions,
): Promise<ReleaseCheckResult | null> {
  const now = options.now ?? (() => Date.now());
  const currentVersion = normalizeVersionTag(options.currentVersion);
  const slug = extractGithubOwnerRepo(options.configuredMetaUrl);
  if (!slug) {
    return null;
  }
  const repoKey = `${slug.owner}/${slug.repo}`;
  const skipCache = Boolean(options.forceRefresh || options.bypassTtl);
  const ttlMs = options.ttlMs ?? GITHUB_RELEASE_TTL_MS;

  const buildResult = (
    cached: CachedReleasePayload,
    checkedAt: number,
    flags?: { fromCache?: boolean; notModified?: boolean },
  ): ReleaseCheckResult => {
    const hasUpdate = isStrictlyNewerVersion(cached.tagName, currentVersion);
    const releaseUrl = isSafeHttpUrl(cached.releaseUrl)
      ? cached.releaseUrl
      : cached.htmlUrl;
    return {
      currentVersion,
      latestVersion: cached.latestVersion,
      tagName: cached.tagName,
      htmlUrl: releaseUrl,
      releaseUrl,
      ...(cached.downloadUrl && isSafeHttpUrl(cached.downloadUrl)
        ? { downloadUrl: cached.downloadUrl }
        : {}),
      hasUpdate,
      repo: cached.repo,
      checkedAt,
      ...(flags?.fromCache ? { fromCache: true } : {}),
      ...(flags?.notModified ? { notModified: true } : {}),
    };
  };

  let validCache: CacheEntry<CachedReleasePayload> | null = null;
  try {
    const entry = await options.cache.get<CachedReleasePayload>(GITHUB_RELEASE_CACHE_KEY);
    if (
      entry?.data &&
      entry.data.repo.toLowerCase() === repoKey.toLowerCase() &&
      isSafeHttpUrl(entry.data.releaseUrl ?? entry.data.htmlUrl)
    ) {
      validCache = entry;
      if (!skipCache && now() - entry.fetchedAt < ttlMs) {
        return buildResult(entry.data, entry.fetchedAt, { fromCache: true });
      }
    }
  } catch {
    // Ignore corrupted release cache and proceed to silent refresh
  }

  try {
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(slug.owner)}/${encodeURIComponent(slug.repo)}/releases/latest`;
    const reqHeaders: Record<string, string> = {
      Accept: 'application/vnd.github+json',
    };
    if (validCache?.data.etag && validCache.data.etag.trim().length > 0) {
      reqHeaders['If-None-Match'] = validCache.data.etag.trim();
    }

    const response = await options.transport.request({
      method: 'GET',
      url: apiUrl,
      headers: reqHeaders,
      timeoutMs: 8_000,
    });

    if (response.status === 304) {
      if (!validCache) {
        return null;
      }
      const checkedAt = now();
      const respEtag = normalizeHeaders(response.headers)['etag']?.trim();
      const updatedPayload: CachedReleasePayload = {
        ...validCache.data,
        repo: repoKey,
        ...(respEtag ? { etag: respEtag } : {}),
      };
      await options.cache.set<CachedReleasePayload>(GITHUB_RELEASE_CACHE_KEY, {
        data: updatedPayload,
        fetchedAt: checkedAt,
      });
      return buildResult(updatedPayload, checkedAt, { notModified: true });
    }

    if (response.status < 200 || response.status >= 300) {
      return null;
    }

    const parsed: unknown = JSON.parse(response.body);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const obj = parsed as Record<string, unknown>;
    if (obj['draft'] === true || obj['prerelease'] === true) {
      return null;
    }

    const rawTag = typeof obj['tag_name'] === 'string' ? obj['tag_name'].trim() : '';
    const releaseUrl = isSafeHttpUrl(obj['html_url']) ? obj['html_url'].trim() : '';
    const latestVersion = normalizeVersionTag(rawTag);
    if (!rawTag || !releaseUrl || !parseSemver(latestVersion)) {
      return null;
    }

    const downloadUrl = extractWindowsInstallerUrl(obj['assets']);
    const etag = normalizeHeaders(response.headers)['etag']?.trim();

    const payload: CachedReleasePayload = {
      repo: repoKey,
      tagName: rawTag,
      latestVersion,
      htmlUrl: releaseUrl,
      releaseUrl,
      ...(downloadUrl ? { downloadUrl } : {}),
      ...(etag ? { etag } : {}),
    };
    const fetchedAt = now();
    await options.cache.set<CachedReleasePayload>(GITHUB_RELEASE_CACHE_KEY, {
      data: payload,
      fetchedAt,
    });

    return buildResult(payload, fetchedAt);
  } catch {
    return null;
  }
}
