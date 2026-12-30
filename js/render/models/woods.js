// The trees that stand in the simulation (sim/trees.js), drawn with the generated ones. Every tree is grown in all of these states at once, so that a change only
// shows another one of them.
import { KIND } from '../../data/enums.js';
import { entPos } from '../../sim/hex.js';
import { BURNT, isTree, standingTree } from '../../sim/trees.js';
import { FOREST } from '../detail.js';
import { isReady } from '../status.js';
import { createTrees } from './world-models.js';

export { isTree };
const STATES = Object.keys(BURNT);
const CLEAR = .4; // units around the line of sight where crowns are seen through: the width of whoever stands there, and no trees to the sides

const stores = new WeakMap();
const storeOf = (r) => { if (!stores.has(r)) stores.set(r, { wood: null, coming: null, key: null, map: null, ready: Promise.resolve(true) }); return stores.get(r); };
/** The tree of a record in this renderer: its place in the world and its `plans`, one for each state. */
function standing(r, e) {
  const { plan, ...place } = standingTree(r.view.state, r.view.map, e, r.scenery?.biome?.id);
  return { ...place, plans: STATES.map(plan) };
}
/** How high the tree of a record is and how thick its trunk, in units. */
export function treeSize(r, e) {
  const { plans: [{ high, thick }], scale } = standing(r, e);
  return { high: high * scale, thick: thick * scale };
}

/** Brings the woods in line with the records. New trees stand after a moment, and those before them stay until then. Returns a promise for that. */
export function syncWoods(r, records) {
  const own = storeOf(r), { map } = r.view, trees = records.filter((e) => e.kind === KIND.OBJECT && isTree(e.type)), kept = own.coming || own.wood;
  const key = JSON.stringify([r.scenery?.biome?.id, r.view.state.level, trees.map((e) => [e.id, ...entPos(e), e.look])]);
  if (own.map !== map) { own.wood?.remove(); own.wood = null; }
  if (own.map !== map || own.key !== key || kept?.gone) {
    own.coming?.remove();
    own.coming = null; own.key = key; own.map = map;
    if (!trees.length) { own.wood?.remove(); own.wood = null; own.ready = Promise.resolve(true); return own.ready; }
    const next = own.coming = createTrees(r, trees.flatMap((e) => { const { plans, ...place } = standing(r, e); return plans.map((plan) => ({ ...place, plan })); }), { clear: CLEAR, levels: FOREST });
    own.ready = next.ready.then((stands) => { if (stands && own.coming === next) { own.wood?.remove(); own.wood = next; own.coming = null; } return stands; });
  }
  const now = own.coming || own.wood;
  let changed = false;
  if (now) trees.forEach((e, i) => STATES.forEach((type, k) => { if (now.model.show(i * STATES.length + k, e.type === type && isReady(`object:${type}`))) changed = true; }));
  if (changed) { r.gl.shadowMap.needsUpdate = true; r.skyShade?.touch(); r.sunShade?.touch(); }
  return own.ready;
}
