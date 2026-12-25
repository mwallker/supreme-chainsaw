import { mountEffects } from '../render/vfx/settings.js';
// In-game UI: HUD, panels, input, targeting, context menus. Works identically for host and clients
// through the `view` object: { state, map, index, myEid, isHost, send(action), net }.
import { ITEMS, COAT, itemName, SHOP, sellPrice, RARITY, rarityOf, itemKind } from '../data/items.js';
import { OBJECTS, objName } from '../data/objects.js';
import { ENEMIES } from '../data/enemies.js';
import { CLASSES, ATTRS } from '../data/classes.js';
import { HEROES } from '../data/heroes.js';
import { TILES } from '../data/tiles.js';
import { RECIPES } from '../data/recipes.js';
import { STATUS, surfaceAt, surfaceName } from '../sim/rules.js';
import { reachOf, qualName, qualMult } from '../data/liquids.js';
import { SKILLS, skillError, skillRange } from '../sim/skills.js';
import { weaponOf, speedOf, armorOf, throwRange, throwAp, objectReach, objectThrowRange, objectThrowAp, critChance, countItem, statMult } from '../sim/entities.js';
import { findPath, reachField, los, walkable, isCreature, footprint } from '../sim/map.js';
import { matchCombination, describeResult, recipeMissing, stackAt, toolName } from '../sim/crafting.js';
import { applyRulesFor, defaultOptions } from '../sim/interact.js';
import { isQuestAction, questJournal } from '../sim/quests.js';
import { isHead } from '../sim/stairs.js';
import { esc, dist, areaRadius } from '../util.js';
import { hx, hz, CELL, entPos, stepAway } from '../sim/hex.js';
import { previewElement, elementOf, elementOfThrow } from '../sim/preview.js';
import { hitChance, describeHit, lightAt, LIGHT_NAMES, LIGHT_ICONS, LIGHT_PENALTY } from '../sim/light.js';
import { skillIcon } from './skill-art.js';
import { itemIcon } from './item-art.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const GATHER_RULES = ['chop', 'mine', 'skin', 'fill', 'light', 'unlock', 'harvest'];
const HUD_ART = './img/ui/hud';
const TIP_DELAY = 2000; // ms the pointer must rest on something before its info tooltip appears
const HOTBAR_SLOTS = 15;
const CLASS_PORTRAITS = { sellsword: 'dwarf', ranger: 'elf', alchemist: 'mage', elementalist: 'mage' };
const DAMAGE_NAMES = {
  physical: 'Physical', poison: 'Poison', fire: 'Fire', frost: 'Frost',
  water: 'Water', air: 'Air', arcane: 'Arcane', necrotic: 'Necrotic',
  shock: 'Lightning', infernal: 'Infernal', holy: 'Holy',
};
const hpPercent = (e) => e.maxHp > 0 ? Math.max(0, Math.min(100, (100 * e.hp) / e.maxHp)) : 0;
const portraitFor = (e) => e.hero === 'garrick' ? 'knight' : CLASS_PORTRAITS[e.cls];
const PARTY_STATUS_ICONS = {
  wet: '≋', burning: '♨', chilled: '❄', frozen: '◇', shocked: 'ϟ',
  stunned: '✴', poisoned: '☠︎', oiled: '●', resolute: '✚', nightsight: '☾',
};

function partyStatusIcon(icon, color, label) {
  return `<span class="party-status-icon" role="img" aria-label="${esc(label)}" data-tip="${esc(esc(label))}" style="--status-color:${color}"><span aria-hidden="true">${icon}</span></span>`;
}

function skillTip({ name, icon, detail, ap, range, cooldown, cd, damageType, effectType }, actionType, availableAP = null) {
  const type = damageType ?? effectType;
  const typeLabel = type ? `${DAMAGE_NAMES[type] ?? type} ${damageType ? 'damage' : 'effect'}` : '';
  return `<div class="skill-tip${cd > 0 ? ' cooling' : ''}" data-action-type="${actionType}">
    <header class="skill-tip-header">
      <span class="skill-tip-icon">${skillIcon(icon)}</span>
      <h4>${esc(name)}</h4>
      <div class="skill-tip-divider">
        <span class="skill-tip-gems" role="img" aria-label="${ap} AP">${'<i></i>'.repeat(ap)}</span>
      </div>
    </header>
    <p>${esc(detail)}</p>
    <div class="skill-tip-details">
      ${typeLabel ? `<span class="skill-tip-type">${esc(typeLabel)}</span>` : ''}
      <span>${range ? `${range}-tile range` : 'Self'}</span>
      <span>${cooldown ? `${cooldown}-turn cooldown` : 'No cooldown'}</span>
    </div>
    ${cd > 0 ? `<p class="skill-tip-recovery">Ready in ${cd} ${cd === 1 ? 'turn' : 'turns'}</p>` : ''}
    ${availableAP != null && availableAP < ap ? `<p class="skill-tip-recovery">Not enough AP: ${availableAP} available, ${ap} required.</p>` : ''}
  </div>`;
}

export class UI {
  constructor(view, renderer) {
    this.v = view;
    this.r = renderer;
    this.panels = {};
    this.targeting = null;
    this.craftSlots = [null, null, null];
    this.picking = null;
    this.container = null;
    this.shop = null;
    this.sig = {};
    this.keys = new Set();
    this.touchMode = matchMedia('(pointer: coarse)').matches;
    document.body.classList.toggle('touch', this.touchMode);
    this.buildPanels();
    $('#endturn').onclick = () => this.send({ type: 'endTurn' });
    this.bindInput();
    this.bindTips();
  }
  get S() { return this.v.state; }
  me() { return this.S?.entities[this.v.myEid]; }
  inCombat() { const c = this.S.combat; return !!(c && c.order.includes(this.v.myEid)); }
  myTurn() { return this.S.combat?.active === this.v.myEid; }
  canAct() { return !this.inCombat() || this.myTurn(); }
  send(a) { this.v.send(a); }

  // ================================================================ feedback
  toast(text, cls = '') {
    const d = document.createElement('div');
    d.className = 'toast ' + cls;
    d.textContent = text;
    $('#toasts').appendChild(d);
    setTimeout(() => d.remove(), 3000);
    while ($('#toasts').children.length > 4) $('#toasts').firstChild.remove();
  }
  log(text, cls = '') {
    if (text.startsWith('✦ ')) this.toast(text.replace(/^✦ /, '✦ ').split(/[!.]/)[0] + '!', cls || 'info'); // reactions get named on screen too (G15)
    const l = $('#log');
    const d = document.createElement('div');
    d.className = cls;
    d.textContent = text;
    const atBottom = l.scrollTop + l.clientHeight >= l.scrollHeight - 30;
    l.appendChild(d);
    while (l.children.length > 250) l.firstChild.remove();
    if (atBottom) l.scrollTop = l.scrollHeight;
  }
  priv(msg) {
    if (typeof msg === 'string') return this.toast(msg);
    if (msg.open === 'container') { this.container = msg.id; this.show('container'); }
    else if (msg.open === 'shop') { this.shop = msg.id; if (!this.small()) this.show('inventory'); this.show('shop'); }
    else if (msg.open === 'craft') { if (!this.small()) this.show('inventory'); this.show('craft'); }
    this.update(true);
  }

  // ================================================================ panels
  /** dock: 'l' (left, to the right of the party portraits), 'r' (right edge) or 'c' (floating, centred).
   *  Panels share a dock slot: opening one closes the other panels docked on the same side, like the sheets in Divinity. */
  makePanel(id, title, dock, width, icon = '') {
    const p = document.createElement('div');
    p.className = `panel dock-${dock} hidden`;
    p.id = 'panel-' + id;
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
  buildPanels() {
    // left: the character-side sheets · right: the backpack · centre: everything else
    this.makePanel('inventory', 'Backpack', 'r', 512, '🎒');
    this.makePanel('craft', 'Crafting', 'l', 460, '⚒');
    this.makePanel('character', 'Character', 'l', 400);
    this.makePanel('journal', 'Quest Journal', 'l', 460, '📜');
    this.makePanel('effects', 'Visual effects', 'r', 310);
    mountEffects(this.panels.effects.body, this.r.effects);
    this.makePanel('help', 'How to play', 'c', 600);
    this.makePanel('net', 'Party & Connection', 'c', 380);
    this.makePanel('container', 'Container', 'l', 340);
    this.makePanel('shop', 'Merchant', 'l', 380);
    this.renderHelp();
    $$('#menubar button[data-panel]').forEach((b) => (b.onclick = () => this.toggle(b.dataset.panel)));
    $('#menubar [data-act=center]').onclick = () => { this.r.cam.ox = this.r.cam.oy = 0; };
    $('#menubar [data-act=log]').onclick = () => this.setLogOpen($('#logbox').classList.contains('hidden'));
    $('#menubar [data-act=light]').onclick = (ev) => { this.r.showLight = !this.r.showLight; ev.currentTarget.classList.toggle('on', this.r.showLight); this.toast(this.r.showLight ? 'Light map on: blue = dark, grey = dim.' : 'Light map off.', 'info'); };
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

  // ================================================================ update loop
  update(force) {
    const S = this.S, me = this.me();
    if (!S || !me) return;
    const players = Object.values(S.entities).filter((e) => e.kind === 'player');
    const partyPlayers = [me, ...players.filter((p) => p.id !== me.id).sort((a, b) => a.id.localeCompare(b.id))];
    const combat = S.combat;
    const pSig = JSON.stringify(partyPlayers.map((p) => [
      p.id, p.name, p.cls, p.hero, p.color, p.level, p.hp, p.maxHp, p.st, p.downed, p.online,
      combat?.active === p.id,
    ]));
    if (force || pSig !== this.sig.p) { this.sig.p = pSig; this.renderParty(partyPlayers); }
    const turnSig = JSON.stringify(combat ? [combat.round, combat.active, combat.order.map((id) => {
      const e = S.entities[id];
      return e ? [id, e.hp, e.maxHp, e.dead, e.downed, e.st, e.name] : null;
    })] : null);
    if (force || turnSig !== this.sig.turn) { this.sig.turn = turnSig; this.renderTurnbar(); }
    const mSig = JSON.stringify([me, S.recipes, combat?.active, this.inCombat()]);
    if (force || mSig !== this.sig.m) {
      this.sig.m = mSig;
      this.renderActions();
      for (const id of ['inventory', 'craft', 'character', 'shop']) if (this.isOpen(id)) this.renderPanel(id);
    }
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
    const nSig = JSON.stringify([S.players, S.time]);
    if (nSig !== this.sig.n) { this.sig.n = nSig; this.renderActions(); }
    // the party panel only when the party changes (not every clock tick: it has dropdowns)
    const ppSig = JSON.stringify([S.players, S.maxPlayers, players.map((p) => [p.id, p.name, p.level, p.online])]);
    if (ppSig !== this.sig.pp) { this.sig.pp = ppSig; if (this.isOpen('net')) this.renderPanel('net'); }
    this.pathCache = null;
  }

  renderParty(teammates) {
    const party = $('#party'), combat = this.S.combat;
    const cards = new Map([...party.children].map((card) => [card.dataset.eid, card]));
    const ids = new Set(teammates.map((p) => p.id));
    for (const [id, card] of cards) if (!ids.has(id)) card.remove();
    teammates.forEach((p, index) => {
      // Keep the focus button and the drop target in place during combat updates.
      const card = cards.get(p.id) || this.createPartyCard(p.id);
      if (party.children[index] !== card) party.insertBefore(card, party.children[index] ?? null);
      const active = combat?.active === p.id;
      const portrait = portraitFor(p);
      const health = hpPercent(p);
      card.style.setProperty('--portrait-color', p.color);
      card.classList.toggle('current', active);
      card.classList.toggle('unavailable', p.downed || (p.id !== this.v.myEid && !p.online));
      card.dataset.tip = this.creatureTip(p);
      const button = $('button', card);
      button.setAttribute('aria-label', `Center camera on ${p.name}`);
      if (active) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
      $('.party-content', card).innerHTML = `
        <div class="party-name"><span>${esc(p.name)}</span></div>
        <div class="party-portrait" aria-hidden="true">
          ${portrait ? `<img src="${HUD_ART}/hero/${portrait}.png" alt="">` : CLASSES[p.cls].glyph}
        </div>
        <div class="party-health${health <= 25 ? ' low' : ''}" role="meter" aria-label="${esc(p.name)} HP" aria-valuemin="0" aria-valuemax="${p.maxHp}" aria-valuenow="${p.hp}">
          <span aria-hidden="true">${p.hp}/${p.maxHp}</span>
        </div>`;
      $('.party-statuses', card).innerHTML =
        (p.downed ? partyStatusIcon('▼', '#ff928c', 'Down') : '') +
        (p.online || p.id === this.v.myEid ? '' : partyStatusIcon('⊘', '#c4b8af', 'Offline')) +
        Object.entries(p.st || {}).map(([id, turns]) => {
          const status = STATUS[id];
          return partyStatusIcon(PARTY_STATUS_ICONS[id], status.c, `${status.n} · ${turns} ${turns === 1 ? 'turn' : 'turns'}`);
        }).join('');
    });
  }
  createPartyCard(id) {
    const card = document.createElement('article');
    card.className = 'party-card';
    card.dataset.eid = id;
    card.innerHTML = `<div class="party-face">
      <div class="party-content"></div><button class="party-center" type="button"></button>
    </div><div class="party-statuses"></div>`;
    const face = $('.party-face', card);
    face.ondragover = (ev) => { ev.preventDefault(); card.classList.add('drop'); };
    face.ondragleave = (ev) => { if (!face.contains(ev.relatedTarget)) card.classList.remove('drop'); };
    face.ondrop = (ev) => {
      ev.preventDefault();
      card.classList.remove('drop');
      const ref = ev.dataTransfer.getData('text/plain');
      if (/^\d+$/.test(ref)) this.send({ type: 'give', ref: +ref, to: id });
    };
    $('button', card).onclick = () => {
      const p = this.S.entities[id], me = this.me();
      if (!p || !me) return;
      this.r.cam.ox = hx(p.x, p.y) - hx(me.x, me.y);
      this.r.cam.oy = hz(p.x, p.y) - hz(me.x, me.y);
    };
    return card;
  }
  renderTurnbar() {
    const c = this.S.combat, tb = $('#turnbar');
    if (!c) { tb.classList.add('hidden'); return; }
    tb.classList.remove('hidden');
    tb.innerHTML = `<span class="rnd">Round ${c.round}</span>` + c.order.map((id) => {
      const e = this.S.entities[id];
      if (!e || e.dead) return '';
      const isP = e.kind === 'player';
      const portrait = isP ? portraitFor(e) : null;
      const glyph = isP ? CLASSES[e.cls].glyph : ENEMIES[e.type].glyph;
      const color = isP ? e.color : ENEMIES[e.type].color;
      const active = c.active === id;
      return `<div class="turn-token ${active ? 'current' : ''} ${e.downed ? 'down' : ''}" data-eid="${esc(id)}" data-tip="${esc(this.creatureTip(e))}" ${active ? 'aria-current="step"' : ''}>
        <div class="turn-portrait" style="--portrait-color:${esc(color)}">
          ${portrait ? `<img src="${HUD_ART}/hero/${portrait}.png" alt="${esc(e.name)}">` : `<span role="img" aria-label="${esc(e.name)}">${glyph}</span>`}
        </div>
        <div class="turn-health ${isP ? 'ally' : ''}" role="meter" aria-label="HP" aria-valuemin="0" aria-valuemax="${e.maxHp}" aria-valuenow="${e.hp}" style="--hp:${hpPercent(e)}%"></div>
      </div>`;
    }).join('');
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
  renderActions() {
    const me = this.me();
    const inC = this.inCombat(), mine = this.myTurn();
    const w = weaponOf(me);
    const weaponType = w.type || 'physical';
    const end = $('#endturn');
    const endControl = $('#end-turn-control');
    const move = me.mp; // movement left this turn (walking costs no AP)
    endControl.classList.toggle('hidden', !inC);
    end.disabled = !mine || me.downed;
    const attackIcon = w.ammo ? 'bow' : w.ranged ? 'staff' : me.eq.weapon ? 'axe' : 'fists';
    const items = [{
      key: '1', name: 'Attack', icon: attackIcon, damageType: weaponType, ap: w.ap, range: w.range,
      detail: `${w.n || 'Fists'} deals ${w.dmg[0]}–${w.dmg[1]} damage. Left-clicking an enemy also attacks.`,
      act: () => this.startTargeting({ kind: 'attack' }), id: 'attack',
    }];
    me.skills.forEach((sk, i) => {
      const s = SKILLS[sk.id];
      items.push({
        key: i < 8 ? String(i + 2) : '', name: s.n, icon: sk.id,
        damageType: s.damageType === 'weapon' ? weaponType : s.damageType, effectType: s.effectType,
        ap: s.ap, range: skillRange(me, sk.id), cooldown: s.cd, cd: sk.cd, detail: s.d,
        act: () => this.useSkill(sk.id), id: 'skill:' + sk.id,
      });
    });
    const readyToEnd = inC && !end.disabled && (me.st.frozen || me.st.stunned || (move <= 0 && !items.some((it) => !it.cd && it.ap <= me.ap)));
    endControl.classList.toggle('ready', Boolean(readyToEnd));
    end.dataset.tip = (readyToEnd ? 'No combat actions left. ' : '') + 'End your turn (Space). Unused AP carries over (max 3).';
    const t = this.targeting;
    const selected = t?.kind === 'skill' ? 'skill:' + t.id : t?.kind === 'attack' ? 'attack' : null;
    const actionSig = JSON.stringify([inC, mine, me.ap, selected, items.map(({ act, ...item }) => item)]);
    if (actionSig !== this.sig.hotbar) {
      this.sig.hotbar = actionSig;
      const actions = $('#actions');
      const scrollLeft = actions.scrollLeft;
      const focused = actions.contains(document.activeElement) ? document.activeElement.dataset.i : undefined;
      actions.innerHTML = items.map((it, i) => {
        const cooling = it.cd > 0;
        const insufficient = inC && mine && it.ap > me.ap;
        const actionType = esc(it.damageType ?? it.effectType ?? 'utility');
        const label = `${it.name}, ${it.ap} AP${cooling ? `, cooldown ${it.cd}` : ''}${insufficient ? `, not enough AP (${me.ap} available)` : ''}`;
        return `<button class="skill-slot ${selected === it.id ? 'selected' : ''} ${cooling ? 'cooling' : ''} ${insufficient ? 'insufficient-ap' : ''}" data-action-type="${actionType}" data-i="${i}" aria-label="${esc(label)}" aria-pressed="${selected === it.id}" data-tip="${esc(skillTip(it, actionType, inC && mine ? me.ap : null))}" ${inC && !mine ? 'disabled' : cooling || insufficient ? 'aria-disabled="true"' : ''}>
          <span class="skill-face" aria-hidden="true">
            ${it.key ? `<span class="key">${it.key}</span>` : ''}
            ${skillIcon(it.icon)}
            ${cooling ? `<span class="cd">${it.cd}</span>` : ''}
          </span>
          <span class="skill-cost" aria-hidden="true">${'<i></i>'.repeat(it.ap)}</span>
        </button>`;
      }).join('') + '<span class="skill-slot empty" aria-hidden="true"><span class="skill-face"></span></span>'.repeat(Math.max(0, HOTBAR_SLOTS - items.length));
      $$('button[data-i]', actions).forEach((b) => (b.onclick = () => this.activateAction(+b.dataset.i)));
      actions.scrollLeft = scrollLeft;
      if (focused !== undefined) $(`button[data-i="${focused}"]`, actions)?.focus({ preventScroll: true });
    }
    this.actionItems = items;
    // AP bar
    const ap = $('#apbar');
    if (inC) {
      const act = this.S.entities[this.S.combat.active];
      ap.innerHTML = `<span class="turn">${mine ? 'Your turn' : esc(act?.name || '…') + "'s turn"}</span><span class="ap-gems" role="img" aria-label="${me.ap} of 3 action points" data-tip="${me.ap}/3 AP">${Array.from({length: 3}, (_, i) => `<i class="${i < me.ap ? 'filled' : ''}"></i>`).join('')}</span><span>Move ${(move * CELL).toFixed(1).replace(/\.0$/, '')} m</span>${this.myLightHtml(me)}`;
    } else ap.innerHTML = `<span class="subtle">Exploring — real time. Right-click anything for options.</span>${this.myLightHtml(me)}`;
  }

  activateAction(index) {
    const it = this.actionItems?.[index];
    if (!it) return;
    if (this.inCombat() && !this.myTurn()) return this.toast("It's not your turn.");
    if (this.inCombat() && this.myTurn() && this.me().ap < it.ap) return this.toast(`Not enough AP for ${it.name}: ${this.me().ap} available, ${it.ap} required.`);
    it.act();
  }

  myLightHtml(me) {
    const lv = lightAt(this.S, this.v.map, me.x, me.y);
    const tip = ['You stand in darkness: enemies without darkvision have −35% to hit you, and you get +10% against lit targets.', 'You stand in dim light: enemies have −15% to hit you.', 'You stand in full light: easy to see, easy to hit.'][lv];
    return `<span data-tip="${esc(tip + ' Press L to show the light map.')}" style="color:${['#4a55b8', '#8a6d2a', '#b0700a'][lv]}">${LIGHT_ICONS[lv]} ${LIGHT_NAMES[lv]}</span>`;
  }

  // ================================================================ inventory
  slotHtml(s, ref, extra = '', ph = '') {
    if (!s) return `<div class="slot empty" data-ref="${ref}" ${extra}>${ph ? `<span class="ph">${ph}</span>` : ''}</div>`;
    const d = ITEMS[s.id];
    const coat = s.d?.coat ? `coat" style="--coat:${COAT[s.d.coat].c}` : '';
    const pick = this.picking === String(ref) ? 'picking' : '';
    return `<div class="slot r-${rarityOf(s)} ${coat} ${pick}" draggable="true" data-ref="${ref}" data-tip="${esc(this.itemTip(s))}" ${extra}>${itemIcon(s.id) || `<span class="g" style="color:${d.c}">${d.i}</span>`}${s.q > 1 ? `<span class="q">${s.q}</span>` : ''}</div>`;
  }
  // small item icon on a slot sprite, for list rows (shop, loot, recipes)
  iconHtml(id, cls = 'ic') {
    const d = ITEMS[id];
    return `<span class="${cls} mini r-${rarityOf({ id })}" style="color:${d.c}">${itemIcon(id) || d.i}</span>`;
  }
  renderInventory(body) {
    const me = this.me();
    const gold = countItem(me, 'gold');
    const slots = [];
    for (let i = 0; i < 32; i++) slots.push(this.slotHtml(me.inv[i], me.inv[i] ? i : '', ''));
    const used = me.inv.filter(Boolean).length;
    body.innerHTML = `
      <div class="grid">${slots.join('')}</div>
      <div class="inv-foot"><span class="subtle">${used} / 32 slots</span><span class="gold">¤ ${gold}</span></div>
      <p class="subtle">${this.touchMode ? 'Tap an item for everything you can do with it: use, equip, throw, <b>combine with another item</b>, use it on something in the world, give it to a friend.' : 'Click an item for actions. <b>Drag an item onto another to combine them</b> — onto the world to use it there, onto a party member to hand it over, onto the character sheet (P) to equip it.'}</p>`;
    this.wireSlots(body);
  }
  wireSlots(root) {
    $$('.slot', root).forEach((el) => {
      const ref = el.dataset.ref;
      el.onclick = (ev) => {
        if (el.dataset.craft != null) { this.craftSlots[+el.dataset.craft] = null; this.renderPanel('craft'); return; }
        if (ref === '') return;
        if (this.picking != null) {
          const first = this.picking;
          this.picking = null;
          if (first !== ref) this.send({ type: 'combine', refs: [first, ref] });
          this.renderPanel('inventory');
          return;
        }
        this.itemMenu(ref, ev.clientX, ev.clientY);
      };
      el.oncontextmenu = (ev) => { ev.preventDefault(); if (ref !== '') this.itemMenu(ref, ev.clientX, ev.clientY); };
      el.ondragstart = (ev) => { ev.dataTransfer.setData('text/plain', ref); this.dragRef = ref; };
      el.ondragend = () => { this.dragRef = null; $$('.slot').forEach((s) => s.classList.remove('combo-ok', 'combo-no')); };
      el.ondragover = (ev) => {
        ev.preventDefault();
        if (this.dragRef == null || this.dragRef === ref) return;
        if (el.dataset.craft != null) { el.classList.add('combo-ok'); return; }
        if (ref === '') return;
        const me = this.me();
        const a = stackAt(me, this.dragRef), b = stackAt(me, ref);
        if (!a || !b) { if (el.dataset.eslot) el.classList.add('combo-ok'); return; }
        const m = matchCombination([a, b]);
        el.classList.toggle('combo-ok', !!m);
        el.classList.toggle('combo-no', !m);
        if (m) this.showTip(`<h4>Combine → ${esc(describeResult(m))}</h4>`, ev.clientX, ev.clientY);
      };
      el.ondragleave = () => el.classList.remove('combo-ok', 'combo-no');
      el.ondrop = (ev) => {
        ev.preventDefault();
        el.classList.remove('combo-ok', 'combo-no');
        const src = ev.dataTransfer.getData('text/plain');
        if (src === '' || src === ref) return;
        if (el.dataset.craft != null) { this.setCraftSlot(+el.dataset.craft, src); return; }
        if (el.dataset.eslot) {
          const me = this.me();
          const tgt = stackAt(me, ref), from = stackAt(me, src);
          if (tgt && from && matchCombination([from, tgt])) this.send({ type: 'combine', refs: [src, ref] });
          else if (!src.startsWith('eq:')) this.send({ type: 'equip', ref: +src });
          return;
        }
        if (ref === '') return;
        const me = this.me();
        const a = stackAt(me, src), b = stackAt(me, ref);
        const m = a && b && matchCombination([a, b]);
        if (m) this.send({ type: 'combine', refs: [src, ref] });
        else if (!src.startsWith('eq:') && !ref.startsWith('eq:')) this.send({ type: 'swap', from: +src, to: +ref });
        else this.toast("Those don't combine.");
      };
    });
  }
  itemMenu(ref, x, y) {
    const me = this.me();
    const s = stackAt(me, ref);
    if (!s) return;
    const d = ITEMS[s.id];
    const isEq = String(ref).startsWith('eq:');
    const o = [];
    if (d.use && !isEq) o.push({ ic: '✚', label: d.use.drink || /Potion|Antidote/.test(d.n) ? 'Drink' : 'Use', fn: () => this.send({ type: 'use', ref: +ref }) });
    if (d.slot && !isEq) o.push({ ic: '⛨', label: 'Equip', fn: () => this.send({ type: 'equip', ref: +ref }) });
    if (isEq) o.push({ ic: '⛨', label: 'Unequip', fn: () => this.send({ type: 'unequip', slot: ref.slice(3) }) });
    o.push({ ic: '☛', label: 'Use on… (pick a target)', fn: () => this.startTargeting({ kind: 'apply', ref: String(ref) }) });
    if (!isEq && s.id !== 'gold') o.push({ ic: '➚', label: `Throw… (${throwAp(me)} AP)`, fn: () => this.startTargeting({ kind: 'throw', ref: String(ref) }) });
    o.push({ ic: '⚗', label: 'Combine with… (pick an item)', fn: () => { this.picking = String(ref); this.show('inventory'); this.toast('Now click the item to combine with.', 'info'); } });
    o.push({ ic: '⚒', label: 'Put in crafting grid', fn: () => { this.show('craft'); const i = this.craftSlots.findIndex((c) => !c); this.setCraftSlot(i < 0 ? 2 : i, String(ref)); } });
    if (!isEq) {
      for (const p of Object.values(this.S.entities)) if (p.kind === 'player' && p.id !== me.id && p.online) o.push({ ic: '🤝', label: `Give to ${esc(p.name)}`, fn: () => this.send({ type: 'give', ref: +ref, to: p.id }) });
      if (this.shop && s.id !== 'gold') o.push({ ic: '¤', label: `Sell for ${sellPrice(s.id)}g${s.q > 1 ? ' (shift: all)' : ''}`, fn: (ev) => this.send({ type: 'sell', npc: this.shop, ref: +ref, all: ev?.shiftKey }) });
      o.push({ ic: '⤓', label: 'Drop', fn: () => this.send({ type: 'drop', ref: +ref }) });
      if (s.q > 1) o.push({ ic: '⤓', label: 'Drop all', fn: () => this.send({ type: 'drop', ref: +ref, all: true }) });
    }
    this.showCtx(x, y, itemName(s), o, this.touchMode ? this.itemTip(s) : null);
  }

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
      return `<div class="recipe" data-tip="${esc(this.itemTip({ id: oid, q: oq }))}">${this.iconHtml(oid, 'ri')}<span class="rt"><b>${oq > 1 ? oq + '× ' : ''}${od.n}</b><br>${ing}${req ? ` <span class="subtle">(${req})</span>` : ''}</span><button data-r="${r.id}" ${miss.length ? 'disabled' : ''}>Craft</button></div>`;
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
        if (opts.length) this.showCtx(ev.clientX, ev.clientY, 'Put in slot', opts);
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
      ? items.map((s, i) => `<div class="list-row" data-tip="${esc(this.itemTip(s))}">${this.iconHtml(s.id)}<span class="nm">${esc(itemName(s))}${s.q > 1 ? ' ×' + s.q : ''}</span><button data-i="${i}">Take</button></div>`).join('') + `<div class="row end"><button id="take-all" class="big">Take all</button></div>`
      : '<p class="subtle">Empty.</p>';
    $$('button[data-i]', body).forEach((b) => (b.onclick = () => this.send({ type: 'take', from: c.id, idx: +b.dataset.i })));
    if ($('#take-all', body)) $('#take-all', body).onclick = () => this.send({ type: 'take', from: c.id, all: true });
  }
  renderShop(body) {
    const me = this.me();
    const gold = countItem(me, 'gold');
    body.innerHTML = `<p class="subtle">"Flasks, fuses and fixings. Mind the oil." — Gold: <b class="gold">¤ ${gold}</b></p>` +
      SHOP.map(([id, price]) => { const q = id === 'arrows' ? 10 : 1; return `<div class="list-row" data-tip="${esc(this.itemTip({ id, q }))}">${this.iconHtml(id)}<span class="nm">${q > 1 ? q + '× ' : ''}${ITEMS[id].n}</span><span class="gold">${price * q}g</span><button data-b="${id}" data-q="${q}" ${gold >= price * q ? '' : 'disabled'}>Buy</button></div>`; }).join('') +
      `<h4 style="margin:10px 0 4px">Sell</h4>` + (me.inv.map((s, i) => (s.id === 'gold' ? '' : `<div class="list-row">${this.iconHtml(s.id)}<span class="nm">${esc(itemName(s))}${s.q > 1 ? ' ×' + s.q : ''}</span><span class="gold">${sellPrice(s.id)}g</span><button data-s="${i}">Sell</button></div>`)).join('') || '<p class="subtle">Nothing to sell.</p>');
    $$('button[data-b]', body).forEach((b) => (b.onclick = () => this.send({ type: 'buy', npc: this.shop, id: b.dataset.b, q: +b.dataset.q })));
    $$('button[data-s]', body).forEach((b) => (b.onclick = () => this.send({ type: 'sell', npc: this.shop, ref: +b.dataset.s })));
  }

  // ================================================================ net & help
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
  renderHelp() {
    this.panels.help.body.innerHTML = `<div class="help">
      <h3>Basics</h3>
      <ul><li><b>Left-click</b> ground to walk; enemies to attack; chests, bushes, the merchant etc. to interact. With an axe/pickaxe in your bags, clicking a tree/rock chops/mines it.</li>
      <li>The village hall stairs are walkable: click a step to climb or descend. The camera reveals the floor you are standing on once you cross onto it.</li>
      <li>Right-click a clear landing to <b>jump</b> up to 2 m using your movement. Hold and drag a crate or barrel within reach (1 AP); right-click it to push or throw. Might increases object throw range and reduces its AP cost. Learn Telekinesis in your character sheet for 1 level-up point to increase object reach to 4 m.</li>
      <li><b>Right-click anything</b> for every option — including <b>using any of your items on it</b>.</li>
      <li><kbd>I</kbd> inventory · <kbd>C</kbd> crafting · <kbd>P</kbd> character · <kbd>J</kbd> quest journal · <kbd>N</kbd> party · <kbd>H</kbd> help · <kbd>Enter</kbd> chat · <kbd>WASD</kbd> pan · <kbd>Q</kbd>/<kbd>E</kbd> or middle-drag to rotate the camera · <kbd>F</kbd> recenter · wheel to zoom</li></ul>
      <h3>Touch controls</h3>
      <ul><li><b>Tap</b> to walk, attack or interact. In combat (and when aiming a skill) the first tap shows the path, AP cost and hit chance — <b>tap the same spot again</b> to confirm.</li>
      <li><b>Long-press</b> anything for every option, including using your items on it (the touch version of right-click).</li>
      <li><b>One finger</b> drags the camera, <b>two fingers</b> pinch to zoom and twist to rotate. ◎ recentres, ☀ shows the light map. Tap an item for its actions; tap an empty crafting slot to add an ingredient.</li></ul>
      <h3>Turn-based combat</h3>
      <ul><li>Combat starts when enemies spot you (or you attack). Every action costs <b>AP</b>: you get 3 per turn (an attack is 2).</li>
      <li>Moving is free: each turn you can walk your Speed (6 m + 1 m per Finesse; halved while Oiled) without spending AP. Cliffs need a scaffold or rock ledges to climb, and climbing takes extra movement. Attacks 2 AP, throws 2 AP, items 1 AP. <kbd>1</kbd>–<kbd>5</kbd> pick attack/skills, <kbd>Space</kbd> ends your turn.</li>
      <li>Downed allies can be revived with a healing potion (use it on them) or Mend. Rest at a lit campfire to recover.</li></ul>
      <h3>Elements &amp; surfaces</h3>
      <ul><li><b>Oil + fire</b> → the whole slick ignites. <b>Poison + fire</b> → explosion.</li>
      <li><b>Water + lightning</b> → electrified pool: everyone in it is shocked. Wet + shocked = <b>stunned</b>.</li>
      <li><b>Water + frost</b> → ice; anyone standing in the water is <b>frozen</b>. Physical hits shatter frozen targets.</li>
      <li><b>Fire + water</b> → steam (makes everyone wet). Blood from wounds conducts and freezes too.</li>
      <li><b>Spills spread.</b> Poison or oil poured into water creeps outwards: a flask a couple of cells, a broken barrel ten times as far and faster. Stronger (higher-quality) poison spreads faster, hits harder and lasts longer, and thins out the further it travels. Poisoned water still conducts, freezes and boils.</li>
      <li><b>Lightning + oil / poison / powder</b> → it ignites or detonates. <b>Frost + oil</b> → congealed: it will not burn until it thaws. Steam scalds.</li>
      <li><b>Grass and forest floor burn</b> and leave scorched ground; mud and the village stop it. Burning enemies run for water and spread the fire. Ice is slippery; thin ice over shallows cracks under heavy creatures.</li>
      <li><b>Wind</b> (Gust, Whirlwind) shoves creatures and drifts smoke and steam, fans fires and blows out torches. <b>Earth</b> (Stone Wall, Rockfall, Tremor) smothers fire, buries oil and poison and turns puddles into mud. <b>Nature</b> (Thornvine, Cleansing Rain, Regrow) roots foes in vines that burn like tinder, washes away poison, and regrows burnt ground. The Elementalist learns them as it levels.</li>
      <li>Metal armour conducts lightning and heat; leather and wood insulate. Acid corrodes armour until you repair it at a lit forge. Salt melts ice and withers vines; tap trees with a knife for resin.</li>
      <li><b>Set pieces:</b> powder blasts fell trees, shatter boulders and burst locked chests. Frost on deep water makes a short-lived <b>ice bridge</b> (fire or a blast drops you in). Oil seeps never run dry; steam vents rumble before they erupt; hanging lanterns spill fire when broken. Forge a <b>lightning rod</b> and plant it to draw storm bolts, or a <b>lens</b> to light grass in strong sun. <b>Swamp gas</b> in the bogs is invisible and explodes when lit (keep fire and sparks away, or use it). Set <b>traps</b> before a fight, break hives from a smoky distance for honey, open <b>sluice gates</b> to flood the low ground, and <b>quench</b> new forged gear in water (+1) or oil (+2, but it may crack) beside a lit forge.</li>
      <li><b>Weather</b> (chip under the minimap): <b>rain</b> douses fire, soaks everyone and fills hollows with puddles; <b>snow</b> freezes puddles and smothers flames; <b>fog</b> and <b>storm clouds</b> dim the day; <b>heat</b> makes grass fire race. In a <b>thunderstorm</b> the sky flickers a round before a bolt falls on the metal-clad, the wet or the tall. <b>Wind</b> carries smoke, steam and flames downwind (and slows them upwind); a gale snuffs torches and spoils ranged shots. Frost lingers at night, fire spreads faster by day, and dawn dew damps the grass.</li>
      <li>Barrels: oil barrels explode in fire, powder kegs explode violently. Trees burn (and charred trees give charcoal).</li></ul>
      <h3>Crafting &amp; interactions</h3>
      <ul><li>Drag one item onto another to combine. Unknown combos are discovered by experimenting — the recipe book shows hints.</li>
      <li>Weapons and arrows can be <b>coated</b>: drag a paste (ember, frost, storm, venom) or a flask of oil/poison onto them.</li>
      <li>Herbs + mortar → pastes. Flask + water → fill at wells, lakes or water barrels. Oil from oil barrels.</li>
      <li>Light the forge (tinderbox / torch), smelt iron ore, forge gear with a hammer. Burn logs on a campfire for charcoal; charcoal + sulfur → gunpowder.</li>
      <li>Anything can be thrown. Flasks shatter into surfaces; bombs combine liquids and elements.</li></ul>
      <h3>The campaign</h3>
      <ul><li>Five levels: <b>The Greenwood Road</b> (day), <b>Smugglers' Marsh</b> (dusk into night, everything wet), <b>The Frozen Barrow</b> (night, the dead see in the dark), <b>The Ashlands</b> (ash blinds, fissures spit fire, lava crusts over with frost or water) and <b>The Dune Wastes</b> (sandstorms; lightning fuses sand into glass).</li>
      <li>Follow the road east. Each level has four fights (the last is a boss guarding the <b>Waygate</b>) and a campfire midway to rest at. The quest journal tracks them; red circles on the map mark fights still ahead.</li>
      <li>Fights scale with the number of players. When the boss falls, gather the whole party at the Waygate to travel on — characters keep their levels and gear.</li></ul>
      <h3>Light, darkness &amp; hitting</h3>
      <ul><li>Attacks and attack spells roll to hit. Base 90% melee / 85% ranged &amp; spells, ±2% per Finesse point of attacker and target.</li>
      <li>Every tile is <b>☀ Lit</b>, <b>◐ Dim</b> (−15% to hit anyone there) or <b>● Dark</b> (−35%). Attacking a lit target from darkness gives +10%.</li>
      <li>Light comes from the time of day (day → dusk → night), campfires, forges, burning ground, trees and creatures, glowing imps and wisps — and a <b>lit torch in your off-hand</b>. Forests and interiors are darker.</li>
      <li>Water puts out torches and fires. Steam clouds dim the light; <b>smoke bombs</b> make a pool of darkness. Wolves, skeletons, slimes and wisps see in the dark — so can you, with a <b>Nightsight Draught</b>.</li>
      <li>A missed spell still lands on its tile: a missed firebolt still ignites the oil. While aiming, the tile tip lists what a spell or throw will do to the ground. Elemental kills pay bonus XP. Press <kbd>L</kbd> for the light map; targeting colours your range by light.</li></ul>
      <h3>Terrain, height &amp; line of sight</h3>
      <ul><li>The ground rises and falls: hover a spot to see its height. Gentle slopes can be walked; a step of two or more levels is a <b>cliff</b>.</li>
      <li>Climb cliffs and rock outcrops at a <b>scaffold</b> or <b>rock ledges</b>; a climb costs an extra metre of movement. Scaffolds are wood: set one on fire and nobody climbs it again.</li>
      <li><b>High ground</b>: ranged attacks and spells get +6% per level you stand above the target (up to +18%), −6% per level below. Melee gets ±5%.</li>
      <li>Sight lines run over the terrain: hills and ridges block them, trees and walls always do, and from higher ground you can see — and shoot — over boulders.</li>
      <li>A Shield Bash that shoves someone off a ledge makes them fall: extra damage per level dropped.</li></ul>
      <h3>Multiplayer</h3>
      <ul><li>The host's browser simulates the world; up to 3 friends connect directly to it. Share the room code (Party panel, N); friends can join at any time.</li>
      <li>Combat pulls in the whole party. Use <kbd>Right-click → Ping</kbd> to mark a spot for friends.</li></ul>
    </div>`;
  }

  // ================================================================ tooltips
  itemTip(s) {
    const d = ITEMS[s.id];
    if (!d) return '';
    const r = rarityOf(s), R = RARITY[r];
    const row = (ic, k, v) => `<div class="tr"><span class="ti">${ic}</span><span class="tk">${k}</span><span class="tv">${v}</span></div>`;
    const L = [`<div class="it it-${r}"><h4 style="color:${R.c}">${esc(itemName(s))}${s.q > 1 ? ' <small>×' + s.q + '</small>' : ''}</h4>`,
      `<div class="rar" style="color:${R.c}">${r !== 'common' ? '<i class="star"></i>' : ''}${R.n}</div>`,
      `<div class="kind">${itemKind(d)}</div>`];
    const rows = [];
    if (d.weapon) {
      const w = d.weapon;
      rows.push(row('⚔', 'Damage', `${w.dmg[0]}–${w.dmg[1]} ${w.type}${w.el && w.el !== w.type ? ' +' + w.el : ''}`));
      rows.push(row('➹', 'Range', w.range), row('◆', 'Cost', `${w.ap} AP`), row('✦', 'Scales', w.stat));
      if (w.crit) rows.push(row('✶', 'Crit', `+${w.crit}%`));
    }
    if (d.armor) rows.push(row('⛨', 'Armor', `+${d.armor}`));
    if (d.use) {
      if (d.use.heal) rows.push(row('✚', 'Heals', `${d.use.heal[0]}–${d.use.heal[1]}`));
      if (d.use.cure) rows.push(row('❖', 'Cures', d.use.cure.join(', ')));
      if (d.use.status) rows.push(row('✧', 'Grants', `${STATUS[d.use.status[0]].n}, ${d.use.status[1]} rounds`));
    }
    if (d.throw) { const t = d.throw; rows.push(row('➚', 'Throw', `${[t.liquid && t.liquid + ' surface', t.el && t.el, t.dmg && `${t.dmg[0]}–${t.dmg[1]} ${t.type}`, t.heal && 'heals'].filter(Boolean).join(', ')}${t.r ? ` (r${t.r})` : ''}`)); }
    if (d.liquid && d.liquid !== 'water') {
      const ql = s.d?.ql;
      if (ql != null) rows.push(row('◈', 'Quality', `${qualName(ql)} (×${qualMult(ql)} strength — effects, speed and duration)`));
      rows.push(row('≈', 'Spreads', `~${Math.floor(reachOf(1, ql))} cells through water; a barrel ten times as far`));
    }
    if (d.light) rows.push(row('☀', 'Light', `bright ${d.light[0]}, dim ${d.light[1]}`));
    if (d.tools.length) rows.push(row('⚒', 'Tool', d.tools.map(toolName).join(', ')));
    if (rows.length) L.push(`<div class="rows">${rows.join('')}</div>`);
    if (s.d?.coat) {
      const c = COAT[s.d.coat];
      L.push(`<div class="sec">Coating</div><div class="ench"><span class="eg" style="color:${c.c}">◈</span><span style="color:${c.c}">${c.n}: ${s.d.coat} on hit${s.d.ch ? `<br><span class="d">${s.d.ch} hits left</span>` : ''}</span></div>`);
    }
    if (d.coat) L.push(`<div class="sec">Coating</div><div class="d">Combine with a weapon or arrows (${d.coat}).</div>`);
    if (d.d) L.push(`<div class="sec"></div><div class="d">${esc(d.d)}</div>`);
    return L.join('') + '</div>';
  }
  creatureTip(e) {
    const L = [`<h4>${esc(e.name)}</h4>`];
    if (e.kind === 'player') L.push(`Lv ${e.level} ${CLASSES[e.cls].n}`);
    if (e.maxHp != null) L.push(`HP ${e.hp}/${e.maxHp}${e.kind === 'enemy' && ENEMIES[e.type].armor ? ` · Armor ${ENEMIES[e.type].armor}` : ''}`);
    if (e.kind === 'npc' && e.vulnerable) L.push('<span class="d">Can be harmed by area attacks and hazards.</span>');
    if (e.kind === 'enemy') {
      const res = ENEMIES[e.type].res || {};
      const parts = Object.entries(res).map(([k, v]) => (v >= 100 ? `immune to ${k}` : v < 0 ? `weak to ${k}` : `resists ${k}`));
      if (parts.length) L.push(`<span class="d">${parts.join(', ')}</span>`);
    }
    for (const [s, n] of Object.entries(e.st || {})) L.push(`<span style="color:${STATUS[s].c}">${STATUS[s].n}${s === 'poisoned' && e.stp?.poisoned && e.stp.poisoned !== 1 ? ' ×' + e.stp.poisoned.toFixed(1) : ''} (${n})</span> <span class="d">${STATUS[s].d}</span>`);
    return L.join('<br>');
  }
  tileTip(x, y) {
    const v = this.v;
    if (!v.map.inb(x, y)) return '';
    const L = [];
    const at = v.index.at.get(v.map.idx(x, y)) || [];
    for (const e of at) {
      if (isCreature(e) && !e.dead) L.push(this.creatureTip(e));
      else if (e.kind === 'enemy' && e.dead) L.push(`<h4>${esc(e.name)} (dead)</h4>${e.items?.length ? 'Has loot.' : ''}`);
      else if (e.kind === 'npc' && e.vulnerable && e.dead) L.push(`<h4>${esc(e.name)} (dead)</h4>`);
      else if (e.kind === 'object') L.push(`<h4>${esc(objName(e))}</h4>${e.type === 'pile' ? e.items.map((s) => esc(itemName(s)) + (s.q > 1 ? ' ×' + s.q : '')).join(', ') : `<span class="d">${esc(OBJECTS[e.type].d || '')}</span>`}`);
    }
    const s = surfaceAt(v.state, v.map, v.map.idx(x, y));
    if (s && !(s.base && !s.e)) L.push(`<b>${surfaceName(s)}</b>${s.pw != null ? ` <span class="d">strength ${Math.round(s.pw * 100)}%</span>` : ''}${s.t > 0 ? ` <span class="d">(${Math.ceil(s.t)} rounds${['water', 'blood', 'oil', 'poison'].includes(s.type) && v.map.el(x, y) >= 4 ? ', drying fast up here' : ''})</span>` : ''}${s.s !== undefined ? ' <span class="d">· spreading</span>' : ''}`);
    const lv = lightAt(v.state, v.map, x, y);
    const me = this.me(), de = me ? v.map.el(x, y) - v.map.el(me.x, me.y) : 0;
    const elev = `height ${v.map.el(x, y)}${de ? ` (${de > 0 ? '+' : ''}${de})` : ''}`;
    L.push(`<span class="d">${TILES[v.map.tile(x, y)].n}${s?.base && !s.e ? ' (water)' : ''} · ${elev}</span> · <span style="color:${['#7f8cff', '#c9b98a', '#ffe08a'][lv]}">${LIGHT_ICONS[lv]} ${LIGHT_NAMES[lv]}${lv < 2 ? ` (${LIGHT_PENALTY[lv]}% to hit targets here)` : ''}</span>`);
    if (this.pathInfo) L.push(this.pathInfo);
    if (this.targetInfo) L.push(this.targetInfo.replace('Left-click: attack', this.touchMode ? 'Tap again: attack' : 'Left-click: attack'));
    if (this.touchMode && this.armed === `${x},${y}`) L.push(`<b style="color:#ffd86b">Tap again to ${this.targeting ? 'confirm' : 'do it'} · long-press for options</b>`);
    return L.join('<hr style="border:0;border-top:1px solid #5b4a36;margin:4px 0">');
  }
  bindTips() {
    const tip = $('#tip');
    const anchored = '.slot, .skill-slot, .party-card, .party-status-icon';
    let hoverEl = null, hoverHtml = null, hoverTimer = 0, shown = false;
    const hideHover = () => {
      clearTimeout(hoverTimer);
      hoverEl = hoverHtml = null;
      if (shown) tip.classList.add('hidden');
      shown = false;
    };
    this.hideHoverTip = hideHover;
    document.addEventListener('touchstart', (ev) => { hideHover(); if (ev.target !== this.r.cv) tip.classList.add('hidden'); }, { passive: true });
    $('#party').addEventListener('click', (ev) => {
      const icon = ev.target.closest('.party-status-icon');
      if (this.touchMode && icon) this.showTip(icon.dataset.tip, ev.clientX, ev.clientY, icon);
    });
    document.addEventListener('mousedown', hideHover, true); // clicking dismisses the tip; it comes back after another hover delay
    document.addEventListener('mousemove', (ev) => {
      if (this.touchMode) return; // taps fire emulated mouse events; touch gets info via taps and long-press instead
      const el = ev.target.closest?.('[data-tip]');
      if (!el?.dataset.tip) {
        hideHover();
        if (ev.target !== this.r.cv) tip.classList.add('hidden');
        return;
      }
      // still the same item (even if the panel was redrawn under the pointer): leave the tip alone, it never follows the cursor
      if (el === hoverEl || (hoverEl && !hoverEl.isConnected && el.dataset.tip === hoverHtml)) { hoverEl = el; return; }
      hideHover();
      hoverEl = el; hoverHtml = el.dataset.tip;
      const x = ev.clientX, y = ev.clientY;
      hoverTimer = setTimeout(() => {
        if (!hoverEl?.isConnected) return;
        shown = true;
        this.showTip(hoverEl.dataset.tip || hoverHtml, x, y, hoverEl.matches(anchored) ? hoverEl : null);
      }, TIP_DELAY);
    });
    const actions = $('#actions');
    actions.addEventListener('focusin', (ev) => {
      const el = ev.target;
      if (el.matches('.skill-slot[data-tip]:focus-visible')) this.showTip(el.dataset.tip, 0, 0, el);
    });
    actions.addEventListener('focusout', () => { if (tip.classList.contains('skill-tooltip')) tip.classList.add('hidden'); });
    actions.addEventListener('scroll', () => { if (tip.classList.contains('skill-tooltip')) tip.classList.add('hidden'); });
  }
  showTip(html, x, y, anchor = null) {
    const tip = $('#tip');
    const isSkill = anchor?.classList.contains('skill-slot') ?? false;
    if (tip.dataset.html !== html || tip.dataset.skill !== String(isSkill)) {
      tip.innerHTML = html;
      if (!isSkill) {
        const title = tip.querySelector('h4');
        const header = document.createElement('header');
        header.className = 'generic-tip-header';
        if (title) header.appendChild(title);
        else {
          const label = document.createElement('h4');
          label.textContent = 'Information';
          header.appendChild(label);
        }
        const divider = document.createElement('div');
        divider.className = 'generic-tip-divider';
        header.appendChild(divider);
        tip.prepend(header);
      }
      tip.insertAdjacentHTML('beforeend', '<i class="arrow"></i>');
      tip.dataset.html = html;
      tip.dataset.skill = String(isSkill);
    }
    tip.classList.toggle('skill-tooltip', isSkill);
    tip.classList.toggle('item-tooltip', !isSkill && !!tip.querySelector('.it'));
    tip.classList.remove('hidden', 'side-l', 'side-r', 'above');
    const w = tip.offsetWidth, h = tip.offsetHeight;
    if (isSkill) {
      const r = anchor.getBoundingClientRect();
      const dock = anchor.parentElement.getBoundingClientRect();
      const center = (Math.max(r.left, dock.left) + Math.min(r.right, dock.right)) / 2;
      const left = Math.max(8, Math.min(innerWidth - w - 8, center - w / 2));
      const top = r.top - h - 9;
      tip.style.left = left + 'px';
      tip.style.top = Math.max(4, top) + 'px';
      tip.style.setProperty('--tip-arrow-x', Math.max(14, Math.min(w - 14, center - left)) + 'px');
      tip.classList.toggle('above', top >= 4);
      return;
    }
    if (anchor) {
      // pin beside the slot with the pointer arrow, preferring the left (like a backpack tooltip)
      const r = anchor.getBoundingClientRect(), gap = 14;
      const left = r.left - w - gap >= 4;
      const right = r.right + w + gap <= innerWidth - 4;
      if (left || right) {
        const lx = left ? r.left - w - gap : r.right + gap;
        const ty = Math.max(4, Math.min(innerHeight - h - 4, r.top + r.height / 2 - 40));
        tip.classList.add(left ? 'side-l' : 'side-r');
        tip.style.left = lx + 'px';
        tip.style.top = ty + 'px';
        tip.style.setProperty('--ay', Math.max(10, Math.min(h - 28, r.top + r.height / 2 - ty - 9)) + 'px');
        return;
      }
    }
    tip.style.left = Math.max(4, Math.min(innerWidth - w - 8, x + 16)) + 'px';
    tip.style.top = Math.max(4, Math.min(innerHeight - h - 8, y + 16)) + 'px';
  }

  // ================================================================ context menu
  showCtx(x, y, title, opts, info) {
    const c = $('#ctx');
    c.innerHTML = (title ? `<div class="h">${esc(title)}</div>` : '') + (info ? `<div class="info">${info}</div>` : '') + opts.map((o, i) => `<div class="o ${o.dis ? 'dis' : ''}" data-i="${i}"${o.dis ? ` aria-disabled="true" title="${esc(o.reason || 'Out of reach')}"` : ''}><span class="ic" style="color:${o.color || '#eadfcb'}">${o.ic || '•'}</span> ${o.label}</div>`).join('');
    c.classList.remove('hidden');
    const rect = this.r.cv.getBoundingClientRect();
    c.style.left = Math.max(0, Math.min(rect.width - c.offsetWidth - 6, x - rect.left)) + 'px';
    c.style.top = Math.max(0, Math.min(rect.height - c.offsetHeight - 6, y - rect.top)) + 'px';
    $$('.o', c).forEach((el) => (el.onclick = (ev) => { const o = opts[+el.dataset.i]; if (o.dis) return; this.hideCtx(); o.fn(ev); }));
  }
  hideCtx() { $('#ctx').classList.add('hidden'); }
  usableStacks() {
    const me = this.me();
    const seen = new Set(), out = [];
    me.inv.forEach((s, i) => { const k = s.id + (s.d ? JSON.stringify(s.d) : ''); if (!seen.has(k)) { seen.add(k); out.push({ ref: String(i), s }); } });
    for (const slot of ['weapon', 'offhand']) if (me.eq[slot] && !seen.has(me.eq[slot].id)) out.push({ ref: 'eq:' + slot, s: me.eq[slot] });
    return out;
  }
  worldMenu(sx, sy, x, y) {
    const v = this.v, me = this.me();
    if (!v.map.inb(x, y)) return;
    const at = (v.index.at.get(v.map.idx(x, y)) || []).filter((e) => e.id !== me.id);
    const o = [];
    for (const t of at) {
      for (const d of defaultOptions(this.S, me, t)) o.push({ ic: '◆', label: `${esc(d.label)} <span class="subtle">${esc(t.kind === 'object' ? objName(t) : t.name)}</span>`, fn: () => this.send({ type: 'interact', target: t.id, opt: d.id }) });
      if (t.kind === 'object' && OBJECTS[t.type]?.movable) {
        const reach = objectReach(me), [px, py] = stepAway(t.x, t.y, me.x, me.y);
        const outOfReach = dist(me.x, me.y, t.x, t.y) > reach;
        const pushOutOfReach = outOfReach || dist(me.x, me.y, px, py) > reach;
        o.push({ ic: '➜', dis: pushOutOfReach, reason: `Object or destination is beyond ${reach} m reach`, label: `Push ${esc(objName(t))} (1 AP)`, fn: () => this.send({ type: 'pushObject', target: t.id }) });
        o.push({ ic: '➚', dis: outOfReach, reason: `Object is beyond ${reach} m reach`, label: `Throw ${esc(objName(t))} (${objectThrowAp(me)} AP, ${objectThrowRange(me)} m)…`, fn: () => this.startTargeting({ kind: 'throwObject', target: t.id }) });
      }
      if (t.kind === 'object' && OBJECTS[t.type]?.destructible && this.inCombat()) o.push({ ic: '⚔', label: `Attack ${esc(objName(t))}`, fn: () => this.send({ type: 'attack', target: t.id }) });
    }
    let n = 0;
    const tileFree = !at.some((e) => e.kind === 'npc' || (e.kind === 'object' && OBJECTS[e.type]?.block));
    for (const t of [...at.filter((e) => e.kind !== 'npc'), ...(tileFree ? [null] : [])]) {
      for (const { ref, s } of this.usableStacks()) {
        for (const rule of applyRulesFor(this.S, v.map, me, s, t, x, y)) {
          if (n++ > 14) break;
          o.push({ ic: itemIcon(s.id) || ITEMS[s.id].i, color: ITEMS[s.id].c, label: `${rule.label} <span class="subtle">with ${esc(itemName(s))}</span>`, fn: () => this.send({ type: 'apply', ref, target: t?.id, x, y, rule: rule.id }) });
        }
      }
    }
    const throwables = this.usableStacks().filter(({ ref, s }) => !ref.startsWith('eq:') && s.id !== 'gold' && (ITEMS[s.id].throw || ITEMS[s.id].throwDmg));
    if (throwables.length) o.push({ ic: '➚', dis: this.inCombat() && dist(me.x, me.y, x, y) > throwRange(me), reason: `Beyond ${throwRange(me)} m throw range`, label: 'Throw here ▸', fn: () => this.showCtx(sx, sy, 'Throw what?', throwables.map(({ ref, s }) => ({ ic: itemIcon(s.id) || ITEMS[s.id].i, color: ITEMS[s.id].c, label: `${esc(itemName(s))}${s.q > 1 ? ' ×' + s.q : ''}`, fn: () => this.send({ type: 'throw', ref, x, y }) }))) });
    const [wx, wz] = entPos(me);
    const jumpSteps = Math.hypot(hx(x, y) - wx, hz(x, y) - wz) / CELL;
    const jumpOutOfReach = jumpSteps < 2 - 1e-6 || jumpSteps > 4 + 1e-6;
    const jumpOutOfMovement = this.inCombat() && jumpSteps > me.mp + 1e-6;
    if (walkable(v.map, v.index, x, y)) o.push({ ic: '⬈', dis: jumpOutOfReach || jumpOutOfMovement, reason: jumpOutOfReach ? 'Jump to a spot between 1 and 2 m away' : 'Not enough movement to jump', label: 'Jump here (uses movement)', fn: () => this.send({ type: 'jump', x, y }) });
    if (this.canWalk(x, y)) o.push({ ic: '➜', label: 'Move here', fn: () => this.send({ type: 'move', x, y }) });
    o.push({ ic: '◎', label: 'Ping (mark for party)', fn: () => this.send({ type: 'ping', x, y }) });
    const title = at[0] ? (at[0].kind === 'object' ? objName(at[0]) : at[0].name) : TILES[v.map.tile(x, y)].n;
    this.showCtx(sx, sy, title, o, this.touchMode ? this.tileTip(x, y) : null);
  }

  // ================================================================ targeting
  startTargeting(t) {
    if (this.inCombat() && !this.myTurn()) return this.toast("It's not your turn.");
    this.targeting = t;
    let hint = '';
    if (t.kind === 'attack') hint = 'Click an enemy (or barrel/crate) to attack';
    if (t.kind === 'skill') hint = `${SKILLS[t.id].n}: pick a target`;
    if (t.kind === 'throwObject') hint = 'Choose a clear landing for the object';
    if (t.kind === 'throw') hint = `Throw ${itemName(stackAt(this.me(), t.ref))}: pick a tile`;
    if (t.kind === 'apply') hint = `Use ${itemName(stackAt(this.me(), t.ref))} on…`;
    this.setHint(hint + ' — right-click / Esc to cancel');
    this.hideCtx();
    this.renderActions();
  }
  cancelTargeting() { this.targeting = null; this.setHint(''); this.r.overlay = null; this.renderActions(); }
  setHint(text) {
    let h = $('.targeting-hint');
    if (!text) { h?.remove(); return; }
    if (!h) { h = document.createElement('div'); h.className = 'targeting-hint'; $('#game').appendChild(h); }
    h.textContent = text;
  }
  useSkill(id) {
    const s = SKILLS[id];
    const learned = this.me().skills.find((sk) => sk.id === id);
    if (learned?.cd > 0) return this.toast(`${s.n} is on cooldown (${learned.cd}).`);
    if (s.target === 'self') { this.send({ type: 'skill', id }); return; }
    this.startTargeting({ kind: 'skill', id });
  }
  targetSpec() {
    const t = this.targeting, me = this.me();
    if (!t) return null;
    if (t.kind === 'attack') { const w = weaponOf(me); return { range: w.range, aoe: 0, los: w.range > 1 }; }
    if (t.kind === 'skill') { const s = SKILLS[t.id]; return { range: skillRange(me, t.id), aoe: s.aoe || 0, los: !!s.los }; }
    if (t.kind === 'throwObject') { const object = this.S.entities[t.target]; return object ? { range: objectThrowRange(me), aoe: 0, los: true, origin: object } : null; }
    if (t.kind === 'throw') { const s = stackAt(me, t.ref); return { range: throwRange(me), aoe: ITEMS[s?.id]?.throw?.r || 0, los: false }; }
    if (t.kind === 'apply') return { range: 1, aoe: 0, los: false };
  }
  confirmTarget(x, y, sx, sy) {
    const t = this.targeting, me = this.me(), v = this.v;
    const at = (v.index.at.get(v.map.idx(x, y)) || []).filter((e) => e.id !== me.id || (t.kind === 'skill' && SKILLS[t.id].target === 'ally'));
    const creature = at.find((e) => isCreature(e) && !e.dead && e.kind !== 'npc');
    if (t.kind === 'attack') {
      const tgt = at.find((e) => (e.kind === 'enemy' && !e.dead) || (e.kind === 'object' && OBJECTS[e.type]?.destructible));
      if (!tgt) return this.toast('Pick an enemy or a breakable object.');
      this.send({ type: 'attack', target: tgt.id });
    } else if (t.kind === 'skill') {
      const s = SKILLS[t.id];
      const target = s.target === 'enemy' ? at.find((e) => e.kind === 'enemy' && !e.dead) : s.target === 'ally' ? at.find((e) => e.kind === 'player') : creature;
      const sk = me.skills.find((q) => q.id === t.id);
      const err = skillError(this.S, v.map, v.index, me, sk, { x, y, target }, (a, b, c, d) => los(v.map, v.index, a, b, c, d));
      if (err) return this.toast(err);
      this.send({ type: 'skill', id: t.id, x, y, target: target?.id });
    } else if (t.kind === 'throwObject') {
      this.send({ type: 'throwObject', target: t.target, x, y });
    } else if (t.kind === 'throw') {
      this.send({ type: 'throw', ref: t.ref, x, y });
    } else if (t.kind === 'apply') {
      const s = stackAt(me, t.ref);
      const opts = [];
      for (const tg of [...at.filter((e) => e.kind !== 'npc'), null]) for (const rule of applyRulesFor(this.S, v.map, me, s, tg, x, y)) opts.push({ rule, tg });
      if (!opts.length) { this.toast(`Using ${itemName(s)} there does nothing.`); return; }
      if (opts.length === 1) this.send({ type: 'apply', ref: t.ref, target: opts[0].tg?.id, x, y, rule: opts[0].rule.id });
      else this.showCtx(sx, sy, `Use ${itemName(s)}`, opts.map(({ rule, tg }) => ({ ic: itemIcon(s.id) || ITEMS[s.id].i, label: rule.label + (tg ? ` <span class="subtle">${esc(tg.kind === 'object' ? objName(tg) : tg.name)}</span>` : ''), fn: () => this.send({ type: 'apply', ref: t.ref, target: tg?.id, x, y, rule: rule.id }) })));
    }
    this.cancelTargeting();
  }

  hostileAt(x, y) {
    const at = this.v.index.at.get(this.v.map.idx(x, y)) || [];
    return at.find((e) => e.kind === 'enemy' && !e.dead);
  }
  hitHtml(att, tgt, kind) {
    const h = hitChance(this.S, this.v.map, att, tgt, kind);
    const col = h.chance >= 75 ? '#6ee07a' : h.chance >= 50 ? '#f2c94c' : '#ff6b6b';
    return `<b style="color:${col}">${h.chance}% to hit</b> <span class="d">(${esc(describeHit(h)) || 'no modifiers'})</span>`;
  }
  /** Called every frame: hover info, path preview, targeting overlay. */
  frame() {
    const me = this.me(), v = this.v;
    if (!me || !this.mouse) return;
    // the pointer may be over a panel or button that sits on top of the canvas: then there is no tile under it
    if (!this.touchMode && this.ptr && document.elementFromPoint(this.ptr.x, this.ptr.y) !== this.r.cv) {
      this.r.hover = null;
      const tip = $('#tip');
      this.hideTileTip();
      this.tipKey = null;
      return;
    }
    const [x, y] = this.r.screenToTile(this.mouse.x, this.mouse.y);
    this.r.hover = [x, y];
    this.pathInfo = this.targetInfo = null;
    const spec = this.targetSpec();
    if (spec) {
      const key = `${x},${y},${me.x},${me.y},${this.targeting.kind},${this.targeting.id || this.targeting.ref}`;
      if (key !== this.ovKey) {
        this.ovKey = key;
        const origin = spec.origin || me;
        const inRange = dist(origin.x, origin.y, x, y) <= spec.range;
        const sight = !spec.los || los(v.map, v.index, origin.x, origin.y, x, y);
        const rk = `${origin.x},${origin.y},${spec.range},${spec.los}`;
        if (rk !== this.rangeKey) { this.rangeKey = rk; this.rangeOv = { x: origin.x, y: origin.y, r: spec.range, los: !!spec.los, light: true }; }
        this.r.overlay = { range: this.rangeOv, aoe: { x, y, r: areaRadius(spec.aoe) }, valid: inRange && sight };
        this.ovValid = inRange ? (sight ? '' : 'No line of sight') : 'Out of range';
      }
      const t = this.targeting;
      const rolls = t.kind === 'attack' || (t.kind === 'skill' && (SKILLS[t.id].attack || t.id === 'aimed_shot'));
      const foe = rolls && this.hostileAt(x, y);
      // F2: what will this do to the ground, the water and the creatures there?
      const pk = `${x},${y},${t.kind},${t.id || t.ref},${v.state.round},${v.state.time}`;
      if (pk !== this.prevKey) {
        this.prevKey = pk;
        const ev = t.kind === 'throw' ? elementOfThrow(stackAt(me, t.ref)) : elementOf(t);
        this.prevLines = ev && !this.ovValid ? previewElement(v.state, v.map, v.index, x, y, ev.el, ev.r, me) : [];
      }
      const prev = this.prevLines?.length ? `${this.ovValid ? '<br>' : ''}<span class="d">${this.prevLines.map(esc).join('<br>')}</span><br>` : '';
      this.targetInfo = (this.ovValid ? `<span class="need">${this.ovValid}</span>` : '') + prev + (foe ? (this.ovValid ? '<br>' : '') + this.hitHtml(me, foe, t.kind === 'skill' && t.id !== 'aimed_shot' ? 'spell' : weaponOf(me).ranged ? 'ranged' : 'melee') : '');
    } else if (this.inCombat() && this.myTurn()) {
      // where can I get to? Everything my movement points reach, bending round walls, cliffs and bodies
      const reach = me.mp;
      const others = [...v.index.creatures.values()].filter((c) => c !== me).map((c) => c.x + ',' + c.y).sort().join(';');
      const ak = `${me.x},${me.y},${reach},${others}`;
      if (ak !== this.areaKey) {
        this.areaKey = ak;
        const keys = new Set();
        for (const c of v.index.creatures.values()) if (c !== me) footprint(v.map, c.x, c.y, keys);
        // shown a little short of the exact edge: real routes are straightened a touch less cleverly than the search
        this.areaOv = reach > 0.5 ? { x: me.x, y: me.y, g: reachField(v.map, v.index, me.x, me.y, reach, keys), budget: reach * 0.96 } : null;
      }
      const key = `${x},${y},${me.x},${me.y},${me.mp},${ak}`;
      if (key !== this.ovKey) {
        this.ovKey = key;
        let path = null;
        if (!me.route && walkable(v.map, v.index, x, y) && !v.index.creatures.has(v.map.idx(x, y))) { // (not while walking: the route being walked is drawn instead)
          const keys = new Set();
          for (const c of v.index.creatures.values()) if (c !== me) footprint(v.map, c.x, c.y, keys);
          path = findPath(v.map, v.index, me.x, me.y, x, y, { blockCreatures: keys, maxNodes: 1500 }) || [];
        }
        this.r.overlay = { area: this.areaOv, path: path || undefined, pathBudget: reach, from: entPos(me) };
        if (path) {
          const m = (n) => (n * CELL).toFixed(1).replace(/\.0$/, '') + ' m';
          this.pathPreviewInfo = path.length ? (path.steps > reach + 1e-6 ? `<span class="need">Too far (${m(path.steps)}, can move ${m(reach)})</span>` : `Move ${m(path.steps)}: <b>free</b> (${m(Math.max(0, reach - path.steps))} left)`) : '<span class="need">No path</span>';
        } else this.pathPreviewInfo = '';
      }
      this.pathInfo = this.pathPreviewInfo;
    } else if (this.r.overlay) { this.r.overlay = null; this.ovKey = null; this.areaKey = null; }
    if (!spec && this.canAct()) {
      const foe = this.hostileAt(x, y);
      if (foe) this.targetInfo = `Left-click: attack · ${this.hitHtml(me, foe, weaponOf(me).ranged ? 'ranged' : 'melee')}`;
    }
    if (this.touchMode && !this.armed && performance.now() > (this.tipUntil || 0) && this.mouseOnCanvas) {
      this.mouseOnCanvas = false; this.r.hover = null; $('#tip').classList.add('hidden');
    }
    if (this.mouseOnCanvas && $('#ctx').classList.contains('hidden')) {
      const k = `${x},${y}`;
      const now = performance.now();
      // pointing at a new tile starts the hover clock; the tip appears once the pointer has rested there
      // for TIP_DELAY (touch: at once) and stays where it appeared instead of chasing the cursor
      if (k !== this.tipKey) { this.hideTileTip(); this.tipKey = k; this.tipSince = now; this.tipAt = 0; this.tipPos = null; }
      if (now - this.tipSince >= (this.touchMode ? 0 : TIP_DELAY) && now - this.tipAt > 250) {
        this.tipAt = now;
        const html = this.tileTip(x, y);
        if (html) {
          this.tipPos ||= { x: this.mouse.x, y: this.mouse.y };
          this.showTip(html, this.tipPos.x, this.tipPos.y);
          this.tileTipHtml = html;
        } else this.hideTileTip();
      }
    }
  }
  hideTileTip() {
    const tip = $('#tip');
    if (this.tileTipHtml && tip.dataset.html === this.tileTipHtml) tip.classList.add('hidden');
    this.tileTipHtml = null;
  }

  // ================================================================ touch
  /** The limits of the camera in the game: from a good part of the land to a single character. */
  zoomTo(zoom) { this.r.cam.zoom = Math.max(0.3, Math.min(4, zoom)); }
  bindTouch() {
    const cv = this.r.cv;
    let t0 = null, longTimer = null, pinch = null, panned = false;
    const pt = (t) => ({ x: t.clientX, y: t.clientY });
    cv.addEventListener('touchstart', (ev) => {
      ev.preventDefault(); // no emulated mouse events, no page zoom
      if (!this.touchMode) { this.touchMode = true; document.body.classList.add('touch'); }
      this.hideCtx();
      clearTimeout(longTimer);
      if (ev.touches.length === 1) {
        const p = pt(ev.touches[0]);
        t0 = { ...p, last: p };
        panned = false;
        longTimer = setTimeout(() => { if (t0 && !panned) { t0.long = true; this.longPress(t0.x, t0.y); } }, 480);
      } else if (ev.touches.length === 2) {
        t0 = null;
        const a = pt(ev.touches[0]), b = pt(ev.touches[1]);
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), ang: Math.atan2(b.y - a.y, b.x - a.x), zoom: this.r.cam.zoom, yaw: this.r.cam.yaw };
      }
    }, { passive: false });
    cv.addEventListener('touchmove', (ev) => {
      ev.preventDefault();
      if (ev.touches.length === 2 && pinch) {
        const a = pt(ev.touches[0]), b = pt(ev.touches[1]);
        this.zoomTo((pinch.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.d);
        this.r.cam.yaw = pinch.yaw - (Math.atan2(b.y - a.y, b.x - a.x) - pinch.ang);
        return;
      }
      if (ev.touches.length === 1 && t0) {
        const p = pt(ev.touches[0]);
        if (!panned && Math.hypot(p.x - t0.x, p.y - t0.y) > 12) { panned = true; clearTimeout(longTimer); }
        if (panned) {
          const k = 13 / innerHeight / this.r.cam.zoom;
          this.r.pan(-(p.x - t0.last.x) * k, -(p.y - t0.last.y) * k);
          t0.last = p;
        }
      }
    }, { passive: false });
    cv.addEventListener('touchend', (ev) => {
      ev.preventDefault();
      clearTimeout(longTimer);
      if (!ev.touches.length) pinch = null;
      if (!t0 || panned || t0.long || ev.touches.length) { if (!ev.touches.length) t0 = null; return; }
      const { x, y } = t0;
      t0 = null;
      this.tap(x, y);
    }, { passive: false });
    cv.addEventListener('touchcancel', () => { clearTimeout(longTimer); t0 = null; pinch = null; });
  }
  /** Tap = click. In combat (your turn) and while targeting, the first tap previews (path, AP, hit %), the second confirms. */
  tap(sx, sy) {
    const [x, y] = this.r.screenToTile(sx, sy);
    this.mouse = { x: sx, y: sy };
    this.mouseOnCanvas = true;
    this.tipKey = null;
    this.tipUntil = performance.now() + 2500;
    if (this.picking != null) { this.picking = null; this.renderPanel('inventory'); }
    const key = `${x},${y}`;
    const needsConfirm = this.targeting || (this.inCombat() && this.myTurn());
    if (needsConfirm && this.armed !== key) { this.armed = key; return; }
    this.armed = null;
    if (this.targeting) return this.confirmTarget(x, y, sx, sy);
    this.defaultClick(x, y, sx, sy);
  }
  longPress(sx, sy) {
    this.armed = null;
    if (navigator.vibrate) try { navigator.vibrate(15); } catch { /* ignore */ }
    if (this.targeting) { this.cancelTargeting(); this.toast('Targeting cancelled.', 'info'); return; }
    const [x, y] = this.r.screenToTile(sx, sy);
    this.mouse = { x: sx, y: sy };
    this.worldMenu(sx, sy, x, y);
  }

  // ================================================================ input
  bindInput() {
    this.bindTouch();
    const cv = this.r.cv;
    document.addEventListener('mousemove', (ev) => { this.ptr = { x: ev.clientX, y: ev.clientY }; }, true); // where the pointer really is, over the canvas or not
    cv.addEventListener('mousemove', (ev) => { this.mouse = { x: ev.clientX, y: ev.clientY }; this.mouseOnCanvas = true; });
    cv.addEventListener('mouseleave', () => { this.mouseOnCanvas = false; this.tipKey = null; this.hideTileTip(); $('#tip').classList.add('hidden'); });
    cv.addEventListener('mousedown', (ev) => {
      this.hideCtx();
      this.tipKey = null; // a click dismisses the tip; resting on a tile again brings it back
      this.hideTileTip();
      const [x, y] = this.r.screenToTile(ev.clientX, ev.clientY);
      if (ev.button === 2) {
        if (this.targeting) { this.cancelTargeting(); return; }
        this.worldMenu(ev.clientX, ev.clientY, x, y);
        return;
      }
      if (ev.button !== 0) return;
      if (this.picking != null) { this.picking = null; this.renderPanel('inventory'); }
      if (this.targeting) return this.confirmTarget(x, y, ev.clientX, ev.clientY);
      const object = (this.v.index.at.get(this.v.map.idx(x, y)) || []).find(t => t.kind === 'object' && OBJECTS[t.type]?.movable);
      if (object) { this.objectDrag = { id: object.id, x: ev.clientX, y: ev.clientY, tileX: x, tileY: y }; this.setHint(`Drag to move · reach ${objectReach(this.me())} m · 1 AP in combat`); return; }
      this.defaultClick(x, y, ev.clientX, ev.clientY);
    });
    addEventListener('mouseup', (ev) => {
      const drag = this.objectDrag;
      if (!drag || ev.button !== 0) return;
      this.objectDrag = null;
      this.setHint('');
      if (Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < 6) return this.defaultClick(drag.tileX, drag.tileY, ev.clientX, ev.clientY);
      const rect = cv.getBoundingClientRect();
      if (ev.clientX < rect.left || ev.clientX > rect.right || ev.clientY < rect.top || ev.clientY > rect.bottom) return;
      const [x, y] = this.r.screenToTile(ev.clientX, ev.clientY);
      this.send({ type: 'dragObject', target: drag.id, x, y });
    });
    cv.addEventListener('contextmenu', (ev) => ev.preventDefault());
    cv.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      this.zoomTo(this.r.cam.zoom * (ev.deltaY > 0 ? 0.9 : 1.1));
    }, { passive: false });
    cv.addEventListener('dragover', (ev) => ev.preventDefault());
    cv.addEventListener('drop', (ev) => {
      ev.preventDefault();
      const ref = ev.dataTransfer.getData('text/plain');
      if (ref === '') return;
      const [x, y] = this.r.screenToTile(ev.clientX, ev.clientY);
      this.dropOnWorld(ref, x, y, ev.clientX, ev.clientY);
    });
    document.addEventListener('mousedown', (ev) => { if (!ev.target.closest('#ctx') && ev.target !== cv) this.hideCtx(); });

    const chat = $('#chat');
    chat.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') { const t = chat.value.trim(); if (t) this.send({ type: 'chat', text: t }); chat.value = ''; chat.blur(); }
      if (ev.key === 'Escape') chat.blur();
    });
    addEventListener('keydown', (ev) => {
      if (!this.me() || ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA') return;
      const k = ev.key.toLowerCase();
      if (ev.target.tagName === 'BUTTON' && (k === 'enter' || k === ' ')) {
        if (ev.repeat) ev.preventDefault();
        return;
      }
      this.keys.add(k);
      if (k === 'enter') { this.setLogOpen(true); chat.focus(); ev.preventDefault(); return; }
      if (k === 'escape') {
        if (this.targeting) return this.cancelTargeting();
        if (!$('#ctx').classList.contains('hidden')) return this.hideCtx();
        if (this.picking != null) { this.picking = null; return this.renderPanel('inventory'); }
        const open = Object.keys(this.panels).filter((id) => this.isOpen(id));
        if (open.length) this.hide(open[open.length - 1]);
        return;
      }
      if (k === 'i') this.toggle('inventory');
      else if (k === 'c') this.toggle('craft');
      else if (k === 'p') this.toggle('character');
      else if (k === 'j') this.toggle('journal');
      else if (k === 'h' || k === '?') this.toggle('help');
      else if (k === 'n') this.toggle('net');
      else if (k === 'f') { this.r.cam.ox = this.r.cam.oy = 0; }
      else if (k === 'l') { this.r.showLight = !this.r.showLight; this.toast(this.r.showLight ? 'Light map on: blue = dark, grey = dim.' : 'Light map off.', 'info'); }
      else if (k === ' ') {
        ev.preventDefault();
        if (!ev.repeat && this.inCombat() && this.myTurn()) $('#endturn').click();
      }
      else if (k === '+' || k === '=') this.zoomTo(this.r.cam.zoom * 1.1);
      else if (k === '-') this.zoomTo(this.r.cam.zoom / 1.1);
      else if (/^[1-9]$/.test(k)) this.activateAction(+k - 1);
    });
    addEventListener('keyup', (ev) => this.keys.delete(ev.key.toLowerCase()));
    addEventListener('blur', () => { this.keys.clear(); if (this.objectDrag) { this.objectDrag = null; this.setHint(''); } });
  }
  panCamera(dt) {
    const sp = 14 * dt / this.r.cam.zoom;
    let dx = 0, dy = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) dy -= sp;
    if (this.keys.has('s') || this.keys.has('arrowdown')) dy += sp;
    if (this.keys.has('a') || this.keys.has('arrowleft')) dx -= sp;
    if (this.keys.has('d') || this.keys.has('arrowright')) dx += sp;
    if (dx || dy) this.r.pan(dx, dy);
    if (this.keys.has('q')) this.r.cam.yaw += 1.8 * dt;
    if (this.keys.has('e')) this.r.cam.yaw -= 1.8 * dt;
  }
  /** Walkable for the selected character: the cell beyond the head of the hall stairs is upstairs: reached by climbing. */
  canWalk(x, y) { return walkable(this.v.map, this.v.index, x, y) || isHead(this.S.levelInfo, x, y); }
  defaultClick(x, y, sx, sy) {
    const v = this.v, me = this.me();
    if (!v.map.inb(x, y)) return;
    const at = (v.index.at.get(v.map.idx(x, y)) || []).filter((e) => e.id !== me.id);
    const enemy = at.find((e) => e.kind === 'enemy' && !e.dead);
    if (enemy) return this.send({ type: 'attack', target: enemy.id });
    for (const t of at) {
      const opts = defaultOptions(this.S, me, t).filter((o) => o.id !== 'smash');
      if (opts.length > 1 && opts.some((opt) => isQuestAction(opt.id))) {
        return this.showCtx(sx, sy, t.name || objName(t), opts.map((opt) => ({
          label: esc(opt.label), fn: () => this.send({ type: 'interact', target: t.id, opt: opt.id }),
        })));
      }
      if (opts.length) return this.send({ type: 'interact', target: t.id, opt: opts[0].id });
      // auto-use a gathering tool (axe on tree, pickaxe on rock, knife on wolf...)
      for (const { ref, s } of this.usableStacks()) {
        const rule = applyRulesFor(this.S, v.map, me, s, t, x, y).find((r) => GATHER_RULES.includes(r.id));
        if (rule) return this.send({ type: 'apply', ref, target: t.id, x, y, rule: rule.id });
      }
    }
    if (this.canWalk(x, y)) return this.send({ type: 'move', x, y });
    const blocker = at.find((e) => e.kind === 'object');
    if (blocker) this.toast(`${objName(blocker)}: right-click for options.`);
  }
  dropOnWorld(ref, x, y, sx, sy) {
    const v = this.v, me = this.me();
    const s = stackAt(me, ref);
    if (!s) return;
    const at = (v.index.at.get(v.map.idx(x, y)) || []).filter((e) => e.id !== me.id && e.kind !== 'npc');
    const opts = [];
    for (const tg of [...at, null]) for (const rule of applyRulesFor(this.S, v.map, me, s, tg, x, y)) opts.push({ rule, tg });
    if (opts.length === 1) return this.send({ type: 'apply', ref, target: opts[0].tg?.id, x, y, rule: opts[0].rule.id });
    const menu = opts.map(({ rule, tg }) => ({ ic: itemIcon(s.id) || ITEMS[s.id].i, label: rule.label + (tg ? ` <span class="subtle">${esc(tg.kind === 'object' ? objName(tg) : tg.name)}</span>` : ''), fn: () => this.send({ type: 'apply', ref, target: tg?.id, x, y, rule: rule.id }) }));
    if (!ref.startsWith('eq:') && s.id !== 'gold') menu.push({ ic: '➚', label: 'Throw it here', fn: () => this.send({ type: 'throw', ref, x, y }) });
    if (!menu.length) return this.toast('Nothing to do with that there.');
    if (!opts.length) return menu[0].fn();
    this.showCtx(sx, sy, itemName(s), menu);
  }
}
