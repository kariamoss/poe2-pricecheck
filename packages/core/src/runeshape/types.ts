export type RuneshapePriceSource =
  | 'exact-currency'
  | 'snapshot'
  | 'trade2'
  | 'unresolved';

export type RuneshapeTradeStatus = 'idle' | 'loading' | 'done' | 'error';

export interface RuneshapeParsedLine {
  rawText: string;
  qty: number;
  /** Canonical display name including level suffix if present (e.g. `Uncut Spirit Gem (Level 19)`). */
  itemName: string;
  /** Name without level suffix (e.g. `Uncut Spirit Gem`). */
  baseName: string;
  level?: number;
  /** Stable normalized key for deduplicating overlapping scroll scans. */
  dedupeKey: string;
}

export interface RuneshapeResolvedOverride {
  unitExalted: number;
  status?: RuneshapeTradeStatus;
  tradeUrl?: string;
  error?: string;
}

export interface RuneshapePricedEntry extends RuneshapeParsedLine {
  /** 1-based continuous display index (`#1`, `#2`, `#3`...). */
  index: number;
  unitExalted?: number;
  totalExalted?: number;
  totalDivine?: number;
  priceSource: RuneshapePriceSource;
  displayPrice: string;
  /** Secondary equivalent (e.g. exalted value when primary is shown in div). */
  secondaryDisplayPrice?: string;
  /** Unit price tooltip text when `qty > 1`. */
  unitDisplayPrice?: string;
  /** Canonical Trade2 static icon lookup ID. */
  iconId?: string;
  isBest: boolean;
  isUnresolved: boolean;
  tradeStatus?: RuneshapeTradeStatus;
  tradeUrl?: string;
  error?: string;
}

export interface RuneshapeMergeResult {
  lines: RuneshapeParsedLine[];
  addedCount: number;
  overlapCount: number;
}

export interface RuneshapePricingSummary {
  entries: RuneshapePricedEntry[];
  /** 1-based index of the best priced combination, or `null` if none is priced. */
  bestIndex: number | null;
  totalRows: number;
  unresolvedCount: number;
}
