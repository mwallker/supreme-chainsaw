// Where creatures can walk, for whoever wants to know: the campaign's HUD in a fight and the playground at any time. Nothing in here
// knows about turns, combat or the player. It takes a map with its index (see buildIndex in map.js) and answers four questions:
//
//   walkGround   which cells of the whole map can be stood on, and which of them have a way to them
//   walkArea     how far a creature gets with so many steps
//   walkRoute    which way it takes to a cell
//   whyBlocked   what stands in the way on a cell
import { TILES } from '../data/tiles.js';
import { objName } from '../data/objects.js';
import { FIXTURES, blocks } from '../data/blocking.js';
import { CELL, HEX_R, hx, hz, neighbors, worldToHex } from './hex.js';
import { placeAt } from '../util.js';
import { CLIMB, ELEV, findPath, footprint, reachField, walkable } from './map.js';

/** The cells that the bodies of all living creatures but `me` take up. */
export function bodiesOf(map, index, me) {
  const cells = new Set();
  for (const c of index.creatures.values()) if (c !== me) footprint(map, c.x, c.y, cells);
  return cells;
}

const MARGIN = 0.96; // shown a little short of the exact edge: real routes are straightened a touch less cleverly than the search
/**
 * The area that `me` ({x, y}) can walk to with `steps` steps (half metres) of movement, bending round walls, cliffs and bodies. Null if
 * there are none. `g` has the length of the way to each cell in steps, or Infinity. The renderer draws it as `overlay.area`.
 */
export function walkArea(map, index, me, steps) {
  if (!(steps > 0.5)) return null;
  return { map, x: me.x, y: me.y, g: reachField(map, index, me.x, me.y, steps, bodiesOf(map, index, me)), budget: steps * MARGIN };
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

/**
 * Does the ground rise by more than a step within one cell? For the map a cliff is a line between two level cells, but the wall that is
 * drawn there leans and has round corners, so it takes up cells of its own. `top(x, z)` is the height of the drawn ground in metres.
 */
export function tooSteep(top, x, z) {
  let low = top(x, z), high = low;
  for (let k = 0; k < 6; k++) {
    const h = top(x + HEX_R * Math.sin(k * Math.PI / 3), z + HEX_R * Math.cos(k * Math.PI / 3));
    low = Math.min(low, h); high = Math.max(high, h);
  }
  return high - low > CLIMB * ELEV;
}

/**
 * The cells that those of the `solids` which are in the way stand on, as { kind, type, x, y } for the index. Each of them is
 * { type, x, z, w, d, yaw }: a kind of FIXTURES, with half of its width and depth in metres.
 */
export function obstacles(map, solids) {
  const cells = new Map();
  for (const { type, x, z, w, d, yaw } of solids) {
    if (!blocks({ kind: 'fixture', type, half: w })) continue;
    const { back } = placeAt(x, z, yaw), reach = Math.ceil(w / CELL) + 1, [cx, cy] = worldToHex(x, z);
    for (let j = cy - reach - 1; j <= cy + reach + 1; j++) for (let i = cx - reach; i <= cx + reach; i++) {
      const [u, v] = back(hx(i, j), hz(i, j));
      if (map.inb(i, j) && ((i === cx && j === cy) || (u / w) ** 2 + (v / d) ** 2 < 1)) cells.set(map.idx(i, j), { kind: 'fixture', type, x: i, y: j });
    }
  }
  return [...cells.values()];
}

/** What keeps creatures from standing on a cell, in words. An empty string if nothing does. */
export function whyBlocked(map, index, x, y) {
  if (!map.inb(x, y)) return 'Edge of the map';
  const i = map.idx(x, y);
  if (map.nav.walk[i]) return '';
  const tile = TILES[map.tiles[i]], thing = (index.at.get(i) || []).find(blocks);
  if (tile.block) return tile.n;
  return !thing ? 'Furniture' : thing.kind === 'object' ? objName(thing) : FIXTURES[thing.type]?.n || thing.name;
}
