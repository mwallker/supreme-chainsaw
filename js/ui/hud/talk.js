// The talks of the campaign on the screen: turns `state.talks` into the window of ui/dialogue.js, sends back what is chosen, tells the others
// that somebody talks, and points the camera at those who do.
import { talksFor } from '../../gameplay/talks.js';
import { TALK } from '../../gameplay/enums.js';
import { ITEMS } from '../../data/items.js';
import { objName } from '../../data/objects.js';
import { hx, hz } from '../../gameplay/hex.js';
import { mountDialogue } from '../dialogue.js';
import { createView, wrap } from '../../platform/view.js';
import { findById, onPageResize } from '../../platform/page.js';
import { ELEMENT } from '../../platform/enums.js';
import { Part } from './part.js';

const PORTRAIT = './img/ui/hud/npc/townsfolk.webp'; // for everybody, until people have faces of their own

export class Talk extends Part {
  /** @param {any} view  @param {import('./popups.js').Popups} popups  @param {any} renderer  @param {() => boolean} busy whether Escape closes something else first
   *  @param {any} page what the window belongs to, an element or a view */
  constructor(view, popups, renderer, busy, page = findById('game')) {
    super(view, popups);
    this.r = renderer;
    this.game = wrap(page);
    this.window = mountDialogue(this.game, { choose: (id) => this.choose(id), ask: () => this.act(TALK.ASK, ''), leave: () => this.act(TALK.LEAVE), busy });
    this.invite = createView(ELEMENT.BOX, { id: 'talk-invite' });
    this.game.add(this.invite);
    onPageResize(() => { if (this.S) this.look(this.talk); }); // the window covers another share of the picture
  }
  get engine() { return talksFor(this.S); }
  get talk() { return this.engine.talkOf(this.S, this.v.myEid); }
  /** Whether the player speaks: the world waits meanwhile. */
  speaks() { return !!this.S && this.talk?.by === this.v.myEid; }
  act(op, id) { const { talk } = this; if (talk) this.send({ type: 'talk', op, npc: talk.npc, id }); }
  choose(id) {
    const { talk } = this;
    if (!talk) return;
    if (this.speaks()) return this.act(TALK.SAY, id);
    const mine = this.engine.options(this.S, talk, this.v.myEid).find((option) => option.id === id)?.mine;
    if (mine && !this.engine.near(this.S, talk, this.v.myEid)) return this.toast('Come closer to join in.');
    this.act(mine ? TALK.ASK : TALK.VOTE, id);
  }

  update() {
    const { talk } = this;
    this.game.setClass('talking', !!talk);
    this.window.show(talk ? this.model(talk) : null);
    const going = talk ? [] : Object.values(this.S.talks || {}).filter((one) => this.S.entities[one.npc]?.kind === 'npc');
    const said = going.map((one) => [this.person(one.by).name, this.S.entities[one.npc].name, one.npc]), sign = JSON.stringify(said);
    if (sign !== this.invited) {
      this.invited = sign;
      this.invite.clear().add(...said.map(([who, whom, npc]) => {
        const listen = createView(ELEMENT.BUTTON, { text: 'Listen', data: { npc } });
        listen.onPress(() => this.send({ type: 'talk', op: TALK.LISTEN, npc }));
        return createView(ELEMENT.BOX, {}, createView(ELEMENT.STRONG, { text: who }), ` is talking to ${whom} `, listen);
      }));
    }
    this.look(talk);
  }
  person(id) { const e = this.S.entities[id]; return { name: e?.name || '?', color: e?.color }; }
  model(talk) {
    const { S } = this, my = this.v.myEid, speaks = talk.by === my, target = S.entities[talk.npc];
    return {
      id: talk.npc, speaks, speaker: this.person(talk.by), hearers: talk.hear.filter((id) => id !== my).map((id) => this.person(id)),
      name: target ? target.kind === 'object' ? target.name || objName(target) : target.name : '',
      portrait: target?.kind === 'npc' ? PORTRAIT : undefined,
      log: talk.log.map((entry) => ({ ...entry, who: entry.by && { name: entry.name, color: entry.color } })),
      choices: this.engine.options(S, talk, my).map((option) => ({
        id: option.id, line: option.line, locked: option.locked,
        tag: option.cost ? `${option.cost[1]} ${ITEMS[option.cost[0]].n.toLowerCase()}` : option.note,
        kind: option.pass ? 'pass' : option.mine ? 'mine' : 'say', person: option.pass ? this.person(option.pass) : option.mine ? this.person(my) : undefined,
        voters: Object.keys(talk.votes).filter((id) => talk.votes[id] === option.id).map((id) => this.person(id)),
        chosen: !speaks && (option.mine ? talk.wants[my] === option.id : talk.votes[my] === option.id),
      })),
      bye: target?.kind === 'npc' ? this.engine.bye(target) : 'Done',
      ask: !speaks && target?.kind === 'npc' && this.engine.near(S, talk, my) ? { on: my in talk.wants } : undefined,
    };
  }
  /** The camera glides to the two who talk and holds them above the window. Somebody who listens from far away keeps their own view. */
  look(talk) {
    if (!talk || !this.engine.near(this.S, talk, this.v.myEid)) { this.r.focus = null; return; }
    const a = this.S.entities[talk.by], b = this.S.entities[talk.npc];
    this.r.focus = { x: (hx(a.x, a.y) + hx(b.x, b.y)) / 2, z: (hz(a.x, a.y) + hz(b.x, b.y)) / 2, cover: this.window.cover };
  }
}
