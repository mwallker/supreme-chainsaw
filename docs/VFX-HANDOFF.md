# Emberwake elemental VFX handover

Continue on **`playground`**. It contains both implementation commits.

| Commit | What it introduced |
| --- | --- |
| `2647aaa` | Volumetric fire, lightning, settings and the standalone showroom. This is the earlier `codex/elemental-vfx` snapshot. |
| `9dbcc51` | Sharp lightning bends, flying sparks, connected water discharges and animated charged surfaces. |

The [original brief](https://github.com/mwallker/supreme-chainsaw/blob/docs/elemental-vfx/docs/ELEMENTAL-VFX.md) and [art sheet](https://github.com/mwallker/supreme-chainsaw/blob/docs/elemental-vfx/docs/elemental-vfx-reference.png) live on `docs/elemental-vfx`. Use the sheet for shape and color. The fire implementation has moved beyond the brief's sprite atlas. Flat flames were immediately visible from the elevated camera, and solid bending meshes looked like tentacles.

## Start in the test room

From the repository root, run `python3 -m http.server 8080` and open [vfx-showroom.html](http://localhost:8080/vfx-showroom.html). Use this room for visual iteration. It runs the game renderer with a small synthetic map and no campaign, saves or network session.

- Check **Gameplay** at zoom 1 first. Compare **Low** and **Overhead** at 2.2, the closest game zoom. Higher zoom is for inspection. Use Orbit or middle-drag to check depth.
- Pause, then press Replay to freeze the first frame of a strike. Change the angle or lighting while paused. Resume to check the second pulse and fading sparks.
- Open **Visual effects**. Reset sliders restores the eight room sliders. Select **Pale gold** separately to restore the palette. Compare changes on the same paused frame.

The room and campaign share rendering code. Changes to shaders or the renderer can affect both. Keep experimental defaults in the showroom until the user asks to promote them.

| Setting | Showroom | Campaign |
| --- | --- | --- |
| Browser storage | `emberwake.showroom.v1` and `emberwake.showroom.v1.palette` | `emberwake.vfx.v1` |
| Fire colors | Pale gold by default, four presets and custom edge, flame, core and light colors | Original orange shader defaults |
| Master intensity and light range | Both default to 100% | No master sliders |
| Shared sliders | Density 62%, brightness 79%, fire light 75%, burning ground 90%, lightning glow 85%, flash 80% | Same initial values, saved independently |

## Where to make changes

- **Fire** — [fire.js](../js/render/vfx/fire.js) samples moving density through instanced volumes. The shader takes 14 samples per ray or 8 in low-power mode. Embers share the draw. Animated cracks use world coordinates and the active surface mask. They clear with the fire.
- **Intensity** — `applyIntensity` in the [showroom](../vfx-showroom.html) composes the saved controls each frame. `Renderer.updateFlames` scales height around each root. At 0% only the coal bed remains. At 100% height is unchanged. At 200% height reaches 1.33 times normal. Keep the footprint fixed and avoid stretching tall flames.
- **Lightning** — [lightning.js](../js/render/vfx/lightning.js) builds view-facing ribbons with shared joins and a continuous centerline. Overlapping rounded caps produced bright blobs. Keep the endpoints locked during the second pulse. Sparks share the strike clock and are released with their parent.
- **Water** — [electric-water.js](../js/render/vfx/electric-water.js) connects neighboring cells in flood order. The first tile is the impact point. The showroom sorts by distance to reproduce that ordering. The transient discharge uses up to 30 tiles. Moving cyan highlights cover the full charged footprint until the simulation clears it. Shallow water already has a base layer, so drawing another water decal exposes the hex boundary.
- **Integration** — [renderer3d.js](../js/render/renderer3d.js) handles `bolt` for 420 ms and `zap` for 500 ms. Pass the showroom clock to `addFx` so pause and replay remain deterministic. Keep visual randomness separate from simulation RNG. [settings.js](../js/render/vfx/settings.js) defines the sliders and storage.

## Verification and next work

At `9dbcc51`, `npm test` passed 44/44 simulation checks. These tests do not evaluate graphics. In headless Chromium, the charged-water scene returned to 20 geometries and 2 textures after 20 replays, and switching scenes cleared the charged layer. Compare counts at the same idle point after warm-up. Absolute counts may vary by environment.

For a visual regression pass, check a single flame, a patch, a burning bandit, a slope and a large patch. Then watch Lightning Lash and Electrified water in daylight and at night. Check that the bolt reaches the surface, ripples spread from contact, and the charged area remains readable after the bolt fades.

- Close-up fire can show sampling bands. Profile large burns on mobile hardware before increasing the sample count. Mobile frame rate and multiplayer visual parity remain unverified.
- The latest water revision is available for review. Keep it open for user feedback.
- The original request also covered explosions, Firebolt, ice and frost. Those still use the existing game visuals. Add isolated showroom scenes before changing them. The generic `boom` handler also serves Frost Nova, poison and other impacts, so distinguish the intended effect at its source and retain a fallback for existing events.
