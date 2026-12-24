# Buildings handover

State on 24 December 2026, branch `claude/beautiful-cannon-cm7d09`, not in `main`, which has no buildings at all yet. [Buildings](BUILDINGS.md) explains the generator and its rules; this page holds only what the next session needs besides it.

`claude/cool-johnson-36czux` was merged into this branch and has nothing more. The times in [Speed](BUILDINGS-PERFORMANCE.md) are from before that merge; houses have fewer triangles since.

## Do this next

The owner put all of this off to a new session:

1. **Wood of the floor, barrels and crates.** The owner does not like it yet and asked for several versions side by side. `goods.js` holds them as `looks`: `now` (the first one, still in use), `calm`, `sketch` and `hewn`. They have pictures of all four and have not chosen. Set `chosen` to their choice, then delete the other looks and what only those need. The wood of the house (beams, posts, frames, door) suits them for now, so leave it alone: `sawnBoard()` in `wood.js` paints both, and its new options do nothing unless they are given.
2. **Walls.** The four wall styles, and whether a seed should pick one. Stone is the default until then.
3. **Interior.** Not judged yet. It has no boards between the ceiling beams and no stairs, and no reference shows one.
4. **Decoration.** The building sheet shows a bench, a sign, steps and banners. Suggested: a bench below a window and stone steps for the cottage, the sign and banners later for a smithy and a market stall.

Everything else outside is approved or accepted for now: stone, shingles, thatch, plaster, windows, wood of the house. Do not reopen these parts unasked; faults they notice are fixed one by one. Earlier states of the wood: `051a8df` has sharp edges of beams, `1e366b8` is the version before the coloured edges, which they asked to keep.

**Speed** is a task of its own. The owner wants it done in rounds: measure, fix the largest bottleneck, measure again. The measuring is ready, no bottleneck is fixed yet. The first is `bakeJoints()` in `joints.js`, 97 to 99% of the time of a house. [Suggested steps](BUILDINGS-PERFORMANCE.md#suggested-steps) has the order, [Measuring on a PC](BUILDINGS-PERFORMANCE.md#measuring-on-a-pc) the commands. Houses must also work without a graphics card.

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

- **Triangles:** the most in 400 tried combinations are 9,042 with one storey (limit 10,500) and 10,900 with two (limit 12,000), both with timber walls. On 24 December everything that no camera sees was taken out, about 6 to 8 % of a house. About 1,000 more per house can go with changes that hardly show; the owner has pictures and has not decided: barge boards without a bend (`verge` and `vergeIn` with `segments:1`), fewer chips (`cuts:0` on corner posts and window jambs, `cuts:1` on lintels, sills, the door frame and the tie beam, `m = 3` at the eaves in `shingles.js`), flags on the ground without the lower half of their sides, a barrel rim of one slope, ropes with eight points in place of ten.
- **Texture sheet:** 4,070 of 4,096 units are used, and some graphics cards take no more. Larger pieces need a texture of their own, as the door iron has. The eight paintings of glass are 176 by 176 because that fills gaps under the shingles.
- **Drawing is cheap on a fast graphics card:** 0.2 to 0.5 ms per frame for a house on an RTX 5070, with the carved stone joints (up to 21 texture reads per pixel close by) and the round edges of beams. A weaker card is not measured.
- **Baking the shade** stops the game for 2 to 3 seconds per house here. Before the campaign it should move to a worker or be stored. [Speed](BUILDINGS-PERFORMANCE.md) has all measurements, what was tried, and how to repeat them on a PC with a graphics card.
- **Known faults:** pale strips at the inner corner between house and wing; a few hidden faces are still drawn at the lowest shingle course, posts and beams.

## Working on it

- **Tests:** `node tests/buildings.test.js` and `npm run test:gl`. Here the second needs `CHROME` set to a script that runs `/opt/pw-browsers/chromium --no-sandbox "$@"`, and takes up to two minutes.
- **Showroom:** `vfx-showroom.html?biome=meadow&effect=cottage&house=718-thatch-50-45-60-2`. Good houses: 1 (outside chimney, low wing), 8 (no wing), 2, 718 (thatch, two storeys).
- **Close-ups:** `NODE_PATH=$(npm root -g) node tools/shoot-cottage.mjs OUT_DIR door,barrel 1-shingle-50-45-20-1` shows view and mesh. `VIEWS` in the tool lists all views; `room`, `hall` and `plaster` need `--inside`. `--plain` leaves the mesh out, `--joints` shows the baked shade. It does not print shader errors, so listen to the page's console after changing a shader.
- **Night:** set `r.view.state.time` to minutes after midnight, such as `23*60`, in a copy of the tool.
- **Counting triangles:** call `buildCottage(plan, {})` in Node with a `module.register` hook that resolves `three` to `vendor/three.module.min.js`.
- **New choices in `plan.js`** need draws of their own (`pick` in `cottagePlan()`), or every existing house changes.
