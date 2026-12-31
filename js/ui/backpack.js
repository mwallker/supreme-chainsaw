// The window of the backpack in smoked glass: the title with generated glass behind it, and within it the inventory of the campaign, js/ui/inventory.js, with all it can do (kinds, search, order,
// groups, dragging), on the slots of slot.js. Styles are in css/smoked-window.css, css/backpack.css and css/slot.css.
import { TIER } from '../data/enums.js';
import { COAT, ITEMS, itemName, RARITY, rarityOf } from '../data/items.js';
import { dressInGlass, TITLE_GLASS } from './glass/glass.js';
import { Inventory } from './inventory.js';
import { itemIcon } from './item-art.js';
import { createSlot, SLOT } from './slot.js';

const make = (tag, props = {}, ...children) => { const el = Object.assign(document.createElement(tag), props); el.append(...children); return el; };

/**
 * `owner` has the stacks in `inv`, as a creature of the simulation has. `send(action)` gets what dragging asks for, such as `{ type: 'swap', from, to }`, and answers true if the stacks have
 * changed. `chosen(ref, x, y)` is called for a click on an item, `closed()` for the cross, and `dark` false takes the pale slots. `slots` and `title` replace options of the glass.
 */
export function createBackpack({ owner, send = () => false, chosen, closed, dark = true, slots: slotGlass = {}, title: titleGlass = {}, size = 50 }) {
  const close = make('button', { type: 'button', className: 'x', ariaLabel: 'Close', onclick: () => closed?.() });
  const header = make('header', {}, make('span', { className: 'hic', textContent: '🎒', ariaHidden: 'true' }), 'Backpack', close), body = make('div', { className: 'body' });
  const element = make('section', { className: 'smoked-window backpack', ariaLabel: 'Backpack' }, header, body), glass = dressInGlass(header, { ...TITLE_GLASS, ...titleGlass });
  let shown = [], picked = null;
  const drop = () => { for (const { slot } of shown.splice(0)) slot.dispose(); };
  const fit = (slot) => { slot.element.style.width = slot.element.style.height = `${size}px`; };
  const host = {
    me: () => owner, S: { entities: {} }, touchMode: matchMedia('(hover: none)').matches, picking: null, dragRef: null, craftSlots: [], popups: { showTip() {}, showCtx() {} }, on: { aim() {} }, show() {}, toast() {},
    send(action) { if (send(action)) { picked = null; host.renderPanel(); } },
    renderPanel() { drop(); inventory.renderInventory(body); },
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
    element,
    /** Other glass, or another size of the slots. */
    update({ slots = slotGlass, title = titleGlass, size: wide = size } = {}) { slotGlass = slots; titleGlass = title; size = wide; for (const { slot } of shown) { fit(slot); slot.update({ glass: slots }); } glass.update(title); },
    /** Shows the stacks as they are now. */
    refresh: () => host.renderPanel(),
    dispose() { inventory.scrollObserver?.disconnect(); drop(); glass.dispose(); element.remove(); },
  };
}
