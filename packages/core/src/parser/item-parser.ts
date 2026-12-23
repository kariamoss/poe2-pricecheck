import {
  StatMatcher,
  stripPoE2GlossaryMarkup,
  stripTrailingModSuffixes,
  type StatMatch,
  type StatSectionCategory,
} from './stat-matcher.js';

export type ItemRarity =
  | 'Normal'
  | 'Magic'
  | 'Rare'
  | 'Unique'
  | 'Currency'
  | 'Gem'
  | 'Quest'
  | 'Unknown';

export type AffixType = 'prefix' | 'suffix';

export interface DamageRange {
  min: number;
  max: number;
}

export interface ItemProperties {
  quality: number;
  qualityAugmented: boolean;
  armour?: number;
  evasionRating?: number;
  energyShield?: number;
  ward?: number;
  blockChance?: number;
  spirit?: number;
  physicalDamage?: DamageRange;
  elementalDamages: DamageRange[];
  chaosDamage?: DamageRange;
  attacksPerSecond?: number;
  criticalStrikeChance?: number;
  reloadTime?: number;
  gemLevel?: number;
  waystoneTier?: number;
  areaLevel?: number;
  waystoneDropChance?: number;
  revives?: number;
  magicMonsters?: number;
  rareMonsters?: number;
  itemRarity?: number;
  itemQuantity?: number;
  packSize?: number;
  deliriumPct?: number;
  tabletUses?: number;
  numberOfTrials?: number;
  ultimatumHint?: 'Victorious' | 'Cowardly' | 'Deadly';
  inherentEffects?: string[];
}

export interface NormalizedItemProperties {
  quality: number;
  targetQuality: number;
  canNormalizeQuality: boolean;
  qualityScaleFactor: number;
  armour?: number;
  normalizedArmour?: number;
  evasionRating?: number;
  normalizedEvasionRating?: number;
  energyShield?: number;
  normalizedEnergyShield?: number;
  ward?: number;
  normalizedWard?: number;
  blockChance?: number;
  spirit?: number;
  attacksPerSecond?: number;
  criticalStrikeChance?: number;
  pdps?: number;
  normalizedPdps?: number;
  edps?: number;
  cdps?: number;
  totalDps?: number;
  normalizedTotalDps?: number;
}

export interface ItemRequirements {
  level?: number;
  str?: number;
  dex?: number;
  int?: number;
}

export interface StackSize {
  current: number;
  max: number;
}

export interface ItemSockets {
  raw: string;
  runeSockets: number;
  gemSockets: number;
}

export interface ItemStates {
  corrupted: boolean;
  doubleCorrupted: boolean;
  mirrored: boolean;
  sanctified: boolean;
  unidentified: boolean;
  fractured: boolean;
  desecrated: boolean;
}

export interface ModRollInfo {
  percentage: number;
  min: number;
  max: number;
  isFixed: boolean;
}

export interface ModTierInfo {
  current: number;
  max: number;
  count?: number;
}

export interface ParsedMod {
  id: string;
  affixGroupId: number;
  section: StatSectionCategory;
  affixType?: AffixType;
  modifierName?: string;
  tier?: ModTierInfo;
  tags: string[];
  rawText: string;
  statMatch: StatMatch | null;
  roll?: ModRollInfo;
  unmet: boolean;
  unrevealed?: boolean;
  hidden?: boolean;
}

export interface AffixCounts {
  prefixes: number;
  suffixes: number;
  maxPrefixes: number;
  maxSuffixes: number;
  emptyPrefixes: number;
  emptySuffixes: number;
  totalAffixes: number;
  emptyAffixes: number;
  estimated: boolean;
}

export interface ParsedItem {
  rawText: string;
  hasAdvancedDecorators: boolean;
  itemClass: string;
  category: string;
  rarity: ItemRarity;
  isUnique: boolean;
  name?: string;
  typeLine: string;
  itemLevel?: number;
  requirements: ItemRequirements;
  stackSize?: StackSize;
  sockets?: ItemSockets;
  states: ItemStates;
  properties: ItemProperties;
  normalizedProperties: NormalizedItemProperties;
  mods: ParsedMod[];
  affixCounts: AffixCounts;
  note?: string;
  unparsedLines: string[];
}

const ITEM_CLASS_TO_CATEGORY: Record<string, string> = {
  bows: 'weapon.bow',
  crossbows: 'weapon.crossbow',
  wands: 'weapon.wand',
  staves: 'weapon.staff',
  quarterstaves: 'weapon.warstaff',
  sceptres: 'weapon.sceptre',
  spears: 'weapon.spear',
  flails: 'weapon.flail',
  daggers: 'weapon.dagger',
  claws: 'weapon.claw',
  'one hand swords': 'weapon.onesword',
  'two hand swords': 'weapon.twosword',
  'one hand axes': 'weapon.oneaxe',
  'two hand axes': 'weapon.twoaxe',
  'one hand maces': 'weapon.onemace',
  'two hand maces': 'weapon.twomace',
  talismans: 'weapon.talisman',
  traps: 'weapon.trap',
  'fishing rods': 'weapon.rod',
  'body armours': 'armour.chest',
  helmets: 'armour.helmet',
  gloves: 'armour.gloves',
  boots: 'armour.boots',
  shields: 'armour.shield',
  bucklers: 'armour.buckler',
  foci: 'armour.focus',
  quivers: 'armour.quiver',
  amulets: 'accessory.amulet',
  rings: 'accessory.ring',
  belts: 'accessory.belt',
  jewels: 'jewel',
  flasks: 'flask',
  'life flasks': 'flask.life',
  'life flask': 'flask.life',
  'mana flasks': 'flask.mana',
  'mana flask': 'flask.mana',
  charms: 'flask.charm',
  charm: 'flask.charm',
  waystones: 'map.waystone',
  waystone: 'map.waystone',
  maps: 'map',
  'map fragments': 'map.fragment',
  'misc map items': 'map.fragment',
  tablets: 'map.tablet',
  tablet: 'map.tablet',
  'precursor tablets': 'map.tablet',
  'precursor tablet': 'map.tablet',
  'expedition logbooks': 'map.logbook',
  'expedition logbook': 'map.logbook',
  'trial coins': 'map.barya',
  'djinn barya': 'map.barya',
  barya: 'map.barya',
  'inscribed ultimatum': 'map.ultimatum',
  'inscribed ultimatums': 'map.ultimatum',
  'ultimatum keys': 'map.ultimatum',
  'pinnacle keys': 'map.bosskey',
  'pinnacle key': 'map.bosskey',
  'vault keys': 'map.bosskey',
  breachstones: 'map.breachstone',
  'divination cards': 'card',
  'skill gems': 'gem.activegem',
  'spirit gems': 'gem.activegem',
  'support gems': 'gem.supportgem',
  'meta gems': 'gem.metagem',
  'uncut skill gems': 'gem.activegem',
  'uncut spirit gems': 'gem.activegem',
  'uncut support gems': 'gem.supportgem',
  'stackable currency': 'currency',
  currency: 'currency',
  omens: 'currency.omen',
  socketable: 'currency.socketable',
  augment: 'currency.socketable',
  augments: 'currency.socketable',
  runes: 'currency.rune',
  'soul cores': 'currency.soulcore',
  idols: 'currency.idol',
  relics: 'sanctum.relic',
  relic: 'sanctum.relic',
  'sanctum relics': 'sanctum.relic',
  'sanctum relic': 'sanctum.relic',
  wombgift: 'wombgift',
  wombgifts: 'wombgift',
};

const DECORATOR_LINE_REGEX = /^\{(.+)\}$/;
const TIER_REGEX = /\(Tier:\s*(\d+)\)/i;
const QUOTED_NAME_REGEX = /"([^"]+)"/;

const NON_MOD_PREFIXES = [
  'item class:',
  'rarity:',
  'item level:',
  'requirements:',
  'requires:',
  'sockets:',
  'stack size:',
  'quality:',
  'armour:',
  'evasion rating:',
  'energy shield:',
  'ward:',
  'runic ward:',
  'block chance:',
  'spirit:',
  'physical damage:',
  'elemental damage:',
  'fire damage:',
  'cold damage:',
  'lightning damage:',
  'chaos damage:',
  'critical hit chance:',
  'critical strike chance:',
  'attacks per second:',
  'weapon range:',
  'reload time:',
  'waystone tier:',
  'map tier:',
  'area level:',
  'monster level:',
  'waystone drop chance:',
  'revives available:',
  'revives:',
  'magic monsters:',
  'monster effectiveness:',
  'rare monsters:',
  'monster rarity:',
  'item rarity:',
  'item quantity:',
  'monster pack size:',
  'pack size:',
  'delirium:',
  'number of trials:',
  'uses remaining:',
  'maps in range:',
  'level:',
  'cost:',
  'cast time:',
  'attack speed:',
  'attack damage:',
  'cooldown time:',
  'reservation:',
  'mana multiplier:',
  'cost multiplier:',
  'experience:',
  'note:',
  'limited to:',
  'radius:',
  'place into ',
  'right click ',
  'shift click ',
  'travel to ',
  'used automatically ',
];

const FLASK_METRIC_LINE_REGEX =
  /^(?:Lasts\s+[\d.]+\s*(?:\(augmented\)\s*)?Seconds?|Recovers\s+[\d,]+\s*(?:\(augmented\)\s*)?(?:Life|Mana)\s+over\s+[\d.]+\s*(?:\(augmented\)\s*)?Seconds?|Consumes\s+[\d,]+\s*(?:\(augmented\)\s*)?of\s+[\d,]+\s*(?:\(augmented\)\s*)?Charges?\s+on\s+use|Currently\s+has\s+[\d,]+\s*(?:\(augmented\)\s*)?Charges?)$/i;

const UNREVEALED_DESECRATED_REGEX =
  /^(?:Unrevealed\s+(?:Desecrated\s+)?|Desecrated\s+)(Prefix|Suffix|Modifier)(?:\s+Modifier)?$/i;

const STATE_LINES = new Set([
  'corrupted',
  'double corrupted',
  'twice corrupted',
  'mirrored',
  'sanctified',
  'unidentified',
  'fractured item',
  'desecrated',
  'split',
]);

const VALID_ITEM_CLASS_HEADER_REGEX = /^Item Class:\s*\S+/i;
const VALID_RARITY_HEADER_REGEX =
  /^Rarity:\s*(?:Normal|Magic|Rare|Unique|Currency|Gem|Quest)\s*$/i;

export class InvalidPoE2ItemError extends Error {
  constructor(
    message = 'Copied content is not a valid Path of Exile 2 item.',
  ) {
    super(message);
    this.name = 'InvalidPoE2ItemError';
  }
}

/**
 * Checks whether raw clipboard text matches the structural header of a Path of Exile 2 item.
 * Rejects arbitrary prose/prompts (e.g. "Lis docs/STATE.md...") before any Trade2 query can run.
 */
export function isValidPoE2ItemText(rawText: string): boolean {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return false;
  }
  const firstSection = normalized.split(/\n-{4,}\n/)[0] ?? '';
  const headerLines = firstSection
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (headerLines.length === 0) {
    return false;
  }
  const hasItemClass = headerLines.some((l) => VALID_ITEM_CLASS_HEADER_REGEX.test(l));
  const hasRarity = headerLines.some((l) => VALID_RARITY_HEADER_REGEX.test(l));
  if (!hasItemClass && !hasRarity) {
    return false;
  }
  // Every valid PoE2 item header contains at least the Item Class/Rarity line plus a name/type line.
  return headerLines.length >= 2;
}

export function normalizeItemCategory(itemClass: string, rarity: ItemRarity, typeLine: string): string {
  const key = itemClass.trim().toLowerCase();
  const mapped = ITEM_CLASS_TO_CATEGORY[key];
  if (mapped === 'currency.socketable') {
    if (/\bsoul core\b/i.test(typeLine)) return 'currency.soulcore';
    if (/\brune\b/i.test(typeLine)) return 'currency.rune';
    if (/\bidol\b/i.test(typeLine)) return 'currency.idol';
    return 'currency.socketable';
  }
  if (mapped === 'map.fragment' || mapped === 'map') {
    if (/\bwaystone\b/i.test(typeLine)) return 'map.waystone';
    if (/\bbarya\b/i.test(typeLine)) return 'map.barya';
    if (/\bultimatum\b/i.test(typeLine)) return 'map.ultimatum';
    if (/\bbreachstone\b/i.test(typeLine)) return 'map.breachstone';
    if (/\blogbook\b/i.test(typeLine)) return 'map.logbook';
    if (/\btablet\b/i.test(typeLine)) return 'map.tablet';
    return mapped;
  }
  if (mapped) {
    return mapped;
  }
  if (/\buncut\s+support\s+gem\b/i.test(typeLine)) return 'gem.supportgem';
  if (/\buncut\s+(?:skill|spirit)\s+gem\b/i.test(typeLine)) return 'gem.activegem';
  if (/\bcharm\b/i.test(typeLine)) return 'flask.charm';
  if (/\brelic\b/i.test(typeLine) && !/\bkey\b/i.test(typeLine)) return 'sanctum.relic';
  if (/\bwombgift\b/i.test(typeLine)) return 'wombgift';
  if (/\bbarya\b/i.test(typeLine)) return 'map.barya';
  if (/\binscribed\s+ultimatum\b/i.test(typeLine)) return 'map.ultimatum';
  if (/\blogbook\b/i.test(typeLine)) return 'map.logbook';
  if (/\btablet\b/i.test(typeLine)) return 'map.tablet';
  if (/\bbreachstone\b/i.test(typeLine)) return 'map.breachstone';
  if (/\bomen\s+of\b/i.test(typeLine)) return 'currency.omen';
  if (
    /\b(?:an\s+audience\s+with\s+the\s+king|head\s+of\s+the\s+king|call\s+of\s+the\s+shadows|reliquary\s+key)\b/i.test(
      typeLine,
    )
  ) {
    return 'map.bosskey';
  }
  if (rarity === 'Currency') {
    if (/\bomen\b/i.test(typeLine)) return 'currency.omen';
    if (/\bsoul core\b/i.test(typeLine)) return 'currency.soulcore';
    if (/\brune\b/i.test(typeLine)) return 'currency.rune';
    return 'currency';
  }
  if (rarity === 'Gem') {
    return /support/i.test(typeLine) ? 'gem.supportgem' : 'gem.activegem';
  }
  if (/waystone/i.test(typeLine)) {
    return 'map.waystone';
  }
  return 'unknown';
}

function parseNumberList(raw: string): number[] {
  const matches = raw.match(/[+-]?\d+(?:,\d{3})*(?:\.\d+)?/g);
  if (!matches) {
    return [];
  }
  return matches.map((m) => Number(m.replace(/,/g, ''))).filter(Number.isFinite);
}

function parseDamageRanges(raw: string): DamageRange[] {
  const ranges: DamageRange[] = [];
  const regex = /(\d+(?:,\d{3})*(?:\.\d+)?)\s*-\s*(\d+(?:,\d{3})*(?:\.\d+)?)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(raw)) !== null) {
    const min = Number(match[1]!.replace(/,/g, ''));
    const max = Number(match[2]!.replace(/,/g, ''));
    if (Number.isFinite(min) && Number.isFinite(max)) {
      ranges.push({ min, max });
    }
  }
  return ranges;
}

interface ParsedDecorator {
  section: StatSectionCategory;
  affixType?: AffixType;
  modifierName?: string;
  tier?: ModTierInfo;
  tags: string[];
}

function parseDecoratorLine(line: string): ParsedDecorator | null {
  const m = DECORATOR_LINE_REGEX.exec(line.trim());
  if (!m) {
    return null;
  }
  const inner = m[1]!.trim();
  const dashSplit = inner.split(/\s+[—–-]{1,2}\s+/);
  const left = dashSplit[0] ?? inner;
  const tagsPart = dashSplit.length > 1 ? dashSplit.slice(1).join(', ') : '';

  const tags = tagsPart
    .split(',')
    .map((t) => t.trim())
    .filter((t) => t.length > 0);

  const leftHeader = left.replace(/"[^"]*"/g, ' ');

  let section: StatSectionCategory = 'explicit';
  if (/\bfractured\b/i.test(leftHeader)) {
    section = 'fractured';
  } else if (/\bdesecrated\b/i.test(leftHeader)) {
    section = 'desecrated';
  } else if (/\bcrafted\b/i.test(leftHeader)) {
    section = 'crafted';
  } else if (/\bimplicit\b/i.test(leftHeader)) {
    section = 'implicit';
  } else if (/\benchant\b/i.test(leftHeader)) {
    section = 'enchant';
  } else if (/\b(?:rune|augment)\b/i.test(leftHeader)) {
    section = 'rune';
  } else if (/\bsanctum\b/i.test(leftHeader)) {
    section = 'sanctum';
  } else if (/\bskill\b/i.test(leftHeader)) {
    section = 'skill';
  }

  let affixType: AffixType | undefined;
  if (/\bprefix\b/i.test(leftHeader)) {
    affixType = 'prefix';
  } else if (/\bsuffix\b/i.test(leftHeader)) {
    affixType = 'suffix';
  }

  const nameMatch = QUOTED_NAME_REGEX.exec(left);
  const tierMatch = TIER_REGEX.exec(left);

  const result: ParsedDecorator = {
    section,
    tags,
  };
  if (affixType !== undefined) {
    result.affixType = affixType;
  }
  if (nameMatch?.[1] !== undefined) {
    result.modifierName = nameMatch[1];
  }
  if (tierMatch?.[1] !== undefined) {
    result.tier = {
      current: Number(tierMatch[1]),
      max: 1,
    };
  }
  return result;
}

function parseHeaderSection(lines: string[]): {
  itemClass: string;
  rarity: ItemRarity;
  name?: string;
  typeLine: string;
} {
  let itemClass = 'Unknown';
  let rarity: ItemRarity = 'Unknown';
  const remaining: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }
    if (/^Item Class:\s*/i.test(line)) {
      itemClass = line.replace(/^Item Class:\s*/i, '').trim();
    } else if (/^Rarity:\s*/i.test(line)) {
      const r = line.replace(/^Rarity:\s*/i, '').trim().toLowerCase();
      if (r === 'normal') rarity = 'Normal';
      else if (r === 'magic') rarity = 'Magic';
      else if (r === 'rare') rarity = 'Rare';
      else if (r === 'unique') rarity = 'Unique';
      else if (r === 'currency') rarity = 'Currency';
      else if (r === 'gem') rarity = 'Gem';
      else if (r === 'quest') rarity = 'Quest';
    } else {
      remaining.push(line);
    }
  }

  let name: string | undefined;
  let typeLine = '';
  if (remaining.length >= 2 && (rarity === 'Rare' || rarity === 'Unique')) {
    name = remaining[0];
    typeLine = remaining.slice(1).join(' ');
  } else if (remaining.length >= 1) {
    typeLine = remaining[0]!;
  }

  const header: {
    itemClass: string;
    rarity: ItemRarity;
    name?: string;
    typeLine: string;
  } = {
    itemClass,
    rarity,
    typeLine,
  };
  if (name !== undefined) {
    header.name = name;
  }
  return header;
}

function tryParseRequirements(lines: string[], req: ItemRequirements): boolean {
  let matchedAny = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (/^Requires:\s*/i.test(line)) {
      matchedAny = true;
      const body = line.replace(/^Requires:\s*/i, '');
      const levelM = /Level\s+(\d+)/i.exec(body);
      const strM = /(\d+)(?:\s*\(unmet\))?\s*Str/i.exec(body);
      const dexM = /(\d+)(?:\s*\(unmet\))?\s*Dex/i.exec(body);
      const intM = /(\d+)(?:\s*\(unmet\))?\s*Int/i.exec(body);
      if (levelM?.[1]) req.level = Number(levelM[1]);
      if (strM?.[1]) req.str = Number(strM[1]);
      if (dexM?.[1]) req.dex = Number(dexM[1]);
      if (intM?.[1]) req.int = Number(intM[1]);
    } else if (/^Requirements:\s*$/i.test(line)) {
      matchedAny = true;
    } else if (/^Level:\s*(\d+)/i.test(line) && matchedAny) {
      req.level = Number(/^Level:\s*(\d+)/i.exec(line)![1]);
    } else if (/^Str:\s*(\d+)/i.test(line) && matchedAny) {
      req.str = Number(/^Str:\s*(\d+)/i.exec(line)![1]);
    } else if (/^Dex:\s*(\d+)/i.test(line) && matchedAny) {
      req.dex = Number(/^Dex:\s*(\d+)/i.exec(line)![1]);
    } else if (/^Int:\s*(\d+)/i.test(line) && matchedAny) {
      req.int = Number(/^Int:\s*(\d+)/i.exec(line)![1]);
    }
  }
  return matchedAny;
}

function tryParsePropertiesSection(
  lines: string[],
  props: ItemProperties,
  state: {
    itemLevel?: number;
    stackSize?: StackSize;
    sockets?: ItemSockets;
    note?: string;
    states: ItemStates;
  },
): boolean {
  let consumedMetadata = false;

  for (const raw of lines) {
    const line = raw.trim();
    const lower = line.toLowerCase();

    if (STATE_LINES.has(lower)) {
      consumedMetadata = true;
      if (lower === 'corrupted') state.states.corrupted = true;
      else if (lower === 'double corrupted' || lower === 'twice corrupted') {
        state.states.doubleCorrupted = true;
        state.states.corrupted = true;
      } else if (lower === 'mirrored') state.states.mirrored = true;
      else if (lower === 'sanctified') state.states.sanctified = true;
      else if (lower === 'unidentified') state.states.unidentified = true;
      else if (lower === 'fractured item') state.states.fractured = true;
      else if (lower === 'desecrated') state.states.desecrated = true;
      continue;
    }

    if (/^Item Level:\s*(\d+)/i.test(line)) {
      state.itemLevel = Number(/^Item Level:\s*(\d+)/i.exec(line)![1]);
      consumedMetadata = true;
    } else if (/^Stack Size:\s*/i.test(line)) {
      const m = /Stack Size:\s*([\d,]+)(?:\s*\/\s*([\d,]+))?/i.exec(line);
      if (m) {
        const current = Number(m[1]!.replace(/,/g, ''));
        const max = m[2] ? Number(m[2].replace(/,/g, '')) : current;
        state.stackSize = {
          current,
          max,
        };
      }
      consumedMetadata = true;
    } else if (/^Sockets:\s*/i.test(line)) {
      const rawSockets = line.replace(/^Sockets:\s*/i, '').trim();
      const tokens = rawSockets.split(/[\s-]+/).filter(Boolean);
      const runeSockets = tokens.filter((t) => t.toUpperCase() === 'S').length;
      const gemSockets = tokens.length - runeSockets;
      state.sockets = { raw: rawSockets, runeSockets, gemSockets };
      consumedMetadata = true;
    } else if (/^Note:\s*/i.test(line)) {
      state.note = line.replace(/^Note:\s*/i, '').trim();
      consumedMetadata = true;
    } else if (/^Quality:\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) {
        props.quality = nums[0];
        props.qualityAugmented = /\(augmented\)/i.test(line);
      }
      consumedMetadata = true;
    } else if (/^Armour:\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) props.armour = nums[0];
      consumedMetadata = true;
    } else if (/^Evasion Rating:\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) props.evasionRating = nums[0];
      consumedMetadata = true;
    } else if (/^Energy Shield:\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) props.energyShield = nums[0];
      consumedMetadata = true;
    } else if (/^(?:Runic )?Ward:\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) props.ward = nums[0];
      consumedMetadata = true;
    } else if (/^Block chance:\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) props.blockChance = nums[0];
      consumedMetadata = true;
    } else if (/^Spirit:\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) props.spirit = nums[0];
      consumedMetadata = true;
    } else if (/^Physical Damage:\s*/i.test(line)) {
      const ranges = parseDamageRanges(line);
      if (ranges[0]) props.physicalDamage = ranges[0];
      consumedMetadata = true;
    } else if (/^(?:Elemental|Fire|Cold|Lightning) Damage:\s*/i.test(line)) {
      const ranges = parseDamageRanges(line);
      props.elementalDamages.push(...ranges);
      consumedMetadata = true;
    } else if (/^Chaos Damage:\s*/i.test(line)) {
      const ranges = parseDamageRanges(line);
      if (ranges[0]) props.chaosDamage = ranges[0];
      consumedMetadata = true;
    } else if (/^Attacks per Second:\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) props.attacksPerSecond = nums[0];
      consumedMetadata = true;
    } else if (/^Critical (?:Hit|Strike) Chance:\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) props.criticalStrikeChance = nums[0];
      consumedMetadata = true;
    } else if (/^Reload Time:\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) props.reloadTime = nums[0];
      consumedMetadata = true;
    } else if (/^(?:Waystone|Map) Tier:\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) props.waystoneTier = nums[0];
      consumedMetadata = true;
    } else if (/^(?:Area|Monster) Level:\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) props.areaLevel = nums[0];
      consumedMetadata = true;
    } else if (/^Waystone Drop Chance:\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) props.waystoneDropChance = nums[0];
      consumedMetadata = true;
    } else if (/^Revives(?: Available)?:\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) props.revives = nums[0];
      consumedMetadata = true;
    } else if (/^(?:Magic Monsters|Monster Effectiveness):\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) props.magicMonsters = nums[0];
      consumedMetadata = true;
    } else if (/^(?:Rare Monsters|Monster Rarity):\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) props.rareMonsters = nums[0];
      consumedMetadata = true;
    } else if (/^Item Rarity:\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) props.itemRarity = nums[0];
      consumedMetadata = true;
    } else if (/^Item Quantity:\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) props.itemQuantity = nums[0];
      consumedMetadata = true;
    } else if (/^(?:Monster )?Pack Size:\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) props.packSize = nums[0];
      consumedMetadata = true;
    } else if (/^Deliri(?:um|ous):\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) props.deliriumPct = nums[0];
      consumedMetadata = true;
    } else if (/^Number of Trials:\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) props.numberOfTrials = nums[0];
      consumedMetadata = true;
    } else if (/^(?:Uses?\s+Remaining|Maps?\s+in\s+Range):\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) props.tabletUses = nums[0];
      consumedMetadata = true;
    } else if (/^(\d+)\s+(?:uses?\s+remaining|Maps?\s+in\s+Range)\b/i.test(line)) {
      const m = /^(\d+)\s+(?:uses?\s+remaining|Maps?\s+in\s+Range)\b/i.exec(line);
      if (m?.[1]) props.tabletUses = Number(m[1]);
      consumedMetadata = true;
    } else if (/^(?:Challenge|Trial|Fate):\s*(Victorious|Cowardly|Deadly)\b/i.test(line)) {
      const m = /^(?:Challenge|Trial|Fate):\s*(Victorious|Cowardly|Deadly)\b/i.exec(line);
      if (m?.[1]) {
        const cap = m[1][0]!.toUpperCase() + m[1].slice(1).toLowerCase();
        props.ultimatumHint = cap as 'Victorious' | 'Cowardly' | 'Deadly';
      }
      consumedMetadata = true;
    } else if (/^Level:\s*/i.test(line)) {
      const nums = parseNumberList(line);
      if (nums[0] !== undefined) props.gemLevel = nums[0];
      consumedMetadata = true;
    }
  }

  return consumedMetadata;
}

function isNonModSection(lines: string[]): boolean {
  if (lines.length === 0) {
    return true;
  }
  return lines.every((line) => {
    const lower = line.trim().toLowerCase();
    if (!lower) return true;
    if (STATE_LINES.has(lower)) return true;
    return NON_MOD_PREFIXES.some((p) => lower.startsWith(p));
  });
}

function computeRollInfo(match: StatMatch | null): ModRollInfo | undefined {
  if (!match || match.values.length === 0) {
    return undefined;
  }
  const bounded = match.values.filter(
    (v): v is { value: number; min: number; max: number } =>
      v.min !== null && v.max !== null,
  );
  if (bounded.length === 0) {
    return undefined;
  }

  const variable = bounded.filter((v) => v.max !== v.min);
  if (variable.length === 0) {
    const first = bounded[0]!;
    return {
      percentage: 1,
      min: first.min,
      max: first.max,
      isFixed: true,
    };
  }

  let sumPct = 0;
  for (const v of variable) {
    const rawPct = (v.value - v.min) / (v.max - v.min);
    sumPct += Math.min(1, Math.max(0, rawPct));
  }
  const first = variable[0]!;
  return {
    percentage: sumPct / variable.length,
    min: first.min,
    max: first.max,
    isFixed: false,
  };
}

export function computeNormalizedProperties(
  props: ItemProperties,
  states: ItemStates,
): NormalizedItemProperties {
  const targetQuality = 20;
  const isQualityLocked =
    states.corrupted || states.doubleCorrupted || states.mirrored || states.sanctified;
  const hasScalableStats =
    props.physicalDamage !== undefined ||
    props.armour !== undefined ||
    props.evasionRating !== undefined ||
    props.energyShield !== undefined ||
    props.ward !== undefined;

  const canNormalizeQuality =
    !isQualityLocked && hasScalableStats && props.quality < targetQuality;

  // PoE 2 Quality is a multiplicative ("more") multiplier on local physical damage and defences
  const qualityScaleFactor = canNormalizeQuality
    ? (1 + targetQuality / 100) / (1 + props.quality / 100)
    : 1;

  const norm: NormalizedItemProperties = {
    quality: props.quality,
    targetQuality,
    canNormalizeQuality,
    qualityScaleFactor,
  };

  if (props.armour !== undefined) {
    norm.armour = props.armour;
    norm.normalizedArmour = Math.round(props.armour * qualityScaleFactor);
  }
  if (props.evasionRating !== undefined) {
    norm.evasionRating = props.evasionRating;
    norm.normalizedEvasionRating = Math.round(props.evasionRating * qualityScaleFactor);
  }
  if (props.energyShield !== undefined) {
    norm.energyShield = props.energyShield;
    norm.normalizedEnergyShield = Math.round(props.energyShield * qualityScaleFactor);
  }
  if (props.ward !== undefined) {
    norm.ward = props.ward;
    norm.normalizedWard = Math.round(props.ward * qualityScaleFactor);
  }
  if (props.blockChance !== undefined) {
    norm.blockChance = props.blockChance;
  }
  if (props.spirit !== undefined) {
    norm.spirit = props.spirit;
  }
  if (props.attacksPerSecond !== undefined) {
    norm.attacksPerSecond = props.attacksPerSecond;
  }
  if (props.criticalStrikeChance !== undefined) {
    norm.criticalStrikeChance = props.criticalStrikeChance;
  }

  const aps = props.attacksPerSecond;
  if (aps !== undefined && aps > 0) {
    let pdps = 0;
    let normalizedPdps = 0;
    let edps = 0;
    let cdps = 0;

    if (props.physicalDamage) {
      const avgPhys = (props.physicalDamage.min + props.physicalDamage.max) / 2;
      pdps = round2(avgPhys * aps);
      normalizedPdps = round2(avgPhys * qualityScaleFactor * aps);
      norm.pdps = pdps;
      norm.normalizedPdps = normalizedPdps;
    }

    if (props.elementalDamages.length > 0) {
      let avgElemSum = 0;
      for (const r of props.elementalDamages) {
        avgElemSum += (r.min + r.max) / 2;
      }
      edps = round2(avgElemSum * aps);
      norm.edps = edps;
    }

    if (props.chaosDamage) {
      const avgChaos = (props.chaosDamage.min + props.chaosDamage.max) / 2;
      cdps = round2(avgChaos * aps);
      norm.cdps = cdps;
    }

    if (pdps > 0 || edps > 0 || cdps > 0) {
      norm.totalDps = round2(pdps + edps + cdps);
      norm.normalizedTotalDps = round2(normalizedPdps + edps + cdps);
    }
  }

  return norm;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Item categories strictly limited to Magic rarity (1 Prefix / 1 Suffix max) in PoE2.
 */
export const MAGIC_ONLY_AFFIX_CATEGORIES: ReadonlySet<string> = new Set([
  'sanctum.relic',
  'flask',
  'flask.life',
  'flask.mana',
  'flask.charm',
]);

/**
 * Returns the maximum number of prefix and suffix slots for a given PoE2 item category and rarity.
 */
export function getMaxAffixSlots(
  category: string,
  rarity: ItemRarity,
): { maxPrefixes: number; maxSuffixes: number } {
  if (rarity !== 'Rare' && rarity !== 'Magic') {
    return { maxPrefixes: 0, maxSuffixes: 0 };
  }
  if (MAGIC_ONLY_AFFIX_CATEGORIES.has(category)) {
    return { maxPrefixes: 1, maxSuffixes: 1 };
  }
  if (rarity === 'Magic') {
    return { maxPrefixes: 1, maxSuffixes: 1 };
  }
  if (category === 'jewel') {
    return { maxPrefixes: 2, maxSuffixes: 2 };
  }
  return { maxPrefixes: 3, maxSuffixes: 3 };
}

function isCountableAffixMod(mod: ParsedMod, category: string): boolean {
  if (
    mod.section === 'explicit' ||
    mod.section === 'fractured' ||
    mod.section === 'desecrated' ||
    mod.section === 'crafted'
  ) {
    return true;
  }
  return mod.section === 'sanctum' && category === 'sanctum.relic';
}

function computeAffixCounts(
  rarity: ItemRarity,
  category: string,
  mods: ParsedMod[],
  hasDecorators: boolean,
  extraSlots: Array<{ affixGroupId: number; affixType: AffixType }> = [],
): AffixCounts {
  const { maxPrefixes: baseMaxPrefixes, maxSuffixes: baseMaxSuffixes } = getMaxAffixSlots(
    category,
    rarity,
  );

  const seenGroups = new Set<number>();
  let prefixes = 0;
  let suffixes = 0;
  let explicitGroupCount = 0;

  for (const mod of mods) {
    if (!isCountableAffixMod(mod, category)) {
      continue;
    }
    if (seenGroups.has(mod.affixGroupId)) {
      continue;
    }
    seenGroups.add(mod.affixGroupId);
    explicitGroupCount++;

    if (mod.affixType === 'prefix') {
      prefixes++;
    } else if (mod.affixType === 'suffix') {
      suffixes++;
    }
  }

  // Stacked double-affix decorator headers (e.g. PoE2 merging two same-stat prefixes onto one line)
  for (const slot of extraSlots) {
    if (seenGroups.has(slot.affixGroupId)) {
      continue;
    }
    seenGroups.add(slot.affixGroupId);
    explicitGroupCount++;
    if (slot.affixType === 'prefix') {
      prefixes++;
    } else if (slot.affixType === 'suffix') {
      suffixes++;
    }
  }

  // Corrupted Rare Waystones can hold up to 8 mods (4P/4S) instead of the standard 3P/3S.
  const isCorruptedEightModWaystone =
    category === 'map.waystone' &&
    rarity === 'Rare' &&
    (prefixes > baseMaxPrefixes || suffixes > baseMaxSuffixes || explicitGroupCount > 6);
  const maxPrefixes = isCorruptedEightModWaystone ? Math.max(4, prefixes) : baseMaxPrefixes;
  const maxSuffixes = isCorruptedEightModWaystone ? Math.max(4, suffixes) : baseMaxSuffixes;
  const maxTotal = maxPrefixes + maxSuffixes;

  let unclassifiedGroups = Math.max(0, explicitGroupCount - (prefixes + suffixes));

  // On strictly 1P/1S items (Magic gear, Relics, Flasks, Charms), 2 explicit affix groups
  // unambiguously occupy 1 Prefix and 1 Suffix even when P/S decorators are absent.
  if (
    maxPrefixes === 1 &&
    maxSuffixes === 1 &&
    explicitGroupCount >= maxTotal &&
    unclassifiedGroups > 0
  ) {
    if (prefixes < maxPrefixes) {
      const add = Math.min(maxPrefixes - prefixes, unclassifiedGroups);
      prefixes += add;
      unclassifiedGroups -= add;
    }
    if (suffixes < maxSuffixes && unclassifiedGroups > 0) {
      const add = Math.min(maxSuffixes - suffixes, unclassifiedGroups);
      suffixes += add;
      unclassifiedGroups -= add;
    }
  }

  const isAtOrOverTotalCap = maxTotal > 0 && explicitGroupCount >= maxTotal;
  const hasUnknownSide = unclassifiedGroups > 0;
  const estimated =
    !isAtOrOverTotalCap &&
    explicitGroupCount > 0 &&
    ((!hasDecorators && prefixes === 0 && suffixes === 0) || hasUnknownSide);

  const totalAffixes = Math.max(prefixes + suffixes, explicitGroupCount);
  const emptyAffixes = Math.max(0, maxTotal - totalAffixes);

  const canComputeSideEmpties =
    maxTotal > 0 && !isAtOrOverTotalCap && !hasUnknownSide && hasDecorators;
  const emptyPrefixes = canComputeSideEmpties ? Math.max(0, maxPrefixes - prefixes) : 0;
  const emptySuffixes = canComputeSideEmpties ? Math.max(0, maxSuffixes - suffixes) : 0;

  return {
    prefixes,
    suffixes,
    maxPrefixes,
    maxSuffixes,
    emptyPrefixes,
    emptySuffixes,
    totalAffixes,
    emptyAffixes,
    estimated,
  };
}

/**
 * Parses raw PoE2 clipboard text (`Ctrl+Alt+C` with decorators/ranges or simple `Ctrl+C`)
 * into a structured, mechanically enriched `ParsedItem`.
 */
export function parsePoE2Item(rawText: string, statMatcher: StatMatcher): ParsedItem {
  const normalizedRaw = rawText.replace(/\r\n/g, '\n').trim();
  if (!isValidPoE2ItemText(normalizedRaw)) {
    throw new InvalidPoE2ItemError();
  }
  const sections = normalizedRaw
    .split(/\n-{4,}\n/)
    .map((sec) =>
      sec
        .split('\n')
        .map((l) => l.trimEnd())
        .filter((l) => l.trim().length > 0),
    )
    .filter((sec) => sec.length > 0);

  const header = parseHeaderSection(sections[0] ?? []);
  const category = normalizeItemCategory(header.itemClass, header.rarity, header.typeLine);
  const isUnique = header.rarity === 'Unique';

  const properties: ItemProperties = {
    quality: 0,
    qualityAugmented: false,
    elementalDamages: [],
  };
  const requirements: ItemRequirements = {};
  const metaState: {
    itemLevel?: number;
    stackSize?: StackSize;
    sockets?: ItemSockets;
    note?: string;
    states: ItemStates;
  } = {
    states: {
      corrupted: false,
      doubleCorrupted: false,
      mirrored: false,
      sanctified: false,
      unidentified: false,
      fractured: false,
      desecrated: false,
    },
  };

  let hasAdvancedDecorators = false;
  let nextAffixGroupId = 1;
  const mods: ParsedMod[] = [];
  const extraAffixSlots: Array<{ affixGroupId: number; affixType: AffixType }> = [];
  const unparsedLines: string[] = [];

  for (let sIdx = 1; sIdx < sections.length; sIdx++) {
    const lines = sections[sIdx]!;
    const hasDecoratorsInSection = lines.some((l) => DECORATOR_LINE_REGEX.test(l.trim()));

    if (hasDecoratorsInSection) {
      hasAdvancedDecorators = true;
      // Group lines under each `{ ... }` decorator block
      interface DecoratorBlock {
        decorator: ParsedDecorator;
        lines: string[];
      }
      const blocks: DecoratorBlock[] = [];
      let currentBlock: DecoratorBlock | null = null;

      for (const line of lines) {
        const parsedDec = parseDecoratorLine(line);
        if (parsedDec) {
          currentBlock = { decorator: parsedDec, lines: [] };
          blocks.push(currentBlock);
        } else if (currentBlock) {
          currentBlock.lines.push(line);
        } else {
          const standaloneUnrevealed = UNREVEALED_DESECRATED_REGEX.exec(line.trim());
          if (standaloneUnrevealed) {
            metaState.states.desecrated = true;
            const groupId = nextAffixGroupId++;
            const inferredAffix = standaloneUnrevealed[1]!.toLowerCase();
            const mod: ParsedMod = {
              id: `mod:${groupId}:0`,
              affixGroupId: groupId,
              section: 'desecrated',
              tags: [],
              rawText: line.trim(),
              statMatch: null,
              unmet: false,
              unrevealed: true,
            };
            if (inferredAffix === 'prefix' || inferredAffix === 'suffix') {
              mod.affixType = inferredAffix;
            }
            mods.push(mod);
          } else {
            unparsedLines.push(line);
          }
        }
      }

      const decoratorGroupIds = new Map<string, number>();
      for (const block of blocks) {
        const dec = block.decorator;
        const hasNamedTier = Boolean(dec.affixType && dec.modifierName && dec.tier?.current !== undefined);
        const dedupeKey = hasNamedTier
          ? `${dec.affixType}|${dec.modifierName!.toLowerCase()}|${dec.tier!.current}`
          : null;
        let groupId: number;
        if (dedupeKey && decoratorGroupIds.has(dedupeKey)) {
          groupId = decoratorGroupIds.get(dedupeKey)!;
        } else {
          groupId = nextAffixGroupId++;
          if (dedupeKey) decoratorGroupIds.set(dedupeKey, groupId);
        }
        let blockSection = block.decorator.section;
        if (blockSection === 'explicit') {
          for (const blockLine of block.lines) {
            const { suffixCategory } = stripTrailingModSuffixes(blockLine);
            if (suffixCategory && suffixCategory !== 'explicit') {
              blockSection = suffixCategory;
              break;
            }
          }
          if (blockSection === 'explicit' && category === 'sanctum.relic') {
            blockSection = 'sanctum';
          }
        }
        if (blockSection === 'fractured') metaState.states.fractured = true;
        if (blockSection === 'desecrated') metaState.states.desecrated = true;

        const matchedEntries = statMatcher.matchSectionLines(block.lines, {
          sectionCategory: blockSection,
          itemCategory: category,
        });

        if (
          matchedEntries.length === 0 &&
          hasNamedTier &&
          dec.affixType &&
          (blockSection === 'explicit' ||
            blockSection === 'fractured' ||
            blockSection === 'desecrated' ||
            blockSection === 'crafted' ||
            (blockSection === 'sanctum' && category === 'sanctum.relic'))
        ) {
          extraAffixSlots.push({ affixGroupId: groupId, affixType: dec.affixType });
        }

        for (const entry of matchedEntries) {
          const rawBlock = entry.rawLines.join('\n');
          const trimmedBlock = rawBlock.trim();
          const { unmet, suffixCategory } = stripTrailingModSuffixes(
            entry.rawLines[entry.rawLines.length - 1] ?? '',
          );
          const roll = computeRollInfo(entry.match);
          const unrevealedMatch = UNREVEALED_DESECRATED_REGEX.exec(trimmedBlock);
          const effectiveSection: StatSectionCategory = unrevealedMatch
            ? 'desecrated'
            : blockSection === 'explicit' && suffixCategory
              ? suffixCategory
              : blockSection;
          if (effectiveSection === 'fractured') metaState.states.fractured = true;
          if (effectiveSection === 'desecrated') metaState.states.desecrated = true;

          const mod: ParsedMod = {
            id: `mod:${groupId}:${entry.lineStart}`,
            affixGroupId: groupId,
            section: effectiveSection,
            tags: block.decorator.tags,
            rawText: stripPoE2GlossaryMarkup(rawBlock),
            statMatch: unrevealedMatch ? null : entry.match,
            unmet,
          };
          if (unrevealedMatch) {
            metaState.states.desecrated = true;
            mod.unrevealed = true;
            const inferredAffix = unrevealedMatch[1]!.toLowerCase();
            if (inferredAffix === 'prefix' || inferredAffix === 'suffix') {
              mod.affixType = inferredAffix;
            }
          }
          if (block.decorator.affixType !== undefined) mod.affixType = block.decorator.affixType;
          if (block.decorator.modifierName !== undefined) mod.modifierName = block.decorator.modifierName;
          if (block.decorator.tier !== undefined && !unrevealedMatch) mod.tier = block.decorator.tier;
          if (roll !== undefined && !unrevealedMatch) mod.roll = roll;
          mods.push(mod);
        }
      }
      continue;
    }

    // Flask / Charm base properties & inherent effects (e.g. "Lasts 3 Seconds", "Your speed is unaffected by Slows")
    if (category.startsWith('flask') && lines.some((l) => FLASK_METRIC_LINE_REGEX.test(l.trim()))) {
      tryParsePropertiesSection(lines, properties, metaState);
      const inherent = lines
        .map((l) => l.trim())
        .filter((l) => {
          if (!l || FLASK_METRIC_LINE_REGEX.test(l)) return false;
          const lower = l.toLowerCase();
          if (STATE_LINES.has(lower)) return false;
          return !NON_MOD_PREFIXES.some((p) => lower.startsWith(p));
        });
      if (inherent.length > 0) {
        properties.inherentEffects = [...(properties.inherentEffects ?? []), ...inherent];
      }
      continue;
    }

    // Non-decorator section: check requirements, properties/states, or simple Ctrl+C mods
    if (tryParseRequirements(lines, requirements)) {
      continue;
    }

    const hadProperties = tryParsePropertiesSection(lines, properties, metaState);
    if (hadProperties && isNonModSection(lines)) {
      continue;
    }

    // Filter out non-mod lines if section mixed metadata + mods (rare, e.g. Note/Corrupted)
    const candidateModLines = lines.filter((line) => {
      const lower = line.trim().toLowerCase();
      if (STATE_LINES.has(lower)) return false;
      return !NON_MOD_PREFIXES.some((p) => lower.startsWith(p));
    });

    if (candidateModLines.length === 0) {
      continue;
    }

    // Group consecutive lines by trailing suffix category (`implicit`, `enchant`, `rune`, etc.)
    interface SimpleGroup {
      section: StatSectionCategory;
      lines: string[];
    }
    const groups: SimpleGroup[] = [];

    for (const line of candidateModLines) {
      const unrevealedMatch = UNREVEALED_DESECRATED_REGEX.exec(line.trim());
      if (unrevealedMatch) {
        metaState.states.desecrated = true;
        const groupId = nextAffixGroupId++;
        const inferredAffix = unrevealedMatch[1]!.toLowerCase();
        const mod: ParsedMod = {
          id: `mod:${groupId}:0`,
          affixGroupId: groupId,
          section: 'desecrated',
          tags: [],
          rawText: line.trim(),
          statMatch: null,
          unmet: false,
          unrevealed: true,
        };
        if (inferredAffix === 'prefix' || inferredAffix === 'suffix') {
          mod.affixType = inferredAffix;
        }
        mods.push(mod);
        continue;
      }

      const { suffixCategory } = stripTrailingModSuffixes(line);
      let inferredSection: StatSectionCategory = suffixCategory ?? 'explicit';
      if (!suffixCategory) {
        if (category === 'sanctum.relic') {
          inferredSection = 'sanctum';
        } else if (/^Grants Skill:/i.test(line.trim())) {
          inferredSection = 'skill';
        }
      }

      if (inferredSection === 'fractured') metaState.states.fractured = true;
      if (inferredSection === 'desecrated') metaState.states.desecrated = true;

      const lastGroup = groups[groups.length - 1];
      if (lastGroup && lastGroup.section === inferredSection) {
        lastGroup.lines.push(line);
      } else {
        groups.push({ section: inferredSection, lines: [line] });
      }
    }

    for (const group of groups) {
      const matchedEntries = statMatcher.matchSectionLines(group.lines, {
        sectionCategory: group.section,
        itemCategory: category,
      });

      for (const entry of matchedEntries) {
        if (!entry.match) {
          // Could be Unique flavour text or instructional text in Ctrl+C mode
          unparsedLines.push(...entry.rawLines);
          continue;
        }
        const groupId = nextAffixGroupId++;
        const rawBlock = entry.rawLines.join('\n');
        const { unmet } = stripTrailingModSuffixes(entry.rawLines[entry.rawLines.length - 1] ?? '');
        const roll = computeRollInfo(entry.match);

        const mod: ParsedMod = {
          id: `mod:${groupId}:${entry.lineStart}`,
          affixGroupId: groupId,
          section: group.section,
          tags: [],
          rawText: stripPoE2GlossaryMarkup(rawBlock),
          statMatch: entry.match,
          unmet,
        };
        if (roll !== undefined) mod.roll = roll;
        mods.push(mod);
      }
    }
  }

  // Endgame property fallbacks from typeLine and parsed mods (Waystone tier, Delirium %, Tablet uses, Ultimatum hint)
  if (category === 'map.waystone' && properties.waystoneTier === undefined) {
    const tierMatch = /\(Tier\s+(\d+)\)/i.exec(header.typeLine);
    if (tierMatch?.[1]) {
      properties.waystoneTier = Number(tierMatch[1]);
    }
  }
  if (properties.deliriumPct === undefined) {
    for (const mod of mods) {
      if (mod.statMatch?.baseStatId === 'stat_1715784068' && mod.statMatch.values[0]) {
        properties.deliriumPct = mod.statMatch.values[0].value;
        break;
      }
      const dm = /players in area are (\d+)% delirious/i.exec(mod.rawText);
      if (dm?.[1]) {
        properties.deliriumPct = Number(dm[1]);
        break;
      }
    }
  }
  if (category === 'map.tablet' && properties.tabletUses === undefined) {
    for (const mod of mods) {
      const um = /(\d+)\s+uses?\s+remaining\b/i.exec(mod.rawText) ?? /(\d+)\s+Maps?\s+in\s+Range\b/i.exec(mod.rawText);
      if (um?.[1]) {
        properties.tabletUses = Number(um[1]);
        break;
      }
    }
  }
  if (category === 'map.ultimatum' && properties.ultimatumHint === undefined) {
    const fullLower = normalizedRaw.toLowerCase();
    if (/\bvictorious\b/.test(fullLower)) properties.ultimatumHint = 'Victorious';
    else if (/\bcowardly\b/.test(fullLower)) properties.ultimatumHint = 'Cowardly';
    else if (/\bdeadly\b/.test(fullLower)) properties.ultimatumHint = 'Deadly';
  }

  const normalizedProperties = computeNormalizedProperties(properties, metaState.states);
  const affixCounts = computeAffixCounts(
    header.rarity,
    category,
    mods,
    hasAdvancedDecorators,
    extraAffixSlots,
  );

  const parsed: ParsedItem = {
    rawText: normalizedRaw,
    hasAdvancedDecorators,
    itemClass: header.itemClass,
    category,
    rarity: header.rarity,
    isUnique,
    typeLine: header.typeLine,
    requirements,
    states: metaState.states,
    properties,
    normalizedProperties,
    mods,
    affixCounts,
    unparsedLines,
  };
  if (header.name !== undefined) parsed.name = header.name;
  if (metaState.itemLevel !== undefined) parsed.itemLevel = metaState.itemLevel;
  if (metaState.stackSize !== undefined) parsed.stackSize = metaState.stackSize;
  if (metaState.sockets !== undefined) parsed.sockets = metaState.sockets;
  if (metaState.note !== undefined) parsed.note = metaState.note;

  return parsed;
}
