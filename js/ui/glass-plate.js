// What one clicks and types in inside of a window of light glass: plates in the glass and lead of its frame, planned by planPlate() in glass/window.js.
// One that is chosen, open or typed in glows like a chosen slot. Styles are in css/glass-plate.css, the glow is in css/slot.css.
import { DARK_WINDOW, LIGHT_WINDOW } from '../data/glass.js';
import { dressInGlass } from './glass/glass.js';
import { icon, SEARCH_ICON } from './dom.js';
import { createDrawing, createView, wrap } from '../platform/view.js';
import { onPressOutside } from '../platform/page.js';
import { ELEMENT, EVENT } from '../platform/enums.js';

/** Makes a plate of `element`, an element or a view. A button glows while it has `aria-pressed`, `aria-checked` or `aria-expanded`. `frame` replaces options of the glass, as for the window itself. */
export function dressPlate(element, { dark = true, frame = {} } = {}) {
  wrap(element).addClass('glass-plate').setClass('dark', dark);
  return dressInGlass(element, { ...(dark ? DARK_WINDOW : LIGHT_WINDOW), plate: true, ...frame });
}

/** Makes a field for the search of `element`, an element or a view that holds an input. It glows while one types in it. */
export function dressField(element, look) {
  wrap(element).addClass('glass-field').prepend(createDrawing(SEARCH_ICON));
  return dressPlate(element, look);
}

/**
 * A button with a list that opens under it, in place of the `<select>` of the browser. `options` are `{ id, text }`, `value` is the id of the chosen one, and `chosen(id)` is called for another.
 * `icon` is the inside of an SVG of 24 × 24. Arrows, Home and End move in the list, Enter chooses, Esc closes it.
 */
export function createDropMenu({ label, icon: shapes, options, value, chosen, dark = true, frame = {} }) {
  const button = createView(ELEMENT.BUTTON, { classes: 'glass-drop-button', title: label, label, opens: 'menu', expanded: false }, createDrawing(icon(shapes)));
  const items = options.map(({ id, text }) => {
    const item = createView(ELEMENT.BUTTON, { role: 'menuitemradio', text, tabStop: false });
    item.onPress(() => { pick(id); show(false); button.focus(); });
    return item;
  });
  const list = createView(ELEMENT.BOX, { classes: 'glass-drop-list', role: 'menu', label }, ...items), view = createView(ELEMENT.BOX, { classes: 'glass-drop' }, button, list);
  const glass = [button, list, ...items].map((one) => dressPlate(one, { dark, frame }));
  const mark = () => items.forEach((item, i) => item.set({ marked: options[i].id === value }));
  const pick = (id) => { if (id === value) return; value = id; mark(); chosen?.(id); };
  let open = false, forget = null;
  function show(on) {
    open = on;
    button.set({ expanded: on });
    forget?.();
    forget = on ? onPressOutside(view, () => show(false)) : null;
    if (on) items[Math.max(0, options.findIndex(({ id }) => id === value))].focus(true);
  }
  button.onPress(() => show(!open));
  view.listen(EVENT.KEY, (key) => {
    if (!open) { if (key.key === 'ArrowDown') { key.consume(); show(true); } return; }
    key.stop(); // the keys of the game rest, and Esc closes the list, not the window
    const at = items.findIndex((item) => item.hasFocus()), to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[key.key];
    if (key.key === 'Escape') { show(false); button.focus(); }
    if (to !== undefined) { key.consume(); items.at(to % items.length).focus(); }
  });
  view.listen(EVENT.FOCUS_LEAVE, () => show(false));
  mark();
  return {
    view,
    /** Other glass. */
    update(changes) { for (const one of glass) one.update(changes); },
    dispose() { show(false); for (const one of glass) one.dispose(); view.remove(); },
  };
}
