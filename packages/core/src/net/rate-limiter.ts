import {
  HttpAbortedError,
  normalizeHeaders,
  throwIfAborted,
  type HttpAbortSignal,
  type HttpRequest,
  type HttpResponse,
  type HttpTransport,
} from './http-transport.js';

export interface RateLimitTriplet {
  count: number;
  periodSeconds: number;
  restrictedSeconds: number;
}

export interface RuleTierBucket {
  rule: string;
  maxHits: number;
  periodSeconds: number;
  restrictedSeconds: number;
  hitTimestamps: number[];
  restrictedUntilMs: number;
}

interface PolicyBucketState {
  rules: Map<string, RuleTierBucket[]>;
  lastObservedRules: string[];
  retryAfterUntilMs: number;
  queue: Promise<void>;
}

export interface RateLimitWaitInfo {
  policy: string;
  waitMs: number;
  rule?: string;
}

export const DEFAULT_GUEST_FETCH_CAP = 22;
export const DEFAULT_GUEST_FETCH_PERIOD_SEC = 305;

export interface SyntheticRateLimitCap {
  maxHits: number;
  periodSeconds: number;
  /** Optional rule label shown in diagnostics/logs (default: 'guest-cf-cap'). */
  rule?: string;
}

interface SyntheticCapState {
  maxHits: number;
  periodSeconds: number;
  rule: string;
  hitTimestamps: number[];
}

export interface RateLimitGuardOptions {
  /** Maximum base wait time before tripping the circuit breaker (default: 5000 ms). */
  maxWaitMs?: number;
  /** Safety margin added to any wait duration to avoid edge bans (default: 500 ms). */
  safetyMarginMs?: number;
  /** Optional custom anti-ban headroom resolver per tier (default: 1 when maxHits >= 3, else 0). */
  headroomResolver?: (maxHits: number, periodSeconds: number) => number;
  /** Optional hook invoked right before sleeping for a rate-limit window. */
  onWait?: (info: RateLimitWaitInfo) => void;
  /** Optional hook invoked immediately after a 429 or server rate-limit state header is recorded (for instant disk persistence). */
  onResponseRecorded?: (info: { status: number; policy: string }) => void;
  /** Clock provider (defaults to Date.now). */
  now?: () => number;
  /** Sleep provider (defaults to global setTimeout). */
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Conservative anti-neighbor headroom for shared CI runners (e.g. GitHub Actions Azure IPs):
 * reserves 4 hits on large windows (`maxHits >= 20`) and 2 hits on smaller windows (`maxHits >= 3`).
 */
export function resolveCiRateLimitHeadroom(maxHits: number): number {
  if (maxHits >= 20) return 4;
  if (maxHits >= 3) return 2;
  return 0;
}

export interface WrapTransportOptions {
  /** Automatically perform 1 retry on HTTP 429 when wait <= `max429RetryWaitMs` (default: false) */
  retryOn429?: boolean;
  /** Maximum Retry-After / restriction wait eligible for automatic 429 retry (default: 5000 ms) */
  max429RetryWaitMs?: number;
}

export interface SerializedRuleTierBucket {
  rule: string;
  maxHits: number;
  periodSeconds: number;
  restrictedSeconds: number;
  hitTimestamps: number[];
  restrictedUntilMs: number;
}

export interface SerializedPolicyState {
  retryAfterUntilMs: number;
  rules: Record<string, SerializedRuleTierBucket[]>;
}

export interface RateLimitTierSummary {
  policy: string;
  rule: string;
  hits: number;
  maxHits: number;
  periodSeconds: number;
  restrictedSeconds: number;
  utilization: number;
  restrictedRemainingMs: number;
}

export interface SerializedRateLimitState {
  version: 1;
  savedAt: number;
  policies: Record<string, SerializedPolicyState>;
}

export class RateLimitExceededError extends Error {
  readonly status = 428;
  readonly policy: string;
  readonly retryAfterMs: number;
  readonly rule: string | undefined;

  constructor(policy: string, retryAfterMs: number, rule?: string) {
    const rulePart = rule ? ` (rule: ${rule})` : '';
    super(
      `Rate limit wait budget exceeded for policy "${policy}"${rulePart}; retry after ${Math.ceil(retryAfterMs)}ms`,
    );
    this.name = 'RateLimitExceededError';
    this.policy = policy;
    this.retryAfterMs = retryAfterMs;
    this.rule = rule;
  }
}

const DEFAULT_MAX_WAIT_MS = 5000;
const DEFAULT_SAFETY_MARGIN_MS = 500;

function defaultSleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  const timerFn = (globalThis as { setTimeout?: (cb: () => void, delay: number) => unknown }).setTimeout;
  if (typeof timerFn !== 'function') {
    return Promise.reject(new Error('No setTimeout implementation available; pass options.sleep'));
  }
  return new Promise((resolve) => {
    timerFn(resolve, ms);
  });
}

/**
 * Parse comma-separated GGG rate-limit triplets (`count:periodSeconds:restrictedSeconds`).
 */
export function parseRateLimitTriplets(headerValue: string | undefined): RateLimitTriplet[] {
  if (!headerValue) {
    return [];
  }
  const triplets: RateLimitTriplet[] = [];
  for (const part of headerValue.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) {
      continue;
    }
    const segments = trimmed.split(':');
    if (segments.length !== 3) {
      continue;
    }
    const count = Number(segments[0]);
    const periodSeconds = Number(segments[1]);
    const restrictedSeconds = Number(segments[2]);
    if (
      !Number.isFinite(count) ||
      !Number.isFinite(periodSeconds) ||
      !Number.isFinite(restrictedSeconds) ||
      count < 0 ||
      periodSeconds <= 0 ||
      restrictedSeconds < 0
    ) {
      continue;
    }
    triplets.push({ count, periodSeconds, restrictedSeconds });
  }
  return triplets;
}

/**
 * Parse HTTP `retry-after` header value (seconds or HTTP date) into milliseconds from `now`.
 */
export function parseRetryAfterMs(headerValue: string | undefined, now: number): number | null {
  if (!headerValue) {
    return null;
  }
  const trimmed = headerValue.trim();
  if (!trimmed) {
    return null;
  }
  const numericSeconds = Number(trimmed);
  if (Number.isFinite(numericSeconds)) {
    return Math.max(0, numericSeconds * 1000);
  }
  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    return Math.max(0, parsedDate - now);
  }
  return null;
}

/**
 * Return `true` if GGG rate-limit headers indicate an authenticated account session
 * (`X-Rate-Limit-Rules` contains `account` case-insensitively, or `X-Rate-Limit-Account` is present).
 */
export function hasAccountRateLimitRule(headers: Record<string, string> | undefined): boolean {
  const normalized = normalizeHeaders(headers);
  const rulesHeader = normalized['x-rate-limit-rules'];
  if (rulesHeader) {
    const rules = rulesHeader
      .split(',')
      .map((r) => r.trim().toLowerCase())
      .filter((r) => r.length > 0);
    if (rules.includes('account')) {
      return true;
    }
  }
  const accountHeader = normalized['x-rate-limit-account'];
  return accountHeader !== undefined && accountHeader.trim().length > 0;
}

/**
 * Return `true` if GGG rate-limit headers declare `ip` rule(s) WITHOUT any `account` rule.
 */
export function hasIpOnlyRateLimitRule(headers: Record<string, string> | undefined): boolean {
  if (hasAccountRateLimitRule(headers)) {
    return false;
  }
  const normalized = normalizeHeaders(headers);
  const rulesHeader = normalized['x-rate-limit-rules'];
  if (!rulesHeader) {
    return false;
  }
  const rules = rulesHeader
    .split(',')
    .map((r) => r.trim().toLowerCase())
    .filter((r) => r.length > 0);
  return rules.includes('ip');
}

/**
 * Passively classify the auth signal exposed by GGG rate-limit response headers.
 * Returns `'account'`, `'ip'` (IP-only, no account rule), or `null` if no relevant header is present.
 */
export function detectRateLimitAuthSignal(
  headers: Record<string, string> | undefined,
): 'account' | 'ip' | null {
  if (hasAccountRateLimitRule(headers)) {
    return 'account';
  }
  if (hasIpOnlyRateLimitRule(headers)) {
    return 'ip';
  }
  return null;
}

/**
 * In-memory GGG rate-limit guard implementing sliding-window tracking,
 * multi-rule/multi-tier triplet parsing, Retry-After handling,
 * and a 428 circuit-breaker when required waits exceed `maxWaitMs`.
 */
export class RateLimitGuard {
  private readonly policies = new Map<string, PolicyBucketState>();
  private readonly syntheticCaps = new Map<string, SyntheticCapState>();
  private readonly maxWaitMs: number;
  private readonly safetyMarginMs: number;
  private readonly headroomResolver: ((maxHits: number, periodSeconds: number) => number) | undefined;
  private readonly onWait: ((info: RateLimitWaitInfo) => void) | undefined;
  private readonly onResponseRecorded:
    | ((info: { status: number; policy: string }) => void)
    | undefined;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: RateLimitGuardOptions = {}) {
    this.maxWaitMs = options.maxWaitMs ?? DEFAULT_MAX_WAIT_MS;
    this.safetyMarginMs = options.safetyMarginMs ?? DEFAULT_SAFETY_MARGIN_MS;
    this.headroomResolver = options.headroomResolver;
    this.onWait = options.onWait;
    this.onResponseRecorded = options.onResponseRecorded;
    this.now = options.now ?? (() => Date.now());
    this.sleep = options.sleep ?? defaultSleep;
  }

  /**
   * Install or clear a client-side synthetic sliding-window cap on `policy`
   * (e.g. `22/305s` on `trade-fetch-request-limit` to stay below Cloudflare's hidden guest WAF limit).
   * When activated mid-run, seeds recent timestamps from observed server buckets so
   * already-consumed requests in the current window are respected.
   */
  setSyntheticCap(policy: string, cap: SyntheticRateLimitCap | null): void {
    if (!cap) {
      this.syntheticCaps.delete(policy);
      return;
    }
    const maxHits = Math.max(1, Math.floor(cap.maxHits));
    const periodSeconds = Math.max(1, cap.periodSeconds);
    const rule = cap.rule?.trim() || 'guest-cf-cap';
    const now = this.now();
    const cutoff = now - periodSeconds * 1000;

    let seedTimestamps: number[] = [];
    const existingSyn = this.syntheticCaps.get(policy);
    if (existingSyn) {
      seedTimestamps = existingSyn.hitTimestamps.filter((ts) => ts > cutoff);
    } else {
      const state = this.policies.get(policy);
      if (state) {
        for (const tiers of state.rules.values()) {
          for (const tier of tiers) {
            const recent = tier.hitTimestamps.filter((ts) => ts > cutoff);
            if (recent.length > seedTimestamps.length) {
              seedTimestamps = recent.slice();
            }
          }
        }
      }
    }

    this.syntheticCaps.set(policy, {
      maxHits,
      periodSeconds,
      rule,
      hitTimestamps: seedTimestamps.sort((a, b) => a - b),
    });
  }

  getSyntheticCap(policy: string): SyntheticRateLimitCap | undefined {
    const syn = this.syntheticCaps.get(policy);
    if (!syn) {
      return undefined;
    }
    return {
      maxHits: syn.maxHits,
      periodSeconds: syn.periodSeconds,
      rule: syn.rule,
    };
  }

  /**
   * Wait for an available slot under `policy`, or throw `RateLimitExceededError` (status 428)
   * if the required delay exceeds `maxWaitMs`. If `signal` is aborted while queued or waiting,
   * rejects immediately with `HttpAbortedError` without reserving a slot or blocking the queue.
   */
  async acquire(policy: string, signal?: HttpAbortSignal): Promise<void> {
    throwIfAborted(signal);
    const state = this.getOrCreatePolicyState(policy);

    const run = state.queue.then(async () => {
      throwIfAborted(signal);
      await this.waitAndReserve(policy, state, signal);
    });

    // Keep queue alive even when an individual acquire rejects with 428 or abort
    state.queue = run.catch(() => undefined);
    if (!signal) {
      return run;
    }

    return new Promise<void>((resolve, reject) => {
      const onAbort = () => {
        reject(new HttpAbortedError());
      };
      signal.addEventListener('abort', onAbort, { once: true });
      run.then(
        () => {
          signal.removeEventListener('abort', onAbort);
          resolve();
        },
        (err) => {
          signal.removeEventListener('abort', onAbort);
          reject(err);
        },
      );
    });
  }

  /**
   * Parse GGG rate-limit headers from an HTTP response and update in-memory buckets.
   */
  recordResponse(
    response: Pick<HttpResponse, 'status' | 'headers'>,
    fallbackPolicy?: string,
  ): void {
    const now = this.now();
    const headers = normalizeHeaders(response.headers);
    const policyName = headers['x-rate-limit-policy']?.trim() || fallbackPolicy;
    if (!policyName) {
      return;
    }

    const state = this.getOrCreatePolicyState(policyName);

    const retryAfterMs = parseRetryAfterMs(headers['retry-after'], now);
    if (retryAfterMs !== null) {
      state.retryAfterUntilMs = Math.max(state.retryAfterUntilMs, now + retryAfterMs);
    } else if (response.status === 429) {
      // Conservative backoff when a 429 arrives without a Retry-After header
      state.retryAfterUntilMs = Math.max(state.retryAfterUntilMs, now + 10_000);
    }

    const shouldNotify =
      response.status === 429 ||
      retryAfterMs !== null ||
      Boolean(headers['x-rate-limit-ip-state']) ||
      Boolean(headers['x-rate-limit-account-state']);

    const rulesHeader = headers['x-rate-limit-rules'];
    if (!rulesHeader) {
      if (shouldNotify) {
        this.onResponseRecorded?.({ status: response.status, policy: policyName });
      }
      return;
    }

    const ruleNames = rulesHeader
      .split(',')
      .map((r) => r.trim())
      .filter((r) => r.length > 0);
    state.lastObservedRules = ruleNames.map((r) => r.toLowerCase());

    for (const ruleName of ruleNames) {
      const ruleKey = ruleName.toLowerCase();
      const limitTriplets = parseRateLimitTriplets(headers[`x-rate-limit-${ruleKey}`]);
      const stateTriplets = parseRateLimitTriplets(headers[`x-rate-limit-${ruleKey}-state`]);

      if (limitTriplets.length === 0) {
        continue;
      }

      const existingTiers = state.rules.get(ruleKey) ?? [];
      const updatedTiers: RuleTierBucket[] = [];

      for (let i = 0; i < limitTriplets.length; i++) {
        const limit = limitTriplets[i]!;
        const stateMatch =
          stateTriplets.find((s) => s.periodSeconds === limit.periodSeconds) ??
          stateTriplets[i];

        const prevTier = existingTiers.find(
          (t) => t.periodSeconds === limit.periodSeconds,
        );

        const tier: RuleTierBucket = prevTier
          ? {
              rule: ruleName,
              maxHits: limit.count,
              periodSeconds: limit.periodSeconds,
              restrictedSeconds: limit.restrictedSeconds,
              hitTimestamps: prevTier.hitTimestamps,
              restrictedUntilMs: prevTier.restrictedUntilMs,
            }
          : {
              rule: ruleName,
              maxHits: limit.count,
              periodSeconds: limit.periodSeconds,
              restrictedSeconds: limit.restrictedSeconds,
              hitTimestamps: [],
              restrictedUntilMs: 0,
            };

        this.pruneExpiredHits(tier, now);

        if (stateMatch) {
          if (stateMatch.restrictedSeconds > 0) {
            tier.restrictedUntilMs = Math.max(
              tier.restrictedUntilMs,
              now + stateMatch.restrictedSeconds * 1000,
            );
          }

          const serverHits = Math.max(0, Math.floor(stateMatch.count));
          // Always take Math.max(localHits, serverHits) so out-of-band PoE2 / browser requests
          // are reflected across all tiers (short, medium, long) without erasing local reservations.
          if (tier.hitTimestamps.length < serverHits) {
            const missing = serverHits - tier.hitTimestamps.length;
            for (let k = 0; k < missing; k++) {
              tier.hitTimestamps.push(now);
            }
          }
        }

        updatedTiers.push(tier);
      }

      state.rules.set(ruleKey, updatedTiers);
    }

    if (shouldNotify) {
      this.onResponseRecorded?.({ status: response.status, policy: policyName });
    }
  }

  /**
   * Current highest bucket utilization in [0, 1] across all rules/tiers of `policy`.
   */
  getBucketUtilization(policy: string): number {
    const state = this.policies.get(policy);
    if (!state) {
      return 0;
    }

    const now = this.now();
    if (state.retryAfterUntilMs > now) {
      return 1;
    }

    let maxUtil = 0;
    for (const tiers of state.rules.values()) {
      for (const tier of tiers) {
        this.pruneExpiredHits(tier, now);
        if (tier.restrictedUntilMs > now) {
          return 1;
        }
        if (tier.maxHits <= 0) {
          return 1;
        }
        const util = Math.min(1, tier.hitTimestamps.length / tier.maxHits);
        if (util > maxUtil) {
          maxUtil = util;
        }
      }
    }
    return maxUtil;
  }

  /**
   * Required base wait time in milliseconds before the next request under `policy` can proceed.
   */
  getRequiredWaitMs(policy: string): number {
    const state = this.policies.get(policy);
    if (!state && !this.syntheticCaps.has(policy)) {
      return 0;
    }
    const now = this.now();
    return this.computeRequiredWait(policy, state, now).requiredBaseWaitMs;
  }

  /**
   * Return the exact epoch timestamp (ms) until which any of `policies` is explicitly
   * blocked by an active `Retry-After` or GGG tier restriction, or `0` if unblocked.
   */
  getBlockedUntilMs(policies?: readonly string[]): number {
    const targetNames =
      policies && policies.length > 0
        ? Array.from(new Set(policies))
        : Array.from(new Set([...this.policies.keys(), ...this.syntheticCaps.keys()]));
    const now = this.now();
    let maxBlockedUntil = 0;

    for (const name of targetNames) {
      const state = this.policies.get(name);
      if (!state) {
        continue;
      }
      if (state.retryAfterUntilMs > now && state.retryAfterUntilMs > maxBlockedUntil) {
        maxBlockedUntil = state.retryAfterUntilMs;
      }
      for (const tiers of state.rules.values()) {
        for (const tier of tiers) {
          this.pruneExpiredHits(tier, now);
          if (tier.restrictedUntilMs > now && tier.restrictedUntilMs > maxBlockedUntil) {
            maxBlockedUntil = tier.restrictedUntilMs;
          }
        }
      }
    }

    return maxBlockedUntil;
  }

  /**
   * Compute the exact monotonic delay (ms) until all active sliding-window tiers across
   * `policies` fall strictly below `maxUtilization` (e.g. `0.72` for background tasks),
   * returning a concise human-readable `blockingLabel` (e.g. `"4/5 (10s)"`).
   * Never invents an arbitrary constant retry delay.
   */
  getWaitUntilUtilizationBelow(
    policies: readonly string[],
    maxUtilization: number,
  ): { waitMs: number; blockingLabel?: string } {
    const targetNames =
      policies.length > 0
        ? Array.from(new Set(policies))
        : Array.from(new Set([...this.policies.keys(), ...this.syntheticCaps.keys()]));
    const now = this.now();
    let maxWaitMs = 0;
    let blockingLabel: string | undefined;

    for (const name of targetNames) {
      const state = this.policies.get(name);
      if (state) {
        if (state.retryAfterUntilMs > now) {
          const w = state.retryAfterUntilMs - now;
          if (w > maxWaitMs) {
            maxWaitMs = w;
            blockingLabel = `Retry-After`;
          }
        }
        for (const tiers of state.rules.values()) {
          for (const tier of tiers) {
            this.pruneExpiredHits(tier, now);
            if (tier.restrictedUntilMs > now) {
              const w = tier.restrictedUntilMs - now;
              if (w > maxWaitMs) {
                maxWaitMs = w;
                blockingLabel = `${tier.hitTimestamps.length}/${tier.maxHits} (${tier.periodSeconds}s)`;
              }
              continue;
            }
            if (tier.maxHits <= 0) {
              continue;
            }
            // Keep at most `maxAllowedHits` inside the window so `hits / maxHits < maxUtilization`,
            // AND always wait proactively when `currentHits >= max - 1` on any tier (short, 60s, 300s)
            // so background scans never trip a 600s penalty.
            const maxAllowedHits = Math.max(0, Math.floor(tier.maxHits * maxUtilization));
            const effectiveMaxHits = Math.max(
              0,
              Math.min(tier.maxHits - 2, maxAllowedHits),
            );
            if (tier.hitTimestamps.length > effectiveMaxHits) {
              const excessCount = tier.hitTimestamps.length - effectiveMaxHits;
              const releaseHitTs = tier.hitTimestamps[excessCount - 1];
              if (releaseHitTs !== undefined) {
                const releaseAtMs = releaseHitTs + tier.periodSeconds * 1000 + this.safetyMarginMs;
                const w = Math.max(0, releaseAtMs - now);
                if (w > maxWaitMs) {
                  maxWaitMs = w;
                  blockingLabel = `${tier.hitTimestamps.length}/${tier.maxHits} (${tier.periodSeconds}s)`;
                }
              }
            }
          }
        }
      }

      const syn = this.syntheticCaps.get(name);
      if (syn) {
        this.pruneSyntheticHits(syn, now);
        const effectiveMaxHits = Math.max(1, Math.min(syn.maxHits - 1, Math.floor(syn.maxHits * maxUtilization)));
        if (syn.hitTimestamps.length > effectiveMaxHits) {
          const excessCount = syn.hitTimestamps.length - effectiveMaxHits;
          const releaseHitTs = syn.hitTimestamps[excessCount - 1];
          if (releaseHitTs !== undefined) {
            const releaseAtMs = releaseHitTs + syn.periodSeconds * 1000 + this.safetyMarginMs;
            const w = Math.max(0, releaseAtMs - now);
            if (w > maxWaitMs) {
              maxWaitMs = w;
              blockingLabel = `${syn.hitTimestamps.length}/${syn.maxHits} (${syn.periodSeconds}s)`;
            }
          }
        }
      }
    }

    return blockingLabel !== undefined
      ? { waitMs: maxWaitMs, blockingLabel }
      : { waitMs: maxWaitMs };
  }

  /**
   * Return the maximum bucket utilization in [0, 1], maximum active cooldown/wait,
   * and per-tier telemetry across all matching policies (or all tracked policies if none specified).
   */
  getAggregateStatus(policies?: readonly string[]): {
    maxUtilization: number;
    cooldownMs: number;
    tiers: RateLimitTierSummary[];
  } {
    const targetNames =
      policies && policies.length > 0
        ? Array.from(new Set(policies))
        : Array.from(new Set([...this.policies.keys(), ...this.syntheticCaps.keys()]));

    let maxUtilization = 0;
    let cooldownMs = 0;
    const tiers: RateLimitTierSummary[] = [];
    const now = this.now();

    for (const name of targetNames) {
      const util = this.getBucketUtilization(name);
      if (util > maxUtilization) {
        maxUtilization = util;
      }
      const state = this.policies.get(name);
      const syn = this.syntheticCaps.get(name);
      if (state) {
        const wait = this.computeRequiredWait(name, state, now).requiredBaseWaitMs;
        if (wait > cooldownMs) {
          cooldownMs = wait;
        }
        for (const ruleTiers of state.rules.values()) {
          for (const tier of ruleTiers) {
            this.pruneExpiredHits(tier, now);
            const restrictedRemainingMs =
              tier.restrictedUntilMs > now ? tier.restrictedUntilMs - now : 0;
            const tierUtil =
              restrictedRemainingMs > 0 || tier.maxHits <= 0
                ? 1
                : Math.min(1, tier.hitTimestamps.length / tier.maxHits);
            tiers.push({
              policy: name,
              rule: tier.rule,
              hits: tier.hitTimestamps.length,
              maxHits: tier.maxHits,
              periodSeconds: tier.periodSeconds,
              restrictedSeconds: tier.restrictedSeconds,
              utilization: tierUtil,
              restrictedRemainingMs,
            });
          }
        }
      }
      if (syn) {
        if (!state) {
          const wait = this.computeRequiredWait(name, undefined, now).requiredBaseWaitMs;
          if (wait > cooldownMs) {
            cooldownMs = wait;
          }
        }
        this.pruneSyntheticHits(syn, now);
        const synUtil = Math.min(1, syn.hitTimestamps.length / syn.maxHits);
        if (synUtil > maxUtilization) {
          maxUtilization = synUtil;
        }
        tiers.push({
          policy: name,
          rule: syn.rule,
          hits: syn.hitTimestamps.length,
          maxHits: syn.maxHits,
          periodSeconds: syn.periodSeconds,
          restrictedSeconds: 0,
          utilization: synUtil,
          restrictedRemainingMs: 0,
        });
      }
    }

    return { maxUtilization, cooldownMs, tiers };
  }

  /**
   * Serialize active rate-limit buckets and cooldown timestamps for persistence across runs.
   */
  exportState(): SerializedRateLimitState {
    const now = this.now();
    const policies: Record<string, SerializedPolicyState> = {};

    for (const [policyName, state] of this.policies.entries()) {
      const serializedRules: Record<string, SerializedRuleTierBucket[]> = {};
      let hasActiveData = state.retryAfterUntilMs > now;

      for (const [ruleKey, tiers] of state.rules.entries()) {
        const activeTiers: SerializedRuleTierBucket[] = [];
        for (const tier of tiers) {
          this.pruneExpiredHits(tier, now);
          if (tier.hitTimestamps.length > 0 || tier.restrictedUntilMs > now) {
            hasActiveData = true;
          }
          activeTiers.push({
            rule: tier.rule,
            maxHits: tier.maxHits,
            periodSeconds: tier.periodSeconds,
            restrictedSeconds: tier.restrictedSeconds,
            hitTimestamps: [...tier.hitTimestamps],
            restrictedUntilMs: tier.restrictedUntilMs,
          });
        }
        if (activeTiers.length > 0) {
          serializedRules[ruleKey] = activeTiers;
        }
      }

      if (hasActiveData) {
        policies[policyName] = {
          retryAfterUntilMs: state.retryAfterUntilMs > now ? state.retryAfterUntilMs : 0,
          rules: serializedRules,
        };
      }
    }

    return {
      version: 1,
      savedAt: now,
      policies,
    };
  }

  /**
   * Restore previously persisted rate-limit buckets, pruning expired hits and cooldowns.
   */
  importState(serialized: SerializedRateLimitState): void {
    if (!serialized || serialized.version !== 1 || !serialized.policies) {
      return;
    }
    const now = this.now();

    for (const [policyName, savedPolicy] of Object.entries(serialized.policies)) {
      if (!savedPolicy || typeof savedPolicy !== 'object') {
        continue;
      }
      const state = this.getOrCreatePolicyState(policyName);
      if (
        typeof savedPolicy.retryAfterUntilMs === 'number' &&
        savedPolicy.retryAfterUntilMs > now
      ) {
        state.retryAfterUntilMs = Math.max(
          state.retryAfterUntilMs,
          savedPolicy.retryAfterUntilMs,
        );
      }

      if (savedPolicy.rules && typeof savedPolicy.rules === 'object') {
        for (const [ruleKey, savedTiers] of Object.entries(savedPolicy.rules)) {
          if (!Array.isArray(savedTiers)) {
            continue;
          }
          const restoredTiers: RuleTierBucket[] = [];
          for (const t of savedTiers) {
            if (
              !t ||
              typeof t.periodSeconds !== 'number' ||
              t.periodSeconds <= 0 ||
              typeof t.maxHits !== 'number'
            ) {
              continue;
            }
            const bucket: RuleTierBucket = {
              rule: typeof t.rule === 'string' ? t.rule : ruleKey,
              maxHits: t.maxHits,
              periodSeconds: t.periodSeconds,
              restrictedSeconds: typeof t.restrictedSeconds === 'number' ? t.restrictedSeconds : 0,
              hitTimestamps: Array.isArray(t.hitTimestamps)
                ? t.hitTimestamps
                    .filter((ts) => typeof ts === 'number' && Number.isFinite(ts))
                    .sort((a, b) => a - b)
                : [],
              restrictedUntilMs:
                typeof t.restrictedUntilMs === 'number' && t.restrictedUntilMs > now
                  ? t.restrictedUntilMs
                  : 0,
            };
            this.pruneExpiredHits(bucket, now);
            restoredTiers.push(bucket);
          }
          if (restoredTiers.length > 0) {
            state.rules.set(ruleKey, restoredTiers);
          }
        }
      }
    }
  }

  /**
   * Wrap an `HttpTransport` so every request is guarded by this `RateLimitGuard`.
   */
  wrapTransport(
    transport: HttpTransport,
    resolvePolicy: (req: HttpRequest) => string = () => 'default',
    options: WrapTransportOptions = {},
  ): HttpTransport {
    const retryOn429 = options.retryOn429 ?? false;
    const max429RetryWaitMs = options.max429RetryWaitMs ?? DEFAULT_MAX_WAIT_MS;

    return {
      request: async (req: HttpRequest): Promise<HttpResponse> => {
        const policy = resolvePolicy(req);
        throwIfAborted(req.signal);
        await this.acquire(policy, req.signal);
        throwIfAborted(req.signal);
        const response = await transport.request(req);
        this.recordResponse(response, policy);
        throwIfAborted(req.signal);

        if (retryOn429 && !req.skip429Retry && response.status === 429) {
          const observedPolicy =
            normalizeHeaders(response.headers)['x-rate-limit-policy']?.trim() || policy;
          const waitMs = Math.max(
            this.getRequiredWaitMs(policy),
            this.getRequiredWaitMs(observedPolicy),
          );
          if (waitMs <= max429RetryWaitMs) {
            await this.acquire(observedPolicy, req.signal);
            throwIfAborted(req.signal);
            const retryResponse = await transport.request(req);
            this.recordResponse(retryResponse, observedPolicy);
            return retryResponse;
          }
        }

        return response;
      },
    };
  }

  private pruneSyntheticHits(syn: SyntheticCapState, now: number): void {
    const cutoff = now - syn.periodSeconds * 1000;
    while (syn.hitTimestamps.length > 0 && (syn.hitTimestamps[0] ?? 0) <= cutoff) {
      syn.hitTimestamps.shift();
    }
  }

  private computeRequiredWait(
    policy: string,
    state: PolicyBucketState | undefined,
    now: number,
  ): { requiredBaseWaitMs: number; blockingRule: string | undefined } {
    let requiredBaseWaitMs = 0;
    let blockingRule: string | undefined;

    if (state) {
      if (state.retryAfterUntilMs > now) {
        requiredBaseWaitMs = state.retryAfterUntilMs - now;
      }

      for (const tiers of state.rules.values()) {
        for (const tier of tiers) {
          this.pruneExpiredHits(tier, now);

          if (tier.restrictedUntilMs > now) {
            const restrictionWait = tier.restrictedUntilMs - now;
            if (restrictionWait > requiredBaseWaitMs) {
              requiredBaseWaitMs = restrictionWait;
              blockingRule = tier.rule;
            }
          }

          if (tier.maxHits <= 0) {
            const periodWait = tier.periodSeconds * 1000;
            if (periodWait > requiredBaseWaitMs) {
              requiredBaseWaitMs = periodWait;
              blockingRule = tier.rule;
            }
            continue;
          }

          // Anti-ban headroom (default 1 when maxHits >= 3, or custom CI resolver) so we
          // stop/wait BEFORE sending the request that could trip a 600s server restriction.
          const rawHeadroom = this.headroomResolver
            ? this.headroomResolver(tier.maxHits, tier.periodSeconds)
            : tier.maxHits >= 3
              ? 1
              : 0;
          const headroom = Math.max(0, Math.min(tier.maxHits - 1, Math.floor(rawHeadroom)));
          const effectiveMaxHits = tier.maxHits - headroom;
          if (tier.hitTimestamps.length >= effectiveMaxHits) {
            const oldestBlockingIndex = tier.hitTimestamps.length - effectiveMaxHits;
            const oldestBlockingHit = tier.hitTimestamps[oldestBlockingIndex];
            if (oldestBlockingHit !== undefined) {
              const windowWait = oldestBlockingHit + tier.periodSeconds * 1000 - now;
              if (windowWait > requiredBaseWaitMs) {
                requiredBaseWaitMs = windowWait;
                blockingRule = tier.rule;
              }
            }
          }
        }
      }
    }

    const syn = this.syntheticCaps.get(policy);
    if (syn) {
      this.pruneSyntheticHits(syn, now);
      if (syn.hitTimestamps.length >= syn.maxHits) {
        const oldestBlockingIndex = syn.hitTimestamps.length - syn.maxHits;
        const oldestBlockingHit = syn.hitTimestamps[oldestBlockingIndex];
        if (oldestBlockingHit !== undefined) {
          const synWait = oldestBlockingHit + syn.periodSeconds * 1000 - now;
          if (synWait > requiredBaseWaitMs) {
            requiredBaseWaitMs = synWait;
            blockingRule = syn.rule;
          }
        }
      }
    }

    return { requiredBaseWaitMs, blockingRule };
  }

  private async waitAndReserve(
    policy: string,
    state: PolicyBucketState,
    signal?: HttpAbortSignal,
  ): Promise<void> {
    while (true) {
      throwIfAborted(signal);
      const now = this.now();
      const { requiredBaseWaitMs, blockingRule } = this.computeRequiredWait(policy, state, now);

      if (requiredBaseWaitMs <= 0) {
        // Reserve one slot in every tracked tier of this policy
        for (const tiers of state.rules.values()) {
          for (const tier of tiers) {
            tier.hitTimestamps.push(now);
          }
        }
        const syn = this.syntheticCaps.get(policy);
        if (syn) {
          syn.hitTimestamps.push(now);
        }
        return;
      }

      const waitWithMarginMs = requiredBaseWaitMs + this.safetyMarginMs;
      if (requiredBaseWaitMs > this.maxWaitMs) {
        throw new RateLimitExceededError(policy, waitWithMarginMs, blockingRule);
      }

      if (this.onWait) {
        const info: RateLimitWaitInfo = { policy, waitMs: waitWithMarginMs };
        if (blockingRule !== undefined) {
          info.rule = blockingRule;
        }
        this.onWait(info);
      }
      await this.sleepAbortable(waitWithMarginMs, signal);
    }
  }

  private sleepAbortable(ms: number, signal?: HttpAbortSignal): Promise<void> {
    if (!signal) {
      return this.sleep(ms);
    }
    if (signal.aborted) {
      return Promise.reject(new HttpAbortedError());
    }
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const onAbort = () => {
        if (settled) return;
        settled = true;
        reject(new HttpAbortedError());
      };
      signal.addEventListener('abort', onAbort, { once: true });
      this.sleep(ms).then(
        () => {
          signal.removeEventListener('abort', onAbort);
          if (settled) return;
          settled = true;
          resolve();
        },
        (err) => {
          signal.removeEventListener('abort', onAbort);
          if (settled) return;
          settled = true;
          reject(err);
        },
      );
    });
  }

  /**
   * Last normalized `X-Rate-Limit-Rules` names observed for `policy` (lowercase).
   */
  getLastObservedRules(policy: string): string[] {
    const state = this.policies.get(policy);
    return state ? [...state.lastObservedRules] : [];
  }

  private getOrCreatePolicyState(policy: string): PolicyBucketState {
    let state = this.policies.get(policy);
    if (!state) {
      state = {
        rules: new Map(),
        lastObservedRules: [],
        retryAfterUntilMs: 0,
        queue: Promise.resolve(),
      };
      this.policies.set(policy, state);
    }
    return state;
  }

  private pruneExpiredHits(tier: RuleTierBucket, now: number): void {
    const cutoff = now - tier.periodSeconds * 1000;
    let removeCount = 0;
    while (
      removeCount < tier.hitTimestamps.length &&
      tier.hitTimestamps[removeCount]! <= cutoff
    ) {
      removeCount++;
    }
    if (removeCount > 0) {
      tier.hitTimestamps.splice(0, removeCount);
    }
  }
}
