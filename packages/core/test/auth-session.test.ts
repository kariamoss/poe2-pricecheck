import { describe, expect, it } from 'vitest';
import {
  RateLimitGuard,
  StatMatcher,
  TradeClient,
  detectRateLimitAuthSignal,
  hasAccountRateLimitRule,
  hasIpOnlyRateLimitRule,
  parsePoE2Item,
  rankItemMods,
  runSearchLadder,
  sanitizePoeSessId,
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
    ],
  },
  {
    id: 'explicit',
    entries: [
      { id: 'explicit.stat_3299347043', text: '# to maximum Life', type: 'explicit' },
      { id: 'explicit.stat_3372524247', text: '#% to Fire Resistance', type: 'explicit' },
      { id: 'explicit.stat_3917489142', text: '#% increased Rarity of Items found', type: 'explicit' },
      {
        id: 'explicit.stat_3032590688',
        text: 'Adds # to # Physical Damage to Attacks',
        type: 'explicit',
      },
    ],
  },
];

const matcher = new StatMatcher(TEST_STATS);

function makeListing(id: string, amount = 10, currency = 'exalted') {
  return {
    id,
    listing: {
      indexed: '2026-12-19T12:00:00Z',
      price: { type: '~b/o', amount, currency },
      fee: 1000,
      account: { name: `seller_${id}#1234`, online: null },
    },
    item: { typeLine: 'Prismatic Ring' },
  };
}

describe('POESESSID sanitization & passive Trade2 auth detection', () => {
  it('sanitizes raw, prefixed, semicolon-delimited, quoted, and empty POESESSID inputs', () => {
    expect(sanitizePoeSessId('abcdef123456')).toBe('abcdef123456');
    expect(sanitizePoeSessId('  abcdef123456  ')).toBe('abcdef123456');
    expect(sanitizePoeSessId('  "abcdef123456"  ')).toBe('abcdef123456');
    expect(sanitizePoeSessId("  'abcdef123456'  ")).toBe('abcdef123456');
    expect(sanitizePoeSessId('POESESSID=abc; foo=bar')).toBe('abc');
    expect(sanitizePoeSessId('poesessid=xyz123; path=/; HttpOnly')).toBe('xyz123');
    expect(sanitizePoeSessId('Cookie: POESESSID=POESESSID=deadbeef; foo=bar')).toBe('deadbeef');
    expect(sanitizePoeSessId('"Cookie: POESESSID=quoted_id; foo=bar"')).toBe('quoted_id');
    expect(sanitizePoeSessId('POESESSID="clean_quoted"; foo=bar')).toBe('clean_quoted');
    expect(sanitizePoeSessId('')).toBeUndefined();
    expect(sanitizePoeSessId('   ')).toBeUndefined();
    expect(sanitizePoeSessId('""')).toBeUndefined();
    expect(sanitizePoeSessId('POESESSID=')).toBeUndefined();
    expect(sanitizePoeSessId('Cookie: ; foo=bar')).toBeUndefined();
    expect(sanitizePoeSessId(undefined)).toBeUndefined();
  });

  it('classifies GGG rate-limit headers for account vs IP-only rules', () => {
    expect(hasAccountRateLimitRule({ 'x-rate-limit-rules': 'Account,Ip' })).toBe(true);
    expect(hasAccountRateLimitRule({ 'X-Rate-Limit-Rules': 'ip, account' })).toBe(true);
    expect(hasAccountRateLimitRule({ 'X-Rate-Limit-Account': '10:60:60' })).toBe(true);
    expect(hasIpOnlyRateLimitRule({ 'X-Rate-Limit-Rules': 'Ip' })).toBe(true);
    expect(hasIpOnlyRateLimitRule({ 'X-Rate-Limit-Rules': 'Ip,Client' })).toBe(true);
    expect(hasIpOnlyRateLimitRule({ 'X-Rate-Limit-Rules': 'Account,Ip' })).toBe(false);
    expect(
      hasIpOnlyRateLimitRule({
        'X-Rate-Limit-Rules': 'Ip',
        'X-Rate-Limit-Account': '10:60:60',
      }),
    ).toBe(false);

    expect(detectRateLimitAuthSignal({ 'X-Rate-Limit-Rules': 'Account,Ip' })).toBe('account');
    expect(detectRateLimitAuthSignal({ 'X-Rate-Limit-Rules': 'Ip' })).toBe('ip');
    expect(detectRateLimitAuthSignal({})).toBeNull();
  });

  it('detects connected status from Account rule / X-Rate-Limit-Account and sends sanitized cookie', async () => {
    const seenCookies: Array<string | undefined> = [];
    const transport: HttpTransport = {
      async request(req: HttpRequest): Promise<HttpResponse> {
        seenCookies.push(req.headers?.['cookie']);
        if (req.url.includes('/api/trade2/search/')) {
          return {
            status: 200,
            headers: {
              'x-rate-limit-policy': 'trade-search-request-limit',
              'X-Rate-Limit-Rules': 'Account,Ip',
              'x-rate-limit-account': '10:60:60',
              'x-rate-limit-account-state': '1:60:0',
            },
            body: JSON.stringify({ id: 'q_auth', total: 1, result: ['r1'] }),
          };
        }
        return {
          status: 200,
          headers: {
            'x-rate-limit-policy': 'trade-fetch-request-limit',
            'x-rate-limit-account': '12:4:10',
          },
          body: JSON.stringify({ result: [makeListing('r1')] }),
        };
      },
    };

    const client = new TradeClient({
      transport,
      rateLimiter: new RateLimitGuard({ sleep: async () => {} }),
      sessionCookie: 'Cookie: POESESSID=POESESSID=my_clean_token; other=1',
    });
    expect(client.getAuthStatus()).toBe('configured');

    await client.searchAndFetch('Standard', {
      query: { status: { option: 'securable' }, filters: {} },
      sort: { price: 'asc' },
    });

    expect(seenCookies).toEqual([
      'POESESSID=my_clean_token',
      'POESESSID=my_clean_token',
    ]);
    expect(client.getAuthStatus()).toBe('connected');
    expect(client.getRateLimitStatus().authStatus).toBe('connected');

    // Without sessionCookie, authStatus remains 'none' even if Account headers exist
    const anonClient = new TradeClient({
      transport,
      rateLimiter: new RateLimitGuard({ sleep: async () => {} }),
    });
    expect(anonClient.getAuthStatus()).toBe('none');
    await anonClient.search('Standard', {
      query: { status: { option: 'securable' }, filters: {} },
      sort: { price: 'asc' },
    });
    expect(anonClient.getAuthStatus()).toBe('none');
  });

  it('marks authStatus as expired when HTTP 200 returns only Ip rate-limit rule', async () => {
    const transport: HttpTransport = {
      async request(req): Promise<HttpResponse> {
        if (req.url.includes('/api/trade2/search/')) {
          return {
            status: 200,
            headers: {
              'x-rate-limit-policy': 'trade-search-request-limit',
              'X-Rate-Limit-Rules': 'Ip',
              'x-rate-limit-ip': '5:10:60',
              'x-rate-limit-ip-state': '1:10:0',
            },
            body: JSON.stringify({ id: 'q_ip_only', total: 1, result: ['r1'] }),
          };
        }
        return {
          status: 200,
          headers: {
            'x-rate-limit-policy': 'trade-fetch-request-limit',
            'x-rate-limit-rules': 'Ip',
            'x-rate-limit-ip': '6:4:10',
            'x-rate-limit-ip-state': '1:4:0',
          },
          body: JSON.stringify({ result: [makeListing('r1')] }),
        };
      },
    };

    const client = new TradeClient({
      transport,
      rateLimiter: new RateLimitGuard({ sleep: async () => {} }),
      sessionCookie: 'expired_sess_id',
    });
    expect(client.getAuthStatus()).toBe('configured');

    await client.searchAndFetch('Standard', {
      query: { status: { option: 'securable' }, filters: {} },
      sort: { price: 'asc' },
    });

    expect(client.getAuthStatus()).toBe('expired');
    expect(client.getRateLimitStatus().authStatus).toBe('expired');
  });

  it('logs idsCount and authDowngradedReason=missing-account-ratelimit-header in JSONL debug log', async () => {
    const debugEntries: Array<Record<string, unknown>> = [];
    const client = new TradeClient({
      transport: {
        async request(): Promise<HttpResponse> {
          return {
            status: 200,
            headers: {
              'x-rate-limit-policy': 'trade-search-request-limit',
              'x-rate-limit-rules': 'Ip',
              'x-rate-limit-ip': '5:10:60',
              'x-rate-limit-ip-state': '1:10:0',
            },
            body: JSON.stringify({ id: 'q_ip', total: 91, result: ['a', 'b', 'c'] }),
          };
        },
      },
      rateLimiter: new RateLimitGuard({ sleep: async () => {} }),
      sessionCookie: 'stale_cookie_val',
      onHttpDebugLog: (entry) => debugEntries.push(entry as unknown as Record<string, unknown>),
    });

    await client.search('Standard', {
      query: { status: { option: 'any' }, filters: {} },
      sort: { indexed: 'desc' },
    });

    expect(debugEntries).toHaveLength(1);
    expect(debugEntries[0]!['total']).toBe(91);
    expect(debugEntries[0]!['idsCount']).toBe(3);
    expect(debugEntries[0]!['authDowngradedReason']).toBe('missing-account-ratelimit-header');
    expect(JSON.stringify(debugEntries[0])).not.toContain('stale_cookie_val');
  });

  it('marks authStatus as expired and retries guest fallback on HTTP 400 complex/login error', async () => {
    const seenBodies: Array<{ query: { stats: Array<{ type: string; filters: unknown[] }> } }> = [];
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
          const parsed = JSON.parse(req.body!) as {
            query: { stats: Array<{ type: string; filters: unknown[] }> };
          };
          seenBodies.push(parsed);
          if (seenBodies.length === 1) {
            return {
              status: 400,
              headers: {
                'x-rate-limit-policy': 'trade-search-request-limit',
                'x-rate-limit-rules': 'Ip',
                'x-rate-limit-ip': '5:10:60',
                'x-rate-limit-ip-state': '1:10:0',
              },
              body: JSON.stringify({
                error: {
                  message: 'Query is too complex. Please log in to use more filters.',
                },
              }),
            };
          }
          return {
            status: 200,
            headers: {
              'x-rate-limit-policy': 'trade-search-request-limit',
              'x-rate-limit-rules': 'Ip',
              'x-rate-limit-ip': '5:10:60',
              'x-rate-limit-ip-state': '2:10:0',
            },
            body: JSON.stringify({ id: 'q_guest_ok', total: 5, result: ['a', 'b'] }),
          };
        }
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({ result: [makeListing('a', 12), makeListing('b', 15)] }),
        };
      },
    };

    const client = new TradeClient({
      transport,
      rateLimiter: new RateLimitGuard({ sleep: async () => {} }),
      sessionCookie: 'stale_token',
    });

    // Works even with allowPass2: false because it's an authenticated session fallback
    const ladder = await runSearchLadder({
      item,
      ranking,
      league: 'Standard',
      client,
      queryOptions: { tradeStats: TEST_STATS },
      allowPass2: false,
      locale: 'fr',
    });

    expect(client.getAuthStatus()).toBe('expired');
    expect(seenBodies).toHaveLength(2);
    expect(seenBodies[0]!.query.stats.some((g) => g.type === 'weight2')).toBe(true);
    expect(seenBodies[1]!.query.stats.some((g) => g.type === 'weight2')).toBe(false);
    expect(ladder.ladderStep).toBe(2);
    expect(ladder.queryId).toBe('q_guest_ok');
    expect(ladder.relaxationReason).toContain('Session Trade2 expirée');
  });

  it('drops lowest-scored filter on HTTP 400 "too many / log in" without weight2 groups', async () => {
    const searchFilterCounts: number[] = [];
    const rawRing = `Item Class: Rings
Rarity: Rare
Gale Band
Prismatic Ring
--------
Item Level: 82
--------
{ Prefix Modifier "Vigorous" (Tier: 1) — Life }
+90(85-99) to maximum Life
{ Suffix Modifier "of the Dragon" (Tier: 1) — Elemental, Fire, Resistance }
+42(41-45)% to Fire Resistance
{ Suffix Modifier "of Excavation" (Tier: 2) — Drop }
+25(20-28)% increased Rarity of Items found`;

    const item = parsePoE2Item(rawRing, matcher);
    const ranking = rankItemMods(item);

    const transport: HttpTransport = {
      async request(req): Promise<HttpResponse> {
        if (req.url.includes('/api/trade2/search/')) {
          const parsed = JSON.parse(req.body!) as {
            query: { stats: Array<{ filters: unknown[] }> };
          };
          const count = parsed.query.stats.reduce((sum, g) => sum + g.filters.length, 0);
          searchFilterCounts.push(count);
          if (searchFilterCounts.length === 1) {
            return {
              status: 400,
              headers: {
                'x-rate-limit-policy': 'trade-search-request-limit',
                'x-rate-limit-rules': 'Ip',
                'x-rate-limit-ip': '5:10:60',
                'x-rate-limit-ip-state': '1:10:0',
              },
              body: JSON.stringify({
                error: { message: 'Too many filters; please log in.' },
              }),
            };
          }
          return {
            status: 200,
            headers: {
              'x-rate-limit-policy': 'trade-search-request-limit',
              'x-rate-limit-rules': 'Ip',
              'x-rate-limit-ip': '5:10:60',
              'x-rate-limit-ip-state': '2:10:0',
            },
            body: JSON.stringify({ id: 'q_reduced', total: 4, result: ['x'] }),
          };
        }
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({ result: [makeListing('x', 8)] }),
        };
      },
    };

    const client = new TradeClient({
      transport,
      rateLimiter: new RateLimitGuard({ sleep: async () => {} }),
      sessionCookie: 'expired_token',
    });

    const ladder = await runSearchLadder({
      item,
      ranking,
      league: 'Standard',
      client,
      queryOptions: { tradeStats: TEST_STATS },
      locale: 'fr',
    });

    expect(client.getAuthStatus()).toBe('expired');
    expect(searchFilterCounts).toHaveLength(2);
    expect(searchFilterCounts[1]!).toBeLessThan(searchFilterCounts[0]!);
    expect(ladder.queryId).toBe('q_reduced');
    expect(ladder.relaxationReason).toContain('Session Trade2 expirée');
  });

  it('never marks session expired on Cloudflare 403 or 429, and falls back anonymously on 401 without re-sending expired cookie', async () => {
    const cookiesSeen: Array<string | undefined> = [];
    let callCount = 0;

    const transport403: HttpTransport = {
      async request(req): Promise<HttpResponse> {
        cookiesSeen.push(req.headers?.['cookie']);
        return {
          status: 403,
          headers: {},
          body: '<html>Cloudflare challenge</html>',
        };
      },
    };

    const client403 = new TradeClient({
      transport: transport403,
      rateLimiter: new RateLimitGuard({ sleep: async () => {} }),
      sessionCookie: 'valid_token',
    });
    await expect(
      client403.search('Standard', { query: { status: { option: 'any' }, filters: {} }, sort: { price: 'asc' } }),
    ).rejects.toThrow();
    expect(client403.getAuthStatus()).toBe('configured');

    const fallbackCookies: Array<string | undefined> = [];
    const transport401: HttpTransport = {
      async request(req): Promise<HttpResponse> {
        callCount++;
        fallbackCookies.push(req.headers?.['cookie']);
        if (callCount === 1) {
          return {
            status: 401,
            headers: {},
            body: JSON.stringify({ error: { message: 'Unauthorized' } }),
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
          body: JSON.stringify({ id: 'q_anon_ok', total: 2, result: ['r1'] }),
        };
      },
    };

    const expiredEvents: number[] = [];
    const client401 = new TradeClient({
      transport: transport401,
      rateLimiter: new RateLimitGuard({ sleep: async () => {} }),
      sessionCookie: 'expired_token',
      onAuthExpired: ({ status }) => expiredEvents.push(status),
    });

    const first = await client401.search('Standard', {
      query: { status: { option: 'any' }, filters: {} },
      sort: { price: 'asc' },
    });
    expect(first.queryId).toBe('q_anon_ok');
    expect(client401.getAuthStatus()).toBe('expired');
    expect(expiredEvents).toEqual([401]);
    // 1st sent cookie, 2nd retried anonymously
    expect(fallbackCookies).toEqual(['POESESSID=expired_token', undefined]);

    // Subsequent request MUST NOT re-send the expired cookie
    await client401.search('Standard', {
      query: { status: { option: 'any' }, filters: {} },
      sort: { price: 'asc' },
    });
    expect(fallbackCookies).toEqual(['POESESSID=expired_token', undefined, undefined]);
  });

  it('stops immediately on 401 without retrying when disableAnonFallback=true and emits cookie-free JSONL debug log', async () => {
    let calls = 0;
    const debugEntries: Array<Record<string, unknown>> = [];
    const client = new TradeClient({
      transport: {
        async request(): Promise<HttpResponse> {
          calls++;
          return {
            status: 401,
            headers: {
              'x-rate-limit-policy': 'trade-search-request-limit',
              'x-rate-limit-ip': '5:10:60',
              'x-rate-limit-ip-state': '1:10:0',
              server: 'cloudflare',
              'cf-ray': 'abc123-MRS',
            },
            body: JSON.stringify({ error: { message: 'Session expired' } }),
          };
        },
      },
      rateLimiter: new RateLimitGuard({ sleep: async () => {} }),
      sessionCookie: 'super_secret_cookie_value',
      onHttpDebugLog: (entry) => debugEntries.push(entry as unknown as Record<string, unknown>),
    });

    await expect(
      client.search(
        'Standard',
        {
          query: {
            status: { option: 'any' },
            filters: { trade_filters: { filters: { account: { input: 'Hero#1234' } } } },
          },
          sort: { indexed: 'desc' },
        },
        { disableAnonFallback: true, debugSource: 'stash-global' },
      ),
    ).rejects.toThrow(/401/);

    expect(calls).toBe(1);
    expect(client.getAuthStatus()).toBe('expired');
    expect(debugEntries).toHaveLength(1);
    expect(debugEntries[0]!['source']).toBe('stash-global');
    expect(debugEntries[0]!['endpoint']).toBe('search');
    expect(debugEntries[0]!['mode']).toBe('auth');
    expect(debugEntries[0]!['hasAccountFilter']).toBe(true);
    expect(debugEntries[0]!['status']).toBe(401);
    expect(debugEntries[0]!['cfRay']).toBe('abc123-MRS');
    expect(JSON.stringify(debugEntries[0])).not.toContain('super_secret_cookie_value');
  });
});
