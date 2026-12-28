use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use tauri::{AppHandle, Manager};

static TMP_COUNTER: AtomicU64 = AtomicU64::new(0);

pub fn sanitize_cache_key(key: &str) -> String {
    let sanitized: String = key
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-') {
                c
            } else {
                '_'
            }
        })
        .collect();

    let trimmed = sanitized.trim_matches('.');
    if trimmed.is_empty() {
        "cache-entry".to_string()
    } else {
        trimmed.to_string()
    }
}

fn cache_file_path(dir: &Path, key: &str) -> PathBuf {
    dir.join(format!("{}.json", sanitize_cache_key(key)))
}

fn resolve_cache_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("Unable to resolve app_local_data_dir: {e}"))?;
    Ok(base.join("cache"))
}

pub fn read_cache_file(dir: &Path, key: &str) -> Result<Option<String>, String> {
    let path = cache_file_path(dir, key);
    match fs::read_to_string(&path) {
        Ok(content) => Ok(Some(content)),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(err) => Err(format!("Failed reading cache file '{}': {err}", path.display())),
    }
}

pub fn write_file_atomic(target_path: &Path, value: &str) -> Result<(), String> {
    let dir = target_path
        .parent()
        .ok_or_else(|| format!("Invalid target path '{}'", target_path.display()))?;
    fs::create_dir_all(dir)
        .map_err(|e| format!("Failed creating directory '{}': {e}", dir.display()))?;

    let stem = target_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("entry");
    let pid = std::process::id();
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let seq = TMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let tmp_name = format!("{stem}.{pid}.{nanos}.{seq}.tmp");
    let tmp_path = dir.join(tmp_name);

    let write_res = (|| -> std::io::Result<()> {
        let mut file = fs::File::create(&tmp_path)?;
        file.write_all(value.as_bytes())?;
        file.sync_all()?;
        Ok(())
    })();

    if let Err(err) = write_res {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!(
            "Failed writing temporary file '{}': {err}",
            tmp_path.display()
        ));
    }

    if let Err(err) = fs::rename(&tmp_path, target_path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!(
            "Failed atomically replacing file '{}': {err}",
            target_path.display()
        ));
    }

    Ok(())
}

pub fn write_cache_file_atomic(dir: &Path, key: &str, value: &str) -> Result<(), String> {
    let target_path = cache_file_path(dir, key);
    write_file_atomic(&target_path, value)
}

pub fn delete_cache_file(dir: &Path, key: &str) -> Result<(), String> {
    let path = cache_file_path(dir, key);
    match fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(err) => Err(format!("Failed deleting cache file '{}': {err}", path.display())),
    }
}

#[tauri::command]
pub fn cache_read(app: AppHandle, key: String) -> Result<Option<String>, String> {
    let dir = resolve_cache_dir(&app)?;
    read_cache_file(&dir, &key)
}

#[tauri::command]
pub fn cache_write(app: AppHandle, key: String, value: String) -> Result<(), String> {
    let dir = resolve_cache_dir(&app)?;
    write_cache_file_atomic(&dir, &key, &value)
}

pub const TRADE_DEBUG_LOG_FILE_NAME: &str = "trade-debug.log";
pub const TRADE_DEBUG_LOG_ROTATED_NAME: &str = "trade-debug.log.1";
pub const TRADE_DEBUG_LOG_MAX_BYTES: u64 = 1_048_576; // 1 MB

pub fn append_trade_debug_log_line(base_dir: &Path, line: &str) -> Result<(), String> {
    fs::create_dir_all(base_dir)
        .map_err(|e| format!("Failed creating log directory '{}': {e}", base_dir.display()))?;
    let log_path = base_dir.join(TRADE_DEBUG_LOG_FILE_NAME);
    if let Ok(meta) = fs::metadata(&log_path) {
        if meta.len() >= TRADE_DEBUG_LOG_MAX_BYTES {
            let rotated = base_dir.join(TRADE_DEBUG_LOG_ROTATED_NAME);
            let _ = fs::remove_file(&rotated);
            let _ = fs::rename(&log_path, &rotated);
        }
    }
    let mut file = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&log_path)
        .map_err(|e| format!("Failed opening '{}': {e}", log_path.display()))?;
    let trimmed = line.trim_end_matches(&['\r', '\n'][..]);
    writeln!(file, "{trimmed}")
        .map_err(|e| format!("Failed appending to '{}': {e}", log_path.display()))?;
    Ok(())
}

#[tauri::command]
pub fn trade_log_append(app: AppHandle, line: String) -> Result<(), String> {
    let base = app
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("Unable to resolve app_local_data_dir: {e}"))?;
    append_trade_debug_log_line(&base, &line)
}

#[tauri::command]
pub fn trade_log_get_path(app: AppHandle) -> Result<String, String> {
    let base = app
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("Unable to resolve app_local_data_dir: {e}"))?;
    Ok(base.join(TRADE_DEBUG_LOG_FILE_NAME).to_string_lossy().to_string())
}

#[tauri::command]
pub fn trade_log_open_dir(app: AppHandle) -> Result<String, String> {
    let base = app
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("Unable to resolve app_local_data_dir: {e}"))?;
    fs::create_dir_all(&base)
        .map_err(|e| format!("Failed creating '{}': {e}", base.display()))?;
    #[cfg(target_os = "windows")]
    {
        let _ = std::process::Command::new("explorer")
            .arg(&base)
            .spawn();
    }
    Ok(base.to_string_lossy().to_string())
}

#[tauri::command]
pub fn cache_delete(app: AppHandle, key: String) -> Result<(), String> {
    let dir = resolve_cache_dir(&app)?;
    delete_cache_file(&dir, &key)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_cache_key_blocks_path_traversal() {
        assert_eq!(sanitize_cache_key("../trade2/stats"), "_trade2_stats");
        assert_eq!(
            sanitize_cache_key("currency-rates-Dawn of the Hunt"),
            "currency-rates-Dawn_of_the_Hunt"
        );
        assert_eq!(sanitize_cache_key("..."), "cache-entry");
    }

    #[test]
    fn atomic_read_write_overwrite_delete_roundtrip() {
        let unique = format!(
            "poe2-overlay-storage-test-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        );
        let dir = std::env::temp_dir().join(unique);

        assert_eq!(read_cache_file(&dir, "stats").unwrap(), None);

        write_cache_file_atomic(&dir, "stats", r#"{"v":1}"#).unwrap();
        assert_eq!(
            read_cache_file(&dir, "stats").unwrap().as_deref(),
            Some(r#"{"v":1}"#)
        );

        write_cache_file_atomic(&dir, "stats", r#"{"v":2}"#).unwrap();
        assert_eq!(
            read_cache_file(&dir, "stats").unwrap().as_deref(),
            Some(r#"{"v":2}"#)
        );

        delete_cache_file(&dir, "stats").unwrap();
        assert_eq!(read_cache_file(&dir, "stats").unwrap(), None);
        // Idempotent delete
        delete_cache_file(&dir, "stats").unwrap();

        let _ = fs::remove_dir_all(&dir);
    }
}
