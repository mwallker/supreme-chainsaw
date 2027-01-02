// The window of a talk. It shows what it is given and reports what is chosen, and knows nothing of the game: hud/talk.js makes the campaign's
// talks into its model, dialogue-preview.js those of the playground. Its look is css/dialogue.css.
import { esc } from '../util.js';
import { make } from './dom.js';

/**
 * @typedef {{ name: string, color: string }} Person
 * @typedef {{ id: string, line: string, tag?: string, locked?: string, person?: Person, kind?: 'say' | 'pass' | 'mine', voters?: Person[], chosen?: boolean }} Choice
 *   `person` tags a line that belongs to somebody else than the speaker, or is who gets the word. `chosen` is what this player has voted or asked for
 * @typedef {{ id: string, name: string, portrait?: string, speaks: boolean, speaker: Person, hearers: Person[], log: { who?: Person, npc?: boolean, note?: boolean, text: string }[],
 *   choices: Choice[], bye: string, ask?: { on: boolean } }} Model `ask` is there for a listener who may ask for the word, and `on` once they have
 */

const tint = (person) => /^#[0-9a-f]{3,8}$/i.test(person?.color || '') ? person.color : '#e6b778'; // it comes from other players
const badge = (person) => `<span class="who" style="--c:${tint(person)}">${esc(person.name)}</span>`;

/**
 * @param {HTMLElement} parent
 * @param {{ choose: (id: string) => void, ask: () => void, leave: () => void, busy?: () => boolean }} on `busy` tells that Escape is for something above the window
 */
export function mountDialogue(parent, on) {
  const el = make('section', { className: 'dialogue', hidden: true });
  el.setAttribute('aria-label', 'Conversation');
  el.innerHTML = '<img class="face" alt=""><div class="said"><header><h2></h2><div class="crowd"></div></header><div class="log" role="log" tabindex="0" aria-label="What was said"></div></div>'
    + '<div class="replies"><div class="list"></div><footer></footer></div>';
  parent.append(el);
  const part = (name) => /** @type {HTMLElement} */ (el.querySelector(name));
  const face = /** @type {HTMLImageElement} */ (part('.face')), title = part('h2'), crowd = part('.crowd'), log = part('.log'), list = part('.list'), foot = part('footer');
  let model = null, talk = null;
  const drawn = {};
  /** Draws a part only when it says something new, so that focus, pointer and scrolling stay as they are. */
  const draw = (box, html) => { if (drawn[box.className || box.tagName] === html) return false; drawn[box.className || box.tagName] = html; box.innerHTML = html; return true; };

  const choice = (one, i) => {
    return `<button type="button" data-id="${esc(one.id)}" class="${one.kind || 'say'}${one.chosen ? ' chosen' : ''}"${one.locked ? ' aria-disabled="true"' : ''}${one.person ? ` style="--c:${tint(one.person)}"` : ''}${model.speaks ? '' : ` aria-pressed="${!!one.chosen}"`}>`
      + `<kbd>${i < 9 ? i + 1 : ''}</kbd><span class="line">${one.person ? badge(one.person) : ''}${esc(one.line)}</span>`
      + (one.tag ? `<span class="tag">${esc(one.tag)}${one.locked ? ` · ${esc(one.locked)}` : ''}</span>` : one.locked ? `<span class="tag">${esc(one.locked)}</span>` : '')
      + (one.voters?.length ? `<span class="votes" aria-label="Votes">${one.voters.map((person) => badge(person)).join('')}</span>` : '') + '</button>';
  };
  // Whoever asks for the word stands beside the way out, where no scrolling hides them.
  const request = (one) => `<button type="button" class="pass" data-id="${esc(one.id)}" style="--c:${tint(one.person)}"><span class="line">Let ${badge(one.person)} speak${one.line ? `<q>${esc(one.line)}</q>` : ''}</span></button>`;
  const entry = (one) => one.who ? `<p class="player" style="--c:${tint(one.who)}"><b>${esc(one.who.name)}</b> ${esc(one.text)}</p>`
    : `<p class="${one.note ? 'note' : one.npc ? 'npc' : 'event'}">${esc(one.text)}</p>`;

  /** @param {Model | null} next what to show, or null to close it */
  function show(next) {
    const opened = next && (next.id !== talk || el.hidden);
    model = next;
    talk = next?.id ?? null;
    el.hidden = !next;
    if (!next) { if (el.contains(document.activeElement)) /** @type {HTMLElement} */ (document.activeElement).blur(); return; }
    face.hidden = !next.portrait;
    if (next.portrait && face.getAttribute('src') !== next.portrait) face.src = next.portrait;
    title.textContent = next.name;
    draw(crowd, (next.speaks ? '' : `${badge(next.speaker)} is speaking`) + (next.hearers.length ? `<span class="hear">Listening: ${next.hearers.map((person) => badge(person)).join(' ')}</span>` : ''));
    // The newest words come into view: those that the last choice led to, from the first of them.
    if (draw(log, next.log.map(entry).join('')) || opened) {
      const from = [...log.children].findLastIndex((p) => p.classList.contains('player'));
      [...log.children].forEach((p, i) => p.classList.toggle('past', i < from));
      log.scrollTop = from > 0 ? /** @type {HTMLElement} */ (log.children[from]).offsetTop - 4 : log.scrollHeight;
    }
    const focused = document.activeElement?.closest?.('.list button')?.getAttribute('data-id');
    if (draw(list, next.choices.filter((one) => one.kind !== 'pass').map(choice).join(''))) {
      if (focused) /** @type {HTMLElement} */ (list.querySelector(`[data-id="${CSS.escape(focused)}"]`) || list.querySelector('button') || foot.querySelector('button'))?.focus({ preventScroll: true });
    }
    if (opened) list.scrollTop = 0;
    draw(foot, `<button type="button" class="leave"><kbd>Esc</kbd><span class="line">${esc(next.speaks ? next.bye : 'Stop listening')}</span></button>` + next.choices.filter((one) => one.kind === 'pass').map(request).join('')
      + (next.ask ? `<button type="button" class="ask${next.ask.on ? ' chosen' : ''}" aria-pressed="${next.ask.on}">${next.ask.on ? 'Waiting to speak…' : 'Ask to speak'}</button>` : ''));
  }

  const pick = (button) => { if (button && button.getAttribute('aria-disabled') !== 'true') on.choose(button.dataset.id); };
  el.addEventListener('click', (ev) => {
    const button = /** @type {HTMLElement} */ (ev.target).closest('button');
    if (!button) return;
    if (button.classList.contains('leave')) on.leave();
    else if (button.classList.contains('ask')) on.ask();
    else pick(button);
  });
  // Ahead of the keys of the page, which has other uses for these while nobody talks.
  addEventListener('keydown', (ev) => {
    if (!model || ev.ctrlKey || ev.metaKey || ev.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(/** @type {HTMLElement} */ (ev.target).tagName || '')) return;
    const buttons = /** @type {HTMLElement[]} */ ([...el.querySelectorAll('.list button, footer button')]);
    if (ev.key === 'Escape') { if (on.busy?.()) return; on.leave(); }
    else if (/^[1-9]$/.test(ev.key)) { if (!ev.repeat) pick(list.children[+ev.key - 1]); }
    else if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && document.activeElement !== log) {
      const at = buttons.indexOf(/** @type {HTMLElement} */ (document.activeElement)), step = ev.key === 'ArrowDown' ? 1 : -1;
      buttons[at < 0 ? (step > 0 ? 0 : buttons.length - 1) : (at + step + buttons.length) % buttons.length].focus();
    } else return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
  }, true);

  return {
    el, show,
    /** The share of the height of the parent that the window covers from below, for the camera. */
    get cover() { return el.hidden || !parent.clientHeight ? 0 : Math.min(0.75, 1 - el.offsetTop / parent.clientHeight); },
  };
}
