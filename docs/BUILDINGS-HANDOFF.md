# Buildings handover

State on 23 December 2026, branch `claude/cool-johnson-36czux`, no pull request. [Buildings](BUILDINGS.md) explains the generator and its rules; this page holds only what the next session needs besides it.

## Do this next: the verdict on the new wood

Three questions are with the owner:

1. **Is the interior right,** or should something change? It is the only finished part they have not judged yet.
2. **Which decoration comes next?** The building sheet shows a bench, a sign, steps and banners. Suggested to them: a bench below a window and stone steps for the cottage, and sign and banners kept for the smithy and the market stall. They have not answered.
3. **Is the wood right now?** The owner rejected the first wall styles of the house generator, above all their wood, and sent [the stone cottage](buildings/reference-stone-cottage.jpg) as the model for doors, barrels and beams. They then sent a painted crate as a second model, and rejected three more versions. Everything must stay procedural. Of four ways side by side they wanted a mix of the one like the roof and the one like the crate, and sent a painted plank as the model; the wood now follows that plank. See [Wood](BUILDINGS.md#wood). Once they accept it: should a seed pick the wall style by itself? Stone is still the default.

## Done on 23 December

| Work | Commit | Owner |
|---|---|---|
| Shingles are flat courses with a normal map; only the lowest course is modelled: [Shingles](BUILDINGS.md#shingles) | `6b4b432` | Decided to keep the lowest course modelled |
| The house is a shell, and its inside is built on the first entry: [Shell and inside](BUILDINGS.md#shell-and-inside) | `86da8a4` | Asked for it: no faces the player cannot see |
| Both plasters painted anew: [Plaster](BUILDINGS.md#plaster) | `f11c86b` | Approved |
| Windows in three sizes with four kinds of glass, some dark: [Windows](BUILDINGS.md#windows) | `9dd1df2` | Approved |
| Woodwork, beams, sky in the windows, furnished entrance: [Room](BUILDINGS.md#room) | `b7f710e` | Waiting |
| Panel to generate houses: seed, storeys, roof, chimney, wing, lean-to, canopy, gables and four wall styles: [House generator](BUILDINGS.md#house-generator) | `0574f04` | Asked for the panel; rejected the wood of the styles |
| Beams, boards, doors, barrels, crates and floor painted anew after the reference: [Wood](BUILDINGS.md#wood) | `808907e` | Strokes and edges too sharp |
| Softer strokes, chips cut into the beams, flat boards with clean gaps: [Wood](BUILDINGS.md#wood) | `4e7f2c4` | Rejected: chips, stripes, noise, strokes too small |
| Four ways to paint the wood, bevels like those of the stone blocks: [Wood](BUILDINGS.md#wood) | `6dbbc41` | Wanted: between the roof and the crate |
| Wood after the painted plank: splits with a lit lip, broad flat strokes: [Wood](BUILDINGS.md#wood) | `aa9be88` | Wanted: splits of the beams fewer and lighter, a few knots |
| The same with those changes | `197de28` | "Almost good": keep this version. Wanted: edges in another colour as on the stones, ambient occlusion, the iron of the door as a layer with its own texture |
| Those three changes: [Wood](BUILDINGS.md#wood) | `3544fdd` | The contrast is right. Wanted: softer corners and ends of beams, by normal maps and not by triangles |
| Round edges by a normal map: [Wood](BUILDINGS.md#wood) | `ce23d07` | Waiting |

Both test commands passed after each of these steps.

## Where we are

- **Accepted for now:** the owner is content with the stone and the rest of the outside. If they notice faults later, those are fixed separately, so do not reopen these parts unasked.
- **Stone:** wall and chimney share one stone, with depth in the joints: see [Fieldstone](BUILDINGS.md#fieldstone).
- **Shade between parts:** ambient occlusion at every joint between models, as a Cycles bake would give: see [Edges and joints](BUILDINGS.md#edges-and-joints). `TOUCH` and `REACH` in `joints.js` and the curve in `jointShade` in `textures.js` set how strong it is.
- **Thatch:** approved. **Second storey:** exists only from outside.

No reference shows an interior.

## How the owner works

- Writes in Russian. Wants screenshots, with close-ups, as soon as there is something to see and after every step. **Always show the textured view and its mesh side by side,** so that they see where the polygons are; `tools/shoot-cottage.mjs` does this by itself.
- Wants calm, hand-painted brushwork as in the references, few triangles and no visible repeats. Rejected realistic or generic materials.
- No new tests until they approve the final look. Run the existing ones when a change touches covered code: `node tests/buildings.test.js` and `npm run test:gl`.

## The parts, as they are now

Paint is in `textures.js` and `wood.js`, shapes in `elements.js`, placement in `cottage.js`.

| Part | Where | Now |
|---|---|---|
| Stone wall, gable | `rubble()`, `hewnStone()`; `define('wall')`, `define('gable')` | Flat panels. The footing has no depth in its joints, only painted stones and real chips. |
| Chimney | `paintings.stack`, `hewnPiece()`; `stackSides()`, `define('stackCap')` | One solid block. Its painting repeats every four courses. |
| Plaster upstairs | `daub()`; `define('frame')`, `gableDaub` | Trowel strokes, hair cracks, and two small places where laths show. Four metres long, 300 units a metre. |
| Plaster inside | `plaster()`; the inner half of `sheet` | The same strokes, a little darker, and two places where stones show. |
| Windows | `glaze()` in `plan.js`; `define('window')`, `windowUpper`, `attic`, `shutter`, `glazing()`; `glass()` | Three sizes, four kinds of glass, a third to a half of them dark. The upper ones have no hole in the wall. From inside all show the sky. |
| Interior | `furnish()` in `plan.js`; `furnishings()` in `props.js` | Hearth, bed, table, stool, rug, sometimes a shelf and a chest; in the wing a mat, a bench with boots and cloaks on pegs. Skirting, wall plates, posts and beams. No boards between the beams, no stairs. |
| Yard | `dress()` in `plan.js`; `yardGoods()` in `props.js` | Barrels, crates, sacks, boulders, woodpile, lantern, ivy. The building sheet also shows a bench, a sign, steps and banners. |

Known faults: pale strips at the inner corner between house and wing. A few hidden faces are still drawn, at the lowest shingle course, posts and beams; neighbours cover them differently in every house, so no general rule removes them.

## Limits

- **Texture sheet:** 4,070 of 4,096 units used. 4,096 is the most that some graphics cards take, so larger pieces need a sheet of their own. Painting takes about 8 seconds in this container.
- **Triangles,** most in 300 seeds: 7,024 with one storey (limit 10,500), 8,338 with two (limit 12,000), all at full size and shut. Since the beams have bevels, 400 tried combinations reach 9,460 and 11,734, both with timber walls. That is close to the limit: before adding anything, lower `cuts` in `elements.js`.
- **Where they go,** house 1: about 6,500 shut; the figures that follow are from before the bevels of the beams, 5,102 shut and 6,668 open. It was 7,058 before the flat courses and the shell. The roof takes most, its lowest course alone 1,056.
- **Where to save,** estimated before the shell and offered to the owner, not decided: fewer chips at the eaves (350), beams without a bend (230), slabs with fewer corners (200), barrel rims (120), chimney sections (110), footing (100).
- **The shade between parts** takes about 2 to 3 seconds per house here, on the processor, at every build, and about 1.5 more when the house is first opened. The game stands still meanwhile. Before the campaign it should move to a worker or be stored.
- **Speed of the carved joints is unmeasured** on a real graphics card. They cost up to 21 texture reads per pixel of stone close by, and none with reduced effects.
- **Looking inside** hides the walls that face the camera, so what hangs on a wall must belong to the part of that wall. Furniture must leave the way from door to hearth free; the test walks it.
- `wall`, `plaster` and `daub` continue sideways into the next panel; `test:gl` checks the edges.

## Already learned

- **Stone the owner rejected:** ragged or saw-like edges, edges so soft that stones look flat, pale blotches on corners, grey or greenish colours, joints that are black or too pale, bumpy relief, separate blocks with gaps.
- **Joints must meet** wherever two faces share an edge; the owner looks for this.
- Shade set on the corners of a wall panel turns the stone grey. Paint it instead (`even`).
- Keep modelled chips of shingles to the eaves: on every board they took houses to 14,000 triangles. Scoops cut into every beam took them to 18,000.
- **Wood the owner rejected:** one even orange brown without grain, a pale outline round every beam, black ticks, boards of equal width in dark plum. Then also fine fibres and small knots: they want it more hand-painted, in large flat strokes. Then hard jagged strokes and edges; pale wavy lips along the edges, which looked like stains; chips that were plain triangles; soft boards with blurred gaps, which looked like round plastic; scoops cut into the edges; hairs of the brush close by; long narrow strokes. When one more guess is rejected, show several versions side by side.
- Upper plaster: one flat colour looked empty, and strong dark patches looked dirty. Keep the bare places few and small, and clear of the windows.
- Whole ceiling beams hide the open room and hang in the air where the front walls are gone, so only their ends stay.
- Plaster, shingle courses and their normal map must stay together on the sheet, and the eight paintings of glass are 176 by 176 because that fills gaps under the shingles. Other sizes make the sheet too tall.
- A crack in the shell shows the ground behind the house. Look for them beside openings after every change to the walls.
- Give new choices in `plan.js` draws of their own (`pick` in `cottagePlan()`), or every existing house changes.
- Broad straw tufts look like shingles, and straw must not hang over the gables.
- The ridge sags; `lash()` moves the ropes to match.

## Looking at it

- Showroom: `vfx-showroom.html?biome=meadow&effect=cottage&house=718-thatch-50-45-60-2` (seed, roof, size, wear, ivy, storeys, then other choices by name, such as `-skin.timber-wing.none`).
- Close-ups: `node tools/shoot-cottage.mjs OUT_DIR stack,cap,gable 1-shingle-50-45-20-1` shows the chimney and the stone; `wall,face,end` the front; `room,room2 --inside` the interior; `hall --inside` the entrance; `panes` the windows; `door` and `barrel` the wood close by; `daub` and `plaster --inside` the two plasters; `front` and `side` the walls from low down. More views go into `VIEWS`, `--plain` leaves the mesh out, and `--joints` shows the baked shade in its place. Playwright must be found: `NODE_PATH=$(npm root -g)`.
- By night: set `r.view.state.time` to minutes after midnight, such as `23*60`. The tool has no flag for it; a copy with one `page.evaluate` before the pictures did it.
- Good houses: 1 (outside chimney, low wing), 8 (no wing), 2, 718 (thatch, two storeys).
- In this container `test:gl` needs `CHROME` set to a script that runs `/opt/pw-browsers/chromium --no-sandbox "$@"`.
- To count triangles, call `buildCottage(plan, {})` in Node with a `module.register` hook that resolves `three` to `vendor/three.module.min.js`.

## Later

Inside of the second storey; a middle level of detail and the switch by distance; boulders, which look too smooth; then the next building type (the smithy was suggested, not chosen).
