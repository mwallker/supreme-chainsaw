// The body of a wall: both faces of ashlar with their openings, its top in steps where it is broken, and its ends. An opening that
// reaches the ground, such as an open arch, is cut from the foot of the faces; a window is a hole in them. Both leave room for the ring
// of wedge stones round their arch, which arch.js lays.
import { SURFACE } from '../materials.js';
import { topAt } from '../../../blueprints/masonry.js';
import { archCurve } from './arch.js';

/** The ring of [x, y] round a window, with room for its voussoirs: sill, right jamb, the ring over the arch, left jamb. */
export function windowRing(open, ring) {
  const { mid, wide, sill, spring } = open, left = mid - wide / 2, right = mid + wide / 2;
  return [[left, sill], [right, sill], [right, spring], [right + ring, spring], ...archCurve(open, ring).reverse().slice(1, -1), [left - ring, spring], [left, spring]];
}

/**
 * A wall from `x0` to `x1`, `thick`, from `bottom` up to the steps `top` ([[x, y], ...], see blueprints/masonry.js). `ground` lists the
 * openings that reach the ground, `windows` those that do not; `ring` is how deep their voussoirs are.
 */
export function wallBody(m, { x0, x1, bottom, top, thick, ground = [], windows = [], ring }) {
  const zf = thick / 2, zb = -thick / 2, outline = [[x0, bottom]];
  for (const o of [...ground].sort((a, b) => a.mid - b.mid)) {
    // A portal is cut from the faces one order wider than its inner opening; portal.js makes its sides.
    const g = o.order || 0, left = o.mid - o.wide / 2 - g, right = o.mid + o.wide / 2 + g, jamb = o.spring - bottom > 1e-3;
    // An arch that springs from the foot of the wall itself, as over the columns of an arcade, has no jambs.
    outline.push(...(jamb ? [[left, bottom], [left, o.spring]] : []), [left - ring, o.spring], ...archCurve(o, g + ring).slice(1, -1), [right + ring, o.spring], ...(jamb ? [[right, o.spring], [right, bottom]] : []));
  }
  outline.push([x1, bottom]);
  // The top from right to left: every step is a corner on each side.
  const steps = top.filter(([x]) => x > x0 + 1e-6 && x < x1 - 1e-6), ys = [topAt(top, x0), ...steps.map(([, y]) => y)];
  const crest = [[x1, topAt(top, x1)]];
  for (let i = steps.length - 1; i >= 0; i--) { const [x, y] = steps[i]; crest.push([x, y], [x, ys[i]]); }
  crest.push([x0, ys[0]]);
  const ring2 = [...outline, ...crest.filter(([x, y], i) => !(i && Math.abs(x - crest[i - 1][0]) < 1e-6 && Math.abs(y - crest[i - 1][1]) < 1e-6))];
  const holes = windows.map((o) => windowRing(o, ring));
  m.plane(ring2, holes, (x, y) => [x, y, zf], [0, 0, 1]);
  m.plane(ring2, holes, (x, y) => [x, y, zb], [0, 0, -1]);
  // The top of every step, and the rise from one to the next.
  const xs = [x0, ...steps.map(([x]) => x), x1];
  for (let i = 0; i < ys.length; i++) {
    const a = xs[i], b = xs[i + 1], y = ys[i];
    m.face(SURFACE.ASHLAR, [[a, y, zf], [b, y, zf], [b, y, zb], [a, y, zb]], [0, 1, 0]);
    if (i) { const low = Math.min(y, ys[i - 1]), high = Math.max(y, ys[i - 1]), way = y < ys[i - 1] ? 1 : -1; m.face(SURFACE.ASHLAR, [[a, low, zf], [a, high, zf], [a, high, zb], [a, low, zb]], [way, 0, 0]); }
  }
  for (const [x, way, y] of [[x0, -1, ys[0]], [x1, 1, ys.at(-1)]]) m.face(SURFACE.ASHLAR, [[x, bottom, zf], [x, y, zf], [x, y, zb], [x, bottom, zb]], [way, 0, 0]);
  // The sides of the openings: jambs of ashlar, and a sill below a window. The soffit of the arch belongs to arch.js.
  for (const o of ground) {
    if (o.order) continue;
    const left = o.mid - o.wide / 2, right = o.mid + o.wide / 2;
    if (o.spring - bottom > 1e-3) { m.reveal([[right, bottom], [right, o.spring]], zb, zf); m.reveal([[left, o.spring], [left, bottom]], zb, zf); }
  }
  for (const o of windows) {
    const left = o.mid - o.wide / 2, right = o.mid + o.wide / 2;
    m.reveal([[left, o.sill], [right, o.sill], [right, o.spring]], zb, zf);
    m.reveal([[left, o.spring], [left, o.sill]], zb, zf);
  }
}
