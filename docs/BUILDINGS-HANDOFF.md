# Buildings handover

State on 23 December 2026, branch `claude/cool-johnson-36czux`, no pull request. [Buildings](BUILDINGS.md) explains the generator and its rules; this page holds only what the next session needs besides it.

## Do this next: the verdict on the interior, then other decoration

The room has woodwork, daylight in its windows and a furnished entrance now, see [Room](BUILDINGS.md#room), and waits for the owner's opinion. After that comes other decoration, for which they have not said what they want. The building sheet shows a bench, a sign, steps and banners.

Decided on 23 December: the plasters and the windows are approved. The lowest shingle course stays modelled board by board, all others are flat ([Shingles](BUILDINGS.md#shingles)). The house is a shell and its inside is built apart, because the owner does not want faces drawn that the player cannot see ([Shell and inside](BUILDINGS.md#shell-and-inside)).

## Where we are

- **Accepted for now** (23 December): the owner is content with the stone and with everything else as it stands. If they notice faults later, those are fixed separately, so do not reopen these parts unasked.
- **Stone:** wall and chimney share one stone, with depth in the joints: see [Fieldstone](BUILDINGS.md#fieldstone).
- **Shade between parts:** ambient occlusion at every joint between models, as a Cycles bake would give: see [Edges and joints](BUILDINGS.md#edges-and-joints). `TOUCH` and `REACH` in `joints.js` and the curve in `jointShade` in `textures.js` set how strong it is.
- **Thatch:** approved. **Second storey:** exists only from outside.

After the interior, in the owner's order: other decoration. No reference shows an interior.

## How the owner works

- Writes in Russian. Wants screenshots, with close-ups, as soon as there is something to see and after every step. **Always show the textured view and its mesh side by side,** so that they see where the polygons are; `tools/shoot-cottage.mjs` does this by itself.
- Wants calm, hand-painted brushwork as in the references, few triangles and no visible repeats. Rejected realistic or generic materials.
- No new tests until they approve the final look. Run the existing ones when a change touches covered code: `node tests/buildings.test.js` and `npm run test:gl`.

## The parts, as they are now

Paint is in `textures.js`, shapes in `elements.js`, placement in `cottage.js`.

| Part | Where | Now |
|---|---|---|
| Stone wall, gable | `rubble()`, `hewnStone()`; `define('wall')`, `define('gable')` | Flat panels. The footing has no depth in its joints, only painted stones and real chips. |
| Chimney | `paintings.stack`, `hewnPiece()`; `stackSides()`, `define('stackCap')` | One solid block. Its painting repeats every four courses. |
| Plaster upstairs | `daub()`; `define('frame')`, `gableDaub` | Trowel strokes, hair cracks, and two small places where laths show. Four metres long, 300 units a metre. |
| Plaster inside | `plaster()`; the inner half of `sheet` | The same strokes, a little darker, and two places where stones show. |
| Windows | `glaze()` in `plan.js`; `define('window')`, `windowUpper`, `attic`, `shutter`, `glazing()`; `glass()` | Three sizes, four kinds of glass, a third to a half of them dark. The upper ones have no hole in the wall. From inside all show the sky. |
| Interior | `furnish()` in `plan.js`; `furnishings()` in `props.js` | Hearth, bed, table, stool, rug, sometimes a shelf and a chest; in the wing a mat, a bench with boots and cloaks on pegs. Skirting, wall plates, posts and beams. No boards between the beams, no stairs. |
| Yard | `dress()` in `plan.js`; `yardGoods()` in `props.js` | Barrels, crates, sacks, boulders, woodpile, lantern, ivy. The building sheet also shows a bench, a sign, steps and banners. |

Known faults: pale strips at the inner corner between house and wing.

## Limits

- **Texture sheet:** 4,026 of 4,096 units used. 4,096 is the most that some graphics cards take, so larger pieces need a sheet of their own. Painting takes about 8 seconds in this container.
- **Triangles,** most in 300 seeds: 7,024 with one storey (limit 10,500), 8,338 with two (limit 12,000), all at full size and shut. The limits could come down.
- **Where they go,** house 1: 5,102 shut, 6,668 open. It was 7,058 before the flat courses and the shell. The roof takes most, its lowest course alone 1,056.
- **Where to save,** estimated and offered to the owner, not decided: fewer chips at the eaves (350), beams without a bend (230), slabs with fewer corners (200), barrel rims (120), chimney sections (110), footing (100).
- **The shade between parts** takes about 2 to 3 seconds per house here, on the processor, at every build, and about 1.5 more when the house is first opened. The game stands still meanwhile. Before the campaign it should move to a worker or be stored.
- **Speed of the carved joints is unmeasured** on a real graphics card. They cost up to 21 texture reads per pixel of stone close by, and none with reduced effects.
- **Looking inside** hides the walls that face the camera, so what hangs on a wall must belong to the part of that wall. Furniture must leave the way from door to hearth free; the test walks it.
- `wall`, `plaster` and `daub` continue sideways into the next panel; `test:gl` checks the edges.

## Already learned

- **Stone the owner rejected:** ragged or saw-like edges, edges so soft that stones look flat, pale blotches on corners, grey or greenish colours, joints that are black or too pale, bumpy relief, separate blocks with gaps.
- **Joints must meet** wherever two faces share an edge; the owner looks for this.
- Shade set on the corners of a wall panel turns the stone grey. Paint it instead (`even`).
- Keep modelled chips to the eaves: on every board they took houses to 14,000 triangles.
- Upper plaster: one flat colour looked empty, and strong dark patches looked dirty. Keep the bare places few and small, and clear of the windows.
- Broad straw tufts look like shingles, and straw must not hang over the gables.
- The ridge sags; `lash()` moves the ropes to match.

## Looking at it

- Showroom: `vfx-showroom.html?biome=meadow&effect=cottage&house=718-thatch-50-45-60-2` (seed, roof, size, wear, ivy, storeys).
- Close-ups: `node tools/shoot-cottage.mjs OUT_DIR stack,cap,gable 1-shingle-50-45-20-1` shows the chimney and the stone; `wall,face,end` the front; `room,room2 --inside` the interior; `hall --inside` the entrance; `panes` the windows; `daub` and `plaster --inside` the two plasters. More views go into `VIEWS`, `--plain` leaves the mesh out, and `--joints` shows the baked shade in its place. Playwright must be found: `NODE_PATH=$(npm root -g)`.
- Good houses: 1 (outside chimney, low wing), 8 (no wing), 2, 718 (thatch, two storeys).
- In this container `test:gl` needs `CHROME` set to a script that runs `/opt/pw-browsers/chromium --no-sandbox "$@"`.
- To count triangles, call `buildCottage(plan, {})` in Node with a `module.register` hook that resolves `three` to `vendor/three.module.min.js`.

## Later

Inside of the second storey; a middle level of detail and the switch by distance; boulders, which look too smooth; then the next building type (the smithy was suggested, not chosen).
