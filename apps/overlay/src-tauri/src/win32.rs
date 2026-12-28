use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowRect {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

impl WindowRect {
    pub fn width(self) -> i32 {
        (self.right - self.left).max(0)
    }

    pub fn height(self) -> i32 {
        (self.bottom - self.top).max(0)
    }

    pub fn intersect(self, other: WindowRect) -> Option<WindowRect> {
        let left = self.left.max(other.left);
        let top = self.top.max(other.top);
        let right = self.right.min(other.right);
        let bottom = self.bottom.min(other.bottom);
        if right > left && bottom > top {
            Some(WindowRect {
                left,
                top,
                right,
                bottom,
            })
        } else {
            None
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ForegroundPoeInfo {
    pub is_poe2: bool,
    pub hwnd: isize,
    pub class_name: String,
    pub title: String,
    pub game_rect: WindowRect,
    pub cursor_x: i32,
    pub cursor_y: i32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ElevationStatus {
    pub overlay_elevated: bool,
    pub poe_found: bool,
    pub poe_elevated: Option<bool>,
    pub mismatch: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureItemResult {
    pub ok: bool,
    pub raw_text: String,
    pub cursor_x: i32,
    pub cursor_y: i32,
    pub game_rect: Option<WindowRect>,
    pub poe_hwnd: Option<isize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// Pure helper matching Path of Exile 2 window identity by Win32 class or title.
pub fn is_poe2_window_identity(class_name: &str, title: &str) -> bool {
    class_name.eq_ignore_ascii_case("POEWindowClass")
        || title.to_ascii_lowercase().contains("path of exile 2")
}

/// Pure helper preventing immediate hide caused by focus flicker right after `show()`.
pub fn should_hide_on_focus_loss(last_shown_elapsed_ms: Option<u128>, guard_ms: u128) -> bool {
    match last_shown_elapsed_ms {
        Some(elapsed) => elapsed >= guard_ms,
        None => true,
    }
}

/// Pure helper checking whether the overlay should hide on focus loss, taking Pin mode into account.
pub fn should_hide_on_focus_loss_with_pin(
    is_pinned: bool,
    last_shown_elapsed_ms: Option<u128>,
    guard_ms: u128,
) -> bool {
    if is_pinned {
        return false;
    }
    should_hide_on_focus_loss(last_shown_elapsed_ms, guard_ms)
}

/// Pure helper checking whether the overlay should hide on focus loss,
/// taking both Pin mode and first-run Onboarding mode into account.
pub fn should_hide_on_focus_loss_with_modes(
    is_pinned: bool,
    is_onboarding: bool,
    last_shown_elapsed_ms: Option<u128>,
    guard_ms: u128,
) -> bool {
    if is_pinned || is_onboarding {
        return false;
    }
    should_hide_on_focus_loss(last_shown_elapsed_ms, guard_ms)
}

/// Computes a centered physical screen position `(x, y)` inside `monitor_rect`
/// for displaying the initial onboarding card cleanly.
pub fn compute_centered_position(
    overlay_w: i32,
    overlay_h: i32,
    monitor_rect: Option<WindowRect>,
) -> (i32, i32) {
    let bounds = monitor_rect.unwrap_or(WindowRect {
        left: 0,
        top: 0,
        right: 1920,
        bottom: 1080,
    });
    let x = bounds.left + ((bounds.width() - overlay_w) / 2).max(0);
    let y = bounds.top + ((bounds.height() - overlay_h) / 2).max(0);
    (x, y)
}

/// Computes the visible screen bounds intersecting `game_rect` and `monitor_rect`
/// when big enough for the overlay, falling back cleanly to `monitor_rect`.
pub fn compute_overlay_bounds(
    overlay_w: i32,
    overlay_h: i32,
    game_rect: Option<WindowRect>,
    monitor_rect: Option<WindowRect>,
    margin: i32,
) -> WindowRect {
    match (game_rect, monitor_rect) {
        (Some(g), Some(m)) => {
            if let Some(inter) = g.intersect(m) {
                if inter.width() >= overlay_w + margin * 2
                    && inter.height() >= overlay_h + margin * 2
                {
                    inter
                } else {
                    m
                }
            } else {
                m
            }
        }
        (Some(g), None) => g,
        (None, Some(m)) => m,
        (None, None) => WindowRect {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1080,
        },
    }
}

/// Computes a clamped physical screen position `(x, y)` for the overlay near the cursor,
/// staying inside the visible game/monitor bounds with a small margin.
pub fn compute_overlay_position(
    cursor_x: i32,
    cursor_y: i32,
    overlay_w: i32,
    overlay_h: i32,
    game_rect: Option<WindowRect>,
    monitor_rect: Option<WindowRect>,
) -> (i32, i32) {
    const OFFSET_X: i32 = 22;
    const OFFSET_Y: i32 = -28;
    const MARGIN: i32 = 12;

    let bounds = compute_overlay_bounds(overlay_w, overlay_h, game_rect, monitor_rect, MARGIN);

    let min_x = bounds.left + MARGIN;
    let max_x = (bounds.right - overlay_w - MARGIN).max(min_x);
    let min_y = bounds.top + MARGIN;
    let max_y = (bounds.bottom - overlay_h - MARGIN).max(min_y);

    // Prefer opening to the right of the cursor; flip to the left if not enough space.
    let preferred_x = if cursor_x + OFFSET_X + overlay_w + MARGIN <= bounds.right {
        cursor_x + OFFSET_X
    } else if cursor_x - OFFSET_X - overlay_w >= bounds.left + MARGIN {
        cursor_x - OFFSET_X - overlay_w
    } else {
        cursor_x + OFFSET_X
    };
    let preferred_y = cursor_y + OFFSET_Y;

    (
        preferred_x.clamp(min_x, max_x),
        preferred_y.clamp(min_y, max_y),
    )
}

/// Pure helper checking whether `(x, y)` lies within a non-minimized `WindowRect`.
pub fn rect_contains_point(rect: WindowRect, x: i32, y: i32) -> bool {
    rect.width() > 0
        && rect.height() > 0
        && rect.left > -16_000
        && rect.top > -16_000
        && x >= rect.left
        && x < rect.right
        && y >= rect.top
        && y < rect.bottom
}

/// Pure helper checking whether two non-empty rects intersect.
pub fn rects_overlap(a: WindowRect, b: WindowRect) -> bool {
    a.width() > 0
        && a.height() > 0
        && b.width() > 0
        && b.height() > 0
        && a.left > -16_000
        && a.top > -16_000
        && b.left > -16_000
        && b.top > -16_000
        && a.left < b.right
        && a.right > b.left
        && a.top < b.bottom
        && a.bottom > b.top
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OverlayShowPositionReason {
    KeepAnchor,
    ClampAnchorToWorkArea,
    PlaceNearCursor,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct OverlayShowPositionDecision {
    pub x: i32,
    pub y: i32,
    pub should_move: bool,
    pub reason: OverlayShowPositionReason,
}

/// Pure policy determining where the main overlay window should be placed when shown.
/// - If `was_visible_before_capture` OR `is_hidden_for_ocr` OR `is_pinned`: NEVER jump near the cursor;
///   preserve `anchor_pos` (or `current_pos`), clamping only if it extends outside `work_area`.
/// - Only place near the cursor when the user had hidden the overlay
///   (`!was_visible_before_capture && !is_hidden_for_ocr`) AND it is not pinned (`!is_pinned`).
pub fn resolve_overlay_show_position(
    was_visible_before_capture: bool,
    is_hidden_for_ocr: bool,
    is_pinned: bool,
    anchor_pos: Option<(i32, i32)>,
    current_pos: Option<(i32, i32)>,
    cursor_x: i32,
    cursor_y: i32,
    overlay_w: i32,
    overlay_h: i32,
    game_rect: Option<WindowRect>,
    monitor_rect: Option<WindowRect>,
) -> OverlayShowPositionDecision {
    if was_visible_before_capture || is_hidden_for_ocr || is_pinned {
        if let Some((ax, ay)) = anchor_pos.or(current_pos) {
            if ax > -16_000 && ay > -16_000 {
                let bounds = monitor_rect.or(game_rect).unwrap_or(WindowRect {
                    left: 0,
                    top: 0,
                    right: 1920,
                    bottom: 1080,
                });
                let (cx, cy) = clamp_overlay_position_to_bounds(ax, ay, overlay_w, overlay_h, bounds);
                let clamped = cx != ax || cy != ay;
                let differs_from_current =
                    current_pos.is_some_and(|(cur_x, cur_y)| cur_x != cx || cur_y != cy);
                return OverlayShowPositionDecision {
                    x: cx,
                    y: cy,
                    should_move: clamped || differs_from_current,
                    reason: if clamped {
                        OverlayShowPositionReason::ClampAnchorToWorkArea
                    } else {
                        OverlayShowPositionReason::KeepAnchor
                    },
                };
            }
        }
    }

    let (px, py) = compute_overlay_position(
        cursor_x,
        cursor_y,
        overlay_w,
        overlay_h,
        game_rect,
        monitor_rect,
    );
    OverlayShowPositionDecision {
        x: px,
        y: py,
        should_move: true,
        reason: OverlayShowPositionReason::PlaceNearCursor,
    }
}

/// Pure helper deciding whether `Alt+E` should trigger item capture.
/// Triggers when PoE2 is foreground, OR when PoE2 exists and either the overlay
/// is currently open/active or the cursor is hovering inside PoE2's window.
pub fn should_trigger_alt_e(
    poe_is_foreground: bool,
    overlay_is_active: bool,
    poe_rect: Option<WindowRect>,
    cursor_x: i32,
    cursor_y: i32,
) -> bool {
    if poe_is_foreground {
        return true;
    }
    let Some(rect) = poe_rect else {
        return false;
    };
    if overlay_is_active && rect.width() > 0 && rect.height() > 0 && rect.left > -16_000 {
        return true;
    }
    rect_contains_point(rect, cursor_x, cursor_y)
}

/// Computes a physical screen position for `OrderbookCard` docked immediately to the right of
/// PoE2's left-half Currency Exchange window (around `bounds.left + 0.49 * bounds.width` or
/// `avoid_right_x + GAP`, capped so it doesn't drift far right onto the Inventory).
/// Flips to the left side only if the right side cannot fit inside `bounds`.
pub fn compute_orderbook_overlay_position(
    cursor_x: i32,
    cursor_y: i32,
    avoid_left_x: Option<i32>,
    avoid_right_x: Option<i32>,
    overlay_w: i32,
    overlay_h: i32,
    game_rect: Option<WindowRect>,
    monitor_rect: Option<WindowRect>,
) -> (i32, i32) {
    const GAP: i32 = 16;
    const MARGIN: i32 = 12;

    let bounds = compute_overlay_bounds(overlay_w, overlay_h, game_rect, monitor_rect, MARGIN);
    let min_x = bounds.left + MARGIN;
    let max_x = (bounds.right - overlay_w - MARGIN).max(min_x);
    let min_y = bounds.top + MARGIN;
    let max_y = (bounds.bottom - overlay_h - MARGIN).max(min_y);

    // Anchor relative to PoE2's Exchange window (which occupies ~0%..~49% of the viewport width).
    let exchange_default_right = bounds.left + (bounds.width() as f64 * 0.49).round() as i32;
    let max_reasonable_right = bounds.left + (bounds.width() as f64 * 0.60).round() as i32;
    let safe_left = avoid_left_x.unwrap_or(bounds.left + MARGIN);
    let safe_right = match avoid_right_x {
        Some(r) if r > bounds.left && r <= max_reasonable_right => r,
        _ => exchange_default_right.max(cursor_x + 120).min(max_reasonable_right),
    };

    let right_x = safe_right + GAP;
    let left_x = safe_left - GAP - overlay_w;
    let fits_right = right_x + overlay_w + MARGIN <= bounds.right;
    let fits_left = left_x >= bounds.left + MARGIN;

    let preferred_x = if fits_right {
        right_x
    } else if fits_left {
        left_x
    } else {
        right_x
    };

    // Align near the upper bar of the Currency Exchange panel for easy side-by-side order typing
    let preferred_y = (cursor_y - 80).clamp(min_y, max_y);
    (preferred_x.clamp(min_x, max_x), preferred_y)
}

/// Clamps an existing `(x, y)` overlay position after resizing to `(width, height)` so
/// the window never overflows off the bottom or right edge of `bounds`.
pub fn clamp_overlay_position_to_bounds(
    x: i32,
    y: i32,
    width: i32,
    height: i32,
    bounds: WindowRect,
) -> (i32, i32) {
    const MARGIN: i32 = 12;
    let min_x = bounds.left + MARGIN;
    let max_x = (bounds.right - width - MARGIN).max(min_x);
    let min_y = bounds.top + MARGIN;
    let max_y = (bounds.bottom - height - MARGIN).max(min_y);
    (x.clamp(min_x, max_x), y.clamp(min_y, max_y))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum InspectorSide {
    Left,
    Right,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct InspectorWindowPlacement {
    pub side: InspectorSide,
    pub rect: WindowRect,
}

/// Computes physical screen bounds for the secondary `inspector` window beside `main_rect`:
/// - Chooses right of `main_rect` if `main.right + gap + w <= work_area.right`, otherwise left.
/// - Clamps `final_height` to `[140, (work_area.height() - 16).max(160)]` so items fit without
///   scrollbars whenever screen height allows.
/// - Starts at `y = main_rect.top + desired_offset_y_px` (to horizontally align both mod lists),
///   lowers just enough when a very short item would sit above `eye_y + 24`, then clamps cleanly
///   within `work_area` with an 8 px margin.
/// Never modifies `main_rect`.
pub fn compute_inspector_bounds(
    main_rect: WindowRect,
    inspector_w: i32,
    natural_height_px: i32,
    anchor_y_offset_px: i32,
    desired_offset_y_px: i32,
    gap: i32,
    work_area: Option<WindowRect>,
) -> InspectorWindowPlacement {
    const MARGIN: i32 = 8;
    const EYE_CLEARANCE_PX: i32 = 24;
    let w = inspector_w.max(1);
    let base_y = main_rect.top + desired_offset_y_px;

    let Some(bounds) = work_area else {
        let h = natural_height_px.max(140);
        let x = main_rect.right + gap;
        let mut y = base_y;
        let eye_y = main_rect.top + anchor_y_offset_px;
        if y + h < eye_y + EYE_CLEARANCE_PX {
            y = (eye_y + EYE_CLEARANCE_PX - h)
                .min(main_rect.bottom - h)
                .max(base_y);
        }
        return InspectorWindowPlacement {
            side: InspectorSide::Right,
            rect: WindowRect {
                left: x,
                top: y,
                right: x + w,
                bottom: y + h,
            },
        };
    };

    let max_height = (bounds.bottom - bounds.top - 2 * MARGIN).max(160);
    let final_height = natural_height_px.clamp(140, max_height);

    let fits_right = main_rect.right + gap + w <= bounds.right;
    let fits_left = main_rect.left - gap - w >= bounds.left;

    let (side, raw_x) = if fits_right {
        (InspectorSide::Right, main_rect.right + gap)
    } else if fits_left {
        (InspectorSide::Left, main_rect.left - gap - w)
    } else {
        let space_right = bounds.right - main_rect.right;
        let space_left = main_rect.left - bounds.left;
        if space_right >= space_left {
            (InspectorSide::Right, main_rect.right + gap)
        } else {
            (InspectorSide::Left, main_rect.left - gap - w)
        }
    };

    let min_x = bounds.left;
    let max_x = (bounds.right - w).max(min_x);
    let x = raw_x.clamp(min_x, max_x);

    let mut y = base_y;
    let eye_y = main_rect.top + anchor_y_offset_px;
    if y + final_height < eye_y + EYE_CLEARANCE_PX {
        y = (eye_y + EYE_CLEARANCE_PX - final_height)
            .min(main_rect.bottom - final_height)
            .max(base_y);
    }

    if y + final_height > bounds.bottom - MARGIN {
        y = bounds.bottom - MARGIN - final_height;
    }
    y = y.max(bounds.top + MARGIN);

    InspectorWindowPlacement {
        side,
        rect: WindowRect {
            left: x,
            top: y,
            right: x + w,
            bottom: y + final_height,
        },
    }
}

pub const AUTOSTART_VALUE_NAME: &str = "PoE2LocalPricecheck";
pub const AUTOSTART_CLI_FLAG: &str = "--autostart";
pub const TRAY_TOOLTIP_ACTIVE: &str = "PoE2 Pricecheck — Prêt (Alt+E)";
pub const TRAY_TOOLTIP_STANDBY: &str = "PoE2 Pricecheck — En veille (en attente de PoE2)";
pub const TRAY_STATUS_ACTIVE: &str = "PoE2 détecté (Actif)";
pub const TRAY_STATUS_STANDBY: &str = "En veille (PoE2 fermé)";

/// Formats the Windows Run registry command `"<exe_path>" --autostart` safely.
pub fn format_autostart_command(exe_path: &str) -> String {
    let mut cleaned = exe_path.trim();
    if cleaned.len() >= 2 && cleaned.starts_with('"') && cleaned.ends_with('"') {
        cleaned = &cleaned[1..cleaned.len() - 1];
    }
    if let Some(stripped) = cleaned.strip_prefix(r"\\?\") {
        cleaned = stripped;
    }
    format!("\"{cleaned}\" {AUTOSTART_CLI_FLAG}")
}

/// Checks whether `--autostart` is present in CLI arguments.
pub fn has_autostart_arg<I, S>(args: I) -> bool
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    args.into_iter()
        .any(|arg| arg.as_ref().trim() == AUTOSTART_CLI_FLAG)
}

/// Checks whether a Run registry value is non-empty (considered active).
pub fn is_autostart_registry_value_valid(raw_value: &str) -> bool {
    !raw_value.trim().is_empty()
}

/// Pure helper filtering out known browser/shell window classes before checking PoE2 title identity.
pub fn is_poe2_candidate_window(class_name: &str, title: &str) -> bool {
    if class_name.eq_ignore_ascii_case("POEWindowClass") {
        return true;
    }
    const IGNORED_SHELL_CLASSES: &[&str] = &[
        "Chrome_WidgetWin_1",
        "Chrome_WidgetWin_0",
        "MozillaWindowClass",
        "CabinetWClass",
        "ExploreWClass",
        "ApplicationFrameWindow",
        "ConsoleWindowClass",
        "CASCADIA_HOSTING_WINDOW_CLASS",
    ];
    if IGNORED_SHELL_CLASSES
        .iter()
        .any(|ignored| class_name.eq_ignore_ascii_case(ignored))
    {
        return false;
    }
    is_poe2_window_identity(class_name, title)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct LifecycleActions {
    pub register_hotkey: bool,
    pub unregister_hotkey: bool,
    pub hide_overlay: bool,
    pub emit_running: Option<bool>,
    pub tray_tooltip: Option<&'static str>,
    pub tray_status_label: Option<&'static str>,
}

/// Pure state machine driving standby/active transitions based on PoE2 presence.
/// Guarantees zero duplicate `Alt+E` registrations/unregistrations across repeated polls.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Poe2LifecycleMachine {
    pub poe2_running: bool,
    pub hotkey_registered: bool,
    pub initialized: bool,
}

impl Default for Poe2LifecycleMachine {
    fn default() -> Self {
        Self::new()
    }
}

impl Poe2LifecycleMachine {
    pub const fn new() -> Self {
        Self {
            poe2_running: false,
            hotkey_registered: false,
            initialized: false,
        }
    }

    pub fn set_hotkey_registered(&mut self, registered: bool) {
        self.hotkey_registered = registered;
    }

    pub fn step(
        &mut self,
        detected_running: bool,
        is_onboarding: bool,
        is_manual_open: bool,
        is_overlay_visible: bool,
    ) -> LifecycleActions {
        let mut actions = LifecycleActions::default();

        if !self.initialized {
            self.initialized = true;
            self.poe2_running = detected_running;
            if detected_running {
                actions.register_hotkey = !self.hotkey_registered;
                actions.emit_running = Some(true);
                actions.tray_tooltip = Some(TRAY_TOOLTIP_ACTIVE);
                actions.tray_status_label = Some(TRAY_STATUS_ACTIVE);
            } else {
                actions.unregister_hotkey = self.hotkey_registered;
                actions.hide_overlay = is_overlay_visible && !is_onboarding && !is_manual_open;
                actions.emit_running = Some(false);
                actions.tray_tooltip = Some(TRAY_TOOLTIP_STANDBY);
                actions.tray_status_label = Some(TRAY_STATUS_STANDBY);
            }
            return actions;
        }

        if detected_running && !self.poe2_running {
            self.poe2_running = true;
            actions.register_hotkey = !self.hotkey_registered;
            actions.emit_running = Some(true);
            actions.tray_tooltip = Some(TRAY_TOOLTIP_ACTIVE);
            actions.tray_status_label = Some(TRAY_STATUS_ACTIVE);
        } else if !detected_running && self.poe2_running {
            self.poe2_running = false;
            actions.unregister_hotkey = self.hotkey_registered;
            actions.hide_overlay = is_overlay_visible && !is_onboarding && !is_manual_open;
            actions.emit_running = Some(false);
            actions.tray_tooltip = Some(TRAY_TOOLTIP_STANDBY);
            actions.tray_status_label = Some(TRAY_STATUS_STANDBY);
        } else if !detected_running && is_overlay_visible && !is_onboarding && !is_manual_open {
            actions.hide_overlay = true;
        }

        actions
    }
}

#[cfg(windows)]
mod imp {
    use super::*;
    use std::ffi::c_void;
    use std::mem::{size_of, zeroed};
    use std::ptr::copy_nonoverlapping;
    use std::thread;
    use std::time::{Duration, Instant};

    use windows::core::{w, PCWSTR};
    use windows::Win32::Foundation::{
        CloseHandle, GetLastError, GlobalFree, BOOL, ERROR_ACCESS_DENIED, ERROR_FILE_NOT_FOUND,
        ERROR_SUCCESS, HANDLE, HGLOBAL, HWND, LPARAM, POINT, RECT,
    };
    use windows::Win32::Graphics::Dwm::{
        DwmFlush, DwmSetWindowAttribute, DWMWA_TRANSITIONS_FORCEDISABLED,
    };
    use windows::Win32::Graphics::Gdi::{
        ClientToScreen, GetMonitorInfoW, MonitorFromPoint, MonitorFromWindow, MONITORINFO,
        MONITOR_DEFAULTTONEAREST,
    };
    use windows::Win32::Security::{
        GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY,
    };
    use windows::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, GetClipboardData, GetClipboardSequenceNumber,
        IsClipboardFormatAvailable, OpenClipboard, SetClipboardData,
    };
    use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};
    use windows::Win32::System::Ole::CF_UNICODETEXT;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegCreateKeyExW, RegDeleteValueW, RegOpenKeyExW, RegQueryValueExW,
        RegSetValueExW, HKEY, HKEY_CURRENT_USER, KEY_QUERY_VALUE, KEY_SET_VALUE,
        REG_EXPAND_SZ, REG_OPTION_NON_VOLATILE, REG_SZ, REG_VALUE_TYPE,
    };
    use windows::Win32::System::Threading::{
        AttachThreadInput, GetCurrentProcess, GetCurrentThreadId, OpenProcess, OpenProcessToken,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, MapVirtualKeyW, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD,
        KEYBDINPUT, KEYBD_EVENT_FLAGS, KEYEVENTF_KEYUP, MAPVK_VK_TO_VSC, VIRTUAL_KEY, VK_C,
        VK_E, VK_LCONTROL, VK_LMENU, VK_LSHIFT, VK_RCONTROL, VK_RMENU, VK_RSHIFT,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, FindWindowW, GetClassNameW, GetClientRect, GetCursorPos,
        GetForegroundWindow, GetWindowRect, GetWindowTextLengthW, GetWindowTextW,
        GetWindowThreadProcessId, IsIconic, IsWindow, IsWindowVisible, SetForegroundWindow,
        SetWindowPos, ShowWindow, SWP_NOACTIVATE, SWP_NOZORDER, SW_HIDE, SW_SHOWNA,
    };

    const KEY_RELEASE_TIMEOUT_MS: u64 = 400;
    const KEY_RELEASE_POLL_MS: u64 = 10;
    const CLIPBOARD_POLL_TIMEOUT_MS: u64 = 250;
    const CLIPBOARD_POLL_INTERVAL_MS: u64 = 15;

    struct OwnedHandle(HANDLE);

    impl Drop for OwnedHandle {
        fn drop(&mut self) {
            if !self.0.is_invalid() {
                unsafe {
                    let _ = CloseHandle(self.0);
                }
            }
        }
    }

    struct OwnedRegKey(HKEY);

    impl Drop for OwnedRegKey {
        fn drop(&mut self) {
            if !self.0.is_invalid() {
                unsafe {
                    let _ = RegCloseKey(self.0);
                }
            }
        }
    }

    unsafe extern "system" fn enum_poe2_window_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
        if !IsWindowVisible(hwnd).as_bool() {
            return BOOL(1);
        }
        let class_name = get_window_class_name(hwnd);
        if class_name.eq_ignore_ascii_case("POEWindowClass") {
            let found = &mut *(lparam.0 as *mut bool);
            *found = true;
            return BOOL(0);
        }
        let title_len = GetWindowTextLengthW(hwnd);
        if title_len <= 0 {
            return BOOL(1);
        }
        let title = get_window_title(hwnd);
        if is_poe2_candidate_window(&class_name, &title) {
            let found = &mut *(lparam.0 as *mut bool);
            *found = true;
            return BOOL(0);
        }
        BOOL(1)
    }

    /// Lightweight check whether a Path of Exile 2 window currently exists (negligible CPU cost).
    pub fn is_poe2_running() -> bool {
        unsafe {
            if let Ok(hwnd) = FindWindowW(w!("POEWindowClass"), PCWSTR::null()) {
                if !hwnd.0.is_null() && IsWindow(hwnd).as_bool() {
                    return true;
                }
            }
            let mut found = false;
            let _ = EnumWindows(
                Some(enum_poe2_window_proc),
                LPARAM(&mut found as *mut bool as isize),
            );
            found
        }
    }

    pub fn get_autostart_registry_command() -> Result<Option<String>, String> {
        let mut raw_key = HKEY::default();
        let open_err = unsafe {
            RegOpenKeyExW(
                HKEY_CURRENT_USER,
                w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run"),
                0,
                KEY_QUERY_VALUE,
                &mut raw_key,
            )
        };
        if open_err == ERROR_FILE_NOT_FOUND {
            return Ok(None);
        }
        if open_err != ERROR_SUCCESS {
            return Err(format!(
                "Impossible de lire la clé de démarrage Windows (erreur {}).",
                open_err.0
            ));
        }
        let key = OwnedRegKey(raw_key);

        let mut val_type = REG_VALUE_TYPE::default();
        let mut byte_len = 0u32;
        let size_err = unsafe {
            RegQueryValueExW(
                key.0,
                w!("PoE2LocalPricecheck"),
                None,
                Some(&mut val_type),
                None,
                Some(&mut byte_len),
            )
        };
        if size_err == ERROR_FILE_NOT_FOUND {
            return Ok(None);
        }
        if size_err != ERROR_SUCCESS {
            return Err(format!(
                "Impossible de vérifier l'entrée de démarrage Windows (erreur {}).",
                size_err.0
            ));
        }
        if (val_type != REG_SZ && val_type != REG_EXPAND_SZ) || byte_len == 0 {
            return Ok(None);
        }

        let u16_len = (byte_len as usize).div_ceil(size_of::<u16>());
        let mut buf = vec![0u16; u16_len];
        let mut read_len = (buf.len() * size_of::<u16>()) as u32;
        let read_err = unsafe {
            RegQueryValueExW(
                key.0,
                w!("PoE2LocalPricecheck"),
                None,
                Some(&mut val_type),
                Some(buf.as_mut_ptr() as *mut u8),
                Some(&mut read_len),
            )
        };
        if read_err == ERROR_FILE_NOT_FOUND {
            return Ok(None);
        }
        if read_err != ERROR_SUCCESS {
            return Err(format!(
                "Impossible de lire la valeur de démarrage Windows (erreur {}).",
                read_err.0
            ));
        }

        let chars_read = (read_len as usize) / size_of::<u16>();
        let slice = &buf[..chars_read.min(buf.len())];
        let nul_pos = slice.iter().position(|&c| c == 0).unwrap_or(slice.len());
        let value = String::from_utf16_lossy(&slice[..nul_pos]);
        if value.trim().is_empty() {
            Ok(None)
        } else {
            Ok(Some(value))
        }
    }

    pub fn get_autostart_enabled() -> Result<bool, String> {
        Ok(get_autostart_registry_command()?
            .as_deref()
            .is_some_and(is_autostart_registry_value_valid))
    }

    pub fn set_autostart_enabled(enabled: bool) -> Result<(), String> {
        if enabled {
            let exe_path = std::env::current_exe().map_err(|e| {
                format!("Impossible de localiser l'exécutable de l'application : {e}")
            })?;
            let command = format_autostart_command(&exe_path.to_string_lossy());
            let wide: Vec<u16> = command.encode_utf16().chain(std::iter::once(0)).collect();
            let byte_slice = unsafe {
                std::slice::from_raw_parts(
                    wide.as_ptr() as *const u8,
                    wide.len() * size_of::<u16>(),
                )
            };

            let mut raw_key = HKEY::default();
            let create_err = unsafe {
                RegCreateKeyExW(
                    HKEY_CURRENT_USER,
                    w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run"),
                    0,
                    PCWSTR::null(),
                    REG_OPTION_NON_VOLATILE,
                    KEY_SET_VALUE,
                    None,
                    &mut raw_key,
                    None,
                )
            };
            if create_err != ERROR_SUCCESS {
                return Err(format!(
                    "Impossible d'ouvrir la clé Run utilisateur Windows (erreur {}).",
                    create_err.0
                ));
            }
            let key = OwnedRegKey(raw_key);

            let set_err = unsafe {
                RegSetValueExW(
                    key.0,
                    w!("PoE2LocalPricecheck"),
                    0,
                    REG_SZ,
                    Some(byte_slice),
                )
            };
            if set_err != ERROR_SUCCESS {
                return Err(format!(
                    "Impossible d'écrire la valeur de démarrage Windows (erreur {}).",
                    set_err.0
                ));
            }
            Ok(())
        } else {
            let mut raw_key = HKEY::default();
            let open_err = unsafe {
                RegOpenKeyExW(
                    HKEY_CURRENT_USER,
                    w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run"),
                    0,
                    KEY_SET_VALUE,
                    &mut raw_key,
                )
            };
            if open_err == ERROR_FILE_NOT_FOUND {
                return Ok(());
            }
            if open_err != ERROR_SUCCESS {
                return Err(format!(
                    "Impossible d'ouvrir la clé Run utilisateur Windows (erreur {}).",
                    open_err.0
                ));
            }
            let key = OwnedRegKey(raw_key);

            let del_err = unsafe { RegDeleteValueW(key.0, w!("PoE2LocalPricecheck")) };
            if del_err == ERROR_SUCCESS || del_err == ERROR_FILE_NOT_FOUND {
                Ok(())
            } else {
                Err(format!(
                    "Impossible de supprimer l'entrée de démarrage Windows (erreur {}).",
                    del_err.0
                ))
            }
        }
    }

    struct ClipboardGuard;

    impl ClipboardGuard {
        fn open() -> Result<Self, String> {
            for _ in 0..8 {
                let opened = unsafe { OpenClipboard(HWND(std::ptr::null_mut())) };
                if opened.is_ok() {
                    return Ok(Self);
                }
                thread::sleep(Duration::from_millis(10));
            }
            Err("Impossible d'ouvrir le presse-papiers Windows (occupé par un autre processus).".to_string())
        }
    }

    impl Drop for ClipboardGuard {
        fn drop(&mut self) {
            unsafe {
                let _ = CloseClipboard();
            }
        }
    }

    struct KeyPressGuard {
        pressed_keys: Vec<VIRTUAL_KEY>,
    }

    impl KeyPressGuard {
        fn new() -> Self {
            Self {
                pressed_keys: Vec::with_capacity(4),
            }
        }

        fn press(&mut self, vk: VIRTUAL_KEY) -> Result<(), String> {
            send_key_event(vk, false)?;
            self.pressed_keys.push(vk);
            Ok(())
        }

        fn release(&mut self, vk: VIRTUAL_KEY) {
            if let Some(pos) = self.pressed_keys.iter().rposition(|&k| k == vk) {
                self.pressed_keys.remove(pos);
            }
            let _ = send_key_event(vk, true);
        }
    }

    impl Drop for KeyPressGuard {
        fn drop(&mut self) {
            while let Some(vk) = self.pressed_keys.pop() {
                let _ = send_key_event(vk, true);
            }
        }
    }

    fn is_key_down(vk: VIRTUAL_KEY) -> bool {
        let state = unsafe { GetAsyncKeyState(vk.0 as i32) };
        (state as u16 & 0x8000) != 0
    }

    fn send_key_event(vk: VIRTUAL_KEY, key_up: bool) -> Result<(), String> {
        let scan = unsafe { MapVirtualKeyW(vk.0 as u32, MAPVK_VK_TO_VSC) } as u16;
        let flags = if key_up {
            KEYEVENTF_KEYUP
        } else {
            KEYBD_EVENT_FLAGS(0)
        };
        let input = INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: vk,
                    wScan: scan,
                    dwFlags: flags,
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        };
        let sent = unsafe { SendInput(&[input], size_of::<INPUT>() as i32) };
        if sent != 1 {
            return Err(format!(
                "SendInput a échoué (possible blocage UIPI/UAC) pour la touche 0x{:02X}.",
                vk.0
            ));
        }
        Ok(())
    }

    fn get_window_class_name(hwnd: HWND) -> String {
        let mut buf = [0u16; 256];
        let len = unsafe { GetClassNameW(hwnd, &mut buf) };
        if len > 0 {
            String::from_utf16_lossy(&buf[..len as usize])
        } else {
            String::new()
        }
    }

    fn get_window_title(hwnd: HWND) -> String {
        let mut buf = [0u16; 512];
        let len = unsafe { GetWindowTextW(hwnd, &mut buf) };
        if len > 0 {
            String::from_utf16_lossy(&buf[..len as usize])
        } else {
            String::new()
        }
    }

    fn rect_from_win32(rect: RECT) -> WindowRect {
        WindowRect {
            left: rect.left,
            top: rect.top,
            right: rect.right,
            bottom: rect.bottom,
        }
    }

    /// Returns the physical screen coordinates of the window's client area (exact PoE2 viewport
    /// excluding Windowed title bar/DWM borders), falling back to `GetWindowRect`.
    fn get_window_physical_client_rect(hwnd: HWND) -> WindowRect {
        let mut client = RECT::default();
        unsafe {
            if GetClientRect(hwnd, &mut client).is_ok() {
                let mut tl = POINT {
                    x: client.left,
                    y: client.top,
                };
                let mut br = POINT {
                    x: client.right,
                    y: client.bottom,
                };
                if ClientToScreen(hwnd, &mut tl).as_bool()
                    && ClientToScreen(hwnd, &mut br).as_bool()
                    && br.x > tl.x
                    && br.y > tl.y
                {
                    return WindowRect {
                        left: tl.x,
                        top: tl.y,
                        right: br.x,
                        bottom: br.y,
                    };
                }
            }
            let mut rect = RECT::default();
            let _ = GetWindowRect(hwnd, &mut rect);
            rect_from_win32(rect)
        }
    }

    pub fn get_cursor_pos() -> (i32, i32) {
        let mut pt = POINT { x: 0, y: 0 };
        unsafe {
            let _ = GetCursorPos(&mut pt);
        }
        (pt.x, pt.y)
    }

    pub fn get_monitor_work_area(x: i32, y: i32) -> Option<WindowRect> {
        unsafe {
            let hmonitor = MonitorFromPoint(POINT { x, y }, MONITOR_DEFAULTTONEAREST);
            if hmonitor.is_invalid() {
                return None;
            }
            let mut info: MONITORINFO = zeroed();
            info.cbSize = size_of::<MONITORINFO>() as u32;
            if GetMonitorInfoW(hmonitor, &mut info).as_bool() {
                Some(rect_from_win32(info.rcWork))
            } else {
                None
            }
        }
    }

    pub fn get_monitor_work_area_for_window(hwnd_raw: isize) -> Option<WindowRect> {
        if hwnd_raw == 0 {
            return None;
        }
        unsafe {
            let hmonitor = MonitorFromWindow(
                HWND(hwnd_raw as *mut c_void),
                MONITOR_DEFAULTTONEAREST,
            );
            if hmonitor.is_invalid() {
                return None;
            }
            let mut info: MONITORINFO = zeroed();
            info.cbSize = size_of::<MONITORINFO>() as u32;
            if GetMonitorInfoW(hmonitor, &mut info).as_bool() {
                Some(rect_from_win32(info.rcWork))
            } else {
                None
            }
        }
    }

    pub fn get_window_rect_raw(hwnd_raw: isize) -> Option<WindowRect> {
        if hwnd_raw == 0 {
            return None;
        }
        let mut rect = RECT::default();
        unsafe {
            if GetWindowRect(HWND(hwnd_raw as *mut c_void), &mut rect).is_ok() {
                Some(rect_from_win32(rect))
            } else {
                None
            }
        }
    }

    pub fn get_foreground_hwnd_raw() -> isize {
        unsafe { GetForegroundWindow().0 as isize }
    }

    pub fn get_foreground_poe_info() -> Option<ForegroundPoeInfo> {
        let hwnd = unsafe { GetForegroundWindow() };
        if hwnd.0.is_null() {
            return None;
        }
        let class_name = get_window_class_name(hwnd);
        let title = get_window_title(hwnd);
        let is_poe2 = is_poe2_window_identity(&class_name, &title);

        let game_rect = get_window_physical_client_rect(hwnd);
        let (cursor_x, cursor_y) = get_cursor_pos();

        Some(ForegroundPoeInfo {
            is_poe2,
            hwnd: hwnd.0 as isize,
            class_name,
            title,
            game_rect,
            cursor_x,
            cursor_y,
        })
    }

    fn query_token_elevation(process_handle: HANDLE) -> Result<bool, u32> {
        let mut raw_token = HANDLE::default();
        unsafe {
            if OpenProcessToken(process_handle, TOKEN_QUERY, &mut raw_token).is_err() {
                return Err(GetLastError().0);
            }
        }
        let token = OwnedHandle(raw_token);
        let mut elevation = TOKEN_ELEVATION { TokenIsElevated: 0 };
        let mut return_len = 0u32;
        unsafe {
            if GetTokenInformation(
                token.0,
                TokenElevation,
                Some(&mut elevation as *mut TOKEN_ELEVATION as *mut c_void),
                size_of::<TOKEN_ELEVATION>() as u32,
                &mut return_len,
            )
            .is_err()
            {
                return Err(GetLastError().0);
            }
        }
        Ok(elevation.TokenIsElevated != 0)
    }

    fn find_poe2_hwnd() -> Option<HWND> {
        if let Some(fg) = get_foreground_poe_info() {
            if fg.is_poe2 {
                return Some(HWND(fg.hwnd as *mut c_void));
            }
        }
        unsafe {
            if let Ok(hwnd) = FindWindowW(w!("POEWindowClass"), PCWSTR::null()) {
                if !hwnd.0.is_null() {
                    return Some(hwnd);
                }
            }
        }
        None
    }

    pub fn find_poe2_window_info(preferred_hwnd: Option<isize>) -> Option<ForegroundPoeInfo> {
        if let Some(fg) = get_foreground_poe_info() {
            if fg.is_poe2 {
                return Some(fg);
            }
        }

        let mut candidate: Option<HWND> = None;
        if let Some(raw) = preferred_hwnd {
            if raw != 0 {
                let h = HWND(raw as *mut c_void);
                if unsafe { IsWindow(h).as_bool() } {
                    let cls = get_window_class_name(h);
                    let title = get_window_title(h);
                    if is_poe2_window_identity(&cls, &title) {
                        candidate = Some(h);
                    }
                }
            }
        }

        let hwnd = candidate.or_else(find_poe2_hwnd)?;
        unsafe {
            if !IsWindow(hwnd).as_bool()
                || !IsWindowVisible(hwnd).as_bool()
                || IsIconic(hwnd).as_bool()
            {
                return None;
            }
        }

        let class_name = get_window_class_name(hwnd);
        let title = get_window_title(hwnd);
        let game_rect = get_window_physical_client_rect(hwnd);
        let (cursor_x, cursor_y) = get_cursor_pos();

        Some(ForegroundPoeInfo {
            is_poe2: false,
            hwnd: hwnd.0 as isize,
            class_name,
            title,
            game_rect,
            cursor_x,
            cursor_y,
        })
    }

    pub fn check_elevation_mismatch() -> ElevationStatus {
        let overlay_elevated = unsafe { query_token_elevation(GetCurrentProcess()).unwrap_or(false) };

        let Some(poe_hwnd) = find_poe2_hwnd() else {
            return ElevationStatus {
                overlay_elevated,
                poe_found: false,
                poe_elevated: None,
                mismatch: false,
                message: None,
            };
        };

        let mut pid = 0u32;
        unsafe {
            GetWindowThreadProcessId(poe_hwnd, Some(&mut pid));
        }
        if pid == 0 {
            return ElevationStatus {
                overlay_elevated,
                poe_found: true,
                poe_elevated: None,
                mismatch: false,
                message: None,
            };
        }

        let proc_res = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) };
        match proc_res {
            Ok(raw_proc) => {
                let proc = OwnedHandle(raw_proc);
                match query_token_elevation(proc.0) {
                    Ok(poe_elevated) => {
                        let mismatch = poe_elevated && !overlay_elevated;
                        let message = if mismatch {
                            Some(
                                "Path of Exile 2 tourne en administrateur alors que l'overlay tourne en utilisateur standard. Windows (UIPI) risque de bloquer Alt+E / SendInput : relancez PoE2 en utilisateur standard ou l'overlay en administrateur.".to_string()
                            )
                        } else {
                            None
                        };
                        ElevationStatus {
                            overlay_elevated,
                            poe_found: true,
                            poe_elevated: Some(poe_elevated),
                            mismatch,
                            message,
                        }
                    }
                    Err(err_code) => {
                        let mismatch = !overlay_elevated && err_code == ERROR_ACCESS_DENIED.0;
                        let message = if mismatch {
                            Some(
                                "Accès refusé au jeton de Path of Exile 2 (possible exécution en administrateur / UIPI). Si Alt+E échoue, relancez l'overlay avec le même niveau de privilèges que PoE2.".to_string()
                            )
                        } else {
                            None
                        };
                        ElevationStatus {
                            overlay_elevated,
                            poe_found: true,
                            poe_elevated: None,
                            mismatch,
                            message,
                        }
                    }
                }
            }
            Err(_) => {
                let err_code = unsafe { GetLastError().0 };
                let mismatch = !overlay_elevated && err_code == ERROR_ACCESS_DENIED.0;
                let message = if mismatch {
                    Some(
                        "Impossible d'inspecter le processus Path of Exile 2 (accès refusé — probable mismatch UAC/administrateur).".to_string()
                    )
                } else {
                    None
                };
                ElevationStatus {
                    overlay_elevated,
                    poe_found: true,
                    poe_elevated: None,
                    mismatch,
                    message,
                }
            }
        }
    }

    fn read_clipboard_unicode_locked() -> Option<String> {
        unsafe {
            if IsClipboardFormatAvailable(CF_UNICODETEXT.0 as u32).is_err() {
                return None;
            }
            let handle = GetClipboardData(CF_UNICODETEXT.0 as u32).ok()?;
            if handle.0.is_null() {
                return None;
            }
            let hglobal = HGLOBAL(handle.0);
            let ptr = GlobalLock(hglobal) as *const u16;
            if ptr.is_null() {
                return None;
            }
            let mut len = 0usize;
            while *ptr.add(len) != 0 {
                len += 1;
                if len > 2_000_000 {
                    break;
                }
            }
            let slice = std::slice::from_raw_parts(ptr, len);
            let text = String::from_utf16_lossy(slice);
            let _ = GlobalUnlock(hglobal);
            Some(text)
        }
    }

    fn write_clipboard_unicode_locked(text: &str) -> Result<(), String> {
        unsafe {
            EmptyClipboard().map_err(|e| format!("EmptyClipboard a échoué: {e}"))?;
            let wide: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
            let byte_len = wide.len() * size_of::<u16>();
            let hglobal = GlobalAlloc(GMEM_MOVEABLE, byte_len)
                .map_err(|e| format!("GlobalAlloc a échoué: {e}"))?;
            let dst = GlobalLock(hglobal) as *mut u16;
            if dst.is_null() {
                let _ = GlobalFree(hglobal);
                return Err("GlobalLock a échoué.".to_string());
            }
            copy_nonoverlapping(wide.as_ptr(), dst, wide.len());
            let _ = GlobalUnlock(hglobal);

            if SetClipboardData(CF_UNICODETEXT.0 as u32, HANDLE(hglobal.0)).is_err() {
                let _ = GlobalFree(hglobal);
                return Err("SetClipboardData a échoué.".to_string());
            }
            Ok(())
        }
    }

    pub fn read_clipboard_text() -> Result<Option<String>, String> {
        let _guard = ClipboardGuard::open()?;
        Ok(read_clipboard_unicode_locked())
    }

    pub fn write_clipboard_text(text: &str) -> Result<(), String> {
        let _guard = ClipboardGuard::open()?;
        write_clipboard_unicode_locked(text)
    }

    fn restore_clipboard(saved: Option<&str>) {
        if let Ok(_guard) = ClipboardGuard::open() {
            match saved {
                Some(prev) => {
                    let _ = write_clipboard_unicode_locked(prev);
                }
                None => unsafe {
                    let _ = EmptyClipboard();
                },
            }
        }
    }

    fn wait_for_conflicting_keys_release() {
        let deadline = Instant::now() + Duration::from_millis(KEY_RELEASE_TIMEOUT_MS);
        while Instant::now() < deadline {
            let conflicting_down = is_key_down(VK_E)
                || is_key_down(VK_LCONTROL)
                || is_key_down(VK_RCONTROL)
                || is_key_down(VK_LMENU)
                || is_key_down(VK_RMENU)
                || is_key_down(VK_LSHIFT)
                || is_key_down(VK_RSHIFT);
            if !conflicting_down {
                break;
            }
            thread::sleep(Duration::from_millis(KEY_RELEASE_POLL_MS));
        }
    }

    fn send_ctrl_alt_c() -> Result<(), String> {
        let ctrl_already_down = is_key_down(VK_LCONTROL) || is_key_down(VK_RCONTROL);
        let alt_already_down = is_key_down(VK_LMENU) || is_key_down(VK_RMENU);

        let mut keys = KeyPressGuard::new();
        if !ctrl_already_down {
            keys.press(VK_LCONTROL)?;
        }
        if !alt_already_down {
            keys.press(VK_LMENU)?;
        }
        thread::sleep(Duration::from_millis(15));
        keys.press(VK_C)?;
        thread::sleep(Duration::from_millis(15));
        keys.release(VK_C);
        // `keys` Drop releases VK_LMENU then VK_LCONTROL if we pressed them.
        Ok(())
    }

    pub fn capture_item_text() -> CaptureItemResult {
        let (cursor_x, cursor_y) = get_cursor_pos();

        let Some(fg) = get_foreground_poe_info() else {
            return CaptureItemResult {
                ok: false,
                raw_text: String::new(),
                cursor_x,
                cursor_y,
                game_rect: None,
                poe_hwnd: None,
                error: Some("Aucune fenêtre active détectée.".to_string()),
            };
        };

        if !fg.is_poe2 {
            return CaptureItemResult {
                ok: false,
                raw_text: String::new(),
                cursor_x: fg.cursor_x,
                cursor_y: fg.cursor_y,
                game_rect: Some(fg.game_rect),
                poe_hwnd: None,
                error: Some("Path of Exile 2 n'est pas au premier plan.".to_string()),
            };
        }

        wait_for_conflicting_keys_release();

        // Save current clipboard text and empty clipboard before sending Ctrl+Alt+C.
        let saved_clipboard = match ClipboardGuard::open() {
            Ok(_guard) => {
                let prev = read_clipboard_unicode_locked();
                unsafe {
                    let _ = EmptyClipboard();
                }
                prev
            }
            Err(err) => {
                return CaptureItemResult {
                    ok: false,
                    raw_text: String::new(),
                    cursor_x: fg.cursor_x,
                    cursor_y: fg.cursor_y,
                    game_rect: Some(fg.game_rect),
                    poe_hwnd: Some(fg.hwnd),
                    error: Some(err),
                };
            }
        };

        let seq_after_empty = unsafe { GetClipboardSequenceNumber() };

        if let Err(err) = send_ctrl_alt_c() {
            restore_clipboard(saved_clipboard.as_deref());
            return CaptureItemResult {
                ok: false,
                raw_text: String::new(),
                cursor_x: fg.cursor_x,
                cursor_y: fg.cursor_y,
                game_rect: Some(fg.game_rect),
                poe_hwnd: Some(fg.hwnd),
                error: Some(err),
            };
        }

        let mut captured: Option<String> = None;
        let deadline = Instant::now() + Duration::from_millis(CLIPBOARD_POLL_TIMEOUT_MS);
        while Instant::now() < deadline {
            thread::sleep(Duration::from_millis(CLIPBOARD_POLL_INTERVAL_MS));
            let current_seq = unsafe { GetClipboardSequenceNumber() };
            if current_seq != seq_after_empty {
                if let Ok(_guard) = ClipboardGuard::open() {
                    if let Some(text) = read_clipboard_unicode_locked() {
                        if !text.trim().is_empty() {
                            captured = Some(text);
                            break;
                        }
                    }
                }
            }
        }

        // Always restore the user's previous clipboard content.
        restore_clipboard(saved_clipboard.as_deref());

        match captured {
            Some(raw_text) => CaptureItemResult {
                ok: true,
                raw_text,
                cursor_x: fg.cursor_x,
                cursor_y: fg.cursor_y,
                game_rect: Some(fg.game_rect),
                poe_hwnd: Some(fg.hwnd),
                error: None,
            },
            None => CaptureItemResult {
                ok: false,
                raw_text: String::new(),
                cursor_x: fg.cursor_x,
                cursor_y: fg.cursor_y,
                game_rect: Some(fg.game_rect),
                poe_hwnd: Some(fg.hwnd),
                error: Some(
                    "Aucun objet capturé (vérifiez que le curseur survole un objet et qu'il n'y a pas de blocage UAC).".to_string()
                ),
            },
        }
    }

    pub fn is_window_visible_raw(hwnd_raw: isize) -> bool {
        if hwnd_raw == 0 {
            return false;
        }
        unsafe { IsWindowVisible(HWND(hwnd_raw as *mut c_void)).as_bool() }
    }

    pub fn disable_dwm_transitions(hwnd_raw: isize) {
        if hwnd_raw == 0 {
            return;
        }
        let force_disabled: i32 = 1;
        unsafe {
            let _ = DwmSetWindowAttribute(
                HWND(hwnd_raw as *mut c_void),
                DWMWA_TRANSITIONS_FORCEDISABLED,
                &force_disabled as *const i32 as *const c_void,
                size_of::<i32>() as u32,
            );
        }
    }

    pub fn flush_dwm_twice() {
        unsafe {
            let _ = DwmFlush();
            let _ = DwmFlush();
        }
    }

    pub fn hide_window_raw(hwnd_raw: isize) {
        if hwnd_raw == 0 {
            return;
        }
        unsafe {
            let _ = ShowWindow(HWND(hwnd_raw as *mut c_void), SW_HIDE);
        }
    }

    pub fn show_window_raw(hwnd_raw: isize) {
        if hwnd_raw == 0 {
            return;
        }
        unsafe {
            let _ = ShowWindow(HWND(hwnd_raw as *mut c_void), SW_SHOWNA);
        }
    }

    pub fn set_window_bounds_raw(
        hwnd_raw: isize,
        x: i32,
        y: i32,
        width: i32,
        height: i32,
    ) -> bool {
        if hwnd_raw == 0 || width <= 0 || height <= 0 {
            return false;
        }
        unsafe {
            SetWindowPos(
                HWND(hwnd_raw as *mut c_void),
                HWND::default(),
                x,
                y,
                width,
                height,
                SWP_NOZORDER | SWP_NOACTIVATE,
            )
            .is_ok()
        }
    }

    pub fn refocus_window(hwnd_raw: isize) -> bool {
        if hwnd_raw == 0 {
            return false;
        }
        let hwnd = HWND(hwnd_raw as *mut c_void);
        unsafe {
            if !IsWindow(hwnd).as_bool() {
                return false;
            }
            if SetForegroundWindow(hwnd).as_bool() {
                return true;
            }

            // Fallback when another app owns the foreground: attach thread input briefly
            let fg_hwnd = GetForegroundWindow();
            let fg_tid = if !fg_hwnd.0.is_null() {
                GetWindowThreadProcessId(fg_hwnd, None)
            } else {
                0
            };
            let cur_tid = GetCurrentThreadId();
            let target_tid = GetWindowThreadProcessId(hwnd, None);
            let mut attached_fg = false;
            let mut attached_target = false;

            if fg_tid != 0 && fg_tid != cur_tid {
                attached_fg = AttachThreadInput(cur_tid, fg_tid, true).as_bool();
            }
            if target_tid != 0 && target_tid != cur_tid && target_tid != fg_tid {
                attached_target = AttachThreadInput(cur_tid, target_tid, true).as_bool();
            }

            let ok = SetForegroundWindow(hwnd).as_bool();

            if attached_target {
                let _ = AttachThreadInput(cur_tid, target_tid, false);
            }
            if attached_fg {
                let _ = AttachThreadInput(cur_tid, fg_tid, false);
            }
            ok
        }
    }
}

#[cfg(not(windows))]
mod imp {
    use super::*;

    pub fn get_cursor_pos() -> (i32, i32) {
        (400, 300)
    }

    pub fn get_monitor_work_area(_x: i32, _y: i32) -> Option<WindowRect> {
        Some(WindowRect {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1080,
        })
    }

    pub fn get_monitor_work_area_for_window(_hwnd_raw: isize) -> Option<WindowRect> {
        get_monitor_work_area(0, 0)
    }

    pub fn get_window_rect_raw(_hwnd_raw: isize) -> Option<WindowRect> {
        None
    }

    pub fn get_foreground_hwnd_raw() -> isize {
        0
    }

    pub fn get_foreground_poe_info() -> Option<ForegroundPoeInfo> {
        None
    }

    pub fn find_poe2_window_info(_preferred_hwnd: Option<isize>) -> Option<ForegroundPoeInfo> {
        None
    }

    pub fn check_elevation_mismatch() -> ElevationStatus {
        ElevationStatus {
            overlay_elevated: false,
            poe_found: false,
            poe_elevated: None,
            mismatch: false,
            message: None,
        }
    }

    pub fn read_clipboard_text() -> Result<Option<String>, String> {
        Err("La lecture presse-papiers Win32 n'est disponible que sous Windows.".to_string())
    }

    pub fn write_clipboard_text(_text: &str) -> Result<(), String> {
        Err("L'écriture presse-papiers Win32 n'est disponible que sous Windows.".to_string())
    }

    pub fn capture_item_text() -> CaptureItemResult {
        CaptureItemResult {
            ok: false,
            raw_text: String::new(),
            cursor_x: 400,
            cursor_y: 300,
            game_rect: None,
            poe_hwnd: None,
            error: Some("Capture Win32 non supportée hors Windows.".to_string()),
        }
    }

    pub fn refocus_window(_hwnd_raw: isize) -> bool {
        false
    }

    pub fn hide_window_raw(_hwnd_raw: isize) {}

    pub fn show_window_raw(_hwnd_raw: isize) {}

    pub fn set_window_bounds_raw(
        _hwnd_raw: isize,
        _x: i32,
        _y: i32,
        _width: i32,
        _height: i32,
    ) -> bool {
        false
    }

    pub fn is_window_visible_raw(_hwnd_raw: isize) -> bool {
        false
    }

    pub fn disable_dwm_transitions(_hwnd_raw: isize) {}

    pub fn flush_dwm_twice() {}

    pub fn is_poe2_running() -> bool {
        false
    }

    pub fn get_autostart_registry_command() -> Result<Option<String>, String> {
        Ok(None)
    }

    pub fn get_autostart_enabled() -> Result<bool, String> {
        Ok(false)
    }

    pub fn set_autostart_enabled(_enabled: bool) -> Result<(), String> {
        Err("Le démarrage automatique Windows n'est supporté que sous Windows.".to_string())
    }
}

pub use imp::{
    capture_item_text, check_elevation_mismatch, disable_dwm_transitions, find_poe2_window_info,
    flush_dwm_twice, get_autostart_enabled, get_autostart_registry_command, get_cursor_pos, get_foreground_hwnd_raw,
    get_foreground_poe_info, get_monitor_work_area, get_monitor_work_area_for_window,
    get_window_rect_raw, hide_window_raw, is_poe2_running, is_window_visible_raw,
    read_clipboard_text, refocus_window, set_autostart_enabled, set_window_bounds_raw,
    show_window_raw, write_clipboard_text,
};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identifies_poe2_window_by_class_or_title() {
        assert!(is_poe2_window_identity("POEWindowClass", "Path of Exile"));
        assert!(is_poe2_window_identity("poewindowclass", ""));
        assert!(is_poe2_window_identity("OtherClass", "Path of Exile 2"));
        assert!(is_poe2_window_identity(
            "SDL_app",
            "Path of Exile 2 - DirectX 12"
        ));
        assert!(!is_poe2_window_identity("Chrome_WidgetWin_1", "PoE2 Trade"));
        assert!(!is_poe2_window_identity("Notepad", "Untitled"));
    }

    #[test]
    fn computes_clamped_position_right_then_flips_left_near_edge() {
        let monitor = WindowRect {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1080,
        };
        let game = monitor;

        // Middle of screen -> opens to the right of cursor
        let (x, y) = compute_overlay_position(500, 300, 460, 620, Some(game), Some(monitor));
        assert_eq!(x, 522);
        assert_eq!(y, 272);

        // Near right edge -> flips to the left of cursor
        let (x_right, y_bottom) =
            compute_overlay_position(1850, 950, 460, 620, Some(game), Some(monitor));
        assert_eq!(x_right, 1850 - 22 - 460);
        assert_eq!(y_bottom, 1080 - 620 - 12);

        // Near top-left corner -> clamped inside margin
        let (x_tl, y_tl) = compute_overlay_position(5, 5, 460, 620, Some(game), Some(monitor));
        assert_eq!(x_tl, 27);
        assert_eq!(y_tl, 12);
    }

    #[test]
    fn handles_multi_monitor_negative_coordinates() {
        let left_monitor = WindowRect {
            left: -1920,
            top: 0,
            right: 0,
            bottom: 1080,
        };
        let (x, y) = compute_overlay_position(
            -100,
            200,
            460,
            620,
            Some(left_monitor),
            Some(left_monitor),
        );
        assert!(x >= -1920 + 12);
        assert!(x + 460 <= -12);
        assert_eq!(y, 172);
    }

    #[test]
    fn focus_loss_anti_flicker_guard_respects_threshold() {
        assert!(!should_hide_on_focus_loss(Some(0), 150));
        assert!(!should_hide_on_focus_loss(Some(149), 150));
        assert!(should_hide_on_focus_loss(Some(150), 150));
        assert!(should_hide_on_focus_loss(Some(500), 150));
        assert!(should_hide_on_focus_loss(None, 150));
    }

    #[test]
    fn pinned_mode_disables_focus_loss_hiding() {
        assert!(!should_hide_on_focus_loss_with_pin(true, Some(500), 150));
        assert!(!should_hide_on_focus_loss_with_pin(true, None, 150));
        assert!(!should_hide_on_focus_loss_with_pin(false, Some(50), 150));
        assert!(should_hide_on_focus_loss_with_pin(false, Some(200), 150));
    }

    #[test]
    fn clamps_resized_overlay_position_within_monitor_bounds() {
        let monitor = WindowRect {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1040,
        };
        // Window opened near bottom at y=700, resized to height=420 -> shifts up to 1040-420-12 = 608
        let (cx, cy) = clamp_overlay_position_to_bounds(1300, 700, 520, 420, monitor);
        assert_eq!(cx, 1300);
        assert_eq!(cy, 608);

        // Window near right edge widened to 600 -> shifts left to 1920-600-12 = 1308
        let (cx2, cy2) = clamp_overlay_position_to_bounds(1450, 120, 600, 420, monitor);
        assert_eq!(cx2, 1308);
        assert_eq!(cy2, 120);
    }

    #[test]
    fn allows_alt_e_when_overlay_is_active_or_cursor_inside_unfocused_poe2() {
        let poe_rect = WindowRect {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1080,
        };
        let minimized_rect = WindowRect {
            left: -32000,
            top: -32000,
            right: -31840,
            bottom: -31970,
        };

        // PoE2 foreground -> always triggers
        assert!(should_trigger_alt_e(true, false, Some(poe_rect), 500, 500));

        // PoE2 unfocused, overlay active -> triggers even if cursor moved near overlay
        assert!(should_trigger_alt_e(false, true, Some(poe_rect), 500, 500));

        // PoE2 unfocused, overlay closed, cursor inside PoE2 -> triggers
        assert!(should_trigger_alt_e(false, false, Some(poe_rect), 800, 400));

        // PoE2 unfocused, overlay closed, cursor on second monitor outside PoE2 -> ignored
        assert!(!should_trigger_alt_e(
            false,
            false,
            Some(poe_rect),
            2100,
            400
        ));

        // PoE2 minimized or not running -> ignored
        assert!(!should_trigger_alt_e(
            false,
            true,
            Some(minimized_rect),
            500,
            500
        ));
        assert!(!should_trigger_alt_e(false, true, None, 500, 500));
    }

    #[test]
    fn resolve_overlay_show_position_keeps_anchor_when_pinned_or_visible() {
        let monitor = Some(WindowRect {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1080,
        });
        let game = monitor;

        // Exact regression: pinned overlay at (1018, 260), Alt+E with cursor at (420, 480)
        // must stay at (1018, 260) even after an OCR hide/show cycle.
        let pinned_after_ocr = resolve_overlay_show_position(
            true,
            false,
            true,
            Some((1018, 260)),
            Some((1018, 260)),
            420,
            480,
            520,
            420,
            game,
            monitor,
        );
        assert_eq!(pinned_after_ocr.x, 1018);
        assert_eq!(pinned_after_ocr.y, 260);
        assert!(!pinned_after_ocr.should_move);
        assert_eq!(pinned_after_ocr.reason, OverlayShowPositionReason::KeepAnchor);

        // Pinned while previously hidden: still stays at user anchor (1018, 260).
        let pinned_from_hidden = resolve_overlay_show_position(
            false,
            false,
            true,
            Some((1018, 260)),
            Some((1018, 260)),
            420,
            480,
            520,
            420,
            game,
            monitor,
        );
        assert_eq!(pinned_from_hidden.x, 1018);
        assert_eq!(pinned_from_hidden.y, 260);
        assert!(!pinned_from_hidden.should_move);
        assert_eq!(pinned_from_hidden.reason, OverlayShowPositionReason::KeepAnchor);

        // Visible and unpinned: Alt+E updates in place at (1018, 260), never jumps to cursor (420, 480).
        let visible_unpinned = resolve_overlay_show_position(
            true,
            false,
            false,
            Some((1018, 260)),
            Some((1018, 260)),
            420,
            480,
            520,
            420,
            game,
            monitor,
        );
        assert_eq!(visible_unpinned.x, 1018);
        assert_eq!(visible_unpinned.y, 260);
        assert!(!visible_unpinned.should_move);
        assert_eq!(visible_unpinned.reason, OverlayShowPositionReason::KeepAnchor);

        // Restoring after an OCR hide if OS/current_pos drifted: moves back to anchor_before_capture.
        let restored_after_drift = resolve_overlay_show_position(
            true,
            true,
            true,
            Some((1018, 260)),
            Some((442, 452)),
            420,
            480,
            520,
            420,
            game,
            monitor,
        );
        assert_eq!(restored_after_drift.x, 1018);
        assert_eq!(restored_after_drift.y, 260);
        assert!(restored_after_drift.should_move);
        assert_eq!(
            restored_after_drift.reason,
            OverlayShowPositionReason::KeepAnchor
        );

        // Out-of-bounds anchor is clamped cleanly into work_area instead of jumping to cursor.
        let clamped = resolve_overlay_show_position(
            true,
            false,
            true,
            Some((1700, 900)),
            Some((1700, 900)),
            420,
            480,
            520,
            420,
            game,
            monitor,
        );
        assert_eq!(clamped.x, 1920 - 520 - 12);
        assert_eq!(clamped.y, 1080 - 420 - 12);
        assert!(clamped.should_move);
        assert_eq!(clamped.reason, OverlayShowPositionReason::ClampAnchorToWorkArea);

        // Hidden AND unpinned: allowed to place near the cursor.
        let hidden_unpinned = resolve_overlay_show_position(
            false,
            false,
            false,
            Some((1018, 260)),
            Some((1018, 260)),
            420,
            480,
            520,
            420,
            game,
            monitor,
        );
        assert_eq!(hidden_unpinned.x, 442);
        assert_eq!(hidden_unpinned.y, 452);
        assert!(hidden_unpinned.should_move);
        assert_eq!(hidden_unpinned.reason, OverlayShowPositionReason::PlaceNearCursor);
    }

    #[test]
    fn consecutive_alt_e_during_ocr_hide_preserves_anchor_when_unpinned() {
        let monitor = Some(WindowRect {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1080,
        });
        let game = monitor;

        // Window was visible at (1018, 260). 1st Alt+E hid it temporarily for OCR
        // (`is_hidden_for_ocr = true`), so OS `is_visible()` reads false when the 2nd Alt+E fires
        // with cursor at (420, 480) and `is_pinned = false`.
        let second_alt_e = resolve_overlay_show_position(
            false,
            true,
            false,
            Some((1018, 260)),
            None,
            420,
            480,
            520,
            420,
            game,
            monitor,
        );
        assert_eq!(second_alt_e.x, 1018);
        assert_eq!(second_alt_e.y, 260);
        assert_eq!(second_alt_e.reason, OverlayShowPositionReason::KeepAnchor);
    }

    #[test]
    fn rects_overlap_detects_intersection_and_ignores_minimized() {
        let a = WindowRect {
            left: 100,
            top: 100,
            right: 400,
            bottom: 400,
        };
        let b = WindowRect {
            left: 350,
            top: 350,
            right: 600,
            bottom: 600,
        };
        let c = WindowRect {
            left: 1018,
            top: 260,
            right: 1538,
            bottom: 680,
        };
        let minimized = WindowRect {
            left: -32000,
            top: -32000,
            right: -31840,
            bottom: -31970,
        };
        assert!(rects_overlap(a, b));
        assert!(!rects_overlap(a, c));
        assert!(!rects_overlap(a, minimized));
    }

    #[test]
    fn onboarding_mode_disables_focus_loss_hiding() {
        assert!(!should_hide_on_focus_loss_with_modes(
            false,
            true,
            Some(5_000),
            150
        ));
        assert!(should_hide_on_focus_loss_with_modes(
            false,
            false,
            Some(5_000),
            150
        ));
    }

    #[test]
    fn centers_onboarding_window_inside_monitor_bounds() {
        let monitor = WindowRect {
            left: 1920,
            top: 0,
            right: 3840,
            bottom: 1040,
        };
        let (x, y) = compute_centered_position(520, 360, Some(monitor));
        assert_eq!(x, 1920 + (1920 - 520) / 2);
        assert_eq!(y, (1040 - 360) / 2);
    }

    #[test]
    fn formats_autostart_registry_command_and_detects_cli_flag() {
        assert_eq!(
            format_autostart_command(r"C:\Program Files\PoE2 Pricecheck\PoE2 Pricecheck.exe"),
            r#""C:\Program Files\PoE2 Pricecheck\PoE2 Pricecheck.exe" --autostart"#
        );
        assert_eq!(
            format_autostart_command(r#"  "\\?\D:\Apps\PoE2 Pricecheck.exe"  "#),
            r#""D:\Apps\PoE2 Pricecheck.exe" --autostart"#
        );

        assert!(has_autostart_arg(["PoE2 Pricecheck.exe", "--autostart"]));
        assert!(!has_autostart_arg(["PoE2 Pricecheck.exe"]));
        assert!(!has_autostart_arg(["PoE2 Pricecheck.exe", "--minimized"]));
        assert!(is_autostart_registry_value_valid(
            r#""C:\App\PoE2 Pricecheck.exe" --autostart"#
        ));
        assert!(!is_autostart_registry_value_valid("   "));
    }

    #[test]
    fn candidate_window_filter_ignores_browsers_and_matches_game() {
        assert!(is_poe2_candidate_window("POEWindowClass", "Path of Exile"));
        assert!(is_poe2_candidate_window(
            "SDL_app",
            "Path of Exile 2 - DirectX 12"
        ));
        assert!(!is_poe2_candidate_window(
            "Chrome_WidgetWin_1",
            "Path of Exile 2 Trade - Google Chrome"
        ));
        assert!(!is_poe2_candidate_window(
            "MozillaWindowClass",
            "Path of Exile 2"
        ));
        assert!(!is_poe2_candidate_window("CabinetWClass", "Path of Exile 2"));
    }

    #[test]
    fn lifecycle_state_machine_transitions_closed_open_closed_without_double_hotkey() {
        let mut machine = Poe2LifecycleMachine::new();
        let mut reg_calls = 0usize;
        let mut unreg_calls = 0usize;

        // 1. Initial boot with PoE2 closed -> standby, no hotkey registered
        let a1 = machine.step(false, false, false, false);
        assert!(!a1.register_hotkey);
        assert!(!a1.unregister_hotkey);
        assert!(!a1.hide_overlay);
        assert_eq!(a1.emit_running, Some(false));
        assert_eq!(a1.tray_tooltip, Some(TRAY_TOOLTIP_STANDBY));
        assert_eq!(a1.tray_status_label, Some(TRAY_STATUS_STANDBY));

        // Repeated closed poll -> no-op
        let a1_repeat = machine.step(false, false, false, false);
        assert_eq!(a1_repeat, LifecycleActions::default());

        // 2. PoE2 opens -> registers Alt+E once, emits running: true
        let a2 = machine.step(true, false, false, false);
        assert!(a2.register_hotkey);
        assert!(!a2.unregister_hotkey);
        assert_eq!(a2.emit_running, Some(true));
        assert_eq!(a2.tray_tooltip, Some(TRAY_TOOLTIP_ACTIVE));
        assert_eq!(a2.tray_status_label, Some(TRAY_STATUS_ACTIVE));
        if a2.register_hotkey {
            reg_calls += 1;
            machine.set_hotkey_registered(true);
        }

        // Repeated open polls -> no double registration, no duplicate events
        let a2_repeat = machine.step(true, false, false, true);
        assert_eq!(a2_repeat, LifecycleActions::default());
        assert_eq!(reg_calls, 1);

        // 3. PoE2 closes while overlay was visible -> unregisters Alt+E, hides overlay
        let a3 = machine.step(false, false, false, true);
        assert!(!a3.register_hotkey);
        assert!(a3.unregister_hotkey);
        assert!(a3.hide_overlay);
        assert_eq!(a3.emit_running, Some(false));
        assert_eq!(a3.tray_tooltip, Some(TRAY_TOOLTIP_STANDBY));
        assert_eq!(a3.tray_status_label, Some(TRAY_STATUS_STANDBY));
        if a3.unregister_hotkey {
            unreg_calls += 1;
            machine.set_hotkey_registered(false);
        }

        assert_eq!(reg_calls, 1);
        assert_eq!(unreg_calls, 1);

        // Repeated closed poll -> no double unregister
        let a3_repeat = machine.step(false, false, false, false);
        assert_eq!(a3_repeat, LifecycleActions::default());
        assert_eq!(unreg_calls, 1);
    }

    #[test]
    fn lifecycle_standby_preserves_manual_or_onboarding_open_overlay() {
        let mut machine = Poe2LifecycleMachine::new();
        let _ = machine.step(true, false, false, false);
        machine.set_hotkey_registered(true);

        // PoE2 closes while user has Onboarding open -> must NOT hide
        let a_onboarding = machine.step(false, true, false, true);
        assert!(a_onboarding.unregister_hotkey);
        assert!(!a_onboarding.hide_overlay);

        // PoE2 stays closed while user opened Settings/Overlay from tray -> must NOT hide
        let a_manual = machine.step(false, false, true, true);
        assert!(!a_manual.hide_overlay);

        // Once manual/onboarding flags clear while PoE2 is closed and window still visible -> hides
        let a_clear = machine.step(false, false, false, true);
        assert!(a_clear.hide_overlay);
    }

    #[test]
    fn compute_inspector_bounds_handles_normal_tall_short_and_giant_items() {
        let work_area = WindowRect {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1080,
        };

        // 1. Normal item shifted by desired_offset_y_px so mod lists align horizontally
        let main_mid = WindowRect {
            left: 400,
            top: 200,
            right: 920,
            bottom: 840,
        };
        let normal_right =
            compute_inspector_bounds(main_mid, 384, 420, 480, 90, 8, Some(work_area));
        assert_eq!(normal_right.side, InspectorSide::Right);
        assert_eq!(normal_right.rect.left, 928);
        assert_eq!(normal_right.rect.top, 290);
        assert_eq!(normal_right.rect.height(), 420);

        let main_right = WindowRect {
            left: 1350,
            top: 180,
            right: 1870,
            bottom: 740,
        };
        let normal_left =
            compute_inspector_bounds(main_right, 384, 320, 200, 0, 8, Some(work_area));
        assert_eq!(normal_left.side, InspectorSide::Left);
        assert_eq!(normal_left.rect.right, 1350 - 8);
        assert_eq!(normal_left.rect.top, 180);
        assert_eq!(normal_left.rect.height(), 320);

        // 2. Tall item near bottom of screen raises `y` instead of clipping height
        let main_low = WindowRect {
            left: 400,
            top: 520,
            right: 920,
            bottom: 1040,
        };
        let tall_near_bottom =
            compute_inspector_bounds(main_low, 384, 700, 300, 80, 8, Some(work_area));
        assert_eq!(tall_near_bottom.rect.height(), 700);
        assert_eq!(tall_near_bottom.rect.bottom, 1080 - 8);
        assert_eq!(tall_near_bottom.rect.top, 1080 - 8 - 700);

        // 3. Very short item lowers `y` just enough to stay reachable horizontally from the eye button
        let main_tall = WindowRect {
            left: 400,
            top: 150,
            right: 920,
            bottom: 850,
        };
        let short_item =
            compute_inspector_bounds(main_tall, 384, 180, 500, 60, 8, Some(work_area));
        // eye_y = 150 + 500 = 650 -> eye_y + 24 - 180 = 494
        assert_eq!(short_item.rect.height(), 180);
        assert_eq!(short_item.rect.top, 494);
        assert_eq!(short_item.rect.bottom, 650 + 24);

        // 4. Giant item exceeding screen height is capped cleanly to work_area.height - 16
        let giant_item =
            compute_inspector_bounds(main_mid, 384, 1450, 300, 90, 8, Some(work_area));
        assert_eq!(giant_item.rect.height(), 1080 - 16);
        assert_eq!(giant_item.rect.top, 8);
        assert_eq!(giant_item.rect.bottom, 1080 - 8);
    }

    #[test]
    fn orderbook_overlay_position_prefers_right_of_panel_and_flips_left_when_tight() {
        let screen = WindowRect {
            left: 0,
            top: 0,
            right: 2560,
            bottom: 1440,
        };
        // Normal left-half Currency Exchange panel (0..1220) -> docked right beside it (1236)
        let (rx, ry) = compute_orderbook_overlay_position(
            640,
            400,
            Some(80),
            Some(1220),
            520,
            560,
            Some(screen),
            Some(screen),
        );
        assert_eq!(rx, 1236);
        assert_eq!(ry, 320);

        // Stray OCR right bound near Inventory (2100) is ignored -> falls back to ~49% of viewport width (1254+16)
        let (capped_x, _) = compute_orderbook_overlay_position(
            640,
            400,
            Some(80),
            Some(2100),
            520,
            560,
            Some(screen),
            Some(screen),
        );
        assert_eq!(capped_x, (2560.0_f64 * 0.49).round() as i32 + 16);
    }
}
