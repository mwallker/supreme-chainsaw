// The loading screen in stained glass: a bird, where one is going, a bar and what is being done, on a pale morning sky. It shows what it is told and loads nothing itself;
// load-stages.js does that. The bar is made by the glass generator: rail, fill and gem are the parts of glass/bar.js.
// It is the first thing a page shows, so it imports the painter alone and not glass.js, which brings the workers. The bar is small enough to paint at once.
import { BAR_BLUE } from '../data/glass.js';
import { BAR } from './glass/bar.js';
import { perform } from './glass/work.js';
import { registerComponent } from './registry.js';
import { COMPONENT } from './enums.js';
import { createDrawing, createView, wrap } from '../platform/view.js';
import { paintPixels } from '../platform/canvas.js';
import { pixelRatio, reducedMotion, screenRoot } from '../platform/page.js';
import { wait } from '../platform/time.js';
import { ELEMENT } from '../platform/enums.js';
import { clamp } from '../util.js';

const BIRD = `<svg viewBox="0 0 160 90" aria-hidden="true" fill="#204b9b">
<path d="M1 82Q40 60 71 52L11 14L64 32L26 0L97 27Q108 32 111 42L119 46Q133 34 144 43L160 45L143 48L121 63Q107 71 82 64L28 88L58 65Z"/>
<path fill="#438bec" d="M34 5L101 33L77 30ZM18 17L76 35L87 50ZM83 35L108 42L102 54ZM59 61L101 56L88 61L39 81ZM121 48L143 45L109 64Z"/>
<path fill="#8bdcff" d="M41 32L73 46L86 52L71 51ZM90 62L109 52L123 52L110 65ZM103 35L78 32L62 21ZM63 57L42 63L95 54Z"/>
<path fill="#123476" d="M78 32L35 6L68 30ZM73 53L61 47L95 53ZM121 49L136 42L144 45ZM39 81L78 58L68 59Z"/>
<circle cx="136" cy="43" r="1.2" fill="white"/></svg>`;
/** How long the bar takes to its new place, and the screen to go. The same times are in css/dawn-screen.css. */
const MOVE = 200, FADE = 250;
/** The seed is part of the design, see docs/UI-STYLE.md. */
export const BAR_SEED = 5;

/** The bar alone. `glass` replaces options of planBar() and paintGlass(). */
function createBar(glass) {
  const rail = createView(ELEMENT.CANVAS), fill = createView(ELEMENT.CANVAS), gem = createView(ELEMENT.CANVAS, { classes: 'gem' });
  const part = (classes, canvas) => createView(ELEMENT.BOX, { classes }, canvas);
  const view = createView(ELEMENT.BOX, { classes: 'dawn-bar', role: 'progressbar', label: 'Loading', valueMin: 0, valueMax: 100 }, part('rail', rail), part('reached', fill), part('rider', gem));
  let own = { seed: BAR_SEED, ...glass }, painted = '';
  function paint() {
    const ratio = Math.min(2, pixelRatio()), sign = JSON.stringify([own, ratio, rail.width, rail.height, gem.width]);
    if (sign === painted || !rail.width) return;
    painted = sign;
    for (const [canvas, options] of [[rail, { part: BAR.RAIL }], [fill, { part: BAR.FILL, colors: BAR_BLUE }], [gem, { part: BAR.GEM, field: 0 }]]) {
      paintPixels(canvas, perform({ ...options, ...own, width: canvas.width, height: canvas.height, ratio }).result);
    }
  }
  const unwatch = view.onResize(paint);
  return {
    view,
    set(percent) { view.setStyle('--reached', `${percent}%`).set({ valueNow: percent }); },
    update(changes) { own = { ...own, ...changes }; paint(); },
    dispose: unwatch,
  };
}

/**
 * Covers `parent`, an element or a view, or the page. `title` is where one is going. Returns:
 * `show(share, label)`: how far it has got, 0 to 1, and what is being done; `fail(text, retry)`: a sentence and a button in place of the bar; `glass(options)`: another look of the bar;
 * `title(text)`: another place to go to; `leave()`: fills the bar and fades out, a promise for the moment when it is gone; `remove()`: takes it away at once.
 */
export function createDawnScreen({ title, parent = screenRoot(), glass = {} }) {
  const bar = createBar(glass), said = createView(ELEMENT.PARAGRAPH, { classes: 'said', role: 'status' }), again = createView(ELEMENT.BUTTON, { text: 'Try again', hidden: true });
  const bird = createView(ELEMENT.BOX, { classes: 'bird' }, createDrawing(BIRD)), name = createView(ELEMENT.TITLE, { text: title });
  const view = createView(ELEMENT.BOX, { classes: 'dawn-screen' }, createView(ELEMENT.BOX, { classes: 'middle' }, bird, name, bar.view, said, again));
  wrap(parent).add(view);
  let percent = -1, forget = null;
  const say = (text) => { if (text !== undefined) said.setText(text); };
  const pause = (ms) => wait(reducedMotion() ? 0 : ms);
  const screen = {
    view,
    show(share, label) {
      const now = Math.round(clamp(share) * 100);
      if (now !== percent) bar.set(percent = now);
      again.set({ hidden: true }); bar.view.set({ hidden: false });
      say(label);
    },
    fail(text, retry) { bar.view.set({ hidden: true }); again.set({ hidden: false }); forget?.(); forget = again.onPress(() => retry?.()); say(text); },
    title(text) { name.setText(text); },
    glass: bar.update,
    async leave() { screen.show(1); await pause(MOVE); view.addClass('gone'); await pause(FADE); screen.remove(); },
    remove() { bar.dispose(); view.remove(); },
  };
  screen.show(0);
  return screen;
}

registerComponent(COMPONENT.LOADING_SCREEN, createDawnScreen);
