import {
  resolveExactBaseType,
  stripTrailingModSuffixes,
  type ParsedItem,
  type TradeIndexedOption,
  type TradePriceOption,
  type TradeSearchStatus,
  type WellOfSoulsEvaluation,
} from '@poe2-pricecheck/core';
import type { WindowRect } from '../adapters/tauri-win32.js';
import type {
  PricecheckOutcome,
  WellOptionPriceEstimate,
} from '../services/pricecheck-service.js';
import type {
  FilterRow,
  SelectionPresetKind,
  TolerancePresetKind,
} from './filter-state.js';

export const MAX_ITEM_HISTORY = 15;

export interface WellOfSoulsUiState {
  scanning: boolean;
  detected: boolean;
  wellPanelRect?: WindowRect | null;
  evaluation: WellOfSoulsEvaluation | null;
  priceEstimates: Record<number, WellOptionPriceEstimate>;
  notice?: string;
  diagnosticTooltip?: string;
}

export interface RitualUiState {
  scanning: boolean;
  detected: boolean;
  tributeCost?: number;
  deferCost?: number;
  availableTribute?: number;
  source?: 'clipboard' | 'ocr' | 'manual';
}

export interface ItemHistoryEntry {
  rawText: string;
  fingerprint?: string;
  outcome: PricecheckOutcome;
  filterRows: FilterRow[];
  activeSelection: SelectionPresetKind | null;
  activeTolerance: TolerancePresetKind | null;
  priceOption: TradePriceOption;
  status: TradeSearchStatus;
  indexed: TradeIndexedOption;
  activeFuzzyPct: number;
  isDirty: boolean;
  errorBanner: { title: string; detail: string } | null;
  scannedAt?: number;
  wellOfSouls?: WellOfSoulsUiState | null;
  ritual?: RitualUiState | null;
}

/**
 * Computes a normalized structural fingerprint for a `ParsedItem`
 * (name + baseType + rarity + category + iLvl + sorted normalized mod texts)
 * so repeated captures of the same item are deduplicated even on minor text variations.
 */
export function computeItemFingerprint(item: ParsedItem): string {
  const name = (item.name ?? '').trim().toLowerCase();
  const baseType = resolveExactBaseType(item).trim().toLowerCase();
  const rarity = item.rarity.trim().toLowerCase();
  const category = item.category.trim().toLowerCase();
  const ilvl = item.itemLevel ?? 0;
  const statesKey = [
    item.states.corrupted ? 'c' : '',
    item.states.doubleCorrupted ? 'dc' : '',
    item.states.mirrored ? 'm' : '',
    item.states.fractured ? 'f' : '',
    item.states.desecrated ? 'd' : '',
  ].join('');
  const normalizedMods = item.mods
    .filter((m) => m.section !== 'pseudo')
    .map((m) =>
      stripTrailingModSuffixes(m.rawText)
        .text.toLowerCase()
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .sort()
    .join('|');

  return `${category}::${rarity}::${name}::${baseType}::${ilvl}::${statesKey}::${normalizedMods}`;
}

export function getHistoryEntryFingerprint(entry: ItemHistoryEntry): string {
  return entry.fingerprint ?? computeItemFingerprint(entry.outcome.item);
}

export function isSameHistoryItem(a: ParsedItem, b: ParsedItem): boolean {
  if (a.rawText === b.rawText) {
    return true;
  }
  return computeItemFingerprint(a) === computeItemFingerprint(b);
}

/**
 * Insert or update an item entry in the circular/bounded history (max 5 items).
 * Deduplicates by exact `rawText` AND by normalized item fingerprint, updating and moving to head (index 0).
 */
export function upsertItemHistory(
  history: ItemHistoryEntry[],
  entry: ItemHistoryEntry,
  maxEntries = MAX_ITEM_HISTORY,
): ItemHistoryEntry[] {
  const entryFp = entry.fingerprint ?? computeItemFingerprint(entry.outcome.item);
  const normalizedEntry: ItemHistoryEntry = {
    ...entry,
    fingerprint: entryFp,
    scannedAt: entry.scannedAt ?? Date.now(),
  };
  const withoutDuplicate = history.filter(
    (item) =>
      item.rawText !== normalizedEntry.rawText &&
      getHistoryEntryFingerprint(item) !== entryFp,
  );
  return [normalizedEntry, ...withoutDuplicate].slice(0, maxEntries);
}

/**
 * Update an existing history entry at `index` in place without changing its position.
 */
export function updateItemHistoryEntry(
  history: ItemHistoryEntry[],
  index: number,
  updater: (prev: ItemHistoryEntry) => ItemHistoryEntry,
): ItemHistoryEntry[] {
  const existing = history[index];
  if (!existing) {
    return history;
  }
  const updated = updater(existing);
  return history.map((entry, idx) => (idx === index ? updated : entry));
}

/**
 * Format a concise item name for navigation tooltips.
 */
export function getHistoryItemDisplayName(item: ParsedItem): string {
  if (item.name && item.typeLine) {
    return `${item.name} — ${item.typeLine}`;
  }
  return item.name || item.typeLine;
}
