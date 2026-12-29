# Changelog

Toutes les nouveautés, améliorations et corrections notables de **PoE2 Pricecheck**, rédigées pour les joueurs.

## v1.11.0

### Nouveautés
- **Estimation des *Runeshape Combinations* (`Alt + E`)** : lecture automatique des combinaisons affichées à gauche de l'écran, valorisation immédiate des devises, objets et gemmes non taillées au niveau exact, mise en évidence de la meilleure récompense, fusion des pages successives au défilement et bouton discret **Estimer** pour les récompenses rares. Les scans restent consultables dans l'onglet **Récents**.
- **Comparatif des meilleures devises (`Divine`, `Chaos`, `Exalt`)** : classement automatique de la devise la plus rentable selon la quantité choisie (sur la fiche devise, en badge rapide dans **Offres Live** et en tableau comparatif cliquable en tête de **Routes**), en tenant compte du taux net, des frais en or et de l'arrondi entier réel.
- **Plages `min-max` dans *The Well of Souls*** : affichage inline des fourchettes de jet sur les choix de joyaux et d'équipement (ex. `6(6-9)%`), avec mise en valeur discrète des jets maximums et minimums.

### Améliorations
- **Offres Live intégrées dans *Currency Exchange*** : **Offres Live** devient le premier onglet de la vue d'échange (**Offres Live**, **Routes**, **Marché**, **Achat / Vente**), avec une barre unique partagée et la saisie directe de la quantité dans les cases **Je veux** et **J'ai** (bascule automatique vers le côté actif sans clic supplémentaire).
- **Mémoire des carnets scannés par paire** : changer d'onglet ou de devise conserve chaque carnet **Offres Live** déjà scanné avec son horodatage, et un bouton en un clic permet de revenir instantanément au dernier carnet consulté.
- **Routes bidirectionnelles et plus justes** : calcul complet dans les deux sens (vente d'un stock ou achat d'une quantité voulue), garde-fou contre les trajets à deux étapes imposant un surplus excessif, comparaison équitable à quantité réellement vendue égale et reliquat cohérent partout.
- **Affichage plus épuré** : fiche devise allégée (tendance en pastille compacte, quantité et conversion réunies sur une seule ligne, séparateurs de milliers partout), panneau *The Well of Souls* simplifié (casse harmonisée, pastilles redondantes retirées) et disparition des `~` superflus devant les montants.
- **Taux GGG reconnus pour les objets Abyss** : les *Preserved Cranium*, os, mâchoires, côtes, clavicules et invitations de Kulemak bénéficient désormais des vrais taux d'échange horaires et de leurs écarts face au marché.

### Corrections
- **Lecture des Offres Live plus fiable** : meilleure détection des offres partielles, des stocks absents (**No Stock** affiché clairement avec possibilité de placer une offre court ou long terme) et des paliers au stock illisible (conservés en achat direct au lieu d'être ignorés), sans jamais rogner les noms de devises sur les bords.
- **Arrondis et gains plus honnêtes** : suppression des ratios trompeurs en achat direct ou en ordre prêt à saisir, alignement du reliquat laissé dans le coffre, affichage du gain réel reçu sur **Offres Live** (`+1 chaos` plutôt qu'une fausse économie) et séparation nette entre écart de taux et coût en or.
- **Mise en page corrigée** : le badge **Meilleure** ne chevauche plus la colonne **Ordre réel** dans le tableau comparatif de **Routes**, et le double bouton retour en haut de *Currency Exchange* est retiré.

## v1.10.0

### Nouveautés
- **Patrimoine Stash multi-onglets (`Alt + W`)** : estimation complète du contenu des onglets publics (devises, runes, fragments, cartes, objets uniques et équipement), avec sous-onglet **Inventaire** compact et filtrage par onglet.
- **Optimiseur de devises** : planification en deux blocs (revente des surplus puis investissements long terme ou achat de *Divine Orb*), concentration automatique sur la meilleure cible pour les petits budgets *Chaos* (avec option **Diversifier**), validation rapide des échanges et bouton **Terminer** pour clôturer la session.
- **Mise à jour immédiate et durable du stock** : chaque échange validé ajuste instantanément les quantités et totaux de l'**Inventaire**, et la clôture de session sauvegarde l'état ajusté avec un indicateur discret invitant à rescanner pour resynchroniser.
- **Onglet Récents** : accès direct aux 15 derniers objets scannés avec `Alt + E` pour rouvrir leur fiche en un clic ou vider l'historique.

### Améliorations
- **Navigation par vrais onglets** : barre supérieure réorganisée (**Récents**, **Patrimoine**, **Exchange**, puis **Aide / Raccourcis** à côté des **Réglages**), avec affichage dynamique du raccourci Patrimoine dans l'aide.
- **Réglages en 3 onglets** : fenêtre élargie et découpée en **Général**, **Prix & Jeu** et **Stash & Avancé** avec section **Options avancées** repliable. Police *Fontin* conservée de manière uniforme.
- **Offres Live plus justes et lisibles** : calcul du montant minimal exact sur **Offre court terme** et **Offre long terme** pour éviter tout gaspillage d'unités, garde-fou budget/rentabilité sur les gros ordres hors stock, badge **Conseillé** réévalué face aux petits ordres en file avant un mur, et validation rapide **Reçu / OK** disponible sur les deux blocs de l'Optimiseur.
- **Transitions et dimensions affinées** : animation fluide de redimensionnement entre vues compactes, **Inventaire** (`620 px`), **Optimiseur** (`820 px`) et **Réglages**, hauteur adaptée au contenu avec formatage des milliers (ex. `2 605 ex`), et suppression des sous-titres de retour obsolètes.
- **Gestion de session Trade2** : meilleure résilience face aux limites de requêtes et à l'estimation des objets uniques.

### Corrections
- **Stabilité sur `Alt + E`** : la fenêtre ne disparaît plus lors d'un price-check texte standard, ne saute plus vers le curseur lorsqu'elle est épinglée ou déjà affichée, et résiste aux enchaînements rapides de deux `Alt + E` (y compris pendant un masquage temporaire pour capture OCR).
- **Lecture OCR des Offres Live** : correction de la perte de lignes dans `DISPO` (opérateurs `<` / `>` conservés) et de l'inversion occasionnelle de ratio sur les carnets croisés.
- **Bandeau d'erreur isolé** : le message de capture impossible reste limité à la vue **Récents / Price-check** et n'affiche plus la recherche de devises ni le détail brut de capture.
- **Bandeau redondant retiré** : la notification verte de fin de session n'apparaît plus en double lorsque le badge d'ajustement après échanges est déjà visible.

## v1.9.0

### Améliorations
- **Évaluation plus fiable des mods « (Local) », « (Armour) » et « (Jewellery) »** : les variantes locales et globales d'une même stat sont désormais distinguées selon la catégorie de l'objet (arme, armure, bouclier, focus, accessoire, joyau…), ce qui corrige les mauvaises correspondances sur les *Forgememarks*, les bottes, les bagues et les arcanes.
- **Meilleure lecture des objets rares et uniques** : les collisions de stats non annotées par GGG (dégâts sortilègs, critique, emplacements de charme, attributs) sont résolues vers le bon stat selon l'arme ou l'objet examiné.
- **Reliques Sanctum** : les mods au pluriel (« 2 additional Rooms are revealed… ») et les singularisations (« Has 2 Charm Slots ») sont maintenant reconnus correctement.
- **Nouveaux types d'objets pris en charge** : les *Wombgift* (ornés ou non) sont classés et évalués comme il faut.
- **Recherche rapide de devises affinée** : icônes et mise en page retravaillées pour une lecture plus rapide en jeu.
- **Capture de debug OCR** : un outil permet d'enregistrer les captures d'écran analysées par l'OCR afin d'aider au support et d'améliorer la reconnaissance.

### Corrections
- **Comptage des emplacements d'affixes** : les plafonds de Paliers d'Affixe sont corrigés pour les Reliques, les Flasques et les Charmes (plus de compteurs faux sur les objets à 1 ou 2 mods).
- **Reconnaissance OCR des devises** : la lecture des montants et des noms de devises dans les captures d'écran est plus robuste.
- **Tests de non-régression** : des fixtures clipboard et OCR rejouent automatiquement les cas réels corrigés lors des prochaines versions.

## v1.8.0

### Nouveautés
- **Interface bilingue Anglais / Français** : l'overlay s'adapte automatiquement à la langue du système au démarrage, avec un sélecteur **Language / Langue** (`Auto` / `English` / `Français`) tout en haut des réglages permettant de basculer à chaud sans redémarrer (menu de la zone de notification et fenêtre d'aperçu inclus).

### Améliorations
- **Lisibilité renforcée par défaut** : la nouvelle échelle `100%` reprend l'ancien rendu `115%`, avec une fenêtre principale élargie et les paliers `85%`, `100%`, `115%` et `130%` ajustables dans les réglages (les anciennes préférences d'échelle sont converties automatiquement).
- **Fiche dédiée à la *Divine Orb*** : affiche un bandeau **REF** *Étalon du marché* avec sa vraie courbe 7 jours face à l'Exalted Orb et son évolution face au *Mirror of Kalandra* (ou *Hinekora's Lock*), au lieu d'un ratio fixe face à elle-même.
- **Refonte des 3 stratégies d'Offres Live** chez Alva / Ange, classées de la plus rapide à la plus patiente :
  - **Achat direct** : exécution immédiate au meilleur ratio disponible.
  - **Offre court terme** : ignore les petites offres négligeables en tête de file pour se placer devant la vraie concurrence.
  - **Offre long terme** : se place juste devant le principal mur de stock lorsqu'un gain suffisant est disponible plus bas.

### Corrections
- Meilleure détection des offres entières sur les paliers profonds très serrés dans les Offres Live.

## v1.7.0

### Nouveautés
- **Mise à jour en 1 clic** directement depuis l'application : un nouveau bloc **Mise à jour** dans les réglages affiche la version installée, le résumé des changements, la progression du téléchargement en direct et un bouton **Mettre à jour et relancer** pour installer la nouvelle version silencieusement puis redémarrer l'overlay.
- **Vérification automatique discrète** : les nouvelles versions sont détectées en arrière-plan peu après le démarrage puis toutes les 24 heures, sans jamais interrompre une session de jeu ni lancer de redémarrage automatique.

### Améliorations
- Le badge discret de version dans le pied de page et l'entrée dédiée dans la zone de notification ouvrent désormais directement la section **Mise à jour** des réglages.
- Un lien de téléchargement manuel reste disponible en secours lorsqu'une installation intégrée n'est pas possible, et les réglages en cours d'édition sont enregistrés automatiquement avant tout redémarrage.

## v1.6.1

### Nouveautés
- **Écran d'accueil « Prêt »** à l'ouverture directe de l'application (hors démarrage silencieux avec Windows) : récapitule les raccourcis actifs, l'état de détection de Path of Exile 2 et donne un accès rapide à **Currency Exchange** et aux **Paramètres**, sans jamais lire le presse-papiers automatiquement.

### Améliorations
- **Persistance renforcée des réglages** : les préférences (raccourcis, ligue, session, épinglage, démarrage avec Windows) sont sauvegardées de façon fiable et conservées lors des mises à jour, avec réalignement automatique du démarrage Windows si le chemin d'installation change.
- **Lisibilité accrue dans *The Well of Souls*** : les choix d'affixes longs peuvent s'afficher sur deux lignes, avec des badges de palier propres (`P` / `S` ou `P1` / `S1` sans `?`) accompagnés d'une infobulle explicative lorsque le mod ne comporte pas de paliers multiples.
- **Évaluation plus pertinente des joyaux *Time-Lost*** : le poids des choix révélés reflète désormais l'effet réel du mod (par exemple, un bonus aux dégâts critiques passe nettement devant un effet utilitaire de flasque de mana ou un mod de niche sur les pièges/hazards).
- Mise à jour de la présentation et des captures d'écran de la page principale.

### Corrections
- **Lecture complète des choix sur 2 ou 3 lignes dans *The Well of Souls*** : les premières lignes larges (telles que *Notable Passive Skills in Radius also grant…*) ne sont plus tronquées, ce qui évite les valeurs manquantes, les choix marqués *Non mappé Trade2* et les fausses correspondances vers des mods génériques de pièges ou de flasques.
- **Protection contre les textes non reconnus** : un contenu copié qui ne correspond pas à un objet Path of Exile 2 est immédiatement écarté avec un message clair, sans lancer de recherche Trade2 inutile.
- L'ouverture depuis l'icône de la zone de notification ne déclenche plus de lecture du presse-papiers ; celle-ci reste réservée à `Alt + E`.

## v1.6.0

### Nouveautés
- **Fiche dédiée pour les devises, fragments, omens et essences** : comparaison rapide des taux réels contre Exalted, Chaos et Divine, estimation des frais en or avant échange, indicateur de liquidité, tendance 7 jours face à la Divine et alerte lorsqu'il vaut mieux accumuler avant de vendre.
- **Compagnon Currency Exchange (`Alt + C`)** accessible directement en jeu, avec trois onglets clairs :
  - **Échanges** : compare l'échange direct et les trajets en deux étapes via Exalted, Chaos ou Divine, avec les montants entiers prêts à saisir et le coût total en or.
  - **Marché** : classe les valeurs refuges liquides par tranche de budget (`< 1 div`, `1–15 div`, `15+ div`) ainsi que celles en perte de valeur à convertir.
  - **Achat / Vente** : met en avant les paires les plus liquides présentant un écart exploitable sur la dernière heure, avec repère visuel lorsqu'un ordre extrême gonfle la fourchette.
- **Lecture des offres live (`Alt + E` sur *Market Ratio*)** : capture les offres *AVAILABLE* et *COMPETING* affichées chez Alva ou Ange et ouvre le panneau latéral **OFFRES LIVE** à droite de la fenêtre d'échange, sans masquer les cases ni les taux.
  - Affiche l'écart réel actuel, le risque de dérapage selon la quantité voulue, les murs de liquidité notables et trois propositions d'ordres entiers prêtes à saisir (**Instantané**, **Devancer la file**, **Rapide**), avec raccourci **Comparer dans Échanges**.
  - Mémorisation temporaire des derniers écarts observés pour les rappeler dans les onglets **Échanges** et **Achat / Vente**.
- **Recherche rapide de devises** directement depuis une fiche ou en cas de capture impossible.

### Améliorations
- Meilleure gestion des délais d'attente Trade2 et synchronisation locale automatique des données de la méta.
- Interface Currency Exchange et Offres live entièrement en français clair, sans jargon boursier, avec reconnaissance des devises même lorsque le curseur survole une icône, un nom sur plusieurs lignes ou un badge de tier (*II*, *III*).
- Détection fiable des paires dans les deux sens (`1 : N` et `N : 1`) et affichage honnête des petits échanges (évite les arrondis trompeurs comme `1 : 1`).
- En-tête dédié **CURRENCY EXCHANGE** / **OFFRES LIVE** plus lisible, sans répétition de l'onglet actif ni affichage résiduel du dernier objet consulté.

### Corrections
- Les paliers regroupant le reste des offres en bout de liste (`<` ou `>`) ne sont plus pris à tort pour des murs de liquidité ni inclus dans le stock exécutable.
- Les valeurs de lecture aberrantes sont automatiquement écartées pour éviter les faux écarts ou taux incohérents dans les échanges et les observations mémorisées.
- L'ordre **Devancer la file** propose toujours un taux strictement devant la première offre concurrente (jamais à égalité derrière la file) et n'apparaît plus en doublon avec **Rapide**.
- Les captures répétées avec `Alt + E` masquent proprement la fenêtre précédente afin de ne jamais recouvrir les offres lues.

## v1.5.0

### Améliorations
- Meilleure évaluation et présélection des affixes sur les **joyaux**, les **flasques de vie et de mana**, les **charmes**, les **tablettes**, les **reliques** et les **bâtons de combat (*Quarterstaves*)**.
- Les joyaux hybrides (dégâts + défenses) et les affixes très recherchés comme la **récupération de vie/mana à l'élimination**, les **défenses en %**, la **zone d'effet**, la **durée des compétences** et les bonus **Time-Lost** sont désormais mieux valorisés.
- Les flasques de vie et de mana mettent en avant ce qui compte vraiment en jeu (*récupération instantanée*, *montant récupéré*, *charges gagnées*, *charges par seconde*, *coût réduit en charges*).
- Les **bâtons de combat (*Quarterstaves*)** sont maintenant évalués comme des armes d'attaque (dégâts physiques/élémentaires, vitesse d'attaque, critique) plutôt que comme des armes de lanceur de sorts.
- La base exacte est désormais filtrée automatiquement sur les **flasques**, **charmes**, **tablettes**, **reliques** et joyaux spéciaux (**Diamond**, **Time-Lost**, **Timeless**).
- Les tablettes prennent aussi en compte le nombre de cartes à portée lorsqu'il dépasse le minimum de base, et les charmes évitent de compter deux fois leur effet de déclenchement lié à la base.
- Lorsqu'un affixe n'est pas reconnu par Trade2, sa case est clairement désactivée avec une infobulle explicative au lieu de se décocher après recherche.

### Corrections
- Les affixes cochés manuellement ne sont plus jamais décochés ni assouplis en silence lors de la relance d'une recherche : si aucune offre ne correspond, un conseil discret propose d'élargir la tolérance ou de retirer un affixe.
- Les effets de base des charmes (comme le déclenchement au gel) ne faussent plus la pondération des affixes bonus lors des mises à jour automatiques de la méta.

## v1.4.1

### Nouveautés
- **Bandeau de mise à jour discret** sous la barre de titre dès qu'une nouvelle version est disponible, avec téléchargement direct, accès aux notes de version et bouton pour masquer le bandeau.
- Bouton **Vérifier** dans les réglages et rappel dans le menu de l'icône de la barre des tâches lorsqu'une mise à jour est prête.

### Améliorations
- Vérification des mises à jour plus réactive au démarrage, au retour en jeu et lors d'une synchronisation manuelle.
- Migration automatique de l'ancien dépôt vers le nouveau dépôt officiel pour recevoir les futures mises à jour et données de la méta sans reconfiguration.

## v1.4.0

### Nouveautés
- **Affichage progressif instantané** : l'objet analysé, ses statistiques et ses affixes s'affichent immédiatement pendant que la recherche de prix s'exécute en arrière-plan.
- Estimation provisoire immédiate pour les objets **Uniques** déjà connus, puis mise à jour dès le retour des offres en jeu.
- Bouton **Charger +10 offres** en bas de la liste du marché pour explorer davantage d'annonces à la demande sans ralentir la première recherche.
- **Indicateur discret de session Trade2** dans le pied de page et les réglages, avec alerte cliquable et bascule automatique en mode invité en cas d'expiration de la session.

### Améliorations
- Temps de réponse réduit et annulation instantanée d'une recherche en cours dès le lancement d'une autre recherche ou un changement de filtre.
- Meilleure économie du quota de requêtes et mise en cache locale prolongée (5 minutes) pour des relances plus fluides.
- Les lignes *Grants Skill* affichent désormais un badge **Skill** plus lisible.

## v1.3.0

### Nouveautés
- **Analyseur de faveurs Ritual** : évalue automatiquement la rentabilité d'une offre Ritual (valeur par 1 000 Tribute, coût de report estimé et recommandation rapide), avec option *Patient Devotion* dans les réglages.
- **Inspecteur d'offres côte à côte** : permet de comparer une annonce du marché à l'objet analysé au survol ou au clic sur l'icône œil, sans recouvrir la fenêtre principale, affixe par affixe, avec les écarts de dégâts, défenses, vie et résistances.

### Améliorations
- Jauge de quota Trade2 plus lisible et dynamique dans le pied de page, avec explications claires en français au survol.
- Carte principale allégée : indicateur compact Préfixes/Suffixes dans le sous-titre (barre détaillée disponible en option dans les réglages) et badges plus concis.
- Prise en charge étendue des taux poe.ninja (objets Ritual, Fragments, Essences, Runes, Delirium, Breach, Abyss).

## v1.2.0

### Nouveautés
- **Analyseur de Recombinateur** accessible depuis la barre de titre dès que deux objets compatibles figurent dans l'historique récent : suggestions de combinaisons, mode personnalisé et estimation à la demande.
- **Démarrage automatique avec Windows et mode veille intelligent** : l'application reste discrète tant que Path of Exile 2 n'est pas lancé et s'active automatiquement dès l'ouverture du jeu.
- **Détection des synergies et affixes hors-build** pour mieux évaluer la cohérence globale d'un objet et repérer les combinaisons les plus recherchées.
