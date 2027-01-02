import { ITEMS, COAT, itemKind, itemName, rarityOf, sellPrice } from '../data/items.js';
import { countItem, throwAp } from '../gameplay/entities.js';
import { matchCombination, describeResult, stackAt } from '../gameplay/crafting.js';
import { itemArt } from './item-art.js';
import { createPicture, createView } from '../platform/view.js';
import { withClass } from '../platform/page.js';
import { itemTip } from './hud/tips.js';
import { el, pack } from './rich.js';
import { ELEMENT, EVENT } from '../platform/enums.js';

// Keep the original indices so a host can attach actions without sorting its inventory.
export function inventoryView(stacks, { query = '', type = '', sort = 'slot', group = false } = {}) {
  const term = query.trim().toLocaleLowerCase();
  const rows = stacks.flatMap((stack, index) => {
    if (!stack || !ITEMS[stack.id]) return [];
    const name = itemName(stack), kind = itemKind(ITEMS[stack.id]);
    return name.toLocaleLowerCase().includes(term) && (!type || inventoryCategory(stack) === type) ? [{ stack, index, name, kind }] : [];
  });
  rows.sort((a, b) => (group ? a.kind.localeCompare(b.kind) : 0) ||
    (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'quantity' ? b.stack.q - a.stack.q : 0) || a.index - b.index);
  return rows;
}


// Categories are derived from item properties; every item belongs to exactly one.
export function inventoryCategory(stack) {
  const d = ITEMS[stack.id];
  if (!d) return 'other';
  if (d.weapon || d.slot || d.ammo) return 'equipment';
  if (d.use || d.throw || d.coat) return 'consumables';
  if (d.herb || !d.tools.length) return 'materials';
  return 'other';
}

// The kinds of items that one can choose, each with its sign.
export const CATEGORIES = [ ['', 'All items', '✣'], ['equipment', 'Equipment', '⚔'], ['consumables', 'Consumables', '⚗'], ['materials', 'Materials', '◆'], ['other', 'Other items', '▣'] ];

// What a slot does. `ref` names its stack, and '' an empty place of the backpack. `craft` is the place in the crafting grid and `eslot` that of the
// equipment, for a slot that is one.

export function pressSlot(host, ref, x, y, { craft } = {}) {
  if (craft != null) { host.craftSlots[+craft] = null; host.renderPanel('craft'); return; }
  if (ref === '') return;
  if (host.picking != null) {
    const first = host.picking;
    host.picking = null;
    if (first !== ref) host.send({ type: 'combine', refs: [first, ref] });
    host.renderPanel('inventory');
    return;
  }
  host.itemMenu(ref, x, y);
}
/** Whether what is dragged would do something here: true or false to mark the slot by, and null to leave it as it is. */
export function dragOverSlot(host, ref, x, y, { craft, eslot } = {}) {
  if (host.dragRef == null || host.dragRef === ref) return null;
  if (craft != null) return true;
  if (ref === '') return null;
  const me = host.me();
  const a = stackAt(me, host.dragRef), b = stackAt(me, ref);
  if (!a || !b) return eslot ? true : null;
  const m = matchCombination([a, b]);
  if (m) host.popups.showTip(pack(el(ELEMENT.MINOR_HEADING, {}, `Combine → ${describeResult(m)}`)), x, y);
  return !!m;
}
export function dropOnSlot(host, src, ref, { craft, eslot } = {}) {
  if (src === '' || src === ref) return;
  if (craft != null) { host.setCraftSlot(+craft, src); return; }
  if (eslot) {
    const me = host.me();
    const tgt = stackAt(me, ref), from = stackAt(me, src);
    if (tgt && from && matchCombination([from, tgt])) host.send({ type: 'combine', refs: [src, ref] });
    else if (!src.startsWith('eq:')) host.send({ type: 'equip', ref: +src });
    return;
  }
  if (ref === '') return;
  const me = host.me();
  const a = stackAt(me, src), b = stackAt(me, ref);
  const m = a && b && matchCombination([a, b]);
  if (m) host.send({ type: 'combine', refs: [src, ref] });
  else if (!src.startsWith('eq:') && !ref.startsWith('eq:')) host.send({ type: 'swap', from: +src, to: +ref });
  else host.toast("Those don't combine.");
}

/** Takes the marks of dragging from every slot of the page. */
export const clearDragMarks = () => { for (const slot of withClass('slot')) slot.setClass('combo-ok', false).setClass('combo-no', false); };

/**
 * The slot of `stack` at `ref`, for the panels: the crafting grid and the character sheet. `craft` and `eslot` say which of the two, `hint` is the sign of
 * an empty one, and `press({ x, y })` takes the place of what a press does otherwise, and keeps the slot from being dragged.
 */
export function createStackSlot(host, stack, ref, { craft, eslot, hint = '', press } = {}) {
  const item = stack && ITEMS[stack.id], coat = stack?.d?.coat;
  const view = createView(ELEMENT.BOX, {
    classes: !stack ? 'slot empty' : `slot r-${rarityOf(stack)}${coat ? ' coat' : ''}${host.picking === String(ref) ? ' picking' : ''}`,
    data: { ref, ...(craft !== undefined && { craft }), ...(eslot && { eslot }), ...(stack && { tip: itemTip(stack) }) },
    style: coat ? { '--coat': COAT[coat].c } : {},
    draggable: !!stack && !press,
  });
  if (!stack) view.add(hint && createView(ELEMENT.TEXT, { classes: 'ph', text: hint }));
  else {
    const art = itemArt(stack.id);
    view.add(art ? createPicture(art) : createView(ELEMENT.TEXT, { classes: 'g', text: item.i, style: { color: item.c } }),
      stack.q > 1 && createView(ELEMENT.TEXT, { classes: 'q', text: String(stack.q) }));
  }
  const slot = { craft, eslot };
  view.onPress((at) => (press ? press(at) : pressSlot(host, ref, at.x, at.y, slot)));
  view.listen(EVENT.MENU, ({ x, y }) => { if (ref !== '') host.itemMenu(ref, x, y); });
  view.onDrag({
    data: stack && !press ? ref : undefined,
    started() { host.dragRef = ref; },
    ended() { host.dragRef = null; clearDragMarks(); },
    over({ x, y }) {
      const fits = dragOverSlot(host, ref, x, y, slot);
      if (fits !== null) view.setClass('combo-ok', fits).setClass('combo-no', !fits);
    },
    left() { view.setClass('combo-ok', false).setClass('combo-no', false); },
    dropped(source) { view.setClass('combo-ok', false).setClass('combo-no', false); dropOnSlot(host, source, ref, slot); },
  });
  return view;
}
/** The small picture of an item in a list. */
export function createItemIcon(id, classes = 'ic') {
  const item = ITEMS[id], art = itemArt(id);
  return createView(ELEMENT.TEXT, { classes: `${classes} mini r-${rarityOf({ id })}`, style: { color: item.c } }, art ? createPicture(art) : item.i);
}

export class Inventory {
  constructor(host) { this.host = host; }
  itemMenu(ref, x, y) {
    const me = this.host.me();
    const s = stackAt(me, ref);
    if (!s) return;
    const d = ITEMS[s.id];
    const isEq = String(ref).startsWith('eq:');
    const o = [];
    if (d.use && !isEq) o.push({ glyph: '✚', text: d.use.drink || /Potion|Antidote/.test(d.n) ? 'Drink' : 'Use', fn: () => this.host.send({ type: 'use', ref: +ref }) });
    if (d.slot && !isEq) o.push({ glyph: '⛨', text: 'Equip', fn: () => this.host.send({ type: 'equip', ref: +ref }) });
    if (isEq) o.push({ glyph: '⛨', text: 'Unequip', fn: () => this.host.send({ type: 'unequip', slot: ref.slice(3) }) });
    o.push({ glyph: '☛', text: 'Use on… (pick a target)', fn: () => this.host.on.aim({ kind: 'apply', ref: String(ref) }) });
    if (!isEq && s.id !== 'gold') o.push({ glyph: '➚', text: `Throw… (${throwAp(me)} AP)`, fn: () => this.host.on.aim({ kind: 'throw', ref: String(ref) }) });
    o.push({ glyph: '⚗', text: 'Combine with… (pick an item)', fn: () => { this.host.picking = String(ref); this.host.show('inventory'); this.host.toast('Now click the item to combine with.', 'info'); } });
    o.push({ glyph: '⚒', text: 'Put in crafting grid', fn: () => { this.host.show('craft'); const i = this.host.craftSlots.findIndex((c) => !c); this.host.setCraftSlot(i < 0 ? 2 : i, String(ref)); } });
    if (!isEq) {
      for (const p of Object.values(this.host.S.entities)) if (p.kind === 'player' && p.id !== me.id && p.online) o.push({ glyph: '🤝', text: `Give to ${p.name}`, fn: () => this.host.send({ type: 'give', ref: +ref, to: p.id }) });
      if (this.host.shop && s.id !== 'gold') o.push({ glyph: '¤', text: `Sell for ${sellPrice(s.id)}g${s.q > 1 ? ' (shift: all)' : ''}`, fn: (ev) => this.host.send({ type: 'sell', npc: this.host.shop, ref: +ref, all: ev?.shiftKey }) });
      o.push({ glyph: '⤓', text: 'Drop', fn: () => this.host.send({ type: 'drop', ref: +ref }) });
      if (s.q > 1) o.push({ glyph: '⤓', text: 'Drop all', fn: () => this.host.send({ type: 'drop', ref: +ref, all: true }) });
    }
    this.host.popups.showCtx(x, y, itemName(s), o, this.host.touchMode ? itemTip(s) : null);
  }

}

