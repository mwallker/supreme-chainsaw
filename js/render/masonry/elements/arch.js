// A pointed arch over an opening: its curve, the ring of wedge stones on both faces of the wall, the soffit below them and the hood
// moulding over them. The wall itself leaves room for the ring, see wall.js. The opening is {mid, wide, spring, rise, lean}, as
// blueprints/masonry.js gives it, and `order` for a portal, whose outer arch is this one grown by `order` (see portal.js).
import { PIECE } from '../paint/sheet.js';
import { VOUSSOIRS } from '../paint/voussoirs.js';
import { UNIT } from '../paint/limestone.js';

const SEGMENTS = 4; // for each half of the arch
/** How far the hood runs out level beyond its springing, in its own sizes. */
export const RETURN = 2.6;
/** The profile of the hood, `size` deep: hood-ends.js runs it on along the wall. */
export const hoodProfile = (size) => [[0, 0], [size * .9, size * .4], [0, size * 1.1]];
const STRIP = VOUSSOIRS[0] / UNIT; // how long the painted course of voussoirs is, in metres

/**
 * The curve of an arch grown by `grow` outwards: [x, y] from the left springing over the crown to the right one. Each half is an arc
 * whose centre lies on the springing line, inside the other half by `lean` of the width.
 */
export function archCurve({ mid, wide, spring, lean = 0 }, grow = 0) {
  const r0 = wide * (1 - lean), r = r0 + grow, cx = mid - wide / 2 + r0, top = Math.acos(Math.max(-1, Math.min(1, (mid - cx) / r))), left = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    const a = Math.PI - (Math.PI - top) * i / SEGMENTS;
    left.push([cx + Math.cos(a) * r, spring + Math.sin(a) * r]);
  }
  const right = left.slice(0, -1).reverse().map(([x, y]) => [2 * mid - x, y]);
  return [...left, ...right];
}
/** The part of `curve` between the x of `clip`, cut where it crosses them. */
function clipped(curve, [a, b]) {
  const out = [], inside = ([x]) => x >= a && x <= b;
  for (let i = 0; i < curve.length; i++) {
    const p = curve[i], q = curve[i + 1];
    if (inside(p)) out.push(p);
    if (q && inside(p) !== inside(q)) {
      const x = inside(p) ? (q[0] > b ? b : a) : (p[0] < a ? a : b), t = (x - p[0]) / (q[0] - p[0]);
      out.push([x, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}
/** How far along its half each point of a curve lies, from its springing: both halves are laid with the voussoirs from below. */
function halves(curve) {
  const length = [0];
  for (let i = 1; i < curve.length; i++) length.push(length[i - 1] + Math.hypot(curve[i][0] - curve[i - 1][0], curve[i][1] - curve[i - 1][1]));
  const total = length.at(-1);
  return length.map((l) => Math.min(l, total - l));
}

/**
 * The voussoirs of `open`, `ring` deep, on the faces of the wall at `z1`, which looks towards +z, and `z0`, towards -z, and the soffit
 * through the wall between them. `faces` can name other faces as [z, side]. They lie round the curve grown by `grow`. `from` shifts the
 * painting, so that two arches differ.
 */
export function voussoirs(m, open, { ring, z0, z1, from = 0, grow = 0, faces = [[z1, 1], [z0, -1]], soffit = true }) {
  const inner = archCurve(open, grow), outer = archCurve(open, grow + ring), along = halves(inner), u = (s) => (from + s) / STRIP;
  for (const [z, side] of faces) for (let i = 1; i < inner.length; i++) {
    const a = inner[i - 1], b = inner[i], c = outer[i], d = outer[i - 1];
    m.dressed(PIECE.VOUSSOIRS, [[...a, z], [...b, z], [...c, z], [...d, z]], [0, 0, side], [[u(along[i - 1]), 0], [u(along[i]), 0], [u(along[i]), 1], [u(along[i - 1]), 1]]);
  }
  // The soffit, with the opening on the left of its line: from the right springing over to the left one.
  const line = [...inner].reverse(), back = halves(line);
  if (soffit) m.reveal(line, z0, z1, { piece: PIECE.VOUSSOIRS, smooth: true, paint: (t, z, i) => [u(back[i]), (z - z0) / (z1 - z0)] });
  return { inner, outer };
}

/**
 * The hood over an arch on the face at `z` towards `side`: a small moulding that runs round the ring and stops at the springing, or
 * where the curve leaves `clip`, [left, right]: there it meets the hood of the next arch over a column.
 */
export function hood(m, open, { ring, z, side, size, from = 0, clip = [-Infinity, Infinity], returns = true }) {
  const mid = open.mid, spring = open.spring, curve = clipped(archCurve(open, (open.order || 0) + ring), clip);
  const path = curve.map(([x, y], i) => {
    // Its way up is away from the middle of the arch, and its way out is out of the wall.
    const centre = x < mid ? [mid - open.wide / 2 + open.wide * (1 - open.lean), spring] : [mid + open.wide / 2 - open.wide * (1 - open.lean), spring];
    const dx = x - centre[0], dy = y - centre[1], l = Math.hypot(dx, dy) || 1;
    return { p: [x, y, z], out: [0, 0, side], up: [dx / l, dy / l, 0], s: i };
  });
  // Where it reaches the springing it turns out level for a short way, as the hood moulds of Gothic arches end, and stops there.
  const back = RETURN * size, level = [0, 1, 0];
  if (returns && Math.abs(path[0].p[1] - spring) < 1e-6) { const q = path[0]; path.unshift({ p: [q.p[0] - back, spring, z], out: q.out, up: level }); q.up = [q.up[0], 1, 0]; }
  const end = path.at(-1);
  if (returns && Math.abs(end.p[1] - spring) < 1e-6) { path.push({ p: [end.p[0] + back, spring, z], out: end.out, up: level }); end.up = [end.up[0], 1, 0]; }
  let s = 0;
  path.forEach((q, i) => { if (i) s += Math.hypot(q.p[0] - path[i - 1].p[0], q.p[1] - path[i - 1].p[1]); q.s = s; });
  m.sweep(path, hoodProfile(size), { piece: PIECE.MOULDING, from });
}
