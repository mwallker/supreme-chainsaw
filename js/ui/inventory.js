import { ITEMS, COAT, itemKind, itemName, rarityOf, sellPrice } from '../data/items.js';
import { countItem, throwAp } from '../sim/entities.js';
import { matchCombination, describeResult, stackAt } from '../sim/crafting.js';
import { esc } from '../util.js';
import { itemIcon } from './item-art.js';
import { itemTip } from './hud/tips.js';
import { $$ } from './hud/dom.js';

// Keep the original indices so a host can attach actions without sorting its inventory.
export function inventoryView(stacks, { query = '', type = '', sort = 'slot', group = false } = {}) {
  const term = query.trim().toLocaleLowerCase();
  const rows = stacks.flatMap((stack, index) => {
    if (!stack || !ITEMS[stack.id]) return [];
    const name = itemName(stack), kind = itemKind(ITEMS[stack.id]);
    return name.toLocaleLowerCase().includes(term) && (!type || kind === type) ? [{ stack, index, name, kind }] : [];
  });
  rows.sort((a, b) => (group ? a.kind.localeCompare(b.kind) : 0) ||
    (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'quantity' ? b.stack.q - a.stack.q : 0) || a.index - b.index);
  return rows;
}


export class Inventory {
  constructor(host) { this.host = host; this.state = { query: '', type: '', sort: 'slot', group: false }; }
  // ================================================================ inventory
  slotHtml(s, ref, extra = '', ph = '') {
    if (!s) return `<div class="slot empty" data-ref="${ref}" ${extra}>${ph ? `<span class="ph">${ph}</span>` : ''}</div>`;
    const d = ITEMS[s.id];
    const coat = s.d?.coat ? `coat" style="--coat:${COAT[s.d.coat].c}` : '';
    const pick = this.host.picking === String(ref) ? 'picking' : '';
    return `<div class="slot r-${rarityOf(s)} ${coat} ${pick}" draggable="true" data-ref="${ref}" data-tip="${esc(itemTip(s))}" ${extra}>${itemIcon(s.id) || `<span class="g" style="color:${d.c}">${d.i}</span>`}${s.q > 1 ? `<span class="q">${s.q}</span>` : ''}</div>`;
  }
  // small item icon on a slot sprite, for list rows (shop, loot, recipes)
  iconHtml(id, cls = 'ic') {
    const d = ITEMS[id];
    return `<span class="${cls} mini r-${rarityOf({ id })}" style="color:${d.c}">${itemIcon(id) || d.i}</span>`;
  }
  renderInventory(body) {
    const host = this.host, me = host.me();
    const state = this.state;
    const types = [...new Set(inventoryView(me.inv).map(row => row.kind))].sort();
    const gold = countItem(me, 'gold'), used = me.inv.filter(Boolean).length;
    const control = document.createElement('div');
    control.className = 'inventory-controls';
    control.innerHTML = `<label>Search <input type="search" aria-label="Search items" placeholder="Item name"></label>
      <label>Type <select class="inventory-type" aria-label="Item type"><option value="">All types</option></select></label>
      <label>Sort <select class="inventory-sort" aria-label="Sort items"><option value="slot">Slot order</option><option value="name">Name</option><option value="quantity">Quantity</option></select></label>
      <label><input type="checkbox"> Group by type</label>`;
    const search = control.querySelector('input[type=search]'), type = control.querySelector('.inventory-type');
    const sort = control.querySelector('.inventory-sort'), group = control.querySelector('input[type=checkbox]');
    for (const kind of types) { const option = document.createElement('option'); option.value = kind; option.textContent = kind; type.append(option); }
    search.value = state.query; type.value = state.type; sort.value = state.sort; group.checked = state.group;
    const contents = document.createElement('div');
    const draw = () => {
      const filtered = inventoryView(me.inv, state);
      let html = '', last = '';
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
      contents.innerHTML = html; host.wireSlots(contents);
    };
    search.oninput = () => { state.query = search.value; draw(); };
    type.onchange = () => { state.type = type.value; draw(); };
    sort.onchange = () => { state.sort = sort.value; draw(); };
    group.onchange = () => { state.group = group.checked; draw(); };
    body.replaceChildren(control, contents);
    const foot = document.createElement('div'); foot.className = 'inv-foot';
    foot.innerHTML = `<span class="subtle">${used} / 32 slots</span><span class="gold">¤ ${gold}</span>`;
    const help = document.createElement('p'); help.className = 'subtle';
    help.innerHTML = host.touchMode ? 'Tap an item for everything you can do with it: use, equip, throw, <b>combine with another item</b>, use it on something in the world, give it to a friend.' : 'Click an item for actions. <b>Drag an item onto another to combine them</b> — onto the world to use it there, onto a party member to hand it over, onto the character sheet (P) to equip it.';
    body.append(foot, help); draw();
  }
  wireSlots(root) {
    $$('.slot', root).forEach((el) => {
      const ref = el.dataset.ref;
      el.onclick = (ev) => {
        if (el.dataset.craft != null) { this.host.craftSlots[+el.dataset.craft] = null; this.host.renderPanel('craft'); return; }
        if (ref === '') return;
        if (this.host.picking != null) {
          const first = this.host.picking;
          this.host.picking = null;
          if (first !== ref) this.host.send({ type: 'combine', refs: [first, ref] });
          this.host.renderPanel('inventory');
          return;
        }
        this.host.itemMenu(ref, ev.clientX, ev.clientY);
      };
      el.oncontextmenu = (ev) => { ev.preventDefault(); if (ref !== '') this.host.itemMenu(ref, ev.clientX, ev.clientY); };
      el.ondragstart = (ev) => { ev.dataTransfer.setData('text/plain', ref); this.host.dragRef = ref; };
      el.ondragend = () => { this.host.dragRef = null; $$('.slot').forEach((s) => s.classList.remove('combo-ok', 'combo-no')); };
      el.ondragover = (ev) => {
        ev.preventDefault();
        if (this.host.dragRef == null || this.host.dragRef === ref) return;
        if (el.dataset.craft != null) { el.classList.add('combo-ok'); return; }
        if (ref === '') return;
        const me = this.host.me();
        const a = stackAt(me, this.host.dragRef), b = stackAt(me, ref);
        if (!a || !b) { if (el.dataset.eslot) el.classList.add('combo-ok'); return; }
        const m = matchCombination([a, b]);
        el.classList.toggle('combo-ok', !!m);
        el.classList.toggle('combo-no', !m);
        if (m) this.host.popups.showTip(`<h4>Combine → ${esc(describeResult(m))}</h4>`, ev.clientX, ev.clientY);
      };
      el.ondragleave = () => el.classList.remove('combo-ok', 'combo-no');
      el.ondrop = (ev) => {
        ev.preventDefault();
        el.classList.remove('combo-ok', 'combo-no');
        const src = ev.dataTransfer.getData('text/plain');
        if (src === '' || src === ref) return;
        if (el.dataset.craft != null) { this.host.setCraftSlot(+el.dataset.craft, src); return; }
        if (el.dataset.eslot) {
          const me = this.host.me();
          const tgt = stackAt(me, ref), from = stackAt(me, src);
          if (tgt && from && matchCombination([from, tgt])) this.host.send({ type: 'combine', refs: [src, ref] });
          else if (!src.startsWith('eq:')) this.host.send({ type: 'equip', ref: +src });
          return;
        }
        if (ref === '') return;
        const me = this.host.me();
        const a = stackAt(me, src), b = stackAt(me, ref);
        const m = a && b && matchCombination([a, b]);
        if (m) this.host.send({ type: 'combine', refs: [src, ref] });
        else if (!src.startsWith('eq:') && !ref.startsWith('eq:')) this.host.send({ type: 'swap', from: +src, to: +ref });
        else this.host.toast("Those don't combine.");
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
    if (d.use && !isEq) o.push({ ic: '✚', label: d.use.drink || /Potion|Antidote/.test(d.n) ? 'Drink' : 'Use', fn: () => this.host.send({ type: 'use', ref: +ref }) });
    if (d.slot && !isEq) o.push({ ic: '⛨', label: 'Equip', fn: () => this.host.send({ type: 'equip', ref: +ref }) });
    if (isEq) o.push({ ic: '⛨', label: 'Unequip', fn: () => this.host.send({ type: 'unequip', slot: ref.slice(3) }) });
    o.push({ ic: '☛', label: 'Use on… (pick a target)', fn: () => this.host.on.aim({ kind: 'apply', ref: String(ref) }) });
    if (!isEq && s.id !== 'gold') o.push({ ic: '➚', label: `Throw… (${throwAp(me)} AP)`, fn: () => this.host.on.aim({ kind: 'throw', ref: String(ref) }) });
    o.push({ ic: '⚗', label: 'Combine with… (pick an item)', fn: () => { this.host.picking = String(ref); this.host.show('inventory'); this.host.toast('Now click the item to combine with.', 'info'); } });
    o.push({ ic: '⚒', label: 'Put in crafting grid', fn: () => { this.host.show('craft'); const i = this.host.craftSlots.findIndex((c) => !c); this.host.setCraftSlot(i < 0 ? 2 : i, String(ref)); } });
    if (!isEq) {
      for (const p of Object.values(this.host.S.entities)) if (p.kind === 'player' && p.id !== me.id && p.online) o.push({ ic: '🤝', label: `Give to ${esc(p.name)}`, fn: () => this.host.send({ type: 'give', ref: +ref, to: p.id }) });
      if (this.host.shop && s.id !== 'gold') o.push({ ic: '¤', label: `Sell for ${sellPrice(s.id)}g${s.q > 1 ? ' (shift: all)' : ''}`, fn: (ev) => this.host.send({ type: 'sell', npc: this.host.shop, ref: +ref, all: ev?.shiftKey }) });
      o.push({ ic: '⤓', label: 'Drop', fn: () => this.host.send({ type: 'drop', ref: +ref }) });
      if (s.q > 1) o.push({ ic: '⤓', label: 'Drop all', fn: () => this.host.send({ type: 'drop', ref: +ref, all: true }) });
    }
    this.host.popups.showCtx(x, y, itemName(s), o, this.host.touchMode ? itemTip(s) : null);
  }

}

