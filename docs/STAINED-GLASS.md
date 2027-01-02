# Stained-glass frames

Frames for menus, drawn from numbers: opal and blue glass in pale lead, after the picture the user gave on 2026-12-30. To see and change them, open
`ui-components.html`: **Main menu**, **Panel** and **Menu option** are made of them. The address keeps what is changed, and **In code** gives the options to copy.

```js
import { MENU_OPTION, MENU_PANEL } from './js/data/glass.js'; // the settings: change the menu's look there
import { dressInGlass, glassCanvas } from './js/ui/glass/glass.js';

const frame = dressInGlass(panel, { ...MENU_PANEL, seed: 7 }); // behind the content of an element, and always at its size
frame.update({ seed: 8 });
frame.dispose();
const canvas = glassCanvas({ width: 900, height: 1500, seed: 7 }); // a picture by itself, painted at once
```

`dressInGlass` paints in a worker. It gives the element `--glass-x` and `--glass-y`, how far the lead reaches in, for its padding.

Which options suit which element is in the [interface guide](UI-STYLE.md#frames).

| Option | Meaning | Left out |
|---|---|---|
| `width`, `height` | Size in CSS pixels. `dressInGlass` takes that of the element | |
| `seed` | The same seed gives the same picture, and keeps its character at other sizes | 1 |
| `variety` | How far the seed may stray from the proportions of the reference, 0 to 1 | 1 |
| `lead`, `border`, `corner` | Width of the lead and of the rail, and the reach of the corners, in pixels | from the size; with `detail` below 1 the rail and the corners draw in towards the edge |
| `upright` | Stars at the top and bottom instead of the sides | on the short sides |
| `detail` | How many lines there are: 0 is the frame, the arches and the stars alone, 2 as many as find room | 1, as in the reference |
| `fan`, `fanSide` | Lines from each corner knot to the side with the star, and to the other | by `detail` and seed |
| `ties`, `drops` | Short lines across the cells of a fan, and blue drops along each long side | by `detail` and seed |
| `strips`, `arms` | Strips of a rail, 1 or 2, and whether the lead of the star runs on beyond it | by `detail` |
| `smooth` | `true`: the arches flow into the straight lines. `false`: they cross them at an angle and sweep on, as in the reference | `false` |
| `texture` | Strength of the clouds and flecks in the glass | 1 |
| `field`, `fade` | How solid the middle is, and how much of that it loses towards its centre | 1, 0 |
| `wash` | Blue that runs into the middle from the short sides | 0, in `MENU_OPTION` 1 |
| `colors` | Replaces some of `COLORS` in `js/data/glass.js` | |
| `ratio` | Device pixels per CSS pixel | the screen's, at most 2; `glassCanvas` 1 |

## Squares

A slot for an item or a skill is glass all over, cut as the painted slots of the game are, with one large pane in the middle for the picture. An order with a `cut` is a
square. **Backpack**, **Skill bar**, **Item slot** and **Skill slot** on `ui-components.html` show them.

```js
import { ITEM_SLOT, SKILL_SLOT } from './js/data/glass.js';
import { dressInGlass } from './js/ui/glass/glass.js';
import { createSlot, SLOT } from './js/ui/slot.js';

dressInGlass(element, { ...SKILL_SLOT, tint: '#4aa3df', dark: true }); // the glass alone
const slot = createSlot({ kind: SLOT.SKILL, picture: skillIcon('rain'), title: 'Rain', tint: '#4aa3df', cost: 3, key: 7, pressed: () => {} }); // with all that stands on it
slot.update({ selected: true });
slot.dispose();
```

| Option | Meaning | Left out |
|---|---|---|
| `cut` | `'cells'`, the standard for slots: every spot belongs to the nearest of a few points (Voronoi). `'triangles'`: the points are joined (Delaunay) | `'cells'` in both presets |
| `tint` | Color of the panes. Five depths are worked out from it, and yellow turns to amber in the shade | the color of a common item |
| `cells`, `heart` | Panes round the middle one, and how large that is | 8, .36 |
| `slant`, `regular` | How far the panes stretch along the rising diagonal, and how even they are | 1.5, .5 |
| `sunk` | How far the lines between the panes sink into the glass: 0 is lead on it, 1 a groove in it that goes from dark to a bright lip in the color of the glass | 0; `ITEM_SLOT` 1 |
| `vivid` | How much of its color the tint keeps | 1; `ITEM_SLOT` .65 |
| `relief`, `tone` | How much the panes differ, and all of them lighter or darker, -1 to 1 | 1, 0 |
| `lead`, `border`, `corner` | Width of the outer lead and of the rail, and how much of each corner is cut off, in pixels | from the size; `ITEM_SLOT` has no rail |
| `seam` | Lines between the panes as a share of `lead` | .6; `ITEM_SLOT` .85 |
| `lit` | Blue corners, for what is selected. Needs `corner` | `false` |
| `facets`, `grain` | Flat planes within each pane, whose tone changes in steps, and a fine grain as of paint | 1 for items, 0 for skills |
| `lift` | Makes dark glass lighter, 0 to 1. `BRONZE_GLASS` has it for dark item slots, with an edge of bronze | 0 |

Of 16 layouts that a seed gives, the one with the fewest splinters is taken.

## Sheets

A sheet has no frame: brushed glass from edge to edge, for behind the title of a window. **Title of a window** on `ui-components.html` shows it.

```js
dressInGlass(header, { ...TITLE_GLASS, tint: '#0f8f8c' });
```

| Option | What it does | Usual |
|---|---|---|
| `tint` | The main color. A dull one and one a little aslant of it are made from it | amber |
| `pane`, `stretch` | Height of a pane in pixels, and how many times as wide it is | 62, 2.1 |
| `loose`, `bow` | How far panes stray from even rows, and how much the lines bend | .95, .05 |
| `relief`, `vivid`, `texture`, `lead` | Difference in tone, strength of color, brush strokes, width of the lines in pixels | 1, 1, 1, 1.6 |

Panes are laid out from the middle, so a wider window shows more of the same glass and nothing is stretched.

## Windows

A whole window in one picture, after the main menu but lighter: a thin edge that dips to a small star, a curve of opal glass in each corner. It has no title.
**Backpack** on `ui-components.html` shows it.

```js
dressInGlass(element, DARK_WINDOW); // or LIGHT_WINDOW
```

`lead` is the width of the lines, 1.9 px. `windowRoom()` in `window.js` says where the content starts. The styles are in `css/glass-window.css`.

`{ ...DARK_WINDOW, close: true }` is the round button that closes it: two rings and a cross of lead on opal glass, `planClose()` in `window.js`. **Close button** on `ui-components.html` shows it. `createCloseButton()` in `js/ui/close-button.js` builds it.
`{ ...DARK_WINDOW, plate: true }` is a plate for a button, a field or a list inside of a window: a thin edge with a curve of opal glass in each corner, `planPlate()`. See **Controls in a window**, `js/ui/glass-plate.js`.
A line of a plan can have a `tone`, which makes its lead lighter or darker than the rest.

## Progress bars

A task with a `part` of `BAR` in `bar.js` is a piece of a progress bar: `RAIL` is a strip of opal panes, `FILL` the same panes lit in blue, and `GEM` the stone that rides on them. Rail and fill of one seed are cut alike, so the bar lights up
pane by pane. **Loading screen** on `ui-components.html` shows them. `createDawnScreen()` in `js/ui/dawn-screen.js` builds the screen, which `mountLoadingScreen()` uses in the campaign and the playground, and `loadStages()` in `js/ui/load-stages.js` loads and counts. `pane`, `loose` and `slant` are the length of a pane in pixels, how far the lengths stray, and how far the seams lean.

## Dark glass

`dark: true` takes smoked glass in pewter, `NIGHT` in `js/data/glass.js`, for squares and for frames. Blue corners of a frame, and stars, stay as they are.

## Files

`js/data/glass.js` holds the settings of each element and the colors. In `js/ui/glass/`, `plan.js` says where the lead runs, `paint.js` turns that into pixels, and `glass.js` puts them on a page. `tile.js` plans the squares and the sheets, `window.js` whole windows, `bar.js` progress bars. Only `glass.js` needs a browser. The styles of a menu are in
`css/glass-menu.css`, those of a smoked window in `css/smoked-window.css`.
