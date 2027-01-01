# Emberwake elemental VFX plan

Use the fire elemental's four-view painting as the style anchor. Carry its broad planes, hooked tips and cream-hot centers into the spell art. At combat zoom each family should read from silhouette alone. Reserve peak brightness for the instant and location of contact. The basalt in the concept sheet is a lighting study. Effects should illuminate the actual terrain.

## Agent instructions

Open the [companion art sheet](elemental-vfx-reference.png) at full size before drawing or coding. This sheet was generated from the original concept for use in this repository. It supplies the visual target even when the original character painting and chat are unavailable. Keep the sheet in docs. Never sample its labels, scenery or painted lighting into a runtime sprite.

![Top row shows a lightning impact, fire blast and ice eruption. Bottom row shows a jumping arc, looping flame and creeping frost.](elemental-vfx-reference.png)

### Pick up one milestone

Read the numbered section for your assignment and the matching rows below. If assigned the whole plan, work in order. Start each milestone by running the existing scene and capturing the same view you will use for comparison. Reuse earlier work when present.

| Step | Files to create or extend | Finish when |
| --- | --- | --- |
| 1. Showroom | `vfx-showroom.html`, `js/vfx-showroom.js`, `js/render/vfx/index.js`, `js/render/renderer3d.js` | All eight demos play with current game visuals. Pause freezes lights, particles and surface animation together. Replay restores the same starting state. |
| 2. Lightning | `js/render/vfx/lightning.js`, ribbon and impact textures | The arc connects both endpoints from three camera angles. A paused frame shows a continuous core, separate colored planes and a lit contact surface. |
| 3. Fire | `js/render/vfx/fire.js`, flame, blast, smoke and ember textures | A projectile hit, an expanding blast and a persistent burn are distinguishable without labels. No visible jump at the burn loop boundary. |
| 4. Ice | `js/render/vfx/ice.js`, crystal detail and frost mask | The ray points toward the target, the nova leaves the caster visible and frost follows the frozen area through thaw. |
| 5. Review | Showroom and game captures, test results and asset notes | Complete the combat checks below and report any untested case. |

**Shared rendering contract.** Inspect `addFx`, `flashAt`, the fire light pool and surface updates in `js/render/renderer3d.js`. Extract the relevant handlers incrementally. Both entry points should call the same effect code with a scene, camera, terrain height sampler, light access and an elapsed-time clock. Keep sample events and playback controls in the showroom entry point. Drive playback from one clock so pausing and replaying work without pending timers. Release active effects on reset and reuse cached textures across replays.

Route `bolt` and `zap` to lightning. Use explicit optional visual tags for Firebolt (`proj`), Frost Ray (`beam`) and elemental `boom` events. Inspect callers in `js/gameplay/skills.js` and `js/gameplay/rules.js` before editing. Leave untagged projectiles, beams and blasts on the existing path. Read fire and ice coverage from current surface state. Never advance the simulation RNG for art.

### Match the reference

Use the following approximate color ramps from shadow to highlight. Keep three to five broad value shapes visible at gameplay scale. Use normal alpha blending for colored bodies and smoke. Limit additive blending to hot cores, sparks and brief glows. Check against pale terrain as well as dark rock.

| Family | Palette | Shape test |
| --- | --- | --- |
| Lightning | `#5729A5 → #9460F6 → #51CAFF → #FFF7E3` | Broken angles and thin forks. One dominant path survives when the glow is hidden. |
| Fire | `#962F25 → #EF5212 → #FFAD12 → #FFF2A5` | Hooked ribbons rise from a connected base. Blast lobes push sideways. Leave dark gaps between them. |
| Ice | `#24408D → #3379CC → #39CFEA → #C8FFF3` | Long asymmetric wedges with dark faces and sharp mint rims. Flat branching frost stays readable beneath units. |

Reject soft neon tubes, featureless glowing balls, photographic smoke, evenly scattered particle clouds and white highlights that erase the painted planes. Match shape first, then color, then light.

### Make the textures

Generate only the assets needed for the current milestone. Check for an image generation tool and existing approved assets first. Attach the companion sheet as a visual input when supported. For each row combine this common prompt, its family palette and the exact brief. Generate one asset per request. Save finished PNGs under `img/vfx/`.

> Paint a production game texture matching the indicated study in the attached reference. Use chunky hand-painted facets, crisp angular silhouettes, controlled highlights and clear negative space. Preserve the supplied palette. Isolate the artwork on true transparent alpha unless an opaque mask is specified. No scenery, characters, ground, cast shadows, typography, outlines, grid lines, glow halo or checkerboard. Keep the full silhouette inside its bounds.

| File | Final pixels | Asset brief |
| --- | --- | --- |
| `lightning-ribbon.png` | 1024 × 256 | Lower left. Straighten the arc into one horizontal band. Carry the warm white vein from left to right with matching ends. Break cyan and violet bevels into tapered planes. Leave clear space above and below. Geometry adds the bends. |
| `lightning-impact.png` | 512 × 512 | Upper left. Isolate the contact spark viewed from above. Compact white center with five uneven violet splinters and two tiny cyan chips. Omit the incoming bolt. |
| `flame.png` | 2048 × 2048 | Lower middle. 4×4 loop of two curling tongues sharing a fixed bottom-center base. Alternate their height, lean, pinch off a tip and return smoothly to the opening pose. |
| `blast.png` | 2048 × 2048 | Upper middle. 4×4 one-shot. Start with a low cream star, expand into three outward orange hooks, split the tips and dissipate. Fixed bottom-center origin. Leave smoke for a separate layer. |
| `smoke.png` | 1024 × 1024 | Upper middle. 4×4 one-shot of one compact plum-brown smoke curl. Roll upward, separate into two angular wisps and fade. Preserve flat shadow planes. |
| `embers.png` | 512 × 512 | Middle column. 2×2 atlas of four independent gold-orange chips. One diamond, one sliver, one hooked fragment and one split spark, each centered in its cell. |
| `crystal.png` | 512 × 512 | Upper right. One elongated triangular crystal face pointing up. Dark cobalt base, two diagonal turquoise planes and a thin mint edge. Map onto wedge geometry. |
| `frost-mask.png` | 1024 × 1024 | Lower right. Opaque grayscale growth map viewed from above. White central stem, light gray primary veins, darker fine fern tips and pure black empty space. No color or lighting. |

**Atlas production.** For sequences request 16 equal square cells in reading order, four across and four down, with consistent scale and pivot. Leave at least eight transparent pixels around each cell's artwork at export size. If the grid drifts, generate individual poses using the first good pose as reference and pack them into fixed cells. Inspect all cells in order. Check that the last flame frame leads into the first without duplicating it. If animation still wobbles, animate separate painted tongues or lobes on meshes with staggered motion. Document the changed layout and update the loader accordingly.

**Validation.** Verify dimensions, alpha and cell boundaries before loading. Preview over black, white and grass. Reject matte fringes, clipped tips, baked checkerboards and neighboring frames bleeding through at distance. Use sRGB for color PNGs and no color conversion for the mask. Reveal the mask from white toward dark gray, always excluding black. Record the prompt, reference, dimensions, layout and playback order in `img/vfx/README.md`.

**If tools are missing.** Reuse suitable existing art and continue with geometry, timing, controls and tests. Keep current visuals available for unfinished assets. Report missing filenames with their briefs and mark visual review pending. Never ship a placeholder as finished art or claim a reference comparison you could not perform.

### Tune playback and lighting

Use these as initial settings. Adjust after checking the scene at normal exposure. Keep the renderer's current light falloff and reuse its light budget. Avoid adding a light per spark or tile.

- **Lightning** — Start with the existing intensity of 4 and a lavender contact light. Peak immediately, drop sharply over 60 ms and use a weaker second pulse. Derive a narrow core mask from ribbon brightness.
- **Fire** — Start blast intensity at the current `10 + 6 × radius`. Fade the orange light quickly as smoke takes over. Run the flame loop at 16 frames per second. Advance blast frames 0–5 over the first 150 ms, then 6–15 through 500 ms. Play smoke from 150 to 800 ms.
- **Ice** — Start with a short mint pulse at intensity 2. Ease crystal growth out quickly and let the dark faces return before breakup. Reveal frost over roughly 400 ms and remove it when the surface changes.

## 1. Build a standalone VFX showroom

Create `vfx-showroom.html` at the project root. With `npm start` running, open `http://localhost:8080/vfx-showroom.html` directly. Give the page its own Three.js scene, camera and playback loop. Leave the game's `index.html` unchanged and skip game startup, saves and networking.

- **Play all by default.** Frame three labeled groups in one view. Show Lightning Lash and electrified water, Firebolt, explosion and sustained fire, then Frost Ray, Frost Nova and frozen ground. Run all groups continuously. Stagger recurring strikes and blasts so their flashes remain distinct. Loop the freeze and thaw cycle to show frost spreading.
- **Match the game.** Start with the existing effects and use the same render modules, textures, lighting settings and world scale as combat. Feed sample events into those modules from the showroom. Give each effect enough space for its full footprint and use simple targets for scale.
- **Inspect individual effects.** Allow pause, slow motion, replay, orbit and zoom. Selecting a label isolates that effect. “Show all” restores the overview and resumes every loop.

Before moving on, verify that a fresh page load starts every demo without a click. After each effect update, check repeated playback for leftover lights, particles or rising mesh counts.

## 2. Prototype Lightning Lash first

Capture the current cast against grass, rock and water at normal and far zoom. Replace the single jittering line in the Three.js renderer's `bolt` handler with a camera-facing ribbon from caster to target. Use the sheet's horizontal arc for the path and the vertical study for the contact flash.

- Paint a tapered core mask and a fractured edge strip. Keep the warm white center continuous, with cyan bevels and violet forks. Compare against the existing yellow shock icon before committing to the palette.
- Start with a 60 ms primary strike, a thinner second strike at 100 ms and a fade by 380 ms. Hold the bends between strikes so the shape survives at low frame rates.
- Pulse the existing flash light at contact. Add a short-lived ground glow on the local slope. Use thinner arcs for `zap` on affected surfaces, keeping the existing tile cap. Never imply a hit on an unaffected creature.

Review a gameplay clip and a paused frame before producing the remaining textures. Check whether the eye follows the caster to the correct target with glow disabled.

## 3. Separate explosions from sustained fire

Give shared `boom` events an optional visual variant at their sources in `js/gameplay/rules.js` and `js/gameplay/skills.js`. Preserve the generic fallback for older events and unrelated hits. Keep poison blasts green and Frost Nova distinct. Use the existing event radius for the footprint.

- **Explosion** — Paint a short sequence of a compressed star, outward curling lobes and broken smoke shapes. Flash at contact, reach full radius around 150 ms, then let embers rise and smoke clear by 800 ms. Stagger secondary debris during chain reactions while keeping damage cues immediate.
- **Burn** — Paint a seamless loop with two interleaving flame tongues, dark orange outer planes and a gold base. Vary phase and scale by cell. Cluster tall tongues inside burning patches and keep the perimeter low so feet and safe tiles remain visible. Reuse the fire light pool.
- **Firebolt** — Wrap a compact version of the burn around the projectile with a short tapered tail. Use a small hit spark on ordinary contact. Reserve the full blast for actual explosions.

## 4. Give ice and frost different lifetimes

- **Frost Ray** — Break the smooth beam into a narrow mint core with blue facets moving toward the target. End with a small shard fan.
- **Frost Nova** — Grow asymmetric crystal wedges outward to the one-metre radius in roughly 180 ms. Leave gaps around the caster, then fracture and fade the wedges by 650 ms.
- **Frozen surfaces** — Reveal branching rime across converted cells with a painted growth mask. Use world coordinates to connect neighboring patterns. Retain a matte blue edge until the ice disappears. Keep transient shards independent of persistent ice so dry ground never looks frozen after the cast.

## 5. Verify in combat

Keep animation local to `js/render/renderer3d.js` and supporting render modules. Share texture atlases, pool short-lived meshes and use local visual randomness. Preserve simulation timing, hit rolls and co-op results.

- Compare before and after at matching camera positions, including a rotated view on a slope. Check target outlines, damage numbers and movement previews throughout each effect.
- Test electrified pools, ignited oil, chained barrel and poison blasts, frozen water and blood, and thawing. Check both host and guest views.
- Profile repeated casts and overlapping hazards against the original scene. Check frame time, draw calls and texture and geometry counts after cleanup. Reduce smoke, sparks and secondary forks first if performance drops. Preserve impact silhouettes and hazard boundaries.
- Treat all timings as prototype values. Deliver a comparison clip for each family and a combined stress test before rollout.

### Handoff for each milestone

Run `npm test` from the repository root and check the browser console and network panel for errors. Record the browser, viewport and zoom. Compare renderer resource counts after warm-up and after 20 replay cycles at the same idle point. Investigate continued growth. Include a showroom overview, an isolated peak frame, a gameplay-scale capture and a short motion clip for the changed family in the review. List the changed files, checks run, missing assets and remaining differences from the sheet. If browser capture is unavailable, state which visual checks remain open.
