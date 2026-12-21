import { spawn, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { copyFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sanitizePoeSessId } from '@poe2-pricecheck/core';

export type PublishTier = 'stratified' | 'standard' | 'premium';
export type PoeSessIdSource = 'env' | 'overlay' | 'guest-only' | 'none';

export const DEFAULT_INTERVAL_HOURS = 84;
export const DEFAULT_SAMPLE_SIZE = 80;
export const DEFAULT_GUEST_SAMPLE_SIZE = 60;
export const DEFAULT_TIER: PublishTier = 'stratified';
export const DEFAULT_HIGH_MAX = 50;
export const DEFAULT_MERGE_LATEST = 2;
export const DEFAULT_MIN_SLOTS = 15;
export const DEFAULT_MAX_WAIT_SEC = 630;
export const DEFAULT_RESUME_MAX_AGE_MS = 12 * 3_600_000;
export const DEFAULT_EXPECTED_SLOTS = 23;
export const DEFAULT_LOCK_STALE_MS = 4 * 3_600_000;
export const DEFAULT_LOG_RETENTION = 10;
export const DEFAULT_SNAPSHOT_RETENTION_DAYS = 30;
export const OVERLAY_APP_IDENTIFIER = 'com.poe2pricecheck.overlay';
export const OVERLAY_USER_SETTINGS_FILENAME = 'user-settings.json';

export interface MetaPublishOptions {
  force: boolean;
  dryRun: boolean;
  guestOnly: boolean;
  intervalHours: number;
  sampleSize: number;
  explicitSampleSize: boolean;
  guestFetchCap?: number;
  tier: PublishTier;
  highMax: number;
  mergeLatest: number;
  minSlots: number;
  league?: string;
  cacheDir: string;
}

export interface ResolvedPoeSessId {
  value?: string;
  source: PoeSessIdSource;
}

export interface IncompleteSnapshotInfo {
  filename: string;
  league: string;
  collectedAt: string;
  completedSlots: number;
}

export interface MetaPublishState {
  lastSuccessAt: string;
  league: string;
  merged: boolean;
  slotsCount: number;
  lastLogFile?: string;
}

export interface MetaPublishLockData {
  pid: number;
  startedAt: string;
}

export interface IntervalCheckResult {
  skip: boolean;
  elapsedHours?: number;
  remainingHours?: number;
}

export type LockEvaluation = 'acquire' | 'busy' | 'stale';

function parsePositiveNumber(raw: string, flag: string, allowZero = false): number {
  const value = Number(raw);
  if (!Number.isFinite(value) || (allowZero ? value < 0 : value <= 0)) {
    throw new Error(`Valeur invalide pour ${flag} : "${raw}".`);
  }
  return value;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatUtcTimestamp(date: Date = new Date()): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}-${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}`;
}

export function parsePublishArgs(argv: readonly string[], cwd = process.cwd()): MetaPublishOptions {
  const args = argv.slice(2);
  let force = false;
  let dryRun = process.env['npm_config_dry_run'] === 'true';
  let guestOnly = false;
  let intervalHours = DEFAULT_INTERVAL_HOURS;
  let sampleSize = DEFAULT_SAMPLE_SIZE;
  let explicitSampleSize = false;
  let guestFetchCap: number | undefined;
  let tier: PublishTier = DEFAULT_TIER;
  let highMax = DEFAULT_HIGH_MAX;
  let mergeLatest = DEFAULT_MERGE_LATEST;
  let minSlots = DEFAULT_MIN_SLOTS;
  let league: string | undefined;
  let cacheDir = process.env['POE2_CACHE_DIR'] ?? resolve(cwd, '.cache');

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === '--force') {
      force = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--guest-only') {
      guestOnly = true;
    } else if (arg === '--interval-hours' && args[i + 1]) {
      intervalHours = parsePositiveNumber(args[++i]!, '--interval-hours', true);
    } else if (arg === '--sample-size' && args[i + 1]) {
      sampleSize = Math.min(100, Math.max(1, Math.floor(parsePositiveNumber(args[++i]!, '--sample-size'))));
      explicitSampleSize = true;
    } else if (arg === '--guest-fetch-cap' && args[i + 1]) {
      guestFetchCap = Math.max(1, Math.floor(parsePositiveNumber(args[++i]!, '--guest-fetch-cap')));
    } else if (arg === '--tier' && args[i + 1]) {
      const val = args[++i]!.toLowerCase();
      if (val !== 'stratified' && val !== 'standard' && val !== 'premium') {
        throw new Error(`Tier invalide "${val}". Valeurs acceptées : stratified | standard | premium.`);
      }
      tier = val;
    } else if (arg === '--high-max' && args[i + 1]) {
      highMax = parsePositiveNumber(args[++i]!, '--high-max');
    } else if (arg === '--merge-latest' && args[i + 1]) {
      mergeLatest = Math.max(1, Math.floor(parsePositiveNumber(args[++i]!, '--merge-latest')));
    } else if (arg === '--min-slots' && args[i + 1]) {
      minSlots = Math.max(1, Math.floor(parsePositiveNumber(args[++i]!, '--min-slots')));
    } else if (arg === '--league' && args[i + 1]) {
      const trimmed = args[++i]!.trim();
      if (trimmed.length > 0) {
        league = trimmed;
      }
    } else if (arg === '--cache-dir' && args[i + 1]) {
      cacheDir = resolve(cwd, args[++i]!);
    }
  }

  const opts: MetaPublishOptions = {
    force,
    dryRun,
    guestOnly,
    intervalHours,
    sampleSize,
    explicitSampleSize,
    tier,
    highMax,
    mergeLatest,
    minSlots,
    cacheDir,
  };
  if (guestFetchCap !== undefined) {
    opts.guestFetchCap = guestFetchCap;
  }
  if (league !== undefined) {
    opts.league = league;
  }
  return opts;
}

export function shouldSkipForInterval(
  state: MetaPublishState | null,
  nowMs: number,
  intervalHours: number,
): IntervalCheckResult {
  if (!state?.lastSuccessAt || intervalHours <= 0) {
    return { skip: false };
  }
  const lastMs = Date.parse(state.lastSuccessAt);
  if (!Number.isFinite(lastMs)) {
    return { skip: false };
  }
  const elapsedMs = Math.max(0, nowMs - lastMs);
  const intervalMs = intervalHours * 3_600_000;
  const elapsedHours = elapsedMs / 3_600_000;
  if (elapsedMs < intervalMs) {
    return {
      skip: true,
      elapsedHours,
      remainingHours: (intervalMs - elapsedMs) / 3_600_000,
    };
  }
  return { skip: false, elapsedHours };
}

export function evaluateLockFile(
  existing: MetaPublishLockData | null,
  nowMs: number,
  isPidAlive: (pid: number) => boolean,
  maxAgeMs = DEFAULT_LOCK_STALE_MS,
): LockEvaluation {
  if (!existing) {
    return 'acquire';
  }
  const startedMs = existing.startedAt ? Date.parse(existing.startedAt) : Number.NaN;
  const isTooOld = !Number.isFinite(startedMs) || nowMs - startedMs > maxAgeMs;
  if (isTooOld) {
    return 'stale';
  }
  if (!Number.isInteger(existing.pid) || existing.pid <= 0 || !isPidAlive(existing.pid)) {
    return 'stale';
  }
  return 'busy';
}

export function selectLogsToDelete(
  filenames: readonly string[],
  keepCount = DEFAULT_LOG_RETENTION,
): string[] {
  const safeKeep = Math.max(0, Math.floor(keepCount));
  const logs = filenames
    .filter((name) => name.endsWith('.log'))
    .slice()
    .sort((a, b) => b.localeCompare(a));
  return logs.slice(safeKeep);
}

export function selectSnapshotsToDelete(
  entries: ReadonlyArray<{ filename: string; mtimeMs: number }>,
  nowMs: number,
  retentionDays = DEFAULT_SNAPSHOT_RETENTION_DAYS,
): string[] {
  const maxAgeMs = Math.max(0, retentionDays) * 86_400_000;
  if (maxAgeMs <= 0) {
    return [];
  }
  const toDelete: string[] = [];
  for (const entry of entries) {
    if (
      entry.filename.startsWith('meta-sync-snapshot-') &&
      entry.filename.endsWith('.json') &&
      nowMs - entry.mtimeMs > maxAgeMs
    ) {
      toDelete.push(entry.filename);
    }
  }
  return toDelete;
}

export function resolveOverlayUserSettingsPath(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): string | undefined {
  if (platform === 'win32') {
    const localAppData = env['LOCALAPPDATA']?.trim();
    if (!localAppData) {
      return undefined;
    }
    return join(localAppData, OVERLAY_APP_IDENTIFIER, 'cache', OVERLAY_USER_SETTINGS_FILENAME);
  }
  if (platform === 'darwin') {
    return join(
      homedir(),
      'Library',
      'Application Support',
      OVERLAY_APP_IDENTIFIER,
      'cache',
      OVERLAY_USER_SETTINGS_FILENAME,
    );
  }
  const xdg = env['XDG_DATA_HOME']?.trim() || join(homedir(), '.local', 'share');
  return join(xdg, OVERLAY_APP_IDENTIFIER, 'cache', OVERLAY_USER_SETTINGS_FILENAME);
}

/**
 * Safely read and sanitize `poeSessId` from the Tauri overlay's `user-settings.json`.
 * Supports both the `TauriCacheStorage` envelope (`{ data: { poeSessId }, fetchedAt }`)
 * and a flat `{ poeSessId }` object. Returns `undefined` when absent or malformed.
 */
export function readOverlayPoeSessId(settingsPath?: string): string | undefined {
  if (!settingsPath) {
    return undefined;
  }
  const parsed = readJsonIfExists<Record<string, unknown>>(settingsPath);
  if (!parsed || typeof parsed !== 'object') {
    return undefined;
  }
  const inner =
    parsed['data'] && typeof parsed['data'] === 'object'
      ? (parsed['data'] as Record<string, unknown>)
      : parsed;
  const raw = inner['poeSessId'];
  if (typeof raw !== 'string') {
    return undefined;
  }
  return sanitizePoeSessId(raw);
}

export function resolveEffectivePoeSessId(opts: {
  guestOnly: boolean;
  env?: NodeJS.ProcessEnv;
  overlaySettingsPath?: string;
}): ResolvedPoeSessId {
  if (opts.guestOnly) {
    return { source: 'guest-only' };
  }
  const env = opts.env ?? process.env;
  const fromEnv = sanitizePoeSessId(env['POE_SESSID']);
  if (fromEnv) {
    return { value: fromEnv, source: 'env' };
  }
  const fromOverlay = readOverlayPoeSessId(
    opts.overlaySettingsPath ?? resolveOverlayUserSettingsPath(env),
  );
  if (fromOverlay) {
    return { value: fromOverlay, source: 'overlay' };
  }
  return { source: 'none' };
}

export function resolveEffectiveSampleSize(
  opts: Pick<MetaPublishOptions, 'sampleSize' | 'explicitSampleSize'>,
  hasSessionCookie: boolean,
): number {
  if (opts.explicitSampleSize) {
    return opts.sampleSize;
  }
  return hasSessionCookie ? opts.sampleSize : DEFAULT_GUEST_SAMPLE_SIZE;
}

export function findRecentIncompleteSnapshot(
  cacheDir: string,
  nowMs: number,
  targetLeague?: string,
  maxAgeMs = DEFAULT_RESUME_MAX_AGE_MS,
  expectedSlotsCount = DEFAULT_EXPECTED_SLOTS,
): IncompleteSnapshotInfo | null {
  if (!existsSync(cacheDir)) {
    return null;
  }
  const normalizedTarget = targetLeague?.trim().toLowerCase();
  const candidates: Array<IncompleteSnapshotInfo & { collectedMs: number; timestamped: boolean }> =
    [];

  for (const filename of readdirSync(cacheDir)) {
    if (!filename.startsWith('meta-sync-snapshot-') || !filename.endsWith('.json')) {
      continue;
    }
    if (filename.endsWith('-merged.json')) {
      continue;
    }
    const snap = readJsonIfExists<{
      league?: string;
      collectedAt?: string;
      slots?: Record<string, { completed?: boolean }>;
    }>(join(cacheDir, filename));
    if (!snap || typeof snap.league !== 'string' || !snap.slots || typeof snap.collectedAt !== 'string') {
      continue;
    }
    if (normalizedTarget && snap.league.trim().toLowerCase() !== normalizedTarget) {
      continue;
    }
    const collectedMs = Date.parse(snap.collectedAt);
    if (!Number.isFinite(collectedMs) || nowMs - collectedMs > maxAgeMs) {
      continue;
    }
    const slotValues = Object.values(snap.slots);
    const completedSlots = slotValues.filter((s) => s?.completed === true).length;
    const hasUnfinished = slotValues.some((s) => s?.completed === false);
    if (hasUnfinished || (completedSlots > 0 && completedSlots < expectedSlotsCount)) {
      candidates.push({
        filename,
        league: snap.league.trim(),
        collectedAt: snap.collectedAt,
        completedSlots,
        collectedMs,
        timestamped: isTimestampedSnapshotFilename(filename),
      });
    }
  }

  if (candidates.length === 0) {
    return null;
  }

  candidates.sort((a, b) => {
    if (b.collectedMs !== a.collectedMs) {
      return b.collectedMs - a.collectedMs;
    }
    if (a.timestamped !== b.timestamped) {
      return a.timestamped ? -1 : 1;
    }
    return b.filename.localeCompare(a.filename);
  });

  const best = candidates[0]!;
  return {
    filename: best.filename,
    league: best.league,
    collectedAt: best.collectedAt,
    completedSlots: best.completedSlots,
  };
}

export function buildMetaSyncCollectArgs(
  opts: MetaPublishOptions,
  outPath: string,
  reportPath: string,
  runtime: { resume?: boolean; sampleSize?: number } = {},
): string[] {
  const effectiveSampleSize = runtime.sampleSize ?? opts.sampleSize;
  const args = [
    'meta-sync',
    '--ci',
    ...(runtime.resume ? [] : ['--fresh']),
    '--tier',
    opts.tier,
    '--high-max',
    String(opts.highMax),
    '--sample-size',
    String(effectiveSampleSize),
    '--max-wait-sec',
    String(DEFAULT_MAX_WAIT_SEC),
    '--min-slots',
    String(opts.minSlots),
    '--out',
    outPath,
    '--report',
    reportPath,
  ];
  if (opts.guestFetchCap !== undefined) {
    args.push('--guest-fetch-cap', String(opts.guestFetchCap));
  }
  if (opts.league) {
    args.push('--league', opts.league);
  }
  return args;
}

export function buildMetaSyncMergeArgs(
  opts: MetaPublishOptions,
  outPath: string,
  reportPath: string,
  league?: string,
): string[] {
  const args = [
    'meta-sync',
    '--ci',
    '--merge-latest',
    String(opts.mergeLatest),
    '--min-slots',
    String(opts.minSlots),
    '--out',
    outPath,
    '--report',
    reportPath,
  ];
  const effectiveLeague = league ?? opts.league;
  if (effectiveLeague) {
    args.push('--league', effectiveLeague);
  }
  return args;
}

export function buildMetaDataCommitMessage(
  league: string,
  tier: PublishTier,
  merged: boolean,
): string {
  const modeTag = merged ? `${tier}+merged` : tier;
  return `chore(meta): sync ${league} (${modeTag}, local) [skip ci]`;
}

export function isTimestampedSnapshotFilename(filename: string): boolean {
  return /^meta-sync-snapshot-.+-\d{4}-\d{2}-\d{2}-\d{4}\.json$/i.test(filename);
}

function defaultIsPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    return code === 'EPERM';
  }
}

function readJsonIfExists<T>(filePath: string): T | null {
  try {
    const raw = readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return null;
    }
    return null;
  }
}

function writeJsonAtomicSync(filePath: string, data: unknown): void {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function isPoE2Running(): boolean {
  if (process.platform !== 'win32') {
    return false;
  }
  try {
    const res = spawnSync('tasklist', ['/NH', '/FO', 'CSV'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 5000,
    });
    if (res.status !== 0 || !res.stdout) {
      return false;
    }
    return /^"PathOfExile[^"]*\.exe"/im.test(res.stdout);
  } catch {
    return false;
  }
}

function countMatchingTimestampedSnapshots(cacheDir: string, targetLeague?: string): number {
  if (!existsSync(cacheDir)) {
    return 0;
  }
  const normalizedLeague = targetLeague?.trim().toLowerCase();
  let count = 0;
  for (const filename of readdirSync(cacheDir)) {
    if (!isTimestampedSnapshotFilename(filename) || filename.endsWith('-merged.json')) {
      continue;
    }
    if (!normalizedLeague) {
      count += 1;
      continue;
    }
    const snap = readJsonIfExists<{ league?: string }>(join(cacheDir, filename));
    if (snap?.league && snap.league.trim().toLowerCase() === normalizedLeague) {
      count += 1;
    }
  }
  return count;
}

function cleanupOldArtifacts(cacheDir: string, logDir: string, nowMs: number, log: (msg: string) => void): void {
  if (existsSync(logDir)) {
    const oldLogs = selectLogsToDelete(readdirSync(logDir), DEFAULT_LOG_RETENTION);
    for (const file of oldLogs) {
      try {
        unlinkSync(join(logDir, file));
      } catch {
        // Best-effort cleanup
      }
    }
  }

  if (existsSync(cacheDir)) {
    const snapEntries: Array<{ filename: string; mtimeMs: number }> = [];
    for (const filename of readdirSync(cacheDir)) {
      if (!filename.startsWith('meta-sync-snapshot-') || !filename.endsWith('.json')) {
        continue;
      }
      try {
        const st = statSync(join(cacheDir, filename));
        snapEntries.push({ filename, mtimeMs: st.mtimeMs });
      } catch {
        // Ignore racing deletions
      }
    }
    const oldSnaps = selectSnapshotsToDelete(snapEntries, nowMs, DEFAULT_SNAPSHOT_RETENTION_DAYS);
    for (const file of oldSnaps) {
      try {
        unlinkSync(join(cacheDir, file));
        log(`Nettoyage snapshot ancien (> ${DEFAULT_SNAPSHOT_RETENTION_DAYS}j) : ${file}`);
      } catch {
        // Best-effort cleanup
      }
    }
  }
}

function runTsxScript(
  repoRoot: string,
  scriptRelPath: string,
  args: readonly string[],
  log: (msg: string) => void,
  poeSessId?: string,
): Promise<void> {
  const tsxCli = resolve(repoRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const scriptAbs = resolve(repoRoot, scriptRelPath);
  const env: NodeJS.ProcessEnv = { ...process.env };
  if (poeSessId) {
    env['POE_SESSID'] = poeSessId;
  } else {
    delete env['POE_SESSID'];
  }

  return new Promise<void>((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, [tsxCli, '--conditions=development', scriptAbs, ...args], {
      cwd: repoRoot,
      env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const handleChunk = (chunk: Buffer, isErr: boolean) => {
      const text = chunk.toString('utf8');
      for (const rawLine of text.split(/\r?\n/)) {
        if (rawLine.length > 0) {
          log(isErr ? `[stderr] ${rawLine}` : rawLine);
        }
      }
    };

    child.stdout.on('data', (chunk: Buffer) => handleChunk(chunk, false));
    child.stderr.on('data', (chunk: Buffer) => handleChunk(chunk, true));
    child.on('error', (err) => rejectPromise(err));
    child.on('close', (code) => {
      if (code === 0) {
        resolvePromise();
      } else {
        rejectPromise(new Error(`Commande "${scriptRelPath} ${args.join(' ')}" terminée avec le code ${code ?? 'null'}.`));
      }
    });
  });
}

function runGit(
  repoRoot: string,
  args: readonly string[],
  options: { cwd?: string; allowFail?: boolean } = {},
): { status: number; stdout: string; stderr: string } {
  const res = spawnSync('git', args, {
    cwd: options.cwd ?? repoRoot,
    encoding: 'utf8',
    windowsHide: true,
  });
  const status = res.status ?? 1;
  const stdout = (res.stdout ?? '').trim();
  const stderr = (res.stderr ?? '').trim();
  if (status !== 0 && !options.allowFail) {
    throw new Error(`git ${args.join(' ')} failed (${status}): ${stderr || stdout}`);
  }
  return { status, stdout, stderr };
}

async function publishToMetaDataBranch(
  repoRoot: string,
  weightsPath: string,
  reportPath: string,
  commitMessage: string,
  log: (msg: string) => void,
): Promise<boolean> {
  const worktreeDir = join(tmpdir(), `poe2-meta-data-${formatUtcTimestamp()}-${process.pid}`);
  const remoteCheck = runGit(repoRoot, ['ls-remote', '--exit-code', '--heads', 'origin', 'meta-data'], {
    allowFail: true,
  });
  const hasRemoteBranch = remoteCheck.status === 0;

  try {
    if (hasRemoteBranch) {
      log('Récupération de origin/meta-data...');
      runGit(repoRoot, ['fetch', 'origin', 'meta-data']);
      runGit(repoRoot, ['worktree', 'add', '--detach', worktreeDir, 'origin/meta-data']);
    } else {
      log('Branche origin/meta-data absente — création d’un worktree orphelin...');
      runGit(repoRoot, ['worktree', 'add', '--detach', worktreeDir]);
      runGit(repoRoot, ['checkout', '--orphan', 'meta-data'], { cwd: worktreeDir });
      runGit(repoRoot, ['rm', '-rf', '--cached', '.'], { cwd: worktreeDir, allowFail: true });
      for (const entry of readdirSync(worktreeDir)) {
        if (entry === '.git') continue;
        rmSync(join(worktreeDir, entry), { recursive: true, force: true });
      }
    }

    await copyFile(weightsPath, join(worktreeDir, 'meta-weights.json'));
    await copyFile(reportPath, join(worktreeDir, 'meta-report.md'));
    runGit(repoRoot, ['add', '-f', 'meta-weights.json', 'meta-report.md'], { cwd: worktreeDir });

    const diffCheck = runGit(repoRoot, ['diff', '--cached', '--quiet'], {
      cwd: worktreeDir,
      allowFail: true,
    });
    if (diffCheck.status === 0) {
      log('Aucune modification détectée sur meta-weights.json / meta-report.md — push ignoré.');
      return false;
    }

    runGit(repoRoot, ['commit', '-m', commitMessage], { cwd: worktreeDir });
    runGit(repoRoot, ['push', 'origin', 'HEAD:refs/heads/meta-data'], { cwd: worktreeDir });
    log(`Publication réussie sur origin/meta-data : ${commitMessage}`);
    return true;
  } finally {
    if (existsSync(worktreeDir)) {
      runGit(repoRoot, ['worktree', 'remove', '--force', worktreeDir], { allowFail: true });
      try {
        rmSync(worktreeDir, { recursive: true, force: true });
      } catch {
        // Best-effort cleanup
      }
    }
  }
}

function getRepoRoot(): string {
  const thisFile = fileURLToPath(import.meta.url);
  return resolve(dirname(thisFile), '..');
}

export async function runMetaPublishLocal(argv: readonly string[] = process.argv): Promise<number> {
  const repoRoot = getRepoRoot();
  const opts = parsePublishArgs(argv, repoRoot);
  const nowMs = Date.now();
  const lockPath = join(opts.cacheDir, 'meta-publish.lock');
  const statePath = join(opts.cacheDir, 'meta-publish-state.json');
  const logDir = join(opts.cacheDir, 'meta-sync-logs');
  const outDir = join(opts.cacheDir, 'meta-out');
  const weightsPath = join(outDir, 'meta-weights.json');
  const reportPath = join(outDir, 'meta-report.md');

  // 1. Lock check (anti-overlap, clean orphan locks)
  const existingLock = readJsonIfExists<MetaPublishLockData>(lockPath);
  const lockEval = evaluateLockFile(existingLock, nowMs, defaultIsPidAlive);
  if (lockEval === 'busy') {
    console.log(
      `Publication déjà en cours (PID ${existingLock?.pid ?? '?'}, démarrée le ${existingLock?.startedAt ?? '?'}).`,
    );
    return 0;
  }
  if (lockEval === 'stale' && !opts.dryRun) {
    try {
      unlinkSync(lockPath);
    } catch {
      // Ignore if already removed
    }
  }

  // 2. Interval check (< 5 ms when nothing to do)
  const currentState = readJsonIfExists<MetaPublishState>(statePath);
  const intervalCheck = shouldSkipForInterval(currentState, nowMs, opts.intervalHours);
  if (!opts.force && intervalCheck.skip) {
    const elapsed = intervalCheck.elapsedHours?.toFixed(1) ?? '?';
    const remaining = intervalCheck.remainingHours?.toFixed(1) ?? '?';
    if (opts.dryRun) {
      console.log(
        `[dry-run] Intervalle non atteint (${elapsed}h écoulées / ${opts.intervalHours}h requises, reste ~${remaining}h) — serait ignoré sans --force.`,
      );
    } else {
      console.log(
        `Publication non nécessaire (${elapsed}h écoulées / ${opts.intervalHours}h requises, reste ~${remaining}h).`,
      );
      return 0;
    }
  }

  // 3. Respect active PoE2 game session (unless --force)
  const poe2Active = isPoE2Running();
  if (!opts.force && poe2Active) {
    if (opts.dryRun) {
      console.log('[dry-run] PoE2 actif — serait reporté au prochain créneau sans --force.');
    } else {
      console.log('PoE2 actif — publication reportée au prochain créneau');
      return 0;
    }
  }

  const timestamp = formatUtcTimestamp(new Date(nowMs));
  const snapshotCount = countMatchingTimestampedSnapshots(opts.cacheDir, opts.league);
  const resolvedAuth = resolveEffectivePoeSessId({ guestOnly: opts.guestOnly });
  const hasSessionCookie = Boolean(resolvedAuth.value);
  const effectiveSampleSize = resolveEffectiveSampleSize(opts, hasSessionCookie);
  const incompleteSnapshot = findRecentIncompleteSnapshot(opts.cacheDir, nowMs, opts.league);
  const shouldResume = Boolean(incompleteSnapshot);
  const authLabel =
    resolvedAuth.source === 'env'
      ? 'POE_SESSID (env — vérification à la 1re requête)'
      : resolvedAuth.source === 'overlay'
        ? 'POESESSID overlay réutilisé (vérification à la 1re requête)'
        : resolvedAuth.source === 'guest-only'
          ? 'Mode invité forcé (--guest-only, plafond local 22/305s)'
          : 'Mode invité (plafond local anti-Cloudflare 22/305s)';

  if (opts.dryRun) {
    console.log('=== Meta-Publish Local (dry-run) ===');
    console.log(`  Verrou         : ${lockEval}`);
    console.log(`  Dernier succès : ${currentState?.lastSuccessAt ?? '(aucun)'}`);
    console.log(`  PoE2 actif     : ${poe2Active ? 'oui' : 'non'}`);
    console.log(`  Auth           : ${authLabel}`);
    console.log(`  Sample size    : ${effectiveSampleSize}${opts.explicitSampleSize ? ' (explicite)' : hasSessionCookie ? ' (défaut avec POESESSID)' : ' (défaut invité)'}`);
    console.log(
      `  Reprise        : ${incompleteSnapshot ? `oui (${incompleteSnapshot.filename}, ${incompleteSnapshot.completedSlots} slots complets)` : 'non (--fresh)'}`,
    );
    console.log(`  Snapshots      : ${snapshotCount} snapshot(s) horodaté(s) trouvé(s) dans ${opts.cacheDir}`);
    console.log(
      `  Collecte       : ${buildMetaSyncCollectArgs(opts, weightsPath, reportPath, { resume: shouldResume, sampleSize: effectiveSampleSize }).join(' ')}`,
    );
    if (opts.mergeLatest > 1) {
      console.log(
        `  Fusion (si >=2): ${buildMetaSyncMergeArgs(opts, weightsPath, reportPath).join(' ')}`,
      );
    }
    console.log(`  Validation     : scripts/validate-meta-weights.ts --file ${weightsPath} --min-slots ${opts.minSlots}`);
    console.log(`  Publication    : worktree isolé -> origin/meta-data (commit ${buildMetaDataCommitMessage(opts.league ?? '<league>', opts.tier, opts.mergeLatest > 1 && snapshotCount >= 1)})`);
    return 0;
  }

  mkdirSync(logDir, { recursive: true });
  mkdirSync(outDir, { recursive: true });
  const logFile = join(logDir, `${timestamp}.log`);
  const log = (msg: string) => {
    const line = `[${new Date().toISOString()}] ${msg}`;
    console.log(line);
    try {
      appendFileSync(logFile, `${line}\n`, 'utf8');
    } catch {
      // Best-effort log persistence
    }
  };

  writeJsonAtomicSync(lockPath, { pid: process.pid, startedAt: new Date(nowMs).toISOString() });

  try {
    log(`=== Démarrage meta-publish-local (tier=${opts.tier}, sample=${effectiveSampleSize}, highMax=${opts.highMax}, mergeLatest=${opts.mergeLatest}, resume=${shouldResume}, force=${opts.force}) ===`);
    log(`Auth : ${authLabel}`);
    if (incompleteSnapshot) {
      log(
        `Reprise détectée : ${incompleteSnapshot.filename} (${incompleteSnapshot.completedSlots} slots complets, ${incompleteSnapshot.collectedAt}).`,
      );
    }
    if (lockEval === 'stale') {
      log(`Verrou orphelin nettoyé (PID ${existingLock?.pid ?? '?'}, ${existingLock?.startedAt ?? '?'}).`);
    }

    // 1. Collecte stratifiée (reprise si snapshot incomplet récent < 12h, sinon --fresh)
    const collectArgs = buildMetaSyncCollectArgs(opts, weightsPath, reportPath, {
      resume: shouldResume,
      sampleSize: effectiveSampleSize,
    });
    log(`Étape 1/4 : collecte ${shouldResume ? 'reprise' : 'fraîche'} (${collectArgs.join(' ')})`);
    await runTsxScript(repoRoot, 'apps/cli/src/index.ts', collectArgs, log, resolvedAuth.value);

    const collectedWeights = readJsonIfExists<{
      league?: string;
      sampleSummary?: { slotsAnalyzed?: number; snapshotCount?: number };
    }>(weightsPath);
    const activeLeague = collectedWeights?.league?.trim() || opts.league || 'Standard';

    // 2. Rolling offline merge if >= 2 matching timestamped snapshots exist
    let merged = false;
    const availableCount = countMatchingTimestampedSnapshots(opts.cacheDir, activeLeague);
    if (opts.mergeLatest > 1 && availableCount >= 2) {
      const mergeArgs = buildMetaSyncMergeArgs(opts, weightsPath, reportPath, activeLeague);
      log(`Étape 2/4 : fusion hors ligne (${availableCount} snapshots disponibles, ${mergeArgs.join(' ')})`);
      await runTsxScript(repoRoot, 'apps/cli/src/index.ts', mergeArgs, log);
      const mergedWeights = readJsonIfExists<{
        sampleSummary?: { snapshotCount?: number };
      }>(weightsPath);
      merged = (mergedWeights?.sampleSummary?.snapshotCount ?? 1) >= 2;
    } else {
      log(`Étape 2/4 : fusion ignorée (${availableCount} snapshot(s) horodaté(s) pour "${activeLeague}").`);
    }

    // 3. Validate output weights
    log(`Étape 3/4 : validation ${weightsPath} (--min-slots ${opts.minSlots})`);
    await runTsxScript(
      repoRoot,
      'scripts/validate-meta-weights.ts',
      ['--file', weightsPath, '--min-slots', String(opts.minSlots)],
      log,
    );

    const finalWeights = readJsonIfExists<{
      league?: string;
      sampleSummary?: { slotsAnalyzed?: number };
    }>(weightsPath);
    const finalLeague = finalWeights?.league?.trim() || activeLeague;
    const slotsCount = finalWeights?.sampleSummary?.slotsAnalyzed ?? 0;

    // 4. Isolated git worktree publish to origin/meta-data
    const commitMsg = buildMetaDataCommitMessage(finalLeague, opts.tier, merged);
    log(`Étape 4/4 : publication isolée sur origin/meta-data`);
    await publishToMetaDataBranch(repoRoot, weightsPath, reportPath, commitMsg, log);

    // 5. Persist success state & rotate logs/snapshots
    const newState: MetaPublishState = {
      lastSuccessAt: new Date().toISOString(),
      league: finalLeague,
      merged,
      slotsCount,
      lastLogFile: logFile,
    };
    writeJsonAtomicSync(statePath, newState);
    cleanupOldArtifacts(opts.cacheDir, logDir, Date.now(), log);
    log(`=== Publication terminée avec succès (${finalLeague}, slots=${slotsCount}, merged=${merged}) ===`);
    return 0;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    log(`ERREUR meta-publish-local : ${msg}`);
    return 1;
  } finally {
    const lockNow = readJsonIfExists<MetaPublishLockData>(lockPath);
    if (!lockNow || lockNow.pid === process.pid) {
      try {
        unlinkSync(lockPath);
      } catch {
        // Ignore missing lock
      }
    }
  }
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectExecution) {
  runMetaPublishLocal().then((code) => {
    process.exitCode = code;
  });
}
