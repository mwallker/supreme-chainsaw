# Speed of the building generator

The bottlenecks found on 24 December 2026 were fixed the same day. This page has the result first, then how it works and what was rejected, then the [analysis it began with](#the-analysis-before), and last [how to measure](#measuring-on-a-pc).

## Result

Ryzen 7 7800X3D, RTX 5070, Chrome 159, 1920 × 1080. Before is commit `dac497d`.

| | Before | Now |
|---|---|---|
| **New house: the page stands still** (stone, thatch, timber) | 1.3, 1.7, 2.0 s | **0.03–0.04 s** |
| New house: complete with its shade | 1.3, 1.7, 2.0 s | 0.18, 0.31, 0.31 s |
| **First look inside: the page stands still** | 0.74–0.79 s | **0.003–0.02 s** |
| **First load until the picture** | 8.3 s | **2.2 s** |
| Longest block of the first load | 8.3 s | 0.5 s |
| Second visit until the picture | not measured | 0.4 s; 1.4 s without the stored textures |
| Drawing a house, on the card per frame | 0.20–0.45 ms | 0.07–0.27 ms |

- **What it costs.** The first load takes 12.2 s of processor time in all threads instead of 8.9 s. The browser stores 66 MB.
- **The owner requires** that houses also work where no graphics card is found, with the same look: the fallback is slower, not simpler. Painting and baking never use the card, so only drawing needs it.
- **Without workers** everything still works on the page (`work=page`): a house takes about half as long as before (0.6 to 1.0 s, measured before the last steps), the first load 6.9 s, a second visit 0.5 s.
- **Not measured:** a weaker computer, a phone, any browser but Chrome.

### The look

It was kept, but not every byte is the same:

- **Shade between parts.** Outside it differs by 0.02 to 0.06 of 255 on average, inside by 0.4 to 0.5. Where faces touch, rounding used to decide the old values; now a rule does. In the pictures of three houses two traces are visible, both in the room: a thin line under the chest, and a few small spots at the corners of the hearth.
- **Textures.** Stone relief, boards, straw, iron and edges are identical. Shingles differ by at most 6 of 255. Ivy differs at the edges of its leaves.

## How it works now

| File in `js/render/buildings/` | Role |
|---|---|
| `workshop.js` | The pool: up to six workers, two fewer than the processor has threads. If one cannot start or fails, the page does all the work, a task at a time. |
| `work-thread.js`, `work.js` | The worker, and the tasks that a worker or the page can do. |
| `joints.js` | Bakes the shade. The faces of a house are shared out, and `join()` puts the parts together. |
| `painter.js` | All painting. `shareOut()` divides it by the times in `costs`. |
| `keepsake.js` | Stores the painted textures in the browser (IndexedDB) and reads them on the next visit. |
| `vector.js` | Vector sums without `three`. |

- **Files that a worker loads must not import `three`,** because import maps do not work in workers.
- **The shade arrives after the house.** `buildCottage()` returns a house with a promise `ready`. The inside is baked ahead, right after the shell.
- **Workers must start before the page gets busy:** they need it to load their modules. `prepareHouses()` in `models/world-models.js` has a promise `begun` for that, about 50 ms.
- **Stored textures** are used only while `textures.js` and every file it imports except `three` are unchanged. A change to any of them paints everything again. They are saved two seconds after painting.
- **A house can be replaced at any moment,** also while its shade, the textures or the shaders are still pending. `warm()` therefore does not use `compileAsync()` of three, which never ends if a material is disposed of meanwhile and left the showroom dead.
- **Shaders** compile while the page goes on (`warm()` in `renderer3d.js`), and the materials of a house are kept for the next one, so a new house links no program.
- **To compare,** add `work=page` or `work=3` (number of workers) to the address of the showroom.

## Tested and rejected

| Idea | Result |
|---|---|
| **Shade in a shader** | Tried in WebGL2 in a worker. 197 ms for the stone shell and 292 ms for timber, plus 158 ms to compile once. The workers are as fast. The rays take only 20 to 40 ms on the card, but preparing the points and lists takes 108 to 155 ms on the processor. It would need the workers as a fallback anyway. |
| **16 rays instead of 24** | Saves 0 to 40 ms that nobody waits for. The page stands still as long as before, and the shade changes. |
| **A point every 5 cm instead of 3.6** | Saves 10 to 50 ms, with the same objection. Up to 1.8% of the pixels change by more than 8 of 255. Both together were not tried again. |
| **More than six workers** | Seven gain little for a house and nothing for the first load. |
| **Faster painters** | Whole numbers in `noise()` gave 5% with the same bytes, and that is in. Nothing else takes over 9%, so more would mean writing approved painters again. |

**Not tried, and why:**

- **Filters of the sheet and normal maps on the card.** They run in workers now, and only on the first visit.
- **WebGPU.** The game draws with WebGL, so results would have to be passed between the two.
- **Shade worked out in every frame (SSAO).** It costs time in every frame and changes the look.
- **Stored shade for fixed villages.** The campaign has none yet. A map takes 0.8 to 1.6 MB before compression, plus 0.5 MB for the inside.

### Painted textures as files

Tried on 24 December 2026 outside the repository, not built in; the owner decides. Every texture was stored as lossless WebP, colour and alpha in separate images because a canvas spoils colour under low alpha. All seven came back byte for byte, in workers and on the page. Seconds until the picture on a first visit, middle of 3 to 5 runs, with 30 ms delay for each request where the speed is limited:

| Connection | PC: painted | all files, 6.5 MB | sheet and normal maps, 4.1 MB | Two cores: painted | all files | sheet and normal maps |
|---|---|---|---|---|---|---|
| no limit | 1.8 | 1.0 | 1.8 | 6.3 | 2.7 | 3.2 |
| 100 Mbit/s | 2.7 | 2.1 | 2.1 | 6.9 | 3.6 | 4.0 |
| 50 Mbit/s | 2.4 | 1.9 | 2.4 | 6.9 | 4.2 | 4.1 |
| 20 Mbit/s | 2.5 | 4.4 | 2.5 | 6.8 | 5.8 | 5.4 |

- **Single runs differ by up to a second,** so do not read much into differences below half a second.
- **Two cores** is the same PC with Chrome held to two cores and two workers. It stands for a weaker computer, but its cores are fast; no weak one was measured.
- **Phones** use textures of half the size, which would be a second set of 2.2 MB. Not timed.
- **Still to solve:** noticing files that are older than the painters, and painting when a file is missing or damaged. Any change to a painter means new files, and Git keeps the old ones.

**What is left of the first load:** 0.4 s for the ground of the showroom, which is not part of the generator, and the painting in the workers, about 1.5 s.

## The analysis before

Everything from here to [Measuring on a PC](#measuring-on-a-pc) describes the generator as it was before these changes. Measured on 24 December 2026 at commit `f1c527f`, in a cloud container without a graphics card, and again on the PC, see [Results before the changes](#results-before-the-changes). Where the tables name no machine, they are from the container.

- **Baking the shade between parts took 94 to 98% of the time of every house:** `bakeJoints()`, 1.6 to 3 seconds with the page standing still.
- **Opening the door for the first time** baked the inside and stopped the page for about another second.
- **The first house of a session** also waited about 6 seconds for the shared textures.
- **Plan and geometry were not the problem:** 20 to 40 ms together.

## Where the time goes

| Stage | Time | How often |
|---|---|---|
| `cottagePlan()` | below 1 ms | every house |
| Geometry of the shell and the far model | 17–38 ms | every house |
| **`bakeJoints()` for the shell** | **1.6–3.0 s** | every house |
| Geometry of the inside | 4–5 ms | first look inside |
| **`bakeJoints()` for the inside** | **0.9–1.25 s** | first look inside |
| Ground of the showroom, `dressMeadow()` | 0.26–0.32 s | new outline, showroom only |
| **`buildingMaterials()`** | **6.0 s** | once |
| Shingles painted again when `roof-shingles.webp` arrives | 0.7 s | once |

Building the shell with its shade, by house (Node, three runs each, the first of them slightly slower):

| House | Triangles | Shell | Inside |
|---|---|---|---|
| Seed 8 | 7,600 | 1.6–1.7 s | 0.9 s |
| Seed 1, shingles, one storey | 8,446 | 1.7–1.8 s | 1.0–1.1 s |
| Seed 2 | 8,490 | 1.9 s | 1.2 s |
| Seed 1 in timber | 9,000 | 2.4 s | 1.1–1.2 s |
| Seed 718, thatch, two storeys | 10,980 | 2.4 s | 0.9 s |
| Seed 718 in timber | 11,630 | 3.0 s | 1.0–1.2 s |

### Inside the baking

About 80% of it is `open()`, which tests rays against triangles. The rest is spread over `nearest()` (5%), `soften()` (4%) and small things.

| | Seed 1, shell | Seed 718 in timber, shell | Seed 1, inside |
|---|---|---|---|
| Faces with a patch on the map | 2,174 | 2,964 | 757 |
| Texels of the patches | 484,000 | 745,000 | 231,000 |
| Points that send rays, both channels | 339,000 | 498,000 | 247,000 |
| of these for the second channel | 28% | 22% | 46% |
| Triangles looked at per point | 94 | 115 | 82 |
| Triangles that get all 24 rays, per point | 22 | 28 | 20 |

### Inside the shared textures

In the browser: the sheet 4.8 s, straw 0.55 s, iron 0.3 s, both normal maps 0.3 s, ivy 0.01 s. On the sheet the stone wall takes about 1 s, the shingles 0.85 s, the plaster inside 0.8 s, the plaster outside 0.4 s and the chimney 0.3 s. These five are estimates: each kind was painted alone, less the time that every such run needs anyway.

## What was tried first

Tried on copies of `joints.js`, outside the repository. Every variant got the same recorded input, and its map was compared with the original byte by byte. Best of two runs, one thread:

| Variant | Seed 1: shell, inside | Seed 718 in timber: shell, inside | The map |
|---|---|---|---|
| As it is | 1.69 s, 1.08 s | 2.85 s, 1.02 s | |
| **One pass for both channels** | 1.41 s, 0.78 s | 2.55 s, 0.78 s | the same, but for 2 bytes that differ by 1 |
| One pass, 16 rays instead of 24 | 1.17 s, 0.62 s | 2.02 s, 0.62 s | differs by 1.4 to 2.6 of 255 on average, by up to 221 in single places |
| One pass, a point every 5 cm instead of 3.6 | 0.94 s, 0.49 s | 1.71 s, 0.49 s | coarser, not compared |
| One pass, both of these | 0.81 s, 0.40 s | 1.41 s, 0.42 s | coarser, not compared |

- **More threads.** One pass over the shell of seed 718 in timber, with the faces shared out: 2.76 s on one thread, 1.49 s on two, 1.01 s on four. The container has four cores.
- **No gain: a shorter list of neighbours.** Sorting out for every block of 4 by 4 points which triangles are near took as long as it saved. Rays cost the time, not the list.
- **No gain to expect: fewer triangles in the plan or simpler geometry code.** All of that takes 20 to 40 ms.

## Found on the way

Both concerned the showroom, and both are fixed.

- **The ivy slider baked all the shade again** (1.9 s), although ivy takes no part in it. `kit.js` now remembers the last two maps.
- **The shader of the house was linked again at every rebuild,** because `dispose()` freed the last material that used it. *Another cottage* linked 14 programs, because the ground was made anew as well. The materials are now kept, and drawing a house got cheaper with it; why is not known.

## How it was measured

- **Machine.** Four virtual cores of an Intel Xeon at 2.3 GHz, Node 22.24 and Chrome for Testing 159. WebGL ran on the processor (SwiftShader), so **nothing here says how fast drawing, uploading textures or compiling shaders is.**
- **Stages in Node.** `buildCottage()` was called with empty materials, which leaves the baking out, and again with a stand-in for `materials.jointed`, which switches it on. `swing(.5)` opens the door and builds the inside. Six houses, three rounds. A `module.register` hook resolves `three` to `vendor/three.module.min.js`.
- **Whole path in the browser.** The showroom was served with timers round each stage, put in by the server and not in the files. Playwright changed the seed and the ivy as a user would. The seeds in the browser had one storey and shingles, so 718 is faster there than in the table above.
- **Inside the baking.** Counters in a copy of `joints.js`, and a profile by `node --cpu-prof` of seed 718 with thatch.
- **Variants.** The input of `bakeJoints()` was recorded once for each house and given to every copy.
- **Shaders.** `linkProgram` was wrapped to list every program that is linked after a change of the ivy.

## Measuring on a PC

`npm run perf` opens the showroom in a hidden Chrome or Edge on the real graphics card, builds three houses and prints about 40 lines. It takes about a minute and a half. The same text is written to `.perf/last.txt`, next to every number (`last.json`) and a picture of each view. Git ignores `.perf/`. The next run overwrites these files; `--save NAME` also keeps them under a name.

| Command | For |
|---|---|
| `npm run perf -- --save before` | keep the result under a name |
| `npm run perf -- --vs before` | also list what changed since then by more than the noise |
| `npm run perf -- --only build` | one part: `load`, `build`, `draw`, `paint` or `cpu` (the profile), or several with commas |
| `npm run perf -- --show cpu` | details of the last run without measuring: `load`, `build`, `draw`, `paint`, `cpu`, `textures` |
| `npm run perf:paint` | only the painted look: frames with the filter and without it, at 1080p, 1440p and 4K |
| `npm run perf -- --query a=b` | more for the address of the page, for switches in it |

**For each step:** save a result, change the code, run with `--vs`. The report warns when a house is built differently (triangles, or the values of its shade map). Then compare the pictures.

- **One comparison can be wrong.** Of two repeats on unchanged code, one reported nothing and the other called the stone house 10% slower. The cause is not known. Repeat the run before believing a change below about 15%. Do not compare *as played*: the GPU process took 5% of a core in one run and 14% in another.
- **complete** is the time until the house stands with its shade, **frozen** how long the page stood still. The script waits for the promise `ready` of the house, and says so if there is none.
- **Second visit** opens the page again in the same browser, once the textures are stored.
- **Stages** are timed by wrappers that the script adds to the modules on their way to the browser. If a function is renamed, the report says which stage is missing; update `STAGES` in `tools/perf-buildings.mjs`. The profile covers the main thread only, not workers.
- **house** under *Drawing* is the scene with the house minus the scene without it. **solid shader** is what stays of that against plain grey.
- **Painted look** compares the same view with the filter (`js/render/paint-filter.js`) and without it, in turns. The color grading of the biome is part of the filter here, and off without it. **extra** is the difference of the whole frame, **filter alone** the time of its own passes. Without a card, `npm run perf:paint -- --software` compares them on the processor, in one small size.
- **The test costs no more than the game.** It draws at the pace of the screen and does not wait for the card. Drawing as fast as possible loads the processor and gives other numbers: JavaScript took 0.3 to 0.8 ms per frame that way and 0.9 to 1.0 ms at the pace of the game.
- **Without a graphics card** the script draws by software, says so, and leaves the drawing out. That way has not been run to its end yet. Building in software loads all cores, so ask the owner before using `--software` on their PC.

### Results before the changes

PC: 24 December 2026, commit `034d6f7`, 1920 × 1080.

| | Container | PC |
|---|---|---|
| Processor, graphics card, browser | Xeon 2.3 GHz, none, Chrome 159 | Ryzen 7 7800X3D, RTX 5070, Chrome 159 |
| Seed 1: shell, inside | 1.7 s, 1.1 s | 1.3 s, 0.75 s |
| Seed 718 thatch: shell, inside | 2.4 s, 0.9 s | 1.8 s, 0.7 s |
| Seed 718 timber: shell, inside | 3.0 s, 1.0–1.2 s | 2.2 s, 0.7 s |
| Share of the shade in these | 94–98% | 97–99% |
| First load until the picture | not measured | 8.2 s in one block |
| Shared sheet | 4.8 s | 3.5 s |
| Shingles painted again | 0.7 s | 0.5 s |
| Shaders of the first load | not measured | 1.5 s for 31 programs |
| Shaders after a change of the ivy | not measured | 9–14 ms for 2 or 3 programs |
| Drawing: whole house, distant model | not measurable | 0.22 ms, 0.03 ms |
| Drawing: stone close by, beams close by | not measurable | 0.36 ms, 0.46 ms |
| Drawing: whole scene with a house | not measurable | 0.7–0.9 ms |
| Processor while playing, of one core | not measured | page 13–16%, GPU process 3–14%; differs more between runs than with and without the house |
