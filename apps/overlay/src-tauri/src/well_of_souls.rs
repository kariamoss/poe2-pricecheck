use std::time::Instant;

use serde::Serialize;

use crate::win32::{compute_overlay_bounds, WindowRect};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrLineInfo {
    pub text: String,
    pub y_ratio: f64,
    #[serde(skip_serializing)]
    pub x_ratio: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrLineRect {
    pub text: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CursorOcrPayload {
    pub cursor_rel_x: f64,
    pub cursor_rel_y: f64,
    pub capture_width: f64,
    pub capture_height: f64,
    pub capture_origin_x: f64,
    pub capture_origin_y: f64,
    pub lines: Vec<OcrLineRect>,
    pub raw_text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub debug_note: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WellOfSoulsScanResult {
    pub detected: bool,
    pub mod_lines: Vec<String>,
    pub well_panel_rect: Option<WindowRect>,
    pub hud_viewport: Option<WindowRect>,
    pub raw_ocr_lines: Vec<OcrLineInfo>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

#[derive(Debug, Clone)]
pub struct CapturedBitmap {
    pub width: i32,
    pub height: i32,
    pub bgra: Vec<u8>,
}

#[derive(Debug, Clone)]
pub struct PendingWellCapture {
    pub captured_at: Instant,
    pub hud_viewport: WindowRect,
    pub well_panel_rect: WindowRect,
    pub bitmap: CapturedBitmap,
}

#[derive(Debug, Clone)]
pub struct PendingWellScan {
    pub captured_at: Instant,
    pub well_panel_rect: WindowRect,
    pub result: WellOfSoulsScanResult,
}

const ULTRAWIDE_RATIO_THRESHOLD: f64 = 1.85;
const ASPECT_16_9: f64 = 16.0 / 9.0;

// Normalized item slot in Well of Souls (inside 16:9 HUD viewport)
const WELL_SLOT_X_MIN: f64 = 0.29;
const WELL_SLOT_X_MAX: f64 = 0.42;
const WELL_SLOT_Y_MIN: f64 = 0.20;
const WELL_SLOT_Y_MAX: f64 = 0.44;

// Slightly wider cursor tolerance for Alt+E proximity check
const WELL_CURSOR_X_MIN: f64 = 0.26;
const WELL_CURSOR_X_MAX: f64 = 0.46;
const WELL_CURSOR_Y_MIN: f64 = 0.18;
const WELL_CURSOR_Y_MAX: f64 = 0.46;

// Exact Well of Souls panel crop rect in normalized 16:9 HUD coordinates
const WELL_PANEL_X_MIN: f64 = 0.22;
const WELL_PANEL_X_MAX: f64 = 0.495;
const WELL_PANEL_Y_MIN: f64 = 0.16;
const WELL_PANEL_Y_MAX: f64 = 0.77;

// Horizontal padding (fraction of HUD width) applied ONLY to the OCR capture crop
// so wide Time-Lost lines starting near the stone frame edge are never clipped.
const WELL_OCR_EXTRA_X_PAD: f64 = 0.012;

// OCR vertical & horizontal regions inside the cropped panel
const HEADER_Y_MAX: f64 = 0.26;
const CHOICE_Y_MIN: f64 = 0.40;
const CHOICE_Y_MAX: f64 = 0.88;
const CHOICE_X_MIN: f64 = 0.0;
const CHOICE_X_MAX: f64 = 0.96;
const CONFIRM_Y_MIN: f64 = 0.80;
const FALLBACK_LINE_HEIGHT_RATIO: f64 = 0.025;
const MAX_WELL_CHOICES: usize = 3;

/// Computes the canonical 16:9 HUD viewport of the PoE2 window.
/// On ultrawide monitors (`width / height > 1.85`), anchors on PoE2's centered 16:9 HUD zone.
pub fn compute_hud_viewport(game_rect: WindowRect) -> WindowRect {
    let w = game_rect.width();
    let h = game_rect.height();
    if w <= 0 || h <= 0 {
        return game_rect;
    }

    let ratio = w as f64 / h as f64;
    if ratio > ULTRAWIDE_RATIO_THRESHOLD {
        let hud_w = (h as f64 * ASPECT_16_9).round() as i32;
        let clamped_w = hud_w.min(w).max(1);
        let left = game_rect.left + ((w - clamped_w) / 2).max(0);
        return WindowRect {
            left,
            top: game_rect.top,
            right: left + clamped_w,
            bottom: game_rect.bottom,
        };
    }

    game_rect
}

/// Resolves the active 16:9 HUD viewport taking ultrawide left vs centered alignment into account
/// when the cursor position is known.
pub fn compute_hud_viewport_for_cursor(
    game_rect: WindowRect,
    cursor_x: i32,
    cursor_y: i32,
) -> WindowRect {
    let centered = compute_hud_viewport(game_rect);
    let w = game_rect.width();
    let h = game_rect.height();
    if w <= 0 || h <= 0 {
        return centered;
    }

    let ratio = w as f64 / h as f64;
    if ratio > ULTRAWIDE_RATIO_THRESHOLD && !is_near_well_item_slot(centered, cursor_x, cursor_y) {
        let hud_w = centered.width();
        let left_anchored = WindowRect {
            left: game_rect.left,
            top: game_rect.top,
            right: game_rect.left + hud_w,
            bottom: game_rect.bottom,
        };
        if is_near_well_item_slot(left_anchored, cursor_x, cursor_y) {
            return left_anchored;
        }
    }

    centered
}

/// Checks whether `(x, y)` lies strictly inside the Well of Souls item slot (`x: 0.29..0.42, y: 0.20..0.44`).
pub fn is_in_well_item_slot(hud_viewport: WindowRect, x: i32, y: i32) -> bool {
    let w = hud_viewport.width();
    let h = hud_viewport.height();
    if w <= 0 || h <= 0 {
        return false;
    }
    let nx = (x - hud_viewport.left) as f64 / w as f64;
    let ny = (y - hud_viewport.top) as f64 / h as f64;
    (WELL_SLOT_X_MIN..=WELL_SLOT_X_MAX).contains(&nx)
        && (WELL_SLOT_Y_MIN..=WELL_SLOT_Y_MAX).contains(&ny)
}

/// Checks whether `(cursor_x, cursor_y)` is in or near the Well of Souls item slot (`x: 0.26..0.46, y: 0.18..0.46`).
pub fn is_near_well_item_slot(hud_viewport: WindowRect, cursor_x: i32, cursor_y: i32) -> bool {
    let w = hud_viewport.width();
    let h = hud_viewport.height();
    if w <= 0 || h <= 0 {
        return false;
    }
    let nx = (cursor_x - hud_viewport.left) as f64 / w as f64;
    let ny = (cursor_y - hud_viewport.top) as f64 / h as f64;
    (WELL_CURSOR_X_MIN..=WELL_CURSOR_X_MAX).contains(&nx)
        && (WELL_CURSOR_Y_MIN..=WELL_CURSOR_Y_MAX).contains(&ny)
}

/// Computes the exact physical screen rectangle of the Well of Souls panel (`x: 0.22..0.49, y: 0.16..0.75`).
pub fn compute_well_panel_rect(hud_viewport: WindowRect) -> WindowRect {
    let w = hud_viewport.width() as f64;
    let h = hud_viewport.height() as f64;
    WindowRect {
        left: hud_viewport.left + (w * WELL_PANEL_X_MIN).round() as i32,
        top: hud_viewport.top + (h * WELL_PANEL_Y_MIN).round() as i32,
        right: hud_viewport.left + (w * WELL_PANEL_X_MAX).round() as i32,
        bottom: hud_viewport.top + (h * WELL_PANEL_Y_MAX).round() as i32,
    }
}

/// Computes the slightly wider horizontal OCR capture rectangle for Well of Souls
/// while keeping the exact same vertical bounds as `compute_well_panel_rect`,
/// ensuring wide 2-line Time-Lost choice lines near the left/right edges are never clipped.
pub fn compute_well_ocr_crop_rect(hud_viewport: WindowRect) -> WindowRect {
    let panel = compute_well_panel_rect(hud_viewport);
    let pad_x = (hud_viewport.width() as f64 * WELL_OCR_EXTRA_X_PAD).round() as i32;
    WindowRect {
        left: (panel.left - pad_x).max(hud_viewport.left),
        top: panel.top,
        right: (panel.right + pad_x).min(hud_viewport.right),
        bottom: panel.bottom,
    }
}

/// Computes a proportional in-memory GDI pre-capture rectangle relative to the PoE2 client
/// window `(winW, winH)` so 1080p, 1440p, 4K, and any Windows DPI scaling work identically.
///
/// In PoE2, the Currency Exchange panel sits in the **left half** (`~0%..~49%` of `winW`),
/// with `I WANT` on the far left and `I HAVE` near `30-47%`. When the cursor is in the left
/// portion (`cursorRelWinX < 0.55 * winW`), anchor the left edge to `game_rect.left` and size
/// width to `min(winW, max(cursorRelWinX + 0.30 * winW, 0.52 * winW))` so `I WANT`, the central
/// orderbook, and `I HAVE` are captured cleanly without pulling in `INVENTORY` or `WELL`.
/// Vertical range spans `cursorY - 0.16 * winH` .. `cursorY + 0.68 * winH`, clamped to `game_rect`.
pub fn compute_orderbook_ocr_crop(
    game_rect: WindowRect,
    cursor_x: i32,
    cursor_y: i32,
) -> Option<WindowRect> {
    let win_w = game_rect.width();
    let win_h = game_rect.height();
    if win_w <= 0 || win_h <= 0 {
        return None;
    }

    let cursor_rel_x = (cursor_x - game_rect.left).clamp(0, win_w) as f64;
    let win_w_f = win_w as f64;
    let win_h_f = win_h as f64;

    let (left, right) = if cursor_rel_x < win_w_f * 0.55 {
        let width = (cursor_rel_x + win_w_f * 0.30)
            .max(win_w_f * 0.52)
            .min(win_w_f)
            .round() as i32;
        (game_rect.left, (game_rect.left + width).min(game_rect.right))
    } else {
        let half_width = (win_w_f * 0.40).round() as i32;
        (
            (cursor_x - half_width).max(game_rect.left),
            (cursor_x + half_width).min(game_rect.right),
        )
    };

    let top_margin = (win_h_f * 0.16).round() as i32;
    let bottom_margin = (win_h_f * 0.68).round() as i32;
    let top = (cursor_y - top_margin).max(game_rect.top);
    let bottom = (cursor_y + bottom_margin).min(game_rect.bottom);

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

/// Extracts a sub-rectangle from an in-memory BGRA bitmap (clamped to bounds).
pub fn crop_bgra_bitmap(
    bitmap: &CapturedBitmap,
    x: i32,
    y: i32,
    w: i32,
    h: i32,
) -> Option<CapturedBitmap> {
    if bitmap.width <= 0 || bitmap.height <= 0 || bitmap.bgra.is_empty() {
        return None;
    }
    let x1 = x.clamp(0, bitmap.width);
    let y1 = y.clamp(0, bitmap.height);
    let x2 = (x + w).clamp(0, bitmap.width);
    let y2 = (y + h).clamp(0, bitmap.height);
    let cw = x2 - x1;
    let ch = y2 - y1;
    if cw <= 0 || ch <= 0 {
        return None;
    }

    let src_stride = (bitmap.width as usize) * 4;
    let dst_stride = (cw as usize) * 4;
    let mut bgra = vec![0u8; dst_stride * (ch as usize)];
    for row in 0..(ch as usize) {
        let src_start = ((y1 as usize) + row) * src_stride + (x1 as usize) * 4;
        let dst_start = row * dst_stride;
        bgra[dst_start..dst_start + dst_stride]
            .copy_from_slice(&bitmap.bgra[src_start..src_start + dst_stride]);
    }

    Some(CapturedBitmap {
        width: cw,
        height: ch,
        bgra,
    })
}

/// Computes a safe OCR upscale factor so neither dimension of the resulting image
/// ever exceeds `min(max_image_dim, 2400)` (Windows `OcrEngine::MaxImageDimension` is typically 2600px).
pub fn compute_safe_ocr_scale(
    crop_w: i32,
    crop_h: i32,
    max_image_dim: i32,
    desired_scale: f32,
) -> f32 {
    let safe_max = max_image_dim.min(2400).max(200) as f32;
    let largest = crop_w.max(crop_h).max(1) as f32;
    let max_allowed = safe_max / largest;
    desired_scale.min(max_allowed).max(1.0)
}

fn cubic_hermite_weight(t: f32) -> [f32; 4] {
    let t2 = t * t;
    let t3 = t2 * t;
    [
        -0.5 * t + t2 - 0.5 * t3,
        1.0 - 2.5 * t2 + 1.5 * t3,
        0.5 * t + 2.0 * t2 - 1.5 * t3,
        -0.5 * t2 + 0.5 * t3,
    ]
}

/// Upscales a BGRA bitmap by `scale` using bicubic (Catmull-Rom) interpolation, converts to
/// luminance, and applies an inverted black-on-white contrast stretch tuned for PoE2's thin
/// beige/gold Fontin glyphs (`lum <= 60 -> 255 white`, `lum >= 135 -> 0 black`) so `:`, `.`,
/// `<`, `>`, and dim `Stock` digits stay crisp and unbroken for Windows OCR.
pub fn upscale_invert_bw_for_ocr(bitmap: &CapturedBitmap, scale: f32) -> CapturedBitmap {
    let sw = bitmap.width.max(1) as usize;
    let sh = bitmap.height.max(1) as usize;
    if sw == 0 || sh == 0 || bitmap.bgra.len() < sw * sh * 4 {
        return bitmap.clone();
    }

    let s = if scale.is_finite() && scale >= 1.0 {
        scale
    } else {
        1.0
    };

    let mut lum = vec![0f32; sw * sh];
    for i in 0..(sw * sh) {
        let b = bitmap.bgra[i * 4] as f32;
        let g = bitmap.bgra[i * 4 + 1] as f32;
        let r = bitmap.bgra[i * 4 + 2] as f32;
        lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    }

    const BLACK_THRESH: f32 = 60.0;
    const WHITE_THRESH: f32 = 135.0;
    const SPAN: f32 = WHITE_THRESH - BLACK_THRESH;

    let dw = ((sw as f32) * s).round().max(1.0) as usize;
    let dh = ((sh as f32) * s).round().max(1.0) as usize;
    let mut out = vec![255u8; dw * dh * 4];
    let sw_i = sw as isize;
    let sh_i = sh as isize;

    for dy in 0..dh {
        let sy_f = (dy as f32 + 0.5) / s - 0.5;
        let iy = sy_f.floor() as isize;
        let wy = (sy_f - iy as f32).clamp(0.0, 1.0);
        let wy_k = cubic_hermite_weight(wy);

        for dx in 0..dw {
            let sx_f = (dx as f32 + 0.5) / s - 0.5;
            let ix = sx_f.floor() as isize;
            let wx = (sx_f - ix as f32).clamp(0.0, 1.0);
            let wx_k = cubic_hermite_weight(wx);

            let mut val = 0.0f32;
            for ky in 0..4isize {
                let py = (iy + ky - 1).clamp(0, sh_i - 1) as usize;
                let mut row_val = 0.0f32;
                for kx in 0..4isize {
                    let px = (ix + kx - 1).clamp(0, sw_i - 1) as usize;
                    row_val += lum[py * sw + px] * wx_k[kx as usize];
                }
                val += row_val * wy_k[ky as usize];
            }

            // Invert: dark background (<= 60) -> white (255), text (>= 135) -> black (0)
            let norm = ((val - BLACK_THRESH) / SPAN).clamp(0.0, 1.0);
            let v = ((1.0 - norm) * 255.0).round().clamp(0.0, 255.0) as u8;

            let off = (dy * dw + dx) * 4;
            out[off] = v;
            out[off + 1] = v;
            out[off + 2] = v;
            out[off + 3] = 255;
        }
    }

    CapturedBitmap {
        width: dw as i32,
        height: dh as i32,
        bgra: out,
    }
}

/// Convenience 3x wrapper for `upscale_invert_bw_for_ocr`.
pub fn upscale_3x_invert_bw_for_ocr(bitmap: &CapturedBitmap) -> CapturedBitmap {
    upscale_invert_bw_for_ocr(bitmap, 3.0)
}

/// Upscales a BGRA bitmap 2x (bilinear) and applies grayscale luminance contrast stretching
/// to make light beige/gold PoE2 Fontin glyphs pop sharply on dark brown backgrounds for WinRT OCR.
pub fn upscale_2x_contrast_enhance(bitmap: &CapturedBitmap) -> CapturedBitmap {
    let sw = bitmap.width.max(1) as usize;
    let sh = bitmap.height.max(1) as usize;
    if sw == 0 || sh == 0 || bitmap.bgra.len() < sw * sh * 4 {
        return bitmap.clone();
    }

    // Build source luminance buffer + histogram for percentile contrast stretching
    let mut lum = vec![0u8; sw * sh];
    let mut hist = [0u32; 256];
    for i in 0..(sw * sh) {
        let b = bitmap.bgra[i * 4] as f32;
        let g = bitmap.bgra[i * 4 + 1] as f32;
        let r = bitmap.bgra[i * 4 + 2] as f32;
        let y = (0.299 * r + 0.587 * g + 0.114 * b).clamp(0.0, 255.0) as u8;
        lum[i] = y;
        hist[y as usize] += 1;
    }

    let total = (sw * sh) as u32;
    let low_target = (total as f32 * 0.08) as u32;
    let high_target = (total as f32 * 0.992) as u32;
    let mut acc = 0u32;
    let mut black_pt = 0u8;
    let mut white_pt = 255u8;
    let mut found_low = false;
    for val in 0..256 {
        acc += hist[val];
        if !found_low && acc >= low_target {
            black_pt = val as u8;
            found_low = true;
        }
        if acc >= high_target {
            white_pt = val as u8;
            break;
        }
    }

    let span = (white_pt as f32 - black_pt as f32).max(40.0);
    let mut lut = [0u8; 256];
    for val in 0..256 {
        let norm = ((val as f32 - black_pt as f32) / span).clamp(0.0, 1.0);
        // Gentle gamma lift so medium-bright Fontin digits stay crisp against dark panels
        let boosted = norm.powf(0.80);
        lut[val] = (boosted * 255.0).round().clamp(0.0, 255.0) as u8;
    }

    let dw = sw * 2;
    let dh = sh * 2;
    let mut out = vec![255u8; dw * dh * 4];

    for dy in 0..dh {
        let sy_f = (dy as f32 + 0.5) * 0.5 - 0.5;
        let y0 = sy_f.floor().max(0.0) as usize;
        let y1 = (y0 + 1).min(sh - 1);
        let wy = (sy_f - y0 as f32).clamp(0.0, 1.0);

        for dx in 0..dw {
            let sx_f = (dx as f32 + 0.5) * 0.5 - 0.5;
            let x0 = sx_f.floor().max(0.0) as usize;
            let x1 = (x0 + 1).min(sw - 1);
            let wx = (sx_f - x0 as f32).clamp(0.0, 1.0);

            let p00 = lum[y0 * sw + x0] as f32;
            let p10 = lum[y0 * sw + x1] as f32;
            let p01 = lum[y1 * sw + x0] as f32;
            let p11 = lum[y1 * sw + x1] as f32;

            let top = p00 + (p10 - p00) * wx;
            let bot = p01 + (p11 - p01) * wx;
            let interp = (top + (bot - top) * wy).round().clamp(0.0, 255.0) as usize;
            let v = lut[interp];

            let off = (dy * dw + dx) * 4;
            out[off] = v;
            out[off + 1] = v;
            out[off + 2] = v;
            out[off + 3] = 255;
        }
    }

    CapturedBitmap {
        width: dw as i32,
        height: dh as i32,
        bgra: out,
    }
}

fn normalize_ocr_header_token(raw: &str) -> String {
    raw.to_uppercase()
        .replace('0', "O")
        .replace('1', "I")
        .replace('5', "S")
        .replace('$', "S")
        .chars()
        .map(|c| if c.is_ascii_alphabetic() { c } else { ' ' })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn is_orderbook_section_header(raw: &str) -> bool {
    let norm = normalize_ocr_header_token(raw);
    let compact = norm.replace(' ', "");
    compact.contains("AVAILABLETRADE")
        || compact.contains("AVAILABILETRADE")
        || compact.contains("AVALLABLETRADE")
        || compact.contains("VAILABLETRADE")
        || compact.contains("LABLETRADE")
        || compact.contains("ABLETRADE")
        || compact.contains("COMPETINGTRADE")
        || compact.contains("COMPETLNGTRADE")
        || (norm.contains("AVAIL") && norm.contains("TRADE"))
        || (norm.contains("ABLE") && norm.contains("TRADE"))
        || (norm.contains("LAB") && norm.contains("TRADE"))
        || (norm.contains("COMPET") && norm.contains("TRADE"))
        || norm == "AVAILABLE"
        || norm == "COMPETING"
}

fn is_orderbook_col_header(raw: &str) -> bool {
    let norm = normalize_ocr_header_token(raw);
    norm == "RATIO" || norm == "STOCK" || norm == "RATIO STOCK" || norm == "STOCK RATIO"
}

/// Inspects Pass 1 OCR segments to detect `AVAILABLE` / `COMPETING` headers and compute the
/// tight central orderbook crop `(x, y, width, height)` for the 2x contrast-enhanced Pass 2.
pub fn find_orderbook_pass2_crop(
    lines: &[OcrLineRect],
    bmp_w: i32,
    bmp_h: i32,
    _win_w: i32,
    win_h: i32,
) -> Option<(i32, i32, i32, i32)> {
    if lines.is_empty() || bmp_w <= 0 || bmp_h <= 0 {
        return None;
    }

    // Group segments by horizontal row (|dy| <= 10px) and merge gaps <= 32px
    let mut sorted = lines.to_vec();
    sorted.sort_by(|a, b| {
        (a.y + a.height * 0.5)
            .partial_cmp(&(b.y + b.height * 0.5))
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.x.partial_cmp(&b.x).unwrap_or(std::cmp::Ordering::Equal))
    });

    let mut spans: Vec<OcrLineRect> = Vec::new();
    let mut bands: Vec<(f64, Vec<OcrLineRect>)> = Vec::new();
    for seg in sorted {
        let cy = seg.y + seg.height * 0.5;
        if let Some(band) = bands.iter_mut().find(|(anchor, _)| (cy - *anchor).abs() <= 10.0) {
            band.1.push(seg);
        } else {
            bands.push((cy, vec![seg]));
        }
    }

    for (_, mut items) in bands {
        items.sort_by(|a, b| a.x.partial_cmp(&b.x).unwrap_or(std::cmp::Ordering::Equal));
        let mut cur = items[0].clone();
        for next in items.into_iter().skip(1) {
            let cur_r = cur.x + cur.width;
            if next.x - cur_r <= 32.0 {
                let next_r = next.x + next.width;
                let min_y = cur.y.min(next.y);
                let max_y = (cur.y + cur.height).max(next.y + next.height);
                cur = OcrLineRect {
                    text: format!("{} {}", cur.text.trim(), next.text.trim()),
                    x: cur.x.min(next.x),
                    y: min_y,
                    width: cur_r.max(next_r) - cur.x.min(next.x),
                    height: max_y - min_y,
                };
            } else {
                spans.push(cur);
                cur = next;
            }
        }
        spans.push(cur);
    }

    let section_headers: Vec<&OcrLineRect> = spans
        .iter()
        .filter(|s| is_orderbook_section_header(&s.text))
        .collect();
    if section_headers.is_empty() {
        return None;
    }

    let mut min_x = f64::INFINITY;
    let mut max_x = f64::NEG_INFINITY;
    let mut min_y = f64::INFINITY;
    for h in &section_headers {
        min_x = min_x.min(h.x);
        max_x = max_x.max(h.x + h.width);
        min_y = min_y.min(h.y);
    }

    let sec_center_x = section_headers
        .iter()
        .map(|h| h.x + h.width * 0.5)
        .sum::<f64>()
        / section_headers.len() as f64;
    let header_span_half = ((max_x - min_x) * 0.5).max(115.0);

    // Include Ratio / Stock column headers close to the central panel only
    for sp in &spans {
        if is_orderbook_col_header(&sp.text) {
            let cx = sp.x + sp.width * 0.5;
            if (cx - sec_center_x).abs() <= header_span_half + 70.0 {
                min_x = min_x.min(sp.x);
                max_x = max_x.max(sp.x + sp.width);
            }
        }
    }

    // Tight horizontal crop around section/column headers (`left - 25px`, `right + 45px`) so
    // `I WANT` (`x < 640`) and `I HAVE` (`x > 1050`) boxes are NEVER overlapped or erased in Pass 2.
    let crop_left = (min_x - 25.0).floor() as i32;
    let crop_right = (max_x + 45.0).ceil() as i32;

    let mut crop_left = crop_left;
    let mut crop_right = crop_right;
    let pad_y = (win_h.max(480) as f64 * 0.02).max(16.0);
    for sp in &spans {
        let norm = normalize_ocr_header_token(&sp.text);
        let is_have = norm == "I HAVE" || norm == "IHAVE" || norm == "L HAVE" || norm == "HAVE";
        if is_have && sp.x > sec_center_x {
            let limit = (sp.x - 12.0).floor() as i32;
            if limit > crop_left + 80 {
                crop_right = crop_right.min(limit);
            }
        }
        let is_want = norm == "I WANT" || norm == "IWANT" || norm == "L WANT" || norm == "WANT";
        if is_want && sp.x + sp.width < sec_center_x {
            let limit = (sp.x + sp.width + 12.0).ceil() as i32;
            if crop_right > limit + 80 {
                crop_left = crop_left.max(limit);
            }
        }
    }

    let crop_top = (min_y - pad_y).floor() as i32;

    // Scale useful bottom proportionally to the spacing between `AVAILABLE` and `COMPETING`
    let mut avail_top: Option<f64> = None;
    let mut comp_top: Option<f64> = None;
    for h in &section_headers {
        let norm = normalize_ocr_header_token(&h.text);
        if norm.contains("AVAIL") || norm.contains("ABLE") {
            avail_top = Some(avail_top.map_or(h.y, |cur| cur.min(h.y)));
        }
        if norm.contains("COMPET") {
            comp_top = Some(comp_top.map_or(h.y, |cur| cur.min(h.y)));
        }
    }
    let useful_bottom = if let Some(ct) = comp_top {
        let section_span = avail_top
            .map(|at| (ct - at).max(160.0) * 1.15)
            .unwrap_or(260.0)
            .max(260.0);
        let floor_cap = win_h.max(480) as f64 * 0.34;
        (ct + section_span.max(floor_cap)).round() as i32
    } else {
        (min_y + win_h.max(480) as f64 * 0.56).round() as i32
    };

    let x = crop_left.clamp(0, bmp_w);
    let y = crop_top.clamp(0, bmp_h);
    let r = crop_right.clamp(x, bmp_w);
    let b = useful_bottom.clamp(y, bmp_h);
    if r - x >= 60 && b - y >= 60 {
        Some((x, y, r - x, b - y))
    } else {
        None
    }
}

fn is_available_header_text(raw: &str) -> bool {
    let norm = normalize_ocr_header_token(raw);
    let compact = norm.replace(' ', "");
    compact.contains("AVAILABLETRADE")
        || compact.contains("AVAILABILETRADE")
        || compact.contains("AVALLABLETRADE")
        || compact.contains("VAILABLETRADE")
        || compact.contains("LABLETRADE")
        || compact.contains("ABLETRADE")
        || (norm.contains("AVAIL") && norm.contains("TRADE"))
        || (norm.contains("ABLE") && norm.contains("TRADE"))
        || (norm.contains("LAB") && norm.contains("TRADE"))
        || norm == "AVAILABLE"
}

fn is_competing_header_text(raw: &str) -> bool {
    let norm = normalize_ocr_header_token(raw);
    let compact = norm.replace(' ', "");
    compact.contains("COMPETINGTRADE")
        || compact.contains("COMPETLNGTRADE")
        || (norm.contains("COMPET") && norm.contains("TRADE"))
        || norm == "COMPETING"
}

fn count_digit_chars(lines: &[OcrLineRect]) -> usize {
    lines
        .iter()
        .map(|l| l.text.chars().filter(|c| c.is_ascii_digit()).count())
        .sum()
}

/// Computes dark data-only crop bands strictly **below** `AVAILABLE TRADES` and `COMPETING TRADES`
/// title banners so the light-beige title headers are NEVER inverted into dark unreadable bars.
pub fn find_orderbook_data_bands(
    lines: &[OcrLineRect],
    book_crop: (i32, i32, i32, i32),
    win_h: i32,
) -> Vec<(i32, i32, i32, i32)> {
    let (bx, by, bw, bh) = book_crop;
    let b_bottom = by + bh;
    let x1 = bx as f64 - 8.0;
    let x2 = (bx + bw) as f64 + 8.0;

    let mut avail_bottom: Option<f64> = None;
    let mut comp_top: Option<f64> = None;
    let mut comp_bottom: Option<f64> = None;

    for seg in lines {
        let cx = seg.x + seg.width * 0.5;
        if cx < x1 || cx > x2 {
            continue;
        }
        if is_available_header_text(&seg.text) {
            let bot = seg.y + seg.height;
            avail_bottom = Some(avail_bottom.map_or(bot, |cur| cur.max(bot)));
        } else if is_competing_header_text(&seg.text) {
            let top = seg.y;
            let bot = seg.y + seg.height;
            comp_top = Some(comp_top.map_or(top, |cur| cur.min(top)));
            comp_bottom = Some(comp_bottom.map_or(bot, |cur| cur.max(bot)));
        }
    }

    let max_band_h = (win_h.max(480) as f64 * 0.34).round() as i32;
    let mut bands = Vec::new();

    if let Some(ab) = avail_bottom {
        // Start slightly below `AVAILABLE TRADES` title banner (or skip Ratio/Stock row if directly underneath)
        let band_top = (ab + 2.0).floor() as i32;
        let band_bot = match comp_top {
            Some(ct) => (ct - 4.0).floor() as i32,
            None => (band_top + max_band_h).min(b_bottom),
        }
        .clamp(band_top, b_bottom);
        if band_bot - band_top >= 28 {
            bands.push((bx, band_top, bw, band_bot - band_top));
        }
    }

    if let Some(cb) = comp_bottom {
        let band_top = (cb + 2.0).floor() as i32;
        let band_bot = (band_top + max_band_h).min(b_bottom).clamp(band_top, b_bottom);
        if band_bot - band_top >= 28 {
            bands.push((bx, band_top, bw, band_bot - band_top));
        }
    }

    bands
}

/// Replaces Pass 1 OCR segments whose **center** falls inside `crop` (or `>= 60%` of their area
/// is contained inside `crop`) with the higher-precision reprojected Pass 2 segments. Never purges
/// a neighboring `I WANT` / `I HAVE` currency label on a mere border overlap. Preserves Pass 1 title
/// or column headers (`AVAILABLE`, `COMPETING`, `Ratio`, `Stock`) when missing from Pass 2.
pub fn merge_ocr_region_lines(
    pass1: Vec<OcrLineRect>,
    pass2_reprojected: Vec<OcrLineRect>,
    crop: (i32, i32, i32, i32),
) -> Vec<OcrLineRect> {
    let x1 = crop.0 as f64 - 2.0;
    let y1 = crop.1 as f64 - 2.0;
    let x2 = (crop.0 + crop.2) as f64 + 2.0;
    let y2 = (crop.1 + crop.3) as f64 + 2.0;

    let p2_has_avail = pass2_reprojected.iter().any(|s| is_available_header_text(&s.text));
    let p2_has_comp = pass2_reprojected.iter().any(|s| is_competing_header_text(&s.text));
    let p2_has_col = pass2_reprojected.iter().any(|s| is_orderbook_col_header(&s.text));

    let has_tail_op = |s: &str| {
        s.contains('<')
            || s.contains('>')
            || s.contains('\u{2039}')
            || s.contains('\u{00AB}')
            || s.contains('\u{203A}')
            || s.contains('\u{00BB}')
            || s.contains('\u{2264}')
            || s.contains('\u{2265}')
    };

    let mut merged: Vec<OcrLineRect> = pass1
        .into_iter()
        .filter(|seg| {
            let sx1 = seg.x;
            let sy1 = seg.y;
            let sx2 = seg.x + seg.width;
            let sy2 = seg.y + seg.height;
            let cx = (sx1 + sx2) * 0.5;
            let cy = (sy1 + sy2) * 0.5;
            let center_inside = cx >= x1 && cx <= x2 && cy >= y1 && cy <= y2;
            let inter_w = (sx2.min(x2) - sx1.max(x1)).max(0.0);
            let inter_h = (sy2.min(y2) - sy1.max(y1)).max(0.0);
            let seg_area = (seg.width.max(1.0)) * (seg.height.max(1.0));
            let area_ratio = (inter_w * inter_h) / seg_area;
            let dominated = center_inside || area_ratio >= 0.60;
            if !dominated {
                return true;
            }
            // Always preserve headers already recognized by Pass 1 if Pass 2 dropped them
            if is_available_header_text(&seg.text) && !p2_has_avail {
                return true;
            }
            if is_competing_header_text(&seg.text) && !p2_has_comp {
                return true;
            }
            if is_orderbook_col_header(&seg.text) && !p2_has_col {
                return true;
            }
            let has_digit = seg.text.chars().any(|c| c.is_ascii_digit());
            if has_digit {
                let p2_same_band: Vec<&OcrLineRect> = pass2_reprojected
                    .iter()
                    .filter(|p2| {
                        let p2_cy = p2.y + p2.height * 0.5;
                        (p2_cy - cy).abs() <= 10.0
                    })
                    .collect();
                // Keep Pass 1 row ONLY when Pass 2 dropped that entire horizontal band
                if p2_same_band.is_empty() {
                    return true;
                }
                // Keep Pass 1 tail-operator segment ONLY if Pass 2 dropped the `<`/`>` on that X span
                if has_tail_op(&seg.text) && !p2_same_band.iter().any(|p2| has_tail_op(&p2.text)) {
                    let overlaps_p2 = p2_same_band
                        .iter()
                        .any(|p2| sx2 > p2.x && sx1 < p2.x + p2.width);
                    if !overlaps_p2 {
                        return true;
                    }
                }
            }
            false
        })
        .collect();
    merged.extend(pass2_reprojected);
    merged.sort_by(|a, b| {
        a.y.partial_cmp(&b.y)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.x.partial_cmp(&b.x).unwrap_or(std::cmp::Ordering::Equal))
    });
    merged
}

/// Checks whether an item capture on `Alt+E` qualifies for fast pre-overlay Well of Souls bitmap capture.
pub fn should_pre_capture_well(
    game_rect: WindowRect,
    cursor_x: i32,
    cursor_y: i32,
    raw_text: &str,
) -> bool {
    if !raw_text.to_ascii_lowercase().contains("desecrated") {
        return false;
    }
    let hud = compute_hud_viewport_for_cursor(game_rect, cursor_x, cursor_y);
    is_near_well_item_slot(hud, cursor_x, cursor_y)
}

/// Positions the overlay window immediately to the right of `well_panel_rect` (`x = right + 14px`)
/// without overlapping the 3 Well of Souls choices or overflowing off the screen edges.
pub fn compute_well_overlay_position(
    well_panel_rect: WindowRect,
    overlay_w: i32,
    overlay_h: i32,
    game_rect: Option<WindowRect>,
    monitor_rect: Option<WindowRect>,
) -> (i32, i32) {
    const GAP: i32 = 14;
    const MARGIN: i32 = 12;

    let bounds = compute_overlay_bounds(overlay_w, overlay_h, game_rect, monitor_rect, MARGIN);
    let min_x = bounds.left + MARGIN;
    let max_x = (bounds.right - overlay_w - MARGIN).max(min_x);
    let min_y = bounds.top + MARGIN;
    let max_y = (bounds.bottom - overlay_h - MARGIN).max(min_y);

    let preferred_x = well_panel_rect.right + GAP;
    let preferred_y = well_panel_rect.top;

    (
        preferred_x.clamp(min_x, max_x),
        preferred_y.clamp(min_y, max_y),
    )
}

fn normalize_for_header_check(raw: &str) -> String {
    raw.chars()
        .map(|c| match c {
            '0' => 'O',
            '1' => 'L',
            _ if c.is_ascii_alphanumeric() => c.to_ascii_uppercase(),
            _ => ' ',
        })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn normalize_button_token(raw: &str) -> String {
    raw.trim()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| match c {
            '0' => 'O',
            '1' => 'I',
            _ => c.to_ascii_uppercase(),
        })
        .collect::<String>()
}

fn is_confirm_text(raw: &str) -> bool {
    let norm = normalize_button_token(raw);
    norm == "CONFIRM" || norm == "CONFLRM" || norm.contains("CONFIRM")
}

fn is_confirm_button_line(raw: &str) -> bool {
    let norm = normalize_button_token(raw);
    is_confirm_text(raw) || norm == "REVEAL"
}

fn is_well_chrome_line(raw: &str) -> bool {
    let norm = normalize_for_header_check(raw);
    let compact = norm.replace(' ', "");
    compact == "ALTINSPECT"
        || compact == "INSPECT"
        || compact == "ALT"
        || (norm.contains("WELL") && norm.contains("SOUL"))
        || compact.contains("WELLOFSOUL")
}

fn alnum_count(raw: &str) -> usize {
    raw.chars().filter(|c| c.is_ascii_alphanumeric()).count()
}

#[derive(Debug, Clone)]
struct ChoiceLineCandidate {
    text: String,
    y_center: f64,
    y_top: Option<f64>,
    y_bottom: Option<f64>,
    height: Option<f64>,
    x_left: f64,
    x_center: Option<f64>,
}

fn median_f64(values: &mut [f64]) -> Option<f64> {
    if values.is_empty() {
        return None;
    }
    values.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let mid = values.len() / 2;
    if values.len() % 2 == 1 {
        Some(values[mid])
    } else {
        Some((values[mid - 1] + values[mid]) * 0.5)
    }
}

/// Estimates the median line height in normalized panel coordinates (`0..1`).
/// Falls back to tight intra-choice vertical gaps or `FALLBACK_LINE_HEIGHT_RATIO`.
fn estimate_choice_median_line_height(candidates: &[ChoiceLineCandidate]) -> f64 {
    let mut heights: Vec<f64> = candidates
        .iter()
        .filter_map(|c| c.height)
        .filter(|h| *h > 0.006 && *h < 0.09)
        .collect();
    if let Some(m) = median_f64(&mut heights) {
        return m;
    }

    let mut tight_gaps: Vec<f64> = Vec::new();
    for pair in candidates.windows(2) {
        let dy = pair[1].y_center - pair[0].y_center;
        if dy > 0.008 && dy <= 0.055 {
            tight_gaps.push(dy);
        }
    }
    if let Some(m) = median_f64(&mut tight_gaps) {
        return (m / 1.25).clamp(0.014, 0.045);
    }

    FALLBACK_LINE_HEIGHT_RATIO
}

/// Clusters choice lines vertically into contiguous multi-line blocks (1, 2, or 3 lines per choice)
/// separated by large inter-choice gaps, merging lines inside each block in ascending `y` order.
fn cluster_well_choice_blocks(candidates: &[ChoiceLineCandidate]) -> Vec<String> {
    if candidates.is_empty() {
        return Vec::new();
    }

    let median_h = estimate_choice_median_line_height(candidates);
    // Intra-choice center-to-center spacing in PoE2 Well of Souls is ~1.15x-1.6x line height;
    // inter-choice spacing is >= ~2.2x-4.5x line height.
    let intra_center_max_gap = (median_h * 1.9).clamp(0.040, 0.072);
    let intra_edge_max_gap = (median_h * 0.95).clamp(0.014, 0.040);

    let mut blocks: Vec<Vec<&ChoiceLineCandidate>> = Vec::new();
    for cand in candidates {
        let should_merge = if let Some(last_block) = blocks.last() {
            if let Some(prev) = last_block.last() {
                let center_dy = cand.y_center - prev.y_center;
                if let (Some(prev_bot), Some(cur_top)) = (prev.y_bottom, cand.y_top) {
                    let edge_gap = cur_top - prev_bot;
                    edge_gap <= intra_edge_max_gap || center_dy <= intra_center_max_gap
                } else {
                    center_dy <= intra_center_max_gap
                }
            } else {
                false
            }
        } else {
            false
        };

        if should_merge {
            if let Some(last_block) = blocks.last_mut() {
                last_block.push(cand);
            }
        } else {
            blocks.push(vec![cand]);
        }
    }

    // Safety fallback: if OCR spacing split a wrapped block into > 3 groups,
    // iteratively merge the pair separated by the smallest vertical gap when clearly intra-choice.
    while blocks.len() > MAX_WELL_CHOICES {
        let mut best_idx: Option<usize> = None;
        let mut best_gap = f64::INFINITY;
        let mut max_gap = 0.0f64;

        for i in 0..blocks.len() - 1 {
            let prev_last = blocks[i].last().unwrap();
            let next_first = blocks[i + 1].first().unwrap();
            let gap = next_first.y_center - prev_last.y_center;
            if gap > max_gap {
                max_gap = gap;
            }
            if gap < best_gap {
                best_gap = gap;
                best_idx = Some(i);
            }
        }

        if let Some(idx) = best_idx {
            if best_gap <= intra_center_max_gap * 1.45 && best_gap < max_gap * 0.72 {
                let next_block = blocks.remove(idx + 1);
                blocks[idx].extend(next_block);
                continue;
            }
        }
        break;
    }

    blocks
        .into_iter()
        .map(|mut block| {
            block.sort_by(|a, b| {
                a.y_center
                    .partial_cmp(&b.y_center)
                    .unwrap_or(std::cmp::Ordering::Equal)
                    .then_with(|| {
                        a.x_left
                            .partial_cmp(&b.x_left)
                            .unwrap_or(std::cmp::Ordering::Equal)
                    })
            });
            block
                .into_iter()
                .map(|c| c.text.as_str())
                .collect::<Vec<_>>()
                .join(" ")
        })
        .filter(|s| !s.is_empty())
        .take(MAX_WELL_CHOICES)
        .collect()
}

fn extract_well_of_souls_from_candidates(
    raw_lines: Vec<OcrLineInfo>,
    candidates: Vec<ChoiceLineCandidate>,
    well_panel_rect: WindowRect,
    hud_viewport: WindowRect,
) -> WellOfSoulsScanResult {
    let has_full_header = raw_lines.iter().any(|line| {
        if line.y_ratio >= HEADER_Y_MAX {
            return false;
        }
        let norm = normalize_for_header_check(&line.text);
        let compact = norm.replace(' ', "");
        (norm.contains("WELL") && norm.contains("SOUL")) || compact.contains("WELLOFSOUL")
    });

    let has_partial_well_header = raw_lines.iter().any(|line| {
        if line.y_ratio >= HEADER_Y_MAX {
            return false;
        }
        let norm = normalize_for_header_check(&line.text);
        norm.contains("WELL")
    });

    let confirm_top_y = raw_lines
        .iter()
        .filter(|line| line.y_ratio >= CONFIRM_Y_MIN && is_confirm_text(&line.text))
        .map(|line| line.y_ratio)
        .reduce(f64::min);

    let has_confirm_bottom = confirm_top_y.is_some();

    let inspect_bottom_y = raw_lines
        .iter()
        .filter(|line| line.y_ratio >= 0.30 && line.y_ratio <= 0.48)
        .filter(|line| {
            let norm = normalize_for_header_check(&line.text).replace(' ', "");
            norm == "ALTINSPECT" || norm == "INSPECT"
        })
        .map(|line| line.y_ratio)
        .reduce(f64::max);

    let choice_y_min = inspect_bottom_y
        .map(|y| (y + 0.015).max(CHOICE_Y_MIN))
        .unwrap_or(CHOICE_Y_MIN);
    let choice_y_max = confirm_top_y
        .map(|y| (y - 0.015).min(CHOICE_Y_MAX))
        .unwrap_or(CHOICE_Y_MAX);

    let mut filtered_candidates: Vec<ChoiceLineCandidate> = candidates
        .into_iter()
        .filter(|cand| {
            let inside_x = match cand.x_center {
                Some(cx) => (0.10..=0.90).contains(&cx) && cand.x_left <= CHOICE_X_MAX,
                None => (CHOICE_X_MIN..=CHOICE_X_MAX).contains(&cand.x_left),
            };
            cand.y_center >= choice_y_min
                && cand.y_center <= choice_y_max
                && inside_x
                && !is_confirm_button_line(&cand.text)
                && !is_well_chrome_line(&cand.text)
                && alnum_count(&cand.text) >= 3
        })
        .collect();

    filtered_candidates.sort_by(|a, b| {
        a.y_center
            .partial_cmp(&b.y_center)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| {
                a.x_left
                    .partial_cmp(&b.x_left)
                    .unwrap_or(std::cmp::Ordering::Equal)
            })
    });

    let has_two_choice_candidates = filtered_candidates
        .iter()
        .filter(|line| line.y_center <= 0.85)
        .count()
        >= 2;

    let panel_detected = has_full_header
        || (has_confirm_bottom && (has_partial_well_header || has_two_choice_candidates));

    if !panel_detected {
        let top_preview: Vec<String> = raw_lines
            .iter()
            .take(5)
            .map(|l| format!("[{:.2}] {}", l.y_ratio, l.text))
            .collect();
        let preview_msg = if top_preview.is_empty() {
            "aucun texte OCR lisible".to_string()
        } else {
            top_preview.join(" | ")
        };
        return WellOfSoulsScanResult {
            detected: false,
            mod_lines: Vec::new(),
            well_panel_rect: Some(well_panel_rect),
            hud_viewport: Some(hud_viewport),
            raw_ocr_lines: raw_lines,
            reason: Some(format!(
                "Panneau Well of Souls non confirmé (yRatio < {HEADER_Y_MAX:.2} sans WELL/SOUL et pas de CONFIRM >= {CONFIRM_Y_MIN:.2}; OCR: {preview_msg})."
            )),
        };
    }

    let mod_lines = cluster_well_choice_blocks(&filtered_candidates);

    let reason = if mod_lines.is_empty() {
        Some("Panneau Well of Souls détecté mais aucun choix d'affixe lisible (cliquez sur Reveal ?).".to_string())
    } else {
        None
    };

    WellOfSoulsScanResult {
        detected: true,
        mod_lines,
        well_panel_rect: Some(well_panel_rect),
        hud_viewport: Some(hud_viewport),
        raw_ocr_lines: raw_lines,
        reason,
    }
}

/// Pure parser taking OCR lines with pixel bounding rectangles from the Well of Souls crop
/// and extracting confirmation of `"WELL OF SOULS"` + up to 3 vertically clustered multi-line choices.
pub fn extract_well_of_souls_from_ocr_rects(
    rects: &[OcrLineRect],
    img_w: f64,
    img_h: f64,
    well_panel_rect: WindowRect,
    hud_viewport: WindowRect,
) -> WellOfSoulsScanResult {
    let safe_w = img_w.max(1.0);
    let safe_h = img_h.max(1.0);

    let mut raw_lines: Vec<OcrLineInfo> = Vec::with_capacity(rects.len());
    let mut candidates: Vec<ChoiceLineCandidate> = Vec::with_capacity(rects.len());

    for r in rects {
        let cleaned = r.text.split_whitespace().collect::<Vec<_>>().join(" ");
        if cleaned.is_empty() {
            continue;
        }
        let y_top = (r.y / safe_h).clamp(0.0, 1.0);
        let y_bot = ((r.y + r.height) / safe_h).clamp(0.0, 1.0);
        let y_center = ((y_top + y_bot) * 0.5).clamp(0.0, 1.0);
        let x_left = (r.x / safe_w).clamp(0.0, 1.0);
        let x_center = ((r.x + r.width * 0.5) / safe_w).clamp(0.0, 1.0);
        let height = (r.height / safe_h).clamp(0.0, 1.0);

        raw_lines.push(OcrLineInfo {
            text: cleaned.clone(),
            y_ratio: y_center,
            x_ratio: x_left,
        });
        candidates.push(ChoiceLineCandidate {
            text: cleaned,
            y_center,
            y_top: Some(y_top),
            y_bottom: Some(y_bot),
            height: if height > 0.0 { Some(height) } else { None },
            x_left,
            x_center: Some(x_center),
        });
    }

    raw_lines.sort_by(|a, b| {
        a.y_ratio
            .partial_cmp(&b.y_ratio)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| {
                a.x_ratio
                    .partial_cmp(&b.x_ratio)
                    .unwrap_or(std::cmp::Ordering::Equal)
            })
    });

    extract_well_of_souls_from_candidates(raw_lines, candidates, well_panel_rect, hud_viewport)
}

/// Pure parser taking OCR lines (sorted or unsorted) from the Well of Souls crop
/// and extracting confirmation of `"WELL OF SOULS"` + up to 3 merged affix choice blocks.
pub fn extract_well_of_souls_from_ocr_lines(
    lines: &[OcrLineInfo],
    well_panel_rect: WindowRect,
    hud_viewport: WindowRect,
) -> WellOfSoulsScanResult {
    let mut sorted = lines.to_vec();
    sorted.sort_by(|a, b| {
        a.y_ratio
            .partial_cmp(&b.y_ratio)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| {
                a.x_ratio
                    .partial_cmp(&b.x_ratio)
                    .unwrap_or(std::cmp::Ordering::Equal)
            })
    });

    let candidates: Vec<ChoiceLineCandidate> = sorted
        .iter()
        .filter_map(|l| {
            let cleaned = l.text.split_whitespace().collect::<Vec<_>>().join(" ");
            if cleaned.is_empty() {
                return None;
            }
            Some(ChoiceLineCandidate {
                text: cleaned,
                y_center: l.y_ratio,
                y_top: None,
                y_bottom: None,
                height: None,
                x_left: l.x_ratio,
                x_center: None,
            })
        })
        .collect();

    extract_well_of_souls_from_candidates(sorted, candidates, well_panel_rect, hud_viewport)
}

#[cfg(windows)]
mod imp {
    use super::*;
    use std::ffi::c_void;
    use std::mem::size_of;

    use windows::core::HSTRING;
    use windows::Globalization::Language;
    use windows::Graphics::Imaging::{BitmapAlphaMode, BitmapPixelFormat, SoftwareBitmap};
    use windows::Media::Ocr::OcrEngine;
    use windows::Storage::Streams::DataWriter;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Gdi::{
        BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC,
        GetDIBits, ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
        HDC, HGDIOBJ, SRCCOPY,
    };

    struct ScreenDcGuard(HDC);
    impl Drop for ScreenDcGuard {
        fn drop(&mut self) {
            if !self.0.is_invalid() {
                unsafe {
                    let _ = ReleaseDC(HWND(std::ptr::null_mut()), self.0);
                }
            }
        }
    }

    struct MemDcGuard(HDC);
    impl Drop for MemDcGuard {
        fn drop(&mut self) {
            if !self.0.is_invalid() {
                unsafe {
                    let _ = DeleteDC(self.0);
                }
            }
        }
    }

    struct GdiObjGuard(HGDIOBJ);
    impl Drop for GdiObjGuard {
        fn drop(&mut self) {
            if !self.0.is_invalid() {
                unsafe {
                    let _ = DeleteObject(self.0);
                }
            }
        }
    }

    struct SelectedObjGuard {
        dc: HDC,
        prev: HGDIOBJ,
    }
    impl Drop for SelectedObjGuard {
        fn drop(&mut self) {
            if !self.dc.is_invalid() && !self.prev.is_invalid() {
                unsafe {
                    let _ = SelectObject(self.dc, self.prev);
                }
            }
        }
    }

    /// Captures the exact physical screen rectangle `rect` into an in-memory BGRA buffer via GDI (`BitBlt` + `GetDIBits`).
    pub fn capture_screen_rect_bgra(rect: WindowRect) -> Result<CapturedBitmap, String> {
        let w = rect.width();
        let h = rect.height();
        if w <= 0 || h <= 0 {
            return Err("Rectangle de capture Well of Souls vide.".to_string());
        }

        unsafe {
            let hdc_screen = GetDC(HWND(std::ptr::null_mut()));
            if hdc_screen.is_invalid() {
                return Err("GetDC(écran) a échoué.".to_string());
            }
            let _screen_guard = ScreenDcGuard(hdc_screen);

            let hdc_mem = CreateCompatibleDC(hdc_screen);
            if hdc_mem.is_invalid() {
                return Err("CreateCompatibleDC a échoué.".to_string());
            }
            let _mem_guard = MemDcGuard(hdc_mem);

            let hbmp = CreateCompatibleBitmap(hdc_screen, w, h);
            if hbmp.is_invalid() {
                return Err("CreateCompatibleBitmap a échoué.".to_string());
            }
            let _bmp_guard = GdiObjGuard(HGDIOBJ(hbmp.0));

            let prev_obj = SelectObject(hdc_mem, HGDIOBJ(hbmp.0));
            if prev_obj.is_invalid() {
                return Err("SelectObject a échoué.".to_string());
            }
            let _sel_guard = SelectedObjGuard {
                dc: hdc_mem,
                prev: prev_obj,
            };

            BitBlt(
                hdc_mem,
                0,
                0,
                w,
                h,
                hdc_screen,
                rect.left,
                rect.top,
                SRCCOPY,
            )
            .map_err(|e| format!("BitBlt a échoué: {e}"))?;

            let mut bmi = BITMAPINFO::default();
            bmi.bmiHeader = BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w,
                biHeight: -h, // top-down DIB
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                biSizeImage: 0,
                biXPelsPerMeter: 0,
                biYPelsPerMeter: 0,
                biClrUsed: 0,
                biClrImportant: 0,
            };

            let byte_len = (w as usize) * (h as usize) * 4;
            let mut bgra = vec![0u8; byte_len];

            let lines_copied = GetDIBits(
                hdc_mem,
                hbmp,
                0,
                h as u32,
                Some(bgra.as_mut_ptr() as *mut c_void),
                &mut bmi,
                DIB_RGB_COLORS,
            );
            if lines_copied == 0 {
                return Err("GetDIBits a échoué.".to_string());
            }

            // Ensure opaque alpha channel for WinRT SoftwareBitmap(Bgra8)
            for chunk in bgra.chunks_exact_mut(4) {
                chunk[3] = 255;
            }

            Ok(CapturedBitmap {
                width: w,
                height: h,
                bgra,
            })
        }
    }

    fn create_ocr_engine() -> Result<OcrEngine, String> {
        if let Ok(lang) = Language::CreateLanguage(&HSTRING::from("en-US")) {
            if let Ok(engine) = OcrEngine::TryCreateFromLanguage(&lang) {
                return Ok(engine);
            }
        }
        OcrEngine::TryCreateFromUserProfileLanguages()
            .map_err(|e| format!("Impossible d'initialiser Windows OcrEngine: {e}"))
    }

    /// Runs native Windows `Media.Ocr` on an in-memory BGRA bitmap and returns lines sorted top-to-bottom.
    pub fn ocr_bgra_bitmap(bitmap: &CapturedBitmap) -> Result<Vec<OcrLineInfo>, String> {
        if bitmap.width <= 0 || bitmap.height <= 0 || bitmap.bgra.is_empty() {
            return Err("Image OCR invalide ou vide.".to_string());
        }

        let writer = DataWriter::new().map_err(|e| format!("DataWriter::new: {e}"))?;
        writer
            .WriteBytes(&bitmap.bgra)
            .map_err(|e| format!("DataWriter::WriteBytes: {e}"))?;
        let buffer = writer
            .DetachBuffer()
            .map_err(|e| format!("DataWriter::DetachBuffer: {e}"))?;

        let software_bitmap = SoftwareBitmap::CreateCopyWithAlphaFromBuffer(
            &buffer,
            BitmapPixelFormat::Bgra8,
            bitmap.width,
            bitmap.height,
            BitmapAlphaMode::Ignore,
        )
        .map_err(|e| format!("SoftwareBitmap::CreateCopyWithAlphaFromBuffer: {e}"))?;

        let engine = create_ocr_engine()?;
        let async_op = engine
            .RecognizeAsync(&software_bitmap)
            .map_err(|e| format!("OcrEngine::RecognizeAsync: {e}"))?;
        let ocr_result = async_op
            .get()
            .map_err(|e| format!("OcrEngine::RecognizeAsync::get: {e}"))?;

        let lines_view = ocr_result
            .Lines()
            .map_err(|e| format!("OcrResult::Lines: {e}"))?;

        let img_w = bitmap.width as f64;
        let img_h = bitmap.height as f64;
        let mut out: Vec<OcrLineInfo> = Vec::with_capacity(lines_view.Size().unwrap_or(0) as usize);

        for line in lines_view {
            let text = line.Text().map(|s| s.to_string()).unwrap_or_default();
            if text.trim().is_empty() {
                continue;
            }

            let mut min_y = f64::INFINITY;
            let mut max_y = f64::NEG_INFINITY;
            let mut min_x = f64::INFINITY;

            if let Ok(words) = line.Words() {
                for word in words {
                    if let Ok(rect) = word.BoundingRect() {
                        let wy1 = rect.Y as f64;
                        let wy2 = (rect.Y + rect.Height) as f64;
                        let wx1 = rect.X as f64;
                        if wy1 < min_y {
                            min_y = wy1;
                        }
                        if wy2 > max_y {
                            max_y = wy2;
                        }
                        if wx1 < min_x {
                            min_x = wx1;
                        }
                    }
                }
            }

            let y_ratio = if min_y.is_finite() && max_y.is_finite() {
                (((min_y + max_y) * 0.5) / img_h).clamp(0.0, 1.0)
            } else {
                0.5
            };
            let x_ratio = if min_x.is_finite() {
                (min_x / img_w).clamp(0.0, 1.0)
            } else {
                0.0
            };

            out.push(OcrLineInfo {
                text,
                y_ratio,
                x_ratio,
            });
        }

        out.sort_by(|a, b| {
            a.y_ratio
                .partial_cmp(&b.y_ratio)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| {
                    a.x_ratio
                        .partial_cmp(&b.x_ratio)
                        .unwrap_or(std::cmp::Ordering::Equal)
                })
        });

        Ok(out)
    }

    /// Runs native Windows `Media.Ocr` on an in-memory BGRA bitmap and returns full OCR lines
    /// with pixel-accurate bounding rectangles (never splitting wide word gaps on the same line).
    pub fn ocr_bgra_bitmap_lines(bitmap: &CapturedBitmap) -> Result<Vec<OcrLineRect>, String> {
        if bitmap.width <= 0 || bitmap.height <= 0 || bitmap.bgra.is_empty() {
            return Err("Image OCR invalide ou vide.".to_string());
        }

        let writer = DataWriter::new().map_err(|e| format!("DataWriter::new: {e}"))?;
        writer
            .WriteBytes(&bitmap.bgra)
            .map_err(|e| format!("DataWriter::WriteBytes: {e}"))?;
        let buffer = writer
            .DetachBuffer()
            .map_err(|e| format!("DataWriter::DetachBuffer: {e}"))?;

        let software_bitmap = SoftwareBitmap::CreateCopyWithAlphaFromBuffer(
            &buffer,
            BitmapPixelFormat::Bgra8,
            bitmap.width,
            bitmap.height,
            BitmapAlphaMode::Ignore,
        )
        .map_err(|e| format!("SoftwareBitmap::CreateCopyWithAlphaFromBuffer: {e}"))?;

        let engine = create_ocr_engine()?;
        let async_op = engine
            .RecognizeAsync(&software_bitmap)
            .map_err(|e| format!("OcrEngine::RecognizeAsync: {e}"))?;
        let ocr_result = async_op
            .get()
            .map_err(|e| format!("OcrEngine::RecognizeAsync::get: {e}"))?;

        let lines_view = ocr_result
            .Lines()
            .map_err(|e| format!("OcrResult::Lines: {e}"))?;

        let mut out: Vec<OcrLineRect> = Vec::with_capacity(lines_view.Size().unwrap_or(0) as usize);

        for line in lines_view {
            let text = line.Text().map(|s| s.to_string()).unwrap_or_default();
            if text.trim().is_empty() {
                continue;
            }

            let mut min_x = f64::INFINITY;
            let mut max_x = f64::NEG_INFINITY;
            let mut min_y = f64::INFINITY;
            let mut max_y = f64::NEG_INFINITY;

            if let Ok(words) = line.Words() {
                for word in words {
                    if let Ok(rect) = word.BoundingRect() {
                        let wx1 = rect.X as f64;
                        let wx2 = (rect.X + rect.Width) as f64;
                        let wy1 = rect.Y as f64;
                        let wy2 = (rect.Y + rect.Height) as f64;
                        min_x = min_x.min(wx1);
                        max_x = max_x.max(wx2);
                        min_y = min_y.min(wy1);
                        max_y = max_y.max(wy2);
                    }
                }
            }

            if !min_x.is_finite() || !min_y.is_finite() {
                continue;
            }

            out.push(OcrLineRect {
                text,
                x: min_x,
                y: min_y,
                width: (max_x - min_x).max(0.0),
                height: (max_y - min_y).max(0.0),
            });
        }

        out.sort_by(|a, b| {
            let cy_a = a.y + a.height * 0.5;
            let cy_b = b.y + b.height * 0.5;
            cy_a.partial_cmp(&cy_b)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| a.x.partial_cmp(&b.x).unwrap_or(std::cmp::Ordering::Equal))
        });

        Ok(out)
    }

    /// Runs native Windows `Media.Ocr` on an in-memory BGRA bitmap and returns line/word segments
    /// with pixel-accurate bounding rectangles relative to the capture origin.
    pub fn ocr_bgra_bitmap_rects(bitmap: &CapturedBitmap) -> Result<Vec<OcrLineRect>, String> {
        ocr_bgra_bitmap_rects_with_gap(bitmap, 24.0)
    }

    /// Variant accepting a custom max horizontal word-merge gap (e.g. `48.0` for 2x upscaled bitmaps).
    pub fn ocr_bgra_bitmap_rects_with_gap(
        bitmap: &CapturedBitmap,
        max_word_gap_px: f64,
    ) -> Result<Vec<OcrLineRect>, String> {
        if bitmap.width <= 0 || bitmap.height <= 0 || bitmap.bgra.is_empty() {
            return Err("Image OCR invalide ou vide.".to_string());
        }

        let writer = DataWriter::new().map_err(|e| format!("DataWriter::new: {e}"))?;
        writer
            .WriteBytes(&bitmap.bgra)
            .map_err(|e| format!("DataWriter::WriteBytes: {e}"))?;
        let buffer = writer
            .DetachBuffer()
            .map_err(|e| format!("DataWriter::DetachBuffer: {e}"))?;

        let software_bitmap = SoftwareBitmap::CreateCopyWithAlphaFromBuffer(
            &buffer,
            BitmapPixelFormat::Bgra8,
            bitmap.width,
            bitmap.height,
            BitmapAlphaMode::Ignore,
        )
        .map_err(|e| format!("SoftwareBitmap::CreateCopyWithAlphaFromBuffer: {e}"))?;

        let engine = create_ocr_engine()?;
        let async_op = engine
            .RecognizeAsync(&software_bitmap)
            .map_err(|e| format!("OcrEngine::RecognizeAsync: {e}"))?;
        let ocr_result = async_op
            .get()
            .map_err(|e| format!("OcrEngine::RecognizeAsync::get: {e}"))?;

        let lines_view = ocr_result
            .Lines()
            .map_err(|e| format!("OcrResult::Lines: {e}"))?;

        let mut out: Vec<OcrLineRect> = Vec::new();

        for line in lines_view {
            let fallback_text = line.Text().map(|s| s.to_string()).unwrap_or_default();
            if fallback_text.trim().is_empty() {
                continue;
            }

            let mut word_items: Vec<(String, f64, f64, f64, f64)> = Vec::new();
            if let Ok(words) = line.Words() {
                for word in words {
                    let wt = word.Text().map(|s| s.to_string()).unwrap_or_default();
                    let trimmed = wt.trim();
                    if trimmed.is_empty() {
                        continue;
                    }
                    if let Ok(rect) = word.BoundingRect() {
                        word_items.push((
                            trimmed.to_string(),
                            rect.X as f64,
                            rect.Y as f64,
                            rect.Width as f64,
                            rect.Height as f64,
                        ));
                    }
                }
            }

            if word_items.is_empty() {
                continue;
            }

            word_items.sort_by(|a, b| a.1.partial_cmp(&b.1).unwrap_or(std::cmp::Ordering::Equal));

            let mut cur_text = word_items[0].0.clone();
            let mut cur_x1 = word_items[0].1;
            let mut cur_y1 = word_items[0].2;
            let mut cur_x2 = word_items[0].1 + word_items[0].3;
            let mut cur_y2 = word_items[0].2 + word_items[0].4;

            for (wt, wx, wy, ww, wh) in word_items.into_iter().skip(1) {
                let gap = wx - cur_x2;
                if gap <= max_word_gap_px {
                    cur_text.push(' ');
                    cur_text.push_str(&wt);
                    cur_x2 = cur_x2.max(wx + ww);
                    cur_y1 = cur_y1.min(wy);
                    cur_y2 = cur_y2.max(wy + wh);
                } else {
                    out.push(OcrLineRect {
                        text: cur_text,
                        x: cur_x1,
                        y: cur_y1,
                        width: (cur_x2 - cur_x1).max(0.0),
                        height: (cur_y2 - cur_y1).max(0.0),
                    });
                    cur_text = wt;
                    cur_x1 = wx;
                    cur_y1 = wy;
                    cur_x2 = wx + ww;
                    cur_y2 = wy + wh;
                }
            }

            out.push(OcrLineRect {
                text: cur_text,
                x: cur_x1,
                y: cur_y1,
                width: (cur_x2 - cur_x1).max(0.0),
                height: (cur_y2 - cur_y1).max(0.0),
            });
        }

        out.sort_by(|a, b| {
            a.y.partial_cmp(&b.y)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| a.x.partial_cmp(&b.x).unwrap_or(std::cmp::Ordering::Equal))
        });

        Ok(out)
    }

    fn run_bw_orderbook_band(
        bitmap: &CapturedBitmap,
        crop: (i32, i32, i32, i32),
        max_image_dim: i32,
    ) -> Result<Vec<OcrLineRect>, String> {
        let sub = crop_bgra_bitmap(bitmap, crop.0, crop.1, crop.2, crop.3)
            .ok_or_else(|| "Sous-zone OCR vide.".to_string())?;
        let scale = compute_safe_ocr_scale(sub.width, sub.height, max_image_dim, 3.0);
        let enhanced = upscale_invert_bw_for_ocr(&sub, scale);
        let gap_px = (20.0 * scale as f64).max(20.0);
        let raw_lines = ocr_bgra_bitmap_rects_with_gap(&enhanced, gap_px)?;
        let ox = crop.0 as f64;
        let oy = crop.1 as f64;
        let inv_scale = 1.0 / scale as f64;
        Ok(raw_lines
            .into_iter()
            .map(|l| OcrLineRect {
                text: l.text,
                x: ox + l.x * inv_scale,
                y: oy + l.y * inv_scale,
                width: l.width * inv_scale,
                height: l.height * inv_scale,
            })
            .collect())
    }

    pub fn ocr_max_image_dim() -> i32 {
        OcrEngine::MaxImageDimension()
            .map(|v| v as i32)
            .unwrap_or(2400)
            .min(2400)
            .max(200)
    }

    /// Two-pass OCR for Currency Exchange fallback:
    /// - Pass 1 (1x) scans the whole proportional capture quickly (preserving `I WANT`, `I HAVE`,
    ///   and light-beige `AVAILABLE TRADES` / `COMPETING TRADES` title banners).
    /// - Pass 2 (inverted black-on-white contrast stretch, dynamically scaled <= `OcrEngine::MaxImageDimension`)
    ///   runs ONLY on the dark data bands strictly below `AVAILABLE` / `COMPETING`.
    /// - Never fails the overall capture if Pass 2 errors or returns fewer numeric digits than Pass 1;
    ///   returns `(lines, optional_debug_note)`.
    pub fn ocr_orderbook_two_pass(
        bitmap: &CapturedBitmap,
        win_w: i32,
        win_h: i32,
    ) -> Result<(Vec<OcrLineRect>, Option<String>), String> {
        let mut lines = ocr_bgra_bitmap_rects_with_gap(bitmap, 24.0)?;
        let Some(book_crop) = find_orderbook_pass2_crop(&lines, bitmap.width, bitmap.height, win_w, win_h) else {
            return Ok((lines, None));
        };

        let max_dim = OcrEngine::MaxImageDimension()
            .map(|v| v as i32)
            .unwrap_or(2400)
            .min(2400)
            .max(200);

        let data_bands = find_orderbook_data_bands(&lines, book_crop, win_h);
        if data_bands.is_empty() {
            return Ok((lines, Some("pass2 ignorée (aucune bande sombre détectée)".to_string())));
        }

        let mut notes: Vec<String> = Vec::new();
        for band in data_bands {
            let p1_digits = {
                let x1 = band.0 as f64 - 2.0;
                let y1 = band.1 as f64 - 2.0;
                let x2 = (band.0 + band.2) as f64 + 2.0;
                let y2 = (band.1 + band.3) as f64 + 2.0;
                let in_band: Vec<OcrLineRect> = lines
                    .iter()
                    .filter(|s| {
                        s.x >= x1 && s.x + s.width <= x2 && s.y >= y1 && s.y + s.height <= y2
                    })
                    .cloned()
                    .collect();
                count_digit_chars(&in_band)
            };

            match run_bw_orderbook_band(bitmap, band, max_dim) {
                Ok(p2_lines) => {
                    let p2_digits = count_digit_chars(&p2_lines);
                    if !p2_lines.is_empty() && p2_digits >= p1_digits {
                        eprintln!(
                            "[CurrencyOCR] pass2 BW band=({},{},{}x{}) segments={} digits={}->{}",
                            band.0,
                            band.1,
                            band.2,
                            band.3,
                            p2_lines.len(),
                            p1_digits,
                            p2_digits
                        );
                        lines = merge_ocr_region_lines(lines, p2_lines, band);
                    } else {
                        notes.push(format!(
                            "bande {}..{} conservée en P1 (digits P1={} P2={})",
                            band.1,
                            band.1 + band.3,
                            p1_digits,
                            p2_digits
                        ));
                    }
                }
                Err(err) => {
                    eprintln!("[CurrencyOCR] pass2 fallback (band error): {err}");
                    notes.push(format!("pass2 fallback: {err}"));
                }
            }
        }

        let debug_note = if notes.is_empty() {
            None
        } else {
            Some(notes.join(" | "))
        };
        Ok((lines, debug_note))
    }
}

#[cfg(not(windows))]
mod imp {
    use super::*;

    pub fn capture_screen_rect_bgra(_rect: WindowRect) -> Result<CapturedBitmap, String> {
        Err("Capture GDI non supportée hors Windows.".to_string())
    }

    pub fn ocr_bgra_bitmap(_bitmap: &CapturedBitmap) -> Result<Vec<OcrLineInfo>, String> {
        Err("OCR Windows non supporté hors Windows.".to_string())
    }

    pub fn ocr_bgra_bitmap_lines(_bitmap: &CapturedBitmap) -> Result<Vec<OcrLineRect>, String> {
        Err("OCR Windows non supporté hors Windows.".to_string())
    }

    pub fn ocr_bgra_bitmap_rects(_bitmap: &CapturedBitmap) -> Result<Vec<OcrLineRect>, String> {
        Err("OCR Windows non supporté hors Windows.".to_string())
    }

    pub fn ocr_bgra_bitmap_rects_with_gap(
        _bitmap: &CapturedBitmap,
        _max_word_gap_px: f64,
    ) -> Result<Vec<OcrLineRect>, String> {
        Err("OCR Windows non supporté hors Windows.".to_string())
    }

    pub fn ocr_max_image_dim() -> i32 {
        2400
    }

    pub fn ocr_max_image_dim() -> i32 {
        2400
    }

    pub fn ocr_orderbook_two_pass(
        _bitmap: &CapturedBitmap,
        _win_w: i32,
        _win_h: i32,
    ) -> Result<(Vec<OcrLineRect>, Option<String>), String> {
        Err("OCR Windows non supporté hors Windows.".to_string())
    }
}

pub use imp::{
    capture_screen_rect_bgra, ocr_bgra_bitmap, ocr_bgra_bitmap_lines, ocr_bgra_bitmap_rects,
    ocr_bgra_bitmap_rects_with_gap, ocr_max_image_dim, ocr_orderbook_two_pass,
};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_16_9_hud_viewport_for_standard_and_ultrawide() {
        let std_1080 = WindowRect {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1080,
        };
        assert_eq!(compute_hud_viewport(std_1080), std_1080);

        let uw_3440 = WindowRect {
            left: 0,
            top: 0,
            right: 3440,
            bottom: 1440,
        };
        let hud = compute_hud_viewport(uw_3440);
        // 1440 * 16 / 9 = 2560, centered in 3440 -> left = 440, right = 3000
        assert_eq!(hud.width(), 2560);
        assert_eq!(hud.left, 440);
        assert_eq!(hud.right, 3000);
        assert_eq!(hud.height(), 1440);
    }

    #[test]
    fn checks_well_slot_and_proximity_bounds() {
        let hud = WindowRect {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1080,
        };
        // Center of Well of Souls item slot (~0.355, 0.32)
        assert!(is_in_well_item_slot(hud, 680, 345));
        assert!(is_near_well_item_slot(hud, 680, 345));

        // Near edge of slot (0.27, 0.45): outside strict slot, inside proximity check
        assert!(!is_in_well_item_slot(hud, 518, 486));
        assert!(is_near_well_item_slot(hud, 518, 486));

        // Inventory area on the right (x=0.80) -> outside both
        assert!(!is_in_well_item_slot(hud, 1536, 400));
        assert!(!is_near_well_item_slot(hud, 1536, 400));
    }

    #[test]
    fn computes_well_panel_rect_and_non_overlapping_overlay_position() {
        let hud = WindowRect {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1080,
        };
        let well_rect = compute_well_panel_rect(hud);
        assert_eq!(well_rect.left, 422);
        assert_eq!(well_rect.right, 950);
        assert_eq!(well_rect.top, 173);
        assert_eq!(well_rect.bottom, 832);

        let (ox, oy) = compute_well_overlay_position(well_rect, 520, 620, Some(hud), Some(hud));
        assert_eq!(ox, 964); // well_rect.right (950) + 14px
        assert_eq!(oy, 173); // aligned with well_rect.top
        assert!(ox > well_rect.right);
        assert!(ox + 520 <= 1920 - 12);

        // Narrow screen fallback: clamps before overflowing right edge
        let small = WindowRect {
            left: 0,
            top: 0,
            right: 1280,
            bottom: 720,
        };
        let small_well = compute_well_panel_rect(small);
        let (sx, sy) =
            compute_well_overlay_position(small_well, 680, 500, Some(small), Some(small));
        assert_eq!(sx, 1280 - 680 - 12);
        assert!(sy + 500 <= 720 - 12);
    }

    #[test]
    fn extracts_three_choices_merging_wrapped_lines_and_ignoring_confirm() {
        let hud = WindowRect {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1080,
        };
        let panel = compute_well_panel_rect(hud);

        let ocr_lines = vec![
            OcrLineInfo {
                text: "WELL OF SOULS".to_string(),
                y_ratio: 0.08,
                x_ratio: 0.3,
            },
            OcrLineInfo {
                text: "Foe Coil".to_string(),
                y_ratio: 0.25,
                x_ratio: 0.4,
            },
            OcrLineInfo {
                text: "+42 to maximum Life".to_string(),
                y_ratio: 0.48,
                x_ratio: 0.15,
            },
            // Wrapped 2-line choice (vertical gap 0.035 <= 0.045)
            OcrLineInfo {
                text: "Adds 1 to 23 Lightning".to_string(),
                y_ratio: 0.61,
                x_ratio: 0.15,
            },
            OcrLineInfo {
                text: "Damage to Attacks".to_string(),
                y_ratio: 0.645,
                x_ratio: 0.2,
            },
            // Noise outside button band or near horizontal edges -> must be ignored
            OcrLineInfo {
                text: "Buyout 3j".to_string(),
                y_ratio: 0.35,
                x_ratio: 0.90,
            },
            OcrLineInfo {
                text: "Edge noise".to_string(),
                y_ratio: 0.70,
                x_ratio: 0.98,
            },
            OcrLineInfo {
                text: "+44 to Evasion Rating".to_string(),
                y_ratio: 0.77,
                x_ratio: 0.15,
            },
            OcrLineInfo {
                text: "CONFIRM".to_string(),
                y_ratio: 0.85,
                x_ratio: 0.35,
            },
        ];

        let parsed = extract_well_of_souls_from_ocr_lines(&ocr_lines, panel, hud);
        assert!(parsed.detected);
        assert_eq!(
            parsed.mod_lines,
            vec![
                "+42 to maximum Life".to_string(),
                "Adds 1 to 23 Lightning Damage to Attacks".to_string(),
                "+44 to Evasion Rating".to_string(),
            ]
        );
    }

    #[test]
    fn accepts_well_header_up_to_y_ratio_026_and_ocr_confusions() {
        let hud = WindowRect {
            left: 0,
            top: 0,
            right: 2560,
            bottom: 1440,
        };
        let panel = compute_well_panel_rect(hud);

        let ocr_lines = vec![
            OcrLineInfo {
                text: "THE WELL 0F S0ULS".to_string(),
                y_ratio: 0.22,
                x_ratio: 0.28,
            },
            OcrLineInfo {
                text: "+42 to maximum Life".to_string(),
                y_ratio: 0.50,
                x_ratio: 0.20,
            },
        ];

        let parsed = extract_well_of_souls_from_ocr_lines(&ocr_lines, panel, hud);
        assert!(parsed.detected);
        assert_eq!(parsed.mod_lines, vec!["+42 to maximum Life".to_string()]);
    }

    #[test]
    fn detects_well_when_poe2_tooltip_truncates_or_covers_header_with_confirm_and_choices() {
        let hud = WindowRect {
            left: 0,
            top: 0,
            right: 2560,
            bottom: 1440,
        };
        let panel = compute_well_panel_rect(hud);

        // Case 1: "THE WELL OF SO" truncated by hovered item tooltip + 3 affixes + CONFIRM
        let truncated_header_lines = vec![
            OcrLineInfo {
                text: "THE WELL OF SO".to_string(),
                y_ratio: 0.12,
                x_ratio: 0.25,
            },
            OcrLineInfo {
                text: "+42 to maximum Life".to_string(),
                y_ratio: 0.48,
                x_ratio: 0.20,
            },
            OcrLineInfo {
                text: "Adds 1 to 23 Lightning Damage to Attacks".to_string(),
                y_ratio: 0.62,
                x_ratio: 0.15,
            },
            OcrLineInfo {
                text: "+44 to Evasion Rating".to_string(),
                y_ratio: 0.76,
                x_ratio: 0.20,
            },
            OcrLineInfo {
                text: "CONFIRM".to_string(),
                y_ratio: 0.90,
                x_ratio: 0.35,
            },
        ];

        let res_truncated =
            extract_well_of_souls_from_ocr_lines(&truncated_header_lines, panel, hud);
        assert!(res_truncated.detected);
        assert_eq!(res_truncated.mod_lines.len(), 3);

        // Case 2: Header completely covered by tooltip, only 3 affixes + CONFIRM visible
        let hidden_header_lines = vec![
            OcrLineInfo {
                text: "Foe Coil".to_string(),
                y_ratio: 0.10,
                x_ratio: 0.40,
            },
            OcrLineInfo {
                text: "+42 to maximum Life".to_string(),
                y_ratio: 0.48,
                x_ratio: 0.20,
            },
            OcrLineInfo {
                text: "Adds 1 to 23 Lightning Damage to Attacks".to_string(),
                y_ratio: 0.62,
                x_ratio: 0.15,
            },
            OcrLineInfo {
                text: "+44 to Evasion Rating".to_string(),
                y_ratio: 0.76,
                x_ratio: 0.20,
            },
            OcrLineInfo {
                text: "C0NF1RM".to_string(),
                y_ratio: 0.90,
                x_ratio: 0.35,
            },
        ];

        let res_hidden = extract_well_of_souls_from_ocr_lines(&hidden_header_lines, panel, hud);
        assert!(res_hidden.detected);
        assert_eq!(res_hidden.mod_lines.len(), 3);
    }

    #[test]
    fn clusters_six_line_time_lost_emerald_choices_starting_near_left_edge() {
        let hud = WindowRect {
            left: 0,
            top: 0,
            right: 2560,
            bottom: 1440,
        };
        let panel = compute_well_panel_rect(hud);
        let ocr_crop = compute_well_ocr_crop_rect(hud);
        // OCR crop keeps exact vertical bounds and pads slightly left/right
        assert_eq!(ocr_crop.top, panel.top);
        assert_eq!(ocr_crop.bottom, panel.bottom);
        assert!(ocr_crop.left < panel.left);
        assert!(ocr_crop.right > panel.right);

        let w = ocr_crop.width() as f64;
        let h = ocr_crop.height() as f64;
        let line_h = 24.0;

        // Exact 1440p layout of Fulgent Joy (Time-Lost Emerald) where line 1 of every choice
        // starts very close to the left border (`x ~ 0.02 < 0.04`) and wraps onto 2 lines
        // (~32px center-to-center intra-choice, ~110px inter-choice).
        let rects = vec![
            OcrLineRect {
                text: "THE WELL OF SOULS".to_string(),
                x: w * 0.24,
                y: h * 0.06,
                width: w * 0.52,
                height: 30.0,
            },
            OcrLineRect {
                text: "ALT INSPECT".to_string(),
                x: w * 0.62,
                y: h * 0.39,
                width: w * 0.20,
                height: 20.0,
            },
            // Choice 1 (2 lines)
            OcrLineRect {
                text: "NOTABLE PASSIVE SKILLS IN RADIUS ALSO GRANT HAZARDS".to_string(),
                x: w * 0.02,
                y: h * 0.455,
                width: w * 0.94,
                height: line_h,
            },
            OcrLineRect {
                text: "HAVE 3% SURPASSING CHANCE TO REARM".to_string(),
                x: w * 0.14,
                y: h * 0.455 + 32.0,
                width: w * 0.72,
                height: line_h,
            },
            // Choice 2 (2 lines)
            OcrLineRect {
                text: "NOTABLE PASSIVE SKILLS IN RADIUS ALSO GRANT 8%".to_string(),
                x: w * 0.025,
                y: h * 0.585,
                width: w * 0.93,
                height: line_h,
            },
            OcrLineRect {
                text: "INCREASED CRITICAL DAMAGE BONUS".to_string(),
                x: w * 0.17,
                y: h * 0.585 + 32.0,
                width: w * 0.66,
                height: line_h,
            },
            // Choice 3 (2 lines)
            OcrLineRect {
                text: "NOTABLE PASSIVE SKILLS IN RADIUS ALSO GRANT MANA".to_string(),
                x: w * 0.02,
                y: h * 0.715,
                width: w * 0.94,
                height: line_h,
            },
            OcrLineRect {
                text: "FLASKS GAIN 0.1 CHARGES PER SECOND".to_string(),
                x: w * 0.15,
                y: h * 0.715 + 32.0,
                width: w * 0.70,
                height: line_h,
            },
            OcrLineRect {
                text: "CONFIRM".to_string(),
                x: w * 0.36,
                y: h * 0.87,
                width: w * 0.28,
                height: 28.0,
            },
        ];

        let parsed = extract_well_of_souls_from_ocr_rects(&rects, w, h, panel, hud);
        assert!(parsed.detected);
        assert_eq!(
            parsed.mod_lines,
            vec![
                "NOTABLE PASSIVE SKILLS IN RADIUS ALSO GRANT HAZARDS HAVE 3% SURPASSING CHANCE TO REARM".to_string(),
                "NOTABLE PASSIVE SKILLS IN RADIUS ALSO GRANT 8% INCREASED CRITICAL DAMAGE BONUS".to_string(),
                "NOTABLE PASSIVE SKILLS IN RADIUS ALSO GRANT MANA FLASKS GAIN 0.1 CHARGES PER SECOND".to_string(),
            ]
        );
    }

    #[test]
    fn rejects_panel_without_well_of_souls_header() {
        let hud = WindowRect {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1080,
        };
        let panel = compute_well_panel_rect(hud);

        let ocr_lines = vec![
            OcrLineInfo {
                text: "CURRENCY STASH".to_string(),
                y_ratio: 0.08,
                x_ratio: 0.2,
            },
            OcrLineInfo {
                text: "+42 to maximum Life".to_string(),
                y_ratio: 0.50,
                x_ratio: 0.2,
            },
        ];

        let parsed = extract_well_of_souls_from_ocr_lines(&ocr_lines, panel, hud);
        assert!(!parsed.detected);
        assert!(parsed.mod_lines.is_empty());
    }

    #[test]
    fn orderbook_ocr_crop_centers_and_clamps_to_game_rect() {
        // 1440p test: cursor in left half (PoE2 Currency Exchange) -> left edge anchored to game_rect.left
        // width = max(640 + 0.30*2560 = 1408, 0.52*2560 = 1331) = 1408 (excludes Inventory/Well on right!)
        let game_1440 = WindowRect {
            left: 0,
            top: 0,
            right: 2560,
            bottom: 1440,
        };
        let exch = compute_orderbook_ocr_crop(game_1440, 640, 420).expect("crop should be valid");
        assert_eq!(exch.left, 0);
        assert_eq!(exch.right, 1408);
        assert_eq!(exch.top, 420 - 230);
        assert_eq!(exch.bottom, 420 + 979);
        assert_eq!(exch.height(), 1209);

        // Even closer to left edge (300px) -> width still >= 0.52 * winW (1331px) to include `I HAVE`
        let near_left = compute_orderbook_ocr_crop(game_1440, 300, 420).expect("left crop valid");
        assert_eq!(near_left.left, 0);
        assert_eq!(near_left.right, 1331);

        // Cursor on right half (>= 0.55 * winW) -> symmetric proportional crop clamped to game_rect
        let right_side = compute_orderbook_ocr_crop(game_1440, 1800, 420).expect("right crop valid");
        assert_eq!(right_side.left, 1800 - 1024);
        assert_eq!(right_side.right, 2560);

        // Near top-left corner in 1080p: clamped cleanly while preserving exact relative cursor coordinates
        let game_1080 = WindowRect {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1080,
        };
        let edge = compute_orderbook_ocr_crop(game_1080, 100, 40).expect("edge crop should be valid");
        assert_eq!(edge.left, 0);
        assert_eq!(edge.top, 0);
        assert_eq!(edge.right, (1920.0_f64 * 0.52).round() as i32);
        assert_eq!(edge.bottom, 40 + 734);
        assert_eq!(100 - edge.left, 100);
        assert_eq!(40 - edge.top, 40);
    }

    #[test]
    fn upscale_2x_contrast_and_pass2_crop_helpers_work() {
        // Dark brown background (30,24,18) with light beige glyph pixel (210,195,165)
        let mut bgra = vec![0u8; 4 * 4 * 4];
        for px in bgra.chunks_exact_mut(4) {
            px[0] = 18;
            px[1] = 24;
            px[2] = 30;
            px[3] = 255;
        }
        let glyph = (1 * 4 + 2) * 4;
        bgra[glyph] = 165;
        bgra[glyph + 1] = 195;
        bgra[glyph + 2] = 210;
        let bmp = CapturedBitmap {
            width: 4,
            height: 4,
            bgra,
        };
        let enh = upscale_2x_contrast_enhance(&bmp);
        assert_eq!(enh.width, 8);
        assert_eq!(enh.height, 8);
        assert_eq!(enh.bgra.len(), 8 * 8 * 4);
        // Background stays dark and glyph pixel pops close to white
        assert!(enh.bgra[0] < 40);
        let max_l = enh.bgra.chunks_exact(4).map(|p| p[0]).max().unwrap_or(0);
        assert!(max_l > 220);

        let lines = vec![
            OcrLineRect {
                text: "I WANT".to_string(),
                x: 80.0,
                y: 40.0,
                width: 80.0,
                height: 20.0,
            },
            OcrLineRect {
                text: "AVAILABLE".to_string(),
                x: 600.0,
                y: 120.0,
                width: 110.0,
                height: 20.0,
            },
            OcrLineRect {
                text: "TRADES".to_string(),
                x: 720.0,
                y: 120.0,
                width: 80.0,
                height: 20.0,
            },
        ];
        let crop = find_orderbook_pass2_crop(&lines, 1600, 1000, 2560, 1440)
            .expect("should detect central orderbook column");
        assert!(crop.0 > 200);
        assert!(crop.0 + crop.2 < 1400);
        assert!(crop.1 < 120);
        // Height capped strictly to useful orderbook (no 500px of empty parchment below)
        assert!(crop.1 + crop.3 < 1000);

        // Verify safe OCR scale caps a tall 320x1050 crop strictly <= 2400px (under 2600px MaxImageDimension)
        let scale = compute_safe_ocr_scale(320, 1050, 2600, 3.0);
        assert!(scale >= 1.0 && scale < 3.0);
        assert!((1050.0 * scale).round() <= 2400.0);
        assert!((320.0 * scale).round() <= 2400.0);

        // Verify 3x black-on-white inversion maps dark background (30,24,18) -> white (255)
        // and light beige glyph (210,195,165) -> black (0)
        let bw = upscale_3x_invert_bw_for_ocr(&bmp);
        assert_eq!(bw.width, 12);
        assert_eq!(bw.height, 12);
        assert_eq!(bw.bgra[0], 255);
        let min_l = bw.bgra.chunks_exact(4).map(|p| p[0]).min().unwrap_or(255);
        assert_eq!(min_l, 0);

        // Verify `find_orderbook_data_bands` skips title banners so beige headers are never inverted
        let with_headers = vec![
            OcrLineRect {
                text: "AVAILABLE TRADES".to_string(),
                x: 600.0,
                y: 120.0,
                width: 200.0,
                height: 22.0,
            },
            OcrLineRect {
                text: "1.50 : 1".to_string(),
                x: 600.0,
                y: 180.0,
                width: 80.0,
                height: 18.0,
            },
            OcrLineRect {
                text: "COMPETING TRADES".to_string(),
                x: 600.0,
                y: 340.0,
                width: 204.0,
                height: 22.0,
            },
        ];
        let bands = find_orderbook_data_bands(&with_headers, (580, 100, 260, 600), 1440);
        assert_eq!(bands.len(), 2);
        assert!(bands[0].1 >= 144); // strictly below AVAILABLE TRADES (120+22=142)
        assert!(bands[0].1 + bands[0].3 <= 336); // strictly above COMPETING TRADES (340)
        assert!(bands[1].1 >= 364); // strictly below COMPETING TRADES (340+22=362)

        // Verify `merge_ocr_region_lines` preserves Pass 1 headers if Pass 2 dropped them
        let merged = merge_ocr_region_lines(
            with_headers.clone(),
            vec![OcrLineRect {
                text: "1.50 : 1".to_string(),
                x: 600.0,
                y: 180.0,
                width: 80.0,
                height: 18.0,
            }],
            (580, 100, 260, 600),
        );
        assert!(merged.iter().any(|s| s.text == "AVAILABLE TRADES"));
        assert!(merged.iter().any(|s| s.text == "COMPETING TRADES"));

        // Verify `find_orderbook_pass2_crop` strictly stops at `I HAVE.x - 12px`
        let with_have = vec![
            lines[0].clone(),
            lines[1].clone(),
            lines[2].clone(),
            OcrLineRect {
                text: "Stock".to_string(),
                x: 860.0,
                y: 145.0,
                width: 60.0,
                height: 18.0,
            },
            OcrLineRect {
                text: "I HAVE".to_string(),
                x: 910.0,
                y: 40.0,
                width: 80.0,
                height: 20.0,
            },
        ];
        let clamped_crop = find_orderbook_pass2_crop(&with_have, 1600, 1000, 2560, 1440)
            .expect("should detect clamped crop");
        assert!(clamped_crop.0 + clamped_crop.2 <= 898);
    }

    #[test]
    fn pass2_crop_never_overlaps_perfect_exalted_or_exalted_orb_labels() {
        let lines = vec![
            OcrLineRect {
                text: "MARKET RATIO".to_string(),
                x: 780.0,
                y: 211.0,
                width: 120.0,
                height: 20.0,
            },
            OcrLineRect {
                text: "I HAVE".to_string(),
                x: 1135.0,
                y: 242.0,
                width: 70.0,
                height: 20.0,
            },
            OcrLineRect {
                text: "COMPETING TRADES".to_string(),
                x: 724.0,
                y: 281.0,
                width: 225.0,
                height: 18.0,
            },
            OcrLineRect {
                text: "Ratio".to_string(),
                x: 737.0,
                y: 313.0,
                width: 55.0,
                height: 18.0,
            },
            OcrLineRect {
                text: "Stock".to_string(),
                x: 857.0,
                y: 312.0,
                width: 55.0,
                height: 18.0,
            },
            OcrLineRect {
                text: "Perfect Exalted Orb".to_string(),
                x: 417.0,
                y: 298.0,
                width: 191.0,
                height: 19.0,
            },
            OcrLineRect {
                text: "Exalted Orb".to_string(),
                x: 1083.0,
                y: 298.0,
                width: 113.0,
                height: 19.0,
            },
        ];

        let crop = find_orderbook_pass2_crop(&lines, 1669, 1209, 2560, 1440)
            .expect("should detect COMPETING TRADES crop");
        let crop_r = crop.0 + crop.2;
        assert!(crop.0 > 608, "crop left {} must stay right of Perfect Exalted Orb (608)", crop.0);
        assert!(crop_r < 1083, "crop right {} must stay left of Exalted Orb (1083)", crop_r);

        // Even with a border-grazing segment, merge keeps both side currency labels intact
        let merged = merge_ocr_region_lines(lines, vec![], crop);
        assert!(merged.iter().any(|s| s.text == "Perfect Exalted Orb"));
        assert!(merged.iter().any(|s| s.text == "Exalted Orb"));
    }
}
