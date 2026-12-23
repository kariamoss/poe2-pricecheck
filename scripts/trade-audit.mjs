#!/usr/bin/env node
/**
 * Deep live audit against official GGG Trade2 endpoints & ground truth (`extended.mods`).
 * Manual execution only (never part of `npm test`).
 *
 * Flags:
 *   --from-cache           Replay offline from audit-reports/last-live-cache.json (< 2s)
 *   --resume               Reload successful categories from cache and fetch only missing/errored ones
 *   --save-cache           Save live payload to audit-reports/last-live-cache.json (default: true)
 *   --no-save-cache        Disable writing cache file
 *   --category=<name>      Audit only matching subcategory (id/label substring)
 *   --league=<name>        Override active league
 *   --limit=<n>            Max items fetched per subcategory (default: 3)
 *   --no-roundtrip         Skip live Trade2 query round-trip checks
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_API_PSEUDO_STAT_IDS,
  DEFAULT_FALLBACK_RATES_IN_EXALTED,
  DEFAULT_META_WEIGHTS,
  DEFAULT_TRADE2_BASE_URL,
  StatMatcher,
  VALID_TRADE2_CATEGORIES,
  buildTradeQuery,
  collectExchangeCandidates,
  normalizeItemCategory,
  parsePoE2Item,
  rankItemMods,
  sanitizePoeSessId,
} from '../packages/core/dist/index.js';
import { NodeHttpTransport } from '../packages/core/dist/adapters/index.js';
import { TradeRateLimiter } from './lib/trade-rate-limiter.mjs';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(THIS_DIR, '..');
const REPORT_DIR = resolve(REPO_ROOT, 'audit-reports');
const CACHE_PATH = resolve(REPORT_DIR, 'last-live-cache.json');
const REPORT_PATH = resolve(REPORT_DIR, 'latest-audit.md');
const RATE_LIMIT_STATE_PATH = resolve(REPO_ROOT, '.cache/trade-script-rate-limit.json');

const args = process.argv.slice(2);

/**
 * Flag lookup that also honours npm's own config env (`npm_config_<flag>`): Windows PowerShell's
 * npm shim swallows the `--` separator, so `npm run test:trade-audit -- --from-cache` reaches npm as
 * an npm config flag instead of a script argument. Without this fallback `--from-cache` would be
 * silently ignored and a LIVE run would start.
 */
function npmEnv(name) {
  const v = process.env[`npm_config_${name.replace(/-/g, '_')}`];
  return v === undefined || v === '' ? undefined : v;
}
function hasFlag(name) {
  return args.includes(`--${name}`) || npmEnv(name) === 'true';
}
function negatedFlag(name) {
  return args.includes(`--no-${name}`) || npmEnv(name) === 'false';
}
function flagValue(name) {
  const fromArgs = args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  if (fromArgs !== undefined) return fromArgs;
  const env = npmEnv(name);
  return env && env !== 'true' && env !== 'false' ? env : undefined;
}

const fromCache = hasFlag('from-cache');
const resumeMode = hasFlag('resume');
const saveCache = !negatedFlag('save-cache');
const skipRoundtrip = negatedFlag('roundtrip');
const categoryFilter = flagValue('category')?.trim().toLowerCase() ?? null;
const leagueOverride = flagValue('league')?.trim() ?? null;
const limitArg = Number(flagValue('limit'));
const itemsPerCategory = Number.isFinite(limitArg) && limitArg >= 1 && limitArg <= 10 ? Math.floor(limitArg) : 3;

const SUBCATEGORIES = [
  { id: 'weapon.bow', label: 'Bow', itemClass: 'Bows', expectedCategory: 'weapon.bow', query: { filters: { type_filters: { filters: { category: { option: 'weapon.bow' }, rarity: { option: 'rare' } } } } }, roundtrip: true },
  { id: 'weapon.crossbow', label: 'Crossbow', itemClass: 'Crossbows', expectedCategory: 'weapon.crossbow', query: { filters: { type_filters: { filters: { category: { option: 'weapon.crossbow' }, rarity: { option: 'rare' } } } } } },
  { id: 'weapon.warstaff', label: 'Quarterstaff', itemClass: 'Quarterstaves', expectedCategory: 'weapon.warstaff', query: { filters: { type_filters: { filters: { category: { option: 'weapon.warstaff' }, rarity: { option: 'rare' } } } } }, roundtrip: true },
  { id: 'weapon.spear', label: 'Spear', itemClass: 'Spears', expectedCategory: 'weapon.spear', query: { filters: { type_filters: { filters: { category: { option: 'weapon.spear' }, rarity: { option: 'rare' } } } } } },
  { id: 'weapon.onemace', label: 'One Hand Mace', itemClass: 'One Hand Maces', expectedCategory: 'weapon.onemace', query: { filters: { type_filters: { filters: { category: { option: 'weapon.onemace' }, rarity: { option: 'rare' } } } } } },
  { id: 'weapon.twomace', label: 'Two Hand Mace', itemClass: 'Two Hand Maces', expectedCategory: 'weapon.twomace', query: { filters: { type_filters: { filters: { category: { option: 'weapon.twomace' }, rarity: { option: 'rare' } } } } } },
  { id: 'weapon.staff', label: 'Staff', itemClass: 'Staves', expectedCategory: 'weapon.staff', query: { filters: { type_filters: { filters: { category: { option: 'weapon.staff' }, rarity: { option: 'rare' } } } } } },
  { id: 'weapon.wand', label: 'Wand', itemClass: 'Wands', expectedCategory: 'weapon.wand', query: { filters: { type_filters: { filters: { category: { option: 'weapon.wand' }, rarity: { option: 'rare' } } } } } },
  { id: 'weapon.sceptre', label: 'Sceptre', itemClass: 'Sceptres', expectedCategory: 'weapon.sceptre', query: { filters: { type_filters: { filters: { category: { option: 'weapon.sceptre' }, rarity: { option: 'rare' } } } } } },
  { id: 'armour.focus', label: 'Focus', itemClass: 'Foci', expectedCategory: 'armour.focus', query: { filters: { type_filters: { filters: { category: { option: 'armour.focus' }, rarity: { option: 'rare' } } } } } },
  { id: 'armour.buckler', label: 'Buckler', itemClass: 'Bucklers', expectedCategory: 'armour.buckler', query: { filters: { type_filters: { filters: { category: { option: 'armour.buckler' }, rarity: { option: 'rare' } } } } } },
  { id: 'armour.shield', label: 'Shield', itemClass: 'Shields', expectedCategory: 'armour.shield', query: { filters: { type_filters: { filters: { category: { option: 'armour.shield' }, rarity: { option: 'rare' } } } } } },
  { id: 'armour.quiver', label: 'Quiver', itemClass: 'Quivers', expectedCategory: 'armour.quiver', query: { filters: { type_filters: { filters: { category: { option: 'armour.quiver' }, rarity: { option: 'rare' } } } } } },
  { id: 'armour.chest', label: 'Body Armour', itemClass: 'Body Armours', expectedCategory: 'armour.chest', query: { filters: { type_filters: { filters: { category: { option: 'armour.chest' }, rarity: { option: 'rare' } } } } }, roundtrip: true },
  { id: 'armour.helmet', label: 'Helmet', itemClass: 'Helmets', expectedCategory: 'armour.helmet', query: { filters: { type_filters: { filters: { category: { option: 'armour.helmet' }, rarity: { option: 'rare' } } } } } },
  { id: 'armour.gloves', label: 'Gloves', itemClass: 'Gloves', expectedCategory: 'armour.gloves', query: { filters: { type_filters: { filters: { category: { option: 'armour.gloves' }, rarity: { option: 'rare' } } } } } },
  { id: 'armour.boots', label: 'Boots', itemClass: 'Boots', expectedCategory: 'armour.boots', query: { filters: { type_filters: { filters: { category: { option: 'armour.boots' }, rarity: { option: 'rare' } } } } } },
  { id: 'accessory.ring', label: 'Ring', itemClass: 'Rings', expectedCategory: 'accessory.ring', query: { filters: { type_filters: { filters: { category: { option: 'accessory.ring' }, rarity: { option: 'rare' } } } } }, roundtrip: true },
  { id: 'accessory.amulet', label: 'Amulet', itemClass: 'Amulets', expectedCategory: 'accessory.amulet', query: { filters: { type_filters: { filters: { category: { option: 'accessory.amulet' }, rarity: { option: 'rare' } } } } } },
  { id: 'accessory.belt', label: 'Belt', itemClass: 'Belts', expectedCategory: 'accessory.belt', query: { filters: { type_filters: { filters: { category: { option: 'accessory.belt' }, rarity: { option: 'rare' } } } } } },
  { id: 'jewel', label: 'Jewel (Emerald/Ruby/Sapphire)', itemClass: 'Jewels', expectedCategory: 'jewel', query: { filters: { type_filters: { filters: { category: { option: 'jewel' }, rarity: { option: 'rare' } } } } }, roundtrip: true },
  { id: 'jewel.timelost', label: 'Time-Lost Jewel', itemClass: 'Jewels', expectedCategory: 'jewel', query: { type: 'Time-Lost Emerald', filters: { type_filters: { filters: { category: { option: 'jewel' }, rarity: { option: 'rare' } } } } } },
  { id: 'sanctum.relic', label: 'Sanctum Relic', itemClass: 'Relics', expectedCategory: 'sanctum.relic', query: { filters: { type_filters: { filters: { category: { option: 'sanctum.relic' }, rarity: { option: 'magic' } } } } }, roundtrip: true },
  { id: 'map.tablet', label: 'Precursor Tablet', itemClass: 'Precursor Tablets', expectedCategory: 'map.tablet', query: { filters: { type_filters: { filters: { category: { option: 'map.tablet' }, rarity: { option: 'magic' } } } } } },
  { id: 'map.waystone', label: 'Waystone (incl. Corrupted)', itemClass: 'Waystones', expectedCategory: 'map.waystone', query: { filters: { type_filters: { filters: { category: { option: 'map.waystone' }, rarity: { option: 'rare' } } }, misc_filters: { filters: { corrupted: { option: 'true' } } } } }, roundtrip: true },
  { id: 'flask.charm', label: 'Charm', itemClass: 'Charms', expectedCategory: 'flask.charm', query: { filters: { type_filters: { filters: { category: { option: 'flask.charm' }, rarity: { option: 'magic' } } } } } },
  { id: 'flask.life', label: 'Life Flask', itemClass: 'Life Flasks', expectedCategory: 'flask.life', query: { filters: { type_filters: { filters: { category: { option: 'flask.life' }, rarity: { option: 'magic' } } } } } },
  { id: 'flask.mana', label: 'Mana Flask', itemClass: 'Mana Flasks', expectedCategory: 'flask.mana', query: { filters: { type_filters: { filters: { category: { option: 'flask.mana' }, rarity: { option: 'magic' } } } } } },
  { id: 'unique', label: 'Unique with rolls', itemClass: null, expectedCategory: null, query: { filters: { type_filters: { filters: { rarity: { option: 'unique' } } } } } },
  { id: 'special.fractured', label: 'Fractured item', itemClass: null, expectedCategory: null, query: { filters: { type_filters: { filters: { rarity: { option: 'rare' } } }, misc_filters: { filters: { fractured_item: { option: 'true' } } } } } },
  { id: 'special.desecrated', label: 'Desecrated item', itemClass: null, expectedCategory: null, query: { filters: { type_filters: { filters: { rarity: { option: 'rare' } } }, misc_filters: { filters: { desecrated: { option: 'true' } } } } } },
  { id: 'special.corrupted', label: 'Corrupted item', itemClass: null, expectedCategory: null, query: { filters: { type_filters: { filters: { rarity: { option: 'rare' } } }, misc_filters: { filters: { corrupted: { option: 'true' } } } } } },
];

function loadLocalPoeSessId() {
  const fromEnv = sanitizePoeSessId(process.env.POESESSID ?? process.env.POE_SESSID);
  if (fromEnv) return fromEnv;

  const localAppData = process.env.LOCALAPPDATA;
  if (localAppData) {
    const settingsPath = resolve(localAppData, 'com.poe2pricecheck.overlay/user-settings.json');
    if (existsSync(settingsPath)) {
      try {
        const parsed = JSON.parse(readFileSync(settingsPath, 'utf8'));
        return sanitizePoeSessId(parsed?.poeSessId);
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

function writeJsonAtomic(filePath, data) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  writeFileSync(tmpPath, JSON.stringify(data), 'utf8');
  renameSync(tmpPath, filePath);
}

function loadRateLimiter() {
  const limiter = new TradeRateLimiter({
    minSpacingByPolicy: {
      'trade-search-request-limit': 1500,
    },
  });
  if (existsSync(RATE_LIMIT_STATE_PATH)) {
    try {
      const state = JSON.parse(readFileSync(RATE_LIMIT_STATE_PATH, 'utf8'));
      limiter.importState(state);
    } catch {
      // Ignore corrupt cache state
    }
  }
  return limiter;
}

function saveRateLimiter(limiter) {
  try {
    writeJsonAtomic(RATE_LIMIT_STATE_PATH, limiter.exportState());
  } catch {
    // Non-fatal
  }
}

function buildHeaders(sessionCookie) {
  const headers = {
    Accept: 'application/json',
    'User-Agent': 'OAuth poe2-local-pricecheck/audit',
  };
  if (sessionCookie) {
    headers.Cookie = `POESESSID=${sessionCookie}`;
  }
  return headers;
}

async function fetchJsonAdaptive(transport, limiter, url, { method = 'GET', body, headers, policy, label }) {
  const resp = await limiter.execute(
    policy,
    async () =>
      transport.request({
        url,
        method,
        headers: {
          ...headers,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body } : {}),
        timeoutMs: 25_000,
      }),
    { maxAttempts: 3, label: label ?? url },
  );
  saveRateLimiter(limiter);
  return resp;
}

function rarityFromFrameType(frameType) {
  switch (frameType) {
    case 0: return 'Normal';
    case 1: return 'Magic';
    case 2: return 'Rare';
    case 3: return 'Unique';
    case 4: return 'Gem';
    case 5: return 'Currency';
    case 6: return 'Quest';
    default: return 'Rare';
  }
}

/** Strip GGG glossary markup (`[Link|Label]` -> `Label`, `[Label]` -> `Label`). */
function stripMarkup(text) {
  return String(text ?? '')
    .replace(/\[([^\]|]+)\|([^\]]*)\]/g, '$2')
    .replace(/\[([^\]|]+)\]/g, '$1');
}

function formatPropertyLine(prop) {
  if (!prop?.name) return null;
  const name = stripMarkup(prop.name);
  const values = Array.isArray(prop.values) ? prop.values : [];
  const cleanVals = values
    .map((v) => (Array.isArray(v) ? stripMarkup(v[0] ?? '') : stripMarkup(v)))
    .filter(Boolean);
  if (cleanVals.length === 0) return null; // valueless = item-class label (e.g. `[Bow]`)
  if (name.includes('{0}')) {
    let text = name;
    cleanVals.forEach((v, idx) => {
      text = text.replace(`{${idx}}`, v);
    });
    return text;
  }
  return `${name}: ${cleanVals.join(', ')}`;
}

const MOD_SECTION_DOMAINS = new Set(['explicit', 'fractured', 'desecrated', 'crafted', 'sanctum']);

/**
 * Flatten real Trade2 `/fetch` mod arrays (objects with `description` / `domain` / `hash` / `mods[]`).
 */
function collectModEntries(rawItem) {
  const out = [];
  const push = (arr, fallbackDomain) => {
    if (!Array.isArray(arr)) return;
    for (const m of arr) {
      if (typeof m === 'string') {
        out.push({ domain: fallbackDomain, description: m, hash: null, tiers: [] });
      } else if (m && typeof m.description === 'string') {
        out.push({
          domain: m.domain || fallbackDomain,
          description: m.description,
          hash: typeof m.hash === 'string' ? m.hash : null,
          tiers: Array.isArray(m.mods) ? m.mods.filter((t) => t && t.tier) : [],
        });
      }
    }
  };
  push(rawItem.enchantMods, 'enchant');
  push(rawItem.implicitMods, 'implicit');
  push(rawItem.runeMods, 'rune');
  push(rawItem.explicitMods, 'explicit');
  push(rawItem.fracturedMods, 'fractured');
  push(rawItem.desecratedMods, 'desecrated');
  push(rawItem.craftedMods, 'crafted');
  return out;
}

const DOMAIN_SUFFIX = {
  enchant: ' (enchant)',
  implicit: ' (implicit)',
  rune: ' (rune)',
  fractured: ' (fractured)',
  desecrated: ' (desecrated)',
  crafted: ' (crafted)',
};

const SINGULAR_TO_ITEM_CLASS = {
  bow: 'Bows', crossbow: 'Crossbows', wand: 'Wands', staff: 'Staves', quarterstaff: 'Quarterstaves',
  sceptre: 'Sceptres', spear: 'Spears', flail: 'Flails', dagger: 'Daggers', claw: 'Claws',
  'one hand sword': 'One Hand Swords', 'two hand sword': 'Two Hand Swords',
  'one hand axe': 'One Hand Axes', 'two hand axe': 'Two Hand Axes',
  'one hand mace': 'One Hand Maces', 'two hand mace': 'Two Hand Maces',
  talisman: 'Talismans', 'body armour': 'Body Armours', helmet: 'Helmets', gloves: 'Gloves',
  boots: 'Boots', shield: 'Shields', buckler: 'Bucklers', focus: 'Foci', quiver: 'Quivers',
  amulet: 'Amulets', ring: 'Rings', belt: 'Belts', jewel: 'Jewels', relic: 'Relics',
  charm: 'Charms', waystone: 'Waystones',
};

/**
 * Reconstruct realistic PoE2 clipboard text from a Trade2 fetch item payload.
 * `advanced = true` emits `Ctrl+Alt+C` style `{ Prefix Modifier "Name" (Tier: N) }` headers from the
 * real `explicitMods[].mods[].tier` (`P2` / `S4`) metadata; `false` emits plain `Ctrl+C` text.
 */
function reconstructItemText(rawItem, subcatItemClass, advanced = true) {
  const lines = [];
  const props = Array.isArray(rawItem.properties) ? rawItem.properties : [];
  const classLabel = props.find((p) => (p?.values ?? []).length === 0 && p?.type === 109)?.name;
  const matchClassLabel = (label) => {
    const clean = stripMarkup(label).toLowerCase().trim();
    if (SINGULAR_TO_ITEM_CLASS[clean]) return SINGULAR_TO_ITEM_CLASS[clean];
    const keys = Object.keys(SINGULAR_TO_ITEM_CLASS).sort((a, b) => b.length - a.length);
    for (const k of keys) {
      if (clean.endsWith(k) || clean.includes(k)) return SINGULAR_TO_ITEM_CLASS[k];
    }
    return '';
  };
  const itemClass =
    rawItem.itemClass ||
    subcatItemClass ||
    (classLabel ? matchClassLabel(classLabel) : '') ||
    guessItemClass(rawItem);
  if (itemClass) lines.push(`Item Class: ${itemClass}`);
  lines.push(`Rarity: ${rarityFromFrameType(rawItem.frameType)}`);
  if (rawItem.name) lines.push(stripMarkup(rawItem.name));
  lines.push(stripMarkup(rawItem.typeLine || rawItem.baseType || 'Unknown Item'));

  const propLines = props.map(formatPropertyLine).filter(Boolean);
  for (const u of rawItem.utilityMods ?? []) {
    if (typeof u === 'string') propLines.push(stripMarkup(u));
  }
  if (propLines.length > 0) {
    lines.push('--------');
    lines.push(...propLines);
  }

  if (Array.isArray(rawItem.requirements) && rawItem.requirements.length > 0) {
    const reqParts = rawItem.requirements
      .map((r) => {
        const val = r.values?.[0]?.[0];
        if (!val) return null;
        const name = stripMarkup(r.name);
        return name === 'Level' ? `Level ${val}` : `${val} ${name}`;
      })
      .filter(Boolean);
    if (reqParts.length > 0) {
      lines.push('--------');
      lines.push(`Requires: ${reqParts.join(', ')}`);
    }
  }

  if (typeof rawItem.ilvl === 'number' && rawItem.ilvl > 0) {
    lines.push('--------');
    lines.push(`Item Level: ${rawItem.ilvl}`);
  }

  const entries = collectModEntries(rawItem);
  const emitGroup = (domainList, headerLabel) => {
    const group = entries.filter((e) => domainList.includes(e.domain));
    if (group.length === 0) return;
    lines.push('--------');
    if (headerLabel) lines.push(`{ ${headerLabel} }`);
    // Track all distinct (name, level, tier) headers present across the item.
    // Hybrid affixes split across non-adjacent lines share the same header; stacked double-affixes
    // on a single summed line (e.g. "99% increased Armour" = Buttressed P5 + Octopus' P2) emit both
    // headers so the parser's decorator-block P/S count matches GGG's real modifier slot count.
    const emittedHeaders = new Set();
    for (const e of group) {
      const suffix = DOMAIN_SUFFIX[e.domain] ?? '';
      if (advanced && MOD_SECTION_DOMAINS.has(e.domain) && e.tiers.length > 0) {
        for (const t of e.tiers) {
          const headerKey = `${t.name ?? ''}|${t.level ?? ''}|${t.tier}`;
          if (emittedHeaders.has(headerKey)) continue;
          emittedHeaders.add(headerKey);
          const kind = String(t.tier).startsWith('P') ? 'Prefix Modifier' : 'Suffix Modifier';
          const tierNum = String(t.tier).replace(/^[PS]/i, '');
          const tierPart = /^\d+$/.test(tierNum) ? ` (Tier: ${tierNum})` : '';
          const namePart = t.name ? ` "${t.name}"` : '';
          lines.push(`{ ${kind}${namePart}${tierPart} }`);
        }
      }
      for (const part of stripMarkup(e.description).split('\n')) {
        lines.push(`${part}${suffix}`);
      }
    }
  };

  emitGroup(['enchant'], 'Enchant Modifier');
  emitGroup(['implicit'], 'Implicit Modifier');
  emitGroup(['rune'], null);
  emitGroup(['explicit', 'fractured', 'desecrated', 'crafted', 'sanctum'], null);

  const states = [];
  if (rawItem.corrupted) states.push('Corrupted');
  if (rawItem.mirrored) states.push('Mirrored');
  if (rawItem.sanctified) states.push('Sanctified');
  if (rawItem.identified === false) states.push('Unidentified');
  if (states.length > 0) {
    lines.push('--------');
    lines.push(...states);
  }

  return lines.join('\n');
}

function guessItemClass(rawItem) {
  const base = String(rawItem.baseType || rawItem.typeLine || '').toLowerCase();
  if (base.includes('waystone')) return 'Waystones';
  if (base.includes('relic')) return 'Relics';
  if (base.includes('tablet')) return 'Precursor Tablets';
  if (base.includes('charm')) return 'Charms';
  if (base.includes('life flask')) return 'Life Flasks';
  if (base.includes('mana flask')) return 'Mana Flasks';
  if (base.includes('ring')) return 'Rings';
  if (base.includes('amulet')) return 'Amulets';
  if (base.includes('belt')) return 'Belts';
  if (base.includes('quiver')) return 'Quivers';
  if (base.includes('emerald') || base.includes('ruby') || base.includes('sapphire') || base.includes('diamond')) {
    return 'Jewels';
  }
  return '';
}

/**
 * Ground-truth affix tiers from real Trade2 payloads: distinct `explicitMods[].mods[]` entries
 * (name + level + tier `P*` / `S*`), plus veiled `Prefix/Suffix Modifier` placeholders.
 * Returns null when the item exposes no tier metadata (e.g. Uniques).
 */
function extractGggGroundTruthCounts(rawItem) {
  const seen = new Set();
  let prefixes = 0;
  let suffixes = 0;
  for (const e of collectModEntries(rawItem)) {
    if (!MOD_SECTION_DOMAINS.has(e.domain)) continue;
    for (const t of e.tiers) {
      const tier = String(t.tier);
      const key = `${t.name ?? ''}|${t.level ?? ''}|${tier}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (tier.startsWith('P')) prefixes++;
      else if (tier.startsWith('S')) suffixes++;
    }
  }
  for (const v of rawItem.veiledMods ?? []) {
    const d = String(v?.description ?? '');
    if (/^Prefix/i.test(d)) prefixes++;
    else if (/^Suffix/i.test(d)) suffixes++;
  }
  if (prefixes === 0 && suffixes === 0) return null;
  return { prefixes, suffixes };
}

/** Expected base stat ids (`stat_123`) from `extended.hashes` + mod `hash` fields. */
function extractExpectedBaseStatIds(rawItem) {
  const ids = new Set();
  const addId = (full) => {
    const m = /stat_[A-Za-z0-9_]+$/.exec(String(full));
    if (m) ids.add(m[0]);
  };
  for (const list of Object.values(rawItem.extended?.hashes ?? {})) {
    for (const entry of list) addId(Array.isArray(entry) ? entry[0] : entry);
  }
  for (const e of collectModEntries(rawItem)) if (e.hash) addId(e.hash);
  return ids;
}

function normalizeLineForCompare(s) {
  return stripMarkup(s)
    .toLowerCase()
    .replace(/\((?:implicit|enchant|rune|fractured|desecrated|crafted|augmented)\)/g, '')
    .replace(/[^a-z0-9#%+.-]+/g, ' ')
    .trim();
}

function extractPseudoModsStatIdsFromSource() {
  const pseudoModsPath = resolve(REPO_ROOT, 'packages/core/src/parser/pseudo-mods.ts');
  if (!existsSync(pseudoModsPath)) return new Set();
  const content = readFileSync(pseudoModsPath, 'utf8');
  const ids = new Set();
  const regex = /stat_\d+/g;
  let m;
  while ((m = regex.exec(content)) !== null) {
    ids.add(m[0]);
  }
  return ids;
}

async function fetchLiveData() {
  const sessionCookie = loadLocalPoeSessId();
  const hasSession = Boolean(sessionCookie);
  console.log(`Auth mode: ${hasSession ? 'POESESSID session detected (value hidden)' : 'anonymous (cautious pacing)'}`);

  const limiter = loadRateLimiter();
  const transport = new NodeHttpTransport();
  const headers = buildHeaders(sessionCookie);
  const baseUrl = DEFAULT_TRADE2_BASE_URL;

  // Support --resume: preload catalogs & completed categories from existing cache
  let existingCache = null;
  if (resumeMode && existsSync(CACHE_PATH)) {
    try {
      existingCache = JSON.parse(readFileSync(CACHE_PATH, 'utf8'));
      console.log(`Resuming from existing cache: ${CACHE_PATH}`);
    } catch (err) {
      console.warn(`Warning: failed to read cache for --resume (${err.message}); starting fresh.`);
    }
  }

  let leagues, items, stats, staticData, activeLeague;
  if (existingCache?.catalogs?.items?.length && existingCache?.catalogs?.stats?.length && existingCache?.catalogs?.staticData?.length) {
    ({ leagues, items, stats, staticData } = existingCache.catalogs);
    activeLeague = leagueOverride || existingCache.league || 'Standard';
    console.log(`\n[Phase 1] Reusing cached catalogs (${items.length} item groups, ${stats.length} stat groups, ${staticData.length} static groups)`);
    console.log(`Active league: ${activeLeague}`);
  } else {
    console.log('\n[Phase 1] Fetching official Trade2 data catalogs...');
    const fetchData = async (endpoint) => {
      const resp = await fetchJsonAdaptive(transport, limiter, `${baseUrl}/api/trade2/data/${endpoint}`, {
        headers,
        policy: 'trade-data-limit',
        label: `data/${endpoint}`,
      });
      if (resp.status !== 200) {
        throw new Error(`GET /api/trade2/data/${endpoint} returned HTTP ${resp.status}: ${resp.body.slice(0, 200)}`);
      }
      return JSON.parse(resp.body).result ?? [];
    };

    leagues = await fetchData('leagues');
    items = await fetchData('items');
    stats = await fetchData('stats');
    staticData = await fetchData('static');

    const poe2Leagues = leagues.filter((l) => l.realm === 'poe2');
    activeLeague =
      leagueOverride ||
      poe2Leagues.find((l) => !['Standard', 'Hardcore'].includes(l.id))?.id ||
      poe2Leagues[0]?.id ||
      'Standard';

    console.log(`Active league: ${activeLeague}`);
    console.log(`Catalogs loaded: ${items.length} item groups, ${stats.length} stat groups, ${staticData.length} static groups`);
  }

  const targetSubcats = categoryFilter
    ? SUBCATEGORIES.filter(
        (s) =>
          s.id.toLowerCase().includes(categoryFilter) ||
          s.label.toLowerCase().includes(categoryFilter),
      )
    : SUBCATEGORIES;

  const samplesById = new Map();
  if (existingCache && Array.isArray(existingCache.samples)) {
    for (const s of existingCache.samples) {
      if (s?.subcat?.id) samplesById.set(s.subcat.id, s);
    }
  }
  const errorCategories = new Set(
    (existingCache?.fetchErrors ?? []).map((e) => e?.category).filter(Boolean),
  );
  const fetchErrors = [];

  const buildCurrentBundle = () => ({
    generatedAt: new Date().toISOString(),
    league: activeLeague,
    hasSession,
    catalogs: { leagues, items, stats, staticData },
    samples: [...samplesById.values()],
    fetchErrors,
  });

  const persistProgress = () => {
    if (!saveCache) return;
    writeJsonAtomic(CACHE_PATH, buildCurrentBundle());
  };

  console.log(`\n[Phase 2] Fetching up to ${itemsPerCategory} real items across ${targetSubcats.length} subcategories...`);

  for (const sub of targetSubcats) {
    if (resumeMode && samplesById.has(sub.id) && !errorCategories.has(sub.id)) {
      const cached = samplesById.get(sub.id);
      console.log(`  - ${sub.label} (${sub.id})... SKIPPED (cached: ${cached.listings?.length ?? 0} item(s))`);
      continue;
    }

    process.stdout.write(`  - ${sub.label} (${sub.id})... `);
    try {
      const searchPayload = {
        query: {
          status: { option: 'any' },
          ...sub.query,
        },
        sort: { indexed: 'desc' },
      };
      const searchResp = await fetchJsonAdaptive(
        transport,
        limiter,
        `${baseUrl}/api/trade2/search/${encodeURIComponent(activeLeague)}`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(searchPayload),
          policy: 'trade-search-request-limit',
          label: `search:${sub.id}`,
        },
      );
      if (searchResp.status !== 200) {
        const msg = `Search HTTP ${searchResp.status}: ${searchResp.body.slice(0, 200)}`;
        console.log(`ERROR (${msg})`);
        fetchErrors.push({ severity: 1, stage: 'search', category: sub.id, message: msg });
        persistProgress();
        continue;
      }
      const searchJson = JSON.parse(searchResp.body);
      const ids = Array.isArray(searchJson.result) ? searchJson.result.slice(0, itemsPerCategory) : [];
      if (ids.length === 0) {
        console.log(`0 hits (total=${searchJson.total ?? 0})`);
        samplesById.set(sub.id, { subcat: sub, total: searchJson.total ?? 0, listings: [] });
        persistProgress();
        continue;
      }

      const fetchUrl = `${baseUrl}/api/trade2/fetch/${ids.join(',')}?query=${encodeURIComponent(searchJson.id)}&realm=poe2`;
      const fetchResp = await fetchJsonAdaptive(transport, limiter, fetchUrl, {
        headers,
        policy: 'trade-fetch-request-limit',
        label: `fetch:${sub.id}`,
      });
      if (fetchResp.status !== 200) {
        const msg = `Fetch HTTP ${fetchResp.status}: ${fetchResp.body.slice(0, 200)}`;
        console.log(`ERROR (${msg})`);
        fetchErrors.push({ severity: 1, stage: 'fetch', category: sub.id, message: msg });
        persistProgress();
        continue;
      }
      const fetchJson = JSON.parse(fetchResp.body);
      const listings = Array.isArray(fetchJson.result) ? fetchJson.result : [];
      console.log(`${listings.length} item(s) (total=${searchJson.total ?? 0})`);
      samplesById.set(sub.id, { subcat: sub, total: searchJson.total ?? 0, listings });
      // Atomic incremental save after every successful category
      persistProgress();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.log(`CRASH (${msg})`);
      fetchErrors.push({ severity: 1, stage: 'exception', category: sub.id, message: msg });
      persistProgress();
    }
  }

  return buildCurrentBundle();
}

async function runRoundTripChecks(bundle) {
  if (skipRoundtrip || fromCache) return [];
  const sessionCookie = loadLocalPoeSessId();
  const hasSession = Boolean(sessionCookie);
  const limiter = loadRateLimiter();
  const transport = new NodeHttpTransport();
  const headers = buildHeaders(sessionCookie);
  const baseUrl = DEFAULT_TRADE2_BASE_URL;
  const matcher = new StatMatcher(bundle.catalogs.stats);
  const errors = [];

  console.log('\n[Phase 2b] Running live Trade2 query round-trip checks...');
  const rtTargets = bundle.samples.filter((s) => s.subcat.roundtrip && s.listings.length > 0);
  for (const sample of rtTargets) {
    const rawItem = sample.listings[0]?.item;
    if (!rawItem) continue;
    try {
      const text = reconstructItemText(rawItem, sample.subcat.itemClass, true);
      const parsed = parsePoE2Item(text, matcher);
      const ranking = rankItemMods(parsed);
      const built = buildTradeQuery(parsed, ranking, {
        fuzzyPct: 0.1,
        tradeStats: bundle.catalogs.stats,
        tradeItems: bundle.catalogs.items,
        allowWeight2: hasSession,
      });
      if (!built.payload) continue;
      process.stdout.write(`  - round-trip ${sample.subcat.id}... `);
      const resp = await fetchJsonAdaptive(
        transport,
        limiter,
        `${baseUrl}/api/trade2/search/${encodeURIComponent(bundle.league)}`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(built.payload),
          policy: 'trade-search-request-limit',
          label: `roundtrip:${sample.subcat.id}`,
        },
      );
      if (resp.status !== 200) {
        const msg = `Round-trip HTTP ${resp.status}: ${resp.body.slice(0, 260)}`;
        console.log(`FAIL (${msg})`);
        errors.push({ severity: 1, stage: 'roundtrip', category: sample.subcat.id, message: msg });
      } else {
        const body = JSON.parse(resp.body);
        console.log(`OK (total=${body.total ?? 0})`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.log(`CRASH (${msg})`);
      errors.push({ severity: 1, stage: 'roundtrip-exception', category: sample.subcat.id, message: msg });
    }
  }
  return errors;
}

function analyzeAuditBundle(bundle, roundTripErrors) {
  const { items, stats, staticData } = bundle.catalogs;
  const matcher = new StatMatcher(stats);

  // Build lookup sets from official GGG catalogs
  const allBaseStatIds = new Set();
  const allFullStatIds = new Set();
  for (const cat of stats) {
    for (const entry of cat.entries ?? []) {
      allFullStatIds.add(entry.id);
      // Option stats are listed as `explicit.stat_123|1`: strip the `|optionId` suffix
      const noOption = entry.id.split('|')[0];
      allFullStatIds.add(noOption);
      const dot = noOption.indexOf('.');
      if (dot >= 0) allBaseStatIds.add(noOption.slice(dot + 1));
    }
  }

  // Phase 1a: Official bases/categories vs classifier
  const unrecognizedBases = [];
  for (const cat of items) {
    const normalizedCat = normalizeItemCategory(cat.label ?? cat.id);
    // Group labels (e.g. "Sanctum") are not item classes: also classify the real base types of the group.
    const sampleTypes = [...new Set((cat.entries ?? []).filter((e) => !e.flags?.unique).map((e) => e.type))].slice(0, 12);
    const recognizedByBase = sampleTypes.some((t) => {
      const c = normalizeItemCategory('', 'Magic', t);
      return c && c !== 'unknown';
    });
    if (!VALID_TRADE2_CATEGORIES.has(cat.id) && normalizedCat === 'unknown' && !recognizedByBase) {
      unrecognizedBases.push({ category: cat.id, label: cat.label, sample: cat.entries?.[0]?.type ?? '(none)', count: (cat.entries ?? []).length });
    }
  }

  // Phase 1b: Referenced statIds vs official GGG stats
  const missingStatIds = [];
  for (const statId of Object.keys(DEFAULT_META_WEIGHTS.statOverrides ?? {})) {
    if (!allBaseStatIds.has(statId) && !allFullStatIds.has(statId)) {
      missingStatIds.push({ source: 'DEFAULT_META_WEIGHTS.statOverrides', statId });
    }
  }
  for (const pseudoId of DEFAULT_API_PSEUDO_STAT_IDS) {
    if (!allFullStatIds.has(pseudoId)) {
      missingStatIds.push({ source: 'DEFAULT_API_PSEUDO_STAT_IDS', statId: pseudoId });
    }
  }
  for (const srcStatId of extractPseudoModsStatIdsFromSource()) {
    if (!allBaseStatIds.has(srcStatId)) {
      missingStatIds.push({ source: 'pseudo-mods.ts', statId: srcStatId });
    }
  }

  // Phase 1c: Missing Currency Exchange items vs static Currency catalog
  const ratesSnapshot = { ratesInExalted: { ...DEFAULT_FALLBACK_RATES_IN_EXALTED } };
  const catalogCandidates = collectExchangeCandidates(ratesSnapshot, staticData);
  const candidateIds = new Set(catalogCandidates.map((c) => c.id));
  const candidateNames = new Set(catalogCandidates.map((c) => c.name.toLowerCase()));
  const missingCurrencies = [];
  const staticCurrency = staticData.find((c) => c.id === 'Currency');
  for (const entry of staticCurrency?.entries ?? []) {
    if (!entry.id || entry.id === 'sep') continue;
    const normId = entry.id.trim().toLowerCase();
    if (!candidateIds.has(normId) && !candidateNames.has(entry.text.trim().toLowerCase())) {
      missingCurrencies.push({ id: entry.id, text: entry.text });
    }
  }

  // Phase 2: Analyze fetched items against real GGG payload ground truth
  // (`explicitMods[].mods[].tier` P*/S*, `hash` / `extended.hashes` stat ids).
  const tradeErrors = [...(bundle.fetchErrors ?? []), ...roundTripErrors];
  const psDivergences = [];
  const categoryMismatches = [];
  const statMismatches = [];
  const droppedLines = new Map(); // `${line}` -> { count, examples }
  const unparsedModsMap = new Map(); // line -> { count, sections: Set, examples: Set }
  const perCategory = new Map(); // subcat id -> counters
  let totalItemsAnalyzed = 0;
  let nonUniqueItems = 0;
  let totalModsSeen = 0;
  let totalModsMatched = 0;
  let plainModsSeen = 0;
  let plainModsMatched = 0;
  let psComparisons = 0;
  let emptyComparisons = 0;
  let expectedLinesTotal = 0;

  for (const sample of bundle.samples) {
    const sub = sample.subcat;
    if (categoryFilter && !sub.id.toLowerCase().includes(categoryFilter) && !sub.label.toLowerCase().includes(categoryFilter)) {
      continue;
    }
    const cat = perCategory.get(sub.id) ?? { items: 0, parsed: 0, mods: 0, matched: 0, psCompared: 0, psDiverged: 0 };
    perCategory.set(sub.id, cat);

    for (const listing of sample.listings ?? []) {
      const rawItem = listing?.item;
      if (!rawItem) continue;
      totalItemsAnalyzed++;
      cat.items++;
      const text = reconstructItemText(rawItem, sub.itemClass, true);
      const plainText = reconstructItemText(rawItem, sub.itemClass, false);
      const itemLabel = `${sub.id}:${rawItem.name || rawItem.typeLine}`;

      let parsed;
      try {
        parsed = parsePoE2Item(text, matcher);
        const ranking = rankItemMods(parsed);
        buildTradeQuery(parsed, ranking, {
          fuzzyPct: 0,
          tradeStats: stats,
          tradeItems: items,
        });
      } catch (err) {
        tradeErrors.push({
          severity: 1,
          stage: 'pipeline-crash',
          category: sub.id,
          message: `${itemLabel} -> ${err instanceof Error ? err.message : String(err)}`,
        });
        continue;
      }
      cat.parsed++;
      if (rawItem.rarity !== 'Unique') nonUniqueItems++;

      if (sub.expectedCategory && parsed.category !== sub.expectedCategory) {
        categoryMismatches.push({
          subcat: sub.id,
          item: itemLabel,
          expected: sub.expectedCategory,
          actual: parsed.category,
          typeLine: rawItem.typeLine,
        });
      }

      // Plain Ctrl+C recognition rate (no decorators)
      try {
        const plainParsed = parsePoE2Item(plainText, matcher);
        for (const mod of plainParsed.mods) {
          if (mod.unrevealed || mod.hidden) continue;
          plainModsSeen++;
          if (mod.statMatch) plainModsMatched++;
        }
      } catch {
        // counted by the advanced path above
      }

      const expectedBaseIds = extractExpectedBaseStatIds(rawItem);
      const parsedMods = parsed.mods.filter((m) => !m.unrevealed && !m.hidden);
      for (const mod of parsedMods) {
        totalModsSeen++;
        cat.mods++;
        if (mod.statMatch) {
          totalModsMatched++;
          cat.matched++;
          const base = mod.statMatch.baseStatId ?? String(mod.statMatch.statId).replace(/^[a-z]+\./i, '');
          if (expectedBaseIds.size > 0 && !expectedBaseIds.has(base)) {
            statMismatches.push({
              item: itemLabel,
              line: mod.rawText.trim(),
              got: mod.statMatch.statId,
              expected: [...expectedBaseIds].join(', '),
            });
          }
        } else {
          const key = mod.rawText.trim();
          let bucket = unparsedModsMap.get(key);
          if (!bucket) {
            bucket = { count: 0, sections: new Set(), examples: new Set() };
            unparsedModsMap.set(key, bucket);
          }
          bucket.count++;
          bucket.sections.add(mod.section);
          if (bucket.examples.size < 3) bucket.examples.add(itemLabel);
        }
      }

      // Lines GGG reports as mods that the parser never turned into a ParsedMod
      const parsedNorm = parsedMods.map((m) => normalizeLineForCompare(m.rawText));
      for (const e of collectModEntries(rawItem)) {
        if (e.domain === 'rune') continue;
        for (const part of stripMarkup(e.description).split('\n')) {
          const norm = normalizeLineForCompare(part);
          if (!norm) continue;
          expectedLinesTotal++;
          if (!parsedNorm.some((p) => p.includes(norm) || norm.includes(p))) {
            const key = `[${e.domain}] ${part.trim()}`;
            const b = droppedLines.get(key) ?? { count: 0, examples: new Set() };
            b.count++;
            if (b.examples.size < 3) b.examples.add(itemLabel);
            droppedLines.set(key, b);
          }
        }
      }

      const gggCounts = extractGggGroundTruthCounts(rawItem);
      if (gggCounts && rawItem.rarity !== 'Unique') {
        const ac = parsed.affixCounts;
        psComparisons++;
        cat.psCompared++;
        const expectedEmptyP = Math.max(0, ac.maxPrefixes - gggCounts.prefixes);
        const expectedEmptyS = Math.max(0, ac.maxSuffixes - gggCounts.suffixes);
        const problems = [];
        if (ac.prefixes !== gggCounts.prefixes || ac.suffixes !== gggCounts.suffixes) {
          problems.push('P/S');
        }
        if (!ac.estimated) {
          emptyComparisons++;
          if (ac.emptyPrefixes !== expectedEmptyP || ac.emptySuffixes !== expectedEmptyS) {
            problems.push('empty');
          }
        }
        if (problems.length > 0) {
          cat.psDiverged++;
          psDivergences.push({
            subcat: sub.id,
            item: itemLabel,
            kind: problems.join('+'),
            ggg: `P${gggCounts.prefixes}/S${gggCounts.suffixes} (empty P${expectedEmptyP}/S${expectedEmptyS})`,
            parsed: `P${ac.prefixes}/S${ac.suffixes} (empty P${ac.emptyPrefixes}/S${ac.emptySuffixes}, max P${ac.maxPrefixes}/S${ac.maxSuffixes}${ac.estimated ? ', estimated' : ''})`,
          });
        }
      }
    }
  }

  // Anti false-green guards: never report a silent empty comparison
  const guardFailures = [];
  if (totalItemsAnalyzed > 0 && totalModsSeen === 0) {
    guardFailures.push(
      `${totalItemsAnalyzed} item(s) analyzed but 0 mods were parsed (reconstruction/parser is running empty).`,
    );
  }
  if (nonUniqueItems > 0 && psComparisons === 0) {
    guardFailures.push(
      `${nonUniqueItems} non-unique item(s) analyzed but 0 Prefix/Suffix comparisons were performed (tier metadata missing or unreadable).`,
    );
  }

  const dropped = [...droppedLines.entries()]
    .map(([line, info]) => ({ line, count: info.count, examples: [...info.examples] }))
    .sort((a, b) => b.count - a.count || a.line.localeCompare(b.line));

  const unparsedMods = [...unparsedModsMap.entries()]
    .map(([line, info]) => ({
      line,
      count: info.count,
      sections: [...info.sections],
      examples: [...info.examples],
    }))
    .sort((a, b) => b.count - a.count || a.line.localeCompare(b.line));

  const modMatchRate = totalModsSeen > 0 ? ((totalModsMatched / totalModsSeen) * 100).toFixed(1) : 'n/a';
  const plainModMatchRate = plainModsSeen > 0 ? ((plainModsMatched / plainModsSeen) * 100).toFixed(1) : 'n/a';

  // Generate Markdown report
  const md = [
    `# PoE2 Trade2 Live Audit Report`,
    ``,
    `- **Generated**: ${bundle.generatedAt}`,
    `- **League**: ${bundle.league}`,
    `- **Mode**: ${fromCache ? 'Offline replay (`--from-cache`)' : 'Live'}`,
    `- **Items analyzed**: ${totalItemsAnalyzed}`,
    `- **Mod match rate (Ctrl+Alt+C)**: ${modMatchRate}% (${totalModsMatched}/${totalModsSeen})`,
    `- **Mod match rate (plain Ctrl+C)**: ${plainModMatchRate}% (${plainModsMatched}/${plainModsSeen})`,
    `- **P/S comparisons performed**: ${psComparisons} (${emptyComparisons} with empty-slot check)`,
    `- **GGG mod lines not turned into parsed mods**: ${dropped.reduce((n, d) => n + d.count, 0)}/${expectedLinesTotal}`,
    guardFailures.length > 0 ? `- **AUDIT FAILED (anti false-green guard)**: ${guardFailures.join(' ')}` : '',
    ``,
    `### Items parsed per category`,
    ``,
    `| Category | Fetched | Parsed | Mods | Matched | P/S compared | P/S diverged |`,
    `| --- | ---: | ---: | ---: | ---: | ---: | ---: |`,
    ...[...perCategory.entries()].map(
      ([id, c]) => `| \`${id}\` | ${c.items} | ${c.parsed} | ${c.mods} | ${c.matched} | ${c.psCompared} | ${c.psDiverged} |`,
    ),
    ``,
    `## 1. Trade2 Errors / Pipeline Crashes (${tradeErrors.length})`,
    tradeErrors.length === 0
      ? '_None._'
      : tradeErrors.map((e) => `- **[${e.stage}]** \`${e.category}\`: ${e.message}`).join('\n'),
    ``,
    `## 2. Prefix / Suffix / Empty Divergences vs GGG (${psDivergences.length})`,
    psDivergences.length === 0
      ? '_None._'
      : psDivergences.map((d) => `- [${d.kind}] \`${d.item}\`: GGG **${d.ggg}** vs parsed **${d.parsed}**`).join('\n'),
    ``,
    `## 3. Unrecognized Bases / Category Mismatches (${unrecognizedBases.length + categoryMismatches.length})`,
    unrecognizedBases.length === 0 && categoryMismatches.length === 0
      ? '_None._'
      : [
          ...unrecognizedBases.map((b) => `- **Catalog** \`${b.category}\` (${b.label}, ${b.count} entries, e.g. \`${b.sample}\`)`),
          ...categoryMismatches.map((c) => `- **Item** \`${c.item}\` (\`${c.typeLine}\`): expected \`${c.expected}\`, got \`${c.actual}\``),
        ].join('\n'),
    ``,
    `## 4. Missing / Changed Stat IDs & Currencies (${missingStatIds.length + missingCurrencies.length})`,
    missingStatIds.length === 0 && missingCurrencies.length === 0
      ? '_None._'
      : [
          ...missingStatIds.map((s) => `- **Stat** \`${s.statId}\` referenced in \`${s.source}\``),
          ...missingCurrencies.map((c) => `- **Currency** \`${c.text}\` (\`${c.id}\`) missing from Live Offers catalog`),
        ].join('\n'),
    ``,
    `## 5. Unparsed / Unmapped Mods (${unparsedMods.length} unique)`,
    unparsedMods.length === 0
      ? '_None._'
      : unparsedMods
          .slice(0, 120)
          .map((u) => `- (${u.count}x) [${u.sections.join(',')}] \`${u.line}\` — e.g. ${u.examples.join(', ')}`)
          .join('\n'),
    ``,
    `### 5b. GGG mod lines dropped by the parser (${dropped.length} unique)`,
    dropped.length === 0
      ? '_None._'
      : dropped.slice(0, 80).map((d) => `- (${d.count}x) \`${d.line}\` — e.g. ${d.examples.join(', ')}`).join('\n'),
    ``,
    `### 5c. Mapped to a different stat than GGG hash (${statMismatches.length})`,
    statMismatches.length === 0
      ? '_None._'
      : statMismatches
          .slice(0, 80)
          .map((m) => `- \`${m.item}\`: \`${m.line}\` -> \`${m.got}\` (GGG: ${m.expected})`)
          .join('\n'),
    ``,
  ].join('\n');

  mkdirSync(REPORT_DIR, { recursive: true });
  writeFileSync(REPORT_PATH, md, 'utf8');

  console.log('\n=== AUDIT SUMMARY ===');
  console.log(`Items analyzed       : ${totalItemsAnalyzed}`);
  console.log(`Mod match rate       : ${modMatchRate}% (${totalModsMatched}/${totalModsSeen})`);
  console.log(`[1] Errors/Crashes   : ${tradeErrors.length}`);
  console.log(`[2] P/S Divergences  : ${psDivergences.length}`);
  console.log(`[3] Bases/Categories : ${unrecognizedBases.length} catalog, ${categoryMismatches.length} item mismatches`);
  console.log(`[4] Stat/Curr refs   : ${missingStatIds.length} missing stats, ${missingCurrencies.length} missing currencies`);
  console.log(`[5] Unparsed mods    : ${unparsedMods.length} unique lines (+${dropped.length} dropped lines, ${statMismatches.length} stat mismatches)`);
  console.log(`P/S comparisons      : ${psComparisons} (${emptyComparisons} with empty check)`);
  console.log(`\nReport written to    : ${REPORT_PATH}`);
  if (guardFailures.length > 0) {
    throw new Error(`Audit failed (anti false-green guard): ${guardFailures.join(' ')}`);
  }
}

async function main() {
  const start = Date.now();
  let bundle;
  if (fromCache) {
    if (!existsSync(CACHE_PATH)) {
      console.error(`Cache file not found: ${CACHE_PATH}`);
      console.error('Run `npm run test:trade-audit` once online to populate it.');
      process.exit(1);
    }
    bundle = JSON.parse(readFileSync(CACHE_PATH, 'utf8'));
    console.log(`Loaded offline audit cache from ${CACHE_PATH}`);
  } else {
    bundle = await fetchLiveData();
    if (saveCache) {
      writeJsonAtomic(CACHE_PATH, bundle);
      console.log(`Saved live audit cache to ${CACHE_PATH}`);
    }
  }

  const roundTripErrors = await runRoundTripChecks(bundle);
  analyzeAuditBundle(bundle, roundTripErrors);
  console.log(`Completed in ${((Date.now() - start) / 1000).toFixed(2)}s.`);
}

main().catch((err) => {
  console.error('Fatal trade-audit error:', err);
  process.exit(1);
});
