# Biomes: rules and visual checklist

One page per level: what the land is, what the rules do there, and what still needs a visual pass. The rules themselves live in [ELEMENTS.md](ELEMENTS.md) (terrain §1.2, weather §1.7a, set pieces §1.7b, bosses §1.8); this page only points at them. The per-effect visual audit is §1.12 of that file. State as of the Phase E/F code; verify against `js/data/levels.js` before relying on a number.

## Where each thing is defined

| What | File |
|---|---|
| The locations of the campaign: `biome`, seed, size, opening time, weather list, terrain thresholds, `palette`, encounters, supplies, woods, houses, trees | `js/data/levels.js` |
| Colours of ground, grass and trees, one palette for each biome | `js/data/palettes.js` |
| Tile types and base colours | `js/data/tiles.js` (`TILES`) |
| Renderer colour overrides for wall, mountain, floor, ash, lava | `TILE_COL` in `js/render/renderer3d.js` |
| Level generation, site types (`grass`, `bog`, `marsh`, `camp`, `ruin`, `crypt`, `icepool`, `ash`, `dune`, `oasis`), placement of set pieces | `js/gameplay/worldgen.js` |
| Weather and wind (pure functions of seed, minutes played, the light and the level's list) | `js/gameplay/weather.js` |
| World objects (geyser, fissure, sluice, lantern, hive, ...) | `js/data/objects.js` |
| Weather overlay (rain, snow, fog, haze) | `js/ui/weather.js` |

A level's `palette` has nothing to do with these colours. It re-skins the generated land after generation: Ashlands turns deep water to lava and shallows, sand, grass and forest to ash; Dunes turns grass and forest to sand.

## Grasses

Besides the common turf, each biome has four kinds of grass that grow nowhere else. Shapes: `js/render/vfx/grasses.js`. Colours: `grasses` in `js/data/palettes.js`. `render-catalog.html` shows each one up close, under **Grasses**, and can reject it.

| Biome | Kinds |
|---|---|
| Greenwood Road | Timothy, quaking grass, sheep's fescue, cocksfoot |
| Smugglers' Marsh | Cattail (at the water only), common reed, tussock sedge, soft rush |
| Frozen Barrow | Cottongrass, snow tussock, mat grass, frosted hair grass |
| Ashlands | Charred stubble, rust wire grass, smoke grass, blood grass |
| Dunes | Marram grass, feather grass, spinifex, lyme grass |
| The Voidscar (playground) | Graspers, nightbarb, gloombell, wraith grass |
| Old Town (playground) | Wall barley, ryegrass, crabgrass, meadow grass |

## Falls

What pours over the cliff of each biome in the playground. Where: `js/render/vfx/falls-plan.js`. Look: `js/render/vfx/waterfalls.js` and `js/render/shaders/waterfalls.glsl.js`. `render-catalog.html` shows each kind under **Scenery** and can reject it. No level has a fall yet.

| Biome | Falls | Lands in |
|---|---|---|
| Greenwood Road | Clear water | A pool, and a brook to the river |
| Smugglers' Marsh | Murky water with dull foam | A pool, and a brook to the marsh |
| Frozen Barrow | An icefall; it flows when the river does | A frozen pool and brook |
| Ashlands | Glowing lava in thick ropes | A lava pool that feeds the lava river |
| Dunes | Sand, as there is almost no water | A heap of sand |
| The Voidscar (playground) | Void matter | The rift |

## The land of the playground

Each biome but Empty is 201 by 201 cells, about 120 by 104 m. In the middle lies the **plot**, 40 by 35 m: stage, bank, hill and fall. Everything around it comes from `js/render/vfx/relief.js`, which has no DOM and no three. Empty has the size but stays flat, and so do the Ground options "Flat" and "Slope".

- **What there is:** gentle hills, uplands with bluffs, rifts (long cuts, most with a way in at the lower end), sinkholes and stacks (rocks that stand alone). Some rifts and holes reach the water of the biome: pools, ice, lava or void.
- **How much of it:** `relief` in each profile of `js/render/vfx/biome-profiles.js`.
- **Heights** start at 0 and there is one level of water, so nothing can be dug below the river. The land rises away from the plot, and what is deep is cut down into it.
- **Bluffs** are either a rock face or a slope, never half of each: in between, rock and turf take turns and the edge looks torn.
- **Ways:** the river has a ford on each side of the plot, and streets and wheel tracks run through cuttings. The lava of the Ashlands and the rift of the Voidscar cannot be waded through, so four crossings lead over each: two on the plot and one on each side of it.
- **Banks:** a river keeps its width across its course where it turns (`biomeWater`), and only water that can be waded narrows to fords. `roundBanks` takes the points and notches of single cells off the map, so that the walking grid agrees, and `smoothShores` in `js/render/ground.js` evens out the ground at the waterline, where the land beside it is low.
- **Crossings:** `js/render/vfx/crossings-plan.js` looks for places with level, dry banks about 3 m apart and puts them into `map.crossings`. Each biome has kinds of its own (`KINDS`), and the seed says which stands where. `neck` is a broad, round back of land that the river has hollowed out, and `arch` a narrow and lower one. Both are meshes in the very material of the ground (`land` in `crossings.js`), with bare rock in large faces on their sides. The river lights that rock from below: the fourth number of `groundWall`, less 1, says how much, and `fire` of the palette's `cliff` in which colour. The river goes on below them: the ground itself is one height for each point, so a neck raised in it would be a dam. `stone` is a bridge of blocks, whose joints are mostly painted. `wood` is burnt trunks, in the Ashlands only, and `crystal` is crystals that grew towards each other, in the Voidscar only. None has more than 200 triangles. `crossings.js` draws them. Their cells can be walked on, and `deckAt(x, z)` of the land is how high they are. On the hill of the playground, 82 to 97 % of the dry land can be reached from the stage (47 to 56 % without the bridges, for most seeds); the rest is on top of bluffs and stacks or down in holes.
- **The Crystal Caverns** have outer halls and tunnels instead (`farHalls()` in `js/render/vfx/cave-plan.js`), with chasms, pits and terraces cut into their floors.
- **Places** in the bottom bar: Neck of land, Land arch, Bridge of blocks, Burnt trunks, Crystal bridge, Bluff, Rift, Sinkhole and Chasm, where a biome has them.

## Overview

| Level | Light | Weather (first = opening sky) | Land |
|---|---|---|---|
| I. Greenwood Road | day | clear, rain, heat, fog | Grass and forest, a village start, a gas bog |
| II. Smugglers' Marsh | dusk | rain, storm, fog, clear | Water everywhere (22% shallows) |
| III. Frozen Barrow | night | snow, fog, clear | Moonless night, snow cover, ice pools, crypts |
| IV. Ashlands | day | ash, heat, fog, clear | Ash plains and lava lakes, water is scarce |
| V. Dune Wastes | day | heat, dust, storm, clear | Sand dunes, an oasis, almost no water |

The light is fixed for a level (`light` in `levels.js`, one of the rows of `js/data/lighting.js`); time does not change it. Heat and sandstorms do not come by night. Fog, storm and ash (`SUNLESS` in the same file) cap daylight at Dim, and the picture has little sun and only faint shadows then. Fog also drops the wind to calm.

## I. The Greenwood Road

- **Rules:** grass and forest floor burn (fire creeps, faster downwind and in heat, slower in rain). The start village and camps are fire-safe (13 m in the village). Fire leaves permanent scorch.
- **Set pieces:** gas pockets in the bog, a beehive, hanging lanterns at the bandit camp, loose boulders over the Dire Wolf's den, oil barrels at the camp.
- **Encounters:** Wolf Pack, The Bog (slimes), Bandit Scouts, boss The Dire Wolf (fears fire).
- **Visual:**
  - [ ] Grass fire read: flame volumes are done; the scorch patch is a flat decal.
  - [ ] Hive, lantern and loose-rock models and their break and swarm effects.
  - [ ] Heat haze (2D overlay) and rain puddles.

## II. Smugglers' Marsh

- **Rules:** rain puddles and floods, wet creatures (shock hurts more), thunderstorms strike tall, wet or metal-clad targets. Wet sites sit in hollows at water level.
- **Set pieces:** gas pockets, oil depot with oil seeps and a lantern, powder kegs and oil barrels, a steam geyser in the ruins, a sluice gate, loose rock.
- **Encounters:** Storm Cultists, Oil Depot, Cinder Imps (ruin), The Marsh Hydra (regrows heads unless burned), boss The Warlord.
- **Visual:**
  - [ ] Dusk-to-night light and fog over water.
  - [ ] Storm warning flash (the bolt itself is done; the warning is a generic `boom`).
  - [ ] Sluice gate open/closed and the flood it releases.
  - [ ] Geyser rumble then burst; oil seep ooze.
  - [ ] Gas (invisible by design) and its explosion.
  - [ ] Mud, steam and smoke (Legacy).

## III. The Frozen Barrow

- **Rules:** snow settles on open ground and smothers fire there; puddles freeze 20% a round; ice lasts about 1.7x longer at night. The dead see in the dark, so carry light or Nightsight. Barrow King freezes all water and oil around him at two thirds and one third health.
- **Set pieces:** a frozen waterfall (break it with fire or a blast for a flood), geysers in the ossuary, ice pools, crypts, ruin walls. No gas here.
- **Encounters:** Barrow Watch (ruin), Wisp Pools (freezing water), The Ossuary (crypt), boss The Barrow King.
- **Visual:**
  - [ ] Snow ground cover (flat white decal today).
  - [ ] Rime on thawed ponds (Legacy decal; the frost-mask look of `iceMaterial` is not used).
  - [ ] Ice thaw and shatter (no melt animation, no shatter fx).
  - [ ] Frozen waterfall model, break and flood.
  - [ ] Night lighting and snow overlay (2D canvas).

## IV. The Ashlands

- **Rules:** ash does not burn and blinds people in the open in a breeze or gale. Lava is impassable; frost skins it with a crust that bears weight for a few rounds; water flashes to steam; a shove into lava deals about 12 fire damage. Fire fissures vent every few rounds with a rumble first. Clean water is rare, so frost and steam matter.
- **Set pieces:** fire fissures, lava lakes (from the palette), oil seeps.
- **Encounters:** Ash Husks, The Imp Warren, The Cinder Court (ruin), boss The Magma Warden (fire-immune, leaves flames, frost hurts it).
- **Visual:**
  - [ ] Ashfall: no overlay or particles for weather `ash` (Missing).
  - [x] Lava surface: glows and flows, and lights the rocks beside it. No heat shimmer.
  - [ ] Lava crust (Legacy decal) and the steam flash.
  - [ ] Fissure model, rumble and vent.
  - [ ] Ash ground colour and scorch on ash.
  - [ ] Ash blindness feedback.

## V. The Dune Wastes

- **Rules:** sand does not burn. Puddles dry fastest on sand and ash. A sandstorm is a gale, blinds people in the open and buries puddles on sand. Lightning striking sand leaves fulgurite (glass). Lightning rods take the Storm Giant's bolts.
- **Set pieces:** the oasis (shallow water ring), lanterns, lightning rods (craftable).
- **Encounters:** Scorpion Nest, The Oasis, The Storm Giant (camp), boss The Glass Colossus (takes heavy shock damage).
- **Visual:**
  - [ ] Sandstorm: no overlay or particles for weather `dust` (Missing).
  - [ ] Dune ground colour and relief (flat sand tile today).
  - [ ] Fulgurite and the glass left by lightning.
  - [ ] Oasis water and vegetation.
  - [ ] Heat haze (2D overlay) and rapid puddle drying.
  - [ ] Lightning rod model and the strike on it.

## The Voidscar (playground only)

Dead grey land that a violet corruption eats into. It has no campaign level yet: no enemies, weather list or rules of its own. A location of `js/data/levels.js` with `biome: BIOME.VOID` takes its look. The rift lies where the map has water, and for the rules it is still water.

- **Where it is drawn:** `js/render/vfx/void.js`, which `meadow.js` and `river.js` call for a palette whose ground has a `crust`. `corruption()` decides where the land is corrupted, and the crust, its veins and what grows there all follow it.
- **What is in it:** a crust with branching veins that beat, a rift in place of the river, crystals and thorns, motes that rise from the ground, and veins that climb the cliffs. The ears of its grasses glow.
- **Light:** `air` in its palette dims and tints the sun, the sky and the distance. Any biome can have one.
- **Stage:** corruption is weaker in the middle and no crystals or thorns stand there, so that effects stay readable.

## The Crystal Caverns (playground only)

What was rejected here and why is in the [style guide](VISUAL-STYLE.md#textures-contrast-and-light).

Halls and tunnels cut out of solid rock. There is no campaign level yet, so no enemies, weather list or rules of its own (falling ceilings, darkness).

- **Where it is drawn:** `js/render/vfx/caverns.js`, which `meadow.js` calls for a palette with a `cave`. The layout of the playground is `js/render/vfx/cave-plan.js`. The painter goes only by heights: ground from `SOLID` levels up is rock, the rest is floor under a ceiling.
- **Places** in the bottom bar: Hall, Crystal grotto, Dripstone gallery, Old mine, and Under the ceiling, the one view from which the ceiling shows.
- **Materials:** those of the rest of the game. The mine is built of the timber, iron, barrels and lanterns of the houses (`js/render/vfx/mine.js`). Dripstone and ceiling are carved by the painter of the cliffs, and the faces of crystals by one of the same kind (`cave-stone.js`, `gem-face.js`). The rock on dripstone keeps the shape of its pieces on stones of any size. The user rejected a small sheet stretched over it (blurred) and a sheet of its own with ribs and hanging drops (strange). The user rejected the first version, with procedural noise on plain shapes and rooms flooded with turquoise and pink.
- **Tone:** the walls set it. `EVEN` in `caverns.js` draws the paint of crystals, dripstone and timber towards one brightness and lights their dark sides, so that their contrast is close to that of the walls; the slabs of the floor are painted to match. Crystals glow and colour the floor and the rock near them, but do not flood whole halls. The cave is dark on purpose: hardly any light comes from everywhere (`fill` and `gloom` of the palette), only from the shaft of daylight, crystals and lanterns. The timber is darker than in the houses, and the stones of the crystals are deep in colour, not pale.
- **Light:** daylight falls through one hole onto the stage, so that effects stay readable. Lanterns warm the mine. The little light that lies over the rest is neutral, so that rock, earth and wood keep their own colours. Crystals tint only what is close to them. Time of day, weather and wind do not reach it (`deep` in the `air` of its palette).
- **What a level would still need:** a layout in `worldgen.js`, picking of cells behind walls that are cut away (the mouse still meets the whole wall), and rules.

## Cross-biome checklist

Taken from the §1.12 audit. Updated items are not repeated here.

**Atmosphere**
- [ ] Per-biome sky, fog and light. The hook is `air` in `js/data/palettes.js`. Only the Voidscar and the Crystal Caverns use it so far; the campaign levels still follow only their light (`js/data/lighting.js`) and the weather.
- [ ] Rain, snow, fog and heat haze: move from the 2D canvas overlay to 3D; the fog volume exists only in the showroom ('Fog · Ground mist').
- [ ] Wind: no streaks, flames do not lean (Missing).
- [ ] Thunderstorm warning flash.

**Ground states** (all flat `groundL` decals): scorch, mud, vines, resin, crater, rime, snow.

**Surfaces:** blood, steam and smoke (sprite particles; the smoke volume exists only in the showroom), lava crust.

**Transitions without visuals:** ice to water (thaw), fire to scorch, water to steam, water to mud, and every other pair not defined in `transitions.js` (plain swap).

**Reactions still plain:** Steam Burst, Shatter/Brittle, Lava Crust, Cleansing Rain (90 particles), projectiles (small spheres), knockback and falls.

**World objects.** §1.12 does not audit these, so their status is unknown; check each in the level:
- [ ] geyser
- [ ] fire fissure
- [ ] sluice and open sluice
- [ ] frozen waterfall
- [ ] beehive
- [ ] hanging lantern
- [ ] oil seep
- [ ] loose rock
- [ ] lightning rod
- [ ] fulgurite
- [ ] ledges and scaffolds
- [ ] waygate

**Creature statuses:** done, but marked "visual review pending" in §1.12 (Wet, Shocked, Stunned, Static, Rooted, Singed, Slippery, Mired, Blinded, Corroded, Resolute, Nightsight).

## How to look at a level

- Run `npm run dev` and open `http://localhost:8080`; start a solo campaign.
- In the browser console, `__host.game.loadLevel(3)` jumps to a level (0 to 4). To move the player: `p = __host.game.players()[0]; p.x = ...; p.y = ...; delete p.wx; delete p.wz`. Object positions are in `__host.game.state.entities` (`kind === 'object'`).
- Pin weather or time: `__host.game.state.wx = 'ash'` (or `{ kind, wind, day }`), `__host.game.state.time = 12 * 60`.
- `vfx-showroom.html` previews single effects in any biome's landscape, not levels.
