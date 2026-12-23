# Regression Fixtures (`fixtures/regression/`)

This directory holds reproducible real-world fixtures used to protect parsing, affix slot caps, query generation, i18n parity, and WinRT OCR pipelines before release.

## Layout

- `clipboard/` — Raw PoE2 clipboard dumps (`<name>.txt`) paired with `<name>.expected.json`.
  - Executed by `npm run test:regression` (and included in `npm test`).
  - Universal invariants run automatically on every fixture:
    - Zero `NaN` / `Infinity` / serialized `undefined` values
    - Strict `1P / 1S` cap and `0` empty slots on 2-explicit Relics / Flasks / Charms
    - `prefixes + emptyPrefixes <= maxPrefixes` (and same for suffixes)
    - Valid filters (`min <= max`, no duplicate `statId` in `and` groups)
    - Full EN/FR i18n key parity
    - All tiered (`Greater` / `Perfect`) currencies present in the Live Offers catalog
- `screenshots/` — Real game PNG screenshots (`<name>.png`) paired with `<name>.expected.json` (`mode`: `live-offers | well-of-souls | ritual`).
  - Executed on Windows by `npm run test:ocr` using the real Rust/WinRT OCR pipeline.
  - Set `UPDATE_OCR_SNAPSHOTS=1` to export raw OCR text snapshots into `ocr-raw/`.
- `ocr-raw/` — Exported raw OCR text snapshots (`<name>.txt` + optional `<name>.expected.json`).
  - Replayed cross-platform by `npm run test:regression` without Windows WinRT OCR.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run test:regression` | Run golden clipboard & OCR-raw regression tests + universal invariants |
| `npm run fixture:add -- <name>` | Read Windows clipboard, save `clipboard/<name>.txt`, and draft `<name>.expected.json` |
| `npm run test:ocr` | Run WinRT OCR screenshot regression suite (`apps/overlay/src-tauri/tests/ocr_regression.rs`) |
| `npm run ocr:debug -- <image.png> <live-offers\|well-of-souls\|ritual>` | Replay real Rust/WinRT OCR on any PNG and dump annotated crops to `ocr-debug/` |
| `npm run test:trade-smoke` | Lightweight pre-release live Trade2 smoke test (~10–12 requests max) |
| `npm run test:trade-audit` | Deep live audit vs GGG catalogs & `extended.mods` ground truth (supports `--from-cache`, `--category=<name>`, `--no-save-cache`) |

## Adding a Screenshot Fixture

1. Capture a PNG screenshot (or grab `window.png` from `ocr-debug/<timestamp>_<mode>/`).
2. Save it to `fixtures/regression/screenshots/<name>.png`.
3. Add `fixtures/regression/screenshots/<name>.expected.json`:
   ```json
   {
     "mode": "live-offers",
     "minLines": 8,
     "forbiddenCurrencies": ["I WANT", "I HAVE"]
   }
   ```
4. Run `UPDATE_OCR_SNAPSHOTS=1 npm run test:ocr` (PowerShell: `$env:UPDATE_OCR_SNAPSHOTS="1"; npm run test:ocr`).
