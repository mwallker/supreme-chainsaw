# Procedural buildings

Buildings are generated in the browser from a seed. There are no model or image files. The cottage is the first type. It appears only in the [showroom](../vfx-showroom.html): the campaign village still uses its simple houses. The [visual style guide](VISUAL-STYLE.md#scenery) describes the look to aim for.

| File in `js/render/buildings/` | Role |
|---|---|
| `plan.js` | Turns a seed and options into plain data: outline, openings, chimney, lean-to, furniture and yard goods. No rendering, so it runs in Node. |
| `kit.js` | Modelling primitives: hewn beams, stones, riven boards, turned shapes, locks of straw and leaf cards. Each writes into one mesh per material. |
| `cottage.js` | Builds walls, roofs, chimney, floor and ivy from a plan. |
| `props.js` | Furniture, barrels, crates, boulders, shrubs and the lantern. |
| `textures.js` | Paints the stone wall, bare stone, wood, thatch and ivy, and derives the surface normals. |
| `smoke.js`, `showroom.js` | Chimney smoke, and the showroom controls. |

## Rules to keep

- **Choices are drawn in a fixed order.** `cottagePlan` draws its main random numbers before using any of them, so moving a slider does not turn the house into a different one. Add new choices at the end.
- **Buildings can be entered.** The doorway is 1.2 m wide, which always leaves a free cell on the half-metre grid. `plan.walls` uses the level generator's `[ax, az, bx, bz, height, thickness]` segments. The test walks from the door to the hearth for 400 seeds.
- **Textures must tile.** Draw every mark through `wrap()`. It repeats marks at the opposite edge with the same random numbers, so both halves match. `npm run test:gl` compares each edge with the inside of the sheet.
- **Paint from large to small.** Each sheet starts with broad soft stains, then the planes of the material, then a few crisp marks. Stone joints vary in width and some are lost, so a wall reads as one mass. Per-piece tints stay in a narrow range, and `roofShade` and `wallShade` carry the larger changes of colour across many pieces.
- **No straight edges.** `beam` wears each corner by a different amount along its length and breaks up its pale rim (`ragged`, `rough`). `plank` gives shingles a broken, sometimes split front edge. Long trim is made of short lapped pieces. `warp` in `cottage.js` leans the whole frame by a few centimetres. Collision still uses the straight plan, so keep the lean small.
- **Show the brush.** `drag()` lays one dry-brush stroke and `drags()` many. Use them for the last layers and do not blur them afterwards.
- **Free what you build.** `dispose()` on the building, smoke and materials returns all GPU memory. The same command checks this.

## Before using them in the campaign

- A cottage has about 90,000 triangles in about 55 meshes, because each wall can be hidden separately. A village needs a lighter version for distant houses, and closed houses should be merged into fewer meshes.
- The village layout has to supply footprints that match the plans, and `buildWalls` has to use `plan.walls`. Furniture needs blocked cells. This changes pathfinding and line of sight, so run the simulation tests and the balance report afterwards.
- The renderer hides roofs for one simple house shape. Generated houses open through `view()`.
