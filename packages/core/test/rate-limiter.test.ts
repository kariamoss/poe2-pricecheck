import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GUEST_FETCH_CAP,
  DEFAULT_GUEST_FETCH_PERIOD_SEC,
  RateLimitExceededError,
  RateLimitGuard,
  TradeClient,
  formatRateLimitDiagnosticHeaders,
  parseRateLimitTriplets,
  parseRetryAfterMs,
  resolveCiRateLimitHeadroom,
  type HttpTransport,
} from '@poe2-pricecheck/core';

function createFakeClock(initialMs = 1_000_000) {
  let currentMs = initialMs;
  const sleptMs: number[] = [];

  return {
    now: () => currentMs,
    sleep: async (ms: number) => {
      sleptMs.push(ms);
      currentMs += ms;
    },
    advance: (ms: number) => {
      currentMs += ms;
    },
    sleptMs,
  };
}

describe('parseRateLimitTriplets & parseRetryAfterMs', () => {
  it('parses single and multi-tier triplets and ignores malformed entries', () => {
    expect(parseRateLimitTriplets('12:6:60')).toEqual([
      { count: 12, periodSeconds: 6, restrictedSeconds: 60 },
    ]);
    expect(parseRateLimitTriplets('4:10:60, 12:60:120, bad, 1:0:0')).toEqual([
      { count: 4, periodSeconds: 10, restrictedSeconds: 60 },
      { count: 12, periodSeconds: 60, restrictedSeconds: 120 },
    ]);
    expect(parseRateLimitTriplets(undefined)).toEqual([]);
  });

  it('parses numeric and HTTP-date retry-after values', () => {
    const now = Date.UTC(2026, 0, 1, 12, 0, 0);
    expect(parseRetryAfterMs('4', now)).toBe(4000);
    expect(parseRetryAfterMs('1.5', now)).toBe(1500);
    expect(parseRetryAfterMs('Thu, 01 Jan 2026 12:00:05 GMT', now)).toBe(5000);
    expect(parseRetryAfterMs('Thu, 01 Jan 2026 11:59:50 GMT', now)).toBe(0);
    expect(parseRetryAfterMs('invalid', now)).toBeNull();
  });
});

describe('RateLimitGuard', () => {
  it('tracks multi-rule and multi-tier sliding windows and reports utilization', async () => {
    const clock = createFakeClock(100_000);
    const guard = new RateLimitGuard({ now: clock.now, sleep: clock.sleep });

    expect(guard.getBucketUtilization('trade-search')).toBe(0);

    guard.recordResponse({
      status: 200,
      headers: {
        'X-Rate-Limit-Policy': 'trade-search',
        'X-Rate-Limit-Rules': 'Ip, Account',
        'X-Rate-Limit-Ip': '4:10:60,10:60:120',
        'X-Rate-Limit-Ip-State': '2:10:0,5:60:0',
        'X-Rate-Limit-Account': '8:10:60',
        'X-Rate-Limit-Account-State': '6:10:0',
      },
    });

    // Ip short tier: 2/4 = 0.5, Ip long tier: 5/10 = 0.5, Account: 6/8 = 0.75
    expect(guard.getBucketUtilization('trade-search')).toBeCloseTo(0.75, 5);

    // Advance 10s so the 10s windows expire, while the 60s Ip tier (5/10 = 0.5) stays active
    clock.advance(10_000);
    expect(guard.getBucketUtilization('trade-search')).toBeCloseTo(0.5, 5);

    // Advance another 50s -> 60s window also expires
    clock.advance(50_000);
    expect(guard.getBucketUtilization('trade-search')).toBe(0);
  });

  it('waits within maxWaitMs + 500ms safety margin when sliding window is full', async () => {
    const clock = createFakeClock(50_000);
    const guard = new RateLimitGuard({
      maxWaitMs: 5000,
      safetyMarginMs: 500,
      now: clock.now,
      sleep: clock.sleep,
    });

    // Window 2:4:60 -> 2 hits per 4s
    guard.recordResponse({
      status: 200,
      headers: {
        'x-rate-limit-policy': 'trade-fetch',
        'x-rate-limit-rules': 'Ip',
        'x-rate-limit-ip': '2:4:60',
        'x-rate-limit-ip-state': '1:4:0',
      },
    });

    // 2nd hit at t = 51_000 (allowed immediately)
    clock.advance(1000);
    await guard.acquire('trade-fetch');
    expect(clock.sleptMs).toEqual([]);
    expect(guard.getBucketUtilization('trade-fetch')).toBe(1);

    // 3rd hit at t = 51_500: oldest hit was at 50_000, expires at 54_000 -> base wait = 2500ms <= 5000ms
    // Must sleep 2500 + 500ms safety margin = 3000ms
    clock.advance(500);
    await guard.acquire('trade-fetch');
    expect(clock.sleptMs).toEqual([3000]);
    expect(clock.now()).toBe(54_500);
  });

  it('trips 428 RateLimitExceededError when sliding window wait exceeds 5000ms', async () => {
    const clock = createFakeClock(200_000);
    const guard = new RateLimitGuard({
      maxWaitMs: 5000,
      safetyMarginMs: 500,
      now: clock.now,
      sleep: clock.sleep,
    });

    guard.recordResponse({
      status: 200,
      headers: {
        'x-rate-limit-policy': 'trade-search',
        'x-rate-limit-rules': 'Ip',
        'x-rate-limit-ip': '2:10:60',
        'x-rate-limit-ip-state': '2:10:0',
      },
    });

    // At t=201_000, remaining wait is 9000ms (> 5000ms) -> immediate 428 without sleeping
    clock.advance(1000);
    let caught: unknown;
    try {
      await guard.acquire('trade-search');
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(RateLimitExceededError);
    const err = caught as RateLimitExceededError;
    expect(err.status).toBe(428);
    expect(err.policy).toBe('trade-search');
    expect(err.rule).toBe('Ip');
    expect(err.retryAfterMs).toBe(9500);
    expect(clock.sleptMs).toEqual([]);
  });

  it('honors retry-after header within budget and trips above 5s', async () => {
    const clock = createFakeClock(300_000);
    const guard = new RateLimitGuard({
      maxWaitMs: 5000,
      safetyMarginMs: 500,
      now: clock.now,
      sleep: clock.sleep,
    });

    guard.recordResponse(
      {
        status: 429,
        headers: {
          'retry-after': '3',
        },
      },
      'trade-data',
    );

    expect(guard.getBucketUtilization('trade-data')).toBe(1);
    await guard.acquire('trade-data');
    expect(clock.sleptMs).toEqual([3500]);
    expect(guard.getBucketUtilization('trade-data')).toBe(0);

    // Retry-After: 8 -> exceeds maxWaitMs=5000 -> throws 428
    guard.recordResponse(
      {
        status: 429,
        headers: {
          'retry-after': '8',
        },
      },
      'trade-data',
    );

    await expect(guard.acquire('trade-data')).rejects.toMatchObject({
      status: 428,
      policy: 'trade-data',
      retryAfterMs: 8500,
    });
  });

  it('trips 428 immediately when state triplet reports an active restriction > 5s', async () => {
    const clock = createFakeClock(400_000);
    const guard = new RateLimitGuard({ now: clock.now, sleep: clock.sleep });

    guard.recordResponse({
      status: 429,
      headers: {
        'x-rate-limit-policy': 'trade-search',
        'x-rate-limit-rules': 'Ip',
        'x-rate-limit-ip': '12:6:60',
        'x-rate-limit-ip-state': '13:6:60',
      },
    });

    expect(guard.getBucketUtilization('trade-search')).toBe(1);
    await expect(guard.acquire('trade-search')).rejects.toMatchObject({
      status: 428,
      retryAfterMs: 60500,
    });
  });

  it('serializes concurrent acquires and wraps HttpTransport cleanly', async () => {
    const clock = createFakeClock(500_000);
    const guard = new RateLimitGuard({
      maxWaitMs: 5000,
      safetyMarginMs: 500,
      now: clock.now,
      sleep: clock.sleep,
    });

    // Pre-seed limit 2:4:60 with 1 hit used
    guard.recordResponse({
      status: 200,
      headers: {
        'x-rate-limit-policy': 'wrapped',
        'x-rate-limit-rules': 'Ip',
        'x-rate-limit-ip': '2:4:60',
        'x-rate-limit-ip-state': '1:4:0',
      },
    });

    let calls = 0;
    const transport: HttpTransport = {
      async request() {
        calls++;
        return {
          status: 200,
          headers: {
            'x-rate-limit-policy': 'wrapped',
            'x-rate-limit-rules': 'Ip',
            'x-rate-limit-ip': '2:4:60',
            'x-rate-limit-ip-state': `${Math.min(2, calls + 1)}:4:0`,
          },
          body: '{}',
        };
      },
    };

    const guarded = guard.wrapTransport(transport, () => 'wrapped');

    // Fire 2 concurrent requests when 1/2 slot is already used:
    // 1st uses slot 2 immediately; 2nd must wait 4000 + 500 = 4500ms!
    await Promise.all([
      guarded.request({ method: 'GET', url: 'https://example.com/1' }),
      guarded.request({ method: 'GET', url: 'https://example.com/2' }),
    ]);

    expect(calls).toBe(2);
    expect(clock.sleptMs).toEqual([4500]);
  });

  it('syncs out-of-band server hits via Math.max(localHits, serverHits) across short and long tiers', async () => {
    const clock = createFakeClock(600_000);
    const guard = new RateLimitGuard({ now: clock.now, sleep: clock.sleep });

    // Local client only sent 1 request, while in-game market/browser used more
    await guard.acquire('trade-search-request-limit');
    guard.recordResponse(
      {
        status: 200,
        headers: {
          'x-rate-limit-policy': 'trade-search-request-limit',
          'x-rate-limit-rules': 'Ip,Account',
          'x-rate-limit-ip': '8:10:60,30:300:600',
          'x-rate-limit-ip-state': '4:10:0,22:300:0',
          'x-rate-limit-account': '12:60:60,40:21600:600',
          'x-rate-limit-account-state': '5:60:0,19:21600:0',
        },
      },
      'trade-search-request-limit',
    );

    const status = guard.getAggregateStatus(['trade-search-request-limit']);
    // Worst utilization: 22/30 = 0.7333... (ip 300s tier)
    expect(status.maxUtilization).toBeCloseTo(22 / 30, 3);
    expect(status.tiers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ rule: 'Ip', hits: 4, maxHits: 8, periodSeconds: 10 }),
        expect.objectContaining({ rule: 'Ip', hits: 22, maxHits: 30, periodSeconds: 300 }),
        expect.objectContaining({ rule: 'Account', hits: 5, maxHits: 12, periodSeconds: 60 }),
        expect.objectContaining({ rule: 'Account', hits: 19, maxHits: 40, periodSeconds: 21600 }),
      ]),
    );
  });

  it('persists sliding window hitTimestamps across long windows (300s / 21600s) in exportState/importState', async () => {
    const t0 = 1_000_000;
    const clock = createFakeClock(t0);
    const guard1 = new RateLimitGuard({ now: clock.now, sleep: clock.sleep });

    guard1.recordResponse(
      {
        status: 200,
        headers: {
          'x-rate-limit-policy': 'trade-search-request-limit',
          'x-rate-limit-rules': 'Ip',
          'x-rate-limit-ip': '8:10:60,20:300:600',
          'x-rate-limit-ip-state': '2:10:0,14:300:0',
        },
      },
      'trade-search-request-limit',
    );

    const exported = guard1.exportState();
    // Advance clock by 60s (short 10s window expires, 300s long window remains active!)
    clock.advance(60_000);
    const guard2 = new RateLimitGuard({ now: clock.now, sleep: clock.sleep });
    guard2.importState(exported);

    const restoredStatus = guard2.getAggregateStatus(['trade-search-request-limit']);
    const shortTier = restoredStatus.tiers.find((t) => t.periodSeconds === 10);
    const longTier = restoredStatus.tiers.find((t) => t.periodSeconds === 300);
    expect(shortTier?.hits).toBe(0);
    expect(longTier?.hits).toBe(14);
    expect(restoredStatus.maxUtilization).toBeCloseTo(14 / 20, 3);
  });

  it('enforces headroom = 1 on tiers with maxHits >= 3 to block locally before a 429 600s ban', async () => {
    const clock = createFakeClock(2_000_000);
    const guard = new RateLimitGuard({
      maxWaitMs: 5000,
      safetyMarginMs: 500,
      now: clock.now,
      sleep: clock.sleep,
    });

    // Long tier limit 10 hits / 300s -> headroom=1 saturates at 9 hits!
    guard.recordResponse(
      {
        status: 200,
        headers: {
          'x-rate-limit-policy': 'trade-search-request-limit',
          'x-rate-limit-rules': 'Ip',
          'x-rate-limit-ip': '10:300:600',
          'x-rate-limit-ip-state': '9:300:0',
        },
      },
      'trade-search-request-limit',
    );

    // Must NOT wait slightly past 5s or slip through as 10th request: reject immediately with 428
    await expect(guard.acquire('trade-search-request-limit')).rejects.toMatchObject({
      status: 428,
      policy: 'trade-search-request-limit',
    });
  });

  it('invokes onWait and waits cleanly for a 144s GGG fetch window under a 330s budget', async () => {
    const clock = createFakeClock(5_000_000);
    const waitEvents: Array<{ policy: string; waitMs: number; rule?: string }> = [];
    const guard = new RateLimitGuard({
      maxWaitMs: 330_000,
      safetyMarginMs: 500,
      now: clock.now,
      sleep: clock.sleep,
      onWait: (info) => waitEvents.push(info),
    });

    guard.recordResponse(
      {
        status: 200,
        headers: {
          'x-rate-limit-policy': 'trade-fetch-request-limit',
          'x-rate-limit-rules': 'Ip',
          'x-rate-limit-ip': '50:300:600',
          'x-rate-limit-ip-state': '49:300:0',
        },
      },
      'trade-fetch-request-limit',
    );
    // Advance 156s so remaining window is ~144s
    clock.advance(156_000);

    await guard.acquire('trade-fetch-request-limit');

    expect(waitEvents).toHaveLength(1);
    expect(waitEvents[0]!.policy).toBe('trade-fetch-request-limit');
    expect(waitEvents[0]!.rule).toBe('Ip');
    expect(waitEvents[0]!.waitMs).toBeGreaterThanOrEqual(144_000);
    expect(clock.sleptMs).toHaveLength(1);
  });

  it('applies adaptive CI headroom (4 on maxHits >= 20, 2 on smaller tiers >= 3) without deadlocking', async () => {
    expect(resolveCiRateLimitHeadroom(50)).toBe(4);
    expect(resolveCiRateLimitHeadroom(20)).toBe(4);
    expect(resolveCiRateLimitHeadroom(10)).toBe(2);
    expect(resolveCiRateLimitHeadroom(3)).toBe(2);
    expect(resolveCiRateLimitHeadroom(1)).toBe(0);

    const clock = createFakeClock(7_000_000);
    const guard = new RateLimitGuard({
      maxWaitMs: 5_000,
      headroomResolver: resolveCiRateLimitHeadroom,
      now: clock.now,
      sleep: clock.sleep,
    });

    // 46 hits on 50:300:600 saturates CI effectiveMaxHits (50 - 4 = 46)
    guard.recordResponse(
      {
        status: 200,
        headers: {
          'x-rate-limit-policy': 'trade-fetch-request-limit',
          'x-rate-limit-rules': 'Ip',
          'x-rate-limit-ip': '50:300:600',
          'x-rate-limit-ip-state': '46:300:0',
        },
      },
      'trade-fetch-request-limit',
    );
    await expect(guard.acquire('trade-fetch-request-limit')).rejects.toMatchObject({
      status: 428,
      policy: 'trade-fetch-request-limit',
    });

    // 8 hits on 10:60:600 saturates CI effectiveMaxHits (10 - 2 = 8)
    guard.recordResponse(
      {
        status: 200,
        headers: {
          'x-rate-limit-policy': 'trade-search-request-limit',
          'x-rate-limit-rules': 'Ip',
          'x-rate-limit-ip': '10:60:600',
          'x-rate-limit-ip-state': '8:60:0',
        },
      },
      'trade-search-request-limit',
    );
    await expect(guard.acquire('trade-search-request-limit')).rejects.toMatchObject({
      status: 428,
      policy: 'trade-search-request-limit',
    });
  });

  it('includes allowlisted rate-limit/proxy headers in HTTP 429 errors without exposing cookies', async () => {
    const formatted = formatRateLimitDiagnosticHeaders({
      'Retry-After': '600',
      'X-Rate-Limit-Policy': 'trade-fetch-request-limit',
      'X-Rate-Limit-Rules': 'Ip',
      'X-Rate-Limit-Ip': '50:300:600,1000:21600:10800',
      'X-Rate-Limit-Ip-State': '50:300:600,52:21600:0',
      'X-Rate-Limit-Account-State': '1:60:0',
      server: 'cloudflare',
      'cf-ray': 'abc123-AMS',
      cookie: 'POESESSID=super-secret-value',
      authorization: 'Bearer secret-token',
    });

    expect(formatted).toContain('Retry-After=600');
    expect(formatted).toContain('X-Rate-Limit-Policy=trade-fetch-request-limit');
    expect(formatted).toContain('X-Rate-Limit-Rules=Ip');
    expect(formatted).toContain('X-Rate-Limit-Ip=50:300:600,1000:21600:10800');
    expect(formatted).toContain('X-Rate-Limit-Ip-State=50:300:600,52:21600:0');
    expect(formatted).toContain('X-Rate-Limit-Account-State=1:60:0');
    expect(formatted).toContain('server=cloudflare');
    expect(formatted).toContain('cf-ray=abc123-AMS');
    expect(formatted).not.toContain('super-secret-value');
    expect(formatted).not.toContain('secret-token');
    expect(formatted.toLowerCase()).not.toContain('cookie');

    const clock = createFakeClock(9_000_000);
    const guard = new RateLimitGuard({ maxWaitMs: 0, now: clock.now, sleep: clock.sleep });
    const client = new TradeClient({
      rateLimiter: guard,
      max429RetryWaitMs: 0,
      transport: {
        async request() {
          return {
            status: 429,
            body: JSON.stringify({ error: { code: 3, message: 'Rate limit exceeded' } }),
            headers: {
              'retry-after': '600',
              'x-rate-limit-policy': 'trade-fetch-request-limit',
              'x-rate-limit-rules': 'Ip',
              'x-rate-limit-ip': '50:300:600',
              'x-rate-limit-ip-state': '50:300:600',
              server: 'cloudflare',
              'cf-ray': 'xyz789-CDG',
            },
          };
        },
      },
    });

    await expect(client.fetchBatch('q1', ['id1'], 'securable')).rejects.toThrow(
      /Retry-After=600.*X-Rate-Limit-Ip-State=50:300:600.*cf-ray=xyz789-CDG/,
    );
  });

  it('enforces synthetic 22/305s guest cap on trade-fetch-request-limit without long waits before the 23rd hit', async () => {
    const clock = createFakeClock(10_000_000);
    const guard = new RateLimitGuard({
      maxWaitMs: 630_000,
      safetyMarginMs: 500,
      now: clock.now,
      sleep: clock.sleep,
    });

    guard.setSyntheticCap('trade-fetch-request-limit', {
      maxHits: DEFAULT_GUEST_FETCH_CAP,
      periodSeconds: DEFAULT_GUEST_FETCH_PERIOD_SEC,
      rule: 'guest-cf-cap',
    });

    // First 22 fetches pass immediately with zero wait
    for (let i = 0; i < 22; i++) {
      await guard.acquire('trade-fetch-request-limit');
      clock.advance(1000);
    }
    expect(clock.sleptMs).toEqual([]);

    // 23rd fetch waits for the remaining ~283s of the 305s window instead of triggering Cloudflare 429
    await guard.acquire('trade-fetch-request-limit');
    expect(clock.sleptMs).toHaveLength(1);
    expect(clock.sleptMs[0]).toBeGreaterThanOrEqual(283_000);
    expect(clock.sleptMs[0]).toBeLessThanOrEqual(285_000);
  });

  it('seeds synthetic 22/305s cap from prior server hits when activated dynamically after an expired POESESSID', async () => {
    const clock = createFakeClock(20_000_000);
    const guard = new RateLimitGuard({
      maxWaitMs: 630_000,
      safetyMarginMs: 500,
      now: clock.now,
      sleep: clock.sleep,
    });

    // Simulate 18 fetches already sent in the current window before auth was detected expired
    guard.recordResponse(
      {
        status: 200,
        headers: {
          'x-rate-limit-policy': 'trade-fetch-request-limit',
          'x-rate-limit-rules': 'Ip',
          'x-rate-limit-ip': '50:300:600',
          'x-rate-limit-ip-state': '18:300:0',
        },
      },
      'trade-fetch-request-limit',
    );

    guard.setSyntheticCap('trade-fetch-request-limit', {
      maxHits: 22,
      periodSeconds: 305,
      rule: 'guest-cf-cap',
    });

    // Only 4 more fetches pass immediately (18 + 4 = 22)
    for (let i = 0; i < 4; i++) {
      await guard.acquire('trade-fetch-request-limit');
    }
    expect(clock.sleptMs).toEqual([]);

    // The 5th post-switch fetch (23rd overall) sleeps for the rest of the 305s window
    await guard.acquire('trade-fetch-request-limit');
    expect(clock.sleptMs).toHaveLength(1);
    expect(clock.sleptMs[0]).toBeGreaterThanOrEqual(300_000);
  });
});
