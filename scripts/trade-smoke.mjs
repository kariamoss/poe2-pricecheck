#!/usr/bin/env node
/**
 * Lightweight pre-release live smoke test against GGG Trade2 API (~10–12 requests max).
 * Checks HTTP 200, zero Invalid stat/schema errors, and NaN-free price estimation
 * across major PoE2 item categories.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_FALLBACK_RATES_IN_EXALTED,
  DEFAULT_TRADE2_BASE_URL,
  StatMatcher,
  buildTradeQuery,
  estimatePrice,
  parsePoE2Item,
  rankItemMods,
  sanitizePoeSessId,
} from '../packages/core/dist/index.js';
import { NodeHttpTransport } from '../packages/core/dist/adapters/index.js';
import { TradeRateLimiter } from './lib/trade-rate-limiter.mjs';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(THIS_DIR, '..');
const FIXTURE_DIR = resolve(REPO_ROOT, 'fixtures/regression/clipboard');
const RATE_LIMIT_STATE_PATH = resolve(REPO_ROOT, '.cache/trade-script-rate-limit.json');

const SMOKE_FIXTURES = [
  'rare-bow',
  'rare-gloves',
  'rare-ring',
  'rare-jewel-full',
  'magic-relic-full',
  'magic-charm',
  'rare-waystone',
  'unique-dustbloom',
];

function writeJsonAtomic(filePath, data) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  writeFileSync(tmpPath, JSON.stringify(data), 'utf8');
  renameSync(tmpPath, filePath);
}

function loadLocalPoeSessId() {
  const fromEnv = sanitizePoeSessId(process.env.POESESSID ?? process.env.POE_SESSID);
  if (fromEnv) return fromEnv;
  const localAppData = process.env.LOCALAPPDATA;
  if (localAppData) {
    const settingsPath = resolve(localAppData, 'com.poe2pricecheck.overlay/user-settings.json');
    if (existsSync(settingsPath)) {
      try {
        return sanitizePoeSessId(JSON.parse(readFileSync(settingsPath, 'utf8'))?.poeSessId);
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

function loadCached(relPath) {
  const fullPath = resolve(REPO_ROOT, relPath);
  if (!existsSync(fullPath)) return [];
  const parsed = JSON.parse(readFileSync(fullPath, 'utf8'));
  return parsed.data ?? parsed.result ?? [];
}

async function main() {
  const sessionCookie = loadLocalPoeSessId();
  const hasSession = Boolean(sessionCookie);
  const transport = new NodeHttpTransport();
  const limiter = new TradeRateLimiter({
    minSpacingByPolicy: {
      'trade-search-request-limit': 1500,
    },
  });
  if (existsSync(RATE_LIMIT_STATE_PATH)) {
    try {
      limiter.importState(JSON.parse(readFileSync(RATE_LIMIT_STATE_PATH, 'utf8')));
    } catch {
      // ignore
    }
  }

  const headers = {
    Accept: 'application/json',
    'User-Agent': 'OAuth poe2-local-pricecheck/smoke',
    ...(sessionCookie ? { Cookie: `POESESSID=${sessionCookie}` } : {}),
  };

  let stats = loadCached('.cache/trade2-data-stats.json');
  let items = loadCached('.cache/trade2-data-items.json');
  let leagues = loadCached('.cache/trade2-data-leagues.json');

  if (leagues.length === 0) {
    const resp = await transport.request({
      url: `${DEFAULT_TRADE2_BASE_URL}/api/trade2/data/leagues`,
      method: 'GET',
      headers,
      timeoutMs: 15_000,
    });
    if (resp.status !== 200) throw new Error(`leagues HTTP ${resp.status}`);
    leagues = JSON.parse(resp.body).result ?? [];
  }
  if (stats.length === 0) {
    const resp = await transport.request({
      url: `${DEFAULT_TRADE2_BASE_URL}/api/trade2/data/stats`,
      method: 'GET',
      headers,
      timeoutMs: 20_000,
    });
    if (resp.status !== 200) throw new Error(`stats HTTP ${resp.status}`);
    stats = JSON.parse(resp.body).result ?? [];
  }
  if (items.length === 0) {
    const resp = await transport.request({
      url: `${DEFAULT_TRADE2_BASE_URL}/api/trade2/data/items`,
      method: 'GET',
      headers,
      timeoutMs: 20_000,
    });
    if (resp.status !== 200) throw new Error(`items HTTP ${resp.status}`);
    items = JSON.parse(resp.body).result ?? [];
  }

  const poe2Leagues = leagues.filter((l) => l.realm === 'poe2');
  const activeLeague =
    process.argv.find((a) => a.startsWith('--league='))?.slice('--league='.length).trim() ||
    poe2Leagues.find((l) => !['Standard', 'Hardcore'].includes(l.id))?.id ||
    poe2Leagues[0]?.id ||
    'Standard';

  console.log(`Trade2 Smoke Test — League: ${activeLeague} (${hasSession ? 'authenticated' : 'anonymous'})`);
  const matcher = new StatMatcher(stats);
  let failures = 0;
  let requestsSent = 0;

  for (const name of SMOKE_FIXTURES) {
    const txtPath = resolve(FIXTURE_DIR, `${name}.txt`);
    if (!existsSync(txtPath)) continue;
    const rawText = readFileSync(txtPath, 'utf8');
    const parsed = parsePoE2Item(rawText, matcher);
    const ranking = rankItemMods(parsed);
    const built = buildTradeQuery(parsed, ranking, {
      fuzzyPct: 0.1,
      tradeStats: stats,
      tradeItems: items,
      allowWeight2: hasSession,
    });
    if (!built.payload) {
      console.log(`  [SKIP] ${name}: no search payload`);
      continue;
    }

    requestsSent++;
    const searchResp = await limiter.execute(
      'trade-search-request-limit',
      async () =>
        transport.request({
          url: `${DEFAULT_TRADE2_BASE_URL}/api/trade2/search/${encodeURIComponent(activeLeague)}`,
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify(built.payload),
          timeoutMs: 20_000,
        }),
      { maxAttempts: 3, label: `search:${name}` },
    );
    try {
      writeJsonAtomic(RATE_LIMIT_STATE_PATH, limiter.exportState());
    } catch {
      // ignore
    }

    if (searchResp.status !== 200) {
      console.error(`  [FAIL] ${name}: search HTTP ${searchResp.status} -> ${searchResp.body.slice(0, 200)}`);
      failures++;
      continue;
    }

    const searchJson = JSON.parse(searchResp.body);
    const total = searchJson.total ?? 0;
    const sampleIds = Array.isArray(searchJson.result) ? searchJson.result.slice(0, 3) : [];

    // Verify price estimation doesn't produce NaN on first fixture with hits
    let estNote = '';
    if (requestsSent <= 3 && sampleIds.length > 0) {
      requestsSent++;
      const fetchResp = await limiter.execute(
        'trade-fetch-request-limit',
        async () =>
          transport.request({
            url: `${DEFAULT_TRADE2_BASE_URL}/api/trade2/fetch/${sampleIds.join(',')}?query=${encodeURIComponent(searchJson.id)}&realm=poe2`,
            method: 'GET',
            headers,
            timeoutMs: 20_000,
          }),
        { maxAttempts: 3, label: `fetch:${name}` },
      );
      try {
        writeJsonAtomic(RATE_LIMIT_STATE_PATH, limiter.exportState());
      } catch {
        // ignore
      }
      if (fetchResp.status !== 200) {
        console.error(`  [FAIL] ${name}: fetch HTTP ${fetchResp.status}`);
        failures++;
        continue;
      }
      const fetchJson = JSON.parse(fetchResp.body);
      const listings = (fetchJson.result ?? []).map((entry) => ({
        id: entry.id,
        indexed: entry.listing?.indexed ?? new Date().toISOString(),
        indexedMs: Date.parse(entry.listing?.indexed ?? '') || Date.now(),
        accountName: entry.listing?.account?.name ?? 'unknown',
        onlineStatus: 'securable',
        price: entry.listing?.price
          ? {
              type: entry.listing.price.type ?? '~b/o',
              amount: Number(entry.listing.price.amount),
              currency: String(entry.listing.price.currency ?? 'exalted'),
            }
          : undefined,
      }));
      const est = estimatePrice({
        listings,
        totalHits: total,
        status: 'securable',
        ranking,
        rates: { ratesInExalted: { ...DEFAULT_FALLBACK_RATES_IN_EXALTED } },
      });
      if (!Number.isFinite(est.estimatedInExalted) && est.validListingCount > 0) {
        console.error(`  [FAIL] ${name}: non-finite estimate (${est.estimatedInExalted})`);
        failures++;
        continue;
      }
      estNote = est.validListingCount > 0 ? `, est=${est.estimatedInExalted.toFixed(1)} ex` : '';
    }

    console.log(`  [OK]   ${name}: HTTP 200 (total=${total}${estNote})`);
  }

  try {
    writeJsonAtomic(RATE_LIMIT_STATE_PATH, limiter.exportState());
  } catch {
    // ignore
  }

  console.log(`\nSmoke test complete: ${requestsSent} request(s), ${failures} failure(s).`);
  if (failures > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal trade-smoke error:', err);
  process.exit(1);
});
