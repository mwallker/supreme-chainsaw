// Plans of walls and arcades of dressed stone, for cathedrals and castles: pure data from a seed, with no rendering.
// render/masonry/build.js draws a plan, and `walls` uses the [ax, az, bx, bz, height, thickness] segments of the level
// generator, so that a plan can later say where creatures bump into it.
//
// Local space in units of 1.5 m (see data/scale.js): x along the wall, +z towards its front, y up from the ground.
// Every size is a real one, written with real(): the references are the aisle walls and cloisters of Gothic churches.
import { AUTO, BAY, COLUMN, CROWN, DOME_FORM, GLAZING, HOOD_END, MASONRY, TOWER_SHAPE } from '../data/enums.js';
import { real } from '../data/scale.js';
import { mulberry32 } from '../rng.js';
import { towerPlan, towerReach } from './tower.js';
import { gatePlan, gateReach } from './gate.js';

/** The courses of the ashlar: every top and step of a broken wall lies on one of them. */
export const COURSE = real(.375);

/** A wall of bays between buttresses, as the side of a church. */
export const WALL = Object.freeze({
  bay: real(6), high: real(11), thick: real(1.2),
  plinth: {high: real(.75), out: real(.2)},
  cornice: {high: real(.35), out: real(.3)},
  string: {high: real(.25), out: real(.15)},  // the course that runs below the windows
  buttress: {wide: real(1.4), deep: real(1.8), step: real(5.2), upper: real(1.1), pinnacle: {wide: real(.85), shaft: real(2.2), spire: real(2.6)}},
  window: {wide: real(2.2), sill: real(3.4), spring: real(7)},
  arch: {wide: real(3.4), spring: real(5)},
  portal: {order: real(.3), depth: real(.3)},  // an open arch with stepped sides: how far each order steps in, and how deep it is
  ring: real(.45),     // the wedge stones round an opening
  hood: real(.18),     // the moulding over them
});

/** Arches on a row of free columns, as a cloister or the arcade of a nave. */
export const ARCADE = Object.freeze({
  span: real(4.5), thick: real(.9),
  base: {high: real(.45), wide: real(1.15)},
  shaft: {high: real(4.8), radius: real(.36)},
  capital: {high: real(.7), wide: real(1.15)},
  ring: real(.45), hood: real(.16),
  above: real(1.6),   // wall over the crown of the arches
  cornice: {high: real(.3), out: real(.25)},
});

/** Defaults and limits for every option, shared with the showroom controls. */
export const options = {
  bays: {initial: 4, min: 2, max: 7},
  height: {initial: 1, min: .7, max: 1.4},
  ruin: {initial: 0, min: 0, max: 1},
};
/** What a plan can be told to be, with its default first. 'auto' leaves the choice to the seed. */
export const choices = {
  kind: [MASONRY.WALL, MASONRY.ARCADE, MASONRY.TOWER, MASONRY.GATE],
  bay: [AUTO, BAY.BLANK, BAY.WINDOW, BAY.ARCH],
  column: [AUTO, COLUMN.ROUND, COLUMN.OCTAGON, COLUMN.CLUSTER],
  glazing: [AUTO, GLAZING.STAINED, GLAZING.EMPTY],
  hood: [AUTO, HOOD_END.RETURN, HOOD_END.STOP, HOOD_END.BAND],
  shape: [AUTO, TOWER_SHAPE.SQUARE, TOWER_SHAPE.OCTAGON, TOWER_SHAPE.ROUND],
  crown: [AUTO, CROWN.SPIRE, CROWN.BATTLEMENT, CROWN.DOME],
  form: [AUTO, DOME_FORM.ROUND, DOME_FORM.BELL],
};
const chosen = (id, value) => choices[id].includes(String(value)) ? String(value) : choices[id][0];
const clean = (id, value) => { const { initial, min, max } = options[id]; return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : initial; };
const onCourse = y => Math.round(y / COURSE) * COURSE;
/** How round the arches of a building are, see archRise(): equilateral, a little blunter, and blunt. */
const LEANS = [0, .12, .26];
/**
 * The rhythm of the bays of a wall, chosen by the seed when no bay is forced: what bay `i` of `n` is. Most are symmetric, as the side of a
 * church is; `null` leaves every bay to its own draw.
 */
const RHYTHMS = [
  () => BAY.WINDOW,
  (i) => i % 2 ? BAY.BLANK : BAY.WINDOW,
  (i, n) => Math.abs(i - (n - 1) / 2) < 1 ? BAY.ARCH : BAY.WINDOW,
  (i, n) => i === 0 || i === n - 1 ? BAY.WINDOW : BAY.ARCH,
  () => BAY.ARCH,
  (i, n) => i === 0 || i === n - 1 ? BAY.BLANK : BAY.WINDOW,
  null,
];
/** Scales a size between `low` and `high` times by a draw. */
const span = (r, low, high) => low + (high - low) * r;

/**
 * A pointed arch of two arcs, each with its centre on the springing line: `wide` across, rising from `spring`. `lean` is how far the
 * centres lie inside the opposite side, as a share of the width: 0 makes the equilateral arch, .5 a round one.
 * Returns its height above the springing line.
 */
export const archRise = (wide, lean = 0) => { const r = wide * (1 - lean); return Math.sqrt(r * r - (r - wide / 2) ** 2); };

/**
 * The top of a broken wall from `x0` to `x1`, in steps that lie on the courses: [[x, y], ...] from left to right, each y holding until the
 * next x. It stays at `high` where the wall is whole and never falls below `least`.
 */
function brokenTop(rand, x0, x1, high, least, ruin) {
  if (ruin <= 0 || least >= high) return [[x0, high]];
  const steps = [], parts = 1 + Math.floor(rand() * 3);
  for (let i = 0; i < parts; i++) {
    const x = x0 + (x1 - x0) * (i + (i ? (rand() - .5) * .5 : 0)) / parts, fall = rand() < .25 + .6 * ruin ? ruin * (.35 + .65 * rand()) : 0;
    steps.push([x, Math.max(least, onCourse(high - fall * (high - least)))]);
  }
  return steps;
}

/** How high the top of steps `top` is at x. Beyond its ends it keeps the height of the nearest step. */
export function topAt(top, x) {
  let y = top[0][1];
  for (const [sx, sy] of top) if (sx <= x) y = sy;
  return y;
}

/**
 * A wall or an arcade. `kind` is one of MASONRY. The plan has the bays from left to right, the buttresses or columns between them, the
 * top of the wall in steps, and `walls` for the rules.
 * @param {Record<string, any>} [options]
 */
export function masonryPlan({ seed = 1, portal = false, merlons = false, ...rest } = {}) {
  const { kind, bay: forced, column, glazing, hood: ends, shape: tower, crown, form } = Object.fromEntries(Object.keys(choices).map(id => [id, chosen(id, rest[id])]));
  // A tower draws from a stream of its own, so walls and arcades keep their seeds.
  if (kind === MASONRY.TOWER) return towerPlan({ seed, shape: tower, crown, height: clean('height', rest.height), merlons: !!merlons, form });
  if (kind === MASONRY.GATE) return gatePlan({ seed, shape: tower, crown, height: clean('height', rest.height), merlons: !!merlons });
  const count = Math.round(clean('bays', rest.bays)), height = clean('height', rest.height), ruin = clean('ruin', rest.ruin);
  // Always draw every choice, in this order, so moving one control keeps the rest of the building.
  const rand = mulberry32(seed >>> 0);
  const [rColumn, rGlass, rLean, rEnds, rStub] = Array.from({ length: 5 }, rand);
  const kinds = Array.from({ length: count }, rand), falls = mulberry32((seed ^ 0x9e3779b9) >>> 0);
  // Drawn after all the others, so that the walls of older seeds keep their bays: how the hoods end, and how many buttresses carry spires.
  const [rHood, rSpires] = [rand(), rand()], hood = ends === AUTO ? [HOOD_END.RETURN, HOOD_END.STOP, HOOD_END.BAND][Math.floor(rHood * 3)] : ends, spires = .2 + .8 * rSpires;
  const shape = column === AUTO ? [COLUMN.ROUND, COLUMN.OCTAGON, COLUMN.CLUSTER][Math.floor(rColumn * 3)] : column;
  const glass = glazing === AUTO ? (rGlass < .7 ? GLAZING.STAINED : GLAZING.EMPTY) : glazing, lean = LEANS[Math.floor(rLean * LEANS.length)];
  // The proportions of the building, from draws of their own so that the choices above keep their values.
  const style = Array.from({ length: 8 }, mulberry32((seed ^ 0x2545f491) >>> 0));
  return kind === MASONRY.ARCADE ? arcade({ seed, count, height, ruin, shape, lean, rEnds, falls, style }) : wall({ seed, count, height, ruin, forced, glass, lean, kinds, rEnds, rStub, falls, portal: !!portal, hood, spires, style });
}

function wall({ seed, count, height, ruin, forced, glass, lean, kinds, rEnds, rStub, falls, portal, hood, spires, style }) {
  // A wide bay or a narrow one, tall windows or short broad ones, deep buttresses or shallow ones.
  const [rBay, rTall, rWindow, rSill, rArch, rDeep, rRhythm] = style, bay = WALL.bay * span(rBay, .82, 1.22), tall = span(rTall, .88, 1.18);
  // An opening and its ring keep clear of the buttresses, with room for the hood.
  const room = bay - WALL.buttress.wide - 2 * (WALL.ring + WALL.hood) - real(.3);
  const W = {
    ...WALL, bay, high: WALL.high * tall,
    window: { wide: Math.min(room, bay * .5, WALL.window.wide * span(rWindow, .75, 1.3)), sill: WALL.window.sill * span(rSill, .8, 1.1), spring: WALL.window.spring * tall },
    arch: { wide: Math.min(room, WALL.arch.wide * span(rArch, .85, 1.2)), spring: WALL.arch.spring * tall },
    buttress: { ...WALL.buttress, deep: WALL.buttress.deep * span(rDeep, .75, 1.25), step: WALL.buttress.step * tall },
  };
  const rhythm = RHYTHMS[Math.floor(rRhythm * RHYTHMS.length)];
  const length = count * W.bay, high = onCourse(W.high * height), x0 = -length / 2;
  // A low wall keeps its windows a man's height and a half tall: the sill comes down where their arches must.
  const lowest = high - archRise(W.window.wide, lean) - W.ring - W.hood - COURSE * 2;
  W.window.sill = Math.max(W.plinth.high + COURSE * 2, Math.min(W.window.sill, Math.min(W.window.spring * height, lowest) - real(1.8)));
  const opening = (type) => {
    if (type === BAY.BLANK) return null;
    // A portal keeps the size of the arch in the face of the wall: its inner order is narrower by one step on each side.
    const o = type === BAY.WINDOW ? W.window : W.arch, order = portal && type === BAY.ARCH ? W.portal.order : 0, wide = o.wide - 2 * order;
    const spring = Math.min(o.spring * height, high - archRise(wide, lean) - order - W.ring - W.hood - COURSE * 2);
    return { wide, sill: type === BAY.WINDOW ? W.window.sill : 0, spring, rise: archRise(wide, lean), lean, ...(order ? { order, depth: W.portal.depth } : {}) };
  };
  const bays = kinds.map((r, i) => {
    const type = forced !== AUTO ? forced : rhythm ? rhythm(i, count) : r < .5 ? BAY.WINDOW : r < .8 ? BAY.ARCH : BAY.BLANK, a = x0 + i * W.bay, open = opening(type);
    const crown = open ? open.spring + open.rise + W.ring + W.hood + COURSE : W.plinth.high + COURSE * 3;
    return { type, x0: a, x1: a + W.bay, mid: a + W.bay / 2, open, glass: type === BAY.WINDOW ? glass : null, least: onCourse(crown + COURSE * .5) };
  });
  // The ruin falls most at the ends. A whole wall ends in a buttress, a broken one may run on as a stub.
  const top = [], least = W.plinth.high + COURSE * 2;
  bays.forEach((b, i) => {
    const end = i === 0 || i === count - 1 ? .35 * rEnds : 0;
    top.push(...brokenTop(falls, b.x0, b.x1, high, b.least, Math.min(1, ruin * (1 + end))));
  });
  const stub = ruin > .3 && rStub < .75 ? { side: rStub < .4 ? -1 : 1, long: W.bay * (.25 + .3 * falls()), high: onCourse(least + (high * .55 - least) * falls()) } : null;
  // A buttress is as high as the lower wall beside it, and a little more where that is broken.
  const piers = bays.map(b => b.x0).concat(x0 + length).map((x) => {
    const there = Math.min(topAt(top, x - .01), topAt(top, x + .01)), broken = there < high - 1e-6;
    return { x, high: broken ? there + COURSE * Math.floor(falls() * 3) : high, pinnacle: !broken && falls() < spires * (1 - ruin * .8) };
  });
  const walls = [];
  const solid = (a, b) => { if (b - a > .05) walls.push([a, 0, b, 0, high, W.thick]); };
  let from = x0 - (stub?.side === -1 ? stub.long : 0);
  for (const b of bays) if (b.type === BAY.ARCH) { solid(from, b.mid - b.open.wide / 2); from = b.mid + b.open.wide / 2; }
  solid(from, x0 + length + (stub?.side === 1 ? stub.long : 0));
  return { kind: MASONRY.WALL, seed, length, high, thick: W.thick, sizes: W, portal, hood, bays, piers, top, stub, ruin, walls };
}

function arcade({ seed, count, height, ruin, shape, lean, rEnds, falls, style }) {
  // A wide span or a narrow one, tall shafts or short ones, slender or stout, and much wall over the arches or little.
  const [rSpan, rShaft, rStout, rAbove] = style, stout = span(rStout, .8, 1.25);
  const A = {
    ...ARCADE, span: ARCADE.span * span(rSpan, .8, 1.25), above: ARCADE.above * span(rAbove, .45, 2.2),
    shaft: { high: ARCADE.shaft.high * span(rShaft, .75, 1.3), radius: ARCADE.shaft.radius * stout },
    base: { ...ARCADE.base, wide: ARCADE.base.wide * stout }, capital: { ...ARCADE.capital, wide: ARCADE.capital.wide * stout },
  };
  const length = count * A.span, x0 = -length / 2, shaft = A.shaft.high * height, spring = A.base.high + shaft + A.capital.high;
  const wide = A.span - A.capital.wide * .82, rise = archRise(wide, lean), crown = spring + rise + A.ring, high = onCourse(crown + A.above);
  // A broken arcade has lost the wall over its ends, and then its arches: the columns stand by themselves.
  const lost = ruin > .45 ? Math.min(count - 1, Math.floor((ruin - .45) * 4 * (.5 + rEnds))) : 0, left = Math.floor(lost * falls()), right = lost - left;
  const bays = Array.from({ length: count }, (_, i) => {
    const a = x0 + i * A.span, carried = i >= left && i < count - right;
    return { x0: a, x1: a + A.span, mid: a + A.span / 2, carried, open: { wide, sill: 0, spring, rise, lean } };
  });
  const top = [];
  for (const b of bays) if (b.carried) top.push(...brokenTop(falls, b.x0, b.x1, high, onCourse(crown + COURSE * 1.5), ruin));
  const columns = Array.from({ length: count + 1 }, (_, i) => {
    const x = x0 + i * A.span, carries = i >= left && i <= count - right;
    // One that carries nothing may have lost its capital and a part of its shaft.
    const broken = !carries && falls() < .7, keep = broken ? .35 + .5 * falls() : 1;
    return { x, shape, shaft: shaft * keep, capital: !broken, carries };
  });
  const walls = columns.map(c => [c.x - A.base.wide / 2, 0, c.x + A.base.wide / 2, 0, A.base.high + c.shaft, A.base.wide]);
  return { kind: MASONRY.ARCADE, seed, length, high, thick: A.thick, sizes: A, spring, bays, columns, top, ruin, walls };
}

/** How far the plan reaches from its middle along x and z, for the ground that it takes. */
export function masonryReach(plan) {
  if (plan.kind === MASONRY.TOWER) return towerReach(plan);
  if (plan.kind === MASONRY.GATE) return gateReach(plan);
  const s = plan.sizes;
  if (plan.kind === MASONRY.ARCADE) { const half = Math.max(plan.thick, s.base.wide, s.capital.wide) / 2; return { x: plan.length / 2 + half, z0: -half, z1: half }; }
  return { x: plan.length / 2 + (plan.stub?.long || 0) + s.buttress.wide / 2, z0: -plan.thick / 2 - s.plinth.out, z1: plan.thick / 2 + s.buttress.deep + s.plinth.out };
}
