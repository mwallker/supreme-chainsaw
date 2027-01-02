// Stained-glass frames for the interface. A frame is drawn from numbers alone, and the same options always give the same picture:
//
//     const glass = dressInGlass(panel, { ...MENU_PANEL, seed: 7 });   // a frame behind the content of an element, at whatever size that has
//     glass.update({ seed: 8 });  glass.dispose();
//     const canvas = glassCanvas({ width: 900, height: 1500, seed: 7 });   // or a picture by itself, at once
//     dressInGlass(panel, { ...MENU_PANEL, detail: .5 });   // with fewer lines
//
//     dressInGlass(slot, { ...SKILL_SLOT, tint: '#4aa3df', dark: true });   // a small square, all of it glass
//     dressInGlass(element, DARK_WINDOW);   // a whole window with its title
//     dressInGlass(header, { ...TITLE_GLASS, tint: '#1f8f8a' });   // a sheet without a frame, for behind a title
//
// Options for the shape are those of planGlass() in plan.js, or of planTile() and planSheet() in tile.js for a square and a sheet, and for the looks those of paintGlass() in paint.js.
import { workshop } from '../../render/buildings/workshop.js';
import { CUT } from './tile.js';
import { perform, roomIn } from './work.js';

/** The background of a menu, and what goes round the option that is selected in it. */
export const MENU_PANEL = Object.freeze({ seed: 1 });
export const MENU_OPTION = Object.freeze({ seed: 1, wash: 1 });
/** Squares that hold a picture. The many of a backpack stay behind their small pictures: a thin edge, fine grooves instead of lead, and muted, even glass. A skill has a rail with cut corners. */
export const ITEM_SLOT = Object.freeze({ cut: CUT.CELLS, seed: 4, cells: 6, heart: .42, sunk: 1, seam: .85, relief: .35, tone: .1, vivid: .7, texture: .35, facets: 1, grain: 1, lead: 1.5, border: 0, corner: 0 });
/** What dark item slots add to that: glass of middling depth in a thin edge of bronze, so that the slots stand out from the dark field. */
export const BRONZE_GLASS = Object.freeze({ lift: .4, colors: Object.freeze({ lead: ['#1d1715', '#66574a', '#96836d', '#b7a28a', '#e3d2b8'] }) });
export const SKILL_SLOT = Object.freeze({ cut: CUT.CELLS, seed: 3 });
/** Behind the title of a window: a sheet without a frame, of brushed glass in one color and two that go with it. */
export const TITLE_GLASS = Object.freeze({ sheet: true, seed: 20, tint: '#c96a1c', dark: true });

/** The glass of a whole window with its title, see window.js. `dark` takes the same in smoked glass and pewter. */
export const LIGHT_WINDOW = Object.freeze({ window: true, seed: 3 });
export const DARK_WINDOW = Object.freeze({ ...LIGHT_WINDOW, dark: true });

function draw(canvas, { width, height, data }) {
  canvas.width = width; canvas.height = height;
  canvas.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0);
  return canvas;
}

/** A canvas with a frame, painted before this returns. For a large one that takes about a second: see dressInGlass() for a way that keeps the page going. */
export const glassCanvas = (options) => draw(document.createElement('canvas'), perform(options).result);

let shop = null;
/** Small pictures by their options, `KEEP` pixels in all. The options of a menu are mostly of one size, so they share one, and so do slots of one color. */
const kept = new Map(), KEEP = 1e7, SMALL = 6e5;
let pixels = 0;
function forget(key) { pixels -= kept.get(key)?.size ?? 0; kept.delete(key); }
function paint(task) {
  const key = JSON.stringify(Object.entries(task).sort(([a], [b]) => (a < b ? -1 : 1)));
  if (kept.has(key)) return kept.get(key).made;
  shop ??= workshop(null, { thread: new URL('./glass-thread.js', import.meta.url), act: perform, most: 2, what: 'Stained-glass frames' });
  const made = shop.run([task]).ready.then((list) => list?.[0]);
  const size = task.width * task.height * task.ratio ** 2;
  if (size <= SMALL) {
    kept.set(key, { made, size }); pixels += size;
    made.catch(() => forget(key));
    while (pixels > KEEP) forget(kept.keys().next().value);
  }
  return made;
}

/**
 * Puts a frame behind the content of `element` and keeps it at the size of that. The element gets `--glass-x` and `--glass-y`, how far the lead reaches in
 * from its sides and from its top and bottom, for its padding. The canvas has the class `glass`. While a new size is painted, the old picture is stretched.
 */
export function dressInGlass(element, options = {}) {
  let own = { ...options }, asked = 0, gone = false;
  const canvas = Object.assign(document.createElement('canvas'), { className: 'glass' });
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', zIndex: '-1', pointerEvents: 'none' });
  element.style.isolation = 'isolate'; // or the canvas would lie behind the background of the page
  element.prepend(canvas);

  function refresh() {
    const width = element.offsetWidth, height = element.offsetHeight;
    if (gone || width < 16 || height < 16) return Promise.resolve(); // hidden, or not laid out yet
    // Asked only here: an element that is not in the page yet has no position to read, and the canvas would fill what is around it.
    if (getComputedStyle(element).position === 'static') element.style.position = 'relative';
    const task = { ...own, width, height, ratio: own.ratio ?? Math.min(2, devicePixelRatio || 1) }, turn = ++asked, content = roomIn(task);
    element.style.setProperty('--glass-x', `${content.x.toFixed(1)}px`);
    element.style.setProperty('--glass-y', `${content.y.toFixed(1)}px`);
    return paint(task).then((picture) => { if (picture && turn === asked && !gone) draw(canvas, picture); });
  }
  let wait = 0;
  const watch = new ResizeObserver(() => { clearTimeout(wait); wait = setTimeout(refresh, canvas.dataset.done ? 80 : 0); canvas.dataset.done = 'true'; });
  watch.observe(element, { box: 'border-box' });
  return {
    canvas,
    /** Changes some of the options. A promise for the moment when the picture is there. */
    update(changes = {}) { own = { ...own, ...changes }; return refresh(); },
    dispose() { gone = true; clearTimeout(wait); watch.disconnect(); canvas.remove(); for (const name of ['--glass-x', '--glass-y']) element.style.removeProperty(name); },
  };
}
