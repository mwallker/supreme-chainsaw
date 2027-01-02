// The page as a whole, through the adapter: its keys, its size, its address and what the player's system asks for.
import { keyOf } from './keys.js';
import { nativeOf, wrap } from './view.js';

/** What covers everything: views go here that belong to no other. */
export const screenRoot = () => wrap(document.body);

/** The page itself, for the properties of style that all of it reads. */
export const pageRoot = () => wrap(document.documentElement);
/** Calls `run({ left, top, width, height })` with the part of the page that is seen, now and whenever the player zooms or moves it, where that is told. */
export function onVisiblePart(run) {
  const part = window.visualViewport;
  if (!part) return;
  const tell = () => run({ left: part.offsetLeft, top: part.offsetTop, width: part.width, height: part.height });
  tell();
  part.addEventListener('resize', tell);
  part.addEventListener('scroll', tell);
}
/** Shows another address for the page without loading it. */
export const showAddress = (address) => history.replaceState(null, '', address);
/** Tells the player something that they have to close. */
export const tell = (message) => alert(message);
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
export const onKeys = (run, { up = false, capture = false, page = globalThis } = {}) => listen(page, up ? 'keyup' : 'keydown', (event) => run(keyOf(event)), capture);
/** Keeps from the rest of the page every key for which `holds(key)` says so, before anyone else hears it. Not those that come up. */
export function holdKeys(holds) {
  const heard = (event) => { const key = keyOf(event); if (holds(key)) { key.consume(); key.halt(); } };
  const all = ['keydown', 'keypress'].map((type) => listen(window, type, heard, true));
  return () => all.forEach((off) => off());
}
/** The page is left: no key will be heard to come up. */
export const onPageLeft = (run, page = globalThis) => listen(page, 'blur', () => run());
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
  on: (view) => event.target === nativeOf(view),
  within: (view) => nativeOf(view).contains(event.target),
});
export const onPointerMove = (run, { capture = false } = {}) => listen(document, 'mousemove', (event) => run(hit(event)), capture);
/** A button of the pointer comes up, wherever that is. */
export const onPointerUp = (run) => listen(globalThis, 'mouseup', (event) => run({ x: event.clientX, y: event.clientY, primary: event.button === 0 }));
/** A button of the pointer goes down anywhere: before anyone else hears of it, unless `capture` is off. */
export const onPointerDown = (run, { capture = true } = {}) => listen(document, 'mousedown', (event) => run(hit(event)), capture);
export const onTouchStart = (run) => {
  const heard = (event) => run(hit(event, event.touches[0]));
  document.addEventListener('touchstart', heard, { passive: true });
  return () => document.removeEventListener('touchstart', heard);
};
/** Whether `view` is what a pointer at this place would reach, with nothing over it. */
export const isOnTop = (view, x, y) => document.elementFromPoint(x, y) === nativeOf(view);
/** A short shake of the device, where it can. */
export function vibrate(ms) { if (navigator.vibrate) try { navigator.vibrate(ms); } catch { /* not allowed here */ } }
/** The pointer is a finger. */
export const coarsePointer = () => matchMedia('(pointer: coarse)').matches;
/** Asks the player yes or no. */
export const ask = (question) => confirm(question);
/** Puts a text where it can be pasted from. The promise is kept once it is there; without the right to do so nothing happens. */
export const copyText = (text) => navigator.clipboard?.writeText(text) ?? new Promise(() => {});
export const reload = () => location.reload();
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Calls `run` when the page goes out of sight or comes back. */
export const onVisibilityChange = (run) => document.addEventListener?.('visibilitychange', () => run());
/** Calls `run(entry)` for every long frame, with what the browser tells of it. Returns what stops that, or null where it is not told. */
export function watchLongFrames(run) {
  if (!globalThis.PerformanceObserver?.supportedEntryTypes?.includes('long-animation-frame')) return null;
  const watch = new PerformanceObserver((list) => { for (const entry of list.getEntries()) run(entry); });
  watch.observe({ type: 'long-animation-frame' });
  return () => watch.disconnect();
}
/** The bytes that scripts hold, or null where that is not told. */
export const scriptMemory = () => performance.memory?.usedJSHeapSize ?? null;
/** The size of the screen, which may change when the page moves to another. */
export const screenSize = () => ({ width: globalThis.screen?.width, height: globalThis.screen?.height });
/** Saves a blob as a file of this name. */
export function saveFile(blob, name) {
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
/** Calls `run` when the page is about to be closed or left for good. */
export const onPageClosing = (run) => globalThis.addEventListener('beforeunload', () => run());
/** Brings in a script that is not a module, by its address. */
export const loadScript = (src) => new Promise((done, fail) => {
  const script = Object.assign(document.createElement('script'), { src, onload: () => done(), onerror: () => fail(new Error(`Could not load ${src}`)) });
  document.head.appendChild(script);
});
/** Calls `run(message)` for an error that nothing caught. */
export const onPageError = (run, { once = false } = {}) => globalThis.addEventListener('error', (event) => run(event.message), { once });
/** Calls `run(reason)` for a promise that failed with nobody to hear of it. */
export const onUnheardFailure = (run) => globalThis.addEventListener('unhandledrejection', (event) => run(event.reason));
/** Loads a font, written as the style sheet writes it, such as `16px Bellwake`. */
export const loadFont = (font) => document.fonts.load(font);
/** How many threads the machine runs at once, or null where that is not told. */
export const processorCount = () => globalThis.navigator?.hardwareConcurrency ?? null;
