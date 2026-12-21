import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  CurrencyRatesLoader,
  RateLimitGuard,
  StatMatcher,
  TradeClient,
  TradeDataLoader,
  convert,
  estimateDirectCurrencyPrice,
  estimatePrice,
  parsePoE2Item,
  rankItemMods,
  runSearchLadder,
  toBestCurrency,
  type MetaCalibrationTier,
  type SerializedRateLimitState,
  type TradeClientOptions,
  type TradeLeague,
  type TradeSearchStatus,
} from '@poe2-pricecheck/core';
import { JsonFileCacheStorage, NodeHttpTransport } from '@poe2-pricecheck/core/node';

import {
  DEFAULT_CI_DELAY_MS,
  DEFAULT_CI_MAX_WAIT_SEC,
  DEFAULT_HIGH_MAX_DIV,
  DEFAULT_HIGH_MIN_DIV,
  DEFAULT_LOCAL_DELAY_MS,
  DEFAULT_LOCAL_MAX_WAIT_SEC,
  DEFAULT_MAX_AGE_DAYS,
  DEFAULT_META_SYNC_SLOTS,
  DEFAULT_PREMIUM_MIN_DIV,
  PREMIUM_HIGH_MIN_DIV,
  runMetaSync,
  type MetaSyncCliOptions,
} from './meta-sync.js';

const RATE_LIMIT_STATE_FILENAME = 'rate-limit-state.json';

async function loadRateLimitState(cacheDir: string, guard: RateLimitGuard): Promise<void> {
  try {
    const raw = await readFile(resolve(cacheDir, RATE_LIMIT_STATE_FILENAME), 'utf8');
    const parsed = JSON.parse(raw) as SerializedRateLimitState;
    guard.importState(parsed);
  } catch {
    // Missing or invalid state file: start with clean buckets
  }
}

async function saveRateLimitState(cacheDir: string, guard: RateLimitGuard): Promise<void> {
  try {
    await mkdir(cacheDir, { recursive: true });
    const state = guard.exportState();
    await writeFile(
      resolve(cacheDir, RATE_LIMIT_STATE_FILENAME),
      JSON.stringify(state, null, 2),
      'utf8',
    );
  } catch {
    // Best-effort persistence
  }
}

interface CliOptions {
  command: string;
  league?: string;
  file?: string;
  status: TradeSearchStatus;
  forceSearch: boolean;
  cacheDir: string;
  userAgent: string;
  forceRefresh: boolean;
  slots?: string[];
  highMinDiv: number;
  premiumMinDiv: number;
  highMaxDiv: number;
  lowMaxEx: number;
  minIlvl: number;
  sampleSize: number;
  tier: MetaCalibrationTier;
  explicitHighMin: boolean;
  maxAgeDays: number;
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
  minSlots: number;
  ci: boolean;
}

function parsePositiveNumber(raw: string, flag: string, allowZero = false): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || (allowZero ? parsed < 0 : parsed <= 0)) {
    throw new Error(`Valeur invalide pour ${flag} : "${raw}".`);
  }
  return parsed;
}

function parseArgs(argv: string[]): CliOptions {
  const args = argv.slice(2);
  let command = 'help';
  let league: string | undefined;
  let file: string | undefined;
  let status: TradeSearchStatus = 'securable';
  let forceSearch = false;
  let cacheDir = process.env['POE2_CACHE_DIR'] ?? resolve(process.cwd(), '.cache');
  let userAgent =
    process.env['POE2_USER_AGENT'] ??
    'OAuth poe2-local-pricecheck/1.0.1 (contact: kariamoss@users.noreply.github.com)';
  let forceRefresh: boolean | undefined;
  let slots: string[] | undefined;
  let highMinDiv = DEFAULT_HIGH_MIN_DIV;
  let premiumMinDiv = DEFAULT_PREMIUM_MIN_DIV;
  let highMaxDiv = DEFAULT_HIGH_MAX_DIV;
  let explicitHighMin = false;
  let tier: MetaCalibrationTier = 'stratified';
  let maxAgeDays = DEFAULT_MAX_AGE_DAYS;
  let lowMaxEx = 5;
  let minIlvl = 78;
  let sampleSize = 80;
  let outPath = 'meta-weights.json';
  let reportPath = 'meta-report.md';
  let fromSnapshot: string | undefined;
  let fromSnapshots: string[] | undefined;
  let mergeSnapshots: string[] | undefined;
  let mergeLatest: number | undefined;
  let overridesPath: string | undefined;
  let delayMs: number | undefined;
  let maxWaitSec: number | undefined;
  let guestFetchCap: number | undefined;
  let fresh = false;
  let minSlots = 15;
  let ci = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (!arg.startsWith('-') && command === 'help') {
      command = arg;
      continue;
    }
    if (!arg.startsWith('-') && (command === 'parse' || command === 'price') && file === undefined) {
      file = arg;
      continue;
    }
    if (arg === '--league' && args[i + 1]) {
      league = args[++i];
    } else if ((arg === '--file' || arg === '-f') && args[i + 1]) {
      file = args[++i];
    } else if (arg === '--status' && args[i + 1]) {
      const val = args[++i]!;
      if (val !== 'securable' && val !== 'online' && val !== 'any') {
        throw new Error(`Statut invalide "${val}". Valeurs acceptées: securable | online | any.`);
      }
      status = val;
    } else if (arg === '--force-search') {
      forceSearch = true;
    } else if (arg === '--cache-dir' && args[i + 1]) {
      cacheDir = resolve(process.cwd(), args[++i]!);
    } else if (arg === '--user-agent' && args[i + 1]) {
      userAgent = args[++i]!;
    } else if (arg === '--no-force' || arg === '--use-cache') {
      forceRefresh = false;
    } else if (arg === '--force' || arg === '--refresh') {
      forceRefresh = true;
    } else if (arg === '--slots' && args[i + 1]) {
      const parsedSlots = args[++i]!
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      if (parsedSlots.length === 0) {
        throw new Error('Option --slots vide : spécifiez au moins une catégorie Trade2.');
      }
      slots = parsedSlots;
    } else if ((arg === '--high-min' || arg === '--high-min-div') && args[i + 1]) {
      highMinDiv = parsePositiveNumber(args[++i]!, arg);
      explicitHighMin = true;
    } else if (arg === '--premium-min' && args[i + 1]) {
      premiumMinDiv = parsePositiveNumber(args[++i]!, arg);
    } else if ((arg === '--high-max' || arg === '--high-max-div') && args[i + 1]) {
      highMaxDiv = parsePositiveNumber(args[++i]!, arg);
    } else if (arg === '--tier' && args[i + 1]) {
      const val = args[++i]!.toLowerCase();
      if (val !== 'stratified' && val !== 'standard' && val !== 'premium') {
        throw new Error(`Tier invalide "${val}". Valeurs acceptées: stratified | standard | premium.`);
      }
      tier = val;
    } else if (arg === '--max-age-days' && args[i + 1]) {
      maxAgeDays = parsePositiveNumber(args[++i]!, '--max-age-days', true);
    } else if (arg === '--low-max-ex' && args[i + 1]) {
      lowMaxEx = parsePositiveNumber(args[++i]!, '--low-max-ex');
    } else if (arg === '--min-ilvl' && args[i + 1]) {
      minIlvl = parsePositiveNumber(args[++i]!, '--min-ilvl', true);
    } else if (arg === '--sample-size' && args[i + 1]) {
      sampleSize = Math.min(100, Math.max(1, Math.floor(parsePositiveNumber(args[++i]!, '--sample-size'))));
    } else if (arg === '--out' && args[i + 1]) {
      outPath = args[++i]!;
    } else if (arg === '--report' && args[i + 1]) {
      reportPath = args[++i]!;
    } else if (arg === '--from-snapshot' && args[i + 1]) {
      fromSnapshot = args[++i]!;
    } else if (arg === '--from-snapshots') {
      const collected: string[] = [];
      while (i + 1 < args.length && !args[i + 1]!.startsWith('-')) {
        const token = args[++i]!;
        for (const part of token.split(',')) {
          const trimmed = part.trim();
          if (trimmed.length > 0) {
            collected.push(trimmed);
          }
        }
      }
      if (collected.length === 0) {
        throw new Error('Option --from-snapshots vide : spécifiez au moins un fichier snapshot.');
      }
      fromSnapshots = [...(fromSnapshots ?? []), ...collected];
    } else if (arg === '--merge-latest' && args[i + 1]) {
      mergeLatest = Math.max(1, Math.floor(parsePositiveNumber(args[++i]!, '--merge-latest')));
    } else if (arg === '--merge-snapshots' && args[i + 1]) {
      const paths = args[++i]!
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      if (paths.length === 0) {
        throw new Error('Option --merge-snapshots vide : spécifiez au moins un fichier snapshot.');
      }
      mergeSnapshots = paths;
    } else if (arg === '--overrides' && args[i + 1]) {
      overridesPath = args[++i]!;
    } else if (arg === '--delay-ms' && args[i + 1]) {
      delayMs = parsePositiveNumber(args[++i]!, '--delay-ms', true);
    } else if (arg === '--max-wait-sec' && args[i + 1]) {
      maxWaitSec = parsePositiveNumber(args[++i]!, '--max-wait-sec');
    } else if (arg === '--guest-fetch-cap' && args[i + 1]) {
      guestFetchCap = Math.max(1, Math.floor(parsePositiveNumber(args[++i]!, '--guest-fetch-cap')));
    } else if (arg === '--min-slots' && args[i + 1]) {
      minSlots = Math.max(1, Math.floor(parsePositiveNumber(args[++i]!, '--min-slots')));
    } else if (arg === '--ci') {
      ci = true;
    } else if (arg === '--fresh') {
      fresh = true;
    } else if (arg === '--help' || arg === '-h') {
      command = 'help';
    }
  }

  if (tier === 'premium' && !explicitHighMin) {
    highMinDiv = PREMIUM_HIGH_MIN_DIV;
  }

  const opts: CliOptions = {
    command,
    status,
    forceSearch,
    cacheDir,
    userAgent,
    forceRefresh: forceRefresh ?? command === 'sync',
    highMinDiv,
    premiumMinDiv,
    highMaxDiv,
    lowMaxEx,
    minIlvl,
    sampleSize,
    tier,
    explicitHighMin,
    maxAgeDays,
    outPath,
    reportPath,
    fresh,
    minSlots,
    ci,
  };
  if (delayMs !== undefined) opts.delayMs = delayMs;
  if (league !== undefined) opts.league = league;
  if (file !== undefined) opts.file = file;
  if (slots !== undefined) opts.slots = slots;
  if (fromSnapshot !== undefined) opts.fromSnapshot = fromSnapshot;
  if (fromSnapshots !== undefined) opts.fromSnapshots = fromSnapshots;
  if (mergeSnapshots !== undefined) opts.mergeSnapshots = mergeSnapshots;
  if (mergeLatest !== undefined) opts.mergeLatest = mergeLatest;
  if (overridesPath !== undefined) opts.overridesPath = overridesPath;
  if (maxWaitSec !== undefined) opts.maxWaitSec = maxWaitSec;
  if (guestFetchCap !== undefined) opts.guestFetchCap = guestFetchCap;
  return opts;
}

function selectActiveLeague(leagues: TradeLeague[], explicitLeague?: string): string {
  if (explicitLeague) {
    return explicitLeague;
  }
  const preferred = leagues.find(
    (l) => !l.id.startsWith('HC ') && l.id !== 'Standard' && l.id !== 'Hardcore',
  );
  return preferred?.id ?? leagues[0]?.id ?? 'Standard';
}

async function readStdinText(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : (chunk as Buffer));
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function runSync(opts: CliOptions): Promise<void> {
  const transport = new NodeHttpTransport({ userAgent: opts.userAgent });
  const cache = new JsonFileCacheStorage(opts.cacheDir);
  const rateLimiter = new RateLimitGuard();
  await loadRateLimitState(opts.cacheDir, rateLimiter);

  try {
    const tradeLoader = new TradeDataLoader({
      transport,
      cache,
      rateLimiter,
    });

    console.log(`Synchronisation des caches PoE2 (${opts.cacheDir})...`);

    const tradeResult = await tradeLoader.loadAll({
      forceRefresh: opts.forceRefresh,
    });
    const { leagues, stats, items, static: staticData } = tradeResult.data;

    const ratesLoader = new CurrencyRatesLoader({
      transport,
      cache,
      rateLimiter,
      staticData,
    });

    const activeLeague = selectActiveLeague(leagues, opts.league);
    const rates = await ratesLoader.loadRates(activeLeague, {
      forceRefresh: opts.forceRefresh,
      staticData,
    });

    console.log('');
    console.log('=== Trade2 Data ===');
    console.log(
      `Ligues (${leagues.length}) [${tradeResult.sources.leagues}]: ${leagues.map((l) => l.id).join(', ')}`,
    );

    let totalStats = 0;
    console.log(`Stats par catégorie [${tradeResult.sources.stats}]:`);
    for (const category of stats) {
      const count = category.entries.length;
      totalStats += count;
      const label = category.label ? ` (${category.label})` : '';
      console.log(`  - ${category.id}${label}: ${count}`);
    }
    console.log(`  Total stats: ${totalStats}`);

    const totalItems = items.reduce((sum, cat) => sum + cat.entries.length, 0);
    const totalStatic = staticData.reduce((sum, cat) => sum + cat.entries.length, 0);
    console.log(
      `Items [${tradeResult.sources.items}]: ${items.length} catégories (${totalItems} entrées)`,
    );
    console.log(
      `Static [${tradeResult.sources.static}]: ${staticData.length} catégories (${totalStatic} entrées)`,
    );

    console.log('');
    console.log(`=== Taux de devises (${rates.league}) [${rates.source}] ===`);
    console.log(`  Devises indexées : ${Object.keys(rates.ratesInExalted).length}`);
    console.log(`  1 Divine = ${rates.divineInExalted.toFixed(2)} Exalted`);
    console.log(`  1 Divine = ${rates.divineInChaos.toFixed(2)} Chaos`);
    console.log(`  1 Chaos  = ${rates.chaosInExalted.toFixed(2)} Exalted`);
    if (rates.ratesInExalted['alch'] !== undefined) {
      console.log(`  1 Alch   = ${rates.ratesInExalted['alch'].toFixed(2)} Exalted`);
    }
    const sample = toBestCurrency(rates.divineInExalted * 1.5, rates);
    console.log(
      `  Exemple conversion: ${(rates.divineInExalted * 1.5).toFixed(0)} ex -> ${sample.formatted}`,
    );
    if (rates.fallbackReason) {
      console.warn(`  Avertissement fallback: ${rates.fallbackReason}`);
    }
  } finally {
    await saveRateLimitState(opts.cacheDir, rateLimiter);
  }
}

async function runParse(opts: CliOptions): Promise<void> {
  const rawText = opts.file
    ? await readFile(resolve(process.cwd(), opts.file), 'utf8')
    : await readStdinText();

  if (!rawText.trim()) {
    throw new Error('Aucun texte d\'item fourni (--file <chemin> ou stdin).');
  }

  const transport = new NodeHttpTransport({ userAgent: opts.userAgent });
  const cache = new JsonFileCacheStorage(opts.cacheDir);
  const rateLimiter = new RateLimitGuard();
  const tradeLoader = new TradeDataLoader({ transport, cache, rateLimiter });

  const statsRes = await tradeLoader.loadStats({ forceRefresh: false });
  const statMatcher = new StatMatcher(statsRes.data);
  const item = parsePoE2Item(rawText, statMatcher);
  const ranking = rankItemMods(item);

  console.log('=== Identité de l\'item ===');
  const fullName = item.name ? `${item.name} — ${item.typeLine}` : item.typeLine;
  console.log(`  Nom / Base  : ${fullName}`);
  console.log(`  Classe / Cat: ${item.itemClass} -> ${item.category}`);
  console.log(`  Rareté      : ${item.rarity}`);
  console.log(`  Mode copie  : ${item.hasAdvancedDecorators ? 'Ctrl+Alt+C (décorateurs)' : 'Ctrl+C (simple)'}`);
  if (item.itemLevel !== undefined) console.log(`  Item Level  : ${item.itemLevel}`);
  if (item.stackSize) console.log(`  Stack Size  : ${item.stackSize.current}/${item.stackSize.max}`);
  if (item.sockets) console.log(`  Sockets     : ${item.sockets.raw} (runes: ${item.sockets.runeSockets}, gemmes: ${item.sockets.gemSockets})`);

  const activeStates = Object.entries(item.states)
    .filter(([, v]) => v)
    .map(([k]) => k);
  if (activeStates.length > 0) {
    console.log(`  États       : ${activeStates.join(', ')}`);
  }

  if (item.affixCounts.maxPrefixes > 0) {
    const est = item.affixCounts.estimated ? ' (estimé)' : '';
    console.log(
      `  Affixes     : ${item.affixCounts.prefixes}/${item.affixCounts.maxPrefixes} P, ${item.affixCounts.suffixes}/${item.affixCounts.maxSuffixes} S (libres: ${item.affixCounts.emptyAffixes})${est}`,
    );
  }

  console.log('');
  console.log('=== Propriétés normalisées (Qualité 20 %) ===');
  const np = item.normalizedProperties;
  console.log(
    `  Qualité     : ${np.quality}%${np.canNormalizeQuality ? ` -> normalisée ${np.targetQuality}% (x${np.qualityScaleFactor.toFixed(3)})` : ' (inchangée)'}`,
  );
  if (np.pdps !== undefined) {
    console.log(`  pDPS        : ${np.pdps} (norm 20%: ${np.normalizedPdps})`);
  }
  if (np.edps !== undefined) console.log(`  eDPS        : ${np.edps}`);
  if (np.cdps !== undefined) console.log(`  cDPS        : ${np.cdps}`);
  if (np.totalDps !== undefined) {
    console.log(`  Total DPS   : ${np.totalDps} (norm 20%: ${np.normalizedTotalDps})`);
  }
  if (np.attacksPerSecond !== undefined) console.log(`  APS         : ${np.attacksPerSecond}`);
  if (np.criticalStrikeChance !== undefined) console.log(`  Crit        : ${np.criticalStrikeChance}%`);
  if (np.armour !== undefined) console.log(`  Armour      : ${np.armour} (norm 20%: ${np.normalizedArmour})`);
  if (np.evasionRating !== undefined) console.log(`  Evasion     : ${np.evasionRating} (norm 20%: ${np.normalizedEvasionRating})`);
  if (np.energyShield !== undefined) console.log(`  Energy Sh.  : ${np.energyShield} (norm 20%: ${np.normalizedEnergyShield})`);
  if (np.ward !== undefined) console.log(`  Ward        : ${np.ward} (norm 20%: ${np.normalizedWard})`);
  if (np.blockChance !== undefined) console.log(`  Block       : ${np.blockChance}%`);
  if (np.spirit !== undefined) console.log(`  Spirit      : ${np.spirit}`);

  console.log('');
  console.log(`=== Pseudo-mods calculés (${ranking.pseudoEvaluation.pseudoMods.length}) ===`);
  for (const pm of ranking.pseudoEvaluation.pseudoMods) {
    const flags = [pm.hidden ? 'hidden' : 'visible', pm.weightedSum ? 'weight2' : null]
      .filter(Boolean)
      .join(', ');
    console.log(`  - ${pm.id} = ${pm.value} [${flags}] (sources: ${pm.sourceHashes.join(', ')})`);
  }

  console.log('');
  if (ranking.excluded) {
    console.log(`=== Mods scorés : exclus (${ranking.exclusionReason}) ===`);
    for (const m of item.mods) {
      console.log(`  - [${m.section}] ${m.rawText} -> ${m.statMatch?.statId ?? 'unmatched'}`);
    }
  } else {
    console.log(`=== Tableau des mods scorés (${ranking.rankedMods.length}) ===`);
    for (const rm of ranking.rankedMods) {
      const e = rm.explanation;
      const tierStr = rm.mod.tier ? `T${rm.mod.tier.current}` : 'T?';
      const hiddenStr = rm.hidden ? ' [caché->pseudo/prop]' : '';
      const statStr = rm.mod.statMatch?.statId ?? 'unmatched';
      console.log(
        `  [${rm.mod.section} ${tierStr}] score=${rm.score.toFixed(2)} (norm=${rm.normalized.toFixed(2)}) | tier=${e.tierScore.toFixed(2)} tags=${e.tagsScore.toFixed(2)} roll=${e.rollScore.toFixed(2)} ovr=${e.overrideScore.toFixed(2)}${hiddenStr}`,
      );
      console.log(`      "${rm.mod.rawText}" -> ${statStr}`);
    }
  }

  console.log('');
  console.log(`=== Filtres auto-sélectionnés (${ranking.selectedFilters.length}/4, score >= 3) ===`);
  for (const f of ranking.selectedFilters) {
    const extra = f.kind === 'property' || f.kind === 'pseudo' ? ` (val=${f.value})` : '';
    const w2 = f.weightedSum ? ' [weightedSum]' : '';
    console.log(`  * [${f.kind}] ${f.id}${extra} — score=${f.score.toFixed(2)}${w2}`);
  }
}

function formatAgeShort(ageHours: number): string {
  if (!Number.isFinite(ageHours)) return '?';
  if (ageHours < 1) return `${Math.max(1, Math.round(ageHours * 60))}m`;
  if (ageHours < 48) return `${ageHours.toFixed(1)}h`;
  return `${(ageHours / 24).toFixed(1)}d`;
}

function padRight(value: string, width: number): string {
  return value.length >= width ? value.slice(0, width) : value + ' '.repeat(width - value.length);
}

async function runPrice(opts: CliOptions): Promise<void> {
  const rawText = opts.file
    ? await readFile(resolve(process.cwd(), opts.file), 'utf8')
    : await readStdinText();

  if (!rawText.trim()) {
    throw new Error('Aucun texte d\'item fourni (--file <chemin> ou stdin).');
  }

  const transport = new NodeHttpTransport({ userAgent: opts.userAgent });
  const cache = new JsonFileCacheStorage(opts.cacheDir);
  const rateLimiter = new RateLimitGuard();
  await loadRateLimitState(opts.cacheDir, rateLimiter);

  try {
    const tradeLoader = new TradeDataLoader({ transport, cache, rateLimiter });

    const [statsRes, leaguesRes, staticRes] = await Promise.all([
      tradeLoader.loadStats({ forceRefresh: opts.forceRefresh }),
      tradeLoader.loadLeagues({ forceRefresh: opts.forceRefresh }),
      tradeLoader.loadStatic({ forceRefresh: opts.forceRefresh }),
    ]);

    const ratesLoader = new CurrencyRatesLoader({
      transport,
      cache,
      rateLimiter,
      staticData: staticRes.data,
    });

    const activeLeague = selectActiveLeague(leaguesRes.data, opts.league);
    let rates = await ratesLoader.loadRates(activeLeague, {
      forceRefresh: opts.forceRefresh,
      staticData: staticRes.data,
    });
    if (
      !opts.forceRefresh &&
      rates.source === 'cache' &&
      Object.keys(rates.ratesInExalted).length <= 3
    ) {
      rates = await ratesLoader.loadRates(activeLeague, {
        forceRefresh: true,
        staticData: staticRes.data,
      });
    }

    const statMatcher = new StatMatcher(statsRes.data);
    const item = parsePoE2Item(rawText, statMatcher);
    const ranking = rankItemMods(item);

    const sessionCookie = process.env['POE_SESSID'];
    const clientOpts: TradeClientOptions = { transport, rateLimiter };
    if (sessionCookie && sessionCookie.trim().length > 0) {
      clientOpts.sessionCookie = sessionCookie;
    }
    const tradeClient = new TradeClient(clientOpts);

    const ladder = await runSearchLadder({
      item,
      ranking,
      league: activeLeague,
      client: tradeClient,
      queryOptions: {
        status: opts.status,
        forceSearch: opts.forceSearch,
        tradeStats: statsRes.data,
      },
    });

    const fullName = item.name ? `${item.name} — ${item.typeLine}` : item.typeLine;
    console.log('=== Item ===');
    console.log(`  Nom / Base : ${fullName}`);
    console.log(`  Catégorie  : ${item.category} (${item.rarity})`);
    console.log(
      `  Ligue      : ${activeLeague} | Statut: ${opts.status} | 1 div = ${rates.divineInExalted.toFixed(1)} ex`,
    );

    if (ladder.mode === 'direct-currency') {
      const direct = estimateDirectCurrencyPrice(item, rates, staticRes.data);
      console.log('');
      console.log('=== Valorisation directe (sans quota Trade2) ===');
      if (direct.supported) {
        console.log(
          `  Unitaire   : ${direct.unitFormatted?.formatted} (${direct.unitExalted?.toFixed(2)} ex)`,
        );
        if (direct.stackSize > 1) {
          console.log(
            `  Stack x${direct.stackSize} : ${direct.stackFormatted?.formatted} (${direct.stackExalted?.toFixed(2)} ex)`,
          );
        }
        console.log(`  Confiance  : 100/100 (Very High) — ${direct.reason}`);
      } else {
        console.log(`  Info       : ${direct.reason}`);
      }
      return;
    }

    const estimate = estimatePrice(ladder.listings, rates, {
      item,
      status: ladder.status,
      totalHits: ladder.totalHits,
      ladderStep: ladder.ladderStep,
      appliedFilters: ladder.appliedFilters,
      ranking,
      staticData: staticRes.data,
    });

    console.log('');
    console.log('=== Estimation de prix ===');
    if (estimate.hasEstimate && estimate.estimated && estimate.low && estimate.high) {
      console.log(
        `  Fourchette : ${estimate.low.formatted}  —  [${estimate.estimated.formatted}]  —  ${estimate.high.formatted}`,
      );
      console.log(
        `  En Exalted : ${estimate.lowExalted!.toFixed(1)} ex  —  ${estimate.estimatedExalted!.toFixed(1)} ex  —  ${estimate.highExalted!.toFixed(1)} ex`,
      );
    } else {
      console.log('  Fourchette : Indisponible (aucun comparable exploitable)');
    }
    console.log(
      `  Confiance  : ${estimate.confidence.score}/100 (${estimate.confidence.label})`,
    );
    for (const reason of estimate.confidence.reasons) {
      console.log(`    • ${reason}`);
    }
    if (ladder.relaxationReason) {
      console.log(`  Ladder P2  : ${ladder.relaxationReason}`);
    }

    console.log('');
    console.log(
      `=== Filtres appliqués (${ladder.appliedFilters.length}) & Affixes moteurs (${estimate.keyDrivers.length}) ===`,
    );
    if (ladder.appliedFilters.length === 0) {
      console.log('  Filtres    : (aucun filtre de stat — recherche par base/unique)');
    } else {
      for (const f of ladder.appliedFilters) {
        const rangeStr =
          f.min !== undefined || f.max !== undefined
            ? ` [${f.min ?? ''}..${f.max ?? ''}]`
            : '';
        const w2Str = f.weight2 ? ' [weight2]' : '';
        const keyStr = f.tradeFilterKey ? ` (${f.tradeFilterKey})` : '';
        console.log(`  • [${f.kind}] ${f.label}${keyStr}${rangeStr}${w2Str}`);
      }
    }
    if (estimate.keyDrivers.length > 0) {
      console.log('  Moteurs    :');
      for (const d of estimate.keyDrivers) {
        const selTag = d.selected ? '' : ' (sous seuil auto)';
        console.log(`    - [${d.kind}] ${d.label} (score=${d.score.toFixed(2)})${selTag}`);
      }
    }

    console.log('');
    console.log(
      `=== Top ${Math.min(10, ladder.listings.length)} listings (total Trade2: ${ladder.totalHits}) ===`,
    );
    if (ladder.listings.length === 0) {
      console.log('  (aucune offre retournée)');
    } else {
      const evalById = new Map(estimate.evaluatedListings.map((e) => [e.listing.id, e]));
      const nowMs = Date.now();
      console.log(
        `  ${padRight('#', 3)} ${padRight('Prix', 16)} ${padRight('Éq. Ex', 10)} ${padRight('Âge', 7)} ${padRight('Vendeur / Statut', 32)} Note`,
      );
      const top10 = ladder.listings.slice(0, 10);
      for (let i = 0; i < top10.length; i++) {
        const l = top10[i]!;
        const ev = evalById.get(l.id);
        const priceStr = l.price ? `${l.price.amount} ${l.price.currency}` : '(sans prix)';
        let exStr = '—';
        if (ev) {
          exStr = `${ev.priceInExalted.toFixed(1)} ex`;
        } else if (l.price) {
          try {
            exStr = `${convert(l.price.amount, l.price.currency, 'exalted', rates, staticRes.data).toFixed(1)} ex`;
          } catch {
            exStr = 'n/a';
          }
        }
        const ageHours =
          ev?.ageHours ??
          (l.indexedMs > 0 ? Math.max(0, (nowMs - l.indexedMs) / 3_600_000) : Number.NaN);
        const sellerStr = `${l.accountName} (${l.onlineStatus})`;
        const note =
          ev && ev.outlierStatus !== 'kept'
            ? `[${ev.outlierStatus}]`
            : l.price && exStr === 'n/a'
              ? '[devise non mappée]'
              : '';

        console.log(
          `  ${padRight(String(i + 1), 3)} ${padRight(priceStr, 16)} ${padRight(exStr, 10)} ${padRight(formatAgeShort(ageHours), 7)} ${padRight(sellerStr, 32)} ${note}`,
        );
      }
    }

    if (ladder.tradeUrl) {
      console.log('');
      console.log(`URL Trade2 : ${ladder.tradeUrl}`);
    }
  } finally {
    await saveRateLimitState(opts.cacheDir, rateLimiter);
  }
}

function printHelp(): void {
  console.log(`poe2-local-pricecheck CLI

Commandes:
  sync [--league <nom>] [--cache-dir <dossier>] [--use-cache]
      Rafraîchit les caches Trade2 (leagues, stats, items, static) et les taux de devises.

  parse [--file <chemin>] [--cache-dir <dossier>]
      Parse un item PoE2 (fichier ou stdin), calcule les pseudo-mods et le modRanking.

  price [--file <chemin>] [--league <nom>] [--status securable|online|any] [--force-search]
      Exécute le flux complet (parse -> score -> search/fetch -> estimation) et affiche le résultat.

  meta-sync [--league <nom>] [--slots <liste>] [--tier stratified|standard|premium]
            [--high-min <n>] [--premium-min <n>] [--high-max <n>] [--low-max-ex <n>]
            [--min-ilvl <n>] [--sample-size <n>] [--min-slots <n>] [--max-age-days <n>] [--ci]
            [--out <chemin>] [--report <chemin>] [--from-snapshot <chemin>]
            [--from-snapshots <a.json,b.json,...>] [--merge-latest <N>]
            [--merge-snapshots <a.json,b.json>] [--delay-ms <n>] [--max-wait-sec <n>]
            [--guest-fetch-cap <n>] [--overrides <chemin>] [--fresh|--refresh]
      Calibre meta-weights.json et génère meta-report.md à partir du marché Trade2 (ou de snapshots hors ligne).
      Défauts : --tier stratified, --high-min ${DEFAULT_HIGH_MIN_DIV}, --premium-min ${DEFAULT_PREMIUM_MIN_DIV}, --high-max ${DEFAULT_HIGH_MAX_DIV}, --max-age-days ${DEFAULT_MAX_AGE_DAYS}, --delay-ms ${DEFAULT_LOCAL_DELAY_MS} (${DEFAULT_CI_DELAY_MS} en --ci), --max-wait-sec ${DEFAULT_LOCAL_MAX_WAIT_SEC} (${DEFAULT_CI_MAX_WAIT_SEC} en --ci).
      Mode --tier stratified : moitié Classique (${DEFAULT_HIGH_MIN_DIV}–${DEFAULT_PREMIUM_MIN_DIV} div) + moitié Premium (${DEFAULT_PREMIUM_MIN_DIV}–${DEFAULT_HIGH_MAX_DIV} div) avec backfill automatique sur gear/bijoux/joyaux.
`);
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv);
  if (opts.command === 'sync') {
    await runSync(opts);
    return;
  }
  if (opts.command === 'parse') {
    await runParse(opts);
    return;
  }
  if (opts.command === 'price') {
    await runPrice(opts);
    return;
  }
  if (opts.command === 'meta-sync') {
    const metaOpts: MetaSyncCliOptions = {
      slots: opts.slots ?? [...DEFAULT_META_SYNC_SLOTS],
      highMinDiv: opts.highMinDiv,
      premiumMinDiv: Math.max(opts.highMinDiv, opts.premiumMinDiv),
      highMaxDiv: Math.max(opts.highMinDiv, opts.highMaxDiv),
      lowMaxEx: opts.lowMaxEx,
      minIlvl: opts.minIlvl,
      sampleSize: opts.sampleSize,
      tier: opts.tier,
      explicitHighMin: opts.explicitHighMin,
      maxAgeDays: opts.maxAgeDays,
      outPath: opts.outPath,
      reportPath: opts.reportPath,
      fresh: opts.fresh || opts.forceRefresh,
      minSlots: opts.minSlots,
      ci: opts.ci,
      cacheDir: opts.cacheDir,
      userAgent: opts.userAgent,
    };
    if (opts.delayMs !== undefined) metaOpts.delayMs = opts.delayMs;
    if (opts.league !== undefined) metaOpts.league = opts.league;
    if (opts.fromSnapshot !== undefined) metaOpts.fromSnapshot = opts.fromSnapshot;
    if (opts.fromSnapshots !== undefined) metaOpts.fromSnapshots = opts.fromSnapshots;
    if (opts.mergeSnapshots !== undefined) metaOpts.mergeSnapshots = opts.mergeSnapshots;
    if (opts.mergeLatest !== undefined) metaOpts.mergeLatest = opts.mergeLatest;
    if (opts.overridesPath !== undefined) metaOpts.overridesPath = opts.overridesPath;
    if (opts.maxWaitSec !== undefined) metaOpts.maxWaitSec = opts.maxWaitSec;
    if (opts.guestFetchCap !== undefined) metaOpts.guestFetchCap = opts.guestFetchCap;
    await runMetaSync(metaOpts, {
      loadRateLimitState,
      saveRateLimitState,
      selectActiveLeague,
    });
    return;
  }
  printHelp();
}

main().catch((err) => {
  console.error('Erreur CLI:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
