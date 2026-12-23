#!/usr/bin/env node
/**
 * Stat collision audit.
 *
 * Loads the cached Trade2 stat catalog from `audit-reports/last-live-cache.json`
 * (the `stats` array lives under `catalogs.stats`), normalizes every stat text
 * with the same logic as `packages/core/src/matching/stat-matcher.ts`
 * (`expandStatEntry` + `compileTemplatePattern`), and reports groups of
 * statIds whose normalized template text is identical — i.e. entries that
 * `StatMatcher.matchText` cannot disambiguate by text alone.
 *
 * The normalization logic below is a faithful mirror of stat-matcher.ts
 * (internal functions there are not exported), so this script stays
 * self-contained and does not depend on a stale `packages/core/dist` build.
 *
 * "Chosen by packages/core" is computed by replicating `findCandidates`
 * scoring for the neutral context (no itemCategory, input section == modType):
 *   score = diceSimilarity(template, input)   // == 1.0, input IS the template
 *         + computeScopeAdjustment(scope, ...) // (local) => +0.02, else 0
 *         - categoryPenalty                   // 0 (same section)
 * Ties keep catalog order (Array.prototype.sort is stable).
 *
 * Usage: node scripts/audit-stat-collisions.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(THIS_DIR, '..');
const CACHE_PATH = resolve(REPO_ROOT, 'audit-reports', 'last-live-cache.json');
const REPORT_PATH = resolve(REPO_ROOT, 'audit-reports', 'stat-collisions.md');

// ---------------------------------------------------------------------------
// Mirror of packages/core/src/matching/stat-matcher.ts
// ---------------------------------------------------------------------------

const TRAILING_SCOPE_REGEX =
  /\s*\((local|global|enchant|aura|map|abyssal socketed|crafted|fractured|enchanted|rune|sanctum|desecrated)\)\s*$/i;
const TRAILING_MOD_SUFFIX_REGEX =
  /\s*\((explicit|implicit|enchant|fractured|crafted|weapon|armour|accessory|jewellery|charm)\)\s*$/i;

// Special local mods that should win for specific base item categories.
const WEAPON_LOCAL_CRIT_STAT = 'explicit.crit_damage_attack_withbow';
const ARMOUR_LOCAL_BLOCK_STAT = 'explicit.block_chance';
const ARMOUR_LOCAL_ENERGY_SHIELD_STAT = 'explicit.energy_shield';
const ARMOUR_LOCAL_ARMOUR_STAT = 'explicit.armour';
const JEWELLERY_LOCAL_ELEMENTAL_RESISTANCE_STAT = 'explicit.all_resistances';

/** Same as `expandStatEntry` in stat-matcher.ts. */
function expandStatEntry(entry) {
  if (!entry.options || !Array.isArray(entry.options.options)) {
    return [{ statId: entry.id, text: entry.text, scopeTag: null }];
  }
  const expanded = [];
  for (const opt of entry.options.options) {
    if (!opt?.text) continue;
    expanded.push({ statId: `${entry.id}|${opt.id}`, text: opt.text, scopeTag: null });
  }
  return expanded.length > 0 ? expanded : [{ statId: entry.id, text: entry.text, scopeTag: null }];
}

function extractBaseStatId(statId) {
  const idx = statId.indexOf('|');
  return idx >= 0 ? statId.slice(0, idx) : statId;
}

/**
 * Normalized template text, mirroring what `compileTemplatePattern` produces
 * for matching: CRLF -> LF, trailing scope/mod suffix stripped, per-line trim,
 * plus lowercase + intra-line whitespace collapse (the compiled regex is
 * case-insensitive and token-separated, so these variants match identically).
 */
function normalizeTemplateText(text) {
  let t = String(text).replace(/\r\n/g, '\n').trim();
  t = t.replace(TRAILING_SCOPE_REGEX, '').replace(TRAILING_MOD_SUFFIX_REGEX, '').trim();
  return t
    .split('\n')
    .map((line) => line.trim().replace(/[ \t]+/g, ' '))
    .join('\n')
    .toLowerCase();
}

/** Same as `computeScopeAdjustment` in stat-matcher.ts. */
function computeScopeAdjustment(scopeTag, baseStatId, itemCategory) {
  if (!itemCategory) {
    return scopeTag === 'local' ? 0.02 : 0;
  }
  if (baseStatId === WEAPON_LOCAL_CRIT_STAT) {
    return itemCategory.startsWith('weapon.') ? 0.25 : -0.25;
  }
  if (baseStatId === ARMOUR_LOCAL_BLOCK_STAT) {
    return itemCategory.startsWith('armour.') ? 0.25 : -0.1;
  }
  if (baseStatId === ARMOUR_LOCAL_ENERGY_SHIELD_STAT) {
    return itemCategory.startsWith('armour.') || itemCategory.startsWith('focus.') || itemCategory.startsWith('shield.') ? 0.2 : -0.15;
  }
  if (baseStatId === ARMOUR_LOCAL_ARMOUR_STAT && itemCategory.startsWith('armour.')) {
    return 0.1;
  }
  if (baseStatId === JEWELLERY_LOCAL_ELEMENTAL_RESISTANCE_STAT && (itemCategory === 'ring' || itemCategory === 'amulet')) {
    return 0.08;
  }
  return scopeTag === 'local' ? 0.02 : 0;
}

// ---------------------------------------------------------------------------
// Audit
// ---------------------------------------------------------------------------

const cache = JSON.parse(readFileSync(CACHE_PATH, 'utf8'));
const statCategories = cache.catalogs?.stats ?? [];
if (!Array.isArray(statCategories) || statCategories.length === 0) {
  console.error('No stat categories found in cache (catalogs.stats).');
  process.exit(1);
}

// Group key: `${modType}||${normalizedText}` -> collision candidate list.
const groups = new Map();
let totalEntries = 0;

for (const category of statCategories) {
  const categoryId = category.id;
  for (const entry of category.entries ?? []) {
    totalEntries += 1;
    const modType = entry.type || categoryId;
    for (const expanded of expandStatEntry(entry)) {
      const normalizedText = normalizeTemplateText(expanded.text);
      if (!normalizedText) continue;
      const key = `${modType}||${normalizedText}`;
      let group = groups.get(key);
      if (!group) {
        group = { modType, normalizedText, candidates: [] };
        groups.set(key, group);
      }
      // Dedupe by statId (keep first occurrence / catalog order).
      if (!group.candidates.some((c) => c.statId === expanded.statId)) {
        group.candidates.push({
          statId: expanded.statId,
          sourceText: expanded.text,
          scopeTag: expanded.scopeTag,
          baseStatId: extractBaseStatId(expanded.statId),
        });
      }
    }
  }
}

// Keep only groups with >= 2 distinct statIds.
const collisions = [...groups.values()].filter((g) => g.candidates.length >= 2);

// Determine which statId packages/core would choose (neutral context:
// no itemCategory, input section == modType, input text == normalized template).
for (const group of collisions) {
  const scored = group.candidates.map((candidate, index) => ({
    ...candidate,
    score:
      1.0 + // diceSimilarity(template, identical input)
      computeScopeAdjustment(candidate.scopeTag, candidate.baseStatId, undefined) -
      0, // category penalty: input section matches modType
    index,
  }));
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  group.chosen = scored[0];
  group.rank = scored;
}

// Sort collisions: by number of candidates desc, then text.
collisions.sort((a, b) => b.candidates.length - a.candidates.length || a.normalizedText.localeCompare(b.normalizedText));

const byModType = new Map();
for (const c of collisions) {
  if (!byModType.has(c.modType)) byModType.set(c.modType, []);
  byModType.get(c.modType).push(c);
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

const lines = [];
lines.push('# Stat collisions audit');
lines.push('');
lines.push(`- **Source:** \`audit-reports/last-live-cache.json\` (\`catalogs.stats\`, generated ${cache.generatedAt ?? 'unknown'})`);
lines.push(`- **Categories:** ${statCategories.length} — ${statCategories.map((c) => c.id).join(', ')}`);
lines.push(`- **Expanded entries:** ${totalEntries} scanned, ${groups.size} distinct normalized templates, **${collisions.length} colliding templates**`);
lines.push('- **Normalization:** mirrors `packages/core/src/matching/stat-matcher.ts` (CRLF→LF, trailing scope/mod suffix stripped, per-line trim, whitespace collapse, lowercase).');
lines.push('- **"Chosen" statId:** replicates `StatMatcher.findCandidates` scoring in a neutral context (no `itemCategory`, matching input section). Similarity is 1.0 for every candidate; `(local)` scope gets +0.02; ties fall back to catalog order (stable sort). In a real match, `itemCategory` and the actual OCR text may change the winner.');
lines.push('');
lines.push('## Summary by modType');
lines.push('');
lines.push('| modType | collisions |');
lines.push('| --- | ---: |');
for (const [modType, list] of [...byModType.entries()].sort((a, b) => b[1].length - a[1].length)) {
  lines.push(`| ${modType} | ${list.length} |`);
}
lines.push('');

for (const [modType, list] of [...byModType.entries()].sort((a, b) => b[1].length - a[1].length)) {
  lines.push(`## ${modType} (${list.length} collisions)`);
  lines.push('');
  list.forEach((group, i) => {
    lines.push(`### ${i + 1}. \`${group.normalizedText.replace(/\n/g, ' ⏎ ')}\``);
    lines.push('');
    lines.push('| chosen | statId | scope | source text |');
    lines.push('| --- | --- | --- | --- |');
    for (const candidate of group.rank) {
      const mark = candidate.statId === group.chosen.statId ? '✅' : '';
      const src = candidate.sourceText.replace(/\r?\n/g, ' ⏎ ').replace(/\|/g, '\\|');
      lines.push(`| ${mark} | \`${candidate.statId}\` | ${candidate.scopeTag ?? '—'} | ${src} |`);
    }
    lines.push('');
  });
}

writeFileSync(REPORT_PATH, lines.join('\n'), 'utf8');

// ---------------------------------------------------------------------------
// Console output
// ---------------------------------------------------------------------------

console.log(`Scanned ${statCategories.length} categories / ${totalEntries} entries -> ${groups.size} normalized templates, ${collisions.length} collisions.`);
console.log('');
console.log('Collisions by modType:');
for (const [modType, list] of [...byModType.entries()].sort((a, b) => b[1].length - a[1].length)) {
  console.log(`  ${modType.padEnd(14)} ${list.length}`);
}
console.log('');
const explicit = byModType.get('explicit') ?? [];
console.log(`First ${Math.min(25, explicit.length)} collisions in "explicit":`);
explicit.slice(0, 25).forEach((group, i) => {
  const ids = group.candidates.map((c) => c.statId).join(', ');
  console.log(`  ${String(i + 1).padStart(2)}. "${group.normalizedText}"`);
  console.log(`      statIds: ${ids}`);
  console.log(`      chosen:  ${group.chosen.statId}`);
});
console.log('');
console.log(`Report written to ${REPORT_PATH}`);