# Architecture & État d'avancement — PoE2 Local Pricecheck

Journal technique concis mis à jour à chaque étape.

---

## Architecture globale (cible Tauri v2)

- **Workspace npm TypeScript strict** (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, ESM `NodeNext`) :
  - `packages/core/` (`@poe2-pricecheck/core`) : logique métier pure compilable sans types Node ni DOM (`tsconfig.pure.json`, `types: []`). Les adaptateurs Node (`NodeHttpTransport`, `JsonFileCacheStorage`) sont isolés dans `packages/core/src/adapters/` et exposés via `@poe2-pricecheck/core/node` pour préparer la future migration vers le frontend/bridge Tauri v2.
  - `apps/cli/` (`@poe2-pricecheck/cli`) : outil CLI local pour tester et valider le moteur hors interface graphique.
  - `apps/overlay/` (`@poe2-pricecheck/overlay`) : coquille overlay desktop Tauri v2 (Vite + React + TypeScript strict + backend Rust Win32) consommant directement `@poe2-pricecheck/core`.
  - `docs/parser-and-scoring-spec.md` : spécification de référence pour le parser, les pseudo-mods et `modRanking`.

---

## Étape 1.1 — Couche réseau, Rate-Limit Guard et Data Loader (Terminée)

### Modules implémentés
- **`HttpTransport` & `NodeHttpTransport`** (`packages/core/src/net/http-transport.ts`, `packages/core/src/adapters/node-http.ts`) : interface transport minimaliste + implémentation `fetch` Node 22 avec `AbortController` et `User-Agent` configurable (`OAuth poe2-local-pricecheck/0.1.0`).
- **`RateLimitGuard`** (`packages/core/src/net/rate-limiter.ts`) : parsing complet des en-têtes GGG (`x-rate-limit-policy`, `x-rate-limit-rules`, `x-rate-limit-<rule>`, `x-rate-limit-<rule>-state`, `retry-after`), fenêtres glissantes par policy/règle en mémoire, attente jusqu'à `maxWaitMs = 5000` (+ `500` ms de marge), `RateLimitExceededError` (statut `428`, `retryAfterMs`) et `getBucketUtilization(policy)`.
- **`TradeDataLoader` & `CacheStorage`** (`packages/core/src/data/trade-data.ts`, `packages/core/src/data/cache-storage.ts`, `packages/core/src/adapters/node-cache.ts`) : cache TTL `24 h` avec `ETag` / `If-None-Match` sur `https://www.pathofexile.com/api/trade2/data/{stats,items,static,leagues}` (`pathofexile2.com` servant le shell HTML SPA sur ces routes).
- **`CurrencyRatesLoader`, `convert` & `toBestCurrency`** (`packages/core/src/data/currency-rates.ts`) : taux `exalted` / `divine` / `chaos` via `poe.ninja/poe2/api/economy/exchange/current/overview` (TTL `1 h`, fallback propre sur cache expiré ou défauts).
- **CLI `sync`** (`apps/cli/src/index.ts`) : rafraîchit et résume les caches Trade2 et taux de devises.

---

## Étape 1.2 — Parser d'items PoE2, Compilateur de stats, Pseudo-mods et `modRanking` (Terminée)

### Modules implémentés
- **`StatMatcher`** (`packages/core/src/parser/stat-matcher.ts`) :
  - Compile les 10 catégories de `/api/trade2/data/stats` (`explicit`, `implicit`, `enchant`, `rune`/`augment`, `desecrated`, `fractured`, `crafted`, `sanctum`, `skill`, `pseudo`).
  - Supporte les placeholders `#` (valeurs simples `Ctrl+C` et plages `Ctrl+Alt+C` `val(min-max)`), `entry.option.options[]` (`<id>|<optionId>`), les mods multi-lignes (fenêtre glissante décroissante), la syntaxe `[A|B]` et liens glossaire PoE2, les suffixes de ligne (`(implicit)`, `(enchant)`, `(rune)`, `(desecrated)`, `(fractured)`, `(crafted)`, `(augmented)`, `(unmet)`), le pré-filtrage par sous-chaîne fixe `literal` et l'inversion de signe (`reduced` ↔ `increased`).
  - Désambiguïse les variantes par similarité Sørensen–Dice + contexte d'item (`(Local)` privilégié sur armes/armures hors carquois, pénalisé sur bijoux/accessoires ; `(Jewel)` / `(Flask)` / `(Charm)` selon le slot).
- **`parsePoE2Item`** (`packages/core/src/parser/item-parser.ts`) :
  - Découpe sur `--------` et extrait `itemClass` + catégorie normalisée (`weapon.*`, `armour.*`, `accessory.*`, `jewel`, `flask`, `map.*`, `gem.*`, `currency*`, `sanctum.relic`), rareté, `name`/`typeLine`, `itemLevel`, `requirements`, `stackSize`, `sockets`, états (`corrupted`, `doubleCorrupted`, `mirrored`, `sanctified`, `unidentified`, `fractured`, `desecrated`) et propriétés.
  - Mode prioritaire `Ctrl+Alt+C` (en-têtes `{ ... Modifier "Nom" (Tier: N) — Tags }` + plages inline, groupement des mods hybrides multi-lignes sous un même `affixGroupId`) et mode dégradé `Ctrl+C` sans décorateurs.
  - Enrichisseurs mécaniques : normalisation multiplicative PoE2 à qualité `20 %` (`1.20 / (1 + q/100)`, désactivée si corrompu/double-corrompu/mirrored) sur dégâts physiques et défenses locales, calcul `pdps`/`edps`/`cdps`/`totalDps` (brut et normalisé), et comptage des préfixes/suffixes occupés et libres.
- **`evaluatePseudoMods`** (`packages/core/src/parser/pseudo-mods.ts`) :
  - Indexé directement sur les hashes Trade2 `*.stat_*` vérifiés dans `.cache/trade2-data-stats.json` (zéro dépendance GGPK).
  - Calcule `pseudo_total_life` (`+2` par Strength en PoE2), `pseudo_total_mana` (`+2` par Intelligence), `pseudo_total_attributes`, `pseudo_total_elemental_resistance`, `pseudo_total_chaos_resistance`, `pseudo_increased_movement_speed`, `pseudo_increased_item_found_rarity`, dégâts plats d'attaque (`phys`, `elem`, `all`), dégâts alliés en présence, dégâts des sorts (`fire`, `cold`, `lightning`, `elem`, `chaos`, `all`) avec conservation des `sourceHashes` / `weight2Hashes`, et liens vers les propriétés d'équipement (`PDPS`, `EDPS`, `Armour`, `EvasionRating`, `EnergyShield`, `Ward`, `Spirit`, `AttacksPerSecond`, `CriticalStrikeChance`).
- **`MetaWeights` & `rankItemMods`** (`packages/core/src/scoring/default-meta-weights.ts`, `packages/core/src/scoring/mod-ranking.ts`) :
  - Table `e3` par slot et `statOverrides` externalisés dans `MetaWeights` injectable (`DEFAULT_META_WEIGHTS` vérifié sur les IDs `stat_*` réels).
  - Formule à 4 composantes avec explication structurée (`tierScore`, `tagsScore`, `rollScore`, `overrideScore`), incluant le scoring des mods `fractured` (qui restent visibles dans le ranking) et la sélection par défaut `selectTopRanked` (max `4` filtres avec `score >= 3`, max `2` `weightedSum`).
- **CLI `parse`** (`apps/cli/src/index.ts`) : `npm run cli -- parse <chemin>` ou `stdin` (`node apps/cli/dist/index.js parse --file <chemin>`).

### Audit ciblé & durcissement PoE2 (Étape 1.2)
- **Classes d'items & effets inhérents Charms/Flasks** (`item-parser.ts`, `stat-matcher.ts`, `default-meta-weights.ts`) : alignement complet sur `/api/trade2/data/filters` et `.cache/trade2-data-items.json` (`flask.charm`, `flask.life`, `flask.mana`, `weapon.trap`, `gem.metagem`, `map.logbook`, `map.barya`, `map.ultimatum`, `map.fragment`, `map.bosskey`, `map.breachstone`, `card`, désambiguïsation `Socketable` → `currency.rune` / `currency.soulcore` / `currency.idol`), désambiguïsation distincte `(Charm)` vs `(Flask)` vs `(Tablets)`, et capture des effets inhérents des Charms/Flasks (ex. `Your speed is unaffected by Slows`) dans `properties.inherentEffects` au lieu de les parser en mods explicites.
- **Pseudo-mods & inversion de signe** (`pseudo-mods.ts`, `stat-matcher.ts`) : ajout des résistances élémentaires doubles (`Fire and Cold`, `Fire and Lightning`, `Cold and Lightning` — `stat_2915988346`, `stat_3441501978`, `stat_4277795662`) dans `pseudo_total_elemental_resistance` ; fallback d'inversion de signe (`reduced` ↔ `increased`, `less` ↔ `more`) appliqué après nettoyage des liens glossaire `[A|B]`.
- **Mods hybrides & multi-lignes** (`pseudo-mods.ts`, `stat-matcher.ts`) : masquage des lignes compagnes d'un même `affixGroupId` non fracturé lorsque la ligne primaire est absorbée dans une propriété locale (`PDPS`, `Armour`, `EvasionRating`, `EnergyShield`, etc.) afin d'éviter que `+Accuracy` ou `+Stun Threshold` n'héritent des tags du groupe pour monopoliser `selectedFilters` ; tolérance singulier/pluriel `# uses? remaining` sur les implicits multi-lignes de Tablettes.
- **Désambiguïsation `(Local)` arme vs armure & Qualité 20 %** (`stat-matcher.ts`, `item-parser.ts`) : séparation stricte des 9 stats `(Local)` de PoE2 entre arme seule (`Attack Speed`, `Accuracy Rating`, `Culling Strike` → globaux sur gants/bijoux/carquois) et armure seule (`Armour`, `Evasion`, `Energy Shield`, `Block chance`) ; verrouillage de la normalisation qualité 20 % sur les items `Sanctified`.
- **États spéciaux & garde-fou `tierScore`** (`item-parser.ts`, `mod-ranking.ts`) : détection de `Unrevealed Desecrated Prefix/Suffix` en mode `Ctrl+Alt+C` et `Ctrl+C` (comptabilisé dans `affixCounts`, exclu du scoring via `unrevealed: true`) ; garde-fou progressif pour les bas tiers `T6+` lorsque le nombre total de tiers est inconnu sous `Ctrl+Alt+C` (pénalité `tierScore` + plafond `lowTierCapApplied` sur le score de base, sans toucher aux tiers `T1–T5`).
- **Parsing numérique, Gemmes & Waystones** (`item-parser.ts`, `stat-matcher.ts`) : support des séparateurs de milliers dans `parseDamageRanges` (`850-1,240`) et dans les captures de stats (`+1,200`) ; ajout de `revives`, `magicMonsters`, `rareMonsters` pour les Waystones et filtrage des lignes de métadonnées de Gemmes.
- **Tests de régression** (`packages/core/test/audit-regressions.test.ts`) : 13 tests dédiés couvrant les 6 zones à risque (`43/43` tests Vitest passés, `tsconfig.pure.json` et `tsc -b` valides).

### Étape 1.3 — Générateur de requêtes Trade2, Search Ladder adaptatif, Estimateur de prix et CLI `price` (Terminée)

### Modules implémentés
- **Vérifications préalables PoE2** :
  - Confirmation dans `.cache/trade2-data-items.json` et `/api/trade2/data/filters` que `Charms` correspond exactement à la catégorie Trade2 `flask.charm` (déjà alignée dans `item-parser.ts`).
  - Inventaire des `36` entrées `pseudo.*` réellement présentes dans `.cache/trade2-data-stats.json` : les pseudo-mods absents côté API (`pseudo_increased_item_found_rarity`, `pseudo_adds_*`, `pseudo_increased_*_spell_damage` ou tout `pseudo.*` absent de `DEFAULT_API_PSEUDO_STAT_IDS` / `tradeStats`) sont automatiquement sérialisés en groupes `weight2` avec leurs `sourceHashes`.
- **`QueryBuilder`** (`packages/core/src/trade/query-builder.ts`) :
  - Construit le payload officiel `POST /api/trade2/search/<league>` (`status: "securable"` par défaut, configurable `securable | online | any`, `trade_filters.filters.price: { min: 0 }`, `collapse: { option: "true" }`, `sort: { price: "asc" }`).
  - Mode `direct-currency` pour Devises / Fragments / Runes / Omens (zéro quota Trade2 consommé par défaut, `forceSearch: true` disponible).
  - Uniques : `name` + `type` + `misc_filters` (`corrupted`, `twice_corrupted`, `identified`, `sanctified`, `mirrored`).
  - Rares / Magics : `type_filters.category`, `equipment_filters` (`pdps`, `edps`, `dps`, `ar`, `ev`, `es`, `ward`, `spirit`, `rune_sockets`, `aps`, `crit`), filtres standards dans `and` avec borne basse fuzzy (`Math.floor(val * (1 - fuzzyPct))`, défaut `10 %`) et groupes `weight2`.
  - Support complet des `overrides` (`enabled`, `min`, `max`, `fuzzyPct`) pour la future UI interactive du Jalon 3.
- **`TradeClient` & `SearchLadder`** (`packages/core/src/trade/trade-client.ts`, `packages/core/src/trade/search-ladder.ts`) :
  - Client Trade2 (`https://www.pathofexile.com`) encapsulant `HttpTransport` via `RateLimitGuard.wrapTransport(...)`, `POST /api/trade2/search/<league>` et `GET /api/trade2/fetch/<ids>?query=<queryId>&realm=poe2` par lots de `10` (2e lot de `10` uniquement si `totalHits >= 15` et `getBucketUtilization() < 0.6`).
  - Search Ladder max `2` passes : Passe 1 à `10 %` fuzzy ; Passe 2 automatique sur Rares/Magics si `totalHits < 4` et `getBucketUtilization() < 0.6` (élargissement fuzzy à `20 %` pour `1–2` filtres, ou suppression du filtre le moins bien scoré pour `3+` filtres) + repli propre si Trade2 renvoie `HTTP 400 Query is too complex` sur un groupe `weight2` en session non authentifiée. Retourne `listings`, `totalHits`, `queryId`, `ladderStep`, `appliedFilters` et l'URL directe `/trade2/search/poe2/<league>/<queryId>`.
- **`PriceEstimator`** (`packages/core/src/pricing/price-estimator.ts`) :
  - Conversion en Exalted via `convert(...)` (listings sans prix valide ou en devises mineures non convertibles ignorés proprement), pondération de fraîcheur (`< 24h => 1.0`, `1–3j => 0.5`, `3–7j => 0.2`, `> 7j => 0.05`), filtre anti price-fixers (`status !== "securable"` et `N >= 5`, rejet des 1–2 premiers prix `< 0.65 * prix[2]`), filtre IQR (`N >= 6`), quantiles pondérés `P25`/`P50`/`P75` formatés via `toBestCurrency(...)`, score de confiance `0–100` (`Very High | High | Moderate | Low | Very Low`) avec `reasons[]` et `keyDrivers[]` extraits de `modRanking`.
  - Validation pure sous `tsconfig.pure.json` (`types: []`), tests unitaires dédiés (`query-builder.test.ts`, `search-ladder.test.ts`, `price-estimator.test.ts`) et commande CLI `price` (`apps/cli/src/index.ts`).

### Micro-passe de durcissement post-tests live (Étape 1.3)
- **Devises poe.ninja complètes** (`packages/core/src/data/currency-rates.ts`, `price-estimator.ts`) : indexation de toutes les devises de `lines[]` (`parsePoeNinjaAllCurrencyRates` + `buildCurrencyAliasMap` couplé à `trade2-data-static.json` catégorie `Currency` : `alch`, `regal`, `vaal`, `annul`, `chance`, `mirror`, `aug`, `transmute`, `gcp`, etc.) permettant de convertir et d'estimer les offres en `1 alch` / `2 vaal`.
- **Résilience HTTP 429, 2e lot de fetch & persistance CLI** (`rate-limiter.ts`, `trade-client.ts`, `apps/cli/src/index.ts`) :
  - `RateLimitGuard` expose `getRequiredWaitMs`, `exportState`/`importState` et l'option `retryOn429` sur `wrapTransport` (1 retry automatique si `retryAfterMs <= 5000 ms`, sinon erreur explicite avec le temps exact restant).
  - `TradeClient.searchAndFetch` dégrade proprement si le 2e lot de 10 fetch touche un `429` ou dépasse le budget rate-limit en retournant les 10 listings du 1er lot.
  - La CLI persiste l'état des buckets dans `.cache/rate-limit-state.json` entre exécutions pour prévenir les `429` en rafale.
- **Session optionnelle `POESESSID` & simplification `weight2`** (`trade-client.ts`, `query-builder.ts`, `search-ladder.ts`, `apps/cli/src/index.ts`) :
  - Support de `sessionCookie?: string` dans `TradeClient` (lu depuis `process.env.POE_SESSID` côté CLI sans jamais être loggé).
  - En l'absence de `sessionCookie`, `SearchLadder` simplifie dès la Passe 1 (`allowWeight2: false`) les groupes `weight2` (conversion en filtre `and` direct si mono-source, omission si multi-source) tout en conservant le filet de sécurité sur `HTTP 400 Query is too complex`.

---

## Jalon 2 — Coquille Tauri v2, couche Win32 Rust et preuve de bout en bout (Terminé)

### Prérequis environnement vérifiés / installés
- Toolchain Rust `stable-x86_64-pc-windows-msvc` (`rustc 1.100.1`, `cargo 1.100.1`) via `Rustlang.Rustup` + Visual Studio 2022 C++ Build Tools (`VCTools` + Windows SDK) + WebView2.

### Modules implémentés
- **Scaffolding Tauri v2 & Workspace (`apps/overlay/`)** :
  - Vite 6 + React 19 + TypeScript strict (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) intégré au workspace npm et consommant `@poe2-pricecheck/core` sans impacter `packages/core/tsconfig.pure.json` ni `apps/cli`.
  - Configuration fenêtre overlay (`apps/overlay/src-tauri/tauri.conf.json`) : `decorations: false`, `transparent: true`, `alwaysOnTop: true`, `skipTaskbar: true`, `visible: false`, `shadow: false`, dimensions `460×620` redimensionnables (`minWidth: 380`, `minHeight: 360`), icônes générées (`32x32.png`, `128x128.png`, `icon.ico`).
  - System Tray (`TrayIconBuilder` dans `apps/overlay/src-tauri/src/lib.rs`) : menu `Afficher / Tester le presse-papiers`, `Rafraîchir caches (Sync)`, `Quitter` + clic gauche pour afficher et tester le presse-papiers.
- **Transport HTTP & Cache atomique Rust + Adaptateurs TS** :
  - `apps/overlay/src-tauri/src/http.rs` : commande `http_request` sur client `reqwest` asynchrone partagé (timeout configurable, `User-Agent` par défaut `OAuth poe2-local-pricecheck/0.1.0`, support headers custom dont `Cookie`, sans restriction CORS, en-têtes réponse normalisés en minuscules).
  - `apps/overlay/src-tauri/src/storage.rs` : commandes `cache_read` / `cache_write` / `cache_delete` stockant les JSON dans `<app_local_data_dir>/cache/` avec assainissement des clés (anti path-traversal) et écriture atomique (fichier `.tmp` + `sync_all` + `rename`).
  - `apps/overlay/src/adapters/tauri-http.ts` (`TauriHttpTransport`) & `apps/overlay/src/adapters/tauri-cache.ts` (`TauriCacheStorage`) implémentant directement `HttpTransport` et `CacheStorage` de `@poe2-pricecheck/core`.
- **Couche Win32 Rust (`apps/overlay/src-tauri/src/win32.rs`, crate `windows 0.58`)** :
  - Détection fenêtre PoE2 (`GetForegroundWindow`, `GetClassNameW`, `GetWindowTextW` : classe `POEWindowClass` ou titre contenant `Path of Exile 2`), rectangle de jeu (`GetWindowRect`), aire de travail moniteur (`MonitorFromPoint` + `GetMonitorInfoW`) et position curseur (`GetCursorPos`).
  - Détection mismatch UAC / UIPI (`check_elevation_mismatch`) via `OpenProcessToken` + `GetTokenInformation(TokenElevation)` (sur la fenêtre PoE2 au premier plan ou trouvée via `FindWindowW`), avec gestion du cas `ERROR_ACCESS_DENIED` lorsque PoE2 tourne en administrateur et l'overlay en utilisateur standard.
  - Capture fiable `capture_item_text()` préservant le presse-papiers : attente relâche de `E` et modificateurs conflictuels (`GetAsyncKeyState`, max `400 ms`), sauvegarde `CF_UNICODETEXT` + `EmptyClipboard`, simulation `Ctrl+Alt+C` via `SendInput` (scan codes `MapVirtualKeyW`, respect des modificateurs physiques déjà enfoncés et `KEYEVENTF_KEYUP` garanti par garde RAII `KeyPressGuard`), polling presse-papiers via `GetClipboardSequenceNumber` toutes les `15 ms` jusqu'à `250 ms`, puis restauration systématique du presse-papiers précédent.
  - Restauration du focus jeu (`hide_and_refocus_game(hwnd)`) : masque la fenêtre overlay et rappelle `SetForegroundWindow(hwnd)`.
- **Hotkey global `Alt+E` & cycle de vie (`apps/overlay/src-tauri/src/lib.rs`)** :
  - Raccourci global `Alt+E` via `tauri-plugin-global-shortcut` : si PoE2 est au premier plan, exécute `capture_item_text()`, positionne la fenêtre près du curseur (bascule gauche près du bord droit, clampée dans l'intersection jeu/moniteur en pixels physiques), affiche/focus la fenêtre et émet `item-captured`.
  - Fermeture rapide : touche `Escape` ou perte de focus (`WindowEvent::Focused(false)` avec garde-fou anti-flicker de `150 ms` à l'ouverture) → masque et rend le focus à PoE2 (sauf lors de l'ouverture d'un lien externe Trade2 via `suppress_refocus_once` + `tauri-plugin-opener`).
- **Frontend overlay minimal bout-en-bout (`apps/overlay/src/`)** :
  - `OverlayPricecheckService` (`apps/overlay/src/services/pricecheck-service.ts`) : chargement en arrière-plan de `TradeDataLoader` + `CurrencyRatesLoader` et persistance de `RateLimitGuard` (`rate-limit-state`), puis pipeline `parsePoE2Item → rankItemMods → runSearchLadder → estimatePrice / estimateDirectCurrencyPrice`.
  - `App.tsx` + `styles.css` : carte sombre lisible (nom/base/rareté/états, bannière d'alerte UAC ou erreur réseau/429, fourchette `low — médiane — high`, badge de confiance + raisons, affixes moteurs & filtres retenus, top 10 listings avec âge/équivalent Exalted, lien cliquable vers Trade2 dans le navigateur système, indicateur discret de cache + boutons `Tester presse-papiers` et `Sync`).

### Commande de lancement dev
```powershell
npm run dev:overlay
```
*(Si le terminal a été ouvert avant l'installation de Rust, ouvrir un nouveau terminal ou ajouter `$env:USERPROFILE\.cargo\bin` au `PATH`.)*

### Vérifications Jalon 2
- `cargo check` & `cargo test` (`apps/overlay/src-tauri/`) : `8/8` tests Rust passés (`http::tests`, `storage::tests`, `win32::tests`), 0 erreur, 0 warning.
- `npm run typecheck` (`tsc -b && tsc -p packages/core/tsconfig.pure.json && tsc -p apps/overlay/tsconfig.json`) : OK.
- `npm run build:overlay` (`vite build`) : OK.
- `npm test` (`vitest run`) : `67/67` tests passés (`9/9` fichiers).

---

### Calibration pré-Jalon 3 (retours terrain in-game)
- **Mods `fractured` & déduplication stricte propriété/mod** (`item-parser.ts`, `pseudo-mods.ts`, `mod-ranking.ts`, `query-builder.ts`) :
  - Détection propre des suffixes `(fractured)` même sous décorateur générique `{ Prefix/Suffix Modifier ... }` et nettoyage des noms de mods entre guillemets dans `parseDecoratorLine` afin qu'un item simplement fracturé ne reçoive jamais `desecrated: true`.
  - Ajout de `DPS` à `EquipmentPropertyKey` et `PROPERTY_COMPOSING_BASE_STAT_IDS` ; propagation complète des mods `fractured` vers les `pseudoMods` et les propriétés (`PDPS`, `EDPS`, `DPS`, `AttacksPerSecond`, `Armour`, `EvasionRating`, `EnergyShield`, `Ward`, `Spirit`, `CriticalStrikeChance`).
  - Déduplication stricte dans `selectTopRanked` et `QueryBuilder` : toute propriété agrégée ou `pseudoMod` sélectionné exclut automatiquement tous ses mods sources (y compris `fractured` et compagnons hybrides), et `QueryBuilder` déduplique strictement les `statId` finaux dans `query.stats` (`andFilters`).
- **Filtres structurels par archétype & scoring leveling** (`pseudo-mods.ts`, `mod-ranking.ts`, `query-builder.ts`) :
  - Armes d'attaque (`weapon.bow`, `crossbow`, `axe`, `sword`, `mace`, `spear`, `claw`, `flail`, `talisman`) : promotion automatique de la propriété primaire (`PDPS` si `pdps/totalDps >= 0.7`, `EDPS` si `edps/totalDps >= 0.7`, sinon `DPS`) dès présence de dégâts locaux ou `totalDps > 0`, et interdiction absolue de retenir `AttacksPerSecond` seul.
  - Bottes (`armour.boots`) : promotion automatique de `Movement Speed >= 15%`.
  - Armures / Bijoux : sélection garantie des stats structurelles significatives (`pseudo_total_elemental_resistance`, `pseudo_total_life`, défense locale principale).
  - Restriction de `pseudo_increased_*_spell_damage` : exige `spell_damage_+%` présent sur l'item ou un slot caster (`weapon.wand`, `weapon.staff`, `armour.focus`) afin de ne jamais promouvoir un mod élémentaire isolé sur un anneau/équipement d'attaque.
  - Échelle de tier relative à `itemLevel < 55` (`tierShift`) sur armes/armures uniquement (désactivée sur `accessory.*` / `jewel` pour éviter de sur-scorer de petits mods isolés en leveling) + repli propre sur les 2 meilleurs filtres pour un Rare si aucun filtre n'atteint `3.0`.
  - Option `maxRequiredLevel` (`req_filters.filters.lvl.max`) dans `QueryBuilder`, activée par défaut pour les armes de leveling (`reqLvl <= 45`) ayant de bonnes stats et pilotable via override UI (`req.lvl`).
- **Estimateur "plancher de marché" (`securable`) & plafonnement réaliste de la confiance** (`price-estimator.ts`, `pricecheck-service.ts`, `apps/cli/src/index.ts`) :
  - Mode `securable` (Instant Buyout) : fenêtre restreinte aux `10` premières offres valides (au plus `max(5, ceil(totalHits * 0.4))` si `totalHits <= 25`) et quantiles pondérés `P20 / P35 / P55` orientés plancher ; conservation de `P25 / P50 / P75` + filtre anti price-fixers pour `online`/`any`.
  - Seuils de labels recalibrés (`>= 80` Very High, `>= 65` High, `>= 50` Moderate, `>= 30` Low, `< 30` Very Low).
  - Pénalité de dispersion : plafonnement à `59` (`Moderate`) si `(high - low) / estimated > 1.0`, et à `44` (`Low`) si `> 1.5`.
  - Plafonnement à `25` (`Very Low`) sans filtre d'affixe/stat, à `45` (`Low`) si `totalHits >= 10000` avec `<= 1` filtre, et sous `80` (`< 90`, `High`) sur un Rare à `< 2` filtres hors filtre primaire d'arme (`PDPS`/`EDPS`/`DPS`).
- **Tests de régression & vérifications** (`packages/core/test/calibration-regressions.test.ts`, `audit-regressions.test.ts`, `price-estimator.test.ts`) :
  - Cas réels couverts : Composite Bow iLvl 20 fracturé `72% Phys` (vérification de tous les chemins `desecrated = true` dans `item-parser.ts` — sur la capture de *Pain Blast*, `Gain 5 Life per enemy killed` est un mod Desecrated vert en jeu), Shortbow iLvl 8 fracturé `10% AS`, gants iLvl 34 (`tests_objets_reels/1.txt`), anneau iLvl 20 *Skull Knuckle*, et échantillon asymétrique de 20 offres `securable`.
  ### Vérifications Calibration pré-Jalon 3
- `npm run typecheck` OK, `npm test` `75/75` (`10/10` fichiers), `npm run build:overlay` OK, `cargo test` `8/8`.

---

## Jalon 3 — Interface interactive épurée de l'overlay & enrichissements ciblés core (Terminé)

### Ajouts ciblés dans `packages/core`
- **Filtres devise & fraîcheur dans `QueryBuilder`** (`packages/core/src/trade/query-builder.ts`) :
  - Ajout de `priceOption?: TradePriceOption` (`'exalted_divine' | 'exalted' | 'divine' | 'chaos' | 'any'`, défaut `'exalted_divine'` → `trade_filters.filters.price.option = 'exalted_divine'`, éliminant le bruit des offres en `1 alch` / `1 chance`).
  - Ajout de `indexed?: TradeIndexedOption` (`'1hour' | '3hours' | '12hours' | '1day' | '3days' | '1week' | '1month' | 'any'` → `trade_filters.filters.indexed.option`).
- **Détails complets d'item sur `TradeListing`** (`packages/core/src/trade/trade-client.ts`) :
  - Conservation de `itemDetails?: TradeListingItemDetails` sur chaque offre retournée par `/api/trade2/fetch` sans appel réseau additionnel : `name`, `typeLine`, `baseType`, `rarity`, `ilvl`, `quality`, `corrupted`, `fractured`, `mirrored`, `sanctified`, `unidentified`, `properties[]` (avec enrichissement DPS / pDPS / eDPS / défenses / Spirit depuis `extended`), et listes complètes `implicitMods[]`, `enchantMods[]`, `fracturedMods[]`, `explicitMods[]`, `desecratedMods[]`, `craftedMods[]`, `runeMods[]`.
- **Sparkline 7 jours poe.ninja** (`packages/core/src/data/currency-rates.ts`, `packages/core/src/pricing/price-estimator.ts`) :
  - Extraction via `parsePoeNinjaSparklines` des points 7j et du `%` de variation (`CurrencySparkline`), persistés en cache rétro-compatible dans `CurrencyRatesLoader`, exposés sur `CurrencyRatesSnapshot.sparklines` et relayés sur `DirectCurrencyEstimate.sparkline`.

### Refonte interactive de l'overlay (`apps/overlay/src/` + commandes Rust)
- **Backend Rust (`apps/overlay/src-tauri/src/lib.rs`, `win32.rs`)** :
  - Ajout de la commande `set_pinned(bool)` (`OverlayState.is_pinned`) désactivant le masquage sur `WindowEvent::Focused(false)` tant qu'épinglé (avec `Escape` qui ferme toujours l'overlay) + test unitaire `pinned_mode_disables_focus_loss_hiding`.
  - Ajout de `write_clipboard_text(text)` sur Win32 pour copier fiablement `~price …` depuis WebView2.
- **Service & réglages persistés (`apps/overlay/src/services/user-settings.ts`, `pricecheck-service.ts`)** :
  - Persistance `user-settings` via `TauriCacheStorage` : ligue active, devise par défaut, statut par défaut, âge par défaut, tolérance fuzzy (`10%` / `15%` / `20%`), champ masqué optionnel `POESESSID` (jamais loggé, bouton `Effacer`) et import/validation/réinitialisation d'un `meta-weights.json` personnalisé.
  - Séparation `priceItem` / `repriceItem` / `rerankItem` et exposition `getRateLimitSnapshot()` pour la jauge temps réel.
- **Composants UI modulaires (`apps/overlay/src/components/`, `utils/filter-state.ts`, `App.tsx`, `styles.css`)** :
  - `HeaderBar` : barre fine déplaçable (`data-tauri-drag-region`), nom coloré par rareté, sous-titre `<Base> · iLvl <N>`, badges d'état actifs uniquement (`Corrupted`, `Fractured`, `Unidentified`…), boutons Pin / `⚙` / `×`.
  - `EstimateBanner` : bloc prix unique net (`~18 ex` si `low ≈ high`, sinon `15 – 24 ex` + médiane mise en avant), pastille de confiance compacte (`84%`) avec détail des `reasons[]` et Passe 1/2 au survol/clic, ligne d'actions rapides (`Devise`, `Statut`, `Âge`, `Copier ~price`, `Trade ↗`), et mode `direct-currency` avec taux unitaire, total Stack Size, delta 7j, sparkline SVG inline et bouton `Chercher sur Trade2` (`forceSearch: true`).
  - `ItemFilterCard` : propriétés clés (`pDPS`/`eDPS`/`DPS`, défenses, `Spirit`, `Req. Level max`) + affichage permanent de tous les mods de l'item (y compris `Empty Prefix/Suffix`), sélection en 1 clic, bornes numériques `min`/`max` inline, mini-badges discrets (`T1`, `Fractured`, `Pseudo`, `Implicit`…) avec breakdown du score au survol, barre de presets 1 clic (`Auto`, `-10%`, `-20%`, `100%`, `Base`) et bouton `↵ Rechercher` mis en surbrillance dès modification (`Entrée` relance la recherche).
  - `MarketListings` & `ListingInspector` : regroupement des offres par prix exact (`×4 · 15 ex · fourchette d'âge` + pastille fraîcheur + copie `~price` + bouton Œil), sans colonne Vendeur en vue principale, et tiroir d'inspection détaillant l'item en vente (propriétés, iLvl, mods complets, âge, vendeur, pagination `← 1/4 →`).
  - `FooterBar` & `SettingsDrawer` : pied de page sur une seule ligne (ligue, `1 div = X ex`, mini jauge Rate-Limit vert/ambre/rouge, icône `↻` Sync ; bouton presse-papiers réservé au System Tray) et tiroir `⚙ Réglages`.

### Vérifications Jalon 3
- `npm run typecheck` (`tsc -b && tsc -p packages/core/tsconfig.pure.json && tsc -p apps/overlay/tsconfig.json`) : OK.
- `npm test` (`vitest run`) : `78/78` tests passés (`10/10` fichiers).
- `npm run build:overlay` (`vite build`) : OK.
- `cargo test` (`apps/overlay/src-tauri/`) : `9/9` tests Rust passés, 0 erreur, 0 warning.

### Passe 3b — Cache recherche 90 s, économie de quota, parsing Œil & lisibilité auto-height (Terminée)
- **Cache mémoire Trade2 & quota** (`packages/core/src/trade/trade-client.ts`, `search-ladder.ts`, `rate-limiter.ts`, `apps/overlay/src/services/pricecheck-service.ts`) :
  - Cache LRU en mémoire dans `TradeClient` (`25` entrées max, TTL `90 s`) indexé par `buildSearchCacheKey` (`league`, `status`, `priceOption`, `indexed`, payload JSON), retournant `fromCache: true` avec `0` requête GGG + badge discret `cache` dans `EstimateBanner`.
  - Suppression du 2e lot de `10` `/api/trade2/fetch` en mode `securable` (`1` seul lot de `10` suffit à l'estimateur plancher et divise par `2` la consommation fetch).
  - `RateLimitGuard.getAggregateStatus()` + `TradeClient.getRateLimitStatus()` calculent le maximum d'utilisation sur toutes les fenêtres actives (courtes et longues) des policies `search` et `fetch`, avec affichage dynamique du compte à rebours `cooldown Xs` dans `FooterBar` en cas de restriction active.
- **Robustesse `itemDetails` (bouton Œil)** (`packages/core/src/trade/trade-client.ts`, `apps/overlay/src/components/ListingInspector.tsx`) :
  - `extractItemDetails` normalise les tableaux de mods sous forme de chaînes ou d'objets (`{ text, description, line, string, label }`), nettoie le markup PoE2 `[id|label]`, accepte les variantes de clés (`implicit`, `explicit`, `extended.mods`, `rawItem.mods`, `itemLevel`, valeurs numériques de propriétés), et `ListingInspector` conserve un fallback sur `listing.item`. Test unitaire dédié sur un payload complet réel de `Sapphire Ring` (`/api/trade2/fetch`).
- **Formatage uniforme & filtre Devise** (`apps/overlay/src/utils/filter-state.ts`, `EstimateBanner.tsx`, `MarketListings.tsx`, `ListingInspector.tsx`) :
  - Helper unifié `formatAmountNumber` / `formatCurrencyAmount` (`< 10` → `1` décimale telle que `1.6 ex` / `1.2 div` sans arrondi à `2 ex`, `>= 10` → entier `15 ex`).
  - Sélecteur de devise déplacé hors de la barre rapide vers `SettingsDrawer` (`Ex / Div` par défaut silencieux ; badge discret affiché dans `EstimateBanner` uniquement si différent de `exalted_divine`).
- **Lisibilité, zoom UI & hauteur automatique** (`apps/overlay/src/styles.css`, `App.tsx`, `MarketListings.tsx`, `SettingsDrawer.tsx`, `apps/overlay/src-tauri/src/lib.rs`, `win32.rs`, `tauri.conf.json`) :
  - Typographie portée à `14 px` de base (`~24 px` pour le prix principal) avec largeur par défaut `520 px`, et réglage `Échelle UI` (`90%`, `100%`, `115%`, `130%`) persisté dans `user-settings`.
  - Redimensionnement automatique via `ResizeObserver` + commande Rust `resize_overlay_height(height, width)` clampée entre `320 px` et `85 %` de la hauteur écran (avec reclampage de position Win32 `clamp_overlay_position_to_bounds` si le bas/droite déborde), et affichage initial du marché limité à `6` paliers avec bouton d'expansion.

### Vérifications Passe 3b
- `npm run typecheck` : OK.
- `npm test` (`vitest run`) : `80/80` tests passés (`10/10` fichiers).
- `npm run build:overlay` (`vite build`) : OK.
- `cargo test` (`apps/overlay/src-tauri/`) : `10/10` tests Rust passés, 0 erreur, 0 warning.

### Passe 3c — Habillage visuel fidèle à Path of Exile 2 (Terminée)
- **Polices officielles Fontin & bascule de thème** (`apps/overlay/public/fonts/`, `apps/overlay/src/styles.css`, `user-settings.ts`, `SettingsDrawer.tsx`) :
  - Intégration locale de `Fontin-SmallCaps.ttf`, `Fontin-Regular.ttf`, `Fontin-Bold.ttf` et `Fontin-Italic.ttf` avec fallback `'Fontin SmallCaps', 'Cinzel', Georgia, serif` / `'Fontin', 'Segoe UI', sans-serif` et `font-variant-numeric: tabular-nums`.
  - Option persistée `fontStyle` (`Style PoE2 (Fontin)` par défaut vs `Style Moderne (Sans-serif)`) dans `SettingsDrawer`.
- **Palette, cartouche & géométrie d'infobulle PoE2** (`apps/overlay/src/styles.css`, `App.tsx`, `HeaderBar.tsx`) :
  - Fond obsidienne `rgba(8, 7, 6, 0.94)`, bordure métallique fine `#3f3524` avec halo subtil teinté par rareté, coins `2px–3px`, séparateurs dégradés centrés (`linear-gradient(90deg, transparent, rgba(168, 138, 78, 0.55), transparent)`).
  - Cartouche d'en-tête teintée par rareté (`Rare` `#ffff77`, `Unique` `#af6025`, `Magic` `#8888ff`, `Currency` `#aa9e82`, `Gem` `#1ba29b`) avec ornements CSS discrets, propriétés en `#8f887a`, mods en bleu PoE `#8888ff`, Fractured `#a29162`, Desecrated `#6bc477`, Corrupted `#d20000`.
- **Repères `P1..P9` / `S1..S9` & icônes de devises officielles** (`apps/overlay/src/utils/filter-state.ts`, `currency-icons.ts`, `CurrencyIcon.tsx`, `EstimateBanner.tsx`, `MarketListings.tsx`, `ListingInspector.tsx`, `FooterBar.tsx`) :
  - Repères de marge gauche alignés (`P1..P9` cuivre `#d17447`, `S1..S9` bleu acier `#6b9ad9`, `Imp`, `Frac`, `Σ`) et surbrillance dorée/cuivrée (`rgba(196, 154, 69, 0.14)` + bordure `#c8a858`) sur les affixes sélectionnés.
  - Résolution des icônes `https://web.poecdn.com/...` (`18×18 px`, fallback texte propre si hors ligne) depuis `trade2-data-static.json` dans `EstimateBanner`, `MarketListings`, `ListingInspector` et `FooterBar` (`1 div = X ex`), ainsi que rendu complet façon tooltip PoE2 sur le tiroir d'inspection `👁`.

### Vérifications Passe 3c
- `npm run typecheck` : OK.
- `npm test` (`vitest run`) : `80/80` tests passés (`10/10` fichiers).
- `npm run build:overlay` (`vite build`) : OK.
- `cargo test` (`apps/overlay/src-tauri/`) : `10/10` tests Rust passés, 0 erreur, 0 warning.

### Ajustements post-tests terrain (*Pain Blast*) (Terminés)
- **Séparation Sélection vs Tolérance (`ItemFilterCard.tsx`, `filter-state.ts`, `App.tsx`, `styles.css`)** :
  - Deux groupes distincts dans la barre d'outils : **Sélection** (`↺ Auto`, `Base`) et **Tolérance** toujours active (`Exact`, `-10%`, `-20%`, avec tolérance par défaut immédiatement surlignée à l'ouverture).
  - Clic sur `Exact`, `-10%`, `-20%` ou `Base` recalcule les bornes et relance immédiatement la recherche (cache `90 s` exploité) sans état de closure obsolète, tandis que le cochage individuel de mods ou l'édition `min`/`max` laisse le bouton manuel `↵ Rechercher` actif.
- **Anti double-filtrage `PDPS`/`EDPS`/`DPS` + `AttacksPerSecond`** (`packages/core/src/scoring/mod-ranking.ts`, `calibration-regressions.test.ts`) :
  - `AttacksPerSecond` n'est plus pré-coché automatiquement lorsqu'une arme d'attaque sélectionne déjà `PDPS`, `EDPS` ou `DPS`, sauf si le mod local `increased Attack Speed` est très haut tier (`T1` / `T2` ou `>= 18 %`) ; la propriété `APS` reste affichée et cochable en 1 clic.
- **Qualité (`Q%`) & `pDPS (Q20)` dans l'inspecteur 👁** (`apps/overlay/src/components/ListingInspector.tsx`, `styles.css`) :
  - Affiche systématiquement `Quality: +X%` (ou `Quality: 0%` discret sur les armes/armures avec pDPS/défenses) et libelle `pDPS (Q20)` lorsque l'objet inspecté est en dessous de `20 %` de qualité.
- **Drag natif Tauri, transparence des mods inclus, défaut `Exact` + `any` & bouclier `chance` (`capabilities/default.json`, `App.tsx`, `ItemFilterCard.tsx`, `EstimateBanner.tsx`, `query-builder.ts`, `price-estimator.ts`)** :
  - Permission `core:window:allow-start-dragging` + `getCurrentWindow().startDragging()` sur `onMouseDown` de l'en-tête (`cursor: grab` / `grabbing`).
  - Mise en évidence secondaire (`mod-row-included` + badge `→ pDPS` / `→ Rés.` / `→ Vie`, etc.) des mods déjà agrégés dans une propriété ou un pseudo-mod actif (y compris `fractured` et `implicit`).
  - Suppression de `Base`, défaut `defaultFuzzyPct = 0` (`Exact`) avec options `0% / 5% / 10% / 15%` et relance immédiate sur `-5% / -10% / -15%`, plus largeur auto ajustée du sélecteur d'âge (`7j`).
  - `priceOption` par défaut repassé à `'any'`, bouclier anti-devises mal triées (`1 chance` / `annul` / etc. > `2.5×` devise courante ou `1 chance` sur `>= 10000` hits → `excludedCount`) et `nativeFloorPrice` (`>= 60 %` du plancher dans une devise non-`exalted` → affichage `~1 alch (1.5 ex)` et copie `~price 1 alch`).

- **Correctifs *Fate Barb* (déduplication `Σ` / mods bruts, tri `MARCHÉ` & ligatures `Fontin`)** (`filter-state.ts`, `mod-ranking.ts`, `query-builder.ts`, `styles.css`, `apps/overlay/test/filter-state.test.ts`) :
  - `buildInitialFilterRows` et `toggleFilterRow` imposent une exclusion mutuelle stricte entre propriétés/`Σ` pseudo-mods actifs et leurs mods bruts couverts (y compris lorsque `allowWeight2: false` simplifie `pseudo_adds_*` vers `explicit.stat_*`), et `buildFilterOverrides` n'émet plus de `enabled: false` parasite sur un mod déjà couvert par son parent actif.
  - `groupMarketListings` trie systématiquement les paliers du tableau `MARCHÉ` par `priceInExalted` croissant (`5 ex < 4 chaos < 17 chaos`).
  - Désactivation des ligatures (`font-variant-ligatures: none; font-feature-settings: "liga" 0, "clig" 0;`) sur le thème `Fontin` pour corriger `ffi` (`2 Empty Suffixes`).

- **Blindage anti-ban 600 s, résilience UI et filtres crafteur** (`rate-limiter.ts`, `search-ladder.ts`, `query-builder.ts`, `trade-client.ts`, `FooterBar.tsx`, `EstimateBanner.tsx`, `ItemFilterCard.tsx`, `pricecheck-service.ts`, `filter-state.ts`, `App.tsx`) :
  - `RateLimitGuard` synchronise systématiquement tous les paliers (`court`/`moyen`/`long`) et toutes les règles via `Math.max(localHits, serverHits)` pour refléter les requêtes hors overlay, persiste les fenêtres glissantes longues dans `exportState`/`importState`, et applique une marge anti-ban `headroom = 1` pour tout palier `maxHits >= 3` afin de bloquer localement en `428` ou attendre `<= 5 s` avant le `429` de `600 s`.
  - `SearchLadder` modère la Passe 2 (`totalHits <= 1` et utilisation max `< 0.50` sur tous les paliers search).
  - La jauge de `FooterBar` expose le pire taux sur tous les paliers `search` + `fetch` avec tooltip détaillé (`ip 4/12 (60s) · 18/30 (300s)`).
  - Lorsqu'un `Alt+E` réussit le parsing/scoring mais que l'appel Trade2 échoue (`429`, `428`, réseau), `OverlayPricecheckService.repriceItem` conserve l'item et les filtres complets en affichant l'erreur dans `EstimateBanner` avec bouton `Réessayer`.
  - Filtres crafteur : lignes `Empty Prefix` / `Empty Suffix` cliquables (`pseudo.pseudo_number_of_empty_prefix_mods` / `_suffix_mods`, éditables), puces `Base` (`resolveExactBaseType`) et `iLvl` (pré-cochées automatiquement sur base blanche `Normal`, `Magic iLvl >= 75` ou fracturée sans gros DPS), et sélecteur de `Rareté` (`nonunique` par défaut sur Rare/Magic, `normal` sur blanche, `unique` sur Unique).
  - Vérifications : `npm run typecheck` OK (`tsc -b && tsc -p packages/core/tsconfig.pure.json && tsc -p apps/overlay/tsconfig.json`), `npm test` `91/91` (`11/11` fichiers), `npm run build:overlay` OK, `cargo test` `10/10`.

---

## Jalon 4 — Moteur & CLI `meta-sync` et synchronisation distante dans l'overlay (Terminé)

### Modules implémentés
- **Schéma versionné & validation `MetaWeights`** (`packages/core/src/scoring/meta-weights-schema.ts`, `default-meta-weights.ts`, `mod-ranking.ts`) :
  - Format normalisé `version: 1`, `league`, `generatedAt`, `source` (`"default" | "meta-sync" | "custom"`), `slotTagWeights`, `statOverrides`, `notes?`, `sampleSummary?`.
  - Validation stricte `validateMetaWeights(raw)` sans dépendance externe : rejet propre des payloads invalides/obsolètes (`version !== 1`, types incorrects, `NaN`/`Infinity`), clamp des poids dans `[-3.0, +4.0]`, et repli automatique sur `DEFAULT_META_WEIGHTS.slotTagWeights` pour toute catégorie manquante.
  - Validation `validateMetaOverridesFile(raw)` pour l'overlay manuel optionnel `meta-overrides.json`.
- **Calibrateur pur par lift marché** (`packages/core/src/scoring/meta-calibrator.ts`) :
  - `calibrateMetaWeights(snapshot, baseWeights, options)` résout les mods de `TradeListing.itemDetails` via `StatMatcher`, calcule le lift lissé de Laplace $\log_2((p_{\text{high}} + \varepsilon)/(p_{\text{low}} + \varepsilon))$ à partir du support `minSupport` (défaut `3`), génère les `statOverrides` bornés dans `[-2.0, +3.5]` et ajuste les `slotTagWeights` par famille (`Life`, `Defences`, `Resistance`, `Speed`, `Critical`, `Gem`, `Spirit`, `Damage`, `Minion`, `Rarity`, `Attribute`, `Mana`, etc.).
  - Lissage avec les priors (`alpha = 0.45` par défaut : `prior * (1 - alpha) + measured * alpha`), fusion optionnelle de `meta-overrides.json` et production du rapport structuré `MetaCalibrationReport` (tailles d'échantillons, Top 5 stats en hausse vs priors « stars de la méta », Top 3 stats dévalorisées, deltas par tag).
- **Collecteur résilient & CLI `meta-sync`** (`apps/cli/src/meta-sync.ts`, `apps/cli/src/index.ts`) :
  - Commande `npm run cli -- meta-sync` avec options `--league`, `--slots` (15 grands slots rares par défaut), `--high-min-div` (défaut `1`, converti si besoin via `CurrencyRatesLoader`), `--low-max-ex` (défaut `5`), `--out` (`meta-weights.json`), `--report` (`meta-report.md`), `--from-snapshot` (`0` appel réseau), `--delay-ms` (défaut `2500 ms`), `--overrides` et `--fresh`.
  - Sauvegarde incrémentale après chaque lot/slot dans `.cache/meta-sync-snapshot-<league>.json` et reprise transparente après `428`/`429` ou `SIGINT`.
- **Synchronisation distante optionnelle dans l'overlay** (`apps/overlay/src/services/user-settings.ts`, `pricecheck-service.ts`, `SettingsDrawer.tsx`, `App.tsx`, `styles.css`) :
  - Persistance de `remoteMetaWeightsUrl` dans `user-settings` (vide par défaut, validation `http`/`https`) avec champ `URL distante (meta-weights.json)`, bouton `Mettre à jour` et statut discret (`source`, `league`, `generatedAt`) dans `⚙ Réglages`.
  - Au démarrage, si une URL est configurée et que le cache `meta-weights-remote` dépasse `24 h`, téléchargement en arrière-plan via `TauriHttpTransport`, validation `validateMetaWeights`, application immédiate avec re-ranking si un objet est affiché, et repli silencieux sur le cache local ou `DEFAULT_META_WEIGHTS` en cas d'erreur.
- **Tests & vérifications Jalon 4** :
  - `packages/core/test/meta-calibrator.test.ts` (`5` tests) et `apps/overlay/test/user-settings.test.ts` (`3` tests).
  - Test live `meta-sync --slots accessory.amulet,armour.boots` (collecte live `accessory.amulet` `10H/10L`, gestion résiliente d'un `429` sur `armour.boots` avec sauvegarde du snapshot dans `.cache/meta-sync-snapshot-conquerors-of-wraeclast.json`), suivi de `--from-snapshot` hors ligne (`0` requête réseau) générant `meta-weights.json` et `meta-report.md`.
  - `npm run typecheck` (`tsc -b && tsc -p packages/core/tsconfig.pure.json && tsc -p apps/overlay/tsconfig.json`) : OK.
  - `npm test` (`vitest run`) : `99/99` tests passés (`13/13` fichiers).
  - `npm run build:overlay` (`vite build`) : OK.
  - `cargo test` (`apps/overlay/src-tauri/`) : `11/11` tests Rust passés.

- **Extension Endgame PoE2 (`map.*`, `sanctum.relic`, `flask.charm`)** (`item-parser.ts`, `mod-ranking.ts`, `default-meta-weights.ts`, `query-builder.ts`, `meta-calibrator.ts`, `apps/cli/src/meta-sync.ts`, `apps/overlay/src/utils/filter-state.ts`, `packages/core/test/endgame-items.test.ts`) :
  - **Parsing & catégories Trade2** : alignement complet `map.waystone`, `map.tablet`, `map.logbook`, `map.barya`, `map.ultimatum`, `sanctum.relic`, `flask.charm`, extraction de `deliriumPct` (`enchant.stat_1715784068`), `tabletUses` (`# uses remaining` / `# Maps in Range`), `numberOfTrials`, `ultimatumHint` (`Victorious | Cowardly | Deadly`), et promotion automatique vers la catégorie `sanctum` en mode `Ctrl+Alt+C` sur `sanctum.relic`.
  - **`modRanking` & `DEFAULT_META_WEIGHTS`** : levée de l'exclusion pour `map.tablet`, `sanctum.relic` (section `sanctum` scorée) et `flask.charm` avec poids initiaux et `statOverrides` dédiés, conservation des mods positifs sur items Magic 2 mods (`map.tablet`, `sanctum.relic`, `flask.charm`), et sélection structurelle sur `map_filters` (+ Delirium) pour `map.waystone` sans scorer les mods de danger de map.
  - **`QueryBuilder`** : support complet de `map_filters` (`map_tier`, `map_iiq`, `map_iir`, `map_packsize`, `map_rare_monsters`, `map_magic_monsters`, `map_bonus`, `map_revives`, `ultimatum_hint`), `misc_filters.corrupted` sur Waystones, `query.type` + `misc_filters.area_level` sur Logbooks/Barya/Ultimatum, et `query.type` exact sur Tablettes/Reliques/Charms.
  - **`meta-sync` & `meta-calibrator`** : ajout de `map.tablet`, `sanctum.relic`, `flask.charm` (`rarity: 'nonunique'`, seuils adaptés `>= 20 ex` / `1–3 ex`) et `map.waystone` T15–T16 (`>= 15 ex` / `1–3 ex`) avec section dédiée `## Waystones T15–T16` dans `meta-report.md` et calibrage `slotTagWeights['map.waystone']`.
  - Vérifications : `packages/core/test/endgame-items.test.ts` (`5` tests), `npm run typecheck` OK, `npm test` `104/104` (`14/14` fichiers), `npm run build:overlay` OK, `cargo test` `11/11`.

- **Calibration statistique `meta-calibrator.ts` & collecte `meta-sync.ts` durcies** (`meta-calibrator.ts`, `query-builder.ts`, `apps/cli/src/meta-sync.ts`, `apps/cli/src/index.ts`, `packages/core/test/meta-calibrator.test.ts`) :
  - **Support symétrique & séparation stricte des signes** : éligibilité par support total `(highCount + lowCount) >= minSupport` (défaut `5`) pour capter les vrais malus issus de la tranche `low` (`Life Regeneration`, `Light Radius`, `Accuracy Rating`), et séparation stricte dans `topRising` (`score > 0 && override > 0`) vs `topFalling` (`score < 0 && override < 0`).
  - **Magnitude des rolls & shrinkage** : bonus de magnitude (`log2(medianHigh / max(medianLow, 1))`, borné dans `[0, +1.5]`) dès `>= 3` occurrences numériques par tranche (préservant `+Spirit`, `+Projectile Skills`, `Rarity`, `Physical Damage` face aux bas rolls à `1–5 ex`) et amortissement `shrinkage = n / (n + 10)` sur les petits échantillons.
  - **Échantillons endgame représentatifs** : filtre `iLvl >= 78` (`--min-ilvl`, désactivé sur tablettes/reliques/charms/waystones), tri `sort: { indexed: "desc" }`, seuil high par défaut `--high-min-div 3` (repli automatique à `1 div` si `< 15` résultats), et `--sample-size 30` items par tranche (`1` `/search` + `3` lots de `10` `/fetch`).
  - **Tolérance batch rate-limit & diagnostic auth** : `RateLimitGuard({ maxWaitMs: 65000 })` avec attente polie loggée (`Pause rate-limit de Xs...`, abandon/sauvegarde uniquement si cooldown `> 90 s`), et affichage explicite `Auth : POESESSID actif` ou `Auth : Anonyme (IP)` au démarrage.
  - Vérifications : test live `meta-sync --slots weapon.crossbow,accessory.amulet --force` (`60H/60L` collectés en `44 s`, `0` 429) ; `npm run typecheck` OK ; `npm test` `105/105` (`14/14` fichiers) ; `npm run build:overlay` OK ; `cargo test` `11/11`.

- **Complément anti-bruit `meta-sync` & `meta-calibrator.ts`** (`meta-calibrator.ts`, `apps/cli/src/meta-sync.ts`, `apps/cli/src/index.ts`, `packages/core/test/meta-calibrator.test.ts`) :
  - **Échantillon élargi & couloir de prix propre** : `--sample-size 80` par défaut (jusqu’à `100` max, `1` `/search` + lots de `10` `/fetch` avec pauses polies), `--high-max-div 25` (`3–25 div` sur équipements), `misc_filters.filters.mirrored = { option: "false" }` sur les deux tranches, et priorité `indexed: "1day"` avec repli automatique sur `"3days"` uniquement si `totalHits < 40`.
  - **Déduplication par vendeur & support adaptatif** : `deduplicateListingsBySeller` plafonne à `1` item par vendeur (`accountName`, configurable via `maxItemsPerSeller`) par tranche avant comptage, `minSupport` s’adapte dynamiquement (`Math.max(5, Math.round(effectiveN * 0.08))`), et `meta-report.md` affiche les effectifs post-déduplication + doublons vendeur écartés.
  - **Fusion multi-jours hors ligne** : `--merge-snapshots <a.json,b.json>` (`mergeMetaSnapshots`) fusionne plusieurs snapshots en dédupliquant par `listing.id` et vendeur pour atteindre `200+` items/slot sans appel réseau.
  - Vérifications : test `--merge-snapshots` hors ligne OK, `npm run typecheck` OK, `npm test` `106/106` (`14/14` fichiers), `npm run build:overlay` OK, `cargo test` `11/11`.

- **Correctifs endgame `sanctum.relic`, `map.waystone`, `map.tablet` & calibration additive** (`stat-matcher.ts`, `item-parser.ts`, `meta-calibrator.ts`, `apps/cli/src/index.ts`, `apps/cli/src/meta-sync.ts`, `packages/core/test/endgame-items.test.ts`, `meta-calibrator.test.ts`) :
  - **Matching `sanctum.*` sur Reliques** : `StatMatcher` résout `['sanctum', 'explicit']` dès que `itemCategory === 'sanctum.relic'` et `sectionCategory === 'explicit'` (couvrant les `explicitMods` Trade2 des reliques et les templates `metres?` / `(Gold Piles)`), faisant passer la couverture de `sanctum.relic` sur le snapshot `80H/80L` de `3` à `23` stats éligibles (`#% to Honour Resistance` `+3.29`, `#% increased maximum Honour` `+2.40`).
  - **Propriétés Waystones PoE2** : support complet de `Monster Rarity` (`rareMonsters`), `Monster Effectiveness` (`magicMonsters`), `Pack Size`, `Monster Level`, `Revives Available` (y compris `0` sur T15/T16 6-mods), `Item Quantity` et `Delirium %` dans `item-parser.ts` et `analyzeWaystoneSample`.
  - **Support sparsifié & calibration additive** : `minSupport = Math.max(4, Math.round(effectiveN * 0.05))` sur `map.tablet` et `sanctum.relic` ; ajustement additif borné `clamp(prior + alpha * measured, -3.0, 4.0)` (`statAlpha = 0.40`, `tagAlpha = 0.50`) ; exclusion de `damage ... taken`, `take ... damage`, `recouped` et `reflect*` de la famille `Damage` ; alias CLI `--refresh` et suivi `collectionParams` par slot dans le snapshot.
  - Vérifications : régénération hors ligne complète sur `.cache/meta-sync-snapshot-conquerors-of-wraeclast.json` (`18` slots `80H/80L` + `map.waystone`), `npm run typecheck` OK, `npm test` `108/108` (`14/14` fichiers), `npm run build:overlay` OK, `cargo test` `11/11`.

### Prochaine étape
- **Terrain & Tag Release** : `git tag v0.2.0 && git push origin v0.2.0` pour déclencher la publication GitHub Release, et validation en jeu sur l'installeur NSIS.

---

## Jalon 5 — Packaging Release Windows Tauri v2 (NSIS) & Automatisation GitHub Actions (Terminé)

### Modules & configurations implémentés
- **Packaging Tauri v2 & icônes (`apps/overlay/src-tauri/tauri.conf.json`, `icons/`, `src/http.rs`)** :
  - Identité release alignée sur `1.0.1` (`productName: "PoE2 Pricecheck"`, `identifier: "com.poe2pricecheck.overlay"`), icônes multi-résolutions générées via `tauri icon` (`32x32.png`, `64x64.png`, `128x128.png`, `128x128@2x.png`, `icon.png`, `icon.ico` + `installerIcon` NSIS), et cible Windows `targets: ["nsis"]` (`installMode: "currentUser"`, `webviewInstallMode: "downloadBootstrapper"` léger).
  - Vérification `TauriHttpTransport` / `http.rs` : `validate_request_url` valide `http://`/`https://` sans restriction bloquante sur `raw.githubusercontent.com` et `gist.githubusercontent.com` (+ test unitaire dédié).
  - Scripts racine dans `package.json` : `build:release` (`tsc -b` + `tauri build`) et `meta:validate` (`scripts/validate-meta-weights.ts` vérifiant `validateMetaWeights` et la couverture minimale `--min-slots`, défaut `15`).
- **Zéro configuration pour les utilisateurs (`apps/overlay/src/services/meta-weights-bundle.ts`, `user-settings.ts`, `pricecheck-service.ts`, `SettingsDrawer.tsx`, `App.tsx`)** :
  - Fallback hors ligne embarqué : `BUNDLED_META_WEIGHTS` charge et valide `meta-weights.json` directement dans le bundle Vite de l'overlay (`tsconfig.pure.json` conservé intact dans `packages/core`).
  - URL distante par défaut : `https://raw.githubusercontent.com/kariamoss/poe2-pricecheck/meta-data/meta-weights.json` dans `DEFAULT_USER_SETTINGS`, tout en restant modifiable ou vidable (chaîne vide persistée) dans `⚙ Réglages`.
- **Garde-fous CI `meta-sync` (`apps/cli/src/meta-sync.ts`, `apps/cli/src/index.ts`, `apps/cli/test/meta-sync-ci.test.ts`)** :
  - Ajout de `--min-slots <n>` (défaut `15`) et `--ci` avec `calibrateAndWriteOutputs` et `isHttp403Error` : en mode `--ci`, un HTTP `403` (challenge Cloudflare) logue un diagnostic explicite et termine en erreur sans écraser `meta-weights.json`, et `--out` n'est écrit que si `>= minSlots` sont collectés et `validateMetaWeights` réussit.
  - `User-Agent` GGG explicite : `OAuth poe2-local-pricecheck/1.0.1 (contact: kariamoss@users.noreply.github.com)`.
- **Workflows GitHub Actions (`.github/workflows/meta-sync.yml`, `.github/workflows/release.yml`) & `cheatsheet_poe2_pricecheck.md`** :
  - `meta-sync.yml` : cron hebdomadaire (`0 4 * * 1`) + `workflow_dispatch` (`league`, `sample_size`, `slots`), secret `POE_SESSID`, upload artifacts `meta-report.md` + snapshot (14 jours), validation `meta:validate` et publication sur la branche orpheline `meta-data` (`chore(meta): sync <league> [skip ci]`).
  - `release.yml` : déclenché sur tags `v*` ou `workflow_dispatch` (`windows-latest`), sync optionnel depuis `origin/meta-data`, `meta:validate`, `typecheck`, `npm test`, `cargo test`, `npm run build:release`, génération `SHA256SUMS.txt` / `.sha256` et publication GitHub Release via `softprops/action-gh-release@v2`.

### Vérifications Jalon 5
- `npm run meta:validate` : OK (`meta-weights.json` v1, `source=meta-sync`, ligue `Conquerors of Wraeclast`, `37` slots dont `19` analysés, `115` overrides).
- `npm run typecheck` (`tsc -b && tsc -p packages/core/tsconfig.pure.json && tsc -p apps/overlay/tsconfig.json`) : OK.
- `npm test` (`vitest run`) : `112/112` tests passés (`15/15` fichiers).
- `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` : `12/12` tests Rust passés.
- `npm run build:release` : OK (`PoE2 Pricecheck_0.1.0_x64-setup.exe`, `3 419 696` octets sous `apps/overlay/src-tauri/target/release/bundle/nsis/`).

---

### Micro-fonctionnalités de confort UI (`apps/overlay/src/`, sans appel réseau supplémentaire) (Terminée)
- **Historique de navigation des 5 derniers objets (`‹ ›`)** (`apps/overlay/src/utils/item-history.ts`, `components/HeaderBar.tsx`, `App.tsx`, `styles.css`, `apps/overlay/test/history-and-converter.test.ts`) :
  - Historique circulaire en mémoire borné à `5` entrées (`ItemHistoryEntry` : objet parsé, filtres actifs, estimation, paliers de marché, éventuelle erreur) avec déduplication sur `rawText` exact (mise à jour et remontée en tête lors d'un nouvel `Alt+E`, mise à jour en place lors d'une relance `Rechercher` sur un ancien objet).
  - Contrôle discret `‹ 2/5 ›` via `<button>` dans `HeaderBar` à gauche des boutons `📌 / ⚙ / ✕` (affiché dès `2` objets, ignoré par le drag de fenêtre, tooltips indiquant le nom de l'objet précédent/suivant et états désactivés aux bornes).
- **Convertisseur rapide de devises** (`apps/overlay/src/utils/currency-converter.ts`, `components/CurrencyConverterPopover.tsx`, `components/FooterBar.tsx`, `App.tsx`, `styles.css`) :
  - Taux `1 div = X ex` du pied de page cliquable (curseur pointeur, surlignage doré au survol, tooltip `Convertisseur rapide`) ouvrant une bulle compacte ancrée au-dessus du pied de page, calculée uniquement sur `CurrencyRatesSnapshot` en mémoire.
  - Champ numérique autofocusé acceptant `.` et `,` (`0.4` ou `0,4`), bascule de devise source (`Div` / `Ex` / `Chaos`), raccourcis `0.25`, `0.5`, `0.75`, affichage instantané des autres devises principales avec icônes d'orbes et bouton de copie discret sur chaque résultat arrondi ; fermeture prioritaire au clic hors bulle ou sur `Échap` sans fermer l'overlay.
- **Vérifications** : `npm run typecheck` OK, `npm test` `117/117` (`16/16` fichiers), `npm run build:overlay` OK (`packages/core` inchangé).

---

### Mini-check premier lancement & alerte de mise à jour GitHub Releases (`apps/overlay/`, sans toucher à `packages/core`) (Terminée)
- **Mini-check au premier lancement** (`apps/overlay/src/services/user-settings.ts`, `components/OnboardingCard.tsx`, `components/SettingsDrawer.tsx`, `App.tsx`, `adapters/tauri-win32.ts`, `apps/overlay/src-tauri/src/lib.rs`, `win32.rs`) :
  - Ajout du champ persisté `hasCompletedOnboarding: boolean` (défaut `false`) dans `UserSettings`.
  - Commandes Rust `show_onboarding_centered`, `set_onboarding_active`, `hide_to_tray` + `OverlayState.is_onboarding` (`should_hide_on_focus_loss_with_modes`, `compute_centered_position`) : si `hasCompletedOnboarding === false` au démarrage, affiche la fenêtre centrée avec focus sans auto-fermeture sur perte de focus.
  - Carte compacte `OnboardingCard` (nom, version `getVersion()`, prérequis Affichage `Windowed Fullscreen`, Langue `English`, raccourci `Alt + E` + zone de notification) avec bouton principal `C'est parti (masquer en arrière-plan)` ; un appui direct sur `Alt + E` en jeu valide automatiquement `hasCompletedOnboarding = true` et affiche le price-check sans bloquer ; lien discret `Revoir le guide rapide` dans `⚙ Réglages`.
- **Alerte de mise à jour GitHub Releases** (`apps/overlay/src/services/update-checker.ts`, `pricecheck-service.ts`, `components/FooterBar.tsx`, `components/SettingsDrawer.tsx`, `App.tsx`, `apps/overlay/test/onboarding-and-updates.test.ts`) :
  - Extraction automatique `owner/repo` depuis `remoteMetaWeightsUrl` (avec repli sur `DEFAULT_REMOTE_META_WEIGHTS_URL`), requête silencieuse en arrière-plan vers `https://api.github.com/repos/{owner}/{repo}/releases/latest` (`Accept: application/vnd.github+json`) via `TauriHttpTransport` avec cache local `24 h` (`github-latest-release`), comparaison SemVer stricte contre `getVersion()`.
  - Si une version strictement plus récente est publiée : badge doré discret `↑ vX.Y.Z` dans `FooterBar` (à côté de la jauge rate-limit, infobulle `Nouvelle version disponible — ouvrir la page de téléchargement`) ouvrant `html_url` via `openUrl` (`@tauri-apps/plugin-opener`), et état de version dans `⚙ Réglages` (`À jour (vX.Y.Z)` ou `Mise à jour vX.Y.Z disponible` + bouton `Télécharger`).
- **Vérifications** : `npm run typecheck` OK, `npm test` `121/121` (`17/17` fichiers), `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `14/14` (`packages/core` inchangé).

---

## Jalon 6 — Analyseur *The Well of Souls* (`v1.1.0`) (Terminé)

### Modules implémentés
- **Détection géométrique HUD & OCR natif Windows (`apps/overlay/src-tauri/Cargo.toml`, `src/well_of_souls.rs`, `src/win32.rs`, `src/lib.rs`)** :
  - Activation des features `windows 0.58` : `Foundation`, `Foundation_Collections`, `Globalization`, `Graphics_Imaging`, `Media_Ocr`, `Storage_Streams`, `Win32_Graphics_Dwm` (en complément de `Win32_Graphics_Gdi`).
  - Désactivation des transitions/fondus DWM sur la fenêtre overlay au démarrage (`DwmSetWindowAttribute(..., DWMWA_TRANSITIONS_FORCEDISABLED, 1)`), coordonnées client physiques (`GetClientRect` + `ClientToScreen`), calcul du viewport HUD 16:9 (`compute_hud_viewport` / `compute_hud_viewport_for_cursor` avec ancrage ultrawide si ratio `> 1.85`) et vérification de proximité du slot Well of Souls (`x: 0.26..0.46`, `y: 0.18..0.46`, slot exact `x: 0.29..0.42`, `y: 0.20..0.44`).
  - Commande asynchrone `scan_well_of_souls(cursor_x, cursor_y, force_scan)` : capture en mémoire uniquement du panneau Well of Souls (`x: 0.22..0.495`, `y: 0.16..0.77`) via GDI `BitBlt` + `GetDIBits` (`0` fichier disque, pré-capture + OCR avant affichage lors de `Alt+E`, ou masquage sur thread principal + `100 ms` + `DwmFlush()` × 2 avant `BitBlt` et réaffichage immédiat à `wellPanelRect.right + 14px` avant OCR), OCR natif `OcrEngine::TryCreateFromLanguage("en-US")` (repli `TryCreateFromUserProfileLanguages`), confirmation tolérante à l'infobulle PoE2 (`WELL`+`SOUL` en `yRatio < 0.26`, ou `CONFIRM` en `yRatio >= 0.82` avec `WELL` ou `>= 2` choix en `0.44..0.85`), extraction de jusqu'à `3` choix (`yRatio 0.44..0.86`, `xRatio 0.04..0.96`, fusion multi-lignes `<= 0.045`) et retour de `wellPanelRect`.
- **Placement intelligent sans chevauchement (`src/well_of_souls.rs`, `src/lib.rs`, `src/adapters/tauri-win32.ts`)** :
  - Ouverture directe à `wellPanelRect.right + 14px` sur `Alt+E` + verrouillage `lockedWellRectRef` / `active_well_panel_rect` lors des redimensionnements `ResizeObserver` (`resize_overlay_height`), permettant de voir simultanément le Well of Souls à gauche, l'overlay au centre-droit et l'inventaire à droite.
- **Simulation & scoring pur des 3 choix (`packages/core/src/scoring/well-of-souls.ts`, `stat-matcher.ts`, `item-parser.ts`, `mod-ranking.ts`, `index.ts`)** :
  - Détection native de `Desecrated Prefix` / `Desecrated Suffix` (avec ou sans `Unrevealed`) dans `item-parser.ts` (`section: 'desecrated'`, `unrevealed: true`, badge `Des P` / `Des S`).
  - `cleanOcrModLine` (normalisation casse/ponctuation et tolérance OCR `O -> 0`, `I/l -> 1` autour des chiffres + `1 -> i` / `0 -> o` intra-mot) + `StatMatcher.matchTextFuzzy` sur `desecrated` / `explicit`.
  - `inferDesecratedSlotAffixType`, `calculateModTier` (selon `baseType` / `itemLevel`), `classifyStatTagFamilies` et scoring exact via `scoreMod(..., metaWeights)`.
  - Clonage `simulatedItem` remplaçant `Desecrated Prefix`/`Suffix`, recalcul `computeNormalizedProperties` et `computeAggregatedStats` (`pDPS`, `eDPS`, `DPS`, `totalLife`, `totalEleRes`, `armour`, `evasion`, `energyShield`, dégâts d'attaque, etc.), calcul des gains nets `statDeltas`, tri par `metaScore` décroissant et marquage `isRecommended: true` si `metaScore >= 2.0` (`tsconfig.pure.json` avec `types: []` conservé intact).
- **Intégration UI & protection quota GGG (`apps/overlay/src/components/WellOfSoulsPanel.tsx`, `ItemFilterCard.tsx`, `App.tsx`, `pricecheck-service.ts`, `item-history.ts`, `styles.css`)** :
  - Sur `Alt+E` d'un item `Desecrated`, déclenchement parallèle de `scan_well_of_souls` et du pricecheck de base ; fusion propre dans l'historique `< 1/5 >`, panneau `"Well of Souls — 3 choix détectés"` directement sous la ligne Desecrated et bouton manuel `"🔮 Scanner Well of Souls"` (`force_scan = true`).
  - Affichage par choix : rang/étoile (`★ #1`, `#2`, `#3`), tier (`P5`, `S2`), texte, `statDeltas`, barre/badge `Poids X.Y`, prix simulé + delta (`~18 ex (+12 ex)`), auto-estimation sur `#1` uniquement (et `#2` seulement si `metaScore >= 2.8` et utilisation rate-limit `< 50 %`), bouton `"💰 Estimer"` à la demande sur les autres lignes.

### Vérifications Jalon 6 (`v1.1.0`)
- `npm run meta:validate` : OK.
- `npm run build:core` & `npm run typecheck` (`tsc -b && tsc -p packages/core/tsconfig.pure.json && tsc -p apps/overlay/tsconfig.json`) : OK.
- `npm test` (`vitest run`) : `128/128` tests passés (`18/18` fichiers, dont `packages/core/test/well-of-souls.test.ts`).
- `npm run build:overlay` (`vite build`) : OK.
- `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` : `21/21` tests Rust passés, 0 erreur, 0 warning.

### Affinage Well of Souls — Filtres actifs, quota & fiabilité des comparables (Terminé)
- **Requêtes simulées basées sur les filtres actifs (`packages/core/src/scoring/well-of-souls.ts`, `search-ladder.ts`, `apps/overlay/src/services/pricecheck-service.ts`, `App.tsx`)** :
  - `buildWellSimulatedOverrides` part des filtres actifs de l'overlay (`baseOverrides` issus de `ItemFilterCard` : mods cochés/décochés tels que Leech / `req.lvl`, bornes min/max, devise, fraîcheur, tolérance), met à jour le pseudo-mod parent actif (`pseudo_total_life`, `pseudo_total_elemental_resistance`, etc.) ou la propriété d'équipement active (`PDPS`, `EDPS`, `DPS`, défenses) lorsque le mod candidat l'alimente, ou ajoute sinon le mod dévoilé seul.
  - Applique par défaut `-10 %` sur la borne min ajoutée du mod candidat lorsque la tolérance active est `Exact (0 %)`, tout en respectant `-5 %` / `-10 %` / `-15 %` si sélectionné manuellement ; marque les estimations Well déjà calculées comme obsolètes (`stale: true` → bouton `↻ Ré-estimer`) lors d'une relance `Rechercher` sans déclencher d'appel supplémentaire.
- **Économie quota Trade2 & auto-estimation ciblée (`user-settings.ts`, `SettingsDrawer.tsx`, `search-ladder.ts`, `App.tsx`)** :
  - Auto-estimation automatique activée uniquement sur les choix résolus ayant un bon poids méta (`metaScore >= 2.0`), tant que le rate-limit reste `< 60 %` et sans cooldown actif (réglage `autoEstimateWellChoice1`, activé par défaut et désactivable dans `⚙ Réglages`) ; les autres lignes gardent le bouton à la demande `"💰 Estimer"`.
  - Option `allowPass2: false` dans `runSearchLadder` limitant strictement chaque simulation Well of Souls à `1` seule passe Trade2.
- **Transparence sur la fiabilité (`WellOfSoulsPanel.tsx`, `styles.css`)** :
  - Affichage du nombre d'offres trouvées (`· X offres`), passage en teinte ambre avec avertissement `⚠ X offres` si `totalHits < 5` ou `confidenceScore < 45`, et bouton discret `↗` ouvrant la recherche Trade2 simulée exacte.
- **Parité stricte Well of Souls ↔ objet révélé & masquage bouton post-révélation (`well-of-souls.ts`, `ItemFilterCard.tsx`, `well-of-souls.test.ts`)** :
  - `evaluateWellOfSoulsOptions` et `buildWellSimulatedOverrides` normalisent tout identifiant candidat `desecrated.stat_*` vers la stat Trade2 standard `explicit.stat_*` et créent/incrémentent les pseudo-mods agrégés visibles (`pseudo.pseudo_total_life`, `pseudo_total_elemental_resistance`, etc.) ainsi que les propriétés (`pDPS`/`eDPS`/`DPS`, défenses) exactement comme sur l'objet réel après révélation, sans aucun `misc_filters.desecrated`.
  - `ItemFilterCard` n'affiche le bouton `"🔮 Scanner Well of Souls"` que sur les lignes encore non dévoilées (`/^(?:unrevealed\s+)?desecrated\s+(?:prefix|suffix|modifier)$/i`), en le masquant dès qu'un mod Desecrated est révélé (`Des P5 ...`).
- **Vérifications** : `npm run build:core` OK, `npm run typecheck` (`tsc -b && tsc -p packages/core/tsconfig.pure.json && tsc -p apps/overlay/tsconfig.json`) OK, `npm test` `131/131` (`18/18` fichiers, `well-of-souls.test.ts` `9/9` incluant le test de parité stricte Foe Coil), `npm run build:overlay` OK.

---

## Jalon 7 — Moteur de Synergies / Contradictions & Résumé Préfixes / Suffixes (Terminé)

### Modules implémentés
- **Moteur pur de Synergies & Archétypes (`packages/core/src/scoring/synergy.ts`, `mod-ranking.ts`, `well-of-souls.ts`, `index.ts`)** :
  - Détection de l'archétype offensif dominant (`"Attack" | "Caster" | "Minion" | null`) à partir de la somme des scores de base positifs des mods réels (`explicit`, `desecrated` révélé, `fractured`, `crafted`), sous seuil minimal (`top >= 3.0`, marge `>= 2.0`, ratio `>= 1.4`) pour laisser neutres les items purement défensifs (Vie/Résistances/Vitesse de déplacement).
  - `computeItemSynergies(item, baseScoredMods, metaWeights?, options?)` combinant règles métier PoE2 (synergies `Caster + Gem`, `Attack + Speed/Crit/Phys/Elem`, `Minion + Gem/Aura/Spirit`, cohérence `Int + Caster/ES`, `Dex + Attack/Evasion`, `Str + Melee/Armour` ; contradictions uniquement sur le mod minoritaire/hors-build dont `Dexterity` seule sur item `Caster` sans jamais pénaliser `# to all Attributes`) et matrice calibrée optionnelle `metaWeights.slotTagSynergies[category]["TagA+TagB"]` évaluée entre deux mods distincts (`synergyDelta` borné dans `[-0.8, +0.8]`, `synergyReason`, `synergyKind: 'synergy' | 'conflict' | 'neutral'`).
  - Intégration de `synergyDelta` dans `rankItemMods` (avec respect du plafond `lowTierCapApplied` sur les bas tiers `T6+` et exigence `other.score >= 2.0` pour les synergies positives) et dans `evaluateWellOfSoulsOptions` (prise en compte des synergies/contradictions avec les mods déjà présents sur l'item).
- **Calibration des co-occurrences dans `meta-sync` (`meta-weights-schema.ts`, `meta-calibrator.ts`, `apps/cli/src/meta-sync.ts`)** :
  - Ajout du champ optionnel rétrocompatible `slotTagSynergies?: Record<string, Record<string, number>>` dans `MetaWeights` et validation/clamp `[-0.8, +0.8]` (`META_SYNERGY_MIN` / `META_SYNERGY_MAX`) dans `validateMetaWeights`.
  - Calcul par slot des paires de familles de tags (`"TagA+TagB"` triée) apparaissant sur deux mods distincts d'un même item (exclusion des auto-paires d'un même mod), filtrage par support (`>= max(8, slotMinSupport)`) et lift net, lissage conservateur et section `"### Synergies détectées"` (Top 3 positives / Top 2 négatives) dans `meta-report.md`.
- **Résumé Préfixes / Suffixes (`packages/core/src/scoring/affix-summary.ts`)** :
  - `computeAffixBalance(item, rankedMods)` séparant les affixes (`explicit`, `fractured`, `desecrated`, `crafted`) en Préfixes / Suffixes : compte `utilisé / max` (adapté `Rare` `3/3`, `Jewel` `2/2`, `Magic` `1/1`), score total pondéré positif à 1 décimale, nombre de mods forts (`score >= 2.5`), slots ouverts, côté dominant (`'prefix' | 'suffix' | 'balanced'`) et note de craft (`"Valeur sur les Préfixes"`, `"Valeur sur les Suffixes"`, `"Équilibré"`). Retourne `null` pour Uniques, Currency, Waystones, Tablets, Relics, Charms et items sans décorateurs Prefix/Suffix.
- **Intégration UI (`apps/overlay/src/utils/filter-state.ts`, `ItemFilterCard.tsx`, `WellOfSoulsPanel.tsx`, `App.tsx`, `styles.css`)** :
  - Barre compacte 1 ligne au-dessus de la liste des mods dans `ItemFilterCard` (`Préfixes X.X (u/m) | Suffixes Y.Y (u/m)` avec mise en relief dorée du côté dominant et infobulle de conseil craft).
  - Micro-indicateurs discrets `⚡` / `⚠` sur les mods ayant `|synergyDelta| >= 0.25` (avec détail raison/delta dans l'infobulle) et badges `⚡ Synergie` / `⚠ Hors-build` sur les options candidates dans `WellOfSoulsPanel`.

### Vérifications Jalon 7
- `packages/core/test/synergy.test.ts` (`7` tests) couvrant amulette Caster (+Dex vs All Attributes), anneau Attack (+Cast Speed), item purement défensif, Well of Souls Caster, `computeAffixBalance`, co-occurrence distincte dans `meta-calibrator` et validation rétrocompatible `slotTagSynergies`.
- `npm run build:core` : OK.
- `npm run typecheck` (`tsc -b && tsc -p packages/core/tsconfig.pure.json && tsc -p apps/overlay/tsconfig.json`) : OK.
- `npm test` (`vitest run`) : `138/138` tests passés (`19/19` fichiers).
- `npm run build:overlay` (`vite build`) : OK.
- `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` : `21/21` tests Rust passés.
- Calibration hors ligne `npx tsx --conditions=development apps/cli/src/index.ts meta-sync --from-snapshot ".cache/meta-sync-snapshot-conquerors-of-wraeclast.json"` + `npm run meta:validate` : OK (`meta-weights.json` + `meta-report.md` régénérés avec `slotTagSynergies` et sections `### Synergies détectées`).

---

## Jalon 8 — Analyseur Recombinateur (`0` OCR, basé sur l'historique & moteur de synergies Jalon 7) (Terminé)

### Modules implémentés
- **Moteur pur Recombinateur (`packages/core/src/scoring/recombinator.ts`, `index.ts`)** :
  - `isRecombinatorItemEligible(item)` & `checkRecombinatorCompatibility(itemA, itemB)` : vérifie l'éligibilité stricte (`Magic` ou `Rare`, non `Corrupted`, non `Mirrored`, non `Unique`, non `Unidentified`, équipements/bijoux uniquement `weapon.*` / `armour.*` / `accessory.*` à même `itemCategory` en excluant currency/waystone/tablet/relic/charm/jewel/flask/gem/card), extrait séparément les mods `fractured` (`"Suit sa base si conservée"`), signale les écarts d'iLvl (`>= 5`) et différences de `baseType`.
  - `extractSelectablePoolMods` & `extractRecombinatorModPools` : extrait les affixes sélectionnables de A et B (excluant implicites, enchants, runes, mods `desecrated` non dévoilés et `fractured`), normalise `desecrated.stat_*` → `explicit.stat_*`, et calcule la clé de conflit (`statId` canonique / signature hybride / famille exclusive `gem_spell_level`, `gem_elem_level`).
  - `evaluateRecombinatorCombo(itemA, itemB, selectedFromA, selectedFromB, statMatcher, metaWeights?)` : valide les règles PoE2 (`>= 1` mod de A, `>= 1` mod de B, max `3` Préfixes / `3` Suffixes, zéro conflit de `statId`/famille, avertissements si une base fracturée consomme un slot ou entre en conflit), construit un `simulatedItem` Rare normalisé (`explicit.*`, jamais `desecrated.stat_*`), recalcule les propriétés mécaniques (`pDPS`, `eDPS`, `DPS`, `totalLife`, `totalEleRes`, `armour`, `evasion`, `energyShield`, `spirit`) et score via `scoreMod` + `computeItemSynergies` (Jalon 7).
  - `suggestRecombinatorCombos(..., limit = 3)` : explore `1+1`, `2+1`/`1+2`, plus `2+2` (uniquement si tous les mods `>= 2.5` avec synergie positive, marqué `"2+2 · Risqué"`), élimine les contradictions fortes d'archétype sauf repli obligé, et retourne un Top 3 diversifié (`1+1 · Proba élevée`, `2+1 · Haute valeur`, `Alternative` / `2+2 · Risqué`).
  - `buildRecombinatorTradeQueryOptions` & `computeRecombinatorEv(estimatedEx, successChancePct, costAEx, costBEx)` : requête simulée sur les mods sélectionnés agrégés en pseudo-mods standard, marge `-10 %`, rareté `nonunique`, sans `req.lvl` ni `type.ilvl`, `type.base` exacte uniquement si `sameBaseType`, et calcul EV (`expectedValueEx`, `totalCostEx`, `netProfitEx`, `verdict: 'profitable' | 'marginal' | 'loss'`).
- **Estimation Trade2 simulée économe (`apps/overlay/src/services/pricecheck-service.ts`)** :
  - `0` appel Trade2 automatique à l'ouverture ; `analyzeRecombinatorPair` et `evaluateRecombinatorSelection` tournent 100 % en local.
  - `estimateRecombinatorComboPrice` exécute strictement `1` seule passe Trade2 (`allowPass2: false`) à la demande au clic sur `💰 Estimer` et retourne estimation, nombre d'offres, confiance et lien Trade2 direct.
- **Intégration UI (`apps/overlay/src/components/ItemFilterCard.tsx`, `RecombinatorPanel.tsx`, `App.tsx`, `styles.css`)** :
  - Bouton discret `"⚗ Recombiner avec [Nom de l'item]"` dans `ItemFilterCard` dès que l'objet courant est éligible et qu'au moins un partenaire compatible existe dans l'historique des 5 derniers objets.
  - Panneau `RecombinatorPanel` (style PoE2 Fontin + obsidienne/or, refermable en 1 clic / `Échap`) : en-tête A/B avec prix en cache et sélecteur de partenaire, onglet `Suggestions (Top 3)` (badges `1+1`/`2+1`/`2+2 · Risqué`, provenance `[A]`/`[B]`, score + `⚡`/`⚠`, bouton `💰 Estimer` avec alerte ambre `< 5` offres et lien `↗ Trade2`, champ `% succès (jeu)` calculant instantanément `EV ~X ex · Net +Y ex` vert/ambre/rouge), et onglet `Personnalisé` avec cases à cocher, blocage des doublons, validation `3P/3S` temps réel, score live et estimation à la demande.

### Vérifications Jalon 8
- `packages/core/test/recombinator.test.ts` (`5` tests) couvrant compatibilité, pools/fractured/3P3S/doublons, classement Top 3 Caster vs Dexterity, parité requête Trade2 (`0` `desecrated.stat_*`, pseudo-mods, `-10 %`, base conditionnelle, `1` passe) et calcul EV.
- `npm run build:core` : OK.
- `npm run typecheck` (`tsc -b && tsc -p packages/core/tsconfig.pure.json && tsc -p apps/overlay/tsconfig.json`) : OK.
- `npm test` (`vitest run`) : `144/144` tests passés (`20/20` fichiers).
- `npm run build:overlay` (`vite build`) : OK.
- `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` : `21/21` tests Rust passés.

### Correctifs terrain post-tests en jeu (Jalons 7 & 8) (Terminés)
- **Bouton Recombiner dans la barre de titre (`HeaderBar.tsx`, `ItemFilterCard.tsx`, `Icons.tsx`, `App.tsx`, `styles.css`)** :
  - Suppression complète de la bannière pleine largeur sous `Auto/Exact/Rechercher` dans `ItemFilterCard.tsx`.
  - Ajout d'un bouton icône `<button>` compact (`RecombinatorIcon` SVG 14 px, teinte dorée, `title="Recombiner avec [Nom] (+N)"`) dans `HeaderBar.tsx` à côté du pager historique `< 1/5 >`, affiché uniquement si un autre objet compatible existe dans l'historique et basculant `RecombinatorPanel`.
- **Nettoyage visuel synergies, remplacement des emojis & calibrage `synergy.ts`** (`ItemFilterCard.tsx`, `RecombinatorPanel.tsx`, `WellOfSoulsPanel.tsx`, `Icons.tsx`, `packages/core/src/scoring/synergy.ts`) :
  - `ItemFilterCard.tsx` : suppression des badges positifs sur les lignes de mods (détail conservé dans `title`), affichage d'un discret SVG ambre `12 px` uniquement sur les vraies contradictions (`synergyKind === 'conflict' && synergyDelta <= -0.35`).
  - `RecombinatorPanel.tsx` & `WellOfSoulsPanel.tsx` : suppression des icônes répétées par ligne de mod (conservation du badge texte sobre `Synergie +X.X` / `Hors-build -X.X` en en-tête) et remplacement des emojis système (`⚗`, `⚡`, `💰`, `⚠`, `🔮`) par des SVG monochromes (`RecombinatorIcon`, `EstimateCoinIcon`, `AlertTriangleIcon`, `WellOrbIcon`).
  - `synergy.ts` : exclusion d'`Accuracy Rating` seul (`isAccuracyOnly`) de l'axe `Attack` et des bonus positifs, et atténuation/plafonnement des synergies positives sur armes bas niveau (`itemLevel < 30`) ou paires isolées pour éviter la saturation à `+0.8`.
- **Anti auto-recombinaison & déduplication empreinte historique (`item-history.ts`, `App.tsx`, `RecombinatorPanel.tsx`)** :
  - `computeItemFingerprint` / `isSameHistoryItem` dans `item-history.ts` dédupliquent l'historique sur l'empreinte normalisée (`catégorie + rareté + nom + baseType + iLvl + états + mods triés`) en plus de `rawText`, et excluent strictement l'objet courant par index d'historique, `rawText` et empreinte normalisée dans la liste des partenaires.
- **Déduplication Top 3 & règles PoE2 de sélection de base (`recombinator.ts`, `recombinator.test.ts`)** :
  - `suggestRecombinatorCombos` déduplique par signature canonique des mods finaux (`resultModSetSignature`: `statId + valeurs + tier` triés, indépendamment de `[A]`/`[B]`), en conservant la variante la plus équilibrée / meilleure base.
  - Suppression complète de `"50 % de chance de conserver chaque base"` ; remplacement par l'alerte factuelle PoE2 (`"Bases différentes (...) : conservation non garantie (PoE2 tend à favoriser la base de plus bas niveau ; implicite et stats de base non garantis)"`, note sur écart de niveau requis/iLvl, et alerte de compatibilité des types de défense pour armures).
- **Vérifications** : `npm run build:core` OK, `npm run typecheck` OK, `npm test` `148/148` (`20/20` fichiers : `recombinator.test.ts` `7/7`, `synergy.test.ts` `9/9`, `history-and-converter.test.ts` `6/6`), `npm run build:overlay` OK.

---

### Passe QoL 3 — Démarrage automatique Windows & Mode Veille intelligent PoE2 (Terminée)
- **Autostart Windows sans droits admin & hook NSIS (`apps/overlay/src-tauri/Cargo.toml`, `src/win32.rs`, `src/lib.rs`, `nsis-hooks.nsh`, `tauri.conf.json`)** :
  - Ajout de la feature `Win32_System_Registry` (`windows 0.58`) et gestion de la clé utilisateur `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` (valeur `PoE2LocalPricecheck` → `"<exe_path>" --autostart`) via les commandes Tauri `get_autostart_enabled`, `set_autostart_enabled` et `get_startup_context`.
  - Détection du flag CLI `--autostart` (`has_autostart_arg`) empêchant tout affichage de fenêtre au démarrage (même si `hasCompletedOnboarding` est `false`, jusqu'au lancement de PoE2 ou clic sur le tray).
  - Hook de désinstallation NSIS (`installerHooks: "nsis-hooks.nsh"` → `!macro NSIS_HOOK_POSTUNINSTALL`) supprimant proprement `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\PoE2LocalPricecheck` lors de la désinstallation.
- **Détection PoE2 & Mode Veille 5 s (`apps/overlay/src-tauri/src/win32.rs`, `src/lib.rs`)** :
  - Fonction légère `is_poe2_running() -> bool` (`FindWindowW("POEWindowClass")` + fallback `EnumWindows` filtrant navigateurs/shell via `is_poe2_candidate_window`).
  - Boucle de surveillance toutes les `5 s` pilotée par la machine d'état `Poe2LifecycleMachine` :
    - **Veille (PoE2 fermé)** : désenregistre le raccourci global `Alt+E`, masque l'overlay (sauf ouverture manuelle via le tray / Onboarding), met à jour l'infobulle (`"PoE2 Pricecheck — En veille (en attente de PoE2)"`) et l'entrée d'état désactivée en tête du menu tray (`"En veille (PoE2 fermé)"`).
    - **Actif (PoE2 détecté)** : enregistre `Alt+E` sans double enregistrement, émet `poe2-lifecycle` (`{ running: true }`), met à jour l'infobulle (`"PoE2 Pricecheck — Prêt (Alt+E)"`) et le menu tray (`"PoE2 détecté (Actif)"`). Ajout d'une entrée `"Réglages"` dans le menu tray.
- **Intégration UI & appels réseau différés (`apps/overlay/src/adapters/tauri-win32.ts`, `utils/startup-lifecycle.ts`, `services/pricecheck-service.ts`, `components/OnboardingCard.tsx`, `SettingsDrawer.tsx`, `App.tsx`, `styles.css`)** :
  - Case à cocher `"Démarrer avec Windows (en veille tant que PoE2 n'est pas lancé)"` dans `OnboardingCard.tsx` et toggle `"Démarrer avec Windows (veille auto hors PoE2)"` synchronisé avec `get_autostart_enabled` / `set_autostart_enabled` dans `SettingsDrawer.tsx`.
  - En lancement `--autostart` hors PoE2, `DeferredBootCoordinator` diffère les appels réseau de démarrage (taux `poe.ninja`, synchro `meta-weights`, check GitHub Releases) jusqu'à `poe2-lifecycle` (`running: true`) ou ouverture manuelle depuis le tray, et `refreshCachesIfStale()` rafraîchit les caches expirés lors d'une réouverture ultérieure de PoE2.
- **Tests & vérifications** :
  - Tests Rust (`win32::tests`: formatage commande `--autostart`, filtre fenêtre candidate, machine d'état fermé → ouvert → fermé sans double enregistrement, préservation ouverture manuelle/onboarding) et Vitest (`apps/overlay/test/autostart-lifecycle.test.ts`).
  - `npm run typecheck` (`tsc -b && tsc -p packages/core/tsconfig.pure.json && tsc -p apps/overlay/tsconfig.json`) : OK (`packages/core` inchangé).
  - `npm test` : `151/151` tests passés (`21/21` fichiers).
  - `npm run build:overlay` : OK.
  - `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` : `25/25` tests Rust passés, 0 warning.

---

## Jalon 9 — Analyseur de rentabilité des Faveurs Ritual (`ex / 1 000 Tribute`, poe.ninja multi-catégories, OCR ciblé) (Terminé)

### Modules implémentés
- **Moteur pur de rentabilité Ritual (`packages/core/src/scoring/ritual.ts`, `index.ts`)** :
  - `parseRitualTributeFromClipboard(rawText)` : extraction tolérante des coûts Tribute/Defer depuis le texte `Ctrl+C` (`"Cost: 2,450 Tribute"`, `"Tribute Cost: 2450"`, `"12 400 Tribute"`, `"Deferral Cost: 368"`) en ignorant les coûts de Mana/Life des gemmes (`tsconfig.pure.json` avec `types: []` conservé intact).
  - `evaluateRitualFavour(input)` : calcule `totalValueEx = unitPriceEx * stackSize`, `exPer1kTribute`, `divPer1kTribute`, `estimatedDeferCost` (`deferCost ?? ceil(tributeCost * 0.15 * deferCostMultiplier)`), `affordability` (`'buy' | 'defer_only' | 'cannot_afford' | 'unknown'`), `verdict` indexé dynamiquement sur `divToExRate` (`'jackpot' | 'profitable' | 'marginal' | 'skip'`) et `recommendation` courte en français.
- **Couverture ressources Ritual & piles `poe.ninja` (`packages/core/src/parser/item-parser.ts`, `trade/query-builder.ts`, `data/currency-rates.ts`, `index.ts`)** :
  - `item-parser.ts` : support `Stack Size: X/Y` (et `X` seul), mapping `misc map items` / `vault keys` et détection des Omens et clés/fragments Ritual (`An Audience with the King`, `Head of the King`, `Call of the Shadows`).
  - `query-builder.ts` : inclusion de `map.bosskey` et `map.breachstone` (en plus de `currency*` et `map.fragment`) dans `isDirectCurrencyItem` pour valoriser les clés/fragments Ritual avec `0` requête Trade2.
  - `currency-rates.ts` : extension de `buildCurrencyAliasMap` à toutes les catégories d'échange de `trade2-data-static.json` (`Ritual`, `Fragments`, `Essences`, `Runes`, `Delirium`, `Breach`, `Abyss`, etc.), fallback slugifié dans `normalizeCurrencyId` (`"Omen of Whittling"` → `"omen-of-whittling"`) et chargement enrichi de `CurrencyRatesLoader` sur `DEFAULT_POE_NINJA_EXCHANGE_TYPES` (`Currency`, `Ritual`, `Fragments`, `Essences`, `Runes`, `Delirium`, `Breach`, `Abyss`) avec mise à niveau automatique des caches pré-Jalon 9.
- **Détection & OCR ciblé côté Rust (`apps/overlay/src-tauri/src/ritual.rs`, `lib.rs`, `apps/overlay/src/adapters/tauri-win32.ts`)** :
  - Réutilisation directe de `well_of_souls::{capture_screen_rect_bgra, ocr_bgra_bitmap, compute_hud_viewport}` et `win32::flush_dwm_twice`, plus factorisation de `capture_with_overlay_hidden` dans `lib.rs`.
  - Pré-capture bitmap rapide sur `Alt+E` (`PendingRitualCapture`) si le curseur est dans la zone Ritual (`x: 0.04..0.60`, `y: 0.12..0.86`, excluant inventaire et barre de skills) hors Well of Souls, puis commande asynchrone `scan_ritual_tribute(cursor_x, cursor_y, force_scan)` confirmant l'écran Ritual (`RITUAL` / `FAVOUR` / `DEFER` / `REROLL` / `TRIBUTE` / `OFFER`) et extrayant `tributeCost` (filtré `10..=100_000`, tolérant `O→0`, `I/l→1`, virgules/espaces milliers), `deferCost` et `availableTribute`.
- **Intégration UI compacte & réglages (`apps/overlay/src/components/RitualFavourBanner.tsx`, `Icons.tsx`, `SettingsDrawer.tsx`, `user-settings.ts`, `item-history.ts`, `App.tsx`, `styles.css`)** :
  - Exécution parallèle `parseRitualTributeFromClipboard` + `scanRitualTribute` lors de `Alt+E` (hors Well of Souls) et intégration dans l'historique `< 1/5 >`.
  - Composant `RitualFavourBanner` (style PoE2 obsidienne/or, SVG monochromes uniquement) affiché sous `EstimateBanner` : coût Tribute cliquable pour édition instantanée, mini champ `"Tribute : [___]"` si l'OCR n'a pas lu le chiffre, détail de pile (`5 × 9 ex = 45 ex`), ratio `X.X ex / 1k`, badge verdict coloré, coût Defer estimé et solde disponible.
  - Ajout du réglage `ritualPatientDevotion` (`"Patient Devotion (-50% coût Defer Ritual)"`, défaut `false`) dans `user-settings.ts` et `SettingsDrawer.tsx`.

### Vérifications Jalon 9
- `packages/core/test/ritual.test.ts` (`7` tests), `apps/overlay/test/user-settings.test.ts` (`5` tests) et `ritual::tests` (`4` tests Rust).
- `npm run build:core` : OK.
- `npm run typecheck` (`tsc -b && tsc -p packages/core/tsconfig.pure.json && tsc -p apps/overlay/tsconfig.json`) : OK.
- `npm test` (`vitest run`) : `159/159` tests passés (`22/22` fichiers).
- `npm run build:overlay` (`vite build`) : OK.
- `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` : `29/29` tests Rust passés, 0 warning.

---

### Passe UI/UX — Allègement carte principale & quota Trade2 dynamique (`apps/overlay/src/` & `affix-summary.ts`) (Terminée)
- **Quota Trade2 dynamique & lisible (`apps/overlay/src/utils/rate-limit-display.ts`, `services/pricecheck-service.ts`, `components/FooterBar.tsx`, `styles.css`, `apps/overlay/test/rate-limit-display.test.ts`)** :
  - Décroissance locale côté frontend basée sur `lastHttpAtMs` / `capturedAtMs` et la durée de chaque fenêtre (`4s`, `10s`, `12s`, `60s`, `300s`, `21600s`) afin que les paliers courts retombent à `0` à expiration sans appel HTTP supplémentaire.
  - Simplification de la jauge pied de page : `< 50 %` → pastille/barre verte discrète + `"API"`, `50–79 %` → barre ambre + `"XX%"`, `>= 80 %` ou cooldown actif → barre rouge + `"Pause Xs"` ou `"hits/maxHits"`.
  - Infobulle réécrite en français clair (sans préfixe technique `ip`, durées `4s` / `10s` / `12s` / `1 min` / `5 min` / `6 h`, ligne de résumé `"API Trade2 disponible (X/Y recherches restantes sur 10s)"` ou `"Quota presque atteint — attendre X s"`, lignes `"Recherches"` et `"Détails"`).
  - Déplacement du bouton rafraîchissement (`↻`) à gauche du pied de page juste à côté de `"1 div = XXX ex"`.
- **Affix Balance contextuel (`packages/core/src/scoring/affix-summary.ts`, `apps/overlay/src/services/user-settings.ts`, `SettingsDrawer.tsx`, `HeaderBar.tsx`, `ItemFilterCard.tsx`, `App.tsx`)** :
  - Exclusion stricte des items `Corrupted`, `Double Corrupted` et `Mirrored` dans `computeAffixBalance` (`null`).
  - Remplacement par défaut de la barre pleine largeur dans `ItemFilterCard` par une micro-pastille `XP/YS` dans le sous-titre de `HeaderBar` avec détail complet en infobulle, et ajout du toggle `"Afficher la barre Préfixes/Suffixes détaillée"` dans `⚙ Réglages` (désactivé par défaut ; barre complète affichée si activé ou lorsqu'un panneau Well of Souls est actif).
- **Compacité en-tête, grille de filtres & badges Fractured (`HeaderBar.tsx`, `ItemFilterCard.tsx`, `filter-state.ts`, `styles.css`)** :
  - Compactage des badges d'état (`Corrupted`, `Fractured`, `Desecrated`) et troncature fluide du sous-titre pour tenir sur la 2e ligne.
  - Libellé court `"Non-Unique"` (infobulle `"Filtre de rareté"`), masquage des bornes numériques sur filtres décochés et compacité accrue des puces de la grille de métadonnées pour éviter le débordement orphelin sur une 3e ligne.
  - Affichage du tier sur les badges `Fractured` (`Frac P4`, `Frac S8`, etc.) sur le même modèle que `Des S8`.
- **Vérifications** : `npm run build:core` OK, `npm run typecheck` OK, `npm test` `162/162` (`23/23` fichiers), `npm run build:overlay` OK.

---

### Passe UI/UX 2 — Lisibilité MARCHÉ & Aperçu comparatif côte à côte (`apps/overlay/src/` & `src-tauri/`) (Terminée)
- **Lisibilité des paliers `MARCHÉ` (`apps/overlay/src/utils/filter-state.ts`, `components/MarketListings.tsx`, `styles.css`)** :
  - Micro-barre de volume discrète en arrière-plan proportionnelle à `count / totalAffiché`, filet vertical doré (`2 px`) sur le palier correspondant à l'estimation médiane (`findMedianGroupKey`), et tri des entrées de chaque palier du plus récent au plus ancien.
  - Détection locale des anomalies (0 requête en plus) : indicateur ambre + infobulle sur les paliers `>= 2` offres provenant d'un unique compte vendeur (`isSingleSellerCluster`), et atténuation d'opacité + infobulle sur les offres isolées `< 40 %` de l'estimation âgées de `>= 2 h` (`isUnderpricedAnomaly`).
  - Pastilles de fraîcheur harmonisées (`< 30m` vert, `30m–6h` or, `6h–24h` ambre sourd, `> 24h` gris atténué) et bouton copie directe `~b/o X divine/exalted/chaos` (`boNote`) avec feedback `✓` et infobulle distinguant le tag de prix coffre du whisper.
- **Aperçu comparatif côte à côte sur `👁` (`apps/overlay/src-tauri/src/win32.rs`, `lib.rs`, `src/adapters/tauri-win32.ts`, `utils/item-comparison.ts`, `components/ListingInspector.tsx`, `App.tsx`, `styles.css`)** :
  - Expansion horizontale transparente côté Rust (`set_inspector_layout` + `compute_inspector_open_layout` / `compute_inspector_close_x`) plaçant le popover à droite ou à gauche selon l'espace écran (et évitant le panneau Well of Souls) sans recouvrir la carte principale ni augmenter sa hauteur ; persistance au survol avec pont de `8 px` + épinglage au clic.
  - Barre de comparaison rapide (`computeListingComparison`) en haut de l'aperçu : écarts `pDPS` / `eDPS` / `DPS` / `APS` sur armes ou `Vie` / `Ele Res` / `Armour` / `Évasion` / `ES` sur équipements/bijoux (stats pertinentes `> 0` uniquement) + écarts d'état (`Corrupted` vs `Non-Corrupted`, slots ouverts via `extendedMods`, `iLvl`).
  - Navigation multi-offres `< 1/N >` par flèches et molette sur le popover, avec âge exact (`formatAgeExact`) et nom du compte vendeur.
- **Vérifications** : `apps/overlay/test/filter-state.test.ts` (`5` tests), `item-comparison.test.ts` (`2` tests), `win32::tests::side_by_side_inspector_picks_side_by_available_space_and_restores_x` ; `npm run build:core` OK, `npm run typecheck` OK, `npm test` `165/165` (`24/24` fichiers), `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `30/30` OK.

---

### Refactor inspecteur — Fenêtre Tauri secondaire pré-créée (`inspector`) (Terminé)
- **Fenêtre secondaire pré-créée & placement Win32 (`apps/overlay/src-tauri/tauri.conf.json`, `capabilities/default.json`, `src/win32.rs`, `src/lib.rs`)** :
  - Déclaration d'une seconde fenêtre WebView cachée au démarrage (`label: "inspector"`, `url: "index.html?window=inspector"`, `decorations: false`, `transparent: true`, `alwaysOnTop: true`, `skipTaskbar: true`, `resizable: false`, `shadow: false`, `visible: false`, `focus: false`), avec `DWMWA_TRANSITIONS_FORCEDISABLED` appliqué dès le `.setup()` comme sur `main`.
  - Suppression complète de l'élargissement de `main` (`set_inspector_layout`, `reset_inspector_layout_internal`, `get_inspector_preferred_side`, `InspectorWindowLayout`) : `main` garde une géométrie fixe en toutes circonstances (éliminant la désynchronisation DWM / repaint GPU WebView2 à l'ouverture gauche).
  - Nouvelles commandes `show_inspector_window(height_logical, anchor_y_offset_logical, width_logical?)` et `hide_inspector_window()` : lecture du rectangle courant de `main` et du `work_area` via `MonitorFromWindow`, calcul pur (`compute_inspector_window_rect`) plaçant `inspector` à droite (`main.right + gap + w <= work_area.right`) ou à gauche (`main.left - gap - w`) avec clamping vertical (`work_area ± 8 px`), application taille + position en un unique `SetWindowPos(..., SWP_NOZORDER | SWP_NOACTIVATE)` suivie de `ShowWindow(SW_SHOWNA)`.
  - Cycle de vie & garde-fou focus : masquage automatique de `inspector` lors du masquage, fermeture, déplacement (`WindowEvent::Moved`) de `main` ou d'un nouveau `Alt+E` ; lors de `Focused(false)`, vérification après `35 ms` du HWND au premier plan (`get_foreground_hwnd_raw`) et du focus sur `main` et `inspector` pour éviter la fermeture de l'overlay lors d'un clic dans `inspector`.
- **Point d'entrée dédié & coordination multi-fenêtres (`apps/overlay/src/main.tsx`, `InspectorWindowApp.tsx`, `components/ListingInspector.tsx`, `components/MarketListings.tsx`, `adapters/tauri-win32.ts`, `App.tsx`, `styles.css`)** :
  - Routage dans `main.tsx` (`?window=inspector` -> `<InspectorWindowApp />`), écoute de `inspector:update`, mesure réelle du panneau via `requestAnimationFrame` avant `showInspectorWindow` (zéro flash), navigation `< 1/N >` + molette, copie `~b/o` (`✓`), fermeture `✕` / `Escape` (`inspector:closed`).
  - Suppression de `<ListingInspector>` et des classes d'expansion horizontale dans `App.tsx` / `styles.css` ; pont de survol de `200 ms` piloté par `inspector:hover` (`{ hovering: true | false }`) et épinglage au clic.
- **Vérifications** : test Rust `win32::tests::compute_inspector_window_rect_places_right_or_left_and_clamps_vertically` ; `npm run typecheck` OK, `npm test` `165/165` (`24/24` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `30/30` OK.

### Correctif hauteur naturelle & alignement vertical de l'inspecteur (`inspector`) (Terminé)
- **Mesure hors-contrainte côté React/CSS (`apps/overlay/src/InspectorWindowApp.tsx`, `components/ListingInspector.tsx`, `styles.css`)** :
  - Structuration de la carte en flex vertical (`height: 100%; max-height: 100vh`) avec `.inspector-header`, `.inspector-diff-bar`, `.inspector-cartouche` et `.inspector-meta-footer` fixes (`flex-shrink: 0`), et uniquement `.inspector-body` scrollable (`flex: 1 1 auto; min-height: 0; overflow-y: auto`) contenant `.inspector-body-content`.
  - Remplacement de `panel.scrollHeight` / plafond `760 px` par `measureInspectorNaturalHeight` (somme des sections fixes + hauteur non contrainte de `.inspector-body-content` + paddings/bordures), recalculé à chaque changement de `payload` ou d'index (`< 1/N >` / molette).
- **Placement vertical intelligent côté Rust (`apps/overlay/src-tauri/src/win32.rs`, `lib.rs`)** :
  - `compute_inspector_bounds` aligne par défaut le haut de `inspector` sur `main.top`, plafonne `final_height` à `natural_height_px.clamp(140, (work_area.height - 16).max(160))`, abaisse `y` juste assez sur les items très courts pour couvrir `eye_y + 24 px`, puis clamp dans `work_area` (`± 8 px`) sans plafond artificiel à `820 px` dans `show_inspector_window`.
- **Vérifications** : test Rust `win32::tests::compute_inspector_bounds_handles_normal_tall_short_and_giant_items` (4 cas) ; `npm run typecheck` OK, `npm test` `165/165` (`24/24` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `30/30` OK.

---

### Refonte miroir de l'inspecteur & diff affixe par affixe (`packages/core/` & `apps/overlay/src/`) (Terminé)
- **Moteur pur de comparaison d'affixes (`packages/core/src/scoring/listing-compare.ts`, `trade/trade-client.ts`, `index.ts`)** :
  - Préservation de `desecrated` et `runeSockets` dans `TradeListingItemDetails` en complément des tableaux typés (`implicitMods`, `enchantMods`, `fracturedMods`, `explicitMods`, `desecratedMods`, `craftedMods`, `runeMods`) et des tiers `extendedMods` issus de `/fetch`.
  - Implémentation de `compareListingMods(referenceItem, listing, statMatcher, metaWeights?)` : appariement par `statId`/`baseStatId` canonique dans des catégories compatibles (`explicit`/`fractured`/`desecrated`/`crafted` ensemble, `rune`, `implicit`, `enchant` séparés), extraction numérique y compris moyenne `(min+max)/2` sur plages `Adds X to Y`, gestion des stats `reduced` bénéfiques/coûts, pilules `delta` (`+15%`, `-2%`, `+0.5`, `=`), détection `highValue` (`metaScore >= 2.5`) sur les `extraMods`, tri `matchedMods` dans l'ordre exact de `referenceItem` et extraction de `missingKeyMods` (2 max).
- **Refonte miroir de `ListingInspector.tsx` (`apps/overlay/src/components/ListingInspector.tsx`, `utils/item-comparison.ts`, `services/pricecheck-service.ts`, `adapters/tauri-win32.ts`, `App.tsx`, `InspectorWindowApp.tsx`, `styles.css`)** :
  - Suppression de l'infobulle PoE2 centrée au profit de la structure exacte de `main` : en-tête miroir (`Nom` + `Base · iLvl X (+Y)` + badges compacts `Non-Corrupted`/`Corrupted`, `Fractured`, `Desecrated`, `Q+20%` + `✕`), bloc Prix (`displayPrice` · `ex` + `~b/o`) & Navigation (`< 1/N >`), grille de stats compacte (`pDPS`, `eDPS`, `DPS`, `APS`, `Crit`, `Runes` ou `Vie`, `Ele Res`, `Armour`, `Évasion`, `ES`, `Spirit` avec `(+/-)` colorés), puis liste d'affixes alignée à gauche avec badges (`Imp`, `Frac`, `P#`/`S#`, `Des`, `Rune`), pilules d'écart à droite, séparateur `"Autres mods du concurrent"`, ligne `Manque : ...` et pied de carte `Âge` / `Vendeur`.
  - Pré-calcul des comparaisons `compareListingMods` dans `App.tsx` via `pricecheckService.getStatMatcher()` avant émission `inspector:update` (zéro transfert du catalogue de stats vers la fenêtre `inspector`), avec recalcul instantané de hauteur naturelle à chaque changement `< 1/N >`.
- **Vérifications** : `packages/core/test/listing-compare.test.ts` (`3` tests) ; `npm run build:core` OK, `npm run typecheck` OK, `npm test` `168/168` (`25/25` fichiers) OK, `npm run build:overlay` OK.

### Ajustements visuels & alignement horizontal des affixes (Terminé)
- **Alignement horizontal des deux listes d'affixes (`apps/overlay/src/App.tsx`, `InspectorWindowApp.tsx`, `adapters/tauri-win32.ts`, `src-tauri/src/win32.rs`, `lib.rs`)** :
  - Mesure de `mainModsTopLogical` (`.mods-list`) transmise dans `inspector:update` et calcul de `desiredOffsetYLogical = mainModsTopLogical - inspectorModsTopLogical` après remise à zéro de `.inspector-body.scrollTop` avant appel `show_inspector_window`.
  - `compute_inspector_bounds` démarre désormais à `y = main_rect.top + desired_offset_y_px` tout en conservant le garde-fou bouton `👁` et le clamping écran (`work_area ± 8 px`).
- **Typage réel, sobriété & compacité (`packages/core/src/scoring/listing-compare.ts`, `apps/overlay/src/components/ListingInspector.tsx`, `ItemFilterCard.tsx`, `styles.css`)** :
  - Conservation stricte de la source (`Imp`, `Frac`, `Des`, `Rune`, `Ench` + `P#`/`S#` si `extended.mods` disponible) ; suppression du badge texte `"Mod"` sur les explicites non tiérés au profit d'une micro-puce `4 px` (`.mod-bullet-dot`).
  - Suppression des barres jaunes et des étoiles `★` sur `extraMods`, relèvement du seuil `highValue` (`>= 4.0` ou mods majeurs `+Level of Skills` / `Spirit` / `Movement Speed`), allégement des écarts à droite (`mod-diff-pill` sans bordure, simple `=` gris), masquage du badge `Non-Corrupted` lorsque les deux objets sont non-corrompus, et masquage des diffs `(0)` / compacité de la grille de stats.
  - Ajout de `formatShortMissingModLabel` sur `missingKeyMods` (max `3` labels courts de `2-3` mots sans plages `(min-max)`).
  - Masquage du champ `max` vide (`.bound-input-max-empty`) sur les puces actives de `ItemFilterCard.tsx` tant qu'il n'est ni renseigné ni survolé/focalisé.
- **Vérifications** : `packages/core/test/listing-compare.test.ts` (`4` tests), `win32::tests::compute_inspector_bounds_handles_normal_tall_short_and_giant_items` ; `npm run build:core` OK, `npm run typecheck` OK, `npm test` `169/169` (`25/25` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `30/30` OK.

---

### Détection passive de session Trade2 (`POESESSID`) & fallback invité (Terminée)
- **Nettoyage `POESESSID` & vérification Rust** (`packages/core/src/trade/trade-client.ts`, `packages/core/src/index.ts`, `apps/overlay/src/services/user-settings.ts`, `SettingsDrawer.tsx`, `apps/overlay/src-tauri/src/http.rs`) :
  - Ajout du helper pur `sanitizePoeSessId(raw?: string): string | undefined` (trim espaces/guillemets, retrait `Cookie:` et préfixes `POESESSID=` répétés, découpe au premier `;`) appliqué dans `sanitizeUserSettings`, à la sauvegarde dans `SettingsDrawer` et dans `TradeClient` avant construction de l'en-tête `Cookie: POESESSID=<id>`.
  - Vérification de `apps/overlay/src-tauri/src/http.rs` et `apps/overlay/src-tauri/Cargo.toml` (`reqwest` sans feature `cookies`) : l'en-tête `cookie: POESESSID=<id>` est transmis tel quel vers `https://www.pathofexile.com/api/trade2/...` sans écrasement (+ test unitaire `build_header_map_preserves_lowercase_poesessid_cookie_for_trade2`).
- **Détection passive & résilience HTTP 400** (`packages/core/src/net/rate-limiter.ts`, `packages/core/src/trade/trade-client.ts`, `packages/core/src/trade/search-ladder.ts`) :
  - Helpers purs `hasAccountRateLimitRule`, `hasIpOnlyRateLimitRule`, `detectRateLimitAuthSignal` et suivi `lastObservedRules` par policy dans `RateLimitGuard` (`tsconfig.pure.json` conservé intact, `0` requête supplémentaire).
  - Exposition de `TradeAuthStatus` (`'none' | 'configured' | 'connected' | 'expired'`) via `TradeClient.getAuthStatus()`, `markAuthExpired()` et `TradeRateLimitStatus.authStatus` : `'connected'` si `X-Rate-Limit-Rules` contient `account` (insensible à la casse) ou si `X-Rate-Limit-Account` est présent ; `'expired'` si HTTP 200 renvoie uniquement `ip` (sans `account`) ou si `/search` renvoie HTTP 400 (`log in`, `logged in`, `complex`, `too many`).
  - Sur HTTP 400 complexe/connexion avec `poeSessId` configuré (`isAuthOrComplexity400Error`), `runSearchLadder` marque immédiatement `authStatus = 'expired'` et relance le fallback invité (`allowWeight2: false` puis retrait du filtre le moins bien scoré si nécessaire), même lorsque `allowPass2: false`.
- **Micro-indicateur pied de page & badge Réglages** (`apps/overlay/src/components/FooterBar.tsx`, `SettingsDrawer.tsx`, `Icons.tsx`, `utils/rate-limit-display.ts`, `services/pricecheck-service.ts`, `App.tsx`, `styles.css`) :
  - Dans `FooterBar` (même ligne que `API`, `0 px` de hauteur verticale ajoutée) : `none` n'ajoute rien (infobulle `API` complétée par `"Mode invité"`) ; `configured` affiche une icône cadenas neutre (`LockIcon` 11 px) ; `connected` affiche un cadenas vert discret ; `expired` affiche une pillule ambre cliquable `"Session expirée"` (`LockOffIcon` 11 px) ouvrant `SettingsDrawer` avec `"Options avancées"` dépliée et le focus sur `POESESSID`.
  - Dans `SettingsDrawer`, badge discret inline à côté du label `"Session Trade2 (POESESSID — optionnel)"` (`Connectée` / `Expirée` / `En attente` / `Mode invité`), basculant immédiatement vers `'configured'` (`En attente`) dès qu'un nouveau `POESESSID` est saisi/collé.
- **Tests & vérifications** : `packages/core/test/auth-session.test.ts` (`6` tests), ajouts dans `apps/overlay/test/user-settings.test.ts` (`6` tests) et `rate-limit-display.test.ts` (`4` tests) ; `npm run build:core` OK, `npm run typecheck` OK, `npm test` `180/180` (`26/26` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `31/31` OK.

---

### Optimisation latence perçue, annulation `AbortSignal` & économie Trade2 (`packages/core/` & `apps/overlay/src/`) (Terminée)
- **Annulation propre & transport pur (`packages/core/src/net/http-transport.ts`, `adapters/node-http.ts`, `net/rate-limiter.ts`, `apps/overlay/src/adapters/tauri-http.ts`)** :
  - Ajout d'une interface pure `HttpAbortSignal` compatible DOM/Node sans lib DOM (`tsconfig.pure.json` intact), `HttpAbortedError`, `isAbortError` et `throwIfAborted`.
  - `RateLimitGuard.acquire(policy, signal?)` et `wrapTransport` annulent immédiatement une attente/file d'attente obsolète sans réserver de slot ni bloquer `state.queue` ; `NodeHttpTransport` et `TauriHttpTransport` propagent `signal` (`Promise.race` côté WebView pour débloquer instantanément le pipeline JS).
- **Pipeline progressif en 3 étapes & estimation Unique provisoire (`packages/core/src/trade/trade-client.ts`, `search-ladder.ts`, `apps/overlay/src/services/pricecheck-service.ts`, `components/EstimateBanner.tsx`, `App.tsx`)** :
  - Callback `onSearchReady` déclenché dès la réponse de `/api/trade2/search` avant `/fetch` (et repli immédiat sans `/fetch` si `totalHits === 0` sans Passe 2).
  - Découpage côté overlay sans jamais figer/griser l'ancien item (`outcome-updating` retiré) : Étape 1 (`onParsed`, `< 15 ms`) affiche aussitôt le nouvel objet complet (`HeaderBar`, `P/S`, `ItemFilterCard`, Recombinateur) avec spinner discret dans `EstimateBanner` (`Recherche Trade2…`, ou `~X ex · poe.ninja — vérification Trade2…` pour un Unique déjà présent en cache local `rates.ratesInExalted`) ; Étape 2 (`onSearchReady`) affiche `totalHits` et rend `Trade ↗` immédiatement cliquable (`Chargement des prix…`) ; Étape 3 affiche l'estimation finale et `MARCHÉ` sans bloquer sur les scans OCR silencieux en arrière-plan.
  - Tout nouvel `Alt+E`, changement de tolérance/filtre ou navigation historique annule immédiatement la requête en cours via `AbortController`.
- **Réduction d'appels Trade2 & parallélisation (`packages/core/src/trade/trade-client.ts`, `data/trade-data.ts`, `apps/overlay/src/components/MarketListings.tsx`)** :
  - Fetch automatique limité par défaut à **1 seul lot de 10 offres** dans tous les modes (`securable`, `online`, `any`, opt-in conservé via `autoFetchSecondBatch: true`), exposition de `remainingResultIds`, méthode `TradeClient.fetchMore` / `OverlayPricecheckService.loadMoreListings` et bouton discret `"Charger +10 offres"` dans `MARCHÉ`.
  - TTL du cache LRU de recherche porté de `90 s` à `300 s` (`5 min`, infobulle `EstimateBanner` mise à jour).
  - `TradeDataLoader.loadAll()` parallélisé via `Promise.all` (`leagues`, `stats`, `items`, `static`).
- **Correctifs UI (`apps/overlay/src/components/RitualFavourBanner.tsx`, `utils/filter-state.ts`, `App.tsx`)** :
  - Scan OCR Ritual silencieux en arrière-plan : `RitualFavourBanner` n'est jamais affiché pendant l'analyse ni sur un ancien item en cours de remplacement (`detected === true` requis).
  - Badge discret `"Skill"` (style `implicit`) pour les lignes `"Grants Skill: ..."` (`mod.section === 'skill'` ou regex) au lieu de `"Mod"`.
- **Vérifications** : `packages/core/test/search-ladder.test.ts` (`14` tests : `onSearchReady`, `0` hits sans `/fetch`, `AbortSignal`, 1 seul lot `/fetch` + `fetchMore`, TTL `300 s`), `packages/core/test/trade-data.test.ts` (`3` tests : `loadAll()` parallèle) et `apps/overlay/test/filter-state.test.ts` (`6` tests : badge `"Skill"`) ; `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `172/172` (`25/25` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `30/30` OK.

---

### Vérification des mises à jour avec ETag, migration dépôt & bandeau UI (`apps/overlay/` & `src-tauri/`) (Terminée)
- **Requêtes conditionnelles `ETag`, `downloadUrl` & migration dépôt** (`apps/overlay/src/services/update-checker.ts`, `user-settings.ts`, `pricecheck-service.ts`) :
  - Support `If-None-Match` / HTTP `304 Not Modified` : sauvegarde `etag` dans `github-latest-release.json`, conserve la dernière release connue et met à jour `checkedAt` sans consommer le quota GitHub.
  - Options `forceRefresh?: boolean`, `bypassTtl?: boolean` et `ttlMs?: number` : TTL silencieux ramené de `24 h` à `4 h` ; check conditionnel systématique au démarrage (`bypassTtl: true`), check sur réveil `poe2-lifecycle` (`running: true`) dès `>= 10 min` (`GITHUB_RELEASE_RESUME_MIN_AGE_MS`), et `forceRefresh: true` sur `↻ Sync` et le bouton `Vérifier` des réglages.
  - Extraction de l'URL directe d'installeur Windows (`downloadUrl` : asset `-setup.exe` prioritaire, puis `.exe`) en plus de `releaseUrl` (`html_url`).
  - Migration automatique de l'ancien dépôt `kariamoss/poe2-overlay-pricing` vers `kariamoss/poe2-pricecheck` (`migrateLegacyRepoUrl`, `extractGithubOwnerRepo`), invalidation du cache `github-latest-release.json` si `repo` diffère, et persistance de `dismissedUpdateVersion` dans `user-settings`.
- **Bandeau de notification, Réglages & Tray Rust** (`apps/overlay/src/components/UpdateBanner.tsx`, `SettingsDrawer.tsx`, `FooterBar.tsx`, `App.tsx`, `styles.css`, `adapters/tauri-win32.ts`, `apps/overlay/src-tauri/src/lib.rs`) :
  - Nouveau composant compact `UpdateBanner` (1 ligne, style PoE2 or/obsidienne, sans emoji) affiché sous la barre de titre lorsqu'une version plus récente n'a pas été masquée (`Télécharger` → `downloadUrl ?? releaseUrl`, lien `Notes` si différent, `✕` masquant le bandeau tout en conservant la pastille `↑ vX.Y.Z` dans `FooterBar`).
  - Ligne de version dans `SettingsDrawer` enrichie avec le bouton `Vérifier` (`forceRefresh: true`) et retour visuel immédiat (`À jour` / `vX.Y.Z disponible` / `Vérification impossible`).
  - Commande Rust `set_tray_update_available(version, url)` mettant dynamiquement à jour le menu clic-droit du tray (`"Mise à jour vX.Y.Z disponible…"`, événement `tray-open-update`).
  - Nettoyage de deux lignes mortes `const authStatus` dans les cleanups `useEffect` de `App.tsx` et alignement du fallback `getOverlayVersion()` sur `1.4.0`.
- **Tests & vérifications** : `apps/overlay/test/onboarding-and-updates.test.ts` (`6` tests : TTL `4 h`, `If-None-Match` + HTTP `304`, `bypassTtl`/`forceRefresh`, migration legacy + invalidation cache + `downloadUrl` + `dismissedUpdateVersion`) ; `npm run typecheck` OK, `npm test` `182/182` (`26/26` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `31/31` OK.

---

### Protection stricte des filtres manuels & calibration des objets spéciaux (`packages/core/`, `apps/overlay/`, `apps/cli/`) (Terminée)
- **Protection stricte de la sélection manuelle (`packages/core/src/trade/search-ladder.ts`, `apps/overlay/src/services/pricecheck-service.ts`, `App.tsx`, `utils/filter-state.ts`, `components/ItemFilterCard.tsx`, `MarketListings.tsx`, `styles.css`)** :
  - Diagnostic du bug sur *Hypnotic Star* : `explicit.stat_1604736568` (`Recover #% of maximum Mana on Kill (Jewel)`) était bien résolu par `StatMatcher`, mais `handleRerunSearch` relançait `runSearchLadder` avec `allowPass2: true`, laissant la Passe 2 supprimer le mod le moins bien scoré puis `buildInitialFilterRows(..., result.ladder.appliedFilters, ...)` écraser les cases cochées.
  - Ajout de `manualFilters?: boolean` dans `SearchLadderOptions` et `InteractiveSearchParams` : en recherche manuelle (`handleRerunSearch` / clic `Rechercher`), désactive totalement la relaxation Passe 2 et la suppression de mods sur fallback complexité HTTP 400 (`ladderStep: 1`, filtres stricts).
  - `handleRerunSearch` conserve désormais strictement `effectiveRows` (aucune réinitialisation par `onParsed`, `onSearchReady` ou réponse finale) ; si `totalHits === 0`, `MarketListings` affiche `"Aucune offre avec ces filtres — essayez -10% ou retirez un affixe."`.
  - Les mods non mappés (`!statId`, même lorsqu'ils sont scorés dans `ranking.rankedMods`) sont désactivés (`selectable: false`, classe `.mod-row-unmapped`, `aria-disabled`) avec l'infobulle explicite `"Stat non reconnue par Trade2"`.
- **Priors `slotTagWeights`, `statOverrides` & anti-synergie hybride (`packages/core/src/scoring/default-meta-weights.ts`, `mod-ranking.ts`, `synergy.ts`)** :
  - `jewel` : ajout des priors `Defences` (`1.5`), `Caster` (`1.5`), `Elemental` (`1.5`), `Physical` (`1.5`), `Aura` (`1.5`), `Spirit` (`1.5`) ; overrides positifs vérifiés sur `/api/trade2/data/stats` pour `Recover #% of maximum Mana/Life on Kill` (`stat_1604736568`, `stat_1030153674`, `stat_2023107756`: `+2.0`, exemptés du malus générique `Mana: -1`), `% ES` (`stat_2482852589`), `% Evasion` (`stat_2106365538`), `% Armour` (`stat_2866361420`), `% Block` (`stat_4147897060`), `% AoE` (`stat_280731498`), `% Skill Effect Duration` (`stat_3377888098`) (`+1.5`) et `Time-Lost` (`stat_1060572482`: `+2.5`, plus fallback `+1.5` sur `Notable/Small Passive Skills in Radius also grant`). Protection des hybrides `Damage+Defences` / `Attack+Defences` / `Defences+Elemental` sur joyaux dans `synergy.ts` et `meta-calibrator.ts`.
  - `flask`, `flask.life`, `flask.mana` : remplacement de `GENERIC_ARMOUR_WEIGHTS` par des profils flasques PoE2 (`Flask: 3`, `Charges: 3`, `Recovery: 3`, `Speed: 2`, `+Life: 2` sur `flask.life`, `+Mana: 2` sur `flask.mana`) et overrides vérifiés (`Instant Recovery`, `#% of Recovery applied Instantly`, `Amount Recovered`, `Charges gained`, `Gains # Charges per Second`, `reduced Flask Charges used`, `increased Charges per use`, `Recovery rate`).
  - `weapon.warstaff` : bascule vers le profil attaque/mêlée (`Damage: 3`, `Critical: 3`, `Attack: 2`, `Physical: 2`, `Elemental: 2`, `Speed: 2`, `Life: 1`, `Mana: -1`, `Defences: -1`, `Minion: -2`) et ajout dans `ATTACK_WEAPON_CATEGORIES` / `ATTACK_WEAPON_OR_QUIVER_CATEGORIES`.
- **Pré-sélection auto & `query-builder` pour objets spéciaux (`packages/core/src/scoring/mod-ranking.ts`, `trade/query-builder.ts`)** :
  - `jewel` : seuil adapté `minScore = 2.5` et `maxFilters = 3` (inférence de tags via `classifyStatTagFamilies` en mode `Ctrl+C` sans décorateurs) retenant sur *Hypnotic Star* `Global Physical Damage`, `Evasion Rating` et `Recover 2% of maximum Mana on Kill` (en ignorant `ES Stun Threshold`), et `useBaseType = true` par défaut sur bases spéciales (`Time-Lost ...`, `Diamond`, `Timeless Jewel`).
  - Objets Magic à 2 affixes (`flask.life`, `flask.mana`, `flask.charm`, `map.tablet`, `sanctum.relic`) : `useBaseType = true` par défaut, seuil adapté `minScore = 2.0` pour retenir 1–2 affixes explicites ; inclusion des implicites quantitatifs `# Maps in Range` sur `map.tablet` au-dessus du minimum de base ; non double-comptage de l'implicite de déclenchement sur `flask.charm`.
- **Calibrateur `meta-sync` (`packages/core/src/scoring/meta-calibrator.ts`, `apps/cli/src/meta-sync.ts`, `meta-weights.json`)** :
  - Ajout de `weapon.warstaff`, `armour.focus`, `flask.life` et `flask.mana` à `DEFAULT_META_SYNC_SLOTS` (les flasques en `rarity: 'nonunique'` et exemptées d'`ilvl >= 78`).
  - Exclusion de la section `implicit` lors de la calibration de `flask.charm` et `map.tablet` pour empêcher les implicites liés à la base (ex. `Used when you become Frozen`) de polluer `statOverrides`, et ajout des familles `Flask`/`Charges`/`Recovery`.
  - Régénération hors ligne de `meta-weights.json` / `meta-report.md` depuis `.cache/meta-sync-snapshot-conquerors-of-wraeclast.json` (`meta:validate OK`, `37` slots, `19` analysés, `125` overrides).
- **Tests & vérifications** : ajout de `packages/core/test/special-items.test.ts` (`7` tests) et test mod non mappé dans `apps/overlay/test/filter-state.test.ts` (`7` tests) ; `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `190/190` (`27/27` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `31/31` OK.

---

### Agrégation multi-snapshots hors ligne, stratification intra-run & workflow bi-hebdomadaire `meta-sync` (`packages/core/`, `apps/cli/`, `.github/workflows/`) (Terminée)
- **Collecte stratifiée intra-run & déduplication globale** (`packages/core/src/scoring/meta-calibrator.ts`, `meta-weights-schema.ts`, `packages/core/src/index.ts`) :
  - Ajout du mode par défaut `stratified` (`MetaCalibrationTier = 'stratified' | 'standard' | 'premium'`, `DEFAULT_HIGH_MIN_DIV = 3`, `DEFAULT_PREMIUM_MIN_DIV = 10`, `DEFAULT_HIGH_MAX_DIV = 50`).
  - `NON_STRATIFIED_HIGH_SLOTS` / `isStratifiedEligibleSlot(slot)` : exempte `sanctum.relic`, `flask.charm`, `map.tablet`, `flask.life`, `flask.mana` et `map.waystone` (tranche High unique `3–50 div`).
  - `buildStratifiedHighSample(...)` : sur les slots équipements/armes/bijoux/joyaux principaux, combine `ceil(sampleSize / 2)` items **Premium** (`10–50 div`) + `floor(sampleSize / 2)` items **Classique** (`3–10 div`) avec **backfill automatique** depuis Classique si Premium manque d'offres, déduplication stricte inter-sous-tranches par `listingId`/`itemId` (fallback `buildListingFingerprint`) et plafond `max 1 item/vendeur` (Premium prioritaire). Chaque item retenu est taggé `metaSubTier` (`MetaTaggedListing`) afin de conserver un décompte exact post-fusion.
  - `mergeMetaSnapshots(snapshots, optionsOrMaxPerSeller)` conserve la rétro-compatibilité numérique tout en acceptant `MergeMetaSnapshotsOptions` (`maxItemsPerSeller = 1`, `maxAgeDays = 14`, `nowMs`, `onWarning`) : rejet explicite multi-ligues, filtrage avec avertissement des snapshots trop anciens, cap vendeur global et `minSupport` adaptatif sur la taille réelle post-déduplication (`160` → `13`, `155` → `12`).
  - Enregistrement et validation v1 dans `sampleSummary` et `MetaCalibrationReport` : `snapshotCount`, `snapshotDates`, `rawTotalItems`, `duplicatesRemoved`, `duplicateRatePct`, `highClassicCount`, `highPremiumCount`, `highBackfilledCount` et compteurs par slot (`highRaw`, `lowRaw`, `duplicatesRemoved`, `highClassicCount`, `highPremiumCount`, `highBackfilledCount`).
- **CLI stratifiée & multi-snapshots** (`apps/cli/src/meta-sync.ts`, `apps/cli/src/index.ts`) :
  - Options rétro-compatibles : `--tier <stratified|standard|premium>` (défaut `stratified`), `--high-min <divines>` (défaut `3`, alias `--high-min-div`), `--premium-min <divines>` (défaut `10`), `--high-max <divines>` (défaut relevé de `25` à `50`, alias `--high-max-div`), `--from-snapshots <file1,file2,...>` (répétable/virgules/espaces), `--merge-latest <N>`, `--max-age-days <n>` (défaut `14`).
  - Tranche Low (`1–5 ex`) collectée une seule fois par slot ; snapshots horodatés UTC `meta-sync-snapshot-<league-slug>-YYYY-MM-DD-HHmm.json` (+ copie `latest` pour reprise de session incomplète `< 12 h`) stockant `tier`, `highMinDiv`, `premiumMinDiv`, `highMaxDiv`, `generatedAt` et `highBreakdown`.
  - `discoverLatestSnapshots` ignore proprement (avec log explicite) les snapshots d'une autre ligue, trop anciens, `*-merged.json` et les doublons entre la copie `latest` et l'original horodaté.
  - Rapport Markdown `meta-report.md` enrichi : nombre de snapshots fusionnés, dates, taux de doublons éliminés, répartition globale et par slot `Classique / Premium` (`[40C+40P]`, backfill éventuel) et taille finale post-déduplication.
- **Workflow GitHub Actions bi-hebdomadaire** (`.github/workflows/meta-sync.yml`) :
  - Cadence lundi & jeudi (`0 4 * * 1`, `0 4 * * 4`), `timeout-minutes: 60`, permissions `contents: write` + `actions: read`.
  - Nouveaux inputs `workflow_dispatch` : `tier` (`stratified`/`standard`/`premium`), `high_max` (`50`), `merge_latest` (`2`), en conservant `league`, `sample_size` (`80`), `slots`.
  - Restauration best-effort de l'artefact `meta-sync-snapshot` du dernier run réussi (`gh run list` / `gh run download`), collecte fraîche stratifiée isolée dans `/tmp/fresh-snapshot/`, fusion glissante `--merge-latest` si `>= 2` snapshots disponibles, validation `npm run meta:validate`, upload séparé `meta-sync-snapshot` (snapshot frais uniquement, `14 j`) + `meta-sync-artifacts`, et publication sur `meta-data` avec commit `chore(meta): sync <league> (<tier>[+merged]) [skip ci]`.
- **Tests & vérifications** : `packages/core/test/meta-calibrator.test.ts` (`10` tests) et `apps/cli/test/meta-sync-ci.test.ts` (`5` tests) ; validation structurelle YAML + `bash -n` sur les 3 blocs shell du workflow OK ; `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `195/195` (`27/27` fichiers) OK.

---

### Correctif CI `meta-sync` : budget rate-limit `330s`, auth honnête & mode invité (Terminée)
- **Budget d'attente rate-limit & hook `onWait`** (`packages/core/src/net/rate-limiter.ts`, `packages/core/src/index.ts`, `apps/cli/src/meta-sync.ts`, `apps/cli/src/index.ts`) :
  - Ajout du hook pur optionnel `onWait?: (info: RateLimitWaitInfo) => void` dans `RateLimitGuard` (déclenché avant `sleepAbortable`, `tsconfig.pure.json` intact).
  - Ajout de `--max-wait-sec <secondes>` dans `meta-sync` : défaut `90s` en local, `330s` en `--ci` (`resolveMetaSyncMaxWaitSec`) afin d'absorber sereinement les fenêtres GGG `50/300s` de `trade-fetch-request-limit` au lieu d'avorter au 4e slot.
  - Tout délai `> 15s` affiche désormais `Pause rate-limit GGG (<policy>) : attente <N>s avant reprise...` (`formatRateLimitWaitLog`), aussi bien avant la requête que dans `RateLimitGuard`.
  - La sauvegarde progressive du snapshot est conservée en cas d'erreur fatale ou de cooldown dépassant réellement `--max-wait-sec`.
- **Affichage honnête du statut `POESESSID`** (`apps/cli/src/meta-sync.ts`) :
  - Bannière initiale (`formatStartupAuthBanner`) : `Mode invité (sans POESESSID)` ou `POESESSID fourni (vérification à la 1re requête...)`.
  - Après la première réponse Trade2 (`formatVerifiedAuthStatusLog`), journalisation unique de l'état réel `authStatus` (`Auth vérifiée : session Account active` vs `Avertissement : POESESSID expiré ou ignoré par GGG (règles Ip uniquement) — poursuite en mode invité`).
- **GitHub Actions en mode invité par défaut** (`.github/workflows/meta-sync.yml`) :
  - Suppression de `POE_SESSID` dans l'environnement du job (plus de rotation de session navigateur ni d'expiration manuelle en CI).
  - `timeout-minutes` relevé de `60` à `75` et passage explicite de `--max-wait-sec 330`.
- **Tests & vérifications** : ajouts dans `apps/cli/test/meta-sync-ci.test.ts` (`6` tests) et `packages/core/test/rate-limiter.test.ts` (`12` tests) ; validation structurelle YAML + `bash -n` OK ; `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `197/197` (`27/27` fichiers) OK.

---

### Durcissement anti-429 & diagnostic en-têtes sur runners CI partagés (`packages/core/`, `apps/cli/`, `.github/workflows/`) (Terminée)
- **Diagnostic HTTP 429 & résumé quota `fetch`** (`packages/core/src/trade/trade-client.ts`, `packages/core/src/index.ts`, `apps/cli/src/meta-sync.ts`) :
  - Ajout de `formatRateLimitDiagnosticHeaders(headers)` (allowlist stricte : `Retry-After`, `X-Rate-Limit-Policy`, `X-Rate-Limit-Rules`, `X-Rate-Limit-Ip`, `X-Rate-Limit-Ip-State`, `X-Rate-Limit-Account-State`, `server`, `cf-ray` — aucun cookie ni `authorization` exposé), intégré aux erreurs `HTTP 429` de `TradeClient.search` et `TradeClient.fetchBatch`.
  - En mode `--ci`, `formatFetchQuotaSummary(rateLimiter)` affiche l'état courant du quota `fetch` (ex. `Quota fetch : 16/50 (300s) · 16/1000 (21600s)`) en fin de chaque slot et avant toute pause `> 15s`.
- **Marge anti-voisin (`headroom`) & plafond de retries 429** (`packages/core/src/net/rate-limiter.ts`, `apps/cli/src/meta-sync.ts`, `apps/cli/src/index.ts`) :
  - `RateLimitGuardOptions.headroomResolver` + `resolveCiRateLimitHeadroom(maxHits)` : en mode `--ci`, réserve `4` requêtes sur les fenêtres `maxHits >= 20` et `2` sur `maxHits >= 3` (clampé à `maxHits - 1` pour ne jamais bloquer), tout en conservant `headroom = 1` par défaut en usage overlay/local.
  - En mode `--ci` : `--delay-ms` par défaut porté de `2500` à `3500 ms` (`resolveMetaSyncDelayMs`), `--max-wait-sec` par défaut porté de `330` à `630s` (`resolveMetaSyncMaxWaitSec`, encaisse une pénalité GGG de `600s`), retry interne `TradeClient` désactivé (`max429RetryWaitMs: 0`) pour un comptage exact, et plafond global `max 2` retries sur HTTP 429 par run (`consumeHttp429RetryBudget`).
- **Workflow GitHub Actions** (`.github/workflows/meta-sync.yml`) :
  - `timeout-minutes` porté à `90`, `--max-wait-sec 630`, et ajout de `.cache/meta-sync-snapshot-*.json` dans l'artefact `meta-sync-artifacts` (`if: always()`) pour inspecter/reprendre tout run interrompu.
- **Tests & vérifications** : `packages/core/test/rate-limiter.test.ts` (`14` tests : headroom adaptatif CI, en-têtes 429 sans fuite de cookie) et `apps/cli/test/meta-sync-ci.test.ts` (`6` tests : `630s`/`3500ms`/`2` retries, quota `fetch`) ; validation structurelle YAML + `bash -n` OK ; `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `199/199` (`27/27` fichiers) OK.

---

### Bascule de la calibration bi-hebdomadaire `meta-sync` en local automatisé Windows (`scripts/`, `.github/workflows/`) (Terminée)
- **Contexte** : les runners GitHub Actions (IP datacenter Azure en mode invité) subissent un plafond caché Cloudflare (~25 `/fetch` par 5 min → `HTTP 429` de `600s`). La cadence automatique passe donc en local sur IP résidentielle Windows tout en conservant `meta-sync.yml` en déclenchement manuel uniquement.
- **Orchestrateur local isolé** (`scripts/meta-publish-local.ts`) :
  - Options : `--force`, `--interval-hours <N>` (défaut `84`), `--sample-size <N>` (`80`), `--tier <stratified|standard|premium>` (`stratified`), `--high-max <N>` (`50`), `--merge-latest <N>` (`2`), `--min-slots <N>` (`15`), `--league <name>`, `--dry-run` (supporte aussi `npm_config_dry_run=true` quand invoqué via `npm run ... -- --dry-run`).
  - Garde-fous silencieux (`< 150 ms` si rien à faire) : verrou `.cache/meta-publish.lock` (anti-chevauchement, nettoyage automatique si PID mort ou `> 4 h`), vérification d'intervalle dans `.cache/meta-publish-state.json` (`84 h`), détection de session active `PathOfExile*.exe` sous Windows (report propre sans consommer le quota de l'overlay).
  - Pipeline complet journalisé dans `.cache/meta-sync-logs/YYYY-MM-DD-HHmm.log` (rotation `10` derniers logs, purge des snapshots `> 30 j`) : collecte fraîche invitée (`POE_SESSID` retiré, `--ci --fresh --max-wait-sec 330`, sorties isolées dans `.cache/meta-out/`), fusion glissante `--merge-latest` si `>= 2` snapshots horodatés de la même ligue, validation `scripts/validate-meta-weights.ts --file ...`, publication dans un `git worktree` temporaire isolé vers `origin/meta-data` (commit `chore(meta): sync <league> (<tier>[+merged], local) [skip ci]`, sans toucher à la branche courante ni aux fichiers locaux) et nettoyage garanti dans `finally`.
- **Tâche planifiée Windows sans droits admin** (`scripts/windows/`, `package.json`) :
  - `run-meta-sync-hidden.vbs` (exécution silencieuse sans flash console), `install-meta-sync-task.ps1` (tâche utilisateur `PoE2Pricecheck-MetaSync`, ouverture de session `+3 min` + répétition toutes les `4 h`, `StartWhenAvailable`, batterie autorisée, limite `2 h`, `IgnoreNew`), `uninstall-meta-sync-task.ps1`, `status-meta-sync-task.ps1`.
  - Commandes npm racine :
    - `npm run meta:publish` : exécution locale immédiate forcée (`--force`).
    - `npm run meta:publish:auto` : exécution respectant verrou, intervalle `84 h` et détection PoE2 (accepte `-- --dry-run`).
    - `npm run meta:schedule:install` / `npm run meta:schedule:status` / `npm run meta:schedule:remove` : gestion de la tâche planifiée Windows.
- **GitHub Actions manuel uniquement** (`.github/workflows/meta-sync.yml`) : suppression du bloc `schedule:` (conservation de `workflow_dispatch:` en secours manuel).
- **Tests & vérifications** : `apps/cli/test/meta-publish-local.test.ts` (`4` tests : intervalle `84 h`, verrous/orphelins, rotation logs `10` & snapshots `30 j`, args collect/merge/commit) ; `npm run meta:publish:auto -- --dry-run` OK ; parse PowerShell OK sur les 3 `.ps1` ; contrôle structurel YAML (sans `schedule:`) + `bash -n` OK ; `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `203/203` (`28/28` fichiers) OK.

---

### Immunité anti-Cloudflare `22/305s`, réutilisation `POESESSID` overlay & reprise intelligente (Terminée)
- **Garde-fou synthétique local sur `/fetch`** (`packages/core/src/net/rate-limiter.ts`, `packages/core/src/index.ts`, `apps/cli/src/meta-sync.ts`, `apps/cli/src/index.ts`) :
  - Ajout de `RateLimitGuard.setSyntheticCap(policy, cap)` / `getSyntheticCap(policy)` (`DEFAULT_GUEST_FETCH_CAP = 22`, `DEFAULT_GUEST_FETCH_PERIOD_SEC = 305`, `tsconfig.pure.json` intact). En cas d'activation dynamique en cours de run, le seau synthétique est automatiquement pré-rempli avec les hits déjà enregistrés dans la fenêtre de `305s`.
  - Activation automatique dans `meta-sync` (option surchargeable `--guest-fetch-cap <N>`, défaut `22`) :
    - dès le démarrage si aucun `POESESSID` n'est fourni,
    - dynamiquement si `authStatus` passe à `'expired'` ou sur `HTTP 429` Cloudflare sans en-tête `X-Rate-Limit-Ip` (`isCloudflareHidden429Error`).
  - Journalisation explicite du profil (`formatFetchProfileLog`) : `Profil fetch : invité anti-Cloudflare (plafond local 22/305s)` vs `Profil fetch : Account vérifié (plafond GGG 50/300s)`.
- **Orchestrateur local intelligent** (`scripts/meta-publish-local.ts`) :
  - Réutilisation opportuniste du `poeSessId` sauvegardé par l'overlay Tauri (`%LOCALAPPDATA%\com.poe2pricecheck.overlay\cache\user-settings.json`, enveloppe `{ data: { poeSessId }, fetchedAt }` nettoyée via `sanitizePoeSessId`, sauf si `POE_SESSID` env est déjà défini ou `--guest-only` passé).
  - Passage de `--max-wait-sec 630` (au lieu de `330`) en filet de sécurité ultime.
  - Reprise intelligente : si un snapshot incomplet de la même ligue datant de `< 12 h` existe dans `.cache/` (`findRecentIncompleteSnapshot`), `meta-sync` est lancé sans `--fresh` pour reprendre au slot suivant ; `--fresh` n'est utilisé que pour une nouvelle session.
  - Taille d'échantillon pragmatique : `60` par défaut en mode invité pur (sans `POESESSID` ni `--sample-size` explicite), `80` dès qu'un `POESESSID` est fourni.
- **Tests & vérifications** : `packages/core/test/rate-limiter.test.ts` (`16` tests : plafond `22/305s` et amorçage dynamique après expiration `POESESSID`), `apps/cli/test/meta-sync-ci.test.ts` (`6` tests : détection 429 Cloudflare, logs profils, `--guest-fetch-cap`), `apps/cli/test/meta-publish-local.test.ts` (`5` tests : lecture `user-settings.json` Tauri, précédence auth, défaut `60`/`80`, reprise `< 12 h`) ; `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `206/206` (`28/28` fichiers) OK, `npm run meta:publish:auto -- --dry-run` OK (détecte le `POESESSID` de l'overlay et la reprise sur snapshot incomplet).

---

## Module "Currency Intelligence" V1 (`packages/core/`, `apps/overlay/`) (Terminée)
- **Catalogue poe.ninja PoE2 Exchange étendu & client CDN GGG pur** (`packages/core/src/data/currency-rates.ts`, `packages/core/src/pricing/currency-exchange-client.ts`) :
  - `DEFAULT_POE_NINJA_EXCHANGE_TYPES` couvre désormais les `15` catégories Exchange PoE2 (`Currency`, `Fragments`, `Abyss`, `UncutGems`, `LineageSupportGems`, `Essences`, `SoulCores`, `Idols`, `Runes`, `Ritual`, `Expedition`, `Delirium`, `Breach`, `Verisium`, `Forgemarks`).
  - `parsePoeNinjaExchangeCatalog` & `parsePoeNinjaCoreRates` conservent `id`, `name`, `category`, `primaryValue`, `valueInExalted`, `volumePrimaryValue`, `maxVolumeCurrency`, `maxVolumeRate`, `sparkline` (7j), `icon` et `coreRates`/`primaryCurrency` (cache v2 rétro-compatible).
  - `CurrencyExchangeClient` pur (`tsconfig.pure.json` intact) interrogeant `https://web.poecdn.com/api/currency-exchange/poe2` (cache mémoire + disque TTL `30 min`, parsing des chemins `Metadata/Items/...` et fallback gracieux `stale-cache` / `unavailable` sur poe.ninja seul) pour extraire les volumes horaires et `lowest_ratio` / `highest_ratio` sur les paires `exalted`, `chaos`, `divine`.
  - `matchParsedItemToExchange` associe tout item stackable (devises, omens, fragments, catalysts, essences, soul cores, runes, gemmes Uncut/Lineage avec niveau et `Stack Size: X/Y`) à son entrée Exchange.
- **Priors & moteur d'analyse économique** (`packages/core/src/pricing/currency-priors.ts`, `packages/core/src/pricing/currency-advisor.ts`) :
  - Valorisation unitaire & stack en `ex`, `chaos`, `div` + calculateur instantané `computeCurrencyYield`.
  - Comparateur triangle `Exalt / Chaos / Divine` filtrant les paires illiquides et intégrant la table configurable de coût en Gold (`120g/Exalt`, `160g/Chaos`, `800g/Divine`, `0.5 ex / 1 000g`) : déclasse un léger gain nominal en Exalts absorbé par le Gold et avertit `"Accumuler avant de vendre"` sur les petits stacks.
  - Conseil `Achat/vente direct` (`< 6 %`), `Ordre limite conseillé (~+X %)` (`6–18 %` avec liquidité >= Moyenne) et `Spread large (~X %)` (`> 18 %` avec avertissement slot `1/10` et perte de Gold si liquidité faible).
  - Profils de réserve de valeur en `5` catégories (`excellent_store`, `good_store`, `liquid_pivot`, `meta_dependent`, `early_erosion`), calcul `computeDelta7dVsDivine` neutralisant l'inflation de l'Exalt, et transition hybride en `3` stades (`prior` -> `diverging` avec alerte `⚠` -> `confirmed` dès `6+` points et liquidité >= Moyenne).
- **Carte dédiée `CurrencyCard` dans l'overlay** (`apps/overlay/src/components/CurrencyCard.tsx`, `Icons.tsx`, `App.tsx`, `services/pricecheck-service.ts`, `styles.css`) :
  - Court-circuit instantané avant Trade2 (`0` appel `/search`-`/fetch`) pour les items Exchange reconnus (y compris gemmes brutes Uncut / Lineage), avec rafraîchissement CDN GGG en arrière-plan.
  - Carte compacte au style PoE2 sans emoji système ni glyphes manquants Fontin (`≥`/`≤`/`Δ`/`⚠`) : en-tête (nom, catégorie, `xStack`, liquidité), valeur unitaire + total stack + sparkline SVG `7j vs Div`, verdict réserve hybride, tableau comparateur `3` lignes max (`Exalt`/`Chaos`/`Divine`, écart, Gold estimé), champ quantité rapide, conseil spread `1` ligne et bouton discret `Trade2`.
- **Tests & vérifications** : ajout de `packages/core/test/currency-advisor.test.ts` (`12` tests : catalogue 15 catégories, CDN GGG cache 30 min/fallback, filtrage illiquide, triangle Gold, spread Direct/Limite/Large, `delta7dVsDiv` `+20% vs +30% = -7.7%`, transition 3 stades du badge Réserve) ; `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `218/218` (`29/29` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `31/31` OK.

### Correctifs terrain V1 Currency Intelligence (CDN horaire, ratios PoE2, stack realism & OCR fallback) (Terminée)
- **CDN GGG Currency Exchange horaire & mapping `Metadata/Items/...`** (`apps/overlay/src-tauri/src/http.rs`, `packages/core/src/pricing/currency-exchange-client.ts`) :
  - Diagnostic live confirmant que `web.poecdn.com/api/currency-exchange/poe2` (sans timestamp) renvoie l'historique genesis vide (`next_change_id: 1733515200, markets: []`), alors que `.../poe2/<unix_hour_timestamp>` (`H-1`) renvoie `3.8 MB` de vrais marchés actifs (`4 568` entrées, `2 319` actives sur `Conquerors of Wraeclast`).
  - `CurrencyExchangeClient` interroge désormais `H-1` avec repli automatique `H-2` → `H-3`, calcule le ratio `vwapRatio` (`quoteVolume / baseVolume`) pour ne plus fausser le prix nominal par les mèches extrêmes `lowest`/`highest`, journalise les échecs via `onDiagnostic` (`console.warn` côté overlay) et conserve `http.rs` testé explicitement pour `https://web.poecdn.com/api/currency-exchange/poe2/...` (`csp: null`).
  - Ajout de `buildStaticMetadataPathMap` (décodeur base64 pur ES2022 sans `Buffer`/`atob`) mappant automatiquement les chemins `Metadata/Items/...` uniques extraits de `trade2-data-static.json` (en ignorant les icônes partagées comme Transmutation/Greater/Perfect gérées par `METADATA_ID_ALIASES` avec suffixes `2`/`3`).
- **Ratios lisibles PoE2, réalisme du stack & séparation marché/Gold** (`packages/core/src/pricing/currency-advisor.ts`, `apps/overlay/src/components/CurrencyCard.tsx`, `CurrencyQuickSearch.tsx`) :
  - Nouveau helper `formatExchangeRatio` : `X ex / u` si `>= 1`, ratio inversé naturel (`4.2 : 1 ex`, `48 : 1 chaos`, `1 250 : 1 div`) si `< 1`.
  - Devises inatteignables (`stackQuoteAmount < 1`, ex. `29 × Orb of Transmutation` face à `Divine`) marquées `stackReachable: false`, `Min. ~1 250 u`, `estimatedGoldForStack: 0`, exclues de `Meilleure`.
  - Coût en Gold calculé sur les unités entières réellement échangeables (`Math.floor(stackQuoteAmount)`). En fallback `poe.ninja` seul (`!hasRealMarketComparison`), zéro faux écart `-5.9%` (`Equiv.`) et zéro avertissement `"Gain nominal +0.0%"` ; l'alerte Gold ne se déclenche que sur des paires GGG réelles lorsque le gain nominal `> 0.5 %`.
  - `CurrencyCard` épurée : suppression du second titre redondant, ligne sobre sans bandeau `ALERTE` sur les petites currencies (`< 2 ex` et `< 0.01 div`), et champ `CurrencyQuickSearch` instantané accessible en 1 clic depuis la carte et depuis `"Capture impossible"`.
- **Fallback OCR léger `Alt + E` dans le Currency Exchange** (`apps/overlay/src-tauri/src/lib.rs`, `apps/overlay/src/adapters/tauri-win32.ts`, `packages/core/src/pricing/currency-ocr-matcher.ts`, `apps/overlay/src/App.tsx`, `services/pricecheck-service.ts`) :
  - Quand `Ctrl + C` échoue (comportement PoE2 sur les listes `I WANT` et cases `I WANT / I HAVE`), `lib.rs` capture une zone compacte autour du curseur (`-280..+300 × -260..+90 px`, clampée au jeu) et passe le texte OCR dans `ItemCapturedEvent.ocrText`.
  - Matcher pur `matchCurrencyFromOcrText` (nettoyage bruit OCR `0/O`/`1/I`/`5/S`, correspondance exacte → sous-chaîne mot entier → floue bornée Levenshtein, priorité stricte au nom le plus long distinguant `Orb of Augmentation` / `Greater` / `Perfect`).
  - Si reconnu (`confidence >= 0.82`), ouvre immédiatement la `CurrencyCard` (`stackSize = 1`, champ `Qté` éditable) ; sinon affiche `"Capture impossible"` accompagné du champ de recherche rapide Exchange.
- **Tests & vérifications** : `packages/core/test/currency-advisor.test.ts` (`16` tests : fallback `H-1 → H-2`, `buildStaticMetadataPathMap`, `formatExchangeRatio`, cas `29 × Orb of Transmutation`, `matchCurrencyFromOcrText` & `searchExchangeCatalog`) ; `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `222/222` (`29/29` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `31/31` OK.

### Ciblage spatial OCR BoundingRect, filtre anti-outlier GGG & correctif `"Accumuler"` (Terminée)
- **Capture OCR structurée par `BoundingRect` & fenêtre resserrée** (`apps/overlay/src-tauri/src/well_of_souls.rs`, `lib.rs`, `apps/overlay/src/adapters/tauri-win32.ts`) :
  - Ajout de `OcrLineRect` (`{ text, x, y, width, height }`), `CursorOcrPayload` (`{ cursorRelX, cursorRelY, captureWidth, captureHeight, lines, rawText }`) et `ocr_bgra_bitmap_rects` (fusion des mots uniquement si l'écart horizontal `<= 24 px` pour ne jamais coller 2 colonnes de la grille `I WANT`).
  - Fenêtre de capture recentrée sur la case survolée (`cursor_x - 95 .. cursor_x + 365`, `460 px` de large pour `[icône + libellé]`, `cursor_y - 220 .. cursor_y + 60`).
- **Matcher spatial `matchCurrencyFromOcrLines`** (`packages/core/src/pricing/currency-ocr-matcher.ts`, `packages/core/src/index.ts`, `apps/overlay/src/services/pricecheck-service.ts`, `App.tsx`) :
  - Fusion par bande horizontale (`|centerY1 - centerY2| <= 12 px`, gap `<= 24 px`).
  - **Passe 1 (`slot`)** : sélectionne les bandes sur la rangée du curseur (`|centerY - cursorRelY| <= 28 px`) couvrant `cursorRelX` ou démarrant jusqu'à `75 px` à droite (survol de l'icône), triées par distance géométrique (`dy * 2.5 + dx`) puis qualité/longueur.
  - **Passe 2 (`tooltip-above`)** : uniquement si la Passe 1 échoue, cherche un titre en MAJUSCULES au-dessus du curseur (`centerY < cursorRelY`).
- **Filtre anti-outlier GGG, mapping d'icônes poe.ninja & message `"Accumuler"`** (`packages/core/src/pricing/currency-exchange-client.ts`, `currency-advisor.ts`, `apps/overlay/src/components/CurrencyCard.tsx`) :
  - `buildCatalogIconSegmentMap` associe automatiquement les noms de fichiers d'icônes `poe.ninja` (`omenonabyssrerolloptions.webp`) aux segments finaux `Metadata/Items/.../<Segment>` du digest GGG pour toutes les familles (`Omens`, `Catalysts`, `Essences`, `SoulCores`, `Runes`, `Idols`, `LineageSupportGems`, etc.).
  - Toute paire horaire GGG dont le volume est trop fin (`< 10 ex/h` ou `< 2` unités côté cotation) ou dont le taux implicite s'écarte de plus de `±45 %` du taux `poe.ninja` est ignorée (`isLiquid = false`), et le spread est calculé en priorité sur la **paire la plus liquide** (ex. `Exalt` pour Transmutation plutôt qu'une paire Divine quasi vide à `708 : 1 div`).
  - Lorsque le digest GGG est chargé mais sans échange sur l'item, la carte affiche `"Aucun échange GGG sur la dernière heure"` au lieu de `"spread GGG indisponible"`.
  - `"Accumuler avant de vendre : stack inférieur au minimum d’échange"` n'apparaît plus lorsque le stack vaut déjà `>= 1 ex` mais que le marché est simplement illiquide (cas `Kulemak's Dominion` à `1 ex / u`, `Liq. Faible`).
- **Tests & vérifications** : `packages/core/test/currency-advisor.test.ts` (`20` tests : grille 3 colonnes `Tacati's Ire` / icône `Rakiata's Flow` / `Greater Orb of Augmentation`, rejet paire Divine aberrante `708:1 div`, `Kulemak's Dominion` sans faux `"stack inférieur au minimum"`, `buildCatalogIconSegmentMap`) ; `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `226/226` (`29/29` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `31/31` OK.

### Currency Intelligence V2 — Compagnon Exchange `Alt + C`, Routeur 2 sauts & Classements (Terminée)
- **Micro-polish V1 & slugs GGG** (`apps/overlay/src/components/CurrencyCard.tsx`, `packages/core/src/pricing/currency-exchange-client.ts`) :
  - Affichage principal en `div / u` (secondaire en `ex`) dès que la valeur unitaire est `>= 1 div` (ex. `Dialla's Desire` à `95 div`).
  - Formatage `formatGoldCompact` affichant `~X.XMg` au-dessus de `1 000 000g` (ex. `~3.4Mg`).
  - Normalisation apostrophe/tiret dans `METADATA_ID_ALIASES`, `buildCatalogIconSegmentMap` (indexation compacte id/nom sans apostrophes) et `normalizeExchangeItemId` pour couvrir `Dialla's Desire`, `Hinekora's Lock`, `Kulemak's Dominion`, `Architect's Orb`, etc.
- **Moteur pur Routeur, Ratios entiers & Classements** (`packages/core/src/pricing/currency-router.ts`, `packages/core/src/index.ts`) :
  - `findBestExchangeRoutes` : évalue la route `Direct` et les trajets `2 sauts` via `exalted` / `chaos` / `divine` avec rendement, `%` vs direct, Gold cumulé, liquidité minimale et `goldWarning` (détour peu liquide ou gain nominal annulé par le surcoût Gold).
  - `computeCleanExchangeOrder` : couple d'entiers propres `(wantQty, haveQty)` prêt à saisir en mode `Direct` et `Ordre limite` (borne favorable GGG ou `+2 %` conservateur).
  - `rankStoreOfValue` : top 15 liquide (`liquidity >= medium`) par tranche (`all` / `small` `< 1 div` / `medium` `1–15 div` / `endgame` `>= 15 div` / `erosion` `"A convertir"`).
  - `rankSpreadOpportunities` : top 15 paires horaires GGG valides (filtre anti-outlier V1, liquidité `>= medium`, spread `4–80 %`).
- **Raccourci global `Alt + C` & Compagnon UI** (`apps/overlay/src-tauri/src/lib.rs`, `apps/overlay/src/services/user-settings.ts`, `pricecheck-service.ts`, `components/CurrencyExchangePanel.tsx`, `HeaderBar.tsx`, `Icons.tsx`, `App.tsx`, `styles.css`) :
  - `Alt + C` enregistré/désenregistré dans le même cycle de veille PoE2 que `Alt + E`, sans `Ctrl + C` ni OCR, ouvrant l'overlay et émettant `open-currency-exchange` (réglage `exchangeHotkey` défaut `Alt+C`).
  - `CurrencyExchangePanel` compact (style PoE2, zéro caractère manquant Fontin, SVG `BalanceIcon`/`SwapIcon`) à 3 onglets : **Routeur** (autocomplétion `J'ai`/`Je veux`, inversion, puces `Exalt`/`Chaos`/`Divine`, cartes de routes + bloc `Ordre prêt à saisir`), **Réserves** (filtres budget + mini-sparkline + clic vers `CurrencyCard` + bouton routeur), **Spreads** (liste horaire GGG + envoi routeur).
  - Bouton `Exchange` discret ajouté dans `HeaderBar` et `CurrencyCard`.
- **Tests & vérifications** : ajout de `packages/core/test/currency-router.test.ts` (`6` tests : slugs GGG, route 2 sauts profitable, `goldWarning`, ordres entiers `5.2:1 ex` / `95 div/u`, classements `rankStoreOfValue` & `erosion`, `rankSpreadOpportunities`) ; `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `232/232` (`30/30` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `31/31` OK.

### Correctifs ergonomie, layout & calculs Exchange V2 (Terminée)
- **Alignement grille, icônes fixes & finition UI** (`apps/overlay/src/components/CurrencyIcon.tsx`, `CurrencyExchangePanel.tsx`, `styles.css`, `App.tsx`) :
  - Prop `reserveSlot` sur `CurrencyIcon` garantissant un slot fixe `20×20 px` (`flex-shrink: 0`) avec point neutre si l'icône manque ou échoue — fin des noms écrasés dans la colonne icône (`Réserves`, `Spreads`, dropdown `Routeur`).
  - Suppression du second bouton `✕` redondant dans la barre d'onglets (remplacé par `← Fiche` uniquement lorsqu'ouvert depuis une `CurrencyCard`).
  - En-têtes de colonnes ajoutés dans `Réserves` (`Currency`, `Prix`, `7j vs Div`, `Liq.`) et `Spreads` (`Currency`, `Paire`, `Fourchette`, `Spread`, `Liq.`) avec infobulles sur `H` / `M`.
- **Saisie fluide dans `Routeur`** (`CurrencyExchangePanel.tsx`, `currency-ocr-matcher.ts`, `App.tsx`) :
  - Défaut réaliste à l'ouverture : `J'ai : Divine Orb` (`Qté : 1`) → `Je veux : Exalted Orb` + ajustement auto de quantité selon la valeur unitaire (`1` si `>= 1 div`, `10` si `>= 10 ex`, `100` si `< 10 ex`).
  - Combobox clavier/souris complète : sélection auto du texte au focus/clic, masquage de l'icône dès modification, tri empty-query par pivots usuels (`Exalted`, `Chaos`, `Divine`, `Annul`, `Regal`, `Vaal`, `Fracturing Orb`, `Perfect Jeweller's Orb`, `Mirror`) puis `volumePrimaryValue` décroissant, `max-height: 240px`, `ArrowDown`/`ArrowUp`/`Enter`/`Escape`, et label `Cible :` devant les puces rapides.
- **Cohérence `Routeur`, filtrage `Spreads` & fiabilité `Réserves`** (`packages/core/src/pricing/currency-router.ts`, `currency-advisor.ts`, `CurrencyCard.tsx`) :
  - `findBestExchangeRoutes` : zéro mélange GGG / `poe.ninja` pour inventer de faux écarts `%` (`isUniformNinjaFallback: true` + `0.0%` + note `"Taux estimés poe.ninja (paires GGG incomplètes)"` dès qu'une jambe manque côté GGG). `formatGoldCompact` étendu à `~X.XGg` (`>= 1B`).
  - `rankSpreadOpportunities` : exige `baseVolume >= 5` et `quoteVolume >= 10 || hourlyValueEx >= 50`, contrôle de cohérence `±45 %` sur `low` et `high` vs `poe.ninja`, rejette les items `< 1 ex` cotés en `chaos`/`divine` et les écarts d'arrondi entier `1:1 vs 1:2`, calcule le spread borné `(high - low) / high * 100` et affiche la fourchette réelle (`low -> high`) sur chaque ligne.
  - `computeDelta7dVsDivine` & `rankStoreOfValue` : protection contre les bases sparkline effondrées (`< 0.25` → `null` au lieu de `+595.8%`) et exclusion des gemmes brutes de leveling (`Uncut * Gem` niveau `< 19`).
- **Tests & vérifications** : `packages/core/test/currency-router.test.ts` (`9` tests : fallback homogène sans faux `-8%`, rejet spreads entiers `1:1 vs 1:2` et `Whetstone` en Chaos, exclusion `Uncut Spirit Gem (Level 14)`, garde sparkline `-92%`, tri empty-query pivots + volume) ; `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `235/235` (`30/30` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `31/31` OK.

### Correctifs paires live GGG, combobox Routeur, ordres entiers & alignement `Réserves` (Terminée)
- **Résolution GGG bidirectionnelle & évaluation indépendante des routes** (`packages/core/src/pricing/currency-exchange-client.ts`, `currency-router.ts`, `index.ts`, `apps/overlay/src/services/pricecheck-service.ts`, `App.tsx`) :
  - Ajout de l'alias GGG réel `'metadata/items/currency/currencyremovemod': 'annul'` pour `Orb of Annulment` et export de `resolveCanonicalExchangeId` (normalisation `orb-of-annulment` → `annul`, `divine-orb` → `divine`, `exalted-orb` → `exalted`, `chaos-orb` → `chaos`) réutilisé dans `getExchangePairStats`, `findBestExchangeRoutes` et `computeCleanExchangeOrder`.
  - Correction de `validateGggPair` : le contrôle `±45 %` anti-outlier s'applique désormais au `vwapRatio` (et plus aux mèches extrêmes `lowest_ratio`/`highest_ratio`), empêchant un seul ordre isolé (`100 ex/div` sur le marché `divine|exalted` à `5,6M ex/h` et `vwap 309,8`) d'invalider toute la paire ; les bornes crédibles servent au spread et à `Ordre limite` (`hasCleanBounds` conservé strict pour le top `Spreads`).
  - `findBestExchangeRoutes` évalue chaque route indépendamment (`Direct` et `Via Chaos` conservent les vrais taux GGG et écarts `%` même si un pivot secondaire manque une jambe) ; ajout de `subscribeExchangeSnapshotChange` dans `pricecheck-service.ts` et d'un état `exchangeSnapshot` dans `App.tsx` pour rafraîchir immédiatement le panneau à l'arrivée du digest GGG.
- **Combobox strictement synchronisé, quantités respectées & alignement `Réserves`** (`apps/overlay/src/components/CurrencyExchangePanel.tsx`, `styles.css`, `currency-router.ts`) :
  - `CurrencyAutocomplete` restaure systématiquement le nom de l'item actif sur `onBlur`, clic extérieur ou `Escape` (sauf correspondance exacte insensible à la casse qui sélectionne l'item) ; auto-inversion (`swap`) impossible d'avoir `haveId === wantId`.
  - `computeCleanExchangeOrder` ne multiplie plus jamais `haveAmount` par `20×` : si `haveAmount * rate < 1` (ex. `100 ex` → `Annul` à `115.8 ex`), affiche `Je veux : 1 / J'ai : 116` avec `belowOneUnitWarning` (`Qté saisie (100) < 1 unité (min. 116)`) ; sinon reste égal ou dans `±10 %` de `haveAmount` (avec ajustement fin dans `±10 %` si l'arrondi écrasait l'avantage de `Ordre limite`).
  - Unité cible affichée à côté de chaque montant sur les cartes de routes + mention source (`Taux réels GGG (dernière heure)` / mixte `est.` / `Estimation poe.ninja`). Alignement pixel-exact des en-têtes `Réserves` et `Spreads` (même géométrie `grid-template-columns` et `padding-right` que les lignes de données).
- **Tests & vérifications** : `packages/core/test/currency-router.test.ts` (`11` tests : digest GGG réel incluant `CurrencyRemoveMod` et mèche `100 ex/div` sur `divine|exalted`, non-dégradation globale quand `divine|annul` manque, `computeCleanExchangeOrder` `100 ex -> Annul` `1:116` et `1 div -> ex` `301:1`) ; `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `237/237` (`30/30` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `31/31` OK.

### Finition finale Currency Exchange V2 avant V3 (Terminée)
- **En-tête dédié `CURRENCY EXCHANGE`** (`apps/overlay/src/components/HeaderBar.tsx`, `App.tsx`, `styles.css`) :
  - Lorsque le panneau Exchange est ouvert, remplace complètement le titre/sous-titre/bordure du dernier objet (`poe-frame-currency`, `poe-cartouche-currency`, titre `CURRENCY EXCHANGE` or) et affiche un bouton discret `< Retour à <NomItem>` (ou le nom de l'onglet actif).
  - Masque la pagination d'historique `< 1/3 >`, le bouton Recombinateur, les badges d'état et la pilule `1P/0S` tant que le panneau Exchange est affiché.
- **Faisabilité entière & étapes explicites des routes 2 sauts** (`packages/core/src/pricing/currency-router.ts`, `index.ts`, `CurrencyExchangePanel.tsx`, `styles.css`) :
  - Contrôle de quantité entière sur l'étape 1 (`pivotQty = Math.floor(amount * rate1)`) : si `pivotQty < 1` (ex. `100 ex` → `Via Divine` à `301 ex/div`), marque la route `feasible: false` (`minRequiredHave`), l'exclut de `Optimale`, et l'affiche grisée en bas de liste.
  - Calcul du rendement de l'étape 2 à partir du `pivotQty` entier réel (avec `leftoverHave` si reste significatif) et export de `ExchangeRouteStep` (`steps`) affiché en ligne sous chaque route 2 sauts (`1) 1 div -> 27 chaos · 2) 27 chaos -> 334 ex`).
  - Cartes de routes sélectionnables au clic synchronisant `ORDRE PRET A SAISIR` : `Direct` / `Ordre limite` si `Direct` est sélectionnée, ou `Étape 1` / `Étape 2` (quantités entières, taux unitaire et Gold par étape) si une route 2 sauts est sélectionnée.
  - Plafond budgétaire strict dans `computeCleanExchangeOrder` : dès que `haveAmount * rate >= 1`, `haveQty` ne dépasse jamais `Math.floor(haveAmount)` (recherche de précision bornée dans `[90%..100%]`).
- **Améliorations onglet `Spreads`** (`currency-router.ts`, `CurrencyExchangePanel.tsx`, `styles.css`) :
  - Export de `vwapRatio`, `formattedVwap`, `isLowballWick` (`lowestRatio < 0.70 * vwapRatio`) et `sortScore` pénalisant (`× 0.35`) les lowballs de fond de carnet.
  - Colonne renommée `Ampl. 1h` (infobulle explicant l'amplitude horaire GGG et `Alt` sur `Market Ratio` en jeu), affichage `moy. <vwap>` sous la fourchette et pastille ambre `!` si `isLowballWick`.
- **Tests & vérifications** : `packages/core/test/currency-router.test.ts` (`12` tests : `100 ex -> chaos` marquant `Via Divine` `feasible: false`, `1 div -> ex via chaos` avec `2 steps` entiers, plafond `haveQty <= 100` en mode `limit`, `vwap` + pénalisation lowball `< 0.70 * vwap`) ; `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `238/238` (`30/30` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `31/31` OK.

### Currency Intelligence V3 — Carnet d'ordres Live OCR (`Alt + E` sur `Market Ratio`) (Terminée)
- **Pré-capture GDI élargie avant `Ctrl + C` & OCR Rust** (`apps/overlay/src-tauri/src/well_of_souls.rs`, `lib.rs`) :
  - Ajout de `compute_orderbook_ocr_crop` (`cursor_x - 490 .. cursor_x + 490` × `cursor_y - 80 .. cursor_y + 500`, clampé à `game_rect`) afin d'englober `I WANT`, `Market Ratio`, `I HAVE` et tout le panneau déroulant `AVAILABLE TRADES / COMPETING TRADES`.
  - Capture mémoire GDI exécutée **avant** `capture_item_text()` (donc avant tout relâchement de `Alt` / envoi de `Ctrl + C`), libérée immédiatement sans lancer WinRT OCR si `Ctrl + C` réussit (`< 5 ms`), et réutilisée pour `ocr_bgra_bitmap_rects` si `Ctrl + C` est vide. Les coordonnées relatives `(cursorRelX, cursorRelY)` restent exactes pour le fallback `CurrencyCard` existant.
- **Parseur pur du carnet d'ordres & analyseur live** (`packages/core/src/pricing/orderbook-ocr.ts`, `packages/core/src/index.ts`) :
  - `parseExchangeOrderbookFromOcr` : détection tolérante OCR de `AVAILABLE TRADES` / `COMPETING TRADES`, isolement horizontal strict du panneau central via les `BoundingRect` des en-têtes (`AVAILABLE` / `COMPETING` / `Ratio` / `Stock`), regroupement vertical (`|dy| <= 10 px`), parsing des ratios dans les deux orientations (`1 : 12`, `1 : 10.25`, `13.43 : 1`, `301 : 1`), paliers de queue (`< 1 : 16`, `> 1 : 16` -> `isTailBucket: true`), séparateurs de milliers dans `Stock` (`1 350`, `1,350`), et extraction optionnelle des devises `I WANT` / `I HAVE` depuis les zones latérales.
  - `analyzeLiveOrderbook`, `simulateInstantFill`, `detectOrderbookWalls`, `buildOrderbookStrategies` : vrai spread top-of-book `((bestAsk - bestBid) / bestAsk) * 100` (signalement si l'amplitude horaire / le fond de carnet gonfle le spread), simulation d'exécution instantanée avec slippage, détection des murs de stock (`>= 35%` du stock visible et `>= 3x` la médiane des autres paliers), 3 stratégies entières (`Instantané`, `Devancer la file`, `Rapide` mi-spread si spread `>= 8%`) avec estimation Gold et note de non-remboursement sur ordre limite, et verdict concis.
- **Carte `OrderbookCard` & enrichissement opportuniste V2** (`apps/overlay/src/components/OrderbookCard.tsx`, `HeaderBar.tsx`, `CurrencyExchangePanel.tsx`, `App.tsx`, `services/pricecheck-service.ts`, `styles.css`) :
  - Routage prioritaire après fallback OCR `Alt + E` : si un carnet valide est détecté, ouvre `OrderbookCard` avec en-tête dédié `CARNET LIVE` + paire `I WANT <-> I HAVE` (sans afficher le dernier item scanné) ; sinon conserve le fallback `matchCurrencyFromOcrLines` vers `CurrencyCard`.
  - Interface compacte style PoE2 (zéro caractère absent de Fontin ni emoji) : paire cliquable/éditable, badge spread live + verdict, quantité voulue + presets `1/10/50/100`, 3 tuiles stratégies, mini-carnet 2 colonnes avec barres de profondeur et badge `Mur`, actions `Ouvrir dans le Routeur` et `Fiche <want>`.
  - Cache mémoire opportuniste TTL `3 min` (`recordLiveSpread` / `getFreshLiveSpreads`) affichant le dernier spread live observé dans les onglets `Routeur` et `Spreads`.
- **Tests & vérifications** : ajout de `packages/core/test/orderbook-ocr.test.ts` (`7` tests : capture réelle `Omen of Sanctification` / `Chaos Orb`, spread top `14.6%` vs `53.8%`, mur `1 : 10 (1 350 u)`, slippage `wantQty = 60` = `734 chaos`, `Devancer la file` sur `10`, orientation inversée `301 : 1` `Exalted / Divine`, non-régression fallback `CurrencyCard`) et test Rust `orderbook_ocr_crop_centers_and_clamps_to_game_rect` ; `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `245/245` (`31/31` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `32/32` OK.

### Correctifs terrain V3 Carnet Live (1440p/4K, OCR 2x contrasté, murs & placement) (Terminée)
- **Pré-capture proportionnelle & OCR 2 passes contrasté** (`apps/overlay/src-tauri/src/well_of_souls.rs`, `lib.rs`, `apps/overlay/src/adapters/tauri-win32.ts`) :
  - Dimensions proportionnelles à la fenêtre cliente PoE2 `(winW, winH)` (`cursorX ± 0.40 * winW` × `cursorY - 0.16 * winH .. cursorY + 0.68 * winH`, clampées) pour couvrir `I WANT`, `I HAVE` et la totalité de `COMPETING TRADES` en 1080p, 1440p et 4K.
  - Ajout de `captureOriginX` / `captureOriginY` sur `CursorOcrPayload` et de l'OCR 2 passes `ocr_orderbook_two_pass` : Passe 1 rapide (`1x`) pour détecter le carnet ou la grille `I WANT`, puis Passe 2 ciblée sur la colonne centrale (agrandissement bilinéaire `2x`, niveaux de gris, étirement de contraste + gamma `0.80`, écart de fusion `48 px`) reprojetée et fusionnée avec les bandeaux latéraux (avec Passe 2 latérale légère si `I WANT` ou `I HAVE` comporte `< 2` segments).
- **Durcissement parseur, murs & arrondi `Instantané` `N : 1`** (`packages/core/src/pricing/orderbook-ocr.ts`, `currency-ocr-matcher.ts`) :
  - Tolérance OCR étendue sur séparateurs (`:`, `;`, `|`, `.` isolé, espace), paliers de queue (`<`, `>`, `«`, `»`, `c`, `v`, `(`, `[`), lignes fusionnées `Ratio + Stock` (`1.30:1 130`, `1.56 1 142`), et ancrage indépendant de `I WANT` / `I HAVE` sous leurs en-têtes respectifs. Export de `exchangeOuterBounds`.
  - Exclusion stricte des paliers de queue (`isTailBucket === true`) des candidats `Mur` **et** du dénominateur de stock total dans `detectOrderbookWalls`.
  - Sur petit `wantQty` où `totalHaveCost < 1` (ex. `wantQty = 1` sur `1.56 : 1`), `Instantané` affiche désormais le vrai ratio du carnet (`1.56 : 1`) avec `isRoundedMinUnit: true` et `roundingNote` (`min. 1 J'ai -> 1.56 Je veux`) au lieu d'un trompeur `1 : 1`.
- **Placement latéral & diagnostic OCR** (`apps/overlay/src-tauri/src/win32.rs`, `lib.rs`, `apps/overlay/src/components/OrderbookCard.tsx`, `App.tsx`, `styles.css`) :
  - Commande Rust `position_overlay_for_orderbook` (`compute_orderbook_overlay_position`) plaçant l'overlay **à droite** du panneau Currency Exchange (au-delà de `I HAVE` via `exchangeOuterBounds`), avec bascule automatique à gauche si l'espace manque.
  - Bouton discret replié `"Details OCR"` dans `OrderbookCard` lorsque le carnet est partiel (nombre de segments + extrait brut) et barres de profondeur calibrées hors paliers de queue.
- **Tests & vérifications** : ajout du test `Exalted Orb` 1440p dans `packages/core/test/orderbook-ocr.test.ts` (`8` tests : `6` `AVAILABLE` + `6` `COMPETING`, exclusion des paliers `< 1.20 : 1 [12 765]` / `> 1.96 : 1 [8000]` des murs, spread `8.8%`, `Devancer la file` dans `]1.56, 1.71[`, `Instantané` `1.56 : 1` sans `1 : 1`) et tests Rust `upscale_2x_contrast_and_pass2_crop_helpers_work` + `orderbook_overlay_position_prefers_right_of_panel_and_flips_left_when_tight` ; `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `246/246` (`31/31` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `34/34` OK.

### Correctifs V3 suite aux logs `Exalted Orb <-> Blacksmith's Whetstone` (Terminée)
- **Ancrage gauche de la pré-capture GDI & marge Passe 2** (`apps/overlay/src-tauri/src/well_of_souls.rs`, `win32.rs`) :
  - Lorsque le curseur est dans la moitié gauche de PoE2 (`cursorRelWinX < 0.55 * winW`), `compute_orderbook_ocr_crop` ancre désormais le bord gauche à `game_rect.left` avec largeur `min(winW, max(cursorRelWinX + 0.30 * winW, 0.52 * winW))`, englobant intégralement `I WANT`, la colonne centrale et `I HAVE` sans inclure `INVENTORY` ou `WELL`.
  - Marges Passe 2 élargies (`pad_x = max(0.06 * winW, 64 px)`, `min_half = max(0.11 * winW, 145 px)`, plafonné à `0.175 * winW`) avec détection des en-têtes rognés (`VAILABLE`, `LABLE`, `ABLE`, `LAB...TRADE`) afin de ne jamais rogner `AVAI` ni le premier chiffre d'un ratio, ni écraser les boîtes latérales `I WANT` / `I HAVE`.
  - Cohérence pixels physiques vérifiée (`GetClientRect` + `ClientToScreen`, `GetCursorPos`, `BitBlt`).
- **Parseur `orderbook-ocr.ts` durci** (`packages/core/src/pricing/orderbook-ocr.ts`) :
  - Reconnaissance tolérante des en-têtes `AVAILABLE` rognés (`VAILABLE TRADES`, `LAB LE TRADES`, `ABLE TRADES`) + filet de sécurité : si `AVAILABLE` est totalement illisible mais `COMPETING TRADES` présent, toute section `Ratio` / `Stock` au-dessus de `COMPETING` dans la colonne centrale est rattachée à `AVAILABLE`.
  - Matching multi-lignes vertical (`|dx| <= 80 px`, `0 < dy <= 36 px`) dans les boîtes `I WANT` et `I HAVE` (`Blacksmith's` + `Whetstone` -> `"Blacksmith's Whetstone"`).
  - Tolérance sur séparateurs `:` / `;` / `|` / `•` / `·` / espace (`1.20 1`), séparation stricte en 2 colonnes `Ratio` / `Stock` et appariement vertical strict `|yRatio - yStock| <= 14 px` (empêche un stock orphelin `8151` de glisser sur `> 1.50 : 1`).
  - Filtre de monotonie (`sanitizeMonotonicOrderbook`) : répare les chiffres parasites initiaux (`11.43 : 1` entre `1.20` et `1.50` -> `1.43 : 1`, idem côté `haveUnit`) et écarte les anomalies grossières cassant la monotonie du carnet.
- **Placement collé au Currency Exchange & diagnostic OCR copiable** (`apps/overlay/src-tauri/src/win32.rs`, `OrderbookCard.tsx`, `App.tsx`, `styles.css`) :
  - `compute_orderbook_overlay_position` colle désormais le bord gauche de `CARNET LIVE` juste à droite de la fenêtre `Currency Exchange` (au-delà de `avoid_right_x`, plafonné à `0.60 * winW` avec repli à `0.49 * winW` pour ne jamais dériver sur l'Inventaire).
  - Panneau `"Details OCR"` sélectionnable (`user-select: text`) avec bouton **`Copier`** exportant dimensions de capture, origine, `cursorRel` et liste complète des segments `[x,y wxh] texte`.
- **Tests & vérifications** : ajout de 2 tests de régression dans `packages/core/test/orderbook-ocr.test.ts` (`10` tests : `LAB LE TRADES`, `Blacksmith's` + `Whetstone` sur 2 lignes, `1.20 1`, réparation `11.43 -> 1.43`, rejet stock orphelin `8151` / conservation `130043`, et récupération `AVAILABLE` sans en-tête) + tests Rust mis à jour ; `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `248/248` (`31/31` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `34/34` OK.

### Correctifs V3 suite au dump réel 37 segments (`1615x1209`, `Exalted Orb <-> Blacksmith's Whetstone`) (Terminée)
- **Passe 2 OCR Rust : crop strict + inversion noir-sur-blanc `3x`** (`apps/overlay/src-tauri/src/well_of_souls.rs`) :
  - `find_orderbook_pass2_crop` borne strictement le panneau central aux en-têtes `AVAILABLE`/`COMPETING`/`Ratio`/`Stock` (`panelLeft - 16 px` .. `panelRight + 20 px`, et plafonné à `I HAVE.x - 12 px` / `I WANT.right + 12 px` si présents) pour ne jamais mordre dans `Blacksmith's Whetstone`.
  - Nouveau `upscale_3x_invert_bw_for_ocr` (agrandissement bilinéaire `3x`, luminance inversée : fond `<= 80 -> 255` blanc pur, texte `>= 145 -> 0` noir pur) appliqué exclusivement sur la colonne centrale avec gap de fusion `60 px` (`~20 px` à `1x`).
  - `merge_ocr_region_lines` remplace uniquement les segments Passe 1 strictement contenus dans `[cropX0..cropX1, cropY0..cropY1]` sans jamais toucher aux boîtes `I WANT` / `I HAVE` de la Passe 1. Placement latéral de `OrderbookCard` conservé inchangé.
- **Déduplication, ratios tronqués & palier de queue automatique** (`packages/core/src/pricing/orderbook-ocr.ts`) :
  - `deduplicateOverlappingSegments` supprime les résidus superposés (`|dx| <= 12 px`, `|dy| <= 8 px`, ex. `Black` face à `Blacksmith's`) en gardant le segment le plus long avant le matching `I WANT`/`I HAVE` et le parsing.
  - Inférence de l'orientation majoritaire (`want-gt-1` vs `have-gt-1`, avec repli sur `Market Ratio`) et récupération des ratios partiels alignés sur un `Stock` valide (`|dy| <= 14 px`) : `2.02 :`, `1.11 •`, `< 1.11 •`, `2.08 •`, nettoyage de préfixe bruité (`dl.50` -> `1.50`, `d1.50` -> `1.50`), et recollage des `1` isolés sur la même bande `Y` (`2.08 •` + `1` -> `2.08 : 1`).
  - `markDuplicateTrailingTailBucket` : si la dernière ligne a exactement le même ratio numérique que l'avant-dernière (`2.08 : 1` `12` suivi de `2.08 : 1` `7898`), elle est automatiquement marquée `isTailBucket = true` et exclue des murs et du stock exécutable (`simulateInstantFill`).
- **Tests & vérifications** : ajout du test réel 37 segments dans `packages/core/test/orderbook-ocr.test.ts` (`11` tests : `Exalted Orb` / `Blacksmith's Whetstone`, `AVAILABLE` `1.50:1 / 1.20:1 / 1.11:1 / < 1.11:1`, `COMPETING` `2.02:1 (100) / 2.02:1 (88) / 2.07:1 / 2.08:1 (12) / > 2.08:1 (tail 7898)`, spread `25.7%` vs `42.0%`) + assertions Rust `3x` noir-sur-blanc et clamp `I HAVE.x - 12 px` ; `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `249/249` (`31/31` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `34/34` OK (0 warning).

### Fiabilisation Passe 2 OCR (`OcrEngine::MaxImageDimension`), bandes sombres & fallback `CAPTURE IMPOSSIBLE` (Terminée)
- **Respect strict de `OcrEngine::MaxImageDimension` & bandes de données sombres** (`apps/overlay/src-tauri/src/well_of_souls.rs`, `lib.rs`) :
  - `find_orderbook_pass2_crop` borne la hauteur du carnet utile (`competingTop + 0.30 * winH` ou `availableTop + 0.56 * winH`) au lieu de descendre dans le parchemin vide en bas.
  - `compute_safe_ocr_scale` lit `OcrEngine::MaxImageDimension()` (plafonné à `2400 px`) et calcule dynamiquement `scale = min(3.0, maxDim / max(w, h)) >= 1.0`.
  - `find_orderbook_data_bands` exécute la Passe 2 inversée noir-sur-blanc **uniquement** sur les bandes sombres situées strictement sous les bandeaux beiges `AVAILABLE TRADES` et `COMPETING TRADES` (en conservant les titres et en-têtes `Ratio`/`Stock` de la Passe 1).
  - La Passe 2 ne fait jamais échouer l'OCR global : repli silencieux sur la Passe 1 si erreur WinRT ou si moins de chiffres lus, avec `debugNote` optionnel sur `CursorOcrPayload`.
  - Masquage synchrone `win32::hide_window_raw` + `w.hide()` + `flush_dwm_twice()` garanti avant toute pré-capture GDI lors de `Alt + E` répétés.
- **Fallback diagnostic & blocs `Ratio / Stock` empilés** (`apps/overlay/src/App.tsx`, `OrderbookCard.tsx`, `packages/core/src/pricing/orderbook-ocr.ts`) :
  - Bouton discret replié `Details OCR (N segments)` + `Copier` ajouté directement dans la bannière `Capture impossible` dès que l'OCR a produit des segments.
  - Dans `parseExchangeOrderbookFromOcr`, si les deux bandeaux titres sont absents mais que deux paires d'en-têtes `Ratio` + `Stock` sont empilées dans la même colonne centrale, le bloc 1 est rattaché à `AVAILABLE` et le bloc 2 à `COMPETING`.
- **Tests & vérifications** : assertions Rust ajoutées (`compute_safe_ocr_scale` `320x1050` <= `2400 px`, `find_orderbook_data_bands` excluant les titres, préservation des en-têtes Passe 1 dans `merge_ocr_region_lines`) + test `packages/core/test/orderbook-ocr.test.ts` (`12` tests : deux paires `Ratio`/`Stock` sans titres) ; `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `250/250` (`31/31` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `34/34` OK (0 warning).

### Finition pré-release v1.6.0 — Currency Exchange V2/V3 (Terminée)
- **En-tête `CURRENCY EXCHANGE` épuré** (`apps/overlay/src/components/HeaderBar.tsx`, `App.tsx`) : suppression de la répétition redondante `ROUTEUR` / `RÉSERVES` / `SPREADS` sous le titre ; conservation de `<- Retour à <NomItem>` depuis une fiche ou affichage de `Compagnon Alva / Ange · Alt+C`.
- **Badges de tier (`II`/`III`) & ratios fragmentés** (`packages/core/src/pricing/orderbook-ocr.ts`) :
  - `stripTierBadgeTokens` retire les préfixes de tier isolés (`I`, `II`, `III`, `Il`, `lI`, `ll`, `11`, `111`, `|`, `||`, `|||`) dans `I WANT` / `I HAVE` (`Perfect Orb of` + `III Transmutation` -> `Perfect Orb of Transmutation`).
  - Regroupement vertical `<= 12 px` trié par `x` dans la colonne `Ratio` et recollage des points décimaux fragmentés en présence de `:` (`1 : 22 .20` -> `1 : 22.20`) couvrant les ratios entiers courts (`2 : 1`, `5 : 1`, `1 : 20`, `1 : 21`).
- **Dépassement strict `Devancer la file` & déduplication `Rapide`** (`packages/core/src/pricing/orderbook-ocr.ts`) :
  - Garde epsilon stricte `STRICT_RATE_EPS = 1e-6` dans `findIntegerOrderInBand` et sélection du couple entier le plus proche de la cible (jamais d'égalité `26 : 5 = 5.20 : 1` face à un `bestBid` déjà à `5.20 : 1`).
  - Si `Devancer la file` et `Rapide` convergent vers le même ordre, nouvelle recherche plus proche de `bestBid` pour `Devancer la file` ; si aucun 2e ordre distinct n'existe, `Rapide` est désactivée avec `Identique a Devancer la file sur cette qte`.
- **Tests & vérifications** : `packages/core/test/orderbook-ocr.test.ts` (`15` tests : `Perfect Orb of` + `III Transmutation`, ratios fragmentés `2 : 1` / `1 : 21` / `1 : 22.20`, `5 : 1` vs `5.20 : 1` strictement `< 5.20`, `1.15 : 1` vs `1.25 : 1` sans doublon `Devancer la file` / `Rapide`) ; `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `253/253` (`31/31` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `34/34` OK (0 warning).

### Refonte vocabulaire joueur PoE2 & garde-fou anti-aberration live (pré-v1.6.0) (Terminée)
- **Vocabulaire clair orienté joueur PoE2** (`CurrencyExchangePanel.tsx`, `OrderbookCard.tsx`, `HeaderBar.tsx`, `CurrencyCard.tsx`, `packages/core/src/pricing/orderbook-ocr.ts`) :
  - Onglets `Routeur | Réserves | Spreads` renommés en **`Échanges | Marché | Achat / Vente`** (+ boutons `Comparer dans Échanges`).
  - Fenêtre `CARNET LIVE` -> **`OFFRES LIVE`**, `Carnet partiel` -> `Offres partielles`, `Spread X.X%` -> `Écart X.X%`, `spread serré` -> `écart faible`, `Écart 1h` (infobulle claire sur `Alt` + `Market Ratio`).
  - Stratégies : `Achat direct (remplissage immédiat)`, `Ordre limite (1er de la file)`, `Compromis (~50% de l'écart)`.
  - Colonnes `AVAILABLE (Achat direct)` / `COMPETING (En attente)`, murs `Direct` / `File`, bannière `Offres live : écart X.X% (Direct A / File B)`, alertes `Écart 1h GGG (...) gonflé par des offres extrêmes (...)` et `Offres extrêmes très écartées (...)`.
- **Garde-fou anti-aberration `> 4x` sur parser, analyseur & cache live 3 min** (`packages/core/src/pricing/orderbook-ocr.ts`, `index.ts`, `apps/overlay/src/services/pricecheck-service.ts`, `OrderbookCard.tsx`) :
  - Export de `isLiveOrderbookSpreadPlausible(bestAsk, bestBid?, refRate?)` rejetant tout écart `> 4x` entre `bestAsk` et `bestBid` ou face au taux de référence `poe.ninja`.
  - Pré-filtre médian `> 4x` dans `sanitizeMonotonicOrderbook` (tentant d'abord `tryRepairLeadingDigit` pour préserver `11.43 -> 1.43`) et `rejectCrossSideTopOutliers` écartant une 1re ligne aberrante (`5113 : 1` devant `4.87 / 4.80 / 4.75` face à `5.20 : 1`).
  - `recordLiveSpread` bloque systématiquement l'écriture dans le cache live 3 min de toute paire non plausible.
- **Tests & vérifications** : `packages/core/test/orderbook-ocr.test.ts` (`16` tests : rejet de `5113 : 1` devant `4.87 / 4.80 / 4.75` face à `5.20 : 1` donnant `bestAsk = 4.87 : 1` / écart `~6.3%`, et `isLiveOrderbookSpreadPlausible` face à `poe.ninja`) ; `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `254/254` (`31/31` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `34/34` OK (0 warning).

### Écran d'accueil « Prêt », garde-fou parseur strict & persistance blindée (pré-v1.6.0) (Terminée)
- **Zéro lecture automatique du presse-papiers à l'ouverture directe** (`apps/overlay/src-tauri/src/lib.rs`, `App.tsx`) :
  - Suppression complète de `trigger_tray_clipboard_test` : le clic gauche sur l'icône tray et l'entrée de menu `Ouvrir l'overlay` (`tray_open_overlay`) affichent la fenêtre sans jamais lire le presse-papiers. Le presse-papiers n'est lu que sur `Alt + E` explicite.
  - Lors d'un lancement direct (menu Démarrer, recherche Windows, raccourci bureau — hors `--autostart`), l'overlay s'ouvre centré sur l'écran d'accueil compact (`--autostart` reste silencieux dans la zone de notification).
- **Écran d'accueil compact « Prêt »** (`apps/overlay/src/components/HomeReadyCard.tsx`, `HeaderBar.tsx`, `App.tsx`, `styles.css`) :
  - En-tête sobre `POE2 PRICECHECK` (cadre obsidienne/or sans faux nom d'item) affichant les raccourcis configurés (`Alt + E` -> Équipement / Currencies / Fragments, `Alt (maint.) + E` sur `Market Ratio` -> **Offres Live**, `Alt + C` -> **Currency Exchange** en 2 étapes, et ligne discrète `En jeu` pour **Puits des Âmes**, **Ritual** et **Recombinateur**), l'état live de détection de Path of Exile 2 (`Path of Exile 2 détecté — raccourcis actifs` vs `En attente de Path of Exile 2`), et deux boutons rapides (`Ouvrir Currency Exchange` et `Paramètres`). Aucun emoji système ni glyphe absent de Fontin.
- **Garde-fou strict dans le parseur d'items** (`packages/core/src/parser/item-parser.ts`, `packages/core/src/index.ts`, `App.tsx`) :
  - Export de `isValidPoE2ItemText` et `InvalidPoE2ItemError` exigeant un en-tête PoE2 structurel (`Item Class:` ou `Rarity:` valide en début de ligne + ligne de nom/type) ; rejet immédiat de tout texte arbitraire (`"Lis docs/STATE.md..."`) avant `repriceItem` / `buildTradeQuery` / appel Trade2, avec bannière dédiée `Contenu non reconnu`.
- **Persistance blindée & réconciliation `launchWithWindows`** (`apps/overlay/src-tauri/src/settings.rs`, `storage.rs`, `win32.rs`, `lib.rs`, `nsis-hooks.nsh`, `apps/overlay/src/services/user-settings.ts`, `pricecheck-service.ts`, `SettingsDrawer.tsx`, `App.tsx`) :
  - Nouveau module Rust `settings.rs` stockant atomiquement (`write_file_atomic` : `.tmp` + `sync_all` + `rename`) les réglages dans `%LOCALAPPDATA%\com.poe2pricecheck.overlay\user-settings.json` (`#[serde(default)]` sur chaque champ + `#[serde(flatten)] extra`), avec migration automatique depuis l'ancien `cache/user-settings.json` (enveloppe `{ data, fetchedAt }`).
  - `mergeWithDefaults` et migration unique depuis `localStorage` côté TS (`user-settings.ts`) ; persistance explicite de `priceHotkey`, `exchangeHotkey`, `launchWithWindows`, `isPinned`, `league`, `poeSessId` et de tous les réglages existants (conservation de `...settings` dans `SettingsDrawer.handleSave`).
  - Réconciliation automatique au démarrage Rust (`reconcile_autostart`) : si `launchWithWindows === true`, ré-écrit la valeur registre `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\PoE2LocalPricecheck` avec le chemin exact de l'exécutable courant si absente ou obsolète ; si absente d'un ancien schéma v1.5, initialise depuis l'état actuel du registre puis sauvegarde.
  - Protection `nsis-hooks.nsh` : `DeleteRegValue` encapsulé dans `${If} $UpdateMode <> 1` pour préserver le démarrage Windows lors des mises à jour NSIS (vérifié dans `installer.nsi` : `RmDir /r "$LOCALAPPDATA\${BUNDLEID}"` est déjà protégé par `$UpdateMode <> 1` et `$DeleteAppDataCheckboxState = 1`).
- **Tests & vérifications** :
  - `packages/core/test/item-parser-guard.test.ts` (`3` tests : rejet texte arbitraire sans requête Trade2, cas invalides, en-têtes valides).
  - `apps/overlay/test/user-settings.test.ts` (`8` tests : fusion partielle v1.5 -> v1.6, migration unique depuis `localStorage`).
  - `apps/overlay/src-tauri/src/settings.rs` (`3` tests Rust : fusion partielle JSON + `extra`, migration enveloppe `cache/user-settings.json`, réconciliation `launchWithWindows` absent/obsolète/faux/migration v1.5).
  - `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `259/259` (`32/32` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `37/37` OK (0 warning).

### Correctifs Well of Souls multi-lignes (*Fulgent Joy* / Time-Lost Emerald) (Terminée)
- **Diagnostic racine** : dans `apps/overlay/src-tauri/src/well_of_souls.rs`, le filtre horizontal `CHOICE_X_MIN = 0.04` éliminait silencieusement la 1re ligne des 3 choix *Time-Lost* (large, commençant vers `x ≈ 0.015–0.03`), ne laissant que la 2e ligne centrée (`HAVE 3%...`, `INCREASED CRITICAL DAMAGE BONUS`, `FLASKS GAIN 0.1...`). L'absence de préfixe provoquait des faux mappings (`Traps` / `Flasks`), un `Non mappé Trade2` (`Poids 0.0`) sur `Critical Damage Bonus`, un bonus plat uniforme `+1.5` sur tous les mods *Time-Lost* sans override, et des badges `S?` trompeurs.
- **Clustering vertical par blocs & marge horizontale OCR** (`apps/overlay/src-tauri/src/well_of_souls.rs`, `lib.rs`, `packages/core/src/scoring/well-of-souls.ts`, `index.ts`) :
  - Ajout de `compute_well_ocr_crop_rect` (marge horizontale `±1.2%` autour de `well_panel_rect`, bornes verticales inchangées pour le placement overlay) et `ocr_bgra_bitmap_lines` (1 boîte englobante par ligne WinRT sans couper les grands espaces).
  - Remplacement de `CHOICE_X_MIN = 0.04` et du seuil fixe `MULTILINE_MERGE_Y_GAP = 0.045` par `extract_well_of_souls_from_ocr_rects` / `cluster_well_choice_blocks` (ancrage dynamique entre `ALT INSPECT` et `CONFIRM`, filtrage des libellés chrome, seuil `intra_center_max_gap` proportionnel à `1.9x` la hauteur de ligne médiane supportant 1, 2 ou 3 lignes par choix, fusion par ordre `y` croissant).
  - Export pur de `groupWellOfSoulsOcrBlocks` et `WellOfSoulsOcrLine` dans `@poe2-pricecheck/core`.
- **Mapping Trade2 prioritaire & fallback sémantique *Time-Lost*** (`packages/core/src/parser/stat-matcher.ts`, `packages/core/src/scoring/mod-ranking.ts`, `packages/core/src/scoring/well-of-souls.ts`) :
  - Préservation explicite du préfixe `Notable|Small Passive Skills in Radius also grant` et bonus/pénalité dédiés dans `StatMatcher` (`matchTextFuzzy` et `findCandidates`) + arbitrages `explicit` vs `desecrated` dans `evaluateWellOfSoulsOptions` pour empêcher tout repli vers des mods génériques `Traps` / `Flasks`.
  - Remplacement du bonus plat `+1.5` dans `scoreMod` par `computeTimeLostSemanticOverride` analysant l'effet sous-jacent (`Critical Damage Bonus` → `+1.5` / `6.85–6.89` `★ #1`, `Hazards/Rearm` → `+0.25` / `1.50` `#2`, `Mana Flasks` → `0` / `1.00` `#3`). Nettoyage du préfixe *Time-Lost* dans le libellé de delta.
- **Badges de tier propres & lisibilité UI** (`packages/core/src/scoring/well-of-souls.ts`, `apps/overlay/src/components/WellOfSoulsPanel.tsx`, `styles.css`) :
  - Suppression complète de `P?` / `S?` : affichage de `P<n>` / `S<n>` quand un palier existe (y compris `P1` / `S1` à palier unique), sinon `P` / `S` sobre avec `tierTooltip` explicite (`Prefix`/`Suffix — palier unique / non applicable (Time-Lost Emerald)`).
  - Passage de `.well-mod-text` sur 2 lignes lisibles (`-webkit-line-clamp: 2`).
- **Tests & vérifications** :
  - Ajout de `clusters_six_line_time_lost_emerald_choices_starting_near_left_edge` dans `well_of_souls.rs` et de 2 tests de régression dans `packages/core/test/well-of-souls.test.ts` (6 lignes `Fulgent Joy` + bloc 3 lignes).
  - `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `261/261` (`32/32` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `38/38` OK (0 warning).

### Mise à jour in-app en 1 clic (`tauri-plugin-updater` + `tauri-plugin-process`) (Terminée)
- **Configuration Tauri v2 & Rust** (`apps/overlay/src-tauri/Cargo.toml`, `src/lib.rs`, `capabilities/default.json`, `tauri.conf.json`, `apps/overlay/package.json`) :
  - Ajout de `tauri-plugin-updater = "2"` / `tauri-plugin-process = "2"` (et `@tauri-apps/plugin-updater` / `@tauri-apps/plugin-process`), enregistrés dans `lib.rs` avec les permissions `updater:default` et `process:allow-restart`.
  - Activation de `bundle.createUpdaterArtifacts: true`, configuration `plugins.updater` pointant vers `https://github.com/kariamoss/poe2-pricecheck/releases/latest/download/latest.json`, `pubkey: "REPLACE_WITH_TAURI_SIGNING_PUBLIC_KEY"` et `windows.installMode: "passive"`.
- **Service `UpdateService` & UI 1-clic** (`apps/overlay/src/update-service.ts`, `SettingsDrawer.tsx`, `FooterBar.tsx`, `UpdateBanner.tsx`, `App.tsx`, `styles.css`, `pricecheck-service.ts`) :
  - Machine d'état `idle | checking | up_to_date | available | downloading | installing | error` avec vérification silencieuse ~8 s après le démarrage réseau puis toutes les 24 h (respectant le démarrage `--autostart` différé), sans jamais télécharger ni redémarrer automatiquement.
  - Fallback gracieux vers `checkLatestGithubRelease` (lien manuel GitHub Releases) si l'updater Tauri échoue (build dev/portable ou `pubkey` placeholder).
  - Flush garanti des réglages en attente avant `relaunch()` (brouillon dans `SettingsDrawer` + `pricecheckService.flushPendingSettings()`).
  - Badge discret `↑ vX.Y.Z` dans le pied de page (et entrée de menu tray) ouvrant directement le bloc **Mise à jour** dans `⚙ Réglages` : version actuelle, statut, bouton `Vérifier`, notes résumées (sans emoji ni glyphe absent de Fontin), bouton or **`Mettre à jour et relancer`**, barre de progression en direct (`Téléchargement... X% · A / B Mo`) et lien `Télécharger manuellement` en secours (bordure complète `1px` cohérente avec le panneau Réglages).
- **Pipeline GitHub Actions & manifeste `latest.json`** (`scripts/generate-updater-manifest.ts`, `.github/workflows/release.yml`) :
  - Injection de `TAURI_SIGNING_PRIVATE_KEY` et `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` depuis `${{ secrets.* }}` à l'étape `Build Tauri NSIS installer`.
  - Génération et validation du manifeste `latest.json` (`version`, `notes`, `pub_date`, `platforms["windows-x86_64"].{signature,url}`) avec normalisation des espaces en points pour correspondre aux assets GitHub Releases ; attachement de `*.exe`, `*.exe.sig` et `latest.json` à la GitHub Release.
- **Procédure d'activation de la signature (à faire une seule fois)** :
  1. Générer la paire de clés Tauri en local : `npx tauri signer generate -w ~/.tauri/poe2-pricecheck.key` (conserver le mot de passe choisi si défini).
  2. Copier le contenu de la clé publique (`~/.tauri/poe2-pricecheck.key.pub`) dans `apps/overlay/src-tauri/tauri.conf.json` → `plugins.updater.pubkey` (en remplaçant `"REPLACE_WITH_TAURI_SIGNING_PUBLIC_KEY"`).
  3. Ajouter dans GitHub → *Settings → Secrets and variables → Actions* :
     - `TAURI_SIGNING_PRIVATE_KEY` : contenu exact de `~/.tauri/poe2-pricecheck.key` (ne jamais commiter la clé privée dans le dépôt).
     - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` : mot de passe associé (chaîne vide si aucun mot de passe n'a été défini).
- **Tests & vérifications** :
  - Nouveaux tests unitaires : `apps/overlay/test/update-service.test.ts` (`7` tests) et `apps/overlay/test/generate-updater-manifest.test.ts` (`3` tests).
  - `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `271/271` (`34/34` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `38/38` OK (0 warning).

### Support bilingue Anglais / Français (`en` / `fr`) avec détection auto (Terminée)
- **Système i18n typé sans dépendance & persistance** (`apps/overlay/src/i18n/`, `apps/overlay/src/services/user-settings.ts`, `apps/overlay/src-tauri/src/settings.rs`) :
  - Ajout du réglage `language: 'auto' | 'en' | 'fr'` (défaut `'auto'`) fusionné proprement avec les anciens fichiers `user-settings.json` côté TS et Rust (`#[serde(default = "default_language")]` avec préservation de `extra`).
  - `resolveLocale(setting, navigatorLang?)` : `fr*` -> `'fr'`, tout le reste -> `'en'` par défaut.
  - Dictionnaires strictement typés `en.ts` et `fr.ts` (`Record<TranslationKey, string>`), interpolation `{param}`, helpers de formatage compacts (`1.2k`, `3.4M`, `2.5Mg`, `3h`, `7d` / `7j`), et contexte React léger `I18nProvider` / `useI18n()` pour bascule à chaud sans redémarrer l'overlay.
  - Aucun glyphe absent de Fontin (`>=`/`<=`/`x`/`->` utilisés à la place) ni emoji système dans les dictionnaires.
- **Localisation de `packages/core/`** (`packages/core/src/i18n.ts` + modules `pricing/`, `scoring/`, `parser/`, `trade/`) :
  - Export de `CoreLocale`, `DEFAULT_CORE_LOCALE = 'en'` et `getLiquidityLabel` en pur TypeScript (`tsconfig.pure.json`, `types: []` intact).
  - Paramètre optionnel `locale: 'en' | 'fr' = 'en'` propagé sur `currency-priors`, `currency-advisor`, `currency-router`, `orderbook-ocr`, `ritual`, `affix-summary`, `price-estimator`, `search-ladder`, `well-of-souls` et `recombinator` sans casser les signatures existantes ; messages par défaut de `InvalidPoE2ItemError` et `query-builder` / `synergy` passés en anglais.
- **Traduction complète de l'interface overlay & Tray Rust** (`apps/overlay/src/`, `apps/overlay/src-tauri/src/lib.rs`) :
  - Tous les écrans et composants traduits via `t(...)` (`HomeReadyCard`, `HeaderBar`, `FooterBar`, `OnboardingCard`, `UpdateBanner`, `CurrencyConverterPopover`, `CurrencyQuickSearch`, `EstimateBanner`, `ItemFilterCard`, `MarketListings`, `ListingInspector`, `RitualFavourBanner`, `WellOfSoulsPanel`, `CurrencyCard`, `CurrencyExchangePanel`, `OrderbookCard`, `RecombinatorPanel`, `SettingsDrawer`, `InspectorWindowApp`, `App.tsx`).
  - Sélecteur **Language / Langue** (`Auto` | `English` | `Français`) placé tout en haut de `SettingsDrawer` avec effet et persistance immédiats, synchronisant à chaud `pricecheckService`, `UpdateService`, la fenêtre d'inspection et les libellés du menu Tray Rust via la commande Tauri `set_tray_locale`.
- **Tests & vérifications** :
  - Nouveaux tests : `apps/overlay/src/i18n/__tests__/i18n.test.ts` (`7` tests : parité stricte clés/`{placeholders}`, absence de glyphes Fontin interdits et d'émojis, `resolveLocale`, formatters) et `packages/core/test/i18n-core.test.ts` (`5` tests : zéro fuite française en mode `en`, bascule `fr` vérifiée).
  - `vitest.config.ts` étendu pour inclure `apps/*/src/**/__tests__/**/*.test.ts`.
  - Tests existants mis à jour pour passer `'fr'` explicitement lorsqu'ils vérifient des chaînes françaises (`filter-state`, `item-comparison`, `rate-limit-display`, `update-service`, `orderbook-ocr`, `recombinator`, etc.).
  - `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `283/283` (`36/36` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `38/38` OK.

### Échelle UI v2 (`115%` promu en `100%`), étalon `Divine Orb` & refonte des 3 stratégies `Offres Live` (Terminée)
- **Nouvelle échelle de base `1.15x` & migration douce `uiScaleVersion: 2`** (`apps/overlay/src/styles.css`, `services/user-settings.ts`, `SettingsDrawer.tsx`, `App.tsx`, `InspectorWindowApp.tsx`, `src-tauri/tauri.conf.json`, `src-tauri/src/lib.rs`, `src-tauri/src/settings.rs`) :
  - Police racine portée de `14px` à `16.1px` (`calc(16.1px * var(--ui-scale))`) afin que le défaut `100%` reproduise exactement l'ancien rendu `115%`.
  - Fenêtre principale portée à `600x700` (inspecteur `442x480`, borne max `640px` à `130%`) pour éviter tout débordement horizontal ou scrollbar parasite au nouveau défaut.
  - Paliers `Settings / Réglages` alignés sur `85%`, `100%` (défaut), `115%`, `130%`.
  - Migration unique automatique si `uiScaleVersion < 2` : `1.15 -> 1`, `1.3 -> 1.15`, `0.9 -> 0.85`, `1 -> 1`, persistée dans `user-settings.json` dès le chargement (`uiScaleVersion: 2`).
- **Traitement dédié de la `Divine Orb` en étalon du marché** (`packages/core/src/pricing/currency-advisor.ts`, `apps/overlay/src/components/CurrencyCard.tsx`, `styles.css`, `i18n/`) :
  - Suppression définitive de `Stable vs Div` et `+0.0% 7d vs Div` sur la fiche de la `Divine Orb` (`delta7dVsDiv: null`, `relativeSeries: []`).
  - Utilisation de la vraie courbe 7j en Exalted Orbs (`sparkline` brute `poe.ninja`) pour la sparkline SVG et le delta sous la courbe (`7j vs Ex` / `7d vs Ex`).
  - Calcul complémentaire du pouvoir d'achat 7j de la Divine face au **Mirror of Kalandra** (fallback **Hinekora's Lock** si indisponible) par inversion de la variation 7j du Mirror en Divines.
  - Bandeau dédié doré `REF` : FR `Étalon du marché` · `Référence liquide : <deltaEx> vs Exalt · <deltaMirror> vs Mirror (7j)` / EN `Market benchmark` · `Liquid benchmark: <deltaEx> vs Exalt · <deltaMirror> vs Mirror (7d)` (partie Mirror omise si indisponible).
- **Refonte des 3 stratégies `Offres Live` avec saut de poussière & ancrage sur mur** (`packages/core/src/pricing/orderbook-ocr.ts`, `apps/overlay/src/components/OrderbookCard.tsx`, `styles.css`, `i18n/`) :
  - Remplacement de `Rapide / Balanced` par 3 cartes ordonnées du plus rapide au plus lent : **Achat direct** (`instant`), **Offre court terme** (`short`) et **Offre long terme** (`long`).
  - Saut des mini-offres en tête de `COMPETING` (`findShortTermAnchor`) : ignore un palier de tête si un palier non-queue subsiste derrière, le stock cumulé ignoré est `<= 4%` du total non-queue, le stock est `<= 25` u (ou `< wantQty`), et (si `wantUnitExalted` est connu) la valeur totale du palier est `< 50 ex`. Expose `skippedDustStock` (affiché `Ignore {n} u en tête` / `Skips {n} u dust`) et recalcule `spreadPct` et la recommandation globale sur `shortTermAnchor`.
  - Ancrage `Offre long terme` (`findLongTermAnchor`) sur le premier mur détecté (ou le plus gros palier `>= 25%` du stock non-queue) strictement après `shortTermAnchor`, actif uniquement si son économie dépasse d'au moins `+2.0%` l'`Offre court terme` (sinon `Pas de mur plus rentable plus bas` / `No better wall deeper in queue`). Affiche `Derrière {ahead} u · devant {wall} u` / `Behind {ahead} u · ahead of {wall} u`.
  - Élargissement de `findIntegerOrderInBand` (passe secondaire `h = 26..120` si `1..25` ne trouve rien) pour couvrir les paliers profonds serrés (`1.96:1..2:1`).
- **Tests & vérifications** :
  - `packages/core/test/orderbook-ocr.test.ts` (`17` tests : scénarios réels `Exalted <-> Vaal Orb`, `Exalted <-> Blacksmith's Whetstone`, `Omen of Sanctification <-> Chaos`).
  - `packages/core/test/currency-advisor.test.ts` (`21` tests : étalon `Divine Orb` vs Exalt, Mirror, fallback `Hinekora's Lock`, et sans courbe Mirror/Lock).
  - `apps/overlay/test/user-settings.test.ts` (`9` tests : migration unique `uiScaleVersion: 2`).
  - `packages/core/test/i18n-core.test.ts` (`5` tests) et `apps/overlay/src/i18n/__tests__/i18n.test.ts` (`7` tests : parité stricte `en.ts`/`fr.ts`, zéro glyphe interdit Fontin/emoji).
  - `npm run build:core` OK, `npm run typecheck` OK (`tsconfig.pure.json` intact), `npm test` `286/286` (`36/36` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `38/38` OK (0 warning).

### Page vitrine statique GitHub Pages & SEO (`site/` + `.github/workflows/pages.yml`) (Terminée)
- **URL cible GitHub Pages** : `https://kariamoss.github.io/poe2-pricecheck/` (sans exposer `docs/`).
- **Vitrine statique légère** (`site/index.html`, `site/styles.css`, `site/app.js`) :
  - Palette sombre/or alignée sur l'overlay (`#0b0a09`, `#dfcf99`, `#c8a253`, accent `#69c779`), polices `Cinzel` + `Inter`, responsive desktop/mobile, zéro dépendance lourde.
  - En-tête fixe sobre (`icon.png`, ancres `Features` / `Shortcuts` / `FAQ`, sélecteur `EN / FR` avec bascule de textes et captures `./assets/fr/...`, bouton `GitHub`).
  - Hero avec bouton principal `Download for Windows` (fallback vers `releases/latest`, résolution dynamique de l'asset `_x64-setup.exe` via API GitHub mise en cache `sessionStorage` 15 min + affichage version/taille).
  - 4 blocs de fonctionnalités illustrés avec les captures réelles (`preview-ingame.jpg`, `currency-card.jpg`, `currency-exchange.jpg`, `live-offers.jpg`, `endgame-tools.jpg`), lightbox plein écran (`Esc` / clic extérieur), Quick Start (3 étapes), tableau des raccourcis et FAQ native `<details>`.
- **SEO & déploiement CI** (`site/robots.txt`, `site/sitemap.xml`, `.github/workflows/pages.yml`) :
  - Balises `<title>`, `<meta name="description">`, `canonical`, Open Graph / Twitter Card (`social-preview.jpg` `1280×640`), favicon (`./assets/icon.png`), JSON-LD `SoftwareApplication` + `FAQPage` aligné mot pour mot sur la FAQ anglaise visible.
  - Workflow GitHub Pages assemblant `_site/` (`site/*` + `assets/` + `.nojekyll`) avec permissions minimales (`contents: read`, `pages: write`, `id-token: write`) et déploiement sur push `main` (`site/**`, `assets/**`, `.github/workflows/pages.yml`) + `workflow_dispatch`.
- **Vérifications** : `12/12` chemins `./assets/...` présents, parité EN/FR (`80/80` clés) et JSON-LD/HTML FAQ (`5/5`), `site/app.js` syntaxe OK, `site/sitemap.xml` XML valide, `npm run typecheck` OK, `npm test` `286/286` (`36/36` fichiers) OK. Aucune modification dans `packages/core` ni `apps/overlay`.

### Correctif comptage et plafond d'affixes sur Reliques / Flasques / Charms (Terminée)
- **Diagnostic racine** : `computeAffixCounts` (`packages/core/src/parser/item-parser.ts`) excluait la section `sanctum` (attribuée aux mods explicites de `sanctum.relic` pour le mapping `sanctum.stat_*`), ce qui laissait `prefixes = 0, suffixes = 0` et affichait à tort `1 Empty Prefix` et `1 Empty Suffix` sur une Relique Magique pourtant pleine (`1P + 1S`). De plus, le plafond `1P / 1S` des catégories limitées au rang Magique (`sanctum.relic`, `flask`, `flask.life`, `flask.mana`, `flask.charm`) n'était pas centralisé ni appliqué côté `affix-summary.ts` et `item-comparison.ts`.
- **Plafond unique & comptage exact** (`packages/core/src/parser/item-parser.ts`, `packages/core/src/index.ts`, `packages/core/src/scoring/affix-summary.ts`, `packages/core/src/trade/query-builder.ts`) :
  - Export de `MAGIC_ONLY_AFFIX_CATEGORIES` et `getMaxAffixSlots(category, rarity)` : plafond strict **`1P / 1S`** pour `sanctum.relic`, `flask`, `flask.life`, `flask.mana`, `flask.charm` ; **`2P / 2S`** pour `jewel` (dont `Time-Lost`) en Rare ; **`3P / 3S`** pour l'équipement standard et `map.waystone` en Rare (`1P / 1S` en Magique). Ajout des alias singuliers `sanctum relic`, `life flask`, `mana flask`.
  - Prise en compte des mods `section === 'sanctum'` sur `sanctum.relic` dans `computeAffixCounts`, déduction non ambiguë `1P + 1S` lorsqu'un item plafonné `1P / 1S` porte 2 mods explicites (ex. `Ctrl+C`), et suppression des emplacements vides par côté lorsqu'un item est déjà au plafond total ou que la classification `P`/`S` d'un mod est inconnue.
  - Réutilisation de `getMaxAffixSlots` dans `affix-summary.ts` (correction du tooltip `aucun slot libre (4/4)` sur Jewel plein au lieu de `(6/6)`) et garde-fou dans `query-builder.ts` pour `pseudo_number_of_empty_prefix_mods` / `_suffix_mods`.
- **Garde-fous overlay** (`apps/overlay/src/utils/filter-state.ts`, `apps/overlay/src/utils/item-comparison.ts`) :
  - `buildInitialFilterRows` masque `Empty Prefix / Suffix` lorsque `estimated === true`, lorsque `totalAffixes >= maxPrefixes + maxSuffixes` ou lorsque le côté est déjà plein (`prefixes >= maxPrefixes` / `suffixes >= maxSuffixes`).
  - `estimateListedOpenSlots` réutilise `getMaxAffixSlots` et compte `extendedMods.sanctum` sur `sanctum.relic`.
- **Tests & vérifications** : ajout de `packages/core/test/affix-caps.test.ts` (`8` tests : plafonds par catégorie, Relique Magique `1P+1S`, Relique `Ctrl+C` 2 mods, Relique `1P` seule, Relique 1 mod sans `P`/`S`, Charm/Life Flask/Mana Flask à 2 mods, non-régression Jewel `2P/2S` + équipement Rare `3P/3S` + Magique `1P/1S`, tooltip Jewel `4/4`) et d'un test de régression dans `apps/overlay/test/filter-state.test.ts` ; `npm run build:core`, `npm run typecheck`, `npm test` (`297/297`, `37/37` fichiers) et `npm run build:overlay` OK.

---

### Fiabilisation pré-lancement — Non-régression, Audit Live GGG & Debug OCR (Terminée)
- **Suite Golden Presse-papiers & Invariants** (`packages/core/test/regression/clipboard.regression.test.ts`, `ocr-raw.regression.test.ts`, `fixtures/regression/clipboard/`, `scripts/fixture-add.ts`) : 13 fixtures réalistes (Rare Bow/Gloves/Ring/Quiver/Jewel `2P/2S`, Relique `1P/1S` pleine + 1 mod, Life Flask, Charm, Waystone T15 Corrupted, Unique *Dustbloom*, `Greater Orb of Augmentation`, `Omen of Sanctification`) avec invariants universels automatiques (zéro `NaN`/`Infinity`/`undefined` sérialisé, plafond `1P/1S` et `0` vide sur Relique/Flasque/Charm à 2 explicites, `prefixes + emptyPrefixes <= maxPrefixes`, filtres `min <= max` sans doublon `statId`, parité i18n EN/FR et présence des devises tiered `Greater`/`Perfect` dans le catalogue Live Offers).
- **Audit profond live & Smoke test** (`scripts/trade-audit.mjs`, `scripts/trade-smoke.mjs`) : exécution manuelle uniquement (`test:trade-audit` avec `--from-cache`, `--save-cache`, `--category=<nom>` et rapport `audit-reports/latest-audit.md` ; `test:trade-smoke` léger ~10–12 requêtes), respect strict adaptatif des headers `X-Rate-Limit-*-State` / `Retry-After` et lecture optionnelle `POESESSID` sans jamais l'afficher.
- **Outil Debug OCR multi-écrans & Suite Screenshots** (`apps/overlay/src-tauri/src/ocr_debug.rs`, `src/bin/ocr_debug.rs`, `tests/ocr_regression.rs`, toggle discret `Debug OCR` dans `SettingsDrawer` + `POE2_OCR_DEBUG=1`) : sauvegarde dans `ocr-debug/<timestamp>_<mode>/` (`window.png`, `crops/<zone>.png`, `annotated.png`, `ocr-raw.txt`, `parsed.json`), CLI de replay `ocr:debug` et support `UPDATE_OCR_SNAPSHOTS=1` exportant dans `fixtures/regression/ocr-raw/`.
- **Commandes** (détails dans `fixtures/regression/README.md`) :
  - `npm run test:regression` : suite golden presse-papiers + snapshots OCR bruts + invariants universels.
  - `npm run fixture:add -- <nom>` : crée `<nom>.txt` et une ébauche `<nom>.expected.json` depuis le presse-papiers Windows.
  - `npm run test:ocr` : suite screenshots WinRT OCR (`apps/overlay/src-tauri/tests/ocr_regression.rs`).
  - `npm run ocr:debug -- <image.png> <live-offers|well-of-souls|ritual>` : rejoue le vrai pipeline Rust/WinRT OCR sur un PNG.
  - `npm run test:trade-smoke` : smoke test live routinier pré-release (~10–12 requêtes max).
  - `npm run test:trade-audit` : audit profond live GGG (`--from-cache`, `--category=<nom>`, `--no-save-cache`).

---

### Stash Scanner — Passe 1 : Scan d'onglet Standard (`12×12`) & file de pricing (Terminée)
- **Modèle pur & convertisseur Trade2 (`packages/core/src/stash/`)** :
  - `types.ts` : types extensibles `StashTabType` (`'standard' | 'quad' | 'currency'`), `StashItemEntry`, `CachedItemPrice`, `StashScanSnapshot` (`gridCols: 12`, `gridRows: 12`), `StashScanProgress`, `StashCacheData`, TTL par défaut `24 h` et purge à `7 j`.
  - `trade-item-adapter.ts` : portage pur TypeScript de `reconstructTrade2ItemText` (depuis `scripts/trade-audit.mjs`, support `explicitMods[].mods[].tier`, `extended.mods`, `extended.hashes`, tags de mods), `convertTrade2FetchToStashEntry` (coordonnées `x/y`, taille `w/h`, `stackSize`, `itemId`, `stashName`, `iconUrl`, `listedPrice`, `hasVariableRolls` via `magnitudes[]`), et helpers de comparaison d'onglet insensibles à la casse/espaces (`normalizeStashTabName`, `matchStashTabName`, `filterEntriesByTab`, `extractDiscoveredTabs`).
  - `stash-planner.ts` : `planStashPricing` partitionnant en (1) cache hit valide par `itemId` (`0` requête), (2) pricing local instantané via `CurrencyRatesSnapshot` (`stackSize × unitPrice` pour devises, runes, omens, essences, fragments, gemmes uncut et uniques à rolls fixes), et (3) file Trade2 (rares, joyaux, waystones, tablettes, uniques à rolls variables) ; `purgeStaleStashCache`, `computeStashTotals`, `buildStashScanSnapshot`.
  - `tsconfig.pure.json` (`types: []`, zéro dépendance Node/DOM) conservé intact.
- **Intégration client Trade2 & rate limiting partagé (`packages/core/src/trade/`)** :
  - Ajout des filtres optionnels `account` et `sale_type` dans `query-builder.ts`.
  - Ajout de `TradeClient.fetchRawBatch` et `TradeClient.searchPublicStashTab` (`status: 'any'`, `sort: { indexed: 'desc' }`, `sale_type: 'unpriced'` si `onlyUnpriced: true`, lots `/fetch` de `10`) réutilisant strictement le même `guardedTransport`, `RateLimitGuard` et gestion `429`/`Retry-After`.
- **État Rust, persistance atomique & worker TS** (`apps/overlay/src-tauri/src/stash.rs`, `settings.rs`, `lib.rs`, `apps/overlay/src/services/stash-scanner-service.ts`, `pricecheck-service.ts`, `user-settings.ts`) :
  - Stockage atomique `<app_local_data_dir>/stash-cache.json` avec purge automatique des entrées de plus de `7 j`.
  - Commandes Tauri exposées : `stash_get_state`, `stash_start_scan(forceRefresh?)`, `stash_cancel_scan`, `stash_update_progress`, `stash_save_cache` + diffusion multi-fenêtres de l'événement `stash-scan-progress` (prêt pour la fenêtre overlay grille click-through en Passe 2).
  - `StashScannerService` séquentiel et annulable partageant l'instance unique de `TradeClient` / `RateLimitGuard` : émission immédiate après le pricing local, dépilage unitaire en arrière-plan, mise en pause automatique lors d'un price-check manuel `Alt+E` (`subscribeManualActivity`) ou approche de saturation des buckets GGG.
- **Réglages & i18n EN/FR** (`SettingsDrawer.tsx`, `App.tsx`, `styles.css`, `i18n/en.ts`, `i18n/fr.ts`) :
  - Sous-section `Stash Scanner (12x12)` (sans caractère absent de Fontin ni emoji) : compte PoE2 (`Pseudo#1234`), onglet public avec puces/datalist `discoveredTabs`, option « Ignorer les items déjà pricés manuellement » (activée par défaut), seuil bas prix / trash (`ex`), boutons `Scanner l'onglet` / `Annuler` et ligne de statut compacte (items trouvés, progression, valeur totale, dernier scan).
- **Tests & vérifications** :
  - `packages/core/test/stash/stash-scanner.test.ts` (`6` tests) et `stash::tests::saves_atomically_and_purges_entries_older_than_7_days` (`1` test Rust).
  - `npm run build:core` OK, `npm run typecheck` (`tsc -b && tsc -p packages/core/tsconfig.pure.json && tsc -p apps/overlay/tsconfig.json`) OK, `npm test` `331/331` (`42/42` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `40/40` (+ `1/1` test OCR) OK, 0 warning.

---

### Stash Scanner — Vue Patrimoine Multi-Onglets (Terminée)
- **Scan multi-onglets sans filtre obligatoire & gestion du cap 100 Trade2** (`packages/core/src/trade/trade-client.ts`, `packages/core/src/stash/`) :
  - `tabName` optionnel (vide = tous les onglets publics détectés sur le compte, groupés automatiquement par `listing.stash.name`).
  - Vérification en direct sur `/api/trade2/data/filters` : `sale_type.option = "unpriced"` correspond exactement à `"No Listed Price"` côté PoE2 Trade2 (et est omis lorsque `onlyUnpriced: false` pour récupérer aussi les items déjà pricés).
  - `TradeClient.searchPublicStashTab` exécute d'abord **une** recherche globale (`indexed: desc`), puis, si `total > result.length`, relance automatiquement des sous-requêtes partitionnées par grandes catégories Trade2 officielles (`currency`, `map`, `jewel`, `weapon`, `armour`, `accessory`, `flask`), déduplique par `item.id` et expose `truncated` + `totalReported` si un compartiment dépasse encore 100.
- **Pricing local instantané par défaut & agrégateur `buildStashWealthSummary`** (`packages/core/src/stash/stash-planner.ts`, `wealth-summary.ts`, `types.ts`) :
  - Extension de la couverture snapshot locale (0 requête Trade2 par item) : Devises, Essences, Runes / Soul Cores / Idols, Omens & Rituel, Fragments / Breachstones / Simulacrum / Splinters, Distilled Emotions, Catalysts, gemmes Uncut/Lineage, Uniques standards à rolls fixes, et **Waystones** (`T1–T16`, valeur de base locale par tier).
  - `priceRaresViaTrade2` passé à `false` par défaut dans `planStashPricing` : les rares non couverts restent dans `unpricedEntries` (0 requête Trade2) avec un compteur `unpricedCount` clair, et peuvent être pricés à la demande par onglet via `stashScannerService.priceUnpricedInTab(tabName)`.
  - `buildStashWealthSummary(entries, prices, previousSnapshot?, options?)` : totaux globaux (`totalExalted`, `totalDivine`, `deltaExalted`), ventilation par onglet (`tabs[]` avec `inferredTabType` parmi `'currency' | 'essence' | 'fragment' | 'rune' | 'ritual' | 'map' | 'unique' | 'stash'`, incluant `Monney` et les sous-onglets romains `XV`/`XVI`), et lignes triées par valeur totale décroissante avec regroupement des piles identiques (y compris Waystones rares T15/T16 pricées par le snapshot local).
- **Historique léger `stash-history.json` & raccourci global `Alt+W`** (`apps/overlay/src-tauri/src/stash.rs`, `settings.rs`, `lib.rs`, `apps/overlay/src/services/stash-scanner-service.ts`, `user-settings.ts`) :
  - Nouvelle commande `stash_append_history` et champ `previousHistory` / `historyCount` dans `stash_get_state` : écriture atomique dans `<app_local_data_dir>/stash-history.json`, conservation des `90` derniers points, déduplication `< 15 min` (remplace le dernier point de la même ligue).
  - Enregistrement du raccourci global `Alt+W` (`open-stash-wealth`, réglable dans `user-settings.stashHotkey`) suivant le même cycle de vie PoE2 que `Alt+C`.
- **Panneau dédié `StashWealthPanel` & réglages épurés** (`apps/overlay/src/components/StashWealthPanel.tsx`, `HeaderBar.tsx`, `Icons.tsx`, `SettingsDrawer.tsx`, `App.tsx`, `styles.css`, `i18n/en.ts`, `i18n/fr.ts`) :
  - Bouton coffre discret dans `HeaderBar` ouvrant la vue dédiée `PATRIMOINE STASH` (bandeau total `div` + `ex` + delta + horodatage + bouton `Scanner`/`Annuler` + barre de progression, pilules d'onglets cliquables `Tous` + onglets détectés, liste triée par valeur totale décroissante avec quantité `xN`, badge d'onglet, prix unitaire, sourdine sous le seuil bas prix, et bouton `Pricer les rares (N)` conditionnel).
  - Correction du léger rognage vertical des titres de section `.settings-section-title` (`line-height: 1.38`, `padding-top`, `flex-shrink: 0`) et simplification de la sous-section `Stash Scanner` dans les Réglages (compte PoE2, filtre d'onglet optionnel vide par défaut, seuil bas prix, raccourci Patrimoine, case `Ignorer les items déjà pricés manuellement`).
- **Tests & vérifications** :
  - `packages/core/test/stash/stash-scanner.test.ts` (`10` tests : conversion, `planStashPricing`, mode rapide `priceRaresViaTrade2: false` + Waystones, `buildStashWealthSummary`, scan partitionné `> 100` dédupliqué, historique `15 min`/`90`).
  - `apps/overlay/src-tauri/src/stash.rs` (`2` tests Rust : purge `7 j` et historique `15 min`/`90`).
  - `npm run build:core` OK, `npm run typecheck` (`tsconfig.pure.json` intact) OK, `npm test` `335/335` (`42/42` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `41/41` (+ `1/1` test OCR) OK.

---

### Stash Scanner — Scan intelligent par groupes séquentiels (Terminée)
- **Registre pur `STASH_SCAN_GROUPS`, cache par groupe & fusion incrémentale** (`packages/core/src/stash/stash-groups.ts`, `types.ts`, `index.ts`) :
  - Groupes alignés à 100 % sur `VALID_TRADE2_CATEGORIES` (aucune catégorie inventée ni redondante) :
    - `currency` (actif par défaut) : `['currency']` (devises de base, Essences, Catalysts, Distilled Emotions…)
    - `runes` (actif par défaut) : `['currency.socketable']` (Runes, Soul Cores, Idols)
    - `ritual_fragments` (actif par défaut) : `['currency.omen', 'map.fragment', 'map.breachstone', 'map.bosskey']`
    - `maps` (actif par défaut) : `['map.waystone', 'map.tablet', 'map.logbook', 'map.barya', 'map.ultimatum']`
    - `gear` (désactivé par défaut) : `['weapon', 'armour', 'accessory', 'jewel', 'flask', 'gem', 'sanctum.relic']`
  - `selectGroupsToScan(enabledGroups, groupSnapshots, { mode: 'stale' | 'all' | 'single', singleGroupId?, ttlMs?, now? })` : TTL par défaut `15 min`, reprise auto des groupes en erreur.
  - `mergeGroupSnapshots(groupSnapshots, enabledGroups, options)` : fusion multi-groupes dédupliquée par `itemId` (conservation du snapshot le plus récent), calcul `truncated` / `totalReported`, `lastScannedAt` par onglet et `StashWealthSummary` complet (`deltaExalted` inclus).
- **Double passe anti-cap 100 par groupe & persistance progressive** (`packages/core/src/trade/trade-client.ts`, `apps/overlay/src-tauri/src/stash.rs`, `settings.rs`, `apps/overlay/src/services/stash-scanner-service.ts`, `user-settings.ts`) :
  - `TradeClient.searchPublicStashCategories` : pour chaque catégorie officielle d'un groupe, exécute `sort: { indexed: 'desc' }`, et si `total > result.length`, relance une 2e passe `sort: { indexed: 'asc' }` dédupliquée par `item.id` (couverture jusqu'à `200` items par catégorie, `truncated: true` uniquement si `total > mergedUniqueCount`).
  - `stash-cache.json` stocke désormais `groupSnapshots` (sauvegarde atomique après **chaque** groupe terminé + émission `stash-scan-progress`, préservant les lots déjà scannés en cas d'annulation).
  - Réglages persistés : `stashEnabledGroups` et `stashFreshnessMinutes` (`15 min` par défaut) dans `settings.rs` et `user-settings.ts`.
- **UI `StashWealthPanel` & Réglages** (`StashWealthPanel.tsx`, `SettingsDrawer.tsx`, `App.tsx`, `styles.css`, `i18n/en.ts`, `i18n/fr.ts`) :
  - Bandeau total enrichi des boutons **Scanner** (`stale`), **Tout rescan** (`all`) et **Annuler**, avec progression par groupe (`Groupe 2/4 : Maps - 48 items`).
  - Barre compacte de pilules de groupes cochables affichant la fraîcheur (`<1 min`, `4 min`, `jamais`) et un bouton de refresh individuel (`single`) par groupe.
  - Réglages complétés avec les groupes activés par défaut et le TTL de fraîcheur en minutes.
- **Tests & vérifications** :
  - `packages/core/test/stash/stash-scanner.test.ts` (`14` tests : validité de toutes les catégories contre `VALID_TRADE2_CATEGORIES`, `selectGroupsToScan` `'stale'`/`'all'`/`'single'`, `mergeGroupSnapshots`, double passe `desc`+`asc` dédupliquée).
  - `npm run build:core` OK, `npm run typecheck` (`tsconfig.pure.json` intact) OK, `npm test` `339/339` (`42/42` fichiers) OK, `npm run build:overlay` OK, `cargo test --manifest-path apps/overlay/src-tauri/Cargo.toml` `41/41` (+ `1/1` test OCR) OK, 0 warning.

### Correctifs post-test live multi-onglets (Terminée)
- **Suppression de `Nom de l'onglet public` & déblocage multi-onglets** (`SettingsDrawer.tsx`, `user-settings.ts`, `stash-scanner-service.ts`, `StashWealthPanel.tsx`, `App.tsx`) : retrait complet du champ `stashTabName` des Réglages et ignorance explicite de toute ancienne valeur persistée (cause du `Terminé (9/9)` bloqué sur `"Essences"` alors que `88` items étaient présents dans `groupSnapshots`).
- **Classification `Djinn Barya` / `Inscribed Ultimatum`, pricing local Waystones & libellé `Maps #1`** (`packages/core/src/stash/trade-item-adapter.ts`, `stash-planner.ts`, `wealth-summary.ts`, `types.ts`) :
  - Détection prioritaire des classes `barya`, `ultimatum`, `logbook`, `breachstone`, `simulacrum`, `audience with the king`, `crisis fragment` avant le fallback `frameType === 5 -> Stackable Currency`.
  - `extractWaystoneTier` étendu (regex `tier` sur `typeLine`/`rawText` + fallback `Monster Level - 64` pour les Waystones corrompues/rares/magiques).
  - `planStashPricing` ne verrouille plus un item derrière un ancien cache `source: 'unpriced'` si le snapshot local peut désormais le valoriser.
  - Export de `formatStashTabLabel` (`Maps #1` pour les sous-onglets purement numériques inférés en `'map'`) et ajout de `displayLabel` sur `StashTabWealthSummary`.
  - Vérification contre `.cache/trade2-data-items.json` et `VALID_TRADE2_CATEGORIES` : les catégories de `ritual_fragments` (`currency.omen`, `map.fragment`, `map.breachstone`, `map.bosskey`) sont toutes officielles et valides.
- **Progression par groupe, compte à rebours temps réel & transparence des pilules** (`stash-scanner-service.ts`, `StashWealthPanel.tsx`, `styles.css`, `i18n/en.ts`, `i18n/fr.ts`) :
  - Émission de `resumeAtMs` + `pauseReason` (`'rate-limit' | 'manual-check'`) et décrémentation chaque seconde côté UI (`Rate-limit GGG : 14s... · Groupe 4/4 : Maps` / `En pause (Alt+E) : ...`).
  - Barre de progression calée sur `groupIndex / groupTotal` pendant `fetching-tab` / `paused`, résumé final fidèle aux totaux fusionnés (`Terminé · 58/63 pricés`) et pluriel `1 onglet` / `N onglets`.
  - Badge de compteur d'items (`0`, `25`, `59`) et état visuel d'erreur explicite (`err`, bordure rouge + message en tooltip) sur chaque pilule de groupe.
- **Tests & vérifications** : `packages/core/test/stash/stash-scanner.test.ts` (`16` tests : Waystones rares/corrompues + fallback `Monster Level`, upgrade d'un cache `unpriced`, `Djinn Barya`/`Inscribed Ultimatum` -> `Maps #1`, validité `ritual_fragments`) ; `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm test` (`341/341`, `42/42` fichiers), `npm run build:overlay` et `cargo check` OK, 0 warning.

### Unification lookup snapshot `Forgemarks` & file `Pricer les non-pricés (N)` (Terminée)
- **Lookup snapshot unifié** (`packages/core/src/stash/stash-planner.ts`) : `lookupSnapshotUnitPriceExalted` réutilise désormais directement `matchParsedItemToExchange` du price-checker principal (résolution par nom et ID interne GGG/poe.ninja), corrigeant le cas `Sanguar Resin` (clé `crimson-copper` dans `exchangeCatalog`, catégorie `Forgemarks`, `8.75 ex`) ainsi que `Sanguar Thread` / `Sanguar Oil` et les gemmes Uncut avec niveau.
- **Commande dédiée `stash_price_unpriced` & `forceSearch: true`** (`apps/overlay/src-tauri/src/stash.rs`, `lib.rs`, `apps/overlay/src/services/stash-scanner-service.ts`, `StashWealthPanel.tsx`, `i18n/en.ts`, `i18n/fr.ts`) :
  - Bouton renommé **`Pricer les non-pricés (N)`** (EN : **`Price unpriced (N)`**).
  - Ajout de `selectUnpricedItemsForTrade2` (n'exclut pas les items non-rares comme `Djinn Barya` / `Inscribed Ultimatum`) et de la commande Tauri `stash_price_unpriced` lisant directement les items fusionnés depuis `groupSnapshots` (sans re-scanner les groupes ni blocage TTL), re-tentant d'abord le snapshot local puis dépilant via `runSearchLadder` avec **`forceSearch: true`**, catégorie normalisée et progression `1/N`, `2/N`…
- **Message UI propre** (`packages/core/src/pricing/price-estimator.ts`) : suppression de la mention CLI `(utilisez --force-search pour interroger Trade2)` au profit de `Absent des taux poe.ninja` / `cliquez sur « Chercher sur Trade2 » ci-dessous` (EN/FR).
- **Tests & vérifications** : `packages/core/test/stash/stash-scanner.test.ts` (`18` tests : `Sanguar Resin` / `crimson-copper` × `stackSize`, sélection `Djinn Barya` + `Inscribed Ultimatum` pour `forceSearch: true`) ; `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm test` (`343/343`, `42/42` fichiers), `npm run build:overlay` et `cargo check` OK, 0 warning.

### Fallback anonyme `POESESSID`, état `no-listings` & clés d'épreuve (Terminée)
- **Correction de la boucle `Session expirée` + fallback anonyme** (`packages/core/src/trade/trade-client.ts`, `search-ladder.ts`, `pricecheck-service.ts`, `SettingsDrawer.tsx`, `App.tsx`, `i18n/en.ts`, `i18n/fr.ts`) :
  - Jamais de déclenchement sur Cloudflare `403`, rate-limit `429`, ni sur une requête anonyme sans cookie.
  - Dès qu'un `POESESSID` envoyé est rejeté (`HTTP 401`, message d'invalidité de session, ou règle `Ip`-only sur `200`), `TradeClient` désactive immédiatement le cookie (`cookieDisabledForSession = true`), loggue le code HTTP exact via `onAuthExpired`, et retente en anonyme sans renvoyer le cookie expiré (les `400` complexité passent toujours par `SearchLadder` pour simplifier les filtres).
  - Ajout du bouton **`Repasser en anonyme`** / **`Switch to anonymous`** dans les Réglages (`pricecheckService.clearSessionCookie()`), réinitialisant immédiatement le client en mémoire et l'alerte UI.
- **État `no-listings`, relâchement des clés d'épreuve & visibilité d'erreurs** (`packages/core/src/stash/types.ts`, `stash-planner.ts`, `wealth-summary.ts`, `stash-scanner-service.ts`, `StashWealthPanel.tsx`, `styles.css`) :
  - Distinction explicite dans `CachedItemPrice.source` entre `'unpriced'` (à vérifier) et `'no-listings'` (vérifié sur Trade2 avec `0` offre : sort du compteur `non pricés` et de la file, affiché avec le badge discret **`Aucune offre`** / **`No listings`**).
  - Fallback automatique vers la base seule (`misc.area_level` / `type.ilvl` désactivés) pour `map.barya` / `map.ultimatum` lorsque la recherche exacte retourne `0` offre.
  - Progression en direct incluant le nom de l'item (`Évaluation Trade2 : 2/4 · Djinn Barya`) et affichage explicite de toute erreur HTTP/rate-limit/timeout dans la ligne de statut.
- **Tests & vérifications** : `packages/core/test/stash/stash-scanner.test.ts` (`19` tests) et `packages/core/test/auth-session.test.ts` (`7` tests : `403`/`429` sans faux `expired`, fallback anonyme `401` sans renvoyer le cookie expiré) ; `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm test` (`345/345`, `42/42` fichiers), `npm run build:overlay` et `cargo check` OK, 0 warning.

### Rate-limit monotone, statut groupe sans « 0 item » & auto-pricing des petits restes (Terminée)
- **Cooldown monotone et motif exact du palier bloquant** (`packages/core/src/net/rate-limiter.ts`, `packages/core/src/stash/types.ts`, `apps/overlay/src/services/stash-scanner-service.ts`, `apps/overlay/src/components/StashWealthPanel.tsx`, `i18n/en.ts`, `i18n/fr.ts`) :
  - Ajout de `RateLimitGuard.getWaitUntilUtilizationBelow(policies, maxUtilization)` retournant `{ waitMs, blockingLabel? }` calculé sur le timestamp réel de libération de la fenêtre glissante (+ `safetyMarginMs`), éliminant le rebond `4s -> 3s -> 2s -> 4s` dû à l'ancien `Math.max(3_000, limiterWait)`.
  - `waitForBackgroundSlot` dort proprement par tranches annulables jusqu'à `10_000 ms`, n'émet `resumeAtMs` que si la cible bouge de `> 1_500 ms` et transmet `pauseReasonLabel` (ex. `Rate-limit GGG (4/5 (10s)) : 8s…`).
- **Remplacement de `- 0 items` pendant la recherche** (`packages/core/src/trade/trade-client.ts`, `stash-scanner-service.ts`, `StashWealthPanel.tsx`, `i18n/en.ts`, `i18n/fr.ts`) :
  - Ajout de `onCategoryProgress(index, total, category)` sur `SearchPublicStashCategoriesOptions` et suppression de l'initialisation `groupItemsCount: 0`.
  - Tant qu'aucun item n'est revenu, l'UI affiche `(recherche…)` ou `(cat. X/Y…)` (`stash.progressGroupSearching` / `stash.progressGroupSearchingCat`), et n'affiche le compteur d'items qu'à partir de `groupItemsCount > 0`.
- **Auto-pricing des petits reliquats dans la foulée** (`apps/overlay/src/services/stash-scanner-service.ts`) :
  - Constante `AUTO_PRICE_UNPRICED_MAX_ITEMS = 15` : en fin de scan multi-groupes (`mode !== 'single'`), s'il reste entre `1` et `15` items non pricés, la file Trade2 (`runTrade2PricingQueue`) s'enchaîne automatiquement avant d'enregistrer l'historique et d'émettre `done`.
- **Tests & vérifications** : nouveau test unitaire de décroissance monotone dans `packages/core/test/rate-limiter.test.ts` (`17/17`) ; `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm test` (`346/346`, `42/42` fichiers) et `npm run build:overlay` OK (aucun fichier Rust modifié sur cette passe).

### Vues exclusives `Alt+W`, scan global 1-requête & arrêt immédiat sur HTTP 429 (Terminée)
- **Rendu strictement exclusif dans `App.tsx`** (`apps/overlay/src/App.tsx`) : ajout de `!stashOpen` sur le résultat pricecheck (`outcome-stack`), l'indicateur de chargement `isPricing && !outcome` et `errorBanner` (l'item reste conservé en mémoire pour revenir instantanément via `< Retour à <NomItem>` ou un second `Alt+W`, sans relancer de recherche).
- **Stratégie « 1 requête globale d'abord »** (`packages/core/src/stash/stash-groups.ts`, `stash/index.ts`, `packages/core/src/index.ts`, `apps/overlay/src/services/stash-scanner-service.ts`, `StashWealthPanel.tsx`, `i18n/en.ts`, `i18n/fr.ts`) :
  - Lors d'un scan normal (`mode !== 'single'`), exécute d'abord **1 seul** `POST /api/trade2/search` sans `category.option` (`partitionOnTruncate: false`).
  - Si `totalHits <= 100`, récupère les items par lots de 10 via `/fetch` et les répartit localement dans tous les groupes (`classifyStashItemGroup` / `partitionEntriesIntoGroupSnapshots`, couvrant `Rituel`, `Fragments`, `Runes`, `Maps`, `Devises`, `Équip.` sans jamais rater un onglet spécialisé).
  - Le découpage séquentiel par groupes Trade2 n'est activé que si `totalHits > 100` ou lors d'un refresh ciblé (`mode === 'single'`).
- **Zéro boucle d'auto-retry sur `HTTP 429` & `blockedUntil` monotone** (`packages/core/src/net/http-transport.ts`, `rate-limiter.ts`, `trade-client.ts`, `stash-scanner-service.ts`, `StashWealthPanel.tsx`) :
  - Option `skip429Retry` ajoutée sur `HttpRequest` / `TradeRequestOptions` (activée par défaut sur `searchPublicStashTab` et `searchPublicStashCategories`) : même sur un `Retry-After` court, `RateLimitGuard.wrapTransport` ne retente plus un `429` de fond.
  - `RateLimitGuard.getBlockedUntilMs(policies?)` expose l'horodatage exact de fin de blocage (`Retry-After` ou restriction de tier GGG, backoff conservateur `10 s` sur un `429` sans en-tête).
  - `StashScannerService` persiste immédiatement l'état rate-limit, arrête le scan ou la file `priceUnpriced` dès le premier `429` / `RateLimitExceededError` (plus de `continue;` vers le groupe suivant ni de sleep+retry), refuse de démarrer tant que `blockedUntil > now`, et affiche un compte à rebours monotone `1s` dans `StashWealthPanel`.
- **Tests & vérifications** : `packages/core/test/rate-limiter.test.ts` (`18/18` : `getBlockedUntilMs`, `skip429Retry`, `429` sans en-tête) et `packages/core/test/stash/stash-scanner.test.ts` (`21/21` : 1-requête globale + répartition `Rituel`/`Fragments`/`Runes`/`Maps`/`Équip.`, arrêt immédiat sur premier `429` sans groupe suivant).

### Suppression des chevauchements `STASH_SCAN_GROUPS`, sync stricte `X-Rate-Limit-*-State` & diagnostics `/search` / auth (Terminée)
- **Diagnostic live sur `%LOCALAPPDATA%\com.poe2pricecheck.overlay\stash-cache.json`** :
  - `runes` (`27` items) était en **doublon à 100 % (`27/27`)** de `currency` (`63` items) car la catégorie parent Trade2 `currency` englobe déjà `currency.socketable` et `currency.omen`.
  - Le run enregistré à `22:02:24Z` (`currency` puis `runes` +5,7s puis `ritual_fragments` +7,9s) correspondait à une ancienne boucle multi-groupes encore active côté app.
- **`STASH_SCAN_GROUPS` strictement disjoints & `buildDisjointSearchCategories`** (`packages/core/src/stash/types.ts`, `stash-groups.ts`, `stash/index.ts`, `packages/core/src/index.ts`, `stash-scanner-service.ts`) :
  - `runes.categories = []` (peuplé localement depuis `currency`, `currency.socketable` uniquement en refresh manuel `mode === 'single'`).
  - `currency.omen` retiré de `ritual_fragments` (déjà couvert par `currency`).
  - `buildDisjointSearchCategories` fusionne toutes les sous-catégories `map.*` en une seule requête `'map'` : même au-delà de `100` items, un fallback par défaut ne lance que **2** `/search` (`currency` + `map`) au lieu de `10`.
  - Logs explicites `[StashScan] globalSearch mode=... totalHits=... truncated=...` et motif exact de tout basculement multi-groupes.
- **Sync `X-Rate-Limit-*-State` & logs diagnostiques** (`packages/core/src/net/rate-limiter.ts`, `trade-client.ts`, `pricecheck-service.ts`, `stash-scanner-service.ts`) :
  - `getWaitUntilUtilizationBelow` impose désormais `effectiveMaxHits = Math.max(0, Math.min(tier.maxHits - 2, maxAllowedHits))` : attente proactive garantie dès `currentHits >= max - 1` sur toutes les fenêtres (courte, `60s`, `300s`), et blocage immédiat sur `activePenalty > 0`.
  - Espacement défensif `1 500 ms` entre requêtes `/search` du Stash Scanner.
  - Callback `onSearchDiagnostic` (zéro cookie) logguant `mode`, `status`, `X-Rate-Limit-Ip`, `X-Rate-Limit-Ip-State`, `totalHits` et `waitMs` ; `onAuthExpired` enrichi avec en-têtes diagnostiques et extrait de réponse (`<= 160` car.).
- **Audit persistance `POESESSID`** : `settings.rs`, `user-settings.ts`, `SettingsDrawer.tsx` et `pricecheck-service.ts` conservent bien `poeSessId` (`len=32` confirmé dans `user-settings.json`), et aucun `429` / `403` / timeout / erreur réseau ne le marque expiré ni ne l'efface.
- **Tests & vérifications** : `packages/core/test/rate-limiter.test.ts` (`19/19`) et `packages/core/test/stash/stash-scanner.test.ts` (`22/22`) ; `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm test` (`351/351`, `42/42` fichiers), `npm run build:overlay` et `cargo check` OK, 0 warning.

### Persistance immédiate rate-limit, stop sur `401`/`429`, `trade-debug.log` & `User-Agent` `1.9.0` (Terminée)
- **Diagnostic réel `%LOCALAPPDATA%\com.poe2pricecheck.overlay\cache\rate-limit-state.json`** (`8 238` octets) : `trade-search-request-limit` et `trade-fetch-request-limit` portaient déjà un blocage actif `retryAfterUntilMs` (`600 s`, jusqu'à `22:24:51Z`) avec `357` fetch sur `6 h` (`1000/21600s`) et `130` search sur `6 h`.
- **Persistance immédiate sur disque** (`packages/core/src/net/rate-limiter.ts`, `apps/overlay/src/services/pricecheck-service.ts`) :
  - Ajout du hook `RateLimitGuardOptions.onResponseRecorded`, déclenché instantanément sur chaque `HTTP 429`, `Retry-After` ou header `X-Rate-Limit-*-State`, appelant `persistRateLimitState()` dans `cache/rate-limit-state.json` (atomique) afin qu'un redémarrage conserve le blocage `retryAfterUntilMs` et affiche immédiatement `Pause XXXs` dans `FooterBar`.
- **Zéro retry aggravant sur `401` ou `429` dans le Stash Scanner** (`packages/core/src/trade/trade-client.ts`, `search-ladder.ts`, `stash-scanner-service.ts`) :
  - Option `disableAnonFallback: true` activée sur `searchPublicStashTab`, `searchPublicStashCategories` et `stash_price_unpriced` : sur `401` ou échec de session, marque la session expirée et **stoppe immédiatement** sans envoyer de requête anonyme filtrée sur `account`.
  - Vérification qu'aucun `useEffect`, timer ni démarrage ne lance `/api/trade2/search` en arrière-plan sans action explicite de l'utilisateur.
- **Journal HTTP `trade-debug.log` (JSONL, rotation `1 Mo`, zéro cookie)** (`apps/overlay/src-tauri/src/storage.rs`, `lib.rs`, `trade-client.ts`, `pricecheck-service.ts`, `SettingsDrawer.tsx`, `i18n/en.ts`, `i18n/fr.ts`) :
  - Commandes Rust `trade_log_append`, `trade_log_get_path` et `trade_log_open_dir`.
  - `TradeHttpDebugEntry` journalise `ts`, `source` (`pricecheck | stash-global | stash-group | stash-unpriced`), `endpoint`, `mode`, `hasAccountFilter`, `category`, `status`, `retryAfter`, `server`, `cfRay`, `xRateLimit*`, `total` (200 `/search`) et `bodyExcerpt` (`<= 200` car. si `status >= 400`).
  - Bouton **« Ouvrir le dossier des logs »** / **« Open logs folder »** ajouté dans Réglages > Avancé.
- **`User-Agent` constant & propre** (`apps/overlay/src-tauri/src/http.rs`) : porté à `OAuth poe2-local-pricecheck/1.9.0 (contact: kariamoss@users.noreply.github.com)` avec remplacement systématique si vide.
- **Tests & vérifications** : nouveau test `disableAnonFallback` + log JSONL sans cookie dans `packages/core/test/auth-session.test.ts` (`8/8`).

### Routage déterministe `Alt+W`/`Alt+E`, groupe `Uniques`, dédup `stash-group` & solveur Offres Live compact (Terminée)
- **Routage déterministe `Alt+W` / `Alt+E`** (`apps/overlay/src-tauri/src/lib.rs`, `apps/overlay/src/adapters/tauri-win32.ts`, `App.tsx`) :
  - État `OverlayState.active_view` + commande `set_active_view` synchronisée depuis `App.tsx`.
  - `Alt+W` masque et rend le focus au jeu si la fenêtre est déjà visible sur `stash` ; sinon force `active_view = "stash"` et émet `open-stash-wealth` **avant** `show_overlay_near` (zéro flash du dernier item, item conservé en mémoire pour `< Retour à ...`).
  - `Alt+E` force `active_view = "pricecheck"` et émet `force-view-pricecheck` (et remet à zéro `stashOpen`, `exchangeOpen`, `settingsOpen`, `recombinatorOpen` dès `item-captured`).
- **Groupe `Uniques` dédié & économie de quota Stash Scanner** (`packages/core/src/stash/types.ts`, `stash-groups.ts`, `stash/index.ts`, `core/src/index.ts`, `trade-client.ts`, `stash-scanner-service.ts`, `StashWealthPanel.tsx`, `SettingsDrawer.tsx`, `settings.rs`, `user-settings.ts`, `i18n/en.ts`, `i18n/fr.ts`) :
  - Ajout du groupe `uniques` (activé par défaut) : tout item `Unique` est classé dans `uniques` (hors du groupe `gear` désactivé) ; en fallback `> 100`, `buildDisjointSearchSpecs` émet **1 seul** `/search` filtré sur `type_filters.filters.rarity.option = "unique"`.
  - Indicateur `+{count} masqués` (`merged.hiddenItemsCount`) dans `StashWealthPanel` si des items déjà récupérés appartiennent à un groupe désactivé.
  - `skipFetchIfTruncated: true` sur `stash-global` : si `total > 100` ou `total > resultIds.length`, `0` batch `/fetch` n'est gaspillé avant le basculement vers `stash-group`.
  - Déduplication stricte `(category, rarity)` dans `searchPublicStashCategories` et 2e passe `asc` restreinte à `totalHits > 100` (supprime le doublon `currency` `total: 66` observé à `22:50:44` et `22:50:54` dans `trade-debug.log`).
- **Solveur entier compact Offres Live (`orderbook-ocr.ts`)** :
  - `findIntegerOrderInBand` cherche désormais le plus petit couple entier valide `(want, have)` strictement dans la bande utile (et plafonne les écarts trop serrés), éliminant les ordres `95:12` et `98:11` sur `Omen of Refreshment <-> Exalted Orb` : **`7:1`** (court terme, `qty=1`), **`10:2`** (`qty=10`), **`17:2`** (long terme, `qty=1` et `10`) avec `isRoundedMinUnit` et `roundingNote`.
- **Audit Exchange / Offres Live & `trade-debug.log`** (`packages/core/src/pricing/currency-exchange-client.ts`, `pricecheck-service.ts`) :
  - `CurrencyExchangeClient` interroge uniquement le CDN public `web.poecdn.com` (zéro `POESESSID`, jamais de `session_expired`), et journalise désormais aussi chaque appel dans `trade-debug.log` avec `source: "exchange"`.
- **Tests & vérifications** : `packages/core/test/orderbook-ocr.test.ts` (`20/20`, repro `Omen of Refreshment <-> Exalted Orb` `qty=1`/`10` + `Exalted <-> Vaal Orb` + `Exalted <-> Blacksmith's Whetstone`), `packages/core/test/stash/stash-scanner.test.ts` (`23/23`, `Uniques`, `skipFetchIfTruncated`, dédup `(category, rarity)` sans passe `asc` sur `total: 66`).

### Élimination de la rafale `Équip.`, espacement anti-WAF `5s`, `idsCount` & `authDowngradedReason` (Terminée)
- **Diagnostic réel `trade-debug.log` (`23:12:48`–`23:13:18`)** : `stash-global` (`total: 91`, `resultIds.length < 91`) avait déclenché `skipFetchIfTruncated` puis basculé sur `stash-group` en envoyant **8 `/search` avec `hasAccountFilter: true` en 29 s** (`currency` + 7 catégories `Équip.` : `weapon`, `armour`, `accessory`, `jewel`, `flask`, `gem`, `sanctum.relic`), provoquant un `429 Retry-After=600` Cloudflare hors `X-Rate-Limit-Ip-State` (`3:10, 8:60, 13:300`).
- **Max 1 `/search` par groupe en fallback + espacement `5 000 ms`** (`packages/core/src/stash/types.ts`, `stash-groups.ts`, `apps/overlay/src/services/stash-scanner-service.ts`) :
  - `gear` n'émet plus 7 requêtes : `buildDisjointSearchSpecs` émet uniquement `{ rarity: 'nonunique' }` (**1 appel** au lieu de 7, y compris en refresh manuel `mode === 'single'`).
  - Fallback `> 100` plafonné à **4 appels max** tous groupes confondus (`currency`, `map`, `rarity:unique`, `rarity:nonunique`).
  - `MIN_ACCOUNT_SEARCH_DELAY_MS = 5_000` imposé entre deux `/api/trade2/search` portant `hasAccountFilter: true` dans le Stash Scanner.
- **Diagnostics `trade-debug.log` & aide `POESESSID`** (`packages/core/src/trade/trade-client.ts`, `apps/overlay/src/i18n/en.ts`, `apps/overlay/src/i18n/fr.ts`) :
  - Ajout des champs `idsCount` (taille réelle de `result[]` sur `/search`) et `authDowngradedReason` (`missing-account-ratelimit-header`, `http-401`, `invalid-session-error`) dans `TradeHttpDebugEntry` (jamais le cookie).
  - Clarification EN/FR dans `settings.sessionHint` : copier `POESESSID` depuis `www.pathofexile.com` (et non `pathofexile2.com`).
- **Tests & vérifications** : `packages/core/test/stash/stash-scanner.test.ts` (`24/24` : court-circuit `total=91` avec `20` uniques en `1` `/search`, fallback `<= 1` `/search` par groupe dont `gear` = `rarity:nonunique`) et `packages/core/test/auth-session.test.ts` (`9/9` : `idsCount` + `authDowngradedReason`).

### Libellés de progression réels, delta historique par onglet & pricing local des Uniques (`poe2scout`) (Terminée)
- **Progression fidèle sans « 1 requête »** (`apps/overlay/src/components/StashWealthPanel.tsx`, `i18n/en.ts`, `i18n/fr.ts`) :
  - `/search` : `Analyse du coffre public…` (`Scanning public stash...`), `/fetch` : `Récupération des items (30/81)…` avec barre de progression dynamique lot par lot, fallback multi-groupes : `Scan par groupe (2/4 : Maps)…`.
- **Delta historique par onglet & sous-titre corrigé** (`packages/core/src/stash/types.ts`, `wealth-summary.ts`, `stash-groups.ts`, `StashWealthPanel.tsx`, `styles.css`, `i18n/en.ts`, `i18n/fr.ts`) :
  - `buildStashWealthSummary` calcule `deltaExalted` pour chaque entrée de `tabs[]` depuis `previousSnapshot.byTab` (insensible à la casse, `undefined` pour un nouvel onglet).
  - Le bandeau affiche le delta propre à l'onglet sélectionné et le sous-titre `27 items · Onglet Monney · Dernier scan : HH:MM`.
  - Chaque pilule d'onglet affiche un delta compact vert/rouge (`+X` / `-X`) dès `|deltaExalted| >= 1`.
- **Pricing instantané des Uniques standards via `poe2scout` (TTL `1 h`, `0` quota Trade2)** (`packages/core/src/data/unique-prices.ts`, `core/src/index.ts`, `stash-planner.ts`, `pricecheck-service.ts`, `stash-scanner-service.ts`) :
  - Vérification en direct : `poe.ninja` ne renvoie aucune table Unique PoE2 ; `https://api.poe2scout.com/poe2/Leagues/{league}/Uniques/ByCategory?category=...` (`accessory`, `armour`, `flask`, `jewel`, `map`, `weapon`, `sanctum`) expose directement `CurrentPrice` en Exalted Orbs.
  - Nouveau module pur `UniquePricesLoader` (`cache/unique-prices-<league>.json`, TTL `1 h`, repli silencieux sur cache périmé/vide).
  - `lookupUniquePriceExalted` normalise casse et apostrophes (`'` / `’`) avec priorité `name::typeLine` puis `name`. Les Uniques **corrompus** ou non référencés restent `unpriced` pour `Pricer les non-pricés`.
- **Tests & vérifications** : `packages/core/test/stash/stash-scanner.test.ts` (`26/26` : `deltaExalted` par onglet + nouvel onglet, pricing `Arakaali's Gift` / `Black Sun Crest` avec apostrophe courbe + exclusion Unique corrompu).

### Diagnostic plancher `1 ex` `poe2scout` & sync `Alt+E` / clic rapide sur ligne Patrimoine (Terminée)
- **Cause racine prouvée en direct sur `api.poe2scout.com`** : sur `515` Uniques en cache, **`303` (`59 %`)** avaient `CurrentPrice === 1` et **`0` item** sous `1 ex` (`MIN PRICE: 1`, `BELOW 1: 0`) — `poe2scout` renvoie lui-même un plancher entier `1 ex` (y compris sur `/Items/{itemId}` pour `The Blood Thorn`, et des oscillations entières `3→2→2→1→4→1` sur `Sanguis Heroum`).
- **Correction honnête & préservation des décimales** (`packages/core/src/data/unique-prices.ts`, `stash-planner.ts`, `wealth-summary.ts`, `core/src/index.ts`) :
  - Ajout de `isSubExaltedFloor?: boolean` sur `UniquePriceEntry` (uniquement lorsque `poe2scout` renvoie exactement `1`) et export de `lookupUniquePriceEntry`.
  - Les valeurs décimales (`0.2 ex`, `3.2 ex`, etc.) sont conservées intégralement sans plancher ni arrondi entier.
  - Les entrées au plancher ambigu `poe2scout` (`isSubExaltedFloor: true`) s'affichent désormais **`<= 1 ex`** avec confiance basse (`35`) au lieu d'un faux `1 ex` ferme.
- **Sync `Alt+E` → `stash-cache.json` & bouton loupe par ligne** (`apps/overlay/src/services/stash-scanner-service.ts`, `App.tsx`, `StashWealthPanel.tsx`, `styles.css`, `i18n/en.ts`, `i18n/fr.ts`) :
  - `updateFromTrade2Estimate` met automatiquement à jour le prix exact (`source: 'trade2'`) dans `stash-cache.json` lorsqu'un `Alt+E` vérifie un Unique standard présent dans le stash (`name + typeLine`).
  - Bouton discret loupe sur chaque ligne `Unique` / `Rare` / `unpriced` (`priceSingleItemById`) pour vérifier son prix exact sur Trade2 en 1 clic.
- **Tests & vérifications** : `packages/core/test/stash/stash-scanner.test.ts` (`27/27` : `The Blood Thorn` `0.2 ex`, `Sanguis Heroum` `3.2 ex`, `Birthright Buckle` plancher `<= 1 ex` / conf. `35`).

### Simplification Vue Patrimoine, recalcul `snapshot` à la volée (`<= 1 ex`) & nettoyage Réglages (Terminée)
- **Vue Patrimoine simplifiée** (`apps/overlay/src/components/StashWealthPanel.tsx`, `apps/overlay/src/App.tsx`, `apps/overlay/src/services/stash-scanner-service.ts`) :
  - Remplacement du duo `Scanner` / `Tout rescan` par un seul bouton **`Scanner`** (`mode: 'all'`, `forceRefresh: true`, aucun saut silencieux `< 15 min` lié au TTL) + `Annuler` pendant le scan.
  - Suppression complète de la rangée des 6 pilules de groupes (`Devises`, `Runes`, `Rituel & Frag.`, `Maps`, `Uniques`, `Équip.`) : seule la barre des vrais onglets publics détectés (`Tous`, `Monney`, `Runes`, `Essences`, `Maps #1`, `Unique`, etc.) reste affichée.
  - Toute ancienne sélection partielle `enabledGroups` sauvegardée est ignorée lors des scans et fusions standards (`ALL_STASH_GROUP_IDS`).
  - Garde-fou `stash-history.json` : aucun point n'est enregistré lors d'un scan partiel (`mode === 'single'`), tronqué (`truncated`), avec erreur de groupe (`hasGroupError`) ou annulé (`signal.aborted`).
- **Affichage effectif de `<= 1 ex` & recalcul `source: 'snapshot'` à la volée** (`packages/core/src/stash/types.ts`, `stash-planner.ts`, `wealth-summary.ts`, `StashWealthPanel.tsx`, `styles.css`, `i18n/en.ts`, `i18n/fr.ts`) :
  - `planStashPricing` ne réutilise le cache persistant `stash-cache.json` que pour `source: 'trade2'` et `source: 'no-listings'` (plus jamais pour `source: 'snapshot'`, recalculé gratuitement à chaque ouverture/scan via `recomputeLocalSnapshotPrices`). Le fallback frais hors Trade2 est restreint à `source: 'unpriced'`.
  - Propagation de `isSubExaltedFloor` sur `CachedItemPrice`, `StashWealthRow` (y compris lorsqu'on regroupe des piles identiques) et `StashTabWealthSummary` (`pricedCount > 0 && floorPricedCount === pricedCount`).
  - Rendu explicite `<= 1 ex` atténué/italique (`.stash-row-floor` + tooltip `stash.subExFloorTooltip`) et préfixe `<= ` sur les totaux d'onglet/bandeau lorsque tous les items pricés du périmètre sont au plancher `poe2scout`.
- **Nettoyage des Réglages** (`apps/overlay/src/components/SettingsDrawer.tsx`) :
  - Suppression des contrôles et états locaux `stashFreshnessMinutes` et `stashEnabledGroups` ; la section Stash conserve uniquement le compte PoE2 (`Pseudo#1234`), le seuil bas prix, le raccourci Patrimoine et l'option `Ignorer les items déjà pricés manuellement`.
- **Tests & vérifications** : `packages/core/test/stash/stash-scanner.test.ts` (`29/29` : réévaluation d'anciennes entrées `source: 'snapshot'` `1 ex` en `<= 1 ex` avec préservation de `source: 'trade2'` `3 ex`, regroupement de piles floor avec `<= `, marquage `tab.isSubExaltedFloor`, et sélection systématique de tous les groupes en scan standard). `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm test` (`42/42` fichiers, `361/361` tests), `npm run build:overlay` et `cargo check` OK, 0 warning.

### Hydratation dynamique `isSubExaltedFloor` sur caches `unique-prices` & bouton `Vérifier sur Trade2` (Terminée)
- **Cause racine exacte du `1 ex` persistant après `01:14`** : le cache disque `%LOCALAPPDATA%\com.poe2pricecheck.overlay\cache\unique-prices-conquerors-of-wraeclast.json` (généré à `23:52:52Z`, encore frais dans le TTL `1 h`) contenait des entrées `priceExalted: 1` **sans** champ `isSubExaltedFloor`, et `UniquePricesLoader.load()` les réhydratait telles quelles.
- **Vérification live `poe.ninja` PoE2** : confirmé que `poe.ninja` ne expose **aucune** table Unique PoE2 exploitable sur `Conquerors of Wraeclast` ni `Standard` (`/poe2/api/economy/exchange/current/overview?type=Unique*` renvoie `lines: []`, `/poe2/api/economy/stash/current/item/overview` et `/api/data/itemoverview` renvoient `404`, et les pages web `/poe2/economy/.../unique-weapons` ne servent que le shell SPA). `poe2scout` reste donc la source snapshot pour les Uniques.
- **Hydratation dynamique & schéma `v2`** (`packages/core/src/data/unique-prices.ts`, `packages/core/src/index.ts`) :
  - Ajout de `UNIQUE_PRICES_SCHEMA_VERSION = 2`, `normalizeUniquePriceEntry` et `hydrateUniquePricesSnapshot`.
  - `isSubExaltedFloor: true` est désormais recalculé **dynamiquement** à la lecture de tout cache (`cache`, `stale-cache`, `poe2scout`) et dans `lookupUniquePriceEntry` dès que `priceExalted === 1` (et `isSubExaltedFloor === undefined`).
- **Vérification Trade2 en 1 clic sur les Uniques ambigus** (`apps/overlay/src/services/stash-scanner-service.ts`, `StashWealthPanel.tsx`, `i18n/en.ts`, `i18n/fr.ts`) :
  - Ajout de `priceFloorItemsInTab` et du bouton **`Vérifier sur Trade2 (N)`** / **`Verify on Trade2 (N)`** dans tout onglet contenant des items au plancher `<= 1 ex` (en plus de la loupe individuelle par ligne, avec respect strict du rate limiter GGG et arrêt immédiat sur `429`/`401`).
  - `priceSingleItemById` lit désormais les items depuis `mergeGroupSnapshots` (avec fallback `lastSnapshot`) et surface proprement un éventuel `429` avec `resumeAtMs`.
- **Tests & vérifications** : `packages/core/test/stash/stash-scanner.test.ts` (`30/30` : hydratation d'un ancien cache `unique-prices` sans `isSubExaltedFloor` produisant `<= 1 ex` et `tab.isSubExaltedFloor: true` de bout en bout, puis écrasement immédiat par de vrais prix `source: 'trade2'` `0.2 ex` / `3 ex`). `npm run build:core`, `npm run typecheck`, `npm test` (`42/42` fichiers, `362/362` tests), `npm run build:overlay` et `cargo check` OK, 0 warning.

### Correctif plafond GGG `50` IDs par `/search` (Divines manquantes dans `Monney`) (Terminée)
- **Cause racine prouvée dans `trade-debug.log` (`00:20:58Z`–`00:21:33Z`)** : l'API Trade2 limite `result[]` à **`50` IDs par requête `/search`** même lorsque `total <= 100` (`stash-global`: `total=92, idsCount=50` ; `currency`: `total=68, idsCount=50` ; `nonunique`: `total=72, idsCount=50`). La 2e passe `indexed: "asc"` n'étant déclenchée que pour `total > 100`, les `18` items les plus anciens de `currency` (dont les **`4 Divine Orb`** de `Monney`) étaient silencieusement ignorés, produisant un faux `-1221 ex`.
- **Correctif** (`packages/core/src/trade/trade-client.ts`, `apps/overlay/src/services/stash-scanner-service.ts`) :
  - `searchPublicStashTab` accepte `allowAscPass: true` (activé par le Stash Scanner) : dès que `totalHits <= 100` et `totalHits > resultIds.length`, lance **une** passe `indexed: "asc"` (avec espacement `5 s`), couvrant `92/92` items en **2 `/search`** au lieu de `5` appels de groupes.
  - `searchPublicStashCategories` lance désormais la 2e passe `asc` dès que `totalHits > resultIds.length && (resultIds.length >= 50 || totalHits > 100)` (couvre `currency` `total=68, idsCount=50` à `100 %`).
- **Tests & vérifications** : `packages/core/test/stash/stash-scanner.test.ts` (`31/31` : repro exacte `total=92 / desc=50` et `currency total=68 / desc=50` avec `Divine Orb x4` côté `asc`). `npm run build:core`, `npm run typecheck`, `npm test` (`42/42` fichiers, `363/363` tests), `npm run build:overlay` et `cargo check` OK, 0 warning.

### TTL différencié `stash-cache.json` : `7 j` (`< 2 ex` / `no-listings`) vs `24 h` (`>= 2 ex`) (Terminée)
- **Implémentation** (`packages/core/src/stash/types.ts`, `stash-planner.ts`, `stash/index.ts`, `core/src/index.ts`, `apps/overlay/src/services/stash-scanner-service.ts`) :
  - Ajout de `DEFAULT_STASH_LOW_VALUE_TTL_MS = 7 * 24 * 60 * 60 * 1000`, `STASH_LOW_VALUE_TTL_THRESHOLD_EX = 2` et de `resolveTrade2PriceTtlMs(source, unitExalted)`.
  - `staleAfterMs` est fixé à **`7 j`** pour `source: 'no-listings'` et `source: 'trade2'` avec `unitExalted < 2`, et **`24 h`** pour `source: 'trade2'` avec `unitExalted >= 2` (y compris dans `runTrade2PricingQueue` et `updateFromTrade2Estimate`).
  - `isCachedPriceFresh(cached, now, stackSize)` applique également la règle dynamiquement aux anciennes entrées `stash-cache.json` encore stockées avec `staleAfterMs: 24 h`, tout en préservant les TTL personnalisés.
  - Les entrées `source: 'snapshot'` restent recalculées à la volée, et la loupe individuelle (`priceSingleItemById`) ainsi qu'`Alt+E` contournent toujours le TTL.
- **Tests & vérifications** : `packages/core/test/stash/stash-scanner.test.ts` (`32/32` : `< 2 ex` et `no-listings` valides à `5 j` / expirés après `7 j`, `4 ex` expiré à `30 h`). `npm run build:core`, `npm run typecheck`, `npm test` (`42/42` fichiers, `364/364` tests), `npm run build:overlay` et `cargo check` OK, 0 warning.

### Optimiseur de patrimoine Currency — Moteur pur, onglet Patrimoine & pont Offres Live (Terminée)
- **Moteur pur (`packages/core/src/stash/currency-optimizer.ts`, exporté via `stash/index.ts` et `index.ts`)** :
  - `tsconfig.pure.json` intact (`types: []`, zéro dépendance Node/DOM, 0 requête Trade2 supplémentaire).
  - 3 profils de réserves de farm (`'light-farm' | 'active-craft' | 'max-liquidation'`) avec protection permanente de la `Divine Orb` (`Infinity`, non contournable via `reserveOverrides` ni `max-liquidation`), surcharges persistées (`reserveOverrides`, `ignoredItems`, `minTradeExalted: 15`, `holdRisingThresholdPct: 15`).
  - `buildCurrencyOptimizationPlan(summary, snapshotRates, config, options)` : agrège les quantités échangeables chez Ange sur tous les onglets publics (excluant Uniques, Waystones, clés d'épreuve et items hors catalogue), réutilise `analyzeCurrencyItem` / `computeCurrencyYield` / `DEFAULT_GOLD_FEE_CONFIG` pour `estimatedGold`, `exPer1kGold`, `trend7dVsDivPct` et `liquidityTier`, détecte `'hold-rising'` (`>= +15 %` vs Div décoché par défaut), calcule la sélection Pareto par défaut (`max 6` ou `>= 80 %` de l'excédent liquidable) et la consolidation finale en `Divine Orb` (`convertableDivines`, `exaltedToConvertForDivines`, `remainingExaltedAfterDiv`, `nextDivineProgressPct`) en combinant `selectedExalted` + `spareExaltedInStock`.
  - Helper pur `summarizeOptimizationSelection(plan, selectedKeys)` pour recalculer le bandeau Pareto en temps réel.
- **Persistance légère (`apps/overlay/src/services/user-settings.ts`)** :
  - Ajout de `optimizerConfig` (`profile`, `minTradeExalted`, `holdRisingThresholdPct`, `reserveOverrides`, `ignoredItems`) sanitisé via `sanitizeCurrencyOptimizerConfig` avec valeurs par défaut automatiques pour les anciennes configs (conservé automatiquement côté Rust via `PersistedUserSettings.extra`).
- **UI Patrimoine & Pont 1-clic vers Offres Live (`StashWealthPanel.tsx`, `CurrencyOptimizerTab.tsx`, `CurrencyExchangePanel.tsx`, `App.tsx`, `styles.css`, `i18n/en.ts`, `i18n/fr.ts`)** :
  - Sélecteur à 2 onglets en haut de la vue Patrimoine (`Alt+W`) : **`Inventaire`** | **`Optimiseur`** (aucun bouton ajouté dans `HeaderBar`).
  - Bandeau de synthèse Pareto (`+X ex` / `+Y div`, `% de l'excédent capté`, Gold estimé, encart `Consolidation` ou jauge `% d'une Divine`), contrôles compacts (profil, seuil `10/15/25/50 ex`, `Réinitialiser réserves`), lignes cochables avec stepper `Garder`, bouton `Ignorer`, badges tendance 7j vs Div / liquidité / cible (`-> ex` ou `-> div`) et section pliable **En hausse / Ignorés / Sous le seuil**.
  - Pont 1-clic **`Offres Live`** pré-remplissant `CurrencyExchangePanel` dans le sens de vente (`J'ai` = excédent, `Je veux` = `Exalted Orb` / `Divine Orb`, quantité = `excessQty`) avec retour direct **`Retour à l'Optimiseur`**.
- **Tests & vérifications** :
  - `packages/core/test/stash/currency-optimizer.test.ts` (`5` tests : profils + overrides + protection permanente `Divine Orb` + agrégation multi-onglets, exclusions Uniques/Waystones/clés/hors-Ange, `'hold-rising'` `Sanguar Resin` `+79 %`, sélection Pareto `>= 80 %` + `minTradeExalted`, consolidation finale en `Divine Orb`).
  - `apps/overlay/test/user-settings.test.ts` (`10/10` : rétro-compatibilité et sanitisation `optimizerConfig`).
  - `npm run build:core` OK, `npm run typecheck` (`tsconfig.pure.json` intact) OK, `npm test` (`43/43` fichiers, `370/370` tests, parité i18n EN/FR & zéro glyphe interdit Fontin/emoji) OK, `npm run build:overlay` OK, `cargo check --manifest-path apps/overlay/src-tauri/Cargo.toml` OK.

### Routage pivot `Chaos` vs `Exalt` -> `Divine`, dédoublonnement retour & polish Fontin (Terminée)
- **Pivot optimal vers `Divine Orb` & zéro rétrogradation `Chaos -> Exalt`** (`packages/core/src/stash/currency-optimizer.ts`, `stash/index.ts`, `core/src/index.ts`) :
  - `buildCurrencyOptimizationPlan` accepte désormais `options.exchangeSnapshot` et évalue le meilleur pivot `preferredBridge: 'Chaos Orb' | 'Exalted Orb'` avec les mêmes données de paires GGG (`buildExchangePairKey`) + frais Gold (`DEFAULT_GOLD_FEE_CONFIG`).
  - Quand `Chaos -> Divine` bat `Exalt -> Divine` net de Gold, `Chaos Orb` n'est **jamais** proposé à la vente contre `Exalted Orb` : si l'excédent atteint `>= divInChaos`, il cible directement `Divine Orb` ; sinon il reste conservé comme apport direct `spareChaosInStock` (`0` Gold intermédiaire).
  - Cible optimale par ligne (`targetCurrency`: `'Divine Orb' | 'Chaos Orb' | 'Exalted Orb'`) selon la liquidité réelle de la paire `item -> Chaos` vs `item -> Exalted` (repli propre sur `Exalted Orb` si non liquide en `Chaos`).
  - Consolidation multi-devises incluant le coût Gold réel de l'étape finale (`salesGold + consolidationGold` dans `selectedGold`, `totalChaosAvailable`, `totalExaltedPool`, `chaosToConvertForDivines`, `exToChaosNeeded`).
- **Pont `Currency Exchange`, bouton retour unique & typographie Fontin** (`CurrencyOptimizerTab.tsx`, `StashWealthPanel.tsx`, `App.tsx`, `i18n/en.ts`, `i18n/fr.ts`) :
  - Passage de `exchangeSnapshot` à `StashWealthPanel` / `CurrencyOptimizerTab` et pré-remplissage de `Je veux` avec la vraie `targetCurrencyId` (`chaos`, `exalted` ou `divine`).
  - Suppression du bouton retour en double dans `CurrencyExchangePanel` (seul le lien discret `< Retour à ...` sous le titre dans `HeaderBar` est conservé).
  - Suppression des `~` ambigus en police Fontin devant les montants Gold/ex, accords singulier/pluriel propres EN/FR (`1 vente` / `5 ventes`, `+1 div sécurisée` / `+2 div sécurisées`), et masquage des notes `dont 0 ex/chaos déjà en stock`.
- **Tests & vérifications** : `packages/core/test/stash/currency-optimizer.test.ts` (`7/7` : repro `1 div = 22.7 chaos = 380 ex`, `Chaos` non dégradé vers `Exalt`, `Chaos -> Divine` direct si excédent `>= 22.7`, `Armourer's Scrap -> Chaos` vs `Essence of Abrasion -> Exalt`, consolidation `11 + 12 = 23 chaos -> 1 div` avec `consolidationGold` inclus). `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm test` (`43/43` fichiers, `372/372` tests), `npm run build:overlay` et `cargo check` OK.

### Optimiseur Currency v2 — Architecture portefeuille 2 blocs & protection d'arrondi (Terminée)
- **Moteur pur (`packages/core/src/stash/currency-optimizer.ts`, exporté via `stash/index.ts` et `index.ts`)** :
  - `tsconfig.pure.json` intact (`types: []`, zéro dépendance Node/DOM).
  - Suppression complète de la sélection artificielle Pareto 80 % : **Bloc 1 (Purge)** retient toutes les piles échangeables au-dessus des réserves de farm qui stagnent ou s'érodent (`trend7dVsDivPct < holdRisingThresholdPct`, défaut `+15%`, excédent `>= minTradeExalted`), en excluant toujours `Divine Orb` ainsi que `Chaos Orb` quand Chaos est le meilleur pivot ou en hausse.
  - **Protection contre la perte d'arrondi entier (`Math.floor` sur `Chaos Orb` / `Divine Orb`)** : si `roundingLossPct > 12%` (ex. `Artificer's Orb x28` ≈ `1.96 chaos`), essaie d'abord d'ajuster `sellQty` à la baisse vers le multiple entier propre (`15 -> 1 chaos`, `13` laissés en stock) uniquement si la valeur reste `>= minTradeExalted` ; sinon bascule proprement vers `Exalted Orb` sans perte.
  - **Balayage final `Exalted Orb`** (`exaltedSweep`, clé `__exalted_sweep__`) : convertit l'excédent d'Exalts en stock + les produits `-> ex` du Bloc 1 vers `Chaos Orb` (ou `Divine Orb`) dès `>= minTradeExalted`.
  - Support optionnel d'`actualProceedsOverrides` (`{ currency, amount, done }`) et helper pur `computeOptimizationBlocks` recalculant immédiatement le balayage, la jauge de portefeuille et le Bloc 2 selon les montants réellement reçus chez Ange.
  - **Bloc 2 (Réallocation de portefeuille)** : ajout de `divineTargetPct` (défaut `50`, réglable `40 / 50 / 60 / 70 %`). Calcule la répartition investissable hors réserves de farm (`Socle Divine`, `Croissance conservée`, `Cash disponible`). Sous la cible, renforce d'abord la Divine (ou stationne en tampon `Chaos Orb` si `< 1 div`). À ou au-dessus de la cible, n'achète plus de Divine et répartit le cash sur `2–3` devises liquides (`H`/`M` strictement, `L` exclues) à tendance 7j positive (`resolveCurrencyPrior` réutilisé, `early_erosion`/shards/gemmes Uncut `< 19` exclus, plafond `48–50 %` par ligne, ratio Gold vérifié), avec repli explicite en `Chaos Orb` si aucun candidat valide n'existe.
- **UI 2 blocs, persistance & pont 1-clic vente/achat (`CurrencyOptimizerTab.tsx`, `styles.css`, `i18n/en.ts`, `i18n/fr.ts`)** :
  - Persistance rétrocompatible de `optimizerConfig.divineTargetPct` (défaut `50`).
  - Jauge de portefeuille empilée en tête (`Socle Divine` + marqueur cible / `Croissance conservée` / `Cash à placer` / `Réserves de farm` séparées), contrôles compacts (`Profil`, `Seuil`, `Divine 40/50/60/70%`).
  - **BLOC 1 — PURGE** avec cases à cocher, stepper `Garder`, champ éditable `Reçu` recalculant le Bloc 2 en temps réel, notes de protection d'arrondi, ligne finale de balayage `Exalted -> Chaos`, et bouton `Offres Live` (mode vente).
  - **BLOC 2 — RÉALLOCATION DU CASH** avec décision explicite, badges rôle (`Socle`/`Croissance`/`Tampon`), liquidité `H`/`M`, part `%`, motif 7j + signal long terme, et bouton `Offres Live` pré-rempli en mode **achat** (`J'ai = Chaos/Exalt`, `Je veux = actif cible`, `Qté = montant alloué`, retour `< Retour à l'Optimiseur`).
  - Zéro emoji système, zéro glyphe absent de Fontin, zéro `~` devant les nombres, parité i18n EN/FR stricte.
- **Tests & vérifications** :
  - `packages/core/test/stash/currency-optimizer.test.ts` (`9/9` : zéro perte d'arrondi sur `Artificer's Orb x28` -> `15 -> 1 chaos` ou bascule `Exalted`, balayage `Exalted -> Chaos`, cap `divineTargetPct = 50` avec `2–3` candidats `H`/`M` et exclusion stricte de `L`, renforcement Divine / tampon Chaos sous la cible, recalcul temps réel via `actualProceedsOverrides`, suppression de la coupure Pareto 80 %).
  - `apps/overlay/test/user-settings.test.ts` (`10/10` : sanitisation et rétrocompatibilité `divineTargetPct`).
  - `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm test` (`43/43` fichiers, `374/374` tests), `npm run build:overlay` et `cargo check` OK (0 warning).

### Optimiseur Currency v2.1 — Fenêtre agrandie `Alt+W`, grille alignée, seuil `+5 %` & Bloc 2 anti-FOMO (Terminée)
- **Redimensionnement automatique par vue** (`apps/overlay/src-tauri/src/lib.rs`, `apps/overlay/src/App.tsx`, `styles.css`) :
  - `MAX_OVERLAY_HEIGHT_RATIO` porté à **`0.90`** pour afficher confortablement la vue Patrimoine en 1080p/1440p.
  - À l'ouverture de `stash` (`Alt+W`), redimensionnement auto vers **`840 px`** de large × jusqu'à **`800 px`** de haut (borné à 90 % de l'écran actif), avec préservation d'un éventuel redimensionnement manuel à la souris pendant la session ; `exchange` passe à `680 px`, et le retour sur `pricecheck` (`Alt+E`) restaure le gabarit compact `600 px`.
  - Hauteur max de `.opt-rows-list` / `.stash-rows-list` passée de `21rem` à `calc(90vh - 14.5rem)` / `calc(90vh - 14rem)`.
- **Grille horizontale alignée & contrôles explicites** (`CurrencyOptimizerTab.tsx`, `styles.css`, `i18n/en.ts`, `i18n/fr.ts`) :
  - Grilles CSS alignées pour le **Bloc 1** (`.opt-grid-purge`, 6 colonnes alignées incluant le balayage final d'Exalts) et le **Bloc 2** (`.opt-grid-buy`, 4 colonnes).
  - Contrôles renommés avec tooltips : **`Vente min.`** / `Min trade` (`10 ex`, `15 ex`, `25 ex`, `50 ex`) et **`Plafond Divine`** / `Divine cap` (`40%`, `50%`, `60%`, `70%`).
  - Accords singulier/pluriel propres EN/FR (fini les `devise(s) montante(s)` / `actif(s) liquide(s)`).
- **Protection haussière `+5 %` & calibrage Bloc 2** (`packages/core/src/stash/currency-optimizer.ts`, `stash/index.ts`, `core/src/index.ts`, `user-settings.ts`) :
  - `DEFAULT_CURRENCY_OPTIMIZER_HOLD_RISING_PCT` abaissé à **`5`** (avec migration unique `configVersion: 2` de l'ancien défaut non versionné `15 -> 5` sans écraser les overrides explicites).
  - Les actifs entre **`+2 %` et `+5 %`** restent visibles dans le Bloc 1 mais **décochés par défaut** (`slightlyPositive: true`, badge discret `Décoché` / `Unchecked`).
  - **Ordres entiers stricts** dans le Bloc 2 (`payAmount >= 1` et `estimatedReceiveQty >= 1` entiers ; un candidat est sauté si le budget ne permet pas d'acheter `1` unité entière).
  - **Anti-FOMO & diversification par famille** (`resolveGrowthFamilyKey`) : forte priorité aux réserves long terme (`excellent_store: 52`, `good_store: 45` vs `meta_dependent: 10`), zone optimale `+10..+80 %`, plafond `+80..+120 %`, décote de prudence au-delà de `+120 %` (`(pic récent)`), et **max 1 seul actif par famille** (ex. jamais 2 Catalysts en même temps).
  - **Transparence `Chaos Orb` excédentaires** : option `includeSpareChaos` (défaut `true`) exposée via une case à cocher dans l'en-tête du Bloc 2 (`Inclure mes X chaos excédentaires`) ; décochée, les Chaos excédentaires passent explicitement dans `Croissance conservée` (`heldSpareChaosUnits`, mention `dont X chaos en stock conservés`).
- **Tests & vérifications** :
  - `packages/core/test/stash/currency-optimizer.test.ts` (`11/11` : `+6.8%` / `+11%` / `+14%` hors Bloc 1 Purge, `+3.5%` décoché par défaut, ordres entiers stricts, max 1 actif par famille, `good_store` devant un pic `+250%` `meta_dependent`, toggle `includeSpareChaos`).
  - `apps/overlay/test/user-settings.test.ts` (`10/10` : migration unique `15 -> 5` et `configVersion: 2`).
  - `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm run build:overlay` et `cargo check` OK (0 warning).
  - `npm test` : `42/43` fichiers (`375/376` tests passés), dont `currency-optimizer.test.ts` (`11/11`), `user-settings.test.ts` (`10/10`) et `i18n.test.ts` (`7/7`) ; 1 échec préexistant lié à la date figée `2026-12-14` dans `packages/core/test/meta-calibrator.test.ts` (> 14 j).

### Alignement PoE2 (`JE VEUX | J'AI`), `qtySide: 'have'` & pont Optimiseur -> `OFFRES LIVE` (Terminée)
- **Orientation alignée sur le jeu** (`apps/overlay/src/components/CurrencyExchangePanel.tsx`) : inversion de la barre `Échanges` pour afficher **`JE VEUX` à gauche** et **`J'AI` à droite** (comme PoE2 et `OFFRES LIVE`), avec bouton d'inversion centrale conservé et rappel de la devise dans `Qté (<devise>)`.
- **Mode `À vendre (J'ai)` | `Voulue (Je veux)` dans `OFFRES LIVE`** (`packages/core/src/pricing/orderbook-ocr.ts`, `core/src/index.ts`, `OrderbookCard.tsx`, `styles.css`, `i18n/en.ts`, `i18n/fr.ts`) :
  - Support de `qtySide: 'want' | 'have'` (`simulateInstantFillFromHave`, `findIntegerOrderInBandForHave`, défaut `'want'` inchangé pour `Alt+E` sans contexte).
  - Pour `qtySide: 'have'` (ex. vendre `23 Blacksmith's Whetstone` contre `Chaos Orb`, `AVAILABLE 1:14.80`, `COMPETING 1:13 / 1:9`), les 3 stratégies produisent des couples entiers réalistes **`haveQty <= 23`** (`1:15` direct, `1:14` court terme, `2:19` long terme) sans jamais exploser vers `23 -> 342`.
  - Export de `reorientOrderbook` inversant proprement `I WANT <-> I HAVE` et `AVAILABLE <-> COMPETING` quand la paire scannée chez Ange est en sens inverse.
- **Pont direct Optimiseur -> `OFFRES LIVE` & validation rapide** (`CurrencyOptimizerTab.tsx`, `StashWealthPanel.tsx`, `OrderbookCard.tsx`, `App.tsx`) :
  - Clic sur `Offres Live` depuis le Bloc 1 (y compris le balayage final d'Exalts) ou le Bloc 2 ouvre désormais la vraie vue **`OFFRES LIVE`** avec `optimizerContext` (`qtySide: 'have'`, quantité exacte à vendre/dépenser).
  - État `actualProceedsOverrides` remonté dans `App.tsx` : bandeau compact `< Retour à l'Optimiseur` + action + (Bloc 1) champ **`Reçu`** pré-rempli et bouton **`Valider & retour`** mettant à jour le Bloc 2 en direct.
  - Bouton secondaire `Comparer dans Échanges` conservé en bas d'`OFFRES LIVE`.
- **`Alt+E` intelligent avec `optimizerContext`** (`App.tsx`) :
  - Quand `Alt+E` scanne la **même paire** (dans le même sens ou inversée via `reorientOrderbook`) depuis `OFFRES LIVE` avec un `optimizerContext` actif, conserve le contexte, `qtySide`, la quantité et `< Retour à l'Optimiseur`, rafraîchit uniquement `AVAILABLE`/`COMPETING` et affiche **`Carnet mis à jour HH:MM:SS`**.
  - Quand `Alt+E` scanne une autre paire chez Ange, affiche la nouvelle paire tout en gardant le retour possible ; un `Alt+E` sur un objet d'équipement classique réinitialise proprement le contexte et ouvre `pricecheck`.
- **Tests & vérifications** :
  - `packages/core/test/orderbook-ocr.test.ts` (`21/21` : cas réel `want = Chaos Orb`, `have = Blacksmith's Whetstone`, `qty = 23`, `qtySide: 'have'`, `reorientOrderbook`, non-régression `Omen of Refreshment <-> Exalted Orb` `7:1` / `10:2` / `17:2`).
  - `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm run build:overlay` et `cargo check` OK (0 warning) ; `npm test` `42/43` (`376/377` tests passés, seul l'échec préexistant `meta-calibrator.test.ts` `2026-12-14` reste).

### Simplification visuelle `OFFRES LIVE` & validation réelle `Valider à ce prix` (Terminée)
- **Bouton `Valider à ce prix` par carte** (`OrderbookCard.tsx`, `App.tsx`, `user-settings.ts`, `i18n/en.ts`, `i18n/fr.ts`) :
  - Visible uniquement lorsque `optimizerContext` est actif (mis en avant sur la carte `Conseillé`, discret sur les deux autres, masqué hors Optimiseur).
  - Enregistre l'exécution réelle complète (`actualSoldQty`, `actualReceivedQty`, `receivedCurrency`, `paidCurrency`, `goldSpent`, `selectedTier: 'direct' | 'short' | 'long'`, `timestamp`, `done: true`) dans `settings.actualProceedsOverrides` (persisté dans `user-settings.json` via `extra`) puis revient immédiatement sur l'Optimiseur.
- **Réoptimisation propre après trades réels** (`packages/core/src/stash/currency-optimizer.ts`, `stash/index.ts`, `core/src/index.ts`, `CurrencyOptimizerTab.tsx`, `StashWealthPanel.tsx`) :
  - **Bloc 1** : état compact validé (`Fait · 15 -> 1 chaos`, reliquat `9 laissés`, bouton `Annuler`), recalcul du balayage d'Exalts et du **Cash mobilisable** du Bloc 2 à partir des vraies quantités reçues (y compris surplus `+1 chaos` sur une offre long terme).
  - **Bloc 2** : déduction des achats validés (`completedOrders`, `spentOnValidatedBuysExalted`, exclusion des items déjà achetés lors de la réallocation du cash résiduel).
  - **Garde-fou nouveau scan Stash** : compare `lastScannedAt` au `latestValidatedTradeTimestamp` et affiche `Nouveau scan détecté — effacer les trades validés` avec bouton `Effacer les trades`.
- **Passe de simplification visuelle `OFFRES LIVE`** (`OrderbookCard.tsx`, `styles.css`, `en.ts`, `fr.ts`) :
  - Bandeau Optimiseur condensé sur **1 seule ligne** (`< Optimiseur | Vendre 24 -> Chaos | Reçu [2] OK`).
  - Suppression de l'alerte jaune `Écart 1h GGG...` (remplacée par `1h : X%` discret avec info-bulle) et de la ligne `Murs détectés : ...` sous les tableaux.
  - 3 cartes épurées (sans sous-titres redondants) : ratio en vedette, couple `Je veux / J'ai`, économie compacte (`éco. 6 u · -20%`), Gold propre (`320g` / `320g*` info-bulle non remboursable), file condensée (`après 241 u · mur 850 u`).
  - Champs `JE VEUX` / `J'AI` élargis (plus de troncature sur `Blacksmith's Whetstone`), nom d'item retiré de la ligne quantité, et tableaux courts `DISPO` / `EN ATTENTE` (`AVAILABLE` / `COMPETING`) limités à **5 lignes** visibles par colonne.
- **Tests & vérifications** :
  - `packages/core/test/stash/currency-optimizer.test.ts` (`12/12` : validation Direct `15 -> 1 chaos` avec `9` laissés, validation Long terme `26 -> 3 chaos` réallouant `+1 chaos`, validation Bloc 2 déduisant le cash dépensé).
  - `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm run build:overlay` et `cargo check` OK (0 warning) ; `npm test` `42/43` (`377/378` tests passés, seul l'échec préexistant `meta-calibrator.test.ts` `2026-12-14` reste).

### Optimisation `Offre long terme` au plus près du mur & critère `CONSEILLÉ` (`OFFRES LIVE`) (Terminée)
- **Solveur minimal devant un mur** (`packages/core/src/pricing/orderbook-ocr.ts`) :
  - Ajout de `preferMinCost` sur `findIntegerOrderInBandForHave` et `findIntegerOrderInBand` (activé pour `Offre long terme`) : en `qtySide: 'have'`, maximise `wantQty` dans le budget `qty` tout en choisissant le **`haveQty` minimal** strictement au-dessus du mur (ex. `2 : 21` / `1 : 10.5`, `3 laissés` au lieu de `2 : 24` / `1 : 12` pour `qty = 24` ; `3 : 31`, `4 laissés` pour `qty = 35`).
  - En `qtySide: 'want'`, choisit le plus petit `haveQty` strictement au-dessus du mur pour `wantQty` (et garde `Omen of Refreshment <-> Exalted Orb` `7:1` / `17:2` intact).
- **Critère `CONSEILLÉ` & bandeau d'écart** (`packages/core/src/pricing/orderbook-ocr.ts`, `apps/overlay/src/components/OrderbookCard.tsx`, `styles.css`, `i18n/en.ts`, `i18n/fr.ts`) :
  - `pickRecommendedStrategy` retire le badge `CONSEILLÉ` d'`Offre court terme` lorsque l'économie réelle est marginale (`< 6 %`), ou lorsqu'elle force à dépasser `qty` (`< 10 %` d'économie) face à une `Offre long terme` offrant `>= +10 %` d'économie supplémentaire derrière une petite file (`< 10 %` du stock du gros mur) ; dans ce cas, `CONSEILLÉ` est attribué à **`Offre long terme`** (`verdictTone: 'long'`).
  - Nouvelles métadonnées `wallSpreadPct`, `longTermQueueAheadStock`, `recommendedStrategy` et clés i18n EN/FR (`obc.gapWallBadge`, `obc.verdictLong`, `obc.verdictLongQueue`, `obc.verdictInstantMarginal`), sans emoji ni `~`, style `.obc-spread-long`.
  - Bandeau mis à jour : `Écart 7.1% (mur 28.6%) · Long terme conseillé · File 65 u avant 1:10`.
  - Sur `Offre court terme` (et `long` si dépassement en `qtySide: 'have'`), la note indique explicitement le dépassement : **`+3 au-dessus de 24`** (`+3 above 24`).
- **Tests & vérifications** :
  - `packages/core/test/orderbook-ocr.test.ts` (`22/22`) : reproduction exacte de `Chaos Orb <-> Blacksmith's Whetstone` (`DISPO 1:14 (173)`, `EN ATTENTE 1:13 (65)` & `1:10 (3330)`, `qty = 24`, `qtySide: 'have'`), vérification de `qty = 35` (`3 : 31`, `4 laissés`) et non-régression `Omen of Refreshment <-> Exalted Orb` (`7:1` / `17:2`).
  - `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm run build:overlay` et `cargo check --manifest-path apps/overlay/src-tauri/Cargo.toml` OK (0 warning) ; `npm test` `42/43` (`378/379` tests passés, seul l'échec préexistant `meta-calibrator.test.ts` `2026-12-14` subsiste).

### Minimisation `Offre court terme`, garde-fou `Offre long terme`, OCR `DISPO` & polish Optimiseur (Terminée)
- **Minimisation `have` sur `Offre court terme` & coût exact `Achat direct`** (`packages/core/src/pricing/orderbook-ocr.ts`) :
  - `preferMinCost` activé sur `Offre court terme` en `qtySide: 'have'` : sur `Chaos Orb <-> Glassblower's Bauble` (`DISPO 1:9.50`, `COMPETING 1:4.99`, `qty = 8`), propose **`1 : 5` (`Je veux: 1, J'ai: 5`, `3 laissés`, `-47.4%`)** au lieu de `1 : 8`.
  - Coût `Achat direct` en `qtySide: 'have'` calculé sur les paliers exacts (`simulateInstantFill(available, instantWant)`) afin d'éviter le lissage artificiel du slippage (ex. `20` pour `4 Chaos` sur `1:5 (4)` + `1:9 (72)`, `5 laissés`, au lieu de `22`).
- **Garde-fou budget / gain & détection de mur `Offre long terme`** (`packages/core/src/pricing/orderbook-ocr.ts`) :
  - `findLongTermAnchor` ne saute plus un premier palier déjà quasi aussi massif que le mur candidat (`shortAnchorSharePct >= 25% && shortAnchor.stock >= anchor.stock * 0.65`, ex. `1:4.99 (544 u)` devant `1:4.70 (611 u)`).
  - En `qtySide: 'have'`, `Offre long terme` est désactivée sobrement (`Hors budget · min. 4 : 19` ou `Écart trop faible vs 1 : 5`, sans bouton `Valider à ce prix`) dès que `have > max(qty * 1.5, qty + 4)` avec gain relatif faible (`< 8%`) ou dépassement `> 2x`.
- **Préservation OCR/parseur `DISPO` & opérateurs `<`/`>`** (`apps/overlay/src-tauri/src/well_of_souls.rs`, `packages/core/src/pricing/orderbook-ocr.ts`, `apps/overlay/src/components/OrderbookCard.tsx`) :
  - `find_orderbook_pass2_crop` élargit `pad_left` (`16px -> 36px`, borné contre `I WANT`) et `useful_bottom` (`0.30 -> 0.34`), `merge_ocr_region_lines` préserve les lignes numériques P1 absentes de P2 et les opérateurs `<`/`>` perdus en P2.
  - `parseOrderbookRatio` normalise `≤`/`≥`/`⟨`/`⟩`/`〈`/`〉` et les opérateurs collés ; `draftOrderbookSection` resserre `groupColumnSegments` (`12px -> 10px`) ; `DepthColumn` affiche **`6`** lignes par colonne (5 paliers + ligne de queue `<`/`>`).
- **Micro-polish Optimiseur** (`apps/overlay/src/components/CurrencyOptimizerTab.tsx`, `styles.css`) :
  - Regroupement de `Réinitialiser réserves` et `Réinitialiser reçus` dans `.opt-reset-group` aligné à droite sans casser la ligne de contrôles.
  - Ajout du séparateur `·` sur le résumé validé (`Fait · 24 -> 2 chaos · 6 laissés`).
- **Tests & vérifications** :
  - `packages/core/test/orderbook-ocr.test.ts` (`23/23`) : repro `Chaos Orb <-> Glassblower's Bauble` (`image_d21205.jpg`, `1:5` `3 laissés`, blocage `4:19` même si `1:4.99` est petit, préservation complète des 6 lignes `DISPO` et 6 lignes `EN ATTENTE` avec `<` / `>`, non-régression `Omen of Refreshment <-> Exalted Orb` `7:1` / `17:2` et `Chaos <-> Blacksmith's Whetstone` `2:21`).
  - `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm run build:overlay`, `cargo test --lib` (`41/41`) et `cargo check` OK (0 warning) ; `npm test` `42/43` (`379/380` tests passés, seul l'échec préexistant `meta-calibrator.test.ts` `2026-12-14` subsiste).

### Correctif orientation par section & garde-fou carnet croisé (`1.45 : 1` -> `1 : 1.45`) (Terminée)
- **Cause racine prouvée sur `Omen of Sinistral Exaltation <-> Chaos Orb`** :
  - Quand une paire traverse `1 : 1` (`DISPO` en `1 : X` avec `1 : 2`, `1 : 2.13`, `1 : 2.15`, `< 1 : 2.15` vs `EN ATTENTE` en `X : 1` avec `1.11 : 1..> 1.25 : 1`), `inferMajorityOrientation` agrégeait les 2 sections ensemble ; les 5 lignes `X : 1` de `COMPETING` l'emportaient sur les 4 lignes `1 : X` de `AVAILABLE` et retournaient une ligne tronquée `1.45 :` en **`1.45 : 1` (`0.69 < 1.0`)**, croisant le carnet et réduisant `spreadPct` à **`0.0%`**.
- **Correctifs** (`packages/core/src/pricing/orderbook-ocr.ts`) :
  - Inférence de l'orientation **par section** (`availOrientation` / `compOrientation`, avec repli global uniquement si une section n'a aucune ligne complète directionnelle).
  - Auto-réparation des carnets croisés dans `rejectCrossSideTopOutliers` (`flipOrderbookEntryRatio`) : si `bestAsk.havePerWant < bestBid.havePerWant`, teste d'abord le retournement de ratio sur la 1re ligne de `DISPO` / `EN ATTENTE` dès qu'il restaure la monotonie et un carnet non croisé (`1.0 <= 1.45 <= 2.0` -> `1 : 1.45`), sinon écarte la ligne croisée aberrante.
- **Tests & vérifications** :
  - `packages/core/test/orderbook-ocr.test.ts` (`24/24`) : test dédié `Omen of Sinistral Exaltation <-> Chaos Orb` (`1.45 :` -> `1 : 1.45` `31.0%`, `1.45 : 1` complet auto-réparé en `1 : 1.45`, et carnet sans `1:1.45` `1:2` vs `1:1` -> **`50.0%`**, `Offre court terme` `2 : 3` / `1 : 1.5` `-25%` `CONSEILLÉ`).
  - `npm run build:core`, `npm run typecheck`, `npm run build:overlay` et `cargo check` OK (0 warning) ; `npm test` `42/43` (`380/381` tests passés, seul l'échec préexistant `meta-calibrator.test.ts` `2026-12-14` subsiste).

### Règle « petit pool » Bloc 2 & budget `maxBudgetQty` dans `OFFRES LIVE` (Terminée)
- **Concentration petit budget `Chaos`** (`packages/core/src/stash/currency-optimizer.ts`, `CurrencyOptimizerTab.tsx`, `i18n/en.ts`, `i18n/fr.ts`) :
  - Lorsque `remainingCashChaos <= 6` ou qu'un partage en 2 lignes laisserait `< 3 chaos` par ligne, `buildGrowthOrders` concentre tout le budget `Chaos` disponible sur **1 seule cible prioritaire** (`isSmallPoolFocused: true`, `smallPoolCandidate: true`, note `Budget réduit · concentré sur la meilleure cible` / `Small budget · focused on top pick`).
  - Dès `>= 8 chaos` (ou `>= 3 chaos` par ligne), la diversification normale (2–3 familles distinctes, max 50 %) est conservée.
  - Toggle discret **`Diversifier`** (`Diversify`, `forceDiversify`) dans l'en-tête du Bloc 2 pour forcer manuellement le partage sur 2 cibles.
- **Budget total restant `maxBudgetQty` transmis à `OFFRES LIVE`** (`CurrencyOptimizerTab.tsx`, `OrderbookCard.tsx`, `packages/core/src/pricing/orderbook-ocr.ts`) :
  - Extension d'`optimizerContext` (Bloc 2) et d'`AnalyzeLiveOrderbookOptions` / `BuildOrderbookStrategiesOptions` avec `maxBudgetQty`.
  - En `block === 2` et `qtySide === 'have'`, `Offre court terme` et `Offre long terme` acceptent un couple entier dans `(qty, maxBudgetQty]` sans pénalité hors budget, avec la note explicite **`+X pris sur le reste Bloc 2 (have/maxBudgetQty)`** (`+X from Block 2 pool (have/maxBudgetQty)`), tout en gardant `+X au-dessus du budget` au-delà de `maxBudgetQty`.
  - Au clic sur `Valider à ce prix`, `actualSoldQty` (`3` ou `4` Chaos) est déduit proprement du cash restant du Bloc 2.
- **Tests & vérifications** :
  - `packages/core/test/stash/currency-optimizer.test.ts` (`13/13`) : concentration sur 1 cible à `4 chaos`, `forceDiversify: true` à `4 chaos`, déduction d'un achat `3 chaos` (reste `1 chaos` + clôture de la ligne), diversification normale à `12 chaos`.
  - `packages/core/test/orderbook-ocr.test.ts` (`24/24`) : `Omen of Sinistral Exaltation <-> Chaos Orb` avec `qty = 2`, `maxBudgetQty = 4` (`2 : 3` `+1 pris sur le reste Bloc 2 (3/4)`, `3 : 4` `+2 pris sur le reste Bloc 2 (4/4)`, et dépassement à `maxBudgetQty = 3` `+1 au-dessus du budget`).
  - `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm run build:overlay` et `cargo check` OK (0 warning) ; `currency-optimizer.test.ts` + `orderbook-ocr.test.ts` **`37/37`**, suite globale **`42/43`** (seul l'échec préexistant `meta-calibrator.test.ts` `2026-12-14` subsiste).

### Ergonomie navigation header, `Terminer` Optimiseur, `Alt+W` & `Réglages` 3 onglets (Terminée)
- **Bouton `Terminer` dans l'Optimiseur & micro-finitions** (`CurrencyOptimizerTab.tsx`, `StashWealthPanel.tsx`, `styles.css`, `i18n/en.ts`, `i18n/fr.ts`) :
  - Dès qu'au moins un trade (`Bloc 1` ou `Bloc 2`) est `done: true`, affiche **`Terminer`** (`Finish`) — action principale quand tous les trades planifiés sont clôturés, discrète sinon.
  - Purge les overrides `done: true` (en conservant les réserves et préférences), bascule sur `Inventaire` et affiche le bandeau fermable `Session d'optimisation terminée · Cliquez sur Scanner pour actualiser votre coffre` sans requête Trade2 automatique.
  - Ajoute l'unité payée dans le résumé validé du Bloc 2 (`Fait · 4 chaos -> 3 Omen of Sinistral Exaltation`) et fixe la hauteur/non-retour à la ligne des boutons `Réinitialiser réserves` / `Réinitialiser reçus`.
- **Header en vrais onglets idempotents + `Alt+W` dans `Raccourcis`** (`Icons.tsx`, `HeaderBar.tsx`, `HomeReadyCard.tsx`, `App.tsx`, `styles.css`) :
  - Ajout de l'onglet explicite **`Raccourcis`** (`KeyboardIcon`), soulignement doré actif (`.icon-btn-tab-active`), reclic sans effet sur l'onglet déjà actif (plus de retour involontaire vers l'accueil).
  - État `shortcutsForced` conservant le dernier scan en mémoire avec bouton `Retour au dernier scan` ; `Alt+W` (masquer si déjà sur `stash`, sinon ouvrir) et `Alt+E` préservés.
  - Ajout de la ligne dynamique `settings.stashHotkey` (**`Alt + W`**) dans `HomeReadyCard` et suppression du sous-titre `vX.Y.Z` figé en mode `Raccourcis`.
- **`Réglages` agrandi et découpé en 3 onglets** (`App.tsx`, `SettingsDrawer.tsx`, `styles.css`, `i18n/en.ts`, `i18n/fr.ts`) :
  - Redimensionnement automatique vers `780 x 700` (borné à 90 % de l'écran) lorsque `settingsOpen` est actif, puis retour à la taille compacte.
  - 3 onglets clairs (`Général` | `Prix & Jeu` | `Stash & Avancé`) avec barre `Annuler` / `Enregistrer` fixe en bas.
  - `STASH SCANNER (12X12)` renommé en **`PATRIMOINE STASH`**, `Seuil bas prix / trash (ex)` déplacé dans `Options avancées` (car toujours utilisé pour `.stash-row-low` dans `StashWealthPanel`).
- **Vérifications** : `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm run build:overlay` (`2.38s`) et `cargo check` (`0.61s`, 0 warning) OK ; `npm test` `42/43` (`381/382` tests passés, seul l'échec préexistant `meta-calibrator.test.ts` `2026-12-14` subsiste).

### Onglet `Récents`, réorganisation du header, `Aide / Raccourcis` & isolation `CAPTURE IMPOSSIBLE` (Terminée)
- **Header réorganisé** (`HeaderBar.tsx`, `Icons.tsx`, `styles.css`) :
  - Groupe principal (gauche) : **`Récents`** (`ClockIcon`) · **`Patrimoine`** (`StashIcon`) · **`Exchange`** (`BalanceIcon`).
  - Séparateur vertical (`.header-actions-sep`), puis groupe outils (droite) : **`Épingle`** · **`Aide / Raccourcis`** (`HelpCircleIcon`, juste à côté de `Réglages`) · **`Réglages`** · **`Fermer`**.
  - `HomeReadyCard` épuré (suppression des deux boutons redondants `Ouvrir Currency Exchange` et `Paramètres`).
  - Option `Police d'affichage` retirée de `SettingsDrawer` (100 % **Fontin** conservé avec rétrocompatibilité config).
- **Onglet `Récents` (`RecentScansCard.tsx`, `item-history.ts`, `App.tsx`)** :
  - Capacité de l'historique portée à **`15`** entrées (`MAX_ITEM_HISTORY = 15`), ajout de `scannedAt`, déduplication/remontée en tête conservée, clic pour rouvrir la fiche `Price-check`, bouton `Effacer`, état vide sobre sans grille de raccourcis.
- **Isolation & épuration `CAPTURE IMPOSSIBLE`** (`App.tsx`) :
  - Bandeau `errorBanner` strictement limité à la vue `Price-check` / `Récents` (masqué dans `Patrimoine`, `Exchange`, `Aide / Raccourcis` et `Réglages`).
  - Suppression de la barre de recherche currency intégrée et du dump `Détails OCR` dans la boîte rouge `CAPTURE IMPOSSIBLE`.
- **Vérifications** : `npm run typecheck` (`tsconfig.pure.json` intact), `npm run build:overlay` (`2.39s`) et `cargo check` (`0.64s`, 0 warning) OK ; `npm test` `42/43` (`381/382` tests passés, dont `history-and-converter.test.ts` `6/6` et `i18n.test.ts` `7/7`, seul l'échec préexistant `meta-calibrator.test.ts` `2026-12-14` subsiste).

### Stock persistant après trades / `Terminer`, wording Bloc 2 & transitions de fenêtre (Terminée)
- **Mise à jour immédiate et durable du stock** (`packages/core/src/stash/apply-confirmed-trades.ts`, `stash-scanner-service.ts`, `StashWealthPanel.tsx`, `user-settings.ts`, `App.tsx`) :
  - Fonctions pures `extractConfirmedTradeDeltas`, `applyConfirmedTradesToSummary` et `applyConfirmedTradesToEntries` (exportées via `packages/core/src/index.ts`, sans jamais descendre sous `0` ni produire de `NaN`, recalcul des totaux par onglet et globaux `totalExalted` / `totalDivine`).
  - Live dès qu'un trade est `done: true` : `actualProceedsOverrides` persisté localement ; **`Inventaire`** affiche `effectiveSummary` ajusté tandis que **`Optimiseur`** continue de lire `baseSummary` + `doneTrades` (zéro double-soustraction, `Annuler` fonctionnel).
  - Clic sur **`Terminer`** : sauvegarde définitive de l'état ajusté via `commitConfirmedTrades` (groupes, `lastSnapshot`, `priceCache`), horodatage `stashLocalAdjustedAt` avec badge discret `Ajusté après trades · Scanner pour resynchroniser` côté `Inventaire`, purge des trades clôturés de `actualProceedsOverrides`.
  - Nouveau scan complet `Scanner` (`subscribeFullScanComplete`) : remplace le stock sauvegardé, efface `stashLocalAdjustedAt` et vide les overrides antérieurs au scan.
- **Wording Bloc 2 & micro-espacement** (`currency-optimizer.ts`, `CurrencyOptimizerTab.tsx`, `en.ts`, `fr.ts`, `styles.css`) :
  - Sous-titre épuré : FR `Aucun achat de Divine supplémentaire. Investissements long terme conseillés.` / EN `No additional Divine purchase. Long-term picks recommended.`
  - Concentration petit budget déplacée dans un tag séparé `Focus : 1 cible` / `Focus: 1 pick` (détail au survol via `title`).
  - Espacement `gap` net entre `Diversifier` et `Cash mobilisable`, et contrôles `opt-controls` plus compacts.
- **Transitions fluides grande <-> petite fenêtre** (`App.tsx`, `styles.css`) :
  - Fade/scale CSS WebView (`opacity` + `scale(0.975 -> 1)`, `cubic-bezier(0.22, 1, 0.36, 1)`) : rétrécissement `85ms` out -> `set_size` -> `140ms` in (avec `pendingShrinkRef` pour éviter tout redimensionnement prématuré pendant le fade-out et cleanup des timers au démontage), agrandissement `set_size` -> `155ms` in, respect de `@media (prefers-reduced-motion: reduce)`.
- **Tests & vérifications** : nouveau fichier `packages/core/test/stash/apply-confirmed-trades.test.ts` (`4/4` OK : vente `24` Whetstone -> `2` Chaos, achat `2` Omen absent -> créé, vente totale -> retiré sans négatif/`NaN`, absence de double-soustraction / idempotence) ; `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm run build:overlay` (`2.77s`) et `cargo check` (`6.35s`, 0 warning) OK ; `npm test` `43/44` (`385/386` tests passés, seul l'échec préexistant `meta-calibrator.test.ts` `2026-12-14` subsiste).

### Correctif saut de fenêtre `Alt+E` (hide/show + `pinned` / `user_anchor`) (Terminée)
- **Cause exacte identifiée** dans `apps/overlay/src-tauri/src/lib.rs` (avant correctif) :
  - `lib.rs:1556-1575` : masquait inconditionnellement la fenêtre principale (`win32::hide_window_raw(hwnd)` + `w.hide()`) à chaque `Alt+E` dès que `overlay_is_active` était vrai, même pour un simple price-check texte `Ctrl+Alt+C`, suivi d'une pause `45 ms` et d'un `flush_dwm_twice()`.
  - `lib.rs:1933` → `show_overlay_near` (`lib.rs:250-259`) : appelait inconditionnellement `win32::compute_overlay_position(cursor_x, cursor_y, ...)` + `window.set_position(...)`, ignorant totalement `is_pinned`, `was_visible_before_capture` et la position courante de la fenêtre.
- **Correctifs appliqués** (`apps/overlay/src-tauri/src/win32.rs`, `apps/overlay/src-tauri/src/lib.rs`) :
  1. **Zéro `hide()` sur `Alt+E` standard** : seule la fenêtre secondaire `inspector` est fermée ; le price-check texte met à jour l'overlay sur place. Un masquage temporaire OCR (`hide_for_ocr_if_overlapping`) n'est déclenché que si la zone de capture chevauche réellement le rectangle de la fenêtre (`win32::rects_overlap`), en mémorisant `was_visible_before_capture` et `anchor_before_capture`.
  2. **Source de vérité `is_pinned` + `user_anchor` verrouillée** : ajout de `user_anchor` et `suppress_anchor_until` dans `OverlayState`, `set_main_position_guarded` pour tous les `set_position` programmatiques, garde dans `WindowEvent::Moved` (ignore les moves programmatiques, `is_capturing`, ou fenêtre masquée) et dans `WindowEvent::Focused(false)` (ignore pendant `is_capturing`), snapshot immédiat de la position sur `set_pinned(true)`, garde `is_pinned` dans `position_overlay_for_orderbook`, et politique pure `win32::resolve_overlay_show_position` (jamais de placement curseur si `was_visible_before_capture || is_pinned`, clamp uniquement dans la `work_area` de l'écran de l'ancre).
  3. **Log compact & tests de régression** : log `[Alt+E] was_visible_before_capture=... did_hide_for_ocr=... is_pinned=... old_pos=... new_pos=... reason=...` à chaque `Alt+E` ; nouveaux tests Rust `resolve_overlay_show_position_keeps_anchor_when_pinned_or_visible` (dont le scénario exact `(1018, 260)` + curseur `(420, 480)`) et `rects_overlap_detects_intersection_and_ignores_minimized`.
- **Vérifications** : `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm run build:overlay`, `cargo check` (0 warning) et `cargo test` (`43/43` tests unitaires + `1/1` test de régression OCR) OK ; `npm test` `43/44` (`385/386` tests passés, seul l'échec préexistant `meta-calibrator.test.ts` `2026-12-14` subsiste).

### Animation géométrique `width`/`height`, tailles par sous-onglet & nettoyage `< Retour à` (Terminée)
- **Animation géométrique fluide dans la fenêtre transparente** (`apps/overlay/src/App.tsx`, `apps/overlay/src/styles.css`) :
  - Remplacement du fade `opacity: 0.15` post-switch par une interpolation `width` / `height` de `.overlay-card` (`transform-origin: top left`, `overflow: hidden`, `160ms cubic-bezier(0.22, 1, 0.36, 1)`) avec léger fondu de contenu (`.overlay-body-fade-in`, `0.72 -> 1`).
  - Agrandissement (`max(old, new)`) immédiat de la fenêtre OS avant interpolation ; rétrécissement différé (`pendingShrinkRef`) après la transition CSS (`175ms`, annulable en cas de changement rapide ou d'`Alt+E`).
  - Zéro blink d'opacité lors d'un `Alt+E` successif déjà en mode `pricecheck` (`viewChanged === false`). Respect de `@media (prefers-reduced-motion: reduce)`.
  - `user_anchor`, `is_pinned` et `set_main_position_guarded` restent strictement inchangés.
- **Tailles adaptées par vue et sous-onglet (`Inventaire` vs `Optimiseur`)** (`apps/overlay/src/App.tsx`) :
  - Largeurs dédiées bornées à `90 %` de l'écran : compact (`600 px`), **`Patrimoine -> Inventaire`** (`620 px`), **`Patrimoine -> Optimiseur`** (`820 px`), `Currency Exchange` (`680 px`), `Réglages` (`780 px`).
  - Hauteur dynamique plafonnée à `min(820, 90% availHeight)` avec plancher réduit (`minDrawerHeight` : `280 px` pour `Optimiseur` et `340 px` pour `Inventaire` au lieu de `620 px` fixe), resserrant proprement l'Optimiseur quand il n'y a plus de trades ouverts.
- **Nettoyage du sous-titre `< Retour à ...` obsolète** (`apps/overlay/src/App.tsx`, `apps/overlay/src/components/HeaderBar.tsx`) :
  - `stashBackLabel={undefined}` sur `PATRIMOINE STASH` (affiche désormais le sous-titre propre `Alt+W`).
  - `exchangeBackLabel` restreint aux seuls contextes actifs (`exchangeBackTarget === 'optimizer'` ou `'card'`) et réinitialisé à `'none'` lors de la navigation via les onglets du header (`Récents`, `Patrimoine`, `Exchange`, `Aide`, `Réglages`) ou `Alt+W`.
- **Micro-polish header compact** (`apps/overlay/src/components/HeaderBar.tsx`, `apps/overlay/src/styles.css`) :
  - `min-width: 0` sur `.header-title-row` et `.item-title`, espacements légèrement resserrés sur `.overlay-header`, et tooltip `title` corrigé pour afficher le titre propre sur `PATRIMOINE STASH` / `RÉCENTS` ou le nom complet d'item tronqué.
- **Vérifications** : `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm run build:overlay`, `cargo check` (0 warning) et `cargo test` (`43/43` tests unitaires + `1/1` test de régression OCR) OK ; `npm test` `43/44` (`385/386` tests passés, seul l'échec préexistant `meta-calibrator.test.ts` `2026-12-14` subsiste).

### Garde anti-course double `Alt+E` & plafond hauteur `Patrimoine Stash` (Terminée)
- **Causes exactes identifiées sur deux `Alt+E` consécutifs** :
  - **Côté Rust (`lib.rs`, `win32.rs`)** : absence de `scan_seq` monotone et d'état logique `is_hidden_for_ocr` / `pending_restore_anchor` distinct de `window.is_visible()`. Si un 1er `Alt+E` masquait temporairement la fenêtre via `hide_for_ocr_if_overlapping`, un 2e `Alt+E` pouvait lire `is_visible() == false` comme une fermeture utilisateur et replacer la fenêtre vers le curseur quand `is_pinned == false`.
  - **Côté React (`App.tsx`, `styles.css`)** : `resizeOverlayHeight` était invoqué sans déduplication entière (`lastSentResizeRef`) à chaque callback `ResizeObserver`, et les timers de `set_size` différé n'étaient pas annulés sur `force-view-pricecheck` / `item-captured`. De plus, `.stash-rows-list` utilisait `max-height: calc(90vh - 14rem)`, créant un couplage avec la hauteur de fenêtre et risquant de rogner la dernière ligne contre le footer.
- **Correctifs appliqués** :
  1. **Garde anti-course Rust** (`lib.rs`, `win32.rs`) : ajout de `scan_seq: AtomicU64`, `is_hidden_for_ocr: AtomicBool` et `pending_restore_anchor: Mutex<Option<(i32, i32)>>` dans `OverlayState` (et `scan_seq` dans `ItemCapturedEvent`), vérifications `scan_seq` avant émission/`show`, conservation de l'ancre dans `hide_for_ocr_if_overlapping` et `capture_with_overlay_hidden`, purge sur `show` et fermeture volontaire (`hide_overlay_internal` / `Alt+W`), politique `resolve_overlay_show_position` verrouillée quand `was_visible_before_capture || is_hidden_for_ocr || is_pinned`. Log `[Alt+E]` enrichi (`seq`, `was_visible_before_capture`, `is_hidden_for_ocr`, `did_hide_for_ocr`, `is_pinned`, `old_pos`, `new_pos`, `old_size`, `new_size`, `reason`).
  2. **Stabilité frontend** (`App.tsx`, `tauri-win32.ts`) : filtrage `lastScanSeqRef` sur `item-captured`, annulation immédiate de toute animation/`set_size` différé via `cancelPendingResizeAnimation()` sur `item-captured` et `force-view-pricecheck`, déduplication entière `lastSentResizeRef` avant d'appeler `resizeOverlayHeight`, zéro transition sur `Alt+E` successif en `pricecheck`, et aucun `key` ne remonte `.overlay-shell`.
  3. **Hauteur `Patrimoine Stash` & bas de liste** (`App.tsx`, `styles.css`, `StashWealthPanel.tsx`) : plafond `Inventaire` abaissé à `min(620, 65% availHeight)` et `Optimiseur` à `min(700, 78% availHeight)` (resserrement automatique conservé), `.stash-wealth-panel` en `flex: 1 1 auto; min-height: 0`, `.stash-rows-list` en `flex: 1 1 auto; min-height: 0; max-height: 360px; overflow-y: auto; padding-bottom: 0.35rem`, et formatage des milliers sur les totaux Exalts (`2 605 ex` via `formatGroupedInt`).
- **Tests & vérifications** : nouveau test Rust `consecutive_alt_e_during_ocr_hide_preserves_anchor_when_unpinned` ; `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm run build:overlay`, `cargo check` (0 warning) et `cargo test` (`44/44` tests unitaires + `1/1` test de régression OCR) OK ; `npm test` `43/44` (`385/386` tests passés, seul l'échec préexistant `meta-calibrator.test.ts` `2026-12-14` subsiste).

### Détection OCR & pricing `Runeshape Combinations` sur `Alt+E` (Terminée)
- **Détection & OCR Rust dédié (`apps/overlay/src-tauri/src/runeshape.rs`, `well_of_souls.rs`, `lib.rs`)** :
  - Intégré au même point d'entrée `Alt+E` lorsque le presse-papiers ne capture pas d'item classique (ainsi que via la commande `scan_runeshape_combinations` pour le bouton **`Scanner la suite (Alt+E)`**).
  - Zone de capture strictement sur la moitié gauche du viewport 16:9 (`compute_runeshape_capture_rect`), compatible multi-résolutions/ultrawide : un overlay épinglé à droite ne chevauche jamais cette zone, ne se masque jamais et ne se déplace jamais (`hide_for_ocr_if_overlapping`, `user_anchor`, `is_pinned` et `scan_seq` strictement conservés).
  - Détection d'en-tête EN/FR tolérante aux erreurs OCR (`Runeshape Combinations`, `RUNE5HAPE C0MB1NATIONS`, `Combinaisons de Runeshape`, `Combinaisons runiques`, `Formes runiques`).
  - Prétraitement **non inversé** pour texte sombre sur fond parchemin beige clair (`upscale_parchment_for_ocr` avec étirement adaptatif au 75e percentile : encre `0` / fond `255`), découpage des bandeaux parchemins (`detect_parchment_row_bands`) et recadrage à droite des glyphes de runes (`compute_parchment_text_crop`) pour ne pas polluer l'OCR.
  - Émission de l'événement dédié `runeshape-scan` portant les lignes extraites et `scan_seq`, sans recréer ni déplacer la fenêtre si déjà visible ou épinglée.
- **Module pur `packages/core/src/runeshape/` (exporté via `packages/core/src/index.ts`, `tsconfig.pure.json` intact)** :
  - `parser.ts` : parsing de `(\d+)\s*[x×]\s*(.+)` avec tolérance OCR (`lx`, `Ix`, `|x`, `×`, apostrophes droites/courbes, espaces manquants, bruits de bord, `(Level 19)` / `(Lvl 19)` / `[Niveau 19]`), filtrage des en-têtes/chrome et fusion multi-pages `mergeRuneshapeScans` dédupliquant le chevauchement de fin/début de page au scroll.
  - `pricing.ts` : résolution instantanée de `Exalted Orb` (`qty * 1`), `Divine Orb` (`qty * divToEx`), `Chaos Orb`, devises/items du snapshot local et **niveau exact obligatoire** pour les gemmes non taillées (`uncut-spirit-gem-19`, `uncut-skill-gem-19`, `uncut-support-gem-5`, sans repli silencieux vers un autre niveau) ; affichage primaire en `div` + secondaire en `ex` dès `>= 1 div`, prix unitaire au survol quand `qty > 1`, et recalcul global de la meilleure ligne (`isBest`, `bestIndex`).
- **Interface compacte, cache Trade2 & parité i18n EN/FR (`RuneshapePanel.tsx`, `pricecheck-service.ts`, `HeaderBar.tsx`, `RecentScansCard.tsx`, `HomeReadyCard.tsx`, `App.tsx`, `styles.css`, `i18n/en.ts`, `i18n/fr.ts`)** :
  - Panneau sobre DA PoE2 : en-tête `RUNESHAPE COMBINATIONS` + compteur de lignes + badge de fusion (`+N ajoutées`), tableau `#` | `Récompense` (icône `CurrencyIcon` + `qty`x + nom) | `Prix` (avec surlignage vert de la meilleure combinaison, bouton discret `Estimer` adossé à un cache mémoire Trade2 de `10 min` pour les entrées non résolues, lien `↗`), pied de panneau avec `Scanner la suite (Alt+E)` et `Effacer`.
  - Entrée d'historique restaurable dans `Récents` (`RecentScansCard`) et mention `Runeshape` ajoutée sur la ligne `EN JEU` de `Aide / Raccourcis` (`HomeReadyCard`).
  - Zéro emoji système, zéro glyphe absent de Fontin (`≥ ≤ × →`), zéro `~` devant les nombres, parité i18n EN/FR complète.
- **Tests & vérifications** :
  - `packages/core/test/runeshape/runeshape.test.ts` (`9/9` : 5 lignes de référence, variantes OCR bruitées dont `|x` / `lx` / `Ix` / `×`, pricing exact avec `qty` et `(Level 19)`, refus de substitution de niveau, override Trade2, `mergeRuneshapeScans` avec chevauchement de 2 lignes).
  - `apps/overlay/src-tauri/src/runeshape.rs` (`5/5` tests unitaires Rust : capture moitié gauche sans recouvrement d'un overlay épinglé à droite, en-têtes EN/FR, prétraitement parchemin non inversé, recadrage hors glyphes, regroupement multi-lignes).
  - `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm test` (`45/45` fichiers, `395/395` tests), `npm run build:overlay`, `cargo check` (0 warning) et `cargo test --lib` (`49/49` tests Rust) OK.

### Élection dynamique de la meilleure devise sur la fiche Currency & suppression des `~` (Terminée)
- **Helper pur sensible à la quantité (`packages/core/src/pricing/currency-advisor.ts`, `packages/core/src/index.ts`)** :
  - Ajout de `rankCurrencyPairsForQuantity(...)` (utilisé dans `analyzeCurrencyItem` et `computeCurrencyYield`), écartant les devises illiquides ou inatteignables (`qty < minUnitsForOne`, ex. `Divine` sur `Preserved Cranium` x1 avec `Min. 4 u`).
  - Mode GGG 1h (`ggg-net`) : classement par rendement net après Gold (départage à quasi-égalité par coût Gold puis perte d'arrondi entier).
  - Mode fallback `poe.ninja` (`gold-fallback`) : départage par coût Gold total pour `qty` puis perte d'arrondi entier (ex. `Preserved Cranium` x1 : `Chaos` élue meilleure avec `800g` vs `11 640g` en `Exalt` ; à `Qté = 4`, `Divine` devient éligible et remporte le classement à `800g` vs `3 360g` en `Chaos`).
  - Exposition explicite de `bestCurrency`, `reasonShort`, `goldSavedVsNext`, `estimatedReceiveInteger` et `roundingNote?` (quand l'arrondi entier rogne `>= 5 %` du montant cible) sur `CurrencyQtyRanking`, `CurrencyAdvice` et `CurrencyYieldResult`.
- **Lisibilité UI & pont direct `Currency Exchange` (`CurrencyCard.tsx`, `App.tsx`, `styles.css`, `i18n/en.ts`, `i18n/fr.ts`)** :
  - Mise en avant dorée systématique (bordure/fond doré subtil + badge `Meilleure` / `Best`) aussi bien avec taux GGG 1h qu'en fallback `poe.ninja` ; pour les autres lignes éligibles, affichage clair de l'écart (`-2.3%` en GGG ou `+{gold} Gold` avec multiple au survol en fallback) et `Min. 4 u` grisé (`.cc-compare-row-dim`) si `Qté` insuffisante.
  - Bandeau verdict compact et dynamique sous le tableau (ex. `Meilleur échange (x1) : Chaos · 5 chaos (800g vs 12kg en Exalt)` + note d'arrondi entier si pertinente), recalculé instantanément à chaque changement de `Qté`.
  - Bouton **`Exchange`** pré-rempli avec `Je veux = bestCurrency` (gauche), `J'ai = item` (droite), `Qté = effectiveQty` ; chaque ligne éligible du tableau et le bandeau verdict sont cliquables avec hover subtil et info-bulle `Ouvrir dans Exchange` pour choisir directement la devise souhaitée.
  - Suppression de tous les `~` résiduels devant les nombres sur la fiche Currency et dans les messages `currency-advisor.ts` (`12kg`, `800g`, `Min. 4 u`, spreads/avertissements Gold sans tilde ; seul le texte du bouton `~price` est conservé).
  - Parité i18n EN/FR stricte, zéro emoji système, zéro glyphe absent de Fontin (`x` ASCII au lieu de `×`).
- **Tests & vérifications** :
  - 3 nouveaux tests unitaires dans `packages/core/test/currency-advisor.test.ts` (`Preserved Cranium` x1 fallback `poe.ninja` → `Chaos` élue et `Divine` exclue `Min. 4 u`, réévaluation à `Qté = 4` → `Divine` éligible et gagnante, et cas GGG 1h `Divine Orb` → `Chaos` bat `Exalt` net de Gold sans `~`).
  - `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm test` (`45/45` fichiers, `398/398` tests), `npm run build:overlay`, `cargo check` et `cargo test` (`49/49` tests unitaires + `1/1` régression OCR) OK.

### Plages `min-max` & épuration du panneau Well of Souls (Terminée)
- **Résolveur pur de plages `min-max` & formatage (`packages/core/src/scoring/well-of-souls.ts`, `packages/core/src/index.ts`, `tsconfig.pure.json` intact)** :
  - Ajout de `resolveWellChoiceRollRange(choice, itemContext)` (extraction directe des plages inline simples ou doubles, table `JEWEL_ROLL_RANGES` vérifiée sur PoE2DB pour 21 mods courants de joyaux de base Emerald / Ruby / Sapphire dont les 3 suffixes Emerald iLvl 68 — `% increased Intelligence` `(1-2)`, `% increased Duration of Damaging Ailments on Enemies` `(6-9)`, `% increased Flask Effect Duration` `(6-9)` — à l'exclusion explicite des joyaux `Time-Lost`, et repli sur les paliers d'équipement `calculateModTier` pour les mods à valeur unique ; `undefined` sans valeur inventée pour les mods inconnus ou hors plage).
  - Calcul de `rollPct` (`0..100`), `quality` (`min | mid | high | max`) et `isFixed` (`min === max`).
  - Ajout de `normalizeWellModTextCasing` (normalise l'OCR `ALL CAPS` depuis la casse exacte du `templateText` Trade2, avec repli minuscules / majuscule initiale), `formatWellModDisplayText` (insertion inline `(min-max)` dans le style `6(6-9)%`, sans `(X-X)` superflu sur les valeurs fixes) et `areAllWellOptionsSameAffixSlot` (`allSameAffixSlot` exposé sur `WellOfSoulsEvaluation`).
  - Suppression du bloc de repli dans `buildStatDeltas` qui produisait des badges redondants sans `%` (`+1 Intelligence`, `+6 Duration of Damaging …`, `+8 Flask Effect Duration`).
- **Épuration UI & parité i18n EN/FR (`apps/overlay/src/components/WellOfSoulsPanel.tsx`, `styles.css`, `i18n/en.ts`, `i18n/fr.ts`, `services/pricecheck-service.ts`)** :
  - Suppression des pastilles vertes `statDeltas` sous chaque choix (seuls les badges de synergie/conflit ou `Non mappé Trade2` subsistent à gauche si pertinents).
  - Masquage automatique des badges individuels `P` / `S` lorsque tous les choix partagent déjà le slot affiché dans l'en-tête (`allSameAffixSlot`).
  - Affichage du `displayText` en casse mixte avec teinte discrète sur `(min-max)` selon la qualité (`max` doré, `min` ambré discret, info-bulle détaillant le `%`).
  - Simplification de `Aucun comparable △ 0 offres` en `0 comparable` (bouton `↗` conservé) et retrait des `~` résiduels devant les prix estimés du Puits des Âmes.
- **Tests & vérifications** :
  - 2 nouveaux tests complets dans `packages/core/test/well-of-souls.test.ts` (`13/13` : les 3 mods Emerald iLvl 68 + plages inline doubles + plage fixe `Movement Speed 30%` + mod inconnu `undefined` + exclusion `Time-Lost` + `allSameAffixSlot` + normalisation de casse).
  - `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm test` (`45/45` fichiers, `400/400` tests dont `i18n.test.ts` EN/FR), `npm run build:overlay`, `cargo check` et `cargo test` (`49/49` tests unitaires + `1/1` régression OCR) OK.

### Matching GGG 1h Abyss, écart de taux (`rateDiffPct`) distinct du Gold & référence de change (Terminée)
- **Correctif matching GGG 1h (`packages/core/src/pricing/currency-exchange-client.ts`)** :
  - Cause identifiée sur le cache live `currency-exchange-poe2-conquerors-of-wraeclast.json` : les items Abyss de craft / Well of Souls utilisent les IDs internes GGG `abyssalbenchticket*` et `abysspinnaclekey` (distincts des chemins d'icônes `2DItems/Currency/Abyss/PreservedCranium` de `trade2-data-static.json`).
  - Ajout dans `METADATA_ID_ALIASES`, `INTERNAL_SEGMENT_ALIASES` et recherche inverse `CANONICAL_TO_INTERNAL_SEGMENTS` dans `getExchangePairStats` pour les 14 correspondances vérifiées sur les prix poe.ninja / volumes GGG (`abyssalbenchticketjewel` → `preserved-cranium`, `abyssalbenchticketjewellery*` → `*-collarbone`, `abyssalbenchticketarmour*` → `*-rib`, `abyssalbenchticketweapon*` → `*-jawbone`, `abyssalbenchticketbreach` → `altered-collarbone`, `abysspinnaclekey` → `kulemaks-invitation`, `currencyhinekoraslock`, `currencyfracturerare`), compatible y compris avec un cache disque déjà présent.
- **Séparation explicite taux vs Gold (`packages/core/src/pricing/currency-advisor.ts`, `packages/core/src/index.ts`, `tsconfig.pure.json` intact)** :
  - Exposition sur chaque comparaison de `unitExEquivalent`, `rateDiffPct` (calculé aussi pour les paires liquides inatteignables comme `Divine` sous `Min. 4 u`), `receiveQtyForStack`, `receiveExForStack`, `goldCost`, ainsi que `rateDiffVsNextPct`, `unreachableUpside`, `chaosInExalted` et `divineInExalted`.
  - Élection `bestCurrency` : conserve le rendement net par unité après Gold (`computeUnitNetExalted`) en mode `ggg-net` et ajoute un garde-fou anti-perte d'arrondi entier (`>= 5 %` de la valeur du stack) en mode `gold-fallback`.
- **Tableau & bandeau verdict clarifiés (`CurrencyCard.tsx`, `styles.css`, `i18n/en.ts`, `i18n/fr.ts`)** :
  - Colonne `TAUX VS MEILL.` / `RATE VS BEST` dédiée au taux : vrais écarts GGG (`-23.7%`, `+19.6% · Min. 4 u`) ou explicitement `taux =` / `same rate` (`taux = · Min. 4 u`, ou `-{pct}% arr.` si perte d'arrondi `>= 5 %`) en fallback `poe.ninja`.
  - Équivalent unitaire en Exalts sous chaque ratio non-Exalt (`101 ex`, `121 ex`), delta Gold secondaire discret sous `GOLD EST.` (`+17kg`, `+22kg`), et référence `1 chaos = X ex · 1 div = X ex` sous le tableau.
  - Bandeau verdict citant toujours les deux dimensions (`+31.0% vs Exalt · 1.8kg vs 18kg` ou `taux égal vs Exalt · 1.8kg vs 24kg`) avec suffixe optionnel `· Divine +19.6% dès x4`.
  - Parité i18n EN/FR complète, zéro emoji système, zéro `~` devant les nombres.
- **Tests & vérifications** :
  - 2 nouveaux tests dans `packages/core/test/currency-advisor.test.ts` (`26/26` : mapping `AbyssalBenchTicketJewel` live & cache legacy, `rateDiffPct` sur les 3 devises dont `Divine Min. 4 u`, `unreachableUpside`, taux net gagnant malgré plus de Gold, fallback `poe.ninja` à `rateDiffPct = 0` distinct du delta Gold, garde-fou arrondi sévère `-47.4%`).
  - `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm test` (`45/45` fichiers, `402/402` tests), `npm run build:overlay`, `cargo check` et `cargo test` (`49/49` tests unitaires + `1/1` régression OCR) OK.

### Épuration `CurrencyCard`, cohérence ratio `Min. N u` & blindage i18n EN/FR (Terminée)
- **Suppression des doublons visuels (`apps/overlay/src/components/CurrencyCard.tsx`, `styles.css`)** :
  - Retrait du gros encart vert `cc-reserve-box` (remplacé par un court badge inline discret `.cc-trend-pill` à côté de `Liq. Haute` : `En hausse`, `En baisse`, `Stable`, `Alerte`, `Bonne réserve`, `REF`, avec détail en info-bulle `title`).
  - Retrait du bandeau doré redondant sous le tableau (`cc-verdict-box`), de la ligne `1 chaos = X ex · 1 div = X ex` (conservée en info-bulle `title` sur `101 ex` / `121 ex`), du sous-label `+17kg` dans `GOLD EST.` et de la ligne dupliquée `Stack (xN)` en haut.
  - Fusion de la quantité et du résultat sur une ligne compacte : `Qté [ 2 ] → 11 chaos · 201 ex · 0.55 div · 1.8kg`.
- **Cohérence d'arrondi ratio vs `Min. N u` (`packages/core/src/pricing/currency-advisor.ts`)** :
  - `formatExchangeRatio` ne rabat plus un ratio qui franchit un entier (`3.04` → `3.04 : 1 div` au lieu de `3 : 1 div` à côté de `Min. 4 u` ; `3.003` → `3.1 : 1 div` ; `3.0` exact reste `3 : 1 div`).
- **Blindage i18n EN/FR (`CurrencyCard.tsx`, `currency-advisor.ts`, `i18n/en.ts`, `i18n/fr.ts`)** :
  - Tous les libellés de liquidité (`Liq. Haute` / `Liq. High`), de tendance inline (`En hausse` / `Rising`, etc.) et de signal de spread bas-gauche (`Écart 33% · Ordre limite conseillé` / `33% spread · Limit order advised`) sont désormais dérivés en direct via `t(...)` à partir des champs structurés — immunisés contre un éventuel état core mis en cache en anglais.
  - Parité i18n EN/FR complète, zéro emoji système, zéro `~` hors bouton `~price`.
- **Tests & vérifications** :
  - Nouveau test dans `packages/core/test/currency-advisor.test.ts` (`27/27` : `3.04 : 1 div`, `3.003 : 1 div`, `3 : 1 div`, `Min. 4 u` et libellés `spreadAdvice` FR/EN).
  - `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm test` (`45/45` fichiers, `403/403` tests), `npm run build:overlay`, `cargo check` et `cargo test` (`49/49` tests unitaires + `1/1` régression OCR) OK.

### Badge bonne devise `OFFRES LIVE`, passe 2 OCR bicubique, Stock manquant & arrondi `Achat direct` (Terminée)
- **Badge directionnel 1 coup d'œil « bonne devise » (`packages/core/src/pricing/currency-advisor.ts`, `OrderbookCard.tsx`, `App.tsx`, `i18n/en.ts`, `i18n/fr.ts`, `styles.css`)** :
  - Ajout de `evaluateLivePairCurrencyChoice({ wantName, haveName, qty, qtySide, rates, exchangeSnapshot, ... })` (exporté dans `packages/core/src/index.ts`, `tsconfig.pure.json` intact) : compare `Chaos` / `Exalt` / `Divine` en **sens Vente** (rendement net en Exalts) et en **sens Achat** (coût net en Exalts par unité), signale un éventuel `unreachableUpside` (`Divine +19% dès x4`) et ignore les paires pivot↔pivot.
  - Badge compact cliquable dans la ligne verdict d'`OFFRES LIVE` (`.obc-curr-badge-ok` vert `Chaos optimale` / `Best currency: Chaos`, ou `.obc-curr-badge-warn` ambre `Exalt -12% moins cher` / `Chaos +18% mieux`) avec info-bulle détaillée et ouverture directe de `Comparer dans Échanges`.
- **Passe 2 OCR bicubique & robustesse `AVAILABLE` / `COMPETING` (`apps/overlay/src-tauri/src/well_of_souls.rs`, `packages/core/src/pricing/orderbook-ocr.ts`)** :
  - `upscale_invert_bw_for_ocr` passe en interpolation **bicubique (Catmull-Rom)** avec rampe assouplie (`60..135` au lieu de `80..145`) pour préserver les glyphes fins (`:`, `.`, `<`, `>`, chiffres de gauche et `Stock` de `COMPETING TRADES`) ; `find_orderbook_pass2_crop` élargit la marge droite (`+32 px`) et dimensionne la hauteur `COMPETING` proportionnellement à l'espacement `AVAILABLE`–`COMPETING` (`>= 260 px`). `user_anchor`, `is_pinned`, `scan_seq` et `hide_for_ocr_if_overlapping` restent intacts.
  - `OrderbookEntry.stockUnknown?: boolean` : une ligne avec ratio valide sans `Stock` lisible (`6.60 : 1`) est conservée (`stock: 0`, affiché `—` dans `DepthColumn`) au lieu d'être jetée.
  - `sanitizeMonotonicOrderbook` rejette désormais aussi les outliers de troncature (`> 3x`, ex. `6.60 : 1` → `35 : 1`) dans une section à 2 lignes.
- **Invariant d'arrondi `Achat direct` (`packages/core/src/pricing/orderbook-ocr.ts`)** :
  - Sur `qtySide: 'want'` quand `totalHaveCost < 1`, `instantWant` utilise `Math.floor(instantHave * effWantPerHave + 1e-9)` (`Je veux: 5, J'ai: 1` sur `5.56 : 1`, jamais `6 : 1`).
- **Tests & vérifications** :
  - Nouveau test dans `packages/core/test/orderbook-ocr.test.ts` (`25/25` : dump exact `Omen of Refreshment <-> Chaos Orb`, `5.88..5 : 1`, `COMPETING 6.60 : 1` sans stock, rejet outlier `35 : 1`, `Achat direct` à `5 : 1`).
  - Nouveau test dans `packages/core/test/currency-advisor.test.ts` (`28/28` : `evaluateLivePairCurrencyChoice` Vente, Achat, et pivot↔pivot `null`).
  - `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm test` (`45/45` fichiers, `405/405` tests) et `npm run build:overlay` OK.

### Déduplication P1/P2, `Spock` / `1 + N`, extraction side sans `I WANT`, `No Stock` & `stockUnknown` (Terminée)
- **Déduplication P1/P2 & spatiale (`apps/overlay/src-tauri/src/well_of_souls.rs`, `packages/core/src/pricing/orderbook-ocr.ts`)** :
  - `merge_ocr_region_lines` remplace désormais tout segment passe 1 qui **recoupe** (`intersects`) le rectangle du crop passe 2 (et vérifie le recouvrement horizontal avant de conserver un opérateur `<`/`>`). `user_anchor`, `is_pinned`, `scan_seq` et `hide_for_ocr_if_overlapping` restent intacts.
  - `deduplicateOverlappingSegments` applique un recouvrement 2D (`overlapX / minW >= 0.5 && overlapY / minH >= 0.45`) pour écarter les doublons courts (`670` sur `> 1 : 670`, `Exall` sur `Exalted Orb`) afin d'éviter la concaténation `67020264`.
- **Extraction `JE VEUX` / `J'AI` indépendante de `I WANT` / `AVAILABLE` (`orderbook-ocr.ts`)** :
  - Ancrage sur `MARKET RATIO` / `I HAVE` / `I WANT` : gauche de `sideSplitX` → `wantCurrency` (`Perfect Exalted Orb`), droite → `haveCurrency` (`Exalted Orb`).
- **En-tête `Spock` & lignes `1` + `N` sans `:` (`orderbook-ocr.ts`)** :
  - Distance d'édition tolérante (`<= 2` pour `STOCK` dont `Spock`, `<= 1` pour `RATIO`).
  - Reconstruction automatique des fragments numériques débordant à droite de `splitX` lorsqu'un ratio nu (`1`) est aligné sur la même bande `y` (`1 : 681 (681)`, `1 : 680 (6 120)`, `1 : 670 (670)`).
- **État réel `No Stock` (`orderbook-ocr.ts`, `OrderbookCard.tsx`, `i18n/en.ts`, `i18n/fr.ts`)** :
  - Détection explicite `No Stock` / `There are no available trades for these two items` (`noAvailableStock: true`) : badge **`No Stock`** + **`Aucun vendeur dispo`** (EN : `No sellers available`) au lieu de `Partiel / Offres partielles`, `Achat direct` désactivé sans erreur OCR, `Offre court terme` active devant le meilleur bid (`1 : 732` devant `1 : 731`) et `Offre long terme` active devant un mur profond (`1 : 681` devant `1 : 680` `6 120 u`).
- **`stockUnknown` utilisable en `Achat direct` (`orderbook-ocr.ts`)** :
  - `simulateInstantFill` et `simulateInstantFillFromHave` n'ignorent plus les paliers `stockUnknown: true` (`1 : 48 (—)` sur `Perfect Exalted Orb <-> Chaos Orb` au lieu de sauter à `1 : 51 (41)`), avec note discrète `Stock non lu sur le meilleur palier.`.
- **Tests & vérifications** :
  - 2 nouveaux tests dans `packages/core/test/orderbook-ocr.test.ts` (`27/27` : dump exact `Perfect Exalted Orb <-> Exalted Orb` `No Stock` + `Spock` + `Exall` + `1+681/680/670` + doublon `670` sur `> 1 : 670`, et `Perfect Exalted Orb <-> Chaos Orb` `1 : 48` `stockUnknown`).
  - `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm test` (`45/45` fichiers, `407/407` tests), `npm run build:overlay`, `cargo check` et `cargo test` (`49/49` tests unitaires + `1/1` régression OCR) OK.

### Crop passe 2 resserré, purge par centre/surface & `No Stock` structurel (Terminée)
- **Crop passe 2 & fusion sécurisée (`apps/overlay/src-tauri/src/well_of_souls.rs`)** :
  - `find_orderbook_pass2_crop` resserre ses marges horizontales (`left - 25 px`, `right + 45 px`) autour des titres de sections et colonnes `Ratio`/`Stock` afin de ne jamais mordre sur `I WANT` (`x < 640`) ni `I HAVE` (`x > 1050`).
  - `merge_ocr_region_lines` ne purge un segment passe 1 que si **son centre** tombe dans le crop ou si `>= 60 %` de sa surface y est contenue (jamais sur une simple intersection de bordure), préservant intégralement `Perfect Exalted Orb` et `Exalted Orb`. `user_anchor`, `is_pinned`, `scan_seq` et `hide_for_ocr_if_overlapping` restent intacts.
- **Détection `noAvailableStock` élargie & structurelle (`packages/core/src/pricing/orderbook-ocr.ts`)** :
  - `isNoStockBanner` reconnaît désormais les fragments visibles quand `COMPETING TRADES` recouvre `MARKET RATIO / No Stock` (`for these two item`, `these two item`, `no available trade`, `available trades for these`).
  - Déduction structurelle : dès que `COMPETING TRADES` est présent avec `>= 1` palier valide et qu'aucun en-tête/palier `AVAILABLE TRADES` n'existe, `noAvailableStock = true`.
  - Support de `1:` + fragment numérique débordant à droite de `splitX` (retrait du `:` terminal avant reconstruction `1 : 696`).
- **Tests de régression & vérifications** :
  - Nouveau test `orderbook-ocr.test.ts` (`28/28`) couvrant les 2 dumps exacts (`COMPETING` à `y=231` avec `s for these two item`, `Stockr`, `I : 695`, `Offre court terme 1 : 697`, `Offre long terme 1 : 681` devant mur `4 080`, et `COMPETING` à `y=281` avec `Spock`, `1 • 697`, `1:` + `696`, 6 paliers jusqu'à `> 1 : 680 (20550)`).
  - Nouveau test Rust `pass2_crop_never_overlaps_perfect_exalted_or_exalted_orb_labels` (`50/50` unitaires + `1/1` régression OCR).
  - `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm test` (`45/45` fichiers, `408/408` tests), `npm run build:overlay`, `cargo check` et `cargo test` OK.

### Unification `Offres Live` dans `CURRENCY EXCHANGE`, `Routes` bidirectionnelles & correctif `buildReadyOrder` (Terminée)
- **4 onglets unifiés & barre supérieure partagée (`CurrencyExchangePanel.tsx`, `OrderbookCard.tsx`, `App.tsx`, `styles.css`, `i18n/en.ts`, `i18n/fr.ts`)** :
  - Intégration d'`Offres Live` (`live`) comme **1er sous-onglet** de `CURRENCY EXCHANGE` : **`Offres Live`** | **`Routes`** (EN : `Live Book` | `Routes`) | **`Marché`** | **`Achat / Vente`**.
  - État unique partagé remonté dans `App.tsx` (`{ wantId, haveId, qty, qtySide: 'want' | 'have' }`) et barre supérieure commune aux onglets `Offres Live` et `Routes` : `JE VEUX` (gauche) | `⇄` | `J'AI` (droite), sélecteur **`À vendre (J'ai)` | `Voulue (Je veux)`** + `[Qté]` + presets adaptés, et chips rapides **`Devise : Exalt | Chaos | Divine`** remplaçant automatiquement la devise du bon côté (`resolvePivotReferenceSide`).
  - `OrderbookCard` supporte le mode `embedded` (masque les barres paire/quantité dupliquées, garde le bandeau `< Optimiseur` et `Valider à ce prix`, affiche un état vide utile avec badge devise optimale + raccourci `Comparer les routes` lorsqu'aucun scan live n'existe pour la paire active).
  - Routage cohérent : `Alt+E` chez Ange et l'Optimiseur ouvrent `CURRENCY EXCHANGE -> Offres Live` (`optimizerContext` et `positionOverlayForOrderbook` préservés, `user_anchor` / `is_pinned` / `scan_seq` / `hide_for_ocr_if_overlapping` intacts) ; le badge devise ou `Comparer les routes` bascule vers `Routes` avec exactement la même paire, `qtySide` et `qty` ; `CurrencyCard` ouvre `Offres Live` si un carnet live frais (`<= 3 min`) existe pour la paire, sinon `Routes`.
  - Déduplication : lorsqu'un carnet live frais existe pour la paire active, `Routes` remplace la boîte `Ordre prêt à saisir` par un rappel compact + bouton **`Voir les ordres sur le carnet live -> Offres Live`**.
- **Moteur `Routes` 100 % bidirectionnel (`packages/core/src/pricing/currency-router.ts`, `index.ts`, `tsconfig.pure.json` intact)** :
  - Extension de `findBestExchangeRoutes(..., qtySide: 'have' | 'want')` : en mode `want` (`Voulue = 1 Perfect Exalted Orb`), calcule le coût total en `J'ai` pour `Direct`, `Via Chaos` et `Via Divine` (pivots entiers arrondis au plafond avec `surplusWant` éventuel, jamais d'`Indispo` factice `Min. 368 ex`), trie par coût net le plus bas et affiche `-X% moins cher` / `+X% plus cher`.
  - Ajout de `resolveSmartDefaultPairState` (bascule auto vers `qtySide: 'want', qty: 1` quand `wantEx / haveEx > 5`) et `resolvePivotReferenceSide`.
- **Correctif `Je veux: 1 / J'ai: 1000` dans `Ordre prêt à saisir` (`buildReadyOrder`)** :
  - Extraction de la fonction pure `buildReadyOrder` (déléguée par `computeCleanExchangeOrder`) : en `qtySide: 'have'` avec `1000 ex` contre `Perfect Exalted Orb` à `747`, calcule `wantInt = 1`, recalcule `haveUsed = 747` (`253 ex laissés`, jamais `1000`) et applique la cible `Ordre limite` au taux réel (`1 : 702`, `298 ex laissés`). En budget insuffisant (`1 ex`), expose explicitement `belowOneUnitWarning` (`Min. 747 ex pour 1 Perfect Exalted Orb`).
  - Parité i18n EN/FR complète, zéro emoji système et zéro `~` devant les nombres (hors bouton `~price`) dans les écrans et modules modifiés.
- **Tests & vérifications** :
  - 5 nouveaux tests unitaires dans `packages/core/test/currency-router.test.ts` (`17/17` : `Perfect Exalted Orb <-> Exalted Orb` en `want: 1`, `Via Chaos` gagnant sur taux GGG live en `want`, `have: 1000` -> `1 : 747` `253 laissés` & limite `1 : 702` `298 laissés`, `have: 1` -> `Min. 747`, `resolveSmartDefaultPairState` & `resolvePivotReferenceSide`).
  - `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm test` (`45/45` fichiers, `413/413` tests), `npm run build:overlay`, `cargo check` et `cargo test --lib` (`50/50` tests Rust, 0 warning) OK.

### Correctifs UX & précision `CURRENCY EXCHANGE` (Quantité inline façon Ange, surplus `Routes`, gain reçu `Offres Live`, retour unique) (Terminée)
- **Quantité intégrée dans `JE VEUX` / `J'AI` (`CurrencyExchangePanel.tsx`, `styles.css`)** :
  - Suppression complète du toggle redondant `À vendre (J'ai) | Voulue (Je veux)` ; un champ numérique compact est intégré à droite de chaque bloc (`[Je veux : Chaos Orb | 11]` `⇄` `[J'ai : Preserved Cranium | 2]`).
  - Mise en avant dorée du côté actif (`qtySide`), affichage atténué de la quantité estimée côté opposé (synchronisée sur `Achat direct` si un carnet live frais existe, sinon sur `buildReadyOrder` / taux) ; le focus ou la saisie sur le champ inactif bascule automatiquement `qtySide` sans clic supplémentaire.
  - Barre utilitaire unique compacte sous la paire : presets rapides à gauche (s'appliquant au côté actif, incluant le stock Optimiseur si actif) et `Devise : [Exalt] [Chaos] [Divine]` à droite. Inversion `⇄` bascule simultanément les paires et `qtySide`.
- **Garde-fou surplus excessif dans `Routes` (`packages/core/src/pricing/currency-router.ts`, `CurrencyExchangePanel.tsx`, `i18n/en.ts`, `i18n/fr.ts`)** :
  - En mode `qtySide: 'want'`, toute route 2 étapes imposant un coût `> 1.5x` `Direct` ou un surplus `> 50%` de la quantité voulue reçoit `hasExcessSurplus: true` / `minViableHaveQty` et n'est jamais promue `Optimale` devant `Direct`.
  - Elle reste visible en dessous avec le libellé clair **`Rentable dès {min} u (+{pct}% taux · {surplus} {unit} de surplus)`** (ou `Dès {min} u ({surplus} {unit} de surplus)`).
- **Gain réel `+X` côté reçu sur `Offres Live` (`packages/core/src/pricing/orderbook-ocr.ts`, `OrderbookCard.tsx`, `i18n/en.ts`, `i18n/fr.ts`)** :
  - Exposition de `gainWantQty` et `gainWantPct` sur `OrderbookStrategy` lorsque `qtySide === 'have'` conserve le même `haveQty` que `Achat direct` (`11:2` vs `12:2` → **`+1 chaos · +9%`** au lieu de `éco. 0.1 u · -6%`).
  - `éco. N u · -X%` reste réservé aux cartes consommant réellement moins d'unités côté `J'ai`.
- **Suppression du double bouton retour (`App.tsx`)** :
  - `HeaderBar` n'affiche plus `< Retour à ...` en mode `CURRENCY EXCHANGE` (`exchangeBackLabel={undefined}`) et conserve le sous-titre de paire cohérent (`CHAOS ORB <-> PRESERVED CRANIUM`) ; le lien de retour unique reste dans la barre d'onglets (ou dans le bandeau Optimiseur sur `Offres Live`).
- **Tests & vérifications** :
  - `packages/core/test/currency-router.test.ts` (`18/18` : `want: 2 Chaos`, `have: Preserved Cranium` → `Direct` `1 Cranium` reste `Optimale` devant `Via Divine` `4 Cranium` avec `+17.43 chaos` de surplus).
  - `packages/core/test/orderbook-ocr.test.ts` (`29/29` : `qtySide: 'have'`, `have: 2`, `11:2` vs `12:2` → `gainWantQty: 1`, `gainWantPct: 9.1`).
  - `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm test` (`45/45` fichiers, `415/415` tests), `npm run build:overlay`, `cargo check` et `cargo test --lib` (`50/50` tests Rust, 0 warning) OK.

### Symétrie focus quantité opposée, lisibilité `= N` & synchronisation route optimale (`CURRENCY EXCHANGE`) (Terminée)
- **Helpers purs de transition (`packages/core/src/pricing/currency-router.ts`, `index.ts`, `tsconfig.pure.json` intact)** :
  - Ajout de `normalizeOppositeQtyValue`, `activateOppositeQtySide(state, targetSide, displayedOppositeValue)` et `swapExchangePair(state)`.
  - Au focus/clic sur le champ inactif, adopte systématiquement la valeur actuellement affichée (`>= 1` arrondi entier, `(0, 1)` conservé à 2 décimales) avant de basculer `qtySide`, garantissant zéro saut de volume ni changement de route optimale tant qu'aucun chiffre n'est saisi.
  - Garde `lastEmittedRef` dans `CurrencyExchangePanel.tsx` empêchant les props `initial*` de répercuter en boucle un état local fraîchement émis.
- **Lisibilité, synchro live & presets explicites (`CurrencyExchangePanel.tsx`, `styles.css`)** :
  - Champ opposé rehaussé (`rgba(235, 227, 210, 0.84)`, bordure neutre visible, préfixe discret `=`, `tabular-nums`, animation flash `260 ms` respectant `prefers-reduced-motion` à chaque changement dynamique) vs champ actif doré plein (`#fff6d6`).
  - Calcul dynamique de la valeur opposée adossé à la **route optimale/sélectionnée** dans `Routes` (`58.3` pour `Via Divine` sur `10 Preserved Cranium`, `11` pour `Direct` sur `2`) et à la **carte recommandée / achat direct** dans `Offres Live`.
  - Sélection automatique du texte (`select-all` préservé via `selectAllOnMouseUpRef`) au clic de bascule vers le champ opposé.
  - Rappel icône + nom court de la devise active juste avant les presets `1 | 10 | 50 | 100` (`.cep-preset-owner`) pour lever toute ambiguïté.
- **Tests & vérifications** :
  - Nouveau test dans `packages/core/test/currency-router.test.ts` (`19/19` : `10 Cranium -> 58.3 Chaos -> clic Je veux = 58 / Via Divine`, `10 Chaos -> 2 Cranium -> clic J'ai = 2 / Direct`, `swapExchangePair`, `normalizeOppositeQtyValue`).
  - `npm run build:core`, `npm run typecheck`, `npm test` (`45/45` fichiers, `416/416` tests), `npm run build:overlay`, `cargo check` et `cargo test --lib` (`50/50` tests Rust, 0 warning) OK.

### Comparatif 3 devises en `ex`, reliquat canonique `computeWholeStepOrder` & alignement badge `Offres Live` (Terminée)
- **Bloc 1 « Meilleure devise pour `<Item>` » dans `Routes` (`CurrencyExchangePanel.tsx`, `styles.css`, `i18n/en.ts`, `i18n/fr.ts`)** :
  - Mini-tableau comparatif de 3 lignes cliquables (**`Divine`**, **`Chaos`**, **`Exalt`**) en tête de `Routes`, alimenté par la même fonction `evaluateLivePairCurrencyChoice` que le badge d'`Offres Live` : **Devise** (+ pill `Meilleure`), **Ordre réel** (`2 div (7 u · 1 laissé)`, `44 chaos (8 u)`, `617 ex (8 u)` ou `Min. 4 u`), **Valeur (`ex`)** (`105 ex/u`, `736 ex`, écart `%` avec nuance `+4% direct · +19% taux` si arrondi significatif), **Gold** (`1.6kg`, `7.0kg`, `74kg`).
  - Cliquer une ligne bascule la devise active tout en conservant les 3 lignes côte à côte. Titre de section distinct **`Routes vers <Devise>`** au-dessus du bloc 2 (`Direct`, `Via Divine`, `Via Exalt` / `Via Chaos`).
- **Reliquat unifié & écart `%` équitable (`packages/core/src/pricing/currency-router.ts`, `index.ts`, `tsconfig.pure.json` intact)** :
  - Extraction de **`computeWholeStepOrder(haveBudget, rateWantPerHave)`** partagé par `Direct`, l'étape 1 des routes `Via ...`, et `buildReadyOrder` : sur `8 Preserved Cranium` à `3.04 : 1 div`, tous retournent **`wantInt = 2`**, **`haveUsed = 7`**, **`leftoverHave = 1`** (plus jamais `2 laissés` vs `1 laissé`).
  - En mode `qtySide: 'have'`, l'écart `%` des routes 2 étapes est comparé **à quantité réellement vendue égale** (`step1HaveUsed * directRate`), et le reliquat resté dans le coffre est valorisé dans `netValueExalted` (plus de faux `-13.0%` causé par `1` unité non vendue ; affichage **`sur 7 u · 1 laissé`**).
- **Alignement du badge `Offres Live` (`packages/core/src/pricing/currency-advisor.ts`, `OrderbookCard.tsx`)** :
  - Extension de `LivePairCurrencyOption` (`quoteQtyInt`, `itemUsedQty`, `leftoverItemQty`, `totalExForUsed`, `effectiveUnitEx`, `directOrderDiffVsCurrentPct`, `formattedOrderRate`) et `LivePairCurrencyEvaluation` (`itemQty`, `directOrderDiffPct`, `roundingGapAlert`).
  - Dès que l'arrondi entier rogne `>= 5` points sur l'avantage marché, le badge d'`Offres Live` l'affiche explicitement (`Divine +X% direct · +19% taux`) en parfaite cohérence avec le Bloc 1 de `Routes`.
- **Tests & vérifications** :
  - Nouveau test de régression dans `packages/core/test/currency-router.test.ts` (`20/20` : reproduction exacte `8 Preserved Cranium`, `1 div = 368 ex`, `Chaos 5.58/u`, `Exalt 77.2/u`, `Divine 3.04 : 1` -> `haveUsed = 7`, `leftover = 1` partout, `Via Divine -> Chaos` à `-0.4%` réel et non `-13.0%`, `roundingGapAlert = true`).
  - `npm run build:core`, `npm run typecheck`, `npm test` (`45/45` fichiers, `417/417` tests), `npm run build:overlay`, `cargo check` et `cargo test --lib` (`50/50` tests Rust, 0 warning) OK.

### Grille `MEILLEURE DEVISE`, séparateurs milliers & cache multi-paires `Offres Live` (Terminée)
- **Correctif chevauchement badge `MEILLEURE` (`styles.css`, `CurrencyExchangePanel.tsx`)** :
  - Grille `.cep-curr-thead, .cep-curr-row` élargie (`minmax(150px, auto) minmax(130px, 1fr) minmax(135px, auto) minmax(54px, auto)`, `column-gap: 12px`), `white-space: nowrap` sur `.cep-curr-cell-name` et `flex-shrink: 0` sur `.cep-curr-best-pill` pour éliminer tout débordement sur `ORDRE RÉEL` (EN et FR).
  - Formatage des milliers appliqué dans `ORDRE RÉEL` via `formatSmartOrderQty` (`2 657 ex (35 u)`).
- **Cache des carnets live par paire (`apps/overlay/src/utils/live-orderbook-cache.ts`, `App.tsx`, `CurrencyExchangePanel.tsx`, `OrderbookCard.tsx`, `i18n/en.ts`, `i18n/fr.ts`)** :
  - Ajout du cache `liveOrderbooksByPair` indexé par clé de paire normalisée (`buildLiveOrderbookPairKey`) : naviguer entre onglets ou changer de devise ne détruit plus aucun carnet déjà scanné ni son horodatage.
  - Retour intelligent vers `Offres Live` via `resolveReturnToLiveBookSelection` : si la paire active a son propre carnet, elle s'affiche directement ; sinon, restaure le dernier carnet scanné (en priorité le même item dans une autre devise), conserve la quantité de l'item commun (`J'ai = 35 Preserved Cranium`), réoriente au besoin et affiche le bandeau informatif `Dernier carnet affiché (Chaos) · Alt+E chez Ange pour scanner Divine`.
  - En cas de changement manuel vers une devise non scannée **depuis** `Offres Live`, reste sur la devise demandée pour permettre `Alt+E` et propose le bouton 1-clic **`Revenir au dernier carnet (Chaos · HH:MM:SS)`**.
- **Tests & vérifications** :
  - Nouveau fichier `apps/overlay/test/live-orderbook-cache.test.ts` (`2/2` : restauration `Chaos <-> Preserved Cranium` avec `qty = 35` conservée et `fallbackNotice` `Divine` + recherche exacte et réorientation inverse).
  - `npm run build:core`, `npm run typecheck` (`tsconfig.pure.json` intact), `npm test` (`46/46` fichiers, `419/419` tests), `npm run build:overlay`, `cargo check` et `cargo test --lib` (`50/50` tests Rust, 0 warning) OK.
