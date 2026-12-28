use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use tauri::{AppHandle, Manager};

use crate::storage;
use crate::win32;

pub const USER_SETTINGS_FILE_NAME: &str = "user-settings.json";
pub const LEGACY_CACHE_SETTINGS_REL_PATH: &str = "cache/user-settings.json";

fn default_price_option() -> String {
    "any".to_string()
}

fn default_status() -> String {
    "securable".to_string()
}

fn default_indexed() -> String {
    "3days".to_string()
}

fn default_fuzzy_pct() -> f64 {
    0.0
}

fn default_ui_scale() -> f64 {
    1.0
}

fn default_font_style() -> String {
    "poe2".to_string()
}

fn default_language() -> String {
    "auto".to_string()
}

fn default_true() -> bool {
    true
}

fn default_price_hotkey() -> String {
    "Alt+E".to_string()
}

fn default_exchange_hotkey() -> String {
    "Alt+C".to_string()
}

fn default_stash_hotkey() -> String {
    "Alt+W".to_string()
}

fn default_stash_trash_threshold_ex() -> f64 {
    5.0
}

fn default_stash_freshness_minutes() -> u32 {
    15
}

fn default_stash_enabled_groups() -> Vec<String> {
    vec![
        "currency".to_string(),
        "runes".to_string(),
        "ritual_fragments".to_string(),
        "maps".to_string(),
        "uniques".to_string(),
    ]
}

/// Persistent user settings stored in `%LOCALAPPDATA%\com.poe2pricecheck.overlay\user-settings.json`.
/// Every field carries `#[serde(default)]` and unknown fields are preserved via `extra`,
/// ensuring upgrades adding/renaming options never wipe existing user preferences.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct PersistedUserSettings {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub league: Option<String>,
    #[serde(default = "default_price_option")]
    pub default_price_option: String,
    #[serde(default = "default_status")]
    pub default_status: String,
    #[serde(default = "default_indexed")]
    pub default_indexed: String,
    #[serde(default = "default_fuzzy_pct")]
    pub default_fuzzy_pct: f64,
    #[serde(default = "default_ui_scale")]
    pub ui_scale: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ui_scale_version: Option<u32>,
    #[serde(default = "default_font_style")]
    pub font_style: String,
    #[serde(default = "default_language")]
    pub language: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub poe_sess_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub custom_meta_weights: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub custom_meta_weights_label: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub remote_meta_weights_url: Option<String>,
    #[serde(default = "default_true")]
    pub auto_estimate_well_choice1: bool,
    pub ritual_patient_devotion: bool,
    pub show_detailed_affix_bar: bool,
    #[serde(default)]
    pub ocr_debug: bool,
    pub has_completed_onboarding: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dismissed_update_version: Option<String>,
    #[serde(default = "default_price_hotkey")]
    pub price_hotkey: String,
    #[serde(default = "default_exchange_hotkey")]
    pub exchange_hotkey: String,
    #[serde(default = "default_stash_hotkey")]
    pub stash_hotkey: String,
    /// `None` only when migrating from legacy v1.5 settings that did not persist this flag.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub launch_with_windows: Option<bool>,
    pub is_pinned: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stash_account_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stash_tab_name: Option<String>,
    #[serde(default = "default_true")]
    pub stash_only_unpriced: bool,
    #[serde(default = "default_stash_trash_threshold_ex")]
    pub stash_trash_threshold_ex: f64,
    #[serde(default = "default_stash_enabled_groups")]
    pub stash_enabled_groups: Vec<String>,
    #[serde(default = "default_stash_freshness_minutes")]
    pub stash_freshness_minutes: u32,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

impl Default for PersistedUserSettings {
    fn default() -> Self {
        Self {
            league: None,
            default_price_option: default_price_option(),
            default_status: default_status(),
            default_indexed: default_indexed(),
            default_fuzzy_pct: default_fuzzy_pct(),
            ui_scale: default_ui_scale(),
            ui_scale_version: None,
            font_style: default_font_style(),
            language: default_language(),
            poe_sess_id: None,
            custom_meta_weights: None,
            custom_meta_weights_label: None,
            remote_meta_weights_url: None,
            auto_estimate_well_choice1: true,
            ritual_patient_devotion: false,
            show_detailed_affix_bar: false,
            ocr_debug: false,
            has_completed_onboarding: false,
            dismissed_update_version: None,
            price_hotkey: default_price_hotkey(),
            exchange_hotkey: default_exchange_hotkey(),
            stash_hotkey: default_stash_hotkey(),
            launch_with_windows: None,
            is_pinned: false,
            stash_account_name: None,
            stash_tab_name: None,
            stash_only_unpriced: true,
            stash_trash_threshold_ex: default_stash_trash_threshold_ex(),
            stash_enabled_groups: default_stash_enabled_groups(),
            stash_freshness_minutes: default_stash_freshness_minutes(),
            extra: Map::new(),
        }
    }
}

pub fn resolve_settings_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_local_data_dir()
        .map_err(|e| format!("Unable to resolve app_local_data_dir: {e}"))
}

pub fn canonical_settings_path(base_dir: &Path) -> PathBuf {
    base_dir.join(USER_SETTINGS_FILE_NAME)
}

pub fn legacy_cache_settings_path(base_dir: &Path) -> PathBuf {
    base_dir.join("cache").join(USER_SETTINGS_FILE_NAME)
}

/// Unwraps a legacy `CacheEntry` envelope (`{ "data": { ... }, "fetchedAt": ... }`) when present,
/// otherwise uses the JSON object directly.
pub fn unwrap_settings_envelope(value: Value) -> Value {
    if let Value::Object(ref map) = value {
        if map.contains_key("data") && map.contains_key("fetchedAt") {
            if let Some(inner) = map.get("data") {
                if inner.is_object() {
                    return inner.clone();
                }
            }
        }
    }
    value
}

pub fn parse_and_merge_settings_json(raw: &str) -> Result<PersistedUserSettings, String> {
    let parsed: Value =
        serde_json::from_str(raw).map_err(|e| format!("Invalid user-settings JSON: {e}"))?;
    let unwrapped = unwrap_settings_envelope(parsed);
    if !unwrapped.is_object() {
        return Err("user-settings JSON must be an object".to_string());
    }
    serde_json::from_value::<PersistedUserSettings>(unwrapped)
        .map_err(|e| format!("Failed merging user-settings with defaults: {e}"))
}

pub fn save_settings_atomic(
    base_dir: &Path,
    settings: &PersistedUserSettings,
) -> Result<String, String> {
    let json = serde_json::to_string_pretty(settings)
        .map_err(|e| format!("Failed serializing user-settings: {e}"))?;
    let target = canonical_settings_path(base_dir);
    storage::write_file_atomic(&target, &json)?;
    Ok(json)
}

/// Loads settings from canonical `<base_dir>/user-settings.json`, falling back once to legacy
/// `<base_dir>/cache/user-settings.json` and migrating it atomically into the canonical file.
/// Returns `(settings, migrated_from_legacy)`.
pub fn load_settings_with_migration(base_dir: &Path) -> Result<(PersistedUserSettings, bool), String> {
    let canonical = canonical_settings_path(base_dir);
    match fs::read_to_string(&canonical) {
        Ok(raw) => {
            let parsed = parse_and_merge_settings_json(&raw)?;
            return Ok((parsed, false));
        }
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => {}
        Err(err) => {
            return Err(format!(
                "Failed reading canonical settings '{}': {err}",
                canonical.display()
            ));
        }
    }

    let legacy = legacy_cache_settings_path(base_dir);
    match fs::read_to_string(&legacy) {
        Ok(raw) => {
            let parsed = parse_and_merge_settings_json(&raw)?;
            save_settings_atomic(base_dir, &parsed)?;
            Ok((parsed, true))
        }
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
            Ok((PersistedUserSettings::default(), false))
        }
        Err(err) => Err(format!(
            "Failed reading legacy settings '{}': {err}",
            legacy.display()
        )),
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AutostartReconcileResult {
    pub apply_registry_command: Option<String>,
    pub settings_changed: bool,
}

/// Reconciles `settings.launch_with_windows` with the Windows Run registry entry:
/// - If `launch_with_windows == Some(true)`: ensures the Run entry exists AND points to the exact
///   current executable path (repairs lost or stale entries after NSIS updates or new `.exe` downloads).
/// - If `launch_with_windows == Some(false)`: preserves disabled intent (never re-enables).
/// - If `launch_with_windows == None` (legacy v1.5 migration): initializes the boolean from the
///   current registry state and refreshes the exe path if enabled.
pub fn reconcile_autostart(
    settings: &mut PersistedUserSettings,
    current_reg_command: Option<&str>,
    current_exe_path: &str,
) -> AutostartReconcileResult {
    let expected = win32::format_autostart_command(current_exe_path);
    let reg_enabled = current_reg_command.is_some_and(win32::is_autostart_registry_value_valid);
    let reg_matches_current = current_reg_command.is_some_and(|raw| {
        raw.trim().eq_ignore_ascii_case(expected.trim())
    });

    match settings.launch_with_windows {
        Some(true) => {
            if !reg_enabled || !reg_matches_current {
                AutostartReconcileResult {
                    apply_registry_command: Some(expected),
                    settings_changed: false,
                }
            } else {
                AutostartReconcileResult {
                    apply_registry_command: None,
                    settings_changed: false,
                }
            }
        }
        Some(false) => AutostartReconcileResult {
            apply_registry_command: None,
            settings_changed: false,
        },
        None => {
            settings.launch_with_windows = Some(reg_enabled);
            let apply_registry_command = if reg_enabled && !reg_matches_current {
                Some(expected)
            } else {
                None
            };
            AutostartReconcileResult {
                apply_registry_command,
                settings_changed: true,
            }
        }
    }
}

#[tauri::command]
pub fn settings_read(app: AppHandle) -> Result<Option<String>, String> {
    let base_dir = resolve_settings_dir(&app)?;
    let canonical = canonical_settings_path(&base_dir);
    if canonical.exists() {
        let raw = fs::read_to_string(&canonical)
            .map_err(|e| format!("Failed reading '{}': {e}", canonical.display()))?;
        match parse_and_merge_settings_json(&raw) {
            Ok(merged) => {
                let json = serde_json::to_string_pretty(&merged)
                    .map_err(|e| format!("Failed serializing settings: {e}"))?;
                return Ok(Some(json));
            }
            Err(_) => {
                // Fall through cleanly rather than crashing if file was externally corrupted
            }
        }
    }

    let legacy = legacy_cache_settings_path(&base_dir);
    if legacy.exists() {
        let raw = fs::read_to_string(&legacy)
            .map_err(|e| format!("Failed reading '{}': {e}", legacy.display()))?;
        let merged = parse_and_merge_settings_json(&raw)?;
        let json = save_settings_atomic(&base_dir, &merged)?;
        return Ok(Some(json));
    }

    Ok(None)
}

#[tauri::command]
pub fn settings_write(app: AppHandle, value: String) -> Result<(), String> {
    let base_dir = resolve_settings_dir(&app)?;
    let merged = parse_and_merge_settings_json(&value)?;
    let _ = save_settings_atomic(&base_dir, &merged)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn make_temp_dir(label: &str) -> PathBuf {
        let unique = format!(
            "poe2-settings-test-{label}-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        );
        std::env::temp_dir().join(unique)
    }

    #[test]
    fn merges_partial_legacy_json_without_losing_fields() {
        let partial = r#"{
            "league": "Dawn of the Hunt",
            "poeSessId": "secret-session-token",
            "exchangeHotkey": "Ctrl+Alt+C",
            "launchWithWindows": true,
            "futureUnknownOption": "keep-me"
        }"#;

        let merged = parse_and_merge_settings_json(partial).unwrap();
        assert_eq!(merged.league.as_deref(), Some("Dawn of the Hunt"));
        assert_eq!(merged.poe_sess_id.as_deref(), Some("secret-session-token"));
        assert_eq!(merged.exchange_hotkey, "Ctrl+Alt+C");
        assert_eq!(merged.price_hotkey, "Alt+E");
        assert_eq!(merged.launch_with_windows, Some(true));
        assert_eq!(merged.default_status, "securable");
        assert_eq!(merged.default_price_option, "any");
        assert_eq!(merged.default_indexed, "3days");
        assert_eq!(merged.ui_scale, 1.0);
        assert_eq!(merged.font_style, "poe2");
        assert_eq!(merged.language, "auto");
        assert!(merged.auto_estimate_well_choice1);
        assert!(!merged.is_pinned);
        assert_eq!(
            merged.extra.get("futureUnknownOption").and_then(|v| v.as_str()),
            Some("keep-me")
        );
    }

    #[test]
    fn migrates_legacy_cache_envelope_to_canonical_file_atomically() {
        let dir = make_temp_dir("migrate");
        let legacy_dir = dir.join("cache");
        fs::create_dir_all(&legacy_dir).unwrap();
        let legacy_payload = r#"{
            "fetchedAt": 1730000000000,
            "data": {
                "league": "Standard",
                "poeSessId": "abc123",
                "defaultFuzzyPct": 0.1,
                "exchangeHotkey": "Alt+X"
            }
        }"#;
        fs::write(legacy_dir.join(USER_SETTINGS_FILE_NAME), legacy_payload).unwrap();

        let (loaded, migrated) = load_settings_with_migration(&dir).unwrap();
        assert!(migrated);
        assert_eq!(loaded.league.as_deref(), Some("Standard"));
        assert_eq!(loaded.poe_sess_id.as_deref(), Some("abc123"));
        assert_eq!(loaded.default_fuzzy_pct, 0.1);
        assert_eq!(loaded.exchange_hotkey, "Alt+X");
        assert_eq!(loaded.price_hotkey, "Alt+E");
        assert_eq!(loaded.launch_with_windows, None);
        assert!(canonical_settings_path(&dir).exists());

        // Subsequent load reads directly from canonical file
        let (reloaded, migrated_again) = load_settings_with_migration(&dir).unwrap();
        assert!(!migrated_again);
        assert_eq!(reloaded.poe_sess_id.as_deref(), Some("abc123"));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn reconciles_launch_with_windows_when_missing_or_pointing_to_old_exe() {
        let current_exe = r"C:\Users\Player\AppData\Local\PoE2 Pricecheck\poe2-local-pricecheck-overlay.exe";
        let expected_cmd = format!(r#""{current_exe}" --autostart"#);

        // Case 1: launchWithWindows = true, registry missing/disabled -> repairs registry
        let mut s_true = PersistedUserSettings {
            launch_with_windows: Some(true),
            ..Default::default()
        };
        let r1 = reconcile_autostart(&mut s_true, None, current_exe);
        assert_eq!(r1.apply_registry_command.as_deref(), Some(expected_cmd.as_str()));
        assert!(!r1.settings_changed);

        // Case 2: launchWithWindows = true, registry points to stale path -> updates registry
        let old_cmd = r#""C:\OldFolder\v1.5\poe2-local-pricecheck-overlay.exe" --autostart"#;
        let r2 = reconcile_autostart(&mut s_true, Some(old_cmd), current_exe);
        assert_eq!(r2.apply_registry_command.as_deref(), Some(expected_cmd.as_str()));
        assert!(!r2.settings_changed);

        // Case 3: launchWithWindows = true, registry already matches (case-insensitive) -> noop
        let r3 = reconcile_autostart(&mut s_true, Some(&expected_cmd.to_uppercase()), current_exe);
        assert_eq!(r3.apply_registry_command, None);
        assert!(!r3.settings_changed);

        // Case 4: launchWithWindows = false -> never re-enables
        let mut s_false = PersistedUserSettings {
            launch_with_windows: Some(false),
            ..Default::default()
        };
        let r4 = reconcile_autostart(&mut s_false, None, current_exe);
        assert_eq!(r4.apply_registry_command, None);
        assert!(!r4.settings_changed);

        // Case 5: legacy settings without launchWithWindows + enabled registry -> migrates true + updates path
        let mut s_legacy = PersistedUserSettings {
            launch_with_windows: None,
            ..Default::default()
        };
        let r5 = reconcile_autostart(&mut s_legacy, Some(old_cmd), current_exe);
        assert_eq!(s_legacy.launch_with_windows, Some(true));
        assert!(r5.settings_changed);
        assert_eq!(r5.apply_registry_command.as_deref(), Some(expected_cmd.as_str()));

        // Case 6: legacy settings without launchWithWindows + disabled registry -> migrates false
        let mut s_legacy_off = PersistedUserSettings {
            launch_with_windows: None,
            ..Default::default()
        };
        let r6 = reconcile_autostart(&mut s_legacy_off, None, current_exe);
        assert_eq!(s_legacy_off.launch_with_windows, Some(false));
        assert!(r6.settings_changed);
        assert_eq!(r6.apply_registry_command, None);
    }
}
