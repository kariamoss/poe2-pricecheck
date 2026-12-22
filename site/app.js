(() => {
  'use strict';

  const RELEASE_API = 'https://api.github.com/repos/kariamoss/poe2-pricecheck/releases/latest';
  const RELEASES_LATEST_URL = 'https://github.com/kariamoss/poe2-pricecheck/releases/latest';
  const RELEASE_CACHE_KEY = 'poe2-pricecheck-latest-release-v2';
  const RELEASE_CACHE_TTL_MS = 15 * 60 * 1000;
  const LANG_STORAGE_KEY = 'poe2-pricecheck-site-lang';

  const TRANSLATIONS = {
    en: {
      docTitle: 'PoE2 Pricecheck — Free Local Path of Exile 2 Price Check Overlay (No Overwolf)',
      skip: 'Skip to content',
      navFeatures: 'Features',
      navShortcuts: 'Shortcuts',
      navFaq: 'FAQ',
      heroTitle: 'Free, Local Price Check Overlay for Path of Exile 2',
      heroSubtitle:
        'Native Windows overlay with meta-calibrated item filters, instant currency pricing, 2-step Alva/Ange routing, and live orderbook OCR — built with Tauri v2, zero bloat, and automatic sleep when PoE2 closes.',
      specFree: 'Free',
      specNoOverwolf: 'No Overwolf',
      specLocal: '100% Local',
      specOpenSource: 'Open Source',
      specUpdates: '1-Click Updates',
      downloadCta: 'Download for Windows',
      quickStartCta: 'Quick Start & Shortcuts',
      releaseMetaFallback: 'Windows 10/11 (x64) · Opens GitHub Releases',
      releaseMetaApiError: 'Windows 10/11 (x64) · API unavailable — opens GitHub Releases',
      releaseMetaNoAsset: '{version} · Windows 10/11 (x64) · Opens GitHub Releases',
      releaseMetaFormat: '{version} · Windows 10/11 (x64) · {size}',
      releaseMetaNoSize: '{version} · Windows 10/11 (x64)',
      releaseNotesLink: 'Release notes',
      featuresTitle: 'Built for how Path of Exile 2 actually trades',
      featuresDesc:
        'Every view stays compact, legible, and grounded in real GGG market data — respecting API quotas with a 90-second cache and zero background noise.',
      f1Title: 'Equipment, Uniques & Crafting',
      f1Lead:
        'Price-check rares, uniques, jewels, flasks, and crafting bases in one keypress with transparent filters tailored to the active league meta.',
      f1p1: 'Meta-calibrated auto-filters fold contributing mods into unified stats (pDPS, total life, elemental resistance) and update automatically without reinstalling.',
      f1p2: 'Anti price-fixer floor estimation displays the actual listing currency (Exalted, Chaos, Divine, Alchemy), confidence score, 1-click ~price copy, and direct Trade2 link.',
      f1p3: 'Full competitor item tooltip inspection, roll tightening presets (Exact to -15%), base/iLvl/Empty Prefix & Suffix craft filters, and a built-in Recombinator analyzer comparing two items from recent history.',
      f2Title: 'Currency Card & 2-Step Exchange',
      f2Lead:
        'Instant currency valuation with zero Trade2 quota usage, paired with a dedicated Alva/Ange exchange router that finds cheaper 2-step conversions including Gold fees.',
      f2p1: '<strong>Currency Card (Alt + E):</strong> unit and stack value, 7-day trend vs Divine (or vs Exalt and Mirror for Divine Orbs), league-cycle alerts, and Exalt / Chaos / Divine comparator.',
      f2p2: '<strong>Trades:</strong> compares direct swaps against 2-step routes (Step 1 / Step 2 integer quantities) with real Gold fee estimates.',
      f2p3: '<strong>Market &amp; Buy / Sell:</strong> ranks liquid stores of value by budget tier and surfaces the widest hourly spreads.',
      f2cap1: 'Instant Currency Card — Alt + E',
      f2cap2: '2-Step Exchange Router — Alt + C',
      f3Title: 'Live Orderbook Offers at Alva / Ange',
      hotkeyHold: 'Hold Alt + E',
      f3Lead:
        'Hover Market Ratio, hold Alt, and press E to read the live Available / Competing Trades panel locally via Windows OCR — docked beside the exchange window so every input stays visible.',
      f3Note:
        'Calculates the true top-of-book gap (ignoring misleading extreme offers) and flags major stock walls automatically.',
      s1Name: 'Instant Buy',
      s1Tag: 'Fastest',
      s1Desc: 'Fills immediately at the best available ratio with live slippage simulation for your quantity.',
      s2Name: 'Short-term Order',
      s2Tag: 'Balanced',
      s2Desc: 'Skips negligible micro-offers at the top to jump directly ahead of the real competing queue.',
      s3Name: 'Long-term Order',
      s3Tag: 'Max savings',
      s3Desc: 'Places your order right in front of the main stock wall while you run maps.',
      f4Title: 'Endgame Helpers: Waystones, Ritual & The Well of Souls',
      f4Lead:
        'Dedicated scoring and local OCR tooling for late-game Path of Exile 2 mechanics where quick decisions matter most.',
      f4p1: '<strong>Waystones, Tablets, Relics &amp; Charms:</strong> dedicated filters covering Tier, Corrupted, Pack Size, Rarity, and Revives.',
      f4p2: '<strong>Ritual Tribute Analyzer:</strong> instant valuation of Omens, keys, and stacks with 0 Trade2 queries, ex / 1,000 Tribute ratio, verdict, and Defer cost (Patient Devotion supported).',
      f4p3: '<strong>The Well of Souls:</strong> local OCR reads all 3 Desecrated choices, ranks them by meta weight and synergy, and runs on-demand simulated price checks.',
      quickTitle: 'Quick Start & In-Game Shortcuts',
      quickDesc:
        'Run Path of Exile 2 in Windowed Fullscreen (or Windowed) mode with the game client language set to English. The overlay interface switches freely between English and French.',
      step1Title: 'Download the installer',
      step1Desc:
        'Grab the latest Windows x64 NSIS setup (.exe) directly from the download button above or GitHub Releases. No Overwolf or admin rights needed.',
      step2Title: 'Launch alongside PoE2',
      step2Desc:
        'Start PoE2 Pricecheck once. It sleeps automatically whenever the game is closed and stays ready in the Windows system tray.',
      step3Title: 'Hover & press a hotkey',
      step3Desc:
        'Point at any item, currency stack, Ritual reward, or Well of Souls prompt and press Alt + E. Future updates install in 1 click inside Settings.',
      thAction: 'Action',
      thContext: 'Context',
      thHotkey: 'Hotkey',
      sc1Action: 'Price check item, currency, Ritual, or Well of Souls',
      sc1Ctx: 'Hover item in inventory, stash, Ritual, or Desecrated panel',
      sc2Action: 'Analyze live orderbook offers',
      sc2Ctx: 'Hover Market Ratio inside Alva / Ange Currency Exchange',
      sc3Action: 'Open Currency Exchange companion',
      sc3Ctx: 'Anytime while Path of Exile 2 is focused',
      shortcutsNote: 'All shortcuts can be customized in Settings.',
      faqTitle: 'Frequently Asked Questions',
      faqDesc:
        'Everything to know about safety, Overwolf, SmartScreen, and optional Trade2 settings before installing.',
      q1: "Is it safe? Does it violate Grinding Gear Games' Terms of Service?",
      a1: 'PoE2 Pricecheck is 100% local, open source, and contains no ads, telemetry, or third-party account requirements. It only reads your clipboard or a local screen region via Windows OCR when you press an explicit hotkey, never modifies game memory or files, never automates gameplay inputs, and strictly respects official Path of Exile Trade2 API rate limits with a 90-second cache.',
      q2: 'Why does it not use Overwolf?',
      a2: 'Overwolf adds background services, ads, and unnecessary memory overhead. PoE2 Pricecheck is built directly with Tauri v2 as a lightweight native Windows desktop overlay that uses minimal resources and automatically enters standby mode whenever Path of Exile 2 is closed.',
      q3: 'Why does Windows SmartScreen show a warning on the first install?',
      a3: 'Because this free open-source tool is not signed with a paid commercial Authenticode certificate, Windows may display "Windows protected your PC" the first time you run the installer. Click More info, then Run anyway. Afterwards, 1-click in-app updates are cryptographically signed and verified automatically without reinstalling.',
      q4: 'What are the system and in-game requirements?',
      a4: 'You need Windows 10 or Windows 11 (64-bit) with Path of Exile 2 running in Windowed Fullscreen or Windowed mode so the overlay can appear on top of the game. The PoE2 game client language must be set to English for item parsing; the overlay interface itself supports both English and French.',
      q5: 'Do I need to configure a POESESSID?',
      a5: 'No, POESESSID is completely optional. Currency pricing and Currency Exchange views work with zero Trade2 queries, and equipment searches work without authentication. Adding your POESESSID in Settings only grants higher official Trade2 rate limits during heavy price-checking sessions; it is stored locally on your PC and sent solely to pathofexile.com.',
      footerReleases: 'Releases',
      footerSource: 'Source code',
      footerBug: 'Report a bug',
      creditsLabel: 'Built with & thanks to',
      creditNinja: 'economy rates & 7d trends',
      creditTrade: 'official listings & exchange data',
      creditTauri: 'lightweight native runtime',
      creditFontin: 'by Jos Buivenga',
      footerLegal: 'Not affiliated with or endorsed by Grinding Gear Games.',
    },
    fr: {
      docTitle: 'PoE2 Pricecheck — Overlay de Price-Check Gratuit et Local pour Path of Exile 2',
      skip: 'Aller au contenu',
      navFeatures: 'Fonctionnalités',
      navShortcuts: 'Raccourcis',
      navFaq: 'FAQ',
      heroTitle: 'Price\u2011check gratuit et local pour Path of Exile 2',
      heroSubtitle:
        'Overlay Windows natif avec filtres calibrés sur la méta, estimation instantanée des devises, échanges en 2 étapes chez Alva/Ange et OCR local du carnet d’ordres — conçu avec Tauri v2, sans pub et en veille auto dès que PoE2 est fermé.',
      specFree: 'Gratuit',
      specNoOverwolf: 'Sans Overwolf',
      specLocal: '100 % Local',
      specOpenSource: 'Open Source',
      specUpdates: 'MàJ en 1 clic',
      downloadCta: 'Télécharger pour Windows',
      quickStartCta: 'Démarrage rapide',
      releaseMetaFallback: 'Windows 10/11 (x64) · Ouvre GitHub Releases',
      releaseMetaApiError: 'Windows 10/11 (x64) · API indisponible — ouvre GitHub Releases',
      releaseMetaNoAsset: '{version} · Windows 10/11 (x64) · Ouvre GitHub Releases',
      releaseMetaFormat: '{version} · Windows 10/11 (x64) · {size}',
      releaseMetaNoSize: '{version} · Windows 10/11 (x64)',
      releaseNotesLink: 'Notes de version',
      featuresTitle: 'Pensé pour l’économie réelle de Path of Exile 2',
      featuresDesc:
        'Chaque panneau reste compact, lisible et appuyé sur les vraies données GGG — respectueux des quotas API avec un cache de 90 s et zéro processus superflu.',
      f1Title: 'Équipement, Uniques & Craft',
      f1Lead:
        'Évaluation d’un objet rare, unique, joyau, flasque ou base de craft en une touche, avec des filtres transparents calibrés sur la méta de la ligue.',
      f1p1: 'Les filtres automatiques regroupent les mods sources (pDPS, vie totale, résistances élémentaires) et se mettent à jour en arrière-plan sans réinstaller.',
      f1p2: 'Estimation plancher anti price-fixers affichant la vraie devise du marché (Exalted, Chaos, Divine, Alchemy), le score de confiance, la copie ~price en 1 clic et le lien direct Trade2.',
      f1p3: 'Inspection complète des objets concurrents, resserrement rapide des rolls (Exact à -15 %), filtres Base/iLvl/Empty Prefix & Suffix et analyseur Recombinateur comparant deux objets récents.',
      f2Title: 'Fiche Currency & Échange en 2 étapes',
      f2Lead:
        'Valorisation instantanée sans consommer de quota Trade2, associée à un compagnon Alva/Ange qui repère les trajets en 2 étapes les plus rentables, frais en Gold inclus.',
      f2p1: '<strong>Fiche Currency (Alt + E) :</strong> valeur unitaire et du stack, tendance 7 jours face à la Divine (ou Exalt et Mirror pour la Divine Orb), alertes de cycle et comparateur Exalt / Chaos / Divine.',
      f2p2: '<strong>Échanges :</strong> compare l’échange direct et les trajets en 2 étapes (quantités entières Étape 1 / Étape 2) avec estimation des frais en Gold.',
      f2p3: '<strong>Marché &amp; Achat / Vente :</strong> classe les réserves liquides par tranche de budget et met en avant les plus gros écarts horaires.',
      f2cap1: 'Fiche Currency instantanée — Alt + E',
      f2cap2: 'Routeur d’échange en 2 étapes — Alt + C',
      f3Title: 'Offres Live chez Alva / Ange',
      hotkeyHold: 'Alt maintenu + E',
      f3Lead:
        'Survol de Market Ratio puis Alt maintenu + E pour lire localement les tableaux Available / Competing Trades via l’OCR Windows — positionné à côté de la fenêtre pour laisser chaque champ visible.',
      f3Note:
        'Calcule le vrai écart en tête de carnet (en ignorant les offres extrêmes trompeuses) et détecte automatiquement les murs de stock.',
      s1Name: 'Achat direct',
      s1Tag: 'Immédiat',
      s1Desc: 'Exécution immédiate au meilleur ratio disponible avec simulation du dérapage selon la quantité.',
      s2Name: 'Offre court terme',
      s2Tag: 'Équilibré',
      s2Desc: 'Ignore les micro-offres négligeables en tête pour se placer devant la vraie file concurrente.',
      s3Name: 'Offre long terme',
      s3Tag: 'Économie max',
      s3Desc: 'Place l’ordre juste devant le principal mur de stock pendant les maps.',
      f4Title: 'Aides Endgame : Waystones, Ritual & Puits des Âmes',
      f4Lead:
        'Scoring dédié et OCR local pour les mécaniques endgame de Path of Exile 2 où chaque choix compte.',
      f4p1: '<strong>Waystones, Tablettes, Reliques &amp; Charmes :</strong> filtres dédiés Tier, Corrupted, Pack Size, Rarity et Revives.',
      f4p2: '<strong>Faveurs Ritual :</strong> valorisation instantanée des Omens, invitations et stacks (0 requête Trade2), ratio ex / 1 000 Tribute, verdict et coût de Defer (Patient Devotion pris en charge).',
      f4p3: '<strong>Puits des Âmes :</strong> lecture OCR locale des 3 choix Desecrated, classement par poids méta et synergie, et estimation de prix simulée à la demande.',
      quickTitle: 'Démarrage rapide & Raccourcis en jeu',
      quickDesc:
        'Path of Exile 2 doit tourner en mode Windowed Fullscreen (ou Windowed) avec le client du jeu en anglais. L’interface de l’overlay bascule librement entre anglais et français.',
      step1Title: 'Télécharger l’installateur',
      step1Desc:
        'Récupérer le dernier installeur Windows x64 (.exe) via le bouton ci-dessus ou GitHub Releases. Sans Overwolf ni droits administrateur.',
      step2Title: 'Lancer avec PoE2',
      step2Desc:
        'Ouvrir PoE2 Pricecheck une fois. L’application se met automatiquement en veille quand le jeu est fermé et reste accessible dans la zone de notification.',
      step3Title: 'Survoler & appuyer',
      step3Desc:
        'Placer le curseur sur un objet, un stack, une récompense Ritual ou le Puits des Âmes et appuyer sur Alt + E. Les mises à jour suivantes se font en 1 clic dans les réglages.',
      thAction: 'Action',
      thContext: 'Contexte',
      thHotkey: 'Raccourci',
      sc1Action: 'Estimer un objet, une devise, Ritual ou le Puits des Âmes',
      sc1Ctx: 'Survol d’un objet dans l’inventaire, le coffre, Ritual ou Desecrated',
      sc2Action: 'Analyser les offres live du carnet d’ordres',
      sc2Ctx: 'Survol de Market Ratio dans le Currency Exchange d’Alva / Ange',
      sc3Action: 'Ouvrir le compagnon Currency Exchange',
      sc3Ctx: 'À tout moment lorsque Path of Exile 2 est actif',
      shortcutsNote: 'Tous les raccourcis sont personnalisables dans les réglages.',
      faqTitle: 'Questions fréquentes',
      faqDesc:
        'Sécurité, absence d’Overwolf, alerte SmartScreen et réglages Trade2 optionnels avant installation.',
      q1: 'Est-ce sûr ? Est-ce conforme aux conditions d’utilisation de GGG ?',
      a1: 'PoE2 Pricecheck est 100 % local, open source, sans publicité, sans télémétrie ni compte tiers. L’outil lit uniquement le presse-papiers ou une zone locale de l’écran via l’OCR Windows sur raccourci explicite, ne modifie ni la mémoire ni les fichiers du jeu, n’automatise aucune action en jeu et respecte strictement les limites API Trade2 officielles avec un cache de 90 secondes.',
      q2: 'Pourquoi ne pas utiliser Overwolf ?',
      a2: 'Overwolf ajoute des services en arrière-plan, de la publicité et une consommation mémoire inutile. PoE2 Pricecheck est développé directement avec Tauri v2 sous forme d’overlay Windows natif léger, avec mise en veille automatique dès que Path of Exile 2 est fermé.',
      q3: 'Pourquoi Windows SmartScreen affiche-t-il un avertissement à la première installation ?',
      a3: 'Cet outil gratuit et open source n’étant pas signé par un certificat commercial Authenticode, Windows peut afficher « Windows a protégé votre ordinateur » lors du premier lancement de l’installateur. Il suffit de cliquer sur Informations complémentaires puis Exécuter quand même. Ensuite, les mises à jour intégrées en 1 clic sont signées cryptographiquement et vérifiées automatiquement sans réinstallation.',
      q4: 'Quels sont les prérequis système et en jeu ?',
      a4: 'Windows 10 ou Windows 11 (64 bits) avec Path of Exile 2 en mode Windowed Fullscreen ou Windowed afin que l’overlay puisse s’afficher au-dessus du jeu. La langue du client PoE2 doit être réglée sur anglais pour la lecture des objets ; l’interface de l’overlay est disponible en anglais et en français.',
      q5: 'Faut-il configurer un POESESSID ?',
      a5: 'Non, le POESESSID est entièrement optionnel. L’estimation des devises et le compagnon Currency Exchange fonctionnent sans aucune requête Trade2, et les recherches d’équipement fonctionnent sans session. Ajouter un POESESSID dans les réglages augmente simplement le quota officiel Trade2 lors de grosses sessions ; il reste stocké en local et n’est envoyé qu’à pathofexile.com.',
      footerReleases: 'Versions',
      footerSource: 'Code source',
      footerBug: 'Signaler un bug',
      creditsLabel: 'Conçu avec & merci à',
      creditNinja: 'taux de l’économie & tendances 7j',
      creditTrade: 'annonces officielles & données d’échange',
      creditTauri: 'moteur desktop natif léger',
      creditFontin: 'par Jos Buivenga',
      footerLegal: 'Non affilié à Grinding Gear Games et non approuvé par Grinding Gear Games.',
    },
  };

  let currentLang = window.__POE2_SITE_LANG__ === 'fr' ? 'fr' : 'en';
  let latestReleaseData = null;

  function formatSize(bytes) {
    if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) {
      return '';
    }
    const mb = bytes / (1024 * 1024);
    const formatted = mb.toFixed(1);
    return currentLang === 'fr' ? `${formatted.replace('.', ',')} Mo` : `${formatted} MB`;
  }

  function renderReleaseMeta() {
    const metaEl = document.getElementById('release-meta');
    const downloadBtn = document.getElementById('download-btn');
    const notesLink = document.getElementById('release-notes-link');
    if (!metaEl || !downloadBtn) return;

    const dict = TRANSLATIONS[currentLang];
    if (!latestReleaseData) {
      downloadBtn.href = RELEASES_LATEST_URL;
      if (notesLink) notesLink.href = RELEASES_LATEST_URL;
      metaEl.textContent = dict.releaseMetaFallback;
      return;
    }

    if (latestReleaseData.error || !latestReleaseData.tag) {
      downloadBtn.href = RELEASES_LATEST_URL;
      if (notesLink) notesLink.href = RELEASES_LATEST_URL;
      metaEl.textContent = dict.releaseMetaApiError;
      return;
    }

    const releasePageUrl = latestReleaseData.releaseUrl || RELEASES_LATEST_URL;
    if (notesLink) notesLink.href = releasePageUrl;

    if (latestReleaseData.url) {
      downloadBtn.href = latestReleaseData.url;
      const sizeText = formatSize(latestReleaseData.size);
      if (sizeText) {
        metaEl.textContent = dict.releaseMetaFormat
          .replace('{version}', latestReleaseData.tag)
          .replace('{size}', sizeText);
      } else {
        metaEl.textContent = dict.releaseMetaNoSize.replace('{version}', latestReleaseData.tag);
      }
    } else {
      downloadBtn.href = releasePageUrl;
      metaEl.textContent = dict.releaseMetaNoAsset.replace('{version}', latestReleaseData.tag);
    }
  }

  function applyLanguage(lang, persist) {
    if (lang !== 'en' && lang !== 'fr') return;
    currentLang = lang;
    document.documentElement.lang = lang;

    const dict = TRANSLATIONS[lang];
    document.title = dict.docTitle;

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (!key || !(key in dict)) return;
      const value = dict[key];
      if (value.includes('<strong')) {
        el.innerHTML = value;
      } else {
        el.textContent = value;
      }
    });

    document.querySelectorAll('[data-aria-label-en]').forEach((el) => {
      const label =
        lang === 'fr'
          ? el.getAttribute('data-aria-label-fr') || el.getAttribute('data-aria-label-en')
          : el.getAttribute('data-aria-label-en');
      if (label) {
        el.setAttribute('aria-label', label);
      }
    });

    document.querySelectorAll('img[data-src-en]').forEach((img) => {
      const targetSrc = lang === 'fr' ? img.getAttribute('data-src-fr') : img.getAttribute('data-src-en');
      const targetW = lang === 'fr' ? img.getAttribute('data-width-fr') : img.getAttribute('data-width-en');
      const targetH = lang === 'fr' ? img.getAttribute('data-height-fr') : img.getAttribute('data-height-en');

      if (targetW) img.setAttribute('width', targetW);
      if (targetH) img.setAttribute('height', targetH);
      if (targetSrc && img.getAttribute('src') !== targetSrc) {
        img.setAttribute('src', targetSrc);
      }
    });

    document.querySelectorAll('img[data-alt-en]').forEach((img) => {
      const targetAlt = lang === 'fr' ? img.getAttribute('data-alt-fr') : img.getAttribute('data-alt-en');
      if (targetAlt) {
        img.setAttribute('alt', targetAlt);
      }
    });

    document.querySelectorAll('.lang-btn').forEach((btn) => {
      const active = btn.getAttribute('data-lang') === lang;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    renderReleaseMeta();

    if (persist) {
      try {
        window.localStorage.setItem(LANG_STORAGE_KEY, lang);
      } catch {
        // Ignore storage errors in private browsing.
      }
    }
  }

  function detectBrowserLanguage() {
    const preferred =
      Array.isArray(window.navigator.languages) && window.navigator.languages.length > 0
        ? window.navigator.languages[0]
        : window.navigator.language;
    return typeof preferred === 'string' && preferred.toLowerCase().startsWith('fr') ? 'fr' : 'en';
  }

  function initLanguageSwitcher() {
    document.querySelectorAll('.lang-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lang = btn.getAttribute('data-lang');
        applyLanguage(lang, true);
      });
    });

    let saved = null;
    try {
      saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    } catch {
      saved = null;
    }

    const initial = saved === 'fr' || saved === 'en' ? saved : detectBrowserLanguage();
    applyLanguage(initial, false);
  }

  function readCachedRelease() {
    try {
      const raw = window.sessionStorage.getItem(RELEASE_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.savedAt !== 'number') return null;
      if (Date.now() - parsed.savedAt > RELEASE_CACHE_TTL_MS) return null;
      return parsed.data || null;
    } catch {
      return null;
    }
  }

  function writeCachedRelease(data) {
    try {
      window.sessionStorage.setItem(
        RELEASE_CACHE_KEY,
        JSON.stringify({ savedAt: Date.now(), data }),
      );
    } catch {
      // Ignore storage quota or privacy restrictions.
    }
  }

  async function loadLatestRelease() {
    const cached = readCachedRelease();
    if (cached) {
      latestReleaseData = cached;
      renderReleaseMeta();
      return;
    }

    try {
      const response = await fetch(RELEASE_API, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!response.ok) {
        latestReleaseData = { error: true };
        renderReleaseMeta();
        return;
      }
      const payload = await response.json();
      if (!payload || typeof payload.tag_name !== 'string') {
        latestReleaseData = { error: true };
        renderReleaseMeta();
        return;
      }

      const assets = Array.isArray(payload.assets) ? payload.assets : [];
      const setupAsset = assets.find(
        (asset) =>
          asset &&
          typeof asset.name === 'string' &&
          asset.name.toLowerCase().endsWith('_x64-setup.exe') &&
          typeof asset.browser_download_url === 'string',
      );

      latestReleaseData = {
        tag: payload.tag_name,
        url: setupAsset ? setupAsset.browser_download_url : null,
        releaseUrl: typeof payload.html_url === 'string' ? payload.html_url : RELEASES_LATEST_URL,
        size: setupAsset && typeof setupAsset.size === 'number' ? setupAsset.size : null,
      };
      writeCachedRelease(latestReleaseData);
      renderReleaseMeta();
    } catch {
      latestReleaseData = { error: true };
      renderReleaseMeta();
    }
  }

  function getFocusableElements(container) {
    return Array.from(
      container.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => el instanceof HTMLElement && el.offsetParent !== null);
  }

  function initLightbox() {
    const lightbox = document.getElementById('lightbox');
    const lightboxPanel = lightbox ? lightbox.querySelector('.lightbox-panel') : null;
    const lightboxMedia = document.getElementById('lightbox-media');
    const lightboxCaption = document.getElementById('lightbox-caption');
    if (!lightbox || !lightboxPanel || !lightboxMedia || !lightboxCaption) return;

    const closeBtn = lightbox.querySelector('.lightbox-close');
    let lastTrigger = null;

    function openLightbox(trigger) {
      const img = trigger.querySelector('img');
      if (!img) return;
      lastTrigger = trigger;
      const preview = document.createElement('img');
      preview.src = img.currentSrc || img.src;
      preview.alt = img.alt || '';
      lightboxMedia.replaceChildren(preview);
      const caption =
        currentLang === 'fr'
          ? trigger.getAttribute('data-caption-fr') || trigger.getAttribute('data-caption-en') || ''
          : trigger.getAttribute('data-caption-en') || '';
      lightboxCaption.textContent = caption;
      lightbox.hidden = false;
      document.body.classList.add('lightbox-open');
      if (closeBtn instanceof HTMLElement) {
        closeBtn.focus();
      }
    }

    function closeLightbox() {
      if (lightbox.hidden) return;
      lightbox.hidden = true;
      lightboxMedia.replaceChildren();
      document.body.classList.remove('lightbox-open');
      if (lastTrigger instanceof HTMLElement) {
        lastTrigger.focus();
        lastTrigger = null;
      }
    }

    document.querySelectorAll('[data-lightbox]').forEach((trigger) => {
      trigger.addEventListener('click', () => openLightbox(trigger));
    });

    lightbox.querySelectorAll('[data-lightbox-close]').forEach((el) => {
      el.addEventListener('click', closeLightbox);
    });

    document.addEventListener('keydown', (event) => {
      if (lightbox.hidden) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        closeLightbox();
        return;
      }

      if (event.key === 'Tab') {
        const focusables = getFocusableElements(lightboxPanel);
        if (focusables.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (!lightboxPanel.contains(active)) {
          event.preventDefault();
          first.focus();
        } else if (event.shiftKey && active === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    });
  }

  function initScrollReveal() {
    const targets = Array.from(
      document.querySelectorAll('.feature-block, .step-card, .table-wrap, .faq-list'),
    );
    if (targets.length === 0) return;

    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || typeof window.IntersectionObserver !== 'function') {
      return;
    }

    document.documentElement.classList.add('has-reveal');
    targets.forEach((el) => el.classList.add('reveal-item'));

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -24px 0px' },
    );

    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    targets.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.top < vh * 0.96 && rect.bottom > 0) {
        el.classList.add('is-revealed');
      } else {
        observer.observe(el);
      }
    });
  }

  initLanguageSwitcher();
  initLightbox();
  initScrollReveal();
  loadLatestRelease();
})();
