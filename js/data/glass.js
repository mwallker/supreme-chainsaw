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
