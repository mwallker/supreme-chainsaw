# Emberwake elemental VFX handover

For the painted meadow, fire and related effects, start with the [illustrated visual style guide](VISUAL-STYLE.md). The history below covers earlier showroom work.

| Commit | What it introduced |
| --- | --- |
| `2647aaa` | Volumetric fire, lightning, settings and the standalone showroom. This is the earlier `codex/elemental-vfx` snapshot. |
| `9dbcc51` | Sharp lightning bends, flying sparks, connected water discharges and animated charged surfaces. |

The [original brief](https://github.com/mwallker/supreme-chainsaw/blob/docs/elemental-vfx/docs/ELEMENTAL-VFX.md) and [art sheet](https://github.com/mwallker/supreme-chainsaw/blob/docs/elemental-vfx/docs/elemental-vfx-reference.png) live on `docs/elemental-vfx`. Use the sheet for shape and color. The fire implementation has moved beyond the brief's sprite atlas. Flat flames were immediately visible from the elevated camera, and solid bending meshes looked like tentacles.

## Start in the test room

From the repository root, run `python3 -m http.server 8080` and open [vfx-showroom.html](http://localhost:8080/vfx-showroom.html). Use this room for visual iteration. It runs the game renderer with a small synthetic map and no campaign, saves or network session.

- Pick a biome at the top and an effect on the left. They are independent: `setBiome` builds the ground and `setEffect` only places surfaces, creatures or objects on the shared `stage` ([biomes.js](../js/render/vfx/biomes.js)), which every biome keeps flat, dry and clear. Add new effects to the `sections` table in the [showroom](../vfx-showroom.html). Judge an effect in **Empty** ([empty.js](../js/render/vfx/empty.js)) first, then against the biomes.
- Check **Gameplay** at zoom 1 first. Compare **Low** and **Overhead** at 2.2. The game zooms from .3 to 4 (`zoomTo` in [hud.js](../js/ui/hud.js)), the showroom from .2 to 12. Use Orbit or middle-drag to check depth.
- Pause, then press Replay to freeze the first frame of a strike. Change the angle or lighting while paused. Resume to check the second pulse and fading sparks.
- Open **Effect settings**. Reset sliders restores the room slider defaults. Select **Hearthfire** separately to restore the palette. Compare changes on the same paused frame.

The room and campaign share rendering code. Changes to shaders or the renderer can affect both. Keep experimental defaults in the showroom until the user asks to promote them.

| Setting | Showroom | Campaign |
| --- | --- | --- |
| Browser storage | `emberwake.showroom.v1` and `emberwake.showroom.v1.palette` | `emberwake.vfx.v1` |
| Fire colors | Hearthfire by default, five presets and custom edge, flame, core and light colors | Original orange shader defaults |
| Master intensity and light range | Both default to 100% | No master sliders |
| Shared sliders | Density 62%, brightness 79%, fire light 75%, burning ground 90%, lightning glow 85%, flash 80% | Same initial values, saved independently |

## Where to make changes

- **Fire** — [fire.js](../js/render/vfx/fire.js) samples moving density through instanced volumes. The shader scales the sample count with distance and uses fewer samples for ground fire and reduced graphics. The showroom enables `PAINTED_FIRE` on both the volumes and coal bed. Ground flames sample a shared rising field across tiles, while carried flames sample in local space. Embers share the draw. Animated cracks use world coordinates and the active surface mask. They clear with the fire.
- **Intensity** — `applyIntensity` in the [showroom](../vfx-showroom.html) composes the saved controls each frame. `Renderer.updateFlames` scales height around each root. At 0% only the coal bed remains. At 100% height is unchanged. At 200% height reaches 1.33 times normal. Keep the footprint fixed and avoid stretching tall flames.
- **Lightning** — [lightning.js](../js/render/vfx/lightning.js) builds view-facing ribbons with shared joins and a continuous centerline. Overlapping rounded caps produced bright blobs. Keep the endpoints locked during the second pulse. Sparks share the strike clock and are released with their parent.
- **Water** — [electric-water.js](../js/render/vfx/electric-water.js) connects neighboring cells in flood order. The first tile is the impact point. The showroom sorts by distance to reproduce that ordering. The transient discharge uses up to 30 tiles. Moving cyan highlights cover the full charged footprint until the simulation clears it. Shallow water already has a base layer, so drawing another water decal exposes the hex boundary.
- **Wind** — [wind.js](../js/render/vfx/wind.js) holds one wind for the scene. The trees and the plants of the [meadow](../js/render/vfx/meadow.js), which also dresses the campaign, share it, so a gust reaches them together. `Renderer.frame` drives it with `windAt(state)`, so weather and the Gust skill show in the grass; the showroom sets `r.wind` from *Wind strength* and *Wind from* in its biome settings instead. Choosing a weather sets the strength that goes with it: 100% is a breeze, 200% a gale. In the campaign `windAt` also decides how fire spreads and arrows fly, so there it is not a setting. Its clock stops with Pause but does not start again with Replay. The shadows of the plants on the ground are baked and stay still.
- **Integration** — [renderer3d.js](../js/render/renderer3d.js) handles `bolt` for 420 ms and `zap` for 500 ms. Pass the showroom clock to `addFx` so pause and replay remain deterministic. Keep visual randomness separate from simulation RNG. [settings.js](../js/render/vfx/settings.js) defines the sliders and storage.

## Verification and next work

At `9dbcc51`, `npm test` passed 44/44 simulation checks. These tests do not evaluate graphics. In headless Chromium, the charged-water scene returned to 20 geometries and 2 textures after 20 replays, and switching scenes cleared the charged layer. Compare counts at the same idle point after warm-up. Absolute counts may vary by environment.

For a visual regression pass, check a single flame, a patch, a burning bandit, a large fire, and a patch with **Ground** set to Slope. Then watch Lightning Lash and Electrified water in daylight and at night. Check that the bolt reaches the surface, ripples spread from contact, and the charged area remains readable after the bolt fades.

- Close-up fire can show sampling bands. Profile large burns on mobile hardware before increasing the sample count. Mobile frame rate and multiplayer visual parity remain unverified.
- Review the transition examples and terrain with the user at gameplay and close-up scales.
- Frost and ice now have dedicated showroom scenes and shaders. The generic `boom` handler also serves Frost Nova, poison and other impacts. Distinguish an intended effect at its source and retain a fallback for existing events.


## Current status and next steps

**Scattered fire** in **Greenwood Road** combines the painted terrain and flames. Check your current branch and working tree before editing. Root [AGENTS.md](../AGENTS.md) requires relevant checks and fresh approval before each commit or push.

The **Surface effects** panel contains three transitions.

- **Water → Ice · Freeze** grows a fractured ice sheet from a movable point.
- **Dry ground → Water · Rain** grows staggered, seeded spots into a puddle. The final surface is light and still. The earlier dark, flowing appearance was deliberately removed.
- **Oil → Fire · Ignition** consumes the oil from a movable point. Burning ground, flames and light follow the front.

All examples share duration, noise strength, noise size and edge softness. Point transitions expose origin X and Z. Rain exposes spot count and seed. The sliders persist under `emberwake.showroom.v1.transition`. An optional tileable image supplies the noise red channel for the current browser session. The preview slider pauses and scrubs, and Replay returns to the beginning. Fire palette and intensity controls remain available during ignition.

[transitions.js](../js/render/vfx/transitions.js) defines the examples and bakes the deterministic arrival field. [transition-preview.js](../js/render/vfx/transition-preview.js) owns the shared controls, noise texture and masks, the still puddle material, and ignition preview. `Renderer.updateFlames` uses the preview's optional `flameGrowth` callback to scale flames and lights. The showroom constructs destination surface tiles in [vfx-showroom.html](../vfx-showroom.html). These shader demonstrations stay in the showroom. The game has its own per-cell versions of freeze, rain and ignition, driven by simulation changes (see [surface-transitions.js](../js/render/vfx/surface-transitions.js) and `startTransitions` in the renderer). While a demo is selected the showroom sets `r.liveTransitions = false`, and `r.resetSurfaceHistory()` runs on every effect change so switching effects is not animated. The live versions fade whole cells, so they have no noise edge or sub-cell spots. The arrival field currently uses a circular normalized footprint and the examples use a fixed radius of four hex steps. Additional state pairs or gameplay integration need explicit work.

[meadow.js](../js/render/vfx/meadow.js) dresses the showroom with textured soil, stones, flowers and dense instanced grass. Deselect the effect to see a biome's bank up close. The center clearing keeps effects visible. Every plant has three levels of detail, chosen by how many pixels wide its leaves are: a tuft of grass has 84, 18 or 9 triangles. Further away it has fewer leaves, but those that are left keep their places, and they get wider so that a tuft stays as full and as dark. Grass and herbs also get sparser with the distance from the camera, and with nothing else, on any ground: all of them stand up to 4 m, half at 8 m, 8% at 14 m, the lower edge of the battle view, and none beyond 22 m, where the painted ground is enough (`SPARSE` and `turfDensity`; the campaign takes the same numbers). A slower fall does not show, because tufts hide each other at a flat angle: judge it by how much of the screen they cover, not by their number. **All grass up to** and **No grass beyond** in Biome settings change it, **Thin out with distance** switches it off to compare, and the lines below say how many tufts go to the graphics card and what is left at the top, in the middle and at the bottom of the screen. Flowers and tall plants, such as reeds, all stay. The shader of the plants shrinks each tuft on its own, so none pops up and the chunks have no edges, and `turfCount` keeps those that are gone from being drawn. All chunks share one draw call for each kind of plant and level of detail: a chunk keeps its plants as plain data, and [shared-mesh.js](../js/render/shared-mesh.js) copies those in view into one buffer, only when they have changed. It knows nothing of plants, so other things that share a shape and a material can use it as well. The land takes 30 to 40 calls at any zoom, about half of them for stones, whose shapes differ. The map of their shadows always holds all plants in full, and which one each shadow belongs to, so that the shadow goes when the plant does. On turf half of it stays, or the meadow would get much lighter as the camera moves away. Reduced graphics uses fewer plants. A stone has at most 300 triangles close by and 180, 70, 30, 14 or 4 further away, chosen by its size in pixels ([stones.js](../js/render/vfx/stones.js)). [simplify.js](../js/render/simplify.js) takes them from flat places first, so edges and corners stay. The shadows of large stones are baked too: [rock-shadows.js](../js/render/vfx/rock-shadows.js) draws a map of how high the rock is that keeps the sun out of each place, and the ground, the water, plants and stones look up in it. Creatures and objects do not get darker in the shadow of these stones. The rocks that are game objects, and those of buildings, still use the live shadow map. The campaign has the same painter, so check a change in both.

Next, review the grass and transitions in motion with the user before choosing further visual changes. If extending the system to gameplay, identify the simulation events, the affected tile footprint and how simultaneous or interrupted transitions should behave. Check replay, pause, scene switching, day and night, custom noise, and performance on target hardware. Other state pairs (thaw, burnt out, steam) still swap instantly and need their own entries in `classify`.

Run `npm run test:gl` (about 40 s, needs Chrome, Chromium or Edge; skips itself otherwise) to cycle every effect through the game renderer in headless Chrome and fail if geometries, textures, shader programs, scene children or live fx grow between cycles. `GL_SELFTEST_LEAK=1` adds a deliberate leak and must make it fail. Run `npm test` for simulation and transition checks. These tests do not validate appearance or GPU performance. Previous Chromium checks covered transition replay and switching, and standard and reduced showroom rendering. The latest grass density has only been inspected in those desktop rendering modes, not profiled on mobile hardware. Capture video when motion matters and inspect the scene at gameplay, low and overhead angles.
