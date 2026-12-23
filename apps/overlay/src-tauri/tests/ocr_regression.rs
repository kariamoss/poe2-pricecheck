use std::fs;
use std::path::{Path, PathBuf};

use serde::Deserialize;

use poe2_overlay_lib::ocr_debug::{load_bgra_png, replay_ocr_on_bitmap};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ScreenshotExpected {
    mode: String,
    #[serde(default)]
    cursor_x: Option<i32>,
    #[serde(default)]
    cursor_y: Option<i32>,
    #[serde(default)]
    forbidden_currencies: Vec<String>,
    #[serde(default)]
    min_lines: Option<usize>,
    #[serde(default)]
    expected_well_detected: Option<bool>,
    #[serde(default)]
    expected_well_choices: Option<usize>,
    #[serde(default)]
    expected_ritual_tribute: Option<u32>,
}

fn repo_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../..")
        .canonicalize()
        .unwrap_or_else(|_| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../.."))
}

#[test]
fn screenshot_ocr_regression_suite() {
    let root = repo_root();
    let shots_dir = root.join("fixtures/regression/screenshots");
    let raw_out_dir = root.join("fixtures/regression/ocr-raw");
    let update_snapshots = matches!(
        std::env::var("UPDATE_OCR_SNAPSHOTS").ok().as_deref(),
        Some("1") | Some("true") | Some("TRUE")
    );

    if !shots_dir.exists() {
        eprintln!("[ocr_regression] No screenshots directory yet at {}", shots_dir.display());
        return;
    }

    let mut png_files: Vec<PathBuf> = fs::read_dir(&shots_dir)
        .expect("Failed reading fixtures/regression/screenshots")
        .filter_map(|e| e.ok().map(|entry| entry.path()))
        .filter(|p| p.extension().and_then(|e| e.to_str()) == Some("png"))
        .collect();
    png_files.sort();

    if png_files.is_empty() {
        eprintln!(
            "[ocr_regression] No .png screenshots in {} yet — suite ready.",
            shots_dir.display()
        );
        return;
    }

    for png_path in png_files {
        let stem = png_path
            .file_stem()
            .and_then(|s| s.to_str())
            .expect("Valid UTF-8 screenshot filename");
        let expected_path = shots_dir.join(format!("{stem}.expected.json"));
        let expected: ScreenshotExpected = if expected_path.exists() {
            let raw = fs::read_to_string(&expected_path)
                .unwrap_or_else(|e| panic!("Failed reading '{}': {e}", expected_path.display()));
            serde_json::from_str(&raw)
                .unwrap_or_else(|e| panic!("Invalid JSON in '{}': {e}", expected_path.display()))
        } else {
            panic!("Missing expected JSON for screenshot '{}'", png_path.display());
        };

        let bitmap = load_bgra_png(&png_path)
            .unwrap_or_else(|e| panic!("Failed loading PNG '{}': {e}", png_path.display()));
        let replay = replay_ocr_on_bitmap(
            &bitmap,
            &expected.mode,
            expected.cursor_x,
            expected.cursor_y,
        )
        .unwrap_or_else(|e| panic!("OCR replay failed for '{stem}': {e}"));

        if update_snapshots {
            fs::create_dir_all(&raw_out_dir).expect("Failed creating fixtures/regression/ocr-raw");
            let raw_path = raw_out_dir.join(format!("{stem}.txt"));
            fs::write(&raw_path, &replay.raw_text)
                .unwrap_or_else(|e| panic!("Failed writing snapshot '{}': {e}", raw_path.display()));
        }

        // Guard against headers mistaken for currency names
        let forbidden_defaults = ["I WANT", "I HAVE"];
        for forbidden in forbidden_defaults
            .iter()
            .map(|s| s.to_string())
            .chain(expected.forbidden_currencies.iter().cloned())
        {
            if let Some(want) = replay.parsed_json.get("want").and_then(|v| v.as_str()) {
                assert!(
                    !want.eq_ignore_ascii_case(&forbidden),
                    "[{stem}] Forbidden currency name matched in 'want': {want}"
                );
            }
            if let Some(have) = replay.parsed_json.get("have").and_then(|v| v.as_str()) {
                assert!(
                    !have.eq_ignore_ascii_case(&forbidden),
                    "[{stem}] Forbidden currency name matched in 'have': {have}"
                );
            }
        }

        if let Some(min_lines) = expected.min_lines {
            assert!(
                replay.lines.len() >= min_lines,
                "[{stem}] Expected >= {min_lines} OCR lines, got {}",
                replay.lines.len()
            );
        }

        if let Some(want_detected) = expected.expected_well_detected {
            let got = replay
                .parsed_json
                .get("detected")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            assert_eq!(got, want_detected, "[{stem}] Well of Souls detected mismatch");
        }
        if let Some(want_choices) = expected.expected_well_choices {
            let got = replay
                .parsed_json
                .get("modLines")
                .and_then(|v| v.as_array())
                .map(|a| a.len())
                .unwrap_or(0);
            assert_eq!(got, want_choices, "[{stem}] Well of Souls choices count mismatch");
        }
        if let Some(want_tribute) = expected.expected_ritual_tribute {
            let got = replay
                .parsed_json
                .get("tributeCost")
                .and_then(|v| v.as_u64())
                .map(|v| v as u32);
            assert_eq!(got, Some(want_tribute), "[{stem}] Ritual tribute mismatch");
        }
    }
}
