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
| Size, foliage, age | Size changes the height by a quarter either way. Foliage changes the size and number of the leaf pads, age the thickness of trunk and roots |
| Burnt | how far the tree has burnt down: 0% is alive, 100% a charred skeleton |
| Show | one tree, eight seeds of the same kind side by side, all shapes, all seasons, a tree burning down in five steps, or a grove of up to 70 trees |

The address keeps the tree, so a link shows the same one: `?effect=tree&tree=718-elm-aged-autumn`. Seed first, then any species, shape, season, slider values in percent (size, foliage, age, burnt) and scene (`heights`, `shapes`, `seasons`, `fire`, `grove`).

## Height

Trees are as high as in reality, measured by the scale that people, houses and goods share: one unit of the world is 1.5 m, see [`js/data/scale.js`](../js/data/scale.js). The panel tells the height of a tree in real metres.

| Species | Usual height when grown | In the generator, tall shape at a size of 50% |
|---|---|---|
| Alder | 20 to 28 m, 10 to 20 m on poor ground | 12 to 23 m |
| Birch | 15 to 25 m | 12 to 24 m |
| Wych elm | 20 to 30 m, crown 12 to 20 m wide | 16 to 27 m |
| Scots pine | 30 to 35 m in a forest, 12 to 15 m in the open | 16 to 30 m |

- **The seed picks the height**, anywhere in `grown` of the species in `js/blueprints/tree-species.js`. Each shape has a `part` of it: a young tree is a third as high, an aged one is lower and wider.
- **A tall tree is not a small one enlarged.** `treePlan` gives it more layers of pads or tiers of boughs, a crown that is wider by the power of 0.4 and a trunk that is thicker by the power of 0.25. Leaves and bark keep their size.
- **The level of detail goes by the size of the leaves**, `detail` in the plan, and not by the height. A young tree has leaves as large as an old one, so it keeps them just as long when the camera moves away.
- **A tree between the camera and what it looks at is seen through.** `GLASS` in `textures.js` is how much of it is left; the foot of the trunk stays solid, and the shadow too. `veilOf()` in `veil.js` chooses the trees. They are drawn once for their depth and once for their colour, so only the nearest leaf counts and many crowns behind each other are as clear as one. Both come after all other transparent things, which would be missing behind them otherwise. Each kind of tree that has some in the way costs two more draw calls. The groves of the playground and the woods of the campaign ask for that with `clear`; the generator does not.
- **`stunted` trees** keep the 5 to 11 m that their shapes were drawn for. The caverns, whose halls are low, and the stress test use them.

## Biomes and fire

Every biome has one palette in [`data/palettes.js`](../js/data/palettes.js), from which its ground, its grass and its trees all take their colours. **Change a biome there**, and everything that grows in it changes together. Choosing another biome in the showroom grows the trees on the stage again.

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

[`js/data/levels.js`](../js/data/levels.js) says which trees grow in each level: how dense each wood is, how large its trees are and which kinds it mixes, and single trees on chosen spots. **Edit that file to change a wood.** `tests/scenery.test.js` finds names that do not exist and trees that cannot stand where they are put.

- **The biomes of the playground have trees of their own**, listed by biome in [`vfx/groves.js`](../js/render/vfx/groves.js) with their species, shapes, number of seeds and sizes. They follow the seed of the land and keep off the stage, water, paths, streets, rock and the sight of the cameras. *Empty* has none, and neither has a land that shows the tree generator. `tests/groves.test.js` checks them.
- **The simulation owns the trees.** They block the way and the sight, burn, are felled and grow back as before. `models/woods.js` only draws what their records say. A tree is always the same one, because its look comes from its cell.
- **Every tree is grown alive, on fire and burnt down at once**, so a change shows another of the three and nothing has to grow in the middle of a fight.
- **They are as high as in reality, and so they stand far apart.** In a forest one cell in thirty carries a tree: with three in ten, and then with one in ten, it was too dense for trees of this height (user, 28 December 2026). It also leaves enough moonlight on the ground at night. Only crowns that come within `CLEAR` units (`woods.js`) of the line from the camera to the head of whoever it looks at are seen through: with trees to the sides as well, too much of the wood was missing (user, 28 December 2026). They change their level of detail at the same sizes as all other trees (`TREES` in `detail.js`). A stricter limit of their own, from when the woods were nine times as dense, turned every crown into cards at the usual zoom of a battle (user, 30 December 2026). Which cells a tree blocks does not depend on its height.
- **The mouse finds the foot of the trunk**, a plain shape that is not drawn: `trunk` among the pools of the renderer. A crown that is left out must not catch a click on whoever stands below it.

## How it works

| File in `js/render/trees/` | Role |
|---|---|
| `js/blueprints/tree-species.js` | What makes each species: leaf, colours by season, shapes. **Start here to change a look.** |
| `js/blueprints/tree.js` | Turns a seed and options into plain data: trunks, roots, limbs, pads of leaves, tiers of boughs, fruit, and the herbs, grass and stones at the foot. |
| `js/blueprints/tree-wither.js` | What cold, drought and fire leave of a plan: fewer leaves, bare branches, broken limbs. |
| `js/blueprints/tree-lines.js` | How to walk along a trunk or limb. |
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
- **The level goes by the size on the screen**, `detail` as a part of the height of the picture, as in Unity (`detail.js`). It does not change while the camera only turns, and never drops while it comes closer. One level dissolves into the next within a third of a second. The owner noticed trees changing with every turn of the camera.
- **The last leaves of a withered tree are the same at every level.** When each level scattered its own, it looked like another tree.
- **Bare branches stay at every distance** too, down to the second fork, and so do the limbs of a pine that show between its tiers, the roots and the stones.
- **Leaves are about twice as large as in nature**, 13 to 16 cm, so that they can be told apart from the camera of the game. `size` in `js/blueprints/tree-species.js` is their length.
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
- **No `three` in `species.js`, `plan.js`, `wither.js`, `lines.js`, `bough.js`, `grow.js`, `atlas.js` and `painter.js`, nor in `data/palettes.js`.** They run in workers, where the page's import map does not work.
- **Trees must look the same without workers.** Add `&work=page` to the address to let the page do the work.
- **Leaves may cost much near by and little elsewhere.** At the zoom of a battle the trees round the fight have single leaves, also those that are seen through, and from about half that zoom most have cards.
- **Same seed, same tree**, in every biome and however far it has burnt. Draw random numbers in a fixed order, and add new draws at the end. `tree-wither.js` has its own numbers for every limb.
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
| Typical tree | 19,000 | 2,900 | 950 | 950 |
| Largest leafy tree of 240 seeds, all sliders at 100% | 57,529 | 5,632 | 1,708 | 1,920 |
| Largest pine of 120 seeds | 40,016 | 3,550 | 1,358 | 1,046 |
| Largest withered pine of 120 seeds, in the dunes | 23,574 | 12,139 | 6,293 | 5,147 |

Counted on 28 December 2026, when trees got their real height; near by they had about half as many before. On the same PC another tree stood there after 64 ms (37 ms before), and a frame of the
meadow of Greenwood with its trees took 2.8 ms (2.2 ms before). The table of times above is from before.

No limits are set for trees yet. A house of one storey may have 900 triangles for its far model and 700 for its shadow; a typical tree is a little above that, and the largest ones are far above.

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
- `TREES` in `js/render/detail.js`, where the level of detail changes, are set by eye.
