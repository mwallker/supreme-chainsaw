# Barrels, crates, chests and strongboxes

They are put together in the browser from a seed, out of boards, hoops, straps and nails. There are no model or image files. Every board shows its own piece of the painted beams of the [houses](BUILDINGS.md#wood), with the grain as large as it is there, and the iron is that of the hoops on their painted barrel. They add nothing to the texture sheet and use the same material.

| File in `js/render/goods/` | Role |
|---|---|
| `plan.js` | Turns a seed and choices into plain data: every board, hoop, strap and nail. No rendering, so it runs in Node. `ROOM` has the limits of size. |
| `model.js` | Builds a plan with `Shape` and `Assembly` of the houses, in three levels of detail. |
| `goods.js` | Draws the objects `barrel`, `crate`, `chest`, `strongbox` and `quest_cache` of the game, and chooses their level of detail. |
| `showroom.js` | The controls in the showroom. |

## In the showroom

Choose **Objects → Barrel, crate, chest, strongbox**. **Another one** picks a new seed. A menu left on *Auto* follows the seed and shows what the seed has picked.

| Kind | Choices | State |
|---|---|---|
| Barrel | stout, tall, keg or tub; lid or open; hoops of iron, rope or split willow | what is in it |
| Crate | framed, with gaps between the slats, or with iron straps; no, slanting or crossed braces; boards level or upright; lid or open | |
| Chest | corners of iron or timber; small or long. Its lid is always round, and shuts with a hasp over a plate with a keyhole; a padlock hangs on it while it is locked | shut, locked, open |
| Strongbox | the same as a chest, with a flat lid | shut, locked, open |

**Wood** is oak, dark walnut, russet, honey pine or weathered grey, the same [colours](BUILDINGS.md#colours-of-wood) as for houses. It is oak unless told otherwise; only `wood: 'auto'` follows the seed. The paint that shows what is in a barrel looks the same on all of them.

**Wear** makes boards crooked, opens gaps, brings rust, and breaks a stave or takes out a board. The address keeps the thing: `?effect=goods&goods=chest-718-35-trim.iron-state.locked`. Kind first, then seed and wear in percent, then any choices, the state and the scene (`scene.seeds`, `scene.states`, `scene.yard`, `scene.woods`).

## Put one into the world

```js
import { createGoods } from './js/render/models/world-models.js';
const chest = createGoods(r, 'chest', { x: 20, z: 30, yaw: .4, seed: 718, trim: 'iron', locked: true });
await chest.ready; // the wood is painted
chest.remove();
```

An object of the game takes its seed from its `id`, so it stays the same wherever it is pushed. Its data can also give `seed`, `wear`, `wood` and any choice.

## Rules to keep

- **State does not make another thing.** Liquid adds a belt of paint, and shows in a barrel that is open. A locked chest or strongbox has a padlock. The one exception: powder is always under a lid, with a fuse, so a tub becomes a keg.
- **Numbers are drawn whether or not they are used**, so that one choice does not change the rest.
- **They fit their cell.** Nothing reaches further than .36 m from the middle, about as far as a corner of the cell (.35 m). Only an open lid leans further, up to .5 m at the back.
- **One mesh for each thing.** All levels of detail lie one behind the other in its index, and `setDrawRange` picks one. It goes by the size on the screen, as with trees (`js/render/detail.js`): in full from 6% of the height of the picture, plain from 2.2%, and below that a few faces. It does not change while the camera only turns, and never drops while it comes closer. One level dissolves into the next; both are drawn in one call then, and the attribute `level` tells them apart.
- **Ambient occlusion is baked**, by the same code as that of the houses (`buildings/joints.js`): where boards, hoops and lid meet, inside, and near the ground. Every level has its own. The last 48 maps are kept, so a chest that opens and shuts has its shade at once. The shade on the ground round the foot is one draw call for all things.
- **Each thing has a material of its own** for its map, lent by `jointed('goods')` and given back when its geometry is disposed of. All share one program.
- A barrel has two hidden lids inside that look down. Without them light leaks through its shadow, in a bright line along the foot.

| Triangles, median of 150 seeds | Full | Plain | Far |
|---|---|---|---|
| Barrel | 550 | 244 | 66 |
| Crate | 678 | 232 | 10 |
| Chest | 579 | 255 | 34 |
| Strongbox | 509 | 181 | 22 |

## Not used by the houses

The barrels, crates and chests that belong to a house or to the mine are still those of `buildings/props.js`, with painted staves and boards. A crate there has 10 triangles and a barrel about 110. The plain level would add some 100 to 200 for each piece, and the largest houses are already close to the limits of `npm run test:gl`. `carve(element, plan, level)` in `model.js` fills an element of the kit, so it can be done once there is room.
