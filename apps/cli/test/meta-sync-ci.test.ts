import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  RateLimitGuard,
  TradeClientError,
  TradeDataError,
  type MetaSyncSnapshot,
  type TradeStatCategory,
} from '@poe2-pricecheck/core';
import { describe, expect, it } from 'vitest';
import {
  calibrateAndWriteOutputs,
  consumeHttp429RetryBudget,
  discoverLatestSnapshots,
  formatFetchProfileLog,
  formatFetchQuotaSummary,
  formatRateLimitWaitLog,
  formatSnapshotTimestamp,
  formatStartupAuthBanner,
  formatVerifiedAuthStatusLog,
  isCloudflareHidden429Error,
  isHttp403Error,
  renderMetaCalibrationMarkdown,
  resolveGuestFetchCap,
  resolveMetaSyncDelayMs,
  resolveMetaSyncMax429Retries,
  resolveMetaSyncMaxWaitSec,
  resolveSlotHighRange,
} from '../src/meta-sync.js';

const MINIMAL_STATS: TradeStatCategory[] = [
  {
    id: 'explicit',
    entries: [{ id: 'explicit.stat_3299347043', text: '# to maximum Life', type: 'explicit' }],
  },
];

describe('meta-sync CI safeguards', () => {
  it('detects HTTP 403 Cloudflare blocks across TradeClientError, TradeDataError, and generic errors', () => {
    expect(isHttp403Error(new TradeClientError('search', 'Forbidden', 403))).toBe(true);
    expect(isHttp403Error(new TradeDataError('stats', 'HTTP 403', 403))).toBe(true);
    expect(isHttp403Error(new Error('Cloudflare challenge triggered (HTTP 403)'))).toBe(true);
    expect(isHttp403Error(new TradeClientError('search', 'Too Many Requests', 429))).toBe(false);
  });

  it('refuses to overwrite existing meta-weights.json when fewer than --min-slots are collected', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'poe2-meta-ci-'));
    try {
      const outPath = join(dir, 'meta-weights.json');
      const reportPath = join(dir, 'meta-report.md');
      const sentinel = '{"sentinel":"keep-intact"}\n';
      await writeFile(outPath, sentinel, 'utf8');

      const partialSnapshot: MetaSyncSnapshot = {
        version: 1,
        league: 'Standard',
        collectedAt: '2026-12-15T00:00:00.000Z',
        slots: {
          'weapon.bow': {
            slot: 'weapon.bow',
            completed: true,
            highTierItems: [],
            lowTierItems: [],
          },
        },
      };

      await expect(
        calibrateAndWriteOutputs({
          snapshot: partialSnapshot,
          statsData: MINIMAL_STATS,
          outAbsPath: outPath,
          reportAbsPath: reportPath,
          minSlots: 15,
          reportMeta: {},
        }),
      ).rejects.toThrow(/Couverture insuffisante/);

      const after = await readFile(outPath, 'utf8');
      expect(after).toBe(sentinel);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('writes validated meta-weights.json and meta-report.md when >= minSlots succeed', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'poe2-meta-ci-ok-'));
    try {
      const outPath = join(dir, 'meta-weights.json');
      const reportPath = join(dir, 'meta-report.md');

      const snapshot: MetaSyncSnapshot = {
        version: 1,
        league: 'Conquerors of Wraeclast',
        collectedAt: '2026-12-15T00:00:00.000Z',
        slots: {
          'weapon.bow': {
            slot: 'weapon.bow',
            completed: true,
            highTierItems: [],
            lowTierItems: [],
          },
          'armour.boots': {
            slot: 'armour.boots',
            completed: true,
            highTierItems: [],
            lowTierItems: [],
          },
        },
      };

      const res = await calibrateAndWriteOutputs({
        snapshot,
        statsData: MINIMAL_STATS,
        outAbsPath: outPath,
        reportAbsPath: reportPath,
        minSlots: 2,
        reportMeta: {},
      });

      expect(res.weights.version).toBe(1);
      expect(res.weights.league).toBe('Conquerors of Wraeclast');
      const writtenJson = JSON.parse(await readFile(outPath, 'utf8')) as { version: number };
      expect(writtenJson.version).toBe(1);
      const writtenReport = await readFile(reportPath, 'utf8');
      expect(writtenReport).toContain('Conquerors of Wraeclast');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('resolves stratified, standard, and premium tier ranges and formats timestamped filenames', () => {
    expect(formatSnapshotTimestamp(new Date('2026-12-19T08:05:30.000Z'))).toBe('2026-12-19-0805');

    // Stratified mode splits main slots into 3–10 Classic + 10–50 Premium and keeps single band on low-ceiling slots
    expect(
      resolveSlotHighRange('weapon.bow', {
        highMinDiv: 3,
        premiumMinDiv: 10,
        highMaxDiv: 50,
        tier: 'stratified',
      }),
    ).toEqual({
      highMinDiv: 3,
      premiumMinDiv: 10,
      highMaxDiv: 50,
      stratified: true,
    });
    expect(
      resolveSlotHighRange('map.waystone', {
        highMinDiv: 3,
        premiumMinDiv: 10,
        highMaxDiv: 50,
        tier: 'stratified',
      }),
    ).toEqual({
      highMinDiv: 3,
      highMaxDiv: 50,
      stratified: false,
    });
    expect(
      resolveSlotHighRange('sanctum.relic', {
        highMinDiv: 3,
        premiumMinDiv: 10,
        highMaxDiv: 50,
        tier: 'stratified',
      }),
    ).toEqual({
      highMinDiv: 3,
      highMaxDiv: 50,
      stratified: false,
    });

    // Standard mode keeps caller range everywhere
    expect(resolveSlotHighRange('weapon.bow', { highMinDiv: 3, highMaxDiv: 50, tier: 'standard' })).toEqual({
      highMinDiv: 3,
      highMaxDiv: 50,
      stratified: false,
    });
    expect(resolveSlotHighRange('flask.life', { highMinDiv: 3, highMaxDiv: 50, tier: 'standard' })).toEqual({
      highMinDiv: 3,
      highMaxDiv: 50,
      stratified: false,
    });

    // Premium mode uses 10–50 div on main gear and 3–50 div on low-ceiling slots
    expect(resolveSlotHighRange('weapon.bow', { highMinDiv: 10, highMaxDiv: 50, tier: 'premium' })).toEqual({
      highMinDiv: 10,
      highMaxDiv: 50,
      stratified: false,
    });
    expect(resolveSlotHighRange('sanctum.relic', { highMinDiv: 10, highMaxDiv: 50, tier: 'premium' })).toEqual({
      highMinDiv: 3,
      highMaxDiv: 50,
      stratified: false,
    });
    expect(resolveSlotHighRange('flask.charm', { highMinDiv: 10, highMaxDiv: 50, tier: 'premium' })).toEqual({
      highMinDiv: 3,
      highMaxDiv: 50,
      stratified: false,
    });
    expect(resolveSlotHighRange('map.tablet', { highMinDiv: 10, highMaxDiv: 50, tier: 'premium' })).toEqual({
      highMinDiv: 3,
      highMaxDiv: 50,
      stratified: false,
    });
    expect(resolveSlotHighRange('flask.life', { highMinDiv: 10, highMaxDiv: 50, tier: 'premium' })).toEqual({
      highMinDiv: 3,
      highMaxDiv: 50,
      stratified: false,
    });
    expect(resolveSlotHighRange('flask.mana', { highMinDiv: 10, highMaxDiv: 50, tier: 'premium' })).toEqual({
      highMinDiv: 3,
      highMaxDiv: 50,
      stratified: false,
    });
  });

  it('discovers latest snapshots of the same league, skips old/merged/duplicate copies, and renders merge metadata in markdown', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'poe2-meta-latest-'));
    try {
      const nowMs = Date.parse('2026-12-20T12:00:00.000Z');
      const writeSnap = async (name: string, league: string, collectedAt: string) => {
        const snap: MetaSyncSnapshot = { version: 1, league, collectedAt, slots: {} };
        await writeFile(join(dir, name), JSON.stringify(snap), 'utf8');
      };

      await writeSnap('meta-sync-snapshot-conquerors-of-wraeclast-2026-12-19-1000.json', 'Conquerors of Wraeclast', '2026-12-19T10:00:00.000Z');
      // Copy "latest" with identical collectedAt must not be counted twice
      await writeSnap('meta-sync-snapshot-conquerors-of-wraeclast.json', 'Conquerors of Wraeclast', '2026-12-19T10:00:00.000Z');
      await writeSnap('meta-sync-snapshot-conquerors-of-wraeclast-2026-12-16-1000.json', 'Conquerors of Wraeclast', '2026-12-16T10:00:00.000Z');
      // Too old (20 days)
      await writeSnap('meta-sync-snapshot-conquerors-of-wraeclast-2026-11-30-1000.json', 'Conquerors of Wraeclast', '2026-11-30T10:00:00.000Z');
      // Different league
      await writeSnap('meta-sync-snapshot-standard-2026-12-19-1100.json', 'Standard', '2026-12-19T11:00:00.000Z');
      // Previous merged artifact must be ignored
      await writeSnap('meta-sync-snapshot-conquerors-of-wraeclast-merged.json', 'Conquerors of Wraeclast', '2026-12-19T12:00:00.000Z');

      const warnings: string[] = [];
      const found = await discoverLatestSnapshots(dir, 3, {
        league: 'Conquerors of Wraeclast',
        maxAgeDays: 14,
        nowMs,
        onWarning: (msg) => warnings.push(msg),
      });

      expect(found.league).toBe('Conquerors of Wraeclast');
      expect(found.snapshots).toHaveLength(2);
      expect(found.snapshots.map((s) => s.collectedAt)).toEqual([
        '2026-12-19T10:00:00.000Z',
        '2026-12-16T10:00:00.000Z',
      ]);
      expect(warnings.some((w) => w.includes('2026-11-30'))).toBe(true);

      const md = renderMetaCalibrationMarkdown(
        {
          league: 'Conquerors of Wraeclast',
          generatedAt: '2026-12-19T10:00:00.000Z',
          alpha: 0.4,
          minSupport: 13,
          epsilon: 0.05,
          totalHighItems: 160,
          totalLowItems: 160,
          snapshotCount: 2,
          snapshotDates: ['2026-12-16T10:00:00.000Z', '2026-12-19T10:00:00.000Z'],
          rawTotalItems: 340,
          duplicatesRemoved: 20,
          duplicateRatePct: 5.88,
          slots: [
            {
              slot: 'weapon.bow',
              highSampleSize: 160,
              lowSampleSize: 160,
              highRawSampleSize: 170,
              lowRawSampleSize: 170,
              highDuplicatesRemoved: 10,
              lowDuplicatesRemoved: 10,
              minSupportUsed: 13,
              statsAnalyzed: 8,
              topRising: [],
              topFalling: [],
              tagDeltas: [],
            },
          ],
        },
        { highMinDiv: 10, highMaxDiv: 50, lowMaxEx: 5, tier: 'premium' },
      );

      expect(md).toContain('Snapshots fusionnés** : 2');
      expect(md).toContain('2026-12-16T10:00:00.000Z');
      expect(md).toContain('2026-12-19T10:00:00.000Z');
      expect(md).toContain('20 / 340 items bruts (5.9%)');
      expect(md).toContain('10–50 div');
      expect(md).toContain('premium');
      expect(md).toContain('160H / 160L');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('uses 630s wait budget, 3500ms delay, and max 2 retries in --ci mode, with overrides and quota summary', () => {
    expect(resolveMetaSyncMaxWaitSec({})).toBe(90);
    expect(resolveMetaSyncMaxWaitSec({ ci: false })).toBe(90);
    expect(resolveMetaSyncMaxWaitSec({ ci: true })).toBe(630);
    expect(resolveMetaSyncMaxWaitSec({ ci: true, maxWaitSec: 240 })).toBe(240);
    expect(resolveMetaSyncMaxWaitSec({ ci: false, maxWaitSec: 180 })).toBe(180);

    expect(resolveMetaSyncDelayMs({})).toBe(2500);
    expect(resolveMetaSyncDelayMs({ ci: false })).toBe(2500);
    expect(resolveMetaSyncDelayMs({ ci: true })).toBe(3500);
    expect(resolveMetaSyncDelayMs({ ci: true, delayMs: 4200 })).toBe(4200);

    expect(resolveMetaSyncMax429Retries({ ci: true })).toBe(2);
    expect(resolveMetaSyncMax429Retries({ ci: false })).toBe(1);

    const budget = { used: 0, max: resolveMetaSyncMax429Retries({ ci: true }) };
    expect(consumeHttp429RetryBudget(budget)).toEqual({ allowed: true, attempt: 1, max: 2 });
    expect(consumeHttp429RetryBudget(budget)).toEqual({ allowed: true, attempt: 2, max: 2 });
    expect(consumeHttp429RetryBudget(budget)).toEqual({ allowed: false, attempt: 2, max: 2 });

    const guard = new RateLimitGuard({ now: () => 1_000_000 });
    guard.recordResponse(
      {
        status: 200,
        headers: {
          'x-rate-limit-policy': 'trade-fetch-request-limit',
          'x-rate-limit-rules': 'Ip',
          'x-rate-limit-ip': '50:300:600,1000:21600:10800',
          'x-rate-limit-ip-state': '16:300:0,16:21600:0',
        },
      },
      'trade-fetch-request-limit',
    );
    expect(formatFetchQuotaSummary(guard)).toBe('Quota fetch : 16/50 (300s) · 16/1000 (21600s)');

    expect(formatRateLimitWaitLog('trade-fetch-request-limit', 144_000)).toBe(
      'Pause rate-limit GGG (trade-fetch-request-limit) : attente 144s avant reprise...',
    );
    expect(formatRateLimitWaitLog('trade-search-request-limit', 5_000)).toContain('5s');

    expect(formatStartupAuthBanner(false)).toBe('Mode invité (sans POESESSID)');
    expect(formatStartupAuthBanner(true)).toBe('POESESSID fourni (vérification à la 1re requête...)');

    expect(formatVerifiedAuthStatusLog('connected')).toBe('Auth vérifiée : session Account active');
    expect(formatVerifiedAuthStatusLog('expired')).toBe(
      'Avertissement : POESESSID expiré ou ignoré par GGG (règles Ip uniquement) — poursuite en mode invité',
    );
    expect(formatVerifiedAuthStatusLog('none')).toBeUndefined();
    expect(formatVerifiedAuthStatusLog('configured')).toBeUndefined();

    expect(resolveGuestFetchCap({})).toBe(22);
    expect(resolveGuestFetchCap({ guestFetchCap: 18 })).toBe(18);
    expect(formatFetchProfileLog('guest', 22, 305, 'aucun POESESSID fourni')).toBe(
      'Profil fetch : invité anti-Cloudflare (plafond local 22/305s) — aucun POESESSID fourni',
    );
    expect(formatFetchProfileLog('account')).toBe(
      'Profil fetch : Account vérifié (plafond GGG 50/300s)',
    );
    expect(
      isCloudflareHidden429Error(
        new TradeClientError('fetch', 'HTTP 429 [Retry-After=600, server=cloudflare, cf-ray=abc]', 429),
      ),
    ).toBe(true);
    expect(
      isCloudflareHidden429Error(
        new TradeClientError(
          'fetch',
          'HTTP 429 [Retry-After=600, X-Rate-Limit-Ip=50:300:600, server=cloudflare]',
          429,
        ),
      ),
    ).toBe(false);
  });
});
