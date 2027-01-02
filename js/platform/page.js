// The page as a whole, through the adapter: its keys, its size, its address and what the player's system asks for.
import { keyOf } from './keys.js';
import { wrap } from './view.js';

/** What covers everything: views go here that belong to no other. */
export const screenRoot = () => wrap(document.body);

/** The view of what the page has under this id, or null. */
export function findById(id) {
  const node = document.getElementById(id);
  return node && wrap(node);
}

const listen = (target, type, run, capture = false) => {
  target.addEventListener(type, run, capture);
  return () => target.removeEventListener(type, run, capture);
};
/** Calls `run(key)`, see keys.js, for every key that goes down, or with `up` comes up. `page` stands in for the window in tests. */
export const onKeys = (run, { up = false, capture = false, page = window } = {}) => listen(page, up ? 'keyup' : 'keydown', (event) => run(keyOf(event)), capture);
/** Keeps from the rest of the page every key for which `holds(key)` says so, before anyone else hears it. Not those that come up. */
export function holdKeys(holds) {
  const heard = (event) => { const key = keyOf(event); if (holds(key)) { key.consume(); key.halt(); } };
  const all = ['keydown', 'keypress'].map((type) => listen(window, type, heard, true));
  return () => all.forEach((off) => off());
}
/** The page is left: no key will be heard to come up. */
export const onPageLeft = (run, page = window) => listen(page, 'blur', () => run());
/** Calls `run` for a pointer that goes down anywhere outside of `view`. */
export const onPressOutside = (view, run) => listen(document, 'pointerdown', (event) => { if (!view.native.contains(event.target)) run(); }, true);
export const onPageResize = (run) => listen(window, 'resize', () => run());

export const pageSize = () => ({ width: innerWidth, height: innerHeight });
/** Pixels of the screen for one of the page. */
export const pixelRatio = () => window.devicePixelRatio || 1;
export const pageAddress = () => location.href;
/** Goes to another address, or loads the page again. */
export const goTo = (address) => location.assign(address);
/** Every view of the page with this class. */
export const withClass = (name) => Array.from(document.getElementsByClassName(name), wrap);
/** A screen that is touched, with no pointer that could hover. */
export const noHover = () => matchMedia('(hover: none)').matches;
/** What a pointer is over: where it is, the view nearest to it that keeps `data`, and whether it is on a view itself. */
const hit = (event, at = event) => ({
  x: at.clientX, y: at.clientY,
  nearest(data) { const node = event.target.closest?.(`[data-${data}]`); return node ? wrap(node) : null; },
  on: (view) => event.target === view.native,
});
export const onPointerMove = (run) => listen(document, 'mousemove', (event) => run(hit(event)));
/** A button of the pointer goes down anywhere, before anyone else hears of it. */
export const onPointerDown = (run) => listen(document, 'mousedown', (event) => run(hit(event)), true);
export const onTouchStart = (run) => {
  const heard = (event) => run(hit(event, event.touches[0]));
  document.addEventListener('touchstart', heard, { passive: true });
  return () => document.removeEventListener('touchstart', heard);
};
/** The pointer is a finger. */
export const coarsePointer = () => matchMedia('(pointer: coarse)').matches;
/** Asks the player yes or no. */
export const ask = (question) => confirm(question);
/** Puts a text where it can be pasted from. The promise is kept once it is there; without the right to do so nothing happens. */
export const copyText = (text) => navigator.clipboard?.writeText(text) ?? new Promise(() => {});
export const reload = () => location.reload();
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
