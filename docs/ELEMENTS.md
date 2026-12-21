# Nature Elements & Interactions — System Design Base

Status: **draft for design discussion**. Part 1 describes what the code does today (verified against `js/sim/rules.js`, `skills.js`, `interact.js`, `ai.js`, `bots.js`, `light.js`, `data/*.js`). Parts 2–4 are proposals: gaps, an idea catalogue and a suggested order of work. **Phases A to F of Part 4 are implemented** (A: R1, R2, R3, T2, C1, F1; B: T1, T3, T4, M1, M3, C2, C7; C: S1–S10, I1, I2; D: W1–W4; E: H1–H9, M2, R5, I3–I7, L1–L3; F: F2–F5). Section 1.3c states the expected interactions in words; the rest of Part 1 gives numbers. Section 1.10a describes how NPCs use and avoid the elements (added after Phase F).

Numbers below are the current values in code; if you change code, update this file.

---

## Part 1 — What we have

### 1.1 Core model

- **Elements** (applied to a tile by `applyElement`): `water`, `blood`, `oil`, `poison`, `fire`, `frost`, `shock`, `smoke`, and since Phase C `wind`, `earth`, `nature`, plus the materials `salt` and `resin` (see 1.3b).
- **Surfaces** (stored per cell in `state.surfaces[k] = { type, t, e? }`): water, blood, oil, poison, fire, ice, steam, smoke. `t` is the remaining rounds, `e` is the electrified flag (water, blood, steam only).
- **Principle:** liquids create surfaces, energies transform them. Everything chains through flood-fill over connected cells of the same surface.
- **Shallows** count as permanent water (`BASE_WATER`, `t = -1`). Deep water is impassable.
- **Cells** are half a metre; ranges and blast areas are true circles (`circleTiles`, `withinRange`).
- Host is authoritative. Rules functions are pure/shared so the UI and bots can preview outcomes.

### 1.2 Surface lifetimes (rounds)

| Surface | Rounds |
|---|---|
| water, blood | 6 |
| oil | 7 |
| poison | 5 |
| fire | 3 (4 when fed by oil) |
| ice | 4 (melts 0.7 a round at night, 1.2 by day, slower in snow, faster in heat) |
| steam | 3 (50% chance to leave a short-lived water puddle when it ends) |
| smoke | 4 |
| electrified flag | 2 (water re-electrified is clamped to at least 2) |

### 1.3 Surface × element reaction matrix

Rows are the surface already on the tile; columns are the element applied.

| Surface | + Fire | + Frost | + Shock | + Water | + Oil | + Poison |
|---|---|---|---|---|---|---|
| **none** | fire only if `ignite` (2 rounds); lights campfires/forges, burns objects | chills creatures there | nothing | water surface; creatures Wet | oil surface; creatures Oiled | poison surface; creatures Poisoned |
| **Oil** | whole connected slick ignites (up to 80 cells×4); 3–6 fire damage + Burning 3 per creature; objects burn | slick (up to 40×4) **congeals** for 3 rounds: no Oiled, will not burn; fire then only thaws it | **ignites** like fire (not while congealed) | slides off (no change) | refresh | replaces with poison |
| **Poison** | whole cloud explodes (up to 40 cells×4); one blast (r 1, 4–7 fire) per square metre; becomes fire | nothing | **explodes** like fire (strong, undiluted clouds only) | replaced by water | — | refresh |
| **Water / Blood** | steam; creatures Wet | whole pool (up to 40×4) turns to ice; everyone standing in it Frozen | whole pool (up to 60×4) electrified; 3–6 shock + Shocked per creature | refresh | water slides under; stays | replaces with poison |
| **Ice** | melts to water | nothing | nothing | nothing | oil refused | poison refused |
| **Fire** | refresh | extinguished (plus puff) | nothing | steam | becomes fire (+1 round) | blast, stays fire |
| **Steam** | nothing | condenses to water | whole steam cloud electrified | nothing | — | — |
| **Powder keg / oil barrel** (object) | explodes | — | **detonates** (same as fire) | — | — | — |
| **Smoke** | blocked (smoke cannot be created on fire; fires and burning trees emit it, see notes) | nothing | nothing | knocked down to water | — | — |

### 1.3b The new elements (Phase C)

`wind`, `earth` and `nature` are real elements: `applyElement(G, x, y, el, o)` handles them, so skills, bombs, bots and scripts can all use them. `salt` and `resin` are materials applied the same way (thrown items).

| Target | + Wind (`o.dir` = unit vector) | + Earth | + Nature | + Salt | + Resin |
|---|---|---|---|---|---|
| **none** | torches held by creatures there go out | — | grass, forest floor, dirt or sand grows **thorny vines** (8 rounds); hostile creatures there are Rooted | withers vines, dries mud | **resin** on the ground (10 rounds); creatures Mired |
| **Fire** | lasts longer (3 rounds) and 60% to jump a cell downwind | smothered | — | — | — |
| **Smoke / Steam** | the whole cloud drifts one cell downwind | — | — | — | — |
| **Water / Blood** | puddles dry 2 rounds faster (pools of shallows and charged water are unaffected) | soaks away, leaving mud on grass, forest floor or dirt | — | — | — |
| **Oil** | — | buried | — | stops creeping (loses its spill) | — |
| **Poison** | thinned (−20% strength) | buried (toxic water is not) | — | — | — |
| **Ice** | — | breaks (thin ice over shallows cracks; else it melts to water) | — | melts to water | — |
| **Campfire / forge** | — | smothered | — | — | — |
| **Scorch** | — | — | with `regrow`: the ground turns green; burnt trees and stumps grow back | — | — |

- A gust moves a whole cloud as one (lifted first, set down after), and each cell is pushed only once.
- **Vines** and **resin** are tinder: a burning cell lights them with 40% and 50% per burning neighbour per round (grass is 18%). When they burn they leave scorch. Walking into vines roots you (anyone, friend or foe); resin and mud mire you.
- Salt is sold by the merchant, and cures meat (`raw_meat` + `salt`). Resin is tapped from trees with a knife (once per tree).

Notes:
- A **missed spell still lands its element on the tile** (a missed Firebolt still ignites oil).
- `applyElement` ignores impassable tiles (walls, mountains, deep water).
- Dying creatures with `deathEl` apply that element to their tile (imps: fire, wisps: frost).
- **Combo callouts (F1):** named reactions are logged as `✦ Name! …`: Steam Burst, Flash Freeze, Chain Lightning, Toxic Blast, Spark Ignition, Detonation, Congealed Oil.
- **Smoke from fire (T2):** each round a fire cell has a 12% chance, and a burning tree or scaffold 50%, to puff smoke onto a random free neighbouring cell (4 rounds, makes the cell dark).
- Bleeding: physical hits of 4+ damage have a 35% chance to leave a 4-round blood surface, unless the target is poison-immune. Blood conducts and freezes like water.

### 1.3c Interaction reference in words (expected behaviour, all phases)

This section describes what should happen when things meet, in plain words, as the game stands after Phase F. It says nothing about how it is drawn: a visual pass can read each line as "this state turns into that state, because of this". "Near the party" means within roughly 20-30 m of any player; far-off parts of the level are not simulated each round.

**The cast of elements.** Fire, frost and shock are energies: they change what is there. Water, oil, poison and blood are liquids: they leave a patch behind. Wind moves thin things (smoke, steam, gas, flames) and creatures. Earth buries and smothers. Nature grows vines and heals scorched ground. Salt and resin are materials: salt dries and melts, resin sticks and burns.

**A. What each element does to the terrain it lands on**

| Terrain | Fire | Frost | Shock | Water | Wind | Earth / Nature |
|---|---|---|---|---|---|---|
| **Grass and forest floor** | Catches only if flame is placed there or a neighbour burns; flame creeps to neighbouring fuel round by round, faster downwind and in heat, slower upwind, in rain, in snow and at dawn. The burnt cell stays black for the rest of the level. | Hardens any mud; leaves nothing else. | Nothing alone; a spark sets off oil, gas or powder lying on it. | Becomes a puddle that dries to mud (rain puddles dry without mud). | Fans flames downwind. | Earth smothers fire and turns puddles to mud; nature grows thorny vines (which burn like tinder). |
| **Dirt road, rock, sand, ash** | Does not burn. Flames can only stand on oil or other fuel lying there. | As above. | As above. | Puddles dry out quickly (sand and ash fastest); no mud. | A sandstorm buries puddles on sand. | Nature takes hold on dirt and sand, not on rock. |
| **Wooden floor and stone floors** | Does not spread. | — | — | — | — | — |
| **Shallow water** | Boils the surface to steam. | The pond freezes over (thin ice, cracks under heavy creatures); afterwards the ground stays frosted for the level. | Charges the whole connected pond. | Nothing. | — | Earth buries nothing here. |
| **Deep water** | Melts any ice bridge. | Ice forms over it for a few rounds, long enough to cross. | — | — | — | — |
| **Lava** | Nothing (already hot). | Skins over with a dark crust that bears weight for a few rounds. | — | Flashes to steam and chills a thin crust; the steam scalds the cells around. | — | — |
| **Ash** (Ashlands) | Does not burn. | — | — | Nothing special. | Thick ash in a breeze or gale blinds people in the open. | — |
| **Walls** (ruins, camps) | A big blast brings a section down and opens a gap; building walls and mountains stand. | — | — | — | — | — |

**B. What each liquid does when it meets another state**

| Meets | Water | Oil | Poison | Blood |
|---|---|---|---|---|
| **Fire** | Turns to steam; the flame is out. | The whole connected slick goes up at once, creatures in it burn. | A strong undiluted cloud explodes; a weak one only thins. | Boils off like water. |
| **Frost** | The whole pool freezes; anyone standing in it is frozen. | Congeals for three rounds: no longer clings, will not burn. | Nothing. | Freezes like water. |
| **Shock** | The whole connected pool is charged for two rounds: anyone in it is shocked. | A spark lights it. | A strong cloud explodes. | Charged like water. |
| **Wind** | Puddles dry two rounds faster. | Nothing. | Thinned by a fifth. | As water. |
| **Earth** | Soaks into mud on grass, forest and dirt. | Buried. | Buried (toxic water is not). | — |
| **Lava next to it** | Boils away to steam each round. | Catches fire at once. | — | — |

Oil on water floats and keeps its own patch; water poured on oil slides off. Poison poured on water makes toxic water, which clean water dilutes. Salt stops oil creeping and melts ice. Resin makes sticky ground that mires the feet and burns very fast.

**C. Ground states (the terrain itself)**

| Ground | How it arises | What it does | How it ends |
|---|---|---|---|
| **Scorch** | A fire dying on grass or forest floor | Cannot burn again. | Nature (Regrow) heals it; otherwise stays. |
| **Mud** | A plain puddle drying on grass, forest or dirt | Halves movement, puts out burning, is not fuel. | Dries after some rounds; frost or salt dries it at once. |
| **Vines** | Nature skills | Roots hostile creatures that enter; flammable. | Fade after some rounds; fire, salt remove them. |
| **Resin** | Resin thrown or tapped | Mires, burns like tinder. | Fades after some rounds. |
| **Swamp gas** | Placed in bogs and marshes at level start | Invisible. Any fire, spark or burning creature touching it sets off the whole pocket in a blast that hurts everyone inside. | Gone once it has exploded. |
| **Crater** | Centre of a blast of radius 2 or more | Slows whoever crosses it; not fuel. | Stays for the level. |
| **Frosted pond (rime)** | A shallow pond that has been frozen | Slippery when bare; a record that the pond was frozen. | Stays for the level. |
| **Snow** | Snowfall on open ground | Smothers fire (flame placed on it melts the snow to a puddle and does not catch); not fuel. | Melts after some rounds, much faster in sun or heat. |

**D. Weather, wind and time of day**

| Condition | Expected effect |
|---|---|
| **Rain** | Flames go out, burning creatures are doused, people outdoors get wet, puddles form in hollows and dry slowly without leaving mud, grass fire is weak. |
| **Thunderstorm** | Rain plus a gale. Every so often the log and sky warn that lightning is coming; one round later a bolt hits a tall, wet or metal-clad target (trees, high ground, lightning rods, people in iron or standing in water). The bolt shocks the target and everything it conducts through, may start a fire and, on sand, fuses it to glass. Low hollows can flood. Cloud caps daylight at dim. |
| **Snow** | Puddles freeze, flames die more easily, snow settles on open ground and smothers fire there. |
| **Fog** | Dim light; short sight; fire spreads a little less; the wind drops. |
| **Dry heat** | Grass fire spreads fast, puddles dry quickly, ice melts quickly, snow melts quickly, rain puddles vanish. |
| **Ashfall** | Grey light; people out in the open are blinded now and then (more in a gale). |
| **Sandstorm** | Gale-strength wind; people out in the open are blinded; puddles lying on sand are buried; everything dries out faster. |
| **Wind (breeze, gale)** | Smoke, steam and gas drift downwind; fire spreads further downwind and less upwind; a gale snuffs held torches and spoils ranged shots by 10 points, or by 5 with the wind at the shooter's back (rangers read the wind instead: a following wind helps their shots). |
| **Gust skill** | Shoves the creatures hit, scatters smoke and steam, and also turns the global wind to the cast direction at gale strength for three rounds. |
| **Time of day** | By day fire runs hotter, ice melts faster and puddles dry faster; at night fire is weaker and ice lasts nearly twice as long; at dawn dew damps the grass. Heat and sandstorm break after dark. |

**E. Creature states and how they combine**

| State | Becomes / does | When |
|---|---|---|
| **Wet** | Shock does half again as much damage. Cannot be set burning (hissing out instead). | Standing in water, rain, steam, blood. |
| **Wet + frost** | Frozen: cannot act; a physical blow shatters for half again and ends it. | Frost spell, ice bomb or a frozen pool. |
| **Frozen + fire** | Thaws (no damage bonus). | |
| **Oiled + fire** | Flares up: extra burn damage and one more round of burning. | |
| **Burning** | Damage each turn; spreads to oil and grass as it runs; wet or mud puts it out; rain or snow may douse it; panicking creatures run for water. | |
| **Wet or shocked + shock** | Stunned. Three shocks in a row discharge into everyone adjacent (Static). | |
| **Rooted + chilled** | The next physical blow does half again as much and ends both. | |
| **Slippery** (ice, oil, rime when bare) | Chance to lose your footing and stop; stepping onto ice slides you a metre. | |
| **Mired** (mud, resin, crater) | Movement halved. | |
| **Blinded** (smoke, ash, sandstorm) | Much worse to hit. | |
| **Corroded** | Armour weakens until repaired at a forge, by rest or by Cleansing Rain. | |
| **Bosses** | Stun, root and freeze last at most one round. | |
| **Fire-immune** (imps, wardens) | Take no fire damage and no burning; frost hurts them more. | |
| **Poison-immune** (slimes, bones, hydra) | Poison damage heals them. | |
| **Armour and weapons** | Metal conducts lightning (worse shocks, a stronger lightning pull) and carries heat; leather and wood insulate. | |
| **Knockback** (Gust, Shield Bash, Slam) | Into a wall or a body: extra damage. Off a ledge: fall damage. Onto ice: slides further. Into deep water: scrambles out soaked and chilled. Into lava: scrambles out burning for heavy damage. | |

**F. World objects and hazards**

| Object | Expected interaction |
|---|---|
| **Oil seep** | Keeps leaking oil onto free cells nearby, forever; a renewable fuel source and a trap. |
| **Steam vent (geyser)** | Rumbles one round, then bursts with scalding steam in a small circle every few rounds; puts flames out and soaks everyone in it. |
| **Fire fissure** | Glows and rumbles one round, then bursts in flame over a small circle every five rounds; sets fuel alight and burns everyone not immune. |
| **Hanging lantern** | A light source. Broken, it falls and its burning oil spills where it lands. |
| **Lightning rod** | In a storm the bolt prefers it to anyone nearby, and the strike then does nothing. Planted by hand. |
| **Beehive** | Broken, a swarm stings the nearest creature for several rounds. Smoke calms it (and then yields honey); fire or water drives it off. |
| **Sluice gate** | Opened by hand: a flood of water runs downhill. |
| **Frozen waterfall** | A wall of ice with water behind it. Fire or a blast breaks it fast and the water floods the ground below. |
| **Loose boulders** | A blow or blast brings them down on the site below: crushing damage, a stun chance and rubble left behind. |
| **Trap** | Hidden; the first enemy to step on it triggers its payload (powder blast, frost burst or oil slick); friends do not. |
| **Powder keg / oil barrel** | Fire or a spark makes it explode and chain to neighbours; powder blasts also fell trees, shatter boulders, burst locks and bring down ruin walls. |
| **Fulgurite** | Glass left where lightning hit sand; gathered for shards (flasks and lenses). |
| **Lava lake** | Impassable; sets neighbouring oil alight and boils neighbouring puddles; crusts over for a short while under frost or water. |
| **Lens** | In bright daylight (clear or hot weather) sets grass or a tree alight without a flame. |
| **Forge** | Lights gear; freshly forged steel can be quenched in water or oil for a bonus within half an hour of game time; oil may crack it. |

**G. Named reactions (the callouts the player sees)**

Steam Burst (fire on water), Flash Freeze (frost on a pool), Chain Lightning (shock through connected water), Spark Ignition (shock on oil), Detonation (spark on a keg), Toxic Blast (fire on strong poison), Congealed Oil (frost on a slick), Ice Bridge (frost on deep water), Lava Crust (frost or water on lava), Gas Explosion (fire in a gas pocket), Shatter (physical blow on a frozen target), Brittle (blow on a rooted, chilled target). Each is credited to the player whose action set it off, appears on screen as well as in the log, and an elemental kill (the world did the last damage) pays bonus XP.

**H. Bosses and how elements shape them**

| Boss | Where | Element play |
|---|---|---|
| **Dire Wolf** | Greenwood | Beasts fear fire and will not walk into it; loose boulders hang above the den. |
| **Bandit Warlord** | Marsh | Powder kegs and oil barrels around his camp: a spark or flame does more than his axe. |
| **Marsh Hydra** | Marsh bog | Grows its heads back every round unless it is burning or took fire damage the round before; poison-immune; bog gas and oil barrels nearby supply the fire. |
| **Barrow King** | Frozen Barrow | At two thirds and one third of his health he freezes all water and oil around him and chills the party; fire counters him. |
| **Magma Warden** | Ashlands | Fire-immune, leaves flames behind it, fissures in the arena; frost hurts it; lava edges make shoves deadly. |
| **Storm Giant** | Dune Wastes | Every few rounds it calls rain on the party (wet, puddles, charged ground) and a round later a bolt falls on the wettest, most metal-clad target; a planted lightning rod takes the bolt instead. |
| **Glass Colossus** | Dune Wastes | Takes heavy extra damage from shock; stormy weather and lightning rods are tools against it. |

**I. Class and level themes**

- **Sellsword:** the heavy hitter: physical blows shatter frozen foes, and iron armour conducts lightning (a risk in storms).
- **Ranger:** reads the wind (no gale penalty; following wind helps shots, a headwind in a gale hurts); fire arrows and coated arrows turn terrain into hazards.
- **Alchemist:** brews anywhere with a field kit (the strong poison brew still wants a table); flasks of oil, water, poison and frost are the main environment tools.
- **Elementalist:** fire, frost, shock, wind, earth and nature skills, learned by level; the main source of deliberate chain reactions.
- **Levels:** I Greenwood (grass fire, hives, gas bog, loose boulders); II Marsh (rain, storms, floods, gas, oil depot, geyser, hydra); III Barrow (snow, fog, ice, frozen falls, geysers); IV Ashlands (ash, lava, fissures, scarce water, frost and steam valuable); V Dunes (heat, sandstorms, oasis, lightning glass, storm giant).

### 1.4 Statuses

Default duration 2 rounds (shocked and chilled 1). Ticked at turn start in combat or each real-time round.

| Status | Effect | Interactions |
|---|---|---|
| **Wet** | Lightning damage ×1.5. Immune to Burning. | Applied by water, rain, wading, steam, blood. Puts out a held lit torch. Removes Burning. Wet + Chilled → Frozen. |
| **Burning** | 3–5 fire damage per turn. | Wet cancels it ("Sizzle"). Frozen thaws it. Oiled + fire flares up (3–5 extra fire damage, +1 turn). |
| **Chilled** | −1 AP per turn. | Clears Burning. Wet or Chilled + frost → Frozen. |
| **Frozen** | Cannot act. | Physical hits shatter for ×1.5 (status removed). Fire thaws. Mid-turn freeze ends the turn. |
| **Shocked** | Marks for stun. | Wet or Shocked + shock → Stunned. |
| **Stunned** | Cannot act. | Mid-turn stun ends the turn. |
| **Poisoned** | 2–4 poison damage per turn. | Poison-immune enemies (slimes, skeletons, Barrow King) heal from poison damage. |
| **Rooted** | Cannot move (speed 0; cancels a walk in progress). Lasts 2 turns. | Fire frees (burns the vines off). Rooted + Chilled: the next physical hit does +50% and ends both ("Brittle!"). Ignored by flyers. |
| **Singed** | The next non-DoT fire hit does +50%. | Left behind for 3 turns when Burning ends (not for fire-immune creatures). |
| **Static** | Each shock hit adds a stack (3 turns to the next); at 3 stacks it discharges 3–5 shock damage into everyone adjacent. | Immune creatures take no stacks. Water-conducted shocks do not stack. |
| **Slippery** | 6% chance per cell walked to lose your footing: 1 damage and the rest of your movement. | From standing on ice or oil, and from Tremor. |
| **Blinded** | −25 to hit. | From standing in smoke, and from ashfall or a sandstorm out in the open. |
| **Corroded** | −1 armour per stack (max 3). Does not wear off. | From Acid Splash and Spit (50%). Repaired at a lit forge ("Repair armour", 1 AP), by resting at a campfire, or by Cleansing Rain. |
| **Oiled** | Movement halved. | Fire flares up (see Burning). |
| **Mired** | Movement halved. | From mud. Removes Burning. |
| **Resolute** | Immune to Stun/Freeze for 2 rounds after one lands. | Prevents lock-down loops. |
| **Nightsight** | Darkness counts as dim, dim as lit. | Potion, not elemental. |

Resistances come from `resistOf` (enemy `res`, armour, items). 100% means immunity and blocks the matching status.

### 1.5 Surface effects on creatures

Applied on enter and at turn start (`surfaceEffect`); flying creatures and NPCs are exempt.

| Surface under the creature | Effect |
|---|---|
| water / blood / steam | Wet. If electrified: 3–5 shock damage and Shocked. **Steam also scalds: 1–2 fire damage at turn start** (fire-immune creatures exempt), and a target or attacker in steam has −10 hit chance. |
| ice | Chilled (no escalation to Frozen from ice alone). Stepping on slides you (M1); thin ice cracks under heavy creatures (M3). |
| mud (ground) | Mired; puts out Burning. |
| oil | Oiled (not while congealed). |
| fire | Burning plus 2–4 fire damage. |
| poison | Poisoned plus 1–3 poison damage. |
| smoke | No direct effect; affects light (see 1.8). |

### 1.6 Objects and world

| Object | Fire | Water | Frost | Other |
|---|---|---|---|---|
| **Tree** | Becomes Burning Tree (3 rounds), then Charred Tree. Spreads each round: 14% per nearby tree/scaffold to ignite, 5% per nearby tile to set fire. | Burning tree → charred. | — | Axe: wood and sticks. Charred: charcoal. |
| **Scaffold** | Burns 2 rounds, then collapses; cannot be climbed while burning. | — | — | Climbable. |
| **Campfire / Forge** | Lights. | Doused. | Doused. | Stations: cooking, charcoal, rest; smelting, forging. |
| **Barrel (oil)** | Explodes: oil r 2, then fire r 2 (ignite), 5–9 fire damage within 1. | — | — | Non-fire break: spills oil r 1. |
| **Barrel (powder keg)** | Explodes: r 2, 10–16 physical, destroys neighbouring destructibles, fire r 1. Chains to neighbours. | — | — | |
| **Barrel (water / poison)** | — | — | — | Burst: leaves surface r 1. |
| **Crate** | Destroyed. | — | — | 8 HP; push, throw, smash. |
| **Herb bush** | Harvest lost for 12 rounds (not destroyed). | — | — | Herbs: healroot, emberroot, frostleaf, stormcap, nightshade. |
| **Boulder / Iron / Sulfur** | — | — | — | Pickaxe only. |
| **Well** | — | — | — | Source of water for flasks. |
| **Waygate / Chest / Stairs** | — | — | — | Not elemental. |

Terrain tiles (`TILES`) have only `water`, `pass` and `sight` flags, but terrain now has **ground state** (see 1.6a). Only grass and forest floor are fuel; dirt, sand, rock and wooden floor still have no elemental behaviour.

### 1.6a Ground state (Phase B)

`state.ground[cell] = { type, t? }` is a sparse layer for longer-lived states of the terrain itself, separate from `state.surfaces` (things lying on the ground). It is replicated to clients as deltas (`r` in snapshots) and drawn as soft dark patches (`groundL` in `renderer3d.js`).

| Ground | Made by | Lasts | Effect |
|---|---|---|---|
| **Scorch** | A fire surface expiring on grass or forest floor | rest of the level | Does not burn again. |
| **Mud** | A plain water puddle drying on grass, forest floor or dirt (not sand, not toxic water) | 8 rounds | Mired (movement halved, 2 rounds); smothers Burning; not fuel. Frost hardens it away. |

- **Grass fire (T1):** at the start of each round every burning cell lights each neighbouring fuel cell with probability 18% (grass) or 22% (forest floor) per burning neighbour; new fires burn 3 rounds. Cells with any surface on them (water, oil, ice...), scorch or mud do not catch. Capped at 400 burning cells. Trees, bushes and creatures on a lit cell catch as usual. Tuned on a 50×50-cell meadow: median burn about 90 cells (22 m²), at most about 400.
- **Fire-safe zones:** the start camp or village (13 m radius in level I, 6 m elsewhere; `levelInfo.safe`) and 3 m around any campfire or forge never catch from spread.
- **Slippery ice (M1):** stepping from firm ground onto ice slides you 1 m further the way you were going and ends the walk. Heavy creatures (bosses, armour 3+) also take 1–3 damage and lose their remaining movement. A shove that starts on ice goes 1 m further (Shield Bash).
- **Thin ice (M3):** ice over shallows (frozen shallows) cracks under a heavy creature (they get Wet) and shatters in any explosion or powder keg blast.
- **Panic (C2):** a burning enemy with water in reach heads for the nearest puddle, pool or shallows, and leaves fire on grass (50% per cell) and oil as it runs.
- **Elemental trails (C7):** Cinder Imps ignite grass or oil behind them; Frost Wisps freeze water behind them (alongside the Bog Slime's poison trail). Trails apply in combat.

### 1.7 Skills, items, crafting

**Elementalist skills (Phase C)** are learned by level-up (`CLASSES.elementalist.learn`): level 2 **Gust**, 3 **Stone Wall**, 4 **Thornvine**, 5 **Cleansing Rain**, 6 **Rockfall**, 7 **Whirlwind**, 8 **Tremor**, 9 **Regrow**.

| Skill | AP / cd / range | What it does |
|---|---|---|
| Gust (wind) | 2 / 1 / 6 | Wind over a 1 m area: everyone there is shoved 2 m from you; clouds drift, fires are fanned, torches blown out. |
| Whirlwind (wind) | 3 / 4 / self, r 2 | Everything within 2 m is hurled 1 m outward; clouds scatter. |
| Stone Wall (earth) | 2 / 3 / 6 | A 5-cell wall (about 2 m) across the target: blocks movement and sight for 6 rounds or 14 HP. Never on a creature or object. |
| Rockfall (earth) | 3 / 3 / 7 | Physical 5–9 (×Intellect) to a 1 m area, 30% stun, breaks barrels and crates, smothers fire. |
| Tremor (earth) | 2 / 4 / self, r 3 | 2–4 physical to grounded foes within 3 m and they turn Slippery; ice shatters. |
| Thornvine (nature) | 2 / 3 / 6 | Nature damage to the target; vines over 1 m root foes there. Friends in the vines are not rooted. |
| Cleansing Rain (nature) | 3 / 4 / 7, r 2 | Washes away poison, oil and blood; cures poison, oil, burning and corrosion on everyone; heals allies 2–4. |
| Regrow (nature) | 2 / 4 / self, r 2 | Scorched ground recovers, burnt trees grow back, allies heal 3–5. |

**Gear conduction (S10):** armour items have a `mat` (`metal`: iron mail and shield; `leather`, `wood`, `cloth`). Metal-clad creatures (also skeletons, bandits and the Warlord) take **+25% shock** and **+25% fire while Burning**. Leather or wood without any metal gives **−15% shock** and **−10% fire while Burning**.

**Skills:** Firebolt (fire, tile, ignites), Frost Ray (frost, freezes water/blood), Lightning Lash (shock, electrifies), Rain (water r 2, 3 AP), Acid Splash (poison puddle), Flare Arrow (fire, ignites), Frost Nova (frost burst around caster), Spit (poison glob), Shield Bash (knockback, slam, falls off ledges).

**Elemental items:**
- Pastes coat weapons or arrows: ember → fire, frost → frost, storm → shock, venom → poison. Coated hits add element damage, a status, and apply the element to the target tile.
- Flasks: water, oil, poison. Thrown flasks shatter into surfaces (r 1).
- Bombs: Firebomb (oil + fire, 4–7), Frost Grenade (frost, 4–7), Storm Jar (water + shock, 3–6), Powder Bomb (r 2, 9–15 physical explosion), Smoke Bomb (smoke r 1).
- Torch (off-hand light 2 bright / 5 dim): lights enemies and you; goes out when Wet; fire tool. Tinderbox lights fires.
- Weapons with an inherent element: Storm Staff (shock bolts).
- Use X on Y rules (`interact.js`): chop, mine, harvest, skin, fill flask at wells/barrels/water/puddles, douse, pour out, light campfire/forge/torch, ignite barrel, cook meat, burn logs to charcoal, smelt ore, picks and smashes locks, heal.

**Example chains in the README:** emberroot → ember paste → fire arrows → oil barrel next to bandits; burn tree → charcoal + sulfur → gunpowder → powder bomb.

### 1.7a Weather and wind (Phase D)

`js/sim/weather.js` holds two pure functions, `weatherAt(state)` and `windAt(state)`. Both depend only on `state.seed`, `state.time` and `state.levelInfo.weather` (the level's list of kinds, which replicates with the other globals), so host and clients agree with nothing extra on the wire. Weather changes every 3 game-hours (a pick from the level's list; its first entry is the sky the level opens with for the first 90 minutes). Wind changes every 2 hours: a direction (8 points) and a strength 0 calm / 1 breeze / 2 gale. Dawn turns clear skies into fog, and heat gives way to clear after dark. Levels: I Greenwood clear, rain, heat, fog; II Marsh rain, storm, fog, clear; III Barrow snow, fog, clear. A chip under the minimap shows the clock, weather and wind (tooltip explains), and `js/ui/weather.js` draws rain, snow, fog and haze over the 3D view.

| Weather | Effects (each round, near the party) |
|---|---|
| **Rain** | Fire cells go out 35% (burning trees 15%), burning creatures 25%; outdoor creatures get Wet 20%; 3 tries a round to leave a short puddle (`rain` flag: dries away without mud) on level ground or in hollows; grass fire ×0.3; puddles dry at half speed. |
| **Thunderstorm** | Rain, a gale, and a 15% chance per round of a strike. The round before, the log and a flash name the danger (`state.strike`); next round the bolt falls on a creature or tree picked by weight (metal armour ×3, Wet ×2, standing in water ×2, trees 1.5, plain 1). 6–11 shock through `gearMult` and Wet, plus the usual shock reactions at that cell (electrified water, oil, powder), and the cell or tree catches fire. Clouds cap the daylight at Dim. |
| **Snow** | Puddles freeze 20%/round, fire cells go out 10%, burning creatures 10%; grass fire ×0.5; ice melts at half speed. |
| **Fog** | Daylight capped at Dim; grass fire ×0.8; wind drops to calm. |
| **Dry heat** | Grass fire ×1.5; puddles dry ×1.6; ice melts ×1.6; rain puddles vanish. |

- **Wind (W2):** smoke and steam clouds drift one cell downwind each round in a gale (every other round on average in a breeze), as whole clouds. Fire spread weights each burning neighbour by direction: ×(1 + 0.6 × strength × cos) downwind, down to ×0.3 upwind. In a gale each outdoor lit torch has an 8% chance a round to blow out, and ranged shots are at −10 to hit (−5 when shooting with the wind; rangers differ, see F5). The Gust skill pushes things locally and also turns the global wind to its direction at gale strength for three rounds.
- **Time of day (W4):** fire spread ×1.25 by day, ×1 at dusk, ×0.8 at night and ×0.6 at dawn (dew); ice lasts about 1.7× as long at night as by day (it melts at 0.7 of a round per round against 1.2); puddles dry a little faster by day.
- **Pinning (tests, debugging):** `state.wx = 'rain'` or `{ kind, wind, day }` overrides the sky. Pinned weather has no wind and ignores the time of day unless it asks (`day: true`).

### 1.7b World set pieces (Phase E)

| Piece | Where | Behaviour |
|---|---|---|
| **Blast terrain (R5)** | any explosion of radius 2+ (powder bombs) and powder kegs | Trees (also burning or charred) become stumps and drop wood or charcoal; boulders shatter into stone; locked chests burst open. The walkable grid is re-baked, so felled trees open paths. |
| **Ice bridges (M2)** | frost on deep water | A cell of deep water takes ice (7 rounds, longer at night and under snow) and becomes walkable and pathable (`NavGrid.bridge`, synced from the surfaces in `buildIndex`, so clients agree). Fire on it melts it; blasts shatter it; when it goes, anyone standing on it is pulled to the nearest shore, soaked, and takes 2-4 frost damage. |
| **Oil seeps (H3)** | `oil_seep` (Marsh depot, tar pits) | 35% a round to leave a puddle of oil on a free cell around it. Renewable fuel and flasks; also a hazard. |
| **Steam vents (H2)** | `geyser` (Marsh ruins, Barrow ossuary) | Every 6 rounds (only near the party): a rumble the round before, then steam over 1.5 m that scalds (3-5 fire, fire-immune exempt) and soaks, and puts out flames. |
| **Hanging lanterns (H7)** | `lantern` (bandit camp, Marsh depot) | A light source (2 m bright, 5 m dim) with 3 HP. Break it (attack, arrow, blast) and its oil spills and ignites. |
| **Lightning rod (I4)** | forged from an iron ingot and two sticks (forge + hammer); plant it with *Use on ground* | In a thunderstorm it is picked with weight 12 (a knight in iron is 3 x 2), and a strike on it does nothing. |
| **Lens (I3)** | a flask melted with a stone at a lit forge | *Focus sunlight* on grass or a tree in daytime under clear or hot skies lights it with no fire source. Not used up. |
| **Swamp gas (H1)** | `ground` type `gas` in the Greenwood bog and the Marsh (levelInfo `gas` pockets) | Invisible (not drawn). Any fire or shock on a gas cell, a fire next to it (60% a round) or a burning creature walking in sets off the whole connected pocket: 4-8 fire damage to everyone in it, flames left behind. |
| **Traps (I6)** | `trap_powder`, `trap_frost`, `trap_oil` (gunpowder, frost paste or oil + flint, each with string); *Set trap* on the ground | Hidden object; the first enemy to enter the cell springs it (friends do not): a powder blast (7-11), a freeze, or an oil slick set alight. |
| **Beehives (H8)** | `hive` (Greenwood wolf site) | Broken, it looses a `bee_swarm` that follows the nearest creature and stings 1-2 a round for 6 rounds. Smoke or water drives it off, flames scatter it. If smoke is within 2 m when the hive is broken the bees stay drowsy and you get 1-2 honeycombs (heal 6-9, cure poison). |
| **Sluice gates (H6)** | `sluice` (Marsh) | *Open the gate* (1 AP) releases 8 volumes of water, which flows downhill. |
| **Frozen waterfalls (H9)** | `frozen_falls` (Barrow wisp pools) | 12 HP wall; fire does triple damage. Breaking it floods the ground below. |
| **Loose boulders (H4)** | `loose_rock` on the highest ground within 8 m of a site (Greenwood boss, Marsh ruin, Barrow pools) | Broken (blow, arrow, blast), they crash onto the site: 8-12 physical to everything within 1.5 m, 40% stun, rubble left behind. |
| **Flooding (H5)** | thunderstorms | 40% a round near the party, water is poured into a hollow and flows on its own. |
| **Spirits (I5)** | `flask_alcohol` (water + resin at an alchemy table) | Drink: heal 3-5 and cure poison. Throw: a flash fire in 2 m (5-8) that is gone at once. |
| **Quenching (I7)** | any forged weapon, armour or tool, used on water or oil within 10 m of a lit forge | Water: Tempered (+1 damage or armour). Oil: Oil-hardened (+2), but cracks and is lost half the time. Once per item. |
| **Barrow King phases (L3)** | `barrow_king` | At 2/3 and 1/3 of his health his will freezes water and oil within 7 and then 11 m of him and chills the party in range. |
| **Lava (L1)** | tile `LAVA` (Ashlands) | A wall to walk on. Frost makes a crust (7 rounds), water flashes to steam and makes a thin one (4 rounds); crust is a bridge for the nav grid like ice. Whoever is on it when it fails is pulled out and burns (10-14). Lava also ignites oil beside it and boils off puddles. |
| **Fire fissures (L1)** | `fissure` (Ashlands) | Like a geyser but fire: every 5 rounds, a rumble first, then flames and 3-5 fire damage on 1.5 m. |
| **Ashfall and sandstorms (L1, L2)** | weather kinds `ash` (Ashlands) and `dust` (Dunes) | Outdoors, 15% a round (30% in a gale) to be Blinded. Ash dims the day. Dust dries and buries puddles lying on sand. |
| **Lightning glass (L2)** | lightning on sand or ash | Leaves a `fulgurite` on the cell: *Gather glass* for shards, which make flasks (forge) and lenses (a stone). Lens glass no longer needs a flask. |

### 1.7c Polish (Phase F)

| Piece | Behaviour |
|---|---|
| **Environment preview (F2)** | `js/sim/preview.js` (`previewElement`, pure on state, map and the viewer's index). While aiming a skill or a throw, the tile tip lists what it will do: "Oil ignites and spreads ×14", "Water freezes ×6", "Water is electrified", "Swamp gas explodes", "Ice bridge forms", barrels, trees, and creatures (immune, weak, resists, wet and shocked, allies marked ⚠). It is a first-order reading of the rules, not a dry run, so it ignores chains that start from the first reaction. No new art: the text sits in the existing tip. |
| **Elemental kill bonus (F3)** | A kill whose last blow came from the world (no attacker, a damage-over-time tick, shock on a wet target, a physical blow on a frozen or brittle one) pays half again as much XP (not for bosses) and is counted in `state.envKills` for the level (replicated; reset on each level). The log says "Elemental kill!". |
| **Persistent scars (F4)** | Scorched ground was already permanent. Now blasts of radius 2+ leave a `crater` in the middle 60% (mires whoever crosses, never fuel), and freezing a shallow pond leaves `rime` after the ice thaws (slippery when bare). `state.ground` is already replicated and is dropped when the level changes. |
| **Class synergy (F5)** | Rangers ignore the gale penalty on ranged attacks, gain +5 to hit per wind strength shooting downwind and take -5 shooting into a gale. Alchemists carry a field kit: alchemy recipes work anywhere (the strong poison brew still needs a real table). |

### 1.8 Light

Light sources include campfires, forges, fire surfaces, burning trees, glowing creatures (imps, wisps), electrified water and torches. **Steam caps light at dim; smoke makes darkness; fog and storm clouds cap daylight at dim.** Wet puts out torches; dousing fires darkens the area.

### 1.9 Enemies and elements

| Enemy | Element role |
|---|---|
| Bog Slime | Poison immune, fire −25%. Leaves a poison trail. Spits poison. |
| Cinder Imp | Fire immune, frost −50%. Glows. Fire bolts. Leaves fire on death. |
| Frost Wisp | Frost immune, fire −50%. Glows. Frost rays. Leaves frost on death. |
| Storm Cultist | Shock 50%. Casts Lightning Lash and Rain; bolder in a thunderstorm. |
| Restless Bones | Poison immune, shock −25%. |
| Barrow King | Poison immune, frost 75%, fire −25%. Frost Nova. |
| Ash Husk | Fire 50%, poison immune. Slams its foe 3 m: into lava, deep water or off a ledge it is a kill. |
| Bandit Archer | Fire arrows (Flare Arrow): lights oil, kegs, gas and grass under the party, when its own side is clear. |
| Storm Giant | Shock 75%. Rain then bolt (see H), and a slam that hurls its foe. |
| Wolves, bandits, Dire Wolf, Warlord | No elemental role (physical). |

### 1.10 AI and bots

- One utility-based brain (`bots.js`) plays player bots and the **smart** enemy brain (`enemyBrain: 'smart'`, the default). It scores every legal action by expected value: hit chance (light, wind), resistances, kills, statuses and predicted surface chain reactions (oil fires, poison explosions, electrified pools, freezing, barrel blasts, gas pockets, grass fires). Friendly fire weighs 1.4× enemy damage.
- Path finding and positioning use `hazardCost(G, e)`: the cost of standing on a cell for one particular creature (see 1.10a for what it knows). Beasts (wolves) still treat fire as 30 and keep 2.5 m from a lit campfire, forge or player torch (`ai.js` and `bots.js`).
- `enemyBrain: 'basic'` (`ai.js`) is the deliberately simple comparison baseline: use a skill, else attack, else walk at the nearest foe, avoiding fire, electrified water and poison only. It has none of the tactics below (it does cast the same skills, so archers loose a fire arrow and husks slam without any thought for the terrain).

### 1.10a How NPCs use and avoid the elements

Everything here belongs to the smart brain and is shared with the player bots (so bots also steer clear of their own hazards). It is a first-order reading of the rules, evaluated each turn and never changing the game: the helpers in `js/sim/tactics.js` only read the world. Each decision takes one cheap snapshot of the surfaces, ground and objects (where fire will creep, which gas pockets are hot, which vents are about to burst), and the searches are bounded (flood fills of at most 160 cells, shoves of at most 3 m).

**Using the terrain as a weapon**
- **Shoves.** Slam (3 m, Ash Husk and Storm Giant; enemies can now target players with it, before this only players could use skills aimed at "an enemy") and Shield Bash are valued by replaying the shove on paper: lava (about 12 fire damage and a kill if that finishes the target), deep water (a soaking and a cold dunk), a ledge (2–3 per level of drop), a wall or body (3), or simply onto worse ground (fire, live current, poison, a vent about to burst, grass in the path of a fire) than the target stands on now. Pushing a foe *out* of a hazard is worth less than a plain shove.
- **Setting things off near the party.** Fire and sparks into an oil slick, a strong poison cloud, a powder keg or oil barrel, **a swamp-gas pocket** (the whole pocket goes: everyone in it takes a fireball) or dry grass (the flames creep to creatures on neighbouring fuel, faster downwind and in heat) are valued by what they will do to each creature caught, friends counted against the shot. Bandit archers carry fire arrows for exactly this. A fighter within reach of a hanging lantern (in practice an archer) also **shoots it down** when its oil would land on the other side and not on its own.
- **Set-up and finish.** Water or rain on foes is valued as a set-up when anyone on the side can shock or freeze (Storm Cultists: rain, then a bolt on the soaked target, which is worth half again as much and stuns); lightning into a puddle or pool the foe stands in is valued over the whole connected pool; frost on a pool they wade in freezes them. Storm Cultists and the Storm Giant value rain and lightning 30% higher while the sky is a thunderstorm.

**Avoiding self-harm** (the hazard cost; 0 is safe, 3 is worth leaving, 5 is urgent)
- Fire, steam, poison, live (electrified) water, a gas pocket with a flame touching it, a fissure or geyser one round from bursting, lava crust or an ice bridge about to fail, the water around someone a bolt is about to strike, grass beside a fire (by how likely it is to catch next round: more with several flames, downwind, in heat; less upwind and in rain), thorn vines, and a strong poison cloud or oil slick beside flames.
- Softer, capped risks that a foe *could* cause: standing in a pool when the other side has lightning or frost, or when a friendly caster has lightning; oil, resin or gas when the other side has fire; near a keg, oil barrel or lava edge when shoves or sparks are about; under a lantern when the other side shoots.
- It scales with the creature: immune creatures wade through (an imp in flames, a slime in poison), resistant ones fear less (cultists in live water), vulnerable ones fear more (bones and the Glass Colossus in live water, slimes and wisps in fire). A creature that stands in a hazard of 5 or more leaves it before anything else; a melee fighter does not walk up to a foe through flames or onto a cell that is about to burn.
- **Spread out.** Ranged units keep out of a huddle when the other side has area attacks (fire, lightning, frost).

**Wind, weather and light**
- Archers pick a firing position with the wind at their back (a gale spoils a shot by 10, by 5 with the wind behind; rangers are the exception, see F5). Fire users avoid dry grass downwind of their target (a grass fire runs back at them); fire creatures prefer standing on fuel upwind of their foes so their trail lights the ground between them; wisps like standing in water. Ranged darkvision units still lurk in unlit tiles.
- Storm-born enemies are bolder in a thunderstorm (above); everyone steers clear of the water a pending lightning bolt will run through.

**Their own nature**
- Fire-immune creatures ignore flames, steam and vents; poison-immune ones ignore poison; frost-vulnerable ones are warier of ice. Creatures that fire cripples (the Marsh Hydra stops regrowing, slimes, wisps, the Barrow King) pick whoever carries fire (spells, fire bombs, ember paste, a lit torch) first, and a burning one still runs for water.

**Not done on purpose:** melee fighters do not lure foes onto hazards (they only shove them there); the basic brain has none of this; darkvision melee does not prefer shadows. Hydra and Barrow King mechanics are unchanged.

### 1.11 Levels

| Level | Elemental theme |
|---|---|
| I. Greenwood Road | Morning (10:00), grass/forest that burns. Slimes and poison in the gas bog; oil barrels and lanterns at bandit camps; a hive and loose boulders; the Dire Wolf fears fire. |
| II. Smugglers' Marsh | Dusk to night (19:20), water everywhere. Storm cultists (rain + lightning), oil depot with oil seeps, powder kegs, imps, a geyser, a sluice gate, the Hydra and the Warlord. |
| III. Frozen Barrow | Night (22:00), snow. Wisp pools (freezing water), ossuary with geysers, a frozen waterfall, the dead see in the dark, Barrow King. |
| IV. Ashlands | Afternoon (15:00), ash and lava (deep water, shallows, sand, grass and forest are re-skinned by the level `palette`). Ashfall blinds, fire fissures, scarce water so frost and steam matter, Ash Husks, Cinder Imps, Magma Warden. |
| V. Dune Wastes | Morning (09:00), sand (grass and forest re-skinned). Sandstorms blind and bury puddles, an oasis, lightning leaves glass, lightning rods, scorpions, Storm Giant, Glass Colossus (weak to shock). |

Wet sites sit in hollows at water level. Per-biome rules and the visual checklist are in [BIOMES.md](BIOMES.md).

### 1.12 Visual status (VFX audit)

Audit of every element, surface, reaction, transition, state and world piece above against the newer VFX (`js/render/vfx/*`, `js/render/renderer3d.js`, `vfx-showroom.html`, `docs/ELEMENTAL-VFX.md`, `docs/VFX-HANDOFF.md`). Each claim was checked in the code.

- **✅ Updated**: the new shader/volume/ribbon visual is what the game draws (or, where the row says "showroom only", exists only in `vfx-showroom.html`).
- **⚠️ Legacy**: only old/basic rendering: flat `MeshStandardMaterial` decals, generic `boom`/`beam`/`puff` particles, 2D weather overlay, or a flat tile colour.
- **❌ Missing**: no 3D visual at all (a HUD status chip or log line does not count).
- Showroom names are the entries in `vfx-showroom.html` (scene list, "Surface transitions" and "Smoke and fog" groups from `js/render/vfx/transitions.js`).
- Surface transitions come in two forms. The showroom demos (`transition-preview.js`, `flameGrowth` hook) are full shader fronts over one disc. In the game, `rebuildSurfaces` diffs the simulation's surfaces against the previous rebuild (`startTransitions`, logic in `vfx/surface-transitions.js`) and runs **per-cell live transitions** for water→ice (front from the freeze reaction's tile, 85 ms per cell, capped at 1.5 s), oil→fire (the rules' own spill delay `h`, flames grow with it via `fireGrow`) and new water without `h` (rain/melt: staggered fade-in). The old surface stays as a ghost and fades out under the new one. Level loads, scene resets and changes of more than 400 cells do not animate. Spills still fade in hop by hop via `fadeSpills`. Every other pair swaps its decal at the next rebuild.

**How fx are keyed.** `applyElement` and the surface transitions in `rules.js` emit `{type:'react', element, reaction, x, y, as}` (reactions: `steam`, `freeze`, `melt`, `ignite`, `explode`, `smother`, `blow`, `grow`, `shatter`, `wash`, `shock`). `addFx` looks up `ELEMENT_FX[element][kind]` (kind = fx type `beam`/`boom`, or the reaction name); anything without an entry falls back to the generic fx named by `as` (`puff` / `boom` / `flare`). Skills emit only the cast fx; its `element` is derived from the skill's `damageType`/`effectType`. `strike()` in `rules.js` (damage + `applyElement` + riders such as Corroded for poison) is the one entry point abilities, weapon coats and throws use; element colours live in `js/sim/elements.js`.

#### Elements and materials (`applyElement`)

| Element | Visual status | Effect / path |
|---|---|---|
| water | ✅ Updated | `js/render/vfx/water.js` `shadeWater`, `openWater`, `waterSpray`; showroom 'Water' |
| blood | ⚠️ Legacy | plain `MeshStandardMaterial` decal, `SURF_COL.blood` in `renderer3d.js` (constructor loop over `SURF_COL`) |
| oil | ✅ Updated | `js/render/vfx/oil.js` `oilMaterial`; showroom 'Oil slick' |
| poison | ✅ Updated | `js/render/vfx/poison.js` `poisonMaterial`, `bubbleCycle`; showroom 'Poison pool' |
| fire | ✅ Updated | `js/render/vfx/fire.js` `flameMaterial`, `scorchMaterial`; showroom 'Single flame', 'Patch', 'Large patch', 'Slope' |
| frost | ✅ Updated | `js/render/vfx/frost.js` `iceMaterial`, `frostCast`; showroom 'Ice sheet', 'Frost Ray', 'Frost Nova' |
| shock | ✅ Updated | `js/render/vfx/lightning.js` `lightning`, `js/render/vfx/electric-water.js`; showroom 'Lightning Lash', 'Electrified water' |
| smoke | ⚠️ Legacy | in game: `this.p.smoke` sprite particles (`rebuildSurfaces`). New volume exists only as showroom 'Smoke · Rising plume' (`js/render/vfx/smoke.js` `smokeVolume`) |
| wind | ⚠️ Legacy (dedicated, simple) | `ELEMENT_FX.wind` in `renderer3d.js`: Gust `beam` = particle streak, Whirlwind `boom` = flat ring + swirl, `react/blow` = torch blown out. Built from particles/meshes, no shader volume yet |
| earth | ⚠️ Legacy (dedicated, simple) | `ELEMENT_FX.earth`: `boom` = dust ring + falling grit, `react/smother`, `react/shatter` (cracked ice); Stone Wall is still a plain rock mesh (`rebuildStatic`, case `stone_wall`) |
| nature | ⚠️ Legacy (dedicated, simple) | `ELEMENT_FX.nature`: `boom` = green ring + rising leaves, `react/grow` (scorch recovers); vines are still a flat ground decal (`groundL`) |
| salt | ⚠️ Legacy | thrown item arc; `react/melt` (salt on ice) is a small particle puff; no surface or ground visual |
| resin | ⚠️ Legacy | flat `groundL` decal (`GROUND.resin` colour) |

#### Surfaces (`state.surfaces`)

| Surface | Visual status | Effect / path |
|---|---|---|
| water (puddle, pool, shallows) | ✅ Updated | `water.js` `shadeWater`/`openWater`; showroom 'Water' |
| blood | ⚠️ Legacy | flat decal layer `this.surf.blood` |
| oil | ✅ Updated | `oil.js` `oilMaterial`; showroom 'Oil slick' |
| oil, congealed (`s.c`) | ✅ Updated | `oil.js` `oilMaterial`: `surfItem` paints congealed cells white, the shader reads it as `cold` (no flow, no rainbow film, waxy crust with pale flecks; edge to liquid oil blends). Thawing swaps back instantly |
| poison | ✅ Updated | `poison.js`; showroom 'Poison pool' |
| fire | ✅ Updated | `fire.js` volumetric flames via `fireTiles`/`updateFlames` + `scorchMaterial`; showroom 'Patch' |
| ice (incl. ice bridge over deep water, thin ice) | ✅ Updated | `frost.js` `iceMaterial`, `iceChips`; showroom 'Ice sheet' |
| steam | ⚠️ Legacy | `this.p.steam` sprite particles |
| smoke | ⚠️ Legacy | `this.p.smoke` sprite particles (volume is showroom only) |
| electrified water | ✅ Updated | `electric-water.js` `electricWaterMaterial`; showroom 'Electrified water' |
| electrified blood / steam (`s.e`) | ✅ Updated | `rebuildSurfaces` feeds them into `chargedWater` (`electric-water.js` arcs) like electrified water; steam uses `STEAM_CHARGE_FILL`. Other charged types (e.g. smoke) still use the additive purple `this.elec` decal |
| lava crust (`crust`) | ⚠️ Legacy | flat standard-material decal, `SURF_COL.crust` |

#### Reactions, matrix 1.3 and named callouts (G)

| Reaction | Visual status | Effect / path |
|---|---|---|
| Fire on bare ground / campfire / forge / burning tree or scaffold | ✅ Updated | `fire.js` flame volumes (`updateFlames`); showroom 'Single flame', 'Burning bandit' |
| Oil + fire → whole slick ignites (Spark Ignition on shock) | ✅ Updated | new fire; live in game: oil fades out and flames grow along the spill's hop delay; shader version in showroom: 'Oil → Fire · Ignition' (`transitions.js` `ignition`, `ignitionAt`) |
| Oil + frost → Congealed Oil | ✅ Updated | surface turns waxy (see surfaces); the reaction fx is still a `puff` |
| Oil + water slides off, oil + earth/salt/wind | ⚠️ Legacy | no visual beyond surface removal / `puff` |
| Poison + fire/shock → Toxic Blast | ✅ Updated | poison explosion in `explosion.js`; showroom 'Poison explosion' |
| Water/blood + fire → Steam Burst | ⚠️ Legacy | `puff` + steam sprite particles |
| Water/blood + frost → Flash Freeze | ✅ Updated | `frost.js` `iceMaterial`; showroom 'Ice sheet'; live in game as a per-cell front (water → ice only; blood still swaps); shader version in showroom: 'Water → Ice · Freeze' |
| Water/blood + shock → Chain Lightning | ✅ Updated | `electric-water.js` `dischargePaths`, `waterSpray`; showroom 'Electrified water' |
| Ice + fire → melts to water | ⚠️ Legacy | decal swap + `puff`; no melt animation (thaw only in showroom 'Ice sheet' Thaw button) |
| Ice bridge (frost on deep water) | ✅ Updated | `iceMaterial` on deep water |
| Fire + water → steam, fire + frost → extinguished | ⚠️ Legacy | `puff` / steam particles |
| Steam + frost → condenses; steam + shock → electrified | ⚠️ Legacy (condense) / ✅ Updated (electrified) | condense is a `puff`; the charged cloud draws the electric-water arcs |
| Smoke + water → knocked down to water | ⚠️ Legacy | decal swap |
| Dry ground + water (rain) → puddle | ✅ Updated | end state `shadeWater`; live in game as a staggered per-cell fade-in; shader version in showroom: 'Dry ground → Water · Rain' |
| Detonation (keg / oil barrel / powder bomb) | ✅ Updated | fire explosion in `explosion.js`; showroom 'Explosion' |
| Gas Explosion (swamp gas) | ✅ Updated | fire explosion in `explosion.js`; showroom 'Explosion' |
| Shatter / Brittle (physical hit on frozen or chilled+rooted) | ⚠️ Legacy | `frozenShell` is removed; hit uses generic `hit` flash. No shatter-specific fx |
| Lava Crust (frost/water on lava) | ⚠️ Legacy | `crust` decal + `puff` |
| Lightning strike (storm bolt) | ✅ Updated | `lightning.js` via `bolt` fx (`rules.js` weatherTick) |
| Frost Nova / Frost Ray | ✅ Updated | `frost.js` `frostCast` (`element:'frost'` tag in `skills.js`); showroom 'Frost Nova', 'Frost Ray' |
| Firebolt / Flare Arrow / other projectiles | ⚠️ Legacy | `proj` = small coloured sphere (`addFx` case `proj`); the brief's compact-burn projectile is not implemented |
| Lightning Lash | ✅ Updated | `lightning` ribbon; showroom 'Lightning Lash' |
| Rain skill / Cleansing Rain | ⚠️ Legacy | `rain` fx = 90 falling particles |

#### Surface transitions (state A → state B)

| Transition | Visual status | Effect / path |
|---|---|---|
| Water → Ice (freeze) | ✅ Updated (live per cell) | game: `surface-transitions.js` front from the freeze reaction; showroom: 'Water → Ice · Freeze', `transitions.js` `freeze` |
| Dry ground → Water (rain) | ✅ Updated (live per cell) | game: staggered fade-in; showroom: 'Dry ground → Water · Rain', `transitions.js` `rain` |
| Oil → Fire (ignition) | ✅ Updated (live per cell) | game: oil ghost fades out, flames grow with the spill delay; showroom: 'Oil → Fire · Ignition', `transitions.js` `ignition` + `ignitionAt` |
| Smoke rising / Fog ground mist | ✅ Updated (showroom only) | 'Smoke · Rising plume', 'Fog · Ground mist' (`smoke.js` `smokeVolume`); not used by the game |
| Ice → Water (thaw) | ⚠️ Legacy | showroom 'Ice sheet' + Thaw button shows frost retreating, but no sim-driven transition |
| Fire → Scorch (burnt out) | ⚠️ Legacy | fire decal removed, `groundL` dark patch appears |
| Water → Steam, Water → Mud, Oil → Poison, Poison → Fire, etc. (all other pairs) | ❌ Missing | no transition defined in `transitions.js`; plain swap |

#### Ground states (`state.ground`)

| Ground | Visual status | Effect / path |
|---|---|---|
| Scorch | ⚠️ Legacy | `groundL` soft dark decal (`GROUND.scorch`) |
| Mud | ⚠️ Legacy | `groundL` decal |
| Vines | ⚠️ Legacy | `groundL` decal, no plant geometry |
| Resin | ⚠️ Legacy | `groundL` decal |
| Crater | ⚠️ Legacy | `groundL` decal |
| Frosted pond (rime) | ⚠️ Legacy | `groundL` decal; the frost-mask look of `iceMaterial` is not used |
| Snow | ⚠️ Legacy | `groundL` decal (white) |
| Swamp gas | ❌ Missing | filtered out of `groundL` on purpose (invisible); only its explosion is a generic `boom` |

#### Weather, wind, light

| Condition | Visual status | Effect / path |
|---|---|---|
| Rain, snow, fog, heat haze overlay | ⚠️ Legacy | 2D canvas `js/ui/weather.js` `initWeather`; the 3D fog volume (showroom 'Fog · Ground mist') is not wired |
| Ashfall / sandstorm | ❌ Missing | no overlay or particle for weather kinds `ash` / `dust` (only palette and light) |
| Thunderstorm flash + warning | ⚠️ Legacy | warning is a generic `boom` + log; the bolt itself is Updated |
| Wind drift of smoke / steam / flames | ❌ Missing | sim moves the cells; no wind streaks, bend or lean in flames |
| Time of day / night | ✅ Updated | `daylight` uniform in `iceMaterial`, `oilMaterial`, `poisonMaterial`; showroom Night button |
| Fire, torch, forge point lights | ✅ Updated | `updateFlames` light pool, fire palette/intensity sliders (`settings.js`) |

#### Creature states and statuses

| State | Visual status | Effect / path |
|---|---|---|
| Burning | ✅ Updated | `updateFlames` flame volumes on the creature; showroom 'Burning bandit' |
| Chilled | ✅ Updated | `frost.js` `chillMotes`; showroom 'Chilled bandit' |
| Frozen | ✅ Updated | `frost.js` `frozenShell`; showroom 'Frozen bandit' |
| Poisoned | ✅ Updated | `poison.js` bubbles (`updateLiquids`); showroom 'Poisoned bandit' |
| Oiled | ✅ Updated | `oil.js` `oilDrips`; showroom 'Oiled bandit' |
| Frozen items (crate, chest, barrel, pile) | ✅ Updated | `frozenShell(g, box)`; showroom 'Frozen items' |
| Wet | ✅ Updated | `statuses.js` `statusMotes` (Water beads running down the body), drawn from `updateCreatures`; showroom 'Creature statuses' (visual review pending) |
| Shocked / Stunned / Static | ✅ Updated | `statuses.js` `statusMotes` (sparks / orbiting stars / inward motes), drawn from `updateCreatures`; showroom 'Creature statuses' (visual review pending) |
| Rooted | ✅ Updated | `statuses.js` `statusMotes` (thorn shoots at the legs), drawn from `updateCreatures`; showroom 'Creature statuses' (visual review pending) |
| Singed | ✅ Updated | `statuses.js` `statusMotes` (soot flecks and embers), drawn from `updateCreatures`; showroom 'Creature statuses' (visual review pending) |
| Slippery, Mired | ✅ Updated | `statuses.js` `statusMotes` (ground glints / mud clumps), drawn from `updateCreatures`; showroom 'Creature statuses' (visual review pending) |
| Blinded | ✅ Updated | `statuses.js` `statusMotes` (grey haze over the eyes), drawn from `updateCreatures`; showroom 'Creature statuses' (visual review pending) |
| Corroded | ✅ Updated | `statuses.js` `statusMotes` (lime acid bubbles), drawn from `updateCreatures`; showroom 'Creature statuses' (visual review pending) |
| Resolute, Nightsight | ✅ Updated | `statuses.js` `statusMotes` (sand shimmer / violet eyes), drawn from `updateCreatures`; showroom 'Creature statuses' (visual review pending) |
| Knockback / slide / fall | ⚠️ Legacy | `hit` flash and movement only |

#### World objects and hazards (F, 1.6, 1.7b)

| Object / piece | Visual status | Effect / path |
|---|---|---|
| Burning tree / burning scaffold | ✅ Updated | `updateFlames` (`burning_tree`, `burning_scaffold`) |
| Campfire / forge (lit) | ✅ Updated | `updateFlames` flame volumes + light |
| Powder keg / oil barrel explosion | ✅ Updated | fire explosion in `explosion.js` |
| Water / poison barrel burst | ⚠️ Legacy | `splash` ring + particles |
| Steam vent (geyser) | ⚠️ Legacy | static mesh + generic `boom` + steam sprites; rumble is a `puff` |
| Fire fissure | ⚠️ Legacy | static emissive boxes (`case 'fissure'`) + generic `boom` |
| Oil seep | ⚠️ Legacy | static dark discs (`case 'oil_seep'`); spilled oil it leaves is Updated |
| Hanging lantern | ⚠️ Legacy | static mesh with emissive box; spill is Updated oil, ignition is Updated fire |
| Lightning rod | ⚠️ Legacy | static mesh; the strike on it is Updated (`bolt`) |
| Frozen waterfall | ⚠️ Legacy | translucent flat-shaded cones (`case 'frozen_falls'`), not `frozenShell` |
| Beehive / bee swarm | ⚠️ Legacy | static mesh; swarm is 14 small spheres |
| Sluice gate / flood | ⚠️ Legacy | static mesh; flowing water is Updated water decals |
| Loose boulders / rockfall / rubble | ⚠️ Legacy | static mesh, `debris` particles |
| Traps | ⚠️ Legacy | static disc; the blast/freeze/oil results are a mix (see above) |
| Fulgurite (lightning glass) | ⚠️ Legacy | static cones |
| Lava lake | ⚠️ Legacy | flat tile colour `TILE_COL[T.LAVA]`, no animated shader |
| Lens focus (sunlight ignition) | ❌ Missing | no beam or glint; the resulting fire is Updated |
| Quenching (forge, water/oil) | ❌ Missing | only a `puff` at best, no hiss/steam fx |
| Blast terrain (trees felled, boulders shattered) | ⚠️ Legacy | `debris` particles |
| Crate / chest destroyed | ⚠️ Legacy | `chips` particles |

---

## Part 2 — Gaps found in the current system

| # | Gap | Where it shows |
|---|---|---|
| | **Status:** all of G1 to G15 are closed. G2, G3, G8, G9 by Phase A; G1, G10, G11 by Phases A and B; G13 and G14 by Phase C; G7 by Phase D; G4, G5, G6 by Phase E; G12 and G15 by Phase F and later work. Where a gap was closed by design rather than by code (dirt and sand do not burn, doors do not exist), the row says so. | |
| G1 ✅ | *(Grass and forest floor now burn: T1, T4; dirt, sand, rock, ash and floors stay inert on purpose: they hold no fuel, though oil on them still burns)* Grass, forest floor, dirt, sand and wooden floors are inert. Only trees and scaffolds are fuel. | Level I (grass and forest) has the least element play. |
| G2 ✅ | Fire makes no smoke. Smoke only comes from smoke bombs. *(Fixed: T2)* | Burning forests do not affect vision. |
| G3 ✅ | *(Fixed: R1)* Shock only affects water, blood and steam. It does not ignite oil, poison or powder. | Storm cultists near oil depots are harmless to bandits. |
| G4 ✅ | *(R5: blasts fell trees, shatter boulders, burst locked chests and bring down ruin walls; there are no doors in the game)* Explosions only damage creatures, barrels and crates. | Trees, boulders and walls are unaffected. |
| G5 ✅ | *(Fixed: M1, M3; slides, cracks under heavy creatures and shatters in blasts; deep ice bridges fail on their own)* Ice only chills. No sliding, no breaking. | Shield Bash on ice behaves like Shield Bash on dirt. |
| G6 ✅ | *(Fixed: M2; plus lava and deep water as shove hazards)* Deep water is a hard wall. | No frost-bridge or drowning play. |
| G7 ✅ | *(Fixed: W1–W4)* No weather or wind. Rain is a local spell. | Marsh "everything is wet" is told but not simulated. |
| G8 ✅ | *(Fixed: R1, R3)* Oil and poison react to very little (no frost or shock reaction; water slides off oil). | Cold and electric tools are weak against them. |
| G9 ✅ | *(Fixed: R2)* Steam is inert except for light and shock. | Fire on water is not a weapon. |
| G10 ✅ | *(Fixed: C1 fear of fire, C2 panic, burning runners spread fire; a frozen creature keeps its cell and blocks it like any body)* Beasts have no fear of fire; burning creatures do not spread fire; frozen creatures are not obstacles. | AI ignores the elemental state except for pathing cost. |
| G11 ✅ | *(Scorch, mud, crater, rime, snow; ash is a terrain of the Ashlands)* No elemental terrain states (mud, snow, ash, scorched ground). | Aftermath of a fight leaves no mark. |
| G12 ✅ | *(Fixed: F4; scars last for the level, and scorched ground regrows only through the Nature skill by design)* No persistent consequences (scars) or regrowth. | Levels reset visually. |
| G13 ✅ | *(Fixed: S1–S3, S4–S9)* Missing elements: wind and earth/nature. | Elementalist has fire, frost and shock only. |
| G14 ✅ | *(Fixed: S10)* Metal and armour are not elemental (no conduction, no heat). | Gear choice is purely armour value. |
| G15 ✅ | *(Fixed: F1, plus on-screen toasts, per-player credit and a per-level elemental-kill counter)* Reactions are not named or surfaced to players as combos. | Players learn from the log only. |

---

## Part 3 — Idea catalogue

Each idea has an ID. **Effort:** S (a day or less, mostly `rules.js`), M (a few days; new data, UI or AI), L (new system or art). **Touches** lists the files most likely to change. Priority is proposed in Part 4.

### 3.1 Terrain and fuel (closes G1, G2, G11, G12)

| ID | Idea | Effort | Touches |
|---|---|---|---|
| T1 | **Grass fire.** Grass and forest floor catch fire from adjacent fire with a probability per round, burn a few rounds, and leave scorched ground. Faster at dusk and night or when dry; Wet cells do not ignite. | M | `rules.js`, `tiles.js`, `renderer3d.js`, `ai.js`, `bots.js` |
| T2 | **Smoke from fire.** Burning trees, oil fires and grass fires emit smoke that blocks light. Water on fire also makes smoke. | S | `rules.js`, `light.js` |
| T3 | **Mud.** Water on dirt or grass makes mud: halves movement, gives cover against fire. Frost on mud hardens it. | M | `rules.js`, `tiles.js`, `game.js` (movement) |
| T4 | **Scorched ground and ash.** Burnt tiles stop spreading fire, yield ash, and dry out. Burnt trees regrow slowly. | M | `rules.js`, `worldgen.js` |
| T5 | **Burnable buildings.** Wooden floors, doors and crates burn; a burning floor can drop occupants to the storey below. Village hub protected. | L | `stairs.js`, `map.js`, `rules.js` |
| T6 | **Hay bales and wooden bridges.** Hay burns fast; bridges collapse and can cut off pursuers. | M | `objects.js`, `worldgen.js` |
| T7 | **Snow and dry-ground variants.** Level themes change fire spread, freezing speed and surface lifetimes. | M | `levels.js`, `rules.js` |

### 3.2 Reactions between existing elements (closes G3, G4, G8, G9)

| ID | Idea | Effort | Touches |
|---|---|---|---|
| R1 | **Shock ignites oil, poison and powder.** Lightning on oil lights it; on a powder keg detonates it; on poison explodes it. | S | `rules.js`, `bots.js` |
| R2 | **Steam scalds.** Steam deals 1–2 fire damage per round and lowers hit chance. | S | `rules.js`, `game.js` |
| R3 | **Frost on oil.** Oil congeals: no Oiled slow, no ignition until it thaws; or an ice crust seals it. | S | `rules.js` |
| R4 | **Flammable poison clouds.** Poison spreads as a gas that thins over time; blast scales with cloud size. | M | `rules.js` |
| R5 | **Blast terrain.** Powder bombs and kegs fell trees, clear boulders and open weak walls or locked doors. | M | `rules.js`, `map.js` (nav re-bake) |
| R6 | **Quicklime + water.** Exothermic: steam and burns without fire. | S | `items.js`, `recipes.js`, `rules.js` |
| R7 | **Acid.** Corrodes armour and dissolves scaffolds, ropes and locks; water dilutes it. | M | `rules.js`, `items.js`, `interact.js` |

### 3.3 Movement and ice (closes G5, G6)

| ID | Idea | Effort | Touches |
|---|---|---|---|
| M1 | **Slippery ice.** Entering ice slides the mover 1–2 m; heavy creatures can fall. Pairs with Shield Bash and ledge falls. | M | `game.js` (movement, knockback), `rules.js` |
| M2 | **Frozen deep water bridge.** Frost on deep water makes walkable ice that breaks under fire or a blast. | M | `map.js`, `rules.js` |
| M3 | **Thin ice.** Frozen shallows break under heavy creatures or explosions, dropping them into water. | S | `rules.js`, `game.js` |
| M4 | **Quicksand and sinkholes.** Slow-trap tiles that stone or frost can neutralise. | M | `worldgen.js`, `rules.js` |

### 3.4 Weather and wind (closes G7, G13)

| ID | Idea | Effort | Touches |
|---|---|---|---|
| W1 | **Per-level weather.** Rain (wets, slowly douses, fills hollows), snow, fog, heat and dry wind. Level defs choose weather. | L | `levels.js`, `game.js`, `rules.js`, `renderer3d.js`, `net/*` |
| W2 | **Wind direction.** A global vector that pushes smoke, steam and gas, biases fire spread, and blows out torches. Gust skill/item changes it locally. | L | `rules.js`, `light.js`, `skills.js` |
| W3 | **Lightning storms.** Strikes the tallest or most metallic target in storm weather. | M | `game.js`, `rules.js` |
| W4 | **Time-of-day effects.** Frost lasts longer at night; fire spreads faster by day; dew and fog at dawn. | M | `light.js`, `rules.js` |
| W5 | **Water currents.** Rivers carry oil, poison or fire downstream. | L | `rules.js`, `map.js` |

### 3.5 New elements, statuses and skills (closes G13, G14)

| ID | Idea | Effort | Touches |
|---|---|---|---|
| S1 | **Wind skills:** Gust (push creatures and surfaces), Whirlwind. | M | `skills.js`, `rules.js` |
| S2 | **Earth skills:** Stone Wall (temporary obstacle and cover), Rockfall, Tremor. | M | `skills.js`, `map.js` |
| S3 | **Nature skills:** Thornvine (Rooted), Cleansing Rain (cure poison/burning, wash puddles), Regrow. | M | `skills.js`, `rules.js` |
| S4 | **Rooted status** (cannot move; fire frees, frost makes brittle). | S | `rules.js` |
| S5 | **Singed.** Aftermath of Burning; next fire hit does more. | S | `rules.js` |
| S6 | **Static.** Shock builds stacks; 3 stacks discharge into adjacent creatures. | M | `rules.js` |
| S7 | **Slippery** (from ice/oil/slime): chance to lose footing. | S | `rules.js`, `game.js` |
| S8 | **Blinded** (smoke, steam, flash): shorter sight, hit penalty. | M | `light.js`, `game.js` |
| S9 | **Corroded** (acid): armour reduction until repaired at a forge. | S | `rules.js`, `entities.js` |
| S10 | **Hot armour / conductive gear.** Metal armour takes extra shock and extra damage while Burning; leather and wood less. | M | `entities.js`, `items.js`, `rules.js` |

### 3.6 Creature behaviour (closes G10)

| ID | Idea | Effort | Touches |
|---|---|---|---|
| C1 | **Fear of fire.** Beasts refuse burning ground and break formation near campfires and torches. | S | `ai.js` |
| C2 | **Panic.** Burning enemies run to the nearest water and leave fire trails on grass or oil. | M | `ai.js`, `rules.js` |
| C3 | **Frozen bodies as obstacles.** Frozen creatures block movement and sight; shattering one damages neighbours. | M | `game.js`, `rules.js` |
| C4 | **Blood and corpses attract.** Wounds draw wolves from further away; unburnt corpses rot into poison puddles. | M | `ai.js`, `rules.js` |
| C5 | **Noise.** Explosions and thunder pull nearby groups into combat. | S | `game.js` |
| C6 | **Wildlife.** Bats and birds scatter from light and noise and reveal ambushes. | M | `entities.js`, `renderer3d.js` |
| C7 | **Elemental trails.** Cinder Imps ignite grass as they move; Frost Wisps freeze puddles. | S | `enemies.js`, `game.js` |

### 3.7 World hazards and puzzle objects

| ID | Idea | Effort | Touches |
|---|---|---|---|
| H1 | **Swamp gas** pockets in bogs. Invisible, ignitable. | M | `worldgen.js`, `rules.js`, `renderer3d.js` |
| H2 | **Geysers and steam vents** with scheduled bursts. | M | `objects.js`, `rules.js` |
| H3 | **Tar pits and oil seeps** as renewable oil surfaces. | S | `worldgen.js` |
| H4 | **Rockfall on cliffs.** Blast or shock drops boulders on cells below. | M | `rules.js`, `map.js` |
| H5 | **Flooding hollows.** Heavy rain fills wet-site hollows. | M | `rules.js`, `worldgen.js` |
| H6 | **Sluice gates and dams.** Open to flood a lower area. | M | `objects.js`, `rules.js` |
| H7 | **Hanging lanterns and chandeliers.** Shoot the rope to drop oil. | M | `objects.js` |
| H8 | **Beehives and wasp nests.** Thrown to create a swarm; smoke calms bees. | M | `objects.js`, `ai.js` |
| H9 | **Frozen waterfall.** Break with fire or a bomb for a flood. | L | `worldgen.js`, `rules.js` |

### 3.8 Crafting and items

| ID | Idea | Effort | Touches |
|---|---|---|---|
| I1 | **Resin / sap** from trees. Sticky and extra flammable; longer-burning torches and arrows, slow traps. | S | `items.js`, `recipes.js`, `interact.js` |
| I2 | **Salt.** Melts ice, stops oil spread, preserves meat. | S | `items.js`, `rules.js` |
| I3 | **Glass and lenses.** Sand + forge makes glass; a lens ignites dry grass in daylight without a fire source. | M | `items.js`, `recipes.js`, `interact.js` |
| I4 | **Lightning rod.** Iron ingot on a pole attracts lightning, including enemy spells. | M | `objects.js`, `rules.js` |
| I5 | **Alcohol.** Stronger fuel than oil that evaporates; also a wound disinfectant. | S | `items.js`, `recipes.js` |
| I6 | **Traps.** Tripwire + powder, snare + frost paste, hidden oil + spark; placed before a fight. | L | `objects.js`, `game.js`, `ai.js` |
| I7 | **Quenching.** Forged items cooled in water gain a bonus; wrong cooling can crack them. | M | `crafting.js`, `interact.js` |

### 3.9 Levels and bosses

| ID | Idea | Effort | Touches |
|---|---|---|---|
| L1 | **Level IV, Ashlands.** Ash blinds, lava cracks as hazards, many Cinder Imps, scarce water so steam and frost are valuable. | L | `levels.js`, `worldgen.js`, `tiles.js` |
| L2 | **Level V, Dune Wastes.** Sand + lightning makes glass; wind drifts sand; heat dries puddles. | L | `levels.js`, `worldgen.js`, `rules.js` |
| L3 | **Boss mechanics.** Storm giant that charges the rain; hydra needing fire to stop regrowth; Barrow King freezing the arena's water as phases advance. | L | `enemies.js`, `skills.js`, `ai.js` |

### 3.10 Feedback and systems

| ID | Idea | Effort | Touches |
|---|---|---|---|
| F1 | **Combo callouts.** Name reactions in log and HUD ("Steam Burst", "Chain Lightning", "Shatter") and credit the setup and finishing players. | S | `rules.js`, `hud.js` |
| F2 | **Environment preview.** Hovering a skill highlights the surfaces it will change; reuse the bots' prediction code. | M | `hud.js`, `bots.js`, `renderer3d.js` |
| F3 | **Elemental kill bonus** (extra XP or loot for kills via the environment) and optional challenge tracker. | S | `rules.js`, `game.js` |
| F4 | **Persistent scars.** Craters, burnt ground and frozen ponds stay until the party leaves the level. | M | `rules.js`, `net/session.js` |
| F5 | **Class synergy.** Rangers read weather and wind for range bonuses; Alchemists get a field "brew" action. | M | `classes.js`, `skills.js` |

---

## Part 4 — Suggested order of work

### Phase A — Make the existing system bite (small, mostly `rules.js`) — **done**
`R1` shock ignites oil/powder/poison · `T2` smoke from fire · `R2` steam scalds · `R3` frost on oil · `C1` fear of fire · `F1` combo callouts.
Why first: reuses surfaces, needs no new data model, and every change fits into the bots' chain prediction.

### Phase B — Terrain becomes fuel and ground — **done** (snow and ash came with Phases D and E)
`T1` grass fire · `T4` scorched ground · `T3` mud · `M1` slippery ice · `M3` thin ice · `C2` panic · `C7` elemental trails.
Per-tile state was decided in favour of a separate `state.ground` layer (Part 5, Q1). Mud, scorch and ground-hugging fire not yet in `ai.js`/`bots.js` hazard costs except beast fear (C1).

### Phase C — New elements and statuses — **done**
`S1`–`S3` wind, earth and nature skills · `S4`–`S9` statuses · `S10` gear conduction · `I1` resin · `I2` salt.
Decided: the Elementalist learns the new skills by level-up (Part 5, Q5). Bosses now cut stun, root and freeze to one round. The corrosion source stays limited to Acid Splash and Spit on purpose.

### Phase D — Weather and wind — **done**
`W1` weather · `W2` wind · `W3` storms · `W4` time-of-day. Level definitions choose weather (1.7a).
Decided: weather is a deterministic function of seed, clock and the level's list, so nothing new is replicated (Part 5, Q3 and Q6). Since closed: Gust turns the global wind for three rounds; high ground draws lightning; snow settles as ground cover. Not done: there is no indoor/roof test beyond wooden floors.

### Phase E — World set pieces and new levels — **done**
`H1`–`H9`, `M2`, `R5`, `I3`–`I7`, `L1`–`L3`.
Done (1.7b): `R5`, `M2`, `H1`-`H9`, `I3`-`I7`, `L1` (Level IV, the Ashlands: ash, lava, fissures, Ash Husks, Cinder Imps, the Magma Warden; water is scarce, so frost and steam matter), `L2` (Level V, the Dune Wastes: dunes, sandstorms, an oasis, scorpions, storm cultists, the Glass Colossus, who takes extra damage from shock), and `L3` for the Barrow King. Levels declare a `palette` that re-skins the generated land, and site types `ash`, `dune` and `oasis`.
Closed later: the Storm Giant (Dune Wastes) and the Marsh Hydra (Marsh) complete `L3`; the Slam skill and Gust knock creatures into lava or deep water; blasts bring down ruin walls; quenching needs steel forged within half an hour. Not done: doors do not exist in the game.

### Phase F — Polish — **done**
See 1.7c. The preview is a first-order reading of the rules, not a dry run. The kill counter is on the journal panel. Drawing craters, rime and snow is left to the visual pass.
`F2` environment preview · `F3` kill bonus · `F4` persistent scars · `F5` class synergy.

---

## Part 5 — Open design questions

1. **Per-tile terrain state. Decided: a separate sparse `state.ground` layer** (see 1.6a), replicated as deltas and saved with the state; surfaces stay for things lying on the ground.

   Original question:  Surfaces are a sparse map keyed by cell with a `t` countdown. Grass fire, mud, scorched ground and snow are longer-lived states of the terrain itself. Do we extend `state.surfaces`, or add a separate sparse `state.terrainMods` layer that persists and is saved with the level?
2. **Spreading cost.** *Decided: spread on the half-metre grid with a per-round probability and a cap of 400 burning cells; no coarser grid needed so far.*

   Original question:  Grass fire could involve thousands of cells at half-metre resolution. Do we spread on the coarser one-metre grid, cap the number of burning cells per round, or flood-fill like oil?
3. **Real-time vs. turn-based.** *Decided: weather acts in `tickSurfaces`, once per combat round and once per real-time round (10 game-minutes), only near the party. Combat rounds are a minute each, so a fight is under one sky.*

   Original question: Surfaces tick once per round (combat rounds are one minute). How should wind and weather tick outside combat?
4. **Balance.** *Decided: the village or start camp and the area around campfires and forges are fire-safe; everything else can burn.*

   Original question:  Grass fire and smoke can hurt the party as much as enemies. Do we add a fire-safety rule (campfires and the village are non-flammable), or let players learn?
5. **Classes.** *Decided: extend the Elementalist; wind, earth and nature skills are learned at levels 2–9.*

   Original question:  Wind, earth and nature skills: new classes (Druid, Shaman), extra Elementalist skills, or items and scrolls?
6. **Multiplayer sync.** *Decided: per-tile state goes as deltas (surfaces, ground); weather and wind are recomputed from the seed and clock on every machine.*

   Original question: Per-tile state and weather must be deterministic on host and client. Do we send deltas (as surfaces are today) or recompute from a seeded RNG?
7. **Rendering.** *Decided for now: ground states are soft decals (like liquids), not terrain-mesh colour changes.*

   Original question:  Surfaces are decals. Mud, ash, snow and scorched ground change the terrain colour, so they need terrain-mesh colour updates rather than decals.
8. **Persistence.** Should scars and regrowth survive Waygate travel, or reset per level?
9. **Readability.** How much do we surface to players (combo callouts, previews) versus leaving discovery to experimentation, as with crafting recipes?

---

## Appendix — Quick reference of code locations

| Concern | File |
|---|---|
| Reactions, statuses, surface effects, damage, barrels, blasts, geysers, boss phases | `js/sim/rules.js` |
| Walkable grid, ice bridges over deep water | `js/sim/map.js` |
| Skills and casting | `js/sim/skills.js` |
| Use X on Y rules | `js/sim/interact.js` |
| Light, steam/smoke darkness | `js/sim/light.js` |
| Weather and wind (pure), climate factors | `js/sim/weather.js` |
| Environment preview | `js/sim/preview.js` |
| Weather effects each round (`weatherTick`), lightning | `js/sim/rules.js` |
| Weather chip and rain/snow/fog overlay | `js/ui/weather.js` |
| Basic enemy brain (hazard cost: fire, live water, poison only) | `js/sim/ai.js` |
| Bot chain prediction, hazard cost, candidate scoring | `js/sim/bots.js` |
| NPC tactics helpers (environment snapshot, shove replay) | `js/sim/tactics.js` |
| Terrain tile definitions | `js/data/tiles.js` |
| Objects | `js/data/objects.js` |
| Enemies and resistances | `js/data/enemies.js` |
| Items, pastes, flasks, bombs | `js/data/items.js` |
| Level themes | `js/data/levels.js` |
| Knockback, falls, throws, movement | `js/sim/game.js` |
| Tests | `tests/sim.test.js` |
