pub mod http;
pub mod ocr_debug;
pub mod ritual;
pub mod runeshape;
pub mod settings;
pub mod stash;
pub mod storage;
pub mod well_of_souls;
pub mod win32;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Instant;

use serde::Serialize;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, Position, Size, State, WindowEvent,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

const FOCUS_LOSS_GUARD_MS: u128 = 150;
const DEFAULT_OVERLAY_WIDTH: i32 = 600;
const DEFAULT_OVERLAY_HEIGHT: i32 = 700;
const MIN_OVERLAY_HEIGHT_LOGICAL: f64 = 320.0;
const MAX_OVERLAY_HEIGHT_RATIO: f64 = 0.90;

pub struct TrayMenuState {
    pub tray: tauri::tray::TrayIcon<tauri::Wry>,
    pub status_item: MenuItem<tauri::Wry>,
    pub update_item: MenuItem<tauri::Wry>,
    pub test_item: MenuItem<tauri::Wry>,
    pub settings_item: MenuItem<tauri::Wry>,
    pub sync_item: MenuItem<tauri::Wry>,
    pub quit_item: MenuItem<tauri::Wry>,
}

pub struct OverlayState {
    pub last_shown_at: Mutex<Option<Instant>>,
    pub last_poe_hwnd: Mutex<Option<isize>>,
    pub pending_well_scan: Mutex<Option<well_of_souls::PendingWellScan>>,
    pub pending_ritual_capture: Mutex<Option<ritual::PendingRitualCapture>>,
    pub active_well_panel_rect: Mutex<Option<win32::WindowRect>>,
    pub lifecycle_machine: Mutex<win32::Poe2LifecycleMachine>,
    pub tray_menu_state: Mutex<Option<TrayMenuState>>,
    pub tray_update_url: Mutex<Option<String>>,
    pub tray_update_version: Mutex<Option<String>>,
    pub tray_locale: Mutex<String>,
    pub started_with_autostart: bool,
    pub is_capturing: AtomicBool,
    pub scan_seq: std::sync::atomic::AtomicU64,
    pub is_hidden_for_ocr: AtomicBool,
    pub pending_restore_anchor: Mutex<Option<(i32, i32)>>,
    pub is_pinned: AtomicBool,
    pub is_onboarding: AtomicBool,
    pub is_manual_open: AtomicBool,
    pub suppress_next_focus_refocus: AtomicBool,
    pub user_anchor: Mutex<Option<(i32, i32)>>,
    pub suppress_anchor_until: Mutex<Option<Instant>>,
    pub active_view: Mutex<String>,
}

impl Default for OverlayState {
    fn default() -> Self {
        Self {
            last_shown_at: Mutex::new(None),
            last_poe_hwnd: Mutex::new(None),
            pending_well_scan: Mutex::new(None),
            pending_ritual_capture: Mutex::new(None),
            active_well_panel_rect: Mutex::new(None),
            lifecycle_machine: Mutex::new(win32::Poe2LifecycleMachine::new()),
            tray_menu_state: Mutex::new(None),
            tray_update_url: Mutex::new(None),
            tray_update_version: Mutex::new(None),
            tray_locale: Mutex::new("en".to_string()),
            started_with_autostart: win32::has_autostart_arg(std::env::args()),
            is_capturing: AtomicBool::new(false),
            scan_seq: std::sync::atomic::AtomicU64::new(0),
            is_hidden_for_ocr: AtomicBool::new(false),
            pending_restore_anchor: Mutex::new(None),
            is_pinned: AtomicBool::new(false),
            is_onboarding: AtomicBool::new(false),
            is_manual_open: AtomicBool::new(false),
            suppress_next_focus_refocus: AtomicBool::new(false),
            user_anchor: Mutex::new(None),
            suppress_anchor_until: Mutex::new(None),
            active_view: Mutex::new("pricecheck".to_string()),
        }
    }
}

fn suppress_anchor_updates_for(state: &OverlayState, duration_ms: u64) {
    let until = Instant::now() + std::time::Duration::from_millis(duration_ms);
    if let Ok(mut guard) = state.suppress_anchor_until.lock() {
        *guard = Some(match *guard {
            Some(existing) if existing > until => existing,
            _ => until,
        });
    }
}

fn is_anchor_update_suppressed(state: &OverlayState) -> bool {
    state
        .suppress_anchor_until
        .lock()
        .ok()
        .and_then(|g| *g)
        .is_some_and(|until| Instant::now() < until)
}

fn get_valid_window_pos(window: &tauri::WebviewWindow) -> Option<(i32, i32)> {
    window
        .outer_position()
        .ok()
        .map(|p| (p.x, p.y))
        .filter(|&(x, y)| x > -16_000 && y > -16_000)
}

fn get_valid_window_rect(window: &tauri::WebviewWindow) -> Option<win32::WindowRect> {
    let pos = get_valid_window_pos(window)?;
    let size = window.outer_size().ok()?;
    if size.width == 0 || size.height == 0 {
        return None;
    }
    Some(win32::WindowRect {
        left: pos.0,
        top: pos.1,
        right: pos.0 + size.width as i32,
        bottom: pos.1 + size.height as i32,
    })
}

fn set_main_position_guarded(
    window: &tauri::WebviewWindow,
    state: &OverlayState,
    x: i32,
    y: i32,
) {
    suppress_anchor_updates_for(state, 120);
    let _ = window.set_position(Position::Physical(PhysicalPosition::new(x, y)));
}

fn normalize_tray_locale(raw: &str) -> &'static str {
    if raw.trim().to_ascii_lowercase().starts_with("fr") {
        "fr"
    } else {
        "en"
    }
}

fn detect_initial_tray_locale(setting: &str) -> &'static str {
    let trimmed = setting.trim().to_ascii_lowercase();
    if trimmed == "fr" {
        return "fr";
    }
    if trimmed == "en" {
        return "en";
    }
    for key in ["LC_ALL", "LC_MESSAGES", "LANG"] {
        if let Ok(val) = std::env::var(key) {
            if !val.trim().is_empty() {
                return normalize_tray_locale(&val);
            }
        }
    }
    "en"
}

struct TrayLabels {
    status_active: &'static str,
    status_standby: &'static str,
    tooltip_active: &'static str,
    tooltip_standby: &'static str,
    open_overlay: &'static str,
    settings: &'static str,
    sync: &'static str,
    quit: &'static str,
    update_generic: &'static str,
}

fn tray_labels_for(locale: &str) -> TrayLabels {
    if locale == "fr" {
        TrayLabels {
            status_active: win32::TRAY_STATUS_ACTIVE,
            status_standby: win32::TRAY_STATUS_STANDBY,
            tooltip_active: win32::TRAY_TOOLTIP_ACTIVE,
            tooltip_standby: win32::TRAY_TOOLTIP_STANDBY,
            open_overlay: "Ouvrir l'overlay",
            settings: "Réglages",
            sync: "Rafraîchir caches (Sync)",
            quit: "Quitter",
            update_generic: "Mise à jour disponible…",
        }
    } else {
        TrayLabels {
            status_active: "PoE2 detected (Active)",
            status_standby: "Standby (PoE2 closed)",
            tooltip_active: "PoE2 Pricecheck — Ready (Alt+E)",
            tooltip_standby: "PoE2 Pricecheck — Standby (waiting for PoE2)",
            open_overlay: "Open overlay",
            settings: "Settings",
            sync: "Refresh caches (Sync)",
            quit: "Quit",
            update_generic: "Update available…",
        }
    }
}

fn format_tray_update_label(locale: &str, version: &str) -> String {
    if locale == "fr" {
        format!("Mise à jour v{version} disponible…")
    } else {
        format!("Update v{version} available…")
    }
}

fn apply_tray_labels_to_state(state: &OverlayState, locale: &str, poe2_running: bool) {
    let labels = tray_labels_for(locale);
    let update_ver = state.tray_update_version.lock().ok().and_then(|g| g.clone());
    if let Ok(guard) = state.tray_menu_state.lock() {
        if let Some(t) = guard.as_ref() {
            let _ = t.status_item.set_text(if poe2_running {
                labels.status_active
            } else {
                labels.status_standby
            });
            let _ = t.tray.set_tooltip(Some(if poe2_running {
                labels.tooltip_active
            } else {
                labels.tooltip_standby
            }));
            let _ = t.test_item.set_text(labels.open_overlay);
            let _ = t.settings_item.set_text(labels.settings);
            let _ = t.sync_item.set_text(labels.sync);
            let _ = t.quit_item.set_text(labels.quit);
            if let Some(ver) = update_ver {
                let _ = t.update_item.set_text(format_tray_update_label(locale, &ver));
            } else {
                let _ = t.update_item.set_text(labels.update_generic);
            }
        }
    }
}

#[tauri::command]
fn set_tray_locale(state: State<'_, OverlayState>, locale: String) {
    let norm = normalize_tray_locale(&locale);
    if let Ok(mut guard) = state.tray_locale.lock() {
        *guard = norm.to_string();
    }
    apply_tray_labels_to_state(&state, norm, win32::is_poe2_running());
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemCapturedEvent {
    pub source: String,
    pub capture: win32::CaptureItemResult,
    pub elevation: win32::ElevationStatus,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub scan_seq: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ocr_text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ocr_capture: Option<well_of_souls::CursorOcrPayload>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Poe2LifecycleEvent {
    pub running: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StartupContext {
    pub started_with_autostart: bool,
    pub poe2_running: bool,
}

fn show_overlay_near(
    app: &AppHandle,
    cursor_x: i32,
    cursor_y: i32,
    game_rect: Option<win32::WindowRect>,
    poe_hwnd: Option<isize>,
    was_visible_before_capture: bool,
    is_hidden_for_ocr: bool,
    anchor_before_capture: Option<(i32, i32)>,
    did_hide_for_ocr: bool,
    scan_seq: Option<u64>,
) {
    hide_inspector_window_internal(app);
    let Some(window) = app.get_webview_window("main") else {
        return;
    };

    let state = app.state::<OverlayState>();
    if let Ok(mut guard) = state.last_poe_hwnd.lock() {
        *guard = poe_hwnd;
    }
    if let Ok(mut guard) = state.last_shown_at.lock() {
        *guard = Some(Instant::now());
    }

    let (overlay_w, overlay_h) = match window.outer_size() {
        Ok(size) if size.width > 0 && size.height > 0 => (size.width as i32, size.height as i32),
        _ => {
            let scale = window.scale_factor().unwrap_or(1.0);
            (
                (DEFAULT_OVERLAY_WIDTH as f64 * scale).round() as i32,
                (DEFAULT_OVERLAY_HEIGHT as f64 * scale).round() as i32,
            )
        }
    };

    let is_pinned = state.is_pinned.load(Ordering::SeqCst);
    let hidden_flag = is_hidden_for_ocr || state.is_hidden_for_ocr.load(Ordering::SeqCst);
    let current_pos = get_valid_window_pos(&window);
    let pending_anchor = state.pending_restore_anchor.lock().ok().and_then(|g| *g);
    let stored_anchor = state.user_anchor.lock().ok().and_then(|g| *g);
    let anchor_pos = anchor_before_capture
        .or(pending_anchor)
        .or(stored_anchor)
        .or(current_pos);

    let monitor_rect = if was_visible_before_capture || hidden_flag || is_pinned {
        if let Some((ax, ay)) = anchor_pos {
            win32::get_monitor_work_area(ax, ay)
        } else {
            win32::get_monitor_work_area(cursor_x, cursor_y)
        }
    } else {
        win32::get_monitor_work_area(cursor_x, cursor_y)
    };

    let decision = win32::resolve_overlay_show_position(
        was_visible_before_capture,
        hidden_flag,
        is_pinned,
        anchor_pos,
        current_pos,
        cursor_x,
        cursor_y,
        overlay_w,
        overlay_h,
        game_rect,
        monitor_rect,
    );

    if decision.should_move {
        set_main_position_guarded(&window, &state, decision.x, decision.y);
    }

    if !was_visible_before_capture || did_hide_for_ocr || hidden_flag {
        suppress_anchor_updates_for(&state, 120);
        let _ = window.unminimize();
        let _ = window.show();
    }
    state.is_hidden_for_ocr.store(false, Ordering::SeqCst);
    if let Ok(mut guard) = state.pending_restore_anchor.lock() {
        *guard = None;
    }
    let _ = window.set_focus();

    if let Some(seq) = scan_seq {
        let old_pos = anchor_before_capture.or(pending_anchor).or(current_pos);
        let (new_w, new_h) = window
            .outer_size()
            .map(|s| (s.width as i32, s.height as i32))
            .unwrap_or((overlay_w, overlay_h));
        eprintln!(
            "[Alt+E] seq={seq} was_visible_before_capture={was_visible_before_capture} is_hidden_for_ocr={hidden_flag} did_hide_for_ocr={did_hide_for_ocr} is_pinned={is_pinned} old_pos={old_pos:?} new_pos=({},{}) old_size=({overlay_w},{overlay_h}) new_size=({new_w},{new_h}) reason={:?}",
            decision.x, decision.y, decision.reason
        );
    }
}

fn show_overlay_for_well(
    app: &AppHandle,
    well_panel_rect: win32::WindowRect,
    game_rect: Option<win32::WindowRect>,
    poe_hwnd: Option<isize>,
) {
    hide_inspector_window_internal(app);
    let Some(window) = app.get_webview_window("main") else {
        return;
    };

    let state = app.state::<OverlayState>();
    if let Ok(mut guard) = state.last_poe_hwnd.lock() {
        *guard = poe_hwnd;
    }
    if let Ok(mut guard) = state.last_shown_at.lock() {
        *guard = Some(Instant::now());
    }

    apply_well_overlay_position(app, well_panel_rect, game_rect);
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
}

fn hide_overlay_internal(app: &AppHandle, explicit_hwnd: Option<isize>, allow_refocus: bool) {
    hide_inspector_window_internal(app);
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }

    let state = app.state::<OverlayState>();
    state.is_manual_open.store(false, Ordering::SeqCst);
    state.is_hidden_for_ocr.store(false, Ordering::SeqCst);
    if let Ok(mut guard) = state.pending_restore_anchor.lock() {
        *guard = None;
    }
    if let Ok(mut guard) = state.active_well_panel_rect.lock() {
        *guard = None;
    }
    let target_hwnd = explicit_hwnd.or_else(|| {
        state
            .last_poe_hwnd
            .lock()
            .ok()
            .and_then(|mut guard| guard.take())
    });

    if explicit_hwnd.is_some() {
        if let Ok(mut guard) = state.last_poe_hwnd.lock() {
            *guard = None;
        }
    }

    if allow_refocus {
        if let Some(hwnd) = target_hwnd {
            let _ = win32::refocus_window(hwnd);
        }
    }
}

fn open_overlay_from_tray(app: &AppHandle) {
    let app_handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        show_centered_window(&app_handle, false, true);
        let _ = app_handle.emit("tray-open-overlay", ());
    });
}

#[tauri::command]
fn check_elevation_mismatch() -> win32::ElevationStatus {
    win32::check_elevation_mismatch()
}

#[tauri::command]
async fn capture_item_text() -> Result<win32::CaptureItemResult, String> {
    tauri::async_runtime::spawn_blocking(win32::capture_item_text)
        .await
        .map_err(|e| format!("Capture task panicked: {e}"))
}

#[tauri::command]
fn read_clipboard_text() -> Result<Option<String>, String> {
    win32::read_clipboard_text()
}

#[tauri::command]
fn write_clipboard_text(text: String) -> Result<(), String> {
    win32::write_clipboard_text(&text)
}

#[tauri::command]
fn set_pinned(app: AppHandle, state: State<'_, OverlayState>, pinned: bool) {
    state.is_pinned.store(pinned, Ordering::SeqCst);
    if pinned {
        if let Some(window) = app.get_webview_window("main") {
            if window.is_visible().unwrap_or(false) {
                if let Some(pos) = get_valid_window_pos(&window) {
                    if let Ok(mut guard) = state.user_anchor.lock() {
                        *guard = Some(pos);
                    }
                }
            }
        }
    }
}

#[tauri::command]
fn set_onboarding_active(state: State<'_, OverlayState>, active: bool) {
    state.is_onboarding.store(active, Ordering::SeqCst);
}

#[tauri::command]
fn set_active_view(state: State<'_, OverlayState>, view: String) {
    if let Ok(mut guard) = state.active_view.lock() {
        *guard = view;
    }
}

fn show_centered_window(app: &AppHandle, onboarding: bool, manual_open: bool) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };

    let state = app.state::<OverlayState>();
    state.is_onboarding.store(onboarding, Ordering::SeqCst);
    state.is_manual_open.store(manual_open, Ordering::SeqCst);
    if let Ok(mut guard) = state.last_shown_at.lock() {
        *guard = Some(Instant::now());
    }

    let scale = window.scale_factor().unwrap_or(1.0);
    let (overlay_w, overlay_h) = match window.outer_size() {
        Ok(size) if size.width > 0 && size.height > 0 => (size.width as i32, size.height as i32),
        _ => (
            (DEFAULT_OVERLAY_WIDTH as f64 * scale).round() as i32,
            (DEFAULT_OVERLAY_HEIGHT as f64 * scale).round() as i32,
        ),
    };

    let (cursor_x, cursor_y) = win32::get_cursor_pos();
    let monitor_rect = win32::get_monitor_work_area(cursor_x, cursor_y);
    let (x, y) = win32::compute_centered_position(overlay_w, overlay_h, monitor_rect);

    suppress_anchor_updates_for(&state, 120);
    let _ = window.set_position(Position::Physical(PhysicalPosition::new(x, y)));
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
}

#[tauri::command]
fn show_onboarding_centered(app: AppHandle) {
    show_centered_window(&app, true, true);
}

#[tauri::command]
fn get_autostart_enabled() -> Result<bool, String> {
    win32::get_autostart_enabled()
}

#[tauri::command]
fn set_autostart_enabled(enabled: bool) -> Result<(), String> {
    win32::set_autostart_enabled(enabled)
}

#[tauri::command]
fn set_tray_update_available(
    app: AppHandle,
    state: State<'_, OverlayState>,
    version: Option<String>,
    url: Option<String>,
) -> Result<(), String> {
    let clean_version = version
        .map(|v| v.trim().trim_start_matches('v').trim_start_matches('V').to_string())
        .filter(|v| !v.is_empty());
    let clean_url = url
        .map(|u| u.trim().to_string())
        .filter(|u| u.starts_with("https://") || u.starts_with("http://"));

    let show_update = clean_version.is_some() && clean_url.is_some();
    if let Ok(mut guard) = state.tray_update_url.lock() {
        *guard = if show_update { clean_url } else { None };
    }
    if let Ok(mut guard) = state.tray_update_version.lock() {
        *guard = if show_update {
            clean_version.clone()
        } else {
            None
        };
    }
    let active_locale = state
        .tray_locale
        .lock()
        .ok()
        .map(|g| g.clone())
        .unwrap_or_else(|| "en".to_string());

    let maybe_tray_state = state.tray_menu_state.lock().ok().and_then(|g| {
        g.as_ref().map(|t| TrayMenuState {
            tray: t.tray.clone(),
            status_item: t.status_item.clone(),
            update_item: t.update_item.clone(),
            test_item: t.test_item.clone(),
            settings_item: t.settings_item.clone(),
            sync_item: t.sync_item.clone(),
            quit_item: t.quit_item.clone(),
        })
    });

    if let Some(t) = maybe_tray_state {
        let status_sep = PredefinedMenuItem::separator(&app).map_err(|e| e.to_string())?;
        let sep = PredefinedMenuItem::separator(&app).map_err(|e| e.to_string())?;
        let menu = if let Some(ver) = clean_version.filter(|_| show_update) {
            let _ = t
                .update_item
                .set_text(format_tray_update_label(&active_locale, &ver));
            Menu::with_items(
                &app,
                &[
                    &t.status_item,
                    &t.update_item,
                    &status_sep,
                    &t.test_item,
                    &t.settings_item,
                    &t.sync_item,
                    &sep,
                    &t.quit_item,
                ],
            )
            .map_err(|e| e.to_string())?
        } else {
            Menu::with_items(
                &app,
                &[
                    &t.status_item,
                    &status_sep,
                    &t.test_item,
                    &t.settings_item,
                    &t.sync_item,
                    &sep,
                    &t.quit_item,
                ],
            )
            .map_err(|e| e.to_string())?
        };
        let _ = t.tray.set_menu(Some(menu));
    }

    Ok(())
}

#[tauri::command]
fn get_startup_context(state: State<'_, OverlayState>) -> StartupContext {
    StartupContext {
        started_with_autostart: state.started_with_autostart,
        poe2_running: win32::is_poe2_running(),
    }
}

fn apply_lifecycle_tick(
    app: &AppHandle,
    status_item: &MenuItem<tauri::Wry>,
    tray: &tauri::tray::TrayIcon<tauri::Wry>,
    alt_e_shortcut: Shortcut,
    alt_c_shortcut: Shortcut,
    alt_w_shortcut: Shortcut,
    detected_running: bool,
) {
    let state = app.state::<OverlayState>();
    let is_onboarding = state.is_onboarding.load(Ordering::SeqCst);
    let is_manual_open = state.is_manual_open.load(Ordering::SeqCst);
    let is_overlay_visible = app
        .get_webview_window("main")
        .is_some_and(|w| w.is_visible().unwrap_or(false));

    let actions = {
        let Ok(mut machine) = state.lifecycle_machine.lock() else {
            return;
        };
        machine.step(
            detected_running,
            is_onboarding,
            is_manual_open,
            is_overlay_visible,
        )
    };

    if actions.register_hotkey {
        let mut any_ok = false;
        match app.global_shortcut().register(alt_e_shortcut) {
            Ok(()) => {
                any_ok = true;
            }
            Err(err) => {
                eprintln!("Warning: unable to register Alt+E global shortcut: {err}");
            }
        }
        match app.global_shortcut().register(alt_c_shortcut) {
            Ok(()) => {
                any_ok = true;
            }
            Err(err) => {
                eprintln!("Warning: unable to register Alt+C global shortcut: {err}");
            }
        }
        match app.global_shortcut().register(alt_w_shortcut) {
            Ok(()) => {
                any_ok = true;
            }
            Err(err) => {
                eprintln!("Warning: unable to register Alt+W global shortcut: {err}");
            }
        }
        if any_ok {
            if let Ok(mut machine) = state.lifecycle_machine.lock() {
                machine.set_hotkey_registered(true);
            }
        }
    }

    if actions.unregister_hotkey {
        if let Err(err) = app.global_shortcut().unregister(alt_e_shortcut) {
            eprintln!("Warning: unable to unregister Alt+E global shortcut: {err}");
        }
        if let Err(err) = app.global_shortcut().unregister(alt_c_shortcut) {
            eprintln!("Warning: unable to unregister Alt+C global shortcut: {err}");
        }
        if let Err(err) = app.global_shortcut().unregister(alt_w_shortcut) {
            eprintln!("Warning: unable to unregister Alt+W global shortcut: {err}");
        }
        if let Ok(mut machine) = state.lifecycle_machine.lock() {
            machine.set_hotkey_registered(false);
        }
    }

    if actions.hide_overlay {
        hide_overlay_internal(app, None, false);
    }

    if actions.tray_status_label.is_some() || actions.tray_tooltip.is_some() {
        let active_locale = state
            .tray_locale
            .lock()
            .ok()
            .map(|g| g.clone())
            .unwrap_or_else(|| "en".to_string());
        let labels = tray_labels_for(&active_locale);
        if actions.tray_status_label.is_some() {
            let _ = status_item.set_text(if detected_running {
                labels.status_active
            } else {
                labels.status_standby
            });
        }
        if actions.tray_tooltip.is_some() {
            let _ = tray.set_tooltip(Some(if detected_running {
                labels.tooltip_active
            } else {
                labels.tooltip_standby
            }));
        }
    }
    if let Some(running) = actions.emit_running {
        let _ = app.emit("poe2-lifecycle", Poe2LifecycleEvent { running });
    }
}

#[tauri::command]
fn hide_to_tray(app: AppHandle) {
    app.state::<OverlayState>()
        .is_onboarding
        .store(false, Ordering::SeqCst);
    hide_overlay_internal(&app, None, false);
}

fn hide_inspector_window_internal(app: &AppHandle) {
    let Some(insp_win) = app.get_webview_window("inspector") else {
        return;
    };
    let was_focused = insp_win.is_focused().unwrap_or(false);
    #[cfg(windows)]
    if let Ok(hwnd) = insp_win.hwnd() {
        win32::hide_window_raw(hwnd.0 as isize);
    }
    let _ = insp_win.hide();

    if was_focused {
        if let Some(main_win) = app.get_webview_window("main") {
            if main_win.is_visible().unwrap_or(false) {
                let _ = main_win.set_focus();
            }
        }
    }
}

#[tauri::command]
fn show_inspector_window(
    app: AppHandle,
    height_logical: f64,
    anchor_y_offset_logical: f64,
    width_logical: Option<f64>,
    desired_offset_y_logical: Option<f64>,
) -> String {
    let Some(main_win) = app.get_webview_window("main") else {
        return "right".to_string();
    };
    let Some(insp_win) = app.get_webview_window("inspector") else {
        return "right".to_string();
    };

    if !main_win.is_visible().unwrap_or(false) {
        return "closed".to_string();
    }

    let scale = main_win.scale_factor().unwrap_or(1.0);
    let main_hwnd_raw = {
        #[cfg(windows)]
        {
            main_win.hwnd().ok().map(|h| h.0 as isize).unwrap_or(0)
        }
        #[cfg(not(windows))]
        {
            0
        }
    };

    let main_rect = win32::get_window_rect_raw(main_hwnd_raw).unwrap_or_else(|| {
        let pos = main_win
            .outer_position()
            .unwrap_or(PhysicalPosition::new(100, 100));
        let size = main_win.outer_size().ok();
        let w = size
            .map(|s| s.width as i32)
            .unwrap_or((DEFAULT_OVERLAY_WIDTH as f64 * scale).round() as i32);
        let h = size
            .map(|s| s.height as i32)
            .unwrap_or((DEFAULT_OVERLAY_HEIGHT as f64 * scale).round() as i32);
        win32::WindowRect {
            left: pos.x,
            top: pos.y,
            right: pos.x + w,
            bottom: pos.y + h,
        }
    });

    let work_area = win32::get_monitor_work_area_for_window(main_hwnd_raw).or_else(|| {
        win32::get_monitor_work_area(
            (main_rect.left + main_rect.right) / 2,
            (main_rect.top + main_rect.bottom) / 2,
        )
    });

    let insp_w_logical = width_logical
        .filter(|w| w.is_finite() && *w > 0.0)
        .unwrap_or(442.0)
        .clamp(300.0, 640.0);
    let insp_h_logical = if height_logical.is_finite() && height_logical > 0.0 {
        height_logical
    } else {
        420.0
    };
    let anchor_y_logical = if anchor_y_offset_logical.is_finite() {
        anchor_y_offset_logical
    } else {
        0.0
    };
    let desired_offset_y_logical_val = desired_offset_y_logical
        .filter(|v| v.is_finite())
        .unwrap_or(0.0);

    let insp_w_phys = (insp_w_logical * scale).round() as i32;
    let natural_h_phys = (insp_h_logical * scale).round() as i32;
    let anchor_y_phys = (anchor_y_logical * scale).round() as i32;
    let desired_offset_y_phys = (desired_offset_y_logical_val * scale).round() as i32;
    let gap_phys = (8.0 * scale).round() as i32;

    let placement = win32::compute_inspector_bounds(
        main_rect,
        insp_w_phys,
        natural_h_phys,
        anchor_y_phys,
        desired_offset_y_phys,
        gap_phys,
        work_area,
    );

    #[cfg(windows)]
    if let Ok(insp_hwnd) = insp_win.hwnd() {
        let hwnd_raw = insp_hwnd.0 as isize;
        let _ = win32::set_window_bounds_raw(
            hwnd_raw,
            placement.rect.left,
            placement.rect.top,
            placement.rect.width(),
            placement.rect.height(),
        );
        win32::show_window_raw(hwnd_raw);
        return match placement.side {
            win32::InspectorSide::Left => "left".to_string(),
            win32::InspectorSide::Right => "right".to_string(),
        };
    }

    let _ = insp_win.set_position(Position::Physical(PhysicalPosition::new(
        placement.rect.left,
        placement.rect.top,
    )));
    let _ = insp_win.set_size(Size::Logical(LogicalSize::new(
        placement.rect.width() as f64 / scale,
        placement.rect.height() as f64 / scale,
    )));
    let _ = insp_win.show();

    match placement.side {
        win32::InspectorSide::Left => "left".to_string(),
        win32::InspectorSide::Right => "right".to_string(),
    }
}

#[tauri::command]
fn hide_inspector_window(app: AppHandle) {
    hide_inspector_window_internal(&app);
}

#[tauri::command]
fn resize_overlay_height(
    app: AppHandle,
    height: f64,
    width: Option<f64>,
    well_panel_rect: Option<win32::WindowRect>,
) {
    if !height.is_finite() || height <= 0.0 {
        return;
    }
    let Some(window) = app.get_webview_window("main") else {
        return;
    };

    if let Some(rect) = well_panel_rect {
        if let Ok(mut guard) = app.state::<OverlayState>().active_well_panel_rect.lock() {
            *guard = Some(rect);
        }
    }

    let scale = window.scale_factor().unwrap_or(1.0);
    let current_pos = window
        .outer_position()
        .unwrap_or(PhysicalPosition::new(100, 100));
    let current_size = window.outer_size().ok();
    let cur_w_phys = current_size
        .map(|s| s.width as i32)
        .unwrap_or((DEFAULT_OVERLAY_WIDTH as f64 * scale).round() as i32);
    let cur_h_phys = current_size
        .map(|s| s.height as i32)
        .unwrap_or((DEFAULT_OVERLAY_HEIGHT as f64 * scale).round() as i32);

    let monitor_rect = win32::get_monitor_work_area(
        current_pos.x + cur_w_phys / 2,
        current_pos.y + cur_h_phys / 2,
    );

    let max_h_logical = monitor_rect
        .map(|m| (m.height() as f64 * MAX_OVERLAY_HEIGHT_RATIO) / scale)
        .unwrap_or(900.0);
    let min_h_logical = MIN_OVERLAY_HEIGHT_LOGICAL.min(max_h_logical);
    let clamped_h_logical = height.clamp(min_h_logical, max_h_logical).round();

    let cur_w_logical = (cur_w_phys as f64 / scale).round();
    let target_w_logical = match width {
        Some(w) if w.is_finite() && w > 0.0 => {
            let max_w_logical = monitor_rect
                .map(|m| (m.width() as f64 * 0.90) / scale)
                .unwrap_or(900.0);
            w.clamp(420.0_f64.min(max_w_logical), max_w_logical).round()
        }
        _ => cur_w_logical,
    };

    let new_w_phys = (target_w_logical * scale).round() as i32;
    let new_h_phys = (clamped_h_logical * scale).round() as i32;

    if (new_w_phys - cur_w_phys).abs() >= 2 || (new_h_phys - cur_h_phys).abs() >= 2 {
        let _ = window.set_size(Size::Logical(LogicalSize::new(
            target_w_logical,
            clamped_h_logical,
        )));
    }

    if let Some(bounds) = monitor_rect {
        let active_well_rect = well_panel_rect.or_else(|| {
            app.state::<OverlayState>()
                .active_well_panel_rect
                .lock()
                .ok()
                .and_then(|g| *g)
        });
        let (target_x, target_y) = if let Some(well_rect) = active_well_rect {
            well_of_souls::compute_well_overlay_position(
                well_rect,
                new_w_phys,
                new_h_phys,
                None,
                Some(bounds),
            )
        } else {
            win32::clamp_overlay_position_to_bounds(
                current_pos.x,
                current_pos.y,
                new_w_phys,
                new_h_phys,
                bounds,
            )
        };
        if (target_x - current_pos.x).abs() >= 1 || (target_y - current_pos.y).abs() >= 1 {
            let state = app.state::<OverlayState>();
            set_main_position_guarded(&window, &state, target_x, target_y);
        }
    }
}

#[tauri::command]
fn hide_and_refocus_game(app: AppHandle, hwnd: Option<isize>) {
    hide_overlay_internal(&app, hwnd, true);
}

#[tauri::command]
fn suppress_refocus_once(state: State<'_, OverlayState>) {
    state
        .suppress_next_focus_refocus
        .store(true, Ordering::SeqCst);
}

fn apply_well_overlay_position(
    app: &AppHandle,
    well_panel_rect: win32::WindowRect,
    game_rect: Option<win32::WindowRect>,
) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };

    if let Ok(mut guard) = app.state::<OverlayState>().active_well_panel_rect.lock() {
        *guard = Some(well_panel_rect);
    }

    let scale = window.scale_factor().unwrap_or(1.0);
    let (overlay_w, overlay_h) = match window.outer_size() {
        Ok(size) if size.width > 0 && size.height > 0 => (size.width as i32, size.height as i32),
        _ => (
            (DEFAULT_OVERLAY_WIDTH as f64 * scale).round() as i32,
            (DEFAULT_OVERLAY_HEIGHT as f64 * scale).round() as i32,
        ),
    };

    let resolved_game_rect = game_rect.or_else(|| {
        let preferred_hwnd = app
            .state::<OverlayState>()
            .last_poe_hwnd
            .lock()
            .ok()
            .and_then(|g| *g);
        win32::find_poe2_window_info(preferred_hwnd).map(|i| i.game_rect)
    });
    let center_x = (well_panel_rect.left + well_panel_rect.right) / 2;
    let center_y = (well_panel_rect.top + well_panel_rect.bottom) / 2;
    let monitor_rect = win32::get_monitor_work_area(center_x, center_y);

    let (x, y) = well_of_souls::compute_well_overlay_position(
        well_panel_rect,
        overlay_w,
        overlay_h,
        resolved_game_rect,
        monitor_rect,
    );

    eprintln!(
        "[WellOfSouls] Positionnement overlay: well=({},{},{},{}), overlay=({},{} {}x{})",
        well_panel_rect.left,
        well_panel_rect.top,
        well_panel_rect.right,
        well_panel_rect.bottom,
        x,
        y,
        overlay_w,
        overlay_h
    );
    let state = app.state::<OverlayState>();
    set_main_position_guarded(&window, &state, x, y);
}

#[tauri::command]
fn position_overlay_for_well(app: AppHandle, well_panel_rect: win32::WindowRect) {
    apply_well_overlay_position(&app, well_panel_rect, None);
}

#[tauri::command]
fn position_overlay_for_orderbook(
    app: AppHandle,
    cursor_x: i32,
    cursor_y: i32,
    avoid_left_x: Option<i32>,
    avoid_right_x: Option<i32>,
) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let state = app.state::<OverlayState>();
    let scale = window.scale_factor().unwrap_or(1.0);
    let (overlay_w, overlay_h) = match window.outer_size() {
        Ok(size) if size.width > 0 && size.height > 0 => (size.width as i32, size.height as i32),
        _ => (
            (DEFAULT_OVERLAY_WIDTH as f64 * scale).round() as i32,
            (DEFAULT_OVERLAY_HEIGHT as f64 * scale).round() as i32,
        ),
    };
    if state.is_pinned.load(Ordering::SeqCst) {
        let current_pos = get_valid_window_pos(&window);
        let anchor_pos = state
            .user_anchor
            .lock()
            .ok()
            .and_then(|g| *g)
            .or(current_pos);
        if let Some((ax, ay)) = anchor_pos {
            let bounds = win32::get_monitor_work_area(ax, ay).unwrap_or(win32::WindowRect {
                left: 0,
                top: 0,
                right: 1920,
                bottom: 1080,
            });
            let (cx, cy) =
                win32::clamp_overlay_position_to_bounds(ax, ay, overlay_w, overlay_h, bounds);
            if current_pos.is_none_or(|(px, py)| px != cx || py != cy) {
                set_main_position_guarded(&window, &state, cx, cy);
            }
        }
        return;
    }
    let preferred_hwnd = state.last_poe_hwnd.lock().ok().and_then(|g| *g);
    let game_rect = win32::find_poe2_window_info(preferred_hwnd).map(|i| i.game_rect);
    let monitor_rect = win32::get_monitor_work_area(cursor_x, cursor_y);
    let (x, y) = win32::compute_orderbook_overlay_position(
        cursor_x,
        cursor_y,
        avoid_left_x,
        avoid_right_x,
        overlay_w,
        overlay_h,
        game_rect,
        monitor_rect,
    );
    set_main_position_guarded(&window, &state, x, y);
}

#[tauri::command]
fn clear_well_anchor(state: State<'_, OverlayState>) {
    if let Ok(mut guard) = state.active_well_panel_rect.lock() {
        *guard = None;
    }
}

async fn capture_with_overlay_hidden<T, F>(
    app: &AppHandle,
    reposition_well: Option<(win32::WindowRect, win32::WindowRect)>,
    capture_fn: F,
) -> Result<(T, bool, Option<PhysicalPosition<i32>>), String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    let window_opt = app.get_webview_window("main");
    let overlay_hwnd_raw = {
        #[cfg(windows)]
        {
            window_opt
                .as_ref()
                .and_then(|w| w.hwnd().ok())
                .map(|h| h.0 as isize)
        }
        #[cfg(not(windows))]
        {
            None
        }
    };
    let overlay_was_visible = overlay_hwnd_raw
        .map(win32::is_window_visible_raw)
        .unwrap_or(false)
        || window_opt
            .as_ref()
            .is_some_and(|w| w.is_visible().unwrap_or(false));
    let prev_pos = if overlay_was_visible {
        window_opt.as_ref().and_then(|w| w.outer_position().ok())
    } else {
        None
    };

    if overlay_was_visible {
        let app_clone = app.clone();
        let (tx, rx) = tokio::sync::oneshot::channel();
        let _ = app.run_on_main_thread(move || {
            let st = app_clone.state::<OverlayState>();
            st.suppress_next_focus_refocus.store(true, Ordering::SeqCst);
            st.is_hidden_for_ocr.store(true, Ordering::SeqCst);
            if let Some(pos) = prev_pos {
                if pos.x > -16_000 && pos.y > -16_000 {
                    if let Ok(mut guard) = st.pending_restore_anchor.lock() {
                        *guard = Some((pos.x, pos.y));
                    }
                }
            }
            suppress_anchor_updates_for(&st, 300);
            if let Some((well_panel_rect, game_rect)) = reposition_well {
                apply_well_overlay_position(&app_clone, well_panel_rect, Some(game_rect));
            }
            if let Some(win) = app_clone.get_webview_window("main") {
                let _ = win.hide();
            }
            if let Some(hwnd) = overlay_hwnd_raw {
                win32::hide_window_raw(hwnd);
            }
            let _ = tx.send(());
        });
        let _ = rx.await;

        // Release UI thread while DWM finishes recompositing the desktop without the overlay
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        let _ = tauri::async_runtime::spawn_blocking(win32::flush_dwm_twice).await;
    }

    let capture_res = tauri::async_runtime::spawn_blocking(capture_fn)
        .await
        .map_err(|e| format!("Capture écran paniquée: {e}"))?;

    // Immediately re-show the overlay BEFORE OCR runs
    if overlay_was_visible {
        let app_clone = app.clone();
        let (tx, rx) = tokio::sync::oneshot::channel();
        let _ = app.run_on_main_thread(move || {
            let st = app_clone.state::<OverlayState>();
            if let Some((well_panel_rect, game_rect)) = reposition_well {
                apply_well_overlay_position(&app_clone, well_panel_rect, Some(game_rect));
            }
            if let Ok(mut guard) = st.last_shown_at.lock() {
                *guard = Some(Instant::now());
            }
            if let Some(win) = app_clone.get_webview_window("main") {
                suppress_anchor_updates_for(&st, 120);
                let _ = win.show();
                let _ = win.set_focus();
            }
            st.is_hidden_for_ocr.store(false, Ordering::SeqCst);
            if let Ok(mut guard) = st.pending_restore_anchor.lock() {
                *guard = None;
            }
            st.suppress_next_focus_refocus
                .store(false, Ordering::SeqCst);
            let _ = tx.send(());
        });
        let _ = rx.await;
    }

    let value = capture_res?;
    Ok((value, overlay_was_visible, prev_pos))
}

#[tauri::command]
async fn scan_well_of_souls(
    app: AppHandle,
    cursor_x: i32,
    cursor_y: i32,
    force_scan: bool,
) -> Result<well_of_souls::WellOfSoulsScanResult, String> {
    let preferred_hwnd = app
        .state::<OverlayState>()
        .last_poe_hwnd
        .lock()
        .ok()
        .and_then(|g| *g);

    let Some(poe_info) = win32::find_poe2_window_info(preferred_hwnd) else {
        let reason = "Fenêtre Path of Exile 2 introuvable.".to_string();
        eprintln!("[WellOfSouls] Scan ignoré: {reason}");
        return Ok(well_of_souls::WellOfSoulsScanResult {
            detected: false,
            mod_lines: Vec::new(),
            well_panel_rect: None,
            hud_viewport: None,
            raw_ocr_lines: Vec::new(),
            reason: Some(reason),
        });
    };

    let game_rect = poe_info.game_rect;
    let hud_viewport = if force_scan {
        well_of_souls::compute_hud_viewport(game_rect)
    } else {
        well_of_souls::compute_hud_viewport_for_cursor(game_rect, cursor_x, cursor_y)
    };

    if !force_scan && !well_of_souls::is_near_well_item_slot(hud_viewport, cursor_x, cursor_y) {
        let reason = format!(
            "Curseur ({cursor_x},{cursor_y}) hors de la zone slot Well of Souls (HUD {}x{} @ {},{}).",
            hud_viewport.width(),
            hud_viewport.height(),
            hud_viewport.left,
            hud_viewport.top
        );
        eprintln!("[WellOfSouls] Scan ignoré: {reason}");
        return Ok(well_of_souls::WellOfSoulsScanResult {
            detected: false,
            mod_lines: Vec::new(),
            well_panel_rect: None,
            hud_viewport: Some(hud_viewport),
            raw_ocr_lines: Vec::new(),
            reason: Some(reason),
        });
    }

    let well_panel_rect = well_of_souls::compute_well_panel_rect(hud_viewport);
    let well_ocr_rect = well_of_souls::compute_well_ocr_crop_rect(hud_viewport);

    // Return fresh pre-overlay scan computed during Alt+E before the overlay was shown.
    let pending_scan = if !force_scan {
        app.state::<OverlayState>()
            .pending_well_scan
            .lock()
            .ok()
            .and_then(|mut guard| {
                let pending = guard.take()?;
                if pending.captured_at.elapsed().as_millis() <= 2500
                    && pending.well_panel_rect == well_panel_rect
                {
                    Some(pending.result)
                } else {
                    None
                }
            })
    } else {
        if let Ok(mut guard) = app.state::<OverlayState>().pending_well_scan.lock() {
            *guard = None;
        }
        None
    };

    if let Some(pre_result) = pending_scan {
        if pre_result.detected {
            let app_clone = app.clone();
            let (tx, rx) = tokio::sync::oneshot::channel();
            let _ = app.run_on_main_thread(move || {
                apply_well_overlay_position(&app_clone, well_panel_rect, Some(game_rect));
                let _ = tx.send(());
            });
            let _ = rx.await;
        }
        eprintln!(
            "[WellOfSouls] Pre-scan consommé: wellPanelRect=({},{},{},{}), detected={}, choices={}, raw_lines={}",
            well_panel_rect.left,
            well_panel_rect.top,
            well_panel_rect.right,
            well_panel_rect.bottom,
            pre_result.detected,
            pre_result.mod_lines.len(),
            pre_result.raw_ocr_lines.len(),
        );
        return Ok(pre_result);
    }

    eprintln!(
        "[WellOfSouls] Scan: force_scan={force_scan}, wellPanelRect=({},{},{},{})",
        well_panel_rect.left,
        well_panel_rect.top,
        well_panel_rect.right,
        well_panel_rect.bottom,
    );

    let (bmp, overlay_was_visible, prev_pos) = capture_with_overlay_hidden(
        &app,
        Some((well_panel_rect, game_rect)),
        move || well_of_souls::capture_screen_rect_bgra(well_ocr_rect),
    )
    .await?;

    let bmp_w = bmp.width as f64;
    let bmp_h = bmp.height as f64;
    let ocr_rects = tauri::async_runtime::spawn_blocking(move || {
        well_of_souls::ocr_bgra_bitmap_lines(&bmp)
    })
    .await
    .map_err(|e| format!("OCR Windows paniqué: {e}"))??;

    let result = well_of_souls::extract_well_of_souls_from_ocr_rects(
        &ocr_rects,
        bmp_w,
        bmp_h,
        well_panel_rect,
        hud_viewport,
    );
    if !result.detected {
        let app_clone = app.clone();
        let (tx, rx) = tokio::sync::oneshot::channel();
        let _ = app.run_on_main_thread(move || {
            if let Ok(mut guard) = app_clone.state::<OverlayState>().active_well_panel_rect.lock() {
                *guard = None;
            }
            if !force_scan {
                if let (Some(win), Some(pos)) = (app_clone.get_webview_window("main"), prev_pos) {
                    let st = app_clone.state::<OverlayState>();
                    set_main_position_guarded(&win, &st, pos.x, pos.y);
                }
            }
            let _ = tx.send(());
        });
        let _ = rx.await;
    }

    eprintln!(
        "[WellOfSouls] OCR overlay_was_visible={overlay_was_visible} force_scan={force_scan} wellPanelRect=({},{},{},{}) detected={} choices={} raw_lines={} reason={}",
        well_panel_rect.left,
        well_panel_rect.top,
        well_panel_rect.right,
        well_panel_rect.bottom,
        result.detected,
        result.mod_lines.len(),
        result.raw_ocr_lines.len(),
        result.reason.as_deref().unwrap_or("ok")
    );
    for line in &result.raw_ocr_lines {
        eprintln!(
            "[WellOfSouls]   y={:.3} x={:.3} {:?}",
            line.y_ratio, line.x_ratio, line.text
        );
    }

    Ok(result)
}

#[tauri::command]
async fn scan_ritual_tribute(
    app: AppHandle,
    cursor_x: i32,
    cursor_y: i32,
    force_scan: bool,
) -> Result<ritual::RitualScanResult, String> {
    if !force_scan {
        let state = app.state::<OverlayState>();
        let well_active = state
            .active_well_panel_rect
            .lock()
            .ok()
            .is_some_and(|g| g.is_some());
        let well_pending_detected = state
            .pending_well_scan
            .lock()
            .ok()
            .is_some_and(|g| g.as_ref().is_some_and(|p| p.result.detected));
        if well_active || well_pending_detected {
            return Ok(ritual::RitualScanResult {
                detected: false,
                tribute_cost: None,
                defer_cost: None,
                available_tribute: None,
                ritual_panel_rect: None,
                raw_debug_lines: None,
            });
        }
    }

    let preferred_hwnd = app
        .state::<OverlayState>()
        .last_poe_hwnd
        .lock()
        .ok()
        .and_then(|g| *g);

    let Some(poe_info) = win32::find_poe2_window_info(preferred_hwnd) else {
        return Ok(ritual::RitualScanResult {
            detected: false,
            tribute_cost: None,
            defer_cost: None,
            available_tribute: None,
            ritual_panel_rect: None,
            raw_debug_lines: None,
        });
    };

    let game_rect = poe_info.game_rect;
    let hud_viewport = if force_scan {
        well_of_souls::compute_hud_viewport(game_rect)
    } else {
        ritual::compute_hud_viewport_for_ritual(game_rect, cursor_x, cursor_y)
    };

    if !force_scan && !ritual::is_in_ritual_zone(hud_viewport, cursor_x, cursor_y) {
        return Ok(ritual::RitualScanResult {
            detected: false,
            tribute_cost: None,
            defer_cost: None,
            available_tribute: None,
            ritual_panel_rect: None,
            raw_debug_lines: None,
        });
    }

    let ritual_panel_rect = ritual::compute_ritual_panel_rect(hud_viewport);
    let tooltip_rect = ritual::compute_ritual_tooltip_rect(hud_viewport, game_rect, cursor_x, cursor_y);

    let pending_capture = if !force_scan {
        app.state::<OverlayState>()
            .pending_ritual_capture
            .lock()
            .ok()
            .and_then(|mut guard| {
                let pending = guard.take()?;
                if pending.captured_at.elapsed().as_millis() <= 3000
                    && pending.ritual_panel_rect == ritual_panel_rect
                {
                    Some(pending)
                } else {
                    None
                }
            })
    } else {
        if let Ok(mut guard) = app.state::<OverlayState>().pending_ritual_capture.lock() {
            *guard = None;
        }
        None
    };

    let (panel_bmp, tooltip_bmp, eff_tooltip_rect, eff_cx, eff_cy) =
        if let Some(pending) = pending_capture {
            (
                pending.panel_bitmap,
                pending.tooltip_bitmap,
                pending.tooltip_rect,
                pending.cursor_x,
                pending.cursor_y,
            )
        } else {
            let ((p_bmp, t_bmp), _, _) = capture_with_overlay_hidden(&app, None, move || {
                let p = well_of_souls::capture_screen_rect_bgra(ritual_panel_rect)?;
                let t = well_of_souls::capture_screen_rect_bgra(tooltip_rect)?;
                Ok((p, t))
            })
            .await?;
            (p_bmp, t_bmp, tooltip_rect, cursor_x, cursor_y)
        };

    let (panel_lines, tooltip_lines) = tauri::async_runtime::spawn_blocking(move || {
        let p_lines = well_of_souls::ocr_bgra_bitmap(&panel_bmp)?;
        let t_lines = well_of_souls::ocr_bgra_bitmap(&tooltip_bmp)?;
        Ok::<_, String>((p_lines, t_lines))
    })
    .await
    .map_err(|e| format!("OCR Ritual paniqué: {e}"))??;

    let result = ritual::extract_ritual_from_ocr_lines(
        &panel_lines,
        &tooltip_lines,
        ritual_panel_rect,
        eff_tooltip_rect,
        eff_cx,
        eff_cy,
    );

    eprintln!(
        "[Ritual] OCR force_scan={force_scan} detected={} tribute={:?} defer={:?} avail={:?}",
        result.detected, result.tribute_cost, result.defer_cost, result.available_tribute
    );

    Ok(result)
}

#[tauri::command]
async fn scan_runeshape_combinations(
    app: AppHandle,
) -> Result<runeshape::RuneshapeScanEvent, String> {
    let my_seq = app
        .state::<OverlayState>()
        .scan_seq
        .fetch_add(1, Ordering::SeqCst)
        + 1;
    let preferred_hwnd = app
        .state::<OverlayState>()
        .last_poe_hwnd
        .lock()
        .ok()
        .and_then(|g| *g);

    let Some(poe_info) = win32::find_poe2_window_info(preferred_hwnd) else {
        return Ok(runeshape::RuneshapeScanEvent {
            detected: false,
            lines: Vec::new(),
            panel_rect: None,
            scan_seq: Some(my_seq),
            header_text: None,
            raw_ocr_lines: Vec::new(),
            reason: Some("Fenêtre Path of Exile 2 introuvable.".to_string()),
        });
    };

    let runeshape_crop = runeshape::compute_runeshape_capture_rect(poe_info.game_rect);

    // Strictly avoid hiding or moving the overlay when it does NOT overlap the left-half Runeshape crop.
    let overlay_rect = app
        .get_webview_window("main")
        .filter(|w| w.is_visible().unwrap_or(false))
        .and_then(|w| get_valid_window_rect(&w));
    let overlaps = overlay_rect
        .is_some_and(|ov_rect| win32::rects_overlap(ov_rect, runeshape_crop));

    let bmp = if overlaps {
        let (captured, _, _) = capture_with_overlay_hidden(&app, None, move || {
            well_of_souls::capture_screen_rect_bgra(runeshape_crop)
        })
        .await?;
        captured
    } else {
        tauri::async_runtime::spawn_blocking(move || {
            well_of_souls::capture_screen_rect_bgra(runeshape_crop)
        })
        .await
        .map_err(|e| format!("Capture écran Runeshape paniquée: {e}"))??
    };

    let result = tauri::async_runtime::spawn_blocking(move || {
        let pass1 = well_of_souls::ocr_bgra_bitmap_rects_with_gap(&bmp, 24.0)?;
        Ok::<_, String>(runeshape::scan_runeshape_from_bitmap(
            &bmp,
            runeshape_crop,
            pass1,
            Some(my_seq),
        ))
    })
    .await
    .map_err(|e| format!("OCR Runeshape paniqué: {e}"))??;

    eprintln!(
        "[Runeshape] manual scan seq={my_seq} overlaps={overlaps} detected={} lines={} reason={}",
        result.detected,
        result.lines.len(),
        result.reason.as_deref().unwrap_or("ok")
    );

    Ok(result)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let http_state = http::HttpClientState::new().expect("failed to initialize HTTP client");

    let alt_e_shortcut = Shortcut::new(Some(Modifiers::ALT), Code::KeyE);
    let alt_c_shortcut = Shortcut::new(Some(Modifiers::ALT), Code::KeyC);
    let alt_w_shortcut = Shortcut::new(Some(Modifiers::ALT), Code::KeyW);

    tauri::Builder::default()
        .manage(http_state)
        .manage(OverlayState::default())
        .manage(stash::StashRuntimeState::default())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }

                    // Alt+C: instant Currency Exchange Companion (no Ctrl+C, no OCR)
                    if shortcut == &alt_c_shortcut {
                        let app_handle = app.clone();
                        let _ = app.run_on_main_thread(move || {
                            let (cursor_x, cursor_y) = win32::get_cursor_pos();
                            let preferred_hwnd = app_handle
                                .state::<OverlayState>()
                                .last_poe_hwnd
                                .lock()
                                .ok()
                                .and_then(|g| *g);
                            let poe_info = win32::find_poe2_window_info(preferred_hwnd);
                            let already_visible = app_handle
                                .get_webview_window("main")
                                .and_then(|w| w.is_visible().ok())
                                .unwrap_or(false);
                            let state_ref = app_handle.state::<OverlayState>();
                            state_ref.is_onboarding.store(false, Ordering::SeqCst);
                            state_ref.is_manual_open.store(true, Ordering::SeqCst);
                            show_overlay_near(
                                &app_handle,
                                cursor_x,
                                cursor_y,
                                poe_info.as_ref().map(|i| i.game_rect),
                                poe_info.as_ref().map(|i| i.hwnd),
                                already_visible,
                                false,
                                None,
                                false,
                                None,
                            );
                            let _ = app_handle.emit("open-currency-exchange", ());
                        });
                        return;
                    }

                    // Alt+W: deterministic Stash Wealth View toggle (no Ctrl+C, no OCR, no flash)
                    if shortcut == &alt_w_shortcut {
                        let app_handle = app.clone();
                        let _ = app.run_on_main_thread(move || {
                            let state_ref = app_handle.state::<OverlayState>();
                            let already_visible = app_handle
                                .get_webview_window("main")
                                .and_then(|w| w.is_visible().ok())
                                .unwrap_or(false);
                            let current_view = state_ref
                                .active_view
                                .lock()
                                .ok()
                                .map(|g| g.clone())
                                .unwrap_or_default();
                            let preferred_hwnd = state_ref
                                .last_poe_hwnd
                                .lock()
                                .ok()
                                .and_then(|g| *g);

                            if already_visible && current_view == "stash" {
                                state_ref.is_hidden_for_ocr.store(false, Ordering::SeqCst);
                                if let Ok(mut guard) = state_ref.pending_restore_anchor.lock() {
                                    *guard = None;
                                }
                                if let Some(main_win) = app_handle.get_webview_window("main") {
                                    let _ = main_win.hide();
                                }
                                if let Some(hwnd) = preferred_hwnd {
                                    let _ = win32::refocus_window(hwnd);
                                }
                                return;
                            }

                            let (cursor_x, cursor_y) = win32::get_cursor_pos();
                            let poe_info = win32::find_poe2_window_info(preferred_hwnd);
                            state_ref.is_onboarding.store(false, Ordering::SeqCst);
                            state_ref.is_manual_open.store(true, Ordering::SeqCst);
                            if let Ok(mut guard) = state_ref.active_view.lock() {
                                *guard = "stash".to_string();
                            }
                            // Switch frontend view BEFORE showing window so previous item never flashes
                            let _ = app_handle.emit("open-stash-wealth", ());
                            show_overlay_near(
                                &app_handle,
                                cursor_x,
                                cursor_y,
                                poe_info.as_ref().map(|i| i.game_rect),
                                poe_info.as_ref().map(|i| i.hwnd),
                                already_visible,
                                false,
                                None,
                                false,
                                None,
                            );
                        });
                        return;
                    }

                    if shortcut != &alt_e_shortcut {
                        return;
                    }

                    let state = app.state::<OverlayState>();
                    let my_seq = state.scan_seq.fetch_add(1, Ordering::SeqCst) + 1;
                    if state
                        .is_capturing
                        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
                        .is_err()
                    {
                        eprintln!("[Alt+E] seq={my_seq} skipped (previous capture in flight)");
                        return;
                    }

                    let app_handle = app.clone();
                    std::thread::spawn(move || {
                        let preferred_hwnd = app_handle
                            .state::<OverlayState>()
                            .last_poe_hwnd
                            .lock()
                            .ok()
                            .and_then(|g| *g);

                        let overlay_win = app_handle.get_webview_window("main");
                        let overlay_hwnd_raw = {
                            #[cfg(windows)]
                            {
                                overlay_win
                                    .as_ref()
                                    .and_then(|w| w.hwnd().ok())
                                    .map(|h| h.0 as isize)
                            }
                            #[cfg(not(windows))]
                            {
                                None
                            }
                        };
                        let raw_is_visible = overlay_hwnd_raw
                            .map(win32::is_window_visible_raw)
                            .unwrap_or(false)
                            || overlay_win
                                .as_ref()
                                .is_some_and(|w| w.is_visible().unwrap_or(false));
                        let hidden_for_ocr_at_start = app_handle
                            .state::<OverlayState>()
                            .is_hidden_for_ocr
                            .load(Ordering::SeqCst);
                        let was_visible_before_capture = raw_is_visible || hidden_for_ocr_at_start;
                        let overlay_is_active = was_visible_before_capture
                            || overlay_win
                                .as_ref()
                                .is_some_and(|w| w.is_focused().unwrap_or(false));
                        let overlay_rect_before_capture = if raw_is_visible {
                            overlay_win.as_ref().and_then(get_valid_window_rect)
                        } else {
                            None
                        };
                        let pending_restore_anchor = app_handle
                            .state::<OverlayState>()
                            .pending_restore_anchor
                            .lock()
                            .ok()
                            .and_then(|g| *g);
                        let stored_anchor = app_handle
                            .state::<OverlayState>()
                            .user_anchor
                            .lock()
                            .ok()
                            .and_then(|g| *g);
                        let anchor_before_capture = if raw_is_visible {
                            overlay_rect_before_capture
                                .map(|r| (r.left, r.top))
                                .or(pending_restore_anchor)
                                .or(stored_anchor)
                        } else if hidden_for_ocr_at_start {
                            pending_restore_anchor.or(stored_anchor)
                        } else {
                            stored_anchor
                        };
                        let mut did_hide_for_ocr = false;

                        let (cursor_x, cursor_y) = win32::get_cursor_pos();
                        let fg = win32::get_foreground_poe_info();
                        let poe_is_foreground = fg.as_ref().is_some_and(|info| info.is_poe2);
                        let poe_info = if poe_is_foreground {
                            fg
                        } else {
                            win32::find_poe2_window_info(preferred_hwnd)
                        };

                        let should_capture = win32::should_trigger_alt_e(
                            poe_is_foreground,
                            overlay_is_active,
                            poe_info.as_ref().map(|i| i.game_rect),
                            cursor_x,
                            cursor_y,
                        );

                        if should_capture {
                            // Never hide the main overlay for a standard Alt+E text price-check.
                            // Only close the secondary inspector window and return focus to PoE2 if needed.
                            {
                                let app_clone = app_handle.clone();
                                let _ = app_handle.run_on_main_thread(move || {
                                    hide_inspector_window_internal(&app_clone);
                                });
                            }

                            if !poe_is_foreground {
                                if let Some(ref info) = poe_info {
                                    let _ = win32::refocus_window(info.hwnd);
                                    let focus_deadline =
                                        Instant::now() + std::time::Duration::from_millis(220);
                                    while Instant::now() < focus_deadline {
                                        if win32::get_foreground_poe_info()
                                            .is_some_and(|cur| cur.is_poe2)
                                        {
                                            break;
                                        }
                                        std::thread::sleep(std::time::Duration::from_millis(15));
                                    }
                                    // Brief settle so PoE2 updates hovered item tooltip under the cursor
                                    std::thread::sleep(std::time::Duration::from_millis(45));
                                }
                            }

                            if let Ok(mut guard) = app_handle
                                .state::<OverlayState>()
                                .active_well_panel_rect
                                .lock()
                            {
                                *guard = None;
                            }
                            if let Ok(mut guard) = app_handle
                                .state::<OverlayState>()
                                .pending_well_scan
                                .lock()
                            {
                                *guard = None;
                            }
                            if let Ok(mut guard) = app_handle
                                .state::<OverlayState>()
                                .pending_ritual_capture
                                .lock()
                            {
                                *guard = None;
                            }

                            // Helper: hide main overlay strictly for OCR only when it overlaps the target crop.
                            let hide_for_ocr_if_overlapping = |target_crop: win32::WindowRect,
                                                               did_hide: &mut bool| {
                                if !was_visible_before_capture || *did_hide {
                                    return;
                                }
                                let overlaps = overlay_rect_before_capture
                                    .is_some_and(|ov_rect| win32::rects_overlap(ov_rect, target_crop));
                                if !overlaps {
                                    return;
                                }
                                *did_hide = true;
                                let app_clone = app_handle.clone();
                                let saved_anchor = anchor_before_capture;
                                let (tx, rx) = std::sync::mpsc::sync_channel(1);
                                let _ = app_handle.run_on_main_thread(move || {
                                    let st = app_clone.state::<OverlayState>();
                                    st.suppress_next_focus_refocus.store(true, Ordering::SeqCst);
                                    st.is_hidden_for_ocr.store(true, Ordering::SeqCst);
                                    if let Some(pos) = saved_anchor {
                                        if let Ok(mut guard) = st.pending_restore_anchor.lock() {
                                            *guard = Some(pos);
                                        }
                                    }
                                    suppress_anchor_updates_for(&st, 300);
                                    if let Some(hwnd) = overlay_hwnd_raw {
                                        win32::hide_window_raw(hwnd);
                                    }
                                    if let Some(w) = app_clone.get_webview_window("main") {
                                        let _ = w.hide();
                                    }
                                    let _ = tx.send(());
                                });
                                let _ = rx.recv_timeout(std::time::Duration::from_millis(120));
                                std::thread::sleep(std::time::Duration::from_millis(80));
                                win32::flush_dwm_twice();
                            };

                            // Pre-capture a wide GDI bitmap around the cursor BEFORE releasing Alt
                            // or sending Ctrl+C, only when the overlay does NOT overlap the crop rect
                            // (so standard item price-checks never blink or hide).
                            let pre_ocr_capture: Option<(
                                win32::WindowRect,
                                i32,
                                i32,
                                well_of_souls::CapturedBitmap,
                            )> = poe_info.as_ref().and_then(|info| {
                                let (pre_cx, pre_cy) = win32::get_cursor_pos();
                                let crop = well_of_souls::compute_orderbook_ocr_crop(
                                    info.game_rect,
                                    pre_cx,
                                    pre_cy,
                                )?;
                                if was_visible_before_capture
                                    && overlay_rect_before_capture
                                        .is_some_and(|ov_rect| win32::rects_overlap(ov_rect, crop))
                                {
                                    return None;
                                }
                                match well_of_souls::capture_screen_rect_bgra(crop) {
                                    Ok(bmp) => Some((crop, pre_cx, pre_cy, bmp)),
                                    Err(err) => {
                                        eprintln!("[CurrencyOCR] pre-capture failed: {err}");
                                        None
                                    }
                                }
                            });

                            let capture = win32::capture_item_text();
                            let elevation = win32::check_elevation_mismatch();

                            // Pre-capture & OCR Well of Souls BEFORE showing the overlay,
                            // so if "WELL OF SOULS" is detected, the overlay opens directly at
                            // wellPanelRect.right + 14px without ever overlapping the Well panel.
                            let mut detected_well_rect: Option<win32::WindowRect> = None;
                            let mut detected_runeshape: Option<runeshape::RuneshapeScanEvent> = None;
                            let mut fallback_ocr_text: Option<String> = None;
                            let mut fallback_ocr_capture: Option<well_of_souls::CursorOcrPayload> = None;
                            if capture.ok {
                                // Normal item/stash capture succeeded: free the GDI bitmap without running WinRT OCR.
                                drop(pre_ocr_capture);
                                if let Some(game_rect) = capture.game_rect {
                                    if well_of_souls::should_pre_capture_well(
                                        game_rect,
                                        capture.cursor_x,
                                        capture.cursor_y,
                                        &capture.raw_text,
                                    ) {
                                        let hud = well_of_souls::compute_hud_viewport_for_cursor(
                                            game_rect,
                                            capture.cursor_x,
                                            capture.cursor_y,
                                        );
                                        let well_rect = well_of_souls::compute_well_panel_rect(hud);
                                        let well_ocr_rect = well_of_souls::compute_well_ocr_crop_rect(hud);
                                        hide_for_ocr_if_overlapping(well_ocr_rect, &mut did_hide_for_ocr);
                                        if let Ok(bmp) = well_of_souls::capture_screen_rect_bgra(well_ocr_rect) {
                                            let bmp_w = bmp.width as f64;
                                            let bmp_h = bmp.height as f64;
                                            if let Ok(ocr_rects) = well_of_souls::ocr_bgra_bitmap_lines(&bmp) {
                                                let scan_res =
                                                    well_of_souls::extract_well_of_souls_from_ocr_rects(
                                                        &ocr_rects,
                                                        bmp_w,
                                                        bmp_h,
                                                        well_rect,
                                                        hud,
                                                    );
                                                eprintln!(
                                                    "[WellOfSouls] Alt+E pre-capture: overlay_was_visible={overlay_is_active} wellPanelRect=({},{},{},{}) detected={} choices={} raw_lines={} reason={}",
                                                    well_rect.left,
                                                    well_rect.top,
                                                    well_rect.right,
                                                    well_rect.bottom,
                                                    scan_res.detected,
                                                    scan_res.mod_lines.len(),
                                                    scan_res.raw_ocr_lines.len(),
                                                    scan_res.reason.as_deref().unwrap_or("ok")
                                                );
                                                for line in &scan_res.raw_ocr_lines {
                                                    eprintln!(
                                                        "[WellOfSouls]   y={:.3} x={:.3} {:?}",
                                                        line.y_ratio, line.x_ratio, line.text
                                                    );
                                                }
                                                if scan_res.detected {
                                                    detected_well_rect = Some(well_rect);
                                                }
                                                let setting_debug = settings::resolve_settings_dir(&app_handle)
                                                    .ok()
                                                    .and_then(|d| settings::load_settings_with_migration(&d).ok())
                                                    .is_some_and(|(s, _)| s.ocr_debug);
                                                if ocr_debug::is_ocr_debug_enabled(setting_debug) {
                                                    let win_bmp = ocr_debug::capture_poe2_rect_bgra(game_rect)
                                                        .unwrap_or_else(|_| bmp.clone());
                                                    let rel_rect = win32::WindowRect {
                                                        left: well_ocr_rect.left - game_rect.left,
                                                        top: well_ocr_rect.top - game_rect.top,
                                                        right: well_ocr_rect.right - game_rect.left,
                                                        bottom: well_ocr_rect.bottom - game_rect.top,
                                                    };
                                                    let zones = vec![ocr_debug::DebugCropZone {
                                                        name: "well-ocr".to_string(),
                                                        rect: rel_rect,
                                                        color_rgb: [105, 200, 120],
                                                        bitmap: bmp.clone(),
                                                    }];
                                                    let raw_dump = ocr_debug::format_ocr_lines_raw(&ocr_rects);
                                                    let parsed_json = serde_json::to_value(&scan_res)
                                                        .unwrap_or_else(|_| serde_json::json!({}));
                                                    let _ = ocr_debug::dump_ocr_debug_bundle(
                                                        std::path::Path::new("ocr-debug"),
                                                        "well-of-souls",
                                                        &win_bmp,
                                                        &zones,
                                                        &raw_dump,
                                                        &parsed_json,
                                                    );
                                                }
                                                if let Ok(mut guard) = app_handle
                                                    .state::<OverlayState>()
                                                    .pending_well_scan
                                                    .lock()
                                                {
                                                    *guard = Some(well_of_souls::PendingWellScan {
                                                        captured_at: Instant::now(),
                                                        well_panel_rect: well_rect,
                                                        result: scan_res,
                                                    });
                                                }
                                            }
                                        }
                                    } else if ritual::should_pre_capture_ritual(
                                        game_rect,
                                        capture.cursor_x,
                                        capture.cursor_y,
                                    ) {
                                        let hud = ritual::compute_hud_viewport_for_ritual(
                                            game_rect,
                                            capture.cursor_x,
                                            capture.cursor_y,
                                        );
                                        let ritual_panel_rect = ritual::compute_ritual_panel_rect(hud);
                                        let tooltip_rect = ritual::compute_ritual_tooltip_rect(
                                            hud,
                                            game_rect,
                                            capture.cursor_x,
                                            capture.cursor_y,
                                        );
                                        hide_for_ocr_if_overlapping(ritual_panel_rect, &mut did_hide_for_ocr);
                                        hide_for_ocr_if_overlapping(tooltip_rect, &mut did_hide_for_ocr);
                                        if let (Ok(panel_bitmap), Ok(tooltip_bitmap)) = (
                                            well_of_souls::capture_screen_rect_bgra(ritual_panel_rect),
                                            well_of_souls::capture_screen_rect_bgra(tooltip_rect),
                                        ) {
                                            if let Ok(mut guard) = app_handle
                                                .state::<OverlayState>()
                                                .pending_ritual_capture
                                                .lock()
                                            {
                                                *guard = Some(ritual::PendingRitualCapture {
                                                    captured_at: Instant::now(),
                                                    hud_viewport: hud,
                                                    ritual_panel_rect,
                                                    tooltip_rect,
                                                    cursor_x: capture.cursor_x,
                                                    cursor_y: capture.cursor_y,
                                                    panel_bitmap,
                                                    tooltip_bitmap,
                                                });
                                            }
                                        }
                                    }
                                }
                            } else {
                                // Currency Exchange OCR fallback when Ctrl+C returns nothing.
                                // Reuses the wide GDI bitmap captured BEFORE Alt was released so the
                                // `AVAILABLE TRADES / COMPETING TRADES` tooltip is preserved intact.
                                let ocr_source = pre_ocr_capture.or_else(|| {
                                    let game_rect = capture.game_rect?;
                                    let crop = well_of_souls::compute_orderbook_ocr_crop(
                                        game_rect,
                                        capture.cursor_x,
                                        capture.cursor_y,
                                    )?;
                                    hide_for_ocr_if_overlapping(crop, &mut did_hide_for_ocr);
                                    let bmp = well_of_souls::capture_screen_rect_bgra(crop).ok()?;
                                    Some((crop, capture.cursor_x, capture.cursor_y, bmp))
                                });

                                if let Some((crop, ocr_cx, ocr_cy, bmp)) = ocr_source {
                                    let (win_w, win_h) = capture
                                        .game_rect
                                        .map(|r| (r.width(), r.height()))
                                        .unwrap_or((bmp.width, bmp.height));
                                    if let Ok((rect_lines, debug_note)) =
                                        well_of_souls::ocr_orderbook_two_pass(&bmp, win_w, win_h)
                                    {
                                        let joined = rect_lines
                                            .iter()
                                            .map(|l| l.text.trim())
                                            .filter(|t| !t.is_empty())
                                            .collect::<Vec<_>>()
                                            .join("\n");
                                        if !joined.is_empty() {
                                            let has_orderbook_markers = rect_lines.iter().any(|l| {
                                                let u = l.text.to_ascii_uppercase();
                                                u.contains("AVAILABLE")
                                                    || u.contains("COMPETING")
                                                    || u.contains("TRADES")
                                            });
                                            let sees_runeshape_header =
                                                runeshape::find_runeshape_header_rect(&rect_lines)
                                                    .is_some();

                                            // Check for Runeshape Combinations on the left half when
                                            // its header is visible or when no orderbook is detected.
                                            if sees_runeshape_header || !has_orderbook_markers {
                                                if let Some(game_rect) = capture.game_rect {
                                                    let rs_crop =
                                                        runeshape::compute_runeshape_capture_rect(
                                                            game_rect,
                                                        );
                                                    hide_for_ocr_if_overlapping(
                                                        rs_crop,
                                                        &mut did_hide_for_ocr,
                                                    );
                                                    if let Ok(rs_bmp) =
                                                        well_of_souls::capture_screen_rect_bgra(
                                                            rs_crop,
                                                        )
                                                    {
                                                        if let Ok(rs_pass1) = well_of_souls::ocr_bgra_bitmap_rects_with_gap(&rs_bmp, 24.0) {
                                                            let rs_scan = runeshape::scan_runeshape_from_bitmap(
                                                                &rs_bmp,
                                                                rs_crop,
                                                                rs_pass1,
                                                                Some(my_seq),
                                                            );
                                                            if rs_scan.detected {
                                                                eprintln!(
                                                                    "[Runeshape] Alt+E detected seq={my_seq} lines={} header={:?} reason={}",
                                                                    rs_scan.lines.len(),
                                                                    rs_scan.header_text,
                                                                    rs_scan.reason.as_deref().unwrap_or("ok")
                                                                );
                                                                detected_runeshape = Some(rs_scan);
                                                            }
                                                        }
                                                    }
                                                }
                                            }

                                            if detected_runeshape.is_none() {
                                            let cursor_rel_x = (ocr_cx - crop.left) as f64;
                                            let cursor_rel_y = (ocr_cy - crop.top) as f64;
                                            eprintln!(
                                                "[CurrencyOCR] fallback segments={} cursorRel=({:.0},{:.0}) crop=({},{},{},{}) note={}",
                                                rect_lines.len(),
                                                cursor_rel_x,
                                                cursor_rel_y,
                                                crop.left,
                                                crop.top,
                                                crop.right,
                                                crop.bottom,
                                                debug_note.as_deref().unwrap_or("ok")
                                            );
                                            fallback_ocr_text = Some(joined.clone());
                                            fallback_ocr_capture = Some(well_of_souls::CursorOcrPayload {
                                                cursor_rel_x,
                                                cursor_rel_y,
                                                capture_width: crop.width() as f64,
                                                capture_height: crop.height() as f64,
                                                capture_origin_x: crop.left as f64,
                                                capture_origin_y: crop.top as f64,
                                                lines: rect_lines.clone(),
                                                raw_text: joined.clone(),
                                                debug_note: debug_note.clone(),
                                            });
                                            let setting_debug = settings::resolve_settings_dir(&app_handle)
                                                .ok()
                                                .and_then(|d| settings::load_settings_with_migration(&d).ok())
                                                .is_some_and(|(s, _)| s.ocr_debug);
                                            if ocr_debug::is_ocr_debug_enabled(setting_debug) {
                                                let win_bmp = capture
                                                    .game_rect
                                                    .and_then(|gr| ocr_debug::capture_poe2_rect_bgra(gr).ok())
                                                    .unwrap_or_else(|| bmp.clone());
                                                let rel_rect = match capture.game_rect {
                                                    Some(gr) => win32::WindowRect {
                                                        left: crop.left - gr.left,
                                                        top: crop.top - gr.top,
                                                        right: crop.right - gr.left,
                                                        bottom: crop.bottom - gr.top,
                                                    },
                                                    None => win32::WindowRect {
                                                        left: 0,
                                                        top: 0,
                                                        right: bmp.width,
                                                        bottom: bmp.height,
                                                    },
                                                };
                                                let zones = vec![ocr_debug::DebugCropZone {
                                                    name: "orderbook".to_string(),
                                                    rect: rel_rect,
                                                    color_rgb: [230, 185, 75],
                                                    bitmap: bmp.clone(),
                                                }];
                                                let raw_dump = ocr_debug::format_ocr_lines_raw(&rect_lines);
                                                let parsed_json = serde_json::json!({
                                                    "mode": "live-offers",
                                                    "cursorRelX": cursor_rel_x,
                                                    "cursorRelY": cursor_rel_y,
                                                    "crop": crop,
                                                    "gameRect": capture.game_rect,
                                                    "debugNote": debug_note,
                                                    "lines": rect_lines,
                                                });
                                                if let Ok(dir) = ocr_debug::dump_ocr_debug_bundle(
                                                    std::path::Path::new("ocr-debug"),
                                                    "live-offers",
                                                    &win_bmp,
                                                    &zones,
                                                    &raw_dump,
                                                    &parsed_json,
                                                ) {
                                                    eprintln!("[CurrencyOCR] debug dump saved to {}", dir.display());
                                                }
                                            }
                                            }
                                        }
                                    }
                                }

                                // Fallback Runeshape check if pre_ocr_capture was unavailable or empty
                                if detected_runeshape.is_none() && fallback_ocr_capture.is_none() {
                                    if let Some(game_rect) = capture.game_rect {
                                        let rs_crop =
                                            runeshape::compute_runeshape_capture_rect(game_rect);
                                        hide_for_ocr_if_overlapping(rs_crop, &mut did_hide_for_ocr);
                                        if let Ok(rs_bmp) =
                                            well_of_souls::capture_screen_rect_bgra(rs_crop)
                                        {
                                            if let Ok(rs_pass1) =
                                                well_of_souls::ocr_bgra_bitmap_rects_with_gap(
                                                    &rs_bmp, 24.0,
                                                )
                                            {
                                                let rs_scan = runeshape::scan_runeshape_from_bitmap(
                                                    &rs_bmp,
                                                    rs_crop,
                                                    rs_pass1,
                                                    Some(my_seq),
                                                );
                                                if rs_scan.detected {
                                                    eprintln!(
                                                        "[Runeshape] Alt+E fallback detected seq={my_seq} lines={}",
                                                        rs_scan.lines.len()
                                                    );
                                                    detected_runeshape = Some(rs_scan);
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            let state_ref = app_handle.state::<OverlayState>();
                            if state_ref.scan_seq.load(Ordering::SeqCst) != my_seq {
                                eprintln!("[Alt+E] seq={my_seq} superseded before emit; dropping stale result");
                                state_ref.is_capturing.store(false, Ordering::SeqCst);
                                return;
                            }
                            state_ref.is_onboarding.store(false, Ordering::SeqCst);
                            state_ref.is_manual_open.store(false, Ordering::SeqCst);
                            if let Ok(mut guard) = state_ref.active_view.lock() {
                                *guard = "pricecheck".to_string();
                            }
                            let _ = app_handle.emit("force-view-pricecheck", ());

                            if did_hide_for_ocr {
                                app_handle
                                    .state::<OverlayState>()
                                    .suppress_next_focus_refocus
                                    .store(false, Ordering::SeqCst);
                            }

                            let emitted_runeshape = detected_runeshape.is_some();
                            if let Some(rs_scan) = detected_runeshape {
                                show_overlay_near(
                                    &app_handle,
                                    capture.cursor_x,
                                    capture.cursor_y,
                                    capture.game_rect,
                                    capture.poe_hwnd,
                                    was_visible_before_capture,
                                    hidden_for_ocr_at_start,
                                    anchor_before_capture,
                                    did_hide_for_ocr,
                                    Some(my_seq),
                                );
                                let _ = app_handle.emit("runeshape-scan", rs_scan);
                            } else if let Some(well_rect) = detected_well_rect {
                                show_overlay_for_well(
                                    &app_handle,
                                    well_rect,
                                    capture.game_rect,
                                    capture.poe_hwnd,
                                );
                                state_ref.is_hidden_for_ocr.store(false, Ordering::SeqCst);
                                if let Ok(mut guard) = state_ref.pending_restore_anchor.lock() {
                                    *guard = None;
                                }
                            } else {
                                show_overlay_near(
                                    &app_handle,
                                    capture.cursor_x,
                                    capture.cursor_y,
                                    capture.game_rect,
                                    capture.poe_hwnd,
                                    was_visible_before_capture,
                                    hidden_for_ocr_at_start,
                                    anchor_before_capture,
                                    did_hide_for_ocr,
                                    Some(my_seq),
                                );
                            }

                            if !emitted_runeshape {
                                let _ = app_handle.emit(
                                    "item-captured",
                                    ItemCapturedEvent {
                                        source: "hotkey".to_string(),
                                        capture,
                                        elevation,
                                        scan_seq: Some(my_seq),
                                        ocr_text: fallback_ocr_text,
                                        ocr_capture: fallback_ocr_capture,
                                    },
                                );
                            }
                        }

                        app_handle
                            .state::<OverlayState>()
                            .is_capturing
                            .store(false, Ordering::SeqCst);
                    });
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            http::http_request,
            storage::cache_read,
            storage::cache_write,
            storage::cache_delete,
            storage::trade_log_append,
            storage::trade_log_get_path,
            storage::trade_log_open_dir,
            settings::settings_read,
            settings::settings_write,
            stash::stash_get_state,
            stash::stash_start_scan,
            stash::stash_price_unpriced,
            stash::stash_cancel_scan,
            stash::stash_update_progress,
            stash::stash_save_cache,
            stash::stash_append_history,
            check_elevation_mismatch,
            capture_item_text,
            read_clipboard_text,
            write_clipboard_text,
            set_pinned,
            set_onboarding_active,
            set_active_view,
            show_onboarding_centered,
            get_autostart_enabled,
            set_autostart_enabled,
            get_startup_context,
            set_tray_update_available,
            set_tray_locale,
            hide_to_tray,
            resize_overlay_height,
            show_inspector_window,
            hide_inspector_window,
            hide_and_refocus_game,
            suppress_refocus_once,
            scan_well_of_souls,
            scan_ritual_tribute,
            scan_runeshape_combinations,
            position_overlay_for_well,
            position_overlay_for_orderbook,
            clear_well_anchor,
        ])
        .on_window_event(|window, event| {
            let label = window.label();
            if label != "main" && label != "inspector" {
                return;
            }
            match event {
                WindowEvent::Moved(pos) if label == "main" => {
                    hide_inspector_window_internal(window.app_handle());
                    let state = window.app_handle().state::<OverlayState>();
                    if !is_anchor_update_suppressed(&state)
                        && !state.is_capturing.load(Ordering::SeqCst)
                        && window.is_visible().unwrap_or(false)
                        && pos.x > -16_000
                        && pos.y > -16_000
                    {
                        if let Ok(mut guard) = state.user_anchor.lock() {
                            *guard = Some((pos.x, pos.y));
                        }
                    }
                }
                WindowEvent::Focused(false) => {
                    let app = window.app_handle().clone();
                    let state = app.state::<OverlayState>();
                    if state.is_capturing.load(Ordering::SeqCst) {
                        return;
                    }
                    let elapsed_ms = state
                        .last_shown_at
                        .lock()
                        .ok()
                        .and_then(|guard| guard.map(|instant| instant.elapsed().as_millis()));

                    let is_pinned = state.is_pinned.load(Ordering::SeqCst);
                    let is_onboarding = state.is_onboarding.load(Ordering::SeqCst);
                    if !win32::should_hide_on_focus_loss_with_modes(
                        is_pinned,
                        is_onboarding,
                        elapsed_ms,
                        FOCUS_LOSS_GUARD_MS,
                    ) {
                        return;
                    }

                    // Brief settle before checking foreground HWND so switching focus
                    // between `main` and `inspector` never triggers auto-hide.
                    std::thread::spawn(move || {
                        std::thread::sleep(std::time::Duration::from_millis(35));
                        let app_inner = app.clone();
                        let _ = app.run_on_main_thread(move || {
                            let state = app_inner.state::<OverlayState>();
                            let pinned_now = state.is_pinned.load(Ordering::SeqCst);
                            let onboarding_now = state.is_onboarding.load(Ordering::SeqCst);
                            if pinned_now || onboarding_now {
                                return;
                            }
                            let Some(main_win) = app_inner.get_webview_window("main") else {
                                return;
                            };
                            if !main_win.is_visible().unwrap_or(false) {
                                return;
                            }

                            let insp_win = app_inner.get_webview_window("inspector");
                            let fg_hwnd = win32::get_foreground_hwnd_raw();

                            let main_hwnd = {
                                #[cfg(windows)]
                                {
                                    main_win.hwnd().ok().map(|h| h.0 as isize).unwrap_or(0)
                                }
                                #[cfg(not(windows))]
                                {
                                    0
                                }
                            };
                            let insp_hwnd = {
                                #[cfg(windows)]
                                {
                                    insp_win
                                        .as_ref()
                                        .and_then(|w| w.hwnd().ok())
                                        .map(|h| h.0 as isize)
                                        .unwrap_or(0)
                                }
                                #[cfg(not(windows))]
                                {
                                    0
                                }
                            };

                            let is_overlay_fg = (main_hwnd != 0 && fg_hwnd == main_hwnd)
                                || (insp_hwnd != 0 && fg_hwnd == insp_hwnd);
                            let any_focused = main_win.is_focused().unwrap_or(false)
                                || insp_win.is_some_and(|w| w.is_focused().unwrap_or(false));

                            if is_overlay_fg || any_focused {
                                return;
                            }

                            let suppress = state
                                .suppress_next_focus_refocus
                                .swap(false, Ordering::SeqCst);
                            hide_overlay_internal(&app_inner, None, !suppress);
                        });
                    });
                }
                WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    if label == "inspector" {
                        hide_inspector_window_internal(window.app_handle());
                    } else {
                        hide_overlay_internal(window.app_handle(), None, true);
                    }
                }
                _ => {}
            }
        })
        .setup(move |app| {
            // Load & migrate persistent user-settings.json, then reconcile Windows autostart
            // so updates or moved executables never silently lose "Lancer avec Windows".
            let started_with_autostart = app.state::<OverlayState>().started_with_autostart;
            let mut initial_is_pinned = false;
            let mut initial_locale_setting = "auto".to_string();
            if let Ok(settings_dir) = settings::resolve_settings_dir(app.handle()) {
                match settings::load_settings_with_migration(&settings_dir) {
                    Ok((mut persisted, migrated)) => {
                        initial_is_pinned = persisted.is_pinned;
                        initial_locale_setting = persisted.language.clone();
                        let reg_cmd = win32::get_autostart_registry_command().ok().flatten();
                        let current_exe = std::env::current_exe()
                            .ok()
                            .map(|p| p.to_string_lossy().to_string())
                            .unwrap_or_default();
                        let action = settings::reconcile_autostart(
                            &mut persisted,
                            reg_cmd.as_deref(),
                            &current_exe,
                        );
                        if action.apply_registry_command.is_some() {
                            if let Err(err) = win32::set_autostart_enabled(true) {
                                eprintln!(
                                    "[Settings] Warning: unable to reconcile Windows autostart: {err}"
                                );
                            }
                        }
                        if action.settings_changed || migrated {
                            if let Err(err) =
                                settings::save_settings_atomic(&settings_dir, &persisted)
                            {
                                eprintln!(
                                    "[Settings] Warning: unable to persist reconciled user-settings.json: {err}"
                                );
                            }
                        }
                    }
                    Err(err) => {
                        eprintln!("[Settings] Warning: failed loading user-settings.json: {err}");
                    }
                }
            }
            app.state::<OverlayState>()
                .is_pinned
                .store(initial_is_pinned, Ordering::SeqCst);
            let initial_tray_locale = detect_initial_tray_locale(&initial_locale_setting);
            if let Ok(mut guard) = app.state::<OverlayState>().tray_locale.lock() {
                *guard = initial_tray_locale.to_string();
            }

            // Disable DWM fade/transition animations on both overlay windows so hide/show
            // is instantaneous with zero ghosting.
            for win_label in ["main", "inspector"] {
                if let Some(window) = app.get_webview_window(win_label) {
                    #[cfg(windows)]
                    if let Ok(hwnd) = window.hwnd() {
                        win32::disable_dwm_transitions(hwnd.0 as isize);
                    }
                }
            }

            // Build System Tray menu
            let initial_poe2_running = win32::is_poe2_running();
            let initial_labels = tray_labels_for(initial_tray_locale);
            let initial_status_text = if initial_poe2_running {
                initial_labels.status_active
            } else {
                initial_labels.status_standby
            };
            let initial_tooltip = if initial_poe2_running {
                initial_labels.tooltip_active
            } else {
                initial_labels.tooltip_standby
            };

            let status_item = MenuItem::with_id(
                app,
                "tray_poe2_status",
                initial_status_text,
                false,
                None::<&str>,
            )?;
            let status_sep = PredefinedMenuItem::separator(app)?;
            let update_item = MenuItem::with_id(
                app,
                "tray_open_update",
                initial_labels.update_generic,
                true,
                None::<&str>,
            )?;
            let test_item = MenuItem::with_id(
                app,
                "tray_open_overlay",
                initial_labels.open_overlay,
                true,
                None::<&str>,
            )?;
            let settings_item = MenuItem::with_id(
                app,
                "tray_open_settings",
                initial_labels.settings,
                true,
                None::<&str>,
            )?;
            let sync_item = MenuItem::with_id(
                app,
                "tray_sync_caches",
                initial_labels.sync,
                true,
                None::<&str>,
            )?;
            let sep = PredefinedMenuItem::separator(app)?;
            let quit_item =
                MenuItem::with_id(app, "tray_quit", initial_labels.quit, true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[
                    &status_item,
                    &status_sep,
                    &test_item,
                    &settings_item,
                    &sync_item,
                    &sep,
                    &quit_item,
                ],
            )?;

            let mut tray_builder = TrayIconBuilder::with_id("poe2-overlay-tray")
                .menu(&menu)
                .tooltip(initial_tooltip)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "tray_open_overlay" => {
                        open_overlay_from_tray(app);
                    }
                    "tray_open_settings" => {
                        let app_handle = app.clone();
                        let _ = app.run_on_main_thread(move || {
                            show_centered_window(&app_handle, false, true);
                            let _ = app_handle.emit("tray-open-settings", ());
                        });
                    }
                    "tray_sync_caches" => {
                        let _ = app.emit("tray-sync-caches", ());
                    }
                    "tray_open_update" => {
                        let maybe_url = app
                            .state::<OverlayState>()
                            .tray_update_url
                            .lock()
                            .ok()
                            .and_then(|g| g.clone());
                        let app_handle = app.clone();
                        let _ = app.run_on_main_thread(move || {
                            show_centered_window(&app_handle, false, true);
                            let _ = app_handle
                                .emit("tray-open-update", maybe_url.unwrap_or_default());
                        });
                    }
                    "tray_quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        open_overlay_from_tray(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }

            let tray = tray_builder.build(app)?;

            if let Ok(mut guard) = app.state::<OverlayState>().tray_menu_state.lock() {
                *guard = Some(TrayMenuState {
                    tray: tray.clone(),
                    status_item: status_item.clone(),
                    update_item: update_item.clone(),
                    test_item: test_item.clone(),
                    settings_item: settings_item.clone(),
                    sync_item: sync_item.clone(),
                    quit_item: quit_item.clone(),
                });
            }

            // Apply initial standby/active state (registers Alt+E & Alt+C only if PoE2 is running)
            apply_lifecycle_tick(
                app.handle(),
                &status_item,
                &tray,
                alt_e_shortcut,
                alt_c_shortcut,
                alt_w_shortcut,
                initial_poe2_running,
            );

            // Direct launch (Start menu, Windows search, desktop shortcut): show the compact
            // "Prêt" home screen without ever reading the clipboard automatically.
            // `--autostart` launches stay completely silent in the system tray.
            if !started_with_autostart {
                show_centered_window(app.handle(), false, true);
            }

            // Lightweight 5s background polling loop for PoE2 presence -> standby/active transitions
            let poll_app = app.handle().clone();
            let poll_status_item = status_item.clone();
            let poll_tray = tray.clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(std::time::Duration::from_secs(5));
                let detected_running = win32::is_poe2_running();
                let app_for_main = poll_app.clone();
                let status_for_main = poll_status_item.clone();
                let tray_for_main = poll_tray.clone();
                if poll_app
                    .run_on_main_thread(move || {
                        apply_lifecycle_tick(
                            &app_for_main,
                            &status_for_main,
                            &tray_for_main,
                            alt_e_shortcut,
                            alt_c_shortcut,
                            alt_w_shortcut,
                            detected_running,
                        );
                    })
                    .is_err()
                {
                    break;
                }
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running PoE2 Local Pricecheck overlay");
}
