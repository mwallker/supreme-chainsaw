# Keeping the picture fast

Read this before you add or change anything that is drawn: a biome, scenery, a model, an effect or a material. The short rules are in [AGENTS.md](../AGENTS.md); here are the reasons, how to measure, and numbers to compare with. Houses and trees have their own notes: [building generator](BUILDINGS-PERFORMANCE.md), [trees](TREES.md#speed).

## Rules

### Draw calls

Every mesh in view is a call. If it casts a shadow, the campaign draws it a second time in every frame, into the shadow map.

- **Many of the same thing** (stones, plants, crystals): one call for each shape and level of detail, over the whole land and not for each chunk or cell. Use `sharedMesh` ([shared-mesh.js](../js/render/shared-mesh.js)), or `stoneField` ([stones.js](../js/render/vfx/stones.js)) for stones. What grows on the land goes through [meadow.js](../js/render/vfx/meadow.js), which then joins it, leaves out what is not in view and picks its detail: a kind needs shapes in `geometry()`, a material in `materials` and its places in the `extra` of a chunk. The Voidscar and the caverns hand over a list of `growths` for that.
- **A model of many parts:** build it from parts, then call `mergeParts` ([merge-parts.js](../js/render/models/merge-parts.js)). Everything in `models/creatures.js` and `models/objects.js` goes through it already. Plain Lambert and Basic materials that differ only in colour become one mesh; every other solid material adds one, and every see-through part stays a call. `tests/merge-parts.test.js` allows three solid meshes.
- **A fixed structure**, such as the mine of the caverns: write its boxes into one geometry with colours at the corners.
- **Vary colour, size and age by instance colour, vertex colour or uniform**, not by a new material.

### Triangles

- Draw only what is in view. A mesh that spans the land is always in view, so leave out single instances, as `eachSeen` (meadow.js) and `stoneField` do.
- Choose the detail by the size on the screen in pixels, not by distance or by the kind of thing, and let it switch back a little later than it switched, or it flickers (`plantLevel`, `stoneLevel`). `simplify` ([simplify.js](../js/render/simplify.js)) makes the coarser shapes.
- **What grows round a body with a status** (roots, thorns, the heap of mud) keeps its levels in one index over the same corners: hand the lists of triangles to `withLevels` ([detail.js](../js/render/vfx/status/detail.js)), and bodies.js picks one by size. Wind all triangles outwards and give a leaf a back of its own, so that the insides of tubes are never drawn: with `DoubleSide` they cost a third of the time of the roots.
- **A mesh over a whole large map**, such as the ground of the playground or the ceiling of the caverns, goes through `groundPieces` ([ground.js](../js/render/ground.js)): squares of 24 m, of which only those in view are drawn. They share the points and the material.
- Leave out faces that nobody can see, such as the underside of a stone. Let flat ground have large triangles.
- Look at it with **Triangles** checked in the showroom. A dense patch in the distance is a mistake even where it costs no time on a fast card.

### Light and shadow

- **What never moves is worked out once.** The shadows of cliffs, large stones, houses and trees lie in one map of the land ([sun-shade.js](../js/render/vfx/sun-shade.js)), which everything reads that can lie in the shade. It is drawn again only when something is built, felled or burnt down (`touch()`), and the live shadow map is left to creatures, objects and a house that is open: over the hill of the Greenwood a moving camera takes 49 calls and 222,000 triangles instead of 89 and 389,000. Shadows of plants have a map of their own (`plantShadows`, drawn through `drawOnce`), and so does the light of the crystals (`caveGlow` in [caverns.js](../js/render/vfx/caverns.js)). The ground then reads one texture, however many sources there are.
- **The shade between things is baked too**, for every biome of the playground but the Empty one. [sky-shade.js](../js/render/vfx/sky-shade.js) (`r.skyShade`) works out how much of the sky each place sees and dims only the light of the sky with it. Materials look it up by their place in the world, through `seesSky(material, r.skyShade, way)`.
  - What stands still and hides the sky hands its shape over in a `blockers(to)`, see `eachBlocker` in the renderer. When it comes or goes, call `r.skyShade.touch()`, before its shape is freed: the whole land is then baked again, a few directions a frame. Never call it for what moves.
  - What casts this shade must not take its light from the ground at its own foot, which it covers itself: only plants use `SKY_WAY.PLANT`, and crystals and dripstone look around them as stones do.
  - A bake draws the land 64 times in 16 frames, or in 4 behind the loading screen, and takes about 15 to 40 ms of the script in all. Its shaders compile in the background first: without that the first bake stood still for 2.6 s.
  - In use it adds no draw calls and no triangles. On an RTX 5070 at 2560 by 1440 a frame took 1.56 ms instead of 1.49 ms near the cottage, and 1.41 ms instead of 1.35 ms zoomed out. The other biomes that were measured cost 0.1 ms or less. The two textures take about 26 MB.
  - The dark patch at the foot of a trunk lies in the same map of the ground, so it follows the land and costs no draw call. It dims the sun too. A tree hands it over with `to.foot(x, z, thick)`.
- **Add no lights to the scene.** Every lit pixel pays for every light, and another number of lights compiles all materials again. Fires and lamps take turns in the pool of the renderer (`lights` in [renderer3d.js](../js/render/renderer3d.js)). A model that shines says so with `glow` (creatures) or `userData.glow` (objects). When the storm giant still had a lamp of its own, its arrival stopped the game for more than two seconds.
- Set `castShadow` only on what moves or changes, and on a simple shape where there is one.

### Every frame

- Do nothing while nothing changes. The land compares the camera matrix with the last one and leaves all buffers as they are while it stands still.
- Make no objects, arrays or closures in code that runs every frame. Keep one `Vector3` outside and use it again.
- Send only what changed to the card: `addUpdateRange` with the number of instances in use.
- **Spread out what comes for many at once.** A shower wets everybody in the same frame. `hold()` in [bodies.js](../js/render/vfx/status/bodies.js) dresses bodies for about 4 ms a frame (`BUDGET`) and goes on in the next one; roots on 19 creatures used to stop the picture for 0.19 s.
- **Nothing is animated further than 40 real metres, 26.7 units, from the point that the camera looks at.** [stillness.js](../js/render/stillness.js) says how far and has `isStill(r, x, z)` for the script; a shader with `gusts` ([wind.glsl.js](../js/render/shaders/wind.glsl.js)) asks `stirAt(place)` and leaves out the work where it is 0, and one with a time of its own asks `clockAt(place)` ([stillness.glsl.js](../js/render/shaders/stillness.glsl.js)). Whatever new thing moves has to ask one of them. Only its time stops: flames, particles and smoke stay in the picture and must not vanish. States still change out there: a creature walks, falls and loses its statuses, but it has no motion of its own. Water, lava, embers in the ground and light that pulses in crystals go on, since a border would show on them.
- Move things in the shader, by a time uniform (`r.waterTime`, wind), not by writing matrices.

### Shaders and pixels

- A shader that covers the screen (ground, water, fog) counts for more than any number of small meshes. Each texture read and each noise function in it is paid for by every pixel. Bake noise into a tile, as `murkMap` does.
- See-through layers near the camera cost their whole area, one after the other. Keep them few and small.
- A material with `onBeforeCompile` needs a `customProgramCacheKey` that names everything which changes the code, and nothing else. A missing part draws with the wrong shader; a seed or colour in the key compiles a new one for each. Values belong in uniforms.

### Loading, small devices and cleaning up

- **`r.warm()` is only half of it.** The driver of the graphics card compiles each shader again after the browser says that it is ready, and whoever draws with it first waits for that: 0.1 to 0.5 s. Leave about half the time that `warm()` took, and at least 0.3 s, before the first use, and nobody waits. `#want()` in [bodies.js](../js/render/vfx/status/bodies.js) does so.
- **Prepare what can happen in a fight when the level begins.** All statuses share one shader, in which each piece runs only where its status is (`if (k_wet > 0.0)`). With a shader for each, every combination would be another one to compile. A page that brings creatures in later names them in `r.bodies.cast`: the slime alone, with a material of its own, froze the playground for 0.2 s.
- Compile before the first frame with `r.warm(object)`. Large worlds grow by a few chunks a frame (`budget` in meadow.js), and slow painting goes to a worker.
- **A new map loads behind the loading screen** ([loading-screen.js](../js/ui/loading-screen.js)), on every page that mounts it. The renderer builds the world in steps (`buildWorld()`), and [world-loader.js](../js/render/world-loader.js) runs them within a budget of 12 ms a frame: the ground, the houses and the objects near the player first, then `warm()`, and only then the first picture. The screen goes once the houses within 60 m, the trees, the effects and the grass in view stand and ten frames in a row were short; a slow frame starts the count again. Something new that is made when a map begins goes into a step or a `wait()` there, not into the first frame. A page that builds its world at once, as the playground does, calls `cover()` first.
- `r.lowPower` is true on phones. Give it fewer instances, smaller maps and simpler shaders.
- Whatever makes a geometry, material, texture or render target frees it in `dispose()`. An `InstancedMesh` has a `dispose()` of its own as well.
- Give each mesh, or a parent of it, a name `Group/thing` with `named()` ([named.js](../js/render/named.js)). What has none appears under **Other** in the performance panel.

## Why is it slow?

The panel (F3) says what keeps frames from being shorter, under **Limited by**:

| Limited by | Meaning |
|---|---|
| `screen, 60 Hz` | Nothing. Frames are as short as this screen allows. The number is the fastest pace seen: less than your screen has means that something is slow all the time. |
| `CPU (creatures)` | The script, and the stage that takes most of it. |
| `GPU` | The card: pixels, shaders and triangles. With the list open it also says which part. |
| `work outside of the frame` | Neither. The page or the browser does something between the frames. |
| `GPU or other work` | This browser cannot time the card. |

The graph shows the last 240 frames; point at one to read it. Click the line to see the time of each stage, and the last eight slow frames with what happened in them: work such as `World built`, new shaders and what was drawn with them, data sent to the card, scripts and page layouts between the frames.

- A new stage in the renderer: call `frameCost.stage(STAGE.X)` where it begins ([frame-cost.js](../js/render/frame-cost.js)).
- Work that is done now and then and may take more than a few milliseconds: `const from = frameCost.mark()` before it and `frameCost.did('What was done', from)` after it. Then a slow frame says its name.
- Both cost nothing without the panel. Never start a GPU timer of your own inside a frame.

**Overdraw**, the last line, colours the picture by the number of layers that are drawn at each pixel, and says how many there are on average. The colours always mean the same, so pictures from before and after a change can be compared. With it, `Picture` says how many pixels there are to fill.

- It shows layers and not time: one layer of water costs far more than one of smoke. It leaves out the shadow map, the painted look, the smoothing, and what the smoothed edges of triangles cost on top.
- The clear parts of a leaf or a spark count, since the shader runs for them too. Leaves of the same mesh that hide each other all count, which is the most it can be.
- See-through things that cover much of the picture are what to look for, and solid things that are drawn before what hides them.
- The scene is drawn a second time for it. While it is on, the times of the panel are too long; draw calls and triangles stay right.

What it cannot tell: garbage collection, which browsers do not report, and which mesh the data for the card belongs to. `Cause not seen` means that no clock of ours saw the time go. It may be that, the driver, or a script too short for the browser to report (a frame under 50 ms). While the page computes, the card waits and its clock runs on, so the panel blames the card only when it took clearly longer than the script.

## Measure before and after

1. **Count first.** Run `npm run dev` and open `http://localhost:8080/vfx-showroom.html?biome=ID&view=PLACE`. Click **Draw calls** in the panel to see which group they come from. A script can read `document.querySelector('#performance').textContent` two seconds after loading; [stress.mjs](../tools/stress.mjs) shows how to start Chrome on the real card. Note calls and triangles at the same place, zoom and window size, before the change and after it.
2. **Then the campaign,** for whatever appears there; the Voidscar, Old Town and the caverns do not. The showroom draws the shadow map only on demand, so it says 0 for shadows, while in the campaign every caster costs a call in each frame. Open `http://localhost:8080/`, choose New campaign, Solo, a hero and start: the same panel is there, and `window.__game.renderer` is the renderer. That is the first level. For another one, a test page can give a `Renderer` the `map`, `state` and `index` of `new Game({level: 2, headless: true})` ([game.js](../js/gameplay/game.js)); [gl-leak.html](../tools/gl-leak.html) shows how such a page is set up.
3. **Then time,** if the counts or the shaders changed much. `npm run stress` measures grass, trees and houses under full load, `npm run perf -- --only draw` the houses. Neither shows the other biomes.
4. **Compare pictures** from before and after at full size, in every biome that the change touches. Faster and visibly worse is not done.
5. Run `npm test`, then `npm run test:gl`, not both at once: the simulation test has a time limit. `test:gl` finds what effects and models leave behind, but it does not change biomes. For a new biome, switch to it and back to **Empty** six times. `renderer.info.memory` (geometries and textures) must be the same after each round, and the GPU memory in the panel must not keep climbing; 1 MB more or less is normal. It draws on the graphics card and keeps to two cores on Windows; `SOFTWARE=1`, for a machine without a card, draws on the processor.
6. **Look for freezes with new shaders.** The driver keeps what it has compiled on the disk, also after the browser is closed, so the second run is always fast. Put a random constant into the shader before each run, and look at the longest frame, not at the average.

Say in the commit or the report what the counts were before and after.

### What misleads

- **A `biome` that does not exist shows the Greenwood** without a word. The ids are in [biome-profiles.js](../js/render/vfx/biome-profiles.js): the Voidscar is `void`, Old Town is `city`.
- **The GPU time of the panel is not the cost of the scene.** A card with little to do lowers its clock: the panel says 3.7 ms where the same frame takes 1.5 ms under full load. Compare times only under the same load, in turns, several times.
- **Hiding a thing does not tell what it costs,** since what was behind it is drawn instead. Compare whole scenes.
- **The showroom always has an effect in it.** From under the ceiling of the caverns the fire takes about 0.9 of 2.2 ms.
- **The owner's card is fast** (RTX 5070). A frame that looks free there can be slow elsewhere, so counts matter even if the time does not move. No weak card has been measured.

## Numbers to compare with

Measured on 26 December 2026 in the showroom at 2560 by 1440, with the scattered fire that it starts with. These are references, not limits: a new biome should be of this order, or have a reason.

| Biome (`view`) | Draw calls | Triangles |
|---|---|---|
| Greenwood (`shore`) | 47 | 141,000 |
| Marsh (`shore`) | 42 | 196,000 |
| Barrow (`shore`) | 39 | 93,000 |
| Ashlands (`shore`) | 37 | 117,000 |
| Dunes (`shore`) | 38 | 78,000 |
| Voidscar (`shore`) | 48 | 107,000 |
| Old Town (`stage`) | 19 | 29,000 |
| Crystal Caverns (`hall`) | 37 | 92,000 |
| Crystal Caverns (`inside`) | 32 | 106,000 |

A frame takes 0.3 to 0.6 ms of the processor in all of them. Under full load the card needs 1.5 ms for the Greenwood and for the hall of the caverns, 1.4 ms for the Voidscar, and 2.2 ms for `inside`, or about 1.3 ms with the fire hidden (measured before the stalactites had levels of detail). Changing to the Greenwood or the caverns again stops the page for 0.16 to 0.2 s.

These numbers are from before the biomes became three times as wide and deep. What that changed, on 28 December 2026 with a software renderer, without a fire and with all trees grown (the other rows of the table were not measured again):

| Greenwood | Draw calls | Triangles |
|---|---|---|
| `shore`, before | 54 | 171,000 |
| `shore`, now | 68 | 261,000 |
| `stage` zoomed out to .3, before | 50 | 85,000 |
| `stage` zoomed out to .3, now | 76 | 448,000 |

Rifts, sinkholes and bluffs take 32 to 57 calls and 43,000 to 240,000 triangles. Zoomed out, most of the triangles are ground: its pieces have no coarser levels of detail.

The busiest view of each campaign level, at the same date: 39 to 118 calls for the picture and 38 to 66 for shadows.

The passes over the finished picture, on the graphics card (29 December 2026, Frozen Barrow with a fire, median of about 250 frames):

| | 1920 × 1080 | 3840 × 2160 |
|---|---|---|
| Color grading alone, one draw call | 0.05 ms | 0.20 ms |
| Painted look alone | 0.27 ms | 1.11 ms |
| Both, without a further draw call | 0.28 ms | 1.14 ms |

## Known exceptions

Do not copy these.

- **The walking grid** of the playground is one mesh for the whole map, about 200,000 triangles while its panel shows all of the ground.
- **The mine of the caverns** casts a live shadow though it never moves.
- **Shadow shapes of trees** are sent to the picture too, as calls without triangles.
- **Rocks that are game objects** in the campaign cast live shadows, with 320 triangles each.
