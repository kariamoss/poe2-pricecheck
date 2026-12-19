# Rapport de calibration méta PoE2 — Conquerors of Wraeclast

- **Généré le** : `2026-12-19T23:28:40.897Z`
- **Paramètres** : `alpha=0.4`, `minSupport=6` (adaptatif `max(5, round(8%))`), `epsilon=0.05`, max 1 item/vendeur
- **Snapshots fusionnés** : 1 (`2026-12-19T23:28:40.897Z`)
- **Doublons éliminés** : 0 / 3563 items bruts (0.0%)
- **Répartition High stratifiée** : 563 Classique / 680 Premium
- **Fenêtres prix** : Haut de gamme `3–10 div (Classique) + 10–50 div (Premium)` [mode `stratified` ; slots à plafond bas `3–50 div`] vs Bas de gamme `1–5 ex` (`securable`, `mirrored: false`, `1day/3days`, `indexed: desc`, `iLvl >= 78`)
- **Échantillon effectif post-déduplication** : 1723 items haut de gamme, 1840 items bas de gamme (22 slots)

## Vue d’ensemble par slot

| Slot | Échantillon retenu (post-dédup) | minSup | Hits High | Hits Low | Stats | En hausse (↑) | En baisse (↓) |
| --- | --- | ---: | ---: | ---: | ---: | --- | --- |
| `weapon.bow` | 75H [35C+40P] / 80L | 6 | 11886 | 3077 | 27 | # to Level of all Attack Skills (+2.59) | Targets can be affected by # of your Poisons at the same time (-1.29) |
| `weapon.crossbow` | 71H [31C+40P] / 80L | 6 | 10754 | 3044 | 35 | # to Level of all Attack Skills (+2.31) | Loads an additional bolt (-1.39) |
| `weapon.wand` | 71H [31C+40P] / 80L | 6 | 14723 | 3621 | 27 | # to Level of all Chaos Spell Skills (+1.26) | — |
| `weapon.staff` | 71H [31C+40P] / 80L | 6 | 16971 | 4108 | 30 | Gain #% of Elemental Damage as Extra Cold Damage (+2.16) | — |
| `weapon.warstaff` | 75H [35C+40P] / 80L | 6 | 4353 | 2707 | 28 | # to Level of all Attack Skills (+2.29) | #% to Block chance (-0.86) |
| `weapon.sceptre` | 70H [30C+40P] / 80L | 6 | 14898 | 2972 | 21 | # to Level of all Minion Skills (+1.68) | — |
| `armour.chest` | 78H [38C+40P] / 80L | 6 | 20000 | 10000 | 30 | #% to Fire and Chaos Resistances (+1.19) | #% increased Duration of Bleeding on You (-1.31) |
| `armour.helmet` | 77H [37C+40P] / 80L | 6 | 20000 | 10000 | 26 | # to maximum Energy Shield (Local) (+1.73) | # Life Regeneration per second (-1.70) |
| `armour.boots` | 76H [36C+40P] / 80L | 6 | 20000 | 10000 | 30 | Grants Skill: Decompose (+1.55) | # Life Regeneration per second (-1.03) |
| `armour.gloves` | 73H [33C+40P] / 80L | 6 | 20000 | 10000 | 34 | # to Level of all Melee Skills (+2.14) | Gain # Life per Enemy Hit with Attacks (-1.68) |
| `armour.shield` | 74H [34C+40P] / 80L | 6 | 12151 | 6535 | 33 | # to Level of all Spell Skills (+2.25) | # to # Physical Thorns damage (-1.53) |
| `armour.focus` | 72H [32C+40P] / 80L | 6 | 5835 | 2667 | 18 | # to Level of all Spell Skills (+2.72) | — |
| `armour.quiver` | 72H [32C+40P] / 80L | 6 | 16387 | 3082 | 19 | # to Level of all Projectile Skills (+1.91) | — |
| `accessory.amulet` | 72H [32C+40P] / 80L | 6 | 20000 | 10000 | 32 | # to Level of all Melee Skills (+2.04) | #% of Damage taken Recouped as Life (-0.93) |
| `accessory.ring` | 74H [34C+40P] / 80L | 6 | 20000 | 10000 | 29 | Adds # to # Fire damage to Attacks (+1.37) | # Life Regeneration per second (-1.50) |
| `accessory.belt` | 74H [34C+40P] / 80L | 6 | 18982 | 6207 | 29 | #% to Chaos Resistance (+2.16) | # Life Regeneration per second (-1.62) |
| `jewel` | 68H [28C+40P] / 80L | 5 | 20000 | 10000 | 36 | Recover #% of maximum Mana on Kill (Jewel) (+1.63) | #% increased Stun Buildup with Maces (-1.27) |
| `flask.life` | 80H / 80L | 6 | 572 | 6191 | 12 | #% of Recovery applied Instantly (+1.46) | — |
| `flask.mana` | 80H / 80L | 6 | 393 | 5249 | 12 | #% increased Amount Recovered (+1.50) | Removes #% of Mana Recovered from Life when used (-1.18) |
| `flask.charm` | 80H / 80L | 6 | 1323 | 6694 | 15 | Also grants # Guard (+2.44) | — |
| `map.tablet` | 80H / 80L | 4 | 10000 | 549 | 21 | #% increased Quantity of Waystones found in Map (+0.99) | Map contains #% increased number of Runic Monster Markers (-2.85) |
| `sanctum.relic` | 80H / 80L | 4 | 1232 | 4209 | 27 | #% to Honour Resistance (+3.19) | Monsters have #% chance to drop double Sacred Water (-1.32) |

## weapon.bow

Échantillon retenu : **75H [35C+40P] / 80L** (hits: 11886H / 3077L) — `minSupport=6`, 27 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Attack Skills (`stat_3035140377`) | Gem, Attack | 25 (33%) | 0 (0%) | — | +2.59 | 0.00 → **0.82** (+0.82) |
| Companions have #% increased Attack Speed (`stat_666077204`) | Speed, Attack | 21 (28%) | 1 (1%) | — | +2.12 | 0.00 → **0.72** (+0.72) |
| #% increased Attack Speed (Local) (`stat_210067635`) | Speed, Attack | 39 (52%) | 12 (15%) | 16.0 / 10.0 | +1.77 | 0.00 → **0.49** (+0.49) |
| #% increased Physical Damage (`stat_1509134228`) | Physical, Damage | 63 (84%) | 37 (46%) | 151.0 / 70.0 | +1.42 | 0.00 → **0.45** (+0.45) |
| Adds # to # Physical Damage (`stat_1940865751`) | Physical, Damage | 48 (64%) | 28 (35%) | 26.5 / 17.0 | +1.11 | 0.00 → **0.27** (+0.27) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Targets can be affected by # of your Poisons at the same time (`stat_1755296234`) | — | 0 (0%) | 7 (9%) | — | -1.29 | 0.00 → **-0.44** (-0.44) |
| Grants # Life per Enemy Hit (`stat_821021828`) | Life | 3 (4%) | 11 (14%) | 5.0 / 4.0 | -0.72 | 0.00 → **-0.22** (-0.22) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Speed | 2.00 | 1.60 | **2.80** | +0.80 |
| Gem | 0.00 | 1.11 | **0.55** | +0.55 |
| Physical | 2.00 | 0.86 | **2.43** | +0.43 |
| Attack | 2.00 | 0.68 | **2.34** | +0.34 |
| Mana | -1.00 | -0.53 | **-1.26** | -0.26 |
| Damage | 3.00 | 0.51 | **3.25** | +0.25 |
| Life | 1.00 | -0.20 | **0.90** | -0.10 |
| Critical | 3.00 | 0.17 | **3.08** | +0.08 |
| Elemental | 2.00 | 0.10 | **2.05** | +0.05 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Attribute+Critical` | Synergie (+) | 7 (9%) | 5 (6%) | +0.59 | **+0.12** |
| `Life+Mana` | Anti-synergie (-) | 0 (0%) | 15 (19%) | -2.05 | **-0.46** |
| `Critical+Mana` | Anti-synergie (-) | 1 (1%) | 7 (9%) | -0.72 | **-0.12** |

## weapon.crossbow

Échantillon retenu : **71H [31C+40P] / 80L** (hits: 10754H / 3044L) — `minSupport=6`, 35 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Attack Skills (`stat_3035140377`) | Gem, Attack | 24 (34%) | 1 (1%) | — | +2.31 | 0.00 → **0.82** (+0.82) |
| #% increased Magnitude of Ailments you inflict (`stat_1303248024`) | — | 10 (14%) | 0 (0%) | — | +1.69 | 0.00 → **0.58** (+0.58) |
| Adds # to # Fire Damage (`stat_709508406`) | Elemental, Damage | 40 (56%) | 34 (43%) | 141.3 / 53.0 | +1.24 | 0.00 → **0.30** (+0.30) |
| #% increased Physical Damage (`stat_1509134228`) | Physical, Damage | 36 (51%) | 28 (35%) | 139.5 / 65.0 | +1.14 | 0.00 → **0.45** (+0.45) |
| Adds # to # Physical Damage (`stat_1940865751`) | Physical, Damage | 34 (48%) | 21 (26%) | 35.8 / 28.5 | +0.88 | 0.00 → **0.27** (+0.27) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Loads an additional bolt (`stat_1967051901`) | — | 0 (0%) | 8 (10%) | — | -1.39 | 0.00 → **-0.47** (-0.47) |
| Grants # Life per Enemy Hit (`stat_821021828`) | Life | 3 (4%) | 15 (19%) | 5.0 / 4.0 | -0.99 | 0.00 → **-0.22** (-0.22) |
| #% more Ignite duration (`stat_586872261`) | — | 4 (6%) | 10 (13%) | 20.0 / 20.0 | -0.63 | 0.00 → **-0.21** (-0.21) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 1.07 | **0.54** | +0.54 |
| Mana | -1.00 | -0.47 | **-1.23** | -0.23 |
| Speed | 2.00 | 0.45 | **2.23** | +0.23 |
| Physical | 2.00 | 0.43 | **2.22** | +0.22 |
| Damage | 3.00 | 0.40 | **3.20** | +0.20 |
| Elemental | 2.00 | 0.39 | **2.19** | +0.19 |
| Critical | 3.00 | -0.34 | **2.83** | -0.17 |
| Attack | 2.00 | 0.24 | **2.12** | +0.12 |
| Life | 1.00 | -0.17 | **0.91** | -0.09 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Critical+Life` | Synergie (+) | 3 (4%) | 7 (9%) | +0.45 | **+0.08** |
| `Life+Recovery` | Anti-synergie (-) | 2 (3%) | 9 (11%) | -0.63 | **-0.12** |
| `Life+Mana` | Anti-synergie (-) | 5 (7%) | 19 (24%) | -0.29 | **-0.08** |

## weapon.wand

Échantillon retenu : **71H [31C+40P] / 80L** (hits: 14723H / 3621L) — `minSupport=6`, 27 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Chaos Spell Skills (`stat_4226189338`) | Gem, Caster | 12 (17%) | 4 (5%) | 4.0 / 3.0 | +1.26 | 0.00 → **0.58** (+0.58) |
| #% increased Exposure Effect (`stat_2074866941`) | — | 8 (11%) | 1 (1%) | — | +1.21 | 0.00 → **0.26** (+0.26) |
| #% increased Cast Speed (`stat_2891184298`) | Speed, Caster | 37 (52%) | 18 (23%) | 23.0 / 23.0 | +0.92 | 0.00 → **0.28** (+0.28) |
| # to Level of all Spell Skills (`stat_124131830`) | Gem, Caster | 14 (20%) | 9 (11%) | 3.0 / 2.0 | +0.91 | 0.00 → **0.61** (+0.61) |
| #% more Spell Damage (`stat_2886964002`) | Caster, Damage | 41 (58%) | 30 (38%) | 40.0 / 29.0 | +0.79 | 0.00 → **0.34** (+0.34) |

_Aucune stat dévalorisée (score < 0)._

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Speed | 0.00 | 0.79 | **0.39** | +0.39 |
| Gem | 0.00 | 0.66 | **0.33** | +0.33 |
| Caster | 3.00 | 0.64 | **3.32** | +0.32 |
| Physical | 0.00 | -0.61 | **-0.30** | -0.30 |
| Critical | 3.00 | 0.34 | **3.17** | +0.17 |
| Attribute | 0.00 | -0.31 | **-0.16** | -0.16 |
| Damage | 0.00 | 0.31 | **0.15** | +0.15 |
| Elemental | 2.00 | 0.25 | **2.12** | +0.12 |
| Life | 1.00 | 0.14 | **1.07** | +0.07 |
| Mana | -1.00 | 0.06 | **-0.97** | +0.03 |

## weapon.staff

Échantillon retenu : **71H [31C+40P] / 80L** (hits: 16971H / 4108L) — `minSupport=6`, 30 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Gain #% of Elemental Damage as Extra Cold Damage (`stat_1158842087`) | Elemental, Damage | 16 (23%) | 0 (0%) | — | +2.16 | 0.00 → **0.68** (+0.68) |
| # to Level of all Chaos Spell Skills (`stat_4226189338`) | Gem, Caster | 19 (27%) | 1 (1%) | — | +2.06 | 0.00 → **0.58** (+0.58) |
| #% more Spell Damage (`stat_2886964002`) | Caster, Damage | 44 (62%) | 16 (20%) | 68.0 / 49.0 | +1.55 | 0.00 → **0.34** (+0.34) |
| Gain #% of Damage as Extra Chaos Damage (`stat_3398787959`) | Damage | 8 (11%) | 0 (0%) | — | +1.49 | 0.00 → **0.51** (+0.51) |
| Physical Spell Hits inflict Bleeding (`stat_860496443`) | Caster, Physical | 7 (10%) | 0 (0%) | — | +1.38 | 0.00 → **0.47** (+0.47) |

_Aucune stat dévalorisée (score < 0)._

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Speed | 0.00 | 0.83 | **0.41** | +0.41 |
| Caster | 3.00 | 0.78 | **3.39** | +0.39 |
| Gem | 0.00 | 0.61 | **0.30** | +0.30 |
| Damage | 0.00 | 0.58 | **0.29** | +0.29 |
| Physical | 0.00 | 0.42 | **0.21** | +0.21 |
| Critical | 3.00 | 0.42 | **3.21** | +0.21 |
| Mana | -1.00 | -0.29 | **-1.15** | -0.15 |
| Life | 1.00 | -0.27 | **0.87** | -0.13 |
| Elemental | 2.00 | 0.19 | **2.09** | +0.09 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Physical+Speed` | Synergie (+) | 11 (15%) | 2 (3%) | +0.50 | **+0.10** |
| `Life+Mana` | Anti-synergie (-) | 5 (7%) | 14 (18%) | -0.37 | **-0.09** |
| `Critical+Life` | Anti-synergie (-) | 3 (4%) | 6 (8%) | -0.50 | **-0.09** |

## weapon.warstaff

Échantillon retenu : **75H [35C+40P] / 80L** (hits: 4353H / 2707L) — `minSupport=6`, 28 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Attack Skills (`stat_3035140377`) | Gem, Attack | 19 (25%) | 0 (0%) | — | +2.29 | 0.00 → **0.82** (+0.82) |
| #% increased Attack Speed (Local) (`stat_210067635`) | Speed, Attack | 30 (40%) | 7 (9%) | 23.5 / 20.0 | +1.66 | 0.00 → **0.49** (+0.49) |
| #% increased Physical Damage (`stat_1509134228`) | Physical, Damage | 39 (52%) | 28 (35%) | 149.0 / 56.0 | +1.37 | 0.00 → **0.45** (+0.45) |
| Adds # to # Fire Damage (`stat_709508406`) | Elemental, Damage | 39 (52%) | 27 (34%) | 91.0 / 46.5 | +1.12 | 0.00 → **0.30** (+0.30) |
| #% increased Broken Stance Magnitude (`stat_2115536152`) | — | 17 (23%) | 9 (11%) | 50.0 / 50.0 | +0.68 | 0.00 → **0.23** (+0.23) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% to Block chance (`stat_1702195217`) | Defences | 1 (1%) | 6 (8%) | — | -0.86 | 0.00 → **-0.29** (-0.29) |
| Grants # Life per Enemy Hit (`stat_821021828`) | Life | 6 (8%) | 7 (9%) | 4.5 / 5.0 | -0.07 | 0.00 → **-0.22** (-0.22) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Speed | 2.00 | 1.41 | **2.71** | +0.71 |
| Critical | 3.00 | 0.86 | **3.43** | +0.43 |
| Gem | 0.00 | 0.77 | **0.38** | +0.38 |
| Defences | -1.00 | -0.74 | **-1.37** | -0.37 |
| Elemental | 2.00 | 0.55 | **2.27** | +0.27 |
| Damage | 3.00 | 0.54 | **3.27** | +0.27 |
| Attack | 2.00 | 0.48 | **2.24** | +0.24 |
| Life | 1.00 | -0.45 | **0.78** | -0.22 |
| Physical | 2.00 | 0.44 | **2.22** | +0.22 |
| Spirit | 0.00 | -0.39 | **-0.20** | -0.20 |
| Mana | -1.00 | -0.19 | **-1.10** | -0.10 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Life+Mana` | Anti-synergie (-) | 4 (5%) | 13 (16%) | -0.36 | **-0.09** |

## weapon.sceptre

Échantillon retenu : **70H [30C+40P] / 80L** (hits: 14898H / 2972L) — `minSupport=6`, 21 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Minion Skills (`stat_2162097452`) | Gem, Minion | 40 (57%) | 18 (23%) | 4.0 / 2.0 | +1.68 | 0.00 → **0.47** (+0.47) |
| Allies in your Presence deal #% increased Damage (`stat_1798257884`) | Minion, Aura, Damage | 29 (41%) | 14 (18%) | 78.0 / 58.0 | +1.19 | 0.00 → **0.41** (+0.41) |
| #% increased Spirit (`stat_3984865854`) | Spirit | 49 (70%) | 31 (39%) | 43.0 / 31.0 | +0.99 | 2.00 → **2.34** (+0.34) |
| Allies in your Presence have #% increased Critical Hit Chance (`stat_1250712710`) | Minion, Aura, Critical | 17 (24%) | 9 (11%) | 28.0 / 29.0 | +0.74 | 0.00 → **0.25** (+0.25) |

_Aucune stat dévalorisée (score < 0)._

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 1.43 | **0.71** | +0.71 |
| Spirit | 0.00 | 0.84 | **0.42** | +0.42 |
| Speed | 0.00 | 0.42 | **0.21** | +0.21 |
| Critical | 0.00 | 0.40 | **0.20** | +0.20 |
| Caster | 0.00 | 0.34 | **0.17** | +0.17 |
| Minion | 3.00 | 0.32 | **3.16** | +0.16 |
| Attribute | 1.00 | 0.21 | **1.11** | +0.11 |
| Aura | 3.00 | 0.20 | **3.10** | +0.10 |
| Damage | 2.00 | 0.14 | **2.07** | +0.07 |
| Resistance | 2.00 | 0.11 | **2.06** | +0.06 |
| Mana | -1.00 | -0.10 | **-1.05** | -0.05 |
| Attack | -2.00 | 0.01 | **-2.00** | +0.00 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Life+Resistance` | Synergie (+) | 11 (16%) | 8 (10%) | +0.44 | **+0.11** |
| `Critical+Gem` | Synergie (+) | 16 (23%) | 3 (4%) | +0.35 | **+0.09** |
| `Critical+Elemental` | Synergie (+) | 16 (23%) | 11 (14%) | +0.26 | **+0.07** |
| `Elemental+Resistance` | Anti-synergie (-) | 5 (7%) | 16 (20%) | -0.66 | **-0.17** |
| `Caster+Elemental` | Anti-synergie (-) | 5 (7%) | 10 (13%) | -0.57 | **-0.13** |

## armour.chest

Échantillon retenu : **78H [38C+40P] / 80L** (hits: 20000H / 10000L) — `minSupport=6`, 30 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% to Fire and Chaos Resistances (`stat_378817135`) | Resistance, Elemental | 6 (8%) | 0 (0%) | — | +1.19 | 0.00 → **0.41** (+0.41) |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 19 (24%) | 7 (9%) | 19.0 / 16.0 | +1.13 | 0.00 → **0.29** (+0.29) |
| #% of Armour also applies to Elemental Damage (`stat_3362812763`) | Defences, Elemental, Damage | 22 (28%) | 10 (13%) | 37.0 / 27.0 | +1.11 | 0.00 → **0.32** (+0.32) |
| #% increased Evasion and Energy Shield (`stat_1999113824`) | Defences | 7 (9%) | 6 (8%) | 106.0 / 40.5 | +1.04 | 0.00 → **0.29** (+0.29) |
| #% increased Energy Shield (`stat_4015621042`) | Defences | 17 (22%) | 8 (10%) | 94.0 / 75.0 | +0.95 | 0.50 → **0.79** (+0.29) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Duration of Bleeding on You (`stat_1692879867`) | — | 1 (1%) | 10 (13%) | — | -1.31 | 0.00 → **-0.45** (-0.45) |
| # to # Physical Thorns damage (`stat_2881298780`) | Physical, Damage | 2 (3%) | 12 (15%) | — | -1.24 | 0.00 → **-0.27** (-0.27) |
| # Life Regeneration per second (`stat_3325883026`) | Life | 7 (9%) | 18 (23%) | 24.6 / 24.7 | -0.87 | -2.00 → **-2.36** (-0.36) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Physical | 0.00 | -1.06 | **-0.53** | -0.53 |
| Elemental | 0.00 | 0.55 | **0.28** | +0.28 |
| Resistance | 3.00 | 0.54 | **3.27** | +0.27 |
| Defences | 2.00 | 0.46 | **2.23** | +0.23 |
| Critical | -1.00 | -0.43 | **-1.22** | -0.22 |
| Attribute | 2.00 | -0.40 | **1.80** | -0.20 |
| Spirit | 0.00 | 0.40 | **0.20** | +0.20 |
| Life | 2.00 | -0.23 | **1.88** | -0.12 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Damage+Life` | Synergie (+) | 20 (26%) | 17 (21%) | +0.24 | **+0.07** |
| `Attribute+Spirit` | Anti-synergie (-) | 4 (5%) | 10 (13%) | -0.48 | **-0.10** |
| `Damage+Spirit` | Anti-synergie (-) | 7 (9%) | 8 (10%) | -0.42 | **-0.09** |

## armour.helmet

Échantillon retenu : **77H [37C+40P] / 80L** (hits: 20000H / 10000L) — `minSupport=6`, 26 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to maximum Energy Shield (Local) (`stat_4052037485`) | Defences | 36 (47%) | 12 (15%) | 63.5 / 36.5 | +1.73 | 0.50 → **0.80** (+0.30) |
| #% increased Evasion and Energy Shield (`stat_1999113824`) | Defences | 7 (9%) | 4 (5%) | 92.0 / 38.5 | +1.25 | 0.00 → **0.29** (+0.29) |
| #% increased Armour (Local) (`stat_1062208444`) | Defences | 16 (21%) | 11 (14%) | 95.0 / 40.0 | +1.22 | 0.00 → **0.34** (+0.34) |
| #% of Armour also applies to Elemental Damage (`stat_3362812763`) | Defences, Elemental, Damage | 10 (13%) | 3 (4%) | 40.0 / 35.0 | +1.04 | 0.00 → **0.32** (+0.32) |
| #% increased Energy Shield (`stat_4015621042`) | Defences | 36 (47%) | 23 (29%) | 93.5 / 56.0 | +1.03 | 0.50 → **0.79** (+0.29) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # Life Regeneration per second (`stat_3325883026`) | Life | 1 (1%) | 15 (19%) | — | -1.70 | -2.00 → **-2.36** (-0.36) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Damage | 0.00 | 0.89 | **0.44** | +0.44 |
| Defences | 2.00 | 0.80 | **2.40** | +0.40 |
| Critical | -1.00 | 0.57 | **-0.72** | +0.28 |
| Elemental | 0.00 | 0.32 | **0.16** | +0.16 |
| Attack | 0.00 | -0.31 | **-0.15** | -0.15 |
| Minion | -2.00 | 0.30 | **-1.85** | +0.15 |
| Resistance | 3.00 | 0.29 | **3.14** | +0.14 |
| Attribute | 2.00 | -0.26 | **1.87** | -0.13 |
| Life | 2.00 | -0.16 | **1.92** | -0.08 |
| Mana | -1.00 | -0.10 | **-1.05** | -0.05 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Attribute+Rarity` | Anti-synergie (-) | 7 (9%) | 13 (16%) | -0.28 | **-0.07** |

## armour.boots

Échantillon retenu : **76H [36C+40P] / 80L** (hits: 20000H / 10000L) — `minSupport=6`, 30 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Grants Skill: Decompose (`stat_3945050822`) | — | 9 (12%) | 0 (0%) | — | +1.55 | 0.00 → **0.53** (+0.53) |
| #% of Armour also applies to Elemental Damage (`stat_3362812763`) | Defences, Elemental, Damage | 15 (20%) | 3 (4%) | 36.0 / 32.0 | +1.44 | 0.00 → **0.32** (+0.32) |
| # to Armour (Local) (`stat_3484657501`) | Defences | 13 (17%) | 3 (4%) | 130.0 / 106.0 | +1.37 | 0.00 → **0.35** (+0.35) |
| Cannot be Frozen (`stat_876831634`) | — | 7 (9%) | 0 (0%) | — | +1.33 | 0.00 → **0.45** (+0.45) |
| #% increased Armour (Local) (`stat_1062208444`) | Defences | 18 (24%) | 6 (8%) | 76.5 / 85.0 | +1.06 | 0.00 → **0.34** (+0.34) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # Life Regeneration per second (`stat_3325883026`) | Life | 4 (5%) | 15 (19%) | 16.6 / 16.0 | -1.03 | -2.00 → **-2.36** (-0.36) |
| #% reduced Freeze Duration on you (`stat_2160282525`) | — | 2 (3%) | 9 (11%) | — | -0.96 | 0.00 → **-0.33** (-0.33) |
| #% reduced Shock duration on you (`stat_99927264`) | — | 2 (3%) | 8 (10%) | — | -0.86 | 0.00 → **-0.29** (-0.29) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Damage | 0.00 | 1.22 | **0.61** | +0.61 |
| Mana | -1.00 | -1.01 | **-1.51** | -0.51 |
| Defences | 2.00 | 0.53 | **2.27** | +0.27 |
| Elemental | 0.00 | 0.50 | **0.25** | +0.25 |
| Speed | 3.00 | 0.50 | **3.25** | +0.25 |
| Resistance | 2.00 | 0.45 | **2.23** | +0.23 |
| Life | 2.00 | -0.21 | **1.89** | -0.11 |
| Attribute | 1.00 | -0.10 | **0.95** | -0.05 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Damage+Elemental` | Synergie (+) | 15 (20%) | 1 (1%) | +0.38 | **+0.09** |
| `Life+Mana` | Anti-synergie (-) | 2 (3%) | 18 (23%) | -0.38 | **-0.10** |
| `Life+Rarity` | Anti-synergie (-) | 9 (12%) | 13 (16%) | -0.30 | **-0.08** |

## armour.gloves

Échantillon retenu : **73H [33C+40P] / 80L** (hits: 20000H / 10000L) — `minSupport=6`, 34 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Melee Skills (`stat_9187492`) | Gem, Attack | 16 (22%) | 0 (0%) | — | +2.14 | 3.00 → **3.37** (+0.36) |
| #% increased Energy Shield (`stat_4015621042`) | Defences | 15 (21%) | 6 (8%) | 91.0 / 46.5 | +1.54 | 0.50 → **0.79** (+0.29) |
| # to Armour (Local) (`stat_3484657501`) | Defences | 9 (12%) | 4 (5%) | 157.0 / 71.0 | +1.44 | 0.00 → **0.35** (+0.35) |
| # to maximum Energy Shield (Local) (`stat_4052037485`) | Defences | 15 (21%) | 6 (8%) | 42.0 / 30.0 | +1.22 | 0.50 → **0.80** (+0.30) |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 15 (21%) | 7 (9%) | 21.0 / 16.0 | +1.04 | 0.00 → **0.29** (+0.29) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Gain # Life per Enemy Hit with Attacks (`stat_2797971005`) | Life, Attack | 0 (0%) | 11 (14%) | — | -1.68 | 0.00 → **-0.57** (-0.57) |
| Leech #% of Physical Attack Damage as Life (`stat_2557965901`) | Life, Attack, Physical, Damage | 5 (7%) | 14 (18%) | 9.0 / 9.1 | -0.81 | 0.00 → **-0.24** (-0.24) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 1.82 | **0.91** | +0.91 |
| Rarity | 0.00 | 0.70 | **0.35** | +0.35 |
| Speed | 2.00 | 0.54 | **2.27** | +0.27 |
| Defences | 1.00 | 0.47 | **1.23** | +0.23 |
| Critical | 2.00 | 0.39 | **2.19** | +0.20 |
| Elemental | 2.00 | 0.36 | **2.18** | +0.18 |
| Resistance | 1.00 | 0.35 | **1.18** | +0.18 |
| Attack | 3.00 | 0.27 | **3.13** | +0.14 |
| Damage | 3.00 | 0.26 | **3.13** | +0.13 |
| Mana | -1.00 | -0.18 | **-1.09** | -0.09 |
| Life | 1.00 | -0.17 | **0.91** | -0.09 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Critical+Life` | Synergie (+) | 6 (8%) | 3 (4%) | +0.39 | **+0.07** |

## armour.shield

Échantillon retenu : **74H [34C+40P] / 80L** (hits: 12151H / 6535L) — `minSupport=6`, 33 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Spell Skills (`stat_124131830`) | Gem, Caster | 18 (24%) | 0 (0%) | — | +2.25 | 0.00 → **0.61** (+0.61) |
| Gain #% of Elemental Damage as Extra Cold Damage (`stat_1158842087`) | Elemental, Damage | 8 (11%) | 0 (0%) | — | +1.46 | 0.00 → **0.68** (+0.68) |
| # to Armour (Local) (`stat_3484657501`) | Defences | 28 (38%) | 16 (20%) | 237.5 / 110.0 | +1.41 | 0.00 → **0.35** (+0.35) |
| #% additional Physical Damage Reduction (`stat_3771516363`) | Physical, Damage | 10 (14%) | 2 (3%) | — | +1.15 | 0.00 → **0.39** (+0.39) |
| #% increased Armour (Local) (`stat_1062208444`) | Defences | 20 (27%) | 11 (14%) | 99.5 / 63.0 | +1.11 | 0.00 → **0.34** (+0.34) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to # Physical Thorns damage (`stat_2881298780`) | Physical, Damage | 1 (1%) | 13 (16%) | — | -1.53 | 0.00 → **-0.27** (-0.27) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 1.91 | **0.96** | +0.96 |
| Caster | 0.00 | 0.99 | **0.49** | +0.49 |
| Speed | 0.00 | 0.92 | **0.46** | +0.46 |
| Defences | 3.00 | 0.49 | **3.24** | +0.24 |
| Critical | -1.00 | 0.49 | **-0.76** | +0.24 |
| Life | 2.00 | -0.40 | **1.80** | -0.20 |
| Damage | 0.00 | 0.31 | **0.15** | +0.15 |
| Mana | 1.00 | 0.22 | **1.11** | +0.11 |
| Resistance | 3.00 | 0.10 | **3.05** | +0.05 |
| Attribute | 2.00 | 0.05 | **2.02** | +0.03 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Damage+Physical` | Synergie (+) | 6 (8%) | 3 (4%) | +0.46 | **+0.08** |
| `Caster+Speed` | Synergie (+) | 17 (23%) | 2 (3%) | +0.30 | **+0.07** |
| `Gem+Speed` | Synergie (+) | 12 (16%) | 0 (0%) | +0.36 | **+0.07** |

## armour.focus

Échantillon retenu : **72H [32C+40P] / 80L** (hits: 5835H / 2667L) — `minSupport=6`, 18 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Spell Skills (`stat_124131830`) | Gem, Caster | 35 (49%) | 1 (1%) | — | +2.72 | 0.00 → **0.61** (+0.61) |
| Gain #% of Elemental Damage as Extra Cold Damage (`stat_1158842087`) | Elemental, Damage | 15 (21%) | 0 (0%) | — | +2.08 | 0.00 → **0.68** (+0.68) |
| # to Level of all Minion Skills (`stat_2162097452`) | Gem, Minion | 8 (11%) | 0 (0%) | — | +1.48 | 0.00 → **0.47** (+0.47) |
| #% increased Cast Speed (`stat_2891184298`) | Speed, Caster | 45 (63%) | 31 (39%) | 26.0 / 22.0 | +0.71 | 0.00 → **0.28** (+0.28) |
| #% more Spell Damage (`stat_2886964002`) | Caster, Damage | 17 (24%) | 11 (14%) | 19.0 / 16.0 | +0.70 | 0.00 → **0.34** (+0.34) |

_Aucune stat dévalorisée (score < 0)._

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 2.12 | **1.06** | +1.06 |
| Minion | -2.00 | 1.26 | **-1.37** | +0.63 |
| Caster | 3.00 | 0.97 | **3.49** | +0.49 |
| Damage | 0.00 | 0.85 | **0.42** | +0.42 |
| Speed | 0.00 | 0.60 | **0.30** | +0.30 |
| Critical | 3.00 | 0.51 | **3.25** | +0.25 |
| Defences | 1.00 | 0.43 | **1.22** | +0.21 |
| Mana | -1.00 | -0.35 | **-1.18** | -0.18 |
| Elemental | 2.00 | 0.09 | **2.05** | +0.05 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Critical+Speed` | Synergie (+) | 15 (21%) | 3 (4%) | +0.60 | **+0.14** |
| `Caster+Critical` | Synergie (+) | 19 (26%) | 5 (6%) | +0.43 | **+0.12** |
| `Caster+Damage` | Synergie (+) | 31 (43%) | 7 (9%) | +0.29 | **+0.09** |
| `Attribute+Resistance` | Anti-synergie (-) | 12 (17%) | 23 (29%) | -0.25 | **-0.07** |

## armour.quiver

Échantillon retenu : **72H [32C+40P] / 80L** (hits: 16387H / 3082L) — `minSupport=6`, 19 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Projectile Skills (`stat_1202301673`) | Gem, Attack | 33 (46%) | 5 (6%) | 1.0 / 1.0 | +1.91 | 3.00 → **3.36** (+0.36) |
| #% increased Critical Damage Bonus for Attack Damage (`stat_3714003708`) | Critical, Attack, Damage | 29 (40%) | 22 (28%) | 32.0 / 26.0 | +0.61 | 0.00 → **0.21** (+0.21) |
| #% increased Critical Hit Chance for Attacks (`stat_2194114101`) | Critical, Attack | 38 (53%) | 29 (36%) | 28.5 / 24.0 | +0.59 | 0.00 → **0.20** (+0.20) |
| Adds # to # Fire damage to Attacks (`stat_1573130764`) | Attack, Elemental, Damage | 32 (44%) | 28 (35%) | 25.8 / 18.5 | +0.58 | 0.00 → **0.26** (+0.26) |
| #% increased Attack Speed (`stat_681332047`) | Speed, Attack | 43 (60%) | 40 (50%) | 14.0 / 9.5 | +0.57 | 0.00 → **0.20** (+0.20) |

_Aucune stat dévalorisée (score < 0)._

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 1.62 | **0.81** | +0.81 |
| Life | 2.00 | -1.04 | **1.48** | -0.52 |
| Critical | 3.00 | 0.51 | **3.25** | +0.26 |
| Speed | 2.00 | 0.48 | **2.24** | +0.24 |
| Mana | -1.00 | -0.42 | **-1.21** | -0.21 |
| Attack | 2.00 | 0.37 | **2.18** | +0.18 |
| Elemental | 2.00 | 0.30 | **2.15** | +0.15 |
| Damage | 3.00 | 0.24 | **3.12** | +0.12 |

## accessory.amulet

Échantillon retenu : **72H [32C+40P] / 80L** (hits: 20000H / 10000L) — `minSupport=6`, 32 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Melee Skills (`stat_9187492`) | Gem, Attack | 19 (26%) | 1 (1%) | — | +2.04 | 3.00 → **3.37** (+0.36) |
| # to Spirit (`stat_3981240776`) | Spirit | 27 (38%) | 17 (21%) | 39.0 / 13.0 | +1.64 | 3.00 → **3.34** (+0.34) |
| # to Level of all Projectile Skills (`stat_1202301673`) | Gem, Attack | 14 (19%) | 2 (3%) | — | +1.50 | 3.00 → **3.36** (+0.36) |
| #% increased Global Armour, Evasion and Energy Shield (`stat_1177404658`) | Defences | 8 (11%) | 0 (0%) | — | +1.48 | 0.00 → **0.50** (+0.50) |
| #% to Maximum Quality (`stat_2039822488`) | — | 7 (10%) | 0 (0%) | — | +1.37 | 0.00 → **0.32** (+0.32) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% of Damage taken Recouped as Life (`stat_1444556985`) | Life | 2 (3%) | 9 (11%) | — | -0.93 | 0.00 → **-0.32** (-0.32) |
| # Life Regeneration per second (`stat_3325883026`) | Life | 9 (13%) | 20 (25%) | 12.9 / 8.3 | -0.28 | -2.00 → **-2.36** (-0.36) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Spirit | 0.00 | 1.40 | **0.70** | +0.70 |
| Gem | 3.00 | 1.20 | **3.60** | +0.60 |
| Attack | 0.00 | 1.04 | **0.52** | +0.52 |
| Minion | 0.00 | 0.50 | **0.25** | +0.25 |
| Defences | 2.00 | 0.48 | **2.24** | +0.24 |
| Speed | 0.00 | -0.33 | **-0.17** | -0.17 |
| Damage | 3.00 | -0.21 | **2.89** | -0.11 |
| Critical | 2.00 | 0.15 | **2.07** | +0.07 |
| Attribute | 1.00 | -0.07 | **0.96** | -0.04 |
| Resistance | 2.00 | 0.01 | **2.01** | +0.01 |
| Mana | -1.00 | -0.00 | **-1.00** | +0.00 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Caster+Damage` | Synergie (+) | 7 (10%) | 4 (5%) | +0.92 | **+0.17** |
| `Caster+Spirit` | Synergie (+) | 11 (15%) | 3 (4%) | +0.73 | **+0.16** |
| `Damage+Spirit` | Synergie (+) | 8 (11%) | 3 (4%) | +0.63 | **+0.12** |
| `Attribute+Spirit` | Anti-synergie (-) | 11 (15%) | 15 (19%) | -0.32 | **-0.09** |
| `Elemental+Minion` | Anti-synergie (-) | 3 (4%) | 6 (8%) | -0.48 | **-0.08** |

## accessory.ring

Échantillon retenu : **74H [34C+40P] / 80L** (hits: 20000H / 10000L) — `minSupport=6`, 29 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Adds # to # Fire damage to Attacks (`stat_1573130764`) | Attack, Elemental, Damage | 19 (26%) | 9 (11%) | 24.5 / 13.5 | +1.37 | 0.00 → **0.26** (+0.26) |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 19 (26%) | 14 (18%) | 16.0 / 10.0 | +0.83 | 0.00 → **0.29** (+0.29) |
| #% increased Cast Speed (`stat_2891184298`) | Speed, Caster | 14 (19%) | 10 (13%) | 17.5 / 11.5 | +0.79 | 0.00 → **0.28** (+0.28) |
| #% increased Rarity of Items found (`stat_3917489142`) | Rarity | 37 (50%) | 28 (35%) | 16.0 / 14.0 | +0.53 | 2.00 → **2.14** (+0.14) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # Life Regeneration per second (`stat_3325883026`) | Life | 2 (3%) | 16 (20%) | — | -1.50 | -2.00 → **-2.36** (-0.36) |
| # to Evasion Rating (`stat_2144192055`) | Defences | 7 (9%) | 20 (25%) | 198.0 / 149.0 | -0.66 | 0.00 → **-0.23** (-0.23) |
| Leech #% of Physical Attack Damage as Life (`stat_2557965901`) | Life, Attack, Physical, Damage | 3 (4%) | 7 (9%) | 7.2 / 6.8 | -0.47 | 0.00 → **-0.24** (-0.24) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Speed | 1.00 | 0.67 | **1.34** | +0.34 |
| Caster | 0.00 | 0.67 | **0.34** | +0.34 |
| Defences | 0.00 | -0.56 | **-0.28** | -0.28 |
| Attack | 0.00 | 0.53 | **0.27** | +0.27 |
| Physical | 0.00 | 0.46 | **0.23** | +0.23 |
| Rarity | 0.00 | 0.45 | **0.23** | +0.23 |
| Mana | -1.00 | -0.42 | **-1.21** | -0.21 |
| Damage | 2.00 | 0.37 | **2.19** | +0.19 |
| Resistance | 3.00 | 0.34 | **3.17** | +0.17 |
| Elemental | 0.00 | 0.31 | **0.15** | +0.15 |
| Life | 3.00 | 0.13 | **3.06** | +0.07 |
| Attribute | 2.00 | 0.05 | **2.02** | +0.03 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Mana+Physical` | Anti-synergie (-) | 7 (9%) | 27 (34%) | -0.55 | **-0.16** |
| `Physical+Speed` | Anti-synergie (-) | 3 (4%) | 5 (6%) | -0.70 | **-0.11** |

## accessory.belt

Échantillon retenu : **74H [34C+40P] / 80L** (hits: 18982H / 6207L) — `minSupport=6`, 29 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 18 (24%) | 4 (5%) | 21.0 / 9.0 | +2.16 | 0.00 → **0.29** (+0.29) |
| Minions' Strikes have Melee Splash (`stat_3249412463`) | Minion, Attack | 14 (19%) | 0 (0%) | — | +1.99 | 0.00 → **0.68** (+0.68) |
| #% increased Explicit Resistance Modifier magnitudes (`stat_1972391381`) | Resistance | 11 (15%) | 0 (0%) | — | +1.75 | 0.00 → **0.60** (+0.60) |
| Minions deal #% increased Damage with Command Skills (`stat_3742865955`) | Minion, Damage | 9 (12%) | 2 (3%) | — | +1.05 | 0.00 → **0.36** (+0.36) |
| # to Armour (`stat_809229260`) | Defences | 47 (64%) | 37 (46%) | 228.0 / 174.0 | +0.62 | 0.00 → **0.21** (+0.21) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # Life Regeneration per second (`stat_3325883026`) | Life | 2 (3%) | 18 (23%) | — | -1.62 | -2.00 → **-2.36** (-0.36) |
| #% increased Flask Charges gained (`stat_1836676211`) | Flask, Charges | 6 (8%) | 22 (28%) | 24.5 / 24.0 | -1.14 | 0.00 → **-0.39** (-0.39) |
| # to # Physical Thorns damage (`stat_2881298780`) | Physical, Damage | 10 (14%) | 20 (25%) | 95.3 / 65.0 | -0.26 | 0.00 → **-0.27** (-0.27) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Attack | 0.00 | 1.69 | **0.84** | +0.84 |
| Minion | -2.00 | 1.07 | **-1.47** | +0.54 |
| Resistance | 3.00 | 0.77 | **3.38** | +0.38 |
| Elemental | 0.00 | 0.60 | **0.30** | +0.30 |
| Charges | 0.00 | -0.51 | **-0.25** | -0.25 |
| Charm | 0.00 | -0.41 | **-0.21** | -0.21 |
| Life | 2.00 | 0.37 | **2.18** | +0.18 |
| Mana | -1.00 | -0.15 | **-1.07** | -0.07 |
| Attribute | 2.00 | -0.06 | **1.97** | -0.03 |
| Defences | 2.00 | 0.06 | **2.03** | +0.03 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Attack+Damage` | Synergie (+) | 8 (11%) | 0 (0%) | +0.55 | **+0.09** |
| `Damage+Recovery` | Anti-synergie (-) | 5 (7%) | 13 (16%) | -0.57 | **-0.14** |
| `Charges+Physical` | Anti-synergie (-) | 1 (1%) | 10 (13%) | -0.65 | **-0.12** |

## jewel

Échantillon retenu : **68H [28C+40P] / 80L** (hits: 20000H / 10000L) — `minSupport=5`, 36 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Recover #% of maximum Mana on Kill (Jewel) (`stat_1604736568`) | Mana | 9 (13%) | 0 (0%) | — | +1.63 | 2.00 → **2.55** (+0.55) |
| #% increased Elemental Damage (`stat_3141070085`) | Elemental, Damage | 13 (19%) | 2 (3%) | — | +1.47 | 0.00 → **0.50** (+0.50) |
| #% increased Attack Damage (`stat_2843214518`) | Attack, Damage | 10 (15%) | 3 (4%) | 9.5 / 9.0 | +1.07 | 0.00 → **0.36** (+0.36) |
| Recover #% of maximum Life on Kill (`stat_2023107756`) | Life | 6 (9%) | 4 (5%) | 2.0 / 1.0 | +1.06 | 2.00 → **2.36** (+0.36) |
| #% increased Critical Damage Bonus (`stat_3556824919`) | Critical, Damage | 23 (34%) | 11 (14%) | 17.0 / 15.0 | +1.03 | 0.00 → **0.27** (+0.27) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Stun Buildup with Maces (`stat_872504239`) | — | 0 (0%) | 7 (9%) | — | -1.27 | 0.00 → **-0.43** (-0.43) |
| #% increased Flask Effect Duration (`stat_3741323227`) | Flask | 0 (0%) | 6 (8%) | — | -1.15 | 0.00 → **-0.39** (-0.39) |
| Gain # Rage when Hit by an Enemy (`stat_3292710273`) | — | 0 (0%) | 5 (6%) | — | -1.02 | 0.00 → **-0.35** (-0.35) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Mana | -1.00 | 1.38 | **-0.31** | +0.69 |
| Flask | 0.00 | -0.98 | **-0.49** | -0.49 |
| Caster | 1.50 | 0.91 | **1.95** | +0.45 |
| Speed | 1.00 | 0.76 | **1.38** | +0.38 |
| Elemental | 1.50 | 0.63 | **1.81** | +0.32 |
| Critical | 3.00 | 0.59 | **3.29** | +0.29 |
| Minion | -1.00 | -0.48 | **-1.24** | -0.24 |
| Damage | 3.00 | 0.46 | **3.23** | +0.23 |
| Recovery | 0.00 | -0.37 | **-0.19** | -0.19 |
| Defences | 1.50 | 0.37 | **1.68** | +0.18 |
| Attack | 1.00 | 0.35 | **1.17** | +0.17 |
| Physical | 1.50 | -0.33 | **1.33** | -0.17 |
| Aura | 1.50 | -0.17 | **1.41** | -0.09 |
| Life | 2.00 | 0.07 | **2.04** | +0.04 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Critical+Life` | Anti-synergie (-) | 5 (7%) | 9 (11%) | -0.47 | **-0.10** |

## flask.life

Échantillon retenu : **80H / 80L** (hits: 572H / 6191L) — `minSupport=6`, 12 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% of Recovery applied Instantly (`stat_2503377690`) | Flask, Recovery | 29 (36%) | 8 (10%) | 28.0 / 23.5 | +1.46 | 2.50 → **2.85** (+0.35) |
| #% increased maximum Charges (`stat_1366840608`) | Flask, Charges | 21 (26%) | 14 (18%) | 58.0 / 34.5 | +0.91 | 1.00 → **1.19** (+0.19) |
| #% increased Charges gained (`stat_3196823591`) | Flask, Charges | 14 (18%) | 13 (16%) | 54.0 / 33.0 | +0.54 | 2.00 → **2.08** (+0.08) |
| Instant Recovery (`stat_1526933524`) | Flask, Recovery | 5 (6%) | 2 (3%) | — | +0.52 | 3.00 → **3.18** (+0.18) |
| #% increased Charges per use (`stat_388617051`) | Flask, Charges | 20 (25%) | 13 (16%) | — | +0.44 | 2.00 → **2.13** (+0.13) |

_Aucune stat dévalorisée (score < 0)._

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Flask | 3.00 | 0.35 | **3.17** | +0.17 |
| Speed | 2.00 | -0.34 | **1.83** | -0.17 |
| Charges | 3.00 | 0.32 | **3.16** | +0.16 |
| Recovery | 3.00 | 0.30 | **3.15** | +0.15 |
| Life | 2.00 | 0.12 | **2.06** | +0.06 |

## flask.mana

Échantillon retenu : **80H / 80L** (hits: 393H / 5249L) — `minSupport=6`, 12 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Amount Recovered (`stat_700317374`) | Flask, Recovery | 41 (51%) | 13 (16%) | 69.5 / 53.0 | +1.50 | 2.00 → **2.25** (+0.25) |
| #% of Recovery applied Instantly (`stat_2503377690`) | Flask, Recovery | 20 (25%) | 13 (16%) | 30.0 / 27.0 | +0.54 | 2.50 → **2.85** (+0.35) |
| Instant Recovery (`stat_1526933524`) | Flask, Recovery | 5 (6%) | 2 (3%) | — | +0.52 | 3.00 → **3.18** (+0.18) |
| Gains # Charges per Second (`stat_1873752457`) | Flask, Charges | 16 (20%) | 11 (14%) | 0.3 / 0.3 | +0.37 | 2.50 → **2.55** (+0.05) |
| #% increased Charges per use (`stat_388617051`) | Flask, Charges | 13 (16%) | 9 (11%) | — | +0.34 | 2.00 → **2.13** (+0.13) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Removes #% of Mana Recovered from Life when used (`stat_959641748`) | Recovery, Life, Mana | 4 (5%) | 16 (20%) | 15.0 / 15.0 | -1.18 | 0.00 → **-0.40** (-0.40) |
| #% increased Mana Recovered (`stat_1811130680`) | Recovery, Mana | 4 (5%) | 16 (20%) | 91.0 / 83.0 | -1.09 | 0.00 → **-0.37** (-0.37) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Life | 0.00 | -1.00 | **-0.50** | -0.50 |
| Speed | 2.00 | -0.76 | **1.62** | -0.38 |
| Mana | 2.00 | -0.66 | **1.67** | -0.33 |
| Flask | 3.00 | 0.41 | **3.20** | +0.20 |
| Charges | 3.00 | 0.23 | **3.12** | +0.12 |
| Recovery | 3.00 | 0.19 | **3.10** | +0.10 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Mana+Recovery` | Anti-synergie (-) | 4 (5%) | 16 (20%) | -0.65 | **-0.16** |

## flask.charm

Échantillon retenu : **80H / 80L** (hits: 1323H / 6694L) — `minSupport=6`, 15 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Also grants # Guard (`stat_2676834156`) | — | 20 (25%) | 5 (6%) | 223.5 / 63.0 | +2.44 | 0.00 → **0.83** (+0.83) |
| #% increased Rarity of Items found (`stat_3917489142`) | Rarity | 9 (11%) | 0 (0%) | — | +1.51 | 2.00 → **2.14** (+0.14) |
| Recover # Life when Used (`stat_2365392475`) | Life | 17 (21%) | 11 (14%) | 200.0 / 76.0 | +1.34 | 0.00 → **0.46** (+0.46) |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 6 (8%) | 0 (0%) | — | +1.18 | 0.00 → **0.29** (+0.29) |
| Recover # Mana when Used (`stat_1120862500`) | Mana | 16 (20%) | 17 (21%) | 173.5 / 47.0 | +1.16 | 0.00 → **0.40** (+0.40) |

_Aucune stat dévalorisée (score < 0)._

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Rarity | 3.00 | 1.28 | **3.64** | +0.64 |
| Life | 2.00 | 1.14 | **2.57** | +0.57 |
| Mana | 1.00 | 0.99 | **1.49** | +0.49 |
| Charm | 3.00 | 0.72 | **3.36** | +0.36 |
| Elemental | 0.00 | -0.60 | **-0.30** | -0.30 |
| Resistance | 2.00 | -0.36 | **1.82** | -0.18 |
| Flask | 1.00 | 0.36 | **1.18** | +0.18 |
| Charges | 0.00 | 0.36 | **0.18** | +0.18 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Mana+Resistance` | Anti-synergie (-) | 2 (3%) | 7 (9%) | -0.46 | **-0.08** |

## map.tablet

Échantillon retenu : **80H / 80L** (hits: 10000H / 549L) — `minSupport=4`, 21 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Quantity of Waystones found in Map (`stat_2777224821`) | Drop, Quantity | 9 (11%) | 2 (3%) | — | +0.99 | 0.00 → **0.34** (+0.34) |
| #% increased Experience gain in Map (`stat_57434274`) | — | 9 (11%) | 3 (4%) | 16.0 / 14.0 | +0.92 | 0.00 → **0.31** (+0.31) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Map contains #% increased number of Runic Monster Markers (`stat_1640965354`) | Expedition | 0 (0%) | 33 (41%) | — | -2.85 | 0.00 → **-0.80** (-0.80) |
| #% increased Expedition Explosive Area of Effect in Map (`stat_3039133122`) | Expedition | 0 (0%) | 27 (34%) | — | -2.63 | 0.00 → **-0.80** (-0.80) |
| Monsters from Verisium Remnants drop #% increased Verisium (`stat_3520418269`) | — | 0 (0%) | 26 (33%) | — | -2.58 | 0.00 → **-0.80** (-0.80) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Expedition | 2.00 | -2.20 | **0.90** | -1.10 |
| Drop | 3.00 | 0.84 | **3.42** | +0.42 |
| Quantity | 3.00 | 0.84 | **3.42** | +0.42 |
| Spirit | 0.00 | -0.76 | **-0.38** | -0.38 |
| Rarity | 3.00 | 0.26 | **3.13** | +0.13 |

## sanctum.relic

Échantillon retenu : **80H / 80L** (hits: 1232H / 4209L) — `minSupport=4`, 27 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% to Honour Resistance (`stat_2287831219`) | Sanctum, Resistance | 44 (55%) | 0 (0%) | — | +3.19 | 2.50 → **3.58** (+1.08) |
| #% increased maximum Honour (`stat_3970123360`) | Sanctum, Life | 18 (23%) | 8 (10%) | 25.5 / 15.0 | +1.27 | 1.50 → **1.93** (+0.43) |
| #% increased Merchant Prices (`stat_3096446459`) | Sanctum | 4 (5%) | 0 (0%) | — | +0.89 | 0.00 → **0.30** (+0.30) |
| #% to Maximum Honour Resistance (`stat_3096543632`) | Sanctum, Resistance | 4 (5%) | 4 (5%) | 5.0 / 2.0 | +0.86 | 3.00 → **3.29** (+0.29) |
| Rare Monsters deal #% increased Damage (`stat_199414195`) | Damage | 4 (5%) | 1 (1%) | — | +0.60 | 0.00 → **0.20** (+0.20) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Monsters have #% chance to drop double Sacred Water (`stat_231205265`) | Sanctum | 1 (1%) | 10 (13%) | — | -1.32 | 0.00 → **-0.45** (-0.45) |
| #% increased quantity of Keys dropped by Monsters (`stat_729354668`) | — | 1 (1%) | 9 (11%) | — | -1.23 | 0.00 → **-0.42** (-0.42) |
| Gain # Sacred Water when you complete a Room (`stat_4057192895`) | Sanctum | 0 (0%) | 5 (6%) | — | -1.04 | 0.00 → **-0.35** (-0.35) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Resistance | 3.00 | 2.40 | **4.00** | +1.00 |
| Sanctum | 3.00 | 0.91 | **3.45** | +0.45 |
| Life | 2.00 | 0.75 | **2.38** | +0.38 |
| Speed | 2.00 | -0.54 | **1.73** | -0.27 |
| Attack | 0.00 | -0.51 | **-0.26** | -0.26 |
| Defences | 2.00 | -0.33 | **1.84** | -0.16 |

## Waystones T15–T16 (`map.waystone`)

Échantillon : **80** high-tier (9031 hits) vs **80** low-tier (8970 hits).

| Propriété Waystone | Moy. High | Moy. Low | Présence High | Présence Low | Lift | Poids calibré |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Corrupted | 71% | 28% | 71% | 28% | +0.80 | **0.36** |
| Monster Effectiveness % | 27.1 | 17.6 | 69% | 57% | +0.33 | **0.15** |
| Rare Monsters / Monster Rarity % | 31.0 | 23.0 | 61% | 50% | +0.30 | **0.14** |
| Waystone Drop Chance % | 87.3 | 63.3 | 99% | 90% | +0.23 | **0.10** |
| Item Rarity % | 29.8 | 22.1 | 81% | 74% | +0.21 | **0.10** |
| Pack Size % | 16.6 | 13.7 | 81% | 73% | +0.17 | **0.08** |
| Monster Level | 79.2 | 79.0 | 100% | 90% | +0.10 | **0.04** |
| Item Quantity % | 0.0 | 0.0 | 0% | 0% | +0.00 | **0.00** |
| Delirium % | 0.0 | 0.0 | 0% | 0% | +0.00 | **0.00** |
| Revives Available | 0.7 | 1.8 | 100% | 90% | -0.72 | **-0.33** |
