<p align="center">
  <img src="./assets/icon.png" alt="Icône PoE2 Pricecheck" width="96" />
</p>

<h1 align="center">PoE2 Pricecheck</h1>

<p align="center">
  <strong>Overlay de price-check et compagnon Currency Exchange 100 % local pour Path of Exile 2.</strong><br />
  Sans Overwolf, sans pub, sans compte tiers — pensé pour s'intégrer au style natif du jeu.
</p>

<p align="center">
  <img src="./assets/preview.jpg" alt="Price-check d'un équipement en jeu" width="520" />
</p>

---

## Pourquoi cet outil ?

* **Léger et 100 % local** : pas d'Overwolf, pas de télémétrie, veille automatique dès que Path of Exile 2 est fermé.
* **Style natif PoE2** : police *Fontin*, cartouches par rareté, badges d'affixes (`P1`–`S8`, `Frac`, `Imp`, `Σ`) et vraies icônes d'orbes.
* **Calibré sur la méta** : sélectionne automatiquement les affixes qui font la valeur de l'objet sur la ligue en cours, mis à jour sans réinstaller l'application.
* **Respectueux des quotas GGG** : cache de 90 s, jauge API en temps réel, et modules Currency instantanés (`< 50 ms`, zéro requête Trade2).

---

## Fonctionnalités

### 1. Price-check d'équipement, Uniques & Craft
* **Prix fiable en un coup d'œil** : fourchette estimée, score de confiance (filtrage anti *price-fixers*), devise réelle du marché (*Exalt*, *Chaos*, *Divine*, *Alchemy*), copie `~price` en 1 clic et lien `Trade ↗`.
* **Filtres transparents** : repères des stats agrégées (`→ pDPS`, `→ Rés.`, `→ Vie`), ajustement rapide (`Exact`, `-5%`, `-10%`, `-15%`), inspection des offres concurrentes (`👁`) et filtres crafteur (*Base exacte*, *iLvl*, *Empty Prefix / Suffix*).
* **Analyseur Recombinateur (`⚗`)** : compare deux objets de votre historique récent, propose le Top 3 des combinaisons (`1+1`, `2+1`, `2+2`) avec scoring de synergie et estimation de rentabilité à la demande.

---

### 2. Devises & Compagnon Currency Exchange (`Alt + E` / `Alt + C`)
* **Fiche Currency instantanée (`Alt + E`)** : valeur unitaire et totale du stack, courbe 7 jours **face à la Divine**, profil de cycle de ligue (réserve de valeur vs monnaie à convertir tôt) et comparateur **Exalt / Chaos / Divine** incluant le coût en Gold. Fonctionne dans l'inventaire, le stash et directement dans les menus d'Alva/Ange.
* **Compagnon Currency Exchange (`Alt + C`)** :
  * **Échanges** : compare l'échange direct et les **échanges en 2 étapes** (via Exalt, Chaos ou Divine) avec coût en Gold et quantités prêtes à saisir (`Étape 1` / `Étape 2`).
  * **Marché** : classe les meilleures réserves liquides par tranche de budget (`< 1 div`, `1–15 div`, `15+ div`) et les monnaies en érosion.
  * **Achat / Vente** : repère les meilleurs écarts horaires sur les paires liquides.

<p align="center">
  <img src="./assets/currency-card.png" alt="Fiche Currency instantanée" width="420" />
  &nbsp;
  <img src="./assets/currency-exchange.png" alt="Compagnon Currency Exchange en 2 étapes" width="420" />
</p>

---

### 3. Offres Live chez Alva / Ange (`Alt` maintenu + `E`)
En maintenant `Alt` sur **Market Ratio** puis en appuyant sur `E`, l'overlay lit en direct les tableaux *Available / Competing Trades* sans masquer vos cases de saisie :
* **Vrai écart actuel** (sans être trompé par les offres extrêmes) et détection des **murs de stock**.
* **3 ordres prêts à saisir** : *Instantané*, *Devancer la file* (1er rang en attente) et *Compromis* (~50 % de l'écart), avec économie réelle et coût en Gold.

<p align="center">
  <img src="./assets/offres-live.jpg" alt="Lecture des Offres Live chez Ange" width="680" />
</p>

---

### 4. Aides Endgame (Waystones, Ritual & Puits des Âmes)
* **Waystones, Tablets, Reliques & Charms** : filtres dédiés (Tier, Corrupted, Pack Size, Rarity, Revives…).
* **Faveurs Ritual (`Alt + E`)** : valorisation instantanée des *Omens*, clés et stacks via `poe.ninja`, détection du coût en **Tribute**, ratio `ex / 1 000 Tribute`, verdict (`Jackpot`, `Rentable`, `Moyen`, `Skip`) et coût de **Defer** (*Patient Devotion* pris en charge).
* ***The Well of Souls* / Puits des Âmes (`Alt + E`)** : lecture locale des 3 choix *Desecrated*, classement par poids méta, gains de stats (`+Vie`, `+eDPS`…) et estimation de prix simulée.

<p align="center">
  <img src="./assets/endgame-tools.jpg" alt="Lecture des choix du Well of Souls" width="680" />
</p>

---

## Installation (Windows)

1. Téléchargez **`PoE2 Pricecheck_x.x.x_x64-setup.exe`** depuis la page **[Releases](https://github.com/kariamoss/poe2-pricecheck/releases/latest)**.
2. Lancez l'installateur (vos réglages et le démarrage automatique sont conservés lors des mises à jour).

> **Windows SmartScreen :** l'application n'étant pas signée par un certificat commercial, cliquez sur **Informations complémentaires** → **Exécuter quand même** au premier lancement.

---

## Utilisation en jeu

**Prérequis :** Path of Exile 2 en mode **Windowed Fullscreen** (ou **Windowed**) et langue du client en **English**.

| Action | Contrôle |
| --- | --- |
| **Estimer l'objet / la currency sous le curseur** | `Alt + E` |
| **Analyser les Offres Live** *(sur Market Ratio chez Alva/Ange)* | Maintenir `Alt` + `E` |
| **Ouvrir le compagnon Currency Exchange** | `Alt + C` |
| **Fermer / Épingler / Déplacer** | `Échap` · Épingle `📌` · Glisser la barre de titre |
| **Historique (5 derniers objets) & Convertisseur** | `‹ 2/5 ›` · Clic sur `1 div = X ex` |
| **Réglages** | Icône `⚙` (ou clic droit sur l'icône près de l'horloge) |

---

<details>
<summary><strong>Réglages disponibles (⚙) & récupération du POESESSID (optionnel)</strong></summary>

* **Démarrage avec Windows & veille auto** : activable sans droits admin ; les raccourcis sont automatiquement libérés quand PoE2 est fermé.
* **Interface & Price-check** : échelle (`90%` à `130%`), police (*Fontin* ou *Sans-serif*), tolérance par défaut (`Exact` à `-15%`), filtre de devise, option *Patient Devotion* (Ritual), mise à jour auto des poids méta et alerte de nouvelles versions.
* **Session Path of Exile (`POESESSID`, optionnel)** : augmente vos quotas de requêtes Trade2.
  1. Connectez-vous sur [pathofexile.com](https://www.pathofexile.com) puis appuyez sur `F12`.
  2. Ouvrez **Application** (Chrome/Edge) ou **Stockage** (Firefox) → **Cookies** → `https://www.pathofexile.com`.
  3. Copiez la valeur de `POESESSID` dans **⚙ Réglages**. *(Stocké uniquement sur votre PC, envoyé uniquement à `pathofexile.com`.)*

</details>

<details>
<summary><strong>Questions fréquentes (dépannage rapide)</strong></summary>

* **`Alt + E` ne fait rien en jeu :** vérifiez que PoE2 est en **Windowed Fullscreen**. Si PoE2 est lancé en administrateur, lancez aussi PoE2 Pricecheck en administrateur (ou retirez le mode admin sur PoE2).
* **Jauge API pleine / cooldown :** le site officiel et le trade intégré partagent le même quota que l'overlay. Le cache de 90 s limite les appels et renseigner un `POESESSID` augmente la marge.
* **Jeu en français :** non supporté pour le moment, le client PoE2 doit être en **English**.

</details>
