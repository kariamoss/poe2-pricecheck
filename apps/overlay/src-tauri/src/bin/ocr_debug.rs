use std::path::{Path, PathBuf};
use std::process;

use poe2_overlay_lib::ocr_debug::{dump_ocr_debug_bundle, load_bgra_png, replay_ocr_on_bitmap};

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.len() < 2 {
        eprintln!("Usage: ocr_debug <image.png> <live-offers|well-of-souls|ritual> [--cursor-x=N] [--cursor-y=N]");
        process::exit(1);
    }

    let image_path = Path::new(&args[0]);
    let mode = args[1].as_str();
    let cursor_x = args
        .iter()
        .find_map(|a| a.strip_prefix("--cursor-x=").and_then(|v| v.parse::<i32>().ok()));
    let cursor_y = args
        .iter()
        .find_map(|a| a.strip_prefix("--cursor-y=").and_then(|v| v.parse::<i32>().ok()));

    let bitmap = match load_bgra_png(image_path) {
        Ok(bmp) => bmp,
        Err(err) => {
            eprintln!("Error loading image '{}': {err}", image_path.display());
            process::exit(1);
        }
    };

    let result = match replay_ocr_on_bitmap(&bitmap, mode, cursor_x, cursor_y) {
        Ok(res) => res,
        Err(err) => {
            eprintln!("OCR replay error: {err}");
            process::exit(1);
        }
    };

    let out_base = PathBuf::from("ocr-debug");
    let dump_dir = match dump_ocr_debug_bundle(
        &out_base,
        &result.mode,
        &bitmap,
        &result.crops,
        &result.raw_text,
        &result.parsed_json,
    ) {
        Ok(dir) => dir,
        Err(err) => {
            eprintln!("Failed writing OCR debug bundle: {err}");
            process::exit(1);
        }
    };

    println!("=== OCR Debug Replay ===");
    println!("Image      : {} ({}x{})", image_path.display(), result.window_width, result.window_height);
    println!("Mode       : {}", result.mode);
    println!("Cursor     : ({}, {})", result.cursor_x, result.cursor_y);
    println!("Segments   : {}", result.lines.len());
    if let Some(note) = &result.debug_note {
        println!("Note       : {note}");
    }
    println!("Dump dir   : {}", dump_dir.display());
    println!("\n--- Raw OCR Output ---");
    println!("{}", result.raw_text);
    println!("\n--- Parsed JSON ---");
    println!("{}", serde_json::to_string_pretty(&result.parsed_json).unwrap_or_default());
}
