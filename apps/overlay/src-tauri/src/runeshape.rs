use serde::Serialize;

use crate::well_of_souls::{
    compute_hud_viewport, compute_safe_ocr_scale, crop_bgra_bitmap, CapturedBitmap, OcrLineInfo,
    OcrLineRect,
};
use crate::win32::WindowRect;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuneshapeScanEvent {
    pub detected: bool,
    pub lines: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub panel_rect: Option<WindowRect>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub scan_seq: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub header_text: Option<String>,
    pub raw_ocr_lines: Vec<OcrLineInfo>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

// Left-half capture bounds in normalized 16:9 HUD viewport coordinates.
// Strictly stays on the left half so a right-pinned overlay is never overlapped or hidden.
const RUNESHAPE_CROP_X_MIN: f64 = 0.0;
const RUNESHAPE_CROP_X_MAX: f64 = 0.50;
const RUNESHAPE_CROP_Y_MIN: f64 = 0.05;
const RUNESHAPE_CROP_Y_MAX: f64 = 0.94;

// Default fraction of the panel width skipped on the left to avoid rune glyphs when OCR anchors are sparse.
const DEFAULT_GLYPH_SKIP_FRACTION: f64 = 0.34;
const MIN_GLYPH_SKIP_FRACTION: f64 = 0.22;
const MAX_GLYPH_SKIP_FRACTION: f64 = 0.55;

/// Computes the left-half capture rectangle for the `Runeshape Combinations` book/panel.
/// Handles ultrawide monitors via the canonical 16:9 HUD viewport (anchored left when PoE2
/// opens left-hand UI panels, or centered if standard 16:9).
pub fn compute_runeshape_capture_rect(game_rect: WindowRect) -> WindowRect {
    let w = game_rect.width();
    let h = game_rect.height();
    if w <= 0 || h <= 0 {
        return game_rect;
    }

    let hud = compute_hud_viewport(game_rect);
    let base_left = if w as f64 / h as f64 > 1.85 {
        // Left-side panels in ultrawide PoE2 can sit closer to game_rect.left
        game_rect.left
    } else {
        hud.left
    };
    let span_w = hud.width() as f64;
    let span_h = hud.height() as f64;

    let left = (base_left + (span_w * RUNESHAPE_CROP_X_MIN).round() as i32).max(game_rect.left);
    let right = (base_left + (span_w * RUNESHAPE_CROP_X_MAX).round() as i32)
        .min(game_rect.left + w / 2)
        .max(left + 1);
    let top = (hud.top + (span_h * RUNESHAPE_CROP_Y_MIN).round() as i32).max(game_rect.top);
    let bottom = (hud.top + (span_h * RUNESHAPE_CROP_Y_MAX).round() as i32)
        .min(game_rect.bottom)
        .max(top + 1);

    WindowRect {
        left,
        top,
        right,
        bottom,
    }
}

fn normalize_ocr_upper(raw: &str) -> String {
    raw.chars()
        .map(|c| match c {
            '0' => 'O',
            '1' => 'I',
            '5' => 'S',
            '$' => 'S',
            _ if c.is_ascii_alphanumeric() => c.to_ascii_uppercase(),
            'é' | 'è' | 'ê' | 'ë' | 'É' | 'È' | 'Ê' | 'Ë' => 'E',
            'à' | 'â' | 'ä' | 'À' | 'Â' | 'Ä' => 'A',
            'î' | 'ï' | 'Î' | 'Ï' => 'I',
            'ô' | 'ö' | 'Ô' | 'Ö' => 'O',
            'ù' | 'û' | 'ü' | 'Ù' | 'Û' | 'Ü' => 'U',
            'ç' | 'Ç' => 'C',
            _ => ' ',
        })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

/// Returns `true` if the OCR line matches the `Runeshape Combinations` header (EN or FR),
/// tolerating common OCR micro-errors (`RUNE5HAPE`, `C0MB1NATIONS`, missing spaces, etc.).
pub fn is_runeshape_header(raw: &str) -> bool {
    let norm = normalize_ocr_upper(raw);
    if norm.is_empty() {
        return false;
    }
    let compact = norm.replace(' ', "");

    // EN primary matches
    if compact.contains("RUNESHAPE")
        || compact.contains("RUNESBAPE")
        || compact.contains("RUNESHAP")
        || compact.contains("RUNESHAPECOMB")
        || compact.contains("UNESHAPECOMBIN")
    {
        return true;
    }

    // EN combined tokens ("RUNE SHAPE", "COMBINATIONS")
    let has_rune = norm.contains("RUNE") || compact.contains("RUNIC") || compact.contains("RUNIQ");
    let has_shape = compact.contains("SHAPE") || compact.contains("5HAPE") || compact.contains("FORME");
    let has_comb = compact.contains("COMBINATION")
        || compact.contains("COMBLNATION")
        || compact.contains("COMBINAISON")
        || compact.contains("COMBLNAISON")
        || compact.contains("COMBINAT");

    if has_rune && (has_shape || has_comb) {
        return true;
    }

    // FR variants ("Combinaisons de Runeshape", "Combinaisons runiques", "Formes runiques")
    if (compact.contains("COMBINAISON") || compact.contains("FORMES"))
        && (compact.contains("RUNIQU") || compact.contains("RUNE"))
    {
        return true;
    }

    false
}

/// Fast check on any existing Pass 1 OCR segments (e.g. from pre-capture) to detect
/// whether a `Runeshape Combinations` header is already present.
pub fn find_runeshape_header_rect<'a>(lines: &'a [OcrLineRect]) -> Option<&'a OcrLineRect> {
    lines
        .iter()
        .filter(|l| is_runeshape_header(&l.text))
        .min_by(|a, b| a.y.partial_cmp(&b.y).unwrap_or(std::cmp::Ordering::Equal))
}

/// Detects whether a line looks like the start of a reward quantity (`3x ...`, `lx ...`, `Ix ...`, `1× ...`).
pub fn looks_like_reward_quantity_line(raw: &str) -> bool {
    let trimmed = raw
        .trim_start_matches(|c: char| !c.is_ascii_alphanumeric() && c != '|' && c != '×');
    let mut chars = trimmed.chars();
    let Some(first) = chars.next() else {
        return false;
    };
    let is_qty_lead = first.is_ascii_digit() || matches!(first, 'l' | 'I' | '|' | '!');
    if !is_qty_lead {
        return false;
    }
    // Consume remaining digits/lookalikes
    let mut rest = chars;
    for c in rest.by_ref() {
        if c.is_ascii_digit() || c.is_whitespace() {
            continue;
        }
        if matches!(c, 'x' | 'X' | '×') {
            return true;
        }
        return false;
    }
    false
}

fn looks_like_reward_keyword(raw: &str) -> bool {
    let upper = normalize_ocr_upper(raw);
    const KEYWORDS: &[&str] = &[
        "ORB",
        "GEM",
        "JEWELLER",
        "EXALTED",
        "DIVINE",
        "CHAOS",
        "REGAL",
        "VAAL",
        "ALCHEMY",
        "AUGMENTATION",
        "TRANSMUTATION",
        "ANNULMENT",
        "CHANCE",
        "PRISM",
        "SCRAP",
        "WHETSTONE",
        "BAUBLE",
        "ETCHER",
        "UNCUT",
        "SPIRIT",
        "SKILL",
        "SUPPORT",
        "ESSENCE",
        "OMEN",
        "RUNE",
        "CATALYST",
        "SPLINTER",
        "FRAGMENT",
        "KEY",
        "SHARD",
        "MIRROR",
    ];
    KEYWORDS.iter().any(|kw| upper.contains(kw))
}

/// Computes the parchment reward-text crop `(x, y, w, h)` strictly below the
/// `Runeshape Combinations` header and strictly **to the right of the rune glyphs**
/// on each parchment strip so glyphs never pollute OCR.
pub fn compute_parchment_text_crop(
    header: &OcrLineRect,
    pass1_lines: &[OcrLineRect],
    bmp_w: i32,
    bmp_h: i32,
) -> Option<(i32, i32, i32, i32)> {
    if bmp_w <= 0 || bmp_h <= 0 {
        return None;
    }

    let header_cx = header.x + header.width * 0.5;
    let header_bottom = header.y + header.height;

    // Estimate the parchment panel horizontal bounds around the header center.
    let est_half_w = (header.width * 0.78).max(bmp_w as f64 * 0.24).min(bmp_w as f64 * 0.48);
    let mut panel_left = (header_cx - est_half_w).max(0.0);
    let mut panel_right = (header_cx + est_half_w).min(bmp_w as f64);

    // Refine right edge using Pass 1 reward lines below the header
    let candidate_reward_lines: Vec<&OcrLineRect> = pass1_lines
        .iter()
        .filter(|l| {
            let cy = l.y + l.height * 0.5;
            cy > header_bottom + 4.0
                && l.x + l.width > panel_left
                && l.x < panel_right
                && !is_runeshape_header(&l.text)
                && (looks_like_reward_quantity_line(&l.text) || looks_like_reward_keyword(&l.text))
        })
        .collect();

    if !candidate_reward_lines.is_empty() {
        let min_reward_x = candidate_reward_lines
            .iter()
            .filter(|l| looks_like_reward_quantity_line(&l.text))
            .map(|l| l.x)
            .reduce(f64::min);
        let max_reward_right = candidate_reward_lines
            .iter()
            .map(|l| l.x + l.width)
            .reduce(f64::max);

        if let Some(mr) = max_reward_right {
            panel_right = (mr + 24.0).max(panel_right * 0.92).min(bmp_w as f64);
        }

        // Anchor left edge cleanly just before the quantity column (never pulling left rune glyphs)
        if let Some(mx) = min_reward_x {
            let panel_w = (panel_right - panel_left).max(1.0);
            let min_allowed = panel_left + panel_w * MIN_GLYPH_SKIP_FRACTION;
            let max_allowed = panel_left + panel_w * MAX_GLYPH_SKIP_FRACTION;
            let anchored = (mx - 10.0).clamp(min_allowed, max_allowed);
            panel_left = anchored;
        } else {
            let panel_w = (panel_right - panel_left).max(1.0);
            panel_left += panel_w * DEFAULT_GLYPH_SKIP_FRACTION;
        }
    } else {
        let panel_w = (panel_right - panel_left).max(1.0);
        panel_left += panel_w * DEFAULT_GLYPH_SKIP_FRACTION;
    }

    let x = panel_left.floor().clamp(0.0, bmp_w as f64) as i32;
    let y = (header_bottom + 6.0).floor().clamp(0.0, bmp_h as f64) as i32;
    let right = panel_right.ceil().clamp(x as f64, bmp_w as f64) as i32;
    let bottom = bmp_h;

    if right - x >= 80 && bottom - y >= 60 {
        Some((x, y, right - x, bottom - y))
    } else {
        None
    }
}

/// Detects horizontal light-beige parchment strips inside `bitmap` and returns vertical `(y_start, y_end)`
/// row spans to isolate reward banners from dark stone borders between rows.
pub fn detect_parchment_row_bands(bitmap: &CapturedBitmap) -> Vec<(i32, i32)> {
    let w = bitmap.width.max(0) as usize;
    let h = bitmap.height.max(0) as usize;
    if w < 16 || h < 16 || bitmap.bgra.len() < w * h * 4 {
        return Vec::new();
    }

    // Measure average luminance & parchment warmth on each row (sampling right 75% to avoid edges)
    let x_start = w / 10;
    let x_end = (w * 9) / 10;
    let sample_count = (x_end.saturating_sub(x_start)).max(1) as f32;

    let mut row_bright = vec![false; h];
    for y in 0..h {
        let mut bright_px = 0u32;
        for x in x_start..x_end {
            let off = (y * w + x) * 4;
            let b = bitmap.bgra[off] as f32;
            let g = bitmap.bgra[off + 1] as f32;
            let r = bitmap.bgra[off + 2] as f32;
            let lum = 0.299 * r + 0.587 * g + 0.114 * b;
            // Light beige parchment: bright and neutral-warm (R >= B - 12)
            if lum >= 132.0 && r + 12.0 >= b {
                bright_px += 1;
            }
        }
        row_bright[y] = (bright_px as f32 / sample_count) >= 0.45;
    }

    let mut bands = Vec::new();
    let mut in_band = false;
    let mut band_start = 0usize;
    for (y, &is_bright) in row_bright.iter().enumerate() {
        if is_bright && !in_band {
            in_band = true;
            band_start = y;
        } else if !is_bright && in_band {
            in_band = false;
            if y - band_start >= 16 {
                bands.push((band_start as i32, y as i32));
            }
        }
    }
    if in_band && h - band_start >= 16 {
        bands.push((band_start as i32, h as i32));
    }
    bands
}

/// Preprocesses **dark text on a light beige parchment background** for WinRT OCR:
/// - Bilinear upscale by `scale`
/// - Adaptive non-inverted contrast stretch based on the 75th-percentile background luminance:
///   dark ink -> `0` (pure black), parchment background -> `255` (pure white), linear anti-aliased ramp.
/// NEVER inverts polarity!
pub fn upscale_parchment_for_ocr(bitmap: &CapturedBitmap, scale: f32) -> CapturedBitmap {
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
    let mut hist = [0u32; 256];
    for i in 0..(sw * sh) {
        let b = bitmap.bgra[i * 4] as f32;
        let g = bitmap.bgra[i * 4 + 1] as f32;
        let r = bitmap.bgra[i * 4 + 2] as f32;
        let y = (0.299 * r + 0.587 * g + 0.114 * b).clamp(0.0, 255.0);
        lum[i] = y;
        hist[y.round() as usize] += 1;
    }

    // Estimate parchment background luminance via 75th percentile (resilient to dark ink & borders)
    let target_p75 = ((sw * sh) as f32 * 0.75) as u32;
    let mut acc = 0u32;
    let mut bg_lum = 190.0f32;
    for (val, &count) in hist.iter().enumerate() {
        acc += count;
        if acc >= target_p75 {
            bg_lum = val as f32;
            break;
        }
    }

    let white_pt = (bg_lum - 14.0).clamp(115.0, 240.0);
    let black_pt = (white_pt - 82.0).clamp(20.0, white_pt - 35.0);
    let span = (white_pt - black_pt).max(30.0);

    let dw = ((sw as f32) * s).round().max(1.0) as usize;
    let dh = ((sh as f32) * s).round().max(1.0) as usize;
    let mut out = vec![255u8; dw * dh * 4];

    for dy in 0..dh {
        let sy_f = (dy as f32 + 0.5) / s - 0.5;
        let y0 = sy_f.floor().max(0.0) as usize;
        let y1 = (y0 + 1).min(sh - 1);
        let wy = (sy_f - y0 as f32).clamp(0.0, 1.0);

        for dx in 0..dw {
            let sx_f = (dx as f32 + 0.5) / s - 0.5;
            let x0 = sx_f.floor().max(0.0) as usize;
            let x1 = (x0 + 1).min(sw - 1);
            let wx = (sx_f - x0 as f32).clamp(0.0, 1.0);

            let p00 = lum[y0 * sw + x0];
            let p10 = lum[y0 * sw + x1];
            let p01 = lum[y1 * sw + x0];
            let p11 = lum[y1 * sw + x1];

            let top = p00 + (p10 - p00) * wx;
            let bot = p01 + (p11 - p01) * wx;
            let val = top + (bot - top) * wy;

            // Non-inverted: dark ink (<= black_pt) -> 0 black, beige parchment (>= white_pt) -> 255 white
            let norm = ((val - black_pt) / span).clamp(0.0, 1.0);
            let v = (norm * 255.0).round().clamp(0.0, 255.0) as u8;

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

/// Groups OCR segments from the cropped parchment text strip into ordered reward lines,
/// joining wrapped 2-line reward names while splitting on every new quantity prefix (`3x ...`).
pub fn extract_runeshape_reward_lines(rects: &[OcrLineRect], header_bottom_y: f64) -> Vec<String> {
    let mut filtered: Vec<&OcrLineRect> = rects
        .iter()
        .filter(|r| {
            let text = r.text.trim();
            if text.is_empty() || is_runeshape_header(text) {
                return false;
            }
            if r.y + r.height * 0.5 <= header_bottom_y {
                return false;
            }
            // Ignore tiny punctuation or single-character glyph artifacts
            text.chars().filter(|c| c.is_ascii_alphanumeric()).count() >= 2
        })
        .collect();

    if filtered.is_empty() {
        return Vec::new();
    }

    filtered.sort_by(|a, b| {
        (a.y + a.height * 0.5)
            .partial_cmp(&(b.y + b.height * 0.5))
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.x.partial_cmp(&b.x).unwrap_or(std::cmp::Ordering::Equal))
    });

    // Merge segments sitting on the same horizontal row (|dy| <= max(10px, 0.55 * line_h))
    let mut rows: Vec<(f64, f64, Vec<&OcrLineRect>)> = Vec::new();
    for seg in filtered {
        let cy = seg.y + seg.height * 0.5;
        let tol = (seg.height * 0.6).max(10.0);
        if let Some(row) = rows.iter_mut().find(|(rcy, _, _)| (cy - *rcy).abs() <= tol) {
            row.1 = row.1.max(seg.height);
            row.2.push(seg);
        } else {
            rows.push((cy, seg.height.max(12.0), vec![seg]));
        }
    }

    let mut row_strings: Vec<(f64, f64, String)> = Vec::new();
    for (cy, rh, mut segs) in rows {
        segs.sort_by(|a, b| a.x.partial_cmp(&b.x).unwrap_or(std::cmp::Ordering::Equal));
        let joined = segs
            .into_iter()
            .map(|s| s.text.trim())
            .filter(|s| !s.is_empty())
            .collect::<Vec<_>>()
            .join(" ");
        let clean = joined.split_whitespace().collect::<Vec<_>>().join(" ");
        if !clean.is_empty() {
            row_strings.push((cy, rh, clean));
        }
    }

    // Group wrapped lines belonging to the same reward strip (e.g. `1x Uncut Spirit Gem` / `(Level 19)`)
    let mut out: Vec<String> = Vec::new();
    let mut prev_cy = f64::NEG_INFINITY;
    let mut prev_h = 16.0;

    for (cy, rh, line) in row_strings {
        if looks_like_reward_quantity_line(&line) {
            out.push(line);
        } else if let Some(last) = out.last_mut() {
            let dy = cy - prev_cy;
            let is_level_continuation = {
                let up = normalize_ocr_upper(&line);
                up.contains("LEVEL") || up.contains("LVL") || up.contains("NIVEAU")
            };
            if dy <= prev_h * 2.1 || (is_level_continuation && dy <= prev_h * 3.0) {
                last.push(' ');
                last.push_str(&line);
            }
        }
        prev_cy = cy;
        prev_h = rh;
    }

    out
}

/// Runs Runeshape detection & dark-on-light parchment OCR on a pre-captured left-half bitmap.
/// Uses `pass1_lines` directly when already obtained so zero redundant OCR runs on non-Runeshape screens.
pub fn scan_runeshape_from_bitmap(
    bitmap: &CapturedBitmap,
    crop_rect: WindowRect,
    pass1_lines: Vec<OcrLineRect>,
    scan_seq: Option<u64>,
) -> RuneshapeScanEvent {
    let raw_ocr_lines: Vec<OcrLineInfo> = pass1_lines
        .iter()
        .map(|r| OcrLineInfo {
            text: r.text.clone(),
            y_ratio: if bitmap.height > 0 {
                ((r.y + r.height * 0.5) / bitmap.height as f64).clamp(0.0, 1.0)
            } else {
                0.0
            },
            x_ratio: if bitmap.width > 0 {
                (r.x / bitmap.width as f64).clamp(0.0, 1.0)
            } else {
                0.0
            },
        })
        .collect();

    let Some(header) = find_runeshape_header_rect(&pass1_lines) else {
        return RuneshapeScanEvent {
            detected: false,
            lines: Vec::new(),
            panel_rect: None,
            scan_seq,
            header_text: None,
            raw_ocr_lines,
            reason: Some("En-tête Runeshape Combinations introuvable.".to_string()),
        };
    };

    let header_text = header.text.clone();
    let header_bottom = header.y + header.height;

    let mut extracted_lines: Vec<String> = Vec::new();
    let mut panel_rect = crop_rect;

    if let Some((cx, cy, cw, ch)) =
        compute_parchment_text_crop(header, &pass1_lines, bitmap.width, bitmap.height)
    {
        panel_rect = WindowRect {
            left: crop_rect.left + (cx - 120).max(0),
            top: crop_rect.top + (header.y.floor() as i32).max(0),
            right: crop_rect.left + (cx + cw).min(bitmap.width),
            bottom: crop_rect.top + (cy + ch).min(bitmap.height),
        };

        if let Some(sub) = crop_bgra_bitmap(bitmap, cx, cy, cw, ch) {
            let max_dim = crate::well_of_souls::ocr_max_image_dim();
            let bands = detect_parchment_row_bands(&sub);

            if bands.len() >= 2 {
                // Process each detected parchment strip separately with adaptive non-inverted thresholding
                for (b_top, b_bot) in bands {
                    let bh = (b_bot - b_top).max(1);
                    if let Some(band_bmp) = crop_bgra_bitmap(&sub, 0, b_top, sub.width, bh) {
                        let scale = compute_safe_ocr_scale(band_bmp.width, band_bmp.height, max_dim, 2.5);
                        let clean_bmp = upscale_parchment_for_ocr(&band_bmp, scale);
                        if let Ok(band_lines) = crate::well_of_souls::ocr_bgra_bitmap_rects_with_gap(
                            &clean_bmp,
                            (22.0 * scale as f64).max(20.0),
                        ) {
                            let inv = 1.0 / scale as f64;
                            let mapped: Vec<OcrLineRect> = band_lines
                                .into_iter()
                                .map(|l| OcrLineRect {
                                    text: l.text,
                                    x: l.x * inv,
                                    y: b_top as f64 + l.y * inv,
                                    width: l.width * inv,
                                    height: l.height * inv,
                                })
                                .collect();
                            extracted_lines.extend(extract_runeshape_reward_lines(&mapped, -1.0));
                        }
                    }
                }
            }

            // Full text-column pass fallback if band segmentation missed rows
            if extracted_lines.is_empty() {
                let scale = compute_safe_ocr_scale(sub.width, sub.height, max_dim, 2.0);
                let clean_bmp = upscale_parchment_for_ocr(&sub, scale);
                if let Ok(strip_lines) = crate::well_of_souls::ocr_bgra_bitmap_rects_with_gap(
                    &clean_bmp,
                    (22.0 * scale as f64).max(20.0),
                ) {
                    extracted_lines = extract_runeshape_reward_lines(&strip_lines, -1.0);
                }
            }
        }
    }

    // Fallback to raw Pass 1 reward lines strictly below the header if the strip OCR yielded nothing
    if extracted_lines.is_empty() {
        extracted_lines = extract_runeshape_reward_lines(&pass1_lines, header_bottom);
    }

    let reason = if extracted_lines.is_empty() {
        Some("Panneau Runeshape détecté mais aucune ligne de récompense lisible.".to_string())
    } else {
        None
    };

    RuneshapeScanEvent {
        detected: true,
        lines: extracted_lines,
        panel_rect: Some(panel_rect),
        scan_seq,
        header_text: Some(header_text),
        raw_ocr_lines,
        reason,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_strictly_left_half_capture_rect_across_resolutions() {
        let r1080 = WindowRect {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1080,
        };
        let crop_1080 = compute_runeshape_capture_rect(r1080);
        assert_eq!(crop_1080.left, 0);
        assert!(crop_1080.right <= 960);

        let r1440 = WindowRect {
            left: 0,
            top: 0,
            right: 2560,
            bottom: 1440,
        };
        let crop_1440 = compute_runeshape_capture_rect(r1440);
        assert!(crop_1440.right <= 1280);

        let uw3440 = WindowRect {
            left: 0,
            top: 0,
            right: 3440,
            bottom: 1440,
        };
        let crop_uw = compute_runeshape_capture_rect(uw3440);
        assert_eq!(crop_uw.left, 0);
        assert!(crop_uw.right <= 1720);

        // Right-pinned overlay must NEVER overlap left-half crop
        let right_pinned = WindowRect {
            left: 1900,
            top: 120,
            right: 2480,
            bottom: 720,
        };
        assert!(!crate::win32::rects_overlap(right_pinned, crop_1440));
    }

    #[test]
    fn detects_en_and_fr_runeshape_headers_with_ocr_errors() {
        assert!(is_runeshape_header("Runeshape Combinations"));
        assert!(is_runeshape_header("RUNESHAPE COMBINATIONS"));
        assert!(is_runeshape_header("RUNE5HAPE C0MB1NATIONS"));
        assert!(is_runeshape_header("Rune Shape Combination"));
        assert!(is_runeshape_header("Combinaisons de Runeshape"));
        assert!(is_runeshape_header("Combinaisons runiques"));
        assert!(is_runeshape_header("Formes runiques"));

        assert!(!is_runeshape_header("WELL OF SOULS"));
        assert!(!is_runeshape_header("RITUAL FAVOURS"));
        assert!(!is_runeshape_header("AVAILABLE TRADES"));
        assert!(!is_runeshape_header("CURRENCY STASH"));
    }

    #[test]
    fn preprocesses_dark_text_on_light_parchment_without_inverting() {
        // Light beige parchment background (R=222, G=204, B=172) with dark brown ink glyph (R=38, G=28, B=20)
        let mut bgra = vec![0u8; 6 * 4 * 4];
        for px in bgra.chunks_exact_mut(4) {
            px[0] = 172;
            px[1] = 204;
            px[2] = 222;
            px[3] = 255;
        }
        let ink = (1 * 6 + 3) * 4;
        bgra[ink] = 20;
        bgra[ink + 1] = 28;
        bgra[ink + 2] = 38;

        let bmp = CapturedBitmap {
            width: 6,
            height: 4,
            bgra,
        };
        let out = upscale_parchment_for_ocr(&bmp, 2.0);
        assert_eq!(out.width, 12);
        assert_eq!(out.height, 8);

        // Background MUST stay pure white (non-inverted!)
        assert_eq!(out.bgra[0], 255);
        // Dark ink MUST become black (<= 15)
        let min_l = out.bgra.chunks_exact(4).map(|p| p[0]).min().unwrap_or(255);
        assert!(min_l <= 15, "expected dark ink <= 15, got {min_l}");
    }

    #[test]
    fn extracts_reward_lines_skipping_header_and_joining_wrapped_gem_level() {
        let rects = vec![
            OcrLineRect {
                text: "Runeshape Combinations".to_string(),
                x: 80.0,
                y: 20.0,
                width: 240.0,
                height: 28.0,
            },
            OcrLineRect {
                text: "3x Greater Orb of Augmentation".to_string(),
                x: 10.0,
                y: 80.0,
                width: 260.0,
                height: 20.0,
            },
            OcrLineRect {
                text: "1x Uncut Spirit Gem".to_string(),
                x: 10.0,
                y: 120.0,
                width: 170.0,
                height: 20.0,
            },
            OcrLineRect {
                text: "(Level 19)".to_string(),
                x: 14.0,
                y: 144.0,
                width: 90.0,
                height: 18.0,
            },
            OcrLineRect {
                text: "1x Lesser Jeweller's Orb".to_string(),
                x: 10.0,
                y: 190.0,
                width: 200.0,
                height: 20.0,
            },
            OcrLineRect {
                text: "3x Regal Orb".to_string(),
                x: 10.0,
                y: 230.0,
                width: 120.0,
                height: 20.0,
            },
            OcrLineRect {
                text: "2x Exalted Orb".to_string(),
                x: 10.0,
                y: 270.0,
                width: 140.0,
                height: 20.0,
            },
        ];

        let extracted = extract_runeshape_reward_lines(&rects, 50.0);
        assert_eq!(
            extracted,
            vec![
                "3x Greater Orb of Augmentation",
                "1x Uncut Spirit Gem (Level 19)",
                "1x Lesser Jeweller's Orb",
                "3x Regal Orb",
                "2x Exalted Orb",
            ]
        );
    }

    #[test]
    fn parchment_crop_skips_left_rune_glyph_area() {
        let header = OcrLineRect {
            text: "Runeshape Combinations".to_string(),
            x: 100.0,
            y: 40.0,
            width: 300.0,
            height: 30.0,
        };
        let crop = compute_parchment_text_crop(&header, &[], 960, 900)
            .expect("should return valid text crop");
        // Crop must start strictly below header and strictly to the right of left glyph zone
        assert!(crop.1 > 70);
        assert!(crop.0 > 120);
        assert!(crop.2 >= 80);
    }
}
