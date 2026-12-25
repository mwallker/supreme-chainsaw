# Procedural trees

Trees are grown and painted in the browser from a seed. There are no model or image files. The generator makes four species (alder, birch, elm and pine) after the owner's concept sheets in [trees/](trees/). Their colours come from the [palette of the biome](#biomes-and-fire), so that they match its grass. The trees appear only in the [showroom](../vfx-showroom.html): the campaign still uses its simple trees. The [visual style guide](VISUAL-STYLE.md#scenery) describes the look to aim for.

The [handover](TREES-HANDOFF.md) says what is still open.

![Trees made by the generator](trees/generated.jpg)

## In the showroom

Choose **Trees → Tree**. **Another tree** picks a new seed. A menu left on *Auto* follows the seed and shows what the seed has picked.

| Control | Values |
|---|---|
| Species | alder, birch, elm, pine |
| Shape | tall, broad, open and young for every species; leaning for all but the elm, many stems for all but the pine, and aged for all but the alder |
| Season | four for each species, named as on its sheet. *Auto* is the season of the biome |
| Size, foliage, age | Foliage changes the size and number of the leaf pads, age the thickness of trunk and roots |
| Burnt | how far the tree has burnt down: 0% is alive, 100% a charred skeleton |
| Show | one tree, all shapes, all seasons, a tree burning down in five steps, or a grove of up to 70 trees |

The address keeps the tree, so a link shows the same one: `?effect=tree&tree=718-elm-aged-autumn`. Seed first, then any species, shape, season, slider values in percent (size, foliage, age, burnt) and scene (`shapes`, `seasons`, `fire`, `grove`).

## Biomes and fire

Every biome has one palette in [`vfx/palettes.js`](../js/render/vfx/palettes.js), from which its ground, its grass and its trees all take their colours. **Change a biome there**, and everything that grows in it changes together. Choosing another biome in the showroom grows the trees on the stage again.

| Biome | Trees |
|---|---|
| Greenwood, Old Town | Full crowns, in the greens of the grass |
| Marsh | Darker, a little thinner |
| Barrow | Leafy trees are bare, with snow on their branches. Only pines stay green, under snow |
| Ashlands | Scorched from the foot up, with a few small, dry, yellowed leaves |
| Dunes | Bleached and dry, with some withered leaves |

- **Species and seasons still differ.** `leaves` and `needles` of a palette are the crown in the biome's own season. `crownColours` moves them as far as the species and season differ on the sheets, times `vary`. In the dunes that is next to nothing.
- **The same colour in a palette looks the same on grass and on leaves**, because both get their paint from `vfx/paint.js`. The texture of the grass only says how light a spot is.
- **`crown`** says how much of their leaves leafy trees and pines keep. Below 50% whole pads give way to a few loose sprays, pines keep dry needles on a few branches only, and bare branches show.
- **Any tree can burn down**, in any biome: `treePlan({..., burnt})` from 0 to 1. Leaves are scorched and fall, char climbs from the foot, twigs burn away and limbs break. It stays the same tree, and with more fire no leaf comes back.

## How it works

| File in `js/render/trees/` | Role |
|---|---|
| `species.js` | What makes each species: leaf, colours by season, shapes. **Start here to change a look.** |
| `plan.js` | Turns a seed and options into plain data: trunks, roots, limbs, pads of leaves, tiers of boughs, fruit, and the herbs, grass and stones at the foot. |
| `wither.js` | What cold, drought and fire leave of a plan: fewer leaves, bare branches, broken limbs. |
| `lines.js` | How to walk along a trunk or limb. |
| `grow.js` | Turns a plan into a mesh, at three levels of detail and as a shape for the shadow. |
| `atlas.js`, `painter.js` | Where each piece lies on the texture sheet of a species, and how it is painted. |
| `textures.js` | The materials: leaf colours, how leaves sway, edges of leaves. The wind itself is in [`vfx/wind.js`](../js/render/vfx/wind.js), which the grass shares. |
| `tree.js` | `plantTrees()` puts one tree or a whole wood on the ground and picks the level of detail for each. |
| `work.js`, `work-thread.js` | The tasks that run in workers. |
| `showroom.js` | The panel and the scenes. |

- **The crown comes first.** A shape lists the layers of its crown. Every layer gets its pads of leaves, and every pad a limb that reaches it. Shapes with a `fork` part into two or three heavy boughs, which carry the limbs.
- **A pad is a low, flat dome.** Painted sprays grow from inside it and point outwards, each at an angle of its own, so that single leaves make the edge of the crown. If they lie flat on the dome like shingles, the crown turns into lumps. The light comes from the dome and not from the single cards, so a pad still reads as one mass.
- **Leaves are flat and few.** A spray has nine or ten large leaves in three clear tones, with a dark gap under each. Strong marks inside a leaf break it into splinters.
- **Needles on bare twigs are single blades.** Painted boughs on cards need a full crown around them. On a bare branch one sees where the cards cross, and they look like torn leaves.
- **Bark is round.** Trunks and limbs share their corners and are lit as if they were round, so they need few triangles and show no edges up close. Wood is not drawn from inside: its far side shone through the seams as fine dots. The paint of the bark is also its relief: the shader treats dark spots as deep. So large patches of bark have soft edges, or they look like planes on the round trunk. Only small dark marks are sharp: torn strips across birch and alder, and cracks along elm and pine.
- **A limb goes on with the bark and the light of the trunk.** It takes its bark from the place where it comes out, in the same size, and its normals turn from those of the trunk to its own within a few of its radii. The owner noticed that limbs differed strongly in colour where they left the trunk.
- **Leaves are painted without colour.** The sheet holds how light a spot is, and the shader looks up the colour for the season: yellow in the sun, cool in the shade. A new season paints nothing.
- **Colours are given as they should look on screen.** `paintFor` in `vfx/paint.js` works out the paint that gives this colour after sun and tone mapping. It assumes the daylight of the showroom.
- **The foot stands in the ground.** Four or five uneven roots run out from the trunk, and grass and stones hide the line where it ends. In the showroom, what lies at the foot of a tree follows the ground, but not in a grove, where trees share their meshes.
- **Shade between pads** is worked out from their places while the tree grows. There is no baking.

To use trees elsewhere, make `treeMaterials()` once, call `plantTrees(places, shared)`, wait for `ready`, and call `look(camera)` before every frame. They sway in the wind of `vfx/wind.js`, which the renderer drives in every frame. Trees with the same plan object share their meshes, so a wood needs only a few plans. Give `treePlan` the id of the `biome`, or the trees keep the colours of the sheets.

## Rules

- **One sheet, one material, one draw call** for each species, plan and level of detail. Everything new on a tree goes on the sheet, and nothing painted may reach into the next piece, or slivers of it float beside the tree.
- **No `three` in `species.js`, `plan.js`, `wither.js`, `lines.js`, `grow.js`, `atlas.js` and `painter.js`, nor in `vfx/palettes.js`.** They run in workers, where the page's import map does not work.
- **Trees must look the same without workers.** Add `&work=page` to the address to let the page do the work.
- **Same seed, same tree**, in every biome and however far it has burnt. Draw random numbers in a fixed order, and add new draws at the end. `wither.js` has its own numbers for every limb.
- **Free what you grow.** `dispose()` on trees and on materials returns all GPU memory.

## Speed

Measured on 24 December 2026 with `node tools/shoot-tree.mjs --measure` on the PC of the owner (RTX 5070), at 1920 by 1080.

| | Time |
|---|---|
| Another tree stands there after | 22 ms, at most 36 ms |
| Longest time without a frame meanwhile | 2 ms |
| First tree of a visit stands there after | 0.52 s, with a pause of 0.25 s |
| A frame: meadow, with one tree, with a grove of 70 | 1.5, 1.9 and 2.9 ms |

Most of the pause at the first tree, 0.2 s, is the showroom laying its ground again without the worn path. Painting takes 80 to 150 ms for each species, in a worker, so the sheets are not stored between visits as those of the houses are.

| Triangles | Near | Middle | Far | Shadow |
|---|---|---|---|---|
| Typical tree | 4,700 | 1,950 | 570 | 690 |
| Largest leafy tree of 1,000 seeds, all sliders at 100% | 8,151 | 3,687 | 1,054 | 1,315 |
| Largest pine of these | 5,299 | 1,013 | 256 | 433 |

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

- The owner has not approved the look yet. `tests/trees.test.js` checks palettes, biomes and fire, but not the look.
- The campaign does not use these trees yet, and its simple trees do not read the palettes. A `burnt_tree` there would be a plan with `burnt: 1`.
- The triangles above were counted on trees with full crowns. Bare leafy trees have fewer near by, but up to 2,100 in their shadow. A withered pine costs more than a green one: about 5,500 near, 2,800 at middle distance and 1,500 in its shadow.
- `NEAR` and `MIDDLE` in `tree.js`, where the level of detail changes, are set by eye.
