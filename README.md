# Emberwake — co-op RPG prototype

A 3D browser prototype of an open-world RPG with turn-based combat and peer-to-peer co-op for up to 4 players. Plain ES modules and [Three.js](https://threejs.org) (r160, vendored in `vendor/`, MIT), with no build step while developing.

**[Component catalog](ui-components.html)**: every element of the interface, live and with its settings. With the server running, open <http://localhost:8080/ui-components.html>, or go straight to one, such as the [backpack](http://localhost:8080/ui-components.html?show=backpack) or its [close button](http://localhost:8080/ui-components.html?show=close). The [interface guide](docs/UI-STYLE.md) has the rules, the looks that were turned down, and why.

## Run it

ES modules don't load from `file://`, so serve the folder over HTTP.

| Command | What it does |
|---|---|
| `npm run dev` | Hot-reload server on http://localhost:8080 (`PORT` picks another port) |
| `npm start` | Plain server on the same port; any static host works too |
| `npm run build` | Writes the game alone to `dist/` ([deploying](docs/DEPLOY.md)) |
| `npm run preview` | Serves `dist/` on http://localhost:8081 |
| `npm test` | Lint, type checks and tests |
| `npm run test:gl` | WebGL check |
| `npm run deps` | Writes `.perf/deps-map.html`: what each page pulls in |
| `npm run perf`, `npm run perf:paint` | Speed of the building generator and the painted look |
| `npm run stress` | Stress test |

The dev server swaps edited styles in place and reloads the tab on other changes.

**Build rules:** an image that the HUD finds by an id must lie in a folder listed in `BY_ID` in `tools/build.mjs`, and a new worker needs a name ending in `-thread.js`.

## Pages

| Page | What it is |
|---|---|
| `index.html` | The game |
| `vfx-showroom.html` | Playground for effects, biomes and models ([guide](docs/SHOWROOM.md)) |
| `ui-components.html` | Interface elements one by one |
| `render-catalog.html` | Everything the renderer draws |
| `stress-test.html` | Rendering stress test |
| `blockout.html` | The view of the lake city, laid out in basic shapes |

## Modules

| Path | Contents |
|---|---|
| `js/main.js` | Start screen, lobby, hosting and joining, main loop |
| `js/data/` | Content and settings as plain data: levels, items, quests, lines |
| `js/gameplay/` | The authoritative simulation, also runs headless |
| `js/net/` | State sync, rooms and transports |
| `js/blueprints/` | What a seed gives (houses, trees), without drawing it |
| `js/render/` | Three.js drawing, shared by the game and the playground; GLSL is in `shaders/` |
| `js/ui/` | HUD, windows and the performance panel |
| `server/` | Multiplayer relay (Cloudflare Worker) |
| `tools/` | Dev server, build, balance and measuring scripts |
| `tests/` | Tests run by `npm test` |

The host's browser runs the simulation; clients send intents and get state diffs back. Play is peer to peer over WebRTC, with no dedicated server ([networking](docs/NETWORK.md)).

Which file does what, and how types are checked: [code layout](docs/CODE-LAYOUT.md).

## Documents

**The game**
- [Game rules and controls](docs/GAME-RULES.md)
- [Elements and interactions](docs/ELEMENTS.md)
- [Writing quests](docs/QUESTS.md)
- [Bots and balancing](docs/BALANCING.md), [balance report](docs/BALANCE.md)

**Technical**
- [Repository rules](AGENTS.md)
- [Rendering](docs/RENDERING.md), [performance](docs/PERFORMANCE.md)
- [Biomes](docs/BIOMES.md), [buildings](docs/BUILDINGS.md), [trees](docs/TREES.md), [barrels, crates and chests](docs/GOODS.md)
- [Networking](docs/NETWORK.md), [deploying](docs/DEPLOY.md)

**Style**
- [Visuals](docs/VISUAL-STYLE.md), [interface](docs/UI-STYLE.md), [item art](docs/ITEM-ART-STYLE.md)
