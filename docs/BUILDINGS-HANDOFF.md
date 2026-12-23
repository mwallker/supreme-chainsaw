# Buildings handover

State on 23 December 2026, branch `claude/cool-johnson-36czux`, no pull request. [Buildings](BUILDINGS.md) explains the generator and its rules; this page holds only what the next session needs besides it.

## Do this next: shingles as flat courses

The owner asked for it, and nothing of it is done yet. In their words: make the courses "one primitive" and project the shingles on it with a normal map, "like the walls", "instead of having every shingle as separate geometry".

- **Now:** `boards()` in `elements.js` gives every board its own faces. House 1 has 99 strips of a metre, 83 plain and 16 at the eaves, and they take about 2,400 of its 7,058 triangles. A course with one top and one front face would take about 4 a metre, some 400 in all (estimate).
- **What is there already:** `strip()` in `shingles.js` describes the boards as solids, with `height`, `chip` and `crack`. `textures.js` paints each strip from above (`course0`, `eave0`) and from the front (`course0End`, `eave0End`), with the shade in the gaps. What is missing is their relief: set `p.relief` for these pieces, as the stone does, and `normalTexture()` picks them up.
- **Start in the middle of the slope** and leave the lowest course as it is, so that the owner can compare. This was proposed to them, and they did not object. A projection does not change the outline: a flat course ends in a straight line at the eaves and the gables.
- **Watch for:** the normal map covers one rectangle around all pieces with relief, so it grows with the shingles. The carved depth in `carvedMap` knows only the two rectangles of `wall` and `stack`; begin with the normal map alone. The gaps are painted dark already, so do not darken them twice. Keep a point every metre, or the roof will not follow the sag of the ridge.
- **Goes away with it:** the board sides added in `7f93a33`. The owner had seen through the ends of boards that stand out, so look at that from the side again.

## Where we are

- **Stone: waiting for the owner's verdict.** Wall and chimney now share one stone, with depth in the joints: see [Fieldstone](BUILDINGS.md#fieldstone). The owner said it "looks good on the whole" and named two faults: wall stones larger than the chimney's, and joints of the chimney's cap that did not meet. Both are fixed. They have not given a final verdict.
- **Shade between parts: waiting for the owner's verdict.** They asked for ambient occlusion at every joint between models, as a Cycles bake would give: see [Edges and joints](BUILDINGS.md#edges-and-joints). `TOUCH` and `REACH` in `joints.js` and the curve in `jointShade` in `textures.js` set how strong it is.
- **Thatch:** approved. **Second storey:** exists only from outside.

After the shingles, in the owner's order: both plasters, windows, interior, other decoration. They have not said what they want from the last three, and no reference shows an interior.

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
| Plaster upstairs | `daub()`; `define('frame')`, `gableDaub` | Limewash with faint worn patches. Blurred upright: 200 units for 1.7 m. |
| Plaster inside | `plaster()`; the back of `sheet` | Flat, with soft grey clouds. No beams or skirting. |
| Windows | `define('window')`, `windowUpper`, `attic`, `shutter`; `pane()` | One size and one painting, always lit. The upper ones have no hole in the wall. |
| Interior | `furnish()` in `plan.js`; `furnishings()` in `props.js` | Hearth, bed, table, stool, rug, sometimes a shelf and a chest. One room; the wing is empty. No ceiling or stairs. |
| Yard | `dress()` in `plan.js`; `yardGoods()` in `props.js` | Barrels, crates, sacks, boulders, woodpile, lantern, ivy. The building sheet also shows a bench, a sign, steps and banners. |

Known faults: pale strips at the inner corner between house and wing; bright slits inside along the foot of the walls; hairline cracks beside window panels and in the footing.

## Limits

- **Texture sheet:** 3,443 of 3,584 units used. Larger pieces need a higher `TALL` in `atlas.js` or a sheet of their own. Painting takes about 7 seconds in this container.
- **Triangles,** most in 300 seeds: 9,211 with one storey (limit 10,500), 10,946 with two (limit 12,000).
- **Where they go,** house 1, 6,672 before the boards got sides and 7,058 since: roof 2,416, now 2,802 (its lowest course alone 1,056), yard and slabs 1,030, timber 904, walls and footing 844, windows and door 522, floor and furniture 500, chimney 320, ivy 136. About 345 are never seen from anywhere.
- **Where to save,** estimated and offered to the owner, not decided: furniture hidden in a closed house (460), fewer chips at the eaves (350), beams without a bend (230), slabs with fewer corners (200), barrel rims (120), chimney sections (110), footing (100).
- **The shade between parts** takes 3 to 4 seconds per house here, on the processor, at every build. Before the campaign it should move to a worker or be stored.
- **Speed of the carved joints is unmeasured** on a real graphics card. They cost up to 21 texture reads per pixel of stone close by, and none with reduced effects.
- **Furniture is always drawn,** 460 to 720 triangles even in a closed house.
- **Looking inside** hides the walls that face the camera, so what hangs on a wall must belong to the part of that wall. Furniture must leave the way from door to hearth free; the test walks it.
- `wall`, `plaster` and `daub` continue sideways into the next panel; `test:gl` checks the edges.

## Already learned

- **Stone the owner rejected:** ragged or saw-like edges, edges so soft that stones look flat, pale blotches on corners, grey or greenish colours, joints that are black or too pale, bumpy relief, separate blocks with gaps.
- **Joints must meet** wherever two faces share an edge; the owner looks for this.
- Shade set on the corners of a wall panel turns the stone grey. Paint it instead (`even`).
- Keep modelled chips to the eaves: on every board they took houses to 14,000 triangles.
- Upper plaster: one flat colour looked empty, and strong dark patches looked dirty.
- Broad straw tufts look like shingles, and straw must not hang over the gables.
- The ridge sags; `lash()` moves the ropes to match.

## Looking at it

- Showroom: `vfx-showroom.html?biome=meadow&effect=cottage&house=718-thatch-50-45-60-2` (seed, roof, size, wear, ivy, storeys).
- Close-ups: `node tools/shoot-cottage.mjs OUT_DIR stack,cap,gable 1-shingle-50-45-20-1` shows the chimney and the stone; `wall,face,end` the front; `room,room2 --inside` the interior. More views go into `VIEWS`, `--plain` leaves the mesh out, and `--joints` shows the baked shade in its place. Playwright must be found: `NODE_PATH=$(npm root -g)`.
- Good houses: 1 (outside chimney, low wing), 8 (no wing), 2, 718 (thatch, two storeys).
- In this container `test:gl` needs `CHROME` set to a script that runs `/opt/pw-browsers/chromium --no-sandbox "$@"`.
- To count triangles, call `buildCottage(plan, {})` in Node with a `module.register` hook that resolves `three` to `vendor/three.module.min.js`.

## Later

Inside of the second storey; a middle level of detail and the switch by distance; boulders, which look too smooth; then the next building type (the smithy was suggested, not chosen).
