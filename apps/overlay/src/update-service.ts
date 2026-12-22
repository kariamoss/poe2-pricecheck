import {
  extractGithubOwnerRepo,
  isStrictlyNewerVersion,
  normalizeVersionTag,
  type ReleaseCheckResult,
} from './services/update-checker.js';

export const STARTUP_UPDATE_CHECK_DELAY_MS = 8_000;
export const PERIODIC_UPDATE_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_GITHUB_RELEASES_URL =
  'https://github.com/kariamoss/poe2-pricecheck/releases/latest';

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'up_to_date'
  | 'available'
  | 'downloading'
  | 'installing'
  | 'error';

export interface UpdateState {
  status: UpdateStatus;
  currentVersion: string;
  latestVersion?: string;
  releaseNotes?: string;
  releaseUrl?: string;
  downloadUrl?: string;
  /** True when the native Tauri updater can download and install in-place. */
  canInstallInApp: boolean;
  /** True when the check fell back to the public GitHub Releases API. */
  usedFallback: boolean;
  /** Download progress percentage (`0..100`). */
  progressPct: number;
  downloadedBytes: number;
  totalBytes: number;
  errorMessage?: string;
  checkedAt?: number;
}

export interface UpdateDownloadEvent {
  event: 'Started' | 'Progress' | 'Finished';
  data?: {
    contentLength?: number;
    chunkLength?: number;
  };
}

export interface TauriUpdateHandle {
  version: string;
  body?: string;
  downloadAndInstall(onEvent?: (event: UpdateDownloadEvent) => void): Promise<void>;
  close?(): Promise<void>;
}

export interface UpdateServiceOptions {
  currentVersion: string;
  configuredMetaUrl?: () => string | undefined;
  /** Optional custom updater check function (defaults to `@tauri-apps/plugin-updater`). */
  checkUpdater?: () => Promise<TauriUpdateHandle | null>;
  /** Optional custom relaunch function (defaults to `@tauri-apps/plugin-process`). */
  relaunch?: () => Promise<void>;
  /** Optional fallback check against GitHub Releases when Tauri updater is unavailable. */
  fallbackCheck?: (
    currentVersion: string,
    options?: { forceRefresh?: boolean; bypassTtl?: boolean },
  ) => Promise<ReleaseCheckResult | null>;
  /** Optional hook awaited right before calling `relaunch()` (e.g. flush pending settings). */
  onBeforeRelaunch?: () => Promise<void>;
  /** Optional check to detect whether we run inside Tauri runtime. */
  isTauriRuntime?: () => boolean;
  defaultReleasesUrl?: string;
  startupDelayMs?: number;
  periodicIntervalMs?: number;
  now?: () => number;
}

function defaultHasTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    '__TAURI_INTERNALS__' in (window as unknown as Record<string, unknown>)
  );
}

/**
 * Strip characters absent from Fontin / system emojis and simplify markdown
 * so release notes display cleanly inside the PoE2-styled Settings drawer.
 */
export function summarizeReleaseNotes(
  rawBody: string | undefined,
  maxLines = 4,
  maxChars = 280,
): string | undefined {
  if (!rawBody || !rawBody.trim()) {
    return undefined;
  }

  const lines: string[] = [];
  for (const rawLine of rawBody.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line || line === '---' || line.startsWith('```')) {
      continue;
    }
    if (/^###?\s*(Empreinte|SHA-256|Full Changelog)/i.test(line)) {
      break;
    }
    if (/^[0-9a-f]{64}\s+/i.test(line)) {
      continue;
    }
    // Simplify markdown headers, emphasis, inline code and links
    line = line
      .replace(/^#{1,6}\s+/, '')
      .replace(/^[-*]\s+/, '- ')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      // Remove pictographic / emoji / dingbat ranges not supported by Fontin
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!line) {
      continue;
    }
    lines.push(line);
    if (lines.length >= maxLines) {
      break;
    }
  }

  if (lines.length === 0) {
    return undefined;
  }
  const joined = lines.join('\n');
  if (joined.length <= maxChars) {
    return joined;
  }
  return `${joined.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

export function computeProgressPct(downloadedBytes: number, totalBytes: number): number {
  if (!Number.isFinite(downloadedBytes) || !Number.isFinite(totalBytes) || totalBytes <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)));
}

export function formatMegabytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0.0';
  }
  return (bytes / (1024 * 1024)).toFixed(1);
}

export function formatDownloadProgressLabel(
  downloadedBytes: number,
  totalBytes: number,
  progressPct: number,
  locale: 'en' | 'fr' = 'en',
): string {
  const isFr = locale === 'fr';
  const word = isFr ? 'Téléchargement' : 'Downloading';
  const unit = isFr ? 'Mo' : 'MB';
  const dlMb = formatMegabytes(downloadedBytes);
  if (totalBytes > 0) {
    const totMb = formatMegabytes(totalBytes);
    return `${word}... ${progressPct}% · ${dlMb} / ${totMb} ${unit}`;
  }
  if (downloadedBytes > 0) {
    return `${word}... ${dlMb} ${unit}`;
  }
  return `${word}...`;
}

function buildReleaseTagUrl(version: string, configuredMetaUrl?: string): string {
  const slug = extractGithubOwnerRepo(configuredMetaUrl);
  const cleanTag = `v${normalizeVersionTag(version)}`;
  if (slug) {
    return `https://github.com/${encodeURIComponent(slug.owner)}/${encodeURIComponent(slug.repo)}/releases/tag/${encodeURIComponent(cleanTag)}`;
  }
  return DEFAULT_GITHUB_RELEASES_URL;
}

function formatUpdaterErrorMessage(err: unknown, locale: 'en' | 'fr' = 'en'): string {
  const isFr = locale === 'fr';
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const trimmed = raw.trim();
  if (!trimmed) {
    return isFr
      ? 'Impossible de vérifier ou installer la mise à jour.'
      : 'Unable to check or install update.';
  }
  if (/pubkey|signature|public key|base64/i.test(trimmed)) {
    return isFr
      ? 'Vérification de signature indisponible sur cette build.'
      : 'Signature check unavailable on this build.';
  }
  if (trimmed.length > 140) {
    return `${trimmed.slice(0, 139).trimEnd()}…`;
  }
  return trimmed;
}

async function defaultCheckUpdater(): Promise<TauriUpdateHandle | null> {
  const { check } = await import('@tauri-apps/plugin-updater');
  const update = await check();
  if (!update) {
    return null;
  }
  return {
    version: update.version,
    ...(update.body !== undefined ? { body: update.body } : {}),
    downloadAndInstall: async (onEvent) => {
      await update.downloadAndInstall((evt) => {
        if (!onEvent) return;
        if (evt.event === 'Started') {
          onEvent({
            event: 'Started',
            ...(evt.data?.contentLength !== undefined
              ? { data: { contentLength: evt.data.contentLength } }
              : {}),
          });
        } else if (evt.event === 'Progress') {
          onEvent({
            event: 'Progress',
            data: { chunkLength: evt.data.chunkLength },
          });
        } else {
          onEvent({ event: 'Finished' });
        }
      });
    },
    close: async () => {
      await update.close();
    },
  };
}

async function defaultRelaunch(): Promise<void> {
  const { relaunch } = await import('@tauri-apps/plugin-process');
  await relaunch();
}

export class UpdateService {
  private currentVersion: string;
  private readonly configuredMetaUrl: (() => string | undefined) | undefined;
  private readonly checkUpdaterFn: (() => Promise<TauriUpdateHandle | null>) | undefined;
  private readonly relaunchFn: () => Promise<void>;
  private readonly fallbackCheckFn: UpdateServiceOptions['fallbackCheck'];
  private readonly onBeforeRelaunchFn: (() => Promise<void>) | undefined;
  private readonly isTauriRuntimeFn: () => boolean;
  private readonly defaultReleasesUrl: string;
  private readonly startupDelayMs: number;
  private readonly periodicIntervalMs: number;
  private readonly now: () => number;

  private locale: 'en' | 'fr' = 'en';
  private state: UpdateState;
  private pendingHandle: TauriUpdateHandle | null = null;
  private readonly listeners = new Set<(state: UpdateState) => void>();
  private startupTimer: ReturnType<typeof setTimeout> | null = null;
  private periodicTimer: ReturnType<typeof setInterval> | null = null;
  private schedulerStarted = false;

  constructor(options: UpdateServiceOptions) {
    this.currentVersion = normalizeVersionTag(options.currentVersion);
    this.configuredMetaUrl = options.configuredMetaUrl;
    this.checkUpdaterFn = options.checkUpdater;
    this.relaunchFn = options.relaunch ?? defaultRelaunch;
    this.fallbackCheckFn = options.fallbackCheck;
    this.onBeforeRelaunchFn = options.onBeforeRelaunch;
    this.isTauriRuntimeFn = options.isTauriRuntime ?? defaultHasTauriRuntime;
    this.defaultReleasesUrl = options.defaultReleasesUrl ?? DEFAULT_GITHUB_RELEASES_URL;
    this.startupDelayMs = options.startupDelayMs ?? STARTUP_UPDATE_CHECK_DELAY_MS;
    this.periodicIntervalMs = options.periodicIntervalMs ?? PERIODIC_UPDATE_CHECK_INTERVAL_MS;
    this.now = options.now ?? (() => Date.now());

    this.state = {
      status: 'idle',
      currentVersion: this.currentVersion,
      canInstallInApp: false,
      usedFallback: false,
      progressPct: 0,
      downloadedBytes: 0,
      totalBytes: 0,
    };
  }

  setLocale(locale: 'en' | 'fr'): void {
    this.locale = locale;
  }

  getState(): UpdateState {
    return { ...this.state };
  }

  subscribe(listener: (state: UpdateState) => void): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  setCurrentVersion(version: string): void {
    const clean = normalizeVersionTag(version);
    if (!clean || clean === this.currentVersion) {
      return;
    }
    this.currentVersion = clean;
    this.setState({
      ...this.state,
      currentVersion: clean,
    });
  }

  /**
   * Schedule a silent check ~8 s after startup and repeat every 24 h.
   * Never downloads or restarts automatically.
   */
  startBackgroundScheduler(): void {
    if (this.schedulerStarted) {
      return;
    }
    this.schedulerStarted = true;
    this.startupTimer = setTimeout(() => {
      this.startupTimer = null;
      void this.checkForUpdates({ manual: false });
    }, this.startupDelayMs);
    this.periodicTimer = setInterval(() => {
      void this.checkForUpdates({ manual: false });
    }, this.periodicIntervalMs);
  }

  stopBackgroundScheduler(): void {
    if (this.startupTimer !== null) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    if (this.periodicTimer !== null) {
      clearInterval(this.periodicTimer);
      this.periodicTimer = null;
    }
    this.schedulerStarted = false;
  }

  /**
   * Check for updates using Tauri's signed updater first, falling back gracefully
   * to the public GitHub Releases checker when unavailable (e.g. dev/portable build).
   */
  async checkForUpdates(options?: {
    manual?: boolean;
    forceRefresh?: boolean;
  }): Promise<UpdateState> {
    if (
      this.state.status === 'checking' ||
      this.state.status === 'downloading' ||
      this.state.status === 'installing'
    ) {
      return this.getState();
    }

    const manual = Boolean(options?.manual);
    const forceRefresh = Boolean(options?.forceRefresh || manual);
    const previousState = this.state;

    this.setState({
      status: 'checking',
      currentVersion: this.currentVersion,
      ...(previousState.latestVersion !== undefined
        ? { latestVersion: previousState.latestVersion }
        : {}),
      ...(previousState.releaseNotes !== undefined
        ? { releaseNotes: previousState.releaseNotes }
        : {}),
      ...(previousState.releaseUrl !== undefined ? { releaseUrl: previousState.releaseUrl } : {}),
      ...(previousState.downloadUrl !== undefined
        ? { downloadUrl: previousState.downloadUrl }
        : {}),
      canInstallInApp: previousState.canInstallInApp,
      usedFallback: previousState.usedFallback,
      progressPct: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      ...(previousState.checkedAt !== undefined ? { checkedAt: previousState.checkedAt } : {}),
    });

    const canTryTauriUpdater = Boolean(this.checkUpdaterFn) || this.isTauriRuntimeFn();
    let tauriUpdaterError: unknown = null;

    if (canTryTauriUpdater) {
      try {
        const checker = this.checkUpdaterFn ?? defaultCheckUpdater;
        const handle = await checker();
        const checkedAt = this.now();

        if (handle && isStrictlyNewerVersion(handle.version, this.currentVersion)) {
          await this.replacePendingHandle(handle);
          const cleanVersion = normalizeVersionTag(handle.version);
          const notes = summarizeReleaseNotes(handle.body);
          const releaseUrl = buildReleaseTagUrl(cleanVersion, this.configuredMetaUrl?.());
          const nextState: UpdateState = {
            status: 'available',
            currentVersion: this.currentVersion,
            latestVersion: cleanVersion,
            releaseUrl,
            ...(notes ? { releaseNotes: notes } : {}),
            ...(previousState.downloadUrl && previousState.latestVersion === cleanVersion
              ? { downloadUrl: previousState.downloadUrl }
              : {}),
            canInstallInApp: true,
            usedFallback: false,
            progressPct: 0,
            downloadedBytes: 0,
            totalBytes: 0,
            checkedAt,
          };
          this.setState(nextState);
          return this.getState();
        }

        if (handle) {
          await this.safeCloseHandle(handle);
        }
        await this.replacePendingHandle(null);
        this.setState({
          status: 'up_to_date',
          currentVersion: this.currentVersion,
          canInstallInApp: false,
          usedFallback: false,
          progressPct: 0,
          downloadedBytes: 0,
          totalBytes: 0,
          checkedAt,
        });
        return this.getState();
      } catch (err) {
        tauriUpdaterError = err;
        await this.replacePendingHandle(null);
      }
    }

    // Graceful fallback to GitHub Releases checker (e.g. placeholder pubkey in dev or portable build)
    if (this.fallbackCheckFn) {
      try {
        const fallback = await this.fallbackCheckFn(this.currentVersion, {
          forceRefresh,
          bypassTtl: !forceRefresh,
        });
        if (fallback) {
          const checkedAt = fallback.checkedAt || this.now();
          if (fallback.hasUpdate && fallback.latestVersion) {
            const cleanVersion = normalizeVersionTag(fallback.latestVersion);
            const releaseUrl =
              fallback.releaseUrl ??
              fallback.htmlUrl ??
              buildReleaseTagUrl(cleanVersion, this.configuredMetaUrl?.());
            this.setState({
              status: 'available',
              currentVersion: this.currentVersion,
              latestVersion: cleanVersion,
              releaseUrl,
              ...(fallback.downloadUrl ? { downloadUrl: fallback.downloadUrl } : {}),
              canInstallInApp: false,
              usedFallback: true,
              progressPct: 0,
              downloadedBytes: 0,
              totalBytes: 0,
              checkedAt,
            });
            return this.getState();
          }

          this.setState({
            status: 'up_to_date',
            currentVersion: this.currentVersion,
            canInstallInApp: false,
            usedFallback: true,
            progressPct: 0,
            downloadedBytes: 0,
            totalBytes: 0,
            checkedAt,
          });
          return this.getState();
        }
      } catch {
        // Ignore fallback error and handle below according to manual vs silent mode
      }
    }

    if (manual) {
      const errorMessage = tauriUpdaterError
        ? formatUpdaterErrorMessage(tauriUpdaterError, this.locale)
        : this.locale === 'fr'
          ? 'Vérification impossible pour le moment.'
          : 'Unable to check for updates right now.';
      this.setState({
        status: 'error',
        currentVersion: this.currentVersion,
        releaseUrl: previousState.releaseUrl ?? this.defaultReleasesUrl,
        ...(previousState.latestVersion !== undefined
          ? { latestVersion: previousState.latestVersion }
          : {}),
        ...(previousState.downloadUrl !== undefined
          ? { downloadUrl: previousState.downloadUrl }
          : {}),
        canInstallInApp: false,
        usedFallback: true,
        progressPct: 0,
        downloadedBytes: 0,
        totalBytes: 0,
        errorMessage,
        checkedAt: this.now(),
      });
      return this.getState();
    }

    // Silent background check: keep existing available update if any, otherwise stay idle
    if (previousState.status === 'available') {
      this.setState({ ...previousState });
    } else {
      this.setState({
        status: 'idle',
        currentVersion: this.currentVersion,
        canInstallInApp: false,
        usedFallback: false,
        progressPct: 0,
        downloadedBytes: 0,
        totalBytes: 0,
      });
    }
    return this.getState();
  }

  /**
   * Explicitly triggered by the user: downloads the signed update, installs it
   * in passive mode, flushes pending settings, and relaunches the overlay.
   */
  async installAndRelaunch(): Promise<boolean> {
    const handle = this.pendingHandle;
    if (
      !handle ||
      this.state.status === 'downloading' ||
      this.state.status === 'installing'
    ) {
      return false;
    }

    const baseMeta = {
      currentVersion: this.currentVersion,
      ...(this.state.latestVersion !== undefined
        ? { latestVersion: this.state.latestVersion }
        : {}),
      ...(this.state.releaseNotes !== undefined
        ? { releaseNotes: this.state.releaseNotes }
        : {}),
      releaseUrl:
        this.state.releaseUrl ??
        buildReleaseTagUrl(handle.version, this.configuredMetaUrl?.()),
      ...(this.state.downloadUrl !== undefined
        ? { downloadUrl: this.state.downloadUrl }
        : {}),
      ...(this.state.checkedAt !== undefined ? { checkedAt: this.state.checkedAt } : {}),
    };

    let downloadedBytes = 0;
    let totalBytes = 0;

    this.setState({
      ...baseMeta,
      status: 'downloading',
      canInstallInApp: true,
      usedFallback: false,
      progressPct: 0,
      downloadedBytes: 0,
      totalBytes: 0,
    });

    try {
      await handle.downloadAndInstall((event) => {
        if (event.event === 'Started') {
          totalBytes = Math.max(0, event.data?.contentLength ?? 0);
          downloadedBytes = 0;
          this.setState({
            ...baseMeta,
            status: 'downloading',
            canInstallInApp: true,
            usedFallback: false,
            progressPct: 0,
            downloadedBytes,
            totalBytes,
          });
        } else if (event.event === 'Progress') {
          downloadedBytes += Math.max(0, event.data?.chunkLength ?? 0);
          const progressPct = computeProgressPct(downloadedBytes, totalBytes);
          this.setState({
            ...baseMeta,
            status: 'downloading',
            canInstallInApp: true,
            usedFallback: false,
            progressPct,
            downloadedBytes,
            totalBytes,
          });
        } else if (event.event === 'Finished') {
          this.setState({
            ...baseMeta,
            status: 'installing',
            canInstallInApp: true,
            usedFallback: false,
            progressPct: 100,
            downloadedBytes: totalBytes > 0 ? totalBytes : downloadedBytes,
            totalBytes,
          });
        }
      });

      this.setState({
        ...baseMeta,
        status: 'installing',
        canInstallInApp: true,
        usedFallback: false,
        progressPct: 100,
        downloadedBytes: totalBytes > 0 ? totalBytes : downloadedBytes,
        totalBytes,
      });

      if (this.onBeforeRelaunchFn) {
        try {
          await this.onBeforeRelaunchFn();
        } catch {
          // Never block relaunch after the installer has finished replacing the binary
        }
      }

      await this.relaunchFn();
      return true;
    } catch (err) {
      this.setState({
        ...baseMeta,
        status: 'error',
        canInstallInApp: true,
        usedFallback: false,
        progressPct: computeProgressPct(downloadedBytes, totalBytes),
        downloadedBytes,
        totalBytes,
        errorMessage: formatUpdaterErrorMessage(err, this.locale),
      });
      return false;
    }
  }

  dispose(): void {
    this.stopBackgroundScheduler();
    const handle = this.pendingHandle;
    this.pendingHandle = null;
    if (handle) {
      void this.safeCloseHandle(handle);
    }
    this.listeners.clear();
  }

  private setState(next: UpdateState): void {
    this.state = next;
    const snapshot = this.getState();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  private async replacePendingHandle(next: TauriUpdateHandle | null): Promise<void> {
    const prev = this.pendingHandle;
    this.pendingHandle = next;
    if (prev && prev !== next) {
      await this.safeCloseHandle(prev);
    }
  }

  private async safeCloseHandle(handle: TauriUpdateHandle): Promise<void> {
    if (!handle.close) {
      return;
    }
    try {
      await handle.close();
    } catch {
      // Ignore cleanup errors on updater handles
    }
  }
}
