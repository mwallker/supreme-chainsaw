// The trees that stand in the simulation: `data/levels.js` says which kind grows where, and the record of a tree whether it is alive, on
// fire, burnt down or felled. The renderer draws them from these answers (render/models/woods.js), and the rules know from them where shade falls.
import { LEVELS } from '../data/levels.js';
import { OBJECT } from '../data/objects.js';
import { T } from '../data/tiles.js';
import { WOOD } from '../data/enums.js';
import { treePlan } from '../blueprints/tree.js';
import { hash } from '../rng.js';
import { entPos } from './hex.js';

/** How far a tree has burnt down in each state that shows one. A stump shows none, but may grow back. */
export const BURNT = { tree: 0, burning_tree: 0.2, burnt_tree: 1 };
export const isTree = (type) => type in BURNT || type === OBJECT.STUMP;
const SEEDS = 2; // different trees for each entry of a mix. Those of one plan share their meshes
const GROUND = { [T.FOREST]: WOOD.FOREST, [T.GRASS]: WOOD.MEADOW, [T.ASH]: WOOD.ASH };

/**
 * Which tree a record is: the options of its plan, with `scale` and `yaw`. The same record always gives the same tree. `woods` are those
 * of the level; one without any takes those of the first that has some.
 */
export function treeOf(e, woods, ground) {
  const roll = (k) => hash(e.x, e.y, 200 + k), yaw = roll(0) * Math.PI * 2;
  if (e.look) return { yaw, scale: 1, seed: 1 + Math.floor(roll(1) * 1000), ...e.look };
  const own = woods || LEVELS.find((l) => l.woods).woods, { mix, scale: [least, most] } = own[GROUND[ground]] || own.other || Object.values(own)[0];
  let left = roll(2) * mix.reduce((n, m) => n + m.share, 0);
  const { share, ...options } = mix.find((m) => (left -= m.share) < 0) || mix.at(-1);
  return { ...options, seed: 1 + Math.floor(roll(1) * SEEDS), yaw, scale: least + (most - least) * roll(3) };
}

const plans = new Map();
/** The plan of a tree in a state, one of the keys of BURNT. The same options give the same plan. */
function planOf(options, biome, type) {
  const key = JSON.stringify([biome, type, options]);
  if (!plans.has(key)) plans.set(key, treePlan({ ...options, biome, burnt: BURNT[type] }));
  return plans.get(key);
}
/** The tree of a record as { x, z, yaw, scale, tint, plan(type) }, with a plan for each state. `biome` is that of the level if none is named. */
export function standingTree(state, map, e, biome) {
  const level = state.editorLevelDefinition || LEVELS[state.level ?? 0], { scale, yaw, tint, ...options } = treeOf(e, level?.woods, map.tile(e.x, e.y)), [x, z] = entPos(e);
  return { x, z, yaw: e.yaw ?? yaw, scale, tint, plan: (type) => planOf(options, biome || level?.biome, type) };
}
