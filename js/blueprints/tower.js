// The plan of a tower of dressed stone, as the bell towers and the towers of castles: pure data from a seed, with no rendering.
// render/masonry/build.js draws it. Local space as in blueprints/masonry.js: units of 1.5 m, +z towards its front, y up from the ground.
//
// A tower is a prism of flat faces, the same for all its shapes: four for a square one, eight for an octagon, and sixteen for a round
// one, whose faces lie on a circle. Each face is a line [angle of its way out, distance from the middle]; the corners are where the
// lines of two faces meet, so that a stage set back is the same faces moved in. A face with openings is flat; on a round tower it is
// twice as wide as the narrow faces between, so that an arch fits on it.
import { AUTO, CROWN, DOME_FORM, MASONRY, TOWER_SHAPE } from '../data/enums.js';
import { real } from '../data/scale.js';
import { mulberry32 } from '../rng.js';
import { archRise } from './stonework.js';

export const TOWER = Object.freeze({
  radius: { low: real(3.4), high: real(5.2) },   // from the middle to the front face at the foot, a tower of 7 to 10 m across
  high: { low: real(17), high: real(30) },       // to the top of its walls, below the crown
  storey: real(5),
  thick: real(1.4),                              // of the wall at the top stage; lower stages are thicker by their set-backs
  setback: { low: real(.3), high: real(.55) },
  plinth: { high: real(.9), out: real(.25) },
  string: { high: real(.25), out: real(.15) },
  cornice: { high: real(.4), out: real(.3) },
  ring: real(.35), hood: real(.15),
  door: { wide: real(1.3), spring: real(2.3) },
  window: { wide: real(.7), sill: real(1.4), spring: real(3.3) },  // a lancet, from the floor of its storey
  slit: { wide: real(.32), sill: real(1.6), spring: real(3.4) },   // an arrow slit, in the towers of a gate
  belfry: { wide: real(1.5), sill: real(.9), spring: real(2.5) },
  parapet: { out: real(.45), thick: real(.5), high: real(1.1), merlon: real(.9), tooth: real(1.1), gap: real(.7), corbel: real(.6) },
  spire: { low: 2.1, high: 3.4 },                // its height, in radii of the face it stands on
  dome: { low: .85, high: 1.35 },                // the same for a round dome; a bell rises a third higher
  eaves: real(.2),
});

/** How a face of a tower turns, and where its corners are: [x, z] of the points where `sides`, lines [angle, distance], meet. */
export function corners(sides) {
  return sides.map((_, i) => {
    const [a1, d1] = sides[(i - 1 + sides.length) % sides.length], [a2, d2] = sides[i];
    const c1 = Math.cos(a1), s1 = Math.sin(a1), c2 = Math.cos(a2), s2 = Math.sin(a2), det = c1 * s2 - s1 * c2;
    return [(d1 * s2 - d2 * s1) / det, (c1 * d2 - c2 * d1) / det];
  });
}
/** The same faces moved out by `by`, or in where it is less than nothing. */
export const grown = (sides, by) => sides.map(([a, d]) => [a, d + by]);

/** The faces of a tower of `shape` that stands `radius` from its middle to the front, from the front round to its left. */
function facesOf(shape, radius) {
  const turns = [];
  if (shape === TOWER_SHAPE.ROUND) {
    // Eight wide faces, which may have openings, and eight narrow ones between; the corners all lie on a circle.
    const r = radius / Math.cos(Math.PI / 12);
    for (let k = 0; k < 8; k++) { turns.push([Math.PI / 2 - k * Math.PI / 4, r * Math.cos(Math.PI / 12), true]); turns.push([Math.PI / 2 - (k + .5) * Math.PI / 4, r * Math.cos(Math.PI / 24), false]); }
    return turns;
  }
  const n = shape === TOWER_SHAPE.SQUARE ? 4 : 8;
  for (let k = 0; k < n; k++) turns.push([Math.PI / 2 - k * 2 * Math.PI / n, radius, true]);
  return turns;
}

/** How long each face of `sides` is. */
export const lengths = (sides) => { const c = corners(sides); return c.map((p, i) => { const q = c[(i + 1) % c.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]); }); };

/**
 * A tower: `shape` (TOWER_SHAPE or auto), `crown` (CROWN or auto) and `height`, the share of the usual one. The plan has its stages
 * from the foot up, each with its faces as [angle, distance], the faces of the inside, the openings of every face, and its crown.
 * `form` is the outline of a dome (DOME_FORM or auto).
 * `merlons` puts teeth on the parapet of battlements; without them it is flat under its coping.
 * `flank` makes it a tower beside a gate (blueprints/gate.js), of that `radius` and `storeys`: it has no door and no belfry, and arrow slits.
 */
export function towerPlan({ seed = 1, shape: wanted = AUTO, crown: ending = AUTO, height = 1, flank = null, merlons = false, form: outline = AUTO }) {
  const T = TOWER, rand = mulberry32((seed ^ 0x7a3d1c55) >>> 0), draw = (low, high) => low + (high - low) * rand();
  const shape = wanted === AUTO ? [TOWER_SHAPE.SQUARE, TOWER_SHAPE.OCTAGON, TOWER_SHAPE.ROUND][Math.floor(rand() * 3)] : wanted;
  const pick = rand(), crown = ending === AUTO ? (pick < .4 ? CROWN.SPIRE : pick < .72 ? CROWN.BATTLEMENT : CROWN.DOME) : ending;
  const own = draw(T.radius.low, T.radius.high), tall = Math.max(3, Math.round(draw(T.high.low, T.high.high) * height / T.storey));
  const radius = flank ? flank.radius : own, storeys = flank ? flank.storeys : tall, gone = rand() < .65, many = 1 + Math.floor(rand() * 3);
  const high = storeys * T.storey, belfry = !flank && gone, stages = flank ? Math.min(2, many) : many, back = draw(T.setback.low, T.setback.high);
  const inner = rand() < .45, rise = draw(T.spire.low, T.spire.high), spire = crown === CROWN.SPIRE || (crown === CROWN.BATTLEMENT && inner) ? rise : crown === CROWN.DOME ? T.dome.low + (T.dome.high - T.dome.low) * (rise - T.spire.low) / (T.spire.high - T.spire.low) : 0;
  const pattern = Math.floor(rand() * 3), turn = Math.floor(rand() * 8);
  // The outline of a dome, from a stream of its own so that the towers keep the rest.
  const drawn = mulberry32((seed ^ 0x6c8e9cf5) >>> 0)() < .55 ? DOME_FORM.BELL : DOME_FORM.ROUND, form = outline === AUTO ? drawn : outline;
  // Stages: the lower ones are wider by a set-back each, and every stage begins at the floor of a storey.
  const base = facesOf(shape, radius), cuts = [0];
  for (let k = 1; k < stages; k++) cuts.push(Math.max(cuts[k - 1] + 1, Math.round(storeys * k / stages)));
  const list = cuts.filter((c) => c < storeys).map((from, k, all) => ({ y0: from * T.storey, y1: (all[k + 1] ?? storeys) * T.storey, sides: grown(base, (all.length - 1 - k) * back) }));
  const inside = grown(base, -T.thick), wide = base.map(([, , w]) => w), long = lengths(base);
  // Openings stand on the wide faces, by their number among them: 0 is the front.
  const open = base.map((_, i) => i).filter((i) => wide[i]), lean = rand() < .5 ? 0 : .12, openings = [];
  const fit = (want, i) => Math.min(want, long[i] - 2 * (T.ring + T.hood) - real(.3));
  const arch = (i, wanted, floor, sill, spring, type) => { const w = fit(wanted, i); openings.push({ side: i, type, mid: 0, wide: w, sill: floor + sill, spring: floor + spring, rise: archRise(w, lean), lean }); };
  if (!flank) arch(0, T.door.wide, 0, 0, T.door.spring, 'door');
  const m = open.length, last = belfry ? storeys - 1 : storeys, light = flank ? T.slit : T.window;
  for (let s = 1; s < last; s++) {
    // A spiral of single windows, as the stair inside climbs; pairs on opposite faces that change their axis; or rows over the door and behind.
    const picks = pattern === 0 ? [(turn + s * (m === 4 ? 1 : 3)) % m] : pattern === 1 ? [(s + turn) % (m / 2), (s + turn) % (m / 2) + m / 2] : [0, m / 2];
    for (const k of picks) arch(open[k], light.wide, s * T.storey, light.sill, light.spring, 'window');
  }
  // The belfry has an opening on every wide face; an octagon on every other one.
  if (belfry) for (const [k, i] of open.entries()) if (shape !== TOWER_SHAPE.OCTAGON || k % 2 === 0) arch(i, T.belfry.wide, (storeys - 1) * T.storey, T.belfry.sill, T.belfry.spring, 'belfry');
  const walls = [];
  const foot = corners(grown(list[0].sides, -T.thick / 2)), thick = list[0].sides[0][1] - inside[0][1];
  foot.forEach((p, i) => { const q = foot[(i + 1) % foot.length]; walls.push([p[0], p[1], q[0], q[1], high, thick]); });
  return { kind: MASONRY.TOWER, seed, shape, crown, high, storeys, round: shape === TOWER_SHAPE.ROUND, stages: list, inside, openings, belfry, spire, form, merlons, sizes: T, walls, thick: T.thick };
}

/** How far a tower reaches from its middle, for the ground that it takes: the widest of its foot and its crown. */
export function towerReach(plan) {
  const T = plan.sizes, top = plan.stages.at(-1).sides, crown = plan.crown === CROWN.BATTLEMENT ? T.parapet.out : T.cornice.out + T.eaves;
  const all = [...corners(grown(plan.stages[0].sides, T.plinth.out)), ...corners(grown(top, crown))];
  const xs = all.map(([x]) => Math.abs(x)), zs = all.map(([, z]) => z);
  return { x: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
}
