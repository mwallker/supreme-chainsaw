import { ITEMS, COAT, itemKind, itemName, rarityOf, sellPrice } from '../data/items.js';
import { countItem, throwAp } from '../gameplay/entities.js';
import { matchCombination, describeResult, stackAt } from '../gameplay/crafting.js';
import { esc } from '../util.js';
import { itemArt, itemIcon } from './item-art.js';
import { createPicture, createView } from '../platform/view.js';
import { withClass } from '../platform/page.js';
import { itemTip } from './hud/tips.js';
import { el, pack } from './rich.js';
import { ELEMENT, EVENT } from '../platform/enums.js';
import { $$, make, icon, SEARCH_ICON } from './dom.js';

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
  constructor(host) { this.host = host; this.state = { query: '', type: '', sort: 'slot', group: false, searchOpen: false }; }
  // ================================================================ inventory
  slotHtml(s, ref, extra = '', ph = '') {
    if (!s) return `<div class="slot empty" data-ref="${ref}" ${extra}>${ph ? `<span class="ph">${ph}</span>` : ''}</div>`;
    const d = ITEMS[s.id];
    const coat = s.d?.coat ? `coat" style="--coat:${COAT[s.d.coat].c}` : '';
    const pick = this.host.picking === String(ref) ? 'picking' : '';
    return `<div class="slot r-${rarityOf(s)} ${coat} ${pick}" draggable="true" data-ref="${ref}" data-tip="${esc(itemTip(s))}" ${extra}>${itemIcon(s.id) || `<span class="g" style="color:${d.c}">${d.i}</span>`}${s.q > 1 ? `<span class="q">${s.q}</span>` : ''}</div>`;
  }
  renderInventory(body) {
    this.scrollObserver?.disconnect();
    const host = this.host, me = host.me(), state = this.state;
    const gold = countItem(me, 'gold'), used = me.inv.filter(Boolean).length;
    const shell = make('div', { className: 'inventory-shell' });
    shell.innerHTML = `<div class="inventory-layout"><div class="inventory-categories" role="group" aria-label="Item categories">${CATEGORIES.map(([id,label,glyph]) => `<button type="button" class="inventory-category" data-type="${id}" aria-label="${label}" title="${label}" aria-pressed="${state.type === id}">${glyph}</button>`).join('')}</div>
      <div class="inventory-main"><div class="inventory-toolbar"><span class="inventory-rule"></span>
      <button type="button" class="inventory-search-toggle" aria-label="Search items" title="${state.query.trim() ? 'Search items (filter active)' : 'Search items'}" data-active="${Boolean(state.query.trim())}" aria-expanded="${state.searchOpen}">${SEARCH_ICON}</button>
      <span class="inventory-sort-wrap" title="Sort items">${icon('<path d="M4 6h11M4 10h8M4 14h5M17 7v11m-3-3 3 3 3-3"/>')}<select class="inventory-sort" aria-label="Sort items"><option value="slot">Slot order</option><option value="name">Name</option><option value="quantity">Quantity</option></select></span>
      <button type="button" class="inventory-group-toggle" aria-label="Group by type" title="Group by type" aria-pressed="${state.group}">${icon('<rect x="3.5" y="4.5" width="7" height="7" rx="1"/><rect x="13.5" y="4.5" width="7" height="7" rx="1"/><path d="M4 15h6M4 18.5h6M14 15h6M14 18.5h6"/>')}</button></div>
      <div class="inventory-search-row" ${state.searchOpen ? '' : 'hidden'}><input type="search" aria-label="Search item name" placeholder="Search the backpack…"></div>
      <div class="inventory-scroll-wrap"><div id="inventory-scroll-area" class="inventory-scroll" tabindex="0" role="region" aria-label="Inventory items"><div class="inventory-results"></div></div><div class="inventory-scrollbar" role="scrollbar" aria-label="Inventory scroll" aria-controls="inventory-scroll-area" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0" tabindex="0"><div class="inventory-scroll-thumb"></div></div></div></div></div>`;
    const search = shell.querySelector('input[type=search]'), sort = shell.querySelector('.inventory-sort');
    const toggle = shell.querySelector('.inventory-search-toggle'), searchRow = shell.querySelector('.inventory-search-row');
    const group = shell.querySelector('.inventory-group-toggle'), contents = shell.querySelector('.inventory-results');
    const scroll = shell.querySelector('.inventory-scroll'), bar = shell.querySelector('.inventory-scrollbar');
    const thumb = shell.querySelector('.inventory-scroll-thumb'); search.value = state.query; sort.value = state.sort;
    const syncScroll = () => {
      const max = Math.max(0, scroll.scrollHeight - scroll.clientHeight);
      bar.hidden = max === 0; const track = bar.clientHeight;
      const size = max ? Math.min(track, Math.max(24, track * scroll.clientHeight / scroll.scrollHeight)) : track;
      thumb.style.height = size + 'px'; thumb.style.top = (max ? (track - size) * scroll.scrollTop / max : 0) + 'px';
      bar.setAttribute('aria-valuemax', String(max)); bar.setAttribute('aria-valuenow', String(Math.round(scroll.scrollTop)));
    };
    scroll.onscroll = syncScroll;
    bar.onkeydown = (event) => {
      const steps = { ArrowDown:40, ArrowUp:-40, PageDown:scroll.clientHeight, PageUp:-scroll.clientHeight };
      if (event.key in steps) { event.preventDefault(); scroll.scrollTop += steps[event.key]; }
      else if (event.key === 'Home' || event.key === 'End') { event.preventDefault(); scroll.scrollTop = event.key === 'Home' ? 0 : scroll.scrollHeight; }
    };
    bar.onpointerdown = (event) => {
      event.preventDefault(); bar.setPointerCapture(event.pointerId);
      const rect = bar.getBoundingClientRect(), size = thumb.offsetHeight;
      const offset = event.target === thumb ? event.clientY - thumb.getBoundingClientRect().top : size / 2;
      const move = (y) => { const travel = rect.height - size; if (travel > 0) scroll.scrollTop = (y - rect.top - offset) / travel * (scroll.scrollHeight - scroll.clientHeight); };
      move(event.clientY);
      bar.onpointermove = (next) => move(next.clientY);
      bar.onpointerup = bar.onpointercancel = () => { bar.onpointermove = null; };
    };
    const draw = () => {
      const filtered = inventoryView(me.inv, state); let html = '', last = '';
      if (!filtered.length) html = '<p class="subtle">No items found.</p>';
      else if (state.group) {
        for (const row of filtered) {
          if (row.kind !== last) { if (last) html += '</div>'; html += `<h4 class="inventory-group">${esc(row.kind)}</h4><div class="grid">`; last = row.kind; }
          html += host.slotHtml(row.stack, row.index);
        }
        html += '</div>';
      } else {
        html = '<div class="grid">' + filtered.map(row => host.slotHtml(row.stack, row.index)).join('');
        if (!state.query && !state.type && state.sort === 'slot') for (let i = used; i < 32; i++) html += host.slotHtml(null, '');
        html += '</div>';
      }
      contents.innerHTML = html; host.wireSlots(contents); syncScroll();
    };
    shell.querySelectorAll('.inventory-category').forEach(button => { button.onclick = () => {
      state.type = button.dataset.type; shell.querySelectorAll('.inventory-category').forEach(b => b.setAttribute('aria-pressed', String(b === button))); scroll.scrollTop = 0; draw();
    }; });
    toggle.onclick = () => { state.searchOpen = !state.searchOpen; searchRow.hidden = !state.searchOpen; toggle.setAttribute('aria-expanded', String(state.searchOpen)); if (state.searchOpen) search.focus(); };
    search.oninput = () => { state.query = search.value; toggle.dataset.active = String(Boolean(state.query.trim())); toggle.title = state.query.trim() ? 'Search items (filter active)' : 'Search items'; scroll.scrollTop = 0; draw(); };
    sort.onkeydown = (event) => event.stopPropagation();
    sort.onchange = () => { state.sort = sort.value; scroll.scrollTop = 0; draw(); };
    group.onclick = () => { state.group = !state.group; group.setAttribute('aria-pressed', String(state.group)); scroll.scrollTop = 0; draw(); };
    body.replaceChildren(shell);
    const foot = make('div', { className: 'inv-foot' });
    foot.innerHTML = `<span class="subtle">${used} / 32 slots</span><span class="gold">¤ ${gold}</span>`;
    const help = make('p', { className: 'subtle' });
    help.innerHTML = host.touchMode ? 'Tap an item for everything you can do with it: use, equip, throw, <b>combine with another item</b>, use it on something in the world, give it to a friend.' : 'Click an item for actions. <b>Drag an item onto another to combine them</b> — onto the world to use it there, onto a party member to hand it over, onto the character sheet (P) to equip it.';
    body.append(foot, help); draw();
    if (typeof ResizeObserver !== 'undefined') { this.scrollObserver = new ResizeObserver(syncScroll); this.scrollObserver.observe(scroll); this.scrollObserver.observe(contents); }
  }
  wireSlots(root) {
    $$('.slot', root).forEach((el) => {
      const ref = el.dataset.ref;
      const slot = () => ({ craft: el.dataset.craft, eslot: el.dataset.eslot });
      el.onclick = (ev) => pressSlot(this.host, ref, ev.clientX, ev.clientY, slot());
      el.oncontextmenu = (ev) => { ev.preventDefault(); if (ref !== '') this.host.itemMenu(ref, ev.clientX, ev.clientY); };
      el.ondragstart = (ev) => { ev.dataTransfer.setData('text/plain', ref); this.host.dragRef = ref; };
      el.ondragend = () => { this.host.dragRef = null; $$('.slot').forEach((s) => s.classList.remove('combo-ok', 'combo-no')); };
      el.ondragover = (ev) => {
        ev.preventDefault();
        const fits = dragOverSlot(this.host, ref, ev.clientX, ev.clientY, slot());
        if (fits === null) return;
        el.classList.toggle('combo-ok', fits);
        el.classList.toggle('combo-no', !fits);
      };
      el.ondragleave = () => el.classList.remove('combo-ok', 'combo-no');
      el.ondrop = (ev) => {
        ev.preventDefault();
        el.classList.remove('combo-ok', 'combo-no');
        dropOnSlot(this.host, ev.dataTransfer.getData('text/plain'), ref, slot());
      };
    });
  }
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

