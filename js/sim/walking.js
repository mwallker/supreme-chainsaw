// Where creatures can walk, for whoever wants to know: the campaign's HUD in a fight and the playground at any time. Nothing in here
// knows about turns, combat or the player. It takes a map with its index (see buildIndex in map.js) and answers four questions:
//
//   walkGround   which cells of the whole map can be stood on, and which of them have a way to them
//   walkArea     how far a creature gets with so many steps
//   walkRoute    which way it takes to a cell
//   whyBlocked   what stands in the way on a cell
import { KIND } from '../data/enums.js';
import { T, TILES } from '../data/tiles.js';
import { objName } from '../data/objects.js';
import { FIXTURES, blocks } from '../data/blocking.js';
import { CELL, HEX_R, hexRange, hx, hz, neighbors, worldToHex } from './hex.js';
import { placeAt } from '../util.js';
import { CLIMB, ELEV, WorldMap, blockedOutline, buildIndex, findPath, footprint, reachLeft, reachSearch, stampWalls, walkable, wallClearance } from './map.js';
import { cellsRound, doorway, housePlan, houseWalls, indoors } from './houses.js';

/** The cells that the bodies of all living creatures but `me` take up. */
export function bodiesOf(map, index, me) {
  const cells = new Set();
  for (const c of index.creatures.values()) if (c !== me) footprint(map, c.x, c.y, cells);
  return cells;
}

const MARGIN = 0.96; // shown a little short of the exact edge: real routes are straightened a touch less cleverly than the search
/**
 * The area that `me` ({x, y}) can walk to with `steps` steps (cells) of movement, bending round walls, cliffs and bodies. Null if
 * there are none. `g` has the length of the way to each cell in steps, or Infinity. The renderer draws it as `overlay.area`,
 * but by `shown`, which goes on under the bodies of others: they stand on the area and cut no holes in it.
 */
export function walkArea(map, index, me, steps) {
  const search = searchArea(map, index, me, steps);
  for (;;) { const { done, value } = search.next(); if (done) return value; }
}
/** The same as a generator, for those who spread it over several frames. */
export function* searchArea(map, index, me, steps) {
  if (!(steps > 0.5)) return null;
  const bodies = bodiesOf(map, index, me), g = yield* reachSearch(map, me.x, me.y, steps, bodies), shown = g.slice();
  for (let round = 0; round < 2; round++) { // the outer cells of a body, then its middle
    const from = shown.slice();
    for (const i of bodies) {
      if (shown[i] < Infinity || !map.nav.walk[i]) continue;
      for (const [x, y] of neighbors(i % map.W, (i / map.W) | 0)) if (map.inb(x, y)) shown[i] = Math.min(shown[i], from[map.idx(x, y)] + 1);
    }
  }
  return { map, x: me.x, y: me.y, g, shown, budget: steps * MARGIN };
}

const NONE = 0, FULL = 1, OUTSIDE = 2, OPEN_GROUND = 3, INSIDE = 4; // what is known of a cell before any point in it is looked at
const FREE = -Math.log(2 * Math.exp(-16)) / 16; // m: what gap() of blockedOutline() gives where nothing is near
/**
 * The edge of a walkArea(), for whoever draws it: `value(x, z)` is the distance (m) inside of it, or a negative number, on the square of
 * `radius` metres round (x, z). `solid(x, z)` says that the point lies in the corner of a blocked cell that the evened edge takes in.
 * `exact` is `value` without its shortcuts, which only spare it the work where the answer is the same for the whole cell.
 */
export function areaEdge({ map, x: mx, y: my, shown, budget }) {
  const x = hx(mx, my), z = hz(mx, my), radius = budget * CELL + 0.6, edge = blockedOutline(map, x, z, radius * Math.SQRT2);
  const left = (wx, wz) => reachLeft(map, shown, budget, wx, wz, edge.inside);
  // the far side of a narrow obstacle is no edge of the area: what lies there belongs to ground out of reach
  const beyond = (wx, wz) => {
    const [cx, cy] = worldToHex(wx, wz);
    if (!edge.inside(cx, cy)) return false;
    let far = Infinity, reached = false;
    for (const [a, b] of hexRange(cx, cy, 2)) {
      if (!map.inb(a, b) || !map.nav.walk[a + b * map.W]) continue;
      const d = Math.hypot(wx - hx(a, b), wz - hz(a, b));
      if (d < far) { far = d; reached = shown[a + b * map.W] < Infinity; }
    }
    return !reached;
  };
  // the evened edge takes in corners of blocked cells: they lie as low as the ground beside them, not up the rock
  const solid = (wx, wz) => { const [cx, cy] = worldToHex(wx, wz); return edge.inside(cx, cy) && map.inb(cx, cy) && map.tilePass(cx, cy); };
  // averaged over a small neighbourhood (leaving out ground that can't be walked) so the edge is a smooth curve;
  // limited by the distance to anything solid, so tables, barrels and walls get an edge of their own
  const exact = (wx, wz, open = false) => {
    if (!open && beyond(wx, wz)) return -99;
    const gap = open ? FREE : edge.gap(wx, wz), c = left(wx, wz);
    if (c <= -90) { // the shade along the edge, and nothing further in: the middle of a lake is no edge
      if (gap >= 0) return -99;
      for (let k = 0; k < 8; k++) if (left(wx + 0.3 * Math.cos(k * Math.PI / 4), wz + 0.3 * Math.sin(k * Math.PI / 4)) > -90) return Math.max(gap, -0.5);
      return -99;
    }
    let sum = c, n = 1;
    for (const [dx, dz] of [[0.22, 0], [-0.22, 0], [0, 0.22], [0, -0.22]]) { const v = left(wx + dx, wz + dz); if (v > -90) { sum += v; n++; } }
    return Math.min(sum / n, gap);
  };
  const near = (cx, cy, r, test) => hexRange(cx, cy, r).every(([a, b]) => test(a, b, a + b * map.W));
  const sort = (cx, cy) => {
    if (near(cx, cy, 2, (a, b, k) => !map.inb(a, b) || shown[k] === Infinity)) return OUTSIDE;
    if (!near(cx, cy, 3, (a, b, k) => map.inb(a, b) && map.nav.walk[k])) return FULL;
    // walls are only found from close by, by squares of 2 m: a corner of this box lies in each of those that it touches
    for (const u of [-0.6, 0.6]) for (const v of [-0.6, 0.6]) if (wallClearance(map, hx(cx, cy) + u, hz(cx, cy) + v) < 3) return FULL;
    return (budget - shown[cx + cy * map.W]) * CELL - 0.6 > FREE ? INSIDE : OPEN_GROUND; // 0.6 m: to the points around that count, too
  };
  const kinds = new Map();
  const value = (wx, wz) => {
    const [cx, cy] = worldToHex(wx, wz), key = cx * 4096 + cy;
    let kind = kinds.get(key) || NONE;
    if (!kind) kinds.set(key, kind = sort(cx, cy));
    return kind === OUTSIDE ? -99 : kind === INSIDE ? FREE : exact(wx, wz, kind === OPEN_GROUND);
  };
  return { x, z, radius, value, exact, solid };
}

/** The way of `me` to a cell: a path of map.js, an empty one if there is no way, or null if nobody can stand there. */
export function walkRoute(map, index, me, x, y) {
  if (!walkable(map, index, x, y) || index.creatures.has(map.idx(x, y))) return null;
  return findPath(map, index, me.x, me.y, x, y, { blockCreatures: bodiesOf(map, index, me), maxNodes: 1500 }) || [];
}

export const BLOCKED = 0, APART = 1, OPEN = 2, BODY = 3;
/**
 * What the algorithm takes each cell of the map for, however far away: `kind` is BLOCKED (nobody can stand there), BODY (another creature
 * is in the way), OPEN (there is a way from `me` to it) or APART (one could stand there, but no way leads to it). `cliffs` lists the pairs
 * of neighbours [x, y, nx, ny] that can both be stood on, but have too high a step between them.
 */
export function walkGround(map, index, me) {
  const { nav, W, H } = map, kind = new Uint8Array(W * H), cliffs = [], bodies = bodiesOf(map, index, me);
  for (let i = 0; i < kind.length; i++) kind[i] = !nav.walk[i] ? BLOCKED : bodies.has(i) ? BODY : APART;
  const start = map.idx(me.x, me.y), open = [start];
  if (nav.walk[start]) kind[start] = OPEN;
  while (open.length) {
    const i = open.pop(), x = i % W, y = (i / W) | 0;
    neighbors(x, y).forEach(([nx, ny], d) => {
      if (!(nav.moves[i] & (1 << d))) return;
      const j = map.idx(nx, ny);
      if (kind[j] === APART) { kind[j] = OPEN; open.push(j); }
    });
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = map.idx(x, y);
    if (nav.walk[i]) neighbors(x, y).slice(0, 3).forEach(([nx, ny], d) => { // half of the directions: each pair once
      if (map.inb(nx, ny) && nav.walk[map.idx(nx, ny)] && !(nav.moves[i] & (1 << d))) cliffs.push([x, y, nx, ny]);
    });
  }
  return { map, kind, cliffs };
}

/** The middle and the six corners of a cell, as [x, z] in metres. `size` below 1 keeps the corners off its border. */
export function outline(x, y, size = 1) {
  const mx = hx(x, y), mz = hz(x, y), list = [[mx, mz]];
  for (let k = 0; k < 6; k++) list.push([mx + size * HEX_R * Math.sin(k * Math.PI / 3), mz + size * HEX_R * Math.cos(k * Math.PI / 3)]);
  return list;
}
const HOLLOW = 0.1; // m
/**
 * Is a cell beside a cliff on its wall, or does it stick out over the edge? The first if the ground rises by more than a step within it. For the map a cliff is a line between two level cells, but the
 * rock that is drawn there leans and is carved, so it takes up cells of its own. `heights` are those of the drawn ground
 * on the outline, and `before` those of the ground that the rock was carved out of.
 */
export const tooSteep = (heights, before = heights) => Math.max(...heights) - Math.min(...heights) > CLIMB * ELEV || heights.some((h, k) => before[k] - h > HOLLOW);

const NEARLY = 0.1; // m: a thing that ends this close to the middle of a cell covers it: what stands on the middle of one would else miss all six around it
/**
 * The cells that those of the `solids` which are in the way stand on, as { kind, type, x, y } for the index. Each of them is
 * { type, x, z, w, d, yaw }: a kind of FIXTURES, with half of its width and depth in metres.
 */
export function obstacles(map, solids) {
  const cells = new Map();
  for (const { type, x, z, w, d, yaw } of solids) {
    if (!blocks({ kind: KIND.FIXTURE, type, half: w })) continue;
    const { back } = placeAt(x, z, yaw), reach = Math.ceil((w + NEARLY) / CELL) + 1, [cx, cy] = worldToHex(x, z);
    for (let j = cy - reach - 1; j <= cy + reach + 1; j++) for (let i = cx - reach; i <= cx + reach; i++) {
      const [u, v] = back(hx(i, j), hz(i, j));
      if (map.inb(i, j) && ((i === cx && j === cy) || (u / (w + NEARLY)) ** 2 + (v / (d + NEARLY)) ** 2 < 1)) cells.set(map.idx(i, j), { kind: KIND.FIXTURE, type, x: i, y: j });
    }
  }
  return [...cells.values()];
}

/**
 * Lines up what is in the way with the grid: its middle goes to that of a cell, and its long side along a row of cells, so that it covers whole
 * cells and leaves no gaps beside it. Changes the `things`, { type or kind, x, z, w, yaw }, and leaves alone what is stepped over. Where one
 * stands already, the next stays as it is. `used` are the cells that are taken.
 */
export function alignToGrid(things, used = new Set()) {
  for (const o of things) {
    if (!blocks({ kind: KIND.FIXTURE, type: o.type || o.kind, half: o.w })) continue;
    const [x, y] = worldToHex(o.x, o.z), key = `${x},${y}`;
    if (used.has(key)) continue;
    used.add(key);
    o.x = hx(x, y); o.z = hz(x, y);
    o.yaw = Math.round(o.yaw / (Math.PI / 3)) * (Math.PI / 3);
  }
  return things;
}

const shifts = new Map(), AT = 20, STEP = 0.1; // m
/**
 * Where a house that looks along the grid stands best on it, as metres [x, z] from the middle of a cell. Its panels are a metre long and a cell is 0.6 m wide, so
 * its walls cannot all follow the rows. Of all places the best one has the fewest cells that a wall closes though their middle lies clear of it, then
 * the most room indoors, then the shortest way from the middle of the cell. Every free cell of the room can be reached from the door.
 */
export function houseShift({ yaw, options }) {
  const { walls: segments, furniture, props, chimney } = housePlan({ options }), key = JSON.stringify([yaw, segments, furniture, props, chimney]); // not its age or ivy
  if (shifts.has(key)) return shifts.get(key);
  let best = [0, 0], least = Infinity;
  for (let i = -3; i < 3; i++) for (let j = -5; j <= 5; j++) {
    const house = { x: hx(AT, AT) + i * STEP, z: hz(AT, AT) + j * STEP, yaw, options }, walls = houseWalls(house), map = new WorldMap(2 * AT, 2 * AT, new Uint8Array(4 * AT * AT).fill(T.GRASS));
    stampWalls(map, walls);
    const index = buildIndex({ entities: {}, surfaces: {}, levelInfo: { walls, buildings: [{ house }] } }, map), [x, y] = worldToHex(...doorway(house).front);
    const { kind } = walkGround(map, index, { x, y });
    let stray = 0, room = 0, apart = 0;
    for (const [cx, cy, wx, wz] of cellsRound(house, 6)) {
      const k = map.idx(cx, cy);
      if (map.tiles[k] === T.WALL) stray += +(wallClearance(map, wx, wz) > 0.12);
      else if (map.nav.walk[k] && indoors(house, wx, wz, 0.15)) { room++; apart += +(kind[k] !== OPEN); }
    }
    const cost = apart * 1e4 + stray * 100 - room + Math.hypot(i, j) * 0.01;
    if (cost < least) { least = cost; best = [i * STEP, j * STEP]; }
  }
  shifts.set(key, best);
  return best;
}

/** What keeps creatures from standing on a cell, in words. An empty string if nothing does. */
export function whyBlocked(map, index, x, y) {
  if (!map.inb(x, y)) return 'Edge of the map';
  const i = map.idx(x, y);
  if (map.nav.walk[i]) return '';
  const tile = TILES[map.tiles[i]], thing = (index.at.get(i) || []).find(blocks);
  if (tile.block) return tile.n;
  return !thing ? 'Furniture' : thing.kind === KIND.OBJECT ? objName(thing) : FIXTURES[thing.type]?.n || thing.name;
}
