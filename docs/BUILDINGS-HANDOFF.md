# Buildings handover: thatch

State on 23 December 2026. Work is on branch `claude/cool-johnson-36czux`, with no pull request. The code is as of `e887f53`, where `npm test` and `npm run test:gl` passed. [Buildings](BUILDINGS.md) explains the generator, the rules to keep and how [edges and joints](BUILDINGS.md#edges-and-joints) are made.

The next task is the thatched roof. Shingles, stones and timber are done and now look clearly better than the straw.

## What the owner asked for

- Match the reference: calm, hand-painted brushwork and worn, uneven edges. Realistic or generic materials were rejected.
- Few triangles and no visibly repeating patterns.
- For shingles and stones: chips and soft pale edges made in code, not from textures, and solid pieces projected on flat faces with ambient occlusion. The owner is happy with the strength of the pale edge for now.
- Screenshots and maps during the work, not only at the end, so the owner can steer it. Show the ends of the pieces up close.

## Thatch: reference and current state

The reference is the [thatched cottage](buildings/reference-thatched-cottage.jpg); its roof lies at about x 290 to 690, y 100 to 270. The other building types are on the [building sheet](buildings/reference-building-sheet.jpg), where the speckled background is only a lost transparency. What to look for in the straw:

- Short, broad, flat tufts, like overlapping leaves or shingles of straw. Each has one calm colour and a ragged end with a few teeth. Rows are hard to make out.
- Neighbouring tufts differ in tone: ochre, honey, brown, some olive and rust. A few small tips are bright.
- Dark shows only in small gaps between tufts and under the eaves. The eaves are thick, layered and torn.
- The ridge is a bundled roll tied with dark cords, with loose ends standing out.

| Colour, RGB | Reference | Ours in sun |
|---|---|---|
| Average | 183, 118, 60 | 198, 145, 82 |
| Darkest tenth | 117, 71, 35 | 157, 103, 56 |
| Lightest tenth | 235, 163, 91 | 219, 176, 107 |

Ours is too yellow, too light and too even. The black slits come from the modelled ends of the bundles, and long blurred strokes hide the single tufts.

## Suggested approach

Not confirmed by the owner. Treat straw like the shingles: describe the tufts of a strip as solid pieces, project them from above and from the front, bake the occlusion, and put the result on a few flat faces. Model the torn outline only at the eaves. This needs no image from the owner and should save triangles.

| What | Where |
|---|---|
| Working example | `shingles.js`; `course` and `courseEnd` in `textures.js`; `boards()` in `elements.js` |
| Straw today | `bundles()` and `ridgeRoll` in `elements.js`; `thatch`, `thatchEnds` and `thatchRoll` in `textures.js` |
| Course height, overhang, number of strips | `ROOFS.thatch` in `cottage.js` |
| Occlusion settings | `hollows` in `textures.js`; straw has none yet |

- **Triangles.** The heaviest thatched house found has 11,974 of 12,000 (seed 110, size 1, ivy 1; 300 seeds tried). Its 107 upper strips cost 4,068 and its 20 eaves strips 776. An upper strip has 36 to 40 triangles, against 8 to 12 for shingles.
- **Room on the sheet.** 2,897 of 3,072 units of height are used. Replacing the six `thatch` pieces frees more. `TALL` in `atlas.js` sets the height.

## Already learned

- Modelling chips on every board took houses to 14,000 triangles. Keep them to the eaves.
- Occlusion needs a smooth relief. With small wobbles in the outline it looks like burnt fur; `soften` in `hollows` fixes that.
- The course above is uneven, so occlusion alone leaves bright patches under it. `course` paints extra shade there.
- The worn-edge shader makes straw look like scales. `bundles()` clears `flats` to switch it off.
- Pieces that read the shingle artwork are painted in a second pass, chosen by `ofShingles`. Straw does not need that pass.
- Painting the sheet takes 3.7 seconds here, up from 2.2 before the occlusion. Avoid adding much more.

## Looking at it

- Same house for comparison: `vfx-showroom.html?biome=meadow&effect=cottage&house=718-thatch-50-45-60`. The parts are seed, roof, size, wear and ivy.
- For close-ups with Playwright, serve the page with `window.r = r; window.house = house;` inserted before `const query = new URLSearchParams`. Then set `r.cam.pitch`, `r.cam.yaw`, `r.cam.x` and `r.cam.y`, and the zoom through `nav input` (raise its `max`). Allow about 5 seconds for each view.
- In this container `npm run test:gl` needs `CHROME` set to a small script that runs `/opt/pw-browsers/chromium --no-sandbox "$@"`.
- To count triangles over many seeds, call `buildCottage(plan, {})` in Node. It needs a `module.register` hook that resolves `three` to `vendor/three.module.min.js`.

## Open

- Frame rate on a real graphics card is untested.
- After the thatch: boulders look too smooth, then the next building type. The smithy was suggested, not chosen.
- If the owner prefers a painted sheet after all, the prompt for it is in this file at `e887f53`.
