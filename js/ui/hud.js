// In-game UI. Works identically for host and clients through the `view` object: { state, map, index, myEid, isHost, send(action), net }.
// This class only connects the parts, which do not know of each other, and is what main.js talks to:
//
//   hud/input.js        mouse, touch and keys; aiming; the menu of a tile; the camera
//   hud/panels.js       backpack, crafting, character, journal, container, merchant, party and connection, help, log
//   hud/combat-bar.js   party, order of turns, attack and skills, action points, end of the turn
//   hud/talk.js         talks: the window of ui/dialogue.js, for who speaks and who listens
//   hud/popups.js       tooltips, context menu and toasts, for all three
import { createView } from '../platform/view.js';
import { findById } from '../platform/page.js';
import { ELEMENT } from '../platform/enums.js';
import { Part } from './hud/part.js';
import { Popups } from './hud/popups.js';
import { CombatBar } from './hud/combat-bar.js';
import { Panels } from './hud/panels.js';
import { Input } from './hud/input.js';
import { mountCursors } from './cursors.js';
import { Talk } from './hud/talk.js';

export class UI extends Part {
  constructor(view, renderer) {
    super(view, new Popups(renderer.cv));
    this.r = renderer;
    this.sig = null;
    this.bar = new CombatBar(view, this.popups, {
      targeting: () => this.input.targeting,
      attack: () => this.input.startTargeting({ kind: 'attack' }),
      skill: (id) => this.input.useSkill(id),
      lookAt: (e) => this.input.lookAt(e),
    });
    this.panels = new Panels(view, this.popups, {
      effects: renderer.effects,
      aim: (targeting) => this.input.startTargeting(targeting),
      lookAt: () => this.input.lookAt(),
      toggleLight: () => this.input.toggleLight(),
    });
    this.cursor = mountCursors(renderer.cv);
    this.talk = new Talk(view, this.popups, renderer, () => this.panels.anyOpen() || !!this.input.targeting || this.popups.ctxOpen());
    this.input = new Input(view, this.popups, renderer, this);
  }

  /** Called when the state has changed. Each part draws only what is different, or everything with `force`. */
  update(force) {
    const S = this.S, me = this.me();
    if (!S || !me) return;
    const sig = JSON.stringify([me, S.recipes, S.combat?.active, this.inCombat()]), changed = force || sig !== this.sig;
    this.sig = sig;
    this.talk.update();
    this.bar.update(force, changed);
    this.panels.update(force, changed);
  }
  /** Called every frame. */
  frame() { this.input.frame(); }
  panCamera(dt) { this.input.panCamera(dt); }

  isOpen(id) { return this.panels.isOpen(id); }
  toggle(id) { this.panels.toggle(id); }
  renderPanel(id) { this.panels.renderPanel(id); }

  log(text, cls = '') {
    if (text.startsWith('✦ ')) this.toast(text.replace(/^✦ /, '✦ ').split(/[!.]/)[0] + '!', cls || 'info'); // reactions get named on screen too (G15)
    const log = findById('log'), atBottom = log.scroll + log.height >= log.scrollHeight - 30;
    log.add(createView(ELEMENT.BOX, { classes: cls, text }));
    while (log.count() > 250) log.removeFirst();
    if (atBottom) log.scroll = log.scrollHeight;
  }
  /** A message from the host for this player alone: a text, or something to open. */
  priv(msg) {
    if (typeof msg === 'string') return this.toast(msg);
    this.panels.open(msg);
    this.update(true);
  }
}
