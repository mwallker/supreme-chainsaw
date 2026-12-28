// The trees that stand in the simulation, drawn with the generated ones: `data/scenery.js` says which kind grows where, and the record of
// a tree whether it is alive, on fire, burnt down or felled. Every tree is grown in all of these states at once, so that a change only
// shows another one of them.
import { KIND, WOOD } from '../../data/enums.js';
import { OBJECT } from '../../data/objects.js';
import { SCENERY } from '../../data/scenery.js';
import { LEVELS } from '../../data/levels.js';
import { T } from '../../data/tiles.js';
import { hash } from '../../rng.js';
import { entPos } from '../../sim/hex.js';
import { FOREST } from '../detail.js';
import { isReady } from '../status.js';
import { treePlan } from '../trees/plan.js';
import { createTrees } from './world-models.js';

/** How far a tree has burnt down in each state that shows one. A stump shows none, but may grow back. */
const BURNT = { tree: 0, burning_tree: 0.2, burnt_tree: 1 }, STATES = Object.keys(BURNT);
export const isTree = (type) => type in BURNT || type === OBJECT.STUMP;
const CLEAR = .4; // units around the line of sight where crowns are seen through: the width of whoever stands there, and no trees to the sides
const MOONLIT = 0.5; // the share of the trees that cast no shadow at night. Under real crowns it would be too dark to fight
const SEEDS = 2; // different trees for each entry of a mix. Those of one plan share their meshes
const GROUND = { [T.FOREST]: WOOD.FOREST, [T.GRASS]: WOOD.MEADOW, [T.ASH]: WOOD.ASH };

/** Which tree a record is: the options of its plan, with `scale` and `yaw`. The same record always gives the same tree. */
export function treeOf(e, level, ground) {
  const roll = (k) => hash(e.x, e.y, 200 + k), yaw = roll(0) * Math.PI * 2;
  if (e.look) return { yaw, scale: 1, seed: 1 + Math.floor(roll(1) * 1000), ...e.look };
  const woods = SCENERY[level]?.woods || SCENERY.greenwood.woods, { mix, scale: [least, most] } = woods[GROUND[ground]] || woods.other || Object.values(woods)[0];
  let left = roll(2) * mix.reduce((n, m) => n + m.share, 0);
  const { share, ...options } = mix.find((m) => (left -= m.share) < 0) || mix.at(-1);
  return { ...options, seed: 1 + Math.floor(roll(1) * SEEDS), yaw, scale: least + (most - least) * roll(3) };
}

const stores = new WeakMap();
const storeOf = (r) => { if (!stores.has(r)) stores.set(r, { plans: new Map(), wood: null, coming: null, key: null, map: null, ready: Promise.resolve(true) }); return stores.get(r); };
/** The tree of a record in this renderer: its place in the world and its `plans`, one for each state. */
function standing(r, e) {
  const { state, map } = r.view, level = LEVELS[state.level ?? 0]?.id, { scale, yaw, tint, ...options } = treeOf(e, level, map.tile(e.x, e.y));
  const biome = r.scenery?.biome?.id || level, { plans } = storeOf(r), key = JSON.stringify([biome, options]), [x, z] = entPos(e);
  if (!plans.has(key)) plans.set(key, STATES.map((type) => treePlan({ ...options, biome, burnt: BURNT[type] })));
  return { x, z, yaw: e.yaw ?? yaw, scale, tint, plans: plans.get(key) };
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
    const next = own.coming = createTrees(r, trees.flatMap((e) => { const { plans, ...place } = standing(r, e); return plans.map((plan) => ({ ...place, plan })); }), { clear: CLEAR, levels: FOREST, moonlit: MOONLIT });
    own.ready = next.ready.then((stands) => { if (stands && own.coming === next) { own.wood?.remove(); own.wood = next; own.coming = null; } return stands; });
  }
  const now = own.coming || own.wood;
  let changed = false;
  if (now) trees.forEach((e, i) => STATES.forEach((type, k) => { if (now.model.show(i * STATES.length + k, e.type === type && isReady(`object:${type}`))) changed = true; }));
  if (changed) r.gl.shadowMap.needsUpdate = true;
  return own.ready;
}
