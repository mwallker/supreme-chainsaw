// The window of the backpack: a frame of stained glass, and within it the inventory of the campaign, js/ui/inventory.js, with its kinds, search,
// order and dragging, on the slots of slot.js. Styles are in css/glass-window.css, css/backpack.css and css/slot.css.
import { TIER } from '../data/enums.js';
import { COAT, ITEMS, itemName, RARITY, rarityOf } from '../data/items.js';
import { createCloseButton } from './close-button.js';
import { createDropMenu, dressField, dressPlate } from './glass-plate.js';
import { DARK_WINDOW, LIGHT_WINDOW } from '../data/glass.js';
import { dressInGlass } from './glass/glass.js';
import { windowRoom } from './glass/window.js';
import { Inventory } from './inventory.js';
import { itemArt } from './item-art.js';
import { nativeOf, wrap as viewOf } from '../platform/view.js';
import { createSlot, SLOT } from './slot.js';
import { itemTip } from './hud/tips.js';
import { registerComponent } from './registry.js';
import { COMPONENT } from './enums.js';
import { make } from './dom.js';
import { clamp } from '../util.js';

/** How long the fade is, in pixels, at an edge of the list beyond which there is more. */
const FADE = 32;

/** What the inventory asks of the game, handed on to the panels of the campaign. */
function inGame(game) {
  const host = { popups: game.popups, on: game.on };
  for (const name of ['S', 'touchMode', 'shop', 'craftSlots', 'picking', 'dragRef']) Object.defineProperty(host, name, { get: () => game[name], set: (value) => { game[name] = value; } });
  for (const name of ['me', 'send', 'show', 'toast', 'setCraftSlot', 'renderPanel', 'itemMenu']) host[name] = (...args) => game[name](...args);
  return host;
}

/**
 * In the campaign `game` is what has the panels, and the backpack does all with it; then `owner`, `send` and `chosen` are left out. Else
 * `owner` has the stacks in `inv`, as a creature of the simulation has. `send(action)` gets what dragging asks for, such as `{ type: 'swap', from, to }`, and answers true if the stacks have
 * changed. `chosen(ref, x, y)` is called for a click on an item, `closed()` for the cross, and `dark` false takes a pale window with pale slots. The gold is only in its slot.
 * `slots` and `frame` replace options of the glass.
 */
export function createBackpack({ game, owner, send = () => false, chosen, closed, dark = true, slots: slotGlass = {}, frame: frameGlass = {}, size = 50 }) {
  const close = createCloseButton({ dark, closed, frame: frameGlass });
  const body = make('div', { className: 'body' });
  const element = make('section', { className: `glass-window${dark ? ' dark' : ''} backpack`, ariaLabel: 'Backpack' }, body, nativeOf(close.view));
  element.style.setProperty('--head', `${windowRoom().head}px`);
  const glass = dressInGlass(element, { ...(dark ? DARK_WINDOW : LIGHT_WINDOW), ...frameGlass });
  let shown = [], picked = null, parts = [], drawn = '';
  const me = () => (game ? game.me() : owner);
  const signature = () => JSON.stringify([me().inv, game?.picking]);
  element.style.setProperty('--size', `${size}px`);
  const drop = () => { for (const { slot } of shown.splice(0)) slot.dispose(); };
  /** Turns what the inventory has for kinds, search and order into plates of glass. The list for the order drives its `<select>`, which is taken off the page. */
  const dress = () => {
    const look = { dark, frame: frameGlass }, wrap = body.querySelector('.inventory-sort-wrap'), select = wrap.querySelector('select');
    const order = createDropMenu({ ...look, label: wrap.title, icon: wrap.querySelector('svg').innerHTML, options: Array.from(select.options, ({ value: id, text }) => ({ id, text })), value: select.value, chosen(id) { select.value = id; select.onchange(); } });
    wrap.replaceWith(nativeOf(order.view));
    parts = [order, dressField(body.querySelector('.inventory-search-row'), look), ...Array.from(body.querySelectorAll('.inventory-category'), (button) => dressPlate(button, look))];
  };
  const undress = () => { for (const part of parts.splice(0)) part.dispose(); };
  const fit = (slot) => { slot.view.setStyle('width', 'var(--slot)').setStyle('height', 'var(--slot)'); };
  let list = null;
  /** Fades the list at an edge as far as it goes on there, so the fade grows out of nothing while one scrolls. */
  const fade = () => {
    const above = list.scrollTop, below = list.scrollHeight - list.clientHeight - above;
    for (const [name, rest] of [['--above', above], ['--below', below]]) list.style.setProperty(name, `${clamp(rest, 0, FADE)}px`);
  };
  const watch = new ResizeObserver(fade);
  /** Builds the contents anew, and keeps how far the list is scrolled. */
  const draw = () => {
    const scrolled = list?.scrollTop ?? 0;
    drawn = signature();
    drop(); undress(); inventory.renderInventory(body);
    for (const button of body.querySelectorAll('.inventory-category')) button.textContent = button.title.replace(' items', ''); // words, for its signs are letters of a font
    // out go the number of slots, the gold, the help, and groups; the field for the search is always there
    for (const part of body.querySelectorAll('.inv-foot, :scope > .subtle, .inventory-group-toggle, .inventory-search-toggle, .inventory-rule')) part.remove();
    body.querySelector('.inventory-search-row').hidden = false;
    dress();
    list = body.querySelector('.inventory-scroll'); list.addEventListener('scroll', fade, { passive: true });
    list.scrollTop = scrolled;
    watch.disconnect(); watch.observe(list); watch.observe(body.querySelector('.inventory-results')); // another kind or search makes it shorter
  };
  const alone = {
    me, S: { entities: {} }, touchMode: matchMedia('(hover: none)').matches, picking: null, dragRef: null, craftSlots: [], popups: { showTip() {}, showCtx() {} }, on: { aim() {} }, show() {}, toast() {},
    send(action) { if (send(action)) { picked = null; draw(); } },
    renderPanel: draw,
    itemMenu(ref, x, y) { picked = String(ref); for (const one of shown) one.slot.update({ selected: one.ref === picked }); chosen?.(ref, x, y); },
  };
  const host = Object.defineProperties(game ? inGame(game) : alone, Object.getOwnPropertyDescriptors({
    slotHtml: (stack, ref) => `<i data-place="${ref}"></i>`, // the slots themselves are elements, which wireSlots() puts in these places
    wireSlots(root) {
      drop();
      for (const place of root.querySelectorAll('[data-place]')) {
        const ref = place.dataset.place, stack = ref === '' ? null : me().inv[+ref];
        const look = stack ? { picture: itemArt(stack.id) ?? { glyph: ITEMS[stack.id].i, glyphClasses: 'glyph' }, title: itemName(stack), tint: RARITY[rarityOf(stack)].c, count: stack.q, star: rarityOf(stack) === TIER.LEGENDARY, coat: COAT[stack.d?.coat]?.c, selected: ref === (game ? String(game.picking) : picked) } : {};
        const slot = createSlot({ kind: SLOT.ITEM, dark, glass: slotGlass, ...look });
        const element = nativeOf(slot.view);
        element.classList.add('slot'); element.dataset.ref = ref; element.draggable = !!stack;
        if (game && stack) element.dataset.tip = itemTip(stack); else element.title = look.title ?? ''; // the campaign has a tooltip of its own
        fit(slot); shown.push({ slot, ref }); place.replaceWith(element);
      }
      inventory.wireSlots(root);
    },
  }));
  const inventory = new Inventory(host);
  draw();
  return {
    view: viewOf(make('div', { className: 'backpack-place' }, element)),
    /** Other glass, or another size of the slots. */
    update({ slots = slotGlass, frame = frameGlass, size: wide = size } = {}) { slotGlass = slots; frameGlass = frame; size = wide; element.style.setProperty('--size', `${size}px`); for (const { slot } of shown) { fit(slot); slot.update({ glass: slots }); } for (const one of [glass, close, ...parts]) one.update(frame); },
    /** Shows the stacks as they are now. */
    refresh() { if (signature() !== drawn) draw(); },
    dispose() { inventory.scrollObserver?.disconnect(); watch.disconnect(); drop(); undress(); close.dispose(); glass.dispose(); element.remove(); },
  };
}

registerComponent(COMPONENT.BACKPACK, createBackpack);
