# Rapport de calibration méta PoE2 — Conquerors of Wraeclast

- **Généré le** : `2026-12-20T01:27:43.555Z`
- **Paramètres** : `alpha=0.4`, `minSupport=6` (adaptatif `max(5, round(8%))`), `epsilon=0.05`, max 1 item/vendeur
- **Snapshots fusionnés** : 2 (`2026-12-20T00:50:44.714Z`, `2026-12-20T01:27:43.555Z`)
- **Doublons éliminés** : 0 / 3608 items bruts (0.0%)
- **Répartition High stratifiée** : 608 Classique / 680 Premium
- **Fenêtres prix** : Haut de gamme `3–10 div (Classique) + 10–50 div (Premium)` [mode `stratified` ; slots à plafond bas `3–50 div`] vs Bas de gamme `1–5 ex` (`securable`, `mirrored: false`, `1day/3days`, `indexed: desc`)
- **Échantillon effectif post-déduplication** : 1768 items haut de gamme, 1840 items bas de gamme (22 slots)

## Vue d’ensemble par slot

| Slot | Échantillon retenu (post-dédup) | minSup | Hits High | Hits Low | Stats | En hausse (↑) | En baisse (↓) |
| --- | --- | ---: | ---: | ---: | ---: | --- | --- |
| `weapon.bow` | 76H [36C+40P] / 80L | 6 | 12050 | 3099 | 28 | Companions have #% increased Attack Speed (+2.44) | #% increased Light Radius (-0.68) |
| `weapon.crossbow` | 72H [32C+40P] / 80L | 6 | 10846 | 3074 | 32 | # to Level of all Attack Skills (+2.79) | #% increased Light Radius (-0.73) |
| `weapon.wand` | 73H [33C+40P] / 80L | 6 | 14926 | 3681 | 30 | Trigger Elemental Discharge when you Consume Ignite (+1.76) | #% increased Attribute Requirements (-1.06) |
| `weapon.staff` | 74H [34C+40P] / 80L | 6 | 17069 | 4171 | 28 | Gain #% of Elemental Damage as Extra Cold Damage (+1.92) | #% increased Light Radius (-0.89) |
| `weapon.warstaff` | 79H [39C+40P] / 80L | 6 | 4414 | 2757 | 28 | # to Level of all Attack Skills (+1.79) | #% increased Light Radius (-0.77) |
| `weapon.sceptre` | 70H [30C+40P] / 80L | 6 | 15090 | 3009 | 21 | # to Level of all Minion Skills (+1.55) | #% increased Attribute Requirements (-0.71) |
| `armour.chest` | 76H [36C+40P] / 80L | 6 | 20000 | 10000 | 30 | #% to Chaos Resistance (+0.80) | #% reduced Ignite Duration on you (-1.31) |
| `armour.helmet` | 78H [38C+40P] / 80L | 6 | 20000 | 10000 | 27 | # to maximum Energy Shield (Local) (+2.63) | #% increased Attribute Requirements (-1.22) |
| `armour.boots` | 75H [35C+40P] / 80L | 6 | 20000 | 10000 | 30 | #% increased Armour (Local) (+2.15) | #% reduced Shock duration on you (-0.92) |
| `armour.gloves` | 77H [37C+40P] / 80L | 6 | 20000 | 10000 | 36 | # to Level of all Melee Skills (+2.21) | #% increased Attribute Requirements (-0.88) |
| `armour.shield` | 79H [39C+40P] / 80L | 6 | 12307 | 6571 | 35 | # to Level of all Spell Skills (+2.31) | #% increased Attribute Requirements (-0.80) |
| `armour.focus` | 78H [38C+40P] / 80L | 6 | 5879 | 2707 | 18 | # to Level of all Spell Skills (+3.00) | #% increased Attribute Requirements (-0.87) |
| `armour.quiver` | 72H [32C+40P] / 80L | 6 | 16482 | 3093 | 20 | # to Level of all Projectile Skills (+1.67) | — |
| `accessory.amulet` | 78H [38C+40P] / 80L | 6 | 20000 | 10000 | 34 | # to Level of all Melee Skills (+1.95) | #% of Damage taken Recouped as Mana (-1.22) |
| `accessory.ring` | 79H [39C+40P] / 80L | 6 | 20000 | 10000 | 30 | Adds # to # Lightning damage to Attacks (+1.00) | #% increased Light Radius (-1.01) |
| `accessory.belt` | 75H [35C+40P] / 80L | 6 | 19221 | 6274 | 25 | #% to Chaos Resistance (+0.67) | # Life Regeneration per second (-0.70) |
| `jewel` | 77H [37C+40P] / 80L | 6 | 20000 | 10000 | 23 | Recover #% of maximum Mana on Kill (Jewel) (+1.44) | Fragment Skills deal #% increased Damage (-0.97) |
| `flask.life` | 80H / 80L | 6 | 562 | 6064 | 13 | #% of Recovery applied Instantly (+1.61) | Grants #% of Life Recovery to Minions (-0.99) |
| `flask.mana` | 80H / 80L | 6 | 395 | 5195 | 12 | Instant Recovery (+1.09) | — |
| `flask.charm` | 80H / 80L | 6 | 1358 | 6917 | 14 | #% increased Rarity of Items found (+1.70) | — |
| `map.tablet` | 80H / 80L | 4 | 10000 | 559 | 23 | #% increased Quantity of Waystones found in Map (+0.89) | #% increased Expedition Explosive Area of Effect in Map (-2.54) |
| `sanctum.relic` | 80H / 80L | 4 | 1256 | 4264 | 21 | #% to Honour Resistance (+3.24) | Monsters have #% chance to drop double Sacred Water (-1.32) |

## weapon.bow

Échantillon retenu : **76H [36C+40P] / 80L** (hits: 12050H / 3099L) — `minSupport=6`, 28 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Companions have #% increased Attack Speed (`stat_666077204`) | Speed, Attack | 22 (29%) | 0 (0%) | — | +2.44 | 0.00 → **0.83** (+0.83) |
| # to Level of all Attack Skills (`stat_3035140377`) | Gem, Attack | 21 (28%) | 0 (0%) | — | +2.39 | 0.00 → **0.82** (+0.82) |
| #% increased Physical Damage (`stat_1509134228`) | Physical, Damage | 68 (89%) | 30 (38%) | 148.0 / 70.0 | +1.72 | 0.00 → **0.50** (+0.50) |
| Adds # to # Physical Damage (`stat_1940865751`) | Physical, Damage | 53 (70%) | 22 (28%) | 27.5 / 18.8 | +1.42 | 0.00 → **0.38** (+0.38) |
| #% increased Attack Speed (Local) (`stat_210067635`) | Speed, Attack | 42 (55%) | 14 (18%) | 16.0 / 13.5 | +1.42 | 0.00 → **0.39** (+0.39) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Light Radius (`stat_1263695895`) | — | 4 (5%) | 10 (13%) | 15.0 / 15.0 | -0.68 | 0.00 → **-0.23** (-0.23) |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 11 (14%) | 22 (28%) | — | -0.65 | 0.00 → **-0.23** (-0.23) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Speed | 2.00 | 1.45 | **2.73** | +0.72 |
| Gem | 0.00 | 1.14 | **0.57** | +0.57 |
| Physical | 2.00 | 1.02 | **2.51** | +0.51 |
| Damage | 3.00 | 0.49 | **3.24** | +0.24 |
| Attack | 2.00 | 0.47 | **2.24** | +0.24 |
| Mana | -1.00 | -0.44 | **-1.22** | -0.22 |
| Elemental | 2.00 | -0.10 | **1.95** | -0.05 |
| Critical | 3.00 | 0.09 | **3.04** | +0.04 |
| Life | 1.00 | -0.02 | **0.99** | -0.01 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Critical+Mana` | Anti-synergie (-) | 1 (1%) | 10 (13%) | -0.86 | **-0.17** |
| `Gem+Mana` | Anti-synergie (-) | 5 (7%) | 6 (8%) | -0.37 | **-0.07** |

## weapon.crossbow

Échantillon retenu : **72H [32C+40P] / 80L** (hits: 10846H / 3074L) — `minSupport=6`, 32 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Attack Skills (`stat_3035140377`) | Gem, Attack | 29 (40%) | 0 (0%) | — | +2.79 | 0.00 → **0.82** (+0.82) |
| #% increased Physical Damage (`stat_1509134228`) | Physical, Damage | 42 (58%) | 29 (36%) | 146.0 / 56.0 | +1.44 | 0.00 → **0.50** (+0.50) |
| Adds # to # Fire Damage (`stat_709508406`) | Elemental, Damage | 37 (51%) | 28 (35%) | 136.5 / 52.8 | +1.33 | 0.00 → **0.33** (+0.33) |
| #% increased Attack Speed (Local) (`stat_210067635`) | Speed, Attack | 16 (22%) | 9 (11%) | 15.5 / 14.0 | +0.75 | 0.00 → **0.39** (+0.39) |
| Adds # to # Physical Damage (`stat_1940865751`) | Physical, Damage | 40 (56%) | 29 (36%) | 34.5 / 29.5 | +0.63 | 0.00 → **0.38** (+0.38) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Light Radius (`stat_1263695895`) | — | 5 (7%) | 13 (16%) | 15.0 / 15.0 | -0.73 | 0.00 → **-0.23** (-0.23) |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 11 (15%) | 17 (21%) | — | -0.33 | 0.00 → **-0.23** (-0.23) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 0.98 | **0.49** | +0.49 |
| Physical | 2.00 | 0.68 | **2.34** | +0.34 |
| Damage | 3.00 | 0.60 | **3.30** | +0.30 |
| Elemental | 2.00 | 0.49 | **2.25** | +0.25 |
| Speed | 2.00 | 0.34 | **2.17** | +0.17 |
| Attribute | 0.00 | -0.33 | **-0.17** | -0.17 |
| Mana | -1.00 | 0.28 | **-0.86** | +0.14 |
| Life | 1.00 | -0.25 | **0.88** | -0.12 |
| Attack | 2.00 | 0.24 | **2.12** | +0.12 |
| Critical | 3.00 | -0.13 | **2.93** | -0.07 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Life+Recovery` | Synergie (+) | 6 (8%) | 5 (6%) | +0.56 | **+0.11** |
| `Critical+Recovery` | Synergie (+) | 6 (8%) | 5 (6%) | +0.54 | **+0.10** |
| `Attribute+Life` | Synergie (+) | 6 (8%) | 10 (13%) | +0.40 | **+0.09** |
| `Attribute+Recovery` | Anti-synergie (-) | 3 (4%) | 12 (15%) | -0.62 | **-0.14** |
| `Attribute+Speed` | Anti-synergie (-) | 3 (4%) | 7 (9%) | -0.45 | **-0.08** |

## weapon.wand

Échantillon retenu : **73H [33C+40P] / 80L** (hits: 14926H / 3681L) — `minSupport=6`, 30 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Trigger Elemental Discharge when you Consume Ignite (`stat_2083919829`) | Elemental | 11 (15%) | 0 (0%) | — | +1.76 | 0.00 → **0.60** (+0.60) |
| Gain #% of Elemental Damage as Extra Cold Damage (`stat_1158842087`) | Elemental, Damage | 11 (15%) | 0 (0%) | — | +1.76 | 0.00 → **0.57** (+0.57) |
| # to Level of all Spell Skills (`stat_124131830`) | Gem, Caster | 26 (36%) | 5 (6%) | 1.0 / 3.0 | +1.63 | 0.00 → **0.69** (+0.69) |
| # to Level of all Cold Spell Skills (`stat_2254480358`) | Gem, Caster, Elemental | 15 (21%) | 3 (4%) | 4.0 / 3.0 | +1.63 | 0.00 → **0.51** (+0.51) |
| # to Level of all Fire Spell Skills (`stat_591105508`) | Gem, Caster, Elemental | 17 (23%) | 6 (8%) | 4.0 / 2.5 | +1.48 | 0.00 → **0.37** (+0.37) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 7 (10%) | 23 (29%) | — | -1.06 | 0.00 → **-0.23** (-0.23) |
| #% increased Light Radius (`stat_1263695895`) | — | 4 (5%) | 9 (11%) | 15.0 / 15.0 | -0.56 | 0.00 → **-0.23** (-0.23) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 0.95 | **0.47** | +0.47 |
| Speed | 0.00 | 0.84 | **0.42** | +0.42 |
| Caster | 3.00 | 0.75 | **3.38** | +0.38 |
| Elemental | 2.00 | 0.49 | **2.24** | +0.24 |
| Critical | 3.00 | 0.37 | **3.19** | +0.19 |
| Attribute | 0.00 | 0.34 | **0.17** | +0.17 |
| Physical | 0.00 | -0.31 | **-0.15** | -0.15 |
| Mana | -1.00 | -0.03 | **-1.01** | -0.01 |
| Life | 1.00 | 0.02 | **1.01** | +0.01 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Attribute+Life` | Synergie (+) | 7 (10%) | 1 (1%) | +1.27 | **+0.20** |
| `Critical+Life` | Anti-synergie (-) | 3 (4%) | 7 (9%) | -0.56 | **-0.10** |

## weapon.staff

Échantillon retenu : **74H [34C+40P] / 80L** (hits: 17069H / 4171L) — `minSupport=6`, 28 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Gain #% of Elemental Damage as Extra Cold Damage (`stat_1158842087`) | Elemental, Damage | 13 (18%) | 0 (0%) | — | +1.92 | 0.00 → **0.57** (+0.57) |
| # to Level of all Cold Spell Skills (`stat_2254480358`) | Gem, Caster, Elemental | 17 (23%) | 7 (9%) | 5.0 / 3.0 | +1.38 | 0.00 → **0.51** (+0.51) |
| # to Level of all Spell Skills (`stat_124131830`) | Gem, Caster | 23 (31%) | 9 (11%) | 4.0 / 3.0 | +1.28 | 0.00 → **0.69** (+0.69) |
| #% chance for Spell Skills to fire 2 additional Projectiles (`stat_2910761524`) | Caster, Elemental | 10 (14%) | 2 (3%) | — | +1.15 | 0.00 → **0.28** (+0.28) |
| #% increased Cast Speed (`stat_2891184298`) | Speed, Caster | 44 (59%) | 21 (26%) | 39.0 / 34.0 | +1.05 | 0.00 → **0.21** (+0.21) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Light Radius (`stat_1263695895`) | — | 5 (7%) | 15 (19%) | 15.0 / 15.0 | -0.89 | 0.00 → **-0.23** (-0.23) |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 10 (14%) | 22 (28%) | — | -0.71 | 0.00 → **-0.23** (-0.23) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Speed | 0.00 | 0.89 | **0.45** | +0.45 |
| Gem | 0.00 | 0.70 | **0.35** | +0.35 |
| Caster | 3.00 | 0.66 | **3.33** | +0.33 |
| Elemental | 2.00 | 0.46 | **2.23** | +0.23 |
| Damage | 0.00 | 0.36 | **0.18** | +0.18 |
| Life | 1.00 | -0.30 | **0.85** | -0.15 |
| Mana | -1.00 | 0.12 | **-0.94** | +0.06 |
| Critical | 3.00 | 0.05 | **3.03** | +0.03 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Attribute+Life` | Anti-synergie (-) | 3 (4%) | 7 (9%) | -0.34 | **-0.06** |
| `Attribute+Critical` | Anti-synergie (-) | 3 (4%) | 5 (6%) | -0.39 | **-0.06** |

## weapon.warstaff

Échantillon retenu : **79H [39C+40P] / 80L** (hits: 4414H / 2757L) — `minSupport=6`, 28 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Attack Skills (`stat_3035140377`) | Gem, Attack | 16 (20%) | 1 (1%) | — | +1.79 | 0.00 → **0.82** (+0.82) |
| Adds # to # Physical Damage (`stat_1940865751`) | Physical, Damage | 41 (52%) | 19 (24%) | 34.5 / 21.5 | +1.32 | 0.00 → **0.38** (+0.38) |
| #% increased Physical Damage (`stat_1509134228`) | Physical, Damage | 39 (49%) | 30 (38%) | 132.0 / 56.0 | +1.12 | 0.00 → **0.50** (+0.50) |
| #% increased Attack Speed (Local) (`stat_210067635`) | Speed, Attack | 30 (38%) | 16 (20%) | 23.5 / 16.5 | +1.02 | 0.00 → **0.39** (+0.39) |
| Adds # to # Fire Damage (`stat_709508406`) | Elemental, Damage | 22 (28%) | 21 (26%) | 95.3 / 37.5 | +0.94 | 0.00 → **0.33** (+0.33) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Light Radius (`stat_1263695895`) | — | 2 (3%) | 7 (9%) | — | -0.77 | 0.00 → **-0.23** (-0.23) |
| #% to Block chance (`stat_1702195217`) | Defences | 2 (3%) | 6 (8%) | — | -0.65 | 0.00 → **-0.22** (-0.22) |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 9 (11%) | 12 (15%) | — | -0.26 | 0.00 → **-0.23** (-0.23) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 0.93 | **0.47** | +0.47 |
| Speed | 2.00 | 0.87 | **2.44** | +0.44 |
| Elemental | 2.00 | 0.66 | **2.33** | +0.33 |
| Physical | 2.00 | 0.64 | **2.32** | +0.32 |
| Damage | 3.00 | 0.64 | **3.32** | +0.32 |
| Attack | 2.00 | 0.56 | **2.28** | +0.28 |
| Defences | -1.00 | -0.55 | **-1.28** | -0.28 |
| Attribute | 0.00 | -0.41 | **-0.21** | -0.21 |
| Mana | -1.00 | -0.38 | **-1.19** | -0.19 |
| Critical | 3.00 | 0.35 | **3.17** | +0.17 |
| Spirit | 0.00 | -0.31 | **-0.15** | -0.15 |
| Life | 1.00 | -0.08 | **0.96** | -0.04 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Mana+Speed` | Anti-synergie (-) | 5 (6%) | 7 (9%) | -0.40 | **-0.08** |
| `Attribute+Elemental` | Anti-synergie (-) | 8 (10%) | 22 (28%) | -0.25 | **-0.07** |

## weapon.sceptre

Échantillon retenu : **70H [30C+40P] / 80L** (hits: 15090H / 3009L) — `minSupport=6`, 21 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Minion Skills (`stat_2162097452`) | Gem, Minion | 40 (57%) | 18 (23%) | 3.5 / 2.0 | +1.55 | 0.00 → **0.46** (+0.46) |
| Allies in your Presence deal #% increased Damage (`stat_1798257884`) | Minion, Aura, Damage | 30 (43%) | 14 (18%) | 83.0 / 61.0 | +1.24 | 0.00 → **0.42** (+0.42) |
| Allies in your Presence have #% increased Critical Hit Chance (`stat_1250712710`) | Minion, Aura, Critical | 21 (30%) | 11 (14%) | 29.0 / 20.0 | +1.14 | 0.00 → **0.39** (+0.39) |
| #% increased Spirit (`stat_3984865854`) | Spirit | 44 (63%) | 28 (35%) | 47.0 / 31.0 | +1.06 | 2.00 → **2.36** (+0.36) |
| Allies in your Presence have #% increased Attack Speed (`stat_1998951374`) | Minion, Aura, Speed, Attack | 28 (40%) | 18 (23%) | 14.0 / 14.0 | +0.62 | 0.00 → **0.21** (+0.21) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 5 (7%) | 13 (16%) | — | -0.71 | 0.00 → **-0.23** (-0.23) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 1.32 | **0.66** | +0.66 |
| Spirit | 0.00 | 0.90 | **0.45** | +0.45 |
| Critical | 0.00 | 0.68 | **0.34** | +0.34 |
| Life | 0.00 | -0.37 | **-0.18** | -0.18 |
| Mana | -1.00 | 0.36 | **-0.82** | +0.18 |
| Resistance | 2.00 | 0.34 | **2.17** | +0.17 |
| Minion | 3.00 | 0.31 | **3.15** | +0.15 |
| Aura | 3.00 | 0.24 | **3.12** | +0.12 |
| Damage | 2.00 | 0.22 | **2.11** | +0.11 |
| Attack | -2.00 | 0.09 | **-1.95** | +0.05 |
| Attribute | 1.00 | -0.06 | **0.97** | -0.03 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Caster+Damage` | Synergie (+) | 10 (14%) | 9 (11%) | +0.32 | **+0.08** |
| `Attribute+Resistance` | Anti-synergie (-) | 5 (7%) | 10 (13%) | -0.58 | **-0.13** |
| `Attribute+Elemental` | Anti-synergie (-) | 11 (16%) | 23 (29%) | -0.28 | **-0.08** |

## armour.chest

Échantillon retenu : **76H [36C+40P] / 80L** (hits: 20000H / 10000L) — `minSupport=6`, 30 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 15 (20%) | 8 (10%) | 22.0 / 18.5 | +0.80 | 0.00 → **0.24** (+0.24) |
| # to maximum Energy Shield (Local) (`stat_4052037485`) | Defences | 30 (39%) | 25 (31%) | 43.5 / 25.0 | +0.78 | 0.50 → **0.81** (+0.31) |
| # to Spirit (`stat_3981240776`) | Spirit | 29 (38%) | 16 (20%) | 49.0 / 46.0 | +0.76 | 3.00 → **3.24** (+0.24) |
| #% of Armour also applies to Elemental Damage (`stat_3362812763`) | Defences, Elemental, Damage | 14 (18%) | 7 (9%) | 39.0 / 36.0 | +0.75 | 0.00 → **0.26** (+0.26) |
| #% increased Energy Shield (`stat_4015621042`) | Defences | 16 (21%) | 10 (13%) | 80.5 / 63.0 | +0.74 | 0.50 → **0.66** (+0.16) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% reduced Ignite Duration on you (`stat_986397080`) | — | 2 (3%) | 13 (16%) | — | -1.31 | 0.00 → **-0.44** (-0.44) |
| #% increased Armour and Energy Shield (`stat_3321629045`) | Defences | 5 (7%) | 16 (20%) | 41.0 / 40.5 | -0.97 | 0.00 → **-0.25** (-0.25) |
| # Life Regeneration per second (`stat_3325883026`) | Life | 14 (18%) | 21 (26%) | 27.4 / 24.9 | -0.28 | -2.00 → **-2.22** (-0.22) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Spirit | 0.00 | 0.64 | **0.32** | +0.32 |
| Resistance | 3.00 | 0.62 | **3.31** | +0.31 |
| Elemental | 0.00 | 0.61 | **0.31** | +0.31 |
| Speed | 0.00 | 0.56 | **0.28** | +0.28 |
| Attribute | 2.00 | -0.45 | **1.77** | -0.23 |
| Minion | -2.00 | -0.42 | **-2.21** | -0.21 |
| Defences | 2.00 | 0.41 | **2.20** | +0.20 |
| Physical | 0.00 | -0.36 | **-0.18** | -0.18 |
| Life | 2.00 | -0.22 | **1.89** | -0.11 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Life+Physical` | Anti-synergie (-) | 0 (0%) | 11 (14%) | -0.96 | **-0.18** |
| `Damage+Spirit` | Anti-synergie (-) | 3 (4%) | 5 (6%) | -0.86 | **-0.14** |

## armour.helmet

Échantillon retenu : **78H [38C+40P] / 80L** (hits: 20000H / 10000L) — `minSupport=6`, 27 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to maximum Energy Shield (Local) (`stat_4052037485`) | Defences | 31 (40%) | 4 (5%) | 62.0 / 29.0 | +2.63 | 0.50 → **0.81** (+0.31) |
| #% increased Energy Shield (`stat_4015621042`) | Defences | 36 (46%) | 11 (14%) | 86.5 / 67.0 | +1.52 | 0.50 → **0.66** (+0.16) |
| # to Armour (Local) (`stat_3484657501`) | Defences | 14 (18%) | 10 (13%) | 184.5 / 108.0 | +0.85 | 0.00 → **0.27** (+0.27) |
| #% of Armour also applies to Elemental Damage (`stat_3362812763`) | Defences, Elemental, Damage | 9 (12%) | 4 (5%) | 40.0 / 38.5 | +0.68 | 0.00 → **0.26** (+0.26) |
| #% increased Rarity of Items found (`stat_3917489142`) | Rarity | 32 (41%) | 21 (26%) | 17.0 / 16.0 | +0.55 | 2.00 → **2.20** (+0.20) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 1 (1%) | 9 (11%) | — | -1.22 | 0.00 → **-0.23** (-0.23) |
| #% increased Light Radius (`stat_1263695895`) | — | 1 (1%) | 8 (10%) | — | -1.11 | 0.00 → **-0.23** (-0.23) |
| # Life Regeneration per second (`stat_3325883026`) | Life | 5 (6%) | 13 (16%) | 18.2 / 18.2 | -0.80 | -2.00 → **-2.22** (-0.22) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Attack | 0.00 | -1.74 | **-0.87** | -0.87 |
| Critical | -1.00 | 0.74 | **-0.63** | +0.37 |
| Defences | 2.00 | 0.71 | **2.35** | +0.35 |
| Damage | 0.00 | 0.58 | **0.29** | +0.29 |
| Rarity | 0.00 | 0.47 | **0.23** | +0.23 |
| Resistance | 3.00 | 0.21 | **3.10** | +0.10 |
| Mana | -1.00 | -0.17 | **-1.08** | -0.08 |
| Minion | -2.00 | 0.13 | **-1.94** | +0.07 |
| Life | 2.00 | -0.04 | **1.98** | -0.02 |
| Attribute | 2.00 | 0.02 | **2.01** | +0.01 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Attribute+Mana` | Anti-synergie (-) | 10 (13%) | 17 (21%) | -0.26 | **-0.07** |

## armour.boots

Échantillon retenu : **75H [35C+40P] / 80L** (hits: 20000H / 10000L) — `minSupport=6`, 30 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Armour (Local) (`stat_1062208444`) | Defences | 14 (19%) | 3 (4%) | 87.0 / 34.0 | +2.15 | 0.00 → **0.32** (+0.32) |
| # to Armour (Local) (`stat_3484657501`) | Defences | 14 (19%) | 7 (9%) | 164.0 / 52.0 | +1.77 | 0.00 → **0.27** (+0.27) |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 16 (21%) | 5 (6%) | 22.0 / 13.0 | +1.58 | 0.00 → **0.24** (+0.24) |
| Cannot be Frozen (`stat_876831634`) | — | 9 (12%) | 0 (0%) | — | +1.56 | 0.00 → **0.53** (+0.53) |
| Immune to Chill (`stat_3510243006`) | — | 7 (9%) | 0 (0%) | — | +1.34 | 0.00 → **0.46** (+0.46) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% reduced Shock duration on you (`stat_99927264`) | — | 3 (4%) | 11 (14%) | 51.0 / 50.0 | -0.92 | 0.00 → **-0.31** (-0.31) |
| #% reduced Freeze Duration on you (`stat_2160282525`) | — | 1 (1%) | 6 (8%) | — | -0.86 | 0.00 → **-0.29** (-0.29) |
| # Life Regeneration per second (`stat_3325883026`) | Life | 4 (5%) | 16 (20%) | 17.3 / 12.8 | -0.84 | -2.00 → **-2.22** (-0.22) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Damage | 0.00 | 0.56 | **0.28** | +0.28 |
| Speed | 3.00 | 0.56 | **3.28** | +0.28 |
| Mana | -1.00 | -0.51 | **-1.26** | -0.26 |
| Resistance | 2.00 | 0.48 | **2.24** | +0.24 |
| Defences | 2.00 | 0.42 | **2.21** | +0.21 |
| Elemental | 0.00 | 0.40 | **0.20** | +0.20 |
| Attribute | 1.00 | 0.19 | **1.09** | +0.10 |
| Life | 2.00 | -0.05 | **1.98** | -0.03 |

## armour.gloves

Échantillon retenu : **77H [37C+40P] / 80L** (hits: 20000H / 10000L) — `minSupport=6`, 36 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Melee Skills (`stat_9187492`) | Gem, Attack | 19 (25%) | 3 (4%) | 2.0 / 1.0 | +2.21 | 3.00 → **3.46** (+0.46) |
| #% increased Energy Shield (`stat_4015621042`) | Defences | 16 (21%) | 7 (9%) | 89.5 / 40.0 | +1.56 | 0.50 → **0.66** (+0.16) |
| # to maximum Energy Shield (Local) (`stat_4052037485`) | Defences | 14 (18%) | 7 (9%) | 48.0 / 22.0 | +1.40 | 0.50 → **0.81** (+0.31) |
| #% to Cold and Chaos Resistances (`stat_3393628375`) | Resistance, Elemental | 7 (9%) | 0 (0%) | — | +1.32 | 0.00 → **0.45** (+0.45) |
| #% increased Attack Speed (`stat_681332047`) | Speed, Attack | 11 (14%) | 3 (4%) | 15.0 / 14.0 | +1.07 | 0.00 → **0.21** (+0.21) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 1 (1%) | 6 (8%) | — | -0.88 | 0.00 → **-0.23** (-0.23) |
| #% increased Armour and Energy Shield (`stat_3321629045`) | Defences | 2 (3%) | 8 (10%) | — | -0.87 | 0.00 → **-0.25** (-0.25) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 1.88 | **0.94** | +0.94 |
| Speed | 2.00 | 0.91 | **2.46** | +0.46 |
| Rarity | 0.00 | 0.83 | **0.41** | +0.41 |
| Mana | -1.00 | -0.53 | **-1.27** | -0.27 |
| Defences | 1.00 | 0.51 | **1.26** | +0.26 |
| Life | 1.00 | 0.47 | **1.24** | +0.23 |
| Attack | 3.00 | 0.34 | **3.17** | +0.17 |
| Damage | 3.00 | 0.27 | **3.13** | +0.13 |
| Elemental | 2.00 | 0.18 | **2.09** | +0.09 |
| Critical | 2.00 | 0.12 | **2.06** | +0.06 |
| Resistance | 1.00 | 0.02 | **1.01** | +0.01 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Attribute+Gem` | Synergie (+) | 9 (12%) | 0 (0%) | +0.70 | **+0.12** |
| `Mana+Rarity` | Anti-synergie (-) | 3 (4%) | 5 (6%) | -0.65 | **-0.10** |

## armour.shield

Échantillon retenu : **79H [39C+40P] / 80L** (hits: 12307H / 6571L) — `minSupport=6`, 35 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Spell Skills (`stat_124131830`) | Gem, Caster | 20 (25%) | 0 (0%) | — | +2.31 | 0.00 → **0.69** (+0.69) |
| #% more Spell Damage (`stat_2886964002`) | Caster, Damage | 18 (23%) | 3 (4%) | 18.0 / 18.0 | +1.48 | 0.00 → **0.33** (+0.33) |
| #% increased Armour (Local) (`stat_1062208444`) | Defences | 21 (27%) | 6 (8%) | 98.0 / 94.0 | +1.23 | 0.00 → **0.32** (+0.32) |
| Gain #% of Elemental Damage as Extra Cold Damage (`stat_1158842087`) | Elemental, Damage | 6 (8%) | 0 (0%) | — | +1.18 | 0.00 → **0.57** (+0.57) |
| # to Level of all Minion Skills (`stat_2162097452`) | Gem, Minion | 6 (8%) | 0 (0%) | — | +1.18 | 0.00 → **0.46** (+0.46) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 4 (5%) | 11 (14%) | — | -0.80 | 0.00 → **-0.23** (-0.23) |
| #% to Maximum Cold Resistance (`stat_3676141501`) | Resistance, Elemental | 1 (1%) | 5 (6%) | — | -0.75 | 0.00 → **-0.26** (-0.26) |
| #% increased Armour and Energy Shield (`stat_3321629045`) | Defences | 3 (4%) | 12 (15%) | 110.0 / 72.0 | -0.65 | 0.00 → **-0.25** (-0.25) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 1.74 | **0.87** | +0.87 |
| Caster | 0.00 | 1.10 | **0.55** | +0.55 |
| Minion | -2.00 | 1.01 | **-1.50** | +0.50 |
| Speed | 0.00 | 0.71 | **0.35** | +0.35 |
| Damage | 0.00 | 0.46 | **0.23** | +0.23 |
| Critical | -1.00 | 0.46 | **-0.77** | +0.23 |
| Defences | 3.00 | 0.36 | **3.18** | +0.18 |
| Physical | 0.00 | -0.34 | **-0.17** | -0.17 |
| Life | 2.00 | -0.18 | **1.91** | -0.09 |
| Attribute | 2.00 | 0.13 | **2.06** | +0.07 |
| Resistance | 3.00 | 0.12 | **3.06** | +0.06 |
| Mana | 1.00 | -0.08 | **0.96** | -0.04 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Gem+Speed` | Synergie (+) | 14 (18%) | 0 (0%) | +0.62 | **+0.13** |
| `Attribute+Life` | Synergie (+) | 7 (9%) | 4 (5%) | +0.68 | **+0.13** |
| `Caster+Speed` | Synergie (+) | 18 (23%) | 2 (3%) | +0.50 | **+0.13** |

## armour.focus

Échantillon retenu : **78H [38C+40P] / 80L** (hits: 5879H / 2707L) — `minSupport=6`, 18 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Spell Skills (`stat_124131830`) | Gem, Caster | 37 (47%) | 0 (0%) | — | +3.00 | 0.00 → **0.69** (+0.69) |
| # to Level of all Minion Skills (`stat_2162097452`) | Gem, Minion | 11 (14%) | 0 (0%) | — | +1.71 | 0.00 → **0.46** (+0.46) |
| Gain #% of Elemental Damage as Extra Cold Damage (`stat_1158842087`) | Elemental, Damage | 10 (13%) | 0 (0%) | — | +1.63 | 0.00 → **0.57** (+0.57) |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 14 (18%) | 2 (3%) | — | +1.43 | 0.00 → **0.24** (+0.24) |
| #% more Spell Damage (`stat_2886964002`) | Caster, Damage | 25 (32%) | 8 (10%) | 19.0 / 17.5 | +1.23 | 0.00 → **0.33** (+0.33) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Attribute Requirements (`stat_3639275092`) | — | 4 (5%) | 12 (15%) | — | -0.87 | 0.00 → **-0.23** (-0.23) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 2.30 | **1.15** | +1.15 |
| Minion | -2.00 | 1.46 | **-1.27** | +0.73 |
| Caster | 3.00 | 1.03 | **3.52** | +0.52 |
| Damage | 0.00 | 0.75 | **0.38** | +0.38 |
| Speed | 0.00 | 0.44 | **0.22** | +0.22 |
| Resistance | 0.00 | 0.39 | **0.19** | +0.19 |
| Elemental | 2.00 | 0.37 | **2.19** | +0.19 |
| Mana | -1.00 | -0.32 | **-1.16** | -0.16 |
| Attribute | 0.00 | -0.32 | **-0.16** | -0.16 |
| Defences | 1.00 | 0.10 | **1.05** | +0.05 |
| Critical | 3.00 | -0.10 | **2.95** | -0.05 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Attribute+Speed` | Anti-synergie (-) | 5 (6%) | 8 (10%) | -0.34 | **-0.07** |

## armour.quiver

Échantillon retenu : **72H [32C+40P] / 80L** (hits: 16482H / 3093L) — `minSupport=6`, 20 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Projectile Skills (`stat_1202301673`) | Gem, Attack | 40 (56%) | 9 (11%) | 1.0 / 1.0 | +1.67 | 3.00 → **3.33** (+0.33) |
| #% increased Damage with Bow Skills (`stat_1241625305`) | Attack, Damage | 38 (53%) | 18 (23%) | 39.0 / 35.5 | +1.03 | 0.00 → **0.35** (+0.35) |
| Increases and Reductions to Projectile Speed also apply to Damage with Bows (`stat_414821772`) | Attack, Damage | 5 (7%) | 1 (1%) | — | +0.82 | 0.00 → **0.28** (+0.28) |
| Adds # to # Lightning damage to Attacks (`stat_1754445556`) | Attack, Elemental, Damage | 35 (49%) | 28 (35%) | 21.5 / 20.0 | +0.44 | 0.00 → **0.23** (+0.23) |
| #% increased Attack Speed (`stat_681332047`) | Speed, Attack | 33 (46%) | 34 (43%) | 14.0 / 10.0 | +0.40 | 0.00 → **0.21** (+0.21) |

_Aucune stat dévalorisée (score < 0)._

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 1.42 | **0.71** | +0.71 |
| Mana | -1.00 | -0.87 | **-1.44** | -0.43 |
| Life | 2.00 | -0.67 | **1.67** | -0.33 |
| Speed | 2.00 | 0.34 | **2.17** | +0.17 |
| Attack | 2.00 | 0.33 | **2.16** | +0.16 |
| Elemental | 2.00 | 0.24 | **2.12** | +0.12 |
| Damage | 3.00 | 0.20 | **3.10** | +0.10 |
| Critical | 3.00 | 0.08 | **3.04** | +0.04 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Life+Speed` | Synergie (+) | 5 (7%) | 8 (10%) | +0.39 | **+0.08** |
| `Physical+Speed` | Synergie (+) | 20 (28%) | 21 (26%) | +0.21 | **+0.06** |
| `Attribute+Mana` | Anti-synergie (-) | 0 (0%) | 10 (13%) | -1.34 | **-0.24** |
| `Attribute+Life` | Anti-synergie (-) | 1 (1%) | 12 (15%) | -0.90 | **-0.19** |

## accessory.amulet

Échantillon retenu : **78H [38C+40P] / 80L** (hits: 20000H / 10000L) — `minSupport=6`, 34 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Melee Skills (`stat_9187492`) | Gem, Attack | 14 (18%) | 0 (0%) | — | +1.95 | 3.00 → **3.46** (+0.46) |
| # to Level of all Spell Skills (`stat_124131830`) | Gem, Caster | 17 (22%) | 2 (3%) | — | +1.63 | 0.00 → **0.69** (+0.69) |
| # to Level of all Projectile Skills (`stat_1202301673`) | Gem, Attack | 13 (17%) | 1 (1%) | — | +1.59 | 3.00 → **3.33** (+0.33) |
| # to Level of all Minion Skills (`stat_2162097452`) | Gem, Minion | 9 (12%) | 1 (1%) | — | +1.24 | 0.00 → **0.46** (+0.46) |
| #% increased maximum Energy Shield (`stat_2482852589`) | Defences | 29 (37%) | 14 (18%) | 41.0 / 35.5 | +0.94 | 1.50 → **1.80** (+0.30) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% of Damage taken Recouped as Mana (`stat_472520716`) | Mana | 1 (1%) | 9 (11%) | — | -1.22 | 0.00 → **-0.41** (-0.41) |
| # Life Regeneration per second (`stat_3325883026`) | Life | 5 (6%) | 19 (24%) | 9.4 / 10.6 | -1.18 | -2.00 → **-2.22** (-0.22) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 3.00 | 1.19 | **3.60** | +0.60 |
| Minion | 0.00 | 1.06 | **0.53** | +0.53 |
| Attack | 0.00 | 0.82 | **0.41** | +0.41 |
| Spirit | 0.00 | 0.55 | **0.28** | +0.28 |
| Caster | 0.00 | 0.40 | **0.20** | +0.20 |
| Mana | -1.00 | -0.40 | **-1.20** | -0.20 |
| Defences | 2.00 | 0.22 | **2.11** | +0.11 |
| Resistance | 2.00 | 0.21 | **2.11** | +0.11 |
| Damage | 3.00 | 0.16 | **3.08** | +0.08 |
| Critical | 2.00 | -0.04 | **1.98** | -0.02 |
| Attribute | 1.00 | -0.02 | **0.99** | -0.01 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Critical+Spirit` | Synergie (+) | 9 (12%) | 2 (3%) | +0.84 | **+0.16** |
| `Life+Speed` | Synergie (+) | 5 (6%) | 5 (6%) | +0.50 | **+0.09** |
| `Damage+Rarity` | Synergie (+) | 15 (19%) | 9 (11%) | +0.28 | **+0.07** |
| `Mana+Rarity` | Anti-synergie (-) | 7 (9%) | 20 (25%) | -0.46 | **-0.13** |
| `Critical+Life` | Anti-synergie (-) | 3 (4%) | 11 (14%) | -0.55 | **-0.12** |

## accessory.ring

Échantillon retenu : **79H [39C+40P] / 80L** (hits: 20000H / 10000L) — `minSupport=6`, 30 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Adds # to # Lightning damage to Attacks (`stat_1754445556`) | Attack, Elemental, Damage | 20 (25%) | 14 (18%) | 28.5 / 14.8 | +1.00 | 0.00 → **0.23** (+0.23) |
| #% increased Rarity of Items found (`stat_3917489142`) | Rarity | 40 (51%) | 23 (29%) | 17.0 / 13.0 | +0.89 | 2.00 → **2.20** (+0.20) |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 21 (27%) | 12 (15%) | 13.0 / 11.0 | +0.74 | 0.00 → **0.24** (+0.24) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Light Radius (`stat_1263695895`) | — | 1 (1%) | 7 (9%) | — | -1.01 | 0.00 → **-0.23** (-0.23) |
| Grants 1 additional Skill Slot (`stat_958696139`) | — | 3 (4%) | 9 (11%) | — | -0.79 | 0.00 → **-0.27** (-0.27) |
| # Life Regeneration per second (`stat_3325883026`) | Life | 7 (9%) | 9 (11%) | 12.2 / 13.3 | -0.20 | -2.00 → **-2.22** (-0.22) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Physical | 0.00 | 0.87 | **0.44** | +0.44 |
| Rarity | 0.00 | 0.76 | **0.38** | +0.38 |
| Attack | 0.00 | 0.65 | **0.33** | +0.33 |
| Damage | 2.00 | 0.56 | **2.28** | +0.28 |
| Resistance | 3.00 | 0.53 | **3.27** | +0.27 |
| Elemental | 0.00 | 0.48 | **0.24** | +0.24 |
| Speed | 1.00 | -0.41 | **0.80** | -0.20 |
| Caster | 0.00 | -0.41 | **-0.20** | -0.20 |
| Mana | -1.00 | -0.37 | **-1.18** | -0.18 |
| Defences | 0.00 | -0.32 | **-0.16** | -0.16 |
| Attribute | 2.00 | -0.29 | **1.85** | -0.15 |
| Life | 3.00 | 0.01 | **3.00** | +0.01 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Attribute+Physical` | Synergie (+) | 21 (27%) | 15 (19%) | +0.34 | **+0.10** |
| `Caster+Physical` | Anti-synergie (-) | 3 (4%) | 6 (8%) | -0.55 | **-0.10** |
| `Rarity+Speed` | Anti-synergie (-) | 4 (5%) | 6 (8%) | -0.50 | **-0.09** |

## accessory.belt

Échantillon retenu : **75H [35C+40P] / 80L** (hits: 19221H / 6274L) — `minSupport=6`, 25 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 11 (15%) | 6 (8%) | 21.0 / 19.0 | +0.67 | 0.00 → **0.24** (+0.24) |
| #% increased Charm Effect Duration (`stat_1389754388`) | Charm | 23 (31%) | 20 (25%) | 18.0 / 24.5 | +0.22 | 1.50 → **1.57** (+0.07) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # Life Regeneration per second (`stat_3325883026`) | Life | 6 (8%) | 16 (20%) | 20.4 / 17.6 | -0.70 | -2.00 → **-2.22** (-0.22) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Minion | -2.00 | 0.79 | **-1.60** | +0.40 |
| Resistance | 3.00 | 0.52 | **3.26** | +0.26 |
| Elemental | 0.00 | 0.51 | **0.26** | +0.26 |
| Physical | 0.00 | -0.34 | **-0.17** | -0.17 |
| Damage | 0.00 | -0.34 | **-0.17** | -0.17 |
| Life | 2.00 | 0.32 | **2.16** | +0.16 |
| Charges | 0.00 | -0.32 | **-0.16** | -0.16 |
| Charm | 0.00 | -0.30 | **-0.15** | -0.15 |
| Mana | -1.00 | 0.23 | **-0.89** | +0.11 |
| Attribute | 2.00 | 0.17 | **2.08** | +0.09 |
| Defences | 2.00 | 0.04 | **2.02** | +0.02 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Attribute+Damage` | Anti-synergie (-) | 2 (3%) | 11 (14%) | -0.80 | **-0.17** |
| `Attribute+Physical` | Anti-synergie (-) | 2 (3%) | 10 (13%) | -0.62 | **-0.12** |

## jewel

Échantillon retenu : **77H [37C+40P] / 80L** (hits: 20000H / 10000L) — `minSupport=6`, 23 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Recover #% of maximum Mana on Kill (Jewel) (`stat_1604736568`) | Mana | 8 (10%) | 0 (0%) | — | +1.44 | 2.00 → **2.49** (+0.49) |
| #% increased Attack Speed (`stat_681332047`) | Speed, Attack | 11 (14%) | 3 (4%) | 4.0 / 3.0 | +1.28 | 0.00 → **0.21** (+0.21) |
| #% increased Critical Damage Bonus (`stat_3556824919`) | Critical, Damage | 24 (31%) | 8 (10%) | 16.0 / 14.5 | +1.22 | 0.00 → **0.30** (+0.30) |
| #% increased Elemental Damage (`stat_3141070085`) | Elemental, Damage | 8 (10%) | 2 (3%) | — | +0.92 | 0.00 → **0.35** (+0.35) |
| Minions deal #% increased Damage (`stat_1589917703`) | Minion, Damage | 8 (10%) | 2 (3%) | — | +0.92 | 0.00 → **0.31** (+0.31) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Fragment Skills deal #% increased Damage (`stat_3127297696`) | Damage | 2 (3%) | 9 (11%) | — | -0.97 | 0.00 → **-0.33** (-0.33) |
| #% increased Shade duration (`stat_2401517567`) | — | 1 (1%) | 5 (6%) | — | -0.74 | 0.00 → **-0.25** (-0.25) |
| #% increased Sand Disk Travel Distance (`stat_2745872050`) | — | 1 (1%) | 5 (6%) | — | -0.74 | 0.00 → **-0.25** (-0.25) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Mana | -1.00 | 1.22 | **-0.39** | +0.61 |
| Speed | 1.00 | 1.09 | **1.54** | +0.54 |
| Minion | -1.00 | 0.78 | **-0.61** | +0.39 |
| Critical | 3.00 | 0.78 | **3.39** | +0.39 |
| Aura | 1.50 | -0.73 | **1.13** | -0.37 |
| Attack | 1.00 | 0.62 | **1.31** | +0.31 |
| Defences | 1.50 | 0.61 | **1.81** | +0.31 |
| Damage | 3.00 | 0.40 | **3.20** | +0.20 |
| Elemental | 1.50 | 0.27 | **1.64** | +0.14 |
| Life | 2.00 | 0.17 | **2.08** | +0.08 |
| Caster | 1.50 | 0.14 | **1.57** | +0.07 |
| Physical | 1.50 | -0.01 | **1.49** | -0.01 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Critical+Defences` | Synergie (+) | 10 (13%) | 1 (1%) | +0.82 | **+0.16** |
| `Defences+Mana` | Synergie (+) | 6 (8%) | 4 (5%) | +0.40 | **+0.07** |
| `Critical+Elemental` | Synergie (+) | 10 (13%) | 2 (3%) | +0.34 | **+0.07** |
| `Defences+Life` | Anti-synergie (-) | 1 (1%) | 8 (10%) | -1.24 | **-0.21** |
| `Attack+Life` | Anti-synergie (-) | 4 (5%) | 7 (9%) | -0.82 | **-0.16** |

## flask.life

Échantillon retenu : **80H / 80L** (hits: 562H / 6064L) — `minSupport=6`, 13 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% of Recovery applied Instantly (`stat_2503377690`) | Flask, Recovery | 24 (30%) | 5 (6%) | 27.0 / 23.0 | +1.61 | 2.50 → **2.93** (+0.43) |
| #% increased Charges gained (`stat_3196823591`) | Flask, Charges | 19 (24%) | 8 (10%) | 55.0 / 37.0 | +1.21 | 2.00 → **2.09** (+0.09) |
| #% increased Life Recovered (`stat_1261982764`) | Recovery, Life | 16 (20%) | 7 (9%) | 91.0 / 74.0 | +0.96 | 0.00 → **0.33** (+0.33) |
| Removes #% of Life Recovered from Mana when used (`stat_648019518`) | Recovery, Life, Mana | 16 (20%) | 7 (9%) | 15.0 / 15.0 | +0.77 | 0.00 → **0.26** (+0.26) |
| Instant Recovery (`stat_1526933524`) | Flask, Recovery | 8 (10%) | 3 (4%) | — | +0.69 | 3.00 → **3.31** (+0.30) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Grants #% of Life Recovery to Minions (`stat_2416869319`) | Recovery, Minion, Life | 2 (3%) | 9 (11%) | — | -0.99 | 0.00 → **-0.34** (-0.34) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Minion | 0.00 | -0.84 | **-0.42** | -0.42 |
| Mana | 0.00 | 0.65 | **0.33** | +0.33 |
| Speed | 2.00 | -0.50 | **1.75** | -0.25 |
| Flask | 3.00 | 0.34 | **3.17** | +0.17 |
| Charges | 3.00 | 0.34 | **3.17** | +0.17 |
| Recovery | 3.00 | 0.32 | **3.16** | +0.16 |
| Life | 2.00 | 0.29 | **2.15** | +0.15 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Life+Mana` | Synergie (+) | 16 (20%) | 7 (9%) | +0.23 | **+0.06** |

## flask.mana

Échantillon retenu : **80H / 80L** (hits: 395H / 5195L) — `minSupport=6`, 12 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Instant Recovery (`stat_1526933524`) | Flask, Recovery | 10 (13%) | 2 (3%) | — | +1.09 | 3.00 → **3.31** (+0.30) |
| #% increased maximum Charges (`stat_1366840608`) | Flask, Charges | 26 (33%) | 14 (18%) | 61.5 / 43.5 | +0.98 | 1.00 → **1.29** (+0.29) |
| #% of Recovery applied Instantly (`stat_2503377690`) | Flask, Recovery | 22 (28%) | 11 (14%) | 30.0 / 23.0 | +0.95 | 2.50 → **2.93** (+0.43) |
| #% increased Amount Recovered (`stat_700317374`) | Flask, Recovery | 40 (50%) | 28 (35%) | 70.0 / 59.0 | +0.57 | 2.00 → **2.10** (+0.10) |
| Gains # Charges per Second (`stat_1873752457`) | Flask, Charges | 14 (18%) | 9 (11%) | 0.3 / 0.2 | +0.42 | 2.50 → **2.59** (+0.09) |

_Aucune stat dévalorisée (score < 0)._

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Flask | 3.00 | 0.41 | **3.21** | +0.21 |
| Recovery | 3.00 | 0.36 | **3.18** | +0.18 |
| Charges | 3.00 | 0.27 | **3.13** | +0.13 |
| Mana | 2.00 | -0.22 | **1.89** | -0.11 |
| Speed | 2.00 | -0.08 | **1.96** | -0.04 |

## flask.charm

Échantillon retenu : **80H / 80L** (hits: 1358H / 6917L) — `minSupport=6`, 14 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Rarity of Items found (`stat_3917489142`) | Rarity | 11 (14%) | 0 (0%) | — | +1.70 | 2.00 → **2.20** (+0.20) |
| Also grants # Guard (`stat_2676834156`) | — | 16 (20%) | 5 (6%) | 234.5 / 124.0 | +1.62 | 0.00 → **0.55** (+0.55) |
| #% increased Duration (Charm) (`stat_2541588185`) | Charm | 20 (25%) | 7 (9%) | 28.5 / 21.0 | +1.29 | 0.00 → **0.44** (+0.44) |
| #% increased maximum Charges (`stat_1366840608`) | Flask, Charges | 19 (24%) | 10 (13%) | 53.0 / 35.0 | +1.03 | 1.00 → **1.29** (+0.29) |
| Recover # Mana when Used (`stat_1120862500`) | Mana | 24 (30%) | 16 (20%) | 190.0 / 131.0 | +0.78 | 0.00 → **0.27** (+0.27) |

_Aucune stat dévalorisée (score < 0)._

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Rarity | 3.00 | 1.44 | **3.72** | +0.72 |
| Charm | 3.00 | 1.09 | **3.55** | +0.55 |
| Mana | 1.00 | 0.66 | **1.33** | +0.33 |
| Resistance | 2.00 | -0.51 | **1.74** | -0.26 |
| Elemental | 0.00 | -0.51 | **-0.26** | -0.26 |
| Flask | 1.00 | 0.51 | **1.25** | +0.25 |
| Charges | 0.00 | 0.51 | **0.25** | +0.25 |
| Life | 2.00 | 0.27 | **2.13** | +0.14 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Elemental+Mana` | Anti-synergie (-) | 2 (3%) | 10 (13%) | -0.84 | **-0.17** |

## map.tablet

Échantillon retenu : **80H / 80L** (hits: 10000H / 559L) — `minSupport=4`, 23 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Quantity of Waystones found in Map (`stat_2777224821`) | Drop, Quantity | 8 (10%) | 2 (3%) | — | +0.89 | 0.00 → **0.30** (+0.30) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Expedition Explosive Area of Effect in Map (`stat_3039133122`) | Expedition | 0 (0%) | 25 (31%) | — | -2.54 | 0.00 → **-0.80** (-0.80) |
| Monsters from Verisium Remnants drop #% increased Verisium (`stat_3520418269`) | — | 1 (1%) | 27 (34%) | — | -2.34 | 0.00 → **-0.80** (-0.80) |
| Map contains #% increased number of Runic Monster Markers (`stat_1640965354`) | Expedition | 2 (3%) | 30 (38%) | — | -2.22 | 0.00 → **-0.76** (-0.76) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Expedition | 2.00 | -1.77 | **1.12** | -0.88 |
| Drop | 3.00 | 0.76 | **3.38** | +0.38 |
| Quantity | 3.00 | 0.76 | **3.38** | +0.38 |
| Rarity | 3.00 | 0.42 | **3.21** | +0.21 |

## sanctum.relic

Échantillon retenu : **80H / 80L** (hits: 1256H / 4264L) — `minSupport=4`, 21 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% to Honour Resistance (`stat_2287831219`) | Sanctum, Resistance | 46 (57%) | 0 (0%) | — | +3.24 | 2.50 → **3.60** (+1.10) |
| #% increased maximum Honour (`stat_3970123360`) | Sanctum, Life | 24 (30%) | 11 (14%) | 26.5 / 13.0 | +1.47 | 1.50 → **2.00** (+0.50) |
| Rare Monsters take #% increased Damage (`stat_408585189`) | — | 4 (5%) | 1 (1%) | — | +0.60 | 0.00 → **0.20** (+0.20) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Monsters have #% chance to drop double Sacred Water (`stat_231205265`) | Sanctum | 1 (1%) | 10 (13%) | — | -1.32 | 0.00 → **-0.45** (-0.45) |
| Fountains have #% chance to grant double Sacred Water (`stat_2363402715`) | Sanctum | 3 (4%) | 12 (15%) | 9.0 / 9.5 | -1.06 | 0.00 → **-0.36** (-0.36) |
| Gain # Sacred Water at the start of the Trial (`stat_2393318075`) | Sanctum | 1 (1%) | 7 (9%) | — | -1.01 | 0.00 → **-0.34** (-0.34) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Resistance | 3.00 | 2.75 | **4.00** | +1.00 |
| Sanctum | 3.00 | 0.83 | **3.42** | +0.41 |
| Life | 2.00 | 0.69 | **2.35** | +0.35 |
| Speed | 2.00 | 0.32 | **2.16** | +0.16 |
| Defences | 2.00 | 0.01 | **2.00** | +0.00 |

## Waystones T15–T16 (`map.waystone`)

Échantillon : **80** high-tier (8902 hits) vs **80** low-tier (8995 hits).

| Propriété Waystone | Moy. High | Moy. Low | Présence High | Présence Low | Lift | Poids calibré |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Corrupted | 63% | 48% | 63% | 48% | +0.24 | **0.11** |
| Monster Effectiveness % | 22.0 | 18.2 | 70% | 65% | +0.14 | **0.06** |
| Rare Monsters / Monster Rarity % | 32.2 | 22.5 | 63% | 66% | +0.10 | **0.05** |
| Waystone Drop Chance % | 92.6 | 78.8 | 95% | 99% | +0.04 | **0.02** |
| Item Rarity % | 29.2 | 25.1 | 84% | 86% | +0.04 | **0.02** |
| Monster Level | 79.2 | 79.0 | 100% | 99% | +0.01 | **0.01** |
| Item Quantity % | 0.0 | 0.0 | 0% | 0% | +0.00 | **0.00** |
| Delirium % | 0.0 | 0.0 | 0% | 0% | +0.00 | **0.00** |
| Pack Size % | 17.1 | 15.5 | 85% | 96% | -0.07 | **-0.03** |
| Revives Available | 0.7 | 0.8 | 100% | 99% | -0.08 | **-0.04** |
