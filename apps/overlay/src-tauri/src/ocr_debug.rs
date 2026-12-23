use std::fs::{self, File};
use std::io::BufWriter;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use serde_json::{json, Value};

use crate::ritual;
use crate::well_of_souls::{self, CapturedBitmap, OcrLineRect};
use crate::win32::WindowRect;

/// Crop region tracked during live capture or offline replay for annotated debug output.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DebugCropZone {
    pub name: String,
    pub rect: WindowRect,
    #[serde(skip)]
    pub color_rgb: [u8; 3],
    #[serde(skip)]
    pub bitmap: CapturedBitmap,
}

/// Complete replay result produced by the unified WinRT OCR pipeline on any BGRA image.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrReplayResult {
    pub mode: String,
    pub window_width: i32,
    pub window_height: i32,
    pub cursor_x: i32,
    pub cursor_y: i32,
    pub crops: Vec<DebugCropZone>,
    pub lines: Vec<OcrLineRect>,
    pub raw_text: String,
    pub parsed_json: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub debug_note: Option<String>,
}

/// Returns true when OCR debug dumps should be written (`POE2_OCR_DEBUG=1` or Settings toggle).
pub fn is_ocr_debug_enabled(setting_enabled: bool) -> bool {
    if setting_enabled {
        return true;
    }
    matches!(
        std::env::var("POE2_OCR_DEBUG").ok().as_deref(),
        Some("1") | Some("true") | Some("TRUE") | Some("yes")
    )
}

/// Sanitizes a debug folder suffix into safe ASCII characters.
fn sanitize_mode_slug(mode: &str) -> String {
    let cleaned: String = mode
        .trim()
        .to_ascii_lowercase()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '-'
            }
        })
        .collect();
    if cleaned.is_empty() {
        "ocr".to_string()
    } else {
        cleaned
    }
}

/// Generates a monotonic-friendly timestamp directory name under `ocr-debug/<ts>_<mode>`.
pub fn make_debug_dump_dir(base_dir: &Path, mode: &str) -> PathBuf {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.subsec_millis())
        .unwrap_or(0);
    let slug = sanitize_mode_slug(mode);
    base_dir.join(format!("{secs}_{millis:03}_{slug}"))
}

/// Writes an in-memory BGRA bitmap to disk as a standard RGBA PNG file.
pub fn save_bgra_png(path: &Path, bitmap: &CapturedBitmap) -> Result<(), String> {
    if bitmap.width <= 0 || bitmap.height <= 0 {
        return Err("Cannot save empty bitmap as PNG".to_string());
    }
    let w = bitmap.width as usize;
    let h = bitmap.height as usize;
    if bitmap.bgra.len() < w * h * 4 {
        return Err("BGRA buffer is smaller than width * height * 4".to_string());
    }
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed creating '{}': {e}", parent.display()))?;
    }

    let file =
        File::create(path).map_err(|e| format!("Failed creating PNG '{}': {e}", path.display()))?;
    let writer = BufWriter::new(file);
    let mut encoder = png::Encoder::new(writer, bitmap.width as u32, bitmap.height as u32);
    encoder.set_color(png::ColorType::Rgba);
    encoder.set_depth(png::BitDepth::Eight);
    let mut png_writer = encoder
        .write_header()
        .map_err(|e| format!("Failed writing PNG header '{}': {e}", path.display()))?;

    let mut rgba = vec![0u8; w * h * 4];
    for i in 0..(w * h) {
        let off = i * 4;
        rgba[off] = bitmap.bgra[off + 2]; // R
        rgba[off + 1] = bitmap.bgra[off + 1]; // G
        rgba[off + 2] = bitmap.bgra[off]; // B
        rgba[off + 3] = 255; // Opaque A
    }

    png_writer
        .write_image_data(&rgba)
        .map_err(|e| format!("Failed writing PNG pixels '{}': {e}", path.display()))?;
    Ok(())
}

/// Decodes a PNG file from disk into an opaque top-down BGRA `CapturedBitmap`.
pub fn load_bgra_png(path: &Path) -> Result<CapturedBitmap, String> {
    let file =
        File::open(path).map_err(|e| format!("Failed opening PNG '{}': {e}", path.display()))?;
    let mut decoder = png::Decoder::new(std::io::BufReader::new(file));
    decoder.set_transformations(png::Transformations::normalize_to_color8());
    let mut reader = decoder
        .read_info()
        .map_err(|e| format!("Failed decoding PNG header '{}': {e}", path.display()))?;

    let buf_len = reader
        .output_buffer_size()
        .ok_or_else(|| format!("PNG '{}' output buffer size overflow", path.display()))?;
    let mut buf = vec![0u8; buf_len];
    let info = reader
        .next_frame(&mut buf)
        .map_err(|e| format!("Failed decoding PNG pixels '{}': {e}", path.display()))?;
    let bytes = &buf[..info.buffer_size()];
    let w = info.width as usize;
    let h = info.height as usize;
    let pixels = w * h;
    let mut bgra = vec![255u8; pixels * 4];

    match info.color_type {
        png::ColorType::Rgba => {
            for i in 0..pixels {
                let s = i * 4;
                bgra[s] = bytes[s + 2]; // B
                bgra[s + 1] = bytes[s + 1]; // G
                bgra[s + 2] = bytes[s]; // R
                bgra[s + 3] = 255;
            }
        }
        png::ColorType::Rgb => {
            for i in 0..pixels {
                let s = i * 3;
                let d = i * 4;
                bgra[d] = bytes[s + 2]; // B
                bgra[d + 1] = bytes[s + 1]; // G
                bgra[d + 2] = bytes[s]; // R
                bgra[d + 3] = 255;
            }
        }
        png::ColorType::GrayscaleAlpha => {
            for i in 0..pixels {
                let g = bytes[i * 2];
                let d = i * 4;
                bgra[d] = g;
                bgra[d + 1] = g;
                bgra[d + 2] = g;
                bgra[d + 3] = 255;
            }
        }
        png::ColorType::Grayscale => {
            for i in 0..pixels {
                let g = bytes[i];
                let d = i * 4;
                bgra[d] = g;
                bgra[d + 1] = g;
                bgra[d + 2] = g;
                bgra[d + 3] = 255;
            }
        }
        other => {
            return Err(format!("Unsupported PNG color type: {other:?}"));
        }
    }

    Ok(CapturedBitmap {
        width: info.width as i32,
        height: info.height as i32,
        bgra,
    })
}

/// Draws a solid rectangular outline onto a BGRA bitmap (clamped to bounds).
pub fn draw_rect_outline(
    bitmap: &mut CapturedBitmap,
    rect: WindowRect,
    color_rgb: [u8; 3],
    thickness: i32,
) {
    let w = bitmap.width;
    let h = bitmap.height;
    if w <= 0 || h <= 0 || bitmap.bgra.len() < (w as usize) * (h as usize) * 4 {
        return;
    }
    let t = thickness.max(1);
    let x1 = rect.left.clamp(0, w - 1);
    let y1 = rect.top.clamp(0, h - 1);
    let x2 = (rect.right - 1).clamp(0, w - 1);
    let y2 = (rect.bottom - 1).clamp(0, h - 1);
    if x2 < x1 || y2 < y1 {
        return;
    }

    let set_px = |bmp: &mut CapturedBitmap, px: i32, py: i32| {
        if px >= 0 && px < w && py >= 0 && py < h {
            let idx = ((py as usize) * (w as usize) + (px as usize)) * 4;
            bmp.bgra[idx] = color_rgb[2]; // B
            bmp.bgra[idx + 1] = color_rgb[1]; // G
            bmp.bgra[idx + 2] = color_rgb[0]; // R
            bmp.bgra[idx + 3] = 255;
        }
    };

    for d in 0..t {
        let top_y = y1 + d;
        let bot_y = y2 - d;
        for x in x1..=x2 {
            set_px(bitmap, x, top_y);
            set_px(bitmap, x, bot_y);
        }
        let left_x = x1 + d;
        let right_x = x2 - d;
        for y in y1..=y2 {
            set_px(bitmap, left_x, y);
            set_px(bitmap, right_x, y);
        }
    }
}

/// Renders a copy of `base` with all crop rectangles drawn in their zone colors.
pub fn render_annotated_bitmap(base: &CapturedBitmap, crops: &[DebugCropZone]) -> CapturedBitmap {
    let mut out = base.clone();
    for crop in crops {
        draw_rect_outline(&mut out, crop.rect, crop.color_rgb, 3);
    }
    out
}

/// Captures a PoE2 window rectangle into a BGRA buffer, converting client/virtual screen
/// coordinates explicitly so negative coordinates on secondary monitors are handled cleanly.
pub fn capture_poe2_rect_bgra(rect: WindowRect) -> Result<CapturedBitmap, String> {
    well_of_souls::capture_screen_rect_bgra(rect)
}

/// Dumps a complete OCR debug artifact directory:
/// `window.png`, `crops/<zone>.png`, `annotated.png`, `ocr-raw.txt`, and `parsed.json`.
pub fn dump_ocr_debug_bundle(
    base_dir: &Path,
    mode: &str,
    window_bitmap: &CapturedBitmap,
    crops: &[DebugCropZone],
    raw_text: &str,
    parsed_json: &Value,
) -> Result<PathBuf, String> {
    let dir = make_debug_dump_dir(base_dir, mode);
    let crops_dir = dir.join("crops");
    fs::create_dir_all(&crops_dir)
        .map_err(|e| format!("Failed creating OCR debug dir '{}': {e}", dir.display()))?;

    save_bgra_png(&dir.join("window.png"), window_bitmap)?;

    for crop in crops {
        let slug = sanitize_mode_slug(&crop.name);
        save_bgra_png(&crops_dir.join(format!("{slug}.png")), &crop.bitmap)?;
    }

    let annotated = render_annotated_bitmap(window_bitmap, crops);
    save_bgra_png(&dir.join("annotated.png"), &annotated)?;

    fs::write(dir.join("ocr-raw.txt"), raw_text)
        .map_err(|e| format!("Failed writing ocr-raw.txt: {e}"))?;

    let json_text = serde_json::to_string_pretty(parsed_json)
        .map_err(|e| format!("Failed serializing parsed.json: {e}"))?;
    fs::write(dir.join("parsed.json"), json_text)
        .map_err(|e| format!("Failed writing parsed.json: {e}"))?;

    Ok(dir)
}

/// Formats OCR line rectangles into a stable, grep-friendly text dump suitable for
/// `ocr-raw.txt` and cross-platform `fixtures/regression/ocr-raw/` snapshots.
pub fn format_ocr_lines_raw(lines: &[OcrLineRect]) -> String {
    lines
        .iter()
        .map(|l| {
            format!(
                "[{:.0},{:.0} {:.0}x{:.0}] {}",
                l.x, l.y, l.width, l.height, l.text
            )
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// Replays the exact production crop + WinRT OCR + extraction pipeline on any in-memory BGRA image.
/// `cursor_x` / `cursor_y` default to a realistic zone anchor when omitted.
pub fn replay_ocr_on_bitmap(
    window_bitmap: &CapturedBitmap,
    mode: &str,
    cursor_x: Option<i32>,
    cursor_y: Option<i32>,
) -> Result<OcrReplayResult, String> {
    let win_w = window_bitmap.width;
    let win_h = window_bitmap.height;
    let game_rect = WindowRect {
        left: 0,
        top: 0,
        right: win_w,
        bottom: win_h,
    };

    match mode {
        "live-offers" => {
            let cx = cursor_x.unwrap_or((win_w as f64 * 0.25).round() as i32);
            let cy = cursor_y.unwrap_or((win_h as f64 * 0.25).round() as i32);
            let crop_rect = well_of_souls::compute_orderbook_ocr_crop(game_rect, cx, cy)
                .unwrap_or(game_rect);
            let crop_bmp = well_of_souls::crop_bgra_bitmap(
                window_bitmap,
                crop_rect.left,
                crop_rect.top,
                crop_rect.width(),
                crop_rect.height(),
            )
            .ok_or_else(|| "Orderbook crop rectangle is empty".to_string())?;

            let (lines, debug_note) =
                well_of_souls::ocr_orderbook_two_pass(&crop_bmp, win_w, win_h)?;
            let raw_text = format_ocr_lines_raw(&lines);
            let parsed_json = json!({
                "mode": "live-offers",
                "cursor": { "x": cx, "y": cy },
                "crop": crop_rect,
                "segmentCount": lines.len(),
                "debugNote": debug_note,
                "lines": lines,
            });
            let crops = vec![DebugCropZone {
                name: "orderbook".to_string(),
                rect: crop_rect,
                color_rgb: [230, 185, 75],
                bitmap: crop_bmp,
            }];

            Ok(OcrReplayResult {
                mode: "live-offers".to_string(),
                window_width: win_w,
                window_height: win_h,
                cursor_x: cx,
                cursor_y: cy,
                crops,
                lines,
                raw_text,
                parsed_json,
                debug_note,
            })
        }
        "well-of-souls" => {
            let cx = cursor_x.unwrap_or((win_w as f64 * 0.35).round() as i32);
            let cy = cursor_y.unwrap_or((win_h as f64 * 0.32).round() as i32);
            let hud = well_of_souls::compute_hud_viewport_for_cursor(game_rect, cx, cy);
            let well_panel_rect = well_of_souls::compute_well_panel_rect(hud);
            let well_ocr_rect = well_of_souls::compute_well_ocr_crop_rect(hud);
            let crop_bmp = well_of_souls::crop_bgra_bitmap(
                window_bitmap,
                well_ocr_rect.left,
                well_ocr_rect.top,
                well_ocr_rect.width(),
                well_ocr_rect.height(),
            )
            .ok_or_else(|| "Well of Souls crop rectangle is empty".to_string())?;

            let lines = well_of_souls::ocr_bgra_bitmap_lines(&crop_bmp)?;
            let scan = well_of_souls::extract_well_of_souls_from_ocr_rects(
                &lines,
                crop_bmp.width as f64,
                crop_bmp.height as f64,
                well_panel_rect,
                hud,
            );
            let raw_text = format_ocr_lines_raw(&lines);
            let parsed_json = serde_json::to_value(&scan)
                .map_err(|e| format!("Failed serializing WellOfSouls result: {e}"))?;
            let crops = vec![
                DebugCropZone {
                    name: "well-ocr".to_string(),
                    rect: well_ocr_rect,
                    color_rgb: [105, 200, 120],
                    bitmap: crop_bmp,
                },
            ];

            Ok(OcrReplayResult {
                mode: "well-of-souls".to_string(),
                window_width: win_w,
                window_height: win_h,
                cursor_x: cx,
                cursor_y: cy,
                crops,
                lines,
                raw_text,
                parsed_json,
                debug_note: scan.reason,
            })
        }
        "ritual" => {
            let cx = cursor_x.unwrap_or((win_w as f64 * 0.30).round() as i32);
            let cy = cursor_y.unwrap_or((win_h as f64 * 0.45).round() as i32);
            let hud = ritual::compute_hud_viewport_for_ritual(game_rect, cx, cy);
            let panel_rect = ritual::compute_ritual_panel_rect(hud);
            let tooltip_rect = ritual::compute_ritual_tooltip_rect(hud, game_rect, cx, cy);

            let panel_bmp = well_of_souls::crop_bgra_bitmap(
                window_bitmap,
                panel_rect.left,
                panel_rect.top,
                panel_rect.width(),
                panel_rect.height(),
            )
            .ok_or_else(|| "Ritual panel crop rectangle is empty".to_string())?;
            let tooltip_bmp = well_of_souls::crop_bgra_bitmap(
                window_bitmap,
                tooltip_rect.left,
                tooltip_rect.top,
                tooltip_rect.width(),
                tooltip_rect.height(),
            )
            .ok_or_else(|| "Ritual tooltip crop rectangle is empty".to_string())?;

            let panel_lines = well_of_souls::ocr_bgra_bitmap(&panel_bmp)?;
            let tooltip_lines = well_of_souls::ocr_bgra_bitmap(&tooltip_bmp)?;
            let scan = ritual::extract_ritual_from_ocr_lines(
                &panel_lines,
                &tooltip_lines,
                panel_rect,
                tooltip_rect,
                cx,
                cy,
            );
            let mut combined_raw = Vec::new();
            combined_raw.push("# panel".to_string());
            for l in &panel_lines {
                combined_raw.push(l.text.clone());
            }
            combined_raw.push("# tooltip".to_string());
            for l in &tooltip_lines {
                combined_raw.push(l.text.clone());
            }
            let raw_text = combined_raw.join("\n");
            let parsed_json = serde_json::to_value(&scan)
                .map_err(|e| format!("Failed serializing Ritual result: {e}"))?;

            let crops = vec![
                DebugCropZone {
                    name: "ritual-panel".to_string(),
                    rect: panel_rect,
                    color_rgb: [220, 95, 95],
                    bitmap: panel_bmp,
                },
                DebugCropZone {
                    name: "ritual-tooltip".to_string(),
                    rect: tooltip_rect,
                    color_rgb: [95, 165, 240],
                    bitmap: tooltip_bmp,
                },
            ];

            Ok(OcrReplayResult {
                mode: "ritual".to_string(),
                window_width: win_w,
                window_height: win_h,
                cursor_x: cx,
                cursor_y: cy,
                crops,
                lines: Vec::new(),
                raw_text,
                parsed_json,
                debug_note: None,
            })
        }
        other => Err(format!(
            "Unsupported OCR debug mode '{other}'. Expected: live-offers | well-of-souls | ritual"
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn png_roundtrip_and_annotated_outline_work() {
        let mut bmp = CapturedBitmap {
            width: 32,
            height: 24,
            bgra: vec![40u8; 32 * 24 * 4],
        };
        for chunk in bmp.bgra.chunks_exact_mut(4) {
            chunk[3] = 255;
        }
        let crop_rect = WindowRect {
            left: 4,
            top: 4,
            right: 20,
            bottom: 18,
        };
        let crop = DebugCropZone {
            name: "test-zone".to_string(),
            rect: crop_rect,
            color_rgb: [255, 128, 0],
            bitmap: well_of_souls::crop_bgra_bitmap(&bmp, 4, 4, 16, 14).unwrap(),
        };
        let annotated = render_annotated_bitmap(&bmp, &[crop.clone()]);
        // Top-left outline pixel must match RGB (255, 128, 0) stored as BGRA (0, 128, 255, 255)
        let idx = ((4 * 32) + 4) * 4;
        assert_eq!(annotated.bgra[idx], 0);
        assert_eq!(annotated.bgra[idx + 1], 128);
        assert_eq!(annotated.bgra[idx + 2], 255);

        let temp_dir = std::env::temp_dir().join(format!("poe2-ocr-debug-test-{}", std::process::id()));
        let dump_dir = dump_ocr_debug_bundle(
            &temp_dir,
            "live-offers",
            &bmp,
            &[crop],
            "sample raw ocr",
            &json!({ "ok": true }),
        )
        .unwrap();
        assert!(dump_dir.join("window.png").exists());
        assert!(dump_dir.join("annotated.png").exists());
        assert!(dump_dir.join("crops/test-zone.png").exists());
        assert!(dump_dir.join("ocr-raw.txt").exists());
        assert!(dump_dir.join("parsed.json").exists());

        let reloaded = load_bgra_png(&dump_dir.join("window.png")).unwrap();
        assert_eq!(reloaded.width, 32);
        assert_eq!(reloaded.height, 24);
        assert_eq!(reloaded.bgra[0], 40);

        let _ = fs::remove_dir_all(&temp_dir);
    }
}
