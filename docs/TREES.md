# Procedural trees

Trees are grown and painted in the browser from a seed. There are no model or image files. The generator makes four species (alder, birch, elm and pine) after the owner's concept sheets in [trees/](trees/). Their colours come from the [palette of the biome](#biomes-and-fire), so that they match its grass. They stand in the [showroom](../vfx-showroom.html) and in the campaign. The [visual style guide](VISUAL-STYLE.md#scenery) describes the look to aim for.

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

## In the campaign

[`js/data/scenery.js`](../js/data/scenery.js) says which trees grow in each level: how dense each wood is, how large its trees are and which kinds it mixes, and single trees on chosen spots. **Edit that file to change a wood.** `tests/scenery.test.js` finds names that do not exist and trees that cannot stand where they are put.

- **The biomes of the playground have trees of their own**, listed by biome in [`vfx/groves.js`](../js/render/vfx/groves.js) with their species, shapes, number of seeds and sizes. They follow the seed of the land and keep off the stage, water, paths, streets, rock and the sight of the cameras. *Empty* has none, and neither has a land that shows the tree generator. `tests/groves.test.js` checks them.
- **The simulation owns the trees.** They block the way and the sight, burn, are felled and grow back as before. `models/woods.js` only draws what their records say. A tree is always the same one, because its look comes from its cell.
- **Every tree is grown alive, on fire and burnt down at once**, so a change shows another of the three and nothing has to grow in the middle of a fight.
- **They are small on purpose.** In a dense wood trees stand a metre apart. At a scale of 0.5 and more they hid the fighters; between a third and a half they show as much as the plain cones did.
- **The mouse finds plain shapes** that are as large as the trees and are not drawn: `trunk`, `round` and `pine` among the pools of the renderer.

## How it works

| File in `js/render/trees/` | Role |
|---|---|
| `species.js` | What makes each species: leaf, colours by season, shapes. **Start here to change a look.** |
| `plan.js` | Turns a seed and options into plain data: trunks, roots, limbs, pads of leaves, tiers of boughs, fruit, and the herbs, grass and stones at the foot. |
| `wither.js` | What cold, drought and fire leave of a plan: fewer leaves, bare branches, broken limbs. |
| `lines.js` | How to walk along a trunk or limb. |
| `grow.js` | Turns a plan into a mesh, at three levels of detail and as a shape for the shadow. |
| `bough.js` | How twigs lie on a bough of a pine, for the mesh near by and for the painted cards further away. |
| `atlas.js`, `painter.js` | Where each piece lies on the texture sheet of a species, and how it is painted. |
| `textures.js` | The materials: leaf colours, how leaves sway, edges of leaves. The wind itself is in [`vfx/wind.js`](../js/render/vfx/wind.js), which the grass shares. |
| `tree.js` | `plantTrees()` draws one tree or a whole wood and picks the level of detail for each. Pages call `createTree()` or `createTrees()` in [`models/world-models.js`](../js/render/models/world-models.js), which put them on the ground. Trees that are asked for one after another become one wood. |
| `../models/woods.js` | The trees of the campaign, see above. |
| `work.js`, `work-thread.js` | The tasks that run in workers. |
| `showroom.js` | The panel and the scenes. |

- **The crown comes first.** A shape lists the layers of its crown. Every layer gets its pads of leaves, and every pad a limb that reaches it. Shapes with a `fork` part into two or three heavy boughs, which carry the limbs.
- **A pad is a low, flat dome.** Its light comes from the dome and not from the single leaves, so a pad still reads as one mass.
- **Near by every leaf is a blade of its own**, folded along its rib, on short twigs that grow out of the pad. Every blade has its own tilt and catches the light its own way. The owner did not like cards with pictures of leaves: up close one saw flat planes. Below the blades lies a dark layer of painted sprays, so that the crown looks deep.
- **Further away the same leaves are painted on cards**, about 26 to a spray and as large as the single ones, so that the change is hard to see. Compare the levels at one distance after changing either: hue and lightness of the crown should stay within 3° and 0.02.
- **A bough of a pine is a limb with twigs on both sides**, and every twig a strip of painted needles, folded like a roof. Uneven angles and lengths keep it from looking like a comb. A strip shows a twig with side shoots, and needles of about 3.5 cm on them. Needles twice as long, in even rows on the twig itself, looked like narrow leaves to the owner. Living needles do not turn yellow.
- **A bough keeps its place at every distance.** `grow.js` lays out all boughs of a tier, with random numbers of their own, before it looks at the level of detail. Further away a whole bough is one card, painted with the same twigs that the mesh near by has: `bough.js` holds eight such layouts, from short boughs to long ones. The owner noticed branches jumping while zooming when each level drew its own. The twigs on a card are painted thinner than they are, because small gaps close at a distance, and without gaps a bough looks like a maple leaf.
- **The level goes by the size on the screen**, the height of the tree as a part of the height of the picture, as in Unity (`detail.js`). It does not change while the camera only turns, and never drops while it comes closer. One level dissolves into the next within a third of a second. The owner noticed trees changing with every turn of the camera.
- **The last leaves of a withered tree are the same at every level.** When each level scattered its own, it looked like another tree.
- **Bare branches stay at every distance** too, down to the second fork, and so do the limbs of a pine that show between its tiers, the roots and the stones.
- **Leaves are about twice as large as in nature**, 13 to 16 cm, so that they can be told apart from the camera of the game. `size` in `species.js` is their length.
- **Needles on bare twigs are single blades too**, and the last leaves of a withered pad hang on a thin twig that starts at the limb. Nothing may hang in the air.
- **Bark is round.** Trunks and limbs share their corners and are lit as if they were round, so they need few triangles and show no edges up close. Wood is not drawn from inside: its far side shone through the seams as fine dots. The paint of the bark is also its relief: the shader treats dark spots as deep. So large patches of bark have soft edges, or they look like planes on the round trunk. Only small dark marks are sharp: torn strips across birch and alder, and cracks along elm and pine.
- **A limb goes on with the bark and the light of the trunk.** It takes its bark from the place where it comes out, in the same size, and its normals turn from those of the trunk to its own within a few of its radii. The owner noticed that limbs differed strongly in colour where they left the trunk.
- **Leaves are painted without colour.** The sheet holds how light a spot is, and the shader looks up the colour for the season: yellow in the sun, cool in the shade. A new season paints nothing.
- **Colours are given as they should look on screen.** `paintFor` in `vfx/paint.js` works out the paint that gives this colour after sun and tone mapping. It assumes the daylight of the showroom.
- **The foot stands in the ground.** Four or five uneven roots run out from the trunk, and grass and stones hide the line where it ends. In the showroom, what lies at the foot of a tree follows the ground, but not in a grove, where trees share their meshes.
- **Shade between pads** is worked out from their places while the tree grows. There is no baking.

To use trees elsewhere, make `treeMaterials()` once, call `plantTrees(places, shared)`, wait for `ready`, and call `look(camera)` before every frame. They sway in the wind of `vfx/wind.js`, which the renderer drives in every frame. Trees with the same plan object share their meshes, so a wood needs only a few plans. Give `treePlan` the id of the `biome`, or the trees keep the colours of the sheets.

## Rules

- **One sheet, one material, one draw call** for each species, plan and level of detail. Everything new on a tree goes on the sheet, and nothing painted may reach into the next piece, or slivers of it float beside the tree.
- **No `three` in `species.js`, `plan.js`, `wither.js`, `lines.js`, `bough.js`, `grow.js`, `atlas.js` and `painter.js`, nor in `vfx/palettes.js`.** They run in workers, where the page's import map does not work.
- **Trees must look the same without workers.** Add `&work=page` to the address to let the page do the work.
- **Leaves may cost much near by and little elsewhere.** Only trees within 24 m are drawn with single leaves.
- **Same seed, same tree**, in every biome and however far it has burnt. Draw random numbers in a fixed order, and add new draws at the end. `wither.js` has its own numbers for every limb.
- **Free what you grow.** `dispose()` on trees and on materials returns all GPU memory.

## Speed

Measured on 25 December 2026 with `node tools/shoot-tree.mjs --measure` on the PC of the owner (RTX 5070), at 1920 by 1080.

| | Time |
|---|---|
| Another tree stands there after | 34 ms, at most 54 ms |
| Longest time without a frame meanwhile | 4 ms |
| First tree of a visit stands there after | 0.65 s, with a pause of 0.17 s |
| A frame: meadow, with one tree, with a grove of 70 | 1.8, 2.0 and 4.0 ms |
| A frame of the campaign in a dense wood at 1000 by 640, before and after these trees (26 December 2026) | 2.1 and 2.9 ms in the Greenwood, 2.3 and 3.2 ms in the Barrow |
| The trees of a level stand there after its first frame | 0.6 to 0.75 s |

About half of the pause at the first tree is the showroom laying its ground again without the worn path. Painting takes 220 to 360 ms for each species, in a worker, so the sheets are not stored between visits as those of the houses are.

| Triangles | Near | Middle | Far | Shadow |
|---|---|---|---|---|
| Typical tree | 10,300 | 2,000 | 690 | 700 |
| Largest leafy tree of 1,000 seeds, all sliders at 100% | 26,080 | 3,687 | 1,207 | 1,315 |
| Largest pine of these | 17,654 | 1,911 | 753 | 599 |
| Largest withered pine, in the dunes | 11,042 | 5,630 | 3,392 | 2,531 |

No limits are set for trees yet. A house of one storey may have 900 triangles for its far model and 700 for its shadow; a typical tree stays close to that, and the largest ones do not.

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

- The owner has not approved the look yet. `tests/trees.test.js` checks palettes, biomes, fire and that boughs keep their places, but not the look.
- The triangles above were counted on trees with full crowns. Bare leafy trees have fewer near by, but up to 2,100 in their shadow. Withered pines cost more than green ones further away, because every bare branch is a mesh.
- `NEAR` and `MIDDLE` in `detail.js`, where the level of detail changes, are set by eye.
