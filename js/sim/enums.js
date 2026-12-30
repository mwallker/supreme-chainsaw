// The names that the rules share among themselves. As in data/enums.js, a member is called like its value, in upper case. Names that the rows of
// js/data use too are there. This file imports nothing, so that every module of the simulation can use it.

// ---- the world
/** What lies on the ground: the rows of SURF in rules.js. */
export const SURFACE = Object.freeze({
  WATER: 'water', BLOOD: 'blood', OIL: 'oil', POISON: 'poison', FIRE: 'fire', ICE: 'ice', STEAM: 'steam', SMOKE: 'smoke', CRUST: 'crust',
});
/** What became of the ground itself: the rows of GROUND in rules.js. */
export const GROUND_ID = Object.freeze({
  CRATER: 'crater', SNOW: 'snow', RIME: 'rime', SCORCH: 'scorch', MUD: 'mud', VINES: 'vines', RESIN: 'resin', GAS: 'gas',
});
/** The time of day, see phaseOf() in light.js. */
export const PHASE = Object.freeze({ DAWN: 'dawn', DAY: 'day', DUSK: 'dusk', NIGHT: 'night' });
/** What sets off a trap: the end of its item, such as trap_oil. */
export const TRAP = Object.freeze({ POWDER: 'powder', FROST: 'frost', OIL: 'oil' });

// ---- abilities
/** Whom a skill is aimed at. */
export const AIM = Object.freeze({ SELF: 'self', ENEMY: 'enemy', ALLY: 'ally', TILE: 'tile' });
/** How an attack reaches its target, for the chance to hit. */
export const ATTACK = Object.freeze({ MELEE: 'melee', RANGED: 'ranged', SPELL: 'spell' });
/** When a surface acts on a creature: as it steps there, or as its turn begins. */
export const WHEN = Object.freeze({ ENTER: 'enter', TURN: 'turn' });
/** How well the computer plays a side. */
export const BRAIN = Object.freeze({ SMART: 'smart', BASIC: 'basic' });

// ---- what the players see
/** The kinds of effects: the handlers of render/fx.js, and cast and impact for the stages of an
 * ability. The rules use some of them, the library in render/effects.js the others. */
export const FX = Object.freeze({
  BANNER: 'banner', BEAM: 'beam', BOLT: 'bolt', BOOM: 'boom', CAST: 'cast', CHIPS: 'chips', CRAFT: 'craft', DEBRIS: 'debris',
  FLARE: 'flare', FLOAT: 'float', HIT: 'hit', IMPACT: 'impact', LEVELUP: 'levelup', PING: 'ping', PROJ: 'proj', PUFF: 'puff', RAIN: 'rain',
  REACT: 'react', SHAKE: 'shake', SPLASH: 'splash', SWING: 'swing', THROW: 'throw', ZAP: 'zap',
});
/** What an element does where it lands: with the element the key of REACTIONS in render/catalog.js. */
export const REACTION = Object.freeze({
  BLOW: 'blow', FREEZE: 'freeze', GROW: 'grow', IGNITE: 'ignite', MELT: 'melt', SHATTER: 'shatter', SHOCK: 'shock', SMOTHER: 'smother',
  STEAM: 'steam', WASH: 'wash',
});
/** The colour of a line in the log: the classes under #log in css/style.css. */
export const TONE = Object.freeze({
  GOOD: 'good', BAD: 'bad', SYS: 'sys', FIRE: 'fire', FROST: 'frost', SHOCK: 'shock', SKILL: 'skill', CRAFT: 'craft', CHAT: 'chat',
});

// ---- what the players do
/** What a player can send, see handleAction() in game.js. */
export const ACTION = Object.freeze({
  CHAT: 'chat', ALLOCATE: 'allocate', LEARN_TELEKINESIS: 'learnTelekinesis', SWAP: 'swap', PING: 'ping', MOVE: 'move', JUMP: 'jump',
  PUSH_OBJECT: 'pushObject', DRAG_OBJECT: 'dragObject', THROW_OBJECT: 'throwObject', ATTACK: 'attack', SKILL: 'skill', THROW: 'throw', USE: 'use',
  APPLY: 'apply', INTERACT: 'interact', COMBINE: 'combine', CRAFT: 'craft', EQUIP: 'equip', UNEQUIP: 'unequip', DROP: 'drop', TAKE: 'take',
  GIVE: 'give', BUY: 'buy', SELL: 'sell', END_TURN: 'endTurn', STOP: 'stop', TALK: 'talk',
});
/** What a player does in a talk (`op` of a TALK action), see dialogue.js. */
export const TALK = Object.freeze({ SAY: 'say', VOTE: 'vote', LISTEN: 'listen', ASK: 'ask', LEAVE: 'leave' });
/** What can be done with a thing or a creature by hand, see defaultOptions() in interact.js. */
export const OPTION = Object.freeze({
  ATTACK: 'attack', CRAFT: 'craft', GATHER: 'gather', GATHER_GLASS: 'gather_glass', LOCKED: 'locked', OPEN: 'open', OPEN_GATE: 'open_gate',
  REPAIR: 'repair', REST: 'rest', SMASH: 'smash', TALK: 'talk', TRADE: 'trade', TRAVEL: 'travel',
});

// ---- building the world
/** The outlines that walls are built along, see buildWalls() in worldgen.js. */
export const FORM = Object.freeze({ HOUSE: 'house', RECT: 'rect', RING: 'ring' });
