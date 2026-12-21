import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import {
  CurrencyRatesLoader,
  DEFAULT_GUEST_FETCH_CAP,
  DEFAULT_GUEST_FETCH_PERIOD_SEC,
  DEFAULT_HIGH_MAX_DIV,
  DEFAULT_HIGH_MIN_DIV,
  DEFAULT_MAX_SNAPSHOT_AGE_DAYS,
  DEFAULT_META_WEIGHTS,
  DEFAULT_PREMIUM_MIN_DIV,
  DEFAULT_TRADE_FETCH_POLICY,
  DEFAULT_TRADE_SEARCH_POLICY,
  NON_STRATIFIED_HIGH_SLOTS,
  RateLimitExceededError,
  RateLimitGuard,
  StatMatcher,
  TradeClient,
  TradeClientError,
  TradeDataError,
  TradeDataLoader,
  buildStratifiedHighSample,
  calibrateMetaWeights,
  deduplicateListingsBySeller,
  isStratifiedEligibleSlot,
  mergeMetaSnapshots,
  resolveCiRateLimitHeadroom,
  validateMetaOverridesFile,
  validateMetaWeights,
  type MetaCalibrationReport,
  type MetaCalibrationTier,
  type MetaOverridesFile,
  type MetaSlotCollectionParams,
  type MetaSlotReport,
  type MetaSlotSample,
  type MetaSyncSnapshot,
  type TradeAuthStatus,
  type TradeClientOptions,
  type TradeIndexedOption,
  type TradeLeague,
  type TradeListing,
  type TradeSearchPayload,
  type TradeSearchResponse,
  type TradeStatCategory,
} from '@poe2-pricecheck/core';
import { JsonFileCacheStorage, NodeHttpTransport } from '@poe2-pricecheck/core/node';

export const DEFAULT_META_SYNC_SLOTS: readonly string[] = [
  'weapon.bow',
  'weapon.crossbow',
  'weapon.wand',
  'weapon.staff',
  'weapon.warstaff',
  'weapon.sceptre',
  'armour.chest',
  'armour.helmet',
  'armour.boots',
  'armour.gloves',
  'armour.shield',
  'armour.focus',
  'armour.quiver',
  'accessory.amulet',
  'accessory.ring',
  'accessory.belt',
  'jewel',
  'flask.life',
  'flask.mana',
  'flask.charm',
  'map.tablet',
  'sanctum.relic',
  'map.waystone',
];

export const LOW_CEILING_SLOTS = NON_STRATIFIED_HIGH_SLOTS;
export { DEFAULT_HIGH_MIN_DIV, DEFAULT_PREMIUM_MIN_DIV, DEFAULT_HIGH_MAX_DIV };
export const PREMIUM_HIGH_MIN_DIV = DEFAULT_PREMIUM_MIN_DIV;
export const DEFAULT_MAX_AGE_DAYS = DEFAULT_MAX_SNAPSHOT_AGE_DAYS;
const RESUME_MAX_AGE_MS = 12 * 3_600_000;

const ENDGAME_NON_RARE_SLOTS = new Set([
  'flask.life',
  'flask.mana',
  'map.tablet',
  'sanctum.relic',
  'flask.charm',
]);
const ILVL_EXEMPT_SLOTS = NON_STRATIFIED_HIGH_SLOTS;

export const DEFAULT_LOCAL_DELAY_MS = 2500;
export const DEFAULT_CI_DELAY_MS = 3500;
export const DEFAULT_LOCAL_MAX_WAIT_SEC = 90;
export const DEFAULT_CI_MAX_WAIT_SEC = 630;
export const DEFAULT_CI_MAX_429_RETRIES = 2;
export const DEFAULT_LOCAL_MAX_429_RETRIES = 1;
export const RATE_LIMIT_LOG_THRESHOLD_MS = 15_000;
const MIN_HITS_FOR_1DAY_INDEXED = 40;
const MIN_HITS_FOR_HIGH_DIV_FLOOR = 15;
export const DEFAULT_MIN_SLOTS = 15;

export function resolveMetaSyncDelayMs(opts: { ci?: boolean; delayMs?: number }): number {
  if (opts.delayMs !== undefined && Number.isFinite(opts.delayMs) && opts.delayMs >= 0) {
    return opts.delayMs;
  }
  return opts.ci ? DEFAULT_CI_DELAY_MS : DEFAULT_LOCAL_DELAY_MS;
}

export function resolveMetaSyncMaxWaitSec(opts: { ci?: boolean; maxWaitSec?: number }): number {
  if (opts.maxWaitSec !== undefined && Number.isFinite(opts.maxWaitSec) && opts.maxWaitSec > 0) {
    return opts.maxWaitSec;
  }
  return opts.ci ? DEFAULT_CI_MAX_WAIT_SEC : DEFAULT_LOCAL_MAX_WAIT_SEC;
}

export function resolveMetaSyncMax429Retries(opts: { ci?: boolean }): number {
  return opts.ci ? DEFAULT_CI_MAX_429_RETRIES : DEFAULT_LOCAL_MAX_429_RETRIES;
}

export interface Http429RetryBudget {
  used: number;
  max: number;
}

export function consumeHttp429RetryBudget(budget: Http429RetryBudget): {
  allowed: boolean;
  attempt: number;
  max: number;
} {
  if (budget.used >= budget.max) {
    return { allowed: false, attempt: budget.used, max: budget.max };
  }
  budget.used += 1;
  return { allowed: true, attempt: budget.used, max: budget.max };
}

export function formatFetchQuotaSummary(
  rateLimiter: RateLimitGuard,
  policy = DEFAULT_TRADE_FETCH_POLICY,
): string {
  const { tiers } = rateLimiter.getAggregateStatus([policy]);
  if (tiers.length === 0) {
    return 'Quota fetch : (en attente)';
  }
  const uniqueRules = new Set(tiers.map((t) => t.rule));
  const includeRule = uniqueRules.size > 1;
  const parts = tiers
    .slice()
    .sort((a, b) => a.rule.localeCompare(b.rule) || a.periodSeconds - b.periodSeconds)
    .map((t) => {
      const prefix = includeRule ? `${t.rule} ` : '';
      return `${prefix}${t.hits}/${t.maxHits} (${t.periodSeconds}s)`;
    });
  return `Quota fetch : ${parts.join(' · ')}`;
}

export function formatRateLimitWaitLog(policy: string, waitMs: number): string {
  const waitSec = Math.ceil(waitMs / 1000);
  if (waitMs > RATE_LIMIT_LOG_THRESHOLD_MS) {
    return `Pause rate-limit GGG (${policy}) : attente ${waitSec}s avant reprise...`;
  }
  return `  Pause rate-limit de ${waitSec}s...`;
}

export function formatStartupAuthBanner(hasSessionCookie: boolean): string {
  return hasSessionCookie
    ? 'POESESSID fourni (vérification à la 1re requête...)'
    : 'Mode invité (sans POESESSID)';
}

export function formatVerifiedAuthStatusLog(authStatus: TradeAuthStatus): string | undefined {
  if (authStatus === 'connected') {
    return 'Auth vérifiée : session Account active';
  }
  if (authStatus === 'expired') {
    return 'Avertissement : POESESSID expiré ou ignoré par GGG (règles Ip uniquement) — poursuite en mode invité';
  }
  return undefined;
}

export function formatFetchProfileLog(
  mode: 'guest' | 'account',
  cap = DEFAULT_GUEST_FETCH_CAP,
  periodSec = DEFAULT_GUEST_FETCH_PERIOD_SEC,
  reason?: string,
): string {
  if (mode === 'account') {
    return 'Profil fetch : Account vérifié (plafond GGG 50/300s)';
  }
  const suffix = reason ? ` — ${reason}` : '';
  return `Profil fetch : invité anti-Cloudflare (plafond local ${cap}/${periodSec}s)${suffix}`;
}

export function isCloudflareHidden429Error(err: unknown): boolean {
  if (!(err instanceof TradeClientError) || err.status !== 429) {
    return false;
  }
  const msg = err.message.toLowerCase();
  return msg.includes('server=cloudflare') && !msg.includes('x-rate-limit-ip=');
}

export function resolveGuestFetchCap(opts: { guestFetchCap?: number }): number {
  if (opts.guestFetchCap !== undefined && Number.isFinite(opts.guestFetchCap) && opts.guestFetchCap >= 1) {
    return Math.floor(opts.guestFetchCap);
  }
  return DEFAULT_GUEST_FETCH_CAP;
}

export interface MetaSyncCliOptions {
  league?: string;
  slots: string[];
  highMinDiv: number;
  premiumMinDiv?: number;
  highMaxDiv: number;
  lowMaxEx: number;
  minIlvl: number;
  sampleSize: number;
  tier?: MetaCalibrationTier;
  explicitHighMin?: boolean;
  maxAgeDays?: number;
  outPath: string;
  reportPath: string;
  fromSnapshot?: string;
  fromSnapshots?: string[];
  mergeSnapshots?: string[];
  mergeLatest?: number;
  overridesPath?: string;
  delayMs?: number;
  maxWaitSec?: number;
  guestFetchCap?: number;
  fresh: boolean;
  minSlots?: number;
  ci?: boolean;
  cacheDir: string;
  userAgent: string;
}

export interface MetaSyncRuntimeDeps {
  loadRateLimitState: (cacheDir: string, guard: RateLimitGuard) => Promise<void>;
  saveRateLimitState: (cacheDir: string, guard: RateLimitGuard) => Promise<void>;
  selectActiveLeague: (leagues: TradeLeague[], explicitLeague?: string) => string;
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

function slugifyLeague(league: string): string {
  return (
    league
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'default'
  );
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatSnapshotTimestamp(date: Date = new Date()): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}-${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}`;
}

export function resolveSlotHighRange(
  slot: string,
  opts: {
    highMinDiv: number;
    premiumMinDiv?: number;
    highMaxDiv: number;
    tier?: MetaCalibrationTier;
    explicitHighMin?: boolean;
  },
): { highMinDiv: number; highMaxDiv: number; stratified: boolean; premiumMinDiv?: number } {
  const tier = opts.tier ?? 'stratified';
  const eligible = isStratifiedEligibleSlot(slot);
  let minDiv = opts.highMinDiv;
  if (tier === 'premium' && !eligible) {
    minDiv = opts.explicitHighMin
      ? Math.min(opts.highMinDiv, DEFAULT_HIGH_MIN_DIV)
      : DEFAULT_HIGH_MIN_DIV;
  }
  const maxDiv = Math.max(minDiv, opts.highMaxDiv);
  if (tier === 'stratified' && eligible) {
    const premMin = Math.min(
      maxDiv,
      Math.max(minDiv, opts.premiumMinDiv ?? DEFAULT_PREMIUM_MIN_DIV),
    );
    if (premMin > minDiv && premMin < maxDiv) {
      return { highMinDiv: minDiv, highMaxDiv: maxDiv, stratified: true, premiumMinDiv: premMin };
    }
  }
  return { highMinDiv: minDiv, highMaxDiv: maxDiv, stratified: false };
}

function isTimestampedSnapshotFilename(filename: string): boolean {
  return /^meta-sync-snapshot-.+-\d{4}-\d{2}-\d{2}-\d{4}\.json$/i.test(filename);
}

export interface DiscoveredSnapshotEntry {
  path: string;
  filename: string;
  timestamped: boolean;
  collectedAtMs: number;
  snapshot: MetaSyncSnapshot;
}

export async function discoverLatestSnapshots(
  cacheDir: string,
  count: number,
  options: {
    league?: string;
    maxAgeDays?: number;
    nowMs?: number;
    onWarning?: (message: string) => void;
  } = {},
): Promise<{ paths: string[]; snapshots: MetaSyncSnapshot[]; league: string }> {
  const limit = Math.max(1, Math.floor(count));
  const maxAgeDays = options.maxAgeDays ?? DEFAULT_MAX_AGE_DAYS;
  const nowMs = options.nowMs ?? Date.now();
  const maxAgeMs = maxAgeDays > 0 ? maxAgeDays * 86_400_000 : 0;

  let dirEntries: string[];
  try {
    dirEntries = await readdir(cacheDir);
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      throw new Error(`Dossier cache introuvable : ${cacheDir}`);
    }
    throw err;
  }

  const candidates: DiscoveredSnapshotEntry[] = [];
  for (const filename of dirEntries) {
    if (!filename.startsWith('meta-sync-snapshot-') || !filename.endsWith('.json')) {
      continue;
    }
    if (filename.endsWith('-merged.json')) {
      continue;
    }
    const fullPath = resolve(cacheDir, filename);
    let snap: MetaSyncSnapshot | null = null;
    try {
      snap = await readJsonFileIfExists<MetaSyncSnapshot>(fullPath);
    } catch {
      options.onWarning?.(`Snapshot illisible ignoré : ${fullPath}`);
      continue;
    }
    if (!snap || !snap.slots || typeof snap.league !== 'string' || snap.league.trim().length === 0) {
      continue;
    }
    const parsedDate = snap.collectedAt ? Date.parse(snap.collectedAt) : Number.NaN;
    let collectedAtMs = parsedDate;
    if (!Number.isFinite(collectedAtMs)) {
      const info = await stat(fullPath);
      collectedAtMs = info.mtimeMs;
    }
    candidates.push({
      path: fullPath,
      filename,
      timestamped: isTimestampedSnapshotFilename(filename),
      collectedAtMs,
      snapshot: snap,
    });
  }

  if (candidates.length === 0) {
    throw new Error(`Aucun snapshot meta-sync trouvé dans "${cacheDir}".`);
  }

  // Prefer timestamped files first when dates match so "latest" copies aren't counted twice
  candidates.sort((a, b) => {
    if (b.collectedAtMs !== a.collectedAtMs) {
      return b.collectedAtMs - a.collectedAtMs;
    }
    if (a.timestamped !== b.timestamped) {
      return a.timestamped ? -1 : 1;
    }
    return b.filename.localeCompare(a.filename);
  });

  const targetLeagueRaw = options.league?.trim() || candidates[0]!.snapshot.league.trim();
  const targetLeagueKey = targetLeagueRaw.toLowerCase();

  const seenFingerprints = new Set<string>();
  const selected: DiscoveredSnapshotEntry[] = [];

  for (const entry of candidates) {
    if (entry.snapshot.league.trim().toLowerCase() !== targetLeagueKey) {
      options.onWarning?.(
        `Snapshot ${entry.filename} ignoré (ligue "${entry.snapshot.league}" != "${targetLeagueRaw}").`,
      );
      continue;
    }
    // Deduplicate identical latest-copy files against their timestamped original
    const copyKey = `${entry.snapshot.league.trim().toLowerCase()}::${entry.snapshot.collectedAt}`;
    if (seenFingerprints.has(copyKey)) {
      continue;
    }
    seenFingerprints.add(copyKey);

    if (maxAgeMs > 0 && nowMs - entry.collectedAtMs > maxAgeMs) {
      const ageDays = Math.floor((nowMs - entry.collectedAtMs) / 86_400_000);
      options.onWarning?.(
        `Snapshot ${entry.filename} ignoré (${ageDays} jours > max ${maxAgeDays} jours).`,
      );
      continue;
    }

    selected.push(entry);
    if (selected.length >= limit) {
      break;
    }
  }

  if (selected.length === 0) {
    throw new Error(
      `Aucun snapshot récent (< ${maxAgeDays} jours) trouvé pour la ligue "${targetLeagueRaw}" dans "${cacheDir}".`,
    );
  }

  return {
    paths: selected.map((s) => s.path),
    snapshots: selected.map((s) => s.snapshot),
    league: selected[0]!.snapshot.league.trim(),
  };
}

function usesIlvlFilter(slot: string, minIlvl: number): boolean {
  return minIlvl > 0 && !ILVL_EXEMPT_SLOTS.has(slot);
}

function buildMetaSamplePayload(
  slot: string,
  tier: 'high' | 'low',
  highMinDiv: number,
  highMaxDiv: number,
  lowMaxEx: number,
  minIlvl: number,
  indexed: TradeIndexedOption,
  divineInExalted: number,
): TradeSearchPayload {
  const isWaystone = slot === 'map.waystone';
  const isEndgameNonRare = ENDGAME_NON_RARE_SLOTS.has(slot);
  const safeMaxDiv = Math.max(highMinDiv, highMaxDiv);

  let priceFilter: { option: string; min?: number; max?: number };
  if (tier === 'high') {
    const maxExEquivalent = Math.max(20, Math.round(safeMaxDiv * divineInExalted));
    if (isWaystone) {
      priceFilter = { option: 'exalted', min: 15, max: maxExEquivalent };
    } else if (isEndgameNonRare) {
      priceFilter =
        divineInExalted <= 25 && Number.isInteger(highMinDiv) && highMinDiv >= 1
          ? { option: 'divine', min: highMinDiv, max: safeMaxDiv }
          : { option: 'exalted', min: 20, max: maxExEquivalent };
    } else if (Number.isInteger(highMinDiv) && highMinDiv >= 1) {
      priceFilter = { option: 'divine', min: highMinDiv, max: safeMaxDiv };
    } else {
      priceFilter = {
        option: 'exalted',
        min: Math.max(1, Math.round(highMinDiv * divineInExalted)),
        max: maxExEquivalent,
      };
    }
  } else {
    const effectiveLowMax =
      isWaystone || isEndgameNonRare ? Math.min(lowMaxEx, 3) : lowMaxEx;
    priceFilter = { option: 'exalted', min: 1, max: Math.max(1, effectiveLowMax) };
  }

  const typeFilters: NonNullable<TradeSearchPayload['query']['filters']['type_filters']>['filters'] = {
    category: { option: slot },
    rarity: { option: isWaystone || isEndgameNonRare ? 'nonunique' : 'rare' },
  };
  if (usesIlvlFilter(slot, minIlvl)) {
    typeFilters.ilvl = { min: minIlvl };
  }

  const filters: TradeSearchPayload['query']['filters'] = {
    type_filters: {
      filters: typeFilters,
    },
    misc_filters: {
      filters: {
        mirrored: { option: 'false' },
      },
    },
    trade_filters: {
      filters: {
        collapse: { option: 'true' },
        indexed: { option: indexed },
        price: priceFilter,
      },
    },
  };

  if (isWaystone) {
    filters.map_filters = {
      filters: {
        map_tier: { min: 15, max: 16 },
      },
    };
  }

  return {
    query: {
      status: { option: 'securable' },
      filters,
    },
    sort: { indexed: 'desc' },
  };
}

async function readJsonFileIfExists<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await readFile(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

async function writeTextEnsureDir(filePath: string, content: string): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, content, 'utf8');
}

async function loadOptionalOverrides(explicitPath?: string): Promise<MetaOverridesFile | undefined> {
  const targetPath = explicitPath
    ? resolve(process.cwd(), explicitPath)
    : resolve(process.cwd(), 'meta-overrides.json');

  const raw = await readJsonFileIfExists<unknown>(targetPath);
  if (raw === null) {
    if (explicitPath) {
      throw new Error(`Fichier overrides introuvable : ${targetPath}`);
    }
    return undefined;
  }

  const validated = validateMetaOverridesFile(raw);
  if (!validated.ok) {
    throw new Error(`meta-overrides.json invalide (${targetPath}) : ${validated.error}`);
  }
  console.log(`Overrides manuels chargés : ${targetPath}`);
  return validated.overrides;
}

function formatPct(rate: number): string {
  return `${(rate * 100).toFixed(0)}%`;
}

function formatSigned(val: number): string {
  return val >= 0 ? `+${val.toFixed(2)}` : val.toFixed(2);
}

function formatRollMedianCell(medianHigh?: number, medianLow?: number): string {
  if (medianHigh === undefined || medianLow === undefined) {
    return '—';
  }
  return `${medianHigh.toFixed(1)} / ${medianLow.toFixed(1)}`;
}

function formatSampleDedupLabel(s: MetaSlotReport): string {
  const totalDup = s.highDuplicatesRemoved + s.lowDuplicatesRemoved;
  const subTier =
    s.highClassicCount !== undefined && s.highPremiumCount !== undefined
      ? ` [${s.highClassicCount}C+${s.highPremiumCount}P]`
      : '';
  const dupNote =
    totalDup > 0
      ? ` (${totalDup} doublon${totalDup > 1 ? 's' : ''} écarté${totalDup > 1 ? 's' : ''})`
      : '';
  return `${s.highSampleSize}H${subTier} / ${s.lowSampleSize}L${dupNote}`;
}

export function renderMetaCalibrationMarkdown(
  report: MetaCalibrationReport,
  snapshotMeta: {
    highMinDiv?: number;
    premiumMinDiv?: number;
    highMaxDiv?: number;
    lowMaxEx?: number;
    minIlvl?: number;
    tier?: MetaCalibrationTier;
  },
): string {
  const lines: string[] = [];
  lines.push(`# Rapport de calibration méta PoE2 — ${report.league}`);
  lines.push('');
  lines.push(`- **Généré le** : \`${report.generatedAt}\``);
  lines.push(
    `- **Paramètres** : \`alpha=${report.alpha}\`, \`minSupport=${report.minSupport}\` (adaptatif \`max(5, round(8%))\`), \`epsilon=${report.epsilon}\`, max 1 item/vendeur`,
  );
  if (report.snapshotCount > 0) {
    const datesText =
      report.snapshotDates.length > 0
        ? ` (${report.snapshotDates.map((d) => `\`${d}\``).join(', ')})`
        : '';
    lines.push(
      `- **Snapshots fusionnés** : ${report.snapshotCount}${datesText}`,
    );
  }
  if (report.rawTotalItems > 0) {
    lines.push(
      `- **Doublons éliminés** : ${report.duplicatesRemoved} / ${report.rawTotalItems} items bruts (${report.duplicateRatePct.toFixed(1)}%)`,
    );
  }
  if (report.highClassicCount !== undefined && report.highPremiumCount !== undefined) {
    const backfillPart =
      report.highBackfilledCount && report.highBackfilledCount > 0
        ? ` (dont ${report.highBackfilledCount} complété${report.highBackfilledCount > 1 ? 's' : ''} depuis Classique)`
        : '';
    lines.push(
      `- **Répartition High stratifiée** : ${report.highClassicCount} Classique / ${report.highPremiumCount} Premium${backfillPart}`,
    );
  }
  if (snapshotMeta.highMinDiv !== undefined && snapshotMeta.lowMaxEx !== undefined) {
    const maxDiv = snapshotMeta.highMaxDiv ?? DEFAULT_HIGH_MAX_DIV;
    const premMin = snapshotMeta.premiumMinDiv ?? DEFAULT_PREMIUM_MIN_DIV;
    let highRange =
      snapshotMeta.highMaxDiv !== undefined
        ? `${snapshotMeta.highMinDiv}–${snapshotMeta.highMaxDiv} div`
        : `>= ${snapshotMeta.highMinDiv} div`;
    let tierNote = '';
    if (snapshotMeta.tier === 'stratified') {
      highRange = `${snapshotMeta.highMinDiv}–${premMin} div (Classique) + ${premMin}–${maxDiv} div (Premium)`;
      tierNote = ` [mode \`stratified\` ; slots à plafond bas \`${snapshotMeta.highMinDiv}–${maxDiv} div\`]`;
    } else if (snapshotMeta.tier === 'premium') {
      tierNote = ` [mode \`premium\` ; slots à plafond bas \`${DEFAULT_HIGH_MIN_DIV}–${maxDiv} div\`]`;
    }
    const ilvlPart =
      snapshotMeta.minIlvl && snapshotMeta.minIlvl > 0
        ? `, \`iLvl >= ${snapshotMeta.minIlvl}\``
        : '';
    lines.push(
      `- **Fenêtres prix** : Haut de gamme \`${highRange}\`${tierNote} vs Bas de gamme \`1–${snapshotMeta.lowMaxEx} ex\` (\`securable\`, \`mirrored: false\`, \`1day/3days\`, \`indexed: desc\`${ilvlPart})`,
    );
  }
  lines.push(
    `- **Échantillon effectif post-déduplication** : ${report.totalHighItems} items haut de gamme, ${report.totalLowItems} items bas de gamme (${report.slots.length} slots)`,
  );
  lines.push('');

  lines.push('## Vue d’ensemble par slot');
  lines.push('');
  lines.push('| Slot | Échantillon retenu (post-dédup) | minSup | Hits High | Hits Low | Stats | En hausse (↑) | En baisse (↓) |');
  lines.push('| --- | --- | ---: | ---: | ---: | ---: | --- | --- |');

  for (const s of report.slots) {
    const topStar = s.topRising[0];
    const botStar = s.topFalling[0];
    const upLabel = topStar
      ? `${topStar.label} (${formatSigned(topStar.combinedScore)})`
      : '—';
    const downLabel = botStar
      ? `${botStar.label} (${formatSigned(botStar.combinedScore)})`
      : '—';
    lines.push(
      `| \`${s.slot}\` | ${formatSampleDedupLabel(s)} | ${s.minSupportUsed} | ${s.highTotalHits ?? '—'} | ${s.lowTotalHits ?? '—'} | ${s.statsAnalyzed} | ${upLabel} | ${downLabel} |`,
    );
  }
  lines.push('');

  for (const s of report.slots) {
    lines.push(`## ${s.slot}`);
    lines.push('');
    lines.push(
      `Échantillon retenu : **${formatSampleDedupLabel(s)}**${s.highTotalHits !== undefined ? ` (hits: ${s.highTotalHits}H / ${s.lowTotalHits ?? '?'}L)` : ''} — \`minSupport=${s.minSupportUsed}\`, ${s.statsAnalyzed} stats éligibles.`,
    );
    lines.push('');

    if (s.topRising.length > 0) {
      lines.push('### En hausse — Stars de la méta (Top 5, score > 0)');
      lines.push('');
      lines.push('| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |');
      lines.push('| --- | --- | ---: | ---: | ---: | ---: | --- |');
      for (const entry of s.topRising) {
        const fam = entry.tagFamilies.join(', ') || '—';
        lines.push(
          `| ${entry.label} (\`${entry.statId}\`) | ${fam} | ${entry.highCount} (${formatPct(entry.highRate)}) | ${entry.lowCount} (${formatPct(entry.lowRate)}) | ${formatRollMedianCell(entry.medianHigh, entry.medianLow)} | ${formatSigned(entry.combinedScore)} | ${entry.priorOverride.toFixed(2)} → **${entry.calibratedOverride.toFixed(2)}** (${formatSigned(entry.deltaVsPrior)}) |`,
        );
      }
      lines.push('');
    } else {
      lines.push('_Aucune stat en hausse significative (score > 0)._');
      lines.push('');
    }

    if (s.topFalling.length > 0) {
      lines.push('### En baisse — Stats dévalorisées (Top 3, score < 0)');
      lines.push('');
      lines.push('| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |');
      lines.push('| --- | --- | ---: | ---: | ---: | ---: | --- |');
      for (const entry of s.topFalling) {
        const fam = entry.tagFamilies.join(', ') || '—';
        lines.push(
          `| ${entry.label} (\`${entry.statId}\`) | ${fam} | ${entry.highCount} (${formatPct(entry.highRate)}) | ${entry.lowCount} (${formatPct(entry.lowRate)}) | ${formatRollMedianCell(entry.medianHigh, entry.medianLow)} | ${formatSigned(entry.combinedScore)} | ${entry.priorOverride.toFixed(2)} → **${entry.calibratedOverride.toFixed(2)}** (${formatSigned(entry.deltaVsPrior)}) |`,
        );
      }
      lines.push('');
    } else {
      lines.push('_Aucune stat dévalorisée (score < 0)._');
      lines.push('');
    }

    if (s.tagDeltas.length > 0) {
      lines.push('### Ajustements `slotTagWeights`');
      lines.push('');
      lines.push('| Tag | Prior | Mesuré | Final | Delta |');
      lines.push('| --- | ---: | ---: | ---: | ---: |');
      for (const td of s.tagDeltas) {
        lines.push(
          `| ${td.tag} | ${td.prior.toFixed(2)} | ${td.measured.toFixed(2)} | **${td.finalWeight.toFixed(2)}** | ${formatSigned(td.delta)} |`,
        );
      }
      lines.push('');
    }

    const topSyn = s.topSynergies ?? [];
    const topAnti = s.topAntiSynergies ?? [];
    if (topSyn.length > 0 || topAnti.length > 0) {
      lines.push('### Synergies détectées');
      lines.push('');
      lines.push('| Paire (mods distincts) | Type | High | Low | Lift | Delta |');
      lines.push('| --- | --- | ---: | ---: | ---: | ---: |');
      for (const syn of topSyn) {
        lines.push(
          `| \`${syn.pair}\` | Synergie (+) | ${syn.highCount} (${formatPct(syn.highRate)}) | ${syn.lowCount} (${formatPct(syn.lowRate)}) | ${formatSigned(syn.lift)} | **${formatSigned(syn.delta)}** |`,
        );
      }
      for (const anti of topAnti) {
        lines.push(
          `| \`${anti.pair}\` | Anti-synergie (-) | ${anti.highCount} (${formatPct(anti.highRate)}) | ${anti.lowCount} (${formatPct(anti.lowRate)}) | ${formatSigned(anti.lift)} | **${formatSigned(anti.delta)}** |`,
        );
      }
      lines.push('');
    }
  }

  if (report.waystoneSummary) {
    const ws = report.waystoneSummary;
    lines.push('## Waystones T15–T16 (`map.waystone`)');
    lines.push('');
    lines.push(
      `Échantillon : **${ws.highSampleSize}** high-tier${ws.highTotalHits !== undefined ? ` (${ws.highTotalHits} hits)` : ''} vs **${ws.lowSampleSize}** low-tier${ws.lowTotalHits !== undefined ? ` (${ws.lowTotalHits} hits)` : ''}.`,
    );
    lines.push('');
    lines.push(
      '| Propriété Waystone | Moy. High | Moy. Low | Présence High | Présence Low | Lift | Poids calibré |',
    );
    lines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: |');
    for (const m of ws.metrics) {
      const highAvgStr =
        m.metric === 'corrupted' ? `${formatPct(m.highPresenceRate)}` : m.highAvg.toFixed(1);
      const lowAvgStr =
        m.metric === 'corrupted' ? `${formatPct(m.lowPresenceRate)}` : m.lowAvg.toFixed(1);
      lines.push(
        `| ${m.label} | ${highAvgStr} | ${lowAvgStr} | ${formatPct(m.highPresenceRate)} | ${formatPct(m.lowPresenceRate)} | ${formatSigned(m.lift)} | **${m.calibratedWeight.toFixed(2)}** |`,
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}

function getRateLimitAbortWaitMs(err: unknown, rateLimiter: RateLimitGuard): number | null {
  if (err instanceof RateLimitExceededError) {
    return err.retryAfterMs;
  }
  if (err instanceof TradeClientError && err.status === 429) {
    const fallbackMs = Math.max(
      rateLimiter.getRequiredWaitMs(DEFAULT_TRADE_SEARCH_POLICY),
      rateLimiter.getRequiredWaitMs(DEFAULT_TRADE_FETCH_POLICY),
      rateLimiter.getAggregateStatus().cooldownMs,
    );
    const match = /retry after\s+([\d.]+)s/i.exec(err.message);
    const parsedMs = match?.[1] ? Math.ceil(Number(match[1]) * 1000) : 0;
    return Math.max(fallbackMs, parsedMs);
  }
  return null;
}

async function waitPolitelyForRateLimit(
  rateLimiter: RateLimitGuard,
  policy: string,
  maxWaitMs: number,
  isCi: boolean,
  isInterrupted: () => boolean,
): Promise<void> {
  const status = rateLimiter.getAggregateStatus([policy]);
  const waitMs = Math.max(rateLimiter.getRequiredWaitMs(policy), status.cooldownMs);
  if (waitMs <= 0) {
    return;
  }
  if (waitMs > maxWaitMs) {
    throw new RateLimitExceededError(policy, waitMs);
  }
  if (isCi && waitMs > RATE_LIMIT_LOG_THRESHOLD_MS) {
    console.log(`  ${formatFetchQuotaSummary(rateLimiter)}`);
  }
  if (waitMs > 1000) {
    console.log(formatRateLimitWaitLog(policy, waitMs));
  }
  let remaining = waitMs + 350;
  while (remaining > 0 && !isInterrupted()) {
    const chunk = Math.min(2000, remaining);
    await sleep(chunk);
    remaining -= chunk;
  }
}

async function runWithBatchRateLimit<T>(
  rateLimiter: RateLimitGuard,
  policy: string,
  delayBeforeMs: number,
  maxWaitMs: number,
  isCi: boolean,
  http429Budget: Http429RetryBudget,
  isInterrupted: () => boolean,
  onAfterAttempt: (err?: unknown) => void,
  fn: () => Promise<T>,
): Promise<T> {
  if (delayBeforeMs > 0) {
    await sleep(delayBeforeMs);
  }
  if (isInterrupted()) {
    throw new Error('Collecte interrompue par SIGINT.');
  }

  await waitPolitelyForRateLimit(rateLimiter, policy, maxWaitMs, isCi, isInterrupted);
  if (isInterrupted()) {
    throw new Error('Collecte interrompue par SIGINT.');
  }

  try {
    const result = await fn();
    onAfterAttempt();
    return result;
  } catch (err) {
    onAfterAttempt(err);
    const retryWaitMs = getRateLimitAbortWaitMs(err, rateLimiter);
    const isHttp429 = err instanceof TradeClientError && err.status === 429;
    if (isHttp429) {
      console.warn(`  Diagnostic HTTP 429 : ${err.message}`);
      console.warn(`  ${formatFetchQuotaSummary(rateLimiter)}`);
    }
    if (retryWaitMs !== null && retryWaitMs <= maxWaitMs && !isInterrupted()) {
      if (isHttp429) {
        const slot = consumeHttp429RetryBudget(http429Budget);
        if (!slot.allowed) {
          console.error(
            `  Budget de retries HTTP 429 épuisé (${slot.attempt}/${slot.max}) — arrêt propre pour préserver l'IP.`,
          );
          throw err;
        }
        console.warn(
          `  Retry HTTP 429 (${slot.attempt}/${slot.max}) : attente ${Math.ceil(retryWaitMs / 1000)}s avant reprise...`,
        );
      } else {
        if (isCi && retryWaitMs > RATE_LIMIT_LOG_THRESHOLD_MS) {
          console.log(`  ${formatFetchQuotaSummary(rateLimiter)}`);
        }
        console.log(formatRateLimitWaitLog(policy, retryWaitMs));
      }
      let remaining = retryWaitMs + 500;
      while (remaining > 0 && !isInterrupted()) {
        const chunk = Math.min(2000, remaining);
        await sleep(chunk);
        remaining -= chunk;
      }
      if (!isInterrupted()) {
        try {
          const retryResult = await fn();
          onAfterAttempt();
          return retryResult;
        } catch (retryErr) {
          onAfterAttempt(retryErr);
          if (retryErr instanceof TradeClientError && retryErr.status === 429) {
            console.warn(`  Diagnostic HTTP 429 (après retry) : ${retryErr.message}`);
          }
          throw retryErr;
        }
      }
    }
    throw err;
  }
}

async function fetchSampleSliceWithFallbacks(
  tradeClient: TradeClient,
  rateLimiter: RateLimitGuard,
  league: string,
  slot: string,
  tier: 'high' | 'low',
  slotHighMinDiv: number,
  slotHighMaxDiv: number,
  fetchLimit: number,
  allowLowDivFallback: boolean,
  delayMs: number,
  maxWaitMs: number,
  isCi: boolean,
  http429Budget: Http429RetryBudget,
  opts: MetaSyncCliOptions,
  divineInExalted: number,
  hasPriorRequest: { value: boolean },
  isInterrupted: () => boolean,
  onAuthChecked: (err?: unknown) => void,
): Promise<{ totalHits: number; listings: TradeListing[] }> {
  const buildFor = (indexed: TradeIndexedOption, minDiv: number): TradeSearchPayload =>
    buildMetaSamplePayload(
      slot,
      tier,
      minDiv,
      slotHighMaxDiv,
      opts.lowMaxEx,
      opts.minIlvl,
      indexed,
      divineInExalted,
    );

  // 1. Primary search: indexed "1day"
  let searchRes: TradeSearchResponse = await runWithBatchRateLimit(
    rateLimiter,
    DEFAULT_TRADE_SEARCH_POLICY,
    hasPriorRequest.value ? delayMs : 0,
    maxWaitMs,
    isCi,
    http429Budget,
    isInterrupted,
    onAuthChecked,
    () => tradeClient.search(league, buildFor('1day', slotHighMinDiv)),
  );
  hasPriorRequest.value = true;

  // 2. Fallback to indexed "3days" if totalHits < 40
  if (searchRes.totalHits < MIN_HITS_FOR_1DAY_INDEXED && !isInterrupted()) {
    searchRes = await runWithBatchRateLimit(
      rateLimiter,
      DEFAULT_TRADE_SEARCH_POLICY,
      delayMs,
      maxWaitMs,
      isCi,
      http429Budget,
      isInterrupted,
      onAuthChecked,
      () => tradeClient.search(league, buildFor('3days', slotHighMinDiv)),
    );
  }

  // 3. Fallback on gear/jewel high tier to 1 div if totalHits < 15 (disabled for Premium sub-tier so Classic backfills)
  const isGearSlot = slot !== 'map.waystone' && !ENDGAME_NON_RARE_SLOTS.has(slot);
  if (
    allowLowDivFallback &&
    tier === 'high' &&
    isGearSlot &&
    slotHighMinDiv > 1 &&
    searchRes.totalHits < MIN_HITS_FOR_HIGH_DIV_FLOOR &&
    !isInterrupted()
  ) {
    console.log(
      `  ${slot} : seulement ${searchRes.totalHits} résultats à ${slotHighMinDiv}–${slotHighMaxDiv} div → repli 1–${slotHighMaxDiv} div.`,
    );
    searchRes = await runWithBatchRateLimit(
      rateLimiter,
      DEFAULT_TRADE_SEARCH_POLICY,
      delayMs,
      maxWaitMs,
      isCi,
      http429Budget,
      isInterrupted,
      onAuthChecked,
      () => tradeClient.search(league, buildFor('3days', 1)),
    );
  }

  // 4. Fetch up to `fetchLimit` items (max 100) in batches of 10
  const cappedLimit = Math.min(100, Math.max(0, Math.floor(fetchLimit)));
  const targetIds = searchRes.resultIds.slice(0, cappedLimit);
  const listings: TradeListing[] = [];

  for (let offset = 0; offset < targetIds.length; offset += 10) {
    if (isInterrupted()) {
      break;
    }
    const batchIds = targetIds.slice(offset, offset + 10);
    const batch = await runWithBatchRateLimit(
      rateLimiter,
      DEFAULT_TRADE_FETCH_POLICY,
      delayMs,
      maxWaitMs,
      isCi,
      http429Budget,
      isInterrupted,
      onAuthChecked,
      () => tradeClient.fetchBatch(searchRes.queryId, batchIds, 'securable'),
    );
    listings.push(...batch);
  }

  return {
    totalHits: searchRes.totalHits,
    listings,
  };
}

export function isHttp403Error(err: unknown): boolean {
  if (err instanceof TradeClientError && err.status === 403) {
    return true;
  }
  if (err instanceof TradeDataError && err.status === 403) {
    return true;
  }
  if (err && typeof err === 'object' && 'status' in err && (err as { status?: unknown }).status === 403) {
    return true;
  }
  if (err instanceof Error && /\b403\b|cloudflare/i.test(err.message)) {
    return true;
  }
  return false;
}

export interface CalibrateAndWriteParams {
  snapshot: MetaSyncSnapshot;
  statsData: TradeStatCategory[];
  outAbsPath: string;
  reportAbsPath: string;
  minSlots: number;
  manualOverrides?: MetaOverridesFile;
  notes?: string;
  reportMeta: {
    highMinDiv?: number;
    premiumMinDiv?: number;
    highMaxDiv?: number;
    lowMaxEx?: number;
    minIlvl?: number;
    tier?: MetaCalibrationTier;
  };
}

export async function calibrateAndWriteOutputs(
  params: CalibrateAndWriteParams,
): Promise<{ weights: ReturnType<typeof calibrateMetaWeights>['weights']; report: MetaCalibrationReport }> {
  const slotEntries = Object.values(params.snapshot.slots);
  const collectedCount = slotEntries.filter(
    (s) => s.completed === true || (s.completed === undefined && (s.highTierItems.length > 0 || s.lowTierItems.length > 0)),
  ).length;

  if (collectedCount < params.minSlots) {
    throw new Error(
      `Couverture insuffisante : ${collectedCount} slot(s) collecté(s) avec succès (minimum requis --min-slots ${params.minSlots}). "${params.outAbsPath}" n'a pas été modifié.`,
    );
  }

  const statMatcher = new StatMatcher(params.statsData);
  const calOpts: Parameters<typeof calibrateMetaWeights>[2] = {
    statMatcher,
  };
  if (params.manualOverrides) {
    calOpts.manualOverrides = params.manualOverrides;
  }
  if (params.notes) {
    calOpts.notes = params.notes;
  }

  const { weights, report } = calibrateMetaWeights(params.snapshot, DEFAULT_META_WEIGHTS, calOpts);
  const validated = validateMetaWeights(weights);
  if (!validated.ok) {
    throw new Error(
      `Validation validateMetaWeights échouée : ${validated.error}. "${params.outAbsPath}" n'a pas été modifié.`,
    );
  }

  await writeTextEnsureDir(params.outAbsPath, `${JSON.stringify(validated.weights, null, 2)}\n`);
  await writeTextEnsureDir(
    params.reportAbsPath,
    renderMetaCalibrationMarkdown(report, params.reportMeta),
  );

  return { weights: validated.weights, report };
}

async function loadCachedStatsOffline(cacheDir: string): Promise<TradeStatCategory[]> {
  const cache = new JsonFileCacheStorage(cacheDir);
  const entry = await cache.get<TradeStatCategory[]>('trade2-data-stats');
  if (!entry || !Array.isArray(entry.data) || entry.data.length === 0) {
    throw new Error(
      `Cache stats introuvable dans "${cacheDir}/trade2-data-stats.json". Exécutez d'abord "npm run cli -- sync" une fois pour le peupler.`,
    );
  }
  return entry.data;
}

export async function runMetaSync(
  opts: MetaSyncCliOptions,
  deps: MetaSyncRuntimeDeps,
): Promise<void> {
  const outAbsPath = resolve(process.cwd(), opts.outPath);
  const reportAbsPath = resolve(process.cwd(), opts.reportPath);
  const minSlots = Math.max(1, opts.minSlots ?? DEFAULT_MIN_SLOTS);
  const isCi = opts.ci === true;
  const manualOverrides = await loadOptionalOverrides(opts.overridesPath);

  const maxAgeDays = opts.maxAgeDays ?? DEFAULT_MAX_AGE_DAYS;

  // Mode offline 1 : fusion automatique des N snapshots les plus récents (--merge-latest <N>)
  if (opts.mergeLatest !== undefined) {
    const discovered = await discoverLatestSnapshots(opts.cacheDir, opts.mergeLatest, {
      ...(opts.league !== undefined ? { league: opts.league } : {}),
      maxAgeDays,
      onWarning: (msg) => console.warn(`Avertissement : ${msg}`),
    });

    const merged = mergeMetaSnapshots(discovered.snapshots, {
      maxItemsPerSeller: 1,
      maxAgeDays,
      onWarning: (msg) => console.warn(`Avertissement : ${msg}`),
    });
    const mergedSnapshotPath = resolve(
      opts.cacheDir,
      `meta-sync-snapshot-${slugifyLeague(merged.league)}-merged.json`,
    );
    await writeTextEnsureDir(mergedSnapshotPath, `${JSON.stringify(merged, null, 2)}\n`);

    const statsData = await loadCachedStatsOffline(opts.cacheDir);
    const { report } = await calibrateAndWriteOutputs({
      snapshot: merged,
      statsData,
      outAbsPath,
      reportAbsPath,
      minSlots,
      ...(manualOverrides ? { manualOverrides } : {}),
      notes: `Fusion offline des ${discovered.snapshots.length} snapshots les plus récents`,
      reportMeta: {
        ...(merged.highMinDiv !== undefined ? { highMinDiv: merged.highMinDiv } : {}),
        ...(merged.premiumMinDiv !== undefined ? { premiumMinDiv: merged.premiumMinDiv } : {}),
        ...(merged.highMaxDiv !== undefined ? { highMaxDiv: merged.highMaxDiv } : {}),
        ...(merged.lowMaxEx !== undefined ? { lowMaxEx: merged.lowMaxEx } : {}),
        ...(merged.tier !== undefined ? { tier: merged.tier } : {}),
      },
    });

    printCalibrationConsoleSummary(
      report,
      outAbsPath,
      reportAbsPath,
      mergedSnapshotPath,
      `offline --merge-latest ${opts.mergeLatest} (${discovered.snapshots.length} snapshot(s))`,
    );
    return;
  }

  // Mode offline 2 : fusion de plusieurs snapshots (--from-snapshots / --merge-snapshots)
  const multiSnapshotPaths = [
    ...(opts.fromSnapshots ?? []),
    ...(opts.mergeSnapshots ?? []),
  ];
  if (multiSnapshotPaths.length > 0) {
    const loadedSnapshots: MetaSyncSnapshot[] = [];
    for (const relPath of multiSnapshotPaths) {
      const absPath = resolve(process.cwd(), relPath);
      const snap = await readJsonFileIfExists<MetaSyncSnapshot>(absPath);
      if (!snap || !snap.slots || typeof snap.league !== 'string') {
        throw new Error(`Snapshot invalide ou introuvable pour fusion : ${absPath}`);
      }
      loadedSnapshots.push(snap);
    }

    const merged = mergeMetaSnapshots(loadedSnapshots, {
      maxItemsPerSeller: 1,
      maxAgeDays,
      onWarning: (msg) => console.warn(`Avertissement : ${msg}`),
    });
    const mergedSnapshotPath = resolve(
      opts.cacheDir,
      `meta-sync-snapshot-${slugifyLeague(merged.league)}-merged.json`,
    );
    await writeTextEnsureDir(mergedSnapshotPath, `${JSON.stringify(merged, null, 2)}\n`);

    const statsData = await loadCachedStatsOffline(opts.cacheDir);
    const { report } = await calibrateAndWriteOutputs({
      snapshot: merged,
      statsData,
      outAbsPath,
      reportAbsPath,
      minSlots,
      ...(manualOverrides ? { manualOverrides } : {}),
      notes: `Fusion offline de ${merged.mergeInfo?.snapshotCount ?? loadedSnapshots.length} snapshots`,
      reportMeta: {
        ...(merged.highMinDiv !== undefined ? { highMinDiv: merged.highMinDiv } : {}),
        ...(merged.premiumMinDiv !== undefined ? { premiumMinDiv: merged.premiumMinDiv } : {}),
        ...(merged.highMaxDiv !== undefined ? { highMaxDiv: merged.highMaxDiv } : {}),
        ...(merged.lowMaxEx !== undefined ? { lowMaxEx: merged.lowMaxEx } : {}),
        ...(merged.tier !== undefined ? { tier: merged.tier } : {}),
      },
    });

    printCalibrationConsoleSummary(
      report,
      outAbsPath,
      reportAbsPath,
      mergedSnapshotPath,
      `offline multi-snapshots (${merged.mergeInfo?.snapshotCount ?? loadedSnapshots.length} retenu(s)/${loadedSnapshots.length})`,
    );
    return;
  }

  // Mode offline 3 : recalcule instantanément depuis un snapshot existant (0 appel réseau)
  if (opts.fromSnapshot) {
    const snapshotPath = resolve(process.cwd(), opts.fromSnapshot);
    const snapshot = await readJsonFileIfExists<MetaSyncSnapshot>(snapshotPath);
    if (!snapshot || !snapshot.slots || typeof snapshot.league !== 'string') {
      throw new Error(`Snapshot invalide ou introuvable : ${snapshotPath}`);
    }

    const statsData = await loadCachedStatsOffline(opts.cacheDir);
    const { report } = await calibrateAndWriteOutputs({
      snapshot,
      statsData,
      outAbsPath,
      reportAbsPath,
      minSlots,
      ...(manualOverrides ? { manualOverrides } : {}),
      reportMeta: {
        ...(snapshot.highMinDiv !== undefined ? { highMinDiv: snapshot.highMinDiv } : {}),
        ...(snapshot.premiumMinDiv !== undefined ? { premiumMinDiv: snapshot.premiumMinDiv } : {}),
        ...(snapshot.highMaxDiv !== undefined ? { highMaxDiv: snapshot.highMaxDiv } : {}),
        ...(snapshot.lowMaxEx !== undefined ? { lowMaxEx: snapshot.lowMaxEx } : {}),
        ...(snapshot.tier !== undefined ? { tier: snapshot.tier } : {}),
      },
    });

    printCalibrationConsoleSummary(
      report,
      outAbsPath,
      reportAbsPath,
      snapshotPath,
      'offline --from-snapshot',
    );
    return;
  }

  // Mode collecte live résiliente & reprenable
  const delayMs = resolveMetaSyncDelayMs(opts);
  const maxWaitSec = resolveMetaSyncMaxWaitSec(opts);
  const maxWaitMs = maxWaitSec * 1000;
  const http429Budget: Http429RetryBudget = {
    used: 0,
    max: resolveMetaSyncMax429Retries(opts),
  };
  const transport = new NodeHttpTransport({ userAgent: opts.userAgent });
  const cache = new JsonFileCacheStorage(opts.cacheDir);
  const rateLimiter = new RateLimitGuard({
    maxWaitMs,
    ...(isCi ? { headroomResolver: resolveCiRateLimitHeadroom } : {}),
    onWait: ({ policy, waitMs }) => {
      if (waitMs > RATE_LIMIT_LOG_THRESHOLD_MS) {
        if (isCi) {
          console.log(`  ${formatFetchQuotaSummary(rateLimiter)}`);
        }
        console.log(formatRateLimitWaitLog(policy, waitMs));
      }
    },
  });
  await deps.loadRateLimitState(opts.cacheDir, rateLimiter);

  let interrupted = false;
  const onSigInt = () => {
    interrupted = true;
    console.warn('\nInterruption demandée (SIGINT) : sauvegarde du snapshot en cours...');
  };
  process.on('SIGINT', onSigInt);

  try {
    const tradeLoader = new TradeDataLoader({ transport, cache, rateLimiter });
    const [statsRes, leaguesRes, staticRes] = await Promise.all([
      tradeLoader.loadStats({ forceRefresh: false }),
      tradeLoader.loadLeagues({ forceRefresh: false }),
      tradeLoader.loadStatic({ forceRefresh: false }),
    ]);

    const activeLeague = deps.selectActiveLeague(leaguesRes.data, opts.league);
    const ratesLoader = new CurrencyRatesLoader({
      transport,
      cache,
      rateLimiter,
      staticData: staticRes.data,
    });
    const rates = await ratesLoader.loadRates(activeLeague, {
      forceRefresh: false,
      staticData: staticRes.data,
    });

    const leagueSlug = slugifyLeague(activeLeague);
    const latestSnapshotPath = resolve(opts.cacheDir, `meta-sync-snapshot-${leagueSlug}.json`);
    const snapshotPath = resolve(
      opts.cacheDir,
      `meta-sync-snapshot-${leagueSlug}-${formatSnapshotTimestamp()}.json`,
    );
    const effectiveTier: MetaCalibrationTier = opts.tier ?? 'stratified';
    const effectivePremiumMin = opts.premiumMinDiv ?? DEFAULT_PREMIUM_MIN_DIV;
    const nowIso = new Date().toISOString();

    let snapshot: MetaSyncSnapshot = {
      version: 1,
      league: activeLeague,
      collectedAt: nowIso,
      generatedAt: nowIso,
      highMinDiv: opts.highMinDiv,
      premiumMinDiv: effectivePremiumMin,
      highMaxDiv: opts.highMaxDiv,
      lowMaxEx: opts.lowMaxEx,
      tier: effectiveTier,
      slots: {},
    };

    if (!opts.fresh) {
      const existing = await readJsonFileIfExists<MetaSyncSnapshot>(latestSnapshotPath);
      if (existing && existing.league === activeLeague && existing.slots) {
        const existingMs = existing.collectedAt ? Date.parse(existing.collectedAt) : Number.NaN;
        const isRecentSession =
          Number.isFinite(existingMs) && Date.now() - existingMs <= RESUME_MAX_AGE_MS;
        const sameRange =
          existing.highMinDiv === opts.highMinDiv &&
          (existing.premiumMinDiv === undefined || existing.premiumMinDiv === effectivePremiumMin) &&
          (existing.highMaxDiv === undefined || existing.highMaxDiv === opts.highMaxDiv) &&
          (existing.tier ?? 'stratified') === effectiveTier;
        const hasPendingSlot = opts.slots.some((slot) => !existing.slots[slot]?.completed);
        if (isRecentSession && sameRange && hasPendingSlot) {
          snapshot = existing;
          snapshot.highMinDiv = opts.highMinDiv;
          snapshot.premiumMinDiv = effectivePremiumMin;
          snapshot.highMaxDiv = opts.highMaxDiv;
          snapshot.lowMaxEx = opts.lowMaxEx;
          snapshot.tier = effectiveTier;
          console.log(
            `Reprise de la session récente depuis ${latestSnapshotPath} (${Object.values(existing.slots).filter((s) => s.completed).length}/${opts.slots.length} slots complets).`,
          );
        }
      }
    }

    const persistSnapshot = async (): Promise<void> => {
      snapshot.generatedAt = snapshot.collectedAt;
      const serialized = `${JSON.stringify(snapshot, null, 2)}\n`;
      await writeTextEnsureDir(snapshotPath, serialized);
      await writeTextEnsureDir(latestSnapshotPath, serialized);
    };

    const guestFetchCap = resolveGuestFetchCap(opts);
    let guestFetchCapActive = false;
    let accountProfileLogged = false;
    const activateGuestFetchCap = (reason: string): void => {
      if (guestFetchCapActive) {
        return;
      }
      rateLimiter.setSyntheticCap(DEFAULT_TRADE_FETCH_POLICY, {
        maxHits: guestFetchCap,
        periodSeconds: DEFAULT_GUEST_FETCH_PERIOD_SEC,
        rule: 'guest-cf-cap',
      });
      guestFetchCapActive = true;
      console.log(formatFetchProfileLog('guest', guestFetchCap, DEFAULT_GUEST_FETCH_PERIOD_SEC, reason));
    };

    const sessionCookie = process.env['POE_SESSID'];
    const hasSessionCookie = Boolean(sessionCookie && sessionCookie.trim().length > 0);
    const clientOpts: TradeClientOptions = {
      transport,
      rateLimiter,
      searchCacheTtlMs: 0,
      // Disable hidden internal retries so HTTP 429 diagnostics and the global retry budget stay exact
      max429RetryWaitMs: 0,
    };
    if (hasSessionCookie && sessionCookie) {
      clientOpts.sessionCookie = sessionCookie;
    }
    const tradeClient = new TradeClient(clientOpts);
    let authStatusLogged = false;
    const logVerifiedAuthOnce = (err?: unknown): void => {
      if (isCloudflareHidden429Error(err) && !guestFetchCapActive) {
        activateGuestFetchCap('HTTP 429 Cloudflare sans X-Rate-Limit-Ip');
      }
      if (authStatusLogged) {
        return;
      }
      const authStatus = tradeClient.getAuthStatus();
      const statusMsg = formatVerifiedAuthStatusLog(authStatus);
      if (statusMsg) {
        authStatusLogged = true;
        if (authStatus === 'expired') {
          console.warn(statusMsg);
          activateGuestFetchCap('POESESSID expiré ou ignoré');
        } else {
          console.log(statusMsg);
          if (!accountProfileLogged && !guestFetchCapActive) {
            accountProfileLogged = true;
            console.log(formatFetchProfileLog('account'));
          }
        }
      }
    };

    const tierLabel =
      effectiveTier === 'stratified'
        ? ` | Tier: stratified (${opts.highMinDiv}–${effectivePremiumMin}C + ${effectivePremiumMin}–${opts.highMaxDiv}P div, slots bas ${opts.highMinDiv}–${opts.highMaxDiv} div)`
        : effectiveTier === 'premium'
          ? ` | Tier: premium (${opts.highMinDiv}–${opts.highMaxDiv} div, slots bas ${DEFAULT_HIGH_MIN_DIV}–${opts.highMaxDiv} div)`
          : '';
    console.log(`=== Meta-Sync PoE2 (${activeLeague}) ===`);
    console.log(`  Auth          : ${formatStartupAuthBanner(hasSessionCookie)}`);
    if (!hasSessionCookie) {
      activateGuestFetchCap('aucun POESESSID fourni');
    }
    console.log(
      `  Slots cibles  : ${opts.slots.length} | Sample: ${opts.sampleSize}/tranche | iLvl >= ${opts.minIlvl} | High ${opts.highMinDiv}–${opts.highMaxDiv} div${tierLabel} | Low 1–${opts.lowMaxEx} ex | 1 div = ${rates.divineInExalted.toFixed(1)} ex`,
    );
    console.log(
      `  Délai requêtes: ${delayMs} ms | Budget attente max: ${maxWaitSec}s | Max retries 429: ${http429Budget.max} | Headroom: ${isCi ? 'CI (4 sur >=20, 2 sur >=3)' : 'standard (1)'} | Snapshot : ${snapshotPath}`,
    );

    const hasPriorRequest = { value: false };
    let rateLimitAborted = false;

    for (let idx = 0; idx < opts.slots.length; idx++) {
      if (interrupted) {
        break;
      }
      const slot = opts.slots[idx]!;
      const existingSlot = snapshot.slots[slot];
      const slotRange = resolveSlotHighRange(slot, {
        highMinDiv: opts.highMinDiv,
        premiumMinDiv: effectivePremiumMin,
        highMaxDiv: opts.highMaxDiv,
        tier: effectiveTier,
        ...(opts.explicitHighMin !== undefined ? { explicitHighMin: opts.explicitHighMin } : {}),
      });
      const desiredParams: MetaSlotCollectionParams = {
        sampleSize: opts.sampleSize,
        highMinDiv: slotRange.highMinDiv,
        ...(slotRange.premiumMinDiv !== undefined ? { premiumMinDiv: slotRange.premiumMinDiv } : {}),
        highMaxDiv: slotRange.highMaxDiv,
        minIlvl: usesIlvlFilter(slot, opts.minIlvl) ? opts.minIlvl : 0,
        tier: effectiveTier,
      };
      const paramsMatch = Boolean(
        existingSlot?.collectionParams &&
          existingSlot.collectionParams.sampleSize === desiredParams.sampleSize &&
          existingSlot.collectionParams.highMinDiv === desiredParams.highMinDiv &&
          existingSlot.collectionParams.premiumMinDiv === desiredParams.premiumMinDiv &&
          existingSlot.collectionParams.highMaxDiv === desiredParams.highMaxDiv &&
          existingSlot.collectionParams.minIlvl === desiredParams.minIlvl &&
          (existingSlot.collectionParams.tier ?? 'stratified') === effectiveTier,
      );

      if (existingSlot?.completed && paramsMatch) {
        console.log(
          `  [${idx + 1}/${opts.slots.length}] ${slot} — déjà présent dans le snapshot (${existingSlot.highTierItems.length}H/${existingSlot.lowTierItems.length}L), ignoré.`,
        );
        continue;
      }

      if (existingSlot?.completed && !paramsMatch) {
        console.log(
          `  [${idx + 1}/${opts.slots.length}] ${slot} — paramètres modifiés (${existingSlot.highTierItems.length}H/${existingSlot.lowTierItems.length}L → cible ${opts.sampleSize}), rafraîchissement...`,
        );
      }

      const slotSample: MetaSlotSample =
        existingSlot && paramsMatch
          ? {
              ...existingSlot,
              slot,
              highTierItems: [...existingSlot.highTierItems],
              lowTierItems: [...existingSlot.lowTierItems],
              collectionParams: desiredParams,
            }
          : {
              slot,
              highTierItems: [],
              lowTierItems: [],
              completed: false,
              collectionParams: desiredParams,
            };

      try {
        if (slotSample.highTierItems.length === 0) {
          if (slotRange.stratified && slotRange.premiumMinDiv !== undefined) {
            const premiumTarget = Math.ceil(opts.sampleSize / 2);
            const classicTarget = Math.floor(opts.sampleSize / 2);

            const premiumRes = await fetchSampleSliceWithFallbacks(
              tradeClient,
              rateLimiter,
              activeLeague,
              slot,
              'high',
              slotRange.premiumMinDiv,
              slotRange.highMaxDiv,
              premiumTarget,
              false,
              delayMs,
              maxWaitMs,
              isCi,
              http429Budget,
              opts,
              rates.divineInExalted,
              hasPriorRequest,
              () => interrupted,
              logVerifiedAuthOnce,
            );

            const uniquePremiumCount = Math.min(
              premiumTarget,
              deduplicateListingsBySeller(premiumRes.listings, 1).items.length,
            );
            const shortfall = Math.max(0, premiumTarget - uniquePremiumCount);
            const classicFetchLimit = Math.min(100, classicTarget + shortfall);

            let classicTotalHits = 0;
            let classicListings: TradeListing[] = [];
            if (!interrupted) {
              const classicRes = await fetchSampleSliceWithFallbacks(
                tradeClient,
                rateLimiter,
                activeLeague,
                slot,
                'high',
                slotRange.highMinDiv,
                slotRange.premiumMinDiv,
                classicFetchLimit,
                true,
                delayMs,
                maxWaitMs,
                isCi,
                http429Budget,
                opts,
                rates.divineInExalted,
                hasPriorRequest,
                () => interrupted,
                logVerifiedAuthOnce,
              );
              classicTotalHits = classicRes.totalHits;
              classicListings = classicRes.listings;
            }

            const stratified = buildStratifiedHighSample({
              slot,
              sampleSize: opts.sampleSize,
              classicListings,
              premiumListings: premiumRes.listings,
              maxItemsPerSeller: 1,
            });
            slotSample.highTierItems = stratified.items;
            slotSample.highTotalHits = classicTotalHits + premiumRes.totalHits;
            slotSample.highBreakdown = stratified.breakdown;
          } else {
            const highRes = await fetchSampleSliceWithFallbacks(
              tradeClient,
              rateLimiter,
              activeLeague,
              slot,
              'high',
              slotRange.highMinDiv,
              slotRange.highMaxDiv,
              opts.sampleSize,
              true,
              delayMs,
              maxWaitMs,
              isCi,
              http429Budget,
              opts,
              rates.divineInExalted,
              hasPriorRequest,
              () => interrupted,
              logVerifiedAuthOnce,
            );
            slotSample.highTierItems = highRes.listings;
            slotSample.highTotalHits = highRes.totalHits;
          }
          snapshot.slots[slot] = slotSample;
          snapshot.collectedAt = new Date().toISOString();
          await persistSnapshot();
        }

        if (slotSample.lowTierItems.length === 0 && !interrupted) {
          const lowRes = await fetchSampleSliceWithFallbacks(
            tradeClient,
            rateLimiter,
            activeLeague,
            slot,
            'low',
            slotRange.highMinDiv,
            slotRange.highMaxDiv,
            opts.sampleSize,
            true,
            delayMs,
            maxWaitMs,
            isCi,
            http429Budget,
            opts,
            rates.divineInExalted,
            hasPriorRequest,
            () => interrupted,
            logVerifiedAuthOnce,
          );
          slotSample.lowTierItems = lowRes.listings;
          slotSample.lowTotalHits = lowRes.totalHits;
        }

        if (!interrupted) {
          slotSample.completed = true;
          slotSample.collectedAt = new Date().toISOString();
        }
        snapshot.slots[slot] = slotSample;
        snapshot.collectedAt = new Date().toISOString();
        await persistSnapshot();

        const stratInfo = slotSample.highBreakdown
          ? ` [${slotSample.highBreakdown.classic}C+${slotSample.highBreakdown.premium}P${slotSample.highBreakdown.backfilledFromClassic > 0 ? `, backfill +${slotSample.highBreakdown.backfilledFromClassic}` : ''}]`
          : '';
        console.log(
          `  [${idx + 1}/${opts.slots.length}] ${slot} — OK (${slotSample.highTierItems.length}H${stratInfo} [${slotSample.highTotalHits ?? '?'} hits], ${slotSample.lowTierItems.length}L [${slotSample.lowTotalHits ?? '?'} hits], High ${slotRange.highMinDiv}–${slotRange.highMaxDiv} div)`,
        );
        if (isCi) {
          console.log(`    ${formatFetchQuotaSummary(rateLimiter)}`);
        }
      } catch (err) {
        await persistSnapshot();
        const abortWaitMs = getRateLimitAbortWaitMs(err, rateLimiter);
        if (abortWaitMs !== null) {
          rateLimitAborted = true;
          const msg = err instanceof Error ? err.message : String(err);
          console.warn(
            `\nCooldown rate-limit > ${maxWaitSec}s sur "${slot}" (${Math.ceil(abortWaitMs / 1000)}s) : ${msg}\nProgression sauvegardée dans ${snapshotPath} (et ${latestSnapshotPath}). Relancez la même commande après expiration du cooldown pour reprendre.`,
          );
          break;
        }
        if (interrupted) {
          break;
        }
        throw err;
      }
    }

    const completedSlots = Object.values(snapshot.slots).filter((s) => s.completed);
    if (completedSlots.length === 0) {
      throw new Error('Aucun slot complet n’a pu être collecté.');
    }

    const { report } = await calibrateAndWriteOutputs({
      snapshot,
      statsData: statsRes.data,
      outAbsPath,
      reportAbsPath,
      minSlots,
      ...(manualOverrides ? { manualOverrides } : {}),
      reportMeta: {
        ...(snapshot.highMinDiv !== undefined ? { highMinDiv: snapshot.highMinDiv } : {}),
        ...(snapshot.premiumMinDiv !== undefined ? { premiumMinDiv: snapshot.premiumMinDiv } : {}),
        highMaxDiv: opts.highMaxDiv,
        ...(snapshot.lowMaxEx !== undefined ? { lowMaxEx: snapshot.lowMaxEx } : {}),
        minIlvl: opts.minIlvl,
        tier: effectiveTier,
      },
    });

    printCalibrationConsoleSummary(report, outAbsPath, reportAbsPath, snapshotPath, 'live');

    if (rateLimitAborted || interrupted) {
      console.warn(
        `Attention : collecte partielle (${completedSlots.length}/${opts.slots.length} slots complets). Relancez la commande pour reprendre sans perte.`,
      );
    }
  } catch (err) {
    if (isCi && isHttp403Error(err)) {
      console.error(
        `[CI] HTTP 403 détecté — Cloudflare block sur runner CI — basculez sur une publication locale (meta-sync local puis push sur la branche meta-data). "${outAbsPath}" conservé intact.`,
      );
      throw new Error('Cloudflare block sur runner CI — basculez sur une publication locale');
    }
    throw err;
  } finally {
    process.off('SIGINT', onSigInt);
    await deps.saveRateLimitState(opts.cacheDir, rateLimiter);
  }
}

function printCalibrationConsoleSummary(
  report: MetaCalibrationReport,
  outPath: string,
  reportPath: string,
  snapshotPath: string,
  modeLabel: string,
): void {
  console.log('');
  console.log(`=== Calibration terminée (${modeLabel}) ===`);
  console.log(`  Ligue        : ${report.league}`);
  if (report.snapshotCount > 1) {
    console.log(
      `  Snapshots    : ${report.snapshotCount} fusionnés (${report.snapshotDates.join(', ')})`,
    );
  }
  if (report.rawTotalItems > 0 && report.duplicatesRemoved > 0) {
    console.log(
      `  Doublons     : ${report.duplicatesRemoved}/${report.rawTotalItems} écartés (${report.duplicateRatePct.toFixed(1)}%)`,
    );
  }
  console.log(
    `  Échantillons : ${report.totalHighItems} high-tier / ${report.totalLowItems} low-tier (post-dédup) sur ${report.slots.length} slot(s)`,
  );
  for (const s of report.slots) {
    const top1 = s.topRising[0];
    const bot1 = s.topFalling[0];
    const upStr = top1 ? `↑ ${top1.label} (${formatSigned(top1.combinedScore)})` : '↑ —';
    const downStr = bot1 ? `↓ ${bot1.label} (${formatSigned(bot1.combinedScore)})` : '↓ —';
    console.log(
      `  • ${s.slot} (${formatSampleDedupLabel(s)}, minSup=${s.minSupportUsed}) : ${upStr} | ${downStr}`,
    );
  }
  if (report.waystoneSummary) {
    const topWs = report.waystoneSummary.metrics[0];
    console.log(
      `  • map.waystone T15-T16 (${report.waystoneSummary.highSampleSize}H/${report.waystoneSummary.lowSampleSize}L) : ${topWs ? `${topWs.label} (${formatSigned(topWs.lift)})` : '—'}`,
    );
  }
  console.log(`  Poids JSON   : ${outPath}`);
  console.log(`  Rapport MD   : ${reportPath}`);
  console.log(`  Snapshot     : ${snapshotPath}`);
}
