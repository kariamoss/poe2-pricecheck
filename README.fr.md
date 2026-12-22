<p align="center">
  <img src="./assets/icon.png" alt="Icône PoE2 Pricecheck" width="96" />
</p>

<h1 align="center">PoE2 Pricecheck</h1>

<p align="center">
  <strong>Overlay de price-check et compagnon Currency Exchange 100 % local pour Path of Exile 2.</strong><br />
  Sans Overwolf · Sans pub · Sans compte tiers · Style natif PoE2 · Interface Anglais &amp; Français.
</p>

<p align="center">
  <a href="https://kariamoss.github.io/poe2-pricecheck/"><strong>Site web &amp; Téléchargement</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/kariamoss/poe2-pricecheck/releases/latest">Releases</a>
  &nbsp;·&nbsp;
  <a href="./README.md">English version</a>
</p>

<p align="center">
  <img src="./assets/fr/preview.jpg" alt="Aperçu de PoE2 Pricecheck en jeu" width="440" />
</p>

---

## Pourquoi cet outil ?

* **Léger et 100 % local (sans Overwolf)** : développé en Tauri v2, aucune télémétrie, et mise en veille automatique dès que Path of Exile 2 est fermé.
* **Style natif PoE2** : police *Fontin*, cartouches par rareté, badges d'affixes (`P1`–`S8`, `Frac`, `Imp`, `Σ`) et vraies icônes d'orbes.
* **Calibré sur la méta** : sélectionne automatiquement les affixes qui font la valeur de l'objet sur la ligue en cours, mis à jour sans réinstaller l'application.
* **Respectueux des quotas GGG** : cache de 90 s, jauge API en temps réel, et modules Currency instantanés (`< 50 ms`, zéro requête Trade2).
* **Mises à jour en 1 clic** : mise à jour directement depuis l'overlay en conservant tous vos réglages et le démarrage avec Windows.

---

## Fonctionnalités

### 1. Price-check d'équipement, Uniques &amp; Craft (`Alt + E`)
* **Prix fiable en un coup d'œil** : fourchette estimée, score de confiance (filtrage anti *price-fixers*), devise réelle du marché (*Exalt*, *Chaos*, *Divine*, *Alchemy*), copie `~price` en 1 clic et lien `Trade ↗`.
* **Filtres transparents &amp; craft** : repères des stats agrégées (`→ pDPS`, `→ Rés.`, `→ Vie`), ajustement rapide (`Exact`, `-5%`, `-10%`, `-15%`), inspection des offres concurrentes (`👁`) et filtres de base (*Base exacte*, *iLvl*, *Rareté*, *Empty Prefix / Suffix*).
* **Analyseur Recombinateur (`⚗`)** : compare deux objets de votre historique récent, propose le Top 3 des combinaisons (`1+1`, `2+1`, `2+2`) avec scoring de synergie et estimation de rentabilité à la demande.

---

### 2. Devises &amp; Compagnon Currency Exchange (`Alt + E` / `Alt + C`)
* **Fiche Currency instantanée (`Alt + E`)** : valeur unitaire et totale du stack, courbe 7 jours **face à la Divine** (ou face à l'Exalt et au Mirror pour la Divine Orb), profil de cycle de ligue et comparateur **Exalt / Chaos / Divine** incluant le coût en Gold. Fonctionne dans l'inventaire, le stash et directement chez Alva/Ange.
* **Compagnon Currency Exchange (`Alt + C`)** :
  * **Échanges** : compare l'échange direct et les **échanges en 2 étapes** (via Exalt, Chaos ou Divine) avec coût en Gold et quantités prêtes à saisir (*Étape 1 / Étape 2*).
  * **Marché** : classe les meilleures réserves liquides par tranche de budget (`< 1 div`, `1–15 div`, `15+ div`) et signale les monnaies en érosion.
  * **Achat / Vente** : repère les meilleurs écarts horaires sur les paires liquides.

<p align="center">
  <img src="./assets/fr/currency-card.jpg" alt="Fiche Currency instantanée" width="49%" />
  <img src="./assets/fr/currency-exchange.jpg" alt="Compagnon Currency Exchange en 2 étapes" width="49%" />
</p>

---

### 3. Offres Live chez Alva / Ange (`Alt` maintenu + `E`)
Maintenez `Alt` sur **Market Ratio** puis appuyez sur `E` pour lire en direct les tableaux *Available / Competing Trades* via l'OCR local Windows — positionné juste à côté de la fenêtre pour ne jamais masquer vos cases de saisie :
* **Vrai écart actuel** (sans être trompé par les offres extrêmes) et détection automatique des **murs de stock**.
* **3 stratégies classées de la plus rapide à la plus patiente** :
  * **Achat direct** — échange immédiat au meilleur prix dispo (avec simulation de slippage).
  * **Offre court terme** — ignore les mini-offres négligeables en tête pour se placer devant la vraie file.
  * **Offre long terme** — se place juste devant le gros mur de stock pour maximiser l'économie pendant vos maps.

<p align="center">
  <img src="./assets/fr/offres-live.jpg" alt="Analyse des Offres Live chez Ange" width="540" />
</p>

---

### 4. Aides Endgame : Waystones, Ritual &amp; Puits des Âmes
* **Waystones, Precursor Tablets, Reliques Sanctum &amp; Charms** : filtres dédiés (*Tier*, *Corrupted*, *Pack Size*, *Rarity*, *Revives*…).
* **Faveurs Ritual (`Alt + E`)** : valorisation instantanée des *Omens*, clés et stacks (`0` requête Trade2), détection du coût en **Tribute**, ratio `ex / 1 000 Tribute`, verdict (*Jackpot*, *Rentable*, *Moyen*, *Skip*) et coût de **Defer** (*Patient Devotion* pris en charge).
* ***The Well of Souls* / Puits des Âmes (`Desecrated`, `Alt + E`)** : lecture OCR locale des 3 choix *Desecrated*, classement par poids méta, gains de stats (`+Vie`, `+eDPS`…) et estimation de prix simulée à la demande.


<p align="center">
  <img src="./assets/fr/endgame-tools.jpg" alt="Aide Puits des Âmes et Ritual dans PoE2" width="100%" />
</p>

---

## Installation (Windows)

1. Téléchargez **`PoE2 Pricecheck_x.x.x_x64-setup.exe`** depuis **[GitHub Releases](https://github.com/kariamoss/poe2-pricecheck/releases/latest)**.
2. Lancez l'installateur. Les versions suivantes se mettent à jour en 1 clic directement dans l'overlay sans perdre vos paramètres.

> **Windows SmartScreen :** l'application gratuite n'étant pas signée par un certificat commercial, Windows peut afficher *« Windows a protégé votre ordinateur »* lors de la première installation. Cliquez sur **Informations complémentaires** → **Exécuter quand même**.

---

## Utilisation en jeu

**Prérequis :** Path of Exile 2 en mode **Windowed Fullscreen** (ou **Windowed**) et langue du client en **English**.

| Action | Contrôle |
| --- | --- |
| **Estimer un objet / currency / Ritual / Puits des Âmes** | `Alt + E` |
| **Analyser les Offres Live** *(sur Market Ratio chez Alva/Ange)* | Maintenir `Alt` + `E` |
| **Ouvrir le compagnon Currency Exchange** | `Alt + C` |

---

<details>
<summary><strong>Réglages disponibles (⚙) &amp; récupération du POESESSID (optionnel)</strong></summary>

* **Langue (`Auto` / `English` / `Français`)** : s'adapte automatiquement à la langue Windows et bascule à chaud sans redémarrer.
* **Démarrage avec Windows &amp; veille auto** : sans droits admin ; les raccourcis globaux sont libérés dès que PoE2 est fermé.
* **Interface &amp; Price-check** : échelle (`85%` à `130%`), police (*Fontin* ou *Sans-serif*), tolérance par défaut (`Exact` à `-15%`), filtre de devise, option *Patient Devotion* (Ritual), synchronisation auto des poids méta et mises à jour en 1 clic.
* **Session Path of Exile (`POESESSID`, optionnel)** : augmente vos quotas de requêtes Trade2.
  1. Connectez-vous sur [pathofexile.com](https://www.pathofexile.com) puis appuyez sur `F12`.
  2. Ouvrez **Application** (Chrome/Edge) ou **Stockage** (Firefox) → **Cookies** → `https://www.pathofexile.com`.
  3. Copiez la valeur de `POESESSID` dans **⚙ Réglages**. *(Stocké uniquement sur votre PC, envoyé uniquement à `pathofexile.com`.)*

</details>

<details>
<summary><strong>Questions fréquentes (dépannage rapide)</strong></summary>

* **`Alt + E` ne fait rien en jeu :** vérifiez que PoE2 est en **Windowed Fullscreen**. Si PoE2 est lancé en administrateur, lancez aussi PoE2 Pricecheck en administrateur (ou retirez le mode admin sur PoE2).
* **Jauge API pleine / cooldown :** le site officiel, le marché intégré et l'overlay partagent le même quota. Le cache de 90 s limite les appels et renseigner un `POESESSID` augmente la marge.
* **Jeu en français :** la lecture des objets nécessite le client PoE2 en **English** (l'interface de l'overlay, elle, est disponible en français et en anglais).

</details>

---

## Remerciements

PoE2 Pricecheck s'appuie sur le travail remarquable de la communauté et de l'écosystème open source :

* **[poe.ninja](https://poe.ninja)** — taux de change, tendances sur 7 jours et icônes de l'économie Path of Exile 2.
* **[API officielle Path of Exile 2 Trade2](https://www.pathofexile.com/trade2)** *(Grinding Gear Games)* — annonces en direct, métadonnées d'objets/affixes et données du Currency Exchange.
* **[Tauri](https://tauri.app)** — framework desktop natif léger permettant cet overlay sans Overwolf et les mises à jour signées en 1 clic.
* **[Fontin](https://www.exljbris.com/fontin.html)** de Jos Buivenga *(conversion TrueType par Charles Dye)* — police serif fidèle à l'esthétique de PoE2.

*Non affilié à Grinding Gear Games et non approuvé par Grinding Gear Games.*
