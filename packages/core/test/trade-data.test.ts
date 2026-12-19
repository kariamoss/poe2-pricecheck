import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  MemoryCacheStorage,
  RateLimitGuard,
  TradeDataLoader,
  type HttpRequest,
  type HttpTransport,
} from '@poe2-pricecheck/core';
import { JsonFileCacheStorage } from '@poe2-pricecheck/core/node';

describe('TradeDataLoader', () => {
  it('loads all 4 Trade2 endpoints, respects 24h TTL, and revalidates via ETag / 304', async () => {
    let nowMs = 1_000_000;
    const requests: HttpRequest[] = [];
    let return304 = false;

    const transport: HttpTransport = {
      async request(req) {
        requests.push(req);
        if (return304 && req.headers?.['if-none-match']) {
          return {
            status: 304,
            headers: { etag: req.headers['if-none-match'] },
            body: '',
          };
        }

        const endpoint = req.url.split('/').pop()!;
        const payloads: Record<string, unknown[]> = {
          leagues: [{ id: 'Conquerors of Wraeclast', realm: 'poe2', text: 'Conquerors of Wraeclast' }],
          stats: [{ id: 'explicit', label: 'Explicit', entries: [{ id: 'explicit.stat_1', text: '+1', type: 'explicit' }] }],
          items: [{ id: 'bow', label: 'Bows', entries: [{ type: 'Shortbow', text: 'Shortbow' }] }],
          static: [{ id: 'Currency', label: 'Currency', entries: [{ id: 'exalted', text: 'Exalted Orb' }] }],
        };

        return {
          status: 200,
          headers: {
            etag: `"etag-${endpoint}"`,
            'x-rate-limit-policy': 'trade-data',
            'x-rate-limit-rules': 'Ip',
            'x-rate-limit-ip': '20:10:60',
            'x-rate-limit-ip-state': '1:10:0',
          },
          body: JSON.stringify({ result: payloads[endpoint] }),
        };
      },
    };

    const loader = new TradeDataLoader({
      transport,
      cache: new MemoryCacheStorage(),
      rateLimiter: new RateLimitGuard({ now: () => nowMs }),
      now: () => nowMs,
    });

    // 1. Initial load fetches all 4 endpoints
    const first = await loader.loadAll();
    expect(requests).toHaveLength(4);
    expect(first.sources).toEqual({
      leagues: 'network',
      stats: 'network',
      items: 'network',
      static: 'network',
    });
    expect(first.data.leagues).toHaveLength(1);
    expect(first.data.stats[0]?.entries).toHaveLength(1);

    // 2. Within 24h TTL -> pure cache hits, zero network requests
    nowMs += 12 * 60 * 60 * 1000;
    const second = await loader.loadAll();
    expect(requests).toHaveLength(4);
    expect(second.sources).toEqual({
      leagues: 'cache',
      stats: 'cache',
      items: 'cache',
      static: 'cache',
    });

    // 3. Past 24h TTL -> sends If-None-Match and refreshes TTL on 304 Not Modified
    nowMs += 13 * 60 * 60 * 1000;
    return304 = true;
    const third = await loader.loadLeagues();
    expect(third.source).toBe('not-modified');
    expect(third.data).toEqual(first.data.leagues);
    expect(requests[4]?.headers?.['if-none-match']).toBe('"etag-leagues"');
  });

  it('loads all 4 Trade2 endpoints in parallel inside loadAll()', async () => {
    let inFlight = 0;
    let peakInFlight = 0;
    const pendingResolvers: Array<() => void> = [];

    const transport: HttpTransport = {
      request(req) {
        inFlight++;
        peakInFlight = Math.max(peakInFlight, inFlight);
        const endpoint = req.url.split('/').pop()!;
        const payloads: Record<string, unknown[]> = {
          leagues: [{ id: 'Standard', realm: 'poe2', text: 'Standard' }],
          stats: [{ id: 'explicit', entries: [] }],
          items: [{ id: 'bow', entries: [] }],
          static: [{ id: 'Currency', entries: [] }],
        };

        return new Promise((resolve) => {
          pendingResolvers.push(() => {
            inFlight--;
            resolve({
              status: 200,
              headers: {},
              body: JSON.stringify({ result: payloads[endpoint] ?? [] }),
            });
          });
          // Once all 4 requests are simultaneously in flight, release them all
          if (pendingResolvers.length === 4) {
            for (const release of pendingResolvers) {
              release();
            }
          }
        });
      },
    };

    const loader = new TradeDataLoader({
      transport,
      cache: new MemoryCacheStorage(),
    });

    const bundle = await loader.loadAll();
    expect(peakInFlight).toBe(4);
    expect(bundle.sources).toEqual({
      leagues: 'network',
      stats: 'network',
      items: 'network',
      static: 'network',
    });
  });
});

describe('JsonFileCacheStorage', () => {
  it('persists, reads, and deletes JSON cache entries on disk', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'poe2-cache-test-'));
    try {
      const storage = new JsonFileCacheStorage(tempDir);
      expect(await storage.get('missing')).toBeNull();

      await storage.set('trade2-data-leagues', {
        data: [{ id: 'Standard', realm: 'poe2', text: 'Standard' }],
        fetchedAt: 123456,
        etag: '"abc"',
      });

      const loaded = await storage.get<Array<{ id: string }>>('trade2-data-leagues');
      expect(loaded).toEqual({
        data: [{ id: 'Standard', realm: 'poe2', text: 'Standard' }],
        fetchedAt: 123456,
        etag: '"abc"',
      });

      await storage.delete('trade2-data-leagues');
      expect(await storage.get('trade2-data-leagues')).toBeNull();
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
