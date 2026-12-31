# Emberwake — co-op RPG prototype

A **3D** browser prototype of an open-world RPG with **turn-based action-point combat**, a deep **crafting & item interaction** system and **peer-to-peer co-op for up to 4 players** (one player hosts — no dedicated server).

No build step while developing and almost no art assets (just a few 9-slice UI sprites in `img/ui/`): plain ES modules + [Three.js](https://threejs.org) (r160, vendored in `vendor/`, MIT). The world is ordinary continuous 3D — smooth hilly terrain with real elevation (slopes, rock outcrops, cliffs you climb by scaffolds and ledges, high ground, 3D line of sight), low-poly procedural models, dynamic shadows, fire light, rotatable camera. Distances, movement, targeting and line of sight all work in real metres: creatures walk straight lines at any angle and ranges are true circles. Underneath, an invisible half-metre **hex cell grid** only handles pathfinding, surfaces and what stands where.

**[Component catalog](ui-components.html)**: every element of the interface, live and with its settings. With the server running, open <http://localhost:8080/ui-components.html>, or go straight to one, such as the [backpack](http://localhost:8080/ui-components.html?show=backpack) or its [close button](http://localhost:8080/ui-components.html?show=close). The [interface guide](docs/UI-STYLE.md) has the rules, the looks that were turned down, and why.

## Run it

Serve the folder over HTTP (ES modules don't load from `file://`):

```sh
python3 -m http.server 8080      # or: npm start
# open http://localhost:8080
```

To see what each page pulls in, run `npm run deps` and open `.perf/deps-map.html`: file sizes by layer, the chain of imports that brings a file, and what would go with it. For the game it counts the code of those biomes only that a location in `js/data/levels.js` names.

For development use the hot-reload server (no dependencies, `tools/dev-server.mjs`):

```sh
npm run dev      # http://localhost:8080 (PORT=3000 npm run dev for another port)
```

Editing a `.css` file swaps the styles in place, so the running game and its state are kept. Any other change under `js/`, `img/`, `vendor/` or to the HTML pages reloads the tab. The game, the [showroom](vfx-showroom.html) and the [interface page](ui-components.html) are covered, and tabs reconnect after the server restarts. The reload client is injected while serving, so nothing in the sources changes.

[ui-components.html](ui-components.html) shows the elements of the interface one by one, with their settings. The list of them is `ELEMENTS` in `js/ui/components/showroom.js`. It needs no 3D scene. The [interface guide](docs/UI-STYLE.md) says how new elements look, behave and are built.

It also works as-is on any static host. Peers need to reach the page and each other.

### Publish it

```sh
npm run build      # writes dist/: the game alone, without the test pages, tests, tools and docs
npm run preview    # http://localhost:8081, serves dist/
```

`tools/build.mjs` makes one minified script and one style sheet for the page. Of the code of single biomes it takes only what the locations in `js/data/levels.js` need. It leaves out code that nothing calls, compresses the images to WebP and puts a hash in the names of files, so browsers keep them until they change. The sources are never changed. `npm run build -- vfx-showroom.html` builds the showroom too, to check the build with it.

[docs/DEPLOY.md](docs/DEPLOY.md) says step by step how to put it on Cloudflare Pages or itch.io.

An image that the HUD finds by an id (items, skills, heroes) must lie in a folder listed in `BY_ID` in `tools/build.mjs`, and a new worker needs a name ending in `-thread.js`. The build stops with an error when it meets something it cannot place.

### Visual effects

The [illustrated visual style guide](docs/VISUAL-STYLE.md) describes the intended appearance and motion of terrain, props, weather and effects, with meadow and flame references and a visual review checklist. See the [elemental VFX handover](docs/VFX-HANDOFF.md) for implementation notes, visual checks and remaining work.

Use the gear button in the game or **Effect settings** in the [showroom](vfx-showroom.html) to tune fire density, brightness, local lighting, glowing ground cracks, lightning glow and contact flashes. The showroom saves its settings separately from the campaign in this browser. In the showroom, Reset sliders restores the default slider values. Fire intensity scales flame height, ember rise, density, brightness and cast light together from 0% (coals only) to 200%. Above 100%, height increases more slowly, reaching 133% of normal at full intensity. Light range adjusts the reach of the cast light independently. Both default to 100%.

**Picture** in the showroom holds two switches that do not depend on each other, and the Settings window has them too. **Cartoon look** is the painting filter. **Color grading** gives each biome that has a `grade` colors of its own, from 0 to 150% strong. *Parts of the grading* sets its two tints, saturation and contrast apart from each other. *Parts of the cartoon look* tunes the filter: strength, fine detail, brush size, stroke length, ink outlines, paint thickness, light steps, color richness and contrast (100% leaves it as it is). It also shows how long the filter takes on the graphics card, where the browser can measure it (Chrome and Edge). The sliders of the parts are saved in this browser for the showroom only; the campaign uses the defaults.

Open the [Training dummy](vfx-showroom.html?biome=empty&effect=dummy) at the top of the showroom's left panel. Choose an action or skill, toggle one or more statuses, and optionally put a surface under the dummy. Drag **Animation** to pause at a specific frame. Change a status to compare that frame, or press **Play** to resume. **Clear** removes the statuses. The address keeps the action, statuses, surface and biome.

The dummy previews movement in place and shows cast and impact cues. Frozen and Stunned interrupt actions, and Rooted keeps the feet planted. Status combinations are for visual testing, so you can compare even effects that cancel each other in combat. No damage, turn costs or elemental reactions are simulated.

The showroom has two independent choices. The buttons across the top pick the **biome**: Empty (a plain grey floor), one of the five campaign landscapes, the Voidscar, the Crystal Caverns or Old Town. The panels on the left pick the **effect**, in six sections: **Buildings**, **Trees**, **Surface effects**, **Item and creature effects**, **Statuses**, and **Spells, blasts and air**. Every effect plays on the same clear spot in every biome. Press the active effect again to see the biome alone, with its river and rocks. The address keeps both choices, so a reload or a shared link opens the same view.

**Biome settings** holds the seed, the light (day, dawn, dusk or night, also `light=dusk` in the address), a map of where it is dim or dark, weather, strength and direction of the wind, the shape of the ground, the river (flowing, still or frozen), vegetation, how the grass gets sparser with distance, and painting controls, showing only what the biome has. In Greenwood Road, adjust **Painted grass** from 0% to 150% to compare the same patch of ground. At 0% the mottled soil and 3D plants remain visible. **Reset biome settings** restores the defaults. The ground is an open plot without the rock that rings a campaign map. Beside the stage stands a hill that rises gently on one side and breaks off on the others; choose **Hill** in the first list of the bottom bar to see both sides, **Cliff** for the rock, **Shore** for the water, **Stage** for the effects. **Ground** in the settings swaps the hill for a low slope or for level ground; the dunes keep their ridges. The showroom has a lower sun than the game. Rocks, walls and creatures cast live shadows, while plant and pebble shadows are baked into the ground and redrawn when **Vegetation** changes. The painted terrain, this lighting and the new flame shader are showroom previews.

Choose **Buildings → Cottage** to generate a house from a seed. **Building settings** holds the seed, roof (shingles or thatch), size, wear and ivy. **Another cottage** picks a new seed, and **Look inside** opens the door, roof and nearest walls. **Show the building elements** lays out the parts that every house is made of. The address keeps the house, so a link shows the same one. The campaign still uses its simple houses. See [Buildings](docs/BUILDINGS.md) for how the generator works.

Choose **Trees → Tree** to grow a tree from a seed: alder, birch, elm or pine. **Tree generator** holds the seed, species, shape, season, size, foliage and age, and **Show** puts all shapes, all seasons or a whole grove on the ground. The campaign still uses its simple trees. See [Trees](docs/TREES.md) for how the generator works.

Choose **Objects → Barrel, crate, chest** to make one from a seed. **Barrel, crate and chest generator** holds the kind, seed, the way it is made, wear and state, and **Show** puts twelve seeds, all states or all kinds on the ground. See [Barrels, crates and chests](docs/GOODS.md).

With a fire effect selected, open **Effect settings** to choose Hearthfire (default), Pale gold, Candlelight, Blue flame or Original orange. Adjust Edge, Flame, Core and Light with the color swatches. Embers and ground cracks follow the fire colors. Pick Hearthfire to restore the warm orange palette if the browser has a different one saved.

In the [showroom](vfx-showroom.html), choose **Water → Ice · Freeze**, **Dry ground → Water · Rain** or **Oil → Fire · Ignition** under **Surface effects**. Drag Preview to pause and inspect the spread. Replay returns to the start. In Effect settings, all three presets share duration, noise strength, noise size and edge softness. Move the freezing or ignition point with Origin X and Z, or change the rain spot count and seed. Numeric settings are saved in this browser. You can replace the built-in noise for all three scenes with a tileable image for the current session. Brighter reds delay the spread. Reset transition settings restores the built-in noise and slider defaults.

The showroom uses the game renderer without a campaign. Move the camera with `WASD`; Replay or another choice under Place brings it back. Use Orbit or drag with the middle mouse button to turn the camera, and the mouse wheel or the slider to zoom. Pause freezes the effects while you move the camera. Press Replay while paused to inspect the start of a strike. Zoom 1 is the default game view. The game goes from .3 to 4 and the showroom from .2, with all of its land in view, to 12. Check **Triangles** beside it to see the edges of every triangle over the darkened picture. The performance panel in the corner is described below; F3 hides and shows it.

### Performance panel

The panel in the bottom left corner of the game, the showroom and the stress test shows frame times and what they are made of. F3 hides and shows it. While it is hidden, nothing is timed.

- **Draw calls** are those of the picture and, apart from them, those into the shadow map. Click the line to list where they come from. A group in the list opens to show what is in it.
- **CPU** is the time the page's own thread works for a frame, including the steps of the simulation between frames, and its share of the frame time. Workers, the weather overlay and the browser itself are not in it.
- **GPU** is the time the graphics card works for a frame, and its share of the frame time. A card with little to do lowers its clock, which raises both numbers.
- **JavaScript memory** is the heap in use. Only Chrome, Edge and other Chromium browsers report it.
- **GPU memory** adds up the textures, meshes, render targets and the canvas of this page. It is an estimate, since the driver decides how it stores them.

A web page cannot read the load of the whole computer; the Task Manager shows that.

## Starting and continuing

The start screen has two choices — **New campaign** and **Continue campaign** — plus a field to join a friend's campaign with their room code.

- **New campaign → Solo** — choose a hero with a story or create your own character, and play. No room is opened and nobody can join, even with a code.
- **New campaign → Multiplayer** — you get a **room code** (and an invite link) to share, and wait in a lobby. Friends who join pick a character at the same time as you: a hero with a story, or their own. A hero picked by one player shows as taken for the others. There is no player count to set: you can start as soon as you have a character and nobody present is still choosing; more players (up to 4 in total) can join the running campaign at any time.
- **Continue campaign** — loads the saved campaign immediately and shows the room code. Players join while it runs; returning players go straight into their own character, new ones create one.

**Heroes with a story** (`js/data/heroes.js`) are pre-made characters: class, attribute spread, a keepsake item and a backstory, which also shows on the character sheet (`P`). Custom characters follow the usual rules (see *Character creation* below). The host rebuilds or clamps every character it receives, so a client cannot send itself extra points.

### Saves and returning players

- **Only the host saves**: one campaign per browser (`localStorage`), every minute and from the Party panel (`N`). Starting a new campaign replaces it.
- Every browser keeps a random **player token**; the save records which token plays which character, so returning players get their own character automatically.
- **The host decides who plays whom**: in the Party panel, **Give to…** moves a player onto an offline character, and **Kick** removes a player. Assignments are saved for the next session.
- A player who drops mid-game rejoins with the same code and gets their character back. A new connection from the same browser replaces a stale one.

## Networking

The host's browser runs the authoritative simulation; there is no dedicated server. Clients send *intents* (move, attack, combine…); the host validates them and streams per-entity JSON diffs back at 10 Hz. Players never choose a connection type: one room code works for everything.

- Over the internet, players connect directly to the host (WebRTC). A free public broker (PeerJS) and public STUN servers are used only for the handshake. Where that fails for some players, a relay of our own can carry the messages instead (`server/`, off until it is deployed).
- Transports are separate from the game: [docs/NETWORK.md](docs/NETWORK.md) tells how to add one and how to deploy the relay.
- Other tabs of the same browser connect without any server (`BroadcastChannel`), which is also how to test multiplayer on one computer: each tab is its own player. If the internet service is unreachable, the host sees a notice and the code still works for the same browser.
- A heartbeat frees the slot of anyone who disappears without saying goodbye.
- Simulation ticks run on a Worker timer so the host keeps working when the host's tab is in the background.

## The campaign: five levels

| Level | Time | Encounters (last one guards the Waygate) |
|---|---|---|
| **I. The Greenwood Road** | day | Wolf Pack · The Bog (slimes, poison) · Bandit Scouts (oil barrels) · **The Dire Wolf** |
| **II. Smugglers' Marsh** | dusk, water everywhere | Storm Cultists (rain + lightning) · Oil Depot · Cinder Imps (powder kegs) · **The Warlord** |
| **III. The Frozen Barrow** | night; the dead see in the dark | Barrow Watch · Wisp Pools (freezing water) · The Ossuary · **The Barrow King** |
| **IV. The Ashlands** | afternoon; ashfall blinds, water is scarce | Ash Husks (fire fissures) · The Imp Warren · The Cinder Court · **The Magma Warden** |
| **V. The Dune Wastes** | day; sandstorms, lightning makes glass | Scorpion Nest · The Oasis · The Storm Camp · **The Glass Colossus** |

Each level is generated from a fixed seed: a road runs from the start camp (Level I starts in the village with the merchant and all crafting stations) past four designed encounter sites to a Waygate. There is a rest campfire midway. Fights scale with party size: every extra player adds enemies, and a tuned multiplier sets enemy health and damage. When the boss falls, the whole party gathers at the Waygate to travel on, keeping levels and gear. An objectives panel and minimap markers track progress.

### Quests

Talk to **Mara** near the Greenwood village campfire to start **The Missing Courier**. Open the **Quest Journal** with **J** or the scroll button to review current objectives and clues. Teal diamonds mark the people and places the party knows to look for.

People are spoken with in a conversation window: what was said at the left, what you can say at the right, chosen with the mouse or **1–9**, and **Esc** to leave. In co-op one player speaks. The others can listen from anywhere and vote for an option. Whoever stands within 4 m also sees the lines that only their own character could say, tagged with their name, and can ask to speak. The speaker may then hand the conversation over to them. A fight ends it.

The party shares quest progress in solo and co-op campaigns. Choices can open or close routes. The player who picks an option pays its cost or receives its reward. Quest outcomes and pending reports are saved with the campaign. If area attacks or hazards kill Iven, return to Mara to report his death. The rescue stays failed after the report.

Author quests in `js/data/quests.js`. An offer enters the first node, and each node can define an objective, a hint, map markers, and outgoing edges. The host checks edges with the same trigger in order. A guarded success edge can fall through to a recovery edge. Give a choice an `on` ID, a target role, and a label. Write what is said for it in `js/data/dialogues.js`, as a reply that `does` `quest:` and that ID. Without a reply the label is shown. Use `text` for notes and `say` for NPC replies. A `clue` ID records what the party learned. Mark an NPC `vulnerable: true` and give them HP and a status map to let hazards hurt them and emit `site_died`. Set `handoff: true` on a failed node to keep its report objective available. Use `requires` for quest prerequisites and stable IDs for quests and nodes, since saves refer to them.

| Trigger | Target and event data |
|---|---|
| `region_entered` | Region ID. Regions have fine-grid coordinates and a radius in metres. Visits are recorded for the party. |
| `item_collected`, `item_crafted`, `item_equipped` | Item ID. Collection and crafting include the quantity added or made. |
| `skill_cast` | Skill ID. Fires even if the cast misses. |
| `enemy_defeated`, `encounter_alerted`, `encounter_cleared` | Enemy type for a kill and group ID for encounter events. |
| `rested`, `site_died` | Campfire type or quest site role. |
| `container_opened`, `lock_unlocked` | Container type with `entityId` and `site`. Unlocking also includes `method` (`key` or `force`). |
| `item_purchased`, `item_transferred` | Item ID with quantity. A purchase includes `cost` and `merchantId`. A transfer includes `recipientId` and counts what the recipient received. |
| `consumable_used`, `ally_revived` | Item ID for direct use and player class for an ally revived by healing. Both include `recipientId`. |
| `object_destroyed` | Object type with `entityId`, `site`, `x`, `y`, and `damageType`. |
| `surface_reacted` | `oil_ignited`, `poison_ignited`, `water_frozen`, `water_charged`, or `steam_charged`. Quantity counts affected cells. The payload includes `x`, `y`, `element`, and the previous `surface`. |
| `terrain_climbed` | `scaffold` or `ledge`, with landing coordinates and the elevation change `rise`. |
| `player_level_up`, `party_wiped` | Player class with the new `level`, or campaign level ID with the last combat `round`. |

An edge’s `when` array requires every condition. Nest `all`, `any`, or `not` to combine checks.

- `stage: [nodeId, …]` checks which node the quest is at. `none` is a quest that has not begun.
- `flag`, `clue`, `visited`, `alerted`, `cleared`, `siteDead`, `siteOpen`, and `questStatus: [questId, status]` check quest knowledge and progress.
- `phase`, `inCombat`, `partySize`, and `partyDowned` check the time, combat state, and counts of online players.
- `class`, `actorLevel`, `attribute: [name, minimum]`, `hpFraction`, `statusEffect`, and `skillReady` check the acting character.
- `item: [itemId, minimum]`, `equipped: [slot, itemId]`, `weaponCoated`, `freeInventorySlots`, and `recipeKnown` check items, equipment, and party recipes.
- `nearSite: [role, metres]` and `siteContents: [role, itemId, minimum]` check a quest site.
- `questElapsed: 30` checks minutes since acceptance. For older saves, the timer starts at the first load with quest timers available.
- `eventField: ['method', 'key']` checks an event field with strict equality. `minQuantity` checks the quantity supplied by the trigger.

Add custom, side-effect-free checks to a quest definition’s `conditions` object. The callback receives the configured value and `{ state, quest, progress, actor, event }`. A new gameplay trigger can be emitted from the host with `game.questEvent('beacon_lit', 'north_tower', { actor, data: { color: 'blue' } })` and matched by an edge with that name and target.

## Bots & balancing

**Bots for both sides** (`js/sim/bots.js`) share one utility-based brain. For every legal action it estimates expected value from:
- hit chance (light included), resistances, armor, crits and kill bonuses;
- statuses and friendly fire;
- predicted surface chain reactions: oil fires, poison explosions, electrified pools, freezing, barrel blasts.

It also repositions with awareness of hazards and light. Player bots act through the same action API as human clients; enemies use it as their "smart" AI (`enemyBrain: 'basic'` keeps the simple chaser for comparison). Between fights the player bots behave like players: they spend attribute points, craft bombs and potions, equip better gear, carry a torch or drink Nightsight at night, and loot.

**Headless engine.** `new Game({ headless: true })` drops the clock entirely:
- movement is applied instantly, tile by tile, so surface effects still trigger;
- delayed effects (barrel chains, turn hand-offs) run from a queue immediately;
- `game.runCombat()` resolves a whole fight turn by turn.

This runs about **33 encounters/s on one core and ~73/s on 4 worker threads**, about 25× the old accelerated real-time loop.

**Balance harness** (`tools/balance.mjs`, with workers in `tools/balance-worker.mjs`):

```sh
node tools/balance.mjs --tune 12 --runs 12     # auto-tune, write js/data/levels.js, then report
node tools/balance.mjs --runs 12               # just evaluate → docs/BALANCE.md
```

It plays full Level I→III campaigns for party sizes 1–4 across 13 class mixes. Parties retry lost fights, as players do, and rest only at camps. Tuning works like this:
- Each encounter's `hpMul`/`dmgMul` moves toward a target first-try win rate; HP left after winning is used only once the win rate is on target.
- A per-party-size multiplier evens out sizes, normalised so the two kinds of knob don't drift.
- Step sizes adapt (halving on overshoot), because boss fights are cliff-like.

The report also switches one side's tactics off at a time — smart players vs the plain enemy AI, and players without item/surface tactics vs smart enemies — to show what each side's play contributes. See **[docs/BALANCE.md](docs/BALANCE.md)** for the current numbers. The levels were retuned for the half-metre cell grid with elevation, outcrops and climbing. At the time of writing every encounter is within about 8 points of its target (The Warlord runs 8 under) and 82% of smart-vs-smart campaigns are completed. Without item and surface tactics, players complete only 35%.

## Character creation

Name, colour, one of four backgrounds, and 3 free attribute points across **Might / Finesse / Intellect / Vigor** (no D&D rules, just these).

| Background | Kit | Skills |
|---|---|---|
| Sellsword | sword, shield, tunic | Cleave, Shield Bash (knockback through surfaces), Second Wind |
| Ranger | bow, 24 arrows, dagger, ember paste | Aimed Shot, Flare Arrow (ignites a tile), Dash |
| Alchemist | mortar, flasks, oil, firebombs | Acid Splash, Mend — passive *Quick Toss*: throws cost 1 AP |
| Elementalist | staff, tinderbox | Firebolt, Frost Ray, Lightning Lash, Rain |

## Combat — action points

- Exploration is real-time; combat is turn-based and starts when enemies spot you or you strike first (you then act first).
- Each turn gives **+3 AP** (the maximum): an attack or throw is 2, so a turn is typically one attack plus one small action, or one big skill.
- Moving costs **no AP**. Each turn you may walk your **Speed**: 6 m + 1 m per point of Finesse (some enemies are faster or slower — wolves 12 m, slimes 4 m), halved while *Oiled*; unused movement does not carry over. Climbing a scaffold or ledges costs an extra metre of it. The Ranger's Dash adds 6 m. Attack 2 AP, throw 2 AP, item use / interaction / crafting 1 AP, skills 1–3 AP with cooldowns.
- Statuses: Wet, Burning, Chilled, Frozen, Shocked, Stunned, Poisoned, Oiled. They interact: Wet + shock → Stunned, Wet/Chilled + frost → Frozen, physical hits shatter Frozen targets for +50%, Oiled + fire → flare-up, water puts out Burning.
- Downed allies are revived by a healing potion or *Mend*; if everyone falls the party wakes up in the village.

## Light, darkness & accuracy

Attacks and attack spells roll to hit, and **light is a core input**:

| | |
|---|---|
| Base | 90% melee, 85% ranged / spells |
| Finesse | +2% per attacker point above 3, −2% per target point above 3 |
| Target in **☀ Lit** / **◐ Dim** / **● Dark** | 0 / −15% / −35% |
| Attacker in darkness, target lit | +10% (unseen) |
| Target frozen or stunned | +50% |
| **High ground** (ranged & spells) | +6% per level above the target, max +18%; −6% per level below |
| High ground (melee) | ±5% |
| Darkvision (wolves, skeletons, slimes, wisps; *Nightsight Draught*) | treats dark as dim and dim as lit |

The result is clamped to 5–95%.

Every tile's light level is computed from:
- **The light of the location:** day, dawn, dusk or night, named by `light` in `js/data/levels.js` and described in `js/data/lighting.js`. It stays while you play.
- **Shade:** where a tree, a house, a wall or a cliff keeps the sun out, it is one step darker. The rules work that out from the same plans that are drawn (`js/sim/shade.js`), so the dim cells lie in the shadows you see. A felled or burnt tree lets the light in.
- **The marker of a walk** shows it: yellow where it is lit, grey where it is dim, dark blue in the dark. The line of the way is always white.
- **Light sources:** campfires, forges, the hearth of a house (it lights every room, day and night), the lanterns at its door, burning ground, trees and creatures, glowing imps and wisps, electrified water, and a **lit torch held in the off-hand** (bright 2, dim 5). A torch lights your foes, but it lights you too.
- **Clouds:** steam caps light at dim; **smoke bombs** create darkness.

It plugs into the element system:
- Getting Wet (water, rain, wading) puts your torch out.
- Dousing fires darkens the area.
- A missed spell still lands on its tile, so a missed firebolt still ignites the oil.
- Enemies without darkvision prefer well-lit targets.

In the UI:
- Hovering an enemy shows the hit % with its breakdown.
- Targeting colours your range by light level.
- `L` toggles a light-map overlay.
- The time of day and your own light level are on the HUD.

## Terrain: height, climbing & line of sight

- **The world is continuous; the grid is internal.** The simulation keeps a fine **hex cell grid** with cells **half a metre** apart (pointy-top, "odd-r" offset rows; `js/sim/hex.js`). It is used for pathfinding, surfaces, light and "what stands where", and it is never drawn. Everything you can feel is in real metres:
  - **Distances are Euclidean**, measured between world positions (`dist()` in `js/util.js`), not counted in hex steps. A weapon, skill or throw range is a circle of that radius around the caster; blast areas are circles too (`withinRange()`, `circleTiles()`, `areaRadius(r) = r + 0.6 m`). Light radii and fire spread use the same circles.
  - **Movement is any-angle.** A route is found on the cell grid, then pulled taut into straight legs (`findPath` in `js/sim/map.js`): every leg is checked along its whole length for blocked cells, cliffs and a body's width of clearance, so creatures cut corners as far as the terrain allows and never zig-zag along hex edges. Movement costs the real length of the route: 3 m per AP, and when the points run out the creature stops exactly where they ran out, mid-cell if need be (`truncatePath`).
  - **Creatures walk in real space.** While walking, a creature has an exact position (`wx`, `wz`) and moves along its legs at a steady speed in sub-steps of 20 cm; the cell it stands on is simply the one that contains it. Standing still, it is at the centre of its cell. Climbs are short steps followed by a pause.
  - **Line of sight is a real ray** from the viewer's eyes to the target's body, sampled every 20 cm along the true line, so it behaves the same in every direction. The targeting overlay shades the part of the range circle the caster cannot see.
- **Bodies are bigger than cells.** In combat a creature takes up its cell and the ring around it, so others stay about a metre away. Melee reach (1 m) is exactly "next to each other". Outside combat, people walk through each other.
- Levels are laid out on a coarse 1 m grid (roads, sites, scatter: the layout the encounters were designed with), then resampled onto the fine grid.
- **Walls are free geometry, not cells.** Houses are slightly turned rectangles with a door; crypts and ruins are polygon rings, broken for ruins and open where the road passes. All are straight segments at any angle, stored in `levelInfo.walls` and drawn as they are. The cell grid only follows from them: cells whose centre lies under a wall become wall, so they block movement and sight. No wall ever covers a prop.
- **Props** (trees, rocks, chests, stations, barrels, item piles…) have their origin on a cell centre. Their rotation and size are free.
- **Walkability is baked, not computed while searching.** When a level loads (and when a client receives the map), a navigation grid is baked from terrain, elevation and the static objects. It records for every cell whether you can stand on it and which of its six neighbours you can step to, including climbs. Pathfinding, movement, bots and the UI only read it. When an object that blocks or helps climbing appears, disappears or changes (a tree felled, a scaffold burnt), only the cells around it are re-baked (`NavGrid` in `js/sim/map.js`).
- **Elevation.** Every cell has an integer height level (0.45 m each). A step of one level is a walkable slope. Two or more levels is a **cliff**, and pathfinding routes around it. Roads, camps and encounter sites never contain a cliff; the village, camps and ruins are levelled. Wet sites sit in hollows at water level.
- **Rock outcrops, scaffolds and ledges.** Each level has raised rock outcrops: one overlooking every encounter site, and more along the road. Each outcrop has one way up: a wooden **scaffold** (camps, ruins, crypts) or **rock ledges**. Some natural cliffs also get ledges.
  - A climbing aid on either side of a cliff lets you scale up to 6 levels.
  - A climb costs 2 extra steps (1 m) of movement, and the climber pauses on the face.
  - Scaffolds are wood: fire sets them alight, a burning scaffold can't be climbed, and it collapses after two rounds. Burn one to strand an archer on top.
  - Bots climb too, and ranged bots look for high ground.
- **Line of sight is 3D**: a ray from the viewer's eyes (elevation + 2 levels) to the target's body (+1.5) is blocked by anything that rises to meet it. That includes hills, outcrops and cliffs, walls (+5), mountains (+3), trees (+7) and boulders (+2). From higher ground you can see over boulders and low ridges.
- **High ground** improves hit chance (see the table above).
- **Shield Bash** knockback pushes along the line from the attacker. A target shoved into a rise is *Slammed*. A target shoved off a ledge **falls**: 2–3 damage per level dropped.

## Elements & surfaces

Liquids create surfaces; energies transform them. Everything chains:

| Surface | + Fire | + Frost | + Lightning | + Water |
|---|---|---|---|---|
| **Oil** | whole slick ignites | — | — | — |
| **Poison** (puddle) | explodes (chains) | — | — | diluted |
| **Toxic water** (poison in a pool) | steam (no blast) | ice | whole pool electrified | diluted further |
| **Water / Blood** | steam (makes everyone Wet) | ice, and anyone standing in it **freezes** | whole pool **electrified**, everyone Shocked | — |
| **Ice** | melts to water | — | — | — |
| **Fire** | — | extinguished | — | steam |

Oil barrels explode in fire; powder kegs explode violently and chain to nearby barrels. Trees catch fire and spread it; charred trees yield charcoal. Wounds splash blood, which conducts and freezes like water.

### Spills: volume and quality

Liquids don't just land where they are thrown — they **spread**, and how far and how fast depends on *how much* there is and *how good* it is (`js/data/liquids.js`):

- **Volume.** A flask is 1; a burst barrel is worth 10 (less if you have been filling flasks from it). A splash lands first (about 1.6 m round), then the spill **creeps outwards a few cells every round** through anything that can carry it, growing as a round blot (it measures real distance from where it landed, not hex steps). Poison dropped in a pool dissolves through it and oil floats out across it; on dry ground they hardly move (a barrel creeps a couple of cells, a flask not at all). A burst water barrel floods the ground a little.
  - **Reach** is proportional to volume: a standard flask creeps **2–3 cells** beyond its splash; a barrel goes **~10× further** (25 cells, ~12 m).
  - **Speed** is the square root of volume, per round: about 1 cell a round for a flask, 3 for a barrel.
  - Spreading happens **once per round**: at the end of each combat round, and every 4 s of real time out of combat. The cells won in a round appear as a **wave**, one hop after another (about 0.45 s apart in combat, 1.1 s out of it), and anyone standing in the path is caught only when the wave reaches them.
  - Bigger spills also last longer (+15% per doubling), and the further a spill creeps the more **diluted** (weaker) it gets: the edge of a cloud barely bites.
- **Quality** (tiers 1–5: *Weak, Crude, Standard, Potent, Virulent*; `ql` on a flask, barrel or surface). Standard is what everything was before. It scales the **effect** (damage per tick and how many turns you stay poisoned, ×0.6 to ×1.7), the **speed** it spreads at, how far it **reaches** and how long it **lasts**. Oil's quality is its flammability: strong oil burns longer and hotter.
  - Poison barrels found in levels differ in quality (deeper levels are stronger). A flask filled from a barrel or puddle keeps its quality (*Potent Flask of Poison*), and poison brewed at an **alchemy table** comes out Potent.
- **Toxic water.** Poison in water makes the pool *toxic* rather than a different substance: everyone wading in it is poisoned, but it is still water: it makes you Wet, conducts lightning, freezes and boils. It does not explode (that needs a neat puddle). Clean water poured in dilutes it; when the poison fades the water is left.
- **Oil spreads across water too**, and a slick that reaches a flame catches fire. **Fire runs along oil gradually**, as a round front: the cell you light burns at once, then the flames move outwards about 4 cells (2 m) a round (strong oil burns faster, longer and hotter), setting alight whatever stands in the oil as the front reaches it. A blast (barrel, bomb) lights its whole area in the same instant. Poison is different: neat poison explodes at once, but only where it is strong (potency 55% or more), so the thin, diluted edge of a spreading cloud does not burn. The hover tooltip shows a surface's strength and whether it is still spreading.
- **Liquids follow the terrain.** A spill runs down the local fall line: it streams quickly downhill, creeps slowly uphill and never climbs a step of two levels or more, but it pours over a cliff edge to the ground below. On a slope a spilled flask or barrel therefore makes a long tongue downhill instead of a round pool, and the steeper the slope the narrower the stream (sideways spread is strongly resisted). **Height also dries liquids**: water, blood, oil and poison evaporate about 8% faster per level above the water line, up to twice as fast, so puddles on the village plateau vanish sooner than in the bog (the tooltip says "drying fast up here"). A puddle also dries from its rim inwards (each open side adds 10% evaporation), so thin edges and tongues vanish first and the cells shrink away over their last rounds instead of popping out. Tunables: `SLOPE` and `dryRate` in `js/data/liquids.js`.
- **Spills are drawn as soft puddles, not hexagons.** Each wet cell adds a wide blurred bump (plus a narrow one so a lone cell stays visible) to a fine field texture laid over the ground; the shader cuts the surface where the field crosses a threshold, with ground-fixed noise roughening the edge. Cells the spill's edge has only just reached carry a part-full weight `f` (0.5–1), so the outline follows the true radius between cells. See `DecalLayer` (blob mode) in `js/render/renderer3d.js`.

## Crafting & item interactions

- **Combine**: drag one item onto another (or use the 3-slot crafting grid). 38 recipes — most must be **discovered by experimenting**; the recipe book shows hints for the unknown ones. Tools can go into the grid too (drag a herb onto a mortar).
- **Coatings**: drag a paste (ember/frost/storm/venom) or a flask of oil/poison onto a weapon or a stack of arrows. Coated hits add element damage, statuses — and apply the element to the target's tile (fire arrows ignite oil, storm arrows electrify puddles).
- **Use X on Y**: right-click anything to see every way your items apply to it — chop trees, mine rocks, harvest herbs, skin wolves, fill flasks at wells/lakes/barrels/puddles, douse fires, pour liquids, light campfires & forges, ignite barrels, cook meat, burn logs into charcoal, smelt ore, pick or smash locks, heal allies…
- **Throw anything**: flasks shatter into surfaces, bombs combine a liquid with an element, rocks just hurt.
- **Stations**: campfire (cooking, charcoal, resting), forge (smelting, metal gear), workbench, alchemy table. Stations stand in for tools.

Example chains: emberroot → *mortar* → ember paste → coat arrows → shoot an oil barrel next to bandits · burn a tree → chop the charred trunk → charcoal + sulfur (mine it) → gunpowder → flask + gunpowder + cloth → powder bomb · iron ore → lit forge → ingots → sword at the forge with a hammer.

## Controls

| | |
|---|---|
| Left-click | walk / attack / interact (auto-uses an axe or pickaxe on trees and rocks) |
| Right-click | context menu with every action, including "use item on this" |
| `1`–`5` | attack / skills, then click a target · `Space` end turn · `Esc` cancel |
| `I` `C` `P` `N` `H` | inventory, crafting, character, party/connection, help |
| `Enter` | chat · `WASD` pan · `Q`/`E` or middle-drag rotate camera · `F` recenter (while your character walks the camera follows him if he is on screen, and stays put if he is not) · `L` light map · wheel zoom · minimap click to look |
| **Touch (phones/tablets)** | tap = click; in combat and while aiming, the first tap previews (path, AP, hit %) and a second tap on the same spot confirms · long-press = context menu (with tile info) · one finger pans, pinch zooms, twist rotates · ◎ recenter, ☀ light map · tap an empty crafting slot to add an ingredient |

### Screen layout

The HUD is laid out like a classic party RPG (Divinity: Original Sin 2 was the model for the placement; the look is the parchment skin and the stained-glass combat HUD, see `docs/UI-HANDOFF.md`):

- **Left edge**: party portraits in a vertically centred column (click one to look at that hero, drag an item onto it to hand the item over).
- **Left, next to the portraits**: character-side panels (Character, Crafting, Container, Merchant). **Right edge**: the Backpack. Each side shows one panel at a time; Help and Party open in the centre. The minimap and objectives hide while the Backpack is open.
- **Top centre**: the turn order during combat. **Top right**: minimap, weather and objectives.
- **Bottom centre**: the hotbar (attack and skills, with empty slots) with the AP gems above it; **End Turn** at its right. **Bottom left** above the dock: log and chat; the menu buttons are at the right.
- Phones get the same elements in a compact form, with panels as bottom sheets.

## Code layout

```
js/
  data/      items, recipes, enemies, classes, objects, tiles (pure data)
  data/levels.js  the campaign as a list of locations, each with its biome, land, fights, items, houses and trees: edit it to change them
  sim/houses.js  the walls, doorways and furniture of those houses, from the plans that are drawn
  sim/       authoritative game: game.js (turns, actions, movement), rules.js (statuses,
             surfaces, damage), crafting.js, interact.js (item→world rules), skills.js, ai.js,
             worldgen.js (terrain, elevation, outcrops & climbing aids), map.js (elevation, climbing,
             A* with any-angle straightening, 3D line of sight), hex.js (cell grid math), entities.js
  net/       session.js (host diffing, client replica), rooms.js (opens and joins rooms on every transport), channel.js (messages, chunking), transports/ (tabs.js, peerjs.js, relay.js; manual.js, copy-paste WebRTC signalling, is not offered in the UI)
  sim/dialogue.js  conversations: speaker, listeners, votes, handing over; data/dialogues.js has the lines, ui/dialogue.js the window, sim/talks.js joins them with the quests
  sim/light.js  the light of the location, light sources, per-tile light map, hit chance (shared by host & UI)
  sim/shade.js  which cells trees, houses, walls and cliffs keep the sun from; data/lighting.js has the sun and the light of each location
  render/    renderer3d.js (Three.js: instanced terrain/trees/rocks/grass, procedural creature & prop models,
             surface layers, flames + pooled point lights, particles, raycast picking, DOM nameplates & floating text)
  ui/fps.js  the performance panel; F3 hides and shows it
  render/measure.js  where the drawing code says what takes the time of a frame; does nothing until the performance panel is there
  render/gpu-cost.js  times the graphics card and counts the memory it holds, for the performance panel
  render/named.js  gives a mesh its `name` ("Group/thing"), which says what it belongs to
  render/draw-list.js  counts draw calls by what is drawn, from the `name` ("Group/thing") of a mesh or its nearest named parent
  ui/draw-table.js  shows them as a list in the performance panel
  ui/camera-keys.js  moves the camera of the showroom with WASD
  render/models/world-models.js  puts a house, a tree, an object or a creature at a place in the world; used by the campaign, the playground, the stress test and the render catalog
  render/models/houses.js  the houses of the campaign: they open for the player who is inside
  render/models/woods.js  the trees of the campaign, drawn as the simulation says: alive, burning, burnt or felled
  render/models/merge-parts.js  bakes the parts of a finished creature or object into one mesh for each way they are lit, so that a model is one or two draw calls
  render/ground.js  the triangles of the ground, few where it is level, and its colours as textures
  render/vfx/biome-parts.js  the code that only some biomes need, loaded when one is named: the game names those of its locations
  render/vfx/cliffs.js  the rock of steep ground: its paint, and the relief that is carved into the mesh
  render/vfx/rock-face.js  the tile of broken rock that cliffs show, cut and baked in code
  render/shaders/  all shader code (GLSL), as `*.glsl.js` modules that the materials import
  render/shared-mesh.js  draws what shares a shape and a material in one call, wherever on the land it stands
  render/simplify.js  fewer triangles for the same shape, used for stones that are far away
  plans/        what a seed gives, without drawing it: house.js (walls, openings, furniture), woods.js (the colours of wood)
  render/buildings/  procedural houses: elements.js (the parts), cottage.js (puts them together), painter.js (their paint), workshop.js (does the slow work in workers)
  render/trees/  procedural trees, from the layout in js/plans/tree.js and the species in js/plans/tree-species.js: grow.js (the mesh), painter.js (their paint), tree.js (puts trees on the ground)
  ui/        hud.js connects the parts of the HUD in ui/hud/: input.js (mouse, touch, keys, targeting, tile menu), panels.js (the panels, drag & drop), combat-bar.js (party, turns, skills), popups.js (tooltips, context menu, toasts)
  main.js    start screen, solo/multiplayer setup, character creation, lobby, hosting/joining, main loop
tsconfig.json   type checking of plain JavaScript (`npm run typecheck`, part of `npm test`); nothing is compiled. A file is checked once it starts with `// @ts-check`, so far all of js/data. js/sim is checked by tsconfig.sim.json instead, less strictly: names that do not exist are errors, missing types are not
js/data/types.d.ts   the shapes of the rows in js/data: a new field goes here, new rows and names need no change
js/data/enums.js   the names that rows of js/data share (damage types, tools, tree species …); the ids of a table are in an enum beside it, such as ITEM in items.js. js/sim/enums.js has those that only the rules use, js/render/enums.js those of the drawing code. tests/enums.test.js finds misspelt members
tests/sim.test.js   headless simulation tests (npm test)
tests/buildings.test.js   building plans: repeatable, closed walls, a clear way in
tests/goods.test.js   barrels, crates and chests: a seed gives the same one, seeds differ, all fit their cell
tests/gpu-cost.test.js   the performance panel: memory is counted right, the card is timed without waiting
tests/draw-list.test.js   the list of draw calls adds up, and tells the picture from its shadows
tests/merge-parts.test.js   every creature and object looks the same after its parts are merged, and takes few draw calls
tests/shaders.test.js   shader code is only in render/shaders, and no two pieces have the same name
tests/scenery.test.js   data/levels.js names only what exists, and all of it finds its place
server/   the relay for multiplayer, a Cloudflare Worker, see docs/NETWORK.md
tests/rooms.test.js   a game of four over the relay, and how transports are chosen
tools/build.mjs     makes dist/ for a static host (`npm run build`), see "Publish it"
tools/balance.mjs   bot-vs-bot balance harness (see above); docs/BALANCE.md is its report
tools/perf-buildings.mjs  speed of the building generator and the painted look (`npm run perf`, `npm run perf:paint`), see docs/BUILDINGS-PERFORMANCE.md
tools/shoot-tree.mjs  pictures of generated trees, and with --measure their speed, see docs/TREES.md
tools/stress.mjs    stress test (`npm run stress`): grass, a wood and 0 to 20 houses while the camera circles. To watch it, open /stress-test.html on the dev server
```

The rules functions (`matchCombination`, `applyRulesFor`, `skillError`…) are pure and shared by host and clients, so the UI can preview results (combine outcome, available interactions, range/LOS) without a round trip, while the host stays authoritative.

## Rendering notes

- The renderer maps cell `(x, y)` to world `(hx, height, hz)` with `hx = (x + 0.5 + (y odd ? 0.5 : 0))·0.5`, `hz = (y·√3/2 + 0.5)·0.5`.
- **No grid shapes on screen.** Terrain is one mesh on a regular lattice that has nothing to do with the cells. Each lattice point blends the heights and colours of the cells within a metre. Steps of one level are eased into slopes and the edges of cliffs are rounded, so neither the levels nor the hexes show. The mesh has a corner at every point only where the ground bends. Level ground and even slopes are covered by large triangles, so the colours lie in textures and not on the corners (`js/render/ground.js`). Where heights jump by a cliff, a tight kernel keeps the face steep, and steep ground is bare rock of the biome's own stone, with a relief of its own (`js/render/vfx/cliffs.js`). Surfaces (oil, water, fire…), range and light overlays are soft decals that hug the ground and fade out at their edges. Walls are continuous masonry. The hover marker is a circle on the ground, or a ring around a creature's feet: there is no cell outline. Pointing near a creature's feet selects it.
- Clicking raycasts against creatures, props and tree/rock instances first, then marches the ray over the height field.
- **Smooth movement.** The host moves creatures continuously along straight legs and reports where they stand (`wx`, `wz`) together with the corners they turned at since the last report (`tr`). Clients receive those reports in uneven 10 Hz bursts. The renderer queues the reported points per creature and walks them at the host's pace (faster when it falls behind), easing towards that point so corners are rounded a little. A long walk at an awkward angle now deviates 0 m from the straight line (the cell-by-cell version wandered about a metre off it).
- **Overlays are circles, not cells.** Ranges and blast areas are soft polar meshes that hug the terrain (`DiscLayer`), with a thin rim at exactly the radius; the range disc is tinted by light and left unlit where the caster has no line of sight. On your turn in combat the whole area you can walk to with your movement points is shaded, with a bright edge (`reachField` in `js/sim/map.js`): it bends round walls, cliffs, trees and other creatures exactly as real routes do, and climbs cost their pause. The path preview under the pointer is a dotted line along the real route, green while affordable and red beyond.
- Static scenery (the terrain mesh, ~1k trees, grass tufts) uses `InstancedMesh` or a single mesh, so draw calls stay low. Dynamic lights are a pool of 8 point lights assigned to the nearest fires. How to keep it fast, and how to measure it, is in [docs/PERFORMANCE.md](docs/PERFORMANCE.md).
- **Painted look** (`js/render/paint-filter.js`) repaints every finished frame of the campaign and the showroom: brush dabs that follow the shapes (an anisotropic Kuwahara filter), ink outlines, light steps and richer color. The defaults are `paintControls` in `js/render/vfx/settings.js`.
- **Color grading** is the last step of the same filter, and a single pass of its own when the painted look is off. Its numbers are the `grade` of each biome in `js/data/palettes.js`. Very strong colors, such as fire, keep their own.
- **Anti-aliasing** runs in two steps on every device: MSAA on the canvas for triangle edges, then an SMAA pass over the finished frame for edges drawn inside shaders (`js/render/post-aa.js`; the pass itself is vendored from Three.js r160).
- Needs WebGL with a real GPU for smooth framerates (software rendering works but is slow).

## Known limitations (it's a prototype)

- The whole party is pulled into a fight, even members far away.
- The world is fully visible. Defeated enemies stay defeated, and the host runs the simulation.
- Internet play depends on the public PeerJS broker being up; some strict NATs need the relay, see docs/NETWORK.md.
