# Showroom and performance panel

The playground is [vfx-showroom.html](../vfx-showroom.html); start the server as the [README](../README.md) says.

The [illustrated visual style guide](VISUAL-STYLE.md) describes the intended appearance and motion of terrain, props, weather and effects, with meadow and flame references and a visual review checklist. See the [elemental VFX handover](VFX-HANDOFF.md) for implementation notes, visual checks and remaining work.

Use the gear button in the game or **Effect settings** in the [showroom](../vfx-showroom.html) to tune fire density, brightness, local lighting, glowing ground cracks, lightning glow and contact flashes. The showroom saves its settings separately from the campaign in this browser. In the showroom, Reset sliders restores the default slider values. Fire intensity scales flame height, ember rise, density, brightness and cast light together from 0% (coals only) to 200%. Above 100%, height increases more slowly, reaching 133% of normal at full intensity. Light range adjusts the reach of the cast light independently. Both default to 100%.

**Picture** in the showroom holds two switches that do not depend on each other, and the Settings window has them too. **Cartoon look** is the painting filter. **Color grading** gives each biome that has a `grade` colors of its own, from 0 to 150% strong. *Parts of the grading* sets its two tints, saturation and contrast apart from each other. *Parts of the cartoon look* tunes the filter: strength, fine detail, brush size, stroke length, ink outlines, paint thickness, light steps, color richness and contrast (100% leaves it as it is). It also shows how long the filter takes on the graphics card, where the browser can measure it (Chrome and Edge). The sliders of the parts are saved in this browser for the showroom only; the campaign uses the defaults.

Open the [Training dummy](../vfx-showroom.html?biome=empty&effect=dummy) at the top of the showroom's left panel. Choose an action or skill, toggle one or more statuses, and optionally put a surface under the dummy. Drag **Animation** to pause at a specific frame. Change a status to compare that frame, or press **Play** to resume. **Clear** removes the statuses. The address keeps the action, statuses, surface and biome.

The dummy previews movement in place and shows cast and impact cues. Frozen and Stunned interrupt actions, and Rooted keeps the feet planted. Status combinations are for visual testing, so you can compare even effects that cancel each other in combat. No damage, turn costs or elemental reactions are simulated.

The showroom has two independent choices. The buttons across the top pick the **biome**: Empty (a plain grey floor), one of the five campaign landscapes, the Voidscar, the Crystal Caverns or Old Town. The panels on the left pick the **effect**, in six sections: **Buildings**, **Trees**, **Surface effects**, **Item and creature effects**, **Statuses**, and **Spells, blasts and air**. Every effect plays on the same clear spot in every biome. Press the active effect again to see the biome alone, with its river and rocks. The address keeps both choices, so a reload or a shared link opens the same view.

**Biome settings** holds the seed, the light (day, dawn, dusk or night, also `light=dusk` in the address), a map of where it is dim or dark, weather, strength and direction of the wind, the shape of the ground, the river (flowing, still or frozen), vegetation, how the grass gets sparser with distance, and painting controls, showing only what the biome has. In Greenwood Road, adjust **Painted grass** from 0% to 150% to compare the same patch of ground. At 0% the mottled soil and 3D plants remain visible. **Reset biome settings** restores the defaults. The ground is an open plot without the rock that rings a campaign map. Beside the stage stands a hill that rises gently on one side and breaks off on the others; choose **Hill** in the first list of the bottom bar to see both sides, **Cliff** for the rock, **Shore** for the water, **Stage** for the effects. **Ground** in the settings swaps the hill for a low slope or for level ground; the dunes keep their ridges. The showroom has a lower sun than the game. Rocks, walls and creatures cast live shadows, while plant and pebble shadows are baked into the ground and redrawn when **Vegetation** changes. The painted terrain, this lighting and the new flame shader are showroom previews.

Choose **Buildings → Cottage** to generate a house from a seed. **Building settings** holds the seed, roof (shingles or thatch), size, wear and ivy. **Another cottage** picks a new seed, and **Look inside** opens the door, roof and nearest walls. **Show the building elements** lays out the parts that every house is made of. The address keeps the house, so a link shows the same one. The campaign still uses its simple houses. See [Buildings](BUILDINGS.md) for how the generator works.

Choose **Trees → Tree** to grow a tree from a seed: alder, birch, elm or pine. **Tree generator** holds the seed, species, shape, season, size, foliage and age, and **Show** puts all shapes, all seasons or a whole grove on the ground. The campaign still uses its simple trees. See [Trees](TREES.md) for how the generator works.

Choose **Objects → Barrel, crate, chest** to make one from a seed. **Barrel, crate and chest generator** holds the kind, seed, the way it is made, wear and state, and **Show** puts twelve seeds, all states or all kinds on the ground. See [Barrels, crates and chests](GOODS.md).

With a fire effect selected, open **Effect settings** to choose Hearthfire (default), Pale gold, Candlelight, Blue flame or Original orange. Adjust Edge, Flame, Core and Light with the color swatches. Embers and ground cracks follow the fire colors. Pick Hearthfire to restore the warm orange palette if the browser has a different one saved.

In the [showroom](../vfx-showroom.html), choose **Water → Ice · Freeze**, **Dry ground → Water · Rain** or **Oil → Fire · Ignition** under **Surface effects**. Drag Preview to pause and inspect the spread. Replay returns to the start. In Effect settings, all three presets share duration, noise strength, noise size and edge softness. Move the freezing or ignition point with Origin X and Z, or change the rain spot count and seed. Numeric settings are saved in this browser. You can replace the built-in noise for all three scenes with a tileable image for the current session. Brighter reds delay the spread. Reset transition settings restores the built-in noise and slider defaults.

The showroom uses the game renderer without a campaign. Move the camera with `WASD`; Replay or another choice under Place brings it back. Use Orbit or drag with the middle mouse button to turn the camera, and the mouse wheel or the slider to zoom. Pause freezes the effects while you move the camera. Press Replay while paused to inspect the start of a strike. Zoom 1 is the default game view. The game goes from .3 to 4 and the showroom from .2, with all of its land in view, to 12. Check **Triangles** beside it to see the edges of every triangle over the darkened picture. The performance panel in the corner is described below; F3 hides and shows it.

## Interface page

[ui-components.html](../ui-components.html) shows the elements of the interface one by one, with their settings. The list of them is `ELEMENTS` in `js/ui/components/showroom.js`. It needs no 3D scene. The [interface guide](UI-STYLE.md) says how new elements look, behave and are built.

### Performance panel

The panel in the bottom left corner of the game, the showroom and the stress test shows frame times and what they are made of. F3 hides and shows it. While it is hidden, nothing is timed.

- **Draw calls** are those of the picture and, apart from them, those into the shadow map. Click the line to list where they come from. A group in the list opens to show what is in it.
- **CPU** is the time the page's own thread works for a frame, including the steps of the simulation between frames, and its share of the frame time. Workers, the weather overlay and the browser itself are not in it.
- **GPU** is the time the graphics card works for a frame, and its share of the frame time. A card with little to do lowers its clock, which raises both numbers.
- **JavaScript memory** is the heap in use. Only Chrome, Edge and other Chromium browsers report it.
- **GPU memory** adds up the textures, meshes, render targets and the canvas of this page. It is an estimate, since the driver decides how it stores them.

A web page cannot read the load of the whole computer; the Task Manager shows that.
