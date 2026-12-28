import { parsePoE2Item, type ItemRarity } from '../parser/item-parser.js';
import type { StatMatcher } from '../parser/stat-matcher.js';
import type { StashItemEntry, StashListedPrice } from './types.js';

export interface RawTrade2ModTier {
  name?: unknown;
  tier?: unknown;
  level?: unknown;
  magnitudes?: unknown;
}

export interface RawTrade2FetchEntry {
  id?: unknown;
  listing?: Record<string, unknown> | null;
  item?: Record<string, unknown> | null;
}

interface NormalizedModEntry {
  domain: string;
  description: string;
  hash: string | null;
  tiers: Array<{
    name?: string;
    tier: string;
    level?: number;
    hasVariableMagnitude: boolean;
  }>;
}

const MOD_SECTION_DOMAINS = new Set([
  'explicit',
  'fractured',
  'desecrated',
  'crafted',
  'sanctum',
]);

const DOMAIN_SUFFIX: Record<string, string> = {
  enchant: ' (enchant)',
  implicit: ' (implicit)',
  rune: ' (rune)',
  fractured: ' (fractured)',
  desecrated: ' (desecrated)',
  crafted: ' (crafted)',
};

const SINGULAR_TO_ITEM_CLASS: Record<string, string> = {
  bow: 'Bows',
  crossbow: 'Crossbows',
  wand: 'Wands',
  staff: 'Staves',
  quarterstaff: 'Quarterstaves',
  sceptre: 'Sceptres',
  spear: 'Spears',
  flail: 'Flails',
  dagger: 'Daggers',
  claw: 'Claws',
  'one hand sword': 'One Hand Swords',
  'two hand sword': 'Two Hand Swords',
  'one hand axe': 'One Hand Axes',
  'two hand axe': 'Two Hand Axes',
  'one hand mace': 'One Hand Maces',
  'two hand mace': 'Two Hand Maces',
  talisman: 'Talismans',
  'body armour': 'Body Armours',
  helmet: 'Helmets',
  gloves: 'Gloves',
  boots: 'Boots',
  shield: 'Shields',
  buckler: 'Bucklers',
  focus: 'Foci',
  quiver: 'Quivers',
  amulet: 'Amulets',
  ring: 'Rings',
  belt: 'Belts',
  jewel: 'Jewels',
  relic: 'Relics',
  charm: 'Charms',
  waystone: 'Waystones',
};

const SORTED_CLASS_KEYS = Object.keys(SINGULAR_TO_ITEM_CLASS).sort(
  (a, b) => b.length - a.length,
);

/**
 * Strip GGG glossary markup (`[Link|Label]` -> `Label`, `[Label]` -> `Label`).
 */
export function stripTrade2Markup(text: string): string {
  return text
    .replace(/\[([^\]|]+)\|([^\]]*)\]/g, '$2')
    .replace(/\[([^\]|]+)\]/g, '$1');
}

export function rarityFromFrameType(frameType: unknown): ItemRarity {
  switch (frameType) {
    case 0:
      return 'Normal';
    case 1:
      return 'Magic';
    case 2:
      return 'Rare';
    case 3:
      return 'Unique';
    case 4:
      return 'Gem';
    case 5:
      return 'Currency';
    case 6:
      return 'Quest';
    default:
      return 'Rare';
  }
}

function formatTrade2PropertyLine(rawProp: unknown): string | null {
  if (!rawProp || typeof rawProp !== 'object') {
    return null;
  }
  const prop = rawProp as Record<string, unknown>;
  if (typeof prop['name'] !== 'string' || prop['name'].length === 0) {
    return null;
  }
  const name = stripTrade2Markup(prop['name']);
  const values = Array.isArray(prop['values']) ? prop['values'] : [];
  const cleanVals: string[] = [];
  for (const v of values) {
    const rawVal = Array.isArray(v) ? v[0] : v;
    if (typeof rawVal === 'string' || typeof rawVal === 'number') {
      const cleaned = stripTrade2Markup(String(rawVal));
      if (cleaned.length > 0) {
        cleanVals.push(cleaned);
      }
    }
  }
  if (cleanVals.length === 0) {
    return null;
  }
  if (name.includes('{0}')) {
    let text = name;
    for (let idx = 0; idx < cleanVals.length; idx++) {
      text = text.replace(`{${idx}}`, cleanVals[idx]!);
    }
    return text;
  }
  return `${name}: ${cleanVals.join(', ')}`;
}

function checkMagnitudesVariable(rawMagnitudes: unknown): boolean {
  if (!Array.isArray(rawMagnitudes)) {
    return false;
  }
  for (const mag of rawMagnitudes) {
    if (!mag || typeof mag !== 'object') {
      continue;
    }
    const m = mag as Record<string, unknown>;
    const min = Number(m['min']);
    const max = Number(m['max']);
    if (Number.isFinite(min) && Number.isFinite(max) && min !== max) {
      return true;
    }
  }
  return false;
}

function extractExtendedModMeta(
  rawItem: Record<string, unknown>,
): Map<string, Array<{ name?: string; tier?: string; level?: number; hasVariableMagnitude: boolean }>> {
  const byHash = new Map<
    string,
    Array<{ name?: string; tier?: string; level?: number; hasVariableMagnitude: boolean }>
  >();
  const extended = rawItem['extended'];
  if (!extended || typeof extended !== 'object') {
    return byHash;
  }
  const extMods = (extended as Record<string, unknown>)['mods'];
  if (!extMods || typeof extMods !== 'object' || Array.isArray(extMods)) {
    return byHash;
  }
  for (const list of Object.values(extMods as Record<string, unknown>)) {
    if (!Array.isArray(list)) {
      continue;
    }
    for (const entry of list) {
      if (!entry || typeof entry !== 'object') {
        continue;
      }
      const obj = entry as Record<string, unknown>;
      const name = typeof obj['name'] === 'string' && obj['name'].trim() ? obj['name'].trim() : undefined;
      const tier = typeof obj['tier'] === 'string' && obj['tier'].trim() ? obj['tier'].trim() : undefined;
      const level = typeof obj['level'] === 'number' && Number.isFinite(obj['level']) ? obj['level'] : undefined;
      const hasVariableMagnitude = checkMagnitudesVariable(obj['magnitudes']);
      const mags = Array.isArray(obj['magnitudes']) ? obj['magnitudes'] : [];
      for (const mag of mags) {
        if (!mag || typeof mag !== 'object') {
          continue;
        }
        const hash = (mag as Record<string, unknown>)['hash'];
        if (typeof hash !== 'string' || !hash) {
          continue;
        }
        const arr = byHash.get(hash) ?? [];
        const meta: { name?: string; tier?: string; level?: number; hasVariableMagnitude: boolean } = {
          hasVariableMagnitude,
        };
        if (name !== undefined) meta.name = name;
        if (tier !== undefined) meta.tier = tier;
        if (level !== undefined) meta.level = level;
        arr.push(meta);
        byHash.set(hash, arr);
      }
    }
  }
  return byHash;
}

function collectModEntries(rawItem: Record<string, unknown>): {
  entries: NormalizedModEntry[];
  hasVariableRolls: boolean;
} {
  const entries: NormalizedModEntry[] = [];
  let hasVariableRolls = false;
  const extendedMetaByHash = extractExtendedModMeta(rawItem);

  const pushArray = (rawList: unknown, fallbackDomain: string) => {
    if (!Array.isArray(rawList)) {
      return;
    }
    for (const m of rawList) {
      if (typeof m === 'string') {
        entries.push({ domain: fallbackDomain, description: m, hash: null, tiers: [] });
        continue;
      }
      if (!m || typeof m !== 'object') {
        continue;
      }
      const modObj = m as Record<string, unknown>;
      if (typeof modObj['description'] !== 'string') {
        continue;
      }
      const domain =
        typeof modObj['domain'] === 'string' && modObj['domain'].length > 0
          ? modObj['domain']
          : fallbackDomain;
      const hash = typeof modObj['hash'] === 'string' ? modObj['hash'] : null;
      const tiers: NormalizedModEntry['tiers'] = [];

      if (Array.isArray(modObj['mods'])) {
        for (const rawTier of modObj['mods']) {
          if (!rawTier || typeof rawTier !== 'object') {
            continue;
          }
          const t = rawTier as RawTrade2ModTier;
          const variable = checkMagnitudesVariable(t.magnitudes);
          if (variable) {
            hasVariableRolls = true;
          }
          if (typeof t.tier === 'string' && t.tier.trim().length > 0) {
            const meta: NormalizedModEntry['tiers'][number] = {
              tier: t.tier.trim(),
              hasVariableMagnitude: variable,
            };
            if (typeof t.name === 'string' && t.name.trim().length > 0) {
              meta.name = t.name.trim();
            }
            if (typeof t.level === 'number' && Number.isFinite(t.level)) {
              meta.level = t.level;
            }
            tiers.push(meta);
          }
        }
      }

      if (tiers.length === 0 && hash) {
        // Fallback to extended.mods metadata using either full hash or stripped `explicit.stat_*`
        const strippedHash = hash.replace(/^stat\./, '');
        const extMatches =
          extendedMetaByHash.get(hash) ?? extendedMetaByHash.get(strippedHash);
        if (extMatches) {
          for (const em of extMatches) {
            if (em.hasVariableMagnitude) {
              hasVariableRolls = true;
            }
            if (em.tier) {
              const meta: NormalizedModEntry['tiers'][number] = {
                tier: em.tier,
                hasVariableMagnitude: em.hasVariableMagnitude,
              };
              if (em.name !== undefined) meta.name = em.name;
              if (em.level !== undefined) meta.level = em.level;
              tiers.push(meta);
            }
          }
        }
      }

      entries.push({
        domain,
        description: modObj['description'],
        hash,
        tiers,
      });
    }
  };

  pushArray(rawItem['enchantMods'], 'enchant');
  pushArray(rawItem['implicitMods'], 'implicit');
  pushArray(rawItem['runeMods'], 'rune');
  pushArray(rawItem['explicitMods'], 'explicit');
  pushArray(rawItem['fracturedMods'], 'fractured');
  pushArray(rawItem['desecratedMods'], 'desecrated');
  pushArray(rawItem['craftedMods'], 'crafted');

  if (!hasVariableRolls) {
    for (const metaList of extendedMetaByHash.values()) {
      if (metaList.some((m) => m.hasVariableMagnitude)) {
        hasVariableRolls = true;
        break;
      }
    }
  }

  return { entries, hasVariableRolls };
}

function guessItemClass(rawItem: Record<string, unknown>): string {
  const base = String(rawItem['baseType'] ?? rawItem['typeLine'] ?? '').toLowerCase();
  if (base.includes('waystone')) return 'Waystones';
  if (base.includes('barya')) return 'Trial Coins';
  if (base.includes('ultimatum')) return 'Inscribed Ultimatum';
  if (base.includes('logbook')) return 'Expedition Logbooks';
  if (base.includes('breachstone')) return 'Breachstones';
  if (base.includes('simulacrum') || base.includes('audience with the king') || base.includes('crisis fragment')) {
    return 'Map Fragments';
  }
  if (base.includes('relic')) return 'Relics';
  if (base.includes('tablet')) return 'Precursor Tablets';
  if (base.includes('charm')) return 'Charms';
  if (base.includes('life flask')) return 'Life Flasks';
  if (base.includes('mana flask')) return 'Mana Flasks';
  if (base.includes('omen')) return 'Omen';
  if (base.includes('essence')) return 'Stackable Currency';
  if (base.includes('rune') || base.includes('soul core') || base.includes('idol')) {
    return 'Socketable';
  }
  const frameType = rawItem['frameType'];
  if (frameType === 5) {
    return 'Stackable Currency';
  }
  if (frameType === 4) {
    return 'Skill Gems';
  }
  if (base.includes('ring')) return 'Rings';
  if (base.includes('amulet')) return 'Amulets';
  if (base.includes('belt')) return 'Belts';
  if (base.includes('quiver')) return 'Quivers';
  if (
    base.includes('emerald') ||
    base.includes('ruby') ||
    base.includes('sapphire') ||
    base.includes('diamond')
  ) {
    return 'Jewels';
  }
  return '';
}

function matchClassLabel(label: string): string {
  const clean = stripTrade2Markup(label).toLowerCase().trim();
  const exact = SINGULAR_TO_ITEM_CLASS[clean];
  if (exact) {
    return exact;
  }
  for (const key of SORTED_CLASS_KEYS) {
    if (clean.endsWith(key) || clean.includes(key)) {
      return SINGULAR_TO_ITEM_CLASS[key]!;
    }
  }
  return '';
}

/**
 * Reconstruct PoE2 clipboard text (`Ctrl+Alt+C` style when tier metadata is available)
 * from a real Trade2 `/api/trade2/fetch` `item` JSON object.
 * Direct pure-TypeScript port of the validated `trade-audit.mjs` reconstructor.
 */
export function reconstructTrade2ItemText(
  rawItem: Record<string, unknown>,
  options: { itemClassHint?: string; advanced?: boolean } = {},
): { text: string; hasVariableRolls: boolean } {
  const advanced = options.advanced ?? true;
  const lines: string[] = [];
  const props = Array.isArray(rawItem['properties']) ? rawItem['properties'] : [];
  const classLabelProp = props.find(
    (p) =>
      p &&
      typeof p === 'object' &&
      Array.isArray((p as Record<string, unknown>)['values']) &&
      ((p as Record<string, unknown>)['values'] as unknown[]).length === 0 &&
      (p as Record<string, unknown>)['type'] === 109 &&
      typeof (p as Record<string, unknown>)['name'] === 'string',
  ) as Record<string, unknown> | undefined;

  const classLabel =
    classLabelProp && typeof classLabelProp['name'] === 'string'
      ? classLabelProp['name']
      : undefined;

  const rawItemClass =
    typeof rawItem['itemClass'] === 'string' && rawItem['itemClass'].trim().length > 0
      ? rawItem['itemClass'].trim()
      : '';

  const itemClass =
    rawItemClass ||
    options.itemClassHint ||
    (classLabel ? matchClassLabel(classLabel) : '') ||
    guessItemClass(rawItem);

  if (itemClass) {
    lines.push(`Item Class: ${itemClass}`);
  }
  lines.push(`Rarity: ${rarityFromFrameType(rawItem['frameType'])}`);
  if (typeof rawItem['name'] === 'string' && rawItem['name'].trim().length > 0) {
    lines.push(stripTrade2Markup(rawItem['name']));
  }
  const typeLineRaw =
    typeof rawItem['typeLine'] === 'string' && rawItem['typeLine'].trim().length > 0
      ? rawItem['typeLine']
      : typeof rawItem['baseType'] === 'string' && rawItem['baseType'].trim().length > 0
        ? rawItem['baseType']
        : 'Unknown Item';
  lines.push(stripTrade2Markup(typeLineRaw));

  const propLines: string[] = [];
  for (const prop of props) {
    const line = formatTrade2PropertyLine(prop);
    if (line) {
      propLines.push(line);
    }
  }
  if (Array.isArray(rawItem['utilityMods'])) {
    for (const u of rawItem['utilityMods']) {
      if (typeof u === 'string' && u.trim().length > 0) {
        propLines.push(stripTrade2Markup(u));
      }
    }
  }
  if (
    typeof rawItem['stackSize'] === 'number' &&
    Number.isFinite(rawItem['stackSize']) &&
    rawItem['stackSize'] > 0 &&
    !propLines.some((l) => /^stack size:/i.test(l))
  ) {
    const maxStack =
      typeof rawItem['maxStackSize'] === 'number' &&
      Number.isFinite(rawItem['maxStackSize']) &&
      rawItem['maxStackSize'] > 0
        ? Math.floor(rawItem['maxStackSize'])
        : Math.floor(rawItem['stackSize']);
    propLines.push(`Stack Size: ${Math.floor(rawItem['stackSize'])}/${maxStack}`);
  }

  if (propLines.length > 0) {
    lines.push('--------');
    lines.push(...propLines);
  }

  if (Array.isArray(rawItem['requirements']) && rawItem['requirements'].length > 0) {
    const reqParts: string[] = [];
    for (const r of rawItem['requirements']) {
      if (!r || typeof r !== 'object') continue;
      const reqObj = r as Record<string, unknown>;
      const values = Array.isArray(reqObj['values']) ? reqObj['values'] : [];
      const firstTuple = Array.isArray(values[0]) ? values[0] : null;
      const val = firstTuple?.[0];
      if (val === undefined || val === null || val === '') continue;
      const reqName = stripTrade2Markup(String(reqObj['name'] ?? ''));
      reqParts.push(reqName === 'Level' ? `Level ${val}` : `${val} ${reqName}`);
    }
    if (reqParts.length > 0) {
      lines.push('--------');
      lines.push(`Requires: ${reqParts.join(', ')}`);
    }
  }

  if (typeof rawItem['ilvl'] === 'number' && Number.isFinite(rawItem['ilvl']) && rawItem['ilvl'] > 0) {
    lines.push('--------');
    lines.push(`Item Level: ${rawItem['ilvl']}`);
  }

  const { entries, hasVariableRolls } = collectModEntries(rawItem);
  const emitGroup = (domainList: string[], headerLabel: string | null) => {
    const group = entries.filter((e) => domainList.includes(e.domain));
    if (group.length === 0) {
      return;
    }
    lines.push('--------');
    if (headerLabel) {
      lines.push(`{ ${headerLabel} }`);
    }
    const emittedHeaders = new Set<string>();
    for (const e of group) {
      const suffix = DOMAIN_SUFFIX[e.domain] ?? '';
      if (advanced && MOD_SECTION_DOMAINS.has(e.domain) && e.tiers.length > 0) {
        for (const t of e.tiers) {
          const headerKey = `${t.name ?? ''}|${t.level ?? ''}|${t.tier}`;
          if (emittedHeaders.has(headerKey)) {
            continue;
          }
          emittedHeaders.add(headerKey);
          const kind = t.tier.startsWith('P') ? 'Prefix Modifier' : 'Suffix Modifier';
          const tierNum = t.tier.replace(/^[PS]/i, '');
          const tierPart = /^\d+$/.test(tierNum) ? ` (Tier: ${tierNum})` : '';
          const namePart = t.name ? ` "${t.name}"` : '';
          lines.push(`{ ${kind}${namePart}${tierPart} }`);
        }
      }
      for (const part of stripTrade2Markup(e.description).split('\n')) {
        lines.push(`${part}${suffix}`);
      }
    }
  };

  emitGroup(['enchant'], 'Enchant Modifier');
  emitGroup(['implicit'], 'Implicit Modifier');
  emitGroup(['rune'], null);
  emitGroup(['explicit', 'fractured', 'desecrated', 'crafted', 'sanctum'], null);

  const states: string[] = [];
  if (rawItem['corrupted'] === true) states.push('Corrupted');
  if (rawItem['mirrored'] === true) states.push('Mirrored');
  if (rawItem['sanctified'] === true) states.push('Sanctified');
  if (rawItem['identified'] === false) states.push('Unidentified');
  if (states.length > 0) {
    lines.push('--------');
    lines.push(...states);
  }

  return { text: lines.join('\n'), hasVariableRolls };
}

/**
 * Extract expected base stat IDs (`stat_123`) from Trade2 `extended.hashes` and mod `hash` fields.
 */
export function extractTrade2ExpectedBaseStatIds(rawItem: Record<string, unknown>): Set<string> {
  const ids = new Set<string>();
  const addId = (full: unknown) => {
    const m = /stat_[A-Za-z0-9_]+$/.exec(String(full ?? ''));
    if (m) {
      ids.add(m[0]);
    }
  };
  const extended = rawItem['extended'];
  if (extended && typeof extended === 'object') {
    const hashes = (extended as Record<string, unknown>)['hashes'];
    if (hashes && typeof hashes === 'object' && !Array.isArray(hashes)) {
      for (const list of Object.values(hashes as Record<string, unknown>)) {
        if (!Array.isArray(list)) continue;
        for (const entry of list) {
          addId(Array.isArray(entry) ? entry[0] : entry);
        }
      }
    }
  }
  const { entries } = collectModEntries(rawItem);
  for (const e of entries) {
    if (e.hash) {
      addId(e.hash);
    }
  }
  return ids;
}

function parseListedPrice(rawListing: Record<string, unknown> | null | undefined): StashListedPrice | undefined {
  const rawPrice = rawListing?.['price'];
  if (!rawPrice || typeof rawPrice !== 'object') {
    return undefined;
  }
  const p = rawPrice as Record<string, unknown>;
  const amount = p['amount'];
  const currency = p['currency'];
  if (
    typeof amount !== 'number' ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    typeof currency !== 'string' ||
    currency.trim().length === 0
  ) {
    return undefined;
  }
  return {
    type: typeof p['type'] === 'string' && p['type'].trim() ? p['type'].trim() : '~b/o',
    amount,
    currency: currency.trim(),
  };
}

function toPositiveInt(raw: unknown, fallback: number, min = 1): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const rounded = Math.floor(raw);
    return rounded >= min ? rounded : fallback;
  }
  return fallback;
}

/**
 * Pure conversion from a `/api/trade2/fetch` result (`{ id, listing, item }`)
 * into a `StashItemEntry` carrying the reconstructed `ParsedItem`.
 */
export function convertTrade2FetchToStashEntry(
  rawResult: RawTrade2FetchEntry,
  matcher: StatMatcher,
  options: { itemClassHint?: string; advanced?: boolean } = {},
): StashItemEntry | null {
  const rawItem = rawResult?.item;
  if (!rawItem || typeof rawItem !== 'object') {
    return null;
  }
  const rawListing =
    rawResult.listing && typeof rawResult.listing === 'object'
      ? rawResult.listing
      : undefined;

  const itemIdRaw =
    typeof rawItem['id'] === 'string' && rawItem['id'].trim().length > 0
      ? rawItem['id'].trim()
      : typeof rawResult.id === 'string' && rawResult.id.trim().length > 0
        ? rawResult.id.trim()
        : '';
  if (!itemIdRaw) {
    return null;
  }

  const rawStash =
    rawListing?.['stash'] && typeof rawListing['stash'] === 'object'
      ? (rawListing['stash'] as Record<string, unknown>)
      : undefined;

  const stashName =
    typeof rawStash?.['name'] === 'string' ? rawStash['name'].trim() : '';
  const x = toPositiveInt(rawStash?.['x'], 0, 0);
  const y = toPositiveInt(rawStash?.['y'], 0, 0);
  const w = toPositiveInt(rawItem['w'], 1, 1);
  const h = toPositiveInt(rawItem['h'], 1, 1);

  const { text, hasVariableRolls } = reconstructTrade2ItemText(rawItem, options);
  const parsedItem = parsePoE2Item(text, matcher);

  const stackFromJson =
    typeof rawItem['stackSize'] === 'number' &&
    Number.isFinite(rawItem['stackSize']) &&
    rawItem['stackSize'] > 0
      ? Math.floor(rawItem['stackSize'])
      : undefined;
  const stackSize = stackFromJson ?? parsedItem.stackSize?.current ?? 1;

  const cleanName =
    typeof rawItem['name'] === 'string' && rawItem['name'].trim().length > 0
      ? stripTrade2Markup(rawItem['name']).trim()
      : parsedItem.name;

  const typeLine =
    typeof rawItem['typeLine'] === 'string' && rawItem['typeLine'].trim().length > 0
      ? stripTrade2Markup(rawItem['typeLine']).trim()
      : parsedItem.typeLine;

  const indexedAt =
    typeof rawListing?.['indexed'] === 'string' ? rawListing['indexed'] : '';

  const entry: StashItemEntry = {
    itemId: itemIdRaw,
    stashName,
    x,
    y,
    w,
    h,
    typeLine,
    rarity: parsedItem.rarity,
    category: parsedItem.category,
    stackSize,
    indexedAt,
    parsedItem,
  };

  if (cleanName && cleanName.length > 0) {
    entry.name = cleanName;
  }
  if (typeof rawItem['icon'] === 'string' && rawItem['icon'].trim().length > 0) {
    entry.iconUrl = rawItem['icon'].trim();
  }
  const listedPrice = parseListedPrice(rawListing);
  if (listedPrice) {
    entry.listedPrice = listedPrice;
  }
  if (hasVariableRolls) {
    entry.hasVariableRolls = true;
  }

  return entry;
}

/** Normalize a stash tab name for case-insensitive, whitespace-tolerant comparison. */
export function normalizeStashTabName(name: string): string {
  return name.trim().toLowerCase();
}

export function matchStashTabName(a: string, b: string): boolean {
  const normA = normalizeStashTabName(a);
  const normB = normalizeStashTabName(b);
  return normA.length > 0 && normA === normB;
}

export function extractDiscoveredTabs(entries: readonly StashItemEntry[]): string[] {
  const seen = new Map<string, string>();
  for (const entry of entries) {
    const trimmed = entry.stashName.trim();
    if (!trimmed) {
      continue;
    }
    const norm = trimmed.toLowerCase();
    if (!seen.has(norm)) {
      seen.set(norm, trimmed);
    }
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

export function filterEntriesByTab(
  entries: readonly StashItemEntry[],
  tabName: string,
): StashItemEntry[] {
  const target = normalizeStashTabName(tabName);
  if (!target) {
    return [];
  }
  return entries.filter((entry) => normalizeStashTabName(entry.stashName) === target);
}
