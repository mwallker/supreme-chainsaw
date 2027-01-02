// The settings of the player: the picture, how fine the nearest models are, and the sound. One window for the main menu and the playground,
// kept in this browser. It opens without a renderer too: whoever makes one later hands it to `attach`, which applies what was chosen.
import { setFinest } from '../render/detail.js';
import { registerComponent } from './registry.js';
import { COMPONENT } from './enums.js';

const KEY = 'emberwake.settings.v1';
/** What there is to choose: yes or no, one of the `options`, or a number in a `range`, where 1 is 100%. `initial` is how the game looks when nobody has chosen anything. */
export const SETTINGS = {
  cartoon: { section: 'Picture', label: 'Cartoon look', hint: 'Brush strokes and ink outlines over the finished picture', initial: true },
  grading: { section: 'Picture', label: 'Color grading', hint: 'Colors of its own for each land, with or without the cartoon look', initial: true },
  gradingStrength: { section: 'Picture', label: 'Strength of the color grading', hint: '100% is what the land was made for', initial: 1, range: [0, 1.5], needs: 'grading' },
  resolution: { section: 'Picture', label: 'Resolution', hint: 'Lower is faster and softer. 100% is that of the screen', initial: 1, options: [[0.5, '50%'], [0.75, '75%'], [1, '100%'], [1.5, '150%']], standard: true },
  detail: { section: 'Picture', label: 'Detail of the nearest models', hint: 'Trees, barrels and chests, creatures and what clings to them', initial: 0, options: [[0, 'High'], [1, 'Medium'], [2, 'Low']] },
  smoothing: { section: 'Effects', label: 'Smooth edges', hint: 'Anti-aliasing of the finished picture', initial: true },
  shadows: { section: 'Effects', label: 'Live shadows', hint: 'Of trees, houses, objects and creatures. Grass and rocks keep theirs', initial: true, standard: true },
  weather: { section: 'Effects', label: 'Weather on the screen', hint: 'Falling rain and snow, fog and heat haze', initial: true },
};
const fits = (id, value) => { const own = Object.hasOwn(SETTINGS, id) && SETTINGS[id]; return !!own && (own.options ? own.options.some(([v]) => v === value) : own.range ? Number.isFinite(value) && value >= own.range[0] && value <= own.range[1] : typeof value === 'boolean'); };

/** The choices in a saved text. Whatever is broken or unknown is left out. */
export function readSettings(text) {
  let saved;
  try { saved = JSON.parse(text); } catch { /* broken */ }
  return Object.fromEntries(Object.entries(saved && typeof saved === 'object' ? saved : {}).filter(([id, value]) => fits(id, value)));
}

/** The address of the same page with everything in it but reduced graphics. */
export function normalAddress(address) {
  const url = new URL(address);
  url.searchParams.delete('reduced');
  return url.href;
}

function apply(r, values, reduced) {
  setFinest(values.detail);
  document.body.classList.toggle('no-weather', !values.weather);
  if (!r) return;
  r.paint.enabled = values.cartoon;
  r.paint.gradeShare = values.grading ? values.gradingStrength : 0;
  r.postAA.enabled = values.smoothing;
  if (reduced) return; // the way out for weak devices keeps its own resolution, and has no shadows
  r.setResolution(values.resolution);
  if (r.sun.castShadow !== values.shadows) { r.sun.castShadow = values.shadows; r.gl.shadowMap.needsUpdate = true; }
}

const make = (tag, props = {}, ...children) => { const el = Object.assign(document.createElement(tag), props); el.append(...children); return el; };

/**
 * Builds the window. `initial` replaces initial values for this page, as long as nobody has chosen others. `reduced` says that the page runs with
 * reduced graphics: the window then says so and offers the way back. `changed(values)` is called after every change, for controls elsewhere that show the same thing.
 */
export function mountSettings({ initial = {}, reduced = false, changed = () => {} } = {}) {
  const usual = { ...Object.fromEntries(Object.entries(SETTINGS).map(([id, own]) => [id, own.initial])), ...initial };
  let chosen = {}, renderer = null;
  try { chosen = readSettings(localStorage.getItem(KEY)); } catch { /* no storage */ }
  const current = () => ({ ...usual, ...chosen }), inputs = {}, outputs = {};
  const dialog = make('dialog', { id: 'settingsMenu' }), sections = new Map();
  dialog.setAttribute('aria-labelledby', 'settingsTitle');

  function update() {
    const values = current();
    for (const [id, input] of Object.entries(inputs)) {
      const { options, range, needs } = SETTINGS[id];
      if (options) input.value = String(values[id]);
      else if (range) { input.value = String(Math.round(values[id] * 100)); outputs[id].value = input.value + '%'; } else input.checked = values[id];
      if (needs) input.disabled = !values[needs];
    }
    apply(renderer, values, reduced);
    changed(values);
  }
  function save() {
    try { if (Object.keys(chosen).length) localStorage.setItem(KEY, JSON.stringify(chosen)); else localStorage.removeItem(KEY); } catch { /* no storage */ }
  }
  function set(id, value) {
    if (!fits(id, value)) return;
    chosen[id] = value;
    save();
    update();
  }
  function row(section, label, hint, ...controls) {
    if (!sections.has(section)) sections.set(section, make('section', {}, make('h3', { textContent: section })));
    sections.get(section).append(make('label', {}, make('span', {}, label, make('small', { textContent: hint })), ...controls));
  }
  for (const [id, { section, label, hint, options, range, standard }] of Object.entries(SETTINGS)) {
    const input = inputs[id] = options ? make('select', {}, ...options.map(([value, name]) => new Option(name, value)))  : range ? make('input', { type: 'range', min: range[0] * 100, max: range[1] * 100, step: 5 }) : make('input', { type: 'checkbox' });
    input.name = id;
    if (range) { outputs[id] = make('output'); input.oninput = () => set(id, input.valueAsNumber / 100); }
    else input.onchange = () => set(id, options ? Number(input.value) : input.checked);
    const off = reduced && standard;
    input.disabled = !!off;
    row(section, label, off ? 'Not with reduced graphics' : hint, ...range ? [outputs[id]] : [], input);
  }
  // Nothing in the game makes a sound yet. The place is shown, but not as if it worked.
  row('Sound', 'Sound', 'There are no sounds in the game yet', make('input', { type: 'checkbox', disabled: true }));

  const reset = make('button', { type: 'button', textContent: 'Restore defaults', onclick() { chosen = {}; save(); update(); } });
  const close = make('button', { type: 'button', className: 'x', title: 'Close', ariaLabel: 'Close', onclick: () => dialog.close() });
  close.autofocus = true;
  // The address keeps reduced graphics through every reload, so without this line nobody would know why shadows are missing.
  const notice = reduced ? [make('div', { className: 'notice' },
    make('span', {}, 'Reduced graphics is on', make('small', { textContent: 'No live shadows, fewer trees and a lower resolution' })),
    make('button', { type: 'button', textContent: 'Use normal graphics', title: 'Loads the page again', onclick: () => location.assign(normalAddress(location.href)) }))] : [];
  dialog.append(make('header', {}, make('h2', { id: 'settingsTitle', textContent: 'Settings' }), close),
    make('div', { className: 'body' }, ...notice, ...sections.values(), make('footer', {}, reset)));
  dialog.addEventListener('keydown', (ev) => ev.stopPropagation()); // the keys of the game rest meanwhile
  dialog.addEventListener('click', (ev) => { if (ev.target === dialog) dialog.close(); }); // beside the window
  document.body.append(dialog);
  update();
  return {
    set,
    get values() { return current(); },
    open() { if (!dialog.open) dialog.showModal(); },
    /** Applies the settings to a renderer, now and after every change. */
    attach(r) { renderer = r; update(); },
  };
}

registerComponent(COMPONENT.SETTINGS, mountSettings);
