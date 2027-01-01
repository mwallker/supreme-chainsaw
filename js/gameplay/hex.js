// @ts-check
// Hex grid math. The simulation's map is a fine, invisible hex grid used for pathfinding, areas,
// line of sight and "what stands where"; the world itself is ordinary continuous 3D. Cells are
// stored as a W×H array addressed by (x, y) = (column, row) in "odd-r" offset layout: pointy-top
// hexes, odd rows shifted half a cell to the right. Neighbouring cell centres are CELL world units
// apart, so one world unit ("metre") is STEPS steps.
//
//   world x = (x + 0.5 + (y & 1) / 2) · CELL        world z = (y · √3/2 + 0.5) · CELL

/** A cell as [x, y]. @typedef {[number, number]} Cell */

export const CELL = 0.6; // world units between neighbouring cells
export const STEPS = 1 / CELL; // cells per world unit
export const ROW = Math.sqrt(3) / 2; // vertical distance between rows, in cells
export const HEX_R = CELL / Math.sqrt(3); // centre → corner, world units

/** @param {number} x @param {number} y */
export const hx = (x, y) => (x + 0.5 + (y & 1) * 0.5) * CELL;
/** @param {number} x @param {number} y */
export const hz = (x, y) => (y * ROW + 0.5) * CELL;
// the same layout at unit spacing (level generation lays out the map on a coarse 1-unit grid)
/** @param {number} x @param {number} y */
export const hx1 = (x, y) => x + 0.5 + (y & 1) * 0.5;
/** @param {number} x @param {number} y */
export const hz1 = (x, y) => y * ROW + 0.5;

// odd-r neighbour offsets, by row parity. Order: E, NE, NW, W, SW, SE (z grows "south").
const NB = [
  [[1, 0], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1]],
  [[1, 0], [1, -1], [0, -1], [-1, 0], [0, 1], [1, 1]],
];
export const nbOffsets = (/** @type {number} */ y) => NB[y & 1];
/** The 6 neighbouring tiles of (x, y). @param {number} x @param {number} y @returns {Cell[]} */
export function neighbors(x, y) {
  const o = NB[y & 1];
  return [[x + o[0][0], y + o[0][1]], [x + o[1][0], y + o[1][1]], [x + o[2][0], y + o[2][1]], [x + o[3][0], y + o[3][1]], [x + o[4][0], y + o[4][1]], [x + o[5][0], y + o[5][1]]];
}

// offset <-> axial (q, r)
/** @param {number} x @param {number} y */
const toQ = (x, y) => x - ((y - (y & 1)) >> 1);
/** @param {number} q @param {number} r */
const fromQ = (q, r) => q + ((r - (r & 1)) >> 1);

/** Hex distance (number of steps). @param {number} ax @param {number} ay @param {number} bx @param {number} by */
export function hexDist(ax, ay, bx, by) {
  const dq = toQ(ax, ay) - toQ(bx, by), dr = ay - by;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) >> 1;
}

/** All cells within hex distance r (in steps) of (x, y), centre first. r=0 → 1, r=1 → 7, r=2 → 19. @param {number} x @param {number} y @param {number} r */
export function hexRange(x, y, r) {
  const out = /** @type {Cell[]} */ ([[x, y]]);
  if (r <= 0) return out;
  const q0 = toQ(x, y);
  for (let dr = -r; dr <= r; dr++) {
    const lo = Math.max(-r, -dr - r), hi = Math.min(r, -dr + r);
    for (let dq = lo; dq <= hi; dq++) {
      if (!dq && !dr) continue;
      const rr = y + dr;
      out.push([fromQ(q0 + dq, rr), rr]);
    }
  }
  return out;
}

/** @param {number} q @param {number} r @returns {Cell} */
function cubeRound(q, r) {
  const s = -q - r;
  let rq = Math.round(q), rr = Math.round(r);
  const rs = Math.round(s);
  const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return [rq, rr];
}

/** Tiles on the straight line from a to b, both ends included. @param {number} ax @param {number} ay @param {number} bx @param {number} by */
export function hexLine(ax, ay, bx, by) {
  const n = hexDist(ax, ay, bx, by);
  const aq = toQ(ax, ay) + 1e-6, ar = ay + 2e-6, bq = toQ(bx, by) + 1e-6, br = by + 2e-6;
  const out = /** @type {Cell[]} */ ([]);
  for (let i = 0; i <= n; i++) {
    const t = n ? i / n : 0;
    const [q, r] = cubeRound(aq + (bq - aq) * t, ar + (br - ar) * t);
    out.push([fromQ(q, r), r]);
  }
  return out;
}

/**
 * A flood fill that grows by real distance: the cells connected to (x, y) through cells `ok(x, y)`
 * accepts, taken nearest first (by straight-line distance from the start, in metres), until `limit`
 * cells are taken or the next one lies farther than `maxDist`. The start always comes first, whether
 * `ok` accepts it or not. Where nothing is in the way it grows as a circle; a plain step-by-step
 * flood stopped at a count would leave a hexagon. `inb` keeps it on the map.
 * @param {number} x @param {number} y @param {(x: number, y: number) => unknown} ok
 */
export function floodNear(x, y, ok, /** @type {{ limit?: number, maxDist?: number, inb?: (x: number, y: number) => boolean }} */ { limit = Infinity, maxDist = Infinity, inb = () => true } = {}) {
  const x0 = hx(x, y), z0 = hz(x, y), out = /** @type {Cell[]} */ ([]);
  const seen = new Set([x + ',' + y]), heap = [[0, 0, x, y]]; // [distance, order, x, y], a binary min-heap
  /** @typedef {number[]} Node */
  let order = 1;
  const less = (/** @type {Node} */ a, /** @type {Node} */ b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
  const push = (/** @type {Node} */ n) => { heap.push(n); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (!less(heap[i], heap[p])) break; [heap[i], heap[p]] = [heap[p], heap[i]]; i = p; } };
  const pop = () => {
    const top = heap[0], last = /** @type {Node} */ (heap.pop());
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && less(heap[l], heap[m])) m = l; if (r < heap.length && less(heap[r], heap[m])) m = r; if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; }
    }
    return top;
  };
  while (heap.length && out.length < limit) {
    const [d, , cx, cy] = pop();
    if (d > maxDist + 1e-9) break;
    out.push([cx, cy]);
    for (const [nx, ny] of neighbors(cx, cy)) {
      const key = nx + ',' + ny;
      if (seen.has(key) || !inb(nx, ny)) continue;
      seen.add(key);
      if (ok(nx, ny)) push([Math.hypot(hx(nx, ny) - x0, hz(nx, ny) - z0), order++, nx, ny]);
    }
  }
  return out;
}

/** World (x, z) → cell containing it. @param {number} wx @param {number} wz */
export const worldToHex = (wx, wz) => worldToHex1(wx / CELL, wz / CELL);
/** Same, on the unit-spaced layout. @param {number} wx @param {number} wz @returns {Cell} */
export function worldToHex1(wx, wz) {
  const r = (wz - 0.5) / ROW;
  const q = wx - 0.5 - r / 2;
  const [rq, rr] = cubeRound(q, r);
  return [fromQ(rq, rr), rr];
}

/** The neighbour of (tx, ty) that lies most directly away from (fx, fy) — for knockback. @param {number} tx @param {number} ty @param {number} fx @param {number} fy @returns {Cell | null} */
export function stepAway(tx, ty, fx, fy) {
  let vx = hx(tx, ty) - hx(fx, fy), vz = hz(tx, ty) - hz(fx, fy);
  if (!vx && !vz) vx = 1;
  let best = /** @type {Cell | null} */ (null), bd = -Infinity;
  for (const [nx, ny] of neighbors(tx, ty)) {
    const d = (hx(nx, ny) - hx(tx, ty)) * vx + (hz(nx, ny) - hz(tx, ty)) * vz;
    if (d > bd) { bd = d; best = [nx, ny]; }
  }
  return best;
}

/**
 * Where a creature really stands, in world units: its exact spot while it walks (`wx`, `wz`, always
 * inside its cell), otherwise the centre of its cell. The cell is only the bookkeeping underneath.
 * @param {{ x: number, y: number, wx?: number, wz?: number }} e @returns {[number, number]}
 */
export function entPos(e) {
  // valid while it is still inside the hexagon of its cell (a little slack: on a boundary between two
  // cells, rounding may put the point on either side)
  if (e.wx !== undefined && e.wz !== undefined && Math.hypot(e.wx - hx(e.x, e.y), e.wz - hz(e.x, e.y)) <= HEX_R + 0.02) return [e.wx, e.wz];
  return [hx(e.x, e.y), hz(e.x, e.y)];
}
