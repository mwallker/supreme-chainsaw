// The window of the backpack: a frame of stained glass with the kinds of items, a search, an order and the slots of slot.js. What a press and a drop
// on a slot do is that of the inventory of the campaign, js/ui/inventory.js. Styles are in css/glass-window.css, css/backpack.css and css/slot.css.
import { TIER } from '../data/enums.js';
import { COAT, ITEMS, itemName, RARITY, rarityOf } from '../data/items.js';
import { createCloseButton } from './close-button.js';
import { createDropMenu, dressField, dressPlate } from './glass-plate.js';
import { DARK_WINDOW, LIGHT_WINDOW } from '../data/glass.js';
import { dressInGlass } from './glass/glass.js';
import { windowRoom } from './glass/window.js';
import { CATEGORIES, dragOverSlot, dropOnSlot, inventoryView, pressSlot } from './inventory.js';
import { itemArt } from './item-art.js';
import { createView } from '../platform/view.js';
import { noHover, withClass } from '../platform/page.js';
import { ELEMENT, EVENT } from '../platform/enums.js';
import { createSlot, SLOT } from './slot.js';
import { itemTip } from './hud/tips.js';
import { registerComponent } from './registry.js';
import { COMPONENT } from './enums.js';
import { clamp } from '../util.js';

/** How long the fade is, in pixels, at an edge of the list beyond which there is more. */
const FADE = 32;
/** How many places the backpack has, and what an arrow or a page key moves the list by. */
const PLACES = 32, STEP = 40, THUMB = 24;
const ORDERS = [{ id: 'slot', text: 'Slot order' }, { id: 'name', text: 'Name' }, { id: 'quantity', text: 'Quantity' }];
const ORDER_ICON = '<path d="M4 6h11M4 10h8M4 14h5M17 7v11m-3-3 3 3 3-3"/>';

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
  const me = () => (game ? game.me() : owner);
  const state = { query: '', type: '', sort: 'slot' }, look = { dark, frame: frameGlass };
  let shown = [], picked = null, drawn = '';

  const kinds = CATEGORIES.map(([type, label]) => {
    // words, for the signs of the kinds are letters of a font
    const button = createView(ELEMENT.BUTTON, { classes: 'inventory-category', text: label.replace(' items', ''), title: label, label, pressed: state.type === type });
    button.onPress(() => { state.type = type; kinds.forEach((other) => other.set({ pressed: other === button })); list.scroll = 0; draw(); });
    return button;
  });
  const search = createView(ELEMENT.SEARCH_FIELD, { label: 'Search item name', placeholder: 'Search the backpack…' });
  search.listen(EVENT.INPUT, () => { state.query = search.value; list.scroll = 0; draw(); });
  const searchRow = createView(ELEMENT.BOX, { classes: 'inventory-search-row' }, search);
  const order = createDropMenu({ ...look, label: 'Sort items', icon: ORDER_ICON, options: ORDERS, value: state.sort, chosen(id) { state.sort = id; list.scroll = 0; draw(); } });
  const results = createView(ELEMENT.BOX, { classes: 'inventory-results' });
  const list = createView(ELEMENT.BOX, { id: 'inventory-scroll-area', classes: 'inventory-scroll', tabStop: true, role: 'region', label: 'Inventory items' }, results);
  const thumb = createView(ELEMENT.BOX, { classes: 'inventory-scroll-thumb' });
  const bar = createView(ELEMENT.BOX, { classes: 'inventory-scrollbar', role: 'scrollbar', label: 'Inventory scroll', controls: 'inventory-scroll-area', orientation: 'vertical', valueMin: 0, valueMax: 0, valueNow: 0, tabStop: true }, thumb);
  const body = createView(ELEMENT.BOX, { classes: 'body' }, createView(ELEMENT.BOX, { classes: 'inventory-shell' }, createView(ELEMENT.BOX, { classes: 'inventory-layout' },
    createView(ELEMENT.BOX, { classes: 'inventory-categories', role: 'group', label: 'Item categories' }, ...kinds),
    createView(ELEMENT.BOX, { classes: 'inventory-main' }, createView(ELEMENT.BOX, { classes: 'inventory-toolbar' }, order.view), searchRow,
      createView(ELEMENT.BOX, { classes: 'inventory-scroll-wrap' }, list, bar)))));
  const element = createView(ELEMENT.SECTION, { classes: `glass-window${dark ? ' dark' : ''} backpack`, label: 'Backpack' }, body, close.view);
  element.setStyle('--head', `${windowRoom().head}px`).setStyle('--size', `${size}px`);
  const glass = dressInGlass(element, { ...(dark ? DARK_WINDOW : LIGHT_WINDOW), ...frameGlass });
  const parts = [order, dressField(searchRow, look), ...kinds.map((button) => dressPlate(button, look))];

  /** Moves the thumb of the scrollbar, and fades the list at an edge as far as it goes on there, so the fade grows out of nothing while one scrolls. */
  const sync = () => {
    const most = Math.max(0, list.scrollHeight - list.height), above = list.scroll;
    bar.set({ hidden: most === 0 });
    const track = bar.height, long = most ? Math.min(track, Math.max(THUMB, track * list.height / list.scrollHeight)) : track;
    thumb.setStyle('height', `${long}px`).setStyle('top', `${most ? (track - long) * above / most : 0}px`);
    bar.set({ valueMax: most, valueNow: Math.round(above) });
    list.setStyle('--above', `${clamp(above, 0, FADE)}px`).setStyle('--below', `${clamp(most - above, 0, FADE)}px`);
  };
  list.listen(EVENT.SCROLL, sync);
  bar.listen(EVENT.KEY, (key) => {
    const steps = { ArrowDown: STEP, ArrowUp: -STEP, PageDown: list.height, PageUp: -list.height };
    if (key.key in steps) { key.consume(); list.scroll += steps[key.key]; }
    else if (key.key === 'Home' || key.key === 'End') { key.consume(); list.scroll = key.key === 'Home' ? 0 : list.scrollHeight; }
  });
  bar.onPointerDrag((press) => {
    const { top, height } = bar.bounds(), long = thumb.outerSize().height;
    const grip = press.on(thumb) ? press.y - thumb.bounds().top : long / 2;
    return (y) => { const travel = height - long; if (travel > 0) list.scroll = (y - top - grip) / travel * (list.scrollHeight - list.height); };
  });
  const unwatch = [list.onResize(sync), results.onResize(sync)]; // another kind or search makes it shorter

  const signature = () => JSON.stringify([me().inv, game?.picking]);
  const drop = () => { for (const { slot } of shown.splice(0)) slot.dispose(); };
  const fit = (slot) => { slot.view.setStyle('width', 'var(--slot)').setStyle('height', 'var(--slot)'); };
  const unmark = (view) => view.setClass('combo-ok', false).setClass('combo-no', false);

  /** The slot of the stack at `ref`, or with '' an empty place. */
  function place(stack, ref) {
    const title = stack ? itemName(stack) : '';
    const filled = stack ? { picture: itemArt(stack.id) ?? { glyph: ITEMS[stack.id].i, glyphClasses: 'glyph' }, title, tint: RARITY[rarityOf(stack)].c, count: stack.q, star: rarityOf(stack) === TIER.LEGENDARY, coat: COAT[stack.d?.coat]?.c, selected: ref === (game ? String(game.picking) : picked) } : {};
    const slot = createSlot({ kind: SLOT.ITEM, dark, glass: slotGlass, ...filled }), view = slot.view;
    view.addClass('slot').setData('ref', ref).set({ draggable: !!stack });
    if (game && stack) view.setData('tip', itemTip(stack)); else view.set({ title }); // the campaign has a tooltip of its own
    view.onPress((press) => pressSlot(host, ref, press.x, press.y));
    view.listen(EVENT.MENU, (press) => { if (ref !== '') host.itemMenu(ref, press.x, press.y); });
    view.onDrag({
      data: ref,
      started() { host.dragRef = ref; },
      ended() { host.dragRef = null; for (const other of withClass('slot')) unmark(other); },
      over({ x, y }) {
        const fits = dragOverSlot(host, ref, x, y);
        if (fits !== null) view.setClass('combo-ok', fits).setClass('combo-no', !fits);
      },
      left() { unmark(view); },
      dropped(source) { unmark(view); dropOnSlot(host, source, ref); },
    });
    fit(slot); shown.push({ slot, ref });
    return view;
  }

  /** Shows the slots of what is chosen, and keeps how far the list is scrolled. */
  function draw() {
    const scrolled = list.scroll, stacks = me().inv;
    drawn = signature();
    drop();
    const found = inventoryView(stacks, state);
    if (!found.length) results.clear().add(createView(ELEMENT.PARAGRAPH, { classes: 'subtle', text: 'No items found.' }));
    else {
      const views = found.map((row) => place(row.stack, String(row.index)));
      if (!state.query && !state.type && state.sort === 'slot') for (let i = stacks.filter(Boolean).length; i < PLACES; i++) views.push(place(null, ''));
      results.clear().add(createView(ELEMENT.BOX, { classes: 'grid' }, ...views));
    }
    list.scroll = scrolled;
    sync();
  }

  const alone = {
    me, S: { entities: {} }, touchMode: noHover(), picking: null, dragRef: null, craftSlots: [], popups: { showTip() {}, showCtx() {} }, on: { aim() {} }, show() {}, toast() {},
    send(action) { if (send(action)) { picked = null; draw(); } },
    renderPanel: () => draw(),
    itemMenu(ref, x, y) { picked = String(ref); for (const one of shown) one.slot.update({ selected: one.ref === picked }); chosen?.(ref, x, y); },
  };
  const host = game ? inGame(game) : alone;
  draw();
  return {
    view: createView(ELEMENT.BOX, { classes: 'backpack-place' }, element),
    /** Other glass, or another size of the slots. */
    update({ slots = slotGlass, frame = frameGlass, size: wide = size } = {}) { slotGlass = slots; frameGlass = frame; size = wide; element.setStyle('--size', `${size}px`); for (const { slot } of shown) { fit(slot); slot.update({ glass: slots }); } for (const one of [glass, close, ...parts]) one.update(frame); },
    /** Shows the stacks as they are now. */
    refresh() { if (signature() !== drawn) draw(); },
    dispose() { for (const stop of unwatch) stop(); drop(); for (const part of parts) part.dispose(); close.dispose(); glass.dispose(); element.remove(); },
  };
}

registerComponent(COMPONENT.BACKPACK, createBackpack);
