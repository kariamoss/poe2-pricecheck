/**
 * Shared multi-window GGG Trade2 rate limiter for live CLI scripts (`trade-audit.mjs`, `trade-smoke.mjs`).
 *
 * Key guarantees:
 * - Separate buckets keyed by `X-Rate-Limit-Policy` (e.g. `trade-search-request-limit` vs `trade-fetch-request-limit`).
 * - Parses `X-Rate-Limit-Rules`, `X-Rate-Limit-<Rule>`, and `X-Rate-Limit-<Rule>-State` on EVERY response (200 & 429).
 * - Proactive throttling: tracks real hit timestamps + server `currentHits` and sleeps BEFORE exceeding
 *   `maxHits - 1` on any short or long window (oldest hit expiration + 1500ms safety margin).
 * - Global bucket cooldown (`blockedUntil`) on active penalties or HTTP 429, extracting wait time by priority:
 *     1) `Retry-After` header
 *     2) max `activePenaltySec` from `X-Rate-Limit-*-State`
 *     3) `/wait\s+(\d+)\s+seconds/i` in response body
 *     4) exponential backoff (`30s`, `60s`, `120s`)
 * - Polite minimum spacing between consecutive requests on the same bucket (default `1500ms` for `search`).
 */

const DEFAULT_SAFETY_WINDOW_MARGIN_MS = 1500;
const DEFAULT_PENALTY_MARGIN_MS = 2000;
const DEFAULT_SEARCH_MIN_SPACING_MS = 1500;
const DEFAULT_BACKOFF_SECONDS = [30, 60, 120];

/**
 * Normalize HTTP header keys to lowercase string-to-string map.
 */
export function normalizeHeaderMap(headers) {
  const out = {};
  if (!headers || typeof headers !== 'object') return out;
  for (const [k, v] of Object.entries(headers)) {
    if (v === undefined || v === null) continue;
    out[String(k).toLowerCase()] = Array.isArray(v) ? v.join(', ') : String(v);
  }
  return out;
}

/**
 * Parse comma-separated GGG rate-limit triplets (`count:periodSec:penaltySec`).
 */
export function parseGggTriplets(headerValue) {
  if (!headerValue) return [];
  const triplets = [];
  for (const part of String(headerValue).split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const segments = trimmed.split(':');
    if (segments.length !== 3) continue;
    const count = Number(segments[0]);
    const periodSec = Number(segments[1]);
    const penaltySec = Number(segments[2]);
    if (
      !Number.isFinite(count) ||
      !Number.isFinite(periodSec) ||
      !Number.isFinite(penaltySec) ||
      count < 0 ||
      periodSec <= 0 ||
      penaltySec < 0
    ) {
      continue;
    }
    triplets.push({ count, periodSec, penaltySec });
  }
  return triplets;
}

/**
 * Parse `Retry-After` header (integer seconds or HTTP date) into seconds >= 0, or null.
 */
export function parseRetryAfterSeconds(headerValue, nowMs = Date.now()) {
  if (!headerValue) return null;
  const trimmed = String(headerValue).trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (Number.isFinite(num) && num >= 0) {
    return num;
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, (dateMs - nowMs) / 1000);
  }
  return null;
}

/**
 * Parse all `X-Rate-Limit-Rules`, `X-Rate-Limit-<Rule>`, and `X-Rate-Limit-<Rule>-State` headers.
 */
export function parseGggRateLimitHeaders(rawHeaders, nowMs = Date.now()) {
  const headers = normalizeHeaderMap(rawHeaders);
  const policy = headers['x-rate-limit-policy']?.trim() || null;
  const retryAfterSec = parseRetryAfterSeconds(headers['retry-after'], nowMs);

  const rulesRaw = headers['x-rate-limit-rules'];
  const ruleNames = rulesRaw
    ? rulesRaw
        .split(',')
        .map((r) => r.trim())
        .filter(Boolean)
    : [];

  // Fallback discovery if `X-Rate-Limit-Rules` is omitted but `-state` headers exist
  if (ruleNames.length === 0) {
    for (const key of Object.keys(headers)) {
      const m = /^x-rate-limit-([a-z0-9_-]+)-state$/i.exec(key);
      if (m && m[1]) ruleNames.push(m[1]);
    }
  }

  const rules = [];
  let maxActivePenaltySec = 0;

  for (const ruleName of ruleNames) {
    const key = ruleName.toLowerCase();
    const limits = parseGggTriplets(headers[`x-rate-limit-${key}`]);
    const states = parseGggTriplets(headers[`x-rate-limit-${key}-state`]);

    for (const st of states) {
      if (st.penaltySec > maxActivePenaltySec) {
        maxActivePenaltySec = st.penaltySec;
      }
    }

    const windows = [];
    for (let i = 0; i < limits.length; i++) {
      const limit = limits[i];
      const stateMatch =
        states.find((s) => s.periodSec === limit.periodSec) ?? states[i] ?? null;
      windows.push({
        rule: ruleName,
        maxHits: Math.floor(limit.count),
        periodSec: limit.periodSec,
        penaltySec: limit.penaltySec,
        serverHits: stateMatch ? Math.max(0, Math.floor(stateMatch.count)) : 0,
        activePenaltySec: stateMatch ? Math.max(0, stateMatch.penaltySec) : 0,
      });
    }

    // If only `-state` was returned without limits, still track active penalty
    if (limits.length === 0 && states.length > 0) {
      for (const st of states) {
        windows.push({
          rule: ruleName,
          maxHits: null,
          periodSec: st.periodSec,
          penaltySec: 0,
          serverHits: Math.max(0, Math.floor(st.count)),
          activePenaltySec: Math.max(0, st.penaltySec),
        });
      }
    }

    rules.push({ name: ruleName, key, windows });
  }

  return { policy, retryAfterSec, maxActivePenaltySec, rules };
}

/**
 * Extract the exact wait duration in seconds for an HTTP 429 response by priority:
 * 1) `Retry-After` header
 * 2) max `activePenaltySec` in `X-Rate-Limit-*-State`
 * 3) regex `/wait\s+(\d+)\s+seconds/i` on error body
 * 4) exponential fallback (`30s`, `60s`, `120s`)
 */
export function extract429WaitSeconds(response, attemptIndex = 0, nowMs = Date.now()) {
  const parsed = parseGggRateLimitHeaders(response?.headers, nowMs);

  if (parsed.retryAfterSec !== null && parsed.retryAfterSec > 0) {
    return { seconds: parsed.retryAfterSec, source: 'retry-after' };
  }

  if (parsed.maxActivePenaltySec > 0) {
    return { seconds: parsed.maxActivePenaltySec, source: 'state-penalty' };
  }

  const bodyText = typeof response?.body === 'string' ? response.body : '';
  const bodyMatch = /wait\s+(\d+)\s+seconds/i.exec(bodyText);
  if (bodyMatch && bodyMatch[1]) {
    const secs = Number(bodyMatch[1]);
    if (Number.isFinite(secs) && secs > 0) {
      return { seconds: secs, source: 'body-message' };
    }
  }

  const idx = Math.min(Math.max(0, attemptIndex), DEFAULT_BACKOFF_SECONDS.length - 1);
  return { seconds: DEFAULT_BACKOFF_SECONDS[idx], source: 'exponential-backoff' };
}

function defaultSleep(ms) {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class TradeRateLimiter {
  constructor(options = {}) {
    this.now = options.now ?? (() => Date.now());
    this.sleep = options.sleep ?? defaultSleep;
    this.logger = options.logger ?? ((msg) => console.log(msg));
    this.windowMarginMs = options.windowMarginMs ?? DEFAULT_SAFETY_WINDOW_MARGIN_MS;
    this.penaltyMarginMs = options.penaltyMarginMs ?? DEFAULT_PENALTY_MARGIN_MS;
    this.defaultMinSpacingByPolicy = {
      'trade-search-request-limit': DEFAULT_SEARCH_MIN_SPACING_MS,
      ...(options.minSpacingByPolicy ?? {}),
    };
    this.buckets = new Map();
  }

  getOrCreateBucket(policy) {
    const key = (policy || 'default').trim();
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = {
        policy: key,
        blockedUntil: 0,
        lastRequestAt: 0,
        windows: new Map(), // `${ruleKey}:${periodSec}` -> { rule, maxHits, periodSec, penaltySec, hits: number[] }
      };
      this.buckets.set(key, bucket);
    }
    return bucket;
  }

  pruneWindow(win, nowMs) {
    const cutoff = nowMs - win.periodSec * 1000;
    while (win.hits.length > 0 && win.hits[0] <= cutoff) {
      win.hits.shift();
    }
  }

  /**
   * Compute proactive wait time (ms) before sending the next request on `policy`.
   */
  getWaitInfo(policy, nowMs = this.now()) {
    const bucket = this.getOrCreateBucket(policy);
    let waitMs = 0;
    let reason = null;

    if (bucket.blockedUntil > nowMs) {
      waitMs = bucket.blockedUntil - nowMs;
      reason = 'cooldown';
    }

    const minSpacing = this.defaultMinSpacingByPolicy[bucket.policy] ?? 0;
    if (minSpacing > 0 && bucket.lastRequestAt > 0) {
      const spacingWait = bucket.lastRequestAt + minSpacing - nowMs;
      if (spacingWait > waitMs) {
        waitMs = spacingWait;
        reason = 'spacing';
      }
    }

    for (const win of bucket.windows.values()) {
      this.pruneWindow(win, nowMs);
      if (!Number.isFinite(win.maxHits) || win.maxHits === null || win.maxHits <= 0) {
        continue;
      }
      // Keep 1 safety margin slot on every window (for maxHits === 1, block at >= 1)
      const safeThreshold = win.maxHits >= 2 ? win.maxHits - 1 : 1;
      if (win.hits.length >= safeThreshold) {
        const excessIndex = win.hits.length - safeThreshold;
        const oldestRelevantHit = win.hits[Math.max(0, excessIndex)];
        const expiresAt = oldestRelevantHit + win.periodSec * 1000 + this.windowMarginMs;
        const winWait = expiresAt - nowMs;
        if (winWait > waitMs) {
          waitMs = winWait;
          reason = `window ${win.rule} ${win.hits.length}/${win.maxHits} (${win.periodSec}s)`;
        }
      }
    }

    return { waitMs: Math.max(0, Math.ceil(waitMs)), reason, policy: bucket.policy };
  }

  /**
   * Wait proactively until the bucket can safely send a request, and reserve the slot.
   */
  async waitAndReserve(policy) {
    while (true) {
      const nowMs = this.now();
      const info = this.getWaitInfo(policy, nowMs);
      if (info.waitMs <= 0) {
        const bucket = this.getOrCreateBucket(policy);
        bucket.lastRequestAt = nowMs;
        for (const win of bucket.windows.values()) {
          this.pruneWindow(win, nowMs);
          win.hits.push(nowMs);
        }
        return;
      }
      const secs = (info.waitMs / 1000).toFixed(info.waitMs >= 10_000 ? 0 : 1);
      if (info.reason === 'cooldown') {
        this.logger(`  [rate-limit] Waiting ${secs}s for ${info.policy} active ban/cooldown...`);
      } else if (info.reason === 'spacing') {
        // Silent or minimal wait for polite spacing
      } else {
        this.logger(`  [rate-limit] Waiting ${secs}s for ${info.policy} ${info.reason}...`);
      }
      await this.sleep(info.waitMs);
    }
  }

  /**
   * Record any HTTP response (200, 429, etc.) and sync bucket limits, hit counts, and bans.
   * Returns `{ retryWaitMs, retrySource }` when `status === 429`.
   */
  recordResponse(fallbackPolicy, response, attemptIndex = 0) {
    const nowMs = this.now();
    const parsed = parseGggRateLimitHeaders(response?.headers, nowMs);
    const effectivePolicy = parsed.policy || fallbackPolicy;
    const bucket = this.getOrCreateBucket(effectivePolicy);

    // Update active penalty / Retry-After globally on this bucket
    if (parsed.maxActivePenaltySec > 0) {
      const until = nowMs + parsed.maxActivePenaltySec * 1000 + this.penaltyMarginMs;
      if (until > bucket.blockedUntil) bucket.blockedUntil = until;
    }
    if (parsed.retryAfterSec !== null && parsed.retryAfterSec > 0) {
      const until = nowMs + parsed.retryAfterSec * 1000 + this.penaltyMarginMs;
      if (until > bucket.blockedUntil) bucket.blockedUntil = until;
    }

    for (const rule of parsed.rules) {
      for (const w of rule.windows) {
        if (w.maxHits === null) continue;
        const winKey = `${rule.key}:${w.periodSec}`;
        let win = bucket.windows.get(winKey);
        if (!win) {
          win = {
            rule: rule.name,
            maxHits: w.maxHits,
            periodSec: w.periodSec,
            penaltySec: w.penaltySec,
            hits: [],
          };
          bucket.windows.set(winKey, win);
        } else {
          win.maxHits = w.maxHits;
          win.penaltySec = w.penaltySec;
        }
        this.pruneWindow(win, nowMs);
        // Ensure local tracking reflects serverHits (out-of-band traffic / initial state)
        if (w.serverHits > win.hits.length) {
          const missing = w.serverHits - win.hits.length;
          for (let i = 0; i < missing; i++) {
            win.hits.push(nowMs);
          }
          win.hits.sort((a, b) => a - b);
        }
      }
    }

    if (response?.status === 429) {
      const extracted = extract429WaitSeconds(response, attemptIndex, nowMs);
      const retryWaitMs = Math.ceil(extracted.seconds * 1000 + this.penaltyMarginMs);
      const until = nowMs + retryWaitMs;
      if (until > bucket.blockedUntil) bucket.blockedUntil = until;
      // Also mirror onto fallbackPolicy if server returned a different policy header
      if (fallbackPolicy && fallbackPolicy !== effectivePolicy) {
        const fb = this.getOrCreateBucket(fallbackPolicy);
        if (until > fb.blockedUntil) fb.blockedUntil = until;
      }
      return { retryWaitMs, retryWaitSec: extracted.seconds, retrySource: extracted.source };
    }

    return null;
  }

  /**
   * Execute an HTTP request function under `policy` with proactive window throttling
   * and automatic HTTP 429 cooldown + retry (up to `maxAttempts`).
   */
  async execute(policy, requestFn, options = {}) {
    const maxAttempts = options.maxAttempts ?? 3;
    const label = options.label ?? policy;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      await this.waitAndReserve(policy);
      const response = await requestFn();
      const info429 = this.recordResponse(policy, response, attempt - 1);

      if (response.status === 429 && info429) {
        const totalSec = Math.ceil(info429.retryWaitMs / 1000);
        if (attempt < maxAttempts) {
          this.logger(
            `  [429] Rate limited on ${label} (${info429.retrySource}: ${Math.ceil(info429.retryWaitSec)}s). Global cooldown set; retrying in ${totalSec}s (attempt ${attempt}/${maxAttempts})...`,
          );
          // Next iteration's waitAndReserve(policy) enforces the global blockedUntil cooldown and reserves 1 slot.
          continue;
        }
        this.logger(
          `  [429] Rate limited on ${label} (${info429.retrySource}: ${Math.ceil(info429.retryWaitSec)}s). Max attempts (${maxAttempts}) reached; bucket remains blocked for ${totalSec}s.`,
        );
        return response;
      }

      return response;
    }
  }

  exportState() {
    const nowMs = this.now();
    const policies = {};
    for (const [key, bucket] of this.buckets.entries()) {
      const windows = {};
      for (const [wk, win] of bucket.windows.entries()) {
        this.pruneWindow(win, nowMs);
        windows[wk] = {
          rule: win.rule,
          maxHits: win.maxHits,
          periodSec: win.periodSec,
          penaltySec: win.penaltySec,
          hits: win.hits.slice(),
        };
      }
      policies[key] = {
        blockedUntil: bucket.blockedUntil > nowMs ? bucket.blockedUntil : 0,
        lastRequestAt: bucket.lastRequestAt,
        windows,
      };
    }
    return { version: 2, savedAt: nowMs, policies };
  }

  importState(raw) {
    if (!raw || raw.version !== 2 || !raw.policies || typeof raw.policies !== 'object') {
      return;
    }
    const nowMs = this.now();
    for (const [policy, data] of Object.entries(raw.policies)) {
      const bucket = this.getOrCreateBucket(policy);
      if (typeof data.blockedUntil === 'number' && data.blockedUntil > nowMs) {
        bucket.blockedUntil = Math.max(bucket.blockedUntil, data.blockedUntil);
      }
      if (typeof data.lastRequestAt === 'number' && data.lastRequestAt > 0) {
        bucket.lastRequestAt = Math.max(bucket.lastRequestAt, data.lastRequestAt);
      }
      if (data.windows && typeof data.windows === 'object') {
        for (const [wk, w] of Object.entries(data.windows)) {
          if (!w || !Number.isFinite(w.maxHits) || !Number.isFinite(w.periodSec)) continue;
          const cutoff = nowMs - w.periodSec * 1000;
          const hits = Array.isArray(w.hits)
            ? w.hits.filter((ts) => typeof ts === 'number' && ts > cutoff).sort((a, b) => a - b)
            : [];
          bucket.windows.set(wk, {
            rule: String(w.rule || 'Ip'),
            maxHits: Math.floor(w.maxHits),
            periodSec: w.periodSec,
            penaltySec: Number.isFinite(w.penaltySec) ? w.penaltySec : 0,
            hits,
          });
        }
      }
    }
  }
}
