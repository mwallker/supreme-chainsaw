# Code layout

The main files, what each is for, and how types are checked. Paths are under `js/` unless they start with another folder.

```
js/
  data/      items, recipes, enemies, classes, objects, tiles (pure data)
  data/levels.js  the campaign as a list of locations, each with its biome, land, fights, items, houses and trees: edit it to change them
  gameplay/houses.js  the walls, doorways and furniture of those houses, from the plans that are drawn
  gameplay/       authoritative game: game.js (turns, actions, movement), rules.js (statuses,
             surfaces, damage), crafting.js, interact.js (item→world rules), skills.js, ai.js,
             worldgen.js (terrain, elevation, outcrops & climbing aids), map.js (elevation, climbing,
             A* with any-angle straightening, 3D line of sight), hex.js (cell grid math), entities.js
  net/       session.js (host diffing, client replica), rooms.js (opens and joins rooms on every transport), channel.js (messages, chunking), transports/ (tabs.js, peerjs.js, relay.js; manual.js, copy-paste WebRTC signalling, is not offered in the UI)
  gameplay/dialogue.js  conversations: speaker, listeners, votes, handing over; data/dialogues.js has the lines, ui/dialogue.js the window, gameplay/talks.js joins them with the quests
  gameplay/light.js  the light of the location, light sources, per-tile light map, hit chance (shared by host & UI)
  gameplay/shade.js  which cells trees, houses, walls and cliffs keep the sun from; data/lighting.js has the sun and the light of each location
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
  render/blockout/  layouts of scenes in basic shapes, to agree on where things stand before anything is modelled: lake-city.js, shown by /blockout.html
  render/ground.js  the triangles of the ground, few where it is level, and its colours as textures
  render/vfx/biome-parts.js  the code that only some biomes need, loaded when one is named: the game names those of its locations
  render/vfx/cliffs.js  the rock of steep ground: its paint, and the relief that is carved into the mesh
  render/vfx/rock-face.js  the tile of broken rock that cliffs show, cut and baked in code
  render/shaders/  all shader code (GLSL), as `*.glsl.js` modules that the materials import
  render/shared-mesh.js  draws what shares a shape and a material in one call, wherever on the land it stands
  render/simplify.js  fewer triangles for the same shape, used for stones that are far away
  blueprints/        what a seed gives, without drawing it: house.js (walls, openings, furniture), woods.js (the colours of wood)
  render/buildings/  procedural houses: elements.js (the parts), cottage.js (puts them together), painter.js (their paint), workshop.js (does the slow work in workers)
  render/trees/  procedural trees, from the layout in js/blueprints/tree.js and the species in js/blueprints/tree-species.js: grow.js (the mesh), painter.js (their paint), tree.js (puts trees on the ground)
  platform/  the adapter to the browser, the only code that reaches it: views, page, time, canvases, styles, storage
  ui/dom.js  the icons of the interface, as drawings for createDrawing()
  ui/tools/  helpers of the pages and developer tools, one module each: styled.js, download.js, panel-rows.js
  ui/        hud.js connects the parts of the HUD in ui/hud/: input.js (mouse, touch, keys, targeting, tile menu), panels.js (the panels, drag & drop), combat-bar.js (party, turns, skills), popups.js (tooltips, context menu, toasts)
  main.js    start screen, solo/multiplayer setup, character creation, lobby, hosting/joining, main loop
tsconfig.json   type checking of plain JavaScript (`npm run typecheck`, part of `npm test`); nothing is compiled. A file is checked once it starts with `// @ts-check`, so far all of js/data. js/gameplay is checked by tsconfig.gameplay.json instead, less strictly: names that do not exist are errors, missing types are not
js/data/types.d.ts   the shapes of the rows in js/data: a new field goes here, new rows and names need no change
js/data/enums.js   the names that rows of js/data share (damage types, tools, tree species …); the ids of a table are in an enum beside it, such as ITEM in items.js. js/gameplay/enums.js has those that only the rules use, js/render/enums.js those of the drawing code, js/ui/enums.js those of the interface. tests/enums.test.js finds misspelt members
tests/sim.test.js   headless simulation tests (npm test)
tests/buildings.test.js   building plans: repeatable, closed walls, a clear way in
tests/goods.test.js   barrels, crates and chests: a seed gives the same one, seeds differ, all fit their cell
tests/gpu-cost.test.js   the performance panel: memory is counted right, the card is timed without waiting
tests/draw-list.test.js   the list of draw calls adds up, and tells the picture from its shadows
tests/merge-parts.test.js   every creature and object looks the same after its parts are merged, and takes few draw calls
tests/shaders.test.js   shader code is only in render/shaders, and no two pieces have the same name
tests/scenery.test.js   data/levels.js names only what exists, and all of it finds its place
server/   the relay for multiplayer, a Cloudflare Worker, see NETWORK.md
tests/rooms.test.js   a game of four over the relay, and how transports are chosen
tools/build.mjs     makes dist/ for a static host (`npm run build`), see DEPLOY.md
tools/balance.mjs   bot-vs-bot balance harness (see BALANCING.md); BALANCE.md is its report
tools/perf-buildings.mjs  speed of the building generator and the painted look (`npm run perf`, `npm run perf:paint`), see BUILDINGS-PERFORMANCE.md
tools/shoot-tree.mjs  pictures of generated trees, and with --measure their speed, see TREES.md
tools/stress.mjs    stress test (`npm run stress`): grass, a wood and 0 to 20 houses while the camera circles. To watch it, open /stress-test.html on the dev server
```

The rules functions (`matchCombination`, `applyRulesFor`, `skillError`…) are pure and shared by host and clients, so the UI can preview results (combine outcome, available interactions, range/LOS) without a round trip, while the host stays authoritative.
