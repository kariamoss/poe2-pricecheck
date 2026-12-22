import { DEFAULT_CORE_LOCALE, type CoreLocale } from '../i18n.js';

export type CurrencyStoreProfile =
  | 'excellent_store'
  | 'good_store'
  | 'liquid_pivot'
  | 'meta_dependent'
  | 'early_erosion';

export interface CurrencyStorePrior {
  profile: CurrencyStoreProfile;
  /** Short consensus label */
  label: string;
  /** Short 1-line explanation of typical league lifecycle behavior */
  explanation: string;
  /** Concise actionable hint for early/mid league */
  actionHint: string;
}

const PROFILE_META_FR: Record<
  CurrencyStoreProfile,
  { label: string; explanation: string; actionHint: string }
> = {
  excellent_store: {
    label: 'Excellente réserve',
    explanation: 'Monnaie de très haut de gamme qui s’apprécie fortement sur la durée de la ligue.',
    actionHint: 'À conserver',
  },
  good_store: {
    label: 'Très bonne réserve',
    explanation: 'Demande de craft endgame soutenue qui suit ou surperforme la Divine.',
    actionHint: 'À conserver',
  },
  liquid_pivot: {
    label: 'Bonne réserve liquide',
    explanation: 'Actif de référence ou clé de boss à forte liquidité sur tout le cycle.',
    actionHint: 'Pivot fiable',
  },
  meta_dependent: {
    label: 'Dépend du méta',
    explanation: 'Valeur liée aux builds populaires et à la demande de craft du moment.',
    actionHint: 'Surveiller la tendance',
  },
  early_erosion: {
    label: 'S’érode après le début',
    explanation: 'Abondant en cartographie endgame : tend à perdre en valeur face à la Divine.',
    actionHint: 'À convertir tôt',
  },
};

const PROFILE_META_EN: Record<
  CurrencyStoreProfile,
  { label: string; explanation: string; actionHint: string }
> = {
  excellent_store: {
    label: 'Excellent store',
    explanation: 'Ultra high-end currency that appreciates strongly over the league.',
    actionHint: 'Hold',
  },
  good_store: {
    label: 'Strong store',
    explanation: 'Sustained endgame crafting demand that tracks or outperforms Divine Orbs.',
    actionHint: 'Hold',
  },
  liquid_pivot: {
    label: 'Liquid anchor',
    explanation: 'Reference asset or boss key with high liquidity throughout the cycle.',
    actionHint: 'Reliable pivot',
  },
  meta_dependent: {
    label: 'Meta-dependent',
    explanation: 'Value tied to popular builds and current crafting demand.',
    actionHint: 'Watch trend',
  },
  early_erosion: {
    label: 'Loses value early',
    explanation: 'Abundant in endgame mapping; tends to lose value against Divine Orbs.',
    actionHint: 'Convert early',
  },
};

const EXCELLENT_STORE_IDS = new Set([
  'mirror',
  'mirror-of-kalandra',
  'mirror-shard',
  'hinekoras-lock',
  'hinekora-s-lock',
]);

const GOOD_STORE_IDS = new Set([
  // High-end Ritual / crafting omens
  'omen-of-whittling',
  'omen-of-light',
  'omen-of-dextral-erasure',
  'omen-of-sinistral-erasure',
  'omen-of-dextral-annulment',
  'omen-of-sinistral-annulment',
  'omen-of-dextral-exaltation',
  'omen-of-sinistral-exaltation',
  'omen-of-abyssal-echoes',
  'omen-of-chance',
  // High-end crafting orbs
  'fracturing-orb',
  'perfect-chaos-orb',
  'perfect-exalted-orb',
  'perfect-jewellers-orb',
  // High-end Abyss bones & gazes
  'ancient-jawbone',
  'ancient-collarbone',
  'ancient-rib',
  'altered-collarbone',
  'amanamus-gaze',
  'tecrods-gaze',
  'ulamans-gaze',
  'kurgals-gaze',
]);

const LIQUID_PIVOT_IDS = new Set([
  'divine',
  'divine-orb',
  'chaos',
  'chaos-orb',
  'chance',
  'orb-of-chance',
  // Pinnacle boss fragments / keys
  'an-audience-with-the-king',
  'head-of-the-king',
  'simulacrum',
  'breachstone',
  'ancient-crisis-fragment',
  'faded-crisis-fragment',
  'weathered-crisis-fragment',
  'primary-calamity-fragment',
  'secondary-calamity-fragment',
  'tertiary-calamity-fragment',
  'kulemaks-invitation',
  'cowardly-fate',
  'deadly-fate',
  'victorious-fate',
  'origin-spark',
  'origin-cradle',
  'origin-core',
  'seviras-first-signet',
  'seviras-second-signet',
  'seviras-third-signet',
]);

const EARLY_EROSION_IDS = new Set([
  'exalted',
  'exalted-orb',
  'regal',
  'regal-orb',
  'alch',
  'orb-of-alchemy',
  'vaal',
  'vaal-orb',
  'artificers',
  'artificer-s-orb',
  'artificers-orb',
  'lesser-jewellers-orb',
  'greater-jewellers-orb',
  'greater-exalted-orb',
  'greater-regal-orb',
  'greater-orb-of-augmentation',
  'greater-orb-of-transmutation',
  'transmute',
  'orb-of-transmutation',
  'aug',
  'orb-of-augmentation',
  'scrap',
  'whetstone',
  'etcher',
  'bauble',
  'gcp',
  'wisdom',
  'transmutation-shard',
  'regal-shard',
  'chance-shard',
  'artificers-shard',
  // Common small omens
  'omen-of-refreshment',
  'omen-of-gambling',
  'omen-of-resurgence',
  'omen-of-the-sovereign',
  'omen-of-the-liege',
  'omen-of-the-ancients',
  'omen-of-bartering',
  'omen-of-the-blackblooded',
  'omen-of-greater-exaltation',
]);

const META_DEPENDENT_CATEGORIES = new Set([
  'essences',
  'soulcores',
  'delirium',
  'runes',
  'idols',
  'expedition',
  'breach',
  'verisium',
  'forgemarks',
]);

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function makePrior(
  profile: CurrencyStoreProfile,
  locale: CoreLocale,
  customExplanation?: string,
): CurrencyStorePrior {
  const table = locale === 'fr' ? PROFILE_META_FR : PROFILE_META_EN;
  const base = table[profile];
  return {
    profile,
    label: base.label,
    explanation: customExplanation ?? base.explanation,
    actionHint: base.actionHint,
  };
}

export interface CurrencyPriorLookupInput {
  id: string;
  name: string;
  category?: string;
  gemLevel?: number;
  /** Optional current unit value expressed in Divine Orbs (for rare Lineage gem detection) */
  valueInDivine?: number;
}

/**
 * Resolve the PoE2 community consensus value-store prior for an Exchange item.
 */
export function resolveCurrencyPrior(
  input: CurrencyPriorLookupInput,
  locale: CoreLocale = DEFAULT_CORE_LOCALE,
): CurrencyStorePrior {
  const isFr = locale === 'fr';
  const idNorm = input.id.trim().toLowerCase();
  const nameSlug = slugify(input.name);
  const nameLower = input.name.trim().toLowerCase();
  const catLower = (input.category ?? '').trim().toLowerCase();

  // 1. Exact ID / slug lookups
  if (EXCELLENT_STORE_IDS.has(idNorm) || EXCELLENT_STORE_IDS.has(nameSlug)) {
    return makePrior('excellent_store', locale);
  }
  if (GOOD_STORE_IDS.has(idNorm) || GOOD_STORE_IDS.has(nameSlug)) {
    return makePrior('good_store', locale);
  }
  if (LIQUID_PIVOT_IDS.has(idNorm) || LIQUID_PIVOT_IDS.has(nameSlug)) {
    return makePrior('liquid_pivot', locale);
  }
  if (EARLY_EROSION_IDS.has(idNorm) || EARLY_EROSION_IDS.has(nameSlug)) {
    return makePrior('early_erosion', locale);
  }

  // 2. Uncut Gems: Level 20 gems are strong endgame value stores
  if (catLower === 'uncutgems' || /^uncut\b/i.test(nameLower)) {
    const levelFromText = /\b(?:level|lvl)\s*20\b/i.test(nameLower) || /-20$/.test(idNorm);
    if (input.gemLevel === 20 || levelFromText) {
      return makePrior(
        'good_store',
        locale,
        isFr
          ? 'Gemme brute niveau 20 très recherchée en endgame, conserve bien sa valeur en Divines.'
          : 'High-demand level 20 uncut gem that holds value well against Divine Orbs.',
      );
    }
    return makePrior(
      'meta_dependent',
      locale,
      isFr
        ? 'La valeur des gemmes brutes < 20 varie selon le stade de la ligue.'
        : 'Uncut gems below level 20 shift in value as the league progresses.',
    );
  }

  // 3. Rare Lineage Support Gems
  if (catLower === 'lineagesupportgems') {
    if (input.valueInDivine !== undefined && input.valueInDivine >= 0.5) {
      return makePrior(
        'good_store',
        locale,
        isFr
          ? 'Gemme de soutien Lineage rare : demande endgame soutenue en Divines.'
          : 'Rare Lineage support gem with steady endgame demand in Divines.',
      );
    }
    return makePrior(
      'meta_dependent',
      locale,
      isFr
        ? 'Gemme Lineage dont la cote dépend fortement des builds populaires.'
        : 'Lineage gem whose price depends heavily on popular builds.',
    );
  }

  // 4. Ritual Omens (purple/crafting vs common)
  if (catLower === 'ritual' || nameLower.startsWith('omen of ')) {
    if (
      /erasure|annulment|exaltation|whittling|light|chaotic|abyssal echoes/i.test(nameLower) &&
      !/greater exaltation/i.test(nameLower)
    ) {
      return makePrior(
        'good_store',
        locale,
        isFr
          ? 'Omen de craft recherché en endgame : tendance solide face à la Divine.'
          : 'Sought-after endgame crafting omen; typically holds up well against Divine Orbs.',
      );
    }
    return makePrior(
      'early_erosion',
      locale,
      isFr
        ? 'Omen commun à offre croissante : tendance à s’éroder après le début de ligue.'
        : 'Common omen with growing supply; tends to lose value after league start.',
    );
  }

  // 5. Fragments & Boss Keys
  if (catLower === 'fragments') {
    if (/fragment|invitation|simulacrum|breachstone|audience|fate|reliquary/i.test(nameLower)) {
      return makePrior('liquid_pivot', locale);
    }
  }

  // 6. Abyss high-end vs low-end
  if (catLower === 'abyss') {
    if (/\bancient\b|\bgaze\b|\baltered\b/i.test(nameLower)) {
      return makePrior(
        'good_store',
        locale,
        isFr
          ? 'Composant Abyss haut de gamme prisé pour le craft endgame.'
          : 'High-end Abyss component prized for endgame crafting.',
      );
    }
    return makePrior(
      'meta_dependent',
      locale,
      isFr
        ? 'Composant Abyss dépendant de la demande de craft actuelle.'
        : 'Abyss component tied to current crafting demand.',
    );
  }

  // 7. Meta-dependent crafting / socketable categories
  if (META_DEPENDENT_CATEGORIES.has(catLower)) {
    return makePrior('meta_dependent', locale);
  }

  if (
    /catalyst|essence|soul core|liquid |emotion|rune|idol|verisium|forgemark|bloodstone|bloodvial/i.test(
      nameLower,
    )
  ) {
    return makePrior('meta_dependent', locale);
  }

  return makePrior('meta_dependent', locale);
}
