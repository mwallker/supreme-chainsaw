# Emberwake elemental VFX plan

Use the fire elemental's four-view painting as the style anchor. Carry its broad planes, hooked tips and cream-hot centers into the spell art. At combat zoom each family should read from silhouette alone. Reserve peak brightness for the instant and location of contact. The basalt in the concept sheet is a lighting study. Effects should illuminate the actual terrain.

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

Give shared `boom` events an optional visual variant at their sources in `js/sim/rules.js` and `js/sim/skills.js`. Preserve the generic fallback for older events and unrelated hits. Keep poison blasts green and Frost Nova distinct. Use the existing event radius for the footprint.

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
