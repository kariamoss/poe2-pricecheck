import { describe, expect, it } from 'vitest';
import type { RateLimitSnapshot } from '../src/services/pricecheck-service.js';
import {
  buildRateLimitPresentation,
  computeDecayedRateLimit,
  formatRateLimitPeriod,
} from '../src/utils/rate-limit-display.js';

describe('rate-limit-display local decay, thresholds, and French tooltip', () => {
  const BASE_TIME = Date.UTC(2026, 11, 16, 12, 0, 0);

  it('formats time windows in human-readable French', () => {
    expect(formatRateLimitPeriod(4)).toBe('4s');
    expect(formatRateLimitPeriod(10)).toBe('10s');
    expect(formatRateLimitPeriod(12)).toBe('12s');
    expect(formatRateLimitPeriod(60)).toBe('1 min');
    expect(formatRateLimitPeriod(300)).toBe('5 min');
    expect(formatRateLimitPeriod(21600)).toBe('6 h');
  });

  it('decays short windows (10s) to 0 after expiration while keeping longer windows (60s/300s/21600s)', () => {
    const snapshot: RateLimitSnapshot = {
      searchUtilization: 0.4,
      fetchUtilization: 0.2,
      maxUtilization: 0.4,
      cooldownMs: 0,
      capturedAtMs: BASE_TIME,
      lastHttpAtMs: BASE_TIME,
      tiers: [
        {
          policy: 'trade-search-request-limit',
          rule: 'Ip',
          hits: 2,
          maxHits: 5,
          periodSeconds: 10,
          restrictedSeconds: 60,
          utilization: 0.4,
          restrictedRemainingMs: 0,
        },
        {
          policy: 'trade-search-request-limit',
          rule: 'Ip',
          hits: 2,
          maxHits: 12,
          periodSeconds: 60,
          restrictedSeconds: 60,
          utilization: 2 / 12,
          restrictedRemainingMs: 0,
        },
        {
          policy: 'trade-fetch-request-limit',
          rule: 'Ip',
          hits: 1,
          maxHits: 6,
          periodSeconds: 4,
          restrictedSeconds: 10,
          utilization: 1 / 6,
          restrictedRemainingMs: 0,
        },
        {
          policy: 'trade-fetch-request-limit',
          rule: 'Ip',
          hits: 6,
          maxHits: 50,
          periodSeconds: 21600,
          restrictedSeconds: 600,
          utilization: 6 / 50,
          restrictedRemainingMs: 0,
        },
      ],
    };

    // At t = +2s: all buckets remain active, 2/5 on 10s = 40%
    const t2 = buildRateLimitPresentation(snapshot, BASE_TIME + 2000, undefined, undefined, 'fr');
    expect(t2.level).toBe('ok');
    expect(t2.displayText).toBe('API');
    expect(t2.tooltip).not.toContain('ip ');
    expect(t2.tooltip).toContain('API Trade2 disponible (3/5 recherches restantes sur 10s)');
    expect(t2.tooltip).toContain('Recherches : 2/5 (10s) · 2/12 (1 min)');
    expect(t2.tooltip).toContain('Détails : 1/6 (4s) · 6/50 (6 h)');

    // At t = +5s: 4s fetch window expired to 0/6, 10s search window still 2/5
    const t5 = computeDecayedRateLimit(snapshot, BASE_TIME + 5000);
    expect(t5.tiers.find((t) => t.periodSeconds === 4)?.hits).toBe(0);
    expect(t5.tiers.find((t) => t.periodSeconds === 10)?.hits).toBe(2);

    // At t = +10s: 10s search window expired to 0/5; 60s and 6h windows remain active
    const t10 = computeDecayedRateLimit(snapshot, BASE_TIME + 10_000);
    expect(t10.tiers.find((t) => t.periodSeconds === 10)?.hits).toBe(0);
    expect(t10.tiers.find((t) => t.periodSeconds === 60)?.hits).toBe(2);
    expect(t10.tiers.find((t) => t.periodSeconds === 21600)?.hits).toBe(6);
    expect(t10.maxUtilization).toBeCloseTo(2 / 12, 5);

    // At t = +21600s: everything is 0 and no active counters remain
    const tEnd = computeDecayedRateLimit(snapshot, BASE_TIME + 21_600_000);
    expect(tEnd.maxUtilization).toBe(0);
    expect(tEnd.hasActiveCounters).toBe(false);
  });

  it('renders amber percentage at 50%-79% and red state at >=80% or active cooldown', () => {
    const amberSnap: RateLimitSnapshot = {
      searchUtilization: 0.6,
      fetchUtilization: 0.2,
      maxUtilization: 0.6,
      cooldownMs: 0,
      capturedAtMs: BASE_TIME,
      lastHttpAtMs: BASE_TIME,
      tiers: [
        {
          policy: 'trade-search-request-limit',
          rule: 'Ip',
          hits: 3,
          maxHits: 5,
          periodSeconds: 10,
          restrictedSeconds: 60,
          utilization: 0.6,
          restrictedRemainingMs: 0,
        },
      ],
    };
    const amberPres = buildRateLimitPresentation(amberSnap, BASE_TIME + 1000, undefined, undefined, 'fr');
    expect(amberPres.level).toBe('warn');
    expect(amberPres.displayText).toBe('60%');
    expect(amberPres.tooltip).toContain('API Trade2 disponible (2/5 recherches restantes sur 10s)');

    const critSnap: RateLimitSnapshot = {
      ...amberSnap,
      searchUtilization: 0.8,
      maxUtilization: 0.8,
      tiers: [
        {
          policy: 'trade-search-request-limit',
          rule: 'Ip',
          hits: 4,
          maxHits: 5,
          periodSeconds: 10,
          restrictedSeconds: 60,
          utilization: 0.8,
          restrictedRemainingMs: 0,
        },
      ],
    };
    const critPres = buildRateLimitPresentation(critSnap, BASE_TIME + 3000, undefined, undefined, 'fr');
    expect(critPres.level).toBe('crit');
    expect(critPres.displayText).toBe('4/5');
    expect(critPres.tooltip).toContain('Quota presque atteint — attendre 7 s');

    const cooldownSnap: RateLimitSnapshot = {
      ...critSnap,
      maxUtilization: 1,
      cooldownMs: 4000,
    };
    const cdPres = buildRateLimitPresentation(cooldownSnap, BASE_TIME + 100, undefined, undefined, 'fr');
    expect(cdPres.level).toBe('crit');
    expect(cdPres.displayText).toBe('Pause 4s');
    expect(cdPres.tooltip).toContain('Quota presque atteint — attendre 4 s');
  });

  it('includes Mode invité in API tooltip when authStatus is none', () => {
    const snap: RateLimitSnapshot = {
      searchUtilization: 0,
      fetchUtilization: 0,
      maxUtilization: 0,
      cooldownMs: 0,
      authStatus: 'none',
    };
    const guestPres = buildRateLimitPresentation(snap, BASE_TIME, undefined, undefined, 'fr');
    expect(guestPres.tooltip).toContain('Mode invité');

    const connectedPres = buildRateLimitPresentation(snap, BASE_TIME, undefined, 'connected', 'fr');
    expect(connectedPres.tooltip).not.toContain('Mode invité');
  });
});
