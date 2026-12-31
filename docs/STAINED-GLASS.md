# Stained-glass frames

Frames for menus, drawn from numbers: opal and blue glass in pale lead, after the picture the user gave on 2026-12-30. To see and change them, open
`ui-components.html`: **Main menu**, **Panel** and **Menu option** are made of them. The address keeps what is changed, and **In code** gives the options to copy.

```js
import { dressInGlass, glassCanvas, MENU_OPTION, MENU_PANEL } from './js/ui/glass/glass.js';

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
| `colors` | Replaces some of `COLORS` in `paint.js` | |
| `ratio` | Device pixels per CSS pixel | the screen's, at most 2; `glassCanvas` 1 |

`plan.js` says where the lead runs, `paint.js` turns that into pixels, and `glass.js` puts them on a page. The first two need no browser. The styles of a menu are in
`css/glass-menu.css`.
