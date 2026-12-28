# Procedural buildings

Buildings are put together in the browser from a small kit of elements: wall panels, windows, doors, posts, roof courses, ridge caps, chimney sections, yard goods and furniture. There are no model files. The roof shingles come from an image; everything else is painted in code. The cottage is the first type. It stands in the village of the campaign and in the [showroom](../vfx-showroom.html). Only the hall of the village, which has two floors to walk on, is still a simple one. The [visual style guide](VISUAL-STYLE.md#scenery) describes the look to aim for. See the [handover](BUILDINGS-HANDOFF.md) for the current state and next steps.

**Show the building elements** in the showroom's house generator lays every element out on the ground. The *Empty* landscape shows them best.

| File in `js/render/buildings/` | Role |
|---|---|
| `plan.js` | Turns a seed and options into plain data: outline, openings, chimney, lean-to, furniture and yard goods. No rendering, so it runs in Node. |
| `atlas.js` | Says where each painted piece sits on the shared texture sheet. |
| `shingles.js` | Describes every roof board as a solid piece: its gaps, chips and splits, and the plane of a flat course. |
| `straw.js` | Paints the thatch: long bands of combed straw with pointed ends, on a sheet of their own with a clear ground. |
| `goods.js` | The boards of floor, barrels, crates and table, in several looks; `chosen` is the one in use. |
| `wood.js`, `iron.js`, `brush.js` | Paint wood; the iron of a door, on a small texture of its own; the noise and blends that all painters share. |
| `painter.js` | Paints the sheet, the ivy and the normal maps, and shares that work out. |
| `textures.js` | Makes the materials and their shaders from the painted textures. |
| `workshop.js`, `work-thread.js`, `work.js` | Do the painting and baking in workers, or on the page where those fail, see [Speed](BUILDINGS-PERFORMANCE.md#how-it-works-now). |
| `keepsake.js` | Stores the painted textures in the browser for the next visit. |
| `far.js` | The far model of a house, which also casts its shadow. |
| `joints.js` | Bakes the shade between the parts of a finished house. |
| `vector.js` | Vector sums, also for workers. |
| `kit.js` | `Shape` for modelling, and `Assembly`, which stamps elements into the meshes of one building. |
| `elements.js`, `props.js` | The elements: parts of the house, then yard goods and furniture. |
| `cottage.js` | Reads a plan and places the elements. |
| `catalog.js`, `smoke.js`, `showroom.js` | The layout of all elements, chimney smoke, and the showroom controls. |

## Put a house into the world

```js
import { createHouse } from './js/render/models/world-models.js';
const house = createHouse(r, { x: 20, z: 30, yaw: .4, seed: 718, skin: 'timber', roof: 'thatch' });
await house.ready;   // it stands, with its shade
house.inside = true; // opens it towards the camera; `door` from 0 to 1 and `distant` can change as well
house.remove();
```

[`world-models.js`](../js/render/models/world-models.js) paints the shared textures once for each renderer, levels the floor, and looks after the smoke, the lamps and the light of the windows. Make the ground first, because the house stands on it. `houseFootprint()` tells which ground a house will take, so that nothing grows there. The playground, the stress test and the render catalog all build their houses this way. In the catalog each wall style has a card, and a rejected style is drawn pink.

## In the campaign

[`js/data/scenery.js`](../js/data/scenery.js) says which houses stand in each level, where, which way their door looks and what is kept inside. **Edit that file to add or move a house.** `tests/scenery.test.js` finds names that do not exist, houses one cannot enter and chests out of reach.

- **What you see is what blocks.** [`sim/houses.js`](../js/sim/houses.js) takes the walls, the doorway and the furniture from the same plan that is drawn. One walks over rugs and stools, and round everything else.
- **The level fits itself to a house:** its ground becomes level, as low as the lowest place there, a trodden way leads from the door, and no grass, trees or stones stand in it.
- **A house opens for whoever plays.** The roof and the near walls go while the local player is inside, and the door opens for everyone who comes near. [`models/houses.js`](../js/render/models/houses.js) does both.
- **Blasts do not break its walls.** They bring down ruins and palisades only, as before.
- **Two storeys are for show.** There is no way up yet.
- **A saved game keeps the village it was saved with**, simple houses included.

## House generator

Press *Cottage* in the showroom to open its panel. Every menu can follow the seed; it then shows what the seed has picked, such as "Auto: thatch".

| Control | Name in `choices` | Values |
|---|---|---|
| Storeys, roof, chimney | `storeys`, `roof`, `chimney` | `1`, `2`; `shingle`, `thatch`; `outside`, `inside` |
| Front wing | `wing` | `none`, `low` (one storey), `tall` (as high as the house) |
| Lean-to, door canopy | `leanTo`, `canopy` | `none`, `yes`. Only a house without a front wing has a canopy. |
| Wall style | `skin` | `stone`, `timber`, `plaster`, `boards`, see [Wall styles](#wall-styles) |
| Gables | `gables` | `plain` (as the walls), `boards` |
| Wood | `wood` | `oak`, `walnut`, `russet`, `honey`, `weathered`, see [Colours of wood](#colours-of-wood) |

`choices` in `plan.js` lists the values, with the default first, and `cottagePlan()` takes them as options. Everything follows the seed unless told otherwise, except the wall style and the wood: they are stone and oak, so that a seed alone keeps giving the same house. The panel makes its menus from `menus` in `showroom.js`.

The address keeps the house: `house=718-thatch-50-45-60-2-wing.none-skin.timber` has the seed, roof, size, wear, ivy and storeys, then any other choice by its name.

## Rules to keep

- **Stay on the grid.** Walls run in whole metres, one panel each, and a doorway takes two. Panels are 1.8 m high and roofs have a pitch of one. Roof courses may be stretched a little to fit their slope.
- **Keep elements light.** Model the outline and paint the rest. `npm run test:gl` fails above 10,500 triangles for a house of one storey and 12,000 for two. The largest of 400 tried combinations have about 9,000 and 10,900 while they are shut.
- **One face shows one painted piece.** Every shingle, stone, and beam is painted whole, with its own light, shade and worn edge. Do not lay a repeating material over several objects. Straw is the exception: see [Thatch](#thatch).
- **Only some pieces join.** The wall, footing, planks, floor, barrel and both plasters continue sideways into the next panel. Fieldstone and plaster are painted four metres long, so the panels `wall0` to `wall3` follow each other in that order; the other pieces have two halves. `npm run test:gl` checks these edges.
- **Paint in three steps.** Give the piece broad planes of colour, then its light and dark edges, then a few marks. `gather()` turns the result into flat dabs. Shade shifts to violet and light to cream; gaps are dark brown, never black.
- **Bend the house, not the elements.** `warp` in `cottage.js` leans and settles the finished building by a few centimetres. Collision still uses the straight plan, so keep the lean small. Long flat faces need a point every metre or they will not follow the curve.
- **Choices are drawn in a fixed order.** `cottagePlan` draws its main random numbers before using any of them, so moving a slider does not turn the house into a different one. Add new choices at the end.
- **Buildings can be entered.** The doorway is 1.2 m wide, which always leaves a free cell on the grid of 0.6 m cells. `plan.walls` uses the level generator's `[ax, az, bx, bz, height, thickness]` segments. The test walks from the door to the hearth for 400 seeds.
- **Free what you build.** `dispose()` on the building, smoke and materials returns all GPU memory. `npm run test:gl` checks this.

## Wall styles

A style changes only the outer face of the walls. The footing, the corner posts and the inside stay the same, so bare places in the plaster inside show stones in every style.

- **`stone`** is the [fieldstone](#fieldstone). A second storey above it is framed.
- **`timber`** is the plaster of the framed storey with beams laid over it. `framing()` in `cottage.js` places them: a post between two panels, a brace beside each corner, and a rail or a window sill elsewhere.
- **`plaster`** is the same without the beams; only its gables keep a few.
- **`boards`** are upright planks, also on the second storey and the gables.

`SKINS` in `elements.js` makes the panels of every style from the same recipe, so that windows and doors fit all of them. A new style needs a line there, a name in `panelOf`, `choices` and `menus`, and its painting in `far.js`.

## Wood

Beams, boards, doors, barrels and crates are painted by `wood.js` after [the stone cottage](buildings/reference-stone-cottage.jpg) and a painted crate the owner sent. Nothing comes from an image: `grain()` lays the strokes of one piece on a small canvas of its own.

Its model is a painted plank that the owner sent, after they had asked for a mix of the shingles and a painted crate. `grain()` in `wood.js` paints it in this order:

1. **Splits** follow the grain and part the face into ridges. Each opens towards one end and closes to a point at the other; many stay a mere line. Below a split the next ridge starts with a lit lip of uneven width, above it the wood falls into shade. This is what makes it look like wood, so keep it when you change the rest. `cracks` is how many of them open and `apart` how far they are from each other. Boards get fewer than beams, or they read as more gaps between boards. The owner had those of the beams made fewer and lighter (`oak.split`) once; much fewer, and the beams looked empty.
2. **Strokes** of a flat brush lie between them: straight sides, ends cut off aslant and a little ragged, 10 to 30 units wide. Smaller ones look like noise.
3. **Knots** are rare: one of the six paintings `timber` and one of the two `balk` have one, and the grain flows round it. A beam shows only a part of its painting, so the place of the knot (`knot`) decides how many beams show it: now about three on the front of a house, at different heights. The owner found one in every post too many, and none too few.

What else to know:

- **Lines wander** by a quarter of the width over 130 units. With shorter waves a narrow post looks like water.
- **No fine marks.** Fibres and hairs of the brush were rejected. A split narrower than a unit gets paler, not thinner, or it breaks up into dashes.
- **Sharpness.** Wood is not run through `gather()`, which makes it look like soap. Boards are flat, with a bevel of two units: a wide one with a deep shade made them look round. Close by, the shader gives the gaps between boards a clean border; an alpha of 128 on the sheet marks the boards for it, and 0 marks beams (`grained` in `textures.js`).
- **Gaps between boards** are brown (`oak.seam`), not black: the owner found the dark ones too heavy. The shader has the same colour in linear light, in `wornFragment`. The splits of beams are a little darker.
- **Colours** are in `oak`: five tones from violet shade to golden light. They are paler than in the picture, because the warm sun of the game makes them darker and redder.
- **Boards** (`sawnBoard()`) have uneven widths, straight edges and seldom a shallow notch (`splinters()`).
- **Beams** have no painted edges, because `bar()` in `kit.js` shows only as much of the painting as the beam is wide and long. So the grain has one size on a lath and on a post. `timber0` to `timber5` are for beams up to 20 cm, `balk0` and `balk1` for posts. A long beam goes there and back along its painting.
- **Edges differ in colour** like those of the stones: pale gold where they face the light, up or to the left of the front, and darker where they do not. For beams the shader decides that (`edgeTone` in `textures.js`), because the same one stands, lies and slopes. The colour covers the bevel and runs over the side next to it by a width that changes from cut to cut, so no straight line shows where the triangles end. Boards have it painted (`corners()` in `wood.js`).
- **Shade.** Boards get darker towards their gaps, and where parts meet wood gets a little more of the baked shade than stone (`jointShade` in `textures.js`), because it shows less on a dark colour.
- **Round edges and ends.** Beams get their softness from a normal map and not from triangles. `roundedEdge()` in `wood.js` paints how the surface turns over towards an edge, and `carvedNormal` in `textures.js` lays that along every edge of a beam: up to 5 cm on a side, 6 cm at an end, all of a bevel, less on thin bars. Both sides of an edge meet in one normal. `bar()` tells the shader where the edges are: `soften()` stores the distances (`rim`) and the reach of the rounding (`soft`, negative where a bevel follows). The outline stays as it is in the mesh.
- **Edges of beams** are broken off like those of the stone blocks: `worn` in `bar()` is how wide the bevel can get, and `cuts` how often it changes its width in a segment. It costs 6 triangles for an edge of one segment with one change.
- **Iron.** Straps and ring of a door are not part of the painted boards. `iron.js` paints them on a small texture of their own with clear parts, 800 pixels to a metre, each with its soft shadow. `fittings()` in `elements.js` lays them on both sides of the door as flat plates, in a layer `iron` with its own material: 12 triangles and one more draw call. The far model has them too. Bolts of crates and hoops of barrels are still on the sheet (`ironwork` in `wood.js`).

The shingles keep their own painter, `woodPiece()` in `painter.js`.

## Colours of wood

`stains.js` lists them. `oak` is the wood as it is painted. The others are the same painting: `Assembly` multiplies the corner colours of all wood by the stain, in the near model, the inside and the far model. So a stain needs no texture, shader or draw call. Roofs, stone, plaster and iron keep their colours, and so do the barrels in the yard, whose hoops are painted on their staves.

To add one, give it a line in `stains`; the menus follow. Keep its red well above its blue, and do not make it much darker than `walnut`: the shader knows wood by its hue and takes very dark boards for the gaps between them (`wornFragment`).

## Plaster

`daub()` in `painter.js` paints the plaster of the framed storey and `plaster()` the inside of the stone walls. Both take the same three steps and add no triangles:

- **`limewash()`** lays broad, slightly bent strokes of a trowel over each other. Each has its own tone and a slight tilt.
- **`flaked()`** breaks the coat away in two small places. Laths show below it upstairs, the stones of the wall inside.
- **`cracked()`** draws a few hair cracks.

The tilt of the strokes and the broken edges go into the normal map. It covers everything between the pieces that share it, so `atlas.js` keeps plaster and shingle courses together on the sheet.

## Windows

`cottagePlan()` gives every window its size, glass and light, from draws of its own, so that the rest of the house stays as it was.

- **Sizes.** `WINDOWS` in `plan.js` has three. All windows of a wall share one, but a large one never stands beside a corner, where the post would cover it.
- **Glass.** Clear with a wooden cross, or leaded in diamonds, squares or rounds: `glass()` in `painter.js`. A house has one kind, and often another in its small windows. The painting shows a whole large window. A smaller leaded one shows only its middle, so the panes keep their size.
- **Light.** A third to a half of the windows are dark, but one at the front is always lit. A lit pane shines by itself. A dark one is an ordinary surface and takes the light of the scene. Only lit windows throw light on the ground. From inside every window shows the sky: see [Room](#room).
- **Shutters** are left out where a corner post, the door or its lantern is in the way.

## Shell and inside

Nothing is drawn that the player cannot see. From outside a house is a shell without inner faces, floor or furniture. The inside is a second `Assembly`, built by `enter()` in `cottage.js` when the door or the house is opened for the first time. It is hidden again when the door is shut.

- **Two halves of one element.** A recipe puts faces that only show from inside into `e.inside`. `shell()` in `cottage.js` places the outer half and remembers where the inner one belongs, so the two always fit. Floor and furniture are added by `interior()`.
- **Leave out what shows from nowhere,** such as the back of a beam that lies in a wall: name the visible `sides` of a `bar()`. Side 0 is its back, whichever way the bar runs, and side 2 its front; of a level bar along x side 1 is the top and side 3 the underside. `rest` takes the other sides if they show from inside.
- **Hidden faces of a beam.** `hide` leaves out sides and ends that the house covers, and `sharp` keeps an edge whole that nobody sees, which leaves no gap. Both keep the shape and the paint of the rest. The underside of rails, sills and the lintel is hidden, because the camera always looks down.
- **No cracks.** Through a gap in the shell one looks right through the house. Where a face ends in the middle of a neighbour's edge, give the neighbour a corner there too (`cuts` in `sheet()`), because the lean of the house bends the edges apart. The leaf of the door is wider and higher than what shows of it: it reaches behind the crooked posts and the lintel up to the reveal.
- **Its own shade.** The inside gets a map of its joints when it is built. The map of the shell takes the inside into account, or the shade of the outer joints would change.
- **The underside of a shingle roof** is only laid where it hangs over the walls. A thatched roof keeps all of it, because light would fall through the straw.

## Room

- **Woodwork.** Every wall panel gets a length of `skirting`, which also covers the edge of the footing, and of `plate`, the beam along its top. A `nook` post stands in each corner and a `newel` where the wing opens. They belong to the part of their wall and vanish with it.
- **Beams** lie across the room. When the house is opened, their middle goes with the roof (part `ceiling`), because it would hide who is inside. The ends (`stub`) stay on the walls that stand. Through an open door the whole beams show.
- **Sky in the windows.** The inner side of a pane is in the shape `day`, whose material shines by itself. `updateModels()` in `models/world-models.js` sets its colour by the hour.
- **Furniture** on the floor is `plan.furniture`; what hangs on a wall is `plan.fittings`, with the name of the wall and the place along it. In the wing the open door leans on the left wall, so bench and cloaks are on the right.

## Edges and joints

Four things give shingles, stones and timber their chipped look and tie them together. None of them comes from an image.

1. **Baked relief.** The painter keeps a height for every point of a piece, and `occlude()` in `painter.js` works out how much of the sky each point sees. Joints darken to brown, not black. Roof boards are projected twice, from above and from the front, see [Shingles](#shingles). To give a new piece this shade, pass `rise` and `bevel` to `block()` and add the piece to `hollows`.
   Stone also has a normal map and real depth in its joints, see [Fieldstone](#fieldstone).
2. **Broken edges.** `Shape.hewn()` makes a stone block with uneven bevels. Boards at the eaves have real chips, because their outline shows against the wall. Boards higher up only have painted ones.
3. **Worn edges.** `hardEdges` in `kit.js` finds where two flat faces meet at an outward angle. The shader rubs a narrow, uneven band along those edges down to a paler tone; beams have real bevels instead, see [Wood](#wood). This costs no triangles and works on every new element, as long as neighbouring faces share their corners exactly.
4. **Shade where parts meet.** An element knows nothing of its neighbours, so `joints.js` bakes a map once the house stands. Every flat face gets a patch, and rays from each point look for other parts within 26 cm. The shader darkens those places to a warm brown, most of all where the parts touch. This covers every joint between solid parts, straw and the door without any extra work, and adds no triangles.
   - The map has two channels: all neighbours, and only those that stay when the house is opened.
   - Shingles of one slope and tufts of straw do not shade each other, because their paint already has that shade (`clan` in `kit.js`).
   - Ivy, the ground and the far model take no part.
   - Something round needs `Shape.hoop()` instead of `grid()`, or its patch folds over itself.
   - Workers make the map each time a house is built, so the shade appears 0.2 to 0.3 seconds after the house on a fast PC. The promise `ready` of the house tells when. Leave `jointed` out of the materials to build without it.

The sun cannot change baked shade, so bake only what is dark from every side.

## Fieldstone

The wall began from [this reference](buildings/reference-stone-cottage.jpg). The owner then liked the chimney's stone better, so the wall is now of the same stone and its courses are as high as the chimney's. `rubble()` in `painter.js` lays the wall and its footing: most lines between the courses wander, and a few stones are split into two. `hewnStone()` paints one stone, `mortar()` the ground between them and `overgrow()` the moss in the joints. The chimney is painted by `paintings.stack` in regular courses.

| What | Where |
|---|---|
| The face of a stone: tones, light and shade | `rockPiece()` with `stoneBase`, `stoneLight` and `stoneShade`; `rockTones` tints the wall a little |
| Size, joints, tall and split stones | the options of `rubble()`, `COURSES` in `atlas.js` |
| Worn edge, its width and its strength | `knots`, `lip` and `lit` in `hewnStone`; `hewnPiece` for the chimney |
| Broken corners | `cuts` in `hewnStone` |
| Pits and cracks | `pits` and `crack` in `hewnStone` |
| Colour of the joints | `mortar`; the first `fill` of `paintings.stack` |
| Shade in the joints | `wall`, `foot` and `stack` in `hollows` |
| Depth of the joints | `DEEP` |
| Shade below the eaves and near the ground | the last step of `paintings.wall` |

That last shade is painted because a wall panel has corners only at its foot and top: shade set there spreads over the whole wall and makes the stone grey. Elements marked `even` are left out of it, see `shade` in `cottage.js`.

**Depth.** Wall and chimney are flat, but the shader treats them as carved. `dented()` keeps the height and the relief of a painting, and `normalTexture()` turns them into one texture: normals, with the height in its alpha. `carvedMap` follows the line of sight down into the joints, so from the side a stone hides a part of the joint behind it. `carvedNormal` lights the slopes, and softens those that turn away from the sun, or every joint would get a black edge. The depth fades out where a joint is only a few pixels wide, and reduced effects leave it out.

**Joints must meet.** Where two faces of stone share an edge, take the place along the course from the same formula on both.

- The cap of the chimney is one course that runs up the outside, over the top and down the flue.
- Sections of the stack are turned by half a circle, but never mirrored, because then the joints of two courses would fall in line.
- A gable is higher than the wall painting. Two course lines (`COURSES.flat`) run level, and at the `seam` the gable goes on from one to the other, so nothing is stretched.

## Shingles

A course is one plane and one front for every metre, 4 triangles in all, and the boards of `strip()` in `shingles.js` are projected on them. Only the lowest course still has a face for every board (`boards()` in `elements.js`), because its outline shows.

- **One plane for all strips.** `FLAT` gives its front edge and its height, so any two strips meet. A strip stays about a metre long, or the roof would not follow the sag of the ridge.
- **Tone, chips and notches** are painted by `paintings.course` and `courseEnd`. A board that ends above the front edge leaves a dark notch. `foot` in `strip()` says how short boards may be.
- **Tilt and edges** come from a normal map that the boards share with the plaster. The stone has another, because the scale of its slopes depends on the size of its map.
- **No worn line.** The front stands a millimetre above the plane, so `hardEdges` finds no edge there and the shader rubs no pale line across the notches.
- **`shingleSide`** closes a course at the end of a slope with one triangle.

## Thatch

A course of thatch is one long band of straw that hangs over the course below. `paintStraw()` draws four different bands, each four metres long, one straw at a time. The ends are cut out by transparency (`alphaTest`), so the ragged edge costs no triangles.

- **Continuous courses.** `straw0` to `straw15` are the metres of the four bands in order. `thatch()` in `cottage.js` starts each course at a random metre of a band, follows it, and mirrors half of the courses. Do not shuffle the strips of a course, or their edges will show.
- **Round and uneven.** Each band is bent over a few faces with smooth normals. `swell` changes its thickness and `wave` moves its lower edge. Both repeat with the painting, so neighbouring strips meet.
- **Edges of the roof.** At the eaves the band turns straight down and a darker layer hangs behind it. At the gables every course ends in a tuft, `strawVerge`. Its straws fan out along the slope and stick out past the edge, furthest where the course meets the next one. Two layers below give the end its thickness. The straw must not hang over the barge board like a curtain. The upper layer uses the `LOOSE` band, which is ragged at both ends, so no seam shows on the roof.
- **Ridge.** Three logs run along it. A `lashing` of rope hides every joint between their lengths. The lengths are straight, and the trunk bends only at the joints.
- **Underside.** One dark sheet, `strawDeck`, closes the slope and is seen from both sides.
- **Boards beside straw.** The lean-to and the canopy over the door have warm board roofs, as in the [reference](buildings/reference-thatch-roof.jpg).

To change the look:

| What | Where |
|---|---|
| Colours, from the ends of the straw up to its roots | `tones` in `straw.js` |
| Width and raggedness of the tufts at the edge | `tufts` and `edge` in `paintStraw` |
| Length, width and number of the straws; heaps in the body | the loops at the end of `paintStraw` |
| Shade under the course above | `dim` in `paintStraw` |
| Height of a course | `STRAW` in `straw.js` |
| Thickness and eaves | `course`, `lowest` and `HANG` in `elements.js` |
| Tufts that stick out at the gables | `FAN` and `layers` in `elements.js` |
| Logs and ropes | `LOGS`, `log` and `lashing` in `elements.js`; `lash()` in `cottage.js`; `log` and `rope` in `painter.js` |
| Tint of the boards on the lean-to | `LEAN` in `cottage.js` |

## Second storey

About a third of the seeds get a timber-framed storey over the stone one; `storeys` in `cottagePlan()` and the showroom control "Storeys" force it. It is only an outside: there are no stairs, floor or rooms, and looking inside takes it away with the roof.

- **Plan.** `upper` in the plan holds its walls. They stand `JETTY` metres outside the stone ones, and every wall has `n` panels of about a metre. `eave` is the foot of the main roof and `EAVE` the top of the stone wall, which are the same only in a house of one storey.
- **Wing.** Half of the wings go up as well. The others keep a low roof that ends at the upper wall (`wingEave`).
- **Elements.** `frame` is a panel of plaster with its post and a rail or brace, `framePost` turns a corner, `joist` is a beam end below the overhang, and `windowUpper` lies on the plaster. Its posts hide the edges of the plaster, so a panel shows any of the four metres, also mirrored, and neighbours differ.

## Far model and shadows

`far.js` builds the same house again in 400 to 960 triangles: plain walls, one leaning sheet for each course of the roof, one block for the ridge and boxes for the yard goods. `cottage.js` calls it beside its own work, so both models follow one plan. A new part of a house that shows from afar needs a call there too.

- **Shadow.** The far model casts the shadow of a closed house at any distance, in one draw call. Its surfaces lie below the detailed ones, or the house would shade itself in patches. When the house is open to look inside, the elements cast the shadow themselves.
- **Drawing it.** `recede(true)` shows the far model instead of the elements. Nothing calls it by distance yet. The showroom has the control "Show the distant model".
- **Limits.** `npm run test:gl` fails above 900 triangles for the far model and 700 for the shadow. Houses of two storeys may have 1,100 and 900.

## Pieces from an image

An image generator can paint a set of separate pieces. Ask for a flat front view, no cast shadows and a plain green (#00FF00), white or transparent background, with the pieces apart and in level rows. They do not need to tile.

1. `python3 tools/cut-pieces.py sheet.png img/textures/name.webp --count 12` trims the pieces, removes the background and sorts them from narrow to wide.
2. Add the file to `artwork` in `painter.js`. The cells replace `name0`, `name1` and so on in the atlas.
3. Compare a sunlit render with the reference and set `calm` and `gain`. The game's sun makes colours warmer and stronger, so an untreated picture looks too red.

Keep the painted version of the piece in `painter.js`: it is used if the image is missing.

## Adding an element or a building

Call `define(name, variants, make)` in `elements.js` or `props.js`, and add a piece to `atlas.js` and `painter.js` if it needs new paint. `Assembly.place(part, element, origin, X, Y, Z, tint)` stamps it; the length of each axis scales it. The name of the part decides what `view()` can hide. Faces that only show from inside belong in `e.inside`, see [Shell and inside](#shell-and-inside).

A building is drawn as up to six meshes, all with shared materials: solid surfaces, leaves, straw, glowing panes, and the door that swings with its iron. An open one has up to three more for its inside.

## Before using them in the campaign

- The village layout has to supply footprints that match the plans, and `buildWalls` has to use `plan.walls`. Furniture needs blocked cells. This changes pathfinding and line of sight, so run the simulation tests and the balance report afterwards.
- The renderer hides roofs for one simple house shape. Generated houses open through `view()`.
