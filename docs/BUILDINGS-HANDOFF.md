# Buildings handover: after the thatch

State on 23 December 2026. Work is on branch `claude/cool-johnson-36czux`, with no pull request. `npm test` and `npm run test:gl` pass. [Buildings](BUILDINGS.md) explains the generator, the rules to keep and how [edges and joints](BUILDINGS.md#edges-and-joints) are made.

Shingles, stones, timber and thatch are done. The owner has not yet judged the new thatch, so start with their comments on it.

## What the owner asked for

- Match the reference: calm, hand-painted brushwork and worn, uneven edges. Realistic or generic materials were rejected.
- Few triangles and no visibly repeating patterns.
- For shingles and stones: chips and soft pale edges made in code, not from textures, and solid pieces projected on flat faces with ambient occlusion. The owner is happy with the strength of the pale edge for now.
- Screenshots and maps during the work, not only at the end, so the owner can steer it. Show the ends of the pieces up close.

The references are the [thatched cottage](buildings/reference-thatched-cottage.jpg) and the [building sheet](buildings/reference-building-sheet.jpg), where the speckled background is only a lost transparency.

## Thatch: how to adjust it

| What | Where |
|---|---|
| Colours of the tufts, and how often each occurs | `tones` in `straw.js` |
| Number, width, teeth and unevenness of the tufts | `sheaf` in `straw.js` (`row` for the two rows, `loose` for the single tufts) |
| Bristle, lit ends and slits | `tuft` in `textures.js` |
| Shade under the course above | `cover` in `sheaf`, `textures.js` |
| Eaves | `fringe` in `straw.js` and `textures.js`; `straw()` in `elements.js` |
| Ridge bundles and their cords | `bundle` and `CORDS` in `straw.js`; `ridgeRoll` in `elements.js` |
| Straw over the barge boards | `barge` in `ROOFS.thatch`, `cottage.js` |

| Colour in sun, RGB | Reference | Ours |
|---|---|---|
| Average | 183, 118, 60 | 182, 125, 68 |
| Darkest tenth | 117, 71, 35 | 118, 68, 37 |
| Lightest tenth | 235, 163, 91 | 218, 173, 105 |

An upper strip has 25 to 29 triangles, against 36 to 40 before. Over 300 seeds the heaviest thatched house has 10,791 (seed 110, size 1, wear 1, ivy 1). Each extra tooth on the lower row costs up to 1,000 triangles on such a house.

The sheet is 3,328 units high and 3,305 are used. `TALL` in `atlas.js` sets the height.

## Already learned

- Modelling chips on every board took houses to 14,000 triangles. Keep them to the eaves.
- Occlusion needs a smooth relief. With small wobbles in the outline it looks like burnt fur; `soften` in `hollows` fixes that.
- The course above is uneven, so occlusion alone leaves bright patches under it. `course` and `sheaf` paint extra shade there.
- The worn-edge shader makes straw look like scales. `straw()` clears `flats` to switch it off.
- Strong rust and olive among the tufts look like autumn leaves. Keep the tones close together.
- Straw has to lie at least 5 cm above the slope, or window lintels show through near the eaves.
- Pieces that read the shingle artwork are painted in a second pass, chosen by `ofShingles`. Straw does not need that pass.
- Painting the sheet takes about 4 seconds here. Avoid adding much more.

## Looking at it

- Same house for comparison: `vfx-showroom.html?biome=meadow&effect=cottage&house=718-thatch-50-45-60`. The parts are seed, roof, size, wear and ivy.
- For close-ups with Playwright, serve the page with `window.r = r; window.house = house;` inserted before `const query = new URLSearchParams`. Then set `r.cam.pitch`, `r.cam.yaw`, `r.cam.x` and `r.cam.y`, and the zoom through `nav input` (raise its `max`). The camera aims at the ground, so to centre a point at height h, move the target h / tan(pitch) away from the camera. Wait four frames for each view.
- In this container `npm run test:gl` needs `CHROME` set to a small script that runs `/opt/pw-browsers/chromium --no-sandbox "$@"`.
- To count triangles over many seeds, call `buildCottage(plan, {})` in Node. It needs a `module.register` hook that resolves `three` to `vendor/three.module.min.js`. `paintSheet()` runs there too.

## Open

- Frame rate on a real graphics card is untested.
- Boulders look too smooth. After that comes the next building type. The smithy was suggested, not chosen.
