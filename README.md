<p align="center">
  <img src="./assets/icon.png" alt="PoE2 Pricecheck icon" width="96" />
</p>

<h1 align="center">PoE2 Pricecheck</h1>

<p align="center">
  <strong>Fast, lightweight, 100% local Path of Exile 2 (PoE2) price check overlay &amp; Currency Exchange companion.</strong><br />
  No Overwolf · No ads · No third-party account · Native PoE2 style · English &amp; French UI.
</p>

<p align="center">
  <a href="https://kariamoss.github.io/poe2-pricecheck/"><strong>Website &amp; Download</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/kariamoss/poe2-pricecheck/releases/latest">Releases</a>
  &nbsp;·&nbsp;
  <a href="./README.fr.md">Version française</a>
</p>

<p align="center">
  <img src="./assets/preview.jpg" alt="Path of Exile 2 price check overlay in-game" width="440" />
</p>

---

## Why PoE2 Pricecheck?

* **100% local &amp; lightweight (No Overwolf)**: built with Tauri v2, zero background bloat, no telemetry, and automatic sleep mode whenever Path of Exile 2 is closed.
* **Native Path of Exile 2 look**: *Fontin* typography, rarity-styled frames, prefix/suffix tier badges (`P1`–`S8`, `Frac`, `Imp`, `Σ`), and authentic orb icons.
* **Meta-calibrated auto-filters**: automatically selects the affixes that actually drive value in the current league — updated in the background without reinstalling.
* **Respects GGG API limits**: 90-second cache, live rate-limit gauge, and instant currency pricing (`< 50 ms`, zero Trade2 calls).
* **1-click in-app updates**: seamless updates from inside the overlay while preserving all settings and Windows autostart.

---

## Features

### 1. Equipment, Uniques &amp; Crafting Price Check (`Alt + E`)
* **Reliable price range &amp; confidence score**: filters out price-fixers and outliers, shows prices in the actual market currency (*Exalted*, *Chaos*, *Divine*, *Alchemy*) with Exalt equivalents, 1-click `~price` copy, and direct `Trade ↗` link.
* **Transparent filters &amp; crafter tools**: highlights mods folded into pseudo-stats (`→ pDPS`, `→ Res`, `→ Life`), instant roll tightening (`Exact`, `-5%`, `-10%`, `-15%`), competitor tooltip inspection (`👁`), and base filters (*Exact Base*, *iLvl*, *Rarity*, *Empty Prefix / Suffix*).
* **Recombinator Analyzer (`⚗`)**: compares two compatible items from your recent history, ranks the top combinations (`1+1`, `2+1`, `2+2`) with synergy scoring, and estimates on-demand Trade2 value and net EV.

---

### 2. Currency Pricing &amp; Currency Exchange Companion (`Alt + E` / `Alt + C`)
* **Instant Currency Card (`Alt + E`)**: unit &amp; stack value, 7-day trend **vs Divine** (or vs Exalt &amp; Mirror for Divine Orbs), league-cycle profile, and an **Exalt / Chaos / Divine** comparator factoring in real Gold fees. Works in inventory, stash, and directly inside Alva/Ange menus.
* **Currency Exchange Companion (`Alt + C`)**:
  * **Trades**: compares direct swaps against **2-step routes** (via Exalt, Chaos, or Divine) with Gold cost and ready-to-enter order amounts (*Step 1 / Step 2*).
  * **Market**: ranks liquid stores of value by budget tier (`< 1 div`, `1–15 div`, `15+ div`) and flags eroding currencies.
  * **Buy / Sell**: spots the widest hourly spreads on liquid pairs.

<p align="center">
  <img src="./assets/currency-card.jpg" alt="Instant PoE2 currency price check card" width="49%" />
  <img src="./assets/currency-exchange.jpg" alt="Path of Exile 2 Currency Exchange 2-step trade router" width="49%" />
</p>

---

### 3. Live Orderbook Offers at Alva / Ange (`Hold Alt + E`)
Hold `Alt` over **Market Ratio** and press `E` to read the live *Available / Competing Trades* panel locally via Windows OCR — positioned neatly beside the exchange window so your inputs stay visible:
* **True top-of-book gap** (filtering out misleading extreme offers) and automatic **stock wall detection**.
* **3 actionable strategies from fastest to slowest**:
  * **Instant Buy** — fills immediately at the best available offer (with slippage simulation).
  * **Short-term Order** — skips negligible top micro-offers to jump ahead of the real queue.
  * **Long-term Order** — places your order ahead of the main stock wall for maximum savings while mapping.

<p align="center">
  <img src="./assets/live-offers.jpg" alt="PoE2 Currency Exchange live orderbook analysis" width="540" />
</p>

---

### 4. Endgame Helpers: Waystones, Ritual &amp; The Well of Souls
* **Waystones, Precursor Tablets, Sanctum Relics &amp; Charms**: dedicated endgame filters (*Tier*, *Corrupted*, *Pack Size*, *Rarity*, *Revives*…).
* **Ritual Favor Analyzer (`Alt + E`)**: instant valuation of *Omens*, boss invitations, and currency stacks (`0` Trade2 calls), automatic **Tribute** cost detection, `ex / 1,000 Tribute` efficiency, verdict (*Jackpot*, *Profitable*, *Average*, *Skip*), and **Defer** cost estimation (*Patient Devotion* supported).
* **The Well of Souls (`Desecrated`, `Alt + E`)**: local OCR of the 3 offered *Desecrated* choices, meta-weight ranking, stat gain preview (`+Life`, `+eDPS`…), and on-demand simulated price checks.

<p align="center">
  <img src="./assets/endgame-tools.jpg" alt="PoE2 Well of Souls and Ritual overlay helper" width="100%" />
</p>

---

## Installation (Windows)

1. Download **`PoE2 Pricecheck_x.x.x_x64-setup.exe`** from **[GitHub Releases](https://github.com/kariamoss/poe2-pricecheck/releases/latest)**.
2. Run the installer. Future releases update directly inside the overlay in 1 click without losing your settings.

> **Windows SmartScreen notice:** because this free open-source tool is not signed with a commercial code-signing certificate, Windows may show *"Windows protected your PC"* on the first install. Click **More info** → **Run anyway**.

---

## In-Game Usage

**Requirements:** Path of Exile 2 running in **Windowed Fullscreen** (or **Windowed**) mode with the game client language set to **English**.

| Action | Control |
| --- | --- |
| **Price check item / currency / Ritual / Well of Souls** | `Alt + E` |
| **Analyze Live Offers** *(hover Market Ratio at Alva/Ange)* | Hold `Alt` + `E` |
| **Open Currency Exchange companion** | `Alt + C` |

---

<details>
<summary><strong>Settings (⚙) &amp; Optional POESESSID Setup</strong></summary>

* **Language (`Auto` / `English` / `Français`)**: automatically matches your OS language and switches live without restarting.
* **Launch with Windows &amp; Auto-sleep**: no admin rights required; global hotkeys are released automatically when PoE2 is not running.
* **Display &amp; Pricing**: UI scale (`85%` to `130%`), font (*Fontin* or *Sans-serif*), default roll tolerance (`Exact` to `-15%`), currency filter, *Patient Devotion* toggle (Ritual), automatic meta-weight sync, and 1-click in-app updates.
* **Path of Exile Session (`POESESSID`, optional)**: grants higher authenticated Trade2 rate limits during heavy price-checking sessions.
  1. Sign in to [pathofexile.com](https://www.pathofexile.com) and press `F12`.
  2. Open **Application** (Chrome/Edge) or **Storage** (Firefox) → **Cookies** → `https://www.pathofexile.com`.
  3. Copy the `POESESSID` value into **⚙ Settings**. *(Stored locally on your PC only, sent solely to `pathofexile.com`.)*

</details>

<details>
<summary><strong>Troubleshooting / FAQ</strong></summary>

* **`Alt + E` does nothing in-game:** make sure PoE2 is in **Windowed Fullscreen** (exclusive fullscreen blocks overlays). If you run PoE2 as Administrator, either disable admin mode on PoE2 or run PoE2 Pricecheck as Administrator as well.
* **API gauge filling up / cooldown message:** the official trade site, in-game market, and overlay share the same GGG quota. The 90 s cache reduces repeat calls, and adding your `POESESSID` increases the limit.
* **Non-English PoE2 client:** item parsing requires the Path of Exile 2 client language to be set to **English** (the overlay UI itself supports both English and French).

</details>

---

## Acknowledgements

PoE2 Pricecheck builds on great community and open-source work:

* **[poe.ninja](https://poe.ninja)** — currency exchange rates, 7-day trend curves, and economy icons for Path of Exile 2.
* **[Path of Exile 2 Trade2 API](https://www.pathofexile.com/trade2)** *(Grinding Gear Games)* — official trade listings, item/stat metadata, and Currency Exchange data.
* **[Tauri](https://tauri.app)** — the lightweight native desktop framework powering the overlay and signed 1-click updates without Overwolf.
* **[Fontin](https://www.exljbris.com/fontin.html)** by Jos Buivenga *(TrueType conversion by Charles Dye)* — the serif typeface giving the overlay its native PoE2 feel.

*Not affiliated with or endorsed by Grinding Gear Games.*
