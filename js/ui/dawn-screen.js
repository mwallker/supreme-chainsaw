// The loading screen in stained glass: a bird, where one is going, a bar and what is being done, on a pale morning sky. It shows what it is told and loads nothing itself;
// load-stages.js does that. The bar is made by the glass generator: rail, fill and gem are the parts of glass/bar.js.
// It is the first thing a page shows, so it imports the painter alone and not glass.js, which brings the workers. The bar is small enough to paint at once.
import { BAR, BAR_BLUE } from './glass/bar.js';
import { perform } from './glass/work.js';
import { registerComponent } from './registry.js';
import { COMPONENT } from './enums.js';

const make = (tag, props = {}, ...children) => { const el = Object.assign(document.createElement(tag), props); el.append(...children); return el; };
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
  const rail = make('canvas'), fill = make('canvas'), gem = make('canvas', { className: 'gem' });
  const element = make('div', { className: 'dawn-bar', role: 'progressbar', ariaLabel: 'Loading', ariaValueMin: '0', ariaValueMax: '100' },
    make('div', { className: 'rail' }, rail), make('div', { className: 'reached' }, fill), make('div', { className: 'rider' }, gem));
  let own = { seed: BAR_SEED, ...glass }, painted = '';
  function paint() {
    const ratio = Math.min(2, devicePixelRatio || 1), sign = JSON.stringify([own, ratio, rail.clientWidth, rail.clientHeight, gem.clientWidth]);
    if (sign === painted || !rail.clientWidth) return;
    painted = sign;
    for (const [canvas, options] of [[rail, { part: BAR.RAIL }], [fill, { part: BAR.FILL, colors: BAR_BLUE }], [gem, { part: BAR.GEM, field: 0 }]]) {
      const { width, height, data } = perform({ ...options, ...own, width: canvas.clientWidth, height: canvas.clientHeight, ratio }).result;
      canvas.width = width; canvas.height = height;
      canvas.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0);
    }
  }
  const watch = new ResizeObserver(paint);
  watch.observe(element);
  return {
    element,
    set(percent) { element.style.setProperty('--reached', `${percent}%`); element.ariaValueNow = String(percent); },
    update(changes) { own = { ...own, ...changes }; paint(); },
    dispose() { watch.disconnect(); },
  };
}

/**
 * Covers `parent`, or the page. `title` is where one is going. Returns:
 * `show(share, label)`: how far it has got, 0 to 1, and what is being done; `fail(text, retry)`: a sentence and a button in place of the bar; `glass(options)`: another look of the bar;
 * `title(text)`: another place to go to; `leave()`: fills the bar and fades out, a promise for the moment when it is gone; `remove()`: takes it away at once.
 */
export function createDawnScreen({ title, parent = document.body, glass = {} }) {
  const bar = createBar(glass), said = make('p', { className: 'said', role: 'status' }), again = make('button', { type: 'button', textContent: 'Try again', hidden: true });
  const bird = make('div', { className: 'bird' }), name = make('h1', { textContent: title });
  bird.innerHTML = BIRD;
  const element = make('div', { className: 'dawn-screen' }, make('div', { className: 'middle' }, bird, name, bar.element, said, again));
  parent.append(element);
  let percent = -1;
  const say = (text) => { if (text !== undefined && said.textContent !== text) said.textContent = text; };
  const wait = (ms) => new Promise((done) => setTimeout(done, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms));
  const screen = {
    element,
    show(share, label) {
      const now = Math.round(Math.min(1, Math.max(0, share)) * 100);
      if (now !== percent) bar.set(percent = now);
      again.hidden = true; bar.element.hidden = false;
      say(label);
    },
    fail(text, retry) { bar.element.hidden = true; again.hidden = false; again.onclick = retry; say(text); },
    title(text) { name.textContent = text; },
    glass: bar.update,
    async leave() { screen.show(1); await wait(MOVE); element.classList.add('gone'); await wait(FADE); screen.remove(); },
    remove() { bar.dispose(); element.remove(); },
  };
  screen.show(0);
  return screen;
}

registerComponent(COMPONENT.LOADING_SCREEN, createDawnScreen);
