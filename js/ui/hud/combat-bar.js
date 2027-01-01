// The combat bar: the party, the order of turns, the attack and the skills with their costs, action points and the end of the turn.
// It only shows the state and says what was pressed: aiming is up to input.js.
import { CLASSES } from '../../data/classes.js';
import { ENEMIES } from '../../data/enemies.js';
import { STATUS } from '../../data/statuses.js';
import { SKILLS, skillRange } from '../../gameplay/skills.js';
import { weaponOf } from '../../gameplay/entities.js';
import { CELL } from '../../gameplay/hex.js';
import { lightAt, LIGHT_NAMES, LIGHT_ICONS } from '../../gameplay/light.js';
import { esc } from '../../util.js';
import { skillIcon } from '../skill-art.js';
import { $, $$ } from './dom.js';
import { Part } from './part.js';
import { creatureTip } from './tips.js';

const HUD_ART = './img/ui/hud';
const HOTBAR_SLOTS = 15;
const WAIT = 'Wait until you finish moving.';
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
    $('#endturn').onclick = () => { if (this.walking()) this.toast(WAIT); else this.send({ type: 'endTurn' }); };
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
      card.dataset.tip = creatureTip(p);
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
      const p = this.S.entities[id];
      if (p && this.me()) this.on.lookAt(p);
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
      return `<div class="turn-token ${active ? 'current' : ''} ${e.downed ? 'down' : ''}" data-eid="${esc(id)}" data-tip="${esc(creatureTip(e))}" ${active ? 'aria-current="step"' : ''}>
        <div class="turn-portrait" style="--portrait-color:${esc(color)}">
          ${portrait ? `<img src="${HUD_ART}/hero/${portrait}.png" alt="${esc(e.name)}">` : `<span role="img" aria-label="${esc(e.name)}">${glyph}</span>`}
        </div>
        <div class="turn-health ${isP ? 'ally' : ''}" role="meter" aria-label="HP" aria-valuemin="0" aria-valuemax="${e.maxHp}" aria-valuenow="${e.hp}" style="--hp:${hpPercent(e)}%"></div>
      </div>`;
    }).join('');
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
      act: () => this.on.attack(), id: 'attack',
    }];
    me.skills.forEach((sk, i) => {
      const s = SKILLS[sk.id];
      items.push({
        key: i < 8 ? String(i + 2) : '', name: s.n, icon: sk.id,
        damageType: s.damageType === 'weapon' ? weaponType : s.damageType, effectType: s.effectType,
        ap: s.ap, range: skillRange(me, sk.id), cooldown: s.cd, cd: sk.cd, detail: s.d,
        act: () => this.on.skill(sk.id), id: 'skill:' + sk.id,
      });
    });
    const readyToEnd = inC && !end.disabled && (me.st.frozen || me.st.stunned || (move <= 0 && !items.some((it) => !it.cd && it.ap <= me.ap)));
    endControl.classList.toggle('ready', Boolean(readyToEnd));
    end.dataset.tip = (readyToEnd ? 'No combat actions left. ' : '') + 'End your turn (Space). Unused AP carries over (max 3).';
    const t = this.on.targeting();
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
    if (this.walking()) return this.toast(WAIT);
    if (this.inCombat() && this.myTurn() && this.me().ap < it.ap) return this.toast(`Not enough AP for ${it.name}: ${this.me().ap} available, ${it.ap} required.`);
    it.act();
  }

  myLightHtml(me) {
    const lv = lightAt(this.S, this.v.map, me.x, me.y);
    const tip = ['You stand in darkness: enemies without darkvision have −35% to hit you, and you get +10% against lit targets.', 'You stand in dim light: enemies have −15% to hit you.', 'You stand in full light: easy to see, easy to hit.'][lv];
    return `<span data-tip="${esc(tip + ' Press L to show the light map.')}" style="color:${['#4a55b8', '#8a6d2a', '#b0700a'][lv]}">${LIGHT_ICONS[lv]} ${LIGHT_NAMES[lv]}</span>`;
  }
}
