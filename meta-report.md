# Rapport de calibration méta PoE2 — Conquerors of Wraeclast

- **Généré le** : `2026-12-15T02:41:40.180Z`
- **Paramètres** : `alpha=0.4`, `minSupport=6` (adaptatif `max(5, round(8%))`), `epsilon=0.05`, max 1 item/vendeur
- **Fenêtres prix** : Haut de gamme `>= 3 div` vs Bas de gamme `1–5 ex` (`securable`, `mirrored: false`, `1day/3days`, `indexed: desc`)
- **Échantillon effectif post-déduplication** : 1520 items haut de gamme, 1520 items bas de gamme (18 slots)

## Vue d’ensemble par slot

| Slot | Échantillon retenu (post-dédup) | minSup | Hits High | Hits Low | Stats | En hausse (↑) | En baisse (↓) |
| --- | --- | ---: | ---: | ---: | ---: | --- | --- |
| `weapon.crossbow` | 80H / 80L | 6 | 3372 | 777 | 33 | # to Level of all Attack Skills (+2.98) | Grants # Life per Enemy Hit (-1.34) |
| `accessory.amulet` | 80H / 80L | 6 | 10000 | 2986 | 34 | # to Level of all Melee Skills (+2.13) | #% increased maximum Mana (-0.89) |
| `weapon.bow` | 80H / 80L | 6 | 4729 | 905 | 29 | Companions have #% increased Attack Speed (+2.50) | Grants # Life per Enemy Hit (-0.57) |
| `weapon.wand` | 80H / 80L | 6 | 3360 | 1059 | 28 | # to Level of all Spell Skills (+1.39) | — |
| `weapon.staff` | 80H / 80L | 6 | 6267 | 1047 | 29 | # to Level of all Spell Skills (+2.38) | — |
| `weapon.sceptre` | 80H / 80L | 6 | 2958 | 751 | 21 | Allies in your Presence deal #% increased Damage (+1.68) | — |
| `armour.chest` | 80H / 80L | 6 | 10000 | 5467 | 29 | #% increased Armour (Local) (+2.42) | # to # Physical Thorns damage (-1.15) |
| `armour.helmet` | 80H / 80L | 6 | 10000 | 5754 | 26 | #% increased Energy Shield (+1.35) | # Life Regeneration per second (-0.73) |
| `armour.boots` | 80H / 80L | 6 | 10000 | 4206 | 28 | #% increased Evasion and Energy Shield (+1.78) | #% reduced Freeze Duration on you (-0.89) |
| `armour.gloves` | 80H / 80L | 6 | 10000 | 4189 | 33 | # to Level of all Melee Skills (+1.79) | Leech #% of Physical Attack Damage as Life (-0.98) |
| `armour.shield` | 80H / 80L | 6 | 1874 | 190 | 16 | # to Armour (Local) (+1.44) | # to # Physical Thorns damage (-0.08) |
| `armour.quiver` | 80H / 80L | 6 | 4874 | 1202 | 21 | # to Level of all Projectile Skills (+1.93) | — |
| `accessory.ring` | 80H / 80L | 6 | 10000 | 2651 | 28 | Adds # to # Cold damage to Attacks (+1.29) | Grants 1 additional Skill Slot (-0.78) |
| `accessory.belt` | 80H / 80L | 6 | 4639 | 1360 | 25 | #% increased Explicit Resistance Modifier magnitudes (+1.78) | # Life Regeneration per second (-1.36) |
| `jewel` | 80H / 80L | 6 | 6996 | 4201 | 28 | #% increased Attack Speed (+1.84) | #% increased Trap Damage (-1.01) |
| `map.tablet` | 80H / 80L | 4 | 10000 | 2181 | 18 | #% increased Experience gain in Map (+1.32) | Monsters from Verisium Remnants drop #% increased Verisium (-1.51) |
| `sanctum.relic` | 80H / 80L | 4 | 779 | 2281 | 23 | #% to Honour Resistance (+3.29) | Monsters have #% chance to drop double Sacred Water (-1.93) |
| `flask.charm` | 80H / 80L | 6 | 922 | 4084 | 14 | Recover # Mana when Used (+0.95) | — |

## weapon.crossbow

Échantillon retenu : **80H / 80L** (hits: 3372H / 777L) — `minSupport=6`, 33 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Attack Skills (`stat_3035140377`) | Gem, Attack | 37 (46%) | 0 (0%) | — | +2.98 | 0.00 → **0.92** (+0.92) |
| #% increased Physical Damage (`stat_1509134228`) | Physical, Damage | 53 (66%) | 33 (41%) | 103.0 / 55.0 | +1.14 | 0.00 → **0.51** (+0.51) |
| Adds # to # Fire Damage (`stat_709508406`) | Elemental, Damage | 38 (48%) | 35 (44%) | 137.3 / 53.5 | +0.98 | 0.00 → **0.25** (+0.25) |
| #% increased Cooldown Recovery Rate (`stat_1004011302`) | Recovery | 15 (19%) | 6 (8%) | 19.0 / 17.0 | +0.93 | 0.00 → **0.32** (+0.32) |
| Adds # to # Physical Damage (`stat_1940865751`) | Physical, Damage | 52 (65%) | 32 (40%) | 33.0 / 23.8 | +0.88 | 0.00 → **0.34** (+0.34) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Grants # Life per Enemy Hit (`stat_821021828`) | Life | 2 (3%) | 13 (16%) | — | -1.34 | 0.00 → **-0.32** (-0.32) |
| #% increased Cooldown Recovery Rate for Grenade Skills (`stat_1544773869`) | Recovery | 2 (3%) | 10 (13%) | — | -1.09 | 0.00 → **-0.37** (-0.37) |
| Cannot load or fire Ammunition (`stat_3663551379`) | Elemental | 2 (3%) | 10 (13%) | — | -1.09 | 0.00 → **-0.37** (-0.37) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 1.17 | **0.58** | +0.58 |
| Physical | 2.00 | 0.60 | **2.30** | +0.30 |
| Attack | 2.00 | 0.49 | **2.24** | +0.24 |
| Damage | 3.00 | 0.44 | **3.22** | +0.22 |
| Speed | 2.00 | 0.37 | **2.19** | +0.19 |
| Elemental | 2.00 | 0.27 | **2.14** | +0.14 |
| Mana | -1.00 | -0.16 | **-1.08** | -0.08 |
| Critical | 3.00 | -0.13 | **2.93** | -0.07 |
| Life | 1.00 | -0.04 | **0.98** | -0.02 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Attribute+Critical` | Synergie (+) | 8 (10%) | 6 (8%) | +0.62 | **+0.13** |
| `Attribute+Physical` | Synergie (+) | 20 (25%) | 14 (18%) | +0.34 | **+0.10** |
| `Attribute+Recovery` | Synergie (+) | 6 (8%) | 4 (5%) | +0.45 | **+0.08** |
| `Critical+Mana` | Anti-synergie (-) | 1 (1%) | 9 (11%) | -1.09 | **-0.20** |
| `Attribute+Life` | Anti-synergie (-) | 2 (3%) | 11 (14%) | -0.90 | **-0.19** |

## accessory.amulet

Échantillon retenu : **80H / 80L** (hits: 10000H / 2986L) — `minSupport=6`, 34 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Melee Skills (`stat_9187492`) | Gem, Attack | 17 (21%) | 0 (0%) | — | +2.13 | 3.00 → **3.67** (+0.67) |
| # to Spirit (`stat_3981240776`) | Spirit | 32 (40%) | 15 (19%) | 44.5 / 14.0 | +1.90 | 3.00 → **3.44** (+0.44) |
| # to Level of all Projectile Skills (`stat_1202301673`) | Gem, Attack | 14 (18%) | 1 (1%) | — | +1.64 | 3.00 → **3.23** (+0.23) |
| # to Level of all Spell Skills (`stat_124131830`) | Gem, Caster | 16 (20%) | 2 (3%) | — | +1.54 | 0.00 → **0.61** (+0.61) |
| # to Level of all Minion Skills (`stat_2162097452`) | Gem, Minion | 5 (6%) | 3 (4%) | 3.0 / 1.0 | +1.35 | 0.00 → **0.43** (+0.43) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased maximum Mana (`stat_2748665614`) | Mana | 1 (1%) | 6 (8%) | — | -0.89 | 0.00 → **-0.30** (-0.30) |
| # Life Regeneration per second (`stat_3325883026`) | Life | 13 (16%) | 23 (29%) | 13.3 / 9.5 | -0.28 | -2.00 → **-2.18** (-0.18) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Spirit | 0.00 | 1.62 | **0.81** | +0.81 |
| Gem | 3.00 | 1.24 | **3.62** | +0.62 |
| Attack | 0.00 | 1.19 | **0.59** | +0.59 |
| Minion | 0.00 | 1.15 | **0.57** | +0.57 |
| Defences | 2.00 | 0.57 | **2.29** | +0.28 |
| Critical | 2.00 | 0.55 | **2.27** | +0.28 |
| Life | 0.00 | 0.47 | **0.24** | +0.24 |
| Speed | 0.00 | -0.44 | **-0.22** | -0.22 |
| Rarity | 0.00 | 0.33 | **0.16** | +0.16 |
| Damage | 3.00 | 0.21 | **3.11** | +0.11 |
| Mana | -1.00 | -0.18 | **-1.09** | -0.09 |
| Resistance | 2.00 | 0.15 | **2.07** | +0.07 |
| Attribute | 1.00 | 0.01 | **1.01** | +0.01 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Rarity+Spirit` | Synergie (+) | 11 (14%) | 2 (3%) | +0.48 | **+0.10** |
| `Attribute+Critical` | Anti-synergie (-) | 6 (8%) | 8 (10%) | -0.52 | **-0.11** |
| `Caster+Rarity` | Anti-synergie (-) | 7 (9%) | 9 (11%) | -0.48 | **-0.11** |

## weapon.bow

Échantillon retenu : **80H / 80L** (hits: 4729H / 905L) — `minSupport=6`, 29 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Companions have #% increased Attack Speed (`stat_666077204`) | Speed, Attack | 24 (30%) | 0 (0%) | — | +2.50 | 0.00 → **0.85** (+0.85) |
| # to Level of all Attack Skills (`stat_3035140377`) | Gem, Attack | 15 (19%) | 0 (0%) | — | +2.00 | 0.00 → **0.92** (+0.92) |
| #% increased Physical Damage (`stat_1509134228`) | Physical, Damage | 67 (84%) | 28 (35%) | 120.0 / 50.5 | +1.83 | 0.00 → **0.51** (+0.51) |
| #% increased Attack Speed (Local) (`stat_210067635`) | Speed, Attack | 42 (53%) | 12 (15%) | 15.0 / 9.0 | +1.83 | 0.00 → **0.47** (+0.47) |
| Adds # to # Physical Damage (`stat_1940865751`) | Physical, Damage | 55 (69%) | 29 (36%) | 28.5 / 18.5 | +1.15 | 0.00 → **0.34** (+0.34) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Grants # Life per Enemy Hit (`stat_821021828`) | Life | 5 (6%) | 10 (13%) | 5.0 / 5.0 | -0.57 | 0.00 → **-0.32** (-0.32) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Speed | 2.00 | 1.73 | **2.87** | +0.87 |
| Physical | 2.00 | 0.86 | **2.43** | +0.43 |
| Attack | 2.00 | 0.65 | **2.33** | +0.33 |
| Damage | 3.00 | 0.47 | **3.23** | +0.23 |
| Gem | 0.00 | 0.40 | **0.20** | +0.20 |
| Critical | 3.00 | 0.31 | **3.15** | +0.15 |
| Life | 1.00 | -0.15 | **0.92** | -0.08 |
| Mana | -1.00 | -0.14 | **-1.07** | -0.07 |
| Elemental | 2.00 | 0.09 | **2.04** | +0.04 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Attribute+Critical` | Synergie (+) | 9 (11%) | 6 (8%) | +0.33 | **+0.07** |
| `Critical+Gem` | Anti-synergie (-) | 7 (9%) | 8 (10%) | -0.61 | **-0.14** |
| `Attribute+Mana` | Anti-synergie (-) | 4 (5%) | 9 (11%) | -0.52 | **-0.11** |

## weapon.wand

Échantillon retenu : **80H / 80L** (hits: 3360H / 1059L) — `minSupport=6`, 28 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Spell Skills (`stat_124131830`) | Gem, Caster | 18 (23%) | 6 (8%) | 3.0 / 2.0 | +1.39 | 0.00 → **0.61** (+0.61) |
| #% increased Freeze Buildup (`stat_473429811`) | — | 12 (15%) | 3 (4%) | 60.0 / 45.0 | +1.33 | 0.00 → **0.28** (+0.28) |
| # to Level of all Chaos Spell Skills (`stat_4226189338`) | Gem, Caster | 12 (15%) | 7 (9%) | 4.0 / 2.0 | +1.13 | 0.00 → **0.53** (+0.53) |
| #% increased Withered Magnitude (`stat_3973629633`) | — | 7 (9%) | 1 (1%) | — | +1.01 | 0.00 → **0.34** (+0.34) |
| #% more Spell Damage (`stat_2886964002`) | Caster, Damage | 33 (41%) | 31 (39%) | 43.0 / 23.0 | +0.66 | 0.00 → **0.32** (+0.32) |

_Aucune stat dévalorisée (score < 0)._

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Speed | 0.00 | 0.83 | **0.42** | +0.42 |
| Physical | 0.00 | 0.60 | **0.30** | +0.30 |
| Gem | 0.00 | 0.55 | **0.27** | +0.27 |
| Caster | 3.00 | 0.50 | **3.25** | +0.25 |
| Damage | 0.00 | 0.32 | **0.16** | +0.16 |
| Elemental | 2.00 | 0.29 | **2.15** | +0.14 |
| Life | 1.00 | 0.26 | **1.13** | +0.13 |
| Mana | -1.00 | -0.06 | **-1.03** | -0.03 |
| Critical | 3.00 | 0.00 | **3.00** | +0.00 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Critical+Life` | Synergie (+) | 9 (11%) | 5 (6%) | +0.43 | **+0.09** |
| `Gem+Speed` | Synergie (+) | 38 (48%) | 9 (11%) | +0.28 | **+0.09** |

## weapon.staff

Échantillon retenu : **80H / 80L** (hits: 6267H / 1047L) — `minSupport=6`, 29 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Spell Skills (`stat_124131830`) | Gem, Caster | 23 (29%) | 3 (4%) | 4.0 / 2.0 | +2.38 | 0.00 → **0.61** (+0.61) |
| Gain #% of Elemental Damage as Extra Cold Damage (`stat_1158842087`) | Elemental, Damage | 15 (19%) | 0 (0%) | — | +2.00 | 0.00 → **0.68** (+0.68) |
| # to Level of all Chaos Spell Skills (`stat_4226189338`) | Gem, Caster | 19 (24%) | 1 (1%) | — | +1.96 | 0.00 → **0.53** (+0.53) |
| Gain #% of Damage as Extra Chaos Damage (`stat_3398787959`) | Damage | 8 (10%) | 0 (0%) | — | +1.41 | 0.00 → **0.48** (+0.48) |
| #% more Spell Damage (`stat_2886964002`) | Caster, Damage | 58 (73%) | 30 (38%) | 68.5 / 45.5 | +1.15 | 0.00 → **0.32** (+0.32) |

_Aucune stat dévalorisée (score < 0)._

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Caster | 3.00 | 0.76 | **3.38** | +0.38 |
| Speed | 0.00 | 0.73 | **0.36** | +0.36 |
| Gem | 0.00 | 0.72 | **0.36** | +0.36 |
| Life | 1.00 | -0.66 | **0.67** | -0.33 |
| Damage | 0.00 | 0.59 | **0.29** | +0.29 |
| Critical | 3.00 | 0.34 | **3.17** | +0.17 |
| Elemental | 2.00 | 0.24 | **2.12** | +0.12 |
| Mana | -1.00 | -0.07 | **-1.04** | -0.04 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Attribute+Life` | Synergie (+) | 5 (6%) | 3 (4%) | +1.20 | **+0.19** |
| `Attribute+Mana` | Anti-synergie (-) | 10 (13%) | 25 (31%) | -0.41 | **-0.12** |
| `Attribute+Critical` | Anti-synergie (-) | 6 (8%) | 9 (11%) | -0.42 | **-0.09** |

## weapon.sceptre

Échantillon retenu : **80H / 80L** (hits: 2958H / 751L) — `minSupport=6`, 21 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Allies in your Presence deal #% increased Damage (`stat_1798257884`) | Minion, Aura, Damage | 40 (50%) | 11 (14%) | 77.0 / 56.0 | +1.68 | 0.00 → **0.57** (+0.57) |
| # to Level of all Minion Skills (`stat_2162097452`) | Gem, Minion | 57 (71%) | 30 (38%) | 4.0 / 2.0 | +1.40 | 0.00 → **0.43** (+0.43) |
| #% increased Presence Area of Effect (`stat_101878827`) | Aura | 17 (21%) | 6 (8%) | 71.0 / 61.0 | +1.09 | 0.00 → **0.37** (+0.37) |
| #% increased Spirit (`stat_3984865854`) | Spirit | 51 (64%) | 31 (39%) | 45.0 / 28.0 | +1.02 | 2.00 → **2.35** (+0.35) |
| Allies in your Presence have #% increased Attack Speed (`stat_1998951374`) | Minion, Aura, Speed, Attack | 18 (23%) | 8 (10%) | 13.0 / 13.5 | +0.78 | 0.00 → **0.26** (+0.26) |

_Aucune stat dévalorisée (score < 0)._

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 1.19 | **0.59** | +0.59 |
| Spirit | 0.00 | 0.87 | **0.43** | +0.43 |
| Speed | 0.00 | 0.48 | **0.24** | +0.24 |
| Damage | 2.00 | 0.39 | **2.20** | +0.20 |
| Minion | 3.00 | 0.39 | **3.19** | +0.19 |
| Caster | 0.00 | 0.33 | **0.17** | +0.17 |
| Attribute | 1.00 | 0.30 | **1.15** | +0.15 |
| Aura | 3.00 | 0.25 | **3.12** | +0.12 |
| Resistance | 2.00 | -0.21 | **1.89** | -0.11 |
| Mana | -1.00 | -0.13 | **-1.06** | -0.07 |
| Attack | -2.00 | 0.12 | **-1.94** | +0.06 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Life+Resistance` | Anti-synergie (-) | 6 (8%) | 16 (20%) | -0.59 | **-0.15** |
| `Physical+Speed` | Anti-synergie (-) | 2 (3%) | 7 (9%) | -0.81 | **-0.14** |

## armour.chest

Échantillon retenu : **80H / 80L** (hits: 10000H / 5467L) — `minSupport=6`, 29 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Armour (Local) (`stat_1062208444`) | Defences | 24 (30%) | 5 (6%) | 100.5 / 36.0 | +2.42 | 0.00 → **0.28** (+0.28) |
| #% of Armour also applies to Elemental Damage (`stat_3362812763`) | Defences, Elemental, Damage | 20 (25%) | 9 (11%) | 36.0 / 34.0 | +0.84 | 0.00 → **0.25** (+0.25) |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 20 (25%) | 12 (15%) | 19.0 / 14.5 | +0.77 | 0.00 → **0.32** (+0.32) |
| Gain Deflection Rating equal to #% of Evasion Rating (`stat_3033371881`) | Defences | 12 (15%) | 6 (8%) | 20.5 / 17.5 | +0.75 | 0.00 → **0.25** (+0.25) |
| # to Armour (Local) (`stat_3484657501`) | Defences | 27 (34%) | 19 (24%) | 172.0 / 120.0 | +0.72 | 0.00 → **0.35** (+0.35) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to # Physical Thorns damage (`stat_2881298780`) | Physical, Damage | 5 (6%) | 18 (23%) | 62.0 / 69.0 | -1.15 | 0.00 → **-0.24** (-0.24) |
| #% increased Energy Shield Recharge Rate (`stat_2339757871`) | Defences | 3 (4%) | 10 (13%) | 22.0 / 21.0 | -0.84 | 0.00 → **-0.29** (-0.29) |
| # Life Regeneration per second (`stat_3325883026`) | Life | 10 (13%) | 19 (24%) | 31.4 / 24.7 | -0.41 | -2.00 → **-2.18** (-0.18) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Physical | 0.00 | -0.97 | **-0.49** | -0.49 |
| Elemental | 0.00 | 0.53 | **0.27** | +0.27 |
| Resistance | 3.00 | 0.53 | **3.26** | +0.26 |
| Spirit | 0.00 | 0.47 | **0.23** | +0.23 |
| Defences | 2.00 | 0.33 | **2.17** | +0.17 |
| Life | 2.00 | -0.28 | **1.86** | -0.14 |
| Attribute | 2.00 | -0.10 | **1.95** | -0.05 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Damage+Spirit` | Synergie (+) | 8 (10%) | 3 (4%) | +0.37 | **+0.07** |
| `Life+Spirit` | Anti-synergie (-) | 11 (14%) | 12 (15%) | -0.33 | **-0.09** |
| `Attribute+Damage` | Anti-synergie (-) | 4 (5%) | 8 (10%) | -0.41 | **-0.08** |

## armour.helmet

Échantillon retenu : **80H / 80L** (hits: 10000H / 5754L) — `minSupport=6`, 26 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Energy Shield (`stat_4015621042`) | Defences | 37 (46%) | 20 (25%) | 83.0 / 41.0 | +1.35 | 0.50 → **0.76** (+0.26) |
| # to Armour (Local) (`stat_3484657501`) | Defences | 14 (18%) | 7 (9%) | 172.0 / 87.0 | +1.27 | 0.00 → **0.35** (+0.35) |
| # to maximum Energy Shield (Local) (`stat_4052037485`) | Defences | 27 (34%) | 15 (19%) | 57.0 / 37.0 | +1.03 | 0.50 → **0.73** (+0.23) |
| #% increased Armour (Local) (`stat_1062208444`) | Defences | 14 (18%) | 5 (6%) | 68.5 / 102.0 | +0.89 | 0.00 → **0.28** (+0.28) |
| #% of Armour also applies to Elemental Damage (`stat_3362812763`) | Defences, Elemental, Damage | 11 (14%) | 5 (6%) | 37.0 / 30.0 | +0.85 | 0.00 → **0.25** (+0.25) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # Life Regeneration per second (`stat_3325883026`) | Life | 5 (6%) | 13 (16%) | 16.4 / 15.0 | -0.73 | -2.00 → **-2.18** (-0.18) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Damage | 0.00 | 0.72 | **0.36** | +0.36 |
| Attack | 0.00 | -0.71 | **-0.36** | -0.36 |
| Defences | 2.00 | 0.69 | **2.35** | +0.35 |
| Rarity | 0.00 | 0.64 | **0.32** | +0.32 |
| Gem | 0.00 | 0.54 | **0.27** | +0.27 |
| Minion | -2.00 | 0.54 | **-1.73** | +0.27 |
| Elemental | 0.00 | 0.36 | **0.18** | +0.18 |
| Critical | -1.00 | 0.35 | **-0.82** | +0.18 |
| Resistance | 3.00 | 0.32 | **3.16** | +0.16 |
| Mana | -1.00 | -0.31 | **-1.15** | -0.15 |
| Attribute | 2.00 | -0.18 | **1.91** | -0.09 |
| Life | 2.00 | 0.05 | **2.02** | +0.03 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Life+Mana` | Anti-synergie (-) | 11 (14%) | 26 (33%) | -0.44 | **-0.13** |
| `Mana+Rarity` | Anti-synergie (-) | 6 (8%) | 7 (9%) | -0.43 | **-0.09** |

## armour.boots

Échantillon retenu : **80H / 80L** (hits: 10000H / 4206L) — `minSupport=6`, 28 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Evasion and Energy Shield (`stat_1999113824`) | Defences | 12 (15%) | 5 (6%) | 85.5 / 28.0 | +1.78 | 0.00 → **0.29** (+0.29) |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 16 (20%) | 3 (4%) | 20.0 / 16.0 | +1.56 | 0.00 → **0.32** (+0.32) |
| # to maximum Energy Shield (Local) (`stat_4052037485`) | Defences | 20 (25%) | 9 (11%) | 46.5 / 33.0 | +1.11 | 0.50 → **0.73** (+0.23) |
| Gain Deflection Rating equal to #% of Evasion Rating (`stat_3033371881`) | Defences | 11 (14%) | 4 (5%) | 20.0 / 18.0 | +0.91 | 0.00 → **0.25** (+0.25) |
| #% of Armour also applies to Elemental Damage (`stat_3362812763`) | Defences, Elemental, Damage | 9 (11%) | 3 (4%) | 40.0 / 36.0 | +0.89 | 0.00 → **0.25** (+0.25) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% reduced Freeze Duration on you (`stat_2160282525`) | — | 4 (5%) | 12 (15%) | 45.0 / 52.5 | -0.89 | 0.00 → **-0.30** (-0.30) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Damage | 0.00 | 0.76 | **0.38** | +0.38 |
| Speed | 3.00 | 0.67 | **3.33** | +0.33 |
| Rarity | 0.00 | 0.52 | **0.26** | +0.26 |
| Resistance | 2.00 | 0.46 | **2.23** | +0.23 |
| Defences | 2.00 | 0.41 | **2.21** | +0.21 |
| Elemental | 0.00 | 0.41 | **0.20** | +0.20 |
| Attribute | 1.00 | -0.17 | **0.91** | -0.09 |
| Mana | -1.00 | -0.15 | **-1.07** | -0.07 |
| Life | 2.00 | 0.01 | **2.01** | +0.01 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Damage+Elemental` | Synergie (+) | 9 (11%) | 1 (1%) | +0.42 | **+0.08** |
| `Defences+Mana` | Anti-synergie (-) | 10 (13%) | 20 (25%) | -0.40 | **-0.11** |

## armour.gloves

Échantillon retenu : **80H / 80L** (hits: 10000H / 4189L) — `minSupport=6`, 33 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Melee Skills (`stat_9187492`) | Gem, Attack | 13 (16%) | 3 (4%) | 2.0 / 1.0 | +1.79 | 3.00 → **3.67** (+0.67) |
| # to maximum Energy Shield (Local) (`stat_4052037485`) | Defences | 9 (11%) | 5 (6%) | 47.0 / 22.0 | +1.18 | 0.50 → **0.73** (+0.23) |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 11 (14%) | 5 (6%) | 19.0 / 14.0 | +0.94 | 0.00 → **0.32** (+0.32) |
| Adds # to # Cold damage to Attacks (`stat_4067062424`) | Attack, Elemental, Damage | 18 (23%) | 11 (14%) | 18.8 / 12.5 | +0.87 | 0.00 → **0.23** (+0.23) |
| #% increased Evasion and Energy Shield (`stat_1999113824`) | Defences | 8 (10%) | 6 (8%) | 80.0 / 43.0 | +0.82 | 0.00 → **0.29** (+0.29) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Leech #% of Physical Attack Damage as Life (`stat_2557965901`) | Life, Attack, Physical, Damage | 3 (4%) | 11 (14%) | 7.2 / 8.0 | -0.98 | 0.00 → **-0.33** (-0.33) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 1.52 | **0.76** | +0.76 |
| Speed | 2.00 | 0.60 | **2.30** | +0.30 |
| Resistance | 1.00 | 0.53 | **1.27** | +0.27 |
| Elemental | 2.00 | 0.47 | **2.23** | +0.23 |
| Defences | 1.00 | 0.40 | **1.20** | +0.20 |
| Critical | 2.00 | 0.38 | **2.19** | +0.19 |
| Life | 1.00 | 0.34 | **1.17** | +0.17 |
| Attack | 3.00 | 0.28 | **3.14** | +0.14 |
| Damage | 3.00 | 0.28 | **3.14** | +0.14 |
| Mana | -1.00 | -0.24 | **-1.12** | -0.12 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Physical+Speed` | Synergie (+) | 7 (9%) | 1 (1%) | +0.82 | **+0.13** |
| `Physical+Rarity` | Synergie (+) | 5 (6%) | 4 (5%) | +0.54 | **+0.09** |
| `Attribute+Life` | Synergie (+) | 18 (23%) | 16 (20%) | +0.28 | **+0.08** |
| `Attribute+Mana` | Anti-synergie (-) | 3 (4%) | 12 (15%) | -0.63 | **-0.14** |
| `Defences+Physical` | Anti-synergie (-) | 17 (21%) | 24 (30%) | -0.26 | **-0.08** |

## armour.shield

Échantillon retenu : **80H / 80L** (hits: 1874H / 190L) — `minSupport=6`, 16 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Armour (Local) (`stat_3484657501`) | Defences | 75 (94%) | 28 (35%) | 247.0 / 183.5 | +1.44 | 0.00 → **0.35** (+0.35) |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 11 (14%) | 3 (4%) | 18.0 / 19.0 | +0.98 | 0.00 → **0.32** (+0.32) |
| #% of Armour also applies to Elemental Damage (`stat_3362812763`) | Defences, Elemental, Damage | 30 (38%) | 19 (24%) | 39.5 / 33.0 | +0.67 | 0.00 → **0.25** (+0.25) |
| #% increased Armour (Local) (`stat_1062208444`) | Defences | 73 (91%) | 57 (71%) | 100.0 / 77.0 | +0.54 | 0.00 → **0.28** (+0.28) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to # Physical Thorns damage (`stat_2881298780`) | Physical, Damage | 9 (11%) | 23 (29%) | 97.0 / 39.0 | -0.08 | 0.00 → **-0.24** (-0.24) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Defences | 3.00 | 0.57 | **3.28** | +0.28 |
| Attribute | 2.00 | 0.55 | **2.27** | +0.27 |
| Life | 2.00 | -0.41 | **1.80** | -0.20 |
| Damage | 0.00 | 0.34 | **0.17** | +0.17 |
| Elemental | 0.00 | 0.31 | **0.15** | +0.15 |
| Resistance | 3.00 | 0.28 | **3.14** | +0.14 |

## armour.quiver

Échantillon retenu : **80H / 80L** (hits: 4874H / 1202L) — `minSupport=6`, 21 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # to Level of all Projectile Skills (`stat_1202301673`) | Gem, Attack | 32 (40%) | 4 (5%) | 1.0 / 1.0 | +1.93 | 3.00 → **3.23** (+0.23) |
| #% increased Damage with Bow Skills (`stat_1241625305`) | Attack, Damage | 43 (54%) | 18 (23%) | 38.0 / 35.5 | +1.04 | 0.00 → **0.35** (+0.35) |
| #% increased Attack Speed (`stat_681332047`) | Speed, Attack | 42 (53%) | 24 (30%) | 14.0 / 10.0 | +0.95 | 0.00 → **0.36** (+0.36) |
| Adds # to # Lightning damage to Attacks (`stat_1754445556`) | Attack, Elemental, Damage | 30 (38%) | 28 (35%) | 20.5 / 15.5 | +0.34 | 0.00 → **0.21** (+0.21) |
| Adds # to # Cold damage to Attacks (`stat_4067062424`) | Attack, Elemental, Damage | 36 (45%) | 31 (39%) | 18.5 / 16.0 | +0.31 | 0.00 → **0.23** (+0.23) |

_Aucune stat dévalorisée (score < 0)._

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Gem | 0.00 | 1.64 | **0.82** | +0.82 |
| Speed | 2.00 | 0.81 | **2.40** | +0.41 |
| Attack | 2.00 | 0.38 | **2.19** | +0.19 |
| Elemental | 2.00 | 0.33 | **2.16** | +0.16 |
| Damage | 3.00 | 0.30 | **3.15** | +0.15 |
| Mana | -1.00 | -0.28 | **-1.14** | -0.14 |
| Life | 2.00 | 0.20 | **2.10** | +0.10 |
| Critical | 3.00 | 0.17 | **3.09** | +0.09 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Attribute+Life` | Anti-synergie (-) | 5 (6%) | 11 (14%) | -0.63 | **-0.14** |
| `Attribute+Mana` | Anti-synergie (-) | 3 (4%) | 15 (19%) | -0.59 | **-0.14** |

## accessory.ring

Échantillon retenu : **80H / 80L** (hits: 10000H / 2651L) — `minSupport=6`, 28 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Adds # to # Cold damage to Attacks (`stat_4067062424`) | Attack, Elemental, Damage | 25 (31%) | 9 (11%) | 22.5 / 17.0 | +1.29 | 0.00 → **0.23** (+0.23) |
| Adds # to # Lightning damage to Attacks (`stat_1754445556`) | Attack, Elemental, Damage | 27 (34%) | 14 (18%) | 23.5 / 12.5 | +1.29 | 0.00 → **0.21** (+0.21) |
| #% to all Elemental Resistances (`stat_2901986750`) | Resistance, Elemental | 30 (38%) | 18 (23%) | 11.0 / 9.0 | +0.75 | 0.00 → **0.26** (+0.26) |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 22 (28%) | 17 (21%) | 17.0 / 11.0 | +0.68 | 0.00 → **0.32** (+0.32) |
| #% increased Rarity of Items found (`stat_3917489142`) | Rarity | 33 (41%) | 29 (36%) | 16.0 / 14.0 | +0.27 | 2.00 → **2.13** (+0.13) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Grants 1 additional Skill Slot (`stat_958696139`) | — | 2 (3%) | 7 (9%) | — | -0.78 | 0.00 → **-0.26** (-0.26) |
| # to Evasion Rating (`stat_2144192055`) | Defences | 14 (18%) | 30 (38%) | 177.0 / 164.0 | -0.74 | 0.00 → **-0.25** (-0.25) |
| # Life Regeneration per second (`stat_3325883026`) | Life | 3 (4%) | 9 (11%) | 12.5 / 10.1 | -0.59 | -2.00 → **-2.18** (-0.18) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Attack | 0.00 | 0.79 | **0.39** | +0.39 |
| Physical | 0.00 | 0.79 | **0.39** | +0.39 |
| Elemental | 0.00 | 0.63 | **0.32** | +0.32 |
| Defences | 0.00 | -0.63 | **-0.32** | -0.32 |
| Damage | 2.00 | 0.63 | **2.31** | +0.32 |
| Resistance | 3.00 | 0.60 | **3.30** | +0.30 |
| Life | 3.00 | 0.49 | **3.25** | +0.25 |
| Attribute | 2.00 | 0.11 | **2.06** | +0.06 |
| Mana | -1.00 | -0.06 | **-1.03** | -0.03 |
| Speed | 1.00 | -0.04 | **0.98** | -0.02 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Attribute+Rarity` | Synergie (+) | 21 (26%) | 12 (15%) | +0.26 | **+0.07** |
| `Defences+Mana` | Anti-synergie (-) | 3 (4%) | 16 (20%) | -0.47 | **-0.12** |
| `Attribute+Defences` | Anti-synergie (-) | 5 (6%) | 16 (20%) | -0.41 | **-0.10** |

## accessory.belt

Échantillon retenu : **80H / 80L** (hits: 4639H / 1360L) — `minSupport=6`, 25 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Explicit Resistance Modifier magnitudes (`stat_1972391381`) | Resistance | 12 (15%) | 0 (0%) | — | +1.78 | 0.00 → **0.60** (+0.60) |
| #% to Chaos Resistance (`stat_2923486259`) | Resistance | 26 (33%) | 6 (8%) | 20.5 / 15.0 | +1.70 | 0.00 → **0.32** (+0.32) |
| #% increased Flask Mana Recovery rate (`stat_1412217137`) | Flask, Recovery, Mana | 15 (19%) | 8 (10%) | 31.0 / 26.0 | +0.75 | 0.00 → **0.26** (+0.26) |
| #% increased Charm Effect Duration (`stat_1389754388`) | Charm | 24 (30%) | 22 (28%) | 18.5 / 20.0 | +0.10 | 1.50 → **1.53** (+0.03) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| # Life Regeneration per second (`stat_3325883026`) | Life | 4 (5%) | 23 (29%) | 19.9 / 16.1 | -1.36 | -2.00 → **-2.18** (-0.18) |
| # to # Physical Thorns damage (`stat_2881298780`) | Physical, Damage | 13 (16%) | 31 (39%) | 96.5 / 105.0 | -0.93 | 0.00 → **-0.24** (-0.24) |
| #% increased Mana Recovery from Flasks (`stat_2222186378`) | Flask, Recovery, Mana | 3 (4%) | 9 (11%) | 33.0 / 31.0 | -0.73 | 0.00 → **-0.25** (-0.25) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Resistance | 3.00 | 0.98 | **3.49** | +0.49 |
| Elemental | 0.00 | 0.88 | **0.44** | +0.44 |
| Physical | 0.00 | -0.79 | **-0.39** | -0.39 |
| Damage | 0.00 | -0.79 | **-0.39** | -0.39 |
| Charm | 0.00 | -0.31 | **-0.15** | -0.15 |
| Life | 2.00 | 0.23 | **2.11** | +0.11 |
| Defences | 2.00 | 0.14 | **2.07** | +0.07 |
| Mana | -1.00 | -0.07 | **-1.03** | -0.03 |
| Attribute | 2.00 | 0.04 | **2.02** | +0.02 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Mana+Physical` | Anti-synergie (-) | 3 (4%) | 21 (26%) | -0.69 | **-0.18** |
| `Damage+Mana` | Anti-synergie (-) | 5 (6%) | 21 (26%) | -0.55 | **-0.15** |

## jewel

Échantillon retenu : **80H / 80L** (hits: 6996H / 4201L) — `minSupport=6`, 28 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Attack Speed (`stat_681332047`) | Speed, Attack | 17 (21%) | 1 (1%) | — | +1.84 | 0.00 → **0.36** (+0.36) |
| #% increased Attack Damage (`stat_2843214518`) | Attack, Damage | 11 (14%) | 0 (0%) | — | +1.70 | 0.00 → **0.58** (+0.58) |
| #% increased Projectile Damage (`stat_1839076647`) | Attack, Damage | 6 (8%) | 0 (0%) | — | +1.18 | 0.00 → **0.40** (+0.40) |
| #% increased Elemental Damage (`stat_3141070085`) | Elemental, Damage | 12 (15%) | 4 (5%) | 9.0 / 9.0 | +0.89 | 0.00 → **0.30** (+0.30) |
| #% increased Damage with Bows (`stat_4188894176`) | Damage | 6 (8%) | 2 (3%) | — | +0.66 | 0.00 → **0.22** (+0.22) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Trap Damage (`stat_2941585404`) | Damage | 1 (1%) | 7 (9%) | — | -1.01 | 0.00 → **-0.34** (-0.34) |
| #% increased Magnitude of Damaging Ailments you inflict with Critical Hits (`stat_440490623`) | Critical | 2 (3%) | 6 (8%) | — | -0.66 | 0.00 → **-0.22** (-0.22) |
| Shades have #% increased maximum Life (`stat_3725547027`) | Life | 2 (3%) | 6 (8%) | — | -0.66 | 0.00 → **-0.22** (-0.22) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Attack | 1.00 | 0.99 | **1.50** | +0.50 |
| Speed | 1.00 | 0.81 | **1.41** | +0.41 |
| Life | 2.00 | -0.63 | **1.68** | -0.32 |
| Caster | 1.50 | 0.25 | **1.62** | +0.12 |
| Damage | 3.00 | 0.21 | **3.10** | +0.10 |
| Critical | 3.00 | -0.17 | **2.92** | -0.08 |
| Elemental | 1.50 | 0.15 | **1.58** | +0.08 |
| Defences | 1.50 | -0.14 | **1.43** | -0.07 |
| Mana | -1.00 | 0.00 | **-1.00** | +0.00 |
| Physical | 1.50 | 0.00 | **1.50** | +0.00 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Caster+Critical` | Synergie (+) | 6 (8%) | 2 (3%) | +0.65 | **+0.10** |

## map.tablet

Échantillon retenu : **80H / 80L** (hits: 10000H / 2181L) — `minSupport=4`, 18 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% increased Experience gain in Map (`stat_57434274`) | — | 10 (13%) | 1 (1%) | — | +1.32 | 0.00 → **0.45** (+0.45) |
| Rerolling Favours at Ritual Altars in Map costs #% increased Tribute (`stat_2282052746`) | Ritual | 4 (5%) | 0 (0%) | — | +0.89 | 0.00 → **0.30** (+0.30) |
| #% increased Quantity of Waystones found in Map (`stat_2777224821`) | Drop, Quantity | 5 (6%) | 1 (1%) | — | +0.75 | 0.00 → **0.26** (+0.26) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Monsters from Verisium Remnants drop #% increased Verisium (`stat_3520418269`) | — | 0 (0%) | 9 (11%) | — | -1.51 | 0.00 → **-0.51** (-0.51) |
| Map contains #% increased number of Runic Monster Markers (`stat_1640965354`) | Expedition | 0 (0%) | 9 (11%) | — | -1.51 | 0.00 → **-0.51** (-0.51) |
| #% increased Expedition Explosive Area of Effect in Map (`stat_3039133122`) | Expedition | 0 (0%) | 5 (6%) | — | -1.04 | 0.00 → **-0.35** (-0.35) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Expedition | 2.00 | -1.06 | **1.47** | -0.53 |
| Ritual | 2.00 | 0.76 | **2.38** | +0.38 |
| Drop | 3.00 | 0.64 | **3.32** | +0.32 |
| Quantity | 3.00 | 0.64 | **3.32** | +0.32 |
| Rarity | 3.00 | -0.14 | **2.93** | -0.07 |

## sanctum.relic

Échantillon retenu : **80H / 80L** (hits: 779H / 2281L) — `minSupport=4`, 23 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #% to Honour Resistance (`stat_2287831219`) | Sanctum, Resistance | 48 (60%) | 0 (0%) | — | +3.29 | 2.50 → **3.62** (+1.12) |
| #% increased maximum Honour (`stat_3970123360`) | Sanctum, Life | 22 (28%) | 0 (0%) | — | +2.40 | 1.50 → **2.32** (+0.82) |
| #% increased quantity of Relics dropped by Monsters (`stat_1680962389`) | — | 8 (10%) | 5 (6%) | 14.0 / 10.0 | +0.68 | 0.00 → **0.23** (+0.23) |

### En baisse — Stats dévalorisées (Top 3, score < 0)

| Stat | Famille | High | Low | Médiane H/L | Score | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Monsters have #% chance to drop double Sacred Water (`stat_231205265`) | Sanctum | 0 (0%) | 14 (18%) | — | -1.93 | 0.00 → **-0.66** (-0.66) |
| Fountains have #% chance to grant double Sacred Water (`stat_2363402715`) | Sanctum | 2 (3%) | 19 (24%) | — | -1.72 | 0.00 → **-0.59** (-0.59) |
| Restore # Honour on venerating a Maraketh Shrine (`stat_2492340460`) | Sanctum | 0 (0%) | 11 (14%) | — | -1.70 | 0.00 → **-0.58** (-0.58) |

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Resistance | 3.00 | 2.80 | **4.00** | +1.00 |
| Life | 2.00 | 1.33 | **2.67** | +0.67 |
| Sanctum | 3.00 | 0.46 | **3.23** | +0.23 |
| Speed | 2.00 | 0.22 | **2.11** | +0.11 |
| Defences | 2.00 | 0.04 | **2.02** | +0.02 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Damage+Resistance` | Synergie (+) | 12 (15%) | 0 (0%) | +0.30 | **+0.06** |

## flask.charm

Échantillon retenu : **80H / 80L** (hits: 922H / 4084L) — `minSupport=6`, 14 stats éligibles.

### En hausse — Stars de la méta (Top 5, score > 0)

| Stat | Famille | High | Low | Médiane H/L | Score (Lift + Mag) | Prior → Nouveau |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Recover # Mana when Used (`stat_1120862500`) | Mana | 17 (21%) | 12 (15%) | 117.0 / 61.5 | +0.95 | 0.00 → **0.32** (+0.32) |
| #% increased Charges gained (`stat_3196823591`) | Flask, Charges | 15 (19%) | 7 (9%) | 46.0 / 38.0 | +0.88 | 2.00 → **2.30** (+0.30) |
| #% increased Duration (Charm) (`stat_2541588185`) | Charm | 14 (18%) | 7 (9%) | 24.0 / 19.0 | +0.85 | 0.00 → **0.29** (+0.29) |
| Also grants # Guard (`stat_2676834156`) | — | 11 (14%) | 9 (11%) | 187.0 / 107.0 | +0.71 | 0.00 → **0.24** (+0.24) |
| #% Chance to gain a charge when you kill an enemy (`stat_828533480`) | — | 12 (15%) | 6 (8%) | 25.5 / 27.5 | +0.60 | 0.00 → **0.20** (+0.20) |

_Aucune stat dévalorisée (score < 0)._

### Ajustements `slotTagWeights`

| Tag | Prior | Mesuré | Final | Delta |
| --- | ---: | ---: | ---: | ---: |
| Mana | 1.00 | 0.81 | **1.41** | +0.41 |
| Charm | 3.00 | 0.72 | **3.36** | +0.36 |
| Resistance | 2.00 | -0.68 | **1.66** | -0.34 |
| Elemental | 0.00 | -0.68 | **-0.34** | -0.34 |
| Life | 2.00 | 0.41 | **2.21** | +0.21 |
| Rarity | 3.00 | 0.29 | **3.15** | +0.15 |
| Flask | 1.00 | 0.26 | **1.13** | +0.13 |

### Synergies détectées

| Paire (mods distincts) | Type | High | Low | Lift | Delta |
| --- | --- | ---: | ---: | ---: | ---: |
| `Flask+Rarity` | Synergie (+) | 9 (11%) | 3 (4%) | +0.34 | **+0.07** |
| `Charges+Rarity` | Synergie (+) | 9 (11%) | 3 (4%) | +0.34 | **+0.07** |

## Waystones T15–T16 (`map.waystone`)

Échantillon : **80** high-tier (1594 hits) vs **80** low-tier (1413 hits).

| Propriété Waystone | Moy. High | Moy. Low | Présence High | Présence Low | Lift | Poids calibré |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Corrupted | 69% | 11% | 69% | 11% | +1.42 | **0.64** |
| Rare Monsters / Monster Rarity % | 28.2 | 22.3 | 51% | 38% | +0.36 | **0.16** |
| Monster Effectiveness % | 20.9 | 16.8 | 60% | 49% | +0.27 | **0.12** |
| Pack Size % | 16.6 | 13.5 | 68% | 61% | +0.16 | **0.07** |
| Monster Level | 79.4 | 79.0 | 100% | 88% | +0.12 | **0.06** |
| Waystone Drop Chance % | 84.4 | 54.5 | 79% | 88% | +0.11 | **0.05** |
| Item Rarity % | 26.2 | 20.9 | 71% | 73% | +0.08 | **0.04** |
| Item Quantity % | 0.0 | 0.0 | 0% | 0% | +0.00 | **0.00** |
| Delirium % | 0.0 | 0.0 | 0% | 0% | +0.00 | **0.00** |
| Revives Available | 1.6 | 2.4 | 100% | 88% | -0.40 | **-0.18** |
