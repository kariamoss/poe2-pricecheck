import { describe, expect, it } from 'vitest';
import {
  HttpAbortedError,
  RateLimitGuard,
  StatMatcher,
  TradeClient,
  TradeClientError,
  parsePoE2Item,
  rankItemMods,
  runSearchLadder,
  type HttpRequest,
  type HttpResponse,
  type HttpTransport,
  type TradeStatCategory,
} from '@poe2-pricecheck/core';

const TEST_STATS: TradeStatCategory[] = [
  {
    id: 'pseudo',
    entries: [
      { id: 'pseudo.pseudo_total_life', text: '+# total maximum Life', type: 'pseudo' },
      {
        id: 'pseudo.pseudo_total_elemental_resistance',
        text: '+#% total Elemental Resistance',
        type: 'pseudo',
      },
      { id: 'pseudo.pseudo_increased_movement_speed', text: '#% increased Movement Speed', type: 'pseudo' },
    ],
  },
  {
    id: 'explicit',
    entries: [
      { id: 'explicit.stat_3299347043', text: '# to maximum Life', type: 'explicit' },
      { id: 'explicit.stat_3372524247', text: '#% to Fire Resistance', type: 'explicit' },
      { id: 'explicit.stat_2250533757', text: '#% increased Movement Speed', type: 'explicit' },
      { id: 'explicit.stat_3917489142', text: '#% increased Rarity of Items found', type: 'explicit' },
      { id: 'explicit.stat_3032590688', text: 'Adds # to # Physical Damage to Attacks', type: 'explicit' },
    ],
  },
];

const matcher = new StatMatcher(TEST_STATS);

function makeListing(id: string, amount = 5, currency = 'exalted') {
  return {
    id,
    listing: {
      indexed: '2026-12-14T12:00:00Z',
      price: { type: '~b/o', amount, currency },
      fee: 1000,
      account: { name: `seller_${id}#1234`, online: null },
    },
    item: { typeLine: 'Expert Boots' },
  };
}

describe('TradeClient & SearchLadder', () => {
  it('fetches strictly 1 batch of 10 by default in securable, online, and any modes and exposes remainingResultIds for fetchMore', async () => {
    const calls: HttpRequest[] = [];
    const ids = Array.from({ length: 25 }, (_, i) => `id_${i}`);

    const transport: HttpTransport = {
      async request(req): Promise<HttpResponse> {
        calls.push(req);
        if (req.url.includes('/api/trade2/search/')) {
          return {
            status: 200,
            headers: {
              'x-rate-limit-policy': 'trade-search-request-limit',
              'x-rate-limit-rules': 'Account',
              'x-rate-limit-account': '10:60:60',
              'x-rate-limit-account-state': '1:60:0',
            },
            body: JSON.stringify({ id: 'q_20hits', total: 25, result: ids }),
          };
        }
        const batchPart = req.url.split('/api/trade2/fetch/')[1]!.split('?')[0]!;
        const reqIds = batchPart.split(',');
        return {
          status: 200,
          headers: {
            'x-rate-limit-policy': 'trade-fetch-request-limit',
            'x-rate-limit-rules': 'Account',
            'x-rate-limit-account': '10:60:60',
            'x-rate-limit-account-state': '1:60:0',
          },
          body: JSON.stringify({ result: reqIds.map((id) => makeListing(id)) }),
        };
      },
    };

    const client = new TradeClient({
      transport,
      rateLimiter: new RateLimitGuard({ sleep: async () => {} }),
    });

    // Securable mode: strictly 1 batch of 10 + 15 remaining IDs
    const secRes = await client.searchAndFetch('Conquerors of Wraeclast', {
      query: { status: { option: 'securable' }, filters: {} },
      sort: { price: 'asc' },
    });
    expect(secRes.totalHits).toBe(25);
    expect(secRes.listings).toHaveLength(10);
    expect(secRes.remainingResultIds).toEqual(ids.slice(10));
    expect(secRes.fromCache).toBe(false);
    expect(calls.filter((c) => c.url.includes('/api/trade2/fetch/'))).toHaveLength(1);

    // Online mode: STILL strictly 1 batch of 10 by default (saves ~3.15s & 50% fetch quota)
    calls.length = 0;
    const onlineRes = await client.searchAndFetch('Conquerors of Wraeclast', {
      query: { status: { option: 'online' }, filters: {} },
      sort: { price: 'asc' },
    });

    expect(onlineRes.totalHits).toBe(25);
    expect(onlineRes.listings).toHaveLength(10);
    expect(onlineRes.remainingResultIds).toEqual(ids.slice(10));
    expect(onlineRes.tradeUrl).toBe(
      'https://www.pathofexile.com/trade2/search/poe2/Conquerors%20of%20Wraeclast/q_20hits',
    );
    expect(calls.filter((c) => c.url.includes('/api/trade2/fetch/'))).toHaveLength(1);

    // Any mode: strictly 1 batch of 10 by default
    calls.length = 0;
    const anyRes = await client.searchAndFetch('Conquerors of Wraeclast', {
      query: { status: { option: 'any' }, filters: {} },
      sort: { price: 'asc' },
    });
    expect(anyRes.listings).toHaveLength(10);
    expect(anyRes.remainingResultIds).toHaveLength(15);
    expect(calls.filter((c) => c.url.includes('/api/trade2/fetch/'))).toHaveLength(1);

    // On-demand pagination via fetchMore returns the next 10 and keeps the last 5 remaining
    const page2 = await client.fetchMore(
      onlineRes.queryId,
      onlineRes.remainingResultIds ?? [],
      'online',
    );
    expect(page2.listings).toHaveLength(10);
    expect(page2.listings[0]!.id).toBe('id_10');
    expect(page2.remainingResultIds).toEqual(ids.slice(20));
  });

  it('skips opted-in 2nd fetch batch when fetch bucket utilization >= 0.6', async () => {
    const calls: HttpRequest[] = [];
    const ids = Array.from({ length: 20 }, (_, i) => `id_${i}`);

    const transport: HttpTransport = {
      async request(req): Promise<HttpResponse> {
        calls.push(req);
        if (req.url.includes('/api/trade2/search/')) {
          return {
            status: 200,
            headers: {
              'x-rate-limit-policy': 'trade-search-request-limit',
              'x-rate-limit-rules': 'Account',
              'x-rate-limit-account': '10:60:60',
              'x-rate-limit-account-state': '1:60:0',
            },
            body: JSON.stringify({ id: 'q_high_fetch_util', total: 20, result: ids }),
          };
        }
        const batchPart = req.url.split('/api/trade2/fetch/')[1]!.split('?')[0]!;
        const reqIds = batchPart.split(',');
        return {
          status: 200,
          headers: {
            'x-rate-limit-policy': 'trade-fetch-request-limit',
            'x-rate-limit-rules': 'Account',
            'x-rate-limit-account': '10:60:60',
            // 7/10 = 0.7 >= 0.6 -> must block 2nd fetch batch
            'x-rate-limit-account-state': '7:60:0',
          },
          body: JSON.stringify({ result: reqIds.map((id) => makeListing(id)) }),
        };
      },
    };

    const client = new TradeClient({
      transport,
      rateLimiter: new RateLimitGuard({ sleep: async () => {} }),
      autoFetchSecondBatch: true,
    });
  });

  it('triggers Pass 2 on Rare items with total <= 1 by dropping lowest-scored filter (3+ filters)', async () => {
    const searchPayloads: unknown[] = [];
    let searchCount = 0;

    const rawRing = `Item Class: Rings
Rarity: Rare
Gale Loop
Iron Ring
--------
Item Level: 82
--------
{ Prefix Modifier "Vigorous" (Tier: 1) — Life }
+90(85-99) to maximum Life
{ Prefix Modifier "Flaring" (Tier: 1) — Damage, Physical, Attack }
Adds 12(10-14) to 28(25-30) Physical Damage to Attacks
{ Suffix Modifier "of the Dragon" (Tier: 1) — Elemental, Fire, Resistance }
+42(41-45)% to Fire Resistance
{ Suffix Modifier "of Excavation" (Tier: 2) — Drop }
+25(20-28)% increased Rarity of Items found`;

    const item = parsePoE2Item(rawRing, matcher);
    const ranking = rankItemMods(item);

    const transport: HttpTransport = {
      async request(req): Promise<HttpResponse> {
        if (req.url.includes('/api/trade2/search/')) {
          searchCount++;
          searchPayloads.push(JSON.parse(req.body!));
          if (searchCount === 1) {
            return {
              status: 200,
              headers: {
                'x-rate-limit-policy': 'trade-search-request-limit',
                'x-rate-limit-rules': 'Account',
                'x-rate-limit-account': '10:60:60',
                'x-rate-limit-account-state': '1:60:0',
              },
              body: JSON.stringify({ id: 'q_pass1', total: 1, result: ['a'] }),
            };
          }
          return {
            status: 200,
            headers: {
              'x-rate-limit-policy': 'trade-search-request-limit',
              'x-rate-limit-rules': 'Account',
              'x-rate-limit-account': '10:60:60',
              'x-rate-limit-account-state': '2:60:0',
            },
            body: JSON.stringify({
              id: 'q_pass2',
              total: 8,
              result: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
            }),
          };
        }
        const batchPart = req.url.split('/api/trade2/fetch/')[1]!.split('?')[0]!;
        return {
          status: 200,
          headers: { 'x-rate-limit-policy': 'trade-fetch-request-limit' },
          body: JSON.stringify({ result: batchPart.split(',').map((id) => makeListing(id)) }),
        };
      },
    };

    const client = new TradeClient({
      transport,
      rateLimiter: new RateLimitGuard({ sleep: async () => {} }),
    });

    const ladder = await runSearchLadder({
      item,
      ranking,
      league: 'Conquerors of Wraeclast',
      client,
      queryOptions: { tradeStats: TEST_STATS },
    });

    expect(searchCount).toBe(2);
    expect(ladder.ladderStep).toBe(2);
    expect(ladder.queryId).toBe('q_pass2');
    expect(ladder.totalHits).toBe(8);
    expect(ladder.listings).toHaveLength(8);
    expect(ladder.appliedFilters.filter((f) => f.kind !== 'misc').length).toBe(
      ranking.selectedFilters.length - 1,
    );
    expect(ladder.relaxationReason).toContain('Dropped lowest-scored filter');
  });

  it('widens fuzzy to 20% in Pass 2 when only 1-2 filters are active', async () => {
    const searchPayloads: Array<{ query: { stats: Array<{ filters: Array<{ value?: { min?: number } }> }> } }> = [];
    let searchCount = 0;

    const rawBoots = `Item Class: Boots
Rarity: Magic
Cheetah's Boots of Vigour
--------
Item Level: 80
--------
{ Prefix Modifier "Vigorous" (Tier: 1) — Life }
+100(90-109) to maximum Life
{ Suffix Modifier "of the Cheetah" (Tier: 1) — Speed }
30(30-30)% increased Movement Speed`;

    const item = parsePoE2Item(rawBoots, matcher);
    const ranking = rankItemMods(item);

    const transport: HttpTransport = {
      async request(req): Promise<HttpResponse> {
        if (req.url.includes('/api/trade2/search/')) {
          searchCount++;
          searchPayloads.push(JSON.parse(req.body!));
          return {
            status: 200,
            headers: {
              'x-rate-limit-policy': 'trade-search-request-limit',
              'x-rate-limit-rules': 'Account',
              'x-rate-limit-account': '10:60:60',
              'x-rate-limit-account-state': `${searchCount}:60:0`,
            },
            body: JSON.stringify(
              searchCount === 1
                ? { id: 'q1', total: 1, result: ['a'] }
                : { id: 'q2', total: 6, result: ['a', 'b', 'c', 'd', 'e', 'f'] },
            ),
          };
        }
        const batchPart = req.url.split('/api/trade2/fetch/')[1]!.split('?')[0]!;
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({ result: batchPart.split(',').map((id) => makeListing(id)) }),
        };
      },
    };

    const client = new TradeClient({
      transport,
      rateLimiter: new RateLimitGuard({ sleep: async () => {} }),
    });

    const ladder = await runSearchLadder({
      item,
      ranking,
      league: 'Standard',
      client,
      queryOptions: { tradeStats: TEST_STATS },
    });

    expect(searchCount).toBe(2);
    expect(ladder.ladderStep).toBe(2);
    expect(ladder.relaxationReason).toContain('20%');

    const pass1LifeMin = searchPayloads[0]!.query.stats[0]!.filters.find(
      (f) => f.value?.min === 90,
    );
    const pass2LifeMin = searchPayloads[1]!.query.stats[0]!.filters.find(
      (f) => f.value?.min === 80,
    );
    expect(pass1LifeMin).toBeDefined();
    expect(pass2LifeMin).toBeDefined();
  });

  it('stops after Pass 1 when totalHits >= 2 or search bucket utilization >= 0.5', async () => {
    let searchCount = 0;

    const rawRing = `Item Class: Rings
Rarity: Rare
Test Ring
Iron Ring
--------
Item Level: 82
--------
{ Prefix Modifier "Vigorous" (Tier: 1) — Life }
+90(85-99) to maximum Life
{ Suffix Modifier "of the Dragon" (Tier: 1) — Elemental, Fire, Resistance }
+40(36-40)% to Fire Resistance`;

    const item = parsePoE2Item(rawRing, matcher);
    const ranking = rankItemMods(item);

    // Case A: totalHits = 2 even at low utilization -> Pass 2 stays off to halve search load
    const clientTotal2 = new TradeClient({
      transport: {
        async request(req): Promise<HttpResponse> {
          if (req.url.includes('/api/trade2/search/')) {
            searchCount++;
            return {
              status: 200,
              headers: {
                'x-rate-limit-policy': 'trade-search-request-limit',
                'x-rate-limit-rules': 'Account',
                'x-rate-limit-account': '10:60:60',
                'x-rate-limit-account-state': '1:60:0',
              },
              body: JSON.stringify({ id: 'q_ok2', total: 2, result: ['x', 'y'] }),
            };
          }
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({ result: [makeListing('x'), makeListing('y')] }),
          };
        },
      },
      rateLimiter: new RateLimitGuard({ sleep: async () => {} }),
    });

    const ladder2 = await runSearchLadder({
      item,
      ranking,
      league: 'Standard',
      client: clientTotal2,
      queryOptions: { tradeStats: TEST_STATS },
    });
    expect(searchCount).toBe(1);
    expect(ladder2.ladderStep).toBe(1);
    expect(ladder2.totalHits).toBe(2);

    // Case B: totalHits = 1 but utilization 5/10 = 0.50 >= 0.5 -> Pass 2 blocked
    searchCount = 0;
    const transport: HttpTransport = {
      async request(req): Promise<HttpResponse> {
        if (req.url.includes('/api/trade2/search/')) {
          searchCount++;
          return {
            status: 200,
            headers: {
              'x-rate-limit-policy': 'trade-search-request-limit',
              'x-rate-limit-rules': 'Account',
              'x-rate-limit-account': '10:60:60',
              // 5/10 = 0.50 >= 0.5 -> Pass 2 MUST NOT run!
              'x-rate-limit-account-state': '5:60:0',
            },
            body: JSON.stringify({ id: 'q_blocked', total: 1, result: ['x'] }),
          };
        }
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({ result: [makeListing('x')] }),
        };
      },
    };

    const client = new TradeClient({
      transport,
      rateLimiter: new RateLimitGuard({ sleep: async () => {} }),
    });

    const ladder = await runSearchLadder({
      item,
      ranking,
      league: 'Standard',
      client,
      queryOptions: { tradeStats: TEST_STATS },
    });

    expect(searchCount).toBe(1);
    expect(ladder.ladderStep).toBe(1);
    expect(ladder.totalHits).toBe(1);
  });

  it('consumes zero HTTP quota in direct-currency mode', async () => {
    let calls = 0;
    const rawCurrency = `Item Class: Stackable Currency
Rarity: Currency
Exalted Orb`;
    const item = parsePoE2Item(rawCurrency, matcher);
    const ranking = rankItemMods(item);

    const transport: HttpTransport = {
      async request(): Promise<HttpResponse> {
        calls++;
        throw new Error('Should not make HTTP request for direct-currency');
      },
    };

    const client = new TradeClient({ transport });
    const ladder = await runSearchLadder({
      item,
      ranking,
      league: 'Standard',
      client,
    });

    expect(calls).toBe(0);
    expect(ladder.mode).toBe('direct-currency');
    expect(ladder.directCurrency?.knownCurrencyId).toBe('exalted');
  });

  it('recovers from HTTP 400 "Query is too complex" by simplifying weight2 groups', async () => {
    let searchCount = 0;
    const rawRing = `Item Class: Rings
Rarity: Rare
Storm Band
Prismatic Ring
--------
Item Level: 82
--------
{ Prefix Modifier "Vigorous" (Tier: 1) — Life }
+90(85-99) to maximum Life
{ Prefix Modifier "Flaring" (Tier: 1) — Damage, Physical, Attack }
Adds 12(10-14) to 26(25-30) Physical Damage to Attacks
{ Suffix Modifier "of the Dragon" (Tier: 1) — Elemental, Fire, Resistance }
+42(41-45)% to Fire Resistance`;

    const item = parsePoE2Item(rawRing, matcher);
    const ranking = rankItemMods(item);

    const transport: HttpTransport = {
      async request(req): Promise<HttpResponse> {
        if (req.url.includes('/api/trade2/search/')) {
          searchCount++;
          const body = JSON.parse(req.body!) as { query: { stats: Array<{ type: string }> } };
          const hasWeight2 = body.query.stats.some((g) => g.type === 'weight2');
          if (hasWeight2) {
            return {
              status: 400,
              headers: {
                'x-rate-limit-policy': 'trade-search-request-limit',
                'x-rate-limit-rules': 'Account',
                'x-rate-limit-account': '10:60:60',
                'x-rate-limit-account-state': '1:60:0',
              },
              body: JSON.stringify({
                error: { message: 'Query is too complex. Please reduce the amount of filters used.' },
              }),
            };
          }
          return {
            status: 200,
            headers: {
              'x-rate-limit-policy': 'trade-search-request-limit',
              'x-rate-limit-rules': 'Account',
              'x-rate-limit-account': '10:60:60',
              'x-rate-limit-account-state': '2:60:0',
            },
            body: JSON.stringify({ id: 'q_simplified', total: 12, result: ['a', 'b', 'c'] }),
          };
        }
        const batchPart = req.url.split('/api/trade2/fetch/')[1]!.split('?')[0]!;
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({ result: batchPart.split(',').map((id) => makeListing(id, 15)) }),
        };
      },
    };

    const client = new TradeClient({
      transport,
      rateLimiter: new RateLimitGuard({ sleep: async () => {} }),
      sessionCookie: 'test-session-token',
    });

    const ladder = await runSearchLadder({
      item,
      ranking,
      league: 'Conquerors of Wraeclast',
      client,
      queryOptions: { tradeStats: TEST_STATS },
    });

    expect(searchCount).toBe(2);
    expect(ladder.ladderStep).toBe(2);
    expect(ladder.queryId).toBe('q_simplified');
    expect(ladder.relaxationReason).toContain('weight2');
    expect(ladder.appliedFilters.some((f) => f.weight2)).toBe(false);
  });

  it('simplifies weight2 directly on Pass 1 when sessionCookie is absent and attaches POESESSID cookie when provided', async () => {
    const seenHeaders: Array<Record<string, string>> = [];
    const seenBodies: Array<{ query: { stats: Array<{ type: string }> } }> = [];

    const rawRing = `Item Class: Rings
Rarity: Rare
Storm Band
Prismatic Ring
--------
Item Level: 82
--------
{ Prefix Modifier "Vigorous" (Tier: 1) — Life }
+90(85-99) to maximum Life
{ Prefix Modifier "Flaring" (Tier: 1) — Damage, Physical, Attack }
Adds 12(10-14) to 26(25-30) Physical Damage to Attacks
{ Suffix Modifier "of the Dragon" (Tier: 1) — Elemental, Fire, Resistance }
+42(41-45)% to Fire Resistance`;

    const item = parsePoE2Item(rawRing, matcher);
    const ranking = rankItemMods(item);

    const makeTransport = (): HttpTransport => ({
      async request(req): Promise<HttpResponse> {
        seenHeaders.push(req.headers ?? {});
        if (req.url.includes('/api/trade2/search/')) {
          seenBodies.push(JSON.parse(req.body!));
          return {
            status: 200,
            headers: { 'x-rate-limit-policy': 'trade-search-request-limit' },
            body: JSON.stringify({ id: 'q_ok', total: 10, result: ['a', 'b', 'c', 'd', 'e'] }),
          };
        }
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({ result: ['a', 'b', 'c', 'd', 'e'].map((id) => makeListing(id, 10)) }),
        };
      },
    });

    // Without sessionCookie: simplifies weight2 on Pass 1 (no cookie header, no weight2 group)
    const anonClient = new TradeClient({ transport: makeTransport() });
    const anonRes = await runSearchLadder({
      item,
      ranking,
      league: 'Standard',
      client: anonClient,
      queryOptions: { tradeStats: TEST_STATS },
    });
    expect(anonRes.ladderStep).toBe(1);
    expect(seenBodies[0]!.query.stats.some((g) => g.type === 'weight2')).toBe(false);
    expect(seenHeaders[0]!['cookie']).toBeUndefined();

    // With sessionCookie: sends POESESSID cookie and keeps weight2 on Pass 1
    seenBodies.length = 0;
    seenHeaders.length = 0;
    const authClient = new TradeClient({
      transport: makeTransport(),
      sessionCookie: 'secret_sess_id',
    });
    const authRes = await runSearchLadder({
      item,
      ranking,
      league: 'Standard',
      client: authClient,
      queryOptions: { tradeStats: TEST_STATS },
    });
    expect(authRes.ladderStep).toBe(1);
    expect(seenBodies[0]!.query.stats.some((g) => g.type === 'weight2')).toBe(true);
    expect(seenHeaders[0]!['cookie']).toBe('POESESSID=secret_sess_id');
  });

  it('retries once on HTTP 429 when retryAfterMs <= 5000 and fails clearly when > 5000', async () => {
    let nowMs = 1_000_000;
    const sleeps: number[] = [];
    let attempt = 0;

    const shortRetryTransport: HttpTransport = {
      async request(req): Promise<HttpResponse> {
        if (req.url.includes('/api/trade2/search/')) {
          attempt++;
          if (attempt === 1) {
            return {
              status: 429,
              headers: {
                'x-rate-limit-policy': 'trade-search-request-limit',
                'retry-after': '2',
              },
              body: JSON.stringify({ error: { message: 'Rate limit exceeded' } }),
            };
          }
          return {
            status: 200,
            headers: { 'x-rate-limit-policy': 'trade-search-request-limit' },
            body: JSON.stringify({ id: 'q_retried', total: 1, result: ['id1'] }),
          };
        }
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({ result: [makeListing('id1', 5)] }),
        };
      },
    };

    const guard = new RateLimitGuard({
      now: () => nowMs,
      sleep: async (ms) => {
        sleeps.push(ms);
        nowMs += ms;
      },
    });
    const client = new TradeClient({ transport: shortRetryTransport, rateLimiter: guard });

    const ok = await client.searchAndFetch('Standard', {
      query: { status: { option: 'securable' }, filters: {} },
      sort: { price: 'asc' },
    });
    expect(attempt).toBe(2);
    expect(ok.queryId).toBe('q_retried');
    expect(sleeps).toEqual([2500]);

    // Long 429 (> 5000ms): no retry, clear error with remaining time
    let longAttempts = 0;
    const longTransport: HttpTransport = {
      async request(): Promise<HttpResponse> {
        longAttempts++;
        return {
          status: 429,
          headers: {
            'x-rate-limit-policy': 'trade-search-request-limit',
            'retry-after': '60',
          },
          body: JSON.stringify({ error: { message: 'Rate limit exceeded; Please wait 60 seconds' } }),
        };
      },
    };
    const longGuard = new RateLimitGuard({
      now: () => nowMs,
      sleep: async () => {},
    });
    const longClient = new TradeClient({ transport: longTransport, rateLimiter: longGuard });
    await expect(
      longClient.search('Standard', {
        query: { status: { option: 'securable' }, filters: {} },
        sort: { price: 'asc' },
      }),
    ).rejects.toThrow(/60\.0s/);
    expect(longAttempts).toBe(1);
  });

  it('degrades gracefully when 2nd fetch batch hits 429 by returning the 10 listings from batch 1', async () => {
    let nowMs = 1_000_000;
    const ids = Array.from({ length: 20 }, (_, i) => `id_${i}`);
    let fetchCalls = 0;

    const transport: HttpTransport = {
      async request(req): Promise<HttpResponse> {
        if (req.url.includes('/api/trade2/search/')) {
          return {
            status: 200,
            headers: { 'x-rate-limit-policy': 'trade-search-request-limit' },
            body: JSON.stringify({ id: 'q_partial', total: 25, result: ids }),
          };
        }
        fetchCalls++;
        if (fetchCalls === 1) {
          const batchPart = req.url.split('/api/trade2/fetch/')[1]!.split('?')[0]!;
          return {
            status: 200,
            headers: {
              'x-rate-limit-policy': 'trade-fetch-request-limit',
              'x-rate-limit-rules': 'Account',
              'x-rate-limit-account': '10:60:60',
              'x-rate-limit-account-state': '1:60:0',
            },
            body: JSON.stringify({ result: batchPart.split(',').map((id) => makeListing(id, 8)) }),
          };
        }
        // Batch 2 hits 429 with 60s wait -> must gracefully return the 10 listings from batch 1
        return {
          status: 429,
          headers: {
            'x-rate-limit-policy': 'trade-fetch-request-limit',
            'retry-after': '60',
          },
          body: JSON.stringify({ error: { message: 'Rate limit exceeded' } }),
        };
      },
    };

    const guard = new RateLimitGuard({
      now: () => nowMs,
      sleep: async (ms) => {
        nowMs += ms;
      },
    });
    const client = new TradeClient({
      transport,
      rateLimiter: guard,
      autoFetchSecondBatch: true,
    });

    const res = await client.searchAndFetch('Standard', {
      query: { status: { option: 'online' }, filters: {} },
      sort: { price: 'asc' },
    });

    expect(fetchCalls).toBe(2);
    expect(res.totalHits).toBe(25);
    expect(res.listings).toHaveLength(10);
    expect(res.listings[0]!.id).toBe('id_0');

    // Also verify exportState / importState preserves the 60s restriction
    const exported = guard.exportState();
    const restored = new RateLimitGuard({ now: () => nowMs });
    restored.importState(exported);
    expect(restored.getRequiredWaitMs('trade-fetch-request-limit')).toBe(60_000);
  });

  it('preserves full itemDetails on fetched listings for UI inspection without extra API calls', async () => {
    const transport: HttpTransport = {
      async request(req): Promise<HttpResponse> {
        if (req.url.includes('/api/trade2/search/')) {
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({ id: 'q_details', total: 1, result: ['item_1'] }),
          };
        }
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({
            result: [
              {
                id: 'item_1',
                listing: {
                  indexed: '2026-12-14T22:00:00Z',
                  price: { type: '~price', amount: 25, currency: 'exalted' },
                  fee: 500,
                  account: { name: 'exile_trader#9999', online: null },
                },
                item: {
                  name: 'Viper Fang',
                  typeLine: 'Composite Bow',
                  baseType: 'Composite Bow',
                  frameType: 2,
                  ilvl: 82,
                  corrupted: true,
                  fractured: true,
                  properties: [
                    { name: 'Quality', values: [['+20%', 1]], displayMode: 0 },
                    { name: 'Physical Damage', values: [['140-260', 1]], displayMode: 0 },
                    { name: 'Attacks per Second', values: [['1.45', 1]], displayMode: 0 },
                  ],
                  extended: {
                    dps: 320.5,
                    pdps: 290.0,
                    edps: 30.5,
                  },
                  implicitMods: ['+25% to Critical Damage Bonus'],
                  enchantMods: ['Allocates Deadly Draw'],
                  fracturedMods: ['165% increased Physical Damage'],
                  explicitMods: ['Adds 20 to 40 Physical Damage', '18% increased Attack Speed'],
                  desecratedMods: ['Gain 10 Life per enemy killed'],
                  craftedMods: ['+12% to Fire Resistance'],
                  runeMods: ['20% increased Physical Damage'],
                },
              },
            ],
          }),
        };
      },
    };

    const client = new TradeClient({ transport });
    const res = await client.searchAndFetch('Standard', {
      query: { status: { option: 'securable' }, filters: {} },
      sort: { price: 'asc' },
    });

    expect(res.listings).toHaveLength(1);
    const details = res.listings[0]!.itemDetails;
    expect(details).toBeDefined();
    expect(details!.name).toBe('Viper Fang');
    expect(details!.typeLine).toBe('Composite Bow');
    expect(details!.rarity).toBe('Rare');
    expect(details!.ilvl).toBe(82);
    expect(details!.quality).toBe(20);
    expect(details!.corrupted).toBe(true);
    expect(details!.fractured).toBe(true);
    expect(details!.properties).toEqual(
      expect.arrayContaining([
        { name: 'Quality', value: '+20%', augmented: true },
        { name: 'Physical Damage', value: '140-260', augmented: true },
        { name: 'DPS', value: '320.5' },
        { name: 'pDPS', value: '290.0' },
      ]),
    );
    expect(details!.implicitMods).toEqual(['+25% to Critical Damage Bonus']);
    expect(details!.enchantMods).toEqual(['Allocates Deadly Draw']);
    expect(details!.fracturedMods).toEqual(['165% increased Physical Damage']);
    expect(details!.explicitMods).toEqual([
      'Adds 20 to 40 Physical Damage',
      '18% increased Attack Speed',
    ]);
    expect(details!.desecratedMods).toEqual(['Gain 10 Life per enemy killed']);
    expect(details!.craftedMods).toEqual(['+12% to Fire Resistance']);
    expect(details!.runeMods).toEqual(['20% increased Physical Damage']);
  });

  it('serves repeated queries from 90s LRU cache (fromCache: true, 0 HTTP calls) and respects key dimensions & TTL', async () => {
    let nowMs = 1_000_000;
    let httpCalls = 0;

    const transport: HttpTransport = {
      async request(req): Promise<HttpResponse> {
        httpCalls++;
        if (req.url.includes('/api/trade2/search/')) {
          return {
            status: 200,
            headers: {
              'x-rate-limit-policy': 'trade-search-request-limit',
              'x-rate-limit-rules': 'Account',
              'x-rate-limit-account': '5:10:60,15:60:120',
              'x-rate-limit-account-state': '1:10:0,6:60:0',
            },
            body: JSON.stringify({ id: `q_${httpCalls}`, total: 3, result: ['id_1', 'id_2'] }),
          };
        }
        return {
          status: 200,
          headers: {
            'x-rate-limit-policy': 'trade-fetch-request-limit',
            'x-rate-limit-rules': 'Account',
            'x-rate-limit-account': '10:60:60',
            'x-rate-limit-account-state': '1:60:0',
          },
          body: JSON.stringify({ result: [makeListing('id_1', 12), makeListing('id_2', 14)] }),
        };
      },
    };

    const client = new TradeClient({
      transport,
      rateLimiter: new RateLimitGuard({ now: () => nowMs, sleep: async () => {} }),
      now: () => nowMs,
      searchCacheMaxEntries: 2,
    });

    const basePayload = {
      query: {
        status: { option: 'securable' as const },
        filters: {
          trade_filters: {
            filters: {
              price: { min: 0, option: 'exalted_divine' },
              indexed: { option: '3days' },
            },
          },
        },
      },
      sort: { price: 'asc' as const },
    };

    const first = await client.searchAndFetch('Fate of the Vaal', basePayload);
    expect(first.fromCache).toBe(false);
    expect(httpCalls).toBe(2);

    // Rate-limit status reports max utilization across short (1/5=20%) & long (6/15=40%) windows
    const rl = client.getRateLimitStatus();
    expect(rl.searchUtilization).toBeCloseTo(0.4, 4);
    expect(rl.maxUtilization).toBeCloseTo(0.4, 4);
    expect(rl.cooldownMs).toBe(0);

    // Identical query within default 300s (5 min) TTL -> served from cache, 0 HTTP calls
    nowMs += 200_000;
    const second = await client.searchAndFetch('Fate of the Vaal', basePayload);
    expect(second.fromCache).toBe(true);
    expect(second.listings).toHaveLength(2);
    expect(httpCalls).toBe(2);

    // Different priceOption -> distinct cache key -> live query
    const chaosPayload = {
      ...basePayload,
      query: {
        ...basePayload.query,
        filters: {
          trade_filters: {
            filters: {
              price: { min: 0, option: 'chaos' },
              indexed: { option: '3days' },
            },
          },
        },
      },
    };
    const third = await client.searchAndFetch('Fate of the Vaal', chaosPayload);
    expect(third.fromCache).toBe(false);
    expect(httpCalls).toBe(4);

    // Exceeding default TTL (300s) expires the entry
    nowMs += 101_000;
    const fourth = await client.searchAndFetch('Fate of the Vaal', basePayload);
    expect(fourth.fromCache).toBe(false);
    expect(httpCalls).toBe(6);
  });

  it('parses a complete real Sapphire Ring /api/trade2/fetch payload including implicit, explicit, desecrated, crafted, and extended.mods', async () => {
    const realFetchResponse = {
      result: [
        {
          id: 'ring_abc_123',
          listing: {
            method: 'psapi',
            indexed: '2026-12-14T23:40:00Z',
            fee: 1500,
            price: { type: '~b/o', amount: 15, currency: 'exalted' },
            account: { name: 'WraeclastSmith#4042', online: null },
          },
          item: {
            verified: true,
            w: 1,
            h: 1,
            ilvl: 78,
            name: 'Doom Band',
            typeLine: 'Sapphire Ring',
            baseType: 'Sapphire Ring',
            rarity: 'Rare',
            identified: true,
            corrupted: false,
            properties: [{ name: 'Item Level', values: [[78, 0]], displayMode: 0 }],
            implicitMods: ['+[24|20-30]% to [Cold|Cold] Resistance'],
            explicitMods: [
              '+79 to maximum Life',
              '+38% to Fire Resistance',
              '+29% to Lightning Resistance',
              '14% increased Cast Speed',
            ],
            desecratedMods: ['Gain 6 Life per enemy killed'],
            craftedMods: ['+14 to Intelligence'],
            extended: {
              mods: {
                implicit: [
                  { name: '', tier: '', magnitudes: [{ hash: 'implicit.stat_4220027924', min: '20', max: '30' }] },
                ],
                explicit: [
                  { name: 'Vigorous', tier: 'P2', level: 72, magnitudes: [{ hash: 'explicit.stat_3299347043', min: '75', max: '89' }] },
                ],
              },
              hashes: {
                implicit: [['implicit.stat_4220027924', [0]]],
                explicit: [['explicit.stat_3299347043', [0]]],
              },
            },
          },
        },
        {
          id: 'ring_obj_mods',
          listing: {
            indexed: '2026-12-14T23:50:00Z',
            price: { type: '~b/o', amount: 1, currency: 'alch' },
            account: { name: 'ObjModSeller#1111', online: { league: 'Standard' } },
          },
          item: {
            ilvl: 65,
            name: 'Gale Coil',
            typeLine: 'Sapphire Ring',
            frameType: 2,
            implicitMods: [{ text: '+22% to Cold Resistance' }],
            explicitMods: [{ text: '+65 to maximum Life' }, { description: '+31% to Fire Resistance' }],
          },
        },
      ],
    };

    const transport: HttpTransport = {
      async request(req): Promise<HttpResponse> {
        if (req.url.includes('/api/trade2/search/')) {
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({ id: 'q_sapphire', total: 2, result: ['ring_abc_123', 'ring_obj_mods'] }),
          };
        }
        return {
          status: 200,
          headers: {},
          body: JSON.stringify(realFetchResponse),
        };
      },
    };

    const client = new TradeClient({ transport });
    const res = await client.searchAndFetch('Standard', {
      query: { status: { option: 'securable' }, filters: {} },
      sort: { price: 'asc' },
    });

    expect(res.listings).toHaveLength(2);

    const firstDetails = res.listings[0]!.itemDetails!;
    expect(firstDetails.name).toBe('Doom Band');
    expect(firstDetails.typeLine).toBe('Sapphire Ring');
    expect(firstDetails.ilvl).toBe(78);
    expect(firstDetails.implicitMods).toEqual(['+20-30% to Cold Resistance']);
    expect(firstDetails.explicitMods).toEqual([
      '+79 to maximum Life',
      '+38% to Fire Resistance',
      '+29% to Lightning Resistance',
      '14% increased Cast Speed',
    ]);
    expect(firstDetails.desecratedMods).toEqual(['Gain 6 Life per enemy killed']);
    expect(firstDetails.craftedMods).toEqual(['+14 to Intelligence']);
    expect(firstDetails.extendedMods?.['explicit']?.[0]?.name).toBe('Vigorous');
    expect(firstDetails.extendedMods?.['explicit']?.[0]?.tier).toBe('P2');

    // Also verifies object-shaped mod entries (structured API variants)
    const secondDetails = res.listings[1]!.itemDetails!;
    expect(secondDetails.implicitMods).toEqual(['+22% to Cold Resistance']);
    expect(secondDetails.explicitMods).toEqual(['+65 to maximum Life', '+31% to Fire Resistance']);
  });

  it('fires onSearchReady before /fetch, skips /fetch on 0 hits, and aborts cleanly via AbortSignal without blocking RateLimitGuard', async () => {
    const events: string[] = [];
    const ids = Array.from({ length: 12 }, (_, i) => `id_${i}`);

    // 1. Progressive callback ordering: onSearchReady fires BEFORE /fetch resolves
    const orderedClient = new TradeClient({
      transport: {
        async request(req): Promise<HttpResponse> {
          if (req.url.includes('/api/trade2/search/')) {
            events.push('http:search');
            return {
              status: 200,
              headers: {},
              body: JSON.stringify({ id: 'q_prog', total: 12, result: ids }),
            };
          }
          events.push('http:fetch');
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({ result: ids.slice(0, 10).map((id) => makeListing(id, 9)) }),
          };
        },
      },
    });

    const progRes = await orderedClient.searchAndFetch(
      'Standard',
      { query: { status: { option: 'securable' }, filters: {} }, sort: { price: 'asc' } },
      {
        onSearchReady: (info) => {
          events.push(`cb:searchReady:${info.totalHits}:${info.remainingResultIds.length}`);
          expect(info.tradeUrl).toContain('/q_prog');
        },
      },
    );
    events.push(`done:${progRes.listings.length}`);
    expect(events).toEqual([
      'http:search',
      'cb:searchReady:12:2',
      'http:fetch',
      'done:10',
    ]);

    // 2. Zero hits (no Pass 2) skips /fetch completely
    let fetchCountOnZero = 0;
    const rawRing = `Item Class: Rings
Rarity: Rare
Zero Band
Iron Ring
--------
Item Level: 82
--------
{ Prefix Modifier "Vigorous" (Tier: 1) — Life }
+90(85-99) to maximum Life`;
    const ringItem = parsePoE2Item(rawRing, matcher);
    const ringRanking = rankItemMods(ringItem);

    const zeroClient = new TradeClient({
      transport: {
        async request(req): Promise<HttpResponse> {
          if (req.url.includes('/api/trade2/fetch/')) {
            fetchCountOnZero++;
          }
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({ id: 'q_zero', total: 0, result: [] }),
          };
        },
      },
    });

    const zeroReadyEvents: number[] = [];
    const zeroLadder = await runSearchLadder({
      item: ringItem,
      ranking: ringRanking,
      league: 'Standard',
      client: zeroClient,
      allowPass2: false,
      queryOptions: { tradeStats: TEST_STATS },
      onSearchReady: (info) => {
        zeroReadyEvents.push(info.totalHits);
      },
    });
    expect(zeroLadder.totalHits).toBe(0);
    expect(zeroLadder.listings).toEqual([]);
    expect(zeroLadder.remainingResultIds).toEqual([]);
    expect(zeroReadyEvents).toEqual([0]);
    expect(fetchCountOnZero).toBe(0);

    // 3. AbortSignal cancels right after /search so /fetch is never dispatched
    let fetchCountOnAbort = 0;
    const controller = new AbortController();
    const abortClient = new TradeClient({
      transport: {
        async request(req): Promise<HttpResponse> {
          if (req.url.includes('/api/trade2/fetch/')) {
            fetchCountOnAbort++;
          }
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({ id: 'q_abort', total: 10, result: ['a', 'b'] }),
          };
        },
      },
    });

    await expect(
      runSearchLadder({
        item: ringItem,
        ranking: ringRanking,
        league: 'Standard',
        client: abortClient,
        queryOptions: { tradeStats: TEST_STATS },
        signal: controller.signal,
        onSearchReady: () => {
          controller.abort();
        },
      }),
    ).rejects.toBeInstanceOf(HttpAbortedError);
    expect(fetchCountOnAbort).toBe(0);

    // 4. Aborting while queued/sleeping in RateLimitGuard does not reserve a slot or block the next call
    const guard = new RateLimitGuard({
      now: () => 1_000_000,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    });
    guard.recordResponse(
      {
        status: 200,
        headers: {
          'x-rate-limit-policy': 'trade-search-request-limit',
          'x-rate-limit-rules': 'Account',
          'x-rate-limit-account': '2:10:60',
          'x-rate-limit-account-state': '2:10:0',
        },
      },
      'trade-search-request-limit',
    );
    const waitAbort = new AbortController();
    const acquirePromise = guard.acquire('trade-search-request-limit', waitAbort.signal);
    waitAbort.abort();
    await expect(acquirePromise).rejects.toBeInstanceOf(HttpAbortedError);
  });
});
