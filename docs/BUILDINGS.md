# Procedural buildings

Buildings are put together in the browser from a small kit of elements: wall panels, windows, doors, posts, roof courses, ridge caps, chimney sections, yard goods and furniture. There are no model files. The roof shingles come from an image; everything else is painted in code. The cottage is the first type. It appears only in the [showroom](../vfx-showroom.html): the campaign village still uses its simple houses. The [visual style guide](VISUAL-STYLE.md#scenery) describes the look to aim for. See the [handover](BUILDINGS-HANDOFF.md) for the current state and next steps.

**Show the building elements** in the showroom's building settings lays every element out on the ground. The *Empty* landscape shows them best.

| File in `js/render/buildings/` | Role |
|---|---|
| `plan.js` | Turns a seed and options into plain data: outline, openings, chimney, lean-to, furniture and yard goods. No rendering, so it runs in Node. |
| `atlas.js` | Says where each painted piece sits on the shared texture sheet. |
| `shingles.js` | Describes every roof board as a solid piece: its gaps, chips and splits. |
| `straw.js` | Describes the tufts of thatch in the same way, and the outline of each sheet of straw. |
| `textures.js` | Paints the sheet and the ivy, bakes the shade in the joints, and makes the three materials. |
| `kit.js` | `Shape` for modelling, and `Assembly`, which stamps elements into the meshes of one building. |
| `elements.js`, `props.js` | The elements: parts of the house, then yard goods and furniture. |
| `cottage.js` | Reads a plan and places the elements. |
| `catalog.js`, `smoke.js`, `showroom.js` | The layout of all elements, chimney smoke, and the showroom controls. |

## Rules to keep

- **Stay on the grid.** Walls run in whole metres, one panel each, and a doorway takes two. Panels are 1.8 m high and roofs have a pitch of one. Roof courses may be stretched a little to fit their slope.
- **Keep elements light.** Model the outline and paint the rest. `npm run test:gl` fails above 12,000 triangles. Shingled cottages stay below 9,500. The largest thatched ones have about 10,800.
- **One face shows one painted piece.** Every shingle, stone, beam and tuft of straw is painted whole, with its own light, shade and worn edge. Do not lay a repeating material over several objects.
- **Only some pieces join.** The wall, footing, planks, floor and barrel continue sideways into the next panel. Panels alternate between the two halves of the wall painting. `npm run test:gl` checks these edges.
- **Paint in three steps.** Give the piece broad planes of colour, then its light and dark edges, then a few marks. `gather()` turns the result into flat dabs. Shade shifts to violet and light to cream; gaps are dark brown, never black.
- **Bend the house, not the elements.** `warp` in `cottage.js` leans and settles the finished building by a few centimetres. Collision still uses the straight plan, so keep the lean small. Long flat faces need a point every metre or they will not follow the curve.
- **Choices are drawn in a fixed order.** `cottagePlan` draws its main random numbers before using any of them, so moving a slider does not turn the house into a different one. Add new choices at the end.
- **Buildings can be entered.** The doorway is 1.2 m wide, which always leaves a free cell on the half-metre grid. `plan.walls` uses the level generator's `[ax, az, bx, bz, height, thickness]` segments. The test walks from the door to the hearth for 400 seeds.
- **Free what you build.** `dispose()` on the building, smoke and materials returns all GPU memory. `npm run test:gl` checks this.

## Edges and joints

Three things give shingles, stones and timber their chipped look. None of them comes from an image.

1. **Baked relief.** The painter keeps a height for every point of a piece, and `occlude()` in `textures.js` works out how much of the sky each point sees. Joints darken to brown, not black. Roof boards are projected twice, from above and from the front, on a few flat faces. To give a new piece this shade, pass `rise` and `bevel` to `block()` and add the piece to `hollows`.
2. **Broken edges.** `Shape.hewn()` makes a stone block with uneven bevels. Boards at the eaves have real chips, because their outline shows against the wall. Boards higher up only have baked ones.
3. **Worn edges.** `hardEdges` in `kit.js` finds where two flat faces meet at an outward angle. The shader rubs a narrow, uneven band along those edges down to a paler tone. This costs no triangles and works on every new element, as long as neighbouring faces share their corners exactly.

Straw uses only the first of these. A strip of thatch is one flat sheet with a torn outline, and `straw.js` gives the painter and the modeller the same tufts. Two rows of tufts and a few loose ones are painted on each sheet. Neighbouring sheets overlap a little and lie at two heights (`weave` in `cottage.js`). At the eaves a painted fringe hangs straight down.

The sun cannot change baked shade, so bake only what is dark from every side.

## Pieces from an image

An image generator can paint a set of separate pieces. Ask for a flat front view, no cast shadows and a plain green (#00FF00), white or transparent background, with the pieces apart and in level rows. They do not need to tile.

1. `python3 tools/cut-pieces.py sheet.png img/textures/name.webp --count 12` trims the pieces, removes the background and sorts them from narrow to wide.
2. Add the file to `artwork` in `textures.js`. The cells replace `name0`, `name1` and so on in the atlas.
3. Compare a sunlit render with the reference and set `calm` and `gain`. The game's sun makes colours warmer and stronger, so an untreated picture looks too red.

Keep the painted version of the piece in `textures.js`: it is shown until the image has loaded, or if it is missing.

## Adding an element or a building

Call `define(name, variants, make)` in `elements.js` or `props.js`, and add a piece to `atlas.js` and `textures.js` if it needs new paint. `Assembly.place(part, element, origin, X, Y, Z, tint)` stamps it; the length of each axis scales it. The name of the part decides what `view()` can hide.

A building is drawn as up to four meshes, all with shared materials: solid surfaces, leaves, glowing panes and the door that swings.

## Before using them in the campaign

- The village layout has to supply footprints that match the plans, and `buildWalls` has to use `plan.walls`. Furniture needs blocked cells. This changes pathfinding and line of sight, so run the simulation tests and the balance report afterwards.
- The renderer hides roofs for one simple house shape. Generated houses open through `view()`.
