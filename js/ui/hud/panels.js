// The panels: backpack, crafting, character, journal, container, merchant, party and connection, and the log. They show the
// state and send actions. What has to be aimed at the world is handed over to input.js.
import { mountEffects } from '../../render/vfx/settings.js';
import { createPicture, createView, nativeOf } from '../../platform/view.js';
import { ask, copyText, findById, pageAddress, pageSize, reload } from '../../platform/page.js';
import { ELEMENT, EVENT } from '../../platform/enums.js';
import { ITEMS, itemName, SHOP, sellPrice } from '../../data/items.js';
import { OBJECTS, objName } from '../../data/objects.js';
import { CLASSES, ATTRS } from '../../data/classes.js';
import { HEROES } from '../../data/heroes.js';
import { RECIPES } from '../../data/recipes.js';
import { SKILLS } from '../../gameplay/skills.js';
import { weaponOf, speedOf, armorOf, throwRange, throwAp, objectReach, objectThrowRange, objectThrowAp, critChance, countItem, statMult } from '../../gameplay/entities.js';
import { matchCombination, describeResult, recipeMissing, stackAt, toolName } from '../../gameplay/crafting.js';
import { questJournal } from '../../gameplay/quests.js';
import { dist } from '../../util.js';
import { skillArt } from '../skill-art.js';
import { itemSign } from '../item-art.js';
import { Part } from './part.js';
import { itemTip } from './tips.js';
import { createItemIcon, createStackSlot, Inventory } from '../inventory.js';
import { createComponent, HUD_DARK } from '../components.js';
import { COMPONENT } from '../enums.js';

// Short ways to the views that the sheets are made of.
const box = (classes, ...children) => createView(ELEMENT.BOX, { classes }, ...children);
const text = (classes, ...children) => createView(ELEMENT.TEXT, { classes }, ...children);
const para = (classes, ...children) => createView(ELEMENT.PARAGRAPH, { classes }, ...children);
const strong = (...children) => createView(ELEMENT.STRONG, {}, ...children);
const note = (...children) => createView(ELEMENT.NOTE, {}, ...children);
const br = () => createView(ELEMENT.BREAK);
function button(label, press, props = {}) {
  const view = createView(ELEMENT.BUTTON, { text: label, ...props });
  view.onPress(press);
  return view;
}
const many = (stack) => (stack.q > 1 ? ' ×' + stack.q : '');
const bar = (classes, percent) => box(classes, createView(ELEMENT.MARK, { style: { width: `${percent}%` } }));
const listRow = (tip, ...children) => createView(ELEMENT.BOX, { classes: 'list-row', data: tip ? { tip } : {} }, ...children);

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
    const style = { width: `${width}px`, ...(dock === 'c' && { left: `calc(50% - ${width / 2}px)`, top: '64px' }) };
    const heading = text('t', title), body = box('body');
    const header = createView(ELEMENT.HEADER, {}, icon && text('hic', icon), heading, button(undefined, () => this.hide(id), { classes: 'x', label: 'Close', title: 'Close' }));
    const panel = createView(ELEMENT.BOX, { classes: `panel dock-${dock} hidden`, id: 'panel-' + id, style }, header, body);
    findById('panels').add(panel);
    header.onPointerDrag((press) => {
      if (press.onButton || this.touchMode) return null;
      const from = panel.bounds(), ox = press.x - from.left, oy = press.y - from.top;
      return ({ x, y }) => {
        if (x === press.x && y === press.y) return; // only a real movement takes it off its place
        panel.setStyle('left', `${x - ox}px`).setStyle('top', `${Math.max(0, y - oy)}px`).setStyle('right', 'auto').setStyle('bottom', 'auto');
      };
    });
    this.panels[id] = { el: panel, body, heading, dock };
    return panel;
  }
  /** The backpack is a window of stained glass of its own, with the place and the manners of a panel. */
  makeBackpack() {
    const dock = createView(ELEMENT.BOX, { classes: 'backpack-dock hidden', id: 'panel-inventory' });
    findById('panels').add(dock);
    this.panels.inventory = { el: dock, body: dock, dock: 'r' };
  }
  buildPanels() {
    // left: the character-side sheets · right: the backpack · centre: everything else
    this.makeBackpack();
    this.makePanel('craft', 'Crafting', 'l', 460, '⚒');
    this.makePanel('character', 'Character', 'l', 400);
    this.makePanel('journal', 'Quest Journal', 'l', 460, '📜');
    this.makePanel('effects', 'Visual effects', 'r', 310);
    mountEffects(nativeOf(this.panels.effects.body), this.on.effects);
    this.makePanel('net', 'Party & Connection', 'c', 380);
    this.makePanel('container', 'Container', 'l', 340);
    this.makePanel('shop', 'Merchant', 'l', 380);
    const act = { center: () => this.on.lookAt(), log: () => this.setLogOpen(findById('logbox').hasClass('hidden')), light: (own) => own.setClass('on', this.on.toggleLight()) };
    for (const item of findById('menubar').children()) {
      const panel = item.data('panel'), does = act[item.data('act')];
      if (panel) item.press(() => this.toggle(panel)); else if (does) item.press(() => does(item));
    }
  }
  small() { const page = pageSize(); return page.width < 760 || page.height < 500; }
  show(id) {
    const dock = this.panels[id].dock, small = this.small();
    // bottom sheets (small screens): one at a time; otherwise one panel per docked side
    for (const k of Object.keys(this.panels)) if (k !== id && this.isOpen(k) && (small || (dock !== 'c' && this.panels[k].dock === dock))) this.hide(k);
    this.panels[id].el.setClass('hidden', false); this.renderPanel(id); this.syncMenu();
  }
  hide(id) {
    this.panels[id].el.addClass('hidden');
    if (id === 'container') this.container = null;
    if (id === 'shop') this.shop = null;
    this.syncMenu();
  }
  toggle(id) { this.isOpen(id) ? this.hide(id) : this.show(id); }
  setLogOpen(open) {
    findById('logbox').setClass('hidden', !open);
    const own = findById('menubar').children().find((item) => item.data('act') === 'log');
    own.setClass('on', open).set({ expanded: open, label: open ? 'Close chat and log' : 'Open chat and log' });
    if (open) { const log = findById('log'); log.scroll = log.scrollHeight; }
    else findById('chat').dropFocus();
  }
  isOpen(id) { return !this.panels[id].el.hasClass('hidden'); }
  syncMenu() {
    for (const item of findById('menubar').children()) if (item.data('panel')) item.setClass('on', this.isOpen(item.data('panel')));
    // the minimap and objectives make room for the right-hand panel
    findById('game').setClass('right-open', !this.small() && Object.keys(this.panels).some((k) => this.panels[k].dock === 'r' && this.isOpen(k)));
  }
  renderPanel(id) {
    if (!this.me()) return;
    const f = { inventory: this.renderInventory, craft: this.renderCraft, character: this.renderCharacter, journal: this.renderJournal, net: this.renderNet, container: this.renderContainer, shop: this.renderShop }[id];
    if (f) f.call(this, this.panels[id].body);
  }

  renderJournal(body) {
    const S = this.S, info = S.levelInfo;
    if (!info) { body.clear().add('No active objectives.'); return; }
    const alive = new Set(Object.values(S.entities).filter((e) => e.kind === 'enemy' && !e.dead).map((e) => e.grp));
    const next = info.encounters.find((e) => alive.has(e.id));
    const boss = info.encounters.find((e) => e.boss);
    const open = !boss || !alive.has(boss.id);
    const entries = questJournal(S);
    const labels = { available: 'Available', active: 'In progress', completed: 'Completed', failed: 'Failed' };
    const h4 = (content) => createView(ELEMENT.MINOR_HEADING, { text: content });
    const quests = entries.map((entry) => createView(ELEMENT.CARD, { classes: 'quest-entry' },
      h4(entry.title), createView(ELEMENT.NOTE, { classes: `quest-status ${entry.status}`, text: `${labels[entry.status]}${entry.pendingHandoff ? ' · Report back' : ''}` }),
      para('', entry.objective),
      entry.hint && para('subtle', entry.hint),
      entry.history.length && createView(ELEMENT.LIST, {}, ...entry.history.map((line) => createView(ELEMENT.ITEM, { text: line })))));
    const combos = this.me()?.combos;
    body.clear().add(box('journal',
      para('journal-eyebrow', 'CURRENT CHAPTER'), createView(ELEMENT.HEADING, { text: info.name }), para('subtle', 'Follow the road and clear the encounters to reach the Waygate.'), h4('Objectives'),
      ...info.encounters.map((e) => box(`journal-entry ${alive.has(e.id) ? (e === next ? 'next' : '') : 'done'}`,
        createView(ELEMENT.TEXT, { silent: true, text: alive.has(e.id) ? (e.boss ? '☠' : '◇') : '✓' }), text('', e.name), note(alive.has(e.id) ? (e === next ? 'Next' : 'Ahead') : 'Complete'))),
      box('journal-gate', open ? '◈ Waygate open — gather the party there' : '◇ Waygate sealed'),
      S.victory && box('journal-gate', '✦ Campaign complete!'),
      para('subtle', 'Elemental kills on this level: ', strong(String(S.envKills || 0)), combos && ' · reactions you set off: ', combos && strong(String(combos))),
      para('subtle', 'Orange markers show campfires. Teal diamonds mark known quest contacts and clues.'),
      entries.length && h4('Quests'), ...quests));
  }

  renderInventory(body) {
    if (this.backpack) return this.backpack.refresh();
    this.backpack = createComponent(COMPONENT.BACKPACK, { game: this, dark: HUD_DARK, closed: () => this.hide('inventory') });
    body.add(this.backpack.view);
  }
  itemMenu(...args) { this.inventory.itemMenu(...args); }

  // ================================================================ crafting
  setCraftSlot(i, ref) {
    const s = stackAt(this.me(), ref);
    if (!s) return;
    this.craftSlots = this.craftSlots.map((c) => (c && c.ref === ref ? null : c));
    this.craftSlots[i] = { ref, id: s.id };
    this.renderPanel('craft');
  }
  /** A press on a place of the crafting grid: empties it, or asks what to put there. */
  pressCraftSlot(i, x, y) {
    if (this.craftSlots[i]) { this.craftSlots[i] = null; this.renderPanel('craft'); return; }
    const used = new Set(this.craftSlots.filter(Boolean).map((c) => c.ref));
    const opts = this.usableStacks().filter(({ ref }) => !used.has(ref)).map(({ ref, s }) => ({ ...itemSign(s.id), color: ITEMS[s.id].c, text: `${itemName(s)}${many(s)}`, fn: () => this.setCraftSlot(i, ref) }));
    if (opts.length) this.popups.showCtx(x, y, 'Put in slot', opts);
  }
  /** What the crafting grid would make, and whether it can be made. */
  craftResult(stacks) {
    const me = this.me(), m = matchCombination(stacks);
    if (!stacks.some(Boolean)) return { ok: false, says: [text('subtle', `${this.touchMode ? 'Tap a slot to add an ingredient' : 'Drag ingredients here (or click a slot)'} — a weapon + coating works too, and tools like a mortar.`)] };
    if (!m) return { ok: false, says: [text('need', "These don't combine into anything known to nature.")] };
    const made = ['→ ', strong(describeResult(m))];
    if (m.kind === 'coat') return { ok: true, says: made };
    const miss = recipeMissing(this.S, me, m.recipe, false);
    if (!this.S.recipes.includes(m.recipe.id)) made.push(' ', text('have', '(new!)'));
    if (miss.length) made.push(br(), text('need', `Requires ${miss.join(', ')}`));
    return { ok: !miss.length, says: made };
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
    const { ok, says } = this.craftResult(stacks);
    const known = RECIPES.filter((r) => this.S.recipes.includes(r.id));
    const unknown = RECIPES.filter((r) => !this.S.recipes.includes(r.id));
    const recipe = (r) => {
      const [oid, oq] = r.out, od = ITEMS[oid];
      const miss = recipeMissing(this.S, me, r);
      const parts = Object.entries(r.in).map(([id, q]) => text(countItem(me, id) >= q ? 'have' : 'need', `${q}× ${ITEMS[id].n}`));
      const needs = [r.tool && `tool: ${toolName(r.tool)}`, r.station && `at ${OBJECTS[r.station].n}`].filter(Boolean).join(', ');
      return createView(ELEMENT.BOX, { classes: 'recipe', data: { tip: itemTip({ id: oid, q: oq }) } }, createItemIcon(oid, 'ri'),
        text('rt', strong(`${oq > 1 ? oq + '× ' : ''}${od.n}`), br(), ...parts.flatMap((part, i) => (i ? [' + ', part] : [part])), needs && ' ', needs && text('subtle', `(${needs})`)),
        button('Craft', () => this.send({ type: 'craft', recipe: r.id }), { disabled: miss.length > 0 }));
    };
    const slots = [0, 1, 2].map((i) => createStackSlot(this, stacks[i], this.craftSlots[i]?.ref ?? '', { craft: i, press: ({ x, y }) => this.pressCraftSlot(i, x, y) }));
    const combine = button('Combine', () => {
      const refs = this.craftSlots.filter(Boolean).map((c) => c.ref);
      this.send({ type: 'combine', refs });
      this.craftSlots = [null, null, null];
    }, { id: 'combine-btn', classes: 'big', disabled: !(ok && this.canAct()) });
    const title = strong('Recipe book');
    title.setStyle('flex', '1');
    body.clear().add(
      box('craft-row', ...slots.flatMap((slot, i) => (i ? [text('plus', '+'), slot] : [slot]))),
      box('craft-row', box(`result ${ok ? 'ok' : ''}`, ...says), combine),
      box('tabs', title, text('subtle', `${known.length}/${RECIPES.length} discovered`)),
      box('recipes', ...known.map(recipe), ...unknown.map((r) => box('recipe unknown', text('ri mini', '?'), text('rt', '??? — ', createView(ELEMENT.MARK, { text: r.hint }))))));
  }

  // ================================================================ character
  renderCharacter(body) {
    const me = this.me();
    const w = weaponOf(me);
    const eq = (slot, hint, label) => box('doll-slot', createStackSlot(this, me.eq[slot], 'eq:' + slot, { eslot: slot, hint }), note(label));
    const cls = CLASSES[me.cls], hero = me.hero && HEROES[me.hero];
    const doll = box('doll-fig', box('fig-glyph', cls.glyph), box('fig-base'), box('fig-hp', bar('bar', (100 * me.hp) / me.maxHp), note(`${me.hp} / ${me.maxHp} HP`)));
    doll.setStyle('--pc', me.color);
    const stat = (name, value, ...after) => text('', `${name} `, strong(value), ...after);
    const skill = (art, name, about, ...says) => box('skill-row', art && createPicture(art), box('', strong(name), ' ', text('subtle', about), br(), ...says));
    const h4 = (...children) => createView(ELEMENT.MINOR_HEADING, {}, ...children);
    body.clear().add(
      box('cs-head', createView(ELEMENT.SUBTITLE, { text: me.name }), box('lvl', text('', `Level ${me.level} ${cls.n}`))),
      hero && para('bio', strong(`${hero.title}.`), ` ${hero.bio}`),
      box('doll', box('doll-col', eq('armor', '⛊', 'Armor')), doll, box('doll-col', eq('weapon', '⚔', 'Weapon'), eq('offhand', '⛉', 'Off-hand'))),
      box('xp-row', bar('bar xp', me.xp / me.level), note(`${me.xp} / ${me.level * 100} XP`)),
      box('sect',
        h4('Attributes ', me.pts && text('have', `(${me.pts} points to spend)`)),
        ...Object.entries(ATTRS).map(([k, a]) => box('attr-row', text('an', a.n), text('av', String(me.attrs[k])), me.pts && button('+', () => this.send({ type: 'allocate', attr: k })), note(a.d)))),
      box('sect stats',
        stat('Health', `${me.hp}/${me.maxHp}`), stat('Armor', String(armorOf(me))),
        stat('AP', '3 max, +3/turn'), stat('Speed', `${speedOf(me)} m/turn`),
        stat('Weapon', w.dmg.map((d) => Math.round(d * statMult(me, w.stat))).join('–'), ` ${w.type || 'physical'}`), stat('Crit', `${Math.round(critChance(me) * 100)}%`),
        stat('Item throw', `${throwRange(me)} m · ${throwAp(me)} AP`), stat('Object throw', `${objectThrowRange(me)} m · ${objectThrowAp(me)} AP`), stat('Object reach', `${objectReach(me)} m`)),
      box('sect',
        h4('Skills'),
        ...me.skills.map((sk) => { const s = SKILLS[sk.id]; return skill(skillArt(sk.id), s.n, `${s.ap} AP · cd ${s.cd}`, s.d); }),
        skill(null, 'Telekinesis', me.telekinesis ? 'learned · passive' : 'passive · 1 point', 'Move and throw objects within 4 m.',
          !me.telekinesis && ' ', !me.telekinesis && button('Learn', () => this.send({ type: 'learnTelekinesis' }), { id: 'learn-telekinesis', disabled: !me.pts })),
        me.passive === 'quick_toss' && skill(skillArt('quick_toss'), 'Quick Toss', 'passive', 'Throwing items costs only 1 AP.')));
  }

  // ================================================================ container & shop
  renderContainer(body) {
    const c = this.S.entities[this.container];
    if (!c) return;
    this.panels.container.heading.setText(c.kind === 'enemy' ? `${c.name} (remains)` : objName(c));
    const items = c.items || [];
    if (!items.length) { body.clear().add(para('subtle', 'Empty.')); return; }
    body.clear().add(
      ...items.map((s, i) => listRow(itemTip(s), createItemIcon(s.id), text('nm', `${itemName(s)}${many(s)}`), button('Take', () => this.send({ type: 'take', from: c.id, idx: i })))),
      box('row end', button('Take all', () => this.send({ type: 'take', from: c.id, all: true }), { id: 'take-all', classes: 'big' })));
  }
  renderShop(body) {
    const me = this.me();
    const gold = countItem(me, 'gold');
    const heading = createView(ELEMENT.MINOR_HEADING, { text: 'Sell', style: { margin: '10px 0 4px' } });
    const buys = SHOP.map(([id, price]) => {
      const q = id === 'arrows' ? 10 : 1;
      return listRow(itemTip({ id, q }), createItemIcon(id), text('nm', `${q > 1 ? q + '× ' : ''}${ITEMS[id].n}`), text('gold', `${price * q}g`),
        button('Buy', () => this.send({ type: 'buy', npc: this.shop, id, q }), { disabled: gold < price * q }));
    });
    const sells = me.inv.flatMap((s, i) => (s.id === 'gold' ? [] : [listRow('', createItemIcon(s.id), text('nm', `${itemName(s)}${many(s)}`), text('gold', `${sellPrice(s.id)}g`),
      button('Sell', () => this.send({ type: 'sell', npc: this.shop, ref: i })))]));
    body.clear().add(
      para('subtle', '"Flasks, fuses and fixings. Mind the oil." — Gold: ', createView(ELEMENT.STRONG, { classes: 'gold', text: `¤ ${gold}` })),
      ...buys, heading, ...(sells.length ? sells : [para('subtle', 'Nothing to sell.')]));
  }

  // ================================================================ net
  renderNet(body) {
    const n = this.v.net || {};
    const players = Object.values(this.S.entities).filter((e) => e.kind === 'player');
    const session = this.v.session;
    const copy = (value, done) => copyText(value).then(() => this.toast(done, 'info'));
    const parts = [];
    if (this.v.solo) {
      parts.push(para('', 'This is a ', strong('solo campaign'), ': nobody else can join it. It is saved in this browser (every minute, and with the button below).'));
    } else if (this.v.isHost) {
      parts.push(para('', 'You are the ', strong('host'), '. The world runs in this browser tab — keep it open. Progress is saved here only.'));
      const code = createView(ELEMENT.STRONG, { classes: 'gold', text: n.code, style: { fontSize: '20px', letterSpacing: '3px', userSelect: 'text' } });
      parts.push(para('', 'Room code: ', code, ' ',
        button('Copy code', () => copy(n.code, 'Copied!'), { id: 'copy-code' }), ' ',
        button('Copy invite link', () => { const at = new URL(pageAddress()); copy(`${at.origin}${at.pathname}#join=${n.code}`, 'Invite link copied!'); }, { id: 'copy-link' }), br(),
        text('subtle', 'Friends press “Join a friend’s campaign” and enter it, at any time. Players who drop out get their own character back.')));
      if (n.online === false) parts.push(para('need', 'No internet connection to the game service: friends can only join from this browser for now.'));
    } else parts.push(para('', 'Connected to the host.'));
    if (!this.v.solo) {
      const ctl = session ? session.controllers() : {};
      const guests = session ? [...session.guests.values()].filter((g) => g.inGame) : [];
      parts.push(createView(ELEMENT.MINOR_HEADING, { text: `Party (${Object.keys(this.S.players).length}/${this.S.maxPlayers || 4} online)` }), ...players.map((p) => {
        const pid = ctl[p.id];
        const right = [p.online ? text('have', p.id === this.v.myEid ? 'you' : 'online') : text('subtle', 'offline')];
        if (session) {
          if (pid && pid !== 'host') right.push(' ', button('Kick', () => { if (ask('Remove this player from the game?')) session.kick(pid); }, { title: 'Remove this player from the game' }));
          if (!p.online) {
            const who = [['', 'Give to…'], ['host', 'me (host)'], ...guests.map((g) => [g.pid, `the player of ${this.S.entities[g.eid]?.name ?? '?'}`])];
            const give = createView(ELEMENT.SELECT, { options: who, title: 'Who plays this character' });
            give.listen(EVENT.CHANGE, () => {
              if (!give.value) return;
              const r = session.assign(give.value, p.id);
              if (r.error) this.toast(r.error);
              this.renderPanel('net');
            });
            right.push(' ', give);
          }
        }
        return box('list-row', createView(ELEMENT.TEXT, { classes: 'ic', text: CLASSES[p.cls].glyph, style: { color: p.color } }),
          text('nm', p.name, ' ', text('subtle', `Lv ${p.level} ${CLASSES[p.cls].n}`)), ...right);
      }));
      if (session) parts.push(para('subtle', 'Returning players are recognised by their browser and get their own character back. "Give to…" moves a player onto an offline character; next session they keep it.'));
    }
    const save = () => this.toast(this.v.save() ? 'Campaign saved.' : 'Saving is unavailable in this browser (storage blocked).', 'info');
    parts.push(box('row end', this.v.isHost && button('Save campaign', save, { id: 'save-btn' }), button('Leave', () => { if (ask('Leave the game?')) reload(); }, { id: 'leave-btn' })));
    body.clear().add(...parts);
  }
}
