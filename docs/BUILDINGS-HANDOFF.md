# Buildings handover: interior, walls, windows and decoration next

State on 23 December 2026. Work is on branch `claude/cool-johnson-36czux`, with no pull request. [Buildings](BUILDINGS.md) explains the generator and the rules to keep. This page holds what the next session needs besides it.

The roofs are done: the owner called the present thatch very good. The timber-framed second storey is new and exists only from outside. The owner chose to stop at the present version for now, but did not like the texture of the walls. The fieldstone has since been painted anew after the building sheet, and several more times after their remarks. The present version follows a [closer reference](buildings/reference-stone-cottage.jpg) they sent. Of its first drafts they said: too little contrast and joints too light; pale chips on the corners look like blotches; too much volume and colours off the reference. They then pointed at the roof boards, and the stone now follows the same recipe. They like its colour better; its edges were too jagged at first, then so soft that the stones looked flat. The present version lies between the two; they have not judged it yet.

## What the owner wants next

1. **Interior.** Continue the work on it.
2. **Wall texture.** The stone came first, at their word. Both plasters are next, in the same manner.
3. **Windows.**
4. **Other decorative elements.**

They have not said what they want from the interior, the windows and the decoration. No reference shows an interior.

## How the owner works

- They write in Russian.
- Match the references: calm, hand-painted brushwork and worn, uneven edges. Realistic or generic materials were rejected.
- Few triangles and no visibly repeating patterns.
- Send screenshots as soon as there is something to see, with close-ups, and after every step, so that they can steer it.
- No new tests until they have seen the final look and confirmed the approach. Run the existing tests only when a change touches code that they cover. `tests/buildings.test.js` covers the plan, and `npm run test:gl` builds and paints the houses.

## The parts to work on, as they are now

Paint is in `textures.js`, shapes are in `elements.js`, and `cottage.js` places them. Remarks on the look are what the last screenshots show, not the owner's words.

| Part | Where | Now |
|---|---|---|
| Stone wall | `rubble()` and `hewnStone()`; `sheet`, `define('wall')` and `define('gable')` | The chimney's stone, in courses of the same height, with depth in the joints: see [Fieldstone](BUILDINGS.md#fieldstone). The footing has no depth map; its relief is real. |
| Chimney | `paintings.stack` and `hewnPiece()`; `stackSides`, `define('stack')` and `define('stackCap')` | One solid block with painted stones. The owner likes this stone. They disliked separate stones with gaps, black joints, a flat black flue, and joints that did not meet between the sides, the top and the inside. |
| Plaster upstairs | `daub()`; `define('frame')` and `gableDaub` | Limewash with patches worn down to the clay. Its piece is 800 by 200 units for 1.7 m of height, so it is blurred upright. |
| Plaster inside | `plaster()`; the back of `sheet` | Flat, with soft grey clouds. The piece is only 300 by 270 units for 2 m. No beams, skirting or other detail. |
| Windows | `define('window')`, `windowUpper`, `attic`, `shutter`; `pane()` | One pane painting for all: an orange glow, always lit, on `MeshBasicMaterial`. One size, `WINDOW` in `plan.js`. `windowUpper` and `attic` lie on the wall without a hole. Shutters hang only on some walls. |
| Interior | `furnish()` in `plan.js`; `furnishings()` in `props.js` | Hearth, bed, table, stool, rug, and a shelf and a chest where they fit. One room; the wing is empty. No ceiling, stairs or upper room. |
| Yard and decoration | `dress()` in `plan.js`; `yardGoods()` in `props.js` | Barrels, crates, sacks, boulders, a woodpile, a lantern, shrubs and ivy. The building sheet also shows a bench, a hanging sign, steps and banners. |

Seen up close and not fixed:

- Thin pale strips at the inner corner between the main house and the wing, under the overhang.
- Bright slits inside, along the foot of the walls and beside some posts.

## Limits that matter here

- **Texture space.** The shared sheet is 3,584 units high and 3,181 are used. New or larger wall pieces need a higher `TALL` in `atlas.js`, or their own sheet, as straw has. Painting the sheet takes about 5 seconds in this container.
- **Triangles.** The heaviest of 300 seeds has 9,510 with one storey (limit 10,500) and 11,560 with two (limit 12,000), so two-storey houses have little room left. The far models have at most 749 and 955, the shadows 579 and 743.
- **Furniture is always drawn**, also in a closed house, because it belongs to the part `base`. It costs 460 to 720 triangles. Hiding it there would pay for a richer interior; this was offered to the owner, not decided.
- **Looking inside** hides the roof, the upper storey and the walls that face the camera, so what hangs on a wall must belong to the part of that wall.
- **Furniture must leave the way free** from the door to the hearth. The test walks it for 400 seeds.
- **Joining pieces.** `wall`, `plaster` and `daub` continue sideways into the next panel. `npm run test:gl` checks the edges of the pieces listed in `joins`.

## Already learned

- Modelling chips on every board took houses to 14,000 triangles. Keep them to the eaves.
- Occlusion needs a smooth relief. With small wobbles in the outline it looks like burnt fur; `soften` in `hollows` fixes that.
- Chips and pale edges on shingles and stones come from code, not from textures. The owner is happy with the strength of the pale edge.
- The first upper plaster was one flat colour and looked empty; strong, dark worn patches looked dirty. The faint patches now are a compromise that the owner has not judged separately.
- On the first new fieldstone the owner disliked the patchy joints, the ragged, chipped edges and the stripes and hard shadow shapes on the stones. The second was too smooth and rounded, and they disliked its colours, which were greenish with blue patches. The third, with straight cuts, flat bevels and warm tones, was dull, flat and too sharp at the corners. They asked for softer corners, more variety, chips and cracks, and the fourth, with a carved and bumpy relief, was followed by a new reference. It shows calm flat planes, tight joints with a few dark slots, and wedge-shaped chips.
- Broad, flat tufts of straw look like wooden shingles, and the owner rejected straw that hangs down over the gables.
- The ridge sags, so a straight log sinks or floats between its joints. `lash()` moves the ropes to match.
- A shadow from the full length of the far model's straw is too heavy. `veil` in `far.js` holds shorter sheets for it.
- Pieces that read the shingle artwork are painted in a second pass, chosen by `ofShingles`.

## Looking at it

- In the showroom: `vfx-showroom.html?biome=meadow&effect=cottage&house=718-thatch-50-45-60-2`. The parts are seed, roof, size, wear, ivy and storeys. Without the last one the seed decides.
- Close-ups: `node tools/shoot-cottage.mjs OUT_DIR wall,face,end`, and `node tools/shoot-cottage.mjs OUT_DIR room,room2 --inside`. A house can follow the views, and `--far` shows the far model. It takes about half a minute for one house. More views go into `VIEWS`.
- Good houses to compare: 718 (thatch, high wing), 1 (shingle, low wing), 2 (chimney on the near side) and 8 (no wing).
- In this container `npm run test:gl` needs `CHROME` set to a small script that runs `/opt/pw-browsers/chromium --no-sandbox "$@"`.
- To count triangles over many seeds, call `buildCottage(plan, {})` in Node. It needs a `module.register` hook that resolves `three` to `vendor/three.module.min.js`. `paintSheet()` runs there too, but `paintStraw()` needs a browser.

## Open after that

- Inside of the second storey: stairs, floor and rooms.
- Frame rate on a real graphics card is untested.
- Levels of detail: the elements and the far model exist. A middle level of about 3,000 triangles and the switch by distance wait until houses stand in a village.
- Boulders look too smooth. After that comes the next building type. The smithy was suggested, not chosen.
