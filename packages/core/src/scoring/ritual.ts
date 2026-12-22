import { DEFAULT_CORE_LOCALE, type CoreLocale } from '../i18n.js';

export type RitualAffordability = 'buy' | 'defer_only' | 'cannot_afford' | 'unknown';

export type RitualVerdict = 'jackpot' | 'profitable' | 'marginal' | 'skip';

export interface RitualClipboardCost {
  tributeCost?: number;
  deferCost?: number;
}

export interface RitualEvaluationInput {
  unitPriceEx: number;
  stackSize?: number;
  divToExRate: number;
  tributeCost: number;
  deferCost?: number;
  availableTribute?: number;
  /** Multiplier applied when estimating defer cost (default 1.0; e.g. 0.5 with Patient Devotion) */
  deferCostMultiplier?: number;
  /** Output locale for recommendation message (default: `'en'`) */
  locale?: CoreLocale;
}

export interface RitualEvaluationResult {
  unitPriceEx: number;
  stackSize: number;
  totalValueEx: number;
  divToExRate: number;
  tributeCost: number;
  exPer1kTribute: number;
  divPer1kTribute: number;
  estimatedDeferCost: number;
  deferCostSource: 'exact' | 'estimated';
  affordability: RitualAffordability;
  verdict: RitualVerdict;
  recommendation: string;
}

const DEFER_COST_LINE_REGEX =
  /\bdefer(?:ral)?\s+cost\s*:\s*([\d][0-9,\s\u00A0]*)\b(?:\s*tribute\b)?/i;
const TRIBUTE_LABEL_COST_REGEX =
  /\btribute(?:\s+cost)?\s*:\s*([\d][0-9,\s\u00A0]*)\b/i;
const VALUE_BEFORE_TRIBUTE_REGEX =
  /(?:^|\bcost\s*:\s*)([\d][0-9,\s\u00A0]*)\s+tribute\b/i;

function parseTributeNumber(raw: string): number | undefined {
  const digitsOnly = raw.replace(/[,\s\u00A0]+/g, '');
  if (!/^\d+$/.test(digitsOnly)) {
    return undefined;
  }
  const value = Number(digitsOnly);
  if (!Number.isSafeInteger(value) || value < 1 || value > 500_000) {
    return undefined;
  }
  return value;
}

/**
 * Extracts Ritual Tribute cost and/or Deferral cost from a Ctrl+C / Ctrl+Alt+C item text
 * if the game tooltip includes it (e.g. "Cost: 2,450 Tribute", "Tribute Cost: 2450",
 * "12 400 Tribute", "Deferral Cost: 368").
 */
export function parseRitualTributeFromClipboard(rawText: string): RitualClipboardCost | null {
  if (!rawText || typeof rawText !== 'string') {
    return null;
  }

  let tributeCost: number | undefined;
  let deferCost: number | undefined;

  const lines = rawText.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const deferMatch = DEFER_COST_LINE_REGEX.exec(line);
    if (deferMatch?.[1]) {
      const parsed = parseTributeNumber(deferMatch[1]);
      if (parsed !== undefined && deferCost === undefined) {
        deferCost = parsed;
      }
      continue;
    }

    const labelMatch = TRIBUTE_LABEL_COST_REGEX.exec(line);
    if (labelMatch?.[1]) {
      const parsed = parseTributeNumber(labelMatch[1]);
      if (parsed !== undefined && tributeCost === undefined) {
        tributeCost = parsed;
      }
      continue;
    }

    const suffixMatch = VALUE_BEFORE_TRIBUTE_REGEX.exec(line);
    if (suffixMatch?.[1]) {
      const parsed = parseTributeNumber(suffixMatch[1]);
      if (parsed !== undefined && tributeCost === undefined) {
        tributeCost = parsed;
      }
    }
  }

  if (tributeCost === undefined && deferCost === undefined) {
    return null;
  }

  const result: RitualClipboardCost = {};
  if (tributeCost !== undefined) {
    result.tributeCost = tributeCost;
  }
  if (deferCost !== undefined) {
    result.deferCost = deferCost;
  }
  return result;
}

function resolveVerdict(totalValueEx: number, divPer1kTribute: number, divToExRate: number): RitualVerdict {
  if (totalValueEx >= 0.5 * divToExRate || divPer1kTribute >= 0.08) {
    return 'jackpot';
  }
  if (divPer1kTribute >= 0.025) {
    return 'profitable';
  }
  if (divPer1kTribute >= 0.008) {
    return 'marginal';
  }
  return 'skip';
}

function resolveAffordability(
  tributeCost: number,
  estimatedDeferCost: number,
  availableTribute: number | undefined,
): RitualAffordability {
  if (
    availableTribute === undefined ||
    !Number.isFinite(availableTribute) ||
    availableTribute < 0
  ) {
    return 'unknown';
  }
  if (availableTribute >= tributeCost) {
    return 'buy';
  }
  if (availableTribute >= estimatedDeferCost) {
    return 'defer_only';
  }
  return 'cannot_afford';
}

function buildRecommendation(
  verdict: RitualVerdict,
  affordability: RitualAffordability,
  estimatedDeferCost: number,
  locale: CoreLocale,
): string {
  const isFr = locale === 'fr';
  if (verdict === 'skip') {
    return isFr
      ? 'Skip — préférer Reroll / Offrir au King'
      : 'Skip — prefer Reroll / King offering';
  }

  if (affordability === 'cannot_afford') {
    return isFr
      ? verdict === 'marginal'
        ? `Hors budget (defer ~${estimatedDeferCost} Tribute)`
        : `Hors budget — defer ~${estimatedDeferCost} Tribute`
      : verdict === 'marginal'
        ? `Too expensive (defer ~${estimatedDeferCost} Tribute)`
        : `Too expensive — defer ~${estimatedDeferCost} Tribute`;
  }

  if (affordability === 'defer_only') {
    return isFr
      ? verdict === 'marginal'
        ? `Defer optionnel (~${estimatedDeferCost} Tribute)`
        : `Defer obligatoire (~${estimatedDeferCost} Tribute)`
      : verdict === 'marginal'
        ? `Optional defer (~${estimatedDeferCost} Tribute)`
        : `Must defer (~${estimatedDeferCost} Tribute)`;
  }

  if (verdict === 'jackpot') {
    return isFr ? 'Prendre immédiatement' : 'Take immediately';
  }

  if (verdict === 'profitable') {
    return isFr
      ? affordability === 'buy'
        ? 'Prendre — très rentable'
        : 'Rentable — prendre ou garder pour reroll'
      : affordability === 'buy'
        ? 'Take — very profitable'
        : 'Profitable — take or save for reroll';
  }

  return isFr
    ? affordability === 'buy'
      ? 'Rentable — prendre ou garder pour reroll'
      : 'Moyen — prendre en fin de map ou reroll'
    : affordability === 'buy'
      ? 'Profitable — take or save for reroll'
      : 'Average — grab at end of map or reroll';
}

/**
 * Evaluates the Tribute profitability of a Ritual Altar Favour reward
 * using league-indexed Divine-to-Exalted thresholds.
 */
export function evaluateRitualFavour(input: RitualEvaluationInput): RitualEvaluationResult {
  const unitPriceEx =
    Number.isFinite(input.unitPriceEx) && input.unitPriceEx >= 0 ? input.unitPriceEx : 0;
  const stackSize =
    input.stackSize !== undefined && Number.isFinite(input.stackSize) && input.stackSize > 0
      ? Math.floor(input.stackSize)
      : 1;
  const divToExRate =
    Number.isFinite(input.divToExRate) && input.divToExRate > 0 ? input.divToExRate : 150;
  const tributeCost =
    Number.isFinite(input.tributeCost) && input.tributeCost > 0 ? input.tributeCost : 1;
  const deferCostMultiplier =
    input.deferCostMultiplier !== undefined &&
    Number.isFinite(input.deferCostMultiplier) &&
    input.deferCostMultiplier > 0
      ? input.deferCostMultiplier
      : 1.0;

  const totalValueEx = unitPriceEx * stackSize;
  const exPer1kTribute = (totalValueEx / tributeCost) * 1000;
  const divPer1kTribute = exPer1kTribute / divToExRate;

  const hasExactDefer =
    input.deferCost !== undefined && Number.isFinite(input.deferCost) && input.deferCost >= 0;
  const estimatedDeferCost = hasExactDefer
    ? Math.ceil(input.deferCost!)
    : Math.ceil(tributeCost * 0.15 * deferCostMultiplier);

  const affordability = resolveAffordability(
    tributeCost,
    estimatedDeferCost,
    input.availableTribute,
  );
  const verdict = resolveVerdict(totalValueEx, divPer1kTribute, divToExRate);
  const recommendation = buildRecommendation(
    verdict,
    affordability,
    estimatedDeferCost,
    input.locale ?? DEFAULT_CORE_LOCALE,
  );

  return {
    unitPriceEx,
    stackSize,
    totalValueEx,
    divToExRate,
    tributeCost,
    exPer1kTribute,
    divPer1kTribute,
    estimatedDeferCost,
    deferCostSource: hasExactDefer ? 'exact' : 'estimated',
    affordability,
    verdict,
    recommendation,
  };
}
