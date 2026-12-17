# Emberwake — co-op RPG prototype

A **3D** browser prototype of an open-world RPG with **turn-based action-point combat**, a deep **crafting & item interaction** system and **peer-to-peer co-op for up to 4 players** (one player hosts — no dedicated server).

No build step and almost no art assets (just a few 9-slice UI sprites in `img/ui/`): plain ES modules + [Three.js](https://threejs.org) (r160, vendored in `vendor/`, MIT). The world is ordinary continuous 3D — smooth hilly terrain with real elevation (slopes, rock outcrops, cliffs you climb by scaffolds and ledges, high ground, 3D line of sight), low-poly procedural models, dynamic shadows, fire light, rotatable camera. Distances, movement, targeting and line of sight all work in real metres: creatures walk straight lines at any angle and ranges are true circles. Underneath, an invisible half-metre **hex cell grid** only handles pathfinding, surfaces and what stands where.

## Run it

Serve the folder over HTTP (ES modules don't load from `file://`):

```sh
python3 -m http.server 8080      # or: npm start
# open http://localhost:8080
```

It also works as-is on any static host (GitHub Pages, Netlify…). Peers need to reach the page and each other.

### Visual effects

See the [elemental VFX handover](docs/VFX-HANDOFF.md) for implementation notes, visual checks and remaining work.

Use the gear button in the game or **Visual effects** in the [showroom](vfx-showroom.html) to tune fire density, brightness, local lighting, glowing ground cracks, lightning glow and contact flashes. The showroom saves its settings separately from the campaign in this browser. In the showroom, Reset sliders restores all eight sliders. Fire intensity scales flame height, ember rise, density, brightness and cast light together from 0% (coals only) to 200%. Above 100%, height increases more slowly, reaching 133% of normal at full intensity. Light range adjusts the reach of the cast light independently. Both default to 100%.

In the showroom, open **Visual effects** to select Pale gold (default), Candlelight, Blue flame or Original orange. Adjust Edge, Flame, Core and Light with the color swatches. Embers and ground cracks follow the fire colors. Pick Pale gold again to reset the palette.

The showroom uses the game renderer without a campaign. Switch between a single flame, a burning character, sloped terrain, patches of fire, Lightning Lash and electrified water. Use Orbit or drag with the middle mouse button. Pause freezes the effects while you move the camera. Press Replay while paused to inspect the start of a strike. Zoom 1 is the default game view, 2.2 is the closest gameplay view and higher values are for inspection.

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

- Over the internet, players connect directly to the host (WebRTC). A free public broker (PeerJS) and public STUN servers are used only for the handshake.
- Other tabs of the same browser connect without any server (`BroadcastChannel`), which is also how to test multiplayer on one computer: each tab is its own player. If the internet service is unreachable, the host sees a notice and the code still works for the same browser.
- A heartbeat frees the slot of anyone who disappears without saying goodbye.
- Simulation ticks run on a Worker timer so the host keeps working when the host's tab is in the background.

## The campaign: three levels

| Level | Time | Encounters (last one guards the Waygate) |
|---|---|---|
| **I. The Greenwood Road** | day | Wolf Pack · The Bog (slimes, poison) · Bandit Scouts (oil barrels) · **The Dire Wolf** |
| **II. Smugglers' Marsh** | dusk into night, water everywhere | Storm Cultists (rain + lightning) · Oil Depot · Cinder Imps (powder kegs) · **The Warlord** |
| **III. The Frozen Barrow** | night; the dead see in the dark | Barrow Watch · Wisp Pools (freezing water) · The Ossuary · **The Barrow King** |

Each level is generated from a fixed seed: a road runs from the start camp (Level I starts in the village with the merchant and all crafting stations) past four designed encounter sites to a Waygate. There is a rest campfire midway. Fights scale with party size: every extra player adds enemies, and a tuned multiplier sets enemy health and damage. When the boss falls, the whole party gathers at the Waygate to travel on, keeping levels and gear. An objectives panel and minimap markers track progress.

### Quests

Talk to **Mara** near the Greenwood village campfire to start **The Missing Courier**. Open the **Quest Journal** with **J** or the scroll button to review current objectives and clues. Teal diamonds mark the people and places the party knows to look for.

The party shares quest progress in solo and co-op campaigns. Choices can open or close routes. The player who picks an option pays its cost or receives its reward. Quest outcomes and pending reports are saved with the campaign. If area attacks or hazards kill Iven, return to Mara to report his death. The rescue stays failed after the report.

Author quests in `js/data/quests.js`. An offer enters the first node, and each node can define an objective, a hint, map markers, and outgoing edges. The host checks edges with the same trigger in order. A guarded success edge can fall through to a recovery edge. Give a dialogue choice an `on` ID, a target role, and a label. Use `text` for notes and `say` for NPC replies. A `clue` ID records what the party learned. Mark an NPC `vulnerable: true` and give them HP and a status map to let hazards hurt them and emit `site_died`. Set `handoff: true` on a failed node to keep its report objective available. Use `requires` for quest prerequisites and stable IDs for quests and nodes, since saves refer to them.

| Trigger | Target and event data |
|---|---|
| `region_entered` | Region ID. Regions have fine-grid coordinates and a radius in metres. Visits are recorded for the party. |
| `item_collected`, `item_crafted`, `item_equipped` | Item ID. Collection and crafting include the quantity added or made. |
| `skill_cast` | Skill ID. Fires even if the cast misses. |
| `enemy_defeated`, `encounter_alerted`, `encounter_cleared` | Enemy type for a kill and group ID for encounter events. |
| `rested`, `phase_changed`, `site_died` | Campfire type, new time phase, or quest site role. |
| `container_opened`, `lock_unlocked` | Container type with `entityId` and `site`. Unlocking also includes `method` (`key` or `force`). |
| `item_purchased`, `item_transferred` | Item ID with quantity. A purchase includes `cost` and `merchantId`. A transfer includes `recipientId` and counts what the recipient received. |
| `consumable_used`, `ally_revived` | Item ID for direct use and player class for an ally revived by healing. Both include `recipientId`. |
| `object_destroyed` | Object type with `entityId`, `site`, `x`, `y`, and `damageType`. |
| `surface_reacted` | `oil_ignited`, `poison_ignited`, `water_frozen`, `water_charged`, or `steam_charged`. Quantity counts affected cells. The payload includes `x`, `y`, `element`, and the previous `surface`. |
| `terrain_climbed` | `scaffold` or `ledge`, with landing coordinates and the elevation change `rise`. |
| `player_level_up`, `party_wiped` | Player class with the new `level`, or campaign level ID with the last combat `round`. |

An edge’s `when` array requires every condition. Nest `all`, `any`, or `not` to combine checks.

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
- **Time of day:** day, then dusk, night and dawn (≈10 min of real time per day; combat rounds pass one minute each; resting at a campfire skips the night).
- **Terrain:** forest canopy and interiors are one step darker.
- **Light sources:** campfires, forges, burning ground, trees and creatures, glowing imps and wisps, electrified water, and a **lit torch held in the off-hand** (bright 2, dim 5). A torch lights your foes, but it lights you too.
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
- The clock and your own light level are on the HUD.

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
| **Poison** | explodes (chains) | — | — | diluted |
| **Water / Blood** | steam (makes everyone Wet) | ice, and anyone standing in it **freezes** | whole pool **electrified**, everyone Shocked | — |
| **Ice** | melts to water | — | — | — |
| **Fire** | — | extinguished | — | steam |

Oil barrels explode in fire; powder kegs explode violently and chain to nearby barrels. Trees catch fire and spread it; charred trees yield charcoal. Wounds splash blood, which conducts and freezes like water.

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
- **Top centre**: the turn order during combat. **Top right**: minimap, clock and objectives.
- **Bottom centre**: the hotbar (attack and skills, with empty slots) with the AP gems above it; **End Turn** at its right. **Bottom left** above the dock: log and chat; the menu buttons are at the right.
- Phones get the same elements in a compact form, with panels as bottom sheets.

## Code layout

```
js/
  data/      items, recipes, enemies, classes, objects, tiles (pure data)
  sim/       authoritative game: game.js (turns, actions, movement), rules.js (statuses,
             surfaces, damage), crafting.js, interact.js (item→world rules), skills.js, ai.js,
             worldgen.js (terrain, elevation, outcrops & climbing aids), map.js (elevation, climbing,
             A* with any-angle straightening, 3D line of sight), hex.js (cell grid math), entities.js
  net/       transport.js (PeerJS / BroadcastChannel + chunking; copy-paste WebRTC signalling is still there but no longer offered in the UI), session.js (host diffing, client replica)
  sim/light.js  time of day, light sources, per-tile light map, hit chance (shared by host & UI)
  render/    renderer3d.js (Three.js: instanced terrain/trees/rocks/grass, procedural creature & prop models,
             surface layers, flames + pooled point lights, particles, raycast picking, DOM nameplates & floating text)
  ui/        hud.js (panels, drag & drop, context menus, targeting)
  main.js    start screen, solo/multiplayer setup, character creation, lobby, hosting/joining, main loop
tests/sim.test.js   headless simulation tests (npm test)
tools/balance.mjs   bot-vs-bot balance harness (see above); docs/BALANCE.md is its report
```

The rules functions (`matchCombination`, `applyRulesFor`, `skillError`…) are pure and shared by host and clients, so the UI can preview results (combine outcome, available interactions, range/LOS) without a round trip, while the host stays authoritative.

## Rendering notes

- The renderer maps cell `(x, y)` to world `(hx, height, hz)` with `hx = (x + 0.5 + (y odd ? 0.5 : 0))·0.5`, `hz = (y·√3/2 + 0.5)·0.5`.
- **No grid shapes on screen.** Terrain is one mesh on a regular lattice that has nothing to do with the cells. Each lattice point blends the heights and colours of the cells within a metre. Where heights jump by a cliff, a tight kernel keeps the face steep, and steep ground is coloured as bare rock. Surfaces (oil, water, fire…), range and light overlays are soft decals that hug the ground and fade out at their edges. Walls are continuous masonry. The hover marker is a circle on the ground, or a ring around a creature's feet: there is no cell outline. Pointing near a creature's feet selects it.
- Clicking raycasts against creatures, props and tree/rock instances first, then marches the ray over the height field.
- **Smooth movement.** The host moves creatures continuously along straight legs and reports where they stand (`wx`, `wz`) together with the corners they turned at since the last report (`tr`). Clients receive those reports in uneven 10 Hz bursts. The renderer queues the reported points per creature and walks them at the host's pace (faster when it falls behind), easing towards that point so corners are rounded a little. A long walk at an awkward angle now deviates 0 m from the straight line (the cell-by-cell version wandered about a metre off it).
- **Overlays are circles, not cells.** Ranges and blast areas are soft polar meshes that hug the terrain (`DiscLayer`), with a thin rim at exactly the radius; the range disc is tinted by light and left unlit where the caster has no line of sight. On your turn in combat the whole area you can walk to with your movement points is shaded, with a bright edge (`reachField` in `js/sim/map.js`): it bends round walls, cliffs, trees and other creatures exactly as real routes do, and climbs cost their pause. The path preview under the pointer is a dotted line along the real route, green while affordable and red beyond.
- Static scenery (the terrain mesh, ~1k trees, grass tufts) uses `InstancedMesh` or a single mesh, so draw calls stay low. Dynamic lights are a pool of 6 point lights assigned to the nearest fires.
- Needs WebGL with a real GPU for smooth framerates (software rendering works but is slow).

## Known limitations (it's a prototype)

- The whole party is pulled into a fight, even members far away.
- The world is fully visible. Defeated enemies stay defeated, and the host runs the simulation.
- Internet play depends on the public PeerJS broker being up; some strict NATs need a TURN server, which isn't included.
