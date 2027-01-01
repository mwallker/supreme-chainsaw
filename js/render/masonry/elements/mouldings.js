// What runs along a wall: the plinth at its foot, the string course below the windows and the cornice under its top. Each is a profile
// swept along a straight line on the ground plan, in pieces no longer than the painted strip of long stones.
import { PIECE } from '../paint/sheet.js';
import { MOULDING } from '../paint/mouldings.js';
import { UNIT } from '../paint/limestone.js';

const STRIP = MOULDING[0] / UNIT;

/** Profiles as [out, up] from where they leave the wall to where they return. `h` is their height and `o` how far they stand out. */
export const PROFILE = Object.freeze({
  plinth: (h, o) => [[0, h], [o, h * .55], [o, 0]],
  string: (h, o) => [[0, h], [o, h * .45], [0, -h * .25]],
  cornice: (h, o) => [[0, 0], [o * .5, h * .35], [o, h], [0, h]],
});

/** The parts of [a, b] outside the spans of `cuts`. */
export function outside(a, b, cuts) {
  let parts = [[a, b]];
  for (const [c0, c1] of cuts) parts = parts.flatMap(([p, q]) => [[p, Math.min(q, c0)], [Math.max(p, c1), q]]).filter(([p, q]) => q - p > .02);
  return parts;
}

/**
 * A profile round a corner or several, at the height `y`: `points` are [x, z] on the ground and `outs` the way [x, z] out from the
 * wall at each of them. At a corner the way out is the sum of those of both sides, which mitres it. Not longer than the painted strip.
 */
export function around(m, points, outs, y, profile, rand, { capped = true } = {}) {
  let s = 0;
  const path = points.map(([x, z], i) => { if (i) s += Math.hypot(x - points[i - 1][0], z - points[i - 1][1]); return { p: [x, y, z], out: [outs[i][0], 0, outs[i][1]], s }; });
  m.sweep(path, profile, { piece: PIECE.MOULDING, from: rand() * Math.max(0, STRIP - s), capped });
}

/**
 * A profile that follows the line of `points` with the open side on its left, mitred at every corner: through the side of an opening,
 * where it meets the runs along both faces of the wall. `first` and `last` are the ways out of those faces at the ends.
 */
export function lining(m, points, first, last, y, profile, rand) {
  const n = points.slice(1).map((p, i) => { const dx = p[0] - points[i][0], dz = p[1] - points[i][1], l = Math.hypot(dx, dz) || 1; return [-dz / l, dx / l]; });
  const outs = points.map((_, i) => { const a = i ? n[i - 1] : first, b = i < n.length ? n[i] : last; return [a[0] + b[0], a[1] + b[1]]; });
  around(m, points, outs, y, profile, rand, { capped: false });
}

/**
 * A profile along the line from `a` to `b` ([x, z] on the ground) at the height `y`, standing out towards `out` ([x, z]).
 * `rand` places the painting.
 */
export function run(m, a, b, y, out, profile, rand, { capped = true, ends = [null, null] } = {}) {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]), pieces = Math.ceil(long / (STRIP * .9)), way = (o) => [o[0], 0, o[1]];
  for (let i = 0; i < pieces; i++) {
    const t0 = i / pieces, t1 = (i + 1) / pieces, at = (t) => [a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t], part = long / pieces;
    // `ends` can give the first and the last point a way out of their own, which mitres the run where it turns into an opening.
    const o0 = i === 0 && ends[0] || out, o1 = i === pieces - 1 && ends[1] || out;
    m.sweep([{ p: at(t0), out: way(o0), s: 0 }, { p: at(t1), out: way(o1), s: part }], profile, { piece: PIECE.MOULDING, from: rand() * (STRIP - part), capped: capped && [i === 0 && !ends[0], i === pieces - 1 && !ends[1]] });
  }
}

/** The way out at a corner where faces that look towards `a` and `b` ([x, z]) meet: long enough to mitre the profile. */
export const mitred = (a, b) => { const k = 1 + a[0] * b[0] + a[1] * b[1]; return [(a[0] + b[0]) / k, (a[1] + b[1]) / k]; };

/**
 * A profile all round a polygon at the height `y`, mitred at every corner: `points` are its corners [x, z], face i runs from point i
 * to the next, and `outs` is the way [x, z] out of each face. `cuts(i)` may give spans [from, to] along face i, in metres from its first
 * corner, where the profile stops: there it ends with a cap, or turns as `ends(i, at)` says.
 */
export function loop(m, points, outs, y, profile, rand, { cuts = () => [], ends = () => null } = {}) {
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const a = points[i], b = points[(i + 1) % n], long = Math.hypot(b[0] - a[0], b[1] - a[1]), at = (t) => [a[0] + (b[0] - a[0]) * t / long, a[1] + (b[1] - a[1]) * t / long];
    const first = mitred(outs[(i - 1 + n) % n], outs[i]), last = mitred(outs[i], outs[(i + 1) % n]);
    for (const [p, q] of outside(0, long, cuts(i))) run(m, at(p), at(q), y, outs[i], profile, rand, { ends: [p < 1e-6 ? first : ends(i, p), q > long - 1e-6 ? last : ends(i, q)] });
  }
}
