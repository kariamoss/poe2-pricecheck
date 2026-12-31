# Rapport de calibration méta PoE2 — Conquerors of Wraeclast

- **Généré le** : `2026-12-31T17:37:04.912Z`
- **Paramètres** : `alpha=0.4`, `minSupport=5` (adaptatif `max(5, round(8%))`), `epsilon=0.05`, max 1 item/vendeur
- **Snapshots fusionnés** : 2 (`2026-12-31T13:37:20.612Z`, `2026-12-31T17:37:04.912Z`)
- **Doublons éliminés** : 1258 / 3148 items bruts (40.0%)
- **Répartition High stratifiée** : 540 Classique / 600 Premium
- **Fenêtres prix** : Haut de gamme `3–10 div (Classique) + 10–50 div (Premium)` [mode `stratified` ; slots à plafond bas `3–50 div`] vs Bas de gamme `1–5 ex` (`securable`, `mirrored: false`, `1day/3days`, `indexed: desc`)
- **Échantillon effectif post-déduplication** : 1140 items haut de gamme, 750 items bas de gamme (15 slots)

## Vue d’ensemble par slot

| Slot | Échantillon retenu (post-dédup) | minSup | Hits High | Hits Low | Stats | En hausse (↑) | En baisse (↓) |
| --- | --- | ---: | ---: | ---: | ---: | --- | --- |
| `weapon.bow` | 71H [31C+40P] / 50L (121 doublons écartés) | 5 | 14727 | 4883 | 28 | # to Level of all Attack Skills (+2.46) | Mark Skills have +# to Limit (-1.02) |
| `weapon.crossbow` | 74H [34C+40P] / 50L (124 doublons écartés) | 5 | 11182 | 4781 | 34 | # to Level of all Attack Skills (+1.81) | #% increased Cooldown Recovery Rate for Grenade Skills (-0.86) |
| `weapon.wand` | 79H [39C+40P] / 50L (129 doublons écartés) | 5 | 25352 | 7415 | 30 | # to Level of all Fire Spell Skills (+1.59) | #% increased Attribute Requirements (-0.23) |
| `weapon.staff` | 72H [32C+40P] / 50L (122 doublons écartés) | 5 | 27070 | 8824 | 26 | Gain #% of Elemental Damage as Extra Cold Damage (+2.10) | #% increased Attribute Requirements (-0.69) |
| `weapon.warstaff` | 73H [33C+40P] / 50L (123 doublons écartés) | 5 | 14389 | 4279 | 28 | # to Level of all Attack Skills (+2.23) | Gain # Life per enemy killed (-0.91) |
| `weapon.sceptre` | 72H [32C+40P] / 50L (122 doublons écartés) | 5 | 45766 | 6181 | 23 | Aura Skills have #% increased Magnitudes (+1.68) | #% increased Attribute Requirements (-0.71) |
| `armour.chest` | 79H [39C+40P] / 50L (129 doublons écartés) | 5 | 104142 | 33606 | 31 | #% to Chaos Resistance (+1.35) | # to # Physical Thorns damage (-1.47) |
| `armour.helmet` | 80H [40C+40P] / 50L (130 doublons écartés) | 5 | 82689 | 30268 | 26 | #% increased Energy Shield (+2.29) | # to Accuracy Rating (-1.16) |
| `armour.boots` | 80H [40C+40P] / 50L (130 doublons écartés) | 5 | 115417 | 21640 | 32 | Immune to Chill (+1.67) | #% reduced Shock duration on you (-1.05) |
| `armour.gloves` | 78H [38C+40P] / 50L (128 doublons écartés) | 5 | 129696 | 20608 | 35 | # to Level of all Melee Skills (+1.92) | Gain # Life per Enemy Hit with Attacks (-1.05) |
| `armour.shield` | 73H [33C+40P] / 50L | 5 | 24164 | 10672 | 31 | # to Level of all Spell Skills (+2.02) | #% increased Attribute Requirements (-0.71) |
| `armour.focus` | 74H [34C+40P] / 50L | 5 | 14036 | 4160 | 18 | # to Level of all Spell Skills (+2.42) | #% increased Attribute Requirements (-0.89) |
| `armour.quiver` | 76H [36C+40P] / 50L | 5 | 17760 | 5919 | 20 | # to Level of all Projectile Skills (+1.56) | Gain # Life per enemy killed (-1.23) |
| `accessory.amulet` | 79H [39C+40P] / 50L | 5 | 172527 | 38912 | 34 | # to Level of all Melee Skills (+1.95) | # Life Regeneration per second (-0.82) |
| `accessory.ring` | 80H [40C+40P] / 50L | 5 | 200000 | 58055 | 35 | #% to Maximum Quality (+1.42) | # to Accuracy Rating (-1.28) |

## weapon.bow

Échantillon retenu : **71H [31C+40P] / 50L (121 doublons écartés)** (hits: 14727H / 4883L) — `minSupport=5`, 28 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Attack Skills (`stat_3035140377`) | Gem, Attack | 35 (49%) | 1 (2%) | — | +2.46 | 0.00 → **0.77** (+0.77) |
| Companions have #% increased Attack Speed (`stat_666077204`) | Speed, Attack | 19 (27%) | 0 (0%) | — | +2.22 | 0.00 → **0.76** (+0.76) |
| #% increased Attack Speed (Local) (`stat_210067635`) | Speed, Attack | 33 (46%) | 2 (4%) | — | +2.10 | 0.00 → **0.35** (+0.35) |
| #% increased Physical Damage (`stat_1509134228`) | Physical, Damage | 57 (80%) | 19 (38%) | 162.0 / 61.0 | +1.74 | 0.00 → **0.40** (+0.40) |
| Projectile Attacks have #% chance to Chain (`stat_1028592286`) | Attack | 11 (15%) | 2 (4%) | — | +0.99 | 0.00 → **0.34** (+0.34) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Mark Skills have +# to Limit (`stat_1453687670`) | — | 1 (1%) | 5 (10%) | — | -1.02 | 0.00 → **-0.35** (-0.35) |
| Targets can be affected by # of your Poisons at the same time (`stat_1755296234`) | — | 1 (1%) | 4 (8%) | — | -0.85 | 0.00 → **-0.29** (-0.29) |
| Gain # Life per enemy killed (`stat_3695891184`) | Life | 10 (14%) | 16 (32%) | 57.5 / 52.5 | -0.71 | 0.00 → **-0.22** (-0.22) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Speed | 2.00 | 1.82 | **2.91** | +0.91 |
| Gem | 0.00 | 1.38 | **0.69** | +0.69 |
| Physical | 2.00 | 0.76 | **2.38** | +0.38 |
| Attack | 2.00 | 0.74 | **2.37** | +0.37 |
| Life | 1.00 | -0.40 | **0.80** | -0.20 |
| Damage | 3.00 | 0.35 | **3.17** | +0.17 |
| Mana | -1.00 | -0.23 | **-1.11** | -0.12 |
| Critical | 3.00 | -0.14 | **2.93** | -0.07 |
| Elemental | 2.00 | -0.10 | **1.95** | -0.05 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Gem+Speed` | Synergie (+) | 29 (41%) | 0 (0%) | +0.57 | **+0.16** |
| `Life+Mana` | Anti-synergie (-) | 4 (6%) | 12 (24%) | -0.46 | **-0.10** |

## weapon.crossbow

Échantillon retenu : **74H [34C+40P] / 50L (124 doublons écartés)** (hits: 11182H / 4781L) — `minSupport=5`, 34 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Attack Skills (`stat_3035140377`) | Gem, Attack | 13 (18%) | 0 (0%) | — | +1.81 | 0.00 → **0.77** (+0.77) |
| #% increased effect of Socketed Augment Items (`stat_2081918629`) | — | 7 (9%) | 0 (0%) | — | +1.28 | 0.00 → **0.43** (+0.43) |
| #% increased Magnitude of Ailments you inflict (`stat_1303248024`) | — | 10 (14%) | 1 (2%) | — | +1.17 | 0.00 → **0.40** (+0.40) |
| #% chance to double Projectiles of Merging Skills (`stat_2523260499`) | — | 21 (28%) | 6 (12%) | 18.0 / 17.0 | +0.86 | 0.00 → **0.29** (+0.29) |
| #% increased Physical Damage (`stat_1509134228`) | Physical, Damage | 39 (53%) | 22 (44%) | 144.0 / 77.5 | +0.78 | 0.00 → **0.40** (+0.40) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Cooldown Recovery Rate for Grenade Skills (`stat_1544773869`) | Recovery | 1 (1%) | 4 (8%) | — | -0.86 | 0.00 → **-0.29** (-0.29) |
| Cannot load or fire Ammunition (`stat_3663551379`) | Elemental | 1 (1%) | 4 (8%) | — | -0.86 | 0.00 → **-0.29** (-0.29) |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 9 (12%) | 11 (22%) | — | -0.55 | 0.00 → **-0.20** (-0.20) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 0.61 | **0.30** | +0.30 |
| Elemental | 2.00 | 0.48 | **2.24** | +0.24 |
| Damage | 3.00 | 0.47 | **3.23** | +0.23 |
| Life | 1.00 | -0.43 | **0.79** | -0.21 |
| Physical | 2.00 | 0.40 | **2.20** | +0.20 |
| Attribute | 0.00 | -0.34 | **-0.17** | -0.17 |
| Attack | 2.00 | 0.22 | **2.11** | +0.11 |
| Mana | -1.00 | 0.18 | **-0.91** | +0.09 |
| Critical | 3.00 | 0.10 | **3.05** | +0.05 |
| Speed | 2.00 | 0.09 | **2.05** | +0.05 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Life+Recovery` | Synergie (+) | 6 (8%) | 4 (8%) | +0.54 | **+0.10** |
| `Physical+Speed` | Synergie (+) | 21 (28%) | 8 (16%) | +0.30 | **+0.09** |
| `Critical+Life` | Synergie (+) | 6 (8%) | 4 (8%) | +0.46 | **+0.08** |
| `Life+Mana` | Anti-synergie (-) | 3 (4%) | 7 (14%) | -0.61 | **-0.11** |
| `Attribute+Mana` | Anti-synergie (-) | 3 (4%) | 6 (12%) | -0.47 | **-0.08** |

## weapon.wand

Échantillon retenu : **79H [39C+40P] / 50L (129 doublons écartés)** (hits: 25352H / 7415L) — `minSupport=5`, 30 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Fire Spell Skills (`stat_591105508`) | Gem, Caster, Elemental | 15 (19%) | 3 (6%) | 4.0 / 2.0 | +1.59 | 0.00 → **0.32** (+0.32) |
| Trigger Elemental Discharge when you Consume Ignite (`stat_2083919829`) | Elemental | 10 (13%) | 0 (0%) | — | +1.52 | 0.00 → **0.52** (+0.52) |
| # to Level of all Spell Skills (`stat_124131830`) | Gem, Caster | 26 (33%) | 3 (6%) | 1.0 / 1.0 | +1.49 | 0.00 → **0.61** (+0.61) |
| # to Level of all Cold Spell Skills (`stat_2254480358`) | Gem, Caster, Elemental | 18 (23%) | 3 (6%) | 4.0 / 3.0 | +1.38 | 0.00 → **0.30** (+0.30) |
| #% increased Critical Hit Chance for Spells (`stat_737908626`) | Critical | 20 (25%) | 4 (8%) | 54.5 / 43.5 | +1.23 | 0.00 → **0.27** (+0.27) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 11 (14%) | 9 (18%) | — | -0.23 | 0.00 → **-0.20** (-0.20) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Critical | 3.00 | 0.93 | **3.46** | +0.46 |
| Gem | 0.00 | 0.87 | **0.43** | +0.43 |
| Physical | 0.00 | 0.59 | **0.29** | +0.29 |
| Caster | 3.00 | 0.57 | **3.28** | +0.28 |
| Elemental | 2.00 | 0.40 | **2.20** | +0.20 |
| Mana | -1.00 | 0.14 | **-0.93** | +0.07 |
| Life | 1.00 | 0.03 | **1.01** | +0.01 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Attribute+Speed` | Anti-synergie (-) | 5 (6%) | 7 (14%) | -0.55 | **-0.11** |

## weapon.staff

Échantillon retenu : **72H [32C+40P] / 50L (122 doublons écartés)** (hits: 27070H / 8824L) — `minSupport=5`, 26 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Gain #% of Elemental Damage as Extra Cold Damage (`stat_1158842087`) | Elemental, Damage | 17 (24%) | 0 (0%) | — | +2.10 | 0.00 → **0.59** (+0.59) |
| # to Level of all Spell Skills (`stat_124131830`) | Gem, Caster | 26 (36%) | 2 (4%) | — | +1.83 | 0.00 → **0.61** (+0.61) |
| #% more Spell Damage (`stat_2886964002`) | Caster, Damage | 38 (53%) | 17 (34%) | 72.0 / 47.0 | +0.87 | 0.00 → **0.34** (+0.34) |
| #% increased Critical Hit Chance for Spells (`stat_737908626`) | Critical | 16 (22%) | 8 (16%) | 77.0 / 72.0 | +0.38 | 0.00 → **0.27** (+0.27) |
| # to Level of all Cold Spell Skills (`stat_2254480358`) | Gem, Caster, Elemental | 9 (13%) | 6 (12%) | 4.0 / 3.5 | +0.16 | 0.00 → **0.30** (+0.30) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 9 (13%) | 13 (26%) | — | -0.69 | 0.00 → **-0.20** (-0.20) |
| Gain # Life per enemy killed (`stat_3695891184`) | Life | 9 (13%) | 15 (30%) | 58.0 / 47.0 | -0.64 | 0.00 → **-0.22** (-0.22) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Speed | 0.00 | 1.09 | **0.54** | +0.54 |
| Caster | 3.00 | 0.65 | **3.33** | +0.33 |
| Gem | 0.00 | 0.58 | **0.29** | +0.29 |
| Life | 1.00 | -0.54 | **0.73** | -0.27 |
| Damage | 0.00 | 0.49 | **0.24** | +0.24 |
| Elemental | 2.00 | 0.36 | **2.18** | +0.18 |
| Attribute | 0.00 | -0.35 | **-0.18** | -0.18 |
| Mana | -1.00 | 0.16 | **-0.92** | +0.08 |
| Critical | 3.00 | 0.06 | **3.03** | +0.03 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Life+Speed` | Anti-synergie (-) | 6 (8%) | 5 (10%) | -0.68 | **-0.13** |

## weapon.warstaff

Échantillon retenu : **73H [33C+40P] / 50L (123 doublons écartés)** (hits: 14389H / 4279L) — `minSupport=5`, 28 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Attack Skills (`stat_3035140377`) | Gem, Attack | 29 (40%) | 1 (2%) | — | +2.23 | 0.00 → **0.77** (+0.77) |
| #% increased Broken Stance Magnitude (`stat_2115536152`) | — | 16 (22%) | 2 (4%) | — | +1.32 | 0.00 → **0.45** (+0.45) |
| Adds # to # Lightning Damage (`stat_3336890334`) | Elemental, Damage | 40 (55%) | 17 (34%) | 103.0 / 51.5 | +1.16 | 0.00 → **0.20** (+0.20) |
| #% increased Physical Damage (`stat_1509134228`) | Physical, Damage | 41 (56%) | 24 (48%) | 133.0 / 64.0 | +0.86 | 0.00 → **0.40** (+0.40) |
| #% increased Attack Speed (Local) (`stat_210067635`) | Speed, Attack | 26 (36%) | 11 (22%) | 23.0 / 19.0 | +0.67 | 0.00 → **0.35** (+0.35) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Gain # Life per enemy killed (`stat_3695891184`) | Life | 9 (12%) | 16 (32%) | 49.0 / 52.5 | -0.91 | 0.00 → **-0.22** (-0.22) |
| #% increased Melee Strike Range with this weapon (`stat_548198834`) | Attack | 2 (3%) | 5 (10%) | — | -0.80 | 0.00 → **-0.27** (-0.27) |
| Causes #% increased Stun Buildup (`stat_791928121`) | — | 8 (11%) | 11 (22%) | 54.5 / 63.0 | -0.63 | 0.00 → **-0.21** (-0.21) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 0.96 | **0.48** | +0.48 |
| Critical | 3.00 | 0.63 | **3.32** | +0.32 |
| Elemental | 2.00 | 0.62 | **2.31** | +0.31 |
| Speed | 2.00 | 0.57 | **2.29** | +0.28 |
| Defences | -1.00 | 0.54 | **-0.73** | +0.27 |
| Attack | 2.00 | 0.52 | **2.26** | +0.26 |
| Mana | -1.00 | -0.46 | **-1.23** | -0.23 |
| Damage | 3.00 | 0.46 | **3.23** | +0.23 |
| Life | 1.00 | -0.37 | **0.81** | -0.19 |
| Physical | 2.00 | 0.31 | **2.16** | +0.16 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Life+Speed` | Anti-synergie (-) | 5 (7%) | 5 (10%) | -0.35 | **-0.06** |
| `Attribute+Physical` | Anti-synergie (-) | 9 (12%) | 13 (26%) | -0.23 | **-0.06** |

## weapon.sceptre

Échantillon retenu : **72H [32C+40P] / 50L (122 doublons écartés)** (hits: 45766H / 6181L) — `minSupport=5`, 23 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Aura Skills have #% increased Magnitudes (`stat_315791320`) | Aura | 11 (15%) | 0 (0%) | — | +1.68 | 0.00 → **0.57** (+0.57) |
| # to Level of all Minion Skills (`stat_2162097452`) | Gem, Minion | 26 (36%) | 8 (16%) | 4.0 / 2.5 | +1.25 | 0.00 → **0.36** (+0.36) |
| Allies in your Presence deal #% increased Damage (`stat_1798257884`) | Minion, Aura, Damage | 28 (39%) | 10 (20%) | 80.0 / 59.0 | +0.96 | 0.00 → **0.33** (+0.33) |
| Allies in your Presence have #% increased Critical Hit Chance (`stat_1250712710`) | Minion, Aura, Critical | 19 (26%) | 6 (12%) | 27.0 / 23.0 | +0.89 | 0.00 → **0.30** (+0.30) |
| Allies in your Presence deal # to # added Attack Lightning Damage (`stat_2854751904`) | Minion, Aura, Attack, Elemental, Damage | 27 (38%) | 9 (18%) | 21.0 / 23.5 | +0.74 | 0.00 → **0.25** (+0.25) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 8 (11%) | 12 (24%) | — | -0.71 | 0.00 → **-0.20** (-0.20) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 1.06 | **0.53** | +0.53 |
| Critical | 0.00 | 0.69 | **0.34** | +0.34 |
| Physical | 0.00 | 0.59 | **0.30** | +0.30 |
| Spirit | 0.00 | 0.53 | **0.26** | +0.26 |
| Damage | 2.00 | 0.45 | **2.23** | +0.23 |
| Minion | 3.00 | 0.36 | **3.18** | +0.18 |
| Aura | 3.00 | 0.32 | **3.16** | +0.16 |
| Attack | -2.00 | 0.30 | **-1.85** | +0.15 |
| Mana | -1.00 | -0.12 | **-1.06** | -0.06 |
| Resistance | 2.00 | 0.01 | **2.01** | +0.01 |
| Attribute | 1.00 | 0.00 | **1.00** | +0.00 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Mana+Resistance` | Anti-synergie (-) | 8 (11%) | 10 (20%) | -0.46 | **-0.11** |
| `Caster+Spirit` | Anti-synergie (-) | 5 (7%) | 5 (10%) | -0.43 | **-0.08** |

## armour.chest

Échantillon retenu : **79H [39C+40P] / 50L (129 doublons écartés)** (hits: 104142H / 33606L) — `minSupport=5`, 31 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 18 (23%) | 2 (4%) | — | +1.35 | 0.00 → **0.21** (+0.21) |
| #% increased Energy Shield (`stat_4015621042`) | Defences | 20 (25%) | 9 (18%) | 106.5 / 40.0 | +1.25 | 0.50 → **0.75** (+0.25) |
| #% of Armour also applies to Elemental Damage (`stat_3362812763`) | Defences, Elemental, Damage | 23 (29%) | 5 (10%) | 41.0 / 39.0 | +1.03 | 0.00 → **0.29** (+0.29) |
| # to Armour (Local) (`stat_3484657501`) | Defences | 30 (38%) | 17 (34%) | 229.0 / 109.0 | +0.81 | 0.00 → **0.21** (+0.21) |
| # to Spirit (`stat_3981240776`) | Spirit | 38 (48%) | 12 (24%) | 50.0 / 50.0 | +0.73 | 3.00 → **3.38** (+0.38) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to # Physical Thorns damage (`stat_2881298780`) | Physical, Damage | 0 (0%) | 6 (12%) | — | -1.47 | 0.00 → **-0.30** (-0.30) |
| # Life Regeneration per second (`stat_3325883026`) | Life | 8 (10%) | 17 (34%) | 22.5 / 20.9 | -1.07 | -2.00 → **-2.30** (-0.30) |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 4 (5%) | 7 (14%) | — | -0.76 | 0.00 → **-0.20** (-0.20) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Physical | 0.00 | -1.25 | **-0.63** | -0.63 |
| Spirit | 0.00 | 0.62 | **0.31** | +0.31 |
| Damage | 0.00 | 0.50 | **0.25** | +0.25 |
| Defences | 2.00 | 0.42 | **2.21** | +0.21 |
| Speed | 0.00 | -0.39 | **-0.19** | -0.19 |
| Resistance | 3.00 | 0.35 | **3.18** | +0.18 |
| Elemental | 0.00 | 0.35 | **0.17** | +0.17 |
| Attribute | 2.00 | 0.27 | **2.13** | +0.13 |
| Life | 2.00 | -0.20 | **1.90** | -0.10 |

## armour.helmet

Échantillon retenu : **80H [40C+40P] / 50L (130 doublons écartés)** (hits: 82689H / 30268L) — `minSupport=5`, 26 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Energy Shield (`stat_4015621042`) | Defences | 38 (48%) | 6 (12%) | 94.5 / 35.0 | +2.29 | 0.50 → **0.75** (+0.25) |
| # to maximum Energy Shield (Local) (`stat_4052037485`) | Defences | 34 (43%) | 9 (18%) | 59.0 / 25.0 | +1.68 | 0.50 → **0.77** (+0.27) |
| # to Level of all Minion Skills (`stat_2162097452`) | Gem, Minion | 8 (10%) | 1 (2%) | — | +0.92 | 0.00 → **0.36** (+0.36) |
| # to Armour (Local) (`stat_3484657501`) | Defences | 11 (14%) | 7 (14%) | 179.0 / 88.0 | +0.65 | 0.00 → **0.21** (+0.21) |
| #% of Armour also applies to Elemental Damage (`stat_3362812763`) | Defences, Elemental, Damage | 8 (10%) | 2 (4%) | — | +0.61 | 0.00 → **0.29** (+0.29) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Accuracy Rating (`stat_803737631`) | Attack | 3 (4%) | 9 (18%) | 34.0 / 204.0 | -1.16 | 0.00 → **-0.21** (-0.21) |
| # Life Regeneration per second (`stat_3325883026`) | Life | 4 (5%) | 5 (10%) | 11.8 / 14.4 | -0.49 | -2.00 → **-2.30** (-0.30) |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 4 (5%) | 5 (10%) | — | -0.49 | 0.00 → **-0.20** (-0.20) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Attack | 0.00 | -0.99 | **-0.49** | -0.49 |
| Gem | 0.00 | 0.78 | **0.39** | +0.39 |
| Minion | -2.00 | 0.78 | **-1.61** | +0.39 |
| Defences | 2.00 | 0.76 | **2.38** | +0.38 |
| Critical | -1.00 | 0.61 | **-0.69** | +0.31 |
| Damage | 0.00 | 0.52 | **0.26** | +0.26 |
| Rarity | 0.00 | 0.47 | **0.24** | +0.24 |
| Attribute | 2.00 | -0.26 | **1.87** | -0.13 |
| Mana | -1.00 | -0.12 | **-1.06** | -0.06 |
| Resistance | 3.00 | 0.10 | **3.05** | +0.05 |
| Life | 2.00 | 0.08 | **2.04** | +0.04 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Damage+Life` | Synergie (+) | 8 (10%) | 1 (2%) | +0.47 | **+0.08** |

## armour.boots

Échantillon retenu : **80H [40C+40P] / 50L (130 doublons écartés)** (hits: 115417H / 21640L) — `minSupport=5`, 32 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Immune to Chill (`stat_3510243006`) | — | 12 (15%) | 0 (0%) | — | +1.67 | 0.00 → **0.57** (+0.57) |
| Cannot be Frozen (`stat_876831634`) | — | 11 (14%) | 0 (0%) | — | +1.59 | 0.00 → **0.54** (+0.54) |
| # to maximum Energy Shield (Local) (`stat_4052037485`) | Defences | 17 (21%) | 4 (8%) | 43.0 / 22.0 | +1.47 | 0.50 → **0.77** (+0.27) |
| Grants Skill: Decompose (`stat_3945050822`) | — | 6 (8%) | 0 (0%) | — | +1.10 | 0.00 → **0.38** (+0.38) |
| #% increased Armour (Local) (`stat_1062208444`) | Defences | 22 (28%) | 4 (8%) | 78.0 / 80.0 | +1.10 | 0.00 → **0.26** (+0.26) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% reduced Shock duration on you (`stat_99927264`) | — | 1 (1%) | 5 (10%) | — | -1.05 | 0.00 → **-0.36** (-0.36) |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 1 (1%) | 5 (10%) | — | -1.05 | 0.00 → **-0.20** (-0.20) |
| # Life Regeneration per second (`stat_3325883026`) | Life | 4 (5%) | 11 (22%) | 14.5 / 12.1 | -1.02 | -2.00 → **-2.30** (-0.30) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Mana | -1.00 | -0.92 | **-1.46** | -0.46 |
| Recovery | 0.00 | 0.83 | **0.41** | +0.41 |
| Damage | 0.00 | 0.77 | **0.39** | +0.39 |
| Rarity | 0.00 | 0.59 | **0.29** | +0.29 |
| Speed | 3.00 | 0.51 | **3.25** | +0.26 |
| Defences | 2.00 | 0.36 | **2.18** | +0.18 |
| Resistance | 2.00 | 0.33 | **2.17** | +0.17 |
| Elemental | 0.00 | 0.31 | **0.16** | +0.16 |
| Life | 2.00 | -0.13 | **1.93** | -0.07 |
| Attribute | 1.00 | -0.11 | **0.95** | -0.05 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Attribute+Mana` | Anti-synergie (-) | 1 (1%) | 7 (14%) | -0.40 | **-0.07** |

## armour.gloves

Échantillon retenu : **78H [38C+40P] / 50L (128 doublons écartés)** (hits: 129696H / 20608L) — `minSupport=5`, 35 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Melee Skills (`stat_9187492`) | Gem, Attack | 23 (29%) | 1 (2%) | — | +1.92 | 3.00 → **3.38** (+0.38) |
| #% increased Energy Shield (`stat_4015621042`) | Defences | 13 (17%) | 3 (6%) | 91.0 / 64.0 | +1.15 | 0.50 → **0.75** (+0.25) |
| # to maximum Energy Shield (Local) (`stat_4052037485`) | Defences | 10 (13%) | 1 (2%) | — | +1.12 | 0.50 → **0.77** (+0.27) |
| #% increased Armour (Local) (`stat_1062208444`) | Defences | 12 (15%) | 2 (4%) | — | +0.98 | 0.00 → **0.26** (+0.26) |
| #% increased Attack Speed (`stat_681332047`) | Speed, Attack | 12 (15%) | 2 (4%) | — | +0.98 | 0.00 → **0.22** (+0.22) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Gain # Life per Enemy Hit with Attacks (`stat_2797971005`) | Life, Attack | 1 (1%) | 5 (10%) | — | -1.05 | 0.00 → **-0.36** (-0.36) |
| Gain # Life per enemy killed (`stat_3695891184`) | Life | 5 (6%) | 8 (16%) | 48.0 / 58.0 | -0.73 | 0.00 → **-0.22** (-0.22) |
| # to Accuracy Rating (`stat_803737631`) | Attack | 6 (8%) | 7 (14%) | 242.5 / 227.0 | -0.42 | 0.00 → **-0.21** (-0.21) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 1.63 | **0.81** | +0.81 |
| Speed | 2.00 | 0.83 | **2.42** | +0.42 |
| Mana | -1.00 | -0.71 | **-1.35** | -0.35 |
| Attack | 3.00 | 0.49 | **3.25** | +0.25 |
| Damage | 3.00 | 0.43 | **3.21** | +0.21 |
| Defences | 1.00 | 0.42 | **1.21** | +0.21 |
| Physical | 0.00 | 0.34 | **0.17** | +0.17 |
| Critical | 2.00 | 0.34 | **2.17** | +0.17 |
| Elemental | 2.00 | 0.24 | **2.12** | +0.12 |
| Resistance | 1.00 | 0.03 | **1.01** | +0.01 |
| Life | 1.00 | 0.03 | **1.01** | +0.01 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Critical+Physical` | Synergie (+) | 8 (10%) | 1 (2%) | +0.69 | **+0.12** |
| `Life+Mana` | Anti-synergie (-) | 10 (13%) | 21 (42%) | -0.35 | **-0.10** |
| `Critical+Life` | Anti-synergie (-) | 4 (5%) | 5 (10%) | -0.57 | **-0.10** |

## armour.shield

Échantillon retenu : **73H [33C+40P] / 50L** (hits: 24164H / 10672L) — `minSupport=5`, 31 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Spell Skills (`stat_124131830`) | Gem, Caster | 16 (22%) | 0 (0%) | — | +2.02 | 0.00 → **0.61** (+0.61) |
| #% more Spell Damage (`stat_2886964002`) | Caster, Damage | 14 (19%) | 1 (2%) | — | +1.49 | 0.00 → **0.34** (+0.34) |
| Gain #% of Elemental Damage as Extra Cold Damage (`stat_1158842087`) | Elemental, Damage | 8 (11%) | 0 (0%) | — | +1.40 | 0.00 → **0.59** (+0.59) |
| #% increased Cooldown Recovery Rate (`stat_1004011302`) | Recovery | 8 (11%) | 0 (0%) | — | +1.40 | 0.00 → **0.38** (+0.38) |
| #% increased Armour (Local) (`stat_1062208444`) | Defences | 20 (27%) | 8 (16%) | 102.0 / 53.0 | +1.14 | 0.00 → **0.26** (+0.26) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 4 (5%) | 7 (14%) | — | -0.71 | 0.00 → **-0.20** (-0.20) |
| # to # Physical Thorns damage (`stat_2881298780`) | Physical, Damage | 4 (5%) | 11 (22%) | 161.5 / 94.5 | -0.64 | 0.00 → **-0.30** (-0.30) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 1.72 | **0.86** | +0.86 |
| Recovery | 0.00 | 1.19 | **0.59** | +0.59 |
| Caster | 0.00 | 0.93 | **0.47** | +0.47 |
| Mana | 1.00 | 0.67 | **1.33** | +0.33 |
| Critical | -1.00 | 0.56 | **-0.72** | +0.28 |
| Damage | 0.00 | 0.53 | **0.27** | +0.27 |
| Speed | 0.00 | 0.48 | **0.24** | +0.24 |
| Defences | 3.00 | 0.33 | **3.17** | +0.17 |
| Attribute | 2.00 | 0.29 | **2.15** | +0.14 |
| Life | 2.00 | 0.18 | **2.09** | +0.09 |
| Resistance | 3.00 | 0.02 | **3.01** | +0.01 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Life+Physical` | Synergie (+) | 10 (14%) | 5 (10%) | +0.44 | **+0.10** |
| `Gem+Speed` | Synergie (+) | 8 (11%) | 0 (0%) | +0.52 | **+0.08** |
| `Caster+Recovery` | Synergie (+) | 8 (11%) | 0 (0%) | +0.49 | **+0.08** |

## armour.focus

Échantillon retenu : **74H [34C+40P] / 50L** (hits: 14036H / 4160L) — `minSupport=5`, 18 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Spell Skills (`stat_124131830`) | Gem, Caster | 24 (32%) | 0 (0%) | — | +2.42 | 0.00 → **0.61** (+0.61) |
| #% increased Cooldown Recovery Rate (`stat_1004011302`) | Recovery | 14 (19%) | 0 (0%) | — | +1.88 | 0.00 → **0.38** (+0.38) |
| Gain #% of Elemental Damage as Extra Cold Damage (`stat_1158842087`) | Elemental, Damage | 13 (18%) | 0 (0%) | — | +1.81 | 0.00 → **0.59** (+0.59) |
| #% more Spell Damage (`stat_3217704906`) | Caster, Damage | 16 (22%) | 2 (4%) | — | +1.30 | 0.00 → **0.44** (+0.44) |
| #% increased Critical Hit Chance for Spells (`stat_737908626`) | Critical | 16 (22%) | 5 (10%) | 50.5 / 44.0 | +0.82 | 0.00 → **0.27** (+0.27) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 3 (4%) | 7 (14%) | — | -0.89 | 0.00 → **-0.20** (-0.20) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 2.06 | **1.03** | +1.03 |
| Recovery | 0.00 | 1.60 | **0.80** | +0.80 |
| Caster | 3.00 | 0.98 | **3.49** | +0.49 |
| Damage | 0.00 | 0.92 | **0.46** | +0.46 |
| Speed | 0.00 | 0.66 | **0.33** | +0.33 |
| Critical | 3.00 | 0.45 | **3.22** | +0.22 |
| Elemental | 2.00 | 0.25 | **2.13** | +0.13 |
| Mana | -1.00 | 0.21 | **-0.90** | +0.10 |
| Defences | 1.00 | 0.08 | **1.04** | +0.04 |

## armour.quiver

Échantillon retenu : **76H [36C+40P] / 50L** (hits: 17760H / 5919L) — `minSupport=5`, 20 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Projectile Skills (`stat_1202301673`) | Gem, Attack | 49 (64%) | 7 (14%) | 1.0 / 1.0 | +1.56 | 3.00 → **3.32** (+0.32) |
| #% increased Damage with Bow Skills (`stat_1241625305`) | Attack, Damage | 48 (63%) | 9 (18%) | 39.0 / 34.0 | +1.44 | 0.00 → **0.49** (+0.49) |
| Increases and Reductions to Projectile Speed also apply to Damage with Bows (`stat_414821772`) | Attack, Damage | 6 (8%) | 0 (0%) | — | +1.14 | 0.00 → **0.39** (+0.39) |
| #% increased Attack Speed (`stat_681332047`) | Speed, Attack | 46 (61%) | 18 (36%) | 12.0 / 12.5 | +0.56 | 0.00 → **0.22** (+0.22) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Gain # Life per enemy killed (`stat_3695891184`) | Life | 8 (11%) | 19 (38%) | 36.5 / 37.0 | -1.23 | 0.00 → **-0.22** (-0.22) |
| #% increased Magnitude of Poison you inflict (`stat_2487305362`) | — | 2 (3%) | 5 (10%) | — | -0.81 | 0.00 → **-0.28** (-0.28) |
| # to Accuracy Rating (`stat_803737631`) | Attack | 12 (16%) | 14 (28%) | 302.0 / 258.0 | -0.41 | 0.00 → **-0.21** (-0.21) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 1.32 | **0.66** | +0.66 |
| Life | 2.00 | -1.04 | **1.48** | -0.52 |
| Speed | 2.00 | 0.48 | **2.24** | +0.24 |
| Attack | 2.00 | 0.35 | **2.18** | +0.18 |
| Damage | 3.00 | 0.20 | **3.10** | +0.10 |
| Critical | 3.00 | 0.20 | **3.10** | +0.10 |
| Elemental | 2.00 | -0.03 | **1.98** | -0.02 |
| Mana | -1.00 | -0.01 | **-1.00** | -0.00 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Life+Physical` | Synergie (+) | 7 (9%) | 11 (22%) | +0.45 | **+0.11** |
| `Critical+Life` | Anti-synergie (-) | 2 (3%) | 10 (20%) | -0.48 | **-0.10** |
| `Critical+Mana` | Anti-synergie (-) | 4 (5%) | 5 (10%) | -0.51 | **-0.09** |

## accessory.amulet

Échantillon retenu : **79H [39C+40P] / 50L** (hits: 172527H / 38912L) — `minSupport=5`, 34 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Melee Skills (`stat_9187492`) | Gem, Attack | 16 (20%) | 0 (0%) | — | +1.95 | 3.00 → **3.38** (+0.38) |
| # to Spirit (`stat_3981240776`) | Spirit | 37 (47%) | 16 (32%) | 46.0 / 14.5 | +1.49 | 3.00 → **3.38** (+0.38) |
| # to Level of all Projectile Skills (`stat_1202301673`) | Gem, Attack | 11 (14%) | 1 (2%) | — | +1.20 | 3.00 → **3.32** (+0.32) |
| #% to Maximum Quality (`stat_2039822488`) | — | 6 (8%) | 0 (0%) | — | +1.11 | 0.00 → **0.26** (+0.26) |
| # to all Attributes (`stat_1379411836`) | Attribute | 29 (37%) | 17 (34%) | 17.0 / 7.0 | +0.91 | 0.00 → **0.27** (+0.27) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # Life Regeneration per second (`stat_3325883026`) | Life | 6 (8%) | 10 (20%) | 9.7 / 11.7 | -0.82 | -2.00 → **-2.30** (-0.30) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Spirit | 0.00 | 1.26 | **0.63** | +0.63 |
| Attack | 0.00 | 0.97 | **0.48** | +0.48 |
| Gem | 3.00 | 0.91 | **3.46** | +0.46 |
| Rarity | 0.00 | 0.45 | **0.23** | +0.23 |
| Minion | 0.00 | 0.34 | **0.17** | +0.17 |
| Attribute | 1.00 | 0.29 | **1.15** | +0.15 |
| Damage | 3.00 | -0.22 | **2.89** | -0.11 |
| Resistance | 2.00 | 0.13 | **2.07** | +0.07 |
| Critical | 2.00 | -0.07 | **1.97** | -0.04 |
| Mana | -1.00 | -0.04 | **-1.02** | -0.02 |
| Defences | 2.00 | -0.01 | **2.00** | -0.00 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Defences+Rarity` | Synergie (+) | 32 (41%) | 10 (20%) | +0.23 | **+0.07** |
| `Life+Mana` | Anti-synergie (-) | 10 (13%) | 16 (32%) | -0.43 | **-0.12** |
| `Caster+Life` | Anti-synergie (-) | 8 (10%) | 10 (20%) | -0.35 | **-0.08** |

## accessory.ring

Échantillon retenu : **80H [40C+40P] / 50L** (hits: 200000H / 58055L) — `minSupport=5`, 35 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% to Maximum Quality (`stat_2039822488`) | — | 9 (11%) | 0 (0%) | — | +1.42 | 0.00 → **0.26** (+0.26) |
| #% increased Rarity of Items found (`stat_3917489142`) | Rarity | 42 (53%) | 12 (24%) | 16.0 / 13.5 | +0.98 | 2.00 → **2.22** (+0.22) |
| Minions deal #% increased Damage (`stat_1589917703`) | Minion, Damage | 5 (6%) | 0 (0%) | — | +0.97 | 0.00 → **0.33** (+0.33) |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 18 (23%) | 6 (12%) | 16.0 / 13.0 | +0.77 | 0.00 → **0.21** (+0.21) |
| #% increased Fire Damage (`stat_3962278098`) | Elemental, Damage | 14 (18%) | 4 (8%) | 32.0 / 31.5 | +0.67 | 0.00 → **0.23** (+0.23) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Accuracy Rating (`stat_803737631`) | Attack | 4 (5%) | 12 (24%) | 160.5 / 179.5 | -1.28 | 0.00 → **-0.21** (-0.21) |
| # Life Regeneration per second (`stat_3325883026`) | Life | 2 (3%) | 3 (6%) | — | -0.46 | -2.00 → **-2.30** (-0.30) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Rarity | 0.00 | 0.83 | **0.42** | +0.42 |
| Resistance | 3.00 | 0.49 | **3.24** | +0.24 |
| Elemental | 0.00 | 0.44 | **0.22** | +0.22 |
| Critical | 2.00 | 0.36 | **2.18** | +0.18 |
| Damage | 2.00 | 0.32 | **2.16** | +0.16 |
| Minion | -2.00 | 0.31 | **-1.84** | +0.15 |
| Life | 3.00 | 0.21 | **3.11** | +0.11 |
| Attribute | 2.00 | -0.12 | **1.94** | -0.06 |
| Speed | 1.00 | -0.11 | **0.95** | -0.05 |
| Mana | -1.00 | 0.00 | **-1.00** | +0.00 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Physical+Rarity` | Synergie (+) | 17 (21%) | 3 (6%) | +0.41 | **+0.10** |
| `Attribute+Defences` | Synergie (+) | 8 (10%) | 8 (16%) | +0.36 | **+0.08** |
| `Caster+Physical` | Anti-synergie (-) | 4 (5%) | 10 (20%) | -0.93 | **-0.20** |
| `Defences+Physical` | Anti-synergie (-) | 2 (3%) | 9 (18%) | -0.82 | **-0.16** |
