import type { RateLimitTierSummary, TradeAuthStatus } from '@poe2-pricecheck/core';
import type { RateLimitSnapshot } from '../services/pricecheck-service.js';

export type RateLimitLevel = 'ok' | 'warn' | 'crit';

export interface DecayedRateLimitState {
  searchUtilization: number;
  fetchUtilization: number;
  maxUtilization: number;
  cooldownMs: number;
  tiers: RateLimitTierSummary[];
  hasActiveCounters: boolean;
  elapsedSinceHttpMs: number;
}

export interface RateLimitPresentation {
  level: RateLimitLevel;
  pct: number;
  cooldownSecs: number;
  displayText: string;
  barWidthPct: number;
  tooltip: string;
  hasActiveCounters: boolean;
}

/**
 * Format a rate-limit window duration in seconds into a concise human-readable French label.
 */
export function formatRateLimitPeriod(periodSeconds: number): string {
  if (!Number.isFinite(periodSeconds) || periodSeconds <= 0) {
    return '0s';
  }
  if (periodSeconds < 60) {
    return `${Math.round(periodSeconds)}s`;
  }
  if (periodSeconds < 3600) {
    const mins = Math.floor(periodSeconds / 60);
    const remSecs = Math.round(periodSeconds % 60);
    return remSecs === 0 ? `${mins} min` : `${mins} min ${remSecs}s`;
  }
  const hours = Math.floor(periodSeconds / 3600);
  const remMins = Math.round((periodSeconds % 3600) / 60);
  return remMins === 0 ? `${hours} h` : `${hours} h ${remMins} min`;
}

/**
 * Apply local time-based decay to Trade2 rate-limit counters so expired short windows
 * (e.g. 4s/10s/12s/60s/300s/21600s) return to 0 without needing another HTTP call.
 */
export function computeDecayedRateLimit(
  snapshot: RateLimitSnapshot,
  nowMs: number,
  fallbackRefMs?: number,
): DecayedRateLimitState {
  const capturedAtMs = snapshot.capturedAtMs ?? fallbackRefMs ?? nowMs;
  const lastHttpAtMs = snapshot.lastHttpAtMs ?? capturedAtMs;
  const elapsedSinceCapturedMs = Math.max(0, nowMs - capturedAtMs);
  const elapsedSinceHttpMs = Math.max(0, nowMs - lastHttpAtMs);

  const cooldownMs = Math.max(0, snapshot.cooldownMs - elapsedSinceCapturedMs);
  const rawTiers = snapshot.tiers ?? [];

  if (rawTiers.length === 0) {
    const maxUtilization =
      snapshot.cooldownMs > 0 && cooldownMs === 0 ? 0 : snapshot.maxUtilization;
    return {
      searchUtilization:
        snapshot.cooldownMs > 0 && cooldownMs === 0 ? 0 : snapshot.searchUtilization,
      fetchUtilization:
        snapshot.cooldownMs > 0 && cooldownMs === 0 ? 0 : snapshot.fetchUtilization,
      maxUtilization,
      cooldownMs,
      tiers: [],
      hasActiveCounters: cooldownMs > 0,
      elapsedSinceHttpMs,
    };
  }

  let searchUtilization = 0;
  let fetchUtilization = 0;
  let maxUtilization = cooldownMs > 0 ? 1 : 0;
  let hasActiveCounters = cooldownMs > 0;

  const tiers: RateLimitTierSummary[] = rawTiers.map((tier) => {
    const periodMs = tier.periodSeconds * 1000;
    const restrictedRemainingMs = Math.max(
      0,
      tier.restrictedRemainingMs - elapsedSinceCapturedMs,
    );
    const hits = elapsedSinceHttpMs >= periodMs ? 0 : tier.hits;
    const utilization =
      restrictedRemainingMs > 0 || tier.maxHits <= 0
        ? 1
        : Math.min(1, hits / tier.maxHits);

    if (hits > 0 || restrictedRemainingMs > 0) {
      hasActiveCounters = true;
    }
    if (utilization > maxUtilization) {
      maxUtilization = utilization;
    }
    if (tier.policy.includes('search') && utilization > searchUtilization) {
      searchUtilization = utilization;
    }
    if (tier.policy.includes('fetch') && utilization > fetchUtilization) {
      fetchUtilization = utilization;
    }

    return {
      ...tier,
      hits,
      utilization,
      restrictedRemainingMs,
    };
  });

  return {
    searchUtilization,
    fetchUtilization,
    maxUtilization,
    cooldownMs,
    tiers,
    hasActiveCounters,
    elapsedSinceHttpMs,
  };
}

function getPolicyLabel(policy: string): string {
  if (policy.includes('search')) return 'Recherches';
  if (policy.includes('fetch')) return 'Détails';
  return policy;
}

function getPolicyOrder(label: string): number {
  if (label === 'Recherches') return 0;
  if (label === 'Détails') return 1;
  return 2;
}

function deduplicateTiersForDisplay(tiers: RateLimitTierSummary[]): RateLimitTierSummary[] {
  const byKey = new Map<string, RateLimitTierSummary>();
  for (const t of tiers) {
    const key = `${getPolicyLabel(t.policy)}:${t.periodSeconds}`;
    const existing = byKey.get(key);
    if (
      !existing ||
      t.utilization > existing.utilization ||
      (t.utilization === existing.utilization && t.hits > existing.hits)
    ) {
      byKey.set(key, t);
    }
  }
  return Array.from(byKey.values()).sort((a, b) => {
    const orderDiff = getPolicyOrder(getPolicyLabel(a.policy)) - getPolicyOrder(getPolicyLabel(b.policy));
    if (orderDiff !== 0) return orderDiff;
    return a.periodSeconds - b.periodSeconds;
  });
}

function pickBottleneckTier(tiers: RateLimitTierSummary[]): RateLimitTierSummary | undefined {
  if (tiers.length === 0) return undefined;
  let best = tiers[0]!;
  for (const t of tiers) {
    if (
      t.utilization > best.utilization ||
      (t.utilization === best.utilization && t.periodSeconds < best.periodSeconds)
    ) {
      best = t;
    }
  }
  return best;
}

function pickSummaryTier(tiers: RateLimitTierSummary[]): RateLimitTierSummary | undefined {
  if (tiers.length === 0) return undefined;
  const searchTiers = tiers.filter((t) => t.policy.includes('search'));
  const pool = searchTiers.length > 0 ? searchTiers : tiers;

  const active = pool.filter((t) => t.hits > 0);
  if (active.length > 0) {
    return pickBottleneckTier(active);
  }
  return [...pool].sort((a, b) => a.periodSeconds - b.periodSeconds)[0];
}

/**
 * Build the footer badge state and human-readable French tooltip for Trade2 rate limits.
 */
export function buildRateLimitPresentation(
  snapshot: RateLimitSnapshot,
  nowMs: number,
  fallbackRefMs?: number,
  authStatus?: TradeAuthStatus,
): RateLimitPresentation {
  const decayed = computeDecayedRateLimit(snapshot, nowMs, fallbackRefMs);
  const cooldownSecs = decayed.cooldownMs > 0 ? Math.ceil(decayed.cooldownMs / 1000) : 0;
  const pct = Math.min(100, Math.max(0, Math.round(decayed.maxUtilization * 100)));

  const level: RateLimitLevel =
    cooldownSecs > 0 || pct >= 80 ? 'crit' : pct >= 50 ? 'warn' : 'ok';

  const displayTiers = deduplicateTiersForDisplay(decayed.tiers);
  const bottleneckTier = pickBottleneckTier(displayTiers);
  const summaryTier = pickSummaryTier(displayTiers);

  let displayText: string;
  if (level === 'ok') {
    displayText = 'API';
  } else if (level === 'warn') {
    displayText = `${pct}%`;
  } else if (cooldownSecs > 0) {
    displayText = `Pause ${cooldownSecs}s`;
  } else if (bottleneckTier) {
    displayText = `${bottleneckTier.hits}/${bottleneckTier.maxHits}`;
  } else {
    displayText = `${pct}%`;
  }

  const barWidthPct =
    cooldownSecs > 0 ? 100 : pct > 0 ? Math.max(pct, 14) : 0;

  // Build French human-readable tooltip
  let summaryLine: string;
  if (cooldownSecs > 0) {
    summaryLine = `Quota presque atteint — attendre ${cooldownSecs} s`;
  } else if (level === 'crit') {
    const waitMs = bottleneckTier
      ? Math.max(1000, bottleneckTier.periodSeconds * 1000 - decayed.elapsedSinceHttpMs)
      : 1000;
    const waitSecs = Math.max(1, Math.ceil(waitMs / 1000));
    summaryLine = `Quota presque atteint — attendre ${waitSecs} s`;
  } else if (summaryTier) {
    const remaining = Math.max(0, summaryTier.maxHits - summaryTier.hits);
    const isSearch = summaryTier.policy.includes('search');
    const noun = isSearch
      ? remaining > 1
        ? 'recherches restantes'
        : 'recherche restante'
      : remaining > 1
        ? 'requêtes restantes'
        : 'requête restante';
    summaryLine = `API Trade2 disponible (${remaining}/${summaryTier.maxHits} ${noun} sur ${formatRateLimitPeriod(summaryTier.periodSeconds)})`;
  } else {
    summaryLine = 'API Trade2 disponible';
  }

  const lines: string[] = [summaryLine];
  const effectiveAuthStatus = authStatus ?? snapshot.authStatus;
  if (effectiveAuthStatus === 'none') {
    lines.push('Mode invité');
  }
  if (displayTiers.length > 0) {
    const byLabel = new Map<string, string[]>();
    for (const t of displayTiers) {
      const label = getPolicyLabel(t.policy);
      const list = byLabel.get(label) ?? [];
      list.push(`${t.hits}/${t.maxHits} (${formatRateLimitPeriod(t.periodSeconds)})`);
      byLabel.set(label, list);
    }
    for (const [label, entries] of byLabel.entries()) {
      lines.push(`${label} : ${entries.join(' · ')}`);
    }
  }

  return {
    level,
    pct,
    cooldownSecs,
    displayText,
    barWidthPct,
    tooltip: lines.join('\n'),
    hasActiveCounters: decayed.hasActiveCounters,
  };
}
