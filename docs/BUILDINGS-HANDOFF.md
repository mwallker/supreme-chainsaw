# Buildings handover

State on 24 December 2026, branch `claude/cool-johnson-36czux`, not merged, no pull request. [Buildings](BUILDINGS.md) explains the generator and its rules; this page holds only what the next session needs besides it.

## Open with the owner

1. **Is the wood right now?** After the edge colours, shade and door iron (`3544fdd`) they said it is better and the contrast is right, and wanted softer corners and ends of beams, by a normal map and not by triangles. That is built (`ce23d07`) and waits for their verdict. The outline of a beam is still angular; only triangles would change that. Way back: `051a8df` has the sharp edges, `1e366b8` the version before, which they called almost good and asked to keep.
2. **Is the interior right?** It is the only other part they have not judged. It has no boards between the ceiling beams and no stairs, and no reference shows one.
3. **Which decoration comes next?** The building sheet shows a bench, a sign, steps and banners. Suggested: a bench below a window and stone steps for the cottage, the sign and banners later for a smithy and a market stall.
4. **Should a seed pick the wall style?** Stone is the default until they accept the wood.
5. **Close the gap between door and jamb?** Grass shows through at the upper right. Offered, not answered.

Everything else outside is approved or accepted for now: stone, shingles, thatch, plaster, windows. Do not reopen these parts unasked; faults they notice are fixed one by one.

**Later:** inside of the second storey; a middle level of detail and the switch by distance; boulders, which look too smooth; the next building type (the smithy was suggested, not chosen).

## How the owner works

- Writes in Russian. Wants pictures after every step, with close-ups, and **the textured view beside its mesh.**
- Wants calm, hand-painted brushwork in large flat strokes, few triangles, no visible repeats, everything procedural. When one more guess is rejected, show several versions side by side.
- No new tests until they approve the final look. Run the existing ones when a change touches covered code.

**Rejected before:**

- **Stone:** ragged or very soft edges, pale blotches on corners, grey or greenish colours, joints that are black or too pale, bumpy relief, separate blocks with gaps.
- **Wood:** even orange without grain; fibres, hairs, small or long narrow strokes; hard jagged strokes; chips as triangles or scoops; pale wavy lips that look like stains; soft boards with blurred gaps, which look like round plastic; black gaps; a knot in every post, and no knots at all.
- **Plaster upstairs:** one flat colour, and strong dark patches. Keep bare places few, small and clear of the windows.
- **Straw:** broad tufts, which look like shingles.

## Limits

- **Triangles:** the most in 400 tried combinations are 9,460 with one storey (limit 10,500) and 11,734 with two (limit 12,000), both with timber walls. Before adding anything, lower `cuts` in `elements.js`. Other savings, estimated and not decided: fewer chips at the eaves (350), beams without a bend (230), slabs with fewer corners (200).
- **Texture sheet:** 4,070 of 4,096 units are used, and some graphics cards take no more. Larger pieces need a texture of their own, as the door iron has. The eight paintings of glass are 176 by 176 because that fills gaps under the shingles.
- **Speed is unmeasured on a real graphics card,** above all the carved stone joints (up to 21 texture reads per pixel close by) and the round edges of beams.
- **Baking the shade** stops the game for 2 to 3 seconds per house here. Before the campaign it should move to a worker or be stored.
- **Known faults:** pale strips at the inner corner between house and wing; a few hidden faces are still drawn at the lowest shingle course, posts and beams.

## Working on it

- **Tests:** `node tests/buildings.test.js` and `npm run test:gl`. Here the second needs `CHROME` set to a script that runs `/opt/pw-browsers/chromium --no-sandbox "$@"`.
- **Showroom:** `vfx-showroom.html?biome=meadow&effect=cottage&house=718-thatch-50-45-60-2`. Good houses: 1 (outside chimney, low wing), 8 (no wing), 2, 718 (thatch, two storeys).
- **Close-ups:** `NODE_PATH=$(npm root -g) node tools/shoot-cottage.mjs OUT_DIR door,barrel 1-shingle-50-45-20-1` shows view and mesh. `VIEWS` in the tool lists all views; `room`, `hall` and `plaster` need `--inside`. `--plain` leaves the mesh out, `--joints` shows the baked shade. It does not print shader errors, so listen to the page's console after changing a shader.
- **Night:** set `r.view.state.time` to minutes after midnight, such as `23*60`, in a copy of the tool.
- **Counting triangles:** call `buildCottage(plan, {})` in Node with a `module.register` hook that resolves `three` to `vendor/three.module.min.js`.
- **New choices in `plan.js`** need draws of their own (`pick` in `cottagePlan()`), or every existing house changes.
