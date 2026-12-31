import { mulberry32 } from '../../rng.js';
import { dressInGlass, glassCanvas, MENU_OPTION, MENU_PANEL } from './glass.js';
import { planGlass } from './plan.js';

const OPTIONS = ['New campaign', 'Continue', 'Join a friend', 'Settings', 'Credits'];
/** The sliders: their title, range and initial value. Those in percent multiply what follows from the size by itself. */
const sliders = {
  width: ['Width', 240, 1100, 10, 460, 'px'], height: ['Height', 300, 1100, 10, 700, 'px'],
  optionWidth: ['Option width', 160, 700, 10, 330, 'px'], optionHeight: ['Option height', 36, 140, 2, 60, 'px'],
  variety: ['Variety', 0, 100, 5, 100, '%'], lead: ['Lead', 50, 200, 5, 100, '%'], border: ['Rail', 50, 200, 5, 100, '%'], corner: ['Corners', 60, 160, 5, 100, '%'],
  texture: ['Texture of the glass', 0, 200, 5, 100, '%'], wash: ['Blue in the option', 0, 100, 5, 100, '%'], field: ['Middle: solid', 0, 100, 5, 100, '%'], fade: ['Middle: fades to its centre', 0, 100, 5, 0, '%'],
};
const start = () => ({ seed: 1, ...Object.fromEntries(Object.entries(sliders).map(([id, s]) => [id, s[4]])) });
const make = (tag, props = {}, ...children) => { const el = Object.assign(document.createElement(tag), props); el.append(...children); return el; };

/** A main menu in stained glass over the scene, and its controls in `panel`. `changed()` is called when the address should be written anew. */
export function mountGlass(panel, { changed = () => {} } = {}) {
  const choice = start(), saved = new URLSearchParams(location.search).get('glass')?.split('-') || [];
  if (/^\d{1,10}$/.test(saved[0] || '') && +saved[0] < 2 ** 32) choice.seed = +saved[0];
  for (const word of saved.slice(1)) {
    const [, id, value] = /^([a-zA-Z]+)(\d+)$/.exec(word) || [];
    if (Object.hasOwn(sliders, id)) choice[id] = Math.min(sliders[id][2], Math.max(sliders[id][1], +value));
  }
  let shown = false, frames = [];

  // ---- the menu
  const buttons = OPTIONS.map((title) => make('button', { type: 'button' }, make('span', { textContent: title })));
  const menu = make('div', { id: 'glassMenu' }, make('h1', { textContent: 'Emberwake' }), make('div', { className: 'options' }, ...buttons));
  const stage = make('div', { id: 'glassStage', hidden: true }, menu);
  document.getElementById('ui').before(stage);
  const select = (button) => { for (const b of buttons) b.ariaCurrent = String(b === button); };
  for (const b of buttons) b.onpointerenter = b.onfocus = b.onclick = () => select(b);
  stage.addEventListener('keydown', (ev) => {
    const way = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
    if (!way) return;
    ev.preventDefault(); ev.stopPropagation();
    buttons[(buttons.findIndex((b) => b.ariaCurrent === 'true') + way + buttons.length) % buttons.length].focus();
  });
  select(buttons[0]);

  // ---- its controls
  const inputs = {}, row = (title, control, output) => { panel.append(make('label', {}, title, ...(output ? [output] : []), control)); return control; };
  const seed = row('Seed', make('input', { type: 'number', id: 'glassSeed', min: 0, max: 2 ** 32 - 1, required: true })), another = make('button', { textContent: 'Another one' });
  panel.append(another);
  for (const [id, [title, min, max, step, , unit]] of Object.entries(sliders)) {
    const output = make('output', { htmlFor: `glass-${id}` }), input = row(title, make('input', { type: 'range', id: `glass-${id}`, min, max, step }), output);
    inputs[id] = { input, say: () => { output.value = `${input.value}${unit === 'px' ? ' px' : unit}`; } };
    input.oninput = () => { choice[id] = input.valueAsNumber; inputs[id].say(); later(); };
  }
  const save = make('button', { textContent: 'Save as PNG' }), reset = make('button', { textContent: 'Reset' });
  panel.append(save, ' ', reset);
  seed.onchange = () => { if (!seed.checkValidity()) { seed.reportValidity(); return; } choice.seed = seed.valueAsNumber; apply(); };
  another.onclick = () => { choice.seed = Math.floor(mulberry32(choice.seed + 1)() * 1e5); apply(); };
  reset.onclick = () => { Object.assign(choice, start()); apply(); };
  save.onclick = async () => {
    for (const [name, options] of [['panel', order(false)], ['option', order(true)]]) {
      const blob = await new Promise((done) => glassCanvas({ ...options, ratio: 2 }).toBlob(done));
      const link = make('a', { href: URL.createObjectURL(blob), download: `glass-${name}-${choice.seed}.png` });
      link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }
  };

  /** What the generator is asked for: the panel, or the frame of an option. */
  function order(option) {
    const width = option ? choice.optionWidth : choice.width, height = option ? choice.optionHeight : choice.height, { usual } = planGlass({ width, height });
    return { ...(option ? MENU_OPTION : MENU_PANEL), width, height, seed: choice.seed, variety: choice.variety / 100, texture: choice.texture / 100,
      lead: usual.lead * choice.lead / 100, border: usual.border * choice.border / 100, corner: usual.corner * choice.corner / 100,
      ...(option ? { wash: choice.wash / 100 } : { field: choice.field / 100, fade: choice.fade / 100 }) };
  }
  let wait = 0;
  function later() { clearTimeout(wait); wait = setTimeout(apply, 60); }
  function apply() {
    clearTimeout(wait);
    seed.value = choice.seed;
    for (const [id, { input, say }] of Object.entries(inputs)) { input.value = choice[id]; say(); }
    menu.style.width = `${choice.width}px`; menu.style.height = `${choice.height}px`;
    for (const b of buttons) { b.style.width = `${choice.optionWidth}px`; b.style.height = `${choice.optionHeight}px`; }
    if (shown) {
      if (!frames.length) frames = [menu, ...buttons].map((el) => dressInGlass(el, order(el !== menu)));
      else frames.forEach((frame, i) => frame.update(order(i > 0)));
    }
    changed();
  }
  const api = {
    get shown() { return shown; },
    /** For the address: the seed, then what differs from the usual. */
    get address() { return [choice.seed, ...Object.entries(sliders).filter(([id, s]) => choice[id] !== s[4]).map(([id]) => id + choice[id])].join('-'); },
    show(on) {
      shown = on; stage.hidden = !on;
      if (!on) { for (const frame of frames) frame.dispose(); frames = []; }
      apply();
    },
  };
  apply();
  return api;
}
