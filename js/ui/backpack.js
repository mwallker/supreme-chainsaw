// The window of the backpack: a frame of stained glass, and within it the inventory of the campaign, js/ui/inventory.js, with all it can do (kinds, search, order,
// groups, dragging), on the slots of slot.js. Styles are in css/glass-window.css, css/backpack.css and css/slot.css.
import { TIER } from '../data/enums.js';
import { COAT, ITEMS, itemName, RARITY, rarityOf } from '../data/items.js';
import { DARK_WINDOW, dressInGlass, LIGHT_WINDOW } from './glass/glass.js';
import { windowRoom } from './glass/window.js';
import { Inventory } from './inventory.js';
import { itemIcon } from './item-art.js';
import { createSlot, SLOT } from './slot.js';

/** Signs in the lines of those that the inventory has for search and order. Its kinds are letters of a font, which look like none of them. */
const sign = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`, SIGNS = {
  '': sign('<path d="M8 8V6a4 4 0 0 1 8 0v2M5 20v-7a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v7zM8.5 20v-5h7v5M10.5 11.5h3"/>'),
  equipment: sign('<path d="M19.5 4.5 9 15M19.5 4.5l-1 4L10.5 16.5M19.5 4.5l-4 1L7.5 13.5M6 12l6 6M8.5 15.5l-4 4"/>'),
  consumables: sign('<path d="M9.5 4h5M10.5 4v5.5L6 17a2 2 0 0 0 1.8 3h8.4a2 2 0 0 0 1.8-3l-4.5-7.5V4M8 14.5h8"/>'),
  materials: sign('<path d="M8 5h8l4 5-8 9.5L4 10zM4 10h16M8 5l4 14.5L16 5"/>'),
  other: sign('<path d="M12 4l7.5 4v8L12 20l-7.5-4V8zM4.5 8 12 12l7.5-4M12 12v8"/>'),
  close: sign('<path d="M6 6l12 12M18 6 6 18"/>'),
};

/** Where the kinds of the backpack stand. SEARCH: with their names under the slots. WORDS: as words over them. */
export const LAYOUT = Object.freeze({ SEARCH: 'search', WORDS: 'words' });

const make = (tag, props = {}, ...children) => { const el = Object.assign(document.createElement(tag), props); el.append(...children); return el; };

/**
 * `owner` has the stacks in `inv`, as a creature of the simulation has. `send(action)` gets what dragging asks for, such as `{ type: 'swap', from, to }`, and answers true if the stacks have
 * changed. `chosen(ref, x, y)` is called for a click on an item, `closed()` for the cross, and `dark` false takes a pale window with pale slots. `layout` is one of LAYOUT, and
 * `gold` says whether the sum stands at the top right; without it the gold is only in its slot. `slots` and `frame` replace options of the glass.
 */
export function createBackpack({ owner, send = () => false, chosen, closed, dark = true, layout = LAYOUT.WORDS, gold: withGold = true, slots: slotGlass = {}, frame: frameGlass = {}, size = 50 }) {
  const close = make('button', { type: 'button', className: 'x', ariaLabel: 'Close', onclick: () => closed?.() });
  close.innerHTML = SIGNS.close;
  const body = make('div', { className: 'body' });
  const element = make('section', { className: `glass-window${dark ? ' dark' : ''} backpack`, ariaLabel: 'Backpack' }, body, close);
  element.dataset.layout = layout;
  element.toggleAttribute('data-gold', withGold); element.toggleAttribute('data-field', layout === LAYOUT.SEARCH || !withGold); // a field for the search that is always there
  element.style.setProperty('--head', `${windowRoom().head}px`);
  const glass = dressInGlass(element, { ...(dark ? DARK_WINDOW : LIGHT_WINDOW), ...frameGlass });
  let shown = [], picked = null;
  element.style.setProperty('--size', `${size}px`);
  const drop = () => { for (const { slot } of shown.splice(0)) slot.dispose(); };
  const fit = (slot) => { slot.element.style.width = slot.element.style.height = 'var(--slot)'; };
  const host = {
    me: () => owner, S: { entities: {} }, touchMode: matchMedia('(hover: none)').matches, picking: null, dragRef: null, craftSlots: [], popups: { showTip() {}, showCtx() {} }, on: { aim() {} }, show() {}, toast() {},
    send(action) { if (send(action)) { picked = null; host.renderPanel(); } },
    renderPanel() {
      drop(); inventory.renderInventory(body);
      for (const button of body.querySelectorAll('.inventory-category')) button.innerHTML = `${SIGNS[button.dataset.type]}<span>${button.title.replace(' items', '')}</span>`;
      const gold = body.querySelector('.inv-foot .gold');
      gold.title = 'Gold';
      for (const text of body.querySelectorAll('.inv-foot, :scope > .subtle')) text.remove(); // the number of slots and the help
      body.querySelector('.inventory-main').append(gold);
    },
    itemMenu(ref, x, y) { picked = String(ref); for (const one of shown) one.slot.update({ selected: one.ref === picked }); chosen?.(ref, x, y); },
    slotHtml: (stack, ref) => `<i data-place="${ref}"></i>`, // the slots themselves are elements, which wireSlots() puts in these places
    wireSlots(root) {
      drop();
      for (const place of root.querySelectorAll('[data-place]')) {
        const ref = place.dataset.place, stack = ref === '' ? null : owner.inv[+ref];
        const look = stack ? { picture: itemIcon(stack.id) || `<span class="glyph">${ITEMS[stack.id].i}</span>`, title: itemName(stack), tint: RARITY[rarityOf(stack)].c, count: stack.q, star: rarityOf(stack) === TIER.LEGENDARY, coat: COAT[stack.d?.coat]?.c, selected: ref === picked } : {};
        const slot = createSlot({ kind: SLOT.ITEM, dark, glass: slotGlass, ...look });
        slot.element.classList.add('slot'); slot.element.dataset.ref = ref; slot.element.draggable = !!stack; slot.element.title = look.title ?? '';
        fit(slot); shown.push({ slot, ref }); place.replaceWith(slot.element);
      }
      inventory.wireSlots(root);
    },
  };
  const inventory = new Inventory(host);
  host.renderPanel();
  return {
    element: make('div', { className: 'backpack-place' }, element),
    /** Other glass, or another size of the slots. */
    update({ slots = slotGlass, frame = frameGlass, size: wide = size } = {}) { slotGlass = slots; frameGlass = frame; size = wide; element.style.setProperty('--size', `${size}px`); for (const { slot } of shown) { fit(slot); slot.update({ glass: slots }); } glass.update(frame); },
    /** Shows the stacks as they are now. */
    refresh: () => host.renderPanel(),
    dispose() { inventory.scrollObserver?.disconnect(); drop(); glass.dispose(); element.remove(); },
  };
}
