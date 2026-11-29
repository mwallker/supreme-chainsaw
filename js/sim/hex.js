// Hex grid math. The map is stored as a W×H array addressed by (x, y) = (column, row) in
// "odd-r" offset layout: pointy-top hexes, odd rows shifted half a hex to the right.
// Neighbouring hex centres are exactly 1 world unit apart.
//
//   world x = x + 0.5 + (y & 1) / 2        world z = y * √3/2 + 0.5

export const ROW = Math.sqrt(3) / 2; // vertical distance between rows
export const HEX_R = 1 / Math.sqrt(3); // centre → corner

export const hx = (x, y) => x + 0.5 + (y & 1) * 0.5;
export const hz = (x, y) => y * ROW + 0.5;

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

/** All tiles within hex distance r of (x, y), centre first. r=0 → 1 tile, r=1 → 7, r=2 → 19. */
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

/** World (x, z) → tile containing it. */
export function worldToHex(wx, wz) {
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
