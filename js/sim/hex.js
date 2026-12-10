// Hex grid math. The simulation's map is a fine, invisible hex grid used for pathfinding, areas,
// line of sight and "what stands where"; the world itself is ordinary continuous 3D. Cells are
// stored as a W×H array addressed by (x, y) = (column, row) in "odd-r" offset layout: pointy-top
// hexes, odd rows shifted half a cell to the right. Neighbouring cell centres are CELL world units
// apart, so one world unit ("metre") is two steps.
//
//   world x = (x + 0.5 + (y & 1) / 2) · CELL        world z = (y · √3/2 + 0.5) · CELL

export const CELL = 0.5; // world units between neighbouring cells
export const STEPS = 1 / CELL; // cells per world unit
export const ROW = Math.sqrt(3) / 2; // vertical distance between rows, in cells
export const HEX_R = CELL / Math.sqrt(3); // centre → corner, world units

export const hx = (x, y) => (x + 0.5 + (y & 1) * 0.5) * CELL;
export const hz = (x, y) => (y * ROW + 0.5) * CELL;
// the same layout at unit spacing (level generation lays out the map on a coarse 1-unit grid)
export const hx1 = (x, y) => x + 0.5 + (y & 1) * 0.5;
export const hz1 = (x, y) => y * ROW + 0.5;

// odd-r neighbour offsets, by row parity. Order: E, NE, NW, W, SW, SE (z grows "south").
const NB = [
  [[1, 0], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1]],
  [[1, 0], [1, -1], [0, -1], [-1, 0], [0, 1], [1, 1]],
];
export const nbOffsets = (y) => NB[y & 1];
/** The 6 neighbouring tiles of (x, y). */
export function neighbors(x, y) {
  const o = NB[y & 1];
  return [[x + o[0][0], y + o[0][1]], [x + o[1][0], y + o[1][1]], [x + o[2][0], y + o[2][1]], [x + o[3][0], y + o[3][1]], [x + o[4][0], y + o[4][1]], [x + o[5][0], y + o[5][1]]];
}

// offset <-> axial (q, r)
const toQ = (x, y) => x - ((y - (y & 1)) >> 1);
const fromQ = (q, r) => q + ((r - (r & 1)) >> 1);

/** Hex distance (number of steps). */
export function hexDist(ax, ay, bx, by) {
  const dq = toQ(ax, ay) - toQ(bx, by), dr = ay - by;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) >> 1;
}

/** All cells within hex distance r (in steps) of (x, y), centre first. r=0 → 1, r=1 → 7, r=2 → 19. */
export function hexRange(x, y, r) {
  const out = [[x, y]];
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

function cubeRound(q, r) {
  const s = -q - r;
  let rq = Math.round(q), rr = Math.round(r);
  const rs = Math.round(s);
  const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return [rq, rr];
}

/** Tiles on the straight line from a to b, both ends included. */
export function hexLine(ax, ay, bx, by) {
  const n = hexDist(ax, ay, bx, by);
  const aq = toQ(ax, ay) + 1e-6, ar = ay + 2e-6, bq = toQ(bx, by) + 1e-6, br = by + 2e-6;
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = n ? i / n : 0;
    const [q, r] = cubeRound(aq + (bq - aq) * t, ar + (br - ar) * t);
    out.push([fromQ(q, r), r]);
  }
  return out;
}

/** Cells within distance d of (x, y) sorted nearest first. */
export function hexRings(x, y, r) {
  return hexRange(x, y, r).sort((a, b) => hexDist(x, y, a[0], a[1]) - hexDist(x, y, b[0], b[1]));
}

/** World (x, z) → cell containing it. */
export const worldToHex = (wx, wz) => worldToHex1(wx / CELL, wz / CELL);
/** Same, on the unit-spaced layout. */
export function worldToHex1(wx, wz) {
  const r = (wz - 0.5) / ROW;
  const q = wx - 0.5 - r / 2;
  const [rq, rr] = cubeRound(q, r);
  return [fromQ(rq, rr), rr];
}

/** The neighbour of (tx, ty) that lies most directly away from (fx, fy) — for knockback. */
export function stepAway(tx, ty, fx, fy) {
  let vx = hx(tx, ty) - hx(fx, fy), vz = hz(tx, ty) - hz(fx, fy);
  if (!vx && !vz) vx = 1;
  let best = null, bd = -Infinity;
  for (const [nx, ny] of neighbors(tx, ty)) {
    const d = (hx(nx, ny) - hx(tx, ty)) * vx + (hz(nx, ny) - hz(tx, ty)) * vz;
    if (d > bd) { bd = d; best = [nx, ny]; }
  }
  return best;
}

/**
 * Where a creature really stands, in world units: its exact spot while it walks (`wx`, `wz`, always
 * inside its cell), otherwise the centre of its cell. The cell is only the bookkeeping underneath.
 */
export function entPos(e) {
  // valid while it is still inside the hexagon of its cell (a little slack: on a boundary between two
  // cells, rounding may put the point on either side)
  if (e.wx !== undefined && Math.hypot(e.wx - hx(e.x, e.y), e.wz - hz(e.x, e.y)) <= HEX_R + 0.02) return [e.wx, e.wz];
  return [hx(e.x, e.y), hz(e.x, e.y)];
}
