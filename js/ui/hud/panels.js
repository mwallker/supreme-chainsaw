// The panels: backpack, crafting, character, journal, container, merchant, party and connection, and the log. They show the
// state and send actions. What has to be aimed at the world is handed over to input.js.
import { mountEffects } from '../../render/vfx/settings.js';
import { nativeOf } from '../../platform/view.js';
import { ITEMS, itemName, SHOP, sellPrice } from '../../data/items.js';
import { OBJECTS, objName } from '../../data/objects.js';
import { CLASSES, ATTRS } from '../../data/classes.js';
import { HEROES } from '../../data/heroes.js';
import { RECIPES } from '../../data/recipes.js';
import { SKILLS } from '../../gameplay/skills.js';
import { weaponOf, speedOf, armorOf, throwRange, throwAp, objectReach, objectThrowRange, objectThrowAp, critChance, countItem, statMult } from '../../gameplay/entities.js';
import { matchCombination, describeResult, recipeMissing, stackAt, toolName } from '../../gameplay/crafting.js';
import { questJournal } from '../../gameplay/quests.js';
import { esc, dist } from '../../util.js';
import { skillIcon } from '../skill-art.js';
import { itemIcon } from '../item-art.js';
import { $, $$, make } from '../dom.js';
import { Part } from './part.js';
import { itemTip } from './tips.js';
import { Inventory } from '../inventory.js';
import { createComponent, HUD_DARK } from '../components.js';
import { COMPONENT } from '../enums.js';

export class Panels extends Part {
  /**
   * @param {any} view
   * @param {import('./popups.js').Popups} popups
   * @param {{ effects: any, aim: (targeting: any) => void, lookAt: () => void, toggleLight: () => boolean }} on the settings of the
   *   effects, and what to do when an item is to be aimed, the camera to go back to the player, or the light map to be switched
   */
  constructor(view, popups, on) {
    super(view, popups);
    this.on = on;
    this.panels = {};
    this.craftSlots = [null, null, null];
    this.picking = null;
    this.container = null;
    this.shop = null;
    this.sig = {};
    this.inventory = new Inventory(this);
    this.buildPanels();
  }

  /** Draws the open panels whose contents have changed. `changed` says that the player's own character has, or whose turn it is. */
  update(force, changed) {
    const S = this.S, me = this.me();
    const players = Object.values(S.entities).filter((e) => e.kind === 'player');
    if (changed) for (const id of ['inventory', 'craft', 'character', 'shop']) if (this.isOpen(id)) this.renderPanel(id);
    if (this.container) {
      const c = S.entities[this.container];
      if (!c || dist(c.x, c.y, me.x, me.y) > 1 || (c.type === 'pile' && !c.items?.length)) this.hide('container');
      else {
        const cs = JSON.stringify(c.items);
        if (force || cs !== this.sig.c) { this.sig.c = cs; this.renderPanel('container'); }
      }
    }
    if (this.shop) { const n = S.entities[this.shop]; if (!n || dist(n.x, n.y, me.x, me.y) > 2) this.hide('shop'); }
    const alive = Object.values(S.entities).filter((e) => e.kind === 'enemy' && !e.dead).map((e) => e.grp);
    const oSig = JSON.stringify([S.level, S.victory, [...new Set(alive)], S.quests]);
    if (oSig !== this.sig.o) { this.sig.o = oSig; if (this.isOpen('journal')) this.renderPanel('journal'); }
    // the party panel only when the party changes (not every clock tick: it has dropdowns)
    const ppSig = JSON.stringify([S.players, S.maxPlayers, players.map((p) => [p.id, p.name, p.level, p.online])]);
    if (ppSig !== this.sig.pp) { this.sig.pp = ppSig; if (this.isOpen('net')) this.renderPanel('net'); }
  }
  /** The host answers that something is to be opened: a container, the merchant or the crafting panel. */
  open({ open, id }) {
    if (open === 'container') { this.container = id; this.show('container'); }
    else if (open === 'shop') { this.shop = id; if (!this.small()) this.show('inventory'); this.show('shop'); }
    else if (open === 'craft') { if (!this.small()) this.show('inventory'); this.show('craft'); }
  }
  /** Gives up the choice of a second item to combine with. Returns whether there was one to make. */
  stopPicking() {
    if (this.picking == null) return false;
    this.picking = null;
    this.renderPanel('inventory');
    return true;
  }
  anyOpen() { return Object.keys(this.panels).some((id) => this.isOpen(id)); }
  /** Closes the last of the open panels. */
  hideLast() {
    const open = Object.keys(this.panels).filter((id) => this.isOpen(id));
    if (open.length) this.hide(open[open.length - 1]);
  }

  /** dock: 'l' (left, to the right of the party portraits), 'r' (right edge) or 'c' (floating, centred).
   *  Panels share a dock slot: opening one closes the other panels docked on the same side, like the sheets in Divinity. */
  makePanel(id, title, dock, width, icon = '') {
    const p = make('div', { className: `panel dock-${dock} hidden`, id: 'panel-' + id });
    p.style.width = width + 'px';
    if (dock === 'c') Object.assign(p.style, { left: `calc(50% - ${width / 2}px)`, top: '64px' });
    p.innerHTML = `<header>${icon ? `<span class="hic">${icon}</span>` : ''}<span class="t">${title}</span><button class="x" aria-label="Close" title="Close"></button></header><div class="body"></div>`;
    $('#panels').appendChild(p);
    $('.x', p).onclick = () => this.hide(id);
    // drag
    const h = $('header', p);
    h.onmousedown = (ev) => {
      if (ev.target.tagName === 'BUTTON') return;
      const r = p.getBoundingClientRect(), ox = ev.clientX - r.left, oy = ev.clientY - r.top;
      const mv = (e) => { p.style.left = e.clientX - ox + 'px'; p.style.top = Math.max(0, e.clientY - oy) + 'px'; p.style.right = 'auto'; p.style.bottom = 'auto'; };
      const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); };
      addEventListener('mousemove', mv); addEventListener('mouseup', up);
    };
    this.panels[id] = { el: p, body: $('.body', p), dock };
    return p;
  }
  /** The backpack is a window of stained glass of its own, with the place and the manners of a panel. */
  makeBackpack() {
    const el = make('div', { className: 'backpack-dock hidden', id: 'panel-inventory' });
    $('#panels').appendChild(el);
    this.panels.inventory = { el, body: el, dock: 'r' };
  }
  buildPanels() {
    // left: the character-side sheets · right: the backpack · centre: everything else
    this.makeBackpack();
    this.makePanel('craft', 'Crafting', 'l', 460, '⚒');
    this.makePanel('character', 'Character', 'l', 400);
    this.makePanel('journal', 'Quest Journal', 'l', 460, '📜');
    this.makePanel('effects', 'Visual effects', 'r', 310);
    mountEffects(this.panels.effects.body, this.on.effects);
    this.makePanel('net', 'Party & Connection', 'c', 380);
    this.makePanel('container', 'Container', 'l', 340);
    this.makePanel('shop', 'Merchant', 'l', 380);
    $$('#menubar button[data-panel]').forEach((b) => (b.onclick = () => this.toggle(b.dataset.panel)));
    $('#menubar [data-act=center]').onclick = () => { this.on.lookAt(); };
    $('#menubar [data-act=log]').onclick = () => this.setLogOpen($('#logbox').classList.contains('hidden'));
    $('#menubar [data-act=light]').onclick = (ev) => ev.currentTarget.classList.toggle('on', this.on.toggleLight());
  }
  small() { return innerWidth < 760 || innerHeight < 500; }
  show(id) {
    const dock = this.panels[id].dock, small = this.small();
    // bottom sheets (small screens): one at a time; otherwise one panel per docked side
    for (const k of Object.keys(this.panels)) if (k !== id && this.isOpen(k) && (small || (dock !== 'c' && this.panels[k].dock === dock))) this.hide(k);
    this.panels[id].el.classList.remove('hidden'); this.renderPanel(id); this.syncMenu();
  }
  hide(id) {
    this.panels[id].el.classList.add('hidden');
    if (id === 'container') this.container = null;
    if (id === 'shop') this.shop = null;
    this.syncMenu();
  }
  toggle(id) { this.isOpen(id) ? this.hide(id) : this.show(id); }
  setLogOpen(open) {
    $('#logbox').classList.toggle('hidden', !open);
    const button = $('#menubar [data-act=log]');
    button.classList.toggle('on', open);
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', open ? 'Close chat and log' : 'Open chat and log');
    if (open) { const log = $('#log'); log.scrollTop = log.scrollHeight; }
    else if (document.activeElement === $('#chat')) $('#chat').blur();
  }
  isOpen(id) { return !this.panels[id].el.classList.contains('hidden'); }
  syncMenu() {
    $$('#menubar button[data-panel]').forEach((b) => b.classList.toggle('on', this.isOpen(b.dataset.panel)));
    // the minimap and objectives make room for the right-hand panel
    $('#game').classList.toggle('right-open', !this.small() && Object.keys(this.panels).some((k) => this.panels[k].dock === 'r' && this.isOpen(k)));
  }
  renderPanel(id) {
    if (!this.me()) return;
    const f = { inventory: this.renderInventory, craft: this.renderCraft, character: this.renderCharacter, journal: this.renderJournal, net: this.renderNet, container: this.renderContainer, shop: this.renderShop }[id];
    if (f) f.call(this, this.panels[id].body);
  }

  renderJournal(body) {
    const S = this.S, info = S.levelInfo;
    if (!info) { body.textContent = 'No active objectives.'; return; }
    const alive = new Set(Object.values(S.entities).filter((e) => e.kind === 'enemy' && !e.dead).map((e) => e.grp));
    const next = info.encounters.find((e) => alive.has(e.id));
    const boss = info.encounters.find((e) => e.boss);
    const open = !boss || !alive.has(boss.id);
    const entries = questJournal(S);
    const labels = { available: 'Available', active: 'In progress', completed: 'Completed', failed: 'Failed' };
    const quests = entries.length ? '<h4>Quests</h4>' + entries.map((entry) => `
      <article class="quest-entry">
        <h4>${esc(entry.title)}</h4><small class="quest-status ${entry.status}">${labels[entry.status]}${entry.pendingHandoff ? ' · Report back' : ''}</small>
        <p>${esc(entry.objective)}</p>
        ${entry.hint ? `<p class="subtle">${esc(entry.hint)}</p>` : ''}
        ${entry.history.length ? `<ol>${entry.history.map((note) => `<li>${esc(note)}</li>`).join('')}</ol>` : ''}
      </article>`).join('') : '';
    body.innerHTML = `<div class="journal"><p class="journal-eyebrow">CURRENT CHAPTER</p><h3>${esc(info.name)}</h3><p class="subtle">Follow the road and clear the encounters to reach the Waygate.</p><h4>Objectives</h4>` +
      info.encounters.map((e) => `<div class="journal-entry ${alive.has(e.id) ? (e === next ? 'next' : '') : 'done'}"><span aria-hidden="true">${alive.has(e.id) ? (e.boss ? '☠' : '◇') : '✓'}</span><span>${esc(e.name)}</span><small>${alive.has(e.id) ? (e === next ? 'Next' : 'Ahead') : 'Complete'}</small></div>`).join('') +
      `<div class="journal-gate">${open ? '◈ Waygate open — gather the party there' : '◇ Waygate sealed'}</div>` +
      (S.victory ? '<div class="journal-gate">✦ Campaign complete!</div>' : '') +
      `<p class="subtle">Elemental kills on this level: <b>${S.envKills || 0}</b>${this.me()?.combos ? ` · reactions you set off: <b>${this.me().combos}</b>` : ''}</p>` +
      `<p class="subtle">Orange markers show campfires. Teal diamonds mark known quest contacts and clues.</p>` + quests + '</div>';
  }

  slotHtml(...args) { return this.inventory.slotHtml(...args); }
  iconHtml(...args) { return this.inventory.iconHtml(...args); }
  renderInventory(body) {
    if (this.backpack) return this.backpack.refresh();
    this.backpack = createComponent(COMPONENT.BACKPACK, { game: this, dark: HUD_DARK, closed: () => this.hide('inventory') });
    body.append(nativeOf(this.backpack.view));
  }
  wireSlots(root) { this.inventory.wireSlots(root); }
  itemMenu(...args) { this.inventory.itemMenu(...args); }

  // ================================================================ crafting
  setCraftSlot(i, ref) {
    const s = stackAt(this.me(), ref);
    if (!s) return;
    this.craftSlots = this.craftSlots.map((c) => (c && c.ref === ref ? null : c));
    this.craftSlots[i] = { ref, id: s.id };
    this.renderPanel('craft');
  }
  renderCraft(body) {
    const me = this.me();
    // re-validate refs (inventory indices shift)
    this.craftSlots = this.craftSlots.map((c) => {
      if (!c) return null;
      const s = stackAt(me, c.ref);
      if (s && s.id === c.id) return c;
      const i = me.inv.findIndex((x) => x.id === c.id);
      return i >= 0 ? { ref: String(i), id: c.id } : null;
    });
    const stacks = this.craftSlots.map((c) => c && stackAt(me, c.ref));
    const m = matchCombination(stacks);
    let res = `<span class="subtle">${this.touchMode ? 'Tap a slot to add an ingredient' : 'Drag ingredients here (or click a slot)'} — a weapon + coating works too, and tools like a mortar.</span>`;
    let ok = false;
    if (stacks.filter(Boolean).length >= 1) {
      if (!m) res = '<span class="need">These don\'t combine into anything known to nature.</span>';
      else if (m.kind === 'coat') { res = `→ <b>${esc(describeResult(m))}</b>`; ok = true; }
      else {
        const miss = recipeMissing(this.S, me, m.recipe, false);
        ok = !miss.length;
        res = `→ <b>${esc(describeResult(m))}</b>${this.S.recipes.includes(m.recipe.id) ? '' : ' <span class="have">(new!)</span>'}${miss.length ? `<br><span class="need">Requires ${esc(miss.join(', '))}</span>` : ''}`;
      }
    }
    const known = RECIPES.filter((r) => this.S.recipes.includes(r.id));
    const unknown = RECIPES.filter((r) => !this.S.recipes.includes(r.id));
    const rrow = (r) => {
      const [oid, oq] = r.out, od = ITEMS[oid];
      const miss = recipeMissing(this.S, me, r);
      const ing = Object.entries(r.in).map(([id, q]) => `<span class="${countItem(me, id) >= q ? 'have' : 'need'}">${q}× ${ITEMS[id].n}</span>`).join(' + ');
      const req = [r.tool && `tool: ${toolName(r.tool)}`, r.station && `at ${OBJECTS[r.station].n}`].filter(Boolean).join(', ');
      return `<div class="recipe" data-tip="${esc(itemTip({ id: oid, q: oq }))}">${this.iconHtml(oid, 'ri')}<span class="rt"><b>${oq > 1 ? oq + '× ' : ''}${od.n}</b><br>${ing}${req ? ` <span class="subtle">(${req})</span>` : ''}</span><button data-r="${r.id}" ${miss.length ? 'disabled' : ''}>Craft</button></div>`;
    };
    body.innerHTML = `
      <div class="craft-row">
        ${[0, 1, 2].map((i) => this.slotHtml(stacks[i], this.craftSlots[i]?.ref ?? '', `data-craft="${i}"`)).join('<span class="plus">+</span>')}
      </div>
      <div class="craft-row"><div class="result ${ok ? 'ok' : ''}">${res}</div><button id="combine-btn" class="big" ${ok && this.canAct() ? '' : 'disabled'}>Combine</button></div>
      <div class="tabs"><b style="flex:1">Recipe book</b><span class="subtle">${known.length}/${RECIPES.length} discovered</span></div>
      <div class="recipes">${known.map(rrow).join('')}
      ${unknown.map((r) => `<div class="recipe unknown"><span class="ri mini">?</span><span class="rt">??? — <i>${esc(r.hint)}</i></span></div>`).join('')}</div>`;
    // craft slots: always droppable even when empty
    $$('[data-craft]', body).forEach((el) => el.setAttribute('data-ref', this.craftSlots[+el.dataset.craft]?.ref ?? ''));
    this.wireSlots(body);
    $$('[data-craft]', body).forEach((el) => {
      el.ondragstart = (ev) => ev.preventDefault();
      el.onclick = (ev) => {
        const i = +el.dataset.craft;
        if (this.craftSlots[i]) { this.craftSlots[i] = null; this.renderPanel('craft'); return; }
        const used = new Set(this.craftSlots.filter(Boolean).map((c) => c.ref));
        const opts = this.usableStacks().filter(({ ref }) => !used.has(ref)).map(({ ref, s }) => ({ ic: itemIcon(s.id) || ITEMS[s.id].i, color: ITEMS[s.id].c, label: `${esc(itemName(s))}${s.q > 1 ? ' ×' + s.q : ''}`, fn: () => this.setCraftSlot(i, ref) }));
        if (opts.length) this.popups.showCtx(ev.clientX, ev.clientY, 'Put in slot', opts);
      };
    });
    $('#combine-btn', body).onclick = () => {
      const refs = this.craftSlots.filter(Boolean).map((c) => c.ref);
      this.send({ type: 'combine', refs });
      this.craftSlots = [null, null, null];
    };
    $$('button[data-r]', body).forEach((b) => (b.onclick = () => this.send({ type: 'craft', recipe: b.dataset.r })));
  }

  // ================================================================ character
  renderCharacter(body) {
    const me = this.me();
    const w = weaponOf(me);
    const eq = (slot, ph, label) => `<div class="doll-slot">${this.slotHtml(me.eq[slot], 'eq:' + slot, `data-eslot="${slot}"`, ph)}<small>${label}</small></div>`;
    const cls = CLASSES[me.cls];
    body.innerHTML = `
      <div class="cs-head">
        <h2>${esc(me.name)}</h2>
        <div class="lvl"><span>Level ${me.level} ${cls.n}</span></div>
      </div>
      ${me.hero && HEROES[me.hero] ? `<p class="bio"><b>${esc(HEROES[me.hero].title)}.</b> ${esc(HEROES[me.hero].bio)}</p>` : ''}
      <div class="doll">
        <div class="doll-col">${eq('armor', '⛊', 'Armor')}</div>
        <div class="doll-fig" style="--pc:${me.color}">
          <div class="fig-glyph">${cls.glyph}</div>
          <div class="fig-base"></div>
          <div class="fig-hp"><div class="bar"><i style="width:${(100 * me.hp) / me.maxHp}%"></i></div><small>${me.hp} / ${me.maxHp} HP</small></div>
        </div>
        <div class="doll-col">${eq('weapon', '⚔', 'Weapon')}${eq('offhand', '⛉', 'Off-hand')}</div>
      </div>
      <div class="xp-row"><div class="bar xp"><i style="width:${me.xp / me.level}%"></i></div><small>${me.xp} / ${me.level * 100} XP</small></div>
      <div class="sect">
        <h4>Attributes ${me.pts ? `<span class="have">(${me.pts} points to spend)</span>` : ''}</h4>
        ${Object.entries(ATTRS).map(([k, a]) => `<div class="attr-row"><span class="an">${a.n}</span><span class="av">${me.attrs[k]}</span>${me.pts ? `<button data-a="${k}">+</button>` : ''}<small>${a.d}</small></div>`).join('')}
      </div>
      <div class="sect stats">
        <span>Health <b>${me.hp}/${me.maxHp}</b></span><span>Armor <b>${armorOf(me)}</b></span>
        <span>AP <b>3 max, +3/turn</b></span><span>Speed <b>${speedOf(me)} m/turn</b></span>
        <span>Weapon <b>${w.dmg.map((d) => Math.round(d * statMult(me, w.stat))).join('–')}</b> ${w.type || 'physical'}</span><span>Crit <b>${Math.round(critChance(me) * 100)}%</b></span>
        <span>Item throw <b>${throwRange(me)} m · ${throwAp(me)} AP</b></span><span>Object throw <b>${objectThrowRange(me)} m · ${objectThrowAp(me)} AP</b></span><span>Object reach <b>${objectReach(me)} m</b></span>
      </div>
      <div class="sect">
        <h4>Skills</h4>
        ${me.skills.map((sk) => { const s = SKILLS[sk.id]; return `<div class="skill-row">${skillIcon(sk.id)}<div><b>${s.n}</b> <span class="subtle">${s.ap} AP · cd ${s.cd}</span><br>${esc(s.d)}</div></div>`; }).join('')}
        <div class="skill-row"><div><b>Telekinesis</b> <span class="subtle">${me.telekinesis ? 'learned · passive' : 'passive · 1 point'}</span><br>Move and throw objects within 4 m.${!me.telekinesis ? ` <button id="learn-telekinesis" ${me.pts ? '' : 'disabled'}>Learn</button>` : ''}</div></div>
        ${me.passive === 'quick_toss' ? `<div class="skill-row">${skillIcon('quick_toss')}<div><b>Quick Toss</b> <span class="subtle">passive</span><br>Throwing items costs only 1 AP.</div></div>` : ''}
      </div>`;
    this.wireSlots(body);
    const learn = $('#learn-telekinesis', body);
    if (learn) learn.onclick = () => this.send({ type: 'learnTelekinesis' });
    $$('button[data-a]', body).forEach((b) => (b.onclick = () => this.send({ type: 'allocate', attr: b.dataset.a })));
  }

  // ================================================================ container & shop
  renderContainer(body) {
    const c = this.S.entities[this.container];
    if (!c) return;
    this.panels.container.el.querySelector('.t').textContent = c.kind === 'enemy' ? `${c.name} (remains)` : objName(c);
    const items = c.items || [];
    body.innerHTML = items.length
      ? items.map((s, i) => `<div class="list-row" data-tip="${esc(itemTip(s))}">${this.iconHtml(s.id)}<span class="nm">${esc(itemName(s))}${s.q > 1 ? ' ×' + s.q : ''}</span><button data-i="${i}">Take</button></div>`).join('') + `<div class="row end"><button id="take-all" class="big">Take all</button></div>`
      : '<p class="subtle">Empty.</p>';
    $$('button[data-i]', body).forEach((b) => (b.onclick = () => this.send({ type: 'take', from: c.id, idx: +b.dataset.i })));
    if ($('#take-all', body)) $('#take-all', body).onclick = () => this.send({ type: 'take', from: c.id, all: true });
  }
  renderShop(body) {
    const me = this.me();
    const gold = countItem(me, 'gold');
    body.innerHTML = `<p class="subtle">"Flasks, fuses and fixings. Mind the oil." — Gold: <b class="gold">¤ ${gold}</b></p>` +
      SHOP.map(([id, price]) => { const q = id === 'arrows' ? 10 : 1; return `<div class="list-row" data-tip="${esc(itemTip({ id, q }))}">${this.iconHtml(id)}<span class="nm">${q > 1 ? q + '× ' : ''}${ITEMS[id].n}</span><span class="gold">${price * q}g</span><button data-b="${id}" data-q="${q}" ${gold >= price * q ? '' : 'disabled'}>Buy</button></div>`; }).join('') +
      `<h4 style="margin:10px 0 4px">Sell</h4>` + (me.inv.map((s, i) => (s.id === 'gold' ? '' : `<div class="list-row">${this.iconHtml(s.id)}<span class="nm">${esc(itemName(s))}${s.q > 1 ? ' ×' + s.q : ''}</span><span class="gold">${sellPrice(s.id)}g</span><button data-s="${i}">Sell</button></div>`)).join('') || '<p class="subtle">Nothing to sell.</p>');
    $$('button[data-b]', body).forEach((b) => (b.onclick = () => this.send({ type: 'buy', npc: this.shop, id: b.dataset.b, q: +b.dataset.q })));
    $$('button[data-s]', body).forEach((b) => (b.onclick = () => this.send({ type: 'sell', npc: this.shop, ref: +b.dataset.s })));
  }

  // ================================================================ net
  renderNet(body) {
    const n = this.v.net || {};
    const players = Object.values(this.S.entities).filter((e) => e.kind === 'player');
    const session = this.v.session;
    let html = '';
    if (this.v.solo) {
      html += `<p>This is a <b>solo campaign</b>: nobody else can join it. It is saved in this browser (every minute, and with the button below).</p>`;
    } else if (this.v.isHost) {
      html += `<p>You are the <b>host</b>. The world runs in this browser tab — keep it open. Progress is saved here only.</p>`;
      html += `<p>Room code: <b class="gold" style="font-size:20px;letter-spacing:3px;user-select:text">${n.code}</b> <button id="copy-code">Copy code</button> <button id="copy-link">Copy invite link</button><br><span class="subtle">Friends press “Join a friend’s campaign” and enter it, at any time. Players who drop out get their own character back.</span></p>`;
      if (n.online === false) html += `<p class="need">No internet connection to the game service: friends can only join from this browser for now.</p>`;
    } else html += `<p>Connected to the host.</p>`;
    if (!this.v.solo) {
      const ctl = session ? session.controllers() : {};
      const guests = session ? [...session.guests.values()].filter((g) => g.inGame) : [];
      html += `<h4>Party (${Object.keys(this.S.players).length}/${this.S.maxPlayers || 4} online)</h4>` + players.map((p) => {
        const pid = ctl[p.id];
        let right = p.online ? `<span class="have">${p.id === this.v.myEid ? 'you' : 'online'}</span>` : '<span class="subtle">offline</span>';
        if (session) {
          if (pid && pid !== 'host') right += ` <button data-kick="${pid}" title="Remove this player from the game">Kick</button>`;
          if (!p.online) {
            const who = [['host', 'me (host)'], ...guests.map((g) => [g.pid, `the player of ${this.S.entities[g.eid]?.name ?? '?'}`])];
            right += ` <select data-give="${p.id}" title="Who plays this character"><option value="">Give to…</option>${who.map(([pid, nm]) => `<option value="${pid}">${esc(nm)}</option>`).join('')}</select>`;
          }
        }
        return `<div class="list-row"><span class="ic" style="color:${p.color}">${CLASSES[p.cls].glyph}</span><span class="nm">${esc(p.name)} <span class="subtle">Lv ${p.level} ${CLASSES[p.cls].n}</span></span>${right}</div>`;
      }).join('');
      if (session) html += `<p class="subtle">Returning players are recognised by their browser and get their own character back. "Give to…" moves a player onto an offline character; next session they keep it.</p>`;
    }
    html += `<div class="row end">${this.v.isHost ? '<button id="save-btn">Save campaign</button>' : ''}<button id="leave-btn">Leave</button></div>`;
    body.innerHTML = html;
    if ($('#copy-code', body)) $('#copy-code', body).onclick = () => navigator.clipboard?.writeText(n.code).then(() => this.toast('Copied!', 'info'));
    if ($('#copy-link', body)) $('#copy-link', body).onclick = () => navigator.clipboard?.writeText(`${location.origin}${location.pathname}#join=${n.code}`).then(() => this.toast('Invite link copied!', 'info'));
    if ($('#save-btn', body)) $('#save-btn', body).onclick = () => this.toast(this.v.save() ? 'Campaign saved.' : 'Saving is unavailable in this browser (storage blocked).', 'info');
    $('#leave-btn', body).onclick = () => { if (confirm('Leave the game?')) location.reload(); };
    body.querySelectorAll('[data-kick]').forEach((b) => (b.onclick = () => { if (confirm('Remove this player from the game?')) session.kick(b.dataset.kick); }));
    body.querySelectorAll('[data-give]').forEach((sel) => (sel.onchange = () => {
      if (!sel.value) return;
      const r = session.assign(sel.value, sel.dataset.give);
      if (r.error) this.toast(r.error);
      this.renderPanel('net');
    }));
  }
}
