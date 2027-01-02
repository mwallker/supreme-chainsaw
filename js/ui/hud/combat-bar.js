// The combat bar: the party, the order of turns, the attack and the skills with their costs, action points and the end of the turn.
// It only shows the state and says what was pressed: aiming is up to input.js.
import { CLASSES } from '../../data/classes.js';
import { ENEMIES } from '../../data/enemies.js';
import { STATUS } from '../../data/statuses.js';
import { SKILLS, skillRange } from '../../gameplay/skills.js';
import { weaponOf } from '../../gameplay/entities.js';
import { CELL } from '../../gameplay/hex.js';
import { lightAt, LIGHT_NAMES, LIGHT_ICONS } from '../../gameplay/light.js';
import { elementColor } from '../../gameplay/elements.js';
import { clamp } from '../../util.js';
import { skillArt } from '../skill-art.js';
import { createComponent, HUD_DARK } from '../components.js';
import { createView } from '../../platform/view.js';
import { findById } from '../../platform/page.js';
import { ELEMENT } from '../../platform/enums.js';
import { el, pack } from '../rich.js';
import { Part } from './part.js';
import { creatureTip } from './tips.js';
import { COMPONENT, SKILL_LOOK } from '../enums.js';
import { DAMAGE } from '../../data/enums.js';

const HUD_ART = './img/ui/hud';
const HOTBAR_SLOTS = 15;
const WAIT = 'Wait until you finish moving.';
const CLASS_PORTRAITS = { sellsword: 'dwarf', ranger: 'elf', alchemist: 'mage', elementalist: 'mage' };
const DAMAGE_NAMES = {
  physical: 'Physical', poison: 'Poison', fire: 'Fire', frost: 'Frost',
  water: 'Water', air: 'Air', arcane: 'Arcane', necrotic: 'Necrotic',
  shock: 'Lightning', infernal: 'Infernal', holy: 'Holy',
};
const hpPercent = (e) => e.maxHp > 0 ? clamp((100 * e.hp) / e.maxHp, 0, 100) : 0;
const portraitFor = (e) => e.hero === 'garrick' ? 'knight' : CLASS_PORTRAITS[e.cls];
const PARTY_STATUS_ICONS = {
  wet: '≋', burning: '♨', chilled: '❄', frozen: '◇', shocked: 'ϟ',
  stunned: '✴', poisoned: '☠︎', oiled: '●', resolute: '✚', nightsight: '☾',
};

const text = (classes, content, props = {}) => createView(ELEMENT.TEXT, { classes, text: content, ...props });
const heroPortrait = (portrait, alt = '') => createView(ELEMENT.IMAGE, { src: `${HUD_ART}/hero/${portrait}.png`, alt });

function skillTip({ name, icon, detail, ap, range, cooldown, cd, damageType, effectType }, actionType, availableAP = null) {
  const type = damageType ?? effectType;
  const typeLabel = type ? `${DAMAGE_NAMES[type] ?? type} ${damageType ? 'damage' : 'effect'}` : '';
  const span = (classes, ...children) => el(ELEMENT.TEXT, { classes }, ...children);
  const recovery = (content) => el(ELEMENT.PARAGRAPH, { classes: 'skill-tip-recovery' }, content);
  return pack(el(ELEMENT.BOX, { classes: `skill-tip${cd > 0 ? ' cooling' : ''}`, data: { actionType } },
    el(ELEMENT.HEADER, { classes: 'skill-tip-header' },
      span('skill-tip-icon', el(ELEMENT.PICTURE, skillArt(icon))),
      el(ELEMENT.MINOR_HEADING, {}, name),
      el(ELEMENT.BOX, { classes: 'skill-tip-divider' },
        el(ELEMENT.TEXT, { classes: 'skill-tip-gems', role: 'img', label: `${ap} AP` }, Array.from({ length: ap }, () => el(ELEMENT.MARK))))),
    el(ELEMENT.PARAGRAPH, {}, detail),
    el(ELEMENT.BOX, { classes: 'skill-tip-details' },
      typeLabel && span('skill-tip-type', typeLabel),
      span('', range ? `${range}-tile range` : 'Self'),
      span('', cooldown ? `${cooldown}-turn cooldown` : 'No cooldown')),
    cd > 0 && recovery(`Ready in ${cd} ${cd === 1 ? 'turn' : 'turns'}`),
    availableAP != null && availableAP < ap && recovery(`Not enough AP: ${availableAP} available, ${ap} required.`)));
}

export class CombatBar extends Part {
  /**
   * @param {any} view
   * @param {import('./popups.js').Popups} popups
   * @param {{ targeting: () => any, attack: () => void, skill: (id: string) => void, lookAt: (e: any) => void }} on what is being
   *   aimed now, if anything, and what to do when the attack, a skill or the portrait of a creature is pressed
   */
  constructor(view, popups, on) {
    super(view, popups);
    this.on = on;
    this.sig = {};
    this.cards = new Map(); // the card of each player, by id
    findById('party').clear();
    this.skills = createComponent(COMPONENT.SKILL_BAR, { element: findById('actions'), dark: HUD_DARK, size: HOTBAR_SLOTS });
    findById('endturn').press(() => { if (this.walking()) this.toast(WAIT); else this.send({ type: 'endTurn' }); });
  }

  /** Draws what has changed. `changed` says that the player's own character has, or whose turn it is. */
  update(force, changed) {
    const S = this.S, me = this.me();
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
    const nSig = JSON.stringify([S.players, S.time]);
    if (changed || nSig !== this.sig.n) { this.sig.n = nSig; this.renderActions(); }
  }

  renderParty(teammates) {
    const party = findById('party'), combat = this.S.combat;
    const ids = new Set(teammates.map((p) => p.id));
    for (const [id, parts] of this.cards) if (!ids.has(id)) { parts.card.remove(); this.cards.delete(id); }
    teammates.forEach((p, index) => {
      // Keep the focus button and the drop target in place during combat updates.
      let parts = this.cards.get(p.id);
      if (!parts) this.cards.set(p.id, parts = this.createPartyCard(p.id));
      const { card, content, button, statuses } = parts;
      party.insertAt(card, index);
      const active = combat?.active === p.id;
      const portrait = portraitFor(p);
      const health = hpPercent(p);
      card.setStyle('--portrait-color', p.color);
      card.setClass('current', active);
      card.setClass('unavailable', p.downed || (p.id !== this.v.myEid && !p.online));
      card.setData('tip', creatureTip(p));
      button.set({ label: `Center camera on ${p.name}`, current: active ? 'step' : null });
      content.clear().add(
        createView(ELEMENT.BOX, { classes: 'party-name' }, text('', p.name)),
        createView(ELEMENT.BOX, { classes: 'party-portrait', silent: true }, portrait ? heroPortrait(portrait) : CLASSES[p.cls].glyph),
        createView(ELEMENT.BOX, { classes: `party-health${health <= 25 ? ' low' : ''}`, role: 'meter', label: `${p.name} HP`, valueMin: 0, valueMax: p.maxHp, valueNow: p.hp }, text('', `${p.hp}/${p.maxHp}`, { silent: true })));
      statuses.clear().add(
        p.downed && this.partyStatus('▼', '#ff928c', 'Down'),
        !(p.online || p.id === this.v.myEid) && this.partyStatus('⊘', '#c4b8af', 'Offline'),
        ...Object.entries(p.st || {}).map(([id, turns]) => this.partyStatus(PARTY_STATUS_ICONS[id], STATUS[id].c, `${STATUS[id].n} · ${turns} ${turns === 1 ? 'turn' : 'turns'}`)));
    });
  }
  partyStatus(icon, color, label) {
    const tip = pack(label);
    const view = createView(ELEMENT.TEXT, { classes: 'party-status-icon', role: 'img', label, data: { tip }, style: { '--status-color': color } }, text('', icon, { silent: true }));
    view.onPress(({ x, y }) => { if (this.popups.touchMode) this.popups.showTip(tip, x, y, view); }); // a tap shows what a pointer would by resting
    return view;
  }
  createPartyCard(id) {
    const content = createView(ELEMENT.BOX, { classes: 'party-content' }), button = createView(ELEMENT.BUTTON, { classes: 'party-center' });
    const statuses = createView(ELEMENT.BOX, { classes: 'party-statuses' }), face = createView(ELEMENT.BOX, { classes: 'party-face' }, content, button);
    const card = createView(ELEMENT.CARD, { classes: 'party-card', data: { eid: id } }, face, statuses);
    face.onDrag({
      over: () => card.addClass('drop'),
      left: ({ within }) => { if (!within) card.setClass('drop', false); },
      dropped: (ref) => {
        card.setClass('drop', false);
        if (/^\d+$/.test(ref)) this.send({ type: 'give', ref: +ref, to: id });
      },
    });
    button.onPress(() => {
      const p = this.S.entities[id];
      if (p && this.me()) this.on.lookAt(p);
    });
    return { card, content, button, statuses };
  }
  renderTurnbar() {
    const c = this.S.combat, tb = findById('turnbar');
    if (!c) { tb.addClass('hidden'); return; }
    tb.setClass('hidden', false);
    tb.clear().add(text('rnd', `Round ${c.round}`), ...c.order.map((id) => {
      const e = this.S.entities[id];
      if (!e || e.dead) return null;
      const isP = e.kind === 'player';
      const portrait = isP ? portraitFor(e) : null;
      const glyph = isP ? CLASSES[e.cls].glyph : ENEMIES[e.type].glyph;
      const color = isP ? e.color : ENEMIES[e.type].color;
      const active = c.active === id;
      return createView(ELEMENT.BOX, { classes: `turn-token${active ? ' current' : ''}${e.downed ? ' down' : ''}`, data: { eid: id, tip: creatureTip(e) }, current: active ? 'step' : undefined },
        createView(ELEMENT.BOX, { classes: 'turn-portrait', style: { '--portrait-color': color } }, portrait ? heroPortrait(portrait, e.name) : text('', glyph, { role: 'img', label: e.name })),
        createView(ELEMENT.BOX, { classes: `turn-health${isP ? ' ally' : ''}`, role: 'meter', label: 'HP', valueMin: 0, valueMax: e.maxHp, valueNow: e.hp, style: { '--hp': `${hpPercent(e)}%` } }));
    }));
  }
  renderActions() {
    const me = this.me();
    const inC = this.inCombat(), mine = this.myTurn();
    const w = weaponOf(me);
    const weaponType = w.type || DAMAGE.PHYSICAL;
    const end = findById('endturn');
    const endControl = findById('end-turn-control');
    const move = me.mp; // movement left this turn (walking costs no AP)
    endControl.setClass('hidden', !inC);
    end.set({ disabled: !!(!mine || me.downed) });
    const attackIcon = w.ammo ? 'bow' : w.ranged ? 'staff' : me.eq.weapon ? 'axe' : 'fists';
    const items = [{
      key: '1', name: 'Attack', icon: attackIcon, damageType: weaponType, ap: w.ap, range: w.range,
      detail: `${w.n || 'Fists'} deals ${w.dmg[0]}–${w.dmg[1]} damage. Left-clicking an enemy also attacks.`,
      act: () => this.on.attack(), id: 'attack',
    }];
    me.skills.forEach((sk, i) => {
      const s = SKILLS[sk.id];
      items.push({
        key: i < 8 ? String(i + 2) : '', name: s.n, icon: sk.id,
        damageType: s.damageType === DAMAGE.WEAPON ? weaponType : s.damageType, effectType: s.effectType,
        ap: s.ap, range: skillRange(me, sk.id), cooldown: s.cd, cd: sk.cd, detail: s.d,
        act: () => this.on.skill(sk.id), id: 'skill:' + sk.id,
      });
    });
    const idle = !mine || me.downed;
    const readyToEnd = inC && !idle && (me.st.frozen || me.st.stunned || (move <= 0 && !items.some((it) => !it.cd && it.ap <= me.ap)));
    endControl.setClass('ready', Boolean(readyToEnd));
    end.setData('tip', (readyToEnd ? 'No combat actions left. ' : '') + 'End your turn (Space). Unused AP carries over (max 3).');
    const t = this.on.targeting();
    const selected = t?.kind === 'skill' ? 'skill:' + t.id : t?.kind === 'attack' ? 'attack' : null;
    const actionSig = JSON.stringify([inC, mine, me.ap, selected, items.map(({ act, ...item }) => item)]);
    if (actionSig !== this.sig.hotbar) {
      this.sig.hotbar = actionSig;
      this.skills.show(items.map((it, i) => {
        const type = it.damageType ?? it.effectType ?? SKILL_LOOK.UTILITY;
        return {
          picture: skillArt(it.icon), title: it.name, cost: it.ap, key: it.key, type, tint: elementColor(type, elementColor(DAMAGE.PHYSICAL)),
          wait: it.cd || 0, missing: inC && mine ? Math.max(0, it.ap - me.ap) : 0, off: inC && !mine, selected: selected === it.id,
          tip: skillTip(it, type, inC && mine ? me.ap : null), pressed: () => this.activateAction(i),
        };
      }));
    }
    this.actionItems = items;
    // AP bar
    const ap = findById('apbar');
    if (inC) {
      const act = this.S.entities[this.S.combat.active];
      ap.clear().add(
        text('turn', mine ? 'Your turn' : `${act?.name || '…'}'s turn`),
        createView(ELEMENT.TEXT, { classes: 'ap-gems', role: 'img', label: `${me.ap} of 3 action points`, data: { tip: `${me.ap}/3 AP` } }, ...Array.from({ length: 3 }, (_, i) => createView(ELEMENT.MARK, { classes: i < me.ap ? 'filled' : '' }))),
        text('', `Move ${(move * CELL).toFixed(1).replace(/\.0$/, '')} m`),
        this.myLight(me));
    } else ap.clear().add(text('subtle', 'Exploring — real time. Right-click anything for options.'), this.myLight(me));
  }

  activateAction(index) {
    const it = this.actionItems?.[index];
    if (!it) return;
    if (this.inCombat() && !this.myTurn()) return this.toast("It's not your turn.");
    if (this.walking()) return this.toast(WAIT);
    if (this.inCombat() && this.myTurn() && this.me().ap < it.ap) return this.toast(`Not enough AP for ${it.name}: ${this.me().ap} available, ${it.ap} required.`);
    it.act();
  }

  myLight(me) {
    const lv = lightAt(this.S, this.v.map, me.x, me.y);
    const tip = ['You stand in darkness: enemies without darkvision have −35% to hit you, and you get +10% against lit targets.', 'You stand in dim light: enemies have −15% to hit you.', 'You stand in full light: easy to see, easy to hit.'][lv];
    return text('', `${LIGHT_ICONS[lv]} ${LIGHT_NAMES[lv]}`, { data: { tip: tip + ' Press L to show the light map.' }, style: { color: ['#4a55b8', '#8a6d2a', '#b0700a'][lv] } });
  }
}
