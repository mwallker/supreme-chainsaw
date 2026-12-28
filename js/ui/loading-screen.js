// The loading screen, for the campaign and the playground: it covers the page while the renderer loads a world (`r.loading`, see
// render/world-loader.js), says what is being done and how far it has got, and keeps the keys and the pointer from the game meanwhile.
// Mounting it tells the renderer to load new maps in stages.

const SHEET = new URL('../../css/loading-screen.css', import.meta.url).href;
const FREE = /^F\d+$/; // F3 for the performance panel, F5 to reload and F12 for the tools stay free

/** Shows the screen whenever the renderer `r` loads a world. Returns { remove() }. */
export function mountLoadingScreen(r, parent = document.body) {
  if (!document.querySelector(`link[href="${SHEET}"]`)) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: SHEET }));
  r.staged = true;
  const screen = document.createElement('div');
  screen.className = 'loading-screen';
  screen.setAttribute('role', 'progressbar');
  screen.setAttribute('aria-valuemin', '0');
  screen.setAttribute('aria-valuemax', '100');
  screen.innerHTML = '<div class="loading-card"><div class="ember"><i></i></div><h2>Entering the world</h2><div class="what"></div><div class="bar"><b></b></div></div>';
  parent.append(screen);
  const what = screen.querySelector('.what'), bar = screen.querySelector('.bar b');
  const hold = (e) => { if (!screen.hidden && !screen.classList.contains('gone') && !FREE.test(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); } };
  for (const type of ['keydown', 'keyup', 'keypress']) addEventListener(type, hold, true);
  // `held` keeps the screen up before a load has begun: a renderer without a world shows it at once, before its first frame starts
  // the load, and so does `cover()`.
  let held = !r.builtMap, shown = held ? 'held' : null, label = null, share = -1, frame = 0, fading = 0;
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
      if (load.label !== label) what.textContent = label = load.label;
      const now = Math.round(load.progress * 100);
      if (now !== share) { share = now; bar.style.transform = `scaleX(${now / 100})`; screen.setAttribute('aria-valuenow', String(now)); }
    } else if (shown && !held) {
      shown = null;
      bar.style.transform = 'scaleX(1)';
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
      requestAnimationFrame(() => requestAnimationFrame(() => { held = false; work(); }));
    },
    remove() {
      cancelAnimationFrame(frame);
      clearTimeout(fading);
      for (const type of ['keydown', 'keyup', 'keypress']) removeEventListener(type, hold, true);
      screen.remove();
      r.staged = false;
    },
  };
}
