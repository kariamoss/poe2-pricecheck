# Rapport de calibration méta PoE2 — Conquerors of Wraeclast

- **Généré le** : `2026-12-27T18:13:11.936Z`
- **Paramètres** : `alpha=0.4`, `minSupport=5` (adaptatif `max(5, round(8%))`), `epsilon=0.05`, max 1 item/vendeur
- **Snapshots fusionnés** : 2 (`2026-12-23T17:42:26.401Z`, `2026-12-27T18:13:11.936Z`)
- **Doublons éliminés** : 1 / 3136 items bruts (0.0%)
- **Répartition High stratifiée** : 726 Classique / 799 Premium
- **Fenêtres prix** : Haut de gamme `3–10 div (Classique) + 10–50 div (Premium)` [mode `stratified` ; slots à plafond bas `3–50 div`] vs Bas de gamme `1–5 ex` (`securable`, `mirrored: false`, `1day/3days`, `indexed: desc`)
- **Échantillon effectif post-déduplication** : 1825 items haut de gamme, 1310 items bas de gamme (22 slots)

## Vue d’ensemble par slot

| Slot | Échantillon retenu (post-dédup) | minSup | Hits High | Hits Low | Stats | En hausse (↑) | En baisse (↓) |
| --- | --- | ---: | ---: | ---: | ---: | --- | --- |
| `weapon.bow` | 144H [64C+80P] / 130L | 10 | 15855 | 4986 | 28 | Companions have #% increased Attack Speed (+2.73) | Grants # Life per Enemy Hit (-1.51) |
| `weapon.crossbow` | 145H [66C+79P] / 130L (1 doublon écarté) | 10 | 12062 | 5072 | 34 | # to Level of all Attack Skills (+2.45) | #% increased Attribute Requirements (-0.78) |
| `weapon.wand` | 156H [76C+80P] / 50L | 5 | 19996 | 7135 | 33 | # to Level of all Spell Skills (+1.61) | # to maximum number of Elemental Infusions (-1.13) |
| `weapon.staff` | 80H [40C+40P] / 50L | 5 | 20000 | 8371 | 29 | Gain #% of Elemental Damage as Extra Cold Damage (+2.30) | #% increased Light Radius (-0.89) |
| `weapon.warstaff` | 72H [32C+40P] / 50L | 5 | 12987 | 4435 | 28 | # to Level of all Attack Skills (+2.26) | #% increased Attribute Requirements (-0.61) |
| `weapon.sceptre` | 73H [33C+40P] / 50L | 5 | 20000 | 5771 | 23 | Aura Skills have #% increased Magnitudes (+1.49) | Allies in your Presence have #% increased Cast Speed (-0.61) |
| `armour.chest` | 80H [40C+40P] / 50L | 5 | 20000 | 10000 | 29 | # to Armour (Local) (+1.47) | # to # Physical Thorns damage (-1.35) |
| `armour.helmet` | 80H [40C+40P] / 50L | 5 | 20000 | 10000 | 26 | # to Armour (Local) (+2.17) | # to Accuracy Rating (-1.04) |
| `armour.boots` | 80H [40C+40P] / 50L | 5 | 20000 | 10000 | 30 | #% of Armour also applies to Elemental Damage (+1.60) | # Life Regeneration per second (-1.00) |
| `armour.gloves` | 80H [40C+40P] / 50L | 5 | 20000 | 10000 | 35 | # to Level of all Melee Skills (+1.99) | # to Accuracy Rating (-0.55) |
| `armour.shield` | 80H [40C+40P] / 50L | 5 | 19878 | 9904 | 33 | # to Level of all Spell Skills (+2.05) | # to Stun Threshold (-0.97) |
| `armour.focus` | 68H [28C+40P] / 50L | 5 | 12463 | 4087 | 18 | # to Level of all Spell Skills (+2.63) | #% increased Attribute Requirements (-0.64) |
| `armour.quiver` | 80H [40C+40P] / 50L | 5 | 18423 | 6110 | 19 | # to Level of all Projectile Skills (+1.61) | # to Accuracy Rating (-0.64) |
| `accessory.amulet` | 80H [40C+40P] / 50L | 5 | 20000 | 10000 | 34 | # to Spirit (+2.15) | # Life Regeneration per second (-0.27) |
| `accessory.ring` | 67H [27C+40P] / 50L | 5 | 20000 | 10000 | 30 | Adds # to # Cold damage to Attacks (+1.14) | # Life Regeneration per second (-1.37) |
| `accessory.belt` | 80H [40C+40P] / 50L | 5 | 20000 | 10000 | 32 | #% increased Explicit Resistance Modifier magnitudes (+1.42) | # to Stun Threshold (-2.07) |
| `jewel` | 80H [40C+40P] / 50L | 5 | 20000 | 10000 | 31 | Gain # Rage on Melee Hit (+1.10) | Sand Disks have #% increased Area of Effect (-1.32) |
| `flask.life` | 50H / 50L | 5 | 518 | 6334 | 11 | #% of Recovery applied Instantly (+1.07) | — |
| `flask.mana` | 50H / 50L | 5 | 270 | 5619 | 11 | #% increased Amount Recovered (+0.71) | #% increased Mana Recovered (-0.61) |
| `flask.charm` | 50H / 50L | 5 | 1502 | 9601 | 11 | Recover # Life when Used (+2.43) | — |
| `map.tablet` | 50H / 50L | 4 | 10000 | 5224 | 22 | Map has #% increased chance to contain Rogue Exiles (+0.74) | #% increased Expedition Explosive Area of Effect in Map (-1.79) |
| `sanctum.relic` | 50H / 50L | 4 | 374 | 4742 | 18 | #% to Honour Resistance (+1.61) | Gain # Sacred Water at the start of the Trial (-1.73) |

## weapon.bow

Échantillon retenu : **144H [64C+80P] / 130L** (hits: 15855H / 4986L) — `minSupport=10`, 28 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Companions have #% increased Attack Speed (`stat_666077204`) | Speed, Attack | 48 (33%) | 0 (0%) | — | +2.73 | 0.00 → **0.93** (+0.93) |
| # to Level of all Attack Skills (`stat_3035140377`) | Gem, Attack | 54 (38%) | 1 (1%) | — | +2.67 | 0.00 → **0.86** (+0.86) |
| #% increased Attack Speed (Local) (`stat_210067635`) | Speed, Attack | 75 (52%) | 16 (12%) | 15.0 / 13.5 | +1.70 | 0.00 → **0.49** (+0.49) |
| #% increased Physical Damage (`stat_1509134228`) | Physical, Damage | 122 (85%) | 60 (46%) | 149.5 / 63.5 | +1.56 | 0.00 → **0.43** (+0.43) |
| Adds # to # Physical Damage (`stat_1940865751`) | Physical, Damage | 98 (68%) | 55 (42%) | 27.3 / 21.5 | +0.80 | 0.00 → **0.28** (+0.28) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Grants # Life per Enemy Hit (`stat_821021828`) | Life | 3 (2%) | 22 (17%) | 5.0 / 5.0 | -1.51 | 0.00 → **-0.31** (-0.31) |
| #% increased Light Radius (`stat_1263695895`) | — | 6 (4%) | 17 (13%) | 15.0 / 15.0 | -0.91 | 0.00 → **-0.22** (-0.22) |
| Targets can be affected by # of your Poisons at the same time (`stat_1755296234`) | — | 3 (2%) | 9 (7%) | 1.0 / 1.0 | -0.70 | 0.00 → **-0.24** (-0.24) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Speed | 2.00 | 1.75 | **2.87** | +0.87 |
| Gem | 0.00 | 1.20 | **0.60** | +0.60 |
| Physical | 2.00 | 0.77 | **2.38** | +0.38 |
| Attack | 2.00 | 0.69 | **2.35** | +0.34 |
| Damage | 3.00 | 0.55 | **3.27** | +0.28 |
| Life | 1.00 | -0.42 | **0.79** | -0.21 |
| Elemental | 2.00 | 0.33 | **2.17** | +0.17 |
| Mana | -1.00 | -0.08 | **-1.04** | -0.04 |
| Critical | 3.00 | -0.05 | **2.98** | -0.02 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Critical+Life` | Anti-synergie (-) | 4 (3%) | 16 (12%) | -0.65 | **-0.16** |
| `Attribute+Life` | Anti-synergie (-) | 5 (3%) | 18 (14%) | -0.46 | **-0.12** |

## weapon.crossbow

Échantillon retenu : **145H [66C+79P] / 130L (1 doublon écarté)** (hits: 12062H / 5072L) — `minSupport=10`, 34 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Attack Skills (`stat_3035140377`) | Gem, Attack | 38 (26%) | 0 (0%) | — | +2.45 | 0.00 → **0.86** (+0.86) |
| #% increased Magnitude of Ailments you inflict (`stat_1303248024`) | — | 18 (12%) | 0 (0%) | — | +1.67 | 0.00 → **0.57** (+0.57) |
| Adds # to # Fire Damage (`stat_709508406`) | Elemental, Damage | 70 (48%) | 48 (37%) | 128.0 / 40.0 | +1.41 | 0.00 → **0.30** (+0.30) |
| # to Level of all Projectile Skills (`stat_1202301673`) | Gem, Attack | 59 (41%) | 25 (19%) | 4.0 / 3.0 | +1.12 | 3.00 → **3.36** (+0.36) |
| #% increased Physical Damage (`stat_1509134228`) | Physical, Damage | 80 (55%) | 52 (40%) | 132.0 / 62.5 | +1.09 | 0.00 → **0.43** (+0.43) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 18 (12%) | 34 (26%) | — | -0.78 | 0.00 → **-0.20** (-0.20) |
| Bolts Pierce # additional target (`stat_850366087`) | — | 8 (6%) | 17 (13%) | 1.0 / 1.0 | -0.73 | 0.00 → **-0.25** (-0.25) |
| Rain Skills fire an additional Projectile (`stat_349309988`) | Attack, Elemental | 9 (6%) | 18 (14%) | — | -0.70 | 0.00 → **-0.24** (-0.24) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 1.30 | **0.65** | +0.65 |
| Speed | 2.00 | 0.56 | **2.28** | +0.28 |
| Attack | 2.00 | 0.53 | **2.26** | +0.26 |
| Damage | 3.00 | 0.50 | **3.25** | +0.25 |
| Elemental | 2.00 | 0.48 | **2.24** | +0.24 |
| Physical | 2.00 | 0.45 | **2.23** | +0.23 |
| Life | 1.00 | -0.37 | **0.81** | -0.18 |
| Mana | -1.00 | -0.20 | **-1.10** | -0.10 |
| Critical | 3.00 | -0.15 | **2.93** | -0.07 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Gem+Recovery` | Synergie (+) | 23 (16%) | 4 (3%) | +0.44 | **+0.12** |
| `Critical+Physical` | Synergie (+) | 23 (16%) | 25 (19%) | +0.21 | **+0.07** |
| `Life+Recovery` | Synergie (+) | 13 (9%) | 18 (14%) | +0.23 | **+0.07** |
| `Critical+Recovery` | Anti-synergie (-) | 1 (1%) | 11 (8%) | -1.36 | **-0.27** |
| `Critical+Speed` | Anti-synergie (-) | 4 (3%) | 7 (5%) | -0.67 | **-0.13** |

## weapon.wand

Échantillon retenu : **156H [76C+80P] / 50L** (hits: 19996H / 7135L) — `minSupport=5`, 33 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Spell Skills (`stat_124131830`) | Gem, Caster | 46 (29%) | 2 (4%) | — | +1.61 | 0.00 → **0.60** (+0.60) |
| Trigger Elemental Discharge when you Consume Ignite (`stat_2083919829`) | Elemental | 22 (14%) | 0 (0%) | — | +1.61 | 0.00 → **0.55** (+0.55) |
| #% increased Elemental Damage (`stat_3141070085`) | Elemental, Damage | 14 (9%) | 0 (0%) | — | +1.24 | 0.00 → **0.37** (+0.37) |
| Gain #% of Elemental Damage as Extra Cold Damage (`stat_1158842087`) | Elemental, Damage | 13 (8%) | 0 (0%) | — | +1.18 | 0.00 → **0.64** (+0.64) |
| # to Level of all Fire Spell Skills (`stat_591105508`) | Gem, Caster, Elemental | 26 (17%) | 3 (6%) | 4.0 / 3.0 | +1.08 | 0.00 → **0.27** (+0.27) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to maximum number of Elemental Infusions (`stat_4097212302`) | Elemental | 5 (3%) | 8 (16%) | 1.0 / 1.0 | -1.13 | 0.00 → **-0.22** (-0.22) |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 15 (10%) | 11 (22%) | — | -0.74 | 0.00 → **-0.20** (-0.20) |
| #% increased Light Radius (`stat_1263695895`) | — | 10 (6%) | 5 (10%) | 15.0 / 15.0 | -0.33 | 0.00 → **-0.22** (-0.22) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 0.83 | **0.42** | +0.42 |
| Speed | 0.00 | 0.60 | **0.30** | +0.30 |
| Caster | 3.00 | 0.58 | **3.29** | +0.29 |
| Physical | 0.00 | 0.56 | **0.28** | +0.28 |
| Elemental | 2.00 | 0.54 | **2.27** | +0.27 |
| Critical | 3.00 | 0.44 | **3.22** | +0.22 |
| Damage | 0.00 | 0.42 | **0.21** | +0.21 |
| Mana | -1.00 | 0.20 | **-0.90** | +0.10 |
| Life | 1.00 | -0.17 | **0.91** | -0.09 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Critical+Life` | Anti-synergie (-) | 6 (4%) | 4 (8%) | -0.68 | **-0.12** |

## weapon.staff

Échantillon retenu : **80H [40C+40P] / 50L** (hits: 20000H / 8371L) — `minSupport=5`, 29 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Gain #% of Elemental Damage as Extra Cold Damage (`stat_1158842087`) | Elemental, Damage | 23 (29%) | 0 (0%) | — | +2.30 | 0.00 → **0.64** (+0.64) |
| # to Level of all Spell Skills (`stat_124131830`) | Gem, Caster | 24 (30%) | 5 (10%) | 4.0 / 3.0 | +1.29 | 0.00 → **0.60** (+0.60) |
| # to Level of all Chaos Spell Skills (`stat_4226189338`) | Gem, Caster | 12 (15%) | 1 (2%) | — | +1.26 | 0.00 → **0.30** (+0.30) |
| Gain #% of Damage as Extra Chaos Damage (`stat_3398787959`) | Damage | 6 (8%) | 0 (0%) | — | +1.10 | 0.00 → **0.38** (+0.38) |
| Physical Spell Hits inflict Bleeding (`stat_860496443`) | Caster, Physical | 5 (6%) | 0 (0%) | — | +0.97 | 0.00 → **0.32** (+0.32) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Light Radius (`stat_1263695895`) | — | 4 (5%) | 8 (16%) | 15.0 / 15.0 | -0.89 | 0.00 → **-0.22** (-0.22) |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 11 (14%) | 14 (28%) | — | -0.68 | 0.00 → **-0.20** (-0.20) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Speed | 0.00 | 0.75 | **0.37** | +0.37 |
| Caster | 3.00 | 0.61 | **3.30** | +0.30 |
| Gem | 0.00 | 0.55 | **0.27** | +0.27 |
| Physical | 0.00 | 0.46 | **0.23** | +0.23 |
| Damage | 0.00 | 0.44 | **0.22** | +0.22 |
| Elemental | 2.00 | 0.35 | **2.17** | +0.17 |
| Life | 1.00 | -0.17 | **0.92** | -0.09 |
| Critical | 3.00 | -0.08 | **2.96** | -0.04 |
| Mana | -1.00 | 0.01 | **-1.00** | +0.00 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Attribute+Elemental` | Synergie (+) | 21 (26%) | 12 (24%) | +0.24 | **+0.07** |
| `Attribute+Life` | Anti-synergie (-) | 2 (3%) | 6 (12%) | -0.50 | **-0.08** |
| `Attribute+Critical` | Anti-synergie (-) | 3 (4%) | 6 (12%) | -0.44 | **-0.07** |

## weapon.warstaff

Échantillon retenu : **72H [32C+40P] / 50L** (hits: 12987H / 4435L) — `minSupport=5`, 28 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Attack Skills (`stat_3035140377`) | Gem, Attack | 20 (28%) | 0 (0%) | — | +2.26 | 0.00 → **0.86** (+0.86) |
| #% increased Attack Speed (Local) (`stat_210067635`) | Speed, Attack | 31 (43%) | 6 (12%) | 22.0 / 17.5 | +1.46 | 0.00 → **0.49** (+0.49) |
| Adds # to # Cold Damage (`stat_1037193709`) | Elemental, Damage | 29 (40%) | 16 (32%) | 104.0 / 33.3 | +1.31 | 0.00 → **0.23** (+0.23) |
| Adds # to # Physical Damage (`stat_1940865751`) | Physical, Damage | 31 (43%) | 12 (24%) | 36.5 / 23.8 | +1.01 | 0.00 → **0.28** (+0.28) |
| #% increased Physical Damage (`stat_1509134228`) | Physical, Damage | 39 (54%) | 17 (34%) | 105.0 / 82.0 | +0.73 | 0.00 → **0.43** (+0.43) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 9 (13%) | 12 (24%) | — | -0.61 | 0.00 → **-0.20** (-0.20) |
| Grants # Life per Enemy Hit (`stat_821021828`) | Life | 7 (10%) | 8 (16%) | 5.0 / 5.0 | -0.43 | 0.00 → **-0.31** (-0.31) |
| #% increased Light Radius (`stat_1263695895`) | — | 2 (3%) | 3 (6%) | — | -0.42 | 0.00 → **-0.22** (-0.22) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Speed | 2.00 | 1.24 | **2.62** | +0.62 |
| Spirit | 0.00 | -0.87 | **-0.44** | -0.44 |
| Gem | 0.00 | 0.82 | **0.41** | +0.41 |
| Elemental | 2.00 | 0.61 | **2.31** | +0.30 |
| Attack | 2.00 | 0.61 | **2.31** | +0.30 |
| Damage | 3.00 | 0.53 | **3.27** | +0.27 |
| Critical | 3.00 | 0.51 | **3.26** | +0.26 |
| Physical | 2.00 | 0.47 | **2.24** | +0.24 |
| Mana | -1.00 | 0.32 | **-0.84** | +0.16 |
| Life | 1.00 | -0.18 | **0.91** | -0.09 |
| Defences | -1.00 | 0.02 | **-0.99** | +0.01 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Attribute+Life` | Anti-synergie (-) | 3 (4%) | 9 (18%) | -0.61 | **-0.12** |
| `Attribute+Critical` | Anti-synergie (-) | 3 (4%) | 6 (12%) | -0.65 | **-0.11** |

## weapon.sceptre

Échantillon retenu : **73H [33C+40P] / 50L** (hits: 20000H / 5771L) — `minSupport=5`, 23 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Aura Skills have #% increased Magnitudes (`stat_315791320`) | Aura | 9 (12%) | 0 (0%) | — | +1.49 | 0.00 → **0.51** (+0.51) |
| # to Level of all Minion Skills (`stat_2162097452`) | Gem, Minion | 29 (40%) | 8 (16%) | 4.0 / 3.0 | +1.18 | 0.00 → **0.34** (+0.34) |
| Allies in your Presence Regenerate # Life per second (`stat_4010677958`) | Minion, Aura, Life | 28 (38%) | 17 (34%) | 24.6 / 8.9 | +1.08 | 0.00 → **0.37** (+0.37) |
| #% increased Presence Area of Effect (`stat_101878827`) | Aura | 16 (22%) | 4 (8%) | 68.0 / 64.0 | +0.93 | 0.00 → **0.32** (+0.32) |
| Allies in your Presence have #% increased Critical Damage Bonus (`stat_3057012405`) | Minion, Aura, Critical, Damage | 16 (22%) | 5 (10%) | 29.0 / 23.0 | +0.92 | 0.00 → **0.31** (+0.31) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Allies in your Presence have #% increased Cast Speed (`stat_289128254`) | Minion, Aura, Speed, Caster | 10 (14%) | 13 (26%) | 17.0 / 17.0 | -0.61 | 0.00 → **-0.21** (-0.21) |
| #% increased Light Radius (`stat_1263695895`) | — | 9 (12%) | 9 (18%) | 15.0 / 15.0 | -0.34 | 0.00 → **-0.22** (-0.22) |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 8 (11%) | 8 (16%) | — | -0.33 | 0.00 → **-0.20** (-0.20) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 1.00 | **0.50** | +0.50 |
| Critical | 0.00 | 0.67 | **0.33** | +0.33 |
| Physical | 0.00 | 0.61 | **0.30** | +0.30 |
| Damage | 2.00 | 0.54 | **2.27** | +0.27 |
| Life | 0.00 | 0.54 | **0.27** | +0.27 |
| Caster | 0.00 | -0.52 | **-0.26** | -0.26 |
| Aura | 3.00 | 0.49 | **3.25** | +0.24 |
| Attack | -2.00 | 0.47 | **-1.76** | +0.24 |
| Minion | 3.00 | 0.47 | **3.23** | +0.23 |
| Resistance | 2.00 | -0.45 | **1.77** | -0.23 |
| Spirit | 0.00 | 0.30 | **0.15** | +0.15 |
| Mana | -1.00 | 0.22 | **-0.89** | +0.11 |
| Attribute | 1.00 | 0.12 | **1.06** | +0.06 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Gem+Spirit` | Synergie (+) | 17 (23%) | 2 (4%) | +0.52 | **+0.13** |
| `Attribute+Gem` | Synergie (+) | 16 (22%) | 2 (4%) | +0.47 | **+0.11** |
| `Attack+Physical` | Anti-synergie (-) | 13 (18%) | 9 (18%) | -0.32 | **-0.08** |
| `Speed+Spirit` | Anti-synergie (-) | 15 (21%) | 13 (26%) | -0.28 | **-0.08** |

## armour.chest

Échantillon retenu : **80H [40C+40P] / 50L** (hits: 20000H / 10000L) — `minSupport=5`, 29 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Armour (Local) (`stat_3484657501`) | Defences | 30 (38%) | 11 (22%) | 252.0 / 94.0 | +1.47 | 0.00 → **0.42** (+0.42) |
| #% increased Armour (Local) (`stat_1062208444`) | Defences | 26 (33%) | 7 (14%) | 89.5 / 62.0 | +1.16 | 0.00 → **0.34** (+0.34) |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 20 (25%) | 4 (8%) | 19.5 / 18.0 | +1.08 | 0.00 → **0.29** (+0.29) |
| # to Spirit (`stat_3981240776`) | Spirit | 33 (41%) | 11 (22%) | 50.0 / 44.0 | +0.77 | 3.00 → **3.50** (+0.50) |
| # to maximum Energy Shield (Local) (`stat_4052037485`) | Defences | 28 (35%) | 13 (26%) | 55.0 / 34.0 | +0.76 | 0.50 → **0.77** (+0.27) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to # Physical Thorns damage (`stat_2881298780`) | Physical, Damage | 3 (4%) | 11 (22%) | 34.5 / 71.0 | -1.35 | 0.00 → **-0.27** (-0.27) |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 3 (4%) | 9 (18%) | — | -1.16 | 0.00 → **-0.20** (-0.20) |
| # to Stun Threshold (`stat_915769802`) | Defences | 9 (11%) | 10 (20%) | 173.0 / 122.5 | -0.19 | 0.00 → **-0.24** (-0.24) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Physical | 0.00 | -1.15 | **-0.58** | -0.58 |
| Spirit | 0.00 | 0.65 | **0.33** | +0.33 |
| Defences | 2.00 | 0.57 | **2.29** | +0.29 |
| Resistance | 3.00 | 0.51 | **3.25** | +0.25 |
| Elemental | 0.00 | 0.48 | **0.24** | +0.24 |
| Life | 2.00 | 0.40 | **2.20** | +0.20 |
| Attribute | 2.00 | 0.03 | **2.01** | +0.01 |

## armour.helmet

Échantillon retenu : **80H [40C+40P] / 50L** (hits: 20000H / 10000L) — `minSupport=5`, 26 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Armour (Local) (`stat_3484657501`) | Defences | 18 (23%) | 3 (6%) | 181.5 / 58.0 | +2.17 | 0.00 → **0.42** (+0.42) |
| #% increased Energy Shield (`stat_4015621042`) | Defences | 37 (46%) | 5 (10%) | 83.0 / 40.0 | +2.16 | 0.50 → **0.73** (+0.23) |
| # to maximum Energy Shield (Local) (`stat_4052037485`) | Defences | 34 (43%) | 8 (16%) | 58.0 / 23.5 | +1.83 | 0.50 → **0.77** (+0.27) |
| #% of Armour also applies to Elemental Damage (`stat_3362812763`) | Defences, Elemental, Damage | 16 (20%) | 3 (6%) | 39.0 / 41.0 | +0.99 | 0.00 → **0.28** (+0.28) |
| #% increased Armour (Local) (`stat_1062208444`) | Defences | 18 (23%) | 5 (10%) | 78.0 / 70.0 | +0.83 | 0.00 → **0.34** (+0.34) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Accuracy Rating (`stat_803737631`) | Attack | 5 (6%) | 16 (32%) | 370.0 / 243.0 | -1.04 | 0.00 → **-0.21** (-0.21) |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 2 (3%) | 5 (10%) | — | -0.83 | 0.00 → **-0.20** (-0.20) |
| # Life Regeneration per second (`stat_3325883026`) | Life | 6 (8%) | 9 (18%) | 16.9 / 12.6 | -0.46 | -2.00 → **-2.10** (-0.10) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Defences | 2.00 | 0.91 | **2.46** | +0.46 |
| Attack | 0.00 | -0.88 | **-0.44** | -0.44 |
| Damage | 0.00 | 0.84 | **0.42** | +0.42 |
| Gem | 0.00 | 0.53 | **0.27** | +0.27 |
| Minion | -2.00 | 0.53 | **-1.73** | +0.27 |
| Rarity | 0.00 | 0.31 | **0.15** | +0.15 |
| Resistance | 3.00 | 0.16 | **3.08** | +0.08 |
| Attribute | 2.00 | -0.13 | **1.94** | -0.06 |
| Mana | -1.00 | -0.06 | **-1.03** | -0.03 |
| Critical | -1.00 | 0.06 | **-0.97** | +0.03 |
| Life | 2.00 | -0.00 | **2.00** | -0.00 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Life+Mana` | Anti-synergie (-) | 17 (21%) | 19 (38%) | -0.34 | **-0.10** |

## armour.boots

Échantillon retenu : **80H [40C+40P] / 50L** (hits: 20000H / 10000L) — `minSupport=5`, 30 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% of Armour also applies to Elemental Damage (`stat_3362812763`) | Defences, Elemental, Damage | 15 (19%) | 3 (6%) | 39.0 / 19.0 | +1.60 | 0.00 → **0.28** (+0.28) |
| Cannot be Frozen (`stat_876831634`) | — | 11 (14%) | 0 (0%) | — | +1.59 | 0.00 → **0.54** (+0.54) |
| Immune to Chill (`stat_3510243006`) | — | 8 (10%) | 0 (0%) | — | +1.32 | 0.00 → **0.45** (+0.45) |
| # to maximum Energy Shield (Local) (`stat_4052037485`) | Defences | 16 (20%) | 5 (10%) | 43.5 / 29.0 | +0.99 | 0.50 → **0.77** (+0.27) |
| #% increased Movement Speed (`stat_2250533757`) | Speed | 71 (89%) | 24 (48%) | 30.0 / 25.0 | +0.86 | 0.00 → **0.27** (+0.27) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # Life Regeneration per second (`stat_3325883026`) | Life | 4 (5%) | 9 (18%) | 10.5 / 14.4 | -1.00 | -2.00 → **-2.10** (-0.10) |
| #% reduced Freeze Duration on you (`stat_2160282525`) | — | 2 (3%) | 5 (10%) | — | -0.83 | 0.00 → **-0.28** (-0.28) |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 2 (3%) | 3 (6%) | — | -0.46 | 0.00 → **-0.20** (-0.20) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Damage | 0.00 | 1.36 | **0.68** | +0.68 |
| Speed | 3.00 | 0.73 | **3.36** | +0.36 |
| Rarity | 0.00 | 0.72 | **0.36** | +0.36 |
| Mana | -1.00 | -0.71 | **-1.35** | -0.35 |
| Elemental | 0.00 | 0.50 | **0.25** | +0.25 |
| Resistance | 2.00 | 0.42 | **2.21** | +0.21 |
| Defences | 2.00 | 0.37 | **2.19** | +0.18 |
| Attribute | 1.00 | -0.19 | **0.91** | -0.10 |
| Life | 2.00 | 0.03 | **2.01** | +0.01 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Mana+Speed` | Anti-synergie (-) | 6 (8%) | 10 (20%) | -0.33 | **-0.08** |
| `Life+Mana` | Anti-synergie (-) | 2 (3%) | 8 (16%) | -0.34 | **-0.06** |

## armour.gloves

Échantillon retenu : **80H [40C+40P] / 50L** (hits: 20000H / 10000L) — `minSupport=5`, 35 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Melee Skills (`stat_9187492`) | Gem, Attack | 17 (21%) | 0 (0%) | — | +1.99 | 3.00 → **3.30** (+0.30) |
| # to Armour (Local) (`stat_3484657501`) | Defences | 14 (18%) | 3 (6%) | 157.0 / 66.0 | +1.67 | 0.00 → **0.42** (+0.42) |
| #% increased Armour (Local) (`stat_1062208444`) | Defences | 24 (30%) | 2 (4%) | — | +1.63 | 0.00 → **0.34** (+0.34) |
| # to maximum Energy Shield (Local) (`stat_4052037485`) | Defences | 10 (13%) | 1 (2%) | — | +1.10 | 0.50 → **0.77** (+0.27) |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 11 (14%) | 4 (8%) | 19.0 / 13.0 | +0.80 | 0.00 → **0.29** (+0.29) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Accuracy Rating (`stat_803737631`) | Attack | 7 (9%) | 11 (22%) | 307.0 / 233.0 | -0.55 | 0.00 → **-0.21** (-0.21) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 1.70 | **0.85** | +0.85 |
| Defences | 1.00 | 0.62 | **1.31** | +0.31 |
| Speed | 2.00 | 0.53 | **2.27** | +0.27 |
| Rarity | 0.00 | 0.52 | **0.26** | +0.26 |
| Mana | -1.00 | -0.43 | **-1.22** | -0.22 |
| Attack | 3.00 | 0.40 | **3.20** | +0.20 |
| Damage | 3.00 | 0.35 | **3.18** | +0.18 |
| Elemental | 2.00 | 0.31 | **2.15** | +0.15 |
| Resistance | 1.00 | 0.28 | **1.14** | +0.14 |
| Life | 1.00 | 0.14 | **1.07** | +0.07 |
| Critical | 2.00 | -0.10 | **1.95** | -0.05 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Physical+Rarity` | Synergie (+) | 13 (16%) | 2 (4%) | +0.39 | **+0.09** |
| `Damage+Rarity` | Synergie (+) | 17 (21%) | 3 (6%) | +0.33 | **+0.08** |
| `Attribute+Life` | Synergie (+) | 21 (26%) | 15 (30%) | +0.23 | **+0.07** |
| `Attribute+Mana` | Anti-synergie (-) | 4 (5%) | 12 (24%) | -0.39 | **-0.09** |
| `Mana+Physical` | Anti-synergie (-) | 7 (9%) | 10 (20%) | -0.28 | **-0.07** |

## armour.shield

Échantillon retenu : **80H [40C+40P] / 50L** (hits: 19878H / 9904L) — `minSupport=5`, 33 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Spell Skills (`stat_124131830`) | Gem, Caster | 18 (23%) | 0 (0%) | — | +2.05 | 0.00 → **0.60** (+0.60) |
| Gain #% of Elemental Damage as Extra Cold Damage (`stat_1158842087`) | Elemental, Damage | 13 (16%) | 0 (0%) | — | +1.74 | 0.00 → **0.64** (+0.64) |
| #% more Spell Damage (`stat_2886964002`) | Caster, Damage | 14 (18%) | 3 (6%) | 19.0 / 13.0 | +1.22 | 0.00 → **0.30** (+0.30) |
| #% increased Cast Speed (`stat_2891184298`) | Speed, Caster | 27 (34%) | 6 (12%) | 26.0 / 22.5 | +1.13 | 0.00 → **0.22** (+0.22) |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 19 (24%) | 4 (8%) | 19.0 / 20.0 | +0.95 | 0.00 → **0.29** (+0.29) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Stun Threshold (`stat_915769802`) | Defences | 12 (15%) | 20 (40%) | 112.5 / 123.5 | -0.97 | 0.00 → **-0.24** (-0.24) |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 5 (6%) | 10 (20%) | — | -0.96 | 0.00 → **-0.20** (-0.20) |
| # to # Physical Thorns damage (`stat_2881298780`) | Physical, Damage | 2 (3%) | 4 (8%) | — | -0.66 | 0.00 → **-0.27** (-0.27) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 1.74 | **0.87** | +0.87 |
| Caster | 0.00 | 1.17 | **0.58** | +0.58 |
| Critical | -1.00 | 0.97 | **-0.51** | +0.49 |
| Speed | 0.00 | 0.96 | **0.48** | +0.48 |
| Recovery | 0.00 | 0.94 | **0.47** | +0.47 |
| Damage | 0.00 | 0.73 | **0.36** | +0.36 |
| Mana | 1.00 | 0.61 | **1.30** | +0.30 |
| Life | 2.00 | -0.40 | **1.80** | -0.20 |
| Defences | 3.00 | 0.21 | **3.10** | +0.10 |
| Attribute | 2.00 | -0.09 | **1.96** | -0.04 |
| Resistance | 3.00 | 0.03 | **3.02** | +0.02 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Gem+Speed` | Synergie (+) | 13 (16%) | 0 (0%) | +0.54 | **+0.11** |
| `Caster+Gem` | Synergie (+) | 17 (21%) | 0 (0%) | +0.38 | **+0.09** |
| `Gem+Mana` | Synergie (+) | 14 (18%) | 0 (0%) | +0.33 | **+0.07** |
| `Attribute+Damage` | Anti-synergie (-) | 8 (10%) | 5 (10%) | -0.32 | **-0.07** |

## armour.focus

Échantillon retenu : **68H [28C+40P] / 50L** (hits: 12463H / 4087L) — `minSupport=5`, 18 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Spell Skills (`stat_124131830`) | Gem, Caster | 27 (40%) | 0 (0%) | — | +2.63 | 0.00 → **0.60** (+0.60) |
| Gain #% of Elemental Damage as Extra Cold Damage (`stat_1158842087`) | Elemental, Damage | 15 (22%) | 0 (0%) | — | +2.03 | 0.00 → **0.64** (+0.64) |
| #% more Spell Damage (`stat_3217704906`) | Caster, Damage | 15 (22%) | 5 (10%) | 19.0 / 16.0 | +0.87 | 0.00 → **0.30** (+0.30) |
| #% increased Cast Speed (`stat_2891184298`) | Speed, Caster | 37 (54%) | 16 (32%) | 26.0 / 23.0 | +0.68 | 0.00 → **0.22** (+0.22) |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 8 (12%) | 4 (8%) | 21.5 / 17.5 | +0.50 | 0.00 → **0.29** (+0.29) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 5 (7%) | 8 (16%) | — | -0.64 | 0.00 → **-0.20** (-0.20) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 2.24 | **1.12** | +1.12 |
| Caster | 3.00 | 0.95 | **3.47** | +0.47 |
| Recovery | 0.00 | 0.92 | **0.46** | +0.46 |
| Damage | 0.00 | 0.86 | **0.43** | +0.43 |
| Speed | 0.00 | 0.58 | **0.29** | +0.29 |
| Critical | 3.00 | 0.19 | **3.10** | +0.10 |
| Mana | -1.00 | 0.18 | **-0.91** | +0.09 |
| Elemental | 2.00 | 0.17 | **2.09** | +0.09 |
| Defences | 1.00 | 0.06 | **1.03** | +0.03 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Caster+Damage` | Synergie (+) | 26 (38%) | 2 (4%) | +0.83 | **+0.23** |
| `Damage+Speed` | Synergie (+) | 23 (34%) | 2 (4%) | +0.63 | **+0.17** |
| `Attribute+Gem` | Synergie (+) | 12 (18%) | 0 (0%) | +0.32 | **+0.06** |
| `Attribute+Elemental` | Anti-synergie (-) | 12 (18%) | 10 (20%) | -0.25 | **-0.07** |

## armour.quiver

Échantillon retenu : **80H [40C+40P] / 50L** (hits: 18423H / 6110L) — `minSupport=5`, 19 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Projectile Skills (`stat_1202301673`) | Gem, Attack | 42 (53%) | 5 (10%) | 1.0 / 1.0 | +1.61 | 3.00 → **3.36** (+0.36) |
| Projectile Attacks have a #% chance to fire two additional Projectiles while moving (`stat_3932115504`) | Attack, Elemental | 5 (6%) | 0 (0%) | — | +0.97 | 0.00 → **0.33** (+0.33) |
| #% increased Attack Speed (`stat_681332047`) | Speed, Attack | 50 (63%) | 14 (28%) | 13.5 / 12.0 | +0.97 | 0.00 → **0.30** (+0.30) |
| Adds # to # Lightning damage to Attacks (`stat_1754445556`) | Attack, Elemental, Damage | 34 (43%) | 12 (24%) | 23.0 / 20.5 | +0.70 | 0.00 → **0.26** (+0.26) |
| Adds # to # Cold damage to Attacks (`stat_4067062424`) | Attack, Elemental, Damage | 23 (29%) | 11 (22%) | 19.0 / 13.0 | +0.62 | 0.00 → **0.27** (+0.27) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Accuracy Rating (`stat_803737631`) | Attack | 11 (14%) | 18 (36%) | 293.0 / 213.0 | -0.64 | 0.00 → **-0.21** (-0.21) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 1.37 | **0.69** | +0.69 |
| Speed | 2.00 | 0.82 | **2.41** | +0.41 |
| Elemental | 2.00 | 0.46 | **2.23** | +0.23 |
| Attack | 2.00 | 0.44 | **2.22** | +0.22 |
| Damage | 3.00 | 0.37 | **3.19** | +0.19 |
| Life | 2.00 | -0.34 | **1.83** | -0.17 |
| Mana | -1.00 | -0.14 | **-1.07** | -0.07 |
| Critical | 3.00 | 0.13 | **3.07** | +0.07 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Elemental+Mana` | Anti-synergie (-) | 8 (10%) | 10 (20%) | -0.34 | **-0.08** |

## accessory.amulet

Échantillon retenu : **80H [40C+40P] / 50L** (hits: 20000H / 10000L) — `minSupport=5`, 34 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Spirit (`stat_3981240776`) | Spirit | 37 (46%) | 8 (16%) | 44.0 / 14.0 | +2.15 | 3.00 → **3.50** (+0.50) |
| # to Level of all Projectile Skills (`stat_1202301673`) | Gem, Attack | 20 (25%) | 3 (6%) | 3.0 / 2.0 | +1.59 | 3.00 → **3.36** (+0.36) |
| # to Level of all Melee Skills (`stat_9187492`) | Gem, Attack | 9 (11%) | 0 (0%) | — | +1.42 | 3.00 → **3.30** (+0.30) |
| # to Level of all Spell Skills (`stat_124131830`) | Gem, Caster | 12 (15%) | 1 (2%) | — | +1.26 | 0.00 → **0.60** (+0.60) |
| #% increased Global Armour, Evasion and Energy Shield (`stat_1177404658`) | Defences | 7 (9%) | 0 (0%) | — | +1.22 | 0.00 → **0.41** (+0.41) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # Life Regeneration per second (`stat_3325883026`) | Life | 12 (15%) | 10 (20%) | 4.8 / 15.3 | -0.27 | -2.00 → **-2.10** (-0.10) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Spirit | 0.00 | 1.82 | **0.91** | +0.91 |
| Gem | 3.00 | 1.05 | **3.52** | +0.52 |
| Attack | 0.00 | 0.83 | **0.42** | +0.42 |
| Minion | 0.00 | 0.69 | **0.34** | +0.34 |
| Defences | 2.00 | 0.39 | **2.19** | +0.19 |
| Resistance | 2.00 | 0.15 | **2.08** | +0.08 |
| Mana | -1.00 | 0.13 | **-0.94** | +0.06 |
| Critical | 2.00 | -0.12 | **1.94** | -0.06 |
| Damage | 3.00 | 0.11 | **3.05** | +0.05 |
| Attribute | 1.00 | -0.05 | **0.98** | -0.02 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Attack+Damage` | Synergie (+) | 15 (19%) | 2 (4%) | +0.38 | **+0.09** |
| `Resistance+Speed` | Synergie (+) | 10 (13%) | 4 (8%) | +0.31 | **+0.07** |
| `Critical+Spirit` | Anti-synergie (-) | 6 (8%) | 4 (8%) | -0.70 | **-0.13** |
| `Elemental+Rarity` | Anti-synergie (-) | 17 (21%) | 11 (22%) | -0.21 | **-0.06** |

## accessory.ring

Échantillon retenu : **67H [27C+40P] / 50L** (hits: 20000H / 10000L) — `minSupport=5`, 30 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Adds # to # Cold damage to Attacks (`stat_4067062424`) | Attack, Elemental, Damage | 16 (24%) | 6 (12%) | 17.5 / 10.3 | +1.14 | 0.00 → **0.27** (+0.27) |
| Adds # to # Lightning damage to Attacks (`stat_1754445556`) | Attack, Elemental, Damage | 15 (22%) | 4 (8%) | 23.0 / 18.8 | +1.09 | 0.00 → **0.26** (+0.26) |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 15 (22%) | 9 (18%) | 17.0 / 8.0 | +0.92 | 0.00 → **0.29** (+0.29) |
| #% increased Rarity of Items found (`stat_3917489142`) | Rarity | 35 (52%) | 13 (26%) | 15.0 / 15.0 | +0.74 | 2.00 → **2.21** (+0.20) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # Life Regeneration per second (`stat_3325883026`) | Life | 2 (3%) | 10 (20%) | — | -1.37 | -2.00 → **-2.10** (-0.10) |
| #% increased Light Radius (`stat_1263695895`) | — | 0 (0%) | 5 (10%) | — | -1.32 | 0.00 → **-0.22** (-0.22) |
| # to Accuracy Rating (`stat_803737631`) | Attack | 2 (3%) | 8 (16%) | — | -1.16 | 0.00 → **-0.21** (-0.21) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Defences | 0.00 | -0.85 | **-0.43** | -0.43 |
| Rarity | 0.00 | 0.63 | **0.31** | +0.31 |
| Physical | 0.00 | 0.58 | **0.29** | +0.29 |
| Attack | 0.00 | 0.57 | **0.29** | +0.29 |
| Resistance | 3.00 | 0.48 | **3.24** | +0.24 |
| Elemental | 0.00 | 0.45 | **0.23** | +0.23 |
| Damage | 2.00 | 0.45 | **2.22** | +0.22 |
| Speed | 1.00 | -0.44 | **0.78** | -0.22 |
| Caster | 0.00 | -0.44 | **-0.22** | -0.22 |
| Life | 3.00 | 0.25 | **3.13** | +0.13 |
| Mana | -1.00 | 0.14 | **-0.93** | +0.07 |
| Attribute | 2.00 | -0.10 | **1.95** | -0.05 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Life+Speed` | Synergie (+) | 8 (12%) | 2 (4%) | +0.96 | **+0.17** |
| `Caster+Life` | Synergie (+) | 8 (12%) | 2 (4%) | +0.96 | **+0.17** |
| `Mana+Physical` | Anti-synergie (-) | 7 (10%) | 16 (32%) | -0.65 | **-0.17** |
| `Caster+Damage` | Anti-synergie (-) | 5 (7%) | 12 (24%) | -0.66 | **-0.15** |

## accessory.belt

Échantillon retenu : **80H [40C+40P] / 50L** (hits: 20000H / 10000L) — `minSupport=5`, 32 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Explicit Resistance Modifier magnitudes (`stat_1972391381`) | Resistance | 9 (11%) | 0 (0%) | — | +1.42 | 0.00 → **0.48** (+0.48) |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 19 (24%) | 4 (8%) | 21.0 / 15.0 | +1.27 | 0.00 → **0.29** (+0.29) |
| Minions' Strikes have Melee Splash (`stat_3249412463`) | Minion, Attack | 7 (9%) | 0 (0%) | — | +1.22 | 0.00 → **0.41** (+0.41) |
| #% increased bonuses gained from left Equipped Ring (`stat_513747733`) | — | 5 (6%) | 0 (0%) | — | +0.97 | 0.00 → **0.33** (+0.33) |
| #% increased Spell Damage during any Flask Effect (`stat_1014398896`) | Flask, Caster, Damage | 5 (6%) | 0 (0%) | — | +0.97 | 0.00 → **0.33** (+0.33) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Stun Threshold (`stat_915769802`) | Defences | 1 (1%) | 15 (30%) | — | -2.07 | 0.00 → **-0.24** (-0.24) |
| # to # Physical Thorns damage (`stat_2881298780`) | Physical, Damage | 12 (15%) | 16 (32%) | 99.8 / 78.5 | -0.52 | 0.00 → **-0.27** (-0.27) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Attack | 0.00 | 1.03 | **0.52** | +0.52 |
| Caster | 0.00 | 0.83 | **0.41** | +0.41 |
| Resistance | 3.00 | 0.56 | **3.28** | +0.28 |
| Elemental | 0.00 | 0.46 | **0.23** | +0.23 |
| Life | 2.00 | 0.44 | **2.22** | +0.22 |
| Physical | 0.00 | -0.44 | **-0.22** | -0.22 |
| Minion | -2.00 | 0.42 | **-1.79** | +0.21 |
| Attribute | 2.00 | 0.23 | **2.11** | +0.11 |
| Defences | 2.00 | 0.05 | **2.03** | +0.03 |
| Mana | -1.00 | 0.03 | **-0.99** | +0.01 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Attribute+Life` | Synergie (+) | 22 (28%) | 4 (8%) | +0.44 | **+0.12** |
| `Attribute+Physical` | Synergie (+) | 8 (10%) | 5 (10%) | +0.31 | **+0.06** |
| `Mana+Recovery` | Anti-synergie (-) | 13 (16%) | 10 (20%) | -0.37 | **-0.10** |
| `Defences+Physical` | Anti-synergie (-) | 6 (8%) | 12 (24%) | -0.27 | **-0.07** |

## jewel

Échantillon retenu : **80H [40C+40P] / 50L** (hits: 20000H / 10000L) — `minSupport=5`, 31 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Gain # Rage on Melee Hit (`stat_2709367754`) | Attack | 6 (8%) | 0 (0%) | — | +1.10 | 0.00 → **0.38** (+0.38) |
| #% faster Curse Activation (`stat_1104825894`) | — | 6 (8%) | 0 (0%) | — | +1.10 | 0.00 → **0.38** (+0.38) |
| Upgrades Radius to Medium (`stat_3891355829|1`) | — | 5 (6%) | 0 (0%) | — | +0.97 | 0.00 → **0.33** (+0.33) |
| #% increased Elemental Damage (`stat_3141070085`) | Elemental, Damage | 12 (15%) | 2 (4%) | — | +0.96 | 0.00 → **0.37** (+0.37) |
| #% increased Attack Damage (`stat_2843214518`) | Attack, Damage | 8 (10%) | 1 (2%) | — | +0.92 | 0.00 → **0.31** (+0.31) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Sand Disks have #% increased Area of Effect (`stat_1876670776`) | — | 0 (0%) | 5 (10%) | — | -1.32 | 0.00 → **-0.45** (-0.45) |
| #% increased Magnitude of Damaging Ailments you inflict with Critical Hits (`stat_440490623`) | Critical | 1 (1%) | 5 (10%) | — | -1.05 | 0.00 → **-0.36** (-0.36) |
| #% increased Damage with Daggers (`stat_3586984690`) | Damage | 1 (1%) | 4 (8%) | — | -0.88 | 0.00 → **-0.30** (-0.30) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Flask | 0.00 | -0.90 | **-0.45** | -0.45 |
| Recovery | 0.00 | -0.90 | **-0.45** | -0.45 |
| Life | 2.00 | -0.58 | **1.71** | -0.29 |
| Minion | -1.00 | 0.54 | **-0.73** | +0.27 |
| Attack | 1.00 | 0.51 | **1.26** | +0.26 |
| Caster | 1.50 | 0.44 | **1.72** | +0.22 |
| Mana | -1.00 | 0.36 | **-0.82** | +0.18 |
| Speed | 1.00 | 0.35 | **1.18** | +0.18 |
| Elemental | 1.50 | 0.28 | **1.64** | +0.14 |
| Damage | 3.00 | 0.27 | **3.13** | +0.14 |
| Defences | 1.50 | 0.24 | **1.62** | +0.12 |
| Critical | 3.00 | 0.19 | **3.10** | +0.10 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Critical+Speed` | Synergie (+) | 9 (11%) | 0 (0%) | +1.06 | **+0.18** |
| `Critical+Elemental` | Synergie (+) | 11 (14%) | 2 (4%) | +0.39 | **+0.08** |
| `Defences+Life` | Anti-synergie (-) | 3 (4%) | 7 (14%) | -0.59 | **-0.11** |
| `Attack+Life` | Anti-synergie (-) | 4 (5%) | 6 (12%) | -0.52 | **-0.10** |

## flask.life

Échantillon retenu : **50H / 50L** (hits: 518H / 6334L) — `minSupport=5`, 11 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% of Recovery applied Instantly (`stat_2503377690`) | Flask, Recovery | 15 (30%) | 6 (12%) | 28.0 / 22.5 | +1.07 | 2.50 → **2.70** (+0.20) |
| #% increased maximum Charges (`stat_1366840608`) | Flask, Charges | 14 (28%) | 11 (22%) | 57.0 / 39.0 | +0.60 | 1.00 → **1.18** (+0.18) |
| #% increased Amount Recovered (`stat_700317374`) | Flask, Recovery | 17 (34%) | 15 (30%) | 69.0 / 58.0 | +0.29 | 2.00 → **2.18** (+0.18) |
| Gains # Charges per Second (`stat_1873752457`) | Flask, Charges | 9 (18%) | 8 (16%) | 0.3 / 0.2 | +0.11 | 2.50 → **2.48** (-0.02) |

_Aucune stat dévalorisée (score < 0)._

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Speed | 2.00 | -0.53 | **1.73** | -0.27 |
| Minion | 0.00 | 0.38 | **0.19** | +0.19 |
| Recovery | 3.00 | 0.28 | **3.14** | +0.14 |
| Flask | 3.00 | 0.21 | **3.11** | +0.11 |
| Life | 2.00 | 0.20 | **2.10** | +0.10 |
| Charges | 3.00 | 0.11 | **3.06** | +0.06 |

## flask.mana

Échantillon retenu : **50H / 50L** (hits: 270H / 5619L) — `minSupport=5`, 11 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Amount Recovered (`stat_700317374`) | Flask, Recovery | 27 (54%) | 16 (32%) | 68.0 / 58.0 | +0.71 | 2.00 → **2.18** (+0.18) |
| #% increased maximum Charges (`stat_1366840608`) | Flask, Charges | 15 (30%) | 10 (20%) | 48.0 / 56.0 | +0.41 | 1.00 → **1.18** (+0.18) |
| #% increased Charges gained (`stat_3196823591`) | Flask, Charges | 9 (18%) | 6 (12%) | 47.0 / 49.5 | +0.36 | 2.00 → **2.05** (+0.05) |
| #% increased Charges per use (`stat_388617051`) | Flask, Charges | 10 (20%) | 7 (14%) | — | +0.33 | 2.00 → **1.99** (-0.01) |
| #% increased Recovery rate (`stat_173226756`) | Flask, Recovery, Speed | 5 (10%) | 4 (8%) | 70.0 / 61.5 | +0.29 | 1.50 → **1.42** (-0.08) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Mana Recovered (`stat_1811130680`) | Recovery, Mana | 5 (10%) | 10 (20%) | 75.0 / 88.0 | -0.61 | 0.00 → **-0.21** (-0.21) |
| Removes #% of Mana Recovered from Life when used (`stat_959641748`) | Recovery, Life, Mana | 5 (10%) | 10 (20%) | 15.0 / 15.0 | -0.61 | 0.00 → **-0.21** (-0.21) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Mana | 2.00 | -0.52 | **1.74** | -0.26 |
| Life | 0.00 | -0.52 | **-0.26** | -0.26 |
| Flask | 3.00 | 0.29 | **3.15** | +0.14 |
| Speed | 2.00 | 0.25 | **2.13** | +0.13 |
| Charges | 3.00 | 0.20 | **3.10** | +0.10 |
| Recovery | 3.00 | 0.13 | **3.06** | +0.06 |

## flask.charm

Échantillon retenu : **50H / 50L** (hits: 1502H / 9601L) — `minSupport=5`, 11 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Recover # Life when Used (`stat_2365392475`) | Life | 12 (24%) | 4 (8%) | 252.5 / 53.0 | +2.43 | 0.00 → **0.83** (+0.83) |
| #% increased Rarity of Items found (`stat_3917489142`) | Rarity | 14 (28%) | 0 (0%) | — | +2.27 | 2.00 → **2.21** (+0.20) |
| Also grants # Guard (`stat_2676834156`) | — | 12 (24%) | 2 (4%) | — | +1.41 | 0.00 → **0.48** (+0.48) |
| #% increased maximum Charges (`stat_1366840608`) | Flask, Charges | 7 (14%) | 7 (14%) | 57.0 / 29.0 | +0.63 | 1.00 → **1.18** (+0.18) |
| #% increased Charges gained (`stat_3196823591`) | Flask, Charges | 11 (22%) | 10 (20%) | 49.0 / 45.0 | +0.17 | 2.00 → **2.05** (+0.05) |

_Aucune stat dévalorisée (score < 0)._

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Life | 2.00 | 2.06 | **3.03** | +1.03 |
| Rarity | 3.00 | 1.93 | **3.96** | +0.96 |
| Resistance | 2.00 | 0.55 | **2.27** | +0.27 |
| Elemental | 0.00 | 0.55 | **0.27** | +0.27 |
| Charm | 3.00 | 0.30 | **3.15** | +0.15 |
| Flask | 1.00 | 0.20 | **1.10** | +0.10 |
| Mana | 1.00 | -0.11 | **0.94** | -0.06 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Flask+Resistance` | Anti-synergie (-) | 4 (8%) | 5 (10%) | -0.42 | **-0.07** |
| `Elemental+Flask` | Anti-synergie (-) | 4 (8%) | 5 (10%) | -0.42 | **-0.07** |

## map.tablet

Échantillon retenu : **50H / 50L** (hits: 10000H / 5224L) — `minSupport=4`, 22 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Map has #% increased chance to contain Rogue Exiles (`stat_1352729973`) | — | 4 (8%) | 1 (2%) | — | +0.74 | 0.00 → **0.25** (+0.25) |
| Map has #% increased chance to contain Shrines (`stat_689816330`) | — | 6 (12%) | 3 (6%) | 88.5 / 81.0 | +0.61 | 0.00 → **0.21** (+0.21) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Expedition Explosive Area of Effect in Map (`stat_3039133122`) | Expedition | 1 (2%) | 13 (26%) | — | -1.79 | 0.00 → **-0.61** (-0.61) |
| Map contains #% increased number of Runic Monster Markers (`stat_1640965354`) | Expedition | 1 (2%) | 12 (24%) | — | -1.71 | 0.00 → **-0.58** (-0.58) |
| Monsters from Verisium Remnants drop #% increased Verisium (`stat_3520418269`) | — | 2 (4%) | 14 (28%) | — | -1.56 | 0.00 → **-0.53** (-0.53) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Expedition | 2.00 | -1.49 | **1.26** | -0.74 |
| Spirit | 0.00 | -0.46 | **-0.23** | -0.23 |
| Rarity | 3.00 | -0.46 | **2.77** | -0.23 |
| Drop | 3.00 | 0.00 | **3.00** | +0.00 |
| Quantity | 3.00 | 0.00 | **3.00** | +0.00 |

## sanctum.relic

Échantillon retenu : **50H / 50L** (hits: 374H / 4742L) — `minSupport=4`, 18 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% to Honour Resistance (`stat_2287831219`) | Sanctum, Resistance | 22 (44%) | 9 (18%) | 19.0 / 9.0 | +1.61 | 2.50 → **3.05** (+0.55) |
| #% increased Armour, Evasion and Energy Shield (`stat_1016362888`) | Defences | 5 (10%) | 0 (0%) | — | +1.32 | 0.00 → **0.45** (+0.45) |
| #% increased maximum Honour (`stat_3970123360`) | Sanctum, Life | 10 (20%) | 5 (10%) | 19.5 / 19.0 | +0.64 | 1.50 → **1.72** (+0.22) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Gain # Sacred Water at the start of the Trial (`stat_2393318075`) | Sanctum | 0 (0%) | 8 (16%) | — | -1.73 | 0.00 → **-0.59** (-0.59) |
| Fountains have #% chance to grant double Sacred Water (`stat_2363402715`) | Sanctum | 0 (0%) | 4 (8%) | — | -1.15 | 0.00 → **-0.39** (-0.39) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Resistance | 3.00 | 1.37 | **3.68** | +0.68 |
| Defences | 2.00 | 1.12 | **2.56** | +0.56 |
| Sanctum | 3.00 | 0.41 | **3.21** | +0.21 |
| Life | 2.00 | 0.15 | **2.08** | +0.07 |
| Speed | 2.00 | 0.11 | **2.06** | +0.06 |

## Waystones T15–T16 (`map.waystone`)

Échantillon : **50** high-tier (9682 hits) vs **50** low-tier (10000 hits).

| Propriété Waystone | Moy. High | Moy. Low | Présence High | Présence Low | Lift | Poids calibré |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Monster Effectiveness % | 25.2 | 16.3 | 74% | 62% | +0.33 | **0.15** |
| Corrupted | 68% | 56% | 68% | 56% | +0.17 | **0.08** |
| Revives Available | 0.8 | 0.6 | 100% | 98% | +0.14 | **0.07** |
| Rare Monsters / Monster Rarity % | 28.2 | 22.9 | 58% | 62% | +0.03 | **0.01** |
| Waystone Drop Chance % | 92.0 | 81.8 | 94% | 98% | +0.02 | **0.01** |
| Monster Level | 79.2 | 79.0 | 100% | 98% | +0.02 | **0.01** |
| Item Quantity % | 0.0 | 0.0 | 0% | 0% | +0.00 | **0.00** |
| Delirium % | 0.0 | 0.0 | 0% | 0% | +0.00 | **0.00** |
| Item Rarity % | 30.9 | 24.9 | 80% | 96% | -0.07 | **-0.03** |
| Pack Size % | 16.4 | 16.0 | 86% | 98% | -0.11 | **-0.05** |
