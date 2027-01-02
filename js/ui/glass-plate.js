// What one clicks and types in inside of a window of light glass: plates in the glass and lead of its frame, planned by planPlate() in glass/window.js.
// One that is chosen, open or typed in glows like a chosen slot. Styles are in css/glass-plate.css, the glow is in css/slot.css.
import { DARK_WINDOW, LIGHT_WINDOW } from '../data/glass.js';
import { dressInGlass } from './glass/glass.js';

const make = (tag, props = {}, ...children) => { const el = Object.assign(document.createElement(tag), props); el.append(...children); return el; };
const sign = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
const SEARCH = sign('<circle cx="10" cy="10" r="5.5"/><path d="m14 14 5 5"/>');

/** Makes a plate of `element`. A button glows while it has `aria-pressed`, `aria-checked` or `aria-expanded`. `frame` replaces options of the glass, as for the window itself. */
export function dressPlate(element, { dark = true, frame = {} } = {}) {
  element.classList.add('glass-plate'); element.classList.toggle('dark', dark);
  return dressInGlass(element, { ...(dark ? DARK_WINDOW : LIGHT_WINDOW), plate: true, ...frame });
}

/** Makes a field for the search of `element`, which holds an input. It glows while one types in it. */
export function dressField(element, look) {
  element.classList.add('glass-field'); element.insertAdjacentHTML('afterbegin', SEARCH);
  return dressPlate(element, look);
}

/**
 * A button with a list that opens under it, in place of the `<select>` of the browser. `options` are `{ id, text }`, `value` is the id of the chosen one, and `chosen(id)` is called for another.
 * `icon` is the inside of an SVG of 24 × 24. Arrows, Home and End move in the list, Enter chooses, Esc closes it.
 */
export function createDropMenu({ label, icon, options, value, chosen, dark = true, frame = {} }) {
  const button = make('button', { type: 'button', className: 'glass-drop-button', title: label, ariaLabel: label, ariaHasPopup: 'menu', ariaExpanded: 'false', innerHTML: sign(icon) });
  const items = options.map(({ id, text }) => make('button', { type: 'button', role: 'menuitemradio', textContent: text, tabIndex: -1, onclick: () => { pick(id); show(false); button.focus(); } }));
  const list = make('div', { className: 'glass-drop-list', role: 'menu', ariaLabel: label }, ...items), element = make('div', { className: 'glass-drop' }, button, list);
  const glass = [button, list, ...items].map((one) => dressPlate(one, { dark, frame }));
  const mark = () => items.forEach((item, i) => { item.ariaChecked = String(options[i].id === value); });
  const pick = (id) => { if (id === value) return; value = id; mark(); chosen?.(id); };
  const outside = (event) => { if (!element.contains(event.target)) show(false); };
  function show(on) {
    button.ariaExpanded = String(on);
    document[on ? 'addEventListener' : 'removeEventListener']('pointerdown', outside, true);
    if (on) items[Math.max(0, options.findIndex(({ id }) => id === value))].focus({ preventScroll: true });
  }
  button.onclick = () => show(button.ariaExpanded !== 'true');
  element.onkeydown = (event) => {
    if (button.ariaExpanded !== 'true') { if (event.key === 'ArrowDown') { event.preventDefault(); show(true); } return; }
    event.stopPropagation(); // the keys of the game rest, and Esc closes the list, not the window
    const at = items.indexOf(document.activeElement), to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[event.key];
    if (event.key === 'Escape') { show(false); button.focus(); }
    if (to !== undefined) { event.preventDefault(); items.at(to % items.length).focus(); }
  };
  element.addEventListener('focusout', (event) => { if (event.relatedTarget && !element.contains(event.relatedTarget)) show(false); });
  mark();
  return {
    element,
    /** Other glass. */
    update(changes) { for (const one of glass) one.update(changes); },
    dispose() { show(false); for (const one of glass) one.dispose(); element.remove(); },
  };
}
