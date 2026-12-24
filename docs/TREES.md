# Procedural trees

Trees are grown and painted in the browser from a seed. There are no model or image files. The generator makes four species (alder, birch, elm and pine) after the owner's concept sheets in [trees/](trees/). They appear only in the [showroom](../vfx-showroom.html): the campaign still uses its simple trees. The [visual style guide](VISUAL-STYLE.md#scenery) describes the look to aim for.

![Trees made by the generator](trees/generated.jpg)

## In the showroom

Choose **Trees → Tree**. **Another tree** picks a new seed. A menu left on *Auto* follows the seed and shows what the seed has picked.

| Control | Values |
|---|---|
| Species | alder, birch, elm, pine |
| Shape | tall, broad, open and young for every species; leaning for all but the elm, many stems for all but the pine, and aged for all but the alder |
| Season | four for each species, named as on its sheet |
| Size, foliage, age | Foliage changes the size and number of the leaf pads, age the thickness of trunk and roots |
| Show | one tree, all shapes, all seasons, or a grove of up to 70 trees |

The address keeps the tree, so a link shows the same one: `?effect=tree&tree=718-elm-aged-autumn`. Seed first, then any species, shape, season, slider values in percent and scene (`shapes`, `seasons`, `grove`).

## How it works

| File in `js/render/trees/` | Role |
|---|---|
| `species.js` | What makes each species: leaf, colours by season, shapes. **Start here to change a look.** |
| `plan.js` | Turns a seed and options into plain data: trunks, limbs, pads of leaves, tiers of boughs, fruit and plants at the foot. |
| `grow.js` | Turns a plan into a mesh, at three levels of detail and as a shape for the shadow. |
| `atlas.js`, `painter.js` | Where each piece lies on the texture sheet of a species, and how it is painted. |
| `textures.js` | The materials: leaf colours, wind, edges of leaves. |
| `tree.js` | `plantTrees()` puts one tree or a whole wood on the ground and picks the level of detail for each. |
| `work.js`, `work-thread.js` | The tasks that run in workers. |
| `showroom.js` | The panel and the scenes. |

- **The crown comes first.** A shape lists the layers of its crown. Every layer gets its pads of leaves, and every pad a limb that reaches it.
- **A pad is a low dome** with painted sprays laid over it like shingles, around a dark core. Its light comes from the dome and not from the single cards, so it reads as one mass.
- **Leaves are painted without colour.** The sheet holds how light a spot is, and the shader looks up the colour for the season: yellow in the sun, cool in the shade. A new season paints nothing.
- **Colours are given as they should look on screen.** `paintFor` in `textures.js` works out the paint that gives this colour after sun and tone mapping. It assumes the daylight of the showroom.
- **Shade between pads** is worked out from their places while the tree grows. There is no baking.

To use trees elsewhere, make `treeMaterials()` once, call `plantTrees(places, shared)`, wait for `ready`, and call `look(camera)` before every frame. Trees with the same plan object share their meshes, so a wood needs only a few plans.

## Rules

- **One sheet, one material, one draw call** for each species, plan and level of detail. Everything new on a tree goes on the sheet.
- **No `three` in `species.js`, `plan.js`, `grow.js`, `atlas.js` and `painter.js`.** They run in workers, where the page's import map does not work.
- **Trees must look the same without workers.** Add `&work=page` to the address to let the page do the work.
- **Same seed, same tree.** Draw random numbers in a fixed order, and add new draws at the end.
- **Free what you grow.** `dispose()` on trees and on materials returns all GPU memory.

## Speed

Measured on 24 December 2026 with `node tools/shoot-tree.mjs --measure` on the PC of the owner (RTX 5070), at 1920 by 1080.

| | Time |
|---|---|
| Another tree stands there after | 17 ms, at most 26 ms |
| Longest time without a frame meanwhile | 2 ms |
| First tree of a visit stands there after | 0.45 s, with a pause of 0.23 s |
| A frame: meadow, with one tree, with a grove of 70 | 1.5, 1.9 and 2.8 ms |

Most of the pause at the first tree, 0.2 s, is the showroom laying its ground again without the worn path. Painting takes 60 to 100 ms for each species, in a worker, so the sheets are not stored between visits as those of the houses are.

| Triangles | Near | Middle | Far | Shadow |
|---|---|---|---|---|
| Typical tree | 4,200 | 2,150 | 570 | 640 |
| Largest leafy tree of 1,000 tried | 7,264 | 4,024 | 1,054 | 1,236 |
| Largest pine of these | 4,506 | 800 | 236 | 358 |

No limits are set for trees yet. A house of one storey may have 900 triangles for its far model and 700 for its shadow; a typical tree stays below that, and the largest leafy ones do not.

A weaker graphics card and drawing without one are not measured.

## Taking pictures

`tools/shoot-tree.mjs` opens the showroom in a hidden Chrome or Edge. It needs no packages.

```
node tools/shoot-tree.mjs OUT_DIR whole,near 718-elm-aged-spring     textured view beside its mesh
node tools/shoot-tree.mjs OUT_DIR row 718-pine-shapes --plain        without the mesh
node tools/shoot-tree.mjs OUT_DIR --sheet alder                      the painted sheet
```

`--far` shows the far model, and `--time 1380` the tree at 23:00. A wrong name of a view prints the list of views.

## Open

- The owner has not approved the look yet, so there are no tests for trees.
- The campaign does not use these trees yet.
- `NEAR` and `MIDDLE` in `tree.js`, where the level of detail changes, are set by eye.
