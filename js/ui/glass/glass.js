// Stained-glass frames for the interface. A frame is drawn from numbers alone, and the same options always give the same picture:
//
//     const glass = dressInGlass(panel, { ...MENU_PANEL, seed: 7 });   // a frame behind the content of an element, at whatever size that has
//     glass.update({ seed: 8 });  glass.dispose();
//     const canvas = glassCanvas({ width: 900, height: 1500, seed: 7 });   // or a picture by itself, at once
//     dressInGlass(panel, { ...MENU_PANEL, detail: .5 });   // with fewer lines
//
// Options for the shape are those of planGlass() in plan.js, and for the looks those of paintGlass() in paint.js.
import { workshop } from '../../render/buildings/workshop.js';
import { planGlass } from './plan.js';
import { perform } from './work.js';

/** The background of a menu, and what goes round the option that is selected in it. */
export const MENU_PANEL = Object.freeze({ seed: 1 });
export const MENU_OPTION = Object.freeze({ seed: 1, wash: 1 });

function draw(canvas, { width, height, data }) {
  canvas.width = width; canvas.height = height;
  canvas.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0);
  return canvas;
}

/** A canvas with a frame, painted before this returns. For a large one that takes about a second: see dressInGlass() for a way that keeps the page going. */
export const glassCanvas = (options) => draw(document.createElement('canvas'), perform(options).result);

let shop = null;
/** Small pictures by their options. The options of a menu are mostly of one size, so they share one. */
const kept = new Map(), KEEP = 16, SMALL = 6e5;
function paint(task) {
  const key = JSON.stringify(Object.entries(task).sort(([a], [b]) => (a < b ? -1 : 1)));
  if (kept.has(key)) return kept.get(key);
  shop ??= workshop(null, { thread: new URL('./glass-thread.js', import.meta.url), act: perform, most: 2, what: 'Stained-glass frames' });
  const made = shop.run([task]).ready.then((list) => list?.[0]);
  if (task.width * task.height * task.ratio ** 2 <= SMALL) {
    kept.set(key, made);
    made.catch(() => kept.delete(key));
    if (kept.size > KEEP) kept.delete(kept.keys().next().value);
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
  if (getComputedStyle(element).position === 'static') element.style.position = 'relative';
  element.style.isolation = 'isolate'; // or the canvas would lie behind the background of the page
  element.prepend(canvas);

  function refresh() {
    const width = element.offsetWidth, height = element.offsetHeight;
    if (gone || width < 16 || height < 16) return Promise.resolve(); // hidden, or not laid out yet
    const task = { ...own, width, height, ratio: own.ratio ?? Math.min(2, devicePixelRatio || 1) }, turn = ++asked, { content } = planGlass(task);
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
