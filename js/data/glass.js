// @ts-check
// How the stained glass of the interface looks: the settings of each element. Change them here. The drawing is in js/ui/glass/, which keeps no
// settings of its own elements, and whoever puts an element together (js/ui/) takes the settings from this file.

// ---- the main menu. Each option is explained in docs/STAINED-GLASS.md; ui-components.html shows what it does and gives the values under "In code".
/** What the background of a menu and the frame of its selected option have in common. */
const MENU = Object.freeze({
  seed: 1, // the same seed gives the same picture
  variety: 1, // how far the seed may stray from the reference, 0 to 1
  detail: 1, // the amount of lines, 0 to 2
  smooth: false, // whether the arches flow into the straight lines
  texture: 1, // the clouds and flecks in the glass
  field: 1, // how solid the middle is, 0 to 1
  fade: 0, // how much of that the middle loses towards its centre
});
/** The background of a menu. */
export const MENU_PANEL = Object.freeze({ ...MENU, wash: 0 });
/** What goes round the option that is selected in it. `wash` is the blue that runs into the middle from the short sides. */
export const MENU_OPTION = Object.freeze({ ...MENU, wash: 1 });

// ---- colors: what all glass is painted with. Colors of one list run from deep to bright.
export const COLORS = Object.freeze({
  lead: ['#4f463d', '#978b7e', '#c6beb5', '#dcd6cf', '#fffdf8'],
  opal: '#ebeefc', sky: '#d2e6ff', lilac: '#e4def4', blush: '#f8e6ec', cream: '#fff6d8', glint: '#ffffff', opalEdge: '#aaa6bd',
  blue: ['#2740dc', '#2f62f4', '#4288fb', '#5cb0fe', '#94e2ff'], blueEdge: '#16246e',
  star: ['#1a2fc0', '#2458e6', '#4a9cfa', '#86dcff', '#d2ffff'],
  field: '#fefdfe', fieldShade: '#d9d9ea',
});
/** The same workshop at night: smoked glass in pewter. Replaces what it names in COLORS. */
export const NIGHT = Object.freeze({
  lead: ['#0c0d14', '#33363f', '#62666f', '#8f949c', '#e2e6ea'],
  opal: '#2c3350', sky: '#3b4a74', lilac: '#3d3557', blush: '#4a3850', cream: '#57506a', glint: '#7f8fb8', opalEdge: '#0d1020',
  field: '#171b2b', fieldShade: '#0c0f1a',
});
/** How light a tinted pane is from its deepest to its brightest, and how much of its color that has. */
export const DEPTHS = { day: { light: [.64, .76, .855, .925, .975], color: [1.05, .95, .7, .42, .18] }, night: { light: [.23, .34, .46, .59, .74], color: [.8, 1.05, 1.15, 1.1, .85] } };

/** The blue of the fill, from its beginning to its end: that of the corners and stars of the frames. Its lead is blue too, for pale lead would wash out so thin a bar. */
export const BAR_BLUE = Object.freeze({ lead: Object.freeze(['#122a6b', '#1f4190', '#3563c4', '#5f94ea', '#bfe0ff']), tint: Object.freeze(['#1c3390', ...COLORS.blue.slice(1, 4), '#7fd2ff']) });
