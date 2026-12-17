// The village hall's staircase: a flight of steps that is ordinary walkable ground. It rises towards +x
// from a ground-floor foot to the upper floor, along one row of cells. Nothing teleports: a creature
// simply walks up it, and its floor changes at the threshold line `xf` on the flight: the point where their
// head rises above the level of the upper floor (the first floor has the foot of the flight, the second its head).
import { hx, hz } from './hex.js';

const FLIGHT = 2.4; // m: length of the flight, and the height of the upper floor
const HEAD = 1.1; // m: a character's height. Upstairs begins where their head clears the upper floor.
const memo = new WeakMap();

export function hallOf(info) { return info?.buildings?.find((b) => b.splitLevel) || null; }

/** Geometry of the flight (null where the level has none). All lengths in metres. */
export function stairGeom(info) {
  const s = info?.stairs;
  if (!s) return null;
  let g = memo.get(info);
  if (!g) {
    const sx = hx(s.x, s.y), sz = hz(s.x, s.y);
    g = { cx: s.x, cy: s.y, sx, sz, xb: sx - FLIGHT / 2, xt: sx + FLIGHT / 2, hw: 0.5, H: FLIGHT, xf: sx - FLIGHT / 2 + (FLIGHT - HEAD) - 0.12, hall: hallOf(info) };
    memo.set(info, g);
  }
  return g;
}

/** Is the world point on the flight (between its foot and head, within its width)? */
export const onFlight = (g, wx, wz) => wx >= g.xb && wx <= g.xt && Math.abs(wz - g.sz) < g.hw;

/** Height of the tread under world x, from the foot of the flight (0) to the upper floor (H). */
export const rampH = (g, wx) => Math.max(0, Math.min(g.H, wx - g.xb + 0.12));

/** Which floor a point on the flight belongs to: the head side of the threshold is upstairs. */
export const flightFloor = (g, wx) => (wx > g.xf ? 1 : 0);

/** Cells next to the flight that must stay unwalkable, so it can only be entered and left along its row. */
export function stairBlocks(info, map) {
  const g = stairGeom(info);
  if (!g || !map) return [];
  const out = [];
  for (const dy of [-1, 1]) {
    for (let dx = -4; dx <= 4; dx++) {
      const x = g.cx + dx, y = g.cy + dy;
      if (map.inb(x, y) && Math.abs(hx(x, y) - g.sx) <= 1.3) out.push(map.idx(x, y));
    }
  }
  // The ends of the flight meet the other floor: on the ground floor the cell beyond the head is under the
  // slab, on the upper floor the cell beyond the foot is slab edge, so neither can be stepped onto the flight.
  const end = map.level ? g.cx - 3 : g.cx + 3;
  if (map.inb(end, g.cy)) out.push(map.idx(end, g.cy));
  return out;
}

/** The cell beyond the head of the flight: walkable only on the upper floor. */
export const isHead = (info, x, y) => { const g = stairGeom(info); return !!g && x === g.cx + 3 && y === g.cy; };

/** Extra cost / permission for a cell on the upper floor: only the hall's interior; the flight is a detour. */
export function upperCost(info, x, y) {
  const g = stairGeom(info), b = g?.hall || hallOf(info);
  if (!b) return Infinity;
  const wx = hx(x, y), wz = hz(x, y);
  if (!(wx > b.ax + 0.3 && wx < b.bx - 0.3 && wz > b.az + 0.3 && wz < b.bz - 0.3)) return Infinity;
  return g && wx >= g.xb && wx < g.xf && Math.abs(wz - g.sz) < g.hw ? 40 : 0;
}
