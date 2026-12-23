# Buildings handover: after the thatch

State on 23 December 2026. Work is on branch `claude/cool-johnson-36czux`, with no pull request. `npm test` and `npm run test:gl` pass. [Buildings](BUILDINGS.md) explains the generator, the rules to keep and how [edges and joints](BUILDINGS.md#edges-and-joints) are made.

Shingles, stones, timber and thatch are done. The owner rejected the first new thatch, made of flat tufts like wooden shingles, and sent the [thatched roof reference](buildings/reference-thatch-roof.jpg). The thatch was rebuilt after it on the same day. The owner has not yet judged this version, so start with their comments.

## What the owner asked for

- Match the reference: calm, hand-painted brushwork and worn, uneven edges. Realistic or generic materials were rejected.
- Few triangles and no visibly repeating patterns.
- For shingles and stones: chips and soft pale edges made in code, not from textures, and solid pieces projected on flat faces with ambient occlusion. The owner is happy with the strength of the pale edge for now.
- Screenshots and maps during the work, not only at the end, so the owner can steer it. Show the ends of the pieces up close.

For thatch, the thatched roof reference comes first. The others are the [thatched cottage](buildings/reference-thatched-cottage.jpg) and the [building sheet](buildings/reference-building-sheet.jpg), where the speckled background is only a lost transparency.

## Thatch: how to adjust it

[Thatch](BUILDINGS.md#thatch) explains how it is built.

| What | Where |
|---|---|
| Colours, from the ends of the straw up to its roots | `tones` in `straw.js` |
| Width and raggedness of the tufts at the edge | `tufts` and `edge` in `paintStraw` |
| Length, width and number of the straws; heaps in the body | the loops at the end of `paintStraw` |
| Shade under the course above | `dim` in `paintStraw` |
| Height of a course | `STRAW` in `straw.js` |
| Thickness and eaves | `course`, `lowest` and `HANG` in `elements.js` |
| Tufts that stick out at the gables | `FAN` and `layers` in `elements.js` |
| Logs and ropes | `LOGS`, `log` and `lashing` in `elements.js`; `lash()` in `cottage.js`; `log` and `rope` in `textures.js` |
| Tint of the boards on the lean-to | `LEAN` in `cottage.js` |

| Colour in sun, RGB | Reference | Ours |
|---|---|---|
| Average | 196, 132, 71 | 188, 131, 69 |
| Darkest tenth | 140, 84, 42 | 106, 59, 29 |
| Lightest tenth | 245, 182, 100 | 224, 182, 109 |

Over 300 seeds with both roofs (size 1, wear 1, ivy 1), the heaviest house of one storey has 9,510 triangles (seed 271, thatch), its far model at most 749 and its shadow 579. With two storeys the heaviest has 11,560 (seed 258, thatch), the far model at most 955 and the shadow 743.

The shared sheet is 3,072 units high and 2,934 are used. Straw has its own sheet of 2,048 by 2,080 pixels. `TALL` in `atlas.js` sets the height.

## Already learned

- Modelling chips on every board took houses to 14,000 triangles. Keep them to the eaves.
- Occlusion needs a smooth relief. With small wobbles in the outline it looks like burnt fur; `soften` in `hollows` fixes that.
- The course above is uneven, so occlusion alone leaves bright patches under it. `course` paints extra shade there.
- Broad, flat tufts of straw look like wooden shingles. Thatch needs thin pointed straws in thick, soft courses.
- The owner rejected straw that hangs down over the gables. It has to stick out along the slope, course by course.
- Deep notches between the tufts at the edge look like icicles, and a dark body with bright ends looks striped.
- The ridge sags, so a straight log sinks or floats between its joints. `lash()` moves the ropes to match.
- A shadow from the full length of the far model's straw is too heavy. `veil` in `far.js` holds shorter sheets for it.
- A band of straw has to reach well under the course above (`TOP`), or black slits show below the ends.
- Pieces that read the shingle artwork are painted in a second pass, chosen by `ofShingles`.
- Painting the shared sheet takes about 4 seconds here and the straw another 0.6 to 0.8. Avoid adding much more.

## Looking at it

- Same house for comparison: `vfx-showroom.html?biome=meadow&effect=cottage&house=718-thatch-50-45-60-1`. The parts are seed, roof, size, wear, ivy and storeys. Without the last one the seed decides.
- For close-ups with Playwright, serve the page with `window.r = r; window.house = house;` inserted before `const query = new URLSearchParams`. Then set `r.cam.pitch`, `r.cam.yaw`, `r.cam.x` and `r.cam.y`, and the zoom through `nav input` (raise its `max`). The camera aims at the ground, so to centre a point at height h, move the target h / tan(pitch) away from the camera. Wait four frames for each view.
- In this container `npm run test:gl` needs `CHROME` set to a small script that runs `/opt/pw-browsers/chromium --no-sandbox "$@"`.
- To count triangles over many seeds, call `buildCottage(plan, {})` in Node. It needs a `module.register` hook that resolves `three` to `vendor/three.module.min.js`. `paintSheet()` runs there too, but `paintStraw()` needs a browser.

## Open

- The second storey is only an outside and waits for the owner's comments. The owner asked for no new tests until the look is approved.
- Frame rate on a real graphics card is untested.
- Levels of detail: the elements and the far model exist. A middle level of about 3,000 triangles and the switch by distance wait until houses stand in a village.
- Boulders look too smooth. After that comes the next building type. The smithy was suggested, not chosen.
