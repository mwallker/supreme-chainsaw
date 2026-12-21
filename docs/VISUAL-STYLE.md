# Painting Emberwake in 3D

A practical guide to terrain, props and visual effects • VFX playground

![Three broken lines of flame on a worn path with olive grass, cream flowers and lupines.](visual-style/meadow-fire.jpg)

**Start with what the player must see.** In this frame you can trace the path, point to three separate burns and still see the ground between them. The dark coals connect the flame tips. Most of the grass sits quietly around the action. That order of importance carries over to every biome and spell.

### Choose a route

| If you are working on… | Start here | Try this first |
|---|---|---|
| Your first visual change | 01–02 | Recreate the reference view and describe three shapes. |
| Ground, plants or props | 03–05 | Add five stones beside the path in exercise A. |
| Fire, water or other surfaces | 06–09 | Compare the fire tips, then break up a poison rim in exercise B. |
| Spells, weather or character effects | 10–11 | Draw the first, strongest and last frame. |
| A review or a bug | 12–13 | Find the visible symptom and run the matching check. |

The examples use the **Meadow** and **Meadow fire** showroom scenes. The two practice edits are temporary. Their screenshots show what you should get if you try them. The campaign has separate terrain and fire defaults.

## 01 • Set up a fair comparison

### Open the playground

1. Open a terminal in the folder containing `package.json` and `vfx-showroom.html`. If this project is already running, use its existing port and skip the next step.
2. With Node.js installed, run `node tools/dev-server.mjs 3000`. Leave the terminal open. If the port is busy, choose another free one and use that number in the address.
3. Open [the local showroom](http://localhost:3000/vfx-showroom.html) in a browser. Opening the HTML file directly from disk prevents the modules from loading. In a hosted preview, append `/vfx-showroom.html` to the preview origin.
4. Choose **Fire → Meadow fire** in the left list. Open **Visual effects**, click **Reset sliders**, then select **Hearthfire**. The palette persists independently. A previous blue flame can survive a slider reset.
5. Choose **Three-quarter**, set **Zoom** to **2.2** and leave speed at **1×**. If the lighting button says **Day**, click it. The button names the action. In daylight it says **Night**.
6. Stop Orbit, click **Pause**, then **Replay**. Replay returns the effect clock and yaw to the start. Check the angle, zoom and lighting separately. Click **Play** to watch the motion.

### Save a baseline

Take one screenshot here and one at **Gameplay, zoom 1**. Use the same window size each time. This guide uses a 1280 × 720 canvas. Collapse the settings panel if it covers the subject. Screenshots here omit the controls. Animated examples can show different moments in the same cycle.

| Control | What to use it for |
|---|---|
| World → Meadow | Check the ground without fire. The camera moves to the flower bank. |
| Fire → Single flame, Patch, Large patch | Separate a shape problem from a problem that appears when many volumes overlap. |
| Low, Overhead, Orbit | Find floating roots, flat cards, hidden gaps and moving ground textures. You can orbit while paused. |
| 0.25×, then 1× | Inspect a short event, then judge its actual speed. Use the Preview slider for transition scenes. |

**Find the files.** Start in the repository root. The showroom HTML lives there. Look for effect modules such as `fire.js` in `js/render/vfx/` and the shared renderer in `js/render/renderer3d.js`. These instructions use the painted meadow branch, `codex/meadow-fire-vfx`.

**Before editing**, run `git status --short`. Record existing changes. Work in a separate branch or use your editor’s local history. Undo only your own practice blocks when finished.

## 02 • Turn a reference into decisions

### Write four short answers

Look at the image small enough that you cannot count individual blades. Cover the interface with your hand. Write down what you see first, what lies underneath it, where the edge changes, and what stays quiet.

| Question | Meadow fire | Example for a frozen ford |
|---|---|---|
| What must a player identify immediately? | Three burning areas with gaps. | One continuous patch of slippery ice. |
| What gives it weight? | Dark ash under the hot centers. | A cool dark bed visible through the sheet. |
| Where does the shape change? | Thin, uneven forks rising from a wider base. | Broken frost along the bank, a few deep cracks. |
| Where can the eye rest? | Brown path and olive turf. | A broad blue plane between the cracks. |

### Build in this order

1. **Outline.** Draw the footprint as one flat shape. The footprint is the area touching the ground. Leave visible gaps where players can pass. If a silhouette looks like a coin, change the outline before adding texture.
2. **Light and dark.** Pick a shadow, a main surface and a small highlight. Squint or inspect a grayscale capture. A rock should have a grounded foot and a lit top. An active spell should still stand out against both.
3. **Large, medium, small.** On a two-metre bank, try one metre-long mass, a few hand-sized clumps, then a handful of chips. Leave some stretches untouched. These are starting sizes for this example.
4. **Edges.** Give the material a characteristic mark. Split a flame, chip a stone, taper a crack, let a fog bank dissolve. Make one edge crisp enough to identify the object. Lose part of another edge against its surroundings.
5. **Motion and light.** Decide what stays fixed. Animate the smallest necessary part. Add reflected or emitted light last, then recheck the silhouette.

### Use a consistent vocabulary

**Value** means light or dark. **Saturation** means color intensity. **Silhouette** means the outside shape. **Contact shadow** means the tight dark mark where objects meet. **Noise** is a repeatable pattern of varying numbers. A **mask** uses those numbers to decide where something appears. White usually means full coverage, black empty and gray partial.

## 03 • Build the meadow in layers

![The meadow in daylight. Gold and olive groups cross the ground. Purple and cream flowers gather along the path.](visual-style/meadow.jpg)

*Trace the bare track from the bottom right toward the flowers. Follow the shadow from the turf into the plants. The flower colors gather in pockets.*

### Reproduce the construction

1. **Wear the path first.** In [the showroom](../vfx-showroom.html), find `const worn`. Two curved wheel tracks meet a side path. The empty center gives effects a readable backdrop. For a riverbank, replace the tracks with a damp band that follows the waterline.
2. **Paint the ground.** In [meadow.js](../js/render/vfx/meadow.js), `brushMap()` stamps angular marks into a repeating 512 × 512 texture. Its red, green and blue channels store broad marks, smaller facets and fine tufts. The shader reads them as three patterns. It samples them at 4.7 m and 2.1 m repeats, swapping axes on the second pass to disguise repetition.
3. **Share the light.** `sunlight(x,z)` varies slowly across the ground. Both `groundMaterial()` and `place()` use it. A tuft in shade belongs to the same patch as its roots. Keep most variation broad enough to cross several plants.
4. **Build the silhouette.** `plant()` folds real leaves from dark bases to light tips. `dressMeadow()` groups and reuses them. Tall purple spikes, low cream blooms and shorter grass create three distinct heights. Group one dominant flower color with a few neighbors.
5. **Protect the clearing.** The grass multiplier rises from zero at 1.9 m to full strength at 3.2 m from the demo center. This keeps small spells visible. In a different scene, move the protected area to the action.

**Quick check.** At zoom 1, the path should survive when the individual blades disappear. If the path vanishes, improve its shape and value separation before increasing grass density.

## 04 • Exercise A — group stones beside a path

![The same flower bank before and after a group of stones is added beside the path.](visual-style/rocks.jpg)

*Left shows the original bank. On the right, one broad stone meets smaller fragments in the grass. The path stays open. Some stones overlap or disappear behind leaves.*

### Make this edit

1. Open [meadow.js](../js/render/vfx/meadow.js). Find `export function dressMeadow(r)`, then find `const shade = new THREE.ShaderMaterial` inside it.
2. Paste the following block **immediately above** that line, after the loop over the map. This placement matters. Inside the loop you would add the group thousands of times.

```js
const bankX = hx(34,40) - .55;
const bankZ = hz(34,40) - .60;
const outcrop = [
  [ 0,    0,   .43, 0x897568],
  [ .37, .08, .27, 0xab9177],
  [-.33,-.18, .18, 0x6f6259],
  [ .61, .22, .10, 0xbaa084],
  [ .70, .29, .05, 0x948275]
];
for (const [dx,dz,size,tint] of outcrop) {
  place('stone',bankX+dx,bankZ+dz,size,tint);
}
```

3. Save, reload and choose **World → Meadow**, **Three-quarter**, **2.2**. Find the cream flowers near the left branch of the path. The largest stone sits along their lower edge. Switch to **Low** and orbit.
4. Try changing only `.43` to `.65`. Watch how the rock starts to compete with the flowers. Restore `.43` and move just the final two chips. Notice how their spacing changes the direction of the group.

### Read the numbers

Each row holds X offset, Z offset, size and color. The offsets are metres along the ground. Size scales a unit-radius shape. `place()` flattens it, samples the ground with `r.gy(x,z)`, sinks its foot slightly and adds a soft contact shadow. It also picks a rotation. All five reuse the existing stone geometry.

**Finish.** Remove this block and reload. These stones are decoration. A boulder that blocks movement or provides cover needs a matching gameplay object and separate collision checks.

## 05 • Give each environment its own marks

### Change the cause of the pattern

A wheel wears a track. Water darkens the lower bank. Wind collects sand on one side of a rock. Pick one cause before scattering details. It tells you where detail should stop.

| Element | Build the large shape | Add one material clue | Check at gameplay zoom |
|---|---|---|---|
| Rock or cliff | Join two or three unequal planes. Bury the base and tilt one shoulder. | Catch light on a broken upper edge. Place debris downhill. | A climbable ledge stays clear. Loose chips stay smaller than cover. |
| Masonry | Group stones into courses with a readable corner. | Expose warmer faces, darken recesses and chip a few edges. | The wall reads as one mass. Mortar lines fade before the doorway does. |
| Wood or fence | Draw the post and rail silhouette first. | Place broad streaks along the grain and a pale split near one end. | The rail remains visible against grass. Gaps stay open. |
| Fabric or banner | Hang a broad taper from fixed attachment points. | Let one fold catch light. Tear the free end unevenly. | The emblem survives. The attached edge stays still. |
| Reeds or shrubs | Cluster fans of different heights along a bank. | Darken overlapping roots and highlight a few tips on the sunward side. | A creature’s feet and the water boundary remain visible. |

### Adapt the meadow to another biome

The following are proposed treatments. Use [BIOMES.md](BIOMES.md) for the actual land and rules. Keep the same big shapes, clustered accents and small contact shadows.

- **Greenwood Road.** Keep olive turf and warm soil. Put cream flowers on the verge. Break the green where traffic crosses it.
- **Smugglers’ Marsh.** Replace the dry verge with a broad muddy band. Group reeds at shallow edges. Reserve yellow-green bubbling highlights for poison.
- **Frozen Barrow.** Collect pale snow on upper planes. Leave blue-gray cuts at steps and doors. Give slippery ice a glint and fractures that ordinary snow lacks.
- **Ashlands.** Group charcoal plates around dull ash. Keep the brightest orange inside active lava or flame. A spent scorch should stay readable without glowing like a live burn.
- **Dune Wastes.** Sweep long strokes across pale sand. Let lee slopes turn cooler. Use isolated chips around outcrops and keep the open route comparatively smooth.

## 06 • Make a flame fork and taper

![Matched flame captures. Rounded flames on the left. Sharper forks with thinner orange tips on the right.](visual-style/tongues.jpg)

*Compare each row left to right. The top row shows several sources. The bottom row isolates one. Follow one pale center up to the point where it separates into thin orange tongues.*

### What changed the silhouette

In [fire.js](../js/render/vfx/fire.js), `flameMaterial()` samples a volume along a viewing ray. The visible shape comes from how much burning gas the ray crosses. Averaging many soft edges can turn a flame into a glowing bulb.

1. **Keep the bed connected.** `scorchMaterial()` fixes dark charcoal to world coordinates. Light pulses in the cracks. In **Single flame**, reduce **Fire intensity** to 0% to see this layer alone, then restore 100%.
2. **Move the body upward.** Neighboring ground volumes sample the same moving pattern. Attached flames use local coordinates so the flame follows its carrier. Each root stays planted as the height changes.
3. **Cut narrow gaps.** In the `PAINTED_FIRE` branch, `uv` scales across and up by 17 and 8. The finer horizontal pattern makes tall, narrow cuts. `bend` distorts them, `split` separates the lobes and `fray` roughens the last edge. Computing `crease` once per ray keeps the cuts visible through the volume.
4. **Cool the upper part.** The cut grows stronger above the base. The upper fade starts at local height 0.68, and the hottest part loses weight earlier. A detached tip should become a short orange wisp. A bright fragment floating high above the plume looks like a second source.

**Transfer the idea.** Give sea foam broken crests, lightning sharp junctions and ice tapered cracks. Only flame needs the rising fork motion. If the fire looks soft, adjust the cut width or upper fade before raising brightness.

## 07 • Choose color, contrast and light

![Three fire patches at night. The coals and tips remain distinct, with warmer light falling on the path.](visual-style/night.jpg)

*At night the path catches a warm reflection. Each flame still has an identifiable edge, body and core.*

### Start with roles, then choose colors

| Role | Hearthfire | Where the color belongs |
|---|---|---|
| Edge | `#f3340b` | Thin outer wisps and cooling fragments. |
| Body | `#ff8516` | Most of the visible fire. |
| Core | `#ffed92` | Small hot folds near the fuel. Leave gaps between them. |
| Cast light | `#ff8135` | Light received by nearby ground and objects. |

Preserve these roles when changing hue. For a blue arc, test a narrow pale center, a blue filament and a weaker violet fringe. Compare with the ground in daylight and darkness. A wet rock reflects the sky. It generally needs no lamp of its own.

**Keep color inputs straight.** In `applyPalette()` the flame shader receives display RGB values divided by 255. Three.js lights take an sRGB hex value. The meadow uses lit materials with linear RGB calculations. For example, lit turf ranges from `(.066,.066,.037)` to `(.184,.155,.05)` before brush detail and lighting. Pasting display values directly into that calculation can wash out the grass.

**Reset point.** The showroom starts at 100% intensity, 40% transparency, 100% light range, 62% density, 79% brightness, 75% fire light and 90% burning ground. To fix a white blob, lower density or brightness. If the path alone turns orange, reduce fire light or range. Change one control per comparison.

## 08 • Exercise B — break up a poison rim

![Matched poison pools. Left shows a smooth lime ring. Right shows interrupted glints on a darker pool.](visual-style/poison.jpg)

*Left is the existing material. Right is a practice variation. Compare the bright rim, patches of dark liquid and the position of the bubbles. Both sides use the same affected cells.*

1. In [vfx-showroom.html](../vfx-showroom.html), find the two lines that enable `PAINTED_FIRE`. Put this JavaScript line directly below them. A shader define selects an optional block of graphics code.

```js
r.surf.poison.mesh.material.defines.PAINTED_VENOM = 1;
```

2. In [poison.js](../js/render/vfx/poison.js), find `poisonMaterial()` and its **first** `gl_FragColor = vec4(color,edge` line. Insert this GLSL block immediately above it, inside the fragment shader string. GLSL is the language the graphics processor runs. Keep the existing output line.

```glsl
#ifdef PAINTED_VENOM
  float flecks = noiseAt(world*16.0+curl*1.6);
  float patches = smoothstep(.44,.55,.72*film+.28*flecks);
  vec3 dark = vec3(.09,.18,.13);
  vec3 moss = vec3(.32,.43,.12);
  vec3 acid = vec3(.80,.91,.26);
  float brokenLip = lip*smoothstep(.35,.68,flecks);
  color = mix(dark,moss,patches)*(.52+.48*daylight);
  color = mix(color,acid,.8*brokenLip);
  color += light*.75;
#endif
```

3. Reload **Poison → Poison pool**. Pause and replay. The comparison uses **Three-quarter** at zoom **4** for inspection. Return to zoom **1**, then try **Night**. Confirm that you can still locate the entire pool.
4. `smoothstep` fades between its first two numbers. Raising `.35` toward `.55` makes fewer flecks brighten the rim. Lower it if the boundary disappears. The original output still sets opacity, so the practice code changes color only.

**Finish.** Remove the JavaScript line and the complete block including `#endif`. Reload. If testing only the original shader path, remove the define entirely. Setting it to zero still satisfies `#ifdef`.

## 09 • Paint a surface across many cells

### Separate the affected area from the material

In [renderer3d.js](../js/render/renderer3d.js), `DecalLayer.setBlob()` builds a continuous field from neighboring cells. A decal is a thin layer drawn over terrain. The field tells the shader how much of that layer belongs at each point. Reuse it for the wet edge, frost lip or oil boundary.

1. **Find the footprint.** Test one cell, a narrow line, a filled patch and two groups with a gap. Look from **Overhead**. If separate groups appear connected, inspect the mask before the color.
2. **Choose coordinates.** Anchor marks that stay on the ground to world X and Z. The showroom decal vertices already store these positions. For a transformed object, convert to world space first or use object-local coordinates for details glued to it.
3. **Separate moving parts.** Let the outer mask stay put. Move ripples, reflections or bubbles inside it. A moving highlight can cross a fixed crack. The crack stays on the ice.
4. **Inspect the boundary at zoom 1.** A few dark breaks in a bright lip add texture. If they imply a safe route through a hazard, restore some underlying contrast.

### Match the material

| Scene and file | Build it in this order | One decisive test |
|---|---|---|
| Water • [water.js](../js/render/vfx/water.js) | Establish the bank and deep color. Add long, broken sky reflections. Keep small ripples near contact. | Pause and orbit. Reflections can shift with the view. The shore stays put. |
| Oil slick • [oil.js](../js/render/vfx/oil.js) | Start near black. Add a narrow interference band where thickness changes. Give the congealed state a dull crust. | Compare with water. The slick reads darker. Congealed oil loses its flowing rainbow. |
| Ice sheet • [frost.js](../js/render/vfx/frost.js) | Lay a cool sheet over a darker bed. Keep a few bright surface fractures fixed. Shift submerged cracks slightly with the view. Add frost along broken banks. | Thaw the sheet. Shards, frost and fractures clear with the ice. |
| Electrified water • [electric-water.js](../js/render/vfx/electric-water.js) | Start the strike at the impact point. Follow connected water. Keep moving highlights on charged cells after the strike fades. | A disconnected pool stays quiet. Avoid a duplicate water layer over existing shallows. |

### Check a moving boundary

Open **Surface transitions → Oil → Fire · Ignition**. Drag **Preview** to the start, halfway point and end. At halfway, the disappearing oil, glowing edge, flame roots and light should meet at the same front. Move the origin and repeat. If a lamp appears ahead of the fire, compare the light’s growth input with the flame’s before changing either color.

## 10 • Direct spells, smoke and weather

### Draw three frames before writing code

For each event, sketch the first visible frame, the strongest frame and the last frame. Label the source, contact point and what should remain afterward. This prevents a beautiful burst from hiding the result.

| Family | First frame | Strongest frame | Last frame |
|---|---|---|---|
| Lightning Lash | Lock both endpoints. | One sharp route, shorter tapering forks and a small contact flash. | The filament goes first. A few sparks fade near the hit. |
| Frost Ray | Establish a thin direction toward the target. | Show an icy core, short splinters and a cold contact point. | Keep an icy shell only if the target remains frozen. |
| Explosion | Put the flash at the actual impact. | Break the expanding body into unequal lobes. Let fragments escape the rim. | Dust and smoke outlast the flash. Leave a burn only where gameplay creates one. |
| Rising smoke | Start dense and narrow at the source. | Broaden, fold and tear gaps through the plume. | Lose contrast at the crown. A stopped source should have no fresh base. |
| Status on a creature | Place the mark on the affected body part. | Keep the weapon, face and ground ring legible. | Clear it when the state ends or the actor disappears. |

### Give each family a distinct motion

- **Lightning** changes direction abruptly. [lightning.js](../js/render/vfx/lightning.js) shares joins at bends so two bright caps cannot build up into a bead. Keep the main path stable through the pulse. Change the shorter branches first. The current bolt lasts 420 ms. The connected water discharge lasts 500 ms.
- **Explosions** expand quickly, then slow. In [explosion.js](../js/render/vfx/explosion.js), compare the fire and poison variants. Use a dark gap to separate debris from the bright body. If the event hides the target, shorten the opaque phase before dimming the entire burst.
- **Smoke and fog** share [smoke.js](../js/render/vfx/smoke.js) in the preview. Lift smoke from a source. Spread fog low across terrain. Check a silhouette behind each one. A flat opaque wall usually needs larger transparent gaps.
- **Rain, snow and ash** need different paths. Try fast slanted streaks, slower drifting flakes and sparse tumbling flecks respectively. Keep the horizon quieter than the foreground. Check the weather overlay in [weather.js](../js/ui/weather.js) separately from the world-space ground response.
- **Creature statuses** use [statuses.js](../js/render/vfx/statuses.js). Show wetness through downward trails, electricity through short angular flashes and roots through upward grips at the feet. Test several actors together.

## 11 • Connect a new example safely

### Choose the smallest place to work

| You need to change… | Start here |
|---|---|
| Camera, sample layout, scene menu or showroom controls | [vfx-showroom.html](../vfx-showroom.html) • `groups`, `setup()`, `syncPanels()` and `draw()` |
| A visual material or a particle shape | Its module under `js/render/vfx/`. Check where the renderer constructs it. |
| Terrain, decal placement, effect lifetime or lights | [renderer3d.js](../js/render/renderer3d.js) • `buildTerrain`, `rebuildSurfaces`, `addFx`, `updateFlames` |
| A preview spreading from one state to another | [transitions.js](../js/render/vfx/transitions.js) and [transition-preview.js](../js/render/vfx/transition-preview.js) |
| The campaign’s existing transition behavior | [surface-transitions.js](../js/render/vfx/surface-transitions.js) • inspect `classify`, `plan` and `progress` before changing anything |

### Add a showroom scene

1. Reuse a scene when it already exercises your subject. For a new static scene, append an `<option>` after **Meadow fire** in the hidden `#scene` select. Several existing dispatches use the numeric index. Inserting a scene earlier can reassign unrelated effects.
2. Add the exact same name to the relevant `groups` list. In `setup()`, branch on `sceneSel.value` for new examples. Create surfaces or actors after the old state is cleared and before `replay()`. Keep scene changes out of campaign save data.
3. Build static dressing once. The existing `if (!r.builtMap)` block installs the meadow. An object added on every setup needs explicit cleanup. To change only one demo, keep a reference to its objects and hide or remove them on exit.
4. For a shared shader, opt in from the showroom before its first draw. Exercise B demonstrates the pattern. Preserve the existing fallback. The renderer’s `blobMask()` looks for exact shader strings such as `varying float mask;` and `mask = color.a;`. Renaming them can break compilation.
5. For a moving event, pass `elapsed` to `r.addFx(event, elapsed)`. The clock uses milliseconds. `effectDt` and many shader clocks use seconds. Use a seeded visual random source so the pattern repeats without consuming gameplay randomness. Schedule pulses from elapsed time so Pause and Replay work together.
6. Switch away and back. Check for duplicate geometry, stale light and leftover sounds or particles. `clearFx()` releases registered effects. Custom scene objects and separately owned textures need their own cleanup.

## 12 • Diagnose the visible problem

Change one thing, replay the same moment and compare. If the symptom remains, undo that change before trying the next row.

| What you see | Check first | First change to try |
|---|---|---|
| A bright green carpet competes with the actors. | Hide small plants. Does the ground still dominate? | Mute the main turf and group the light into broader patches. If the ground looks right alone, reduce tip contrast or plant coverage instead. |
| Flowers look like confetti. | Count how many colors repeat inside one small patch. | Pick a dominant species per group. Leave a gap wider than a flower head between groups. |
| A rock looks pasted on. | Orbit in Low view. Look for air under the base. | Sample the terrain at the placement point. Bury the foot slightly and darken only the contact. |
| Parallel stripes or a repeating stamp cross the ground. | Follow a distinctive mark to the next repeat. | Use a second scale with a different orientation. Wrap brush strokes that cross texture edges. |
| Fire looks like soft orange balls. | Pause and trace one tip against dark soil. | Increase the narrow cuts above the roots. Keep a wider base. Recheck at 1× speed. |
| Bright flecks keep appearing high in the smoke. | Hide or pause sparks. Is the plume itself producing islands? | Fade density with height and reduce upper breakup. Keep the final wisp orange and translucent. |
| A glowing outline looks like a continuous neon tube. | Temporarily inspect only the edge mask. | Interrupt the bright part with a second pattern. Keep a dim underlying boundary so the area stays readable. |
| Hexes become visible in a spill. | Check for repeated local texture coordinates and duplicate decals. | Use one connected field and world coordinates. Confirm shallow water has one base surface. |
| A texture swims as you turn the camera. | Pause and orbit. Follow one crack or stone. | Anchor solid marks to the surface. Restrict view-dependent motion to reflections, depth cues or fine internal detail. |
| Fine detail flickers in motion. | Compare paused, 0.25× and 1× at zoom 1. | Use stable seeds, widen subpixel marks and reduce high-frequency contrast. Enable mipmaps for repeating color textures. |
| The new effect is visible in the wrong scene. | Check the select order, old scene objects and active lights. | Restore existing indices. Hide persistent demo meshes on exit. Release temporary effects and clear old surface history. |
| The page is blank or a shader fails. | Read the first error in the browser console. Check failed module requests. | Serve over HTTP. Check shader strings, matching braces, defines and the mask declarations. Reload after correcting the first error. |

## 13 • Decide whether it is ready

### Run the visual checks

Use the same viewport, seed, camera and effect settings for each comparison. Test once in the normal showroom and again with [reduced graphics](http://localhost:3000/vfx-showroom.html?reduced=1). On a different server, keep the same path and query.

- [ ] **Gameplay, zoom 1.** A second person can point to the source, affected ground and nearest safe gap. The scene still works when they squint.
- [ ] **Three-quarter, zoom 2.2.** Broad shapes still dominate. Small marks explain material, direction or wear. Key edges remain legible against light and dark terrain.
- [ ] **Low and Overhead.** Orbit while paused. Roots touch the terrain. A flat layer stays on the slope. Fixed marks stay attached.
- [ ] **Day and night.** Highlights retain color. The brightest parts stay small. A hazard remains identifiable without an uninterrupted bright ring.
- [ ] **Playback.** Watch a full cycle at 1× and 0.25×. Pause, replay, switch scenes and return. Check the first and last frame, not just the peak.
- [ ] **Stress.** Compare a single source, a dense patch and several actors. Press **F3** to toggle the frame counter. Inspect frame time after warm-up. Reduce distant details and secondary particles first. Keep the boundary, impact and main silhouette.

### Run the project checks

From the repository root, run these separately.

```sh
npm test
npm run test:gl
git diff --check
```

`npm test` covers simulation and transition behavior. `test:gl` cycles campaign renderer effects in a Chromium-family browser and compares resource counts after warm-up. A skip means that check did not run. Neither command approves the look of a showroom-only shader. Inspect the showroom directly and check for console errors. If shared code changed, verify the campaign fallback too.

### Hand off enough to repeat the review

Record the scene, angle, zoom, lighting, speed, palette, graphics mode and browser. Attach matching before and after frames plus a short clip for motion. List the changed files, checks run, unresolved flaws and whether the result is showroom-only. Follow [AGENTS.md](../AGENTS.md) for commit and push approval.

For deeper implementation details, see [VFX-HANDOFF.md](VFX-HANDOFF.md). Check [ELEMENTS.md](ELEMENTS.md) for gameplay meaning and [BIOMES.md](BIOMES.md) for where each material appears.
