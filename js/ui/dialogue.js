// The window of a talk. It shows what it is given and reports what is chosen, and knows nothing of the game: hud/talk.js makes the campaign's
// talks into its model, dialogue-preview.js those of the playground. Its look is css/dialogue.css.
import { createView, wrap } from '../platform/view.js';
import { onKeys } from '../platform/page.js';
import { ELEMENT } from '../platform/enums.js';

/**
 * @typedef {{ name: string, color: string }} Person
 * @typedef {{ id: string, line: string, tag?: string, locked?: string, person?: Person, kind?: 'say' | 'pass' | 'mine', voters?: Person[], chosen?: boolean }} Choice
 *   `person` tags a line that belongs to somebody else than the speaker, or is who gets the word. `chosen` is what this player has voted or asked for
 * @typedef {{ id: string, name: string, portrait?: string, speaks: boolean, speaker: Person, hearers: Person[], log: { who?: Person, npc?: boolean, note?: boolean, text: string }[],
 *   choices: Choice[], bye: string, ask?: { on: boolean } }} Model `ask` is there for a listener who may ask for the word, and `on` once they have
 */

const tint = (person) => /^#[0-9a-f]{3,8}$/i.test(person?.color || '') ? person.color : '#e6b778'; // it comes from other players
const badge = (person) => createView(ELEMENT.TEXT, { classes: 'who', text: person.name }).setStyle('--c', tint(person));
const line = (...children) => createView(ELEMENT.TEXT, { classes: 'line' }, ...children);

/**
 * @param {any} parent an element or a view
 * @param {{ choose: (id: string) => void, ask: () => void, leave: () => void, busy?: () => boolean }} on `busy` tells that Escape is for something above the window
 */
export function mountDialogue(parent, on) {
  const room = wrap(parent);
  const face = createView(ELEMENT.IMAGE, { classes: 'face', alt: '' }), title = createView(ELEMENT.SUBTITLE), crowd = createView(ELEMENT.BOX, { classes: 'crowd' });
  const log = createView(ELEMENT.BOX, { classes: 'log', role: 'log', tabStop: true, label: 'What was said' });
  const list = createView(ELEMENT.BOX, { classes: 'list' }), foot = createView(ELEMENT.FOOTER);
  const el = createView(ELEMENT.SECTION, { classes: 'dialogue', hidden: true, label: 'Conversation' }, face,
    createView(ELEMENT.BOX, { classes: 'said' }, createView(ELEMENT.HEADER, {}, title, crowd), log),
    createView(ELEMENT.BOX, { classes: 'replies' }, list, foot));
  room.add(el);
  let model = null, talk = null, portrait = null;
  let entries = [], replies = [], others = []; // the lines of the log, and the buttons of the list and of the foot
  const drawn = new Map();
  /** Draws a part only when it says something new, so that focus, pointer and scrolling stay as they are. */
  const draw = (box, says, views) => {
    const sign = JSON.stringify(says);
    if (drawn.get(box) === sign) return false;
    drawn.set(box, sign);
    box.clear().add(...views());
    return true;
  };
  const pick = (one) => { if (one && !one.locked) on.choose(one.id); };
  const button = (props, pressed, ...children) => { const view = createView(ELEMENT.BUTTON, props, ...children); view.onPress(pressed); return view; };

  const choice = (one, i) => {
    const tag = one.tag ? `${one.tag}${one.locked ? ` · ${one.locked}` : ''}` : one.locked;
    const view = button({ classes: `${one.kind || 'say'}${one.chosen ? ' chosen' : ''}`, blocked: one.locked ? true : undefined, pressed: model.speaks ? undefined : !!one.chosen }, () => pick(one),
      createView(ELEMENT.KEY, { text: i < 9 ? String(i + 1) : '' }),
      line(one.person && badge(one.person), one.line),
      tag && createView(ELEMENT.TEXT, { classes: 'tag', text: tag }),
      one.voters?.length && createView(ELEMENT.TEXT, { classes: 'votes', label: 'Votes' }, ...one.voters.map(badge)));
    view.setData('id', one.id);
    if (one.person) view.setStyle('--c', tint(one.person));
    return view;
  };
  // Whoever asks for the word stands beside the way out, where no scrolling hides them.
  const request = (one) => button({ classes: 'pass' }, () => pick(one), line('Let ', badge(one.person), ' speak', one.line && createView(ELEMENT.QUOTE, { text: one.line })))
    .setData('id', one.id).setStyle('--c', tint(one.person));
  const entry = (one) => one.who
    ? createView(ELEMENT.PARAGRAPH, { classes: 'player' }, createView(ELEMENT.STRONG, { text: one.who.name }), ` ${one.text}`).setStyle('--c', tint(one.who))
    : createView(ELEMENT.PARAGRAPH, { classes: one.note ? 'note' : one.npc ? 'npc' : 'event', text: one.text });

  /** @param {Model | null} next what to show, or null to close it */
  function show(next) {
    const opened = next && (next.id !== talk || el.hidden);
    model = next;
    talk = next?.id ?? null;
    el.set({ hidden: !next });
    if (!next) { el.dropFocus(); return; }
    face.set({ hidden: !next.portrait });
    if (next.portrait && portrait !== next.portrait) face.set({ src: portrait = next.portrait });
    title.setText(next.name);
    draw(crowd, [next.speaks, next.speaker, next.hearers], () => [
      !next.speaks && badge(next.speaker), !next.speaks && ' is speaking',
      next.hearers.length && createView(ELEMENT.TEXT, { classes: 'hear' }, 'Listening: ', ...next.hearers.flatMap((person, i) => [i && ' ', badge(person)])),
    ]);
    // The newest words come into view: those that the last choice led to, from the first of them.
    if (draw(log, next.log, () => (entries = next.log.map(entry))) || opened) {
      const from = next.log.findLastIndex((one) => one.who);
      entries.forEach((view, i) => view.setClass('past', i < from));
      log.scroll = from > 0 ? entries[from].top - 4 : log.scrollHeight;
    }
    const focused = replies.find((one) => one.view.hasFocus())?.id;
    const choices = next.choices.filter((one) => one.kind !== 'pass');
    if (draw(list, [next.speaks, choices], () => { replies = choices.map((one, i) => ({ id: one.id, one, view: choice(one, i) })); return replies.map((reply) => reply.view); })) {
      if (focused !== undefined) (replies.find((reply) => reply.id === focused) ?? replies[0] ?? others[0])?.view.focus(true);
    }
    if (opened) list.scroll = 0;
    const passes = next.choices.filter((one) => one.kind === 'pass');
    draw(foot, [next.speaks, next.bye, passes, next.ask], () => {
      const leave = button({ classes: 'leave' }, () => on.leave(), createView(ELEMENT.KEY, { text: 'Esc' }), line(next.speaks ? next.bye : 'Stop listening'));
      const ask = next.ask && button({ classes: `ask${next.ask.on ? ' chosen' : ''}`, pressed: next.ask.on, text: next.ask.on ? 'Waiting to speak…' : 'Ask to speak' }, () => on.ask());
      others = [leave, ...passes.map(request), ask].filter(Boolean).map((view) => ({ view }));
      return others.map((other) => other.view);
    });
  }

  // Ahead of the keys of the page, which has other uses for these while nobody talks.
  onKeys((key) => {
    if (!model || key.ctrl || key.meta || key.alt || key.inControl) return;
    const buttons = [...replies, ...others].map((one) => one.view);
    if (key.key === 'Escape') { if (on.busy?.()) return; on.leave(); }
    else if (/^[1-9]$/.test(key.key)) { if (!key.repeat) pick(replies[+key.key - 1]?.one); }
    else if ((key.key === 'ArrowDown' || key.key === 'ArrowUp') && !log.hasFocus()) {
      const at = buttons.findIndex((view) => view.hasFocus()), step = key.key === 'ArrowDown' ? 1 : -1;
      buttons[at < 0 ? (step > 0 ? 0 : buttons.length - 1) : (at + step + buttons.length) % buttons.length].focus();
    } else return;
    key.consume();
    key.halt();
  }, { capture: true });

  return {
    view: el, show,
    /** The share of the height of the parent that the window covers from below, for the camera. */
    get cover() { return el.hidden || !room.height ? 0 : Math.min(0.75, 1 - el.top / room.height); },
  };
}
