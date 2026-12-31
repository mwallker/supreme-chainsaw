// Where the lead and the panes of a stained-glass frame run. Pure numbers: the painter is in paint.js, what pages call is in glass.js.
//
// Everything is worked out for one quarter of an upright frame, then mirrored, and turned on its side for a wide one. In that quarter the corner of the
// frame is at 0, 0, the star is on the axis x = h, and all lead of the corner fans out from one knot on the inner edge of the side rail:
//
//     corner ──┬──┬───┬─────┬──── star      a double arch springs from the knot, dips to a cusp below the star,
//       │  ╲ │ ╱  ╱   ╱ ___───┐   │        and runs on past the knot into the scallops of the rail
//       │ ╲ ╲│╱ ╱  ╱─── arch   ╲ ╱
//       │   knot                cusp
//
// The seed is spent the same way whatever the size, so a frame keeps its character while it is resized.
import { mulberry32 } from '../../rng.js';

export const PANE = Object.freeze({ OPAL: 'opal', BLUE: 'blue', DROP: 'drop', STAR: 'star', FIELD: 'field', TINT: 'tint', GRAIN: 'grain' });

/** The size at which the proportions were taken down: 896 across, with lead of 6.4, a rail of 43 and a knot 190 below the corner. */
const across = 896;
/** Ornament grows slower than the frame, or the lead of a small one would be thinner than a pixel. */
const grown = (size, power) => (size / across) ** power;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;

/** Points on a cubic curve. */
function bend(a, b, c, d, steps = 22) {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, s = 1 - t, k = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
    out.push([k[0] * a[0] + k[1] * b[0] + k[2] * c[0] + k[3] * d[0], k[0] * a[1] + k[1] * b[1] + k[2] * c[1] + k[3] * d[1]]);
  }
  return out;
}
/** Where a line of points passes a value of x (`axis` 0) or y (1). */
function at(points, axis, value) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if ((a[axis] - value) * (b[axis] - value) <= 0 && a[axis] !== b[axis]) return lerp(a[1 - axis], b[1 - axis], (value - a[axis]) / (b[axis] - a[axis]));
  }
  return null;
}
/** The places of the points a curve cannot do without: the rest lie within `slack` of the straight line between those. */
function needed(points, slack, a = 0, b = points.length - 1) {
  const [ax, ay] = points[a], dx = points[b][0] - ax, dy = points[b][1] - ay, len = Math.hypot(dx, dy) || 1;
  let far = slack, k = 0;
  for (let i = a + 1; i < b; i++) { const d = Math.abs((points[i][0] - ax) * dy - (points[i][1] - ay) * dx) / len; if (d > far) { far = d; k = i; } }
  return k ? [...needed(points, slack, a, k).slice(0, -1), ...needed(points, slack, k, b)] : [a, b];
}
/** The cells of a fan that may be blue, counted from the one beside the corner: -1 is on the side, 0 and up are on the top. */
const BLUES = [[0, 1], [0, 1], [-1, 0], [0], [0, 2], [0, 1, 2]];

/**
 * The plan of a frame of `width` × `height`, in any unit; use CSS pixels for a page. `variety` is how far the seed may stray from the proportions of
 * the reference: 0 is the reference itself. `lead`, `border` (width of the rail) and `corner` (from the corner to the knot) are in the same unit; left
 * out, they follow from the size and from `detail`, and `usual` in the result says what they are. `upright` says that the stars are at the top and bottom instead of the
 * sides; left out, they are on the short sides.
 *
 * `smooth` says that the arches flow into the straight edge of the rail. Without it they cross that edge at an angle and sweep on into the rail, as in
 * the reference; where nothing of them runs on, there is a corner.
 *
 * `detail` is how many lines there are: 1 as in the reference, 0 only the frame, the arches and the stars, 2 as many as find room. The rest fix the
 * number of one kind of line, whatever `detail` says: `fan` and `fanSide`, those of each corner that meet the short and the long side of the frame,
 * `ties` across the cells of the fan, `drops` along each rail, `strips` of a rail, 1 or 2, and `arms`, whether the lead of the star runs on beyond it.
 * What finds no room is left out; `counts` in the result says how many there are.
 */
export function planGlass({ width, height, seed = 1, variety = 1, lead, border, corner, detail = 1, fan, fanSide, ties, drops, strips, arms, smooth = false, upright = height >= width }) {
  const rand = mulberry32(seed | 0), W = upright ? width : height, L = upright ? height : width, h = W / 2, short = Math.min(width, height);
  /** A proportion: `usual` in the reference, and somewhere between `lo` and `hi` by the seed. */
  const vary = (usual, lo, hi) => { const v = lerp(lo, hi, rand()); return lerp(usual, v, variety); };
  const choose = (usual, list) => { const often = rand(), i = Math.floor(rand() * list.length); return often < variety ? list[i] : usual; };
  const trait = {
    corner: vary(1, .9, 1.12), apex: vary(.63, .56, .7), rise: vary(.32, .27, .36), cusp: vary(.72, .66, .84), bow: vary(1, .75, 1.3),
    first: vary(.196, .15, .24), last: vary(.77, .66, .8), top: choose(4, [3, 4, 4, 5]), side: choose(2, [1, 2, 2, 3]), blues: choose(BLUES[0], BLUES),
    tie: choose(1, [0, 1, 1, 2]), tieAt: vary(.6, .45, .7), drops: vary(14, 9.5, 18), drop: vary(1, .8, 1.25), star: vary(1, .9, 1.15), sway: [0, 1, 2, 3, 4].map(() => vary(0, -1, 1)),
  };

  const thin = 6.4 * grown(short, .34), few = clamp(detail, 0, 1); // with fewer lines to hold, the rail and the corners draw in towards the edge
  const rail = 43 * grown(short, .6) * lerp(drops > 0 ? .8 : .42, 1, few ** .8);
  const usual = { lead: thin, border: Math.max(rail, thin * (drops > 0 ? 3.2 : 2.4)), corner: 190 * grown(short, .56) * lerp(.62, 1, few ** .8) };
  const l = lead ?? usual.lead, e = l * .5, r = Math.min(border ?? usual.border, h * .4), c = Math.min((corner ?? usual.corner) * trait.corner, L * .4);
  const share = (count) => Math.round(count * detail), rays = { top: fan ?? share(trait.top), side: fanSide ?? share(trait.side) };
  const split = r > l * 5 && (strips ?? (detail >= .5 ? 2 : 1)) > 1, base = split ? r / 2 : e, gap = r - base; // a narrow rail is a single strip
  const quarter = [], whole = [], panes = [];
  const line = (points, half = l / 2) => { quarter.push({ points, half }); return points; };
  /** Lead that gets thin towards the knot it starts from, so that a fan stays a fan down to its root. */
  const blade = (points) => { quarter.push({ points, half: points.map((_, i) => l / 2 * lerp(.5, 1, Math.min(1, i / points.length * 2))) }); return points; };
  const pane = (x, y, kind) => panes.push({ x, y, kind });

  // ---- the double arch, and its tail in the rail. A curve that runs on into a straight line, or into another curve, sets out in its direction: only
  // where lead comes together in a point may it break
  const knot = [r, c], ax = lerp(r, h, (trait.apex * h - r * .5) / (h - r * .5)), ay = Math.max(c * trait.rise, l * 2.4), cy = Math.max(c * trait.cusp, ay + l * 1.5);
  const slant = [(ax - r) * .21, lerp(c, ay, .52) - c]; // which way an arch leaves the knot that does not flow into the edge
  const rising = smooth ? bend(knot, [r, lerp(c, ay, .46)], [ax - (ax - r) * .54, ay], [ax, ay], 30) : bend(knot, [r + slant[0], c + slant[1]], [ax - (ax - r) * .4, ay], [ax, ay], 30);
  const arch = [...rising, ...bend([ax, ay], [lerp(ax, h, .42), ay], [lerp(ax, h, .76), lerp(ay, cy, .42)], [h, cy]).slice(1)];
  whole.push({ points: [...arch.toReversed(), ...arch.map(([x, y]) => [x, L - y])], half: l / 2 }); // from cusp to cusp in one piece, with the edge of the rail between
  line([[h, cy - l * .3], [h, cy + l * 1.5]], [l * .62, 0]); // both arches end in one sharp point
  const tail = Math.min(gap * 3, (L / 2 - c) * .8);
  const reachOf = gap * 2.3 * trait.drop, first = c + tail + reachOf * .9, span = L - 2 * first, places = []; // where the blue drops of the rail are
  const some = drops ?? (detail < .25 ? 0 : detail < .5 ? 1 : Math.max(1, Math.round(span / (gap * trait.drops) * detail)) + 1);
  if (span > reachOf * 2.2 && some > 1) {
    const n = Math.min(some, Math.floor(span / (reachOf * 1.9)) + 1);
    for (let i = 0; i < n; i++) places.push(first + span * i / (n - 1));
  } else if (some > 0 && L - 2 * (c + tail) > reachOf * 1.6) places.push(L / 2);
  const go = Math.min(gap * .5 / slant[0], -tail * .4 / slant[1]);
  if (places.length) line(smooth ? bend(knot, [r, c + tail * .36], [base, c + tail * .5], [base, c + tail]) : bend(knot, [r - slant[0] * go, c - slant[1] * go], [base, c + tail * .6], [base, c + tail]));

  // ---- the star between the frame and the cusp
  let sy = lerp(e, Math.min(cy * .44, ay), .82);
  const room = h - r, sx = Math.min((sy - e) * 1.08 * trait.star, room * .5), side = h - sx, reach = room - sx, roomy = reach > sx * 2.6;
  if (!roomy) sy = at(arch, 0, side) ?? sy; // there is only room for a star that hangs on the arch itself
  const arm = Math.min(sx, sy - e);
  const upper = bend([h - l * .2, e], [h - sx * .08, lerp(e, sy, .72)], [h - sx * .62, sy - sx * .1], [side, sy]);
  const foot = Math.min(sy + sx * 1.05, cy), lower = [[h, cy], ...bend([h - l * .1, foot], [h - sx * .07, lerp(sy, foot, .5)], [h - sx * .45, sy + sx * .1], [side, sy])];
  if (roomy && (arms ?? detail >= .4)) { // both run on beyond the point where they cross: down to the arch, and up to the frame
    const down = side - Math.min(sx * 1.05, reach * .3), up = side - Math.min(sx * 1.95, reach * .5);
    line([...upper, ...bend([side, sy], [side - (side - down) * .4, sy + (side - down) * .4 * (.1 / .38)], [lerp(down, side, .3), lerp(sy, at(arch, 0, down), .6)], [down, at(arch, 0, down)]).slice(1)]);
    line([...lower, ...bend([side, sy], [side - (side - up) * .3, sy - (side - up) * .3 * (.1 / .55)], [lerp(up, side, .42), e], [up, e]).slice(1)]);
  } else { line(upper); line(lower); }
  pane(h, sy, PANE.STAR);

  // ---- the fan of the corner: where its lead meets the top, and the side
  const tight = l * 3.1, tops = [], sides = [], widest = roomy ? h * trait.last : side - l * 2;
  const n = rays.top, from = Math.max(h * trait.first, r + l), q = (widest / from) ** (1 / Math.max(1, n - 1));
  for (let i = 0; i < n; i++) {
    const x = from * q ** i * (i && i < n - 1 ? 1 + trait.sway[i % 5] * .06 : 1);
    if (x - (tops.at(-1) ?? e) >= tight && x <= widest + 1) tops.push(x);
  }
  for (let i = rays.side; i > 0; i--) {
    const y = c * lerp(0, .97, i / (rays.side + 1) * (1 + trait.sway[i % 5] * .08));
    if ((sides.length ? sides.at(-1) : c * .97) - y >= tight && y - e >= tight) sides.push(y);
  }
  const beside = [];
  for (const y of sides) beside.push(blade(bend([r, c - l * .3], [r - (r - e) * .06, c - (c - y) * .37 * trait.bow], [lerp(e, r, .68), y + (c - y) * .22], [e, y])));
  const lines = [], wide = Math.min(h * .3, c * .75);
  const straight = tops.length || sides.length ? blade(bend([r, c - l * .3], [r + l * .5, c * .58], [lerp(e, r, .95), c * .165], [e, e * 1.2])) : null;
  tops.forEach((x, i) => {
    const flat = clamp((x - from) / wide, 0, 1);
    if (roomy && i === tops.length - 1 && i > (n > 2 ? 1 : 0)) { // the last one leaves the arch on the way
      const k = Math.round(rising.length * .2), [px, py] = rising[k], [qx, qy] = rising[k + 1], long = Math.hypot(qx - px, qy - py), go = (x - px) * .33;
      lines.push(line(bend([px, py], [px + (qx - px) / long * go, py + (qy - py) / long * go], [lerp(px, x, .62), e + (py - e) * .12], [x, e])));
    } else {
      lines.push(blade(bend([r, c - l * .3], [r + Math.max(0, x - r) * .07 + l * .2, c * (1 - (.42 - .11 * flat) * trait.bow)], [x - (x - r) * .5, e + c * (.21 - .05 * flat)], [x, e])));
    }
  });
  const middle = (a, b, t) => { const p = a[Math.round((a.length - 1) * t)], s = b[Math.round((b.length - 1) * t)]; return [(p[0] + s[0]) / 2, (p[1] + s[1]) / 2]; };
  const spokes = [straight, ...lines], blues = trait.blues.filter((i) => i < lines.length - (roomy ? 1 : 0));
  for (const i of !straight ? [] : blues.length ? blues : [lines.length ? 0 : -1]) {
    const [x, y] = i < 0 ? middle(straight, beside.at(-1) ?? [[e, c], [e, c]], .8) : middle(spokes[i], spokes[i + 1], .82);
    pane(x, y, PANE.BLUE);
  }
  // short ties across the widest cells
  let tied = 0;
  for (let i = 0; i < (ties ?? share(trait.tie)) && lines.length - 2 - i > 1; i++) {
    const a = lines[lines.length - 2 - i], b = lines[lines.length - 1 - i];
    if (blues.includes(lines.length - 1 - i)) continue;
    const p = a[Math.round((a.length - 1) * clamp(trait.tieAt - i * .1, .3, .8))];
    let best = null;
    for (const s of b) { const far = Math.hypot(s[0] - p[0], s[1] - p[1]) + Math.abs(s[1] - p[1] - (s[0] - p[0]) * .33) * .8; if (!best || far < best.far) best = { far, s }; }
    if (Math.hypot(best.s[0] - p[0], best.s[1] - p[1]) > l * 2.5) { line([p, best.s]); tied++; }
  }

  // ---- the rail: a line along its middle, and scallops that swing between it and the edge round blue drops
  if (split) { const y = at(beside[0] ?? straight ?? [], 0, base) ?? e; whole.push({ half: l / 2, points: [[base, y], [base, L - y]] }); }
  for (const y of places) {
    for (const way of [-1, 1]) {
      const swing = bend([r - l * .15, y], [r - gap * .38, y + way * reachOf * .25], [base, y + way * reachOf * .56], [base, y + way * reachOf]);
      whole.push({ points: swing, half: l / 2 });
    }
    panes.push({ x: base + l * .5 + (gap - l) * .35, y, kind: PANE.DROP, whole: true });
  }

  // ---- all four quarters
  const lines4 = [], panes4 = [], put = (x, y) => (upright ? [x, y] : [y, x]);
  const mirrored = (whole) => (whole ? [[0, 0], [1, 0]] : [[0, 0], [1, 0], [0, 1], [1, 1]]);
  const flip = (x, y, [a, b]) => put(a ? W - x : x, b ? L - y : y);
  for (const [list, all] of [[quarter, false], [whole, true]]) for (const { points, half } of list) {
    const keep = needed(points, l * .015), thick = typeof half === 'number' ? half : keep.map((i) => half[i]);
    for (const m of mirrored(all)) lines4.push({ half: thick, points: keep.map((i) => flip(...points[i], m)) });
  }
  const seen = new Set();
  for (const p of panes) for (const m of mirrored(p.whole)) {
    const [x, y] = flip(p.x, p.y, m), key = `${x.toFixed(2)},${y.toFixed(2)}`;
    if (!seen.has(key)) { seen.add(key); panes4.push({ x, y, kind: p.kind }); }
  }
  const edge = l * .5, right = width - edge, bottom = height - edge; // the frame itself, rounded at its corners by the lead alone
  for (const y of [edge, bottom]) lines4.push({ half: edge, points: [[edge, y], [right, y]] });
  for (const x of [edge, right]) lines4.push({ half: edge, points: [[x, edge], [x, bottom]] });
  panes4.push({ x: width / 2, y: height / 2, kind: PANE.FIELD });

  const [padX, padY] = put(r + l, cy + l * .5);
  const counts = { fan: tops.length, fanSide: sides.length, ties: tied, drops: places.length, strips: split ? 2 : 1 };
  return { width, height, seed, usual, counts, lead: l, corner: c, lines: lines4, panes: panes4, star: { arm: arm * .74, notch: arm * .2 }, content: { x: padX, y: padY, width: width - 2 * padX, height: height - 2 * padY } };
}
