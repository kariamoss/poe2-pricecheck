#!/usr/bin/env node
/**
 * One-off inspection script: reads audit-reports/last-live-cache.json and prints
 * (1) full GGG mod ground truth + reconstructed text + parser P/S counts for the
 *     9 divergent items, and (2) real category coverage of 10 ambiguous statId pairs
 *     across every cached item. Read-only; does not touch packages/core/src.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StatMatcher, parsePoE2Item } from '../packages/core/dist/index.js';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(THIS_DIR, '..');
const CACHE_PATH = resolve(REPO_ROOT, 'audit-reports/last-live-cache.json');

const DIVERGENT_ITEMS = [
  'Hate Thunder', 'Gale Cry', 'Demon Thresher', 'Agony Weaver', 'Vortex Fend',
  'Loath Shell', 'Eagle Grip', 'Graven Compass', 'Agony Core',
];

const AMBIGUOUS_STAT_IDS = [
  { label: '#% more Spell Damage', ids: ['stat_2886964002', 'stat_586295982'] },
  { label: '#% more Spell Fire Damage', ids: ['stat_2819922232', 'stat_1727490735'] },
  { label: '# to Spirit', ids: ['stat_3981240776', 'stat_2704225257'] },
  { label: '#% increased Spirit', ids: ['stat_3984865854', 'stat_1416406066'] },
  { label: '# to all Attributes', ids: ['stat_1379411836', 'stat_2897413282'] },
  { label: 'Has # Charm Slot', ids: ['stat_2582079000', 'stat_1416292992'] },
  { label: '# to maximum Runic Ward', ids: ['stat_774059442', 'stat_3336230913'] },
  { label: 'Delirium Fog', ids: ['stat_3226351972', 'stat_1174954559'] },
  { label: 'additional Essence', ids: ['stat_395808938', 'stat_2162684861'] },
  { label: 'additional Shrine', ids: ['stat_1468737867', 'stat_3042527515'] },
];

// ---- helpers copied from scripts/trade-audit.mjs (read-only reuse) ----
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
  if (cleanVals.length === 0) return null;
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
  return '';
}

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

// ---- main ----
const cache = JSON.parse(readFileSync(CACHE_PATH, 'utf8'));
const matcher = new StatMatcher(cache.catalogs?.stats ?? []);

console.log(`Cache loaded: league=${cache.league}, samples=${cache.samples.length}`);

// ===== Part 1: the 9 divergent items =====
console.log('\n========== PART 1: DIVERGENT ITEMS ==========');
for (const name of DIVERGENT_ITEMS) {
  let found = null;
  for (const sample of cache.samples) {
    const listing = (sample.listings ?? []).find((l) => l.item?.name === name);
    if (listing) { found = { sample, rawItem: listing.item }; break; }
  }
  console.log(`\n------------------------------------------------------------`);
  console.log(`ITEM: ${name}`);
  if (!found) {
    console.log('  !! not found in cache');
    continue;
  }
  const { sample, rawItem } = found;
  console.log(`  category: ${sample.subcat.id} (label: ${sample.subcat.label}, itemClass: ${sample.subcat.itemClass})`);
  console.log(`  rarity=${rawItem.rarity}, ilvl=${rawItem.ilvl}, corrupted=${rawItem.corrupted ?? false}, typeLine=${rawItem.typeLine}`);

  console.log(`  extended keys: [${Object.keys(rawItem.extended ?? {}).join(', ')}]`);
  if (Array.isArray(rawItem.extended?.mods)) {
    console.log(`  extended.mods:`);
    for (const m of rawItem.extended.mods) console.log(`    ${JSON.stringify(m)}`);
  } else {
    console.log(`  extended.mods: (absent in cache)`);
  }

  for (const field of ['explicitMods', 'fracturedMods', 'desecratedMods', 'implicitMods', 'enchantMods', 'craftedMods', 'runeMods']) {
    const arr = rawItem[field];
    if (!Array.isArray(arr) || arr.length === 0) continue;
    console.log(`  ${field}:`);
    for (const m of arr) {
      if (typeof m === 'string') { console.log(`    - ${m}`); continue; }
      const tiers = Array.isArray(m.mods) ? m.mods.map((t) => `${t.tier} "${t.name}" lvl=${t.level ?? '?'}`).join('; ') : '(no tier metadata)';
      console.log(`    - [${m.domain ?? '?'}] "${String(m.description).replace(/\n/g, ' / ')}" | hash=${m.hash ?? 'none'} | tiers: ${tiers}`);
    }
  }

  const text = reconstructItemText(rawItem, sample.subcat.itemClass, true);
  console.log(`  --- reconstructed text (advanced, passed to parser) ---`);
  console.log(text.split('\n').map((l) => `    | ${l}`).join('\n'));
  console.log(`  --- end reconstructed text ---`);

  const ggg = extractGggGroundTruthCounts(rawItem);
  console.log(`  GGG ground truth: ${ggg ? `P${ggg.prefixes}/S${ggg.suffixes}` : 'null (no tier metadata)'}`);
  try {
    const parsed = parsePoE2Item(text, matcher);
    const ac = parsed.affixCounts;
    console.log(`  parsed.affixCounts: P${ac.prefixes}/S${ac.suffixes} (empty P${ac.emptyPrefixes}/S${ac.emptySuffixes}, max P${ac.maxPrefixes}/S${ac.maxSuffixes}${ac.estimated ? ', estimated' : ''})`);
    console.log(`  parsed.category: ${parsed.category}`);
  } catch (err) {
    console.log(`  parsePoE2Item CRASH: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// ===== Part 2: ambiguous statId coverage across ALL cached items =====
console.log('\n========== PART 2: AMBIGUOUS STAT-ID COVERAGE ==========');
const coverage = new Map(); // statId -> Map(subcatId -> count)
let totalItems = 0;
for (const sample of cache.samples) {
  for (const listing of sample.listings ?? []) {
    const rawItem = listing?.item;
    if (!rawItem) continue;
    totalItems++;
    const hashes = rawItem.extended?.hashes ?? {};
    const seenHere = new Set();
    for (const list of Object.values(hashes)) {
      for (const entry of Array.isArray(list) ? list : [list]) {
        const m = /stat_\d+/.exec(String(Array.isArray(entry) ? entry[0] : entry));
        if (!m) continue;
        if (!seenHere.has(m[0])) {
          seenHere.add(m[0]);
          if (!coverage.has(m[0])) coverage.set(m[0], new Map());
          const byCat = coverage.get(m[0]);
          byCat.set(sample.subcat.id, (byCat.get(sample.subcat.id) ?? 0) + 1);
        }
      }
    }
  }
}
console.log(`Scanned ${totalItems} cached items across ${cache.samples.length} categories.`);
for (const { label, ids } of AMBIGUOUS_STAT_IDS) {
  console.log(`\n${label}:`);
  for (const id of ids) {
    const byCat = coverage.get(id);
    if (!byCat || byCat.size === 0) {
      console.log(`  ${id}: NEVER seen in any cached item's extended.hashes`);
    } else {
      const parts = [...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c} x${n}`);
      console.log(`  ${id}: seen in ${parts.join(', ')}`);
    }
  }
}
console.log('\nDone.');