import { getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';
import { emitTo } from '@tauri-apps/api/event';
import { openUrl } from '@tauri-apps/plugin-opener';
import type {
  ItemRankingResult,
  ListingModComparisonResult,
  ParsedItem,
  TradeStaticCategory,
} from '@poe2-pricecheck/core';
import type { FontStylePreset } from '../services/user-settings.js';
import type { PriceGroup } from '../utils/filter-state.js';

export interface WindowRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface ElevationStatus {
  overlayElevated: boolean;
  poeFound: boolean;
  poeElevated: boolean | null;
  mismatch: boolean;
  message?: string;
}

export interface CaptureItemResult {
  ok: boolean;
  rawText: string;
  cursorX: number;
  cursorY: number;
  gameRect: WindowRect | null;
  poeHwnd: number | null;
  error?: string;
}

export interface OcrLineRect {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CursorOcrPayload {
  cursorRelX: number;
  cursorRelY: number;
  captureWidth: number;
  captureHeight: number;
  captureOriginX?: number;
  captureOriginY?: number;
  lines: OcrLineRect[];
  rawText: string;
  debugNote?: string;
}

export interface ItemCapturedEvent {
  source: 'hotkey' | 'tray' | string;
  capture: CaptureItemResult;
  elevation: ElevationStatus;
  scanSeq?: number;
  ocrText?: string;
  ocrCapture?: CursorOcrPayload;
}

export interface OcrLineInfo {
  text: string;
  yRatio: number;
}

export interface WellOfSoulsScanResult {
  detected: boolean;
  modLines: string[];
  wellPanelRect: WindowRect | null;
  hudViewport: WindowRect | null;
  rawOcrLines: OcrLineInfo[];
  reason?: string;
}

export interface RitualScanResult {
  detected: boolean;
  tributeCost?: number;
  deferCost?: number;
  availableTribute?: number;
  ritualPanelRect?: WindowRect;
  rawDebugLines?: string[];
}

export interface RuneshapeScanEvent {
  detected: boolean;
  lines: string[];
  panelRect?: WindowRect;
  scanSeq?: number;
  headerText?: string;
  rawOcrLines: OcrLineInfo[];
  reason?: string;
}

export interface StartupContext {
  startedWithAutostart: boolean;
  poe2Running: boolean;
}

export interface Poe2LifecycleEvent {
  running: boolean;
}

function hasTauriInternals(): boolean {
  return (
    typeof window !== 'undefined' &&
    '__TAURI_INTERNALS__' in (window as unknown as Record<string, unknown>)
  );
}

export async function setTrayLocale(locale: 'en' | 'fr'): Promise<void> {
  if (!hasTauriInternals()) return;
  try {
    await invoke<void>('set_tray_locale', { locale });
  } catch {
    // Ignore outside Tauri runtime
  }
}

export async function checkElevationMismatch(): Promise<ElevationStatus> {
  return invoke<ElevationStatus>('check_elevation_mismatch');
}

export async function captureItemText(): Promise<CaptureItemResult> {
  return invoke<CaptureItemResult>('capture_item_text');
}

export async function readClipboardText(): Promise<string | null> {
  return invoke<string | null>('read_clipboard_text');
}

export async function copyTextToClipboard(text: string): Promise<void> {
  try {
    await invoke<void>('write_clipboard_text', { text });
    return;
  } catch {
    // Fallback to Web Clipboard API when running outside Tauri runtime
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
  }
}

export async function setPinned(pinned: boolean): Promise<void> {
  try {
    await invoke<void>('set_pinned', { pinned });
  } catch {
    // Ignore outside Tauri runtime
  }
}

export async function setOnboardingActive(active: boolean): Promise<void> {
  try {
    await invoke<void>('set_onboarding_active', { active });
  } catch {
    // Ignore outside Tauri runtime
  }
}

export async function setActiveView(
  view: 'pricecheck' | 'stash' | 'exchange' | 'settings',
): Promise<void> {
  try {
    await invoke<void>('set_active_view', { view });
  } catch {
    // Ignore outside Tauri runtime
  }
}

export async function showOnboardingCentered(): Promise<void> {
  try {
    await invoke<void>('show_onboarding_centered');
  } catch {
    // Ignore outside Tauri runtime
  }
}

export async function hideToTray(): Promise<void> {
  try {
    await invoke<void>('hide_to_tray');
  } catch {
    // Ignore outside Tauri runtime
  }
}

export async function getOverlayVersion(): Promise<string> {
  try {
    return await getVersion();
  } catch {
    return '1.11.0';
  }
}

export async function setTrayUpdateAvailable(
  version: string | null,
  url: string | null,
): Promise<void> {
  if (!hasTauriInternals()) {
    return;
  }
  try {
    await invoke<void>('set_tray_update_available', {
      version,
      url,
    });
  } catch {
    // Ignore outside Tauri runtime
  }
}

export async function resizeOverlayHeight(
  height: number,
  width?: number,
  wellPanelRect?: WindowRect | null,
): Promise<void> {
  try {
    await invoke<void>('resize_overlay_height', {
      height,
      width: width ?? null,
      wellPanelRect: wellPanelRect ?? null,
    });
  } catch {
    // Ignore outside Tauri runtime
  }
}

export interface InspectorUpdatePayload {
  group: PriceGroup;
  index: number;
  currentItem?: ParsedItem;
  currentRanking?: ItemRankingResult;
  modComparisons?: Record<string, ListingModComparisonResult>;
  staticData?: TradeStaticCategory[];
  anchorYOffset: number;
  mainModsTopLogical?: number;
  uiScale: number;
  fontStyle: FontStylePreset;
  locale?: 'en' | 'fr';
}

export interface InspectorHoverEvent {
  hovering: boolean;
}

export async function showInspectorWindow(
  heightLogical: number,
  anchorYOffsetLogical: number,
  widthLogical?: number,
  desiredOffsetYLogical?: number,
): Promise<'left' | 'right' | 'closed'> {
  if (!hasTauriInternals()) {
    return 'right';
  }
  try {
    const res = await invoke<string>('show_inspector_window', {
      heightLogical,
      anchorYOffsetLogical,
      widthLogical: widthLogical ?? null,
      desiredOffsetYLogical: desiredOffsetYLogical ?? null,
    });
    return res === 'left' ? 'left' : res === 'closed' ? 'closed' : 'right';
  } catch {
    return 'right';
  }
}

export async function hideInspectorWindow(): Promise<void> {
  if (!hasTauriInternals()) {
    return;
  }
  try {
    await invoke<void>('hide_inspector_window');
  } catch {
    // Ignore outside Tauri runtime
  }
}

export async function emitToInspector(payload: InspectorUpdatePayload): Promise<void> {
  if (!hasTauriInternals()) {
    return;
  }
  try {
    await emitTo('inspector', 'inspector:update', payload);
  } catch {
    // Ignore outside Tauri runtime
  }
}

export async function emitInspectorHover(hovering: boolean): Promise<void> {
  if (!hasTauriInternals()) {
    return;
  }
  try {
    await emitTo<InspectorHoverEvent>('main', 'inspector:hover', { hovering });
  } catch {
    // Ignore outside Tauri runtime
  }
}

export async function emitInspectorClosed(): Promise<void> {
  if (!hasTauriInternals()) {
    return;
  }
  try {
    await emitTo('main', 'inspector:closed', {});
  } catch {
    // Ignore outside Tauri runtime
  }
}

export async function hideAndRefocusGame(hwnd?: number | null): Promise<void> {
  await invoke<void>('hide_and_refocus_game', {
    hwnd: hwnd ?? null,
  });
}

export async function openExternalTradeUrl(url: string): Promise<void> {
  await invoke<void>('suppress_refocus_once');
  await openUrl(url);
}

export async function openExternalReleaseUrl(url: string): Promise<void> {
  try {
    await invoke<void>('suppress_refocus_once');
  } catch {
    // Ignore outside Tauri runtime
  }
  await openUrl(url);
}

export async function scanWellOfSouls(
  cursorX: number,
  cursorY: number,
  forceScan = false,
): Promise<WellOfSoulsScanResult> {
  return invoke<WellOfSoulsScanResult>('scan_well_of_souls', {
    cursorX,
    cursorY,
    forceScan,
  });
}

export async function scanRitualTribute(
  cursorX: number,
  cursorY: number,
  forceScan = false,
): Promise<RitualScanResult> {
  if (!hasTauriInternals()) {
    return { detected: false };
  }
  return invoke<RitualScanResult>('scan_ritual_tribute', {
    cursorX,
    cursorY,
    forceScan,
  });
}

export async function scanRuneshapeCombinations(): Promise<RuneshapeScanEvent> {
  if (!hasTauriInternals()) {
    return { detected: false, lines: [], rawOcrLines: [] };
  }
  return invoke<RuneshapeScanEvent>('scan_runeshape_combinations');
}

export async function positionOverlayForWell(wellPanelRect: WindowRect): Promise<void> {
  try {
    await invoke<void>('position_overlay_for_well', { wellPanelRect });
  } catch {
    // Ignore outside Tauri runtime
  }
}

export async function positionOverlayForOrderbook(
  cursorX: number,
  cursorY: number,
  avoidLeftX?: number,
  avoidRightX?: number,
): Promise<void> {
  if (!hasTauriInternals()) {
    return;
  }
  try {
    await invoke<void>('position_overlay_for_orderbook', {
      cursorX,
      cursorY,
      avoidLeftX: avoidLeftX ?? null,
      avoidRightX: avoidRightX ?? null,
    });
  } catch {
    // Ignore outside Tauri runtime
  }
}

export async function clearWellAnchor(): Promise<void> {
  try {
    await invoke<void>('clear_well_anchor');
  } catch {
    // Ignore outside Tauri runtime
  }
}

export async function getAutostartEnabled(): Promise<boolean> {
  if (!hasTauriInternals()) {
    return false;
  }
  try {
    return await invoke<boolean>('get_autostart_enabled');
  } catch {
    return false;
  }
}

export async function setAutostartEnabled(enabled: boolean): Promise<void> {
  if (!hasTauriInternals()) {
    return;
  }
  await invoke<void>('set_autostart_enabled', { enabled });
}

export async function getStartupContext(): Promise<StartupContext> {
  if (!hasTauriInternals()) {
    return {
      startedWithAutostart: false,
      poe2Running: true,
    };
  }
  try {
    return await invoke<StartupContext>('get_startup_context');
  } catch {
    return {
      startedWithAutostart: false,
      poe2Running: true,
    };
  }
}
