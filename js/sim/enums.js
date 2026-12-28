// The names that the rules share among themselves. As in data/enums.js, a member is called like its value. Names that the rows of
// js/data use too are there. This file imports nothing, so that every module of the simulation can use it.

// ---- the world
/** What lies on the ground: the rows of SURF in rules.js, and the crust on lava. */
export const SURFACE = Object.freeze({
  water: 'water', blood: 'blood', oil: 'oil', poison: 'poison', fire: 'fire', ice: 'ice', steam: 'steam', smoke: 'smoke', crust: 'crust',
});
/** What became of the ground itself: the rows of GROUND in rules.js. */
export const GROUND_ID = Object.freeze({
  crater: 'crater', snow: 'snow', rime: 'rime', scorch: 'scorch', mud: 'mud', vines: 'vines', resin: 'resin', gas: 'gas',
});
/** The time of day, see phaseOf() in light.js. */
export const PHASE = Object.freeze({ dawn: 'dawn', day: 'day', dusk: 'dusk', night: 'night' });
/** What sets off a trap: the end of its item, such as trap_oil. */
export const TRAP = Object.freeze({ powder: 'powder', frost: 'frost', oil: 'oil' });

// ---- abilities
/** Whom a skill is aimed at. */
export const AIM = Object.freeze({ self: 'self', enemy: 'enemy', ally: 'ally', tile: 'tile' });
/** How an attack reaches its target, for the chance to hit. */
export const ATTACK = Object.freeze({ melee: 'melee', ranged: 'ranged', spell: 'spell' });
/** When a surface acts on a creature: as it steps there, or as its turn begins. */
export const WHEN = Object.freeze({ enter: 'enter', turn: 'turn' });
/** How well the computer plays a side. */
export const BRAIN = Object.freeze({ smart: 'smart', basic: 'basic' });

// ---- what the players see
/** The kinds of effects: the handlers of render/fx.js, and cast and impact for the stages of an ability. */
export const FX = Object.freeze({
  banner: 'banner', bolt: 'bolt', boom: 'boom', cast: 'cast', chips: 'chips', craft: 'craft', debris: 'debris', flare: 'flare', float: 'float',
  hit: 'hit', impact: 'impact', levelup: 'levelup', ping: 'ping', puff: 'puff', react: 'react', shake: 'shake', throw: 'throw', zap: 'zap',
});
/** What an element does where it lands: with the element the key of REACTIONS in render/catalog.js. */
export const REACTION = Object.freeze({
  blow: 'blow', freeze: 'freeze', grow: 'grow', ignite: 'ignite', melt: 'melt', shatter: 'shatter', shock: 'shock', smother: 'smother', steam: 'steam', wash: 'wash',
});
/** The colour of a line in the log: the classes under #log in css/style.css. */
export const TONE = Object.freeze({
  good: 'good', bad: 'bad', sys: 'sys', fire: 'fire', frost: 'frost', shock: 'shock', skill: 'skill', craft: 'craft', chat: 'chat',
});

// ---- what the players do
/** What a player can send, see handleAction() in game.js. */
export const ACTION = Object.freeze({
  chat: 'chat', allocate: 'allocate', learnTelekinesis: 'learnTelekinesis', swap: 'swap', ping: 'ping', move: 'move', jump: 'jump',
  pushObject: 'pushObject', dragObject: 'dragObject', throwObject: 'throwObject', attack: 'attack', skill: 'skill', throw: 'throw', use: 'use',
  apply: 'apply', interact: 'interact', combine: 'combine', craft: 'craft', equip: 'equip', unequip: 'unequip', drop: 'drop', take: 'take',
  give: 'give', buy: 'buy', sell: 'sell', endTurn: 'endTurn', stop: 'stop',
});
/** What can be done with a thing or a creature by hand, see defaultOptions() in interact.js. */
export const OPTION = Object.freeze({
  attack: 'attack', craft: 'craft', gather: 'gather', gather_glass: 'gather_glass', locked: 'locked', open: 'open', open_gate: 'open_gate',
  repair: 'repair', rest: 'rest', smash: 'smash', trade: 'trade', travel: 'travel',
});

// ---- building the world
/** The outlines that walls are built along, see buildWalls() in worldgen.js. */
export const FORM = Object.freeze({ house: 'house', rect: 'rect', ring: 'ring' });
