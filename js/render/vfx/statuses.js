// How creatures and objects look with a status: the table the renderer dispatches through. Each status is a module in ./status/ with two looks,
// `a` and `b`, that change the surface of the body by a shader and add particles; ./status/bodies.js draws them and describes what a look is made of.
// The order is that of the shader: what comes later lies over what comes before.
import { STATUS_ID } from '../../data/enums.js';
import nightsight from './status/nightsight.js';
import resolute from './status/resolute.js';
import poisoned from './status/poisoned.js';
import corroded from './status/corroded.js';
import singed from './status/singed.js';
import burning from './status/burning.js';
import stunned from './status/stunned.js';
import rooted from './status/rooted.js';
import mired from './status/mired.js';
import slippery from './status/slippery.js';
import oiled from './status/oiled.js';
import wet from './status/wet.js';
import chilled from './status/chilled.js';
import blinded from './status/blinded.js';
import statics from './status/static.js';
import shocked from './status/shocked.js';
import frozen from './status/frozen.js';

/** status → its looks. `level` says how strong it is, for those that build up. */
export const STATUSES = {
  nightsight, resolute, poisoned, corroded: { ...corroded, level: (e) => e.st?.corroded }, singed, burning, stunned, rooted, mired, slippery, oiled, wet, chilled, blinded,
  static: { ...statics, level: (e) => e.sta }, shocked, frozen,
};
/** Anything else gets a pink gem. */
export const STATUS_HANDLED = Object.keys(STATUSES);

// The look that the owner chose of the two, where it is not `a`. The game, the catalog and the playground all show that one.
// A creature or an object can ask for one of its own with `looks: { frozen: 'a' }`.
const CHOSEN = { frozen: 'b', wet: 'b', shocked: 'b', poisoned: 'b', corroded: 'b', mired: 'b', slippery: 'b' };
export const lookOf = (e, id) => e.looks?.[id] || CHOSEN[id] || 'a';
/** What the look of a status is called. */
export const nameOf = (id) => STATUSES[id][lookOf({}, id)].name;

/** How far those go that build up. The third charge of static goes off at once. */
export const STACKS = { corroded: 3, static: 2 };

/** Gives a creature a status to look at, in one of its looks. */
export function wear(e, id, look, stacks = 2) {
  (e.st ||= {})[id] = stacks;
  if (id === STATUS_ID.STATIC) e.sta = stacks;
  if (look) (e.looks ||= {})[id] = look;
  return e;
}
