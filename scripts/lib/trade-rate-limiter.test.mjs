import { describe, expect, it } from 'vitest';
import {
  TradeRateLimiter,
  extract429WaitSeconds,
  parseGggRateLimitHeaders,
} from './trade-rate-limiter.mjs';

describe('TradeRateLimiter (multi-window GGG headers & 429 cooldown)', () => {
  it('parses multi-window GGG headers (5:10:60,15:60:300) across distinct rules', () => {
    const parsed = parseGggRateLimitHeaders({
      'X-Rate-Limit-Policy': 'trade-search-request-limit',
      'X-Rate-Limit-Rules': 'Ip,Account',
      'X-Rate-Limit-Ip': '5:10:60,15:60:300',
      'X-Rate-Limit-Ip-State': '4:10:0,12:60:0',
      'X-Rate-Limit-Account': '8:10:60',
      'X-Rate-Limit-Account-State': '3:10:0',
    });

    expect(parsed.policy).toBe('trade-search-request-limit');
    expect(parsed.maxActivePenaltySec).toBe(0);
    expect(parsed.rules).toHaveLength(2);
    expect(parsed.rules[0].windows).toEqual([
      { rule: 'Ip', maxHits: 5, periodSec: 10, penaltySec: 60, serverHits: 4, activePenaltySec: 0 },
      { rule: 'Ip', maxHits: 15, periodSec: 60, penaltySec: 300, serverHits: 12, activePenaltySec: 0 },
    ]);
    expect(parsed.rules[1].windows[0]).toMatchObject({
      rule: 'Account',
      maxHits: 8,
      periodSec: 10,
      serverHits: 3,
    });
  });

  it('proactively waits before exceeding maxHits - 1 on both short and long windows', async () => {
    let clock = 1_000_000;
    const sleeps = [];
    const logs = [];
    const limiter = new TradeRateLimiter({
      now: () => clock,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
      logger: (msg) => logs.push(msg),
    });

    // Server reports 4/5 hits on 10s window -> safety threshold (maxHits - 1 = 4) reached!
    limiter.recordResponse('trade-search-request-limit', {
      status: 200,
      headers: {
        'x-rate-limit-policy': 'trade-search-request-limit',
        'x-rate-limit-rules': 'Ip',
        'x-rate-limit-ip': '5:10:60,15:60:300',
        'x-rate-limit-ip-state': '4:10:0,4:60:0',
      },
    });

    const waitInfo = limiter.getWaitInfo('trade-search-request-limit', clock);
    expect(waitInfo.waitMs).toBe(11_500); // 10s window + 1.5s margin

    await limiter.waitAndReserve('trade-search-request-limit');
    expect(sleeps).toEqual([11_500]);
    expect(logs.some((l) => l.includes('Waiting') && l.includes('trade-search-request-limit'))).toBe(true);

    // Distinct fetch bucket is unaffected by search bucket window
    const fetchWait = limiter.getWaitInfo('trade-fetch-request-limit', clock);
    expect(fetchWait.waitMs).toBe(0);
  });

  it('extracts 429 wait seconds by priority: Retry-After > state penalty > JSON body > exponential fallback', () => {
    // 1) Retry-After wins
    expect(
      extract429WaitSeconds(
        {
          status: 429,
          headers: {
            'retry-after': '105',
            'x-rate-limit-rules': 'Ip',
            'x-rate-limit-ip-state': '6:10:60',
          },
          body: JSON.stringify({ error: { message: 'Rate limit exceeded. Please wait 45 seconds' } }),
        },
        0,
      ),
    ).toEqual({ seconds: 105, source: 'retry-after' });

    // 2) activePenaltySec in state header
    expect(
      extract429WaitSeconds(
        {
          status: 429,
          headers: {
            'x-rate-limit-rules': 'Ip',
            'x-rate-limit-ip-state': '5:10:0,16:60:180',
          },
          body: JSON.stringify({ error: { message: 'Please wait 45 seconds' } }),
        },
        0,
      ),
    ).toEqual({ seconds: 180, source: 'state-penalty' });

    // 3) JSON body message ("Please wait 105 seconds")
    expect(
      extract429WaitSeconds(
        {
          status: 429,
          headers: {},
          body: JSON.stringify({ error: { message: 'Rate limit exceeded; Please wait 105 seconds' } }),
        },
        0,
      ),
    ).toEqual({ seconds: 105, source: 'body-message' });

    // 4) Exponential backoff (30s, 60s, 120s) — never 5s hardcoded
    expect(extract429WaitSeconds({ status: 429, headers: {}, body: '' }, 0)).toEqual({
      seconds: 30,
      source: 'exponential-backoff',
    });
    expect(extract429WaitSeconds({ status: 429, headers: {}, body: '' }, 1)).toEqual({
      seconds: 60,
      source: 'exponential-backoff',
    });
    expect(extract429WaitSeconds({ status: 429, headers: {}, body: '' }, 2)).toEqual({
      seconds: 120,
      source: 'exponential-backoff',
    });
  });

  it('sets global bucket cooldown on HTTP 429 and retries same request after waitSec + 2s', async () => {
    let clock = 5_000_000;
    const sleeps = [];
    const limiter = new TradeRateLimiter({
      now: () => clock,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
      logger: () => {},
    });

    let calls = 0;
    const resp = await limiter.execute(
      'trade-search-request-limit',
      async () => {
        calls++;
        if (calls === 1) {
          return {
            status: 429,
            headers: { 'x-rate-limit-policy': 'trade-search-request-limit' },
            body: JSON.stringify({ error: { message: 'Please wait 105 seconds' } }),
          };
        }
        return {
          status: 200,
          headers: {
            'x-rate-limit-policy': 'trade-search-request-limit',
            'x-rate-limit-rules': 'Ip',
            'x-rate-limit-ip': '5:10:60',
            'x-rate-limit-ip-state': '1:10:0',
          },
          body: '{"ok":true}',
        };
      },
      { maxAttempts: 3, label: 'armour.boots' },
    );

    expect(calls).toBe(2);
    expect(resp.status).toBe(200);
    // Exact wait: 105s + 2s safety margin = 107_000ms
    expect(sleeps[0]).toBe(107_000);
  });

  it('persists and restores active cooldowns across runs via exportState / importState', () => {
    let clock = 2_000_000;
    const first = new TradeRateLimiter({ now: () => clock, logger: () => {} });
    first.recordResponse('trade-search-request-limit', {
      status: 429,
      headers: { 'retry-after': '90' },
      body: '',
    });

    const exported = first.exportState();
    clock += 10_000; // 10s elapsed

    const second = new TradeRateLimiter({ now: () => clock, logger: () => {} });
    second.importState(exported);
    const waitInfo = second.getWaitInfo('trade-search-request-limit', clock);
    expect(waitInfo.waitMs).toBe(82_000); // 90s + 2s - 10s elapsed
  });
});
