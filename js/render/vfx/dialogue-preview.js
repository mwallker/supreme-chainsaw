// The playground's talks: the people, lines, quests and window of the campaign (gameplay/talks.js, ui/hud/talk.js) with a small game of their own
// behind them, whose map is never drawn. Two heroes come along, and the page can show the talk as either of them sees it.
import { Game } from '../../gameplay/game.js';
import { ACTION, OPTION, TALK } from '../../gameplay/enums.js';
import { hx, hz } from '../../gameplay/hex.js';
import { Talk } from '../../ui/hud/talk.js';
import { createCreature } from '../models/world-models.js';

const COURIER = 'missing_courier';
/** Who there is to talk with, and where the quest stands then. */
const PEOPLE = { mara: null, witness: 'search', sentry: 'approach' };
const HEROES = [{ pid: 'a', name: 'Ann', cls: 'sellsword', color: '#ff6b6b' }, { pid: 'b', name: 'Bram', cls: 'elementalist', color: '#4dabf7' }];

/** `stage` is the cell that the talk is held at, and `begin()` clears it and points the camera there. */
export function mountTalks(r, panel, stage, begin, changed) {
  const get = (id) => panel.querySelector('#' + id), who = get('talkWho'), as = get('talkAs'), report = get('talkReport');
  let game = null, figures = [], window = null, people = {};
  const view = {
    get state() { return game?.state; }, get myEid() { return people[as.value]; },
    send(action) { game.handleAction(as.value, action); told(); },
  };
  // The talk stands on the stage, wherever it is held on the map of its game.
  const camera = { set focus(at) { r.focus = at && { x: hx(stage.x, stage.y), z: hz(stage.x, stage.y), cover: at.cover }; } };

  function told() {
    const last = game.drain().priv.at(-1)?.msg, fight = game.state.combat;
    if (typeof last === 'string') report.textContent = last;
    if (Object.keys(game.state.talks).length) window.update(); else end(fight ? `${report.textContent} A fight would begin here.` : report.textContent);
  }
  function end(text = '') {
    r.focus = null;
    for (const figure of figures) figure.remove();
    figures = [];
    if (game) { game.state.talks = {}; window.update(); game = null; changed(); }
    report.textContent = text;
  }
  function start() {
    end();
    begin();
    game = new Game({ headless: true, seed: 1 });
    const { state } = game, role = who.value, npc = Object.values(state.entities).find((e) => e.questSite === role);
    if (PEOPLE[role]) state.quests[COURIER] = { node: PEOPLE[role], flags: {}, clues: [], history: [], reached: ['search'], startedAt: state.time };
    const spots = [[-1, 0], [-1, 1]], place = ([dx, dy]) => ({ x: hx(stage.x + dx, stage.y + dy), z: hz(stage.x + dx, stage.y + dy) });
    HEROES.forEach(({ pid, ...char }, i) => {
      people[pid] = game.addPlayer(pid, { ...char, attrs: {} }).eid;
      const hero = game.ent(people[pid]);
      game.place(hero, npc.x + spots[i][0], npc.y + spots[i][1]);
      if (pid === 'b') { hero.attrs.intellect = 7; hero.inv.push({ id: 'gold', q: 14 }); } // so each of them has something of their own to say
      else hero.inv = hero.inv.filter((stack) => stack.id !== 'gold');
      figures.push(createCreature(r, `player:${char.cls}`, { ...place(spots[i].map((d) => d * 2)), yaw: Math.PI / 2, color: char.color }));
    });
    figures.push(createCreature(r, 'npc:townsfolk', { ...place([1, 0]), yaw: -Math.PI / 2, color: npc.color }));
    game.handleAction('a', { type: ACTION.INTERACT, target: npc.id, opt: OPTION.TALK });
    game.handleAction('b', { type: ACTION.TALK, op: TALK.LISTEN, npc: npc.id });
    window ||= new Talk(view, /** @type {any} */ ({ toast: (text) => { report.textContent = text; } }), camera, () => false, document.body);
    told();
    changed();
  }

  get('talkStart').onclick = start;
  who.onchange = () => { if (game) start(); };
  as.onchange = () => { if (game) { window.update(); changed(); } };
  const query = new URLSearchParams(location.search);
  if (query.get('as') === 'b') as.value = 'b';
  return {
    /** Begins the talk that the address of the page names. */
    show() { if (Object.hasOwn(PEOPLE, query.get('talk'))) { who.value = query.get('talk'); start(); } },
    end: () => end(),
    remember(params) {
      if (game) params.set('talk', who.value); else params.delete('talk');
      if (game && as.value !== 'a') params.set('as', as.value); else params.delete('as');
    },
  };
}
