import type { TradeStatCategory, TradeStatEntry } from '../data/trade-data.js';

export type StatSectionCategory =
  | 'explicit'
  | 'implicit'
  | 'enchant'
  | 'rune'
  | 'desecrated'
  | 'fractured'
  | 'crafted'
  | 'sanctum'
  | 'skill'
  | 'pseudo';

export type StatScopeTag =
  | 'local'
  | 'global'
  | 'jewel'
  | 'charm'
  | 'flask'
  | 'weapons'
  | 'armour'
  | 'jewellery'
  | 'tablets'
  | 'gold piles';

export interface ParsedStatValue {
  value: number;
  min: number | null;
  max: number | null;
}

export interface StatMatch {
  statId: string;
  baseStatId: string;
  alternativeStatIds: string[];
  category: StatSectionCategory;
  templateText: string;
  values: ParsedStatValue[];
  invertedSign: boolean;
  matchConfidence: number;
  linesConsumed: number;
}

export interface StatMatchContext {
  /** Primary mod section category (e.g. 'explicit', 'implicit', 'rune', 'fractured', 'desecrated') */
  sectionCategory: StatSectionCategory;
  /** Normalized item category (e.g. 'weapon.bow', 'armour.boots', 'accessory.amulet', 'jewel') */
  itemCategory?: string;
}

interface CompiledStatTemplate {
  statId: string;
  baseStatId: string;
  category: StatSectionCategory;
  templateText: string;
  cleanTemplateText: string;
  literalLower: string;
  scopeTag: StatScopeTag | undefined;
  regex: RegExp;
  placeholderCount: number;
  lineCount: number;
}

interface CandidateMatch {
  template: CompiledStatTemplate;
  values: ParsedStatValue[];
  invertedSign: boolean;
  score: number;
  linesConsumed: number;
}

const VALUE_TOKEN_PATTERN =
  '([+-]?\\d+(?:,\\d{3})*(?:\\.\\d+)?(?:\\([+-]?\\d+(?:,\\d{3})*(?:\\.\\d+)?-[+-]?\\d+(?:,\\d{3})*(?:\\.\\d+)?\\))?)';

const TRAILING_SCOPE_REGEX =
  /\s*\((Local|Global|Jewel|Charm|Flask|Weapons|Armour|Jewellery|Tablets|Gold Piles)\)\s*$/i;

const TRAILING_MOD_SUFFIX_REGEX =
  /\s*\((implicit|enchant|rune|augment|desecrated|fractured|crafted|augmented|unmet|scourge|mutated)\)\s*$/i;

const TIME_LOST_RADIUS_GRANT_PREFIX_RE =
  /^(?:notable|small)\s+passive\s+skills\s+in\s+radius\s+also\s+grant\b/i;

const RANGE_TOKEN_REGEX =
  /^([+-]?\d+(?:,\d{3})*(?:\.\d+)?)\(([+-]?\d+(?:,\d{3})*(?:\.\d+)?)-([+-]?\d+(?:,\d{3})*(?:\.\d+)?)\)$/;

// Verified against /api/trade2/data/stats: weapon-only vs armour-only (Local) base stats
const WEAPON_LOCAL_BASE_STATS = new Set([
  'stat_210067635', // #% increased Attack Speed (Local)
  'stat_691932474', // # to Accuracy Rating (Local)
  'stat_1574531783', // Culling Strike (Local)
]);

const ARMOUR_LOCAL_BASE_STATS = new Set([
  'stat_3484657501', // # to Armour (Local)
  'stat_1062208444', // #% increased Armour (Local)
  'stat_53045048', // # to Evasion Rating (Local)
  'stat_124859000', // #% increased Evasion Rating (Local)
  'stat_4052037485', // # to maximum Energy Shield (Local)
  'stat_2481353198', // #% increased Block chance (Local)
]);

// Identical-text duplicate explicit stats in GGG's PoE2 catalog (no `(Local)` suffix in API text)
const WEAPON_LOCAL_CRIT_STAT = 'stat_2375316951'; // #% increased Critical Hit Chance (weapon local)
const GLOBAL_CRIT_STAT = 'stat_587431675'; // #% increased Critical Hit Chance (global)
const WAND_MORE_SPELL_STAT = 'stat_586295982'; // #% more Spell Damage (wand)
const FOCUS_MORE_SPELL_STAT = 'stat_3217704906'; // #% more Spell Damage (focus)
const STAFF_MORE_SPELL_STAT = 'stat_2886964002'; // #% more Spell Damage (staff)

const CATEGORY_ALIASES: Record<string, StatSectionCategory> = {
  explicit: 'explicit',
  implicit: 'implicit',
  enchant: 'enchant',
  rune: 'rune',
  augment: 'rune',
  desecrated: 'desecrated',
  fractured: 'fractured',
  crafted: 'crafted',
  sanctum: 'sanctum',
  skill: 'skill',
  pseudo: 'pseudo',
};

const CATEGORY_SEARCH_ORDER: Record<StatSectionCategory, StatSectionCategory[]> = {
  explicit: ['explicit'],
  implicit: ['implicit', 'explicit'],
  enchant: ['enchant', 'explicit'],
  rune: ['rune', 'explicit'],
  desecrated: ['desecrated', 'explicit'],
  fractured: ['fractured', 'explicit'],
  crafted: ['crafted', 'explicit'],
  sanctum: ['sanctum', 'explicit'],
  skill: ['skill', 'explicit'],
  pseudo: ['pseudo'],
};

function getCategorySearchOrder(context: StatMatchContext): StatSectionCategory[] {
  if (context.itemCategory === 'sanctum.relic' && context.sectionCategory === 'explicit') {
    return ['sanctum', 'explicit'];
  }
  return CATEGORY_SEARCH_ORDER[context.sectionCategory] ?? ['explicit'];
}

function escapeRegex(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normalizeStatCategory(raw: string): StatSectionCategory {
  return CATEGORY_ALIASES[raw.trim().toLowerCase()] ?? 'explicit';
}

export function extractBaseStatId(statId: string): string {
  const dotIdx = statId.indexOf('.');
  return dotIdx >= 0 ? statId.slice(dotIdx + 1) : statId;
}

/**
 * Strip trailing game line suffixes such as `(implicit)`, `(rune)`, `(desecrated)`, `(unmet)`.
 */
export function stripTrailingModSuffixes(line: string): {
  text: string;
  suffixCategory: StatSectionCategory | undefined;
  unmet: boolean;
} {
  let current = line.trim();
  let suffixCategory: StatSectionCategory | undefined;
  let unmet = false;

  while (true) {
    const m = TRAILING_MOD_SUFFIX_REGEX.exec(current);
    if (!m) {
      break;
    }
    const tag = m[1]!.toLowerCase();
    current = current.slice(0, m.index).trimEnd();
    if (tag === 'unmet') {
      unmet = true;
    } else if (tag !== 'augmented') {
      suffixCategory = normalizeStatCategory(tag);
    }
  }

  return { text: current, suffixCategory, unmet };
}

/**
 * Resolve PoE2 glossary hyperlinks like `[Armour|Armour]` or `[Hit|Hits]` to display text.
 */
export function stripPoE2GlossaryMarkup(text: string): string {
  return text.replace(/\[[^|\]]+\|([^\]]+)\]/g, '$1');
}

/**
 * Parse a numeric capture from Ctrl+C (`145`, `+34`, `-10`) or Ctrl+Alt+C (`145(135-154)`).
 */
export function parseCapturedStatValue(token: string): ParsedStatValue | null {
  const trimmed = token.trim();
  const rangeMatch = RANGE_TOKEN_REGEX.exec(trimmed);
  if (rangeMatch) {
    const value = Number(rangeMatch[1]!.replace(/,/g, ''));
    const min = Number(rangeMatch[2]!.replace(/,/g, ''));
    const max = Number(rangeMatch[3]!.replace(/,/g, ''));
    if (!Number.isFinite(value) || !Number.isFinite(min) || !Number.isFinite(max)) {
      return null;
    }
    return {
      value,
      min: Math.min(min, max),
      max: Math.max(min, max),
    };
  }

  const num = Number(trimmed.replace(/,/g, ''));
  if (!Number.isFinite(num)) {
    return null;
  }
  return { value: num, min: null, max: null };
}

function diceSimilarity(a: string, b: string): number {
  const s1 = a.toLowerCase();
  const s2 = b.toLowerCase();
  if (s1 === s2) {
    return 1;
  }
  if (s1.length < 2 || s2.length < 2) {
    return 0;
  }
  const bigrams = new Map<string, number>();
  for (let i = 0; i < s1.length - 1; i++) {
    const bg = s1.slice(i, i + 2);
    bigrams.set(bg, (bigrams.get(bg) ?? 0) + 1);
  }
  let intersection = 0;
  for (let i = 0; i < s2.length - 1; i++) {
    const bg = s2.slice(i, i + 2);
    const count = bigrams.get(bg) ?? 0;
    if (count > 0) {
      bigrams.set(bg, count - 1);
      intersection++;
    }
  }
  return (2 * intersection) / (s1.length - 1 + (s2.length - 1));
}

function computeLongestLiteral(templateWithoutScope: string): string {
  // Split on `#` placeholders, `[A|B]` alternation blocks, and pluralized singular tokens (`use remaining`, `metre`)
  const segments = templateWithoutScope.split(/#|\[[^\]]*\]|\buse remaining\b|\bmetre\b/gi);
  let best = '';
  for (const seg of segments) {
    // Also split on newlines since matching normalizes line endings
    for (const lineSeg of seg.split('\n')) {
      const cleaned = lineSeg.trim();
      if (cleaned.length > best.length) {
        best = cleaned;
      }
    }
  }
  return best.toLowerCase();
}

function compileTemplatePattern(templateText: string): {
  regex: RegExp;
  placeholderCount: number;
  lineCount: number;
  cleanText: string;
  scopeTag: StatScopeTag | undefined;
  literalLower: string;
} {
  let scopeTag: StatScopeTag | undefined;
  let cleanText = templateText.replace(/\r\n/g, '\n').trim();
  const scopeMatch = TRAILING_SCOPE_REGEX.exec(cleanText);
  if (scopeMatch) {
    scopeTag = scopeMatch[1]!.toLowerCase() as StatScopeTag;
    cleanText = cleanText.slice(0, scopeMatch.index).trimEnd();
  }

  const lines = cleanText.split('\n');
  let placeholderIndex = 0;

  const compileLine = (line: string): string => {
    let out = '';
    let i = 0;
    while (i < line.length) {
      // Handle optional `+` before `#` (e.g. `+#` vs `#` in game text)
      if (line[i] === '+' && line[i + 1] === '#') {
        out += '\\+?';
        i++;
        continue;
      }
      if (line[i] === '#') {
        out += `(?<g${placeholderIndex}>${VALUE_TOKEN_PATTERN})`;
        placeholderIndex++;
        i++;
        continue;
      }
      if (line[i] === '[') {
        const closeIdx = line.indexOf(']', i + 1);
        if (closeIdx > i) {
          const inner = line.slice(i + 1, closeIdx);
          const choices = inner.split('|').map((choice) => compileLine(choice));
          out += `(?:${choices.join('|')})`;
          i = closeIdx + 1;
          continue;
        }
      }
      out += escapeRegex(line[i]!);
      i++;
    }
    return out;
  };

  // Allow optional `+` right before a `#` at start of line if template had `#` without `+`
  const compiledLines = lines.map((l) => {
    const compiled = compileLine(l.trim());
    // Tablet implicits use singular `# use remaining` while in-game uses `# uses remaining`;
    // Dodge Roll stats use `# metre` while in-game uses `+0.3 metres`
    return compiled
      .replace(/ use remaining$/i, ' uses? remaining')
      .replace(/\bmetre\b/i, 'metres?')
      .replace(/ Charm Slot$/i, ' Charm Slots?');
  });
  const pattern = `^${compiledLines.join('\\n')}$`;

  return {
    regex: new RegExp(pattern, 'i'),
    placeholderCount: placeholderIndex,
    lineCount: lines.length,
    cleanText,
    scopeTag,
    literalLower: computeLongestLiteral(cleanText),
  };
}

function expandStatEntry(entry: TradeStatEntry): Array<{ id: string; text: string }> {
  if (entry.option && Array.isArray(entry.option.options) && entry.option.options.length > 0) {
    return entry.option.options.map((opt) => ({
      id: `${entry.id}|${opt.id}`,
      text: entry.text.includes('#') ? entry.text.replace('#', opt.text) : `${entry.text}: ${opt.text}`,
    }));
  }
  return [{ id: entry.id, text: entry.text }];
}

function isLocalForStat(baseStatId: string, itemCategory: string | undefined): boolean {
  if (!itemCategory) {
    return false;
  }
  if (WEAPON_LOCAL_BASE_STATS.has(baseStatId)) {
    return itemCategory.startsWith('weapon.');
  }
  if (ARMOUR_LOCAL_BASE_STATS.has(baseStatId)) {
    return itemCategory.startsWith('armour.') && itemCategory !== 'armour.quiver';
  }
  return (
    (itemCategory.startsWith('weapon.') || itemCategory.startsWith('armour.')) &&
    itemCategory !== 'armour.quiver'
  );
}

function computeScopeAdjustment(
  scopeTag: StatScopeTag | undefined,
  baseStatId: string,
  itemCategory: string | undefined,
): number {
  if (!itemCategory) {
    return scopeTag === 'local' ? 0.02 : 0;
  }
  // Explicit disambiguation for duplicate-text stats lacking `(Local)` in GGG's catalog
  if (baseStatId === WEAPON_LOCAL_CRIT_STAT) {
    return itemCategory.startsWith('weapon.') ? 0.25 : -0.25;
  }
  if (baseStatId === GLOBAL_CRIT_STAT) {
    return itemCategory.startsWith('weapon.') ? -0.1 : 0.1;
  }
  if (baseStatId === WAND_MORE_SPELL_STAT) {
    return itemCategory === 'weapon.wand' ? 0.25 : -0.15;
  }
  if (baseStatId === FOCUS_MORE_SPELL_STAT) {
    return itemCategory === 'armour.focus' ? 0.25 : -0.15;
  }
  if (baseStatId === STAFF_MORE_SPELL_STAT) {
    return itemCategory === 'weapon.staff' ? 0.25 : -0.15;
  }
  if (scopeTag === 'local') {
    return isLocalForStat(baseStatId, itemCategory) ? 0.25 : -0.25;
  }
  if (scopeTag === 'global') {
    const localGear =
      (itemCategory.startsWith('weapon.') || itemCategory.startsWith('armour.')) &&
      itemCategory !== 'armour.quiver';
    return localGear ? -0.1 : 0.15;
  }
  if (scopeTag === 'jewel') {
    return itemCategory === 'jewel' ? 0.25 : -0.25;
  }
  if (scopeTag === 'charm') {
    return itemCategory === 'flask.charm' ? 0.25 : -0.25;
  }
  if (scopeTag === 'flask') {
    return itemCategory === 'flask' ||
      itemCategory === 'flask.life' ||
      itemCategory === 'flask.mana'
      ? 0.25
      : -0.25;
  }
  if (scopeTag === 'tablets') {
    return itemCategory === 'map.tablet' ? 0.25 : -0.25;
  }
  if (scopeTag === 'weapons') {
    return itemCategory.startsWith('weapon.') ? 0.2 : -0.2;
  }
  if (scopeTag === 'armour') {
    return itemCategory.startsWith('armour.') ? 0.2 : -0.2;
  }
  if (scopeTag === 'jewellery') {
    return itemCategory.startsWith('accessory.') ? 0.2 : -0.2;
  }
  // If no scopeTag, slight penalty on local gear only when competing against explicit (Local)
  return 0;
}

function flipSignKeyword(text: string): string | null {
  if (/\breduced\b/i.test(text)) {
    return text.replace(/\breduced\b/gi, (m) =>
      m[0] === 'R' ? 'Increased' : 'increased',
    );
  }
  if (/\bincreased\b/i.test(text)) {
    return text.replace(/\bincreased\b/gi, (m) =>
      m[0] === 'I' ? 'Reduced' : 'reduced',
    );
  }
  if (/\bless\b/i.test(text)) {
    return text.replace(/\bless\b/gi, (m) => (m[0] === 'L' ? 'More' : 'more'));
  }
  if (/\bmore\b/i.test(text)) {
    return text.replace(/\bmore\b/gi, (m) => (m[0] === 'M' ? 'Less' : 'less'));
  }
  return null;
}

function invertStatValues(values: ParsedStatValue[]): ParsedStatValue[] {
  return values.map((v) => ({
    value: -v.value,
    min: v.max !== null ? -v.max : null,
    max: v.min !== null ? -v.min : null,
  }));
}

/**
 * Compiles `/api/trade2/data/stats` into an indexed, pre-filtered matcher supporting
 * placeholders, options, multi-line mods, glossary markup, suffixes, and sign inversion.
 */
export class StatMatcher {
  private readonly byCategory = new Map<StatSectionCategory, CompiledStatTemplate[]>();
  private readonly maxLineCountByCategory = new Map<StatSectionCategory, number>();

  constructor(categories: TradeStatCategory[]) {
    for (const category of categories) {
      const catId = normalizeStatCategory(category.id);
      let list = this.byCategory.get(catId);
      if (!list) {
        list = [];
        this.byCategory.set(catId, list);
      }

      let maxLines = this.maxLineCountByCategory.get(catId) ?? 1;

      for (const entry of category.entries) {
        const expanded = expandStatEntry(entry);
        for (const item of expanded) {
          const compiled = compileTemplatePattern(item.text);
          if (compiled.lineCount > maxLines) {
            maxLines = compiled.lineCount;
          }
          list.push({
            statId: item.id,
            baseStatId: extractBaseStatId(item.id),
            category: catId,
            templateText: item.text,
            cleanTemplateText: compiled.cleanText,
            literalLower: compiled.literalLower,
            scopeTag: compiled.scopeTag,
            regex: compiled.regex,
            placeholderCount: compiled.placeholderCount,
            lineCount: compiled.lineCount,
          });
        }
      }

      this.maxLineCountByCategory.set(catId, maxLines);
    }
  }

  /**
   * Match a single line or multi-line block against stats in the given context.
   */
  matchText(rawText: string, context: StatMatchContext): StatMatch | null {
    const strippedLines = rawText
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((l) => stripTrailingModSuffixes(l).text.trim())
      .filter((l) => l.length > 0);

    if (strippedLines.length === 0) {
      return null;
    }

    const normalized = strippedLines.join('\n');
    const searchOrder = getCategorySearchOrder(context);

    // 1. Direct match
    let candidates = this.findCandidates(normalized, strippedLines.length, searchOrder, context, false);

    // 2. Fallback: strip PoE2 glossary markup [Key|Text] -> Text
    const glossaryCleaned = normalized.includes('[')
      ? stripPoE2GlossaryMarkup(normalized)
      : normalized;
    if (candidates.length === 0 && glossaryCleaned !== normalized) {
      candidates = this.findCandidates(
        glossaryCleaned,
        strippedLines.length,
        searchOrder,
        context,
        false,
      );
    }

    // 3. Fallback: sign inversion (reduced <-> increased, less <-> more)
    if (candidates.length === 0) {
      const flipped = flipSignKeyword(glossaryCleaned);
      if (flipped) {
        candidates = this.findCandidates(flipped, strippedLines.length, searchOrder, context, true);
      }
    }

    // 4. Fallback: Sanctum "N additional Rooms are revealed on the Trial Map" -> "An additional Room is revealed on the Trial Map"
    if (candidates.length === 0) {
      const roomsMatch = /^(\d+)\s+additional\s+Rooms?\s+(?:are|is)\s+revealed\s+on\s+the\s+Trial\s+Map$/i.exec(
        glossaryCleaned,
      );
      if (roomsMatch) {
        const count = Number(roomsMatch[1]);
        const singularCandidates = this.findCandidates(
          'An additional Room is revealed on the Trial Map',
          1,
          searchOrder,
          context,
          false,
        );
        if (singularCandidates.length > 0 && Number.isFinite(count)) {
          candidates = singularCandidates.map((c) => ({
            ...c,
            values: [{ value: count, min: null, max: null }],
          }));
        }
      }
    }

    if (candidates.length === 0) {
      return null;
    }

    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0]!;
    const sameTemplateAlternates = candidates
      .filter(
        (c) =>
          c.template.cleanTemplateText.toLowerCase() ===
            best.template.cleanTemplateText.toLowerCase() &&
          c.template.category === best.template.category,
      )
      .map((c) => c.template.statId);

    const uniqueAltIds = Array.from(new Set(sameTemplateAlternates));

    return {
      statId: best.template.statId,
      baseStatId: best.template.baseStatId,
      alternativeStatIds: uniqueAltIds,
      category: best.template.category,
      templateText: best.template.templateText,
      values: best.invertedSign ? invertStatValues(best.values) : best.values,
      invertedSign: best.invertedSign,
      matchConfidence: Math.min(1, Math.max(0, best.score)),
      linesConsumed: best.linesConsumed,
    };
  }

  /**
   * Fuzzy fallback for OCR-scanned mod lines (such as Well of Souls choices) when exact regex matching fails.
   * Replaces numeric tokens with `#` and ranks templates in `context` by Sørensen-Dice similarity + scope adjustment.
   */
  matchTextFuzzy(
    rawText: string,
    context: StatMatchContext,
    minSimilarity = 0.72,
  ): StatMatch | null {
    const exact = this.matchText(rawText, context);
    if (exact) {
      return exact;
    }

    const cleaned = stripPoE2GlossaryMarkup(
      rawText
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((l) => stripTrailingModSuffixes(l).text.trim())
        .filter((l) => l.length > 0)
        .join(' '),
    );
    if (!cleaned) {
      return null;
    }

    const extractedValues: ParsedStatValue[] = [];
    const skeleton = cleaned
      .replace(/(?<![a-zA-Z])[+-]?\d+(?:,\d{3})*(?:\.\d+)?(?![a-zA-Z])/g, (token) => {
        const parsed = parseCapturedStatValue(token);
        if (parsed) {
          extractedValues.push(parsed);
        }
        return '#';
      })
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

    const searchOrder = getCategorySearchOrder(context);
    const inputIsTimeLost = TIME_LOST_RADIUS_GRANT_PREFIX_RE.test(cleaned);
    let best: {
      template: CompiledStatTemplate;
      score: number;
      similarity: number;
    } | null = null;

    for (let catIdx = 0; catIdx < searchOrder.length; catIdx++) {
      const cat = searchOrder[catIdx]!;
      const templates = this.byCategory.get(cat);
      if (!templates) {
        continue;
      }
      const categoryPenalty = catIdx * 0.08;

      for (const tpl of templates) {
        if (tpl.placeholderCount !== extractedValues.length) {
          continue;
        }
        const tplSkeleton = tpl.cleanTemplateText
          .replace(/\r?\n/g, ' ')
          .replace(/\+#/g, '#')
          .replace(/\[[^|\]]+\|([^\]]+)\]/g, '$1')
          .replace(/\s+/g, ' ')
          .trim()
          .toLowerCase();

        const normalizedInputSkeleton = skeleton.replace(/\+#/g, '#');
        const similarity = diceSimilarity(tplSkeleton, normalizedInputSkeleton);
        if (similarity < minSimilarity) {
          continue;
        }

        const scopeAdj = computeScopeAdjustment(
          tpl.scopeTag,
          tpl.baseStatId,
          context.itemCategory,
        );
        const tplIsTimeLost = TIME_LOST_RADIUS_GRANT_PREFIX_RE.test(tplSkeleton);
        const timeLostAdj = inputIsTimeLost
          ? tplIsTimeLost
            ? 0.25
            : -0.35
          : tplIsTimeLost
            ? -0.15
            : 0;
        const totalScore = similarity + scopeAdj + timeLostAdj - categoryPenalty;
        if (!best || totalScore > best.score) {
          best = { template: tpl, score: totalScore, similarity };
        }
      }
    }

    if (!best) {
      return null;
    }

    return {
      statId: best.template.statId,
      baseStatId: best.template.baseStatId,
      alternativeStatIds: [best.template.statId],
      category: best.template.category,
      templateText: best.template.templateText,
      values: extractedValues,
      invertedSign: false,
      matchConfidence: Math.min(1, Math.max(0, best.similarity)),
      linesConsumed: 1,
    };
  }

  /**
   * Match an array of lines from a single mod section, greedily grouping multi-line mods
   * (longest window first) before single-line fallback.
   */
  matchSectionLines(
    lines: string[],
    context: StatMatchContext,
  ): Array<{ lineStart: number; lineCount: number; rawLines: string[]; match: StatMatch | null }> {
    const searchOrder = getCategorySearchOrder(context);
    let maxWindow = 1;
    for (const cat of searchOrder) {
      const catMax = this.maxLineCountByCategory.get(cat) ?? 1;
      if (catMax > maxWindow) {
        maxWindow = catMax;
      }
    }
    maxWindow = Math.min(maxWindow, lines.length);

    const results: Array<{
      lineStart: number;
      lineCount: number;
      rawLines: string[];
      match: StatMatch | null;
    }> = [];

    let idx = 0;
    while (idx < lines.length) {
      let matched: StatMatch | null = null;
      let consumed = 1;

      const limit = Math.min(maxWindow, lines.length - idx);
      for (let win = limit; win >= 1; win--) {
        const slice = lines.slice(idx, idx + win);
        const candidate = this.matchText(slice.join('\n'), context);
        if (candidate && candidate.linesConsumed === win) {
          matched = candidate;
          consumed = win;
          break;
        }
      }

      results.push({
        lineStart: idx,
        lineCount: consumed,
        rawLines: lines.slice(idx, idx + consumed),
        match: matched,
      });
      idx += consumed;
    }

    return results;
  }

  private findCandidates(
    normalizedText: string,
    lineCount: number,
    searchOrder: StatSectionCategory[],
    context: StatMatchContext,
    invertedSign: boolean,
  ): CandidateMatch[] {
    const textLower = normalizedText.toLowerCase();
    const candidates: CandidateMatch[] = [];

    for (let catIdx = 0; catIdx < searchOrder.length; catIdx++) {
      const cat = searchOrder[catIdx]!;
      const templates = this.byCategory.get(cat);
      if (!templates) {
        continue;
      }

      const categoryPenalty = catIdx * 0.12;

      for (const tpl of templates) {
        if (tpl.lineCount !== lineCount) {
          continue;
        }
        if (tpl.literalLower.length > 0 && !textLower.includes(tpl.literalLower)) {
          continue;
        }

        const exec = tpl.regex.exec(normalizedText);
        if (!exec) {
          continue;
        }

        const values: ParsedStatValue[] = [];
        let validValues = true;
        for (let i = 0; i < tpl.placeholderCount; i++) {
          const rawVal = exec.groups?.[`g${i}`];
          if (rawVal === undefined) {
            validValues = false;
            break;
          }
          const parsedVal = parseCapturedStatValue(rawVal);
          if (!parsedVal) {
            validValues = false;
            break;
          }
          values.push(parsedVal);
        }
        if (!validValues) {
          continue;
        }

        const similarity = diceSimilarity(tpl.cleanTemplateText, normalizedText);
        const scopeAdj = computeScopeAdjustment(
          tpl.scopeTag,
          tpl.baseStatId,
          context.itemCategory,
        );
        const inputIsTimeLost = TIME_LOST_RADIUS_GRANT_PREFIX_RE.test(normalizedText);
        const tplIsTimeLost = TIME_LOST_RADIUS_GRANT_PREFIX_RE.test(tpl.cleanTemplateText);
        const timeLostAdj = inputIsTimeLost
          ? tplIsTimeLost
            ? 0.15
            : -0.2
          : tplIsTimeLost
            ? -0.1
            : 0;
        const inversionPenalty = invertedSign ? 0.05 : 0;
        const score = similarity + scopeAdj + timeLostAdj - categoryPenalty - inversionPenalty;

        candidates.push({
          template: tpl,
          values,
          invertedSign,
          score,
          linesConsumed: tpl.lineCount,
        });
      }
    }

    return candidates;
  }
}
