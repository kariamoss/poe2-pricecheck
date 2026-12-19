import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import {
  CurrencyRatesLoader,
  DEFAULT_META_WEIGHTS,
  DEFAULT_TRADE_FETCH_POLICY,
  DEFAULT_TRADE_SEARCH_POLICY,
  RateLimitExceededError,
  RateLimitGuard,
  StatMatcher,
  TradeClient,
  TradeClientError,
  TradeDataError,
  TradeDataLoader,
  calibrateMetaWeights,
  mergeMetaSnapshots,
  validateMetaOverridesFile,
  validateMetaWeights,
  type MetaCalibrationReport,
  type MetaOverridesFile,
  type MetaSlotCollectionParams,
  type MetaSlotReport,
  type MetaSlotSample,
  type MetaSyncSnapshot,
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

const ENDGAME_NON_RARE_SLOTS = new Set([
  'flask.life',
  'flask.mana',
  'map.tablet',
  'sanctum.relic',
  'flask.charm',
]);
const ILVL_EXEMPT_SLOTS = new Set([
  'flask.life',
  'flask.mana',
  'map.tablet',
  'sanctum.relic',
  'flask.charm',
  'map.waystone',
]);

const BATCH_MAX_WAIT_MS = 65_000;
const BATCH_ABORT_WAIT_MS = 90_000;
const MIN_HITS_FOR_1DAY_INDEXED = 40;
const MIN_HITS_FOR_HIGH_DIV_FLOOR = 15;
export const DEFAULT_MIN_SLOTS = 15;

export interface MetaSyncCliOptions {
  league?: string;
  slots: string[];
  highMinDiv: number;
  highMaxDiv: number;
  lowMaxEx: number;
  minIlvl: number;
  sampleSize: number;
  outPath: string;
  reportPath: string;
  fromSnapshot?: string;
  mergeSnapshots?: string[];
  overridesPath?: string;
  delayMs: number;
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
  const dupNote =
    totalDup > 0
      ? ` (${totalDup} doublon${totalDup > 1 ? 's' : ''} vendeur écarté${totalDup > 1 ? 's' : ''})`
      : '';
  return `${s.highSampleSize}H / ${s.lowSampleSize}L${dupNote}`;
}

export function renderMetaCalibrationMarkdown(
  report: MetaCalibrationReport,
  snapshotMeta: { highMinDiv?: number; highMaxDiv?: number; lowMaxEx?: number; minIlvl?: number },
): string {
  const lines: string[] = [];
  lines.push(`# Rapport de calibration méta PoE2 — ${report.league}`);
  lines.push('');
  lines.push(`- **Généré le** : \`${report.generatedAt}\``);
  lines.push(
    `- **Paramètres** : \`alpha=${report.alpha}\`, \`minSupport=${report.minSupport}\` (adaptatif \`max(5, round(8%))\`), \`epsilon=${report.epsilon}\`, max 1 item/vendeur`,
  );
  if (snapshotMeta.highMinDiv !== undefined && snapshotMeta.lowMaxEx !== undefined) {
    const highRange =
      snapshotMeta.highMaxDiv !== undefined
        ? `${snapshotMeta.highMinDiv}–${snapshotMeta.highMaxDiv} div`
        : `>= ${snapshotMeta.highMinDiv} div`;
    const ilvlPart =
      snapshotMeta.minIlvl && snapshotMeta.minIlvl > 0
        ? `, \`iLvl >= ${snapshotMeta.minIlvl}\``
        : '';
    lines.push(
      `- **Fenêtres prix** : Haut de gamme \`${highRange}\` vs Bas de gamme \`1–${snapshotMeta.lowMaxEx} ex\` (\`securable\`, \`mirrored: false\`, \`1day/3days\`, \`indexed: desc\`${ilvlPart})`,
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
  isInterrupted: () => boolean,
): Promise<void> {
  const status = rateLimiter.getAggregateStatus([policy]);
  const waitMs = Math.max(rateLimiter.getRequiredWaitMs(policy), status.cooldownMs);
  if (waitMs <= 0) {
    return;
  }
  if (waitMs > BATCH_ABORT_WAIT_MS) {
    throw new RateLimitExceededError(policy, waitMs);
  }
  if (waitMs > 1000) {
    console.log(`  Pause rate-limit de ${Math.ceil(waitMs / 1000)}s...`);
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
  isInterrupted: () => boolean,
  fn: () => Promise<T>,
): Promise<T> {
  if (delayBeforeMs > 0) {
    await sleep(delayBeforeMs);
  }
  if (isInterrupted()) {
    throw new Error('Collecte interrompue par SIGINT.');
  }

  await waitPolitelyForRateLimit(rateLimiter, policy, isInterrupted);
  if (isInterrupted()) {
    throw new Error('Collecte interrompue par SIGINT.');
  }

  try {
    return await fn();
  } catch (err) {
    const retryWaitMs = getRateLimitAbortWaitMs(err, rateLimiter);
    if (retryWaitMs !== null && retryWaitMs <= BATCH_ABORT_WAIT_MS && !isInterrupted()) {
      console.log(`  Pause rate-limit de ${Math.ceil(retryWaitMs / 1000)}s...`);
      let remaining = retryWaitMs + 500;
      while (remaining > 0 && !isInterrupted()) {
        const chunk = Math.min(2000, remaining);
        await sleep(chunk);
        remaining -= chunk;
      }
      if (!isInterrupted()) {
        return await fn();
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
  opts: MetaSyncCliOptions,
  divineInExalted: number,
  hasPriorRequest: { value: boolean },
  isInterrupted: () => boolean,
): Promise<{ totalHits: number; listings: TradeListing[] }> {
  const buildFor = (indexed: TradeIndexedOption, minDiv: number): TradeSearchPayload =>
    buildMetaSamplePayload(
      slot,
      tier,
      minDiv,
      opts.highMaxDiv,
      opts.lowMaxEx,
      opts.minIlvl,
      indexed,
      divineInExalted,
    );

  // 1. Primary search: indexed "1day"
  let searchRes: TradeSearchResponse = await runWithBatchRateLimit(
    rateLimiter,
    DEFAULT_TRADE_SEARCH_POLICY,
    hasPriorRequest.value ? opts.delayMs : 0,
    isInterrupted,
    () => tradeClient.search(league, buildFor('1day', opts.highMinDiv)),
  );
  hasPriorRequest.value = true;

  // 2. Fallback to indexed "3days" if totalHits < 40
  if (searchRes.totalHits < MIN_HITS_FOR_1DAY_INDEXED && !isInterrupted()) {
    searchRes = await runWithBatchRateLimit(
      rateLimiter,
      DEFAULT_TRADE_SEARCH_POLICY,
      opts.delayMs,
      isInterrupted,
      () => tradeClient.search(league, buildFor('3days', opts.highMinDiv)),
    );
  }

  // 3. Fallback on gear/jewel high tier to 1 div if totalHits < 15
  const isGearSlot = slot !== 'map.waystone' && !ENDGAME_NON_RARE_SLOTS.has(slot);
  if (
    tier === 'high' &&
    isGearSlot &&
    opts.highMinDiv > 1 &&
    searchRes.totalHits < MIN_HITS_FOR_HIGH_DIV_FLOOR &&
    !isInterrupted()
  ) {
    console.log(
      `  ${slot} : seulement ${searchRes.totalHits} résultats à ${opts.highMinDiv}–${opts.highMaxDiv} div → repli 1–${opts.highMaxDiv} div.`,
    );
    searchRes = await runWithBatchRateLimit(
      rateLimiter,
      DEFAULT_TRADE_SEARCH_POLICY,
      opts.delayMs,
      isInterrupted,
      () => tradeClient.search(league, buildFor('3days', 1)),
    );
  }

  // 4. Fetch up to `sampleSize` items (max 100) in batches of 10
  const targetIds = searchRes.resultIds.slice(0, opts.sampleSize);
  const listings: TradeListing[] = [];

  for (let offset = 0; offset < targetIds.length; offset += 10) {
    if (isInterrupted()) {
      break;
    }
    const batchIds = targetIds.slice(offset, offset + 10);
    const batch = await runWithBatchRateLimit(
      rateLimiter,
      DEFAULT_TRADE_FETCH_POLICY,
      opts.delayMs,
      isInterrupted,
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
    highMaxDiv?: number;
    lowMaxEx?: number;
    minIlvl?: number;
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

  // Mode offline 1 : fusion de plusieurs snapshots (--merge-snapshots a.json,b.json)
  if (opts.mergeSnapshots && opts.mergeSnapshots.length > 0) {
    const loadedSnapshots: MetaSyncSnapshot[] = [];
    for (const relPath of opts.mergeSnapshots) {
      const absPath = resolve(process.cwd(), relPath);
      const snap = await readJsonFileIfExists<MetaSyncSnapshot>(absPath);
      if (!snap || !snap.slots || typeof snap.league !== 'string') {
        throw new Error(`Snapshot invalide ou introuvable pour fusion : ${absPath}`);
      }
      loadedSnapshots.push(snap);
    }

    const merged = mergeMetaSnapshots(loadedSnapshots, 1);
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
      notes: `Fusion offline de ${loadedSnapshots.length} snapshots`,
      reportMeta: {
        ...(merged.highMinDiv !== undefined ? { highMinDiv: merged.highMinDiv } : {}),
        ...(merged.lowMaxEx !== undefined ? { lowMaxEx: merged.lowMaxEx } : {}),
      },
    });

    printCalibrationConsoleSummary(
      report,
      outAbsPath,
      reportAbsPath,
      mergedSnapshotPath,
      `offline --merge-snapshots (${loadedSnapshots.length} fichiers)`,
    );
    return;
  }

  // Mode offline 2 : recalcule instantanément depuis un snapshot existant (0 appel réseau)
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
        ...(snapshot.lowMaxEx !== undefined ? { lowMaxEx: snapshot.lowMaxEx } : {}),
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
  const transport = new NodeHttpTransport({ userAgent: opts.userAgent });
  const cache = new JsonFileCacheStorage(opts.cacheDir);
  const rateLimiter = new RateLimitGuard({ maxWaitMs: BATCH_MAX_WAIT_MS });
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

    const snapshotPath = resolve(
      opts.cacheDir,
      `meta-sync-snapshot-${slugifyLeague(activeLeague)}.json`,
    );

    let snapshot: MetaSyncSnapshot = {
      version: 1,
      league: activeLeague,
      collectedAt: new Date().toISOString(),
      highMinDiv: opts.highMinDiv,
      lowMaxEx: opts.lowMaxEx,
      slots: {},
    };

    if (!opts.fresh) {
      const existing = await readJsonFileIfExists<MetaSyncSnapshot>(snapshotPath);
      if (existing && existing.league === activeLeague && existing.slots) {
        snapshot = existing;
        snapshot.highMinDiv = opts.highMinDiv;
        snapshot.lowMaxEx = opts.lowMaxEx;
      }
    }

    const sessionCookie = process.env['POE_SESSID'];
    const hasSessionCookie = Boolean(sessionCookie && sessionCookie.trim().length > 0);
    const clientOpts: TradeClientOptions = {
      transport,
      rateLimiter,
      searchCacheTtlMs: 0,
      max429RetryWaitMs: BATCH_MAX_WAIT_MS,
    };
    if (hasSessionCookie && sessionCookie) {
      clientOpts.sessionCookie = sessionCookie;
    }
    const tradeClient = new TradeClient(clientOpts);

    console.log(`=== Meta-Sync PoE2 (${activeLeague}) ===`);
    console.log(`  Auth          : ${hasSessionCookie ? 'POESESSID actif' : 'Anonyme (IP)'}`);
    console.log(
      `  Slots cibles  : ${opts.slots.length} | Sample: ${opts.sampleSize}/tranche | iLvl >= ${opts.minIlvl} | High ${opts.highMinDiv}–${opts.highMaxDiv} div | Low 1–${opts.lowMaxEx} ex | 1 div = ${rates.divineInExalted.toFixed(1)} ex`,
    );
    console.log(`  Délai requêtes: ${opts.delayMs} ms | Snapshot : ${snapshotPath}`);

    const hasPriorRequest = { value: false };
    let rateLimitAborted = false;

    for (let idx = 0; idx < opts.slots.length; idx++) {
      if (interrupted) {
        break;
      }
      const slot = opts.slots[idx]!;
      const existingSlot = snapshot.slots[slot];
      const desiredParams: MetaSlotCollectionParams = {
        sampleSize: opts.sampleSize,
        highMinDiv: opts.highMinDiv,
        highMaxDiv: opts.highMaxDiv,
        minIlvl: usesIlvlFilter(slot, opts.minIlvl) ? opts.minIlvl : 0,
      };
      const paramsMatch = Boolean(
        existingSlot?.collectionParams &&
          existingSlot.collectionParams.sampleSize === desiredParams.sampleSize &&
          existingSlot.collectionParams.highMinDiv === desiredParams.highMinDiv &&
          existingSlot.collectionParams.highMaxDiv === desiredParams.highMaxDiv &&
          existingSlot.collectionParams.minIlvl === desiredParams.minIlvl,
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
          const highRes = await fetchSampleSliceWithFallbacks(
            tradeClient,
            rateLimiter,
            activeLeague,
            slot,
            'high',
            opts,
            rates.divineInExalted,
            hasPriorRequest,
            () => interrupted,
          );
          slotSample.highTierItems = highRes.listings;
          slotSample.highTotalHits = highRes.totalHits;
          snapshot.slots[slot] = slotSample;
          snapshot.collectedAt = new Date().toISOString();
          await writeTextEnsureDir(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`);
        }

        if (slotSample.lowTierItems.length === 0 && !interrupted) {
          const lowRes = await fetchSampleSliceWithFallbacks(
            tradeClient,
            rateLimiter,
            activeLeague,
            slot,
            'low',
            opts,
            rates.divineInExalted,
            hasPriorRequest,
            () => interrupted,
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
        await writeTextEnsureDir(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`);

        console.log(
          `  [${idx + 1}/${opts.slots.length}] ${slot} — OK (${slotSample.highTierItems.length}H [${slotSample.highTotalHits ?? '?'} hits], ${slotSample.lowTierItems.length}L [${slotSample.lowTotalHits ?? '?'} hits])`,
        );
      } catch (err) {
        await writeTextEnsureDir(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`);
        const abortWaitMs = getRateLimitAbortWaitMs(err, rateLimiter);
        if (abortWaitMs !== null) {
          rateLimitAborted = true;
          const msg = err instanceof Error ? err.message : String(err);
          console.warn(
            `\nCooldown rate-limit > 90s sur "${slot}" (${Math.ceil(abortWaitMs / 1000)}s) : ${msg}\nProgression sauvegardée dans ${snapshotPath}. Relancez la même commande après expiration du cooldown pour reprendre.`,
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
        highMaxDiv: opts.highMaxDiv,
        ...(snapshot.lowMaxEx !== undefined ? { lowMaxEx: snapshot.lowMaxEx } : {}),
        minIlvl: opts.minIlvl,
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
