use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use serde_json::{json, Map, Value};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::storage;

pub const STASH_CACHE_FILE_NAME: &str = "stash-cache.json";
pub const STASH_HISTORY_FILE_NAME: &str = "stash-history.json";
pub const STASH_CACHE_MAX_AGE_MS: u64 = 7 * 24 * 60 * 60 * 1000;
pub const STASH_HISTORY_MAX_ENTRIES: usize = 90;
pub const STASH_HISTORY_DEDUP_WINDOW_MS: u64 = 15 * 60 * 1000;

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn default_cache_value() -> Value {
    json!({
        "version": 1,
        "priceCache": {},
        "lastSnapshot": Value::Null,
        "groupSnapshots": {},
        "discoveredTabs": [],
        "savedAt": 0
    })
}

fn default_progress_value() -> Value {
    json!({
        "status": "idle",
        "pricedCount": 0,
        "totalCount": 0,
        "nextRequestInMs": 0
    })
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StashStateSnapshot {
    pub snapshot: Value,
    pub group_snapshots: Value,
    pub price_cache: Value,
    pub progress: Value,
    pub discovered_tabs: Value,
    pub previous_history: Value,
    pub history_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct StashScanRequestedEvent {
    force_refresh: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct StashPriceUnpricedRequestedEvent {
    tab_name: Option<String>,
}

pub struct StashRuntimeState {
    inner: Mutex<StashRuntimeInner>,
}

struct StashRuntimeInner {
    loaded: bool,
    cache: Value,
    history: Vec<Value>,
    progress: Value,
    cancel_requested: bool,
}

impl Default for StashRuntimeState {
    fn default() -> Self {
        Self {
            inner: Mutex::new(StashRuntimeInner {
                loaded: false,
                cache: default_cache_value(),
                history: Vec::new(),
                progress: default_progress_value(),
                cancel_requested: false,
            }),
        }
    }
}

pub fn stash_cache_path(base_dir: &Path) -> PathBuf {
    base_dir.join(STASH_CACHE_FILE_NAME)
}

pub fn stash_history_path(base_dir: &Path) -> PathBuf {
    base_dir.join(STASH_HISTORY_FILE_NAME)
}

/// Purge `priceCache` entries older than `max_age_ms` (default 7 days).
pub fn purge_old_price_cache_entries(cache: &mut Value, now: u64, max_age_ms: u64) -> usize {
    let Some(obj) = cache.as_object_mut() else {
        return 0;
    };
    let Some(price_map) = obj.get_mut("priceCache").and_then(|v| v.as_object_mut()) else {
        return 0;
    };
    let before = price_map.len();
    price_map.retain(|_, entry| {
        let Some(priced_at) = entry.get("pricedAt").and_then(|v| v.as_u64()) else {
            return false;
        };
        now.saturating_sub(priced_at) <= max_age_ms
    });
    before.saturating_sub(price_map.len())
}

pub fn normalize_cache_value(raw: Value, now: u64) -> Value {
    let mut base = default_cache_value();
    if let (Some(target), Value::Object(src)) = (base.as_object_mut(), raw) {
        if let Some(pc) = src.get("priceCache").filter(|v| v.is_object()) {
            target.insert("priceCache".to_string(), pc.clone());
        }
        if let Some(snap) = src.get("lastSnapshot") {
            target.insert("lastSnapshot".to_string(), snap.clone());
        }
        if let Some(gs) = src.get("groupSnapshots").filter(|v| v.is_object()) {
            target.insert("groupSnapshots".to_string(), gs.clone());
        }
        if let Some(tabs) = src.get("discoveredTabs").filter(|v| v.is_array()) {
            target.insert("discoveredTabs".to_string(), tabs.clone());
        }
        if let Some(saved_at) = src.get("savedAt").and_then(|v| v.as_u64()) {
            target.insert("savedAt".to_string(), json!(saved_at));
        } else {
            target.insert("savedAt".to_string(), json!(now));
        }
        target.insert("version".to_string(), json!(1));
    }
    let _ = purge_old_price_cache_entries(&mut base, now, STASH_CACHE_MAX_AGE_MS);
    base
}

pub fn load_stash_cache_from_disk(base_dir: &Path, now: u64) -> Value {
    let path = stash_cache_path(base_dir);
    let raw = match fs::read_to_string(&path) {
        Ok(content) => content,
        Err(_) => return default_cache_value(),
    };
    let parsed: Value = match serde_json::from_str(&raw) {
        Ok(v) => v,
        Err(_) => return default_cache_value(),
    };
    normalize_cache_value(parsed, now)
}

pub fn save_stash_cache_atomic(base_dir: &Path, cache: &Value, now: u64) -> Result<Value, String> {
    let mut normalized = normalize_cache_value(cache.clone(), now);
    if let Some(obj) = normalized.as_object_mut() {
        obj.insert("savedAt".to_string(), json!(now));
    }
    let serialized = serde_json::to_string(&normalized)
        .map_err(|e| format!("Failed serializing stash-cache.json: {e}"))?;
    let path = stash_cache_path(base_dir);
    storage::write_file_atomic(&path, &serialized)?;
    Ok(normalized)
}

pub fn load_stash_history_from_disk(base_dir: &Path) -> Vec<Value> {
    let path = stash_history_path(base_dir);
    let raw = match fs::read_to_string(&path) {
        Ok(content) => content,
        Err(_) => return Vec::new(),
    };
    let parsed: Value = match serde_json::from_str(&raw) {
        Ok(v) => v,
        Err(_) => return Vec::new(),
    };
    let entries = if let Some(arr) = parsed.as_array() {
        arr.clone()
    } else if let Some(arr) = parsed.get("entries").and_then(|v| v.as_array()) {
        arr.clone()
    } else {
        Vec::new()
    };
    entries
        .into_iter()
        .filter(|e| e.is_object() && e.get("timestamp").and_then(|v| v.as_u64()).is_some())
        .collect()
}

pub fn append_stash_history_entry(history: &mut Vec<Value>, entry: Value) {
    let Some(entry_ts) = entry.get("timestamp").and_then(|v| v.as_u64()) else {
        return;
    };
    let entry_league = entry
        .get("league")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    if let Some(last) = history.last() {
        let last_ts = last.get("timestamp").and_then(|v| v.as_u64()).unwrap_or(0);
        let last_league = last.get("league").and_then(|v| v.as_str()).unwrap_or("");
        if last_league == entry_league && entry_ts.abs_diff(last_ts) < STASH_HISTORY_DEDUP_WINDOW_MS {
            let len = history.len();
            history[len - 1] = entry;
            return;
        }
    }

    history.push(entry);
    if history.len() > STASH_HISTORY_MAX_ENTRIES {
        let drop_count = history.len() - STASH_HISTORY_MAX_ENTRIES;
        history.drain(0..drop_count);
    }
}

pub fn save_stash_history_atomic(base_dir: &Path, history: &[Value]) -> Result<(), String> {
    let payload = json!({
        "version": 1,
        "entries": history
    });
    let serialized = serde_json::to_string(&payload)
        .map_err(|e| format!("Failed serializing stash-history.json: {e}"))?;
    let path = stash_history_path(base_dir);
    storage::write_file_atomic(&path, &serialized)
}

fn previous_history_value(history: &[Value], active_league: Option<&str>) -> Value {
    let matching: Vec<&Value> = match active_league {
        Some(league) if !league.is_empty() => history
            .iter()
            .filter(|e| e.get("league").and_then(|v| v.as_str()) == Some(league))
            .collect(),
        _ => history.iter().collect(),
    };
    if matching.len() >= 2 {
        matching[matching.len() - 2].clone()
    } else if let Some(last) = matching.last() {
        (*last).clone()
    } else {
        Value::Null
    }
}

fn resolve_data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_local_data_dir()
        .map_err(|e| format!("Unable to resolve app_local_data_dir: {e}"))
}

fn ensure_loaded(app: &AppHandle, inner: &mut StashRuntimeInner) {
    if inner.loaded {
        return;
    }
    inner.loaded = true;
    if let Ok(dir) = resolve_data_dir(app) {
        inner.cache = load_stash_cache_from_disk(&dir, now_ms());
        inner.history = load_stash_history_from_disk(&dir);
    }
    // Restore summary fields into idle progress so UI immediately reflects last scan
    let last_scanned_at = inner
        .cache
        .get("lastSnapshot")
        .and_then(|s| s.get("scannedAt"))
        .and_then(|v| v.as_u64());
    if last_scanned_at.is_some() {
        if let Some(prog) = inner.progress.as_object_mut() {
            if let Some(snap) = inner.cache.get("lastSnapshot").and_then(|s| s.as_object()) {
                if let Some(ts) = snap.get("scannedAt") {
                    prog.insert("lastScannedAt".to_string(), ts.clone());
                }
                if let Some(tab) = snap.get("tabName") {
                    prog.insert("tabName".to_string(), tab.clone());
                }
                if let Some(acct) = snap.get("accountName") {
                    prog.insert("accountName".to_string(), acct.clone());
                }
                if let Some(items) = snap.get("items").and_then(|v| v.as_array()) {
                    prog.insert("foundCount".to_string(), json!(items.len()));
                    prog.insert("totalCount".to_string(), json!(items.len()));
                }
                if let Some(priced) = snap.get("pricedCount") {
                    prog.insert("pricedCount".to_string(), priced.clone());
                }
                if let Some(unpriced) = snap.get("unpricedCount") {
                    prog.insert("unpricedCount".to_string(), unpriced.clone());
                }
                if let Some(ex) = snap.get("totalValueExalted") {
                    prog.insert("totalValueExalted".to_string(), ex.clone());
                }
                if let Some(div) = snap.get("totalValueDivine") {
                    prog.insert("totalValueDivine".to_string(), div.clone());
                }
                if let Some(trunc) = snap.get("truncated") {
                    prog.insert("truncated".to_string(), trunc.clone());
                }
                if let Some(rep) = snap.get("totalReported") {
                    prog.insert("totalReported".to_string(), rep.clone());
                }
            }
            if let Some(tabs) = inner.cache.get("discoveredTabs") {
                prog.insert("discoveredTabs".to_string(), tabs.clone());
            }
        }
    }
}

fn build_snapshot(inner: &StashRuntimeInner) -> StashStateSnapshot {
    let snapshot = inner
        .cache
        .get("lastSnapshot")
        .cloned()
        .unwrap_or(Value::Null);
    let group_snapshots = inner
        .cache
        .get("groupSnapshots")
        .cloned()
        .unwrap_or_else(|| Value::Object(Map::new()));
    let price_cache = inner
        .cache
        .get("priceCache")
        .cloned()
        .unwrap_or_else(|| Value::Object(Map::new()));
    let discovered_tabs = inner
        .cache
        .get("discoveredTabs")
        .cloned()
        .unwrap_or_else(|| Value::Array(Vec::new()));
    let active_league = snapshot.get("league").and_then(|v| v.as_str());
    let previous_history = previous_history_value(&inner.history, active_league);
    StashStateSnapshot {
        snapshot,
        group_snapshots,
        price_cache,
        progress: inner.progress.clone(),
        discovered_tabs,
        previous_history,
        history_count: inner.history.len(),
    }
}

#[tauri::command]
pub fn stash_get_state(
    app: AppHandle,
    state: State<'_, StashRuntimeState>,
) -> Result<StashStateSnapshot, String> {
    let mut inner = state
        .inner
        .lock()
        .map_err(|_| "StashRuntimeState lock poisoned".to_string())?;
    ensure_loaded(&app, &mut inner);
    Ok(build_snapshot(&inner))
}

#[tauri::command]
pub fn stash_start_scan(
    app: AppHandle,
    state: State<'_, StashRuntimeState>,
    force_refresh: Option<bool>,
) -> Result<StashStateSnapshot, String> {
    let force = force_refresh.unwrap_or(false);
    let (progress, snapshot) = {
        let mut inner = state
            .inner
            .lock()
            .map_err(|_| "StashRuntimeState lock poisoned".to_string())?;
        ensure_loaded(&app, &mut inner);
        inner.cancel_requested = false;
        let discovered = inner
            .cache
            .get("discoveredTabs")
            .cloned()
            .unwrap_or_else(|| json!([]));
        inner.progress = json!({
            "status": "fetching-tab",
            "pricedCount": 0,
            "totalCount": 0,
            "nextRequestInMs": 0,
            "discoveredTabs": discovered
        });
        (inner.progress.clone(), build_snapshot(&inner))
    };

    let _ = app.emit("stash-scan-progress", progress);
    let _ = app.emit(
        "stash-scan-requested",
        StashScanRequestedEvent {
            force_refresh: force,
        },
    );
    Ok(snapshot)
}

#[tauri::command]
pub fn stash_price_unpriced(
    app: AppHandle,
    state: State<'_, StashRuntimeState>,
    tab_name: Option<String>,
) -> Result<StashStateSnapshot, String> {
    let clean_tab = tab_name
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let snapshot = {
        let mut inner = state
            .inner
            .lock()
            .map_err(|_| "StashRuntimeState lock poisoned".to_string())?;
        ensure_loaded(&app, &mut inner);
        inner.cancel_requested = false;
        build_snapshot(&inner)
    };
    let _ = app.emit(
        "stash-price-unpriced-requested",
        StashPriceUnpricedRequestedEvent {
            tab_name: clean_tab,
        },
    );
    Ok(snapshot)
}

#[tauri::command]
pub fn stash_cancel_scan(
    app: AppHandle,
    state: State<'_, StashRuntimeState>,
) -> Result<StashStateSnapshot, String> {
    let (progress, snapshot) = {
        let mut inner = state
            .inner
            .lock()
            .map_err(|_| "StashRuntimeState lock poisoned".to_string())?;
        ensure_loaded(&app, &mut inner);
        inner.cancel_requested = true;
        if let Some(obj) = inner.progress.as_object_mut() {
            let status = obj.get("status").and_then(|v| v.as_str()).unwrap_or("idle");
            if matches!(status, "fetching-tab" | "pricing" | "paused") {
                obj.insert("status".to_string(), json!("idle"));
                obj.insert("nextRequestInMs".to_string(), json!(0));
            }
        }
        (inner.progress.clone(), build_snapshot(&inner))
    };

    let _ = app.emit("stash-scan-cancel-requested", ());
    let _ = app.emit("stash-scan-progress", progress);
    Ok(snapshot)
}

#[tauri::command]
pub fn stash_update_progress(
    app: AppHandle,
    state: State<'_, StashRuntimeState>,
    progress: Value,
) -> Result<(), String> {
    {
        let mut inner = state
            .inner
            .lock()
            .map_err(|_| "StashRuntimeState lock poisoned".to_string())?;
        ensure_loaded(&app, &mut inner);
        inner.progress = progress.clone();
    }
    let _ = app.emit("stash-scan-progress", progress);
    Ok(())
}

#[tauri::command]
pub fn stash_save_cache(
    app: AppHandle,
    state: State<'_, StashRuntimeState>,
    cache: Value,
) -> Result<u64, String> {
    let base_dir = resolve_data_dir(&app)?;
    let now = now_ms();
    let saved = save_stash_cache_atomic(&base_dir, &cache, now)?;
    let mut inner = state
        .inner
        .lock()
        .map_err(|_| "StashRuntimeState lock poisoned".to_string())?;
    inner.loaded = true;
    inner.cache = saved;
    Ok(now)
}

#[tauri::command]
pub fn stash_append_history(
    app: AppHandle,
    state: State<'_, StashRuntimeState>,
    entry: Value,
) -> Result<Value, String> {
    let base_dir = resolve_data_dir(&app)?;
    let mut inner = state
        .inner
        .lock()
        .map_err(|_| "StashRuntimeState lock poisoned".to_string())?;
    ensure_loaded(&app, &mut inner);
    append_stash_history_entry(&mut inner.history, entry.clone());
    save_stash_history_atomic(&base_dir, &inner.history)?;
    let league = entry.get("league").and_then(|v| v.as_str());
    Ok(previous_history_value(&inner.history, league))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_temp_dir(label: &str) -> PathBuf {
        let unique = format!(
            "poe2-stash-test-{label}-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        );
        std::env::temp_dir().join(unique)
    }

    #[test]
    fn saves_atomically_and_purges_entries_older_than_7_days() {
        let dir = make_temp_dir("purge");
        let now = 1_700_000_000_000u64;
        let fresh_ts = now - 60_000;
        let stale_ts = now - (STASH_CACHE_MAX_AGE_MS + 10_000);

        let cache = json!({
            "version": 1,
            "priceCache": {
                "fresh-id": { "itemId": "fresh-id", "pricedAt": fresh_ts, "staleAfterMs": 86400000, "source": "snapshot", "displayPrice": "5 ex", "confidence": 95 },
                "stale-id": { "itemId": "stale-id", "pricedAt": stale_ts, "staleAfterMs": 86400000, "source": "trade2", "displayPrice": "12 ex", "confidence": 70 }
            },
            "lastSnapshot": Value::Null,
            "discoveredTabs": ["Dump", "Currency"],
            "savedAt": now
        });

        let saved = save_stash_cache_atomic(&dir, &cache, now).unwrap();
        let saved_map = saved.get("priceCache").and_then(|v| v.as_object()).unwrap();
        assert!(saved_map.contains_key("fresh-id"));
        assert!(!saved_map.contains_key("stale-id"));

        let reloaded = load_stash_cache_from_disk(&dir, now);
        let reloaded_map = reloaded.get("priceCache").and_then(|v| v.as_object()).unwrap();
        assert_eq!(reloaded_map.len(), 1);
        assert!(reloaded_map.contains_key("fresh-id"));
        assert_eq!(
            reloaded.get("discoveredTabs").and_then(|v| v.as_array()).map(|a| a.len()),
            Some(2)
        );

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn stash_history_deduplicates_within_15m_and_caps_at_90() {
        let dir = make_temp_dir("history");
        let mut history = Vec::new();
        let base_ts = 1_700_000_000_000u64;

        append_stash_history_entry(
            &mut history,
            json!({ "timestamp": base_ts, "league": "Standard", "totalExalted": 100.0, "totalDivine": 0.66, "byTab": { "Monney": 100.0 } }),
        );
        // Within 15 min -> replaces last
        append_stash_history_entry(
            &mut history,
            json!({ "timestamp": base_ts + 5 * 60_000, "league": "Standard", "totalExalted": 120.0, "totalDivine": 0.8, "byTab": { "Monney": 120.0 } }),
        );
        assert_eq!(history.len(), 1);
        assert_eq!(history[0].get("totalExalted").and_then(|v| v.as_f64()), Some(120.0));

        // Add 95 entries spaced 30 min apart -> capped at 90
        for i in 1..=95u64 {
            append_stash_history_entry(
                &mut history,
                json!({
                    "timestamp": base_ts + i * 30 * 60_000,
                    "league": "Standard",
                    "totalExalted": i as f64,
                    "totalDivine": 0.1,
                    "byTab": {}
                }),
            );
        }
        assert_eq!(history.len(), STASH_HISTORY_MAX_ENTRIES);

        save_stash_history_atomic(&dir, &history).unwrap();
        let reloaded = load_stash_history_from_disk(&dir);
        assert_eq!(reloaded.len(), STASH_HISTORY_MAX_ENTRIES);

        let _ = fs::remove_dir_all(&dir);
    }
}
