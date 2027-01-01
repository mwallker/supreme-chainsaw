// Conversations: who talks with whom, who listens, what can be said and what was said. It knows nothing of quests, of the screen or of the
// network. What people say comes from a `book` (data/dialogues.js), and what else can be done in a talk from `rules`; talks.js puts them together.
//
// The state is `state.talks`, one talk for each person or thing that is spoken with, by the id of its entity:
//   { npc, by, node, asked, log, hear, votes, wants }
// `by` is the player who speaks. Those in `hear` follow along: they vote for what is to be said, and whoever stands near can ask for the word
// (`wants`), which the speaker may then hand over. From then on it is the new speaker who pays, and whose options count.
import { dist } from '../util.js';
import { KIND } from '../data/enums.js';
import { TALK } from './enums.js';

/** How far the speaker may stand from the other side, and a listener who wants the word, in metres. */
export const EARSHOT = 4;
const PASS = 'pass:', LOG_MAX = 60;

/**
 * @typedef {{ id: string, line: string, note?: string, cost?: [string, number], locked?: string, pass?: string, mine?: boolean }} Option `note` is a word of
 *   warning, `cost` an item and how many of it, `locked` says why it cannot be chosen, `pass` is the player who gets the word, and `mine` marks what only the asking listener could say
 * @typedef {{ say?: string, text?: string, notes?: string[] }} Outcome what is answered, what happens, and what is to be noted
 * @typedef {{
 *   options: (state, actor, target) => { id: string, label: string, cost?: [string, number], locked?: string }[],
 *   perform: (game, actor, target, id: string) => Outcome | null,
 *   holds: (state, actor, target, conditions: object[]) => boolean,
 * }} Rules what can be done in a talk, does it (null if it could not be done), and whether conditions of the book hold
 */

export class Dialogues {
  /** @param {{ dialogues: any[], fallback: any }} book  @param {Rules} rules */
  constructor(book, rules) { this.book = book; this.rules = rules; }

  // ------------------------------------------------------------ questions, for the host and for every screen
  /** The lines of a person or thing: the first entry of the book whose `who` it fits. */
  linesOf(target) {
    return this.book.dialogues.find(({ who }) => Object.entries(who).every(([key, value]) => target[key] === value));
  }
  /** Whether `target` is somebody to talk with now. */
  canTalk(state, actor, target) {
    return target?.kind === KIND.NPC && !target.dead && !state.combat && (!!this.linesOf(target) || this.rules.options(state, actor, target).length > 0);
  }
  talkOf(state, eid) {
    return Object.values(state.talks || {}).find((talk) => talk.by === eid || talk.hear.includes(eid));
  }
  near(state, talk, eid) {
    const a = state.entities[eid], b = state.entities[talk.npc];
    return !!a && !!b && !a.dead && !a.downed && !a.floor === !b.floor && dist(a.x, a.y, b.x, b.y) <= EARSHOT;
  }
  /** What `eid` could say if they had the word. */
  replies(state, talk, eid) {
    const actor = state.entities[eid], target = state.entities[talk.npc];
    if (!actor || !target) return [];
    const lines = this.linesOf(target), offered = new Map(this.rules.options(state, actor, target).map((option) => [option.id, option])), out = [];
    for (const reply of lines?.nodes[talk.node]?.replies || []) {
      const deed = reply.does && offered.get(reply.does);
      if (reply.does && !deed || !this.rules.holds(state, actor, target, reply.when || [])) continue;
      if (reply.once && talk.asked.includes(reply.id)) continue;
      out.push({ id: reply.id, line: reply.line, ...(reply.note && { note: reply.note }), ...(deed?.cost && { cost: deed.cost }), ...(deed?.locked && { locked: deed.locked }) });
    }
    // A deed that the book has no words for is offered by its label, so that a new quest works before its lines are written.
    const told = new Set(Object.values(lines?.nodes || {}).flatMap((node) => node.replies || []).map((reply) => reply.does));
    for (const { id, label, cost, locked } of offered.values()) if (!told.has(id)) out.push({ id, line: label, ...(cost && { cost }), ...(locked && { locked }) });
    return out;
  }
  /**
   * What `eid` sees as options. The speaker also gets the choice to hand over the word. A listener sees what the speaker can say, to vote for
   * it, and after that what only they could say themselves.
   * @returns {Option[]}
   */
  options(state, talk, eid) {
    const spoken = this.replies(state, talk, talk.by);
    if (eid === talk.by) return [...spoken, ...Object.keys(talk.wants).map((id) => ({ id: PASS + id, line: this.wish(state, talk, id), pass: id }))];
    const open = new Set(spoken.filter((option) => !option.locked).map((option) => option.id));
    return [...spoken, ...this.replies(state, talk, eid).filter((option) => !option.locked && !open.has(option.id)).map((option) => ({ ...option, mine: true }))];
  }
  /** The line that somebody asked for the word with, or an empty one. */
  wish(state, talk, eid) { return this.replies(state, talk, eid).find((option) => option.id === talk.wants[eid])?.line || ''; }
  /** What the speaker says to end the talk. */
  bye(target) { return (target && this.linesOf(target) || this.book.fallback).bye || this.book.fallback.bye; }

  // ------------------------------------------------------------ changes, on the host only
  /** Begins a talk. Whoever comes to a talk that is going on listens to it. */
  start(game, actor, target) {
    const { state } = game, going = state.talks[target.id];
    if (going?.by === actor.id) return;
    this.leave(state, actor.id);
    if (state.talks[target.id]) { going.hear.push(actor.id); return; }
    const talk = this.open(state, actor, target);
    const lines = this.linesOf(target) || this.book.fallback;
    this.write(talk, { npc: true, text: lines.greet.find((greeting) => this.rules.holds(state, actor, target, greeting.when || []))?.say });
  }
  /** Shows what came of something done with a thing, such as a letter that was read. */
  tell(game, actor, target, outcome) {
    if (!outcome || !(outcome.say || outcome.text || outcome.notes?.length) || game.state.combat || !game.state.entities[target.id]) return;
    const { state } = game;
    let talk = state.talks[target.id];
    if (talk?.by !== actor.id) { if (talk) return; this.leave(state, actor.id); talk = this.open(state, actor, target); }
    this.answer(talk, outcome);
  }
  open(state, actor, target) {
    return (state.talks[target.id] = { npc: target.id, by: actor.id, node: 'start', asked: [], log: [], hear: [], votes: {}, wants: {} });
  }
  /** Something a player does in a talk: { op, npc, id }, see TALK in enums.js. */
  act(game, actor, { op, npc, id }) {
    const { state } = game, talk = Object.hasOwn(state.talks, npc) ? state.talks[npc] : null;
    if (op === TALK.LEAVE) return this.leave(state, actor.id);
    if (!talk || state.combat) return;
    const speaks = talk.by === actor.id;
    if (op === TALK.LISTEN) {
      if (speaks || talk.hear.includes(actor.id)) return;
      this.leave(state, actor.id);
      talk.hear.push(actor.id);
    } else if (op === TALK.SAY && speaks) this.say(game, talk, actor, id);
    else if (speaks || !talk.hear.includes(actor.id)) return;
    else if (op === TALK.VOTE) {
      if (talk.votes[actor.id] === id) delete talk.votes[actor.id];
      else if (this.replies(state, talk, talk.by).some((option) => option.id === id && !option.locked)) talk.votes[actor.id] = id;
    } else if (op === TALK.ASK) {
      const wish = typeof id === 'string' && this.replies(state, talk, actor.id).some((option) => option.id === id) ? id : '';
      if (talk.wants[actor.id] === wish) delete talk.wants[actor.id];
      else if (this.near(state, talk, actor.id)) talk.wants[actor.id] = wish;
    }
  }
  say(game, talk, actor, id) {
    const { state } = game, target = state.entities[talk.npc], option = this.options(state, talk, actor.id).find((one) => one.id === id);
    if (!option || option.locked) return;
    if (option.pass) return this.pass(state, talk, option.pass);
    const lines = this.linesOf(target), reply = lines?.nodes[talk.node].replies.find((one) => one.id === id), deed = reply ? reply.does : id;
    const outcome = deed ? this.rules.perform(game, actor, target, deed) : {};
    if (!outcome) return;
    talk.votes = {};
    if (!talk.asked.includes(id)) talk.asked.push(id);
    if (reply) this.write(talk, { by: actor.id, name: actor.name, color: actor.color, text: reply.line });
    this.answer(talk, { ...outcome, say: reply?.say ?? outcome.say });
    if (reply?.to) talk.node = reply.to;
  }
  answer(talk, /** @type {Outcome} */ { say, text, notes = [] }) {
    if (say) this.write(talk, { npc: true, text: say });
    else this.write(talk, { text });
    for (const note of notes) this.write(talk, { note: true, text: note });
  }
  write(talk, entry) {
    if (!entry.text) return;
    talk.log.push(entry);
    if (talk.log.length > LOG_MAX) talk.log.shift();
  }
  pass(state, talk, eid) {
    const next = state.entities[eid];
    talk.hear = talk.hear.filter((id) => id !== eid).concat(talk.by);
    talk.by = eid;
    delete talk.wants[eid];
    talk.votes = {};
    this.write(talk, { text: `${next.name} takes over.` });
  }
  /** Takes a player out of any talk. Without its speaker a talk is over. */
  leave(state, eid) {
    for (const talk of Object.values(state.talks)) {
      if (talk.by === eid) delete state.talks[talk.npc];
      else if (talk.hear.includes(eid)) {
        talk.hear = talk.hear.filter((id) => id !== eid);
        delete talk.votes[eid]; delete talk.wants[eid];
      }
    }
  }
  /** Ends what cannot go on: a fight has begun, or somebody is gone, down or too far away. Call it after everything that changes the world. */
  tidy(game) {
    const { state } = game, present = (id) => state.entities[id]?.online;
    for (const key in state.talks) {
      const talk = state.talks[key], target = state.entities[talk.npc];
      if (!target || target.dead || state.combat || !present(talk.by) || !this.near(state, talk, talk.by)) {
        delete state.talks[key];
        // The last words would be gone with the window, so those who heard them get them once more.
        const last = talk.log.findLast((entry) => !entry.by && !entry.note);
        if (state.combat && last) for (const id of [talk.by, ...talk.hear]) game.tell(state.entities[id]?.pid, last.npc ? `${target?.name}: “${last.text}”` : last.text);
        continue;
      }
      for (const id of [...talk.hear]) if (!present(id)) { talk.hear.splice(talk.hear.indexOf(id), 1); delete talk.votes[id]; delete talk.wants[id]; }
      for (const id in talk.wants) if (!this.near(state, talk, id)) delete talk.wants[id];
      if (Object.keys(talk.votes).length) {
        const open = new Set(this.replies(state, talk, talk.by).filter((option) => !option.locked).map((option) => option.id));
        for (const id in talk.votes) if (!open.has(talk.votes[id])) delete talk.votes[id];
      }
    }
  }
}
