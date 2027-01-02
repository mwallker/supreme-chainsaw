// The plan of a gatehouse: a deep block with the gate passage through it under an arch and battlements on top, two towers that stand
// out before its front on both sides of the passage, and maybe the curtain wall running on from them. Pure data from a seed, with no
// rendering; render/masonry/build.js draws it. Local space as in blueprints/masonry.js: units of 1.5 m, +z towards the field, y up.
import { AUTO, CROWN, MASONRY } from '../data/enums.js';
import { real } from '../data/scale.js';
import { mulberry32 } from '../rng.js';
import { COURSE, archRise } from './stonework.js';
import { TOWER, towerPlan, towerReach } from './tower.js';

export const GATE = Object.freeze({
  passage: { wide: { low: real(3), high: real(4.2) }, spring: { low: real(3.4), high: real(4.6) } },  // a cart and its load pass
  deep: { low: real(6), high: real(9) },
  high: { low: real(9), high: real(13) },          // the block, to its walk
  above: { low: real(3), high: real(7) },          // how much higher the towers stand
  radius: { low: real(3), high: real(4.2) },
  out: .4,                                         // how far the towers stand out before the front, in radii
  // How far the curtain runs on beyond the towers, how thick it is, and how much lower than the block.
  curtain: { long: { low: real(8), high: real(16) }, thick: real(2.4), lower: { low: real(1.5), high: real(3) } },
  ring: real(.5), hood: real(.2),
});

const onCourse = (y) => Math.round(y / COURSE) * COURSE;

/**
 * A gatehouse: `shape` and `crown` are those of its towers (TOWER_SHAPE, CROWN or auto), `height` the share of the usual one. The
 * plan has the block, its passage, the two towers with where they stand, and the curtains.
 */
export function gatePlan({ seed = 1, shape = AUTO, crown = AUTO, height = 1, merlons = false }) {
  const G = GATE, rand = mulberry32((seed ^ 0x3c6ef372) >>> 0), draw = ({ low, high }) => low + (high - low) * rand();
  const wide = draw(G.passage.wide), spring = draw(G.passage.spring) * Math.sqrt(height), lean = rand() < .5 ? 0 : .2, deep = draw(G.deep);
  const high = onCourse(Math.max(spring + archRise(wide, lean) + G.ring + real(2.5), draw(G.high) * height)), radius = draw(G.radius);
  const storeys = Math.max(3, Math.ceil((high + draw(G.above)) / TOWER.storey)), curtains = rand() < .7, long = draw(G.curtain.long), lower = draw(G.curtain.lower);
  // The towers keep clear of the arch and its hood, and the block reaches to their middles.
  const x = wide / 2 + G.ring + G.hood + radius + real(.4), z = deep / 2 - radius * (1 - G.out);
  const tower = towerPlan({ seed, shape, crown: crown === AUTO ? (rand() < .6 ? CROWN.BATTLEMENT : CROWN.SPIRE) : crown, flank: { radius, storeys }, merlons });
  const passage = { mid: 0, wide, sill: 0, spring, rise: archRise(wide, lean), lean };
  const curtain = curtains ? { from: x, to: x + radius + long, high: onCourse(high - lower), thick: G.curtain.thick } : null;
  const walls = [[-x, 0, -wide / 2, 0, high, deep], [wide / 2, 0, x, 0, high, deep]];
  for (const side of [-1, 1]) {
    for (const [ax, az, bx, bz, h, t] of tower.walls) walls.push([side * x + ax, z + az, side * x + bx, z + bz, h, t]);
    if (curtain) walls.push([side * curtain.from, 0, side * curtain.to, 0, curtain.high, curtain.thick]);
  }
  return { kind: MASONRY.GATE, seed, high, deep, x, z, passage, tower, curtain, merlons, sizes: G, thick: deep, walls };
}

/** How far a gatehouse reaches from its middle, for the ground that it takes. */
export function gateReach(plan) {
  const t = towerReach(plan.tower), out = TOWER.parapet.out;
  return { x: Math.max(plan.x + t.x, (plan.curtain?.to || 0) + out), z0: Math.min(-plan.deep / 2 - out, plan.z + t.z0), z1: Math.max(plan.deep / 2 + out, plan.z + t.z1) };
}
