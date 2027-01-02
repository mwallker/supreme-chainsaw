import { EVENT, KIND, QUEST_STATUS } from '../data/enums.js';
import { TONE } from './enums.js';
import { ITEMS } from '../data/items.js';
import { QUESTS } from '../data/quests.js';
import { addItem, countItem, makeEnemy, MAX_SLOTS, takeItem } from './entities.js';
import { phaseOf } from './daytime.js';
import { dist } from '../util.js';
import { worldToHex } from './hex.js';
/** @import { ItemId } from '../data/types.js' */

const ACTION_PREFIX = 'quest:';
const questBooks = new WeakMap();
/** Give a simulation its own quest definitions. Other games keep the campaign's quests. */
export function setQuestDefinitions(state, definitions) { questBooks.set(state, definitions); }
const questsFor = (state) => state && questBooks.get(state) || QUESTS;
const statusOf = (def, progress) => def.nodes[progress.node].status || QUEST_STATUS.ACTIVE;
const pending = (def, progress) => statusOf(def, progress) === QUEST_STATUS.ACTIVE || !!def.nodes[progress.node].handoff;
const someSite = (state, quest, role, matches) => Object.values(state.entities).some((entity) =>
  entity.questId === quest.id && entity.questSite === role && matches(entity));

export function installQuestSites(game, { restoring = false } = {}) {
  for (const def of questsFor(game.state)) {
    if (def.level !== game.state.level) continue;
    for (const site of def.sites || []) {
      const { site: role, restoreAt, installOnRestore, wx, wz, ...rest } = site, props = /** @type {any} */ (rest);
      [props.x, props.y] = worldToHex(wx, wz);
      // An authored level may already contain the site as an editable placement.
      if (!restoring && game.currentAuthoredDocument && Object.values(game.state.entities).some((entity) =>
        entity.questId === def.id && entity.questSite === role && entity.x === props.x && entity.y === props.y)) continue;
      if (restoring) {
        if (!restoreAt && !installOnRestore) continue;
        const entities = Object.values(game.state.entities).filter((entity) => entity.questId === def.id);
        if (entities.some((entity) => entity.questSite === role)) continue;
        if (restoreAt) {
          const anchor = entities.find((entity) => entity.questSite === restoreAt);
          if (!anchor || anchor.open) continue;
          props.x = anchor.x;
          props.y = anchor.y;
        }
      }
      if (props.st) props.st = { ...props.st };
      const entity = props.kind === KIND.ENEMY ? makeEnemy(props.type, props.x, props.y, props.grp, props) : props;
      game.addEnt({ ...entity, questId: def.id, questSite: role });
    }
  }
}

export function questEncounter(level, id, state = null) {
  for (const def of questsFor(state)) {
    if (def.level !== level) continue;
    const encounter = def.encounters?.find((group) => group.id === id);
    if (encounter) return encounter;
  }
}

function questStatus(state, id) {
  const definition = questsFor(state).find((quest) => quest.id === id);
  const progress = state.quests?.[id];
  return definition && progress ? statusOf(definition, progress) : undefined;
}

function available(state, def) {
  return state.level === def.level && !state.quests?.[def.id] &&
    Object.entries(def.requires || {}).every(([id, status]) => questStatus(state, id) === status);
}

const CONDITIONS = new Map(Object.entries({
  stage: (nodes, { progress }) => nodes.includes(progress.node),
  flag: (name, { progress }) => progress.flags[name] ?? false,
  clue: (id, { progress }) => progress.clues?.includes(id) ?? false,
  visited: (id, { progress }) => progress.visited?.includes(id) ?? false,
  phase: (phase, { state }) => phaseOf(state) === phase,
  alerted: (group, { state }) => !!state.activated?.[group],
  cleared(groupId, { state }) {
    const group = Object.values(state.entities).filter((e) => e.kind === KIND.ENEMY && e.grp === groupId);
    return group.length > 0 && group.every((e) => e.dead);
  },
  siteDead: (role, { state, quest }) => someSite(state, quest, role, (site) => site.dead),
  siteOpen: (role, { state, quest }) => someSite(state, quest, role, (site) => site.open),
  partySize: (minimum, { state }) => Object.values(state.entities).filter((e) => e.kind === KIND.PLAYER && e.online).length >= minimum,
  inCombat: (value, { state }) => !!state.combat === value,
  questStatus: ([id, status], { state }) => questStatus(state, id) === status,
  minQuantity: (minimum, { event }) => event?.quantity != null && event.quantity >= minimum,
  item: ([id, minimum], { actor }) => actor && countItem(actor, id) >= minimum,
  equipped: ([slot, id], { actor }) => actor && actor.eq?.[slot]?.id === id,
  attribute: ([name, minimum], { actor }) => actor && (actor.attrs?.[name] ?? 0) >= minimum,
  actorLevel: (minimum, { actor }) => actor && actor.level >= minimum,
  hpFraction: (minimum, { actor }) => actor && actor.hp / actor.maxHp >= minimum,
  statusEffect: (id, { actor }) => actor && !!actor.st?.[id],
  class: (id, { actor }) => actor && actor.cls === id,
  recipeKnown: (id, { state }) => !!state.recipes?.includes(id),
  skillReady: (id, { actor }) => actor && !!actor.skills?.some((skill) => skill.id === id && skill.cd === 0),
  nearSite: ([role, radius], { state, quest, actor }) => actor && someSite(state, quest, role,
    (site) => !site.dead && dist(actor.x, actor.y, site.x, site.y) <= radius),
  weaponCoated(element, { actor }) {
    if (!actor) return;
    const coating = actor.eq?.weapon?.d;
    return !!coating && coating.coat === element && coating.ch > 0;
  },
  freeInventorySlots: (minimum, { actor }) => actor && MAX_SLOTS - actor.inv.length >= minimum,
  partyDowned: (minimum, { state }) =>
    Object.values(state.entities).filter((e) => e.kind === KIND.PLAYER && e.online && e.downed).length >= minimum,
  questElapsed: (minutes, { state, progress }) => state.time - progress.startedAt >= minutes,
  siteContents: ([role, item, minimum], { state, quest }) => someSite(state, quest, role,
    (site) => (site.items || []).reduce((count, stack) => count + (stack.id === item ? stack.q : 0), 0) >= minimum),
  eventField: ([field, value], { event }) => !!event?.data && Object.hasOwn(event.data, field) && event.data[field] === value,
}));

function matches(state, def, progress, edge, /** @type {{ actor?: any, event?: any }} */ { actor, event } = {}) {
  if (!edge.when?.length) return true;
  const context = { state, quest: def, progress, actor, event };
  let invalid = false;
  const check = (condition) => {
    if (condition && typeof condition === 'object') {
      const { is = true, ...selectors } = condition;
      const names = Object.keys(selectors);
      if (names.length === 1) {
        const [name] = names;
        const value = selectors[name];
        if (name === 'all' && Array.isArray(value)) return value.every(check) === is;
        if (name === 'any' && Array.isArray(value)) return value.some(check) === is;
        if (name === 'not') return !check(value) === is;
        const custom = def.conditions && Object.hasOwn(def.conditions, name) ? def.conditions[name] : undefined;
        const evaluate = CONDITIONS.get(name) || custom;
        if (typeof evaluate === 'function') return evaluate(value, context) === is;
      }
    }
    invalid = true;
    return false;
  };
  return edge.when.every(check) && !invalid;
}

const edgesOf = (def, progress) => [...(def.nodes[progress.node].edges || []), ...(def.edges || [])];
const pickEdge = (state, def, progress, on, target, context) => edgesOf(def, progress).find((edge) =>
  edge.on === on && edge.target === target && matches(state, def, progress, edge, context));

export function questOptions(state, actor, target) {
  if (!target.questId || !target.questSite || target.dead) return [];
  const def = questsFor(state).find((quest) => quest.id === target.questId);
  if (!def || def.level !== state.level) return [];
  const progress = state.quests?.[def.id];
  if (!progress) {
    return target.questSite === def.offer?.target && available(state, def)
      ? [{ id: ACTION_PREFIX + 'accept', label: def.offer.label }]
      : [];
  }
  if (!pending(def, progress)) return [];
  const options = new Map();
  for (const edge of edgesOf(def, progress)) {
    if (edge.target !== target.questSite || options.has(edge.on) || !matches(state, def, progress, edge, { actor })) continue;
    const [item, amount] = edge.cost || [], held = item ? countItem(actor, item) : 0;
    options.set(edge.on, edge.label ? { id: ACTION_PREFIX + edge.on, label: edge.label, ...(item && { cost: edge.cost }), ...(item && held < amount && { locked: `You have ${held}` }) } : null);
  }
  return [...options.values()].filter(Boolean);
}

export const isQuestAction = (opt) => typeof opt === 'string' && opt.startsWith(ACTION_PREFIX);

/** Does it and returns what came of it, see Outcome in dialogue.js, or null if it could not be done. */
export function performQuestAction(game, pid, actor, target, opt) {
  const state = game.state;
  if (state.combat) { game.tell(pid, 'Deal with the fight first.'); return null; }
  if (!questOptions(state, actor, target).some((option) => option.id === opt)) {
    game.tell(pid, 'That quest choice is no longer available.');
    return null;
  }
  const action = opt.slice(ACTION_PREFIX.length);
  const def = questsFor(state).find((quest) => quest.id === target.questId);
  if (action === 'accept') {
    const progress = state.quests[def.id] = { node: def.offer.to, flags: {}, history: [], startedAt: state.time };
    record(game, def, progress, def.offer.text);
    settle(game, def, progress, actor);
    return { text: def.offer.text, notes: goalNote(def, progress) };
  }
  const progress = state.quests[def.id], before = def.nodes[progress.node];
  const edge = pickEdge(state, def, progress, action, target.questSite, { actor });
  if (edge.cost && !takeItem(actor, .../** @type {[ItemId, number]} */ (edge.cost))) {
    const [item, amount] = edge.cost;
    game.tell(pid, `You need ${amount} ${ITEMS[item].n.toLowerCase()}.`);
    return null;
  }
  applyEdge(game, def, progress, edge, actor, target.name);
  settle(game, def, progress, actor);
  const gains = (edge.reward || []).map(([id, quantity]) => `${quantity} × ${ITEMS[id].n}`).join(', ');
  return { say: edge.say, text: edge.text, notes: [...(gains ? [`Received: ${gains}`] : []), ...(def.nodes[progress.node] === before ? [] : goalNote(def, progress))] };
}
const goalNote = (def, progress) => pending(def, progress) ? [`New objective: ${def.nodes[progress.node].objective}`] : [`Quest ${statusOf(def, progress)}: ${def.title}`];

/** What the quests offer to a talk, see Rules in dialogue.js. */
export const questTalk = {
  options: questOptions,
  perform: (game, actor, target, id) => performQuestAction(game, actor.pid, actor, target, id),
  holds(state, actor, target, conditions) {
    const def = questsFor(state).find((quest) => quest.id === target.questId) || {};
    return matches(state, def, state.quests?.[target.questId] || { node: 'none', flags: {} }, { when: conditions }, { actor });
  },
};

export function signalQuestEvent(game, on, target, /** @type {{ questId?: string, actor?: any, quantity?: number, data?: any }} */ { questId, actor, quantity, data } = {}) {
  const context = { actor, event: { type: on, target, quantity, data } };
  for (const def of questsFor(game.state)) {
    const progress = game.state.quests?.[def.id];
    if ((questId && questId !== def.id) || def.level !== game.state.level || !progress || !pending(def, progress)) continue;
    const edge = pickEdge(game.state, def, progress, on, target, context);
    if (!edge || (edge.cost && (!actor || !takeItem(actor, .../** @type {[ItemId, number]} */ (edge.cost))))) continue;
    applyEdge(game, def, progress, edge, actor);
    settle(game, def, progress, actor);
  }
}

export function visitQuestRegions(game, actor, fromX, fromY) {
  if (actor.kind !== KIND.PLAYER || actor.dead || actor.downed) return;
  for (const def of questsFor(game.state)) {
    const progress = game.state.quests?.[def.id];
    if (def.level !== game.state.level || !progress || !pending(def, progress)) continue;
    for (const { id, wx, wz, radius } of def.regions || []) {
      const [x, y] = worldToHex(wx, wz);
      if (dist(actor.x, actor.y, x, y) > radius || dist(fromX, fromY, x, y) <= radius) continue;
      const visited = progress.visited ||= [];
      if (!visited.includes(id)) visited.push(id);
      signalQuestEvent(game, EVENT.REGION_ENTERED, id, { questId: def.id, actor });
    }
  }
}

function settle(game, def, progress, actor) {
  const visited = new Set();
  while (pending(def, progress) && !visited.has(progress.node)) {
    visited.add(progress.node);
    const edge = pickEdge(game.state, def, progress, EVENT.ENTER, undefined, { actor });
    if (!edge || (edge.cost && (!actor || !takeItem(actor, .../** @type {[ItemId, number]} */ (edge.cost))))) return;
    applyEdge(game, def, progress, edge, actor);
  }
}

function applyEdge(game, def, progress, edge, actor, speaker) {
  if (edge.to) progress.node = edge.to;
  if (edge.set) Object.assign(progress.flags, edge.set);
  if (edge.clue) {
    const clues = progress.clues ||= [];
    if (!clues.includes(edge.clue)) clues.push(edge.clue);
  }
  if (edge.open || edge.despawn || edge.aggro) {
    for (const entity of Object.values(game.state.entities)) {
      if (entity.questId === def.id) {
        if (edge.open?.includes(entity.questSite)) entity.open = true;
        if (edge.despawn?.includes(entity.questSite)) game.removeEnt(entity.id);
      }
      if (edge.aggro && entity.grp === edge.aggro) game.aggro(entity);
    }
  }
  if (actor && edge.reward) {
    for (const [id, quantity] of edge.reward) {
      const overflow = addItem(actor, id, quantity);
      if (overflow) game.dropItems(actor.x, actor.y, [{ id, q: overflow }]);
    }
  }
  if (edge.text) record(game, def, progress, edge.text);
  if (edge.say) record(game, def, progress, speaker ? `${speaker}: “${edge.say}”` : edge.say);
}

function record(game, def, progress, text) {
  if (!text) return;
  progress.history.push(text);
  game.log(`${def.title} — ${text}`, statusOf(def, progress) === QUEST_STATUS.FAILED ? TONE.BAD : TONE.GOOD);
}

export function questJournal(state) {
  return questsFor(state).flatMap((def) => {
    const progress = state.quests?.[def.id];
    if (!progress) return def.offer && available(state, def)
      ? [{ id: def.id, title: def.title, status: QUEST_STATUS.AVAILABLE, objective: def.offer.objective, hint: def.offer.hint,
        markers: [def.offer.target], history: [] }]
      : [];
    const node = def.nodes[progress.node];
    const markers = def.level === state.level ? (node.markers || []).flatMap((marker) => {
      if (typeof marker === 'string') return [marker];
      return matches(state, def, progress, marker) ? [marker.target] : [];
    }) : [];
    return [{ id: def.id, title: def.title, status: statusOf(def, progress), objective: node.objective,
      hint: node.hint, pendingHandoff: !!node.handoff, markers, history: progress.history }];
  });
}

export function questMarkers(state) {
  const visible = new Map(questJournal(state).map(({ id, markers }) => [id, new Set(markers)]));
  return Object.values(state.entities).filter((entity) =>
    !entity.dead && visible.get(entity.questId)?.has(entity.questSite));
}
