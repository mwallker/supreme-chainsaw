// The loading screen, for the campaign and the playground: it covers the page while the renderer loads a world (`r.loading`, see
// render/world-loader.js), says what is being done and how far it has got, and keeps the keys and the pointer from the game meanwhile.
// Mounting it tells the renderer to load new maps in stages. A page that builds its world itself, with `resetWorld()`, gets the screen
// for its first world and for what it builds inside `cover()`.

const SHEET = new URL('../../css/loading-screen.css', import.meta.url).href;
const FREE = /^F\d+$/; // F3 for the performance panel, F5 to reload and F12 for the tools stay free
const HELD = ['keydown', 'keypress']; // not keyup: a key that was down when the load began must still be let go

/** The usual face of the screen, in plum and bronze. */
function emberFace(parent) {
  if (!document.querySelector(`link[href="${SHEET}"]`)) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: SHEET }));
  const element = document.createElement('div');
  element.className = 'loading-screen';
  element.setAttribute('role', 'progressbar');
  element.setAttribute('aria-valuemin', '0');
  element.setAttribute('aria-valuemax', '100');
  element.innerHTML = '<div class="loading-card"><div class="ember"><i></i></div><h2>Entering the world</h2><div class="what"></div><div class="bar"><b></b></div></div>';
  parent.append(element);
  const what = element.querySelector('.what'), bar = element.querySelector('.bar b');
  return {
    element,
    show(share, label) {
      if (label !== undefined) what.textContent = label;
      bar.style.transform = `scaleX(${share})`;
      element.setAttribute('aria-valuenow', String(Math.round(share * 100)));
    },
    remove() { element.remove(); },
  };
}

/** Shows the screen whenever the renderer `r` loads a world. `holdKeys` keeps the keys from the page meanwhile. `face` is another look, such as that of
 * dawn-screen.js: { element, show(share, label), remove() }. If it is on view already, `from` is how far its bar has got, and the first world fills the rest. Returns { cover(), remove() }. */
export function mountLoadingScreen(r, parent = document.body, { holdKeys = true, face = emberFace(parent), from = 0 } = {}) {
  r.staged = true;
  const screen = face.element;
  const hold = (e) => { if (!screen.hidden && !screen.classList.contains('gone') && !FREE.test(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); } };
  if (holdKeys) for (const type of HELD) addEventListener(type, hold, true);
  // `held` keeps the screen up before a load has begun: a renderer without a world shows it at once, before its first frame starts
  // the load, and so does `cover()`. `waits` is for a page that builds its first world itself: then the screen waits for the rest.
  let start = from, top = 0; // the first world never takes the bar back
  let held = !r.builtMap, waits = held, shown = held ? 'held' : null, label = null, share = -1, frame = 0, fading = 0;
  const show = () => {
    clearTimeout(fading);
    screen.hidden = false;
    screen.classList.remove('gone');
    share = -1;
  };
  if (held) show(); else screen.hidden = true;
  const watch = () => {
    frame = requestAnimationFrame(watch);
    const load = r.loading, on = !!load && !load.done;
    if (on) {
      held = false;
      if (shown !== load) { shown = load; show(); } // a new load: at once, without fading in
      if (load.label && load.label !== label) face.show(start + (1 - start) * top, label = load.label);
      const now = Math.round(load.progress * 100);
      if (now !== share) { share = now; top = start ? Math.max(top, now / 100) : now / 100; face.show(start + (1 - start) * top); }
    } else if (held && waits && r.builtMap) { // the page built its world at once: wait behind the screen for the rest of it
      held = waits = false;
      r.settleWorld();
    } else if (shown && !held) {
      shown = null;
      face.show(1);
      start = top = 0;
      screen.classList.add('gone');
      fading = setTimeout(() => { screen.hidden = true; }, 500);
    }
  };
  watch();
  return {
    /** Shows the screen first and runs `work` once it is on view: for a page that builds its world at once, as the playground does. */
    cover(work) {
      held = true; shown = 'held';
      show();
      requestAnimationFrame(() => requestAnimationFrame(() => { try { work(); } finally { held = false; if (!r.loading) r.settleWorld(); } }));
    },
    remove() {
      cancelAnimationFrame(frame);
      clearTimeout(fading);
      for (const type of HELD) removeEventListener(type, hold, true);
      face.remove();
      r.staged = false;
    },
  };
}
