import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GUEST_SAMPLE_SIZE,
  DEFAULT_INTERVAL_HOURS,
  DEFAULT_LOCK_STALE_MS,
  DEFAULT_MAX_WAIT_SEC,
  buildMetaDataCommitMessage,
  buildMetaSyncCollectArgs,
  buildMetaSyncMergeArgs,
  evaluateLockFile,
  findRecentIncompleteSnapshot,
  isTimestampedSnapshotFilename,
  parsePublishArgs,
  readOverlayPoeSessId,
  resolveEffectivePoeSessId,
  resolveEffectiveSampleSize,
  resolveOverlayUserSettingsPath,
  selectLogsToDelete,
  selectSnapshotsToDelete,
  shouldSkipForInterval,
} from '../../../scripts/meta-publish-local.js';

describe('meta-publish-local pure helpers', () => {
  it('enforces the 84h minimum interval between successful publications', () => {
    const nowMs = Date.parse('2026-12-20T12:00:00.000Z');
    expect(shouldSkipForInterval(null, nowMs, DEFAULT_INTERVAL_HOURS).skip).toBe(false);

    // 20h ago -> skip with ~64h remaining
    const recent = shouldSkipForInterval(
      {
        lastSuccessAt: '2026-12-19T16:00:00.000Z',
        league: 'Conquerors of Wraeclast',
        merged: true,
        slotsCount: 23,
      },
      nowMs,
      84,
    );
    expect(recent.skip).toBe(true);
    expect(recent.elapsedHours).toBeCloseTo(20, 1);
    expect(recent.remainingHours).toBeCloseTo(64, 1);

    // 85h ago -> allowed to publish
    const due = shouldSkipForInterval(
      {
        lastSuccessAt: '2026-12-16T23:00:00.000Z',
        league: 'Conquerors of Wraeclast',
        merged: true,
        slotsCount: 23,
      },
      nowMs,
      84,
    );
    expect(due.skip).toBe(false);
    expect(due.elapsedHours).toBeCloseTo(85, 1);

    // intervalHours = 0 disables interval gating
    expect(
      shouldSkipForInterval(
        {
          lastSuccessAt: '2026-12-20T11:55:00.000Z',
          league: 'Standard',
          merged: false,
          slotsCount: 15,
        },
        nowMs,
        0,
      ).skip,
    ).toBe(false);
  });

  it('detects active, missing, dead-PID, and >4h stale lockfiles', () => {
    const nowMs = Date.parse('2026-12-20T12:00:00.000Z');
    expect(evaluateLockFile(null, nowMs, () => true)).toBe('acquire');

    // Alive PID within 4h -> busy
    expect(
      evaluateLockFile(
        { pid: 1234, startedAt: '2026-12-20T11:00:00.000Z' },
        nowMs,
        (pid) => pid === 1234,
        DEFAULT_LOCK_STALE_MS,
      ),
    ).toBe('busy');

    // Dead PID -> stale orphan
    expect(
      evaluateLockFile(
        { pid: 9999, startedAt: '2026-12-20T11:50:00.000Z' },
        nowMs,
        () => false,
        DEFAULT_LOCK_STALE_MS,
      ),
    ).toBe('stale');

    // Alive PID older than 4h -> stale
    expect(
      evaluateLockFile(
        { pid: 1234, startedAt: '2026-12-20T07:00:00.000Z' },
        nowMs,
        () => true,
        DEFAULT_LOCK_STALE_MS,
      ),
    ).toBe('stale');
  });

  it('rotates logs to keep the latest 10 and prunes snapshots older than 30 days', () => {
    const logs = Array.from({ length: 13 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}-0400.log`);
    const logsToDelete = selectLogsToDelete([...logs, 'README.txt'], 10);
    expect(logsToDelete).toEqual([
      '2026-12-03-0400.log',
      '2026-12-02-0400.log',
      '2026-12-01-0400.log',
    ]);

    const nowMs = Date.parse('2026-12-20T12:00:00.000Z');
    const dayMs = 86_400_000;
    const snaps = [
      { filename: 'meta-sync-snapshot-league-2026-12-19-0400.json', mtimeMs: nowMs - 1 * dayMs },
      { filename: 'meta-sync-snapshot-league-2026-11-25-0400.json', mtimeMs: nowMs - 25 * dayMs },
      { filename: 'meta-sync-snapshot-league-2026-11-10-0400.json', mtimeMs: nowMs - 40 * dayMs },
      { filename: 'trade2-data-stats.json', mtimeMs: nowMs - 90 * dayMs },
    ];
    expect(selectSnapshotsToDelete(snaps, nowMs, 30)).toEqual([
      'meta-sync-snapshot-league-2026-11-10-0400.json',
    ]);

    expect(
      isTimestampedSnapshotFilename('meta-sync-snapshot-conquerors-of-wraeclast-2026-12-19-0400.json'),
    ).toBe(true);
    expect(isTimestampedSnapshotFilename('meta-sync-snapshot-conquerors-of-wraeclast.json')).toBe(false);
  });

  it('parses CLI options and builds exact collect, merge, and commit arguments', () => {
    const opts = parsePublishArgs(
      [
        'node',
        'scripts/meta-publish-local.ts',
        '--force',
        '--dry-run',
        '--interval-hours',
        '72',
        '--sample-size',
        '60',
        '--tier',
        'premium',
        '--high-max',
        '40',
        '--merge-latest',
        '3',
        '--min-slots',
        '12',
        '--league',
        'Conquerors of Wraeclast',
      ],
      'D:/repo',
    );

    expect(opts.force).toBe(true);
    expect(opts.dryRun).toBe(true);
    expect(opts.intervalHours).toBe(72);
    expect(opts.sampleSize).toBe(60);
    expect(opts.tier).toBe('premium');
    expect(opts.highMax).toBe(40);
    expect(opts.mergeLatest).toBe(3);
    expect(opts.minSlots).toBe(12);
    expect(opts.league).toBe('Conquerors of Wraeclast');

    const collectArgs = buildMetaSyncCollectArgs(opts, '.cache/meta-out/w.json', '.cache/meta-out/r.md');
    expect(collectArgs).toEqual([
      'meta-sync',
      '--ci',
      '--fresh',
      '--tier',
      'premium',
      '--high-max',
      '40',
      '--sample-size',
      '60',
      '--max-wait-sec',
      String(DEFAULT_MAX_WAIT_SEC),
      '--min-slots',
      '12',
      '--out',
      '.cache/meta-out/w.json',
      '--report',
      '.cache/meta-out/r.md',
      '--league',
      'Conquerors of Wraeclast',
    ]);

    const mergeArgs = buildMetaSyncMergeArgs(opts, '.cache/meta-out/w.json', '.cache/meta-out/r.md');
    expect(mergeArgs).toEqual([
      'meta-sync',
      '--ci',
      '--merge-latest',
      '3',
      '--min-slots',
      '12',
      '--out',
      '.cache/meta-out/w.json',
      '--report',
      '.cache/meta-out/r.md',
      '--league',
      'Conquerors of Wraeclast',
    ]);

    expect(buildMetaDataCommitMessage('Conquerors of Wraeclast', 'stratified', true)).toBe(
      'chore(meta): sync Conquerors of Wraeclast (stratified+merged, local) [skip ci]',
    );
    expect(buildMetaDataCommitMessage('Conquerors of Wraeclast', 'stratified', false)).toBe(
      'chore(meta): sync Conquerors of Wraeclast (stratified, local) [skip ci]',
    );
  });

  it('reuses overlay poeSessId safely, defaults guest sample-size to 60, and resumes recent incomplete snapshots', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'poe2-publish-local-'));
    try {
      // Windows settings path resolution
      expect(
        resolveOverlayUserSettingsPath({ LOCALAPPDATA: 'C:\\Users\\Test\\AppData\\Local' }, 'win32'),
      ).toContain('com.poe2pricecheck.overlay');

      // Missing settings file cleanly returns undefined
      expect(readOverlayPoeSessId(join(dir, 'missing.json'))).toBeUndefined();

      // TauriCacheStorage envelope `{ data: { poeSessId }, fetchedAt }` is parsed and sanitized
      const settingsFile = join(dir, 'user-settings.json');
      await writeFile(
        settingsFile,
        JSON.stringify({
          fetchedAt: Date.now(),
          data: { poeSessId: 'Cookie: POESESSID=abc123def456; path=/' },
        }),
        'utf8',
      );
      expect(readOverlayPoeSessId(settingsFile)).toBe('abc123def456');

      // Resolution precedence: --guest-only > env > overlay > none
      expect(
        resolveEffectivePoeSessId({
          guestOnly: true,
          env: { POE_SESSID: 'from-env' },
          overlaySettingsPath: settingsFile,
        }),
      ).toEqual({ source: 'guest-only' });
      expect(
        resolveEffectivePoeSessId({
          guestOnly: false,
          env: { POE_SESSID: 'from-env' },
          overlaySettingsPath: settingsFile,
        }),
      ).toEqual({ value: 'from-env', source: 'env' });
      expect(
        resolveEffectivePoeSessId({
          guestOnly: false,
          env: {},
          overlaySettingsPath: settingsFile,
        }),
      ).toEqual({ value: 'abc123def456', source: 'overlay' });
      expect(
        resolveEffectivePoeSessId({
          guestOnly: false,
          env: {},
          overlaySettingsPath: join(dir, 'missing.json'),
        }),
      ).toEqual({ source: 'none' });

      // Pragmatic sample size: 60 in pure guest mode, 80 with POESESSID or explicit override
      expect(resolveEffectiveSampleSize({ sampleSize: 80, explicitSampleSize: false }, false)).toBe(
        DEFAULT_GUEST_SAMPLE_SIZE,
      );
      expect(resolveEffectiveSampleSize({ sampleSize: 80, explicitSampleSize: false }, true)).toBe(80);
      expect(resolveEffectiveSampleSize({ sampleSize: 75, explicitSampleSize: true }, false)).toBe(75);

      // Incomplete snapshot resume (< 12h) omits --fresh; complete or stale snapshots use --fresh
      const nowMs = Date.parse('2026-12-20T12:00:00.000Z');
      await writeFile(
        join(dir, 'meta-sync-snapshot-conquerors-of-wraeclast-2026-12-20-0800.json'),
        JSON.stringify({
          league: 'Conquerors of Wraeclast',
          collectedAt: '2026-12-20T08:00:00.000Z',
          slots: {
            'weapon.bow': { completed: true },
            'armour.boots': { completed: false },
          },
        }),
        'utf8',
      );
      const found = findRecentIncompleteSnapshot(dir, nowMs, 'Conquerors of Wraeclast');
      expect(found).not.toBeNull();
      expect(found!.completedSlots).toBe(1);

      const opts = parsePublishArgs(['node', 'script.ts', '--cache-dir', dir], dir);
      const resumeArgs = buildMetaSyncCollectArgs(opts, 'w.json', 'r.md', {
        resume: true,
        sampleSize: 60,
      });
      expect(resumeArgs).not.toContain('--fresh');
      expect(resumeArgs).toContain('630');
      expect(resumeArgs).toContain('60');

      const freshArgs = buildMetaSyncCollectArgs(opts, 'w.json', 'r.md', {
        resume: false,
        sampleSize: 80,
      });
      expect(freshArgs).toContain('--fresh');

      // Snapshot older than 12h is ignored for resume
      expect(
        findRecentIncompleteSnapshot(
          dir,
          nowMs + 13 * 3_600_000,
          'Conquerors of Wraeclast',
        ),
      ).toBeNull();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
